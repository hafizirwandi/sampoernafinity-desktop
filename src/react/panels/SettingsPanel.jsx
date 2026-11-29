import { useEffect, useState } from 'react';
import { ArrowPathIcon, ArrowDownTrayIcon, CheckCircleIcon, ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { useAppUpdate } from '../hooks/useAppUpdate.js';
import { ipcErrorMessage } from '../lib/ipc.js';

function formatTime(ms, lang) {
    if (!ms) return '-';
    return new Date(ms).toLocaleString(lang === 'en' ? 'en-GB' : 'id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function relative(ms, t) {
    if (!ms) return '';
    const minutes = Math.round((ms - Date.now()) / 60000);
    const abs = Math.abs(minutes);
    if (abs < 1) return t('settings.update.justNow');
    const unit = abs < 60 ? 'Minutes' : 'Hours';
    const n = abs < 60 ? abs : Math.round(abs / 60);
    return t(`settings.update.${minutes < 0 ? 'ago' : 'in'}${unit}`, { n });
}

// "Pembaruan Aplikasi": current vs newest version, a check-now button and a
// manual update button. State comes from the main-process updater, so the
// automatic 4-hourly check updates this card too.
function UpdateCard() {
    const { t, lang } = useLanguage();
    const toast = useToast();
    const { state, install, check } = useAppUpdate();
    const [checking, setChecking] = useState(false);
    const [, tick] = useState(0);

    // Keep "x minutes ago / in x hours" fresh.
    useEffect(() => {
        const id = setInterval(() => tick((n) => n + 1), 30000);
        return () => clearInterval(id);
    }, []);

    if (!state) return null;

    const newest = state.latestVersion || state.serverLatestVersion;
    const status = checking ? 'checking' : state.status;
    const dev = state.status === 'unsupported';

    async function checkNow() {
        setChecking(true);
        try {
            const next = await check();
            const latest = next?.latestVersion || next?.serverLatestVersion;
            if (next?.updateAvailable) toast.success(t('settings.update.foundToast', { version: latest }));
            else if (next?.status === 'error' && !dev) toast.error(t('settings.update.errorToast'));
            else toast.success(t('settings.update.upToDateToast'));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('settings.update.errorToast'));
        } finally {
            setChecking(false);
        }
    }

    async function updateNow() {
        const result = await install();
        if (result?.reason === 'live') toast.error(t('settings.update.liveBlocked'));
        else if (result?.reason === 'downloading') toast.success(t('settings.update.stillDownloading'));
        else if (result?.reason === 'download-page') toast.success(t('settings.update.openedDownload'));
    }

    let updateLabel = t('settings.update.updateNow');
    let updateDisabled = false;
    if (state.manualInstall) updateLabel = t('settings.update.downloadInstaller');
    else if (state.status === 'downloaded') updateLabel = t('settings.update.restartInstall');
    else if (state.status === 'downloading' || state.status === 'available') {
        updateLabel = t('settings.update.downloading', { n: state.progress || 0 });
        updateDisabled = true;
    } else if (dev || state.status === 'error') updateLabel = t('settings.update.downloadInstaller');
    if (state.status === 'downloaded' && state.liveActive && !state.required) updateDisabled = true;

    return (
        <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="font-semibold">{t('settings.update.title')}</h2>
                    <p className="mt-1 text-sm text-text-muted">{t('settings.update.description')}</p>
                </div>
                <button
                    type="button"
                    onClick={checkNow}
                    disabled={checking || status === 'checking'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-surface-alt disabled:opacity-60"
                >
                    <ArrowPathIcon className={`h-4 w-4 ${checking || status === 'checking' ? 'animate-spin' : ''}`} />
                    {checking || status === 'checking' ? t('settings.update.checking') : t('settings.update.checkNow')}
                </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-bg p-4">
                    <p className="text-xs text-text-muted">{t('settings.update.installed')}</p>
                    <p className="mt-1 font-mono text-2xl font-bold">v{state.currentVersion}</p>
                </div>
                <div className={`rounded-xl border p-4 ${state.updateAvailable ? 'border-primary-600/60 bg-primary-600/10' : 'border-border bg-bg'}`}>
                    <p className="text-xs text-text-muted">{t('settings.update.latest')}</p>
                    <p className="mt-1 flex items-center gap-2 font-mono text-2xl font-bold">
                        {newest ? `v${newest}` : '-'}
                        {newest && (state.updateAvailable ? (
                            <span className="rounded-full bg-primary-600 px-2 py-0.5 font-sans text-[11px] font-semibold text-white">{t('settings.update.newBadge')}</span>
                        ) : (
                            <span className="rounded-full bg-green-600/15 px-2 py-0.5 font-sans text-[11px] font-semibold text-green-600">{t('settings.update.sameBadge')}</span>
                        ))}
                    </p>
                </div>
            </div>

            {/* Status line */}
            <div className="mt-4 flex items-start gap-2 text-sm">
                {state.updateAvailable ? (
                    <ArrowDownTrayIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                ) : state.status === 'error' && !dev ? (
                    <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-yellow-500" />
                ) : newest ? (
                    <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                ) : (
                    <InformationCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
                )}
                <span className="text-text-muted">
                    {state.updateAvailable
                        ? state.status === 'downloaded'
                            ? t('settings.update.statusReady', { version: newest })
                            : state.manualInstall
                              ? t('settings.update.statusManualAvailable', { version: newest })
                              : dev
                              ? t('settings.update.statusDevAvailable', { version: newest })
                              : t('settings.update.statusAvailable', { version: newest })
                        : state.status === 'error' && !dev
                          ? t('settings.update.statusError', { error: state.error || '' })
                          : newest
                            ? t('settings.update.statusUpToDate')
                            : t('settings.update.statusUnknown')}
                </span>
            </div>

            {!state.manualInstall && (state.status === 'downloading' || state.status === 'available') && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-alt">
                    <div className="h-full rounded-full bg-primary-600 transition-all" style={{ width: `${state.progress || 0}%` }} />
                </div>
            )}

            {state.updateAvailable && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={updateNow}
                        disabled={updateDisabled}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <ArrowDownTrayIcon className="h-4 w-4" />
                        {updateLabel}
                    </button>
                    {state.status === 'downloaded' && state.liveActive && !state.required && (
                        <span className="text-xs text-text-muted">{t('settings.update.liveDeferred')}</span>
                    )}
                </div>
            )}

            <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-border pt-4 text-xs text-text-muted sm:grid-cols-2">
                <div>
                    <dt>{t('settings.update.lastChecked')}</dt>
                    <dd className="mt-0.5 font-medium text-text">
                        {formatTime(state.lastCheckedAt, lang)} <span className="font-normal text-text-muted">{relative(state.lastCheckedAt, t)}</span>
                    </dd>
                </div>
                <div>
                    <dt>{t('settings.update.nextCheck')}</dt>
                    <dd className="mt-0.5 font-medium text-text">
                        {formatTime(state.nextCheckAt, lang)} <span className="font-normal text-text-muted">{relative(state.nextCheckAt, t)}</span>
                    </dd>
                </div>
            </dl>
            {dev && <p className="mt-3 text-xs text-text-muted">{t('settings.update.devNote')}</p>}
        </div>
    );
}

export default function SettingsPanel() {
    const { t } = useLanguage();

    return (
        <div className="max-w-3xl space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">{t('settings.title')}</h2>
                <p className="mt-1 text-sm text-text-muted">{t('settings.description')}</p>
            </div>
            <UpdateCard />
        </div>
    );
}
