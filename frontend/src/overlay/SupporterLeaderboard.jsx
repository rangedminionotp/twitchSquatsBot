import copy from '../resourceProvider/SupporterLeaderboard.js';
import {supporterArt} from '../../../static/control/js/state.js';

export function SupporterLeaderboard({supporters, live, period = live ? copy.livePeriodLabel : copy.previousPeriodLabel}) {
  return <section className="broadcast-leaders">
    <header><h2>{copy.title}</h2><span>{period}</span></header>
    <ol>{supporters.map((entry, index) => <li key={index}>
      <span className="broadcast-rank" aria-label={copy.rankLabel(index + 1)}>{index === 0
        ? <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true"><path d={supporterArt.crown}/></svg>
        : index + 1}</span>
      <span className="broadcast-viewer">{entry.viewer}</span><strong>{copy.positiveSign}{entry.added}</strong>
    </li>)}</ol>
  </section>;
}
