import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { withDashboardModelLock, ModelBusyError } from './dashboard-model-lock.ts';
const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
afterEach(() => { if (original) Object.defineProperty(globalThis, 'navigator', original); else delete globalThis.navigator; });

test('missing Web Locks fails closed without running the operation', async () => {
  Object.defineProperty(globalThis, 'navigator', {value:{},configurable:true});
  let called = false;
  await assert.rejects(withDashboardModelLock(async () => { called = true; }), ModelBusyError);
  assert.equal(called, false);
});
test('a pending operation excludes other tabs and releases its lock afterward', async () => {
  let held = false;
  Object.defineProperty(globalThis, 'navigator', {value:{locks:{request:async (_name, options, callback) => {
    assert.deepEqual(options,{ifAvailable:true});
    if (held) return callback(null);
    held = true;
    try { return await callback({}); } finally { held = false; }
  }}},configurable:true});
  let finish;
  const pending = withDashboardModelLock(() => new Promise(resolve => {finish=resolve;}));
  await assert.rejects(withDashboardModelLock(async () => 'unsafe'), ModelBusyError);
  finish('done');assert.equal(await pending,'done');
  assert.equal(await withDashboardModelLock(async () => 'released'),'released');
});
