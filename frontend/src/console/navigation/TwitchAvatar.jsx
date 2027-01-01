import {useEffect, useState} from 'react';

export function TwitchAvatar({src, className}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState('loading');
  useEffect(() => {
    if (state !== 'failed' || attempt >= 3) return;
    const timer = setTimeout(() => {
      setState('loading');
      setAttempt(previous => previous + 1);
    }, 3000 * 2 ** attempt);
    return () => clearTimeout(timer);
  }, [state, attempt]);
  return <img key={attempt} className={className} src={src} alt="" referrerPolicy="no-referrer"
    hidden={state !== 'ready'} onLoad={() => setState('ready')} onError={() => setState('failed')}/>;
}
