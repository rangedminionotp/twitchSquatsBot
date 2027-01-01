import {useLayoutEffect, useState} from 'react';
import {SeasonalVideo} from './SeasonalVideo.jsx';

export function SeasonalClip(props) {
  const [expired] = useState(()=>performance.now()>=props.event.expires);
  useLayoutEffect(()=>{ if (expired) props.onFinish(); },[expired,props.onFinish]);
  return expired ? null : <SeasonalVideo {...props}/>;
}
