import {useState} from 'react';
import {mascot} from '../../static/cloud/mascot.js';

function MaskedCat() {
  return <svg viewBox="0 0 32 32" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#c8baf1" d="M4 6h4v2h3v2h10V8h3V6h4v9h2v9h-3v3h-5v2H10v-2H5v-3H2v-9h2z"/>
    <path fill="#161421" d="M5 7h2v2h3v2h12V9h3V7h2v9h2v7h-3v3h-5v2H11v-2H6v-3H3v-7h2z"/>
    <path fill="#e18fb3" d="M6 10h2v2h2v2H6zm20 0h-2v2h-2v2h4z"/>
    <path fill="#9664dc" d="M3 14h26v3H3zm20 0 0-2h4v-2h3V8h2v5h-4v2z"/>
    <path fill="#ffe28b" d="M8 18h4v3H9v-1H8zm16 0h-4v3h3v-1h1z"/>
    <path fill="#514267" d="M5 21h7v-1h8v1h7v2h-2v2h-5v2h-8v-2H7v-2H5z"/>
    <path fill="#8871a7" d="M11 22h10v1H11zm3 2h4v1h-4z"/>
  </svg>;
}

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
