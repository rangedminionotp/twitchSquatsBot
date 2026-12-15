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
import {OverlayPreview} from './OverlayPreview.jsx';
import {InteractionChallenges} from './InteractionChallenges.jsx';

const {sections} = copy;
const showInteractiveChallenges = false;

function OverlaySetup({busy, mutate, error, link, animation}) {
  const {url, legacy} = link || {};
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [previewSent, setPreviewSent] = useState(false);
  const [preview, setPreview] = useState(null);
  async function generate() {
    if ((url || legacy) && !confirm(copy.resetOverlayConfirmation)) return;
    const result = await mutate('/api/overlay/rotate', {});
    if (result?.url) { setCopied(false); setCopyError(false); }
  }

  return <section className="card stack">
    <h1>{copy.integrationTitle}</h1>
    <p>{copy.integrationDescription}</p>
    {legacy && <p className="hint">{copy.legacyOverlayHelp}</p>}
    {!url && <div><button type="button" className="btn btn-primary" disabled={busy} onClick={generate}>{legacy ? copy.resetLinkButton : copy.generateLinkButton}</button></div>}
    {url && <><input className="control" aria-label={copy.overlayUrlLabel} value={url} readOnly onFocus={e => e.target.select()}/>
      <div><button type="button" className="btn btn-primary" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); setCopyError(false); }
        catch { setCopied(false); setCopyError(true); }
      }}>{copy.copyLinkButton}</button>
      <button type="button" className="btn btn-text" disabled={busy} onClick={generate}>{copy.resetLinkButton}</button></div>
      {copied && <p role="status">{copy.copySuccess}</p>}
      {copyError && <p role="status">{copy.copyFallback}</p>}
    </>}
    <p>{copy.integrationHelp}</p>
    <div className="field">
      <label htmlFor="overlay-animation">{copy.animationLabel}</label>
      <select className="control" id="overlay-animation" value={animation} disabled={busy}
        onChange={event => void mutate('/api/overlay/animation', {animation:event.target.value})}>
        {Object.entries(copy.animationOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <p className="hint">{copy.animationHelp}</p>
      {(url || legacy) && <div className="actions overlay-preview-actions">
        {Object.entries(copy.animationPreviews).map(([kind, label]) =>
          <button className="btn btn-secondary" type="button" key={kind} disabled={busy}
            onClick={async () => {
              setPreviewSent(false);
              setPreview({id:crypto.randomUUID(), animation:kind});
              const result = await mutate('/api/overlay/preview', {animation:kind});
              setPreviewSent(result?.queued === true);
            }}>{label}</button>)}
      </div>}
      {previewSent && <p className="hint" role="status">{copy.animationPreviewSent}</p>}
      {url && preview && <OverlayPreview key={url} url={url} preview={preview}/>}
    </div>
    <p className="hint" role="status">{error}</p>
  </section>;
}

function CameraFeedSetup({url, busy, mutate}) {
  const [status, setStatus] = useState('');
  return <section className="card stack">
    <h2>{copy.cameraFeedTitle}</h2>
    <p>{copy.cameraFeedHelp}</p>
    {url ? <>
      <input className="control" aria-label={copy.cameraFeedLabel} value={url} readOnly onFocus={e => e.target.select()}/>
      <div>
        <button type="button" className="btn btn-primary" onClick={async () => {
          try { await navigator.clipboard.writeText(url); setStatus(copy.cameraFeedCopied); }
          catch { setStatus(copy.copyFallback); }
        }}>{copy.cameraFeedCopy}</button>
        <button type="button" className="btn btn-text" disabled={busy} onClick={() => {
          if (confirm(copy.cameraFeedConfirm)) { setStatus(''); void mutate('/api/camera-feed/reset', {}); }
        }}>{copy.cameraFeedReset}</button>
      </div>
    </> : <div><button type="button" className="btn btn-primary" disabled={busy}
      onClick={() => mutate('/api/camera-feed/link', {})}>{copy.cameraFeedCreate}</button></div>}
    {status && <p role="status">{status}</p>}
  </section>;
}

export function CloudConsole() {
  const {snapshot, error, busy, mutate, refresh, loadRewards} = useCloudConsole();
  const {page, navigate} = useConsoleNavigation(cloudLinks.console, sections);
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
      navigateFromDemo('settings');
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
      interactions={showInteractiveChallenges && snapshot.interactions && <InteractionChallenges key={accountId} data={snapshot.interactions}
        listening={snapshot.event_listener?.enabled} busy={busy} error={error} mutate={mutate} loadRewards={loadRewards}/>}
      dailyLimit={snapshot.daily_reps && <DailyRepLimit key={accountId} daily={snapshot.daily_reps} busy={busy} error={error}
        onSave={settings => mutate('/api/daily-reps', settings)}/>}
      demo={showDemo && <FirstSquatDemo key={snapshot.user.id} busy={busy} error={error}
        completed={demoCompleted} onComplete={finishDemo} onSetup={startSetup}/>}
      change={(_kind, fields) => mutate(...cloudQueueAction(snapshot.challenge, fields, crypto.randomUUID()))}/>
      : <main className="workspace"><div className="stack">
          <CameraFeedSetup {...{busy, mutate}} url={snapshot.camera_feed_url}/>
          <OverlaySetup {...{busy, mutate, error}} link={snapshot.overlay_link} animation={snapshot.overlay_animation ?? 'both'}/>
        </div></main>}
  </div>;
}
