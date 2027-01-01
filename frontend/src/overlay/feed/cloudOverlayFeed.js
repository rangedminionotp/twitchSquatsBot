import {validateDocument} from '../../shared/overlay/validation.js';
import {request} from '../../../../static/cloud/api.js';

// Browser Sources can stay open across scene changes, network loss and deploys.
// Only one transport owns the current snapshot, even if an old fetch resolves late.
export function watchCloudOverlay(endpoint, onSnapshot, onFailure, instance = '') {
  const sourceURL = endpoint+'?heartbeat=1'+(instance ? '&instance='+instance : '');
  const pollURL = instance ? endpoint+'?instance='+instance : endpoint;
  let stream, pending, watchdog, retry, pollTimer;
  let revision=0, lastTheme;
  function deliver(data) {
    const next=data?.studio_revision??0;
    if (!data || !Number.isSafeInteger(next) || next<revision) return;
    // A source may outlive a deployment. Keep counts moving if it does not
    // understand the new document, without executing incompatible rules.
    if (data.theme?.template!=null) {
      try {
        const template=validateDocument(data.theme.template);
        data={...data,theme:{...data.theme,template}};
      } catch {
        onSnapshot({...data,theme:lastTheme,signals:[],subscriptions:[],completed_sets:[],preview:null});
        return;
      }
    }
    revision=next;
    lastTheme=data.theme;
    onSnapshot(data);
  }
  let stopped = false;
  let backoff = 2000, pauseUntil = 0;
  const lastRead = {};

  function stopStream() {
    clearTimeout(watchdog);
    clearTimeout(retry);
    stream?.close();
    stream = null;
  }

  function stopPolling() {
    clearTimeout(pollTimer);
    pending?.abort();
    pending = null;
  }

  function invalid() {
    stopStream();
    stopPolling();
    stopped = true;
    onFailure('Overlay link invalid or reset', true);
  }

  async function poll() {
    if (stopped || pending) return;
    const controller = new AbortController();
    pending = controller;
    try {
      const data = await request(pollURL, null, null, {signal:controller.signal, timeout:4000, snapshot:lastRead});
      if (pending === controller) deliver(data);
    } catch (error) {
      if (pending !== controller) return;
      if (error.status === 404) return invalid();
      if (error.code === 'bandwidth') {
        pauseUntil = Date.now() + error.retryMs;
        stopStream();
        stopPolling();
        retry = setTimeout(connect, error.retryMs);
        return onFailure(error.message, false);
      }
      onFailure('Reconnecting…', false);
    } finally {
      if (pending === controller) {
        pending = null;
        pollTimer = setTimeout(poll, 1000);
      }
    }
  }

  function fallback() {
    stopStream();
    clearTimeout(pollTimer);
    void poll();
    if (typeof EventSource === 'function' && !stopped) {
      retry = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 30000);
    }
  }

  function connect() {
    if (stopped) return;
    stopStream();
    if (typeof EventSource !== 'function') return fallback();
    try {
      const source = new EventSource(sourceURL);
      stream = source;
      watchdog = setTimeout(fallback, 2500);
      source.onerror = () => { if (stream === source) fallback(); };
      source.addEventListener('invalid', () => { if (stream === source) invalid(); });
      function heartbeat() {
        if (stream !== source) return;
        clearTimeout(watchdog);
        watchdog = setTimeout(fallback, 12000);
      }
      source.addEventListener('ping', heartbeat);
      source.onmessage = ({data}) => {
        if (stream !== source) return;
        let snapshot;
        try { snapshot = JSON.parse(data); } catch { return fallback(); }
        stopPolling();
        heartbeat();
        backoff = 2000;
        deliver(snapshot);
      };
    } catch {
      fallback();
    }
  }

  function resume() {
    if (!document.hidden && !stopped && Date.now() >= pauseUntil) {
      stopPolling();
      connect();
    }
  }
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  connect();
  return () => {
    stopped = true;
    window.removeEventListener('online', resume);
    document.removeEventListener('visibilitychange', resume);
    stopStream();
    stopPolling();
  };
}
