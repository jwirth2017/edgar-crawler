// The sky you see and the light it gives. Both use three's atmospheric Sky with
// clouds added; a second copy without the sun's disc is baked into an
// environment map, so every surface is lit by, and reflects, the actual sky.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { NOISE } from './shaders.js';

const uniforms = {
  uCloud: { value: new THREE.Color(1, 1, 1) },
  uCloudShade: { value: new THREE.Color(0.6, 0.65, 0.72) },
  uHorizon: { value: new THREE.Color(0.7, 0.78, 0.85) },
  uGround: { value: new THREE.Color(0.1, 0.13, 0.06) },
  uGain: { value: 1 },
};

function makeSky(forEnv) {
  const sky = new Sky();
  const m = sky.material;
  m.uniforms.mieDirectionalG.value = 0.8;
  Object.assign(m.uniforms, uniforms);
  m.fragmentShader = m.fragmentShader
    .replace('uniform float mieDirectionalG;', `uniform float mieDirectionalG;
      uniform vec3 uCloud, uCloudShade, uHorizon, uGround; uniform float uGain;
      ${NOISE}
      float clouds(vec2 p) { return fbmN(p) * 0.72 + vNoise(p * 8.3) * 0.16 + vNoise(p * 17.0) * 0.12; }`)
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `
      retColor = min(retColor, vec3(6.0)) * uGain;
      float el = direction.y;
      retColor = mix(retColor, uHorizon, exp(-max(el, 0.0) * 9.0) * 0.85);
      if (el > 0.0) {
        vec2 p = direction.xz / (el + 0.16) * 1.15 + vec2(3.1, 1.7);
        float c = clouds(p);
        float cover = smoothstep(0.50, 0.74, c) * smoothstep(0.02, 0.22, el);
        float lit = clamp((c - clouds(p + normalize(vSunDirection.xz + 1e-4) * 0.22)) * 2.6 + 0.62, 0.0, 1.0);
        retColor = mix(retColor, mix(uCloudShade, uCloud, lit), cover * 0.88);
      }
      ${forEnv ? 'retColor = mix(retColor, uGround, smoothstep(0.01, -0.06, el));' : ''}
      gl_FragColor = vec4( retColor, 1.0 );`);
  if (forEnv) m.fragmentShader = m.fragmentShader.replace('vSunE * 19000.0 * Fex', 'vec3(0.0)');
  return sky;
}

export function createSky(renderer, scene) {
  const sky = makeSky(false);
  sky.scale.setScalar(5000);
  scene.add(sky);
  const envSky = makeSky(true);
  envSky.scale.setScalar(50);
  const envScene = new THREE.Scene();
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let rt = null;
  return {
    sky, uniforms,
    set(name, v) { for (const s of [sky, envSky]) { const u = s.material.uniforms[name]; if (v.isVector3) u.value.copy(v); else u.value = v; } },
    /** Re-light the scene from the current sky. */
    bake() {
      const next = pmrem.fromScene(envScene, 0, 0.1, 200);
      scene.environment = next.texture;
      rt?.dispose();
      rt = next;
    },
  };
}
