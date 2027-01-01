import {useState} from 'react';
import {calendarMonths, completedLabel} from '../../shared/reports/wrappedReport.js';
import {ActivityHeatmap} from './ActivityHeatmap.jsx';
import {Chevron} from './Chevron.jsx';
import {MonthDetails} from './MonthDetails.jsx';
import {Highlights} from './Highlights.jsx';

export function MonthlyReport({report,onDay}) {
  const months = calendarMonths(report.months);
  const [showAll,setShowAll] = useState(false);
  const [expanded,setExpanded] = useState(null);
  const visible = months.filter(month=>showAll || month.active);
  function toggle(month) { setExpanded(expanded===month.name ? null : month.name); }
  return <section className="wrapped-months" aria-label="Activity calendar">
    <div className="wrapped-heading">
      <h3>Activity calendar</h3>
      {months.some(m=>!m.active) && <button type="button" className="btn btn-text"
        aria-pressed={showAll} onClick={()=>setShowAll(!showAll)}>
        {showAll ? 'Show active months' : 'Show all months'}
      </button>}
    </div>
    <Highlights months={months} daily={report.daily}/>
    <ActivityHeatmap report={report} onDay={onDay}/>
    {!visible.length && <p>No activity in {report.year}.</p>}
    {visible.map(month=>{
      const open = expanded===month.name;
      return <div className="month-entry" key={month.name}>
        <button type="button" className="month-summary" aria-expanded={open}
          onClick={()=>toggle(month)}>
          <svg aria-hidden="true" className="history-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5h18v16H3zM7 2v5m10-5v5M3 10h18"/>
          </svg>
          <strong>{month.name}</strong>
          <span>{completedLabel(month.completed)}</span>
          <Chevron right expanded={open}/>
        </button>
        {open && <MonthDetails month={month} report={report}/>}
      </div>;
    })}
  </section>;
}
