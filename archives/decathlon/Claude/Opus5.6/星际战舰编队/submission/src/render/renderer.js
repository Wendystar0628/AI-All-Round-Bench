import { createGL, program, tex2D, fbo } from './gl.js';
import { voxVS, voxFS, depthVS, depthFS } from './shaders_voxel.js';
import * as P from './shaders_post.js';
import { matTex } from '../materials.js';
import { mat4, basisFrom, norm, sub, cross, dot, add, mul, mad, hash, len } from '../math.js';
import { FX } from './fx.js';
const ITW = 128 * 8, ITH = 64; // 实例纹理：8192 个实例 × 8 texel
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas; const gl = this.gl = createGL(canvas); this.models = {}; this.W = 0; this.H = 0;
    const mk = (n, v, f) => this[n] = program(gl, v, f, n);
    mk('pVox', voxVS, voxFS); mk('pDepth', depthVS, depthFS); mk('pLight', P.quadVS, P.lightFS); mk('pSky', P.quadVS, P.skyBakeFS); mk('pFog', P.quadVS, P.fogFS); mk('pCopy', P.quadVS, P.copyFS); mk('pRes', P.quadVS, P.resolveFS);
    mk('pDown', P.quadVS, P.downFS); mk('pUp', P.quadVS, P.upFS); mk('pGrade', P.quadVS, P.gradeFS); mk('pAA', P.quadVS, P.aaFS); mk('pVol', P.quadVS, P.volFS);
    this.emptyVAO = gl.createVertexArray();
    this.matT = tex2D(gl, 256, 3, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST, matTex);
    this.inst = new Float32Array(ITW * ITH * 4); this.instT = tex2D(gl, ITW, ITH, gl.RGBA32F, gl.RGBA, gl.FLOAT); this.nInst = 0;
    // 公共四边形索引
    const nq = 1 << 20, ib = new Uint32Array(nq * 6); for (let i = 0, o = 0; i < nq; i++) { const k = i * 4; ib[o++] = k; ib[o++] = k + 1; ib[o++] = k + 2; ib[o++] = k; ib[o++] = k + 2; ib[o++] = k + 3; }
    this.ibo = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ib, gl.STATIC_DRAW);
    this.noiseT = this.makeNoise(); this.fx = new FX(this);
    // 阴影
    const S = this.shN = 3072; this.shT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shT); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT32F, S, S, 3);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    this.shF = [0, 1, 2].map(i => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shT, 0, i); gl.drawBuffers([gl.NONE]); return f; });
    this.sun = norm([0.72, 0.40, 0.34]); this.planet = { d: norm([-0.72, -0.20, 0.72]), ax: norm([0.30, 0.90, -0.26]), r: 0.50 };
    this.bakeSky();
  }
  quad() { this.gl.bindVertexArray(this.emptyVAO); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  makeNoise() { // 可平铺 64³ 噪声
    const gl = this.gl, N = 64, d = new Uint8Array(N * N * N * 4);
    for (let ch = 0; ch < 2; ch++) {
      const acc = new Float32Array(N * N * N); let amp = 0.5, tot = 0;
      for (let f = ch ? 8 : 4, o = 0; o < (ch ? 3 : 4); o++, f *= 2, amp *= 0.55) {
        tot += amp; const lat = new Float32Array(f * f * f); for (let i = 0; i < lat.length; i++) lat[i] = hash(i, f, ch + 5);
        const s = f / N; for (let z = 0, i = 0; z < N; z++) { let zf = z * s, z0 = zf | 0; zf -= z0; zf = zf * zf * (3 - 2 * zf); const z1 = (z0 + 1) % f; for (let y = 0; y < N; y++) { let yf = y * s, y0 = yf | 0; yf -= y0; yf = yf * yf * (3 - 2 * yf); const y1 = (y0 + 1) % f; for (let x = 0; x < N; x++, i++) { let xf = x * s, x0 = xf | 0; xf -= x0; xf = xf * xf * (3 - 2 * xf); const x1 = (x0 + 1) % f, L = (a, b, c) => lat[a + f * (b + f * c)]; const a = L(x0, y0, z0) * (1 - xf) + L(x1, y0, z0) * xf, b = L(x0, y1, z0) * (1 - xf) + L(x1, y1, z0) * xf, c = L(x0, y0, z1) * (1 - xf) + L(x1, y0, z1) * xf, e = L(x0, y1, z1) * (1 - xf) + L(x1, y1, z1) * xf; acc[i] += amp * ((a * (1 - yf) + b * yf) * (1 - zf) + (c * (1 - yf) + e * yf) * zf); } } }
      }
      for (let i = 0; i < acc.length; i++) { const v = Math.min(1, Math.max(0, (acc[i] / tot - 0.5) * 1.7 + 0.5)); d[i * 4 + ch] = v * 255; }
    }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT); return t;
  }
  bakeSky() {
    const gl = this.gl, N = 1024, t = this.skyT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 11, gl.RGBA16F, N, N);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const F = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];
    const f = gl.createFramebuffer(); this.pSky.use().v3('uSunD', this.sun); gl.viewport(0, 0, N, N); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    for (let i = 0; i < 6; i++) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, t, 0); const [a, b, c] = F[i]; this.pSky.m4('uFace', [...a, 0, ...b, 0, ...c, 0, 0, 0, 0, 1]); this.quad(); }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }
  addModel(name, def, parts) {
    const gl = this.gl, b = def.bounds, mk = (arr) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); gl.bindVertexArray(null); return { v, n: arr.length / 8 }; };
    const piv = def.pivot || [def.mirror ? 0 : (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    const m = { name, def, piv, O: [b[0], b[1], b[2]], mirror: !!def.mirror, chunks: [], glass: [], quads: 0 };
    let zz = 0;
    for (const p of parts) { if (p.m.opaque.length) { const c = mk(p.m.opaque); c.z0 = p.c0; c.z1 = p.c1; m.chunks.push(c); m.quads += c.n; } if (p.m.glass.length) m.glass.push(mk(p.m.glass)); }
    m.hx = def.mirror ? Math.max(Math.abs(b[0]), b[3]) : Math.max(piv[0] - b[0], b[3] - piv[0]); m.rad = Math.hypot(m.hx, Math.max(b[4] - piv[1], piv[1] - b[1]), Math.max(b[5] - piv[2], piv[2] - b[2]));
    if (def.vol) {
      const f = def.vol, vx = parts[0].v.vx, vy = parts[0].v.vy, vz = parts.reduce((s, p) => s + p.v.vz, 0), lv = Math.floor(Math.log2(Math.max(vx, vy, vz))) + 1;
      const mkT = (ifm, levels) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, levels, ifm, vx, vy, vz); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, levels > 1 ? gl.LINEAR : gl.NEAREST); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE); return t; };
      const raw = mkT(gl.RGBA8, 1); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); let z = 0; for (const p of parts) { gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, z, vx, vy, p.v.vz, gl.RGBA, gl.UNSIGNED_BYTE, p.v.data); z += p.v.vz; } gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      const pass = (src, dst, bounce) => { const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, vx, vy); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); this.pVol.use().tex('uVol', gl.TEXTURE_3D, src).f('uBounce', bounce).f('uS', 1 / vx, 1 / vy, 1 / vz); for (let k = 0; k < vz; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, dst, 0, k); this.pVol.f('uZ', k); this.quad(); } gl.deleteFramebuffer(fb); gl.bindTexture(gl.TEXTURE_3D, dst); gl.generateMipmap(gl.TEXTURE_3D); };
      const v0 = mkT(gl.RGBA16F, lv); pass(raw, v0, 0); let out = v0;
      if (def.bounce) { const v1 = mkT(gl.RGBA16F, lv); pass(v0, v1, def.mirror ? 2 : 1); gl.deleteTexture(v0); out = v1; }
      gl.deleteTexture(raw); m.vol = { t: out, f, S: [1 / (vx * f), 1 / (vy * f), 1 / (vz * f)] };
    }
    this.models[name] = m; return m;
  }
  resize(w, h) {
    if (w === this.W && h === this.H) return; const gl = this.gl; this.W = w; this.H = h; this.canvas.width = w; this.canvas.height = h;
    if (this.rt) { for (const t of this.rt.all) gl.deleteTexture(t); for (const f of this.rt.fb) gl.deleteFramebuffer(f); }
    const R = this.rt = { all: [], fb: [] }, T = (n, ...a) => { const t = tex2D(gl, ...a); R[n] = t; R.all.push(t); return t; }, F = (n, c, d) => { const f = fbo(gl, c, d); R[n] = f; R.fb.push(f); };
    T('g0', w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); T('g1', w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT); T('g2', w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT); T('gd', w, h, gl.R32F, gl.RED, gl.FLOAT); T('z', w, h, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT);
    T('hdr', w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR); T('acc', w, h, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST); T('res', w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR); T('ldr', w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    F('fZ', [], R.z); F('fG', [R.g0, R.g1, R.g2, R.gd], R.z); F('fH', [R.hdr], R.z); F('fHn', [R.hdr]); F('fA', [R.acc]); F('fR', [R.res]); F('fL', [R.ldr]);
    R.bl = []; let bw = w, bh = h; for (let i = 0; i < 7; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); T('b' + i, bw, bh, gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT, gl.LINEAR); T('u' + i, bw, bh, gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT, gl.LINEAR); F('fb' + i, [R['b' + i]]); F('fu' + i, [R['u' + i]]); R.bl.push([bw, bh]); }
  }
  // 写入实例，返回起始下标。it: {r:[9], p:[3], a:[4], b:[4], c:[4]}
  put(items) {
    const base = this.nInst, d = this.inst; let o = base * 32;
    for (const it of items) { const r = it.r, p = it.p, a = it.a, b = it.b, c = it.c; d[o] = r[0]; d[o + 1] = r[1]; d[o + 2] = r[2]; d[o + 3] = p[0]; d[o + 4] = r[3]; d[o + 5] = r[4]; d[o + 6] = r[5]; d[o + 7] = p[1]; d[o + 8] = r[6]; d[o + 9] = r[7]; d[o + 10] = r[8]; d[o + 11] = p[2];
      d[o + 12] = a[0]; d[o + 13] = a[1]; d[o + 14] = a[2]; d[o + 15] = a[3]; d[o + 16] = b[0]; d[o + 17] = b[1]; d[o + 18] = b[2]; d[o + 19] = b[3]; if (c) { d[o + 20] = c[0]; d[o + 21] = c[1]; d[o + 22] = c[2]; d[o + 23] = c[3]; } else d[o + 20] = d[o + 21] = d[o + 22] = d[o + 23] = 0; o += 32; }
    this.nInst += items.length; return base;
  }
  upload() { const gl = this.gl, rows = Math.ceil(this.nInst / 128); if (!rows) return; gl.bindTexture(gl.TEXTURE_2D, this.instT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ITW, rows, gl.RGBA, gl.FLOAT, this.inst); }
  // 画一组模型。planes 为视锥（可空）
  drawBatches(pr, batches, planes, key, setup) {
    const gl = this.gl;
    for (const b of batches) {
      const base = b[key + 'B'], cnt = b[key + 'N']; if (!cnt) continue; const m = this.models[b.model]; if (!m) continue; pr.v3('uO', m.O).v3('uPivot', m.piv).i('uBase', base).f('uClipZ', b.clipZ ?? -1e9); if (setup) setup(b, m);
      const list = b.glassPass ? m.glass : m.chunks;
      for (const mir of m.mirror ? [1, -1] : [1]) {
        pr.f('uMirror', mir); gl.frontFace(mir > 0 ? gl.CCW : gl.CW);
        for (const c of list) {
          if (planes && cnt === 1 && list.length > 3 && !this.chunkVisible(b, m, c, planes)) continue;
          if (c.z1 !== undefined && b.clipZ !== undefined && c.z1 <= b.clipZ) continue;
          gl.bindVertexArray(c.v); gl.drawElementsInstanced(gl.TRIANGLES, c.n * 6, gl.UNSIGNED_INT, 0, cnt);
        }
      }
    }
    gl.frontFace(gl.CCW);
  }
  chunkVisible(b, m, c, planes) {
    const it = b.items[0], zc = (c.z0 + c.z1) / 2 - m.piv[2], hz = (c.z1 - c.z0) / 2, by = m.def.bounds, r = it.r, ctr = [it.p[0] + r[2] * zc, it.p[1] + r[5] * zc, it.p[2] + r[8] * zc], hy = Math.max(by[4] - m.piv[1], m.piv[1] - by[1]);
    for (const p of planes) { const nx = Math.abs(p[0] * r[0] + p[1] * r[3] + p[2] * r[6]) * m.hx + Math.abs(p[0] * r[1] + p[1] * r[4] + p[2] * r[7]) * hy + Math.abs(p[0] * r[2] + p[1] * r[5] + p[2] * r[8]) * hz; if (p[0] * ctr[0] + p[1] * ctr[1] + p[2] * ctr[2] + p[3] < -nx) return false; } return true;
  }
  shadows(S) {
    const gl = this.gl, L = this.sun, cam = S.cam, sp = S.shadowSplits || [260, 1100, 4200], up = Math.abs(L[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], R = norm(cross(up, L)), U = cross(L, R); this.shM = []; this.shSp = sp; this.shTexel = 0;
    const { B } = cam.basis, F = mul(B, -1), asp = this.W / this.H, th = Math.tan(cam.fov / 2), k2 = th * th * (1 + asp * asp);
    gl.viewport(0, 0, this.shN, this.shN); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    let n0 = 0;
    for (let i = 0; i < 3; i++) {
      const n = n0, f = sp[i]; n0 = f * 0.92; // 视锥段的包围球
      let zc = (n + f) / 2 * (1 + k2), rad; if (zc > f) { zc = f; rad = f * Math.sqrt(k2); } else rad = Math.hypot(f - zc, f * Math.sqrt(k2)); rad = Math.ceil(rad);
      const c = mad(cam.pos, F, zc), tx = 2 * rad / this.shN; let cx = dot(c, R), cy = dot(c, U), cz = dot(c, L); cx = Math.round(cx / tx) * tx; cy = Math.round(cy / tx) * tx;
      const back = 3200, o = add(add(mul(R, cx), mul(U, cy)), mul(L, cz + back)); const V = mat4.view(o, R, U, L), M = mat4.mul(mat4.ortho(-rad, rad, -rad, rad, 0, back + rad + 1200), V); this.shM.push(M); if (i === 0) this.shTexel = tx;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF[i]); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); if (S.sunOn > 0) { this.pDepth.use().tex('uInst', gl.TEXTURE_2D, this.instT).m4('uVP', M).f('uCam', ...o); this.drawBatches(this.pDepth, S.batches.filter(b => !b.noShadow), this.planesOf(M), 's'); }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  planesOf(M) { const r = i => [M[i], M[4 + i], M[8 + i], M[12 + i]], w = r(3), P = []; for (let i = 0; i < 3; i++) { const a = r(i); for (const s of [1, -1]) { const p = [w[0] + s * a[0], w[1] + s * a[1], w[2] + s * a[2], w[3] + s * a[3]], l = Math.hypot(p[0], p[1], p[2]); P.push(p.map(v => v / l)); } } return P; }
  prepare(S, planes) { // 裁剪并写入实例
    this.nInst = 0;
    for (const b of S.batches) { const m = this.models[b.model]; if (!m) { b.cN = b.sN = 0; continue; } b.sB = this.put(b.items); b.sN = b.items.length; const vis = b.items.length === 1 ? b.items : b.items.filter(it => planes.every(p => p[0] * it.p[0] + p[1] * it.p[1] + p[2] * it.p[2] + p[3] > -m.rad)); b.cB = this.put(vis); b.cN = vis.length; }
    this.upload();
  }
  // sceneAt(t) → 场景描述；samples 个子帧在快门 shutter 秒内累积
  render(sceneAt, t, samples, shutter, dbg) {
    const gl = this.gl, R = this.rt, W = this.W, H = this.H; let S;
    for (let k = 0; k < samples; k++) {
      const u = (k + 0.5) / samples, jx = halton(k + 1, 2) - 0.5, jy = halton(k + 1, 3) - 0.5;
      S = sceneAt(t + (u - 0.5) * shutter); const cam = S.cam; if (dbg) dbg(S); cam.basis = basisFrom(cam.pos, cam.target, cam.roll || 0);
      const { R: rx, U: uy, B } = cam.basis, F = mul(B, -1), asp = W / H, th = Math.tan(cam.fov / 2), near = cam.near || 1, far = cam.far || 16000;
      const Pm = mat4.perspective(cam.fov, asp, near, far, jx * 2 / W, jy * 2 / H), Vm = mat4.view(cam.pos, rx, uy, B), VP = mat4.mul(Pm, Vm), planes = this.planesOf(VP); S.VP = VP; S.F = F; S.frame = k + 1; S.th = th; S.asp = asp; S.near = near;
      // 抖动后的视线基：片元 ndc → 射线
      S.fwdJ = mad(mad(F, rx, jx * 2 / W * th * asp), uy, jy * 2 / H * th);
      this.prepare(S, planes); if (k === 0) this.shadows(S);
      gl.viewport(0, 0, W, H); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LESS);
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.fZ); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); this.pDepth.use().tex('uInst', gl.TEXTURE_2D, this.instT).m4('uVP', VP).f('uCam', ...cam.pos); this.drawBatches(this.pDepth, S.batches, planes, 'c');
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.fG); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 3, [0, 0, 0, 0]);
      gl.depthFunc(gl.EQUAL); gl.depthMask(false); const v = this.pVox.use(); this.voxUniforms(v, S, VP, F, cam); this.drawBatches(v, S.batches, planes, 'c', (b, m) => this.voxBatch(v, S, b, m));
      // 光照
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindFramebuffer(gl.FRAMEBUFFER, R.fHn); const p = this.pLight.use(); this.viewU(p, S);
      p.tex('uG0', gl.TEXTURE_2D, R.g0).tex('uG1', gl.TEXTURE_2D, R.g1).tex('uG2', gl.TEXTURE_2D, R.g2).tex('uGD', gl.TEXTURE_2D, R.gd).tex('uSh', gl.TEXTURE_2D_ARRAY, this.shT).tex('uSky', gl.TEXTURE_CUBE_MAP, this.skyT).tex('uNoise', gl.TEXTURE_3D, this.noiseT);
      gl.uniformMatrix4fv(p.u.uShM, false, new Float32Array(this.shM.flatMap(m => [...m]))); p.f('uShS', ...this.shSp, this.shTexel).f('uSunOn', S.sunOn).f('uClouds', S.skyOn ? 1 : 0).f('uHaze', S.haze || 0).f('uAOR', S.aoR || 9).f('uAOK', S.aoK || 1.2); this.lightU(p, S); this.quad();
      if (S.fog) this.fogPass(S);
      this.fx.draw(S);
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.fA); if (k === 0) { gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.pCopy.use().tex('uTex', gl.TEXTURE_2D, R.hdr).f('uW', 1 / samples); this.quad(); gl.disable(gl.BLEND);
    }
    this.post(S);
  }
  viewU(p, S) { const { R: rx, U: uy } = S.cam.basis; p.v3('uCam', S.cam.pos).v3('uRx', rx).v3('uUy', uy).v3('uFwd', S.fwdJ).f('uTan', S.th * S.asp, S.th).f('uRes', this.W, this.H).f('uFrame', S.frame).f('uT', S.t).f('uLoop', S.loop || 80).v3('uSunD', this.sun).v3('uSunC', S.sunC || [4.3, 3.7, 2.95]).v3('uPlD', this.planet.d).v3('uPlAx', this.planet.ax).f('uPlR', this.planet.r); return p; }
  lightU(p, S) { const L = (S.lights || []).slice(0, P.NL), a = new Float32Array(P.NL * 4), b = new Float32Array(P.NL * 4), c = new Float32Array(P.NL * 4); L.forEach((l, i) => { a.set([...l.a, l.R], i * 4); b.set([...(l.b || l.a), l.s ?? 16], i * 4); c.set([...l.c, 0], i * 4); }); p.v4('uL0', a).v4('uL1', b).v4('uL2', c).i('uNL', L.length); }
  voxUniforms(v, S, VP, F, cam) {
    const gl = this.gl; v.tex('uInst', gl.TEXTURE_2D, this.instT).tex('uMat', gl.TEXTURE_2D, this.matT).tex('uSky', gl.TEXTURE_CUBE_MAP, this.skyT).tex('uNoise', gl.TEXTURE_3D, this.noiseT).m4('uVP', VP).v3('uCam', cam.pos).v3('uFwd', F).f('uT', S.t).f('uLoop', S.loop || 80).f('uFrame', S.frame).f('uEnv', S.env ?? 1).f('uEmis', S.emis ?? 6).f('uAmb', S.amb ?? 1).f('uUnder', S.under || 0).v3('uAmbCol', S.ambCol || [0.02, 0.03, 0.04]).v3('uCoreP', S.coreP || [0, 0, 0]);
  }
  voxBatch(v, S, b, m) {
    const gl = this.gl, hostB = b.host ? this.models[b.host.model] : null, vm = b.host ? hostB : m, vol = vm && vm.vol; v.f('uTint', b.tint || 0).v3('uShCol', b.shCol || [0, 0, 0]);
    if (vol) { const g = S.emis ?? 6, k = S.volGain ?? 1; v.tex('uVol', gl.TEXTURE_3D, vol.t).i('uVolMode', b.host ? 2 : 1).v3('uVolO', vm.O).v3('uVolS', vol.S).f('uVolF', vol.f).f('uVolMir', vm.mirror ? 1 : 0).f('uG0', 1.0 * g * k, 0.35 * g * k, 0.06 * g * k).f('uG1', 0.08 * g * k, 0.62 * g * k, 1.0 * g * k).f('uG2', 1.0 * g * k, 0.40 * g * k, 0.09 * g * k); } else v.tex('uVol', gl.TEXTURE_3D, this.noiseT).i('uVolMode', 0);
    v.m4('uHost', b.host ? hostMat(b.host, vm) : IDM);
  }
  fogPass(S) {
    const gl = this.gl, f = S.fog, m = this.models[f.host.model]; if (!m || !m.vol) return; const g = S.emis ?? 6; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const p = this.pFog.use(); this.viewU(p, S); p.tex('uGD', gl.TEXTURE_2D, this.rt.gd).tex('uVol', gl.TEXTURE_3D, m.vol.t).tex('uNoise', gl.TEXTURE_3D, this.noiseT).m4('uHost', hostMat(f.host, m)).v3('uVolO', m.O).v3('uVolS', m.vol.S).f('uVolF', m.vol.f).f('uVolMir', m.mirror ? 1 : 0).f('uG0', g, 0.36 * g, 0.07 * g).f('uG1', 0.08 * g, 0.62 * g, g).f('uG2', g, 0.42 * g, 0.10 * g).v3('uGm', f.gm || [1, 1, 1]).f('uDens', f.dens).f('uMax', f.max || 800).f('uAbs', f.abs ?? 1).v3('uFogC', f.col || [0, 0, 0]); this.quad(); gl.disable(gl.BLEND);
  }
  post(S) {
    const gl = this.gl, R = this.rt, W = this.W, H = this.H; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.fR); this.pRes.use().tex('uTex', gl.TEXTURE_2D, R.acc); this.quad();
    let src = R.res, sw = W, sh = H; const n = R.bl.length; this.pDown.use(); for (let i = 0; i < n; i++) { const [w, h] = R.bl[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, R['fb' + i]); gl.viewport(0, 0, w, h); this.pDown.tex('uTex', gl.TEXTURE_2D, src).f('uPx', 1 / sw, 1 / sh).f('uFirst', i === 0 ? 1 : 0); this.quad(); src = R['b' + i]; sw = w; sh = h; }
    this.pUp.use(); let up = R['b' + (n - 1)]; for (let i = n - 2; i >= 0; i--) { const [w, h] = R.bl[i], [pw, ph] = R.bl[i + 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, R['fu' + i]); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); this.pUp.tex('uTex', gl.TEXTURE_2D, R['b' + i]).f('uPx', 0, 0).f('uK', 0.5); this.quad(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.pUp.tex('uTex', gl.TEXTURE_2D, up).f('uPx', 1 / pw, 1 / ph).f('uK', 0.62); this.quad(); gl.disable(gl.BLEND); up = R['u' + i]; }
    gl.viewport(0, 0, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, R.fL); this.pGrade.use().tex('uTex', gl.TEXTURE_2D, R.res).tex('uBloom', gl.TEXTURE_2D, up).f('uExp', S.exp ?? 1).f('uBloomK', S.bloom ?? 0.16).f('uAsp', W / H).f('uVig', S.vig ?? 0.35).f('uSat', S.sat ?? 1.34); this.quad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); this.pAA.use().tex('uTex', gl.TEXTURE_2D, R.ldr).f('uPx', 1 / W, 1 / H); this.quad();
  }
}
const IDM = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// 世界 → 宿主模型空间
function hostMat(h, m) { const r = h.r, p = h.p, v = m.piv; const t = i => -(r[i] * p[0] + r[3 + i] * p[1] + r[6 + i] * p[2]) + v[i]; return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, t(0), t(1), t(2), 1]; }
export function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
