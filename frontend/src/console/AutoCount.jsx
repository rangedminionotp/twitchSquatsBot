import {useState, useEffect, useRef} from 'react';
import {BookOpen, Check, Download, Link2, Radio, ShieldCheck, X} from 'lucide-react';
import {CounterCat} from './CounterCat.jsx';
import {counterSetup, pairingState} from './counterSetup.js';
import copy from '../resourceProvider/AutoCount.js';

function CounterGuide({cat, installer}) {
  const dialog = useRef(null);
  const instructions = [installer ? copy.install : copy.extract, copy.connect, copy.count];
  return <>
    <button type="button" className="btn btn-text counter-guide-open" aria-haspopup="dialog"
      onClick={() => dialog.current.showModal()}>
      <BookOpen size={18} aria-hidden="true"/>{copy.guide}
    </button>
    <dialog ref={dialog} className="counter-guide" aria-labelledby="counter-guide-title">
      <header>
        <CounterCat state={cat}/>
        <h2 id="counter-guide-title" className="ef-heading">{copy.guide}</h2>
        <button type="button" className="btn btn-text" aria-label={copy.close} onClick={()=>dialog.current.close()}>
          <X size={20} aria-hidden="true"/>
        </button>
      </header>
      <ol>
        {copy.steps.map((label,i)=><li key={label}>
          <span className="step-number" aria-hidden="true">{i+1}</span>
          <div><strong>{label}</strong><p>{instructions[i]}</p></div>
        </li>)}
      </ol>
      <a href="/dashboard/settings/live-events?from=integrations">{copy.help}</a>
    </dialog>
  </>;
}

function SetupSteps({step, children}) {
  return <ol className="counter-steps">
    {copy.steps.map((title,i) => {
      const done = step > i+1;
      return <li key={title} aria-current={step === i+1 ? 'step' : undefined} className={done ? 'is-done' : ''}>
        <strong><span className="step-number" aria-hidden="true">{done ? <Check size={16}/> : i+1}</span>{title}</strong>
        {children[i]}
      </li>;
    })}
  </ol>;
}

export function AutoCount({snapshot:s, busy, mutate}) {
  useEffect(()=>{
    if (location.hash==='#windows') document.getElementById('windows')?.scrollIntoView({block:'center'});
  },[]);
  const {paired,enabled,target,installer} = s.desktop;
  const [requested,setRequested] = useState(false);
  const [manage,setManage] = useState(false);
  const [attempt,setAttempt] = useState({});
  const {code} = attempt;
  const {cat,message} = pairingState(paired, attempt);
  const [draft,setDraft] = useState(null);
  const size = Number(draft??target);
  const valid = Number.isInteger(size) && size>=1 && size<=500;
  useEffect(()=>{
    if (paired || !code) return;
    const timer=setTimeout(()=>setAttempt({error:'expired'}),300000);
    return ()=>clearTimeout(timer);
  },[paired,code]);
  useEffect(()=>{ if (paired) setAttempt({}); },[paired]);
  async function configure(active) {
    if (await mutate('/api/desktop/config',{enabled:active,target:active?size:target})) setDraft(null);
  }
  async function pair() {
    setRequested(true);
    setAttempt({pending:true});
    const result = await mutate('/api/desktop/code',{});
    setAttempt(result?.code ? {code:result.code} : {error:'failed'});
  }
  async function cancel() {
    if (await mutate('/api/desktop/revoke',{})) setAttempt({});
  }
  const {step,pc,sync} = counterSetup(s, requested);
  const download = <a className={step===1 ? 'btn btn-primary' : 'btn btn-secondary'}
    href={installer || '/downloads/Exerfries-Windows.zip'} download={!installer} rel="noreferrer"
    onClick={()=>setRequested(true)}>
    <Download size={18} aria-hidden="true"/>{copy.download}
  </a>;
  const reps = <label>{copy.target}
    <input className="control" type="number" min="1" max="500" value={draft??target}
      aria-invalid={!valid} onChange={e=>setDraft(e.target.value)}/>
  </label>;
  const limit = <a className="btn btn-primary" href="/#daily-reps">{copy.setLimit}</a>;
  const unpair = <button type="button" className="btn btn-text" disabled={busy}
    onClick={async()=>{ if (await mutate('/api/desktop/revoke',{})) {
      setDraft(null);
      setManage(false);
      setRequested(true);
    } }}>{copy.unpair}</button>;

  return <section id="windows" className="card windows-counter" aria-labelledby="counter-title">
    <div className="counter-header">
      <CounterCat state={cat}/>
      <div className="counter-heading">
        <h2 id="counter-title" className="ef-heading">{copy.title}</h2>
        <div className="counter-status" role="status">
          <span data-state={message || pc}>{message ? copy[message] : copy.status[pc]}</span>
          {sync && <span data-state={sync}>{copy.status[sync]}</span>}
        </div>
        <p className="ef-body"><strong>{copy.background}</strong></p>
        <p className="ef-caption"><ShieldCheck size={16} aria-hidden="true"/><span>{copy.privacy}</span></p>
      </div>
      <div className="counter-actions">
        <CounterGuide cat={cat} installer={installer}/>
        {!step && <>
          <button type="button" className="btn btn-secondary" aria-expanded={manage}
            onClick={()=>setManage(!manage)}>{manage ? copy.done : copy.manage}</button>
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={()=>configure(false)}>{copy.stop}</button>
        </>}
      </div>
    </div>
    {step ? <SetupSteps step={step}>
      {download}
      {paired ? unpair : code ?
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={cancel}>{copy.cancel}</button> :
        <button type="button" className={step===2 ? 'btn btn-primary' : 'btn btn-secondary'} disabled={busy} onClick={pair}>
          <Link2 size={18} aria-hidden="true"/>{attempt.error ? copy.retry : copy.pair}
        </button>}
      {paired && !s.daily_reps.limit ? limit :
        <button type="button" className={paired ? 'btn btn-primary' : 'btn btn-secondary'}
          disabled={busy || !paired || !valid} onClick={()=>configure(true)}>
          <Radio size={18} aria-hidden="true"/>{copy.enable}
        </button>}
    </SetupSteps> : null}
    {!paired && code && <div className="counter-pairing" role="status">
      <p>{copy.pairHelp}</p>
      <code>{code}</code>
      <p className="ef-caption">{copy.expiry}</p>
    </div>}
    {paired && (!enabled || manage) && <div className="studio-line counter-controls">
      {reps}
      {enabled && <>
        {!s.daily_reps.limit ? limit : <button type="button" className="btn btn-primary"
          disabled={busy || size===target || !valid} onClick={()=>configure(true)}>{copy.save}</button>}
        {download}
        {unpair}
      </>}
    </div>}
  </section>;
}
