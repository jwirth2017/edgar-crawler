// Roofs: gable, cross gable, shed (porch) and hip (deck cover), as thin metal
// slabs with seam-aligned UVs, plus gable-end siding and cedar timbers.
import * as THREE from 'three';
import { floors, exterior, site } from '../config/house.js';
import { W } from './builder.js';

const ROOF_T = 0.35;
const slab = (...a) => slabPoly(...a);

/** Planar polygon (3–4 points, plan coords [x, y, z]) as a slab: metal top, black underside + edges. */
export function slabPoly(B, group, topMat, edgeMat, pts, t = ROOF_T) {
  let P = pts.map(([x, y, z]) => W(x, y, z));
  let n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0])).normalize();
  if (n.y < 0) { P = P.reverse(); n.negate(); }
  const e1 = new THREE.Vector3().subVectors(P[1], P[0]).normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const Q = P.map((p) => p.clone().addScaledVector(n, -t));
  const tris = (pp) => pp.slice(2).map((_, i) => [0, i + 1, i + 2]);
  const mk = (verts, normal, uvFn) => {
    const pos = [];
    const nor = [];
    const uv = [];
    for (const v of verts) {
      pos.push(v.x, v.y, v.z);
      nor.push(normal.x, normal.y, normal.z);
      const [u, w] = uvFn(v);
      uv.push(u, w);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  };
  // texture "up" always runs up the slope from the low edge, so shingles lap the right way on every plane
  const low = P.reduce((a, b) => (b.y < a.y - 1e-6 ? b : a));
  const up = n.y < 0.9999 ? new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize() : e2;
  const across = new THREE.Vector3().crossVectors(up, n);
  const planeUV = (v) => [v.clone().sub(low).dot(across), v.clone().sub(low).dot(up)];
  const top = [];
  for (const [a, b, c] of tris(P)) top.push(P[a], P[b], P[c]);
  B.geom(group, topMat, mk(top, n, planeUV));
  const bot = [];
  for (const [a, b, c] of tris(Q)) bot.push(Q[a], Q[c], Q[b]);
  B.geom(group, edgeMat, mk(bot, n.clone().negate(), planeUV));
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    const en = new THREE.Vector3().subVectors(P[j], P[i]).cross(n).normalize();
    B.geom(group, edgeMat, mk([P[i], Q[i], Q[j], P[i], Q[j], P[j]], en, (v) => [v.x + v.z, v.y]));
  }
}

/** Triangle of wall (gable end) extruded `t` thick, in the plane x = at or y = at. */
function gableTriangle(B, group, mat, axis, at, a0, a1, zBase, zApex, t = 0.5) {
  // shape lies in local XY (x = along the wall, y = elevation), extruded along +Z.
  // For a wall on x = at, the along-wall coordinate is negated so that a
  // +90° turn about Y maps it onto plan y without mirroring the faces.
  const sgn = axis === 'y' ? 1 : -1;
  const shape = new THREE.Shape();
  const zLow = zBase - 0.45;               // laps the wall below, which stops just under the roof
  shape.moveTo(sgn * a0, zLow);
  shape.lineTo(sgn * a1, zLow);
  shape.lineTo(sgn * a1, zBase);
  shape.lineTo(sgn * (a0 + a1) / 2, zApex);
  shape.lineTo(sgn * a0, zBase);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  if (axis === 'y') {
    g.translate(0, 0, at - t / 2);            // world Z = plan y
  } else {
    g.rotateY(Math.PI / 2);                   // local z → world X, local -x → world Z
    g.translate(at - t / 2, 0, 0);
  }
  B.geom(group, mat, g);
}

const FOOTPRINTS = () => {
  const bw = exterior.breezeway;
  const g = exterior.garage;
  return {
    main: floors.upper.footprint[0],
    wing: floors.main.footprint[1],
    ...(bw ? { breezeway: { x: bw.x, y: bw.y, w: bw.w, d: bw.d } } : {}),
    ...(g && !g.place.angle ? { garage: g.footprint[0] } : {}),
  };
};

/** True if the edge of rect `id` on `side` touches another building. */
function abuts(id, r, side) {
  if (id === 'main') return false;
  const others = Object.entries(FOOTPRINTS()).filter(([k]) => k !== id).map(([, v]) => v);
  const E = 1e-6;
  return others.some((o) => {
    if (side === 'x0') return Math.abs(o.x + o.w - r.x) < E && o.y < r.y + r.d && o.y + o.d > r.y;
    if (side === 'x1') return Math.abs(o.x - (r.x + r.w)) < E && o.y < r.y + r.d && o.y + o.d > r.y;
    if (side === 'y0') return Math.abs(o.y + o.d - r.y) < E && o.x < r.x + r.w && o.x + o.w > r.x;
    return Math.abs(o.y - (r.y + r.d)) < E && o.x < r.x + r.w && o.x + o.w > r.x;
  });
}

function cedarTruss(B, M, axis, at, outSign, a0, a1, zBase, zApex, group = 'roof') {
  // collar tie + king post just proud of the gable face, knee braces at the eaves
  const span = a1 - a0;
  const slope = (zApex - zBase) / (span / 2);
  const zc = zBase + (zApex - zBase) * 0.42;
  const wAt = span - (2 * (zc - zBase)) / slope;
  const mid = (a0 + a1) / 2;
  const o0 = at + outSign * 0.3;
  const o1 = at + outSign * 0.75;
  const R = (lo, hi) => (axis === 'y' ? [lo, hi, Math.min(o0, o1), Math.max(o0, o1)] : [Math.min(o0, o1), Math.max(o0, o1), lo, hi]);
  B.box(group, M.cedar, ...R(mid - wAt / 2 + 0.4, mid + wAt / 2 - 0.4), zc - 0.25, zc + 0.25);
  B.box(group, M.cedar, ...R(mid - 0.25, mid + 0.25), zc, zApex - 0.9);
  for (const dir of [-1, 1]) {
    const ex = mid + dir * (span / 2 - 0.9);
    const m = new THREE.Matrix4();
    const ang = dir * Math.PI / 4;
    const pos = axis === 'y' ? W(ex, (o0 + o1) / 2, zBase - 0.9) : W((o0 + o1) / 2, ex, zBase - 0.9);
    if (axis === 'y') m.makeRotationZ(ang); else m.makeRotationX(-ang);
    m.setPosition(pos);
    B.boxM(group, M.cedar, axis === 'y' ? 2.6 : 0.4, 0.4, axis === 'y' ? 0.4 : 2.6, m);
  }
}

export function gableRoof(B, M, r, notch = null, group = 'roof') {
  const s = r.pitch / 12;
  const o = (side) => (abuts(r.id, r, side) ? 0 : r.overhang);
  const along = r.ridge;                         // 'x' or 'y'
  const [a0, a1, b0, b1] = along === 'x' ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
  const [oa0, oa1, ob0, ob1] = along === 'x' ? [o('x0'), o('x1'), o('y0'), o('y1')] : [o('y0'), o('y1'), o('x0'), o('x1')];
  const half = (b1 - b0) / 2;
  const bm = b0 + half;
  const zr = r.eave + half * s;
  const P = (a, b, z) => (along === 'x' ? [a, b, z] : [b, a, z]);
  // A cross gable (`notch` = its span along the ridge) interrupts the eaves:
  // there the plane starts at the wall line instead of the overhang, so the
  // gable wall runs down uninterrupted.
  const spans = notch ? [[a0 - oa0, notch[0], true], [notch[0], notch[1], false], [notch[1], a1 + oa1, true]] : [[a0 - oa0, a1 + oa1, true]];
  for (const [sa, sb, over] of spans) {
    const e0 = over ? ob0 : 0;
    const e1 = over ? ob1 : 0;
    slabPoly(B, group, M.roof, M.black, [P(sa, b0 - e0, r.eave - e0 * s), P(sb, b0 - e0, r.eave - e0 * s), P(sb, bm, zr), P(sa, bm, zr)]);
    slabPoly(B, group, M.roof, M.black, [P(sb, b1 + e1, r.eave - e1 * s), P(sa, b1 + e1, r.eave - e1 * s), P(sa, bm, zr), P(sb, bm, zr)]);
  }
  // ridge cap
  const cap = along === 'x' ? [a0 - oa0, a1 + oa1, bm - 0.35, bm + 0.35] : [bm - 0.35, bm + 0.35, a0 - oa0, a1 + oa1];
  B.box(group, M.black, ...cap, zr - 0.1, zr + 0.18);
  // gable-end walls
  if (r.id !== 'breezeway') {
    // gable-end walls, except an end that butts into another building (the roof dies into its wall)
    const ends = [[a0, along === 'x' ? 'x0' : 'y0'], [a1, along === 'x' ? 'x1' : 'y1']];
    for (const [end, side] of ends) if (!abuts(r.id, r, side)) gableTriangle(B, group, M.siding, along === 'x' ? 'x' : 'y', end, b0, b1, r.eave - 0.2, zr - 0.2);
  }
  return { a0, a1, b0, b1, zr, along };
}

/** Pool house roof (Phase 2): gable over building + porch, cedar truss at the porch end. */
export function buildPoolHouseRoof(B, M, ph, group) {
  const r = ph.roof;
  const g = gableRoof(B, M, r, null, group);
  // the porch is at whichever end of the ridge it sits on
  const p = ph.porch;
  const porchAtLow = r.ridge === 'x' ? p.x < ph.footprint[0].x : p.y < ph.footprint[0].y;
  cedarTruss(B, M, r.ridge === 'x' ? 'x' : 'y', porchAtLow ? g.a0 : g.a1, porchAtLow ? -1 : 1, g.b0, g.b1, r.eave, g.zr, group);
  // vaulted tongue-and-groove ceiling inside the enclosed part
  const s = r.pitch / 12;
  const zv = r.eave - 0.45;
  const f = ph.footprint[0];
  if (r.ridge === 'x') {
    const ym = r.y + r.d / 2;
    const zr = zv + (r.d / 2) * s;
    slabPoly(B, group, M.cedar, M.cedar, [[f.x + f.w, f.y, zv], [f.x, f.y, zv], [f.x, ym, zr], [f.x + f.w, ym, zr]], 0.08);
    slabPoly(B, group, M.cedar, M.cedar, [[f.x, f.y + f.d, zv], [f.x + f.w, f.y + f.d, zv], [f.x + f.w, ym, zr], [f.x, ym, zr]], 0.08);
  } else {
    const xm = r.x + r.w / 2;
    const zr = zv + (r.w / 2) * s;
    slabPoly(B, group, M.cedar, M.cedar, [[f.x, f.y, zv], [f.x, f.y + f.d, zv], [xm, f.y + f.d, zr], [xm, f.y, zr]], 0.08);
    slabPoly(B, group, M.cedar, M.cedar, [[f.x + f.w, f.y + f.d, zv], [f.x + f.w, f.y, zv], [xm, f.y, zr], [xm, f.y + f.d, zr]], 0.08);
  }
}


// ─── French-country manor pieces: hip roofs, cross gables, turret, chimneys ──

/** Cut a plan-coordinate polygon at x = `at`, keeping the side where (x - at) * keep ≥ 0. */
function clipX(pts, at, keep) {
  const out = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const da = (a[0] - at) * keep;
    const db = (b[0] - at) * keep;
    if (da >= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * t)); }
  });
  return out;
}

/** Hip roof over a rectangle: ridge along the long side, slopes on all four sides. */
export function hipRoof(B, M, r, group = 'roof') {
  const s = r.pitch / 12;
  const o = r.overhang ?? 1.5;
  const x0 = r.x - o, x1 = r.x + r.w + o, y0 = r.y - o, y1 = r.y + r.d + o;
  const E = r.eave - o * s;
  const W_ = x1 - x0, D_ = y1 - y0;
  const h = Math.min(W_, D_) / 2;
  const zr = E + h * s;
  // where the roof butts another building it stops at that wall instead of running on into the room behind it
  const slabPoly = (b, g, top, under, pts) => {
    let P = pts;
    if (abuts(r.id, r, 'x0')) P = clipX(P, r.x + 0.2, 1);
    if (abuts(r.id, r, 'x1')) P = clipX(P, r.x + r.w - 0.2, -1);
    if (P.length > 2) slab(b, g, top, under, P);
  };
  if (W_ >= D_) {
    const ym = (y0 + y1) / 2, ra = x0 + h, rb = x1 - h;
    slabPoly(B, group, M.roof, M.black, [[x0, y0, E], [x1, y0, E], [rb, ym, zr], [ra, ym, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x1, y1, E], [x0, y1, E], [ra, ym, zr], [rb, ym, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x0, y1, E], [x0, y0, E], [ra, ym, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x1, y0, E], [x1, y1, E], [rb, ym, zr]]);
    if (rb > ra) B.box(group, M.black, ra, rb, ym - 0.3, ym + 0.3, zr - 0.1, zr + 0.15);
  } else {
    const xm = (x0 + x1) / 2, ra = y0 + h, rb = y1 - h;
    slabPoly(B, group, M.roof, M.black, [[x0, y1, E], [x0, y0, E], [xm, ra, zr], [xm, rb, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x1, y0, E], [x1, y1, E], [xm, rb, zr], [xm, ra, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x0, y0, E], [x1, y0, E], [xm, ra, zr]]);
    slabPoly(B, group, M.roof, M.black, [[x1, y1, E], [x0, y1, E], [xm, rb, zr]]);
    if (rb > ra) B.box(group, M.black, xm - 0.3, xm + 0.3, ra, rb, zr - 0.1, zr + 0.15);
  }
  return zr;
}

/** Glass window with an arched head, in a wall plane y = at, centered on cx. */
function archWindow(B, M, group, at, cx, w, z0, z1, out) {
  const rad = w / 2;
  const shape = new THREE.Shape();
  shape.moveTo(cx - rad, z0);
  shape.lineTo(cx + rad, z0);
  shape.lineTo(cx + rad, z1 - rad);
  shape.absarc(cx, z1 - rad, rad, 0, Math.PI, false);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, at + out * 0.35 - 0.04);
  B.geom(group, M.glass, g);
  // mullions: verticals every ~2.4 ft, transoms every ~3.2 ft, limited to the arch outline
  const fw = 0.14;
  const yy = (a, b) => [a, b, at + out * 0.3, at + out * 0.42];
  const nV = Math.max(2, Math.round(w / 2.4));
  for (let i = 0; i <= nV; i++) {
    const x = cx - rad + (w * i) / nV;
    const dx = Math.abs(x - cx);
    const top = z1 - rad + Math.sqrt(Math.max(0, rad * rad - dx * dx));
    const [a, b, c, d] = yy(x - fw, x + fw);
    B.box(group, M.black, a, b, Math.min(c, d), Math.max(c, d), z0, top);
  }
  for (let z = z0; z <= z1 - rad + 1e-6; z += 3.2) {
    const [a, b, c, d] = yy(cx - rad, cx + rad);
    B.box(group, M.black, a, b, Math.min(c, d), Math.max(c, d), z - fw, z + fw);
  }
  // arch rib
  const rib = new THREE.Shape();
  rib.absarc(cx, z1 - rad, rad, 0, Math.PI, false);
  rib.absarc(cx, z1 - rad, rad - 0.3, Math.PI, 0, true);
  const rg = new THREE.ExtrudeGeometry(rib, { depth: 0.14, bevelEnabled: false, curveSegments: 24 });
  rg.translate(0, 0, at + out * 0.36 - 0.07);
  B.geom(group, M.black, rg);
}

/**
 * Cross gable on a front (dir +1, face y = main front) or rear (dir -1, face y = 0)
 * wall: ridge perpendicular to the wall, gable triangle on the face, slopes running
 * back into the hip roof behind. `project` pushes the face out past the wall (a
 * portico on stone piers).
 */
export function crossGable(B, M, r, group = 'roof') {
  const s = r.pitch / 12;
  const o = r.overhang ?? 1;
  const x0 = r.x0, x1 = r.x1, xm = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const zr = r.eave + half * s;
  const dir = r.dir;
  const face = r.wallY + dir * (r.project || 0);
  const yF = face + dir * o;
  const yB = r.wallY - dir * r.back;
  const E = r.eave - o * s;
  slabPoly(B, group, M.roof, M.black, [[x0 - o, yF, E], [x0 - o, yB, E], [xm, yB, zr], [xm, yF, zr]]);
  slabPoly(B, group, M.roof, M.black, [[x1 + o, yB, E], [x1 + o, yF, E], [xm, yF, zr], [xm, yB, zr]]);
  B.box(group, M.black, xm - 0.3, xm + 0.3, Math.min(yF, yB), Math.max(yF, yB), zr - 0.1, zr + 0.15);
  const mat = r.face === 'stone' ? M.stone : M.siding;
  const zBase = r.project ? r.eave - 1.2 : r.eave - 0.05;
  gableTriangle(B, group, mat, 'y', face + dir * 0.1, x0, x1, zBase, zr - 0.05, 0.6);
  // trim board under the rakes
  if (r.project) {
    // portico: stone piers at the outer corners, beam, and a coffered ceiling
    const pz0 = r.floor ?? -0.5;
    for (const px of [x0, x1 - 2]) B.box(group, M.stone, px, px + 2, Math.min(face, face - dir * 2), Math.max(face, face - dir * 2), pz0, r.eave - 1.2, { collide: true });
    B.box(group, M.stone, x0, x1, Math.min(face, face - dir * 1.6), Math.max(face, face - dir * 1.6), r.eave - 2.2, r.eave - 1.2);
    B.box(group, M.trimWhite, x0, x1, Math.min(r.wallY, face), Math.max(r.wallY, face), r.eave - 1.3, r.eave - 1.2);
  }
  if (r.window) {
    const w = r.window;
    if (w.arch) archWindow(B, M, group, face, w.cx ?? xm, w.w, w.z0, w.z1, dir);
    else {
      const t = [face + dir * 0.25, face + dir * 0.42];
      B.box(group, M.glass, (w.cx ?? xm) - w.w / 2, (w.cx ?? xm) + w.w / 2, Math.min(...t), Math.max(...t), w.z0, w.z1, { shadow: false });
      const n = Math.max(1, Math.round(w.w / 2));
      for (let i = 0; i <= n; i++) {
        const x = (w.cx ?? xm) - w.w / 2 + (w.w * i) / n;
        B.box(group, M.black, x - 0.12, x + 0.12, Math.min(...t), Math.max(...t) + 0.05, w.z0, w.z1);
      }
      for (const z of [w.z0, w.z1, (w.z0 + w.z1) / 2]) B.box(group, M.black, (w.cx ?? xm) - w.w / 2, (w.cx ?? xm) + w.w / 2, Math.min(...t), Math.max(...t) + 0.05, z - 0.12, z + 0.12);
    }
  }
}

/** Octagonal turret against the rear wall: stone piers, two bands of glass, slate cone. */
export function turret(B, M, t, group = 'roof') {
  const n = 8;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (Math.PI * i) / n;          // the half facing away from the house (y < cy)
    pts.push([t.cx + t.r * Math.cos(a), t.cy + t.r * Math.sin(a)]);
  }
  const bands = t.bands || [[t.z0 + 1.2, t.z0 + 9], [t.z0 + 12.5, t.z1 - 1.2]];
  // walls belong to the floor they stand on, so the floor cutaway views show them
  const zU = floors.upper.floor;
  const quad = (ax, ay, bx, by, z0, z1, mat, th) => {
    const parts = t.interior ? [[z0, Math.min(z1, zU), 'main'], [Math.max(z0, zU), z1, 'upper']] : [[z0, z1, group]];
    for (const [a, b, g] of parts) if (b > a + 1e-3) slabPoly(B, g, mat, mat, [[ax, ay, a], [bx, by, a], [bx, by, b], [ax, ay, b]], th);
  };
  const pier = (x, y) => {
    const parts = t.interior ? [[t.z0, zU, 'main'], [zU, t.z1, 'upper']] : [[t.z0, t.z1, group]];
    for (const [a, b, g] of parts) B.box(g, M.stone, x - 0.35, x + 0.35, y - 0.35, y + 0.35, a, b);
  };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    let z = t.z0;
    for (const [g0, g1] of bands) {
      quad(ax, ay, bx, by, z, g0, M.stone, 0.4);
      quad(ax, ay, bx, by, g0, g1, M.glass, 0.05);
      z = g1;
    }
    quad(ax, ay, bx, by, z, t.z1, M.stone, 0.4);
    pier(ax, ay);
  }
  pier(pts[n][0], pts[n][1]);
  // cone: full octagon so it closes against the wall
  const apex = [t.cx, t.cy, t.z1 + t.roofH];
  const ro = t.r + 1;
  for (let i = 0; i < 2 * n; i++) {
    const a0 = (Math.PI * i) / n, a1 = (Math.PI * (i + 1)) / n;
    slabPoly(B, group, M.roof, t.interior ? M.drywall : M.black, [[t.cx + ro * Math.cos(a0), t.cy + ro * Math.sin(a0), t.z1 - 0.6], [t.cx + ro * Math.cos(a1), t.cy + ro * Math.sin(a1), t.z1 - 0.6], apex]);
  }
  B.box(group, M.black, t.cx - 0.15, t.cx + 0.15, t.cy - 0.15, t.cy + 0.15, apex[2], apex[2] + 2.5);
  if (!t.interior) return;
  // inside: the turret is part of the dining room — oak floor at the main level, walkable,
  // glass you can't walk through, and a plaster cone ceiling overhead
  const fl = 0;
  for (let i = 0; i < n; i++) {
    slabPoly(B, 'main', M.oakLVP, M.drywall, [[t.cx, t.cy, fl], [pts[i][0], pts[i][1], fl], [pts[i + 1][0], pts[i + 1][1], fl]], 0.15);
  }
  const apo = t.r * Math.cos(Math.PI / (2 * n));
  B.surface(t.cx - t.r, t.cx + t.r, t.cy - t.r, t.cy, (x, y) => (Math.hypot(x - t.cx, y - t.cy) <= apo ? fl : -Infinity), 'turret');
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    for (let k = 0; k <= 4; k++) {
      const x = ax + ((bx - ax) * k) / 4, y = ay + ((by - ay) * k) / 4;
      B.collider(x - 0.35, x + 0.35, y - 0.35, y + 0.35, fl, fl + 8);
    }
  }
  // window seat / sill ledge at the base of the lower glass band, inside
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const k = 0.88;
    const [cx2, cy2] = [t.cx + (ax - t.cx) * k, t.cy + (ay - t.cy) * k];
    const [dx2, dy2] = [t.cx + (bx - t.cx) * k, t.cy + (by - t.cy) * k];
    slabPoly(B, 'main', M.trimWhite, M.trimWhite, [[ax, ay, fl + 1.2], [bx, by, fl + 1.2], [dx2, dy2, fl + 1.2], [cx2, cy2, fl + 1.2]], 0.12);
  }
}

/** Juliet balconies: stone slab on corbels with a black iron rail. */
export function balconies(B, M, list, zFloor, group = 'roof') {
  for (const b of list || []) {
    const y0 = b.y, y1 = b.y + b.d;
    B.box(group, M.stone, b.x0, b.x1, y0, y1, zFloor - 0.6, zFloor);
    for (const x of [b.x0 + 0.6, b.x1 - 1.4]) B.box(group, M.stone, x, x + 0.8, y0, y1 - 0.3, zFloor - 2.2, zFloor - 0.6);
    B.box(group, M.rail, b.x0 + 0.1, b.x1 - 0.1, y1 - 0.25, y1 - 0.1, zFloor + 3.2, zFloor + 3.35);
    for (const x of [b.x0 + 0.15, b.x1 - 0.3]) B.box(group, M.rail, x, x + 0.15, y0, y1 - 0.1, zFloor + 3.2, zFloor + 3.35);
    for (let x = b.x0 + 0.2; x < b.x1 - 0.1; x += 0.42) B.box(group, M.rail, x, x + 0.06, y1 - 0.22, y1 - 0.14, zFloor, zFloor + 3.2);
  }
}

/** Plain stone pieces: door surrounds, pilasters. */
export function surrounds(B, M, list, group = 'roof') {
  for (const r of list || []) B.box(group, M.stone, r.x0, r.x1, r.y0, r.y1, r.z0, r.z1);
}

/** Free-standing stone chimneys (beyond the fireplace flue the house builds itself). */
export function chimneys(B, M, list, group = 'roof') {
  for (const c of list || []) {
    B.box(group, M.stone, c.x, c.x + c.w, c.y, c.y + c.d, c.z0, c.top, { collide: true });
    B.box(group, M.stone, c.x - 0.4, c.x + c.w + 0.4, c.y - 0.4, c.y + c.d + 0.4, c.top - 1.4, c.top - 0.9);
    for (let i = 0; i < (c.pots || 2); i++) {
      const px = c.x + 0.6 + i * 1.5;
      B.box(group, M.terracotta || M.black, px, px + 0.8, c.y + c.d / 2 - 0.4, c.y + c.d / 2 + 0.4, c.top, c.top + 1.6);
    }
  }
}

export function buildRoofs(B, M) {
  for (const r of exterior.roofs) {
    if (r.type === 'hip') { hipRoof(B, M, r); continue; }
    if (r.type === 'xgable') { crossGable(B, M, r); continue; }
    if (r.type === 'gable') {
      const cross = exterior.roofs.find((c) => c.type === 'crossGable');
      const notch = r.id === 'main' && cross ? [cross.centerX - cross.width / 2, cross.centerX + cross.width / 2] : null;
      const g = gableRoof(B, M, r, notch);
      if (r.id === 'wing') cedarTruss(B, M, r.ridge === 'x' ? 'x' : 'y', g.a1, 1, g.b0, g.b1, r.eave, g.zr);
      if (r.id === 'breezeway') for (const [end, sign] of [[g.a0, -1], [g.a1, 1]]) cedarTruss(B, M, 'y', end, sign, g.b0, g.b1, r.eave, g.zr);
    } else if (r.type === 'crossGable') {
      const main = floors.upper.footprint[0];
      const s = r.pitch / 12;
      const x0 = r.centerX - r.width / 2;
      const x1 = r.centerX + r.width / 2;
      const zr = r.eave + (r.width / 2) * s;
      const y0 = main.y - r.overhang;
      const y1 = main.y + main.d + r.overhang;
      const oh = r.overhang;
      slabPoly(B, 'roof', M.roof, M.black, [[x0 - oh, y1, r.eave - oh * s], [x0 - oh, y0, r.eave - oh * s], [r.centerX, y0, zr], [r.centerX, y1, zr]]);
      slabPoly(B, 'roof', M.roof, M.black, [[x1 + oh, y0, r.eave - oh * s], [x1 + oh, y1, r.eave - oh * s], [r.centerX, y1, zr], [r.centerX, y0, zr]]);
      B.box('roof', M.black, r.centerX - 0.35, r.centerX + 0.35, y0, y1, zr - 0.1, zr + 0.18);
      for (const [end, sign] of [[main.y, -1], [main.y + main.d, 1]]) {
        gableTriangle(B, 'roof', M.siding, 'y', end, x0, x1, r.eave - 0.05, zr - 0.05);
        cedarTruss(B, M, 'y', end, sign, x0, x1, r.eave, zr);
      }
    }
  }
  if (!exterior.porch.noRoof) porchRoof(B, M);
  deckCover(B, M);
  if (exterior.turret) turret(B, M, exterior.turret);
  chimneys(B, M, exterior.chimneys);
  balconies(B, M, exterior.balconies, floors.upper.floor);
  surrounds(B, M, exterior.surrounds);
}

function porchRoof(B, M) {
  const p = exterior.porch;
  const oh = 1;
  const slope = (p.roofHigh - p.roofLow) / p.d;
  const yHi = p.y;
  const yLo = p.y + p.d + oh;
  const zLo = p.roofHigh - slope * (yLo - yHi);
  slabPoly(B, 'roof', M.roof, M.black, [[p.x - oh, yHi, p.roofHigh], [p.x + p.w + oh, yHi, p.roofHigh], [p.x + p.w + oh, yLo, zLo], [p.x - oh, yLo, zLo]]);
  // cedar ceiling under the porch roof
  slabPoly(B, 'roof', M.cedar, M.cedar, [[p.x, yHi, p.roofHigh - 0.5], [p.x + p.w, yHi, p.roofHigh - 0.5], [p.x + p.w, p.y + p.d, p.roofLow - 0.5], [p.x, p.y + p.d, p.roofLow - 0.5]], 0.1);
}

/** Hip roof over the covered part of the deck, tucked against the rear wall. */
function deckCover(B, M) {
  const c = exterior.deck.cover;
  if (!c) return;
  const oh = 1;
  const x0 = c.x - oh;
  const x1 = c.x + c.w + oh;
  const y0 = c.y - oh;
  const y1 = c.y + c.d;                    // the rear wall
  const E = exterior.deck.floor + c.eave - oh * (c.pitch / 12);
  const s = c.pitch / 12;
  const hd = (x1 - x0) / 2;
  const zr = E + Math.min(hd, y1 - y0) * s;
  const xm = (x0 + x1) / 2;
  const yr = y0 + (zr - E) / s;            // where the side slopes meet the ridge
  slabPoly(B, 'roof', M.roof, M.black, [[x0, y0, E], [x1, y0, E], [xm, yr, zr]]);
  slabPoly(B, 'roof', M.roof, M.black, [[x0, y1, E + (y1 - y0) * 0], [x0, y0, E], [xm, yr, zr], [xm, y1, zr]]);
  slabPoly(B, 'roof', M.roof, M.black, [[x1, y0, E], [x1, y1, E], [xm, y1, zr], [xm, yr, zr]]);
  // cedar ceiling under it
  B.box('roof', M.cedar, c.x, c.x + c.w, c.y, y1, E + 0.6, E + 0.7);
}

