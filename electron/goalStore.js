const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Goal Overlay settings, one entry per goal type. Only "like" exists for
// now; new goal types (gifts, follows, …) slot in as more keys here.
const DEFAULTS = {
    like: {
        goal: 1000,
        title: 'Like Goal',
        // keep | double | add | reset — what happens to the goal once reached.
        whenReached: 'keep',
        addAmount: 1000,
        // Aksi to run when the goal is reached (null = none).
        actionId: null,
        styleKey: 'like-01',
    },
    share: {
        goal: 50,
        title: 'Share Goal',
        whenReached: 'keep',
        addAmount: 50,
        actionId: null,
        styleKey: 'share-01',
    },
    follow: {
        goal: 100,
        title: 'Follow Goal',
        whenReached: 'keep',
        addAmount: 100,
        actionId: null,
        styleKey: 'follow-01',
    },
};

const WHEN_REACHED = ['keep', 'double', 'add', 'reset'];

let data = null;

function filePath() {
    return path.join(app.getPath('userData'), 'goals.json');
}

function load() {
    if (data) return data;
    try {
        data = JSON.parse(fs.readFileSync(filePath(), 'utf-8'));
    } catch {
        data = {};
    }
    for (const [type, defaults] of Object.entries(DEFAULTS)) {
        data[type] = { ...defaults, ...(data[type] || {}) };
    }
    return data;
}

function persist() {
    try {
        fs.writeFileSync(filePath(), JSON.stringify(data, null, 2));
    } catch {
        // In-memory copy still serves this session.
    }
}

function get(type) {
    const store = load();
    if (!store[type]) throw new Error(`Goal "${type}" tidak dikenal.`);
    return store[type];
}

function update(type, patch = {}) {
    const goal = get(type);

    if (patch.goal !== undefined) {
        const value = Math.floor(Number(patch.goal));
        if (!Number.isFinite(value) || value < 1) throw new Error('Target harus angka minimal 1.');
        goal.goal = Math.min(value, 1_000_000_000);
    }
    if (patch.title !== undefined) goal.title = String(patch.title).slice(0, 60);
    if (patch.whenReached !== undefined) {
        if (!WHEN_REACHED.includes(patch.whenReached)) throw new Error('Pilihan "saat tercapai" tidak valid.');
        goal.whenReached = patch.whenReached;
    }
    if (patch.addAmount !== undefined) {
        const value = Math.floor(Number(patch.addAmount));
        goal.addAmount = Number.isFinite(value) && value > 0 ? value : 1000;
    }
    if (patch.actionId !== undefined) goal.actionId = patch.actionId || null;
    if (patch.styleKey !== undefined) goal.styleKey = String(patch.styleKey);

    persist();
    return goal;
}

// Goal target changes made by the engine itself (double/add after reaching).
function setTarget(type, value) {
    get(type).goal = value;
    persist();
}

module.exports = { get, update, setTarget, WHEN_REACHED };
