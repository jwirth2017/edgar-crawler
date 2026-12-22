// ─────────────────────────────────────────────────────────────────────────────
// HOUSE PLAN CONFIG — the single source of truth for every dimension.
// Edit numbers here; the plan view and the 3D model both rebuild from this file.
//
// UNITS        Feet (decimals: 2.5 = 2'-6").
//
// PLAN AXES    x = distance from the house's LEFT exterior wall, left as seen
//                  from the front (south → north).
//              y = distance from the REAR (west) wall toward the FRONT (east).
//                  The pool is at negative y, the street at large positive y.
//
// ELEVATIONS   Relative to the main-floor finished floor (= 0). Up is positive.
//
// ROOMS        { id, name, x, y, w, d } — x,y is the corner nearest the origin,
//              w is width (x), d is depth (y).
//              Walls are generated automatically around every room.
//              Any part of a floor's `footprint` not covered by a room becomes
//              hallway (id '_hall') automatically. The plan view warns about
//              any hallway narrower than `build.minHall`, and about any room
//              that cannot be reached from the stairs.
//
// OPEN PLAN    openPlan: [['kitchen','dining']] removes the wall between two
//              rooms entirely. Use '_hall' for the hallway.
//
// OPENINGS     { kind, on, at, from, to }
//              on:'y', at:0, from:22, to:34 → a hole in the wall lying on the
//              line y = 0, running from x = 22 to x = 34.
//              on:'x', at:18, ...           → wall on the line x = 18, running
//              from y = from to y = to.
//              kinds: door, entry, glassdoor, window, passthrough, opening
//              (cased, no door), railing (open with guard rail), garage.
//              Optional: sill, head (ft above that floor), swing: -1 to flip.
//
// PARTITIONS   partitions: [{ on, at, from, to }] adds a wall even between
//              open-plan spaces (e.g. a fireplace wall).
//
// FINISHES     Each floor has a `finish` level ('good' | 'better'), defined in
//              `finishLevels` below. Rooms with finished: false use the
//              'unfinished' level; a room can override with
//              finish: { floor, walls, roughIn }.
// ─────────────────────────────────────────────────────────────────────────────

export const meta = {
  name: 'Arrowhead-Inspired Farmhouse · 6,700',
  frontFaces: 'east',
  // finished sq ft targets per floor (≈ 5,500 total)
  targetAreas: { main: 3528, upper: 1275, basement: 1377 },  // + 396 sq ft theater finished in Phase 2 = ~6,580
};

// Structure / defaults -------------------------------------------------------
export const build = {
  exteriorWall: 0.5,
  interiorWall: 0.375,
  doorHeight: 8,
  windowSill: 2.5,
  windowHead: 8,
  eyeHeight: 6 + 2 / 12,  // walkthrough camera, 6'-2"
  minHall: 3.5,           // narrowest allowed hallway / gap
};

// Stairs -------------------------------------------------------------------------
// One U-shaped stair with a mid landing, stacked on all three levels.
// Floor-to-floor heights are whole numbers of risers, so the floor elevations
// below are derived from the riser count.
// Grand curved stair in the two-story foyer: a half-turn sweep, foot at the front
// beside the door, arriving upstairs on the balcony. Angles in degrees, plan axes
// (+x right, +y toward the street): 90 = front, 0 = right, -90 = rear.
export const grandStair = { cx: 27, cy: 29.1, rIn: 2.75, rOut: 6.9, a0: 90, a1: -90 };

export const stair = {
  x: 0, y: 27, w: 14, d: 9,      // box: flights run along x, side by side in y
  basementOnly: true,            // main <-> basement only; main <-> upper is the grand stair
  landingAt: 'x0',             // mid landing against the left exterior wall
  landing: 4.5,                // landing depth (= flight width)
  riser: 7.25 / 12,            // 7-1/4"
  tread: 10 / 12,              // 10"
  risers: { basementToMain: 17, mainToUpper: 19 },
};
const UPPER_FLOOR = (stair.risers.mainToUpper * stair.riser);        // 11.48'
const BASEMENT_FLOOR = -(stair.risers.basementToMain * stair.riser); // -10.27'


// Footprints ------------------------------------------------------------------
const MAIN_BLOCK = { x: 0, y: 0, w: 72, d: 36 };  // two-story block
const WING = { x: 72, y: 0, w: 26, d: 36 };       // one-story primary wing, flush with the rear and the front
// basement under the wing (gym, shelter, storage) stops 10 ft short of the front; crawlspace beyond
const WING_BASE = { x: 72, y: 0, w: 26, d: 26 };
const STAIR_BOX = { id: 'stair', name: 'Stairs', use: 'circ', stair: true,
  x: stair.x, y: stair.y, w: stair.w, d: stair.d };

// Finish levels -----------------------------------------------------------------
// Material names refer to src/app/materials.js.
export const finishLevels = {
  good: {
    label: 'Good',
    floors: { bed: 'carpet', living: 'carpet', circ: 'carpet', work: 'carpet', bath: 'lvpGray', service: 'lvpGray', default: 'carpet' },
    cabinets: 'cabinetWhite', island: 'cabinetWhite', counters: 'laminateWhite',
    fixtures: 'chrome', tub: 'fiberglass',
  },
  better: {
    label: 'Better',
    floors: { default: 'oakLVP', garage: 'concrete' },
    cabinets: 'shakerWhite', island: 'navy', counters: 'quartzWhite',
    fixtures: 'matteBlack', tub: 'acrylic',
  },
  unfinished: {
    label: 'Unfinished',
    floors: { default: 'sealedConcrete' },
    walls: 'bareDrywall', ceiling: 'bareDrywall',
    cabinets: 'cabinetWhite', island: 'cabinetWhite', counters: 'laminateWhite',
    fixtures: 'chrome', tub: 'fiberglass',
  },
};
export const doors = { height: 8, color: 'black' };  // all interior doors

// Floors ----------------------------------------------------------------------
// floor = finished-floor elevation, ceiling = clear ceiling height.
//
// ARROWHEAD-INSPIRED PROGRAM (~6,650 sq ft finished, theater counted)
//   Main ~3,530 · Upper ~1,350 · Basement ~1,770 finished
//   Main block 72 x 36 (two-story), primary wing 26 x 36 (one-story).
const NS = {};
export const floors = {
  // ═══════════════════════════ MAIN FLOOR ═══════════════════════════════════
  main: {
    name: 'Main Floor',
    finish: 'better',
    floor: 0,
    ceiling: 10,
    footprint: [MAIN_BLOCK, WING],
    rooms: [
      // — left column: office at the back, mudroom + pantry + coats mid-house, basement stair off the foyer —
      { id: 'office',  name: 'Shared Office', use: 'work', x: 0, y: 0, w: 14, d: 12.5, note: 'French doors · terrace view' },
      { id: 'mudroom', name: 'Mudroom', use: 'service', x: 0, y: 16.5, w: 8, d: 10.5, finish: { floor: 'slateTile' } },
      { id: 'pantry',  name: 'Walk-in Pantry', use: 'service', x: 8, y: 16.5, w: 6, d: 5.5 },
      { id: 'coat',    name: 'Coat', use: 'service', x: 8, y: 22, w: 6, d: 5 },
      { ...STAIR_BOX, name: 'Stairs down' },
      // — rear row (sunset side): kitchen, dining + nook, two-story family room —
      { id: 'kitchen', name: 'Kitchen', use: 'living', x: 14, y: 0, w: 21, d: 18, labelDy: -3 },
      { id: 'dining',  name: 'Dining + Nook', use: 'living', x: 35, y: 0, w: 15, d: 18, note: 'banquette · opens into the turret' },
      { id: 'family',  name: 'Family Room', use: 'living', x: 50, y: 0, w: 22, d: 22, vaulted: true,
        note: 'two-story · fireplace' },
      // — front row: foyer, formal living, den, powder, coat —
      { id: 'foyer',   name: 'Grand Foyer', use: 'circ', x: 14, y: 22, w: 20, d: 14, note: 'two-story · curved stair' },
      { id: 'living',  name: 'Living Room', use: 'living', x: 34, y: 22, w: 14, d: 14, note: 'TV-free' },
      { id: 'den',     name: "Cameron's Den", use: 'living', x: 48, y: 22, w: 12, d: 14 },
      { id: 'powder',  name: 'Powder', use: 'bath', x: 60, y: 22, w: 5.5, d: 6 },
      // — primary wing —
      { id: 'primaryBed',    name: 'Primary Bedroom', use: 'bed', x: 72, y: 0, w: 16, d: 18 },
      { id: 'primaryBath',   name: 'Primary Bath', use: 'bath', x: 88, y: 0, w: 10, d: 18,
        note: 'no tub · big walk-in shower' },
      { id: 'primaryCloset', name: 'Primary Closet', use: 'service', x: 84, y: 18, w: 14, d: 18 },
      { id: 'laundry',       name: 'Laundry', use: 'service', x: 72, y: 27, w: 12, d: 9 },
      { id: 'primaryHall',   name: 'Suite Hall', use: 'circ', x: 72, y: 18, w: 12, d: 9, noLabel: true },
    ],
    openPlan: [
      ['kitchen', 'dining'], ['dining', 'family'], ['kitchen', '_hall'], ['dining', '_hall'],
      ['family', '_hall'], ['foyer', '_hall'], ['stair', 'foyer'],
    ],
    openings: [
      // rear wall (y = 0)
      { kind: 'window',      on: 'y', at: 0, from: 1.5, to: 6, sill: 2.5 },         // office desk 1, terrace view
      { kind: 'window',      on: 'y', at: 0, from: 8,   to: 12.5, sill: 2.5 },      // office desk 2
      { kind: 'passthrough', on: 'y', at: 0, from: 19, to: 29, sill: 3.5, head: 8 },// kitchen → deck bar
      { kind: 'opening',     on: 'y', at: 0, from: 37, to: 48, head: 10 },          // dining → glass turret
      { kind: 'glassdoor',   on: 'y', at: 0, from: 53, to: 69, head: 9 },           // family room → deck
      { kind: 'glassdoor',   on: 'y', at: 0, from: 74, to: 80 },                    // primary → deck sitting area
      { kind: 'window',      on: 'y', at: 0, from: 82, to: 86, sill: 1.5 },         // primary
      { kind: 'window',      on: 'y', at: 0, from: 91, to: 96, sill: 6 },           // primary shower, high
      // front wall (y = 36)
      { kind: 'entry',  on: 'y', at: 36, from: 17, to: 23 },
      { kind: 'window', on: 'y', at: 36, from: 36, to: 40.5 },                      // living
      { kind: 'window', on: 'y', at: 36, from: 42.5, to: 46.5 },                    // living
      { kind: 'window', on: 'y', at: 36, from: 50.5, to: 57.5 },                    // den
      { kind: 'window', on: 'y', at: 36, from: 61, to: 68 },                        // gallery to the wing
      { kind: 'window', on: 'y', at: 36, from: 75, to: 79, sill: 4 },               // laundry
      { kind: 'window', on: 'y', at: 36, from: 88, to: 94, sill: 6 },               // closet, high
      // sides
      { kind: 'door',   on: 'x', at: 0,  from: 19, to: 22 },                        // mudroom → garage
      { kind: 'window', on: 'x', at: 98, from: 4, to: 9, sill: 6 },                 // primary shower, high
      // interior — left
      { kind: 'glassdoor', on: 'y', at: 12.5, from: 8.5, to: 13 },                  // office French doors → back hall
      { kind: 'door',    on: 'y', at: 16.5, from: 2,   to: 5, swing: -1 },          // mudroom → back hall
      { kind: 'door',    on: 'y', at: 16.5, from: 9.5, to: 12.5, swing: -1 },       // pantry → back hall
      { kind: 'door',    on: 'x', at: 14, from: 23, to: 26, swing: -1 },            // coat closet, off the foyer
      { kind: 'opening', on: 'y', at: 22, from: 37, to: 45 },                       // gallery → living, wide cased opening
      { kind: 'door',    on: 'y', at: 22, from: 51, to: 54, swing: -1 },            // den, off the family room
      { kind: 'door',    on: 'y', at: 28, from: 61, to: 63.5 },                     // powder
      // primary wing
      { kind: 'door', on: 'x', at: 72, from: 22.5, to: 25.5 },                      // house → primary hall
      { kind: 'door', on: 'y', at: 18, from: 73,   to: 76, swing: -1 },             // hall → bedroom
      { kind: 'door', on: 'y', at: 27, from: 73,   to: 76 },                        // hall → laundry
      { kind: 'door', on: 'x', at: 84, from: 20.5, to: 23.5 },                      // hall → closet
      { kind: 'door', on: 'x', at: 88, from: 14.5, to: 17.5 },                      // bedroom → bath
      { kind: 'door', on: 'y', at: 18, from: 90,   to: 93 },                        // bath ↔ closet
    ],
    furniture: [
      // kitchen — fridge | sink under the pass-through | ovens; 13 ft island with a bar ledge
      { type: 'tall',    x: 14.3, y: 0.3, w: 3,    d: 2.6, h: 7.5, label: 'Fridge' },
      { type: 'counter', x: 17.3, y: 0.3, w: 11.9, d: 2,   h: 3, sink: true },
      { type: 'oven',    x: 29.2, y: 0.3, w: 2.6,  d: 2.2, h: 7.5, label: 'Double ovens' },
      { type: 'counter', x: 31.8, y: 0.3, w: 3,    d: 2,   h: 3, uppers: true },
      { type: 'island',  x: 17.5, y: 6.5, w: 13,   d: 5.6, h: 3, cooktop: { w: 3, d: 1.75 }, downdraft: true,
        ledge: { side: '+y', d: 1.5, h: 3.5, stools: 4 }, label: 'Island · bar ledge' },
      // walk-in pantry: shelves + coffee bar
      { type: 'tall',    x: 8.3, y: 16.8, w: 1.3, d: 5,   h: 7.5, label: 'Shelves' },
      { type: 'counter', x: 9.8, y: 19.9, w: 3.9, d: 1.8, h: 3, sink: true, uppers: true, label: 'Coffee bar' },
      // mudroom — lockers on the pantry wall, dog wash by the garage door
      { type: 'tall', x: 6,   y: 18.5, w: 1.7, d: 8,   h: 7, label: 'Lockers + bench' },
      { type: 'tub',  x: 0.3, y: 23.9, w: 3.6, d: 2.8, h: 2, label: 'Dog wash' },
      // coat closet
      { type: 'tall', x: 8.3, y: 22.3, w: 1.7, d: 4.4, h: 7, label: 'Coats' },
      // turret: round breakfast table in the glass
      { type: 'table', x: 40.5, y: -4.6, w: 4, d: 4, h: 2.5, chairs: 4, label: 'Turret table' },
      // dining + nook — table by the glass, banquette on the family-room side
      { type: 'table', x: 37.5, y: 5.5, w: 7.5, d: 3.5, h: 2.5, chairs: 6, label: 'Table' },
      { type: 'sofa',  x: 47.5, y: 3.5, w: 2.2, d: 7.5, h: 2.8, faces: '-x', label: 'Banquette' },
      { type: 'table', x: 45.4, y: 4.5, w: 1.8, d: 5.5, h: 2.5 },
      // family room — stone fireplace on the wing wall, L sectional facing it
      { type: 'fireplace', x: 70.3, y: 7, w: 1.7, d: 7, h: 20, label: 'Stone fireplace' },
      { type: 'sofa',  x: 57,   y: 4,   w: 3.5, d: 11,  h: 2.8, faces: '+x', label: 'Sectional' },
      { type: 'sofa',  x: 57,   y: 15,  w: 9,   d: 3.5, h: 2.8, faces: '-y' },
      { type: 'table', x: 62,   y: 8.5, w: 3,   d: 4,   h: 1.4 },
      { type: 'chair', x: 65,   y: 2,   w: 3,   d: 3,   h: 2.7, faces: '+y' },
      // grand foyer: round center table
      { type: 'table', x: 18.5, y: 28,  w: 3.5, d: 3.5, h: 2.6, label: 'Center table' },
      // living room (TV-free): two sofas facing, chair by the window
      { type: 'sofa',  x: 37,   y: 23.5, w: 8,  d: 3.3, h: 2.8, faces: '+y' },
      { type: 'sofa',  x: 37,   y: 31,   w: 8,  d: 3.3, h: 2.8, faces: '-y' },
      { type: 'table', x: 39.5, y: 27.5, w: 3,  d: 2.3, h: 1.4 },
      { type: 'chair', x: 44.5, y: 27.5, w: 3,  d: 3,   h: 2.7, faces: '-x' },
      // den
      { type: 'tv',    x: 58.2, y: 27,   w: 1.5, d: 6,  h: 2 },
      { type: 'sofa',  x: 49,   y: 25.5, w: 3.5, d: 8,  h: 2.8, faces: '+x' },
      { type: 'table', x: 53.5, y: 27.5, w: 2.5, d: 4,  h: 1.3 },
      // office — a desk under each rear window, looking out to the terrace
      { type: 'desk',  x: 1,   y: 0.3, w: 5.5, d: 2.5, h: 2.5 },
      { type: 'chair', x: 2.8, y: 3.1, w: 2,   d: 2,   h: 3 },
      { type: 'desk',  x: 7.7, y: 0.3, w: 5.5, d: 2.5, h: 2.5 },
      { type: 'chair', x: 9.5, y: 3.1, w: 2,   d: 2,   h: 3 },
      { type: 'tall',  x: 0.3, y: 5,   w: 1.5, d: 6,   h: 7 },
      // powder
      { type: 'counter', x: 60.3, y: 22.3, w: 3,   d: 1.8, h: 3, sink: true },
      { type: 'toilet',  x: 63.5, y: 22.3, w: 1.7, d: 2.3, h: 1.4 },
      // primary bedroom — king on the bath wall, dresser, chairs by the deck door
      { type: 'bed',     x: 80.5, y: 5,   w: 7.2, d: 6.5, h: 2.2, label: 'King' },
      { type: 'table',   x: 85.9, y: 2.7, w: 1.8, d: 2,   h: 2 },
      { type: 'table',   x: 85.9, y: 11.8,w: 1.8, d: 2,   h: 2 },
      { type: 'dresser', x: 72.3, y: 8,   w: 1.8, d: 6,   h: 3 },
      { type: 'chair',   x: 75,   y: 3,   w: 3,   d: 3,   h: 2.7, faces: '+x' },
      // primary bath — big walk-in shower, double vanity, toilet
      { type: 'shower',  x: 88.3, y: 0.3, w: 6.5, d: 5.5, h: 7.5, label: 'Walk-in shower' },
      { type: 'counter', x: 95.7, y: 6.5, w: 2,   d: 8,   h: 3, sink: 2 },
      { type: 'toilet',  x: 88.4, y: 8,   w: 2.3, d: 1.7, h: 1.4 },
      // closet
      { type: 'hanging', x: 84.3, y: 24.5, w: 2,   d: 11,  h: 9, rods: [46 / 12, 92 / 12], label: 'Double hang' },
      { type: 'hanging', x: 95.7, y: 20.5, w: 2,   d: 15,  h: 9, rods: [46 / 12, 92 / 12] },
      { type: 'hanging', x: 86.5, y: 33.7, w: 9,   d: 2,   h: 5.8, rods: [64 / 12], label: 'Long hang' },
      { type: 'tall',    x: 89.5, y: 24,   w: 3,   d: 5,   h: 3, label: 'Island' },
      // laundry
      { type: 'appliance', x: 78.5, y: 33.3, w: 5,   d: 2.4, h: 3.3 },
      { type: 'counter',   x: 72.4, y: 33.9, w: 5.8, d: 1.8, h: 3, sink: true },
      { type: 'tall',      x: 82.3, y: 27.5, w: 1.4, d: 4,   h: 7 },
    ],
  },

  // ═══════════════════════════ UPPER FLOOR ══════════════════════════════════
  upper: {
    name: 'Upper Floor',
    finish: 'good',
    floor: UPPER_FLOOR,
    ceiling: 9,
    footprint: [MAIN_BLOCK],
    rooms: [
      { id: 'bonus',  name: "Kids' Hangout", use: 'living', x: 0, y: 0, w: 14, d: 13.5 },
      { id: 'bath2',  name: 'Hall Bath', use: 'bath', x: 0, y: 13.5, w: 8, d: 8.5 },
      { id: 'bed2',   name: 'Bedroom 2', use: 'bed', x: 0, y: 22, w: 14, d: 14, note: 'incl. closet' },
      { id: 'bed1',   name: 'Bedroom 1', use: 'bed', x: 18, y: 0,  w: 13, d: 13, note: 'incl. closet' },
      { id: 'bath1',  name: 'Bath 1',    use: 'bath', x: 18, y: 13, w: 8,  d: 5 },
      { id: 'laundry2', name: 'Laundry', use: 'service', x: 26, y: 13, w: 5, d: 5 },
      { id: 'bed3',   name: 'Bedroom 3', use: 'bed', x: 34, y: 22, w: 13, d: 14 },
      { id: 'bath3',  name: 'Bath 3',    use: 'bath', x: 47, y: 22, w: 6, d: 8.5 },
      { id: 'closet3', name: 'Closet',   use: 'service', x: 47, y: 30.5, w: 6, d: 5.5 },
      { id: 'attic',  name: 'Attic Storage', use: 'service', x: 53, y: 22, w: 19, d: 14, finished: false },
      // open to below: the grand foyer and its curved stair
      { id: 'foyerVoid', name: 'Open to Foyer', use: 'void', x: 14, y: 26.25, w: 13, d: 9.75, void: true },
      { id: 'stair',     name: 'Grand Stair',   use: 'void', x: 27, y: 22, w: 7, d: 14, void: true, noLabel: true },
      // open to below: kitchen/dining and the two-story family room
      { id: 'diningVoid', name: 'Open to Dining', use: 'void', x: 31, y: 0, w: 19, d: 18, void: true },
      { id: 'familyVoid', name: 'Open to Family Room', use: 'void', x: 50, y: 0, w: 22, d: 22, void: true },
    ],
    reachFrom: ['_hall'],   // the grand stair lands on the balcony hall
    openings: [
      { kind: 'railing', on: 'y', at: 18, from: 31, to: 50 },
      { kind: 'railing', on: 'y', at: 26.25, from: 14, to: 27 },   // balcony over the foyer
      { kind: 'railing', on: 'y', at: 22, from: 27, to: 34 },      // bridge over the stair
      { kind: 'opening', on: 'x', at: 27, from: 22, to: 26.25 },   // stair arrives on the balcony
      { kind: 'railing', on: 'x', at: 50, from: 18, to: 22 },
      { kind: 'railing', on: 'x', at: 31, from: 0,  to: 13 },
      // doors
      { kind: 'door', on: 'x', at: 14, from: 9.5, to: 12.5, swing: -1 },   // hangout
      { kind: 'door', on: 'x', at: 18, from: 9,   to: 12 },                // bedroom 1
      { kind: 'door', on: 'y', at: 13, from: 19,  to: 21.5 },              // bedroom 1 → bath 1
      { kind: 'door', on: 'y', at: 18, from: 27,  to: 30, swing: -1 },     // laundry closet
      { kind: 'door', on: 'x', at: 8,  from: 15,  to: 17.5 },              // hall bath
      { kind: 'door', on: 'y', at: 22, from: 9.5, to: 12.5 },              // bedroom 2
      { kind: 'door', on: 'y', at: 22, from: 35,  to: 38 },                // bedroom 3
      { kind: 'door', on: 'x', at: 47, from: 24,  to: 26.5, swing: -1 },   // bed 3 → bath 3
      { kind: 'door', on: 'x', at: 47, from: 32,  to: 34.5, swing: -1 },   // bed 3 → closet
      { kind: 'door', on: 'x', at: 53, from: 31.5, to: 34 },               // closet → attic storage
      // windows — rear (sunset)
      { kind: 'window', on: 'y', at: 0, from: 3,  to: 10 },                 // hangout
      { kind: 'window', on: 'y', at: 0, from: 21, to: 28 },                 // bedroom 1
      { kind: 'window', on: 'y', at: 0, from: 32.5, to: 35.5, sill: 1.5 },  // over the dining
      { kind: 'opening', on: 'y', at: 0, from: 37, to: 48 },               // turret rises two stories, open to the dining void
      { kind: 'window', on: 'y', at: 0, from: 53, to: 69, sill: 1.5 },      // family room clerestory
      // windows — front
      { kind: 'window', on: 'y', at: 36, from: 9.5, to: 13.5 },             // bedroom 2
      { kind: 'window', on: 'y', at: 36, from: 17, to: 23, sill: 0.5 },     // tall glass over the entry, into the foyer
      { kind: 'window', on: 'y', at: 36, from: 37, to: 44 },                // bedroom 3
      { kind: 'window', on: 'y', at: 36, from: 48.5, to: 51.5, sill: 5 },   // bath 3
      // sides
      { kind: 'window', on: 'x', at: 0,  from: 4,  to: 9 },                 // hangout
      { kind: 'window', on: 'x', at: 0,  from: 27, to: 31, sill: 3 },       // bedroom 2
      { kind: 'window', on: 'x', at: 72, from: 3,  to: 8, sill: 3 },        // family room, clears the wing roof
    ],
    furniture: [
      // hangout
      { type: 'tv',    x: 0.3, y: 3,   w: 1.5, d: 6,   h: 2, label: 'TV + games' },
      { type: 'sofa',  x: 8,   y: 2,   w: 3.2, d: 7.5, h: 2.8, faces: '-x', label: 'Sectional' },
      { type: 'sofa',  x: 3,   y: 9.5, w: 8,   d: 3.2, h: 2.8, faces: '-y' },
      // bedroom 1 + bath 1
      { type: 'bed',  x: 22,   y: 4,    w: 5,   d: 6.7, h: 2.2, label: 'Queen' },
      { type: 'tall', x: 28.8, y: 8,    w: 2,   d: 4.7, h: 7 },
      { type: 'tub',     x: 23.2, y: 13.2, w: 2.6, d: 4.6, h: 1.8 },
      { type: 'counter', x: 18.3, y: 16,   w: 3.2, d: 1.8, h: 3, sink: true },
      { type: 'toilet',  x: 21.5, y: 15.5, w: 1.7, d: 2.3, h: 1.4 },
      { type: 'appliance', x: 26.2, y: 13.2, w: 4.6, d: 2.4, h: 3.3 },
      // hall bath
      { type: 'counter', x: 0.3, y: 13.8, w: 1.9, d: 4,   h: 3, sink: true },
      { type: 'toilet',  x: 0.4, y: 18.5, w: 2.3, d: 1.7, h: 1.4 },
      { type: 'tub',     x: 3,   y: 19.2, w: 4.8, d: 2.6, h: 1.8 },
      // bedroom 2
      { type: 'bed',  x: 4.5,  y: 28.8, w: 5,   d: 6.7, h: 2.2, label: 'Queen' },
      { type: 'tall', x: 0.3,  y: 22.3, w: 5,   d: 2,   h: 7, label: 'Closet' },
      // bedroom 3 + bath 3
      { type: 'bed',  x: 38,   y: 28.8, w: 5,   d: 6.7, h: 2.2, label: 'Queen' },
      { type: 'dresser', x: 44.8, y: 23,  w: 1.8, d: 4.5, h: 3 },
      { type: 'counter', x: 47.3, y: 22.3, w: 5.4, d: 1.9, h: 3, sink: true },
      { type: 'toilet',  x: 50.8, y: 25,   w: 1.7, d: 2.3, h: 1.4 },
      { type: 'shower',  x: 47.3, y: 27,   w: 3.3, d: 3.2, h: 7.5 },
      { type: 'hanging', x: 47.3, y: 34,   w: 5.4, d: 1.7, h: 7, rods: [64 / 12] },
    ],
  },

  // ═════════════════════════ WALKOUT BASEMENT ═══════════════════════════════
  basement: {
    name: 'Walkout Basement',
    finish: 'better',
    floor: BASEMENT_FLOOR,
    ceiling: 9,
    footprint: [MAIN_BLOCK, WING_BASE],
    rooms: [
      { id: 'guest',     name: 'Guest Suite', use: 'bed', x: 0, y: 0, w: 14, d: 13.5, note: 'patio door' },
      { id: 'guestBath', name: 'Guest / Pool Bath', use: 'bath', x: 14, y: 0, w: 8, d: 9 },
      { ...STAIR_BOX, finished: false },
      { id: 'mechanical', name: 'Mechanical', use: 'service', x: 0, y: 13.5, w: 14, d: 13.5, finished: false,
        finish: { walls: 'paintedBlock' } },
      { id: 'bar',     name: 'Bar', use: 'rec', x: 14, y: 18, w: 8, d: 18 },
      { id: 'lounge',  name: 'Sports Lounge', use: 'rec', x: 22, y: 0, w: 26, d: 18 },
      { id: 'sim',     name: 'Golf Sim Bay', use: 'rec', x: 48, y: 0, w: 24, d: 18,
        floorOffset: -2, ceiling: 11, note: "11' ceiling, slab dropped 2'", finish: { floor: 'turf' } },
      { id: 'theater', name: 'Theater', use: 'rec', x: 22, y: 18, w: 22, d: 18, finished: false,
        note: 'roughed in · finished in Phase 2', finish: { roughIn: true },
        phase2: { finished: true, note: 'Phase 2', finish: { floor: 'theaterCarpet', walls: 'acoustic', ceiling: 'acousticCeiling' } } },
      { id: 'storage', name: 'Storage', use: 'service', x: 44, y: 18, w: 28, d: 18, finished: false,
        finish: { walls: 'paintedBlock' } },
      // under the primary wing
      { id: 'gym',         name: 'Gym', use: 'rec', x: 72, y: 0, w: 26, d: 16, finished: false,
        note: 'unfinished · stall mats', finish: { floor: 'stallMats', walls: 'paintedBlock' } },
      { id: 'wingStorage', name: 'Storage', use: 'service', x: 72, y: 16, w: 12, d: 10, finished: false,
        finish: { walls: 'paintedBlock' } },
      { id: 'safe',        name: 'Storm Shelter', use: 'service', x: 84, y: 16, w: 14, d: 10, finished: false,
        note: 'concrete walls + lid', finish: { walls: 'paintedBlock' } },
    ],
    openPlan: [['lounge', '_hall'], ['stair', 'bar'], ['bar', '_hall']],
    openings: [
      // walkout wall (y = 0)
      { kind: 'glassdoor', on: 'y', at: 0, from: 3,    to: 10 },          // guest suite
      { kind: 'door',      on: 'y', at: 0, from: 16.5, to: 19.5 },        // pool door → pool bath
      { kind: 'glassdoor', on: 'y', at: 0, from: 25,   to: 44 },          // lounge
      { kind: 'glassdoor', on: 'y', at: 0, from: 80,   to: 88 },          // gym
      // interior
      { kind: 'door',    on: 'x', at: 14, from: 9.5,  to: 12.5, swing: -1 }, // hall → guest suite
      { kind: 'door',    on: 'x', at: 14, from: 1,    to: 3.5 },           // guest suite → bath
      { kind: 'door',    on: 'y', at: 9,  from: 15,   to: 17.5 },          // hall → bath
      { kind: 'door',    on: 'x', at: 14, from: 21,   to: 24 },            // bar → mechanical
      { kind: 'door',    on: 'x', at: 22, from: 19.5, to: 22.5, swing: -1 }, // bar → theater
      { kind: 'opening', on: 'x', at: 48, from: 9,    to: 12.5 },          // lounge → sim (steps down)
      { kind: 'door',    on: 'y', at: 18, from: 66,   to: 69 },            // sim → storage
      { kind: 'door',    on: 'x', at: 72, from: 20,   to: 23 },            // storage → wing storage
      { kind: 'door',    on: 'y', at: 16, from: 75,   to: 78 },            // wing storage → gym
      { kind: 'door',    on: 'x', at: 84, from: 19,   to: 22 },            // wing storage → shelter (steel)
    ],
    furniture: [
      // guest suite + bath
      { type: 'bed',     x: 0.3,  y: 4,    w: 6.7, d: 5,   h: 2.2, label: 'Queen' },
      { type: 'dresser', x: 7.5,  y: 11.5, w: 4.5, d: 1.7, h: 3 },
      { type: 'tall',    x: 12.2, y: 4,    w: 1.6, d: 5,   h: 7, label: 'Closet' },
      { type: 'shower',  x: 18.3, y: 5.2,  w: 3.4, d: 3.5, h: 7.5 },
      { type: 'counter', x: 14.3, y: 4,    w: 1.8, d: 3.5, h: 3, sink: true },
      { type: 'toilet',  x: 20,   y: 2.5,  w: 1.7, d: 2.3, h: 1.4 },
      // bar
      { type: 'counter', x: 20,   y: 24,   w: 1.8, d: 9,   h: 3, label: 'Wet bar', sink: true, uppers: true },
      { type: 'island',  x: 17.2, y: 25,   w: 1.6, d: 7,   h: 3.5, label: 'Bar top' },
      // sports lounge
      { type: 'tv',       x: 30,   y: 16.2, w: 8,   d: 1.5, h: 2, screenH: 4.2, label: '98" TV' },
      { type: 'sofa',     x: 27,   y: 4,    w: 11,  d: 3.5, h: 2.8, faces: '+y', label: 'Sectional' },
      { type: 'sofa',     x: 25.8, y: 4,    w: 3.5, d: 8.5, h: 2.8, faces: '+x' },
      { type: 'recliner', x: 39,   y: 9,    w: 3.3, d: 3.6, h: 3.4, faces: '+y' },
      { type: 'table',    x: 31,   y: 9,    w: 5,   d: 2.5, h: 1.4 },
      { type: 'table',    x: 42.5, y: 2,    w: 4,   d: 4,   h: 2.5, chairs: 4, label: 'Games' },
      // golf sim — hitting toward the wing wall
      { type: 'screen', x: 71.4, y: 2.5, w: 0.3, d: 13, h: 9.5, elev: 0.5, label: 'Impact screen' },
      { type: 'mat',    x: 60,   y: 6.5, w: 5,   d: 5,  h: 0.15, label: 'Hitting mat' },
      { type: 'steps',  x: 48.3, y: 9,   w: 4,   d: 3.5, h: 2 },
      { type: 'sofa',   x: 50,   y: 1.5, w: 3,   d: 6,  h: 2.6, faces: '+x' },
      // theater (Phase 2)
      { type: 'screen',   x: 27,   y: 35.4, w: 12, d: 0.3, h: 7, elev: 1.5, label: 'Screen', phase: 2 },
      { type: 'recliner', x: 27,   y: 27,   w: 12, d: 3.3, h: 3.3, seats: 4, faces: '+y', phase: 2 },
      { type: 'platform', x: 24,   y: 18.3, w: 18, d: 6,   h: 1, phase: 2 },
      { type: 'recliner', x: 27,   y: 20,   w: 12, d: 3.3, h: 3.3, seats: 4, faces: '+y', elev: 1, phase: 2 },
      // gym
      { type: 'mat',       x: 73,  y: 2,    w: 8, d: 8,   h: 0.15, label: 'Lifting platform' },
      { type: 'equipment', x: 74.5,y: 2.3,  w: 5, d: 4,   h: 7.5, label: 'Rack' },
      { type: 'bench',     x: 76.1,y: 6.8,  w: 1.8, d: 4.5, h: 1.5 },
      { type: 'equipment', x: 91,  y: 3,    w: 3, d: 7,   h: 4.5, label: 'Treadmill' },
      { type: 'equipment', x: 95,  y: 3,    w: 2.5, d: 4.5, h: 4, label: 'Bike' },
      { type: 'equipment', x: 80,  y: 12.8, w: 8, d: 2,   h: 1.5, label: 'Rower' },
      { type: 'equipment', x: 89,  y: 12,   w: 6, d: 3.5, h: 3,   label: 'Dumbbells' },
      // mechanical
      { type: 'appliance', x: 0.5, y: 14,   w: 3,   d: 3,   h: 6 },
      { type: 'appliance', x: 4.5, y: 14,   w: 3,   d: 3,   h: 6 },
      { type: 'appliance', x: 8.5, y: 14,   w: 2.2, d: 2.2, h: 5.5 },
      { type: 'appliance', x: 0.5, y: 24,   w: 2.5, d: 2.5, h: 5.5 },
      { type: 'appliance', x: 5,   y: 25.2, w: 5.5, d: 1.5, h: 6 },
      { type: 'bench',     x: 86,  y: 24,   w: 11,  d: 1.7, h: 1.5 },
    ],
  },
};


// Exterior structures ----------------------------------------------------------
export const exterior = {
  // French-country entry: a stone stoop under a projecting stone portico (see roofs)
  porch: {
    x: 15, y: 36, w: 10, d: 5, floor: -0.5,
    postSpacing: 10, postSize: 0.8, steps: { x: 16, w: 8 },
    roofLow: 10, roofHigh: 11.5, noPosts: true, noRoof: true,
  },

  deck: {
    x: 0, y: -14, w: 98, d: 14, floor: -0.15,      // runs across the primary wing too
    pierSpacing: 8, pierSize: 2.5, stone: true,  // raised stone terrace on stone piers
    railing: 'cable', railHeight: 3.5,
    gate: { y0: -4.5, y1: -1 },             // gate on the garage-side rail → steps down to the walk behind the garage
    // L-shaped stair down to the pool deck at the wing end: down toward the pool
    // (west), a 4 x 4 landing, then back south to the patio
    stairs: { x: 48, w: 4, firstRun: 8, riser: 7.25 / 12, tread: 10 / 12 },
    // covered section over the outdoor dining area: hip roof on cedar posts
    cover: null,                            // open terrace, no roof
    // outdoor kitchen on the open garage-side end, next to the pass-through:
    // L-shaped stone counter (9.5 ft main run + 5 ft return), built-in gas grill,
    // undercounter fridge, raised bar ledge on the yard side with 3 stools,
    // heat-resistant porcelain pad under the cooking area.
    kitchen: { x: 3, y: -7.5, len: 9.5, depth: 2.5, returnLen: 5, returnDepth: 2.5,
      grillAt: 4.5, grillW: 3, ledgeDepth: 1.3, ledgeH: 3.5, stools: 3, minWalk: 3 },
    barCounter: { x: 19, y: -1.8, w: 10, d: 1.5, h: 3.5 }, // outside the pass-through
  },
  // (no breezeway: the garage attaches straight to the house at the mudroom)
  breezeway: null,
  // 3-car garage attached to the house's south wall. Doors face the side yard (south), so cars
  // pull straight in toward the house, nose or tail to the mudroom wall; nothing faces the street.
  garage: {
    name: '3-Car Garage',
    noSqueeze: true,                        // drawn at the final size
    finish: 'better',
    floor: -1,
    ceiling: 10,
    wallTop: 11,                            // eave 10 ft above the main floor
    place: { anchor: [0, 18], at: [0, 18], angle: 0 },
    footprint: [{ x: -24, y: 0, w: 24, d: 36 }],
    rooms: [{ id: 'garage', name: '3-Car Garage', use: 'garage', x: -24, y: 0, w: 24, d: 36, finished: false,
      note: 'attic storage above · pull-down stairs' }],
    openings: [
      { kind: 'garage', on: 'x', at: -24, from: 1.5,  to: 10.5 },   // doors face the side yard
      { kind: 'garage', on: 'x', at: -24, from: 13.5, to: 22.5 },
      { kind: 'garage', on: 'x', at: -24, from: 25.5, to: 34.5 },
      { kind: 'door',   on: 'x', at: 0,   from: 19, to: 22 },   // into the mudroom (fire-rated, self-closing)
      { kind: 'window', on: 'y', at: 0,   from: -17, to: -13 },
      { kind: 'window', on: 'y', at: 36,  from: -19, to: -15 },
      { kind: 'window', on: 'y', at: 36,  from: -11, to: -7 },
    ],
    furniture: [
      { type: 'tall', x: -2.8, y: 24,  w: 2.5, d: 11.7, h: 7, label: 'Storage + workbench' },  // along the house wall
      { type: 'tall', x: -2.8, y: 0.3, w: 2.5, d: 17,   h: 7, label: 'Storage' },
      { type: 'car', x: -21.5, y: 3,    w: 16, d: 6, h: 5 },        // three cars, nose to the house wall
      { type: 'car', x: -21.5, y: 15,   w: 16, d: 6, h: 5 },
      { type: 'car', x: -21.5, y: 27,   w: 16, d: 6, h: 5 },
    ],
    roof: { id: 'garage', type: 'hip', x: -24, y: 0, w: 24, d: 36, eave: 10, pitch: 10, overhang: 1.5 },   // gable end over the doors
  },
  // French-country manor: steep slate hip roofs with stone and stucco cross gables
  style: 'manor',
  roofs: [
    { id: 'main', type: 'hip', x: 0,  y: 0, w: 72, d: 36, eave: 20.5, pitch: 12, overhang: 1.5 },
    { id: 'wing', type: 'hip', x: 72, y: 0, w: 26, d: 36, eave: 11,   pitch: 10, overhang: 1.5 },
    // front (street) gables: chimney gable left, tall arched entry gable center, window gable right
    { id: 'gLeft',   type: 'xgable', wallY: 36, dir: 1, x0: 0.5, x1: 11.5, eave: 20.5, pitch: 12, back: 7,  face: 'stone' },
    { id: 'gEntry',  type: 'xgable', wallY: 36, dir: 1, x0: 12,  x1: 28,   eave: 20.5, pitch: 14, back: 15, face: 'stone',
      window: { arch: true, w: 5, z0: 21.5, z1: 26.17 } },      // 5'0" x 4'8", about a foot of stone all round
    { id: 'gRight',  type: 'xgable', wallY: 36, dir: 1, x0: 42,  x1: 58,   eave: 20.5, pitch: 14, back: 15, face: 'stone',
      window: { arch: true, w: 5, z0: 21.5, z1: 26.17 } },      // matches the entry gable
    { id: 'gWing',   type: 'xgable', wallY: 36, dir: 1, x0: 80,  x1: 94,   eave: 11,   pitch: 12, back: 10, face: 'stone' },
    // rear (lake / sunset) gable over the two-story family room, arched glass
    { id: 'gFamily', type: 'xgable', wallY: 0, dir: -1, x0: 48, x1: 68, eave: 20.5, pitch: 14, back: 14, face: 'stone',
      window: { arch: true, w: 11, z0: 21, z1: 28.5 } },
  ],
  // two-story glass turret off the dining room, on the terrace
  turret: { cx: 42.5, cy: 0, r: 6.5, z0: -0.15, z1: 19.5, roofH: 11, interior: true },
  // Juliet balcony under the arched entry gable, and a stone surround around the front door
  balconies: [{ x0: 16, x1: 24, y: 36, d: 2.2 }],
  surrounds: [
    { x0: 15.6, x1: 16.9, y0: 36, y1: 36.9, z0: -0.5, z1: 9.6 },
    { x0: 23.1, x1: 24.4, y0: 36, y1: 36.9, z0: -0.5, z1: 9.6 },
    { x0: 15.6, x1: 24.4, y0: 36, y1: 36.9, z0: 8.4,  z1: 9.6 },
  ],
  // stone chimneys: the big one on the front, one on the ridge (the family-room flue builds itself)
  chimneys: [
    { x: 3.7, y: 36.1, w: 4.6, d: 2.8, z0: -1.5, top: 42, pots: 0 },
    { x: 26,  y: 16.5, w: 3.6, d: 3,   z0: 30,   top: 41.5, pots: 0 },
  ],

  wainscotHeight: 11.5,  // stone everywhere (the upper 'siding' is stone too); a belt course at the upper floor
  // landing inside the garage at the mudroom door, one step up from the garage floor
  stoop: { x: -4, y: 18, w: 4, d: 5, top: -0.05 },
};

/** The garage's local plan → site plan (rotated and moved into place), and back. */
export function garageFrame() {
  const { anchor: [lx, ly], at: [tx, ty], angle } = exterior.garage.place;
  const t = (angle * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return {
    angle,
    toWorld: ([x, y]) => [tx + (x - lx) * c - (y - ly) * s, ty + (x - lx) * s + (y - ly) * c],
    toLocal: (x, y) => [lx + (x - tx) * c + (y - ty) * s, ly - (x - tx) * s + (y - ty) * c],
    svg: `translate(${tx} ${ty}) rotate(${angle}) translate(${-lx} ${-ly})`,
  };
}

/**
 * The garage link's outline: from the breezeway's far wall to the angled garage
 * wall, between y0 and y1. Also returns where the garage wall crosses any y.
 */
export function garageLink() {
  if (!exterior.garage.link) return null;
  const G = garageFrame();
  const g = exterior.garage;
  const f = g.footprint[0];
  const [ax, ay] = G.toWorld([f.x + f.w, f.y]);
  const [bx, by] = G.toWorld([f.x + f.w, f.y + f.d]);
  const xg = (y) => ax + ((y - ay) / (by - ay)) * (bx - ax);   // garage east wall at y
  const { y0, y1 } = g.link;
  const xb = exterior.breezeway.x;
  return { ...g.link, xb, xg, poly: [[xb, y0], [xg(y0), y0], [xg(y1), y1], [xb, y1]] };
}

/** Convex hull of points (for paved areas given as a handful of corners). */
function hull(pts) {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const up = [];
  for (const p of P.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/**
 * The motor court: one paved area from the house's south wall and the garage
 * doors out to the retaining wall line (room to turn a truck around). Its edge
 * is held up by a retaining wall where the ground drops away toward the
 * patio and pool; the wall tapers out away from them (see retainingWalls()).
 */
function motorCourt() {
  // drawn at the final size: a 32 ft apron in front of the garage doors (room to back out
  // and turn around), wrapping behind the garage with a short retaining wall at the patio corner.
  return [
    { poly: hull([[0, 0], [0, -6], [-56, -6], [-56, 38], [-24, 38]]), wall: true, noSqueeze: true, labelAt: [-40, 6] },
  ];
}

// Site ---------------------------------------------------------------------------
export const site = {
  lot: { x: -110, y: -120, w: 240, d: 290 },
  terrain: {
    frontGrade: -1.5,       // lawn grade in front of the house
    courtGrade: -1.25,      // motor court, breezeway and garage apron: main-floor level
    walkoutGrade: -10.5,    // patio level = basement floor
    // Side yards are graded lawn at up to `maxSlope` (run : rise). Garage side:
    // the motor court, breezeway and garage sit at main-floor level; the lawn
    // falls away from them and rises from the patio / pool deck level, and
    // where those meet a retaining wall holds the court's edge (tallest at the
    // patio corner, tapering out away from the house and pool).
    // Wing side: main-floor level forward of `north.highY`, falling toward the rear.
    maxSlope: 3,
    north: { highY: 28 },
    westFall: 0.035,        // continued fall past the pool, ft per ft
    rollAmplitude: 1.8,     // gentle rolling away from the house
  },
  road:      { y: 152, width: 22 },
  driveway:  { width: 12, path: [[20, 141], [20, 84]] },
  // circular front drive around an oval lawn island (like the listing), linked to the garage court
  circleDrive: { cx: 20, cy: 63, rx: 40, ry: 21, width: 12,
    links: [[[-56, 38], [-24, 38], [-14, 54], [-16, 72], [-56, 50]]] },        // up to the apron in front of the garage doors
  // apron at main-floor level: come up the drive, turn and pull straight in
  // and pull nose-first into the garage.
  // Entries are rectangles, or { poly } (convex) for curved / angled paving.
  courtyard: motorCourt(),

  coveredPatio: { x: 0, y: -14, w: 72, d: 14 },                 // under the deck
  // Large concrete pavers in a grid with grass strips, patio → pool deck
  // The graded rear yard, flat at patio level. Phase 1 is lawn; Phase 2 paves it as the pool deck.
  poolDeck:  { x: 0, y: -90, w: 106, d: 64 },
  furniture: [
    { type: 'table',   x: 55, y: -10, w: 7,   d: 3.5, h: 2.5, elev: 'deck', chairs: 6 },
    { type: 'sofa',    x: 21, y: -12.3, w: 8, d: 3,   h: 2.6, elev: 'deck', faces: '+y' },  // under the covered section
    // outdoor rinse shower by the basement pool door
    { type: 'shower',  x: 11.2, y: -3.2, w: 3, d: 3, h: 7.5, label: 'Rinse shower', noSqueeze: true },
    // private sitting area off the primary suite, facing the sunset
    { type: 'sofa',    x: 77, y: -4.4, w: 6,   d: 3,   h: 2.6, elev: 'deck', faces: '-y', label: 'Sitting area' },
    { type: 'table',   x: 78.5, y: -8, w: 3,   d: 2,   h: 1.4, elev: 'deck' },
    { type: 'chair',   x: 76, y: -12.3, w: 2.6, d: 2.6, h: 2.7, elev: 'deck', faces: '+y' },
    { type: 'chair',   x: 81.5, y: -12.3, w: 2.6, d: 2.6, h: 2.7, elev: 'deck', faces: '+y' },
  ],
  // Utility stub-outs installed in Phase 1 for the Phase 2 pool and pool house.
  stubOuts: [
    { id: 'S1', name: 'Pool house', services: 'water · sewer · power · data', x: 101, y: -56 },
    { id: 'S2', name: 'Pool equipment pad', services: '240V power · gas · water', x: 50, y: -72 },
    { id: 'S3', name: 'Hot tub', services: 'power · gas', x: 50, y: -25 },
  ],
};

// Phases ---------------------------------------------------------------------------
// Phase 1 = the initial build. Phase 2 (a few years later) adds the pool,
// raised hot tub, pool deck and pool house. The 3D view has a Phase toggle;
// the site plan draws Phase 2 as dashed outlines.
export const phases = {
  default: 1,
  1: {
    label: 'Phase 1 · initial build',
    // grass-strip paver grid off the covered patio, extended toward the yard; lawn beyond
    paverGrid: { x: 6, y: -32, w: 40, d: 18, paver: 3.5, grass: 0.5 },
  },
  2: {
    label: 'Phase 2 · pool + pool house',
    paverGrid: { x: 6, y: -26, w: 40, d: 12, paver: 3.5, grass: 0.5 },
    // 16 x 36 pool parallel to the house, centered on the family-room gable
    pool:   { x: 32, y: -50, w: 36, d: 16, depth: 5,
      // sun ledge along the far side, ~9" of water, four in-pool loungers
      sundeck: { d: 4.5, water: 0.75, loungers: 4 } },
    hotTub: { x: 46, y: -34, w: 8, d: 8, raised: 1.5 },      // centered at the terrace, spills into the pool
    furniture: [
      // fire pit beside the pool (garage side) inside a big U-shaped outdoor couch, open toward the pool
      { type: 'firepit', x: 6,   y: -46.5, w: 4,  d: 4,  h: 1.3 },
      { type: 'sofa',    x: 0.5, y: -51,   w: 3,  d: 13, h: 2.7, faces: '+x', label: 'U couch' },
      { type: 'sofa',    x: 3.5, y: -41,   w: 9,  d: 3,  h: 2.7, faces: '-y' },
      { type: 'sofa',    x: 3.5, y: -51,   w: 9,  d: 3,  h: 2.7, faces: '+y' },
      // pool loungers on the far side, backs to the lawn, facing the pool and the house
      { type: 'lounger', x: 36, y: -59.5, w: 2.5, d: 6.5, h: 1.2, back: '-y' },
      { type: 'lounger', x: 43, y: -59.5, w: 2.5, d: 6.5, h: 1.2, back: '-y' },
      { type: 'lounger', x: 55, y: -59.5, w: 2.5, d: 6.5, h: 1.2, back: '-y' },
      { type: 'lounger', x: 62, y: -59.5, w: 2.5, d: 6.5, h: 1.2, back: '-y' },
    ],
    // ~800 sq ft pool house on the north side of the pool (the wing side), porch
    // facing the pool; the slope down from the garage stays open for sledding.
    // White board-and-batten, black metal roof, vaulted gathering room, wet bar
    // (no kitchen), pool bath off the porch, and a pool storage room.
    poolHouse: {
      name: 'Pool House',
      finish: 'better',
      floor: -10,                 // 6" above the pool deck
      ceiling: 9,                 // bath ceiling; the great room is vaulted to the roof
      wallTop: 10,                // eave height above its floor
      footprint: [{ x: 78, y: -62, w: 25, d: 32 }],   // 25 x 32 = 800 sq ft
      rooms: [
        { id: 'phGreat',   name: 'Gathering Room', use: 'living',  x: 78, y: -54, w: 25, d: 24, finish: { floor: 'slateTile' } },
        // bath on the porch side: swimmers use the outside door, no wet feet through the room
        { id: 'phBath',    name: 'Pool Bath',      use: 'bath',    x: 78, y: -62, w: 10, d: 8 },
        { id: 'phTowel',   name: 'Towels',         use: 'living',  x: 88, y: -62, w: 7,  d: 8, finish: { floor: 'slateTile' } },
        // pool toys + cushions, its own door on the outside
        { id: 'phStorage', name: 'Pool Storage',   use: 'service', x: 95, y: -62, w: 8,  d: 8, finished: false },
      ],
      openPlan: [['phGreat', 'phTowel']],
      openings: [
        // porch wall (x = 50), facing the pool
        { kind: 'door',      on: 'x', at: 78,  from: -59,  to: -56 },            // bath, straight off the porch
        { kind: 'glassdoor', on: 'x', at: 78,  from: -53,  to: -47.5 },
        { kind: 'glassdoor', on: 'x', at: 78,  from: -46,  to: -34 },
        // house-side end (y = -40): solid behind the TV, one window
        { kind: 'window',    on: 'y', at: -30, from: 92,   to: 98 },
        // far end (y = -72): bath window, storage door
        { kind: 'window',    on: 'y', at: -62, from: 82.5, to: 86.5, sill: 5.5 }, // bath, high
        { kind: 'door',      on: 'y', at: -62, from: 97,   to: 101 },              // pool storage, from outside
        // back wall (x = 75)
        { kind: 'window',    on: 'x', at: 103,  from: -44,  to: -36, sill: 4.5 },  // over the wet bar
        { kind: 'window',    on: 'x', at: 103,  from: -59.5, to: -56.5, sill: 5.5 }, // storage, high
        // inside
        { kind: 'door',      on: 'x', at: 88,  from: -61,  to: -58.5 },           // bath, from the towel nook
      ],
      furniture: [
        // wet bar on the back wall (sink + undercounter fridge, no cooking)
        { type: 'counter',   x: 100.7, y: -46,   w: 2,   d: 12,  h: 3, label: 'Wet bar', sink: true },
        { type: 'appliance', x: 100.7, y: -37,   w: 1.9, d: 2,   h: 2.8 },
        { type: 'island',    x: 95.5, y: -45,   w: 2.5, d: 9,   h: 3.5 },
        // gathering area: sectional facing the porch, TV on the house-side end wall
        { type: 'sofa',      x: 86.7, y: -52,   w: 3.3, d: 10,  h: 2.8, faces: '-x', label: 'Sectional' },
        { type: 'sofa',      x: 82,   y: -53.7, w: 8,   d: 3.3, h: 2.8, faces: '+y' },
        { type: 'table',     x: 82.5, y: -49,   w: 3,   d: 5,   h: 1.4 },
        { type: 'chair',     x: 83,   y: -41.5, w: 3,   d: 3,   h: 2.7, faces: '+x' },
        { type: 'tv',        x: 82,   y: -31.7, w: 6,   d: 1.5, h: 2 },
        { type: 'table',     x: 90.5, y: -36.5, w: 4,   d: 4,   h: 2.5, chairs: 4 },
        // pool bath: shower, vanity, toilet
        { type: 'shower',    x: 84.2, y: -58.2, w: 3.5, d: 3.9, h: 7.5 },
        { type: 'counter',   x: 80.5, y: -61.7, w: 4.5, d: 1.8, h: 3, sink: true },
        { type: 'toilet',    x: 80.5, y: -56.1, w: 2.3, d: 1.8, h: 1.4 },
        // towel cabinet, and cushion / toy shelving in the storage room
        { type: 'tall',      x: 93.3, y: -61.5, w: 1.6, d: 6,   h: 7, label: 'Towels' },
        { type: 'tall',      x: 100.8, y: -61.7, w: 1.9, d: 7.4, h: 7, label: 'Cushions / toys' },
      ],
      porch: { x: 70, y: -62, w: 8, d: 32, faces: '-x' },
      roof: { id: 'poolHouse', type: 'gable', x: 70, y: -62, w: 33, d: 32, ridge: 'x', eave: 0, pitch: 8, overhang: 1.5 },
    },
  },
};

// Sun & camera presets (3D view) ------------------------------------------------
// The sun is computed from latitude, date and time. Change `latitude` to the
// lot's real latitude for accurate shadows.
export const sun = {
  latitude: 36,          // degrees north
  month: 6, day: 21,     // default date (summer solstice)
  hour: 9.5,             // default time of day, 24 h clock (solar time)
};

// Camera presets. Exterior views orbit around `target`; interior views put
// you in walkthrough mode at eye height, standing at `at` on `level`, looking
// toward `look` (plan coordinates in feet), tilted by `pitch` radians.
export const views = [
  { id: 'front',   name: 'Front approach',  type: 'orbit', eye: [40, 120, 4],  target: [40, 18, 12] },
  { id: 'pool',    name: 'Rear from pool',  type: 'orbit', eye: [50, -84, -3], target: [50, 0, 4] },
  { id: 'turret',  name: 'Inside the turret', type: 'walk', level: 'main', at: [42.5, 12], look: [42.5, -6], pitch: 0.25 },
  { id: 'entry',   name: 'Grand foyer + stair', type: 'walk', level: 'main', at: [19, 34], look: [29, 25], pitch: 0.18 },
  { id: 'balcony', name: 'Balcony over the foyer', type: 'walk', level: 'upper', at: [16, 24], look: [24, 36], pitch: -0.3 },
  { id: 'kitchen', name: 'Kitchen → pass-through', type: 'walk', level: 'main', at: [24, 16], look: [24, -20], pitch: -0.17 },
  { id: 'family',  name: 'Family room', type: 'walk', level: 'main', at: [52, 20], look: [70, 6], pitch: 0.05 },
  { id: 'dining',  name: 'Dining + nook', type: 'walk', level: 'main', at: [40, 15], look: [44, -10], pitch: -0.1 },
  { id: 'living',  name: 'Living room', type: 'walk', level: 'main', at: [35.5, 30], look: [48, 27] },
  { id: 'primary', name: 'Primary suite', type: 'walk', level: 'main', at: [75, 16], look: [88, 4] },
  { id: 'sim',     name: 'Golf sim', type: 'walk', level: 'basement', at: [52, 9], look: [72, 9], pitch: -0.15 },
  { id: 'theater', name: 'Theater', type: 'walk', level: 'basement', at: [33, 22], look: [33, 40], pitch: -0.2 },
];

export default { meta, build, stair, floors, exterior, site, phases, sun, views, finishLevels, doors };
