// House menu shared by the 3D view and the plans page: picks which config
// src/config/house.js loads (remembered in this browser), then reloads.
import { houses, houseId, meta, HOUSE_KEY } from './config/house.js';

export function mountHouseSwitch(el, { keep = [] } = {}) {
  if (!el) return;
  const sel = document.createElement('select');
  sel.className = 'house-switch';
  sel.setAttribute('aria-label', 'House');
  for (const h of houses) sel.add(new Option(h.name, h.id, false, h.id === houseId));
  sel.addEventListener('keydown', (e) => e.stopPropagation());   // don't drive the walker
  sel.addEventListener('change', () => {
    try { localStorage.setItem(HOUSE_KEY, sel.value); } catch { /* no storage */ }
    const now = new URLSearchParams(location.search);
    const q = new URLSearchParams({ house: sel.value });
    for (const k of keep) if (now.get(k)) q.set(k, now.get(k));
    location.search = q.toString();
  });
  el.replaceChildren(sel);
}

/** Put the house name in the page title and every [data-house-name] element. */
export function showHouseName(suffix) {
  document.title = `${meta.name} · ${suffix}`;
  for (const n of document.querySelectorAll('[data-house-name]')) n.textContent = meta.name;
}
