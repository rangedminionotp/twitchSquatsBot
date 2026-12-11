import {useState} from 'react';
import {supporterArt, supporterSummary} from './data.js';
import {useSupporterAvatars} from './useSupporterAvatars.js';

function SupporterRow({group, avatar}) {
  const expandable = group.events.length > 1;
  const Header = expandable ? 'summary' : 'div';
  const header = <Header className={`support-viewer-header${expandable ? '' : ' support-viewer-static'}`}>
    <span className="support-avatar" aria-hidden="true">{Array.from(group.viewer)[0].toUpperCase()}{avatar && <img key={avatar} src={avatar} alt="" referrerPolicy="no-referrer" hidden onLoad={event => { event.currentTarget.hidden = false; }}/>}</span>
    <span className="support-viewer-name"><strong>{group.viewer}</strong>{group.topSupporter && <small className="support-rank support-rank-gold"><svg viewBox="0 0 20 20" shapeRendering="crispEdges" aria-hidden="true"><path d={supporterArt.crown}/></svg>Top supporter</small>}</span>
    <span className="support-summary-label">{group.events.map(event => event.label).join(' · ')}</span><strong className="support-added">+{group.added}</strong>
    {expandable && <svg className="support-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d={supporterArt.chevron}/></svg>}
  </Header>;
  return <li>{expandable ? <details>{header}
    <ul className="support-events">{group.events.map(event => <li key={event.key}><span className="support-event-label"><svg aria-hidden="true" viewBox="0 0 24 24"><path d={event.iconPath}/></svg>{event.label}</span><span>+{event.added}</span></li>)}</ul>
  </details> : header}</li>;
}

export function StreamSupportView({viewers, added}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? viewers : viewers.slice(0, 5);
  const avatars = useSupporterAvatars(visible);
  return <section className="stream-support-section" id="sessionSupport" aria-labelledby="streamSupportHeading">
    <div className="support-section-header"><h3 id="streamSupportHeading">Stream supporters</h3><p className="hint">{supporterSummary(viewers.length, added)}</p></div>
    {!viewers.length ? <p className="hint">No support added in this stream yet.</p> : <ul className="stream-support-rows" id="sessionSupportRows" aria-label="Support by viewer">
      {visible.map(group => <SupporterRow key={group.key} group={group} avatar={avatars[group.twitchUserId]}/>)}
    </ul>}
    {viewers.length > 5 && <button type="button" className="btn btn-text support-view-all" aria-expanded={showAll} aria-controls="sessionSupportRows" onClick={() => setShowAll(value => !value)}>{showAll ? 'Show top five' : 'View all'}</button>}
  </section>;
}
