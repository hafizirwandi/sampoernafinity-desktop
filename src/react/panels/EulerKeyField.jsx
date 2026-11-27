import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../lib/ipc.js';

// Euler Stream API key input + step-by-step manual. The key is stored
// encrypted in the main process; the renderer only receives a masked preview.
export default function EulerKeyField({ disabled }) {
    const { t } = useLanguage();
    const toast = useToast();
    const [info, setInfo] = useState({ hasKey: false, masked: '' });
    const [value, setValue] = useState('');
    const [editing, setEditing] = useState(false);
    const [reveal, setReveal] = useState(false);
    const [showGuide, setShowGuide] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });

    useEffect(() => {
        window.api.tiktok.getEulerKey().then((next) => {
            setInfo(next);
            if (!next.hasKey) {
                setEditing(true);
                setShowGuide(true);
            }
        });
    }, []);

    async function handleSave() {
        const trimmed = value.trim();
        if (!trimmed) {
            setMessage({ type: 'error', text: t('connection.eulerKeyRequired') });
            return;
        }

        setBusy(true);
        try {
            const next = await window.api.tiktok.setEulerKey(trimmed);
            setInfo(next);
            setValue('');
            setEditing(false);
            setReveal(false);
            setMessage({ type: 'success', text: t('connection.eulerKeySaved') });
            toast.success(t('toast.eulerKeySaved'));
        } catch (error) {
            setMessage({ type: 'error', text: ipcErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    }

    async function handleClear() {
        setBusy(true);
        try {
            const next = await window.api.tiktok.clearEulerKey();
            setInfo(next);
            setValue('');
            setEditing(true);
            setMessage({ type: 'success', text: t('connection.eulerKeyRemoved') });
            toast.success(t('toast.eulerKeyRemoved'));
        } catch (error) {
            setMessage({ type: 'error', text: ipcErrorMessage(error) });
        } finally {
            setBusy(false);
        }
    }

    const steps = [
        t('connection.eulerGuideStep1'),
        t('connection.eulerGuideStep2'),
        t('connection.eulerGuideStep3'),
        t('connection.eulerGuideStep4'),
        t('connection.eulerGuideStep5'),
    ];

    return (
        <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="euler-api-key" className="block text-sm font-medium">
                    {t('connection.eulerKeyLabel')}
                </label>
                {info.hasKey && !editing && (
                    <span className="rounded-full bg-green-600/15 px-2 py-0.5 text-[11px] font-semibold text-green-600">
                        {t('connection.eulerKeyActive')}
                    </span>
                )}
            </div>
            <p className="mb-1.5 text-xs text-text-muted">{t('connection.eulerKeyHint')}</p>

            {info.hasKey && !editing ? (
                <div className="flex items-center gap-2">
                    <div className="flex-1 truncate rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm text-text-muted">{info.masked}</div>
                    <button
                        type="button"
                        onClick={() => {
                            setEditing(true);
                            setMessage({ type: '', text: '' });
                        }}
                        disabled={disabled || busy}
                        className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-text hover:bg-surface-alt disabled:opacity-50"
                    >
                        {t('connection.eulerKeyChange')}
                    </button>
                    <button
                        type="button"
                        onClick={handleClear}
                        disabled={disabled || busy}
                        className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-primary-600 hover:bg-surface-alt disabled:opacity-50"
                    >
                        {t('connection.eulerKeyRemove')}
                    </button>
                </div>
            ) : (
                <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                        <input
                            type={reveal ? 'text' : 'password'}
                            id="euler-api-key"
                            placeholder={t('connection.eulerKeyPlaceholder')}
                            autoComplete="off"
                            spellCheck={false}
                            disabled={disabled || busy}
                            value={value}
                            onChange={(event) => setValue(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') handleSave();
                            }}
                            className="w-full rounded-lg border border-border bg-bg py-2 pl-3 pr-14 font-mono text-sm text-text placeholder:font-sans placeholder:text-text-muted focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600"
                        />
                        <button
                            type="button"
                            onClick={() => setReveal((r) => !r)}
                            className="absolute inset-y-0 right-2 my-auto h-fit text-xs text-text-muted hover:text-text"
                        >
                            {reveal ? t('connection.eulerKeyHide') : t('connection.eulerKeyShow')}
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={disabled || busy}
                        className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                    >
                        {t('connection.eulerKeySave')}
                    </button>
                    {info.hasKey && (
                        <button
                            type="button"
                            onClick={() => {
                                setEditing(false);
                                setValue('');
                                setMessage({ type: '', text: '' });
                            }}
                            disabled={busy}
                            className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-text hover:bg-surface-alt"
                        >
                            {t('connection.eulerKeyCancel')}
                        </button>
                    )}
                </div>
            )}

            {message.text && (
                <p className={`mt-1.5 text-xs ${message.type === 'error' ? 'text-primary-600' : 'text-green-600'}`}>{message.text}</p>
            )}

            <div className="mt-3 rounded-lg border border-border bg-bg/50">
                <button
                    type="button"
                    onClick={() => setShowGuide((s) => !s)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-text"
                >
                    <span>{t('connection.eulerGuideTitle')}</span>
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className={`h-4 w-4 shrink-0 transition-transform ${showGuide ? 'rotate-180' : ''}`}
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                </button>

                {showGuide && (
                    <div className="border-t border-border px-3 pb-3 pt-2 text-xs text-text-muted">
                        <p className="mb-2">{t('connection.eulerGuideIntro')}</p>
                        <ol className="list-decimal space-y-1.5 pl-4">
                            {steps.map((step, index) => (
                                <li key={index}>{step}</li>
                            ))}
                        </ol>
                        <p className="mt-2">{t('connection.eulerGuideNote')}</p>
                        <button
                            type="button"
                            onClick={() => window.api.tiktok.openEulerSite()}
                            className="mt-3 inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline"
                        >
                            {t('connection.eulerGuideOpenSite')}
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                            </svg>
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
