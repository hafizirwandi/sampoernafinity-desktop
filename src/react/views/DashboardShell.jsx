import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSidebar } from '../hooks/useSidebar.js';
import { useActionPlayback } from '../hooks/useActionPlayback.js';
import { useSoundboardPlayback } from '../hooks/useSoundboardPlayback.js';
import { useTtsPlayback } from '../hooks/useTtsPlayback.js';
import Sidebar from '../components/Sidebar.jsx';
import Topbar from '../components/Topbar.jsx';
import DashboardPanel from '../panels/DashboardPanel.jsx';
import AnalyticsPanel from '../panels/AnalyticsPanel.jsx';
import GiftsPanel from '../panels/GiftsPanel.jsx';
import ConnectionPanel from '../panels/ConnectionPanel.jsx';
import PlaceholderPanel from '../panels/PlaceholderPanel.jsx';
import AksiEventPanel from '../panels/aksiEvent/AksiEventPanel.jsx';
import OverlayWidgetsPanel from '../panels/overlayWidgets/OverlayWidgetsPanel.jsx';
import SoundboardPanel from '../panels/soundboard/SoundboardPanel.jsx';
import TtsPanel from '../panels/tts/TtsPanel.jsx';
import PackagesPanel from '../panels/PackagesPanel.jsx';
import TransactionsPanel from '../panels/TransactionsPanel.jsx';
import SimulatorPanel from '../panels/SimulatorPanel.jsx';
import GameIntegrationPanel from '../panels/games/GameIntegrationPanel.jsx';
import GameMiniPanel from '../panels/minigame/GameMiniPanel.jsx';
import SettingsPanel from '../panels/SettingsPanel.jsx';
import { canAccessPanel } from '../lib/features.js';

function panelTitles(t) {
    return {
        dashboard: t('sidebar.navDashboard'),
        analytics: t('analytics.title'),
        packages: t('sidebar.navPackages'),
        transactions: t('sidebar.navTransactions'),
        gifts: t('sidebar.navGifts'),
        'aksi-event': t('aksiEvent.panel.title'),
        overlay: t('overlayWidgets.title'),
        soundboard: t('soundboard.panel.title'),
        tts: t('tts.panel.title'),
        connection: t('sidebar.navConnection'),
        simulator: t('simulator.title'),
        games: t('games.title'),
        minigame: t('minigame.title'),
        settings: t('settings.title'),
    };
}

export default function DashboardShell({ auth, theme }) {
    const { t } = useLanguage();
    const PANEL_TITLES = panelTitles(t);
    const sidebar = useSidebar();
    const [activePanel, setActivePanel] = useState('dashboard');
    useActionPlayback();
    useSoundboardPlayback();
    useTtsPlayback();

    function handleNavigate(panel) {
        setActivePanel(panel);
        sidebar.closeMobile();
    }

    // A locked panel (not subscribed, or the subscription just expired)
    // falls back to the Paket page instead of rendering the feature.
    const visiblePanel = canAccessPanel(auth.user, activePanel) ? activePanel : 'packages';

    let panelContent;
    if (visiblePanel === 'packages') panelContent = <PackagesPanel auth={auth} />;
    else if (visiblePanel === 'transactions') panelContent = <TransactionsPanel onNavigate={handleNavigate} />;
    else if (visiblePanel === 'dashboard') panelContent = <DashboardPanel auth={auth} />;
    else if (visiblePanel === 'analytics') panelContent = <AnalyticsPanel />;
    else if (visiblePanel === 'gifts') panelContent = <GiftsPanel />;
    else if (visiblePanel === 'aksi-event') panelContent = <AksiEventPanel />;
    else if (visiblePanel === 'overlay') panelContent = <OverlayWidgetsPanel user={auth.user} onNavigate={handleNavigate} />;
    else if (visiblePanel === 'soundboard') panelContent = <SoundboardPanel />;
    else if (visiblePanel === 'tts') panelContent = <TtsPanel onNavigate={handleNavigate} />;
    else if (visiblePanel === 'connection') panelContent = <ConnectionPanel />;
    else if (visiblePanel === 'simulator') panelContent = <SimulatorPanel />;
    else if (visiblePanel === 'games') panelContent = <GameIntegrationPanel />;
    else if (visiblePanel === 'minigame') panelContent = <GameMiniPanel user={auth.user} />;
    else if (visiblePanel === 'settings') panelContent = <SettingsPanel />;
    else panelContent = <PlaceholderPanel />;

    return (
        <section className="min-h-screen lg:flex">
            <Sidebar
                user={auth.user}
                activePanel={visiblePanel}
                onNavigate={handleNavigate}
                collapsed={sidebar.collapsed}
                onToggleCollapsed={sidebar.toggleCollapsed}
                mobileOpen={sidebar.mobileOpen}
                onCloseMobile={sidebar.closeMobile}
            />

            <div className="flex min-h-screen flex-1 flex-col lg:min-w-0">
                <Topbar heading={PANEL_TITLES[visiblePanel] || ''} onOpenSidebar={sidebar.openMobile} theme={theme} auth={auth} />

                <main className="flex-1 px-4 py-6 sm:px-6">{panelContent}</main>
            </div>
        </section>
    );
}
