import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudQueueAction} from '../src/console/cloud/cloudConsoleData.js';

test('changing auto-start only updates the current run, including when switched off', () => {
  const run = {id:'set-7', target:10, done:1, mode:'free'};
  for (const enabled of [true, false]) {
    assert.deepEqual(cloudQueueAction(run, {action:'auto', autoContinue:enabled}, 'request'),
      ['/api/capture/auto-continue', {run_id:run.id, enabled}]);
  }
});

test('before a set starts, auto-start is passed with the new set request', () => {
  assert.deepEqual(cloudQueueAction(null, {action:'add', target:10, autoContinue:true}, 'request'),
    ['/api/capture/free', {request_id:'request', target:10, auto_continue:true}]);
});
