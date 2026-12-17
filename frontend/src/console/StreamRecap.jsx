import {useEffect, useState} from 'react';
import {ReportCard} from './ReportCard.jsx';
import {drawRecap} from './recapCard.js';
import {updateQuery} from './useConsoleNavigation.js';
import {completedLabel} from './wrappedReport.js';

const number = x => x == null ? '—' : x.toLocaleString('en-US');
const signed = (x, sign) => x ? sign + number(x) : '0';
export const leader = (person, sign) => person ? person.viewer + '  ' + signed(person.count, sign) +
  (person.tied ? ' (tie)' : '') : '—';
const balance = r => number(r.before) + ' → ' + number(r.after);

export function datedRecap({report,timezone}) {
  return report && {...report, date:new Date(report.started*1000)
    .toLocaleDateString('en-US',{timeZone:timezone,dateStyle:'medium'})};
}

export function RecapImage({report:r,login,timeZone}) {
  return <ReportCard key={r.id} report={r} login={login} drawCard={drawRecap} wordmark copyImage
    filename={'Exerfries-recap-'+new Date(r.started*1000).toLocaleDateString('sv-SE',{timeZone})+'-'+r.id+'.png'}
    label={['Stream recap',r.date,'@'+login,completedLabel(r.completed),
      number(r.added)+' added',number(r.forgiven)+' forgiven'].join(' · ')}/>;
}

export function StreamRecap({load, login, stream}) {
  const [id,setId] = useState(()=>new URLSearchParams(location.search).get('stream') || null);
  const [data,setData] = useState(null);
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  const lastEnd = stream?.ended;
  useEffect(()=>{
    let cancelled = false;
    setFailed(false);
    setData(null);
    load(id).then(result=>{
      if (cancelled) return;
      setData({...result,report:datedRecap(result)});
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
    <RecapImage report={r} login={login} timeZone={timeZone}/>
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
