// Solar position from latitude, date and (solar) time of day, plus the
// lighting it drives: sun light + shadows, sky, fill light, and evening glow.
import * as THREE from 'three';
import { grade } from './post.js';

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
const CLOUD = [C(1.5, 1.49, 1.46), C(1.15, 0.8, 0.62), C(0.05, 0.06, 0.1)];
const CLOUD_SHADE = [C(0.62, 0.69, 0.8), C(0.34, 0.33, 0.44), C(0.02, 0.026, 0.05)];
const GLOW = [C(1.3, 1.2, 1.05), C(1.75, 0.78, 0.3), C(0.07, 0.06, 0.1)];
const HORIZON = [C(0.6, 0.73, 0.87), C(0.62, 0.52, 0.52), C(0.05, 0.07, 0.13)];
const SKYLIGHT = [new THREE.Color('#dfeaff'), new THREE.Color('#ffe2cc'), new THREE.Color('#7f93c8')];

/** Sunlight after the air it passes through: strong and near-white overhead, weaker and golden near the horizon. */
function sunColor(altitude) {
  if (altitude <= -0.8) return C(0, 0, 0);
  const a = Math.max(0.3, altitude);
  const mass = 1 / (Math.sin(a * DEG) + 0.50572 * Math.pow(a + 6.07995, -1.6364));
  const k = Math.pow(mass, 0.678);
  const up = smooth(-0.8, 1.5, altitude) * 11;
  return C(Math.pow(0.8, k) / 1.1, Math.pow(0.725, k), Math.pow(0.63, k) * 1.14).multiplyScalar(up);
}

export function applySun({ sun, hemi, sky, scene, M }, pos) {
  const { dir, altitude } = pos;
  const day = smooth(-7, 3, altitude);           // 0 at night → 1 in daylight
  const low = 1 - smooth(3, 22, altitude);       // warm near the horizon
  const target = sun.target.position;
  sun.position.copy(target).addScaledVector(dir, 600);
  sun.color.copy(sunColor(altitude));
  sun.intensity = 1;
  // sky: clear blue by day, warm at the horizon morning and evening
  sky.set('sunPosition', dir);
  sky.set('turbidity', 1.6 + 4 * low);
  sky.set('rayleigh', 0.9 + 1.1 * low);
  sky.set('mieCoefficient', 0.003 + 0.003 * low);
  const u = sky.uniforms;
  u.uGain.value = 0.3 + 0.6 * day;
  mix3(u.uCloud.value, ...CLOUD, low, day);
  mix3(u.uCloudShade.value, ...CLOUD_SHADE, low, day);
  mix3(u.uGlow.value, ...GLOW, low, day);
  mix3(u.uHorizon.value, ...HORIZON, low, day);
  const flat = sun.color.clone().multiplyScalar(Math.max(0, dir.y));
  const sky0 = 1.7 * day + 0.12;
  u.uGround.value.setRGB((flat.r + sky0) * 0.045, (flat.g + sky0) * 0.055, (flat.b + sky0) * 0.028);
  u.uTrees.value.copy(u.uHorizon.value).multiplyScalar(0.12);
  scene.fog.color.copy(u.uHorizon.value).lerp(u.uGlow.value, 0.12 * low);
  if (u.uPhoto.value) {
    // photographed sky from an hour or so before sunset until the sun is gone (and the same after sunrise)
    u.uPhotoMix.value = (1 - smooth(9, 16, altitude)) * smooth(-5, -1, altitude);
    u.uPhotoTurn.value = Math.atan2(dir.z, dir.x);
    scene.fog.color.lerp(C(0.3, 0.27, 0.27), u.uPhotoMix.value);
  }
  sky.bake(flat);
  mix3(hemi.color, ...SKYLIGHT, low, day);
  grade.contrast.value = 0.45 + 0.3 * low * day;
  grade.warm.value.set(1 + 0.1 * low * day, 1, 1 - 0.12 * low * day);
  // windows and lanterns come on as the light fades
  const dusk = 1 - smooth(2, 13, altitude);
  M.lantern.emissiveIntensity = 9 * dusk;
  M.linen.emissiveIntensity = 0.16 * dusk;        // lamplight soaking through the cloth
  M.shadeFabric.emissiveIntensity = 0.3 + 5 * dusk;
  M.screen.emissiveIntensity = 0.05 + 0.4 * dusk;
  // meter for a wall in open light, the way a photographer would
  const e = (c) => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  const metered = e(sky.light) * 0.62 + e(sun.color) * 0.42 + e(sky.groundLight) * 0.5 + 0.12;
  return { day, dusk, low, metered };
}

/** Balance daylight against the camera's position: indoors the sky's fill drops and room light takes over. */
export function applyExposure({ hemi, ambient, renderer, scene, M }, { day, dusk, metered }, inside) {
  const k = 1 - inside;
  scene.environmentIntensity = 1 * k + 0.32 * inside;
  hemi.intensity = 0.1 * metered * k + (0.75 + 0.35 * day) * inside;
  ambient.intensity = 0.05 * metered * k + (0.6 + 0.35 * day) * inside;
  ambient.color.set('#fff3e2');
  renderer.toneMappingExposure = (2.3 / metered) * k + (0.95 - 0.1 * day) * inside;
  M.glass.emissiveIntensity = 1.1 * dusk * (k * 0.95 + 0.05);
}
