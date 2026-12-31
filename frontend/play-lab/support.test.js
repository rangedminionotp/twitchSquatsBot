import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,transition} from './game.js'
import {contributed,quote,video,openingGoal} from './support.js'
import {randomUUID} from 'node:crypto'
const settings={rate:{unit:'1',squats:2,enabled:true,rate_enabled:true,currency:'USD',per_tip_limit:0,daily_limit:0},mode:'both',used:0,bonuses:[]}
const send=(s,value)=>{
  const q=quote(value,settings)
  return transition(s,{type:'tip',key:q&&{id:randomUUID(),quantity:value,added:q.added}})
}
test('amounts alone do not settle and replaying a receipt has no effect',()=>{
  const start=initial('lab')
  assert.equal(transition(start,{type:'tip',key:'5'}),start)
  const action={type:'tip',key:{quantity:'5',id:randomUUID(),added:0}}
  const first=transition(start,action)
  assert.equal(first.goal.last.clip,null)
  assert.equal(first.goal.raised,42)
  assert.equal(first.owed,start.owed)
  assert.equal(transition(first,action),first)
})
test('custom rates, bonuses, daily remainder and disabled modes use the current settings',()=>{
  const rate={...settings.rate,unit:'2.5',squats:3,per_tip_limit:15,daily_limit:17}
  const cfg={...settings,rate,bonuses:[{kind:'streamlabs',unit:'10',reps:5,enabled:true}]}
  const q=quote('10',cfg)
  assert.deepEqual([q.added,q.base,q.bonus,q.capped],[15,12,3,true])
  assert.equal(quote('10',{...cfg,used:15}).added,2)
  assert.equal(quote('10',{...cfg,used:17}).added,0)
  assert.equal(quote('10',{...cfg,used:17,max_event:14}).tooLarge,true)
  assert.equal(quote('10',{...cfg,mode:'points'}).blocked,true)
  assert.equal(quote('10',{...cfg,rate:{...rate,enabled:false}}).blocked,true)
  assert.equal(quote('10',{...cfg,rate:{...rate,rate_enabled:false}}).added,5)
})
test('preview computes whole units and matches the amount tier',()=>{
  for(const [input,count,min] of [['1',2,1],['4.99',8,1],['5.00',10,5],[10,20,10],[20,40,20],['49.99',98,20],[500,1000,50]]){
    const q=quote(input,settings)
    assert.deepEqual([q.added,q.tier.min],[count,min])
  }
  assert.equal(video('golden-kitten').src,'/assets/golden-kitten-donation.webm')
})
test('reject malformed tips and prevent tips during incompatible play states',()=>{
  const start=initial('lab')
  for(const amount of ['','0','-1','1.004','0.99','1e2',NaN,Infinity,'9007199254740992']){
    assert.equal(send(start,amount),start)
  }
  for(const condition of [{paused:true},{helpOnly:true},{invite:{until:Infinity}},{workout:{}},{result:{}}]){
    const disabled={...start,...condition}
    assert.equal(send(disabled,5),disabled)
  }
})
test('one community reward on exact cents crossing without double credit',()=>{
  const first=send(initial('lab'),'11.90')
  const win=send(first,'1.10')
  assert.equal(first.goal.last.awarded,false)
  assert.equal(win.goal.raised,50)
  assert.equal(win.goal.last.awarded,true)
  const later=send(win,'500')
  assert.equal(later.goal.last.awarded,false)
  assert.equal(later.owed,1070+24+1000)
  assert.equal(later.feed.length,3)
  assert.equal(later.feed[0].amount,1000)
  assert.equal(later.goal.last.clip,'golden-kitten')
})
test('old demo state remains playable and tips use a separate budget',()=>{
  const start={...initial('lab'),added:20,earned:30,coins:10}
  delete start.goal
  const s=send(start,50)
  assert.equal(s.goal.raised,87)
  assert.equal(s.goal.last.awarded,true)
  assert.deepEqual([s.added,s.energy,s.earned,s.coins,contributed(s)],[20,25,30,10,120])
  assert.equal(openingGoal.raised,37)
  assert.deepEqual(s.history,[])
})
test('streamer goal edits apply before first tip only and carry over between rounds',()=>{
  const s=initial('lab')
  const edit=(state,key)=>transition(state,{type:'goal',key})
  assert.equal(edit(s,37),s)
  const tip=send(edit(s,75),5)
  assert.equal(edit(tip,60),tip)
  const next=transition(tip,{type:'round'})
  assert.deepEqual([next.goal.target,next.goal.raised,next.goal.last,next.owed,contributed(next)],[75,0,null,1080,0])
})
test('random tips play all four clips before repeating, even across other tiers',()=>{
  let s=initial('lab')
  const order=[]
  for(let i=0;i<16;i++){
    s=send(send(s,1),5)
    const clip=s.goal.last.clip
    assert.notEqual(clip,order.at(-1))
    order.push(clip)
    if(order.length%4===0) assert.equal(new Set(order.slice(-4)).size,4)
  }
})

test('Duo reference goal only advances once for a confirmed local tip',()=>{
  const state=send(initial('lab'),13)
  assert.deepEqual([state.goal.raised,state.goal.last.awarded,state.owed],[50,true,1096])
  assert.equal(transition(state,{type:'tip',key:state.goal.last}),state)
})
