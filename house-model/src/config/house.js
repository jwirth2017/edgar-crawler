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

import { applyEdits, loadEdits } from '../model/edits.js';

const HOUSES = {
  farmhouse: { name: 'Modern White Farmhouse', load: () => import('./farmhouse.js') },
  arrowhead: { name: 'Arrowhead-Inspired · 6,700', load: () => import('./arrowhead.js') },
};
const PREVIEW = import.meta.env?.VITE_PREVIEW === '1';      // the private test build opens on Arrowhead
const DEFAULT = PREVIEW ? 'arrowhead' : 'farmhouse';
export const HOUSE_KEY = PREVIEW ? 'house-model-house-preview' : 'house-model-house';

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

// The house exactly as its config file has it (before your layout edits), for
// the estimate's "what your edits changed" note. Plain data only.
const dataOf = (m) => ({
  floors: m.floors, exterior: m.exterior, site: m.site, phases: m.phases, build: m.build,
  stair: m.stair, grandStair: m.grandStair, finishLevels: m.finishLevels,
});
export const pristine = (() => { try { return structuredClone(dataOf(H)); } catch { return null; } })();

// Walls you dragged on the plans page (kept in this browser), replayed on top of the config.
export const layoutEdits = applyEdits(H, loadEdits(houseId));

export const {
  meta, build, stair, grandStair, floors, exterior, site, phases, sun, views, finishLevels, doors,
  garageFrame, garageLink,
} = H;
export default H.default;

/** Another house's config (with its own layout edits), e.g. for the Compare view. */
const loaded = new Map([[houseId, H]]);
export async function loadHouse(id) {
  if (!loaded.has(id)) {
    const m = await HOUSES[id].load();
    applyEdits(m, loadEdits(id));
    loaded.set(id, m);
  }
  return loaded.get(id);
}
