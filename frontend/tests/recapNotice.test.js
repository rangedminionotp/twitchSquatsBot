import test from 'node:test';
import assert from 'node:assert/strict';
import {recentRecap, matchesRecap, markRecapSeen, recapSeen} from '../src/console/history/recap/recapNotice.js';

const stream = {stream_id:'123',state:'offline',checked:1000,ended:1000};

test('only confirmed recent ends qualify, including a stream with zero reps',()=>{
  assert.equal(recentRecap({...stream,completed:0}),'123');
  assert.equal(recentRecap({...stream,checked:1900}),'123');
  for (const other of [null, {}, {state:'live'}, {state:'unavailable'}, {state:'checking'},
    {ended:null}, {checked:999}, {checked:1901}, {stream_id:null}]) {
    assert.equal(recentRecap(other && Object.keys(other).length ? {...stream,...other} : other),null);
  }
});

test('a missing, resumed or different session cannot supply the automatic card',()=>{
  const report = {id:'123',started:20,ended:1000};
  assert.ok(matchesRecap(report,'123',1000));
  assert.ok(!matchesRecap(null,'123',1000));
  assert.ok(!matchesRecap(report,'222',1000));
  assert.ok(!matchesRecap(report,'123',1200));
  assert.ok(!matchesRecap({...report,started:1100},'123',1000));
});

test('only the last shown ID is remembered per broadcaster and blocked storage is safe',t=>{
  const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{ if (old) Object.defineProperty(globalThis,'localStorage',old); else delete globalThis.localStorage; });
  const ids = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>ids.get(key),setItem:(key,id)=>ids.set(key,id),
  }});
  markRecapSeen('A','123');
  assert.equal(recapSeen('A','123'),true);
  assert.equal(recapSeen('B','123'),false);
  assert.equal(recapSeen('A','124'),false);
  markRecapSeen('A','124');
  assert.deepEqual([...ids.values()],['124']);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('blocked');}});
  markRecapSeen('A','125');
  assert.equal(recapSeen('A','125'),false);
});
