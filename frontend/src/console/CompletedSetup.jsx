import {useEffect, useId, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {cloudLinks, isOfflinePreview, setupEventLogin} from '../navigation.js';
import {listenerStatus, setupRows as rows, steps} from './setupProgress.js';
import {ViewerRewards} from './ViewerRewards.jsx';
import {OverlayPreview} from './OverlayPreview.jsx';
import {RadioCat} from './SetupCats.jsx';

function Chevron() {
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
  </svg>;
}

function RowLabel({children}) {
  return <span className="setup-row-label"><span aria-hidden="true">✓</span>{children}</span>;
}

function LimitRow({daily, busy, onSave, error, editing, onToggle, onClose}) {
  const [failed,setFailed] = useState(false);
  const hint = useId();
  const button = useRef(null);
  function close() {
    onClose();
    setFailed(false);
    requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const limit = event.currentTarget.elements.namedItem('limit').valueAsNumber;
    const timezone = daily.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setFailed(false);
    if (await onSave({limit,timezone})) close();
    else setFailed(true);
  }
  if (!editing) return <button type="button" className="setup-row" ref={button} onClick={onToggle} aria-expanded="false">
    <RowLabel>{rows.limit.label}</RowLabel>
    <span className="setup-row-action">{daily.limit ? daily.limit.toLocaleString('en-US') : 'No limit'}
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M2 14l.8-3.7L11 2a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-8.3 8.2L2 14zM9 4l3 3"/>
      </svg>
    </span>
  </button>;
  return <form className="setup-limit-edit" onSubmit={save} onKeyDown={e=>{
    if (e.key === 'Escape' && !busy) close();
  }}>
    <RowLabel>{rows.limit.label}</RowLabel>
    <div className="setup-limit-fields">
      <small id={hint}>0 = no limit</small>
      <input className="control" name="limit" type="number" min="0" max="100000" step="1" required
        aria-label={rows.limit.label} aria-describedby={hint} autoFocus onFocus={e=>e.target.select()}
        defaultValue={daily.limit} disabled={busy}/>
      <button className="btn btn-primary" disabled={busy}>Save</button>
      <button type="button" className="btn btn-text" disabled={busy} onClick={close}>Cancel</button>
    </div>
    {failed && <span role="alert">{error || 'Could not save the daily limit. Please try again.'}</span>}
  </form>;
}

const permissions = [
  ['channel:read:subscriptions','Subscriptions & gift subs'],
  ['bits:read','Bits'],
  ['channel:read:redemptions','Channel Points'],
];

function Permissions({granted}) {
  if (isOfflinePreview()) return <>
    <p className="hint">This preview uses sample data. Connect your Twitch channel on exerfries.onrender.com. Preview settings stay here.</p>
    <div className="setup-actions">
      <a className="btn btn-primary" href={setupEventLogin}>Authorize Twitch on live site ↗</a>
    </div>
  </>;
  return <>
    <dl className="setup-permissions">
      {permissions.map(([scope,name])=><div key={scope}>
        <dt>{name}</dt><dd>{granted.includes(scope) ? 'Granted' : 'Not granted'}</dd>
      </div>)}
    </dl>
    <div className="setup-actions">
      <a className="setup-more" href={cloudLinks.settings+'#twitch-permissions'}>Permission details ↗</a>
      <a className="btn btn-secondary" href={setupEventLogin}>Reauthorize Twitch ↗</a>
    </div>
  </>;
}

function LiveEvents({listener, busy, mutate, error}) {
  const [failed,setFailed] = useState(false);
  const status = listenerStatus(listener);
  const waiting = status === 'Connecting…';
  const listening = status === 'Listening';
  const previous = useRef(listening);
  const [connected,setConnected] = useState(false);
  useEffect(()=>{
    setConnected(listening && !previous.current);
    previous.current = listening;
    if (!listening) return;
    const timer = setTimeout(()=>setConnected(false),mascot.radio.duration);
    return ()=>clearTimeout(timer);
  },[listening]);
  async function toggle() {
    setFailed(false);
    const result = await mutate('/api/listener',{enabled:!listener.enabled});
    setFailed(!result);
  }
  return <>
    <div className="setup-radio-status">
      <RadioCat waiting={waiting} connected={connected}/>
      <p className="hint" role="status">{listener.enabled
        ? listening
          ? 'Pausing stops new Twitch rewards from changing your counter.'
          : waiting ? 'Waiting for Twitch to confirm.' : 'Check your Twitch permissions and event settings.'
        : 'Twitch rewards are paused. Events missed while paused won’t be added later.'}</p>
    </div>
    <div className="setup-actions">
      <a className="setup-more" href={cloudLinks.settings+'#event-listener'}>Event settings ↗</a>
      <button className={listener.enabled ? 'btn btn-secondary' : 'btn btn-primary'} disabled={busy} onClick={toggle}>
        {listener.enabled ? 'Pause listening' : 'Resume listening'}
      </button>
    </div>
    {failed && <p role="alert">{error || 'Could not update listening. Please retry.'}</p>}
  </>;
}

function QuickOverlay({snapshot, setPreviewing, navigate, onCopy, copyStatus}) {
  const url = snapshot.overlay_link.url;
  useEffect(()=>{
    if (url) return;
    setPreviewing(true);
    return ()=>setPreviewing(false);
  },[url,setPreviewing]);
  return <>
    <OverlayPreview url={url} snapshot={snapshot.overlay_preview}/>
    <div className="setup-actions">
      <button className="setup-more" onClick={()=>navigate('integrations')}>Customize ↗</button>
      {url ? <button className="btn btn-primary" onClick={()=>onCopy(true)}>Copy overlay URL</button>
        : <span className="hint">Manage this legacy link in Streamlabs setup.</span>}
    </div>
    {copyStatus && <p role="status" className="hint">{copyStatus}</p>}
  </>;
}

export function CompletedSetup(props) {
  const {snapshot, toggleRef, busy, saveDaily, error, rewardEditor} = props;
  const [review,setReview] = useState(false);
  const [active,setActive] = useState(null);
  const checklistId = useId();
  const listener = snapshot.event_listener;
  const status = listenerStatus(listener);
  const panels = {
    authorize:<Permissions granted={snapshot.event_permissions}/>,
    rules:<ViewerRewards editor={rewardEditor} onClose={()=>setActive(current=>current==='rules' ? null : current)}/>,
    overlay:<QuickOverlay {...props}/>,
    listen:<LiveEvents listener={listener} busy={busy} mutate={props.mutate} error={error}/>,
  };
  return <section className="setup-guide setup-complete" aria-label="Channel setup">
    <h2>
      <button type="button" className="setup-complete-bar" ref={toggleRef} aria-expanded={review}
        aria-controls={checklistId} onClick={()=>{setReview(!review); setActive(null);}}>
        <span className="setup-complete-cat"><img src={mascot.setupComplete} alt=""/></span>
        Channel setup complete
        {!review && status !== 'Listening' && <small className="setup-listener-note">{status}</small>}
        <span className="setup-row-action">{review ? 'Hide setup' : 'View setup'}<Chevron/></span>
      </button>
    </h2>
    <ol id={checklistId} hidden={!review}>
      {review && steps.map(key=>{
        const {label,action} = rows[key];
        const simulated = isOfflinePreview() && (key === 'authorize' || key === 'listen');
        const expanded = active === key;
        const panelId = checklistId+'-'+key;
        const toggle = ()=>setActive(current=>current===key ? null : key);
        if (key === 'limit') return <li key={key}>
          <LimitRow daily={snapshot.daily_reps} busy={busy} onSave={saveDaily} error={error}
            editing={expanded} onToggle={toggle} onClose={()=>setActive(current=>current==='limit' ? null : current)}/>
        </li>;
        return <li key={key}>
          <button className="setup-row" type="button" onClick={toggle} aria-expanded={expanded} aria-controls={panelId}>
            <RowLabel>{label}</RowLabel>
            <span className="setup-row-action" aria-live={key==='listen' ? 'polite' : undefined}>
              {simulated ? (key === 'authorize' ? 'Preview only' : status+' · Demo') : action || status}<Chevron/>
            </span>
          </button>
          <div className="setup-panel" id={panelId} hidden={!expanded}>
            {expanded && panels[key]}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
