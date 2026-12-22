// Where the house's lights are: one ceiling light per finished room, plus the
// outside lanterns. Light values are candela at foot scale, warm white.
import * as THREE from 'three';
import { MOOD, tableLamps } from './dressing.js';
import { exterior, floors } from '../config/house.js';

const WARM = new THREE.Color(1, 0.6, 0.29);
const LANTERN = new THREE.Color(1, 0.72, 0.46);
const LOW = new THREE.Color(1, 0.52, 0.21);

export function houseLamps(lanterns, attic = [], uplights = []) {
  const all = [];
  const manor = exterior.style === 'manor';
  const warm = manor ? new THREE.Color(1, 0.69, 0.35) : WARM;
  for (const key of ['main', 'upper', 'basement']) {
    const f = floors[key];
    for (const r of f.rooms) {
      if (r.void || r.finished === false || r.w * r.d < 30) continue;
      const big = Math.min(2.2, Math.sqrt((r.w * r.d) / 150));
      const h = r.vaulted ? 13 : (r.ceiling ?? f.ceiling) - 1.6;
      const mood = (manor && MOOD[r.id]) || 1;
      all.push({ p: new THREE.Vector3(r.x + r.w / 2, f.floor + (r.floorOffset || 0) + h, r.y + r.d / 2), c: warm, i: 150 * (manor ? 0.62 : 1) * mood * big * big * (0.6 + 0.75 * ((r.x * 0.37 + r.y * 0.61 + all.length * 0.29) % 1)), key });
    }
  }
  for (const [x, y, z] of attic) all.push({ p: new THREE.Vector3(x, z, y), c: warm, i: manor ? 6 : 17, key: 'roof' });
  if (manor) for (const { x, y, z, key } of tableLamps()) all.push({ p: new THREE.Vector3(x, z, y), c: LOW, i: 42, key });
  for (const p of lanterns) all.push({ p: p.clone().add(new THREE.Vector3(0, -0.1, 0)), c: manor ? LANTERN : WARM, i: 16, key: 'out' });
  for (const p of uplights) all.push({ p, c: WARM, i: 13, key: 'bed' });
  return { dusk: 0, // from outside, only the lamps that can reach the side of the house you are looking at
    list(eye) {
      const F = floors.main.footprint[0];
      if (!eye || floors.main.footprint.some((r) => eye.x > r.x && eye.x < r.x + r.w && eye.z > r.y && eye.z < r.y + r.d)) return all;
      if (eye.z > F.y + F.d) return all.filter((l) => l.key !== 'basement' && l.p.z > F.y - 1);
      return all;
    }, level() { return 0.35 + 0.65 * this.dusk; } };
}
