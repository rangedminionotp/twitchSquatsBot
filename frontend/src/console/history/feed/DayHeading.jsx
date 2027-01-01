import {activityDayLabel} from '../../shared/reports/activityCalendar.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

export function DayHeading({day,today}) {
  const {primary,secondary} = activityDayLabel(day,today);
  return <h4 className="event-day"><Icon name="calendar"/>
    <time dateTime={day}>{primary} <span>· {secondary}</span></time>
  </h4>;
}
