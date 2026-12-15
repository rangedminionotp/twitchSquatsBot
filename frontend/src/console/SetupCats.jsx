import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {liftEvents} from './liftEvents.js';

export function RadioCat({waiting, connected}) {
  const radio = mascot.radio;
  const still = connected ? radio.connected : waiting ? radio.signal : radio.still;
  return <picture aria-hidden="true">
    <source media="(prefers-reduced-motion: reduce)" srcSet={still}/>
    <img className={connected ? 'guide-signal' : undefined} alt="" width="144" height="104"
      src={connected ? radio.connect : waiting ? radio.signal : radio.idle}/>
  </picture>;
}

export function LiftCat({reps, completed, demo = false}) {
  const previous = useRef(null);
  const [queue, setQueue] = useState([]);
  const first = queue[0];
  const lift = mascot.lift;
  useEffect(()=>{
    const current = {reps,completed};
    const previousReps = previous.current?.reps;
    const events = liftEvents(previous.current,current);
    previous.current = current;
    if (!events.length || document.hidden) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Alternate two URLs so consecutive one-shot WebPs restart in Chromium.
    const clips = events.map((action,index)=>{
      const repeat = action === 'rep' && (previousReps + index) % 2;
      return {action, key:reps+'-'+index, src:lift[action].src+(repeat ? '?repeat' : '')};
    }).filter(clip=>!reduced || clip.action === 'complete');
    if (clips.length) setQueue(old=>[...old,...clips]);
  },[reps,completed,lift]);

  useEffect(()=>{
    if (!first) return;
    const timer = setTimeout(()=>setQueue(old=>old.slice(1)), lift[first.action].duration);
    return ()=>clearTimeout(timer);
  },[first,lift]);

  return <span className={'live-mascot lift-cat'+(demo ? ' demo-mascot' : '')} aria-hidden="true">
    {first ? <picture key={first.key}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={first.action==='complete' ? lift.cheer : lift.ready}/>
      <img src={first.src} data-action={first.action} alt=""/>
    </picture> : <>
      <img src={lift.ready} alt=""/>
      <img className="lift-blink" src={lift.blink} alt=""/>
    </>}
  </span>;
}
