import test from 'node:test';
import assert from 'node:assert/strict';
import { handleVacuumControl, handleVacuumRead } from './home-assistant-vacuum.ts';
import { nextStep, readQueue, runRobotQueue } from './robot-queue.ts';
import { sqliteTestDb } from './sqlite-test-db.mjs';

const mail = 'a@example.test', later = 10 * 60_000;
function setup({ migrated = true, vacuum = 'vacuum=vacuum.r,status=sensor.r_status,running=binary_sensor.r_running' } = {}) {
  const { db } = sqliteTestDb(migrated ? ['0016_robot_queue.sql'] : []), robot = { state: 'cleaning', running: 'on', status: 'segment_cleaning', failing: false }, sent = [];
  const fetch = async (address, init) => {
    const path = new URL(address).pathname;
    if (init.method === 'POST') { sent.push([path.replace('/api/services/', ''), JSON.parse(init.body).params?.[0].segments ?? null]); return new Response('[]', { status: robot.failing ? 500 : 200 }); }
    const id = path.slice(12); return Response.json({ entity_id: id, state: id === 'vacuum.r' ? robot.state : id.endsWith('running') ? robot.running : robot.status, attributes: {} });
  };
  const config = { APP_CONTROL_ORIGIN: 'https://app.example', HA_TRUSTED_ORIGIN: 'http://ha.internal', HA_ENABLED: 'true', HA_URL: 'http://ha.internal', HA_TOKEN: 't', HA_CONTROL_USERS: mail, HA_VACUUM: vacuum, HA_VPC: { fetch }, DB: db };
  const post = (body, who = mail) => handleVacuumControl(new Request('https://app.example/api/home-assistant/vacuum', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example', 'content-type': 'application/json' }, body: JSON.stringify(body) }), config, async () => who);
  const add = (room, label = `Raum ${room}`) => post({ action: 'queue', label, job: { action: 'rooms', rooms: [room] } });
  return { db, config, robot, sent, post, add, tick: (minutes = 0) => runRobotQueue({ db, config, now: Date.now() + later + minutes * 60_000 }), queue: async () => (await readQueue(db)).queue,
    shown: async () => (await (await handleVacuumRead(new Request('https://app.example/api/home-assistant/vacuum'), config, async () => mail)).json()).queue };
}
const ready = { state: 'docked', running: 'off', status: 'charging' }, busy = { state: 'cleaning', running: 'on', status: 'segment_cleaning' };

test('Der nächste Auftrag startet erst, wenn der vorige wirklich fertig ist, und nur einmal', async () => {
  const { robot, sent, add, tick, shown } = setup();
  assert.equal((await add(17)).status, 200); assert.equal((await add(18)).status, 200);
  assert.deepEqual((await shown()).jobs.map(item => item.label), ['Raum 17', 'Raum 18']);
  await tick(); Object.assign(robot, { state: 'docked', status: 'washing_the_mop' }); await tick(1);
  Object.assign(robot, { status: 'charging' }); await tick(2); // recharging in the middle, "running" is still on
  Object.assign(robot, { running: 'off', state: 'returning' }); await tick(3);
  Object.assign(robot, { state: 'docked', status: 'emptying_the_bin' }); await tick(4); assert.deepEqual(sent, []);
  Object.assign(robot, ready); await Promise.all([tick(5), tick(5)]); assert.deepEqual(sent, [['vacuum/send_command', [17]]]);
  await tick(6); assert.equal(sent.length, 1, 'not yet seen running');
  Object.assign(robot, busy); await tick(7); Object.assign(robot, ready); await tick(30); assert.deepEqual(sent.at(-1), ['vacuum/send_command', [18]]);
  Object.assign(robot, busy); await tick(31); Object.assign(robot, ready); await tick(50); await tick(51); assert.equal(sent.length, 2);
  assert.deepEqual(await shown(), { jobs: [], hold: null, plan: null });
});

test('Beenden, Störung, Fehlstart und unklares Senden halten die Warteschlange an', async () => {
  const ended = setup(); await ended.add(17); await ended.post({ action: 'dock' }); Object.assign(ended.robot, ready); ended.sent.length = 0; await ended.tick(); assert.deepEqual(ended.sent, []); assert.match((await ended.shown()).hold, /beendet/);
  await ended.post({ action: 'continue_queue' }); await ended.tick(1); assert.equal(ended.sent.length, 1);
  await ended.add(18); await ended.tick(20); assert.match((await ended.shown()).hold, /nicht gestartet/); assert.equal(ended.sent.length, 1);

  const stuck = setup(); await stuck.add(17); Object.assign(stuck.robot, { state: 'error' }); await stuck.tick(); assert.match((await stuck.shown()).hold, /Störung/); assert.equal((await stuck.shown()).jobs.length, 1);

  const unclear = setup(); await unclear.add(17); await unclear.add(18); Object.assign(unclear.robot, ready, { failing: true }); await unclear.tick(); await unclear.tick(1);
  assert.equal(unclear.sent.length, 1, 'an unclear job is never repeated'); assert.match((await unclear.shown()).hold, /möglicherweise/); assert.equal((await unclear.shown()).jobs.length, 1);
});

test('Alle Geräte sehen denselben Plan: gestarteter Auftrag, Bereich und Nachrücker aus der Warteschlange', async () => {
  const { robot, post, add, tick, shown, queue } = setup(); Object.assign(robot, ready);
  const zone = { x1: 20000, y1: 20000, x2: 22000, y2: 21000 };
  for (const area of [[1, 2, 1, 3], [1, 2, 3], ['1', 2, 3, 4], [0, 0, 900, 1]]) assert.equal((await post({ action: 'zone', zone, area })).status, 400, JSON.stringify(area));
  assert.equal((await post({ action: 'rooms', rooms: [16], area: [0, 0, 1, 1] })).status, 400, 'an area belongs to a drawn zone');
  assert.equal((await post({ action: 'zone', zone, area: [1, 2, 3, 3] })).status, 200);
  assert.deepEqual((await shown()).plan, { action: 'zone', area: [1, 2, 3, 3] }, 'visible before the robot reports back');
  Object.assign(robot, busy); await add(17); await tick(); assert.equal((await queue()).plan.seen, true); assert.deepEqual((await shown()).jobs.map(item => item.job.rooms), [[17]]);
  Object.assign(robot, ready); assert.equal((await shown()).plan, null, 'finished'); await tick(2); assert.deepEqual((await shown()).plan, { action: 'rooms', rooms: [17] });
  Object.assign(robot, busy); await tick(3); await post({ action: 'dock' }); assert.equal((await shown()).plan, null);
  Object.assign(robot, ready); await post({ action: 'start' }); assert.deepEqual((await shown()).plan, { action: 'start' }); await tick(30); assert.equal((await queue()).plan, null, 'never seen running, so it is dropped');
});

test('Nur Berechtigte ändern die Liste, Ungültiges und zu viele Aufträge werden abgelehnt', async () => {
  const { post, add, queue, shown } = setup();
  assert.equal((await post({ action: 'queue', label: 'x', job: { action: 'start' } }, 'b@example.test')).status, 403);
  for (const body of [{ action: 'queue', label: 'x' }, { action: 'queue', label: '', job: { action: 'start' } }, { action: 'queue', label: 'x', job: { action: 'dock' } }, { action: 'queue', label: 'x', job: { action: 'zone', zone: { x1: 1, y1: 1, x2: 900, y2: 900 } } }, { action: 'queue', label: 'x', job: { action: 'rooms', rooms: ['1'] } }, { action: 'queue', label: 'x'.repeat(81), job: { action: 'start' } }, { action: 'unqueue' }, { action: 'continue_queue', x: 1 }]) assert.equal((await post(body)).status, 400, JSON.stringify(body));
  for (let i = 0; i < 10; i++) assert.equal((await add(i)).status, 200);
  assert.equal((await add(20)).status, 409); await post({ action: 'unqueue', id: (await shown()).jobs[0].id }); assert.equal((await queue()).jobs.length, 9);
});

test('Ohne Tabelle oder ohne „running“ gibt es keine Warteschlange, alles andere läuft weiter', async () => {
  for (const options of [{ migrated: false }, { vacuum: 'vacuum=vacuum.r' }]) {
    const { add, shown, tick, post, robot, sent } = setup(options); assert.equal((await add(17)).status, 503); assert.equal(await shown(), null); await tick();
    Object.assign(robot, ready); assert.equal((await post({ action: 'start' })).status, 200); assert.deepEqual(sent.map(([name]) => name), ['vacuum/start']);
  }
});

test('Unklare Messwerte und eben erst Eingereihtes lösen nichts aus', () => {
  const queue = { jobs: [{ id: '1', label: 'A', job: { action: 'start' } }], hold: null, current: null, since: 1000 };
  const robot = { state: 'docked', status: 'charging', running: false };
  assert.equal(nextStep(queue, robot, 30_000), 'wait'); assert.equal(nextStep(queue, robot, 90_000), 'send');
  for (const change of [{ running: null }, { state: 'paused' }, { state: 'returning' }, { status: 'updating' }]) assert.equal(nextStep(queue, { ...robot, ...change }, 90_000), 'wait');
});
