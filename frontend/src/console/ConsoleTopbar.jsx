import {useEffect, useRef, useState} from 'react';
import {consoleLinks, consoleSectionHref, consoleSections} from '../navigation.js';

function CatLogo() {
  const rows = ['..##............##..','..#B#..........#B#..','..#BP#........#PB#..','..#BPP########PPB#..','..#BBBBBBBBBBBBBB#..','.#BBBBBBBBBBBBBBBB#.','.#BBBBBBBBBBBBBBBB#.','#BBBBYYBBBBBBYYBBBB#','#BBBBYYBBBBBBYYBBBB#','#BppBBBBBBBBBBBBppB#','#BBBBBBB#BB#BBBBBBB#','.#BBBBBBBwwBBBBBBB#.','..#BBBBBBBBBBBBBB#..','...##############...'];
  const colors = {'#':'#111016', B:'#25242e', P:'#b6a0ff', Y:'#ffca73', p:'#ff9daf', w:'#fff3cc'};
  return <svg className="brand-mascot" viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
    <rect width="24" height="24" fill="#b6a0ff"/>
    {rows.flatMap((row, y) => Array.from(row, (pixel, x) => colors[pixel] && <rect key={`${x}-${y}`} x={x + 2} y={y + 5} width="1" height="1" fill={colors[pixel]}/>))}
  </svg>;
}

export function ConsoleTopbar({page, account, onNavigate, onDisconnect, busy, base, sections = consoleSections, signOut = false}) {
  const {connected, username, avatar} = account;
  const menu = useRef(null);
  const toggle = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    function outside(event) { if (menu.current && !menu.current.contains(event.target)) menu.current.open = false; }
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  async function disconnect() {
    if (!signOut && !window.confirm('Disconnect Twitch from Squat Capture? Your counters and queue will be kept.')) return;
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
    <header className="topbar console-topbar react-console-topbar">
      <a className="sidebar-brand" href={consoleSectionHref('live', base)} onClick={event => follow(event, 'live')} aria-label="Squat Capture home"><CatLogo/><span>Squat Capture</span></a>
      <nav className="sidebar" aria-label="Console sections">
        {Object.entries(sections).filter(([id]) => id !== 'settings').map(([id, title]) => <a key={id} className="nav-item" aria-current={id === page ? 'page' : undefined} href={consoleSectionHref(id, base)} onClick={event => follow(event, id)}><span>{title}</span></a>)}
      </nav>
      <div className="header-actions">
        <details className="account-dropdown" ref={menu} onKeyDown={event => { if (event.key === 'Escape' && menu.current.open) { event.preventDefault(); menu.current.open = false; toggle.current.focus(); } }}>
          <summary ref={toggle} aria-label="Twitch account menu"><span className={`connection-pill${connected ? ' online' : ''}`}>
            {connected && avatar?.startsWith('https://') && <img className="header-twitch-avatar" src={avatar} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }}/>}<span>{username || (connected ? 'Twitch connected' : 'Twitch account')}</span><span className="dot" aria-hidden="true"/>
          </span></summary>
          <div className="account-dropdown-panel">
            <div className="account-dropdown-profile"><span className="account-dropdown-initial" aria-hidden="true">{(username?.[0] || 'T').toUpperCase()}</span>
              {avatar?.startsWith('https://') && <img src={avatar} alt="" referrerPolicy="no-referrer" hidden onLoad={event => { event.currentTarget.hidden = false; }} onError={event => { event.currentTarget.hidden = true; }}/>}
              <div><strong>{username || 'Twitch account'}</strong><small>{connected ? 'Twitch connected' : 'Twitch disconnected'}</small></div>
            </div>
            <div className="account-dropdown-actions"><button type="button" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => { menu.current.open = false; onNavigate('settings'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4l1-2h4l1 2 2 1 2-.2 2 3.5-1.5 2v3.4l1.5 2-2 3.5-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3.5 1.5-2v-3.4L3 8.3l2-3.5 2 .2z"/><circle cx="12" cy="12" r="3"/></svg>Account settings</button>
              {account.canDisconnect && <button type="button" className="disconnect-action" disabled={busy} onClick={disconnect}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5m3-12 5 5-5 5m-4-5h9"/></svg>{signOut ? 'Sign out' : 'Disconnect Twitch'}</button>}
            </div><p className="hint" role="status">{error}</p>
          </div>
        </details>
      </div>
    </header>
    <div className="react-console-mobile-nav"><select className="control" aria-label="Console section" value={page} onChange={event => onNavigate(event.target.value)}>
      {Object.entries(sections).map(([id,title]) => <option key={id} value={id}>{title}</option>)}
    </select></div>
  </>;
}

export function LegacyConsoleLink() {
  return <a className="btn btn-text react-legacy-link" href={consoleLinks.legacy}>Open legacy control panel</a>;
}
