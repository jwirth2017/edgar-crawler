// Layout edits: moving walls by dragging them on the plans page.
//
// An edit is one wall move: { level, axis, at, from, to, ext, by }
//   level      'main' | 'upper' | 'basement' — the floor the wall was dragged on
//   axis, at   the wall's line (axis 'x' = the line x = at, running along y)
//   from, to   the stretch of that line the wall covers
//   ext        true for an outside wall: the building's face moves on every
//              floor, with its roofs, windows and anything attached to it
//   by         how far it moved, in feet (+ = toward larger x / y)
//
// Edits are kept per house in this browser (localStorage) and replayed on top
// of the config every time a page loads, so the plans, the 3D model and the
// estimate all show the edited house. The config files themselves are never
// changed; the plans page lists every edit so you can copy it into them.
//
// Pure apart from the small storage helpers at the bottom; does not import the
// config (src/config/house.js imports this file).

const EPS = 1e-6;
export const MIN_ROOM = 3;            // feet: no room narrower than this
const MIN_RECT = 2;                   // feet: anything else (footprints, roofs)

const AX = {
  x: { pos: 'x', len: 'w', lo: 'y', sz: 'd' },
  y: { pos: 'y', len: 'd', lo: 'x', sz: 'w' },
};
const near = (a, b) => Math.abs(a - b) < EPS;
const spanOverlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

/**
 * Everything a wall move shifts, with the values it started from, so a drag can
 * set positions from the start each time (passing over another wall mid-drag
 * never picks that wall up).
 */
export function wallTargets(cfg, wall) {
  const { level, axis, at, from, to, ext } = wall;
  const A = AX[axis];
  const floors = cfg.floors;
  const touches = (r) => r && typeof r[A.pos] === 'number' && typeof r[A.len] === 'number'
    && spanOverlap(r[A.lo], r[A.lo] + r[A.sz], from, to) > EPS;
  const all = Object.keys(floors).filter((k) => floors[k] && floors[k].rooms);
  // an inside wall on the line where two blocks of the building meet (e.g. the
  // two-story block and the one-story wing) moves the outline too: every floor,
  // and the roofs, so the floors stay stacked
  const structural = ext || all.some((k) => (floors[k].footprint || [])
    .some((f) => touches(f) && (near(f[A.pos], at) || near(f[A.pos] + f[A.len], at))));
  const levels = structural ? all : [level];
  const rects = new Map();            // object → { edge: 'lo' | 'hi', min }
  const take = (r, min) => {
    if (!touches(r) || rects.has(r)) return;
    if (near(r[A.pos], at)) rects.set(r, { edge: 'lo', min });
    else if (near(r[A.pos] + r[A.len], at)) rects.set(r, { edge: 'hi', min });
  };
  for (const k of levels) {
    for (const r of floors[k].rooms) take(r, r.void ? MIN_RECT : MIN_ROOM);
    if (structural) for (const f of floors[k].footprint || []) take(f, MIN_RECT);
  }
  // a stair shaft is one box through every floor: keep the copies together
  if ([...rects.keys()].some((r) => r.stair)) {
    for (const k of Object.keys(floors)) for (const r of floors[k].rooms || []) if (r.stair) take(r, MIN_ROOM);
    if (cfg.stair) take(cfg.stair, MIN_ROOM);
  }
  const ex = cfg.exterior || {};
  if (structural) for (const r of ex.roofs || []) if (r.type === 'hip' || r.type === 'gable') take(r, MIN_RECT);

  // openings in the wall slide with it
  const openings = [];
  for (const k of levels) {
    for (const o of floors[k].openings || []) {
      if (o.on === axis && near(o.at, at) && spanOverlap(o.from, o.to, from, to) > -EPS) openings.push(o);
    }
  }

  // things attached to an outside face: porch, deck, turret, cross gables, balconies …
  const shifts = [];
  const shift = (obj, ...keys) => { if (obj && keys.every((k) => typeof obj[k] === 'number')) shifts.push({ obj, keys }); };
  if (ext && axis === 'y') {
    const p = ex.porch;
    if (p && near(p.y, at) && spanOverlap(p.x, p.x + p.w, from, to) > EPS) shift(p, 'y');
    const d = ex.deck;
    if (d && near(d.y + d.d, at) && spanOverlap(d.x, d.x + d.w, from, to) > EPS) {
      shift(d, 'y');
      if (d.kitchen) shift(d.kitchen, 'y');
      if (d.barCounter) shift(d.barCounter, 'y');
      if (d.gate) shift(d.gate, 'y0', 'y1');
      const cp = cfg.site && cfg.site.coveredPatio;
      if (cp && near(cp.y + cp.d, at)) shift(cp, 'y');
    }
    const t = ex.turret;
    if (t && near(t.cy, at)) shift(t, 'cy');
    for (const r of ex.roofs || []) if (r.type === 'xgable' && near(r.wallY, at)) shift(r, 'wallY');
    for (const b of ex.balconies || []) if (near(b.y, at)) shift(b, 'y');
    for (const s of ex.surrounds || []) if (near(s.y0, at)) shift(s, 'y0', 'y1');
    for (const c of ex.chimneys || []) if (Math.abs(c.y - at) < 0.5) shift(c, 'y');
  }

  const start = {
    rects: [...rects].map(([obj, info]) => ({ obj, ...info, pos: obj[A.pos], len: obj[A.len] })),
    openings: openings.map((o) => ({ obj: o, at: o.at })),
    shifts: shifts.map(({ obj, keys }) => ({ obj, keys, vals: keys.map((k) => obj[k]) })),
  };
  return { wall, A, start, structural, count: start.rects.length };
}

/** How far this wall may move each way before something gets too small: [min, max]. */
export function moveRange(T) {
  let lo = -Infinity;
  let hi = Infinity;
  for (const r of T.start.rects) {
    if (r.edge === 'hi') lo = Math.max(lo, r.min - r.len);   // shrinking from the high side
    else hi = Math.min(hi, r.len - r.min);                   // shrinking from the low side
  }
  return [lo, hi];
}

/** Put everything at its start position moved by `by` feet. */
export function setOffset(T, by) {
  const { A, start } = T;
  for (const r of start.rects) {
    if (r.edge === 'hi') { r.obj[A.pos] = r.pos; r.obj[A.len] = r.len + by; }
    else { r.obj[A.pos] = r.pos + by; r.obj[A.len] = r.len - by; }
  }
  for (const o of start.openings) o.obj.at = o.at + by;
  for (const s of start.shifts) s.keys.forEach((k, i) => { s.obj[k] = s.vals[i] + by; });
}

/** Replay saved edits onto a freshly loaded config. Returns { applied, skipped }. */
export function applyEdits(cfg, list) {
  const out = { applied: [], skipped: [] };
  for (const e of list || []) {
    const T = wallTargets(cfg, e);
    const [lo, hi] = moveRange(T);
    if (!T.count || e.by < lo - EPS || e.by > hi + EPS) { out.skipped.push(e); continue; }
    setOffset(T, e.by);
    out.applied.push(e);
  }
  return out;
}

/** "Family Room / Dining wall moved 2' toward the front" — for the edit list. */
export function describeEdit(e, names) {
  const dir = e.axis === 'x' ? (e.by > 0 ? 'right' : 'left') : (e.by > 0 ? 'toward the front' : 'toward the rear');
  const ft = Math.abs(e.by);
  const amt = ft % 1 ? `${Math.floor(ft) ? `${Math.floor(ft)}'-` : ''}${Math.round((ft % 1) * 12)}"` : `${ft}'`;
  const what = e.ext ? 'Outside wall' : 'Wall';
  const line = `${e.axis} = ${+(e.at).toFixed(2)}`;
  return `${what}${names ? ` (${names})` : ''} on the ${e.level} floor at ${line} moved ${amt} ${dir}`;
}

// ── storage (browser only) ──
const KEY = (house) => `house-layout-edits:${house}`;
export function loadEdits(house) {
  try { return JSON.parse(globalThis.localStorage?.getItem(KEY(house)) || '[]'); } catch { return []; }
}
export function saveEdits(house, list) {
  try {
    if (list.length) localStorage.setItem(KEY(house), JSON.stringify(list));
    else localStorage.removeItem(KEY(house));
  } catch { /* no storage */ }
}
export const editsKey = KEY;
