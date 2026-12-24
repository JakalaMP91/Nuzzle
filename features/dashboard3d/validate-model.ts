import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Validate without creating a WebGL renderer and before replacing any stored data.
export async function validateModel(file: File): Promise<void> {
  const buffer = await file.arrayBuffer();
  const bytes = new DataView(buffer);
  if (bytes.byteLength < 20 || bytes.getUint32(0, true) !== 0x46546c67 || bytes.getUint32(4, true) !== 2 || bytes.getUint32(8, true) !== bytes.byteLength || bytes.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB');
  const jsonLength = bytes.getUint32(12, true);
  if (jsonLength > bytes.byteLength - 20) throw new Error('Invalid GLB');
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))) as {buffers?: {uri?: string}[]; images?: {uri?: string}[]; extensionsRequired?: string[]};
  for (const resource of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (resource.uri !== undefined && (typeof resource.uri !== 'string' || !resource.uri.startsWith('data:'))) throw new Error('External resource');
  }
  const manager = new THREE.LoadingManager();
  const urls = new Set<string>();
  let failed = false;
  let finished = false;
  const release = () => { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  manager.onError = () => { failed = true; };
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:') && !url.startsWith('data:')) { failed = true; throw new Error('External resource'); }
    if (url.startsWith('blob:')) { if (finished) { URL.revokeObjectURL(url); throw new Error('Validation ended'); } urls.add(url); }
    return url;
  });
  try {
    const gltf = await new GLTFLoader(manager).parseAsync(buffer, '');
    try {
      const parser = gltf.parser as unknown as { extensions: Record<string, unknown>; plugins: Record<string, unknown> };
      if ((json.extensionsRequired ?? []).some(name => !parser.extensions[name] && !parser.plugins[name])) throw new Error('Unsupported extension');
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      if (failed || bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray(), ...center.toArray(), ...size.toArray(), size.length()].every(Number.isFinite)) throw new Error('Invalid model');
      const checkedGeometries = new Set<THREE.BufferGeometry>();
      gltf.scene.traverse(object => {
        const geometry = (object as THREE.Mesh).geometry;
        if (!geometry || checkedGeometries.has(geometry)) return;
        checkedGeometries.add(geometry);
        const attributes = [geometry.getAttribute('position'), ...(geometry.morphAttributes.position ?? [])].filter(Boolean);
        for (const attribute of attributes) {
          if (attribute.itemSize < 3) throw new Error('Invalid positions');
          for (let i = 0; i < attribute.count; i++) {
            if (!Number.isFinite(attribute.getX(i)) || !Number.isFinite(attribute.getY(i)) || !Number.isFinite(attribute.getZ(i))) throw new Error('Invalid positions');
          }
        }
      });
    } finally {
      const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
      for (const scene of gltf.scenes) scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) geometries.add(mesh.geometry);
        if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      });
      for (const material of materials) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        material.dispose();
      }
      for (const texture of textures) { if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close(); texture.dispose(); }
      for (const geometry of geometries) geometry.dispose();
    }
  } finally { finished = true; release(); }
}
