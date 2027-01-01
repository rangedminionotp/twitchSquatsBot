import {repLabel} from './activityReason.js';
import {ViewerAvatar} from '../../../shared/avatars/ViewerAvatar.jsx';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

const setStatus = {active:'In progress',paused:'Paused',stopped:'Ended early',completed:'Completed'};

export function SetRow({item, date, clock, avatar}) {
  return <div className="event-row">
    <time dateTime={date.toISOString()}>{clock.format(date)}</time>
    <span className="event-profile">
      <ViewerAvatar avatar={avatar}/><strong className="event-viewer">You</strong>
    </span>
    <span className="event-action"><Icon name="sets"/>
      <span className="event-caption">
        {item.number ? <><span>Set {item.number}</span>
          {setStatus[item.status] && <span className="set-status">{setStatus[item.status]}</span>}
          {item.split && <small>Spans midnight{item.set_reps != null &&
            ' · '+repLabel(item.set_reps,item.target)+' total'}</small>}</>
          : <><span>Squats completed</span><small>Set details unavailable</small></>}
      </span>
    </span>
    <b className="set-reps" data-change={item.status==='completed' ? 'completed' : 'progress'}>
      {repLabel(item.reps,item.split ? null : item.target)}
      {item.split && <small>on this day</small>}
    </b>
  </div>;
}
