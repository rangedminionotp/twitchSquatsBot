import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {clipDuration, alertMedia} from '../../shared/overlay/daydream.js';
import {titles, poster} from './alertCatalog.js';

// Dedicated local player. No overlay signal, subscription or count mutation is sent.
export function Audition({clip,theme,gift,trial,onEnd}) {
  const video = useRef(null);
  const [fallback,setFallback] = useState(false);
  const media = alertMedia(clip,theme,true,true,gift?'gift':'sub');
  const src = media.src || alertMedia(clip,{stretcherSound:theme.stretcherSound}).src;
  useEffect(()=>{
    if (!video.current) return;
    video.current.volume = media.volume;
    video.current.muted = !media.volume;
  },[media.volume,src,trial]);
  useEffect(()=>{
    if (!trial) return;
    if (!src || fallback) {
      const timer = setTimeout(onEnd,clipDuration(clip));
      return ()=>clearTimeout(timer);
    }
    const node = video.current;
    node.play().catch(()=>{ if (node===video.current) setFallback(true); });
    return ()=>node.pause();
  },[trial,src,fallback,onEnd,clip]);
  return <div className="audition-stage" data-kind={clip}>
    {!trial ? <img src={poster(clip)} alt=""/> : !src || fallback ?
      <img src={mascot.subscription(clip)} alt=""/> :
      <video ref={video} src={src} controls playsInline aria-label={titles[clip]} onError={()=>setFallback(true)} onEnded={onEnd}/>}
  </div>;
}
