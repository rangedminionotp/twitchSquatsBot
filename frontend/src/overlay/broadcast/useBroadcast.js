import {useEffect, useState} from 'react';
import {hasNewRep, newSupport} from './broadcastData.js';

export function useBroadcast() {
  const [snapshot, setSnapshot] = useState(null);
  const [alert, setAlert] = useState(null);
  const [completion, setCompletion] = useState(null);
  const [repId, setRepId] = useState(0);
  useEffect(() => {
    let stopped = false;
    let request, previous, timer, hide, finish, lastCompletion;
    async function poll() {
      request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 5000);
      try {
        const response = await fetch('/api/broadcast-overlay', {signal:request.signal, cache:'no-store'});
        if (!response.ok) return;
        const next = await response.json();
        if (request.signal.aborted) return;
        const contribution = newSupport(previous, next);
        if (next.completed_set && next.completed_set.id !== lastCompletion) {
          lastCompletion = next.completed_set.id;
          clearTimeout(finish);
          setCompletion(next.completed_set);
          finish = setTimeout(() => setCompletion(null), Math.min(3000, next.completed_set.remaining_ms));
        }
        if (previous && previous.stream_id !== next.stream_id) { clearTimeout(hide); setAlert(null); }
        if (contribution) {
          clearTimeout(hide);
          setAlert({...contribution, id:JSON.stringify([next.stream_id, next.support_count])});
          hide = setTimeout(() => setAlert(null), 6500);
        }
        if (hasNewRep(previous, next)) setRepId(id => id + 1);
        previous = next;
        setSnapshot(next);
      } catch { /* Keep the last visible frame and retry. */ }
      finally {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => {
      stopped = true;
      request?.abort();
      clearTimeout(timer);
      clearTimeout(hide);
      clearTimeout(finish);
    };
  }, []);
  return {snapshot, alert, completion, repId};
}
