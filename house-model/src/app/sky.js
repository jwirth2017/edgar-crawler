// The sky you see and the light it gives. Both use three's atmospheric Sky with
// clouds added. A second copy, without the sun's disc and with ground and a
// tree line, is baked into an environment map for reflections, and measured so
// the still-photo renderer can send skylight from wherever the sky is bright.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE } from './shaders.js';

const uniforms = {
  uCloud: { value: new THREE.Color(1, 1, 1) },
  uCloudShade: { value: new THREE.Color(0.6, 0.65, 0.72) },
  uGlow: { value: new THREE.Color(1, 0.6, 0.3) },
  uHorizon: { value: new THREE.Color(0.7, 0.78, 0.85) },
  uGround: { value: new THREE.Color(0.1, 0.13, 0.06) },
  uTrees: { value: new THREE.Color(0.03, 0.04, 0.02) },
  uGain: { value: 1 },
  uPhoto: { value: null },
  uPhotoMix: { value: 0 },      // how much of the photographed sky to use
  uPhotoTurn: { value: 0 },     // turns it so its sun sits where the real sun is
};

const CLOUDS = `
  uniform vec3 uCloud, uCloudShade, uGlow, uHorizon, uGround, uTrees; uniform float uGain, uPhotoMix, uPhotoTurn; uniform sampler2D uPhoto;
  ${NOISE}
  float puffs(vec2 p) {
    vec2 w = vec2(fbmN(p * 0.8 + 2.0), fbmN(p * 0.8 + 11.0)) - 0.5;
    p += w * 0.9;
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 6; i++) { s += a * vNoise(p); p = mat2(1.62, 1.2, -1.2, 1.62) * p; a *= 0.5; }
    return s;
  }
  float streaks(vec2 p) {
    p = mat2(0.86, 0.5, -0.5, 0.86) * p;
    vec2 w = vec2(fbmN(p * 0.5), fbmN(p * 0.5 + 5.0)) - 0.5;
    p = p * vec2(0.55, 2.6) + w * 2.2;
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vNoise(p); p = p * vec2(2.0, 2.3) + 3.1; a *= 0.5; }
    return s;
  }`;

function makeSky(kind) {
  const sky = new Sky();
  const m = sky.material;
  m.uniforms.mieDirectionalG.value = 0.8;
  Object.assign(m.uniforms, uniforms);
  m.fragmentShader = m.fragmentShader
    .replace('uniform float mieDirectionalG;', `uniform float mieDirectionalG;\n${CLOUDS}`)
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `
      retColor = min(retColor, vec3(${kind === 'view' ? '14.0' : '5.0'})) * uGain;
      float el = direction.y;
      vec2 toSun = normalize(vSunDirection.xz + 1e-4);
      float near = pow(clamp(dot(normalize(direction.xz + 1e-5), toSun) * 0.5 + 0.5, 0.0, 1.0), 3.0);
      vec3 horizon = mix(uHorizon, uGlow, near * clamp(1.0 - vSunDirection.y * 3.0, 0.0, 1.0));
      retColor = mix(retColor, horizon, exp(-max(el, 0.0) * 10.0) * 0.8);
      if (uPhotoMix > 0.0) {
        vec2 at = vec2((atan(direction.z, direction.x) - uPhotoTurn) / 6.2831853 + 0.5, clamp(asin(clamp(el, 0.0, 1.0)) / 1.5707963, 0.002, 0.998));
        vec3 ph = textureLod(uPhoto, at, 0.0).rgb;
        ph = ph * ph * ph * 16.0;
        retColor = mix(retColor, ph * mix(vec3(1.08, 1.0, 0.94), vec3(1.62, 0.95, 0.52), near * exp(-max(el, 0.0) * 2.2)), uPhotoMix);
      }
      if (el > 0.0 && uPhotoMix < 1.0) {
        vec3 clear = retColor;
        float low = clamp(1.0 - vSunDirection.y * 2.6, 0.0, 1.0);
        vec3 lit = mix(uCloud, uGlow * 1.5, low * (0.25 + 0.75 * near));
        vec2 q = direction.xz / (el + 0.10);
        float hi = smoothstep(0.42, 0.78, streaks(q * 0.62 + 4.0)) * smoothstep(0.03, 0.2, el);
        retColor = mix(retColor, mix(uCloudShade, lit, 0.75), hi * 0.55);
        vec2 p = direction.xz / (el + 0.16) * 0.95 + vec2(3.1, 1.7);
        float c = puffs(p);
        float cover = smoothstep(0.49, 0.66, c) * smoothstep(0.03, 0.2, el);
        float side = clamp((c - puffs(p + toSun * 0.16)) * 4.0 + 0.5, 0.0, 1.0);
        float edge = 1.0 - smoothstep(0.5, 0.8, c);
        retColor = mix(retColor, mix(uCloudShade, lit, clamp(side * 0.75 + edge * 0.45, 0.0, 1.0)), cover * 0.9);
        retColor = mix(retColor, clear, uPhotoMix);
      }
      ${kind === 'view' ? '' : `
      float ridge = 0.035 + 0.055 * fbmN(vec2(atan(direction.z, direction.x) * 7.0, 1.0)) + 0.02 * vNoise(vec2(atan(direction.z, direction.x) * 60.0, 4.0));
      retColor = mix(mix(retColor, uTrees, 0.85), retColor, smoothstep(ridge - 0.012, ridge + 0.012, el));
      retColor = mix(retColor, uGround, smoothstep(0.006, -0.02, el));`}
      gl_FragColor = vec4( retColor, 1.0 );`);
  if (kind !== 'view') m.fragmentShader = m.fragmentShader.replace('vSunE * 19000.0 * Fex', 'vec3(0.0)');
  if (kind === 'map') {
    // the whole sky unrolled onto a flat image, for measuring
    m.vertexShader = m.vertexShader.replace('varying vec3 vWorldPosition;', 'varying vec3 vWorldPosition;\nvarying vec2 vFlat;')
      .replace('gl_Position.z = gl_Position.w; // set z to camera.far', 'vFlat = uv; gl_Position = vec4(position.xy, 0.0, 1.0);');
    m.fragmentShader = m.fragmentShader.replace('varying vec3 vWorldPosition;', 'varying vec3 vWorldPosition;\nvarying vec2 vFlat;')
      .replace('vec3 direction = normalize( vWorldPosition - cameraPosition );', `float az = vFlat.x * 6.2831853; float ev = (vFlat.y - 0.5) * 3.14159265;
        vec3 direction = vec3(cos(az) * cos(ev), sin(ev), sin(az) * cos(ev));`);
    m.depthTest = false;
    m.side = THREE.DoubleSide;
  }
  return sky;
}

const MW = 128;
const MH = 64;

export function createSky(renderer, scene) {
  const view = makeSky('view');
  view.scale.setScalar(7000);
  scene.add(view);
  const envSky = makeSky('env');
  envSky.scale.setScalar(50);
  const envScene = new THREE.Scene();
  envScene.add(envSky);
  const map = makeSky('map');
  const quad = new FullScreenQuad(map.material);
  const mapRT = new THREE.WebGLRenderTarget(MW, MH, { type: THREE.FloatType, depthBuffer: false });
  const px = new Float32Array(MW * MH * 4);
  const cdf = new Float64Array(MW * MH);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let rt = null;
  let total = 1;
  const dir = new THREE.Vector3();
  const color = new THREE.Color();
  const S = {
    view, uniforms,
    light: new THREE.Color(1, 1, 1),        // skylight falling on open level ground
    groundLight: new THREE.Color(0, 0, 0),  // light coming back up off the ground
    fill: 0.05,
    set(name, v) { for (const s of [view, envSky, map]) { const u = s.material.uniforms[name]; if (v.isVector3) u.value.copy(v); else u.value = v; } },
    /** Re-light the scene from the current sky. `sunOnGround`: the sun's own light on level ground. */
    bake(sunOnGround) {
      const next = pmrem.fromScene(envScene, 0, 0.1, 200);
      scene.environment = next.texture;
      rt?.dispose();
      rt = next;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(mapRT);
      quad.render(renderer);
      renderer.setRenderTarget(was);
      renderer.readRenderTargetPixels(mapRT, 0, 0, MW, MH, px);
      total = 0;
      S.light.setRGB(0, 0, 0);
      for (let j = 0, k = 0; j < MH; j++) {
        const ev = ((j + 0.5) / MH - 0.5) * Math.PI;
        const dw = Math.cos(ev) * (Math.PI / MH) * (2 * Math.PI / MW);
        for (let i = 0; i < MW; i++, k++) {
          const [r, g, b] = [px[k * 4], px[k * 4 + 1], px[k * 4 + 2]];
          if (ev > 0) {
            total += (0.3 * r + 0.59 * g + 0.11 * b) * dw;
            const c = dw * Math.sin(ev);
            S.light.r += r * c; S.light.g += g * c; S.light.b += b * c;
          }
          cdf[k] = total;
        }
      }
      const up = S.light.clone().add(sunOnGround);
      S.groundLight.setRGB(up.r * 0.17, up.g * 0.17, up.b * 0.115);
      S.fill = 0.035 * (up.r + up.g + up.b) / 3;
    },
    sample(u, a, b) {
      const t = u * total;
      let lo = 0;
      let hi = cdf.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < t) lo = m + 1; else hi = m; }
      const j = Math.floor(lo / MW);
      const az = ((lo % MW) + a) / MW * Math.PI * 2;
      const ev = Math.max(0.015, ((j + b) / MH - 0.5) * Math.PI);
      dir.set(Math.cos(az) * Math.cos(ev), Math.sin(ev), Math.sin(az) * Math.cos(ev));
      const [r, g, bl] = [px[lo * 4], px[lo * 4 + 1], px[lo * 4 + 2]];
      const k = total / Math.max(1e-6, 0.3 * r + 0.59 * g + 0.11 * bl);
      color.setRGB(r * k, g * k, bl * k);
      return { dir, color };
    },
  };
  return S;
}
