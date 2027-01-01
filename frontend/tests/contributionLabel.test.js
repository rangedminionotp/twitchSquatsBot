import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contributionLabel} from '../src/console/shared/reports/contributionLabel.js';

test('contribution labels count original units independently of the score',()=>{
  const label = (kind,quantity)=>contributionLabel({kind,quantity,squats:30}).text;
  assert.equal(label('gift',1),'1 gift sub');
  assert.equal(label('gift',5),'5 gift subs');
  assert.equal(label('sub',5),'5 subs');
  assert.equal(label('bits',1000),'1,000 Bits');
  assert.equal(label('points',5),'5 Channel Points redemptions');
  assert.equal(label('fries',1),'Feed the cat · 1 redemption');
  assert.equal(label('fries',12),'Feed the cat · 12 redemptions');
  assert.equal(label('tip',2),'2 tips');
  assert.equal(label('gift',null),'Gift subs · Quantity unavailable');
  assert.equal(label('bits',null),'Bits · Quantity unavailable');
});

test('subscription tenure describes the latest event, independent of credited units',()=>{
  const label = (months,kind='sub')=>contributionLabel({kind,quantity:1,months}).text;
  assert.equal(label(1),'1 sub · 1 month subscribed');
  assert.equal(label(5),'1 sub · 5 months subscribed');
  assert.equal(label(0),'1 sub');
  assert.equal(label(null),'1 sub');
  assert.equal(label(7,'gift'),'1 gift sub');
});
