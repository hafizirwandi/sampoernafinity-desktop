const widgetStore = require('./widgetStore');
const overlayTemplates = require('./overlayTemplates');
const liveLog = require('./liveLog');

// Live voting: viewers vote by typing an option's keyword (comment mode) or
// by sending the gift mapped to an option (gift mode). The streamer starts
// and stops each round from the app; results stream to the OBS widget.
const WIDGET = 'voting';
const BROADCAST_MS = 300;

let round = { status: 'idle', votes: {}, voters: new Map(), startedAt: null, endsAt: null, winnerIds: [] };
let pending = null;
let autoStop = null;
let deps = null;

function config() {
    return widgetStore.get(WIDGET);
}

function isLocked(styleKey = config().styleKey) {
    return !overlayTemplates.isUnlocked(WIDGET, styleKey);
}

function totals() {
    const cfg = config();
    const options = cfg.options.map((option) => ({ ...option, votes: round.votes[option.id] || 0 }));
    const total = options.reduce((sum, option) => sum + option.votes, 0);
    return { options, total };
}

function sampleTotals() {
    const cfg = config();
    const sample = [42, 31, 18, 12, 9, 5];
    const options = cfg.options.map((option, i) => ({ ...option, votes: sample[i] || 3 }));
    return { options, total: options.reduce((sum, option) => sum + option.votes, 0) };
}

function statePayload({ previewStyle = null } = {}) {
    const cfg = config();
    const style = previewStyle || cfg.styleKey;
    const locked = !previewStyle && isLocked(style);
    // An idle preview with no votes shows sample numbers so the style is visible.
    const useSample = previewStyle && round.status === 'idle' && !Object.keys(round.votes).length;
    const { options, total } = useSample ? sampleTotals() : totals();

    return {
        type: 'state',
        widget: WIDGET,
        style,
        title: cfg.title,
        mode: cfg.mode,
        countBy: cfg.countBy,
        status: useSample ? 'running' : round.status,
        options: locked ? [] : options,
        total: locked ? 0 : total,
        endsAt: round.endsAt,
        serverNow: Date.now(),
        winnerIds: round.winnerIds,
        locked,
        watermark: previewStyle ? isLocked(previewStyle) : false,
    };
}

function broadcastNow() {
    clearTimeout(pending);
    pending = null;
    deps?.overlayServer.broadcastWidget(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

function scheduleBroadcast() {
    if (pending) return;
    pending = setTimeout(broadcastNow, BROADCAST_MS);
}

function start() {
    const cfg = config();
    if (cfg.mode === 'gift' && cfg.options.some((option) => !option.giftId)) {
        throw new Error('Mode gift: setiap pilihan harus dipetakan ke satu gift dulu.');
    }
    if (cfg.mode === 'comment') {
        const keys = cfg.options.map((option) => option.keyword.toLowerCase());
        if (keys.some((key) => !key)) throw new Error('Mode komentar: setiap pilihan butuh kata kunci.');
        if (new Set(keys).size !== keys.length) throw new Error('Kata kunci tiap pilihan harus berbeda.');
    }
    if (cfg.mode === 'gift') {
        const gifts = cfg.options.map((option) => String(option.giftId));
        if (new Set(gifts).size !== gifts.length) throw new Error('Setiap pilihan harus memakai gift yang berbeda.');
    }

    clearTimeout(autoStop);
    round = {
        status: 'running',
        votes: {},
        voters: new Map(),
        startedAt: Date.now(),
        endsAt: cfg.voteDurationSeconds > 0 ? Date.now() + cfg.voteDurationSeconds * 1000 : null,
        winnerIds: [],
    };
    if (round.endsAt) autoStop = setTimeout(stop, cfg.voteDurationSeconds * 1000);
    liveLog.log('voting started', { mode: cfg.mode, options: cfg.options.map((o) => o.label) });
    broadcastNow();
}

function stop() {
    if (round.status !== 'running') return;
    clearTimeout(autoStop);
    const { options } = totals();
    const top = Math.max(0, ...options.map((option) => option.votes));
    round.status = 'ended';
    round.endsAt = null;
    round.winnerIds = top > 0 ? options.filter((option) => option.votes === top).map((option) => option.id) : [];
    liveLog.log('voting ended', { results: options.map((o) => [o.label, o.votes]) });
    broadcastNow();
}

function reset() {
    clearTimeout(autoStop);
    round = { status: 'idle', votes: {}, voters: new Map(), startedAt: null, endsAt: null, winnerIds: [] };
    broadcastNow();
}

function addVote(optionId, amount) {
    round.votes[optionId] = (round.votes[optionId] || 0) + amount;
    scheduleBroadcast();
}

// Comment matches an option when the whole message is its keyword
// (case-insensitive, an optional leading "!" or "#" is ignored).
function matchComment(content) {
    const text = String(content || '').trim().toLowerCase().replace(/^[!#]/, '');
    if (!text) return null;
    return config().options.find((option) => option.keyword && option.keyword.toLowerCase() === text) || null;
}

function onLiveEvent(event) {
    if (round.status !== 'running') return;
    const cfg = config();

    if (cfg.mode === 'comment' && event.type === 'chat') {
        const option = matchComment(event.content);
        if (!option) return;
        const voter = event.user?.uniqueId || event.user?.nickname;
        if (cfg.oneVotePerViewer && voter) {
            if (round.voters.has(voter)) return;
            round.voters.set(voter, option.id);
        }
        addVote(option.id, 1);
    } else if (cfg.mode === 'gift' && event.type === 'gift') {
        const option = cfg.options.find((o) => o.giftId && String(o.giftId) === String(event.giftId));
        if (!option) return;
        addVote(option.id, cfg.countBy === 'diamonds' ? event.diamonds || 0 : event.repeatCount || 1);
    }
}

// "Test" button: start a round if needed and drop in some random votes.
function testVotes() {
    if (round.status !== 'running') start();
    for (const option of config().options) addVote(option.id, 1 + Math.floor(Math.random() * 12));
    broadcastNow();
}

function snapshot() {
    const { options, total } = totals();
    return { status: round.status, options, total, endsAt: round.endsAt, winnerIds: round.winnerIds };
}

function startEngine(engineDeps) {
    deps = engineDeps;
    deps.tiktokConnection.onLiveEvent(onLiveEvent);
    deps.overlayServer.onWidgetConnect(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

module.exports = { start: startEngine, startRound: start, stop, reset, testVotes, snapshot, isLocked, broadcast: broadcastNow, WIDGET };
