import {useEffect, useRef, useState} from 'react';
import {mascot, playSprite, spriteStyle} from '../../../static/cloud/mascot.js';

export function CloudRewardMascot({animation, eventId, standby}) {
  const [finishedId, setFinishedId] = useState(null);
  const idle = useRef(null);
  const fries = useRef(null);
  const active = !!animation && !!eventId && finishedId !== eventId;

  useEffect(() => {
    if (!standby || active) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let playback;
    function sync() {
      playback?.cancel();
      playback = playSprite(idle.current, mascot.standby, {loop:true, reduced:motion.matches});
    }
    sync();
    motion.addEventListener('change', sync);
    return () => {
      playback?.cancel();
      motion.removeEventListener('change', sync);
    };
  }, [active, standby]);

  useEffect(() => {
    if (!active) return;
    if (animation === 'fries' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const playback = playSprite(fries.current, mascot.fries);
      playback.onfinish = () => setFinishedId(eventId);
      return () => playback.cancel();
    }
    const duration = animation === 'surprise'
      ? mascot.surprise.overlayMs
      : mascot.fries.frames.reduce((sum, [, ms]) => sum + ms, 0);
    const timer = setTimeout(() => setFinishedId(eventId), duration);
    return () => clearTimeout(timer);
  }, [active, animation, eventId]);

  return <div className="cloud-reward-mascot" data-reacting={active} aria-hidden="true">
    {standby
      ? <span className="cloud-cat-base cloud-cat-standby" ref={idle} style={spriteStyle(mascot.standby)}/>
      : <img className="cloud-cat-base" src={mascot.lifting} alt=""/>}
    {active && animation === 'surprise' && <img key={eventId} className="cloud-reward-surprise" src={mascot.surprise.src} alt=""/>}
    <span className="cloud-reward-fries" key={active && animation === 'fries' ? eventId : 'idle'}
      ref={fries} style={spriteStyle(mascot.fries)} data-playing={active && animation === 'fries'}/>
  </div>;
}
