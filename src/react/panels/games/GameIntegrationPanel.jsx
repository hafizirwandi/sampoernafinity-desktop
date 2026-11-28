import { useEffect, useState } from 'react';
import { ArrowLeftIcon, RocketLaunchIcon, CubeIcon, ArrowDownTrayIcon, PlayIcon, CommandLineIcon } from '@heroicons/react/24/outline';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { ipcErrorMessage } from '../../lib/ipc.js';
import MinecraftSettings from '../aksiEvent/MinecraftSettings.jsx';
import GtaEffectFields from './GtaEffectFields.jsx';
import { defaultGtaParams } from '../../lib/gtaEffects.js';

const GAMES = [
    { key: 'gta', Icon: RocketLaunchIcon, accent: 'from-orange-500 to-pink-600' },
    { key: 'minecraft', Icon: CubeIcon, accent: 'from-green-600 to-emerald-800' },
];

function StatusDot({ ok, label }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${ok ? 'bg-green-600/15 text-green-500' : 'bg-surface-alt text-text-muted'}`}>
            <span className={`h-2 w-2 rounded-full ${ok ? 'bg-green-500' : 'bg-zinc-500'}`} />
            {label}
        </span>
    );
}

function HowToUse() {
    const { t } = useLanguage();
    return (
        <div className="rounded-2xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold">{t('games.useInAksiTitle')}</h3>
            <p className="mt-1 text-sm text-text-muted">{t('games.useInAksiBody')}</p>
        </div>
    );
}

function GtaPanel() {
    const { t } = useLanguage();
    const toast = useToast();
    const [status, setStatus] = useState(null);
    const [test, setTest] = useState({ effect: 'spawn_vehicle', params: defaultGtaParams('spawn_vehicle'), note: 'Tes dari Sampoernafinity' });

    useEffect(() => {
        const load = () => window.api.gta.status().then(setStatus).catch(() => {});
        load();
        const timer = setInterval(load, 1500);
        return () => clearInterval(timer);
    }, []);

    async function saveMod() {
        try {
            const result = await window.api.gta.saveMod();
            if (result?.saved) toast.success(t('games.gta.modSaved'));
        } catch (error) {
            toast.error(ipcErrorMessage(error));
        }
    }

    async function runTest() {
        try {
            await window.api.gta.test(test.effect, test.params, test.note);
            toast.success(t('games.gta.testSent'));
        } catch (error) {
            toast.error(ipcErrorMessage(error));
        }
    }

    const connected = !!status?.connected;

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-semibold">{t('games.gta.title')}</h2>
                        <p className="mt-1 text-sm text-text-muted">{t('games.gta.description')}</p>
                    </div>
                    <StatusDot ok={connected} label={connected ? t('games.connected') : t('games.notConnected')} />
                </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('games.gta.setupTitle')}</h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-text-muted">
                    <li>{t('games.gta.step1')}</li>
                    <li>{t('games.gta.step2')}</li>
                    <li>
                        {t('games.gta.step3')}
                        <button type="button" onClick={saveMod} className="ml-2 inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700">
                            <ArrowDownTrayIcon className="h-4 w-4" />
                            {t('games.gta.saveMod')}
                        </button>
                    </li>
                    <li>{t('games.gta.step4')}</li>
                </ol>
                <p className="mt-3 rounded-lg bg-yellow-500/10 px-3 py-2 text-xs text-text-muted">{t('games.gta.safetyNote')}</p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{t('games.gta.testTitle')}</h3>
                    {!connected && <span className="text-xs text-text-muted">{t('games.gta.testNeedsGame')}</span>}
                </div>
                <div className="mt-3">
                    <GtaEffectFields value={test} onChange={(patch) => setTest((prev) => ({ ...prev, ...patch }))} />
                </div>
                <button type="button" onClick={runTest} disabled={!connected} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-40">
                    <PlayIcon className="h-4 w-4" />
                    {t('games.gta.runTest')}
                </button>
            </div>

            <HowToUse />
        </div>
    );
}

function MinecraftPanel() {
    const { t } = useLanguage();
    const toast = useToast();
    const [command, setCommand] = useState('say Halo dari TikTok LIVE!');
    const [running, setRunning] = useState(false);

    async function run(e) {
        e.preventDefault();
        setRunning(true);
        try {
            await window.api.minecraft.runCommand(command);
            toast.success(t('games.minecraft.commandSent'));
        } catch (error) {
            toast.error(ipcErrorMessage(error));
        } finally {
            setRunning(false);
        }
    }

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">{t('games.minecraft.title')}</h2>
                <p className="mt-1 text-sm text-text-muted">{t('games.minecraft.description')}</p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">{t('games.minecraft.setupTitle')}</h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-text-muted">
                    <li>{t('games.minecraft.step1')}</li>
                    <li>{t('games.minecraft.step2')}</li>
                    <li>{t('games.minecraft.step3')}</li>
                </ol>
            </div>

            <MinecraftSettings />

            <form onSubmit={run} className="rounded-2xl border border-border bg-surface p-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <CommandLineIcon className="h-4 w-4" />
                    {t('games.minecraft.consoleTitle')}
                </h3>
                <p className="mt-1 text-xs text-text-muted">{t('games.minecraft.consoleHint')}</p>
                <div className="mt-3 flex gap-2">
                    <input className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 font-mono text-sm" value={command} onChange={(e) => setCommand(e.target.value)} placeholder="say Halo!" />
                    <button type="submit" disabled={running || !command.trim()} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-40">
                        {t('games.minecraft.send')}
                    </button>
                </div>
            </form>

            <HowToUse />
        </div>
    );
}

export default function GameIntegrationPanel() {
    const { t } = useLanguage();
    const [selected, setSelected] = useState(null);

    if (selected) {
        return (
            <div className="max-w-4xl space-y-4">
                <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text">
                    <ArrowLeftIcon className="h-4 w-4" />
                    {t('common.back')}
                </button>
                {selected === 'gta' ? <GtaPanel /> : <MinecraftPanel />}
            </div>
        );
    }

    return (
        <div className="max-w-4xl space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5">
                <h2 className="text-lg font-semibold">{t('games.title')}</h2>
                <p className="mt-1 text-sm text-text-muted">{t('games.description')}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {GAMES.map(({ key, Icon, accent }) => (
                    <button key={key} type="button" onClick={() => setSelected(key)} className="group overflow-hidden rounded-2xl border border-border bg-surface text-left transition hover:border-primary-600/60">
                        <div className={`flex h-28 items-center justify-center bg-gradient-to-br ${accent}`}>
                            <Icon className="h-12 w-12 text-white drop-shadow" />
                        </div>
                        <div className="p-4">
                            <p className="font-semibold">{t(`games.${key}.title`)}</p>
                            <p className="mt-1 text-sm text-text-muted">{t(`games.${key}.cardText`)}</p>
                        </div>
                    </button>
                ))}
            </div>
        </div>
    );
}
