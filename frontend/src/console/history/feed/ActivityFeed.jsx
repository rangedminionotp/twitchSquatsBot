import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {activityFilters, activityQuery} from '../../shared/reports/historyQuery.js';
import {updateQuery, endSearchEdit} from '../../navigation/useConsoleNavigation.js';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {Pagination} from '../../shared/pagination/Pagination.jsx';
import {usePageTarget} from '../../shared/pagination/usePageTarget.js';
import {ActivityCheck} from '../checks/ActivityCheck.jsx';
import {eventOptions} from '../filters/eventFilters.js';
import {EventFilter} from '../filters/EventFilter.jsx';
import {DateFilter} from '../filters/DateFilter.jsx';
import {EventList} from './EventList.jsx';

export function ActivityFeed({load,avatar,renewalAccess,updateKey}) {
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
