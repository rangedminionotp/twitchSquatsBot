import {useState, useEffect} from 'react';
import {cloudLinks, cloudSetupLinks} from '../navigation.js';
import {verifyOverlay} from './verifyOverlay.js';

export function SyncCheck({uid}) {
  const [result,setResult]=useState('');
  const [checking,setChecking]=useState(false);
  async function check() {
    setChecking(true);
    setResult('');
    const guard=new AbortController();
    const timer=setTimeout(()=>guard.abort(),8000);
    try {
      const message=await verifyOverlay(uid,guard.signal);
      setResult(message+' · '+new Date().toLocaleTimeString());
    } catch {
      setResult('Could not verify sync. Check your login and retry.');
    } finally {
      clearTimeout(timer);
      setChecking(false);
    }
  }
  return <div className="studio-line">
    <button className="btn btn-text" disabled={checking} onClick={check}>
      {checking?'Checking…':'Check overlay sync'}
    </button>
    <span className="hint" role="status">{result}</span>
  </div>;
}

export function SetupGuide({snapshot:s, busy, mutate, navigate, onFinish}) {
  const [open, setOpen] = useState(s.onboarding_pending && !s.studio.setup);
  const authorized = !!s.events_available && !!s.event_permissions?.length && s.authorization?.state === 'connected';
  const points = s.rules.trigger_mode !== 'paid' && s.rules.reward_enabled && !!s.rules.reward_id;
  const paid = ['paid','both'].includes(s.rules.trigger_mode) &&
    ['sub','gift','bits','bits_bundle'].some(kind=>s.rules[kind+'_enabled']);
  const listening = s.event_listener?.message === 'listening';
  const steps = [
    ['Authorize Twitch events', authorized, <a href="/auth/twitch?events=1">{authorized?'Renew':'Authorize'}</a>],
    ['Set viewer rewards', points || paid || (s.rules.fries_enabled && !!s.rules.fries_reward_id),
      <a href={cloudSetupLinks.rules}>Edit rules</a>],
    ['Listen for live events', listening, s.event_listener.enabled
      ? <a href="/account#live-events">Check status</a>
      : <button className="btn btn-text" disabled={busy || !authorized || !s.events_available}
          onClick={() => mutate('/api/listener',{enabled:true})}>Enable</button>],
    ['Set your daily limit', !!s.daily_reps.limit, <a href="#daily-reps" onClick={()=>{
      const edit=document.querySelector('#daily-reps button[aria-expanded=false]');
      edit?.click();
    }}>Edit limit</a>],
    ['Create an overlay link', !!s.overlay_link?.url || !!s.overlay_link?.legacy,
      <button className="btn btn-text" onClick={() => navigate('integrations')}>Streamlabs</button>],
  ];
  return <details className="studio-tool setup-guide" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Channel setup · {steps.filter(row=>row[1]).length} / {steps.length}</summary>
    {steps.map(([title,done,action])=><div key={title} className="studio-line">
      <span>{done?'✓':'○'} {title}</span>{action}</div>)}
    <p className="hint">Add the overlay as a Browser Source. For counting, pair the Windows counter or open <a href={cloudLinks.camera}>Camera Studio</a>.</p>
    <button className="btn btn-secondary" disabled={busy} onClick={async ()=>{
      if (s.onboarding_pending && !await mutate('/api/onboarding/finish',{})) return;
      if (await mutate('/api/studio/setup',{done:true})) {
        setOpen(false);
        onFinish();
      }
    }}>Finish setup</button>
  </details>;
}

export function AutoCount({snapshot:s, busy, mutate}) {
  const {paired,enabled,online,target} = s.desktop;
  const [code,setCode] = useState('');
  const [draft,setDraft] = useState(null);
  useEffect(()=>{
    if (!code) return;
    const timer=setTimeout(()=>setCode(''),300000);
    return ()=>clearTimeout(timer);
  },[code]);
  useEffect(()=>{ if (paired) setCode(''); },[paired]);
  async function configure(active) {
    if (await mutate('/api/desktop/config',{enabled:active,target:active?Number(draft??target):target})) setDraft(null);
  }
  return <details className="card studio-tool">
    <summary>Auto count · Windows {paired && (enabled?' · Live sync on':' · Paired')}</summary>
    <p>Use the same webcam as Streamlabs. Video stays on this PC. With the counter running, the camera stays in use while Streamlabs is open, even off air or in a hidden scene.</p>
    {!paired ? <>
      <a href="/downloads/Exerfries-Windows.zip" download>Download Windows counter · Python 3.12</a>
      <p className="hint">Extract the ZIP, run scripts/install_counter.py, then open ExerfriesCameraTest.pyw and select Pair PC. Keep this code off stream.</p>
      {code ? <div className="studio-line"><code>{code}</code><span>Expires in 5 min</span>
        <button className="btn btn-text" onClick={async()=>{await mutate('/api/desktop/revoke',{});setCode('');}}>Cancel</button></div>
        : <button className="btn btn-primary" disabled={busy} onClick={async()=>setCode((await mutate('/api/desktop/code',{}))?.code||'')}>Get pairing code</button>}
    </> : <>
      <p>{online?'Counter online':'Waiting for the counter'} · {s.desktop.ready?'Live sync ready':enabled?'Live sync on standby':'Local test only'}</p>
      <p className="hint">While Twitch reports you live, each rep reduces squats owed. Live status can lag by up to two minutes. The first rep starts a set. Automatic sets stop at your daily limit.</p>
      <div className="studio-line">
        <label>Reps per new set <input className="control" type="number" min="1" max="500" value={draft??target}
          onChange={e=>setDraft(e.target.value)}/></label>
        {!s.daily_reps.limit ? <a href="/dashboard#daily-reps">Set a daily limit</a> :
          <button className="btn btn-primary" disabled={busy || (enabled && draft===null)}
            onClick={()=>configure(true)}>{enabled?'Save':'Enable live sync'}</button>}
        {enabled && <button className="btn btn-secondary" disabled={busy} onClick={()=>configure(false)}>Stop sync</button>}
        <button className="btn btn-text" disabled={busy} onClick={()=>mutate('/api/desktop/revoke',{})}>Unpair</button>
      </div>
    </>}
  </details>;
}

export function ThemeEditor({snapshot, draft, setDraft, busy, mutate}) {
  const theme = draft??snapshot.studio.theme;
  const change = fields => setDraft({...theme,...fields});
  return <details className="studio-tool">
    <summary>Overlay theme</summary>
    <div className="studio-line">
      {['classic','mint','peach','midnight','orchid','arcade'].map((id,i)=>
        <button key={id} type="button" className="btn btn-secondary palette" data-palette={id}
          aria-pressed={theme.palette===id} onClick={()=>change({palette:id})}>
          {id}{i>2 && !snapshot.plan.pro?' · Pro':''}</button>)}
    </div>
    <div className="studio-line">
      <label>Font <select className="control" value={theme.font} onChange={e=>change({font:e.target.value})}>
        <option value="system">System</option><option value="rounded">Rounded</option><option value="mono">Mono</option>
      </select></label>
      {Object.entries({compact:'Compact',mascot:'Cat',leaders:'Supporters'}).map(([id,title])=>
        <label key={id}><input type="checkbox" checked={theme[id]} onChange={e=>change({[id]:e.target.checked})}/> {title}</label>)}
    </div>
    {draft && <div className="studio-line"><span className="hint">Preview only until saved</span>
      <button className="btn btn-text" onClick={()=>setDraft(null)}>Discard</button>
      <button className="btn btn-primary" disabled={busy} onClick={async()=>{
        if(await mutate('/api/studio/theme',{theme})) setDraft(null);
      }}>Save theme</button></div>}
  </details>;
}

export function ChatSetup({snapshot:s,busy,mutate}) {
  return <details className="card studio-tool">
    <summary>Twitch chat · {s.studio.chat_status}</summary>
    <p>Reply as @{s.user.login} to viewer questions. One reply per 10 seconds.</p>
    <p className="hint">!squats · !today · !top · !challenges · !exerfries</p>
    {!s.chat_authorized && <a href="/auth/twitch?chat=1">Authorize Twitch chat</a>}
    {(s.chat_authorized || s.studio.chat) && <button className="btn btn-secondary" disabled={busy}
      onClick={()=>mutate('/api/studio/chat',{enabled:!s.studio.chat})}>
      {s.studio.chat?'Turn off replies':'Enable chat replies'}</button>}
  </details>;
}

export function Membership({snapshot:{plan},busy,mutate}) {
  const [login,setLogin]=useState('');
  const [message,setMessage]=useState('');
  useEffect(()=>{
    if(plan.sandbox && plan.linked) void mutate('/api/plans/sync',{});
  },[plan.linked,plan.sandbox]);
  return <details className="card studio-tool">
    <summary>Your plan · {plan.pro?'Pro':'Free'}</summary>
    <p>Free includes live counting, viewer rewards, leaderboards and three custom challenges.</p>
    <p>Pro adds unlimited custom challenges and three extra overlay palettes.</p>
    {plan.sandbox && <div className="studio-line"><span>Stripe test mode · No real charges</span>
      <button className="btn btn-secondary" disabled={busy} onClick={async()=>{
        const data=await mutate('/api/plans/checkout',{});
        if(data?.url) location.assign(data.url);
      }}>{plan.subscribed?'Manage test subscription':'Try Pro in sandbox'}</button>
      {plan.linked && <button className="btn btn-text" disabled={busy} onClick={()=>mutate('/api/plans/sync',{})}>Refresh</button>}
    </div>}
    {plan.owner && <div className="studio-line">
      <label>Beta access <input className="control" placeholder="Twitch login" value={login}
        onChange={e=>{setLogin(e.target.value);setMessage('');}}/></label>
      {[true,false].map(enabled=><button key={String(enabled)} disabled={!login.trim()||busy} className="btn btn-secondary"
        onClick={async()=>{if(await mutate('/api/plans/grant',{login,enabled})) setMessage(enabled?'Pro granted':'Beta grant removed');}}>
        {enabled?'Grant Pro':'Remove grant'}</button>)}
      <span role="status">{message}</span>
    </div>}
  </details>;
}
