import copy from '../../../resourceProvider/console/StreamSupportView.js';
import {supporterArt} from '../../local/data.js';

export function SupporterRow({group, avatar}) {
  const expandable = group.events.length > 1;
  const Header = expandable ? 'summary' : 'div';
  const header = <Header className={`support-viewer-header${expandable ? '' : ' support-viewer-static'}`}>
    <span className="support-avatar" aria-hidden="true">{Array.from(group.viewer)[0].toUpperCase()}{avatar && <img key={avatar} src={avatar} alt="" referrerPolicy="no-referrer" hidden onLoad={event => { event.currentTarget.hidden = false; }}/>}</span>
    <span className="support-viewer-name"><strong>{group.viewer}</strong>{group.topSupporter && <small className="support-rank support-rank-gold"><svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true"><path d={supporterArt.crown}/></svg>{copy.firstPlaceLabel}</small>}</span>
    <span className="support-summary-label">{group.events.map(event => event.label).join(' · ')}</span><strong className="support-added">{copy.symbol}{group.added}</strong>
    {expandable && <svg className="support-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d={supporterArt.chevron}/></svg>}
  </Header>;
  return <li>{expandable ? <details>{header}
    <ul className="support-events">{group.events.map(event => <li key={event.key}><span className="support-event-label"><svg aria-hidden="true" viewBox="0 0 24 24"><path d={event.iconPath}/></svg>{event.label}</span><span>{copy.symbol}{event.added}</span></li>)}</ul>
  </details> : header}</li>;
}
