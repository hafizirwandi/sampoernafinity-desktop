const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

// Euler Stream (eulerstream.com) API key used by tiktok-live-connector to
// sign TikTok LIVE requests. Stored per-machine in userData, encrypted with
// the OS keychain via safeStorage when available — same scheme as tokenStore.

function keyFilePath() {
    return path.join(app.getPath('userData'), 'euler.key');
}

function saveKey(key) {
    const value = String(key || '').trim();
    if (!value) {
        clearKey();
        return;
    }

    const dir = app.getPath('userData');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(value, 'utf-8');

    fs.writeFileSync(keyFilePath(), data);
}

function loadKey() {
    const file = keyFilePath();
    if (!fs.existsSync(file)) return null;

    const data = fs.readFileSync(file);

    try {
        const value = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString('utf-8');
        return value.trim() || null;
    } catch {
        return null;
    }
}

function clearKey() {
    const file = keyFilePath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
}

// The renderer only ever sees a masked preview, never the full key.
function getKeyInfo() {
    const key = loadKey();
    if (!key) return { hasKey: false, masked: '' };

    const masked = key.length <= 8 ? '•'.repeat(key.length) : `${key.slice(0, 4)}${'•'.repeat(8)}${key.slice(-4)}`;

    return { hasKey: true, masked };
}

module.exports = { saveKey, loadKey, clearKey, getKeyInfo };
