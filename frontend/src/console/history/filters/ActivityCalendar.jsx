import {useEffect,useRef,useState} from 'react';
import {calendarDays,dateLabel,localDay,months} from '../../shared/reports/activityCalendar.js';

const pad = n=>String(n).padStart(2,'0');

export function ActivityCalendar({value,onSelect,timezone,loadDays}) {
  const today = localDay(timezone);
  const initial = value.day || value.week || value.month || today;
  const [year,setYear] = useState(value.year || Number(initial.slice(0,4)));
  const [month,setMonth] = useState(Number(initial.slice(5,7)));
  const [mode,setMode] = useState(value.month || value.year ? 'month' : 'day');
  const [years,setYears] = useState(null);
  const [activity,setActivity] = useState(null);
  const panel = useRef(null);
  const title = useRef(null);
  const showYears = years !== null;
  const byDay = mode==='day';
  const current = year+'-'+pad(month);
  const heading = showYears ? years+' – '+(years+11) : byDay ? months[month-1]+' '+year : year;
  const period = showYears ? 'years' : byDay ? 'month' : 'year';
  const days = activity?.year===year ? activity.days : [];

  useEffect(()=>{
    let active = true;
    loadDays(year).then(data=>{
      if (active) setActivity({year,days:data.days});
    }).catch(()=>{
      if (active) setActivity({year,days:[],failed:true});
    });
    return ()=>{active=false;};
  },[loadDays,year]);
  useEffect(()=>{panel.current.scrollIntoView({block:'nearest'});},[mode,showYears,month,year]);

  function move(step) {
    if (showYears) setYears(Math.max(2000,Math.min(2088,years+step*12)));
    else if (!byDay) setYear(year+step);
    else {
      const next = new Date(Date.UTC(year,month-1+step,1));
      setYear(next.getUTCFullYear());
      setMonth(next.getUTCMonth()+1);
    }
  }
  function pick(date) {
    onSelect({day:byDay ? date : '',month:byDay ? '' : date.slice(0,7)});
  }
  function arrows(step) {
    const disabled = showYears ? (step<0 ? years===2000 : years===2088)
      : step<0 ? year===2000 && (!byDay || month===1) : year===2099 && (!byDay || month===12);
    return <button type="button" aria-label={(step<0?'Previous ':'Next ')+period} disabled={disabled}
      onClick={()=>move(step)}>
      <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
        strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d={step<0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}/>
      </svg>
    </button>;
  }
  function navigate(event) {
    const columns = byDay && !showYears ? 7 : 3;
    const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key];
    if (!delta) return;
    event.preventDefault();
    const cells = Array.from(event.currentTarget.querySelectorAll('button'));
    cells[cells.indexOf(event.target)+delta]?.focus();
  }
  return <div ref={panel} className="date-options" role="group" aria-label="Filter by date">
    <div className="date-modes">
      {['day','month'].map(id=><button key={id} type="button" aria-pressed={mode===id}
        onClick={()=>{setMode(id);setYears(null);}}>{id==='day'?'Day':'Month'}</button>)}
    </div>
    <div className="date-nav">
      {arrows(-1)}
      <button ref={title} type="button" aria-expanded={showYears} title={showYears?'Back':'Choose year'}
        onClick={()=>setYears(showYears ? null : Math.min(2088,2000+12*Math.floor((year-2000)/12)))}>{heading}</button>
      {arrows(1)}
    </div>
    <div className="date-grid" data-days={byDay && !showYears} onKeyDown={navigate}>
      {showYears ? Array.from({length:12},(_,i)=>years+i).map(y=>
        <button key={y} type="button" aria-pressed={y===year}
          onClick={()=>{setYear(y);setYears(null);title.current.focus();}}>{y}</button>)
        : byDay ? <>
          {['Su','Mo','Tu','We','Th','Fr','Sa'].map(label=><span key={label}>{label}</span>)}
          {calendarDays(year,month).map((n,i)=>{
            if (!n) return <span key={'blank'+i}/>;
            const day = current+'-'+pad(n);
            const marked = days.includes(day);
            return <button key={day} type="button" aria-pressed={value.day===day} data-active={marked}
              aria-current={today===day ? 'date' : undefined} aria-label={dateLabel({day})+(marked?', has activity':'')}
              onClick={()=>pick(day)}>{n}</button>;
          })}
        </> : months.map((name,i)=>{
          const key = year+'-'+pad(i+1);
          const marked = days.some(day=>day.startsWith(key));
          return <button key={key} type="button" aria-pressed={value.month===key} data-active={marked}
            aria-label={name+' '+year+(marked?', has activity':'')} onClick={()=>pick(key)}>{name.slice(0,3)}</button>;
        })}
    </div>
    {activity?.year===year && activity.failed && <small role="status">Activity markers unavailable</small>}
    <div className="date-shortcuts">
      <button type="button" onClick={()=>onSelect({day:'',month:''})}>All dates</button>
      <button type="button" onClick={()=>pick(today)}>{byDay?'Today':'This month'}</button>
    </div>
  </div>;
}
