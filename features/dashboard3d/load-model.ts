import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { SceneInfo } from '@/lib/dashboard-scene';

// Only embedded resources are accepted. Object URLs are released after parsing.
export async function loadApartment(file: File, info: SceneInfo): Promise<{ gltf: GLTF; textures: THREE.Texture[] }> {
  const manager = new THREE.LoadingManager(), urls = new Set<string>();
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:') && !url.startsWith('data:')) throw new Error('External model resources are not supported');
    if (url.startsWith('blob:')) urls.add(url);
    return url;
  });
  try {
    const gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
    const textures = await Promise.all([info.day.texture, ...info.lamps.map(lamp => lamp.texture)].map(async index => {
      const texture = await gltf.parser.getDependency('texture', index) as THREE.Texture | null;
      if (!texture) throw new Error('Light layer missing');
      texture.colorSpace = THREE.NoColorSpace; texture.generateMipmaps = false; texture.minFilter = texture.magFilter = THREE.LinearFilter;
      return texture;
    }));
    return { gltf, textures };
  } finally { for (const url of urls) URL.revokeObjectURL(url); }
}
