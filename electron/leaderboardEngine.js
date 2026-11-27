const widgetStore = require('./widgetStore');
const overlayTemplates = require('./overlayTemplates');

// Live-session leaderboards for the overlay: who sent the most likes and
// who sent the most gift diamonds. Like goals, they start fresh on every
// new LIVE connection.
const BOARDS = {
    'top-likers': { unit: 'Likes', event: 'like' },
    'top-gifters': { unit: 'Diamonds', event: 'gift' },
};

const BROADCAST_MS = 500;

const tallies = Object.fromEntries(Object.keys(BOARDS).map((widget) => [widget, new Map()]));
const pending = {};
let deps = null;

function isLocked(widget, styleKey = widgetStore.get(widget).styleKey) {
    return !overlayTemplates.isUnlocked(widget, styleKey);
}

function entries(widget) {
    const { maxEntries } = widgetStore.get(widget);
    return [...tallies[widget].values()]
        .sort((a, b) => b.value - a.value)
        .slice(0, maxEntries)
        .map((entry, index) => ({ rank: index + 1, ...entry }));
}

function statePayload(widget, { previewStyle = null } = {}) {
    const config = widgetStore.get(widget);
    const style = previewStyle || config.styleKey;
    const locked = !previewStyle && isLocked(widget, style);

    return {
        type: 'state',
        widget,
        style,
        title: config.title,
        unit: BOARDS[widget].unit,
        // An empty preview tells the streamer nothing — show sample rows.
        entries: locked ? [] : previewStyle && !tallies[widget].size ? sampleEntries(widget) : entries(widget),
        locked,
        watermark: previewStyle ? isLocked(widget, previewStyle) : false,
    };
}

function broadcastNow(widget) {
    clearTimeout(pending[widget]);
    pending[widget] = null;
    deps?.overlayServer.broadcastWidget(widget, (client) => statePayload(widget, { previewStyle: client.previewStyle }));
}

function scheduleBroadcast(widget) {
    if (pending[widget]) return;
    pending[widget] = setTimeout(() => broadcastNow(widget), BROADCAST_MS);
}

function add(widget, user, amount) {
    const value = Number(amount) || 0;
    if (!BOARDS[widget] || value <= 0) return;

    const key = user?.uniqueId || user?.nickname;
    if (!key) return;

    const entry = tallies[widget].get(key) || { id: key, nickname: user.nickname || key, avatar: user.avatar || null, value: 0 };
    entry.value += value;
    if (user.nickname) entry.nickname = user.nickname;
    if (user.avatar) entry.avatar = user.avatar;
    tallies[widget].set(key, entry);

    scheduleBroadcast(widget);
}

function reset(widget) {
    tallies[widget].clear();
    broadcastNow(widget);
}

function resetAll() {
    for (const widget of Object.keys(BOARDS)) reset(widget);
}

function refreshAll() {
    for (const widget of Object.keys(BOARDS)) broadcastNow(widget);
}

// "Test" button: a few fake viewers so the OBS layout can be checked offline.
const SAMPLE = ['Rina', 'Budi', 'Sari', 'Andi', 'Dewi', 'Joko', 'Maya', 'Tono', 'Lina', 'Agus'];

function sampleEntries(widget) {
    const { maxEntries } = widgetStore.get(widget);
    const base = widget === 'top-gifters' ? 120 : 80;
    return SAMPLE.slice(0, maxEntries).map((nickname, i) => ({ rank: i + 1, id: `sample_${i}`, nickname, avatar: null, value: base * (SAMPLE.length - i) }));
}
function test(widget) {
    const base = widget === 'top-gifters' ? 50 : 30;
    SAMPLE.forEach((name, i) => add(widget, { uniqueId: `test_${name.toLowerCase()}`, nickname: name }, Math.round(base * (SAMPLE.length - i) * (0.6 + Math.random() * 0.8))));
    broadcastNow(widget);
}

function start(engineDeps) {
    deps = engineDeps;

    deps.tiktokConnection.onLiveEvent((liveEvent) => {
        if (liveEvent.type === 'like') add('top-likers', liveEvent.user, liveEvent.count || 1);
        else if (liveEvent.type === 'gift') add('top-gifters', liveEvent.user, liveEvent.diamonds || 0);
    });

    for (const widget of Object.keys(BOARDS)) {
        deps.overlayServer.onWidgetConnect(widget, (client) => statePayload(widget, { previewStyle: client.previewStyle }));
    }
}

module.exports = { start, reset, resetAll, refreshAll, test, isLocked, entries, BOARDS };
