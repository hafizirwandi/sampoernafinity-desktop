const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Plain-text activity log for TikTok LIVE: connection changes, every
// incoming live event and what the Aksi & Event engine did with it. Lets a
// streamer (or support) see *why* an overlay didn't fire without a debugger.
// Kept small: rotated to live-activity.old.log once it passes MAX_BYTES.
const MAX_BYTES = 2 * 1024 * 1024;

function logFilePath() {
    return path.join(app.getPath('userData'), 'live-activity.log');
}

function rotateIfNeeded(file) {
    try {
        if (fs.statSync(file).size > MAX_BYTES) {
            fs.renameSync(file, path.join(path.dirname(file), 'live-activity.old.log'));
        }
    } catch {
        // No file yet — nothing to rotate.
    }
}

function log(message, details) {
    const line = `[${new Date().toISOString()}] ${message}${details !== undefined ? ` ${safeJson(details)}` : ''}`;
    console.log(`[live] ${line}`);

    try {
        const file = logFilePath();
        rotateIfNeeded(file);
        fs.appendFileSync(file, `${line}\n`);
    } catch {
        // Logging must never break the live pipeline.
    }
}

function safeJson(value) {
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

module.exports = { log, logFilePath };
