import {useEffect, useMemo, useState} from 'react';
import {activityZoneLabel, channelDayFormatter} from '../../shared/reports/activityCalendar.js';
import {repLabel} from './activityReason.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {EventRow} from './EventRow.jsx';
import {SetRow} from './SetRow.jsx';
import {DayHeading} from './DayHeading.jsx';

export function EventList({entries, timezone, onViewer, avatar, workout, setsOnly, onToggleSets}) {
  const dayKey = useMemo(()=>channelDayFormatter(timezone),[timezone]);
  const [today,setToday] = useState(()=>dayKey(new Date()));
  useEffect(()=>{
    const refresh = ()=>setToday(dayKey(new Date()));
    refresh();
    const timer = setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[dayKey]);
  if (!entries.length) return null;
  const zone = activityZoneLabel(timezone);
  const clock = new Intl.DateTimeFormat('en-GB', {timeZone:timezone, hour:'2-digit', minute:'2-digit', second:'2-digit'});
  let previous;
  return <div className="event-list">
    <div className="event-columns">
      <span title={zone.full+' ('+timezone+')'}>Time ({zone.short})</span>
      <span>Who</span><span>Event</span><span>Squats</span>
    </div>
    {entries.map(item => {
      const date = new Date(item.created * 1000);
      const day = dayKey(date);
      const showHeading = previous !== day;
      previous = day;
      return <div key={item.id}>
        {showHeading && <>
          <DayHeading day={day} today={today}/>
          {workout?.reps > 0 && <div className="workout-summary">
            <Icon name="sets"/>
            <strong>{!workout.ungrouped && (workout.sets===1 ? '1 set · ' : workout.sets+' sets · ')}
              {repLabel(workout.reps)}</strong>
            <button type="button" onClick={onToggleSets}>{setsOnly ? 'Show all events' : 'Show sets only'}</button>
          </div>}
        </>}
        {item.source==='sets' ? <SetRow item={item} date={date} clock={clock} avatar={avatar}/>
          : <EventRow item={item} date={date} clock={clock} timezone={timezone} onViewer={onViewer}/>}
      </div>;
    })}
  </div>;
}
