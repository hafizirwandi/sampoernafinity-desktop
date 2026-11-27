const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const widgetStore = require('./widgetStore');
const overlayTemplates = require('./overlayTemplates');
const liveLog = require('./liveLog');

// Subathon timer: a countdown that live activity extends (gift coins,
// follows, shares, subscribes, likes). State is persisted so an app restart
// mid-stream doesn't lose the remaining time. The OBS page ticks the clock
// itself from `endAt`; we only push state on changes.
const WIDGET = 'subathon';

let state = null;
let likeBuffer = 0;
let ticker = null;
let deps = null;

function stateFile() {
    return path.join(app.getPath('userData'), 'subathon-state.json');
}

function config() {
    return widgetStore.get(WIDGET);
}

function initialMs() {
    return config().initialMinutes * 60_000;
}

function load() {
    if (state) return state;
    try {
        state = JSON.parse(fs.readFileSync(stateFile(), 'utf-8'));
    } catch {
        state = null;
    }
    if (!state || !['idle', 'running', 'paused', 'ended'].includes(state.status)) {
        state = { status: 'idle', endAt: null, remainingMs: initialMs(), peakMs: initialMs(), history: [] };
    }
    return state;
}

function persist() {
    try {
        fs.writeFileSync(stateFile(), JSON.stringify(state));
    } catch {
        // Best effort.
    }
}

function remainingNow() {
    const s = load();
    if (s.status === 'running') return Math.max(0, s.endAt - Date.now());
    if (s.status === 'idle') return initialMs();
    return Math.max(0, s.remainingMs);
}

function isLocked(styleKey = config().styleKey) {
    return !overlayTemplates.isUnlocked(WIDGET, styleKey);
}

function statePayload({ previewStyle = null } = {}) {
    const s = load();
    const cfg = config();
    const style = previewStyle || cfg.styleKey;
    const locked = !previewStyle && isLocked(style);

    return {
        type: 'state',
        widget: WIDGET,
        style,
        title: cfg.title,
        status: s.status,
        remainingMs: remainingNow(),
        endAt: s.status === 'running' ? s.endAt : null,
        serverNow: Date.now(),
        peakMs: Math.max(s.peakMs || 0, remainingNow(), 1),
        history: locked ? [] : s.history.slice(-3),
        locked,
        watermark: previewStyle ? isLocked(previewStyle) : false,
    };
}

function broadcast() {
    deps?.overlayServer.broadcastWidget(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

function capMs() {
    const hours = config().maxHours;
    return hours > 0 ? hours * 3_600_000 : Infinity;
}

function start() {
    const s = load();
    if (s.status === 'running') return;
    const remaining = s.status === 'paused' ? s.remainingMs : initialMs();
    if (s.status !== 'paused') {
        s.history = [];
        s.peakMs = remaining;
    }
    s.status = 'running';
    s.endAt = Date.now() + remaining;
    persist();
    liveLog.log('subathon started', { remainingMs: remaining });
    broadcast();
}

function pause() {
    const s = load();
    if (s.status !== 'running') return;
    s.remainingMs = Math.max(0, s.endAt - Date.now());
    s.status = 'paused';
    s.endAt = null;
    persist();
    broadcast();
}

function reset() {
    state = { status: 'idle', endAt: null, remainingMs: initialMs(), peakMs: initialMs(), history: [] };
    likeBuffer = 0;
    persist();
    broadcast();
}

// Adds time while the timer is running or paused (an idle/finished timer
// isn't extended by live events). `manual` also lets the streamer subtract.
function addSeconds(seconds, reason, { manual = false } = {}) {
    const s = load();
    const ms = Math.round(seconds * 1000);
    if (!ms || !['running', 'paused'].includes(s.status)) return false;
    if (ms < 0 && !manual) return false;

    const current = remainingNow();
    const next = Math.min(capMs(), Math.max(0, current + ms));
    const applied = next - current;
    if (!applied) return false;

    if (s.status === 'running') s.endAt = Date.now() + next;
    else s.remainingMs = next;
    s.peakMs = Math.max(s.peakMs || 0, next);
    s.history = [...s.history, { seconds: Math.round(applied / 1000), reason, at: Date.now() }].slice(-20);
    persist();

    deps?.overlayServer.broadcastWidget(WIDGET, (client) => (client.previewStyle || !isLocked() ? { type: 'added', seconds: Math.round(applied / 1000), reason } : { type: 'noop' }));
    broadcast();
    return true;
}

function onLiveEvent(event) {
    const cfg = config();
    const who = event.user?.nickname || event.user?.uniqueId || 'Viewer';

    switch (event.type) {
        case 'gift':
            if (cfg.secondsPerCoin && event.diamonds) addSeconds(cfg.secondsPerCoin * event.diamonds, `${who} · ${event.giftName || 'Gift'}`);
            break;
        case 'follow':
            if (cfg.secondsPerFollow) addSeconds(cfg.secondsPerFollow, `${who} · Follow`);
            break;
        case 'share':
            if (cfg.secondsPerShare) addSeconds(cfg.secondsPerShare, `${who} · Share`);
            break;
        case 'subscribe':
            if (cfg.secondsPerSubscribe) addSeconds(cfg.secondsPerSubscribe, `${who} · Subscribe`);
            break;
        case 'like':
            if (cfg.secondsPer100Likes) {
                likeBuffer += event.count || 1;
                const blocks = Math.floor(likeBuffer / 100);
                if (blocks > 0) {
                    likeBuffer -= blocks * 100;
                    addSeconds(cfg.secondsPer100Likes * blocks, `${blocks * 100} Likes`);
                }
            }
            break;
        default:
            break;
    }
}

function snapshot() {
    const s = load();
    return { status: s.status, remainingMs: remainingNow(), history: s.history.slice(-5).reverse() };
}

function start_(engineDeps) {
    deps = engineDeps;
    load();
    deps.tiktokConnection.onLiveEvent(onLiveEvent);
    deps.overlayServer.onWidgetConnect(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));

    // Detect the timer running out (the pages count down on their own).
    ticker = setInterval(() => {
        const s = load();
        if (s.status === 'running' && Date.now() >= s.endAt) {
            s.status = 'ended';
            s.remainingMs = 0;
            s.endAt = null;
            persist();
            liveLog.log('subathon ended');
            broadcast();
        }
    }, 1000);
}

module.exports = { start: start_, startTimer: start, pause, reset, addSeconds, snapshot, isLocked, broadcast, WIDGET };
