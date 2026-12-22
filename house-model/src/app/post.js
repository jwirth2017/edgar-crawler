// Final image: scene → soft contact shadows (ambient occlusion) → slight glow
// on bright spots → tone mapping. Steps itself down if the machine is slow.
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createPost(renderer, scene, camera, { touch }) {
  const maxRatio = Math.min(devicePixelRatio, touch ? 1.5 : 2);
  // best → lightest; phones start without the extra passes
  const levels = [
    { full: true, ratio: maxRatio },
    { full: true, ratio: Math.min(maxRatio, 1) },
    { full: false, ratio: Math.min(maxRatio, 1.5) },
    { full: false, ratio: Math.min(maxRatio, 1) },
  ];
  const floatOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  let level = touch || !floatOK ? 2 : 0;
  let P = null;

  function build() {
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture });
    const ping = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const ao = new GTAOPass(scene, camera, 4, 4);
    ao.setGBuffer(depthTexture);       // use the scene's own depth, so glass and ground cut-outs are respected
    ao.blendIntensity = 0.85;
    ao.updateGtaoMaterial({ radius: 1.7, distanceExponent: 1.5, thickness: 1.2, distanceFallOff: 1, scale: 1.15, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.16, 0.5, 1.1);
    const output = new OutputPass();
    output.renderToScreen = true;
    return { main, ping, ao, bloom, output };
  }
  function dispose() {
    if (!P) return;
    P.main.depthTexture.dispose();
    for (const k of Object.values(P)) k.dispose();
    P = null;
  }

  function resize() {
    const L = levels[level];
    renderer.setPixelRatio(L.ratio);
    renderer.setSize(innerWidth, innerHeight);
    if (!L.full) { dispose(); return; }
    P ||= build();
    const w = Math.round(innerWidth * L.ratio);
    const h = Math.round(innerHeight * L.ratio);
    P.main.setSize(w, h);
    P.ping.setSize(w, h);
    const half = L.ratio > 1.4 ? 2 : 1;       // on dense screens half size is still one sample per CSS pixel
    P.ao.setSize(Math.ceil(w / half), Math.ceil(h / half));
    P.bloom.setSize(w, h);
  }
  resize();

  let slow = 0;
  let seen = 0;
  return {
    get level() { return level; },
    resize,
    render() {
      if (!P) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(P.main);
      renderer.render(scene, camera);
      P.ao.render(renderer, P.ping, P.main);
      P.bloom.render(renderer, null, P.ping, 0, false);
      P.output.render(renderer, null, P.ping);
    },
    /** Feed frame times (s); after a sustained slow spell drop one level. */
    watch(dt) {
      if (dt > 0.5 || document.hidden) { slow = seen = 0; return; }
      seen++;
      slow += dt;
      if (seen < 60) return;
      if (slow / seen > 0.036 && level < levels.length - 1) { level++; resize(); }
      slow = seen = 0;
    },
  };
}
