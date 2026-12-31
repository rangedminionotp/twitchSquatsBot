import {ViewerSquatDetector} from '../../../static/cloud/viewer-core.mjs';
import {kneeAngle} from '../../../static/cloud/capture-core.mjs';
import {loadPose} from '../../../static/cloud/pose.mjs';
import {createProgressQueue} from '../../../static/cloud/viewer-progress.mjs';
import {drawPose} from './data.js';
import {viewerLinks} from '../navigation.js';

export function createViewer(video, canvas, publish) {
  const entry = new URLSearchParams(globalThis.location?.search || '');
  const progress = createProgressQueue();
  const detector = new ViewerSquatDetector();
  let state = {mode:'idle', busy:false, devices:[], status:'Loading community challenge…'};
  let inviteId, csrf, stream, model, frameId, sending = false, disposed = false;
  let lastVideoTime = -1, lastInference = 0, started = 0, elapsedBase = 0;
  let cameraGeneration = 0;
  const lifetime = new AbortController();

  function update(values) {
    state = {...state, ...values};
    if (!disposed) publish(state);
  }
  function accept(data) { update({run:data.run, community:data.community, optimistic:progress.count}); }
  async function request(path, body) {
    const response = await fetch(path, {cache:'no-store', signal:AbortSignal.any([lifetime.signal, AbortSignal.timeout(7000)]), ...(body !== undefined && {
      method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-Token':csrf || ''}, body:JSON.stringify(body),
    })});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(Error(data.error || 'Request failed'), {status:response.status, code:data.code});
    return data;
  }
  async function action(task) {
    if (state.busy || disposed) return;
    update({busy:true, error:false});
    try { await task(); }
    catch (error) { update({status:error.message, error:true}); }
    finally { update({busy:false}); }
  }
  async function listDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(device => device.kind === 'videoinput');
      let permission;
      try { permission = await navigator.permissions?.query({name:'camera'}); } catch { /* Not all browsers implement this query. */ }
      if (!disposed) update({devices:cameras, cameraUnavailable:permission?.state==='denied'
        ? 'Camera access is blocked. Allow access in your browser settings and reload.'
        : cameras.length ? '' : 'No camera detected. Connect a camera or check browser permissions.'});
    } catch { /* Device labels are optional. */ }
  }
  function stopCamera() {
    cameraGeneration++;
    const old = stream;
    stream = null;
    old?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    drawPose(canvas, video, null);
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    detector.reset();
    update({mode:'idle', result:detector.snapshot(), angle:null, status:'Camera off.'});
  }
  async function openCamera(deviceId) {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Error('Camera requires HTTPS or localhost.');
    update({mode:'opening', status:'Waiting for camera permission…'});
    const generation = ++cameraGeneration;
    let timer, timedOut = false;
    try {
      const opening = navigator.mediaDevices.getUserMedia({audio:false, video:{width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:24,max:30}, ...(deviceId && {deviceId:{exact:deviceId}})}}).then(value => {
        if (timedOut || disposed || generation !== cameraGeneration) value.getTracks().forEach(track => track.stop());
        return value;
      });
      const acquired = await Promise.race([opening, new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; reject(Error('Camera permission timed out')); }, 15000); })]);
      if (disposed || generation !== cameraGeneration) return;
      stream = acquired;
      video.srcObject = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (stream === acquired) stopCamera(); });
      await video.play();
      if (generation !== cameraGeneration) return;
      lastVideoTime = -1;
      update({mode:'camera', status:'Camera ready. Select Calibrate & play when your full body is visible.'});
      void listDevices();
    } catch (error) {
      if (generation === cameraGeneration) { stopCamera(); throw error; }
    } finally { clearTimeout(timer); }
  }
  async function calibrate() {
    const generation = cameraGeneration;
    if (!stream || sending || state.pending || state.mode === 'calibration-submit') return;
    update({mode:'camera'});
    const data = await request('/api/viewer/start', {});
    if (disposed || generation !== cameraGeneration) return;
    accept(data);
    update({status:'Loading the on-device pose model…'});
    if (!model) {
      const loaded = await loadPose();
      if (disposed) { loaded.close?.(); return; }
      model = loaded;
    }
    if (!stream || generation !== cameraGeneration) return;
    detector.beginCalibration(performance.now());
    update({mode:'calibrating', result:detector.snapshot(), status:'Stand tall and hold still.'});
  }
  async function submitCalibration(result) {
    const generation = cameraGeneration;
    update({mode:'calibration-submit'});
    try {
      const data = await request('/api/viewer/calibrate', {run_id:state.run.id, standing_angle:result.standing_angle, squat_angle:result.squat_angle, duration_ms:result.duration_ms});
      if (!stream || generation !== cameraGeneration) return;
      accept(data);
      elapsedBase = data.run.elapsed_ms;
      started = performance.now();
      update(document.hidden ? {mode:'paused', status:'Counting paused while this tab is hidden. Recalibrate to continue.'}
        : {mode:'tracking', status:'Calibration accepted. Complete a full squat to contribute.'});
    } catch (error) {
      if (stream && generation === cameraGeneration) update({mode:'paused', status:error.message, error:true});
    }
  }
  async function send(retry = false) {
    const generation = cameraGeneration;
    sending = true;
    update({sending:true});
    try {
      await progress.drain(payload => request('/api/viewer/progress', payload), accept);
      update({pending:false});
      if (retry && !stream) update({error:false,status:'Saved reps confirmed. Start the camera to continue.'});
      if (disposed || generation !== cameraGeneration || !stream || (state.mode === 'paused' && !retry)) return;
      const run = state.run;
      update({error:false, ...(run.status === 'completed'
        ? {mode:'complete', status:`Run complete — ${run.accepted} squats added.`}
        : retry ? {mode:'camera', status:'Saved rep accepted. Recalibrate to continue.'}
          : {status:`Accepted: ${run.accepted} / ${run.target}. Keep going.`})});
    } catch (error) {
      if (progress.count == null) {
        stopCamera();
        update({pending:false, optimistic:null, error:true, status:error.message+' Reload to check your confirmed progress.'});
        return;
      }
      update({pending:true, mode:stream ? 'paused' : 'idle', status:`Rep saved for retry: ${error.message}`, error:true});
    } finally { sending = false; update({sending:false}); }
  }
  function frame(now) {
    frameId = requestAnimationFrame(frame);
    if (!model || !stream || !['calibrating','tracking'].includes(state.mode) || document.hidden || video.readyState < 2 || now - lastInference < 80 || video.currentTime === lastVideoTime) return;
    lastInference = now;
    lastVideoTime = video.currentTime;
    try {
      const points = model.detectForVideo(video, now).landmarks[0];
      drawPose(canvas, video, points);
      const angle = kneeAngle(points, video.videoWidth, video.videoHeight);
      const result = detector.update(angle, now);
      update({angle, result});
      if (result.calibrated && state.mode === 'calibrating') void submitCalibration(result);
      else if (result.rep && state.mode === 'tracking' && !state.pending && progress.enqueue(state.run, elapsedBase, started, now, inviteId)) {
        update({optimistic:progress.count,storageWarning:progress.warning});
        if (!sending) void send();
      }
    } catch (error) { update({mode:'paused', status:`Local pose tracking paused: ${error.message}`, error:true}); }
  }
  function reloadAccount() {
    // Signing in on a different tab must not submit pending reps here.
    history.replaceState({...history.state, loginReturn:true}, '');
    location.reload();
  }
  async function verifyAccount() {
    if (disposed || document.hidden || !state.community) return;
    const before = csrf;
    try {
      const data = await request('/api/viewer');
      if (!disposed && before !== data.csrf) reloadAccount();
    } catch (error) {
      if (!disposed && before && (error.status===401 || error.status===403)) reloadAccount();
    }
  }
  function visibility() {
    if (document.hidden && state.mode === 'tracking') update({mode:'paused', status:'Counting paused while this tab is hidden. Recalibrate to continue.', error:true});
  }
  async function init() {
    try {
      const data = await request('/api/viewer');
      if (disposed) return;
      const requested = entry.get('channel');
      if (requested && requested.toLowerCase() !== data.community.channel?.toLowerCase()) {
        update({mismatch:true, status:'Channel unavailable.'});
        return;
      }
      csrf = data.csrf;
      progress.restore(data.progress_scope, data.community.run);
      update({error:false,guest:false,role:data.role,owner:data.owner,hasCatalog:data.has_catalog,playCsrf:data.play ? csrf : null, optimistic:progress.count, storageWarning:progress.warning,
         user:data.user, canDelete:data.can_delete===true, navigation:data.community.navigation, community:data.community, run:data.community.run, status:'Start the camera, then calibrate to contribute.'});
      if (progress.count != null) {
        if (entry.has('login') || globalThis.history?.state?.loginReturn || globalThis.location?.hash === '#discover' || globalThis.location?.hash === '#support') {
          update({pending:true, status:'Saved reps waiting. Choose Retry to submit them.'});
        } else await send(true);
      }
      void listDevices();
    } catch (error) {
      if (error.status !== 401) { update({status:error.message, error:true}); return; }
      update({guest:true, user:null, run:null, playCsrf:null, optimistic:null, status:'Sign in with Twitch to contribute.'});
      try {
        const community = await request('/api/community');
        if (entry.has('channel') && entry.get('channel').toLowerCase() !== community.channel?.toLowerCase()) {
          update({mismatch:true, status:'Channel unavailable.'});
          return;
        }
        update({community, hasCatalog:community.has_catalog, navigation:community.navigation});
      } catch { update({error:true, status:'Community unavailable. Try again in a moment.'}); }
    }
  }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('focus', verifyAccount);
  navigator.mediaDevices?.addEventListener?.('devicechange',listDevices);
  window.addEventListener('pagehide', stopCamera);
  frameId = requestAnimationFrame(frame);
  void init();
  return {
    challenge:id => { inviteId = id; },
    reload:() => !sending && !state.pending && action(init),
    open:device => action(() => openCamera(device)), stop:stopCamera,
    calibrate:() => action(calibrate), retry:() => action(() => state.pending && !sending && send(true)),
    logout:() => action(async () => { await request('/api/logout', {}); progress.clear(); stopCamera(); location.assign(viewerLinks.viewer); }),
    delete:() => action(async () => { await request('/api/viewer/delete', {confirm:'DELETE'}); progress.clear(); stopCamera(); location.assign(viewerLinks.viewer); }),
    dispose() {
      disposed = true;
      lifetime.abort();
      cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', verifyAccount);
      navigator.mediaDevices?.removeEventListener?.('devicechange',listDevices);
      window.removeEventListener('pagehide', stopCamera);
      stopCamera();
      model?.close?.();
    },
  };
}
