import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contributionLabel} from '../src/console/contributionLabel.js';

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
