export function cameraFeedUrl() {
  const storageKey = 'squat-capture:camera-feed-key';
  let token = localStorage.getItem(storageKey);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(storageKey, token);
  }
  return new URL(`/camera-feed#${token}`, location.origin).href;
}

async function signaling(token, message, query) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch('/api/camera-feed' + query, {
      method: message ? 'POST' : 'GET',
      cache: 'no-store',
      headers: {'X-Camera-Feed-Key':token, ...(message && {'Content-Type':'application/json'})},
      signal:controller.signal,
      body: message ? JSON.stringify(message) : undefined,
    });
    if (!response.ok) throw new Error('Camera feed signaling unavailable');
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function exchange(token, message, id) {
  return (await signaling(token, message, id ? '?id=' + encodeURIComponent(id) : '')).sessions;
}

export async function cameraPublishing(token) {
  // Servers predating the presence check return sessions. Keep those sources working.
  return (await signaling(token, null, '?presence=1')).publishing !== false;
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

export async function receiveCameraFeed(token, onTrack, signal) {
  const peer = new RTCPeerConnection({iceServers:[]});
  const close = () => peer.close();
  signal?.addEventListener('abort', close, {once:true});
  const wait = () => new Promise(resolve => setTimeout(resolve, 500));
  const terminal = () => signal?.aborted || ['failed', 'closed', 'disconnected'].includes(peer.iceConnectionState);
  try {
    if (terminal()) return;
    peer.addTransceiver('video', {direction:'recvonly'});
    peer.ontrack = ({track}) => onTrack(track);
    const id = crypto.randomUUID();
    const deadline = Date.now() + 10000;
    const offer = await localDescription(peer, await peer.createOffer());
    if (terminal()) return;
    let sessions = await exchange(token, {id, ...offer});
    while (Date.now() < deadline && !terminal()) {
      const answer = sessions.find(row => row.id === id)?.answer;
      if (answer) {
        await peer.setRemoteDescription(answer);
        break;
      }
      await wait();
      if (!terminal()) sessions = await exchange(token, null, id);
    }
    while (!terminal() && (Date.now() < deadline || ['connected', 'completed'].includes(peer.iceConnectionState))) {
      await wait();
    }
  } finally {
    signal?.removeEventListener('abort', close);
    close();
    onTrack(null);
  }
}
