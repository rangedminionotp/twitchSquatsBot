import {ChannelWelcome} from './ChannelWelcome.jsx';
import {HostPlay} from '../duo/ServerPlay.jsx';
import copy from '../resourceProvider/CloudConsole.js';
import {showDonations} from '../../../static/cloud/resourceProvider/rewardRules.js';
import {Activity, lazy, Suspense, useEffect, useState} from 'react';
import {cloudLinks, consoleSectionHref, wrappedSection, recapSection, leaderboardSection, liveSettingsAnchor, dailyLimitAnchor, revealCloudSettings, isOfflinePreview} from '../navigation.js';
import {ConsoleView} from './ConsoleView.jsx';
import {ConsoleTopbar} from './ConsoleTopbar.jsx';
import {useConsoleNavigation} from './useConsoleNavigation.js';
import {useCloudConsole} from './useCloudConsole.js';
import {cloudConsoleData, cloudQueueAction, channelRewardRules} from './cloudConsoleData.js';
import {DailyRepLimit} from './DailyRepLimit.jsx';
import {ViewerRewards} from './ViewerRewards.jsx';
import {useRewardEditor} from '../features/rewardRules/useRewardEditor.js';
import {FirstSquatDemo} from './FirstSquatDemo.jsx';
import {InteractionChallenges} from './InteractionChallenges.jsx';
import {SetupGuide} from './SetupGuide.jsx';
import {setupProgress} from './setupProgress.js';
const StreamComplete = lazy(() => import('./StreamComplete.jsx'));
const HistoryPage = lazy(() => import('./ActivityHistory.jsx').then(m => ({default:m.HistoryPage})));
const DashboardLeaderboard = lazy(() => import('./Leaderboard.jsx').then(m => ({default:m.DashboardLeaderboard})));

const StreamlabsSetup = lazy(() => import('./StreamlabsSetup.jsx').then(m => ({default:m.StreamlabsSetup})));

const {sections} = copy;
const pageTitles = {...sections, integrations:copy.overlayTitle,
  [wrappedSection]:copy.yearTitle, [recapSection]:copy.recapTitle};
const showInteractiveChallenges = false;

export function CloudConsole() {
  const {page, entry, navigate} = useConsoleNavigation(cloudLinks.console, sections);
  useEffect(() => {
    document.title = 'Exerfries · ' + (pageTitles[page] ?? sections.live);
  }, [page]);
  const [previewing, setPreviewing] = useState(false);
  const {snapshot, error, busy, mutate, refresh, loadRewards, loadHistory, loadRecap, loadActivity, loadLeaderboard, shareLeaderboard} = useCloudConsole(page === 'integrations' || previewing);
  const [fragment, setFragment] = useState(location.hash);
  useEffect(() => {
    const change = () => setFragment(location.hash);
    window.addEventListener('hashchange', change);
    change();
    return () => window.removeEventListener('hashchange', change);
  }, [page]);
  const [focus, setFocus] = useState(false);
  const [completedDemo, setCompletedDemo] = useState(null);
  const [overlayCopyStatus, setOverlayCopyStatus] = useState('');
  useEffect(() => {
    if (!overlayCopyStatus) return;
    const timer = setTimeout(() => setOverlayCopyStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [overlayCopyStatus]);
  const accountId = snapshot?.user.id;
  const rewardEditor = useRewardEditor(channelRewardRules(snapshot?.rules, showDonations ? snapshot?.donations : undefined),
    snapshot?.rules_revision, busy, error, payload => mutate('/api/reward-rates', payload));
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
  const live = page === 'live' || page === 'settings';
  const revenge = live && snapshot.community_play && fragment === '#revenge';
  const focused = live && focus && !revenge;
  const inHistory = page === 'history' || page === wrappedSection || page === recapSection;
  const integrations = consoleSectionHref('integrations', cloudLinks.console);
  const saveDaily = settings => mutate('/api/daily-reps', settings);
  const demoCompleted = completedDemo === snapshot.user.id;
  const showDemo = !data.current && (isOfflinePreview() || demoCompleted || (snapshot.onboarding_pending && !setupProgress(snapshot).configured));
  async function copyOverlay(inline = false) {
    try {
      await navigator.clipboard.writeText(snapshot.overlay_link.url);
      setOverlayCopyStatus(copy.copySuccess);
    } catch {
      if (inline === true) setOverlayCopyStatus('Copy failed. Try Streamlabs setup.');
      else navigateFromDemo('integrations');
    }
  }
  function finishDemo() {
    setCompletedDemo(snapshot.user.id);
    if (!isOfflinePreview()) void mutate('/api/onboarding/finish', {});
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
        guide.querySelector('button[aria-expanded=false]')?.click();
        guide.scrollIntoView({block:'center'});
      }
    }
  }
  const activityRevision = [snapshot.user.support_revision,snapshot.user.owed,snapshot.user.lifetime,
    snapshot.challenge?.id,snapshot.challenge?.status,snapshot.challenge?.target,snapshot.daily_reps?.timezone].join(':');
  return <div className="shell react-console" data-focus={focused}>
    {live && snapshot.onboarding_pending && !setupProgress(snapshot).configured &&
      new URLSearchParams(location.search).get('setup')==='channel' &&
      <ChannelWelcome busy={busy} mutate={mutate} error={error}/>}
    {!isOfflinePreview() && <Suspense fallback={null}>
      <StreamComplete key={accountId} account={accountId} login={snapshot.user.login}
        stream={snapshot.stream} load={loadRecap}/>
    </Suspense>}
    {!focused && <ConsoleTopbar page={inHistory ? 'history' : page} account={data} onNavigate={navigateFromDemo} busy={busy} base={cloudLinks.console}
      openBeta={snapshot.plan?.open_beta}
      alerts={{csrf:snapshot.csrf,bandwidth:snapshot.bandwidth,listener:snapshot.event_listener,navigate}}
      sections={sections} signOut onDisconnect={() => mutate('/api/logout', {})}
      authorization={snapshot.authorization?.state ?? 'checking'} eventsAvailable={snapshot.events_available} onRetry={refresh}/>}
    <Activity mode={live ? 'visible' : 'hidden'}>
      <ConsoleView visible={live}
      playTabs={snapshot.community_play && {live:'#squats', revenge:'#revenge', active:revenge}}
      playPanel={revenge && <HostPlay key={snapshot.csrf} csrf={snapshot.csrf}/>} data={data} error={error} busy={busy} cloud focus={focused} setFocus={setFocus}
      cameraLink={cloudLinks.camera} settingsLink={integrations} overlayLink={integrations}
      onCopyOverlay={snapshot.overlay_link?.url ? ()=>copyOverlay() : undefined} overlayCopyStatus={overlayCopyStatus}
      viewerRewards={<><ViewerRewards key={accountId} editor={rewardEditor}/>
        {snapshot.stream?.state==='offline' && snapshot.stream.started &&
          <button className="btn btn-text" onClick={()=>navigate(recapSection)}>View last stream recap ›</button>}
      </>}
      guide={snapshot.studio && <SetupGuide key={accountId} snapshot={snapshot} busy={busy} mutate={mutate} saveDaily={saveDaily} error={error}
        rewardEditor={rewardEditor} setPreviewing={setPreviewing}
        navigate={navigateFromDemo} onCopy={copyOverlay} copyStatus={overlayCopyStatus}/>}
      interactions={showInteractiveChallenges && snapshot.interactions && <InteractionChallenges key={accountId} data={snapshot.interactions}
        listening={snapshot.event_listener?.enabled} busy={busy} error={error} mutate={mutate} loadRewards={loadRewards}/>}
      dailyLimit={snapshot.daily_reps && <DailyRepLimit key={accountId} daily={snapshot.daily_reps} busy={busy} error={error}
        onSave={saveDaily}/>}
      demo={showDemo && <FirstSquatDemo key={snapshot.user.id} busy={busy} error={error}
        completed={demoCompleted} onComplete={finishDemo} onSetup={startSetup}/>}
      change={(_kind, fields) => mutate(...cloudQueueAction(snapshot.challenge, fields, crypto.randomUUID()))}/>
    </Activity>
    <Suspense fallback={<p role="status">{copy.loadingStatus}</p>}>
    {inHistory && <HistoryPage key={accountId+':'+entry} login={snapshot.user.login} avatar={snapshot.user.avatar_url}
      activityRevision={activityRevision}
      page={page} navigate={navigate} renewalAccess={{csrf:snapshot.csrf,authorized:snapshot.badges_authorized}}
      loadActivity={loadActivity} loadHistory={loadHistory} loadRecap={loadRecap} stream={snapshot.stream}/>}
    {page === leaderboardSection && <DashboardLeaderboard key={accountId+':'+entry} navigate={navigate}
      user={snapshot.user}
      activityRevision={activityRevision}
      supportRevision={[snapshot.user.support_revision,snapshot.daily_reps?.timezone].join(':')}
      load={loadLeaderboard} share={shareLeaderboard}/>}
    {page === 'integrations' && <StreamlabsSetup loadRewards={loadRewards} key={accountId} snapshot={snapshot} busy={busy} mutate={mutate} error={error}/>}
    </Suspense>
  </div>;
}
