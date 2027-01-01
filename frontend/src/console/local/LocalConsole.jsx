import {useState} from 'react';
import {ConsoleView} from '../live/ConsoleView.jsx';
import {useConsole} from './useConsole.js';
import {ConsoleTopbar} from '../navigation/ConsoleTopbar.jsx';
import {LegacyConsoleLink} from '../navigation/LegacyConsoleLink.jsx';
import {useConsoleNavigation} from '../navigation/useConsoleNavigation.js';
import {RewardsApp} from './rewards/RewardsApp.jsx';
import {ActivityApp} from './activity/ActivityApp.jsx';
import {SetupApp} from './setup/SetupApp.jsx';
import {SettingsApp} from './settings/SettingsApp.jsx';
import {IntegrationsApp} from './integrations/IntegrationsApp.jsx';

const consolePages = {rewards:RewardsApp, activity:ActivityApp, setup:SetupApp, settings:SettingsApp, integrations:IntegrationsApp};

export default function LocalConsole() {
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
