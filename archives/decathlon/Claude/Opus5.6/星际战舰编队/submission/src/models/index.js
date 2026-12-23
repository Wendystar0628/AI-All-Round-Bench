import { FLAG, buildFlagship } from './flagship.js';
import * as E from './escorts.js';
import { ROCK_MODELS } from './rocks.js';
export const MODELS = {
  flagship: { def: FLAG, build: buildFlagship }, guard: { def: E.GUARD, build: E.buildGuard }, van: { def: E.VAN, build: E.buildVan }, shuttle: { def: E.SHUTTLE, build: E.buildShuttle },
  pturret: { def: E.PTURRET, build: E.buildPTurret }, ciws: { def: E.CIWS, build: E.buildCiws }, missile: { def: E.MISSILE, build: E.buildMissile }, ...ROCK_MODELS,
};
import * as I from './interiors.js';
Object.assign(MODELS, {
  bridge: { def: I.BRIDGE, build: I.buildBridge }, holoF: { def: I.HOLOF, build: I.buildHoloFlag }, holoG: { def: I.HOLOG_, build: I.buildHoloG }, holoV: { def: I.HOLOV, build: I.buildHoloV },
  core: { def: I.CORE, build: I.buildCore }, ...I.RINGS, corr: { def: I.CORR, build: I.buildCorr }, clamp: I.CLAMP, block: I.BLOCK, lift: I.LIFT,
});
