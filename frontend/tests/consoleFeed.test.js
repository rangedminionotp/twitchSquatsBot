import {test} from 'node:test';
import assert from 'node:assert/strict';
import {consoleFeed} from '../src/console/cloud/consoleFeed.js';

async function setup(t, streaming = true) {
  const streams = [];
  class Source extends EventTarget {
    constructor(url) { super(); this.url = url; streams.push(this); }
    send(data) { this.onmessage({data}); }
    close() { this.closed = true; }
  }
  t.mock.timers.enable({apis:['Date','setInterval']});
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  if (streaming) window.EventSource = Source;
  const state = {streams, reads:0, beats:0, busy:false, tag:'a'};
  const stop = consoleFeed({
    url:'/api/me/events?overlay=1', refresh:() => { state.reads++; return state.pause; }, tag:() => state.tag,
    heartbeat:() => state.beats++, busy:() => state.busy,
  });
  t.after(() => { stop(); delete globalThis.document; delete globalThis.window; });
  state.tick = async () => { t.mock.timers.tick(2500); await Promise.resolve(); };
  return state;
}

test('idle console refreshes once per minute and immediately on changes', async t => {
  const s = await setup(t);
  const [stream] = s.streams;
  assert.equal(stream.url, '/api/me/events?overlay=1');
  stream.send('a');
  for (let i=0;i<24;i++) { stream.send('.'); await s.tick(); }
  assert.equal(s.reads, 2);
  assert.equal(s.beats, 25);
  stream.send('b');
  assert.equal(s.reads, 3);
  s.tag = 'b';
  await s.tick();
  s.busy = true;
  stream.send('c');
  assert.equal(s.reads, 3);
  s.busy = false;
  stream.send('.');
  assert.equal(s.reads, 4);
});

test('hidden console releases its slot and ignores stale events', async t => {
  const s = await setup(t);
  const [first] = s.streams;
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(first.closed);
  await s.tick();
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  await s.tick();
  first.send('ignored');
  assert.equal(s.streams.length, 2);
  assert.equal(s.reads, 3);
  s.streams[1].dispatchEvent(new Event('invalid'));
  assert.equal(s.reads, 4);
  assert.ok(s.streams[1].closed);
});

test('stalled connection and failed reconnects fall back to conditional reads', async t => {
  const s = await setup(t);
  s.streams[0].send('a');
  for (let i=0;i<3;i++) await s.tick();
  assert.ok(s.streams[0].closed);
  assert.equal(s.reads, 2);
  await s.tick();
  await s.tick();
  assert.equal(s.reads, 4);
  assert.equal(s.streams.length, 2);
  s.streams[1].onerror();
  assert.ok(s.streams[1].closed);
  await Promise.resolve();
  await s.tick();
  assert.equal(s.reads, 6);
  assert.equal(s.streams.length, 2);
});

test('without EventSource polling continues and focus refreshes identity', async t => {
  const s = await setup(t, false);
  await s.tick();
  window.dispatchEvent(new Event('focus'));
  assert.equal(s.reads, 3);
});

test('a bandwidth pause stops polling, focus reads and stream retries', async t => {
  const s = await setup(t);
  s.pause = 3600000;
  s.streams[0].onerror();
  await Promise.resolve();
  await s.tick();
  window.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(3500000);
  assert.equal(s.streams.length, 1);
  assert.equal(s.reads, 2);
  s.pause = 0;
  t.mock.timers.tick(100000);
  assert.equal(s.streams.length, 2);
  assert.equal(s.reads, 3);
});
