import { useEffect, useState } from 'react';
import { LinkIcon, CheckIcon, PlayIcon, ChevronLeftIcon, ChevronRightIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import ToggleSwitch from '../../components/ToggleSwitch.jsx';

// Overlay TTS: an OBS Browser Source that plays Baca Komentar audio inside
// OBS (so it lands in the stream mix), with an optional on-screen caption.
export default function TtsOverlayTab({ onNavigate }) {
    const { t } = useLanguage();
    const toast = useToast();
    const [settings, setSettings] = useState(null);
    const [info, setInfo] = useState({ url: null, connected: 0 });
    const [copied, setCopied] = useState(false);
    const [testing, setTesting] = useState(false);
    const [viewIndex, setViewIndex] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);

    useEffect(() => {
        window.api.tts.getSettings().then(setSettings);
        const load = () => window.api.ttsOverlay.info().then(setInfo);
        load();
        const timer = setInterval(load, 2000);
        return () => clearInterval(timer);
    }, []);

    async function toggle(field) {
        try {
            const next = await window.api.tts.updateSettings({ [field]: !(settings[field] !== false) });
            setSettings(next);
            toast.success(t('tts.overlay.saved'));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
        }
    }

    async function copy() {
        if (!info.url) return;
        await navigator.clipboard.writeText(info.url);
        setCopied(true);
        toast.success(t('tts.overlay.copied'));
        setTimeout(() => setCopied(false), 1500);
    }

    async function test() {
        setTesting(true);
        try {
            await window.api.ttsOverlay.test();
            toast.success(t('tts.overlay.testSent'));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('tts.overlay.testFailed'));
        } finally {
            setTesting(false);
        }
    }

    const templates = info.templates || [];
    const index = viewIndex ?? Math.max(0, templates.findIndex((tpl) => tpl.key === info.activeStyle));
    const viewed = templates[index] || null;
    const viewedLocked = viewed ? !viewed.unlocked : false;
    const isActiveStyle = viewed && viewed.key === info.activeStyle;
    const urlHidden = viewedLocked || Boolean(info.activeLocked);

    useEffect(() => {
        if (!viewed) return;
        window.api.ttsOverlay.previewUrl(viewed.key).then(setPreviewUrl);
    }, [viewed?.key]); // eslint-disable-line react-hooks/exhaustive-deps

    async function useStyle() {
        try {
            await window.api.ttsOverlay.setStyle(viewed.key);
            setInfo(await window.api.ttsOverlay.info());
            toast.success(t('tts.overlay.styleApplied', { name: viewed.name }));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
        }
    }

    if (!settings) return null;

    const viaOverlay = settings.playThroughOverlay !== false;

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('tts.overlay.heading')}</h3>
                <p className="mt-1 text-sm text-text-muted">{t('tts.overlay.description')}</p>

                <div className="mt-4 flex flex-col gap-2 lg:flex-row">
                    {urlHidden ? (
                        <div className="flex flex-1 items-center gap-2 rounded-lg border border-dashed border-primary-600/40 bg-bg px-3 py-2 text-sm text-text-muted">
                            <LockClosedIcon className="h-4 w-4 shrink-0 text-primary-600" />
                            {info.activeLocked ? t('tts.overlay.activeLocked') : t('tts.overlay.urlLocked')}
                        </div>
                    ) : (
                        <input readOnly value={info.url || t('tts.overlay.serverInactive')} onFocus={(e) => e.target.select()} className="flex-1 truncate rounded-lg border border-dashed border-border bg-bg px-3 py-2 font-mono text-xs text-text-muted" />
                    )}
                    <div className="flex gap-2">
                        {!urlHidden && (
                            <button type="button" onClick={copy} disabled={!info.url} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-40">
                                {copied ? <CheckIcon className="h-4 w-4 text-green-600" /> : <LinkIcon className="h-4 w-4" />}
                                {t('tts.overlay.copy')}
                            </button>
                        )}
                        <button type="button" onClick={test} disabled={testing || !info.connected} title={!info.connected ? t('tts.overlay.openFirst') : undefined} className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-40">
                            <PlayIcon className="h-4 w-4" />
                            {t('tts.overlay.test')}
                        </button>
                    </div>
                </div>

                <p className={`mt-2 text-xs ${info.connected ? 'text-green-600' : 'text-text-muted'}`}>
                    {info.connected ? t('tts.overlay.connected', { n: info.connected }) : t('tts.overlay.notConnected')}
                </p>

                <div className="mt-4 space-y-3 border-t border-border pt-4">
                    <label className="flex items-start gap-3 text-sm">
                        <ToggleSwitch checked={viaOverlay} onChange={() => toggle('playThroughOverlay')} />
                        <span>
                            <span className="font-medium">{t('tts.overlay.playThrough')}</span>
                            <span className="block text-xs text-text-muted">{t('tts.overlay.playThroughHint')}</span>
                        </span>
                    </label>
                    <label className="flex items-start gap-3 text-sm">
                        <ToggleSwitch checked={settings.overlayShowCaption !== false} onChange={() => toggle('overlayShowCaption')} />
                        <span>
                            <span className="font-medium">{t('tts.overlay.showCaption')}</span>
                            <span className="block text-xs text-text-muted">{t('tts.overlay.showCaptionHint')}</span>
                        </span>
                    </label>
                </div>
            </div>

            {/* Caption theme picker */}
            {templates.length > 0 && (
                <div className="rounded-2xl border border-border bg-surface p-5">
                    <h3 className="text-sm font-semibold">{t('tts.overlay.themeTitle')}</h3>
                    <p className="mt-1 text-xs text-text-muted">{t('tts.overlay.themeHint')}</p>
                    <div className="mt-3 rounded-xl border border-border bg-[#0f0f12]">
                        <div className="flex items-center gap-3 p-3">
                            <button type="button" onClick={() => setViewIndex((index - 1 + templates.length) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label="prev">
                                <ChevronLeftIcon className="h-5 w-5" />
                            </button>
                            <div className="relative h-56 flex-1 overflow-hidden rounded-lg">
                                {previewUrl ? <iframe key={previewUrl} src={previewUrl} title={viewed?.name} className="h-full w-full border-0" /> : <div className="flex h-full items-center justify-center text-sm text-text-muted">{t('tts.overlay.serverInactive')}</div>}
                            </div>
                            <button type="button" onClick={() => setViewIndex((index + 1) % templates.length)} className="shrink-0 rounded-lg border border-border p-2 text-text-muted hover:bg-surface-alt hover:text-text" aria-label="next">
                                <ChevronRightIcon className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="flex flex-col items-center gap-2 border-t border-border p-3 sm:flex-row sm:justify-between">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-semibold text-white">{t('goalOverlay.styleCounter', { n: index + 1, total: templates.length })}</span>
                                <span className="text-white/80">{viewed?.name}</span>
                                {viewed?.is_free ? (
                                    <span className="rounded-full bg-green-600/20 px-2 py-0.5 text-[11px] font-semibold text-green-400">{t('goalOverlay.free')}</span>
                                ) : viewedLocked ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-600/25 px-2 py-0.5 text-[11px] font-semibold text-primary-300"><LockClosedIcon className="h-3 w-3" />{t('goalOverlay.proLocked')}</span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300"><CheckIcon className="h-3 w-3" />PRO</span>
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
                                        {t('tts.overlay.useTheme')}
                                    </button>
                                )
                            )}
                        </div>
                    </div>
                </div>
            )}

            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('tts.overlay.howTitle')}</h3>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-text-muted">
                    <li>{t('tts.overlay.step1')}</li>
                    <li>{t('tts.overlay.step2')}</li>
                    <li>{t('tts.overlay.step3')}</li>
                    <li>{t('tts.overlay.step4')}</li>
                </ol>
                <p className="mt-3 text-xs text-text-muted">{t('tts.overlay.voiceNote')}</p>
            </div>
        </div>
    );
}
