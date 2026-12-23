// 舞台：装配场景、按时刻 t 与相机渲染一帧（t 与相机决定全部画面）
import * as THREE from 'three';
import { U, makeRenderer, makeTextures } from '../render/core.js';
import { Pipeline, captureEnv } from '../render/pipeline.js';
import { buildParts, createMech, bakeAO } from '../render/mech.js';
import { makeAtlas } from '../mech/decals.js';
import { createSea } from '../env/sea.js';
import { createSky } from '../env/sky.js';
import { createLights } from '../env/lights.js';
import { createHarbor } from '../env/harbor.js';
import { createFx } from '../env/fx.js';
import { flash, gust, gustI, seaH, bigWave, LEGS, crests, sm } from '../env/world.js';

const scene = (...ch) => { const s = new THREE.Scene(); s.matrixWorldAutoUpdate = true; ch.forEach(c => c && s.add(c)); return s; };
/** 场景里共用同一批物体：不改变 parent 地挂进多个 Scene */
const view = (...ch) => { const s = new THREE.Scene(); s.children = ch.filter(Boolean); s.matrixWorldAutoUpdate = false; return s; };

export async function createStage(canvas, onProgress = () => {}) {
  const parts$ = buildParts(); const R = makeRenderer(canvas), P = new Pipeline(R), gl = R.getContext(); onProgress(.05);
  makeTextures(R);
  const at = new THREE.CanvasTexture(makeAtlas(4096)); at.colorSpace = THREE.NoColorSpace; at.anisotropy = 8; at.generateMipmaps = true; at.minFilter = THREE.LinearMipmapLinearFilter; U.uAtlas.value = at; onProgress(.12);
  const sky = createSky(), sea = createSea(R); const harbor = await createHarbor(R); onProgress(.3);
  const parts = await parts$; onProgress(.55); const mech = createMech(parts); mech.uAO.value = bakeAO(R, mech.geo, mech.body); onProgress(.75);
  const lights = createLights(mech); lights.harbor = harbor;
  const root = scene(mech.solid, mech.detail, mech.trans, sky.mesh, sea.mesh, harbor.group, harbor.glow); root.updateMatrixWorld(true);
  const fx = createFx(R, mech, harbor);
  const sOpaque = view(mech.solid, mech.detail, harbor.group, sea.mesh, sky.mesh), sTrans = view(harbor.glow, mech.trans), sRefl = view(mech.solid, harbor.group, harbor.glow), casters = [mech.solid.children[0]];
  const sEnv = view(harbor.group, sky.mesh);
  // 环境立方体（无闪电时刻拍一次）
  U.uT.value = 3; lights.update(3, 0); harbor.update?.(3, true); P.shadows(lights.cams, casters, [0, 1, 2]); U.uEnvK.value = 1; captureEnv(R, sEnv, new THREE.Vector3(0, 40, 16)); captureEnv(R, sEnv, new THREE.Vector3(0, 40, 16)); onProgress(.85);
  let frame = 0;
  const stage = {
    R, P, U, mech, sea, sky, lights, harbor, fx, root,
    /** 画一帧：t 作品时刻，cam 透视相机；o.sub/subs 导出子帧，o.live 实时模式（阴影图轮换更新） */
    draw(t, cam, o = {}) {
      const w = o.w, h = o.h; P.resize(w, h); cam.updateMatrixWorld(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); U.uT.value = t; U.uPxH.value = 2 * Math.tan(cam.fov * Math.PI / 360) / h;
      const f = flash(t), g = gust(t); U.uFlash.value.set(...f.dir, f.s); P.exposure = 1 / (1 + .62 * f.s); sky.u.uBolt.value.set(f.az, f.el, f.bolt, f.seed); U.uGust.value = g; U.uRain.value = 1 + g * .5; const sl = .17 + g * .42; P.comp.u.uSlant.value.set(sl, 0, gustI(t) * .06, 0);
      mech.spin(t); lights.update(t, f.s); harbor.update?.(t); fx.update?.(t, U.uCam.value, g);
      const imp = LEGS.map(L => { let k = 0; for (const c of crests(L[0], L[1] + 3, t, 5, .15)) k = Math.max(k, Math.exp(-(t - c.t) * .75) * Math.min(1.6, c.h * .42)); return k; }); sea.update(t, U.uCam.value, imp);
      root.updateMatrixWorld(true);
      P.shadows(lights.cams, casters, o.live ? [frame % 3] : o.sub ? [] : [0, 1, 2]);
      P.reflect(cam, sRefl); sea.u.uRefl.value = P.refl.texture;
      P.main(cam, [sOpaque, sTrans]); P.setBeams(lights.beams, lights.glows.concat(harbor.glows || []), U.uCam.value);
      P.setView(cam); fx.bind(P, lights); P.post(cam, fx.scene); frame++;
    },
  };
  return stage;
}
