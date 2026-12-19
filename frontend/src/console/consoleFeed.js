// The event stream carries validators only. Always read private data through
// the authenticated snapshot request, including after a session change.
export function consoleFeed({url, refresh, tag, heartbeat, busy}) {
  let source = null, expected = null, reading = false, closed = false;
  let lastMessage = 0, reconnectAt = 0, delay = 5000, lastCheck = 0;
  let interval, pauseUntil = 0;

  async function poll() {
    if (closed || Date.now() < pauseUntil || document.hidden || busy() || reading) return;
    reading = true;
    lastCheck = Date.now();
    try {
      const retryMs = await refresh();
      if (retryMs > 0 && !closed) {
        disconnect();
        pauseUntil = Date.now() + retryMs;
      }
    }
    finally { reading = false; }
  }

  function disconnect() {
    const stream = source;
    source = null;
    stream?.close();
    expected = null;
  }

  function fallback() {
    disconnect();
    reconnectAt = Date.now() + delay;
    delay = Math.min(delay * 2, 60000);
    void poll();
  }

  function connect() {
    if (!window.EventSource || source || Date.now() < reconnectAt) return;
    lastMessage = Date.now();
    try {
      const stream = new window.EventSource(url);
      source = stream;
      stream.onmessage = ({data}) => {
        if (source !== stream || document.hidden) return;
        lastMessage = Date.now();
        delay = 5000;
        if (data !== '.') expected = data;
        // A missed refresh (busy or failed read) retries on the next pulse.
        if (!expected || expected !== tag()) void poll();
        else heartbeat();
      };
      stream.onerror = () => { if (source === stream) fallback(); };
      stream.addEventListener('invalid', stream.onerror);
    } catch { fallback(); }
  }

  function tick() {
    if (closed || document.hidden || Date.now() < pauseUntil) return;
    if (source && Date.now() - lastMessage >= 6500) return fallback();
    // Keep polling through reconnects until the first validator arrives.
    // Revalidate the browser cookie periodically even on a healthy stream.
    if (!expected || Date.now() - lastCheck >= 60000) void poll();
    connect();
  }

  function visibility() {
    clearInterval(interval);
    disconnect();
    if (closed || document.hidden) return;
    tick();
    interval = setInterval(tick, 2500);
  }
  visibility();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('focus', poll);
  return () => {
    closed = true;
    clearInterval(interval);
    disconnect();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('focus', poll);
  };
}
