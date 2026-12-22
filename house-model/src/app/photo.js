// "Develops" a still picture while nothing moves. Every step draws the scene
// once more with the sun moved a hair within its own disc, one ray of skylight
// from a new part of the sky (with its own shadows), one house lamp, and the
// frame shifted by part of a pixel. Averaged together that gives real soft
// shadows, skylight that fades into corners and under eaves, lamp light that
// spills out of windows, and clean edges.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Shared switch: how much of the plain environment light reaches surfaces as diffuse light. */
export const envDiffuse = { value: 1 };

let turns = [];
/** Lamps in a shuffled order, so neighbors do not all light up together. */
const order = (m) => (turns.length === m ? turns : (turns = Array.from({ length: m }, (_, i) => i).sort((a, b) => ((a * 0.618034) % 1) - ((b * 0.618034) % 1))));
const halton = (i, b) => { let f = 1; let r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/** How far the camera's white balance pulls the skylight to neutral (0 = not at all). */
export const balance = { value: 0 };
export function createPhoto({ renderer, scene, camera, sun, sky, hemi, ambient, lamps, setMoving }) {
  const skyLight = new THREE.DirectionalLight('#fff', 0);
  skyLight.castShadow = true;
  skyLight.shadow.mapSize.set(2048, 2048);
  skyLight.shadow.camera.copy(sun.shadow.camera);
  skyLight.shadow.bias = -0.0006;
  skyLight.shadow.normalBias = 0.12;
  skyLight.target.position.copy(sun.target.position);
  let plants = null;
  const bulbs = Array.from({ length: 3 }, () => {
    const l = new THREE.PointLight('#fff', 0, 45, 2);
    l.castShadow = true;
    l.shadow.mapSize.set(256, 256);
    l.shadow.bias = -0.004;
    l.shadow.camera.near = 0.15;
    // shadows are drawn sun, sky, then lamps: leave the plants out from here on
    const update = l.shadow.updateMatrices;
    l.shadow.updateMatrices = function (...a) { if (plants) for (const o of plants) o.castShadow = false; return update.apply(this, a); };
    return l;
  });
  const extra = [skyLight, ...bulbs];
  const lit = (on) => extra.forEach((l) => { l.visible = on; });
  lit(false);                         // the live view never pays for these
  scene.add(skyLight.target, ...extra);

  // plants cast sun and sky shadows, but are skipped for the lamps: they cost the most and barely matter there
  const frame = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  let A = rt();
  let B = rt();
  const mix = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tNew: { value: null }, tOld: { value: null }, w: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tNew, tOld; uniform float w;
      void main() { vec3 c = texture2D(tNew, vUv).rgb; c = max(min(c, vec3(24.0)), vec3(0.0));
        gl_FragColor = vec4(w >= 1.0 ? c : mix(texture2D(tOld, vUv).rgb, c, w), 1.0); }`,
    depthTest: false, depthWrite: false,
  }));

  let n = 0;
  let fence = null;
  let began = 0;
  let batch = 1;
  const S = {
    get n() { return n; },
    get texture() { return A.texture; },
    reset() { n = 0; fence = null; },
    /** Has the graphics card finished the last batch? Keeps the page responsive and sizes the next batch. */
    ready() {
      if (!fence) return true;
      const gl = renderer.getContext();
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
      gl.deleteSync(fence);
      fence = null;
      // aim for batches of roughly 20-50 ms: quick to finish, and still quick to answer the mouse
      const ms = performance.now() - began;
      if (ms < 26) batch = Math.min(8, batch + 1); else if (ms > 55) batch = Math.max(1, Math.floor(batch / 2));
      return true;
    },
    get batch() { return batch; },
    begin() { began = performance.now(); },
    mark() { const gl = renderer.getContext(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); },
    /** Prepare the still's shaders in the background so the first picture does not stall. */
    warm() {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(frame);
      lit(true);
      const done = renderer.compileAsync(scene, camera);
      lit(false);
      renderer.setRenderTarget(was);
      return done;
    },
    setSize(w, h) { A.setSize(w, h); B.setSize(w, h); frame.setSize(w, h); n = 0; },
    /** One more exposure, folded into the average (the sub-pixel shifts do the edge smoothing). */
    step() {
      const target = frame;
      const i = n + 1;
      const keep = { sun: sun.position.clone(), hemi: hemi.intensity, hg: hemi.groundColor.clone(), hc: hemi.color.clone(), amb: ambient.intensity, env: envDiffuse.value, P: camera.projectionMatrix.clone(), PI: camera.projectionMatrixInverse.clone() };
      setMoving(false);
      // sun: a point somewhere on its disc (a little enlarged by haze)
      const d = sun.position.clone().sub(sun.target.position);
      const r = Math.sqrt(halton(i, 2)) * 0.011 * d.length();
      const a = halton(i, 3) * Math.PI * 2;
      const u = new THREE.Vector3(0, 1, 0).cross(d).normalize();
      const v = d.clone().cross(u).normalize();
      sun.position.addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r);
      // sky: one direction, picked in proportion to how bright that part of the sky is
      const s = sky.sample((halton(i, 5) + 0.37) % 1, halton(i, 7), halton(i, 11));
      skyLight.position.copy(skyLight.target.position).addScaledVector(s.dir, 600);
      // white balance: a camera set for the evening does not let shaded walls go blue
      { const g = 0.3 * s.color.r + 0.59 * s.color.g + 0.11 * s.color.b; const k = balance.value; skyLight.color.setRGB(s.color.r + (g - s.color.r) * k, s.color.g + (g - s.color.g) * k, s.color.b + (g - s.color.b) * k); }
      skyLight.intensity = 1;
      // light bounced up off the ground
      hemi.color.setRGB(0, 0, 0);
      hemi.groundColor.copy(sky.groundLight);
      hemi.intensity = 1;
      ambient.intensity = sky.fill;
      envDiffuse.value = 0;
      lit(true);
      // three lamps at a time, taking turns, standing in for all of them
      const L = lamps.list(camera.position);
      if (L.length && lamps.level() > 0) {
        const m = L.length;
        bulbs.forEach((l, k) => {
          const q = L[order(m)[((i - 1) * 3 + k) % m]];
          l.position.copy(q.p);
          l.color.copy(q.c);
          l.intensity = (q.i * m * lamps.level()) / 3;
        });
      } else bulbs.forEach((l) => { l.intensity = 0; });
      if (!plants) { plants = []; scene.traverse((o) => { if (o.isInstancedMesh && o.castShadow) plants.push(o); }); }
      renderer.shadowMap.needsUpdate = true;
      const jx = halton(i, 2) - 0.5;
      const jy = halton(i, 3) - 0.5;
      camera.projectionMatrix.elements[8] += (jx * 2) / target.width;
      camera.projectionMatrix.elements[9] += (jy * 2) / target.height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      for (const o of plants) o.castShadow = true;
      n = i;
      mix.material.uniforms.tNew.value = target.texture;
      mix.material.uniforms.tOld.value = A.texture;
      mix.material.uniforms.w.value = 1 / n;
      renderer.setRenderTarget(B);
      mix.render(renderer);
      [A, B] = [B, A];
      // put the live view's lighting back
      sun.position.copy(keep.sun);
      hemi.intensity = keep.hemi; hemi.color.copy(keep.hc); hemi.groundColor.copy(keep.hg);
      ambient.intensity = keep.amb; envDiffuse.value = keep.env;
      lit(false);
      camera.projectionMatrix.copy(keep.P); camera.projectionMatrixInverse.copy(keep.PI);
      setMoving(true);
      renderer.shadowMap.needsUpdate = true;
    },
  };
  return S;
}
