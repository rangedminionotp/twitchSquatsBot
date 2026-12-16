import {publicRanking} from '../../../static/cloud/api.js';
import {useCallback, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {ShareLeaderboard} from './ShareLeaderboard.jsx';
import {useFilterPopup} from './useFilterPopup.js';
import {SupporterAvatar} from './SupporterAvatar.jsx';
import {RankingCat} from './RankingCat.jsx';
import {Icon} from './HistoryIcon.jsx';
import {signedCount} from './wrappedReport.js';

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

export function DashboardLeaderboard({navigate, load, loadHistory, share}) {
  function viewActivity(person, dates, metric) {
    navigate('history', {fromLeaderboard:true}, activityQuery({
      viewer:person.viewer, viewerRef:person.viewer_ref, dates, filter:[metric],
    }));
  }
  return <Leaderboard load={load} loadHistory={loadHistory} share={share}
    onBack={history.state?.fromReview ? backToSource : undefined} onViewer={viewActivity}/>;
}

export function PublicLeaderboard({endpoint}) {
  const [entry,setEntry] = useState(0);
  useEffect(()=>{
    const restore = ()=>setEntry(id=>id+1);
    window.addEventListener('popstate',restore);
    return ()=>window.removeEventListener('popstate',restore);
  },[]);
  const load = useCallback(filters => publicRanking(endpoint, filters), [endpoint]);
  return <div className="shell react-console public-board">
    <Leaderboard key={entry} load={load} shared/>
  </div>;
}

export function Leaderboard({load,loadHistory,onViewer,onBack,share,shared=false}) {
  const [years,setYears] = useState(()=>shared ? [] : history.state?.years);
  const [filters,setFilters] = useState(()=>rankingFilters(location.search));
  const {period,metric,search,offset} = filters;
  const [page,setPage] = useState(null);
  const [error,setError] = useState(false);
  const restore = useRef(history.state?.rankingScroll);
  const {list,requestPage} = usePageTarget(page);
  const feeders = metric==='forgiven';
  const Entry = shared ? 'div' : 'button';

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
    let active = true;
    const timer = setTimeout(async()=>{
      try {
        const data = await load(filters);
        if (!active) return;
        if (offset && !data.leaders.length) {
          change({offset:0},true);
          return;
        }
        if (shared) setYears(data.years);
        setPage(data);
      } catch (failure) {
        if (active) setError(failure.status || true);
      }
    },search && !offset ? 200 : 0);
    return ()=>{active=false;clearTimeout(timer);};
  },[load,filters,shared]);

  useLayoutEffect(()=>{
    if (!page || restore.current==null) return;
    window.scrollTo({top:restore.current,behavior:'instant'});
    restore.current = null;
  },[page]);

  function change(patch,replace=false) {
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

  return <main className="workspace history-page leaderboard" data-metric={metric}>
    {onBack && <button type="button" className="history-back" onClick={onBack}>
      <Icon name="down"/>Back to Year in review
    </button>}
    <div className="ranking-title">
      <h1>Leaderboard <RankingCat pose={!feeders && page?.total===0 ? 'empty' : metric}/></h1>
      <div className="ranking-tools">
        <PeriodPicker period={period} years={years} onChange={period=>change({period})}/>
        {!shared && <ShareLeaderboard manage={share} period={period} metric={metric}/>}
      </div>
    </div>
    <div className="ranking-metrics" role="group" aria-label="Leaderboard type">
      <button type="button" aria-pressed={!feeders} onClick={()=>feeders && change({metric:'added'})}>
        <Icon name="sets"/>Top Challengers
      </button>
      <button type="button" aria-pressed={feeders} onClick={()=>!feeders && change({metric:'forgiven'})}>
        <Icon name="fries"/>Top Feeders
      </button>
    </div>
    <section className="ranking-panel" ref={list} tabIndex={-1} aria-label={feeders ? 'Top Feeders' : 'Top Challengers'}>
      <div className="ranking-filters">
        <label><Icon name="search"/>
          <input className="control" type="search" placeholder="Find a viewer" aria-label="Search supporters"
            value={search} maxLength={100} onBlur={endSearchEdit} onChange={e=>change({search:e.target.value})}/>
        </label>
        <span aria-live="polite">{page && (page.total===1 ? '1 supporter' : page.total.toLocaleString('en-US')+' supporters')}</span>
      </div>
      <div className="ranking-head" aria-hidden="true">
        <span>Rank</span><span>Supporter</span><span>{feeders ? 'Squats forgiven' : 'Squats added'}</span>
      </div>
      {shared && error===404 ? <p role="alert">This leaderboard link is no longer available.</p> :
      error ? <p role="alert">Couldn’t load supporters.
        <button type="button" className="btn btn-text" onClick={()=>change({offset})}>Retry</button>
      </p> : !page ? <p role="status">Loading supporters…</p> :
      !page.total ? <p role="status">{search ? 'No matching supporters.' :
        'No ranked supporters in this period.'}</p> :
      <ol start={offset+1}>{page.leaders.map((p,i)=><li key={p.viewer_ref ?? `${offset+i}:${p.viewer}`} value={p.rank}>
        <Entry className="ranking-entry" data-place={p.rank}
          {...(!shared && {type:'button',onClick:()=>view(p),title:'View activity for '+p.viewer})}>
          <span className="ranking-number">{p.rank===1 && <Crown/>}{p.rank}</span>
          <span className="ranking-person"><SupporterAvatar person={p}/><span>{p.viewer}</span></span>
          <b>{signedCount(p[metric],feeders)}</b>
        </Entry>
      </li>)}</ol>}
      {!shared && !search && page?.unattributed>0 && <p className="unranked-note">
        {signedCount(page.unattributed,feeders)} unranked · No viewer was recorded for these squats.
      </p>}
      {page && <Pagination total={page.total} offset={offset} unit="supporters"
        onChange={offset=>{requestPage();change({offset});}}/>}
    </section>
  </main>;
}
