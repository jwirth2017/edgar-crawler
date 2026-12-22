// Per-pixel surfaces for the materials you see most: each one is painted as a
// color map plus a matching normal map made from the same relief (heights in
// feet), so stone, slate, siding and boards catch the light at true scale.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Smooth noise that repeats every `period` cells, so textures tile without a seam. */
function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, px, py, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const wrap = (v, p) => ((v % p) + p) % p;
  const x0 = wrap(xi, px);
  const x1 = wrap(xi + 1, px);
  const y0 = wrap(yi, py);
  const y1 = wrap(yi + 1, py);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** Two or three octaves over a 0..1 tile; `n` = cells across at the coarsest. */
const fbm = (u, v, nx, ny, seed, oct = 3) => {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * noise(u * nx, v * ny, nx, ny, seed + i); nx *= 2; ny *= 2; a *= 0.5; }
  return s / (1 - a * 2 || 1) * 0.5 + 0.25;
};

/** Paint `shade(u, v, out)` (out: r, g, b 0–255 and h = relief in feet) into color + normal maps. v runs up. */
function paint(px, py, tileX, tileY, shade) {
  const H = new Float32Array(px * py);
  const make = () => { const c = document.createElement('canvas'); c.width = px; c.height = py; return c; };
  const cc = make();
  const nc = make();
  const cg = cc.getContext('2d');
  const ng = nc.getContext('2d');
  const C = cg.createImageData(px, py);
  const N = ng.createImageData(px, py);
  const o = { r: 0, g: 0, b: 0, h: 0 };
  for (let j = 0, k = 0; j < py; j++) for (let i = 0; i < px; i++, k++) {
    shade((i + 0.5) / px, 1 - (j + 0.5) / py, o);
    C.data[k * 4] = o.r; C.data[k * 4 + 1] = o.g; C.data[k * 4 + 2] = o.b; C.data[k * 4 + 3] = 255;
    H[k] = o.h;
  }
  const sx = px / tileX / 2;
  const sy = py / tileY / 2;
  for (let j = 0, k = 0; j < py; j++) for (let i = 0; i < px; i++, k++) {
    const dx = (H[j * px + ((i + 1) % px)] - H[j * px + ((i + px - 1) % px)]) * sx;
    const dy = (H[((j + py - 1) % py) * px + i] - H[((j + 1) % py) * px + i]) * sy;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    N.data[k * 4] = 127.5 - 127.5 * dx * l; N.data[k * 4 + 1] = 127.5 - 127.5 * dy * l;
    N.data[k * 4 + 2] = 127.5 + 127.5 * l; N.data[k * 4 + 3] = 255;
  }
  cg.putImageData(C, 0, 0);
  ng.putImageData(N, 0, 0);
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tileX, 1 / tileY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(cc, true), normalMap: tex(nc, false) };
}

/** Coursed stone: rows of random-width blocks with rounded, chipped faces and recessed mortar. */
function masonry({ px, ft, seed, row, len, joint, relief, colors, mortar, grain = 14 }) {
  const r = rng(seed);
  const rows = [];
  const split = (total, lo, hi) => {
    const out = [];
    let s = 0;
    while (s < total) { const v = lo + r() * (hi - lo); out.push(v); s += v; }
    return out.map((v) => (v * total) / s);
  };
  let y = 0;
  for (const h of split(ft, ...row)) {
    const off = r() * ft;
    let x = off;
    const stones = [];
    for (const w of split(ft, ...len)) {
      const cuts = h > row[0] * 1.7 && r() < 0.35 ? [[y, y + h * 0.5], [y + h * 0.5, y + h]] : [[y, y + h]];
      for (const [a, b] of cuts) {
        const c = colors[Math.floor(r() * colors.length)];
        const t = (r() - 0.5) * 26;
        stones.push({ x, w, a, b, c: [c[0] + t, c[1] + t, c[2] + t], out: 0.55 + r() * 0.45, tx: (r() - 0.5) * 0.5, ty: (r() - 0.5) * 0.5 });
      }
      x += w;
    }
    rows.push({ y0: y, y1: y + h, stones });
    y += h;
  }
  return paint(px, px, ft, ft, (u, v, o) => {
    const wob = (fbm(u, v, 24, 24, seed + 5, 2) - 0.5) * joint * 2.2;
    const X = u * ft;
    const Y = v * ft;
    const R = rows.find((q) => Y < q.y1) || rows[rows.length - 1];
    let S = null;
    let lx = 0;
    for (const s of R.stones) {
      lx = X - s.x;
      if (lx < 0) lx += ft;
      if (lx >= ft) lx -= ft;
      if (lx < s.w && Y >= s.a && Y < s.b) { S = s; break; }
    }
    const fine = fbm(u, v, 90, 90, seed + 9, 2) - 0.5;
    if (!S) S = R.stones[0];
    const d = Math.min(lx, S.w - lx, Y - S.a, S.b - Y) + wob;
    const face = smooth(joint * 0.5, joint * 0.5 + 0.045, d);
    const patch = fbm(u, v, 14, 14, seed + 3) - 0.5;
    const edge = 1 - 0.16 * (1 - smooth(joint, joint + 0.12, d));
    for (const [k, i] of [['r', 0], ['g', 1], ['b', 2]]) {
      const st = (S.c[i] + patch * grain * 2.6 + fine * grain * 2) * edge;
      o[k] = mortar[i] * (0.94 + fine * 0.2) * (1 - face) + st * face;
    }
    const tilt = ((lx / S.w - 0.5) * S.tx + ((Y - S.a) / (S.b - S.a) - 0.5) * S.ty) * relief;
    o.h = face * (relief * S.out + tilt) + (patch * 0.5 + fine * 0.35) * relief * face;
  });
}

/** Slate shingles: each course laps the one below, so its butt edge stands proud and throws a line of shade. */
function shingles({ px, ft, rows, seed, colors, thick }) {
  const r = rng(seed);
  const expo = ft / rows;
  const course = Array.from({ length: rows }, () => {
    const n = Math.round(ft / 0.72);
    const raw = Array.from({ length: n }, () => 0.7 + r() * 0.6);
    const sum = raw.reduce((a, b) => a + b, 0);
    let x = r() * ft;
    return raw.map((q) => {
      const w = (q * ft) / sum;
      const c = colors[Math.floor(r() * colors.length)];
      const t = (r() - 0.5) * 22;
      const s = { x, w, c: c.map((k) => k + t), drop: r() * 0.03, up: r() * 0.4 };
      x += w;
      return s;
    });
  });
  return paint(px, px, ft, ft, (u, v, o) => {
    const Y = v * ft;
    const i = Math.min(rows - 1, Math.floor(Y / expo));
    const y = Y - i * expo;            // 0 at the butt edge, up the slope
    const X = u * ft;
    let S = course[i][0];
    let lx = 0;
    for (const s of course[i]) { lx = (X - s.x + ft * 2) % ft; if (lx < s.w) { S = s; break; } }
    const fine = fbm(u, v, 80, 80, seed + 2, 2) - 0.5;
    const cleft = fbm(u, v, 12, 40, seed + 4) - 0.5;
    const gap = smooth(0.008, 0.03, Math.min(lx, S.w - lx)) * smooth(S.drop, S.drop + 0.025, y + fine * 0.01);
    const shade = 0.55 + 0.45 * gap;
    const lit = 1 - 0.14 * smooth(expo * 0.6, expo, y);   // grime under the course above
    o.r = (S.c[0] + cleft * 34 + fine * 22) * shade * lit;
    o.g = (S.c[1] + cleft * 34 + fine * 22) * shade * lit;
    o.b = (S.c[2] + cleft * 34 + fine * 22) * shade * lit;
    o.h = gap * thick * (1.2 - y / expo + S.up) + cleft * 0.012 * gap;
  });
}

/** Boards running along u (or along v with `up`): grain, tone changes and small gaps. */
function boards({ px, py = px, ft, fy = ft, n, seed, tones, gap, grain, relief = 0.012, len = null, dark = 0.45 }) {
  const r = rng(seed);
  const rows = Array.from({ length: n }, () => {
    const off = r();
    const cut = len ? 0.35 + r() * 0.3 : 1;
    return { off, cut, c: [0, 1].map(() => { const c = tones[Math.floor(r() * tones.length)]; const t = (r() - 0.5) * 16; return c.map((k) => k + t); }), s: [Math.floor(r() * 99), Math.floor(r() * 99)] };
  });
  return paint(px, py, ft, fy, (u, v, o) => {
    const i = Math.min(n - 1, Math.floor(v * n));
    const R = rows[i];
    const y = (v * n - i) * (fy / n);
    const uu = (u + R.off) % 1;
    const k = uu < R.cut ? 0 : 1;
    const ex = len ? Math.min(uu, Math.abs(uu - R.cut), 1 - uu) * ft : 1;
    const e = smooth(gap * 0.4, gap, Math.min(y, fy / n - y)) * smooth(gap * 0.3, gap * 0.8, ex);
    const wav = noise(u * 5, v * n * 2, 5, n * 2, seed + R.s[k]) * 1.6;
    const g1 = noise(u * 6, v * n * 14 + wav * 2, 6, n * 14, seed + R.s[k]) - 0.5;
    const g2 = noise(u * 24, v * n * 40, 24, n * 40, seed + 7) - 0.5;
    const g = (g1 * 1.3 + g2 * 0.8) * grain;
    const m = dark + (1 - dark) * e;
    o.r = (R.c[k][0] + g) * m; o.g = (R.c[k][1] + g * 0.95) * m; o.b = (R.c[k][2] + g * 0.85) * m;
    o.h = e * relief + (g1 + g2) * relief * 0.1;
  });
}

/** Flat finishes (concrete, stucco, carpet, plaster): mottling plus a fine tooth. */
function plain({ px, ft, seed, color, mottle, grain, relief, fineN = 100 }) {
  return paint(px, px, ft, ft, (u, v, o) => {
    const m = (fbm(u, v, 5, 5, seed) - 0.5) * mottle;
    const f = fbm(u, v, fineN, fineN, seed + 4, 2) - 0.5;
    o.r = color[0] + m + f * grain; o.g = color[1] + m + f * grain; o.b = color[2] + m * 0.95 + f * grain;
    o.h = f * relief;
  });
}

/** Rectangular tile / pavers in running bond. `w` x `d` feet, grout recessed. */
function pavers({ px, py = px, ft, fy = ft, cols, rows, seed, color, vary, grout, joint, relief, mottle = 20, bond = 0.5 }) {
  const r = rng(seed);
  const tone = Array.from({ length: cols * rows }, () => (r() - 0.5) * vary);
  return paint(px, py, ft, fy, (u, v, o) => {
    const j = Math.min(rows - 1, Math.floor(v * rows));
    const uu = (u + (j % 2) * (bond / cols)) % 1;
    const i = Math.min(cols - 1, Math.floor(uu * cols));
    const lx = (uu * cols - i) * (ft / cols);
    const ly = (v * rows - j) * (fy / rows);
    const e = smooth(joint * 0.4, joint, Math.min(lx, ft / cols - lx, ly, fy / rows - ly));
    const m = (fbm(u, v, 7, 7, seed + 1) - 0.5) * mottle;
    const f = noise(u * 120, v * 120, 120, 120, seed + 2) - 0.5;
    const t = tone[j * cols + i] + m + f * mottle * 0.4;
    o.r = grout[0] * (1 - e) + (color[0] + t) * e;
    o.g = grout[1] * (1 - e) + (color[1] + t) * e;
    o.b = grout[2] * (1 - e) + (color[2] + t) * e;
    o.h = e * relief;
  });
}

const cache = {};
const defs = {
  ledgestone: () => masonry({ px: 1024, ft: 6, seed: 7, row: [0.22, 0.55], len: [0.5, 1.7], joint: 0.035, relief: 0.07,
    colors: [[196, 184, 162], [178, 166, 146], [206, 197, 180], [160, 150, 134], [188, 170, 142]], mortar: [120, 112, 98] }),
  ashlar: () => masonry({ px: 1024, ft: 7, seed: 9, row: [0.4, 0.9], len: [0.8, 2.3], joint: 0.055, relief: 0.1, grain: 20,
    colors: [[196, 186, 168], [181, 172, 156], [208, 199, 180], [188, 173, 148], [170, 164, 153], [199, 180, 150]], mortar: [139, 129, 111] }),
  slateRoof: () => shingles({ px: 1024, ft: 6, rows: 9, seed: 23, thick: 0.035,
    colors: [[104, 109, 117], [92, 97, 106], [116, 120, 125], [98, 104, 108], [109, 108, 112]] }),
  siding: () => paint(512, 64, 16 / 12, 1, (u, v, o) => {
    // board-and-batten: 2.5" battens every 16"
    const x = u * 16;
    const e = smooth(0, 0.22, x) * (1 - smooth(2.28, 2.5, x));
    const f = noise(u * 60, v * 6, 60, 6, 3) - 0.5;
    const near = 1 - 0.1 * (1 - smooth(0, 0.5, Math.min(Math.abs(x - 2.6), Math.abs(16.1 - x))));
    o.r = (243 + f * 5) * near; o.g = (241 + f * 5) * near; o.b = (234 + f * 5) * near;
    o.h = e * 0.055 + f * 0.0006;
  }),
  seam: () => paint(512, 32, 16 / 12, 1, (u, v, o) => {
    // standing seam: 1.5" ribs every 16", faint pencil ribs between
    const x = u * 16;
    const e = smooth(0, 0.2, x) * (1 - smooth(0.7, 0.9, x));
    const p = 0.004 * (Math.exp(-((x - 5.8) ** 2) * 6) + Math.exp(-((x - 11) ** 2) * 6));
    const t = 58 - 14 * (1 - smooth(0, 0.5, Math.abs(x - 1.1)));
    o.r = t; o.g = t + 2; o.b = t + 5;
    o.h = e * 0.07 + p;
  }),
  cedar: () => boards({ px: 512, py: 256, ft: 4, fy: 2, n: 4, seed: 3, tones: [[168, 112, 66], [156, 100, 58], [178, 122, 74]], gap: 0.012, grain: 46, relief: 0.01, dark: 0.7 }),
  deck: () => boards({ px: 1024, ft: 6, n: 13, seed: 9, tones: [[142, 112, 84], [132, 102, 76], [150, 121, 94]], gap: 0.03, grain: 30, relief: 0.03, len: true, dark: 0.25 }),
  oak: () => boards({ px: 1024, ft: 5.33, n: 8, seed: 11, tones: [[205, 172, 130], [194, 160, 118], [213, 182, 142]], gap: 0.01, grain: 30, relief: 0.004, len: true, dark: 0.55 }),
  oakLVP: () => boards({ px: 1024, ft: 6, n: 8, seed: 17, tones: [[210, 184, 148], [201, 174, 137], [218, 194, 160]], gap: 0.01, grain: 26, relief: 0.004, len: true, dark: 0.6 }),
  lvpGray: () => boards({ px: 512, ft: 5, n: 8, seed: 19, tones: [[172, 169, 163], [162, 159, 153], [181, 178, 172]], gap: 0.012, grain: 24, relief: 0.004, len: true, dark: 0.6 }),
  tile: () => pavers({ px: 512, py: 256, ft: 4, fy: 2, cols: 2, rows: 1, seed: 2, color: [229, 226, 220], vary: 8, grout: [190, 186, 178], joint: 0.02, relief: 0.006, mottle: 12 }),
  terrace: () => pavers({ px: 512, ft: 6, cols: 3, rows: 4, seed: 5, color: [205, 197, 180], vary: 22, grout: [150, 142, 126], joint: 0.035, relief: 0.02, mottle: 34 }),
  concrete: () => plain({ px: 512, ft: 8, seed: 13, color: [186, 182, 173], mottle: 26, grain: 16, relief: 0.004 }),
  carpet: () => plain({ px: 256, ft: 2, seed: 5, color: [201, 191, 175], mottle: 8, grain: 44, relief: 0.02, fineN: 64 }),
};

/** { map, normalMap } for a named surface (painted once, on first use). */
export const surface = (name) => (cache[name] ||= defs[name]());
