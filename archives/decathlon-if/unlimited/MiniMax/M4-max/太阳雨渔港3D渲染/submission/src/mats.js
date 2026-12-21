// mats.js — the material palette (all custom toon shaders)
import * as THREE from 'three';
import { toonMat, unlitMat, U } from './core.js';

export const NUM_PUDDLES = 12;

export function makeMaterials() {
  const M = {};
  const vc = { vertexColors: true };
  U.uPuddle.value = []; for (let i = 0; i < NUM_PUDDLES; i++) U.uPuddle.value.push(new THREE.Vector4(0, 0, 1, 0));
  U.uWake.value = []; for (let i = 0; i < 16; i++) U.uWake.value.push(new THREE.Vector4(0, 0, 99, 0));
  M.toon = toonMat({ ...vc, defines: { WASH: 1 } });
  M.gloss = toonMat({ ...vc, defines: { WASH: 1 }, spec: 0.55, shin: 45, sheen: 0.10 });
  M.matte = toonMat({ ...vc });
  M.metal = toonMat({ ...vc, spec: 0.9, shin: 80, sheen: 0.15 });
  M.conc = toonMat({ ...vc, defines: { CONCRETE: 1 } });
  M.wall = toonMat({ ...vc, defines: { CONCRETE: 1, TIDE: 1 } });
  M.stone = toonMat({ ...vc, defines: { CONCRETE: 1, TIDE: 1 } });
  M.section = toonMat({ ...vc, defines: { SECTION: 1, DRY: 1 }, wet: 0 });
  M.strata = toonMat({ ...vc, defines: { STRATA: 1, DRY: 1 }, wet: 0, side: THREE.DoubleSide });
  M.seabed = toonMat({ ...vc, wet: 0 });
  M.grass = toonMat({ ...vc, wet: 0 });
  M.ground = toonMat({ ...vc, defines: { GROUND: 1, NUM_PUDDLES }, wet: 0 });
  M.curbX = toonMat({ ...vc, defines: { CURB: 1, CURB_ALONG: 'vWp.x', CURB_CROSS: 'vWp.z' } });
  M.curbZ = toonMat({ ...vc, defines: { CURB: 1, CURB_ALONG: 'vWp.z', CURB_CROSS: 'vWp.x' } });
  M.far = toonMat({ ...vc, fog: 3.4, wet: 0 });
  M.plinth = toonMat({ ...vc, color: 0x2e4a58, spec: 0.25, shin: 30, wet: 0, defines: { DRY: 1 } });
  M.brass = toonMat({ ...vc, color: 0xd9a441, spec: 1.0, shin: 50, wet: 0, defines: { DRY: 1 } });
  M.glass = toonMat({ color: 0x9fd0d8, transparent: true, opacity: 0.07, wet: 0, side: THREE.DoubleSide, defines: { GLASS: 1 }, depthWrite: false, fog: 0.5 });
  M.emit = toonMat({ ...vc, wet: 0 });
  M.fishMat = toonMat({ wet: 0, line: 0.7, defines: { FISHWIG: 1 } });
  return M;
}
