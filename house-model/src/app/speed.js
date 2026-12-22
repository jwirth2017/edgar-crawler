// Speed check: frame rate while moving, the graphics card in use, and how long the finished picture takes.
const css = `#speed{position:fixed;left:292px;bottom:12px;z-index:30;width:290px;max-width:calc(100vw - 24px);background:#fff;color:#23262a;border:1px solid rgba(0,0,0,.14);border-radius:10px;padding:12px 14px;font:13px/1.45 system-ui,'Segoe UI',sans-serif}
#speed h2{font-size:14px;margin:0 0 6px;display:flex;justify-content:space-between}#speed h2 button{padding:0 8px}
#speed dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:0 0 8px}#speed dt{color:#666}#speed dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
#speed .ok{color:#1d6b34;font-weight:650}#speed .no{color:#a3341f;font-weight:650}#speed p{margin:6px 0}#speed .go{width:100%;padding:8px;font-weight:650}
#speed.min dl,#speed.min p,#speed.min .go{display:none}`;

export function mountSpeed({ renderer, post, GOOD, FINISHED, spin, home }) {
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const el = document.createElement('section');
  el.id = 'speed';
  el.innerHTML = `<h2>Speed check <button data-min aria-label="Shrink or open the speed check">–</button></h2>
    <dl><dt>Frames per second</dt><dd data-fps>–</dd><dt>Good picture</dt><dd data-good>–</dd><dt>Finished picture</dt><dd data-done>–</dd><dt>Picture progress</dt><dd data-n>–</dd><dt>Live detail</dt><dd data-lv>–</dd></dl>
    <p data-gpu></p><button class="go">Run the speed test</button><p data-msg>Takes up to 2½ minutes. Keep this tab in front and don't touch the mouse.</p>`;
  document.body.appendChild(el);
  const $ = (k) => el.querySelector(`[data-${k}]`);
  const put = (k, text, pass) => { const d = $(k); d.textContent = text; d.className = pass === undefined ? '' : pass ? 'ok' : 'no'; };
  $('min').onclick = () => el.classList.toggle('min');

  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER));
  const name = raw.replace(/^ANGLE \((.*)\)$/, '$1').split(',').map((s) => s.trim()).filter((s) => !/^(Intel|NVIDIA|AMD|Google.*)$/.test(s))[0]?.replace(/\s*\(0x[^)]*\)|\s*Direct3D.*$/g, '') || raw;
  const software = /swiftshader|basic render|llvmpipe|software/i.test(raw);
  const builtIn = /intel|radeon\(tm\) graphics|radeon graphics/i.test(raw) && !/arc\(tm\) [ab]\d/i.test(raw);
  $('gpu').innerHTML = '<b></b><br><span></span>';
  $('gpu').firstChild.textContent = `Graphics: ${name}`;
  $('gpu').lastChild.textContent = software ? 'No graphics card is being used. Turn on graphics acceleration in the browser settings.' : builtIn ? 'This is the graphics built into the processor. If the laptop also has an NVIDIA or AMD card, the browser is not using it.' : '';

  let frames = [];
  let stopAt = 0;
  let good = 0;
  let test = null;
  let shown = 0;
  const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
  $('msg').previousElementSibling.onclick = () => {
    home();
    spin(true);
    test = { t0: performance.now(), dts: [], phase: 'move' };
    put('good', '–'); put('done', '–');
    $('msg').textContent = 'Moving for 15 seconds…';
  };
  return {
    tick(dt, { moving, exposures }) {
      const now = performance.now();
      if (moving) {
        stopAt = now; good = 0;
        if (dt < 1) frames.push(dt);
        if (frames.length > 40) frames.shift();
        if (test?.phase === 'wait' && now - test.t1 > 8000) { test = null; $('msg').textContent = 'The view moved, so the test stopped. Press the button to run it again.'; }
      } else frames = [];
      if (test?.phase === 'move') {
        const t = now - test.t0;
        if (t > 3000) test.dts.push(dt);         // the first seconds let the detail settle
        if (t > 15000) {
          spin(false);
          const s = test.dts.sort((a, b) => a - b);
          test.fps = s.length / s.reduce((a, b) => a + b, 0);
          test.low = 1 / s[Math.floor(s.length * 0.95)];
          test.phase = 'wait'; test.t1 = now;
          $('msg').textContent = 'Now holding still while the picture develops…';
        }
      }
      if (exposures >= GOOD && !good) { good = now - stopAt; put('good', secs(good), good <= 15000); if (test) test.good = good; }
      if (exposures >= FINISHED && stopAt) {
        const d = now - stopAt;
        put('done', secs(d), d <= 120000);
        stopAt = 0;
        if (test?.phase === 'wait') {
          const [lw, lh, pw, ph] = post.size;
          $('msg').textContent = `RESULT · ${test.fps.toFixed(0)} fps average, ${test.low.toFixed(0)} in the slow moments · good picture ${secs(test.good)} · finished ${secs(d)} · detail ${post.level + 1} of ${post.levels} · live ${lw}×${lh}, picture ${pw}×${ph} · ${name}. Please send a screenshot of this box.`;
          put('fps', `${test.fps.toFixed(0)} (test)`, test.fps >= 45);
          test = null;
        }
      }
      if (now - shown < 300) return;
      shown = now;
      if (frames.length > 5) { const f = frames.length / frames.reduce((a, b) => a + b, 0); put('fps', f.toFixed(0), f >= 45); }
      put('n', exposures ? `${Math.round((100 * exposures) / FINISHED)}%` : moving ? 'moving' : 'starting');
      put('lv', `${post.level + 1} of ${post.levels} (1 is best)`);
    },
  };
}
