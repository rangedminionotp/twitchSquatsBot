import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {activityDayLabel, dateLabel} from '../../shared/reports/activityCalendar.js';

export function Day({day,today}) {
  const {primary,secondary} = activityDayLabel(day,today);
  const relative = primary==='Today' || primary==='Yesterday';
  const date = relative ? (day.slice(0,4)===today.slice(0,4) ? secondary : dateLabel({day})) : primary;
  return <h2 className="board-day"><Icon name="calendar"/>{relative ? primary : secondary}<span>· {date}</span></h2>;
}
