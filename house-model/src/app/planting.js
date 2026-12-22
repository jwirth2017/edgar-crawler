// Planting beds along the front of the house, and real grass blades near the
// camera. Decoration only: it follows the walls and paving in the plan and
// never sits on a door, step, drive or walk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { exterior, floors, site } from '../config/house.js';
import { grade } from '../model/terrain.js';
import { patch, LAWN } from './shaders.js';
import { rng } from './surfaces.js';
import { groundPaint } from './materials.js';
import { SITE_EXTENT } from './site.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Is this spot lawn in the site plan (not drive, walk, patio or house)? */
export function isLawn(x, y) {
  const p = groundPaint(x, y);
  if (!p) return false;
  if (floors.main.footprint.some((r) => x > r.x - 0.4 && x < r.x + r.w + 0.4 && y > r.y - 0.4 && y < r.y + r.d + 0.4)) return false;
  return p[1] > p[0] * 1.15 && p[1] > p[2] * 1.4;
}

function build(list) {
  const pos = [];
  const nor = [];
  const uv = [];
  for (const { o, u, v, n } of list) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
    pos.push(o.x + u.x * a + v.x * b, o.y + u.y * a + v.y * b, o.z + u.z * a + v.z * b);
    nor.push(n.x, n.y, n.z);
    uv.push((a + 1) / 2, (b + 1) / 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Leafy mound about 1 ft in radius and 1 ft tall at scale 1, sprigs growing outward. */
function mound(seed, count, size, loose) {
  const r = rng(seed);
  const list = [];
  for (let i = 0; i < count; i++) {
    const a = r() * 6.283;
    const e = Math.asin(Math.pow(r(), 0.8) * 1.05 - 0.05);
    const dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const d = 0.62 + r() * 0.34 + (r() < 0.2 ? loose : 0);
    const o = dir.clone().multiplyScalar(d);
    const grow = dir.clone().multiplyScalar(0.8).add(V(r() - 0.5, r() * 0.9, r() - 0.5)).normalize();
    const side = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(grow).normalize();
    const s = size * (0.7 + r() * 0.6);
    list.push({ o, u: side.multiplyScalar(s), v: grow.multiplyScalar(s), n: dir.clone().add(V(0, 0.35, 0)).normalize() });
  }
  return build(list);
}

function blooms(seed, count, size) {
  const r = rng(seed);
  const list = [];
  for (let i = 0; i < count; i++) {
    const a = r() * 6.283;
    const e = 0.25 + r() * 1.2;
    const dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const o = dir.clone().multiplyScalar(1.0 + r() * 0.08);
    for (let k = 0; k < 3; k++) {
      const f = dir.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.3)).normalize();
      const u = V(0.3, 1, 0.1).cross(f).normalize();
      const v = V().crossVectors(f, u);
      list.push({ o, u: u.multiplyScalar(size), v: v.multiplyScalar(size), n: dir });
    }
  }
  return build(list);
}

/** Arching ornamental grass, 1 ft tall at scale 1. */
function tuft(seed, blades, width, spread) {
  const r = rng(seed);
  const pos = [];
  const nor = [];
  const tone = [];
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.283;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const side = V(-out.z, 0, out.x).multiplyScalar(width);
    const h = 0.6 + r() * 0.45;
    const lean = spread * (0.3 + r());
    const P = (t) => out.clone().multiplyScalar(0.06 + lean * t * t).add(V(0, h * (t - 0.28 * t * t * lean), 0));
    const S = 4;
    for (let s = 0; s < S; s++) {
      const [t0, t1] = [s / S, (s + 1) / S];
      const [p, q] = [P(t0), P(t1)];
      const [w0, w1] = [1 - t0 * 0.8, 1 - t1 * 0.95];
      const a0 = p.clone().addScaledVector(side, w0), b0 = p.clone().addScaledVector(side, -w0);
      const a1 = q.clone().addScaledVector(side, w1), b1 = q.clone().addScaledVector(side, -w1);
      const n = V(out.x * 0.5, 0.8, out.z * 0.5).normalize();
      for (const [v, t] of [[a0, t0], [b0, t0], [b1, t1], [a0, t0], [b1, t1], [a1, t1]]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); tone.push(t, 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tone, 2));
  return g;
}

const flat = (m, key) => patch(m, `flat${key}`, (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
    'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
});

function petals() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = rng(4);
  for (let i = 0; i < 90; i++) {
    const a = r() * 6.283;
    const d = Math.sqrt(r()) * 48;
    const t = 205 + r() * 50;
    g.fillStyle = `rgb(${t},${t},${t * 0.93})`;
    g.save(); g.translate(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); g.rotate(a);
    for (let k = 0; k < 4; k++) { g.rotate(1.571); g.beginPath(); g.ellipse(4.5, 0, 5, 3.6, 0, 0, 6.283); g.fill(); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Beds: { x0, x1, y (wall line), out(x) depth } hugging the front walls, broken at doors, steps and paving. */
function frontBeds() {
  const M = floors.upper.footprint[0];
  const front = M.y + M.d;
  const p = exterior.porch;
  const g = exterior.garage?.footprint[0];
  const wing = floors.main.footprint[1];
  const right = wing ? wing.x + wing.w : M.x + M.w;
  const runs = [[M.x + 0.4, p.x - 1.2], [p.x + p.w + 1.2, right - 0.3]];
  if (g && !exterior.garage.place.angle) runs.push([g.x + 2.6, g.x + g.w - 0.4]);
  return runs.filter(([a, b]) => b - a > 3).map(([x0, x1]) => ({ x0, x1, y: front + 0.3 }));
}

export function buildPlanting({ nature, touch }) {
  if (exterior.style !== 'manor' || !nature) return [];
  const r = rng(77);
  const out = [];
  const leaf = (map, rough = 0.7) => { const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, roughness: rough }); flat(m, 'leaf'); return m; };
  const blade = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
  flat(blade, 'blade');
  patch(blade, 'tone', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = uv.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.35 + 0.85 * vT;');
  });
  const kinds = {
    box: { g: mound(5, touch ? 240 : 620, 0.2, 0.02), m: leaf(nature.ash), col: [0.3, 0.38, 0.2] },
    shrub: { g: mound(8, touch ? 200 : 520, 0.27, 0.16), m: leaf(nature.oak), col: [0.4, 0.46, 0.27] },
    hydra: { g: mound(12, touch ? 160 : 420, 0.27, 0.05), m: leaf(nature.ash), col: [0.46, 0.55, 0.3] },
    bloom: { g: blooms(13, 17, 0.17), m: leaf(petals(), 0.8), col: [0.86, 0.84, 0.74] },
    grass: { g: tuft(3, 95, 0.012, 0.85), m: blade, col: [0.3, 0.33, 0.13] },
    edge: { g: tuft(6, 80, 0.018, 0.85), m: blade, col: [0.17, 0.27, 0.1] },
  };
  const put = Object.fromEntries(Object.keys(kinds).map((k) => [k, []]));
  const plant = (kind, x, y, w, h) => put[kind].push({ x, y, z: grade(x, y) + 0.1, w, h, a: r() * 6.283, t: 0.82 + r() * 0.36 });
  const bedDepth = (x) => 3.9 + 0.55 * Math.sin(x * 0.33 + 1) + 0.3 * Math.sin(x * 0.9);
  const chim = exterior.chimneys || [];
  const beds = frontBeds();
  for (const b of beds) {
    const free = (x, y, pad) => x > b.x0 + pad && x < b.x1 - pad && isLawn(x, y + pad)
      && !chim.some((c) => x > c.x - pad - 0.3 && x < c.x + c.w + pad + 0.3 && y < c.y + c.d + pad);
    // back: clipped evergreens and looser shrubs; middle: hydrangeas and grasses in drifts; front: low edging
    for (let x = b.x0 + 1.4; x < b.x1; x += 2.5 + r() * 0.7) {
      const s = 1.05 + r() * 0.35;
      if (free(x, b.y + 1.25, 0.9)) plant(r() < 0.55 ? 'shrub' : 'box', x, b.y + 1.25, s, s * (1.25 + r() * 0.4));
    }
    for (let x = b.x0 + 0.9; x < b.x1;) {
      const drift = r();
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n && x < b.x1; k++) {
        const y = b.y + 2.55 + (r() - 0.5) * 0.4;
        if (free(x, y, 0.7)) {
          if (drift < 0.42) { const s = 0.85 + r() * 0.25; plant('hydra', x, y, s, s * 1.15); const q = put.hydra[put.hydra.length - 1]; put.bloom.push({ ...q }); }
          else if (drift < 0.72) plant('grass', x, y, 1.5 + r() * 0.5, 2.1 + r() * 0.7);
          else plant('box', x, y, 0.8 + r() * 0.15, 0.95 + r() * 0.2);
        }
        x += 1.75 + r() * 0.35;
      }
    }
    for (let x = b.x0 + 0.5; x < b.x1; x += 0.95 + r() * 0.3) {
      const y = b.y + bedDepth(x) - 0.55;
      if (free(x, y, 0.35)) plant(Math.sin(x * 0.45) > 0 ? 'edge' : 'grass', x, y, 0.75 + r() * 0.2, 0.85 + r() * 0.35);
    }
  }
  // the drive's lawn island: one long, low natural bed, kept under knee height so the door stays in view
  const cd = site.circleDrive;
  const isle = cd && { cx: cd.cx, cy: cd.cy, rx: (cd.rx - cd.width) * 0.62, ry: (cd.ry - cd.width) * 0.5 };
  if (isle) for (let i = 0; i < 150; i++) {
    const a = r() * 6.283;
    const d = Math.sqrt(r()) * 0.93;
    const [x, y] = [isle.cx + Math.cos(a) * d * isle.rx, isle.cy + Math.sin(a) * d * isle.ry];
    const k = r() + d * 0.35;
    if (k < 0.45) plant('grass', x, y, 1.3 + r() * 0.5, 1.7 + r() * 0.6);
    else if (k < 0.78) { const s = 0.75 + r() * 0.2; plant('hydra', x, y, s, s); put.bloom.push({ ...put.hydra[put.hydra.length - 1] }); }
    else plant('edge', x, y, 0.8 + r() * 0.3, 0.8 + r() * 0.3);
  }

  // small bronze uplights tucked behind the shrubs, washing the stone between windows
  uplights.length = 0;
  for (const b of beds) for (let x = b.x0 + 2; x < b.x1; x += 9.5) if (isLawn(x, b.y + 0.8)) uplights.push(V(x, grade(x, b.y) + 0.75, b.y + 1.0));

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = V(0, 1, 0);
  const col = new THREE.Color();
  for (const [k, { g, m, col: c }] of Object.entries(kinds)) {
    if (!put[k].length) continue;
    const mesh = new THREE.InstancedMesh(g, m, put[k].length);
    put[k].forEach((s, i) => {
      mesh.setMatrixAt(i, m4.compose(V(s.x, s.z, s.y), q.setFromAxisAngle(up, s.a), V(s.w, s.h, s.w)));
      mesh.setColorAt(i, col.setRGB(c[0] * s.t, c[1] * s.t, c[2] * s.t));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    out.push(mesh);
  }

  // mulch, mounded a little and feathered into the lawn
  const mulch = new THREE.MeshStandardMaterial({ color: '#4a3527', roughness: 1 });
  patch(mulch, 'mulch', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      diffuseColor.rgb *= 0.45 + 0.9 * vNoise(vWPos.xz * vec2(14.0, 9.0)) * vNoise(vWPos.xz * vec2(31.0, 37.0)) + 0.35 * fbmN(vWPos.xz * 1.3);`)
      .replace('#include <normal_fragment_maps>', `
      normal = normalize(normal + (viewMatrix * vec4(vNoise(vWPos.xz * 16.0) - 0.5, 0.0, vNoise(vWPos.xz * 16.0 + 9.0) - 0.5, 0.0)).xyz * 0.9);`);
  });
  const grid = (nu, nv, at) => {
    const P = [];
    const I = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [x, y, h] = at(i / nu, j / nv); P.push(x, grade(x, y) + h, y); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; const c = a + nu + 1; I.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  };
  const hill = (t) => 0.16 * Math.sqrt(Math.max(0, Math.min(1, t))) - 0.03;
  const geos = beds.map((b) => {
    const n = Math.max(6, Math.round((b.x1 - b.x0) * 2));
    return grid(n, 10, (u, v) => {
      const x = b.x0 + (b.x1 - b.x0) * u;
      // pull the edge back wherever paving comes closer than the bed is deep
      let d = bedDepth(x) * Math.min(1, Math.sqrt(Math.min(u, 1 - u) * (b.x1 - b.x0) / 1.6) + 0.05);
      while (d > 0.3 && !isLawn(x, b.y + d + 0.25)) d -= 0.25;
      return [x, b.y - 0.25 + (d + 0.25) * v, hill((1 - v) * d * 1.2)];
    });
  });
  if (isle) geos.push(grid(64, 8, (u, v) => { const a = -u * 6.2832; const w = 1 + 0.06 * Math.sin(a * 5); return [isle.cx + Math.cos(a) * isle.rx * v * w, isle.cy + Math.sin(a) * isle.ry * v * w, hill((1 - v) * 4)]; }));
  const bed = new THREE.Mesh(mergeGeometries(geos), mulch);
  bed.receiveShadow = true;
  out.push(bed);
  beds.isle = isle;
  inBed = (x, y) => beds.some((b) => x > b.x0 && x < b.x1 && y > b.y - 0.5 && y < b.y + bedDepth(x) - 0.1)
    || (isle && ((x - isle.cx) / isle.rx) ** 2 + ((y - isle.cy) / isle.ry) ** 2 < 0.97);
  return out;
}
export const uplights = [];
let inBed = () => false;

/** Individual grass blades around a low camera, denser close in. Rebuilt when the view settles somewhere new. */
export function createLawn({ touch }) {
  const COUNT = touch ? 0 : 150000;
  const R = 150;
  const r = rng(31);
  const pos = [];
  const nor = [];
  const t = [];
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.283;
    const s = [Math.cos(a) * 0.5, Math.sin(a) * 0.5];
    const l = [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9];
    const o = [(r() - 0.5) * 5, (r() - 0.5) * 5];
    const h = 0.7 + r() * 0.5;
    pos.push(o[0] - s[0], 0, o[1] - s[1], o[0] + s[0], 0, o[1] + s[1], o[0] + l[0] * 5, h, o[1] + l[1] * 5);
    for (let k = 0; k < 3; k++) nor.push(l[0] * 0.5, 1, l[1] * 0.5);
    t.push(0, 0, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  flat(m, 'lawn');
  patch(m, 'lawnblade', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = uv.x;')
      .replace('vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying float vT;\n${LAWN}\nvoid main() {`)
      .replace('#include <map_fragment>', `
        float stripe = mod(floor((vWPos.x - ${SITE_EXTENT[0].toFixed(1)}) / 8.0), 2.0) * 0.09 - 0.045;
        diffuseColor.rgb = lawn(vWPos.xz, length(vViewPosition) + 60.0, stripe) * (0.62 + 0.85 * vT) * vec3(1.06, 1.0, 0.9);`);
  });
  const mesh = new THREE.InstancedMesh(g, m, Math.max(1, COUNT));
  mesh.count = 0;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = V(0, 1, 0);
  let last = null;
  let grown = 0;
  /** Blades stand in random order, so drawing fewer thins the lawn evenly: a third while moving. */
  mesh.userData.thin = (on) => { mesh.count = on ? Math.min(grown, 40000) : grown; };
  mesh.userData.grow = (camera) => {
    const [cx, cz, cy] = camera.position.toArray();
    if (!COUNT || cz - grade(cx, cy) > 14) { mesh.count = grown = 0; last = null; return; }
    const f = camera.getWorldDirection(V());
    const key = [cx / 4, cy / 4, Math.atan2(f.z, f.x) * 3].map(Math.round).join();
    if (key === last) return;
    last = key;
    const rr = rng(9);
    const base = Math.atan2(f.z, f.x);
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.12;
    let n = 0;
    for (let i = 0; i < COUNT; i++) {
      const d = 2 + (R - 2) * Math.pow(rr(), 1.4);
      const a = base + (rr() * 2 - 1) * half;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const s = rr();
      if (!isLawn(x, y) || inBed(x, y)) continue;
      const w = Math.max(0.018, d * 0.00075);
      mesh.setMatrixAt(n++, m4.compose(V(x, grade(x, y) - 0.02, y), q.setFromAxisAngle(up, s * 6.283), V(w, (0.17 + s * 0.12) * Math.max(0.12, Math.min(1, (R - d) / 55)), w)));
    }
    mesh.count = grown = n;
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}
