import {useEffect, useState} from 'react';

async function readJson(path, signal) {
  const response = await fetch(path, {signal, cache:'no-store'});
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Object.assign(Error(body?.error || `HTTP ${response.status}`), {status:response.status});
  }
  return response.json();
}

export function useOverlay(route) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    let timer, events, revision = 0;
    const cloud = route.view === 'cloud-overlay';
    async function start() {
      const config = cloud ? {} : await readJson('/api/web-config', signal);
      const endpoint = cloud ? route.endpoint : config.overlayStatePath;
      if (signal.aborted) return;
      if (route.view === 'overlay' && config.overlayEventsPath && typeof EventSource === 'function') {
        events = new EventSource(config.overlayEventsPath);
        events.onmessage = ({data}) => {
          try {
            const value = JSON.parse(data);
            if (value?.status) { revision++; setState(value); }
          } catch { /* Next poll can recover. */ }
        };
      }
      async function poll() {
        const before = revision;
        try {
          const value = await readJson(endpoint, signal);
          if (!signal.aborted && before === revision && (cloud || value?.status)) { setState(value); setError(''); }
        } catch (failure) {
          if (!signal.aborted && cloud) {
            if (failure.status === 404) setState(null);
            setError(failure.message);
          }
        } finally {
          if (!signal.aborted) timer = setTimeout(poll, cloud ? 3000 : 1000);
        }
      }
      void poll();
    }
    start().catch(failure => { if (!signal.aborted) setError(failure.message); });
    return () => { controller.abort(); clearTimeout(timer); events?.close(); };
  }, [route]);
  return {state, error};
}
