import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import copy from '../resourceProvider/CloudConsole.js';
import {subscriptionTenure} from './contributionLabel.js';
import {ActivityCalendar} from './ActivityCalendar.jsx';
import {useFilterPopup} from './useFilterPopup.js';
import {activityDayLabel, activityZoneLabel, channelDayFormatter, dateLabel} from './activityCalendar.js';
import {signedCount} from './wrappedReport.js';
import {Wrapped} from './Wrapped.jsx';
import {useReportRevision} from './useReportRevision.js';
import {leaderboardSection, wrappedSection, recapSection} from '../navigation.js';
import {StreamRecap} from './StreamRecap.jsx';
import {activityFilters, activityQuery, rankingQuery} from './historyQuery.js';
import {updateQuery, endSearchEdit, backToSource} from './useConsoleNavigation.js';
import {activityReason, eventIcon, repLabel} from './activityReason.js';
import {ViewerAvatar} from '../ViewerAvatar.jsx';
import {Icon} from './HistoryIcon.jsx';
import {Pagination, usePageTarget} from './Pagination.jsx';
import {EventDetails, ActivityCheck} from './ActivityCheck.jsx';

const eventGroups = [
  {label:'Event type', options:[
    ['sets','Your squat sets','sets'],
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

function EventRow({item, date, clock, timezone, onViewer}) {
  const [open,setOpen] = useState(false);
  const type = item.amount > 0 ? 'added' : item.amount < 0 ? 'forgiven' : 'skipped';
  const {note,bonus} = activityReason(item);
  const name = item.source==='manual-adjustment' ? 'You' : item.viewer || 'Unknown';
  const profile = <><ViewerAvatar avatar={item.avatar} viewerRef={item.viewer_ref} anonymous={item.anonymous}/>
    <strong className="event-viewer">{name}</strong></>;
  return <div className="event-record" data-open={open}><div className="event-row">
    <time dateTime={date.toISOString()}>{clock.format(date)}</time>
    {item.viewer_ref && item.viewer ? <button type="button" className="event-profile"
      aria-label={'View activity for '+name} onClick={()=>onViewer(item)}>{profile}</button>
      : <span className="event-profile">{profile}</span>}
    <button type="button" className="event-action" aria-expanded={open}
      onClick={()=>setOpen(!open)}><Icon name={eventIcon(item)}/>
      <span className="event-caption">
        <span>{item.event}</span>
        {item.details?.subscription_months > 0 && <small>{subscriptionTenure(item.details.subscription_months)}</small>}
        {bonus > 0 && <span className="event-bonus"><Icon name="sparkle"/>{signedCount(bonus)} bonus</span>}
        {note && <small>{note}</small>}
      </span>
    </button>
    <b data-change={type}>{signedCount(Math.abs(item.amount), item.amount < 0)}<Icon name="down"/></b>
  </div>
    {open && <EventDetails item={item} timezone={timezone}/>}
  </div>;
}

const setStatus = {active:'In progress',paused:'Paused',stopped:'Ended early',completed:'Completed'};

function SetRow({item, date, clock, avatar}) {
  return <div className="event-row">
    <time dateTime={date.toISOString()}>{clock.format(date)}</time>
    <span className="event-profile">
      <ViewerAvatar avatar={avatar}/><strong className="event-viewer">You</strong>
    </span>
    <span className="event-action"><Icon name="sets"/>
      <span className="event-caption">
        {item.number ? <><span>Set {item.number}</span>
          {setStatus[item.status] && <span className="set-status">{setStatus[item.status]}</span>}
          {item.split && <small>Spans midnight{item.set_reps != null &&
            ' · '+repLabel(item.set_reps,item.target)+' total'}</small>}</>
          : <><span>Squats completed</span><small>Set details unavailable</small></>}
      </span>
    </span>
    <b className="set-reps" data-change={item.status==='completed' ? 'completed' : 'progress'}>
      {repLabel(item.reps,item.split ? null : item.target)}
      {item.split && <small>on this day</small>}
    </b>
  </div>;
}

function DayHeading({day,today}) {
  const {primary,secondary} = activityDayLabel(day,today);
  return <h4 className="event-day"><Icon name="calendar"/>
    <time dateTime={day}>{primary} <span>· {secondary}</span></time>
  </h4>;
}

function EventList({entries, timezone, onViewer, avatar, workout, setsOnly, onToggleSets}) {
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

function ActivityFeed({load,avatar,renewalAccess,updateKey}) {
  const [selection,setSelection] = useState(()=>activityFilters(location.search,eventOptions));
  const {viewer,viewerRef,dates,filter,offset} = selection;
  const search = useRef(null);
  const [page,setPage] = useState(null);
  const {list,requestPage} = usePageTarget(page);
  const [pending,setPending] = useState(true);
  const [error,setError] = useState(false);
  const [revision,setRevision] = useState(0);
  const [timezone,setTimezone] = useState();
  const boardZone = history.state?.boardTimezone;
  const filters = useMemo(()=>({viewer:viewerRef ? '' : viewer, viewer_ref:viewerRef,
    ...(boardZone ? {timezone:boardZone} : {}),
    filter_by:filter.length>1 ? filter : filter[0] || 'all'}),[viewer,viewerRef,filter,boardZone]);
  const loadDays = useCallback(year=>load({...filters,month:'',before:null,calendar_year:year}),[load,filters,updateKey]);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    const timer = setTimeout(async () => {
      try {
        const data = await load({...dates,...filters,before:null,offset},controller.signal);
        if (controller.signal.aborted) return;
        if (offset && !data.entries.length) {
          const first = {...selection,offset:0};
          updateQuery(activityQuery(first),{replace:true});
          setSelection(first);
          return;
        }
        setTimezone(data.timezone);
        setPage(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }, filters.viewer && !offset ? 250 : 0);
    return () => {controller.abort(); clearTimeout(timer);};
  }, [load, selection, dates, filters, offset, revision, updateKey]);

  function restart() { setPending(true); setRevision(value=>value+1); }
  function change(patch,typing=false) {
    const next = {...selection,offset:0,...patch};
    updateQuery(activityQuery(next),{typing});
    setPage(null);
    setPending(true);
    setSelection(next);
  }
  function selectViewer(item) {
    change({viewer:item?.viewer || '',viewerRef:item?.viewer_ref || '',dates:{day:'',month:''},filter:[]});
    search.current.focus({preventScroll:true});
    search.current.scrollIntoView({block:'nearest'});
  }
  const filtered = Boolean(viewer || dates.day || dates.week || dates.month || dates.year || dates.start || filter.length);
  const setsOnly = filter.length===1 && filter[0]==='sets';
  return <div className="activity-feed" ref={list} tabIndex={-1} role="region" aria-label="Activity events">
    <div className="event-filters">
      <label className="event-search"><Icon name="search"/>
        <input type="search" className="control" placeholder="Find a viewer" aria-label="Find a viewer"
          ref={search} maxLength={100} value={viewer}
          onBlur={endSearchEdit} onChange={e=>change({viewerRef:'',viewer:e.target.value},true)}/>
      </label>
      <EventFilter value={filter} onChange={filter=>change({filter})}/>
      <DateFilter value={dates} timezone={timezone} loadDays={loadDays} onChange={dates=>change({dates})}/>
      <button type="button" className="btn btn-text event-refresh" onClick={restart} disabled={pending}
        title="Refresh" aria-label="Refresh activity">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 10a8 8 0 1 0-.8 6M20 4v6h-6"/>
        </svg>
      </button>
    </div>
    {filtered && <button type="button" className="btn btn-text clear-events" onClick={()=>selectViewer(null)}>Clear filters</button>}
    {page?.audit && <ActivityCheck audit={page.audit} timezone={page.timezone} onViewer={selectViewer}
      renewalAccess={renewalAccess} refresh={restart}/>}
    {page && <EventList entries={page.entries}
      timezone={page.timezone} onViewer={selectViewer} avatar={avatar}
      workout={page.workout} setsOnly={setsOnly}
      onToggleSets={()=>change({filter:setsOnly ? [] : ['sets']})}/>}
    {pending ? <p role="status">Loading events…</p> : error ?
      <p role="alert">Couldn’t load events. <button className="btn btn-text" type="button"
        onClick={restart}>Retry</button></p> :
      !page?.entries.length ? <p role="status">No events found.</p> :
      <Pagination total={page.total} offset={offset} unit="events" onChange={offset=>{requestPage();change({offset});}}/>}
  </div>;
}

const tabs = {
  activity: {section:'history', label:'Activity', icon:'activity'},
  recap: {section:recapSection, label:copy.recapTitle, icon:'recap'},
  year: {section:wrappedSection, label:copy.yearTitle, icon:'star'},
};
const tabIds = Object.keys(tabs);

export function HistoryPage({page,navigate,login,avatar,loadHistory,loadActivity,loadRecap,stream,renewalAccess,activityRevision}) {
  const updateKey = useReportRevision(activityRevision);
  const tab = tabIds.find(key=>tabs[key].section===page) ?? 'activity';
  function rememberReview() {
    history.replaceState({...history.state,reviewScroll:window.scrollY},'');
  }
  function onLeaderboard(report) {
    rememberReview();
    navigate(leaderboardSection,{fromReview:true},
      rankingQuery({period:report.year,metric:'added'}));
  }
  function viewActivity(dates, person, metric) {
    rememberReview();
    navigate('history',null,activityQuery({viewer:person?.viewer,
      viewerRef:person?.viewer_ref, dates, filter:metric ? [metric] : []}));
    document.getElementById('tab-activity')?.focus();
  }
  function setTab(next) {
    if (next===tab) return;
    const queries = {...history.state?.queries, [tab]:location.search};
    navigate(tabs[next].section,{queries},queries[next] || '');
  }
  return <main className="workspace history-page">
    {history.state?.fromLeaderboard && tab==='activity' &&
      <button type="button" className="history-back" onClick={backToSource}><Icon name="down"/>Back to Leaderboard</button>}
    <header className="history-heading">
    <h1>History</h1>
    <div className="history-tabs" role="tablist" aria-label="History">
      {tabIds.map(id=><button key={id} type="button" role="tab" id={'tab-'+id}
        aria-selected={tab===id} aria-controls={'panel-'+id} tabIndex={tab===id ? 0 : -1}
        onClick={()=>setTab(id)} onKeyDown={event=>{
          if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
          event.preventDefault();
          const delta = event.key==='ArrowLeft' ? -1 : 1;
          const next = event.key==='Home' ? 'activity' : event.key==='End' ? 'year' :
            tabIds[(tabIds.indexOf(tab)+delta+tabIds.length)%tabIds.length];
          setTab(next);
          document.getElementById('tab-'+next).focus();
        }}><Icon name={tabs[id].icon}/>{tabs[id].label}</button>)}
    </div>
    </header>
    <section className="activity-history" id="panel-activity" role="tabpanel" aria-labelledby="tab-activity" hidden={tab!=='activity'}>
      {tab==='activity' && <ActivityFeed load={loadActivity} avatar={avatar} renewalAccess={renewalAccess} updateKey={updateKey}/>}
    </section>
    <section id="panel-recap" role="tabpanel" aria-labelledby="tab-recap" hidden={tab!=='recap'}>
      {tab==='recap' && <StreamRecap login={login} load={loadRecap} stream={stream}/>}
    </section>
    <section id="panel-year" role="tabpanel" aria-labelledby="tab-year" hidden={tab!=='year'}>
      {tab==='year' && <Wrapped login={login} loadHistory={loadHistory} onLeaderboard={onLeaderboard} updateKey={updateKey}
        onViewer={(viewer,dates,metric)=>viewActivity(dates,viewer,metric)} onDay={day=>viewActivity({day})}/>}
    </section>
  </main>;
}
