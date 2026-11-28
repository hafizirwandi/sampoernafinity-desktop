// Bridge between the app and the GTA V companion script (ScriptHookV +
// ScriptHookVDotNet v3). The script polls the local overlay server
// (/game/gta/poll) a few times per second; we hand it queued effects as
// tab-separated, URL-encoded lines so the C# side needs no JSON library.

// Effect catalog — keep in sync with electron/game-mods/SampoernafinityGTA.cs
// and the renderer's GTA fields.
const EFFECTS = {
    notify: { params: [] },
    spawn_vehicle: { params: ['model'] },
    give_weapon: { params: ['weapon', 'ammo'] },
    wanted_level: { params: ['stars'] },
    clear_wanted: { params: [] },
    heal: { params: [] },
    armor: { params: [] },
    explode_near: { params: [] },
    spawn_enemies: { params: ['count'] },
    ragdoll: { params: [] },
    launch: { params: [] },
    fix_vehicle: { params: [] },
    set_weather: { params: ['weather'] },
    set_time: { params: ['hour'] },
};

// Commands the game hasn't picked up within this window are dropped, so a
// reconnecting game doesn't get a flood of stale effects.
const TTL_MS = 30_000;
const CONNECTED_WINDOW_MS = 3_000;
const MAX_QUEUE = 100;

let queue = [];
let lastSeen = 0;
let modVersion = null;

function isConnected() {
    return Date.now() - lastSeen < CONNECTED_WINDOW_MS;
}

function status() {
    return { connected: isConnected(), lastSeen: lastSeen || null, modVersion, queued: queue.length };
}

function enqueue(effect, params = {}, note = '') {
    const def = EFFECTS[effect];
    if (!def) throw new Error(`Efek GTA tidak dikenal: ${effect}`);

    const fields = [effect, ...def.params.map((name) => String(params[name] ?? '')), String(note || '').slice(0, 120)];
    // Fixed layout: effect, param1, param2, note (missing params → empty).
    while (fields.length < 4) fields.splice(fields.length - 1, 0, '');
    if (fields.length > 4) fields.splice(3, fields.length - 4);

    queue.push({ at: Date.now(), line: fields.map((f) => encodeURIComponent(f)).join('\t') });
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
}

// Called by the overlay server for every poll from the game script.
function poll(version) {
    lastSeen = Date.now();
    if (version) modVersion = String(version).slice(0, 20);
    const fresh = queue.filter((item) => Date.now() - item.at < TTL_MS);
    queue = [];
    return fresh.map((item) => item.line).join('\n');
}

module.exports = { EFFECTS, enqueue, poll, status, isConnected };
