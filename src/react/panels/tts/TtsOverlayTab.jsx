import { useEffect, useState } from 'react';
import { LinkIcon, CheckIcon, PlayIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import ToggleSwitch from '../../components/ToggleSwitch.jsx';

// Overlay TTS: an OBS Browser Source that plays Baca Komentar audio inside
// OBS (so it lands in the stream mix), with an optional on-screen caption.
export default function TtsOverlayTab() {
    const { t } = useLanguage();
    const toast = useToast();
    const [settings, setSettings] = useState(null);
    const [info, setInfo] = useState({ url: null, connected: 0 });
    const [copied, setCopied] = useState(false);
    const [testing, setTesting] = useState(false);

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

    if (!settings) return null;

    const viaOverlay = settings.playThroughOverlay !== false;

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('tts.overlay.heading')}</h3>
                <p className="mt-1 text-sm text-text-muted">{t('tts.overlay.description')}</p>

                <div className="mt-4 flex flex-col gap-2 lg:flex-row">
                    <input readOnly value={info.url || t('tts.overlay.serverInactive')} onFocus={(e) => e.target.select()} className="flex-1 truncate rounded-lg border border-dashed border-border bg-bg px-3 py-2 font-mono text-xs text-text-muted" />
                    <div className="flex gap-2">
                        <button type="button" onClick={copy} disabled={!info.url} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-40">
                            {copied ? <CheckIcon className="h-4 w-4 text-green-600" /> : <LinkIcon className="h-4 w-4" />}
                            {t('tts.overlay.copy')}
                        </button>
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
