import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {readSettings, request} from '../../static/cloud/api.js';

test('a slow account read gets a fresh timeout and no overlapping requests', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const calls = [];
  t.mock.method(globalThis,'fetch',async (path,init) => {
    assert.equal(path,'/api/me');
    assert.equal(init.method,undefined);
    calls.push(init.signal);
    if (calls.length === 1) return new Promise((_,reject) =>
      init.signal.addEventListener('abort',()=>reject(init.signal.reason)));
    return Response.json({rules_revision:'latest'});
  });
  const result = readSettings('/api/me');
  t.mock.timers.tick(6000);
  await flush();
  assert.equal(calls[0].aborted,true);
  t.mock.timers.tick(599);
  assert.equal(calls.length,1);
  t.mock.timers.tick(1);
  assert.deepEqual(await result,{rules_revision:'latest'});
  assert.equal(calls.length,2);
  assert.equal(calls[1].aborted,false);
});

test('network and service failures stop after two delayed retries', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const fetch = t.mock.method(globalThis,'fetch',async () => {
    if (fetch.mock.callCount() === 1) throw new TypeError('Failed to fetch');
    return new Response('Bad gateway',{status:502});
  });
  const result = assert.rejects(readSettings('/api/rewards'),{status:502});
  await flush();
  t.mock.timers.tick(600);
  await flush();
  assert.equal(fetch.mock.callCount(),2);
  t.mock.timers.tick(1800);
  await result;
  assert.equal(fetch.mock.callCount(),3);
});

test('changing panels cancels a pending retry', async t => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis,'fetch',async () => Response.json({},{status:503}));
  const result = assert.rejects(readSettings('/api/rewards',{signal:controller.signal}),{name:'AbortError'});
  await flush();
  controller.abort();
  await result;
  assert.equal(fetch.mock.callCount(),1);
});

test('permissions, rate limits, invalid responses and writes never replay', async t => {
  let response;
  const fetch = t.mock.method(globalThis,'fetch',async () => response.clone());
  for (const [status,code] of [[401],[403],[409],[429],[503,'disabled'],[503,'limited']]) {
    response = Response.json({code},{status});
    await assert.rejects(readSettings('/api/rewards'),{status});
  }
  response = new Response('invalid');
  await assert.rejects(readSettings('/api/me'),{status:200});
  response = Response.json({},{status:503});
  await assert.rejects(request('/api/rules',{rules_revision:'first'},'csrf'),{status:503});
  assert.equal(fetch.mock.callCount(),8);
});

test('conditional reads reuse only this URL after server validation, never for writes or revoked access', async t => {
  const snapshot = {};
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    sent.push(init.headers?.['If-None-Match']);
    assert.equal(init.cache, 'no-store');
    if (sent.length === 2) return new Response(null, {status:304});
    if (sent.length === 5) return Response.json({error:'Unauthorized'}, {status:401});
    return Response.json({count:sent.length}, {headers:{ETag:'"v' + sent.length + '"'}});
  });
  const get = path => request(path, null, null, {snapshot});
  const first = await get('/a');
  assert.equal(await get('/a'), first);
  assert.equal((await get('/b')).count, 3);
  await request('/b', {}, 'csrf', {snapshot});
  await assert.rejects(get('/b'), {status:401});
  assert.deepEqual(sent, [undefined, '"v1"', undefined, undefined, '"v3"']);
});
