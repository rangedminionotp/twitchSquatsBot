import {useCallback, useEffect, useRef, useState} from 'react';
import {consoleData} from './data.js';

const paths = {queue:'/api/queue', camera:'/api/camera', stats:'/api/stats', settings:'/api/settings'};

export async function request(path, body, signal = AbortSignal.timeout(10000)) {
  const response = await fetch(path, {signal, cache:'no-store', ...(body && {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
  })});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
  return data;
}

export function useConsole() {
  const [snapshot, setSnapshot] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);
  const refresh = useCallback(async signal => {
    const revision = version.current;
    const timeout = AbortSignal.timeout(10000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const results = await Promise.allSettled(Object.entries(paths).map(async ([key, path]) => [key, await request(path, null, requestSignal)]));
    if (signal?.aborted || revision !== version.current) return;
    const data = Object.fromEntries(results.filter(result => result.status === 'fulfilled').map(result => result.value));
    setSnapshot(data);
    return results.every(result => result.status === 'fulfilled');
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function poll() {
      if (!lock.current) await refresh(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(poll, 2000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [refresh]);
  async function change(key, body) {
    if (lock.current) return;
    lock.current = true;
    version.current++;
    setBusy(true);
    setError('');
    try {
      const updated = await request(paths[key], body, AbortSignal.timeout(10000));
      setSnapshot(previous => ({...previous, [key]:updated}));
      await refresh(AbortSignal.timeout(10000));
    } catch (failure) { setError(failure.message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function disconnect() {
    if (lock.current) return false;
    lock.current = true;
    version.current++;
    setBusy(true);
    try {
      const settings = await request('/api/twitch/disconnect', {});
      setSnapshot(previous => ({...previous, settings}));
      return true;
    } finally { lock.current = false; setBusy(false); }
  }
  return {data:consoleData(snapshot), busy, error, change, disconnect};
}
