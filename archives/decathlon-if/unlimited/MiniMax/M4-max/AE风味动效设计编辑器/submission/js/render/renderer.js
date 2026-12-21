/* 渲染管线（WebGL 2）：二维图层合成（蒙版/效果/混合/调整层/预合成/运动模糊）与三维场景（挤出实体、材质、灯光、阴影、摄像机、景深、粒子） */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, M = AE.Model, C = AE.Content, G = AE.Geom, P = AE.Path, GLX = AE.GL, SH = AE.Shaders, PS = AE.Particles;
  const R = (AE.Renderer = {});
  let gl = null, canvas = null;
  const prog = {}, dyn = {};
  const pool = [], msaas = new Map();
  let frameNo = 0; // 每帧加一：用于「本帧是否仍在使用」的判断，淘汰缓存时不会删掉正在用的资源
  let shadowRT = null, envCube = null, envFbo = null;
  const stats = (R.stats = { layers: 0, passes: 0, tris: 0, particles: 0, ms: 0, groups: 0 });
  const SAMPLES = 4, SHADOW_SIZE = 2048;

  R.init = (cv) => {
    canvas = cv;
    gl = GLX.create(cv);
    if (!gl) return false;
    const mk = (name, vs, fs) => { prog[name] = GLX.program(gl, vs, fs, name); };
    mk('flat', SH.flatVS, SH.flatFS); mk('blit', GLX.VS_FULL, SH.blitFS); mk('comp', GLX.VS_FULL, SH.compFS); mk('mul', GLX.VS_FULL, SH.mulFS);
    mk('add', GLX.VS_FULL, SH.addFS); mk('luma', GLX.VS_FULL, SH.lumaFS); mk('thresh', GLX.VS_FULL, SH.threshFS); mk('shadow', GLX.VS_FULL, SH.shadowFS); mk('blur', GLX.VS_FULL, SH.blurFS);
    mk('mix', GLX.VS_FULL, SH.mixFS); mk('hsl', GLX.VS_FULL, SH.hslFS); mk('tint', GLX.VS_FULL, SH.tintFS); mk('exposure', GLX.VS_FULL, SH.exposureFS);
    mk('vignette', GLX.VS_FULL, SH.vignetteFS); mk('grain', GLX.VS_FULL, SH.grainFS); mk('balance', GLX.VS_FULL, SH.balanceFS);
    mk('pbr', SH.pbrVS, SH.pbrFS); mk('depth', SH.depthVS, SH.depthFS); mk('quad', SH.quadVS, SH.quadFS);
    mk('part', SH.partVS, SH.partFS); mk('trail', SH.trailVS, SH.trailFS); mk('dof', GLX.VS_FULL, SH.dofFS); mk('env', GLX.VS_FULL, SH.envFS); mk('present', GLX.VS_FULL, SH.presentFS);
    dyn.fill = GLX.dyn(gl, 'p'); dyn.stroke = GLX.dyn(gl, 'p'); dyn.quad = GLX.dyn(gl, 'p');
    // 粒子实例缓冲
    dyn.part = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), cap: 0, n: 0 };
    gl.bindVertexArray(dyn.part.vao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, dyn.part.vbo);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 44, 0); gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, 44, 12); gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 44, 24); gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8); gl.vertexAttribPointer(8, 4, gl.FLOAT, false, 44, 28); gl.vertexAttribDivisor(8, 1);
    gl.bindVertexArray(null);
    dyn.trail = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer(), cap: 0, icap: 0, n: 0 };
    gl.bindVertexArray(dyn.trail.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dyn.trail.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 48, 28);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 48, 32);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dyn.trail.ibo);
    gl.bindVertexArray(null);
    // 三维平面四边形（位置 + uv）
    dyn.plane = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer() };
    gl.bindVertexArray(dyn.plane.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dyn.plane.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dyn.plane.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    // 阴影贴图
    shadowRT = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowRT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    // 环境立方体贴图
    envCube = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, envCube);
    for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, GLX.floatRT ? gl.RGBA16F : gl.RGBA8, 128, 128, 0, gl.RGBA, GLX.floatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    envFbo = gl.createFramebuffer();
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    for (let f = 0; f < 6; f++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, envFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, envCube, 0);
      gl.viewport(0, 0, 128, 128);
      prog.env.use().set.u_face(f);
      gl.bindVertexArray(GLX.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, envCube); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    R.gl = gl; R.prog = prog;
    return true;
  };

  /* ---------- 资源池 ---------- */
  function acquire(w, h, o) {
    const depth = !!(o && o.depth);
    for (let i = 0; i < pool.length; i++) { const rt = pool[i]; if (!rt.used && rt.w === w && rt.h === h && rt.depth === depth) { rt.used = true; rt.last = frameNo; return rt; } }
    const rt = GLX.target(gl, w, h, o);
    rt.used = true; rt.last = frameNo; pool.push(rt);
    return rt;
  }
  const release = (rt) => { if (rt) rt.used = false; };
  function resetPool() {
    frameNo++;
    for (const rt of pool) rt.used = false;
    // 尺寸随内容变化的临时目标（例如修剪路径动画中的平面图层）会不断产生新尺寸：只保留最近两帧用过的
    if (pool.length > 90) { const keep = pool.filter((rt) => rt.last >= frameNo - 2); for (const rt of pool) if (keep.indexOf(rt) < 0) GLX.freeTarget(gl, rt); pool.length = 0; pool.push(...keep); }
  }
  function getMsaa(w, h) {
    const k = w + 'x' + h;
    let m = msaas.get(k);
    if (!m) {
      m = GLX.msaa(gl, w, h, SAMPLES); msaas.set(k, m);
      // 只淘汰本帧没用过的尺寸：同一帧里主画面与各个平面图层用不同尺寸，删掉正在用的帧缓冲会导致渲染出错
      if (msaas.size > 12) for (const [key, v] of msaas) { if (key !== k && v.frame !== frameNo) { GLX.freeMsaa(gl, v); msaas.delete(key); break; } }
    }
    m.frame = frameNo;
    return m;
  }
  function bind(rt) { gl.bindFramebuffer(gl.FRAMEBUFFER, rt ? rt.fbo : null); gl.viewport(0, 0, rt ? rt.w : canvas.width, rt ? rt.h : canvas.height); }
  function fs(p, rt, setup) {
    bind(rt); p.use();
    if (setup) setup(p);
    gl.bindVertexArray(GLX.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    stats.passes++;
  }
  const noBlend = () => { gl.disable(gl.BLEND); };
  const lin = (c) => U.color.toLinear(c);
  function premul(c, opacity) { const l = lin(c), a = (c[3] === undefined ? 1 : c[3]) * opacity; return [l[0] * a, l[1] * a, l[2] * a, a]; }
  function resolve(m, rt, withDepth) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, m.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.fbo);
    gl.blitFramebuffer(0, 0, m.w, m.h, 0, 0, rt.w, rt.h, gl.COLOR_BUFFER_BIT | (withDepth ? gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT : 0), gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------- 二维绘制 ---------- */
  const scratch = new Float32Array(1 << 16);
  function fillVerts(tri) {
    const n = tri.pos.length / 2;
    if (n * 3 > scratch.length) { const v = new Float32Array(n * 3); for (let i = 0, j = 0; i < tri.pos.length; i += 2, j += 3) { v[j] = tri.pos[i]; v[j + 1] = tri.pos[i + 1]; } return v; }
    for (let i = 0, j = 0; i < tri.pos.length; i += 2, j += 3) { scratch[j] = tri.pos[i]; scratch[j + 1] = tri.pos[i + 1]; scratch[j + 2] = 0; }
    return scratch.subarray(0, n * 3);
  }
  // 把一组绘制（填充/描边）画进当前绑定的帧缓冲
  function drawDraws(draws, mvp) {
    const p = prog.flat.use();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    p.set.u_mvp(GLX.f32(mvp, 16));
    for (const d of draws) {
      if (d.fill && d.fill.opacity > 0.01 && d.fill.color[3] > 0) {
        const solid = C.solidOf(d.cnts, d.fill.rule);
        if (!solid.length) continue;
        const tri = P.triangulate(solid);
        if (!tri.idx.length) continue;
        GLX.dynUpload(gl, dyn.fill, fillVerts(tri), tri.idx);
        p.set.u_color(premul(d.fill.color, d.fill.opacity / 100));
        gl.bindVertexArray(dyn.fill.vao);
        gl.drawElements(gl.TRIANGLES, tri.idx.length, gl.UNSIGNED_INT, 0);
        stats.tris += tri.idx.length / 3;
      }
      if (d.stroke && d.stroke.opacity > 0.01 && d.stroke.width > 0 && d.stroke.color[3] > 0) {
        const sm = P.strokeMesh(d.cnts, d.stroke.width, d.stroke.cap, d.stroke.join);
        if (!sm.idx.length) continue;
        GLX.dynUpload(gl, dyn.stroke, xyz(sm.pos), sm.idx);
        p.set.u_color(premul(d.stroke.color, d.stroke.opacity / 100));
        // 模板：每像素只画一次，避免线段接头处重复混合
        gl.enable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.stencilFunc(gl.EQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        gl.bindVertexArray(dyn.stroke.vao);
        gl.drawElements(gl.TRIANGLES, sm.idx.length, gl.UNSIGNED_INT, 0);
        gl.disable(gl.STENCIL_TEST);
        stats.tris += sm.idx.length / 3;
      }
    }
    gl.bindVertexArray(null);
  }
  // 二维点数组 [x0,y0,x1,y1…] → 三维顶点 [x,y,0,…]
  const scratch2 = new Float32Array(1 << 16);
  function xyz(p2) {
    const n = p2.length / 2;
    if (n * 3 > scratch2.length) { const v = new Float32Array(n * 3); for (let i = 0, j = 0; i < p2.length; i += 2, j += 3) { v[j] = p2[i]; v[j + 1] = p2[i + 1]; } return v; }
    for (let i = 0, j = 0; i < p2.length; i += 2, j += 3) { scratch2[j] = p2[i]; scratch2[j + 1] = p2[i + 1]; scratch2[j + 2] = 0; }
    return scratch2.subarray(0, n * 3);
  }
  const compToNdc = (W, H) => U.m4.compToNDC(W, H);

  /* ---------- 模糊 ---------- */
  function blur(src, radius, W, H) {
    // 大半径逐级减半降采样（双线性，等效盒式滤波），使降采样后的 sigma 不超过 8；
    // 取样间距不超过 1.5 像素，避免小亮点被稀疏取样成离散副本
    let f = 1;
    while (radius / f > 8 && f < 16) f *= 2;
    let a = src;
    noBlend();
    if (f > 1) {
      for (let k = f; k > 1; k >>= 1) {
        const d = acquire(Math.ceil(a.w / 2), Math.ceil(a.h / 2));
        fs(prog.blit, d, (p) => { p.set.u_tex(a.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
        if (a !== src) release(a);
        a = d;
      }
    }
    const sigma = Math.max(0.3, radius / f), spacing = U.clamp((3 * sigma) / 12, 1, 1.5);
    const b = acquire(a.w, a.h);
    fs(prog.blur, b, (p) => { p.set.u_tex(a.tex, gl.TEXTURE_2D); p.set.u_dir([1 / a.w, 0]); p.set.u_spacing(spacing); p.set.u_sigma(sigma); });
    const c = acquire(a.w, a.h);
    fs(prog.blur, c, (p) => { p.set.u_tex(b.tex, gl.TEXTURE_2D); p.set.u_dir([0, 1 / a.h]); p.set.u_spacing(spacing); p.set.u_sigma(sigma); });
    release(b); if (a !== src) release(a);
    return c;
  }

  /* ---------- 效果 ---------- */
  // 1×1 颜色纹理（缓存）
  const colorTexes = new Map();
  function colorTex(c) {
    const key = c.map((x) => Math.round(U.clamp(x, 0, 1) * 255)).join(',');
    let t = colorTexes.get(key);
    if (!t) {
      t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([+key.split(',')[0], +key.split(',')[1], +key.split(',')[2], 255]));
      colorTexes.set(key, t);
    }
    return t;
  }
  function applyEffect(fx, L, t, src, W, H, sc, comp) {
    const i = L.effects.indexOf(fx), b = 'effects.' + i + '.params.', out = acquire(W, H);
    const pv = (k) => M.evalProp(L, b + k, t);
    const colorPass = (name, setup) => { noBlend(); fs(prog[name], out, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); setup(p); }); return out; };
    switch (fx.type) {
      case 'gaussianBlur': { const r = Math.max(0, pv('radius')) * sc; if (r < 0.05) { release(out); return src; } const bl = blur(src, r, W, H); noBlend(); fs(prog.blit, out, (p) => { p.set.u_tex(bl.tex, gl.TEXTURE_2D); p.set.u_scale(1); }); release(bl); return out; }
      case 'glow': {
        const th = pv('threshold'), r = Math.max(0.5, pv('radius') * sc), k = pv('intensity'), col = lin(pv('color'));
        const a = acquire(W, H); noBlend(); fs(prog.thresh, a, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); p.set.u_threshold(th); });
        const bl = blur(a, r, W, H); release(a);
        if (col[0] < 0.999 || col[1] < 0.999 || col[2] < 0.999) {
          // 发光部分乘以颜色
          const t2 = acquire(W, H);
          noBlend(); fs(prog.blit, t2, (p) => { p.set.u_tex(bl.tex, gl.TEXTURE_2D); p.set.u_scale(k); });
          gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO);
          fs(prog.blit, t2, (p) => { p.set.u_tex(colorTex(col), gl.TEXTURE_2D); p.set.u_scale(1); });
          gl.disable(gl.BLEND);
          fs(prog.add, out, (p) => { p.set.u_a(src.tex, gl.TEXTURE_2D); p.set.u_b(t2.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
          release(t2);
        } else fs(prog.add, out, (p) => { p.set.u_a(src.tex, gl.TEXTURE_2D); p.set.u_b(bl.tex, gl.TEXTURE_2D); p.set.u_scale(k); });
        release(bl); return out;
      }
      case 'dropShadow': {
        const r = Math.max(0.5, pv('softness') * sc), ang = pv('angle') * U.DEG, dist = pv('distance') * sc, op = pv('opacity') / 100, col = pv('color');
        const a = acquire(W, H); noBlend(); fs(prog.mul, a, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); });
        const bl = blur(a, r, W, H); release(a);
        fs(prog.shadow, out, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); p.set.u_blur(bl.tex, gl.TEXTURE_2D); const c = lin(col); p.set.u_color([c[0], c[1], c[2], 1]); p.set.u_opacity(op); p.set.u_off([Math.cos(ang) * dist / W, -Math.sin(ang) * dist / H]); });
        release(bl); return out;
      }
      case 'hsl': return colorPass('hsl', (p) => { p.set.u_hue(pv('hue')); p.set.u_sat(pv('saturation')); p.set.u_light(pv('lightness')); });
      case 'tint': { const k = lin(pv('black')), w = lin(pv('white')); return colorPass('tint', (p) => { p.set.u_black([k[0], k[1], k[2]]); p.set.u_white([w[0], w[1], w[2]]); p.set.u_amount(pv('amount') / 100); }); }
      case 'exposure': return colorPass('exposure', (p) => { p.set.u_exposure(pv('exposure')); p.set.u_offset(pv('offset')); p.set.u_gamma(pv('gamma')); });
      case 'vignette': return colorPass('vignette', (p) => { p.set.u_amount(pv('amount') / 100); p.set.u_radius(pv('radius') / 50); p.set.u_soft(Math.max(0.01, pv('softness') / 50)); p.set.u_aspect([W / H, 1]); });
      // 颗粒逐帧变化；合成最后 1 秒定格，保证片尾画面完全停稳
      case 'grain': return colorPass('grain', (p) => { const fr = Math.floor(t * comp.fps + 0.5), hold = Math.floor(Math.max(0, comp.duration - 1) * comp.fps + 0.5); p.set.u_amount(pv('amount')); p.set.u_size(pv('size') * sc); p.set.u_seed(pv('seed') + Math.min(fr, hold) * 7.13); p.set.u_res([W, H]); });
      case 'colorBalance': { const s = pv('shadows'), m = pv('midtones'), h = pv('highlights'); return colorPass('balance', (p) => { p.set.u_shadows([s[0], s[1], s[2]]); p.set.u_mid([m[0], m[1], m[2]]); p.set.u_high([h[0], h[1], h[2]]); }); }
    }
    release(out);
    return src;
  }
  function applyEffects(L, t, src, W, H, sc, comp) {
    let cur = src;
    for (const fx of L.effects) {
      if (!fx.enabled) continue;
      const out = applyEffect(fx, L, t, cur, W, H, sc, comp);
      if (out !== cur) { if (cur !== src) release(cur); cur = out; }
    }
    return cur;
  }

  /* ---------- 蒙版 ---------- */
  function renderMasks(L, t, W, H, sc) {
    const masks = L.masks.filter((m) => m.visible);
    if (!masks.length) return null;
    const acc = acquire(W, H), tmp = acquire(W, H);
    const mvp = U.m4.mul(compToNdc(W, H), M.layerMatrix(L, t));
    const m = getMsaa(W, H);
    let first = true;
    for (const mk of masks) {
      const i = L.masks.indexOf(mk), op = M.evalProp(L, 'masks.' + i + '.opacity', t) / 100, fe = M.evalProp(L, 'masks.' + i + '.feather', t) * sc;
      const cnts = C.maskCnts(L, mk, t);
      if (!cnts.length) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      drawDraws([{ cnts, fill: { color: [1, 1, 1, 1], opacity: op * 100, rule: 'evenodd' }, stroke: null }], mvp);
      resolve(m, tmp, false);
      let src = tmp;
      if (fe > 0.3) { const bl = blur(tmp, fe, W, H); src = bl; var blurred = bl; }
      // 合成到 acc
      bind(acc);
      gl.enable(gl.BLEND);
      const add = mk.mode === 'add', sub = mk.mode === 'subtract';
      if (first) { gl.disable(gl.BLEND); if (mk.inverted) { gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); } else gl.blendFunc(gl.ONE, gl.ZERO); }
      else if (add && !mk.inverted) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if ((add && mk.inverted) || (sub && !mk.inverted)) gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      else if (sub && mk.inverted) gl.blendFuncSeparate(gl.DST_ALPHA, gl.ZERO, gl.ZERO, gl.SRC_ALPHA);
      else if (!mk.inverted) gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
      else gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      fs(prog.blit, acc, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
      gl.disable(gl.BLEND);
      if (src !== tmp) release(src);
      first = false;
    }
    release(tmp);
    return acc;
  }
  function applyMaskRT(rt, mask) {
    bind(rt);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.DST_ALPHA, gl.ZERO, gl.ZERO, gl.SRC_ALPHA);
    fs(prog.blit, rt, (p) => { p.set.u_tex(mask.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
    gl.disable(gl.BLEND);
  }

  // 蒙版 + 效果（返回最终 RT，可能与输入不同）
  function finish2D(L, t, rt, W, H, sc, comp) {
    const mk = renderMasks(L, t, W, H, sc);
    if (mk) { applyMaskRT(rt, mk); release(mk); }
    const fx = applyEffects(L, t, rt, W, H, sc, comp);
    if (fx !== rt) release(rt);
    return fx;
  }

  /* ---------- 合成到累积缓冲 ---------- */
  const BLEND = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };
  // 把 src 以混合模式和透明度合成到 dst 上；返回结果（可能是 dst 本身）
  function composite(dst, src, mode, opacity) {
    if (opacity <= 0.001) return dst;
    if (mode === 'normal' || mode === 'add' || mode === 'screen') {
      bind(dst);
      gl.enable(gl.BLEND);
      if (mode === 'normal') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      fs(prog.blit, dst, (p) => { p.set.u_tex(src.tex, gl.TEXTURE_2D); p.set.u_scale(opacity); });
      gl.disable(gl.BLEND);
      return dst;
    }
    const out = acquire(dst.w, dst.h);
    noBlend();
    fs(prog.comp, out, (p) => { p.set.u_dst(dst.tex, gl.TEXTURE_2D); p.set.u_src(src.tex, gl.TEXTURE_2D); p.set.u_mode(BLEND[mode] || 0); p.set.u_opacity(opacity); });
    return out;
  }

  /* ---------- 摄像机与灯光 ---------- */
  function cameraOf(comp, t) {
    const cam = M.activeCamera(comp, t), W = comp.width, H = comp.height, aspect = W / H;
    if (!cam) {
      const zf = 100000, vp = U.m4.orthoComp(W, H, zf);
      return { ortho: true, view: U.m4.ident(), proj: vp, viewProj: vp, pos: [W / 2, H / 2, 1e7], viewDir: [0, 0, -1], right: [1, 0, 0], near: zf, far: -zf, focus: 1000, aperture: 0, fov: 0, cam: null };
    }
    const pos = M.evalProp(cam, 'transform.position', t), poi = M.evalProp(cam, 'camera.poi', t), fov = M.evalProp(cam, 'camera.fov', t);
    const view = U.m4.lookAt(pos, poi), dist = Math.max(1, Math.hypot(poi[0] - pos[0], poi[1] - pos[1], poi[2] - pos[2]));
    const near = Math.max(1, dist * 0.02), far = dist * 12 + 20000, proj = U.m4.perspective(fov, aspect, near, far);
    return { ortho: false, view, proj, viewProj: U.m4.mul(proj, view), pos, viewDir: [-view[2], -view[6], -view[10]], right: [view[0], view[4], view[8]], near, far, focus: M.evalProp(cam, 'camera.focus', t), aperture: M.evalProp(cam, 'camera.aperture', t), fov, cam };
  }
  R.cameraOf = cameraOf;
  function lightsOf(comp, t) {
    const out = [];
    for (const L of comp.layers) {
      if (L.type !== 'light' || !M.layerActive(L, t)) continue;
      const pos = M.evalProp(L, 'transform.position', t), poi = M.evalProp(L, 'light.poi', t), col = lin(M.evalProp(L, 'light.color', t)), k = M.evalProp(L, 'light.intensity', t) / 100;
      let d = [poi[0] - pos[0], poi[1] - pos[1], poi[2] - pos[2]];
      const l = Math.hypot(d[0], d[1], d[2]) || 1; d = [d[0] / l, d[1] / l, d[2] / l];
      out.push({ L, kind: L.light.kind, pos, dir: d, color: [col[0] * k, col[1] * k, col[2] * k], falloff: Math.max(1, M.evalProp(L, 'light.falloff', t)), castShadow: L.light.castShadow });
    }
    return out;
  }
  const normalMat = (m) => { const inv = U.m4.invert(m), o = new Float32Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = inv[r * 4 + c]; return o; };
  function setLights(p, lights, shadow) {
    const dd = new Float32Array(12), dc = new Float32Array(12), pp = new Float32Array(12), pc = new Float32Array(12), pf = new Float32Array(4);
    let nd = 0, np = 0, sdir = -1;
    for (const l of lights) {
      if (l.kind === 'directional' && nd < 4) { dd.set(l.dir, nd * 3); dc.set(l.color, nd * 3); if (l === shadow) sdir = nd; nd++; }
      else if (l.kind !== 'directional' && np < 4) { pp.set(l.pos, np * 3); pc.set(l.color, np * 3); pf[np] = l.falloff; np++; }
    }
    p.set.u_numDir(nd); p.set.u_numPt(np); p.set.u_dirDir(dd); p.set.u_dirCol(dc); p.set.u_ptPos(pp); p.set.u_ptCol(pc); p.set.u_ptFall(pf);
    if (p.has('u_shadowDir')) p.set.u_shadowDir(sdir);
  }

  /* ---------- 三维场景 ---------- */
  function meshItem(L, tl) {
    const mesh = C.geoMesh(L, tl);
    if (!mesh || !mesh.ni) return null;
    const mat = M.layerMatrix(L, tl);
    const op = M.evalProp(L, 'transform.opacity', tl) / 100 * M.evalProp(L, 'geo.material.opacity', tl) / 100;
    return {
      kind: 'mesh', L, mesh, mat, nmat: normalMat(mat), opacity: op, opaque: op >= 0.999,
      base: lin(M.evalProp(L, 'geo.material.color', tl)).slice(0, 3), metallic: M.evalProp(L, 'geo.material.metallic', tl) / 100, roughness: M.evalProp(L, 'geo.material.roughness', tl),
      em: (() => { const e = lin(M.evalProp(L, 'geo.material.emissive', tl)), k = M.evalProp(L, 'geo.material.emissiveIntensity', tl); return [e[0] * k, e[1] * k, e[2] * k]; })(),
      detail: M.evalProp(L, 'geo.material.detail', tl), cast: L.geo.castShadow, receive: L.geo.receiveShadow, center: U.m4.point(mat, [0, 0, 0]),
    };
  }
  function planeItem(L, tl, sc, comp) {
    const b = C.layerBounds(L, tl), pad = 6;
    const x0 = b.x0 - pad, y0 = b.y0 - pad, w = Math.max(2, b.x1 - b.x0 + pad * 2), h = Math.max(2, b.y1 - b.y0 + pad * 2);
    const pw = U.clamp(Math.ceil(w * sc), 2, 4096), ph = U.clamp(Math.ceil(h * sc), 2, 4096);
    let rt = acquire(pw, ph);
    const m = getMsaa(pw, ph);
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    const sx = 2 / w, sy = -2 / h;
    const mvp = new Float64Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, -x0 * sx - 1, -y0 * sy + 1, 0, 1]);
    drawDraws(C.layerDraws(L, tl), mvp);
    resolve(m, rt, false);
    const mat = M.layerMatrix(L, tl);
    rt = finish2D(L, tl, rt, pw, ph, sc, comp);
    return { kind: 'plane', L, rt, x0, y0, w, h, mat, nmat: normalMat(mat), opacity: M.evalProp(L, 'transform.opacity', tl) / 100, emissive: 1.0, center: U.m4.point(mat, [x0 + w / 2, y0 + h / 2, 0]) };
  }
  function drawMeshItem(it, cam, lights, shadow, env) {
    const g = GLX.mesh(gl, it.mesh), p = prog.pbr.use();
    p.set.u_model(GLX.f32(it.mat, 16)); p.set.u_normalMat(it.nmat); p.set.u_viewProj(GLX.f32(cam.viewProj, 16));
    p.set.u_camPos(cam.pos); p.set.u_viewDir(cam.viewDir); p.set.u_ortho(cam.ortho ? 1 : 0);
    p.set.u_base(it.base); p.set.u_metallic(it.metallic); p.set.u_roughness(it.roughness); p.set.u_emissive(it.em); p.set.u_opacity(it.opacity); p.set.u_detail(it.detail);
    setLights(p, lights, shadow);
    const on = shadow && it.receive ? 1 : 0;
    p.set.u_shadowOn(on); p.set.u_shadowMap(shadowRT, gl.TEXTURE_2D); p.set.u_shadowMat(GLX.f32(shadow ? shadow.mat : U.m4.ident(), 16)); p.set.u_shadowSoft(shadow ? shadow.soft : 1); p.set.u_shadowTexel(1 / SHADOW_SIZE);
    p.set.u_env(envCube, gl.TEXTURE_CUBE_MAP); p.set.u_envInt(env.intensity); p.set.u_envRot(env.rotation * U.DEG);
    gl.bindVertexArray(g.vao);
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    stats.tris += g.n / 3;
  }
  function drawPlaneItem(it, cam, lights) {
    const p = prog.quad.use();
    const x0 = it.x0, y0 = it.y0, x1 = x0 + it.w, y1 = y0 + it.h;
    gl.bindBuffer(gl.ARRAY_BUFFER, dyn.plane.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, 0, 0, 1, x1, y0, 0, 1, 1, x1, y1, 0, 1, 0, x0, y1, 0, 0, 0]), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(dyn.plane.vao);
    p.set.u_model(GLX.f32(it.mat, 16)); p.set.u_normalMat(it.nmat); p.set.u_viewProj(GLX.f32(cam.viewProj, 16));
    p.set.u_tex(it.rt.tex, gl.TEXTURE_2D); p.set.u_camPos(cam.pos); p.set.u_viewDir(cam.viewDir); p.set.u_ortho(cam.ortho ? 1 : 0);
    p.set.u_opacity(it.opacity); p.set.u_emissive(it.emissive);
    setLights(p, lights, null);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0);
    stats.tris += 2;
  }
  function shadowPass(items, lights, cam) {
    const sh = lights.find((l) => l.castShadow);
    if (!sh) return null;
    // 场景包围球
    let cx = 0, cy = 0, cz = 0, n = 0;
    const pts = [];
    for (const it of items) {
      if (it.kind !== 'mesh' || !(it.cast || it.receive) || it.opacity < 0.5) continue;
      const b = G.bounds(it.mesh);
      for (let k = 0; k < 8; k++) { const w = U.m4.point(it.mat, [k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]]); pts.push(w); cx += w[0]; cy += w[1]; cz += w[2]; n++; }
    }
    if (!n) return null;
    cx /= n; cy /= n; cz /= n;
    let rad = 1;
    for (const w of pts) rad = Math.max(rad, Math.hypot(w[0] - cx, w[1] - cy, w[2] - cz));
    rad *= 1.05;
    let view, proj;
    if (sh.kind === 'directional') {
      const eye = [cx - sh.dir[0] * rad * 2, cy - sh.dir[1] * rad * 2, cz - sh.dir[2] * rad * 2];
      view = U.m4.lookAt(eye, [cx, cy, cz], Math.abs(sh.dir[1]) > 0.92 ? [0, 0, -1] : [0, -1, 0]);
      const zf = rad * 4;
      proj = new Float64Array([1 / rad, 0, 0, 0, 0, -1 / rad, 0, 0, 0, 0, -1 / zf, 0, 0, 0, -1, 1]);
    } else {
      const dist = Math.max(1, Math.hypot(cx - sh.pos[0], cy - sh.pos[1], cz - sh.pos[2]));
      view = U.m4.lookAt(sh.pos, [cx, cy, cz], [0, -1, -0.001]);
      const fov = Math.min(150, (2 * Math.atan(rad / dist) * 1.15) / U.DEG);
      proj = U.m4.perspective(Math.max(5, fov), 1, Math.max(1, dist - rad), dist + rad);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowRT, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    const p = prog.depth.use(), vp = U.m4.mul(proj, view);
    p.set.u_viewProj(GLX.f32(vp, 16));
    for (const it of items) {
      if (it.kind !== 'mesh' || !it.cast || it.opacity < 0.5) continue;
      const g = GLX.mesh(gl, it.mesh);
      p.set.u_model(GLX.f32(it.mat, 16));
      gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo);
    return { mat: vp, light: sh, soft: Math.max(0.5, rad / 900) };
  }
  function shutter(comp) {
    const mb = comp.motionBlur;
    if (!mb || !mb.enabled) return null;
    const len = (mb.angle / 360) / comp.fps, start = (mb.phase / 360) / comp.fps;
    return { start, len, max: Math.max(1, Math.min(128, mb.samples || 12)) };
  }
  // 估算图层在快门区间内的屏幕运动路程（像素），决定取样数。
  // 沿快门取 5 个时刻累加路程：撞击这类「先冲后弹」的往复运动，首尾位移接近 0，但中途运动很大
  function screenMotion(L, comp, t, sh, W, H, cam) {
    const c = C.layerBounds(L, t), lx = (c.x0 + c.x1) / 2, ly = (c.y0 + c.y1) / 2;
    let path = 0, prev = null;
    for (let i = 0; i <= 4; i++) {
      const m = M.layerMatrix(L, t + sh.start + (i / 4) * sh.len), p = U.m4.point(m, [lx, ly, 0]);
      let q;
      if (cam) { const a = U.m4.tp4(cam.viewProj, p[0], p[1], p[2]); if (a[3] <= 1e-6) continue; q = [(a[0] / a[3]) * W / 2, (a[1] / a[3]) * H / 2]; }
      else q = [p[0], p[1]];
      if (prev) path += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      prev = q;
    }
    return path;
  }

  function drawParticles(items, t, cam, W, H, target, depthRT, sc) {
    const dofOn = cam.aperture > 0.01;
    for (const it of items) {
      if (it.kind !== 'particles') continue;
      const s = PS.sample(it.L, t);
      if (!s || !s.n) continue;
      stats.particles += s.n;
      const pl = it.L.particle, rd = pl.render, tr = rd.trail || {};
      // 实例数据
      const data = new Float32Array(s.n * 11), stretch = (shutterLen(it.L, s) || 0) * (rd.stretch ? M.evalProp(it.L, 'particle.render.stretch', t) : 0);
      const additive = rd.additive !== false, gain = M.evalProp(it.L, 'particle.render.gain', t);
      let order = null;
      if (!additive) { order = new Uint32Array(s.n); for (let i = 0; i < s.n; i++) order[i] = i; const d = new Float32Array(s.n); for (let i = 0; i < s.n; i++) d[i] = (s.pos[i * 3] - cam.pos[0]) * cam.viewDir[0] + (s.pos[i * 3 + 1] - cam.pos[1]) * cam.viewDir[1] + (s.pos[i * 3 + 2] - cam.pos[2]) * cam.viewDir[2]; order.sort((a, b) => d[b] - d[a]); }
      for (let k = 0; k < s.n; k++) {
        const i = order ? order[k] : k, o = k * 11;
        data[o] = s.pos[i * 3]; data[o + 1] = s.pos[i * 3 + 1]; data[o + 2] = s.pos[i * 3 + 2];
        data[o + 3] = s.vel[i * 3]; data[o + 4] = s.vel[i * 3 + 1]; data[o + 5] = s.vel[i * 3 + 2];
        data[o + 6] = Math.max(0.6, s.size[i] * sc);
        const a = s.col[i * 4 + 3];
        data[o + 7] = toLin(s.col[i * 4]); data[o + 8] = toLin(s.col[i * 4 + 1]); data[o + 9] = toLin(s.col[i * 4 + 2]); data[o + 10] = a;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, dyn.part.vbo);
      if (data.length > dyn.part.cap) { dyn.part.cap = Math.max(data.length, dyn.part.cap * 2, 11 * 1024); gl.bufferData(gl.ARRAY_BUFFER, dyn.part.cap * 4, gl.DYNAMIC_DRAW); }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      // 拖尾
      if (tr.enabled) {
        const len = Math.max(2, Math.min(s.K, Math.round(M.evalProp(it.L, 'particle.render.trail.length', t) * 60) + 1)), width = Math.max(0.3, M.evalProp(it.L, 'particle.render.trail.width', t) * sc), fade = M.evalProp(it.L, 'particle.render.trail.fade', t) / 100;
        const nv = s.n * len * 2, vd = new Float32Array(nv * 12), idx = new Uint32Array(s.n * (len - 1) * 6);
        let io = 0;
        for (let i = 0; i < s.n; i++) {
          const o = i * s.K * 3;
          for (let q = 0; q < len; q++) {
            const a = q * 3, b = Math.min(q + 1, len - 1) * 3, w = 1 - q / (len - 1), al = s.col[i * 4 + 3] * (1 - (1 - w) * fade);
            for (let sd = 0; sd < 2; sd++) {
              const v = ((i * len + q) * 2 + sd) * 12;
              vd[v] = s.trail[o + a]; vd[v + 1] = s.trail[o + a + 1]; vd[v + 2] = s.trail[o + a + 2];
              vd[v + 3] = s.trail[o + b]; vd[v + 4] = s.trail[o + b + 1]; vd[v + 5] = s.trail[o + b + 2];
              vd[v + 6] = sd ? 1 : -1; vd[v + 7] = Math.max(0.02, w);
              vd[v + 8] = toLin(s.col[i * 4]); vd[v + 9] = toLin(s.col[i * 4 + 1]); vd[v + 10] = toLin(s.col[i * 4 + 2]); vd[v + 11] = al;
            }
            if (q < len - 1) { const b0 = (i * len + q) * 2; idx[io++] = b0; idx[io++] = b0 + 1; idx[io++] = b0 + 2; idx[io++] = b0 + 1; idx[io++] = b0 + 3; idx[io++] = b0 + 2; }
          }
        }
        gl.bindVertexArray(dyn.trail.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, dyn.trail.vbo);
        if (vd.length > dyn.trail.cap) { dyn.trail.cap = Math.max(vd.length, dyn.trail.cap * 2, 12 * 4096); gl.bufferData(gl.ARRAY_BUFFER, dyn.trail.cap * 4, gl.DYNAMIC_DRAW); }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vd);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dyn.trail.ibo);
        if (idx.length > dyn.trail.icap) { dyn.trail.icap = Math.max(idx.length, dyn.trail.icap * 2, 6 * 2048); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, dyn.trail.icap * 4, gl.DYNAMIC_DRAW); }
        gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx);
        const p = prog.trail.use();
        p.set.u_viewProj(GLX.f32(cam.viewProj, 16)); p.set.u_camPos(cam.pos); p.set.u_viewDir(cam.viewDir); p.set.u_ortho(cam.ortho ? 1 : 0); p.set.u_width(width);
        p.set.u_depth(depthRT.tex, gl.TEXTURE_2D); p.set.u_res([W, H]); p.set.u_depthOn(1); p.set.u_gain(gain);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
        gl.drawElements(gl.TRIANGLES, io, gl.UNSIGNED_INT, 0);
      }
      const p = prog.part.use();
      p.set.u_viewProj(GLX.f32(cam.viewProj, 16)); p.set.u_camPos(cam.pos); p.set.u_viewDir(cam.viewDir); p.set.u_camRight(cam.right); p.set.u_ortho(cam.ortho ? 1 : 0);
      p.set.u_stretch(stretch); p.set.u_focus(cam.focus); p.set.u_aperture(dofOn ? cam.aperture * sc : 0); p.set.u_maxCoc(26 * sc); p.set.u_pxScale(1);
      p.set.u_depth(depthRT.tex, gl.TEXTURE_2D); p.set.u_res([W, H]); p.set.u_depthOn(1); p.set.u_soft(rd.type === 'dot' ? 0.0 : 0.25); p.set.u_gain(gain);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(dyn.part.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, s.n);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
  }
  // sRGB → 线性（查表）
  const LIN = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) { const c = i / 1024; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const toLin = (c) => LIN[c <= 0 ? 0 : c >= 1 ? 1024 : (c * 1024) | 0];
  function shutterLen(L, s) { const comp = M.compOf(L), sh = shutter(comp); return sh ? sh.len : 0; }

  // 渲染一组三维图层，返回 { color: RT, depth: RT }
  function renderGroup3D(layers, comp, t, W, H, sc, depth) {
    const cam = cameraOf(comp, t), lights = lightsOf(comp, t), sh = shutter(comp);
    const env = { intensity: comp.env ? comp.env.intensity : 1, rotation: comp.env ? comp.env.rotation : 0 };
    const mbLayers = sh ? layers.filter((l) => l.motionBlur) : [];
    let N = 1;
    if (mbLayers.length) { let mx = 0; for (const L of mbLayers) mx = Math.max(mx, screenMotion(L, comp, t, sh, W, H, cam)); N = U.clamp(Math.ceil(mx / 1.1), 1, sh.max); }
    const m = getMsaa(W, H);
    const depthRT = acquire(W, H, { depth: true });
    let acc = null, res = null;
    for (let i = 0; i < N; i++) {
      const ti = N > 1 ? t + sh.start + ((i + 0.5) / N) * sh.len : t;
      const items = [];
      for (const L of layers) {
        const tl = N > 1 && L.motionBlur ? ti : t;
        if (L.type === 'geo') { const it = meshItem(L, tl); if (it) items.push(it); }
        else if ((L.type === 'shape' || L.type === 'text') && L.is3D) items.push(planeItem(L, tl, sc, comp));
        else if (L.type === 'particle') items.push({ kind: 'particles', L });
      }
      const shadow = shadowPass(items, lights, cam);
      gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clearStencil(0);
      gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      const opaque = items.filter((it) => it.kind === 'mesh' && it.opaque), trans = items.filter((it) => it.kind === 'mesh' && !it.opaque);
      for (const it of opaque) drawMeshItem(it, cam, lights, shadow, env);
      // 平面图层与半透明实体：按到相机的距离从远到近
      const far = (it) => (it.center[0] - cam.pos[0]) * cam.viewDir[0] + (it.center[1] - cam.pos[1]) * cam.viewDir[1] + (it.center[2] - cam.pos[2]) * cam.viewDir[2];
      const planes = items.filter((it) => it.kind === 'plane');
      const sorted = planes.concat(trans).sort((a, b) => far(b) - far(a));
      for (const it of sorted) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (it.kind === 'plane') { gl.disable(gl.CULL_FACE); drawPlaneItem(it, cam, lights); }
        else { gl.cullFace(gl.FRONT); drawMeshItem(it, cam, lights, shadow, env); gl.cullFace(gl.BACK); drawMeshItem(it, cam, lights, shadow, env); }
        gl.disable(gl.BLEND);
      }
      for (const it of planes) release(it.rt);
      res = N > 1 ? acquire(W, H) : acquire(W, H);
      resolve(m, res, false);
      if (i === (N >> 1)) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, m.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, depthRT.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT, gl.NEAREST);
      }
      if (N > 1) {
        if (!acc) { acc = acquire(W, H); bind(acc); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
        bind(acc); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        fs(prog.blit, acc, (p) => { p.set.u_tex(res.tex, gl.TEXTURE_2D); p.set.u_scale(1 / N); });
        gl.disable(gl.BLEND); release(res);
      }
    }
    let color = N > 1 ? acc : res;
    // 景深
    if (cam.aperture > 0.01) {
      const out = acquire(W, H), maxCoc = Math.min(28 * sc, cam.aperture * sc * 1.2 + 2);
      noBlend();
      fs(prog.dof, out, (p) => {
        p.set.u_tex(color.tex, gl.TEXTURE_2D); p.set.u_depth(depthRT.tex, gl.TEXTURE_2D); p.set.u_texel([1 / W, 1 / H]);
        p.set.u_near(cam.near); p.set.u_far(cam.far); p.set.u_focus(cam.focus); p.set.u_aperture(cam.aperture * sc); p.set.u_maxCoc(maxCoc); p.set.u_ortho(cam.ortho ? 1 : 0); p.set.u_radScale(Math.max(0.6, maxCoc / (R.dofQuality || 6)));
      });
      release(color); color = out;
    }
    // 粒子（手动深度测试，参与三维遮挡）
    drawParticles(layers.map((L) => ({ kind: 'particles', L })).filter((it) => it.L.type === 'particle'), t, cam, W, H, color, depthRT, sc);
    stats.groups++;
    return { color, depth: depthRT };
  }

  /* ---------- 合成渲染 ---------- */
  function layer2D(L, comp, t, W, H, sc, level) {
    // 预合成
    if (L.type === 'precomp') {
      const sub = M.comp(L.precomp.compId);
      if (!sub || level > 4) return null;
      const sh = shutter(comp), out = acquire(W, H);
      const srcT = (tt) => (L.timeRemapOn ? M.keyValue(L.precomp.timeRemap, tt) : tt - L.startTime);
      const N = sh && L.motionBlur ? U.clamp(Math.ceil(screenMotion(L, comp, t, sh, W, H, null) / 2.2), 1, sh.max) : 1;
      if (N === 1) { const r = renderComp(sub, srcT(t), sc, out, level + 1); return r; }
      bind(out); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      for (let i = 0; i < N; i++) {
        const ti = t + sh.start + ((i + 0.5) / N) * sh.len, tmp = acquire(W, H);
        renderComp(sub, srcT(ti), sc, tmp, level + 1);
        bind(out); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        fs(prog.blit, out, (p) => { p.set.u_tex(tmp.tex, gl.TEXTURE_2D); p.set.u_scale(1 / N); });
        gl.disable(gl.BLEND); release(tmp);
      }
      return out;
    }
    const draws = C.layerDraws(L, t);
    if (!draws.length) return null;
    const m = getMsaa(W, H), sh = shutter(comp);
    let rt = null, tmp = null;
    const N = sh && L.motionBlur ? U.clamp(Math.ceil(screenMotion(L, comp, t, sh, W, H, null) / 2.2), 1, sh.max) : 1;
    if (N > 1) { rt = acquire(W, H); bind(rt); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); tmp = acquire(W, H); }
    for (let i = 0; i < N; i++) {
      const ti = N > 1 ? t + sh.start + ((i + 0.5) / N) * sh.len : t;
      gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo); gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      drawDraws(C.layerDraws(L, ti), U.m4.mul(compToNdc(W, H), M.layerMatrix(L, ti)));
      const dst = N > 1 ? tmp : (rt = acquire(W, H));
      resolve(m, dst, false);
      if (N > 1) { bind(rt); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); fs(prog.blit, rt, (p) => { p.set.u_tex(tmp.tex, gl.TEXTURE_2D); p.set.u_scale(1 / N); }); gl.disable(gl.BLEND); }
    }
    if (tmp) release(tmp);
    return rt;
  }
  function renderComp(comp, t, sc, out, level) {
    const W = Math.max(2, Math.round(comp.width * sc)), H = Math.max(2, Math.round(comp.height * sc));
    let C0 = out;
    bind(C0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const layers = comp.layers, done = new Set();
    const matteOf = (L) => (L.matte && L.matte.type !== 'none' ? layers[layers.indexOf(L) - 1] : null);
    const is3D = (L) => L.type === 'geo' || L.type === 'particle' || ((L.type === 'shape' || L.type === 'text') && L.is3D);
    // 轨道遮罩：先渲染遮罩层
    const mattes = new Map();
    for (const L of layers) {
      const mt = matteOf(L);
      if (mt && M.layerActive(mt, t) && !mattes.has(mt.id)) {
        const r = layer2D(mt, comp, t, W, H, sc, level);
        if (r) { const mk = renderMasks(mt, t, W, H, sc); if (mk) { applyMaskRT(r, mk); release(mk); } mattes.set(mt.id, applyEffects(mt, t, r, W, H, sc, comp)); if (mattes.get(mt.id) !== r) release(r); }
        done.add(mt.id);
      }
    }
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const g = renderGroup3D(group, comp, t, W, H, sc, level);
      const o = composite(C0, g.color, 'normal', 1);
      if (o !== C0) { release(C0); C0 = o; }
      release(g.color); release(g.depth);
      group = [];
    };
    for (let i = layers.length - 1; i >= 0; i--) {
      const L = layers[i];
      if (done.has(L.id) || !M.layerActive(L, t)) continue;
      if (L.type === 'null' || L.type === 'camera' || L.type === 'light' || L.type === 'sound') continue;
      if (is3D(L)) { group.push(L); continue; }
      flush();
      stats.layers++;
      const opacity = M.evalProp(L, 'transform.opacity', t) / 100;
      if (L.type === 'adjust') {
        if (!L.effects.some((f) => f.enabled) || opacity <= 0.001) continue;
        const src = applyEffects(L, t, C0, W, H, sc, comp);
        const mk = renderMasks(L, t, W, H, sc);
        if (src !== C0 || mk) {
          const o = acquire(W, H);
          noBlend();
          if (mk) { fs(prog.mix, o, (p) => { p.set.u_a(C0.tex, gl.TEXTURE_2D); p.set.u_b(src.tex, gl.TEXTURE_2D); p.set.u_mask(mk.tex, gl.TEXTURE_2D); p.set.u_k(opacity); }); release(mk); }
          else { fs(prog.mix, o, (p) => { p.set.u_a(C0.tex, gl.TEXTURE_2D); p.set.u_b(src.tex, gl.TEXTURE_2D); p.set.u_mask(C0.tex, gl.TEXTURE_2D); p.set.u_k(opacity); }); }
          if (src !== C0) release(src);
          release(C0); C0 = o;
        }
        continue;
      }
      let r = layer2D(L, comp, t, W, H, sc, level);
      if (!r) continue;
      r = finish2D(L, t, r, W, H, sc, comp);
      const mt = mattes.get(matteOf(L) ? matteOf(L).id : '');
      if (mt) {
        // 轨道遮罩：dst × matte.a（反转：dst × (1 − matte.a)）；亮度遮罩取遮罩的亮度作为 alpha
        const o = acquire(W, H), lum = L.matte.type === 'luma' || L.matte.type === 'lumaInv', inv = L.matte.type === 'alphaInv' || L.matte.type === 'lumaInv';
        let m = mt;
        if (lum) { m = acquire(W, H); noBlend(); fs(prog.luma, m, (p) => { p.set.u_tex(mt.tex, gl.TEXTURE_2D); }); }
        bind(o); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        fs(prog.blit, o, (p) => { p.set.u_tex(r.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
        if (inv) gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFuncSeparate(gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA);
        fs(prog.blit, o, (p) => { p.set.u_tex(m.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
        gl.disable(gl.BLEND);
        if (lum) release(m);
        release(r); r = o;
      }
      const o = composite(C0, r, L.blend || 'normal', opacity);
      if (o !== C0) { release(C0); C0 = o; }
      release(r);
    }
    flush();
    for (const rt of mattes.values()) release(rt);
    if (C0 !== out) {
      noBlend(); fs(prog.blit, out, (p) => { p.set.u_tex(C0.tex, gl.TEXTURE_2D); p.set.u_scale(1); });
      release(C0);
    }
    return out;
  }
  // 渲染合成到新目标并返回（调用方负责 release）
  R.render = (comp, t, sc) => {
    const t0 = performance.now();
    resetPool();
    stats.layers = 0; stats.passes = 0; stats.tris = 0; stats.particles = 0; stats.groups = 0;
    const W = Math.max(2, Math.round(comp.width * sc)), H = Math.max(2, Math.round(comp.height * sc));
    const out = acquire(W, H);
    renderComp(comp, t, sc, out, 0);
    stats.ms = performance.now() - t0;
    return out;
  };
  R.release = release;
  // 把合成结果画到画布：rect 为合成画面在 NDC 中的范围 [x0,y0,x1,y1]
  R.present = (rt, rect) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    noBlend(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    prog.present.use().set.u_tex(rt.tex, gl.TEXTURE_2D);
    prog.present.set.u_rect(rect); prog.present.set.u_check(Math.max(6, Math.round(canvas.height / 90)));
    gl.bindVertexArray(GLX.fsVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  R.reset = () => { for (const rt of pool) GLX.freeTarget(gl, rt); pool.length = 0; for (const m of msaas.values()) GLX.freeMsaa(gl, m); msaas.clear(); };
  R.ready = () => !!gl;
})();
