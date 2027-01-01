import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityDayLabel,activityZoneLabel,localDay,calendarDays,dateLabel} from '../src/console/shared/reports/activityCalendar.js';

test('activity groups use relative labels, then weekdays and only include older years',()=>{
  const label = day=>activityDayLabel(day,'2026-12-17');
  assert.deepEqual(label('2026-12-17'),{primary:'Today',secondary:'Dec 17'});
  assert.deepEqual(label('2026-12-16'),{primary:'Yesterday',secondary:'Dec 16'});
  assert.deepEqual(label('2026-12-14'),{primary:'Dec 14',secondary:'Monday'});
  assert.deepEqual(label('2025-12-12'),{primary:'Dec 12, 2025',secondary:'Friday'});
});

test('activity uses the channel calendar across New Year and daylight saving transitions',()=>{
  const day = iso=>localDay('America/Los_Angeles',new Date(iso));
  assert.deepEqual(activityDayLabel(day('2027-01-01T07:59Z'),day('2027-01-01T08:00Z')),
    {primary:'Yesterday',secondary:'Dec 31'});
  assert.equal(activityDayLabel(day('2026-03-08T08:00Z'),day('2026-03-09T07:00Z')).primary,'Yesterday');
  assert.equal(activityDayLabel(day('2026-11-01T07:00Z'),day('2026-11-02T08:00Z')).primary,'Yesterday');
  assert.deepEqual(activityZoneLabel('America/Los_Angeles'),{short:'PT',full:'Pacific Time'});
  assert.equal(activityZoneLabel('America/New_York').short,'ET');
});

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
