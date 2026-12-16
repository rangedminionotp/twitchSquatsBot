import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityCalculation,activityReason,eventIcon} from '../src/console/activityReason.js';

test('gift subs, Bits and tips use the historical base and only earned bonuses', () => {
  const gift = {quantity:'5',amount:18,reason:'Every 1 → +3 · Every 5 → +3 bonus'};
  assert.deepEqual(activityCalculation(gift),{equation:'5 × 3 = 15 base',bonus:3});
  assert.deepEqual(activityCalculation({quantity:'1000',amount:30,reason:'Every 500 → +10 · Every 1000 → +10 bonus'}),
    {equation:'2 × 10 = 20 base',bonus:10});
  assert.deepEqual(activityCalculation({quantity:'0.60',amount:5,reason:'Every 0.30 USD → +1 · Every 0.60 USD → +3 bonus'}),
    {equation:'2 × 1 = 2 base',bonus:3});
  assert.equal(activityCalculation({...gift,amount:20}),null);
  assert.equal(activityCalculation({...gift,quantity:null}),null);
  assert.equal(activityCalculation({...gift,reason:'Rule details not recorded'}),null);
});

test('a blocked fries redemption keeps its icon even with a custom title',()=>{
  const item = {source:'channel.channel_points_custom_reward_redemption.add',event:'Give a treat',amount:0};
  assert.equal(eventIcon({...item,reward_kind:'fries'}),'fries');
  assert.equal(eventIcon({...item,reward_kind:'reward'}),'ticket');
});

test('fries show the redemption rule without an internal event name or receipt', () => {
  assert.deepEqual(activityReason({source:'channel.channel_points_custom_reward_redemption.add',
    id:'abc123', amount:-1, reason:'Every 1 → −1'}), {note:'', detail:'1 redemption → −1 squat'});
});

test('a zero explains the reason once and only offers extra details when available', () => {
  assert.deepEqual(activityReason({amount:0, reason:'Viewer daily limit reached (1)'}),
    {note:'Viewer daily limit reached (1)',detail:''});
  assert.deepEqual(activityReason({source:'channel.cheer', amount:0,
    reason:'Below threshold · Every 500 → +10 · Every 1000 → +10 bonus'}),
    {note:'Below threshold',detail:'500 Bits → +10 squats · 1,000 Bits → +10 bonus squats'});
});
