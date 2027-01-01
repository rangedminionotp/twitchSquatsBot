import {test} from 'node:test';
import assert from 'node:assert/strict';
import {counterSetup, pairingState} from '../src/console/counter/counterSetup.js';

test('only a pairing attempt changes the idle cat, and pairing outranks stale local results', () => {
  assert.deepEqual(pairingState(false,{}), {cat:'idle'});
  assert.deepEqual(pairingState(false,{pending:true}), {cat:'pairing',message:'pairing'});
  assert.deepEqual(pairingState(false,{code:'active'}), {cat:'pairing',message:'waiting'});
  for (const error of ['expired','failed']) {
    assert.deepEqual(pairingState(false,{error}), {cat:'retry',message:error});
    assert.deepEqual(pairingState(true,{error}), {cat:'paired'});
  }
  assert.deepEqual(pairingState(true,{code:'active'}), {cat:'paired'});
});

test('download offers pairing without claiming the PC is connected', () => {
  const snapshot = {desktop:{paired:false}};
  assert.deepEqual(counterSetup(snapshot), {step:1,pc:'missing',sync:null});
  assert.deepEqual(counterSetup(snapshot,true), {step:2,pc:'missing',sync:null});
  snapshot.desktop = {paired:true, enabled:false};
  assert.deepEqual(counterSetup(snapshot), {step:3,pc:'paired',sync:'paused'});
  snapshot.desktop.online = true;
  assert.deepEqual(counterSetup(snapshot), {step:3,pc:'online',sync:'paused'});
});

test('collapse on opt-in and report actual readiness and blockers', () => {
  const snapshot = {desktop:{paired:true, enabled:true}, daily_reps:{}, stream:{}, challenge:{}};
  assert.deepEqual(counterSetup(snapshot), {step:null,pc:'paired',sync:'limit'});
  const status = () => counterSetup(snapshot).sync;
  snapshot.daily_reps.limit = 100;
  assert.equal(status(),'reached');
  snapshot.daily_reps.remaining = 5;
  assert.equal(status(),'waiting');
  snapshot.stream.state = 'live';
  snapshot.desktop.ready = true;
  assert.equal(status(),'offline');
  snapshot.desktop.online = true;
  assert.equal(status(),'live');
  snapshot.challenge.status = 'paused';
  assert.equal(status(),'setPaused');
  snapshot.desktop.enabled = false;
  assert.equal(counterSetup(snapshot).step,3);
});
