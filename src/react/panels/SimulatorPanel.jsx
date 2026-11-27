import { useEffect, useMemo, useState } from 'react';
import {
    BoltIcon,
    HeartIcon,
    UserPlusIcon,
    StarIcon,
    ArrowUturnRightIcon,
    ArrowRightEndOnRectangleIcon,
    ChatBubbleOvalLeftIcon,
    GiftIcon,
    ViewfinderCircleIcon,
    ArrowPathIcon,
    PaperAirplaneIcon,
} from '@heroicons/react/24/outline';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useToast } from '../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../lib/ipc.js';
import ToggleSwitch from '../components/ToggleSwitch.jsx';

const TABS = [
    { key: 'quick', Icon: BoltIcon },
    { key: 'likes', Icon: ViewfinderCircleIcon },
    { key: 'comment', Icon: ChatBubbleOvalLeftIcon },
    { key: 'gift', Icon: GiftIcon },
];

const QUICK = [
    { type: 'like', Icon: HeartIcon },
    { type: 'follow', Icon: UserPlusIcon },
    { type: 'subscribe', Icon: StarIcon },
    { type: 'share', Icon: ArrowUturnRightIcon },
    { type: 'join', Icon: ArrowRightEndOnRectangleIcon },
];

const RANDOM_NAMES = ['Rina Ayu', 'Budi Santoso', 'Sari', 'Andi_Gaming', 'Dewi Lestari', 'Joko', 'Maya', 'Tono', 'Lina', 'Agus'];
const SAMPLE_COMMENTS = ['Halo kak! 👋', 'Mantap live-nya 🔥', 'Request lagu dong', 'Gas terus! 💪', 'Salam dari Bandung'];

export default function SimulatorPanel() {
    const { t } = useLanguage();
    const toast = useToast();
    const [tab, setTab] = useState('quick');
    const [viewer, setViewer] = useState({ nickname: 'Penonton Simulasi', isFollower: true, isModerator: false, isSubscriber: false, isFriend: false });
    const [likeCount, setLikeCount] = useState('100');
    const [comment, setComment] = useState('');
    const [gifts, setGifts] = useState([]);
    const [giftQuery, setGiftQuery] = useState('');
    const [selectedGift, setSelectedGift] = useState(null);
    const [repeat, setRepeat] = useState('1');
    const [log, setLog] = useState([]);

    useEffect(() => {
        if (tab === 'gift' && !gifts.length) {
            window.api.gifts.list().then((data) => setGifts((data?.gifts || data || []).filter((g) => g.type !== 'sticker')));
        }
    }, [tab, gifts.length]);

    const giftResults = useMemo(() => {
        const q = giftQuery.trim().toLowerCase();
        const list = q ? gifts.filter((g) => g.name.toLowerCase().includes(q)) : [...gifts].sort((a, b) => (a.coin || 0) - (b.coin || 0));
        return list.slice(0, 30);
    }, [gifts, giftQuery]);

    async function emit(payload, label) {
        try {
            await window.api.simulator.emit({ ...payload, user: viewer });
            setLog((prev) => [{ id: Date.now() + Math.random(), at: new Date(), label, by: viewer.nickname }, ...prev].slice(0, 12));
            toast.success(t('simulator.sent', { label }));
        } catch (error) {
            toast.error(ipcErrorMessage(error) || t('simulator.failed'));
        }
    }

    function randomViewer() {
        const nickname = RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
        setViewer({ nickname, isFollower: Math.random() > 0.4, isModerator: Math.random() > 0.85, isSubscriber: Math.random() > 0.75, isFriend: Math.random() > 0.8 });
    }

    const tabButton = (key, Icon) => (
        <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${tab === key ? 'bg-bg text-text shadow' : 'text-text-muted hover:text-text'}`}
        >
            <Icon className="h-4 w-4" />
            {t(`simulator.tab.${key}`)}
        </button>
    );

    const actionButton = 'inline-flex items-center gap-2.5 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-zinc-900 shadow-sm transition hover:bg-zinc-100 active:scale-[.98]';
    const inputClass = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text focus:border-primary-600 focus:outline-none focus:ring-1 focus:ring-primary-600';

    return (
        <div className="max-w-4xl space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <BoltIcon className="h-5 w-5 text-orange-500" />
                    {t('simulator.title')}
                </h2>
                <p className="mt-1 text-sm text-text-muted">{t('simulator.description')}</p>
            </div>

            {/* Simulated viewer */}
            <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{t('simulator.viewerTitle')}</h3>
                    <button type="button" onClick={randomViewer} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface-alt">
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        {t('simulator.randomViewer')}
                    </button>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                    <label className="text-xs text-text-muted">
                        {t('simulator.viewerName')}
                        <input className={`mt-1 ${inputClass}`} value={viewer.nickname} maxLength={40} onChange={(e) => setViewer({ ...viewer, nickname: e.target.value })} />
                    </label>
                    <div className="flex flex-wrap gap-4">
                        {['isFollower', 'isSubscriber', 'isModerator', 'isFriend'].map((key) => (
                            <label key={key} className="flex items-center gap-2 text-sm">
                                <ToggleSwitch checked={viewer[key]} onChange={() => setViewer({ ...viewer, [key]: !viewer[key] })} />
                                {t(`simulator.role.${key}`)}
                            </label>
                        ))}
                    </div>
                </div>
            </div>

            {/* Event panel */}
            <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-alt p-1.5 sm:grid-cols-4">{TABS.map(({ key, Icon }) => tabButton(key, Icon))}</div>

                <div className="p-1 pt-4">
                    <div className="flex items-center gap-2">
                        <h3 className="font-semibold">{t(`simulator.tab.${tab}`)}</h3>
                        {tab === 'quick' && <span className="rounded-full bg-green-600/15 px-2.5 py-0.5 text-xs font-semibold text-green-500">{t('simulator.instant')}</span>}
                    </div>
                    <p className="mt-1 text-sm text-text-muted">{t(`simulator.hint.${tab}`)}</p>

                    {tab === 'quick' && (
                        <div className="mt-4 flex flex-wrap gap-3">
                            {QUICK.map(({ type, Icon }) => (
                                <button key={type} type="button" className={actionButton} onClick={() => emit({ type, count: 1 }, t(`simulator.event.${type}`))}>
                                    <Icon className="h-5 w-5" />
                                    {t(`simulator.send.${type}`)}
                                </button>
                            ))}
                        </div>
                    )}

                    {tab === 'likes' && (
                        <div className="mt-4 space-y-3">
                            <div className="flex flex-wrap gap-2">
                                {[10, 50, 100, 500, 1000].map((n) => (
                                    <button key={n} type="button" onClick={() => setLikeCount(String(n))} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${likeCount === String(n) ? 'border-primary-600 bg-primary-600/10 text-primary-600' : 'border-border hover:bg-surface-alt'}`}>
                                        {n.toLocaleString('id-ID')}
                                    </button>
                                ))}
                            </div>
                            <div className="flex gap-2">
                                <input type="number" min="1" max="100000" className={`${inputClass} max-w-[180px]`} value={likeCount} onChange={(e) => setLikeCount(e.target.value)} />
                                <button type="button" className={actionButton} onClick={() => emit({ type: 'like', count: Number(likeCount) }, t('simulator.likesLabel', { n: Number(likeCount || 0).toLocaleString('id-ID') }))}>
                                    <HeartIcon className="h-5 w-5" />
                                    {t('simulator.sendLikes')}
                                </button>
                            </div>
                        </div>
                    )}

                    {tab === 'comment' && (
                        <form
                            className="mt-4 space-y-3"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (!comment.trim()) return;
                                emit({ type: 'chat', content: comment }, t('simulator.commentLabel', { text: comment.slice(0, 30) }));
                                setComment('');
                            }}
                        >
                            <div className="flex flex-wrap gap-2">
                                {SAMPLE_COMMENTS.map((text) => (
                                    <button key={text} type="button" onClick={() => setComment(text)} className="rounded-full border border-border px-3 py-1 text-xs hover:bg-surface-alt">
                                        {text}
                                    </button>
                                ))}
                            </div>
                            <div className="flex gap-2">
                                <input className={inputClass} placeholder={t('simulator.commentPlaceholder')} maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
                                <button type="submit" disabled={!comment.trim()} className={`${actionButton} disabled:opacity-50`}>
                                    <PaperAirplaneIcon className="h-5 w-5" />
                                    {t('simulator.sendComment')}
                                </button>
                            </div>
                        </form>
                    )}

                    {tab === 'gift' && (
                        <div className="mt-4 space-y-3">
                            <input className={inputClass} placeholder={t('simulator.giftSearch')} value={giftQuery} onChange={(e) => setGiftQuery(e.target.value)} />
                            {gifts.length === 0 ? (
                                <p className="text-sm text-text-muted">{t('simulator.noGifts')}</p>
                            ) : (
                                <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5 lg:grid-cols-6">
                                    {giftResults.map((gift) => (
                                        <button
                                            key={`${gift.type}-${gift.tiktokId}`}
                                            type="button"
                                            onClick={() => setSelectedGift(gift)}
                                            className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center ${selectedGift?.tiktokId === gift.tiktokId ? 'border-primary-600 bg-primary-600/10' : 'border-border hover:bg-surface-alt'}`}
                                        >
                                            <img src={gift.imageSrc || gift.imageUrl} alt="" className="h-10 w-10 object-contain" loading="lazy" />
                                            <span className="w-full truncate text-xs font-medium">{gift.name.trim()}</span>
                                            <span className="text-[11px] text-text-muted">{t('simulator.coins', { n: gift.coin || 0 })}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="flex flex-wrap items-end gap-2">
                                <label className="text-xs text-text-muted">
                                    {t('simulator.repeat')}
                                    <input type="number" min="1" max="9999" className={`mt-1 ${inputClass} w-28`} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
                                </label>
                                <button
                                    type="button"
                                    disabled={!selectedGift}
                                    className={`${actionButton} disabled:opacity-50`}
                                    onClick={() =>
                                        emit(
                                            { type: 'gift', giftId: selectedGift.tiktokId, giftName: selectedGift.name.trim(), giftImage: selectedGift.imageUrl, coin: selectedGift.coin, repeatCount: Number(repeat) },
                                            t('simulator.giftLabel', { name: selectedGift.name.trim(), n: Number(repeat || 1), diamonds: ((selectedGift.coin || 0) * Number(repeat || 1)).toLocaleString('id-ID') }),
                                        )
                                    }
                                >
                                    <GiftIcon className="h-5 w-5" />
                                    {selectedGift ? t('simulator.sendGiftNamed', { name: selectedGift.name.trim() }) : t('simulator.pickGift')}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Activity log */}
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('simulator.logTitle')}</h3>
                {log.length ? (
                    <ul className="mt-3 space-y-1.5 text-sm">
                        {log.map((entry) => (
                            <li key={entry.id} className="flex justify-between gap-3 rounded-lg bg-bg px-3 py-1.5">
                                <span className="truncate">
                                    {entry.label} <span className="text-text-muted">· {entry.by}</span>
                                </span>
                                <span className="shrink-0 text-xs text-text-muted">{entry.at.toLocaleTimeString('id-ID')}</span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2 text-sm text-text-muted">{t('simulator.logEmpty')}</p>
                )}
            </div>
        </div>
    );
}
