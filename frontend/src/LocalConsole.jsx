import {useState} from 'react';
import {ConsoleView} from './console/ConsoleView.jsx';
import {useConsole} from './console/useConsole.js';
import {ActivityView, RewardsView, SetupView} from './console/WorkspaceViews.jsx';
import {ConsoleTopbar, LegacyConsoleLink} from './console/ConsoleTopbar.jsx';
import {useActivity, useRewards, useSetup} from './console/useWorkspaces.js';
import {useConsoleNavigation} from './console/useConsoleNavigation.js';
import {IntegrationsView, SettingsView} from './console/SettingsView.jsx';
import {useSettings} from './console/useSettings.js';

function RewardsApp() { return <RewardsView {...useRewards()}/>; }
function ActivityApp() { return <ActivityView {...useActivity()}/>; }
function SetupApp() { return <SetupView {...useSetup()}/>; }
function SettingsApp() { return <SettingsView {...useSettings()}/>; }
function IntegrationsApp() { return <IntegrationsView {...useSettings()}/>; }
const consolePages = {rewards:RewardsApp, activity:ActivityApp, setup:SetupApp, settings:SettingsApp, integrations:IntegrationsApp};
export default function ConsoleApp() {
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
