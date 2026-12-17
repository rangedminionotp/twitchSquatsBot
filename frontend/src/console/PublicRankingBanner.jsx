import {useLayoutEffect, useRef} from 'react';
import {mountLeaderboardSky} from './leaderboardSky.js';
import {RankingCat} from './RankingCat.jsx';

export function PublicRankingBanner({channel, summary, metric}) {
  const canvas = useRef(null);
  const feeders = metric==='forgiven';
  useLayoutEffect(()=>mountLeaderboardSky(canvas.current,feeders),[feeders]);
  return <header className="ranking-banner">
    <canvas ref={canvas} width="464" height="87" aria-hidden="true"/>
    <div className="ranking-channel">{channel && <>
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fillRule="evenodd"
        d="M4 1h19v14l-6 6h-5l-3 3H6v-3H1V6zm2 2v14h4v3l3-3h4l4-4V3zm5 3h2v6h-2zm5 0h2v6h-2z"/></svg>
      @{channel}
    </>}</div>
    <h1>Leaderboard</h1>
    <div className="ranking-summary">{summary && <>
      <span><b>{summary.supporters.toLocaleString('en-US')}</b> {summary.supporters===1?'supporter':'supporters'}</span>
      <span><b>{summary.squats.toLocaleString('en-US')}</b> {summary.squats===1?'squat':'squats'} {metric}</span>
    </>}</div>
    <RankingCat pose={metric}/>
  </header>;
}
