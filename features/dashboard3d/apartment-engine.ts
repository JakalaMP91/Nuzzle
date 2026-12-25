import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { roomAt, type SceneInfo } from '@/lib/dashboard-scene';
import { angleDelta, overviewView, roomView, viewFov, wallShown, type Area, type Box, type View } from '@/lib/dashboard-view';
import { createLightComposer } from './light-composer';
import { disposeModel } from './dispose-model';

export type Insets = Pick<Area, 'top' | 'right' | 'bottom' | 'left'>;
export type EngineFrame = { project: (position: readonly number[]) => { x: number; y: number; front: boolean }; pixelsPerMeter: number };
type Options = {
  container: HTMLElement; gltf: GLTF; info: SceneInfo; textures: THREE.Texture[]; reducedMotion: boolean; insets: Insets;
  onFrame: (frame: EngineFrame) => void; onTap: (x: number, y: number, room: () => string | null) => void;
  onMoved: (moved: boolean) => void; onLost: () => void;
};
const lampColor = new THREE.Color(1, .7, .43);

export function createApartmentEngine({ container, gltf, info, textures, reducedMotion, insets, onFrame, onTap, onMoved, onLost }: Options) {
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

  let mood = 1, moodGoal = 1, inset = {...insets}, focus: string | null = null, moved = false, frame = 0, dirty = true, lightsDirty = true, disposed = false;
  let last = 0;
  let flight: { from: View; to: View; start: number; duration: number; insetFrom: Insets; insetTo: Insets } | null = null;
  const area = (value: Insets = insets): Area => ({ width: Math.max(1, container.clientWidth), height: Math.max(1, container.clientHeight), ...value });
  const preset = () => { const target = info.rooms.find(item => item.id === focus); return target ? roomView(target, area(), currentView().theta) : overviewView(home, area()); };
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
    if (lightsDirty) { applyLights(); lightsDirty = false; dirty = true; }
    if (dirty) {
      dirty = false; camera.updateMatrixWorld(); renderer.render(scene, camera);
      const {width, height} = area(), point = new THREE.Vector3();
      onFrame({ project: position => { point.set(position[0], position[1], position[2]).project(camera); return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, front: point.z < 1 }; }, pixelsPerMeter: height / (2 * Math.tan(viewFov * Math.PI / 360) * camera.position.distanceTo(controls.target)) });
    }
    if (active) invalidate();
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
  let press: { id: number; x: number; y: number } | null = null;
  const canvas = renderer.domElement;
  const down = (event: PointerEvent) => { press = event.isPrimary && event.button === 0 ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null; invalidate(); };
  const move = (event: PointerEvent) => { if (press && (event.pointerId !== press.id || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8)) press = null; };
  const cancel = () => { press = null; };
  const up = (event: PointerEvent) => {
    const start = press; press = null; if (!start || start.id !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect(); const x = event.clientX - rect.left, y = event.clientY - rect.top; onTap(x, y, () => roomUnder(x, y));
  };
  function roomUnder(x: number, y: number) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / area().width * 2 - 1, 1 - y / area().height * 2), camera);
    const hit = ray.intersectObjects(root.children.filter(object => object.visible && object !== glass), true)[0];
    return hit ? roomAt(info.rooms, hit.point.x, hit.point.z)?.id ?? null : null;
  }
  const visibility = () => { if (!document.hidden) invalidate(); };
  const lost = (event: Event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('webglcontextlost', lost); document.addEventListener('visibilitychange', visibility);

  return {
    start() { resize(); applyView(preset()); invalidate(); },
    setLamps(levels: number[], instant = false) { sources.forEach((source, i) => { source.goal = levels[i] ?? 0; if (instant) source.level = source.goal; }); lightsDirty = true; invalidate(); },
    setMood(value: number, instant = false) { moodGoal = value; if (instant) mood = value; lightsDirty = true; invalidate(); },
    show(next: string | null, nextInsets: Insets) { focus = next; insets = nextInsets; fly(preset()); },
    orbit(theta: number, phi: number) { const view = flight?.to ?? currentView(); fly({...view, theta: view.theta + theta, phi: THREE.MathUtils.clamp(view.phi + phi, .001, controls.maxPolarAngle)}, 180); moved = true; onMoved(true); },
    zoom(factor: number) { const view = flight?.to ?? currentView(); fly({...view, radius: THREE.MathUtils.clamp(view.radius * factor, controls.minDistance, controls.maxDistance)}, 180); moved = true; onMoved(true); },
    refresh() { dirty = true; invalidate(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); controls.dispose(); document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('webglcontextlost', lost);
      composer.dispose(); environment.dispose(); haloTexture.dispose(); for (const {glow} of sources) glow.material.dispose(); disposeModel(scene); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
export type ApartmentEngine = ReturnType<typeof createApartmentEngine>;
