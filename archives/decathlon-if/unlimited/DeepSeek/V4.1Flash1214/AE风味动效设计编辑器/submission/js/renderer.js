// WebGL2 渲染器：三维实体/粒子/阴影/景深/辉光 + 二维矢量合成、蒙版、效果、混合与运动模糊
import {
  createEvalContext, evaluateProp, worldMatrix2D, worldMatrix3D, layerWorldAnchor, layerParent,
  localMatrix3D, motionPathData, findLayer,
} from './anim.js';
import { evaluateNode, evaluateAllFields } from './nodes.js';
import { sampleSimulation } from './sim.js';
import { evalShapeGeometry, pathToLoop } from './shapes.js';
import {
  triangulateLoops, strokeTriangles, trimPolyline, roundedRectLoop, ellipseLoop, rayMeshNearest,
} from './geometry.js';
import { textLayout } from './font.js';
import {
  m4, m2Point, hexToRgb, clamp, lerp, smoothstep, deg2rad, v3,
} from './math.js';
import * as G from './glsl.js';

const BLEND_MODES = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };
const MAX_DEPTH = 2;

function isProp(v) {
  return !!(v && typeof v === 'object' && !Array.isArray(v) && 'value' in v && Array.isArray(v.keys));
}
function evalAny(v, t, ctx, owner, fallback) {
  if (isProp(v)) return evaluateProp(v, t, ctx, owner);
  return v === undefined ? fallback : v;
}
function clamp01(x) { return clamp(Number(x) || 0, 0, 1); }

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.glCanvas = canvas;
    const gl = this.glCanvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: true,
      powerPreference: 'high-performance', desynchronized: false,
    });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2');
    this.gl = gl;
    this.presentCtx = null;
    this.extFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.W = 0; this.H = 0;
    this.targets = {};
    this.textCache = new Map();
    this.lastFinal = null;
    this.frameInfo = null;
    this.simCache = new Map();
    this._initPrograms();
    this._initBuffers();
  }

  _compile(vsSrc, fsSrc, name) {
    const gl = this.gl;
    const make = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`着色器编译失败 [${name}]: ${log}`);
      }
      return sh;
    };
    const vs = make(gl.VERTEX_SHADER, vsSrc), fs = make(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      throw new Error(`着色器链接失败 [${name}]: ${log}`);
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
    const uniforms = new Map();
    return {
      prog,
      u(n) {
        if (!uniforms.has(n)) uniforms.set(n, gl.getUniformLocation(prog, n));
        return uniforms.get(n);
      },
    };
  }

  _initPrograms() {
    const defs = {
      copy: [G.FS_VERT, G.COPY_FRAG],
      accum: [G.FS_VERT, G.ACCUM_FRAG],
      t2d: [G.T2D_VERT, G.T2D_FRAG],
      quad: [G.QUAD_VERT, G.QUAD_FRAG],
      pbr: [G.PBR_VERT, G.PBR_FRAG],
      depth: [G.DEPTH_VERT, G.DEPTH_FRAG],
      particle: [G.PARTICLE_VERT, G.PARTICLE_FRAG],
      trail: [G.TRAIL_VERT, G.TRAIL_FRAG],
      bright: [G.FS_VERT, G.BRIGHT_FRAG],
      blur: [G.FS_VERT, G.BLUR_FRAG],
      post: [G.FS_VERT, G.POST_FRAG],
      copyMask: [G.FS_VERT, G.FULLSCREEN_COPY_WITH_MASK_FRAG],
      maskCombine: [G.FS_VERT, G.MASK_COMBINE_FRAG],
      matte: [G.FS_VERT, G.MATTE_FRAG],
      composite: [G.FS_VERT, G.COMPOSITE_FRAG],
      adjust: [G.FS_VERT, G.ADJUST_FRAG],
      fxBlur: [G.FS_VERT, G.EFFECT_BLUR_FRAG],
      fxBright: [G.FS_VERT, G.EFFECT_BRIGHT_FRAG],
      fxGlowAdd: [G.FS_VERT, G.EFFECT_GLOW_ADD_FRAG],
      fxShadowExtract: [G.FS_VERT, G.EFFECT_SHADOW_EXTRACT_FRAG],
      fxShadowComp: [G.FS_VERT, G.EFFECT_SHADOW_COMP_FRAG],
      fxHsl: [G.FS_VERT, G.EFFECT_HSL_FRAG],
    };
    this.programs = {};
    for (const [name, [vs, fs]] of Object.entries(defs)) {
      this.programs[name] = this._compile(vs, fs, name);
    }
  }

  _initBuffers() {
    const gl = this.gl;
    // fullscreen triangle
    this.fsVao = gl.createVertexArray();
    gl.bindVertexArray(this.fsVao);
    const fsBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fsBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // quad
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const qBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // 2D dynamic
    this.t2dVao = gl.createVertexArray();
    gl.bindVertexArray(this.t2dVao);
    this.t2dBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.t2dBuffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
    // mesh interleaved pos+normal
    this.meshVao = gl.createVertexArray();
    gl.bindVertexArray(this.meshVao);
    this.meshBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    // particles
    this.particleVao = gl.createVertexArray();
    gl.bindVertexArray(this.particleVao);
    this.particleBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuffer);
    // center3, corner2, color3, data2 => stride 40
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 40, 32);
    // trails pos3 color3 data2 => stride 32
    this.trailVao = gl.createVertexArray();
    gl.bindVertexArray(this.trailVao);
    this.trailBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindVertexArray(null);
  }

  // ---------- targets ----------
  _createFBO(w, h, opts = {}) {
    const gl = this.gl;
    const hdr = !!opts.hdr && this.extFloat;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let depthTex = null;
    if (opts.depth) {
      depthTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, depthTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    }
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) console.warn('FBO incomplete', st, w, h, opts);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, depthTex, w, h };
  }

  _createShadowFBO(size) {
    const gl = this.gl;
    const depthTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depthTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) console.warn('Shadow FBO incomplete', st);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, depthTex, w: size, h: size };
  }

  _destroyTargets() {
    const gl = this.gl;
    for (const t of Object.values(this.targets)) {
      if (t.fbo) gl.deleteFramebuffer(t.fbo);
      if (t.tex) gl.deleteTexture(t.tex);
      if (t.depthTex) gl.deleteTexture(t.depthTex);
    }
    this.targets = {};
  }

  ensureSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.W && h === this.H) return;
    this._destroyTargets();
    this.W = w; this.H = h;
    this.canvas.width = w; this.canvas.height = h;
    this.glCanvas.width = w; this.glCanvas.height = h;
    const T = this.targets;
    for (let i = 0; i <= MAX_DEPTH; i++) {
      // 预合成内部合成使用半浮点，避免半透明图层经 8 位中间缓冲产生量化误差
      T[`compA_${i}`] = this._createFBO(w, h, i >= 1 ? { hdr: true } : {});
      T[`compB_${i}`] = this._createFBO(w, h, i >= 1 ? { hdr: true } : {});
    }
    T.layerA = this._createFBO(w, h);
    T.layerB = this._createFBO(w, h);
    T.tmpA = this._createFBO(w, h);
    T.tmpB = this._createFBO(w, h);
    T.maskA = this._createFBO(w, h);
    T.maskB = this._createFBO(w, h);
    T.accum = this._createFBO(w, h);
    T.scene = this._createFBO(w, h, { hdr: true, depth: true });
    const bw = Math.max(64, Math.floor(w / 4)), bh = Math.max(64, Math.floor(h / 4));
    T.bloomA = this._createFBO(bw, bh, { hdr: true });
    T.bloomB = this._createFBO(bw, bh, { hdr: true });
    T.shadow = this._createShadowFBO(2048);
    this.frameInfo = null;
  }

  _tex(nameOrTex) {
    if (!nameOrTex) return null;
    if (typeof nameOrTex === 'string') return this.targets[nameOrTex].tex;
    return nameOrTex.tex || nameOrTex;
  }

  _bindTex(unit, texOrName, loc) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this._tex(texOrName));
    if (loc !== undefined && loc !== null) gl.uniform1i(loc, unit);
  }

  _clearTarget(name, rgba) {
    const gl = this.gl;
    const t = this.targets[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  _fsPass(progName, targetName, setup) {
    const gl = this.gl;
    const p = this.programs[progName];
    const t = targetName ? this.targets[targetName] : null;
    if (targetName && !t) throw new Error('未知渲染目标 ' + targetName);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : this.W, t ? t.h : this.H);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.useProgram(p.prog);
    gl.bindVertexArray(this.fsVao);
    if (setup) setup(p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  _copy(srcName, dstName) {
    if (srcName === dstName) return;
    this._fsPass('copy', dstName, (p) => this._bindTex(0, srcName, p.u('uTex')));
  }

  _accumInto(srcName, weight) {
    const gl = this.gl;
    const p = this.programs.accum;
    const t = this.targets.accum;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(p.prog);
    gl.bindVertexArray(this.fsVao);
    this._bindTex(0, srcName, p.u('uTex'));
    gl.uniform1f(p.u('uWeight'), weight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  _present(finalName) {
    this._fsPass('copy', null, (p) => this._bindTex(0, finalName, p.u('uTex')));
  }

  _otherLayer(tex) { return tex === 'layerA' ? 'layerB' : 'layerA'; }

  // ---------- 2D primitives ----------
  _draw2D(targetName, M, verts) {
    if (!verts || verts.length < 18) return;
    const gl = this.gl;
    const t = this.targets[targetName];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const p = this.programs.t2d;
    gl.useProgram(p.prog);
    gl.bindVertexArray(this.t2dVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.t2dBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    gl.uniformMatrix3fv(p.u('uM'), false, new Float32Array([M[0], M[1], 0, M[2], M[3], 0, M[4], M[5], 1]));
    gl.uniform2f(p.u('uSize'), this.W, this.H);
    gl.uniform1f(p.u('uOpacity'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / 6);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  _drawQuad(targetName, srcTex, M) {
    const gl = this.gl;
    const t = this.targets[targetName];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const p = this.programs.quad;
    gl.useProgram(p.prog);
    gl.bindVertexArray(this.quadVao);
    gl.uniformMatrix3fv(p.u('uM'), false, new Float32Array([M[0], M[1], 0, M[2], M[3], 0, M[4], M[5], 1]));
    gl.uniform2f(p.u('uSize'), this.W, this.H);
    this._bindTex(0, srcTex, p.u('uTex'));
    gl.uniform1f(p.u('uOpacity'), 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  _buildTextVertices(layer, comp, t, ctx) {
    const owner = { layer, comp };
    const tx = layer.text || {};
    const content = String(tx.content ?? '');
    const size = Number(evalAny(tx.size, t, ctx, owner, 200)) || 200;
    const tracking = Number(evalAny(tx.tracking, t, ctx, owner, 0)) || 0;
    const lineHeight = Number(evalAny(tx.lineHeight, t, ctx, owner, 1.1)) || 1.1;
    const align = String(tx.align || 'center');
    const key = `${layer.id}|${content}|${size}|${tracking}|${lineHeight}|${align}`;
    let entry = this.textCache.get(key);
    if (!entry) {
      const layout = textLayout(content, { size, tracking, lineHeight, align, yUp: false });
      let totalStrokes = 0;
      const chars = layout.chars.map((ch) => {
        const tris = triangulateLoops(ch.loops);
        const strokes = ch.strokes.map((s) => {
          totalStrokes++;
          return { centerline: s.centerline, width: s.width, tris: triangulateLoops([s.loop]), loop: s.loop };
        });
        const loopTris = strokes.flatMap((s) => s.tris);
        return { ch, tris, loopTris, strokes, center: ch.center };
      });
      entry = { layout, chars, totalStrokes };
      this.textCache.set(key, entry);
      if (this.textCache.size > 60) this.textCache.delete(this.textCache.keys().next().value);
    }
    const { layout, chars, totalStrokes } = entry;
    const fill = hexToRgb(tx.fill || '#ffb266');
    const strokeCol = hexToRgb(tx.stroke || '#ffffff');
    const fillOn = tx.fillEnabled !== false;
    const strokeOn = tx.strokeEnabled === true;
    const strokeW = Number(evalAny(tx.strokeWidth, t, ctx, owner, 2)) || 2;
    const writePct = clamp(Number(evalAny(tx.writeProgress, t, ctx, owner, 100)) / 100, 0, 1);
    const totalChars = Math.max(1, layout.chars.length);
    const totalWords = Math.max(1, layout.chars.reduce((m, c) => Math.max(m, c.word + 1), 1));
    const totalLines = Math.max(1, layout.lineCount);
    const anims = (tx.animators || []).map((an) => ({
      selector: an.selector || 'char',
      start: Number(evalAny(an.start, t, ctx, owner, 0)),
      end: Number(evalAny(an.end, t, ctx, owner, 100)),
      offset: Number(evalAny(an.offset, t, ctx, owner, 0)),
      softness: Number(evalAny(an.softness, t, ctx, owner, 0)),
      opacity: Number(evalAny(an.opacity, t, ctx, owner, 100)),
      position: evalAny(an.position, t, ctx, owner, [0, 0]) || [0, 0],
      rotation: Number(evalAny(an.rotation, t, ctx, owner, 0)),
      scale: Number(evalAny(an.scale, t, ctx, owner, 100)),
    }));
    const out = [];
    const pushTri = (flat, col, alpha) => {
      for (let i = 0; i < flat.length; i += 2) {
        out.push(flat[i], flat[i + 1], col[0], col[1], col[2], alpha);
      }
    };
    let strokeIdx = 0;
    for (let ci = 0; ci < chars.length; ci++) {
      const ce = chars[ci], ch = ce.ch;
      let anPos = [0, 0], anRot = 0, anScale = 1, anAlpha = 1;
      for (const an of anims) {
        let u;
        if (an.selector === 'word') u = (ch.word + 0.5) / totalWords;
        else if (an.selector === 'line') u = (ch.line + 0.5) / totalLines;
        else u = (ci + 0.5) / totalChars;
        const a = an.start / 100, b = an.end / 100, s = Math.max(1e-5, an.softness / 100), uu = u + an.offset / 100;
        let w = smoothstep(a - s, a + s, uu) * (1 - smoothstep(b - s, b + s, uu));
        if (w <= 0) continue;
        anPos[0] += an.position[0] * w; anPos[1] += an.position[1] * w;
        anRot += an.rotation * w;
        anScale *= 1 + (an.scale / 100 - 1) * w;
        anAlpha *= 1 - (1 - clamp(an.opacity / 100, 0, 1)) * w;
      }
      if (anAlpha <= 0.001) { strokeIdx += ce.strokes.length; continue; }
      const ang = deg2rad(anRot), cs = Math.cos(ang), sn = Math.sin(ang);
      const cx = ce.center[0], cy = ce.center[1];
      const xf = (p) => {
        let dx = (p[0] - cx) * anScale, dy = (p[1] - cy) * anScale;
        return [cx + dx * cs - dy * sn + anPos[0], cy + dx * sn + dy * cs + anPos[1]];
      };
      const xfTris = (arr) => {
        const res = new Array(arr.length);
        for (let i = 0; i < arr.length; i += 2) {
          const p = xf([arr[i], arr[i + 1]]);
          res[i] = p[0]; res[i + 1] = p[1];
        }
        return res;
      };
      if (writePct >= 0.999) {
        if (fillOn && ce.tris.length) pushTri(xfTris(ce.tris), fill, anAlpha);
        if (strokeOn) {
          for (const lp of ch.loops) {
            const st = strokeTriangles([lp], strokeW, true);
            const arr = [];
            for (let i = 0; i < st.length; i += 2) {
              const p = xf([st[i], st[i + 1]]);
              arr.push(p[0], p[1]);
            }
            pushTri(arr, strokeCol, anAlpha);
          }
        }
      } else {
        for (let si = 0; si < ce.strokes.length; si++) {
          const st = ce.strokes[si];
          const lw = clamp(writePct * totalStrokes - strokeIdx, 0, 1);
          strokeIdx++;
          if (lw <= 0.0005) continue;
          if (lw >= 0.999) {
            if (fillOn) pushTri(xfTris(st.tris), fill, anAlpha);
            if (strokeOn) {
              const sg = strokeTriangles([st.loop], strokeW, true);
              const arr = [];
              for (let i = 0; i < sg.length; i += 2) { const p = xf([sg[i], sg[i + 1]]); arr.push(p[0], p[1]); }
              pushTri(arr, strokeCol, anAlpha);
            }
          } else {
            const tr = trimPolyline(st.centerline, 0, lw, false);
            if (tr.length < 2) continue;
            const trT = tr.map(xf);
            const sg = strokeTriangles([trT], Math.max(0.5, st.width * anScale * 1.06), false);
            const arr = [];
            for (let i = 0; i < sg.length; i += 2) arr.push(sg[i], sg[i + 1]);
            pushTri(arr, fill, anAlpha);
          }
        }
      }
    }
    return out;
  }

  _renderLayerContent(layer, comp, tl, baseTime, sampleTime, ctx, ctxBase, ctxEval, depth, project, opts, dstName) {
    this._clearTarget(dstName, [0, 0, 0, 0]);
    if (layer.type === 'shape') {
      const geom = evalShapeGeometry(layer, comp, tl, ctx);
      const verts = [];
      const shape = layer.shape || {};
      const push = (arr, col) => {
        for (let i = 0; i < arr.length; i += 2) verts.push(arr[i], arr[i + 1], col[0], col[1], col[2], 1);
      };
      if (shape.fillEnabled !== false) {
        const tris = triangulateLoops(geom.loops);
        if (tris.length) push(tris, hexToRgb(shape.fill || '#ff8a3d'));
      }
      if (shape.strokeEnabled === true) {
        const w = Math.max(0.05, Number(evalAny(shape.strokeWidth, tl, ctx, { layer, comp }, 2)) || 2);
        const st = strokeTriangles(geom.loops, w, geom.closed);
        if (st.length) push(st, hexToRgb(shape.stroke || '#ffffff'));
      }
      if (verts.length) {
        const M = worldMatrix2D(layer, tl, ctx);
        this._draw2D(dstName, M, verts);
      }
      return dstName;
    }
    if (layer.type === 'text') {
      const verts = this._buildTextVertices(layer, comp, tl, ctx);
      if (verts.length) {
        const M = worldMatrix2D(layer, tl, ctx);
        this._draw2D(dstName, M, verts);
      }
      return dstName;
    }
    if (layer.type === 'precomp') {
      if (depth + 1 > MAX_DEPTH) return null;
      const pc = layer.precomp || {};
      const src = project.comps.find((c) => c.id === pc.compId);
      if (!src) return null;
      let localT;
      if (pc.timeRemapEnabled) {
        localT = Number(evaluateProp(pc.timeRemap, tl, ctx, { layer, comp }));
      } else {
        localT = tl - (pc.startTime || 0);
      }
      if (!Number.isFinite(localT)) localT = 0;
      if (pc.loop && src.duration > 0) localT = ((localT % src.duration) + src.duration) % src.duration;
      localT = clamp(localT, 0, src.duration);
      const innerTex = this._renderComp(src, localT, localT, depth + 1, project, opts);
      if (!innerTex) return null;
      const M = worldMatrix2D(layer, tl, ctx);
      this._drawQuad(dstName, innerTex, M);
      return dstName;
    }
    return null;
  }

  // ---------- masks & effects ----------
  _maskLoops(mask, t, ctx, comp, layer) {
    const owner = { layer, comp };
    const pos = evalAny(mask.position, t, ctx, owner, [0, 0]) || [0, 0];
    const size = evalAny(mask.size, t, ctx, owner, [200, 200]) || [200, 200];
    const exp = Number(evalAny(mask.expansion, t, ctx, owner, 0)) || 0;
    let loops = [];
    if (mask.type === 'rect') {
      loops = [roundedRectLoop(Math.max(1, size[0] + 2 * exp), Math.max(1, size[1] + 2 * exp), mask.radius || 0, pos[0], pos[1], 4)];
    } else if (mask.type === 'ellipse') {
      loops = [ellipseLoop(Math.max(0.5, size[0] / 2 + exp), Math.max(0.5, size[1] / 2 + exp), pos[0], pos[1], 64)];
    } else {
      let raw = mask.path;
      if (isProp(raw)) raw = evaluateProp(raw, t, ctx, owner);
      let loop = [];
      if (Array.isArray(raw)) {
        const pts = raw.map((p) => (Array.isArray(p) ? { x: p[0] + pos[0], y: p[1] + pos[1], in: [0, 0], out: [0, 0] } : { ...p, x: p.x + pos[0], y: p.y + pos[1] }));
        loop = pathToLoop({ closed: true, points: pts });
      } else if (raw && raw.points) {
        const pts = raw.points.map((p) => (Array.isArray(p) ? { x: p[0] + pos[0], y: p[1] + pos[1], in: [0, 0], out: [0, 0] } : { ...p, x: p.x + pos[0], y: p.y + pos[1] }));
        loop = pathToLoop({ closed: raw.closed !== false, points: pts });
      }
      if (loop.length >= 3) loops = [loop];
    }
    return { loops, feather: Math.max(0, Number(evalAny(mask.feather, t, ctx, owner, 0)) || 0), inverted: !!mask.inverted, mode: mask.mode || 'add' };
  }

  _blurTexture(srcName, dstName, radius) {
    if (radius < 0.2) { this._copy(srcName, dstName); return; }
    const W = this.W, H = this.H;
    this._fsPass('fxBlur', 'tmpA', (p) => {
      this._bindTex(0, srcName, p.u('uTex'));
      const pp = this.programs.fxBlur;
      this.gl.uniform2f(pp.u('uTexel'), 1 / W, 0);
      this.gl.uniform1f(pp.u('uRadius'), radius);
    });
    this._fsPass('fxBlur', dstName, (p) => {
      this._bindTex(0, 'tmpA', p.u('uTex'));
      const pp = this.programs.fxBlur;
      this.gl.uniform2f(pp.u('uTexel'), 0, 1 / H);
      this.gl.uniform1f(pp.u('uRadius'), radius);
    });
  }

  _blurInPlace(texName, radius) {
    if (radius < 0.2) return;
    const W = this.W, H = this.H;
    this._fsPass('fxBlur', 'tmpA', (p) => {
      this._bindTex(0, texName, p.u('uTex'));
      this._mdx(p, 1 / W, 0, radius);
    });
    this._fsPass('fxBlur', texName, (p) => {
      this._bindTex(0, 'tmpA', p.u('uTex'));
      this._mdx(p, 0, 1 / H, radius);
    });
  }
  _mdx(p, dx, dy, radius) {
    const pp = this.programs.fxBlur;
    this.gl.uniform2f(pp.u('uTexel'), dx, dy);
    this.gl.uniform1f(pp.u('uRadius'), radius);
  }

  _drawMaskShapes(targetName, loops) {
    const gl = this.gl;
    const t = this.targets[targetName];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, t.w, t.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const p = this.programs.t2d;
    gl.useProgram(p.prog);
    gl.bindVertexArray(this.t2dVao);
    const verts = [];
    for (const lp of loops) {
      const tris = triangulateLoops([lp]);
      for (let i = 0; i < tris.length; i += 2) verts.push(tris[i], tris[i + 1], 1, 1, 1, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.t2dBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    gl.uniformMatrix3fv(p.u('uM'), false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
    gl.uniform2f(p.u('uSize'), this.W, this.H);
    gl.uniform1f(p.u('uOpacity'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / 6);
    gl.bindVertexArray(null);
  }

  _buildMasks(masks, t, ctx, comp, layer) {
    const gl = this.gl;
    let acc = null;
    for (let i = 0; i < masks.length; i++) {
      const m = masks[i];
      if (m.enabled === false) continue;
      const info = this._maskLoops(m, t, ctx, comp, layer);
      this._clearTarget('maskA', [0, 0, 0, 1]);
      if (info.loops.length) this._drawMaskShapes('maskA', info.loops);
      if (info.feather > 0.3) this._blurInPlace('maskA', info.feather * 0.55);
      const mode = info.mode === 'subtract' ? 1 : info.mode === 'intersect' ? 2 : 0;
      if (!acc) {
        const dst = 'maskB';
        this._fsPass('maskCombine', dst, (p) => {
          this._bindTex(0, 'maskA', p.u('uA'));
          this._bindTex(1, 'maskA', p.u('uB'));
          gl.uniform1i(p.u('uMode'), mode);
          gl.uniform1i(p.u('uFirst'), 1);
          gl.uniform1i(p.u('uInvertB'), info.inverted ? 1 : 0);
        });
        acc = dst;
      } else {
        const dst = acc === 'maskB' ? 'tmpB' : 'maskB';
        this._fsPass('maskCombine', dst, (p) => {
          this._bindTex(0, acc, p.u('uA'));
          this._bindTex(1, 'maskA', p.u('uB'));
          gl.uniform1i(p.u('uMode'), mode);
          gl.uniform1i(p.u('uFirst'), 0);
          gl.uniform1i(p.u('uInvertB'), info.inverted ? 1 : 0);
        });
        acc = dst;
      }
    }
    return acc;
  }

  _applyEffect(fx, srcName, dstName, t, ctx, comp, layer) {
    const gl = this.gl;
    const owner = { comp, layer };
    const val = (v, def) => { const x = evalAny(v, t, ctx, owner, def); return Number(x); };
    const type = fx.type;
    if (type === 'gaussianBlur') {
      const radius = Math.max(0, val(fx.radius, 0));
      this._blurTexture(srcName, dstName, radius);
    } else if (type === 'hsl') {
      this._fsPass('fxHsl', dstName, (p) => {
        this._bindTex(0, srcName, p.u('uTex'));
        gl.uniform1f(p.u('uHue'), val(fx.hue, 0));
        gl.uniform1f(p.u('uSat'), val(fx.saturation, 0));
        gl.uniform1f(p.u('uLight'), val(fx.lightness, 0));
      });
    } else if (type === 'glow') {
      const threshold = clamp(val(fx.threshold, 0.5), 0.02, 1);
      const radius = Math.max(0.5, val(fx.radius, 16));
      const intensity = Math.max(0, val(fx.intensity, 0.7));
      this._fsPass('fxBright', 'tmpA', (p) => {
        this._bindTex(0, srcName, p.u('uTex'));
        gl.uniform1f(p.u('uThreshold'), threshold);
        gl.uniform2f(p.u('uTexel'), 1 / this.W, 1 / this.H);
      });
      if (radius > 0.3) {
        // H tmpA -> tmpB, V tmpB -> tmpA
        this._fsPass('fxBlur', 'tmpB', (p) => { this._bindTex(0, 'tmpA', p.u('uTex')); this._mdx(p, 1 / this.W, 0, radius); });
        this._fsPass('fxBlur', 'tmpA', (p) => { this._bindTex(0, 'tmpB', p.u('uTex')); this._mdx(p, 0, 1 / this.H, radius); });
      }
      this._fsPass('fxGlowAdd', dstName, (p) => {
        this._bindTex(0, srcName, p.u('uBase'));
        this._bindTex(1, 'tmpA', p.u('uGlow'));
        gl.uniform1f(p.u('uIntensity'), intensity);
      });
    } else if (type === 'dropShadow') {
      const opacity = clamp(val(fx.opacity, 55) / 100, 0, 1);
      const dist = val(fx.distance, 12);
      const dir = deg2rad(val(fx.direction, 135));
      const soft = Math.max(0, val(fx.softness, 10));
      const ox = (Math.cos(dir) * dist) / this.W;
      const oy = (-Math.sin(dir) * dist) / this.H;
      this._fsPass('fxShadowExtract', 'tmpA', (p) => {
        this._bindTex(0, srcName, p.u('uTex'));
        gl.uniform2f(p.u('uOffset'), ox, oy);
        gl.uniform1f(p.u('uOpacity'), opacity);
      });
      if (soft > 0.25) {
        this._fsPass('fxBlur', 'tmpB', (p) => { this._bindTex(0, 'tmpA', p.u('uTex')); this._mdx(p, 1 / this.W, 0, soft); });
        this._fsPass('fxBlur', 'tmpA', (p) => { this._bindTex(0, 'tmpB', p.u('uTex')); this._mdx(p, 0, 1 / this.H, soft); });
      }
      this._fsPass('fxShadowComp', dstName, (p) => {
        this._bindTex(0, srcName, p.u('uBase'));
        this._bindTex(1, 'tmpA', p.u('uShadow'));
        gl.uniform1f(p.u('uStrength'), 1);
      });
    } else {
      this._copy(srcName, dstName);
    }
    return dstName;
  }

  _compositeNormal(curComp, srcLayer, dstComp, mode, opacity) {
    this._fsPass('composite', dstComp, (p) => {
      this._bindTex(0, srcLayer, p.u('uSrc'));
      this._bindTex(1, curComp, p.u('uDst'));
      this.gl.uniform1f(p.u('uOpacity'), clamp(opacity, 0, 1));
      this.gl.uniform1i(p.u('uMode'), mode);
    });
  }
  _compositeAdjust(curComp, adjTex, dstComp, opacity, maskTex) {
    this._fsPass('adjust', dstComp, (p) => {
      this._bindTex(0, adjTex, p.u('uSrc'));
      this._bindTex(1, curComp, p.u('uDst'));
      this._bindTex(2, maskTex || 'maskA', p.u('uMask'));
      this.gl.uniform1f(p.u('uOpacity'), clamp(opacity, 0, 1));
      this.gl.uniform1i(p.u('uUseMask'), maskTex ? 1 : 0);
    });
  }
  _applyMatte(texName, matteTex, dstName, type, invert) {
    this._fsPass('matte', dstName, (p) => {
      this._bindTex(0, texName, p.u('uTex'));
      this._bindTex(1, matteTex, p.u('uMatte'));
      this.gl.uniform1i(p.u('uType'), type);
      this.gl.uniform1i(p.u('uInvert'), invert);
    });
  }

  // ---------- 2D comp ----------
  _renderComp(comp, baseTime, sampleTime, depth, project, opts) {
    const idx = Math.min(depth, MAX_DEPTH);
    const A = `compA_${idx}`, B = `compB_${idx}`;
    let cur = A, other = B;
    const bg = comp.transparent ? [0, 0, 0, 0] : [...hexToRgb(comp.background || '#07080b'), 1];
    this._clearTarget(cur, bg);
    const ctxBase = createEvalContext(comp, baseTime);
    const ctxEval = sampleTime === baseTime ? ctxBase : createEvalContext(comp, sampleTime);
    let threeDDone = false;
    const layers = comp.layers || [];
    for (const layer of layers) {
      if (!layer || !layer.enabled) continue;
      const is3D = layer.type === 'geometry' || layer.type === 'particles' || layer.type === 'camera' || layer.type === 'light' || layer.type === 'null';
      if (is3D) {
        if (!threeDDone) {
          threeDDone = true;
          const tex3d = this._render3D(comp, baseTime, sampleTime, ctxBase, ctxEval, project, opts, depth);
          if (tex3d) {
            this._compositeNormal(cur, tex3d, other, 0, 1);
            [cur, other] = [other, cur];
          }
        }
        continue;
      }
      const isMB = !!layer.motionBlur && !!comp.motionBlur?.enabled;
      const tl = isMB ? sampleTime : baseTime;
      const ctx = isMB ? ctxEval : ctxBase;
      if (tl < layer.inPoint - 1e-5 || tl > layer.outPoint + 1e-5) continue;
      if (layer.type === 'audio') continue;
      if (layer.type === 'adjustment') {
        this._copy(cur, 'layerA');
        let adjTex = 'layerA';
        for (const fx of layer.effects || []) {
          if (fx.enabled === false) continue;
          adjTex = this._applyEffect(fx, adjTex, this._otherLayer(adjTex), tl, ctx, comp, layer);
        }
        const opacity = clamp01(Number(evaluateProp(layer.transform.opacity, tl, ctx, { layer, comp })) / 100);
        let maskTex = null;
        if (layer.masks && layer.masks.length) maskTex = this._buildMasks(layer.masks, tl, ctx, comp, layer);
        this._compositeAdjust(cur, adjTex, other, opacity, maskTex);
        [cur, other] = [other, cur];
        continue;
      }
      let tex = this._renderLayerContent(layer, comp, tl, baseTime, sampleTime, ctx, ctxBase, ctxEval, depth, project, opts, 'layerA');
      if (!tex) continue;
      if (layer.trackMatte && layer.trackMatte.layerId) {
        const ml = findLayer(comp, layer.trackMatte.layerId);
        if (ml && ml.enabled) {
          const mlMB = !!ml.motionBlur && !!comp.motionBlur?.enabled;
          const mtl = mlMB ? sampleTime : baseTime;
          const mctx = mlMB ? ctxEval : ctxBase;
          if (mtl >= ml.inPoint - 1e-5 && mtl <= ml.outPoint + 1e-5) {
            const mtex = this._renderLayerContent(ml, comp, mtl, baseTime, sampleTime, mctx, ctxBase, ctxEval, depth, project, opts, 'tmpA');
            if (mtex) {
              const dst = this._otherLayer(tex);
              this._applyMatte(tex, mtex, dst, layer.trackMatte.type === 'luma' ? 1 : 0, layer.trackMatte.invert ? 1 : 0);
              tex = dst;
            }
          }
        }
      }
      if (layer.masks && layer.masks.length) {
        const maskTex = this._buildMasks(layer.masks, tl, ctx, comp, layer);
        if (maskTex) {
          const dst = this._otherLayer(tex);
          this._fsPass('copyMask', dst, (p) => {
            this._bindTex(0, tex, p.u('uTex'));
            this._bindTex(1, maskTex, p.u('uMask'));
          });
          tex = dst;
        }
      }
      for (const fx of layer.effects || []) {
        if (fx.enabled === false) continue;
        tex = this._applyEffect(fx, tex, this._otherLayer(tex), tl, ctx, comp, layer);
      }
      const opacity = clamp01(Number(evaluateProp(layer.transform.opacity, tl, ctx, { layer, comp })) / 100);
      const mode = BLEND_MODES[layer.blendMode] ?? 0;
      this._compositeNormal(cur, tex, other, mode, opacity);
      [cur, other] = [other, cur];
    }
    return cur;
  }

  // ---------- 3D ----------
  _cameraAt(comp, baseTime, sampleTime, ctxBase, ctxEval) {
    let camLayer = null;
    for (const l of comp.layers || []) {
      if (l.type !== 'camera' || !l.enabled) continue;
      const tl = (l.motionBlur && comp.motionBlur?.enabled) ? sampleTime : baseTime;
      if (tl >= l.inPoint - 1e-5 && tl <= l.outPoint + 1e-5) camLayer = l;
    }
    if (!camLayer) {
      return {
        layer: null, pos: [0.3, 0.6, 11.5], target: [0, 0.4, 0], fov: 34, near: 0.12, far: 90,
        focusDistance: 11.5, aperture: 0.014, dofEnabled: true,
        view: m4.lookAt([0.3, 0.6, 11.5], [0, 0.4, 0]), proj: null,
      };
    }
    const tl = (camLayer.motionBlur && comp.motionBlur?.enabled) ? sampleTime : baseTime;
    const ctx = tl === ctxBase.time ? ctxBase : ctxEval;
    const owner = { layer: camLayer, comp };
    const cam = camLayer.camera || {};
    const pos = layerWorldAnchor(camLayer, tl, ctx);
    let target = evalAny(cam.target, tl, ctx, owner, [0, 0.4, 0]);
    const parent = layerParent(camLayer, comp);
    if (parent) {
      const lp = evalAny(camLayer.transform.position, tl, ctx, owner, [0, 0, 0]);
      const off = [target[0] - lp[0], target[1] - lp[1], target[2] - (lp[2] ?? 0)];
      const pw = worldMatrix3D(parent, tl, ctx);
      const nm = m4.normalMat3(pw);
      const dt = [
        nm[0] * off[0] + nm[3] * off[1] + nm[6] * off[2],
        nm[1] * off[0] + nm[4] * off[1] + nm[7] * off[2],
        nm[2] * off[0] + nm[5] * off[1] + nm[8] * off[2],
      ];
      target = [pos[0] + dt[0], pos[1] + dt[1], pos[2] + dt[2]];
    }
    const fov = clamp(Number(evalAny(cam.fov, tl, ctx, owner, 34)), 4, 140);
    const near = Number(cam.near || 0.12), far = Number(cam.far || 90);
    const focusDistance = Math.max(0.05, Number(evalAny(cam.focusDistance, tl, ctx, owner, 10)));
    const aperture = Math.max(0, Number(evalAny(cam.aperture, tl, ctx, owner, 0.014)));
    const dofEnabled = cam.dofEnabled !== false;
    const view = m4.lookAt(pos, target, [0, 1, 0]);
    return { layer: camLayer, pos, target, fov, near, far, focusDistance, aperture, dofEnabled, view };
  }

  _evalMaterial(layer, tl, ctx, comp) {
    const owner = { layer, comp };
    const m = layer.material || {};
    return {
      baseColor: hexToRgb(m.baseColor || '#c9b28d'),
      metallic: clamp(Number(evalAny(m.metallic, tl, ctx, owner, 0.9)), 0, 1),
      roughness: clamp(Number(evalAny(m.roughness, tl, ctx, owner, 0.3)), 0.05, 1),
      emissiveColor: hexToRgb(m.emissiveColor || '#ff6a25'),
      emissive: Math.max(0, Number(evalAny(m.emissiveIntensity, tl, ctx, owner, 0))),
      opacity: clamp(Number(evalAny(m.opacity, tl, ctx, owner, 100)) / 100, 0, 1),
      grid: !!m.grid,
      gridColor: hexToRgb(m.gridColor || '#ff8a45'),
      gridGlow: Math.max(0, Number(evalAny(m.gridGlow, tl, ctx, owner, 0.3))),
      castShadow: m.castShadow !== false,
      receiveShadow: m.receiveShadow !== false,
    };
  }

  _uploadMesh(mesh) {
    const gl = this.gl;
    const n = mesh.vertexCount || mesh.positions.length / 3;
    const data = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      data[i * 6] = mesh.positions[i * 3]; data[i * 6 + 1] = mesh.positions[i * 3 + 1]; data[i * 6 + 2] = mesh.positions[i * 3 + 2];
      data[i * 6 + 3] = mesh.normals[i * 3]; data[i * 6 + 4] = mesh.normals[i * 3 + 1]; data[i * 6 + 5] = mesh.normals[i * 3 + 2];
    }
    gl.bindVertexArray(this.meshVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    return n;
  }

  _render3D(comp, baseTime, sampleTime, ctxBase, ctxEval, project, opts, depth) {
    const gl = this.gl;
    const W = this.W, H = this.H;
    const solids = [], particleLayers = [];
    const activeAt = (layer, tl) => tl >= layer.inPoint - 1e-5 && tl <= layer.outPoint + 1e-5;
    for (const layer of comp.layers || []) {
      if (!layer.enabled) continue;
      const mb = !!layer.motionBlur && !!comp.motionBlur?.enabled;
      const tl = mb ? sampleTime : baseTime;
      const ctx = mb ? ctxEval : ctxBase;
      if (layer.type === 'geometry') {
        if (!activeAt(layer, tl)) continue;
        if (!layer.nodeId) continue;
        let res = null;
        try { res = evaluateNode(comp, layer.nodeId, null, ctx, tl); } catch (e) { res = null; }
        if (!res || res.kind !== 'mesh' || !res.mesh.vertexCount) continue;
        const mat = this._evalMaterial(layer, tl, ctx, comp);
        if (mat.opacity <= 0.005) continue;
        const model = worldMatrix3D(layer, tl, ctx);
        solids.push({ layer, res, model, mat, mesh: res.mesh, tl, ctx, mb });
      } else if (layer.type === 'particles') {
        if (!activeAt(layer, tl)) continue;
        particleLayers.push({ layer, tl, ctx, mb });
      }
    }
    if (!solids.length && !particleLayers.length) {
      // still check if particles have samples? none => no 3D
      return null;
    }
    // camera
    const cam = this._cameraAt(comp, baseTime, sampleTime, ctxBase, ctxEval);
    const aspect = W / H;
    cam.proj = m4.perspective(deg2rad(cam.fov), aspect, cam.near, cam.far);
    cam.viewProj = m4.multiply(cam.proj, cam.view);
    // lights
    const lights = [];
    for (const layer of comp.layers || []) {
      if (layer.type !== 'light' || !layer.enabled) continue;
      const mb = !!layer.motionBlur && !!comp.motionBlur?.enabled;
      const tl = mb ? sampleTime : baseTime;
      if (!activeAt(layer, tl)) continue;
      const ctx = mb ? ctxEval : ctxBase;
      const owner = { layer, comp };
      const L = layer.light || {};
      const color = hexToRgb(L.color || '#ffd2a4');
      const intensity = Math.max(0, Number(evalAny(L.intensity, tl, ctx, owner, 2)));
      if (intensity <= 0.0001) continue;
      const kind = L.kind === 'directional' ? 'directional' : 'point';
      if (kind === 'directional') {
        let dir = evalAny(L.direction, tl, ctx, owner, [0.4, -0.8, -0.5]);
        dir = v3.norm([dir[0] ?? 0.4, dir[1] ?? -0.8, dir[2] ?? -0.5]);
        const parent = layerParent(layer, comp);
        if (parent) {
          const pw = worldMatrix3D(parent, tl, ctx);
          const nm = m4.normalMat3(pw);
          dir = v3.norm([nm[0] * dir[0] + nm[3] * dir[1] + nm[6] * dir[2], nm[1] * dir[0] + nm[4] * dir[1] + nm[7] * dir[2], nm[2] * dir[0] + nm[5] * dir[1] + nm[8] * dir[2]]);
        }
        lights.push({ kind, dir, pos: v3.mul(dir, -1), color, intensity, castsShadow: !!L.castsShadow, shadowStrength: L.shadowStrength ?? 0.7, radius: L.radius || 10 });
      } else {
        const pos = layerWorldAnchor(layer, tl, ctx);
        lights.push({ kind, pos, dir: [0, -1, 0], color, intensity, castsShadow: false, shadowStrength: 0, radius: L.radius || 10 });
      }
      if (lights.length >= 4) break;
    }
    const shadowLight = lights.findIndex((l) => l.kind === 'directional' && l.castsShadow);
    let lightVP = m4.identity();
    if (shadowLight >= 0) {
      const dir = lights[shadowLight].dir;
      const center = [0, 0.55, 0.15];
      const eye = [center[0] - dir[0] * 14, center[1] - dir[1] * 14, center[2] - dir[2] * 14];
      const up = Math.abs(dir[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0];
      const lv = m4.lookAt(eye, center, up);
      const projL = m4.ortho(-5.6, 5.6, -5.6, 5.6, 0.5, 32);
      lightVP = m4.multiply(projL, lv);
      // shadow pass
      const st = this.targets.shadow;
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo);
      gl.viewport(0, 0, st.w, st.h);
      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      const dp = this.programs.depth;
      gl.useProgram(dp.prog);
      gl.uniformMatrix4fv(dp.u('uLightVP'), false, new Float32Array(lightVP));
      for (const s of solids) {
        if (!s.mat.castShadow || s.mat.opacity < 0.05) continue;
        const n = this._uploadMesh(s.mesh);
        gl.useProgram(dp.prog);
        gl.uniformMatrix4fv(dp.u('uModel'), false, new Float32Array(s.model));
        gl.bindVertexArray(this.meshVao);
        gl.drawArrays(gl.TRIANGLES, 0, n);
      }
      gl.bindVertexArray(null);
    }
    // main scene
    const sc = this.targets.scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, sc.fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);

    const pbr = this.programs.pbr;
    const lightPos = new Float32Array(12), lightCol = new Float32Array(12), lightInt = new Float32Array(4);
    const lightType = new Int32Array(4);
    for (let i = 0; i < 4; i++) {
      if (i < lights.length) {
        const L = lights[i];
        lightType[i] = L.kind === 'directional' ? 0 : 1;
        lightPos[i * 3] = L.pos[0]; lightPos[i * 3 + 1] = L.pos[1]; lightPos[i * 3 + 2] = L.pos[2];
        lightCol[i * 3] = L.color[0]; lightCol[i * 3 + 1] = L.color[1]; lightCol[i * 3 + 2] = L.color[2];
        lightInt[i] = L.intensity;
      }
    }
    const drawSolid = (s) => {
      const n = this._uploadMesh(s.mesh);
      gl.useProgram(pbr.prog);
      gl.bindVertexArray(this.meshVao);
      gl.uniformMatrix4fv(pbr.u('uModel'), false, new Float32Array(s.model));
      gl.uniformMatrix4fv(pbr.u('uView'), false, new Float32Array(cam.view));
      gl.uniformMatrix4fv(pbr.u('uProj'), false, new Float32Array(cam.proj));
      gl.uniformMatrix3fv(pbr.u('uNormalMat'), false, new Float32Array(m4.normalMat3(s.model)));
      gl.uniform3fv(pbr.u('uCamPos'), cam.pos);
      const m = s.mat;
      gl.uniform3fv(pbr.u('uBaseColor'), m.baseColor);
      gl.uniform1f(pbr.u('uMetallic'), m.metallic);
      gl.uniform1f(pbr.u('uRoughness'), m.roughness);
      gl.uniform3fv(pbr.u('uEmissiveColor'), m.emissiveColor);
      gl.uniform1f(pbr.u('uEmissive'), m.emissive);
      gl.uniform1f(pbr.u('uOpacity'), m.opacity);
      gl.uniform1f(pbr.u('uGrid'), m.grid ? 1 : 0);
      gl.uniform3fv(pbr.u('uGridColor'), m.gridColor);
      gl.uniform1f(pbr.u('uGridGlow'), m.gridGlow);
      gl.uniform1f(pbr.u('uTime'), sampleTime);
      gl.uniform3fv(pbr.u('uFogColor'), [0.035, 0.028, 0.034]);
      gl.uniform1f(pbr.u('uFogDensity'), 0.012);
      gl.uniform1i(pbr.u('uNumLights'), lights.length);
      gl.uniform1iv(pbr.u('uLightType'), lightType);
      gl.uniform3fv(pbr.u('uLightPos'), lightPos);
      gl.uniform3fv(pbr.u('uLightColor'), lightCol);
      gl.uniform1fv(pbr.u('uLightIntensity'), lightInt);
      gl.uniformMatrix4fv(pbr.u('uLightVP'), false, new Float32Array(lightVP));
      gl.uniform1i(pbr.u('uShadowLight'), shadowLight);
      gl.uniform1f(pbr.u('uShadowStrength'), shadowLight >= 0 && m.receiveShadow ? (lights[shadowLight].shadowStrength ?? 0.7) : 0);
      this._bindTex(7, 'shadow', pbr.u('uShadowMap'));
      gl.drawArrays(gl.TRIANGLES, 0, n);
    };
    const opaque = solids.filter((s) => s.mat.opacity >= 0.999);
    const transparent = solids.filter((s) => s.mat.opacity < 0.999);
    for (const s of opaque) drawSolid(s);
    if (transparent.length) {
      transparent.sort((a, b) => {
        const pa = m4.transformPoint(a.model, [0, 0, 0]), pb = m4.transformPoint(b.model, [0, 0, 0]);
        return v3.dist(pa, cam.pos) - v3.dist(pb, cam.pos);
      });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      for (const s of transparent) drawSolid(s);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }

    // particles
    if (particleLayers.length && opts.getSim) {
      const camRight = [cam.view[0], cam.view[4], cam.view[8]];
      const camUp = [cam.view[1], cam.view[5], cam.view[9]];
      const headVerts = [];
      const quadCorners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      const baseTw = 1;
      for (const pl of particleLayers) {
        let sim = null;
        try { sim = opts.getSim(comp, pl.layer); } catch (e) { sim = null; }
        if (!sim) continue;
        const sampled = sampleSimulation(sim, pl.tl);
        const trailOn = sim.trail?.enabled !== false;
        const trailW = sim.trail?.width ?? 0.03;
        const trailFade = sim.trail?.fade ?? 0.85;
        const trailC = hexToRgb(sim.trail?.color || '#ffb066');
        for (const item of sampled.particles) {
          const c = item.color, a = item.alpha, sz = item.size;
          // 拖尾：用沿实际轨迹历史分布的小型辉光粒子绘制（随寿命收窄、变暗、冷却）
          if (trailOn && item.trail && item.trail.length > 1 && trailW > 0) {
            for (let i = 0; i < item.trail.length - 1; i += 1) {
              const tp = item.trail[i].p, f = item.trail[i].f;
              if (i === item.trail.length - 2 && f > 0.985) continue;
              const ts = Math.max(0.0045, trailW * (0.7 + 0.85 * f) * 1.22);
              const ta = clamp(a * Math.pow(f, 1.4) * trailFade * 0.22, 0, 1);
              const mix = 0.42;
              const cc = [
                lerp(c[0] * (0.64 + 0.36 * f), trailC[0], mix),
                lerp(c[1] * (0.64 + 0.36 * f), trailC[1], mix),
                lerp(c[2] * (0.64 + 0.36 * f), trailC[2], mix),
              ];
              for (const [cx2, cy2] of quadCorners) headVerts.push(tp[0], tp[1], tp[2], cx2, cy2, cc[0], cc[1], cc[2], ts, ta);
            }
          }
          const size = Math.max(0.004, sz * 0.62);
          for (const [cx, cy] of quadCorners) headVerts.push(item.p[0], item.p[1], item.p[2], cx, cy, c[0], c[1], c[2], size, a);
        }
      }
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE);
      if (headVerts.length) {
        gl.useProgram(this.programs.particle.prog);
        gl.bindVertexArray(this.particleVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(headVerts), gl.DYNAMIC_DRAW);
        gl.uniformMatrix4fv(this.programs.particle.u('uViewProj'), false, new Float32Array(cam.viewProj));
        gl.uniform3fv(this.programs.particle.u('uCamRight'), camRight);
        gl.uniform3fv(this.programs.particle.u('uCamUp'), camUp);
        gl.drawArrays(gl.TRIANGLES, 0, headVerts.length / 10);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);

    // store for possible inspection
    this._last3D = { cam, compId: comp.id, time: baseTime };

    // ---------- post: bloom ----------
    const bw = this.targets.bloomA.w, bh = this.targets.bloomA.h;
    this._fsPass('bright', 'bloomA', (p) => {
      this._bindTex(0, 'scene', p.u('uTex'));
      gl.uniform2f(p.u('uTexel'), 1 / W, 1 / H);
      gl.uniform1f(p.u('uThreshold'), 1.12);
    });
    const blurPass = (src, dst, dx, dy) => {
      this._fsPass('blur', dst, (p) => {
        this._bindTex(0, src, p.u('uTex'));
        gl.uniform2f(p.u('uDir'), dx, dy);
      });
    };
    for (let it = 0; it < 2; it++) {
      const k = it === 0 ? 1 : 1.8;
      blurPass('bloomA', 'bloomB', (k * 1.0) / bw, 0);
      blurPass('bloomB', 'bloomA', 0, (k * 1.0) / bh);
    }
    // ---------- post composite to layerA ----------
    this._fsPass('post', 'layerA', (p) => {
      this._bindTex(0, 'scene', p.u('uScene'));
      // scene depth texture isn't in targets registry; bind directly
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.scene.depthTex);
      gl.uniform1i(p.u('uDepth'), 1);
      this._bindTex(2, 'bloomA', p.u('uBloom'));
      gl.uniform2f(p.u('uTexel'), 1 / W, 1 / H);
      gl.uniform1f(p.u('uNear'), cam.near);
      gl.uniform1f(p.u('uFar'), cam.far);
      gl.uniform1f(p.u('uFocus'), cam.focusDistance);
      gl.uniform1f(p.u('uAperture'), cam.aperture);
      gl.uniform1f(p.u('uMaxCoc'), Math.min(30 * (H / 720), 64));
      gl.uniform1f(p.u('uBloomStrength'), 0.46);
      gl.uniform1f(p.u('uExposure'), 1.0);
      gl.uniform1f(p.u('uDof'), cam.dofEnabled ? 1 : 0);
    });
    this._last3D = { cam, compId: comp.id, time: baseTime };
    return 'layerA';
  }

  // ---------- public render ----------
  render(comp, time, opts = {}) {
    if (!comp) return;
    const project = opts.project;
    const timeC = clamp(Number(time) || 0, 0, comp.duration);
    const mb = comp.motionBlur || {};
    let samples = opts.samples ?? (mb.enabled ? clamp(Math.round(mb.samples || 4), 1, 8) : 1);
    // 超大画布（>6M 像素）降低运动取样以控制显存与耗时；常规分辨率的预览与 60fps 导出保持相同取样数
    if (this.W * this.H > 6e6) samples = Math.min(samples, 3);
    if (!project) throw new Error('render 需要 project');
    if (samples <= 1) {
      const tex = this._renderComp(comp, timeC, timeC, 0, project, opts);
      this._present(tex);
      this.lastFinal = tex;
    } else {
      const exposure = ((mb.shutterAngle ?? 180) / 360) / (comp.fps || 30);
      const phaseOff = ((mb.phase ?? 0) / 360) * exposure;
      this._clearTarget('accum', [0, 0, 0, 0]);
      const w = 1 / samples;
      for (let s = 0; s < samples; s++) {
        const ts = clamp(timeC + phaseOff + (((s + 0.5) / samples) - 0.5) * exposure, 0, comp.duration);
        const tex = this._renderComp(comp, timeC, ts, 0, project, opts);
        this._accumInto(tex, w);
      }
      this._present('accum');
      this.lastFinal = 'accum';
    }
    this.lastRender = { compId: comp.id, time: timeC, W: this.W, H: this.H, samples };
  }

  // ---------- overlay / picking info ----------
  buildOverlayInfo(comp, time, project) {
    if (!comp) return null;
    const ctx = createEvalContext(comp, time);
    const aspect = comp.width / comp.height;
    const cam = this._cameraAt(comp, time, time, ctx, ctx);
    cam.proj = m4.perspective(deg2rad(cam.fov), aspect, cam.near, cam.far);
    cam.viewProj = m4.multiply(cam.proj, cam.view);
    const solids = [];
    for (const layer of comp.layers || []) {
      if (layer.type !== 'geometry' || !layer.enabled) continue;
      if (time < layer.inPoint - 1e-5 || time > layer.outPoint + 1e-5) continue;
      let res = null;
      try { res = evaluateNode(comp, layer.nodeId, null, ctx, time); } catch (e) { res = null; }
      if (!res || res.kind !== 'mesh' || !res.mesh.vertexCount) continue;
      solids.push({ layerId: layer.id, mesh: res.mesh, model: worldMatrix3D(layer, time, ctx) });
    }
    const info = {
      compId: comp.id, time, width: comp.width, height: comp.height, cam, solids,
      projectPoint(p) {
        const vp = cam.viewProj;
        const x = p[0], y = p[1], z = p[2];
        const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15] || 1;
        const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w;
        const ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
        return { x: nx * comp.width / 2, y: -ny * comp.height / 2, z: w, visible: w > 0.01 };
      },
    };
    this.frameInfo = info;
    return info;
  }

  pick3D(comp, time, mx, my, project) {
    const info = this.buildOverlayInfo(comp, time, project);
    const cam = info.cam;
    const ndcX = mx / (comp.width / 2), ndcY = -my / (comp.height / 2);
    const inv = m4.invert(cam.viewProj);
    const pNear = m4.transformPoint(inv, [ndcX, ndcY, -1]);
    const pFar = m4.transformPoint(inv, [ndcX, ndcY, 1]);
    const origin = [pNear[0], pNear[1], pNear[2]];
    const dir = v3.norm([pFar[0] - pNear[0], pFar[1] - pNear[1], pFar[2] - pNear[2]]);
    let best = null;
    for (const s of info.solids) {
      const hit = rayMeshNearest(s.mesh, origin, dir, s.model);
      if (hit && (!best || hit.t < best.t)) best = { layerId: s.layerId, t: hit.t, point: hit.point };
    }
    return best;
  }
}
