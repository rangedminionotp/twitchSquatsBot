import {Fragment, useLayoutEffect, useRef} from 'react';
import {SupporterAvatar} from '../../../shared/avatars/SupporterAvatar.jsx';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {activityZoneLabel} from '../../shared/reports/activityCalendar.js';
import {signedCount} from '../../shared/reports/wrappedReport.js';
import {activityDescription} from './boardActivity.js';
import {Day} from './Day.jsx';

export function Feed({page,offset}) {
  const {entries,timezone,today} = page;
  const zone = activityZoneLabel(timezone);
  const clock = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:timezone});
  const previous = useRef(null);
  const feed = useRef(null);
  useLayoutEffect(()=>{
    const known = previous.current;
    previous.current = new Set(entries.map(row=>row.key));
    if (!known || offset || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const row of feed.current.querySelectorAll('[data-event]')) {
      if (!known.has(row.dataset.event)) row.animate([
        {opacity:.45,backgroundColor:'var(--selected)'}, {opacity:1,backgroundColor:'transparent'},
      ],{duration:900});
    }
  },[entries,offset]);
  return <div ref={feed}>
    <div className="board-columns board-head">
      <span title={zone.full}>Time ({zone.short})</span><span>Who</span><span>Activity</span><span>Squats</span>
    </div>
    {entries.map((row,i)=>{
      const {text,icon} = activityDescription(row);
      const date = new Date(row.created*1000);
      return <Fragment key={row.key}>
        {entries[i-1]?.day!==row.day && <Day day={row.day} today={today}/>}
        <div className="board-columns board-event" data-group={row.category} data-event={row.key}>
          <time dateTime={date.toISOString()} title={zone.full}>{clock.format(date)}<small> {zone.short}</small></time>
          <SupporterAvatar person={row}/>
          <div className="board-viewer"><b title={row.viewer}>{row.viewer}</b>
            {row.streamer && <span>Streamer</span>}{row.system && <span>System</span>}
          </div>
          <span className="board-action"><Icon name={icon}/>{text}</span>
          <strong>{signedCount(Math.abs(row.amount),row.amount<0)}</strong>
        </div>
      </Fragment>;
    })}
  </div>;
}
