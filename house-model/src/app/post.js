// Final image: scene → soft contact shadows (ambient occlusion) → slight glow
// on bright spots → tone mapping. Steps itself down if the machine is slow.
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Look of the final print; warmer and a little richer when the sun is low. */
export const grade = { contrast: { value: 0.42 }, warm: { value: new THREE.Vector3(1, 1, 1) } };

/** Exposure, film-like tone curve, a touch of contrast and color, slight lens vignette and grain. */
const finish = () => new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, tOther: { value: null }, uMix: { value: 0 }, uSeed: { value: 0 }, uAspect: { value: 1 }, uContrast: grade.contrast, uWarm: grade.warm },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tOther; uniform float uMix, uSeed, uAspect, uContrast; uniform vec3 uWarm;
    float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (uMix > 0.0) c = mix(c, texture2D(tOther, vUv).rgb, uMix);
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      c *= uWarm * (1.0 - 0.22 * dot(q, q));
      gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
      #include <tonemapping_fragment>
      c = pow(clamp(gl_FragColor.rgb, 0.0, 1.0), vec3(1.0 / 2.2));
      c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.16);
      c += (h(gl_FragCoord.xy + uSeed) - 0.5) * 0.016 * (1.0 - l * 0.6);
      gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(2.2)), 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
}));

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
  let photo = null;
  const copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, vUv); }' }));
  function show(texture, other, mix) {
    const u = P.output.material.uniforms;
    u.tDiffuse.value = texture; u.tOther.value = other; u.uMix.value = mix;
    renderer.setRenderTarget(null);
    P.output.render(renderer);
  }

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
    const live = ping.clone();
    return { main, ping, live, ao, bloom, output: finish() };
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
    P.live.setSize(w, h);
    photo?.setSize(w, h);
    P.output.material.uniforms.uAspect.value = w / h;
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
      P.ao.render(renderer, P.live, P.main);
      P.bloom.render(renderer, null, P.live, 0, false);
      show(P.live.texture, null, 0);
    },
    set photo(p) { photo = p; resize(); },
    get canDevelop() { return !!P; },
    /** Add one exposure to the still picture and show it, fading over from the live view. */
    develop(only = false) {
      photo.step();
      copy.material.uniforms.t.value = photo.texture;
      renderer.setRenderTarget(P.ping);
      copy.render(renderer);
      const s = P.bloom.strength;
      P.bloom.strength = s * 0.45;         // a clean lens for the still
      P.bloom.render(renderer, null, P.ping, 0, false);
      P.bloom.strength = s;
      const t = only ? 1 : Math.min(1, photo.n / 28);
      show(P.live.texture, P.ping.texture, t * t);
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
