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
  // Live view, best → lightest. The canvas and the still keep full sharpness whatever the live view drops to.
  const levels = touch
    ? [{ ratio: maxRatio }, { ratio: 1 }]
    : [{ ratio: Math.min(maxRatio, 1.5), ao: true, bloom: true }, { ratio: 1, ao: true, bloom: true }, { ratio: 1, bloom: true }, { ratio: 0.8 }, { ratio: 0.6 }];
  const floatOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const canPrint = !touch && floatOK;
  let level = 0;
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
  /** Sharpness of the finished picture: the screen's own, up to about 4 megapixels. */
  const printRatio = () => Math.min(maxRatio, Math.sqrt(4.2e6 / (innerWidth * innerHeight)));
  function sizeLive() {
    const r = Math.min(levels[level].ratio, printRatio());
    const w = Math.round(innerWidth * r);
    const h = Math.round(innerHeight * r);
    P.main.setSize(w, h);
    P.live.setSize(w, h);
    const half = r > 1.4 ? 2 : 1;             // on dense screens half size is still one sample per CSS pixel
    P.ao.setSize(Math.ceil(w / half), Math.ceil(h / half));
  }
  function resize() {
    if (!canPrint) { renderer.setPixelRatio(levels[level].ratio); renderer.setSize(innerWidth, innerHeight); return; }
    const r = printRatio();
    renderer.setPixelRatio(r);
    renderer.setSize(innerWidth, innerHeight);
    P ||= build();
    const w = Math.round(innerWidth * r);
    const h = Math.round(innerHeight * r);
    P.ping.setSize(w, h);
    photo?.setSize(w, h);
    P.output.material.uniforms.uAspect.value = w / h;
    P.bloom.setSize(innerWidth, innerHeight);
    sizeLive();
  }
  resize();

  let slow = 0;
  let long = 0;
  let seen = 0;
  return {
    get level() { return level; },
    resize,
    render() {
      if (!P) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(P.main);
      renderer.render(scene, camera);
      const L = levels[level];
      if (L.ao) P.ao.render(renderer, P.live, P.main);
      else { copy.material.uniforms.t.value = P.main.texture; renderer.setRenderTarget(P.live); copy.render(renderer); }
      if (L.bloom) P.bloom.render(renderer, null, P.live, 0, false);
      show(P.live.texture, null, 0);
    },
    set photo(p) { photo = p; resize(); },
    get canDevelop() { return !!P; },
    /** Add one exposure to the still picture and show it, fading over from the live view. */
    develop(only = false, times = 1) {
      for (let i = 0; i < times; i++) photo.step();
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
    get levels() { return levels.length; },
    get size() { return P ? [P.main.width, P.main.height, P.ping.width, P.ping.height] : null; },
    /** Feed frame times (s); after half a second below about 47 a second, drop one level. */
    watch(dt) {
      // one long frame is a hitch or a tab switch and says nothing about speed; several in a row do
      long = dt > 0.25 ? long + 1 : 0;
      if (document.hidden || dt > 5 || long === 1) { slow = 0; seen = 0; return; }
      seen++;
      if (seen <= 0) return;
      slow += dt;
      if (slow < 0.5 || (seen < 12 && slow < 1.5)) return;
      if (slow / seen > 0.0212 && level < levels.length - 1) { level++; if (P) sizeLive(); else resize(); seen = -4; } else seen = 0;
      slow = 0;
    },
  };
}
