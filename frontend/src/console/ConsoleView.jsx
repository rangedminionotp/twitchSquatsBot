import {LiveHeader} from '../duo/Channel.jsx';
import {Copy, Layers, Maximize, Minimize, Video} from 'lucide-react';
import copy from '../resourceProvider/ConsoleView.js';
import {useEffect, useRef, useState} from 'react';
import {sessionSupportData} from './data.js';
import {StreamSupportView} from './StreamSupportView.jsx';
import {consoleLinks, consoleSectionHref, consoleShortcuts} from '../navigation.js';
import {useMascot} from './useMascot.js';
import {LiftCat} from './SetupCats.jsx';
import {mascot} from '../../../static/cloud/mascot.js';
import {CloudCameraPreview} from './CloudCameraPreview.jsx';
import {EditPencil} from './EditPencil.jsx';

function Mascot({item, paused}) {
  const {still, sprite} = useMascot(item, paused);
  return <span className="live-mascot" aria-hidden="true"><img ref={still} className="cat-original" src={mascot.lifting} alt=""/><img ref={sprite} className="cat-sprite" src={mascot.tracking} alt="" hidden/></span>;
}

export function ConsoleView({visible = true, data, busy, error, change, focus, setFocus, cloud = false, cameraLink = consoleLinks.camera, settingsLink = consoleSectionHref('settings'), overlayLink = consoleLinks.overlay, onCopyOverlay, overlayCopyStatus, demo, dailyLimit, viewerRewards, interactions, guide, playTabs, playPanel}) {
  const {current, upcoming, mode, active, connected, cameraMode, cameraStatus, stats} = data;
  const {added, viewers} = sessionSupportData(stats);
  const setGoal = data.setGoal ?? {default:10, min:1, max:500};
  const [nextTarget, setNextTarget] = useState(null);
  const readyTarget = nextTarget ?? setGoal.default;
  const [autoContinue, setAutoContinue] = useState(false);
  const [editingTarget, setEditingTarget] = useState(false);
  const targetButton = useRef(null);
  useEffect(() => setEditingTarget(false), [current?.id, current?.target]);
  const canEdit = cloud && (!current || (data.canEditSetTarget && current.mode));
  const waitingForCamera = cloud && active && !current.camera_connected;
  const remaining = stats?.daily_reps?.remaining;
  const autoStart = remaining != null && (current ? Boolean(current.auto_target) : autoContinue);
  async function toggleAutoStart(event) {
    const enabled = event.target.checked;
    if (!current || await queue('auto', {autoContinue:enabled})) setAutoContinue(enabled);
  }
  let setsLeft = null;
  if (remaining != null) {
    if (current?.target) {
      const rest = Math.max(0, remaining - (current.target - current.done));
      setsLeft = remaining > 0 ? 1 + Math.ceil(rest / (current.auto_target || current.target)) : 0;
    } else if (!current && readyTarget) {
      setsLeft = Math.ceil(remaining / readyTarget);
    }
  }
  const scoreTarget = autoStart && remaining > 0 && readyTarget ? Math.min(remaining, readyTarget) : readyTarget;
  const score = current || (cloud ? {done:0, target:scoreTarget} : null);
  const startPause = useRef(null);
  const cameraTest = useRef(null);
  const minus = useRef(null);
  const plus = useRef(null);
  useEffect(() => {
    if (playTabs?.active) return;
    function shortcut(event) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.('input, select, textarea, button, a, summary, [contenteditable]')) return;
      switch (event.key.length === 1 ? event.key.toLowerCase() : event.key) {
        case consoleShortcuts.startPause:
          if (!startPause.current) return;
          startPause.current.click();
          break;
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
  }, [setFocus, playTabs?.active]);
  const [demoOpen, setDemoOpen] = useState(false);
  const queue = (action, fields) => change('queue', {action, ...fields});
  const adjust = delta => queue('rep', {item_id:current.id, delta});
  function closeEditor() {
    setEditingTarget(false);
    targetButton.current?.focus({preventScroll:true});
  }
  async function saveTarget(event) {
    event.preventDefault();
    if (busy) return;
    const target = event.currentTarget.elements.target.valueAsNumber;
    if (!current) setNextTarget(target);
    else if (!(await queue('target', {target}))) return;
    closeEditor();
  }
  function addQueuedSet(event) {
    event.preventDefault();
    const target = Number(new FormData(event.currentTarget).get('target'));
    queue('add', {target});
  }
  const focusButton = <button className="btn btn-text" id="focusMode" aria-pressed={focus} onClick={() => setFocus(value => !value)}>{cloud && (focus ? <Minimize size={16} aria-hidden="true"/> : <Maximize size={16} aria-hidden="true"/>)}{focus ? copy.exitFocusButton : copy.focusButton}</button>;
  return <div className="workspace" data-page="live" data-cloud={cloud} data-focus={focus}>
    {visible && cloud && !focus ? <LiveHeader channel={data.username} avatar={data.avatar}
      status={stats.stream_status==='live'?'Live':stats.stream_status==='offline'?'Offline':null}
      owed={stats.owed_squats} completed={stats.stream_status==='live'?stats.completed_squats:null}
      tabs={playTabs} action={!playTabs?.active && focusButton}/> : <div className="workspace-heading"><h1>{copy.title}</h1>{focusButton}</div>}
    {playPanel}
    {!focus && !playTabs?.active && guide}
    <div className="dashboard-grid" style={playTabs?.active ? {display:"none"} : undefined}>
      <div className="stack">
        {demo && demoOpen && !focus ? demo : <section className="card live-console" id="liveConsole" aria-labelledby="liveTitle">
          <header className="live-heading"><h2 id="liveTitle">{copy.setTitle}</h2><span id="queueState" className="badge" data-mode={mode} role="status">{mode}</span></header>
          <div className="current-set">
            <div id="setScore" data-digits={String(Math.max(score?.done ?? 0, score?.target ?? 0)).length} role="group" aria-label={score?.target != null ? copy.scoreLabel(score.done, score.target) : copy.noCurrentSet}>
              <strong id="setDone">{score?.done ?? copy.emptyValue}</strong>
              {score && <>
                <span id="setSeparator" aria-hidden="true">{copy.scoreSeparator}</span>
                {canEdit ? <button id="setTarget" type="button" ref={targetButton} title={copy.setTargetLabel}
                  aria-label={copy.editTarget(score.target)} aria-expanded={editingTarget}
                  onClick={()=>setEditingTarget(!editingTarget)}>
                  {score.target}<EditPencil/>
                </button> : <span id="setTarget">{score.target ?? copy.emptyValue}</span>}
              </>}
            </div>
            {cloud ? <LiftCat key={data.username} {...data.liftProgress}/> : <Mascot item={current} paused={mode === 'Paused'}/>}
          </div>
          <div className="queue-progress"><progress max={score?.target || 1} value={score?.done || 0} aria-label={copy.progressLabel}/></div>
          {cloud && (!current || current.mode === 'free') && <label className="auto-start-switch" title={copy.autoSetStops}>
            <span>{copy.autoSetOption}</span>
            {remaining == null && <small>{copy.autoSetNeedsLimit}</small>}
            <input type="checkbox" role="switch" aria-label={copy.autoSetOption} checked={autoStart}
              disabled={busy || (!autoStart && !remaining)} onChange={toggleAutoStart}/>
          </label>}
          {canEdit && editingTarget && <form className="url-row set-target-form" onSubmit={saveTarget}
            onKeyDown={event => {if (event.key === 'Escape' && !busy) closeEditor();}}>
            <label htmlFor="setTargetInput">{copy.setTargetLabel}</label>
            <input id="setTargetInput" className="control" name="target" type="number" autoFocus onFocus={event=>event.target.select()}
              min={Math.max(setGoal.min, (current?.done ?? 0) + 1)} max={setGoal.max}
              defaultValue={current?.auto_target ?? current?.target ?? readyTarget} required disabled={busy}/>
            <button className="btn btn-primary" disabled={busy}>{copy.saveTargetButton}</button>
            <button type="button" className="btn btn-text" disabled={busy} onClick={closeEditor}>{copy.cancelTargetButton}</button>
          </form>}
          <div id="liveActions" className="live-actions">
            {waitingForCamera ? <a ref={startPause} className="btn btn-primary set-open-camera" onClick={() => cameraTest.current?.stop()} href={cameraLink} target="_blank" rel="noopener"><Video size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.openCamera}</a>
              : cloud && !current ? <button ref={startPause} id="queueStart" className="btn btn-primary" disabled={busy || editingTarget || remaining === 0}
                onClick={()=>queue('add', {target:readyTarget, autoContinue:autoStart})}>{copy.startSet}</button>
              : <button ref={startPause} id={active ? 'queuePause' : 'queueStart'} className="btn btn-primary"
                disabled={busy || !current || (!active && !connected)} onClick={() => active ? queue('pause') : queue('start', {manual:true})}>
                {active ? copy.pauseSet : mode === 'Paused' || current?.mode === 'free' || current?.started || current?.done ? copy.resumeSet : copy.startSet}
              </button>}
            {!cloud && <><span className="rep-control" data-tooltip={copy.undoTooltip}><button ref={minus} id="repMinus" className="btn btn-secondary" disabled={busy || !current?.can_undo_rep} aria-label={copy.undoOneRep} onClick={() => adjust(-1)}>{copy.decrementButtonGlyph}</button></span>
            <span className="rep-control" data-tooltip={copy.addTooltip}><button ref={plus} id="repPlus" className="btn btn-secondary" disabled={busy || !active || !current} aria-label={copy.addOneRep} onClick={() => adjust(1)}>{copy.incrementButtonGlyph}</button></span></>}
            {cloud && current?.mode === 'free' && <button className="btn btn-secondary" disabled={busy} onClick={() => queue('end')}>{copy.endFreeSet}</button>}
          </div>
          <p role="status" className="hint">{error}</p>
        </section>}
        {cloud && !focus && <div className="live-today">
          <div className="live-owed-inline"><strong>{stats?.owed_squats ?? copy.emptyValue}</strong><span>{copy.squatsOwed}</span></div>
          {dailyLimit}
          <div className="live-sets-left"><strong>{setsLeft ?? copy.emptyValue}</strong><span>{copy.setsLeft(setsLeft)}</span></div>
        </div>}
        {!focus && demo && <button className="btn btn-text" onClick={()=>setDemoOpen(!demoOpen)}>
          {demoOpen ? 'Back to current set' : 'Try a demo set'}
        </button>}
      </div>
      <aside className="stack tool-column">
        <section id="cameraCard" className="card">
          {!cloud && <div className="card-head"><h2>{copy.camera}</h2><select className="control" id="cameraModeSelect" aria-label={copy.cameraMode} disabled={busy} value={cameraMode} onChange={event => change('camera', {mode:event.target.value})}><option value="webcam">{copy.webcam}</option><option value="capture">{copy.freeCapture}</option></select></div>}
          {cloud
            ? <CloudCameraPreview testRef={cameraTest} focus={focus} url={data.cameraFeedUrl} cameraLink={cameraLink} tracking={current?.camera_connected} desktop={data.desktop}/>
            : <div className="camera-viewfinder"><span>{cameraStatus.label}</span><a className="btn btn-secondary camera-open" href={cameraLink} target="_blank" rel="noopener">{copy.openCamera}</a></div>}
          {!cloud && <p className="hint">{cameraStatus.detail}</p>}
          {cloud && onCopyOverlay && <button type="button" className="btn btn-text" onClick={onCopyOverlay}><Copy size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.copyOverlayUrl}</button>}
          <a className="btn btn-text" href={settingsLink}>{cloud ? <><Layers size={18} strokeWidth={1.75} aria-hidden="true"/>{copy.streamlabsSetup}</> : copy.cameraSettings}</a>
          {overlayCopyStatus && <p className="hint" role="status">{overlayCopyStatus}</p>}
        </section>
        {viewerRewards}
        {interactions}
        {!data.streamerSets && <section className="queue-sidebar"><h3>{copy.queueTitle}{upcoming.length > 0 && <span className="badge">{upcoming.length}</span>}</h3>
          <div id="queueItems">{upcoming.length ? upcoming.map(item => <div className="queue-row" key={item.id}><div>{item.viewer}<small>{item.title}</small></div><strong>{item.target}{copy.targetSuffix}</strong></div>) : copy.queueEmpty}</div>
          {(!cloud || (current && !current.mode)) && <form className="url-row" onSubmit={addQueuedSet}><input className="control" name="target" aria-label={copy.setSize} type="number" min="1" max={cloud ? 500 : 100} defaultValue="10" required/><button className="btn btn-secondary" disabled={busy}>{cloud ? copy.startSet : copy.addSet}</button></form>}
        </section>}
        {!cloud && <a href={overlayLink} target="_blank" rel="noopener">{copy.openObsOverlay}</a>}
      </aside>
    </div>
    {!focus && !cloud && <><section id="liveTotals"><div className="stat-grid">
      <div className="stat"><span>{copy.totalOwed}</span><strong>{stats?.owed_squats ?? copy.emptyValue}</strong></div>
      <div className="stat"><span>{copy.completed}</span><strong>{stats?.stream_status === 'live' ? stats.completed_squats : copy.emptyValue}</strong></div>
      <div className="stat"><span>{copy.added}</span><strong>{added == null ? copy.emptyValue : `+${added}`}</strong></div>
      <div className="stat"><span>{copy.lastStream}</span><strong>{stats?.last_stream_completed ?? copy.emptyValue}</strong></div>
    </div></section><StreamSupportView viewers={viewers} added={added}/></>}
  </div>;
}
