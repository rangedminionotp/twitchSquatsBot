import {test} from 'node:test';
import assert from 'node:assert/strict';
import {consoleSection, resolveRoute} from '../src/navigation.js';
import {cloudOverlayData, localOverlayData} from '../src/overlay/data.js';
import {broadcastData, hasNewRep, newSupport, showSupporters} from '../src/overlay/broadcastData.js';
import {progressPayload, viewerData} from '../src/viewer/data.js';
import {sessionSupportData} from '../src/console/data.js';
import {channelRewardRules, cloudConsoleData} from '../src/console/cloudConsoleData.js';

test('channel setup lists configured reward amounts and respects paid and points modes', () => {
  const rules = {sub_reps:5, bits_unit:500, bits_reps:10, reward_id:'squats', reward_reps:2,
    fries_reward_id:'fries', fries_reps:1};
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'both'}).map(({kind,reps}) => [kind,reps]),
    [['sub',5], ['bits',10], ['points',2], ['fries',-1]]);
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'paid'}).map(rule => rule.kind), ['sub', 'bits', 'fries']);
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'points'}).map(rule => rule.kind), ['points', 'fries']);
});

test('uses broadcaster sets instead of pending reward entries in cloud live control', () => {
  const snapshot = {user:{}, challenge:null, queue:[{seq:1, target:1}], stream:{},
    rules:{trigger_mode:'both'}, can_edit_set_target:true};
  assert.equal(cloudConsoleData(snapshot).current, null);
  assert.deepEqual(cloudConsoleData(snapshot).upcoming, []);
  const existing = {id:'run', seq:1, mode:'queue', done:0, target:1, status:'active'};
  assert.equal(cloudConsoleData({...snapshot, challenge:existing}).current, existing);
});

test('preserves broadcast routes and configured aliases', () => {
  assert.deepEqual(resolveRoute('/overlay/'), {view:'overlay', leaderboard:'always'});
  assert.equal(resolveRoute('/overlay', undefined, '?leaderboard=auto').leaderboard, 'auto');
  assert.equal(resolveRoute('/overlay', undefined, '?leaderboard=always').leaderboard, 'always');
  assert.equal(resolveRoute('/overlay', undefined, '?leaderboard=off').leaderboard, 'off');
  assert.equal(resolveRoute('/overlay', undefined, '?view=cat').panel, 'cat');
  assert.equal(resolveRoute('/overlay', undefined, '?view=leaderboard').panel, 'leaderboard');
  assert.equal(resolveRoute('/custom', 'local-overlay').view, 'overlay');
  assert.equal(resolveRoute('/overlay-key').background, '#00ff00');
  assert.equal(resolveRoute('/overlay-magenta-key').background, '#ff00ff');
  assert.deepEqual(resolveRoute('/overlay/test-token'), {view:'cloud-overlay', endpoint:'/api/overlay/test-token'});
  assert.equal(resolveRoute('/privacy').view, 'privacy');
  assert.equal(resolveRoute('/control'), null);
  assert.deepEqual(resolveRoute('/dashboard', 'cloud-console'), {view:'cloud-console'});
  assert.equal(resolveRoute('/dashboard'), null);
  assert.equal(resolveRoute('/viewer').view, 'viewer');
  assert.equal(consoleSection('#rewards'), 'rewards');
  assert.equal(consoleSection('#unknown'), 'live');
});

test('broadcast overlay shows queue progress and alerts only for live changes', () => {
  const baseline = {stream_id:'a', support_count:3};
  const event = {viewer:'Cole', added:10};
  assert.equal(newSupport(null, baseline), null);
  assert.equal(newSupport(baseline, {...baseline, latest_support:event}), null);
  assert.equal(newSupport(baseline, {stream_id:'b', support_count:4, latest_support:event}), null);
  assert.equal(newSupport(baseline, {...baseline, support_count:4, latest_support:event}), event);
  assert.deepEqual(broadcastData({current_set:{done:2,target:3}}).fill, [100,100,0]);
  assert.equal(broadcastData({mode:'paused', current_set:{done:2,target:3}}).mode, 'paused');
  assert.deepEqual(broadcastData({mode:'counting', current_set:{done:0,target:5}}, {done:3,target:3}).fill, [100,100,100]);
  assert.equal(broadcastData({stream_status:'offline', completed_squats:9}).completed, null);
  assert.equal(showSupporters('auto', false, null), false);
  assert.equal(showSupporters('auto', true, null), true);
  assert.equal(showSupporters('always', false, null), true);
  assert.equal(showSupporters('off', true, event), false);
});

test('overlay mascot reacts to a confirmed increase in the active set', () => {
  const before = {mode:'counting', current_set:{id:'first', done:2}};
  const after = {mode:'counting', current_set:{id:'first', done:3}};
  assert.equal(hasNewRep(before, after), true);
  assert.equal(hasNewRep(null, after), false);
  assert.equal(hasNewRep(after, before), false);
  assert.equal(hasNewRep(after, after), false);
  assert.equal(hasNewRep(before, {...after, mode:'paused'}), false);
  assert.equal(hasNewRep(before, {...after, current_set:{id:'second', done:3}}), false);
});

test('standby overlay keeps the latest stream results and defaults support to zero', () => {
  const startup = broadcastData({stream_status:'unknown', stream_id:'last', completed_squats:14, last_stream_completed:8});
  assert.equal(startup.last, 14);
  assert.equal(startup.completed, null);
  assert.equal(startup.added, 0);
  const live = broadcastData({stream_status:'live', stream_id:'current', completed_squats:0, last_stream_completed:14, session_added:25});
  assert.equal(live.last, 14);
  assert.equal(live.completed, 0);
  assert.equal(live.added, 25);
  assert.equal(broadcastData({stream_status:'offline', completed_squats:0}).last, undefined);
});

test('viewer submission preserves cumulative sequence and elapsed time', () => {
  const run = {id:'run-1', accepted:3, seq:9, target:20};
  assert.deepEqual(progressPayload(run, 1200, 500, 900), {run_id:'run-1', sequence:10, count:4, elapsed_ms:1600});
  const data = viewerData({mode:'paused', run, optimistic:4, community:{community_total:120, today:100, daily_limit:100, remaining_today:0}});
  assert.equal(data.count, 4);
  assert.equal(data.cap, true);
  assert.equal(data.dailyPercent, 100);
});

test('formats local progress and cloud stream totals', () => {
  const complete = localOverlayData({status:'complete', squat_count:11, squat_target:10, user_name:'Viewer'}, true);
  assert.equal(complete.percent, 100);
  assert.equal(complete.pill, 'Unlocked');
  assert.equal(cloudOverlayData({owed:0, stream:{state:'live', completed:0}}).completed, 0);
  assert.equal(cloudOverlayData({stream:{state:'unavailable'}}).completed, '—');
});

test('support leaderboard groups and ranks the supplied stream records', () => {
  const stats = {session_added:30, session_support:[
    {viewer:'Tipper', kind:'streamlabs', quantity:'5.00', currency:'USD', added:5},
    {viewer:'Lifter', kind:'subs', quantity:1, added:5},
    {viewer:'Lifter', kind:'gift_subs', quantity:2, added:10},
    {viewer:'lifter', kind:'bits', quantity:500, added:10},
  ]};
  const {added, viewers} = sessionSupportData(stats);
  assert.equal(added, 30);
  assert.deepEqual(viewers.map(viewer => [viewer.viewer, viewer.added]), [['Lifter', 25], ['Tipper', 5]]);
  assert.deepEqual(viewers.flatMap(viewer => viewer.events.map(row => row.label)), ['1 sub', '2 gift subs', '500 Bits', '$5.00 donation']);
  assert.deepEqual(viewers.filter(viewer => viewer.topSupporter).map(viewer => viewer.viewer), ['Lifter']);
  assert.equal(new Set(viewers.flatMap(viewer => viewer.events.map(row => row.iconPath))).size, 4);
  assert.equal(stats.session_support[0].viewer, 'Tipper');
  assert.deepEqual(sessionSupportData({session_added:0, session_support:[]}), {added:0, viewers:[]});
});
