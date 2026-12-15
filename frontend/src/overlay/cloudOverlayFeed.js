// Browser Sources can stay open across scene changes, network loss and deploys.
// Only one transport owns the current snapshot, even if an old fetch resolves late.
export function watchCloudOverlay(endpoint, onSnapshot, onFailure) {
  let stream, pending, watchdog, retry, pollTimer;
  let stopped = false;
  let backoff = 2000;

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
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 4000);
    try {
      const response = await fetch(endpoint, {cache:'no-store', signal:request.signal});
      if (pending !== request) return;
      if (response.status === 404) return invalid();
      if (!response.ok) throw Error('Snapshot unavailable');
      const data = await response.json();
      if (pending === request) onSnapshot(data);
    } catch {
      if (pending === request) onFailure('Reconnecting…', false);
    } finally {
      clearTimeout(timeout);
      if (pending === request) {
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
      const source = new EventSource(endpoint);
      stream = source;
      watchdog = setTimeout(fallback, 2500);
      source.onerror = () => { if (stream === source) fallback(); };
      source.addEventListener('invalid', () => { if (stream === source) invalid(); });
      source.onmessage = ({data}) => {
        if (stream !== source) return;
        let snapshot;
        try { snapshot = JSON.parse(data); } catch { return fallback(); }
        stopPolling();
        clearTimeout(watchdog);
        watchdog = setTimeout(fallback, 12000);
        backoff = 2000;
        onSnapshot(snapshot);
      };
    } catch {
      fallback();
    }
  }

  function resume() {
    if (!document.hidden && !stopped) {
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
