// Which paid feature (server Feature key) unlocks each sidebar panel.
// Panels not listed here are always available (Dashboard, Paket,
// Connection, Gift catalog, Analytics, …). Keep in sync with
// electron/entitlements.js and the server's FeatureSeeder.
export const PANEL_FEATURES = {
    'aksi-event': 'interaksi-aktivitas',
    // Overlay is open to everyone: the Goal Overlay has a free style; its
    // Pro styles are gated per style (overlay templates), not per menu.
    soundboard: 'soundboard',
    tts: 'tts',
};

export function canAccessPanel(user, panelKey) {
    const required = PANEL_FEATURES[panelKey];
    if (!required) return true;
    return Array.isArray(user?.features) && user.features.includes(required);
}
