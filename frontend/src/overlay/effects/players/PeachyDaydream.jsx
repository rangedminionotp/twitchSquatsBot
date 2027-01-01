import {useCallback, useEffect, useState} from 'react';
import {mascot} from '../../../../../static/cloud/mascot.js';
import copy from '../../../resourceProvider/overlay/OverlayView.js';
import {assets, posterPath} from '../../../shared/overlay/catalog.js';
import {clipDuration} from '../../../shared/overlay/daydream.js';
import {SoundClip} from './SoundClip.jsx';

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
