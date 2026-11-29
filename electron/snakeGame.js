const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const liveLog = require('./liveLog');

// "Ular Makan Buah" — a snake mini game for TikTok LIVE. The game runs here
// (authoritative), so the OBS overlay and the in-app preview always show the
// same board; pages just draw the state we broadcast every tick.
//
// Viewers play along: chat commands steer the snake, and likes / follows /
// shares / subscribes / gifts trigger configurable effects.
const WIDGET = 'minigame-snake';
const COLS = 18;
const ROWS = 32; // 9:16 portrait board
const MAX_FEED = 6;
const RESTART_DELAY_MS = 5000;

const EFFECTS = ['none', 'spawn_fruit', 'spawn_golden', 'grow', 'shrink', 'speed_up', 'slow_down', 'shield'];
const TRIGGERS = ['like', 'follow', 'share', 'subscribe', 'gift'];

const DEFAULT_CONFIG = {
    speed: 6, // cells per second at normal pace
    wrapWalls: false,
    chatControl: true,
    autopilot: true,
    autoRestart: true,
    rules: {
        like: { enabled: true, every: 20, effect: 'spawn_fruit', amount: 1 },
        follow: { enabled: true, effect: 'spawn_golden', amount: 1 },
        share: { enabled: true, effect: 'shield', amount: 8 },
        subscribe: { enabled: true, effect: 'grow', amount: 5 },
        // Gift: amount is per coin (capped), so bigger gifts do more.
        gift: { enabled: true, minCoins: 1, effect: 'spawn_fruit', amount: 1, perCoin: true },
    },
    gameOverActionId: null,
    newRecordActionId: null,
};

let config = null;
let stats = null;
let game = null;
let timer = null;
let likeBuffer = 0;
let lastChatSteer = 0;
let deps = null;

const filePath = () => path.join(app.getPath('userData'), 'minigame-snake.json');

function loadPersisted() {
    if (config) return;
    let saved = {};
    try {
        saved = JSON.parse(fs.readFileSync(filePath(), 'utf-8'));
    } catch {
        saved = {};
    }
    config = { ...DEFAULT_CONFIG, ...(saved.config || {}), rules: { ...DEFAULT_CONFIG.rules } };
    for (const t of TRIGGERS) config.rules[t] = { ...DEFAULT_CONFIG.rules[t], ...((saved.config || {}).rules || {})[t] };
    stats = { highScore: 0, gamesPlayed: 0, ...(saved.stats || {}) };
}

function persist() {
    try {
        fs.writeFileSync(filePath(), JSON.stringify({ config, stats }, null, 2));
    } catch {
        // Best effort.
    }
}

const rand = (n) => Math.floor(Math.random() * n);
const key = (p) => `${p.x},${p.y}`;
const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

function newGame() {
    const cx = Math.floor(COLS / 2);
    const cy = Math.floor(ROWS * 0.6);
    game = {
        status: 'running',
        snake: [{ x: cx, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy + 2 }],
        dir: 'up',
        nextDir: 'up',
        growPending: 0,
        fruits: [],
        score: 0,
        shieldUntil: 0,
        speedUntil: 0,
        speedFactor: 1,
        feed: [],
        feeders: {},
        newRecord: false,
        endedAt: null,
        startedAt: Date.now(),
    };
    spawnFruit('apple');
    spawnFruit('apple');
}

function freeCell() {
    const taken = new Set([...game.snake.map(key), ...game.fruits.map(key)]);
    for (let i = 0; i < 400; i++) {
        const p = { x: rand(COLS), y: rand(ROWS - 3) + 2 }; // keep the HUD rows clear
        if (!taken.has(key(p))) return p;
    }
    return null;
}

function spawnFruit(type = 'apple', by = null) {
    if (game.fruits.length >= 40) return;
    const p = freeCell();
    if (p) game.fruits.push({ ...p, type, by });
}

function addFeed(text, kind = 'info') {
    game.feed.push({ id: Date.now() + Math.random(), text, kind, at: Date.now() });
    if (game.feed.length > MAX_FEED) game.feed.shift();
}

function creditFeeder(who, points) {
    if (!who) return;
    game.feeders[who] = (game.feeders[who] || 0) + points;
}

// --- autopilot: greedy step toward the nearest fruit, avoiding instant death.
function safe(p) {
    if (!config.wrapWalls && (p.x < 0 || p.y < 0 || p.x >= COLS || p.y >= ROWS)) return false;
    const w = wrap(p);
    const body = game.snake.slice(0, game.growPending > 0 ? game.snake.length : game.snake.length - 1);
    return !body.some((s) => s.x === w.x && s.y === w.y);
}

function wrap(p) {
    if (!config.wrapWalls) return p;
    return { x: (p.x + COLS) % COLS, y: (p.y + ROWS) % ROWS };
}

// Counts reachable cells from p (flood fill, capped) — avoids walking into dead ends.
function space(p) {
    const body = new Set(game.snake.slice(0, -1).map(key));
    const seen = new Set([key(p)]);
    const stack = [p];
    while (stack.length && seen.size < 120) {
        const c = stack.pop();
        for (const d of Object.values(DIRS)) {
            let n = { x: c.x + d.x, y: c.y + d.y };
            if (!config.wrapWalls && (n.x < 0 || n.y < 0 || n.x >= COLS || n.y >= ROWS)) continue;
            n = wrap(n);
            const k = key(n);
            if (seen.has(k) || body.has(k)) continue;
            seen.add(k);
            stack.push(n);
        }
    }
    return seen.size;
}

function autopilot() {
    const head = game.snake[0];
    const target = game.fruits.reduce((best, f) => {
        const d = Math.abs(f.x - head.x) + Math.abs(f.y - head.y) - (f.type === 'golden' ? 4 : 0);
        return !best || d < best.d ? { f, d } : best;
    }, null)?.f;

    const options = Object.keys(DIRS)
        .filter((d) => d !== OPPOSITE[game.dir])
        .map((d) => {
            const n = { x: head.x + DIRS[d].x, y: head.y + DIRS[d].y };
            if (!safe(n)) return null;
            const w = wrap(n);
            const dist = target ? Math.abs(target.x - w.x) + Math.abs(target.y - w.y) : 0;
            return { d, score: -dist + Math.min(space(w), game.snake.length + 6) * 0.5 };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score);

    if (options.length) game.nextDir = options[0].d;
}

function steer(dir, who) {
    if (!game || game.status !== 'running' || !DIRS[dir]) return;
    if (dir === OPPOSITE[game.dir]) return;
    game.nextDir = dir;
    lastChatSteer = Date.now();
    game.lastSteerBy = who || null;
}

function tick() {
    if (!game) return;
    const now = Date.now();

    if (game.status === 'gameover') {
        if (config.autoRestart && now - game.endedAt > RESTART_DELAY_MS) {
            newGame();
            addFeed('Game baru dimulai!', 'start');
        }
        broadcast();
        return;
    }
    if (game.status !== 'running') return broadcast();

    if (now > game.speedUntil) game.speedFactor = 1;

    // Chat steering wins; autopilot takes over after a few idle seconds.
    const chatActive = config.chatControl && now - lastChatSteer < 4000;
    if (!chatActive && config.autopilot) autopilot();

    game.dir = game.nextDir;
    const head = game.snake[0];
    let next = { x: head.x + DIRS[game.dir].x, y: head.y + DIRS[game.dir].y };
    const shielded = now < game.shieldUntil;

    const hitWall = !config.wrapWalls && (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS);
    if (hitWall && shielded) {
        // Shield bounces the snake back into the board.
        next = { x: Math.min(COLS - 1, Math.max(0, next.x)), y: Math.min(ROWS - 1, Math.max(0, next.y)) };
        game.dir = game.nextDir = OPPOSITE[game.dir];
        next = { x: head.x + DIRS[game.dir].x, y: head.y + DIRS[game.dir].y };
    } else if (hitWall) {
        return endGame('menabrak dinding');
    }
    next = wrap(next);

    const tail = game.growPending > 0 ? null : game.snake[game.snake.length - 1];
    const hitSelf = game.snake.some((s) => s !== tail && s.x === next.x && s.y === next.y);
    if (hitSelf && !shielded) return endGame('menabrak badannya sendiri');

    game.snake.unshift(next);
    if (game.growPending > 0) game.growPending--;
    else game.snake.pop();

    const fruitIndex = game.fruits.findIndex((f) => f.x === next.x && f.y === next.y);
    if (fruitIndex >= 0) {
        const fruit = game.fruits.splice(fruitIndex, 1)[0];
        const points = fruit.type === 'golden' ? 50 : 10;
        game.growPending += fruit.type === 'golden' ? 3 : 1;
        game.score += points;
        if (fruit.by) creditFeeder(fruit.by, points);
        game.lastEatAt = now;
        game.lastEatType = fruit.type;
    }
    if (!game.fruits.some((f) => f.type === 'apple')) spawnFruit('apple');

    if (game.score > stats.highScore && !game.newRecord && stats.gamesPlayed > 0) {
        game.newRecord = true;
        addFeed('🏆 REKOR BARU!', 'record');
        if (config.newRecordActionId) runAction(config.newRecordActionId);
    }

    broadcast();
}

function endGame(reason) {
    game.status = 'gameover';
    game.endedAt = Date.now();
    game.reason = reason;
    stats.gamesPlayed += 1;
    if (game.score > stats.highScore) stats.highScore = game.score;
    persist();
    addFeed(`Game over — ${reason}`, 'over');
    liveLog.log('snake game over', { score: game.score, length: game.snake.length });
    if (config.gameOverActionId) runAction(config.gameOverActionId);
    broadcast();
}

function runAction(actionId) {
    if (!deps?.runAction) return;
    Promise.resolve()
        .then(() => deps.runAction(actionId, { nickname: 'Game', username: 'game', count: game?.score }))
        .catch((error) => liveLog.log('snake action failed', error?.message || String(error)));
}

// --- effects (from live rules, the simulator or the app's test buttons)
const EFFECT_TEXT = {
    spawn_fruit: (n) => `+${n} 🍎`,
    spawn_golden: (n) => `+${n} ⭐ buah emas`,
    grow: (n) => `ular +${n} panjang`,
    shrink: (n) => `ular -${n} panjang`,
    speed_up: (n) => `ngebut ${n} dtk ⚡`,
    slow_down: (n) => `melambat ${n} dtk 🐢`,
    shield: (n) => `perisai ${n} dtk 🛡️`,
};

function applyEffect(effect, amount, who, reason) {
    if (!game || effect === 'none' || !EFFECTS.includes(effect)) return;
    const n = Math.max(1, Math.min(effect.startsWith('spawn') ? 10 : 30, Math.round(amount) || 1));
    const now = Date.now();

    switch (effect) {
        case 'spawn_fruit':
            for (let i = 0; i < n; i++) spawnFruit('apple', who);
            break;
        case 'spawn_golden':
            for (let i = 0; i < n; i++) spawnFruit('golden', who);
            break;
        case 'grow':
            game.growPending += n;
            game.score += n * 5;
            creditFeeder(who, n * 5);
            break;
        case 'shrink':
            game.snake.splice(Math.max(3, game.snake.length - n));
            break;
        case 'speed_up':
            game.speedFactor = 1.7;
            game.speedUntil = now + n * 1000;
            break;
        case 'slow_down':
            game.speedFactor = 0.55;
            game.speedUntil = now + n * 1000;
            break;
        case 'shield':
            game.shieldUntil = Math.max(game.shieldUntil, now) + n * 1000;
            break;
        default:
            break;
    }

    addFeed(`${who ? `${who}: ` : ''}${reason ? `${reason} → ` : ''}${EFFECT_TEXT[effect](n)}`, effect);
    broadcast();
}

const STEER_WORDS = {
    up: ['atas', 'naik', 'up', 'w', '⬆️', '↑'],
    down: ['bawah', 'turun', 'down', 's', '⬇️', '↓'],
    left: ['kiri', 'left', 'a', '⬅️', '←'],
    right: ['kanan', 'right', 'd', '➡️', '→'],
};

function onLiveEvent(event) {
    if (!game) return;
    const who = event.user?.nickname || event.user?.uniqueId || null;

    if (event.type === 'chat' && config.chatControl) {
        const text = String(event.content || '').trim().toLowerCase();
        const dir = Object.keys(STEER_WORDS).find((d) => STEER_WORDS[d].includes(text));
        if (dir) steer(dir, who);
        return;
    }

    const rule = config.rules[event.type];
    if (!rule?.enabled) return;

    if (event.type === 'like') {
        likeBuffer += event.count || 1;
        const every = Math.max(1, rule.every || 1);
        const blocks = Math.floor(likeBuffer / every);
        if (blocks < 1) return;
        likeBuffer -= blocks * every;
        applyEffect(rule.effect, rule.amount * blocks, who, `${blocks * every} like`);
    } else if (event.type === 'gift') {
        const coins = event.diamonds || 0;
        if (coins < (rule.minCoins || 1)) return;
        const amount = rule.perCoin ? rule.amount * coins : rule.amount;
        applyEffect(rule.effect, amount, who, event.giftName || 'gift');
    } else {
        applyEffect(rule.effect, rule.amount, who, event.type);
    }
}

// --- broadcast & pages
function statePayload() {
    const now = Date.now();
    const topFeeders = Object.entries(game.feeders)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, points]) => ({ name, points }));
    return {
        type: 'state',
        cols: COLS,
        rows: ROWS,
        status: game.status,
        snake: game.snake,
        dir: game.dir,
        fruits: game.fruits.map(({ x, y, type }) => ({ x, y, type })),
        score: game.score,
        length: game.snake.length,
        highScore: Math.max(stats.highScore, game.score),
        shield: Math.max(0, Math.ceil((game.shieldUntil - now) / 1000)),
        speedState: game.speedFactor > 1 ? 'fast' : game.speedFactor < 1 ? 'slow' : 'normal',
        chatControl: config.chatControl,
        steering: config.chatControl && now - lastChatSteer < 4000 ? game.lastSteerBy || 'chat' : null,
        feed: game.feed,
        topFeeders,
        reason: game.reason || null,
        newRecord: game.newRecord,
        restartIn: game.status === 'gameover' && config.autoRestart ? Math.max(0, Math.ceil((RESTART_DELAY_MS - (now - game.endedAt)) / 1000)) : null,
        ateAt: game.lastEatAt || 0,
    };
}

function broadcast() {
    deps?.overlayServer.broadcastWidget(WIDGET, () => statePayload());
}

function schedule() {
    clearTimeout(timer);
    const run = () => {
        try {
            tick();
        } catch (error) {
            // Never let one bad tick stop the game loop.
            liveLog.log('snake tick failed', error?.message || String(error));
        }
        const factor = game?.speedFactor || 1;
        const lengthBoost = game ? Math.min(1.5, 1 + game.snake.length / 120) : 1;
        timer = setTimeout(run, Math.max(45, 1000 / (config.speed * factor * lengthBoost)));
    };
    run();
}

// --- public API
function start(engineDeps) {
    deps = engineDeps;
    loadPersisted();
    newGame();
    game.status = 'paused';
    deps.tiktokConnection.onLiveEvent(onLiveEvent);
    deps.overlayServer.onWidgetConnect(WIDGET, () => statePayload());
    schedule();
}

function control(action) {
    if (action === 'start') {
        if (game.status === 'gameover') newGame();
        game.status = 'running';
        addFeed('Game dimulai — ketik atas/bawah/kiri/kanan untuk mengendalikan!', 'start');
        schedule();
    } else if (action === 'pause') {
        if (game.status === 'running') game.status = 'paused';
    } else if (action === 'reset') {
        newGame();
        game.status = 'paused';
    } else if (action === 'resetRecord') {
        stats.highScore = 0;
        stats.gamesPlayed = 0;
        persist();
    } else {
        throw new Error('Perintah game tidak dikenal.');
    }
    broadcast();
    return snapshot();
}

function test(effect, amount) {
    if (DIRS[effect]) {
        steer(effect, 'Tes');
        return snapshot();
    }
    applyEffect(effect, amount, 'Tes', null);
    return snapshot();
}

function clampInt(v, min, max, fallback) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function updateConfig(patch = {}) {
    const speedChanged = patch.speed !== undefined && clampInt(patch.speed, 2, 15, 6) !== config.speed;
    if (patch.speed !== undefined) config.speed = clampInt(patch.speed, 2, 15, 6);
    for (const k of ['wrapWalls', 'chatControl', 'autopilot', 'autoRestart']) {
        if (patch[k] !== undefined) config[k] = Boolean(patch[k]);
    }
    if (patch.gameOverActionId !== undefined) config.gameOverActionId = patch.gameOverActionId || null;
    if (patch.newRecordActionId !== undefined) config.newRecordActionId = patch.newRecordActionId || null;
    if (patch.rules) {
        for (const t of TRIGGERS) {
            const r = patch.rules[t];
            if (!r) continue;
            const cur = config.rules[t];
            if (r.enabled !== undefined) cur.enabled = Boolean(r.enabled);
            if (r.effect !== undefined && EFFECTS.includes(r.effect)) cur.effect = r.effect;
            if (r.amount !== undefined) cur.amount = clampInt(r.amount, 1, 30, 1);
            if (t === 'like' && r.every !== undefined) cur.every = clampInt(r.every, 1, 10000, 20);
            if (t === 'gift' && r.minCoins !== undefined) cur.minCoins = clampInt(r.minCoins, 1, 100000, 1);
            if (t === 'gift' && r.perCoin !== undefined) cur.perCoin = Boolean(r.perCoin);
        }
    }
    persist();
    if (speedChanged) schedule();
    else broadcast();
    return snapshot();
}

function snapshot() {
    return {
        config,
        stats,
        status: game.status,
        score: game.score,
        length: game.snake.length,
        effects: EFFECTS,
        triggers: TRIGGERS,
    };
}

module.exports = { start, control, test, updateConfig, snapshot, WIDGET };
