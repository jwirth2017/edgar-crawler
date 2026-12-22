// Trees: branching trunks with crowns of leaf-cluster cards, instanced so a
// whole wood costs a handful of draw calls. Positions on the lot are fixed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grade } from '../model/terrain.js';
import { landscape } from './site.js';
import { rng } from './surfaces.js';

function sprite(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rng(kind === 'leaf' ? 5 : 8);
  if (kind === 'leaf') {
    for (let i = 0; i < 210; i++) {
      const a = r() * 6.283;
      const d = Math.sqrt(r()) * 104;
      const t = 150 + r() * 95;
      g.save();
      g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
      g.rotate(r() * 6.283);
      g.fillStyle = `rgb(${t * 0.9},${t},${t * 0.62})`;
      g.beginPath(); g.ellipse(0, 0, 13 + r() * 6, 5.5 + r() * 3, 0, 0, 6.283); g.fill();
      g.restore();
    }
  } else {
    // evergreen bough: a stem with drooping needle sprays, pointing up the card (tip at the top)
    g.lineCap = 'round';
    g.strokeStyle = 'rgb(120,96,70)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(128, 254); g.lineTo(128, 24); g.stroke();
    for (let y = 250; y > 8; y -= 5) {
      const reach = 24 + 92 * Math.pow((y + 6) / 256, 0.75);
      for (const s of [-1, 1]) {
        const t = 130 + r() * 95;
        g.strokeStyle = `rgb(${t * 0.78},${t},${t * 0.76})`;
        g.lineWidth = 5 + r() * 4;
        const l = reach * (0.7 + r() * 0.35);
        g.beginPath(); g.moveTo(128, y); g.lineTo(128 + s * l, y - l * (0.42 + r() * 0.2)); g.stroke();
      }
    }
  }
  // spread leaf color under the transparent edge so mipmaps don't pick up black fringes
  const im = g.getImageData(0, 0, 256, 256);
  for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] < 8) { im.data[i] = 130; im.data[i + 1] = 150; im.data[i + 2] = 95; im.data[i + 3] = 1; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function cards(list) {
  const pos = [];
  const nor = [];
  const uv = [];
  for (const { o, u, v, n } of list) {
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of q) {
      pos.push(o.x + u.x * a + v.x * b, o.y + u.y * a + v.y * b, o.z + u.z * a + v.z * b);
      nor.push(n.x, n.y, n.z);
      uv.push((a + 1) / 2, (b + 1) / 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

const limb = (a, b, ra, rb, seg = 6) => {
  const d = new THREE.Vector3().subVectors(b, a);
  return new THREE.CylinderGeometry(rb, ra, d.length(), seg, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
};

/** Broadleaf tree about 27 ft tall at scale 1. */
function broadleaf(seed, count, size, branches) {
  const r = rng(seed);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wood = [limb(V(0, -1.5, 0), V(0.2, 9, 0.1), 0.85, 0.5, 8)];
  const clumps = [{ c: V(0, 20, 0), R: 6.2 }];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 * 1.62 + r() * 0.8;
    const y = 12.5 + (i / 9) * 9 + r() * 1.5;
    const d = 5.6 * Math.sin(Math.PI * Math.min(0.95, 0.35 + ((y - 12) / 13) * 0.6)) + r() * 1.4;
    const c = V(Math.cos(a) * d, y, Math.sin(a) * d);
    clumps.push({ c, R: 3 + r() * 1.7 });
    if (i < branches) wood.push(limb(V(0.2, 7 + i * 0.6, 0.1), c, 0.32, 0.08, 5));
  }
  const mid = V(0, 15.5, 0);
  const total = clumps.reduce((s, k) => s + k.R * k.R, 0);
  const list = [];
  for (const k of clumps) {
    for (let i = 0; i < (count * k.R * k.R) / total; i++) {
      const dir = V(r() - 0.5, r() - 0.42, r() - 0.5).normalize();
      const o = k.c.clone().addScaledVector(dir, k.R * (0.62 + r() * 0.42));
      const face = V(r() - 0.5, r() - 0.5, r() - 0.5).addScaledVector(dir, 0.55).normalize();
      const u = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(face).normalize();
      const v = V().crossVectors(face, u);
      const s = size * (0.75 + r() * 0.5);
      const n = o.clone().sub(mid).normalize().multiplyScalar(0.8).addScaledVector(dir, 0.6).add(V(0, 0.25, 0)).normalize();
      list.push({ o, u: u.multiplyScalar(s), v: v.multiplyScalar(s), n });
    }
  }
  return { wood: mergeGeometries(wood), crown: cards(list) };
}

/** Spruce about 27 ft tall at scale 1. */
function spruce(seed, tiers, per, wide = 1) {
  const r = rng(seed);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const list = [];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = 3 + t * 22.5;
    const len = (7.4 * Math.pow(1 - t, 0.85) + 0.9) * (0.88 + r() * 0.24);
    const n = Math.max(3, Math.round(per * (1 - t * 0.55)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + i * 1.1 + r() * 0.4;
      const droop = -0.32 + t * 0.75 + (r() - 0.5) * 0.15;
      const dir = V(Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop));
      const side = V(-Math.sin(a), (r() - 0.5) * 0.5, Math.cos(a)).normalize();
      list.push({ o: V(0, y, 0).addScaledVector(dir, len / 2), u: side.multiplyScalar(len * 0.4 * wide), v: dir.clone().multiplyScalar(len / 2),
        n: V(Math.cos(a), 0.75, Math.sin(a)).normalize() });
    }
  }
  return { wood: limb(V(0, -1.5, 0), V(0, 25, 0), 0.55, 0.06, 6), crown: cards(list) };
}

/** Eastern red cedar, the native Missouri evergreen: dense, upright, foliage nearly to the ground. About 27 ft tall. */
function redCedar(seed, count, big = 1) {
  const r = rng(seed);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const list = [];
  const lobes = Array.from({ length: 26 }, () => ({ a: r() * 6.283, y: r(), k: 0.75 + r() * 0.5 }));
  for (let i = 0; i < count; i++) {
    const t = 1 - Math.sqrt(1 - r() * 0.985);
    const a = r() * 6.283;
    // ragged outline: lobes of foliage standing out from a tapering column
    let k = 0.82;
    for (const l of lobes) { const da = Math.abs(((a - l.a + 9.425) % 6.283) - 3.1416); k = Math.max(k, l.k * (1 - da * 0.9 - Math.abs(t - l.y) * 7)); }
    const R = 5.6 * Math.pow(1 - t, 0.72) * Math.min(1, 0.7 + t * 4) * k * (0.72 + r() * 0.3) + 0.15;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const o = V(out.x * R, 0.9 + t * 26, out.z * R);
    const grow = out.clone().multiplyScalar(0.55).add(V((r() - 0.5) * 0.7, 0.85, (r() - 0.5) * 0.7)).normalize();
    const side = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(grow).normalize();
    const s = (0.75 + r() * 0.5) * big;
    list.push({ o, u: side.multiplyScalar(s * 0.8), v: grow.multiplyScalar(s), n: out.clone().add(V(0, 0.45, 0)).normalize() });
  }
  return { wood: limb(V(0, -1.5, 0), V(0, 25, 0), 0.5, 0.06, 6), crown: cards(list) };
}

/** Same crown with a fraction of the leaf cards, each drawn larger. */
function thinCrown(g, keep, grow) {
  const P = g.attributes.position;
  const step = g.index ? 4 : 6;                // corners per card
  const pick = ['position', 'normal', 'uv'].map((n) => ({ n, a: g.attributes[n], out: [] }));
  const idx = [];
  let made = 0;
  for (let q = 0; q * step < P.count; q++) {
    if (Math.floor(q * keep) === Math.floor((q - 1) * keep)) continue;
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < step; i++) c.add(v.fromBufferAttribute(P, q * step + i));
    c.divideScalar(step);
    for (let i = 0; i < step; i++) {
      const j = q * step + i;
      v.fromBufferAttribute(P, j).sub(c).multiplyScalar(grow).add(c);
      pick[0].out.push(v.x, v.y, v.z);
      pick[1].out.push(pick[1].a.getX(j), pick[1].a.getY(j), pick[1].a.getZ(j));
      pick[2].out.push(pick[2].a.getX(j), pick[2].a.getY(j));
    }
    if (g.index) for (let i = 0; i < 6; i++) idx.push(g.index.getX(q * 6 + i) - q * 4 + made * 4);
    made++;
  }
  const o = new THREE.BufferGeometry();
  for (const { n, out } of pick) o.setAttribute(n, new THREE.Float32BufferAttribute(out, n === 'uv' ? 2 : 3));
  if (g.index) o.setIndex(idx);
  return o;
}

/** The still's crown: every spray split into three smaller ones, turned and spread about, for finer foliage. */
function fineCrown(g) {
  const parts = [[0.62, 0, 0, 0], [0.54, 0.66, 0.38, 1.9], [0.56, -0.55, -0.5, 4.1]];
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const U = g.attributes.uv;
  const step = g.index ? 4 : 6;
  const pos = []; const nor = []; const uv = []; const idx = [];
  const c = new THREE.Vector3(); const v = new THREE.Vector3(); const e1 = new THREE.Vector3(); const e2 = new THREE.Vector3(); const n = new THREE.Vector3();
  for (let q = 0; q * step < P.count; q++) {
    c.set(0, 0, 0);
    for (let i = 0; i < step; i++) c.add(v.fromBufferAttribute(P, q * step + i));
    c.divideScalar(step);
    e1.fromBufferAttribute(P, q * step).sub(c);
    e2.fromBufferAttribute(P, q * step + 1).sub(c);
    n.crossVectors(e1, e2).normalize();
    parts.forEach(([k, a, b, turn], w) => {
      const base = pos.length / 3;
      for (let i = 0; i < step; i++) {
        const j = q * step + i;
        v.fromBufferAttribute(P, j).sub(c).multiplyScalar(k);
        if (w) v.applyAxisAngle(n, turn + q).applyAxisAngle(e1.clone().normalize(), 0.5 * Math.sin(q * 2.4 + w * 2));
        v.add(c).addScaledVector(e1, a).addScaledVector(e2, b);
        pos.push(v.x, v.y, v.z);
        nor.push(N.getX(j), N.getY(j), N.getZ(j));
        uv.push(U.getX(j), U.getY(j));
      }
      if (g.index) for (let i = 0; i < 6; i++) idx.push(g.index.getX(q * 6 + i) - q * 4 + base);
    });
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (g.index) o.setIndex(idx);
  return o;
}

/** Trunk and main limbs only: drops twigs too thin to notice while moving. */
function thinWood(g, height) {
  if (!g.index) return g;
  const P = g.attributes.position;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const min = height * 0.0042;
  const idx = [];
  for (let i = 0; i < g.index.count; i += 3) {
    const t = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)];
    a.fromBufferAttribute(P, t[0]); b.fromBufferAttribute(P, t[1]); c.fromBufferAttribute(P, t[2]);
    if (Math.min(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > min) idx.push(...t);
  }
  const o = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'uv']) o.setAttribute(n, g.attributes[n]);
  o.setIndex(idx);
  return o;
}

/** A picture of the whole tree on two crossed cards, for the distance. */
function pictureOf(renderer, spec, mats) {
  const g = spec.full;
  g.crown.computeBoundingBox();
  const bb = g.crown.boundingBox;
  const r = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
  const h = bb.max.y;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6f6f6f', 2.6));
  const sun = new THREE.DirectionalLight('#ffffff', 1.2);
  sun.position.set(0.5, 1, 0.8);
  scene.add(sun);
  for (const [geo, m] of [[g.wood, mats.bark], [g.crown, mats[spec.mat]]]) {
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: m.map, color: m === mats.bark ? '#b9a78c' : '#ffffff', side: THREE.DoubleSide, alphaTest: m === mats.bark ? 0 : 0.42 })));
  }
  const cam = new THREE.OrthographicCamera(-r, r, h, 0, 0.1, 10 * h);
  cam.position.set(0, 0, 4 * h);
  const rt = new THREE.WebGLRenderTarget(256, 320, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  const [was, cc, ca] = [renderer.getRenderTarget(), renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha()];
  renderer.setRenderTarget(rt);
  renderer.setClearColor(new THREE.Color(0.17, 0.26, 0.07), 0);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.setRenderTarget(was);
  renderer.setClearColor(cc, ca);
  const quad = (x, z) => ({ o: new THREE.Vector3(0, h / 2, 0), u: new THREE.Vector3(x * r, 0, z * r), v: new THREE.Vector3(0, h / 2, 0), n: new THREE.Vector3(0, 1, 0) });
  const geo = cards([quad(1, 0), quad(0, 1)]);
  const [P, N] = [geo.attributes.position, geo.attributes.normal];
  for (let i = 0; i < P.count; i++) {
    const n = new THREE.Vector3(P.getX(i) / r, 0.35 + 0.6 * (P.getY(i) / h), P.getZ(i) / r).normalize();
    N.setXYZ(i, n.x, n.y, n.z);
  }
  return { geo, map: rt.texture };
}

/**
 * Every tree, in three weights: full, light, and a picture. While you move,
 * near trees use the light version and far ones the picture; the still photo
 * uses the full ones. Trees outside the view are skipped.
 */
export function buildTrees({ touch, nature, renderer }) {
  const mats = {};
  const leafMat = (kind, thicken = 0.24) => {
    const m = new THREE.MeshStandardMaterial({ map: typeof kind === 'string' ? sprite(kind) : kind, roughness: 0.75, side: THREE.DoubleSide, alphaTest: 0.42 });
    // light both sides of a card alike, from the crown's rounded shape
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
        'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        // distant leaves shrink to a haze and would drop out: thicken them as they get smaller
        .replace('#include <alphatest_fragment>', `#ifdef USE_MAP
          { vec2 px = vMapUv * vec2(textureSize(map, 0)); vec2 a = dFdx(px); vec2 b = dFdy(px);
            diffuseColor.a *= 1.0 + ${thicken.toFixed(2)} * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }
          #endif
          #include <alphatest_fragment>`);
    };
    m.customProgramCacheKey = () => `leaf${thicken}`;
    return m;
  };
  const N = nature;
  mats.leaf = leafMat(N ? N.oak : 'leaf');
  mats.ash = N && leafMat(N.ash);
  mats.fine = N && { leaf: leafMat(N.oak, 0.12), ash: leafMat(N.ash, 0.14) };   // the still's crisper leaves
  mats.spruce = leafMat(N ? N.pine : 'spruce');
  mats.bark = N ? new THREE.MeshStandardMaterial({ map: N.bark, normalMap: N.barkN, roughness: 1 })
    : new THREE.MeshStandardMaterial({ color: '#5f5144', roughness: 1 });

  const K = touch ? 0.55 : 1;
  const specs = [];
  const add = (full, mat, k = 1, twigs = 0.22, light = null) => {
    full.crown.computeBoundingBox();
    const height = full.crown.boundingBox.max.y;
    specs.push({ full, mat, k, height: height * k, light: light || { wood: thinWood(full.wood, height), crown: thinCrown(full.crown, twigs, 1.95) } });
    return specs.length - 1;
  };
  // oaks and ash, sized so a mature one stands about 55 ft; simpler drawn trees if the files did not load
  const lotLeaf = N ? [[N.oakA, 54, 'leaf'], [N.oakB, 46, 'leaf'], [N.ashA, 50, 'ash']].map(([g, tall, m]) => add(g, m, tall / g.height))
    : [31, 47, 73].map((q) => add(broadleaf(q, 430 * K, 1.75 / Math.sqrt(K), 6), 'leaf'));
  const lotGreen = N ? [11, 29].map((q) => add(redCedar(q, 2600), 'spruce', 1, 0, redCedar(q, 520, 2.1)))
    : [11, 29].map((q) => add(spruce(q, Math.round(17 * Math.sqrt(K)), Math.round(11 * Math.sqrt(K)), 1 / Math.sqrt(K)), 'spruce', 1, 0.5));
  const farLeaf = [N ? add(N.oakFar, 'leaf', 34 / N.oakFar.height) : add(broadleaf(91, 85, 3.4, 0), 'leaf', 1, 0.5)];
  const farGreen = [N ? add(redCedar(92, 420, 1.6), 'spruce', 1, 0.5) : add(spruce(92, 8, 6, 1.5), 'spruce', 1, 0.5)];
  const trees = [];
  const plant = (leafy, green, items, onLot) => items.forEach((t, i) => {
    const kinds = t.evergreen ? green : leafy;
    trees.push({ ...t, spec: kinds[i % kinds.length], onLot });
  });

  // the lot's own trees, same spots as always
  let s = 99;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const rv = rng(404);
  const look = () => ({ turn: rv() * 6.283, fat: 0.9 + rv() * 0.25, tone: rv() });
  const edge = (x, y) => x < -95 || x > 125 || y < -125 || y > 176;
  const accents = [[-98, -30], [-74, 78], [96, -20], [104, 18], [92, 46], [-66, -70], [100, -92]];
  const lot = [];
  for (let tries = 0; tries < 1200 && lot.length < 75; tries++) {
    let x = -150 + r() * 360;
    let y = -200 + r() * 390;
    if (lot.length < accents.length) [x, y] = accents[lot.length];
    else if (!edge(x, y) || (y > 140 && y < 172)) continue;
    const evergreen = r() < 0.35;
    const size = 0.7 + r() * 0.6;
    if (!evergreen) for (let i = 0; i < 20; i++) r();   // keeps every later tree in its original spot
    lot.push({ x, y, z: grade(x, y) - 0.2, s: size, evergreen, ...look() });
  }
  plant(lotLeaf, lotGreen, lot, true);

  // woods beyond the lot: clumps on the hills, thicker toward the horizon
  const wood = [];
  const want = touch ? 420 : 1100;
  for (let tries = 0; tries < 20000 && wood.length < want; tries++) {
    const a = rv() * 6.283;
    const d = 215 + Math.pow(rv(), 0.8) * 1250;
    const x = 30 + Math.cos(a) * d;
    const y = Math.sin(a) * d;
    if (!landscape.outside(x, y, 14) || landscape.nearRoad(y, 26)) continue;
    const patchy = Math.sin(x * 0.0121 + 1.3) * Math.cos(y * 0.0143 - 0.4) + Math.sin((x + y) * 0.0067) * 0.6;
    if (patchy < 0.62 - d / 1100) continue;
    wood.push({ x, y, z: landscape.height(x, y) - 0.4, s: 1 + rv() * 0.7 + d / 2200, evergreen: rv() < 0.28, ...look() });
  }
  plant(farLeaf, farGreen, wood, false);

  const group = new THREE.Group();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const t of trees) {
    const sp = specs[t.spec];
    t.m = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.z, t.y), q.setFromAxisAngle(up, t.turn), new THREE.Vector3(t.s * t.fat, t.s, t.s * t.fat).multiplyScalar(sp.k));
    const h = sp.height * t.s;
    t.ball = new THREE.Sphere(new THREE.Vector3(t.x, t.z + h * 0.5, t.y), h * 0.68);
    t.c = new THREE.Color();
    if (!N) t.evergreen ? t.c.setRGB(0.15 + t.tone * 0.05, 0.25 + t.tone * 0.07, 0.16 + t.tone * 0.05) : t.c.setRGB(0.2 + t.tone * 0.1, 0.27 + t.tone * 0.07, 0.125 + t.tone * 0.035);
    else if (t.evergreen) t.c.setRGB(0.5 + t.tone * 0.14, 0.52 + t.tone * 0.1, 0.42 + t.tone * 0.1);
    else t.c.setRGB(0.6 + t.tone * 0.16, 0.62 + t.tone * 0.1, 0.5 + t.tone * 0.1);
  }
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = 0; m.frustumCulled = false; group.add(m); return m; };
  specs.forEach((sp, i) => {
    const mine = trees.filter((t) => t.spec === i);
    const pic = pictureOf(renderer, sp, mats);
    if (N && !touch && mine[0]?.onLot && sp.mat !== 'spruce') sp.full = { ...sp.full, crown: fineCrown(sp.full.crown) };
    const picMat = leafMat(pic.map);
    const weights = [[[sp.full.wood, mats.bark], [sp.full.crown, (mine[0]?.onLot && !touch && mats.fine?.[sp.mat]) || mats[sp.mat]]], [[sp.light.wood, mats.bark], [sp.light.crown, mats[sp.mat]]], [[pic.geo, picMat]]];
    sp.sets = weights.map((parts) => parts.map(([g, m]) => { const o = inst(g, m, mine.length); o.receiveShadow = !!mine[0]?.onLot && parts.length > 1; if (m !== mats.bark) o.setColorAt(0, new THREE.Color(1, 1, 1)); return o; }));
    // shadows need every tree on the lot, in view or not: these are drawn in the shadow pass only
    if (mine[0]?.onLot) for (const [g, m] of weights[1]) {
      const o = inst(g, m, mine.length);
      mine.forEach((t, j) => o.setMatrixAt(j, t.m));
      o.castShadow = true;
      o.onBeforeShadow = () => { o.count = mine.length; };
      o.onAfterShadow = () => { o.count = 0; };
    }
  });
  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  let last = '';
  /** Choose what to draw for this camera; `photo` = the full-weight still. */
  group.userData.update = (camera, photo, all = false) => {
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let key = '';
    for (const t of trees) {
      let w = 3;
      if (all || frustum.intersectsSphere(t.ball)) {
        const d = camera.position.distanceTo(t.ball.center);
        w = photo ? (d < 1200 ? 0 : 2) : d < 190 ? 1 : 2;
      }
      t.w = w;
      key += w;
    }
    if (key === last) return;
    last = key;
    for (const sp of specs) for (const set of sp.sets) for (const o of set) o.count = 0;
    for (const t of trees) {
      if (t.w === 3) continue;
      specs[t.spec].sets[t.w].forEach((o, part, all) => {
        o.setMatrixAt(o.count, t.m);
        if (part === all.length - 1) o.setColorAt(o.count, t.c);
        o.count++;
      });
    }
    for (const sp of specs) for (const set of sp.sets) for (const o of set) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  };
  return group;
}
