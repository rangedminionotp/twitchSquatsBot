import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarMonths, calendarGroups, completedLabel, dayLevel, firstSquatLabel, signedCount, supportLabel, yearlyHighlights} from '../src/console/shared/reports/wrappedReport.js';

test('yearly highlights count only completed reps and keep the earliest tied date',()=>{
  const months = calendarMonths(Array.from({length:12},()=>({completed:0,added:50})));
  assert.deepEqual(yearlyHighlights(months,{}),{days:'0 days',month:'—',day:'—'});
  months[11].completed=1;
  assert.deepEqual(yearlyHighlights(months,{'2026-12-15':1}),{
    days:'1 day',month:'December · 1 rep',day:'Dec 15 · 1 rep',
  });
  months[11].completed=10;
  months[1].completed=15;
  assert.deepEqual(yearlyHighlights(months,{'2024-12-15':10,'2024-02-29':10,'2024-02-03':5,'2024-01-01':0}),{
    days:'3 days',month:'February · 15 reps',day:'Feb 29 · 10 reps',
  });
});

test('calendar groups split weeks by month and align dates Sunday through Saturday',()=>{
  const groups=calendarGroups({year:2024,daily:{'2024-02-29':35},
    daily_changes:{'2024-02-29':{added:50,forgiven:3}}});
  assert.equal(groups.length,12);
  assert.equal(groups.flatMap(m=>m.days).length,366);
  const leap=groups[1].days.at(-1);
  assert.equal(leap.label,'Thursday, Feb 29, 2024');
  assert.equal(leap.completed,'35 squats completed');
  assert.equal(leap.changes,'+50 added · −3 forgiven');
  assert.equal(leap.weekday,4);
  assert.equal(groups[2].days[0].weekday,5);
  assert.equal(groups[2].days[0].week,0);
  assert.equal(groups[2].days[0].changes,'0 added · 0 forgiven');
  const year=calendarGroups({year:2026});
  assert.equal(year.flatMap(m=>m.days).length,365);
  assert.equal(year[11].days[14].label,'Tuesday, Dec 15, 2026');
});

test('calendar shades include each upper bound from the legend',()=>{
  assert.deepEqual([0,1,10,11,25,26,50,51].map(dayLevel),[0,1,1,2,2,3,3,4]);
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
