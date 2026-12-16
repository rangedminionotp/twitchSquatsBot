import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {buildDraft,savePayload,previewKinds,presetFor,accessFor,invalidPreview} from '../src/features/rewardRules/data.js';
import {quickRates} from '../src/features/rewardRules/quickRates.js';
import {rulePreview} from '../../static/cloud/rewardMath.mjs';
import {request,publicRanking} from '../../static/cloud/api.js';

const snapshot = {
  rules_revision:'first', donations:{streamlabs:{token_configured:true,unit:'1',currency:'USD',rate_enabled:true,squats:2}},
  rules:{trigger_mode:'both', sub_reps:5,sub_unit:1,gift_unit:1,gift_reps:3,bits_unit:500,bits_reps:10,
    bits_bundle_unit:1000,bits_bundle_reps:30,reward_daily_limit:5,reward_id:'a',fries_reward_id:'b',
    reward_reps:1,reward_unit:1,fries_reps:1,fries_unit:1,
    bonuses:[{kind:'streamlabs',unit:'5',reps:2,enabled:true},{kind:'gift',unit:5,reps:3,enabled:true}]},
};

test('a preview never mutates saved rules or adopts a later revision',()=>{
  const base = buildDraft(snapshot,false);
  const draft = {...base,rules:{...base.rules,gift_reps:4}};
  assert.equal(rulePreview('gift',5,draft.rules,{}).total,23);
  assert.equal(rulePreview('bits',1000,draft.rules,{}).total,30);
  assert.equal(snapshot.rules.gift_reps,3);
  const result = savePayload(base,draft);
  assert.equal(result.rules_revision,'first');
  assert.equal(result.bits_bundle_reps,0);
  assert.deepEqual(result.bonuses[1],snapshot.rules.bonuses[0]);
  assert.deepEqual(result.tip_rates,{});
  assert.equal(invalidPreview('gift',{...draft,rules:{...draft.rules,gift_unit:''}}),true);
});

test('points-only mode leaves paid rules and legacy amounts intact',()=>{
  const base=buildDraft(snapshot,true);
  const draft={...base,rules:{...base.rules,trigger_mode:'points',gift_reps:7}};
  assert.deepEqual(previewKinds(draft),['reward','fries']);
  const result=savePayload(base,draft);
  assert.equal(result.bits_bundle_reps,30);
  assert.deepEqual(result.bonuses,snapshot.rules.bonuses);
  assert.equal(result.gift_reps,3);
  assert.deepEqual(result.tip_rates,{});
});

test('only changed tip rates are sent, without credential or connection fields',()=>{
  const base=buildDraft(snapshot,true);
  const result=savePayload(base,{...base,tips:{streamlabs:{...base.tips.streamlabs,squats:7}}});
  assert.deepEqual(result.tip_rates,{streamlabs:{unit:'1',currency:'USD',rate_enabled:true,squats:7}});
});

test('Twitch status and unambiguous reward suggestions',()=>{
  assert.equal(accessFor({events_available:true,authorization:{state:'connected'}}),'authorize');
  const rewards=[{id:'a',title:'Extra squats',enabled:true},{id:'b',title:'Extra fries',enabled:true}];
  assert.equal(presetFor(rewards).fries_reward_id,'b');
  assert.equal(presetFor([...rewards,rewards[0]]),null);
});

test('quick rates only change explicitly edited amounts',()=>{
  assert.deepEqual(quickRates([{id:'gift',reps:3},{id:'bits',reps:10},{id:'fries',reps:-1},
    {id:'bonus',bonus:true,reps:5}],{gift:'5',fries:'1',bonus:'6'}),{gift_reps:5});
});

test('local reads with a null payload stay GET requests',async t=>{
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    assert.equal(options.method,undefined);
    assert.equal(options.body,undefined);
    return {ok:true,json:async()=>({})};
  });
  await request('/api/settings',null);
});

test('transport propagates conflicts and omits credentials for public ranks', async t=>{
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if (init.method) {
      assert.equal(init.headers['X-CSRF-Token'],'csrf');
      return {ok:false,status:409,json:async()=>({code:'rules_conflict',error:'Stale'})};
    }
    assert.equal(init.credentials,'omit');
    assert.equal(init.headers,undefined);
    return {ok:true,json:async()=>({total:1})};
  });
  await assert.rejects(request('/api/rules',{},'csrf'),{status:409,code:'rules_conflict'});
  assert.deepEqual(await publicRanking('/board',{year:2026}),{total:1});
});

test('presentation does not own transport and rule calculations stay pure',()=>{
  for (const directory of ['console','features/rewardRules']) {
    const folder=new URL('../src/'+directory+'/',import.meta.url);
    for (const file of readdirSync(folder).filter(name=>/\.(jsx|js)$/.test(name))) {
      const source=readFileSync(new URL(file,folder),'utf8');
      assert.doesNotMatch(source,/\bfetch\s*\(/,file);
      if (directory==='features/rewardRules' && ['quickRates.js','data.js'].includes(file)) {
        assert.doesNotMatch(source,/\b(document|window|react|request)\b/,file);
      }
    }
  }
});
