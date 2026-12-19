// ─────────────────────────────────────────────────────────────────────────────
// WHICH HOUSE — picks one of the house configs and re-exports it, so every
// other file just imports '../config/house.js' and gets the house in use.
//
//   farmhouse.js   Modern White Farmhouse (the original model)
//   arrowhead.js   Arrowhead-Inspired French-country manor
//
// Edit dimensions in those files, not here. To add a house: copy one of them,
// then add a line to HOUSES below.
//
// Choosing the house:
//   browser   ?house=arrowhead in the address bar, or the House menu in the
//             3D view / plans page (remembered in this browser)
//   node      HOUSE=arrowhead npm run estimate   (or --house arrowhead)
// ─────────────────────────────────────────────────────────────────────────────

const HOUSES = {
  farmhouse: { name: 'Modern White Farmhouse', load: () => import('./farmhouse.js') },
  arrowhead: { name: 'Arrowhead-Inspired · 6,700', load: () => import('./arrowhead.js') },
};
const DEFAULT = 'farmhouse';
export const HOUSE_KEY = 'house-model-house';

function pick() {
  const ok = (id) => (id && HOUSES[id] ? id : null);
  if (typeof location !== 'undefined') {
    const q = ok(new URLSearchParams(location.search).get('house'));
    let saved = null;
    try { saved = ok(localStorage.getItem(HOUSE_KEY)); } catch { /* no storage */ }
    const id = q || saved || DEFAULT;
    try { localStorage.setItem(HOUSE_KEY, id); } catch { /* no storage */ }
    return id;
  }
  const argv = globalThis.process?.argv || [];
  const i = argv.indexOf('--house');
  return ok(i >= 0 ? argv[i + 1] : null) || ok(globalThis.process?.env?.HOUSE) || DEFAULT;
}

export const houseId = pick();
export const houses = Object.entries(HOUSES).map(([id, h]) => ({ id, name: h.name }));

const H = await HOUSES[houseId].load();

export const {
  meta, build, stair, grandStair, floors, exterior, site, phases, sun, views, finishLevels, doors,
  garageFrame, garageLink,
} = H;
export default H.default;
