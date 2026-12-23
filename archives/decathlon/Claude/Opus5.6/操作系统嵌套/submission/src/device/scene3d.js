// 显示设备（三维部分）：保存各进程提交的场景资源与帧，按内容绘制。所有系统共用一个 WebGL2 上下文，
// 上下文丢失后用保存的提交重建；同一份资源与帧总是得到同样的画面。
import * as THREE from '../vendor/three.module.js';
import { SceneRes } from './gl/scene.js'; import { noiseTexture, puffTexture } from './gl/paint.js'; import * as S from './gl/glsl.js';
export function plain(v) { // 还原跨线程传来的记录
  if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.length && typeof v[0] === 'number' && typeof v[v.length - 1] === 'number' ? v : v.map(plain);
  if ('v' in v && 'size' in v) return plain(v.v); const o = {}; for (const k in v) o[k[0] === '$' ? k.slice(1) : k] = plain(v[k]); return o;
}
const pass = (f, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: S.fsV, fragmentShader: f, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false });
export class Scene3D {
  constructor() { this.raw = new Map(); this.built = new Map(); this.frames = new Map(); this.cache = new Map(); this.targets = new Map(); this.lost = false; this.losses = 0; this.stat = { draws: 0, ms: 0 }; this.gen = 0; }
  // ---------- 提交
  submit(name, data) {
    const base = name.slice(name.lastIndexOf('/') + 1); const v = (this.ver = (this.ver || 0) + 1);
    if (base[0] === 'R') { const d = plain(data); const key = JSON.stringify(d); this.raw.set(name, { d, key, v }); this.sweep(); } else this.frames.set(name, { raw: data, d: null, v });
  }
  remove(name) { this.raw.delete(name); this.frames.delete(name); for (const k of this.cache.keys()) if (k.startsWith(name + '|')) this.cache.delete(k); this.sweep(); }
  sweep() { const live = new Set([...this.raw.values()].map(r => r.key)); for (const [k, r] of this.built) if (!live.has(k)) { r.dispose(); this.built.delete(k); } }
  scene(r) { let s = this.built.get(r.key); if (!s) { s = new SceneRes(r.d, { noise: this.noise, aniso: this.aniso, pmrem: this.pmrem }); this.built.set(r.key, s); } return s; }
  // ---------- 设备
  open() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 16; this.canvas = cv; this.cw = this.ch = 16; const g = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); this.g = g; g.debug.checkShaderErrors = !!globalThis.NOS_DEBUG; g.setPixelRatio(1); g.autoClear = false; g.shadowMap.enabled = true; g.shadowMap.type = THREE.PCFShadowMap; g.shadowMap.autoUpdate = false; g.toneMapping = THREE.NoToneMapping; g.info.autoReset = true;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.losses++; setTimeout(() => this.reopen(), 60); });
    this.aniso = Math.min(8, g.capabilities.getMaxAnisotropy()); this.noise = noiseTexture(); this.puff = puffTexture(this.noise); this.pmrem = new THREE.PMREMGenerator(g); this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), null); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs.matrixWorldAutoUpdate = false;
    this.m = { down: pass(S.bloomDown, { t: null, px: new THREE.Vector2(), first: 0 }), up: pass(S.bloomUp, { t: null, b: null, px: new THREE.Vector2() }), ao: pass(S.aoF, { uD: null, uP: new THREE.Vector4(), uRes: new THREE.Vector2() }), aob: pass(S.aoBlur, { t: null, px: new THREE.Vector2() }), fin: pass(S.finalF, { uA: null, uP: null, uB: null, uAO: null, uExp: 1, uBloom: 0.1, uAOk: 0.85, uRes: new THREE.Vector2() }) };
    const pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); this.cap = 0; this.pg = pg; this.pm = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;' + S.puffV, fragmentShader: S.puffF, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: {} }); this.pmesh = new THREE.Mesh(pg, this.pm); this.pmesh.frustumCulled = false; this.ps = new THREE.Scene(); this.ps.add(this.pmesh);
  }
  reopen() { // 上下文丢失：放弃旧设备，用保存的提交重新建立
    try { this.g && this.g.dispose(); } catch { } this.built.clear(); this.targets.clear(); this.g = null; this.cap = 0; try { this.open(); this.lost = false; this.gen++; if (this.device) for (const v of this.device.views) v.dirty = true; } catch (e) { console.warn('三维设备暂不可用：' + e.message); setTimeout(() => this.reopen(), 1500); }
  }
  target(W, H) {
    const k = W + 'x' + H; let t = this.targets.get(k); if (t) { this.targets.delete(k); this.targets.set(k, t); return t; } while (this.targets.size > 2) { const [o, q] = this.targets.entries().next().value; q.all.forEach(r => { r.depthTexture && r.depthTexture.dispose(); r.dispose(); }); this.targets.delete(o); }
    const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); const px = W * H, half = px > 3.2e6 ? 2 : 1;
    t = { W, H, half, a: rt(W, H, { depthBuffer: true, samples: px > 5e6 ? 2 : 4, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) }), p: rt(Math.ceil(W / half), Math.ceil(H / half)), ao: rt(W >> 1, H >> 1), ao2: rt(W >> 1, H >> 1), b: [], u: [] }; let w = W, h = H; for (let i = 0; i < 6 && Math.min(w, h) > 12; i++) { w = w >> 1; h = h >> 1; t.b.push(rt(w, h)); t.u.push(rt(w, h)); } t.all = [t.a, t.p, t.ao, t.ao2, ...t.b, ...t.u]; this.targets.set(k, t); return t;
  }
  blit(m, rt) { this.quad.material = m; this.g.setRenderTarget(rt); this.g.render(this.qs, this.qc); }
  render(sc, F, W, H) {
    const g = this.g; if (W > this.cw || H > this.ch || (this.cw * this.ch > W * H * 6 && this.cw > 1200)) { this.cw = W; this.ch = H; g.setSize(W, H, false); } const T = this.target(W, H), cam = sc.cam; sc.apply(F, W, H);
    g.shadowMap.needsUpdate = true; g.setRenderTarget(T.a); g.setClearColor(0x000000, 1); g.clear(true, true, false); g.render(sc.scene, cam); this.tris = g.info.render.triangles; this.calls = g.info.render.calls;
    const M = this.m, tan = Math.tan(cam.fov * Math.PI / 360); M.ao.uniforms.uD.value = T.a.depthTexture; M.ao.uniforms.uP.value.set(cam.near, cam.far, tan * cam.aspect, tan); M.ao.uniforms.uRes.value.set(T.ao.width, T.ao.height); this.blit(M.ao, T.ao); M.aob.uniforms.t.value = T.ao.texture; M.aob.uniforms.px.value.set(1 / T.ao.width, 1 / T.ao.height); this.blit(M.aob, T.ao2);
    g.setRenderTarget(T.p); g.setClearColor(0x000000, 0); g.clear(true, false, false); this.puffs(sc, F, T); let src = T.a.texture; const n = T.b.length; for (let i = 0; i < n; i++) { M.down.uniforms.t.value = src; M.down.uniforms.first.value = i ? 0 : 1; M.down.uniforms.px.value.set(1 / (T.b[i].width * 2), 1 / (T.b[i].height * 2)); this.blit(M.down, T.b[i]); if (i === 0 && this.np) { } src = T.b[i].texture; }
    let up = T.b[n - 1].texture; for (let i = n - 2; i >= 0; i--) { M.up.uniforms.t.value = up; M.up.uniforms.b.value = T.b[i].texture; M.up.uniforms.px.value.set(0.5 / T.b[i + 1].width, 0.5 / T.b[i + 1].height); this.blit(M.up, T.u[i]); up = T.u[i].texture; }
    const u = M.fin.uniforms; u.uA.value = T.a.texture; u.uP.value = T.p.texture; u.uB.value = up; u.uAO.value = T.ao2.texture; u.uExp.value = (sc.env.exposure ?? 1); u.uBloom.value = sc.env.bloom ?? 0.08; g.setViewport(0, 0, W, H); g.setScissorTest(false); this.quad.material = M.fin; g.setRenderTarget(null); g.setViewport(0, 0, W, H); g.render(this.qs, this.qc); this.stat.draws++;
  }
  puffs(sc, F, T) { // fx：每粒 12 个数 x y z 尺寸 | r g b a | 转角 类别 形状/速度x 消散/速度y（火花的 a 位为速度z）
    const fx = F.fx, n = fx ? Math.floor(fx.length / 12) : 0; this.np = n; if (!n) return; if (n > this.cap) { this.cap = Math.ceil(n * 1.5 + 64); for (const k of ['iA', 'iB', 'iC']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.pg.setAttribute(k, a); } this.pg._maxInstanceCount = this.cap; }
    const c = sc.cam.position, d = new THREE.Vector3(); sc.cam.getWorldDirection(d); const ord = new Array(n); for (let i = 0; i < n; i++) ord[i] = [(fx[i * 12] - c.x) * d.x + (fx[i * 12 + 1] - c.y) * d.y + (fx[i * 12 + 2] - c.z) * d.z, i]; ord.sort((a, b) => b[0] - a[0]); const A = this.pg.attributes.iA.array, B = this.pg.attributes.iB.array, C = this.pg.attributes.iC.array;
    for (let j = 0; j < n; j++) { const o = ord[j][1] * 12; for (let k = 0; k < 4; k++) { A[j * 4 + k] = fx[o + k]; B[j * 4 + k] = fx[o + 4 + k]; C[j * 4 + k] = fx[o + 8 + k]; } } for (const k of ['iA', 'iB', 'iC']) this.pg.attributes[k].needsUpdate = true; this.pg.instanceCount = n;
    const U = sc.U, gl = F.glow || [0, 0, 0, 0], sv = U.uSun.value.clone().transformDirection(sc.cam.matrixWorldInverse); this.pm.uniforms = { uSun: U.uSun, uZen: U.uZen, uHor: U.uHor, uSunC: U.uSunC, uGnd: U.uGnd, uFog: U.uFog, uPuff: { value: this.puff }, uD: { value: T.a.depthTexture }, uPn: { value: new THREE.Vector4(sc.cam.near, sc.cam.far, 0, 0) }, uRes: { value: new THREE.Vector2(T.p.width, T.p.height) }, uSV: { value: sv }, uAmb: { value: U.uZen.value.clone().lerp(U.uHor.value, 0.55).multiplyScalar(0.8 * (sc.env.ambient ?? 1)) }, uGlow: { value: new THREE.Vector4(gl[0], gl[1], gl[2], (gl[3] || 0) * 0.02) }, uGlowC: { value: new THREE.Vector4(gl[4] ?? 1, gl[5] ?? 0.6, gl[6] ?? 0.3, 1) } }; this.pm.uniformsNeedUpdate = true; this.g.render(this.ps, sc.cam);
  }
  // ---------- 绘入二维桌面
  draw(ctx, fp, rp, x, y, w, h, k) {
    const f = this.frames.get(fp), r = this.raw.get(rp), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)); if (!f || !r) { ctx.fillStyle = '#1a2428'; ctx.fillRect(x, y, w, h); return; }
    const key = fp + '|' + W + 'x' + H; let c = this.cache.get(key); if (!c) { c = { cv: document.createElement('canvas'), v: -1 }; c.cv.width = W; c.cv.height = H; let near = null; for (const q of this.cache.keys()) if (q.startsWith(fp + '|')) near = q; const same = [...this.cache.keys()].filter(q => q.startsWith(fp + '|')); if (same.length > 2) this.cache.delete(same[0]); this.cache.set(key, c); }
    if (c.v !== f.v || c.r !== r.v || c.g !== this.gen) { if (!this.lost) { try { if (!this.g) this.open(); if (!f.d) f.d = plain(f.raw); const sc = this.scene(r); const t0 = performance.now(); this.render(sc, f.d, W, H); if (!this.lost && !this.g.getContext().isContextLost()) { const q = c.cv.getContext('2d', { alpha: false }); q.drawImage(this.canvas, 0, this.ch - H, W, H, 0, 0, W, H); c.v = f.v; c.r = r.v; c.g = this.gen; } this.stat.ms = performance.now() - t0; } catch (e) { if (!c.err) console.error('三维绘制失败：' + (e.stack || e)); c.err = true; } } }
    ctx.drawImage(c.cv, x, y, w, h);
  }
  // 诊断：强制丢失上下文，验证重建
  lose() { const e = this.g && this.g.getContext().getExtension('WEBGL_lose_context'); if (e) e.loseContext(); return !!e; }
}
