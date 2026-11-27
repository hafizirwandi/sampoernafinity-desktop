import { useEffect, useMemo, useState } from 'react';
import { PlusIcon, TrashIcon, PlayIcon, StopIcon, ArrowPathIcon, GiftIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import ToggleSwitch from '../../components/ToggleSwitch.jsx';

// Same fixed order as the overlay (colour follows the option's position).
const COLORS = ['#f43f5e', '#3b82f6', '#d97706', '#10b981', '#a855f7', '#0891b2'];
const MAX_OPTIONS = 6;

function GiftPicker({ gifts, value, onPick, onClose }) {
    const { t } = useLanguage();
    const [query, setQuery] = useState('');
    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = q ? gifts.filter((g) => g.name.toLowerCase().includes(q)) : [...gifts].sort((a, b) => (a.coin || 0) - (b.coin || 0));
        return list.slice(0, 30);
    }, [gifts, query]);

    return (
        <div className="mt-2 rounded-xl border border-border bg-surface p-3">
            <div className="flex gap-2">
                <input autoFocus className="w-full rounded-lg border border-border bg-bg px-3 py-1.5 text-sm" placeholder={t('voting.searchGift')} value={query} onChange={(e) => setQuery(e.target.value)} />
                <button type="button" onClick={onClose} className="rounded-lg border border-border px-2 text-text-muted hover:text-text">
                    <XMarkIcon className="h-4 w-4" />
                </button>
            </div>
            {gifts.length === 0 ? (
                <p className="mt-2 text-xs text-text-muted">{t('voting.noGifts')}</p>
            ) : (
                <div className="mt-2 grid max-h-56 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
                    {results.map((gift) => (
                        <button
                            key={gift.tiktokId}
                            type="button"
                            onClick={() => onPick(gift)}
                            className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-center ${String(value) === String(gift.tiktokId) ? 'border-primary-600 bg-primary-600/10' : 'border-border hover:bg-surface-alt'}`}
                        >
                            <img src={gift.imageSrc || gift.imageUrl} alt="" className="h-8 w-8 object-contain" loading="lazy" />
                            <span className="w-full truncate text-[11px]">{gift.name.trim()}</span>
                            <span className="text-[10px] text-text-muted">{gift.coin || 0}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function VotingSettings({ snap, onSnap, save }) {
    const { t } = useLanguage();
    const toast = useToast();
    const config = snap.config;
    const [draft, setDraft] = useState(config.options);
    const [title, setTitle] = useState(config.title);
    const [duration, setDuration] = useState(String(config.voteDurationSeconds ?? 0));
    const [pickerFor, setPickerFor] = useState(null);
    const [gifts, setGifts] = useState([]);
    const [, tick] = useState(0);
    const vote = snap.vote || { status: 'idle', options: [], total: 0 };
    const running = vote.status === 'running';

    // Re-sync the editor when the saved config changes (after a save).
    const savedKey = JSON.stringify(config.options);
    useEffect(() => setDraft(config.options), [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (config.mode === 'gift' && !gifts.length) {
            window.api.gifts.list().then((data) => setGifts((data?.gifts || []).filter((g) => g.type !== 'sticker')));
        }
    }, [config.mode, gifts.length]);

    useEffect(() => {
        if (!running || !vote.endsAt) return undefined;
        const id = setInterval(() => tick((n) => n + 1), 1000);
        return () => clearInterval(id);
    }, [running, vote.endsAt]);

    const dirty = JSON.stringify(draft) !== savedKey;

    function setOption(index, patch) {
        setDraft((prev) => prev.map((option, i) => (i === index ? { ...option, ...patch } : option)));
    }

    function addOption() {
        if (draft.length >= MAX_OPTIONS) return;
        const n = draft.length + 1;
        setDraft((prev) => [...prev, { id: `opt${Date.now().toString(36)}`, label: `${t('voting.optionDefault')} ${String.fromCharCode(64 + n)}`, keyword: String(n), giftId: null, giftName: null, giftImage: null }]);
    }

    function removeOption(index) {
        if (draft.length <= 2) return;
        setDraft((prev) => prev.filter((_, i) => i !== index));
    }

    async function control(action) {
        try {
            onSnap(await window.api.widgets.voting(action));
            toast.success(t(`voting.done.${action}`));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('toast.saveFailed'));
        }
    }

    const pct = (option) => (vote.total > 0 ? Math.round((option.votes / vote.total) * 100) : 0);
    const timeLeft = vote.endsAt ? Math.max(0, Math.ceil((vote.endsAt - Date.now()) / 1000)) : null;
    const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600';

    return (
        <div className="mt-4 space-y-4">
            {/* Round controls + live results */}
            <div className="rounded-xl border border-border bg-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${running ? 'bg-primary-600 text-white' : 'bg-surface-alt text-text-muted'}`}>{t(`voting.status.${vote.status}`)}</span>
                        {timeLeft !== null && running && <span className="font-mono text-sm tabular-nums text-text-muted">{t('voting.timeLeft', { s: timeLeft })}</span>}
                        <span className="text-xs text-text-muted">{t('voting.totalVotes', { n: vote.total.toLocaleString('id-ID') })}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {running ? (
                            <button type="button" onClick={() => control('stop')} className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">
                                <StopIcon className="h-4 w-4" />
                                {t('voting.stop')}
                            </button>
                        ) : (
                            <button type="button" onClick={() => control('start')} disabled={dirty} title={dirty ? t('voting.saveFirst') : undefined} className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
                                <PlayIcon className="h-4 w-4" />
                                {vote.status === 'ended' ? t('voting.restart') : t('voting.start')}
                            </button>
                        )}
                        <button type="button" onClick={() => control('reset')} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-surface-alt">
                            <ArrowPathIcon className="h-4 w-4" />
                            {t('voting.reset')}
                        </button>
                    </div>
                </div>
                {vote.options.length > 0 && (
                    <ul className="mt-3 space-y-2">
                        {vote.options.map((option, i) => (
                            <li key={option.id}>
                                <div className="flex justify-between text-sm">
                                    <span className="font-medium">
                                        {option.label}
                                        {vote.status === 'ended' && vote.winnerIds?.includes(option.id) ? ' 👑' : ''}
                                    </span>
                                    <span className="tabular-nums text-text-muted">
                                        {option.votes.toLocaleString('id-ID')} · {pct(option)}%
                                    </span>
                                </div>
                                <div className="mt-1 h-2 rounded-full bg-surface-alt">
                                    <div className="h-2 rounded-full transition-all" style={{ width: `${pct(option)}%`, background: COLORS[i % 6] }} />
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Settings */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium sm:col-span-2">
                    {t('voting.question')}
                    <input className={`mt-1.5 ${inputClass}`} maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== config.title && save({ title })} />
                </label>
                <div className="text-sm font-medium">
                    {t('voting.mode')}
                    <div className="mt-1.5 inline-flex w-full overflow-hidden rounded-lg border border-border">
                        {['comment', 'gift'].map((mode) => (
                            <button key={mode} type="button" disabled={running} onClick={() => mode !== config.mode && save({ mode })} className={`flex-1 px-3 py-2 text-sm font-semibold disabled:opacity-60 ${config.mode === mode ? 'bg-primary-600 text-white' : 'text-text-muted hover:bg-surface-alt'}`}>
                                {t(`voting.modes.${mode}`)}
                            </button>
                        ))}
                    </div>
                </div>
                <label className="text-sm font-medium">
                    {t('voting.duration')}
                    <input type="number" min="0" max="3600" className={`mt-1.5 ${inputClass}`} value={duration} onChange={(e) => setDuration(e.target.value)} onBlur={() => Number(duration) !== config.voteDurationSeconds && save({ voteDurationSeconds: Number(duration) || 0 })} />
                    <span className="mt-1 block text-xs font-normal text-text-muted">{t('voting.durationHint')}</span>
                </label>
                {config.mode === 'comment' ? (
                    <div className="text-sm font-medium">
                        {t('voting.oneVote')}
                        <div className="mt-2.5 flex items-center gap-2">
                            <ToggleSwitch checked={config.oneVotePerViewer} onChange={() => save({ oneVotePerViewer: !config.oneVotePerViewer })} />
                            <span className="text-xs font-normal text-text-muted">{t('voting.oneVoteHint')}</span>
                        </div>
                    </div>
                ) : (
                    <label className="text-sm font-medium">
                        {t('voting.countBy')}
                        <select className={`mt-1.5 ${inputClass}`} value={config.countBy} onChange={(e) => save({ countBy: e.target.value })}>
                            <option value="gifts">{t('voting.countByGifts')}</option>
                            <option value="diamonds">{t('voting.countByDiamonds')}</option>
                        </select>
                    </label>
                )}
            </div>

            {/* Options editor */}
            <div className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">{config.mode === 'gift' ? t('voting.optionsGift') : t('voting.optionsComment')}</h4>
                    <span className="text-xs text-text-muted">{t('voting.optionsCount', { n: draft.length, max: MAX_OPTIONS })}</span>
                </div>
                <ul className="mt-3 space-y-3">
                    {draft.map((option, i) => (
                        <li key={option.id}>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="h-4 w-4 shrink-0 rounded" style={{ background: COLORS[i % 6] }} />
                                <input className={`${inputClass} min-w-[140px] flex-1`} maxLength={40} placeholder={t('voting.labelPlaceholder')} value={option.label} onChange={(e) => setOption(i, { label: e.target.value })} />
                                {config.mode === 'comment' ? (
                                    <input className={`${inputClass} w-32`} maxLength={20} placeholder={t('voting.keywordPlaceholder')} value={option.keyword} onChange={(e) => setOption(i, { keyword: e.target.value })} />
                                ) : (
                                    <button type="button" onClick={() => setPickerFor(pickerFor === i ? null : i)} className={`inline-flex min-w-[150px] items-center gap-2 rounded-lg border px-3 py-2 text-sm ${option.giftId ? 'border-border' : 'border-primary-600/60 text-primary-600'}`}>
                                        {option.giftImage ? <img src={option.giftImage} alt="" className="h-5 w-5 object-contain" /> : <GiftIcon className="h-4 w-4" />}
                                        <span className="truncate">{option.giftName || t('voting.pickGift')}</span>
                                    </button>
                                )}
                                <button type="button" onClick={() => removeOption(i)} disabled={draft.length <= 2} className="rounded-lg border border-border p-2 text-text-muted hover:text-primary-600 disabled:opacity-30" aria-label={t('voting.remove')}>
                                    <TrashIcon className="h-4 w-4" />
                                </button>
                            </div>
                            {config.mode === 'gift' && pickerFor === i && (
                                <GiftPicker
                                    gifts={gifts}
                                    value={option.giftId}
                                    onClose={() => setPickerFor(null)}
                                    onPick={(gift) => {
                                        setOption(i, { giftId: String(gift.tiktokId), giftName: gift.name.trim(), giftImage: gift.imageUrl || null });
                                        setPickerFor(null);
                                    }}
                                />
                            )}
                        </li>
                    ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={addOption} disabled={draft.length >= MAX_OPTIONS} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-surface-alt disabled:opacity-40">
                        <PlusIcon className="h-4 w-4" />
                        {t('voting.addOption')}
                    </button>
                    <div className="flex gap-2">
                        {dirty && (
                            <button type="button" onClick={() => setDraft(config.options)} className="rounded-lg px-3 py-2 text-sm text-text-muted hover:text-text">
                                {t('voting.discard')}
                            </button>
                        )}
                        <button type="button" disabled={!dirty} onClick={() => save({ options: draft }, t('voting.optionsSaved'))} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-40">
                            {t('voting.saveOptions')}
                        </button>
                    </div>
                </div>
                <p className="mt-2 text-xs text-text-muted">{config.mode === 'gift' ? t('voting.giftHint') : t('voting.commentHint')}</p>
            </div>
        </div>
    );
}
