export function cameraFeedUrl() {
  const storageKey = 'squat-capture:camera-feed-key';
  let token = localStorage.getItem(storageKey);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(storageKey, token);
  }
  return new URL(`/camera-feed#${token}`, location.origin).href;
}

export async function exchange(token, message, id) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(id ? '/api/camera-feed?id=' + encodeURIComponent(id) : '/api/camera-feed', {
      method: message ? 'POST' : 'GET',
      cache: 'no-store',
      headers: {'X-Camera-Feed-Key':token, ...(message && {'Content-Type':'application/json'})},
      signal:controller.signal,
      body: message ? JSON.stringify(message) : undefined,
    });
    if (!response.ok) throw new Error('Camera feed signaling unavailable');
    return (await response.json()).sessions;
  } finally {
    clearTimeout(timeout);
  }
}

export async function localDescription(peer, description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const timeout = setTimeout(done, 1500);
      function done() {
        clearTimeout(timeout);
        peer.removeEventListener('icegatheringstatechange', check);
        resolve();
      }
      function check() {
        if (peer.iceGatheringState === 'complete') done();
      }
      peer.addEventListener('icegatheringstatechange', check);
    });
  }
  return peer.localDescription.toJSON();
}
