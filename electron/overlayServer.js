const { app } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const overlayStore = require('./overlayStore');
const liveLog = require('./liveLog');
const gtaBridge = require('./gtaBridge');

const OVERLAY_PAGE_DIR = path.join(__dirname, 'overlay-page');
const PREFERRED_PORT = 51820;

let server = null;
let wss = null;
let onScreenStatusChange = null;

// screenId -> { queue: [], active: <payload>|null, timeout, sockets: Set<WebSocket> }
const screens = new Map();

// Widget pages (Goal Overlay, …): widget -> Set<{ socket, previewStyle }>.
// Unlike Screens there's no queue — they just mirror live state.
const widgetClients = new Map();
const widgetConnectHandlers = new Map();

function onWidgetConnect(widget, buildInitialPayload) {
    widgetConnectHandlers.set(widget, buildInitialPayload);
}

// buildPayload(client) lets each client get its own view (e.g. a preview
// of a specific style) of the same state.
function broadcastWidget(widget, buildPayload) {
    for (const client of widgetClients.get(widget) || []) {
        if (client.socket.readyState !== client.socket.OPEN) continue;
        try {
            client.socket.send(JSON.stringify(buildPayload(client)));
        } catch {
            // One bad client must not stop the others.
        }
    }
}

function widgetClientCount(widget) {
    return [...(widgetClients.get(widget) || [])].filter((client) => !client.previewStyle).length;
}

function getScreenState(screenId) {
    if (!screens.has(screenId)) {
        screens.set(screenId, { queue: [], active: null, timeout: null, sockets: new Set() });
    }

    return screens.get(screenId);
}

function onScreenStatus(callback) {
    onScreenStatusChange = callback;
}

function notifyStatus(screenId) {
    liveLog.log(`overlay screen ${screenId}: ${getScreenState(screenId).sockets.size} client(s) connected`);
    if (!onScreenStatusChange) return;
    onScreenStatusChange({ screenId, connected: getScreenState(screenId).sockets.size > 0 });
}

const CONTENT_TYPES = {
    '.html': 'text/html',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
};

function serveFile(req, res, filePath) {
    fs.stat(filePath, (err, stat) => {
        if (err) {
            res.writeHead(404);
            res.end('Not found');
            return;
        }

        const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        const range = req.headers.range;

        if (range) {
            const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
            const start = parseInt(startStr, 10) || 0;
            const end = endStr ? parseInt(endStr, 10) : stat.size - 1;

            res.writeHead(206, {
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1,
                'Content-Type': contentType,
            });
            fs.createReadStream(filePath, { start, end }).pipe(res);
            return;
        }

        res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
        fs.createReadStream(filePath).pipe(res);
    });
}

function handleRequest(req, res) {
    const url = new URL(req.url, 'http://localhost');

    if (url.pathname === '/overlay.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'overlay.html'));
        return;
    }

    if (url.pathname === '/widget/goal.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'goal.html'));
        return;
    }

    if (url.pathname === '/widget/leaderboard.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'leaderboard.html'));
        return;
    }

    if (url.pathname === '/widget/chat.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'chat.html'));
        return;
    }

    if (url.pathname === '/widget/subathon.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'subathon.html'));
        return;
    }

    if (url.pathname === '/widget/giftalert.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'giftalert.html'));
        return;
    }

    // GTA V companion script polls here for queued effects.
    if (url.pathname === '/game/gta/poll') {
        if (url.searchParams.get('token') !== overlayStore.getSettings().token) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }
        const body = gtaBridge.poll(url.searchParams.get('v'));
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(body);
        return;
    }

    if (url.pathname === '/widget/tts.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'tts.html'));
        return;
    }

    // Google TTS audio for the Overlay TTS page (short-lived cache files).
    if (url.pathname.startsWith('/tts-audio/')) {
        if (url.searchParams.get('token') !== overlayStore.getSettings().token) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }
        const fileName = path.basename(url.pathname.slice('/tts-audio/'.length));
        serveFile(req, res, path.join(app.getPath('userData'), 'tts-cache', fileName));
        return;
    }

    if (url.pathname === '/widget/voting.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'voting.html'));
        return;
    }

    if (url.pathname === '/widget/snake.html') {
        serveFile(req, res, path.join(OVERLAY_PAGE_DIR, 'snake.html'));
        return;
    }

    if (url.pathname.startsWith('/media/')) {
        const settings = overlayStore.getSettings();
        if (url.searchParams.get('token') !== settings.token) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }

        const fileName = path.basename(url.pathname.slice('/media/'.length));
        serveFile(req, res, path.join(app.getPath('userData'), 'action-media', fileName));
        return;
    }

    res.writeHead(404);
    res.end('Not found');
}

function verifyClient(info, done) {
    const url = new URL(info.req.url, 'http://localhost');
    const settings = overlayStore.getSettings();
    done(url.searchParams.get('token') === settings.token);
}

function broadcast(screenId, payload) {
    const message = JSON.stringify(payload);

    for (const socket of getScreenState(screenId).sockets) {
        if (socket.readyState === socket.OPEN) socket.send(message);
    }
}

function advanceQueue(screenId, id) {
    const state = getScreenState(screenId);
    if (!state.active || state.active.id !== id) return;

    clearTimeout(state.timeout);
    state.active = null;
    processQueue(screenId);
}

function processQueue(screenId) {
    const state = getScreenState(screenId);
    if (state.active || !state.queue.length || !state.sockets.size) return;

    const next = state.queue.shift();
    state.active = next;
    liveLog.log(`overlay send (screen ${screenId})`, { audio: !!next.audio, media: !!next.media, alert: !!next.alert, waitingInQueue: state.queue.length });
    broadcast(screenId, { type: 'trigger', ...next });

    // Fallback in case the overlay page never reports back "done" (e.g. it
    // reloaded mid-playback) — the queue must never get stuck forever.
    state.timeout = setTimeout(() => advanceQueue(screenId, next.id), (next.durationSeconds || 8) * 1000 + 3000);
}

// Queues a trigger payload ({ media?, alert?, audio?, tts?, durationSeconds,
// fadeInOut }) for the given Overlay Screen, honoring its configured max
// queue length. Returns false if the screen doesn't exist or is full.
function enqueue(screenId, payload) {
    if (!screenId) return false;

    const screenConfig = overlayStore.listScreens().find((s) => s.id === screenId);
    if (!screenConfig) return false;

    const state = getScreenState(screenId);
    if (state.queue.length >= (screenConfig.maxQueueLength || 1000)) return false;

    state.queue.push({ id: crypto.randomUUID(), ...payload });
    processQueue(screenId);

    return true;
}

function isScreenConnected(screenId) {
    return getScreenState(screenId).sockets.size > 0;
}

// Builds the http://127.0.0.1:<port>/media/... URL an OBS-loaded overlay
// page can actually fetch — unlike gift-asset://, which only exists inside
// this app's own renderer process and is invisible to OBS's separate CEF
// instance.
function toMediaUrl(filePath) {
    if (!filePath) return null;

    const settings = overlayStore.getSettings();
    if (!settings.port) return null;

    return `http://127.0.0.1:${settings.port}/media/${encodeURIComponent(path.basename(filePath))}?token=${settings.token}`;
}

function toTtsUrl(filePath) {
    if (!filePath) return null;
    const settings = overlayStore.getSettings();
    if (!settings.port) return null;
    return `http://127.0.0.1:${settings.port}/tts-audio/${encodeURIComponent(path.basename(filePath))}?token=${settings.token}`;
}

function start() {
    if (server) return Promise.resolve();

    return new Promise((resolve, reject) => {
        server = http.createServer(handleRequest);
        wss = new WebSocketServer({ server, path: '/ws', verifyClient });

        // ws re-emits the HTTP server's 'error' (e.g. EADDRINUSE/EACCES on
        // listen) on the WebSocketServer; without a listener that becomes an
        // uncaught exception in the main process. The real handling (port
        // fallback) lives on server.on('error') below.
        wss.on('error', () => {});

        wss.on('connection', (socket, req) => {
            const url = new URL(req.url, 'http://localhost');
            const widget = url.searchParams.get('widget');

            if (widget) {
                const client = { socket, previewStyle: url.searchParams.get('preview') || null };
                if (!widgetClients.has(widget)) widgetClients.set(widget, new Set());
                widgetClients.get(widget).add(client);
                if (!client.previewStyle) {
                    liveLog.log(`widget ${widget} client connected`, { userAgent: req.headers['user-agent'] });
                }

                const build = widgetConnectHandlers.get(widget);
                if (build) {
                    try {
                        socket.send(JSON.stringify(build(client)));
                    } catch {
                        // Client went away immediately.
                    }
                }

                socket.on('close', () => widgetClients.get(widget)?.delete(client));
                return;
            }

            const screenId = url.searchParams.get('screen');

            if (!screenId) {
                socket.close();
                return;
            }

            const state = getScreenState(screenId);
            state.sockets.add(socket);
            liveLog.log(`overlay client connected (screen ${screenId})`, { userAgent: req.headers['user-agent'] });
            notifyStatus(screenId);
            processQueue(screenId);

            socket.on('message', (raw) => {
                try {
                    const msg = JSON.parse(raw.toString());
                    if (msg.type === 'done') advanceQueue(screenId, msg.id);
                    // Playback reports from the overlay page — the only way to
                    // know whether OBS/the browser actually played the sound
                    // (autoplay blocks, 404s, codec errors) rather than just
                    // that the app sent it.
                    if (msg.type === 'report') liveLog.log(`overlay ${msg.what}`, msg.detail);
                } catch {
                    // Ignore malformed messages from the overlay page.
                }
            });

            socket.on('close', () => {
                state.sockets.delete(socket);
                notifyStatus(screenId);

                // The page went away (OBS refresh, scene switch, reload)
                // while something was playing: put that item back at the
                // front instead of losing it and stalling the queue until
                // the fallback timeout fires.
                if (!state.sockets.size && state.active) {
                    clearTimeout(state.timeout);
                    state.queue.unshift(state.active);
                    state.active = null;
                }
            });
        });

        const settings = overlayStore.getSettings();
        const preferredPort = settings.port || PREFERRED_PORT;
        let fellBack = false;

        // EACCES matters on Windows: Hyper-V/WSL reserve dynamic port ranges
        // (often re-assigned on every reboot), so a port that worked
        // yesterday can be refused today. Without falling back here the
        // server silently never starts while the copied overlay link still
        // points at the old, dead port.
        server.on('error', (err) => {
            if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && !fellBack) {
                fellBack = true;
                server.listen(0, '127.0.0.1');
                return;
            }

            server = null;
            wss = null;
            reject(err);
        });

        server.on('listening', () => {
            overlayStore.setPort(server.address().port);
            resolve();
        });

        server.listen(preferredPort, '127.0.0.1');
    });
}

function stop() {
    if (wss) wss.close();
    if (server) server.close();
    server = null;
    wss = null;
}

function isRunning() {
    return Boolean(server && server.listening);
}

module.exports = { start, stop, enqueue, isScreenConnected, onScreenStatus, toMediaUrl, toTtsUrl, isRunning, onWidgetConnect, broadcastWidget, widgetClientCount };
