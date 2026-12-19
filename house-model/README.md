# Modern White Farmhouse — 3D model

An interactive, to-scale (feet) 3D model of the house and site, built with
Three.js and Vite, plus a 2D plan-review page drawn from the same data.

![Rear from the pool at sunset](docs/3d-rear-sunset.png)

## Run it

```bash
cd house-model
npm install
npm run dev          # http://localhost:5173  (3D model)
                     # http://localhost:5173/plans.html  (floor plans)
npm run build        # static site in dist/
```

## On a phone

The same files run without a build step: `index.html` loads Three.js from the
jsDelivr CDN through an import map, so the folder (`index.html`, `plans.html`,
`src/`) can be hosted as-is. On a phone the controls become a bottom sheet
(tap **More** for phase, presets, walkthrough and sun). Walkthrough uses an
on-screen joystick to move and a drag on the view to look around. Screenshot
opens the image in a viewer; press and hold it to save it to Photos.

## Controls

| | |
|---|---|
| **Exterior** | Orbit view of the house and site. Drag to orbit, right-drag to pan, scroll to zoom. |
| **Basement / Main / Upper** | Dollhouse view of one floor: roof and floors above hidden, room names and dimensions shown. |
| **Camera presets** | Front approach, rear from the pool, kitchen looking out the pass-through, living room, golf sim, theater. |
| **Walkthrough** | Eye height 6'-2". Click the view to capture the mouse (or click-and-drag), WASD / arrows to move, Shift to run, Esc to release. Walls, railings and glass block you; stairs, steps and the walkout terrain are followed. |
| **Phase** | Phase 1 (initial build: paver grid, fire pit, lawn, utility stub-out markers) or Phase 2 (adds the pool, raised hot tub, pool deck and ~800 sq ft pool house). Presets, sun and walkthrough work in both. |
| **Sun** | Time-of-day slider and month. Sun position is computed from the latitude in the config; shadows, sky and window glow follow it. |
| **Save screenshot** | Downloads the current view as a PNG. |

## Changing the plan

Everything — room positions and sizes, doors, windows, stairs, ceiling heights,
porch, deck, roofs, terrain, pool, pavilion, camera presets, sun latitude — lives
in one config file per house: **`src/config/farmhouse.js`** (Modern White
Farmhouse) and **`src/config/arrowhead.js`** (Arrowhead-Inspired French-country
manor). Pick the house with the **House** menu on either page (or `?house=arrowhead`
in the address bar); `src/config/house.js` loads the chosen one. Walls and hallways
are derived from the room rectangles automatically, and both the 3D model and the
plan page rebuild from that file. The plan page flags any hallway narrower than 3'-6" and any room that
can't be reached from the stairs.

Finishes are set per floor with `finish: 'good' | 'better'` and defined in
`finishLevels` (floor materials by room type, cabinets, island, counters,
fixtures, tub type). Rooms marked `finished: false` use the `unfinished` level,
and any room can override it with `finish: { floor, walls, roughIn }`. Current
setup: main floor and basement **Better** (wide-plank light oak LVP, slate-look
mudroom tile, white shaker cabinets, navy island, white quartz, matte black
fixtures), upstairs **Good** (carpet, LVP in baths and laundry, white fixtures,
fiberglass tub units), gym in sealed concrete with stall mats and painted block,
theater and attic in bare drywall with exposed rough-in, all interior doors
8 ft and black.

Plan axes: `x` runs left → right as seen from the street (south → north), `y`
runs from the rear wall (west, pool side) toward the front (east, street).
Elevations are relative to the main floor.

## Cost estimate

The 3D page has a **Construction estimate** sidebar on the right: the total, cost per
finished sq ft, material / labor / other, and every cost line grouped **By division** or
**By room**. Quantities are measured from the model; prices come from
`src/config/costs.json`.

- **Change a price for good:** edit `src/config/costs.json` (`material`, `labor`, `other`
  are dollars per unit; set `placeholder` to `false` once a number is real). While
  `npm run dev` is running the sidebar updates on save, without a reload.
- **Try a price:** type in a line's M / L / O boxes. The total updates as you type; edits are
  kept in this browser until you reset them. **Download costs.json** writes them into a copy
  of the cost table to drop over the original.
- **Change the house:** save its config (`src/config/farmhouse.js` / `arrowhead.js`) and the page reloads in the same view; a
  note under the total lists the lines that moved and why.
- **Export CSV:** one row per line per room, so the Total column adds up to the estimate and
  the sheet can be pivoted by division or room.
- **Phase:** the Phase toggle switches the estimate too (Phase 2 adds the pool, hot tub,
  pool deck, pool house and the finished theater).

From the terminal:

```
npm run takeoff                  # every measured quantity (add -- --rooms for room by room)
npm run estimate                 # the estimate by division (-- --rooms, -- --phase 2)
npm run estimate -- --csv out.csv
npm run estimate -- --house arrowhead   # the other house (or HOUSE=arrowhead)
```

All prices start as **placeholders**: rough national averages for an order of magnitude,
not a quote. The takeoff measures to wall centerlines (like the plans page); the center
cross gable's roof area is approximate.

## Drag to edit the layout

On the plans page, press **Edit layout** and drag any wall (moves snap to 6"):

- **Inside wall:** resizes the rooms on both sides.
- **Outside wall:** moves that face of the house on every floor. The roof, the windows in that
  wall, and the porch / deck / turret / gables on that face go with it.
- **Window or door:** slides along its wall. It stops at corners, at walls that meet this one,
  and 3" short of the next opening. A door into the garage moves on both sides.
- **Furniture** standing against a wall you move (within 18") moves with it, along with anything
  sitting on it (a rack on its platform). Pieces out in the room stay put.
- **The line where two blocks meet** (two-story block / one-story wing) is moved like an
  outside wall, so the floors stay stacked and the roofs follow.

While you drag, a tip shows the new room sizes and the cost change, and the estimate beside the
plan updates live. Edits are kept in this browser, per house, and the 3D view shows them too
(an open 3D tab reloads in place). The estimate shows what your edits changed compared with
the config file. **Undo last**, **Reset layout**, and **Copy changed numbers** (every changed
x / y / w / d, to type into `src/config/farmhouse.js` or `arrowhead.js` to keep them for good)
are in the bar above the plan, and Copy also lists moved windows, doors and furniture. The config files are never
changed by the editor.

## Compare the houses

**Compare** in the estimate shows this house next to the other one, division by division,
with totals, cost per finished sq ft and the difference. Both use the same `costs.json` and
your price edits; each uses its own layout edits.

## Code map

| File | What it does |
|---|---|
| `src/config/farmhouse.js`, `arrowhead.js` | All dimensions and positions, one file per house |
| `src/model/edits.js` | Wall moves from the plans-page editor: what a drag moves, replaying saved edits |
| `src/config/house.js` | Picks the house (`?house=`, the House menu, or `--house` / `HOUSE=` in the scripts) |
| `src/model/layout.js` | Walls, hallways, areas and plan checks from the room rectangles |
| `src/model/terrain.js` | Ground height anywhere on the site (shared by the mesh and the walkthrough) |
| `src/app/house.js` | Walls, cladding, windows/doors, floors, ceilings, stairs, labels |
| `src/app/furniture.js` | Block furniture |
| `src/app/roofs.js` | Gable, cross-gable, shed and hip roofs, cedar gable timbers |
| `src/app/exterior.js` | Porch, deck, breezeway arch, foundations, lanterns |
| `src/app/site.js` | Terrain, Phase 1 / Phase 2 yard (stub-outs, pool, hot tub, pool house), low patio wall, trees |
| `src/app/sun.js` | Solar position and lighting |
| `src/app/walk.js` | First-person walkthrough with collisions |
| `src/plan/plan2d.js` | 2D plan drawings |
| `src/config/costs.json` | Cost table: unit prices per line, and which quantity each line uses |
| `src/model/takeoff.js` | Measures the model: areas, walls, roofs, openings, fixtures, site |
| `src/model/estimate.js` | Quantities × prices, by division and by room; CSV export |
| `src/model/finish.js` | Finish level and materials per room (shared by 3D and the takeoff) |
| `src/app/estimatePanel.js` | The estimate sidebar: editing, live updates, downloads |

## Screenshots

| | |
|---|---|
| ![](docs/3d-exterior.png) | ![](docs/3d-front.png) |
| ![](docs/3d-main.png) | ![](docs/3d-basement.png) |
| ![](docs/3d-living.png) | ![](docs/3d-golf-sim.png) |
