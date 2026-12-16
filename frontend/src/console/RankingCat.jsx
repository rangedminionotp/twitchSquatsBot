import {mascot} from '../../../static/cloud/mascot.js';

export function RankingCat({pose}) {
  // Keep both PNGs loaded in the same slot. Only switch visibility, never the image source.
  return <svg className="ranking-cat" aria-hidden="true" viewBox="0 0 56 44">
    <svg viewBox="-108 0 1512 1188" visibility={pose==='forgiven' ? 'visible' : 'hidden'}>
      <image href={mascot.rankingFeeder} width="1322" height="1190"/>
    </svg>
    <svg viewBox="188 145 1050 825" visibility={pose==='added' ? 'visible' : 'hidden'}>
      <image href={mascot.rankingTrophy} width="1448" height="1086"/>
    </svg>
    {pose==='empty' && <EmptyPodium/>}
  </svg>;
}

function EmptyPodium() {
  return <g shapeRendering="crispEdges">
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
  </g>;
}
