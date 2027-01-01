import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ReportCard} from '../export/ReportCard.jsx';
import {drawWrappedSky} from '../../../../../static/cloud/wrappedSky.js';
import {completedLabel, firstSquatLabel, supportLabel} from '../../shared/reports/wrappedReport.js';
import {reviewYear} from '../../shared/reports/historyQuery.js';
import {updateQuery} from '../../navigation/useConsoleNavigation.js';
import {MonthlyReport} from './MonthlyReport.jsx';
import {Supporters} from './Supporters.jsx';
import {YearPicker} from './YearPicker.jsx';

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

export function Wrapped({login, loadHistory, onLeaderboard, onViewer, onDay, updateKey}) {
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
      setFailed(false);
      setReport(data);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [year, loadHistory, retry, updateKey]);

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
        <ReportCard key={report.year+login} report={report} login={login} drawCard={drawCard}
          filename={'Exerfries-'+report.year+'.png'} label={[`${report.year} Wrapped`, '@'+login, completedLabel(report.completed), firstSquatLabel(report), supportLabel(report)].filter(Boolean).join(' · ')}/>
        <Supporters report={report} onLeaderboard={onLeaderboard} onViewer={onViewer}/>
        <MonthlyReport key={report.year} report={report} onDay={onDay}/>
      </>}
  </section>;
}
