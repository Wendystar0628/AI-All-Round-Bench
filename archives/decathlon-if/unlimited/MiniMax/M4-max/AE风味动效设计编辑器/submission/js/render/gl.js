/* WebGL 2 基础：上下文、着色器程序、渲染目标、缓冲 */
(function () {
  'use strict';
  const AE = window.AE;
  const GL = (AE.GL = {});

  GL.create = (canvas) => {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    GL.gl = gl;
    GL.floatRT = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // 全屏三角形
    GL.fsVao = gl.createVertexArray();
    gl.bindVertexArray(GL.fsVao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return gl;
  };

  const VS_FULL = '#version 300 es\nlayout(location=0) in vec2 a_pos;\nout vec2 v_uv;\nvoid main(){ v_uv = a_pos*0.5+0.5; gl_Position = vec4(a_pos,0.0,1.0); }\n';
  GL.VS_FULL = VS_FULL;
  function compile(gl, type, src, name) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      throw new Error('着色器编译失败 [' + name + ']：' + log);
    }
    return s;
  }
  // 程序封装：按 uniform 类型自动选择设置函数
  GL.program = (gl, vs, fs, name) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, name + '.vs'));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, name + '.fs'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('着色器链接失败 [' + name + ']：' + gl.getProgramInfoLog(p));
    const u = {}, setters = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    let unit = 0;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i), nm = info.name.replace(/\[0\]$/, '');
      const loc = gl.getUniformLocation(p, info.name);
      if (!loc) continue;
      const t = info.type;
      let f;
      if (t === gl.FLOAT) f = info.size > 1 ? (v) => gl.uniform1fv(loc, v) : (v) => gl.uniform1f(loc, v);
      else if (t === gl.FLOAT_VEC2) f = (v) => gl.uniform2fv(loc, v);
      else if (t === gl.FLOAT_VEC3) f = (v) => gl.uniform3fv(loc, v);
      else if (t === gl.FLOAT_VEC4) f = (v) => gl.uniform4fv(loc, v);
      else if (t === gl.FLOAT_MAT3) f = (v) => gl.uniformMatrix3fv(loc, false, v);
      else if (t === gl.FLOAT_MAT4) f = (v) => gl.uniformMatrix4fv(loc, false, v instanceof Float32Array ? v : GL.f32(v, 16));
      else if (t === gl.INT || t === gl.BOOL || t === gl.SAMPLER_2D || t === gl.SAMPLER_CUBE || t === gl.SAMPLER_2D_SHADOW) f = (v) => gl.uniform1i(loc, v);
      else continue;
      u[nm] = f;
      if (t === gl.SAMPLER_2D || t === gl.SAMPLER_CUBE || t === gl.SAMPLER_2D_SHADOW) { const my = unit++; setters[nm] = (tex, target) => { gl.activeTexture(gl.TEXTURE0 + my); gl.bindTexture(target || gl.TEXTURE_2D, tex); gl.uniform1i(loc, my); }; }
      else setters[nm] = f;
    }
    // 着色器里被优化掉的 uniform 不存在：忽略对它们的赋值（首次遇到时提示一次，便于排查拼写）
    const warned = new Set();
    const set = new Proxy(setters, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && !warned.has(k)) { warned.add(k); console.warn('着色器 ' + name + ' 没有 uniform ' + k); } return () => {}; } });
    return { prog: p, set, name, has: (k) => k in setters, use() { gl.useProgram(p); return this; } };
  };
  const scratch = new Float32Array(64);
  GL.f32 = (a, n) => { for (let i = 0; i < n; i++) scratch[i] = a[i]; return scratch.subarray(0, n); };

  /* ---------- 渲染目标 ---------- */
  GL.target = (gl, w, h, o) => {
    o = o || {};
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const ifmt = o.depth ? gl.DEPTH24_STENCIL8 : GL.floatRT ? gl.RGBA16F : gl.RGBA8;
    const fmt = o.depth ? gl.DEPTH_STENCIL : gl.RGBA;
    const type = o.depth ? gl.UNSIGNED_INT_24_8 : GL.floatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
    const filt = o.nearest || o.depth ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (o.depth) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h, depth: !!o.depth, ok };
  };
  GL.freeTarget = (gl, rt) => { if (!rt) return; gl.deleteTexture(rt.tex); gl.deleteFramebuffer(rt.fbo); };
  // 多重采样目标（颜色 + 深度模板）
  GL.msaa = (gl, w, h, samples) => {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const col = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, col);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, GL.floatRT ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col);
    const ds = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, ds);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH24_STENCIL8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, ds);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, col, ds, w, h, samples };
  };
  GL.freeMsaa = (gl, m) => { if (!m) return; gl.deleteFramebuffer(m.fbo); gl.deleteRenderbuffer(m.col); gl.deleteRenderbuffer(m.ds); };

  /* ---------- 缓冲 ---------- */
  // 动态二维/三维几何：位置(3) [+ 颜色(4)]
  GL.dyn = (gl, layout) => {
    const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = layout === 'pc' ? 7 : 3;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride * 4, 0);
    if (layout === 'pc') { gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride * 4, 12); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, n: 0, cap: 0, icap: 0 };
  };
  GL.dynUpload = (gl, d, verts, idx) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, d.vbo);
    if (verts.length > d.cap) { d.cap = Math.max(verts.length, d.cap * 2, 1024); gl.bufferData(gl.ARRAY_BUFFER, d.cap * 4, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.bindVertexArray(d.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.ibo);
    if (idx.length > d.icap) { d.icap = Math.max(idx.length, d.icap * 2, 1024); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.icap * 4, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx);
    gl.bindVertexArray(null);
    d.n = idx.length;
  };
  // 静态网格（位置、法线、顶点色），按网格对象缓存
  const meshCache = new WeakMap();
  GL.mesh = (gl, m) => {
    let g = meshCache.get(m);
    if (g) return g;
    const vao = gl.createVertexArray(), pos = gl.createBuffer(), nrm = gl.createBuffer(), col = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, nrm); gl.bufferData(gl.ARRAY_BUFFER, m.nrm || new Float32Array(m.pos.length), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    if (m.col) { gl.bindBuffer(gl.ARRAY_BUFFER, col); gl.bufferData(gl.ARRAY_BUFFER, m.col, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); }
    else { gl.disableVertexAttribArray(2); gl.vertexAttrib4f(2, 1, 1, 1, 1); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    g = { vao, pos, nrm, col, ibo, n: m.idx.length, hasCol: !!m.col };
    meshCache.set(m, g);
    return g;
  };
  GL.freeMesh = (gl, g) => { gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.pos); gl.deleteBuffer(g.nrm); gl.deleteBuffer(g.col); gl.deleteBuffer(g.ibo); };
})();
