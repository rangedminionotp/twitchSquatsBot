import {useEffect, useState} from 'react';
import {ReportCard} from './ReportCard.jsx';
import {drawWrappedSky} from './wrappedSky.js';
import {updateQuery} from './useConsoleNavigation.js';
import {completedLabel} from './wrappedReport.js';

const number = x => x == null ? '—' : x.toLocaleString('en-US');
const signed = (x, sign) => x ? sign + number(x) : '0';
const leader = (person, sign) => person ? person.viewer + '  ' + signed(person.count, sign) +
  (person.tied ? ' (tie)' : '') : '—';
const balance = r => number(r.before) + ' → ' + number(r.after);

function drawRecap(canvas, r, login, cat) {
  const ctx = canvas.getContext('2d');
  drawWrappedSky(ctx);
  ctx.drawImage(cat,790,34,346,303);
  function text(value,x,y,size,weight=700,color='#fffaff',width=650) {
    ctx.fillStyle = color;
    ctx.font = weight+' '+size+'px "DM Sans", system-ui, sans-serif';
    ctx.fillText(value,x,y,width);
  }
  ctx.shadowColor = '#200c38b0';
  ctx.shadowBlur = 9;
  text('Stream recap · '+r.date,52,77,42,750,'#ffe6a1',715);
  text(number(r.completed),44,225,145,850);
  text(r.completed===1?'squat completed':'squats completed',55,285,48);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#1b112de6';
  ctx.fillRect(0,345,1200,210);
  const purple = '#d8baff', gold = '#ffda83';
  const stats = [
    ['Added', signed(r.added,'+'), purple],
    ['Forgiven', signed(r.forgiven,'−'), gold],
    ['Squats owed', balance(r), '#fffaff'],
  ];
  stats.forEach(([title,value,color],i)=>{
    text(title,55+i*335,397,31,500,'#e6ddee');
    text(value,55+i*335,460,52,800,color,i===2?425:300);
  });
  text('Top Challenger   '+leader(r.challenger,'+'),55,524,29,600,purple,530);
  text('Top Feeder   '+leader(r.feeder,'−'),630,524,29,600,gold,525);
  ctx.fillStyle='#291b3d';
  ctx.fillRect(0,555,1200,81);
  ctx.fillStyle='#ddbbff';
  ctx.fillRect(0,554,1200,4);
  text('@'+login,55,609,36,700,'#fffaff',815);
  ctx.textAlign='right';
  text('Exerfries',1145,609,38,850);
  ctx.textAlign='left';
}

export function StreamRecap({load, login, stream}) {
  const [id,setId] = useState(()=>new URLSearchParams(location.search).get('stream') || null);
  const [data,setData] = useState(null);
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  const lastEnd = stream?.state==='offline' ? stream.started : null;
  useEffect(()=>{
    let cancelled = false;
    setFailed(false);
    setData(null);
    load(id).then(result=>{
      if (cancelled) return;
      const {report, timezone:timeZone} = result;
      const date = report && new Date(report.started*1000).toLocaleDateString('en-US',{timeZone,dateStyle:'medium'});
      setData({...result,report:report && {...report,date}});
    })
      .catch(()=>{if (!cancelled) setFailed(true);});
    return ()=>{cancelled=true;};
  },[load,id,lastEnd,retry]);
  function choose(value) {
    updateQuery(value ? '?stream='+encodeURIComponent(value) : '');
    setId(value || null);
  }
  if (failed) return <p role="alert">Couldn’t load stream recap. <button className="btn btn-text"
    onClick={()=>setRetry(n=>n+1)}>Retry</button></p>;
  if (!data) return <p role="status">Loading stream recap…</p>;
  const {sessions,timezone:timeZone,report:r} = data;
  if (!sessions.length) return <section className="card recap-empty">
    <h2>{stream?.state==='live'?'Stream in progress':'No completed streams yet'}</h2>
    <p>Your recap will appear here when Twitch reports that your stream has ended.</p>
  </section>;
  if (!r) return <p>This stream is unavailable. <button className="btn btn-text"
    onClick={()=>choose(null)}>View latest recap</button></p>;
  const date = time=>new Date(time*1000).toLocaleDateString('en-US',{timeZone,dateStyle:'medium'});
  const clock = time=>new Date(time*1000).toLocaleTimeString('en-US',{timeZone,timeStyle:'short'});
  const details = [
    ['Squats completed', number(r.completed)],
    ['Added', signed(r.added,'+'), 'plus'],
    ['Forgiven', signed(r.forgiven,'−'), 'minus'],
    ...(r.adjustment ? [['Manual changes',signed(Math.abs(r.adjustment),r.adjustment>0?'+':'−')]] : []),
    ['Squats owed', balance(r)],
    ['Top Challenger', leader(r.challenger,'+'),'plus'],
    ['Top Feeder', leader(r.feeder,'−'),'minus'],
  ];
  const start = date(r.started);
  return <section className="wrapped recap" aria-label="Stream recap">
    <select className="control recap-select" aria-label="Choose stream" value={r.id} onChange={e=>choose(e.target.value)}>
      {sessions.map(s=><option key={s.id} value={s.id}>{date(s.started)} · {clock(s.started)}</option>)}
    </select>
    <ReportCard key={r.id} report={r} login={login} drawCard={drawRecap}
      filename={'Exerfries-recap-'+new Date(r.started*1000).toLocaleDateString('sv-SE',{timeZone})+'-'+r.id+'.png'}
      label={['Stream recap',start,'@'+login,completedLabel(r.completed)].join(' · ')}/>
    <section className="recap-summary">
      <h2>Stream totals</h2>
      <p>{clock(r.started)} – {start!==date(r.ended) && date(r.ended)+' '}{clock(r.ended)} · {timeZone}</p>
      <dl>{details.map(([label,value,tone])=><div key={label}>
        <dt>{label}</dt><dd className={tone}>{value}</dd>
      </div>)}</dl>
      {(r.before==null || r.after==null) && <p>Some balances predate tracking.</p>}
    </section>
  </section>;
}
