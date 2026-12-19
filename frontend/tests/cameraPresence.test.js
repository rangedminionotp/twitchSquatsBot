import assert from 'node:assert/strict';
import test from 'node:test';
import {cameraPublishing, exchange} from '../../static/capture/feed-peer.js';

test('cloud camera checks presence without sending offers or putting the key in the URL', async t => {
  const calls = [];
  const results = [{publishing:false}, {publishing:true}, {sessions:[]}, {sessions:[{id:'peer'}]}];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.cache, 'no-store');
    assert.equal(init.headers['X-Camera-Feed-Key'], 'private');
    calls.push([url,init.method]);
    return Response.json(results.shift());
  });
  assert.equal(await cameraPublishing('private'), false);
  assert.equal(await cameraPublishing('private'), true);
  assert.equal(await cameraPublishing('private'), true); // older server
  assert.deepEqual(await exchange('private', null, 'peer'), [{id:'peer'}]);
  assert.deepEqual(calls.slice(0,3), Array(3).fill(['/api/camera-feed?presence=1','GET']));
  assert.deepEqual(calls[3], ['/api/camera-feed?id=peer','GET']);
});
