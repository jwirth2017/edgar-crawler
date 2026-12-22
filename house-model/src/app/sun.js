// Solar position from latitude, date and (solar) time of day, plus the
// lighting it drives: sun light + shadows, sky, fill light, and evening glow.
import * as THREE from 'three';

const DEG = Math.PI / 180;

export function solarPosition(latitude, month, day, hour) {
  const N = Math.floor(275 * month / 9) - 2 * Math.floor((month + 9) / 12) + day - 30; // day of year
  const decl = 23.44 * DEG * Math.sin((2 * Math.PI * (284 + N)) / 365);
  const H = 15 * (hour - 12) * DEG;
  const phi = latitude * DEG;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  // azimuth clockwise from north
  let az = Math.atan2(-Math.cos(decl) * Math.sin(H), Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.cos(H) * Math.sin(phi));
  if (az < 0) az += 2 * Math.PI;
  // world: X = north, Y = up, Z = east
  const dir = new THREE.Vector3(Math.cos(az) * Math.cos(alt), Math.sin(alt), Math.sin(az) * Math.cos(alt));
  return { dir, altitude: alt / DEG, azimuth: az / DEG };
}

export function compassName(az) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(az / 45) % 8];
}

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const mix3 = (out, day, dusk, night, low, d) => out.copy(day).lerp(dusk, low).lerp(night, 1 - d);
const C = (r, g, b) => new THREE.Color(r, g, b);   // linear light values
const CLOUD = [C(1.25, 1.24, 1.22), C(1.3, 0.92, 0.7), C(0.05, 0.06, 0.1)];
const CLOUD_SHADE = [C(0.62, 0.69, 0.8), C(0.5, 0.48, 0.58), C(0.02, 0.026, 0.05)];
const HORIZON = [C(0.6, 0.73, 0.87), C(0.8, 0.68, 0.6), C(0.05, 0.07, 0.13)];
const GROUND = [C(0.13, 0.15, 0.09), C(0.1, 0.09, 0.06), C(0.006, 0.008, 0.01)];
const SUN_HIGH = C(1, 0.95, 0.87);
const SUN_LOW = C(1, 0.62, 0.34);
const SKYLIGHT = [new THREE.Color('#dfeaff'), new THREE.Color('#ffe2cc'), new THREE.Color('#7f93c8')];

export function applySun({ sun, hemi, ambient, sky, scene, M }, pos) {
  const { dir, altitude } = pos;
  const day = smooth(-7, 4, altitude);           // 0 at night → 1 in daylight
  const low = 1 - smooth(2, 20, altitude);       // warm near the horizon
  const target = sun.target.position;
  sun.position.copy(target).addScaledVector(dir, 600);
  sun.intensity = 4.4 * smooth(-1, 7, altitude);
  sun.color.copy(SUN_HIGH).lerp(SUN_LOW, low * 0.9);
  // sky: clear blue by day, warm at the horizon morning and evening
  sky.set('sunPosition', dir);
  sky.set('turbidity', 1.6 + 5 * low);
  sky.set('rayleigh', 0.9 + 1.5 * low);
  sky.set('mieCoefficient', 0.003 + 0.004 * low);
  const u = sky.uniforms;
  u.uGain.value = 0.35 + 0.55 * day;
  mix3(u.uCloud.value, ...CLOUD, low, day);
  mix3(u.uCloudShade.value, ...CLOUD_SHADE, low, day);
  mix3(u.uHorizon.value, ...HORIZON, low, day);
  mix3(u.uGround.value, ...GROUND, low, day);
  scene.fog.color.copy(u.uHorizon.value);
  sky.bake();
  mix3(hemi.color, ...SKYLIGHT, low, day);
  // windows and lanterns glow as the light fades
  const dusk = 1 - smooth(-3, 7, altitude);
  M.lantern.emissiveIntensity = 5 * dusk;
  M.screen.emissiveIntensity = 0.05 + 0.4 * dusk;
  return { day, dusk };
}

/** Balance daylight against the camera's position: indoors the sky's fill drops and room light takes over. */
export function applyExposure({ hemi, ambient, renderer, scene, M }, { day, dusk }, inside) {
  const k = 1 - inside;
  scene.environmentIntensity = 1 * k + 0.32 * inside;
  hemi.intensity = (0.25 + 0.15 * day) * k + (0.75 + 0.35 * day) * inside;
  ambient.intensity = 0.12 * k + (0.6 + 0.35 * day) * inside;
  ambient.color.set('#fff3e2');
  renderer.toneMappingExposure = (1.25 - 0.45 * day) * k + (0.95 - 0.1 * day) * inside;
  M.glass.emissiveIntensity = 1.1 * dusk * (k * 0.95 + 0.05);
}
