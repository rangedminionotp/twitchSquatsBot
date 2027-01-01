import test from 'node:test';
import assert from 'node:assert/strict';
import {differences,overlayPath,overlayStatus} from '../src/studio/preview/verifyOverlay.js';
import {simulatedOverlay} from '../src/shared/overlay/overlayDesign.js';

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

test('only valid same-origin overlay links can start the preview feed',()=>{
  const origin='https://example.test';
  assert.equal(overlayPath(account.overlay_link.url,origin),'/overlay/test-key');
  for (const link of ['https://other.test/overlay/test-key','/api/me','/overlay/','/overlay/a/b','http://[',null])
    assert.equal(overlayPath(link,origin),null);
});

test('status compares the saved overlay independently of preview edits and test events',()=>{
  const feed={state:source};
  assert.equal(overlayStatus(account,feed),'synced');
  assert.equal(overlayStatus(account,feed,{dirty:true}),'draft');
  assert.equal(overlayStatus(account,feed,{dirty:true,saving:true}),'saving');
  const preview=simulatedOverlay(source,{kind:'bits',id:'test',delta:10});
  assert.equal(preview.owed,10);
  assert.equal(overlayStatus(account,feed),'synced');
});

test('link, connection and freshness failures cannot report a synced overlay',()=>{
  assert.equal(overlayStatus({...account,overlay_link:{}},{}),'unlinked');
  assert.equal(overlayStatus({...account,overlay_link:{legacy:true}},{}),'unverified');
  assert.equal(overlayStatus(account,{invalid:true,error:'reset'}),'invalid');
  assert.equal(overlayStatus(account,{}),'checking');
  assert.equal(overlayStatus(account,{state:source,error:'offline'}),'reconnecting');
  assert.equal(overlayStatus(account,{state:source},{stale:true}),'reconnecting');
});

test('allow feed lag before warning and recover when the saved values match',()=>{
  for (const change of [{owed:2},{lifetime:6},{completed_periods:{today:1}},{challenge:{target:1}},
    {theme:{...account.studio.theme,cat:'lift'}},{animation:'off'}]) {
    const feed={state:{...source,...change}};
    assert.equal(overlayStatus(account,feed),'checking');
    assert.equal(overlayStatus(account,feed,{delayed:true}),'mismatch');
    assert.equal(overlayStatus(account,{state:source},{delayed:true}),'synced');
  }
});
