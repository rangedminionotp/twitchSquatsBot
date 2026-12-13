import {exchange, localDescription} from './feed-peer.js';

const token = location.hash.slice(1);
const video = document.querySelector('video');

function showTrack(track) {
  video.srcObject = track ? new MediaStream([track]) : null;
  if (track) video.play().catch(() => {});
}

async function connect() {
  const peer = new RTCPeerConnection({iceServers:[]});
  peer.addTransceiver('video', {direction:'recvonly'});
  peer.ontrack = ({track}) => showTrack(track);
  const id = crypto.randomUUID();
  const deadline = Date.now() + 10000;
  const terminal = () => ['failed', 'closed', 'disconnected'].includes(peer.iceConnectionState);
  try {
    const offer = await localDescription(peer, await peer.createOffer());
    let sessions = await exchange(token, {id, ...offer});
    while (Date.now() < deadline && !terminal()) {
      const answer = sessions.find(row => row.id === id)?.answer;
      if (answer) {
        await peer.setRemoteDescription(answer);
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
      sessions = await exchange(token, null, id);
    }
    while (!terminal() && (Date.now() < deadline || ['connected', 'completed'].includes(peer.iceConnectionState))) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  } finally {
    video.srcObject = null;
    peer.close();
  }
}

if (video.hasAttribute('data-window-output') && new URLSearchParams(location.search).get('window') === '1' && window.opener) {
  window.squatCaptureOutput = showTrack;
  window.opener.postMessage('squat-camera-window-ready', location.origin);
} else if (token && typeof RTCPeerConnection === 'function') {
  async function retry() {
    try { await connect(); } catch { /* Wait for the local camera monitor. */ }
    setTimeout(retry, 1000);
  }
  void retry();
}
