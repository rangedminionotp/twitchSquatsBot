import {cameraPresentation} from '../../../../static/control/js/state.js';
export {sessionSupportData, supporterArt, supporterAvatarsUrl, supporterSummary} from '../../../../static/control/js/state.js';

export function consoleData({queue, camera, settings, stats}) {
  const [current, ...upcoming] = queue?.items || [];
  let mode = 'No set queued';
  if (!queue) mode = 'Checking queue…';
  else if (current && !queue.active) mode = current.started || current.done ? 'Paused' : 'Ready';
  else if (current && !camera) mode = 'Waiting for camera';
  else if (current && !camera.telemetry?.camera_live) mode = 'Manual counting';
  else if (current) mode = camera?.telemetry?.actual_mode === 'capture' && cameraPresentation(camera).ready ? 'Tracking' : 'Waiting for camera';
  return {current, upcoming, mode, active:!!queue?.active, connected:settings?.twitch?.state === 'connected',
    username:settings?.settings?.broadcaster_login, avatar:settings?.settings?.broadcaster_avatar,
    canDisconnect:!!(settings?.settings?.twitch_access_token || settings?.settings?.broadcaster_login),
    cameraMode:camera?.mode || 'webcam', cameraStatus:camera ? cameraPresentation(camera) : {label:'Camera status unavailable'}, stats};
}
