import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorRobot, placeRobot, fitRobotMap, metersPerPixel, paintRobotMap, readRobotMap, robotWay, toModel, toPixel, zoneForRobot } from './robot-map.ts';
import { robotRooms, robotStatus } from './robot-status.ts';

const rooms = [[0, 0, 4, 2.4], [0, 2.5, 2.2, 6], [2.3, 2.5, 6, 6]].map((rect, i) => ({ id: `r${i}`, name: `R${i}`, rect })), dock = [3.6, 0, .3];
// Draws the rooms the way Home Assistant does, turned by the given angle.
function draw(angle, robot = null) {
  const corners = rooms.flatMap(({ rect: [a, b, c, d] }) => [[a, b], [a, d], [c, b], [c, d]]).map(([x, z]) => toPixel({ angle, x: 0, z: 0 }, x, z));
  const left = Math.min(...corners.map(p => p.x)) - 24, top = Math.min(...corners.map(p => p.y)) - 24;
  const width = Math.ceil((Math.max(...corners.map(p => p.x)) + 24 - left) / 4) * 4, height = Math.ceil((Math.max(...corners.map(p => p.y)) + 24 - top) / 4) * 4;
  const origin = toModel({ angle, x: 0, z: 0 }, { x: left, y: top }), fit = { angle, x: origin.x, z: origin.z }, data = new Uint8Array(width * height * 4);
  const free = (x, z) => rooms.findIndex(({ rect: r }) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = toModel(fit, { x: Math.floor(x / 4) * 4 + 2, y: Math.floor(y / 4) * 4 + 2 }), room = free(at.x, at.z);
    const wall = room < 0 && [-.05, 0, .05].some(a => [-.05, 0, .05].some(b => free(at.x + a, at.z + b) >= 0));
    let color = room >= 0 ? [[240, 178, 122], [52, 152, 219], [165, 105, 189]][room] : wall ? [93, 109, 126] : [19, 87, 148];
    const here = toModel(fit, { x, y });
    if (Math.hypot(here.x - dock[0], here.z - dock[2]) < .3 && here.x < dock[0]) color = color.map((value, i) => Math.round((value * 128 + [102, 254, 218][i] * 127) / 255));
    if (robot && here.z > 1 && here.z < 1.02 && here.x > .5 && here.x < 3) color = [147, 194, 238];
    if (robot && Math.hypot(here.x - robot[0], here.z - robot[1]) < .3) color = [255, 255, 255];
    data.set([...color, 255], (y * width + x) * 4);
  }
  return { image: { data, width, height }, fit };
}

test('Karte wird in jeder Drehung richtig auf die Räume gelegt', () => {
  for (const angle of [0, Math.PI / 2 + .02, Math.PI - .02, Math.PI * 1.5]) {
    const { image } = draw(angle, [1, 1]), map = readRobotMap(image), fit = fitRobotMap(map, rooms, [3.8, 0, .5], false);
    assert.ok(fit, `angle ${angle}`);
    const at = toModel(fit, map.robot); assert.ok(Math.hypot(at.x - 1, at.z - 1) < .1, `robot off by ${Math.hypot(at.x - 1, at.z - 1)}`);
  }
});

test('Unpassende oder leere Karten werden abgelehnt', () => {
  const { image } = draw(0, [1, 1]), map = readRobotMap(image);
  assert.equal(fitRobotMap(map, [{ id: 'x', name: 'X', rect: [0, 0, 1.5, 1.5] }], dock, false), null);
  assert.equal(fitRobotMap({ ...map, dock: null }, rooms, dock, false), null);
  assert.equal(readRobotMap({ data: new Uint8Array(400), width: 10, height: 10 }), null);
});

test('Nur der Weg bleibt sichtbar, auf Wunsch die ganze Karte', () => {
  const { image } = draw(0, [1, 1]), count = data => { let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) n++; return n; };
  const path = count(paintRobotMap(image, false)), whole = count(paintRobotMap(image, true));
  assert.ok(path > 100 && path < 2000); assert.ok(whole > path * 10);
});

test('Ein Bereich wird in das Millimeternetz des Roboters übertragen', () => {
  const robot = { x: 400, y: 200 }, position = { x: 25500, y: 25000 };
  const start = { angle: 0, x: 0, z: 0 }, at = toModel(start, robot);
  assert.deepEqual(zoneForRobot([at.x, at.z, at.x + 2, at.z + 1], start, robot, position), { x1: 25500, y1: 24000, x2: 27500, y2: 25000 });
  const turned = { angle: Math.PI / 2, x: 0, z: 0 }, there = toModel(turned, robot);
  // Turned by a quarter, model x runs against the page's y axis.
  assert.deepEqual(zoneForRobot([there.x, there.z, there.x + 2, there.z + 1], turned, robot, position), { x1: 25500, y1: 25000, x2: 26500, y2: 27000 });
  assert.equal(metersPerPixel * 4, .05);
});

test('Räume werden über ihren Namen gefunden, Zustände verständlich benannt', () => {
  const list = [{ id: 16, name: 'Büro' }, { id: 17, name: 'Küche' }, { id: 18, name: 'Badezimmer' }, { id: 19, name: 'kuche' }];
  assert.deepEqual(robotRooms('Küche', list), [17, 19]); assert.deepEqual(robotRooms('Arbeitszimmer', list), [16]); assert.deepEqual(robotRooms('Bad', list), [18]); assert.deepEqual(robotRooms('Flur', list), []);
  const robot = (state, values = {}) => ({ state, controllable: true, fan: { value: null, options: [] }, water: { value: null, options: [] }, route: { value: null, options: [] }, map: null, values });
  assert.equal(robotStatus(null).known, false); assert.equal(robotStatus(robot('unavailable')).known, false);
  const busy = robotStatus(robot('cleaning', { status: 'segment_cleaning', progress: '40', area: '7.6' })); assert.deepEqual([busy.badge, busy.progress], ['8 m²', null]); assert.ok(busy.details.includes('laut Roboter etwa 40 %'));
  assert.equal(robotStatus(robot('cleaning', { status: 'charging' })).label, 'Reinigt');
  const stuck = robotStatus(robot('error', { error: 'robot_trapped' })); assert.equal(stuck.label, 'Steckt fest'); assert.equal(stuck.attention, true);
  assert.equal(robotStatus(robot('docked', { status: 'washing_the_mop' })).active, true);
});

test('Der Roboter folgt der gezeichneten Spur und sonst einer geraden Linie', () => {
  const width = 400, height = 300, data = new Uint8Array(width * height * 4), fit = { angle: 0, x: 0, z: 0, share: 1 };
  const line = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data.set([147, 194, 238, 255], (y * width + x) * 4); };
  line(40, 40, 300, 43); line(297, 40, 300, 80); line(40, 77, 300, 80);
  const from = toModel(fit, { x: 60, y: 42 }), to = toModel(fit, { x: 60, y: 78 }), way = robotWay({ data, width, height }, fit, from, to);
  assert.deepEqual([way[0], way.at(-1)], [from, to]); assert.ok(Math.max(...way.map(point => point.x)) > 3.6, 'round the far end, not across');
  for (let i = 1; i < way.length; i++) assert.ok(Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z) < .12);
  const far = toModel(fit, { x: 60, y: 200 }); assert.deepEqual(robotWay({ data, width, height }, fit, from, far), [from, far]);
});

test('Einmal an der Station geeicht, führt jede Position an den richtigen Ort im Modell', () => {
  for (const angle of [0, Math.PI / 2, Math.PI + .03]) {
    const fit = { angle, x: 1.2, z: -.7, share: 1 }, pixel = { x: 300, y: 200 }, anchor = anchorRobot(fit, pixel, { x: 25500, y: 25480 });
    const start = placeRobot(anchor, { x: 25500, y: 25480 }), same = toModel(fit, pixel); assert.ok(Math.hypot(start.x - same.x, start.z - same.z) < 1e-6);
    // A metre to the right and half a metre up on the map: 80 pixels right, 40 up.
    const moved = placeRobot(anchor, { x: 26500, y: 25980 }), there = toModel(fit, { x: 380, y: 160 }); assert.ok(Math.hypot(moved.x - there.x, moved.z - there.z) < 1e-6);
  }
});
