import {useCallback, useEffect, useRef, useState} from 'react';
import {request, isTransientFailure} from '../../../static/cloud/api.js';

const endpoint = '/api/community/play';

// One snapshot per mounted session. A failed write can only be retried with its original ID.
export function usePlay(csrf, revision) {
  const [state, set] = useState({});
  const [cursor, page] = useState(0);
  const read = useRef(), write = useRef(), slot = useRef({}), blocked = useRef(false);
  const refresh = useCallback(async () => {
    if (blocked.current || write.current || document.hidden) return;
    read.current?.abort();
    const controller = read.current = new AbortController();
    try {
      const data = await request(endpoint + (cursor ? '?before='+cursor : ''), null, null,
        {signal:controller.signal, snapshot:slot.current});
      if (controller.signal.aborted) return;
      if (data.csrf !== csrf) throw Object.assign(Error('Session changed'), {status:403});
      set(s => ({...s, data, unavailable:false}));
      return data;
    } catch (error) {
      if (controller.signal.aborted) return;
      if ([401,403,404].includes(error.status)) {
        blocked.current = true;
        set({error:'Play session ended. Reload to sign in again.'});
      } else set(s => ({...s, unavailable:true}));
    }
  }, [csrf,cursor]);
  useEffect(() => {
    // Coalesce rapid rep confirmations during recovery into a single wallet read.
    const initial = setTimeout(refresh, 100);
    const timer = setInterval(refresh, 8000);
    document.addEventListener('visibilitychange',refresh);
    return () => {
      clearInterval(timer);
      clearTimeout(initial);
      document.removeEventListener('visibilitychange',refresh);
      read.current?.abort();
    };
  }, [refresh,revision]);
  useEffect(() => () => write.current?.abort(), []);

  async function submit(payload) {
    if (write.current || blocked.current) return;
    read.current?.abort();
    const controller = write.current = new AbortController();
    set(s => ({data:s.data, busy:true}));
    try {
      const receipt = await request(endpoint,payload,csrf,{signal:controller.signal});
      if (!controller.signal.aborted) set(s => ({data:s.data, receipt, busy:true}));
    } catch (error) {
      if (controller.signal.aborted) return;
      const retry = isTransientFailure(error) ? payload : null;
      set(s => ({data:s.data, retry, error:retry ? 'Confirmation lost. Retry to check this action.' : error.message}));
    } finally {
      write.current = null;
      if (!controller.signal.aborted) {
        await refresh();
        if (!blocked.current) set(s => ({...s,busy:false}));
      }
    }
  }
  return {...state, cursor, page, refresh,
    retryAction:() => submit(state.retry),
    busy:!!(state.busy || state.retry || state.unavailable),
    act:(action,subject='') => submit({request_id:crypto.randomUUID(),round_id:state.data.round,action,subject,
      ...(action==='redeem' ? {expected_price:state.data.rewards.find(r=>r.id===subject)?.price} : {})})};
}
