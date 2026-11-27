// Which paid features the signed-in user may use, as reported by the server
// (`features` on /api/user — free features + active subscriptions). The UI
// hides locked menus, but the engines below also check here so features
// configured before a subscription lapsed don't keep firing during a live.
//
// Feature keys come from the server's FeatureSeeder.
const FEATURES = {
    AKSI_EVENT: 'interaksi-aktivitas',
    SOUNDBOARD: 'soundboard',
    TTS: 'tts',
};

let featureKeys = new Set();
let onChange = null;

function setFromUser(user) {
    featureKeys = new Set(Array.isArray(user?.features) ? user.features : []);
    if (onChange) onChange();
}

function clear() {
    featureKeys = new Set();
    if (onChange) onChange();
}

function has(featureKey) {
    return featureKeys.has(featureKey);
}

function onEntitlementsChange(callback) {
    onChange = callback;
}

module.exports = { FEATURES, setFromUser, clear, has, onEntitlementsChange };
