import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { roomAt, type SceneInfo } from '@/lib/dashboard-scene';
import { angleDelta, overviewView, planView, roomView, viewFov, wallShown, type Area, type Box, type View } from '@/lib/dashboard-view';
import { createLightComposer } from './light-composer';
import { metersPerPixel, toPixel, type MapFit, type Rect } from '@/lib/robot-map';
import { disposeModel } from './dispose-model';

export type Insets = Pick<Area, 'top' | 'right' | 'bottom' | 'left'>;
export type EngineFrame = { project: (position: readonly number[]) => { x: number; y: number; front: boolean }; pixelsPerMeter: number };
type Options = {
  container: HTMLElement; gltf: GLTF; info: SceneInfo; textures: THREE.Texture[]; reducedMotion: boolean; insets: Insets;
  onFrame: (frame: EngineFrame) => void; onTap: (x: number, y: number, room: () => string | null, robot: { x: number; y: number } | null) => void;
  onMoved: (moved: boolean) => void; onLeave: () => void; onLost: () => void;
};
const lampColor = new THREE.Color(1, .7, .43);

export function createApartmentEngine({ container, gltf, info, textures, reducedMotion, insets, onFrame, onTap, onMoved, onLeave, onLost }: Options) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(viewFov, 1, .1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion; controls.dampingFactor = .09; controls.rotateSpeed = .7; controls.maxPolarAngle = 1.38; controls.zoomToCursor = true;
  const root = gltf.scene; scene.add(root); root.updateMatrixWorld(true);

  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .04); room.dispose(); pmrem.dispose(); scene.environment = environment.texture;

  const composer = createLightComposer(renderer, {texture: textures[0], scale: info.day.scale}, info.lamps.map((lamp, i) => ({texture: textures[i + 1], scale: lamp.scale})));
  const glass = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(info.glass));
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const walls = info.walls.flatMap(wall => { const node = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(wall.node)); return node ? [{node, normal: wall.normal, opacity: 1, materials: [] as THREE.Material[]}] : []; });
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || object === glass) return;
    const wall = walls.find(item => item.node === object);
    const material = (wall ? (object.material as THREE.MeshStandardMaterial).clone() : object.material) as THREE.MeshStandardMaterial;
    object.material = material; wall?.materials.push(material);
    material.lightMap = composer.texture; material.lightMapIntensity = Math.PI;
    if (material.map) material.map.anisotropy = anisotropy;
  });

  const bounds = new THREE.Box3();
  root.traverse(object => { if (object instanceof THREE.Mesh && !walls.some(wall => wall.node === object)) bounds.expandByObject(object); });
  const home: Box = { min: bounds.min.toArray(), max: [bounds.max.x, Math.min(bounds.max.y, 1.7), bounds.max.z] };
  const limits = new THREE.Box3(new THREE.Vector3(home.min[0], 0, home.min[2]), new THREE.Vector3(home.max[0], 1.5, home.max[2]));

  // Soft contact shadow of the whole home on the backdrop.
  const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 128;
  const context = shadowCanvas.getContext('2d');
  if (context) { context.filter = 'blur(9px)'; context.fillStyle = '#000'; context.fillRect(24, 24, 80, 80); }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry((home.max[0] - home.min[0]) * 1.6, (home.max[2] - home.min[2]) * 1.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, opacity: .34, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set((home.min[0] + home.max[0]) / 2, home.min[1] - .02, (home.min[2] + home.max[2]) / 2); scene.add(shadow);

  // Visible light sources: small bodies plus a warm halo.
  const haloCanvas = document.createElement('canvas'); haloCanvas.width = haloCanvas.height = 128;
  const halo = haloCanvas.getContext('2d');
  if (halo) { const gradient = halo.createRadialGradient(64, 64, 0, 64, 64, 64); gradient.addColorStop(0, 'rgba(255,214,160,.95)'); gradient.addColorStop(.18, 'rgba(255,190,120,.42)'); gradient.addColorStop(.5, 'rgba(255,170,90,.11)'); gradient.addColorStop(1, 'rgba(255,160,80,0)'); halo.fillStyle = gradient; halo.fillRect(0, 0, 128, 128); }
  const haloTexture = new THREE.CanvasTexture(haloCanvas); haloTexture.colorSpace = THREE.SRGBColorSpace;
  const sources = info.lamps.map(lamp => {
    const body = new THREE.Mesh(lamp.shape.kind === 'point' ? new THREE.SphereGeometry(Math.max(.045, lamp.shape.radius * .8), 20, 14) : new THREE.CapsuleGeometry(.016, lamp.shape.length, 4, 10), new THREE.MeshBasicMaterial({color: 0x888888}));
    if (lamp.shape.kind === 'bar') body.rotation.set(0, lamp.shape.angle, Math.PI / 2, 'YXZ');
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    const width = lamp.shape.kind === 'bar' ? Math.min(1.5, lamp.shape.length * .8) : .95; glow.scale.set(width, width, 1);
    body.position.set(...lamp.position); glow.position.set(...lamp.position); scene.add(body, glow);
    return { body, glow, level: 0, goal: 0 };
  });

  // The robot moves on its own; its path lies on the floor and shines faintly through furniture.
  // Flat paint with shading baked into the vertices, because the apartment has no light sources of its own.
  const robotBody = new THREE.Group(), robotLight = new THREE.MeshBasicMaterial({ color: 0x4fc4b5 }), robotPaint = [0xf4f4f1, 0x34373c, 0x101215].map(color => ({ color, material: new THREE.MeshBasicMaterial({ color, vertexColors: true }) }));
  const part = (geometry: THREE.BufferGeometry, paint: number, x: number, y: number, z: number, parent: THREE.Object3D = robotBody) => {
    const normal = geometry.getAttribute('normal'), shade = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) shade.fill(.55 + .45 * Math.max(0, normal.getX(i) * .3 + normal.getY(i) * .85 + normal.getZ(i) * .42), i * 3, i * 3 + 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    const mesh = new THREE.Mesh(geometry, robotPaint[paint].material); mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  // Seen from the side: rounded shell, bumper, laser turret, camera in front (+x) and the turning side brush.
  part(new THREE.LatheGeometry([[0, .012], [.15, .012], [.172, .024], [.175, .05], [.17, .072], [.155, .083], [.12, .088], [0, .09]].map(([x, y]) => new THREE.Vector2(x, y)), 56), 0, 0, 0, 0);
  part(new THREE.CylinderGeometry(.1775, .1775, .034, 40, 1, true, Math.PI * .08, Math.PI * .84), 1, 0, .044, 0);
  part(new THREE.CylinderGeometry(.045, .05, .024, 32), 1, -.035, .1, 0); part(new THREE.CylinderGeometry(.036, .036, .005, 32), 0, -.035, .114, 0);
  part(new THREE.BoxGeometry(.008, .016, .06), 2, .175, .05, 0); part(new THREE.CylinderGeometry(.011, .011, .004, 20), 1, .085, .09, 0);
  const robotBrush = new THREE.Group(); robotBrush.position.set(.13, .008, .11); robotBody.add(robotBrush);
  for (let i = 0; i < 3; i++) { const arm = part(new THREE.BoxGeometry(.075, .004, .008), 2, 0, 0, 0, robotBrush); arm.rotation.y = i * Math.PI * 2 / 3; arm.translateX(.037); }
  const robotShade = new THREE.Mesh(new THREE.CircleGeometry(.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .28, depthWrite: false })); robotShade.position.y = .012; robotShade.renderOrder = 12; robotBody.add(robotShade);
  const robotRing = new THREE.Mesh(new THREE.RingGeometry(.205, .235, 48).rotateX(-Math.PI / 2), robotLight); robotRing.position.y = .018; robotBody.add(robotRing); robotBody.visible = false; scene.add(robotBody);
  // Positions arrive only about twice a minute, so the robot drives to each one over the time that lay between them.
  type Place = { x: number; z: number };
  const robotGoal = new THREE.Vector3(); let robotPlaced = false, robotAsked = 0, robotTimer = 0;
  let drive: { way: Place[]; along: number[]; start: number; duration: number } | null = null;
  let wake: { group: THREE.Group; geometry: THREE.BufferGeometry } | null = null;
  function clearWake() { if (!wake) return; scene.remove(wake.group); wake.geometry.dispose(); wake.group.children.forEach(mesh => ((mesh as THREE.Mesh).material as THREE.Material).dispose()); wake = null; }
  // The newest stretch of the path is not shown at once, it grows behind the robot.
  function layWake(way: Place[]) {
    clearWake(); if (way.length < 3) return;
    const points: number[] = [], faces: number[] = [];
    way.forEach((at, i) => {
      const a = way[Math.max(0, i - 1)], b = way[Math.min(way.length - 1, i + 1)], length = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = -(b.z - a.z) / length * .02, z = (b.x - a.x) / length * .02;
      points.push(at.x + x, .0145, at.z + z, at.x - x, .0145, at.z - z); if (i) faces.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    });
    const geometry = new THREE.BufferGeometry(), group = new THREE.Group(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geometry.setIndex(faces); geometry.setDrawRange(0, 0);
    for (const seen of [true, false]) { const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: seen ? .95 : .3, depthTest: seen, depthWrite: false, toneMapped: false })); mesh.renderOrder = seen ? 11 : 10; mesh.frustumCulled = false; group.add(mesh); }
    group.visible = !!trail; scene.add(group); wake = { group, geometry };
  }
  // Followed live the robot is ahead of the drawn map; the stretch since then is kept here.
  let track: Place[] = [], tracking = false;
  function growTrack() {
    const {x, z} = robotBody.position, last = track[track.length - 1];
    if (last && Math.hypot(x - last.x, z - last.z) < .05) return;
    track.push({ x, z }); if (track.length > 2000) track.shift();
    layWake(track); wake?.geometry.setDrawRange(0, Infinity);
  }
  function moveRobot(now: number) {
    if (!drive) return false;
    const {way, along, start, duration} = drive, done = Math.min(1, Math.max(0, (now - start) / duration)), at = done * along[along.length - 1];
    let i = 1; while (i < along.length - 1 && along[i] < at) i++;
    const span = along[i] - along[i - 1], t = span ? (at - along[i - 1]) / span : 1, a = way[i - 1], b = way[i], ahead = way[Math.min(way.length - 1, i + 2)];
    robotBody.position.set(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t);
    const dx = ahead.x - robotBody.position.x, dz = ahead.z - robotBody.position.z;
    if (Math.hypot(dx, dz) > .02) robotBody.rotation.y += angleDelta(robotBody.rotation.y, Math.atan2(-dz, dx)) * .2;
    robotBrush.rotation.y = now / 160; if (tracking) growTrack(); else wake?.geometry.setDrawRange(0, (i - 1) * 6);
    if (done === 1) { robotBody.position.copy(robotGoal); if (!tracking) wake?.geometry.setDrawRange(0, Infinity); drive = null; }
    return true;
  }
  let trail: { group: THREE.Group; texture: THREE.Texture } | null = null;
  function clearTrail() { if (!trail) return; scene.remove(trail.group); trail.texture.dispose(); trail.group.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); } }); trail = null; }

  // Cleaning plan on the floor: filled where the robot works now, only outlined where it comes later.
  let plan: THREE.Group | null = null;
  function clearPlan() { if (!plan) return; scene.remove(plan); plan.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); } }); plan = null; }
  function layPlan(now: Rect[], next: Rect[]) {
    clearPlan(); if (!now.length && !next.length) return;
    const group = new THREE.Group();
    const lay = ([x0, z0, x1, z1]: Rect, opacity: number) => { for (const seen of [true, false]) { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x27b3a2, transparent: true, opacity: seen ? opacity : opacity * .3, depthTest: seen, depthWrite: false, toneMapped: false })); mesh.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); mesh.renderOrder = seen ? 9 : 8; group.add(mesh); } };
    for (const [rects, fill, edge, line] of [[next, .04, .6, .03], [now, .12, .95, .055]] as [Rect[], number, number, number][]) for (const [x0, z0, x1, z1] of rects) {
      lay([x0, z0, x1, z1], fill);
      lay([x0, z0, x1, z0 + line], edge); lay([x0, z1 - line, x1, z1], edge); lay([x0, z0 + line, x0 + line, z1 - line], edge); lay([x1 - line, z0 + line, x1, z1 - line], edge);
    }
    group.position.y = .04; scene.add(group); plan = group;
  }

  // Rectangle drawn on the floor for the robot.
  const zoneGroup = new THREE.Group(), zoneFill = new THREE.MeshBasicMaterial({ color: 0x4fc4b5, transparent: true, opacity: .3, depthTest: false, toneMapped: false }), zoneEdge = new THREE.MeshBasicMaterial({ color: 0x4fc4b5, transparent: true, depthTest: false, toneMapped: false });
  const flat = (material: THREE.Material, order: number) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material); mesh.renderOrder = order; zoneGroup.add(mesh); return mesh; };
  const zoneArea = flat(zoneFill, 20), zoneLines = [0, 1, 2, 3].map(() => flat(zoneEdge, 21)), zoneCorners = [0, 1, 2, 3].map(() => { const mesh = new THREE.Mesh(new THREE.CircleGeometry(.075, 24).rotateX(-Math.PI / 2), zoneEdge); mesh.renderOrder = 22; zoneGroup.add(mesh); return mesh; });
  zoneGroup.position.y = .02; zoneGroup.visible = false; scene.add(zoneGroup);
  let drawing: ((rect: Rect) => void) | null = null, zone: Rect | null = null, pull: { id: number; x: number; z: number } | null = null;
  function showZone(rect: Rect | null) {
    zone = rect; zoneGroup.visible = !!rect; if (!rect) return;
    const [x0, z0, x1, z1] = rect, width = Math.max(.001, x1 - x0), depth = Math.max(.001, z1 - z0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    zoneArea.position.set(x, 0, z); zoneArea.scale.set(width, 1, depth);
    zoneLines.forEach((line, i) => { if (i < 2) { line.position.set(x, 0, i ? z1 : z0); line.scale.set(width, 1, .025); } else { line.position.set(i === 2 ? x0 : x1, 0, z); line.scale.set(.025, 1, depth); } });
    zoneCorners.forEach((corner, i) => corner.position.set(i % 2 ? x1 : x0, 0, i < 2 ? z0 : z1));
  }
  const floorPoint = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect(), ray = new THREE.Raycaster(), {width, height} = area();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / width * 2 - 1, 1 - (event.clientY - rect.top) / height * 2), camera);
    const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return point && { x: THREE.MathUtils.clamp(point.x, home.min[0], home.max[0]), z: THREE.MathUtils.clamp(point.z, home.min[2], home.max[2]) };
  };
  const drawDown = (event: PointerEvent) => {
    if (!drawing || pull || !event.isPrimary || event.button !== 0) return;
    const at = floorPoint(event); if (!at) return;
    canvas.setPointerCapture(event.pointerId);
    // Near a corner the opposite one stays, anywhere else a new rectangle begins.
    const reach = 26 * 2 * Math.tan(viewFov * Math.PI / 360) * camera.position.distanceTo(controls.target) / area().height;
    const corner = zone && [[0, 1, 2, 3], [2, 1, 0, 3], [0, 3, 2, 1], [2, 3, 0, 1]].find(([x, z]) => Math.hypot(zone![x] - at.x, zone![z] - at.z) < reach);
    pull = corner ? { id: event.pointerId, x: zone![corner[2]], z: zone![corner[3]] } : { id: event.pointerId, ...at };
  };
  const drawMove = (event: PointerEvent) => {
    if (!drawing || !pull || pull.id !== event.pointerId) return;
    const at = floorPoint(event); if (!at) return;
    const next: Rect = [Math.min(at.x, pull.x), Math.min(at.z, pull.z), Math.max(at.x, pull.x), Math.max(at.z, pull.z)];
    showZone(next); drawing(next); dirty = true; invalidate();
  };
  const drawEnd = (event: PointerEvent) => { if (pull?.id === event.pointerId) pull = null; };

  let mood = 1, moodGoal = 1, inset = {...insets}, focus: string | null = null, moved = false, frame = 0, dirty = true, lightsDirty = true, disposed = false;
  let last = 0;
  let flight: { from: View; to: View; start: number; duration: number; insetFrom: Insets; insetTo: Insets } | null = null;
  const area = (value: Insets = insets): Area => ({ width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight), ...value });
  const preset = () => { if (drawing && !focus) return planView(home, area()); const target = info.rooms.find(item => item.id === focus); return target ? roomView(target, area()) : overviewView(home, area()); };
  const spherical = new THREE.Spherical();
  function currentView(): View {
    spherical.setFromVector3(camera.position.clone().sub(controls.target));
    return { target: controls.target.toArray(), theta: spherical.theta, phi: spherical.phi, radius: spherical.radius };
  }
  function applyInsets() {
    const {width, height} = area();
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (inset.right - inset.left) / 2, (inset.bottom - inset.top) / 2, width, height);
  }
  function applyView(view: View) {
    controls.target.set(...view.target);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical.set(view.radius, Math.max(.001, view.phi), view.theta)));
    camera.lookAt(controls.target);
  }
  function setZoomLimits() { const radius = overviewView(home, area()).radius; controls.minDistance = 2; controls.maxDistance = radius * 1.5; }
  function fly(view: View, duration = 850) {
    // Drop remaining damping momentum so it cannot disturb the new view.
    controls.enableDamping = false; controls.update(); controls.enableDamping = !reducedMotion;
    setZoomLimits(); moved = false; onMoved(false);
    if (reducedMotion || !duration) { flight = null; inset = {...insets}; applyInsets(); applyView(view); }
    else flight = { from: currentView(), to: view, start: performance.now(), duration, insetFrom: {...inset}, insetTo: {...insets} };
    invalidate();
  }
  function invalidate() { dirty = true; if (!frame && !disposed && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  function tick(now: number) {
    frame = 0; if (disposed) return;
    const delta = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; let active = false;
    if (flight) {
      const t = Math.min(1, Math.max(0, (now - flight.start) / flight.duration)), e = t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const {from, to, insetFrom, insetTo} = flight, mix = (a: number, b: number) => a + (b - a) * e;
      inset = { top: mix(insetFrom.top, insetTo.top), right: mix(insetFrom.right, insetTo.right), bottom: mix(insetFrom.bottom, insetTo.bottom), left: mix(insetFrom.left, insetTo.left) }; applyInsets();
      applyView({ target: from.target.map((value, i) => mix(value, to.target[i])) as View['target'], theta: from.theta + angleDelta(from.theta, to.theta) * e, phi: mix(from.phi, to.phi), radius: mix(from.radius, to.radius) });
      dirty = active = true; if (t === 1) flight = null;
    } else if (controls.update()) {
      const outside = limits.clampPoint(controls.target, new THREE.Vector3()).sub(controls.target);
      controls.target.add(outside); camera.position.add(outside); dirty = active = true;
    }
    const ease = reducedMotion ? 1 : 1 - Math.exp(-delta * 7);
    const approach = (value: number, goal: number) => Math.abs(goal - value) < .004 ? goal : value + (goal - value) * ease;
    if (mood !== moodGoal) { mood = approach(mood, moodGoal); lightsDirty = active = true; }
    for (const source of sources) if (source.level !== source.goal) { source.level = approach(source.level, source.goal); lightsDirty = active = true; }
    const {theta, phi} = currentView();
    for (const wall of walls) {
      const goal = wallShown(wall.normal, theta, phi) ? 1 : 0;
      if (wall.opacity === goal) continue;
      wall.opacity = approach(wall.opacity, goal); wall.node.visible = wall.opacity > 0; dirty = active = true;
      for (const material of wall.materials) { const transparent = wall.opacity < 1; if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; } material.opacity = wall.opacity; }
    }
    const driving = moveRobot(now); if (driving) dirty = true;
    if (lightsDirty) { applyLights(); lightsDirty = false; dirty = true; }
    if (dirty) {
      dirty = false; camera.updateMatrixWorld(); renderer.render(scene, camera);
      const {width, height} = area(), point = new THREE.Vector3();
      onFrame({ project: position => { point.set(position[0], position[1], position[2]).project(camera); return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, front: point.z < 1 }; }, pixelsPerMeter: height / (2 * Math.tan(viewFov * Math.PI / 360) * camera.position.distanceTo(controls.target)) });
    }
    // A driving robot alone does not need every frame; about 30 a second keep it smooth and spare the battery.
    if (active) invalidate(); else if (driving && !robotTimer) robotTimer = window.setTimeout(() => { robotTimer = 0; invalidate(); }, 25);
  }
  function applyLights() {
    const dayColor = new THREE.Color(.075, .095, .15).lerp(new THREE.Color(.64, .63, .61), mood);
    // Daylight washes lamps out, as it does in reality, but a lit room stays recognisable.
    const strength = 1.5 - .75 * mood;
    composer.update(dayColor, sources.map(source => lampColor.clone().multiplyScalar(source.level * strength)));
    scene.environmentIntensity = .03 + .17 * mood;
    for (const source of sources) {
      (source.body.material as THREE.MeshBasicMaterial).color.setScalar(.12 + .3 * mood).lerp(new THREE.Color(3.2, 2.3, 1.35), source.level);
      source.glow.material.opacity = source.level * (.95 - .4 * mood); source.glow.visible = source.level > .01;
    }
    if (glass instanceof THREE.Mesh) (glass.material as THREE.MeshStandardMaterial).opacity = .1 + .1 * mood;
    shadow.material.opacity = .5 - .2 * mood;
    robotPaint.forEach(({ color, material }) => material.color.setHex(color).multiplyScalar(.3 + .65 * mood));
  }

  let size = '';
  const resize = () => {
    const {width, height} = area(), key = `${width}x${height}`; if (key === size || !container.clientWidth) return;
    size = key; renderer.setSize(width, height, false); applyInsets(); setZoomLimits();
    if (!moved) { flight = null; inset = {...insets}; applyInsets(); applyView(preset()); }
    dirty = true; invalidate();
  };
  const observer = new ResizeObserver(resize); observer.observe(container);
  controls.addEventListener('start', () => { if (flight) { flight = null; inset = {...insets}; applyInsets(); } if (!moved) { moved = true; onMoved(true); } });
  controls.addEventListener('change', invalidate);
  // Zoomed out of a room and let go: back to the whole home. The wheel has no release, so a short pause counts.
  let leaving = 0;
  controls.addEventListener('end', () => { clearTimeout(leaving); leaving = window.setTimeout(() => { if (focus && !flight && !fingers.size && currentView().radius > preset().radius * 1.25) onLeave(); }, wheeled ? 350 : 0); wheeled = false; });
  const fingers = new Set<number>(); let wheeled = false;
  const touch = (event: PointerEvent) => { if (event.type === 'pointerdown') { fingers.add(event.pointerId); clearTimeout(leaving); } else fingers.delete(event.pointerId); }, turn = () => { wheeled = true; };
  let press: { id: number; x: number; y: number } | null = null;
  const canvas = renderer.domElement;
  const down = (event: PointerEvent) => { press = !drawing && event.isPrimary && event.button === 0 ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null; invalidate(); };
  const move = (event: PointerEvent) => { if (press && (event.pointerId !== press.id || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8)) press = null; };
  const cancel = () => { press = null; };
  const up = (event: PointerEvent) => {
    const start = press; press = null; if (!start || start.id !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; onTap(x, y, () => roomUnder(x, y), robotOnScreen());
  };
  function robotOnScreen() { if (!robotBody.visible) return null; const at = robotBody.position.clone().project(camera), {width, height} = area(); return at.z < 1 ? { x: (at.x + 1) * width / 2, y: (1 - at.y) * height / 2 } : null; }
  function roomUnder(x: number, y: number) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / area().width * 2 - 1, 1 - y / area().height * 2), camera);
    const hit = ray.intersectObjects(root.children.filter(object => object.visible && object !== glass), true)[0];
    return hit ? roomAt(info.rooms, hit.point.x, hit.point.z)?.id ?? null : null;
  }
  const visibility = () => { if (!document.hidden) invalidate(); };
  const lost = (event: Event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerdown', drawDown); canvas.addEventListener('pointermove', drawMove); canvas.addEventListener('pointerup', drawEnd); canvas.addEventListener('pointercancel', drawEnd);
  // Before the controls see them, so that their end event already knows about wheel and fingers.
  container.addEventListener('wheel', turn, { capture: true, passive: true }); for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const) container.addEventListener(type, touch, true);
  canvas.addEventListener('webglcontextlost', lost); document.addEventListener('visibilitychange', visibility);

  return {
    start() { resize(); applyView(preset()); invalidate(); },
    setLamps(levels: number[], instant = false) { sources.forEach((source, i) => { source.goal = levels[i] ?? 0; if (instant) source.level = source.goal; }); lightsDirty = true; invalidate(); },
    setMood(value: number, instant = false) { moodGoal = value; if (instant) mood = value; lightsDirty = true; invalidate(); },
    show(next: string | null, nextInsets: Insets) { focus = next; insets = nextInsets; fly(preset()); },
    /** The panel changed its size: keep the angle the person chose, otherwise fit the room again. */
    fit(nextInsets: Insets) { const kept = moved; insets = nextInsets; fly(kept ? flight?.to ?? currentView() : preset(), 250); if (kept) { moved = true; onMoved(true); } },
    orbit(theta: number, phi: number) { const view = flight?.to ?? currentView(); fly({...view, theta: view.theta + theta, phi: THREE.MathUtils.clamp(view.phi + phi, .001, controls.maxPolarAngle)}, 180); moved = true; onMoved(true); },
    zoom(factor: number) { const view = flight?.to ?? currentView(); fly({...view, radius: THREE.MathUtils.clamp(view.radius * factor, controls.minDistance, controls.maxDistance)}, 180); moved = true; onMoved(true); },
    refresh() { dirty = true; invalidate(); },
    /** way leads from the present place of the robot to the new one */
    setRobot(at: Place | null, active: boolean, way?: (from: Place) => Place[], live = false) {
      const now = performance.now(); robotBody.visible = !!at; robotRing.visible = active;
      if (live !== tracking) { tracking = live; track = []; clearWake(); }
      if (!at) { drive = null; robotPlaced = false; clearWake(); }
      else if (!robotPlaced || reducedMotion) { drive = null; clearWake(); robotGoal.set(at.x, 0, at.z); robotBody.position.copy(robotGoal); robotPlaced = true; robotAsked = now; }
      else if (Math.hypot(at.x - robotGoal.x, at.z - robotGoal.z) > .02) {
        const from = { x: robotBody.position.x, z: robotBody.position.z }, route = way?.(from) ?? [from, at], along = [0];
        for (let i = 1; i < route.length; i++) along.push(along[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z));
        const gap = now - robotAsked, length = along[along.length - 1];
        robotGoal.set(at.x, 0, at.z); robotAsked = now; if (!live) layWake(route);
        drive = { way: route, along, start: now, duration: live ? Math.min(6000, Math.max(2000, gap)) : gap > 8000 && gap < 45000 ? gap * 1.05 : Math.min(30000, Math.max(1500, length / .35 * 1000)) };
      }
      dirty = true; invalidate();
    },
    setTrail(map: { canvas: HTMLCanvasElement; fit: MapFit; whole: boolean; at: Place | null } | null) {
      clearTrail();
      if (!map) { track = []; if (tracking) clearWake(); }
      else if (tracking && map.at && track.length) {
        // The new map already contains the path up to its own robot; only what came after stays.
        let near = -1, best = .5; track.forEach((point, i) => { const gap = Math.hypot(point.x - map.at!.x, point.z - map.at!.z); if (gap <= best) { best = gap; near = i; } });
        if (near >= 0) { track = track.slice(near); layWake(track); wake?.geometry.setDrawRange(0, Infinity); }
      }
      if (wake) wake.group.visible = !!map;
      if (map) {
        const pen = !map.whole && !tracking && drive && wake && map.canvas.getContext('2d');
        if (pen) { pen.globalCompositeOperation = 'destination-out'; pen.lineWidth = 22; pen.lineCap = pen.lineJoin = 'round'; pen.beginPath(); for (const place of drive!.way) { const at = toPixel(map.fit, place.x, place.z); pen.lineTo(at.x, at.y); } pen.stroke(); }
        const texture = new THREE.CanvasTexture(map.canvas), width = map.canvas.width * metersPerPixel, depth = map.canvas.height * metersPerPixel, group = new THREE.Group();
        texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = anisotropy;
        // Pixel (0, 0) lies at the origin of the group; the page axes x and y become x and z.
        for (const seen of [true, false]) { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(width / 2, 0, depth / 2), new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: seen ? .95 : .3, depthTest: seen, depthWrite: false, toneMapped: false })); mesh.renderOrder = seen ? 11 : 10; group.add(mesh); }
        group.position.set(map.fit.x, .014, map.fit.z); group.rotation.y = -map.fit.angle; scene.add(group); trail = { group, texture };
      }
      dirty = true; invalidate();
    },
    setPlan(now: Rect[], next: Rect[]) { layPlan(now, next); dirty = true; invalidate(); },
    draw(onZone: ((rect: Rect) => void) | null) { drawing = onZone; pull = null; press = null; controls.enabled = !onZone; showZone(null); dirty = true; invalidate(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); clearTimeout(robotTimer); clearTimeout(leaving); container.removeEventListener('wheel', turn, true); for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const) container.removeEventListener(type, touch, true); clearWake(); observer.disconnect(); controls.dispose(); document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('pointerdown', drawDown); canvas.removeEventListener('pointermove', drawMove); canvas.removeEventListener('pointerup', drawEnd); canvas.removeEventListener('pointercancel', drawEnd); clearTrail();
      composer.dispose(); environment.dispose(); haloTexture.dispose(); for (const {glow} of sources) glow.material.dispose(); disposeModel(scene); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
export type ApartmentEngine = ReturnType<typeof createApartmentEngine>;
