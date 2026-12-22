// Curtains, shades, table lamps and a few pictures in the rooms you see from the street.
// Decoration only: nothing here is part of the plan or the estimate.
import * as THREE from 'three';
import { floors } from '../config/house.js';

/** How bright each room's ceiling light is, compared with normal. Rooms are never all lit alike. */
export const MOOD = {
  living: 0.3, den: 0.12, foyer: 1, powder: 0.5, laundry: 0.9, primaryCloset: 0.18, primaryHall: 0.5, office: 0.3,
  bed2: 0.2, bed3: 0.08, bath3: 0.6, closet3: 0.4, bonus: 0.25, bath2: 0.5, bed1: 0.3,
};

const LAMPS = [
  { key: 'main', x: 36.1, y: 24.6 }, { key: 'main', x: 46.3, y: 24.6 },     // either end of the living room sofa
  { key: 'main', x: 58.6, y: 24.2 },                                       // den
  { key: 'upper', x: 37.0, y: 34.2 }, { key: 'upper', x: 12.6, y: 33.6 },   // bedside
];
const H = 3.9;                                                             // middle of the shade above the floor
export const tableLamps = () => LAMPS.map((l) => ({ ...l, z: floors[l.key].floor + H }));

export function dressRooms(B, M) {
  for (const { key, x, y, z } of tableLamps()) {
    const f = z - H;
    const g = new THREE.CylinderGeometry(0.42, 0.58, 0.8, 18, 1, true);
    g.translate(x, z, y);
    B.geom(key, M.shadeFabric, g, { shadow: false });
    const base = new THREE.LatheGeometry([[0.24, 0], [0.24, 0.06], [0.1, 0.12], [0.2, 0.5], [0.16, 0.85], [0.04, 1.0], [0.04, 1.4]].map(([a, b]) => new THREE.Vector2(a, b)), 14);
    base.translate(x, f + 2.1, y);
    B.geom(key, M.black, base, { shadow: false });
    B.box(key, M.wood, x - 0.7, x + 0.7, y - 0.7, y + 0.7, f + 1.95, f + 2.1);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(key, M.wood, x + i * 0.6 - 0.05, x + i * 0.6 + 0.05, y + j * 0.6 - 0.05, y + j * 0.6 + 0.05, f, f + 1.95);
  }
  // framed pictures on the walls opposite the front windows
  const picture = (key, x0, x1, y, a, b) => {
    const f = floors[key].floor;
    B.box(key, M.black, x0, x1, y, y + 0.1, f + a, f + b, { shadow: false });
    B.box(key, M.trimWhite, x0 + 0.1, x1 - 0.1, y + 0.1, y + 0.12, f + a + 0.1, f + b - 0.1, { shadow: false });
    B.box(key, M.art, x0 + 0.45, x1 - 0.45, y + 0.12, y + 0.14, f + a + 0.45, f + b - 0.45, { shadow: false });
  };
  picture('main', 38.2, 43.8, 22.26, 4.6, 8);
  picture('main', 55, 57.6, 22.26, 4.4, 7.8);
  picture('upper', 38.5, 42.5, 22.26, 4.3, 7);
}

/** A hanging panel of cloth with soft folds, gathered between `a` and `b` along the wall. */
function drape(B, M, key, axis, at, a, b, z0, z1, seed) {
  const n = 26;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a + (b - a) * t;
    const fold = Math.sin(t * Math.PI * 2 * Math.max(3, Math.round((b - a) * 3.4)) + seed);
    for (const [z, k] of [[z0, 1.2], [z1, 0.7]]) {
      const o = at + 0.11 * k * fold;
      pos.push(axis === 'y' ? p : o, z, axis === 'y' ? o : p);
    }
    if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  B.geom(key, M.linen, g);
}

/** Long curtains downstairs, folded cloth shades upstairs and over service rooms, each drawn a little differently. */
export function dressWindow(B, M, key, w, o, z0, z1, t, out) {
  const level = floors[key.split('@')[0]];
  if (!level || !((w.axis === 'y' && w.at > 30) || (w.axis === 'x' && w.at < 1 && key === 'upper'))) return;
  const r = (k) => { const v = Math.sin(o.from * 12.9898 + w.at * 4.1 + z0 * 7.7 + k * 37.7) * 43758.5453; return v - Math.floor(v); };
  const wide = o.to - o.from;
  const inn = (d) => w.at - out * (t / 2 + d);
  const { floor } = level;
  if (key === 'main' && z0 - floor < 3.2) {
    const pull = Math.min(1.7, wide * (0.17 + 0.1 * r(1)));
    drape(B, M, key, w.axis, inn(0.42), o.from - 0.55, o.from - 0.55 + pull + 0.4, floor + 0.06, z1 + 0.45, r(2) * 6);
    drape(B, M, key, w.axis, inn(0.42), o.to + 0.15 - pull * (0.7 + 0.6 * r(3)), o.to + 0.55, floor + 0.06, z1 + 0.45, r(4) * 6);
    const rod = w.axis === 'y' ? [o.from - 0.8, o.to + 0.8, inn(0.42) - 0.04, inn(0.42) + 0.04] : [inn(0.42) - 0.04, inn(0.42) + 0.04, o.from - 0.8, o.to + 0.8];
    B.box(key, M.black, ...rod, z1 + 0.45, z1 + 0.53, { shadow: false });
    return;
  }
  // a folded shade in each sash, let down by a different amount
  const drop = (z1 - z0) * (0.2 + 0.32 * r(1));
  const [p, q] = [inn(-0.06), inn(-0.12)].sort((a, b) => a - b);
  for (let i = 0, h = drop / 4; i < 4; i++) {
    const d = i * 0.012;
    B.box(key, M.linen, ...(w.axis === 'y' ? [o.from + 0.18, o.to - 0.18, p - d, q + d] : [p - d, q + d, o.from + 0.18, o.to - 0.18]), z1 - 0.1 - (i + 1) * h, z1 - 0.1 - i * h);
  }
}
