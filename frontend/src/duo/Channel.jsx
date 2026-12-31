import {useLayoutEffect, useRef} from 'react';
import {Activity, Dumbbell, Gamepad2, Heart, Swords, Trophy} from 'lucide-react';
import {mountLeaderboardSky} from './landscape.js';
import {mascot} from '../../../static/cloud/mascot.js';

export const brand = {
  logo:'/assets/exerfries-logo-4193250a61.webp',
  wordmark:'/assets/exerfries-wordmark-a97ee9513f.webp',
};

export function viewerPages({play, board, activity, support}) {
  return [
    ['play', 'Play', Gamepad2, play],
    ['board', 'Leaderboard', Trophy, board],
    ['activity', 'Activity', Activity, activity],
    ['support', 'Support', Heart, support],
  ].filter(([, , , href]) => href);
}

export function ChannelNav({pages, current, children}) {
  return <div className="duo-top">
    <a className="duo-brand" href={pages[0][3]} aria-label="Exerfries home">
      <img src={brand.logo} alt=""/><img src={brand.wordmark} alt="Exerfries"/>
    </a>
    <div role="navigation" aria-label="Channel" className="duo-nav">
      {pages.map(([id, label, Icon, href]) =>
        <a className="ef-nav" key={id} href={href} aria-current={current===id?'page':undefined}>
          <Icon size={18} aria-hidden="true"/>{label}
        </a>)}
    </div>
    <div className="duo-user">{children}</div>
  </div>;
}

export function ChannelBanner({channel, avatar, status, title, description, artwork, children}) {
  const canvas=useRef(null);
  useLayoutEffect(()=>mountLeaderboardSky(canvas.current,false),[]);
  return <section className="duo-banner">
    <canvas ref={canvas} width="464" height="87" aria-hidden="true"/>
    <div className="duo-copy">
      <div className="duo-id">
        {avatar && <img alt="" src={avatar}/>}
        {channel && <span>@{channel}</span>}
        {status && <b>{status}</b>}
      </div>
      <h1 className="ef-title">{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </div>
    <div className="duo-art" aria-hidden="true">{artwork}</div>
  </section>;
}

// A subpage needs an actual provider. Never infer access from a URL or browser storage.
export function LiveHeader({channel, avatar, status, owed, completed, tabs, action}) {
  const inspector=mascot.rankingInspector;
  return <>
    <ChannelBanner channel={channel} avatar={avatar} status={status} title="Live control"
      artwork={<picture><source media="(prefers-reduced-motion: reduce)" srcSet={inspector.still}/>
        <img src={inspector.src} alt="" onError={e=>{if(e.target.getAttribute('src')!==inspector.still)e.target.src=inspector.still;}}/>
      </picture>}>
      <div className="duo-total"><Dumbbell size={18}/><strong>{owed?.toLocaleString() ?? '—'}</strong>
        {owed===1?'squat':'squats'} owed by you
        {completed!=null && <span>{completed.toLocaleString()} completed this stream</span>}
      </div>
    </ChannelBanner>
    <div className="duo-sections">
      {tabs?.revenge ? <div role="navigation" aria-label="Live control">
        <a className="ef-nav" aria-current={!tabs.active?'page':undefined} href={tabs.live}><Dumbbell size={18}/>Squat challenge</a>
        <a className="ef-nav" aria-current={tabs.active?'page':undefined} href={tabs.revenge}><Swords size={18}/>Revenge Mode</a>
      </div> : <h2 className="ef-heading">Squat challenge</h2>}
      {action}
    </div>
  </>;
}
