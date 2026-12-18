import test from 'node:test';
import assert from 'node:assert/strict';
import {liveEventsView, permissions} from '../../static/cloud/liveEvents.mjs';

const all = Object.values(permissions);
function status(overrides = {}) {
  return liveEventsView({
    authorization: {state: 'connected'},
    events_available: true,
    event_listener: {enabled: false, message: 'disabled'},
    event_permissions: all,
    required_event_permissions: all,
    ...overrides,
  });
}

test('unavailable servers do not offer authorization or start', () => {
  const view = status({events_available: false, event_permissions: []});
  assert.equal(view.label, 'Unavailable');
  assert.equal(view.authorize, false);
  assert.equal(view.action, null);
});

test('only permissions needed by current rules block starting', () => {
  for (const scopes of [[], all.slice(0, 2)]) {
    const view = status({event_permissions: scopes});
    assert.equal(view.count, scopes.length);
    assert.equal(view.action, null);
    assert.equal(view.authorize, true);
  }
  const subset = [permissions.permissionBits];
  assert.equal(status({event_permissions: subset, required_event_permissions: subset}).action, 'start');
  assert.equal(status({required_event_permissions: []}).action, 'rules');
  assert.equal(status().action, 'start');
  assert.equal(status().authorize, false);
});

test('only a confirmed listener broadcasts, with stop available during retries', () => {
  for (const message of ['sync_pending', 'pending_or_attention', 'service_unavailable',
    'missing_permission', 'subscription_revoked', 'unknown', 'listening']) {
    const view = status({event_listener: {enabled: true, message}});
    assert.equal(view.action, 'stop');
    assert.equal(view.tone === 'active', message === 'listening');
  }
  assert.equal(status({event_listener: {enabled: false, message: 'stopping'}}).action, null);
});

test('lost authorization overrides a stale listening confirmation', () => {
  const view = status({authorization: {state: 'reconnect_required'},
    event_listener: {enabled: true, message: 'listening'}});
  assert.equal(view.count, null);
  assert.equal(view.authorize, true);
  assert.notEqual(view.tone, 'active');
  assert.equal(view.action, 'stop');
});
