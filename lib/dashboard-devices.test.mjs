import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceStatus, duration, numeric } from './dashboard-devices.ts';

const states = values => Object.entries(values).map(([key, state]) => ({ entity_id: `sensor.${key}`, state }));
const machine = (kind, ...keys) => ({ id: 'x', kind, name: 'Test', room: 'r', icon: 'washer', position: [0, 0, 0], entities: Object.fromEntries(keys.map(key => [key, `sensor.${key}`])) });
const washer = machine('laundry', 'state', 'phase', 'program', 'remaining', 'progress'), coffee = machine('coffee', 'current', 'target');

test('a running machine shows phase, remaining time and progress', () => {
  const status = deviceStatus(washer, states({ state: 'running', phase: 'Spülen', program: 'Baumwolle', remaining: '33.4', progress: '61' }), new Date(2026, 0, 1, 12, 0));
  assert.deepEqual([status.active, status.label, status.badge, status.progress], [true, 'Läuft', '34 min', 61]);
  assert.deepEqual(status.details, ['Spülen', 'Baumwolle', 'fertig gegen 12:33']);
});
test('an idle machine hides stale values and unknown readings are not invented', () => {
  assert.deepEqual(deviceStatus(washer, states({ state: 'off', phase: 'Spülen', remaining: '12', progress: '0' })), { known: true, active: false, attention: false, label: 'Aus', details: [], progress: null, badge: null });
  const running = deviceStatus(washer, states({ state: 'running', phase: 'unknown', remaining: 'unknown', progress: 'unavailable' }));
  assert.deepEqual([running.details, running.badge, running.progress], [[], null, null]);
  assert.equal(deviceStatus(washer, states({ state: 'finished' })).attention, true);
  for (const value of [null, [], states({ state: 'unavailable' }), states({ state: 'unknown' })]) assert.equal(deviceStatus(washer, value).label, 'Nicht verfügbar');
});
test('coffee machine is on standby at target zero and shows heating, readiness and profile', () => {
  assert.equal(deviceStatus(coffee, states({ current: '47.8', target: '0.0' })).label, 'Standby');
  const heating = deviceStatus(coffee, states({ current: '56.5', target: '93' })); assert.deepEqual([heating.label, heating.badge, heating.progress], ['Heizt auf', '57 °C', 50]);
  assert.equal(deviceStatus(coffee, states({ current: '92.6', target: '93' })).label, 'Bereit');
  const full = machine('coffee', 'current', 'target', 'mode', 'profile');
  assert.equal(deviceStatus(full, states({ mode: 'Standby', current: '40', target: '93' })).active, false);
  assert.deepEqual(deviceStatus(full, states({ mode: 'Brew', current: '93', target: '93', profile: 'Test 9 bar' })).details, ['93,0 °C von 93,0 °C', 'Test 9 bar']);
  assert.equal(deviceStatus(coffee, states({ current: '40', target: 'unavailable' })).known, false);
});
test('durations and numbers', () => { assert.deepEqual([duration(.2), duration(59.5), duration(75)], ['1 min', '1 h', '1 h 15 min']); assert.equal(numeric(states({ a: 'abc' }), 'sensor.a'), null); });
test('speakers show the track only while something is loaded, coffee names special modes', () => {
  const box = { ...machine('speaker'), entities: { player: 'media_player.x' } }, player = (state, media = { can: [] }) => [{ entity_id: 'media_player.x', state, media }];
  assert.deepEqual(deviceStatus(box, player('playing', { title: 'Lied', artist: 'Band', can: [] })).details, ['Lied', 'Band']);
  assert.deepEqual(deviceStatus(box, player('playing', { source: 'Line In', can: [] })).details, ['Line In']);
  assert.deepEqual([deviceStatus(box, player('off', { title: 'Alt', can: [] })).details, deviceStatus(box, player('off')).label, deviceStatus(box, player('unavailable')).known], [[], 'Aus', false]);
  assert.equal(deviceStatus(machine('coffee', 'current', 'target', 'mode', 'profile'), states({ mode: 'Steam', current: '140', target: '140', profile: 'P' })).details[1], 'Dampf');
});
