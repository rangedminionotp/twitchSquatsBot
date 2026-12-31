import {Fragment, useId, useLayoutEffect, useRef} from 'react';
import {CirclePlus, CircleCheck, ChartNoAxesColumn} from 'lucide-react';
import {SupporterAvatar} from './SupporterAvatar.jsx';
import {Icon} from './HistoryIcon.jsx';
import {activityDayLabel, activityZoneLabel, dateLabel} from './activityCalendar.js';
import {Pagination} from './Pagination.jsx';
import {signedCount} from './wrappedReport.js';
import {activityDescription,trendPath} from './boardActivity.js';

const cards = [
  ['added','Added',CirclePlus], ['completed','Completed',CircleCheck],
  ['forgiven','Forgiven',()=> <Icon name="fries"/>], ['net','Net change',ChartNoAxesColumn],
];

function Trend({values}) {
  const id = useId();
  const path = trendPath(values);
  if (!path) return null;
  return <svg className="board-trend" aria-hidden="true" viewBox="0 0 96 36" preserveAspectRatio="none">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".32"/>
      <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <path d={path+' L96 36 H0Z'} fill={'url(#'+id+')'}/>
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  </svg>;
}

function Summary({summary,category,onCategory}) {
  return <div className="board-stats" role="group" aria-label="Filter activity">
    {cards.map(([key,label,Symbol])=>{
      const value = summary?.[key];
      const selected = key===category;
      const text = value==null ? '—' : ['added','net'].includes(key)
        ? signedCount(Math.abs(value),value<0) : value.toLocaleString('en-US');
      return <button key={key} type="button" data-group={key}
        aria-pressed={key==='net' ? undefined : selected}
        title={key==='net' ? 'Show all activity types' : 'Filter by '+label}
        onClick={()=>onCategory(selected || key==='net' ? 'all' : key)}>
        <span><Symbol aria-hidden="true"/>{label}</span>
        <span><strong className={text.length>7 ? 'long-stat' : undefined}>{text}</strong>
          <Trend values={summary?.trends[key]}/></span>
      </button>;
    })}
  </div>;
}

function Day({day,today}) {
  const {primary,secondary} = activityDayLabel(day,today);
  const relative = primary==='Today' || primary==='Yesterday';
  const date = relative ? (day.slice(0,4)===today.slice(0,4) ? secondary : dateLabel({day})) : primary;
  return <h2 className="board-day"><Icon name="calendar"/>{relative ? primary : secondary}<span>· {date}</span></h2>;
}

function Feed({page,offset}) {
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

export function BoardActivity({page,filters,list,error,onCategory,onPage,retry}) {
  const {category='all',offset,search} = filters;
  const summary = page?.summary;
  const limited = summary?.deducted!=null && summary.deducted!==summary.completed;
  return <section className="board-activity" aria-label="Activity">
    <Summary summary={summary} category={category} onCategory={onCategory}/>
    {category!=='all' && <div className="board-filter">
      {cards.find(([key])=>key===category)[1]} only
      <button type="button" onClick={()=>onCategory('all')}>Clear filter <Icon name="close"/></button>
    </div>}
    {limited && <p className="board-note">{summary.deducted.toLocaleString('en-US')} of {summary.completed.toLocaleString('en-US')} reps reduced squats owed. Reps at zero still count toward Completed.</p>}
    <div className="board-feed" ref={list} tabIndex={-1} role="region" aria-label="Activity feed">
      {error && <p role="alert">{page ? 'Couldn’t refresh activity.' : 'Couldn’t load activity.'}
        <button type="button" className="btn btn-text" onClick={retry}>Retry</button>
      </p>}
      {page?.pending && <p role="status">Activity has changed. <button className="btn btn-text" type="button" onClick={retry}>Update this page</button></p>}
      {!page ? !error && <p role="status">Loading activity…</p> :
        !page.total ? <p role="status">{search ? 'No matching activity for this viewer.' : 'No activity in this period.'}</p> :
        <Feed page={page} offset={offset}/>}
      {page && <Pagination total={page.total} offset={offset} unit="events" onChange={onPage}/>}
    </div>
    <p className="board-note">Net change = Added − Completed − Forgiven{summary?.system ? ' + System ('+signedCount(summary.system)+')' : ''}. This excludes private adjustments and can differ from the change in squats owed.</p>
  </section>;
}
