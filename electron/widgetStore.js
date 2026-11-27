const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Settings for the non-goal overlay widgets (leaderboards, chat). Goals
// keep their own goalStore because their fields are different.
const DEFAULTS = {
    'top-likers': { title: 'Top Pemberi Like', maxEntries: 5, styleKey: 'likers-01' },
    'top-gifters': { title: 'Top Pengirim Gift', maxEntries: 5, styleKey: 'gifters-01' },
    chat: { maxMessages: 6, hideAfterSeconds: 0, showAvatars: true, styleKey: 'chat-01' },
    subathon: {
        title: 'SUBATHON',
        initialMinutes: 60,
        // Seconds added per event; 0 disables that source.
        secondsPerCoin: 10,
        secondsPerFollow: 30,
        secondsPerShare: 10,
        secondsPerSubscribe: 300,
        secondsPer100Likes: 10,
        // 0 = no cap.
        maxHours: 0,
        styleKey: 'timer-01',
    },
    'gift-alert': { minDiamonds: 1, durationSeconds: 5, showCombo: true, styleKey: 'giftfx-01' },
    voting: {
        title: 'Pilih favoritmu!',
        // comment: viewers type an option's keyword · gift: each option is mapped to a gift
        mode: 'comment',
        options: [
            { id: 'a', label: 'Pilihan A', keyword: '1', giftId: null, giftName: null, giftImage: null },
            { id: 'b', label: 'Pilihan B', keyword: '2', giftId: null, giftName: null, giftImage: null },
        ],
        // Gift mode: one vote per gift sent, or votes = diamonds spent.
        countBy: 'gifts',
        // Comment mode: only a viewer's first valid vote counts.
        oneVotePerViewer: true,
        // Auto-stop after N seconds (0 = stop manually).
        voteDurationSeconds: 0,
        styleKey: 'vote-01',
    },
};

let data = null;

function filePath() {
    return path.join(app.getPath('userData'), 'widgets.json');
}

function load() {
    if (data) return data;
    try {
        data = JSON.parse(fs.readFileSync(filePath(), 'utf-8'));
    } catch {
        data = {};
    }
    for (const [widget, defaults] of Object.entries(DEFAULTS)) {
        data[widget] = { ...defaults, ...(data[widget] || {}) };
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

function get(widget) {
    const store = load();
    if (!store[widget]) throw new Error(`Widget "${widget}" tidak dikenal.`);
    return store[widget];
}

function clampInt(value, min, max, fallback) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const MAX_OPTIONS = 6;

function sanitizeOptions(list) {
    if (!Array.isArray(list) || list.length < 2) throw new Error('Voting butuh minimal 2 pilihan.');
    if (list.length > MAX_OPTIONS) throw new Error(`Maksimal ${MAX_OPTIONS} pilihan.`);

    const seenIds = new Set();
    return list.map((option, index) => {
        let id = String(option?.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || `opt${index + 1}`;
        while (seenIds.has(id)) id = `${id}_${index}`;
        seenIds.add(id);
        const image = String(option?.giftImage || '');
        return {
            id,
            label: String(option?.label || `Pilihan ${index + 1}`).trim().slice(0, 40) || `Pilihan ${index + 1}`,
            keyword: String(option?.keyword ?? String(index + 1)).trim().slice(0, 20),
            giftId: option?.giftId ? String(option.giftId) : null,
            giftName: option?.giftName ? String(option.giftName).trim().slice(0, 40) : null,
            giftImage: /^https?:\/\//.test(image) ? image : null,
        };
    });
}

function update(widget, patch = {}) {
    const config = get(widget);

    if (patch.title !== undefined) config.title = String(patch.title).slice(0, 60);
    if (patch.maxEntries !== undefined) config.maxEntries = clampInt(patch.maxEntries, 1, 10, 5);
    if (patch.maxMessages !== undefined) config.maxMessages = clampInt(patch.maxMessages, 1, 20, 6);
    if (patch.hideAfterSeconds !== undefined) config.hideAfterSeconds = clampInt(patch.hideAfterSeconds, 0, 600, 0);
    if (patch.showAvatars !== undefined) config.showAvatars = Boolean(patch.showAvatars);
    if (patch.initialMinutes !== undefined) config.initialMinutes = clampInt(patch.initialMinutes, 1, 24 * 60, 60);
    for (const key of ['secondsPerCoin', 'secondsPerFollow', 'secondsPerShare', 'secondsPerSubscribe', 'secondsPer100Likes']) {
        if (patch[key] !== undefined) config[key] = clampInt(patch[key], 0, 3600, 0);
    }
    if (patch.maxHours !== undefined) config.maxHours = clampInt(patch.maxHours, 0, 720, 0);
    if (patch.minDiamonds !== undefined) config.minDiamonds = clampInt(patch.minDiamonds, 1, 1_000_000, 1);
    if (patch.durationSeconds !== undefined) config.durationSeconds = clampInt(patch.durationSeconds, 2, 30, 5);
    if (patch.showCombo !== undefined) config.showCombo = Boolean(patch.showCombo);
    if (patch.mode !== undefined) {
        if (!['comment', 'gift'].includes(patch.mode)) throw new Error('Mode voting tidak valid.');
        config.mode = patch.mode;
    }
    if (patch.countBy !== undefined) config.countBy = patch.countBy === 'diamonds' ? 'diamonds' : 'gifts';
    if (patch.oneVotePerViewer !== undefined) config.oneVotePerViewer = Boolean(patch.oneVotePerViewer);
    if (patch.voteDurationSeconds !== undefined) config.voteDurationSeconds = clampInt(patch.voteDurationSeconds, 0, 3600, 0);
    if (patch.options !== undefined) config.options = sanitizeOptions(patch.options);
    if (patch.styleKey !== undefined) config.styleKey = String(patch.styleKey);

    persist();
    return config;
}

module.exports = { get, update, DEFAULTS };
