import {useLayoutEffect, useRef} from 'react';

export function SoundClip({src,volume,duration,onFinish,onFallback}) {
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
    video.play().catch(error=>{
      if (cancelled || error.name!=='NotAllowedError' || video.muted) throw error;
      video.muted = true;
      return video.play();
    }).then(()=>{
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
