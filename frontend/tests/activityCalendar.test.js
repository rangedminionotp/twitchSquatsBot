import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localDay,calendarDays,dateLabel} from '../src/console/activityCalendar.js';

test('labels distinguish day, whole month, leaderboard year and no filter',()=>{
  assert.equal(dateLabel({year:2026,month:'',day:''}),'2026');
  assert.equal(dateLabel({day:'',month:''}),'All dates');
  assert.equal(dateLabel({day:'2026-12-15'}),'Dec 15, 2026');
  assert.equal(dateLabel({week:'2026-12-14'}),'Dec 14–20');
  assert.equal(dateLabel({week:'2026-12-28'}),'Dec 28–Jan 3');
  assert.equal(dateLabel({month:'2026-12'}),'December 2026');
});

test('calendar starts Sunday and includes leap days and sixth rows',()=>{
  assert.deepEqual(calendarDays(2026,12).slice(0,4),[null,null,1,2]);
  assert.equal(calendarDays(2024,2).at(-1),29);
  assert.equal(calendarDays(2026,2).length,28);
  assert.equal(calendarDays(2026,8).length,37);
});

test('shortcuts use the channel day even across a year boundary',()=>{
  const now = new Date('2027-01-01T07:59:59Z');
  assert.equal(localDay('America/Los_Angeles',now),'2026-12-31');
  assert.equal(localDay('Asia/Tokyo',now),'2027-01-01');
});
