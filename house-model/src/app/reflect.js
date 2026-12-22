// What the windows mirror: one all-round picture of the sky, trees and drive, taken from
// in front of the side of the house you are looking at. Taken only when the view has
// settled and something changed, so it costs nothing while you move.
import * as THREE from 'three';
import { floors } from '../config/house.js';
import { mirror } from './shaders.js';

export function createOutlook({ renderer, scene, trees, glass, hide }) {
  const rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cube = new THREE.CubeCamera(0.5, 8000, rt);
  const F = floors.main.footprint[0];
  let last = '';
  return {
    update(camera, version) {
      const front = camera.position.z > F.y + F.d / 2;
      const key = `${front}|${version}`;
      if (key === last) return;
      last = key;
      cube.position.set(F.x + F.w / 2, 9, front ? F.y + F.d + 6 : F.y - 6);
      const seen = [glass, ...hide].map((o) => [o, o.visible]);
      for (const [o] of seen) o.visible = false;
      trees.userData.update(camera, false, true);
      cube.update(renderer, scene);
      for (const [o, v] of seen) o.visible = v;
      trees.userData.update(camera, false);
      mirror.map.value = rt.texture;
    },
  };
}
