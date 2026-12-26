import type { SceneRoom, Vec3 } from './dashboard-scene.ts';

export type View = { target: Vec3; theta: number; phi: number; radius: number };
export type Area = { width: number; height: number; top: number; right: number; bottom: number; left: number };
export type Box = { min: Vec3; max: Vec3 };
export const viewFov = 30;
export const topDownPhi = .0015;

// Smallest distance that keeps the whole box inside the area not covered by
// panels. theta/phi follow THREE.Spherical (y up).
export function fitView(box: Box, theta: number, phi: number, area: Area, margin = 1.06): View {
  const right: Vec3 = [Math.cos(theta), 0, -Math.sin(theta)];
  const back: Vec3 = [Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)];
  const up: Vec3 = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const tan = Math.tan(viewFov * Math.PI / 360) / margin;
  const horizontal = tan * Math.max(area.width - area.left - area.right, 40) / area.height;
  const vertical = tan * Math.max(area.height - area.top - area.bottom, 40) / area.height;
  const corners: Vec3[] = [];
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) corners.push([x, y, z]);
  const target: Vec3 = [0, 1, 2].map(i => (box.min[i] + box.max[i]) / 2) as Vec3;
  let radius = 1;
  for (let round = 0; round < 6; round++) {
    const points = corners.map(corner => { const d = corner.map((value, i) => value - target[i]) as Vec3; return [dot(d, right), dot(d, up), dot(d, back)]; });
    radius = Math.max(...points.map(([x, y, z]) => z + Math.max(Math.abs(x) / horizontal, Math.abs(y) / vertical)));
    const xs = points.map(([x, , z]) => x / (radius - z)), ys = points.map(([, y, z]) => y / (radius - z));
    const shiftX = (Math.max(...xs) + Math.min(...xs)) / 2 * radius, shiftY = (Math.max(...ys) + Math.min(...ys)) / 2 * radius;
    for (let i = 0; i < 3; i++) target[i] += right[i] * shiftX + up[i] * shiftY;
  }
  return { target, theta, phi, radius };
}

export function overviewView(box: Box, area: Area): View {
  const landscape = area.width - area.left - area.right >= area.height - area.top - area.bottom;
  // In portrait the long side of the home runs into the depth of the screen.
  const angles = landscape ? [-.42] : [-1.12, -1.0];
  return angles.map(theta => fitView(box, theta, landscape ? .74 : .66, area)).sort((a, b) => a.radius - b.radius)[0];
}

/** The home from straight above, turned so that it fills the screen; the entrance stays on top when it fits equally well. */
export function planView(box: Box, area: Area): View {
  return [0, 1, 2, 3].map(quarter => fitView(box, quarter * Math.PI / 2, topDownPhi, area))
    .sort((a, b) => Math.abs(a.radius - b.radius) > .05 ? a.radius - b.radius : Math.abs(angleDelta(0, a.theta)) - Math.abs(angleDelta(0, b.theta)))[0];
}

/** Always the same way round: the entrance of the home (-z in the model) points to the top, from wherever the room is entered. */
export function roomView(room: SceneRoom, area: Area): View {
  const [x0, z0, x1, z1] = room.rect;
  const box: Box = { min: [x0 - .15, 0, z0 - .15], max: [x1 + .15, 1.4, z1 + .15] };
  return fitView(box, 0, topDownPhi, area, 1.04);
}

export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

// Outer upper walls are shown only behind the rooms, never in front of them.
export function wallShown(normal: Vec3, theta: number, phi: number): boolean {
  return phi > .38 && normal[0] * Math.sin(theta) + normal[2] * Math.cos(theta) < -.12;
}

// 0 = night, 1 = day. Sun elevation for central Germany, without location access.
export function daylight(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0), day = (date.getTime() - start) / 86400000;
  const declination = -.4093 * Math.cos(2 * Math.PI * (day + 10) / 365.25);
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + 13 / 15;
  const latitude = .9076, hourAngle = (hours - 12) * Math.PI / 12;
  const elevation = Math.asin(Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle));
  const t = Math.min(1, Math.max(0, (elevation + .1) / .26));
  return t * t * (3 - 2 * t);
}
