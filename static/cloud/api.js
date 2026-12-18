export async function request(path, payload, csrf, {credentials='same-origin', signal, redirect='follow', timeout=6000} = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, timeout);
  try {
    const response = await fetch(path, {credentials, redirect, cache:'no-store', signal:controller.signal, ...(payload != null && {
      method:'POST', headers:{'Content-Type':'application/json',...(csrf && {'X-CSRF-Token':csrf})},
      body:JSON.stringify(payload),
    })});
    if (!response.ok && credentials === 'omit') {
      throw Object.assign(new Error('Unavailable'), {status:response.status});
    }
    const data = await response.json().catch(error => {
      if (response.ok && (controller.signal.aborted || error instanceof TypeError || error.name === 'AbortError')) throw error;
      throw Object.assign(new Error('Invalid response'), {status:response.status});
    });
    if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), {status:response.status, code:data.code});
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export function isTransientFailure(error) {
  if (['disabled', 'authorize', 'reconnect', 'ineligible', 'limited'].includes(error.code)) return false;
  return [408, 500, 502, 503, 504].includes(error.status) ||
    (!error.status && (error instanceof TypeError || ['AbortError', 'TimeoutError'].includes(error.name)));
}

function waitForRetry(ms, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal?.addEventListener('abort', cancel, {once:true});
  });
}

// Only settings reads opt in. Never replay a save whose response may have been lost.
export async function readSettings(path, {signal, onRetry} = {}) {
  const delays = [600, 1800];
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await request(path, null, null, {signal, timeout:attempt ? 10000 : 6000});
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt >= delays.length || !isTransientFailure(error)) throw error;
      onRetry?.();
      await waitForRetry(delays[attempt], signal);
    }
  }
}

export function publicRanking(endpoint, filters, signal) {
  return request(endpoint + '?' + new URLSearchParams(filters), undefined, undefined, {credentials:'omit', signal});
}
