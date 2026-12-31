import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,rules,transition} from './game.js'
import {detector} from './motion.js'

const t=Date.now()
function setup(extra={}){
  let s={...initial('demo',t),...extra}
  const doIt=(type,key,count,time=t)=>s=transition(s,{type,key,count},time)
  return {doIt,get state(){return s}}
}

test('15 raises fund one of two distinct rewards, never a streamer completion',()=>{
  for(const [item,coins,owed] of [['add',0,1071],['feed',2,1069]]){
    const {doIt:a}=setup()
    a('start','arms')
    a('rep','arms',15)
    assert.equal(a('finish').feed.length,0)
    a('buy',item)
    const s=a('buy',item)
    assert.deepEqual([s.coins,s.owed,s.earned,s.feed.length],[coins,owed,5,1])
  }
})
test('workout target accounts for previous partial groups without auto-finishing',()=>{
  const {doIt:a}=setup()
  a('start','arms');a('rep','arms',1);a('finish')
  assert.equal(a('start','arms').workout.goal,14)
  const s=a('rep','arms',15)
  assert.equal(s.workout.goal,14)
  assert.deepEqual([s.coins,s.remainder.arms,s.hostReps],[5,1,0])
})
test('daily cap survives spending, resets by local day, remainders stay separate',()=>{
  const {doIt:a}=setup({earned:29})
  a('start','arms')
  a('rep','arms',1)
  a('finish')
  a('start','march')
  a('rep','march',5)
  const ended=a('finish')
  assert.deepEqual(ended.remainder,{squats:0,arms:1,march:2})
  a('start','squats')
  assert.equal(a('rep','squats',15).coins,1)
  assert.equal(a('tick',null,null,t+86400000).earned,0)
})
test('animation, zero owed, independent caps and help only',()=>{
  const {doIt:a}=setup({coins:20,owed:0,added:20})
  assert.equal(a('buy','feed').coins,20)
  assert.equal(a('buy','add').coins,20)
  assert.equal(a('buy','keys').owed,0)
  a('round')
  a('helpOnly')
  assert.equal(a('buy','add').coins,10)
})
test('reflect is exclusive, atomic, and once per round',()=>{
  const {doIt:a}=setup()
  assert.equal(a('invite').invite,null)
  a('join');a('invite');a('reflect')
  const s=a('accept','arms')
  assert.deepEqual([s.energy,s.owed,s.added,s.feed.length,s.workout],[0,1075,5,1,null])
  a('hostSet');a('invite')
  assert.ok(a('reflect').invite)
  assert.equal(a('skip').energy,25)
})
test('expired, declined or cancelled offers release reserved energy',()=>{
  for(const end of ['skip','leave','pausePlay','tick','round']){
    const {doIt:a}=setup()
    a('join');a('invite')
    a(end,null,null,t+Number(end==='tick')*rules.inviteMs)
    const s=a('reflect')
    assert.deepEqual([s.owed,s.energy,s.reflected],[1070,end==='round'?0:25,false])
  }
})
test('no partial reflection when round limit would be crossed',()=>{
  const {doIt:a}=setup({added:16})
  a('join');a('invite')
  assert.ok(a('reflect').invite)
  assert.equal(a('accept','arms').energy,0)
})
test('switching keeps partial groups, no repeated payouts or debt changes',()=>{
  const {doIt:a}=setup({earned:28})
  a('join');a('invite');a('accept','arms')
  a('rep','arms',5);a('switch','squats');a('rep','squats',1);a('switch','arms')
  assert.equal(a('rep','arms',1).workout.groups,3)
  const s=a('rep','arms',15)
  assert.deepEqual(s.result,{kind:'cleared',gain:2,reps:13})
  assert.equal(a('rep','arms',15),s)
  assert.equal(s.owed,1070)
})
test('pause blocks settlement and early exit keeps earned coins',()=>{
  const {doIt:a}=setup()
  a('join');a('invite');a('accept','squats')
  a('rep','squats',1);a('pausePlay')
  assert.equal(a('rep','squats',5).coins,1)
  const s=a('finish')
  assert.deepEqual([s.joined,s.energy,s.coins,s.feed.length],[false,0,1,0])
})
test('arm detector counts stable full cycles only and resets on lost tracking',()=>{
  const detect=detector('arms')
  let at=0
  function pose(y){
    const points=y===null?null:Array.from({length:17},(_,i)=>({visibility:1,y:i===0?.2:i>14?y:.4}))
    detect(points,640,480,at+=150)
    return detect(points,640,480,at+=150)
  }
  pose(.1);assert.notEqual(pose(.8),'+1')
  pose(.1);pose(null);assert.notEqual(pose(.8),'+1')
  pose(.1);assert.equal(pose(.8),'+1')
  assert.notEqual(pose(.8),'+1')
})

test('preview host rep is distinct from a viewer workout and reserved energy',()=>{
  const {doIt:a}=setup()
  const s=a('hostRep')
  assert.deepEqual([s.hostReps,s.owed,s.energy,s.earned],[1,1069,26,0])
  a('join')
  assert.equal(a('invite','missing').invite,null)
  assert.equal(a('invite','arms').invite.move,'arms')
  const taken=a('accept','march')
  assert.equal(a('reflect'),taken)
  assert.equal(a('rep','march',15).coins,5)
  assert.deepEqual([taken.energy,taken.hostReps,taken.owed],[1,1,1069])
})
test('reflect wins only once and stale acceptance cannot pay a reward',()=>{
  const {doIt:a}=setup()
  a('join'); a('invite','arms')
  const result=a('reflect')
  assert.equal(a('accept','arms'),result)
  assert.equal(a('reflect'),result)
  assert.deepEqual([result.owed,result.energy,result.coins],[1075,0,0])
})
test('legacy saved invites without exercise and rounds without hostReps still work',()=>{
  const {doIt:a}=setup({hostReps:undefined,joined:true,invite:{until:t+rules.inviteMs}})
  assert.equal(a('accept','squats').workout.key,'squats')
  assert.equal(a('hostRep').hostReps,1)
})

test('Duo reference balances are isolated fixtures, not a starting balance',()=>{
  function start(){
    return setup({coins:18,earned:12,hostReps:5}).doIt
  }
  const arm=start()
  arm('start','arms')
  arm('rep','arms',15)
  const done=arm('finish')
  assert.deepEqual([done.coins,done.earned,done.hostReps,done.owed],[23,17,5,1070])
  for(const [choice,balance,owed] of [['add',13,1071],['feed',15,1069],['keys',8,1070]]){
    const result=start()('buy',choice)
    assert.deepEqual([result.coins,result.owed],[balance,owed])
  }
  const host=start()('hostRep')
  assert.deepEqual([host.hostReps,host.owed,host.energy],[6,1069,26])
  for(const [choice,balance,owed,energy] of [['reflect',18,1075,0],['accept',23,1070,0],['skip',18,1070,25]]){
    const a=start()
    assert.equal(a('invite','squats').invite,null)
    a('join')
    a('invite','squats')
    let state=a(choice,'squats')
    if(choice==='accept') state=a('rep','squats',5)
    assert.equal(a('reflect'),state)
    assert.deepEqual([state.coins,state.owed,state.energy],[balance,owed,energy])
  }
})
