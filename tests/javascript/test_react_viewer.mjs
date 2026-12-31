import assert from 'node:assert/strict'
import {test} from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { viewerData } from '../../frontend/src/viewer/data.js'
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8')
const flush=()=>new Promise(res=>setImmediate(res))
test('target respects remaining daily allowance',()=>assert.equal(viewerData({community:{run_target:12,remaining_today:3,daily_limit:60}}).target,3))
async function experiment(delay){
  let now=1000,frame,state,release,detected=0,requests=[]
  const run={id:'fixture',target:delay==='cap'?1:20,accepted:0,seq:0,elapsed_ms:0,status:'active'}
  const stream={getTracks:()=>[],getVideoTracks:()=>[]}
  const video={readyState:2,currentTime:0,play:async()=>{},videoWidth:500,videoHeight:400}
  const canvas={getContext:()=>({clearRect(){}})}
  const saved=new Map();
  const localStorage={get length(){return saved.size},key:i=>[...saved.keys()][i],getItem:k=>saved.get(k),
    setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}
  const env=vm.createContext({URLSearchParams,localStorage,AbortSignal,AbortController,performance:{now:()=>now},isSecureContext:true,
    document:{hidden:false,addEventListener(){},removeEventListener(){}},window:{addEventListener(){},removeEventListener(){}},
    setTimeout,clearTimeout,requestAnimationFrame(fn){frame=fn},cancelAnimationFrame(){},
    navigator:{mediaDevices:{enumerateDevices:async()=>[],getUserMedia:async()=>stream}},
    fetch:async(path,options)=>{
      if(path==='/api/viewer/progress'){
        const body=JSON.parse(options.body)
        requests.push(body)
        if(delay && requests.length===1)await new Promise(res=>release=res)
        run.accepted=body.count;run.seq=body.sequence
        if(delay==='lost' && requests.length===1) throw Error('response lost')
        if(run.accepted===run.target)run.status='completed'
      }
      const data={progress_scope:'scope',user:{login:'fixture'},csrf:'local',run:{...run},community:{run:{...run},community_total:run.accepted}}
      return {ok:true,json:async()=>data}
    }})
  const mod=code=>new vm.SourceTextModule(code,{context:env})
  const ctrl=mod(read('frontend/src/viewer/controller.js'))
  await ctrl.link(name=>{
    if(name.includes('viewer-progress'))return mod(read('static/cloud/viewer-progress.mjs'))
    if(name.includes('viewer-core'))return mod(read('static/cloud/viewer-core.mjs'))
    if(name.includes('data.js'))return mod(read('frontend/src/viewer/data.js'))
    if(name.includes('navigation'))return mod('export const viewerLinks={}')
    if(name.includes('capture-core'))return mod('export const kneeAngle=()=>globalThis.angle')
    if(name.includes('pose.mjs'))return mod('export async function loadPose(){return {detectForVideo(){return {landmarks:[]}}}}')
    throw Error(name)
  })
  await ctrl.evaluate()
  const controller=ctrl.namespace.createViewer(video,canvas,s=>{if(s.result!==state?.result && s.result?.rep)detected++; state=s})
  await flush()
  if(delay==='close')controller.challenge('accepted-invite')
  await controller.open('')
  await controller.calibrate()
  async function hold(angle,n){env.angle=angle;for(let i=0;i<n;i++){video.currentTime+=0.1;frame(now+=100);await flush()}}
  await hold(168,10);await hold(96,10);await hold(168,12)
  for(let i=0;i<2;i++){await hold(96,7);await hold(168,7)}
  if(delay==='recalibrate'){
    await controller.calibrate()
    assert.equal(state.mode,'tracking')
    assert.equal(state.optimistic,2)
  }
  if(delay==='close'){
    assert.equal(saved.size,2)
    assert.equal(JSON.parse([...saved.values()][0]).invite_id,'accepted-invite')
    controller.dispose()
    run.calibrated=1
    const resumed=ctrl.namespace.createViewer(video,canvas,s=>{state=s})
    await flush()
    assert.equal(state.mode,'idle')
    assert.equal(state.run.accepted,2)
    assert.equal(saved.size,0)
    assert.deepEqual(requests[0],requests[1])
    assert.equal(requests[2].invite_id,'accepted-invite')
    resumed.dispose()
    return
  }
  if(delay==='stop') controller.stop()
  release?.()
  await flush()
  if(delay==='lost'){
    assert.equal(state.pending,true)
    await controller.retry()
    assert.deepEqual(requests[0],requests[1])
  }
  if(delay==='stop') assert.equal(state.mode,'idle')
  if(delay==='recalibrate'){
    await controller.calibrate()
    assert.equal(state.mode,'calibrating')
  }
  await hold(168,30)
  assert.equal(detected,2)
  assert.equal(state.run.accepted,Math.min(run.target,2))
  assert.deepEqual(requests.map(r=>r.sequence),delay==='lost'?[1,1,2]:delay==='cap'?[1]:[1,2])
  controller.dispose()
}
for(const delay of [false,true,'lost','cap','stop','recalibrate','close'])test(`real viewer progress, delay ${delay}`,()=>experiment(delay))
test('mismatched response cannot confirm another run',async()=>{
  const {createProgressQueue}=await import('../../static/cloud/viewer-progress.mjs')
  const q=createProgressQueue()
  const run={id:'a',target:5,seq:0,accepted:0}
  q.enqueue(run,0,0,1000)
  assert.equal(q.enqueue({...run,id:'b'},0,0,2000),false)
  await assert.rejects(q.drain(async()=>({run:{id:'b',seq:1,accepted:1}}),()=>assert.fail()),/did not match/)
  assert.equal(q.count,1)
  await q.drain(async payload=>({run:{id:payload.run_id,seq:payload.sequence,accepted:payload.count}}),()=>{})
  assert.equal(q.count,null)
})
