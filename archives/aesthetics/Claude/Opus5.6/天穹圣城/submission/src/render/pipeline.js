// 渲染管线：G-buffer → AO → 延迟光照 → 水面 → 体积云与光柱 → 透明物 → TAA（交互）/ 多子帧累积（导出）→ 泛光与调色
import * as THREE from 'three';
import { Pass, rt, layered, materialScene, mipmap } from './pass.js';
import * as S from './shaders.js';
import { buildMaterials } from './materials.js';
import { buildFoliage } from './foliage.js';
import { SceneGPU } from './scene.js';
import { Baker, VOL, orthoCam, shadowTarget } from './gi.js';
import { Water } from './water.js';
import { SUN, SAT } from '../geo/layout.js';

const V3 = THREE.Vector3, halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Pipeline {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setPixelRatio(1); r.setClearColor(0, 0); r.info.autoReset = false; r.shadowMap.enabled = false;
    r.debug.checkShaderErrors = true; r.getContext().getExtension('EXT_float_blend'); r.getContext().getExtension('OES_texture_float_linear');
    const v = x => ({ value: x });
    this.G = {
      uCam: v(new V3()), uSun: v(new V3(...SUN)), uSunCol: v(new V3(3.75, 2.86, 1.90)), uRes: v(new THREE.Vector4()), uTime: v(0), uSeed: v(0), uVP: v(new THREE.Matrix4()), uRay0: v(new V3()), uRayX: v(new V3()), uRayY: v(new V3()),
      uA: v(null), uB: v(null), uLeaf: v(null), uN3: v(null), uGobo: v(null), uGoboOff: v(new THREE.Vector4()), uSweep: v(new THREE.Vector4()), uGust: v(new THREE.Vector4()), uShaft: v(.00005), uShafts: v(Array.from({ length: 7 }, () => new THREE.Vector4())), uTop: v(-246), uPulse: v(1),
      sMain: v(null), sWorld: v(null), sDyn: v(null), mMain: v(new THREE.Matrix4()), mWorld: v(new THREE.Matrix4()), mDyn: v(new THREE.Matrix4()),
      gi0: v(null), gi1: v(null), gi2: v(null), gw0: v(null), gw1: v(null), gw2: v(null), giMin: v(new V3(...VOL.main.min)), giSize: v(new V3(...VOL.main.size)), gwMin: v(new V3(...VOL.world.min)), gwSize: v(new V3(...VOL.world.size)),
      uPL: v(Array.from({ length: 8 }, () => new THREE.Vector4())), uPC: v(Array.from({ length: 8 }, () => new V3())), uBeamP: v(new THREE.Vector4()), uBeamD: v(new THREE.Vector4()), uGlow: v(new THREE.Vector4(0, -250, 0, .8)), uSteps: v(new THREE.Vector2(64, 18)), uSoft: v(1),
      gA: v(null), gN: v(null), gM: v(null), gZ: v(null), tAO: v(null), tV: v(null), tCopy: v(null)
    };
    this.sg = new SceneGPU(this.G); this.water = new THREE.Scene(); this.fx = new THREE.Scene(); this.water.matrixAutoUpdate = this.fx.matrixAutoUpdate = false;
    this.waters = new Water(this); this.grade = new THREE.Vector4(.66, .060, 1.10, .30); this.fade = 1; this.frameNo = 0; this.hist = false; this.focus = { c: new V3(), r: 200 }; this.timing = null;
    this.cam = new THREE.PerspectiveCamera(34, 16 / 9, 1, 20000); this.prevVP = new THREE.Matrix4(); this.w = this.h = 0;
  }
  async init() {
    const { r, G } = this;
    // 噪声与云影
    const n = layered('3d', 128, 128, 128, { type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping, min: THREE.LinearMipmapLinearFilter }), un = { uZ: { value: 0 } }, pn = new Pass(S.NOISE3D, un, { name: 'n3' });
    for (let i = 0; i < 128; i++) { un.uZ.value = (i + .5) / 128; pn.render(r, n, i); } r.setRenderTarget(null); mipmap(r, n.texture, r.getContext().TEXTURE_3D); G.uN3.value = n.texture;
    const g = rt(1024, 1024, { type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping }); g.texture.minFilter = THREE.LinearMipmapLinearFilter; new Pass(S.GOBO_GEN, {}, { name: 'gobo' }).render(r, g); r.setRenderTarget(null); mipmap(r, g.texture, r.getContext().TEXTURE_2D); G.uGobo.value = g.texture;
    const m = await buildMaterials(r); G.uA.value = m.A; G.uB.value = m.B; G.uLeaf.value = buildFoliage();
    // 通道
    const P = this.P = {}, mk = (k, f, u = {}, o = {}) => P[k] = new Pass(f, { ...G, ...u }, { name: k, ...o }), v = x => ({ value: x });
    mk('ao', S.AO, { uTan: v(new THREE.Vector2()), uVR: v(new THREE.Matrix3()), uAO: v(new THREE.Vector2(.03, 11)) }); mk('aob', S.AOBLUR, { tA: v(null), uDir: v(new THREE.Vector2()) });
    mk('light', S.LIGHT); mk('vol', S.VOLUME); mk('comp', S.COMPOSITE, { tC: v(null), uVR2: v(new THREE.Vector2()) });
    mk('taa', S.TAA, { tC: v(null), tH: v(null), tZ2: v(null), uPVP: v(new THREE.Matrix4()), uBlend: v(.08), uJit: v(new THREE.Vector2()) });
    mk('acc', S.ACCUM, { tC: v(null) }, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }); mk('res', S.RESOLVE, { tC: v(null) }); mk('copy', S.COPY, { tC: v(null) });
    mk('down', S.DOWN, { tC: v(null), uPx: v(new THREE.Vector2()), uFirst: v(0) }); mk('up', S.UP, { tC: v(null), tB: v(null), uPx: v(new THREE.Vector2()), uMix: v(.5) });
    mk('final', S.FINAL, { tC: v(null), tB: v(null), uOut: v(new THREE.Vector4()), uSrc: v(new THREE.Vector2()), uGrade: v(this.grade), uFade: v(1) });
    this.dynT = shadowTarget(2048, 2048); G.sDyn.value = this.dynT.depthTexture; r.setRenderTarget(this.dynT); r.setClearColor(0xffffff, 1); r.clear(true, true, false); r.setClearColor(0, 0); r.setRenderTarget(null);
  }
  /** 并行编译所有材质，避免首帧卡顿 */
  async compile() {
    const { r } = this, mats = Object.values(this.P).map(p => p.mat); const s = materialScene(mats); r.setRenderTarget(null);
    const jobs = [r.compileAsync(s.scene, s.cam)]; for (const m of this.sg.meshes) m.material = m.userData.g; jobs.push(r.compileAsync(this.sg.scene, this.cam)); jobs.push(r.compileAsync(this.water, this.cam), r.compileAsync(this.fx, this.cam)); await Promise.all(jobs);
  }
  async compileDepth() { this.sg.setMode(true); await this.r.compileAsync(this.sg.scene, this.cam); this.sg.setMode(false); }
  async bake(tick) {
    const b = this.baker = new Baker(this.r, this.sg, this.G); b.shadows(); if (tick) await tick();
    const G = this.G, a = await b.volume('main', tick); [G.gi0.value, G.gi1.value, G.gi2.value] = a.textures; const w = await b.volume('world', tick);[G.gw0.value, G.gw1.value, G.gw2.value] = w.textures;
  }
  /** 只烘阴影，环境光用常量体积代替（低负载预览） */
  bakeLite() {
    const b = this.baker = new Baker(this.r, this.sg, this.G); b.shadows(); const G = this.G, mk = c => { const h = THREE.DataUtils.toHalfFloat, d = new Uint16Array([h(c), 0, h(c * .16), 0]), t = new THREE.Data3DTexture(d, 1, 1, 1); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    [G.gi0.value, G.gi1.value, G.gi2.value] = [G.gw0.value, G.gw1.value, G.gw2.value] = [.42, .45, .58].map(mk);
  }
  setSize(W, H, scale = 1) {
    const w = Math.max(16, Math.round(W * scale)), h = Math.max(16, Math.round(H * scale)); if (this.W === W && this.H === H && this.w === w && this.h === h) return;
    if (this.W !== W || this.H !== H) this.r.setSize(W, H, false); this.W = W; this.H = H; this.w = w; this.h = h; this.hist = false;
    const T = this.T = this.T || {}; for (const k in T) { const t = T[k]; if (Array.isArray(t)) t.forEach(x => x.dispose()); else t.dispose(); }
    const N = THREE.NearestFilter, dt = new THREE.DepthTexture(w, h, THREE.FloatType); dt.minFilter = dt.magFilter = N; T.depth = dt;
    const g = T.g = rt(w, h, { count: 4, filter: N, depthTexture: dt, type: THREE.UnsignedByteType }); g.textures[1].type = THREE.HalfFloatType; g.textures[3].type = THREE.FloatType; g.textures[3].format = THREE.RedFormat;
    T.hdr = rt(w, h, { depthTexture: dt }); T.lit = rt(w, h, { depthTexture: dt }); T.copy = rt(w, h); T.h0 = rt(w, h); T.h1 = rt(w, h);
    const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2); T.ao0 = rt(w2, h2, { type: THREE.UnsignedByteType }); T.ao1 = rt(w2, h2, { type: THREE.UnsignedByteType });
    T.vol = rt(w2, h2, { count: 2 }); T.vol.textures[1].type = THREE.FloatType; T.vol.textures[1].format = THREE.RedFormat; T.vol.textures[1].minFilter = T.vol.textures[1].magFilter = N;
    T.bloom = []; T.bup = []; let bw = w, bh = h; for (let i = 0; i < 7; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); T.bloom.push(rt(bw, bh)); T.bup.push(rt(bw, bh)); }
    const G = this.G; G.uRes.value.set(w, h, 1 / w, 1 / h); [G.gA.value, G.gN.value, G.gM.value, G.gZ.value] = g.textures; G.tAO.value = T.ao0.texture; G.tV.value = T.vol.textures[0]; G.tV1.value = T.vol.textures[1]; G.tCopy.value = T.copy.texture;
  }
  _camera(cam, jx, jy) {
    const G = this.G; cam.aspect = this.W / this.H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const e = cam.projectionMatrix.elements, w = cam.matrixWorld.elements;
    this.unVP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); e[8] += jx * 2 / this.w; e[9] += jy * 2 / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const R = new V3(w[0], w[1], w[2]), U = new V3(w[4], w[5], w[6]), F = new V3(-w[8], -w[9], -w[10]); G.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    G.uRay0.value.copy(F).addScaledVector(R, (-1 + e[8]) / e[0]).addScaledVector(U, (-1 + e[9]) / e[5]); G.uRayX.value.copy(R).multiplyScalar(2 / e[0]); G.uRayY.value.copy(U).multiplyScalar(2 / e[5]); G.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const a = this.P.ao.u; a.uTan.value.set(1 / e[0], 1 / e[5]); a.uVR.value.setFromMatrix4(cam.matrixWorldInverse); this.P.taa.u.uJit.value.set(e[8] / 2, e[9] / 2);
  }
  _lod(cam) {
    const k = Math.tan(cam.fov * Math.PI / 360) / .3057, p = this.G.uCam.value, q = new V3();
    for (const m of this.sg.meshes) { const u = m.userData; if (u.hidden) { m.visible = false; continue; } if (u.far > 1e8 && !u.near) { m.visible = true; continue; } const s = m.geometry.boundingSphere; q.copy(s.center).applyMatrix4(m.matrixWorld); const d = (q.distanceTo(p) - (u.near === undefined || (!u.near && u.far > 171) ? s.radius : 0)) * k; m.visible = d < u.far && d >= (u.near || 0); }
  }
  /** 动态物体的小阴影图，跟随观景中心 */
  dynShadow() {
    const any = this.sg.meshes.some(m => m.userData.dynamic); if (!any) return; const { c, r } = this.focus, cam = orthoCam(SUN, [c.x, c.y, c.z], r, r, 900, 600); this.G.mDyn.value.copy(cam.userData.M);
    this.sg.setMode(true); for (const m of this.sg.meshes) { m.userData.v = m.visible; m.visible = m.userData.dynamic && !m.userData.noShadow && !m.userData.hidden; } const g = this.r; g.setRenderTarget(this.dynT); g.setClearColor(0xffffff, 1); g.clear(true, true, false); g.render(this.sg.scene, cam); g.setClearColor(0, 0); for (const m of this.sg.meshes) m.visible = m.userData.v; this.sg.setMode(false);
  }
  /** 渲染一个子帧到 T.lit */
  sub(cam, jx, jy, seed) {
    const { r, G, P, T } = this; G.uSeed.value = seed; this._camera(cam, jx, jy);
    r.setRenderTarget(T.g); r.clear(true, true, false); r.render(this.sg.scene, cam);
    P.ao.render(r, T.ao0); P.aob.u.tA.value = T.ao0.texture; P.aob.u.uDir.value.set(2 / this.w, 0); P.aob.render(r, T.ao1); P.aob.u.tA.value = T.ao1.texture; P.aob.u.uDir.value.set(0, 2 / this.h); P.aob.render(r, T.ao0);
    P.light.render(r, T.hdr);
    if (this.water.children.length) { P.copy.u.tC.value = T.hdr.texture; P.copy.render(r, T.copy); r.setRenderTarget(T.hdr); r.render(this.water, cam); }
    P.vol.render(r, T.vol); P.comp.u.tC.value = T.hdr.texture; P.comp.u.uVR2.value.set(T.vol.width, T.vol.height); P.comp.render(r, T.lit);
    if (this.fx.children.length) { P.copy.u.tC.value = T.lit.texture; P.copy.render(r, T.copy); r.setRenderTarget(T.lit); r.render(this.fx, cam); }
  }
  post(src) {
    const { r, P, T } = this; let s = src, pw = this.w, ph = this.h; T.bloom.forEach((t, i) => { const u = P.down.u; u.tC.value = s; u.uPx.value.set(1 / pw, 1 / ph); u.uFirst.value = i ? 0 : 1; P.down.render(r, t); s = t.texture; pw = t.width; ph = t.height; });
    let up = T.bloom[6].texture; for (let i = 5; i >= 0; i--) { const u = P.up.u, t = T.bloom[i]; u.tC.value = up; u.tB.value = t.texture; const k = T.bloom[i + 1]; u.uPx.value.set(1 / k.width, 1 / k.height); u.uMix.value = .58; P.up.render(r, T.bup[i]); up = T.bup[i].texture; }
    const f = P.final.u; f.tC.value = src; f.tB.value = up; f.uSrc.value.set(this.w, this.h); f.uFade.value = this.fade; P.final.render(r, null);
  }
  /** 交互帧：一个抖动子帧 + 时域累积 */
  frame(cam) {
    const { r, P, T } = this; r.info.reset(); this.frameNo++; const i = this.frameNo % 16 + 1; this._camera(cam, 0, 0); this._lod(cam); this.dynShadow(); this.sub(cam, halton(i, 2) - .5, halton(i, 3) - .5, this.frameNo % 64);
    const a = this.hist ? T.h0 : T.lit, u = P.taa.u; u.tC.value = T.lit.texture; u.tH.value = a.texture; u.tZ2.value = T.vol.textures[1]; u.uPVP.value.copy(this.hist ? this.prevVP : this.unVP); u.uBlend.value = this.hist ? .07 : 1; P.taa.render(r, T.h1); const t = T.h0; T.h0 = T.h1; T.h1 = t; this.hist = true; this.prevVP.copy(this.unVP); this.post(T.h0.texture);
  }
  /** 高质量单帧：n 个抖动子帧求平均，结果只取决于相机与时间 */
  still(cam, n = 8) {
    const { r, P, T } = this; r.info.reset(); this._camera(cam, 0, 0); this._lod(cam); this.dynShadow(); r.setRenderTarget(T.h1); r.clear(true, false, false);
    for (let i = 0; i < n; i++) { const a = halton(i + 1, 2) - .5, b = halton(i + 1, 3) - .5; this.sub(cam, a * 1.12, b * 1.12, i); P.acc.u.tC.value = T.lit.texture; P.acc.render(r, T.h1); }
    P.res.u.tC.value = T.h1.texture; P.res.render(r, T.h0); this.hist = false; this.post(T.h0.texture);
  }
}
