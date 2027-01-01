import {Gauge, Bell, CheckCircle2, ChevronRight, Radio, Users} from 'lucide-react';
import {useEffect, useId, useState} from 'react';
import {request} from '../../../../../static/cloud/api.js';
import {cloudLinks} from '../../../shared/navigation/navigation.js';
import {useFilterPopup} from '../../shared/useFilterPopup.js';
import copy from '../../../resourceProvider/console/ConsoleTopbar.js';
import {notifications} from './notifications.js';

export function NotificationBell({csrf,bandwidth,listener,authorization,navigate}) {
  const {open,setOpen,picker,trigger,close} = useFilterPopup();
  const id = useId();
  const [check,setCheck] = useState();
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    let current, pauseUntil = 0;
    function refresh() {
      if (document.hidden || Date.now() < pauseUntil) return;
      current?.abort();
      const controller = current = new AbortController();
      request('/api/studio/notifications',{},csrf,{signal:controller.signal}).then(data=>{
        if (controller.signal.aborted) return;
        setCheck(data.subscriptions);
        setFailed(false);
      }).catch(error=>{
        if (error.retryMs) pauseUntil = Date.now() + error.retryMs;
        if (!controller.signal.aborted) setFailed(true);
      });
    }
    refresh();
    const timer = setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('exerfries:review',refresh);
    return ()=>{
      current?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('exerfries:review',refresh);
    };
  },[csrf,retry]);
  const {items,count:issues,more} = notifications(check,listener,authorization);
  const count = issues + (bandwidth ? 1 : 0);
  function link(target) {
    if (target==='event-listener' || target==='twitch-permissions') {
      return {href:cloudLinks.settings+'/live-events#'+target,onClick:close};
    }
    const query = '?review='+encodeURIComponent(target);
    return {href:'/history'+query,onClick:event=>{
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      close();
      if (!navigate) return;
      event.preventDefault();
      navigate('history',null,query);
    }};
  }
  return <div className="notification-bell" ref={picker}
    onBlur={event=>{if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}
    onKeyDown={event=>{if (event.key==='Escape' && open) close();}}>
    <button type="button" className="notification-toggle" ref={trigger}
      aria-label={count?'Notifications, '+count+(count===1?' needs attention':' need attention'):'Notifications'}
      aria-expanded={open} aria-controls={open?id:undefined}
      onClick={()=>{if(!open) setRetry(n=>n+1); setOpen(!open);}}>
      <Bell size={19} strokeWidth={1.75} aria-hidden="true"/>
      {count>0 && <span aria-hidden="true">{count>99?'99+':count}</span>}
    </button>
    {open && <section id={id} className="notification-panel" aria-label="Notifications">
      <h2 className="ef-heading">Notifications</h2>
      {bandwidth && <p className="traffic-notice" role="status">
        <Gauge size={18} aria-hidden="true"/>
        <span>{copy.trafficUsage(bandwidth)}<small>{copy.trafficLevels[bandwidth.level]}</small></span>
      </p>}
      {failed && <p role="alert">Couldn’t refresh notifications. <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
      {!failed && !count && <p role="status">{check===undefined?'Checking…':<>
        <CheckCircle2 size={18} aria-hidden="true"/>Nothing needs your attention</>}</p>}
      {items.map(({title,detail,target},i)=>{
        const Icon = target==='event-listener'||target==='twitch-permissions'?Radio:Users;
        return <a key={target+title+i} {...link(target)}>
          <Icon size={18} aria-hidden="true"/>
          <span>{title}<small>{detail}</small></span>
          <ChevronRight size={16} aria-hidden="true"/>
        </a>;
      })}
      {check && <a className="notification-all" {...link('subscriptions')}>
        {more>0?'Review subscriptions ('+more+' more)':'View subscription checks'}
        <ChevronRight size={16} aria-hidden="true"/>
      </a>}
    </section>}
  </div>;
}
