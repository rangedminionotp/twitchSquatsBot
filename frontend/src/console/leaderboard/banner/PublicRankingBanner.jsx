import {useLayoutEffect, useRef} from 'react';
import {mountLeaderboardSky} from './leaderboardSky.js';
import {RankingCat} from './RankingCat.jsx';
import {SupporterAvatar} from '../../../shared/avatars/SupporterAvatar.jsx';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

export function PublicRankingBanner({channel, summary, metric, action}) {
  const canvas = useRef(null);
  const feeders = metric==='forgiven';
  useLayoutEffect(()=>mountLeaderboardSky(canvas.current,feeders),[feeders]);
  return <header className="ranking-banner">
    <canvas ref={canvas} width="464" height="87" aria-hidden="true"/>
    <div className="ranking-channel">{channel?.login && <>
      <SupporterAvatar person={channel}/>
      <span className="ranking-handle" title={'@'+channel.login}>@{channel.login}</span>
    </>}</div>
    <div className="banner-heading"><h1>Leaderboard</h1>{action}</div>
    <div className="ranking-summary">
      <span aria-live="polite"><b>{summary?.supporters?.toLocaleString('en-US') ?? '—'}</b> {summary?.supporters===1?'supporter':'supporters'}</span>
      {metric!=='activity' && (!summary || summary.squats!=null) &&
        <span><b>{summary?.squats?.toLocaleString('en-US') ?? '—'}</b> {summary?.squats===1?'squat':'squats'} {metric}</span>}
      <span className="ranking-owed" aria-live="polite" aria-atomic="true">
        <Icon name="sets"/><b>{channel?.owed?.toLocaleString('en-US') ?? '—'}</b> currently owed
      </span>
    </div>
    <RankingCat pose={metric}/>
  </header>;
}
