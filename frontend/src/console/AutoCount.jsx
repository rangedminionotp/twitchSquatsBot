import {useState, useEffect} from 'react';
import {listenerStatus, setupProgress} from './setupProgress.js';

export function AutoCount({snapshot:s, busy, mutate}) {
  const {paired,enabled,ready,target,installer} = s.desktop;
  const canListen = setupProgress(s).step!=='authorize';
  const state = !paired ? 'Pair PC' : !enabled ? 'Sync off' : !s.daily_reps.limit ? 'Set a daily limit' :
    !s.daily_reps.remaining ? 'Daily limit reached' : s.stream?.state!=='live' ? 'Waiting for Twitch live' :
    s.challenge?.status==='paused' ? 'Set paused' : ready ? 'Live sync' :
    s.challenge?.camera_connected ? 'Another camera is counting' : 'Waiting for counter';
  const [code,setCode] = useState('');
  const [draft,setDraft] = useState(null);
  const size = Number(draft??target);
  const valid = Number.isInteger(size) && size>=1 && size<=500;
  useEffect(()=>{
    if (!code) return;
    const timer=setTimeout(()=>setCode(''),300000);
    return ()=>clearTimeout(timer);
  },[code]);
  useEffect(()=>{ if (paired) setCode(''); },[paired]);
  async function configure(active) {
    if (await mutate('/api/desktop/config',{enabled:active,target:active?size:target})) setDraft(null);
  }
  return <details className="card studio-tool">
    <summary>Auto count · Windows · {state}</summary>
    <p>Pair your Windows counter once. With Streamlabs open and sync enabled, the paired counter waits for Twitch to report you live. Video stays on your PC.</p>
    <div className="studio-line">
      <strong>Twitch events · {listenerStatus(s.event_listener)}</strong>
      {canListen && !s.event_listener.enabled ?
        <button className="btn btn-secondary" disabled={busy} onClick={()=>mutate('/api/listener',{enabled:true})}>Start listening</button> :
        <a href="/dashboard/settings/live-events?from=integrations">{canListen?'Manage listening':'Check Twitch access'}</a>}
    </div>
    {installer ? <>
      <a className="btn btn-secondary" href={installer} rel="noreferrer">Install Windows counter</a>
      <p className="hint">Open the download in Windows App Installer. Updates are automatic. Run Pre-stream check before going live.</p>
    </> : <>
      <a href="/downloads/Exerfries-Windows.zip" download>{paired?'Download updated counter':'Download Windows counter'} · Python 3.12</a>
      <p className="hint">Extract the ZIP, run scripts/install_counter.py, then open scripts/ExerfriesCameraTest.pyw. Run Pre-stream check before going live.</p>
    </>}
    <p className="hint">Test mode → Dry Run simulates a stream, reconnection and a new set. No camera, account or real squats owed are used.</p>
    {!paired ? <>
      <p className="hint">Select Pair PC in the counter. Keep this code off stream.</p>
      {code ? <div className="studio-line"><code>{code}</code><span>Expires in 5 min</span>
        <button className="btn btn-text" onClick={async()=>{await mutate('/api/desktop/revoke',{});setCode('');}}>Cancel</button></div>
        : <button className="btn btn-primary" disabled={busy} onClick={async()=>setCode((await mutate('/api/desktop/code',{}))?.code||'')}>Get pairing code</button>}
    </> : <>
      <p className="hint">In Test mode, choose Try 2 reps without a camera or Start camera test. Neither changes squats owed, History or Overlay.</p>
      <p className="hint">For live counting, choose Live counter in the Windows app and start the counter. Wait for Live sync before you squat. Counting stops at your daily limit.</p>
      <p className="hint">Live status can lag by up to two minutes. Hidden scenes still count. Stop the counter for immediate camera release.</p>
      <div className="studio-line">
        <label>Reps per new set <input className="control" type="number" min="1" max="500" value={draft??target}
          onChange={e=>setDraft(e.target.value)}/></label>
        {!s.daily_reps.limit ? <a href="/#daily-reps">Set a daily limit</a> :
          <button className="btn btn-primary" disabled={busy || (enabled && size===target) || !valid}
            onClick={()=>configure(true)}>{enabled?'Save':'Enable live sync'}</button>}
        {enabled && <button className="btn btn-secondary" disabled={busy} onClick={()=>configure(false)}>Stop sync</button>}
        <button className="btn btn-text" disabled={busy} onClick={()=>mutate('/api/desktop/revoke',{})}>Unpair</button>
      </div>
    </>}
  </details>;
}
