const statsStore = require('./statsStore');

// Pushes locally recorded LIVE sessions to the server so the web member
// area's Analytics shows the same numbers as the desktop app. Only sessions
// that changed since the last successful push are sent.
const INTERVAL_MS = 5 * 60 * 1000;
const BATCH = 50;

const lastSent = new Map(); // session id -> fingerprint
let timer = null;
let running = false;
let send = null;

function fingerprint(s) {
    return [s.endedAt, s.diamonds, s.newFollowers, s.newSubscribers, s.shares, Object.keys(s.gifters || {}).length, (s.followers || []).length].join('|');
}

function toPayload(s) {
    return {
        id: s.id,
        username: s.username,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        diamonds: s.diamonds || 0,
        newFollowers: s.newFollowers || 0,
        newSubscribers: s.newSubscribers || 0,
        shares: s.shares || 0,
        gifters: Object.values(s.gifters || {}).sort((a, b) => b.diamonds - a.diamonds).slice(0, 50),
        gifts: s.gifts || {},
        sharers: Object.values(s.sharers || {}).sort((a, b) => b.count - a.count).slice(0, 50),
        followers: (s.followers || []).slice(-50),
    };
}

async function syncNow() {
    if (running || !send) return;
    running = true;
    try {
        const changed = statsStore.getSessionsSince(60).filter((s) => lastSent.get(s.id) !== fingerprint(s));
        for (let i = 0; i < changed.length; i += BATCH) {
            const batch = changed.slice(i, i + BATCH);
            await send({ sessions: batch.map(toPayload) });
            batch.forEach((s) => lastSent.set(s.id, fingerprint(s)));
        }
    } catch {
        // Offline or logged out — retried on the next tick.
    } finally {
        running = false;
    }
}

// sendFn(payload) posts to /api/live-sessions/sync with the auth token.
function start(sendFn) {
    send = sendFn;
    clearInterval(timer);
    timer = setInterval(syncNow, INTERVAL_MS);
    syncNow();
}

// After logout the next account must re-send everything.
function reset() {
    lastSent.clear();
}

module.exports = { start, syncNow, reset };
