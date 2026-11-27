import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ChevronLeftIcon,
    ChevronRightIcon,
    LinkIcon,
    CheckIcon,
    PlayIcon,
    ArrowPathIcon,
    LockClosedIcon,
    HeartIcon,
    ShareIcon,
    UserPlusIcon,
} from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import { useTiktokConnection } from '../../hooks/useTiktokConnection.js';

// One card per goal type; adding a new goal is one more entry here.
const GOAL_CARDS = [
    { type: 'like', Icon: HeartIcon, labelKey: 'goalOverlay.likes' },
    { type: 'share', Icon: ShareIcon, labelKey: 'goalOverlay.shares' },
    { type: 'follow', Icon: UserPlusIcon, labelKey: 'goalOverlay.follows' },
];

function GoalCard({ type, Icon, labelKey, user, onNavigate }) {
    const { t } = useLanguage();
    const toast = useToast();
    const { state: tiktok } = useTiktokConnection();
    const liveConnected = tiktok?.status === 'connected';
    const [snap, setSnap] = useState(null);
    const [actions, setActions] = useState([]);
    const [form, setForm] = useState(null);
    const [viewIndex, setViewIndex] = useState(0);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [copied, setCopied] = useState(false);

    const applySnapshot = useCallback((next, { resetView = false } = {}) => {
        setSnap(next);
        setForm({
            goal: String(next.config.goal),
            title: next.config.title,
            whenReached: next.config.whenReached,
            addAmount: String(next.config.addAmount),
            actionId: next.config.actionId || '',
        });
        if (resetView) {
            const index = next.templates.findIndex((tpl) => tpl.key === next.activeStyle);
            setViewIndex(index >= 0 ? index : 0);
        }
    }, []);

    useEffect(() => {
        window.api.goals.get(type).then((next) => applySnapshot(next, { resetView: true }));
        window.api.actions.list().then(setActions);
        // Pick up a fresh style catalog (e.g. right after subscribing).
        window.api.goals.refreshTemplates(type).then((next) => applySnapshot(next)).catch(() => {});
        return window.api.goals.onTemplatesChanged(() => window.api.goals.get(type).then((next) => applySnapshot(next)));
    }, [applySnapshot, type]);

    // Keep the "current progress" readout live while the panel is open.
    useEffect(() => {
        const timer = setInterval(() => {
            window.api.goals.get(type).then((next) => setSnap((prev) => (prev ? { ...prev, current: next.current, obsConnected: next.obsConnected, config: { ...prev.config, goal: next.config.goal } } : next)));
        }, 2000);
        return () => clearInterval(timer);
    }, []);

    const templates = snap?.templates || [];
    const viewed = templates[viewIndex] || null;
    const viewedLocked = viewed ? !viewed.unlocked : false;
    const isActiveStyle = viewed && snap && viewed.key === snap.activeStyle;
    // Hide the link while browsing a locked style, or when the saved style
    // itself is a Pro style the user hasn't paid for (lapsed subscription).
    const urlHidden = viewedLocked || Boolean(snap?.activeLocked);

    useEffect(() => {
        if (!viewed) return;
        window.api.goals.previewUrl(type, viewed.key).then(setPreviewUrl);
    }, [viewed?.key]); // eslint-disable-line react-hooks/exhaustive-deps

    async function save(patch, message = t('goalOverlay.saved')) {
        try {
            applySnapshot(await window.api.goals.update(type, patch));
            toast.success(message);
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
            if (snap) applySnapshot(snap);
        }
    }

    function saveNumber(field) {
        const value = Math.floor(Number(form[field]));
        if (!Number.isFinite(value) || value < 1) {
            toast.error(t('goalOverlay.invalidNumber'));
            applySnapshot(snap);
            return;
        }
        if (value !== snap.config[field]) save({ [field]: value });
    }

    async function useStyle() {
        await save({ styleKey: viewed.key }, t('goalOverlay.styleApplied', { name: viewed.name }));
    }

    async function copyUrl() {
        if (!snap?.url || urlHidden) return;
        await navigator.clipboard.writeText(snap.url);
        setCopied(true);
        toast.success(t('goalOverlay.copied'));
        setTimeout(() => setCopied(false), 1500);
    }

    async function test() {
        const step = Math.max(1, Math.round((snap?.config.goal || 100) / 10));
        applySnapshot(await window.api.goals.test(type, step));
    }

    async function resetProgress() {
        applySnapshot(await window.api.goals.reset(type));
        toast.success(t('goalOverlay.progressReset'));
    }

    const hasAksi = Array.isArray(user?.features) && user.features.includes('interaksi-aktivitas');
    const freeCount = useMemo(() => templates.filter((tpl) => tpl.is_free).length, [templates]);

    if (!snap || !form) {
        return <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-text-muted">{t('goalOverlay.loading')}</div>;
    }

    const percent = snap.config.goal > 0 ? Math.min(100, Math.floor((snap.current / snap.config.goal) * 100)) : 0;
    const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600';

    return (
        <div className="rounded-2xl border border-primary-600/40 bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-primary-600">
                    <Icon className="h-5 w-5" />
                    {t(labelKey)}
                </h3>
                <span className="text-xs text-text-muted">
                    {t('goalOverlay.progress', { current: snap.current.toLocaleString('id-ID'), goal: snap.config.goal.toLocaleString('id-ID'), percent })}
                    {' · '}
                    {snap.obsConnected ? t('goalOverlay.obsConnected', { count: snap.obsConnected }) : t('goalOverlay.obsNotConnected')}
                </span>
            </div>

            {/* Progress only moves with a live TikTok connection */}
            {!liveConnected && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-sm">
                    <span className="text-text">{t('goalOverlay.notLive')}</span>
                    <button type="button" onClick={() => onNavigate?.('connection')} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold hover:bg-surface-alt">
                        {t('goalOverlay.goConnect')}
                    </button>
                </div>
            )}

            {/* Settings row */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm font-medium">
                    {t('goalOverlay.goal')}
                    <input type="number" min="1" className={`mt-1.5 ${inputClass}`} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} onBlur={() => saveNumber('goal')} />
                </label>
                <label className="text-sm font-medium">
                    {t('goalOverlay.title')}
                    <input type="text" maxLength={60} className={`mt-1.5 ${inputClass}`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} onBlur={() => form.title !== snap.config.title && save({ title: form.title })} />
                </label>
                <label className="text-sm font-medium">
                    {t('goalOverlay.whenReached')}
                    <select className={`mt-1.5 ${inputClass}`} value={form.whenReached} onChange={(e) => save({ whenReached: e.target.value })}>
                        {['keep', 'double', 'add', 'reset'].map((key) => (
                            <option key={key} value={key}>{t(`goalOverlay.when.${key}`)}</option>
                        ))}
                    </select>
                    {form.whenReached === 'add' && (
                        <input type="number" min="1" className={`mt-2 ${inputClass}`} value={form.addAmount} placeholder={t('goalOverlay.addAmount')} onChange={(e) => setForm({ ...form, addAmount: e.target.value })} onBlur={() => saveNumber('addAmount')} />
                    )}
                </label>
                <label className="text-sm font-medium">
                    {t('goalOverlay.actionOnReach')}
                    <select className={`mt-1.5 ${inputClass}`} value={form.actionId} onChange={(e) => save({ actionId: e.target.value || null })} disabled={!hasAksi}>
                        <option value="">{t('goalOverlay.noAction')}</option>
                        {actions.map((action) => (
                            <option key={action.id} value={action.id}>{action.name}</option>
                        ))}
                    </select>
                    {!hasAksi && <span className="mt-1 block text-xs font-normal text-text-muted">{t('goalOverlay.actionNeedsPlan')}</span>}
                </label>
            </div>

            {/* URL row — not shown at all for an unpaid Pro style */}
            <div className="mt-4 flex flex-col gap-2 lg:flex-row">
                {urlHidden ? (
                    <div className="flex flex-1 items-center gap-2 rounded-lg border border-dashed border-primary-600/40 bg-bg px-3 py-2 text-sm text-text-muted">
                        <LockClosedIcon className="h-4 w-4 shrink-0 text-primary-600" />
                        {snap.activeLocked ? t('goalOverlay.activeLocked') : t('goalOverlay.urlLocked')}
                    </div>
                ) : (
                    <input
                        readOnly
                        value={snap.url || t('goalOverlay.serverInactive')}
                        onFocus={(e) => e.target.select()}
                        className="flex-1 truncate rounded-lg border border-dashed border-border bg-bg px-3 py-2 font-mono text-xs text-text-muted"
                    />
                )}
                <div className="flex flex-wrap gap-2">
                    {!urlHidden && (
                        <button type="button" onClick={copyUrl} disabled={!snap.url} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-40">
                            {copied ? <CheckIcon className="h-4 w-4 text-green-600" /> : <LinkIcon className="h-4 w-4" />}
                            {t('goalOverlay.copyUrl')}
                        </button>
                    )}
                    <button type="button" onClick={test} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt">
                        <PlayIcon className="h-4 w-4" />
                        {t('goalOverlay.test')}
                    </button>
                    <button type="button" onClick={resetProgress} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt">
                        <ArrowPathIcon className="h-4 w-4" />
                        {t('goalOverlay.reset')}
                    </button>
                </div>
            </div>
            {!urlHidden && !isActiveStyle && (
                <p className="mt-1.5 text-xs text-text-muted">{t('goalOverlay.urlShowsActive')}</p>
            )}

            {/* Style picker with live preview */}
            <div className="mt-4 rounded-xl border border-border bg-[#0f0f12]">
                <div className="flex items-center gap-3 p-3">
                    <button type="button" onClick={() => setViewIndex((i) => (i - 1 + templates.length) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label={t('goalOverlay.prevStyle')}>
                        <ChevronLeftIcon className="h-5 w-5" />
                    </button>
                    <div className="relative h-48 flex-1 overflow-hidden rounded-lg">
                        {previewUrl ? (
                            <iframe key={previewUrl} src={previewUrl} title={viewed?.name} className="h-full w-full border-0" />
                        ) : (
                            <div className="flex h-full items-center justify-center text-sm text-text-muted">{t('goalOverlay.serverInactive')}</div>
                        )}
                    </div>
                    <button type="button" onClick={() => setViewIndex((i) => (i + 1) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label={t('goalOverlay.nextStyle')}>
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
                            <button type="button" onClick={useStyle} className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-700">
                                {t('goalOverlay.useStyle')}
                            </button>
                        )
                    )}
                </div>
            </div>

            {!snap.hasPro && freeCount < templates.length && (
                <p className="mt-3 text-xs text-text-muted">{t('goalOverlay.proHint', { free: freeCount, total: templates.length })}</p>
            )}
        </div>
    );
}

export default function GoalOverlayPanel({ user, onNavigate }) {
    const { t } = useLanguage();

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">{t('goalOverlay.heading')}</h2>
                <p className="mt-1 text-sm text-text-muted">{t('goalOverlay.description')}</p>
            </div>
            {GOAL_CARDS.map((card) => (
                <GoalCard key={card.type} {...card} user={user} onNavigate={onNavigate} />
            ))}
        </div>
    );
}
