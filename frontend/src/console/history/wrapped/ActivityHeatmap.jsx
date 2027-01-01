import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {localDay} from '../../shared/reports/activityCalendar.js';
import {calendarGroups, heatRanges} from '../../shared/reports/wrappedReport.js';

const moves = {ArrowLeft:-7, ArrowRight:7, ArrowUp:-1, ArrowDown:1};

export function ActivityHeatmap({report,onDay}) {
  const groups = useMemo(()=>calendarGroups(report),[report]);
  const today = localDay(report.timezone);
  const grid = useRef(null);
  const [cursor,setCursor] = useState(()=>{
    const days = groups.flatMap(group=>group.days);
    return days.find(d=>d.day===today)?.day || days.findLast(d=>d.level>0)?.day || days[0].day;
  });
  const [tip,setTip] = useState(null);

  useLayoutEffect(()=>{
    const area = grid.current;
    const selected = area.querySelector('[tabindex="0"]');
    area.scrollLeft = selected.getBoundingClientRect().left-area.getBoundingClientRect().left-area.clientWidth/2;
  },[report.year]);

  function describe(target,date) {
    const cell = target.getBoundingClientRect();
    const frame = grid.current.getBoundingClientRect();
    setTip({date, x:cell.left-frame.left+cell.width/2, y:cell.top-frame.top});
  }
  function move(event,day) {
    if (event.key==='Escape') return setTip(null);
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = new Date(day);
    next.setUTCDate(next.getUTCDate()+delta);
    grid.current.querySelector('[data-day="'+next.toISOString().slice(0,10)+'"]')?.focus();
  }

  const columns = groups.reduce((sum,group)=>sum+group.days.at(-1).week+1,0);
  return <div className="rep-map" style={{'--columns':columns}}>
    <div className="rep-scroll" ref={grid} onScroll={()=>setTip(null)}
      role="group" aria-label={'Daily squats completed in '+report.year}>
      <div className="rep-weekdays" aria-hidden="true">
        {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day=><span key={day}>{day}</span>)}
      </div>
      {groups.map(({name,days})=><div className="rep-month" key={name}
        style={{gridTemplateColumns:'repeat('+(days.at(-1).week+1)+',var(--cell))'}}>
        <span>{name}</span>
        {days.map(date=><button key={date.day} type="button" className="rep-pixel"
          data-day={date.day} data-level={date.level} aria-current={date.day===today ? 'date' : undefined}
          aria-label={[date.label,date.completed,date.changes,'View activity'].join(' · ')}
          style={{gridColumn:date.week+1,gridRow:date.weekday+2}}
          tabIndex={cursor===date.day ? 0 : -1}
          onPointerEnter={event=>describe(event.currentTarget,date)} onPointerLeave={()=>setTip(null)}
          onFocus={event=>{setCursor(date.day);describe(event.currentTarget,date);}}
          onKeyDown={event=>move(event,date.day)} onBlur={()=>setTip(null)} onClick={()=>onDay(date.day)}/>)}
      </div>)}
    </div>
    {tip && <div className="rep-tip" aria-hidden="true"
      style={{left:'clamp(0px, '+tip.x+'px - var(--tip-width) / 2, 100% - var(--tip-width))',top:tip.y}}>
      <strong>{tip.date.label}</strong><span>{tip.date.completed}</span><span>{tip.date.changes}</span>
    </div>}
    <div className="rep-legend">
      {heatRanges.map((range,i)=><span key={range}><i className="rep-pixel" data-level={i}/>{range}</span>)}
    </div>
  </div>;
}
