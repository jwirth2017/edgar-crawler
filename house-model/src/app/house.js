// The house: walls, openings, floors, ceilings, stairs, furniture and room
// labels for each level, built from the config via the shared layout module.
import { dressRooms, dressWindow } from './dressing.js';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { floors, build, stair, grandStair, exterior, finishLevels, doors } from '../config/house.js';
import { slabPoly } from './roofs.js';
import { deriveWalls, allRooms, roomAt, fmtFeet } from '../model/layout.js';
import { furniture } from './furniture.js';
import { resolveFinish } from '../model/finish.js';

export const LEVELS = ['basement', 'main', 'upper'];
const EPS = 1e-6;
const MAIN_BLOCK = floors.upper.footprint[0];
const GARAGE = floors.main.rooms.find((r) => r.id === 'garage');
const inRect = (r, x, y) => x > r.x - EPS && x < r.x + r.w + EPS && y > r.y - EPS && y < r.y + r.d + EPS;
const roofById = (id) => exterior.roofs.find((r) => r.id === id);

// Extra building "levels" outside the house (e.g. the Phase 2 pool house)
// reuse the same wall / opening / floor / furniture code.
const EXTRA = {};
export function registerLevel(key, floor) { EXTRA[key] = floor; }
const FL = (key) => floors[key] || EXTRA[key];

/** Finish level for a room: the floor's level, or 'unfinished', plus the room's own overrides. */
export function finishOf(levelKey, room) {
  return resolveFinish(FL(levelKey), room);
}

/** Cabinet / counter / fixture materials for furniture in a room. */
export function paletteFor(M, levelKey, room) {
  const f = finishOf(levelKey, room);
  return {
    cabinet: M.get(f.cabinets), island: M.get(f.island), counter: M.get(f.counters),
    fixture: M.get(f.fixtures), tub: M.get(f.tub), tubKind: f.tub,
  };
}

/**
 * A room with a `phase2` block is built twice: as configured in group `<level>@1`
 * and with the phase2 overrides in `<level>@2` (only the matching one shows).
 * Rooms without it are built once in the level's own group.
 */
export function variants(key, room) {
  if (!room || !room.phase2) return [[room, key]];
  const { phase2, ...p1 } = room;
  return [[p1, `${key}@1`], [{ ...p1, ...phase2 }, `${key}@2`]];
}

export const floorZ = (levelKey, room) => FL(levelKey).floor + ((room && room.floorOffset) || 0);
const ceilingOf = (levelKey, room) => (room && room.ceiling) || FL(levelKey).ceiling;

// faces of the main block that are covered by the porch / deck (no stone wainscot)
const COVERED_FACES = exterior.style === 'manor' ? [] : [
  { axis: 'y', at: MAIN_BLOCK.y, from: MAIN_BLOCK.x, to: MAIN_BLOCK.x + MAIN_BLOCK.w },
  { axis: 'y', at: MAIN_BLOCK.y + MAIN_BLOCK.d, from: MAIN_BLOCK.x, to: MAIN_BLOCK.x + MAIN_BLOCK.w },
];

/** Wall-line geometry helpers. */
function rectAlong(w, a, b, off0, off1) {
  return w.axis === 'y'
    ? [a, b, w.at + Math.min(off0, off1), w.at + Math.max(off0, off1)]
    : [w.at + Math.min(off0, off1), w.at + Math.max(off0, off1), a, b];
}
const along = (w, t, off) => (w.axis === 'y' ? [t, w.at + off] : [w.at + off, t]);

export function buildHouse(B, M, labelRoots) {
  for (const key of LEVELS) {
    buildLevelWalls(B, M, key);
    buildLevelFloors(B, M, key);
    buildLevelFurniture(B, M, key);
    buildLabels(key, labelRoots[key]);
  }
  buildStairs(B, M);
  buildGrandStair(B, M);
  if (exterior.style === 'manor') dressRooms(B, M);
  buildChimney(B, M);
}

// ─── walls ────────────────────────────────────────────────────────────────────
export function buildLevelWalls(B, M, key) {
  const floor = FL(key);
  const rooms = allRooms(floor);
  const { walls } = deriveWalls(floor);

  for (const w of walls) {
    const ext = w.kind === 'exterior';
    const t = ext ? build.exteriorWall : build.interiorWall;
    // split the run wherever the rooms on either side change
    const cuts = new Set([w.from, w.to]);
    for (const r of rooms) {
      const [lo, hi] = w.axis === 'y' ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
      if (lo > w.from + EPS && lo < w.to - EPS) cuts.add(lo);
      if (hi > w.from + EPS && hi < w.to - EPS) cuts.add(hi);
    }
    const pts = [...cuts].sort((p, q) => p - q);
    // segments with the same rooms on both sides are merged back together so
    // an opening is never split by a cut that doesn't change anything
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const mid = (pts[i] + pts[i + 1]) / 2;
      const A = roomAt(rooms, ...along(w, mid, -0.3));
      const C = roomAt(rooms, ...along(w, mid, 0.3));
      const last = segs[segs.length - 1];
      if (last && last.A === A && last.C === C) last.b = pts[i + 1];
      else segs.push({ a: pts[i], b: pts[i + 1], A, C });
    }
    for (const { a, b, A, C } of segs) {
      const present = [A, C].filter(Boolean);
      const zLow = Math.min(...present.map((r) => floorZ(key, r)));
      const zRef = Math.max(...present.map((r) => floorZ(key, r)));
      let zTop;
      if (ext) zTop = exteriorTop(key, present[0]) - UNDER_ROOF(key, present[0]);
      else zTop = Math.max(...present.map((r) => floorZ(key, r) + ceilingOf(key, r)));
      // main-block wall shared with the one-story wing: carry it up to the
      // upper floor and clad the wing side above the wing ceiling
      const sharedEdge = key === 'main' && !ext && present.length === 2
        && present.filter((r) => inRect(MAIN_BLOCK, r.x + r.w / 2, r.y + r.d / 2)).length === 1;
      if (sharedEdge) {
        const zU = floors.upper.floor;
        const wingSide = inRect(MAIN_BLOCK, A.x + A.w / 2, A.y + A.d / 2) ? 1 : -1;
        const ta = Math.abs(a - w.from) < EPS ? a - t / 2 : a;
        const tb = Math.abs(b - w.to) < EPS ? b + t / 2 : b;
        B.box(key, M.drywall, ...rectAlong(w, ta, tb, -t / 2, t / 2), zTop, zU);
        B.box(key, M.siding, ...rectAlong(w, ta, tb, wingSide * (t / 2), wingSide * (t / 2 + 0.07)), zTop, zU);
      }
      if (present.length === 2 && present.every((r) => r.void)) continue; // between two open-to-below areas
      const voidSide = present.some((r) => r.void) && present.some((r) => r.hall);
      if (voidSide) zTop = Math.min(zTop, zRef + 3.5);
      const ea = Math.abs(a - w.from) < EPS ? a - t / 2 : a;
      const eb = Math.abs(b - w.to) < EPS ? b + t / 2 : b;
      const ops = w.openings
        .filter((o) => o.to > a + EPS && o.from < b - EPS)
        .map((o) => ({ ...o, from: Math.max(o.from, a), to: Math.min(o.to, b) }));
      const out = ext ? (A ? 1 : -1) : 0; // outward perpendicular sign for cladding
      const pieces = wallPieces(ea, eb, ops, zLow, zRef, zTop, voidSide);
      for (const p of pieces) {
        if (p.rail) { railing(B, M, key, w, p.a, p.b, p.z0); continue; }
        B.box(key, M.drywall, ...rectAlong(w, p.a, p.b, -t / 2, t / 2), p.z0, p.z1, { collide: true });
        if (ext) cladding(B, M, key, w, p, out, t, zRef, [Math.abs(p.a - w.from + t / 2) < EPS, Math.abs(p.b - w.to - t / 2) < EPS]);
        // room-side wall finish (painted block, bare drywall) on unfinished rooms
        for (const [base, sign] of [[A, -1], [C, 1]]) for (const [room, grp] of variants(key, base)) {
          if (!room || room.void || room.hall) continue;
          const wf = finishOf(key, room).walls;
          if (!wf) continue;
          const zf = floorZ(key, room);
          const z0 = Math.max(p.z0, zf);
          const z1 = Math.min(p.z1, zf + ceilingOf(key, room));
          if (z1 > z0) B.box(grp, M.get(wf), ...rectAlong(w, Math.max(p.a, w.axis === 'y' ? room.x : room.y), Math.min(p.b, w.axis === 'y' ? room.x + room.w : room.y + room.d), sign * (t / 2), sign * (t / 2 + 0.03)), z0, z1);
        }
      }
      // each door / window unit is built once, at full width, in the segment holding its middle
      for (const o of w.openings) {
        const m = (o.from + o.to) / 2;
        if (m >= a - EPS && m < b - EPS) openingUnit(B, M, key, w, o, zRef, t, ext, A ? -1 : 1);
      }
    }
  }
}

/** Drawing only: walls that carry a roof are drawn stopping just under the slates, so their tops do not poke through as a pale line. */
function UNDER_ROOF(key, room) {
  if (key === 'basement') return 0;
  if (key === 'main' && inRect(MAIN_BLOCK, room.x + room.w / 2, room.y + room.d / 2)) return 0;
  return 0.45;
}

function exteriorTop(key, room) {
  if (FL(key).wallTop) return FL(key).floor + FL(key).wallTop;
  if (key === 'basement') return floors.main.floor;
  if (key === 'upper') return floors.upper.floor + floors.upper.ceiling;
  const cx = room.x + room.w / 2;
  const cy = room.y + room.d / 2;
  if (inRect(MAIN_BLOCK, cx, cy)) return floors.upper.floor;
  if (GARAGE && inRect(GARAGE, cx, cy)) return roofById('garage').eave;
  return roofById('wing').eave;
}

/** Solid pieces of a wall segment once doors and windows are cut out. */
function wallPieces(a, b, ops, zLow, zRef, zTop, voidSide) {
  const out = [];
  let cur = a;
  for (const o of ops.sort((p, q) => p.from - q.from)) {
    if (o.from > cur + EPS) out.push({ a: cur, b: o.from, z0: zLow, z1: zTop });
    const sill = o.sill ?? (o.kind === 'passthrough' ? 3.5 : build.windowSill);
    const head = o.head ?? (['window', 'passthrough'].includes(o.kind) ? build.windowHead : build.doorHeight);
    if (o.kind === 'railing') {
      out.push({ a: o.from, b: o.to, z0: zRef, rail: true });
    } else {
      if (['window', 'passthrough'].includes(o.kind)) out.push({ a: o.from, b: o.to, z0: zLow, z1: zRef + sill });
      if (!voidSide && zRef + head < zTop - EPS) out.push({ a: o.from, b: o.to, z0: zRef + head, z1: zTop, header: true });
    }
    cur = Math.max(cur, o.to);
  }
  if (cur < b - EPS) out.push({ a: cur, b, z0: zLow, z1: zTop });
  return out;
}

function onCoveredFace(w) {
  return COVERED_FACES.some((f) => f.axis === w.axis && Math.abs(f.at - w.at) < EPS && w.from >= f.from - EPS && w.to <= f.to + EPS);
}

/** Exterior skin: board-and-batten, stone wainscot, or full stone below grade. */
function cladding(B, M, key, w, p, out, t, zRef, ends) {
  const o0 = out * (t / 2);
  const o1 = out * (t / 2 + 0.07);
  // manor: pieces of one stone wall meet flush, with no end faces between them (those showed as hairlines)
  const plain = exterior.style !== 'manor' || key === 'poolhouse';
  const [ga, gb] = ends.map((e) => (plain || e ? 0.07 : 0));
  const skip = plain ? [] : [!ends[0] && (w.axis === 'y' ? 1 : 5), !ends[1] && (w.axis === 'y' ? 0 : 4)].filter((v) => v !== false);
  const rect = (z0, z1, mat) => z1 > z0 + EPS && B.box(key, mat, ...rectAlong(w, p.a - ga, p.b + gb, o0, o1), z0, z1, { skip });
  if (key === 'basement') return rect(p.z0, p.z1, M.stone);
  if (key === 'upper') return rect(p.z0, p.z1, M.siding);
  const wains = onCoveredFace(w) ? -Infinity : zRef + exterior.wainscotHeight;
  rect(p.z0, Math.min(p.z1, wains), M.stone);
  rect(Math.max(p.z0, wains), p.z1, M.siding);
  if (p.z1 > wains && p.z0 < wains) {
    if (exterior.style === 'manor') {
      // all-stone manor: a projecting stone belt course at the upper floor line
      B.box(key, M.stone, ...rectAlong(w, p.a - 0.3, p.b + 0.3, o0, out * (t / 2 + 0.35)), wains - 0.55, wains);
    } else {
      // cap on the stone wainscot
      B.box(key, M.trimWhite, ...rectAlong(w, p.a - 0.07, p.b + 0.07, o0, out * (t / 2 + 0.2)), wains - 0.12, wains);
    }
  }
}

// ─── doors, windows, railings ────────────────────────────────────────────────
function openingUnit(B, M, key, w, o, zRef, t, ext, inSign) {
  const width = o.to - o.from;
  const sill = o.sill ?? (o.kind === 'passthrough' ? 3.5 : build.windowSill);
  const head = o.head ?? (['window', 'passthrough'].includes(o.kind) ? build.windowHead : build.doorHeight);
  const fw = 0.22; // frame width
  const fd = t + 0.1; // frame depth
  const frame = (a, b, z0, z1, mat = M.black) => B.box(key, mat, ...rectAlong(w, a, b, -fd / 2, fd / 2), z0, z1);
  const pane = (a, b, z0, z1, collide = true) => {
    B.box(key, M.glass, ...rectAlong(w, a, b, -0.03, 0.03), z0, z1, { shadow: false });
    if (collide) B.collider(...rectAlong(w, a, b, -0.15, 0.15), z0, z1);
  };
  const mullions = (a, b, z0, z1) => {
    const n = Math.max(1, Math.round((b - a) / 2.6));
    for (let i = 1; i < n; i++) {
      const m = a + ((b - a) * i) / n;
      frame(m - 0.06, m + 0.06, z0, z1);
    }
    if (z1 - z0 > 5) frame(a, b, z0 + (z1 - z0) * 0.7 - 0.06, z0 + (z1 - z0) * 0.7 + 0.06);
  };

  if (o.kind === 'window') {
    const z0 = zRef + sill;
    const z1 = zRef + head;
    if (!ext) return;
    if (exterior.style === 'manor' && key !== 'poolhouse') { manorWindow(B, M, key, w, o, z0, z1, t, -inSign, pane); return; }
    frame(o.from, o.from + fw, z0, z1);
    frame(o.to - fw, o.to, z0, z1);
    frame(o.from, o.to, z0, z0 + fw);
    frame(o.from, o.to, z1 - fw, z1);
    mullions(o.from + fw, o.to - fw, z0 + fw, z1 - fw);
    pane(o.from, o.to, z0, z1);
    // sill trim outside
    B.box(key, M.trimWhite, ...rectAlong(w, o.from - 0.2, o.to + 0.2, -inSign * (t / 2), -inSign * (t / 2 + 0.35)), z0 - 0.15, z0);
  } else if (o.kind === 'passthrough') {
    const z0 = zRef + sill;
    const z1 = zRef + head;
    frame(o.from, o.from + fw, z0, z1);
    frame(o.to - fw, o.to, z0, z1);
    frame(o.from, o.to, z1 - fw, z1);
    // folded-open bifold panels stacked at both ends
    for (const [edge, dir] of [[o.from + fw, 1], [o.to - fw, -1]]) {
      for (let k = 0; k < 3; k++) {
        const a = edge + dir * k * 0.18;
        B.box(key, M.black, ...rectAlong(w, Math.min(a, a + dir * 0.12), Math.max(a, a + dir * 0.12), inSign * 0.2, inSign * 2.2), z0 + 0.1, z1 - 0.3);
      }
    }
    // counter sill through the wall
    B.box(key, M.counterTop, ...rectAlong(w, o.from, o.to, -t / 2 - 0.4, t / 2 + 0.4), z0 - 0.15, z0);
  } else if (o.kind === 'glassdoor') {
    const z0 = zRef;
    const z1 = zRef + head;
    frame(o.from, o.from + fw, z0, z1);
    frame(o.to - fw, o.to, z0, z1);
    frame(o.from, o.to, z1 - fw, z1);
    // fixed glass panels at each side, the middle half slid open
    const side = width / 4;
    for (const [a, b] of [[o.from + fw, o.from + side], [o.to - side, o.to - fw]]) {
      frame(b - 0.12, b, z0, z1 - fw);
      mullions(a, b, z0 + 0.3, z1 - fw);
      frame(a, b, z0, z0 + 0.3);
      pane(a, b, z0 + 0.3, z1 - fw);
    }
    if (!ext) return;
  } else if (o.kind === 'entry') {
    const z1 = zRef + head;
    frame(o.from, o.from + fw, zRef, z1, M.black);
    frame(o.to - fw, o.to, zRef, z1, M.black);
    frame(o.from, o.to, z1 - fw, z1, M.black);
    if (exterior.style === 'manor') shutDoors(B, M, w, o.from + fw, o.to - fw, zRef, z1 - fw, -inSign);
    // two glass doors swung open into the foyer
    for (const [hinge, dir] of [[o.from + fw, 1], [o.to - fw, -1]]) {
      const len = width / 2 - fw;
      const [hx, hy] = along(w, hinge, inSign * (t / 2));
      const [tx, ty] = along(w, hinge + dir * 0.15, inSign * (t / 2 + len));
      const x0 = Math.min(hx, tx), x1 = Math.max(hx, tx), y0 = Math.min(hy, ty), y1 = Math.max(hy, ty);
      B.box(key, M.black, x0, x1, y0, y1, zRef, zRef + 0.6);
      B.box(key, M.black, x0, x1, y0, y1, z1 - fw - 0.4, z1 - fw);
      B.box(key, M.glass, x0, x1, y0, y1, zRef + 0.6, z1 - fw - 0.4, { shadow: false });
    }
  } else if (o.kind === 'door' && !ext) {
    // interior doors: 8 ft, black, shown swung open against the wall
    const dh = doors.height;
    const side = o.swing === -1 ? -1 : 1;
    const len = width - 0.15;
    const [hx, hy] = along(w, o.from + 0.05, side * (t / 2));
    const [tx, ty] = along(w, o.from + 0.2, side * (t / 2 + len));
    B.box(key, M.matteBlack, Math.min(hx, tx), Math.max(hx, tx), Math.min(hy, ty), Math.max(hy, ty), zRef, zRef + dh - 0.05);
    frame(o.from, o.from + 0.12, zRef, zRef + dh, M.matteBlack);
    frame(o.to - 0.12, o.to, zRef, zRef + dh, M.matteBlack);
    frame(o.from, o.to, zRef + dh - 0.12, zRef + dh, M.matteBlack);
  } else if (o.kind === 'door' && ext) {
    const z1 = zRef + head;
    frame(o.from, o.from + 0.18, zRef, z1, M.trimWhite);
    frame(o.to - 0.18, o.to, zRef, z1, M.trimWhite);
    frame(o.from, o.to, z1 - 0.18, z1, M.trimWhite);
    const len = width - 0.3;
    const [hx, hy] = along(w, o.from + 0.18, inSign * (t / 2));
    const [tx, ty] = along(w, o.from + 0.33, inSign * (t / 2 + len));
    B.box(key, M.black, Math.min(hx, tx), Math.max(hx, tx), Math.min(hy, ty), Math.max(hy, ty), zRef, z1 - 0.2);
  } else if (o.kind === 'garage') {
    const z1 = zRef + head;
    const recess = -inSign * (t / 2 - 0.15);
    B.box(key, M.garageDoor, ...rectAlong(w, o.from, o.to, recess - 0.1, recess + 0.1), zRef, z1, { collide: true });
    // window lites across the top section and panel grooves
    B.box(key, M.glass, ...rectAlong(w, o.from + 0.5, o.to - 0.5, recess - 0.14, recess - 0.12), z1 - 1.8, z1 - 0.6, { shadow: false });
    for (let k = 1; k < 4; k++) {
      B.box(key, M.black, ...rectAlong(w, o.from, o.to, recess - 0.13, recess - 0.11), zRef + (k * head) / 4 - 0.04, zRef + (k * head) / 4 + 0.04);
    }
    frame(o.from - 0.4, o.from, zRef, z1 + 0.4, M.cedar);
    frame(o.to, o.to + 0.4, zRef, z1 + 0.4, M.cedar);
    frame(o.from - 0.4, o.to + 0.4, z1, z1 + 0.5, M.cedar);
  }
}

/**
 * Window set back in a stone wall: stone returns the depth of the wall, a cut
 * limestone lintel and sloping sill outside, slim black sashes with divided
 * lites, and painted casing with a stool inside. Same opening, same size.
 */
function manorWindow(B, M, key, w, o, z0, z1, t, out, pane) {
  const face = t / 2 + 0.07;
  const at = (mat, a, b, o0, o1, za, zb, opts) => B.box(key, mat, ...rectAlong(w, a, b, out * o0, out * o1), za, zb, opts);
  const [f, e] = [o.from, o.to];
  // returns
  at(M.stone, f, f + 0.04, 0.02, face, z0, z1);
  at(M.stone, e - 0.04, e, 0.02, face, z0, z1);
  // lintel and sill
  at(M.limestone, f - 0.5, e + 0.5, 0, face + 0.07, z1, z1 + 0.72);
  at(M.limestone, f - 0.3, e + 0.3, 0.02, face + 0.24, z0 - 0.3, z0);
  // frame, then sash units mulled together about every 2.7 ft
  const fr = 0.13;
  at(M.black, f + 0.04, f + 0.04 + fr, -0.06, 0.1, z0, z1);
  at(M.black, e - 0.04 - fr, e - 0.04, -0.06, 0.1, z0, z1);
  at(M.black, f, e, -0.06, 0.1, z1 - fr, z1);
  at(M.black, f, e, -0.06, 0.13, z0, z0 + fr);
  const [a0, a1] = [f + 0.04 + fr, e - 0.04 - fr];
  const n = Math.max(1, Math.round((a1 - a0) / 2.7));
  const u = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const [s0, s1] = [a0 + u * i, a0 + u * (i + 1)];
    if (i) at(M.black, s0 - 0.08, s0 + 0.08, -0.05, 0.1, z0 + fr, z1 - fr);
    const st = 0.13;                       // sash stiles and rails
    at(M.black, s0, s0 + st, -0.02, 0.075, z0 + fr, z1 - fr);
    at(M.black, s1 - st, s1, -0.02, 0.075, z0 + fr, z1 - fr);
    at(M.black, s0, s1, -0.02, 0.075, z0 + fr, z0 + fr + 0.17);
    at(M.black, s0, s1, -0.02, 0.075, z1 - fr - st, z1 - fr);
    const rows = Math.max(1, Math.round((z1 - z0) / 1.5));
    const m = (s0 + s1) / 2;
    if (u > 1.9) at(M.black, m - 0.03, m + 0.03, 0, 0.065, z0 + fr, z1 - fr);
    for (let k = 1; k < rows; k++) { const z = z0 + fr + ((z1 - z0 - 2 * fr) * k) / rows; at(M.black, s0, s1, 0, 0.065, z - 0.03, z + 0.03); }
  }
  pane(f + 0.04, e - 0.04, z0, z1);
  dressWindow(B, M, key, w, o, z0, z1, t, out);
  // inside casing and stool
  const c = 0.32;
  at(M.trimWhite, f - c, f, -t / 2 - 0.06, -t / 2, z0 - c, z1 + c);
  at(M.trimWhite, e, e + c, -t / 2 - 0.06, -t / 2, z0 - c, z1 + c);
  at(M.trimWhite, f - c - 0.05, e + c + 0.05, -t / 2 - 0.08, -t / 2, z1, z1 + c + 0.06);
  at(M.trimWhite, f - c - 0.08, e + c + 0.08, -t / 2 - 0.2, -t / 2 + 0.1, z0 - 0.08, z0);
}

/** The front doors closed, for looking at the house from outside (they stand open when you walk through). */
function shutDoors(B, M, w, a, b, z0, z1, out) {
  const at = (mat, p, q, o0, o1, za, zb, opts) => B.box('doorsShut', mat, ...rectAlong(w, p, q, out * o0, out * o1), za, zb, opts);
  const m = (a + b) / 2;
  for (const [p, q, h] of [[a, m - 0.015, -1], [m + 0.015, b, 1]]) {
    at(M.black, p, p + 0.34, -0.02, 0.13, z0, z1);
    at(M.black, q - 0.34, q, -0.02, 0.13, z0, z1);
    at(M.black, p, q, -0.02, 0.13, z0, z0 + 1.25);
    at(M.black, p + 0.5, q - 0.5, 0.13, 0.16, z0 + 0.3, z0 + 1.0);
    at(M.black, p, q, -0.02, 0.13, z1 - 0.4, z1);
    const [g0, g1] = [p + 0.34, q - 0.34];
    at(M.glass, g0, g1, 0.04, 0.07, z0 + 1.25, z1 - 0.4, { shadow: false });
    for (const k of [1 / 3, 2 / 3]) { const x = g0 + (g1 - g0) * k; at(M.black, x - 0.03, x + 0.03, 0, 0.11, z0 + 1.25, z1 - 0.4); }
    for (let k = 1; k < 5; k++) { const z = z0 + 1.25 + ((z1 - z0 - 1.65) * k) / 5; at(M.black, g0, g1, 0, 0.11, z - 0.03, z + 0.03); }
    const hx = h < 0 ? q - 0.17 : p + 0.17;
    at(M.brass, hx - 0.03, hx + 0.03, 0.2, 0.26, z0 + 2.4, z0 + 4.6);
    for (const z of [2.6, 4.4]) at(M.brass, hx - 0.03, hx + 0.03, 0.12, 0.24, z0 + z - 0.03, z0 + z + 0.03);
  }
}

function railing(B, M, key, w, a, b, z0) {
  const h = 3.5;
  B.box(key, M.rail, ...rectAlong(w, a, b, -0.09, 0.09), z0 + h - 0.15, z0 + h);
  B.box(key, M.rail, ...rectAlong(w, a, b, -0.05, 0.05), z0 + 0.25, z0 + 0.35);
  for (let t = a + 0.2; t < b - 0.1; t += 0.42) {
    B.box(key, M.rail, ...rectAlong(w, t - 0.03, t + 0.03, -0.03, 0.03), z0 + 0.3, z0 + h - 0.15);
  }
  B.collider(...rectAlong(w, a, b, -0.2, 0.2), z0, z0 + h);
}

// ─── floors and ceilings ─────────────────────────────────────────────────────
function slabBottom(key, room) {
  const z = floorZ(key, room);
  const cx = room.x + room.w / 2;
  const cy = room.y + room.d / 2;
  if (key === 'upper') return floors.main.floor + floors.main.ceiling;
  if (key === 'main' && inRect(MAIN_BLOCK, cx, cy)) return floors.basement.floor + floors.basement.ceiling;
  return z - 0.5;
}

function floorMaterial(M, key, room) {
  if (room.use === 'garage') return M.concrete;
  return M.get(finishOf(key, room).floor);
}

export function buildLevelFloors(B, M, key) {
  const floor = FL(key);
  for (const r of allRooms(floor)) {
    if (r.void || r.stair) continue;
    const z = floorZ(key, r);
    // finish flooring on top, drywall structure below (so ceilings read as ceilings)
    for (const [v, grp] of variants(key, r)) {
      B.box(grp, floorMaterial(M, key, v), v.x, v.x + v.w, v.y, v.y + v.d, z - 0.15, z);
      const fin = finishOf(key, v);
      if (!v.hall && fin.ceiling) {
        const zc = z + ceilingOf(key, v);
        B.box(grp, M.get(fin.ceiling), v.x + 0.2, v.x + v.w - 0.2, v.y + 0.2, v.y + v.d - 0.2, zc - 0.03, zc);
      }
      if (!v.hall && fin.roughIn) roughIn(B, M, grp, v, z, ceilingOf(key, v));
    }
    B.box(key, M.drywall, r.x, r.x + r.w, r.y, r.y + r.d, slabBottom(key, r), z - 0.15);
    B.surface(r.x, r.x + r.w, r.y, r.y + r.d, z, `${key}:${r.id}`);
  }
  // ceilings where no floor sits directly above
  const ceilGroup = `ceil_${key}`;
  if (key === 'upper') {
    const zc = floors.upper.floor + floors.upper.ceiling;
    // held back from the wall line: at full size its edge stuck out through the roof as a white strip above the eave
    const e = 1.1;
    for (const f of floor.footprint) B.box(ceilGroup, M.drywall, f.x + e, f.x + f.w - e, f.y + e, f.y + f.d - e, zc, zc + 0.4);
  }
  if (key === 'main') {
    for (const r of allRooms(floor)) {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.d / 2;
      if (inRect(MAIN_BLOCK, cx, cy)) continue;
      const zc = floorZ(key, r) + (r.id === 'garage' ? 10 : ceilingOf(key, r));
      B.box(ceilGroup, M.drywall, r.x, r.x + r.w, r.y, r.y + r.d, zc, zc + 0.3);
    }
  }
}

/** Exposed rough-in for unfinished rooms: a trunk duct with branches, cable runs and outlet boxes. */
function roughIn(B, M, key, r, z, ceiling) {
  const zc = z + ceiling;
  const alongX = r.w >= r.d;
  const cy = r.y + r.d * 0.35;
  const cx = r.x + r.w * 0.35;
  // trunk duct
  if (alongX) B.box(key, M.duct, r.x + 0.4, r.x + r.w - 0.4, cy - 0.6, cy + 0.6, zc - 1.1, zc - 0.05);
  else B.box(key, M.duct, cx - 0.6, cx + 0.6, r.y + 0.4, r.y + r.d - 0.4, zc - 1.1, zc - 0.05);
  // round-ish branch runs
  const n = Math.max(2, Math.floor((alongX ? r.w : r.d) / 6));
  for (let i = 1; i < n; i++) {
    const t = (alongX ? r.x : r.y) + ((alongX ? r.w : r.d) * i) / n;
    if (alongX) B.box(key, M.duct, t - 0.3, t + 0.3, cy + 0.6, r.y + r.d - 1, zc - 0.7, zc - 0.1, { shadow: false });
    else B.box(key, M.duct, cx + 0.6, r.x + r.w - 1, t - 0.3, t + 0.3, zc - 0.7, zc - 0.1, { shadow: false });
  }
  // outlet / switch boxes on the walls with cable runs up to the ceiling
  for (let t = r.x + 3; t < r.x + r.w - 1; t += 8) {
    for (const [y0, y1] of [[r.y + 0.22, r.y + 0.35], [r.y + r.d - 0.35, r.y + r.d - 0.22]]) {
      B.box(key, M.eBox, t, t + 0.3, y0, y1, z + 1.3, z + 1.65, { shadow: false });
      B.box(key, M.wire, t + 0.12, t + 0.17, y0, y1, z + 1.65, zc, { shadow: false });
    }
  }
}

// ─── stairs ──────────────────────────────────────────────────────────────────
/** Geometry of one stacked U-stair run between two levels. */
function flight(z0, z1, risers) {
  const rise = (z1 - z0) / risers;
  const r1 = Math.ceil(risers / 2);
  const r2 = risers - r1;
  const xL = stair.x + stair.landing;
  const xs1 = xL + (r1 - 1) * stair.tread;          // first riser of the lower flight
  const xa = xL + (r2 - 1) * stair.tread;           // top riser of the upper flight
  const zl = z0 + r1 * rise;                         // landing height
  return { z0, z1, rise, r1, r2, xL, xs1, xa, zl };
}

function buildStairs(B, M) {
  const s = stair;
  const half = s.d / 2;
  const band1 = [s.y, s.y + half - 0.17];
  const band2 = [s.y + half + 0.17, s.y + s.d];
  const zB = floors.basement.floor;
  const zM = floors.main.floor;
  const zU = floors.upper.floor;
  const runs = [
    { group: 'basement', f: flight(zB, zM, s.risers.basementToMain) },
    { group: 'main', f: flight(zM, zU, s.risers.mainToUpper) },
  ].slice(0, s.basementOnly ? 1 : 2);
  for (const { group, f } of runs) {
    // lower flight (band 1): climbs from the open end toward the landing
    for (let k = 1; k < f.r1; k++) {
      const top = f.z0 + k * f.rise;
      const xa0 = f.xs1 - k * s.tread;
      B.box(group, M.oakLVP, xa0, xa0 + s.tread + 0.08, ...band1, Math.max(f.z0, top - 0.9), top);
    }
    // landing
    B.box(group, M.oakLVP, s.x, f.xL, s.y, s.y + s.d, f.zl - 0.9, f.zl);
    // upper flight (band 2): from the landing back toward the open end
    for (let k = 1; k < f.r2; k++) {
      const top = f.zl + k * f.rise;
      const x0 = f.xL + (k - 1) * s.tread;
      B.box(group, M.oakLVP, x0 - 0.08, x0 + s.tread, ...band2, top - 0.9, top);
    }
    // walkable ramps
    const r1 = f.rise / s.tread;
    B.surface(f.xL, f.xs1 + 0.01, ...band1, (x) => Math.min(f.zl, f.z0 + (f.xs1 + 0.5 * s.tread - x) * r1), 'stair');
    B.surface(s.x, f.xL, s.y, s.y + s.d, f.zl, 'landing');
    B.surface(f.xL, f.xa + 0.01, ...band2, (x) => Math.min(f.z1, f.zl + (x - f.xL + 0.5 * s.tread) * r1), 'stair');
  }
  const [lower, upper] = runs.map((r) => r.f);
  if (s.basementOnly) { basementStairTop(B, M, lower); return; }
  // floor slabs inside the stair box
  B.box('basement', M.concrete, s.x, s.x + s.w, s.y, s.y + s.d, zB - 0.5, zB);
  B.surface(lower.xs1, s.x + s.w, s.y, s.y + s.d, zB, 'stair-base');
  const zMainBottom = floors.basement.floor + floors.basement.ceiling;
  B.box('main', M.oakLVP, upper.xs1, s.x + s.w, ...band1, zM - 0.15, zM);
  B.box('main', M.oakLVP, lower.xa, s.x + s.w, s.y + half - 0.17, s.y + s.d, zM - 0.15, zM);
  B.box('main', M.drywall, upper.xs1, s.x + s.w, ...band1, zMainBottom, zM - 0.15);
  B.box('main', M.drywall, lower.xa, s.x + s.w, s.y + half - 0.17, s.y + s.d, zMainBottom, zM - 0.15);
  B.surface(upper.xs1, s.x + s.w, ...band1, zM, 'main:stairtop');
  B.surface(lower.xa, s.x + s.w, ...band2, zM, 'main:stairtop');
  const zUpperBottom = floors.main.floor + floors.main.ceiling;
  B.box('upper', M.carpet, upper.xs1, s.x + s.w, ...band1, zU - 0.15, zU);
  B.box('upper', M.carpet, upper.xa, s.x + s.w, s.y + half - 0.17, s.y + s.d, zU - 0.15, zU);
  B.box('upper', M.drywall, upper.xs1, s.x + s.w, ...band1, zUpperBottom, zU - 0.15);
  B.box('upper', M.drywall, upper.xa, s.x + s.w, s.y + half - 0.17, s.y + s.d, zUpperBottom, zU - 0.15);
  B.surface(upper.xs1, s.x + s.w, ...band1, zU, 'upper:stairtop');
  B.surface(upper.xa, s.x + s.w, ...band2, zU, 'upper:stairtop');
  // center wall between the flights
  const dx0 = s.x + s.landing;
  const dx1 = upper.xs1;
  const dy0 = s.y + half - 0.17;
  const dy1 = s.y + half + 0.17;
  B.box('basement', M.drywall, dx0, dx1, dy0, dy1, zB, zM, { collide: true });
  B.box('main', M.drywall, dx0, dx1, dy0, dy1, zM, zU, { collide: true });
  B.box('upper', M.drywall, dx0, dx1, dy0, dy1, zU, zU + 3.5, { collide: true });
  B.box('upper', M.oakLVP, dx0, dx1, dy0 - 0.05, dy1 + 0.05, zU + 3.5, zU + 3.65);
  // guard across the stairwell at the top
  B.box('upper', M.rail, upper.xs1 - 0.1, upper.xs1 + 0.1, s.y, dy0, zU + 3.35, zU + 3.5);
  for (let y = s.y + 0.3; y < dy0; y += 0.42) B.box('upper', M.rail, upper.xs1 - 0.03, upper.xs1 + 0.03, y - 0.03, y + 0.03, zU, zU + 3.4);
  B.collider(upper.xs1 - 0.2, upper.xs1 + 0.2, s.y, dy0, zU, zU + 3.5);
  // under-stair closet wall in the basement
  B.box('basement', M.drywall, lower.xa - 0.17, lower.xa + 0.17, dy1, s.y + s.d, zB, zM - 0.9, { collide: true });
}

/** Basement-only U-stair: main-floor slab over the top flight's end, guards around the opening. */
function basementStairTop(B, M, lower) {
  const s = stair;
  const half = s.d / 2;
  const zB = floors.basement.floor;
  const zM = floors.main.floor;
  B.box('basement', M.concrete, s.x, s.x + s.w, s.y, s.y + s.d, zB - 0.5, zB);
  B.surface(lower.xs1, s.x + s.w, s.y, s.y + s.d, zB, 'stair-base');
  const zMainBottom = floors.basement.floor + floors.basement.ceiling;
  const b2 = [s.y + half - 0.17, s.y + s.d];
  B.box('main', M.oakLVP, lower.xa, s.x + s.w, ...b2, zM - 0.15, zM);
  B.box('main', M.drywall, lower.xa, s.x + s.w, ...b2, zMainBottom, zM - 0.15);
  B.surface(lower.xa, s.x + s.w, s.y + half + 0.17, s.y + s.d, zM, 'main:stairtop');
  const dx0 = s.x + s.landing;
  const dy0 = s.y + half - 0.17;
  const dy1 = s.y + half + 0.17;
  // center wall between the flights, capped as a half-wall guard on the main floor
  B.box('basement', M.drywall, dx0, lower.xs1, dy0, dy1, zB, zM, { collide: true });
  B.box('main', M.drywall, dx0, s.x + s.w, dy0, dy1, zM, zM + 3.5, { collide: true });
  B.box('main', M.oakLVP, dx0, s.x + s.w, dy0 - 0.05, dy1 + 0.05, zM + 3.5, zM + 3.65);
  // guard across the open end of the down flight, toward the foyer
  B.box('main', M.rail, s.x + s.w - 0.1, s.x + s.w + 0.1, s.y, dy0, zM + 3.35, zM + 3.5);
  for (let y = s.y + 0.3; y < dy0; y += 0.42) B.box('main', M.rail, s.x + s.w - 0.03, s.x + s.w + 0.03, y - 0.03, y + 0.03, zM, zM + 3.4);
  B.collider(s.x + s.w - 0.2, s.x + s.w + 0.2, s.y, dy0, zM, zM + 3.5);
  B.box('basement', M.drywall, lower.xa - 0.17, lower.xa + 0.17, dy1, s.y + s.d, zB, zM - 0.9, { collide: true });
}

// ─── grand curved stair (main → upper) ──────────────────────────────────────
const FRONT_INSIDE = floors.main.footprint[0].y + floors.main.footprint[0].d - build.exteriorWall / 2;
function buildGrandStair(B, M) {
  const g = grandStair;
  if (!g) return;
  const zM = floors.main.floor;
  const zU = floors.upper.floor;
  const risers = stair.risers.mainToUpper;
  const rise = (zU - zM) / risers;
  const treads = risers - 1;
  const a0 = (g.a0 * Math.PI) / 180;
  const a1 = (g.a1 * Math.PI) / 180;
  const da = (a0 - a1) / treads;
  const P = (a, r) => [g.cx + r * Math.cos(a), g.cy + r * Math.sin(a)];
  const grp = 'main';
  const railH = 3.1;
  for (let k = 0; k < treads; k++) {
    const aA = a0 - k * da;
    const aB = a0 - (k + 1) * da;
    const top = zM + (k + 1) * rise;
    const [ia, oa, ib, ob] = [P(aA, g.rIn), P(aA, g.rOut), P(aB, g.rIn), P(aB, g.rOut)];
    const nose = 0.08;
    const [ian, oan] = [P(aA + nose / g.rIn, g.rIn), P(aA + nose / g.rOut, g.rOut)];
    // oak tread with a small nosing, painted riser
    slabPoly(B, grp, M.oakLVP, M.oakLVP, [[...ian, top], [...oan, top], [...ob, top], [...ib, top]], 0.12);
    slabPoly(B, grp, M.trimWhite, M.trimWhite, [[...ia, top - rise], [...oa, top - rise], [...oa, top - 0.12], [...ia, top - 0.12]], 0.05);
    // curved stringers (plaster) and the soffit underneath
    const zb = top - rise - 0.9;
    for (const [p, q] of [[oa, ob], [ia, ib]]) {
      slabPoly(B, grp, M.drywall, M.drywall, [[...p, zb], [...q, zb + rise], [...q, top + 0.15], [...p, top + 0.15 - rise]], 0.18);
    }
    slabPoly(B, grp, M.drywall, M.drywall, [[...ia, zb], [...oa, zb], [...ob, zb + rise], [...ib, zb + rise]], 0.05);
    // wrought-iron balusters + oak handrail on both sides
    for (const [p, q] of [[oa, ob], [ia, ib]]) {
      const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      B.box(grp, M.rail, mx - 0.04, mx + 0.04, my - 0.04, my + 0.04, top, top + railH);
      slabPoly(B, grp, M.oakLVP, M.oakLVP, [[...p, top - rise / 2 + railH], [...q, top + rise / 2 + railH], [...q, top + rise / 2 + railH + 0.22], [...p, top - rise / 2 + railH + 0.22]], 0.16);
    }
  }
  // starting newel + a bullnose first step flaring past the stringer
  const foot = P(a0, (g.rIn + g.rOut) / 2);
  const [n0] = [P(a0, g.rOut + 0.4)];
  n0[1] = Math.min(n0[1], FRONT_INSIDE - 0.1);   // keep it in the foyer: it was landing out on the stoop
  B.box(grp, M.trimWhite, n0[0] - 0.35, n0[0] + 0.35, n0[1] - 0.35, n0[1] + 0.05, zM, zM + 4, { collide: true });
  B.box(grp, M.oakLVP, n0[0] - 0.45, n0[0] + 0.45, n0[1] - 0.45, n0[1] + 0.15, zM + 4, zM + 4.3);
  void foot;
  // walkable treads
  B.surface(g.cx - g.rOut, g.cx + g.rOut, g.cy - g.rOut, g.cy + g.rOut, (x, y) => {
    const r = Math.hypot(x - g.cx, y - g.cy);
    if (r < g.rIn || r > g.rOut) return -Infinity;
    const a = Math.atan2(y - g.cy, x - g.cx);
    if (a > a0 || a < a1) return -Infinity;
    const k = Math.min(treads - 1, Math.floor((a0 - a) / da));
    return zM + (k + 1) * rise;
  }, 'grand-stair');
}

// ─── fireplace chimney (living room → above the roof) ───────────────────────
function buildChimney(B, M) {
  const fp = floors.main.furniture.find((f) => f.type === 'fireplace');
  if (!fp || fp.electric) return;   // electric: no flue, no chimney
  const roof = roofById('main');
  const cy = fp.y + fp.d / 2;
  const roofAt = roof.eave + Math.min(cy - roof.y, roof.y + roof.d - cy) * (roof.pitch / 12);
  const top = roofAt + 4;
  const zU = floors.upper.floor;
  const zTop = zU + floors.upper.ceiling;
  B.box('main', M.stone, fp.x, fp.x + fp.w, fp.y, fp.y + fp.d, fp.h, zU, { collide: true });
  B.box('upper', M.stone, fp.x, fp.x + fp.w, fp.y, fp.y + fp.d, zU, zTop, { collide: true });
  B.box('roof', M.stone, fp.x - 0.4, fp.x + fp.w + 0.6, fp.y - 0.3, fp.y + fp.d + 0.3, zTop, top);
  B.box('roof', M.black, fp.x - 0.7, fp.x + fp.w + 0.9, fp.y - 0.6, fp.y + fp.d + 0.6, top, top + 0.35);
}

// ─── furniture ───────────────────────────────────────────────────────────────
export function buildLevelFurniture(B, M, key) {
  const floor = FL(key);
  const rooms = allRooms(floor);
  for (const f of floor.furniture || []) {
    if (f.type === 'chimney') continue;
    const room = roomAt(rooms, f.x + f.w / 2, f.y + f.d / 2);
    const base = floorZ(key, room) + (typeof f.elev === 'number' ? f.elev : 0);
    // phase-only furniture (e.g. the Phase 2 theater seating) goes in `<level>@<phase>`
    const v = variants(key, room).find(([, g]) => !f.phase || g.endsWith(`@${f.phase}`)) || [room];
    B.phase = f.phase || null;
    furniture(B, M, f.phase ? `${key}@${f.phase}` : key, f, base, v[0], paletteFor(M, key, v[0]));
    B.phase = null;
  }
}

// ─── labels ──────────────────────────────────────────────────────────────────
function buildLabels(key, root) {
  for (const r of FL(key).rooms) {
    if (r.stair || r.noLabel) continue;
    const div = document.createElement('div');
    div.className = r.void ? 'room-label no-size' : 'room-label';
    div.innerHTML = `<b>${r.name}</b>${r.void ? '' : `<span>${r.sizeText ?? `${fmtFeet(r.w)} × ${fmtFeet(r.d)}`}</span>`}`;
    const obj = new CSS2DObject(div);
    obj.position.set(r.x + r.w / 2, floorZ(key, r) + (r.void ? 1 : 3.2), r.y + r.d / 2);
    root.add(obj);
  }
}
