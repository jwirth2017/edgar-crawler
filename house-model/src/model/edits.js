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
// A second kind of edit slides a window or door along its wall:
//   { type: 'opening', level, on, at, from, to, by }   (from / to = where it was)
//
// Furniture follows: when a wall moves, pieces standing against it (within 18")
// move with it, so a bed, fireplace or counter on that wall stays on it. Pieces
// out in the room stay where they are.
//
// Pure apart from the small storage helpers at the bottom; does not import the
// config (src/config/house.js imports this file).
import { deriveWalls } from './layout.js';

const EPS = 1e-6;
export const MIN_ROOM = 3;            // feet: no room narrower than this
const MIN_RECT = 2;                   // feet: anything else (footprints, roofs)
const AGAINST = 1.5;                  // feet: furniture this close to a moving wall moves with it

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

  // furniture against the moving wall (within AGAINST feet) follows it
  for (const k of levels) {
    for (const f of floors[k].furniture || []) {
      const c = f[A.pos] + f[A.len] / 2;
      const cl = f[A.lo] + f[A.sz] / 2;
      for (const r of floors[k].rooms) {
        const info = rects.get(r);
        if (!info || r.void) continue;
        const lo = r[A.pos];
        const hi = r[A.pos] + r[A.len];
        if (!(c > lo && c < hi && cl > r[A.lo] && cl < r[A.lo] + r[A.sz])) continue;
        const gap = info.edge === 'hi' ? hi - (f[A.pos] + f[A.len]) : f[A.pos] - lo;
        if (gap <= AGAINST) shift(f, A.pos);
        break;
      }
    }
    // and whatever sits on a piece that moves (a rack on its platform, a table on its rug)
    const moving = shifts.filter((q) => floors[k].furniture?.includes(q.obj)).map((q) => q.obj);
    for (const f of floors[k].furniture || []) {
      if (moving.includes(f)) continue;
      const cx = f.x + f.w / 2;
      const cy = f.y + f.d / 2;
      if (moving.some((m) => cx > m.x && cx < m.x + m.w && cy > m.y && cy < m.y + m.d)) shift(f, A.pos);
    }
  }
  if (ext && axis === 'y') {
    // the turret's table and the deck's furniture move with the turret / deck
    const t = ex.turret;
    if (t && near(t.cy, at)) {
      for (const k of levels) for (const f of floors[k].furniture || []) {
        if (Math.hypot(f.x + f.w / 2 - t.cx, f.y + f.d / 2 - t.cy) < t.r && f.y + f.d / 2 < t.cy) shift(f, 'y');
      }
    }
    const d = ex.deck;
    if (d && shifts.some((q) => q.obj === d)) {
      for (const f of (cfg.site && cfg.site.furniture) || []) {
        const fx = f.x + f.w / 2;
        const fy = f.y + f.d / 2;
        if (fx > d.x && fx < d.x + d.w && fy > d.y && fy < d.y + d.d) shift(f, 'y');
      }
    }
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

// ── windows and doors: slide along the wall ──
const GAP_END = 0.5;      // feet kept clear of a corner / a wall meeting this one
const GAP_OPEN = 0.25;    // feet kept between two openings

/**
 * The opening (and its twin seen from the garage side), and how far it can
 * slide before it runs into a corner, a wall meeting this one, or another opening.
 */
export function openingTargets(cfg, e) {
  const floor = cfg.floors[e.level];
  const same = (o) => o.on === e.on && near(o.at, e.at) && near(o.from, e.from) && near(o.to, e.to);
  const o = (floor && floor.openings || []).find(same);
  if (!o) return null;
  const { walls } = deriveWalls(floor);
  const wall = walls.find((w) => w.axis === o.on && near(w.at, o.at) && o.from >= w.from - EPS && o.to <= w.to + EPS);
  if (!wall) return null;
  // barriers: the wall's ends, walls that meet it, the openings beside it
  const stops = [wall.from + GAP_END, wall.to - GAP_END];
  for (const w of walls) {
    if (w.axis === wall.axis || w.at <= wall.from + EPS || w.at >= wall.to - EPS) continue;
    if (near(w.from, wall.at) || near(w.to, wall.at) || (w.from < wall.at && w.to > wall.at)) stops.push(w.at - GAP_END, w.at + GAP_END);
  }
  let lo = -Infinity;
  let hi = Infinity;
  for (const p of stops) {
    if (p <= o.from + EPS) lo = Math.max(lo, p - o.from);
    if (p >= o.to - EPS) hi = Math.min(hi, p - o.to);
  }
  for (const q of wall.openings) {
    if (q === o) continue;
    if (q.to <= o.from + EPS) lo = Math.max(lo, q.to + GAP_OPEN - o.from);
    if (q.from >= o.to - EPS) hi = Math.min(hi, q.from - GAP_OPEN - o.to);
  }
  const twins = ((cfg.exterior && cfg.exterior.garage && cfg.exterior.garage.openings) || [])
    .filter((q) => e.level === 'main' && wall.kind === 'exterior' && same(q));
  return {
    o, wall, range: [Math.min(0, lo), Math.max(0, hi)],
    start: [o, ...twins].map((x) => ({ obj: x, from: x.from, to: x.to })),
  };
}

export function setOpeningOffset(T, by) {
  for (const s of T.start) { s.obj.from = s.from + by; s.obj.to = s.to + by; }
}

/** Replay saved edits onto a freshly loaded config. Returns { applied, skipped }. */
export function applyEdits(cfg, list) {
  const out = { applied: [], skipped: [] };
  for (const e of list || []) {
    if (e.type === 'opening') {
      const T = openingTargets(cfg, e);
      if (!T || e.by < T.range[0] - EPS || e.by > T.range[1] + EPS) { out.skipped.push(e); continue; }
      setOpeningOffset(T, e.by);
      out.applied.push(e);
      continue;
    }
    const T = wallTargets(cfg, e);
    const [lo, hi] = moveRange(T);
    if (!T.count || e.by < lo - EPS || e.by > hi + EPS) { out.skipped.push(e); continue; }
    setOffset(T, e.by);
    out.applied.push(e);
  }
  return out;
}

/** "Family Room / Dining wall moved 2' toward the front" — for the edit list. */
export const KIND_NAME = {
  window: 'Window', entry: 'Front door', glassdoor: 'Glass door', door: 'Door', garage: 'Garage door',
  opening: 'Cased opening', passthrough: 'Pass-through', railing: 'Railing',
};
export function describeEdit(e, names) {
  const ft = Math.abs(e.by);
  const amt = ft % 1 ? `${Math.floor(ft) ? `${Math.floor(ft)}'-` : ''}${Math.round((ft % 1) * 12)}"` : `${ft}'`;
  if (e.type === 'opening') {
    // a wall on the line y = at runs left–right; on x = at it runs rear–front
    const way = e.on === 'y' ? (e.by > 0 ? 'right' : 'left') : (e.by > 0 ? 'toward the front' : 'toward the rear');
    return `${KIND_NAME[e.kind] || 'Opening'}${names ? ` (${names})` : ''} on the ${e.level} floor moved ${amt} ${way}`;
  }
  const dir = e.axis === 'x' ? (e.by > 0 ? 'right' : 'left') : (e.by > 0 ? 'toward the front' : 'toward the rear');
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
