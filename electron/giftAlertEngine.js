const widgetStore = require('./widgetStore');
const overlayTemplates = require('./overlayTemplates');
const giftsStore = require('./giftsStore');

// "Animasi Gift LIVE": every gift (above a minimum) becomes an on-screen
// animation. Alerts play one at a time from a queue so big gift bursts
// don't overlap.
const WIDGET = 'gift-alert';
const MAX_QUEUE = 50;

const queue = [];
let playing = false;
let deps = null;

function config() {
    return widgetStore.get(WIDGET);
}

function isLocked(styleKey = config().styleKey) {
    return !overlayTemplates.isUnlocked(WIDGET, styleKey);
}

function statePayload({ previewStyle = null } = {}) {
    const cfg = config();
    const style = previewStyle || cfg.styleKey;
    return {
        type: 'state',
        widget: WIDGET,
        style,
        durationSeconds: cfg.durationSeconds,
        showCombo: cfg.showCombo,
        locked: !previewStyle && isLocked(style),
        watermark: previewStyle ? isLocked(previewStyle) : false,
        preview: !!previewStyle,
        // Real gift artwork for the in-app preview loop.
        sampleImage: previewStyle ? sampleGiftImage() : undefined,
    };
}

let cachedSample;
function sampleGiftImage() {
    if (cachedSample !== undefined) return cachedSample;
    const gifts = giftsStore.getAll().gifts;
    const rose = gifts.find((g) => String(g.name).trim().toLowerCase() === 'rose' && g.imageUrl);
    cachedSample = rose?.imageUrl || gifts.find((g) => g.imageUrl)?.imageUrl || null;
    return cachedSample;
}

function broadcastState() {
    deps?.overlayServer.broadcastWidget(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

// The live event usually carries the gift image; fall back to the synced
// catalog (public CDN URL — OBS can't load the app-local gift-asset:// copy).
function giftImageFor(event) {
    if (event.giftImage) return event.giftImage;
    const id = String(event.giftId || '');
    const hit = id && giftsStore.getAll().gifts.find((g) => String(g.tiktokId) === id);
    return hit?.imageUrl || null;
}

function playNext() {
    if (playing || !queue.length) return;
    playing = true;
    const alert = queue.shift();
    const cfg = config();
    const locked = isLocked();

    deps?.overlayServer.broadcastWidget(WIDGET, (client) => (client.previewStyle || !locked ? { type: 'alert', alert, durationSeconds: cfg.durationSeconds } : { type: 'noop' }));

    setTimeout(() => {
        playing = false;
        playNext();
    }, cfg.durationSeconds * 1000 + 700);
}

function enqueue(event) {
    const cfg = config();
    if ((event.diamonds || 0) < cfg.minDiamonds) return;
    if (queue.length >= MAX_QUEUE) queue.shift();

    queue.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        nickname: event.user?.nickname || event.user?.uniqueId || 'Viewer',
        avatar: event.user?.avatar || null,
        giftName: event.giftName || 'Gift',
        giftImage: giftImageFor(event),
        repeatCount: event.repeatCount || 1,
        diamonds: event.diamonds || 0,
    });
    playNext();
}

function test() {
    const gifts = giftsStore.getAll().gifts.filter((g) => g.type !== 'sticker' && g.imageUrl && g.coin >= 1);
    const pick = gifts.length ? gifts[Math.floor(Math.random() * gifts.length)] : { name: 'Rose', coin: 1, imageUrl: null, tiktokId: '5655' };
    const repeat = [1, 1, 3, 5, 10][Math.floor(Math.random() * 5)];
    enqueue({ user: { nickname: 'Rina Ayu' }, giftId: pick.tiktokId, giftName: String(pick.name).trim(), giftImage: pick.imageUrl, repeatCount: repeat, diamonds: Math.max(config().minDiamonds, (pick.coin || 1) * repeat) });
}

function clear() {
    queue.length = 0;
}

function start(engineDeps) {
    deps = engineDeps;
    deps.tiktokConnection.onLiveEvent((event) => {
        if (event.type === 'gift') enqueue(event);
    });
    deps.overlayServer.onWidgetConnect(WIDGET, (client) => statePayload({ previewStyle: client.previewStyle }));
}

module.exports = { start, test, clear, isLocked, broadcastState, WIDGET };
