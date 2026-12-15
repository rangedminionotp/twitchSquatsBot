import {useEffect, useRef, useState} from 'react';
import {mascot} from '../../../static/cloud/mascot.js';
import {calendarMonths, completedLabel, firstSquatLabel, signedCount, supportLabel} from './wrappedReport.js';

function drawCard(canvas, report, login, cat) {
  const ctx = canvas.getContext('2d');
  const {width, height} = canvas;
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, '#2c1d46');
  sky.addColorStop(.56, '#503276');
  sky.addColorStop(1, '#9361aa');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(920,365,0,920,365,395);
  glow.addColorStop(0,'#ffa3db88');
  glow.addColorStop(1,'#ffa3db00');
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,width,height);

  // Stepped ridgelines and stars share the cat's pixel grid.
  for (const [color, peaks] of [
    ['#49316a',[405,440,420,465,462,392,438,344,421,470,384,394,320]],
    ['#30204f',[462,490,470,496,460,471,500,456,478,451,438,480,421]],
  ]) {
    ctx.fillStyle = color;
    for (let x=0; x<width; x+=10) {
      const i = Math.floor(x/100);
      const y = Math.round((peaks[i] + (peaks[i+1]-peaks[i])*(x%100)/100)/10)*10;
      ctx.fillRect(x,y,10,height-y);
    }
  }
  for (const [x,y,size] of [[610,98,6],[724,65,3],[1102,77,7],[1157,300,3],[652,350,4],[972,95,3]]) {
    ctx.fillStyle = size>4 ? '#ffe59e' : '#e1bbff';
    ctx.fillRect(x-size,y,size*3,size);
    ctx.fillRect(x,y-size,size,size*3);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cat,688,100,448,392);
  ctx.fillStyle = '#211630';
  ctx.fillRect(0,504,width,96);
  ctx.fillStyle = '#d1b1ff';
  ctx.fillRect(0,504,width,4);

  function text(value, x, y, size, weight, color, maxWidth=580) {
    ctx.fillStyle = color;
    ctx.font = weight+' '+size+'px "DM Sans", system-ui, sans-serif';
    ctx.fillText(value,x,y,maxWidth);
  }
  const support = supportLabel(report);
  const first = firstSquatLabel(report);
  text(report.year+' Wrapped',60,90,52,700,'#e2ccff');
  text(report.completed.toLocaleString('en-US'),52,268,174,850,'#fffaff');
  text(first ? 'squat completed' : 'squats completed',60,330,52,650,'#fffaff');
  if (first) text(first,60,403,40,700,'#ffe094');
  if (support) text(support,60,first ? 461 : 410,35,600,'#f4eaff');
  text('@'+login,60,567,38,600,'#e2ccff',790);
  ctx.textAlign = 'right';
  text('Exerfries',1140,567,40,800,'#fffaff',260);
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
    <canvas width="1200" height="600" ref={canvas} role="img" hidden={!png}
      aria-label={[`${report.year} Wrapped`, '@'+login, completedLabel(report.completed), firstSquatLabel(report), supportLabel(report)].filter(Boolean).join(' · ')}/>
    {failed ? <p role="alert">Could not draw the card. {completedLabel(report.completed)}</p>
      : !png ? <p role="status">Preparing PNG…</p>
      : <a className="btn btn-secondary" href={png} download={'Exerfries-'+report.year+'.png'}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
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

function MonthDetails({month, timezone}) {
  return <div className="month-details" aria-live="polite">
    {month.active ? <dl>
      <div><dt>Completed</dt><dd>{month.completed.toLocaleString('en-US')}</dd></div>
      <div><dt>Added</dt><dd data-change={month.added > 0 ? 'added' : undefined}>{signedCount(month.added)}</dd></div>
      <div><dt>Forgiven</dt><dd data-change={month.forgiven > 0 ? 'forgiven' : undefined}>{signedCount(month.forgiven,true)}</dd></div>
      {month.streams > 0 && <div><dt>Streams</dt><dd>{month.streams}</dd></div>}
    </dl> : <p>No activity in {month.name}.</p>}
    <small>{timezone}</small>
  </div>;
}

function MonthPicker({months, selected, onSelect}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const picker = useRef(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event) {
      if (!picker.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current.focus();
  }

  return <div className="month-picker" ref={picker}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button type="button" ref={trigger} className="wrapped-choice" aria-expanded={open}
      onClick={()=>setOpen(!open)}>
      {selected.name} <Chevron expanded={open}/>
    </button>
    {open && <div className="month-grid" role="group" aria-label="Choose a month">
      {months.map(month => <button type="button" key={month.name} aria-pressed={month.name === selected.name}
        data-active={month.active} aria-label={month.name + (month.active ? ', has activity' : ', no activity')}
        onClick={()=>{onSelect(month.name);close();}}>
        {month.name.slice(0,3)}
      </button>)}
    </div>}
  </div>;
}

function MonthlyReport({report}) {
  const months = calendarMonths(report.months);
  const active = months.filter(month => month.active);
  const [choice, setChoice] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const selected = months.find(month => month.name === choice) ?? active.at(-1);
  return <section className="wrapped-months" aria-label="Monthly activity">
    <div className="wrapped-heading">
      <h4>Monthly activity</h4>
      {active.length > 1 && <MonthPicker months={months} selected={selected} onSelect={setChoice}/>}
    </div>
    {!selected ? <p>No activity in {report.year}.</p> : <>
      {active.length === 1 && <button type="button" className="month-summary" aria-expanded={expanded}
        onClick={()=>setExpanded(!expanded)}>
        <strong>{selected.name}</strong>
        <span>{selected.completed.toLocaleString('en-US')} completed</span>
        <Chevron right expanded={expanded}/>
      </button>}
      {(active.length > 1 || expanded) && <MonthDetails month={selected} timezone={report.timezone}/>}
    </>}
    {report.leaders.length > 0 && <p className="wrapped-leaders">
      Top supporters of {report.year} · {report.leaders.map(p=>p.viewer+' +'+p.added).join(' · ')}
    </p>}
  </section>;
}

export function Wrapped({login, loadHistory}) {
  const [year,setYear] = useState(null);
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
        setYear(available[0]);
        return;
      }
      setReport(data);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [year, loadHistory, retry]);

  const displayed = year ?? report?.year;
  return <section className="wrapped" aria-label="Year in review">
    <div className="wrapped-heading">
      <h3>Year in review</h3>
      {years.length > 1 ? <div className="wrapped-year">
        <select className="control" aria-label="Year" value={displayed} onChange={event=>{
          setReport(null);
          setFailed(false);
          setYear(Number(event.target.value));
        }}>
          {years.map(value=><option key={value}>{value}</option>)}
        </select>
        <Chevron/>
      </div> : <strong>{displayed}</strong>}
    </div>
    {failed ? <p role="alert">Could not load the report. <button type="button" className="btn btn-text"
      onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>Retry</button></p>
      : !report ? <p role="status">Loading report…</p> : <>
        <ShareCard report={report} login={login}/>
        <MonthlyReport report={report}/>
      </>}
  </section>;
}
