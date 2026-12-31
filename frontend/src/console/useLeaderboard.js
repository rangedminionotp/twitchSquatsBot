import {useState, useEffect, useLayoutEffect, useRef} from 'react';
import {deviceCalendar} from './activityCalendar.js';
import {useReportRevision} from './useReportRevision.js';
import {rankingFilters, rankingQuery} from './historyQuery.js';
import {updateQuery} from './useConsoleNavigation.js';
import {measureRanking, moveRanking} from './rankingMotion.js';
import {usePageTarget} from './Pagination.jsx';

function useDeviceCalendar() {
  const [calendar,setCalendar] = useState(deviceCalendar);
  useEffect(()=>{
    function check() {
      if (document.hidden) return;
      const next = deviceCalendar();
      setCalendar(old=>old.timezone===next.timezone && old.day===next.day ? old : next);
    }
    // No network request unless the local day or device time zone changes.
    const timer = setInterval(check,60000);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[]);
  return calendar;
}

export function useLeaderboard({load,shared,supportRevision,activityRevision}) {
  const calendar = useDeviceCalendar();
  const [years,setYears] = useState([]);
  const [filters,setFilters] = useState(()=>rankingFilters(location.search));
  const {period,metric,search,offset} = filters;
  const activity = metric==='activity';
  const updateKey = useReportRevision(activity ? activityRevision : supportRevision);
  const [canActivity,setCanActivity] = useState(!shared);
  const [page,setPage] = useState(null);
  const [error,setError] = useState(false);
  const [channel,setChannel] = useState(null);
  const [changes,setChanges] = useState(null);
  const previous = useRef(null);
  const restore = useRef(history.state?.rankingScroll);
  const {list,requestPage} = usePageTarget(page);
  const feeders = metric==='forgiven';

  useEffect(()=>{
    const controller = new AbortController();
    const lastRead = {};
    let timer, busy = false, received = false;
    async function refresh() {
      if (busy || (shared && document.hidden)) return;
      busy = true;
      try {
        const request = calendar.timezone ? {...filters,timezone:calendar.timezone} : filters;
        const data = await load(request,controller.signal,lastRead);
        if (controller.signal.aborted) return;
        if (offset && !(activity ? data.entries : data.leaders).length) {
          change({offset:0},true);
          return;
        }
        setYears(data.years);
        if (shared || activity) {
          // Expanded rows may have changed the layout since the previous poll.
          if (previous.current) {
            for (const item of previous.current.entries.values()) item.top = item.row.offsetTop;
          }
          setChannel({login:data.channel, avatar:data.channel_avatar, twitch:true, owed:data.owed});
          if (shared) {
            setCanActivity(data.activity_enabled===true);
            timer = setTimeout(refresh,6000);
          }
        }
        received = true;
        setError(false);
        // A resumed tab needs fresh row measurements even after a 304.
        if (activity) {
          // Keep the reader's position when newly arrived events shift page boundaries.
          setPage(old=>offset && old && old.timezone===data.timezone && old.today===data.today &&
            old.entries[0]?.key!==data.entries[0]?.key
            ? {...data,entries:old.entries,pending:true} : data);
        } else setPage(shared && !previous.current ? {...data} : data);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (shared && activity && failure.status===403) {
          setCanActivity(false);
          setYears([]);
          change({metric:'added'},true);
          return;
        }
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
  },[load,filters,shared,updateKey,calendar]);

  useLayoutEffect(()=>{
    if (!shared || activity) return;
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
    if (next.metric!=='activity' || next.category==='all') delete next.category;
    if ('category' in patch && next.category===filters.category) return;
    restore.current = null;
    updateQuery(rankingQuery(next),{typing:'search' in patch,replace});
    setPage(null);
    setError(false);
    setFilters(next);
  }

  return {calendar,years,filters,activity,canActivity,page,error,channel,changes,list,requestPage,feeders,change};
}
