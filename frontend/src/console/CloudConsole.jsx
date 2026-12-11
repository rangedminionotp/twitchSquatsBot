import {useState} from 'react';
import {cloudLinks, consoleSectionHref} from '../navigation.js';
import {ConsoleView} from './ConsoleView.jsx';
import {ConsoleTopbar} from './ConsoleTopbar.jsx';
import {useConsoleNavigation} from './useConsoleNavigation.js';
import {useCloudConsole} from './useCloudConsole.js';
import {cloudConsoleData, cloudQueueAction} from './cloudConsoleData.js';

const sections = {live:'Live control', integrations:'Streamlabs', settings:'Settings'};

function OverlaySetup({busy, mutate, error, url, setUrl}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  async function generate() {
    if (!confirm('Create a new Overlay URL? Any previous URL for this account will stop working.')) return;
    const result = await mutate('/api/overlay/rotate', {});
    if (result?.url) { setUrl(result.url); setCopied(false); setCopyError(false); }
  }

  return <section className="card stack">
    <h1>Streamlabs setup</h1>
    <p>Add a Browser Source and paste your read-only Overlay URL.</p>
    <div><button type="button" className="btn btn-secondary" disabled={busy} onClick={generate}>Create / reset Overlay URL</button></div>
    {url && <><input className="control" aria-label="Personal Overlay URL" value={url} readOnly onFocus={e => e.target.select()}/>
      <div><button type="button" className="btn btn-primary" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); setCopyError(false); }
        catch { setCopied(false); setCopyError(true); }
      }}>Copy Overlay URL</button></div>
      {copied && <p role="status">Overlay URL copied.</p>}
      {copyError && <p role="status">Select the URL above to copy it manually.</p>}
    </>}
    <p>Save this URL in Streamlabs. For camera video, open Camera Studio and use Window Capture. Pose tracking stays in your browser.</p>
    <p className="hint" role="status">{error}</p>
  </section>;
}

export function CloudConsole() {
  const {snapshot, error, busy, mutate} = useCloudConsole();
  const {page, navigate} = useConsoleNavigation(cloudLinks.console, sections);
  const [focus, setFocus] = useState(false);
  const [url, setUrl] = useState('');
  if (!snapshot) return <main className="workspace"><p role="status">{error || 'Loading your console…'}</p>
    {error && <a className="btn btn-primary" href={cloudLinks.login}>Sign in with Twitch</a>}</main>;

  const data = cloudConsoleData(snapshot);
  const focused = page === 'live' && focus;
  const integrations = consoleSectionHref('integrations', cloudLinks.console);
  return <div className="shell react-console" data-focus={focused}>
    {!focused && <ConsoleTopbar page={page} account={data} onNavigate={navigate} busy={busy} base={cloudLinks.console}
      sections={sections} signOut onDisconnect={() => mutate('/api/logout', {})}/>}
    {page === 'live' ? <ConsoleView data={data} error={error} busy={busy} cloud focus={focus} setFocus={setFocus}
      cameraLink={cloudLinks.camera} settingsLink={integrations} overlayLink={integrations}
      change={(_kind, fields) => mutate(...cloudQueueAction(snapshot.challenge, fields, crypto.randomUUID()))}/>
      : <main className="workspace">{page === 'integrations'
        ? <OverlaySetup {...{busy, mutate, error, url, setUrl}}/>
        : <section className="card stack"><h1>Account settings</h1>
          <p>Signed in as {snapshot.user.login}</p>
          <div><a className="btn btn-secondary" href={cloudLinks.settings}>Manage Twitch events, rules and account data ↗</a></div>
        </section>}</main>}
  </div>;
}
