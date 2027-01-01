import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activityFilters, activityQuery, rankingFilters, rankingQuery, reviewYear} from '../src/console/shared/reports/historyQuery.js';
import {canonicalDashboardHref, cloudLinks, dashboardSection, accountSettingsHref, consoleSection, consoleSectionHref, resolveRoute} from '../src/shared/navigation/navigation.js';
import cloudConsole from '../src/resourceProvider/console/CloudConsole.js';
import {cloudOverlayData, localOverlayData} from '../src/overlay/feed/data.js';
import {broadcastData, hasNewRep, newSupport, showSupporters} from '../src/overlay/broadcast/broadcastData.js';
import {progressPayload, viewerData} from '../src/viewer/data.js';
import {sessionSupportData} from '../src/console/local/data.js';
import {cloudConsoleData} from '../src/console/cloud/cloudConsoleData.js';
import {channelRewardRules, groupRewardRules} from '../src/features/rewardRules/model/channelRewards.js';

import {editableRules, bonusDraft, bonusPreview, rulePreview} from '../../static/cloud/rewardMath.mjs';
import {homeDemo} from '../../static/cloud/resourceProvider/homeDemo.js';

test('shared rankings have a dedicated public route and omit private search state', () => {
  const path = '/leaderboard/'+'a_0-'.repeat(8);
  assert.deepEqual(resolveRoute(path,'public-leaderboard'),{view:'public-leaderboard',endpoint:'/api'+path});
  assert.equal(resolveRoute(path,'cloud-console'),null);
  assert.equal(resolveRoute(path+'/activity','public-leaderboard'),null);
  const {period,metric} = rankingFilters('?viewer=Alice&period=week&type=rescuers&page=2');
  assert.equal(metric,'forgiven');
  assert.equal(rankingQuery({period,metric}),'?period=week&type=feeders');
  assert.equal(rankingFilters('?type=feeders').metric,'forgiven');
});

test('hidden tip bonuses survive edits and still count toward the saved rule limit', () => {
  const gift = {kind:'gift', unit:5, reps:3, enabled:true};
  const tip = {kind:'streamlabs', unit:'0.30', reps:2, enabled:true};
  const other = {...tip, kind:'streamelements', enabled:false};
  const draft = bonusDraft([tip, gift, other], new Set(['gift', 'bits']));
  assert.deepEqual(draft.visible, [gift]);
  assert.equal(draft.capacity, 30);
  const edited = {...gift, reps:7};
  assert.deepEqual(draft.merge([edited]), [tip, edited, other]);
  assert.deepEqual(draft.merge([]), [tip, other]);
  assert.deepEqual(channelRewardRules({bonuses:[tip, other]}), []);
  assert.ok(!homeDemo.events.some(event => event.id === 'tip'));
});

test('account navigation retains the entry point when switching sections', () => {
  const settings = path => accountSettingsHref(new URL(path, 'https://example.com'));
  assert.equal(settings('/camera'), '/dashboard/settings?from=camera');
  assert.equal(settings('/dashboard#integrations'), '/dashboard/settings?from=integrations');
  assert.equal(settings('/dashboard/history'), '/dashboard/settings?from=history');
  const back = new URL(settings('/dashboard/history/leaderboard?year=2026&type=rescuers'),'https://example.com');
  assert.equal(back.searchParams.get('from'),'leaderboard');
  assert.equal(back.searchParams.get('returnTo'),'/leaderboard?year=2026&type=rescuers');
  assert.equal(settings('/streamlabs'), '/dashboard/settings?from=integrations');
  assert.equal(settings('/history'), '/dashboard/settings?from=history');
  assert.equal(settings('/leaderboard'), '/dashboard/settings?from=leaderboard');
  assert.equal(settings('/dashboard#leaderboard'),'/dashboard/settings?from=leaderboard');
  assert.equal(settings('/dashboard'), '/dashboard/settings');
  assert.equal(settings('/account?from=viewer-rewards#reward-rules'), '/dashboard/settings?from=viewer-rewards');
});

test('Leaderboard has its own topbar entry before History on the cloud dashboard', () => {
  const {sections} = cloudConsole;
  assert.deepEqual(Object.keys(sections).slice(0,4), ['live','leaderboard','history','integrations']);
  assert.equal(consoleSectionHref('history',cloudLinks.console), '/history');
  assert.equal(consoleSection('#history',sections),'history');
  assert.equal(consoleSection('#history/leaderboard',sections),'leaderboard');
  assert.equal(consoleSection('#leaderboard',sections),'leaderboard');
  assert.equal(consoleSectionHref('leaderboard',cloudLinks.console), '/leaderboard');
  assert.equal(consoleSection('#leaderboard'),'live');
  assert.equal(consoleSection('#history/leaderboard'),'live');
  assert.equal(consoleSection('#history/other',sections),'live');
  assert.equal(consoleSection('#history'),'live');
  assert.equal(consoleSection('#live-settings',sections),'live');
});

test('dashboard paths and bookmarks resolve only under the cloud console', () => {
  for (const [page,path] of Object.entries({live:'/',history:'/history',leaderboard:'/leaderboard',
    integrations:'/streamlabs','history/wrapped':'/history/wrapped','history/recap':'/history/recap'})) {
    assert.equal(consoleSectionHref(page,cloudLinks.console),path);
    assert.equal(dashboardSection({pathname:path}),page);
    assert.equal(dashboardSection({pathname:'/dashboard',hash:'#'+page}),page);
    assert.deepEqual(resolveRoute(path,'cloud-console'),{view:'cloud-console'});
    assert.equal(resolveRoute(path),null);
  }
  assert.equal(dashboardSection({pathname:'/dashboard',hash:'#daily-reps'}),'live');
  assert.equal(consoleSectionHref('integrations'),'/control/react#integrations');
  assert.equal(resolveRoute('/dashboard/history/other','cloud-console'),null);
});

test('legacy routes use short paths and retain filters and live anchors', () => {
  for (const [old,current] of [
    ['/dashboard','/'], ['/dashboard#live','/'], ['/dashboard#settings','/#live-settings'],
    ['/dashboard#daily-reps','/#daily-reps'], ['/dashboard/streamlabs','/streamlabs'],
    ['/dashboard/history/wrapped?year=2025','/history/wrapped?year=2025'],
    ['/dashboard#history','/history'], ['/dashboard#integrations','/streamlabs'],
  ]) {
    assert.equal(canonicalDashboardHref(new URL(old,'https://example.com')),current);
    assert.equal(canonicalDashboardHref(new URL(current,'https://example.com')),current);
  }
});

test('Leaderboard preserves review years and filters, including legacy bookmarks', () => {
  const search = rankingQuery({period:2025,metric:'forgiven',search:'A #1',offset:25});
  for (const path of ['/dashboard'+search+'#leaderboard','/dashboard'+search+'#history/leaderboard',
      '/dashboard/history/leaderboard'+search,'/leaderboard'+search]) {
    const url = new URL(path,'https://example.com');
    assert.equal(dashboardSection(url),'leaderboard');
    assert.deepEqual(resolveRoute(url.pathname,'cloud-console'),{view:'cloud-console'});
    const target = canonicalDashboardHref(url);
    assert.equal(target,'/leaderboard'+search);
    assert.deepEqual(rankingFilters(new URL(target,url).search),{period:2025,metric:'forgiven',search:'A #1',offset:25});
    assert.equal(new URL(accountSettingsHref(url),url).searchParams.get('returnTo'),target);
  }
});

test('year, board, search and pagination survive copied URLs', () => {
  assert.equal(reviewYear('?year=2026'),2026);
  assert.equal(reviewYear('?year=2026oops'),null);
  assert.equal(rankingQuery({period:2026,metric:'forgiven'}),'?year=2026&type=feeders');
  for (const period of [2026,'today','week','month','year','all']) {
    const choice = {period,metric:'added',search:'A+B & 猫',offset:25};
    assert.deepEqual(rankingFilters(rankingQuery(choice)),choice);
  }
  assert.deepEqual(rankingFilters('?period=invalid&type=other&page=-1&year=2300'),
    {period:'year',metric:'added',search:'',offset:0});
});

test('activity links preserve valid date, identity and multiple event filters', () => {
  const options = [['added'],['gifts']];
  const read = query=>activityFilters(query,options);
  assert.equal(activityQuery(read('?week=2026-12-14&event=added')),'?week=2026-12-14&event=added');
  assert.deepEqual(read('?week=2026-12-15'),read(''));
  assert.equal(activityQuery(read('?viewer=MelonTart&month=2026-12')),'?viewer=MelonTart&month=2026-12');
  const filters = {viewer:'A & B',viewerRef:'ab'.repeat(12),dates:{day:'2024-02-29',month:''},filter:['gifts','added'],offset:25};
  assert.deepEqual(read(activityQuery(filters)),filters);
  assert.deepEqual(read('?day=2026-02-29&month=2026-00&viewer_ref=other&event=invalid'),read(''));
  assert.deepEqual(read('?day=2026-12-15&month=2026-12&year=2025').dates,{day:'2026-12-15',month:''});
});

test('rule preview reads edits without consuming the draft or creating events', () => {
  const rules = {gift_enabled:true, gift_unit:1, gift_reps:3,
    bonuses:[{kind:'gift', unit:5, reps:3, enabled:true}]};
  const simulate = () => rulePreview('gift', 5, rules, {});
  assert.deepEqual(simulate(), {base:15, bonus:3, total:18, limited:false, off:false});
  rules.bonuses[0].reps = 5;
  assert.equal(simulate().total, 20);
  rules.gift_enabled = false;
  assert.equal(simulate().total, 5);
  rules.bonuses[0].enabled = false;
  assert.equal(simulate().off, true);
  assert.equal(simulate().total, 0);
});

test('rule preview handles signed points, shared limits, Bits tiers and decimal tips', () => {
  const rules = {fries_enabled:true, fries_unit:1, fries_reps:1, reward_daily_limit:5,
    reward_enabled:true, reward_unit:2, reward_reps:10, bits_enabled:true, bits_unit:500,
    bits_reps:10, bits_bundle_unit:1000, bits_bundle_enabled:true, bits_bundle_reps:30, bonuses:[]};
  assert.equal(rulePreview('fries', 1, rules, {}).total, -1);
  assert.equal(rulePreview('fries', 10, rules, {}).total, -5);
  assert.equal(rulePreview('reward', 8, rules, {}).total, 20);
  assert.equal(rulePreview('reward', 8, rules, {}).limited, true);
  assert.equal(rulePreview('bits', 1500, rules, {}).total, 40);
  const tips = {streamlabs:{unit:'0.1', squats:2, rate_enabled:true}};
  assert.equal(rulePreview('streamlabs', 0.3, rules, tips).total, 6);
  const rate={streamlabs:{unit:'1',squats:2,per_tip_limit:23,daily_limit:25,rate_enabled:true}};
  const promo={bonuses:[{kind:'streamlabs',enabled:true,unit:'10',reps:5}]};
  assert.deepEqual(bonusPreview('streamlabs',10.75,promo,rate),{total:23,base:20,bonus:3,capped:true});
  rate.streamlabs.daily_limit=12;
  assert.equal(rulePreview('streamlabs',10.75,promo,rate).total,12);
});

test('the old large Cheer becomes a bonus exactly once, without changing the event total', () => {
  const legacy = {bits_unit:500, bits_reps:10, bits_enabled:true, bits_bundle_unit:1000,
    bits_bundle_reps:30, bits_bundle_enabled:true};
  const rules = editableRules(legacy);
  assert.equal(rules.bits_bundle_reps, 0);
  assert.deepEqual(rules.bonuses, [{kind:'bits', unit:1000, reps:10, enabled:true}]);
  assert.deepEqual(editableRules(rules), rules);
  assert.deepEqual(bonusPreview('bits', 1000, rules, {}), {base:20, bonus:10, total:30});
  assert.equal(bonusPreview('bits', 2000, rules, {}).total, 60);
  assert.equal(editableRules({...legacy, bits_bundle_reps:15}).bits_bundle_reps, 15);
  assert.equal(editableRules({...legacy, bits_bundle_enabled:false}).bonuses[0].enabled, false);
});

test('bonus previews stack per batch and paused rules disappear from Live control', () => {
  const rules = {gift_unit:1, gift_reps:3, gift_enabled:true, bonuses:[
    {kind:'gift', unit:5, reps:3, enabled:true}, {kind:'gift', unit:5, reps:5, enabled:false},
    {kind:'streamlabs', unit:'0.30', reps:3, enabled:true}]};
  const tips = {streamlabs:{enabled:true, rate_enabled:true, currency:'USD', unit:'0.1', squats:2}};
  assert.deepEqual(bonusPreview('gift', 5, rules, tips), {base:15, bonus:3, total:18});
  assert.deepEqual(bonusPreview('streamlabs', '0.30', rules, tips), {base:6, bonus:3, total:9});
  const [giftRows, tipRows] = groupRewardRules(channelRewardRules(rules, tips));
  assert.deepEqual(giftRows.map(row=>row.reps), [3,18]);
  assert.deepEqual(giftRows[1].payout,{base:15,bonus:3,total:18});
  assert.deepEqual(tipRows[1].payout,{base:6,bonus:3,total:9});
  rules.gift_unit = 2;
  tips.streamlabs.rate_enabled = false;
  assert.equal(bonusPreview('gift', 5, rules, tips).total, 9);
  assert.deepEqual(channelRewardRules(rules, tips).map(r => [r.kind, r.unit, r.reps]),
    [['gift',2,3], ['gift',5,3], ['donation','0.30',3]]);
});

test('channel setup lists configured reward amounts and respects paid and points modes', () => {
  const rules = {sub_reps:5, bits_unit:500, bits_reps:10, reward_id:'squats', reward_reps:2,
    fries_reward_id:'fries', fries_reps:1};
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'both'}).map(({kind,reps}) => [kind,reps]),
    [['sub',5], ['bits',10], ['points',2], ['fries',-1]]);
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'paid'}).map(rule => rule.kind), ['sub', 'bits', 'fries']);
  assert.deepEqual(channelRewardRules({...rules, trigger_mode:'points'}).map(rule => rule.kind), ['points', 'fries']);
});

test('viewer summary shows one total per Cheer while editing keeps the original rates', () => {
  const rules = {bits_unit:500, bits_reps:10, bits_bundle_unit:1000, bits_bundle_reps:30};
  const summary = values => groupRewardRules(channelRewardRules(values))[0]
    .map(({unit,reps,payout}) => [unit,reps,payout.base,payout.bonus]);
  const expected = [[500,10,10,0],[1000,30,20,10]];
  assert.deepEqual(summary(rules),expected);
  const additive = editableRules(rules);
  assert.deepEqual(summary(additive),expected);
  assert.deepEqual(groupRewardRules(channelRewardRules(additive),true)[0].map(r=>r.reps),[10,10]);
  const extras = [{kind:'bits',unit:1000,reps:2,enabled:true},
    {kind:'bits',unit:1500,reps:4,enabled:true},{kind:'bits',unit:500,reps:9,enabled:false}];
  assert.deepEqual(summary({...rules,bonuses:extras}),[[500,10,10,0],[1000,32,20,12],[1500,46,30,16]]);
  assert.deepEqual(summary({...rules,bits_enabled:false}),[[1000,30,30,0]]);
  assert.deepEqual(summary({...additive,bits_enabled:false}),[[1000,10,0,10]]);
  assert.deepEqual(summary({...rules,bits_bundle_reps:15}),[[500,10,10,0],[1000,15,15,0]]);
});

test('reward switches hide paused rules and allow a standalone larger Bits tier', () => {
  const rules = {trigger_mode:'both', sub_reps:5, gift_reps:7, bits_unit:250, bits_reps:2,
    bits_bundle_unit:750, bits_bundle_reps:9, reward_id:'order', reward_reps:3, fries_reward_id:'feed',
    fries_reps:1, sub_enabled:false, gift_enabled:false, bits_enabled:false,
    reward_enabled:false, fries_enabled:false};
  assert.deepEqual(channelRewardRules(rules), [{id:'bits-bundle', kind:'bits', unit:750, reps:9}]);
  assert.deepEqual(channelRewardRules({...rules, bits_bundle_enabled:false, fries_enabled:true}),
    [{id:'fries', kind:'fries', reps:-1}]);
  assert.deepEqual(channelRewardRules({...rules, bits_enabled:true, bits_reps:0}), []);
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
