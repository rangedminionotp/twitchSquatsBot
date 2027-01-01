import {ActivityCalendar} from './ActivityCalendar.jsx';
import {useFilterPopup} from '../../shared/useFilterPopup.js';
import {dateLabel} from '../../shared/reports/activityCalendar.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';

export function DateFilter({value, onChange, timezone, loadDays}) {
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  return <div ref={picker} className="activity-dates"
    onBlur={event=>{if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}
    onKeyDown={event=>{if (event.key === 'Escape') close();}}>
    <button type="button" className="control" ref={trigger} aria-expanded={open}
      onClick={()=>setOpen(!open)}><Icon name="calendar"/><span>{dateLabel(value)}</span><Icon name="down"/></button>
    {open && <ActivityCalendar key={timezone} timezone={timezone} loadDays={loadDays} value={value}
      onSelect={date=>{onChange(date);close();}}/>}
  </div>;
}
