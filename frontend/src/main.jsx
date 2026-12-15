import {connecting} from './resourceProvider/main.js';
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {resolveRoute} from './navigation.js';
import {useOverlay} from './overlay/useOverlay.js';
import {cloudOverlayData, localOverlayData} from './overlay/data.js';
import {CloudOverlayView, OverlayView, RefreshOverlayView} from './overlay/OverlayView.jsx';
import {LegalView} from './legal/LegalView.jsx';
import {ConsoleView} from './console/ConsoleView.jsx';
import {useConsole} from './console/useConsole.js';
import {ViewerView} from './viewer/ViewerView.jsx';
import {useViewer} from './viewer/useViewer.js';
import {ActivityView, RewardsView, SetupView} from './console/WorkspaceViews.jsx';
import {ConsoleTopbar, LegacyConsoleLink} from './console/ConsoleTopbar.jsx';
import {useActivity, useRewards, useSetup} from './console/useWorkspaces.js';
import {useConsoleNavigation} from './console/useConsoleNavigation.js';
import {IntegrationsView, SettingsView} from './console/SettingsView.jsx';
import {useSettings} from './console/useSettings.js';
import {BroadcastView} from './overlay/BroadcastView.jsx';
import {broadcastData, showSupporters} from './overlay/broadcastData.js';
import {useBroadcast} from './overlay/useBroadcast.js';
import {CloudConsole} from './console/CloudConsole.jsx';
import {CloudAccountTopbar} from './console/CloudAccountTopbar.jsx';

function RewardsApp() { return <RewardsView {...useRewards()}/>; }
function ActivityApp() { return <ActivityView {...useActivity()}/>; }
function SetupApp() { return <SetupView {...useSetup()}/>; }
function SettingsApp() { return <SettingsView {...useSettings()}/>; }
function IntegrationsApp() { return <IntegrationsView {...useSettings()}/>; }
const consolePages = {rewards:RewardsApp, activity:ActivityApp, setup:SetupApp, settings:SettingsApp, integrations:IntegrationsApp};
function ConsoleApp() {
  const {page, navigate} = useConsoleNavigation();
  const [focus, setFocus] = useState(false);
  const console = useConsole();
  const Page = consolePages[page];
  const focused = page === 'live' && focus;
  return <div className="shell react-console" data-focus={focused}>
    {!focused && <ConsoleTopbar page={page} account={console.data} onNavigate={navigate} onDisconnect={console.disconnect} busy={console.busy}/>}
    {Page ? <main className="workspace"><Page/>{page === 'settings' && <LegacyConsoleLink/>}</main> : <ConsoleView {...console} focus={focus} setFocus={setFocus}/>}
  </div>;
}
function ViewerApp() { return <ViewerView {...useViewer()}/>; }

function BroadcastApp({route}) {
  const {snapshot, alert, completion, repId} = useBroadcast();
  if (!snapshot) return route.panel ? <div hidden/> : null;
  const data = broadcastData(snapshot, completion);
  return <BroadcastView data={data} alert={alert} repId={repId} panel={route.panel} showLeaderboard={showSupporters(route.leaderboard, !!data.current, alert)}/>;
}

function OverlayApp({route}) {
  const {state, error} = useOverlay(route);
  if (route.view === 'cloud-overlay') {
    return <CloudOverlayView data={cloudOverlayData(state)} challenge={error ? null : state?.challenge}
      supporters={error ? [] : state?.supporters}
      interaction={error ? null : state?.interaction}
      supporterPeriods={error ? null : state?.supporter_periods}
      latestSupporter={error ? null : state?.latest_supporter}
      preview={error ? null : state?.preview}
      support={error ? null : state?.support} animation={state?.animation}
      fries={error ? null : state?.fries} message={error || (!state ? connecting : '')}/>;
  }
  if (route.view === 'refresh') {
    if (!state) return null;
    return <RefreshOverlayView data={localOverlayData(state, true)}/>;
  }
  return <OverlayView data={localOverlayData(state || {})}/>;
}

const accountTopbar = document.getElementById('account-topbar-root');
if (accountTopbar) createRoot(accountTopbar).render(<CloudAccountTopbar pageLabel={accountTopbar.dataset.pageLabel}/>);

const mount = document.getElementById('react-root');
const route = resolveRoute(location.pathname, mount?.dataset.surface, location.search);
if (mount && route) {
  if (route.view === 'console' || route.view === 'cloud-console') document.body.dataset.authView = 'dashboard';
  if (route.background) document.documentElement.style.setProperty('--page-background', route.background);
  const fallback = document.getElementById('legacy-overlay');
  if (fallback) {
    const observer = new MutationObserver(() => {
      if (mount.firstElementChild) {
        observer.disconnect();
        fallback.remove();
      }
    });
    observer.observe(mount, {childList:true});
  }
  const legal = route.view === 'privacy' || route.view === 'rules';
  createRoot(mount).render(route.view === 'cloud-console' ? <CloudConsole/> : route.view === 'console' ? <ConsoleApp/> : route.view === 'viewer' ? <ViewerApp/> : legal ? <LegalView page={route.view}/> : route.view === 'overlay' ? <BroadcastApp route={route}/> : <OverlayApp route={route}/>);
}
