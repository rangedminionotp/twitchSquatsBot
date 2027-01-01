import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updateAlertQueue} from '../src/shared/overlay/daydream.js';
import {activityDescription} from '../src/console/leaderboard/activity/boardActivity.js';

test('midnight takes the next slot without dropping active, queued or simultaneous rewards',()=>{
  const active={kind:'sub',clip:'fry-day'};
  const gift={kind:'gift',clip:'stretcher'};
  const bits={kind:'bits',effect:{type:'clip'}};
  const midnight={kind:'seasonal',id:'unique'};
  const sub={kind:'resub',clip:'fry-day'};
  const input=[active,gift,bits];
  const queue=updateAlertQueue(input,[sub,midnight],['fry-day'],null,['stretcher']);
  assert.deepEqual(queue,[active,midnight,gift,bits,sub]);
  assert.equal(updateAlertQueue(queue,[],['fry-day'],null,['stretcher']),queue);
  assert.deepEqual(updateAlertQueue([], [midnight,bits],[],null,[]),[midnight,bits]);
  assert.deepEqual(input,[active,gift,bits]);
});

test('system activity uses its own caption without a reward or contributor',()=>{
  assert.deepEqual(activityDescription({system:true,label:'New Year Debt Penalty'}),
    {icon:'sparkle',text:'New Year Debt Penalty'});
});
