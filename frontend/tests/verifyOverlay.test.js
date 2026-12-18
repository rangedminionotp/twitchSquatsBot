import test from 'node:test';
import assert from 'node:assert/strict';
import {differences,verifyOverlay} from '../src/console/verifyOverlay.js';

const account={user:{id:'a',owed:0,lifetime:5},daily_reps:{completed:0},
  studio:{theme:{palette:'classic',font:'system',compact:false,mascot:true,leaders:true}},
  overlay_link:{url:'https://example.test/overlay/test-key'},challenge:null};
const source={owed:0,lifetime:5,completed_periods:{today:0},challenge:null};

test('compare real zeros, paused sets, daily totals and published theme',()=>{
  assert.deepEqual(differences(account,source),[]);
  assert.deepEqual(differences(account,{...source,owed:1,completed_periods:{today:3},
    challenge:{status:'paused',done:1,target:10},theme:{...account.studio.theme,compact:true}}),
    ['owed','today','current set','saved theme']);
});

test('read-only sync check retries concurrent change and never follows external URLs',async t=>{
  const old=globalThis.location;
  globalThis.location={origin:'https://example.test'};
  t.after(()=>{globalThis.location=old;});
  const data=[account,{...source,owed:5},account,source,
    {...account,overlay_link:{url:'https://other.test/overlay/test-key'}},account];
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,opt)=>{
    assert.equal(opt.method,undefined);
    assert.equal(opt.redirect,'error');
    calls.push(url);
    return {ok:true,json:async()=>data.shift()};
  });
  assert.match(await verifyOverlay('a'),/match · 0 owed/);
  await assert.rejects(verifyOverlay('a'),/Invalid link/);
  await assert.rejects(verifyOverlay('b'),/Account changed/);
  assert.deepEqual(calls,['/api/me','/api/overlay/test-key','/api/me','/api/overlay/test-key','/api/me','/api/me']);
});
