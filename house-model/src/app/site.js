// Terrain, Phase 1 / Phase 2 yard (pool, hot tub, pool house, stub-outs),
// low patio wall and trees.
import * as THREE from 'three';
import { site, phases } from '../config/house.js';
import { grade, terrainHoles, poolHole, retainingWalls } from '../model/terrain.js';
import { siteTexture } from './materials.js';
import { patch, LAWN } from './shaders.js';
import { slabPoly, buildPoolHouseRoof } from './roofs.js';
import { registerLevel, buildLevelWalls, buildLevelFloors, buildLevelFurniture } from './house.js';

export const SITE_EXTENT = [-160, -210, 220, 200]; // x0, y0, x1, y1 (plan feet)

export function buildTerrain(M) {
  const [x0, y0, x1, y1] = SITE_EXTENT;
  const nx = x1 - x0;
  const ny = y1 - y0;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((nx + 1) * (ny + 1) * 3);
  const uv = new Float32Array((nx + 1) * (ny + 1) * 2);
  let k = 0;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i;
      const y = y0 + j;
      pos[k * 3] = x;
      pos[k * 3 + 1] = grade(x, y);
      pos[k * 3 + 2] = y;
      uv[k * 2] = i / nx;
      uv[k * 2 + 1] = 1 - j / ny;
      k++;
    }
  }
  const idx = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const ppf = matchMedia('(pointer: coarse)').matches ? 4 : 10;
  const maps = { 1: siteTexture(site, SITE_EXTENT, ppf, 1), 2: siteTexture(site, SITE_EXTENT, ppf, 2) };
  const mat = new THREE.MeshStandardMaterial({ map: maps[phases.default], roughness: 0.97 });
  // cut the terrain away inside the house footprints, and the pool in Phase 2
  const holes = terrainHoles.slice(0, 3).map((r) => new THREE.Vector4(r.x, r.y, r.x + r.w, r.y + r.d));
  while (holes.length < 3) holes.push(new THREE.Vector4(1e6, 1e6, 1e6, 1e6));
  const poolVec = new THREE.Vector4(1e6, 1e6, 1e6, 1e6);
  holes.push(poolVec);
  const cutHoles = (shader) => {
    shader.uniforms.uHoles = { value: holes };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nuniform vec4 uHoles[4];')
      .replace('void main() {', `void main() {
        for (int i = 0; i < 4; i++) {
          vec4 h = uHoles[i];
          if (vWorldPos.x > h.x && vWorldPos.x < h.z && vWorldPos.z > h.y && vWorldPos.z < h.w) discard;
        }`);
  };
  mat.onBeforeCompile = cutHoles;
  mat.customProgramCacheKey = () => 'holes';
  paintGround(mat, false);
  // the depth pass used for shadows needs the same cut-outs
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mesh.customDepthMaterial.onBeforeCompile = cutHoles;
  mesh.name = 'terrain';
  /** Switch the ground paint and the pool cut-out between phases. */
  mesh.userData.setPhase = (ph) => {
    mat.map = maps[ph];
    mat.needsUpdate = true;
    if (ph === 2) poolVec.set(poolHole.x, poolHole.y, poolHole.x + poolHole.w, poolHole.y + poolHole.d);
    else poolVec.set(1e6, 1e6, 1e6, 1e6);
  };
  mesh.userData.setPhase(phases.default);

  return [mesh, farGround()];
}

/** Scanned exposed-aggregate paving, laid over the painted drive and walks. */
export const paving = { on: { value: 0 }, map: { value: null } };

/** Grass, gravel and paving detail on top of the site paint (or, beyond the lot, instead of it). */
function paintGround(mat, far) {
  const road = `${site.road.y.toFixed(1)}`;
  const half = `${(site.road.width / 2).toFixed(1)}`;
  patch(mat, far ? 'far-ground' : 'ground', (sh) => {
    sh.uniforms.uPave = paving.map;
    sh.uniforms.uPaveOn = paving.on;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform sampler2D uPave; uniform float uPaveOn;\n${LAWN}\nvoid main() {`)
      .replace('#include <map_fragment>', far ? `
        float gd = length(vViewPosition);
        diffuseColor.rgb = lawn(vWPos.xz, gd, 0.0);
        { // mown lot fades into longer meadow grass
          vec2 q = max(abs(vWPos.xz - vec2(${((SITE_EXTENT[0] + SITE_EXTENT[2]) / 2).toFixed(1)}, ${((SITE_EXTENT[1] + SITE_EXTENT[3]) / 2).toFixed(1)})) - vec2(${((SITE_EXTENT[2] - SITE_EXTENT[0]) / 2).toFixed(1)}, ${((SITE_EXTENT[3] - SITE_EXTENT[1]) / 2).toFixed(1)}), 0.0);
          float m = smoothstep(20.0, 260.0, length(q) + fbmN(vWPos.xz * 0.02) * 90.0 - 45.0);
          vec3 field = mix(vec3(0.115, 0.165, 0.045), vec3(0.215, 0.215, 0.085), fbmN(vWPos.xz * 0.006 + 3.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, field * (0.8 + 0.4 * fbmN(vWPos.xz * 0.08)), m * 0.8);
          float rd = abs(vWPos.z - ${road});
          float asph = 1.0 - smoothstep(${half} - 0.15, ${half} + 0.15, rd);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.066, 0.069) * (0.85 + 0.3 * vNoise(vWPos.xz * 6.0)), asph);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.45, 0.09), 1.0 - smoothstep(0.35, 0.45, rd));
        }` : `#include <map_fragment>
        float gd = length(vViewPosition);
        { float g = smoothstep(0.02, 0.09, diffuseColor.g - max(diffuseColor.r * 1.35, diffuseColor.b * 1.6) + 0.03);
          float stripe = mod(floor((vWPos.x - ${SITE_EXTENT[0].toFixed(1)}) / 8.0), 2.0) * 0.09 - 0.045;
          vec3 hard = diffuseColor.rgb * (0.9 + 0.22 * fbmN(vWPos.xz * 0.3) + (vNoise(vWPos.xz * 11.0) - 0.5) * 0.22 * exp(-gd * 0.012));
          if (uPaveOn > 0.0) {
            // two overlapping scales so the scan never lines up with itself, saw-cut joints, tire wear and drying patches
            vec3 a = texture2D(uPave, vWPos.xz / 7.0).rgb;
            vec3 b = texture2D(uPave, mat2(0.8, 0.6, -0.6, 0.8) * vWPos.xz / 10.3).rgb;
            vec3 ag = mix(a, b, smoothstep(0.35, 0.65, fbmN(vWPos.xz * 0.25)));
            float lum = dot(diffuseColor.rgb, vec3(0.33));
            float isDrive = smoothstep(0.42, 0.5, lum);
            vec2 j = abs(fract((vWPos.xz + vec2(4.0, 0.0)) / 12.0) - 0.5) * 12.0;
            float cut = (1.0 - smoothstep(0.02, 0.05 + gd * 0.0008, 6.0 - max(j.x, j.y))) * exp(-gd * 0.008);
            vec3 pv = ag * vec3(1.42, 1.42, 1.36) * (0.72 + 0.5 * fbmN(vWPos.xz * 0.12 + 5.0)) * (0.9 + 0.2 * fbmN(vWPos.xz * 1.1));
            hard = mix(hard, pv * (1.0 - 0.55 * cut), isDrive * uPaveOn);
          }
          diffuseColor.rgb = mix(hard, lawn(vWPos.xz, gd, stripe), g); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float k = 0.35 * exp(-gd * 0.02);
          vec2 q = vWPos.xz * 5.0;
          normal = normalize(normal + (viewMatrix * vec4(vNoise(q) - 0.5, 0.0, vNoise(q + 31.0) - 0.5, 0.0)).xyz * k); }`);
  });
}

/** Rolling country beyond the modeled lot: meets the lot's edge, then lifts into low hills. */
const wave = (x, y) => Math.sin(x * 0.0041 + 0.7) * Math.cos(y * 0.0036 - 0.5) + 0.55 * Math.sin((x - y) * 0.0083 + 2.1) + 0.3 * Math.sin((x * 0.7 + y) * 0.017);
export const landscape = {
  outside: (x, y, pad = 0) => x < SITE_EXTENT[0] - pad || y < SITE_EXTENT[1] - pad || x > SITE_EXTENT[2] + pad || y > SITE_EXTENT[3] + pad,
  nearRoad: (y, pad) => Math.abs(y - site.road.y) < pad,
  height(x, y) {
    const [x0, y0, x1, y1] = SITE_EXTENT;
    const cx = Math.min(x1, Math.max(x0, x));
    const cy = Math.min(y1, Math.max(y0, y));
    const base = grade(cx, cy);
    const d = Math.hypot(x - cx, y - cy);
    const s = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const off = s(20, 420, Math.abs(y - site.road.y));      // the road stays level
    const rise = s(60, 1500, d);
    const level = base + (-4 - base) * s(0, 500, d) * off;
    return level + rise * off * (26 + 34 * wave(x, y)) + 60 * s(1300, 2400, d) * off;
  },
};
function farGround() {
  const [x0, y0, x1, y1] = SITE_EXTENT;
  const axis = (a, b) => {
    const v = [];
    for (let t = a; t <= b + 1e-6; t += 10) v.push(t);
    for (let d = 12, t = b + 12; t < 3200; d *= 1.09, t += d) v.push(t);
    for (let d = 12, t = a - 12; t > -3200; d *= 1.09, t -= d) v.unshift(t);
    return v;
  };
  const xs = axis(x0, x1);
  const ys = axis(y0, y1);
  const pos = [];
  const idx = [];
  for (const y of ys) for (const x of xs) {
    const inside = x > x0 && x < x1 && y > y0 && y < y1;
    pos.push(x, inside ? -40 : landscape.height(x, y), y);
  }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (xs[i] >= x0 && xs[i + 1] <= x1 && ys[j] >= y0 && ys[j + 1] <= y1) continue;
    const a = j * xs.length + i;
    const c = a + xs.length;
    idx.push(a, c, a + 1, a + 1, c, c + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  paintGround(mat, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'countryside';
  return mesh;
}

export function buildPoolAndYard(B, M, lanterns) {
  B.phase = 1;
  stubOutMarkers(B, M);
  B.phase = 2;
  poolAndHotTub(B, M, lanterns);
  poolHouse(B, M, lanterns);
  B.phase = null;
  retainingWall(B, M);
}

/** Phase 1: small capped posts marking the utility stub-outs for Phase 2. */
function stubOutMarkers(B, M) {
  for (const s of site.stubOuts) {
    const z = grade(s.x, s.y);
    B.box('phase1', M.marker, s.x - 0.25, s.x + 0.25, s.y - 0.25, s.y + 0.25, z - 0.5, z + 2.2, { collide: true });
    B.box('phase1', M.markerCap, s.x - 0.35, s.x + 0.35, s.y - 0.35, s.y + 0.35, z + 2.2, z + 2.6);
  }
}

/** Phase 2: 16 x 36 pool and the raised stone hot tub spilling into it. */
function poolAndHotTub(B, M, lanterns) {
  const deck = site.terrain.walkoutGrade;
  const p = phases[2].pool;
  const g = 'phase2';
  const water = deck - 0.45;
  const bottom = deck - p.depth;
  // basin (tile) + coping
  B.box(g, M.poolTile, p.x, p.x + p.w, p.y, p.y + p.d, bottom - 0.5, bottom);
  B.box(g, M.poolTile, p.x - 0.5, p.x, p.y, p.y + p.d, bottom, deck);
  B.box(g, M.poolTile, p.x + p.w, p.x + p.w + 0.5, p.y, p.y + p.d, bottom, deck);
  B.box(g, M.poolTile, p.x - 0.5, p.x + p.w + 0.5, p.y - 0.5, p.y, bottom, deck);
  B.box(g, M.poolTile, p.x - 0.5, p.x + p.w + 0.5, p.y + p.d, p.y + p.d + 0.5, bottom, deck);
  const c = 1.5;
  for (const r of [
    [p.x - c, p.x + p.w + c, p.y - c, p.y], [p.x - c, p.x + p.w + c, p.y + p.d, p.y + p.d + c],
    [p.x - c, p.x, p.y, p.y + p.d], [p.x + p.w, p.x + p.w + c, p.y, p.y + p.d],
  ]) B.box(g, M.trimWhite, ...r, deck - 0.2, deck + 0.12);
  B.box(g, M.water, p.x, p.x + p.w, p.y, p.y + p.d, water - 0.05, water, { shadow: false });
  // sundeck (tanning ledge) at the far end with in-pool loungers
  const sd = p.sundeck;
  if (sd) {
    const top = water - sd.water;
    B.box(g, M.poolTile, p.x, p.x + p.w, p.y, p.y + sd.d, bottom, top);
    B.box(g, M.trimWhite, p.x, p.x + p.w, p.y + sd.d - 0.35, p.y + sd.d, top - 0.05, top + 0.02);   // ledge nosing
    const n = sd.loungers || 0;
    for (let i = 0; i < n; i++) {
      const cx = p.x + (p.w * (i + 0.5)) / n;
      const y0 = p.y + 1.2;
      const y1 = y0 + 5.8;
      B.box(g, M.poolLounger, cx - 1.1, cx + 1.1, y0 + 1.6, y1, top, top + 0.85);                // seat, mostly in the water
      B.box(g, M.poolLounger, cx - 1.1, cx + 1.1, y0, y0 + 1.7, top, top + 1.5);                // raised back end
      B.box(g, M.poolLounger, cx - 1.1, cx + 1.1, y0 - 0.1, y0 + 0.3, top, top + 2.1);          // backrest
    }
  }
  B.collider(p.x, p.x + p.w, p.y, p.y + p.d, bottom, deck + 4);   // keep walkers out of the water

  const h = phases[2].hotTub;
  const zt = deck + h.raised;
  B.box(g, M.stone, h.x, h.x + h.w, h.y, h.y + 0.8, deck - 2, zt, { collide: true });
  B.box(g, M.stone, h.x, h.x + h.w, h.y + h.d - 0.8, h.y + h.d, deck - 2, zt, { collide: true });
  B.box(g, M.stone, h.x, h.x + 0.8, h.y, h.y + h.d, deck - 2, zt, { collide: true });
  B.box(g, M.stone, h.x + h.w - 0.8, h.x + h.w, h.y, h.y + h.d, deck - 2, zt, { collide: true });
  // coping ring on top of the stone walls (open in the middle so the water shows)
  const cp = 1.1;
  for (const r of [
    [h.x - 0.3, h.x + h.w + 0.3, h.y - 0.3, h.y + cp - 0.3], [h.x - 0.3, h.x + h.w + 0.3, h.y + h.d - cp + 0.3, h.y + h.d + 0.3],
    [h.x - 0.3, h.x + cp - 0.3, h.y + cp - 0.3, h.y + h.d - cp + 0.3], [h.x + h.w - cp + 0.3, h.x + h.w + 0.3, h.y + cp - 0.3, h.y + h.d - cp + 0.3],
  ]) B.box(g, M.trimWhite, ...r, zt, zt + 0.25);
  B.box(g, M.poolTile, h.x + 0.8, h.x + h.w - 0.8, h.y + 0.8, h.y + h.d - 0.8, deck - 2.5, deck - 2);
  B.box(g, M.water, h.x + 0.8, h.x + h.w - 0.8, h.y + 0.8, h.y + h.d - 0.8, zt - 0.4, zt - 0.3, { shadow: false });
  const sx = h.x + h.w / 2;
  B.box(g, M.water, sx - 1.5, sx + 1.5, h.y - 0.35, h.y - 0.25, water, zt - 0.3, { shadow: false });
}

/** Phase 2: ~800 sq ft pool house, built with the same wall / opening / floor code as the house. */
function poolHouse(B, M, lanterns) {
  const ph = phases[2].poolHouse;
  registerLevel('poolhouse', ph);
  buildLevelWalls(B, M, 'poolhouse');
  buildLevelFloors(B, M, 'poolhouse');
  buildLevelFurniture(B, M, 'poolhouse');
  const f = ph.footprint[0];
  const z = ph.floor;
  const deck = site.terrain.walkoutGrade;
  // stone foundation skirt down to grade
  let low = z;
  for (const [x, y] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.d], [f.x + f.w, f.y + f.d]]) low = Math.min(low, grade(x, y));
  B.box('poolhouse', M.stone, f.x - 0.3, f.x + f.w + 0.3, f.y - 0.3, f.y + f.d + 0.3, low - 1, z - 0.5);
  // flat ceiling over the bath (the great room is vaulted to the roof)
  const bath = ph.rooms.find((r) => r.use === 'bath');
  if (bath) B.box('poolhouse', M.drywall, bath.x, bath.x + bath.w, bath.y, bath.y + bath.d, z + ph.ceiling, z + ph.ceiling + 0.3);
  // covered porch facing the pool: stone floor, cedar posts on stone bases, beam
  const p = ph.porch;
  B.box('poolhouse', M.stone, p.x, p.x + p.w, p.y, p.y + p.d, deck - 0.5, z);
  B.surface(p.x, p.x + p.w, p.y, p.y + p.d, z, 'poolhouse-porch');
  const eave = z + ph.wallTop;
  // the porch's open edge faces the pool: '+y' (default), '-y', '+x' or '-x'
  const face = p.faces || '+y';
  const alongY = face[1] === 'x';                      // porch runs along y when it faces ±x
  const open = { '+y': p.y + p.d, '-y': p.y, '+x': p.x + p.w, '-x': p.x }[face];
  const wall = { '+y': p.y, '-y': p.y + p.d, '+x': p.x, '-x': p.x + p.w }[face];
  const inward = face[0] === '+' ? -1 : 1;             // from the open edge toward the building
  const [a0, len] = alongY ? [p.y, p.d] : [p.x, p.w];
  const at = (t, off) => (alongY ? [off, t] : [t, off]);   // (along, across) → plan (x, y)
  const sq = (t, off, r, z0, z1, mat, opts) => {
    const [x, y] = at(t, off);
    B.box('poolhouse', mat, x - r, x + r, y - r, y + r, z0, z1, opts);
  };
  const posts = 3;
  for (let i = 0; i < posts; i++) {
    const t = a0 + 0.6 + ((len - 1.2) * i) / (posts - 1);
    const off = open + inward * 0.7;
    sq(t, off, 0.9, z, z + 2.5, M.stone, { collide: true });
    sq(t, off, 0.45, z + 2.5, eave - 0.6, M.cedar, { collide: true });
  }
  {
    const o0 = open + inward * 1.2;
    const o1 = open + inward * 0.2;
    const [lo, hi] = [Math.min(o0, o1), Math.max(o0, o1)];
    if (alongY) B.box('poolhouse', M.cedar, lo, hi, p.y, p.y + p.d, eave - 0.9, eave);
    else B.box('poolhouse', M.cedar, p.x, p.x + p.w, lo, hi, eave - 0.9, eave);
  }
  // lanterns on the building wall at each end of the porch
  for (const t of [a0 + 2, a0 + len - 2]) {
    const out = -inward;                               // from the wall out onto the porch
    const [x0, y0] = at(t, wall + out * 0.25);
    const [x1, y1] = at(t, wall + out * 0.7);
    const [lx0, ly0] = at(t, wall + out * 0.3);
    const [lx1, ly1] = at(t, wall + out * 0.8);
    if (alongY) {
      B.box('poolhouse', M.black, Math.min(x0, x1), Math.max(x0, x1), t - 0.35, t + 0.35, z + 6, z + 7.4);
      B.box('poolhouse', M.lantern, Math.min(lx0, lx1), Math.max(lx0, lx1), t - 0.25, t + 0.25, z + 6.2, z + 7.2, { shadow: false });
    } else {
      B.box('poolhouse', M.black, t - 0.35, t + 0.35, Math.min(y0, y1), Math.max(y0, y1), z + 6, z + 7.4);
      B.box('poolhouse', M.lantern, t - 0.25, t + 0.25, Math.min(ly0, ly1), Math.max(ly0, ly1), z + 6.2, z + 7.2, { shadow: false });
    }
  }
  buildPoolHouseRoof(B, M, ph, 'poolhouse');
}

/**
 * Retaining wall along the motor court's edge where the ground drops away:
 * stone face from the lawn up to a 6" curb above the court, white cap, and a
 * black guard rail on top wherever the drop is over 2'-6".
 */
function retainingWall(B, M) {
  const court = site.terrain.courtGrade;
  for (const run of retainingWalls()) {
    const [nx, ny] = run.n;
    for (let i = 0; i < run.pts.length - 1; i++) {
      const [ax, ay] = run.pts[i];
      const [bx, by] = run.pts[i + 1];
      const h = Math.max(run.h[i], run.h[i + 1]);
      const len = Math.hypot(bx - ax, by - ay) + 0.15;
      const t = 1;                                     // wall thickness, just outside the court's edge
      const mx = (ax + bx) / 2 + nx * t / 2;
      const my = (ay + by) / 2 + ny * t / 2;
      const rot = -Math.atan2(by - ay, bx - ax);
      const place = (sx, sz, sy, zc, mat, ox = 0) => {
        const m = new THREE.Matrix4().makeRotationY(rot);
        m.setPosition(mx + nx * ox, zc, my + ny * ox);
        B.boxM('site', mat, sx, sz, sy, m);
      };
      const z0 = court - h - 0.8;
      const z1 = court + 0.5;
      place(len, z1 - z0, t, (z0 + z1) / 2, M.stone);
      place(len, 0.2, t + 0.3, z1 + 0.1, M.trimWhite);
      const rail = h > 2.5;
      if (rail) {
        place(len, 0.12, 0.18, z1 + 3.2, M.rail);
        if (i % 6 === 0) place(0.18, 3.1, 0.18, z1 + 1.65, M.rail);
      }
      B.collider(Math.min(ax, bx) - 0.3, Math.max(ax, bx) + 0.3, Math.min(ay, by) - 0.3, Math.max(ay, by) + 0.3, court - 0.2, z1 + (rail ? 3.3 : 0.3) + 2);
    }
  }
}

/** Low stone wall at the patio's south edge, where the side lawn is still above the patio (≤ 3 ft). */
function patioWall(B, M) {
  const w = patioEdgeWall();
  if (w.y1 - w.y0 < 0.5) return;
  const low = site.terrain.walkoutGrade - 0.5;
  const step = 1;
  for (let y = w.y0; y < w.y1 - 1e-6; y += step) {
    const y1 = Math.min(w.y1, y + step);
    const h = Math.max(w.heightAt(y), w.heightAt(y1));
    if (h < 0.2) continue;
    const top = site.terrain.walkoutGrade + h + 0.25;
    B.box('site', M.stone, w.x - 1.2, w.x, y, y1, low, top, { collide: true });
    B.box('site', M.trimWhite, w.x - 1.35, w.x + 0.15, y, y1, top, top + 0.2);
  }
}

export { slabPoly };
