import {SquatDetector, kneeAngle, legOccluded} from '../../../../../static/cloud/capture-core.mjs';
import {loadPose} from '../../../../../static/cloud/pose.mjs';

async function loadLocalModel() {
  const vision = await import('@mediapipe/tasks-vision');
  const path = import.meta.env?.DEV ? '/node_modules/@mediapipe/tasks-vision/wasm' : '/assets/react/vision';
  return loadPose(vision, path);
}

export function counterStatus(desktop) {
  if (!desktop) return 'Status unavailable';
  if (!desktop.paired) return 'Not paired';
  if (desktop.ready) return 'Live sync';
  if (!desktop.enabled) return desktop.online ? 'Online · Sync off' : 'Paired · Sync off';
  return desktop.online ? 'Standby' : 'Offline';
}

export async function cameraOptions(media) {
  const devices = await media?.enumerateDevices?.() ?? [];
  return devices.filter(d => d.kind === 'videoinput' && d.deviceId)
    .map(({deviceId, label}, i) => ({id:deviceId, name:label || `Camera ${i+1}`}));
}

function deviceError(error) {
  switch (error.name) {
    case 'NotAllowedError': return 'Allow camera access for this site, then retry.';
    case 'NotFoundError':
    case 'OverconstrainedError': return 'Camera unavailable. Select another device.';
    case 'NotReadableError': return 'Camera busy. Close other camera apps or choose another device.';
    case 'TimeoutError': return 'Camera timed out. Check browser permissions and retry.';
    default: return 'Could not start the camera. Check the device and retry.';
  }
}

// In close crops a well-tracked ankle may drift just below the frame.
// Allow standing and tracking the ascent, never establishing depth.
function edgeAngle(points, width, height, returning) {
  for (const [hip, knee, ankle] of [[23,25,27], [24,26,28]]) {
    const foot = points[ankle];
    if (!(foot?.visibility >= .85 && foot.y > 1 && foot.y <= 1.02)) continue;
    if (!(points[hip]?.y < points[knee]?.y)) continue;
    const clipped = {...points, [ankle]: {...foot, y:1}};
    const angle = kneeAngle(clipped, width, height);
    if (angle != null && (returning || angle >= 155)) return angle;
  }
  return null;
}

// Local only. No capture lease, report queue, feed publisher or account credentials.
export function createCameraTest(video, publish, {
  media = navigator.mediaDevices, load = loadLocalModel,
  schedule = requestAnimationFrame, cancel = cancelAnimationFrame,
} = {}) {
  const detector = new SquatDetector();
  let session = null;

  function stop(error = '') {
    const old = session;
    if (!old) return;
    session = null;
    clearTimeout(old.timer);
    if (old.frame != null) cancel(old.frame);
    old.stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    old.model?.close?.();
    publish({mode:'idle', reps:old.reps, error});
  }

  function frame(test, now) {
    if (test !== session) return;
    test.frame = schedule(time => frame(test, time));
    if (video.readyState < 2 || video.currentTime === test.time || now - test.last < 80) return;
    test.time = video.currentTime;
    test.last = now;
    try {
      const points = test.model.detectForVideo(video, now).landmarks[0];
      const {videoWidth, videoHeight} = video;
      let angle = kneeAngle(points, videoWidth, videoHeight);
      const occluded = angle == null && legOccluded(points);
      if (occluded) angle = edgeAngle(points, videoWidth, videoHeight, detector.phase === 'up');
      const counted = detector.update(angle, now, angle == null && occluded);
      if (counted) test.reps++;
      const hint = angle == null ? 'Show both shoulders and one full leg'
        : detector.phase === 'stand' ? 'Stand tall'
        : detector.phase === 'up' ? 'Stand back up' : 'Ready to squat';
      if (counted || test.hint !== hint) {
        test.hint = hint;
        publish({mode:'testing', reps:test.reps, hint});
      }
    } catch {
      stop('Tracking interrupted. Restart the test.');
    }
  }

  async function start(deviceId) {
    if (session) return;
    if (!media?.getUserMedia) {
      publish({mode:'idle', reps:0, error:'Use a supported browser on HTTPS or localhost.'});
      return;
    }
    const test = session = {reps:0, last:-Infinity, time:-1};
    detector.reset();
    publish({mode:'opening', reps:0, hint:'Waiting for camera…'});
    test.timer = setTimeout(() => {
      if (test === session) stop(deviceError({name:'TimeoutError'}));
    }, 15000);
    try {
      const stream = await media.getUserMedia({audio:false, video:{
        width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:24, max:30},
        ...(deviceId && {deviceId:{exact:deviceId}}),
      }});
      if (session !== test) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      test.stream = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (test === session) stop('Camera disconnected. Choose a camera to retry.');
      }, {once:true});
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      if (session === test) stop(deviceError(error));
      return;
    }
    if (session !== test) return;
    clearTimeout(test.timer);
    publish({mode:'loading', reps:0, hint:'Loading pose model…'});
    test.timer = setTimeout(() => {
      if (test === session) stop('Model download timed out. Check your connection and retry.');
    }, 45000);
    try {
      const model = await load();
      if (session !== test) { model.close?.(); return; }
      clearTimeout(test.timer);
      test.model = model;
      publish({mode:'testing', reps:0, hint:'Step into frame'});
      test.frame = schedule(now => frame(test, now));
    } catch {
      if (session === test) stop('Could not load the pose model. Check your connection and retry.');
    }
  }
  return {start, stop};
}
