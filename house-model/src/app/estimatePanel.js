// Estimate sidebar on the 3D page: big total, By division / By room, expandable
// groups with every cost line, and editable unit prices that recalculate as
// you type. Edits are kept in this browser (localStorage) until you reset
// them; "Download costs.json" writes them into a copy of the cost table.
// Live: saving costs.json swaps the prices in without a reload; saving the
// house config reloads the page (the 3D has to be rebuilt) and the panel comes
// back as it was. Either way a note under the total says what changed.
// Reads src/config/costs.json and measures the model with the takeoff; no Three.js here.
import './estimate.css';
import costsFile from '../config/costs.json';
import { takeoff, QTY } from '../model/takeoff.js';
import { estimate, estimateCSV } from '../model/estimate.js';
import { houseId, houses, pristine, loadHouse } from '../config/house.js';

const PARTS = ['material', 'labor', 'other'];
const PART_LABEL = { material: 'Material', labor: 'Labor', other: 'Other' };
const STORE = 'house-estimate-prices-v1';
const UI = `house-estimate-ui:${houseId}`;            // sessionStorage: view, open groups, collapsed
const LAST = `house-estimate-last:${houseId}`;        // sessionStorage: the previous estimate, per phase, to show what changed

let costs = costsFile;
const session = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage */ } },
};
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const num = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US');
const unitShort = { 'sq ft': 'sq ft', 'linear ft': 'lf', each: 'ea' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = (v) => String(Math.round(v * 100) / 100);

/** "$1,200.50" / "1200.5" / "" → number, or null if it isn't a usable price. */
function parsePrice(text) {
  const t = String(text).replace(/[$,\s]/g, '');
  if (t === '') return 0;
  if (!/^\d*\.?\d*$/.test(t) || t === '.') return null;
  return Number(t);
}

/** Keep only edits that still apply: the line exists and the price differs from the file. */
function prunePrices(raw) {
  const out = {};
  for (const [id, v] of Object.entries(raw || {})) {
    const src = costs.lines.find((l) => l.id === id);
    if (!src || !v || typeof v !== 'object') continue;
    const p = Object.fromEntries(PARTS.map((k) => [k, Number.isFinite(v[k]) ? v[k] : Number(src[k]) || 0]));
    if (PARTS.some((k) => p[k] !== (Number(src[k]) || 0))) out[id] = p;
  }
  return out;
}
function loadPrices() {
  try { return prunePrices(JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { return {}; }
}
function savePrices(prices) {
  try {
    if (Object.keys(prices).length) localStorage.setItem(STORE, JSON.stringify(prices));
    else localStorage.removeItem(STORE);
  } catch { /* private mode: edits last until the page reloads */ }
}

/** The cost table with your edits written in (edited lines are no longer placeholders). */
export function costsWithEdits(prices) {
  const lines = costs.lines.map((l) => (prices[l.id] ? { ...l, ...prices[l.id], placeholder: false } : l));
  const head = JSON.stringify({ _readme: costs._readme, currency: costs.currency }, null, 2).replace(/\n}$/, '');
  const rows = lines.map((l) => '    ' + JSON.stringify(l).replace(/,"/g, ', "').replace(/":/g, '": '));
  return `${head},\n  "lines": [\n${rows.join(',\n')}\n  ]\n}\n`;
}

/** Hand the browser a file to save. */
function download(text, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The parts of an estimate needed to explain a later change. */
function snapshot(e) {
  return {
    total: e.total,
    lines: Object.fromEntries(e.lines.map((l) => [l.id, { total: l.total, qty: l.qty, unit: l.unitTotal, item: l.item, u: l.unit }])),
  };
}

/** Lines whose amount moved between two estimates, biggest first, with the reason (quantity or price). */
function diffEstimates(prev, e) {
  const short = { 'sq ft': 'sq ft', 'linear ft': 'lf', each: '' };
  const rows = [];
  for (const l of e.lines) {
    const p = prev.lines[l.id];
    const before = p ? p.total : 0;
    if (Math.abs(l.total - before) < 0.5) continue;
    let why = '';
    if (!p) why = 'new line';
    else if (Math.abs(p.qty - l.qty) > 1e-6) why = `${num(p.qty)} → ${num(l.qty)} ${short[l.unit] ?? l.unit}`.trim();
    else if (Math.abs(p.unit - l.unitTotal) > 1e-6) why = `${usd2.format(p.unit)} → ${usd2.format(l.unitTotal)}`;
    rows.push({ item: l.item, delta: l.total - before, why });
  }
  for (const [id, p] of Object.entries(prev.lines)) {
    if (!e.lines.some((l) => l.id === id) && Math.abs(p.total) >= 0.5) rows.push({ item: p.item, delta: -p.total, why: 'line removed' });
  }
  rows.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { delta: e.total - prev.total, lines: rows.slice(0, 6), more: Math.max(0, rows.length - 6) };
}

export function mountEstimate(root, { phase = 1 } = {}) {
  const ui = session.get(UI) || {};
  const state = {
    phase,
    view: ['room', 'compare'].includes(ui.view) ? ui.view : 'division',
    open: new Set(ui.open || []),                     // expanded group names, kept across redraws and reloads
    collapsed: typeof ui.collapsed === 'boolean' ? ui.collapsed : matchMedia('(max-width: 1100px)').matches,
    prices: loadPrices(),                             // { lineId: { material, labor, other } }
    changes: null,                                    // what the last house / cost-table save changed
  };
  let result = null;
  let take = null;

  root.innerHTML = `
    <div class="est-head">
      <div class="cap">Construction estimate</div>
      <button class="est-toggle" aria-expanded="true" title="Hide / show the estimate"></button>
    </div>
    <div class="est-total"></div>
    <div class="est-sub"></div>
    <div class="est-change" hidden></div>
    <div class="est-layout" hidden></div>
    <div class="est-body">
      <div class="est-split"></div>
      <div class="est-warn"></div>
      <div class="est-edits"></div>
      <div class="btns est-views" role="group" aria-label="Group the estimate">
        <button data-view="division" aria-pressed="true">By division</button>
        <button data-view="room">By room</button>
        <button data-view="compare" title="This house next to the other one, division by division"${houses.length < 2 ? ' hidden' : ''}>Compare</button>
        <button class="est-csv" title="Every line, split by room, with quantities and unit prices — opens in Excel / Google Sheets">Export CSV</button>
      </div>
      <div class="est-groups"></div>
      <div class="est-foot">Prices from <code>src/config/costs.json</code> · quantities measured from the model.
        Type in the M / L / O boxes to change a unit price ($ per unit) for the whole house.</div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);

  $('.est-toggle').addEventListener('click', () => { state.collapsed = !state.collapsed; draw(); });
  $('.est-change').addEventListener('click', (e) => {
    if (e.target.closest('button')) { state.changes = null; draw(); }
  });
  $('.est-csv').addEventListener('click', () => {
    const csv = estimateCSV(result, (k) => (QTY[k] ? QTY[k][1] : k));
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    download(csv, `${houseId}-estimate-phase${result.phase}-${day}.csv`, 'text/csv');
  });
  root.querySelectorAll('.est-views button[data-view]').forEach((b) => b.addEventListener('click', () => {
    state.view = b.dataset.view;
    state.open.clear();
    draw();
  }));
  $('.est-groups').addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.tagName !== 'DETAILS') return;
    if (d.open) state.open.add(d.dataset.name); else state.open.delete(d.dataset.name);
    saveUi();
  }, true);
  const saveUi = () => session.set(UI, { view: state.view, open: [...state.open], collapsed: state.collapsed });

  // ── price editing ──
  const fileLine = (id) => costs.lines.find((l) => l.id === id);
  function setPrice(id, part, value) {
    const src = fileLine(id);
    const cur = { ...Object.fromEntries(PARTS.map((p) => [p, Number(src[p]) || 0])), ...(state.prices[id] || {}) };
    cur[part] = value;
    if (PARTS.every((p) => cur[p] === (Number(src[p]) || 0))) delete state.prices[id];   // back to the file's price
    else state.prices[id] = cur;
    savePrices(state.prices);
  }
  function refresh(keepFocus, why = 'edit') {
    // redraw, then put the cursor back where it was (the same box in the same group)
    const a = document.activeElement;
    const focus = keepFocus && a && a.matches('input[data-id]') && root.contains(a)
      ? { id: a.dataset.id, part: a.dataset.part, group: a.closest('details')?.dataset.name, caret: a.selectionStart, text: a.value } : null;
    recompute(why);
    draw();
    if (!focus) return;
    const sel = `details[data-name="${CSS.escape(focus.group || '')}"] input[data-id="${CSS.escape(focus.id)}"][data-part="${focus.part}"]`;
    const el = root.querySelector(sel) || root.querySelector(`input[data-id="${CSS.escape(focus.id)}"][data-part="${focus.part}"]`);
    if (el) { el.value = focus.text; el.focus(); try { el.setSelectionRange(focus.caret, focus.caret); } catch { /* not a text box */ } }
  }
  $('.est-groups').addEventListener('input', (e) => {
    const box = e.target;
    if (!box.matches('input[data-id]')) return;
    const v = parsePrice(box.value);
    box.classList.toggle('bad', v === null);
    if (v === null) return;                          // keep typing; nothing changes until it's a number
    setPrice(box.dataset.id, box.dataset.part, v);
    refresh(true);
  });
  $('.est-groups').addEventListener('focusout', (e) => {
    // tidy a box when you leave it ("1,200." → "1200"; an unusable entry goes back to the price in use)
    const box = e.target;
    if (!box.matches('input[data-id]')) return;
    const line = result.lines.find((l) => l.id === box.dataset.id);
    if (line) box.value = plain(line.unitPrice[box.dataset.part]);
    box.classList.remove('bad');
  });
  $('.est-groups').addEventListener('keydown', (e) => {
    if (e.target.matches('input[data-id]') && e.key === 'Enter') e.target.blur();
    e.stopPropagation();                               // don't let typing drive the walkthrough keys
  });
  $('.est-groups').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-reset]');
    if (!b) return;
    delete state.prices[b.dataset.reset];
    savePrices(state.prices);
    refresh(false);
  });
  $('.est-edits').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'reset') {
      if (!b.dataset.armed) {                          // click twice: pop-up confirms don't work everywhere
        b.dataset.armed = '1';
        b.textContent = `Click again to reset ${Object.keys(state.prices).length}`;
        setTimeout(() => { delete b.dataset.armed; b.textContent = 'Reset all to file'; }, 4000);
        return;
      }
      state.prices = {};
      savePrices(state.prices);
      refresh(false);
    } else if (b.dataset.act === 'download') {
      download(costsWithEdits(state.prices), 'costs.json', 'application/json');
    }
  });

  /**
   * why: 'load' (page opened or reloaded after a house save), 'file' (costs.json
   * saved), 'phase', or 'edit' (you typed a price). After a load or a file save,
   * compare with the last estimate this tab saw for the same phase and list what moved.
   */
  function recompute(why = 'edit') {
    take = take && take.phase === state.phase ? take : takeoff({ phase: state.phase });   // the house only changes with the phase / on reload
    result = estimate(costs, take, state.prices);
    window.__estimate = result;                       // for automated checks
    const last = session.get(LAST) || {};
    const prev = last[state.phase];
    if ((why === 'load' || why === 'file') && prev && Math.abs(prev.total - result.total) > 0.5) {
      state.changes = { why, ...diffEstimates(prev, result) };
    } else if (why === 'phase') state.changes = null;
    last[state.phase] = snapshot(result);
    session.set(LAST, last);
    // walls dragged on the plans page: compare with the house as its config file has it
    if (pristine) {
      if (!baseTake || baseTake.phase !== state.phase) baseTake = takeoff({ phase: state.phase, cfg: pristine });
      const base = estimate(costs, baseTake, state.prices);
      const d = diffEstimates(snapshot(base), result);
      state.layout = d.lines.length || Math.abs(d.delta) > 0.5 ? d : null;
    }
  }
  let baseTake = null;

  // ── compare with the other house ──
  const other = { id: (houses.find((h) => h.id !== houseId) || {}).id, mod: null, take: null, loading: false };
  const nameOf = (id) => (houses.find((h) => h.id === id) || { name: id }).name;
  function compareHTML() {
    if (!other.id) return '<div class="g-note">Only one house is set up.</div>';
    if (!other.mod) {
      if (!other.loading) {
        other.loading = true;
        loadHouse(other.id).then((m) => { other.mod = m; draw(); })
          .catch((err) => { other.error = String(err); draw(); });
      }
      return `<div class="g-note">${other.error ? 'Could not load the other house: ' + esc(other.error) : 'Measuring the other house…'}</div>`;
    }
    if (!other.take || other.take.phase !== state.phase) other.take = takeoff({ phase: state.phase, cfg: other.mod });
    const a = result;
    const b = estimate(costs, other.take, state.prices);
    const names = [...new Set([...a.byDivision, ...b.byDivision].map((g) => g.name))]
      .sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const amt = (e, n) => (e.byDivision.find((g) => g.name === n) || { total: 0 }).total;
    const sign = (v) => (Math.abs(v) < 0.5 ? '—' : (v > 0 ? '+' : '−') + usd.format(Math.abs(v)));
    const cls = (v) => (Math.abs(v) < 0.5 ? '' : v > 0 ? 'up' : 'down');
    const card = (e, id, me) => `<div class="${me ? 'this' : ''}"><div class="nm">${esc(nameOf(id))}${me ? ' · this house' : ''}</div>
      <div class="tt">${usd.format(e.total)}</div>
      <div class="sf">${usd.format(e.total / e.finishedArea)}/sq ft · ${num(e.finishedArea)} sq ft finished</div></div>`;
    const d = a.total - b.total;
    return `<div class="est-cmp">
      <div class="est-cmp-head">${card(a, houseId, true)}${card(b, other.id, false)}</div>
      <div class="est-cmp-diff">This house is <b class="${cls(d)}">${usd.format(Math.abs(d))} ${d >= 0 ? 'more' : 'less'}</b>
        than ${esc(nameOf(other.id))} (${d >= 0 ? '+' : '−'}${Math.abs(100 * d / b.total).toFixed(1)}%), Phase ${state.phase}.</div>
      <table><thead><tr><th>Division</th><th>This</th><th>Other</th><th>Diff.</th></tr></thead>
      <tbody>${names.map((n) => { const x = amt(a, n); const y = amt(b, n); return `<tr><td>${esc(n)}</td><td>${usd.format(x)}</td><td>${usd.format(y)}</td><td class="${cls(x - y)}">${sign(x - y)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td>Total</td><td>${usd.format(a.total)}</td><td>${usd.format(b.total)}</td><td class="${cls(d)}">${sign(d)}</td></tr></tfoot></table>
      <div class="g-note">Same cost table and price edits for both · each house with its own layout edits ·
        <a href="?house=${esc(other.id)}">open ${esc(nameOf(other.id))} →</a></div></div>`;
  }

  function lineRow(l) {
    const zero = !l.qty;
    const unit = unitShort[l.unit] || l.unit;
    const per = l.qtyKey === 'one' ? '' : `/${unit}`;
    const qtyText = l.qtyKey === 'one' ? 'lump sum' : `${num(l.qty)} ${unit}`;
    const how = QTY[l.qtyKey] ? QTY[l.qtyKey][1] : l.qtyKey;
    const src = fileLine(l.id);
    const boxes = PARTS.map((p) => {
      const changed = l.edited && l.unitPrice[p] !== (Number(src[p]) || 0);
      return `<label class="${changed ? 'changed' : ''}" title="${PART_LABEL[p]} $${per}${changed ? ` · file: ${usd2.format(Number(src[p]) || 0)}` : ''}">
        <span>${p[0].toUpperCase()}</span><input data-id="${esc(l.id)}" data-part="${p}" inputmode="decimal" autocomplete="off"
          aria-label="${PART_LABEL[p]} price for ${esc(l.item)}" value="${plain(l.unitPrice[p])}"></label>`;
    }).join('');
    return `<li class="${zero ? 'zero' : ''}${l.edited ? ' edited' : ''}">
      <span class="li-item" title="${esc(how)}${l.note ? ' · ' + esc(l.note) : ''}">${esc(l.item)}${l.placeholder ? '<sup title="placeholder price">*</sup>' : ''}${l.edited ? ' <em>edited</em>' : ''}</span>
      <span class="li-amt">${usd.format(l.total)}</span>
      <span class="li-calc">${qtyText} × ${usd2.format(l.unitTotal)}${per}
        ${l.edited ? `<button class="li-reset" data-reset="${esc(l.id)}" title="Back to the price in costs.json">↺ file price</button>` : ''}</span>
      <span class="li-prices">${boxes}</span>
    </li>`;
  }

  function draw() {
    const e = result;
    saveUi();
    const ch = state.changes;
    $('.est-change').hidden = !ch;
    if (ch) {
      const sign = (v) => (v >= 0 ? '+' : '−') + usd.format(Math.abs(v));
      $('.est-change').innerHTML = `<div class="ch-head"><b class="${ch.delta >= 0 ? 'up' : 'down'}">${ch.delta >= 0 ? '▲' : '▼'} ${sign(ch.delta)}</b>
          since your last ${ch.why === 'file' ? 'cost table' : 'house'} change <button title="Dismiss">✕</button></div>
        <ul>${ch.lines.map((c) => `<li><span>${esc(c.item)}${c.why ? ` <em>${esc(c.why)}</em>` : ''}</span><span>${sign(c.delta)}</span></li>`).join('')}
        ${ch.more ? `<li class="more">…and ${ch.more} more line${ch.more > 1 ? 's' : ''}</li>` : ''}</ul>`;
    }
    const lay = state.layout;
    $('.est-layout').hidden = !lay;
    if (lay) {
      const sign = (v) => (v >= 0 ? '+' : '−') + usd.format(Math.abs(v));
      $('.est-layout').innerHTML = `<div class="ch-head"><b class="${lay.delta >= 0 ? 'up' : 'down'}">${lay.delta >= 0 ? '▲' : '▼'} ${sign(lay.delta)}</b>
          <span>from your layout edits, vs ${esc(houseId)}.js</span></div>
        <ul>${lay.lines.map((c) => `<li><span>${esc(c.item)}${c.why ? ` <em>${esc(c.why)}</em>` : ''}</span><span>${sign(c.delta)}</span></li>`).join('')}
        ${lay.more ? `<li class="more">…and ${lay.more} more line${lay.more > 1 ? 's' : ''}</li>` : ''}</ul>`;
    }
    root.classList.toggle('collapsed', state.collapsed);
    $('.est-toggle').setAttribute('aria-expanded', String(!state.collapsed));
    $('.est-toggle').textContent = state.collapsed ? 'Show ▾' : 'Hide ▴';
    $('.est-total').textContent = usd.format(e.total);
    $('.est-sub').textContent = `${usd.format(e.total / e.finishedArea)} per finished sq ft · Phase ${e.phase}`;
    $('.est-split').innerHTML = PARTS
      .map((p) => `<span><i class="sw sw-${p}"></i>${PART_LABEL[p]} ${usd.format(e[p])}</span>`).join('');
    $('.est-warn').innerHTML = e.placeholders
      ? `<b>${e.placeholders}</b> of ${e.lines.filter((l) => l.total).length} lines use <b>placeholder prices</b> (marked *). Rough order of magnitude, not a quote.`
      : '';
    $('.est-warn').hidden = !e.placeholders;
    const nEdits = Object.keys(state.prices).length;
    if (nEdits) {
      const base = estimate(costs, take).total;
      const diff = e.total - base;
      $('.est-edits').innerHTML = `<div><b>${nEdits}</b> price${nEdits > 1 ? 's' : ''} edited in this browser
          (${diff >= 0 ? '+' : '−'}${usd.format(Math.abs(diff))} vs costs.json)</div>
        <div class="btns"><button data-act="download" title="A copy of costs.json with your prices in it">Download costs.json</button>
          <button data-act="reset">Reset all to file</button></div>`;
    } else $('.est-edits').innerHTML = '';
    $('.est-edits').hidden = !nEdits;
    root.querySelectorAll('.est-views button[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));

    if (state.view === 'compare') { $('.est-groups').innerHTML = compareHTML(); return; }
    const groups = state.view === 'division' ? e.byDivision : e.byRoom;
    const max = Math.max(...groups.map((g) => g.total), 1);
    $('.est-groups').innerHTML = groups.map((g) => {
      const lines = state.view === 'room' ? [...g.lines].sort((a, b) => b.total - a.total) : g.lines;
      const empty = !g.total;
      const edited = g.lines.some((l) => l.edited);
      return `<details data-name="${esc(g.name)}" ${state.open.has(g.name) ? 'open' : ''} class="${empty ? 'zero' : ''}">
        <summary>
          <span class="g-name">${esc(g.name)}${edited ? ' <i class="g-dot" title="has edited prices"></i>' : ''}</span>
          <span class="g-amt">${usd.format(g.total)}</span>
          <span class="g-bar"><i style="width:${(100 * g.total / max).toFixed(1)}%"></i></span>
        </summary>
        <ul>${lines.map(lineRow).join('')}</ul>
        ${empty && /phase 2/i.test(g.name) ? '<div class="g-note">Counts only in Phase 2 (switch Phase on the left).</div>' : ''}
      </details>`;
    }).join('');
  }

  recompute('load');
  draw();

  // Saving costs.json: swap the prices in place, no reload (your price edits stay on top)
  if (import.meta.hot) {
    import.meta.hot.accept('../config/costs.json', (mod) => {
      if (!mod) return;
      costs = mod.default;
      state.prices = prunePrices(state.prices);
      savePrices(state.prices);
      refresh(false, 'file');
    });
  }

  return {
    /** Follow the Phase toggle. */
    setPhase(ph) { if (ph === state.phase) return; state.phase = ph; recompute('phase'); draw(); },
    get result() { return result; },
    /** The house's walls moved (plans page drag): measure it again. */
    layoutChanged() { take = null; recompute('layout'); draw(); },
  };
}
