import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localBackendProxy} from '../devProxy.js';

test('forwards the local API and same-origin camera links while serving the React preview in Vite', () => {
  const target = 'http://127.0.0.1:8092';
  const proxy = localBackendProxy(target);
  const lookup = path => Object.entries(proxy).find(([route]) => new RegExp(route).test(path))?.[1];
  for (const path of ['/api/queue', '/api/camera-feed', '/camera-feed?window=1', '/camera-overlay?clean=1', '/static/capture/capture.js', '/overlay-state?_=1', '/control']) {
    assert.equal(lookup(path)?.target, target, path);
  }
  assert.equal(lookup('/api/camera-feed').changeOrigin, false);
  for (const path of ['/control/react', '/src/dev.jsx', '/@vite/client']) assert.equal(lookup(path), undefined, path);
});
