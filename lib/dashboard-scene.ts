import { lampEntity } from './dashboard-anchors.ts';

// Optional description embedded by the private Blender pipeline in
// scene.extras.nuzzle. Any other GLB is shown by the generic viewer.
export type Vec3 = [number, number, number];
export type SceneRoom = { id: string; name: string; rect: [number, number, number, number] };
export type LampShape = { kind: 'point'; radius: number } | { kind: 'bar'; length: number; angle: number };
export type SceneLamp = { id: string; name: string; room: string; icon: string; position: Vec3; texture: number; scale: number; shape: LampShape; entity?: string; link?: string };
export type SceneDevice = { id: string; kind: 'laundry' | 'coffee' | 'speaker' | 'vacuum'; name: string; room: string; icon: string; position: Vec3; entities: Record<string, string> };
export type SceneClimate = { room: string; temperature?: string; humidity?: string };
export type SceneInfo = { day: { texture: number; scale: number }; lamps: SceneLamp[]; rooms: SceneRoom[]; walls: { node: string; normal: Vec3 }[]; glass: string; devices?: SceneDevice[]; climate?: SceneClimate[] };

const id = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9_]{1,40}$/.test(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 60;
const numbers = (value: unknown, length: number) => Array.isArray(value) && value.length === length && value.every(n => typeof n === 'number' && Number.isFinite(n));
const entity = (value: unknown) => typeof value === 'string' && /^[a-z_]+\.[a-z0-9_]{1,200}$/.test(value);
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function parseSceneInfo(value: unknown, textures: number): SceneInfo | null {
  if (!value || typeof value !== 'object') return null;
  const info = value as Record<string, unknown>;
  const texture = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < textures;
  const day = info.day as {texture?: unknown; scale?: unknown} | undefined;
  if (info.version !== 1 || !day || !texture(day.texture) || !positive(day.scale) || typeof info.glass !== 'string') return null;
  if (!Array.isArray(info.rooms) || !info.rooms.length || info.rooms.length > 40 || !info.rooms.every(room => room && id(room.id) && text(room.name) && numbers(room.rect, 4) && room.rect[0] < room.rect[2] && room.rect[1] < room.rect[3])) return null;
  const rooms = info.rooms as SceneRoom[];
  if (!Array.isArray(info.lamps) || info.lamps.length > 32 || !info.lamps.every(lamp => lamp && id(lamp.id) && text(lamp.name) && typeof lamp.icon === 'string' && rooms.some(room => room.id === lamp.room) && numbers(lamp.position, 3) && texture(lamp.texture) && positive(lamp.scale) && (lamp.entity === undefined || (typeof lamp.entity === 'string' && lampEntity.test(lamp.entity))) && (lamp.link === undefined || text(lamp.link)) && lamp.shape &&
    (lamp.shape.kind === 'point' ? positive(lamp.shape.radius) : lamp.shape.kind === 'bar' && positive(lamp.shape.length) && Number.isFinite(lamp.shape.angle)))) return null;
  if (new Set(info.lamps.map(lamp => lamp.id)).size !== info.lamps.length || new Set(rooms.map(room => room.id)).size !== rooms.length) return null;
  if (!Array.isArray(info.walls) || info.walls.length > 16 || !info.walls.every(wall => wall && typeof wall.node === 'string' && numbers(wall.normal, 3))) return null;
  if (info.devices !== undefined && (!Array.isArray(info.devices) || info.devices.length > 20 || new Set(info.devices.map(device => device?.id)).size !== info.devices.length || !info.devices.every(device => device && id(device.id) && ['laundry', 'coffee', 'speaker', 'vacuum'].includes(device.kind) && text(device.name) && typeof device.icon === 'string' && rooms.some(room => room.id === device.room) && numbers(device.position, 3) && device.entities && typeof device.entities === 'object' && Object.values(device.entities).every(entity)))) return null;
  if (info.climate !== undefined && (!Array.isArray(info.climate) || info.climate.length > 40 || !info.climate.every(item => item && rooms.some(room => room.id === item.room) && [item.temperature, item.humidity].every(value => value === undefined || entity(value))))) return null;
  return info as unknown as SceneInfo;
}

export function readSceneInfo(buffer: ArrayBuffer): SceneInfo | null {
  try {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a) return null;
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))));
    return parseSceneInfo(json.scenes?.[json.scene ?? 0]?.extras?.nuzzle, json.textures?.length ?? 0);
  } catch { return null; }
}

export function roomAt(rooms: SceneRoom[], x: number, z: number): SceneRoom | null {
  return rooms.find(({rect}) => x >= rect[0] && x <= rect[2] && z >= rect[1] && z <= rect[3]) ?? null;
}
