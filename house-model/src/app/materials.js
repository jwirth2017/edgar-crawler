// Procedural textures and shared materials. Textures are drawn on canvases at
// a known size in feet; geometry carries UVs in feet (see builder.js), so
// `repeat = 1 / tileFeet` keeps every surface at true scale.
import * as THREE from 'three';
import { phases, exterior } from '../config/house.js';
import { surface, rng } from './surfaces.js';
import { addWeather, addMacroTone, addGlassGlow, addWaves } from './shaders.js';

function canvasTexture(px, py, draw, tileFtX, tileFtY = tileFtX, srgb = true) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = py;
  const g = c.getContext('2d');
  draw(g, px, py);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / tileFtX, 1 / tileFtY);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tex = {
  // slate-look tile, 12 x 24
  slate: () => canvasTexture(256, 256, (g, w, h) => {
    const r = rng(23);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const off = (i % 2) * 0.5;
      for (const k of [-1, 0, 1]) {
        const t = 62 + r() * 18;
        g.fillStyle = `rgb(${t},${t + 3},${t + 6})`;
        g.fillRect(((j + off + k) * w) / 2 + 2, (i * h) / 4 + 2, w / 2 - 4, h / 4 - 4);
      }
    }
    for (let n = 0; n < 900; n++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 2, 1); }
  }, 4),
  sealed: () => canvasTexture(256, 256, (g, w, h) => {
    const r = rng(29);
    g.fillStyle = '#a7a59f';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const v = r() > 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${v},${v},${v},0.018)`;
      g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 40, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, w, 1);   // saw-cut control joints every 10 ft
    g.fillRect(0, 0, 1, h);
  }, 10),
  // 4 x 6 ft black rubber horse-stall mats
  stallMats: () => canvasTexture(256, 384, (g, w, h) => {
    const r = rng(31);
    g.fillStyle = '#1f2021';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.04})`; g.fillRect(r() * w, r() * h, 2, 2); }
    g.fillStyle = '#0b0b0c';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, 0, 3, h);
  }, 4, 6),
  // painted concrete block, 8 x 16
  block: () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#dcdad4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4c1b9';
    const rows = 6; // 6 x 8" = 4 ft tile
    for (let i = 0; i < rows; i++) {
      const y = (i * h) / rows;
      g.fillRect(0, y, w, 3);
      const off = (i % 2) * (w / 6);
      for (let k = 0; k < 4; k++) g.fillRect(off + (k * w) / 3, y, 3, h / rows);
    }
  }, 4),
  // bare drywall: taped joints every 4 ft, screw spots
  drywallBare: () => canvasTexture(256, 512, (g, w, h) => {
    const r = rng(37);
    g.fillStyle = '#d9d6cf';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ecebe6';
    g.fillRect(0, 0, 14, h);
    g.fillRect(0, h / 2 - 7, w, 14);
    g.fillStyle = 'rgba(120,120,110,0.35)';
    for (let x = 32; x < w; x += 64) for (let y = 16; y < h; y += 48) g.fillRect(x + r() * 2, y, 3, 3);
  }, 4, 8),
  shaker: () => canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.16)';
    g.lineWidth = 3;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
  }, 1.5, 2.5, false),
  quartz: () => canvasTexture(256, 256, (g, w, h) => {
    const r = rng(41);
    g.fillStyle = '#f4f3ef';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,150,150,0.25)';
    for (let i = 0; i < 6; i++) {
      g.lineWidth = 0.5 + r() * 1.5;
      g.beginPath();
      let x = r() * w;
      let y = 0;
      g.moveTo(x, y);
      while (y < h) { x += (r() - 0.5) * 40; y += 20 + r() * 20; g.lineTo(x, y); }
      g.stroke();
    }
  }, 4),
};

/** Picture for the sim and theater screens (mapped once across the whole screen). */
function screenTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 288;
  const g = c.getContext('2d');
  if (kind === 'golf') {
    const sky = g.createLinearGradient(0, 0, 0, 160);
    sky.addColorStop(0, '#6fa8dc');
    sky.addColorStop(1, '#cfe6f5');
    g.fillStyle = sky;
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#3d6b35';
    g.fillRect(0, 140, 512, 148);
    g.fillStyle = '#5d9a46';
    g.beginPath(); g.moveTo(200, 288); g.lineTo(312, 288); g.lineTo(266, 140); g.lineTo(246, 140); g.closePath(); g.fill();
    g.fillStyle = '#2f4f2a';
    for (let i = 0; i < 18; i++) { g.beginPath(); g.arc(i * 30 + 10, 140, 14 + (i % 3) * 5, Math.PI, 0); g.fill(); }
    g.fillStyle = '#fff';
    g.fillRect(255, 128, 2, 14);
    g.fillStyle = '#e33';
    g.fillRect(257, 128, 8, 5);
  } else {
    const grd = g.createLinearGradient(0, 0, 512, 288);
    grd.addColorStop(0, '#1c2a4a');
    grd.addColorStop(0.55, '#c0672e');
    grd.addColorStop(1, '#f2c26b');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 288);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.beginPath(); g.moveTo(0, 220); g.lineTo(140, 150); g.lineTo(260, 200); g.lineTo(380, 130); g.lineTo(512, 190); g.lineTo(512, 288); g.lineTo(0, 288); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.screen = true;
  return t;
}

const cache = {};
const texture = (name) => (cache[name] ||= tex[name]());

const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...opts });

export function makeMaterials() {
  const manor = exterior.style === 'manor';   // French-country manor: all stone, slate roof, stone terrace
  const M = {
    siding: manor ? std({ ...surface('ashlar'), roughness: 0.92 }) : std({ ...surface('siding'), roughness: 0.62 }),
    trimWhite: std({ color: '#f6f4ef', roughness: 0.7 }),
    drywall: std({ color: '#f1eee7', roughness: 0.95 }),
    stone: std({ ...surface(manor ? 'ashlar' : 'ledgestone'), roughness: 0.92 }),
    roof: manor ? std({ ...surface('slateRoof'), roughness: 0.72 })
      : std({ ...surface('seam'), roughness: 0.42, metalness: 0.35 }),
    black: std({ color: '#1b1c1e', roughness: 0.5, metalness: 0.3 }),
    cedar: std({ ...surface('cedar'), roughness: 0.7 }),
    linen: std({ color: '#cfc6b6', roughness: 1, side: THREE.DoubleSide, emissive: '#ffc07a', emissiveIntensity: 0 }),
    shadeFabric: std({ color: '#fff3df', roughness: 1, emissive: '#ffb066', emissiveIntensity: 0 }),
    art: std({ color: '#5d6b70', roughness: 0.9 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#8fa3ad', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.28,
      emissive: '#ffb45a', emissiveIntensity: 0, depthWrite: false,
    }),
    oak: std({ ...surface('oak'), roughness: 0.6 }),
    tile: std({ ...surface('tile'), roughness: 0.4 }),
    carpet: std({ ...surface('carpet'), roughness: 1 }),
    concrete: std({ ...surface('concrete'), roughness: 0.95 }),
    deck: manor ? std({ ...surface('terrace'), roughness: 0.85 }) : std({ ...surface('deck'), roughness: 0.75 }),
    rubber: std({ color: '#2f3331', roughness: 1 }),
    garageDoor: std({ color: '#2b2d30', roughness: 0.5, metalness: 0.4 }),
    water: new THREE.MeshPhysicalMaterial({
      color: '#2f9fc4', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.82,
      clearcoat: 1, depthWrite: false,
    }),
    poolTile: std({ color: '#7fc6dc', roughness: 0.5 }),
    poolLounger: std({ color: '#f7f6f2', roughness: 0.35 }),
    // furniture
    fabric: std({ color: '#d8d2c6', roughness: 1 }),
    leather: std({ color: '#7a4b2c', roughness: 0.6 }),
    wood: std({ color: '#7c5a3c', roughness: 0.6 }),
    cabinet: std({ color: '#f2f0ea', roughness: 0.6 }),
    island: std({ color: '#2b2e33', roughness: 0.5 }),
    counterTop: std({ color: '#efede8', roughness: 0.3 }),
    bedding: std({ color: '#fbfaf7', roughness: 1 }),
    steel: std({ color: '#b9bcc0', roughness: 0.35, metalness: 0.8 }),
    screen: std({ color: '#fafafa', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.05 }),
    turf: std({ color: '#3f7d3a', roughness: 1 }),
    car: std({ color: '#5b6670', roughness: 0.35, metalness: 0.6 }),
    porcelain: std({ color: '#ffffff', roughness: 0.25 }),
    tv: std({ color: '#0e0f11', roughness: 0.3, metalness: 0.2 }),
    rail: std({ color: '#141516', roughness: 0.4, metalness: 0.6 }),
    // stone trim, dark metalwork and roof-edge parts for the manor
    limestone: std({ ...surface('concrete'), color: '#e9e1d0', roughness: 0.85 }),
    bronze: std({ color: '#2d2723', roughness: 0.45, metalness: 0.55 }),
    trimDark: std({ color: '#2f2a26', roughness: 0.7 }),
    slateCap: std({ color: '#585c63', roughness: 0.75 }),
    brass: std({ color: '#a5814a', roughness: 0.3, metalness: 1 }),
    terracotta: std({ color: '#a5643f', roughness: 0.9 }),
    lantern: std({ color: '#f3e3c0', roughness: 0.4, emissive: '#ffc070', emissiveIntensity: 0 }),
    matTurf: std({ color: '#7fbf5a', roughness: 1 }),
    marker: std({ color: '#e9e4d6', roughness: 0.6 }),
    markerCap: std({ color: '#2f6fb2', roughness: 0.5, emissive: '#2f6fb2', emissiveIntensity: 0.25 }),
    screenGolf: new THREE.MeshBasicMaterial({ map: screenTexture('golf') }),
    screenMovie: new THREE.MeshBasicMaterial({ map: screenTexture('movie') }),
  };
  // finish-level materials (names used in config.finishLevels)
  Object.assign(M, {
    oakLVP: std({ ...surface('oakLVP'), roughness: 0.55 }),
    lvpGray: std({ ...surface('lvpGray'), roughness: 0.55 }),
    slateTile: std({ map: texture('slate'), roughness: 0.6 }),
    sealedConcrete: std({ map: texture('sealed'), roughness: 0.45, metalness: 0.05 }),
    stallMats: std({ map: texture('stallMats'), roughness: 0.95 }),
    paintedBlock: std({ map: texture('block'), roughness: 0.9 }),
    bareDrywall: std({ map: texture('drywallBare'), roughness: 1 }),
    shakerWhite: std({ map: texture('shaker'), roughness: 0.55 }),
    cabinetWhite: std({ color: '#f4f3ef', roughness: 0.6 }),
    navy: std({ color: '#1f2d47', roughness: 0.5, map: texture('shaker') }),
    quartzWhite: std({ map: texture('quartz'), roughness: 0.25 }),
    laminateWhite: std({ color: '#ebe9e3', roughness: 0.5 }),
    matteBlack: std({ color: '#161718', roughness: 0.8, metalness: 0.2 }),
    chrome: std({ color: '#d4d7da', roughness: 0.15, metalness: 1 }),
    fiberglass: std({ color: '#fbfbf8', roughness: 0.3 }),
    acrylic: std({ color: '#ffffff', roughness: 0.2 }),
    // Phase 2 theater: dark carpet, charcoal fabric acoustic panels, dark ceiling
    theaterCarpet: std({ ...surface('carpet'), color: '#4a4048', roughness: 1 }),
    acoustic: std({ color: '#2c2b31', roughness: 1 }),
    acousticCeiling: std({ color: '#1d1c21', roughness: 1 }),
    duct: std({ color: '#c9ccce', roughness: 0.45, metalness: 0.25 }),
    eBox: std({ color: '#2b5fae', roughness: 0.6 }),
    wire: std({ color: '#e4c24a', roughness: 0.6 }),
  });
  M.navy.color.set('#2a3d60');
  // break up tiling across big faces, and give glass and water their reflections
  if (manor) for (const m of new Set([M.stone, M.siding])) { addWeather(m, -1.5); m.normalScale.setScalar(1.35); }
  for (const m of new Set([M.stone, M.siding, M.roof, M.deck, M.concrete])) addMacroTone(m, m === M.siding && !manor ? 0.05 : 0.2);
  addGlassGlow(M.glass);
  addWaves(M.water);
  M.get = (name) => {
    if (!M[name]) throw new Error(`unknown material "${name}" in config`);
    return M[name];
  };
  return M;
}

let paint = null;
/** Painted ground color [r, g, b] at a plan point (null off the drawing). */
export function groundPaint(x, y) {
  if (!paint) return null;
  const i = Math.floor((x - paint.x0) * paint.k);
  const j = Math.floor((y - paint.y0) * paint.k);
  if (i < 0 || j < 0 || i >= paint.w || j >= paint.h) return null;
  const o = (j * paint.w + i) * 4;
  return [paint.d[o], paint.d[o + 1], paint.d[o + 2]];
}

/** Top-down ground paint for the site, `ppf` pixels per foot. */
export function siteTexture(site, extent, ppf = 4, phase = 1) {
  const [x0, y0, x1, y1] = extent;
  const c = document.createElement('canvas');
  c.width = Math.round((x1 - x0) * ppf);
  c.height = Math.round((y1 - y0) * ppf);
  const g = c.getContext('2d');
  const R = (x, y, w, d, fill) => { g.fillStyle = fill; g.fillRect((x - x0) * ppf, (y - y0) * ppf, w * ppf, d * ppf); };
  const r = rng(21);
  // grass with mowing stripes and noise
  g.fillStyle = '#5f8a3c';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < c.width; i += 8 * ppf) {
    g.fillStyle = (i / (8 * ppf)) % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    g.fillRect(i, 0, 8 * ppf, c.height);
  }
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? 40 : 120},${90 + r() * 60},30,0.12)`;
    g.fillRect(r() * c.width, r() * c.height, 2, 2);
  }
  // road, driveway, motor court
  R(x0, site.road.y - site.road.width / 2, x1 - x0, site.road.width, '#47494b');
  R(x0, site.road.y - 0.4, x1 - x0, 0.8, '#d8c25a');
  const [[dx, dy0], [, dy1]] = site.driveway.path;
  R(dx - site.driveway.width / 2, dy1, site.driveway.width, dy0 - dy1 + site.road.width / 2, '#cfc8b8');
  // gravel motor court + drive under the breezeway arch
  for (const ct of [].concat(site.courtyard)) {
    if (ct.poly) {
      g.fillStyle = '#cfc8b8';
      g.beginPath();
      ct.poly.forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo']((px - x0) * ppf, (py - y0) * ppf));
      g.closePath();
      g.fill();
    } else R(ct.x, ct.y, ct.w, ct.d, '#cfc8b8');
  }
  { const bw = exterior.breezeway; if (bw) R(bw.x + (bw.archX ?? (bw.w - bw.archWidth) / 2), bw.y, bw.archWidth, bw.d, '#cfc8b8'); }
  // front walk from the porch steps to the driveway
  if (!site.circleDrive) R(-37, 49, 67, 4.5, '#cdc9bf');
  // circular drive: elliptical ring of concrete around a lawn island, plus extra paved links
  const cd = site.circleDrive;
  if (cd) {
    const E = (rx, ry, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse((cd.cx - x0) * ppf, (cd.cy - y0) * ppf, rx * ppf, ry * ppf, 0, 0, Math.PI * 2); g.fill(); };
    for (const l of cd.links || []) {
      g.fillStyle = '#d6d0c4';
      g.beginPath();
      l.forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo']((px - x0) * ppf, (py - y0) * ppf));
      g.closePath();
      g.fill();
    }
    E(cd.rx, cd.ry, '#d6d0c4');
    E(cd.rx - cd.width, cd.ry - cd.width, '#5f8a3c');
    E(cd.rx - cd.width - 0.6, cd.ry - cd.width - 0.6, '#4f7a33');   // mulch-edged island
    E(cd.rx - cd.width - 1.6, cd.ry - cd.width - 1.6, '#5f8a3c');
  }
  // pool deck (travertine-look pavers) — Phase 2 only; Phase 1 leaves it lawn
  const pd = site.poolDeck;
  if (phase === 2) {
  R(pd.x, pd.y, pd.w, pd.d, '#ddd0b6');
  g.strokeStyle = 'rgba(150,130,100,0.35)';
  g.lineWidth = 1;
  for (let x = pd.x; x <= pd.x + pd.w; x += 2) {
    g.beginPath(); g.moveTo((x - x0) * ppf, (pd.y - y0) * ppf); g.lineTo((x - x0) * ppf, (pd.y + pd.d - y0) * ppf); g.stroke();
  }
  for (let y = pd.y; y <= pd.y + pd.d; y += 2) {
    g.beginPath(); g.moveTo((pd.x - x0) * ppf, (y - y0) * ppf); g.lineTo((pd.x + pd.w - x0) * ppf, (y - y0) * ppf); g.stroke();
  }
  }
  // covered patio
  const cp = site.coveredPatio;
  R(cp.x, cp.y, cp.w, cp.d, '#c9c4b8');
  // concrete pavers with grass strips
  const pg = phases[phase].paverGrid;
  R(pg.x, pg.y, pg.w, pg.d, '#5f8a3c');
  const pitch = pg.paver + pg.grass;
  const nx = Math.floor((pg.w + pg.grass) / pitch);
  const ny = Math.floor((pg.d + pg.grass) / pitch);
  const ox = pg.x + (pg.w - (nx * pitch - pg.grass)) / 2;
  const oy = pg.y + (pg.d - (ny * pitch - pg.grass)) / 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) R(ox + i * pitch, oy + j * pitch, pg.paver, pg.paver, '#d3d0c8');
  // pool coping
  const p = phases[2].pool;
  if (phase === 2)
  R(p.x - 1.5, p.y - 1.5, p.w + 3, p.d + 3, '#efe9dc');
  if (phase === 1) {
    // small copy to look up what is lawn and what is paved
    const s = document.createElement('canvas');
    const k = 4;
    s.width = (x1 - x0) * k;
    s.height = (y1 - y0) * k;
    const sg = s.getContext('2d', { willReadFrequently: true });
    sg.drawImage(c, 0, 0, s.width, s.height);
    paint = { x0, y0, k, w: s.width, h: s.height, d: sg.getImageData(0, 0, s.width, s.height).data };
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
