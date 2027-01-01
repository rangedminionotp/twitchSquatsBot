import {useEffect, useRef, useState} from 'react';
import {mascot, playSprite, spriteStyle} from '../../../../static/cloud/mascot.js';

export function CloudRewardMascot({animation, eventId, paused, cat='classic'}) {
  const [finishedId, setFinishedId] = useState(null);
  const [lastReward,setLastReward] = useState(null);
  const idle = useRef(null);
  const fries = useRef(null);
  const active = !!animation && !!eventId && finishedId !== eventId && lastReward !== eventId;
  const [reduced,setReduced] = useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const sync=()=>setReduced(motion.matches);
    motion.addEventListener('change',sync);
    return ()=>motion.removeEventListener('change',sync);
  },[]);

  useEffect(() => {
    if (paused || active || cat!=='classic') return;
    const playback = playSprite(idle.current, mascot.standby, {loop:true, reduced});
    return ()=>playback?.cancel();
  }, [active, paused, cat, reduced]);

  useEffect(() => {
    if (!active) return;
    const finish = () => {
      if (!String(eventId).startsWith('preview-')) setLastReward(eventId);
      setFinishedId(eventId);
    };
    if (animation === 'fries' && !reduced) {
      const playback = playSprite(fries.current, mascot.fries);
      playback.onfinish = finish;
      return () => playback.cancel();
    }
    const duration = mascot.lift[animation]?.duration ?? (animation === 'surprise'
      ? mascot.surprise.overlayMs
      : mascot.fries.frames.reduce((sum, [, ms]) => sum + ms, 0));
    const timer = setTimeout(finish, duration);
    return () => clearTimeout(timer);
  }, [active, animation, eventId, reduced]);

  return <div className="cloud-reward-mascot" data-reacting={active} aria-hidden="true">
    {cat==='classic' ? <span className="cloud-cat-base cloud-cat-standby" ref={idle} style={spriteStyle(mascot.standby)}/>
      : <img className="cloud-cat-base" src={cat==='lift'?mascot.lift.ready:
        reduced || paused ? mascot.radio.still : mascot.radio.idle} alt=""/>}
    {active && (animation==='rep' || animation==='complete') &&
      <img key={eventId} className="cloud-reward-surprise" src={reduced?mascot.lift.cheer:mascot.lift[animation].src} alt=""/>}
    {active && animation === 'surprise' && <img key={eventId} className="cloud-reward-surprise" src={mascot.surprise.src} alt=""/>}
    <span className="cloud-reward-fries" key={active && animation === 'fries' ? eventId : 'idle'}
      ref={fries} style={spriteStyle(mascot.fries)} data-playing={active && animation === 'fries'}/>
  </div>;
}
