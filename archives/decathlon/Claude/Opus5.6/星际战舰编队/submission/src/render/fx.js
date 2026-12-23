import { program } from './gl.js';
import * as X from './shaders_fx.js';
import { voxVS } from './shaders_voxel.js';
import { hash } from '../math.js';
class Pool { constructor(st, cap) { this.st = st; this.a = new Float32Array(st * cap); this.n = 0; this.cap = cap; } clear() { this.n = 0; } push(...v) { if (this.n >= this.cap) return; const o = this.n * this.st; for (let i = 0; i < v.length; i++) this.a[o + i] = v[i]; this.n++; } }
// 每子帧由场景填充的特效列表
export class FXList {
  constructor() { this.lines = new Pool(16, 9000); this.spr = new Pool(12, 5000); this.smoke = new Pool(12, 5000); this.plumes = new Pool(12, 400); this.shields = new Pool(20, 80); this.dust = []; }
  clear() { this.lines.clear(); this.spr.clear(); this.smoke.clear(); this.plumes.clear(); this.shields.clear(); this.dust.length = 0; return this; }
  // 线段 a→b；宽 wa,wb；颜色；白热度；类型；亮度首尾
  line(a, b, wa, wb, c, hot = 1, ty = 0, seed = 0, fa = 1, fb = 1) { this.lines.push(a[0], a[1], a[2], wa, b[0], b[1], b[2], wb, c[0], c[1], c[2], hot, ty, seed, fa, fb); }
  glow(p, s, c, ty = 0, rot = 0, seed = 0, q = 0.1) { this.spr.push(p[0], p[1], p[2], s, c[0], c[1], c[2], 1, ty, rot, seed, q); }
  puff(p, s, c, a, seed, er, rot = 0) { this.smoke.push(p[0], p[1], p[2], s, c[0], c[1], c[2], a, 1, rot, seed, er); }
  plume(p, d, r, l, th, bo, seed, k = 1) { this.plumes.push(p[0], p[1], p[2], r, d[0], d[1], d[2], l, th, bo, seed, k); }
  shield(r, p, rad, seed, open, str, thin, k = 1) { this.shields.push(r[0], r[1], r[2], p[0], r[3], r[4], r[5], p[1], r[6], r[7], r[8], p[2], rad[0], rad[1], rad[2], seed, open, str, thin, k); }
}
export class FX {
  constructor(r) {
    this.r = r; const gl = r.gl; const mk = (n, v, f) => this[n] = program(gl, v, f, n);
    mk('pLine', X.lineVS, X.lineFS); mk('pSpr', X.sprVS, X.sprFS); mk('pPl', X.plumeVS, X.plumeFS); mk('pSh', X.shieldVS, X.shieldFS); mk('pStar', X.starVS, X.starFS); mk('pDust', X.dustVS, X.dustFS); mk('pGlass', voxVS, X.glassFS);
    const inst = (st, div0) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < st / 4; i++) { gl.enableVertexAttribArray(div0 + i); gl.vertexAttribPointer(div0 + i, 4, gl.FLOAT, false, st * 4, i * 16); gl.vertexAttribDivisor(div0 + i, 1); } gl.bindVertexArray(null); return { v, b }; };
    this.vL = inst(16, 0); this.vS = inst(12, 0); this.vP = inst(12, 0); this.vSh = inst(20, 1);
    // 球
    const P = [], I = [], nu = 72, nv = 48; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const th = j / nv * Math.PI, ph = i / nu * 2 * Math.PI; P.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    gl.bindVertexArray(this.vSh.v); const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); this.nSh = I.length;
    // 星
    const n = 7000, s = new Float32Array(n * 8); for (let i = 0, k = 0; i < n; k++) { const u = hash(k, 1, 77) * 2 - 1, a = hash(k, 2, 77) * 6.2832, q = Math.sqrt(1 - u * u), d = [Math.cos(a) * q, u, Math.sin(a) * q]; const bd = Math.exp(-Math.pow(d[0] * .34 + d[1] * .86 - d[2] * .30, 2) * 9), cl = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(d[0] * 5 + 1) * Math.sin(d[2] * 6 + d[1] * 4), 1.2); if (hash(k, 3, 77) > (0.25 + 0.75 * bd) * cl) continue; const m = Math.pow(hash(k, 4, 77), 9), t = hash(k, 5, 77), b = 0.10 + 0.35 * hash(k, 6, 77) + 5.5 * m; const c = t < .55 ? [.72, .86, 1] : t < .85 ? [1, .95, .88] : [1, .74, .5]; s.set([...d, 0.85 + 1.5 * m, c[0] * b, c[1] * b, c[2] * b, hash(k, 7, 77)], i * 8); i++; }
    this.vSt = gl.createVertexArray(); gl.bindVertexArray(this.vSt); const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, s, gl.STATIC_DRAW); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); } gl.bindVertexArray(null); this.nSt = n;
  }
  draw(S) {
    const { r } = this, gl = r.gl, L = S.fx; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const U = p => { p.use(); r.viewU(p, S); p.m4('uVP', S.VP).tex('uGD', gl.TEXTURE_2D, r.rt.gd).tex('uNoise', gl.TEXTURE_3D, r.noiseT); return p; };
    if (S.skyOn) { U(this.pStar).f('uPlR', r.planet.r); gl.bindVertexArray(this.vSt); gl.drawArrays(gl.POINTS, 0, this.nSt); }
    if (!L) { gl.disable(gl.BLEND); return; }
    const up = (vb, pool, arr) => { gl.bindVertexArray(vb.v); gl.bindBuffer(gl.ARRAY_BUFFER, vb.b); gl.bufferData(gl.ARRAY_BUFFER, arr || pool.a.subarray(0, pool.n * pool.st), gl.DYNAMIC_DRAW); };
    if (L.smoke.n) { // 烟尘由远及近
      const p = L.smoke, c = S.cam.pos, id = [...Array(p.n).keys()], d = id.map(i => (p.a[i * 12] - c[0]) ** 2 + (p.a[i * 12 + 1] - c[1]) ** 2 + (p.a[i * 12 + 2] - c[2]) ** 2); id.sort((a, b) => d[b] - d[a]); const a = new Float32Array(p.n * 12); id.forEach((i, k) => a.set(p.a.subarray(i * 12, i * 12 + 12), k * 12));
      U(this.pSpr); up(this.vS, p, a); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, p.n);
    }
    if (L.plumes.n) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); U(this.pPl); up(this.vP, L.plumes); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 14, L.plumes.n); gl.disable(gl.CULL_FACE); }
    for (const D of L.dust) { const p = U(this.pDust); r.lightU(p, S); p.f('uDust', D.box, D.stretch, D.size, 0).v3('uDustC', D.color).v3('uDustV', D.vel).v3('uDustO', D.off).f('uSunK', D.k ?? 1); gl.bindVertexArray(r.emptyVAO); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.n); }
    // 透明体素
    const gb = S.batches.filter(b => r.models[b.model] && r.models[b.model].glass.length && b.cN); if (gb.length) { const p = this.pGlass.use(); r.voxUniforms(p, S, S.VP, S.F, S.cam); p.tex('uGD', gl.TEXTURE_2D, r.rt.gd); r.drawBatches(p, gb.map(b => ({ ...b, glassPass: true })), null, 'c', (b, m) => p.i('uVolMode', 0)); }
    if (L.shields.n) { U(this.pSh); up(this.vSh, L.shields); gl.drawElementsInstanced(gl.TRIANGLES, this.nSh, gl.UNSIGNED_SHORT, 0, L.shields.n); }
    if (L.lines.n) { U(this.pLine); up(this.vL, L.lines); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.lines.n); }
    if (L.spr.n) { U(this.pSpr); up(this.vS, L.spr); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.spr.n); }
    gl.bindVertexArray(null); gl.disable(gl.BLEND);
  }
}
