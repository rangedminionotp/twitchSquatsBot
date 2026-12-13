import {monitorCopy as copy} from './resourceProvider/monitor.js';
import {cameraFeedUrl} from './feed-peer.js';
import {publishCamera} from './feed-publisher.js';

export function mountCameraMonitor({video, canvas, start, select, refresh, trackingStatus,
  calibration, metrics, onStop, onTrackingPreview}) {
  const studio = document.createElement('div');
  studio.className = 'camera-studio';
  studio.innerHTML = `
    <header class="studio-header"><span><img src="/static/control/mascot.png" alt="">${copy.header}</span><small>${copy.headerBadge}</small></header>
    <main class="studio-main">
      <div class="studio-row studio-heading"><h1>${copy.title}</h1><button type="button" id="settingsButton">${copy.settingsButton}</button></div>
      <div id="previewSlot"></div>
      <div class="studio-row studio-toolbar">
        <button type="button" id="deviceButton">${copy.devicePlaceholder}</button>
        <div class="studio-row"><small id="resolution">${copy.resolutionPlaceholder}</small><button type="button" id="stopCamera" hidden>${copy.stopButton}</button></div>
      </div>
      <div id="trackingSlot"></div>
      <p id="cameraWarning" class="studio-warning" role="status"></p>
      <div class="studio-row studio-output"><div><strong>${copy.outputTitle}</strong><small id="outputStatus">${copy.outputPlaceholder}</small></div>
        <button type="button" id="shareButton" class="studio-primary">${copy.outputSetupButton}</button></div>
    </main>
    <dialog id="cameraSettings" aria-labelledby="settingsTitle">
      <div class="studio-row"><h2 id="settingsTitle">${copy.settingsTitle}</h2><form method="dialog"><button aria-label="${copy.closeSettingsLabel}">${copy.closeGlyph}</button></form></div>
      <label for="cameraSelect">${copy.deviceFieldLabel}</label><div id="deviceControls" class="studio-row"></div>
      <hr><strong>${copy.previewGroupLabel}</strong>
      <label><input type="checkbox" id="mirrorPreview" checked> ${copy.mirrorFieldLabel}</label>
      <label><input type="checkbox" id="framingGuide" checked> ${copy.guideFieldLabel}</label>
      <label><input type="checkbox" id="previewSkeleton"> ${copy.skeletonFieldLabel}</label>
      <hr><strong>${copy.outputTitle}</strong>
      <label><input type="checkbox" id="feedSkeleton"> ${copy.outputSkeletonFieldLabel}</label>
      <details><summary>${copy.advancedTitle}</summary><div id="advancedControls"></div></details>
    </dialog>
    <dialog id="streamlabsSetup" aria-labelledby="setupTitle">
      <div class="studio-row"><h2 id="setupTitle">${copy.outputDialogTitle}</h2><form method="dialog"><button aria-label="${copy.closeSetupLabel}">${copy.closeGlyph}</button></form></div>
      <h3>${copy.urlSectionTitle}</h3><p>${copy.urlInstructions}</p>
      <label for="studioFeedUrl">${copy.urlFieldLabel}</label><input id="studioFeedUrl" type="url" readonly>
      <button type="button" id="copyCameraFeed" class="studio-primary">${copy.copyUrlButton}</button>
      <p id="feedStatus" role="status"></p>
      <details><summary>${copy.windowCaptureTitle}</summary>
        <p>${copy.windowCaptureHelpStart} <strong>${copy.windowCaptureName}</strong> ${copy.windowCaptureHelpEnd}</p>
        <button type="button" id="openClean" disabled>${copy.openWindowButton}</button>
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
  empty.innerHTML = `<img src="/static/control/squat-cat-original.svg" alt=""><div><h2>${copy.outputPlaceholder}</h2><p>${copy.emptyDescription}</p></div>`;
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
    find('deviceButton').textContent = select.selectedOptions[0]?.textContent || copy.devicePlaceholder;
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
      throw new Error(copy.localOriginError);
    }
    return cameraFeedUrl();
  };
  find('openClean').onclick = () => {
    try {
      cleanWindow = window.open('/camera-feed?window=1', 'squat-camera-feed', 'popup,width=960,height=540');
      if (!cleanWindow) {
        feedStatus.textContent = copy.popupBlockedStatus;
      }
    } catch (error) { feedStatus.textContent = error.message; }
  };
  find('copyCameraFeed').onclick = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl());
      feedStatus.textContent = copy.copySuccess;
    } catch (error) {
      const input = find('studioFeedUrl');
      if (input.value) { input.focus(); input.select(); feedStatus.textContent = copy.copyFallback; }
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
      find('resolution').textContent = stream && video.videoWidth ? `${video.videoWidth} × ${video.videoHeight}` : copy.resolutionPlaceholder;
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
