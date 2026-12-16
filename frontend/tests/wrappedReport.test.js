import test from 'node:test';
import assert from 'node:assert/strict';
import {activityGrid, calendarMonths, completedLabel, firstSquatLabel, signedCount, supportLabel} from '../src/console/wrappedReport.js';

test('heatmap aligns calendar weeks including leap day and partial weeks',()=>{
  const {days,weeks} = activityGrid(2028,{'2028-02-29':8,'2028-12-31':20});
  assert.equal(weeks,54);
  assert.equal(days.length,366);
  assert.equal(days[0].weekday,6);
  assert.equal(days[59].day,'2028-02-29');
  assert.equal(days[59].reps,8);
  assert.equal(days.at(-1).weekday,0);
  assert.equal(days.filter(day=>day.monthStart).length,12);
  assert.equal(days.reduce((sum,day)=>sum+day.reps,0),28);
  assert.equal(activityGrid(2026).days.length,365);
});

test('heatmap shades only completed reps, with distinct intensity levels',()=>{
  const {days} = activityGrid(2026,{'2026-01-02':1,'2026-01-03':10,'2026-01-04':25,'2026-01-05':50});
  assert.deepEqual(days.slice(0,5).map(day=>day.level),[0,1,2,3,4]);
});

test('active months retain their calendar names and include support-only months', () => {
  const year = Array.from({length:12}, () => ({completed:0, added:0, forgiven:0}));
  const activity = () => calendarMonths(year).filter(m => m.active).map(m => m.name);
  assert.deepEqual(activity(), []);
  year[11].completed = 1;
  assert.deepEqual(activity(), ['December']);
  year[2].added = 10;
  year[7].forgiven = 1;
  year[8].streams = 1;
  assert.deepEqual(activity(), ['March', 'August', 'September', 'December']);
  assert.equal(calendarMonths(year).length, 12);
  assert.equal(calendarMonths(year)[0].active, false);
});

test('celebrate only the first completed squat of the selected year', () => {
  assert.equal(firstSquatLabel({year:2026,completed:1}), 'First squat of the year!');
  for (const completed of [0, 2, 128]) assert.equal(firstSquatLabel({year:2027,completed}), '');
});

test('the full report signs only nonzero changes', () => {
  assert.equal(signedCount(0), '0');
  assert.equal(signedCount(0, true), '0');
  assert.equal(signedCount(10), '+10');
  assert.equal(signedCount(1, true), '−1');
});

test('share card labels use singular and plural and omit empty support counts', () => {
  assert.equal(completedLabel(1), '1 squat completed');
  assert.equal(completedLabel(1234), '1,234 squats completed');
  assert.equal(supportLabel({streams:0, contributors:0}), '');
  assert.equal(supportLabel({streams:0, contributors:1}), '1 contributor');
  assert.equal(supportLabel({streams:1, contributors:2}), '1 stream · 2 contributors');
});
