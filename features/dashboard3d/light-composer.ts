import * as THREE from 'three';

// Blends the pre-rendered daylight and one light layer per lamp into a single
// light map. Rooms are lit without real-time shadows, and light stays inside walls.
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const release = (texture: THREE.Texture) => { texture.dispose(); (texture.image as Partial<ImageBitmap>).close?.(); };
export type LampLayer = { texture: THREE.Texture; scale: number };

export function createLightComposer(renderer: THREE.WebGLRenderer, day: LampLayer, lamps: LampLayer[]) {
  const size = Math.min((day.texture.image as {width: number}).width, renderer.capabilities.maxTextureSize);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const scene = new THREE.Scene(); scene.add(quad); quad.frustumCulled = false;
  const draw = (target: THREE.WebGLRenderTarget, material: THREE.Material) => {
    const previous = renderer.getRenderTarget(); quad.material = material;
    renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(previous);
  };
  // Four greyscale layers share one RGBA texture, so many lamps stay affordable on phones.
  const packs = Array.from({length: Math.ceil(lamps.length / 4)}, () => new THREE.WebGLRenderTarget(size, size, {depthBuffer: false, generateMipmaps: false}));
  const pack = new THREE.ShaderMaterial({ vertexShader, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: Object.fromEntries([0, 1, 2, 3].flatMap(i => [[`t${i}`, {value: null}], [`u${i}`, {value: 0}]])),
    fragmentShader: `varying vec2 vUv; ${[0, 1, 2, 3].map(i => `uniform sampler2D t${i}; uniform float u${i};`).join('')}
      void main() { gl_FragColor = vec4(${[0, 1, 2, 3].map(i => `texture2D(t${i}, vUv).r * u${i}`).join(',')}); }` });
  packs.forEach((target, index) => {
    for (let i = 0; i < 4; i++) { const lamp = lamps[index * 4 + i]; pack.uniforms[`t${i}`].value = (lamp ?? lamps[0]).texture; pack.uniforms[`u${i}`].value = lamp ? 1 : 0; }
    pack.blending = THREE.NoBlending; draw(target, pack);
    // Release each group at once; decoded layers would otherwise pile up in phone memory.
    for (const lamp of lamps.slice(index * 4 || 1, index * 4 + 4)) release(lamp.texture);
  });
  pack.dispose(); if (lamps[0]) release(lamps[0].texture);

  const output = new THREE.WebGLRenderTarget(size, size, {type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false});
  output.texture.channel = 1;
  const colors = lamps.map(() => new THREE.Vector3());
  const blend = new THREE.ShaderMaterial({ vertexShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { day: {value: day.texture}, dayColor: {value: new THREE.Vector3()}, ...(lamps.length ? {colors: {value: colors}} : {}), ...Object.fromEntries(packs.map((target, i) => [`p${i}`, {value: target.texture}])) },
    fragmentShader: `varying vec2 vUv; uniform sampler2D day; uniform vec3 dayColor; ${lamps.length ? `uniform vec3 colors[${lamps.length}];` : ''} ${packs.map((_, i) => `uniform sampler2D p${i};`).join('')}
      void main() { vec3 d = texture2D(day, vUv).rgb; vec3 light = d * d * dayColor; vec4 v;
      ${packs.map((_, i) => `v = texture2D(p${i}, vUv); v *= v; ${['r', 'g', 'b', 'a'].map((c, k) => i * 4 + k < lamps.length ? `light += v.${c} * colors[${i * 4 + k}];` : '').join('')}`).join('\n')}
      gl_FragColor = vec4(light, 1.0); }` });
  return {
    texture: output.texture,
    update(dayColor: THREE.Color, lampColors: THREE.Color[]) {
      blend.uniforms.dayColor.value.set(dayColor.r, dayColor.g, dayColor.b).multiplyScalar(day.scale);
      lampColors.forEach((color, i) => colors[i].set(color.r, color.g, color.b).multiplyScalar(lamps[i].scale));
      draw(output, blend);
    },
    dispose() { packs.forEach(target => target.dispose()); output.dispose(); blend.dispose(); quad.geometry.dispose(); day.texture.dispose(); },
  };
}
