"use client";
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dashboardFarPlane } from '@/lib/dashboard-camera';

type Actions = { zoom: (factor: number) => void; orbit: (horizontal: number, vertical: number) => void; pan: (horizontal: number, vertical: number) => void; reset: () => void };
export default function ModelViewer({ file }: { file: File }) {
  const host = useRef<HTMLDivElement>(null);
  const actions = useRef<Actions | null>(null);
  const [status, setStatus] = useState('Modell wird geladen …');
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
    const camera = new THREE.PerspectiveCamera(42, 1, .01, 10000);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.screenSpacePanning = true;
    const resize = () => { const w = container.clientWidth, h = container.clientHeight; if (w && h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); } };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();
    let bounds: { center: THREE.Vector3; radius: number } | null = null;
    renderer.setAnimationLoop(() => {
      controls.update();
      if (bounds) {
        // Panning can move the target arbitrarily far from the model.
        const distance = Math.max(controls.maxDistance, camera.position.distanceTo(bounds.center));
        const far = dashboardFarPlane(distance, bounds.radius);
        if (far !== camera.far) { camera.far = far; camera.updateProjectionMatrix(); }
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
      scene.add(model);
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
        zoom: factor => { const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance); camera.position.copy(controls.target).add(offset); controls.update(); },
        orbit: (horizontal, vertical) => { const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); spherical.theta += horizontal; spherical.phi = THREE.MathUtils.clamp(spherical.phi + vertical, .01, Math.PI - .01); camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical)); controls.update(); },
        pan: (horizontal, vertical) => { const scale = camera.position.distanceTo(controls.target) * .08; const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0); const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1); const offset = right.multiplyScalar(horizontal * scale).add(up.multiplyScalar(vertical * scale)); controls.target.add(offset); camera.position.add(offset); controls.update(); },
        reset: () => { controls.target.copy(initialTarget); camera.position.copy(initialPosition); controls.update(); },
      };
      setStatus('Modell geladen');
    }).catch(() => { if (!cancelled) setStatus('Modell konnte nicht geladen werden. Bitte eine gültige GLB-Datei mit eingebetteten Ressourcen wählen.'); });
    return () => { cancelled = true; releaseURLs(); actions.current = null; observer.disconnect(); renderer.setAnimationLoop(null); controls.dispose(); disposeModel(scene); renderer.dispose(); renderer.domElement.remove(); };
  }, [file]);
  return <div><p role="status">{status}</p><div className="dashboard3d-canvas" ref={host} aria-label="3D-Modell" />
    <div className="dashboard3d-controls"><button type="button" onClick={() => actions.current?.zoom(.8)} aria-label="Vergrößern">+</button><button type="button" onClick={() => actions.current?.zoom(1.25)} aria-label="Verkleinern">−</button><button type="button" onClick={() => actions.current?.reset()}>Ansicht zurücksetzen</button></div>
    <div className="dashboard3d-controls" role="group" aria-label="Modell drehen"><button type="button" aria-label="Nach links drehen" onClick={() => actions.current?.orbit(-.2, 0)}>↶</button><button type="button" aria-label="Nach rechts drehen" onClick={() => actions.current?.orbit(.2, 0)}>↷</button><button type="button" aria-label="Nach oben drehen" onClick={() => actions.current?.orbit(0, -.2)}>↑</button><button type="button" aria-label="Nach unten drehen" onClick={() => actions.current?.orbit(0, .2)}>↓</button></div>
    <div className="dashboard3d-controls" role="group" aria-label="Modell verschieben"><button type="button" aria-label="Nach links verschieben" onClick={() => actions.current?.pan(-1, 0)}>←</button><button type="button" aria-label="Nach rechts verschieben" onClick={() => actions.current?.pan(1, 0)}>→</button><button type="button" aria-label="Nach oben verschieben" onClick={() => actions.current?.pan(0, 1)}>↑</button><button type="button" aria-label="Nach unten verschieben" onClick={() => actions.current?.pan(0, -1)}>↓</button></div>
    <p>Drehen und Verschieben per Maus oder Berührung; die Schaltflächen sind auch per Tastatur bedienbar.</p></div>;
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
