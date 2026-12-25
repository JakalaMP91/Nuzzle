import { deflateSync, crc32 } from 'node:zlib';

// Two rooms, three lamps and flat light layers. No private data.
function png(value) {
  const size = 8, chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(size * (size * 3 + 1)); for (let y = 0; y < size; y++) for (let x = 0; x < size * 3; x++) rows[y * (size * 3 + 1) + 1 + x] = value;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
export function syntheticApartment({ lamps = true } = {}) {
  const parts = [], views = []; let length = 0;
  const add = data => { const pad = Buffer.alloc((4 - length % 4) % 4); parts.push(pad, data); length += pad.length; views.push({ buffer: 0, byteOffset: length, byteLength: data.length }); length += data.length; return views.length - 1; };
  const floats = values => Buffer.from(new Float32Array(values).buffer);
  const quad = (y, z) => [0, y, 0, 6, y, 0, 6, z ? 1.4 : y, z, 0, z ? 1.4 : y, z];
  const floor = [0, 0, 0, 6, 0, 0, 6, 0, 4, 0, 0, 4], wall = quad(0, .001);
  const accessor = (values, type, box) => ({ bufferView: add(floats(values)), componentType: 5126, count: values.length / (type === 'VEC3' ? 3 : 2), type, ...(box ? { min: box[0], max: box[1] } : {}) });
  const accessors = [accessor(floor, 'VEC3', [[0, 0, 0], [6, 0, 4]]), accessor([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 'VEC3'), accessor([0, 0, 1, 0, 1, 1, 0, 1], 'VEC2'), { bufferView: add(Buffer.from(new Uint16Array([0, 2, 1, 0, 3, 2]).buffer)), componentType: 5123, count: 6, type: 'SCALAR' }, accessor(wall, 'VEC3', [[0, 0, 0], [6, Math.fround(1.4), Math.fround(.001)]])];
  const images = [png(200), png(150), png(150), png(150)].map(data => ({ mimeType: 'image/png', bufferView: add(data) }));
  const lamp = (id, room, x, texture, shape) => ({ id, name: `Testlampe ${id.toUpperCase()}`, room, icon: 'bulb', position: [x, 1, 2], texture, scale: .6, shape });
  const info = { version: 1, day: { texture: 0, scale: 1 }, glass: 'Glas', rooms: [{ id: 'links', name: 'Raum links', rect: [0, 0, 3, 4] }, { id: 'rechts', name: 'Raum rechts', rect: [3, 0, 6, 4] }], walls: [{ node: 'Wand', normal: [0, 0, -1] }],
    lamps: lamps ? [lamp('a', 'links', .8, 1, { kind: 'point', radius: .06 }), lamp('b', 'links', 2.2, 2, { kind: 'bar', length: .6, angle: 0 }), lamp('c', 'rechts', 4.5, 3, { kind: 'point', radius: .06 })] : [],
    devices: lamps ? [{ id: 'waschen', kind: 'laundry', name: 'Testwäsche', room: 'links', icon: 'washer', position: [1.4, .8, 3.5], entities: { state: 'sensor.w_state', phase: 'sensor.w_phase', remaining: 'sensor.w_remaining', progress: 'sensor.w_progress' } }, { id: 'box', kind: 'speaker', name: 'Testbox', room: 'rechts', icon: 'speaker', position: [5.4, .8, .8], entities: { player: 'media_player.box' } }, { id: 'kaffee', kind: 'coffee', name: 'Testmaschine', room: 'rechts', icon: 'coffee', position: [6.2, .9, 2.6], entities: { current: 'sensor.k_current', target: 'sensor.k_target', mode: 'sensor.k_mode', profile: 'sensor.k_selected_profile' } }] : [], climate: lamps ? [{ room: 'links', temperature: 'sensor.temp', humidity: 'sensor.hum' }] : [] };
  const attributes = position => ({ POSITION: position, NORMAL: 1, TEXCOORD_0: 2, TEXCOORD_1: 2 });
  while (length % 4) { parts.push(Buffer.alloc(1)); length++; }
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1], extras: { nuzzle: info } }], nodes: [{ mesh: 0, name: 'Boden' }, { mesh: 1, name: 'Wand' }],
    meshes: [0, 4].map(position => ({ primitives: [{ attributes: attributes(position), indices: 3, material: 0 }] })), materials: [{ doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: .8 } }],
    accessors, images, textures: images.map((_, source) => ({ source })), bufferViews: views, buffers: [{ byteLength: length }] }));
  const text = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]), head = Buffer.alloc(20), tail = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16); tail.writeUInt32LE(length); tail.write('BIN\0', 4);
  return Buffer.concat([head, text, tail, ...parts]);
}
