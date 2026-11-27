import { useCallback, useEffect, useState } from 'react';
import { ArrowPathIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../lib/ipc.js';

const STATUS_FILTERS = ['', 'paid', 'pending', 'failed', 'expired', 'cancelled'];

const STATUS_CLASS = {
    paid: 'bg-green-600/15 text-green-600',
    pending: 'bg-yellow-500/15 text-yellow-600',
    failed: 'bg-primary-600/15 text-primary-600',
    expired: 'bg-surface-alt text-text-muted',
    cancelled: 'bg-surface-alt text-text-muted',
};

function formatRupiah(amount) {
    return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

function formatDate(iso, lang, withTime = false) {
    if (!iso) return '-';
    return new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
}

export default function TransactionsPanel({ onNavigate }) {
    const { t, lang } = useLanguage();
    const toast = useToast();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setData(await window.api.billing.get({ status, page }));
        } catch (err) {
            setError(ipcErrorMessage(err) || t('transactions.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [status, page, t]);

    useEffect(() => {
        load();
    }, [load]);

    function changeStatus(next) {
        setStatus(next);
        setPage(1);
    }

    async function resumePayment(url) {
        try {
            await window.api.payments.open(url);
        } catch (err) {
            toast.error(ipcErrorMessage(err));
        }
    }

    const summary = data?.summary;
    const active = data?.active || [];
    const upcoming = data?.upcoming || [];
    const payments = data?.payments;

    return (
        <div className="max-w-5xl space-y-6">
            {/* Subscription time left */}
            <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold">{t('transactions.activeTitle')}</h2>
                    <button type="button" onClick={load} disabled={loading} title={t('transactions.refresh')} className="rounded-lg p-1.5 text-text-muted hover:bg-surface-alt hover:text-text disabled:opacity-50">
                        <ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>

                {active.length ? (
                    <ul className="mt-4 space-y-4">
                        {active.map((sub) => {
                            const percentLeft = Math.min(100, Math.max(0, (sub.days_left / sub.total_days) * 100));
                            const endingSoon = sub.days_left <= 3;

                            return (
                                <li key={sub.id}>
                                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                                        <span className="font-medium">{sub.package?.name}</span>
                                        <span className={endingSoon ? 'font-semibold text-primary-600' : 'text-text-muted'}>
                                            {t('transactions.daysLeft', { days: sub.days_left })} · {t('transactions.until', { date: formatDate(sub.ended_at, lang) })}
                                        </span>
                                    </div>
                                    <div className="mt-1.5 h-2 rounded-full bg-surface-alt" role="progressbar" aria-valuenow={sub.days_left} aria-valuemin={0} aria-valuemax={sub.total_days}>
                                        <div className={`h-2 rounded-full ${endingSoon ? 'bg-primary-600' : 'bg-green-600'}`} style={{ width: `${Math.max(2, percentLeft)}%` }} />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-text-muted">{data ? t('transactions.noActive') : t('transactions.loading')}</p>
                        {data && (
                            <button type="button" onClick={() => onNavigate('packages')} className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700">
                                {t('transactions.seePackages')}
                            </button>
                        )}
                    </div>
                )}

                {upcoming.length > 0 && (
                    <p className="mt-4 text-xs text-text-muted">
                        {upcoming.map((sub) => t('transactions.upcoming', { name: sub.package?.name, date: formatDate(sub.started_at, lang) })).join(' · ')}
                    </p>
                )}
            </div>

            {/* Totals */}
            {summary && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl border border-border bg-surface p-4">
                        <p className="text-xs text-text-muted">{t('transactions.totalPaid')}</p>
                        <p className="mt-1 text-xl font-semibold">{formatRupiah(summary.total_paid)}</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-surface p-4">
                        <p className="text-xs text-text-muted">{t('transactions.paidCount')}</p>
                        <p className="mt-1 text-xl font-semibold">{summary.paid_count}</p>
                    </div>
                    <div className="rounded-2xl border border-border bg-surface p-4">
                        <p className="text-xs text-text-muted">{t('transactions.customerSince')}</p>
                        <p className="mt-1 text-xl font-semibold">{summary.first_paid_at ? formatDate(summary.first_paid_at, lang) : '-'}</p>
                    </div>
                </div>
            )}

            {/* History */}
            <div className="rounded-2xl border border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                    <h2 className="font-semibold">{t('transactions.historyTitle')}</h2>
                    <div className="flex flex-wrap gap-1">
                        {STATUS_FILTERS.map((key) => (
                            <button
                                key={key || 'all'}
                                type="button"
                                onClick={() => changeStatus(key)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${status === key ? 'bg-primary-600 text-white' : 'border border-border text-text-muted hover:bg-surface-alt hover:text-text'}`}
                            >
                                {t(`transactions.filter.${key || 'all'}`)}
                            </button>
                        ))}
                    </div>
                </div>

                {error && <p className="p-4 text-sm text-primary-600">{error}</p>}

                {payments?.data?.length ? (
                    <ul className="divide-y divide-border">
                        {payments.data.map((payment) => (
                            <li key={payment.order_id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-medium">{t('transactions.packageLine', { name: payment.package?.name || '-' })}</span>
                                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASS[payment.status] || STATUS_CLASS.expired}`}>
                                            {t(`transactions.filter.${payment.status}`)}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-xs text-text-muted">
                                        {payment.order_id} · {formatDate(payment.created_at, lang, true)} · {payment.payment_method_label}
                                        {payment.paid_at ? ` · ${t('transactions.paidOn', { date: formatDate(payment.paid_at, lang, true) })}` : ''}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-3">
                                    <span className="text-sm font-semibold">{formatRupiah(payment.gross_amount)}</span>
                                    {payment.redirect_url && (
                                        <button
                                            type="button"
                                            onClick={() => resumePayment(payment.redirect_url)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-surface-alt"
                                        >
                                            <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                                            {t('transactions.resume')}
                                        </button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : (
                    !error && <p className="p-8 text-center text-sm text-text-muted">{data ? t('transactions.empty') : t('transactions.loading')}</p>
                )}

                {payments && payments.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-border p-3 text-sm">
                        <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-40">
                            {t('transactions.prev')}
                        </button>
                        <span className="text-xs text-text-muted">{t('transactions.pageInfo', { page: payments.current_page, total: payments.last_page })}</span>
                        <button type="button" disabled={page >= payments.last_page || loading} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-40">
                            {t('transactions.next')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
