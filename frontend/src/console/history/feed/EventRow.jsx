import {useState} from 'react';
import {subscriptionTenure} from '../../shared/reports/contributionLabel.js';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {activityReason, eventIcon} from './activityReason.js';
import {ViewerAvatar} from '../../../shared/avatars/ViewerAvatar.jsx';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {EventDetails} from './EventDetails.jsx';

export function EventRow({item, date, clock, timezone, onViewer}) {
  const [open,setOpen] = useState(false);
  const type = item.amount > 0 ? 'added' : item.amount < 0 ? 'forgiven' : 'skipped';
  const {note,bonus} = activityReason(item);
  const name = item.source==='manual-adjustment' ? 'You' : item.viewer || 'Unknown';
  const profile = <><ViewerAvatar avatar={item.avatar} viewerRef={item.viewer_ref} anonymous={item.anonymous}/>
    <strong className="event-viewer">{name}</strong></>;
  return <div className="event-record" data-open={open}><div className="event-row">
    <time dateTime={date.toISOString()}>{clock.format(date)}</time>
    {item.viewer_ref && item.viewer ? <button type="button" className="event-profile"
      aria-label={'View activity for '+name} onClick={()=>onViewer(item)}>{profile}</button>
      : <span className="event-profile">{profile}</span>}
    <button type="button" className="event-action" aria-expanded={open}
      onClick={()=>setOpen(!open)}><Icon name={eventIcon(item)}/>
      <span className="event-caption">
        <span>{item.event}</span>
        {item.details?.subscription_months > 0 && <small>{subscriptionTenure(item.details.subscription_months)}</small>}
        {bonus > 0 && <span className="event-bonus"><Icon name="sparkle"/>{signedCount(bonus)} bonus</span>}
        {note && <small>{note}</small>}
      </span>
    </button>
    <b data-change={type}>{signedCount(Math.abs(item.amount), item.amount < 0)}<Icon name="down"/></b>
  </div>
    {open && <EventDetails item={item} timezone={timezone}/>}
  </div>;
}
