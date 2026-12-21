import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import copy from '../resourceProvider/OverlayView.js';
import {createPlayer,signalInbox,input,legacyAllowed} from '../studio/playback.js';
import {assets,posterPath} from '../studio/catalog.js';
import {setInbox} from './setFX.js';
import {clipDuration, giftTiersEnabled, subscriptionInbox, updateAlertQueue} from './daydream.js';

export function useDaydream(state, picks, preview, gifts, sets, theme) {
  const [play]=useState(createPlayer);
  const [receiveSignals]=useState(signalInbox);
  const doc=theme.template;
  const [receiveSets] = useState(setInbox);
  const [receive] = useState(subscriptionInbox);
  const [queue,setQueue] = useState([]);
  // Stabilize the selection across SSE snapshots containing equivalent new arrays.
  const selection = picks.join(',');
  const giftSelection = gifts.join(',');
  const setSelection = sets.join(',');
  const tiers = giftTiersEnabled(theme,gifts);
  useLayoutEffect(()=>{
    const subs = selection ? selection.split(',') : [];
    const gifts = giftSelection ? giftSelection.split(',') : [];
    const celebrations = setSelection ? setSelection.split(',') : [];
    const route=item=>{
      const signal=input(item);
      return legacyAllowed(doc,signal.type) ? undefined : play(doc,signal);
    };
    const fresh = receive(state?.subscriptions,true,preview,subs,gifts,tiers,doc && route);
    fresh.push(...receiveSets(state,celebrations,preview,doc && route),...receiveSignals(state,doc,play));
    setQueue(items=>updateAlertQueue(items,fresh,subs,preview,gifts,celebrations,tiers));
  },[receive, receiveSets, state, selection, giftSelection, setSelection, preview, tiers,doc,play,receiveSignals]);
  const current = queue[0];
  const finish = useCallback(()=>{
    setQueue(items=>items[0] === current ? items.slice(1) : items);
  },[current]);
  return [current,finish];
}

function SoundClip({src,volume,duration,onFinish,onFallback}) {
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
      timer = setTimeout(onFinish,duration+500);
    }).catch(()=>{ if (!cancelled) onFallback(); });
    return ()=>{
      cancelled = true;
      clearTimeout(timer);
      video.pause();
    };
  },[src,duration,onFinish,onFallback]);
  return <video ref={ref} src={src} playsInline aria-hidden="true" onEnded={onFinish} onError={onFallback}/>;
}

export function PeachyDaydream({event,onFinish,media,caption,style}) {
  const [still,setStill] = useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ready,setReady] = useState(false);
  const [failed,setFailed] = useState(false);
  const fallback = useCallback(()=>setFailed(true),[]);
  // Capture the selection once so theme refreshes cannot restart a playing alert.
  const [source] = useState(media.src);
  const video = !still && !failed && source;
  const duration = clipDuration(event.clip);
  useEffect(()=>{
    if (video) return;
    // A blocked asset or disconnected source must never strand the overlay.
    const timer = setTimeout(onFinish, ready ? duration : 3000);
    return ()=>clearTimeout(timer);
  },[ready,onFinish,video,duration]);
  return <div className="cloud-daydream" style={style} role="status">
    {video ? <SoundClip src={video} duration={duration} volume={source===media.src ? media.volume : 0} onFinish={onFinish} onFallback={fallback}/> :
    <img alt="" src={assets[event.clip]?.posterOnly ? posterPath(event.clip,event.kind) : still ? mascot.lift.cheer : mascot.subscription(event.clip)}
      onLoad={()=>setReady(true)} onError={()=>still ? onFinish() : setStill(true)}/>}
    {caption ?? <div className="dream-caption">
      <bdi>{event.viewer || copy.someone}</bdi>
      <span>{event.kind==='gift' ? copy.gifted(event.quantity) :
        event.kind==='resub' ? copy.resubscribed : copy.subscribed}</span>
      <strong>{copy.supportAlert(null,event.added)}</strong>
    </div>}
  </div>;
}
