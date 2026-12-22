// Small additions to three's standard materials.
import * as THREE from 'three';

/** Shared clock for moving water. */
export const time = { value: 0 };

export const NOISE = /* glsl */`
  float nHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(nHash(i), nHash(i + vec2(1, 0)), f.x), mix(nHash(i + vec2(0, 1)), nHash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbmN(vec2 p) { return vNoise(p) * 0.5 + vNoise(p * 2.03 + 7.1) * 0.3 + vNoise(p * 4.1 + 3.7) * 0.2; }
`;

/** Chain a shader edit onto a material; `worldPos` adds a vWPos varying. */
export function patch(mat, key, edit) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    if (!sh.vertexShader.includes('vWPos')) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${NOISE}`);
    }
    edit(sh);
  };
  mat.customProgramCacheKey = () => `${prevKey}|${key}`;
}

/** Slow light/dark drift over a few feet, so a repeating texture does not read as a repeat. */
export function addMacroTone(mat, amount) {
  patch(mat, `macro${amount}`, (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 q = vec2(vWPos.x + vWPos.z * 0.73, vWPos.y * 1.1 + vWPos.z * 0.31);
        diffuseColor.rgb *= 1.0 + ${amount.toFixed(3)} * (fbmN(q * 0.21) + fbmN(q * 0.9 + 9.0) * 0.6 - 0.8); }`);
  });
}

/** Age on a stone wall: grain in each block, faint rain streaks, and soil splash near the ground. */
export function addWeather(mat, ground) {
  patch(mat, 'weather', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 q = vec2(vWPos.x + vWPos.z, vWPos.y);
        float fine = fbmN(q * vec2(11.0, 14.0)) - 0.5;
        float streak = fbmN(vec2(q.x * 2.6, q.y * 0.16)) - 0.5;
        float soil = 1.0 - smoothstep(0.0, 2.6, q.y - ${ground.toFixed(2)} + 1.6 * (fbmN(q * 0.9) - 0.5));
        diffuseColor.rgb *= 1.0 + 0.32 * fine + 0.26 * streak;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.56, 0.46), soil * 0.55); }`);
  });
}

/** Windows: a thin tint you see through, with full-strength reflections laid over it. */
/** What the panes mirror: a picture of the real sky and trees around the house (see reflect.js). */
export const mirror = { map: { value: null }, on: { value: 0 } };
export function addGlassGlow(mat) {
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  patch(mat, 'glass', (sh) => {
    sh.uniforms.uMirror = mirror.map;
    sh.uniforms.uMirrorOn = mirror.on;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform samplerCube uMirror;\nuniform float uMirrorOn;\nvoid main() {');
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float f = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 5.0);
        float glow = clamp(totalEmissiveRadiance.r, 0.0, 1.0);
        diffuseColor.a = clamp(0.12 + 0.75 * f + glow * 0.6, 0.0, 1.0);
        outgoingLight = totalSpecular + totalEmissiveRadiance * 0.6;
        if (uMirrorOn > 0.5) {
          // two sheets of glass, each pane hung a hair out of true and very slightly wavy
          vec3 v = normalize(cameraPosition - vWPos);
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          if (dot(n, v) < 0.0) n = -n;
          vec2 cell = floor(vec2(vWPos.x + vWPos.z, vWPos.y) / vec2(2.6, 3.1));
          n = normalize(n + 0.014 * (vec3(nHash(cell), nHash(cell + 7.0), nHash(cell + 3.0)) - 0.5)
            + 0.006 * (vec3(vNoise(vWPos.xy * 1.3 + vWPos.z), vNoise(vWPos.xy * 1.1 + 9.0), 0.5) - 0.5));
          float F = 0.21 + 0.79 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
          outgoingLight = textureCube(uMirror, reflect(-v, n)).rgb * F + reflectedLight.directSpecular + totalEmissiveRadiance * 0.6;
          diffuseColor.a = clamp(F + 0.05 + glow * 0.6, 0.0, 1.0);
        } }
      #include <opaque_fragment>`);
  });
}

/** Let the still-photo renderer trade the flat environment light for shadowed skylight, on every material. */
export function shareEnvLight(mat, amount) {
  if (!mat.isMeshStandardMaterial || mat.userData.envShared) return;
  mat.userData.envShared = true;
  const prev = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uEnvDiffuse = amount;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uEnvDiffuse;\nvoid main() {')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse )\n iblIrradiance *= uEnvDiffuse;\n#endif');
  };
  mat.customProgramCacheKey = () => `${key}|env`;
}

/** Pool water: drifting ripples and see-through that fades toward the horizon. */
export function addWaves(mat) {
  patch(mat, 'waves', (sh) => {
    sh.uniforms.uTime = time;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <normal_fragment_maps>', `
        { vec2 p = vWPos.xz * 0.9; float t = uTime * 0.6; const float e = 0.12;
          #define WH(q) (vNoise((q) + vec2(t, t * 0.6)) + 0.55 * vNoise((q) * 2.3 - vec2(t * 0.9, -t * 0.4)))
          float h0 = WH(p);
          vec3 wn = normalize(vec3(-(WH(p + vec2(e, 0)) - h0) / e * 0.055, 1.0, -(WH(p + vec2(0, e)) - h0) / e * 0.055));
          normal = normalize(mix(normal, (viewMatrix * vec4(wn, 0.0)).xyz, step(0.5, abs((vec4(normal, 0.0) * viewMatrix).y))));
        }`)
      .replace('#include <opaque_fragment>', `
        { float f = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
          diffuseColor.a = mix(diffuseColor.a, 0.97, f); }
        #include <opaque_fragment>`);
  });
}

export const LAWN = /* glsl */`
  // grass tone at a plan point: broad patches, clumps, then blades close up
  vec3 lawn(vec2 p, float dist, float stripes) {
    float broad = fbmN(p * 0.022);
    float clump = fbmN(p * 0.35 + 4.0);
    float blade = vNoise(p * vec2(9.0, 7.0)) * 0.6 + vNoise(p * vec2(23.0, 19.0)) * 0.4;
    vec3 a = vec3(0.070, 0.135, 0.030);
    vec3 b = vec3(0.150, 0.215, 0.058);
    vec3 c = mix(a, b, clamp(broad * 0.75 + clump * 0.45 - 0.08, 0.0, 1.0));
    c *= 1.0 + (blade - 0.5) * 0.75 * exp(-dist * 0.012);
    return c * (1.0 + stripes);
  }
`;
