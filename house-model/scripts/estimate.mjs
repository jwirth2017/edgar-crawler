// Prints the cost estimate: takeoff quantities × src/config/costs.json.
//   npm run estimate                 Phase 1, by division with every line
//   npm run estimate -- --phase 2    with the pool, hot tub, pool deck and pool house
//   npm run estimate -- --house arrowhead  (or HOUSE=arrowhead) for the other house
//   npm run estimate -- --rooms      totals by room instead
//   npm run estimate -- --csv FILE   also write the CSV the sidebar's Export CSV button makes
import { readFileSync, writeFileSync } from 'node:fs';
import { takeoff, QTY } from '../src/model/takeoff.js';
import { estimate, estimateCSV } from '../src/model/estimate.js';

const args = process.argv.slice(2);
const phase = args.includes('--phase') ? Number(args[args.indexOf('--phase') + 1]) : undefined;
const costs = JSON.parse(readFileSync(new URL('../src/config/costs.json', import.meta.url), 'utf8'));
const e = estimate(costs, takeoff({ phase }));
const $ = (v) => '$' + Math.round(v).toLocaleString('en-US');
const q = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US');

console.log(`\nCost estimate · Phase ${e.phase}`);
console.log(`  TOTAL ${$(e.total)}   (material ${$(e.material)} · labor ${$(e.labor)} · other ${$(e.other)})`);
console.log(`  ${$(e.total / e.finishedArea)} per finished sq ft (${q(e.finishedArea)} sq ft)`);
console.log(`  ${e.placeholders} of the priced lines still use placeholder prices\n`);

if (args.includes('--rooms')) {
  for (const r of e.byRoom) console.log(`  ${r.name.padEnd(38)} ${$(r.total).padStart(11)}`);
} else {
  for (const d of e.byDivision) {
    console.log(`  ${d.name.padEnd(68)} ${$(d.total).padStart(11)}`);
    for (const l of d.lines) {
      const price = `× $${l.unitTotal.toLocaleString('en-US')}/${l.unit === 'each' ? 'ea' : l.unit}`;
      console.log(`      ${l.item.slice(0, 50).padEnd(50)} ${q(l.qty).padStart(9)} ${l.unit.padEnd(9)} ${price.padEnd(16)} ${$(l.total).padStart(10)}${l.placeholder ? ' *' : ''}`);
    }
  }
  console.log('\n  * placeholder price');
}
if (args.includes('--csv')) {
  const file = args[args.indexOf('--csv') + 1] || `estimate-phase${e.phase}.csv`;
  writeFileSync(file, estimateCSV(e, (k) => (QTY[k] ? QTY[k][1] : k)));
  console.log(`  CSV written to ${file}`);
}
console.log('');
