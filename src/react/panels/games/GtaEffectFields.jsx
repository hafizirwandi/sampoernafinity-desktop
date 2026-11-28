import { GTA_EFFECTS, GTA_VEHICLES, GTA_WEAPONS, GTA_WEATHERS, defaultGtaParams } from '../../lib/gtaEffects.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';

// Effect picker + its parameters; used in the Aksi form and the GTA test panel.
export default function GtaEffectFields({ value, onChange, showNote = true }) {
    const { t } = useLanguage();
    const effect = GTA_EFFECTS.find((e) => e.key === value.effect) || GTA_EFFECTS[0];
    const params = value.params || {};
    const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm';

    function setParam(name, v) {
        onChange({ params: { ...params, [name]: v } });
    }

    return (
        <div className="space-y-3">
            <label className="block text-sm font-medium">
                {t('games.gta.effect')}
                <select className={`mt-1.5 ${inputClass}`} value={effect.key} onChange={(e) => onChange({ effect: e.target.value, params: defaultGtaParams(e.target.value) })}>
                    {GTA_EFFECTS.map((e) => (
                        <option key={e.key} value={e.key}>{t(`games.gta.effects.${e.key}`)}</option>
                    ))}
                </select>
            </label>

            {effect.params.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {effect.params.map((p) => (
                        <label key={p.name} className="block text-sm font-medium">
                            {t(`games.gta.params.${p.name}`)}
                            {p.kind === 'vehicle' ? (
                                <>
                                    <input list="gta-vehicles" className={`mt-1.5 ${inputClass}`} value={params[p.name] ?? ''} onChange={(e) => setParam(p.name, e.target.value.trim())} />
                                    <datalist id="gta-vehicles">{GTA_VEHICLES.map((v) => <option key={v} value={v} />)}</datalist>
                                    <span className="mt-1 block text-xs font-normal text-text-muted">{t('games.gta.vehicleHint')}</span>
                                </>
                            ) : p.kind === 'weapon' ? (
                                <select className={`mt-1.5 ${inputClass}`} value={params[p.name] ?? p.default} onChange={(e) => setParam(p.name, e.target.value)}>
                                    {GTA_WEAPONS.map((w) => <option key={w} value={w}>{t(`games.gta.weapons.${w}`)}</option>)}
                                </select>
                            ) : p.kind === 'weather' ? (
                                <select className={`mt-1.5 ${inputClass}`} value={params[p.name] ?? p.default} onChange={(e) => setParam(p.name, e.target.value)}>
                                    {GTA_WEATHERS.map((w) => <option key={w} value={w}>{t(`games.gta.weathers.${w}`)}</option>)}
                                </select>
                            ) : (
                                <input type="number" min={p.min} max={p.max} className={`mt-1.5 ${inputClass}`} value={params[p.name] ?? p.default} onChange={(e) => setParam(p.name, Math.min(p.max, Math.max(p.min, Number(e.target.value) || p.min)))} />
                            )}
                        </label>
                    ))}
                </div>
            )}

            {showNote && (
                <label className="block text-sm font-medium">
                    {t('games.gta.note')}
                    <input className={`mt-1.5 ${inputClass}`} maxLength={120} value={value.note ?? ''} placeholder={t('games.gta.notePlaceholder')} onChange={(e) => onChange({ note: e.target.value })} />
                    <span className="mt-1 block text-xs font-normal text-text-muted">{t('games.gta.noteHint')}</span>
                </label>
            )}
        </div>
    );
}
