// Estimate sidebar on the 3D page: big total, By division / By room, expandable
// groups with every cost line. Reads src/config/costs.json and measures the
// model with the takeoff; no Three.js here.
import costs from '../config/costs.json';
import { takeoff, QTY } from '../model/takeoff.js';
import { estimate } from '../model/estimate.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const num = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US');
const unitShort = { 'sq ft': 'sq ft', 'linear ft': 'lf', each: 'ea' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function mountEstimate(root, { phase = 1 } = {}) {
  const state = {
    phase,
    view: 'division',
    open: new Set(),                                  // expanded group names, kept across redraws
    collapsed: matchMedia('(max-width: 1100px)').matches,
  };
  let result = null;

  root.innerHTML = `
    <div class="est-head">
      <div class="cap">Construction estimate</div>
      <button class="est-toggle" aria-expanded="true" title="Hide / show the estimate"></button>
    </div>
    <div class="est-total"></div>
    <div class="est-sub"></div>
    <div class="est-body">
      <div class="est-split"></div>
      <div class="est-warn"></div>
      <div class="btns est-views" role="group" aria-label="Group the estimate">
        <button data-view="division" aria-pressed="true">By division</button>
        <button data-view="room">By room</button>
      </div>
      <div class="est-groups"></div>
      <div class="est-foot">Prices from <code>src/config/costs.json</code> · quantities measured from the model.</div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);

  $('.est-toggle').addEventListener('click', () => { state.collapsed = !state.collapsed; draw(); });
  root.querySelectorAll('.est-views button').forEach((b) => b.addEventListener('click', () => {
    state.view = b.dataset.view;
    state.open.clear();
    draw();
  }));
  $('.est-groups').addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.tagName !== 'DETAILS') return;
    if (d.open) state.open.add(d.dataset.name); else state.open.delete(d.dataset.name);
  }, true);

  function recompute() {
    result = estimate(costs, takeoff({ phase: state.phase }));
    window.__estimate = result;                       // for automated checks
  }

  function lineRow(l) {
    const zero = !l.qty;
    const unit = unitShort[l.unit] || l.unit;
    const qtyText = l.qtyKey === 'one' ? 'lump sum' : `${num(l.qty)} ${unit}`;
    const how = QTY[l.qtyKey] ? QTY[l.qtyKey][1] : l.qtyKey;
    return `<li class="${zero ? 'zero' : ''}" title="${esc(how)}${l.note ? ' · ' + esc(l.note) : ''}">
      <span class="li-item">${esc(l.item)}${l.placeholder ? '<sup title="placeholder price">*</sup>' : ''}</span>
      <span class="li-amt">${usd.format(l.total)}</span>
      <span class="li-calc">${qtyText} × ${usd.format(l.unitTotal).replace('.00', '')}${l.qtyKey === 'one' ? '' : '/' + unit}
        <span class="li-parts">M ${usd.format(l.unitPrice.material)} · L ${usd.format(l.unitPrice.labor)} · O ${usd.format(l.unitPrice.other)}</span></span>
    </li>`;
  }

  function draw() {
    const e = result;
    root.classList.toggle('collapsed', state.collapsed);
    $('.est-toggle').setAttribute('aria-expanded', String(!state.collapsed));
    $('.est-toggle').textContent = state.collapsed ? 'Show ▾' : 'Hide ▴';
    $('.est-total').textContent = usd.format(e.total);
    $('.est-sub').textContent = `${usd.format(e.total / e.finishedArea)} per finished sq ft · Phase ${e.phase}`;
    $('.est-split').innerHTML = ['material', 'labor', 'other']
      .map((p) => `<span><i class="sw sw-${p}"></i>${p[0].toUpperCase() + p.slice(1)} ${usd.format(e[p])}</span>`).join('');
    $('.est-warn').innerHTML = e.placeholders
      ? `<b>${e.placeholders}</b> of ${e.lines.filter((l) => l.total).length} lines use <b>placeholder prices</b> (marked *). Rough order of magnitude, not a quote.`
      : '';
    $('.est-warn').hidden = !e.placeholders;
    root.querySelectorAll('.est-views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));

    const groups = state.view === 'division' ? e.byDivision : e.byRoom;
    const max = Math.max(...groups.map((g) => g.total), 1);
    $('.est-groups').innerHTML = groups.map((g) => {
      const lines = state.view === 'room' ? [...g.lines].sort((a, b) => b.total - a.total) : g.lines;
      const empty = !g.total;
      return `<details data-name="${esc(g.name)}" ${state.open.has(g.name) ? 'open' : ''} class="${empty ? 'zero' : ''}">
        <summary>
          <span class="g-name">${esc(g.name)}</span>
          <span class="g-amt">${usd.format(g.total)}</span>
          <span class="g-bar"><i style="width:${(100 * g.total / max).toFixed(1)}%"></i></span>
        </summary>
        <ul>${lines.map(lineRow).join('')}</ul>
        ${empty && /phase 2/i.test(g.name) ? '<div class="g-note">Counts only in Phase 2 (switch Phase on the left).</div>' : ''}
      </details>`;
    }).join('');
  }

  recompute();
  draw();

  return {
    /** Follow the Phase toggle. */
    setPhase(ph) { state.phase = ph; recompute(); draw(); },
    get result() { return result; },
  };
}
