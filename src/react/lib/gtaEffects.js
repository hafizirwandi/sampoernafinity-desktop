// GTA V effects the companion script understands (keep in sync with
// electron/gtaBridge.js and electron/game-mods/SampoernafinityGTA.cs).
export const GTA_VEHICLES = ['adder', 'zentorno', 't20', 'kuruma', 'insurgent', 'rhino', 'monster', 'bus', 'bmx', 'faggio', 'buzzard', 'lazer'];
export const GTA_WEAPONS = ['WEAPON_PISTOL', 'WEAPON_SMG', 'WEAPON_ASSAULTRIFLE', 'WEAPON_PUMPSHOTGUN', 'WEAPON_SNIPERRIFLE', 'WEAPON_RPG', 'WEAPON_MINIGUN', 'WEAPON_GRENADE', 'WEAPON_KNIFE', 'WEAPON_BAT'];
export const GTA_WEATHERS = ['ExtraSunny', 'Clear', 'Clouds', 'Foggy', 'Raining', 'ThunderStorm', 'Snowing', 'Blizzard', 'Halloween'];

// param: { name, kind: 'vehicle' | 'weapon' | 'weather' | 'number', min, max, default }
export const GTA_EFFECTS = [
    { key: 'spawn_vehicle', params: [{ name: 'model', kind: 'vehicle', default: 'adder' }] },
    { key: 'give_weapon', params: [{ name: 'weapon', kind: 'weapon', default: 'WEAPON_RPG' }, { name: 'ammo', kind: 'number', min: 1, max: 9999, default: 50 }] },
    { key: 'wanted_level', params: [{ name: 'stars', kind: 'number', min: 1, max: 5, default: 3 }] },
    { key: 'clear_wanted', params: [] },
    { key: 'heal', params: [] },
    { key: 'armor', params: [] },
    { key: 'explode_near', params: [] },
    { key: 'spawn_enemies', params: [{ name: 'count', kind: 'number', min: 1, max: 10, default: 3 }] },
    { key: 'ragdoll', params: [] },
    { key: 'launch', params: [] },
    { key: 'fix_vehicle', params: [] },
    { key: 'set_weather', params: [{ name: 'weather', kind: 'weather', default: 'ThunderStorm' }] },
    { key: 'set_time', params: [{ name: 'hour', kind: 'number', min: 0, max: 23, default: 0 }] },
    { key: 'notify', params: [] },
];

export function defaultGtaParams(effectKey) {
    const effect = GTA_EFFECTS.find((e) => e.key === effectKey);
    return Object.fromEntries((effect?.params || []).map((p) => [p.name, p.default]));
}
