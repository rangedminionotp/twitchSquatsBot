import test from 'node:test';
import assert from 'node:assert/strict';
import {alertVideo, subscriptionInbox, daydreamEnabled, subClips} from '../src/overlay/daydream.js';
import {editorTheme, simulatedOverlay, stretcherTrial} from '../src/console/overlayDesign.js';

test('only Stretcher has sound, with silent dashboards and isolated manual trials',()=>{
  assert.equal(editorTheme({}).stretcherSound,'mochi');
  assert.equal(alertVideo('stretcher'),'/assets/stretcher-mochi.webm');
  assert.equal(alertVideo('stretcher','arcade',true,true),'/assets/stretcher-arcade.webm');
  assert.equal(alertVideo('stretcher','mochi',true,false),null);
  assert.equal(alertVideo('stretcher','off'),null);
  assert.equal(alertVideo('stretcher','unknown'),null);
  for (const clip of Object.keys(subClips)) assert.equal(alertVideo(clip,'mochi'),null);
});

test('daydream respects old muted themes, explicit choices and no companion',()=>{
  for (const preference of ['off','fries','both','surprise']) {
    const enabled = ['both','surprise'].includes(preference);
    assert.equal(daydreamEnabled({},preference),enabled);
    assert.equal(editorTheme({},preference).peachyDaydream,enabled);
    assert.equal(daydreamEnabled({peachyDaydream:!enabled},preference),!enabled);
    assert.equal(daydreamEnabled({mascot:false,peachyDaydream:true},preference),false);
  }
});

test('successive snapshots, duplicates and reconnects play each sub once in order',()=>{
  const receive = subscriptionInbox();
  const a={id:'1',kind:'sub',added:0}, b={id:'2',kind:'resub',added:7};
  const batch = receive([a,a,b,{...a,id:'3',kind:'gift'}]);
  assert.deepEqual(batch.map(({clip,...item})=>item),[a,b]);
  assert.notEqual(batch[0].clip,batch[1].clip);
  assert.deepEqual(receive(),[]);
  assert.deepEqual(receive([b,a]),[]);
  assert.deepEqual(receive([{...b,id:'4',added:-1}]),[]);
});

test('subs and resubs exhaust every clip before repeating, even across cycle boundaries',()=>{
  for (const random of [()=>0,()=>0.9999,Math.random]) {
    const receive = subscriptionInbox(random);
    const expected = ['extra-life','fry-day','lift-off','peachy-daydream'];
    let last;
    for (let i=0;i<50;i++) {
      const cycle = [];
      for (const kind of ['sub','resub','resub','sub']) {
        const id = i+'-'+cycle.length;
        const sub = {id,kind,added:7};
        const gift = {id:'gift-'+id,kind:'gift',quantity:5,added:28};
        const result = receive([sub,gift,sub,gift]);
        assert.equal(result.length,2);
        assert.equal(result[1].clip,'stretcher');
        assert.notEqual(result[0].clip,last);
        last = result[0].clip;
        cycle.push(last);
      }
      assert.deepEqual(cycle.sort(),expected);
    }
  }
});

test('threshold counts gifts, ignores small gifts and does not replay muted alerts',()=>{
  const receive = subscriptionInbox();
  const gift = {id:'one',kind:'gift',quantity:4,added:200};
  assert.deepEqual(receive([gift,{...gift,id:'two',quantity:1}]),[]);
  assert.equal(receive([{...gift,id:'three',quantity:8,added:0}])[0].clip,'stretcher');
  const muted = [{...gift,id:'four',quantity:5},{id:'five',kind:'sub',added:1}];
  assert.deepEqual(receive(muted,false),[]);
  assert.deepEqual(receive(muted),[]);
});

test('stretcher trial uses configured rates and bonus without changing the source',()=>{
  const rules = {gift_unit:1,gift_reps:5,bonuses:[{kind:'gift',unit:5,reps:3,enabled:true}]};
  const state = Object.freeze({owed:10});
  const trial = {...stretcherTrial(rules),id:'preview',clip:'stretcher',daydream:true};
  assert.deepEqual(simulatedOverlay(state,trial).preview.daydream,
    {id:'preview',kind:'gift',quantity:5,added:28,viewer:'Preview',clip:'stretcher'});
  assert.equal(stretcherTrial({...rules,gift_enabled:false}).delta,3);
  assert.equal(stretcherTrial({...rules,trigger_mode:'points'}).delta,0);
  assert.equal(state.owed,10);
});

test('daydream trial is local, reversible and works without a source',()=>{
  const state=Object.freeze({owed:14,subscriptions:[{id:'live'}]});
  const trial={id:'local',kind:'sub',delta:7,daydream:true,clip:'lift-off'};
  const snapshot=simulatedOverlay(state,trial);
  assert.deepEqual(snapshot.preview.daydream,{id:'local',kind:'sub',viewer:'Preview',added:7,clip:'lift-off'});
  assert.equal(snapshot.owed,21);
  assert.equal(simulatedOverlay(null,trial).preview.daydream.added,7);
  assert.equal(simulatedOverlay(state,null).owed,14);
  assert.equal(simulatedOverlay(state,{...trial,daydream:false}).preview.daydream,undefined);
});
