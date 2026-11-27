const widgetStore = require('./widgetStore');
const overlayTemplates = require('./overlayTemplates');

// Live chat overlay: keeps the latest comments and streams each new one to
// the OBS page, which handles stacking/fading per its style.
const WIDGET = 'chat';
const KEEP = 30;

let messages = [];
let nextId = 1;
let deps = null;

function isLocked(styleKey = widgetStore.get(WIDGET).styleKey) {
    return !overlayTemplates.isUnlocked(WIDGET, styleKey);
}

function statePayload({ previewStyle = null } = {}) {
    const config = widgetStore.get(WIDGET);
    const style = previewStyle || config.styleKey;
    const locked = !previewStyle && isLocked(style);

    return {
        type: 'state',
        widget: WIDGET,
        style,
        maxMessages: config.maxMessages,
        hideAfterSeconds: config.hideAfterSeconds,
        showAvatars: config.showAvatars,
        // Show sample chat in an empty preview so the style is visible.
        messages: locked ? [] : previewStyle && !messages.length ? SAMPLES.slice(0, config.maxMessages).map(([nickname, content], i) => ({ id: -i - 1, nickname, avatar: null, isModerator: i === 1, isSubscriber: i === 2, content, at: 0 })) : messages.slice(-config.maxMessages),
        locked,
        watermark: previewStyle ? isLocked(previewStyle) : false,
    };
}

function broadcastState() {
    deps?.overlayServer.broadcastWidget(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

function push(user, content) {
    const text = String(content || '').trim();
    if (!text) return;

    const message = {
        id: nextId++,
        nickname: user?.nickname || user?.uniqueId || 'Viewer',
        avatar: user?.avatar || null,
        isModerator: !!user?.isModerator,
        isSubscriber: !!user?.isSubscriber,
        content: text.slice(0, 300),
        at: Date.now(),
    };

    messages.push(message);
    if (messages.length > KEEP) messages = messages.slice(-KEEP);

    // Locked (unpaid Pro) overlay links don't receive chat at all.
    const lockedLive = isLocked();
    deps?.overlayServer.broadcastWidget(WIDGET, (client) => (client.previewStyle || !lockedLive ? { type: 'chat', message } : { type: 'noop' }));
}

function clear() {
    messages = [];
    broadcastState();
}

const SAMPLES = [
    ['Rina', 'Halo kak! Salam dari Bandung 👋'],
    ['Budi', 'Mantap live-nya hari ini 🔥'],
    ['Sari', 'Request lagu dong kak'],
    ['Andi', 'Gas terus! 💪'],
    ['Dewi', 'Baru join nih, seru banget'],
];
let sampleIndex = 0;
function test() {
    const [name, text] = SAMPLES[sampleIndex++ % SAMPLES.length];
    push({ uniqueId: `test_${name.toLowerCase()}`, nickname: name, isModerator: sampleIndex % 4 === 0 }, text);
}

function start(engineDeps) {
    deps = engineDeps;
    deps.tiktokConnection.onLiveEvent((liveEvent) => {
        if (liveEvent.type === 'chat') push(liveEvent.user, liveEvent.content);
    });
    deps.overlayServer.onWidgetConnect(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

module.exports = { start, clear, test, isLocked, broadcastState, WIDGET };
