const statsStore = require('./statsStore');
const eulerKeyStore = require('./eulerKeyStore');
const liveLog = require('./liveLog');

// tiktok-live-connector ships as an ES module; Electron's bundled Node (20.x)
// can't require() it synchronously, so it's loaded lazily via dynamic import
// and cached on first use.
let modulePromise = null;

function loadModule() {
    if (!modulePromise) {
        modulePromise = import('tiktok-live-connector');
    }

    return modulePromise;
}

let connection = null;
let currentSessionId = null;
let state = { status: 'idle', username: null, error: null };
let onChange = null;
const liveEventListeners = new Set();

// Top gifter for the CURRENT live session only (resets every time a session
// starts/ends) — distinct from statsStore's multi-day leaderboard, which is
// a rolling aggregate across sessions and answers a different question.
let topGifterTotals = new Map();
let topGifterId = null;

function setState(next) {
    state = { ...state, ...next };
    liveLog.log(`connection:${state.status}`, { username: state.username, error: state.error || undefined });
    if (onChange) onChange(state);
}

function onStateChange(callback) {
    onChange = callback;
}

function getState() {
    return state;
}

// Several engines subscribe to the same live stream (eventEngine for
// Aksi & Event, soundboardEngine for Suara, ttsEngine for baca komentar), so
// this must keep EVERY listener — a single stored callback meant only the
// last one registered (ttsEngine) ever received live events.
function onLiveEvent(callback) {
    liveEventListeners.add(callback);
    return () => liveEventListeners.delete(callback);
}

function summarizeEvent(event) {
    return {
        user: event.user?.uniqueId,
        ...(event.giftName ? { gift: event.giftName, diamonds: event.diamonds, repeat: event.repeatCount } : {}),
        ...(event.content ? { comment: event.content } : {}),
        ...(event.type === 'like' ? { count: event.count } : {}),
    };
}

function emitLiveEvent(event) {
    // Likes/joins arrive in floods; log them compactly but still log them —
    // they're exactly the triggers people wonder about.
    liveLog.log(`event:${event.type}`, summarizeEvent(event));
    liveLog.log(`dispatch to ${liveEventListeners.size} listener(s)`);

    for (const listener of liveEventListeners) {
        // Isolated per listener: one engine throwing (sync or async) must not
        // stop the others from reacting to the same event.
        try {
            Promise.resolve(listener(event)).catch((error) => console.error('live event listener error:', error));
        } catch (error) {
            console.error('live event listener error:', error);
        }
    }
}

function resetTopGifter() {
    topGifterTotals = new Map();
    topGifterId = null;
}

function recordTopGifter(uniqueId, diamonds) {
    if (!uniqueId || !diamonds) return;

    const total = (topGifterTotals.get(uniqueId) || 0) + diamonds;
    topGifterTotals.set(uniqueId, total);

    if (!topGifterId || total > (topGifterTotals.get(topGifterId) || 0)) {
        topGifterId = uniqueId;
    }
}

function getTopGifterUniqueId() {
    return topGifterId;
}

// 1-based rank of a viewer among this session's gifters by total diamonds
// (1 = the single top gifter), or null if they haven't gifted at all —
// used for "minimum top gifter rank" style checks (e.g. TTS access for the
// top 3 gifters), not just the single #1 spot that getTopGifterUniqueId()
// answers.
function getGifterRank(uniqueId) {
    if (!uniqueId || !topGifterTotals.has(uniqueId)) return null;

    const sorted = [...topGifterTotals.entries()].sort((a, b) => b[1] - a[1]);
    const index = sorted.findIndex(([id]) => id === uniqueId);

    return index === -1 ? null : index + 1;
}

// The modern TikTokLiveConnection payloads expose user identity via
// `user.displayId` (not `user.uniqueId`, which only existed on the
// deprecated legacy client) and role flags via `userIdentity` on chat/gift
// messages; other event types don't carry `userIdentity`, so those fall
// back to the equivalent raw fields on `user`.
function deriveUserInfo(data) {
    const user = data.user || {};
    const identity = data.userIdentity;

    return {
        uniqueId: user.displayId || undefined,
        nickname: user.nickname,
        // Small profile picture for overlays (leaderboards, chat).
        avatar: user.avatarThumb?.urlList?.[0] || undefined,
        isFollower: identity ? !!identity.isFollowerOfAnchor : !!user.isFollower,
        isSubscriber: identity ? !!identity.isSubscriberOfAnchor : !!user.subscribeInfo?.isSubscribe,
        isModerator: identity ? !!identity.isModeratorOfAnchor : !!user.userAttr?.isAdmin,
        // "Friend" = mutual follow. userIdentity carries this directly on
        // chat/gift; other event types fall back to the raw follow flags.
        isFriend: identity ? !!identity.isMutualFollowingWithAnchor : !!(user.isFollower && user.isFollowing),
        // fansLevel comes through as a string on the proto message.
        teamLevel: Number(user.fansClubInfo?.fansLevel) || 0,
    };
}

function endCurrentSession() {
    if (currentSessionId) {
        statsStore.endSession(currentSessionId);
        currentSessionId = null;
    }

    resetTopGifter();
}

async function disconnect() {
    const current = connection;
    connection = null;

    if (current) {
        try {
            await current.disconnect();
        } catch {
            // Tearing it down anyway; nothing useful to do with a close error.
        }
    }

    endCurrentSession();
    setState({ status: 'idle', error: null });
}

async function connect(rawUsername) {
    const username = String(rawUsername || '').trim().replace(/^@/, '');

    if (!username) {
        throw new Error('Username TikTok wajib diisi.');
    }

    await disconnect();

    setState({ status: 'connecting', username, error: null });

    const { TikTokLiveConnection, ControlEvent, WebcastEvent, UserOfflineError, SignConfig } = await loadModule();

    // Euler Stream API key entered by the user in the Connection panel.
    // SignConfig is global to the library, so it's (re)assigned on every
    // connect — that way removing the key in the UI actually takes effect
    // instead of the previous key lingering.
    const eulerKey = eulerKeyStore.loadKey();
    SignConfig.apiKey = eulerKey || process.env.SIGN_API_KEY || undefined;

    // The library's options argument is accessed unconditionally internally,
    // so an explicit {} is required even though it's documented as optional.
    // enableExtendedGiftInfo stays OFF: it fetches the room gift list via a
    // signed request (fetchWebcastSignatureFromEulerRoute), which Euler only
    // allows on the paid Business plan — with it on, connect fails for every
    // free/Starter key. Gift messages already carry gift.diamondCount, so
    // the extended info isn't needed for diamond totals.
    const live = new TikTokLiveConnection(username, { enableExtendedGiftInfo: false });

    live.on(ControlEvent.DISCONNECTED, () => {
        if (connection === live) {
            connection = null;
            endCurrentSession();
            setState({ status: 'idle', error: null });
        }
    });

    live.on(WebcastEvent.STREAM_END, () => {
        if (connection === live) {
            connection = null;
            endCurrentSession();
            setState({ status: 'idle', error: 'Live sudah berakhir.' });
        }
    });

    live.on(WebcastEvent.GIFT, (data) => {
        const user = deriveUserInfo(data);

        // Streakable gifts (gift.type === 1) fire repeatedly while the combo
        // is in progress; only the final tick (repeatEnd === 1) carries the
        // true total, so intermediate ticks are skipped here.
        const isStreakable = data.gift?.type === 1;
        if (isStreakable && data.repeatEnd !== 1) return;

        const unitDiamonds = data.gift?.diamondCount ?? data.extendedGiftInfo?.diamondCount ?? 0;
        const repeatCount = data.repeatCount || 1;
        const diamonds = unitDiamonds * repeatCount;
        const giftName = data.gift?.name || data.extendedGiftInfo?.name || 'Gift';

        statsStore.recordGift(currentSessionId, {
            uniqueId: user.uniqueId,
            nickname: user.nickname,
            diamonds,
            giftName,
        });

        recordTopGifter(user.uniqueId, diamonds);

        emitLiveEvent({
            type: 'gift',
            user,
            giftId: data.gift?.id,
            giftName,
            // Public CDN image, usable by OBS-loaded overlay pages.
            giftImage: data.gift?.image?.urlList?.[0] || undefined,
            diamonds,
            repeatCount,
            comboCount: data.comboCount,
        });
    });

    live.on(WebcastEvent.FOLLOW, (data) => {
        const user = deriveUserInfo(data);

        statsStore.recordFollow(currentSessionId, {
            uniqueId: user.uniqueId,
            nickname: user.nickname,
        });

        emitLiveEvent({ type: 'follow', user });
    });

    live.on(WebcastEvent.SHARE, (data) => {
        const user = deriveUserInfo(data);

        statsStore.recordShare(currentSessionId, {
            uniqueId: user.uniqueId,
            nickname: user.nickname,
        });

        emitLiveEvent({ type: 'share', user });
    });

    live.on(WebcastEvent.CHAT, (data) => {
        emitLiveEvent({ type: 'chat', user: deriveUserInfo(data), content: data.content });
    });

    live.on(WebcastEvent.LIKE, (data) => {
        emitLiveEvent({ type: 'like', user: deriveUserInfo(data), count: data.count, total: data.total });
    });

    live.on(WebcastEvent.MEMBER, (data) => {
        const user = deriveUserInfo(data);

        // MemberMessageAction 3 = MEMBER_MESSAGE_ACTION_SUBSCRIBED; every
        // other action (1 = joined, plus assorted rarer ones) is treated as
        // a room join since that's the only other case triggers care about.
        if (data.action === 3) {
            emitLiveEvent({ type: 'subscribe', user, memberCount: data.memberCount });
            return;
        }

        emitLiveEvent({ type: 'join', user, memberCount: data.memberCount });
    });

    try {
        await live.connect();
        connection = live;
        currentSessionId = statsStore.startSession(username);
        resetTopGifter();
        setState({ status: 'connected', username, error: null });

        return getState();
    } catch (error) {
        let message = 'Gagal terhubung. Coba lagi.';

        const raw = String(error?.message || '');

        if (error instanceof UserOfflineError) {
            message = `@${username} sedang tidak live sekarang.`;
        } else if (/eulerstream|business plan|api key|apikey|unauthori[sz]ed/i.test(raw)) {
            message = eulerKey
                ? `Euler Stream API Key ditolak atau paket kamu belum mendukung fitur ini. Periksa kembali key / paket di eulerstream.com. (${raw})`
                : `Euler Stream API Key belum diisi. Masukkan API Key dari eulerstream.com pada kolom "Euler Stream API Key" di atas, lalu coba lagi. (${raw})`;
        } else if (raw) {
            message = error.message;
        }

        setState({ status: 'error', username, error: message });
        throw new Error(message);
    }
}

// Simulator: push a synthetic live event through the exact same listeners
// as a real stream (Aksi & Event, Suara, TTS, goals, leaderboards, chat),
// without touching the recorded live stats.
function simulate(event) {
    emitLiveEvent({ ...event, simulated: true });
}

module.exports = { connect, disconnect, getState, onStateChange, onLiveEvent, getTopGifterUniqueId, getGifterRank, simulate };
