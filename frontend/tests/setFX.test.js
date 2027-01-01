import test from 'node:test';
import assert from 'node:assert/strict';
import {allSetClips, setInbox, setGain} from '../src/shared/overlay/setFX.js';
import {updateAlertQueue} from '../src/shared/overlay/daydream.js';
import {editorTheme, sameDesign} from '../src/shared/overlay/overlayDesign.js';

const snapshot = (lifetime,...ids)=>({lifetime,completed_sets:ids.map(id=>({id,reps:5,target:5}))});

test('set alerts use their own gain, default off, and preserve editor equality',()=>{
  assert.deepEqual(editorTheme({}).setAnimations,[]);
  const design = editorTheme({setAnimations:['set-naptime','set-crown'],subVolume:0,stretcherVolume:0});
  assert.equal(setGain(design),.35);
  assert.equal(setGain({...design,setVolume:100}),1);
  assert.equal(setGain(design,true),0);
  assert.equal(setGain({...design,alertSounds:false}),0);
  for (const value of [0,-1,101,true,'35']) assert.equal(setGain({setVolume:value}),0);
  assert.ok(sameDesign(design,editorTheme(JSON.parse(JSON.stringify(design)))));
  assert.ok(!sameDesign(design,{...design,setAnimations:[]}));
});

test('ignore history, repeated frames, invalid targets, disabled events and reconnects',()=>{
  const receive = setInbox();
  const picks = ['set-naptime'];
  assert.deepEqual(receive(null,picks),[]);
  assert.deepEqual(receive(snapshot(5,'old'),picks),[]);
  assert.deepEqual(receive(snapshot(10,'b'),[]),[]);
  assert.deepEqual(receive(snapshot(10,'b'),picks),[]);
  assert.deepEqual(receive({lifetime:12,completed_sets:[{id:'c',reps:2,target:5},{id:'x',reps:1,target:0}]},picks),[]);
  const pair = receive({...snapshot(20,'old','b','c','d','d'),challenge:{done:0,target:5}},picks);
  assert.deepEqual(pair.map(x=>x.id),['set:c','set:d']);
  assert.ok(pair.every(x=>x.clip==='set-naptime'));
  assert.deepEqual(receive(undefined,picks),[]);
  assert.deepEqual(receive(snapshot(21,'c','d'),picks),[]);
  const sub = {kind:'sub',clip:'lift-off'};
  const queue = updateAlertQueue([sub],pair,['lift-off'],null,[],picks);
  assert.deepEqual(queue,[sub,...pair]);
  assert.equal(updateAlertQueue(queue,[],['lift-off'],null,[],picks),queue);
  assert.deepEqual(updateAlertQueue(queue,[],['lift-off'],null,[],[]),[sub]);
});

test('manual set previews need no reps and never advance or replace real set draws',()=>{
  const receive = setInbox(()=>0);
  const trial = {id:'same',animation:'set-naptime'};
  const first = receive({},[],trial);
  assert.deepEqual(first,[{id:'preview:same',kind:'set',preview:true,clip:'set-naptime'}]);
  assert.deepEqual(receive(snapshot(0),allSetClips,{...trial}),[]);
  const real = receive(snapshot(5,'same'),allSetClips,trial);
  assert.deepEqual(real,[{id:'set:same',kind:'set',reps:5,clip:'set-crown'}]);
  const next = {id:'new',animation:'set-hearts'};
  const fresh = receive(snapshot(5,'same'),allSetClips,next);
  const queue = updateAlertQueue([...real,...first],fresh,[],next,[],allSetClips);
  assert.deepEqual(queue,[...real,...fresh]);
  assert.equal(queue[1].clip,'set-hearts');
  assert.deepEqual(receive(snapshot(10,'b'),allSetClips,next).map(x=>x.clip),['set-blastoff']);
  assert.deepEqual(updateAlertQueue(queue,[],[],{id:'reaction'},[],allSetClips),real);
  for (const animation of ['stretcher','set-invalid','constructor','fries'])
    assert.deepEqual(receive(snapshot(10),[],{id:animation,animation}),[]);
});

test('all 16 set selections exhaust a round before repeating and avoid boundary repeats',()=>{
  for (let mask=0; mask<16; mask++) {
    const picks = allSetClips.filter((_,i)=>mask & (1<<i));
    const receive = setInbox(()=>.5);
    receive(snapshot(0),picks);
    let last;
    for (let r=0;r<4;r++) {
      const ids = Array.from({length:Math.max(picks.length,1)},(_,i)=>r+'-'+i);
      const draws = receive(snapshot((r+1)*5*ids.length,...ids),picks);
      assert.deepEqual(draws.map(x=>x.clip).sort(),[...picks].sort());
      for (const {clip} of draws) {
        if (picks.length>1) assert.notEqual(clip,last);
        last=clip;
      }
    }
  }
});
