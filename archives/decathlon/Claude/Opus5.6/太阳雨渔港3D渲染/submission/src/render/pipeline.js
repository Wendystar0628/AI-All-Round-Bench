// 渲染管线：阴影 → 顶视高度图 → 两张镜像 → 不透明 G 缓冲 → 环境遮蔽/描边 → 水体 → 半透明 → 后期
import * as THREE from 'three';
import { FULLVS, COMMON } from './glsl.js';
import { skyVS, skyFS } from './sky.js';
import { aoFS, aoBlurFS, edgeFS, downFS, upFS, finalFS, noiseFS } from './post.js';
import { atlasTex } from '../core/atlas.js';
import { SUN, QY } from '../layout.js';
import { NTRAIL } from './water.js';

export const LAY = { OPAQUE: 0, FX: 1, BG: 2, WATER: 3, MAINONLY: 4 };
const v = (x) => ({ value: x });
const M4 = () => new THREE.Matrix4();
const sun = new THREE.Vector3(...SUN).normalize();
const dummy = new THREE.DataTexture(new Uint8Array([200, 225, 225, 0]), 1, 1); dummy.needsUpdate = true;

export const U = {
  uTime: v(0), uDark: v(0), uRain: v(0.7), uRainbow: v(0), uPx: v(1), uFlash: v(0), uSun: v(sun), uCam: v(new THREE.Vector3()), uNoise: v(null),
  uGust: v(new THREE.Vector4(-100, 0, 10, 0)), uGustDir: v(new THREE.Vector2(-0.55, 0.835).normalize()), uCloud: v(new THREE.Vector4(-100, -100, 0, 0)), uCloudDir: v(new THREE.Vector2(-0.8, 0.6)),
  uAtlas: v(atlasTex), uLeaf: v(null), uClipY: v(0), uClipS: v(0), uMirQ: v(dummy), uMirQM: v(M4()), uMirOn: v(0), uMirW: v(dummy), uMirWM: v(M4()),
  uGround: v(dummy), uSdf: v(dummy), uHeight: v(dummy), uHeightR: v(new THREE.Vector4(25, -25, -1 / 50, 1 / 50)) /* 俯视相机的右方是 -X */, uWake: v(0),
  uShA: v(null), uShB: v(null), uShAM: v(M4()), uShBM: v(M4()), uShTx: v(new THREE.Vector3()),
  uDip: v(0.15), uFarY: v(20), uHaze: v(0.35), uScene: v(null), uZ: v(null), uCamF: v(new THREE.Vector3()), uCamP: v(new THREE.Vector3()), uInvPV: v(M4()),
  uTrail: v(Array.from({ length: NTRAIL }, () => new THREE.Vector4())), uTrailN: v(0),
  uBoats: v(Array.from({ length: 5 }, () => new THREE.Vector4())), uBoatS: v(Array.from({ length: 5 }, () => new THREE.Vector4())), uHullW: v(new Float32Array(68)), uPuffK: v(0), uResY: v(1080),
};

export class Pipeline {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.opaque = []; this.ss = 1.5; this.dof = new THREE.Vector3(10, 0, 0); this.focus = new THREE.Vector3(); this.focusR = 40; this.w = this.h = 0;
    this.qs = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fs = (f, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULLVS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    this.m = {
      ao: fs(aoFS, { uZ: v(null), uNrm: v(null), uProj: v(new THREE.Vector4()), uV: v(M4()) }), aob: fs(aoBlurFS, { uT: v(null), uD: v(new THREE.Vector2()) }),
      edge: fs(edgeFS, { uCol: v(null), uNrm: v(null), uZ: v(null), uAO: v(null), uTx: v(new THREE.Vector2()), uLine: v(1), uDark: U.uDark }),
      down: fs(downFS, { uT: v(null), uTx: v(new THREE.Vector2()), uTh: v(0) }), up: fs(upFS, { uT: v(null), uB: v(null), uTx: v(new THREE.Vector2()) }),
      final: fs(finalFS, { ...U, uT: v(null), uBl: v(null), uZ: v(null), uOut: v(new THREE.Vector2()), uInT: v(new THREE.Vector2()), uDof: v(this.dof) }),
      copy: fs('precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uT; void main(){o=vec4(texture(uT,vUv).rgb,1.);}', { uT: v(null) }), noise: fs(noiseFS, {}),
    };
    // 噪声贴图
    const nr = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 4 });
    this.pass(this.m.noise, nr); U.uNoise.value = nr.texture;
    // 阴影
    const sh = (n) => { const t = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.depthTexture = new THREE.DepthTexture(n, n, THREE.FloatType); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; return t; };
    this.shA = sh(4096); this.shB = sh(3072); for (const t of [this.shA, this.shB]) { renderer.setRenderTarget(t); renderer.clear(); } U.uShA.value = this.shA.depthTexture; U.uShB.value = this.shB.depthTexture;
    this.camA = new THREE.OrthographicCamera(-34, 34, 34, -34, 1, 120); this.camB = new THREE.OrthographicCamera(-8, 8, 8, -8, 1, 120);
    this.top = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.camT = new THREE.OrthographicCamera(-25, 25, 25, -25, 1, 60); this.camT.position.set(0, 40, 0); this.camT.up.set(0, 0, 1); this.camT.lookAt(0, 0, 0); this.camT.updateMatrixWorld();
    U.uHeight.value = this.top.texture;
    this.mirCam = new THREE.PerspectiveCamera(); this.topDirty = 3;
    // 天空
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: skyVS, fragmentShader: skyFS, uniforms: U, depthTest: false, depthWrite: false })); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.sky.layers.set(LAY.BG); scene.add(this.sky);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  addOpaque(mesh, mat, depthMat) { mesh.material = mat; this.opaque.push({ mesh, mat, depthMat }); return mesh; }
  resize(w, h, ss) {
    if (w === this.w && h === this.h && ss === this.ss) return; this.w = w; this.h = h; this.ss = ss;
    for (const k of ['gb', 'e', 'mn', 'a0', 'a1', 'mW', 'mQ']) if (this[k]) this[k].dispose(); if (this.bl) this.bl.forEach(b => { b.a.dispose(); b.b && b.b.dispose(); });
    const W = Math.round(w * ss), H = Math.round(h * ss); this.W = W; this.HH = H; const HF = THREE.HalfFloatType, L = THREE.LinearFilter, N = THREE.NearestFilter;
    this.gb = new THREE.WebGLRenderTarget(W, H, { count: 3, type: HF, minFilter: L, magFilter: L }); const [t0, t1, t2] = this.gb.textures; t1.type = THREE.UnsignedByteType; t1.minFilter = t1.magFilter = N; t2.type = THREE.FloatType; t2.format = THREE.RedFormat; t2.minFilter = t2.magFilter = N;
    const c = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: HF, minFilter: L, magFilter: L, depthBuffer: false, ...o });
    this.e = c(W, H); this.mn = c(W, H); const aw = W >> 1, ah = H >> 1; this.a0 = c(aw, ah, { minFilter: N, magFilter: N }); this.a1 = c(aw, ah);
    const mw = Math.min(2048, W >> 1), mh = Math.round(mw * H / W); const mo = { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }; this.mW = c(mw, mh, mo); this.mQ = c(mw, mh, mo);
    this.bl = []; let bw = Math.max(8, w >> 1), bh = Math.max(8, h >> 1); for (let i = 0; i < 6 && bw > 8 && bh > 8; i++) { this.bl.push({ a: c(bw, bh), b: c(bw, bh), w: bw, h: bh }); bw >>= 1; bh >>= 1; }
  }
  swap(d) { for (const o of this.opaque) o.mesh.material = d ? o.depthMat : o.mat; }
  shadowCam(cam, c, R, n) {
    const z = sun, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = new THREE.Vector3().crossVectors(z, x); const s = 2 * R / n;
    const cx = Math.round(c.dot(x) / s) * s, cy = Math.round(c.dot(y) / s) * s, cz = c.dot(z); const p = new THREE.Vector3().addScaledVector(x, cx).addScaledVector(y, cy).addScaledVector(z, cz + 55);
    cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.up.copy(y); cam.position.copy(p); cam.lookAt(p.clone().sub(z)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    return new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
  mirror(cam, y, rt, mat) {
    const m = this.mirCam, e = cam.matrixWorld.elements; m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse); m.near = cam.near; m.far = cam.far;
    m.position.set(e[12], 2 * y - e[13], e[14]); m.up.set(e[4], -e[5], e[6]); const f = new THREE.Vector3(-e[8], e[9], -e[10]); m.lookAt(m.position.clone().add(f)); m.updateMatrixWorld(); m.layers.set(LAY.OPAQUE);
    mat.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse); const c0 = U.uCam.value.clone(); U.uCam.value.copy(m.position); U.uClipY.value = y + .01; U.uClipS.value = 1; U.uMirOn.value = 0;
    this.r.setRenderTarget(rt); this.r.setClearColor(0x000000, 0); this.r.clear(true, true, false); this.r.render(this.scene, m); U.uCam.value.copy(c0); U.uClipS.value = 0;
  }
  render(cam) {
    const r = this.r, sc = this.scene; r.autoClear = false; sc.updateMatrixWorld(); sc.matrixWorldAutoUpdate = false; cam.updateMatrixWorld(); r.info.autoReset = false; r.info.reset();
    const cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), cf = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
    U.uCam.value.copy(cp); U.uCamP.value.copy(cp); U.uCamF.value.copy(cf); U.uFarY.value = 6 + Math.max(cp.y, .5) * .82; U.uDip.value = Math.max(0, cp.y) * .0066 + .012; U.uResY.value = this.HH;
    U.uInvPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    U.uMirQ.value = dummy; U.uMirW.value = dummy;
    // 阴影与高度图
    this.swap(true); U.uClipS.value = 0; r.setClearColor(0xffffff, 1);
    U.uShA.value = null; U.uShB.value = null;
    U.uShAM.value.copy(this.shadowCam(this.camA, new THREE.Vector3(0, 0, 0), 34, 4096)); r.setRenderTarget(this.shA); r.clear(true, true, false); this.camA.layers.set(0); r.render(sc, this.camA);
    const useB = this.focusR < 26; const RB = Math.max(3.2, Math.min(18, this.focusR * .85));
    if (useB) { U.uShBM.value.copy(this.shadowCam(this.camB, this.focus, RB, 3072)); r.setRenderTarget(this.shB); r.clear(true, true, false); r.render(sc, this.camB); }
    U.uShTx.value.set(1 / 4096, 1 / 3072, useB ? 1 : 0);
    if (this.topDirty > 0) { this.topDirty--; r.setRenderTarget(this.top); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(sc, this.camT); }
    this.swap(false); U.uShA.value = this.shA.depthTexture; U.uShB.value = this.shB.depthTexture;
    // 镜像
    const above = cp.y > 0.02; if (above) { this.mirror(cam, 0, this.mW, U.uMirWM.value); } if (cp.y > QY) this.mirror(cam, QY, this.mQ, U.uMirQM.value);
    U.uMirQ.value = cp.y > QY ? this.mQ.texture : dummy; U.uMirOn.value = cp.y > QY ? 1 : 0;
    // 不透明
    r.setRenderTarget(this.gb); r.clear(false, true, false); cam.layers.set(LAY.BG); r.render(sc, cam); cam.layers.set(LAY.OPAQUE); cam.layers.enable(LAY.MAINONLY); r.render(sc, cam);
    const [col, nrm, z] = this.gb.textures; const m = this.m;
    // AO
    const tf = 1 / cam.projectionMatrix.elements[5], tx = 1 / cam.projectionMatrix.elements[0]; let u = m.ao.uniforms; u.uZ.value = z; u.uNrm.value = nrm; u.uProj.value.set(tx, tf, 0, 0); u.uV.value.copy(cam.matrixWorldInverse); this.pass(m.ao, this.a0);
    u = m.aob.uniforms; u.uT.value = this.a0.texture; u.uD.value.set(2 / this.W, 0); this.pass(m.aob, this.a1); u.uT.value = this.a1.texture; u.uD.value.set(0, 2 / this.HH); this.pass(m.aob, this.a0);
    // 描边合成
    u = m.edge.uniforms; u.uCol.value = col; u.uNrm.value = nrm; u.uZ.value = z; u.uAO.value = this.a0.texture; u.uTx.value.set(1 / this.W, 1 / this.HH); u.uLine.value = Math.max(.85, this.HH / 1080 * .95); this.pass(m.edge, this.e);
    m.copy.uniforms.uT.value = this.e.texture; this.pass(m.copy, this.mn);
    // 水体与半透明
    U.uScene.value = this.e.texture; U.uZ.value = z; U.uMirW.value = above ? this.mW.texture : dummy; r.setRenderTarget(this.mn); cam.layers.set(LAY.WATER); r.render(sc, cam); cam.layers.set(LAY.FX); r.render(sc, cam); cam.layers.set(0);
    // 泛光
    let src = this.mn.texture, pw = this.W, ph = this.HH; for (let i = 0; i < this.bl.length; i++) { const b = this.bl[i]; u = m.down.uniforms; u.uT.value = src; u.uTx.value.set(.5 / pw, .5 / ph); if (i === 0) u.uTx.value.set(1 / pw, 1 / ph); u.uTh.value = i === 0 ? .985 : 0; this.pass(m.down, b.a); src = b.a.texture; pw = b.w; ph = b.h; }
    let up = this.bl[this.bl.length - 1].a.texture; for (let i = this.bl.length - 2; i >= 0; i--) { const b = this.bl[i], q = this.bl[i + 1]; u = m.up.uniforms; u.uT.value = up; u.uB.value = b.a.texture; u.uTx.value.set(1 / q.w, 1 / q.h); this.pass(m.up, b.b); up = b.b.texture; }
    u = m.final.uniforms; u.uT.value = this.mn.texture; u.uBl.value = up; u.uZ.value = z; u.uOut.value.set(this.w, this.h); this.pass(m.final, null);
  }
}
