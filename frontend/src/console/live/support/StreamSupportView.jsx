import copy from '../../../resourceProvider/console/StreamSupportView.js';
import {useState} from 'react';
import {supporterSummary} from '../../local/data.js';
import {useSupporterAvatars} from './useSupporterAvatars.js';
import {SupporterRow} from './SupporterRow.jsx';

export function StreamSupportView({viewers, added}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? viewers : viewers.slice(0, 5);
  const avatars = useSupporterAvatars(visible);
  return <section className="stream-support-section" id="sessionSupport" aria-labelledby="streamSupportHeading">
    <div className="support-section-header"><h3 id="streamSupportHeading">{copy.title}</h3><p className="hint">{supporterSummary(viewers.length, added)}</p></div>
    {!viewers.length ? <p className="hint">{copy.emptyState}</p> : <ul className="stream-support-rows" id="sessionSupportRows" aria-label={copy.listLabel}>
      {visible.map(group => <SupporterRow key={group.key} group={group} avatar={avatars[group.twitchUserId]}/>)}
    </ul>}
    {viewers.length > 5 && <button type="button" className="btn btn-text support-view-all" aria-expanded={showAll} aria-controls="sessionSupportRows" onClick={() => setShowAll(value => !value)}>{showAll ? copy.collapseButton : copy.expandButton}</button>}
  </section>;
}
