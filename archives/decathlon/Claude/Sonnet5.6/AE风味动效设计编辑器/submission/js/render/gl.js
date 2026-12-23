// WebGL2 基础：着色器、渲染目标池、全屏绘制
export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('此浏览器不支持 WebGL 2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('缺少 EXT_color_buffer_float 扩展');
  gl.getExtension('OES_texture_float_linear');
  return gl;
}

export class GLKit {
  constructor(gl) {
    this.gl = gl;
    this.pool = new Map();
    this.maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.empty = gl.createVertexArray();
    this.programs = new Map();
  }
  program(name, vs, fs) {
    let p = this.programs.get(name);
    if (p) return p;
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`着色器编译失败 ${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`着色器链接失败 ${name}: ${gl.getProgramInfoLog(prog)}`);
    const u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      const nm = info.name.replace(/\[0\]$/, '');
      u[nm] = gl.getUniformLocation(prog, info.name);
    }
    p = { prog, u };
    this.programs.set(name, p);
    return p;
  }
  use(p) { this.gl.useProgram(p.prog); return p; }

  texture(w, h, { internal, format, type, filter, wrap } = {}) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal ?? gl.RGBA16F, w, h, 0, format ?? gl.RGBA, type ?? gl.HALF_FLOAT, null);
    const f = filter ?? gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ?? gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap ?? gl.CLAMP_TO_EDGE);
    return t;
  }
  // kind: 'color' | 'byte' | 'msaa' | 'msaaDepth' | 'colorDepth'
  target(w, h, kind = 'color') {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0);
    const key = `${kind}:${w}x${h}`;
    const list = this.pool.get(key);
    if (list && list.length) { const t = list.pop(); t.free = false; return t; }
    const gl = this.gl;
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const t = { fbo, w, h, key, kind, free: false };
    if (kind === 'msaa' || kind === 'msaaDepth') {
      const c = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.maxSamples, gl.RGBA16F, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      t.rb = c;
      if (kind === 'msaaDepth') {
        const d = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, d);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.maxSamples, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
        t.depthRb = d;
      }
    } else {
      t.tex = this.texture(w, h, kind === 'byte' ? { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE } : {});
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      if (kind === 'colorDepth') {
        t.depth = this.texture(w, h, { internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, filter: gl.NEAREST });
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.depth, 0);
      }
    }
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`帧缓冲不完整 ${kind} ${w}x${h} ${st}`);
    return t;
  }
  release(t) {
    if (!t || t.free) return;
    t.free = true;
    let l = this.pool.get(t.key);
    if (!l) this.pool.set(t.key, (l = []));
    l.push(t);
  }
  // 释放尺寸不再使用的缓冲
  trim(keepSizes) {
    const gl = this.gl;
    for (const [key, list] of this.pool) {
      const size = key.split(':')[1];
      if (keepSizes.has(size)) continue;
      for (const t of list) {
        gl.deleteFramebuffer(t.fbo);
        if (t.tex) gl.deleteTexture(t.tex);
        if (t.depth) gl.deleteTexture(t.depth);
        if (t.rb) gl.deleteRenderbuffer(t.rb);
        if (t.depthRb) gl.deleteRenderbuffer(t.depthRb);
      }
      this.pool.delete(key);
    }
  }
  bind(t, clear) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    if (t) gl.viewport(0, 0, t.w, t.h);
    if (clear) {
      gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
      gl.clearDepth(1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | (t && (t.depth || t.depthRb) ? gl.DEPTH_BUFFER_BIT : 0));
    }
  }
  blit(src, dst, depth = false) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
    gl.blitFramebuffer(0, 0, src.w, src.h, 0, 0, dst.w, dst.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (depth) gl.blitFramebuffer(0, 0, src.w, src.h, 0, 0, dst.w, dst.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  }
  // 将 msaa 目标解析为普通纹理目标
  resolve(ms, kind = 'color') {
    const out = this.target(ms.w, ms.h, kind);
    this.blit(ms, out, kind === 'colorDepth');
    return out;
  }
  tex(unit, texture, loc, target) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target ?? gl.TEXTURE_2D, texture);
    if (loc) gl.uniform1i(loc, unit);
  }
  full() {
    const gl = this.gl;
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // 预乘 alpha 混合
  blend(mode) {
    const gl = this.gl;
    if (!mode) { gl.disable(gl.BLEND); return; }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    if (mode === 'over') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
    else if (mode === 'additive') gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}

export const VS_FULL = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
