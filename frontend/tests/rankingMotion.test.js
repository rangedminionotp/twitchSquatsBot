import assert from 'node:assert/strict';
import test from 'node:test';
import {measureRanking,moveRanking} from '../src/console/leaderboard/rankings/rankingMotion.js';

function snapshot(scores, {count=scores.length,metric='added',total}={}) {
  const animations = [];
  const rows = scores.map(([key],i)=>({
    offsetTop:i*62,
    animate:(frames,options)=>animations.push({key,frames,options}),
  }));
  const state = measureRanking({querySelectorAll:()=>rows},{
    leaders:scores.map(([key,score])=>({key,viewer:'Same name',[metric]:score})),
    summary:{supporters:count,squats:total ?? scores.reduce((sum,[,score])=>sum+score,0)},
  },metric);
  return {state,animations};
}

test('positive deltas use stable row identities and animate displaced neighbors',t=>{
  globalThis.matchMedia=()=>({matches:false});
  t.after(()=>delete globalThis.matchMedia);
  const before=snapshot([['a',10],['b',5],['c',4]]);
  const after=snapshot([['a',10],['c',9],['b',5]]);
  const changes=moveRanking(before.state,after.state,false);
  assert.deepEqual([...changes],[['c',5]]);
  assert.deepEqual(after.animations.map(({key,frames})=>[key,frames[0].transform]),
    [['c','translateY(62px)'],['b','translateY(-62px)']]);
  assert.equal(moveRanking(after.state,before.state,false).size,0);
  assert.equal(moveRanking(after.state,after.state,false).size,0);
});

test('reduced motion keeps the feeder receipt and skips movement',t=>{
  globalThis.matchMedia=()=>({matches:true});
  t.after(()=>delete globalThis.matchMedia);
  const before=snapshot([],{metric:'forgiven'});
  const after=snapshot([['a',1]],{metric:'forgiven'});
  assert.deepEqual([...moveRanking(before.state,after.state,true)],[['a',1]]);
  assert.deepEqual(after.animations,[]);
});

test('an unknown score from another page is never presented as a new contribution',()=>{
  const before=snapshot([['a',5]],{count:29,total:38});
  const after=snapshot([['b',6]],{count:29,total:48});
  assert.equal(moveRanking(before.state,after.state,false).size,0);
});

test('rotating all public keys never replays existing scores as new gains',()=>{
  const before=snapshot([['a',5],['b',1]]);
  const after=snapshot([['c',10],['d',1]]);
  assert.equal(moveRanking(before.state,after.state,false).size,0);
  assert.deepEqual(after.animations,[]);
});
