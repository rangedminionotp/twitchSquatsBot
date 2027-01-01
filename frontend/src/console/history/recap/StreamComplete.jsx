import {useEffect, useRef, useState} from 'react';
import {HistoryIcon as Icon} from '../../shared/reports/HistoryIcon.jsx';
import {datedRecap, leader} from './recapFormat.js';
import {RecapImage} from './RecapImage.jsx';
import {markRecapSeen, matchesRecap, recentRecap, recapSeen} from './recapNotice.js';

export default function StreamComplete({stream,account,login,load}) {
  const shown = useRef(null);
  const dialog = useRef(null);
  const [data,setData] = useState(null);
  const id = recentRecap(stream);
  const {ended,checked,state,stream_id} = stream ?? {};
  useEffect(()=>{
    if (state==='live' || (data && data.report.id!==stream_id)) setData(null);
  },[state,stream_id,data]);

  useEffect(()=>{
    if (!id || shown.current===id || recapSeen(account,id)) return;
    let cancelled = false;
    let pending = false;
    function ready() {
      return !cancelled && !document.hidden && !document.querySelector('dialog[open]') &&
        shown.current!==id && !recapSeen(account,id);
    }
    async function present() {
      if (pending || !ready()) return;
      pending = true;
      try {
        const result = await load(id);
        if (!matchesRecap(result.report,id,ended)) return;
        const report = datedRecap(result);
        function show() {
          if (!ready()) return;
          shown.current = id;
          markRecapSeen(account,id);
          setData({report,timeZone:result.timezone});
        }
        // Two visible windows can finish loading the same report together.
        if (navigator.locks) await navigator.locks.request('exerfries:recap:'+account,show);
        else show();
      } catch {
        // Retry on the next Twitch check. Never block live controls on this read.
      } finally { pending = false; }
    }
    void present();
    document.addEventListener('visibilitychange',present);
    document.addEventListener('close',present,true);
    return ()=>{
      cancelled = true;
      document.removeEventListener('visibilitychange',present);
      document.removeEventListener('close',present,true);
    };
  },[id,ended,checked,account,load]);

  useEffect(()=>{
    if (data) dialog.current.showModal();
  },[data]);
  if (!data) return null;
  const {report,timeZone} = data;
  return <dialog ref={dialog} className="stream-complete" aria-labelledby="complete-title"
    onClose={()=>setData(null)}>
    <header>
      <Icon name="sparkle"/><h2 id="complete-title">Stream complete!</h2>
      <button type="button" aria-label="Close recap" onClick={()=>dialog.current.close()}><Icon name="close"/></button>
    </header>
    <RecapImage {...{report,timeZone,login}}/>
    <dl>
      <div><dt><Icon name="sets"/>Top Challenger</dt><dd>{leader(report.challenger,'+')}</dd></div>
      <div><dt><Icon name="fries"/>Top Feeder</dt><dd>{leader(report.feeder,'−')}</dd></div>
    </dl>
  </dialog>;
}
