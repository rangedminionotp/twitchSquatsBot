import {ViewerSquatDetector} from '../../../static/cloud/viewer-core.mjs';
import {kneeAngle} from '../../../static/cloud/capture-core.mjs';
import {loadPose} from '../../../static/cloud/pose.mjs';
import {drawPose, progressPayload} from './data.js';
import {viewerLinks} from '../shared/navigation/navigation.js';

export function createViewer(video, canvas, publish) {
  const detector = new ViewerSquatDetector();
  let state = {mode:'idle', busy:false, devices:[], status:'Loading community challenge…'};
  let csrf, stream, model, frameId, pending, sending = false, disposed = false;
  let lastVideoTime = -1, lastInference = 0, started = 0, elapsedBase = 0;
  let cameraGeneration = 0;
  const lifetime = new AbortController();

  function update(values) {
    state = {...state, ...values};
    if (!disposed) publish(state);
  }
  function accept(data) { update({run:data.run, community:data.community, optimistic:null}); }
  async function request(path, body) {
    const response = await fetch(path, {cache:'no-store', signal:AbortSignal.any([lifetime.signal, AbortSignal.timeout(7000)]), ...(body !== undefined && {
      method:'POST', headers:{'Content-Type':'application/json', 'X-CSRF-Token':csrf || ''}, body:JSON.stringify(body),
    })});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(Error(data.error || 'Request failed'), {status:response.status});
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
      update({devices:devices.filter(device => device.kind === 'videoinput')});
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
    update({mode:'idle', result:detector.snapshot(), angle:null, status:'Camera off. Server totals are unchanged.'});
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
    accept(await request('/api/viewer/start', {}));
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
      accept(data);
      if (!stream || generation !== cameraGeneration) return;
      elapsedBase = data.run.elapsed_ms;
      started = performance.now();
      update(document.hidden ? {mode:'paused', status:'Counting paused while this tab is hidden. Recalibrate to continue.'}
        : {mode:'tracking', status:'Calibration accepted. Complete a full squat to contribute.'});
    } catch (error) {
      if (stream && generation === cameraGeneration) update({mode:'paused', status:error.message, error:true});
    }
  }
  async function send(payload, retry = false) {
    sending = true;
    update({sending:true});
    try {
      const data = await request('/api/viewer/progress', payload);
      pending = null;
      accept(data);
      update({pending:false, error:false, ...(data.run.status === 'completed'
        ? {mode:stream ? 'complete' : 'idle', status:`Run complete — ${data.run.accepted} squats added.`}
        : retry ? {mode:stream ? 'camera' : 'idle', status:'Saved rep accepted. Recalibrate to continue.'}
          : {status:`Accepted: ${data.run.accepted} / ${data.run.target}. Keep going.`})});
    } catch (error) {
      pending = payload;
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
      else if (result.rep && state.mode === 'tracking' && state.run && !pending && !sending) {
        const payload = progressPayload(state.run, elapsedBase, started, now);
        update({optimistic:payload.count});
        void send(payload);
      }
    } catch (error) { update({mode:'paused', status:`Local pose tracking paused: ${error.message}`, error:true}); }
  }
  function visibility() {
    if (document.hidden && state.mode === 'tracking') update({mode:'paused', status:'Counting paused while this tab is hidden. Recalibrate to continue.', error:true});
  }
  async function init() {
    try {
      const data = await request('/api/viewer');
      csrf = data.csrf;
      update({user:data.user, community:data.community, run:data.community.run, status:'Start the camera, then calibrate to contribute.'});
      void listDevices();
    } catch (error) {
      if (error.status !== 401) { update({status:error.message, error:true}); return; }
      update({guest:true, status:'Sign in with Twitch to contribute.'});
      try { update({community:await request('/api/community')}); } catch { /* Guest count may be unavailable. */ }
    }
  }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', stopCamera);
  frameId = requestAnimationFrame(frame);
  void init();
  return {
    open:device => action(() => openCamera(device)), stop:stopCamera,
    calibrate:() => action(calibrate), retry:() => action(() => pending && send(pending, true)),
    logout:() => action(async () => { await request('/api/logout', {}); stopCamera(); location.assign(viewerLinks.viewer); }),
    delete:() => action(async () => { await request('/api/viewer/delete', {confirm:'DELETE'}); stopCamera(); location.assign(viewerLinks.viewer); }),
    dispose() {
      disposed = true;
      lifetime.abort();
      cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', stopCamera);
      stopCamera();
      model?.close?.();
    },
  };
}
