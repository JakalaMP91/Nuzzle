import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCoffeeControl } from './home-assistant-coffee.ts';
import { handleHomeAssistantStates } from './home-assistant.ts';
import { coffeeControls, deviceStatus } from './dashboard-devices.ts';

const identity = async () => 'user@example.test', all = ['select.k_mode', 'select.k_profile', 'button.k_start_brew', 'button.k_stop_brew'];
const config = { APP_CONTROL_ORIGIN: 'https://app.example', HA_TRUSTED_ORIGIN: 'http://ha.internal', HA_ENABLED: 'true', HA_URL: 'http://ha.internal', HA_TOKEN: 'test-token', HA_ALLOWED_ENTITIES: ['sensor.k_status', ...all].join(','), HA_CONTROL_COFFEE: all.join(','), HA_CONTROL_USERS: 'user@example.test' };
const req = (body, origin = 'https://app.example') => new Request('https://app.example/api/home-assistant/coffee', { method: 'POST', headers: { origin, host: 'app.example', 'content-type': 'application/json' }, body: JSON.stringify(body) });
const start = { machine: 'k', action: 'start', mode: 'Brew', profile: 'Turbo' };
function machine(state = {}, react = () => {}) {
  const now = { 'sensor.k_status': 'Idle', 'select.k_mode': 'Brew', 'select.k_profile': 'Turbo', ...state }, posts = [];
  return { now, posts, HA_VPC: { fetch: async (url, init) => {
    if (init.method === 'POST') { const body = JSON.parse(init.body); posts.push([new URL(url).pathname, body]); react(now, body); return Response.json([]); }
    const id = url.split('/').at(-1); return now[id] === undefined ? new Response(null, { status: 404 }) : Response.json({ entity_id: id, state: now[id], attributes: id === 'select.k_profile' ? { options: ['Klassik', 'Turbo', '[Utility] Descale'] } : {} });
  } } };
}
const run = (body, box, who = identity) => handleCoffeeControl(req(body), { ...config, HA_VPC: box.HA_VPC }, who);

test('mode, profile, start and stop use exactly one matching service call', async () => {
  for (const [body, state, react, call] of [
    [{ machine: 'k', action: 'mode', mode: 'Steam' }, {}, (now, { option }) => { now['select.k_mode'] = option; }, ['/api/services/select/select_option', { entity_id: 'select.k_mode', option: 'Steam' }]],
    [{ machine: 'k', action: 'profile', profile: 'Klassik' }, {}, (now, { option }) => { now['select.k_profile'] = option; }, ['/api/services/select/select_option', { entity_id: 'select.k_profile', option: 'Klassik' }]],
    [start, {}, now => { now['sensor.k_status'] = 'Brewing'; }, ['/api/services/button/press', { entity_id: 'button.k_start_brew' }]],
    [{ machine: 'k', action: 'start', mode: 'Hot Water' }, { 'select.k_mode': 'Hot Water' }, now => { now['sensor.k_status'] = 'Pouring Water'; }, ['/api/services/button/press', { entity_id: 'button.k_start_brew' }]],
    [{ machine: 'k', action: 'stop' }, { 'sensor.k_status': 'Brewing' }, now => { now['sensor.k_status'] = 'Idle'; }, ['/api/services/button/press', { entity_id: 'button.k_stop_brew' }]],
    [{ machine: 'k', action: 'mode', mode: 'Standby' }, { 'sensor.k_status': 'Brewing' }, (now, { option }) => { now['select.k_mode'] = option; }, ['/api/services/select/select_option', { entity_id: 'select.k_mode', option: 'Standby' }]],
  ]) { const box = machine(state, react), response = await run(body, box); assert.equal(response.status, 200, JSON.stringify(body)); assert.deepEqual(box.posts, [call]); }
});
test('a changed, busy or unreadable machine is never started', async () => {
  for (const [state, status] of [[{ 'select.k_mode': 'Steam' }, 409], [{ 'select.k_profile': 'Klassik' }, 409], [{ 'sensor.k_status': 'Brewing' }, 409], [{ 'sensor.k_status': 'unavailable' }, 409], [{ 'sensor.k_status': undefined }, 503]]) { const box = machine(state); assert.equal((await run(start, box)).status, status); assert.deepEqual(box.posts, []); }
  const box = machine(); assert.equal((await run({ machine: 'k', action: 'profile', profile: 'Weg' }, box)).status, 409); assert.deepEqual(box.posts, []);
});
test('an unconfirmed start is reported and not repeated', async () => {
  const box = machine(), response = await run(start, box); assert.equal(response.status, 502); assert.match((await response.json()).error, /möglicherweise ausgeführt/); assert.equal(box.posts.length, 1);
});
test('invalid, unreleased and maintenance commands never reach the machine', async () => {
  const box = machine();
  for (const body of [{ ...start, mode: 'Steam', profile: undefined }, { machine: 'k', action: 'start', mode: 'Brew' }, { machine: 'k', action: 'mode', mode: 'Grind' }, { machine: 'k', action: 'profile', profile: '[Utility] Descale' }, { ...start, profile: '[Utility] Descale' }, { machine: 'other', action: 'stop' }, { machine: 'k', action: 'flush' }, { machine: 'k', action: 'stop', mode: 'Brew' }, { machine: ['k'], action: 'stop' }, { ...start, extra: 1 }]) assert.equal((await run(body, box)).status, 400, JSON.stringify(body));
  assert.equal((await run(start, box, async () => null)).status, 401); assert.equal((await run(start, box, async () => 'other@example.test')).status, 400);
  assert.equal((await handleCoffeeControl(req(start, 'https://evil.example'), { ...config, HA_VPC: box.HA_VPC }, identity)).status, 403);
  for (const list of [undefined, 'button.k_flush,' + all.join(','), 'select.k_mode']) assert.equal((await handleCoffeeControl(req(start), { ...config, HA_CONTROL_COFFEE: list, HA_VPC: box.HA_VPC }, identity)).status, 400);
  assert.deepEqual(box.posts, []);
});
test('states carry options, buttons are not fetched and do not hide an outage', async () => {
  const asked = [], box = machine(), states = fetch => handleHomeAssistantStates(new Request('https://app.example'), { ...config, HA_VPC: { fetch } }, identity);
  const body = await (await states((url, init) => { asked.push(url); return box.HA_VPC.fetch(url, init); })).json();
  assert.equal(asked.some(url => url.includes('button.')), false); assert.deepEqual(body.states.find(item => item.entity_id === 'button.k_start_brew'), { entity_id: 'button.k_start_brew', state: 'unknown', controllable: true });
  const device = { kind: 'coffee', entities: { mode: 'sensor.k_mode' } }, controls = coffeeControls(device, body.states);
  assert.deepEqual([controls.profiles, controls.idle, controls.running, controls.can], [['Klassik', 'Turbo'], true, null, { mode: true, profile: true, start: true, stop: true }]);
  assert.equal(deviceStatus(device, [{ entity_id: 'sensor.k_mode', state: 'Brew' }, { entity_id: 'sensor.k_status', state: 'Brewing' }]).label, 'Espresso läuft');
  assert.equal(coffeeControls(device, null).can.start, false); assert.equal((await states(async () => new Response(null, { status: 500 }))).status, 502);
});
