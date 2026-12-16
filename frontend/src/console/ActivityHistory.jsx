import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityCalendar} from './ActivityCalendar.jsx';
import {dateLabel} from './activityCalendar.js';
import {signedCount} from './wrappedReport.js';
import {Wrapped} from './Wrapped.jsx';
import {activityCalculation, activityReason, eventIcon} from './activityReason.js';
import {ViewerAvatar} from '../ViewerAvatar.jsx';
import {supportIconPath} from '../../../static/control/js/state.js';

const recentCount = 5;
const dateStyle = {year:'numeric', month:'short', day:'numeric'};
const icons = {
  activity:'M3 17l6-7 4 4 8-9m-6 0h6v6',
  star:supportIconPath('subs'), gift:supportIconPath('gift_subs'), tip:supportIconPath('donation'),
  bits:'M2 9l5-6h10l5 6-10 12zM2 9h20M10 3 8 9l4 12 4-12-2-6',
  ticket:'M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6z',
  fries:'M3 9h4a6 6 0 0 0 10 0h4l-2 12H5zM6 9 5 3m5 8V2m4 9V4m4 5 1-7',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  filters:'M2 6h4m6 0h10M2 18h10m6 0h4M6 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0m6 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  calendar:'M3 5h18v16H3zM7 2v5m10-5v5M3 10h18',
  down:'M5 9l7 7 7-7',
  manual:'M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  added:'M12 5v14M5 12h14',
  forgiven:'M5 12h14',
  skipped:'M5 9h14M5 15h14',
  check:'M4 12l5 5L20 6',
  sparkle:'M12 2q1 9 10 10-9 1-10 10Q11 13 2 12 11 11 12 2Z',
};

function Icon({name}) {
  return <svg className={'history-icon icon-'+name} aria-hidden="true" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]}/>
  </svg>;
}

const eventGroups = [
  {label:'Viewer action', options:[
    ['subs','Subs & resubs','star'], ['gifts','Gift subs','gift'], ['bits','Bits','bits'],
    ['points','Channel Points','ticket'], ['tips','Tips','tip'], ['manual','Manual entries','manual'],
  ]},
  {label:'Result', options:[
    ['added','Added','added'], ['forgiven','Forgiven','forgiven'], ['skipped','No change','skipped'],
  ]},
];
const eventOptions = eventGroups.flatMap(group=>group.options);

function EventFilter({value,onChange}) {
  const selected = value.length === 1 && eventOptions.find(([key])=>key===value[0]);
  const label = selected ? selected[1] : value.length ? value.length+' selected' : 'All events';
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  const menu = useRef(null);
  useEffect(()=>{
    if (open) menu.current.scrollIntoView({block:'nearest'});
  },[open]);
  function toggle(key) {
    onChange(value.includes(key) ? value.filter(k=>k!==key) : [...value,key]);
  }
  function navigate(event) {
    if (event.key==='Escape') return close();
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) return setOpen(true);
    const options = Array.from(picker.current.querySelectorAll('.event-option'));
    const index = options.indexOf(event.target);
    const next = event.key==='Home' ? 0 : event.key==='End' ? options.length-1 :
      event.key==='ArrowDown' ? (index+1)%options.length : index<=0 ? options.length-1 : index-1;
    options[next].focus();
  }
  return <div ref={picker} className="event-kind" onKeyDown={navigate}
    onBlur={e=>{if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}>
    <button type="button" className="control" ref={trigger} aria-expanded={open}
      aria-label={'Activity type, '+label} title={label} onClick={()=>setOpen(!open)}>
      <Icon name={selected ? selected[2] : 'filters'}/><span>{label}</span><Icon name="down"/>
    </button>
    {open && <div className="event-options" role="group" aria-label="Activity type" ref={menu}>
      <button type="button" className="event-option" aria-pressed={!value.length}
        onClick={()=>onChange([])}>
        <Icon name="filters"/>All events{!value.length && <Icon name="check"/>}
      </button>
      {eventGroups.map(group=><div key={group.label} role="group" aria-label={group.label}>
        <div className="event-group-title">{group.label}</div>
        {group.options.map(([key,text,icon])=><button key={key} type="button" className="event-option"
          aria-pressed={value.includes(key)} onClick={()=>toggle(key)}>
          <Icon name={icon}/>{text}
          <span className="event-check">{value.includes(key) && <Icon name="check"/>}</span>
        </button>)}
      </div>)}
      <div className="event-footer"><button type="button" className="btn btn-secondary" onClick={close}>Done</button></div>
    </div>}
  </div>;
}

function useFilterPopup() {
  const [open, setOpen] = useState(false);
  const picker = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!picker.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current.focus();
  }
  return {open,setOpen,picker,trigger,close};
}

function DateFilter({value, onChange, timezone, loadDays}) {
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

function EventRow({item, date, clock, onViewer}) {
  const [open,setOpen] = useState(false);
  const type = item.amount > 0 ? 'added' : item.amount < 0 ? 'forgiven' : 'skipped';
  const {note,detail} = activityReason(item);
  const math = activityCalculation(item);
  const name = item.viewer || 'Not recorded';
  const profile = <><ViewerAvatar avatar={item.avatar} viewerRef={item.viewer_ref} anonymous={item.anonymous}/>
    <strong className="event-viewer">{name}</strong></>;
  const time = clock.format(date);
  return <div className="event-row" data-open={open}>
    <time dateTime={date.toISOString()}>{time}</time>
    {item.viewer_ref && item.viewer ? <button type="button" className="event-profile"
      aria-label={'View activity for '+name} onClick={()=>onViewer(item)}>{profile}</button>
      : <span className="event-profile">{profile}</span>}
    <span className="event-action"><Icon name={eventIcon(item)}/>
      <span>{item.event}{note && <small>{note}</small>}</span>
    </span>
    <b data-change={type}>{signedCount(Math.abs(item.amount), item.amount < 0)}</b>
    <button type="button" className="event-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}
      aria-label={time+' '+name+' · '+item.event+' details'}><Icon name="down"/></button>
    {open && <span className="event-detail">
      {math ? <>{math.equation}<span className="event-bonus"><Icon name="sparkle"/>+{math.bonus.toLocaleString('en-US')} bonus</span></>
        : detail || 'No change to squats owed'}
    </span>}
  </div>;
}

function EventList({entries, timezone, onViewer}) {
  const day = new Intl.DateTimeFormat('en-US', {timeZone:timezone, ...dateStyle});
  const zone = new Intl.DateTimeFormat('en-US', {timeZone:timezone, timeZoneName:'longGeneric'})
    .formatToParts().find(part=>part.type==='timeZoneName')?.value || timezone;
  const clock = new Intl.DateTimeFormat('en-GB', {timeZone:timezone, hour:'2-digit', minute:'2-digit', second:'2-digit'});
  let previous;
  return entries.map(item => {
    const date = new Date(item.created * 1000);
    const heading = day.format(date);
    const showHeading = previous !== heading;
    previous = heading;
    return <div key={item.id}>
      {showHeading && <>
        <h4>{heading} <span>{zone}</span></h4>
        <div className="event-columns" aria-hidden="true">
          <span>Time</span><span>Viewer</span><span>Event</span><span>Squats</span>
        </div>
      </>}
      <EventRow item={item} date={date} clock={clock} onViewer={onViewer}/>
    </div>;
  });
}

function ActivityFeed({load,initialViewer}) {
  const [viewer,setViewer] = useState(initialViewer?.viewer || '');
  const [viewerRef,setViewerRef] = useState(initialViewer?.viewer_ref || '');
  const search = useRef(null);
  const [dates,setDates] = useState({day:'',month:''});
  const [expanded,setExpanded] = useState(false);
  const [filter,setFilter] = useState([]);
  const [page,setPage] = useState(null);
  const [pending,setPending] = useState(true);
  const [error,setError] = useState(false);
  const [request,setRequest] = useState({before:null});
  const [timezone,setTimezone] = useState();
  const filters = useMemo(()=>({viewer:viewerRef ? '' : viewer, viewer_ref:viewerRef,
    filter_by:filter.length>1 ? filter : filter[0] || 'all'}),[viewer,viewerRef,filter]);
  const loadDays = useCallback(year=>load({...filters,month:'',before:null,calendar_year:year}),[load,filters]);
  useEffect(() => {
    let current = true;
    setPending(true);
    setError(false);
    if (!request.before) setPage(null);
    const timer = setTimeout(async () => {
      try {
        const data = await load({...dates,...filters,before:request.before});
        if (!current) return;
        setTimezone(data.timezone);
        setPage(old => request.before
          ? {...data, entries:[...old.entries,...data.entries]} : data);
      } catch {
        if (current) setError(true);
      } finally {
        if (current) setPending(false);
      }
    }, filters.viewer && !request.before ? 250 : 0);
    return () => {current = false; clearTimeout(timer);};
  }, [load, dates, filters, request]);

  function restart() { setRequest({before:null}); }
  function selectViewer(item) {
    setViewer(item?.viewer || '');
    setViewerRef(item?.viewer_ref || '');
    setDates({day:'',month:''});
    setFilter([]);
    setExpanded(false);
    restart();
    search.current.focus({preventScroll:true});
    search.current.scrollIntoView({block:'nearest'});
  }
  const filtered = Boolean(viewer || dates.day || dates.month || filter.length);
  const compact = !expanded && !filtered && page?.entries.length > recentCount;
  return <div className="activity-feed">
    <div className="event-filters">
      <label className="event-search"><Icon name="search"/>
        <input type="search" className="control" placeholder="Find a viewer" aria-label="Find a viewer"
          ref={search} maxLength={100} value={viewer}
          onChange={e=>{setViewerRef(''); setViewer(e.target.value); restart();}}/>
      </label>
      <EventFilter value={filter} onChange={value=>{setFilter(value);restart();}}/>
      <DateFilter value={dates} timezone={timezone} loadDays={loadDays} onChange={value=>{setDates(value);restart();}}/>
      <button type="button" className="btn btn-text event-refresh" onClick={restart} disabled={pending}
        title="Refresh" aria-label="Refresh activity">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 10a8 8 0 1 0-.8 6M20 4v6h-6"/>
        </svg>
      </button>
    </div>
    {filtered && <button type="button" className="btn btn-text clear-events" onClick={()=>selectViewer(null)}>Clear filters</button>}
    {page && <EventList entries={compact ? page.entries.slice(0,recentCount) : page.entries}
      timezone={page.timezone} onViewer={selectViewer}/>}
    {pending ? <p role="status">Loading events…</p> : error ?
      <p role="alert">Couldn’t load events. <button className="btn btn-text" type="button"
        onClick={()=>setRequest({...request})}>Retry</button></p> :
      compact || page?.before ? <button className="btn btn-text all-events" type="button"
        onClick={()=>compact ? setExpanded(true) : setRequest({before:page.before})}>Load older events <Icon name="down"/></button> :
      !page?.entries.length && <p role="status">No events found.</p>}
  </div>;
}

export function HistoryPage({login, loadHistory, loadActivity}) {
  const [tab,setTab] = useState('activity');
  const [selection,setSelection] = useState({id:0});
  function viewSupporter(viewer) {
    setSelection(previous=>({id:previous.id+1, viewer}));
    setTab('activity');
    document.getElementById('tab-activity').focus();
  }
  return <main className="workspace history-page">
    <header className="history-heading">
    <h1>History</h1>
    <div className="history-tabs" role="tablist" aria-label="History">
      {['activity','year'].map(id=><button key={id} type="button" role="tab" id={'tab-'+id}
        aria-selected={tab===id} aria-controls={'panel-'+id} tabIndex={tab===id ? 0 : -1}
        onClick={()=>setTab(id)} onKeyDown={event=>{
          if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key==='Home' ? 'activity' : event.key==='End' ? 'year' : tab==='activity' ? 'year' : 'activity';
          setTab(next);
          document.getElementById('tab-'+next).focus();
        }}><Icon name={id==='activity' ? 'activity' : 'star'}/>{id==='activity' ? 'Activity' : 'Year in review'}</button>)}
    </div>
    </header>
    <section className="activity-history" id="panel-activity" role="tabpanel" aria-labelledby="tab-activity" hidden={tab!=='activity'}>
      <ActivityFeed key={selection.id} load={loadActivity} initialViewer={selection.viewer}/>
    </section>
    <section id="panel-year" role="tabpanel" aria-labelledby="tab-year" hidden={tab!=='year'}>
      {tab==='year' && <Wrapped login={login} loadHistory={loadHistory} onViewer={viewSupporter}/>}
    </section>
  </main>;
}
