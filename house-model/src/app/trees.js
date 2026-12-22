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
function redCedar(seed, count) {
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
    const s = 0.75 + r() * 0.5;
    list.push({ o, u: side.multiplyScalar(s * 0.8), v: grow.multiplyScalar(s), n: out.clone().add(V(0, 0.45, 0)).normalize() });
  }
  return { wood: limb(V(0, -1.5, 0), V(0, 25, 0), 0.5, 0.06, 6), crown: cards(list) };
}

export function buildTrees({ touch, nature }) {
  const mats = {};
  const leafMat = (kind) => {
    const m = new THREE.MeshStandardMaterial({ map: typeof kind === 'string' ? sprite(kind) : kind, roughness: 0.75, side: THREE.DoubleSide, alphaTest: 0.42 });
    // light both sides of a card alike, from the crown's rounded shape
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
        'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        // distant leaves shrink to a haze and would drop out: thicken them as they get smaller
        .replace('#include <alphatest_fragment>', `#ifdef USE_MAP
          { vec2 px = vMapUv * vec2(textureSize(map, 0)); vec2 a = dFdx(px); vec2 b = dFdy(px);
            diffuseColor.a *= 1.0 + 0.32 * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }
          #endif
          #include <alphatest_fragment>`);
    };
    m.customProgramCacheKey = () => 'leaf';
    return m;
  };
  const N = nature;
  mats.leaf = leafMat(N ? N.oak : 'leaf');
  mats.ash = N && leafMat(N.ash);
  mats.spruce = leafMat(N ? N.pine : 'spruce');
  mats.bark = N ? new THREE.MeshStandardMaterial({ map: N.bark, normalMap: N.barkN, roughness: 1 })
    : new THREE.MeshStandardMaterial({ color: '#5f5144', roughness: 1 });

  const k = touch ? 0.55 : 1;
  // photographed oaks and ash, sized so a mature one stands about 55 ft; drawn ones if the files did not load
  const real = (g, tall, mat) => ({ ...g, k: tall / g.height, mat });
  const near = {
    leaf: N ? [real(N.oakA, 54, 'leaf'), real(N.oakB, 46, 'leaf'), real(N.ashA, 50, 'ash')] : [31, 47, 73].map((s) => broadleaf(s, 430 * k, 1.75 / Math.sqrt(k), 6)),
    spruce: N ? [redCedar(11, 2600), redCedar(29, 2300)] : [11, 29].map((s) => spruce(s, Math.round(17 * Math.sqrt(k)), Math.round(11 * Math.sqrt(k)), 1 / Math.sqrt(k))),
  };
  const far = { leaf: N ? [real(N.oakFar, 34, 'leaf')] : [broadleaf(91, 85, 3.4, 0)], spruce: [N ? redCedar(92, 420) : spruce(92, 8, 6, 1.5)] };

  const out = [];
  const plant = (kinds, items, shadow) => {
    const bins = new Map();
    items.forEach((t, i) => {
      const kind = t.evergreen ? 'spruce' : 'leaf';
      const key = `${kind}${i % kinds[kind].length}`;
      if (!bins.has(key)) bins.set(key, { kind, g: kinds[kind][i % kinds[kind].length], list: [] });
      bins.get(key).list.push(t);
    });
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (const { kind, g, list } of bins.values()) {
      for (const part of ['wood', 'crown']) {
        const mesh = new THREE.InstancedMesh(g[part], part === 'wood' ? mats.bark : mats[g.mat || kind], list.length);
        list.forEach((t, i) => {
          m4.compose(new THREE.Vector3(t.x, t.z, t.y), q.setFromAxisAngle(up, t.turn), new THREE.Vector3(t.s * t.fat, t.s, t.s * t.fat).multiplyScalar(g.k || 1));
          mesh.setMatrixAt(i, m4);
          if (part === 'crown') {
            if (g.mat) col.setRGB(0.66 + t.tone * 0.12, 0.66 + t.tone * 0.12, 0.27 + t.tone * 0.08);
            else if (kind === 'leaf') col.setRGB(0.2 + t.tone * 0.1, 0.27 + t.tone * 0.07, 0.125 + t.tone * 0.035);
            else if (N) col.setRGB(0.42 + t.tone * 0.12, 0.5 + t.tone * 0.1, 0.4 + t.tone * 0.1);
            else col.setRGB(0.15 + t.tone * 0.05, 0.25 + t.tone * 0.07, 0.16 + t.tone * 0.05);
            mesh.setColorAt(i, col);
          }
        });
        mesh.castShadow = shadow;
        mesh.receiveShadow = shadow;
        mesh.computeBoundingSphere();
        out.push(mesh);
      }
    }
  };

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
  plant(near, lot, true);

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
  plant(far, wood, false);
  return out;
}
