// Shared bits for both scenes: renderer, neon environment for reflections, bloom, window textures, font.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';

export const NEON = { lime: 0xC6FF3D, pink: 0xFF3D8B, cyan: 0x3DF5FF, amber: 0xFFB547, violet: 0x9B6BFF };

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function makeRenderer(W, H, bloom = { strength: .9, radius: .55, threshold: .18 }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, W / H, .5, 2000);
  // neon "room" baked into an environment map so chrome and wet ground reflect coloured light
  const env = new THREE.Scene(); env.background = new THREE.Color(0x030308);
  const strip = (c, x, y, z, w, h, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = ry; env.add(m); };
  strip(0xff3d8b, -8, 2, -10, 10, 1.2); strip(0x3df5ff, 9, 4, -9, 8, .9); strip(0xc6ff3d, 0, -1, -12, 14, .5);
  strip(0xffffff, 0, 9, 0, 30, 3); strip(0xff3d8b, 12, 1, 6, 1, 8, Math.PI / 2); strip(0x3df5ff, -12, 3, 4, 1, 10, Math.PI / 2);
  strip(0x9b6bff, 0, 2, 12, 16, 2); strip(0xffb547, -6, -3, 10, 6, .6);
  // big synthwave gradient panels: cyan sky, a hard white horizon line, hot pink below. This is what makes chrome read as chrome.
  const grad = (z, ry) => { const geo = new THREE.PlaneGeometry(60, 24, 1, 6); const col = [], stops = [[1, 0x7fe6ff], [.62, 0xd8f7ff], [.52, 0xffffff], [.5, 0x0a0418], [.35, 0x7a1a5c], [0, 0xff3d8b]];
    const p = geo.attributes.position; const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const v = (p.getY(i) + 12) / 24; let a = stops[0], b = stops[0]; for (let k = 0; k < stops.length - 1; k++) if (v <= stops[k][0] && v >= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; }
      const f = a[0] === b[0] ? 0 : (a[0] - v) / (a[0] - b[0]); c.set(a[1]).lerp(new THREE.Color(b[1]), f); col.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.position.set(0, 0, z); m.rotation.y = ry; env.add(m); };
  grad(16, 0); grad(-16, 0);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, .02).texture;
  // multisampled target: without this the post-processing pass drops anti-aliasing and every edge goes jagged
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), bloom.strength, bloom.radius, bloom.threshold));
  composer.addPass(new OutputPass());
  return { renderer, scene, camera, composer, THREE };
}

/* lit-window facade texture; 1 texture unit = one 8x8 world-unit block of windows */
export function windowTexture(seed, palette = ['#ffd9a8', '#fff3d6', '#bfe9ff', '#ff9ac4', '#d4ff8f']) {
  const r = rng(seed), c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#05050a'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const lit = r() < .15; const col = lit ? palette[Math.floor(r() * palette.length)] : (r() < .5 ? '#14141f' : '#0b0b14');
    g.fillStyle = col; g.globalAlpha = lit ? .55 + r() * .45 : 1; g.fillRect(x * 32 + 7, y * 32 + 8, 18, 16);
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* a box whose UVs are scaled to its real size so windows keep their proportions */
export function buildingGeo(w, h, d, x, z) {
  const geo = new THREE.BoxGeometry(w, h, d); const uv = geo.attributes.uv, n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const su = ny > .5 ? 0 : (nx > .5 ? d : w) / 14, sv = ny > .5 ? 0 : h / 14;
    uv.setXY(i, uv.getX(i) * su + (x * .13) % 1, uv.getY(i) * sv);
  }
  geo.translate(x, h / 2, z); return geo;
}

export async function loadFont(url) {
  return new Promise((res, rej) => new TTFLoader().load(url, json => res(new Font(json)), undefined, rej));
}

export async function cssFonts() {
  const a = new FontFace('Archivo Black', 'url(fonts/ArchivoBlack.ttf)'); const b = new FontFace('DM Sans', 'url(fonts/DMSans.ttf)', { weight: '100 1000' });
  document.fonts.add(await a.load()); document.fonts.add(await b.load()); await document.fonts.ready;
}

/* sky dome: deep violet up top, hot pink haze on the horizon */
export function sky(scene, top = 0x05030c, mid = 0x1a0b2e, horizon = 0x5a1640) {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(mid) }, c: { value: new THREE.Color(horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 a,b,c; varying vec3 vP; void main(){ float h=vP.y; vec3 col=mix(c,b,smoothstep(0.,.18,h)); col=mix(col,a,smoothstep(.18,.6,h)); gl_FragColor=vec4(col,1.); }' });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), mat); scene.add(m); return m;
}
