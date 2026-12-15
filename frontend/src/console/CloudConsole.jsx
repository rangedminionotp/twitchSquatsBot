import copy from '../resourceProvider/CloudConsole.js';
import {showDonations} from '../../../static/cloud/resourceProvider/rewardRules.js';
import {useEffect, useState} from 'react';
import {cloudLinks, consoleSectionHref, liveSettingsAnchor, dailyLimitAnchor, revealCloudSettings} from '../navigation.js';
import {ConsoleView} from './ConsoleView.jsx';
import {ConsoleTopbar} from './ConsoleTopbar.jsx';
import {useConsoleNavigation} from './useConsoleNavigation.js';
import {useCloudConsole} from './useCloudConsole.js';
import {cloudConsoleData, cloudQueueAction, channelRewardRules} from './cloudConsoleData.js';
import {DailyRepLimit} from './DailyRepLimit.jsx';
import {ViewerRewards} from './ViewerRewards.jsx';
import {FirstSquatDemo} from './FirstSquatDemo.jsx';
import {StreamlabsSetup} from './StreamlabsSetup.jsx';
import {InteractionChallenges} from './InteractionChallenges.jsx';
import {SetupGuide} from './StudioTools.jsx';
import {Wrapped} from './Wrapped.jsx';

const {sections} = copy;

export function CloudConsole() {
  const {page, navigate} = useConsoleNavigation(cloudLinks.console, sections);
  const {snapshot, error, busy, mutate, refresh, loadRewards} = useCloudConsole(page === 'integrations');
  const [focus, setFocus] = useState(false);
  const [completedDemo, setCompletedDemo] = useState(null);
  const [overlayCopyStatus, setOverlayCopyStatus] = useState('');
  const accountId = snapshot?.user.id;
  useEffect(() => {
    if (!accountId || focus || page === 'integrations') return;
    const anchor = page === 'settings' ? liveSettingsAnchor : location.hash;
    if (anchor === liveSettingsAnchor || anchor === dailyLimitAnchor) {
      revealCloudSettings(anchor);
    }
  }, [page, accountId, focus]);
  if (!snapshot) return <main className="workspace"><p role="status">{error || copy.loadingStatus}</p>
    {error && <a className="btn btn-primary" href={cloudLinks.login}>{copy.loginButton}</a>}</main>;

  const data = cloudConsoleData(snapshot);
  const focused = page !== 'integrations' && focus;
  const integrations = consoleSectionHref('integrations', cloudLinks.console);
  const demoCompleted = completedDemo === snapshot.user.id;
  const showDemo = !data.current && (snapshot.onboarding_pending || demoCompleted);
  async function copyOverlay() {
    try {
      await navigator.clipboard.writeText(snapshot.overlay_link.url);
      setOverlayCopyStatus(copy.copySuccess);
    } catch {
      navigateFromDemo('integrations');
    }
  }
  function finishDemo() {
    setCompletedDemo(snapshot.user.id);
    void mutate('/api/onboarding/finish', {});
  }
  function navigateFromDemo(section) {
    if (section !== 'live') setCompletedDemo(null);
    if (section === 'settings') {
      setFocus(false);
      if (page === 'settings') revealCloudSettings(liveSettingsAnchor);
    }
    navigate(section);
  }
  async function startSetup() {
    if (!snapshot.onboarding_pending || await mutate('/api/onboarding/finish', {})) {
      setFocus(false);
      setCompletedDemo(null);
      const guide = document.querySelector('.setup-guide');
      if (guide) {
        guide.open = true;
        guide.scrollIntoView({block:'center'});
      }
    }
  }
  return <div className="shell react-console" data-focus={focused}>
    {!focused && <ConsoleTopbar page={page} account={data} onNavigate={navigateFromDemo} busy={busy} base={cloudLinks.console}
      sections={sections} signOut onDisconnect={() => mutate('/api/logout', {})}
      authorization={snapshot.authorization?.state ?? 'checking'} eventsAvailable={snapshot.events_available} onRetry={refresh}/>}
    {page !== 'integrations' ? <ConsoleView data={data} error={error} busy={busy} cloud focus={focus} setFocus={setFocus}
      cameraLink={cloudLinks.camera} settingsLink={integrations} overlayLink={integrations}
      onCopyOverlay={snapshot.overlay_link?.url ? copyOverlay : undefined} overlayCopyStatus={overlayCopyStatus}
      viewerRewards={<ViewerRewards key={accountId} rewards={channelRewardRules(snapshot.rules, showDonations ? snapshot.donations : undefined)}
        busy={busy} error={error} onSave={amounts => mutate('/api/reward-rates', {amounts})}/>}
      guide={snapshot.studio && <SetupGuide snapshot={snapshot} busy={busy} mutate={mutate}
        navigate={navigateFromDemo} onFinish={()=>setCompletedDemo(null)}/>}
      history={snapshot.studio && <Wrapped login={snapshot.user.login} busy={busy} mutate={mutate}/>}
      interactions={snapshot.interactions && <InteractionChallenges key={accountId} data={snapshot.interactions}
        listening={snapshot.event_listener?.enabled} busy={busy} error={error} mutate={mutate} loadRewards={loadRewards}/>}
      dailyLimit={snapshot.daily_reps && <DailyRepLimit key={accountId} daily={snapshot.daily_reps} busy={busy} error={error}
        onSave={settings => mutate('/api/daily-reps', settings)}/>}
      demo={showDemo && <FirstSquatDemo key={snapshot.user.id} busy={busy} error={error}
        completed={demoCompleted} onComplete={finishDemo} onSetup={startSetup}/>}
      change={(_kind, fields) => mutate(...cloudQueueAction(snapshot.challenge, fields, crypto.randomUUID()))}/>
      : <StreamlabsSetup key={accountId} snapshot={snapshot} busy={busy} mutate={mutate} error={error}/>}
  </div>;
}
