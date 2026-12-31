import {brand} from '../duo/Channel.jsx';
import {ChevronDown, History, Layers, Radio, Sparkle, Trophy} from 'lucide-react';
import copy from '../resourceProvider/ConsoleTopbar.js';
import {NotificationBell} from './NotificationBell.jsx';
import {useEffect, useRef, useState} from 'react';
import {accountSettingsHref, cloudEventLogin, cloudLinks, consoleLinks, consoleSectionHref, consoleSections, isOfflinePreview, setupEventLogin} from '../navigation.js';

const navigationIcons = {live:Radio, leaderboard:Trophy, history:History, integrations:Layers};

function CatLogo({cloud}) {
  if (cloud) return <img className="brand-mascot exerfries-brand-mascot" src={brand.logo} alt=""/>;
  const rows = ['..##............##..','..#B#..........#B#..','..#BP#........#PB#..','..#BPP########PPB#..','..#BBBBBBBBBBBBBB#..','.#BBBBBBBBBBBBBBBB#.','.#BBBBBBBBBBBBBBBB#.','#BBBBYYBBBBBBYYBBBB#','#BBBBYYBBBBBBYYBBBB#','#BppBBBBBBBBBBBBppB#','#BBBBBBB#BB#BBBBBBB#','.#BBBBBBBwwBBBBBBB#.','..#BBBBBBBBBBBBBB#..','...##############...'];
  const colors = {'#':'#111016', B:'#25242e', P:'#b6a0ff', Y:'#ffca73', p:'#ff9daf', w:'#fff3cc'};
  return <svg className="brand-mascot" viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
    <rect width="24" height="24" fill="#b6a0ff"/>
    {rows.flatMap((row, y) => Array.from(row, (pixel, x) => colors[pixel] && <rect key={`${x}-${y}`} x={x + 2} y={y + 5} width="1" height="1" fill={colors[pixel]}/>))}
  </svg>;
}

function TwitchAvatar({src, className}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState('loading');
  useEffect(() => {
    if (state !== 'failed' || attempt >= 3) return;
    const timer = setTimeout(() => {
      setState('loading');
      setAttempt(previous => previous + 1);
    }, 3000 * 2 ** attempt);
    return () => clearTimeout(timer);
  }, [state, attempt]);
  return <img key={attempt} className={className} src={src} alt="" referrerPolicy="no-referrer"
    hidden={state !== 'ready'} onLoad={() => setState('ready')} onError={() => setState('failed')}/>;
}

export function ConsoleTopbar({page, pageLabel = copy.settingsButton, account, onNavigate, onDisconnect, busy, base, sections = consoleSections, signOut = false, authorization, eventsAvailable, onRetry, alerts, openBeta = false}) {
  const primarySections = Object.entries(sections).filter(([id]) => id !== 'settings');
  const primaryPage = signOut && page === 'settings' ? 'live' : page;
  const {connected, username, avatar} = account;
  const preview = signOut && isOfflinePreview();
  const verified = !preview && (signOut ? authorization === 'connected' : connected);
  const reconnect = authorization === 'reconnect_required';
  const connectionStatus = preview ? 'Offline preview' : verified ? copy.connectedStatus : signOut
    ? (reconnect ? copy.reconnectStatus : copy.unknownStatus) : copy.disconnectedStatus;
  const accountName = signOut && username ? copy.twitchHandle(username) : username;
  const menu = useRef(null);
  const toggle = useRef(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    setRetrying(true);
    try { await onRetry(); }
    finally { setRetrying(false); }
  }
  useEffect(() => {
    function outside(event) { if (menu.current && !menu.current.contains(event.target)) menu.current.open = false; }
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  async function disconnect() {
    if (!signOut && !window.confirm(copy.disconnectConfirmation)) return;
    setError('');
    try {
      if (await onDisconnect()) { menu.current.open = false; toggle.current.focus(); }
    } catch (failure) { setError(failure.message); }
  }
  function follow(event, section) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    onNavigate(section);
  }
  return <>
    <header className="topbar console-topbar react-console-topbar" data-cloud={signOut}>
      <a className="sidebar-brand" href={consoleSectionHref('live', base)} onClick={event => follow(event, 'live')} aria-label={copy.brandLinkLabel}>
        <CatLogo cloud={signOut}/>
        <span>{signOut ? <img className="brand-wordmark" src={brand.wordmark} alt={copy.header}/> : copy.header}</span>
        {openBeta && <small className="topbar-beta" title={copy.openBetaText}>
          <Sparkle size={14} aria-hidden="true"/>{copy.openBetaTitle}
        </small>}
      </a>
      <nav className="sidebar" aria-label={copy.navigationLabel}>
        {primarySections.map(([id, title]) => {
          const Icon = signOut && navigationIcons[id];
          return <a key={id} className="nav-item" aria-current={id === primaryPage ? 'page' : undefined} href={consoleSectionHref(id, base)} onClick={event => follow(event, id)}>
            {Icon && <Icon size={18} strokeWidth={1.75} aria-hidden="true"/>}
            <span>{title}</span>
          </a>;
        })}
      </nav>
      <div className="header-actions">
        {!preview && alerts?.csrf && <NotificationBell key={alerts.csrf} {...alerts} authorization={authorization}/>}
        <details className="account-dropdown" ref={menu} onKeyDown={event => { if (event.key === 'Escape' && menu.current.open) { event.preventDefault(); menu.current.open = false; toggle.current.focus(); } }}>
          <summary ref={toggle} aria-label={copy.accountMenuLabel}><span className={`connection-pill${verified ? ' online' : ''}`}>
            {connected && avatar?.startsWith('https://') && <TwitchAvatar key={avatar} className="header-twitch-avatar" src={avatar}/>}
            {signOut && <span className="avatar-fallback" aria-hidden="true">{(username?.[0] || 'T').toUpperCase()}</span>}
            <span className="account-name" title={accountName || undefined}>{accountName || (connected ? copy.connectedStatus : copy.accountFallback)}</span>
            {signOut ? <ChevronDown size={16} aria-hidden="true"/> : <span className="dot" aria-hidden="true"/>}
          </span></summary>
          <div className="account-dropdown-panel">
            <div className="account-dropdown-profile"><span className="account-dropdown-initial" aria-hidden="true">{(username?.[0] || 'T').toUpperCase()}</span>
              {avatar?.startsWith('https://') && <TwitchAvatar key={avatar} src={avatar}/>}
              <div><strong>{accountName || copy.accountFallback}</strong><small>{connectionStatus}</small></div>
            </div>
            <div className="account-dropdown-actions">
              {signOut && <>
                <button type="button" onClick={()=>location.assign('/viewer#discover')}>Find a streamer</button>
                <button type="button" onClick={()=>location.assign('/')}>Open streamer dashboard</button>
              </>}
              <button type="button" aria-current={!signOut && page === 'settings' ? 'page' : undefined} onClick={() => { menu.current.open = false; if (signOut) location.assign(accountSettingsHref(location)); else onNavigate('settings'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4l1-2h4l1 2 2 1 2-.2 2 3.5-1.5 2v3.4l1.5 2-2 3.5-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3.5 1.5-2v-3.4L3 8.3l2-3.5 2 .2z"/><circle cx="12" cy="12" r="3"/></svg>{copy.settingsButton}</button>
              {!preview && account.canDisconnect && <button type="button" className="disconnect-action" disabled={busy} onClick={disconnect}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5m3-12 5 5-5 5m-4-5h9"/></svg>{signOut ? copy.signOutButton : copy.disconnectButton}</button>}
            </div><p className="hint" role="status">{error}</p>
          </div>
        </details>
        {signOut && <div className="header-twitch-state">
          <span role="status" data-connected={verified}>{connectionStatus}</span>
          {preview ? <a className="btn btn-text" href={setupEventLogin}>Authorize on live site ↗</a>
            : reconnect ? <a className="btn btn-text" href={eventsAvailable ? cloudEventLogin : cloudLinks.login}>{copy.reconnectButton}</a>
            : !verified && <button type="button" className="btn btn-text" disabled={busy || retrying} onClick={retry}>{copy.retryButton}</button>}
        </div>}
      </div>
    </header>
    <div className="react-console-mobile-nav"><select className="control" aria-label={copy.navigationSelectorLabel} value={primaryPage} onChange={event => onNavigate(event.target.value)}>
      {primaryPage === '' && <option value="" hidden>{pageLabel}</option>}
      {(signOut ? primarySections : Object.entries(sections)).map(([id,title]) => <option key={id} value={id}>{title}</option>)}
    </select></div>
  </>;
}

export function LegacyConsoleLink() {
  return <a className="btn btn-text react-legacy-link" href={consoleLinks.legacy}>{copy.legacyLink}</a>;
}
