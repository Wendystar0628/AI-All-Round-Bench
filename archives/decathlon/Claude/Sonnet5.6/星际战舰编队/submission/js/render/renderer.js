// 渲染器：阴影 → 天空 → 体素(MSAA) → 特效 → 泛光 → 色调映射
import { program, texture2D, fbo, buffer } from './gl.js';
import * as S from './shaders.js';
import { M4, V, mulberry32 } from '../core/math.js';
import { materialUniforms } from '../voxel/materials.js';

const SHADOW_SIZE = 4096;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('需要 WebGL 2');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('需要 EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.gl = gl; this.canvas = canvas;
    this.models = {};
    this.mats = materialUniforms();
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this._programs();
    this._static();
    this.w = 0; this.h = 0;
  }

  _programs() {
    const gl = this.gl;
    this.P = {
      voxel: program(gl, S.VOXEL_VS, S.VOXEL_FS, 'voxel'),
      shadow: program(gl, S.SHADOW_VS, S.EMPTY_FS, 'shadow'),
      nebula: program(gl, S.FULL_VS, S.NEBULA_FS, 'nebula'),
      sky: program(gl, S.FULL_VS, S.SKY_FS, 'sky'),
      star: program(gl, S.STAR_VS, S.STAR_FS, 'star'),
      capsule: program(gl, S.CAPSULE_VS, S.CAPSULE_FS, 'capsule'),
      sprite: program(gl, S.SPRITE_VS, S.SPRITE_FS, 'sprite'),
      plume: program(gl, S.PLUME_VS, S.PLUME_FS, 'plume'),
      shield: program(gl, S.SHIELD_VS, S.SHIELD_FS, 'shield'),
      ribbon: program(gl, S.RIBBON_VS, S.RIBBON_FS, 'ribbon'),
      debris: program(gl, S.DEBRIS_VS, S.DEBRIS_FS, 'debris'),
      volume: program(gl, S.FULL_VS, S.VOLUME_FS, 'volume'),
      down: program(gl, S.FULL_VS, S.BLOOM_DOWN_FS, 'down'),
      up: program(gl, S.FULL_VS, S.BLOOM_UP_FS, 'up'),
      comp: program(gl, S.FULL_VS, S.COMPOSITE_FS, 'comp'),
    };
  }

  _static() {
    const gl = this.gl;
    this.emptyVAO = gl.createVertexArray();
    // 阴影贴图
    this.shadow = [0, 1].map(() => {
      const t = texture2D(gl, SHADOW_SIZE, SHADOW_SIZE, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      const f = fbo(gl, null, t);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      return { t, f };
    });
    // 空占据纹理
    this.emptyOcc = this._tex3D(new Uint8Array(8), [2, 2, 2]);
    // 实例缓冲（动态）
    this.instBuf = { capsule: gl.createBuffer(), sprite: gl.createBuffer(), plume: gl.createBuffer(), ribbon: gl.createBuffer() };
    this.capsuleVAO = this._instVAO(this.instBuf.capsule, [4, 4, 4, 4]);
    this.spriteVAO = this._instVAO(this.instBuf.sprite, [4, 4, 4]);
    // 尾焰包围盒
    const cube = [];
    const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 6, 2], [1, 5, 3, 7], [2, 3, 6, 7], [4, 5, 0, 1]];
    const vs = [[-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]];
    for (const f of faces) for (const i of [0, 2, 1, 1, 2, 3]) cube.push(...vs[f[i]]);
    const cubeBuf = buffer(gl, new Float32Array(cube));
    this.plumeVAO = gl.createVertexArray();
    gl.bindVertexArray(this.plumeVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.plume);
    for (let k = 0; k < 2; k++) { gl.enableVertexAttribArray(1 + k); gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 32, k * 16); gl.vertexAttribDivisor(1 + k, 1); }
    gl.bindVertexArray(null);
    // 尾迹带
    this.ribbonVAO = gl.createVertexArray();
    gl.bindVertexArray(this.ribbonVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.ribbon);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    // 护盾球面
    const NU = 160, NV = 110, pos = [], idx = [];
    for (let j = 0; j <= NV; j++) {
      const th = (j / NV) * Math.PI;
      for (let i = 0; i <= NU; i++) {
        const ph = (i / NU) * Math.PI * 2;
        // 轴沿 Z
        pos.push(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th));
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i, b = a + NU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    this.shieldVAO = gl.createVertexArray();
    gl.bindVertexArray(this.shieldVAO);
    buffer(gl, new Float32Array(pos));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    this.shieldCount = idx.length;
    gl.bindVertexArray(null);
    // 碎块立方体
    const dc = [];
    const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, s = f & 1 ? -1 : 1, u = (a + 1) % 3, v = (a + 2) % 3;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      for (let [cu, cv] of corners) {
        if (s < 0) [cu, cv] = [cv, cu];
        const p = [0, 0, 0]; p[a] = 0.5 * s; p[u] = 0.5 * cu; p[v] = 0.5 * cv;
        dc.push(...p, ...N[f]);
      }
    }
    this.debrisCube = buffer(gl, new Float32Array(dc));
    // 星点
    const rnd = mulberry32(1234);
    const stars = [];
    const NS = 14000;
    const bandN = V.norm([0.25, 0.92, -0.30]);
    for (let i = 0; i < NS; i++) {
      let d;
      for (;;) {
        const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
        d = [r * Math.cos(a), z, r * Math.sin(a)];
        if (i % 3 === 0) { const k = V.dot(d, bandN); d = V.norm(V.madd(d, bandN, -k * 0.8)); }
        break;
      }
      const m = Math.pow(rnd(), 7);
      const b = 0.06 + m * 3.2 + (rnd() < 0.15 ? 0.14 : 0);
      const t = rnd();
      const col = t < 0.18 ? [1.0, 0.72, 0.48] : t < 0.62 ? [0.95, 0.96, 1.0] : [0.60, 0.76, 1.0];
      const size = 1.4 + m * 3.6;
      stars.push(d[0], d[1], d[2], b, col[0], col[1], col[2], size);
    }
    this.starCount = NS;
    this.starVAO = gl.createVertexArray();
    gl.bindVertexArray(this.starVAO);
    buffer(gl, new Float32Array(stars));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
    this._bakeNebula();
  }

  _bakeNebula() {
    const gl = this.gl, size = 1536;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    const levels = Math.floor(Math.log2(size)) + 1;
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.viewport(0, 0, size, size);
    gl.useProgram(this.P.nebula.p);
    gl.bindVertexArray(this.emptyVAO);
    for (let face = 0; face < 6; face++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, tex, 0);
      gl.uniform1i(this.P.nebula.u.uFace, face);
      // 分条绘制，避免单次绘制过久
      gl.enable(gl.SCISSOR_TEST);
      for (let i = 0; i < 4; i++) { gl.scissor(0, (size / 4) * i, size, size / 4); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.SCISSOR_TEST);
      gl.flush();
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.deleteFramebuffer(f);
    this.nebula = tex;
  }

  _tex3D(data, dims) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, dims[0], dims[1], dims[2], 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    return t;
  }

  _instVAO(buf, sizes) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    let off = 0;
    sizes.forEach((s, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride, off);
      gl.vertexAttribDivisor(i, 1);
      off += s * 4;
    });
    gl.bindVertexArray(null);
    return vao;
  }

  // 上传造型
  addModel(name, res) {
    const gl = this.gl;
    const parts = [];
    for (const p of res.parts) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      buffer(gl, p.data);
      gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_SHORT, 12, 0); gl.vertexAttribDivisor(0, 1);
      gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_SHORT, 12, 8); gl.vertexAttribDivisor(1, 1);
      gl.bindVertexArray(null);
      const o = res.origin;
      const chunk = { vao, count: p.count, min: [p.min[0] + o[0], p.min[1] + o[1], p.min[2] + o[2]], max: [p.max[0] + o[0], p.max[1] + o[1], p.max[2] + o[2]] };
      (parts[p.part] || (parts[p.part] = [])).push(chunk);
    }
    const all = [];
    for (const list of parts) if (list) all.push(...list);
    let occ = null;
    if (res.occ) {
      const d = res.occ.dims, s = res.occ.scale;
      occ = { tex: this._tex3D(res.occ.data, d), scale: [1 / (d[0] * s), 1 / (d[1] * s), 1 / (d[2] * s)], cell: s };
    }
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const c of all) for (let q = 0; q < 3; q++) { min[q] = Math.min(min[q], c.min[q]); max[q] = Math.max(max[q], c.max[q]); }
    this.models[name] = { parts, all, occ, origin: res.origin, min, max, quads: all.reduce((a, c) => a + c.count, 0) };
  }

  // 碎块批次：list of {p:[x,y,z], t0, v:[..], size, axis, w, mat, life, heat, drag}
  makeDebris(list) {
    const gl = this.gl;
    const data = new Float32Array(list.length * 16);
    list.forEach((d, i) => data.set([d.p[0], d.p[1], d.p[2], d.t0, d.v[0], d.v[1], d.v[2], d.size, d.axis[0], d.axis[1], d.axis[2], d.w, d.mat, d.life, d.heat, d.drag], i * 16));
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.debrisCube);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    buffer(gl, data);
    for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(2 + k); gl.vertexAttribPointer(2 + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(2 + k, 1); }
    gl.bindVertexArray(null);
    return { vao, count: list.length };
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    const T = this.targets;
    if (T) {
      gl.deleteFramebuffer(T.msaa); gl.deleteRenderbuffer(T.rbC); gl.deleteRenderbuffer(T.rbD);
      gl.deleteTexture(T.color); gl.deleteTexture(T.depth); gl.deleteFramebuffer(T.resolve); gl.deleteFramebuffer(T.fx);
      for (const b of T.bloom) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); }
    }
    const rbC = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rbC);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA16F, w, h);
    const rbD = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rbD);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);
    const msaa = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
    const color = texture2D(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const depth = texture2D(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    const resolve = fbo(gl, color, depth);
    const fx = fbo(gl, color, null);
    const bloom = [];
    let bw = w, bh = h;
    for (let i = 0; i < 7; i++) {
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
      const t = texture2D(gl, bw, bh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
      bloom.push({ t, f: fbo(gl, t), w: bw, h: bh });
      if (bw <= 8 || bh <= 8) break;
    }
    this.targets = { msaa, rbC, rbD, color, depth, resolve, fx, bloom };
  }

  // 视锥剔除用平面
  _planes(m) {
    const p = [];
    for (let i = 0; i < 3; i++) for (const s of [1, -1]) {
      const a = m[3] + s * m[i], b = m[7] + s * m[4 + i], c = m[11] + s * m[8 + i], d = m[15] + s * m[12 + i];
      const l = Math.hypot(a, b, c) || 1;
      p.push([a / l, b / l, c / l, d / l]);
    }
    return p;
  }
  _visible(planes, c, r) {
    for (const p of planes) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
    return true;
  }
  _sphere(m, chunk) {
    const cx = (chunk.min[0] + chunk.max[0]) / 2, cy = (chunk.min[1] + chunk.max[1]) / 2, cz = (chunk.min[2] + chunk.max[2]) / 2;
    const rx = chunk.max[0] - chunk.min[0], ry = chunk.max[1] - chunk.min[1], rz = chunk.max[2] - chunk.min[2];
    return { c: M4.xform(m, [cx, cy, cz]), r: 0.5 * Math.hypot(rx, ry, rz) };
  }

  _selectLights(lights, c, r, n = 16) {
    if (!this._lp) { this._lp = new Float32Array(64); this._lc = new Float32Array(48); }
    const cand = [];
    for (const l of lights) {
      const d = Math.hypot(l.p[0] - c[0], l.p[1] - c[1], l.p[2] - c[2]);
      if (d > l.r + r) continue;
      const lum = l.c[0] + l.c[1] + l.c[2];
      const near = Math.max(d - r, 0) / l.r;
      cand.push([lum * (1.02 - near) * (1.02 - near), l]);
    }
    if (cand.length > n) cand.sort((a, b) => b[0] - a[0]);
    const k = Math.min(n, cand.length);
    for (let i = 0; i < k; i++) {
      const l = cand[i][1];
      this._lp[i * 4] = l.p[0]; this._lp[i * 4 + 1] = l.p[1]; this._lp[i * 4 + 2] = l.p[2]; this._lp[i * 4 + 3] = l.r;
      this._lc[i * 3] = l.c[0]; this._lc[i * 3 + 1] = l.c[1]; this._lc[i * 3 + 2] = l.c[2];
    }
    return k;
  }

  _shadowPass(frame) {
    const gl = this.gl, env = frame.env;
    const P = this.P.shadow;
    gl.useProgram(P.p);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    this.shadowM = [];
    const L = V.norm(env.sunDir);
    env.cascades.forEach((cas, i) => {
      const R = cas.radius;
      // 纹素对齐，减少阴影闪动
      const up = Math.abs(L[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
      const view = M4.lookAt([L[0] * 4000, L[1] * 4000, L[2] * 4000], [0, 0, 0], up);
      const c = M4.xform(view, cas.center);
      const texel = (2 * R) / SHADOW_SIZE;
      const cx = Math.floor(c[0] / texel) * texel, cy = Math.floor(c[1] / texel) * texel;
      const proj = M4.ortho(cx - R, cx + R, cy - R, cy + R, -c[2] - 2500, -c[2] + 2500);
      const vp = M4.mul(proj, view);
      this.shadowM[i] = vp;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow[i].f);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(P.u.uLightVP, false, vp);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.1, 2.0);
      const planes = this._planes(vp);
      for (const d of frame.draws) {
        if (d.castShadow === false || d.holo) continue;
        const model = this.models[d.model];
        if (!model) continue;
        const chunks = d.part !== undefined ? model.parts[d.part] : model.all;
        if (!chunks) continue;
        gl.uniformMatrix4fv(P.u.uModel, false, d.matrix);
        gl.uniform3f(P.u.uOrigin, ...model.origin);
        for (const ch of chunks) {
          const s = this._sphere(d.matrix, ch);
          if (!this._visible(planes, s.c, s.r)) continue;
          gl.bindVertexArray(ch.vao);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ch.count);
        }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    });
  }

  _voxelSetup(P, frame) {
    const gl = this.gl, env = frame.env, u = P.u;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
    gl.uniform4fv(u.uAlb, this.mats.a); gl.uniform4fv(u.uEm, this.mats.e); gl.uniform4fv(u.uMet, this.mats.m);
    gl.uniform3fv(u.uCam, frame.camera.eye);
    gl.uniform1f(u.uTime, frame.fxTime ?? frame.time);
    gl.uniform3fv(u.uSunDir, V.norm(env.sunDir));
    gl.uniform3fv(u.uSunColor, env.sunColor);
    gl.uniform3fv(u.uFillDir, V.norm(env.fillDir));
    gl.uniform3fv(u.uFillColor, env.fillColor);
    gl.uniform3fv(u.uRimColor, env.rimColor);
    gl.uniform1i(u.uOcc, 0);
    gl.uniform1i(u.uShadow0, 1); gl.uniform1i(u.uShadow1, 2); gl.uniform1i(u.uDepth, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadow[0].t);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shadow[1].t);
    gl.uniform1f(u.uShadowOn, env.cascades ? 1 : 0);
    gl.uniform1f(u.uShadowLift, env.shadowLift ?? 0);
    if (env.cascades) {
      gl.uniformMatrix4fv(u.uShadowM0, false, this.shadowM[0]);
      gl.uniformMatrix4fv(u.uShadowM1, false, this.shadowM[1]);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  _drawVoxels(P, frame, draws, planes) {
    const gl = this.gl, u = P.u, env = frame.env;
    for (const d of draws) {
      const model = this.models[d.model];
      if (!model) continue;
      const chunks = d.part !== undefined ? model.parts[d.part] : model.all;
      if (!chunks) continue;
      // 镜头前景结构（转场闸板）：压缩深度范围，保证不被场景几何穿插，后续特效也按此遮挡
      gl.depthRange(0, d.front ? 0.02 : 1);
      let first = true;
      for (const ch of chunks) {
        const s = this._sphere(d.matrix, ch);
        if (!this._visible(planes, s.c, s.r)) continue;
        if (first) {
          first = false;
          gl.uniformMatrix4fv(u.uModel, false, d.matrix);
          gl.uniform3f(u.uOrigin, ...model.origin);
          const occ = model.occ;
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_3D, occ ? occ.tex : this.emptyOcc);
          gl.uniform3fv(u.uOccScale, occ ? occ.scale : [0.1, 0.1, 0.1]);
          gl.uniform1f(u.uOccCell, occ ? occ.cell : 1);
          gl.uniform1f(u.uOccStrength, occ ? (d.occ ?? env.occStrength ?? 1.0) : 0);
          const interior = d.interior ? 1 : (env.interior ? 1 : 0);
          gl.uniform1f(u.uInterior, interior);
          gl.uniform3fv(u.uAmbSky, d.amb ? d.amb[0] : env.ambSky);
          gl.uniform3fv(u.uAmbGround, d.amb ? d.amb[1] : env.ambGround);
          gl.uniform4fv(u.uFog, d.fog || env.fog || [0, 0, 0, 0]);
          gl.uniform1f(u.uEngine, d.engine ?? 1);
          gl.uniform4fv(u.uCharge, d.charge || [0, 0, 0, 1]);
          gl.uniform1f(u.uMuzzle, d.muzzle || 0);
          gl.uniform1f(u.uBreath, d.breath ?? 1);
          gl.uniform1f(u.uEmit, d.emit ?? 1);
          gl.uniform1f(u.uFlowSpeed, d.flow ?? 0.8);
          gl.uniform4fv(u.uShield, d.shield || [0, 0, 0, 0]);
          gl.uniform1f(u.uShieldAmt, d.shield ? d.shieldAmt : 0);
          gl.uniform4fv(u.uCrack, d.crack || [0, 0, 0, 0]);
          gl.uniform1f(u.uHeat, d.heat || 0);
          gl.uniform4fv(u.uHot, d.hot || [0, 0, 0, 1]);
          gl.uniform1f(u.uHotAmt, d.hotAmt || 0);
          gl.uniform1f(u.uHolo, d.holo ? d.holoAlpha ?? 1 : 0);
          if (d.cull === false) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
        }
        const nl = this._selectLights(frame.lights, s.c, s.r);
        gl.uniform1i(u.uNumLights, nl);
        if (nl) { gl.uniform4fv(u.uLightP, this._lp.subarray(0, nl * 4)); gl.uniform3fv(u.uLightC, this._lc.subarray(0, nl * 3)); }
        gl.bindVertexArray(ch.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ch.count);
        this.stats.quads += ch.count; this.stats.calls++;
      }
    }
    gl.depthRange(0, 1);
  }

  render(frame) {
    const gl = this.gl, T = this.targets, w = this.w, h = this.h;
    const cam = frame.camera, env = frame.env;
    this.stats = { quads: 0, calls: 0 };
    const view = M4.lookAt(cam.eye, cam.target, cam.up);
    const proj = M4.perspective((cam.fov * Math.PI) / 180, w / h, cam.near, cam.far);
    this.view = view; this.proj = proj;
    this.viewProj = M4.mul(proj, view);
    const planes = this._planes(this.viewProj);

    if (env.cascades) this._shadowPass(frame);

    // ── 主通道（MSAA） ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.msaa);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.clearColor(env.clear ? env.clear[0] : 0, env.clear ? env.clear[1] : 0, env.clear ? env.clear[2] : 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);

    if (env.sky) {
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      const rot = view.slice(); rot[12] = 0; rot[13] = 0; rot[14] = 0;
      const vpr = M4.mul(proj, rot);
      const inv = M4.invert(vpr);
      let P = this.P.sky; gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.uInvVP, false, inv);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.nebula);
      gl.uniform1i(P.u.uNeb, 0);
      gl.uniform3fv(P.u.uSunDir, V.norm(env.sunDir));
      gl.uniform3fv(P.u.uPlanetDir, V.norm(env.planetDir));
      gl.uniform1f(P.u.uPlanetAng, env.planetAng);
      gl.uniform1f(P.u.uTime, frame.fxTime ?? frame.time);
      gl.uniform1f(P.u.uSkyGain, env.skyGain ?? 1);
      gl.bindVertexArray(this.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      P = this.P.star; gl.useProgram(P.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniformMatrix4fv(P.u.uVPRot, false, vpr);
      gl.uniform1f(P.u.uScale, h / 1080);
      gl.uniform1f(P.u.uTime, frame.fxTime ?? frame.time);
      gl.uniform3fv(P.u.uPlanetDir, V.norm(env.planetDir));
      gl.uniform1f(P.u.uPlanetAng, env.planetAng);
      gl.bindVertexArray(this.starVAO);
      gl.drawArrays(gl.POINTS, 0, this.starCount);
      gl.disable(gl.BLEND);
    }

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    this._voxelSetup(this.P.voxel, frame);
    this._drawVoxels(this.P.voxel, frame, frame.draws.filter((d) => !d.holo), planes);

    // 碎块
    if (frame.debris.length) {
      const P = this.P.debris, u = P.u;
      gl.useProgram(P.p);
      gl.enable(gl.CULL_FACE);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform4fv(u.uAlb, this.mats.a); gl.uniform4fv(u.uEm, this.mats.e);
      gl.uniform3fv(u.uCam, cam.eye);
      gl.uniform3fv(u.uSunDir, V.norm(env.sunDir)); gl.uniform3fv(u.uSunColor, env.sunColor);
      gl.uniform3fv(u.uFillDir, V.norm(env.fillDir)); gl.uniform3fv(u.uFillColor, env.fillColor);
      gl.uniform3fv(u.uAmbSky, env.ambSky); gl.uniform3fv(u.uAmbGround, env.ambGround);
      for (const b of frame.debris) {
        const c = b.center || cam.eye;
        const nl = this._selectLights(frame.lights, c, b.radius || 4000);
        gl.uniform1i(u.uNumLights, nl);
        if (nl) { gl.uniform4fv(u.uLightP, this._lp.subarray(0, nl * 4)); gl.uniform3fv(u.uLightC, this._lc.subarray(0, nl * 3)); }
        gl.uniform3fv(u.uOffset, b.offset);
        gl.uniform1f(u.uTime, b.time);
        gl.bindVertexArray(b.batch.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, b.batch.count);
      }
    }

    // 解析 MSAA
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.resolve);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);

    this._effects(frame, planes);
    this._post(frame);
  }

  _effects(frame, planes) {
    const gl = this.gl, T = this.targets, env = frame.env, cam = frame.camera;
    const nf = [cam.near, cam.far];
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fx);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enable(gl.BLEND);

    // 体积光
    if (frame.volumes && frame.volumes.length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      const P = this.P.volume, u = P.u;
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.depth);
      gl.uniform1i(u.uDepth, 3);
      gl.uniformMatrix4fv(u.uInvProj, false, M4.invert(this.proj));
      gl.uniformMatrix4fv(u.uInvView, false, M4.invert(this.view));
      gl.uniform3fv(u.uCam, cam.eye);
      const list = frame.volumes.slice(0, 24);
      const p = new Float32Array(96), c = new Float32Array(72);
      list.forEach((l, i) => { p.set([l.p[0], l.p[1], l.p[2], l.r], i * 4); c.set(l.c, i * 3); });
      gl.uniform1i(u.uCount, list.length);
      gl.uniform4fv(u.uP, p); gl.uniform3fv(u.uC, c);
      gl.bindVertexArray(this.emptyVAO);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 全息体素
    const holos = frame.draws.filter((d) => d.holo);
    if (holos.length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      this._voxelSetup(this.P.voxel, frame);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.depth);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(this.P.voxel.u.uRes, this.w, this.h);
      this._drawVoxels(this.P.voxel, frame, holos, planes);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    }

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    const bindDepth = (P) => {
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.depth);
      gl.uniform1i(P.u.uDepth, 3);
      gl.uniform2fv(P.u.uNearFar, nf);
      gl.uniform1f(P.u.uTime, frame.fxTime ?? frame.time);
      gl.activeTexture(gl.TEXTURE0);
    };

    // 尘烟等遮挡型精灵（先画）
    const drawSprites = (arr) => {
      if (!arr.length) return;
      const P = this.P.sprite; gl.useProgram(P.p); bindDepth(P);
      gl.uniformMatrix4fv(P.u.uView, false, this.view); gl.uniformMatrix4fv(P.u.uProj, false, this.proj);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.sprite);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.spriteVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, arr.length / 12);
    };
    drawSprites(frame.smoke);

    // 尾迹带
    if (frame.ribbons && frame.ribbons.ranges.length) {
      const P = this.P.ribbon; gl.useProgram(P.p); bindDepth(P);
      gl.uniformMatrix4fv(P.u.uViewProj, false, this.viewProj);
      gl.uniformMatrix4fv(P.u.uView, false, this.view);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.ribbon);
      gl.bufferData(gl.ARRAY_BUFFER, frame.ribbons.data, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.ribbonVAO);
      for (const [start, count] of frame.ribbons.ranges) gl.drawArrays(gl.TRIANGLE_STRIP, start, count);
    }

    // 尾焰
    if (frame.plumes.length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      const P = this.P.plume; gl.useProgram(P.p); bindDepth(P);
      gl.uniformMatrix4fv(P.u.uViewProj, false, this.viewProj);
      gl.uniform3fv(P.u.uCam, cam.eye);
      gl.uniform3fv(P.u.uCamFwd, V.norm(V.sub(cam.target, cam.eye)));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.plume);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(frame.plumes), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.plumeVAO);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, frame.plumes.length / 8);
      gl.cullFace(gl.BACK); gl.disable(gl.CULL_FACE);
    }

    // 护盾
    if (frame.shields.length) {
      gl.blendFunc(gl.ONE, gl.ONE);
      const P = this.P.shield, u = P.u; gl.useProgram(P.p); bindDepth(P);
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3fv(u.uCam, cam.eye);
      gl.bindVertexArray(this.shieldVAO);
      for (const s of frame.shields) {
        if (!this._visible(planes, s.center, Math.max(...s.radii) * 1.1)) continue;
        gl.uniformMatrix4fv(u.uModel, false, s.matrix);
        gl.uniform3fv(u.uRadii, s.radii); gl.uniform3fv(u.uCenter, s.local);
        gl.uniform1f(u.uScale, s.scale);
        gl.uniform3fv(u.uTint, s.tint);
        gl.uniform1f(u.uProg, s.prog); gl.uniform1f(u.uAlpha, s.alpha); gl.uniform1f(u.uThin, s.thin); gl.uniform1f(u.uSeed, s.seed);
        gl.drawElements(gl.TRIANGLES, this.shieldCount, gl.UNSIGNED_INT, 0);
      }
    }

    // 光束 / 弹丸 / 曳光 / 流尘
    gl.blendFunc(gl.ONE, gl.ONE);
    if (frame.glows.length) {
      const P = this.P.capsule; gl.useProgram(P.p); bindDepth(P);
      gl.uniformMatrix4fv(P.u.uView, false, this.view); gl.uniformMatrix4fv(P.u.uProj, false, this.proj);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf.capsule);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(frame.glows), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.capsuleVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.glows.length / 16);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    drawSprites(frame.sprites);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  _post(frame) {
    const gl = this.gl, T = this.targets, post = frame.post;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);
    let P = this.P.down; gl.useProgram(P.p);
    gl.uniform1i(P.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    let src = T.color, sw = this.w, sh = this.h;
    T.bloom.forEach((b, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.f);
      gl.viewport(0, 0, b.w, b.h);
      gl.bindTexture(gl.TEXTURE_2D, src);
      gl.uniform2f(P.u.uTexel, 1 / sw, 1 / sh);
      gl.uniform1f(P.u.uFirst, i === 0 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = b.t; sw = b.w; sh = b.h;
    });
    P = this.P.up; gl.useProgram(P.p);
    gl.uniform1i(P.u.uTex, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = T.bloom.length - 1; i > 0; i--) {
      const s = T.bloom[i], d = T.bloom[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.f);
      gl.viewport(0, 0, d.w, d.h);
      gl.bindTexture(gl.TEXTURE_2D, s.t);
      gl.uniform2f(P.u.uTexel, 1 / s.w, 1 / s.h);
      gl.uniform1f(P.u.uWeight, post.bloomSpread ?? 0.82);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    P = this.P.comp; gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.color); gl.uniform1i(P.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.bloom[0].t); gl.uniform1i(P.u.uBloom, 1);
    gl.uniform1f(P.u.uExposure, post.exposure);
    gl.uniform1f(P.u.uBloomK, post.bloom);
    gl.uniform1f(P.u.uVignette, post.vignette);
    gl.uniform3fv(P.u.uLift, post.lift || [0.004, 0.006, 0.012]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }
}
