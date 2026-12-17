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
    const data = await response.json().catch(() => {
      throw Object.assign(new Error('Invalid response'), {status:response.status});
    });
    if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'), {status:response.status, code:data.code});
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export function publicRanking(endpoint, filters, signal) {
  return request(endpoint + '?' + new URLSearchParams(filters), undefined, undefined, {credentials:'omit', signal});
}
