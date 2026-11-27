import { useCallback, useEffect, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, LinkIcon, CheckIcon, PlayIcon, ArrowPathIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import { useTiktokConnection } from '../../hooks/useTiktokConnection.js';
import ToggleSwitch from '../../components/ToggleSwitch.jsx';
import VotingSettings from './VotingSettings.jsx';

// Overlay widget with selectable styles (leaderboards, chat): settings,
// overlay link (hidden for unpaid Pro styles), test/reset and a live style
// preview. Mirrors the Goal Overlay card so all overlays behave the same.
export default function StyledWidgetPanel({ widget, Icon, onNavigate }) {
    const { t } = useLanguage();
    const toast = useToast();
    const { state: tiktok } = useTiktokConnection();
    const [snap, setSnap] = useState(null);
    const [form, setForm] = useState(null);
    const [viewIndex, setViewIndex] = useState(0);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [copied, setCopied] = useState(false);
    const kind = widget === 'chat' ? 'chat' : widget === 'subathon' ? 'timer' : widget === 'gift-alert' ? 'giftfx' : widget === 'voting' ? 'vote' : 'board';
    const isChat = kind === 'chat';
    const prefix = `overlayWidgetsCfg.${kind}`;
    const [, forceTick] = useState(0);

    const apply = useCallback((next, { resetView = false } = {}) => {
        setSnap(next);
        setForm({
            title: next.config.title ?? '',
            maxEntries: String(next.config.maxEntries ?? ''),
            maxMessages: String(next.config.maxMessages ?? ''),
            hideAfterSeconds: String(next.config.hideAfterSeconds ?? 0),
            initialMinutes: String(next.config.initialMinutes ?? ''),
            secondsPerCoin: String(next.config.secondsPerCoin ?? 0),
            secondsPerFollow: String(next.config.secondsPerFollow ?? 0),
            secondsPerShare: String(next.config.secondsPerShare ?? 0),
            secondsPerSubscribe: String(next.config.secondsPerSubscribe ?? 0),
            secondsPer100Likes: String(next.config.secondsPer100Likes ?? 0),
            maxHours: String(next.config.maxHours ?? 0),
            minDiamonds: String(next.config.minDiamonds ?? 1),
            durationSeconds: String(next.config.durationSeconds ?? 5),
        });
        if (resetView) {
            const index = next.templates.findIndex((tpl) => tpl.key === next.activeStyle);
            setViewIndex(index >= 0 ? index : 0);
        }
    }, []);

    useEffect(() => {
        window.api.widgets.get(widget).then((next) => apply(next, { resetView: true }));
        window.api.goals.refreshTemplates('like').then(() => window.api.widgets.get(widget)).then((next) => apply(next)).catch(() => {});
        return window.api.goals.onTemplatesChanged(() => window.api.widgets.get(widget).then((next) => apply(next)));
    }, [widget, apply]);

    // Live leaderboard / connection readout.
    useEffect(() => {
        const timer = setInterval(() => {
            window.api.widgets.get(widget).then((next) => setSnap((prev) => (prev ? { ...prev, topEntries: next.topEntries, timer: next.timer, timerAt: Date.now(), vote: next.vote, obsConnected: next.obsConnected } : next)));
        }, 2000);
        return () => clearInterval(timer);
    }, [widget]);

    const templates = snap?.templates || [];
    const viewed = templates[viewIndex] || null;
    const viewedLocked = viewed ? !viewed.unlocked : false;
    const isActiveStyle = viewed && snap && viewed.key === snap.activeStyle;
    const urlHidden = viewedLocked || Boolean(snap?.activeLocked);

    useEffect(() => {
        if (!viewed) return;
        window.api.widgets.previewUrl(widget, viewed.key).then(setPreviewUrl);
    }, [widget, viewed?.key]); // eslint-disable-line react-hooks/exhaustive-deps

    async function save(patch, message = t('overlayWidgetsCfg.saved')) {
        try {
            apply(await window.api.widgets.update(widget, patch));
            toast.success(message);
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
            if (snap) apply(snap);
        }
    }

    function saveInt(field, min) {
        const value = Math.floor(Number(form[field]));
        if (!Number.isFinite(value) || value < min) {
            toast.error(t('overlayWidgetsCfg.invalidNumber'));
            apply(snap);
            return;
        }
        if (value !== snap.config[field]) save({ [field]: value });
    }

    // Local 1s tick so the timer readout counts down smoothly between polls.
    useEffect(() => {
        if (kind !== 'timer') return undefined;
        const id = setInterval(() => forceTick((n) => n + 1), 1000);
        return () => clearInterval(id);
    }, [kind]);

    async function timerControl(action, seconds) {
        try {
            const next = await window.api.widgets.subathon(action, seconds);
            setSnap((prev) => ({ ...prev, timer: next.timer, timerAt: Date.now() }));
            toast.success(t(`overlayWidgetsCfg.timer.done.${action}`, { n: Math.abs(Math.round((seconds || 0) / 60)) }));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
        }
    }

    function timerRemaining() {
        const timer = snap?.timer;
        if (!timer) return 0;
        const elapsed = timer.status === 'running' ? Date.now() - (snap.timerAt || Date.now()) : 0;
        return Math.max(0, timer.remainingMs - elapsed);
    }

    function hms(ms) {
        const total = Math.ceil(ms / 1000);
        const p = (n) => String(n).padStart(2, '0');
        return `${p(Math.floor(total / 3600))}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
    }

    async function copyUrl() {
        if (!snap?.url || urlHidden) return;
        await navigator.clipboard.writeText(snap.url);
        setCopied(true);
        toast.success(t('overlayWidgetsCfg.copied'));
        setTimeout(() => setCopied(false), 1500);
    }

    if (!snap || !form) {
        return <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-text-muted">{t('overlayWidgetsCfg.loading')}</div>;
    }

    const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600';

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <Icon className="h-5 w-5 text-primary-600" />
                    {t(`${prefix}.${widget}.heading`)}
                </h2>
                <p className="mt-1 text-sm text-text-muted">{t(`${prefix}.${widget}.description`)}</p>
            </div>

            <div className="rounded-2xl border border-primary-600/40 bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                    <span>{snap.obsConnected ? t('overlayWidgetsCfg.obsConnected', { count: snap.obsConnected }) : t('overlayWidgetsCfg.obsNotConnected')}</span>
                </div>

                {tiktok?.status !== 'connected' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-sm">
                        <span>{t('overlayWidgetsCfg.notLive')}</span>
                        <button type="button" onClick={() => onNavigate?.('connection')} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold hover:bg-surface-alt">
                            {t('overlayWidgetsCfg.goConnect')}
                        </button>
                    </div>
                )}

                {/* Settings */}
                {kind === 'timer' && (
                    <div className="mt-4 rounded-xl border border-border bg-bg p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{t(`overlayWidgetsCfg.timer.status.${snap.timer?.status || 'idle'}`)}</p>
                                <p className="font-mono text-4xl font-bold tabular-nums">{hms(timerRemaining())}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {snap.timer?.status === 'running' ? (
                                    <button type="button" onClick={() => timerControl('pause')} className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-yellow-400">{t('overlayWidgetsCfg.timer.pause')}</button>
                                ) : (
                                    <button type="button" onClick={() => timerControl('start')} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">
                                        {snap.timer?.status === 'paused' ? t('overlayWidgetsCfg.timer.resume') : t('overlayWidgetsCfg.timer.start')}
                                    </button>
                                )}
                                <button type="button" onClick={() => window.confirm(t('overlayWidgetsCfg.timer.confirmReset')) && timerControl('reset')} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-alt">{t('overlayWidgetsCfg.timer.resetTimer')}</button>
                            </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {[60, 300, 600, 1800].map((sec) => (
                                <button key={sec} type="button" onClick={() => timerControl('add', sec)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-green-500 hover:bg-surface-alt">+{sec / 60}m</button>
                            ))}
                            {[-60, -300].map((sec) => (
                                <button key={sec} type="button" onClick={() => timerControl('add', sec)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-primary-600 hover:bg-surface-alt">{sec / 60}m</button>
                            ))}
                        </div>
                        {snap.timer?.history?.length > 0 && (
                            <ul className="mt-3 space-y-1 text-xs text-text-muted">
                                {snap.timer.history.map((h) => (
                                    <li key={h.at}><span className={h.seconds >= 0 ? 'font-semibold text-green-500' : 'font-semibold text-primary-600'}>{h.seconds >= 0 ? '+' : ''}{h.seconds}s</span> {h.reason}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {kind === 'vote' && <VotingSettings snap={snap} onSnap={(next) => apply(next)} save={save} />}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {kind === 'vote' ? null : kind === 'timer' ? (
                        <>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.board.title')}
                                <input type="text" maxLength={60} className={`mt-1.5 ${inputClass}`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} onBlur={() => form.title !== snap.config.title && save({ title: form.title })} />
                            </label>
                            {[
                                ['initialMinutes', 1],
                                ['maxHours', 0],
                                ['secondsPerCoin', 0],
                                ['secondsPerFollow', 0],
                                ['secondsPerShare', 0],
                                ['secondsPerSubscribe', 0],
                                ['secondsPer100Likes', 0],
                            ].map(([field, min]) => (
                                <label key={field} className="text-sm font-medium">
                                    {t(`overlayWidgetsCfg.timer.${field}`)}
                                    <input type="number" min={min} className={`mt-1.5 ${inputClass}`} value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} onBlur={() => saveInt(field, min)} />
                                </label>
                            ))}
                            <p className="text-xs text-text-muted sm:col-span-2 lg:col-span-3">{t('overlayWidgetsCfg.timer.rulesHint')}</p>
                        </>
                    ) : kind === 'giftfx' ? (
                        <>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.giftfx.minDiamonds')}
                                <input type="number" min="1" className={`mt-1.5 ${inputClass}`} value={form.minDiamonds} onChange={(e) => setForm({ ...form, minDiamonds: e.target.value })} onBlur={() => saveInt('minDiamonds', 1)} />
                            </label>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.giftfx.durationSeconds')}
                                <input type="number" min="2" max="30" className={`mt-1.5 ${inputClass}`} value={form.durationSeconds} onChange={(e) => setForm({ ...form, durationSeconds: e.target.value })} onBlur={() => saveInt('durationSeconds', 2)} />
                            </label>
                            <div className="text-sm font-medium">
                                {t('overlayWidgetsCfg.giftfx.showCombo')}
                                <div className="mt-2.5">
                                    <ToggleSwitch checked={snap.config.showCombo !== false} onChange={() => save({ showCombo: !(snap.config.showCombo !== false) })} />
                                </div>
                            </div>
                        </>
                    ) : isChat ? (
                        <>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.chat.maxMessages')}
                                <input type="number" min="1" max="20" className={`mt-1.5 ${inputClass}`} value={form.maxMessages} onChange={(e) => setForm({ ...form, maxMessages: e.target.value })} onBlur={() => saveInt('maxMessages', 1)} />
                            </label>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.chat.hideAfter')}
                                <input type="number" min="0" max="600" className={`mt-1.5 ${inputClass}`} value={form.hideAfterSeconds} onChange={(e) => setForm({ ...form, hideAfterSeconds: e.target.value })} onBlur={() => saveInt('hideAfterSeconds', 0)} />
                                <span className="mt-1 block text-xs font-normal text-text-muted">{t('overlayWidgetsCfg.chat.hideAfterHint')}</span>
                            </label>
                            <div className="text-sm font-medium">
                                {t('overlayWidgetsCfg.chat.showAvatars')}
                                <div className="mt-2.5">
                                    <ToggleSwitch checked={snap.config.showAvatars !== false} onChange={() => save({ showAvatars: !(snap.config.showAvatars !== false) })} />
                                </div>
                            </div>
                        </>
                    ) : (
                        <>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.board.title')}
                                <input type="text" maxLength={60} className={`mt-1.5 ${inputClass}`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} onBlur={() => form.title !== snap.config.title && save({ title: form.title })} />
                            </label>
                            <label className="text-sm font-medium">
                                {t('overlayWidgetsCfg.board.maxEntries')}
                                <select className={`mt-1.5 ${inputClass}`} value={String(snap.config.maxEntries)} onChange={(e) => save({ maxEntries: Number(e.target.value) })}>
                                    {[3, 5, 10].map((n) => (
                                        <option key={n} value={n}>{t('overlayWidgetsCfg.board.topN', { n })}</option>
                                    ))}
                                </select>
                            </label>
                        </>
                    )}
                </div>

                {/* URL row */}
                <div className="mt-4 flex flex-col gap-2 lg:flex-row">
                    {urlHidden ? (
                        <div className="flex flex-1 items-center gap-2 rounded-lg border border-dashed border-primary-600/40 bg-bg px-3 py-2 text-sm text-text-muted">
                            <LockClosedIcon className="h-4 w-4 shrink-0 text-primary-600" />
                            {snap.activeLocked ? t('overlayWidgetsCfg.activeLocked') : t('overlayWidgetsCfg.urlLocked')}
                        </div>
                    ) : (
                        <input readOnly value={snap.url || t('overlayWidgetsCfg.serverInactive')} onFocus={(e) => e.target.select()} className="flex-1 truncate rounded-lg border border-dashed border-border bg-bg px-3 py-2 font-mono text-xs text-text-muted" />
                    )}
                    <div className="flex flex-wrap gap-2">
                        {!urlHidden && (
                            <button type="button" onClick={copyUrl} disabled={!snap.url} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-40">
                                {copied ? <CheckIcon className="h-4 w-4 text-green-600" /> : <LinkIcon className="h-4 w-4" />}
                                {t('overlayWidgetsCfg.copyUrl')}
                            </button>
                        )}
                        <button type="button" onClick={async () => apply(await window.api.widgets.test(widget))} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt">
                            <PlayIcon className="h-4 w-4" />
                            {t(`${prefix}.test`)}
                        </button>
                        <button
                            type="button"
                            onClick={async () => {
                                apply(await window.api.widgets.reset(widget));
                                toast.success(t(`${prefix}.cleared`));
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt"
                        >
                            <ArrowPathIcon className="h-4 w-4" />
                            {t(`${prefix}.reset`)}
                        </button>
                    </div>
                </div>

                {/* Style picker */}
                <div className="mt-4 rounded-xl border border-border bg-[#0f0f12]">
                    <div className="flex items-center gap-3 p-3">
                        <button type="button" onClick={() => setViewIndex((i) => (i - 1 + templates.length) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label="prev">
                            <ChevronLeftIcon className="h-5 w-5" />
                        </button>
                        <div className={`relative flex-1 overflow-hidden rounded-lg ${kind === 'timer' ? 'h-60' : isChat ? 'h-72' : kind === 'vote' ? 'h-96' : 'h-80'}`}>
                            {previewUrl ? <iframe key={previewUrl} src={previewUrl} title={viewed?.name} className="h-full w-full border-0" /> : <div className="flex h-full items-center justify-center text-sm text-text-muted">{t('overlayWidgetsCfg.serverInactive')}</div>}
                        </div>
                        <button type="button" onClick={() => setViewIndex((i) => (i + 1) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label="next">
                            <ChevronRightIcon className="h-5 w-5" />
                        </button>
                    </div>
                    <div className="flex flex-col items-center gap-2 border-t border-border p-3 sm:flex-row sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold text-white">{t('goalOverlay.styleCounter', { n: viewIndex + 1, total: templates.length })}</span>
                            <span className="text-white/80">{viewed?.name}</span>
                            {viewed?.is_free ? (
                                <span className="rounded-full bg-green-600/20 px-2 py-0.5 text-[11px] font-semibold text-green-400">{t('goalOverlay.free')}</span>
                            ) : viewedLocked ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-primary-600/25 px-2 py-0.5 text-[11px] font-semibold text-primary-300">
                                    <LockClosedIcon className="h-3 w-3" />
                                    {t('goalOverlay.proLocked')}
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                                    <CheckIcon className="h-3 w-3" />
                                    PRO
                                </span>
                            )}
                            {isActiveStyle && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white">{t('goalOverlay.inUse')}</span>}
                        </div>
                        {viewedLocked ? (
                            <button type="button" onClick={() => onNavigate?.('packages')} className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700">
                                <LockClosedIcon className="h-4 w-4" />
                                {t('goalOverlay.subscribeToUnlock')}
                            </button>
                        ) : (
                            !isActiveStyle && (
                                <button type="button" onClick={() => save({ styleKey: viewed.key }, t('goalOverlay.styleApplied', { name: viewed.name }))} className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700">
                                    {t('goalOverlay.useStyle')}
                                </button>
                            )
                        )}
                    </div>
                </div>

                {/* Current standings (leaderboards only) */}
                {kind === 'board' && snap.topEntries?.length > 0 && (
                    <div className="mt-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{t('overlayWidgetsCfg.board.current')}</p>
                        <ol className="mt-2 space-y-1 text-sm">
                            {snap.topEntries.map((entry) => (
                                <li key={entry.id} className="flex justify-between gap-2 rounded-lg bg-bg px-3 py-1.5">
                                    <span className="truncate">#{entry.rank} {entry.nickname}</span>
                                    <span className="shrink-0 font-semibold">{entry.value.toLocaleString('id-ID')}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
            </div>
        </div>
    );
}
