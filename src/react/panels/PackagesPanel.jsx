import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckIcon, ArrowPathIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../lib/ipc.js';

// Remembers an unfinished checkout so leaving the page (or restarting the
// app) doesn't lose track of a payment the user is still completing.
const PENDING_KEY = 'sf.pendingPayment';
const POLL_MS = 5000;

function readPending() {
    try {
        return JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    } catch {
        return null;
    }
}

function writePending(payment) {
    try {
        if (payment) localStorage.setItem(PENDING_KEY, JSON.stringify(payment));
        else localStorage.removeItem(PENDING_KEY);
    } catch {
        // Storage unavailable — polling still works for this session.
    }
}

function formatRupiah(amount) {
    return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

function formatDate(iso, locale) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : 'id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function PackagesPanel({ auth }) {
    const { t, lang: language } = useLanguage();
    const toast = useToast();
    const [packages, setPackages] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [buyingId, setBuyingId] = useState(null);
    const [pending, setPending] = useState(readPending);
    const [checking, setChecking] = useState(false);
    const applyEntitlementsRef = useRef(auth.applyEntitlements);
    applyEntitlementsRef.current = auth.applyEntitlements;

    const subscriptions = auth.user?.subscriptions || [];

    const loadPackages = useCallback(async () => {
        setLoadError('');
        try {
            const data = await window.api.packages.list();
            setPackages(data.packages || []);
            applyEntitlementsRef.current(data.entitlements);
        } catch (error) {
            setLoadError(ipcErrorMessage(error) || t('packages.loadFailed'));
            setPackages([]);
        }
    }, [t]);

    useEffect(() => {
        loadPackages();
    }, [loadPackages]);

    const checkStatus = useCallback(
        async ({ manual = false } = {}) => {
            const current = readPending();
            if (!current) return;

            if (manual) setChecking(true);
            try {
                const data = await window.api.payments.status(current.order_id);
                const status = data.payment?.status;

                if (status === 'paid') {
                    writePending(null);
                    setPending(null);
                    applyEntitlementsRef.current(data.entitlements);
                    toast.success(t('packages.paidToast', { name: data.payment.package?.name || '' }));
                } else if (status && status !== 'pending') {
                    writePending(null);
                    setPending(null);
                    toast.error(t('packages.failedToast', { status: data.payment.status_label || status }));
                } else if (manual) {
                    toast.success(t('packages.stillPending'));
                }
            } catch (error) {
                if (manual) toast.error(ipcErrorMessage(error) || t('packages.checkFailed'));
            } finally {
                if (manual) setChecking(false);
            }
        },
        [t, toast],
    );

    // Poll while a checkout is open; Midtrans can't reach a local webhook,
    // so this is what activates the package in development.
    useEffect(() => {
        if (!pending) return undefined;
        checkStatus();
        const timer = setInterval(() => checkStatus(), POLL_MS);
        return () => clearInterval(timer);
    }, [pending, checkStatus]);

    async function handleBuy(pkg) {
        setBuyingId(pkg.id);
        try {
            const payment = await window.api.payments.create(pkg.id);
            const next = { order_id: payment.order_id, redirect_url: payment.redirect_url, package_name: pkg.name, gross_amount: payment.gross_amount };
            writePending(next);
            setPending(next);
            toast.success(t('packages.checkoutOpened'));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('packages.checkoutFailed'));
        } finally {
            setBuyingId(null);
        }
    }

    function handleCancelPending() {
        writePending(null);
        setPending(null);
    }

    const activeByPackage = new Map(subscriptions.map((s) => [s.package?.id, s]));

    return (
        <div className="max-w-5xl space-y-6">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="font-semibold">{t('packages.currentTitle')}</h2>
                {subscriptions.length ? (
                    <ul className="mt-3 space-y-2">
                        {subscriptions.map((sub) => (
                            <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-sm">
                                <span className="font-medium">{sub.package?.name}</span>
                                <span className="text-text-muted">{t('packages.activeUntil', { date: formatDate(sub.ended_at, language) })}</span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2 text-sm text-text-muted">{t('packages.noSubscription')}</p>
                )}
            </div>

            {pending && (
                <div className="rounded-2xl border border-primary-600/40 bg-primary-600/10 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <p className="font-semibold">{t('packages.pendingTitle', { name: pending.package_name || '' })}</p>
                            <p className="mt-1 text-sm text-text-muted">{t('packages.pendingHint')}</p>
                            <p className="mt-1 text-xs text-text-muted">
                                {t('packages.orderId')}: {pending.order_id} · {formatRupiah(pending.gross_amount)}
                            </p>
                        </div>
                        <ArrowPathIcon className="h-5 w-5 shrink-0 animate-spin text-primary-600" />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                        {pending.redirect_url && (
                            <button
                                type="button"
                                onClick={() => window.api.payments.open(pending.redirect_url).catch((e) => toast.error(ipcErrorMessage(e)))}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700"
                            >
                                <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                                {t('packages.reopenCheckout')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => checkStatus({ manual: true })}
                            disabled={checking}
                            className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-50"
                        >
                            {checking ? t('packages.checking') : t('packages.checkStatus')}
                        </button>
                        <button type="button" onClick={handleCancelPending} className="rounded-lg px-3 py-2 text-sm font-medium text-text-muted hover:text-text">
                            {t('packages.dismissPending')}
                        </button>
                    </div>
                </div>
            )}

            {loadError && <p className="rounded-lg border border-primary-600/40 bg-primary-600/10 px-3 py-2 text-sm text-primary-600">{loadError}</p>}

            {packages === null ? (
                <p className="text-sm text-text-muted">{t('packages.loading')}</p>
            ) : packages.length === 0 && !loadError ? (
                <p className="text-sm text-text-muted">{t('packages.empty')}</p>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {packages.map((pkg) => {
                        const active = activeByPackage.get(pkg.id);

                        return (
                            <div key={pkg.id} className={`flex flex-col rounded-2xl border bg-surface p-5 ${active ? 'border-green-600' : 'border-border'}`}>
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="text-lg font-semibold">{pkg.name}</h3>
                                    {active && <span className="rounded-full bg-green-600/15 px-2 py-0.5 text-[11px] font-semibold text-green-600">{t('packages.activeBadge')}</span>}
                                </div>
                                <p className="mt-1">
                                    <span className="text-2xl font-bold">{formatRupiah(pkg.price)}</span>
                                    <span className="text-sm text-text-muted"> / {pkg.duration_label}</span>
                                </p>
                                {pkg.description && <p className="mt-2 text-sm text-text-muted">{pkg.description}</p>}

                                <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                                    {pkg.features.map((feature) => (
                                        <li key={feature.key} className="flex items-start gap-2">
                                            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                                            <span>{feature.name}</span>
                                        </li>
                                    ))}
                                </ul>

                                <button
                                    type="button"
                                    onClick={() => handleBuy(pkg)}
                                    disabled={buyingId !== null || Boolean(pending)}
                                    className="mt-5 w-full rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                                >
                                    {buyingId === pkg.id ? t('packages.opening') : active ? t('packages.extend') : t('packages.subscribe')}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            <p className="text-xs text-text-muted">{t('packages.footer')}</p>
        </div>
    );
}
