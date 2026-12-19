// Quantity takeoff: measures the house in the config for the cost estimator.
// Pure (no Three.js), so it runs in the browser and in Node (`npm run takeoff`).
//
// takeoff({ phase }) returns
//   items:   [{ key, qty, level, room }]   every measured piece, tagged with where it is
//   totals:  { key: qty }                  the same summed per quantity key
//   rooms:   [{ level, room, area, finished }]
//   warnings, notes
// The quantity keys are the `qty` names used in src/config/costs.json; QTY
// below says what each one measures.
import * as current from '../config/house.js';
import { allRooms, deriveWalls, roomAt } from './layout.js';
import { resolveFinish, roomInPhase } from './finish.js';

const EPS = 1e-6;

/** What each quantity key measures (shown in the takeoff printout and the estimate). */
export const QTY = {
  one:                   ['each',      'Lump sum'],
  'area.total':          ['sq ft',     'House floor area, finished + unfinished (no garage, no open-to-below)'],
  'area.finished':       ['sq ft',     'Finished floor area'],
  'area.unfinished':     ['sq ft',     'Unfinished floor area (gym, theater shell, mechanical, storage, stair shafts)'],
  'area.garage':         ['sq ft',     'Garage floor area'],
  'area.footprint':      ['sq ft',     'Ground the buildings sit on (house + garage)'],
  'area.basement':       ['sq ft',     'Basement footprint (dig-out and slab)'],
  'area.framedFloor':    ['sq ft',     'Framed floors: main level + upper level (minus open-to-below)'],
  'area.atticFloor':     ['sq ft',     'Ceilings under the attic: upper floor + one-story wing'],
  'area.extWall.gross':  ['sq ft',     'Exterior wall area, framed and sided, incl. gable ends'],
  'area.extWall.net':    ['sq ft',     'Exterior wall area less windows and doors'],
  'area.siding':         ['sq ft',     'Sided exterior wall (all of it on the farmhouse; none on the all-stone manor)'],
  'area.stone':          ['sq ft',     'Stone veneer: the wainscot band, or every wall on the all-stone manor (plus the turret)'],
  'area.customGlass':    ['sq ft',     'Custom fixed glazing: turret glass bands, arched / tall gable windows'],
  'area.roof':           ['sq ft',     'Roof surface, along the slope, incl. overhangs (framing and sheathing)'],
  'area.roof.metal':     ['sq ft',     'Roof finished in standing-seam metal'],
  'area.roof.slate':     ['sq ft',     'Roof finished in slate (manor)'],
  'area.drywall':        ['sq ft',     'Drywall: wall faces + ceilings'],
  'area.paint':          ['sq ft',     'Painted surfaces: walls + ceilings of finished rooms, painted block'],
  'area.floor.carpet':   ['sq ft',     'Carpet'],
  'area.floor.lvp':      ['sq ft',     'Luxury vinyl plank'],
  'area.floor.tile':     ['sq ft',     'Tile / slate'],
  'area.floor.concrete': ['sq ft',     'Sealed concrete'],
  'area.floor.special':  ['sq ft',     'Turf, stall mats, theater carpet'],
  'area.countertop':     ['sq ft',     'Countertop surface (counters, vanities, islands)'],
  'area.porch':          ['sq ft',     'Front porch'],
  'area.deck':           ['sq ft',     'Rear deck (framed)'],
  'area.terrace':        ['sq ft',     'Raised stone terrace in place of a framed deck'],
  'area.pavers':         ['sq ft',     'Pavers: covered patio + paver grid'],
  'area.gravel':         ['sq ft',     'Gravel driveway + motor court'],
  'area.concreteDrive':  ['sq ft',     'Circular front drive (concrete), less where it overlaps the court'],
  'area.poolDeck':       ['sq ft',     'Pool deck (less pool, hot tub, pool house)'],
  'area.poolHouse':      ['sq ft',     'Pool house, enclosed'],
  'length.foundation':   ['linear ft', 'Footings under every outside wall (house + garage)'],
  'length.basementWall': ['linear ft', 'Poured basement walls (all but the walkout side)'],
  'length.intWall':      ['linear ft', 'Interior walls'],
  'length.eave':         ['linear ft', 'Eaves that get gutters'],
  'length.glassDoor':    ['linear ft', 'Glass door width'],
  'length.cabinets':     ['linear ft', 'Cabinet run (counters, vanities, islands)'],
  'length.railing':      ['linear ft', 'Deck railing'],
  'count.window':        ['each',      'Windows'],
  'count.entryDoor':     ['each',      'Front entry door'],
  'count.exteriorDoor':  ['each',      'Other outside doors (garage entry, basement, side)'],
  'count.interiorDoor':  ['each',      'Interior doors'],
  'count.garageDoor':    ['each',      'Garage doors'],
  'count.casedOpening':  ['each',      'Cased openings'],
  'count.passthrough':   ['each',      'Pass-through windows'],
  'count.bathroom':      ['each',      'Bathrooms (incl. powder)'],
  'count.wetBath':       ['each',      'Bathrooms with a tub or shower'],
  'count.toilet':        ['each',      'Toilets'],
  'count.sink':          ['each',      'Sinks'],
  'count.tub':           ['each',      'Tubs'],
  'count.shower':        ['each',      'Showers'],
  'count.fixture':       ['each',      'Plumbing fixtures (toilets + sinks + tubs + showers)'],
  'count.kitchen':       ['each',      'Kitchens'],
  'count.appliance':     ['each',      'Appliances drawn in the plan (laundry, ovens, bar fridges)'],
  'count.fireplace':     ['each',      'Fireplaces'],
  'count.stairFlight':   ['each',      'Interior stair flights (straight / U-stair)'],
  'count.curvedStair':   ['each',      'Curved grand stair'],
  'count.chimney':       ['each',      'Freestanding masonry chimneys (beyond the fireplace flue)'],
  'count.outdoorKitchen':['each',      'Outdoor kitchen'],
  'count.stubOut':       ['each',      'Utility stub-outs'],
  'count.pool':          ['each',      'Pool'],
  'count.hotTub':        ['each',      'Hot tub'],
};

const LEVEL_KEYS = ['basement', 'main', 'upper'];
const LEVEL_NAMES = { basement: 'Basement', main: 'Main', upper: 'Upper', garage: 'Garage', house: 'Whole house', site: 'Outdoor', phase2: 'Phase 2' };

const FLOORING = {
  carpet: 'carpet', theaterCarpet: 'special', lvpGray: 'lvp', oakLVP: 'lvp', slateTile: 'tile',
  sealedConcrete: 'concrete', concrete: 'concrete', stallMats: 'special', turf: 'special',
};

const rectArea = (r) => r.w * r.d;
const overlapArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y));
const polyArea = (pts) => Math.abs(pts.reduce((s, [x, y], i) => {
  const [x2, y2] = pts[(i + 1) % pts.length];
  return s + x * y2 - x2 * y;
}, 0)) / 2;

/** Height of an opening, and the part of it below `z` (for the wainscot band). */
function openingSize(o, build) {
  const isWin = ['window', 'passthrough'].includes(o.kind);
  const sill = isWin ? (o.sill ?? (o.kind === 'passthrough' ? 3.5 : build.windowSill)) : 0;
  const head = o.head ?? (isWin ? build.windowHead : build.doorHeight);
  return { w: o.to - o.from, sill, head, h: head - sill };
}

/** Does wall `w` lie along an edge of one of `rects`? Returns the overlapping length. */
function sharedLength(w, rects) {
  let len = 0;
  for (const r of rects) {
    const edges = w.axis === 'x' ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
    if (!edges.some((e) => Math.abs(e - w.at) < EPS)) continue;
    const [lo, hi] = w.axis === 'x' ? [r.y, r.y + r.d] : [r.x, r.x + r.w];
    len += Math.max(0, Math.min(hi, w.to) - Math.max(lo, w.from));
  }
  return len;
}

/** Wall runs cut wherever the room on either side changes: [{ w, a, b, A, C }]. */
function wallSegments(floor) {
  const rooms = allRooms(floor);
  const { walls } = deriveWalls(floor);
  const at = (w, s, off) => (w.axis === 'x' ? [w.at + off, s] : [s, w.at + off]);
  const out = [];
  for (const w of walls) {
    const cuts = new Set([w.from, w.to]);
    for (const r of rooms) {
      for (const e of w.axis === 'y' ? [r.x, r.x + r.w] : [r.y, r.y + r.d]) if (e > w.from + EPS && e < w.to - EPS) cuts.add(e);
    }
    const pts = [...cuts].sort((p, q) => p - q);
    for (let i = 0; i < pts.length - 1; i++) {
      const m = (pts[i] + pts[i + 1]) / 2;
      out.push({ w, a: pts[i], b: pts[i + 1], A: roomAt(rooms, ...at(w, m, -0.3)), C: roomAt(rooms, ...at(w, m, 0.3)) });
    }
  }
  return out;
}

/** Roof surface and gutter length for one gable roof. */
function gable(r, abutting) {
  const s = r.pitch / 12;
  const o = (side) => (abutting(r, side) ? 0 : r.overhang);
  const [len, span, oa0, oa1, ob] = r.ridge === 'x'
    ? [r.w, r.d, o('x0'), o('x1'), r.overhang]
    : [r.d, r.w, o('y0'), o('y1'), r.overhang];
  const along = len + oa0 + oa1;
  const across = span + 2 * ob;
  const ends = (abutting(r, r.ridge === 'x' ? 'x0' : 'y0') ? 0 : 1) + (abutting(r, r.ridge === 'x' ? 'x1' : 'y1') ? 0 : 1);
  return {
    area: along * across * Math.hypot(1, s),
    eave: 2 * along,
    gableEnds: ends * 0.5 * span * (span / 2) * s,     // siding on the triangle at each open end
  };
}

/**
 * Hip roof: every side slopes, so its surface is the plan area (with overhangs)
 * times the slope factor. A side that butts into another building gets no
 * overhang and no gutter.
 */
function hip(r, abutting) {
  const s = r.pitch / 12;
  const o = (side) => (abutting(r, side) ? 0 : (r.overhang ?? 1.5));
  const W = r.w + o('x0') + o('x1');
  const D = r.d + o('y0') + o('y1');
  const eave = ['x0', 'x1', 'y0', 'y1'].filter((side) => !abutting(r, side))
    .reduce((t, side) => t + (side[0] === 'x' ? D : W), 0);
  return { area: W * D * Math.hypot(1, s), eave };
}

const driveCache = new Map();

const inPoly = (pts, x, y) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/**
 * Measure everything. `phase` 1 = initial build; 2 = also the pool, hot tub,
 * pool deck and pool house (and the theater finished). `cfg` = which house
 * (default: the one in use; pass another house's config to compare).
 */
export function takeoff({ phase, cfg = current } = {}) {
  const { floors, exterior, site, phases, build, grandStair, finishLevels } = cfg;
  phase = phase ?? phases.default;
  const items = [];
  const warnings = [];
  const add = (key, qty, level, room) => {
    if (!(key in QTY)) warnings.push(`unknown quantity key ${key}`);
    if (Math.abs(qty) > EPS) items.push({ key, qty, level, room });
  };
  const HOUSE = ['house', 'Whole house'];
  const OUT = ['site', 'Outdoor'];
  const P2 = ['phase2', 'Pool + pool house'];

  const garage = exterior.garage;
  const levels = Object.fromEntries([...LEVEL_KEYS.map((k) => [k, floors[k]]), ...(garage ? [['garage', garage]] : [])]);
  const mainBlock = floors.upper.footprint[0];
  const wing = floors.main.footprint.find((f) => f !== mainBlock);
  const houseFP = floors.main.footprint;
  const garageFP = garage ? garage.footprint : [];
  const roomName = (key, r) => (r.hall ? 'Hall' : key === 'garage' ? 'Garage' : r.name);
  const inside = (rect, x, y) => x > rect.x - EPS && x < rect.x + rect.w + EPS && y > rect.y - EPS && y < rect.y + rect.d + EPS;

  // ── exterior wall height on each level (same rules as the 3D walls) ──
  const extHeight = (key, r) => {
    const f = levels[key];
    if (f.wallTop) return f.wallTop;
    if (key === 'basement') return floors.main.floor - f.floor;
    if (key === 'upper') return f.ceiling;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.d / 2;
    if (inside(mainBlock, cx, cy)) return floors.upper.floor - f.floor;
    return exterior.roofs.find((q) => q.id === 'wing').eave - f.floor;
  };
  const ceilingOf = (key, r) => r.ceiling || levels[key].ceiling;
  const rearY = Math.min(...floors.basement.footprint.map((f) => f.y));   // the walkout face (the rear wall)
  const manor = exterior.style === 'manor';     // all-stone walls, slate roofs
  const addRoof = (area) => { add('area.roof', area, ...HOUSE); add(manor ? 'area.roof.slate' : 'area.roof.metal', area, ...HOUSE); };
  // the main block's front and rear faces sit under the porch / deck: no stone band there
  const onPorchOrDeck = (key, w, a, b) => key === 'main' && w.axis === 'y'
    && (Math.abs(w.at - mainBlock.y) < EPS || Math.abs(w.at - (mainBlock.y + mainBlock.d)) < EPS)
    && a >= mainBlock.x - EPS && b <= mainBlock.x + mainBlock.w + EPS;

  // ── rooms: floor area, flooring, ceilings, fixtures ──
  const roomList = [];
  const finishByRoom = new Map();
  for (const [key, floor] of Object.entries(levels)) {
    for (const base of allRooms(floor)) {
      const r = roomInPhase(base, phase);
      const fin = resolveFinish(floor, r, finishLevels);
      finishByRoom.set(base, { r, fin });
      if (r.void) continue;
      const name = roomName(key, r);
      const a = rectArea(r);
      if (key === 'garage') { add('area.garage', a, key, name); continue; }
      const finished = r.finished !== false;
      roomList.push({ level: key, room: name, area: a, finished });
      add('area.total', a, key, name);
      add(finished ? 'area.finished' : 'area.unfinished', a, key, name);
      if (r.stair) continue;                        // treads are in the stair line
      const kind = FLOORING[fin.floor];
      if (!kind) warnings.push(`no flooring type for "${fin.floor}" (${name}); counted as tile`);
      add(`area.floor.${kind || 'tile'}`, a, key, name);
    }
  }

  // ── walls: framing, siding, stone, drywall, paint, openings ──
  let extGross = 0;
  for (const [key, floor] of Object.entries(levels)) {
    const neighbours = key === 'garage' ? houseFP : key === 'main' ? garageFP : [];
    const segs = wallSegments(floor);

    for (const sg of segs) {
      const { w, a, b, A, C } = sg;
      const len = b - a;
      const ext = w.kind === 'exterior';
      const sides = [A, C].filter(Boolean);
      const segWall = { ...w, from: a, to: b };
      const covered = ext && sharedLength(segWall, neighbours) > EPS;   // wall against the garage / house
      if (sides.length === 2 && sides.every((r) => r.void)) continue;
      const voidRail = sides.some((r) => r.void) && sides.some((r) => r.hall);

      if (ext && !covered) {
        const r = sides[0];
        const h = extHeight(key, r);
        const walkout = key === 'basement' && w.axis === 'y' && Math.abs(w.at - rearY) < EPS;
        if (key !== 'basement' || walkout) {
          extGross += len * h;
          add('area.extWall.gross', len * h, ...HOUSE);
        }
        if (key === 'main' || key === 'garage') add('length.foundation', len, ...HOUSE);
        if (key === 'basement' && !walkout) add('length.basementWall', len, ...HOUSE);
        // stone wainscot: main level + garage, except the faces under the porch / deck
        if (!manor && (key === 'main' || key === 'garage') && !onPorchOrDeck(key, w, a, b)) add('area.stone', len * exterior.wainscotHeight, ...HOUSE);
      }
      if (!ext) for (const r of sides) add('length.intWall', len / 2, key, roomName(key, r));

      // room-side faces: drywall and paint
      for (const base of sides) {
        const { r, fin } = finishByRoom.get(base);   // as it is in this phase
        const h = voidRail ? 3.5 : r.void ? floors.upper.ceiling : ceilingOf(key, r);
        const face = len * h;
        const name = roomName(key, r);
        if (fin.walls !== 'paintedBlock') add('area.drywall', face, key, name);
        if ((r.finished !== false && !r.stair) || fin.walls === 'paintedBlock') add('area.paint', face, key, name);
      }
    }

    // openings: counted once each, subtracted from the wall areas
    const rooms = allRooms(floor);
    const { walls } = deriveWalls(floor);
    for (const w of walls) {
      for (const o of w.openings) {
        // the garage's door into the mudroom is the main floor's door seen from the other side
        if (key === 'garage' && floors.main.openings.some((p) => p.on === o.on && Math.abs(p.at - o.at) < EPS && p.from < o.to && p.to > o.from)) continue;
        const m = (o.from + o.to) / 2;
        const pt = (off) => (w.axis === 'x' ? [w.at + off, m] : [m, w.at + off]);
        const sides = [roomAt(rooms, ...pt(-0.3)), roomAt(rooms, ...pt(0.3))].filter(Boolean).map((b) => finishByRoom.get(b));
        const ext = w.kind === 'exterior';
        // the room the opening belongs to: the inside room, else the smaller non-hall room
        const owner = ext ? sides[0]?.r
          : sides.map((s) => s.r).sort((p, q) => (!!p.hall - !!q.hall) || (rectArea(p) - rectArea(q)))[0];
        const where = [key, owner ? roomName(key, owner) : 'Hall'];
        const sz = openingSize(o, build);
        const hole = o.kind === 'railing' ? sz.w * build.doorHeight : sz.w * sz.h;
        const covered = ext && sharedLength({ ...w, from: o.from, to: o.to }, neighbours) > EPS;
        if (ext && !covered) {
          const walkout = key === 'basement' && w.axis === 'y' && Math.abs(w.at - rearY) < EPS;
          if (key !== 'basement' || walkout) add('area.extWall.net', -hole, ...HOUSE);
          if (!manor && (key === 'main' || key === 'garage') && !onPorchOrDeck(key, w, m, m)) {
            add('area.stone', -sz.w * Math.max(0, Math.min(exterior.wainscotHeight, sz.head) - sz.sill), ...HOUSE);
          }
        }
        for (const { r, fin } of sides) {
          const nm = roomName(key, r);
          if (fin.walls !== 'paintedBlock') add('area.drywall', -hole, key, nm);
          if ((r.finished !== false && !r.stair) || fin.walls === 'paintedBlock') add('area.paint', -hole, key, nm);
        }
        switch (o.kind) {
          case 'window': add('count.window', 1, ...where); break;
          case 'entry': add('count.entryDoor', 1, ...where); break;
          case 'glassdoor': add('length.glassDoor', sz.w, ...where); break;
          case 'door': add(ext ? 'count.exteriorDoor' : 'count.interiorDoor', 1, ...where); break;
          case 'garage': add('count.garageDoor', 1, ...where); break;
          case 'opening': add('count.casedOpening', 1, ...where); break;
          case 'passthrough': add('count.passthrough', 1, ...where); break;
          default: break;                           // railings: part of the stair / gallery
        }
      }
    }

    // ceilings
    for (const base of allRooms(floor)) {
      const { r, fin } = finishByRoom.get(base);
      if (r.void) continue;
      const name = roomName(key, r);
      const a = rectArea(r);
      add('area.drywall', a, key, name);
      if (r.finished !== false && !r.stair) add('area.paint', a, key, name);
    }

    // fixtures and built-ins
    for (const f of floor.furniture || []) {
      const cx = f.x + f.w / 2;
      const cy = f.y + f.d / 2;
      const base = roomAt(rooms, cx, cy);
      const r = base ? finishByRoom.get(base).r : null;
      const where = [key, r ? roomName(key, r) : 'Hall'];
      const long = Math.max(f.w, f.d);
      switch (f.type) {
        case 'toilet': add('count.toilet', 1, ...where); add('count.fixture', 1, ...where); break;
        case 'tub': add('count.tub', 1, ...where); add('count.fixture', 1, ...where); break;
        case 'shower': add('count.shower', 1, ...where); add('count.fixture', 1, ...where); break;
        case 'counter': case 'island':
          add('length.cabinets', long, ...where);
          add('area.countertop', f.w * f.d, ...where);
          if (f.sink) { const n = typeof f.sink === 'number' ? f.sink : 1;   // sink: 2 = double vanity
            add('count.sink', n, ...where); add('count.fixture', n, ...where); }
          break;
        case 'appliance': case 'oven':
          // mechanical-room blocks are the furnace / water heater (HVAC and plumbing lines)
          if (r && r.finished === false) break;
          add('count.appliance', Math.max(1, Math.floor(long / 2.4)), ...where);   // a 5 ft block = washer + dryer
          break;
        case 'fireplace': add('count.fireplace', 1, ...where); break;
        default: break;
      }
    }
  }
  // net exterior wall = gross (openings were subtracted above)
  add('area.extWall.net', extGross, ...HOUSE);

  // bathrooms, kitchens, stairs
  for (const [key, floor] of Object.entries(levels)) {
    for (const r of floor.rooms) {
      if (r.use === 'bath') {
        add('count.bathroom', 1, key, r.name);
        const wet = (floor.furniture || []).some((f) => ['tub', 'shower'].includes(f.type)
          && f.x + f.w / 2 > r.x && f.x + f.w / 2 < r.x + r.w && f.y + f.d / 2 > r.y && f.y + f.d / 2 < r.y + r.d);
        if (wet) add('count.wetBath', 1, key, r.name);
      }
      if (r.id === 'kitchen') add('count.kitchen', 1, key, r.name);
    }
  }
  const stairLevels = LEVEL_KEYS.filter((k) => floors[k].rooms.some((r) => r.stair)).length;
  add('count.stairFlight', 2 * Math.max(0, stairLevels - 1), 'main', 'Stairs');   // U-stair: two flights per story
  if (grandStair) add('count.curvedStair', 1, 'main', (floors.main.rooms.find((r) => r.id === 'foyer') || { name: 'Foyer' }).name);

  // ── structure ──
  const basementFP = floors.basement.footprint.reduce((s, f) => s + rectArea(f), 0);
  add('area.basement', basementFP, ...HOUSE);
  add('area.footprint', houseFP.reduce((s, f) => s + rectArea(f), 0) + garageFP.reduce((s, f) => s + rectArea(f), 0), ...HOUSE);
  const voids = floors.upper.rooms.filter((r) => r.void).reduce((s, r) => s + rectArea(r), 0);
  add('area.framedFloor', houseFP.reduce((s, f) => s + rectArea(f), 0) + rectArea(mainBlock) - voids, ...HOUSE);
  add('area.atticFloor', rectArea(mainBlock) + (wing ? rectArea(wing) : 0), ...HOUSE);

  // ── roofs ──
  const buildings = { main: mainBlock, wing, ...(garage && !garage.place.angle ? { garage: garage.footprint[0] } : {}) };
  const abutting = (r, side) => {
    if (r.id === 'main') return false;
    return Object.entries(buildings).filter(([k, v]) => k !== r.id && v).some(([, o]) => {
      if (side === 'x0') return Math.abs(o.x + o.w - r.x) < EPS && o.y < r.y + r.d && o.y + o.d > r.y;
      if (side === 'x1') return Math.abs(o.x - (r.x + r.w)) < EPS && o.y < r.y + r.d && o.y + o.d > r.y;
      if (side === 'y0') return Math.abs(o.y + o.d - r.y) < EPS && o.x < r.x + r.w && o.x + o.w > r.x;
      return Math.abs(o.y - (r.y + r.d)) < EPS && o.x < r.x + r.w && o.x + o.w > r.x;
    });
  };
  const roofs = [...exterior.roofs, ...(garage && garage.roof ? [garage.roof] : [])];
  const mainRoof = exterior.roofs.find((r) => r.id === 'main');
  const glass = (area) => { add('area.customGlass', area, ...HOUSE); add('area.extWall.net', -area, ...HOUSE); };
  for (const r of roofs) {
    if (r.type === 'hip') {
      const h = hip(r, abutting);
      addRoof(h.area);
      add('length.eave', h.eave, ...HOUSE);
    } else if (r.type === 'xgable') {
      // a gable facing the front or rear, on top of the hip roof behind it: where the two
      // overlap only the steeper slope shows, so add the extra over the host roof's slope
      const W = r.x1 - r.x0;
      const o = r.overhang ?? 1;
      const xm = (r.x0 + r.x1) / 2;
      const host = roofs.find((q) => q.type === 'hip' && xm > q.x && xm < q.x + q.w
        && (Math.abs(q.y - r.wallY) < EPS || Math.abs(q.y + q.d - r.wallY) < EPS)) || mainRoof;
      const plan = (W + 2 * o) * (r.back + o + (r.project || 0));
      addRoof(plan * Math.max(0, Math.hypot(1, r.pitch / 12) - Math.hypot(1, host.pitch / 12)));
      const tri = 0.5 * W * (W / 2) * (r.pitch / 12);   // the gable face above the eave
      add('area.extWall.gross', tri, ...HOUSE);
      add('area.extWall.net', tri, ...HOUSE);
      if (r.window) glass(r.window.w * (r.window.z1 - r.window.z0));
    } else if (r.type === 'gable') {
      const g = gable(r, abutting);
      addRoof(g.area);
      add('length.eave', g.eave, ...HOUSE);
      add('area.extWall.gross', g.gableEnds, ...HOUSE);
      add('area.extWall.net', g.gableEnds, ...HOUSE);
    } else if (r.type === 'crossGable') {
      // the steeper center gable replaces part of the main roof: add the difference
      const plan = (r.width + 2 * r.overhang) * (mainBlock.d + 2 * r.overhang);
      addRoof(plan * (Math.hypot(1, r.pitch / 12) - Math.hypot(1, mainRoof.pitch / 12)));
      const tri = 2 * 0.5 * r.width * (r.width / 2) * (r.pitch / 12);
      add('area.extWall.gross', tri, ...HOUSE);
      add('area.extWall.net', tri, ...HOUSE);
    }
  }
  // glass turret: a half 16-sided drum of stone with two glass bands, under a slate cone
  const t = exterior.turret;
  if (t) {
    const side = 2 * t.r * Math.sin(Math.PI / 16);
    const perim = 8 * side;
    const bands = t.bands || [[t.z0 + 1.2, t.z0 + 9], [t.z0 + 12.5, t.z1 - 1.2]];
    const g = perim * bands.reduce((s, [a, b]) => s + (b - a), 0);
    add('area.customGlass', g, ...HOUSE);
    add('area.stone', perim * (t.z1 - t.z0) - g, ...HOUSE);
    const ro = t.r + 1;
    const slant = Math.hypot(t.roofH + 0.6, ro * Math.cos(Math.PI / 16));
    addRoof(16 * 0.5 * (2 * ro * Math.sin(Math.PI / 16)) * slant);
  }
  add('count.chimney', (exterior.chimneys || []).length, ...HOUSE);
  const p = exterior.porch;
  if (p) {
    if (!p.noRoof) {
      const slope = (p.roofHigh - p.roofLow) / p.d;
      addRoof((p.w + 2) * (p.d + 1) * Math.hypot(1, slope));
      add('length.eave', p.w + 2, ...HOUSE);
    }
    add('area.porch', p.w * p.d, ...OUT);
  }
  const deck = exterior.deck;
  if (deck) {
    add(deck.stone ? 'area.terrace' : 'area.deck', deck.w * deck.d, ...OUT);
    const gate = deck.gate ? deck.gate.y1 - deck.gate.y0 : 0;
    add('length.railing', deck.w + 2 * deck.d - (deck.stairs ? deck.stairs.w : 0) - gate, ...OUT);
    if (deck.kitchen) add('count.outdoorKitchen', 1, ...OUT);
    const c = deck.cover;
    if (c) {
      addRoof((c.w + 2) * (c.d + 1) * Math.hypot(1, c.pitch / 12));
      add('length.eave', (c.w + 2) + 2 * (c.d + 1), ...HOUSE);
    }
  }

  // ── site ──
  const ph = phases[phase] || {};
  if (site.coveredPatio) add('area.pavers', rectArea(site.coveredPatio), ...OUT);
  if (ph.paverGrid) add('area.pavers', rectArea(ph.paverGrid), ...OUT);
  const dw = site.driveway;
  if (dw) {
    let len = 0;
    for (let i = 0; i < dw.path.length - 1; i++) len += Math.hypot(dw.path[i + 1][0] - dw.path[i][0], dw.path[i + 1][1] - dw.path[i][1]);
    add('area.gravel', len * dw.width, ...OUT);
  }
  for (const c of site.courtyard || []) add('area.gravel', c.poly ? polyArea(c.poly) : rectArea(c), ...OUT);
  // circular drive: the oval ring plus its links, less what the court / driveway already pave
  const cd = site.circleDrive;
  const driveKey = cd && JSON.stringify([cd, site.courtyard, dw]);
  if (cd && driveCache.has(driveKey)) add('area.concreteDrive', driveCache.get(driveKey), ...OUT);
  else if (cd) {
    const ring = (x, y) => {
      const q = ((x - cd.cx) / cd.rx) ** 2 + ((y - cd.cy) / cd.ry) ** 2;
      const qi = ((x - cd.cx) / (cd.rx - cd.width)) ** 2 + ((y - cd.cy) / (cd.ry - cd.width)) ** 2;
      return q <= 1 && qi > 1;
    };
    const paved = (x, y) => (site.courtyard || []).some((c) => (c.poly ? inPoly(c.poly, x, y) : inside(c, x, y)))
      || (dw && dw.path.slice(1).some(([bx, by], i) => {
        const [ax, ay] = dw.path[i];
        const L = Math.hypot(bx - ax, by - ay);
        const u = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L;
        return u >= 0 && u <= L && Math.abs(((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L) <= dw.width / 2;
      }));
    const pts = [...(cd.links || []).flat(), [cd.cx - cd.rx, cd.cy - cd.ry], [cd.cx + cd.rx, cd.cy + cd.ry]];
    const [x0, x1] = [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0]))];
    const [y0, y1] = [Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
    const step = 0.25;
    let n = 0;
    for (let x = x0 + step / 2; x < x1; x += step) {
      for (let y = y0 + step / 2; y < y1; y += step) {
        if ((ring(x, y) || (cd.links || []).some((l) => inPoly(l, x, y))) && !paved(x, y)) n++;
      }
    }
    driveCache.set(driveKey, n * step * step);   // the site doesn't change while you drag walls
    add('area.concreteDrive', n * step * step, ...OUT);
  }
  for (const f of site.furniture || []) {
    if (f.type === 'shower') { add('count.shower', 1, ...OUT); add('count.fixture', 1, ...OUT); }
  }
  add('count.stubOut', (site.stubOuts || []).length, ...OUT);

  // ── Phase 2: pool, hot tub, pool deck, pool house (all-in) ──
  if (phase >= 2) {
    if (ph.pool) add('count.pool', 1, ...P2);
    if (ph.hotTub) add('count.hotTub', 1, ...P2);
    const phs = ph.poolHouse;
    if (phs) add('area.poolHouse', phs.footprint.reduce((s, f) => s + rectArea(f), 0), ...P2);
    if (site.poolDeck) {
      const holes = [ph.pool, ph.hotTub, ...(phs ? [...phs.footprint, phs.porch] : [])].filter(Boolean);
      add('area.poolDeck', rectArea(site.poolDeck) - holes.reduce((s, h) => s + overlapArea(site.poolDeck, h), 0), ...P2);
    }
  }

  // add the always-present lump sum
  add('one', 1, ...HOUSE);

  // cladding: the net exterior wall is sided on the farmhouse, stone on the manor
  const netWall = items.filter((i) => i.key === 'area.extWall.net').reduce((s, i) => s + i.qty, 0);
  add(manor ? 'area.stone' : 'area.siding', netWall, ...HOUSE);

  const totals = {};
  for (const it of items) totals[it.key] = (totals[it.key] || 0) + it.qty;
  for (const k of Object.keys(QTY)) totals[k] = totals[k] || 0;

  return {
    phase, items, totals, rooms: roomList, warnings,
    notes: [
      'Areas are measured to wall centerlines, the same way as the plans page.',
      'The center cross gable is approximate (its extra slope over the main roof).',
      'Appliances: a 5 ft block counts as two machines (washer + dryer); mechanical-room equipment is left to HVAC / plumbing.',
      'The pool house is one all-in line; its rooms are not in the house quantities.',
      ...(manor ? [
        'Manor: cross gables add only the extra slope over the hip roof behind them; valleys are not priced separately.',
        'Manor: arched windows are measured as rectangles; the turret floor (about 60 sq ft) is not in the floor areas, matching the plans page.',
      ] : []),
    ],
  };
}

export const levelLabel = (key) => LEVEL_NAMES[key] || key;
