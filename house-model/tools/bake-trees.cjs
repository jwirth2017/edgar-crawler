// Turns EZ-Tree presets (MIT, github.com/dgreenheck/ez-tree) into small geometry files the app loads.
// Usage: node tools/bake-trees.cjs <folder holding ez-tree's build/ez-tree.es.js as ez.js>
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ez = path.resolve(process.argv[2]);
const three = path.resolve(__dirname, '../node_modules/three/build');
const out = path.resolve(__dirname, '../public/nature');
const JOBS = {
  'oak-a': ['Oak Large', 11, 1], 'oak-b': ['Oak Medium', 23, 1], 'oak-c': ['Oak Large', 57, 1], 'ash-a': ['Ash Large', 7, 1],
  'oak-far': ['Oak Small', 5, 1], 'shrub-a': ['Bush 1', 3, 1], 'shrub-b': ['Bush 2', 9, 1],
};
(async () => {
  const srv = http.createServer((q, r) => {
    if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end('<script type="importmap">{"imports":{"three":"/t/three.module.js"}}</script>'); }
    const f = q.url.startsWith('/t/') ? path.join(three, q.url.slice(3)) : path.join(ez, q.url.slice(1));
    r.setHeader('content-type', 'text/javascript'); fs.createReadStream(f).on('error', () => r.end()).pipe(r);
  }).listen(4190);
  const b = await chromium.launch(); const p = await b.newPage(); p.on('pageerror', (e) => console.log(e.message)); await p.goto('http://localhost:4190/');
  for (const [name, [preset, seed]] of Object.entries(JOBS)) {
    const d = await p.evaluate(async ([preset, seed]) => {
      const { Tree } = await import('/ez.js');
      const t = new Tree(); t.loadPreset(preset); t.options.seed = seed; t.generate();
      const grab = (m) => ({ p: [...m.geometry.attributes.position.array], n: [...m.geometry.attributes.normal.array], u: [...m.geometry.attributes.uv.array], i: [...m.geometry.index.array] });
      return { b: grab(t.branchesMesh), l: grab(t.leavesMesh), bark: t.options.bark, leaves: { ...t.options.leaves } };
    }, [preset, seed]);
    const parts = []; const head = { parts: [] };
    for (const k of ['b', 'l']) {
      const g = d[k]; const n = g.p.length / 3;
      const lo = [0, 1, 2].map((a) => { let m = 1e9; for (let i = 0; i < n; i++) m = Math.min(m, g.p[i * 3 + a]); return m; });
      const hi = [0, 1, 2].map((a) => { let m = -1e9; for (let i = 0; i < n; i++) m = Math.max(m, g.p[i * 3 + a]); return m; });
      const P = new Uint16Array(n * 4), N = new Int8Array(n * 4), U = new Uint16Array(n * 2), I = new Uint32Array(g.i);
      let um = 1; for (const v of g.u) um = Math.max(um, Math.abs(v));
      for (let i = 0; i < n; i++) {
        for (let a = 0; a < 3; a++) { P[i * 4 + a] = Math.round(((g.p[i * 3 + a] - lo[a]) / (hi[a] - lo[a])) * 65535); N[i * 4 + a] = Math.round(g.n[i * 3 + a] * 127); }
        U[i * 2] = Math.round((g.u[i * 2] / um) * 65535); U[i * 2 + 1] = Math.round((g.u[i * 2 + 1] / um) * 65535);
      }
      head.parts.push({ verts: n, idx: I.length, lo, hi, um }); parts.push(P, N, U, I);
    }
    let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]);
    const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
    const buf = Buffer.concat([len, h, ...parts.map((x) => Buffer.from(x.buffer))]);
    fs.writeFileSync(path.join(out, name + '.bin'), buf);
    console.log(name, 'branch tris', d.b.i.length / 3, 'leaf tris', d.l.i.length / 3, Math.round(buf.length / 1024) + 'KB', 'box', head.parts[1].lo.map(Math.round), head.parts[1].hi.map(Math.round), JSON.stringify(d.leaves), JSON.stringify(d.bark));
  }
  await b.close(); srv.close();
})();
