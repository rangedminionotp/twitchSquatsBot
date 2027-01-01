import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityReason,eventIcon,repLabel} from '../src/console/history/feed/activityReason.js';

test('set progress uses the recorded goal and day totals do not assume one',()=>{
  assert.equal(repLabel(10,10),'10 / 10 reps');
  assert.equal(repLabel(6,10),'6 / 10 reps');
  assert.equal(repLabel(1,10),'1 / 10 reps');
  assert.equal(repLabel(1,1),'1 / 1 rep');
  assert.equal(repLabel(1,null),'1 rep');
  assert.equal(repLabel(10),'10 reps');
});

const gift = {quantity:'5',amount:18,reason:'Every 1 → +3 · Every 5 → +3 bonus'};
const plain = {note:'',bonus:0};

test('recorded bonus overrides parsed rates and manual edits have their own icon', () => {
  assert.deepEqual(activityReason({...gift,details:{bonus:0}}),plain);
  assert.equal(activityReason({amount:30,details:{bonus:10}}).bonus,10);
  assert.equal(eventIcon({source:'manual-adjustment'}),'manual');
});

test('only earned bonuses get a badge, even when unused rules were saved', () => {
  assert.deepEqual(activityReason({...gift,quantity:'1',amount:3}),plain);
  assert.deepEqual(activityReason(gift),{note:'',bonus:3});
  assert.deepEqual(activityReason({quantity:'1000',amount:30,reason:'Every 500 → +10 · Every 1000 → +10 bonus'}),
    {note:'',bonus:10});
  assert.deepEqual(activityReason({quantity:'0.60',amount:5,reason:'Every 0.30 USD → +1 · Every 0.60 USD → +3 bonus'}),
    {note:'',bonus:3});
});

test('repeated and stacked bonuses are summed, legacy Bits bundles are not a bonus', () => {
  assert.deepEqual(activityReason({quantity:'10',amount:40,reason:gift.reason+' · Every 10 → +4 bonus · Every 20 → +9 bonus'}),
    {note:'',bonus:10});
  assert.deepEqual(activityReason({quantity:'1500',amount:45,
    reason:'Bundles first · 1000 → +30 · Every 500 → +10 · Every 1500 → +5 bonus'}),{note:'',bonus:5});
  assert.deepEqual(activityReason({quantity:'5',amount:3,reason:'Every 5 → +3 bonus'}),{note:'',bonus:3});
});

test('missing or inconsistent receipts never imply an extra reward', () => {
  assert.deepEqual(activityReason({...gift,amount:20}),plain);
  assert.deepEqual(activityReason({...gift,quantity:null}),plain);
  assert.deepEqual(activityReason({...gift,reason:'Rule details not recorded'}),plain);
});

test('a blocked fries redemption keeps its icon even with a custom title',()=>{
  const item = {source:'channel.channel_points_custom_reward_redemption.add',event:'Give a treat',amount:0};
  assert.equal(eventIcon({...item,reward_kind:'fries'}),'fries');
  assert.equal(eventIcon({...item,reward_kind:'reward'}),'ticket');
});

test('only partial forgiveness needs a caption', () => {
  assert.deepEqual(activityReason({amount:-1,reason:'Every 1 → −1'}),plain);
  assert.deepEqual(activityReason({amount:-1,reason:'Every 1 → −5 · Limited to squats owed'}),
    {note:'Limited to squats owed',bonus:0});
});

test('blocked events explain why without listing configured rules', () => {
  assert.deepEqual(activityReason({amount:0,reason:'Viewer daily limit reached (1)'}),
    {note:'Daily limit reached',bonus:0});
  assert.deepEqual(activityReason({amount:0,reason:'Below threshold · Every 500 → +10 · Every 1000 → +10 bonus'}),
    {note:'Below threshold',bonus:0});
  assert.deepEqual(activityReason({amount:0,reason:'Waiting for more events · 1 / 2'}),
    {note:'Waiting for more events · 1 / 2',bonus:0});
});
