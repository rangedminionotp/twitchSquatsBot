import {useCallback, useEffect, useState} from 'react';
import {soundDefaults} from '../../../shared/overlay/daydream.js';
import {SoundClip} from './SoundClip.jsx';

export function SeasonalVideo({event, theme, onFinish, silent}) {
  const gain = silent || theme.alertSounds===false ? 0 : (theme.subVolume ?? soundDefaults.subVolume)/100;
  const [blocked,setBlocked] = useState(false);
  const fallback = useCallback(()=>setBlocked(true),[]);
  useEffect(()=>{
    if (!blocked) return;
    const timer = setTimeout(onFinish,3000);
    return ()=>clearTimeout(timer);
  },[blocked,onFinish]);
  return <div className="cloud-daydream seasonal-clip" role="status">
    {blocked ? <strong>{event.label} · +{event.amount.toLocaleString('en-US')} squats</strong> :
      <SoundClip src={event.src} volume={gain} duration={event.ms} onFinish={onFinish} onFallback={fallback}/>}
  </div>;
}
