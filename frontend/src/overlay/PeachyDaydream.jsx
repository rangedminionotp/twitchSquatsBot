import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/OverlayView.js';
import {setInbox} from './setFX.js';
import {daydreamMs, subscriptionInbox, updateAlertQueue} from './daydream.js';

export function useDaydream(state, picks, preview, gifts, sets) {
  const [receiveSets] = useState(setInbox);
  const [receive] = useState(subscriptionInbox);
  const [queue,setQueue] = useState([]);
  // Stabilize the selection across SSE snapshots containing equivalent new arrays.
  const selection = picks.join(',');
  const giftSelection = gifts.join(',');
  const setSelection = sets.join(',');
  useLayoutEffect(()=>{
    const subs = selection ? selection.split(',') : [];
    const gifts = giftSelection ? giftSelection.split(',') : [];
    const celebrations = setSelection ? setSelection.split(',') : [];
    const fresh = receive(state?.subscriptions,true,preview,subs,gifts);
    fresh.push(...receiveSets(state,celebrations,preview));
    setQueue(items=>updateAlertQueue(items,fresh,subs,preview,gifts,celebrations));
  },[receive, receiveSets, state, selection, giftSelection, setSelection, preview]);
  const current = queue[0];
  const finish = useCallback(()=>{
    setQueue(items=>items[0] === current ? items.slice(1) : items);
  },[current]);
  return [current,finish];
}

function SoundClip({src,volume,onFinish,onFallback}) {
  const ref = useRef(null);
  // Set gain before play(), and let the mixer change it without restarting the clip.
  useLayoutEffect(()=>{
    ref.current.volume = volume;
    ref.current.muted = volume===0;
  },[volume]);
  useLayoutEffect(()=>{
    const video = ref.current;
    let cancelled = false;
    let timer = setTimeout(onFallback,2500);
    video.play().then(()=>{
      if (cancelled) return;
      clearTimeout(timer);
      // The media clock keeps the bounce in sync. Guard against a stalled decoder.
      timer = setTimeout(onFinish,daydreamMs+500);
    }).catch(()=>{ if (!cancelled) onFallback(); });
    return ()=>{
      cancelled = true;
      clearTimeout(timer);
      video.pause();
    };
  },[src,onFinish,onFallback]);
  return <video ref={ref} src={src} playsInline aria-hidden="true" onEnded={onFinish} onError={onFallback}/>;
}

export function PeachyDaydream({event,onFinish,media}) {
  const [still,setStill] = useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ready,setReady] = useState(false);
  const [failed,setFailed] = useState(false);
  const fallback = useCallback(()=>setFailed(true),[]);
  // Capture the selection once so theme refreshes cannot restart a playing alert.
  const [source] = useState(media.src);
  const video = !still && !failed && source;
  useEffect(()=>{
    if (video) return;
    // A blocked asset or disconnected source must never strand the overlay.
    const timer = setTimeout(onFinish, ready ? daydreamMs : 3000);
    return ()=>clearTimeout(timer);
  },[ready,onFinish,video]);
  return <div className="cloud-daydream" role="status">
    {video ? <SoundClip src={video} volume={source===media.src ? media.volume : 0} onFinish={onFinish} onFallback={fallback}/> :
      <img alt="" src={still ? mascot.lift.cheer : mascot.subscription(event.clip)}
      onLoad={()=>setReady(true)} onError={()=>still ? onFinish() : setStill(true)}/>}
    <div className="dream-caption">
      <bdi>{event.viewer || copy.someone}</bdi>
      <span>{event.kind==='gift' ? copy.gifted(event.quantity) :
        event.kind==='resub' ? copy.resubscribed : copy.subscribed}</span>
      <strong>{copy.supportAlert(null,event.added)}</strong>
    </div>
  </div>;
}
