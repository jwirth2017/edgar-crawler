// Where the house's lights are: one ceiling light per finished room, plus the
// outside lanterns. Light values are candela at foot scale, warm white.
import * as THREE from 'three';
import { floors } from '../config/house.js';

const WARM = new THREE.Color(1, 0.6, 0.29);

export function houseLamps(lanterns, attic = [], uplights = []) {
  const all = [];
  for (const key of ['main', 'upper', 'basement']) {
    const f = floors[key];
    for (const r of f.rooms) {
      if (r.void || r.finished === false || r.w * r.d < 30) continue;
      const big = Math.min(2.2, Math.sqrt((r.w * r.d) / 150));
      const h = r.vaulted ? 13 : (r.ceiling ?? f.ceiling) - 1.6;
      all.push({ p: new THREE.Vector3(r.x + r.w / 2, f.floor + (r.floorOffset || 0) + h, r.y + r.d / 2), c: WARM, i: 150 * big * big * (0.6 + 0.75 * ((r.x * 0.37 + r.y * 0.61 + all.length * 0.29) % 1)), key });
    }
  }
  for (const [x, y, z] of attic) all.push({ p: new THREE.Vector3(x, z, y), c: WARM, i: 17, key: 'roof' });
  for (const p of lanterns) all.push({ p: p.clone().add(new THREE.Vector3(0, -0.1, 0)), c: WARM, i: 16, key: 'out' });
  for (const p of uplights) all.push({ p, c: WARM, i: 13, key: 'bed' });
  return { dusk: 0, // from outside, only the lamps that can reach the side of the house you are looking at
    list(eye) {
      const F = floors.main.footprint[0];
      if (!eye || floors.main.footprint.some((r) => eye.x > r.x && eye.x < r.x + r.w && eye.z > r.y && eye.z < r.y + r.d)) return all;
      if (eye.z > F.y + F.d) return all.filter((l) => l.key !== 'basement' && l.p.z > F.y - 1);
      return all;
    }, level() { return 0.35 + 0.65 * this.dusk; } };
}
