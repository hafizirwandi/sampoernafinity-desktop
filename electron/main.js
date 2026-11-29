const { app, BrowserWindow, ipcMain, net, protocol, shell, dialog, globalShortcut } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { saveToken, loadToken, clearToken } = require('./tokenStore');
const tiktokConnection = require('./tiktokConnection');
const eulerKeyStore = require('./eulerKeyStore');
const entitlements = require('./entitlements');
const goalStore = require('./goalStore');
const goalEngine = require('./goalEngine');
const overlayTemplates = require('./overlayTemplates');
const widgetStore = require('./widgetStore');
const leaderboardEngine = require('./leaderboardEngine');
const chatEngine = require('./chatEngine');
const subathonEngine = require('./subathonEngine');
const giftAlertEngine = require('./giftAlertEngine');
const votingEngine = require('./votingEngine');
const snakeGame = require('./snakeGame');
const gtaBridge = require('./gtaBridge');
const liveStatsSync = require('./liveStatsSync');
const fs = require('fs');
const statsStore = require('./statsStore');
const giftsStore = require('./giftsStore');
const actionsStore = require('./actionsStore');
const eventsStore = require('./eventsStore');
const overlayStore = require('./overlayStore');
const minecraftStore = require('./minecraftStore');
const overlayServer = require('./overlayServer');
const actionExecutor = require('./actionExecutor');
const eventEngine = require('./eventEngine');
const soundLibrary = require('./soundLibrary');
const soundsStore = require('./soundsStore');
const soundboardEngine = require('./soundboardEngine');
const ttsStore = require('./ttsStore');
const ttsEngine = require('./ttsEngine');
const googleTts = require('./googleTts');
const updater = require('./updater');

// Installed builds talk to production; `npm run dev` talks to the local
// Laravel server (same host as its APP_URL so OAuth cookies line up).
// API_BASE_URL overrides either, e.g. to point a dev build at production.
const PRODUCTION_API_URL = 'https://sampoernafinity.com';
const LOCAL_API_URL = 'http://127.0.0.1:8000';
const API_BASE_URL = process.env.API_BASE_URL || (app.isPackaged ? PRODUCTION_API_URL : LOCAL_API_URL);
const UPDATE_FEED_URL = process.env.UPDATE_FEED_URL || `${API_BASE_URL}/downloads/desktop`;
const DESKTOP_SCHEME = process.env.DESKTOP_APP_SCHEME || 'sampoernafinity';
const isDev = !!process.env.VITE_DEV_SERVER_URL;

let mainWindow = null;
let pendingDeepLinkUrl = null;

// Locally-cached gift/sticker images are served to the renderer through this
// privileged scheme instead of a raw file:// path, which Chromium blocks
// from loading when the page itself was loaded over http (the Vite dev
// server) — this way it works the same in dev and in the packaged build.
protocol.registerSchemesAsPrivileged([
    { scheme: 'gift-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const APP_ICON = path.join(__dirname, 'icons', 'icon.png');

function toAssetUrl(filePath) {
    return filePath ? `gift-asset://local/${encodeURIComponent(filePath)}` : null;
}

function registerProtocol() {
    if (process.defaultApp) {
        if (process.argv.length >= 2) {
            app.setAsDefaultProtocolClient(DESKTOP_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
        }
    } else {
        app.setAsDefaultProtocolClient(DESKTOP_SCHEME);
    }
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 720,
        minWidth: 860,
        minHeight: 600,
        backgroundColor: '#0c0d10',
        autoHideMenuBar: true,
        // Same mark as the web logo (taskbar / window icon on Windows & Linux).
        icon: APP_ICON,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    if (isDev) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    } else {
        mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

let lastTiktokStatus = 'idle';
tiktokConnection.onStateChange((state) => {
    mainWindow?.webContents.send('tiktok:status', state);
    updater.setLiveActive(state.status === 'connected');
    // Goals are per stream: start counting from zero on each new LIVE connection.
    // A live just ended → push its final numbers for web Analytics.
    if (lastTiktokStatus === 'connected' && state.status !== 'connected') setTimeout(() => liveStatsSync.syncNow(), 1500);
    if (state.status === 'connected' && lastTiktokStatus !== 'connected') {
        goalEngine.resetAll();
        leaderboardEngine.resetAll();
        chatEngine.clear();
    }
    lastTiktokStatus = state.status;
});

function handleDeepLink(url) {
    if (!url || !url.startsWith(`${DESKTOP_SCHEME}://`)) return;

    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return;
    }

    if (parsed.host !== 'oauth-callback') return;

    if (!mainWindow) {
        pendingDeepLinkUrl = url;
        return;
    }

    const token = parsed.searchParams.get('token');
    const error = parsed.searchParams.get('error');

    if (token) {
        saveToken(token);
        mainWindow.webContents.send('auth:oauth-result', { ok: true });
    } else {
        mainWindow.webContents.send('auth:oauth-result', { ok: false, error: error || 'unknown_error' });
    }

    mainWindow.focus();
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', (_event, argv) => {
        const url = argv.find((arg) => arg.startsWith(`${DESKTOP_SCHEME}://`));
        if (url) handleDeepLink(url);

        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.on('open-url', (event, url) => {
        event.preventDefault();
        handleDeepLink(url);
    });

    app.whenReady().then(async () => {
        registerProtocol();

        // Dev runs use the stock Electron bundle, so set the Dock icon
        // explicitly; packaged builds get it from build/icon.icns.
        if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(APP_ICON);

        protocol.handle('gift-asset', (request) => {
            const filePath = decodeURIComponent(request.url.replace('gift-asset://local/', ''));
            return net.fetch(pathToFileURL(filePath).toString());
        });

        overlayServer.onScreenStatus((status) => {
            mainWindow?.webContents.send('overlay:screen-status', status);
        });

        try {
            await overlayServer.start();
        } catch (error) {
            console.error('Gagal memulai server overlay:', error);
        }

        eventEngine.start({
            tiktokConnection,
            overlayServer,
            overlayStore,
            getWebContents: () => mainWindow?.webContents,
            toAssetUrl,
        });

        soundboardEngine.start({
            tiktokConnection,
            getWebContents: () => mainWindow?.webContents,
            toAssetUrl,
        });

        goalEngine.start({
            tiktokConnection,
            overlayServer,
            // Goal-reached actions are an Aksi & Event feature.
            runAction: (actionId, context) => {
                if (!entitlements.has(entitlements.FEATURES.AKSI_EVENT)) {
                    throw new Error('Aksi saat target tercapai butuh paket dengan fitur Aksi & Event.');
                }
                return runActionById(actionId, context);
            },
        });

        leaderboardEngine.start({ tiktokConnection, overlayServer });

        // Mirror LIVE stats to the server for the web member Analytics page.
        liveStatsSync.start((payload) => apiFetch('/api/live-sessions/sync', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) }));
        chatEngine.start({ tiktokConnection, overlayServer });
        subathonEngine.start({ tiktokConnection, overlayServer });
        giftAlertEngine.start({ tiktokConnection, overlayServer });
        votingEngine.start({ tiktokConnection, overlayServer });
        snakeGame.start({
            tiktokConnection,
            overlayServer,
            // Game over / new record actions are an Aksi & Event feature.
            runAction: (actionId, context) => {
                if (!entitlements.has(entitlements.FEATURES.AKSI_EVENT)) {
                    throw new Error('Aksi game butuh paket dengan fitur Aksi & Event.');
                }
                return runActionById(actionId, context);
            },
        });

        ttsEngine.start({
            tiktokConnection,
            getWebContents: () => mainWindow?.webContents,
            toAssetUrl,
            overlayServer,
        });

        createWindow();

        updater.start({
            apiBaseUrl: API_BASE_URL,
            feedUrl: UPDATE_FEED_URL,
            getWebContents: () => mainWindow?.webContents,
        });

        if (pendingDeepLinkUrl) {
            const url = pendingDeepLinkUrl;
            pendingDeepLinkUrl = null;
            handleDeepLink(url);
        }

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) createWindow();
        });
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });

    app.on('before-quit', () => {
        tiktokConnection.disconnect();
        statsStore.flush();
        overlayServer.stop();
        globalShortcut.unregisterAll();
    });
}

// --- API bridge -----------------------------------------------------------
// The renderer never talks to the Laravel API directly; every call goes
// through here so the app doesn't need CORS rules on the server and the
// auth token never has to live in renderer-reachable storage.

async function apiFetch(pathName, options = {}) {
    const response = await fetch(`${API_BASE_URL}${pathName}`, {
        ...options,
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-App-Version': app.getVersion(),
            ...(options.headers || {}),
        },
    });

    const body = await response.json().catch(() => ({}));

    // Server says this build is too old: flip the renderer to the blocking
    // update screen instead of treating it as an ordinary request error.
    if (response.status === 426) {
        updater.markRequired({ minVersion: body?.min_version, downloadUrl: body?.download_url });
        const error = new Error(body?.message || 'Versi aplikasi ini sudah tidak didukung.');
        error.code = 'UPDATE_REQUIRED';
        throw error;
    }

    if (!response.ok) {
        const message = body?.message || Object.values(body?.errors || {}).flat()[0] || 'Terjadi kesalahan. Coba lagi.';
        throw new Error(message);
    }

    return body;
}

ipcMain.handle('auth:login', async (_event, { email, password }) => {
    const data = await apiFetch('/api/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, device_name: 'desktop-app' }),
    });

    saveToken(data.token);
    entitlements.setFromUser(data.user);
    refreshOverlayTemplates();
    liveStatsSync.reset();
    liveStatsSync.syncNow();

    return data.user;
});

ipcMain.handle('auth:oauth-start', async (_event, provider) => {
    await shell.openExternal(`${API_BASE_URL}/login/${provider}?client=desktop`);
});

ipcMain.handle('auth:session', async () => {
    const token = loadToken();
    if (!token) return null;

    try {
        const data = await apiFetch('/api/user', {
            headers: { Authorization: `Bearer ${token}` },
        });

        entitlements.setFromUser(data.user);
        refreshOverlayTemplates();
        liveStatsSync.syncNow();
        return data.user;
    } catch (error) {
        // Outdated build, not a bad token — keep the user signed in so they
        // land straight back in the app after updating.
        if (error.code !== 'UPDATE_REQUIRED') clearToken();
        return null;
    }
});

ipcMain.handle('auth:logout', async () => {
    const token = loadToken();
    clearToken();
    entitlements.clear();
    liveStatsSync.reset();
    overlayTemplates.reset();
    refreshAllWidgets();
    await tiktokConnection.disconnect();

    if (token) {
        try {
            await apiFetch('/api/logout', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
            });
        } catch {
            // Token may already be invalid server-side; local logout still succeeds.
        }
    }
});

// --- Subscription packages & Midtrans payments -----------------------------

function authHeaders() {
    const token = loadToken();
    if (!token) throw new Error('Kamu harus masuk dulu.');
    return { Authorization: `Bearer ${token}` };
}

ipcMain.handle('packages:list', () => apiFetch('/api/packages', { headers: authHeaders() }));

// Subscription time left, total paid and payment history for the
// "Riwayat Transaksi" page.
ipcMain.handle('billing:get', (_event, { status, page } = {}) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (page) params.set('page', String(page));
    const query = params.toString();
    return apiFetch(`/api/billing${query ? `?${query}` : ''}`, { headers: authHeaders() });
});

// Creates a Snap checkout on the server and opens Midtrans' hosted payment
// page in the user's real browser (keeps card/bank flows out of the app).
ipcMain.handle('payments:create', async (_event, packageId) => {
    const data = await apiFetch('/api/payments', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ package_id: packageId }),
    });

    await openMidtransUrl(data.payment?.redirect_url);
    return data.payment;
});

ipcMain.handle('payments:open', (_event, redirectUrl) => openMidtransUrl(redirectUrl));

// Polled by the Paket page while the buyer pays; once the payment is paid
// the returned entitlements unlock features immediately.
ipcMain.handle('payments:status', async (_event, orderId) => {
    const data = await apiFetch(`/api/payments/${encodeURIComponent(orderId)}`, { headers: authHeaders() });
    if (data.entitlements) {
        entitlements.setFromUser(data.entitlements);
        if (data.payment?.status === 'paid') refreshOverlayTemplates();
    }
    return data;
});

// Only ever open Midtrans' own pages — the URL comes from our server, but
// shell.openExternal on an arbitrary URL is too sharp an edge to leave open.
async function openMidtransUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error('Link pembayaran tidak valid.');
    }

    if (parsed.protocol !== 'https:' || !/(^|\.)midtrans\.com$/.test(parsed.hostname)) {
        throw new Error('Link pembayaran tidak valid.');
    }

    await shell.openExternal(parsed.toString());
}

// --- TikTok Live connection ------------------------------------------------

ipcMain.handle('tiktok:connect', (_event, username) => tiktokConnection.connect(username));
ipcMain.handle('tiktok:disconnect', () => tiktokConnection.disconnect());
ipcMain.handle('tiktok:status', () => tiktokConnection.getState());
ipcMain.handle('tiktok:euler-key:get', () => eulerKeyStore.getKeyInfo());
ipcMain.handle('tiktok:euler-key:set', (_event, key) => {
    eulerKeyStore.saveKey(key);
    return eulerKeyStore.getKeyInfo();
});
ipcMain.handle('tiktok:euler-key:clear', () => {
    eulerKeyStore.clearKey();
    return eulerKeyStore.getKeyInfo();
});
// Fixed URL only — the renderer can't make this open arbitrary links.
ipcMain.handle('tiktok:euler-key:open-site', () => shell.openExternal('https://www.eulerstream.com/'));

// --- Local live stats -------------------------------------------------------

ipcMain.handle('stats:get', (_event, options) => statsStore.getStats(options || {}));

// --- TikTok gift & sticker catalog ------------------------------------------
// Read-only on this side: the admin panel is where these get created, edited,
// or removed. Desktop only pulls the latest catalog and caches every image
// to disk, so art shows up instantly once someone actually goes live instead
// of waiting on a remote CDN mid-stream.

function presentCatalog(store) {
    return {
        syncedAt: store.syncedAt,
        categories: store.categories,
        gifts: store.gifts.map((gift) => ({
            ...gift,
            imageSrc: toAssetUrl(gift.localImage) || gift.imageUrl,
        })),
    };
}

ipcMain.handle('gifts:list', () => presentCatalog(giftsStore.getAll()));

// How many images to download at once. The catalog can run into the
// thousands, so downloading one-by-one would take hours and a single stalled
// request (no timeout) could hang the whole sync; a bounded pool keeps this
// down to a couple of minutes while still being gentle on the CDN.
const GIFT_DOWNLOAD_CONCURRENCY = 16;

ipcMain.handle('gifts:sync', async () => {
    const token = loadToken();
    if (!token) throw new Error('Kamu harus masuk dulu.');

    const remote = await apiFetch('/api/gifts', {
        headers: { Authorization: `Bearer ${token}` },
    });

    const cached = giftsStore.getAll();
    const cachedByKey = new Map(cached.gifts.map((g) => [`${g.type}-${g.tiktokId}`, g]));

    const total = remote.gifts.length;
    const gifts = new Array(total);
    let completed = 0;
    let cursor = 0;

    async function worker() {
        while (cursor < total) {
            const index = cursor++;
            const g = remote.gifts[index];
            const key = `${g.type}-${g.tiktok_id}`;
            const previous = cachedByKey.get(key);
            let localImage = previous?.localImage || null;

            if (!localImage || previous?.imageUrl !== g.image_url) {
                try {
                    localImage = await giftsStore.downloadImage(g.image_url, key);
                } catch {
                    // Keep whatever we had cached (or nothing) and fall back to
                    // the remote URL for this item; the next sync will retry.
                    localImage = previous?.localImage || null;
                }
            }

            gifts[index] = {
                id: g.id,
                type: g.type,
                categoryId: g.gift_category_id,
                tiktokId: g.tiktok_id,
                name: g.name,
                coin: g.coin,
                imageUrl: g.image_url,
                localImage,
            };

            completed += 1;
            mainWindow?.webContents.send('gifts:sync-progress', { done: completed, total });
        }
    }

    await Promise.all(
        Array.from({ length: Math.min(GIFT_DOWNLOAD_CONCURRENCY, total) }, worker)
    );

    const saved = giftsStore.save({
        syncedAt: new Date().toISOString(),
        categories: remote.categories.map((c) => ({
            id: c.id,
            type: c.type,
            name: c.name,
            sortOrder: c.sort_order,
        })),
        gifts,
    });

    return presentCatalog(saved);
});

// --- Aksi (Actions) ----------------------------------------------------

ipcMain.handle('actions:list', () => actionsStore.list());
ipcMain.handle('actions:create', (_event, payload) => actionsStore.create(payload));
ipcMain.handle('actions:update', (_event, id, payload) => actionsStore.update(id, payload));
ipcMain.handle('actions:remove', (_event, id) => actionsStore.remove(id));
ipcMain.handle('actions:duplicate', (_event, id) => actionsStore.duplicate(id));

const MEDIA_PICKER_FILTERS = {
    audio: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
    media: [{ name: 'Media', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm'] }],
};

ipcMain.handle('actions:pick-media', async (_event, kind) => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        filters: MEDIA_PICKER_FILTERS[kind] || MEDIA_PICKER_FILTERS.media,
    });

    if (result.canceled || !result.filePaths.length) return null;

    const originalPath = result.filePaths[0];
    const filePath = actionsStore.importMediaFile(originalPath);

    return { filePath, originalName: path.basename(originalPath) };
});

ipcMain.handle('sounds:search', (_event, query, page) => soundLibrary.search(query, page));
ipcMain.handle('sounds:trending', (_event, page) => soundLibrary.trending(page));

// Runs an Aksi against a synthetic sample context so it can be tested from
// the Aksi table without needing a real TikTok LIVE event to trigger it.
function runActionById(id, context) {
    const action = actionsStore.get(id);
    if (!action) throw new Error('Aksi tidak ditemukan.');

    const overlaySettings = overlayStore.getSettings();

    return actionExecutor.run(action, context, {
        webContents: mainWindow?.webContents,
        toAssetUrl,
        overlayServer,
        overlayThroughOverlay: overlaySettings.playAudioThroughOverlay,
        screenConnected: action.screenId ? overlayServer.isScreenConnected(action.screenId) : false,
    });
}

ipcMain.handle('actions:run', async (_event, id) => {
    const sampleContext = {
        nickname: 'TestUser',
        username: 'testuser',
        giftName: 'Rose',
        count: 1,
        repeatCount: 1,
        coins: 100,
        comment: 'Halo dari test!',
        likeCount: 5,
    };

    return runActionById(id, sampleContext);
});

// --- Goal Overlay ------------------------------------------------------------

// Re-fetches which overlay styles this user may use (after login, session
// restore or a successful payment), then re-renders open widget pages so a
// lapsed/new subscription takes effect without reloading OBS.
async function refreshOverlayTemplates() {
    await overlayTemplates.refresh(() => apiFetch('/api/overlay-templates', { headers: authHeaders() }));
    refreshAllWidgets();
    mainWindow?.webContents.send('goals:templates-changed');
}

function goalWidgetUrl(type, previewStyle) {
    const settings = overlayStore.getSettings();
    if (!overlayServer.isRunning() || !settings.port) return null;
    const params = new URLSearchParams({ widget: goalEngine.GOALS[type].widget, token: settings.token });
    if (previewStyle) params.set('preview', previewStyle);
    return `http://127.0.0.1:${settings.port}/widget/goal.html?${params}`;
}

function goalSnapshot(type) {
    const widget = goalEngine.GOALS[type].widget;
    return {
        config: goalStore.get(type),
        current: goalEngine.getProgress(type),
        activeStyle: goalEngine.effectiveStyle(type),
        activeLocked: goalEngine.isStyleLocked(type),
        templates: overlayTemplates.list(widget),
        hasPro: overlayTemplates.hasPro(),
        // No link at all while the saved style is an unpaid Pro style.
        url: goalEngine.isStyleLocked(type) ? null : goalWidgetUrl(type),
        obsConnected: overlayServer.widgetClientCount(widget),
    };
}

ipcMain.handle('goals:get', (_event, type) => {
    assertGoalType(type);
    return goalSnapshot(type);
});

function assertGoalType(type) {
    if (!goalEngine.GOALS[type]) throw new Error(`Goal "${type}" tidak dikenal.`);
}

ipcMain.handle('goals:update', (_event, type, patch = {}) => {
    assertGoalType(type);
    // Pro styles can't be selected without the Pro overlay feature — the
    // UI hides them too, this is the real gate.
    if (patch.styleKey !== undefined && !overlayTemplates.isUnlocked(goalEngine.GOALS[type].widget, patch.styleKey)) {
        throw new Error('Style ini khusus Pro. Langganan dulu untuk memakainya.');
    }
    goalStore.update(type, patch);
    goalEngine.refresh(type);
    return goalSnapshot(type);
});

ipcMain.handle('goals:reset', (_event, type) => {
    goalEngine.reset(type);
    return goalSnapshot(type);
});

// "Test" button: pretend some likes came in so the widget animates in OBS.
ipcMain.handle('goals:test', (_event, type, amount) => {
    goalEngine.add(type, amount);
    return goalSnapshot(type);
});

ipcMain.handle('goals:preview-url', (_event, type, styleKey) => goalWidgetUrl(type, styleKey));

ipcMain.handle('goals:refresh-templates', async (_event, type) => {
    await refreshOverlayTemplates();
    return goalSnapshot(type);
});

// --- Simulator ------------------------------------------------------------------

const SIM_TYPES = ['like', 'follow', 'share', 'subscribe', 'join', 'chat', 'gift'];

// Builds a realistic live event from the Simulator panel and runs it through
// every engine, exactly as if it came from TikTok.
ipcMain.handle('simulator:emit', (_event, payload = {}) => {
    if (!SIM_TYPES.includes(payload.type)) throw new Error('Jenis event simulasi tidak dikenal.');

    const viewer = payload.user || {};
    const nickname = String(viewer.nickname || 'Penonton Simulasi').slice(0, 40);
    const user = {
        uniqueId: String(viewer.uniqueId || nickname.toLowerCase().replace(/[^a-z0-9_.]/g, '') || 'simulasi').slice(0, 40),
        nickname,
        avatar: undefined,
        isFollower: !!viewer.isFollower,
        isSubscriber: !!viewer.isSubscriber,
        isModerator: !!viewer.isModerator,
        isFriend: !!viewer.isFriend,
        teamLevel: 0,
    };

    const event = { type: payload.type, user };

    if (payload.type === 'like') {
        event.count = Math.min(100000, Math.max(1, Math.floor(Number(payload.count) || 1)));
        event.total = String(event.count);
    } else if (payload.type === 'chat') {
        event.content = String(payload.content || '').slice(0, 300);
        if (!event.content.trim()) throw new Error('Isi komentar dulu.');
    } else if (payload.type === 'gift') {
        const repeat = Math.min(9999, Math.max(1, Math.floor(Number(payload.repeatCount) || 1)));
        const coin = Math.max(0, Math.floor(Number(payload.coin) || 1));
        event.giftId = payload.giftId;
        event.giftName = String(payload.giftName || 'Gift');
        event.giftImage = /^https?:\/\//.test(String(payload.giftImage || '')) ? payload.giftImage : undefined;
        event.repeatCount = repeat;
        event.comboCount = repeat;
        event.diamonds = coin * repeat;
    }

    tiktokConnection.simulate(event);
    return { ok: true, event: { type: event.type, count: event.count, diamonds: event.diamonds } };
});

// --- Leaderboard & chat overlays ---------------------------------------------

const WIDGET_PAGES = {
    'top-likers': 'leaderboard.html',
    'top-gifters': 'leaderboard.html',
    chat: 'chat.html',
    subathon: 'subathon.html',
    'gift-alert': 'giftalert.html',
    voting: 'voting.html',
};

function refreshAllWidgets() {
    goalEngine.refreshAll();
    leaderboardEngine.refreshAll();
    chatEngine.broadcastState();
    subathonEngine.broadcast();
    giftAlertEngine.broadcastState();
    votingEngine.broadcast();
    ttsEngine.broadcastState();
}

function assertWidget(widget) {
    if (!WIDGET_PAGES[widget]) throw new Error(`Widget "${widget}" tidak dikenal.`);
}

function widgetLocked(widget) {
    if (widget === 'chat') return chatEngine.isLocked();
    if (widget === 'subathon') return subathonEngine.isLocked();
    if (widget === 'gift-alert') return giftAlertEngine.isLocked();
    if (widget === 'voting') return votingEngine.isLocked();
    return leaderboardEngine.isLocked(widget);
}

function widgetUrl(widget, previewStyle) {
    const settings = overlayStore.getSettings();
    if (!overlayServer.isRunning() || !settings.port) return null;
    const params = new URLSearchParams({ widget, token: settings.token });
    if (previewStyle) params.set('preview', previewStyle);
    return `http://127.0.0.1:${settings.port}/widget/${WIDGET_PAGES[widget]}?${params}`;
}

function widgetSnapshot(widget) {
    const config = widgetStore.get(widget);
    const locked = widgetLocked(widget);
    return {
        config,
        activeStyle: config.styleKey,
        activeLocked: locked,
        templates: overlayTemplates.list(widget),
        hasPro: overlayTemplates.hasPro(),
        // No link while the saved style is an unpaid Pro style.
        url: locked ? null : widgetUrl(widget),
        obsConnected: overlayServer.widgetClientCount(widget),
        topEntries: leaderboardEngine.BOARDS[widget] ? leaderboardEngine.entries(widget) : undefined,
        timer: widget === 'subathon' ? subathonEngine.snapshot() : undefined,
        vote: widget === 'voting' ? votingEngine.snapshot() : undefined,
    };
}

ipcMain.handle('widgets:get', (_event, widget) => {
    assertWidget(widget);
    return widgetSnapshot(widget);
});

ipcMain.handle('widgets:update', (_event, widget, patch = {}) => {
    assertWidget(widget);
    if (patch.styleKey !== undefined && !overlayTemplates.isUnlocked(widget, patch.styleKey)) {
        throw new Error('Style ini khusus Pro. Langganan dulu untuk memakainya.');
    }
    widgetStore.update(widget, patch);
    refreshAllWidgets();
    return widgetSnapshot(widget);
});

ipcMain.handle('widgets:test', (_event, widget) => {
    assertWidget(widget);
    if (widget === 'chat') chatEngine.test();
    else if (widget === 'subathon') subathonEngine.addSeconds(60, 'Tes', { manual: true });
    else if (widget === 'gift-alert') giftAlertEngine.test();
    else if (widget === 'voting') votingEngine.testVotes();
    else leaderboardEngine.test(widget);
    return widgetSnapshot(widget);
});

ipcMain.handle('widgets:reset', (_event, widget) => {
    assertWidget(widget);
    if (widget === 'chat') chatEngine.clear();
    else if (widget === 'subathon') subathonEngine.reset();
    else if (widget === 'gift-alert') giftAlertEngine.clear();
    else if (widget === 'voting') votingEngine.reset();
    else leaderboardEngine.reset(widget);
    return widgetSnapshot(widget);
});

// Subathon timer controls from the app: start / pause / add or remove time.
ipcMain.handle('subathon:control', (_event, action, seconds) => {
    if (action === 'start') subathonEngine.startTimer();
    else if (action === 'pause') subathonEngine.pause();
    else if (action === 'reset') subathonEngine.reset();
    else if (action === 'add') {
        const value = Math.trunc(Number(seconds) || 0);
        if (!value) throw new Error('Jumlah waktu tidak valid.');
        if (!subathonEngine.addSeconds(value, value > 0 ? 'Ditambah manual' : 'Dikurangi manual', { manual: true })) {
            throw new Error('Mulai timer dulu sebelum menambah waktu.');
        }
    } else throw new Error('Aksi timer tidak dikenal.');
    return widgetSnapshot('subathon');
});

// --- Overlay TTS ---------------------------------------------------------------

function ttsOverlayUrl(previewStyle) {
    const settings = overlayStore.getSettings();
    if (!overlayServer.isRunning() || !settings.port) return null;
    const params = new URLSearchParams({ widget: 'tts', token: settings.token });
    if (previewStyle) params.set('preview', previewStyle);
    return `http://127.0.0.1:${settings.port}/widget/tts.html?${params}`;
}

ipcMain.handle('tts:overlay-info', () => {
    const locked = ttsEngine.isStyleLocked();
    return {
        // No link while the chosen caption theme is an unpaid Pro theme.
        url: locked ? null : ttsOverlayUrl(),
        connected: overlayServer.widgetClientCount('tts'),
        activeStyle: ttsEngine.overlayStyle(),
        activeLocked: locked,
        templates: overlayTemplates.list('tts'),
        hasPro: overlayTemplates.hasPro(),
    };
});

ipcMain.handle('tts:overlay-preview-url', (_event, styleKey) => ttsOverlayUrl(styleKey));

ipcMain.handle('tts:overlay-set-style', (_event, styleKey) => {
    if (!overlayTemplates.isUnlocked('tts', styleKey)) throw new Error('Tema ini khusus Pro. Langganan dulu untuk memakainya.');
    ttsStore.updateSettings({ overlayStyleKey: String(styleKey) });
    ttsEngine.broadcastState();
    return true;
});

ipcMain.handle('tts:overlay-test', () => ttsEngine.testOverlay());

ipcMain.handle('voting:control', (_event, action) => {
    if (action === 'start') votingEngine.startRound();
    else if (action === 'stop') votingEngine.stop();
    else if (action === 'reset') votingEngine.reset();
    else throw new Error('Aksi voting tidak dikenal.');
    return widgetSnapshot('voting');
});

// --- Game Mini: Ular Makan Buah -------------------------------------------

function snakeUrl(preview) {
    const settings = overlayStore.getSettings();
    if (!overlayServer.isRunning() || !settings.port) return null;
    const params = new URLSearchParams({ token: settings.token });
    if (preview) params.set('preview', '1');
    return `http://127.0.0.1:${settings.port}/widget/snake.html?${params}`;
}

function snakeInfo(snap = snakeGame.snapshot()) {
    return { ...snap, url: snakeUrl(false), previewUrl: snakeUrl(true), obsConnected: overlayServer.widgetClientCount(snakeGame.WIDGET) };
}

ipcMain.handle('minigame:snake:get', () => snakeInfo());
ipcMain.handle('minigame:snake:control', (_event, action) => snakeInfo(snakeGame.control(action)));
ipcMain.handle('minigame:snake:test', (_event, effect, amount) => snakeInfo(snakeGame.test(effect, amount)));
ipcMain.handle('minigame:snake:update', (_event, patch) => snakeInfo(snakeGame.updateConfig(patch)));

ipcMain.handle('widgets:preview-url', (_event, widget, styleKey) => {
    assertWidget(widget);
    return widgetUrl(widget, styleKey);
});

// --- Event (Triggers) ---------------------------------------------------

ipcMain.handle('events:list', () => eventsStore.list());
ipcMain.handle('events:create', (_event, payload) => eventsStore.create(payload));
ipcMain.handle('events:update', (_event, id, payload) => eventsStore.update(id, payload));
ipcMain.handle('events:remove', (_event, id) => eventsStore.remove(id));
ipcMain.handle('events:duplicate', (_event, id) => eventsStore.duplicate(id));
ipcMain.handle('events:toggle', (_event, id) => eventsStore.toggle(id));

// Feeds a synthetic liveEvent through the real matching + execution
// pipeline, for the "Simulasi Event" panel.
ipcMain.handle('events:simulate', (_event, liveEvent) => eventEngine.simulate(liveEvent));

// --- Overlay (local OBS/Live Studio browser-source server) -------------

// port is reported as null while the server isn't actually listening, so
// the UI shows "server inactive" instead of handing out a dead overlay link.
ipcMain.handle('overlay:get-settings', () => {
    const settings = overlayStore.getSettings();
    return { ...settings, port: overlayServer.isRunning() ? settings.port : null };
});
ipcMain.handle('overlay:update-settings', (_event, payload) => overlayStore.updateSettings(payload));
ipcMain.handle('overlay:list-screens', () => overlayStore.listScreens());
ipcMain.handle('overlay:add-screen', (_event, name) => overlayStore.addScreen(name));
ipcMain.handle('overlay:update-screen', (_event, id, payload) => overlayStore.updateScreen(id, payload));
ipcMain.handle('overlay:remove-screen', (_event, id) => overlayStore.removeScreen(id));

// --- Minecraft (ServerTap) connection -----------------------------------

ipcMain.handle('minecraft:get-settings', () => minecraftStore.getSettings());
ipcMain.handle('minecraft:save-settings', (_event, payload) => minecraftStore.saveSettings(payload));
ipcMain.handle('minecraft:test-connection', () => minecraftStore.testConnection());
ipcMain.handle('minecraft:run-command', (_event, command) => {
    const line = String(command || '').trim().replace(/^\//, '');
    if (!line) throw new Error('Tulis perintah dulu.');
    return actionExecutor.runMinecraftLines([line]);
});

// --- GTA V integration -------------------------------------------------------

ipcMain.handle('gta:status', () => ({ ...gtaBridge.status(), effects: Object.keys(gtaBridge.EFFECTS), serverRunning: overlayServer.isRunning() }));

ipcMain.handle('gta:test', (_event, effect, params, note) => {
    if (!gtaBridge.isConnected()) throw new Error('GTA V belum terhubung. Jalankan game dengan script Sampoernafinity.');
    gtaBridge.enqueue(effect, params || {}, note || 'Tes dari Sampoernafinity');
    return gtaBridge.status();
});

// Writes the companion script with this PC's overlay address + key baked in.
ipcMain.handle('gta:save-mod', async () => {
    const settings = overlayStore.getSettings();
    if (!overlayServer.isRunning() || !settings.port) throw new Error('Server overlay belum aktif.');

    const template = fs.readFileSync(path.join(__dirname, 'game-mods', 'SampoernafinityGTA.cs'), 'utf-8');
    const script = template.replace('{{PORT}}', String(settings.port)).replace('{{TOKEN}}', settings.token);

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Simpan script GTA V',
        defaultPath: 'SampoernafinityGTA.cs',
        filters: [{ name: 'C# script', extensions: ['cs'] }],
    });
    if (canceled || !filePath) return { saved: false };

    fs.writeFileSync(filePath, script, 'utf-8');
    return { saved: true, filePath };
});

// --- Suara (sound notifications: TikTok-event trigger and/or global hotkey) --

ipcMain.handle('soundboard:list', () => soundsStore.list());
ipcMain.handle('soundboard:get-global-enabled', () => soundsStore.getGlobalEnabled());

ipcMain.handle('soundboard:set-global-enabled', (_event, enabled) => {
    const result = soundsStore.setGlobalEnabled(enabled);
    soundboardEngine.syncShortcuts();
    return result;
});

ipcMain.handle('soundboard:create', (_event, payload) => {
    const created = soundsStore.create(payload);
    soundboardEngine.syncShortcuts();
    return created;
});

ipcMain.handle('soundboard:update', (_event, id, payload) => {
    const updated = soundsStore.update(id, payload);
    soundboardEngine.syncShortcuts();
    return updated;
});

ipcMain.handle('soundboard:remove', (_event, id) => {
    soundsStore.remove(id);
    soundboardEngine.syncShortcuts();
});

ipcMain.handle('soundboard:toggle', (_event, id) => {
    const toggled = soundsStore.toggle(id);
    soundboardEngine.syncShortcuts();
    return toggled;
});

ipcMain.handle('soundboard:test', (_event, id) => soundboardEngine.testPlay(id));
ipcMain.handle('soundboard:stop-all', () => soundboardEngine.stopAll());

// --- TTS / Baca Komentar ------------------------------------------------

ipcMain.handle('tts:get-settings', () => ttsStore.getSettings());
ipcMain.handle('tts:update-settings', (_event, payload) => ttsStore.updateSettings(payload));
ipcMain.handle('tts:list-users', () => ttsStore.listUsers());
ipcMain.handle('tts:add-user', (_event, payload) => ttsStore.addUser(payload));
ipcMain.handle('tts:update-user', (_event, id, payload) => ttsStore.updateUser(id, payload));
ipcMain.handle('tts:remove-user', (_event, id) => ttsStore.removeUser(id));

// Used by the "Tester" Play button when Sumber Suara = Google — same
// fetch-to-local-file path as the live pipeline, since a raw Google URL
// loaded directly from the renderer gets 404'd (foreign Referer header).
ipcMain.handle('tts:test-google', async (_event, { text, lang }) => {
    const filePaths = await googleTts.synthesizeToFiles(text, lang);
    return filePaths.map((p) => toAssetUrl(p));
});

// --- App updates --------------------------------------------------------

ipcMain.handle('updater:get-state', () => updater.getState());
ipcMain.handle('updater:check', () => updater.checkNow());
ipcMain.handle('updater:install', () => updater.install());
ipcMain.handle('updater:open-download', () => updater.openDownloadPage());
