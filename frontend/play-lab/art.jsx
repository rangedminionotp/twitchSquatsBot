import {mascot} from '../../static/cloud/mascot.js'

export function Coin(){
  return <svg className="coin" viewBox="0 0 20 20" aria-hidden="true" shapeRendering="crispEdges">
    <path fill="#a45122" d="M6 0h8v1h2v1h2v2h1v2h1v8h-1v2h-1v2h-2v1h-2v1H6v-1H4v-1H2v-2H1v-2H0V6h1V4h1V2h2V1h2Z"/>
    <path fill="#ffc139" d="M6 1h8v1h2v1h1v1h1v2h1v7h-1v2h-1v1h-1v1h-2v1H6v-1H4v-1H3v-1H2v-2H1V6h1V4h1V3h1V2h2Z"/>
    <path fill="#ffe978" d="M5 3h10v2h2v8h-2v2H5v-2H3V5h2Z"/>
    <path fill="#ad5114" d="M7 4h2v4H7zm4 0h2v4h-2zM4 7h2v3H4zm10 0h2v3h-2zM8 9h4v2h2v3h-3v-1H9v1H6v-3h2Z"/>
    <path fill="#fffce4" d="M6 1h7v1H6zM3 3h2v2H3z"/>
  </svg>
}
export function Cat({kind,className=''}) {
  const path=({devil:'Little-Devil',caught:'Caught',reflected:'Reflected'})[kind]
  const src=path?'/art/Exerfries-'+path+'.webp':({lift:mascot.lift.ready,rep:mascot.lift.rep.src,win:mascot.lift.cheer,
    feed:mascot.rankingFeeder,top:mascot.rankingTrophy,activity:mascot.rankingInspector.src})[kind]
  return <picture className={'cat '+className}><source media="(prefers-reduced-motion: reduce)" srcSet={path?'/art/'+path+'-still.webp':kind==='activity'?mascot.rankingInspector.still:kind==='rep'?mascot.lift.ready:src}/><img alt="" src={src}/></picture>
}

// Original pixel poses for the three exercise tiles and the wallet banner.
export function Buddy({pose,active=false}){
  const coin=pose==='coin', seat=pose==='march'
  return <span className={'buddy '+pose+(active?' active':'')} aria-hidden="true">
    <svg viewBox="0 0 48 44" shapeRendering="crispEdges">
      <defs><g id={'pose-'+pose+(active?'on':'')}>
        <path d="M16 24H9V13H6v14h10M32 24h7V13h3v14H32"/>
      </g></defs>
      {seat&&<path d="M12 21v21m0-9h22v9" stroke="#fcb25b" strokeWidth="3" fill="none"/>}
      {[4,2,0].map((width,i)=><g key={i} stroke={['#130d23','#f1ddff','none'][i]} strokeWidth={width} fill="#1c1328">
        {pose==='arms'&&<g className="hands"><use href={'#pose-'+pose+(active?'on':'')}/><path d="M5 10h5v5H5zm33 0h5v5h-5z"/></g>}
        <path d="M18 21h12v13h-2v6h-5v-6h-2v6h-5v-8h2z"/>
        {seat&&<path className="knee" d="M23 30H12v-3H8v6h15z"/>}
        {coin&&<path d="M17 28h-6v-6H5v5h3v6h10z"/>}
        <path d="M12 12h2V4h3v2h3v2h8V6h3V4h3v8h2v7h-3v3h-5v2h-8v-2h-5v-3h-3z"/>
      </g>)}
      <path fill="#fd7aa5" d="M15 7h2v2h2v2h-4zm18 0h-2v2h-2v2h4zM14 17h4v1h-4zm16 0h4v1h-4zM23 17h2v1h-2v2h3v-2h-4v-1z"/>
      <path fill="#ffe266" d="M17 14h1v-1h3v1h1v2h-1v-1h-3v1h-1zm9 0h1v-1h3v1h1v2h-1v-1h-3v1h-1zM22 25h4v2h-4z"/>
      <path fill="#f7e7ff" d="M16 39h5v1h-5zm7 0h5v1h-5zM10 19h5v1h-5zm23 0h5v1h-5z"/>
    </svg>
    {coin&&<Coin/>}
  </span>
}
export function Field({id,moving}){
  return <div className={'field '+id}><div className="forest"/>{id==='squats'?<Cat kind={moving?'rep':'lift'}/>:<Buddy pose={id} active={moving}/>}</div>
}
