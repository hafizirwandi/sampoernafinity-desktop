const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Overlay style catalog from the server (/api/overlay-templates): names,
// order, and — crucially — which styles this user may use (free, or Pro
// with the "goal-overlay-pro" feature). Cached to disk so the overlay keeps
// working offline; with no cache at all only the built-in free style is
// allowed, so going offline can never unlock Pro styles.
const FALLBACK = {
    has_pro: false,
    templates: [
        { widget: 'goal-like', key: 'like-01', name: 'Classic Bar', description: null, is_free: true, unlocked: true },
        { widget: 'goal-share', key: 'share-01', name: 'Rocket Launch', description: null, is_free: true, unlocked: true },
        { widget: 'goal-follow', key: 'follow-01', name: 'Avatar Row', description: null, is_free: true, unlocked: true },
        { widget: 'tts', key: 'tts-01', name: 'Classic Card', description: null, is_free: true, unlocked: true },
    ],
};

let catalog = null;

function cacheFile() {
    return path.join(app.getPath('userData'), 'overlay-templates.json');
}

function load() {
    if (catalog) return catalog;
    try {
        catalog = JSON.parse(fs.readFileSync(cacheFile(), 'utf-8'));
    } catch {
        catalog = FALLBACK;
    }
    return catalog;
}

async function refresh(fetchCatalog) {
    try {
        const data = await fetchCatalog();
        if (Array.isArray(data?.templates)) {
            catalog = { has_pro: !!data.has_pro, templates: data.templates };
            try {
                fs.writeFileSync(cacheFile(), JSON.stringify(catalog));
            } catch {
                // Cache is a convenience only.
            }
        }
    } catch {
        // Offline / logged out: keep whatever we had.
    }
    return load();
}

// On logout nothing stays unlocked.
function reset() {
    catalog = FALLBACK;
    try {
        fs.unlinkSync(cacheFile());
    } catch {
        // No cache file.
    }
}

function list(widget) {
    return load().templates.filter((t) => t.widget === widget);
}

function find(widget, key) {
    return list(widget).find((t) => t.key === key) || null;
}

function isUnlocked(widget, key) {
    return !!find(widget, key)?.unlocked;
}

// First free style for the widget — what a locked selection falls back to.
function defaultKey(widget) {
    return list(widget).find((t) => t.is_free)?.key || list(widget)[0]?.key || 'like-01';
}

module.exports = { refresh, reset, list, find, isUnlocked, defaultKey, hasPro: () => !!load().has_pro };
