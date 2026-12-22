// Loads the baked tree shapes and leaf / bark photographs in public/nature
// (see tools/bake-trees.cjs). If anything fails to load, trees.js draws its own.
import { stoneLook } from './options.js';
import * as THREE from 'three';

const at = (f) => new URL(`nature/${f}`, document.baseURI).href;

async function shape(name) {
  const res = await fetch(at(`${name}.bin`));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  let o = 4 + hl;
  const take = (T, n) => { const a = new T(buf, o, n); o += n * T.BYTES_PER_ELEMENT; return a; };
  const [wood, crown] = head.parts.map((p) => {
    const P = take(Uint16Array, p.verts * 4);
    const N = take(Int8Array, p.verts * 4);
    const U = take(Uint16Array, p.verts * 2);
    const I = take(Uint32Array, p.idx);
    const pos = new Float32Array(p.verts * 3);
    const uv = new Float32Array(p.verts * 2);
    const nor = new Float32Array(p.verts * 3);
    for (let i = 0; i < p.verts; i++) {
      for (let a = 0; a < 3; a++) { pos[i * 3 + a] = p.lo[a] + (P[i * 4 + a] / 65535) * (p.hi[a] - p.lo[a]); nor[i * 3 + a] = N[i * 4 + a] / 127; }
      uv[i * 2] = (U[i * 2] / 65535) * p.um; uv[i * 2 + 1] = (U[i * 2 + 1] / 65535) * p.um;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    return g;
  });
  // crowns shade as rounded masses: leaf normals lean out from the middle of the tree
  crown.computeBoundingBox();
  const c = crown.boundingBox.getCenter(new THREE.Vector3());
  c.y -= (crown.boundingBox.max.y - crown.boundingBox.min.y) * 0.15;
  const p = crown.attributes.position;
  const n = crown.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c).normalize();
    v.x += n.getX(i) * 0.35; v.y += Math.abs(n.getY(i)) * 0.35; v.z += n.getZ(i) * 0.35;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return { wood, crown, height: crown.boundingBox.max.y };
}

const image = async (f, srgb = true) => {
  const t = await new THREE.TextureLoader().loadAsync(at(f));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Scanned stone, slate and paving plus a photographed golden-hour sky (public/photo). Null if they do not load. */
export async function loadPhotos() {
  try {
    const f = (n, srgb) => image(`../photo/${n}`, srgb);
    const [stone, stoneN, slate, slateN, drive, driveN, sky] = await Promise.all([
      f(stoneLook === 'cool' ? 'stone-cool.webp' : 'stone.webp'), f('stone-n.webp', false), f('slate.webp'), f('slate-n.webp', false), f('drive.webp'), f('drive-n.webp', false), f('sky-golden.webp', false)]);
    const scale = (ft, ...ts) => ts.forEach((t) => { t.repeat.set(1 / ft, 1 / ft); t.anisotropy = 16; });
    scale(20, stone, stoneN);
    scale(21, slate, slateN);
    sky.wrapT = THREE.ClampToEdgeWrapping;
    sky.generateMipmaps = false;
    sky.minFilter = THREE.LinearFilter;
    return { stone, stoneN, slate, slateN, drive, driveN, sky };
  } catch (e) {
    console.warn('Photographed materials did not load; using drawn ones.', e.message);
    return null;
  }
}

/** Swap the manor's drawn stone and slate for the scans. */
export function usePhotos(M, P) {
  for (const m of [M.stone, M.siding]) { m.map = P.stone; m.normalMap = P.stoneN; m.normalScale.setScalar(1.3); m.color.setRGB(1.5, 1.52, 1.6); m.roughness = 0.9; m.needsUpdate = true; }
  M.roof.map = P.slate; M.roof.normalMap = P.slateN; M.roof.normalScale.setScalar(1.2); M.roof.color.setRGB(1.5, 1.5, 1.58); M.roof.roughness = 0.82; M.roof.needsUpdate = true;
}

export async function loadNature() {
  try {
    const [oakA, oakB, ashA, oakFar, oak, ash, pine, bark, barkN] = await Promise.all([
      shape('oak-a'), shape('oak-b'), shape('ash-a'), shape('oak-far'),
      image('oak.webp'), image('ash.webp'), image('cedar.webp'), image('bark-color.jpg'), image('bark-normal.jpg', false),
    ]);
    return { oakA, oakB, ashA, oakFar, oak, ash, pine, bark, barkN };
  } catch (e) {
    console.warn('Tree photographs did not load; using drawn trees.', e.message);
    return null;
  }
}
