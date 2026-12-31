import {submitTip} from './tipRequest.js'
import {detector} from './motion.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,transition,rules,shop} from './game.js'

test('a receipt survives round rollover even for an older saved session',()=>{
  const action={type:'tip',key:{id:'original',quantity:'13',added:26}}
  const first=transition(initial('local'),action)
  assert.equal(first.goal.raised,initial('local').goal.raised+13)
  delete first.receiptIds
  const next=transition(first,{type:'round'})
  assert.equal(transition(next,action),next)
  assert.equal(transition(next,{...action,round:first.round,key:{...action.key,id:'late'}}),next)
})
test('redeem the entire configured reward or leave both balances unchanged',()=>{
  try {
    for(const [change,fields] of [[5,{added:rules.limit-1}],[-5,{owed:1}],[-5,{forgiven:rules.limit-1}]]){
      shop.multi={name:'multiple',price:5,change}
      const s={...initial('local'),coins:15,...fields}
      assert.ok(transition(s,{type:'buy',key:'multi'})===s)
    }
  } finally {delete shop.multi}
})
test('viewer and host acknowledge results separately',()=>{
  let s=initial('local')
  for(const type of ['join','invite','reflect'])s=transition(s,{type})
  const seen=transition(s,{type:'dismiss',key:'play'})
  assert.deepEqual(seen.result,s.result)
  assert.equal(seen.resultSeen.viewer,true)
  assert.equal(transition(seen,{type:'dismiss',key:'host'}).result,null)
})

test('unregistered motion never silently falls back to marching',()=>{
  assert.throws(()=>detector('missing'),/Invalid exercise/)
})
test('persist before send and replay exactly once, even after a reload',async()=>{
  let saved=initial('local'), id=0
  const calls=[]
  const adapter={uuid:()=>String(++id),save:value=>{saved=structuredClone(value)},
    send:async(...args)=>{
      assert.equal(saved.pendingTip.event,args[3])
      calls.push(args)
      if(calls.length===1) throw Error('lost')
      return {receipt:{id:args[3],added:10,quantity:args[1]},settings:{}}
    }}
  await assert.rejects(submitTip(saved,{amount:'5',revision:1},adapter),/Retry/)
  assert.equal(transition(saved,{type:'round'}),saved)
  const result=await submitTip(saved,{amount:'50',revision:2},adapter)
  assert.deepEqual(calls[0],calls[1])
  assert.equal(id,1)
  assert.equal(result.owed,initial('local').owed+10)
  assert.equal(saved.pendingTip,undefined)
})
test('confirmed rejection releases the pending operation without affecting totals',async()=>{
  let saved=initial('local')
  const adapter={uuid:()=> 'reject',save:value=>{saved=value},
    send:async()=>{throw Object.assign(Error('Rules changed'),{rejected:true})}}
  await assert.rejects(submitTip(saved,{amount:'5',revision:1},adapter),/Rules changed/)
  assert.equal(saved.pendingTip,undefined)
  assert.equal(saved.owed,initial('local').owed)
})
