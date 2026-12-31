import {useEffect, useState} from 'react';
import {watchCloudOverlay} from './cloudOverlayFeed.js';

async function readJson(path, signal) {
  const response = await fetch(path, {signal, cache:'no-store'});
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Object.assign(Error(body?.error || `HTTP ${response.status}`), {status:response.status});
  }
  return response.json();
}

export function useOverlay(route) {
  // One identity per Browser Source document, including SSE retries and polling.
  const [instance] = useState(()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),
    value=>value.toString(16).padStart(2,'0')).join(''));
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!route) return;
    if (route.view === 'cloud-overlay') {
      setInvalid(false);
      setState(null);
      setError('');
      return watchCloudOverlay(route.endpoint, snapshot => {
        setState(snapshot);
        setError('');
      }, (message, invalid) => {
        if (invalid) { setInvalid(true); setState(null); }
        setError(message);
      }, instance);
    }
    const controller = new AbortController();
    const {signal} = controller;
    let timer, events, revision = 0;
    async function start() {
      const config = await readJson('/api/web-config', signal);
      const endpoint = config.overlayStatePath;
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
          if (!signal.aborted && before === revision && value?.status) { setState(value); setError(''); }
        } catch { /* Keep the last local snapshot until the next poll. */ }
        finally {
          if (!signal.aborted) timer = setTimeout(poll, 1000);
        }
      }
      void poll();
    }
    start().catch(failure => { if (!signal.aborted) setError(failure.message); });
    return () => { controller.abort(); clearTimeout(timer); events?.close(); };
  }, [route, instance]);
  return {state, error, invalid};
}
