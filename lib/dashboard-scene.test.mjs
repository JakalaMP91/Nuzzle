import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSceneInfo, readSceneInfo, roomAt } from './dashboard-scene.ts';
import { carryAnchors, validAnchors, withAnchor, linkAnchors } from './dashboard-anchors.ts';
import { overviewView, planView, roomView, wallShown, daylight, angleDelta, topDownPhi } from './dashboard-view.ts';
import { syntheticApartment } from '../scripts/synthetic-apartment.mjs';

const file = data => { const glb = syntheticApartment(data); return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length); };
test('prepared apartments are recognised, ordinary or damaged files are not', () => {
  const info = readSceneInfo(file()); assert.equal(info.lamps.length, 3); assert.equal(info.rooms.length, 2);
  assert.equal(readSceneInfo(new ArrayBuffer(8)), null);
  const damaged = Buffer.from(syntheticApartment()); const at = damaged.indexOf('"room":"links"'); damaged.write('"room":"nirg1"', at);
  assert.equal(readSceneInfo(damaged.buffer.slice(damaged.byteOffset, damaged.byteOffset + damaged.length)), null);
});
test('points resolve to their room', () => {
  const { rooms } = readSceneInfo(file());
  assert.equal(roomAt(rooms, 1, 1).id, 'links'); assert.equal(roomAt(rooms, 5, 1).id, 'rechts'); assert.equal(roomAt(rooms, 20, 1), null);
});
test('rooms open from above, the overview is diagonal', () => {
  const { rooms } = readSceneInfo(file()), box = { min: [0, 0, 0], max: [6, 2.5, 4] };
  for (const area of [{ width: 390, height: 640, top: 60, right: 12, bottom: 280, left: 12 }, { width: 1080, height: 740, top: 60, right: 370, bottom: 12, left: 12 }]) {
    const over = overviewView(box, area), room = roomView(rooms[0], area);
    assert.ok(over.phi > .4 && over.phi < 1.2); assert.equal(room.phi, topDownPhi); assert.ok(room.radius < over.radius);
    assert.equal(room.theta, 0, 'the entrance side is always on top'); assert.equal(planView(box, { width: 900, height: 600, top: 0, right: 0, bottom: 0, left: 0 }).theta, 0);
  }
});
test('walls disappear only in front of the rooms', () => {
  assert.equal(wallShown([0, 0, -1], 0, .8), true); assert.equal(wallShown([0, 0, 1], 0, .8), false); assert.equal(wallShown([0, 0, -1], 0, topDownPhi), false);
  assert.ok(Math.abs(angleDelta(3, -3)) < .3);
});
test('daylight follows the clock', () => { assert.equal(daylight(new Date(2026, 5, 1, 13)), 1); assert.equal(daylight(new Date(2026, 11, 1, 1)), 0); });
test('one entity and one spot belong together, new models keep known spots', () => {
  let items = withAnchor([], 'light.a', { position: [0, 0, 0], spot: 's1' }); items = withAnchor(items, 'light.b', { position: [0, 0, 0], spot: 's1' });
  assert.deepEqual(items.map(item => item.entity_id), ['light.b']);
  assert.deepEqual(carryAnchors([...items, { entity_id: 'light.c', position: [1, 1, 1] }], [{ id: 's1', position: [2, 2, 2] }]).map(item => [item.entity_id, item.position]), [['light.b', [2, 2, 2]]]);
  assert.equal(validAnchors([...items, ...items]), false);
});

test('entities named in the private model fill free spots only', () => {
  const spots = [{ id: 's1', position: [0, 0, 0], entity: 'light.a' }, { id: 's2', position: [1, 0, 0], entity: 'switch.b' }, { id: 's3', position: [2, 0, 0], entity: 'light.c' }];
  const items = carryAnchors([{ entity_id: 'light.own', position: [9, 9, 9], spot: 's1' }, { entity_id: 'light.c', position: [9, 9, 9], spot: 's2' }], spots);
  assert.deepEqual(items.map(item => [item.spot, item.entity_id]), [['s1', 'light.own'], ['s2', 'light.c']]);
  assert.deepEqual(carryAnchors([], spots).map(item => item.entity_id), ['light.a', 'switch.b', 'light.c']); assert.equal(validAnchors(carryAnchors([], spots)), true);
});

test('linked lamps stay linked across reassignment and a lone partner is released', () => {
  const base = [{ entity_id: 'light.a', position: [0, 0, 0], spot: 's1' }, { entity_id: 'light.b', position: [1, 0, 0], spot: 's2' }];
  const linked = linkAnchors(base, 'light.a', 'light.b', 'Arbeitslicht'); assert.deepEqual(linked.map(item => item.link), ['Arbeitslicht', 'Arbeitslicht']); assert.equal(validAnchors(linked), true);
  assert.equal(withAnchor(linked, 'light.c', { position: [0, 0, 0], spot: 's1' }).find(item => item.entity_id === 'light.c').link, 'Arbeitslicht');
  assert.deepEqual(linkAnchors(linked, 'light.a', null, '').map(item => item.link), [undefined, undefined]);
  assert.deepEqual(carryAnchors(base, [{ id: 's1', position: [0, 0, 0], link: 'L' }, { id: 's2', position: [1, 0, 0], link: 'L' }]).map(item => item.link), ['L', 'L']);
  assert.equal(validAnchors([{ ...base[0], link: '' }]), false);
});
test('machines and climate in the private model are validated', () => {
  const room = { id: 'r', name: 'Raum', rect: [0, 0, 1, 1] }, device = { id: 'w', kind: 'laundry', name: 'W', room: 'r', icon: 'washer', position: [0, 0, 0], entities: { state: 'sensor.w' } };
  const parse = extra => parseSceneInfo({ version: 1, day: { texture: 0, scale: 1 }, glass: '', rooms: [room], lamps: [], walls: [], ...extra }, 1);
  assert.ok(parse({ devices: [device], climate: [{ room: 'r', temperature: 'sensor.t' }] }));
  for (const bad of [{ devices: [{ ...device, room: 'x' }] }, { devices: [device, device] }, { devices: [{ ...device, entities: { state: '../x' } }] }, { climate: [{ room: 'x' }] }]) assert.equal(parse(bad), null);
});
