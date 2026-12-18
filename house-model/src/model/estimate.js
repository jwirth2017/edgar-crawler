// Cost estimate: quantities from the takeoff × unit prices from the cost table.
// Pure (no DOM, no Three.js) so it runs in the browser and in Node (`npm run estimate`).
//
// estimate(costs, take, prices?) returns
//   lines:      every cost line with its quantity (qty = number, qtyKey = takeoff key) and dollar amounts
//   byDivision: [{ name, total, material, labor, other, lines }]
//   byRoom:     [{ name, total, material, labor, other, lines }]   (the same money, split by where it is)
//   total, material, labor, other, placeholders (how many priced lines are still placeholders)
// `prices` optionally overrides unit prices: { [lineId]: { material, labor, other } }.
import { levelLabel } from './takeoff.js';

const PARTS = ['material', 'labor', 'other'];
const money = (v) => Math.round(v * 100) / 100;

/** Name of the "By room" group for a takeoff item. */
export function roomGroup(item) {
  if (['house', 'site', 'phase2'].includes(item.level)) return item.room;
  if (item.level === 'garage') return 'Garage';
  return `${levelLabel(item.level)} · ${item.room}`;
}

export function estimate(costs, take, prices = {}) {
  const itemsByKey = new Map();
  for (const it of take.items) {
    if (!itemsByKey.has(it.key)) itemsByKey.set(it.key, []);
    itemsByKey.get(it.key).push(it);
  }

  const lines = costs.lines.map((src) => {
    const unit = { ...Object.fromEntries(PARTS.map((p) => [p, Number(src[p]) || 0])), ...(prices[src.id] || {}) };
    const qty = take.totals[src.qty] || 0;
    const amt = Object.fromEntries(PARTS.map((p) => [p, money(qty * unit[p])]));
    const unitTotal = PARTS.reduce((s, p) => s + unit[p], 0);
    return {
      ...src, qtyKey: src.qty, unitPrice: unit, unitTotal, qty, ...amt,
      total: money(amt.material + amt.labor + amt.other),
      edited: !!prices[src.id],
      placeholder: !!src.placeholder && !prices[src.id],   // a price you typed in is yours, not a placeholder
    };
  });

  const groups = (keyOf) => {
    const m = new Map();
    const g = (name) => {
      if (!m.has(name)) m.set(name, { name, total: 0, material: 0, labor: 0, other: 0, lines: [] });
      return m.get(name);
    };
    keyOf(g);
    for (const x of m.values()) {
      for (const p of [...PARTS, 'total']) x[p] = money(x[p]);
    }
    return [...m.values()];
  };

  const byDivision = groups((g) => {
    for (const l of lines) {
      const d = g(l.division);
      d.lines.push(l);
      for (const p of [...PARTS, 'total']) d[p] += l[p];
    }
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));   // by division number

  // By room: each line's money follows its quantity to the rooms it was measured in
  const byRoom = groups((g) => {
    for (const l of lines) {
      if (!l.total) continue;
      const parts = new Map();
      for (const it of itemsByKey.get(l.qtyKey) || []) {
        const name = roomGroup(it);
        parts.set(name, (parts.get(name) || 0) + it.qty);
      }
      for (const [name, qty] of parts) {
        if (Math.abs(qty) < 1e-9) continue;
        const r = g(name);
        const amt = Object.fromEntries(PARTS.map((p) => [p, qty * l.unitPrice[p]]));
        const total = amt.material + amt.labor + amt.other;
        r.lines.push({ ...l, qty, ...Object.fromEntries(PARTS.map((p) => [p, money(amt[p])])), total: money(total) });
        for (const p of PARTS) r[p] += amt[p];
        r.total += total;
      }
    }
  }).sort((a, b) => b.total - a.total);

  const sum = (p) => money(lines.reduce((s, l) => s + l[p], 0));
  return {
    phase: take.phase,
    lines, byDivision, byRoom,
    total: sum('total'), material: sum('material'), labor: sum('labor'), other: sum('other'),
    finishedArea: take.totals['area.finished'],
    placeholders: lines.filter((l) => l.placeholder && l.total).length,
  };
}

// ── CSV export ───────────────────────────────────────────────────────────────
const CSV_COLUMNS = [
  'Phase', 'Division', 'Room', 'Line ID', 'Item', 'Quantity', 'Unit',
  'Material $/unit', 'Labor $/unit', 'Other $/unit', 'Unit total $',
  'Material $', 'Labor $', 'Other $', 'Total $', 'Price source', 'Quantity measures',
];

function csvCell(v) {
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;                    // spreadsheets would read these as formulas
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The estimate as CSV: one row per cost line per room it lands in (the By room
 * split), so the Total $ column adds up to the estimate total and the sheet can
 * be pivoted by division or by room. Lines that come to $0 (e.g. Phase 2 items
 * in Phase 1) get one row each so the price list is complete.
 * `describe(qtyKey)` optionally explains each quantity.
 */
export function estimateCSV(e, describe = () => '') {
  const rows = [CSV_COLUMNS];
  const source = (l) => (l.edited ? 'edited' : l.placeholder ? 'placeholder' : 'costs.json');
  const order = new Map(e.byDivision.flatMap((d) => d.lines.map((l) => l.id)).map((id, i) => [id, i]));
  const pieces = [];
  for (const r of e.byRoom) for (const l of r.lines) pieces.push({ room: r.name, l });
  for (const l of e.lines) if (!l.total) pieces.push({ room: '', l });
  pieces.sort((a, b) => order.get(a.l.id) - order.get(b.l.id) || b.l.total - a.l.total);
  for (const { room, l } of pieces) {
    rows.push([
      e.phase, l.division, room, l.id, l.item, l.qty, l.unit,
      l.unitPrice.material, l.unitPrice.labor, l.unitPrice.other, l.unitTotal,
      l.material, l.labor, l.other, l.total, source(l), describe(l.qtyKey),
    ]);
  }
  return '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';   // BOM: Excel reads it as UTF-8
}
