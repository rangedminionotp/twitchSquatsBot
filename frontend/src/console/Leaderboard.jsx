import {publicRanking} from '../../../static/cloud/api.js';
import {useCallback, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {ShareLeaderboard} from './ShareLeaderboard.jsx';
import {useFilterPopup} from './useFilterPopup.js';
import {useReportRevision} from './useReportRevision.js';
import {SupporterAvatar} from './SupporterAvatar.jsx';
import {RankingCat} from './RankingCat.jsx';
import {PublicRankingBanner} from './PublicRankingBanner.jsx';
import {measureRanking, moveRanking} from './rankingMotion.js';
import {Icon} from './HistoryIcon.jsx';
import {signedCount} from './wrappedReport.js';
import {contributionLabel} from './contributionLabel.js';

import {activityQuery, rankingFilters, rankingQuery} from './historyQuery.js';
import {Pagination, usePageTarget} from './Pagination.jsx';
import {backToSource, endSearchEdit, updateQuery} from './useConsoleNavigation.js';

function Crown() {
  return <svg aria-hidden="true" viewBox="0 0 20 16" fill="currentColor">
    <path d="M1 3l5 3 4-6 4 6 5-3-2 9H3zM3 14h14v2H3z"/>
  </svg>;
}

const periods = [
  ['today','Today','sun'], ['week','This week','week'], ['month','This month','month'],
  ['year','This year','flag'], ['all','All time','infinity'],
];

function PeriodPicker({period, years=[], onChange}) {
  const id = useId();
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  const [,label,icon] = periods.find(([key])=>key===period) ?? [period,String(period),'calendar'];
  const available = typeof period==='number' && !years.includes(period) ? [period,...years] : years;
  useLayoutEffect(()=>{
    if (!open) return;
    const menu = picker.current.querySelector('[role=listbox]');
    menu.querySelector('[aria-selected=true]').focus({preventScroll:true});
    menu.scrollIntoView({block:'nearest'});
    document.activeElement.scrollIntoView({block:'nearest'});
  },[open]);

  function navigate(event) {
    if (event.key==='Escape' && open) return close();
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) return setOpen(true);
    const items = Array.from(picker.current.querySelectorAll('[role=option]'));
    const current = items.indexOf(event.target);
    const next = event.key==='Home' ? 0 : event.key==='End' ? items.length-1 :
      (current + (event.key==='ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  function option(value,text,symbol) {
    return <button key={value} role="option" type="button" tabIndex={-1}
      aria-selected={period===value} className="event-option"
      onClick={()=>{close(); if (period!==value) onChange(value);}}>
      <Icon name={symbol}/>{text}{period===value && <Icon name="check"/>}
    </button>;
  }
  return <div ref={picker} className="ranking-period" onKeyDown={navigate}
    onBlur={event=>{if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}>
    <button type="button" ref={trigger} className="period-trigger" aria-label={'Leaderboard period, '+label}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={()=>setOpen(!open)}>
      <Icon name={icon}/>{label}<Icon name="down"/>
    </button>
    {open && <div id={id} role="listbox" aria-label="Leaderboard period" className="period-options">
      {periods.map(([key,text,symbol])=>option(key,text,symbol))}
      {available.length>0 && <div role="group" aria-label="By year">
        <div className="event-group-title" aria-hidden="true">By year</div>
        {available.map(year=>option(year,year,'calendar'))}
      </div>}
    </div>}
  </div>;
}

export function DashboardLeaderboard({navigate, load, loadHistory, share, supportRevision}) {
  const updateKey = useReportRevision(supportRevision);
  function viewActivity(person, dates, metric) {
    navigate('history', {fromLeaderboard:true}, activityQuery({
      viewer:person.viewer, viewerRef:person.viewer_ref, dates, filter:[metric],
    }));
  }
  return <Leaderboard load={load} loadHistory={loadHistory} share={share} updateKey={updateKey}
    onBack={history.state?.fromReview ? backToSource : undefined} onViewer={viewActivity}/>;
}

export function PublicLeaderboard({endpoint}) {
  const [entry,setEntry] = useState(0);
  useEffect(()=>{
    const restore = ()=>setEntry(id=>id+1);
    window.addEventListener('popstate',restore);
    return ()=>window.removeEventListener('popstate',restore);
  },[]);
  const load = useCallback((filters,signal,snapshot) => publicRanking(endpoint,filters,signal,snapshot), [endpoint]);
  return <div className="react-console public-board">
    <Leaderboard key={entry} load={load} shared/>
  </div>;
}

const hintKey = 'exerfries:leaderboard:breakdown-seen';

function RankingRow({person,metric,gain,onView,onDiscover}) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const feeders = metric==='forgiven';
  const details = !onView && person.breakdown?.length > 0;
  const Entry = onView || details ? 'button' : 'div';
  const action = onView ? {type:'button',onClick:()=>onView(person),title:'View activity for '+person.viewer}
    : details ? {type:'button','aria-expanded':open,'aria-controls':id,
      onClick:()=>{
        if (!open) onDiscover?.();
        setOpen(value=>!value);
      }} : {};
  return <li className={gain ? 'ranking-gain' : undefined} value={person.rank}>
    <Entry className="ranking-entry" data-place={person.rank} {...action}>
      <span className="ranking-number">{person.rank===1 && <Crown/>}{person.rank}</span>
      <span className="ranking-person"><SupporterAvatar person={person}/><span>{person.viewer}</span></span>
      <b>{gain && <small>{feeders?'Forgave':'Added'} {gain}</small>}
        {signedCount(person[metric],feeders)}</b>
    </Entry>
    {details && <div className="ranking-breakdown" id={id} aria-hidden={!open}>
      <div>
        <div className="breakdown-head"><span>Contribution</span><span>Squats {metric}</span></div>
        <dl>{person.breakdown.map(group=>{
          const {icon,text} = contributionLabel(group);
          return <div key={group.kind}>
            <dt><Icon name={icon}/><span>{text}</span>
              {group.bonus>0 && <span className="event-bonus">Includes {signedCount(group.bonus)} bonus</span>}
            </dt>
            <dd>{signedCount(group.squats,feeders)}</dd>
          </div>;
        })}</dl>
      </div>
    </div>}
  </li>;
}

export function Leaderboard({load,loadHistory,onViewer,onBack,share,shared=false,updateKey}) {
  const [years,setYears] = useState(()=>shared ? [] : history.state?.years);
  const [filters,setFilters] = useState(()=>rankingFilters(location.search));
  const {period,metric,search,offset} = filters;
  const [page,setPage] = useState(null);
  const [error,setError] = useState(false);
  const [channel,setChannel] = useState(null);
  const [changes,setChanges] = useState(null);
  const [showHint,setShowHint] = useState(()=>{
    if (!shared) return false;
    try { return !localStorage.getItem(hintKey); }
    catch { return true; }
  });
  function rememberBreakdown() {
    setShowHint(false);
    try { localStorage.setItem(hintKey,'1'); }
    catch { /* Storage disabled: keep the hint dismissed for this visit. */ }
  }
  const previous = useRef(null);
  const restore = useRef(history.state?.rankingScroll);
  const {list,requestPage} = usePageTarget(page);
  const feeders = metric==='forgiven';

  // A direct link has no originating Wrapped report to supply the year list.
  useEffect(()=>{
    if (shared || years) return;
    let active = true;
    loadHistory(new Date().getFullYear()).then(report=>{
      if (active) setYears(report.years);
    }).catch(()=>{if (active) setYears([]);});
    return ()=>{active=false;};
  },[loadHistory,years,shared]);

  useEffect(()=>{
    const controller = new AbortController();
    const lastRead = {};
    let timer, busy = false, received = false;
    async function refresh() {
      if (busy || (shared && document.hidden)) return;
      busy = true;
      try {
        const data = await load(filters,controller.signal,lastRead);
        if (controller.signal.aborted) return;
        if (offset && !data.leaders.length) {
          change({offset:0},true);
          return;
        }
        if (shared) {
          // Expanded rows may have changed the layout since the previous poll.
          if (previous.current) {
            for (const item of previous.current.entries.values()) item.top = item.row.offsetTop;
          }
          setYears(data.years);
          setChannel({login:data.channel, avatar:data.channel_avatar, twitch:true, owed:data.owed});
          timer = setTimeout(refresh,6000);
        }
        received = true;
        setError(false);
        // A resumed tab needs fresh row measurements even after a 304.
        setPage(shared && !previous.current ? {...data} : data);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (shared && failure.status===404) {
          document.removeEventListener('visibilitychange',resume);
          setPage(null);
          setChannel(null);
          setError(404);
          return;
        }
        setError(received ? 'stale' : failure.status || true);
        if (shared) timer = setTimeout(refresh,failure.retryMs || (failure.status===429 ? 60000 : 15000));
      } finally {
        busy = false;
      }
    }
    function resume() {
      clearTimeout(timer);
      if (document.hidden) previous.current = null;
      else refresh();
    }
    if (shared) document.addEventListener('visibilitychange',resume);
    timer = setTimeout(refresh,search && !offset ? 200 : 0);
    return ()=>{
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',resume);
    };
  },[load,filters,shared,updateKey]);

  useLayoutEffect(()=>{
    if (!shared) return;
    const current = page && !document.hidden ? measureRanking(list.current,page,metric) : null;
    const delta = current && previous.current && moveRanking(previous.current,current,feeders);
    previous.current = current;
    setChanges(delta?.size ? delta : null);
    if (!delta?.size) return;
    const timer = setTimeout(()=>setChanges(null),2400);
    return ()=>clearTimeout(timer);
  },[shared,page,metric]);

  useLayoutEffect(()=>{
    if (!page || restore.current==null) return;
    window.scrollTo({top:restore.current,behavior:'instant'});
    restore.current = null;
  },[page]);

  function change(patch,replace=false) {
    previous.current = null;
    const next = {...filters,offset:0,...patch};
    restore.current = null;
    updateQuery(rankingQuery(next),{typing:'search' in patch,replace});
    setPage(null);
    setError(false);
    setFilters(next);
  }
  function view(person) {
    history.replaceState({...history.state,rankingScroll:window.scrollY},'');
    onViewer(person,page.dates,metric);
  }

  const periodPicker = <PeriodPicker period={period} years={years} onChange={period=>change({period})}/>;
  const searchBox = <label><Icon name="search"/>
    <input className="control" type="search" placeholder="Find a viewer" aria-label="Search supporters"
      value={search} maxLength={100} onBlur={endSearchEdit} onChange={e=>change({search:e.target.value})}/>
  </label>;
  const tabs = <div className="ranking-metrics" role="group" aria-label="Leaderboard type">
    <button type="button" aria-pressed={!feeders} onClick={()=>feeders && change({metric:'added'})}>
      <Icon name="sets"/>Top Challengers
    </button>
    <button type="button" aria-pressed={feeders} onClick={()=>!feeders && change({metric:'forgiven'})}>
      <Icon name="fries"/>Top Feeders
    </button>
  </div>;
  if (shared && error===404) return <p role="alert">This leaderboard link is no longer available.</p>;
  return <main className="workspace history-page leaderboard" data-metric={metric}>
    {onBack && <button type="button" className="history-back" onClick={onBack}>
      <Icon name="down"/>Back to Year in review
    </button>}
    {shared ? <>
      <PublicRankingBanner channel={channel} summary={page?.summary} metric={metric}/>
      <div className="public-toolbar">{tabs}<div className="ranking-filters">{searchBox}{periodPicker}</div></div>
    </> : <>
    <div className="ranking-title">
      <h1>Leaderboard <RankingCat pose={!feeders && page?.total===0 ? 'empty' : metric}/></h1>
      <div className="ranking-tools">
        {periodPicker}
        <ShareLeaderboard manage={share} period={period} metric={metric}/>
      </div>
    </div>
    {tabs}
    </>}
    {shared && page?.leaders.some(person=>person.breakdown?.length>0) &&
      <div className="ranking-hint" aria-hidden={!showHint}>
        <p>Select a supporter to see their contribution breakdown.</p>
      </div>}
    <section className="ranking-panel" ref={list} tabIndex={-1} aria-label={feeders ? 'Top Feeders' : 'Top Challengers'}>
      {!shared && <div className="ranking-filters">
        {searchBox}
        <span aria-live="polite">{page && (page.total===1 ? '1 supporter' : page.total.toLocaleString('en-US')+' supporters')}</span>
      </div>}
      {error==='stale' && <p role="status">Showing the last update. Reconnecting…</p>}
      {!shared && error && page && <p role="alert">Couldn’t refresh supporters.
        <button type="button" className="btn btn-text" onClick={()=>change({offset})}>Retry</button>
      </p>}
      <div className="ranking-head" aria-hidden="true">
        <span>Rank</span><span>Supporter</span><span>{feeders ? 'Squats forgiven' : 'Squats added'}</span>
      </div>
      {error && !page ? <p role="alert">Couldn’t load supporters.
        <button type="button" className="btn btn-text" onClick={()=>change({offset})}>Retry</button>
      </p> : !page ? <p role="status">Loading supporters…</p> :
      !page.total ? <p role="status">{search ? 'No matching supporters.' :
        'No ranked supporters in this period.'}</p> :
      <ol start={offset+1}>{page.leaders.map((p,i)=><RankingRow key={p.key ?? p.viewer_ref ?? `${offset+i}:${p.viewer}`}
        person={p} metric={metric} gain={changes?.get(p.key)} onView={shared ? undefined : view}
        onDiscover={showHint ? rememberBreakdown : undefined}/>
      )}</ol>}
      {!shared && !search && page?.unattributed>0 && <p className="unranked-note">
        {signedCount(page.unattributed,feeders)} unranked · No viewer was recorded for these squats.
      </p>}
      {page && <Pagination total={page.total} offset={offset} unit="supporters"
        onChange={offset=>{requestPage();change({offset});}}/>}
    </section>
  </main>;
}
