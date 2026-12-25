import test from 'node:test';
import assert from 'node:assert/strict';
import { handleVacuumControl, handleVacuumRead, vacuumEntities } from './home-assistant-vacuum.ts';
import { controlPermissions } from './home-assistant-control.ts';

const mail = 'a@example.test';
const base = { APP_CONTROL_ORIGIN: 'https://app.example', HA_TRUSTED_ORIGIN: 'http://ha.internal', HA_ENABLED: 'true', HA_URL: 'http://ha.internal', HA_TOKEN: 'secret-token', HA_CONTROL_USERS: mail, HA_VACUUM: 'vacuum=vacuum.r,battery=sensor.r_battery,water=select.r_water,map=image.r_map,routine=button.r_abend' };
function home({ state = 'docked', fan = 'balanced', water = 'medium', position = { x: 25500, y: 25480 }, picture = [137, 80, 78, 71, 13, 10, 26, 10, 0], failing = null } = {}) {
  const calls = [];
  const entities = { 'vacuum.r': { state, attributes: { friendly_name: 'Robo', fan_speed: fan, fan_speed_list: ['quiet', 'balanced', 'off'] } }, 'sensor.r_battery': { state: '88' }, 'select.r_water': { state: water, attributes: { options: ['off', 'low', 'medium'] } }, 'image.r_map': { state: '2026-01-01T10:00:00', attributes: { access_token: 'geheim' } }, 'button.r_abend': { state: 'unknown', attributes: { friendly_name: 'Robo Abends' } } };
  const fetch = async (address, init) => {
    const url = new URL(address), path = url.pathname, body = init.body ? JSON.parse(init.body) : null;
    if (init.method === 'POST') calls.push([path.replace('/api/services/', ''), body]);
    if (failing && path.includes(failing)) return new Response('', { status: 500 });
    if (path.startsWith('/api/states/')) { const id = path.slice(12); return Response.json({ entity_id: id, attributes: {}, ...entities[id] }); }
    if (path === '/api/image_proxy/image.r_map') return new Response(new Uint8Array(picture), { headers: { 'content-type': 'image/jpeg' } });
    if (path.endsWith('get_maps')) return Response.json({ service_response: { 'vacuum.r': { maps: [{ flag: 0, name: 'EG', rooms: { 16: 'Küche', 17: 'Bad' } }] } } });
    if (path.endsWith('get_vacuum_current_position')) return Response.json({ service_response: { 'vacuum.r': position } });
    return Response.json([]);
  };
  return { calls, config: { ...base, HA_VPC: { fetch } } };
}
const read = (config, part, who = mail) => handleVacuumRead(new Request(`https://app.example/api/home-assistant/vacuum${part ? `?part=${part}` : ''}`), config, async () => who);
const send = (config, body, who = mail) => handleVacuumControl(new Request('https://app.example/api/home-assistant/vacuum', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example', 'content-type': 'application/json' }, body: JSON.stringify(body) }), config, async () => who);

test('nur bekannte Rollen mit passender Geräteart werden angenommen', () => {
  assert.deepEqual(vacuumEntities(base).routines, ['button.r_abend']);
  for (const HA_VACUUM of [undefined, '', 'battery=sensor.a', 'vacuum=light.a', 'vacuum=vacuum.a,vacuum=vacuum.b', 'vacuum=vacuum.a,lock=lock.a', 'vacuum=vacuum.a=b']) assert.equal(vacuumEntities({ ...base, HA_VACUUM }), null);
});

test('Lesen: Zustand, Karte, Räume und Position ohne Zugangsdaten', async () => {
  const { config } = home();
  const body = await (await read(config)).json();
  assert.deepEqual(body, { state: 'docked', controllable: true, mode: { value: null, options: [] }, fan: { value: 'balanced', options: ['quiet', 'balanced', 'off'] }, water: { value: 'medium', options: ['off', 'low', 'medium'] }, route: { value: null, options: [] }, map: '2026-01-01T10:00:00', values: { battery: '88' }, queue: null });
  assert.deepEqual(await (await read(config, 'rooms')).json(), { rooms: [{ id: 16, name: 'Küche' }, { id: 17, name: 'Bad' }], routines: [{ id: 0, name: 'Abends' }] });
  assert.deepEqual(await (await read(config, 'position')).json(), { x: 25500, y: 25480 });
  const map = await read(config, 'map'); assert.equal(map.headers.get('content-type'), 'image/png'); assert.equal(map.headers.get('cache-control'), 'no-store');
  assert.equal((await read(config, null, null)).status, 401);
  assert.equal((await read(config, 'position', 'b@example.test')).status, 403);
  assert.equal((await (await read(config, null, 'b@example.test')).json()).controllable, false);
  assert.equal((await read({ ...config, HA_VACUUM: '' })).status, 503);
});

test('Räume, Bereich und Routine erreichen genau den vorgesehenen Dienst', async () => {
  const run = async (body, options) => { const { config, calls } = home(options), response = await send(config, body); assert.equal(response.status, 200, JSON.stringify(body)); return calls; };
  assert.deepEqual(await run({ action: 'rooms', rooms: [16, 17], mode: 'both', repeat: 2 }), [['vacuum/send_command', { entity_id: 'vacuum.r', command: 'app_segment_clean', params: [{ segments: [16, 17], repeat: 2 }] }]]);
  assert.deepEqual(await run({ action: 'zone', zone: { x1: 25000, y1: 24000, x2: 26000, y2: 25500 }, mode: 'vacuum' }), [['select/select_option', { entity_id: 'select.r_water', option: 'off' }], ['roborock/set_vacuum_zoned_cleaning', { entity_id: 'vacuum.r', x1: 25000, y1: 24000, x2: 26000, y2: 25500, repeats: 1 }]]);
  assert.deepEqual(await run({ action: 'start', mode: 'mop' }, { water: 'off' }), [['vacuum/set_fan_speed', { entity_id: 'vacuum.r', fan_speed: 'off' }], ['select/select_option', { entity_id: 'select.r_water', option: 'medium' }], ['vacuum/start', { entity_id: 'vacuum.r' }]]);
  assert.deepEqual(await run({ action: 'start', mode: 'both' }, { fan: 'off' }), [['vacuum/set_fan_speed', { entity_id: 'vacuum.r', fan_speed: 'balanced' }], ['vacuum/start', { entity_id: 'vacuum.r' }]]);
  assert.deepEqual(await run({ action: 'routine', routine: 0 }), [['button/press', { entity_id: 'button.r_abend' }]]);
  assert.deepEqual(await run({ action: 'dock' }, { state: 'unavailable' }), [['vacuum/return_to_base', { entity_id: 'vacuum.r' }]]);
});

test('Ungültiges, Fremdes und Unpassendes löst nichts aus', async () => {
  const zone = { x1: 25000, y1: 24000, x2: 26000, y2: 25500 };
  for (const body of [{ action: 'app_reset' }, { action: 'constructor' }, { action: 'rooms', rooms: [] }, { action: 'rooms', rooms: [16, 16] }, { action: 'rooms', rooms: ['16'] }, { action: 'rooms', rooms: [16], repeat: 3 }, { action: 'zone', zone: { ...zone, x2: 25100 } }, { action: 'zone', zone: { ...zone, x1: -5 } }, { action: 'zone', zone: { ...zone, z: 1 } }, { action: 'routine', routine: 1 }, { action: 'pause', mode: 'both' }, { action: 'fan' }, { action: 'route', value: 'deep' }, { action: 'start', command: 'x' }]) {
    const { config, calls } = home(); assert.equal((await send(config, body)).status, 400, JSON.stringify(body)); assert.equal(calls.length, 0);
  }
  for (const [body, options, status] of [[{ action: 'start' }, { state: 'cleaning' }, 409], [{ action: 'start' }, { state: 'error' }, 409], [{ action: 'start' }, { state: 'unavailable' }, 503], [{ action: 'fan', value: 'turbo' }, {}, 409]]) {
    const { config, calls } = home(options); assert.equal((await send(config, body)).status, status); assert.equal(calls.length, 0);
  }
  const other = home(); assert.equal((await send(other.config, { action: 'start' }, 'b@example.test')).status, 403); assert.equal(other.calls.length, 0);
  const broken = home({ failing: 'select_option' }); assert.equal((await send(broken.config, { action: 'start', mode: 'vacuum' })).status, 502); assert.equal(broken.calls.some(([name]) => name === 'vacuum/start'), false);
});

test('„household“ gibt genau die Personen frei, die die App kennt', () => {
  const config = { HA_ALLOWED_ENTITIES: 'light.a', HA_CONTROL_USERS: 'household', NEST_COMMENT_AUTHORS: JSON.stringify({ 'A@example.test': 'PersonB', 'b@example.test': 'PersonA', 'c@example.test': 'Gast' }) };
  const may = (user, changes) => controlPermissions({ ...config, ...changes }, user, 'light.a', /^light\./).length === 1;
  assert.equal(may('a@example.test'), true); assert.equal(may('b@example.test'), true);
  for (const user of ['c@example.test', 'd@example.test', null]) assert.equal(may(user), false);
  assert.equal(may('a@example.test', { NEST_COMMENT_AUTHORS: undefined }), false);
  assert.equal(may('a@example.test', { HA_CONTROL_USERS: 'household,a@example.test' }), false);
});

test('Gibt es die Auswahl der Reinigungsart, wird nur sie gestellt und „custom“ bleibt erhalten', async () => {
  const run = async (mode, now) => {
    const calls = [], fetch = async (address, init) => {
      const path = new URL(address).pathname; if (init.method === 'POST') { calls.push([path.replace('/api/services/', ''), JSON.parse(init.body).option]); return Response.json([]); }
      const id = path.slice(12); return Response.json({ entity_id: id, state: id === 'select.r_mode' ? now : 'docked', attributes: { options: ['vacuum', 'vac_and_mop', 'custom'] } });
    };
    const response = await send({ ...base, HA_VACUUM: 'vacuum=vacuum.r,mode=select.r_mode,water=select.r_water', HA_VPC: { fetch } }, { action: 'start', mode }); return [response.status, calls];
  };
  assert.deepEqual(await run('custom', 'custom'), [200, [['vacuum/start', undefined]]]);
  assert.deepEqual(await run('custom', 'vacuum'), [200, [['select/select_option', 'custom'], ['vacuum/start', undefined]]]);
  assert.deepEqual(await run('both', 'custom'), [200, [['select/select_option', 'vac_and_mop'], ['vacuum/start', undefined]]]);
  assert.deepEqual(await run('mop', 'custom'), [409, []]);
  const { config, calls } = home(); assert.equal((await send(config, { action: 'start', mode: 'custom' })).status, 409); assert.equal(calls.length, 0);
});

test('Kurz nacheinander gefragt, wird die Position nur einmal aus der Cloud geholt', async () => {
  const { config, calls } = home(); await read(config, 'position'); const again = await (await read(config, 'position')).json();
  assert.deepEqual(again, { x: 25500, y: 25480 }); assert.equal(calls.filter(([name]) => name.includes('position')).length, 1);
});

test('Die Karte zählt nach ihrem Inhalt: PNG mit falscher Kennzeichnung ja, anderes nein', async () => {
  const good = await read(home().config, 'map'); assert.equal(good.status, 200); assert.equal(good.headers.get('content-type'), 'image/png');
  for (const picture of [[], [255, 216, 255, 224], [60, 104, 116, 109, 108]]) assert.equal((await read(home({ picture }).config, 'map')).status, 502);
});
