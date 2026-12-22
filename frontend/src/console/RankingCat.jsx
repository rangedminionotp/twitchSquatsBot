import {memo, useLayoutEffect, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';

// Each crop describes the same 56:44 slot in the artwork's own coordinates.
const poses = {
  added: {src:mascot.rankingTrophy, width:1448, crop:[188,145,1050,825]},
  forgiven: {src:mascot.rankingFeeder, width:1322, crop:[-108,0,1512,1188]},
  activity: {...mascot.rankingInspector, width:600, crop:[66,49,448,352], pixelated:true},
};

function Artwork({asset,active,onReady}) {
  const {src,still,fallback,width,crop:[x,y,w,h],pixelated} = asset;
  const [useStill,setUseStill] = useState(false);
  const [unavailable,setUnavailable] = useState(false);
  // <picture> selects GIF on browsers without WebP support. If the selected
  // animation is blocked by the media budget, skip straight to the small still.
  function handleError({currentTarget}) {
    if (still && !useStill && currentTarget.currentSrc !== new URL(still,document.baseURI).href) {
      setUseStill(true);
      return;
    }
    // Even if every source fails, retire the previous tab's mascot.
    setUnavailable(true);
    onReady();
  }
  if (unavailable) return null;
  return <picture key={useStill ? 'still' : 'original'} className="ranking-art" data-active={active}>
    {still && !useStill && <source media="(prefers-reduced-motion: reduce)" srcSet={still}/>}
    {fallback && !useStill && <source type="image/webp" srcSet={src}/>}
    <img alt="" draggable="false" loading="lazy" src={useStill ? still : fallback || src} onLoad={onReady}
      onError={handleError}
      style={{width:100*width/w+'%', left:-100*x/w+'%', top:-100*y/h+'%',
        imageRendering:pixelated ? 'pixelated' : undefined}}/>
  </picture>;
}

// Load each pose on first use. Keep its DOM node and hold the previous pose
// until the next one is ready, including when the user switches rapidly.
export const RankingCat = memo(function RankingCat({pose}) {
  const [ready,setReady] = useState({});
  const [shown,setShown] = useState(pose);
  useLayoutEffect(()=>{
    if (ready[pose]) setShown(pose);
  },[pose,ready]);
  return <span className="ranking-cat" aria-hidden="true">
    {Object.entries(poses).map(([name,asset])=>
      (name===pose || ready[name]) && <Artwork key={name} asset={asset} active={name===shown}
        onReady={()=>setReady(old=>({...old,[name]:true}))}/>)}
  </span>;
});

export function EmptyPodium() {
  return <svg aria-hidden="true" className="empty-podium" viewBox="0 0 56 44" shapeRendering="crispEdges">
    <g>
      <path fill="#544569" d="M3 35h15v-5h20v5h15v7H3z"/>
      <path fill="#bfacde" d="M3 35h15v2H3zM18 30h20v2H18zM38 35h15v2H38z"/>
      <path fill="#947fac" d="M18 32h20v10H18zM40 9h2v2h-2zM44 9h2v2h-2zM48 9h2v2h-2z"/>
    </g>
    <g transform="translate(10 -2) scale(.8)">
      <path stroke="#d8b4e9" strokeWidth="1" fill="#191421" d="M17 38H9v-2H7v-4H5v-2H2v-4h2v-1h4v2h2v4h2v2h4z"/>
      <path fill="#17131f" stroke="#e2c0ed" strokeLinejoin="round" d="M14 22h-2v-3h-1v-7h1V6h2V4h2v2h3v2h2v1h7V7h2V5h2V3h2v2h2v5h1v5h1v4h-2v3h-3v2h-5v2h2v4h2v8h-3v2H15v-1h-3v-6h2v-5h2v-4h-2z"/>
      <path fill="#302437" d="M13 34h2v-4h3v-3h4v2h-2v3h-2v5h-5zM15 10h2v2h-2zM18 9h2v1h-2zM17 38h5v1h-5z"/>
      <path fill="#ff88aa" d="M14 7h2v2h2v1h-2v2h-2zM33 6h1v6h-1v-2h-3V9h1V8h2z"/>
      <path fill="#ffd46b" d="M20 16h2v3h-2zM30 16h2v3h-2z"/>
      <path fill="#ff86a4" d="M16 18h4v1h-4zM32 18h3v1h-3z"/>
      <path fill="#fce0eb" d="M25 20h3v1h-3z"/>
      <path fill="#d5b4e7" d="M9 18h5v1H9zM8 21h5v1H8zM23 37h4v2h-4zM29 37h3v2h-3z"/>
    </g>
  </svg>;
}
