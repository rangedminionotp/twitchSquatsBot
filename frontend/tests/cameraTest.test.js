import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraOptions, counterStatus, createCameraTest} from '../src/console/live/camera/cameraTest.js';

function fixture() {
  let frame, time = 0, ended;
  const video = {readyState:2, currentTime:0, videoWidth:640, videoHeight:480, play:async()=>{}};
  const track = {stop(){ this.stopped = true; }, addEventListener(_, fn){ ended = fn; }};
  const stream = {getVideoTracks:()=>[track], getTracks:()=>[track]};
  const updates = [];
  const media = {getUserMedia:async options=>{ media.options = options; return stream; }};
  const model = {detectForVideo:()=>({landmarks:[model.points]}), close(){ model.closed = true; }};
  const opts = {media, load:async()=>model, schedule:fn=>{frame=fn; return 1;}, cancel:()=>{frame=null;}};
  const camera = () => createCameraTest(video, update=>updates.push(update), opts);
  function pose(phase, {frames=5, step=100, overrides={}}={}) {
    const p = (x,y) => ({x,y,visibility:1});
    model.points = phase === 'lost' ? undefined : {
      11:p(.25,.15), 12:p(.5,.15), 23:phase === 'down' ? p(.25,.55) : p(.5,.3),
      24:p(.65,.3), 25:p(.5,.55), 27:phase === 'occluded' ? undefined : p(.5,.85),
      ...overrides,
    };
    for (let i=0; i<frames; i++) {
      video.currentTime += step/1000;
      frame(time+=step);
    }
  }
  return {camera, opts, track, stream, video, model, pose, updates, end:()=>ended(), last:()=>updates.at(-1)};
}

test('device choices omit microphones and anonymous pre-permission IDs', async()=>{
  const options = await cameraOptions({enumerateDevices:async()=>[
    {kind:'audioinput',deviceId:'mic'}, {kind:'videoinput',deviceId:''},
    {kind:'videoinput',deviceId:'usb',label:'Webcam'},
  ]});
  assert.deepEqual(options,[{id:'usb',name:'Webcam'}]);
  assert.deepEqual(await cameraOptions(undefined),[]);
});

test('Windows status separates pairing, heartbeat and live sync',()=>{
  assert.equal(counterStatus({paired:false}), 'Not paired');
  assert.equal(counterStatus({paired:true,online:true,enabled:false}), 'Online · Sync off');
  assert.equal(counterStatus({paired:true,online:false,enabled:true}), 'Offline');
  assert.equal(counterStatus({paired:true,online:true,enabled:true}), 'Standby');
  assert.equal(counterStatus({paired:true,ready:true}), 'Live sync');
});

test('only complete movements count, test stops on disconnect and starts over at zero', async()=>{
  const f = fixture(), camera=f.camera();
  assert.equal(f.opts.media.options, undefined);
  await camera.start('usb');
  assert.equal(f.opts.media.options.audio,false);
  assert.equal(f.opts.media.options.video.deviceId.exact,'usb');
  for (const pose of ['down','up','down','lost','up','up']) f.pose(pose);
  assert.equal(f.last().reps,0);
  for (const pose of ['down','up','up','down','up']) f.pose(pose);
  assert.equal(f.last().reps,2);
  f.end();
  assert.equal(f.last().mode,'idle');
  assert.equal(f.last().reps,2);
  assert.ok(f.track.stopped && f.model.closed);
  assert.equal(f.video.srcObject,null);
  await camera.start('');
  assert.equal(f.last().reps,0);
  camera.stop();
});

test('a briefly hidden ankle preserves the motion but prolonged occlusion resets it', async()=>{
  const f=fixture(), camera=f.camera();
  await camera.start('');
  for (const pose of ['up','down','occluded','up']) f.pose(pose);
  assert.equal(f.last().reps,1);
  for (const pose of ['down','occluded','occluded','up']) f.pose(pose);
  assert.equal(f.last().reps,1);
  camera.stop();
});

test('a high-confidence ankle at the lower edge preserves the first stand and return', async()=>{
  const f=fixture(), camera=f.camera();
  await camera.start('');
  // The replay has only three in-frame samples (160 ms) before descent.
  const edge={step:80, overrides:{
    25:undefined, 26:{x:.65,y:.75,visibility:.96}, 28:{x:.65,y:1.012,visibility:.92},
  }};
  f.pose('up',edge);
  f.pose('up',{frames:3,step:80});
  f.pose('down');
  assert.equal(f.last().reps,0);
  f.pose('up',edge);
  f.pose('up');
  assert.equal(f.last().reps,1);
  f.pose('down');
  f.pose('up');
  assert.equal(f.last().reps,2);
  camera.stop();
});

test('a tracked ascent at the frame edge bridges a gap without counting until upright', async()=>{
  const f=fixture(), camera=f.camera();
  await camera.start('');
  f.pose('up');
  f.pose('down');
  f.pose('occluded',{step:90,frames:4});
  f.pose('up',{step:90,frames:4,overrides:{
    23:{x:.25,y:.45,visibility:.97}, 27:{x:.5,y:1.01,visibility:.92},
  }});
  assert.equal(f.last().reps,0);
  f.pose('up',{step:90});
  assert.equal(f.last().reps,1);
  camera.stop();
});

test('edge tolerance never supplies depth or accepts weak, far or sideways crops', async()=>{
  const f=fixture(), camera=f.camera();
  await camera.start('');
  const edge={x:.5,y:1.01,visibility:.95};
  f.pose('up');
  f.pose('down',{overrides:{27:edge,23:{x:.25,y:.54,visibility:1}}});
  f.pose('up');
  assert.equal(f.last().reps,0);
  for (const ankle of [{...edge,y:1.04},{...edge,visibility:.6},{...edge,x:1.01}]) {
    f.pose('down');
    f.pose('up',{overrides:{27:ankle},frames:10});
    f.pose('up');
    assert.equal(f.last().reps,0);
  }
  camera.stop();
});

test('stopping before device permission or model load resolves releases late resources', async()=>{
  const f=fixture();
  let grant;
  f.opts.media.getUserMedia=()=>new Promise(resolve=>{grant=resolve;});
  const camera=f.camera();
  const pending=camera.start('');
  camera.stop();
  grant(f.stream);
  await pending;
  assert.ok(f.track.stopped);
  assert.equal(f.video.srcObject,null);
  const second=fixture();
  let loaded;
  const loading=new Promise(resolve=>{loaded=resolve;});
  second.opts.load=()=>{loaded(); return Promise.resolve(second.model);};
  const next=second.camera(), opening=next.start('');
  await loading;
  next.stop();
  await opening;
  assert.ok(second.model.closed);
  assert.equal(second.last().mode,'idle');
});

test('camera permission failure and pose load errors leave the test retryable', async()=>{
  const f=fixture(), get=f.opts.media.getUserMedia;
  f.opts.load=async()=>{throw Error('network');};
  const camera=f.camera();
  f.opts.media.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};
  await camera.start('');
  assert.match(f.last().error,/Allow camera/);
  f.opts.media.getUserMedia=get;
  await camera.start('');
  assert.match(f.last().error,/model/);
  assert.ok(f.track.stopped);
  assert.equal(f.video.srcObject,null);
});
