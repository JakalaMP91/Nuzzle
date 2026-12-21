import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserLaunchOptions } from '../scripts/browser-options.mjs';

test('browser tests default to Playwright Chromium and accept an explicit channel', () => {
  assert.deepEqual(browserLaunchOptions({}), {});
  assert.deepEqual(browserLaunchOptions({ BROWSER_CHANNEL: 'chrome' }), { channel: 'chrome' });
  assert.deepEqual(browserLaunchOptions({ BROWSER_CHANNEL: 'msedge' }), { channel: 'msedge' });
});
