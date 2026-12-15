import copy from '../resourceProvider/SupporterLeaderboard.js';
import {supporterArt, supportIconPath} from '../../../static/control/js/state.js';

const supportIcons = {sub:'subs', resub:'subs', gift:'gift_subs', bits:'bits', donation:'donation'};

function SupportDetail({support}) {
  const label = copy.supportLabel(support);
  if (!label) return null;
  return <small className="broadcast-support-detail">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={supportIconPath(supportIcons[support.kind])}/></svg>
    {label}
  </small>;
}

export function SupporterLeaderboard({supporters, live, period = live ? copy.livePeriodLabel : copy.previousPeriodLabel, latest = false}) {
  return <section className="broadcast-leaders" data-latest={latest}>
    <header><h2>{latest ? copy.latestTitle : copy.title}</h2>{period && <span>{period}</span>}</header>
    <ol>{supporters.map((entry, index) => <li key={index}>
      {!latest && <span className="broadcast-rank" aria-label={copy.rankLabel(index + 1)}>{index === 0
        ? <svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true"><path d={supporterArt.crown}/></svg>
        : index + 1}</span>}
      <span className="broadcast-supporter-name">
        <span className="broadcast-viewer">{entry.viewer}</span>
        {latest ? entry.support && <SupportDetail support={entry.support}/>
          : entry.contributions?.map(support => <SupportDetail key={`${support.kind}:${support.currency ?? ''}`} support={support}/>)}
      </span>
      <strong>{copy.positiveSign}{entry.added}</strong>
    </li>)}</ol>
  </section>;
}
