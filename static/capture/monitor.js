import {cameraFeedUrl, exchange, localDescription} from './feed-peer.js';

export function mountCameraMonitor({video, canvas, start, select, refresh, trackingStatus,
  calibration, metrics, onStop, onTrackingPreview}) {
  const studio = document.createElement('div');
  studio.className = 'camera-studio';
  studio.innerHTML = `
    <header class="studio-header"><span><img src="/static/control/mascot.png" alt="">Squat Capture</span><small>Private monitor</small></header>
    <main class="studio-main">
      <div class="studio-row studio-heading"><h1>Camera monitor</h1><button type="button" id="settingsButton">Settings</button></div>
      <div id="previewSlot"></div>
      <div class="studio-row studio-toolbar">
        <button type="button" id="deviceButton">Default camera</button>
        <div class="studio-row"><small id="resolution">No video yet</small><button type="button" id="stopCamera" hidden>Stop camera</button></div>
      </div>
      <div id="trackingSlot"></div>
      <p id="cameraWarning" class="studio-warning" role="status"></p>
      <div class="studio-row studio-output"><div><strong>Stream output</strong><small id="outputStatus">Camera off</small></div>
        <button type="button" id="shareButton" class="studio-primary">Streamlabs setup ↗</button></div>
    </main>
    <dialog id="cameraSettings" aria-labelledby="settingsTitle">
      <div class="studio-row"><h2 id="settingsTitle">Camera settings</h2><form method="dialog"><button aria-label="Close settings">×</button></form></div>
      <label for="cameraSelect">Video input</label><div id="deviceControls" class="studio-row"></div>
      <hr><strong>Private preview</strong>
      <label><input type="checkbox" id="mirrorPreview" checked> Mirror preview</label>
      <label><input type="checkbox" id="framingGuide" checked> Show framing guide</label>
      <label><input type="checkbox" id="previewSkeleton"> Show skeleton</label>
      <hr><strong>Stream output</strong>
      <label><input type="checkbox" id="feedSkeleton"> Include skeleton in output</label>
      <details><summary>Advanced tracking settings</summary><div id="advancedControls"></div></details>
    </dialog>
    <dialog id="streamlabsSetup" aria-labelledby="setupTitle">
      <div class="studio-row"><h2 id="setupTitle">Streamlabs setup</h2><form method="dialog"><button aria-label="Close setup">×</button></form></div>
      <h3>Camera URL</h3><p>Add a Browser Source at 1280 × 720 and paste this URL.</p>
      <label for="studioFeedUrl">Camera feed URL</label><input id="studioFeedUrl" type="url" readonly>
      <button type="button" id="copyCameraFeed" class="studio-primary">Copy Camera URL</button>
      <p id="feedStatus" role="status"></p>
      <details><summary>Use Window Capture</summary>
        <p>Open the clean window and select <strong>Squat Capture Feed</strong> in Streamlabs. Keep the monitor open.</p>
        <button type="button" id="openClean" disabled>Open clean window ↗</button>
      </details>
    </dialog>`;
  const find = id => studio.querySelector(`#${id}`);
  const stage = video.closest('.stage');
  find('previewSlot').append(stage);
  find('deviceControls').append(select, refresh);
  find('trackingSlot').append(trackingStatus, calibration);
  find('advancedControls').append(metrics);
  const empty = document.createElement('div');
  empty.className = 'studio-empty';
  empty.innerHTML = '<img src="/static/control/squat-cat-original.svg" alt=""><div><h2>Camera off</h2><p>Start the preview to check your squat framing.</p></div>';
  empty.lastElementChild.append(start);
  const guide = document.createElement('div');
  guide.className = 'studio-guide';
  guide.setAttribute('aria-hidden', 'true');
  stage.append(guide, empty);
  document.body.prepend(studio);
  find('settingsButton').onclick = find('deviceButton').onclick = () => find('cameraSettings').showModal();
  find('shareButton').onclick = () => {
    find('streamlabsSetup').showModal();
    try { find('studioFeedUrl').value = feedUrl(); }
    catch (error) { feedStatus.textContent = error.message; }
  };
  find('studioFeedUrl').onfocus = event => event.target.select();
  find('stopCamera').onclick = onStop;
  const updateDevice = () => {
    find('deviceButton').textContent = select.selectedOptions[0]?.textContent || 'Default camera';
  };
  new MutationObserver(updateDevice).observe(select, {childList:true, subtree:true});
  select.addEventListener('change', updateDevice);
  updateDevice();
  video.addEventListener('resize', () => {
    if (video.videoWidth) find('resolution').textContent = `${video.videoWidth} × ${video.videoHeight}`;
  });
  const feedStatus = find('feedStatus');
  const skeleton = find('feedSkeleton');
  const preview = find('previewSkeleton');
  let cleanWindow;
  let currentStream;
  let currentOutput;
  function updateCleanWindow() {
    if (!cleanWindow || cleanWindow.closed || !cleanWindow.squatCaptureOutput) return;
    cleanWindow.squatCaptureOutput(currentStream ? currentOutput() : null);
  }
  document.body.dataset.mirrorPreview = 'true';
  find('mirrorPreview').onchange = ({target}) => { document.body.dataset.mirrorPreview = String(target.checked); };
  find('framingGuide').onchange = ({target}) => { guide.hidden = !target.checked; };
  preview.onchange = () => {
    document.body.dataset.previewSkeleton = String(preview.checked);
    onTrackingPreview(preview.checked || skeleton.checked);
  };
  skeleton.onchange = () => {
    onTrackingPreview(preview.checked || skeleton.checked);
    updateCleanWindow();
  };
  const feedUrl = () => {
    if (!['127.0.0.1', 'localhost'].includes(location.hostname)) {
      throw new Error('Open Camera Monitor at 127.0.0.1 or localhost to enable the camera feed.');
    }
    return cameraFeedUrl();
  };
  find('openClean').onclick = () => {
    try {
      cleanWindow = window.open('/camera-feed?window=1', 'squat-camera-feed', 'popup,width=960,height=540');
      if (!cleanWindow) {
        feedStatus.textContent = 'Allow pop-ups to open the clean window.';
      }
    } catch (error) { feedStatus.textContent = error.message; }
  };
  find('copyCameraFeed').onclick = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl());
      feedStatus.textContent = 'Camera URL copied.';
    } catch (error) {
      const input = find('studioFeedUrl');
      if (input.value) { input.focus(); input.select(); feedStatus.textContent = 'Copy the selected Camera URL.'; }
      else feedStatus.textContent = error.message;
    }
  };

  let stopPublishing = () => {};
  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.source === cleanWindow && event.data === 'squat-camera-window-ready') {
      updateCleanWindow();
    }
  });
  window.addEventListener('pagehide', () => {
    stopPublishing();
    currentStream = null;
    updateCleanWindow();
  });
  return {
    warning:find('cameraWarning'),
    syncInfo:find('outputStatus'),
    setStream(stream) {
      stopPublishing();
      currentStream = stream;
      stage.classList.toggle('studio-active', Boolean(stream));
      empty.hidden = Boolean(stream);
      find('stopCamera').hidden = !stream;
      find('openClean').disabled = !stream;
      find('resolution').textContent = stream && video.videoWidth ? `${video.videoWidth} × ${video.videoHeight}` : 'No video yet';
      if (stream) {
        const source = cameraOutput({stream, video, canvas, skeleton});
        currentOutput = source.track;
        let stopPeer = () => {};
        if (typeof RTCPeerConnection === 'function') {
          try { stopPeer = publishCamera(new URL(feedUrl()).hash.slice(1), currentOutput); }
          catch (error) { feedStatus.textContent = error.message; }
        }
        stopPublishing = () => { stopPeer(); source.stop(); };
      }
      updateCleanWindow();
    },
  };
}

function cameraOutput({stream, video, canvas, skeleton}) {
  const composite = document.createElement('canvas');
  const context = composite.getContext('2d');
  let paint, outputTrack;
  const cameraTrack = stream.getVideoTracks()[0];

  function output() {
    if (!skeleton.checked || typeof composite.captureStream !== 'function') {
      clearInterval(paint);
      paint = null;
      return cameraTrack;
    }
    if (!outputTrack) {
      composite.width = video.videoWidth || 1280;
      composite.height = video.videoHeight || 720;
      outputTrack = composite.captureStream(30).getVideoTracks()[0];
    }
    if (!paint) {
      const draw = () => {
        if (!video.videoWidth || cameraTrack.readyState === 'ended') return;
        if (composite.width !== video.videoWidth) composite.width = video.videoWidth;
        if (composite.height !== video.videoHeight) composite.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        if (canvas.width === composite.width && canvas.height === composite.height) context.drawImage(canvas, 0, 0);
      };
      draw();
      paint = setInterval(draw, 1000 / 30);
    }
    return outputTrack;
  }
  return {track:output, stop() { clearInterval(paint); outputTrack?.stop(); }};
}

function publishCamera(token, output) {
  const peers = new Map();
  const answered = new Set();
  let timer, closed = false;

  async function poll() {
    try {
      const rows = await exchange(token);
      if (closed) return;
      const activeIds = new Set(rows.map(row => row.id));
      for (const id of answered) if (!activeIds.has(id)) answered.delete(id);
      for (const [id, {peer, sender}] of peers) {
        if (['closed', 'failed', 'disconnected'].includes(peer.iceConnectionState) ||
            (!activeIds.has(id) && !['connected', 'completed'].includes(peer.iceConnectionState))) {
          peer.close();
          peers.delete(id);
        } else {
          const track = output();
          if (sender.track !== track) await sender.replaceTrack(track);
        }
      }
      for (const {id, offer, answer} of rows) {
        if (closed) return;
        if (!offer || answer || answered.has(id) || peers.has(id)) continue;
        const peer = new RTCPeerConnection({iceServers:[]});
        const sender = peer.addTrack(output());
        peers.set(id, {peer, sender});
        try {
          await peer.setRemoteDescription(offer);
          const description = await localDescription(peer, await peer.createAnswer());
          if (!closed) {
            await exchange(token, {id, ...description});
            answered.add(id);
          }
        } catch {
          peer.close();
          peers.delete(id);
        }
      }
    } catch { /* Retry signaling after a local server restart. */ }
    finally { if (!closed) timer = setTimeout(poll, 600); }
  }
  void poll();
  return () => {
    closed = true;
    clearTimeout(timer);
    for (const {peer} of peers.values()) peer.close();
  };
}
