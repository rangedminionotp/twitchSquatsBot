import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityDescription,trendPath} from '../src/console/leaderboard/activity/boardActivity.js';
import {rankingQuery,rankingFilters,activityFilters,activityQuery} from '../src/console/shared/reports/historyQuery.js';
import {deviceCalendar,localDay} from '../src/console/shared/reports/activityCalendar.js';

test('device calendar follows local midnight, never the sharer or a query parameter',()=>{
  const {timezone,day} = deviceCalendar();
  assert.equal(timezone,new Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(day,localDay(timezone));
  const at = new Date('2027-01-01T01:00:00Z');
  assert.equal(localDay('Asia/Tokyo',at),'2027-01-01');
  assert.equal(localDay('America/Los_Angeles',at),'2026-12-31');
  const filters = rankingFilters('?type=activity&period=today&timezone=Asia%2FTokyo');
  assert.equal(filters.timezone,undefined);
  assert.equal(rankingQuery({...filters,timezone}),'?period=today&type=activity');
});

test('no device IANA name leaves the calendar to the server',t=>{
  t.mock.method(Intl.DateTimeFormat.prototype,'resolvedOptions',()=>({timeZone:'+03:00'}));
  assert.equal(deviceCalendar().timezone,undefined);
});

test('board activity links preserve all ranges, filters and pages without contaminating rank links',()=>{
  for (const period of ['today','last7','week','last30','month','last365','year','all',2025]) {
    const filters = {metric:'activity',period,category:'completed',offset:25,search:'A & B'};
    assert.deepEqual(rankingFilters(rankingQuery(filters)),filters);
    assert.ok(!rankingQuery({...filters,metric:'added'}).includes('category'));
  }
  assert.equal(rankingFilters('?type=activity&category=private').category,undefined);
  const dates = {day:'',month:'',start:'2025-12-30',end:'2026-01-05'};
  assert.deepEqual(activityFilters(activityQuery({dates}),[]).dates,dates);
});

test('event descriptions use actual quantities, including unknowns and partial sets',()=>{
  const label = (kind,quantity)=>activityDescription({kind,quantity}).text;
  assert.equal(label('gift',1),'Gifted 1 sub');
  assert.equal(label('gift',100),'Gifted 100 subs');
  assert.match(label('gift',null),/unavailable/);
  assert.equal(label('fries',5),'Fed the cat × 5');
  assert.equal(label('bits',500),'Cheered 500 Bits');
  assert.equal(label('tip',500),'Sent a tip');
  assert.equal(activityDescription({kind:'set',number:2,complete:true}).text,'Completed set 2');
  assert.equal(activityDescription({kind:'set',number:2,complete:false}).text,'Set 2');
  assert.match(activityDescription({kind:'set',number:1,complete:true,partial:true}).text,/Reps in range/);
});

test('trend paths handle empty, flat and negative series',()=>{
  assert.equal(trendPath([]),'');
  assert.equal(trendPath([0]),'M0.0 18.0 L96.0 18.0');
  assert.equal(trendPath([-10,0,10]),'M0.0 31.0 L48.0 17.0 L96.0 3.0');
});
