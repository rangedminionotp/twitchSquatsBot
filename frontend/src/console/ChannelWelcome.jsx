import {useEffect, useRef} from 'react';
import {Camera, Dumbbell, Layers, Monitor, Radio} from 'lucide-react';
import {cloudLinks, dashboardSection} from '../navigation.js';

const choices = [
  [Dumbbell,'Manual counting','Start in Live control. No camera required.',cloudLinks.console],
  [Camera,'Camera counting','Count squats automatically with your camera.',cloudLinks.camera],
  [Monitor,'Windows Counter','Download and pair the desktop counter.','/streamlabs#windows'],
  [Radio,'Twitch events','Connect subscriptions, Bits and viewer rewards.','/dashboard/settings/live-events'],
  [Layers,'Overlay Studio','Customize what your viewers see.','/streamlabs'],
];

function continuation() {
  const path = new URLSearchParams(location.search).get('next') || '/';
  const page = path.split('?')[0];
  if (dashboardSection({pathname:page}) || page===cloudLinks.camera || page==='/account' ||
      /^\/dashboard\/settings(?:\/(?:privacy|live-events|donations|rewards))?$/.test(page)) return path;
  return cloudLinks.console;
}

export function ChannelWelcome({busy, mutate, error}) {
  const ref = useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  async function finish(path) {
    if (await mutate('/api/onboarding/finish',{})) location.replace(path);
  }
  return <dialog className="channel-welcome" aria-labelledby="setup-heading" ref={ref}
    onCancel={e=>{e.preventDefault(); if (!busy) location.replace(continuation());}}>
    <div className="setup-intro">
      <img alt="" src="/assets/welcome-still.webp"/>
      <h1 className="ef-title" id="setup-heading">Welcome to Exerfries!</h1>
      <p>Let’s get your stream ready. You can change these settings anytime.</p>
    </div>
    {['Choose how to count','Connect your stream'].map((title,index)=>
      <section key={title}>
        <h2>{title} {index===1 && <span>Optional</span>}</h2>
        {(index===0?choices.slice(0,3):choices.slice(3)).map(([Icon,label,description,path])=>
          <button key={label} className={path===cloudLinks.console?'btn btn-primary':''}
            disabled={busy} onClick={()=>finish(path)}>
            <Icon/><span><strong>{label}</strong><small>{description}</small></span>
          </button>)}
      </section>)}
    {error && <p role="alert">{error}</p>}
    <button className="skip" disabled={busy} onClick={()=>finish(continuation())}>Set up later</button>
  </dialog>;
}
