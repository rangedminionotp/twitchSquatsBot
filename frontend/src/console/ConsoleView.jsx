import {useEffect, useRef} from 'react';
import {sessionSupportData} from './data.js';
import {StreamSupportView} from './StreamSupportView.jsx';
import {consoleLinks, consoleSectionHref, consoleShortcuts} from '../navigation.js';
import {useMascot} from './useMascot.js';

function Mascot({item, paused}) {
  const {still, sprite} = useMascot(item, paused);
  return <span className="live-mascot" aria-hidden="true"><img ref={still} className="cat-original" src="/static/control/squat-cat-original.svg" alt=""/><img ref={sprite} className="cat-sprite" src="/static/control/squat-cat.png" alt="" hidden/></span>;
}

export function ConsoleView({data, busy, error, change, focus, setFocus, cloud = false, cameraLink = consoleLinks.camera, settingsLink = consoleSectionHref('settings'), overlayLink = consoleLinks.overlay}) {
  const {current, upcoming, mode, active, connected, cameraMode, cameraStatus, stats} = data;
  const {added, viewers} = sessionSupportData(stats);
  const startPause = useRef(null);
  const minus = useRef(null);
  const plus = useRef(null);
  useEffect(() => {
    function shortcut(event) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.('input, select, textarea, button, a, summary, [contenteditable]')) return;
      switch (event.key.length === 1 ? event.key.toLowerCase() : event.key) {
        case consoleShortcuts.startPause: startPause.current.click(); break;
        case consoleShortcuts.undo: minus.current?.click(); break;
        case consoleShortcuts.add: plus.current?.click(); break;
        case consoleShortcuts.focus: setFocus(value => !value); break;
        case 'Escape': setFocus(false); break;
        default: return;
      }
      event.preventDefault();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [setFocus]);
  const queue = (action, fields) => change('queue', {action, ...fields});
  const adjust = delta => queue('rep', {item_id:current.id, delta});
  function add(event) {
    event.preventDefault();
    const target = Number(new FormData(event.currentTarget).get('target'));
    queue('add', {target});
  }
  return <div className="workspace" data-page="live" data-focus={focus}>
    <div className="workspace-heading"><h1>Squat challenge</h1><button className="btn btn-text" id="focusMode" aria-pressed={focus} onClick={() => setFocus(value => !value)}>{focus ? 'Exit focus' : 'Focus mode'}</button></div>
    <div className="dashboard-grid">
      <div className="stack">
        <section className="card live-console" id="liveConsole" aria-labelledby="liveTitle">
          <header className="live-heading"><h2 id="liveTitle">Current set</h2><span id="queueState" className="badge" data-mode={mode} role="status">{mode}</span></header>
          <div className="current-set"><div id="setScore" aria-label={current ? `${current.done} of ${current.target} reps` : 'No current set'}><strong id="setDone">{current?.done ?? '—'}</strong>{current && <><span id="setSeparator" aria-hidden="true">/</span><span id="setTarget">{current.target}</span></>}</div><Mascot item={current} paused={mode === 'Paused'}/></div>
          <div className="queue-progress"><progress max={current?.target || 1} value={current?.done || 0} aria-label="Current set progress"/></div>
          <div id="liveActions" className="live-actions">
            <button ref={startPause} id={active ? 'queuePause' : 'queueStart'} className="btn btn-primary" disabled={busy || !current || (!active && !connected)} onClick={() => active ? queue('pause') : queue('start', {manual:true})}>{active ? 'Pause set' : current?.started || current?.done ? 'Resume set' : 'Start set'}</button>
            {!cloud && <><span className="rep-control" data-tooltip="Undo one rep if the camera overcounted"><button ref={minus} id="repMinus" className="btn btn-secondary" disabled={busy || !current?.can_undo_rep} aria-label="Undo one rep" onClick={() => adjust(-1)}>−1</button></span>
            <span className="rep-control" data-tooltip="Add one rep manually"><button ref={plus} id="repPlus" className="btn btn-secondary" disabled={busy || !active || !current} aria-label="Add one rep" onClick={() => adjust(1)}>+1</button></span></>}
            {cloud && current?.mode === 'free' && <button className="btn btn-secondary" disabled={busy} onClick={() => queue('end')}>End free set</button>}
          </div>
          <p role="status" className="hint">{error}</p>
        </section>
      </div>
      <aside className="stack tool-column">
        <section id="cameraCard" className="card">
          <div className="card-head"><h2>Camera</h2>{!cloud && <select className="control" id="cameraModeSelect" aria-label="Camera mode" disabled={busy} value={cameraMode} onChange={event => change('camera', {mode:event.target.value})}><option value="webcam">Webcam</option><option value="capture">Free capture</option></select>}</div>
          <div className="camera-viewfinder"><span>{cameraStatus.label}</span><a className="btn btn-secondary camera-open" href={cameraLink} target="_blank" rel="noopener">Open camera ↗</a></div>
          <p className="hint">{cameraStatus.detail}</p>
          <a className="btn btn-text" href={settingsLink}>{cloud ? 'Streamlabs setup' : 'Camera settings'}</a>
        </section>
        <section className="queue-sidebar"><h3>Up next {upcoming.length > 0 && <span className="badge">{upcoming.length}</span>}</h3>
          <div id="queueItems">{upcoming.length ? upcoming.map(item => <div className="queue-row" key={item.id}><div>{item.viewer}<small>{item.title}</small></div><strong>{item.target} squats</strong></div>) : 'No more sets queued.'}</div>
          <form className="url-row" onSubmit={add}><input className="control" name="target" aria-label="Set size" type="number" min="1" max={cloud ? 500 : 100} defaultValue="10" required/><button className="btn btn-secondary" disabled={busy || (cloud && Boolean(current?.mode))}>{cloud ? 'Start free set' : 'Add set'}</button></form>
        </section>
        <a href={overlayLink} target={cloud ? undefined : '_blank'} rel="noopener">{cloud ? 'Copy Overlay URL' : 'Open OBS overlay ↗'}</a>
      </aside>
    </div>
    {!focus && <><section id="liveTotals"><div className="stat-grid">
      <div className="stat"><span>Total owed</span><strong>{stats?.owed_squats ?? '—'}</strong></div>
      <div className="stat"><span>Completed</span><strong>{stats?.stream_status === 'live' ? stats.completed_squats : '—'}</strong></div>
      {!cloud && <div className="stat"><span>Added</span><strong>{added == null ? '—' : `+${added}`}</strong></div>}
      <div className="stat"><span>Last stream</span><strong>{stats?.last_stream_completed ?? '—'}</strong></div>
    </div></section>{!cloud && <StreamSupportView viewers={viewers} added={added}/>}</>}
  </div>;
}
