import {Outbox, SquatDetector, kneeAngle} from './capture-core.mjs';
import {loadPose} from './pose.mjs';
import {cameraCapture as copy} from './resourceProvider/cameraCapture.js';
import {publishCamera} from '/static/capture/feed-publisher.js';

const $ = id => document.getElementById(id);
const video = $('video'), detector = new SquatDetector();
const pageId = crypto.randomUUID();
let uid = '', csrf = '', outbox, stream, model, run, lease = '', until = 0;
let mode = 'webcam', busy = false, generation = 0, lastFrame = -1, lastInference = 0;
let storageOk = true, dailyRemaining = null;
let queued, goal, completed;
let feedKey = '', stopFeed;

function syncCameraFeed(url) {
  const key = url ? new URL(url, location.href).hash.slice(1) : '';
  if (stopFeed && key === feedKey) return;
  stopFeed?.();
  stopFeed = undefined;
  feedKey = key;
  if (!stream || !key || typeof RTCPeerConnection !== 'function') return;
  stopFeed = publishCamera(key, () => stream.getVideoTracks()[0], async (key, description) => {
    const result = await request('/api/camera-feed/publish', {key, ...description});
    return result.sessions;
  }, () => {
    stopFeed?.();
    stopFeed = undefined;
  });
}
function message(text) { $('status').textContent = text; }
function halt(text) {
  generation++; mode='webcam'; lease=''; until=0; detector.reset();
  $('hint').hidden=true;
  if (text!==undefined) message(text);
}
function stop() {
  stopFeed?.();
  stopFeed = undefined;
  halt('');
  if ($('controls').hidden) setVideoOnly(false);
  stream?.getTracks().forEach(track=>track.stop()); stream=null; video.srcObject=null;
  updateButtons();
}
// Only /api/me is polled. Never replay a capture claim or rep report.
let account, pauseUntil = 0;
async function request(path, body) {
  const previous = path === '/api/me' && body === undefined ? account : null;
  const response = await fetch(path, {cache:'no-store',signal:AbortSignal.timeout(5000),
    ...(previous?.tag && {headers:{'If-None-Match':previous.tag}}),
    ...(body === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})});
  if (response.status === 304 && previous) return previous.data;
  if (response.status === 503 && response.headers?.get?.('X-Exerfries-Paused') === '1') {
    pauseUntil = Date.now() + 3600000;
    stop();
    throw Error('Service paused for bandwidth protection. Try again later.');
  }
  const data = await response.json();
  if (path === '/api/me') account = response.ok ? {tag:response.headers?.get('ETag'), data} : null;
  if (response.status===401) { stop(); uid=''; csrf=''; updateButtons(); }
  if (!response.ok) throw Object.assign(Error(data.error || 'Request failed'),{status:response.status,code:data.code});
  return data;
}
async function identity() {
  const data = await request('/api/me');
  if (uid && uid!==data.user.id) { stop(); throw Error('Account changed. Reload this page; previous account reports remain saved.'); }
  if (!uid && outbox) throw Error('Session ended. Sign in in the control panel, then reload this page.');
  uid=data.user.id; csrf=data.csrf;
  if (!outbox) outbox=new Outbox(localStorage,uid);
  run=data.challenge;
  if (run) completed=null;
  const streamerSets=data.can_edit_set_target && data.rules?.trigger_mode!=='legacy';
  queued=streamerSets ? null : data.queue?.[0];
  if (!goal) {
    goal=data.challenge_templates?.squats?.goal ?? {default:10,min:1,max:500};
    $('setTarget').min=goal.min;
    $('setTarget').max=goal.max;
    $('setTarget').value=goal.default;
  }
  dailyRemaining=data.daily_reps?.remaining ?? null;
  syncCameraFeed(data.camera_feed_url);
  return data;
}
function showProgress() {
  const current=run || completed || queued;
  $('progress').hidden=!current;
  if (!current) return;
  const count=`${current.done} / ${current.target} ${current.target===1 ? 'rep' : 'reps'}`;
  const state=completed ? 'Complete' : mode==='capture' ? 'Counting' :
    run?.status==='paused' ? 'Paused' : !stream ? 'Camera off' : run ? 'Preview' : 'Ready';
  if ($('count').textContent!==count) $('count').textContent=count;
  if ($('state').textContent!==state) $('state').textContent=state;
  $('state').classList.toggle('tracking',mode==='capture');
}
function pending() {
  try { return outbox?.entries() || []; }
  catch { storageOk=false; halt(); throw Error('Browser storage is unavailable or damaged. Capture paused; do not clear site data.'); }
}
function updateButtons() {
  let items=[];
  try { items=pending(); } catch (error) { message(error.message); }
  $('start').disabled=busy || !uid || !!stream;
  $('devices').disabled=!!stream || busy;
  $('stop').disabled=!stream;
  $('cameraEmpty').hidden=!!stream;
  video.closest('.stage').classList.toggle('studio-active', !!stream);
  showProgress();
  $('setOptions').hidden=!uid || !!run || !!completed || !!queued || dailyRemaining===0 || !!items.length;
  $('autoOption').hidden=dailyRemaining===null;
  $('capture').textContent=mode==='capture' ? copy.pause : dailyRemaining===0 ? copy.limit :
    completed ? copy.newSet : run ? copy.resume : copy.start;
  $('capture').disabled=busy || !uid || !stream || !storageOk || !!items.length || dailyRemaining===0;
  $('webcam').disabled=!stream;
  $('recovery').hidden=!items.length;
  $('pending').textContent=items.length ? `Saved cumulative total: ${items[0].count}. ${items.length} report(s) need reconciliation. Capture is paused until resolved.` : '';
  for (const id of ['retry','apply','discard']) $(id).disabled=busy || !uid;
}
async function action(task) {
  if (busy) return;
  busy=true; updateButtons();
  try { await task(); }
  catch (error) {
    if (error.code==='daily_rep_limit') dailyRemaining=0;
    halt(error.message + (error.status===401 ? ' Open the control panel to sign in again.' : ''));
  }
  finally { busy=false; updateButtons(); }
}
async function devices() {
  const selected=$('devices').value;
  let timer;
  let available;
  try {
    available=await Promise.race([navigator.mediaDevices.enumerateDevices(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Camera list unavailable. Try Start camera in Chrome or Edge.')),3000);})]);
  } finally { clearTimeout(timer); }
  const options=available.filter(d=>d.kind==='videoinput');
  $('devices').replaceChildren(new Option('Default camera',''),...options.map((d,i)=>new Option(d.label||`Camera ${i+1}`,d.deviceId)));
  $('devices').value=selected;
}
async function sendSaved(report) {
  const data=await request('/api/capture/progress',{run_id:report.run_id,lease:report.lease,count:report.count});
  if (data.daily_limit_reached) {
    outbox.discard(report);
    dailyRemaining=0;
  } else {
    outbox.acknowledge(report,data.accepted);
  }
  if (run?.id===report.run_id) {
    const next = mode === 'capture' && lease === report.lease ? data.next_run : null;
    run=next || data.run;
    if (next) detector.reset();
    if (run.status==='completed') {
      completed=run;
      if (queued?.seq===run.seq) queued=null;
      run=null;
      halt('');
    }
  }
  if (data.daily_limit_reached) halt(copy.dailyLimitReached);
  return data;
}
async function reconcile() {
  for (const report of pending()) await sendSaved(report);
  updateButtons();
}
$('start').onclick=()=>action(async()=>{
  if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Error('Camera requires HTTPS or localhost in a supported browser.');
  await identity();
  const mark=++generation;
  let acquired;
  let timer, expired=false;
  message('Waiting for camera permission… Check your browser permission prompt.');
  try {
    const opening=navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30},...($('devices').value?{deviceId:{exact:$('devices').value}}:{})}}).then(value=>{
      if (expired || mark!==generation) value.getTracks().forEach(track=>track.stop());
      return value;
    });
    acquired=await Promise.race([opening,new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Object.assign(Error('timeout'),{name:'TimeoutError'}));},15000);})]);
  } catch (error) {
    if (error.name==='TimeoutError') throw Error('Camera permission timed out. Open this page in Chrome or Edge, allow camera access, then retry.');
    throw Error(error.name==='NotAllowedError' ? 'Camera permission denied. Allow camera access in browser site settings.' : 'Camera unavailable. Release it in OBS/Streamlabs or choose another device.');
  } finally { clearTimeout(timer); }
  if (mark!==generation) { acquired.getTracks().forEach(t=>t.stop()); return; }
  stream=acquired; video.srcObject=stream;
  stream.getVideoTracks()[0].addEventListener('ended',()=>stop());
  try { await video.play(); }
  catch (error) { stop(); throw error; }
  syncCameraFeed(feedKey ? '#'+feedKey : null);
  message('');
  await devices().catch(error => message(error.message));
});
$('stop').onclick=()=>{ $('cameraSettings').close(); stop(); $('start').focus(); };
$('webcam').onclick=()=>{ $('cameraSettings').close(); halt(''); updateButtons(); $('capture').focus(); };
function beginCapture(runId, target=null, autoContinue=false, queueSeq=null) {
  return request('/api/capture/begin', {
    request_id:crypto.randomUUID(), page_id:pageId, run_id:runId,
    target, auto_continue:autoContinue, queue_seq:queueSeq,
  });
}
$('capture').onclick=()=>action(async()=>{
  if (!stream || !storageOk || pending().length) throw Error('Start the camera and resolve any saved progress first.');
  if (completed) {
    completed=null;
    message('');
    updateButtons();
    if (!$('setOptions').hidden) $('setTarget').focus();
    return;
  }
  if (mode==='capture') {
    const result=await request('/api/challenge/pause',{run_id:run.id});
    run=result.challenge;
    halt('');
    return;
  }
  const previous=run, seq=run ? null : queued?.seq ?? null;
  const target=previous || seq ? null : Number($('setTarget').value);
  const auto=target!==null && dailyRemaining!==null && $('autoContinue').checked;
  if (target!==null && (!Number.isInteger(target) || target<goal.min || target>goal.max)) {
    $('setTarget').focus();
    throw Error(`Enter a whole number from ${goal.min} to ${goal.max}.`);
  }
  const mark=++generation;
  const cancelled=()=>mark!==generation || !stream || document.hidden;
  await identity();
  if (cancelled()) return;
  if (dailyRemaining===0) throw Error(copy.dailyLimitReached);
  if (previous?.id!==run?.id || previous?.status!==run?.status || (!run && seq!==(queued?.seq ?? null))) {
    throw Error('The current set changed. Check the progress above and try again.');
  }
  message('Loading pose model… First download may take a moment.');
  try { model ||= await loadPose(); }
  catch { throw Error('Pose model failed to load. Check network/CDN access and retry counting. Webcam still works.'); }
  if (cancelled()) return;
  if (pending().length) throw Error('Resolve saved progress first.');
  const started=performance.now();
  const result=run?.status==='active'
    ? await request('/api/capture/claim',{run_id:run.id,page_id:pageId})
    : await beginCapture(run?.id ?? null, target, auto, seq);
  if (cancelled()) return;
  run=result.run; lease=result.lease; until=started+result.lease_seconds*1000-2000;
  mode='capture'; detector.reset(); lastFrame=-1;
  message('');
});
$('retry').onclick=()=>action(async()=>{ halt(); await identity(); await reconcile(); message('Saved report acknowledged. Resume counting when ready.'); });
$('apply').onclick=()=>action(async()=>{
  halt(); await identity();
  const item=pending()[0]; if (!item) return;
  const current=(await request('/api/capture/run?id='+encodeURIComponent(item.run_id))).run;
  if (item.count<=current.accepted) { await sendSaved(item); message('Server already accepted this total.'); return; }
  if (!['active','paused'].includes(current.status)) throw Error('This saved set has already ended.');
  const recoveryAction=current.status==='paused' ? 'Resume this set and apply' : 'Apply';
  if (!confirm(`Server total: ${current.accepted}. Saved total: ${item.count}. ${recoveryAction} the saved total to this same set? Other camera work may overlap. Only missing reps will count.`)) return;
  const claim=current.status==='paused' ? await beginCapture(item.run_id)
    : await request('/api/capture/claim',{run_id:item.run_id,page_id:pageId});
  const report=outbox.save({...item,lease:claim.lease});
  await sendSaved(report); message('Saved total reconciled. Resume counting when ready.');
});
$('discard').onclick=()=>action(async()=>{
  halt(); await identity(); const item=pending()[0]; if (!item) return;
  if (!confirm(`Discard saved total ${item.count}? Any reps not already accepted by the server will be lost. This does not undo accepted reps.`)) return;
  outbox.discard(item); message('Unconfirmed report discarded. Server totals are unchanged.');
});
const restoreButton = $('show');
let restoreTimer, hintTimer;
function revealControlsButton() {
  if (!$('controls').hidden) return;
  clearTimeout(restoreTimer);
  restoreButton.classList.remove('idle');
  restoreTimer = setTimeout(() => restoreButton.classList.add('idle'), 3000);
}
function setVideoOnly(enabled) {
  if (enabled && !stream) return;
  clearTimeout(hintTimer);
  $('returnHint').hidden=!enabled;
  $('controls').hidden = enabled;
  restoreButton.hidden = !enabled;
  document.body.classList.toggle('clean', enabled);
  if (enabled) {
    revealControlsButton();
    hintTimer=setTimeout(()=>$('returnHint').hidden=true,2200);
  } else {
    clearTimeout(restoreTimer);
    $('hide').focus({preventScroll:true});
  }
}
$('settings').onclick=()=>$('cameraSettings').showModal();
$('mirror').onchange=event=>{document.body.dataset.mirrorPreview=String(event.target.checked);};
$('guide').onchange=event=>{document.querySelector('.studio-guide').hidden=!event.target.checked;};
$('hide').onclick = () => setVideoOnly(true);
restoreButton.onclick = () => setVideoOnly(false);
document.addEventListener('pointermove', revealControlsButton);
document.addEventListener('pointerdown', revealControlsButton);
document.addEventListener('keydown', event => {
  if (event.repeat || event.defaultPrevented || event.isComposing || $('cameraSettings').open) return;
  if (event.key === 'Escape' && $('controls').hidden) {
    setVideoOnly(false);
  } else if (event.key.toLowerCase() === 'h' && !event.altKey && !event.ctrlKey && !event.metaKey &&
             !event.target.isContentEditable && !['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)) {
    setVideoOnly(!$('controls').hidden);
  }
});
document.addEventListener('visibilitychange',()=>{ if (document.hidden) { halt('Capture paused because the camera window became hidden. Keep it visible and resume counting.'); updateButtons(); } });
window.addEventListener('pagehide',stop);

async function poll() {
  if (busy || Date.now() < pauseUntil) return;
  await action(async()=>{
    if (document.hidden && !stream && !pending().length) return;
    const previous=run?.id;
    await identity();
    if (dailyRemaining === 0 && mode === 'capture' && !pending().length) { halt(copy.dailyLimitReached); return; }
    if (pending().length) { halt(); await reconcile(); return; }
    if (mode==='capture') {
      if (!run || run.id!==previous || run.status!=='active') { halt('Challenge changed or paused. Check the current set.'); return; }
      const started=performance.now();
      const result=await request('/api/capture/claim',{run_id:run.id,page_id:pageId});
      // Never silently acquire a new generation after our old lease expires.
      if (result.lease!==lease) { halt('Camera lease changed. Resume counting when ready.'); return; }
      until=started+result.lease_seconds*1000-2000;
    }
  });
}
function frame(now) {
  requestAnimationFrame(frame);
  if (mode!=='capture' || !model || !stream) return;
  if (now>=until) { halt('Connection expired. Capture paused; reconnect and resume counting.'); updateButtons(); return; }
  if (busy || document.hidden || video.readyState<2 || now-lastInference<80 || video.currentTime===lastFrame) return;
  try {
    if (pending().length) return;
    lastInference=now; lastFrame=video.currentTime;
    const points=model.detectForVideo(video,now).landmarks[0];
    const angle=kneeAngle(points,video.videoWidth,video.videoHeight);
    $('hint').hidden=angle!==null;
    if (angle===null) $('hint').textContent='Keep your shoulders and one full leg in frame';
    if (!detector.update(angle,now)) return;
    if (performance.now()>=until) { halt('Lease expired during detection. This rep was not recorded.'); return; }
    const report={run_id:run.id,lease,count:run.accepted+1};
    try { outbox.save(report); }
    catch { storageOk=false; throw Error('Cannot save this rep locally. Capture paused; check browser storage.'); }
    void action(async()=>{ await sendSaved(report); });
  } catch (error) { halt('Capture stopped: '+error.message); updateButtons(); }
}
await action(async()=>{ await identity(); if (navigator.mediaDevices) await devices(); if (pending().length) await reconcile(); message(''); });
requestAnimationFrame(frame);
setInterval(poll,3000);
