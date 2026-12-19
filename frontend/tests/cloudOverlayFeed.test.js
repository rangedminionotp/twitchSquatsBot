import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchCloudOverlay} from '../src/overlay/cloudOverlayFeed.js';

const endpoint = '/api/overlay/test-source';
function setup(t, fetch, streaming = true) {
  const sources = [], received = [], errors = [];
  class Source extends EventTarget {
    constructor(url) { super(); assert.equal(url, endpoint+'?heartbeat=1'); sources.push(this); }
    send(owed) { this.onmessage({data:JSON.stringify({owed})}); }
    close() { this.closed = true; }
  }
  t.mock.timers.enable({apis:['setTimeout']});
  const globals = {window:new EventTarget(), document:new EventTarget(), fetch,
    EventSource:streaming ? Source : undefined};
  const restore = [];
  for (const [key, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable:true, value});
    restore.push(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    });
  }
  const stop = watchCloudOverlay(endpoint, data => received.push(data.owed),
    (message, invalid) => errors.push({message, invalid}));
  t.after(() => {
    stop();
    for (const undo of restore) undo();
  });
  return {sources, received, errors, stop};
}

const flush = () => new Promise(resolve => setImmediate(resolve));
const snapshot = owed => ({ok:true, json:async () => ({owed})});

test('push wins over an older in-flight fallback and reconnects after a scene resumes', async t => {
  let finish;
  const {sources, received, stop} = setup(t, () => new Promise(resolve => { finish = resolve; }));
  sources[0].send(15);
  sources[0].send(14);
  sources[0].onerror();
  assert.ok(sources[0].closed);
  t.mock.timers.tick(2000);
  sources[1].send(13);
  finish(snapshot(14));
  await flush();
  document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(sources[1].closed);
  sources[1].send(99);
  sources[2].send(12);
  stop();
  window.dispatchEvent(new Event('online'));
  t.mock.timers.tick(60000);
  assert.equal(sources.length, 3);
  assert.ok(sources[2].closed);
  assert.deepEqual(received, [15,14,13,12]);
});

test('a silent stream falls back to fresh snapshots and can resume pushing', async t => {
  const {sources, received} = setup(t, async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(options.cache, 'no-store');
    return snapshot(9);
  });
  sources[0].send(10);
  t.mock.timers.tick(12000);
  await flush();
  assert.ok(sources[0].closed);
  t.mock.timers.tick(2000);
  sources[1].send(8);
  await flush();
  assert.deepEqual(received, [10,9,8]);
});

test('without EventSource a hung request times out and the next poll recovers', async t => {
  let calls = 0;
  const {received, errors} = setup(t, async (url, {signal}) => {
    if (++calls === 1) return new Promise((_, reject) => signal.addEventListener('abort', reject));
    return snapshot(7);
  }, false);
  t.mock.timers.tick(4000);
  await flush();
  assert.equal(errors[0].invalid, false);
  t.mock.timers.tick(1000);
  await flush();
  assert.deepEqual(received, [7]);
});

test('resetting the source clears the old snapshot and stops retries', t => {
  const {sources, errors} = setup(t, () => assert.fail('unexpected fetch'));
  sources[0].dispatchEvent(new Event('invalid'));
  window.dispatchEvent(new Event('online'));
  t.mock.timers.tick(60000);
  assert.equal(errors[0].invalid, true);
  assert.equal(sources.length, 1);
  assert.ok(sources[0].closed);
});

test('idle pings keep the stream open without replaying alerts', t => {
  const {sources, received} = setup(t, async () => snapshot(3));
  sources[0].send(5);
  for (let i = 0; i < 5; i++) {
    t.mock.timers.tick(5000);
    sources[0].dispatchEvent(new Event('ping'));
  }
  assert.ok(!sources[0].closed);
  assert.deepEqual(received, [5]);
  sources[0].send(4);
  assert.deepEqual(received, [5, 4]);
  t.mock.timers.tick(12001);
  assert.ok(sources[0].closed);
});

test('maintenance response pauses overlay retries for one hour', async t => {
  let requests = 0;
  const {sources,errors} = setup(t, async () => {
    requests++;
    return new Response('Paused',{status:503,headers:{'X-Exerfries-Paused':'1'}});
  });
  sources[0].onerror();
  await flush();
  window.dispatchEvent(new Event('online'));
  t.mock.timers.tick(3599000);
  assert.equal(sources.length,1);
  assert.equal(requests,1);
  assert.equal(errors.length,1);
  t.mock.timers.tick(1000);
  assert.equal(sources.length,2);
});
