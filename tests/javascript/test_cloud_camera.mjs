// Controller integration tests with fake DOM, media, model and HTTP. No real camera.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {Outbox} from '../../static/cloud/capture-core.mjs';
const source=await readFile(new URL('../../static/cloud/camera.js',import.meta.url),'utf8');
const core=await readFile(new URL('../../static/cloud/capture-core.mjs',import.meta.url),'utf8');
const captions=await readFile(new URL('../../static/cloud/resourceProvider/cameraCapture.js',import.meta.url),'utf8');
const elements=new Map(), intervals=[], listeners=new Map();
const classes=new Set();
const classList={toggle(name,on){if(on)classes.add(name);else classes.delete(name);}};
function element(id){
  if(!elements.has(id)) elements.set(id,{id,textContent:'',value:'',disabled:false,hidden:false,tagName:'BUTTON',readyState:2,currentTime:0,
    closest(selector){assert.equal(selector,'.stage');return {classList};},
    classList:{names:new Set(),toggle(name,on){if(on)this.add(name);else this.remove(name);},add(name){this.names.add(name);},remove(name){this.names.delete(name);},contains(name){return this.names.has(name);}},
    showModal(){this.open=true;},close(){this.open=false;},focus(){},
    dataset:{},setAttribute(name,value){this[name]=value;},
    replaceChildren(){},async play(){},addEventListener(){}});
  return elements.get(id);
}
const data=new Map();
const storage={get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
let permission=false, modelFails=true, failProgress=false, uid='11', stopped=0, claimConflict=false, expired=false;
const activeRun={id:'run',viewer:'Viewer',status:'active',accepted:0,done:0,target:3};
let run=activeRun, remaining=100, trigger='both';
const starts=[];
const track={stop(){stopped++;},addEventListener(){}};
const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
const requests=[];
let frame, points=[];
const context=vm.createContext({console,localStorage:storage,isSecureContext:true,crypto:{randomUUID:()=> 'page'},performance:{now:()=>1000},
  AbortSignal,setTimeout,clearTimeout,Option:function(label,value){this.value=value;},confirm:()=>true,
  URLSearchParams,location:{search:'?from=capture'},
  document:{getElementById:element,body:{classList},addEventListener(name,fn){listeners.set(name,fn);},hidden:false},
  window:{addEventListener(){}},setInterval:fn=>intervals.push(fn),requestAnimationFrame(fn){frame=fn;},
  navigator:{mediaDevices:{enumerateDevices:async()=>[],getUserMedia:async()=>{if(!permission)throw {name:'NotAllowedError'};return stream;}}},
  fetch:async(path,options)=>{
    requests.push(path);
    let status=200, result;
    if(expired){status=401;result={error:'Login required'};}
    else if(path==='/api/me')result={user:{id:uid,login:'test'},csrf:'csrf',challenge:run && {...run},
      daily_reps:{remaining},can_edit_set_target:true,rules:{trigger_mode:trigger},
      queue:[{seq:23,viewer:'Old redemption',done:0,target:5}]};
    else if(path==='/api/capture/run?id=run')result={run:{...run}};
    else if(path==='/api/capture/begin'){
      const input=JSON.parse(options.body);
      starts.push(input);
      run=input.run_id ? {...run,status:'active'} : {...activeRun,id:'new',target:input.target ?? 5};
      result={run:{...run},lease:'lease',lease_seconds:15};
    }else if(path==='/api/challenge/pause'){
      assert.equal(JSON.parse(options.body).run_id,run.id);
      run.status='paused';
      result={challenge:{...run}};
    }
    else if(path==='/api/capture/claim'){
      if(claimConflict){status=409;result={error:'Another camera owns this challenge'};}
      else result={run:{...run},lease:'lease',lease_seconds:15};
    }else if(path==='/api/capture/progress'){
      if(failProgress)throw Error('Network offline');
      const report=JSON.parse(options.body);
      run.accepted=run.done=report.count;
      if(run.done===run.target)run.status='completed';
      result={accepted:run.accepted,run:{...run}};
      if(run.status==='completed')run=null;
    }else throw Error('Unexpected request '+path);
    return {status,ok:status===200,json:async()=>result};
  },mockLoad:async()=>{if(modelFails)throw Error('model failed');return {detectForVideo:()=>({landmarks:[points]})};}
});
const main=new vm.SourceTextModule(source,{context});
const modules={
  './capture-core.mjs':core,
  './resourceProvider/cameraCapture.js':captions,
  './pose.mjs':'export const loadPose=globalThis.mockLoad;',
  '/static/capture/feed-publisher.js':'export function publishCamera(){}',
};
await main.link(async name=>new vm.SourceTextModule(modules[name],{context}));
// An old ?from=capture bookmark must keep the server-rendered Live control link.
element('backToLive').href='/dashboard';
await main.evaluate();
assert.equal(element('backToLive').href,'/dashboard');
assert.equal(element('start').disabled,false);
const key=(key,options={})=>listeners.get('keydown')({key,target:element('hide'),...options});
key('h');
assert.ok(!classes.has('clean'),'Camera off keeps the start control available');
key('h',{ctrlKey:true});
assert.ok(!classes.has('clean'));
element('settings').onclick();
key('h');
assert.ok(!classes.has('clean'));
element('cameraSettings').close();
await element('start').onclick(); assert.match(element('status').textContent,/permission denied/);
permission=true; await element('start').onclick(); assert.equal(element('stop').disabled,false);
const realTimeout=context.setTimeout;
let idle,hideHint;
context.setTimeout=(fn,ms)=>{if(ms===2200)hideHint=fn;else {assert.equal(ms,3000);idle=fn;}};
element('hide').onclick();
assert.ok(classes.has('clean') && classes.has('studio-active'));
assert.equal(element('returnHint').hidden,false);
hideHint();
assert.equal(element('returnHint').hidden,true);
key('h',{repeat:true});
assert.ok(classes.has('clean'));
for (const name of ['pointermove','pointerdown']) {
  idle();
  assert.ok(element('show').classList.contains('idle'));
  listeners.get(name)();
  assert.ok(!element('show').classList.contains('idle'));
}
element('show').onclick();
assert.ok(!classes.has('clean') && classes.has('studio-active'));
assert.ok(element('show').hidden && !element('controls').hidden);
context.setTimeout=realTimeout;
const capture=element('capture');
assert.equal(capture.textContent,'Resume counting');
run=null;
await intervals[0]();
assert.equal(capture.textContent,'Start counting');
assert.equal(element('setOptions').hidden,false);
assert.equal(Number(element('setTarget').value),10);
element('setTarget').value='1.5';
await capture.onclick();
assert.match(element('status').textContent,/whole number/);
element('setTarget').value='12';
element('autoContinue').checked=true;
await capture.onclick(); assert.match(element('status').textContent,/model failed/);
assert.equal(starts.length,0);
modelFails=false;
await Promise.all([capture.onclick(),capture.onclick()]);
assert.equal(starts.length,1);
assert.deepEqual(starts[0],{request_id:'page',page_id:'page',run_id:null,target:12,auto_continue:true,queue_seq:null});
assert.equal(element('setOptions').hidden,true);
assert.equal(capture.textContent,'Pause counting');
assert.equal(capture.disabled,false);
await capture.onclick();
assert.equal(capture.textContent,'Resume counting');
assert.equal(element('video').srcObject,stream);
run={...activeRun,status:'paused',target:10,done:6,accepted:6,auto_target:10};
await capture.onclick();
assert.match(element('status').textContent,/set changed/);
assert.equal(starts.length,1);
await capture.onclick();
assert.deepEqual(starts[1],{request_id:'page',page_id:'page',run_id:'run',target:null,auto_continue:false,queue_seq:null});
assert.equal(element('count').textContent,'6 / 10 reps');
assert.equal(element('state').textContent,'Counting');
assert.equal(requests.includes('/api/capture/progress'),false);
// Simulate a stable stand, squat and stand through the real detector.
const video=element('video');
video.videoWidth=1280; video.videoHeight=720;
points[11]={x:.4,y:.1,visibility:1}; points[12]={x:.6,y:.1,visibility:1};
points[25]={x:.5,y:.6,visibility:1}; points[27]={x:.5,y:.9,visibility:1};
function squat(start){
  for (const [index,x] of [.5,.5,.3,.3,.5,.5].entries()){
    points[23]={x,y:x===.5 ? .3 : .6,visibility:1};
    video.currentTime+=.2;
    frame(start+index*200);
  }
}
squat(1100);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(element('count').textContent,'7 / 10 reps');
assert.equal(element('state').textContent,'Counting');
await capture.onclick();
squat(2400);
assert.equal(requests.filter(p=>p==='/api/capture/progress').length,1);
assert.equal(element('count').textContent,'7 / 10 reps');
assert.equal(element('state').textContent,'Paused');
assert.equal(element('status').textContent,'');
await capture.onclick();
for(const t of [3600,4800,6000]){
  squat(t);
  await new Promise(resolve=>setImmediate(resolve));
}
await intervals[0]();
assert.equal(element('count').textContent,'10 / 10 reps');
assert.equal(element('state').textContent,'Complete');
assert.equal(capture.textContent,'New set');
const begins=starts.length;
await capture.onclick();
assert.equal(element('setOptions').hidden,false);
assert.equal(starts.length,begins);
assert.equal(capture.textContent,'Start counting');
remaining=0;
await intervals[0]();
assert.equal(capture.disabled,true);
assert.equal(capture.textContent,'Daily limit reached');
remaining=null; run=null;
await intervals[0]();
assert.equal(element('autoOption').hidden,true);
trigger='legacy';
await intervals[0]();
assert.equal(element('setOptions').hidden,true);
await capture.onclick();
assert.equal(starts[begins].queue_seq,23);
assert.equal(starts[begins].target,null);
assert.equal(starts[begins].auto_continue,false);
element('webcam').onclick();
run=activeRun; trigger='both';
await intervals[0]();
await capture.onclick();
assert.equal(requests.at(-1),'/api/capture/claim');
assert.equal(capture.textContent,'Pause counting');
const beforeToggle=requests.length;
key('H'); key('Escape');
key('h'); key('h');
assert.ok(!classes.has('clean') && classes.has('studio-active'));
assert.equal(element('video').srcObject,stream);
assert.equal(requests.length,beforeToggle);
await intervals[0]();
assert.equal(requests.at(-1),'/api/capture/claim','Capture continues after showing the controls');
element('settings').onclick(); element('webcam').onclick();
assert.equal(element('state').textContent,'Preview');
assert.equal(element('cameraSettings').open,false);
claimConflict=true; await element('capture').onclick(); assert.match(element('status').textContent,/Another camera/); claimConflict=false;
const outbox=new Outbox(storage,'11'); outbox.save({run_id:'run',lease:'lease',count:1});
failProgress=true; await intervals[0](); assert.equal(element('recovery').hidden,false);assert.equal(outbox.entries().length,1);
assert.equal(capture.disabled,true);
failProgress=false; await element('retry').onclick(); assert.equal(outbox.entries().length,0);
outbox.save({run_id:'run',lease:'lease',count:2});
run.status='paused';
context.confirm=prompt=>{assert.match(prompt,/Resume this set and apply/);return false;};
await element('apply').onclick();
assert.equal(run.status,'paused');
assert.equal(outbox.entries().length,1);
context.confirm=()=>true;
await element('apply').onclick();
assert.equal(run.status,'active');
assert.equal(run.done,2);
assert.equal(outbox.entries().length,0);
outbox.save({run_id:'run',lease:'lease',count:3});
// Permission prompts can remain unanswered indefinitely. A late grant must not
// leave a webcam running after our timeout has returned control to the user.
element('stop').onclick();
let grantLate;
context.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{grantLate=resolve;});
context.setTimeout=(fn,ms)=>setTimeout(fn,ms===15000?0:ms);
await element('start').onclick();
assert.match(element('status').textContent,/permission timed out/);
assert.equal(element('start').disabled,false);
const stoppedBeforeLate=stopped;
grantLate(stream); await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(stopped,stoppedBeforeLate+1,'Late camera permission releases its tracks');
uid='22'; const before=requests.filter(p=>p==='/api/capture/progress').length;
await intervals[0](); assert.match(element('status').textContent,/Account changed/);
assert.ok(stopped>0); assert.equal(outbox.entries().length,1);
assert.equal(requests.filter(p=>p==='/api/capture/progress').length,before,'Never submit another account report');
expired=true; await intervals[0](); assert.equal(element('capture').disabled,true);
assert.equal(outbox.entries().length,1,'Expiry preserves pending reps');
console.log('Cloud camera controller passed: permission/model errors, webcam switching, competing camera, network recovery, account switch and expired session.');
