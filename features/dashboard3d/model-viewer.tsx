"use client";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dashboardFarPlane } from '@/lib/dashboard-camera';
import { dashboardLightLevels, lightRepresentation } from '@/lib/dashboard-lighting';
import { markerVisible, nonOverlappingMarkers, type ScreenMarker } from '@/lib/dashboard-marker-visibility';
import type { DashboardAnchor } from '@/lib/dashboard-model-storage';

type Actions = { zoom: (factor: number) => void; orbit: (horizontal: number, vertical: number) => void; pan: (horizontal: number, vertical: number) => void; reset: () => void; placeAt: (x:number,y:number) => void };
export default function ModelViewer({ file, anchors, placing, assigning, pending, blocked, onToggle, onBrightness, onPlace }: { file: File; anchors: (DashboardAnchor & {state:string; brightness?:number; can_dim?:boolean})[]; placing: boolean; assigning:boolean; pending:string; blocked:boolean; onToggle:(entity:string) => void; onBrightness:(entity:string, value:number) => void; onPlace: (position: [number, number, number]) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const actions = useRef<Actions | null>(null);
  const latest = useRef({anchors, placing, onPlace, pending, assigning});
  useLayoutEffect(() => { latest.current = {anchors, placing, onPlace, pending, assigning}; }, [anchors, placing, onPlace, pending, assigning]);
  const markers = useRef(new Map<string, HTMLDivElement>());
  const markerPointer = useRef<{id:number; x:number; y:number; lastX:number; lastY:number; moved:boolean} | null>(null);
  const [status, setStatus] = useState('Modell wird geladen …');
  const [crosshair, setCrosshair] = useState({x:.47,y:.52});
  function markerGesture(run: () => void) {
    return {
      onPointerDown: (event:ReactPointerEvent<HTMLButtonElement>) => { if (!event.isPrimary || event.button !== 0) { markerPointer.current = null; return; } event.currentTarget.setPointerCapture(event.pointerId); markerPointer.current = {id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,moved:false}; },
      onPointerMove: (event:ReactPointerEvent<HTMLButtonElement>) => { const p=markerPointer.current; if (!p || p.id !== event.pointerId) return; if (Math.hypot(p.x-event.clientX,p.y-event.clientY)>6) p.moved=true; if (p.moved) actions.current?.orbit(-(event.clientX-p.lastX)*.005, -(event.clientY-p.lastY)*.005); p.lastX=event.clientX; p.lastY=event.clientY; },
      onPointerCancel: () => { markerPointer.current = null; },
      onClick: (event:ReactMouseEvent<HTMLButtonElement>) => { const p=markerPointer.current; markerPointer.current = null; if (event.detail !== 0 && (!p || p.moved || Math.hypot(p.x-event.clientX,p.y-event.clientY)>6)) return; run(); },
    };
  }
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch { queueMicrotask(() => { if (!cancelled) setStatus('3D-Darstellung nicht verfügbar. WebGL im Browser prüfen.'); }); return () => { cancelled = true; }; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0xd9e0db);
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8c83, 2.3));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1); sun.position.set(6, 12, 8); scene.add(sun);
    // Keep a fixed pool so light changes do not repeatedly recompile shaders.
    const localLights = Array.from({length:4}, () => { const light = new THREE.PointLight(0xffd6a0, 0, 1, 2); scene.add(light); return light; });
    const camera = new THREE.PerspectiveCamera(42, 1, .01, 10000);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.screenSpacePanning = true;
    const resize = () => { const w = container.clientWidth, h = container.clientHeight; if (w && h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); } };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();
    let bounds: { center: THREE.Vector3; radius: number } | null = null;
    let modelRoot: THREE.Group | null = null;
    let visibilitySignature = '';
    const placeAt = (x:number, y:number) => {
      if (!latest.current.placing || !modelRoot) return;
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x*2-1, 1-y*2), camera);
      const hit = ray.intersectObject(modelRoot, true)[0];
      if (hit) latest.current.onPlace([hit.point.x, hit.point.y, hit.point.z]);
    };
    let pointer: {id:number; x:number; y:number} | null = null;
    const down = (event: PointerEvent) => { if (!event.isPrimary || event.button !== 0 || pointer) { pointer = null; return; } pointer = {id:event.pointerId,x:event.clientX,y:event.clientY}; };
    const move = (event: PointerEvent) => { if (pointer && (event.pointerId !== pointer.id || Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y) > 6)) pointer = null; };
    const up = (event: PointerEvent) => {
      const start = pointer; pointer = null;
      if (!start || start.id !== event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y) > 6 || !latest.current.placing || !modelRoot) return;
      const rect = renderer.domElement.getBoundingClientRect();
      placeAt((event.clientX-rect.left)/rect.width, (event.clientY-rect.top)/rect.height);
    };
    renderer.domElement.addEventListener('pointerdown', down); renderer.domElement.addEventListener('pointermove', move); renderer.domElement.addEventListener('pointerup', up); renderer.domElement.addEventListener('pointercancel', () => { pointer = null; });
    renderer.setAnimationLoop(() => {
      controls.update();
      if (bounds) {
        // Panning can move the target arbitrarily far from the model.
        const distance = Math.max(controls.maxDistance, camera.position.distanceTo(bounds.center));
        const far = dashboardFarPlane(distance, bounds.radius);
        if (far !== camera.far) { camera.far = far; camera.updateProjectionMatrix(); }
      }
      camera.updateMatrixWorld();
      const signature = JSON.stringify([camera.matrixWorld.elements, camera.projectionMatrix.elements, container.clientWidth, container.clientHeight, latest.current.anchors, latest.current.pending, latest.current.assigning, !!modelRoot]);
      if (signature !== visibilitySignature) {
        visibilitySignature = signature;
        const candidates: ScreenMarker[] = [];
        for (const anchor of latest.current.anchors) {
          const element = markers.current.get(anchor.entity_id); if (!element) continue;
          const world = new THREE.Vector3(...anchor.position);
          const point = world.clone().project(camera);
          const visible = !!modelRoot && !!bounds && point.z >= -1 && point.z <= 1 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && markerVisible(camera, modelRoot, world);
          element.style.display = '';
          element.style.left = `${(point.x + 1) * 50}%`; element.style.top = `${(1 - point.y) * 50}%`;
          if (visible) candidates.push({id:anchor.entity_id,x:(point.x+1)*container.clientWidth/2,y:(1-point.y)*container.clientHeight/2,width:element.offsetWidth,height:element.offsetHeight,depth:camera.position.distanceTo(world)});
          else element.style.display = 'none';
        }
        const unobscured = nonOverlappingMarkers(candidates);
        for (const candidate of candidates) { const element = markers.current.get(candidate.id); if (element && !unobscured.has(candidate.id)) element.style.display = 'none'; }
      }
      const activeLights = dashboardLightLevels(latest.current.anchors);
      for (let i=0; i<localLights.length; i++) {
        const light = localLights[i], anchor = activeLights[i];
        if (!bounds || !anchor) { light.intensity = 0; continue; }
        const range = bounds.radius * .35;
        light.distance = range;
        light.position.set(anchor.position[0], anchor.position[1] + range * .2, anchor.position[2] + range * .2);
        light.intensity = range * range * 8 * anchor.level;
      }
      renderer.render(scene, camera);
    });
    const manager = new THREE.LoadingManager();
    const objectURLs = new Set<string>();
    let finished = false;
    const releaseURLs = () => { for (const url of objectURLs) URL.revokeObjectURL(url); objectURLs.clear(); };
    manager.setURLModifier(url => {
      if (!url.startsWith('blob:') && !url.startsWith('data:')) throw new Error('External model resources are not supported');
      if (url.startsWith('blob:')) {
        if (finished || cancelled) { URL.revokeObjectURL(url); throw new Error('Model load ended'); }
        objectURLs.add(url);
      }
      return url;
    });
    const loader = new GLTFLoader(manager);

    void file.arrayBuffer().then(buffer => new Promise<THREE.Group>((resolve, reject) => loader.parse(buffer, '', gltf => resolve(gltf.scene), reject)).finally(() => { finished = true; releaseURLs(); })).then(model => {
      if (cancelled) { disposeModel(model); return; }
      scene.add(model); modelRoot = model;
      const box = new THREE.Box3().setFromObject(model);
      if (box.isEmpty()) throw new Error('Empty model');
      const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.length() / 2, .01), fov = THREE.MathUtils.degToRad(camera.fov);
      const limitingFov = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect));
      const distance = radius / Math.sin(limitingFov / 2) * 1.15;
      camera.near = Math.max(radius / 1000, .001); camera.far = dashboardFarPlane(Math.max(distance, radius * 30), radius); camera.updateProjectionMatrix();
      camera.position.copy(center).add(new THREE.Vector3(1, .9, 1).normalize().multiplyScalar(distance));
      controls.target.copy(center); controls.minDistance = radius * .08; controls.maxDistance = radius * 30; controls.update();
      bounds = { center, radius };
      const initialPosition = camera.position.clone(), initialTarget = center.clone();
      actions.current = {
        placeAt,
        zoom: factor => { const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance); camera.position.copy(controls.target).add(offset); controls.update(); },
        orbit: (horizontal, vertical) => { const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); spherical.theta += horizontal; spherical.phi = THREE.MathUtils.clamp(spherical.phi + vertical, .01, Math.PI - .01); camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical)); controls.update(); },
        pan: (horizontal, vertical) => { const scale = camera.position.distanceTo(controls.target) * .08; const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0); const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1); const offset = right.multiplyScalar(horizontal * scale).add(up.multiplyScalar(vertical * scale)); controls.target.add(offset); camera.position.add(offset); controls.update(); },
        reset: () => { controls.target.copy(initialTarget); camera.position.copy(initialPosition); controls.update(); },
      };
      setStatus('Modell geladen');
    }).catch(() => { if (!cancelled) setStatus('Modell konnte nicht geladen werden. Bitte eine gültige GLB-Datei mit eingebetteten Ressourcen wählen.'); });
    return () => { cancelled = true; releaseURLs(); actions.current = null; observer.disconnect(); renderer.setAnimationLoop(null); controls.dispose(); disposeModel(scene); renderer.dispose(); renderer.domElement.remove(); };
  }, [file]);
  return <div className="dashboard3d-viewer"><p className="dashboard3d-model-status" role="status">{status}</p><div className="dashboard3d-canvas" ref={host} aria-label="3D-Modell"><div className="dashboard3d-markers">{anchors.map(anchor => <div key={anchor.entity_id} className="dashboard3d-marker-group" ref={node => { if (node) markers.current.set(anchor.entity_id,node); else markers.current.delete(anchor.entity_id); }}><button type="button" className={`dashboard3d-marker ${anchor.state === 'on' ? 'is-on' : ''}`} disabled={assigning || !!pending || blocked || (anchor.state !== 'on' && anchor.state !== 'off')} aria-label={`${anchor.entity_id} ${anchor.state === 'on' ? 'ausschalten' : anchor.state === 'off' ? 'einschalten' : 'nicht verfügbar'}${lightRepresentation(anchors,anchor.entity_id) === 'marker' ? ', eingeschaltet, nur Markierung' : ''}`} {...markerGesture(() => onToggle(anchor.entity_id))}><span>{anchor.entity_id}</span><span> · {pending === anchor.entity_id ? 'Wird geschaltet …' : anchor.state === 'on' ? (lightRepresentation(anchors,anchor.entity_id) === 'marker' ? 'Ein · nur Markierung' : 'Ein') : anchor.state === 'off' ? 'Aus' : 'Nicht verfügbar'}</span></button>{anchor.can_dim && anchor.state === 'on' && anchor.brightness !== undefined && <div className="dashboard3d-dimmer" role="group" aria-label={`${anchor.entity_id} Helligkeit`}><button type="button" aria-label={`${anchor.entity_id} dunkler`} disabled={assigning || !!pending || blocked || anchor.brightness <= 1} {...markerGesture(() => onBrightness(anchor.entity_id, Math.max(1, anchor.brightness! - 25)))}>−</button><span>Helligkeit {anchor.brightness}/255</span><button type="button" aria-label={`${anchor.entity_id} heller`} disabled={assigning || !!pending || blocked || anchor.brightness >= 255} {...markerGesture(() => onBrightness(anchor.entity_id, Math.min(255, anchor.brightness! + 25)))}>+</button></div>}</div>)}</div></div>
    {placing && <><div className="dashboard3d-crosshair" aria-hidden="true" style={{left:`${crosshair.x*100}%`,top:`${crosshair.y*100}%`}}>⊕</div><div className="dashboard3d-placement" role="group" aria-label="Position mit Tastatur wählen"><button type="button" aria-label="Position nach links" onClick={() => setCrosshair(p=>({...p,x:Math.max(.02,p.x-.02)}))}>←</button><button type="button" aria-label="Position nach rechts" onClick={() => setCrosshair(p=>({...p,x:Math.min(.98,p.x+.02)}))}>→</button><button type="button" aria-label="Position nach oben" onClick={() => setCrosshair(p=>({...p,y:Math.max(.02,p.y-.02)}))}>↑</button><button type="button" aria-label="Position nach unten" onClick={() => setCrosshair(p=>({...p,y:Math.min(.98,p.y+.02)}))}>↓</button><button type="button" onClick={() => actions.current?.placeAt(crosshair.x,crosshair.y)}>Position übernehmen</button></div></>}
    <div className="dashboard3d-controls"><button type="button" onClick={() => actions.current?.zoom(.8)} aria-label="Vergrößern">+</button><button type="button" onClick={() => actions.current?.zoom(1.25)} aria-label="Verkleinern">−</button><button type="button" onClick={() => actions.current?.reset()}>Ansicht zurücksetzen</button></div>
    <div className="dashboard3d-controls" role="group" aria-label="Modell drehen"><button type="button" aria-label="Nach links drehen" onClick={() => actions.current?.orbit(-.2, 0)}>↶</button><button type="button" aria-label="Nach rechts drehen" onClick={() => actions.current?.orbit(.2, 0)}>↷</button><button type="button" aria-label="Nach oben drehen" onClick={() => actions.current?.orbit(0, -.2)}>↑</button><button type="button" aria-label="Nach unten drehen" onClick={() => actions.current?.orbit(0, .2)}>↓</button></div>
    <div className="dashboard3d-controls" role="group" aria-label="Modell verschieben"><button type="button" aria-label="Nach links verschieben" onClick={() => actions.current?.pan(-1, 0)}>←</button><button type="button" aria-label="Nach rechts verschieben" onClick={() => actions.current?.pan(1, 0)}>→</button><button type="button" aria-label="Nach oben verschieben" onClick={() => actions.current?.pan(0, 1)}>↑</button><button type="button" aria-label="Nach unten verschieben" onClick={() => actions.current?.pan(0, -1)}>↓</button></div>
    </div>;
}
function disposeModel(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}
