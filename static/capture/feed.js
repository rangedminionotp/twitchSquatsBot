import {receiveCameraFeed} from './feed-peer.js';

const token = location.hash.slice(1);
const video = document.querySelector('video');

function showTrack(track) {
  video.srcObject = track ? new MediaStream([track]) : null;
  if (track) video.play().catch(() => {});
}

if (video.hasAttribute('data-window-output') && new URLSearchParams(location.search).get('window') === '1' && window.opener) {
  window.squatCaptureOutput = showTrack;
  window.opener.postMessage('squat-camera-window-ready', location.origin);
} else if (token && typeof RTCPeerConnection === 'function') {
  async function retry() {
    try { await receiveCameraFeed(token, showTrack); } catch { /* Wait for the local camera monitor. */ }
    setTimeout(retry, 1000);
  }
  void retry();
}
