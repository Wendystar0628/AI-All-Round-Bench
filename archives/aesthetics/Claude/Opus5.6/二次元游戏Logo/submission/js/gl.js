// WebGL2：主题背景＋分层贴图。所有状态每次绘制时从参数传进来，没有随时间积累的东西。
import { BG, VS_BG, VS_LAYER, FS_LAYER, bgSource } from './shaders.js';

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('这台机器的浏览器不支持 WebGL2');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.bgProg = {};
    for (const k of Object.keys(BG)) this.bgProg[k] = this.program(VS_BG, bgSource(k));
    this.lp = this.program(VS_LAYER, FS_LAYER);
    this.vbo = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }

  resize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.W = w; this.H = h;
  }

  texture(bitmap) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }

  // 只在这块矩形里画（像素，左上原点）；不给就是整屏
  clip(r) {
    const gl = this.gl;
    if (!r) { gl.disable(gl.SCISSOR_TEST); return; }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.round(r[0]), Math.round(this.H - r[1] - r[3]), Math.round(r[2]), Math.round(r[3]));
  }

  // o：t, calm, calmR:[x,y,半径,软边]（像素，左上原点）, anchor:[x,y], zoom, pulse, fade, rect
  bg(key, o) {
    const gl = this.gl, { p, u } = this.bgProg[key], r = o.rect || [0, 0, this.W, this.H];
    gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(p);
    gl.uniform4f(u.uRect, r[0], this.H - r[1] - r[3], r[2], r[3]);
    gl.uniform2f(u.uAnchor, o.anchor[0], this.H - o.anchor[1]);
    gl.uniform1f(u.uT, o.t || 0);
    gl.uniform1f(u.uZoom, o.zoom || 1);
    gl.uniform1f(u.uCalm, o.calm || 0);
    gl.uniform1f(u.uPulse, o.pulse ?? -1);
    gl.uniform1f(u.uFade, o.fade ?? 1);
    const c = o.calmR;
    if (c) gl.uniform4f(u.uCalmR, c[0], this.H - c[1], c[2], c[3]); else gl.uniform4f(u.uCalmR, 0, 0, -1, 1);
    this.draw(new Float32Array([-1, -1, 0, 0, 1, 3, -1, 0, 0, 1, -1, 3, 0, 0, 1]), gl.TRIANGLES);
  }

  flat(rgb) { const gl = this.gl; gl.clearColor(rgb[0], rgb[1], rgb[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); }

  draw(v, mode) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.drawArrays(mode, 0, v.length / 5);
  }

  // 一层贴图。L：{tex, rect（归一化）, tone}；size：版面；o 见 FS_LAYER
  layer(L, size, cam, o = {}) {
    const a = o.a ?? 1;
    if (a <= 0.002) return;
    const gl = this.gl, { p, u } = this.lp, [W, H] = size, r = L.rect;
    gl.useProgram(p);
    gl.viewport(0, 0, this.W, this.H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.uniform1i(u.uTex, 0);
    gl.uniformMatrix4fv(u.uM, false, cam.matrix(o.model));
    gl.uniform2f(u.uSize, W, H); gl.uniform4f(u.uRect, ...r);
    gl.uniform1f(u.uAlpha, a); gl.uniform1f(u.uTone, L.tone); gl.uniform1f(u.uMono, o.mono || 0); gl.uniform1f(u.uDim, o.dim || 0);
    this.field(u.uRA, u.uRB, u.uRC, o.rev);
    this.field(u.uCA, u.uCB, u.uCC, o.col);
    gl.uniform3f(u.uEdge, ...(o.edge || [0, 0, 0]));
    gl.uniform3f(u.uSweep, ...(o.sweep || [-9, 1, 0]));
    gl.uniform4f(u.uSw, ...(o.swell || [0, 0, 0, 0]));
    if (o.verts) { this.draw(o.verts, gl.TRIANGLES); return; }
    let [x0, y0, x1, y1] = [r[0] * W, r[1] * H, r[2] * W, r[3] * H];
    this.draw(new Float32Array([x0, y0, x0, y0, 1, x1, y0, x1, y0, 1, x0, y1, x0, y1, 1, x1, y0, x1, y0, 1, x1, y1, x1, y1, 1, x0, y1, x0, y1, 1]), gl.TRIANGLES);
  }

  // f：{mode:'radial'|'linear'|'fan'|'split', p:[x,y], d:[dx,dy], v 进度, soft, noise, range, quant, cell}
  field(A, B, C, f) {
    const gl = this.gl;
    if (!f) { gl.uniform4f(B, 0, 0, 0, 0); return; }
    const mode = { radial: 1, linear: 2, fan: 3, split: 4 }[f.mode], d = f.d || [1, 1];
    gl.uniform4f(A, f.p[0], f.p[1], d[0], d[1]);
    gl.uniform4f(B, mode, f.v, f.soft ?? 0.12, f.noise ?? 0.1);
    gl.uniform4f(C, f.range, f.quant || 0, f.cell || 90, 0);
  }

  finish() { const gl = this.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
}
