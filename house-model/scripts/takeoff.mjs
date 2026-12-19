// Prints the cost-estimator quantities measured from the house config.
//   npm run takeoff                 Phase 1 totals
//   npm run takeoff -- --phase 2    with the pool, hot tub, pool deck and pool house
//   npm run takeoff -- --house arrowhead   (or HOUSE=arrowhead) for the other house
//   npm run takeoff -- --rooms      also lists every quantity room by room
import { takeoff, QTY, levelLabel } from '../src/model/takeoff.js';

const args = process.argv.slice(2);
const phase = Number(args[args.indexOf('--phase') + 1]) || 1;
const t = takeoff({ phase: args.includes('--phase') ? phase : undefined });
const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1)).toLocaleString('en-US');
const n = (v) => Number(Math.round(v * 10) / 10).toLocaleString('en-US');

console.log(`\nQuantity takeoff · Phase ${t.phase}\n`);
let group = '';
for (const [key, [unit, label]] of Object.entries(QTY)) {
  const g = key.split('.')[0];
  if (g !== group) { console.log(''); group = g; }
  console.log(`  ${key.padEnd(22)} ${n(t.totals[key]).padStart(10)} ${unit.padEnd(10)} ${label}`);
}

if (args.includes('--rooms')) {
  console.log('\nBy room\n');
  const by = new Map();
  for (const it of t.items) {
    const k = `${levelLabel(it.level)} · ${it.room}`;
    if (!by.has(k)) by.set(k, {});
    by.get(k)[it.key] = (by.get(k)[it.key] || 0) + it.qty;
  }
  for (const [room, q] of by) {
    console.log(`  ${room}`);
    for (const [k, v] of Object.entries(q)) console.log(`      ${k.padEnd(22)} ${n(v).padStart(10)} ${QTY[k][0]}`);
  }
}

console.log('\nNotes');
for (const s of t.notes) console.log(`  · ${s}`);
if (t.warnings.length) { console.log('\nWarnings'); for (const w of [...new Set(t.warnings)]) console.log(`  ! ${w}`); }
console.log('');
void fmt;
