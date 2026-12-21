/* 渲染器：合成 → 图层隔离 / 蒙版 / 遮罩 / 效果 / 混合 → 三维（阴影、PBR、粒子）→ 景深 → 运动模糊 → 输出 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, E = FM.E, G = FM.G, T = FM.T, N = FM.N, Mesh = FM.Mesh, S = FM.S, GLX = FM.GLX, SH = FM.SH, Shape = FM.Shape;
  const m4 = U.m4, V = U.v3;
  const R = FM.R = {};
  let gl = null, Tg = null;
  const BLEND = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };
  const lin = (c) => [U.srgb2lin(U.clamp(c[0], 0, 1)), U.srgb2lin(U.clamp(c[1], 0, 1)), U.srgb2lin(U.clamp(c[2], 0, 1)), c[3] === undefined ? 1 : c[3]];
  const NEAR = 20, FAR = 30000, SHADOW_SIZE = 2048;

  R.init = function (canvas) {
    const c = GLX.init(canvas);
    if (!c) return false;
    gl = R.gl = c.gl; R.canvas = canvas; R.hdr = c.hdr;
    const P = (vs, fs, name) => GLX.program(gl, vs, fs, name);
    R.progs = {
      fill: P(SH.fillVS, SH.fillFS, 'fill'), stroke: P(SH.strokeVS, SH.strokeFS, 'stroke'), tex: P(SH.texVS, SH.texFS, 'tex'),
      depth: P(SH.depthVS, SH.depthFS, 'depth'), mesh: P(SH.meshVS, SH.meshFS, 'mesh'), part: P(SH.partVS, SH.partFS, 'part'), trail: P(SH.trailVS, SH.trailFS, 'trail'),
      copy: P(SH.fsVS, SH.copyFS, 'copy'), blend: P(SH.fsVS, SH.blendFS, 'blend'), maskMul: P(SH.fsVS, SH.maskMulFS, 'maskMul'), blur: P(SH.fsVS, SH.blurFS, 'blur'),
      thresh: P(SH.fsVS, SH.threshFS, 'thresh'), glow: P(SH.fsVS, SH.glowFS, 'glow'), shadow: P(SH.fsVS, SH.shadowFS, 'shadow'), hsl: P(SH.fsVS, SH.hslFS, 'hsl'),
      vig: P(SH.fsVS, SH.vigFS, 'vig'), grain: P(SH.fsVS, SH.grainFS, 'grain'), dof: P(SH.fsVS, SH.dofFS, 'dof'), present: P(SH.fsVS, SH.presentFS, 'present'),
    };
    const dynVao = (layout) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let stride = 0; for (const l of layout) stride += l;
      let off = 0;
      layout.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4); off += n; });
      gl.bindVertexArray(null);
      return { vao: vao, buf: buf, stride: stride };
    };
    R.fsVAO = gl.createVertexArray(); gl.bindVertexArray(R.fsVAO);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    R.fillV = dynVao([2]); R.strokeV = dynVao([2, 2, 2, 1]); R.trailV = dynVao([3, 4]); R.quadV = dynVao([2, 2]);
    // 粒子：角点 + 实例
    R.partVAO = gl.createVertexArray(); gl.bindVertexArray(R.partVAO);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    R.partBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R.partBuf);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    R.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    R.frame = 0; R.meshCache = new Map(); R.info = {}; R.targets = null; R.msaa = R.samples > 0;
    R.stats = { ms: 0, samples: 1 };
    return true;
  };

  // ---------------- 渲染目标 ----------------
  R.ensureTargets = function (w, h) {
    const old = R.targets;
    if (old) {
      for (const o of old._all) { if (o instanceof WebGLTexture) gl.deleteTexture(o); else if (o instanceof WebGLFramebuffer) gl.deleteFramebuffer(o); else if (o instanceof WebGLRenderbuffer) gl.deleteRenderbuffer(o); }
      R.meshCache.forEach((e) => { gl.deleteVertexArray(e.vao); gl.deleteBuffer(e.vb); gl.deleteBuffer(e.nb); gl.deleteBuffer(e.eb); });
      R.meshCache.clear();
    }
    const T2 = R.targets = { w: w, h: h, subs: [], _all: [] };
    const keep = (o) => { T2._all.push(o); return o; };
    const hdr = R.hdr;
    const cInt = hdr ? gl.RGBA16F : gl.RGBA8, cType = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (ww, hh, internal, format, type, filter) => keep(GLX.tex(gl, Math.max(1, ww), Math.max(1, hh), { internal: internal || cInt, format: format || gl.RGBA, type: type || cType, filter: filter || gl.LINEAR }));
    const pair = (ww, hh) => { const t = mk(ww, hh); return { tex: t, fbo: keep(GLX.fbo(gl, t)) }; };
    T2.scene = pair(w, h);
    T2.depth = mk(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    T2.sceneDepthFbo = keep(GLX.fbo(gl, T2.scene.tex, T2.depth));
    T2.layer = pair(w, h); T2.matte = pair(w, h); T2.a = pair(w, h); T2.b = pair(w, h); T2.blurTmp = pair(w, h); T2.acc = pair(w, h);
    const mInt = gl.RGBA8;
    T2.m1 = pair(w, h); T2.m2 = pair(w, h); T2.m3 = pair(w, h); T2.m4 = pair(w, h);
    for (const k of ['m1', 'm2', 'm3', 'm4']) { gl.bindTexture(gl.TEXTURE_2D, T2[k].tex); gl.texImage2D(gl.TEXTURE_2D, 0, mInt, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
    T2.h1 = pair(w >> 1, h >> 1); T2.h2 = pair(w >> 1, h >> 1); T2.q1 = pair(w >> 2, h >> 2); T2.q2 = pair(w >> 2, h >> 2);
    T2.depthRB = keep(GLX.rb(gl, w, h, R.samples, gl.DEPTH_COMPONENT24));
    T2.msMain = GLX.msFbo(gl, w, h, R.samples, cInt, T2.depthRB); T2._all.push(T2.msMain.fbo, T2.msMain.rb);
    T2.msLayer = GLX.msFbo(gl, w, h, R.samples, cInt, T2.depthRB); T2._all.push(T2.msLayer.fbo, T2.msLayer.rb);
    T2.msMask = GLX.msFbo(gl, w, h, R.samples, mInt, null); T2._all.push(T2.msMask.fbo, T2.msMask.rb);
    T2.shadow = keep(GLX.tex(gl, SHADOW_SIZE, SHADOW_SIZE, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, filter: gl.LINEAR, compare: true }));
    T2.shadowFbo = keep(GLX.fbo(gl, null, T2.shadow));
    T2.sub = function (i) {
      while (T2.subs.length <= i) {
        const d = keep(GLX.rb(gl, w, h, R.samples, gl.DEPTH_COMPONENT24)), ms = GLX.msFbo(gl, w, h, R.samples, cInt, d), t = pair(w, h);
        T2._all.push(ms.fbo, ms.rb);
        T2.subs.push({ ms: ms, depthRB: d, tex: t.tex, fbo: t.fbo });
      }
      return T2.subs[i];
    };
  };

  // ---------------- 基础绘制 ----------------
  function bindTex(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
  R.fs = function (prog, fbo, w, h, setup) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
    gl.useProgram(prog.p);
    if (setup) setup(prog);
    gl.bindVertexArray(R.fsVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  R.resolve = function (ms, colorFbo, depthFbo) {
    const w = Tg.w, h = Tg.h;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, colorFbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (depthFbo) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, depthFbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  function state2D(depthOn) {
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (depthOn) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); }
    else { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); }
  }
  function pxSize(mvp) { return 2 / (Math.max(1e-6, Math.hypot(mvp[0], mvp[1])) * Tg.w * 0.5); }

  R.drawFill = function (pts, tris, color, mvp, opacity, grad) {
    if (!tris.length) return;
    const n = tris.length, arr = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const p = pts[tris[i]]; arr[i * 2] = p[0]; arr[i * 2 + 1] = p[1]; }
    const pr = R.progs.fill, c = lin(color);
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uMVP'), false, mvp);
    gl.uniform4f(pr.u('uColor'), c[0], c[1], c[2], c[3]);
    gl.uniform1f(pr.u('uOpacity'), opacity);
    gl.uniform1i(pr.u('uGrad'), grad ? (grad.gradient === 'radial' ? 2 : 1) : 0);
    if (grad) { const c2 = lin(grad.color2); gl.uniform4f(pr.u('uColor2'), c2[0], c2[1], c2[2], c2[3]); gl.uniform2f(pr.u('uGradA'), grad.ga[0], grad.ga[1]); gl.uniform2f(pr.u('uGradB'), grad.gb[0], grad.gb[1]); }
    gl.bindVertexArray(R.fillV.vao); gl.bindBuffer(gl.ARRAY_BUFFER, R.fillV.buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, n);
  };
  R.drawStroke = function (contours, width, color, mvp, opacity) {
    const quads = G.strokeQuads(contours, width, 'round');
    if (!quads.length) return;
    const m = 2 * pxSize(mvp), arr = new Float32Array(quads.length * 6 * 7);
    let o = 0;
    const put = (x, y, a, b, h) => { arr[o++] = x; arr[o++] = y; arr[o++] = a[0]; arr[o++] = a[1]; arr[o++] = b[0]; arr[o++] = b[1]; arr[o++] = h; };
    for (const q of quads) {
      const dx = q.bx - q.ax, dy = q.by - q.ay, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux, e = q.h + m, pad = q.h + m;
      const a = [q.ax - ux * pad, q.ay - uy * pad], b = [q.bx + ux * pad, q.by + uy * pad];
      const c0 = [a[0] + nx * e, a[1] + ny * e], c1 = [a[0] - nx * e, a[1] - ny * e], c2 = [b[0] + nx * e, b[1] + ny * e], c3 = [b[0] - nx * e, b[1] - ny * e];
      put(c0[0], c0[1], a, b, q.h); put(c1[0], c1[1], a, b, q.h); put(c2[0], c2[1], a, b, q.h);
      put(c1[0], c1[1], a, b, q.h); put(c3[0], c3[1], a, b, q.h); put(c2[0], c2[1], a, b, q.h);
    }
    const pr = R.progs.stroke, c = lin(color);
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uMVP'), false, mvp);
    gl.uniform4f(pr.u('uColor'), c[0], c[1], c[2], c[3]);
    gl.uniform1f(pr.u('uOpacity'), opacity);
    gl.bindVertexArray(R.strokeV.vao); gl.bindBuffer(gl.ARRAY_BUFFER, R.strokeV.buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    gl.blendEquation(gl.MAX);
    gl.drawArrays(gl.TRIANGLES, 0, quads.length * 6);
    gl.blendEquation(gl.FUNC_ADD);
  };
  R.drawItems = function (items, mvp, opacity, depthOn) {
    state2D(depthOn);
    for (const it of items) {
      if (it.kind === 'fill') R.drawFill(it.pts, it.tris, it.color, mvp, opacity, it.gradient ? it : null);
      else if (it.kind === 'stroke') R.drawStroke(it.contours, it.width, it.color, mvp, opacity);
    }
  };
  R.drawQuad = function (tex, w, h, mvp, opacity, depthOn, solid) {
    state2D(depthOn);
    if (depthOn) gl.depthMask(opacity > 0.5);
    const pr = R.progs.tex;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uMVP'), false, mvp);
    gl.uniform1f(pr.u('uOpacity'), opacity);
    gl.uniform1i(pr.u('uSolid'), solid ? 1 : 0);
    if (solid) { const c = lin(solid); gl.uniform4f(pr.u('uColor'), c[0], c[1], c[2], c[3]); }
    else bindTex(0, tex);
    gl.uniform1i(pr.u('uTex'), 0);
    gl.bindVertexArray(R.quadV.vao); gl.bindBuffer(gl.ARRAY_BUFFER, R.quadV.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, w, 0, 1, 1, 0, h, 0, 0, w, h, 1, 0]), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
  };

  // ---------------- 网格 ----------------
  R.meshEntry = function (mesh) {
    let e = R.meshCache.get(mesh);
    if (e) { e.used = R.frame; return e; }
    e = { vao: gl.createVertexArray(), vb: gl.createBuffer(), nb: gl.createBuffer(), eb: gl.createBuffer(), count: mesh.idx.length, used: R.frame };
    gl.bindVertexArray(e.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, e.vb); gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, e.nb); gl.bufferData(gl.ARRAY_BUFFER, mesh.nrm, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e.eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    R.meshCache.set(mesh, e);
    if (R.meshCache.size > 400) { const it = R.meshCache.entries(); for (const [m, en] of it) { if (en.used < R.frame - 3) { gl.deleteVertexArray(en.vao); gl.deleteBuffer(en.vb); gl.deleteBuffer(en.nb); gl.deleteBuffer(en.eb); R.meshCache.delete(m); } } }
    return e;
  };
  function setLights(pr, lights, shadowIdx) {
    const lp = new Float32Array(16), ld = new Float32Array(16), lc = new Float32Array(12);
    lights.slice(0, 4).forEach((l, i) => {
      if (l.type === 'point') { lp[i * 4] = l.pos[0]; lp[i * 4 + 1] = l.pos[1]; lp[i * 4 + 2] = l.pos[2]; lp[i * 4 + 3] = 1; }
      else { ld[i * 4] = l.dir[0]; ld[i * 4 + 1] = l.dir[1]; ld[i * 4 + 2] = l.dir[2]; }
      ld[i * 4 + 3] = (i === shadowIdx ? -1 : 1) * l.k;
      lc[i * 3] = l.color[0]; lc[i * 3 + 1] = l.color[1]; lc[i * 3 + 2] = l.color[2];
    });
    gl.uniform1i(pr.u('uNumL'), Math.min(4, lights.length));
    gl.uniform4fv(pr.u('uLPos'), lp); gl.uniform4fv(pr.u('uLDir'), ld); gl.uniform3fv(pr.u('uLCol'), lc);
  }
  R.drawMesh = function (ctx, comp, layer, mesh, mats, cam, lights, shadow, opacity) {
    const pr = R.progs.mesh, e = R.meshEntry(mesh), mat = layer.material;
    const base = E.val(ctx, layer, mat.baseColor), ec = E.val(ctx, layer, mat.emissiveColor);
    let b = lin(base);
    // 显示节点的颜色输入可覆盖基础色
    if (layer.sourceNode) {
      const dn = comp.nodeGraph.nodes.find((n) => n.id === layer.sourceNode);
      if (dn) { const src = N.sourceOf(comp.nodeGraph, dn.id, 'color'); if (src) { const o = N.output(ctx, comp, src.node.id, src.port); if (o && o.value) b = lin(o.value); } }
    }
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uMVP'), false, mats.vp);
    gl.uniform3fv(pr.u('uCam'), cam.eye);
    gl.uniform4f(pr.u('uBase'), b[0], b[1], b[2], 1);
    gl.uniform1f(pr.u('uMetal'), E.val(ctx, layer, mat.metalness));
    gl.uniform1f(pr.u('uRough'), E.val(ctx, layer, mat.roughness));
    const el = lin(ec);
    gl.uniform3f(pr.u('uEmisCol'), el[0], el[1], el[2]);
    gl.uniform1f(pr.u('uEmis'), E.val(ctx, layer, mat.emissive));
    gl.uniform1f(pr.u('uOpacity'), opacity);
    gl.uniform1f(pr.u('uEnv'), 1.0);
    gl.uniform1f(pr.u('uReceive'), layer.receiveShadow ? 1 : 0);
    gl.uniform1f(pr.u('uShadowOn'), shadow && shadow.on ? 1 : 0);
    if (shadow && shadow.on) { gl.uniformMatrix4fv(pr.u('uShadowMat'), false, shadow.mat); bindTex(1, Tg.shadow); }
    gl.uniform1i(pr.u('uShadow'), 1);
    setLights(pr, lights, shadow && shadow.on ? shadow.idx : -1);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(e.vao);
    gl.drawElements(gl.TRIANGLES, e.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  };

  // 阴影：选一个投射阴影的光源，渲染深度图
  R.renderShadow = function (ctx, comp, lights) {
    const idx = lights.findIndex((l) => l.castShadow);
    if (idx < 0) return { on: false };
    const L = lights[idx], casters = [];
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const l of comp.layers) {
      if (l.type !== 'geometry' || !l.castShadow || !E.layerVisible(ctx, l) || E.opacity(ctx, l) < 0.5) continue;
      const g = N.layerGeometry(ctx, comp, l);
      if (!g || !g.mesh.idx.length) continue;
      casters.push(g.mesh);
      const b = Mesh.bbox(g.mesh);
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); z0 = Math.min(z0, b.z0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); z1 = Math.max(z1, b.z1);
    }
    if (!casters.length) return { on: false };
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r = Math.max(20, 0.5 * Math.hypot(x1 - x0, y1 - y0, z1 - z0));
    let vp;
    if (L.type === 'point') {
      const d = V.dist(L.pos, c);
      if (d < r * 1.05) return { on: false };
      const fov = U.clamp(2 * Math.atan(r / d) * 1.15 / U.DEG + 4, 15, 130);
      vp = m4.mul(m4.perspective(fov, 1, Math.max(5, d - r * 1.3), d + r * 1.3), m4.lookAt(L.pos, c, [0, -1, 0]));
    } else {
      const eye = V.addScaled(c, L.dir, -(r * 2 + 600));
      vp = m4.mul(m4.ortho(-r, r, r, -r, 1, r * 4 + 1200), m4.lookAt(eye, c, [0, -1, 0]));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.5, 6);
    const pr = R.progs.depth;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(pr.u('uMVP'), false, vp);
    for (const m of casters) { const e = R.meshEntry(m); gl.bindVertexArray(e.vao); gl.drawElements(gl.TRIANGLES, e.count, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    const bias = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);
    return { on: true, idx: idx, mat: m4.mul(bias, vp) };
  };

  // ---------------- 效果 ----------------
  R.blurTo = function (src, sigma, outFbo) {
    const w = Tg.w, h = Tg.h;
    if (sigma < 0.25) { R.fs(R.progs.copy, outFbo, w, h, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 1); }); return; }
    const level = sigma > 20 ? 2 : sigma > 7 ? 1 : 0, s = sigma / (1 << level);
    let a, b, ww, hh, tmp;
    if (level === 0) { a = src; b = Tg.blurTmp; ww = w; hh = h; tmp = Tg.blurTmp; }
    else if (level === 1) { a = Tg.h1.tex; b = Tg.h2; ww = w >> 1; hh = h >> 1; tmp = Tg.h2; R.fs(R.progs.copy, Tg.h1.fbo, ww, hh, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 1); }); }
    else { a = Tg.q1.tex; b = Tg.q2; ww = w >> 2; hh = h >> 2; tmp = Tg.q2; R.fs(R.progs.copy, Tg.q1.fbo, ww, hh, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 1); }); }
    const pr = R.progs.blur;
    R.fs(pr, tmp.fbo, ww, hh, (p) => { bindTex(0, a); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 1 / ww, 0); gl.uniform1f(p.u('uSigma'), s); });
    const vTarget = level === 0 ? outFbo : (level === 1 ? Tg.h1.fbo : Tg.q1.fbo);
    R.fs(pr, vTarget, ww, hh, (p) => { bindTex(0, tmp.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 0, 1 / hh); gl.uniform1f(p.u('uSigma'), s); });
    if (level > 0) R.fs(R.progs.copy, outFbo, w, h, (p) => { bindTex(0, level === 1 ? Tg.h1.tex : Tg.q1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 1); });
  };
  R.applyEffect = function (fx, ctx, layer, src, dst, scale, timeSeed) {
    const w = Tg.w, h = Tg.h, P = R.progs, v = (k) => E.val(ctx, layer, fx.params[k]);
    const dstTex = dst.tex, dstFbo = dst.fbo;
    switch (fx.type) {
      case 'blur': R.blurTo(src, v('radius') * scale, dstFbo); return dstTex;
      case 'glow': {
        const sig = Math.max(0.5, v('radius') * scale), col = lin(v('color'));
        R.fs(P.thresh, Tg.h1.fbo, w >> 1, h >> 1, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uThreshold'), v('threshold')); });
        const pr = P.blur;
        R.fs(pr, Tg.h2.fbo, w >> 1, h >> 1, (p) => { bindTex(0, Tg.h1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 1 / (w >> 1), 0); gl.uniform1f(p.u('uSigma'), sig / 2); });
        R.fs(pr, Tg.h1.fbo, w >> 1, h >> 1, (p) => { bindTex(0, Tg.h2.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 0, 1 / (h >> 1)); gl.uniform1f(p.u('uSigma'), sig / 2); });
        R.fs(P.copy, Tg.q1.fbo, w >> 2, h >> 2, (p) => { bindTex(0, Tg.h1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 1); });
        R.fs(pr, Tg.q2.fbo, w >> 2, h >> 2, (p) => { bindTex(0, Tg.q1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 1 / (w >> 2), 0); gl.uniform1f(p.u('uSigma'), sig / 2); });
        R.fs(pr, Tg.q1.fbo, w >> 2, h >> 2, (p) => { bindTex(0, Tg.q2.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform2f(p.u('uDir'), 0, 1 / (h >> 2)); gl.uniform1f(p.u('uSigma'), sig / 2); });
        R.fs(P.glow, dstFbo, w, h, (p) => { bindTex(0, src); bindTex(1, Tg.h1.tex); bindTex(2, Tg.q1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1i(p.u('uG1'), 1); gl.uniform1i(p.u('uG2'), 2); gl.uniform4f(p.u('uColor'), col[0], col[1], col[2], 1); gl.uniform1f(p.u('uIntensity'), v('intensity')); });
        return dstTex;
      }
      case 'shadow': {
        const soft = v('softness') * scale, ang = v('angle') * U.DEG, dist = v('distance') * scale, col = lin(v('color'));
        const lvl = soft > 7 ? Tg.h1 : Tg.blurTmp, lf = soft > 7 ? Tg.h1.fbo : Tg.blurTmp.fbo, lw = soft > 7 ? w >> 1 : w, lh = soft > 7 ? h >> 1 : h;
        R.blurTo(src, soft, lf);
        R.fs(P.shadow, dstFbo, w, h, (p) => { bindTex(0, src); bindTex(1, lvl.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1i(p.u('uSh'), 1); gl.uniform2f(p.u('uOff'), (Math.cos(ang) * dist) / w, -(Math.sin(ang) * dist) / h); gl.uniform4f(p.u('uColor'), col[0], col[1], col[2], col[3]); gl.uniform1f(p.u('uOpacity'), v('opacity') / 100); });
        void lw; void lh;
        return dstTex;
      }
      case 'hsl': R.fs(P.hsl, dstFbo, w, h, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uHue'), v('hue')); gl.uniform1f(p.u('uSat'), v('saturation') / 100); gl.uniform1f(p.u('uLight'), v('lightness') / 100); }); return dstTex;
      case 'vignette': R.fs(P.vig, dstFbo, w, h, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uAmount'), v('amount')); gl.uniform1f(p.u('uRadius'), v('radius')); gl.uniform1f(p.u('uFeather'), v('feather')); gl.uniform1f(p.u('uAspect'), w / h); }); return dstTex;
      case 'grain': R.fs(P.grain, dstFbo, w, h, (p) => { bindTex(0, src); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uAmount'), v('amount')); gl.uniform1f(p.u('uSize'), v('size')); gl.uniform1f(p.u('uSeed'), v('seed') + timeSeed * 7.31); gl.uniform2f(p.u('uRes'), w, h); }); return dstTex;
    }
    return src;
  };
  function maskMul(src, mask, invert, mode, dst) {
    R.fs(R.progs.maskMul, dst.fbo, Tg.w, Tg.h, (p) => { bindTex(0, src); bindTex(1, mask); gl.uniform1i(p.u('uTex'), 0); gl.uniform1i(p.u('uMask'), 1); gl.uniform1f(p.u('uInvert'), invert ? 1 : 0); gl.uniform1i(p.u('uMode'), mode || 0); });
    return dst.tex;
  }

  // ---------------- 图层：绘制 → 隔离 → 蒙版 / 遮罩 → 效果 → 混合 ----------------
  R.isolated = function (ctx, comp, layer, mvp, depthOn, drawFn, opacity, opts) {
    opts = opts || {};
    const scale = Tg.w / comp.width, w = Tg.w, h = Tg.h;
    const hasFx = layer.effects.some((e) => e.enabled);
    const hasMask = layer.masks.some((m) => m.enabled);
    const matte = layer.trackMatte && layer.trackMatte.mode !== 'none' && layer.trackMatte.layerId ? layer.trackMatte : null;
    const needs = hasFx || hasMask || matte || layer.blend !== 'normal' || opacity < 0.999 || opts.force;
    if (!needs) { gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msMain.fbo); gl.viewport(0, 0, w, h); drawFn(); return; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msLayer.fbo); gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.depthMask(false); gl.clear(gl.COLOR_BUFFER_BIT);
    drawFn();
    R.resolve(Tg.msLayer.fbo, Tg.layer.fbo, null);
    let src = Tg.layer.tex, flip = false;
    const nxt = () => { flip = !flip; return flip ? Tg.b : Tg.a; };
    if (opts.brushes && opts.brushes.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msMask.fbo); gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      state2D(false);
      for (const b of opts.brushes) if (b.contour) R.drawStroke([b.contour], b.width, [1, 1, 1, 1], mvp, 1);
      R.resolve(Tg.msMask.fbo, Tg.m1.fbo, null);
      const d = nxt(); src = maskMul(src, Tg.m1.tex, false, 0, d);
    }
    if (hasMask) {
      let acc = Tg.m3, other = Tg.m4;
      R.fs(R.progs.copy, acc.fbo, w, h, (p) => { bindTex(0, Tg.m1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 0); });
      for (const mk of layer.masks) {
        if (!mk.enabled) continue;
        const cs = Shape.maskContours(ctx, layer, mk);
        gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msMask.fbo); gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        state2D(false);
        for (const c of cs) { const tri = G.triangulate([c]); if (tri.tris.length) R.drawFill(tri.pts, tri.tris, [1, 1, 1, E.val(ctx, layer, mk.opacity) / 100], mvp, 1, null); }
        R.resolve(Tg.msMask.fbo, Tg.m1.fbo, null);
        const feather = E.val(ctx, layer, mk.feather) * scale;
        let mtex = Tg.m1.tex;
        if (feather > 0.3) { R.blurTo(Tg.m1.tex, feather, Tg.m2.fbo); mtex = Tg.m2.tex; }
        maskMul(acc.tex, mtex, !!mk.inverted, 0, other);
        const t = acc; acc = other; other = t;
      }
      const d = nxt(); src = maskMul(src, acc.tex, false, 0, d);
    }
    if (matte) {
      const ml = M.layerById(comp, matte.layerId);
      if (ml && E.layerVisible(ctx, ml) && (ml.type === 'shape' || ml.type === 'text' || ml.type === 'precomp')) {
        const mm = ml.threeD ? m4.mul(opts.vp || R.info.vp, E.worldMatrix(ctx, ml)) : m4.mul(opts.ortho || R.info.ortho, E.worldMatrix(ctx, ml));
        const md = T.buildDraw(ctx, ml);
        gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msLayer.fbo); gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0); gl.depthMask(false); gl.clear(gl.COLOR_BUFFER_BIT);
        R.drawItems(md.items, mm, E.opacity(ctx, ml), false);
        R.resolve(Tg.msLayer.fbo, Tg.matte.fbo, null);
        const d = nxt();
        const inv = matte.mode === 'alphaInv' || matte.mode === 'lumaInv';
        src = maskMul(src, Tg.matte.tex, inv, matte.mode === 'luma' || matte.mode === 'lumaInv' ? 2 : 1, d);
      }
    }
    for (const fx of layer.effects) {
      if (!fx.enabled) continue;
      const d = nxt();
      src = R.applyEffect(fx, ctx, layer, src, d, scale, Math.floor(ctx.time * comp.fps + 0.5));
    }
    // 混合到主目标
    R.resolve(Tg.msMain.fbo, Tg.scene.fbo, null);
    R.fs(R.progs.blend, Tg.msMain.fbo, w, h, (p) => { bindTex(0, src); bindTex(1, Tg.scene.tex); gl.uniform1i(p.u('uSrc'), 0); gl.uniform1i(p.u('uDst'), 1); gl.uniform1i(p.u('uMode'), BLEND[layer.blend] || 0); gl.uniform1f(p.u('uOpacity'), opacity); });
  };

  function collectLights(ctx, comp) {
    const out = [];
    for (const l of comp.layers) {
      if (l.type !== 'light' || !E.layerVisible(ctx, l)) continue;
      const W = E.worldMatrix(ctx, l), col = E.val(ctx, l, l.light.color), I = E.val(ctx, l, l.light.intensity);
      const o = { type: l.light.type, color: col.map((x) => U.srgb2lin(U.clamp(x, 0, 1))), castShadow: !!l.light.castShadow, layer: l };
      if (l.light.type === 'point') { o.pos = m4.tp3(W, E.val(ctx, l, l.transform.position)); o.k = (I / 100) * 4.5; }
      else { o.dir = V.norm(m4.td(W, E.val(ctx, l, l.direction))); o.k = (I / 100) * 3; }
      out.push(o);
    }
    return out;
  }

  // ---------------- 合成渲染 ----------------
  R.renderComp = function (project, comp, t, view, depth) {
    const ctx = E.context(project, comp.id, t), w = Tg.w, h = Tg.h;
    const camLayer = view.mode === 'free' ? null : E.cameraLayer(comp);
    const cam = view.mode === 'free' ? view.freeCam : E.cameraState(ctx, camLayer);
    const mats = E.cameraMatrices(cam, comp.width / comp.height, NEAR, FAR);
    const ortho = m4.ortho(0, comp.width, comp.height, 0, -1, 1);
    R.info.vp = mats.vp; R.info.ortho = ortho; R.info.cam = cam; R.info.mats = mats;
    const lights = collectLights(ctx, comp);
    const shadow = depth < 2 ? R.renderShadow(ctx, comp, lights) : { on: false };
    const sub = depth > 0 ? Tg.sub(depth - 1) : null;
    const mainFbo = sub ? sub.ms.fbo : Tg.msMain.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, mainFbo); gl.viewport(0, 0, w, h);
    const bg = comp.bgColor || [0, 0, 0, 1], ba = bg[3] === undefined ? 1 : bg[3];
    gl.clearColor(U.srgb2lin(bg[0]) * ba, U.srgb2lin(bg[1]) * ba, U.srgb2lin(bg[2]) * ba, ba);
    gl.depthMask(true); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const matteSet = new Set();
    for (const l of comp.layers) if (l.trackMatte && l.trackMatte.mode !== 'none' && l.trackMatte.layerId) matteSet.add(l.trackMatte.layerId);
    let has3D = false;
    const layers = comp.layers.slice().reverse();
    for (const layer of layers) {
      if (matteSet.has(layer.id) || !E.layerVisible(ctx, layer)) continue;
      const opacity = E.opacity(ctx, layer);
      if (opacity <= 0.0005) continue;
      const W = E.worldMatrix(ctx, layer), is3D = !!layer.threeD;
      const mvp = is3D ? m4.mul(mats.vp, W) : m4.mul(ortho, W);
      if (is3D) has3D = true;
      switch (layer.type) {
        case 'shape': {
          const items = Shape.build(ctx, layer);
          R.isolated(ctx, comp, layer, mvp, is3D, () => R.drawItems(items, mvp, opacity, is3D), opacity, { vp: mats.vp, ortho: ortho });
          break;
        }
        case 'text': {
          const d = T.buildDraw(ctx, layer);
          const active = d.write < 1 && d.brushes.length > 0;
          R.isolated(ctx, comp, layer, mvp, is3D, () => R.drawItems(d.items, mvp, opacity, is3D), opacity, { force: active, brushes: active ? d.brushes : null, vp: mats.vp, ortho: ortho });
          break;
        }
        case 'precomp': {
          const sc = M.compById(project, layer.compId);
          if (!sc || depth > 3) break;
          const st = E.precompTime(ctx, layer);
          const tex = R.renderComp(project, sc, st, { mode: 'camera' }, depth + 1);
          R.info.vp = mats.vp; R.info.ortho = ortho; R.info.cam = cam; R.info.mats = mats;
          R.isolated(ctx, comp, layer, mvp, is3D, () => R.drawQuad(tex, sc.width, sc.height, mvp, opacity, is3D), opacity, { force: true, vp: mats.vp, ortho: ortho });
          break;
        }
        case 'geometry': {
          const g = N.layerGeometry(ctx, comp, layer);
          if (!g || !g.mesh.idx.length) break;
          R.isolated(ctx, comp, layer, mvp, true, () => R.drawMesh(ctx, comp, layer, g.mesh, mats, cam, lights, shadow, opacity), opacity, { vp: mats.vp, ortho: ortho });
          break;
        }
        case 'particles': {
          const data = S.buildRender(project, comp, layer, t, cam.eye);
          if (!data.count && !data.trailCount) break;
          R.isolated(ctx, comp, layer, mvp, true, () => R.drawParticles(data, mats, opacity), opacity, { vp: mats.vp, ortho: ortho });
          break;
        }
        case 'adjust': {
          const scale = w / comp.width;
          if (!layer.effects.some((e) => e.enabled) && !layer.masks.some((m) => m.enabled)) break;
          R.resolve(Tg.msMain.fbo, Tg.scene.fbo, null);
          let src = Tg.scene.tex, flip = false;
          const nxt = () => { flip = !flip; return flip ? Tg.b : Tg.a; };
          const hasMask = layer.masks.some((m) => m.enabled);
          if (hasMask) {
            let acc = Tg.m3, other = Tg.m4;
            R.fs(R.progs.copy, acc.fbo, w, h, (p) => { bindTex(0, Tg.m1.tex); gl.uniform1i(p.u('uTex'), 0); gl.uniform1f(p.u('uMul'), 0); });
            for (const mk of layer.masks) {
              if (!mk.enabled) continue;
              const cs = Shape.maskContours(ctx, layer, mk);
              gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.msMask.fbo); gl.viewport(0, 0, w, h);
              gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
              state2D(false);
              for (const c of cs) { const tri = G.triangulate([c]); if (tri.tris.length) R.drawFill(tri.pts, tri.tris, [1, 1, 1, E.val(ctx, layer, mk.opacity) / 100], mvp, 1, null); }
              R.resolve(Tg.msMask.fbo, Tg.m1.fbo, null);
              const feather = E.val(ctx, layer, mk.feather) * scale;
              let mtex = Tg.m1.tex;
              if (feather > 0.3) { R.blurTo(Tg.m1.tex, feather, Tg.m2.fbo); mtex = Tg.m2.tex; }
              maskMul(acc.tex, mtex, !!mk.inverted, 0, other);
              const tt = acc; acc = other; other = tt;
            }
            const d = nxt(); src = maskMul(src, acc.tex, false, 0, d);
          }
          for (const fx of layer.effects) {
            if (!fx.enabled) continue;
            const d = nxt();
            src = R.applyEffect(fx, ctx, layer, src, d, scale, Math.floor(t * comp.fps + 0.5));
          }
          R.fs(R.progs.blend, Tg.msMain.fbo, w, h, (p) => { bindTex(0, src); bindTex(1, Tg.scene.tex); gl.uniform1i(p.u('uSrc'), 0); gl.uniform1i(p.u('uDst'), 1); gl.uniform1i(p.u('uMode'), 0); gl.uniform1f(p.u('uOpacity'), opacity); });
          break;
        }
      }
    }
    if (sub) { R.resolve(mainFbo, sub.fbo, null); return sub.tex; }
    R.resolve(mainFbo, Tg.scene.fbo, Tg.sceneDepthFbo);
    if (cam.aperture > 0.001 && has3D) {
      const hh = h;
      R.fs(R.progs.dof, Tg.a.fbo, w, h, (p) => {
        bindTex(0, Tg.scene.tex); bindTex(1, Tg.depth);
        gl.uniform1i(p.u('uColor'), 0); gl.uniform1i(p.u('uDepth'), 1);
        gl.uniform2f(p.u('uTexel'), 1 / w, 1 / h);
        gl.uniform1f(p.u('uNear'), NEAR); gl.uniform1f(p.u('uFar'), FAR);
        gl.uniform1f(p.u('uFocus'), cam.focus); gl.uniform1f(p.u('uAperture'), cam.aperture);
        gl.uniform1f(p.u('uMaxCoc'), 0.024 * hh);
        gl.uniform1f(p.u('uK'), (hh / 2) / Math.tan(cam.fov * U.DEG / 2) * 0.05);
      });
      return Tg.a.tex;
    }
    return Tg.scene.tex;
  };

  R.drawParticles = function (data, mats, opacity) {
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    if (data.trailCount > 0) {
      const pr = R.progs.trail;
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u('uVP'), false, mats.vp);
      gl.uniform1f(pr.u('uGain'), 2.2 * opacity);
      gl.bindVertexArray(R.trailV.vao); gl.bindBuffer(gl.ARRAY_BUFFER, R.trailV.buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.trailVerts.subarray(0, data.trailCount * 7), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, data.trailCount);
    }
    if (data.count > 0) {
      const inst = data.inst, n = data.count;
      for (let i = 0; i < n; i++) { const o = i * 8; inst[o + 4] = Math.pow(inst[o + 4], 2.2); inst[o + 5] = Math.pow(inst[o + 5], 2.2); inst[o + 6] = Math.pow(inst[o + 6], 2.2); }
      const pr = R.progs.part;
      gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u('uView'), false, mats.view);
      gl.uniformMatrix4fv(pr.u('uProj'), false, mats.proj);
      gl.uniform1f(pr.u('uGain'), 2.4 * opacity);
      gl.bindVertexArray(R.partVAO); gl.bindBuffer(gl.ARRAY_BUFFER, R.partBuf);
      gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, n * 8), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
  };

  // ---------------- 顶层：运动模糊取样 + 输出 ----------------
  R.render = function (project, comp, time, view) {
    const t0 = performance.now();
    R.frame++;
    const cw = R.canvas.width, ch = R.canvas.height, dpr = view.dpr || 1;
    let w = Math.round(comp.width * view.zoom * dpr), h = Math.round(comp.height * view.zoom * dpr);
    const maxPix = 3840 * 2160;
    if (w * h > maxPix) { const k = Math.sqrt(maxPix / (w * h)); w = Math.round(w * k); h = Math.round(h * k); }
    w = Math.max(32, w & ~1); h = Math.max(32, h & ~1);
    if (!R.targets || R.targets.w !== w || R.targets.h !== h) R.ensureTargets(w, h);
    Tg = R.targets;
    const mb = comp.motionBlur || {};
    const useMB = mb.enabled && comp.layers.some((l) => l.motionBlur && l.enabled && ['shape', 'text', 'precomp', 'geometry', 'particles', 'adjust'].indexOf(l.type) >= 0);
    const samples = useMB ? U.clamp(mb.samples || 8, 2, 32) : 1;
    const shutter = (mb.shutterAngle === undefined ? 180 : mb.shutterAngle) / 360 / comp.fps, phase = (mb.shutterPhase === undefined ? -90 : mb.shutterPhase) / 360;
    let result = null;
    for (let s = 0; s < samples; s++) {
      const ts = samples === 1 ? time : Math.max(0, time + shutter * ((s + 0.5) / samples + phase));
      const tex = R.renderComp(project, comp, ts, view, 0);
      if (samples === 1) result = tex;
      else {
        if (s === 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.acc.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, Tg.acc.fbo); gl.viewport(0, 0, w, h);
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(R.progs.copy.p); bindTex(0, tex); gl.uniform1i(R.progs.copy.u('uTex'), 0); gl.uniform1f(R.progs.copy.u('uMul'), 1 / samples);
        gl.bindVertexArray(R.fsVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
      }
    }
    if (samples > 1) result = Tg.acc.tex;
    R.info = Object.assign(R.info, { w: w, h: h, cw: cw, ch: ch, dpr: dpr, zoom: view.zoom, panX: view.panX || 0, panY: view.panY || 0, comp: comp, time: time, cssW: cw / dpr, cssH: ch / dpr });
    R.fs(R.progs.present, null, cw, ch, (p) => {
      bindTex(0, result); gl.uniform1i(p.u('uTex'), 0);
      gl.uniform2f(p.u('uCenter'), cw / 2 + (view.panX || 0) * dpr, ch / 2 - (view.panY || 0) * dpr);
      gl.uniform2f(p.u('uSize'), w, h);
      gl.uniform1f(p.u('uExposure'), view.exposure || 1);
      gl.uniform1i(p.u('uChecker'), view.checker ? 1 : 0);
    });
    R.stats.ms = performance.now() - t0; R.stats.samples = samples;
  };

  // ---------------- 屏幕 ↔ 世界 ----------------
  R.project = function (p) { // 世界 → 画布 CSS 像素（三维）
    const i = R.info, q = m4.tp(i.vp, p);
    if (q[3] <= 1e-6) return null;
    return { x: (q[0] / q[3] * 0.5) * i.comp.width + i.cssW / 2 + i.panX, y: (-q[1] / q[3] * 0.5) * i.comp.height + i.cssH / 2 + i.panY, depth: q[3] };
  };
  R.project2 = function (p) { // 合成坐标 → 画布 CSS 像素（二维）
    const i = R.info;
    return { x: p[0] - i.comp.width / 2 + i.cssW / 2 + i.panX, y: p[1] - i.comp.height / 2 + i.cssH / 2 + i.panY, depth: 0 };
  };
  R.unproject2 = function (sx, sy) {
    const i = R.info;
    return [sx - i.cssW / 2 - i.panX + i.comp.width / 2, sy - i.cssH / 2 - i.panY + i.comp.height / 2];
  };
  R.ray = function (sx, sy) {
    const i = R.info, cx = R.unproject2(sx, sy);
    const nx = (cx[0] / i.comp.width) * 2, ny = -(cx[1] / i.comp.height) * 2;
    const inv = m4.invert(i.vp);
    const a = m4.tp(inv, [nx, ny, -1]), b = m4.tp(inv, [nx, ny, 1]);
    const o = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], e = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    return { o: o, d: V.norm(V.sub(e, o)) };
  };
  const bvhCache = new WeakMap();
  R.bvhOf = function (mesh) { let b = bvhCache.get(mesh); if (!b) { b = new Mesh.BVH(mesh.pos, mesh.idx); bvhCache.set(mesh, b); } return b; };
  R.pick = function (sx, sy, meshes) { // 返回最近命中 {mesh, t, p, n}
    const ray = R.ray(sx, sy); let best = null;
    for (const m of meshes) {
      const h = R.bvhOf(m).raycast(ray.o, ray.d, 1e6);
      if (h && (!best || h.t < best.t)) best = { mesh: m, t: h.t, p: h.p, n: h.n };
    }
    return best;
  };
})();
