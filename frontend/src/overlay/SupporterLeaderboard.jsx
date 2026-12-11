import {supporterArt} from '../../../static/control/js/state.js';

export function SupporterLeaderboard({supporters, live}) {
  return <section className="broadcast-leaders">
    <header><h2>Top supporters</h2><span>{live ? 'This stream' : 'Latest stream'}</span></header>
    <ol>{supporters.map((entry, index) => <li key={entry.viewer}>
      <span className="broadcast-rank" aria-label={`Rank ${index + 1}`}>{index === 0
        ? <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true"><path d={supporterArt.crown}/></svg>
        : index + 1}</span>
      <span className="broadcast-viewer">{entry.viewer}</span><strong>+{entry.added}</strong>
    </li>)}</ol>
  </section>;
}
