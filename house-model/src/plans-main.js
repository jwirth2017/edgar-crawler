import * as house from './config/house.js';
import { floors, meta, build, stair, finishLevels, houseId, pristine, layoutEdits } from './config/house.js';
import { wallTargets, moveRange, setOffset, loadEdits, saveEdits, describeEdit, openingTargets, setOpeningOffset, KIND_NAME } from './model/edits.js';
import { allRooms, roomAt } from './model/layout.js';
import { mountEstimate } from './app/estimatePanel.js';
import { deriveWalls, floorAreas, overlaps, narrowHalls, unreachable, fmtFeet } from './model/layout.js';
import { floorPlanSVG, sitePlanSVG } from './plan/plan2d.js';
import { mountHouseSwitch, showHouseName } from './houseSwitch.js';

showHouseName('plans');
mountHouseSwitch(document.getElementById('houseSwitch'), { keep: ['view'] });

const VIEWS = [
  { key: 'main', label: 'Main floor' },
  { key: 'upper', label: 'Upper floor' },
  { key: 'basement', label: 'Walkout basement' },
  { key: 'site', label: 'Site plan' },
];

const tabs = document.getElementById('tabs');
const estimatePanel = mountEstimate(document.getElementById('estimate'), { phase: house.phases.default });
const stage = document.getElementById('stage');
const facts = document.getElementById('facts');

let current = 'main';
function show(key) {
  current = key;
  for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.key === key));
  stage.innerHTML = key === 'site' ? sitePlanSVG() : floorPlanSVG(key);
  stage.dataset.view = key;
  drawEditLayer();
  editBtn.hidden = key === 'site';
  try { history.replaceState(null, '', `?house=${houseId}&view=${key}`); } catch { /* sandboxed frame */ }
  showFacts(key);
}

function showFacts(key) {
  if (key === 'site') {
    facts.innerHTML = '<span>Front of the house faces east (bottom of the page). The lot falls to the west so the basement walks out to the patio and pool.</span>';
    return;
  }
  const f = floors[key];
  const a = floorAreas(f);
  const target = meta.targetAreas[key];
  const diff = Math.round(((a.finished - target) / target) * 100);
  const problems = [
    ...deriveWalls(f).unplaced.map((o) => `opening at ${o.on}=${o.at}, ${o.from}–${o.to} is not on a wall`),
    ...overlaps(f).map(([p, q]) => `rooms "${p}" and "${q}" overlap`),
    ...narrowHalls(f, build.minHall).map((h) => `hall at x ${h.x}–${h.x + h.w}, y ${h.y}–${h.y + h.d} is only ${fmtFeet(h.width)} wide`),
    ...unreachable(f).map((r) => `${r.name} cannot be reached from the stairs`),
  ];
  const rise = key === 'basement' ? stair.risers.basementToMain : stair.risers.mainToUpper;
  facts.innerHTML = `
    <span><b>${Math.round(a.finished).toLocaleString()} sq ft</b> finished (target ~${target.toLocaleString()}, ${diff >= 0 ? '+' : ''}${diff}%)</span>
    ${a.unfinished ? `<span>${Math.round(a.unfinished).toLocaleString()} sq ft unfinished / garage / stair</span>` : ''}
    <span>finish: <b>${finishLevels[f.finish]?.label ?? '—'}</b></span>
    <span>${f.ceiling}' ceilings · floor at ${f.floor >= 0 ? '+' : ''}${fmtFeet(f.floor)}</span>
    <span>stair ${key === 'upper' ? 'down' : 'up'}: ${rise} risers × ${(stair.riser * 12).toFixed(2)}" · ${stair.tread * 12}" treads</span>
    ${problems.length ? problems.map((p) => `<span class="warn">⚠ ${p}</span>`).join('') : `<span class="ok">✓ all rooms reachable · halls ≥ ${fmtFeet(build.minHall)}</span>`}`;
}

for (const v of VIEWS) {
  const b = document.createElement('button');
  b.textContent = v.label;
  b.dataset.key = v.key;
  b.addEventListener('click', () => show(v.key));
  tabs.appendChild(b);
}


// ═════════════════════════ drag-to-edit walls ═════════════════════════
// Edit layout on: every wall gets a grab line. Drag an inside wall to resize the
// rooms on both sides; drag an outside wall to move that face of the house on
// every floor (roofs, windows, porch / deck / turret go with it). Moves snap to
// 6". Each move is saved in this browser and replayed whenever a page loads.
const SNAP = 0.5;
const NS = 'http://www.w3.org/2000/svg';
const editBtn = document.getElementById('editBtn');
const editBar = document.getElementById('editBar');
const tip = document.getElementById('dragTip');
let editing = false;
let edits = loadEdits(houseId);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const ft = (v) => fmtFeet(Math.round(v * 12) / 12);

function setEditing(on) {
  editing = on;
  document.body.classList.toggle('editing', on);
  editBtn.setAttribute('aria-pressed', String(on));
  editBtn.textContent = on ? 'Done editing' : 'Edit layout';
  try { sessionStorage.setItem('house-plans-editing', on ? '1' : ''); } catch { /* no storage */ }
  drawEditLayer();
  drawEditBar();
}
editBtn.addEventListener('click', () => setEditing(!editing));

/** Room names on the wall (for the tip and the edit list). */
const roomNames = (T, level) => [...new Set(T.start.rects
  .filter((r) => r.obj.name && !r.obj.void && floors[level].rooms.includes(r.obj)).map((r) => r.obj.name))];

function drawEditLayer() {
  const svg = stage.querySelector('svg');
  if (!svg || !editing || current === 'site') return;
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'edit-layer');
  deriveWalls(floors[current]).walls.forEach((w, i) => {
    const l = document.createElementNS(NS, 'line');
    const [x1, y1, x2, y2] = w.axis === 'x' ? [w.at, w.from, w.at, w.to] : [w.from, w.at, w.to, w.at];
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v));
    l.setAttribute('class', `wall-hit ${w.axis === 'x' ? 'ew' : 'ns'} ${w.kind}`);
    l.dataset.i = i;
    const t = document.createElementNS(NS, 'title');
    t.textContent = `${w.kind === 'exterior' ? 'Outside wall — moves this face on every floor' : 'Wall'} · drag to move`;
    l.appendChild(t);
    g.appendChild(l);
  });
  // windows and doors on top: grab one to slide it along its wall
  deriveWalls(floors[current]).walls.forEach((w) => {
    for (const o of w.openings) {
      if (o.kind === 'railing') continue;
      const r = document.createElementNS(NS, 'rect');
      const [x, y, rw, rh] = w.axis === 'x' ? [w.at - 0.55, o.from, 1.1, o.to - o.from] : [o.from, w.at - 0.55, o.to - o.from, 1.1];
      Object.entries({ x, y, width: rw, height: rh, rx: 0.2 }).forEach(([k, v]) => r.setAttribute(k, v));
      r.setAttribute('class', `open-hit ${w.axis === 'x' ? 'ns' : 'ew'}`);
      r.dataset.on = o.on; r.dataset.at = o.at; r.dataset.from = o.from; r.dataset.to = o.to;
      const t = document.createElementNS(NS, 'title');
      t.textContent = `${KIND_NAME[o.kind] || 'Opening'} · ${ft(o.to - o.from)} wide · drag to slide it along the wall`;
      r.appendChild(t);
      g.appendChild(r);
    }
  });
  svg.appendChild(g);
}

/** Where an opening is: the room(s) it serves, for the tip and the edit list. */
function openingRooms(o) {
  const rooms = allRooms(floors[current]);
  const pt = (off) => (o.on === 'x' ? [o.at + off, (o.from + o.to) / 2] : [(o.from + o.to) / 2, o.at + off]);
  return [...new Set([roomAt(rooms, ...pt(-0.3)), roomAt(rooms, ...pt(0.3))].filter((r) => r && !r.hall).map((r) => r.name))].join(' / ');
}

let drag = null;
const toPlan = (e) => {
  const svg = stage.querySelector('svg');
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return { x: p.x, y: p.y };
};
stage.addEventListener('pointerdown', (e) => {
  const oh = e.target.closest && e.target.closest('.open-hit');
  if (editing && oh) {
    const d = oh.dataset;
    const key = { type: 'opening', level: current, on: d.on, at: +d.at, from: +d.from, to: +d.to };
    const T = openingTargets(house, key);
    if (!T) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    const p = toPlan(e);
    drag = { kind: 'opening', key: { ...key, kind: T.o.kind }, T, range: T.range, start: d.on === 'y' ? p.x : p.y, by: 0,
      names: openingRooms(T.o), before: estimatePanel.result.total, raf: 0, wall: { axis: d.on === 'y' ? 'y' : 'x' } };
    document.body.classList.add('dragging');
    update(e);
    return;
  }
  const hit = e.target.closest && e.target.closest('.wall-hit');
  if (!editing || !hit) return;
  const w = deriveWalls(floors[current]).walls[Number(hit.dataset.i)];
  const wall = { level: current, axis: w.axis, at: w.at, from: w.from, to: w.to, ext: w.kind === 'exterior' };
  const T = wallTargets(house, wall);
  if (!T.count) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  const p = toPlan(e);
  drag = { wall, T, range: moveRange(T), start: w.axis === 'x' ? p.x : p.y, by: 0, names: roomNames(T, current),
    before: estimatePanel.result.total, raf: 0 };
  document.body.classList.add('dragging');
  update(e);
});
function update(e) {
  const p = toPlan(e);
  const [lo, hi] = drag.range;
  const along = drag.kind === 'opening' ? (drag.key.on === 'y' ? p.x : p.y) : (drag.wall.axis === 'x' ? p.x : p.y);
  const raw = along - drag.start;
  // snap the move, then clamp to the room it has (a clamp can land between snap steps: that's fine)
  const by = Math.min(hi, Math.max(lo, Math.round(raw / SNAP) * SNAP));
  if (by !== drag.by) {
    drag.by = by;
    if (drag.kind === 'opening') setOpeningOffset(drag.T, by); else setOffset(drag.T, by);
    cancelAnimationFrame(drag.raf);
    drag.raf = requestAnimationFrame(() => { if (drag) redraw(); });
  }
  tip.style.left = `${e.clientX + 14}px`;
  tip.style.top = `${e.clientY + 14}px`;
  tip.hidden = false;
  drawTip();
}
function drawTip() {
  if (drag.kind === 'opening') {
    const { T, by, key } = drag;
    const o = T.o;
    const [a, b] = key.on === 'y' ? ['left', 'right'] : ['rear', 'front'];
    const room = (dist) => `${ft(Math.max(0, dist))}`;
    tip.innerHTML = `<div>${KIND_NAME[o.kind] || 'Opening'} · ${ft(o.to - o.from)} wide${drag.names ? ` · ${esc(drag.names)}` : ''}</div>
      <div class="sz">moved ${by >= 0 ? '+' : '−'}${ft(Math.abs(by))} · room to slide: ${room(by - T.range[0])} ${a}, ${room(T.range[1] - by)} ${b}</div>`;
    return;
  }
  const { T, by, names, wall } = drag;
  const L = T.A.len;
  const rooms = T.start.rects.filter((r) => floors[wall.level].rooms.includes(r.obj) && !r.obj.void && !r.obj.hall).slice(0, 3);
  const sizes = rooms.map((r) => `${r.obj.name}: ${ft(r.len)} → <b>${ft(r.obj[L])}</b>`).join('<br>');
  const d = estimatePanel.result.total - drag.before;
  tip.innerHTML = `<div>${wall.ext ? 'Outside wall' : T.structural ? 'Wall on the building line' : 'Wall'} · ${by >= 0 ? '+' : '−'}${ft(Math.abs(by))}</div>
    ${sizes ? `<div class="sz">${sizes}</div>` : ''}${T.structural ? '<div class="sz">moves on every floor, with the roof</div>' : ''}
    <div class="cost ${d > 0.5 ? 'up' : d < -0.5 ? 'down' : ''}">${Math.abs(d) < 0.5 ? 'no cost change' : `${d > 0 ? '+' : '−'}${usd.format(Math.abs(d))}`}</div>`;
  void names;
}
function redraw() {
  stage.innerHTML = floorPlanSVG(current);
  drawEditLayer();
  const svg = stage.querySelector('svg');
  if (drag.kind === 'opening') {
    const o = drag.T.o;
    const r = document.createElementNS(NS, 'rect');
    const [x, y, rw, rh] = o.on === 'x' ? [o.at - 0.6, o.from, 1.2, o.to - o.from] : [o.from, o.at - 0.6, o.to - o.from, 1.2];
    Object.entries({ x, y, width: rw, height: rh, rx: 0.2 }).forEach(([k, v]) => r.setAttribute(k, v));
    r.setAttribute('class', 'open-drag');
    svg.appendChild(r);
    estimatePanel.layoutChanged();
    drawTip();
    return;
  }
  // highlight the wall being dragged at its new position
  const w = drag.wall;
  const at = w.at + drag.by;
  const l = document.createElementNS(NS, 'line');
  const [x1, y1, x2, y2] = w.axis === 'x' ? [at, w.from, at, w.to] : [w.from, at, w.to, at];
  Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v));
  l.setAttribute('class', 'wall-drag');
  svg.appendChild(l);
  estimatePanel.layoutChanged();
  showFacts(current);
  drawTip();
}
stage.addEventListener('pointermove', (e) => { if (drag) update(e); });
function endDrag(e, cancel) {
  if (!drag) return;
  cancelAnimationFrame(drag.raf);
  const d = drag;
  if (cancel) { if (d.kind === 'opening') setOpeningOffset(d.T, 0); else setOffset(d.T, 0); }
  drag = null;
  tip.hidden = true;
  document.body.classList.remove('dragging');
  try { stage.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  if (!cancel && d.by && d.kind === 'opening') {
    edits.push({ ...d.key, by: d.by, names: d.names });
    saveEdits(houseId, edits);
  } else if (!cancel && d.by) {
    edits.push({ ...d.wall, by: d.by, names: d.names.slice(0, 3).join(' / ') });
    saveEdits(houseId, edits);
  }
  show(current);
  estimatePanel.layoutChanged();
  drawEditBar();
}
stage.addEventListener('pointerup', (e) => endDrag(e, false));
stage.addEventListener('pointercancel', (e) => endDrag(e, true));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) endDrag(e, true); });

/** Every number your edits changed, room by room, to copy into the config file. */
function changedNumbers() {
  if (!pristine) return [];
  const out = [];
  const keys = ['x', 'y', 'w', 'd'];
  const cmp = (label, a, b, ks = keys) => {
    const ch = ks.filter((k) => typeof a[k] === 'number' && Math.abs(a[k] - b[k]) > 1e-6);
    if (ch.length) out.push(`${label}: ${ch.map((k) => `${k} ${+a[k].toFixed(3)} → ${+b[k].toFixed(3)}`).join(', ')}`);
  };
  for (const [k, f] of Object.entries(floors)) {
    const P = pristine.floors[k];
    if (!P || !f.rooms) continue;
    f.rooms.forEach((r, i) => cmp(`${k} · room '${r.id}'`, P.rooms[i], r));
    (f.footprint || []).forEach((r, i) => cmp(`${k} · footprint[${i}]`, P.footprint[i], r));
    (f.openings || []).forEach((o, i) => cmp(`${k} · opening ${o.kind} (${o.on} = ${P.openings[i].at}, ${P.openings[i].from}–${P.openings[i].to})`, P.openings[i], o, ['at', 'from', 'to']));
    (f.furniture || []).forEach((o, i) => cmp(`${k} · furniture[${i}] ${o.label || o.type}`, P.furniture[i], o, ['x', 'y']));
  }
  (house.site.furniture || []).forEach((o, i) => cmp(`site · furniture[${i}] ${o.label || o.type}`, pristine.site.furniture[i], o, ['x', 'y']));
  (house.exterior.roofs || []).forEach((r, i) => cmp(`roof '${r.id}'`, pristine.exterior.roofs[i], r, [...keys, 'wallY']));
  for (const k of ['porch', 'deck', 'turret']) if (house.exterior[k]) cmp(k, pristine.exterior[k], house.exterior[k], [...keys, 'cy']);
  if (house.stair && pristine.stair) cmp('stair', pristine.stair, house.stair);
  return out;
}

function drawEditBar() {
  editBar.hidden = !editing && !edits.length;
  if (editBar.hidden) return;
  const skipped = layoutEdits.skipped.length;
  const nums = changedNumbers();
  editBar.innerHTML = `
    <div class="eb-head">
      <b>${edits.length ? `${edits.length} layout edit${edits.length > 1 ? 's' : ''}` : 'Drag any wall'}</b>
      <span class="eb-help">${editing ? 'Drag a wall to move it (snaps to 6"): inside walls resize the rooms on both sides, outside walls move that face of the house on every floor, and furniture against a wall moves with it. Drag a window or door to slide it along its wall. Esc cancels a drag.' : 'Kept in this browser; the 3D model shows them too.'}</span>
      <span class="eb-btns">
        ${edits.length ? '<button data-act="undo">Undo last</button><button data-act="copy" title="The changed numbers, to type into the config file">Copy changed numbers</button><button data-act="reset">Reset layout</button>' : ''}
      </span>
    </div>
    ${skipped ? `<div class="warn">⚠ ${skipped} saved edit${skipped > 1 ? 's' : ''} no longer fit the config file and were skipped.</div>` : ''}
    ${edits.length ? `<ol>${edits.map((e) => `<li>${esc(describeEdit(e, e.names))}</li>`).join('')}</ol>` : ''}
    ${nums.length ? `<details><summary>Changed numbers (${nums.length})</summary><pre>${nums.join('\n')}</pre></details>` : ''}
    <div class="eb-note">Furniture within 18" of a moved wall moves with it; the rest stays put · the config file (<code>src/config/${houseId}.js</code>) is not changed.</div>`;
}
editBar.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const reload = () => { location.search = `?house=${houseId}&view=${current}`; };
  if (b.dataset.act === 'undo') { edits.pop(); saveEdits(houseId, edits); reload(); }
  if (b.dataset.act === 'reset') {
    // click twice (pop-up confirms don't work everywhere, e.g. inside a shared artifact)
    if (b.dataset.armed) { saveEdits(houseId, []); reload(); return; }
    b.dataset.armed = '1';
    b.textContent = `Click again to undo all ${edits.length}`;
    setTimeout(() => { delete b.dataset.armed; b.textContent = 'Reset layout'; }, 4000);
  }
  if (b.dataset.act === 'copy') {
    const text = changedNumbers().join('\n');
    navigator.clipboard?.writeText(text).then(() => { b.textContent = 'Copied ✓'; }, () => prompt('Copy these:', text));
  }
});

const initial = new URLSearchParams(location.search).get('view');
show(VIEWS.some((v) => v.key === initial) ? initial : 'main');
try { if (sessionStorage.getItem('house-plans-editing')) setEditing(true); } catch { /* no storage */ }
drawEditBar();
