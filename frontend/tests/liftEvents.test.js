import test from 'node:test';
import assert from 'node:assert/strict';
import {liftEvents} from '../src/console/live/mascot/liftEvents.js';

test('loading, repeat polls, stopping early and changing debt do not celebrate',()=>{
  const current = {reps:12,completed:7};
  assert.deepEqual(liftEvents(null,current),[]);
  assert.deepEqual(liftEvents(current,{...current,owed:99,active:false}),[]);
  assert.deepEqual(liftEvents(current,{...current,reps:13,active:false}),['rep']);
  assert.deepEqual(liftEvents(current,{reps:0,completed:null}),[]);
});

test('grouped reps play once each and the last rep precedes the celebration even after auto-advance',()=>{
  const prev = {reps:8,completed:null};
  const done = {reps:10,completed:42};
  assert.deepEqual(liftEvents(prev,done),['rep','rep','complete']);
  assert.deepEqual(liftEvents(done,done),[]);
  assert.deepEqual(liftEvents(done,{...done,reps:11}),['rep']);
  assert.deepEqual(liftEvents(done,{reps:12,completed:43}),['rep','rep','complete']);
  assert.deepEqual(liftEvents(done,{reps:1000,completed:60}),['rep','complete']);
});
