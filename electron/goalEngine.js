const goalStore = require('./goalStore');
const overlayTemplates = require('./overlayTemplates');
const liveLog = require('./liveLog');

// Goal Overlay runtime: counts live progress per goal type, pushes it to
// the OBS widget pages over the overlay WebSocket, and handles "goal
// reached" (run the chosen Aksi, then keep / double / add / reset).
//
// Progress lives in memory and restarts from 0 on every new LIVE
// connection — a goal is per stream, not forever.
const GOALS = {
    like: { widget: 'goal-like', unit: 'Likes' },
    share: { widget: 'goal-share', unit: 'Shares' },
    follow: { widget: 'goal-follow', unit: 'Follows' },
};

const BROADCAST_MS = 250;

const progress = Object.fromEntries(Object.keys(GOALS).map((type) => [type, 0]));
// Goal value we already celebrated, so "keep" doesn't re-fire on every event.
const reachedFor = Object.fromEntries(Object.keys(GOALS).map((type) => [type, null]));
const pendingBroadcast = {};

let deps = null;

function widgetOf(type) {
    return GOALS[type].widget;
}

// The saved style, and whether this user may use it. A Pro style without
// an active subscription is NOT rendered at all — the overlay link shows a
// lock notice instead, so it can't be used on stream unpaid.
function effectiveStyle(type) {
    return goalStore.get(type).styleKey;
}

function isStyleLocked(type, styleKey = goalStore.get(type).styleKey) {
    return !overlayTemplates.isUnlocked(widgetOf(type), styleKey);
}

function statePayload(type, { previewStyle = null } = {}) {
    const config = goalStore.get(type);
    const widget = widgetOf(type);
    const style = previewStyle || effectiveStyle(type);
    const locked = !previewStyle && isStyleLocked(type, style);

    return {
        type: 'state',
        goalType: type,
        style,
        title: config.title,
        current: progress[type],
        goal: config.goal,
        unit: GOALS[type].unit,
        // Previews of locked styles carry a watermark so they're useless on stream.
        watermark: previewStyle ? !overlayTemplates.isUnlocked(widget, previewStyle) : false,
        // The real overlay link with an unpaid Pro style: render nothing usable.
        locked,
    };
}

function broadcastNow(type) {
    clearTimeout(pendingBroadcast[type]);
    pendingBroadcast[type] = null;
    deps?.overlayServer.broadcastWidget(widgetOf(type), (client) => statePayload(type, { previewStyle: client.previewStyle }));
}

// Likes arrive in floods; coalesce to a few updates per second.
function scheduleBroadcast(type) {
    if (pendingBroadcast[type]) return;
    pendingBroadcast[type] = setTimeout(() => broadcastNow(type), BROADCAST_MS);
}

function handleReached(type) {
    const config = goalStore.get(type);
    const reachedGoal = config.goal;
    const reachedAt = progress[type];

    liveLog.log(`goal:${type} reached`, { current: reachedAt, goal: reachedGoal, then: config.whenReached });

    // All state changes happen synchronously, BEFORE the (async) action runs:
    // likes keep arriving while an action plays, and they must not see the
    // old goal and fire it again.
    applyWhenReached(type, config, reachedGoal);

    deps?.overlayServer.broadcastWidget(widgetOf(type), () => ({ type: 'reached', goalType: type, goal: reachedGoal }));
    broadcastNow(type);

    if (config.actionId && deps?.runAction) {
        Promise.resolve()
            .then(() => deps.runAction(config.actionId, { likeCount: type === 'like' ? reachedAt : undefined, count: reachedGoal, nickname: 'Goal', username: 'goal' }))
            .catch((error) => liveLog.log(`goal:${type} action failed`, error?.message || String(error)));
    }
}

function applyWhenReached(type, config, reachedGoal) {
    switch (config.whenReached) {
        case 'double':
            goalStore.setTarget(type, reachedGoal * 2);
            break;
        case 'add':
            goalStore.setTarget(type, reachedGoal + (config.addAmount || 1000));
            break;
        case 'reset':
            progress[type] = 0;
            break;
        default:
            // keep: the goal is done — freeze the counter exactly at the goal.
            progress[type] = reachedGoal;
            break;
    }

    reachedFor[type] = config.whenReached === 'keep' ? reachedGoal : null;
}

function add(type, amount) {
    const value = Math.floor(Number(amount));
    if (!GOALS[type] || !Number.isFinite(value) || value <= 0) return;

    const config = goalStore.get(type);
    const goal = config.goal;

    // "Keep" mode stops counting once the goal is reached; it only resumes
    // after a reset or when the goal is raised.
    if (config.whenReached === 'keep' && reachedFor[type] === goal) return;

    progress[type] += value;

    if (progress[type] >= goal && reachedFor[type] !== goal) {
        handleReached(type);
        return;
    }

    scheduleBroadcast(type);
}

function reset(type) {
    progress[type] = 0;
    reachedFor[type] = null;
    broadcastNow(type);
}

function resetAll() {
    for (const type of Object.keys(GOALS)) reset(type);
}

function getProgress(type) {
    return progress[type];
}

// Called after settings change in the app so open OBS pages update live.
function refresh(type) {
    const config = goalStore.get(type);

    if (config.whenReached === 'keep' && reachedFor[type] !== null && progress[type] >= config.goal) {
        // Goal lowered to (or below) a count already reached: stay stopped
        // at the new goal without celebrating again.
        progress[type] = config.goal;
        reachedFor[type] = config.goal;
    } else if (reachedFor[type] !== config.goal || config.whenReached !== 'keep') {
        // Goal raised, or switched to another mode: counting resumes.
        reachedFor[type] = null;
    }

    broadcastNow(type);
}

// deps: { tiktokConnection, overlayServer, runAction(actionId, ctx) }
function start(engineDeps) {
    deps = engineDeps;

    deps.tiktokConnection.onLiveEvent((liveEvent) => {
        if (liveEvent.type === 'like') add('like', liveEvent.count || 1);
        else if (liveEvent.type === 'share') add('share', 1);
        else if (liveEvent.type === 'follow') add('follow', 1);
    });

    for (const type of Object.keys(GOALS)) {
        deps.overlayServer.onWidgetConnect(widgetOf(type), (client) => statePayload(type, { previewStyle: client.previewStyle }));
    }
}

function refreshAll() {
    for (const type of Object.keys(GOALS)) refresh(type);
}

module.exports = { start, add, reset, resetAll, refresh, refreshAll, getProgress, effectiveStyle, isStyleLocked, GOALS };
