import {useState} from 'react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {MaskedCat} from './MaskedCat.jsx';

export function ViewerAvatar({avatar, viewerRef, anonymous = false}) {
  const [failed,setFailed] = useState(null);
  const photo = !anonymous && avatar && failed !== avatar;
  const tint = viewerRef ? parseInt(viewerRef.slice(0, 6), 16) % 5 : 0;
  return <span className="viewer-avatar" aria-hidden="true"
    data-tint={anonymous || photo ? undefined : tint}>
    {anonymous ? <MaskedCat/> : <img src={photo ? avatar : mascot.viewerAvatar} alt=""
      referrerPolicy="no-referrer" onError={photo ? ()=>setFailed(avatar) : undefined}/>}
  </span>;
}
