import {useEffect, useId, useRef, useState} from 'react';
import {CompletedSetup} from './CompletedSetup.jsx';
import {RadioCat} from './SetupCats.jsx';
import {mascot} from '../../../static/cloud/mascot.js';
import {cloudSetupLinks, isOfflinePreview, setupEventLogin} from '../navigation.js';
import {setupProgress, setupRows, steps} from './setupProgress.js';

function Radio() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="8" width="20" height="13" rx="2"/><path d="M4 8l14-6M15 12h4m-4 4h3"/>
    <circle cx="8" cy="14.5" r="3"/>
  </svg>;
}

function currentStep({snapshot:s, busy, navigate, onCopy, copyStatus}, progress, save, listen, waiting) {
  const events = <a className="btn btn-primary" href="/dashboard/settings/live-events">Check live events</a>;
  switch (progress.step) {
    case 'authorize':
      return s.events_available ? ['Connect Twitch events', 'Allow Exerfries to receive viewer rewards.',
        <a className="btn btn-primary" href={setupEventLogin}>{isOfflinePreview() ? 'Authorize on live site ↗' : 'Authorize Twitch'}</a>]
        : ['Check Twitch access', 'Live events are unavailable for this channel.', events];
    case 'rules':
      return ['Choose viewer rewards', 'Set how many squats each Twitch event adds or removes.',
        <a className="btn btn-primary" href={cloudSetupLinks.rules}>Edit rules</a>];
    case 'limit':
      return ['Set your daily limit', 'Choose a daily maximum or save “No limit”.',
        <button className="btn btn-primary" onClick={()=>{
          document.querySelector('.daily-limit-summary button[aria-expanded=false]')?.click();
          document.querySelector('#daily-limit-form')?.scrollIntoView({block:'center'});
        }}>Edit limit</button>];
    case 'overlay':
      return ['Add your squat overlay', progress.hasLink
        ? <>Paste the overlay URL into a Streamlabs Browser Source, then click Next.{' '}
          {s.overlay_link.url
            ? <button className="guide-link" onClick={()=>onCopy()}>{copyStatus || 'Copy overlay URL'}</button>
            : <button className="guide-link" onClick={()=>navigate('integrations')}>Streamlabs setup</button>}</>
        : 'Create your overlay URL in Streamlabs setup, then return here.',
        progress.hasLink
          ? <button className="btn btn-primary" disabled={busy} onClick={()=>save('next')}>Next</button>
          : <button className="btn btn-primary" onClick={()=>navigate('integrations')}>Streamlabs setup</button>];
    case 'listen':
      return ['Listen for Twitch events', waiting
        ? <>Waiting for Twitch to confirm. <a href="/dashboard/settings/live-events">Check status</a></>
        : s.event_listener.enabled
          ? <>Listening needs attention. <a href="/dashboard/settings/live-events">Check live events</a></>
          : 'Viewer rewards will update your squat counter.',
        <button className="btn btn-primary" disabled={busy || waiting} onClick={listen}>
          <Radio/>{waiting ? 'Connecting…' : s.event_listener.enabled ? 'Retry listening' : 'Start listening'}
        </button>];
    default:
      return ['Listening for Twitch events', 'Your channel is ready.', events];
  }
}

export function SetupGuide(props) {
  const {snapshot:s, mutate, busy} = props;
  const progress = setupProgress(s);
  const {complete, completed, step} = progress;
  const [open,setOpen] = useState(() => !progress.configured &&
    !(s.studio.deferred ?? (s.studio.setup || (progress.listening && !s.onboarding_pending))));
  const [wasReady,setWasReady] = useState(progress.configured);
  const [error,setError] = useState('');
  const [starting,setStarting] = useState(false);
  const previous = useRef(step);
  const [flash,setFlash] = useState(false);
  const [showSteps,setShowSteps] = useState(false);
  const stepsId = useId();
  const toggle = useRef(null);
  const restoreFocus = useRef(false);
  const waiting = starting || (s.event_listener.enabled &&
    ['sync_pending','pending_or_attention'].includes(s.event_listener.message));

  useEffect(()=>{
    if (complete) setWasReady(true);
    else if (step !== 'listen') setWasReady(false);
    if (restoreFocus.current) {
      toggle.current?.focus({preventScroll:true});
      restoreFocus.current = false;
    }
    if (open && complete && previous.current) setFlash(true);
    if (!complete || !open) setFlash(false);
    previous.current = step;
    setError('');
  },[step, open, complete]);

  useEffect(()=>{
    if (!flash) return;
    const timer = setTimeout(()=>{
      restoreFocus.current = toggle.current?.closest('.setup-guide')?.contains(document.activeElement);
      setOpen(false);
    },mascot.radio.duration);
    return ()=>clearTimeout(timer);
  },[flash]);

  async function save(action) {
    setError('');
    const result = await mutate('/api/studio/guide',{action});
    if (!result) return setError('Could not save setup progress. Please try again.');
    if (action === 'later') {
      setShowSteps(false);
      setOpen(false);
      toggle.current?.focus();
    } else if (action === 'resume') setOpen(true);
  }
  async function listen() {
    setStarting(true);
    setError('');
    const result = await mutate('/api/listener',{enabled:true});
    if (!result) setError('Could not start listening. Check your Twitch access and retry.');
    setStarting(false);
  }
  if (!open && (progress.configured || (wasReady && step === 'listen'))) {
    return <CompletedSetup {...props} toggleRef={toggle}/>;
  }
  const [title,description,action] = currentStep(props,progress,save,listen,waiting);
  return <section className="setup-guide" aria-label="Channel setup" data-open={open}>
    {open && <div className="guide-art" aria-hidden="true">
      <div><RadioCat waiting={step === 'listen' && waiting} connected={flash}/>
        {step === 'listen' && !waiting && <img className="guide-waves" src={mascot.radio.connected} alt=""/>}
      </div>
    </div>}
    <div className="guide-copy">
      <div className="guide-heading">
        <button className="guide-toggle" ref={toggle} aria-expanded={open && showSteps}
          aria-controls={open ? stepsId : undefined} disabled={!open && busy}
          onClick={()=>open ? setShowSteps(value=>!value) : save('resume')}>
          <span>Channel setup · <span className="guide-progress">{completed}/{steps.length}</span></span>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      </div>
      {open && <div aria-live="polite"><h2>{title}</h2><p>{description}</p></div>}
      {error && <p role="alert">{error}</p>}
    </div>
    {open && <div className="guide-actions">
      {action}
      {!complete && <button className="guide-link" disabled={busy} onClick={()=>save('later')}>Do this later</button>}
    </div>}
    {open && <ol id={stepsId} className="guide-steps" hidden={!showSteps} aria-label="Channel setup steps">
      {steps.map((key,i)=><li key={key} aria-current={step===key ? 'step' : undefined}>
        <span aria-hidden="true">{i<completed ? '✓' : i+1}</span>
        {setupRows[key].label}
      </li>)}
    </ol>}
  </section>;
}
