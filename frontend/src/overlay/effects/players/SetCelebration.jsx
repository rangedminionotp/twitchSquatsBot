import {useLayoutEffect, useRef, useState} from 'react';
import {setClips, setDuration} from '../../../shared/overlay/setFX.js';

// The supplied sheets are 13 × 5 frames at 25 fps. Load just the chosen sheet,
// keep the animation independent of autoplay permissions and stop on unmount.
export function SetCelebration({clip,gain,onFinish}) {
  const canvas = useRef(null);
  const audio = useRef(null);
  const [still,setStill] = useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  useLayoutEffect(()=>{
    if (audio.current) {
      audio.current.volume = gain;
      audio.current.muted = !gain;
    }
  },[gain]);
  useLayoutEffect(()=>{
    if (still) {
      const timer = setTimeout(onFinish,setDuration);
      return ()=>clearTimeout(timer);
    }
    const ctx = canvas.current.getContext('2d');
    if (!ctx) { setStill(true); return; }
    const sprite = new Image();
    const sound = audio.current;
    let frame;
    const fallback = ()=>setStill(true);
    let timer = setTimeout(fallback,2500);
    sprite.onload = ()=>{
      clearTimeout(timer);
      timer = setTimeout(onFinish,setDuration);
      if (!sound.muted) {
        sound.src = '/assets/'+clip+'.mp3';
        sound.play().catch(()=>{}); // Silent playback is fine on restricted sources.
      }
      const start = performance.now();
      let previous = -1;
      function paint(now) {
        const n = Math.min(64,Math.floor(Math.max(0,now-start)/40));
        if (previous!==n) {
          ctx.clearRect(0,0,216,144);
          ctx.drawImage(sprite,n%13*216,Math.floor(n/13)*144,216,144,0,0,216,144);
          previous = n;
        }
        if (n<64) frame = requestAnimationFrame(paint);
      }
      paint(start);
    };
    sprite.onerror = fallback;
    sprite.src = '/assets/'+clip+'.png';
    return ()=>{
      sprite.onload = sprite.onerror = null;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      sound.pause();
      sound.removeAttribute('src');
      sound.load();
    };
  },[clip,onFinish,still]);
  return still ? <img alt={setClips[clip]} src={'/assets/'+clip+'-poster.png'}/> : <>
    <canvas ref={canvas} width="216" height="144" role="img" aria-label={setClips[clip]}/>
    <audio ref={audio} hidden/>
  </>;
}
