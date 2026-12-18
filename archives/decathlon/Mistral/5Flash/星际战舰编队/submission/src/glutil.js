// glutil.js — WebGL2 helpers: context, programs, meshes, framebuffers, fullscreen passes

export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: true, stencil: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: false
  });
  if (!gl) throw new Error('WebGL2 unavailable');
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  gl.getExtension('EXT_float_blend');
  return gl;
}

export function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    const numbered = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n');
    throw new Error('shader compile failed: ' + log + '\n' + numbered);
  }
  return sh;
}

export class Program {
  constructor(gl, vsSrc, fsSrc) {
    this.gl = gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('program link failed: ' + gl.getProgramInfoLog(p));
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
    this.prog = p;
    this._loc = new Map();
  }
  use() { this.gl.useProgram(this.prog); return this; }
  loc(name) {
    if (!this._loc.has(name)) this._loc.set(name, this.gl.getUniformLocation(this.prog, name));
    return this._loc.get(name);
  }
  f(name, v) { const l = this.loc(name); if (l) this.gl.uniform1f(l, v); return this; }
  i(name, v) { const l = this.loc(name); if (l) this.gl.uniform1i(l, v); return this; }
  v2(name, x, y) { const l = this.loc(name); if (l) this.gl.uniform2f(l, x, y); return this; }
  v3(name, x, y, z) {
    const l = this.loc(name);
    if (l) { if (Array.isArray(x)) this.gl.uniform3fv(l, x); else this.gl.uniform3f(l, x, y, z); }
    return this;
  }
  v4(name, x, y, z, w) {
    const l = this.loc(name);
    if (l) { if (Array.isArray(x)) this.gl.uniform4fv(l, x); else this.gl.uniform4f(l, x, y, z, w); }
    return this;
  }
  m4(name, m) { const l = this.loc(name); if (l) this.gl.uniformMatrix4fv(l, false, m); return this; }
  fv(name, arr) { const l = this.loc(name); if (l) this.gl.uniform1fv(l, arr); return this; }
  v3v(name, arr) { const l = this.loc(name); if (l) this.gl.uniform3fv(l, arr); return this; }
  v4v(name, arr) { const l = this.loc(name); if (l) this.gl.uniform4fv(l, arr); return this; }
}

// Interleaved voxel mesh: position(3f) + packed(1u) = 16 bytes vertex
export const VOX_STRIDE = 16;

export class VoxelMesh {
  constructor(gl, data) {
    // data: {verts: Float32Array+Uin32Array interleaved via ArrayBuffer, indices: Uint32Array, count}
    this.gl = gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertBytes, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VOX_STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, VOX_STRIDE, 12);
    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    this.indexCount = data.indices.length;
    // instance buffer (optional)
    this.instVbo = null;
    this.instanceCount = 0;
    gl.bindVertexArray(null);
  }
  setInstances(gl, float32Array, count, strideFloats) {
    // instance layout: pos(3) quat(4) scale(1) params(4) = 12 floats
    if (!this.instVbo) this.instVbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, float32Array, gl.DYNAMIC_DRAW);
    const S = strideFloats * 4;
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, S, 12);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, S, 28);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, S, 32);
    gl.vertexAttribDivisor(5, 1);
    this.instanceCount = count;
    gl.bindVertexArray(null);
  }
  draw(gl, instanced) {
    gl.bindVertexArray(this.vao);
    if (instanced && this.instanceCount > 0) {
      gl.drawElementsInstanced(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0, this.instanceCount);
    } else {
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    }
  }
}

// Simple dynamic mesh for effects (position 3f + extra 4f = 28 bytes)
export class DynMesh {
  constructor(gl, maxVerts, attribs) {
    // attribs: array of {loc, size, offset(float units)}
    this.gl = gl;
    this.maxVerts = maxVerts;
    this.stride = attribs.reduce((m, a) => Math.max(m, a.offset + a.size), 0) * 4;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, maxVerts * this.stride, gl.DYNAMIC_DRAW);
    for (const a of attribs) {
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, this.stride, a.offset * 4);
      if (a.divisor) gl.vertexAttribDivisor(a.loc, a.divisor);
    }
    this.attribs = attribs;
    gl.bindVertexArray(null);
    this.data = new Float32Array(maxVerts * this.stride / 4);
  }
  upload(gl, vertCount) {
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, vertCount * this.stride / 4));
  }
}

export class FBO {
  constructor(gl, w, h, opts = {}) {
    this.gl = gl; this.w = w; this.h = h;
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const internal = opts.float ? gl.RGBA16F : gl.RGBA8;
    const type = opts.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    if (opts.depth) {
      this.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    }
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('FBO incomplete: ' + st.toString(16));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bind(gl) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.w, this.h); }
  resize(gl, w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.tex ? (this._float ? gl.RGBA16F : gl.RGBA8) : gl.RGBA8, w, h, 0, gl.RGBA, this._float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    if (this.depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    }
  }
}

// MSAA scene target with resolve
export class MSAATarget {
  constructor(gl, w, h, samples = 4) {
    this.gl = gl; this.w = w; this.h = h; this.samples = samples;
    this.ok = false;
    try {
      this.msfb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msfb);
      this.mscolor = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.mscolor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.mscolor);
      this.msdepth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msdepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msdepth);
      const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('msaa incomplete ' + st.toString(16));
      this.ok = true;
    } catch (e) {
      console.warn('MSAA unavailable, falling back:', e.message);
      this.ok = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // resolve target
    this.resolve = new FBO(gl, w, h, { float: true, depth: false });
    this.resolve._float = true;
  }
  bind(gl) {
    if (this.ok) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msfb);
      gl.viewport(0, 0, this.w, this.h);
    } else {
      this.resolve.bind(gl);
    }
  }
  resolveTo(gl) {
    if (!this.ok) return this.resolve;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msfb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolve.fb);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    return this.resolve;
  }
  resize(gl, w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    if (this.ok) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.mscolor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA16F, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msdepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);
    }
    this.resolve.resize(gl, w, h);
  }
}

export class FullscreenPass {
  constructor(gl) {
    this.gl = gl;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  draw(gl) {
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// ---- math helpers ----
export function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = 2 * far * near / (near - far);
  return o;
}
export function mat4LookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const o = new Float32Array(16);
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
  return o;
}
export function quatToMat4(q, pos, scale) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const s = scale === undefined ? 1 : scale;
  const o = new Float32Array(16);
  o[0] = (1 - (yy + zz)) * s; o[1] = (xy + wz) * s; o[2] = (xz - wy) * s; o[3] = 0;
  o[4] = (xy - wz) * s; o[5] = (1 - (xx + zz)) * s; o[6] = (yz + wx) * s; o[7] = 0;
  o[8] = (xz + wy) * s; o[9] = (yz - wx) * s; o[10] = (1 - (xx + yy)) * s; o[11] = 0;
  o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
  return o;
}
export function quatFromAxisAngle(ax, ay, az, ang) {
  const h = ang * 0.5, s = Math.sin(h);
  return [ax * s, ay * s, az * s, Math.cos(h)];
}
export function quatMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}
export function quatFromUnitVectors(a, b) {
  // quaternion rotating unit vector a to unit vector b
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) {
    // 180 degrees: pick any orthogonal axis
    let ax = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let c = [a[1] * ax[2] - a[2] * ax[1], a[2] * ax[0] - a[0] * ax[2], a[0] * ax[1] - a[1] * ax[0]];
    const l = Math.hypot(...c) || 1;
    return [c[0] / l, c[1] / l, c[2] / l, 0];
  }
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = 1 + d;
  const l = Math.hypot(c[0], c[1], c[2], w) || 1;
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
}
