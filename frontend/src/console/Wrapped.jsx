import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {SupporterAvatar} from './SupporterAvatar.jsx';
import {drawWrappedSky} from './wrappedSky.js';
import {calendarMonths, completedLabel, firstSquatLabel, signedCount, supportLabel, yearlyHighlights} from './wrappedReport.js';
import {reviewYear} from './historyQuery.js';
import {updateQuery} from './useConsoleNavigation.js';
import {ActivityHeatmap} from './ActivityHeatmap.jsx';

function drawCard(canvas, report, login, cat) {
  const ctx = canvas.getContext('2d');
  drawWrappedSky(ctx);
  ctx.drawImage(cat,735,118,430,376);
  ctx.fillStyle = '#291b3d';
  ctx.fillRect(0,555,1200,81);
  ctx.fillStyle = '#ddbbff';
  ctx.fillRect(0,554,1200,4);

  function text(value, x, y, size, weight, color, maxWidth=580) {
    ctx.fillStyle = color;
    ctx.font = weight+' '+size+'px "DM Sans", system-ui, sans-serif';
    ctx.fillText(value,x,y,maxWidth);
  }
  const support = supportLabel(report);
  const first = firstSquatLabel(report);
  ctx.shadowColor = '#200c38ac';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 3;
  // At the desktop card width of ~650px the export is displayed at 54% scale.
  text(report.year+' Wrapped',62,100,52,700,'#fff0bf',780);
  text(report.completed.toLocaleString('en-US'),54,267,162,800,'#fffaff',645);
  text(first ? 'squat completed' : 'squats completed',66,330,44,600,'#fffaff',650);
  if (first) text(first,66,400,33,500,'#ffe094',625);
  if (support) text(support,66,first ? 457 : 400,28,400,'#fffaff',650);
  ctx.shadowColor = 'transparent';
  text('@'+login,58,606,37,700,'#fffaff',790);
  ctx.textAlign = 'right';
  text('Exerfries',1156,606,39,850,'#fffaff',260);
  ctx.textAlign = 'left';
}

function ShareCard({report, login}) {
  const canvas = useRef(null);
  const [png, setPng] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let url;
    const cat = new Image();
    cat.src = mascot.lift.cheer;
    Promise.all([cat.decode(), document.fonts.load('700 52px "DM Sans"').catch(()=>[])])
      .then(() => {
        if (cancelled) return;
        drawCard(canvas.current, report, login, cat);
        canvas.current.toBlob(blob => {
          if (cancelled) return;
          if (!blob) return setFailed(true);
          url = URL.createObjectURL(blob);
          setPng(url);
        }, 'image/png');
      }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [report,login]);

  return <>
    <canvas width="1200" height="636" ref={canvas} role="img" hidden={failed} style={{visibility:png?'visible':'hidden'}}
      aria-label={[`${report.year} Wrapped`, '@'+login, completedLabel(report.completed), firstSquatLabel(report), supportLabel(report)].filter(Boolean).join(' · ')}/>
    {failed ? <p role="alert">Could not draw the card. {completedLabel(report.completed)}</p>
      : !png ? <p role="status">Preparing PNG…</p>
      : <a className="btn btn-primary wrapped-download" href={png} download={'Exerfries-'+report.year+'.png'}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/>
        </svg>
        Download PNG
      </a>}
  </>;
}

function Chevron({expanded, right = false}) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={expanded ? 'M3 10l5-5 5 5' : right ? 'M6 3l5 5-5 5' : 'M3 6l5 5 5-5'}/>
  </svg>;
}

function MonthDetails({month, report}) {
  const details = useRef(null);
  useEffect(()=>{ details.current.scrollIntoView({block:'nearest'}); },[]);
  return <div className="month-details" ref={details}>
    <dl>
      <div><dt>Completed</dt><dd>{month.completed.toLocaleString('en-US')}</dd></div>
      <div><dt>Added</dt><dd data-change={month.added > 0 ? 'added' : undefined}>{signedCount(month.added)}</dd></div>
      <div><dt>Forgiven</dt><dd data-change={month.forgiven > 0 ? 'forgiven' : undefined}>{signedCount(month.forgiven,true)}</dd></div>
      {month.streams > 0 && <div><dt>Streams</dt><dd>{month.streams}</dd></div>}
    </dl>
    <small>{report.timezone}</small>
  </div>;
}

function Highlights({months,daily}) {
  const highlights = yearlyHighlights(months,daily);
  return <dl className="rep-highlights">
    <div><dt>Active days</dt><dd>{highlights.days}</dd></div>
    <div><dt>Best month</dt><dd>{highlights.month}</dd></div>
    <div><dt>Best day</dt><dd>{highlights.day}</dd></div>
  </dl>;
}

function MonthlyReport({report,onDay}) {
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

function Supporters({report,onLeaderboard,onViewer}) {
  const {leaders,contributors,year} = report;
  return <section className="wrapped-leaders" aria-label="Top supporters">
    <header>
      <h3><svg aria-hidden="true" className="history-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3h12v7a6 6 0 0 1-12 0zM6 5H2v2a5 5 0 0 0 5 5m11-7h4v2a5 5 0 0 1-5 5m-5 4v5m-5 0h10"/>
      </svg>Top supporters</h3>
      <span>Squats added</span>
    </header>
    {leaders.length ? <ol>{leaders.map(p=><li key={p.viewer_ref} value={p.rank}>
      <span className="wrapped-rank">{p.rank}
        {p.rank===1 && <svg aria-hidden="true" viewBox="0 0 20 16" fill="currentColor">
          <path d="M1 3l5 3 4-6 4 6 5-3-2 9H3zM3 14h14v2H3z"/>
        </svg>}
      </span>
      <SupporterAvatar person={p}/>
      {p.viewer_ref ? <button type="button" className="wrapped-viewer" title={p.viewer}
        aria-label={'View activity for '+p.viewer} onClick={()=>onViewer(p,{year},'added')}>{p.viewer}</button>
        : <strong>{p.viewer}</strong>}
      <b>{signedCount(p.added)}</b>
    </li>)}</ol> : <p>No supporters recorded this year.</p>}
    <button type="button" className="view-supporters" onClick={()=>onLeaderboard(report)}>
      View all supporters ({contributors.toLocaleString('en-US')})
    </button>
  </section>;
}

function YearPicker({years,year,onChange}) {
  const index = years.indexOf(year);
  return <div className="wrapped-year">
    <button type="button" aria-label="Previous year" disabled={index<0 || index===years.length-1}
      onClick={()=>onChange(years[index+1])}><Chevron right/></button>
    <select aria-label="Year" value={year} onChange={event=>onChange(Number(event.target.value))}>
      {(years.length ? years : [year]).map(value=><option key={value}>{value}</option>)}
    </select>
    <button type="button" aria-label="Next year" disabled={index<=0}
      onClick={()=>onChange(years[index-1])}><Chevron right/></button>
  </div>;
}

export function Wrapped({login, loadHistory, onLeaderboard, onViewer, onDay}) {
  const [year,setYear] = useState(()=>reviewYear(location.search));
  const scroll = useRef(history.state?.reviewScroll);
  const [years,setYears] = useState([]);
  const [report,setReport] = useState(null);
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loadHistory(year ?? new Date().getFullYear()).then(data => {
      if (cancelled) return;
      const available = data.years ?? [data.year];
      setYears(available);
      if (available.length && (!available.includes(data.year) || (year === null && data.year !== available[0]))) {
        updateQuery('?year='+available[0],{replace:true});
        setYear(available[0]);
        return;
      }
      updateQuery('?year='+data.year,{replace:true});
      setReport(data);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [year, loadHistory, retry]);

  const displayed = year ?? report?.year;
  useLayoutEffect(()=>{
    if (!report || scroll.current==null) return;
    window.scrollTo({top:scroll.current,behavior:'instant'});
    scroll.current = null;
  },[report]);
  return <section className="wrapped" aria-label="Year in review">
    {displayed && <YearPicker years={years} year={displayed} onChange={value=>{
      updateQuery('?year='+value);
      setReport(null);
      setFailed(false);
      setYear(value);
    }}/>}
    {failed ? <p role="alert">Could not load the report. <button type="button" className="btn btn-text"
      onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>Retry</button></p>
      : !report ? <p role="status">Loading report…</p> : <>
        <ShareCard key={report.year+login} report={report} login={login}/>
        <Supporters report={report} onLeaderboard={onLeaderboard} onViewer={onViewer}/>
        <MonthlyReport key={report.year} report={report} onDay={onDay}/>
      </>}
  </section>;
}
