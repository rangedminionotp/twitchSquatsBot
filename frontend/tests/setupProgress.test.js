import test from 'node:test';
import assert from 'node:assert/strict';
import {listenerStatus, setupProgress} from '../src/console/setup/setupProgress.js';

const ready = {
  events_available:true, event_permissions:['subs'], required_event_permissions:['subs'],
  authorization:{state:'connected'}, rules:{trigger_mode:'paid'}, studio:{overlay_confirmed:true},
  daily_reps:{limit:0,timezone:'UTC'}, overlay_link:{url:'test'}, event_listener:{enabled:true,message:'listening'},
};
test('live status follows Twitch confirmation, even if a stale message arrives after pause',()=>{
  assert.equal(listenerStatus({enabled:false,message:'listening'}),'Paused');
  assert.equal(listenerStatus({enabled:true,message:'sync_pending'}),'Connecting…');
  assert.equal(listenerStatus({enabled:true,message:'listening'}),'Listening');
  assert.equal(listenerStatus({enabled:true,message:'service_unavailable'}),'Needs attention');
});
test('advance one step at a time, including an explicit confirmation after paste',()=>{
  for (const [changes,step,count] of [
    [{event_permissions:['bits']},'authorize',0],
    [{required_event_permissions:[]},'rules',1],
    [{daily_reps:{limit:0,timezone:null}},'limit',2],
    [{studio:{}},'overlay',3],
    [{overlay_link:{}},'overlay',3],
    [{event_listener:{enabled:true,message:'sync_pending'}},'listen',4],
    [{event_listener:{enabled:false,message:'listening'}},'listen',4],
    [{event_listener:{enabled:true,message:'service_unavailable'}},'listen',4],
    [{},undefined,5],
  ]) {
    const progress=setupProgress({...ready,...changes});
    assert.equal(progress.step,step);
    assert.equal(progress.completed,count);
    assert.equal(progress.complete,count===5);
  }
});
test('later preserves the current step and does not mark the overlay confirmed',()=>{
  assert.equal(setupProgress({...ready,studio:{deferred:true}}).step,'overlay');
  assert.equal(setupProgress({...ready,studio:{deferred:true,overlay_confirmed:true}}).complete,true);
});
test('pausing keeps quick settings available without claiming to be listening',()=>{
  const paused = {...ready,studio:{setup:true,overlay_confirmed:true,deferred:false},
    event_listener:{enabled:false,message:'disabled'}};
  assert.equal(setupProgress(paused).configured,true);
  assert.equal(setupProgress(paused).listening,false);
  assert.equal(setupProgress({...paused,studio:{overlay_confirmed:true}}).configured,false);
  assert.equal(setupProgress({...paused,studio:{...paused.studio,overlay_confirmed:false}}).configured,false);
});
