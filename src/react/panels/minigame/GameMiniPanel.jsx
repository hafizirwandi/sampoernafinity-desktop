import { useEffect, useState } from 'react';
import { ArrowLeftIcon, PlayIcon, PauseIcon, ArrowPathIcon, ClipboardDocumentIcon, TrophyIcon, SignalIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import ToggleSwitch from '../../components/ToggleSwitch.jsx';
import { canAccessPanel } from '../../lib/features.js';

const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600';
const OVERLAY_SIZE = '1080 × 1920';
const TEST_EFFECTS = ['spawn_fruit', 'spawn_golden', 'grow', 'shrink', 'speed_up', 'slow_down', 'shield'];
const TEST_AMOUNT = { spawn_fruit: 3, spawn_golden: 1, grow: 5, shrink: 3, speed_up: 6, slow_down: 6, shield: 8 };

function SnakeIllustration() {
    // Tiny static board for the game card.
    const cells = [[1, 3], [2, 3], [3, 3], [4, 3], [4, 2], [5, 2], [6, 2]];
    return (
        <svg viewBox="0 0 90 50" className="h-full w-full" aria-hidden="true">
            <rect width="90" height="50" rx="8" fill="#0f2a1a" />
            {cells.map(([x, y], i) => (
                <rect key={i} x={x * 10 + 1} y={y * 10 + 1} width="8" height="8" rx="3" fill={i === cells.length - 1 ? '#4ade80' : i % 2 ? '#22c55e' : '#16a34a'} />
            ))}
            <circle cx="75" cy="25" r="4" fill="#ef4444" />
            <circle cx="25" cy="12" r="3.5" fill="#facc15" />
        </svg>
    );
}

function GameList({ onOpen }) {
    const { t } = useLanguage();
    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">{t('minigame.title')}</h2>
                <p className="mt-1 max-w-2xl text-sm text-text-muted">{t('minigame.description')}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <button type="button" onClick={() => onOpen('snake')} className="group overflow-hidden rounded-2xl border border-border bg-surface text-left transition hover:border-primary-600">
                    <div className="h-36 bg-[#07130c] p-4">
                        <SnakeIllustration />
                    </div>
                    <div className="p-4">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold">🐍 {t('minigame.snake.name')}</h3>
                            <span className="rounded-full bg-green-600/15 px-2 py-0.5 text-[11px] font-semibold text-green-500">{t('minigame.free')}</span>
                        </div>
                        <p className="mt-1 text-sm text-text-muted">{t('minigame.snake.tagline')}</p>
                        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 group-hover:underline">
                            <PlayIcon className="h-4 w-4" /> {t('minigame.play')}
                        </span>
                    </div>
                </button>
            </div>
        </div>
    );
}

function Setting({ label, hint, checked, onChange }) {
    return (
        <div className="flex items-start justify-between gap-4 py-3">
            <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-text-muted">{hint}</p>
            </div>
            <ToggleSwitch checked={checked} onChange={(e) => onChange(e.target.checked)} />
        </div>
    );
}

function RuleRow({ trigger, rule, effects, onSave }) {
    const { t } = useLanguage();
    const s = (k) => t(`minigame.snake.${k}`);
    const [form, setForm] = useState(rule);
    useEffect(() => setForm(rule), [JSON.stringify(rule)]); // eslint-disable-line react-hooks/exhaustive-deps
    const saveNum = (k) => Number(form[k]) !== rule[k] && onSave({ [k]: form[k] });

    return (
        <div className="grid grid-cols-1 items-center gap-3 border-t border-border py-3 first:border-t-0 md:grid-cols-[120px_1fr_110px_1fr]">
            <div className="flex items-center gap-2">
                <ToggleSwitch checked={rule.enabled} onChange={(e) => onSave({ enabled: e.target.checked })} />
                <span className="text-sm font-semibold">{s(`trigger.${trigger}`)}</span>
            </div>
            <select className={inputClass} value={rule.effect} disabled={!rule.enabled} onChange={(e) => onSave({ effect: e.target.value })}>
                {effects.map((e) => (
                    <option key={e} value={e}>{t(`minigame.snake.effect.${e}`)}</option>
                ))}
            </select>
            <label className="flex items-center gap-2 text-xs text-text-muted">
                {s('amount')}
                <input type="number" min="1" max="30" className={inputClass} disabled={!rule.enabled || rule.effect === 'none'} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} onBlur={() => saveNum('amount')} />
            </label>
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                {trigger === 'like' && (
                    <label className="flex items-center gap-2">
                        {s('every')}
                        <input type="number" min="1" className={`${inputClass} w-24`} disabled={!rule.enabled} value={form.every} onChange={(e) => setForm({ ...form, every: e.target.value })} onBlur={() => saveNum('every')} />
                        {s('likes')}
                    </label>
                )}
                {trigger === 'gift' && (
                    <>
                        <label className="flex items-center gap-2">
                            {s('minCoins')}
                            <input type="number" min="1" className={`${inputClass} w-20`} disabled={!rule.enabled} value={form.minCoins} onChange={(e) => setForm({ ...form, minCoins: e.target.value })} onBlur={() => saveNum('minCoins')} />
                        </label>
                        <label className="flex items-center gap-2">
                            <ToggleSwitch checked={rule.perCoin} onChange={(e) => onSave({ perCoin: e.target.checked })} />
                            {s('perCoin')}
                        </label>
                    </>
                )}
            </div>
        </div>
    );
}

function SnakeGame({ user, onBack }) {
    const { t } = useLanguage();
    const s = (k, p) => t(`minigame.snake.${k}`, p);
    const toast = useToast();
    const [snap, setSnap] = useState(null);
    const [actions, setActions] = useState([]);
    const [speed, setSpeed] = useState(6);
    const hasAksi = canAccessPanel(user, 'aksi-event');

    useEffect(() => {
        const load = () => window.api.minigame.snake.get().then(setSnap).catch(() => {});
        load();
        window.api.actions.list().then(setActions).catch(() => {});
        const timer = setInterval(load, 1000);
        return () => clearInterval(timer);
    }, []);

    const configSpeed = snap?.config.speed;
    useEffect(() => {
        if (configSpeed) setSpeed(configSpeed);
    }, [configSpeed]);

    async function run(fn, success) {
        try {
            const next = await fn();
            if (next) setSnap(next);
            if (success) toast.success(success);
        } catch (error) {
            toast.error(ipcErrorMessage(error));
        }
    }

    const save = (patch) => run(() => window.api.minigame.snake.update(patch), s('saved'));
    const control = (action) => run(() => window.api.minigame.snake.control(action));
    const test = (effect, amount) => run(() => window.api.minigame.snake.test(effect, amount));

    async function copyUrl() {
        if (!snap?.url) return;
        await navigator.clipboard.writeText(snap.url);
        toast.success(s('copied'));
    }

    if (!snap) return null;
    const { config, stats, status } = snap;
    const running = status === 'running';
    const statusTone = running ? 'bg-green-600/15 text-green-500' : status === 'gameover' ? 'bg-primary-600/15 text-primary-500' : 'bg-surface-alt text-text-muted';

    return (
        <div className="space-y-4">
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text">
                <ArrowLeftIcon className="h-4 w-4" /> {t('minigame.back')}
            </button>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div className="space-y-4">
                    {/* Header + controls */}
                    <div className="rounded-2xl border border-border bg-surface p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-semibold">🐍 {s('name')}</h2>
                                <p className="mt-1 text-sm text-text-muted">{s('tagline')}</p>
                            </div>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone}`}>{s(`status.${status}`)}</span>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {[[s('score'), snap.score], [s('length'), snap.length], [s('highScore'), stats.highScore], [s('gamesPlayed'), stats.gamesPlayed]].map(([label, value]) => (
                                <div key={label} className="rounded-xl border border-border bg-bg px-4 py-3">
                                    <p className="text-xs text-text-muted">{label}</p>
                                    <p className="text-2xl font-bold tabular-nums">{Number(value).toLocaleString('id-ID')}</p>
                                </div>
                            ))}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                            {running ? (
                                <button type="button" onClick={() => control('pause')} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-alt">
                                    <PauseIcon className="h-4 w-4" /> {s('pause')}
                                </button>
                            ) : (
                                <button type="button" onClick={() => control('start')} className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">
                                    <PlayIcon className="h-4 w-4" /> {s('start')}
                                </button>
                            )}
                            <button type="button" onClick={() => control('reset')} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-surface-alt">
                                <ArrowPathIcon className="h-4 w-4" /> {s('reset')}
                            </button>
                            <button
                                type="button"
                                onClick={() => window.confirm(s('resetRecordConfirm')) && run(() => window.api.minigame.snake.control('resetRecord'), s('saved'))}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-muted hover:bg-surface-alt hover:text-text"
                            >
                                <TrophyIcon className="h-4 w-4" /> {s('resetRecord')}
                            </button>
                        </div>
                    </div>

                    {/* OBS link */}
                    <div className="rounded-2xl border border-border bg-surface p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">{s('overlayTitle')}</h3>
                            <span className={`inline-flex items-center gap-1.5 text-xs ${snap.obsConnected ? 'text-green-500' : 'text-text-muted'}`}>
                                <SignalIcon className="h-4 w-4" />
                                {snap.obsConnected ? s('obsConnected', { count: snap.obsConnected }) : s('obsNotConnected')}
                            </span>
                        </div>
                        <p className="mt-1 text-sm text-text-muted">{s('overlayHint', { size: OVERLAY_SIZE })}</p>
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                            <input readOnly className={`${inputClass} font-mono text-xs`} value={snap.url || s('serverOff')} onFocus={(e) => e.target.select()} />
                            <button type="button" onClick={copyUrl} disabled={!snap.url} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-40">
                                <ClipboardDocumentIcon className="h-4 w-4" /> {s('copy')}
                            </button>
                        </div>
                    </div>

                    {/* Settings */}
                    <div className="rounded-2xl border border-border bg-surface p-5">
                        <h3 className="text-sm font-semibold">{s('settingsTitle')}</h3>
                        <div className="mt-3 flex items-center gap-4">
                            <label className="text-sm font-medium" htmlFor="snake-speed">{s('speed')}</label>
                            <input id="snake-speed" type="range" min="2" max="15" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} onMouseUp={() => speed !== config.speed && save({ speed })} onKeyUp={() => speed !== config.speed && save({ speed })} onTouchEnd={() => speed !== config.speed && save({ speed })} className="flex-1 accent-primary-600" />
                            <span className="w-28 text-right text-xs text-text-muted"><b className="text-sm text-text tabular-nums">{speed}</b> {s('speedHint')}</span>
                        </div>
                        <div className="mt-2 divide-y divide-border">
                            <Setting label={s('chatControl')} hint={s('chatControlHint')} checked={config.chatControl} onChange={(v) => save({ chatControl: v })} />
                            <Setting label={s('autopilot')} hint={s('autopilotHint')} checked={config.autopilot} onChange={(v) => save({ autopilot: v })} />
                            <Setting label={s('wrapWalls')} hint={s('wrapWallsHint')} checked={config.wrapWalls} onChange={(v) => save({ wrapWalls: v })} />
                            <Setting label={s('autoRestart')} hint={s('autoRestartHint')} checked={config.autoRestart} onChange={(v) => save({ autoRestart: v })} />
                        </div>
                    </div>

                    {/* Viewer rules */}
                    <div className="rounded-2xl border border-border bg-surface p-5">
                        <h3 className="text-sm font-semibold">{s('rulesTitle')}</h3>
                        <p className="mt-1 text-sm text-text-muted">{s('rulesHint')}</p>
                        <div className="mt-2">
                            {snap.triggers.map((trigger) => (
                                <RuleRow key={trigger} trigger={trigger} rule={config.rules[trigger]} effects={snap.effects} onSave={(patch) => save({ rules: { [trigger]: patch } })} />
                            ))}
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="rounded-2xl border border-border bg-surface p-5">
                        <h3 className="text-sm font-semibold">{s('actionsTitle')}</h3>
                        <p className="mt-1 text-sm text-text-muted">{s('actionsHint')}</p>
                        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                            {[['gameOverActionId', 'gameOverAction'], ['newRecordActionId', 'newRecordAction']].map(([field, label]) => (
                                <label key={field} className="text-sm font-medium">
                                    {s(label)}
                                    <select className={`mt-1.5 ${inputClass}`} value={config[field] || ''} disabled={!hasAksi} onChange={(e) => save({ [field]: e.target.value || null })}>
                                        <option value="">{s('noAction')}</option>
                                        {actions.map((action) => (
                                            <option key={action.id} value={action.id}>{action.name}</option>
                                        ))}
                                    </select>
                                </label>
                            ))}
                        </div>
                        {!hasAksi && <p className="mt-2 text-xs text-text-muted">{s('actionsLocked')}</p>}
                    </div>
                </div>

                {/* Right column: preview + tests */}
                <div className="space-y-4">
                    <div className="rounded-2xl border border-border bg-surface p-4">
                        <h3 className="text-sm font-semibold">{s('previewTitle')}</h3>
                        <div className="mx-auto mt-3 aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-xl border border-border bg-black">
                            {snap.previewUrl ? <iframe src={snap.previewUrl} title={s('name')} className="h-full w-full border-0" /> : <div className="flex h-full items-center justify-center p-4 text-center text-sm text-text-muted">{s('serverOff')}</div>}
                        </div>
                    </div>

                    <div className="rounded-2xl border border-border bg-surface p-4">
                        <h3 className="text-sm font-semibold">{s('testTitle')}</h3>
                        <p className="mt-1 text-xs text-text-muted">{s('testHint')}</p>
                        <div className="mx-auto mt-3 grid w-44 grid-cols-3 gap-1.5">
                            {[['', null], ['up', 'up'], ['', null], ['left', 'left'], ['', null], ['right', 'right'], ['', null], ['down', 'down'], ['', null]].map(([dir], i) =>
                                dir ? (
                                    <button key={i} type="button" disabled={!running} onClick={() => test(dir)} className="rounded-lg border border-border py-2 text-xs font-semibold hover:bg-surface-alt disabled:opacity-40" title={s(`steer.${dir}`)}>
                                        {s(`steer.${dir}`).split(' ')[0]}
                                    </button>
                                ) : (
                                    <span key={i} />
                                ),
                            )}
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-1.5">
                            {TEST_EFFECTS.map((effect) => (
                                <button key={effect} type="button" disabled={!running} onClick={() => test(effect, TEST_AMOUNT[effect])} className="rounded-lg border border-border px-3 py-1.5 text-left text-xs font-medium hover:bg-surface-alt disabled:opacity-40">
                                    {t(`minigame.snake.effect.${effect}`)} <span className="text-text-muted">· {TEST_AMOUNT[effect]}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function GameMiniPanel({ user }) {
    const [game, setGame] = useState(null);
    if (game === 'snake') return <SnakeGame user={user} onBack={() => setGame(null)} />;
    return <GameList onOpen={setGame} />;
}
