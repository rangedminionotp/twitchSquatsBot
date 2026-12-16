import {useMemo, useRef, useState, useLayoutEffect} from 'react';
import {months} from './activityCalendar.js';
import {activityGrid, completedLabel} from './wrappedReport.js';

const moves = {ArrowLeft:-7, ArrowRight:7, ArrowUp:-1, ArrowDown:1};
const ranges = ['0', '1–9', '10–24', '25–49', '50+'];
const format = new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});

export function ActivityHeatmap({year,daily}) {
  const {days,weeks} = useMemo(()=>{
    const grid = activityGrid(year,daily);
    for (const date of grid.days) {
      date.label = format.format(new Date(date.day))+' · '+completedLabel(date.reps);
    }
    return grid;
  },[year,daily]);
  const scroll = useRef(null);
  const grid = useRef(null);
  const [cursor,setCursor] = useState(()=>Math.max(0,days.findLastIndex(d=>d.reps>0)));
  const [tip,setTip] = useState(null);
  useLayoutEffect(()=>{
    const active = grid.current.querySelector('[tabindex="0"]');
    scroll.current.scrollLeft = active.offsetLeft - scroll.current.clientWidth/2;
  },[year]);

  function describe(target) {
    const box = target.getBoundingClientRect();
    const frame = scroll.current.getBoundingClientRect();
    setTip({text:target.getAttribute('aria-label'), x:box.left-frame.left+box.width/2, y:box.top-frame.top});
  }
  function move(event,index) {
    if (event.key==='Escape') return setTip(null);
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = grid.current.querySelector('[data-index="'+(index+delta)+'"]');
    next?.focus();
  }

  return <div className="rep-map" role="group" aria-label={'Daily squats completed in '+year}>
    <div className="rep-scroll" ref={scroll} onScroll={()=>setTip(null)}>
      <div className="rep-grid" ref={grid} style={{'--weeks':weeks}}>
        {days.filter(d=>d.monthStart).map((d,i)=>
          <span key={d.day} style={{gridColumn:d.week+1,gridRow:1}}>{months[i].slice(0,3)}</span>)}
        {['Mon','Wed','Fri'].map((label,i)=>
          <span key={label} className="rep-weekday" style={{gridRow:(3+i*2)+' / span 1'}}>{label}</span>)}
        {days.map(({day,week,weekday,label,level},i)=>
          <button key={day} type="button" className="rep-pixel" data-level={level} data-index={i}
            style={{gridColumn:week+1,gridRow:weekday+2}} tabIndex={cursor===i ? 0 : -1}
            aria-label={label}
            onPointerEnter={event=>describe(event.currentTarget)} onPointerLeave={()=>setTip(null)}
            onFocus={event=>{setCursor(i);describe(event.currentTarget);}} onBlur={()=>setTip(null)}
            onClick={event=>describe(event.currentTarget)} onKeyDown={event=>move(event,i)}/>)}
      </div>
    </div>
    {tip && <span className="rep-tip" aria-hidden="true"
      style={{left:'clamp(0px, '+tip.x+'px - var(--tip-width) / 2, 100% - var(--tip-width))',top:tip.y}}>{tip.text}</span>}
    <div className="rep-legend">Less
      {ranges.map((range,i)=><span key={i} className="rep-pixel" data-level={i} title={range+' squats'}/>)}
      More
    </div>
  </div>;
}
