import type { SceneRoom } from './dashboard-scene.ts';

// Home Assistant offers the path of a Roborock only as part of a drawn map. Its
// renderer uses fixed colours without smoothing and 4 pixels per 5 cm, so path,
// robot and dock can be read back and laid onto the rooms of the 3D model.
export type Pixels = { data: Uint8ClampedArray | Uint8Array; width: number; height: number };
export type Point = { x: number; y: number };
export type RobotMap = { width: number; height: number; robot: Point | null; dock: Point | null; floor: Point[]; walls: Point[] };
/** model = turn(pixel) * metersPerPixel + (x, z); angle in radians */
export type MapFit = { angle: number; x: number; z: number; share: number };
export type Rect = [number, number, number, number];

export const metersPerPixel = .0125;
const cell = 4;
const outside = 0x135794, path = 0x93c2ee, planned = 0xffff00;
const wallColors = new Set([0x64c4fe, 0x5d6d7e]);
const rooms = [0x2073b9, 0xf0b27a, 0x85c1e9, 0xd98880, 0x3498db, 0xcd6155, 0xf39c12, 0x58d68d, 0xf5b041, 0xfcd451, 0x48c9b0, 0x5499c7, 0x52be80, 0xa569bd];
// The dock is drawn half transparent over whatever lies beneath it.
const dockColors = [outside, path, ...wallColors, ...rooms].map(color => [16, 8, 0].map((shift, i) => ((color >> shift & 255) * 128 + [0x66, 0xfe, 0xda][i] * 127) / 255));

const colorAt = ({ data }: Pixels, index: number) => data[index * 4 + 3] < 128 ? outside : data[index * 4] << 16 | data[index * 4 + 1] << 8 | data[index * 4 + 2];
const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

export function readRobotMap(image: Pixels): RobotMap | null {
  const { width, height } = image;
  if (width < 40 || height < 40 || image.data.length < width * height * 4) return null;
  const dockX: number[] = [], dockY: number[] = [], bodyX: number[] = [], bodyY: number[] = [];
  const known = new Map<number, 0 | 1 | 2>();
  for (let index = 0; index < width * height; index++) {
    const color = colorAt(image, index);
    let kind = known.get(color);
    if (kind === undefined) {
      kind = color === 0xffffff ? 1 : dockColors.some(dock => dock.every((value, i) => Math.abs(value - (color >> [16, 8, 0][i] & 255)) <= 2)) ? 2 : 0;
      known.set(color, kind);
    }
    if (kind === 1) { bodyX.push(index % width); bodyY.push(Math.floor(index / width)); }
    else if (kind === 2) { dockX.push(index % width); dockY.push(Math.floor(index / width)); }
  }
  const floor: Point[] = [], walls: Point[] = [];
  for (let y = cell / 2; y < height; y += cell) for (let x = cell / 2; x < width; x += cell) {
    const color = colorAt(image, y * width + x);
    if (wallColors.has(color)) walls.push({ x, y }); else if (color !== outside) floor.push({ x, y });
  }
  return { width, height, floor, walls, robot: bodyX.length > 200 ? { x: middle(bodyX), y: middle(bodyY) } : null, dock: dockX.length > 150 ? { x: middle(dockX), y: middle(dockY) } : null };
}

export function toModel(fit: Pick<MapFit, 'angle' | 'x' | 'z'>, point: Point): { x: number; z: number } {
  const c = Math.cos(fit.angle) * metersPerPixel, s = Math.sin(fit.angle) * metersPerPixel;
  return { x: point.x * c - point.y * s + fit.x, z: point.x * s + point.y * c + fit.z };
}
export function toPixel(fit: Pick<MapFit, 'angle' | 'x' | 'z'>, x: number, z: number): Point {
  const c = Math.cos(fit.angle) / metersPerPixel, s = Math.sin(fit.angle) / metersPerPixel, dx = x - fit.x, dz = z - fit.z;
  return { x: dx * c + dz * s, y: dz * c - dx * s };
}

/** Place in the model for a position in the robot's own millimetres, learned once from a robot standing still. */
export type RobotAnchor = { angle: number; x: number; z: number };
export function anchorRobot(fit: MapFit, robotPixel: Point, position: Point): RobotAnchor {
  // Pixels run down, millimetres run up; 12.5 mm to a pixel.
  const zero = toModel(fit, { x: robotPixel.x - position.x / (metersPerPixel * 1000), y: robotPixel.y + position.y / (metersPerPixel * 1000) });
  return { angle: fit.angle, x: zero.x, z: zero.z };
}
export const placeRobot = (anchor: RobotAnchor, position: Point) => toModel(anchor, { x: position.x / (metersPerPixel * 1000), y: -position.y / (metersPerPixel * 1000) });

/** Way along the drawn path between two places in the model; a straight line where the path does not connect them. */
export function robotWay(image: Pixels, fit: MapFit, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
  const wide = Math.ceil(image.width / cell), high = Math.ceil(image.height / cell), start = toPixel(fit, from.x, from.z), end = toPixel(fit, to.x, to.z), straight = [from, to];
  const free = new Uint8Array(wide * high), seen = new Int32Array(wide * high).fill(-1);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (colorAt(image, y * image.width + x) === path) free[Math.floor(y / cell) * wide + Math.floor(x / cell)] = 1;
  // The robot itself hides the path beneath it.
  const place = (index: number) => ({ x: (index % wide + .5) * cell, y: (Math.floor(index / wide) + .5) * cell });
  let first = -1, last = -1, near = 40, close = 28;
  for (let index = 0; index < free.length; index++) {
    const at = place(index), gap = Math.hypot(at.x - end.x, at.y - end.y);
    if (gap < 28) free[index] = 1;
    if (gap < close) { close = gap; last = index; }
  }
  for (let index = 0; index < free.length; index++) if (free[index]) { const at = place(index), gap = Math.hypot(at.x - start.x, at.y - start.y); if (gap < near) { near = gap; first = index; } }
  if (first < 0 || last < 0) return straight;
  const queue = [first]; seen[first] = first;
  for (let i = 0; i < queue.length && seen[last] < 0; i++) {
    const index = queue[i], x = index % wide, y = Math.floor(index / wide);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const next = (y + dy) * wide + x + dx;
      if (x + dx >= 0 && x + dx < wide && y + dy >= 0 && y + dy < high && free[next] && seen[next] < 0) { seen[next] = index; queue.push(next); }
    }
  }
  if (seen[last] < 0) return straight;
  const steps: { x: number; z: number }[] = [];
  for (let index = last; ; index = seen[index]) { steps.unshift(toModel(fit, place(index))); if (index === first) break; }
  // More than the robot can drive between two maps: the path has another gap or loops back over itself.
  if (steps.length * cell * metersPerPixel > 14) return straight;
  const raw = [from, ...steps.slice(1, -1), to];
  return raw.map((point, i) => {
    const reach = Math.min(3, i, raw.length - 1 - i), part = raw.slice(i - reach, i + reach + 1);
    return reach ? { x: part.reduce((sum, item) => sum + item.x, 0) / part.length, z: part.reduce((sum, item) => sum + item.z, 0) / part.length } : point;
  });
}

const thin = (points: Point[], limit: number) => { const step = Math.max(1, Math.ceil(points.length / limit)); return points.filter((_, i) => i % step === 0); };

// The known place of the dock settles which way round the map belongs; the rooms settle the rest.
export function fitRobotMap(map: RobotMap, sceneRooms: SceneRoom[], dock: readonly number[], docked: boolean): MapFit | null {
  const anchor = docked ? map.robot ?? map.dock : map.dock;
  if (!anchor || map.floor.length < 200) return null;
  const rects = sceneRooms.map(room => room.rect), floor = thin(map.floor, 1500), walls = thin(map.walls, 700);
  const inside = (x: number, z: number, margin: number) => rects.some(rect => x >= rect[0] - margin && x <= rect[2] + margin && z >= rect[1] - margin && z <= rect[3] + margin);
  const share = (fit: MapFit) => floor.filter(point => { const { x, z } = toModel(fit, point); return inside(x, z, .12); }).length / floor.length;
  let width = .15;
  const score = (fit: MapFit) => {
    let sum = share(fit);
    // Walls should lie on the edge of a room. Edges of furniture count little, wherever they are.
    for (const point of walls) {
      const { x, z } = toModel(fit, point); let nearest = 1;
      for (const [x0, z0, x1, z1] of rects) nearest = Math.min(nearest, Math.abs(Math.max(x0 - x, x - x1, z0 - z, z - z1) - .03));
      sum += Math.exp(-((nearest / width) ** 2)) / walls.length;
    }
    return sum;
  };
  const around = (angle: number, dx: number, dz: number): MapFit => { const at = toModel({ angle, x: 0, z: 0 }, anchor); return { angle, x: dock[0] - at.x + dx, z: dock[2] - at.z + dz, share: 0 }; };
  let best: { fit: MapFit; score: number; angle: number; dx: number; dz: number } | null = null;
  const attempt = (angle: number, dx: number, dz: number) => { const fit = around(angle, dx, dz), value = score(fit); if (!best || value > best.score + 1e-9) best = { fit, score: value, angle, dx, dz }; };
  for (let quarter = 0; quarter < 4; quarter++) for (let dx = -.6; dx <= .61; dx += .2) for (let dz = -.6; dz <= .61; dz += .2) attempt(quarter * Math.PI / 2, dx, dz);
  for (const [step, turn, reach] of [[.1, .02, .15], [.05, .01, .1], [.02, .005, .06], [.01, .0025, .05]]) for (let round = 0; round < 8; round++) {
    if (!round) { width = reach; best!.score = score(best!.fit); }
    const { angle, dx, dz, score: before } = best!, quarter = Math.round(angle / (Math.PI / 2)) * Math.PI / 2;
    for (const [x, z] of [[step, 0], [-step, 0], [0, step], [0, -step]]) if (Math.hypot(dx + x, dz + z) < .9) attempt(angle, dx + x, dz + z);
    for (const change of [turn, -turn]) if (Math.abs(angle + change - quarter) < .07) attempt(angle + change, dx, dz);
    if (best!.score <= before + 1e-9) break;
  }
  const result = best!.fit; result.share = share(result);
  return result.share >= .8 ? result : null;
}

// Paints either only the path or the whole map; everything else stays transparent.
export function paintRobotMap(image: Pixels, whole: boolean): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(image.width * image.height * 4);
  for (let index = 0; index < image.width * image.height; index++) {
    const color = colorAt(image, index), at = index * 4;
    if (color === path) out.set([255, 255, 255, 235], at);
    else if (color === planned) out.set([255, 214, 90, 235], at);
    else if (whole && color !== outside) out.set([color >> 16, color >> 8 & 255, color & 255, wallColors.has(color) ? 230 : 120], at);
  }
  return out;
}

export type RobotZone = { x1: number; y1: number; x2: number; y2: number };
// The robot counts in millimetres with y pointing up. Its own reported position
// and its symbol on the map show where that grid lies on the picture.
export function zoneForRobot(rect: Rect, fit: MapFit, robot: Point, position: Point): RobotZone {
  const at = toPixel(fit, (rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2), turned = Math.round(fit.angle / (Math.PI / 2)) % 2 !== 0;
  const width = (rect[2] - rect[0]) * 1000, depth = (rect[3] - rect[1]) * 1000, half = turned ? [depth / 2, width / 2] : [width / 2, depth / 2];
  const x = position.x + (at.x - robot.x) * metersPerPixel * 1000, y = position.y - (at.y - robot.y) * metersPerPixel * 1000;
  return { x1: Math.round(x - half[0]), y1: Math.round(y - half[1]), x2: Math.round(x + half[0]), y2: Math.round(y + half[1]) };
}
