const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    auth: {
        login: (payload) => ipcRenderer.invoke('auth:login', payload),
        loginWithProvider: (provider) => ipcRenderer.invoke('auth:oauth-start', provider),
        logout: () => ipcRenderer.invoke('auth:logout'),
        getSession: () => ipcRenderer.invoke('auth:session'),
        onOAuthResult: (callback) => {
            const listener = (_event, result) => callback(result);
            ipcRenderer.on('auth:oauth-result', listener);

            return () => ipcRenderer.removeListener('auth:oauth-result', listener);
        },
    },
    tiktok: {
        connect: (username) => ipcRenderer.invoke('tiktok:connect', username),
        disconnect: () => ipcRenderer.invoke('tiktok:disconnect'),
        getStatus: () => ipcRenderer.invoke('tiktok:status'),
        getEulerKey: () => ipcRenderer.invoke('tiktok:euler-key:get'),
        setEulerKey: (key) => ipcRenderer.invoke('tiktok:euler-key:set', key),
        clearEulerKey: () => ipcRenderer.invoke('tiktok:euler-key:clear'),
        openEulerSite: () => ipcRenderer.invoke('tiktok:euler-key:open-site'),
        onStatus: (callback) => {
            const listener = (_event, state) => callback(state);
            ipcRenderer.on('tiktok:status', listener);

            return () => ipcRenderer.removeListener('tiktok:status', listener);
        },
    },
    packages: {
        list: () => ipcRenderer.invoke('packages:list'),
    },
    goals: {
        get: (type) => ipcRenderer.invoke('goals:get', type),
        update: (type, patch) => ipcRenderer.invoke('goals:update', type, patch),
        reset: (type) => ipcRenderer.invoke('goals:reset', type),
        test: (type, amount) => ipcRenderer.invoke('goals:test', type, amount),
        previewUrl: (type, styleKey) => ipcRenderer.invoke('goals:preview-url', type, styleKey),
        refreshTemplates: (type) => ipcRenderer.invoke('goals:refresh-templates', type),
        onTemplatesChanged: (callback) => {
            const listener = () => callback();
            ipcRenderer.on('goals:templates-changed', listener);
            return () => ipcRenderer.removeListener('goals:templates-changed', listener);
        },
    },
    gta: {
        status: () => ipcRenderer.invoke('gta:status'),
        test: (effect, params, note) => ipcRenderer.invoke('gta:test', effect, params, note),
        saveMod: () => ipcRenderer.invoke('gta:save-mod'),
    },
    ttsOverlay: {
        info: () => ipcRenderer.invoke('tts:overlay-info'),
        test: () => ipcRenderer.invoke('tts:overlay-test'),
        previewUrl: (styleKey) => ipcRenderer.invoke('tts:overlay-preview-url', styleKey),
        setStyle: (styleKey) => ipcRenderer.invoke('tts:overlay-set-style', styleKey),
    },
    simulator: {
        emit: (payload) => ipcRenderer.invoke('simulator:emit', payload),
    },
    minigame: {
        snake: {
            get: () => ipcRenderer.invoke('minigame:snake:get'),
            control: (action) => ipcRenderer.invoke('minigame:snake:control', action),
            test: (effect, amount) => ipcRenderer.invoke('minigame:snake:test', effect, amount),
            update: (patch) => ipcRenderer.invoke('minigame:snake:update', patch),
        },
    },
    widgets: {
        get: (widget) => ipcRenderer.invoke('widgets:get', widget),
        update: (widget, patch) => ipcRenderer.invoke('widgets:update', widget, patch),
        test: (widget) => ipcRenderer.invoke('widgets:test', widget),
        reset: (widget) => ipcRenderer.invoke('widgets:reset', widget),
        previewUrl: (widget, styleKey) => ipcRenderer.invoke('widgets:preview-url', widget, styleKey),
        subathon: (action, seconds) => ipcRenderer.invoke('subathon:control', action, seconds),
        voting: (action) => ipcRenderer.invoke('voting:control', action),
    },
    billing: {
        get: (options) => ipcRenderer.invoke('billing:get', options),
    },
    payments: {
        create: (packageId) => ipcRenderer.invoke('payments:create', packageId),
        open: (redirectUrl) => ipcRenderer.invoke('payments:open', redirectUrl),
        status: (orderId) => ipcRenderer.invoke('payments:status', orderId),
    },
    stats: {
        get: (options) => ipcRenderer.invoke('stats:get', options),
    },
    gifts: {
        list: () => ipcRenderer.invoke('gifts:list'),
        sync: () => ipcRenderer.invoke('gifts:sync'),
        onSyncProgress: (callback) => {
            const listener = (_event, progress) => callback(progress);
            ipcRenderer.on('gifts:sync-progress', listener);

            return () => ipcRenderer.removeListener('gifts:sync-progress', listener);
        },
    },
    actions: {
        list: () => ipcRenderer.invoke('actions:list'),
        create: (payload) => ipcRenderer.invoke('actions:create', payload),
        update: (id, payload) => ipcRenderer.invoke('actions:update', id, payload),
        remove: (id) => ipcRenderer.invoke('actions:remove', id),
        duplicate: (id) => ipcRenderer.invoke('actions:duplicate', id),
        run: (id) => ipcRenderer.invoke('actions:run', id),
        pickMedia: (kind) => ipcRenderer.invoke('actions:pick-media', kind),
        onPlayAudioLocal: (callback) => {
            const listener = (_event, payload) => callback(payload);
            ipcRenderer.on('actions:play-audio-local', listener);

            return () => ipcRenderer.removeListener('actions:play-audio-local', listener);
        },
        onSpeakLocal: (callback) => {
            const listener = (_event, payload) => callback(payload);
            ipcRenderer.on('actions:speak-local', listener);

            return () => ipcRenderer.removeListener('actions:speak-local', listener);
        },
    },
    sounds: {
        search: (query, page) => ipcRenderer.invoke('sounds:search', query, page),
        trending: (page) => ipcRenderer.invoke('sounds:trending', page),
    },
    events: {
        list: () => ipcRenderer.invoke('events:list'),
        create: (payload) => ipcRenderer.invoke('events:create', payload),
        update: (id, payload) => ipcRenderer.invoke('events:update', id, payload),
        remove: (id) => ipcRenderer.invoke('events:remove', id),
        duplicate: (id) => ipcRenderer.invoke('events:duplicate', id),
        toggle: (id) => ipcRenderer.invoke('events:toggle', id),
        simulate: (liveEvent) => ipcRenderer.invoke('events:simulate', liveEvent),
    },
    overlay: {
        getSettings: () => ipcRenderer.invoke('overlay:get-settings'),
        updateSettings: (payload) => ipcRenderer.invoke('overlay:update-settings', payload),
        listScreens: () => ipcRenderer.invoke('overlay:list-screens'),
        addScreen: (name) => ipcRenderer.invoke('overlay:add-screen', name),
        updateScreen: (id, payload) => ipcRenderer.invoke('overlay:update-screen', id, payload),
        removeScreen: (id) => ipcRenderer.invoke('overlay:remove-screen', id),
        onScreenStatus: (callback) => {
            const listener = (_event, status) => callback(status);
            ipcRenderer.on('overlay:screen-status', listener);

            return () => ipcRenderer.removeListener('overlay:screen-status', listener);
        },
    },
    minecraft: {
        getSettings: () => ipcRenderer.invoke('minecraft:get-settings'),
        saveSettings: (payload) => ipcRenderer.invoke('minecraft:save-settings', payload),
        testConnection: () => ipcRenderer.invoke('minecraft:test-connection'),
        runCommand: (command) => ipcRenderer.invoke('minecraft:run-command', command),
    },
    soundboard: {
        list: () => ipcRenderer.invoke('soundboard:list'),
        getGlobalEnabled: () => ipcRenderer.invoke('soundboard:get-global-enabled'),
        setGlobalEnabled: (enabled) => ipcRenderer.invoke('soundboard:set-global-enabled', enabled),
        create: (payload) => ipcRenderer.invoke('soundboard:create', payload),
        update: (id, payload) => ipcRenderer.invoke('soundboard:update', id, payload),
        remove: (id) => ipcRenderer.invoke('soundboard:remove', id),
        toggle: (id) => ipcRenderer.invoke('soundboard:toggle', id),
        test: (id) => ipcRenderer.invoke('soundboard:test', id),
        stopAll: () => ipcRenderer.invoke('soundboard:stop-all'),
        onPlay: (callback) => {
            const listener = (_event, payload) => callback(payload);
            ipcRenderer.on('soundboard:play', listener);

            return () => ipcRenderer.removeListener('soundboard:play', listener);
        },
        onStopAll: (callback) => {
            const listener = () => callback();
            ipcRenderer.on('soundboard:stop-all', listener);

            return () => ipcRenderer.removeListener('soundboard:stop-all', listener);
        },
    },
    tts: {
        getSettings: () => ipcRenderer.invoke('tts:get-settings'),
        updateSettings: (payload) => ipcRenderer.invoke('tts:update-settings', payload),
        listUsers: () => ipcRenderer.invoke('tts:list-users'),
        addUser: (payload) => ipcRenderer.invoke('tts:add-user', payload),
        updateUser: (id, payload) => ipcRenderer.invoke('tts:update-user', id, payload),
        removeUser: (id) => ipcRenderer.invoke('tts:remove-user', id),
        testGoogle: (payload) => ipcRenderer.invoke('tts:test-google', payload),
        onSpeak: (callback) => {
            const listener = (_event, payload) => callback(payload);
            ipcRenderer.on('tts:speak', listener);

            return () => ipcRenderer.removeListener('tts:speak', listener);
        },
    },
    updater: {
        getState: () => ipcRenderer.invoke('updater:get-state'),
        check: () => ipcRenderer.invoke('updater:check'),
        install: () => ipcRenderer.invoke('updater:install'),
        openDownload: () => ipcRenderer.invoke('updater:open-download'),
        onState: (callback) => {
            const listener = (_event, state) => callback(state);
            ipcRenderer.on('updater:state', listener);

            return () => ipcRenderer.removeListener('updater:state', listener);
        },
    },
});
