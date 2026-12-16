import {mascot} from '../../../static/cloud/mascot.js';

function Fries() {
  return <g>
    <path fill="#401932" d="M29 19h4v-3h4v3h2v-4h4v5h5v6h1v6h-1v5h-1v4H30v-4h-1v-5h-1v-6h1z"/>
    <path fill="#ffb72e" d="M30 20h3v9h-3zM34 17h3v13h-3zM37 21h3v9h-3zM40 16h3v13h-3zM44 21h3v8h-3z"/>
    <path fill="#fff195" d="M30 20h2v5h-2zM34 17h2v7h-2zM37 21h2v5h-2zM40 16h2v7h-2zM44 21h2v4h-2z"/>
    <path fill="#cb3752" d="M29 26h5v2h9v-2h5v6h-1v5h-1v3H31v-3h-1v-5h-1z"/>
    <path fill="#ff6061" d="M30 26h4v2h9v-2h3v7h-1v5H32v-5h-1z"/>
    <path fill="#ffe683" d="M35 31h2v1h1v-1h2v1h1v2h-1v1h-1v1h-2v-1h-1v-1h-1z"/>
  </g>;
}

export function RankingCat({pose}) {
  if (pose==='added') {
    // Frame the original PNG's transparent margins in the same 56:44 slot as the other cats.
    return <svg className="ranking-cat" aria-hidden="true" viewBox="188 145 1050 825">
      <image href={mascot.rankingTrophy} width="1448" height="1086"/>
    </svg>;
  }
  const empty = pose==='empty';
  return <svg className="ranking-cat" aria-hidden="true" viewBox="0 0 56 44" shapeRendering="crispEdges">
    {empty ? <g>
      <path fill="#544569" d="M3 35h15v-5h20v5h15v7H3z"/>
      <path fill="#bfacde" d="M3 35h15v2H3zM18 30h20v2H18zM38 35h15v2H38z"/>
      <path fill="#947fac" d="M18 32h20v10H18zM40 9h2v2h-2zM44 9h2v2h-2zM48 9h2v2h-2z"/>
    </g> : <path fill="#ffdf75" d="M44 2h2v3h3v2h-3v3h-2V7h-3V5h3zM51 11h2v2h2v2h-2v2h-2v-2h-2v-2h2zM6 11h1v2h2v1H7v2H6v-2H4v-1h2z"/>}
    <g transform={empty ? 'translate(10 -2) scale(.8)' : undefined}>
      <path stroke="#d8b4e9" strokeWidth="1" fill="#191421" d="M17 38H9v-2H7v-4H5v-2H2v-4h2v-1h4v2h2v4h2v2h4z"/>
      <path fill="#17131f" stroke="#e2c0ed" strokeLinejoin="round" d="M14 22h-2v-3h-1v-7h1V6h2V4h2v2h3v2h2v1h7V7h2V5h2V3h2v2h2v5h1v5h1v4h-2v3h-3v2h-5v2h2v4h2v8h-3v2H15v-1h-3v-6h2v-5h2v-4h-2z"/>
      <path fill="#302437" d="M13 34h2v-4h3v-3h4v2h-2v3h-2v5h-5zM15 10h2v2h-2zM18 9h2v1h-2zM17 38h5v1h-5z"/>
      <path fill="#ff88aa" d="M14 7h2v2h2v1h-2v2h-2zM33 6h1v6h-1v-2h-3V9h1V8h2z"/>
      {empty ? <path fill="#ffd46b" d="M20 16h2v3h-2zM30 16h2v3h-2z"/> :
        <path fill="#ffeaa3" d="M18 17v-2h1v-1h3v1h1v2h-1v-1h-3v1zM29 17v-2h1v-1h3v1h1v2h-1v-1h-3v1z"/>}
      <path fill="#ff86a4" d="M16 18h4v1h-4zM32 18h3v1h-3z"/>
      <path fill="#fce0eb" d={empty?'M25 20h3v1h-3z':'M23 18h1v1h2v-1h1v1h2v-1h1v2h-3v1h-1v-1h-3z'}/>
      <path fill="#d5b4e7" d="M9 18h5v1H9zM8 21h5v1H8zM23 37h4v2h-4zM29 37h3v2h-3z"/>
      {!empty && <>
        <Fries/>
        <path fill="#20182b" stroke="#ceabd9" d="M23 28h5v1h4v3h-2v1h-6v-2h-1zM45 29h3v3h-1v1h-3v-3h1z"/>
      </>}
    </g>
  </svg>;
}
