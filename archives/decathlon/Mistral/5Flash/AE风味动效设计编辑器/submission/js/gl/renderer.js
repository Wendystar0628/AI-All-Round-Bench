// 合成渲染器：2D/3D 管线、图层内容、蒙版、效果、混合模式、轨道遮罩、预合成、运动模糊、景深
import { createGL, createProgram, FBO, createQuadBuffer, bindQuad, createTextureFromCanvas, updateTextureFromCanvas, createSolidTexture, createEnvTexture, createSpriteTexture } from './glutil.js';
import * as SH from './shaders.js';
import { evalProp, evalWorldM2, evalWorldM4, evalOpacity, isLayerActive } from '../core/eval.js';
import { getShapeGeometry, getSolidMesh, getNodeGeometry, getCollisionTriangles } from '../geom/service.js';
import { buildFillGeometry, buildStrokeGeometry } from '../geom/shape.js';
import { flattenPath, transformPath, pathBounds } from '../geom/path.js';
import { triangulate } from '../geom/boolean.js';
import { layoutText, rasterizeTextLayer, evalAnimators } from '../text/text.js';
import { getParticleSim } from '../sim/particles.js';
import { hexToRgba, clamp, m2mul, m4identity, m4mul, m4perspective, m4lookAt, m4ortho, m4point, m4invert, m4translate, deg2rad, vnorm, vsub, vcross, vlen, mixColor } from '../core/util.js';

// mat3 工具（列主序）
function mat3FromM2(m) { return [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]; }
function mat3mul(a, b) {
  const o = new Array(9).fill(0);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) {
    o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  }
  return o;
}
function clipMat3(w, h) { return [2 / w, 0, 0, 0, -2 / h, 0, -1, 1, 1]; }
function mat4FromM2(m) { return new Float32Array([m[0], m[1], 0, 0, m[2], m[3], 0, 0, 0, 0, 1, 0, m[4], m[5], 0, 1]); }
function normalMat3(m4) {
  const inv = m4invert(m4);
  return [inv[0], inv[4], inv[8], inv[1], inv[5], inv[9], inv[2], inv[6], inv[10]];
}

const BLEND_MODE_ID = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = createGL(canvas);
    const gl = this.gl;
    // 全管线统一使用预乘 Alpha；canvas 上传时自动预乘
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.prog = {
      quad: createProgram(gl, SH.VS_QUAD, SH.FS_QUAD),
      flat: createProgram(gl, SH.VS_FLAT, SH.FS_FLAT),
      composite: createProgram(gl, SH.VS_QUAD, SH.FS_COMPOSITE),
      blur: createProgram(gl, SH.VS_QUAD, SH.FS_BLUR),
      bright: createProgram(gl, SH.VS_QUAD, SH.FS_BRIGHT),
      hsb: createProgram(gl, SH.VS_QUAD, SH.FS_HSB),
      shadowMake: createProgram(gl, SH.VS_QUAD, SH.FS_SHADOW_MAKE),
      pbr: createProgram(gl, SH.VS_PBR, SH.FS_PBR),
      depth: createProgram(gl, SH.VS_DEPTH, SH.FS_DEPTH),
      sprite: createProgram(gl, SH.VS_SPRITE, SH.FS_SPRITE),
      trail: createProgram(gl, SH.VS_TRAIL, SH.FS_TRAIL),
      quad3d: createProgram(gl, SH.VS_QUAD3D, SH.FS_QUAD3D),
      dof: createProgram(gl, SH.VS_QUAD, SH.FS_DOF),
      mesh2d: createProgram(gl, SH.VS_MESH2D, SH.FS_MESH2D),
      point2d: createProgram(gl, SH.VS_POINT2D, SH.FS_POINT2D),
      invert: createProgram(gl, SH.VS_QUAD, SH.FS_INVERT),
    };
    this.quadBuf = createQuadBuffer(gl);
    this.envTex = createEnvTexture(gl);
    this.spriteTex = createSpriteTexture(gl);
    this.whiteTex = createSolidTexture(gl, 255, 255, 255, 255);
    this.textTex = null;
    // 动态几何缓冲
    this.dyn = {
      pos: gl.createBuffer(), nrm: gl.createBuffer(), idx: gl.createBuffer(),
      sprite: gl.createBuffer(), trail: gl.createBuffer(), point: gl.createBuffer(),
      quad2d: gl.createBuffer(),
    };
    // comp rect 顶点（2D）
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.quad2d);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this.fbos = {};
    this.fboPools = new Map();
    this.fboW = 0; this.fboH = 0;
    this.scale = 1;
    this.stats = { drawCalls: 0 };
  }

  ensureFBOs(compW, compH, scale, depth = 0) {
    const w = Math.max(2, Math.round(compW * scale));
    const h = Math.max(2, Math.round(compH * scale));
    const poolKey = w + 'x' + h + '@' + depth;
    if (this.fboPools.has(poolKey)) {
      this.fbos = this.fboPools.get(poolKey);
      this.fboW = w; this.fboH = h;
      return;
    }
    const gl = this.gl;
    const mk = (opts) => new FBO(gl, w, h, opts);
    const pool = {
      mainA: mk(), mainB: mk(),
      contentA: mk(), contentB: mk(),
      maskA: mk(), maskB: mk(),
      tempA: mk(), tempB: mk(),
      accum: mk(), sample: mk({ depth: true }),
      sceneA: mk({ depth: true }), sceneB: mk(),
      dof: mk(),
      result: mk(),
      blurA: mk(), blurB: mk(),
      aux: mk(), aux2: mk(),
      matteA: mk(), matteB: mk(),
      shadow: new FBO(gl, 1024, 1024, { depth: true }),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, pool.shadow.fbo);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fboPools.set(poolKey, pool);
    this.fbos = pool;
    this.fboW = w; this.fboH = h; this.scale = scale;
  }

  clearFBO(fbo, r, g, b, a) {
    const gl = this.gl;
    fbo.bind();
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT | (fbo.depth ? gl.DEPTH_BUFFER_BIT : 0));
  }

  // ---- 全屏 pass ----
  passQuad(srcTex, dstFBO, prog, setup, opts = {}) {
    const gl = this.gl;
    dstFBO.bind();
    if (opts.clear) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog.program);
    bindQuad(gl, prog.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(prog.uniforms.u_tex, 0);
    if (prog.uniforms.u_flipY) gl.uniform1f(prog.uniforms.u_flipY, opts.flipY ? 1 : 0);
    if (setup) setup(prog);
    if (opts.blend) { gl.enable(gl.BLEND); opts.blend(); } else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    this.stats.drawCalls++;
  }

  copyFBO(src, dst) {
    this.passQuad(src.color, dst, this.prog.quad, (p) => {
      gl4(this.gl, p, 'u_tint', [1, 1, 1, 1]);
      this.gl.uniform1f(p.uniforms.u_opacity, 1);
    });
  }

  // ================= 主入口 =================
  renderComp(store, comp, time, depth = 0) {
    const gl = this.gl;
    const prevFbos = this.fbos, prevW = this.fboW, prevH = this.fboH;
    this.ensureFBOs(comp.width, comp.height, this.scale, depth);
    let result;
    if (depth > 4) {
      this.clearFBO(this.fbos.result, 0.2, 0, 0, 1);
      result = this.fbos.result;
    } else {
      result = this.renderCompInner(store, comp, time, depth);
    }
    // 恢复父级 FBO 上下文（返回值属于子池，调用方立即使用）
    this.fbos = prevFbos; this.fboW = prevW; this.fboH = prevH;
    return result;
  }

  renderCompInner(store, comp, time, depth) {
    const gl = this.gl;
    const mb = comp.motionBlur;
    if (mb.on && mb.shutterAngle > 0) {
      const N = clamp(Math.round(mb.shutterAngle / 360 * comp.fps * 0.5), 3, 16);
      const interval = (mb.shutterAngle / 360) / comp.fps;
      const phaseOff = (mb.shutterPhase / 360) / comp.fps - interval / 2;
      // 中心采样（权重 1/N，避免 RGBA8 累加饱和）
      this.renderScene(store, comp, time, time, this.fbos.sample, depth);
      this.passQuad(this.fbos.sample.color, this.fbos.accum, this.prog.quad, (p) => {
        gl4(gl, p, 'u_tint', [1, 1, 1, 1]);
        gl.uniform1f(p.uniforms.u_opacity, 1 / N);
      });
      for (let i = 1; i < N; i++) {
        const t = time + phaseOff + interval * (i / (N - 1));
        this.renderScene(store, comp, Math.max(0, t), time, this.fbos.sample, depth);
        // 累加（权重 1/N）
        this.passQuad(this.fbos.sample.color, this.fbos.accum, this.prog.quad, (p) => {
          gl4(gl, p, 'u_tint', [1, 1, 1, 1]);
          gl.uniform1f(p.uniforms.u_opacity, 1 / N);
        }, { blend: () => gl.blendFunc(gl.ONE, gl.ONE) });
      }
      // 结果即平均值
      this.copyFBO(this.fbos.accum, this.fbos.result);
      return this.fbos.result;
    }
    this.renderScene(store, comp, time, time, this.fbos.result, depth);
    return this.fbos.result;
  }

  renderScene(store, comp, time, centerTime, target, depth) {
    const is3D = comp.layers.some(l => l.is3D && isLayerActive(l, time));
    if (is3D) this.renderScene3D(store, comp, time, centerTime, target, depth);
    else this.renderScene2D(store, comp, time, centerTime, target, depth);
  }

  // ================= 2D 管线 =================
  renderScene2D(store, comp, time, centerTime, target, depth) {
    const gl = this.gl;
    const ctx = store.evalCtx;
    const bg = hexToRgba(comp.bg);
    const bgA = comp.transparentBg ? 0 : 1; this.clearFBO(this.fbos.mainA, bg[0] * bgA, bg[1] * bgA, bg[2] * bgA, bgA);
    let main = this.fbos.mainA, partner = this.fbos.mainB;
    // 轨道遮罩预渲染（复制到独立插槽，避免被后续图层内容覆盖）
    const matteCache = new Map();
    let matteSlot = 0;
    for (let i = 0; i < comp.layers.length; i++) {
      const L = comp.layers[i];
      if (!L.trackMatte || !L.trackMatte.layerId) continue;
      const mIdx = comp.layers.findIndex(l => l.id === L.trackMatte.layerId);
      if (mIdx < 0) continue;
      const M = comp.layers[mIdx];
      if (matteCache.has(M.id)) continue;
      const mt = M.motionBlur ? time : centerTime;
      if (!isLayerActive(M, mt)) continue;
      const content = this.renderLayerContent(store, comp, M, mt, depth);
      if (content) {
        this.applyMasks(store, comp, M, mt, content);
        const fx = this.applyEffects(store, comp, M, mt, content) || content;
        const slot = matteSlot++ % 2 === 0 ? this.fbos.matteA : this.fbos.matteB;
        this.copyFBO(fx, slot);
        matteCache.set(M.id, slot);
      }
    }
    // 自底向上合成
    for (let i = comp.layers.length - 1; i >= 0; i--) {
      const layer = comp.layers[i];
      const t = layer.motionBlur ? time : centerTime;
      if (!isLayerActive(layer, t)) continue;
      if (matteCache.has(layer.id)) continue; // 被用作轨道遮罩
      if (layer.type === 'null' || layer.type === 'camera' || layer.type === 'light' || layer.type === 'audio') continue;
      if (layer.type === 'adjustment') {
        this.applyAdjustment2D(store, comp, layer, t, main, partner);
        [main, partner] = [partner, main];
        continue;
      }
      let content = this.renderLayerContent(store, comp, layer, t, depth);
      if (!content) continue;
      content = this.applyMasks(store, comp, layer, t, content) || content;
      content = this.applyEffects(store, comp, layer, t, content) || content;
      const opacity = evalOpacity(ctx, comp, layer, t);
      if (opacity <= 0.001) continue;
      // 轨道遮罩
      let matteTex = null, matteMode = 0;
      if (layer.trackMatte && layer.trackMatte.layerId) {
        const m = matteCache.get(layer.trackMatte.layerId);
        if (m) {
          matteTex = m.color;
          matteMode = { alpha: 1, alphaInv: 2, luma: 3, lumaInv: 4 }[layer.trackMatte.mode] || 1;
        }
      }
      this.compositeOnto(main, partner, content, {
        opacity, mode: BLEND_MODE_ID[layer.blend] ?? 0, matteTex, matteMode,
      });
      [main, partner] = [partner, main];
    }
    this.copyFBO(main, target);
  }

  compositeOnto(dstFBO, writeFBO, srcFBO, opts) {
    const gl = this.gl;
    const p = this.prog.composite;
    writeFBO.bind();
    gl.useProgram(p.program);
    bindQuad(gl, p.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dstFBO.color);
    gl.uniform1i(p.uniforms.u_dst, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, srcFBO.color);
    gl.uniform1i(p.uniforms.u_src, 1);
    gl.activeTexture(gl.TEXTURE2);
    if (opts.maskTex) { gl.bindTexture(gl.TEXTURE_2D, opts.maskTex); gl.uniform1i(p.uniforms.u_hasMask, 1); }
    else { gl.bindTexture(gl.TEXTURE_2D, this.whiteTex); gl.uniform1i(p.uniforms.u_hasMask, 0); }
    gl.uniform1i(p.uniforms.u_mask, 2);
    gl.activeTexture(gl.TEXTURE3);
    if (opts.matteTex) { gl.bindTexture(gl.TEXTURE_2D, opts.matteTex); }
    else gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
    gl.uniform1i(p.uniforms.u_matte, 3);
    gl.uniform1i(p.uniforms.u_mode, opts.mode ?? 0);
    gl.uniform1f(p.uniforms.u_opacity, opts.opacity ?? 1);
    gl.uniform1i(p.uniforms.u_matteMode, opts.matteMode ?? 0);
    gl.uniform1f(p.uniforms.u_flipY, 0);
    gl.uniformMatrix3fv(p.uniforms.u_srcMat, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.stats.drawCalls++;
  }

  // ---- 图层内容渲染（comp 空间）----
  renderLayerContent(store, comp, layer, time, depth) {
    const gl = this.gl;
    const ctx = store.evalCtx;
    const fbo = this.fbos.contentA;
    this.clearFBO(fbo, 0, 0, 0, 0);
    const worldM2 = evalWorldM2(ctx, comp, layer, time);
    const clip = clipMat3(this.fboW, this.fboH);
    // 注意：content FBO 是 comp 尺寸 * scale；worldM2 在 comp 坐标系，需乘 scale
    const scaleM = [this.scale, 0, 0, this.scale, 0, 0];
    const transform = mat3mul(clip, mat3mul(mat3FromM2(scaleM), mat3FromM2(worldM2)));
    switch (layer.type) {
      case 'shape': {
        const geo = getShapeGeometry(ctx, comp, layer, time);
        fbo.bind();
        gl.useProgram(this.prog.flat.program);
        gl.uniformMatrix3fv(this.prog.flat.uniforms.u_transform, false, new Float32Array(transform));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const fill of geo.fills) {
          const g = buildFillGeometry(fill);
          if (!g || g.indices.length === 0) continue;
          this.drawFlatGeometry(g, fill.color);
        }
        for (const stroke of geo.strokes) {
          const g = buildStrokeGeometry(stroke);
          if (!g || g.indices.length === 0) continue;
          this.drawFlatGeometry(g, stroke.color);
        }
        gl.disable(gl.BLEND);
        return fbo;
      }
      case 'text': {
        const vals = {
          content: evalProp(ctx, comp, layer, 'text.content', time),
          fontFamily: evalProp(ctx, comp, layer, 'text.fontFamily', time),
          fontSize: evalProp(ctx, comp, layer, 'text.fontSize', time),
          fontWeight: evalProp(ctx, comp, layer, 'text.fontWeight', time),
          lineHeight: evalProp(ctx, comp, layer, 'text.lineHeight', time),
          letterSpacing: evalProp(ctx, comp, layer, 'text.letterSpacing', time),
          align: evalProp(ctx, comp, layer, 'text.align', time),
          color: evalProp(ctx, comp, layer, 'text.color', time),
        };
        vals.color = Array.isArray(vals.color) ? `rgba(${Math.round(vals.color[0] * 255)},${Math.round(vals.color[1] * 255)},${Math.round(vals.color[2] * 255)},${vals.color[3] ?? 1})` : '#fff';
        const layout = layoutText(vals);
        const animators = layer.text.animators || [];
        const evalFn = (obj, key, t) => {
          const idx = animators.indexOf(obj);
          if (idx >= 0) return evalProp(ctx, comp, layer, `text.animators.${idx}.${key}`, t);
          // properties 子对象
          for (let i = 0; i < animators.length; i++) {
            const a = animators[i];
            for (const pk of ['opacity', 'position', 'rotation', 'scale']) {
              if (a.properties && a.properties[pk] === obj) {
                return evalProp(ctx, comp, layer, `text.animators.${i}.properties.${pk}.${key}`, t);
              }
            }
          }
          return obj[key]?.value ?? 0;
        };
        const states = evalAnimators(animators, layout, evalFn, time);
        const cv = rasterizeTextLayer(layer, vals, layout, states, worldM2, comp.width, comp.height, this.scale);
        if (!this.textTex) this.textTex = createTextureFromCanvas(gl, cv);
        else updateTextureFromCanvas(gl, this.textTex, cv);
        this.passQuad(this.textTex, fbo, this.prog.quad, (p) => {
          gl4(gl, p, 'u_tint', [1, 1, 1, 1]);
          gl.uniform1f(p.uniforms.u_opacity, 1);
        }, { flipY: true });
        return fbo;
      }
      case 'precomp': {
        const refComp = store.project.comps.find(c => c.id === layer.refComp);
        if (!refComp) return null;
        const remapAnimated = layer.timeRemap.animated || layer.timeRemap.exprOn;
        let srcTime;
        if (remapAnimated) srcTime = evalProp(ctx, comp, layer, 'timeRemap', time);
        else srcTime = (time - layer.inPoint) + (layer.startOffset || 0);
        srcTime = clamp(srcTime, 0, refComp.duration);
        // 父合成运动模糊积累时，子合成关闭自身运动模糊，避免重复模糊
        const savedMB = refComp.motionBlur.on;
        if (comp.motionBlur && comp.motionBlur.on) refComp.motionBlur.on = false;
        const refFBO = this.renderComp(store, refComp, srcTime, depth + 1);
        refComp.motionBlur.on = savedMB;
        // 用 quad3d 程序把预合成内容按 worldM2 贴到 content FBO
        fbo.bind();
        gl.useProgram(this.prog.quad3d.program);
        this.bindQuad2D(this.prog.quad3d.program, refComp.width, refComp.height);
        const m = mat4FromM2(worldM2);
        m[0] *= this.scale; m[1] *= this.scale; m[4] *= this.scale; m[5] *= this.scale; m[12] *= this.scale; m[13] *= this.scale;
        gl.uniformMatrix4fv(this.prog.quad3d.uniforms.u_model, false, m);
        const proj = this.compClipMat4(comp.width * this.scale, comp.height * this.scale);
        gl.uniformMatrix4fv(this.prog.quad3d.uniforms.u_viewProj, false, proj);
        gl.uniform2f(this.prog.quad3d.uniforms.u_compSize, refComp.width, refComp.height);
        gl.uniform1f(this.prog.quad3d.uniforms.u_z, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, refFBO.color);
        gl.uniform1i(this.prog.quad3d.uniforms.u_tex, 0);
        gl.uniform1f(this.prog.quad3d.uniforms.u_opacity, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.BLEND);
        return fbo;
      }
      case 'node': {
        const geo = getNodeGeometry(ctx, comp, layer, time);
        const mode = evalProp(ctx, comp, layer, 'nodeDisplay.mode', time) || 'fill';
        const color = evalProp(ctx, comp, layer, 'nodeDisplay.color', time) || [0.5, 0.8, 1, 1];
        const lw = evalProp(ctx, comp, layer, 'nodeDisplay.lineWidth', time) ?? 2;
        fbo.bind();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (mode === 'mesh' && geo.mesh) {
          gl.useProgram(this.prog.mesh2d.program);
          gl.uniformMatrix3fv(this.prog.mesh2d.uniforms.u_transform, false, new Float32Array(transform));
          gl.uniform4f(this.prog.mesh2d.uniforms.u_color, color[0], color[1], color[2], color[3] ?? 1);
          this.drawMesh2D(geo.mesh);
        } else if (mode === 'points' && geo.points.length) {
          this.drawPoints2D(geo.points.map(p => ({ x: p.x, y: p.y, size: p.size || 6, color })), transform);
        } else if (mode === 'stroke') {
          gl.useProgram(this.prog.flat.program);
          gl.uniformMatrix3fv(this.prog.flat.uniforms.u_transform, false, new Float32Array(transform));
          for (const c of geo.contours) {
            const g = buildStrokeGeometry({ polylines: [{ points: c.points, closed: c.closed }], width: lw, color });
            if (g.indices.length) this.drawFlatGeometry(g, color);
          }
        } else {
          gl.useProgram(this.prog.flat.program);
          gl.uniformMatrix3fv(this.prog.flat.uniforms.u_transform, false, new Float32Array(transform));
          const contours = geo.contours.filter(c => c.points.length >= 3).map(c => ({ points: c.points, closed: true }));
          if (contours.length) {
            const tri = triangulate(contours);
            if (tri.indices.length) this.drawFlatGeometry(tri, color);
          }
          if (geo.points.length) this.drawPoints2D(geo.points.map(p => ({ x: p.x, y: p.y, size: p.size || 5, color })), transform);
        }
        gl.disable(gl.BLEND);
        return fbo;
      }
      case 'particle': {
        // 2D 合成中的粒子：按 comp 空间绘制（模拟已在世界空间）
        const sim = getParticleSim(store, comp, layer);
        const { particles } = sim.query(time);
        const pts = particles.map(p => ({ x: p.x, y: p.y, size: p.size * 2, color: [p.r, p.g, p.b, p.a] }));
        fbo.bind();
        const additive = layer.particles.additive;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        this.drawPoints2D(pts, clip);
        gl.disable(gl.BLEND);
        return fbo;
      }
      case 'solid3d': {
        // 2D 合成中退化为平面预览
        const mesh = getSolidMesh(ctx, comp, layer, time);
        if (!mesh) return null;
        fbo.bind();
        gl.useProgram(this.prog.mesh2d.program);
        gl.uniformMatrix3fv(this.prog.mesh2d.uniforms.u_transform, false, new Float32Array(transform));
        const c = evalProp(ctx, comp, layer, 'material.baseColor', time) || [0.6, 0.6, 0.65, 1];
        gl.uniform4f(this.prog.mesh2d.uniforms.u_color, c[0], c[1], c[2], 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.drawMesh2D(mesh);
        gl.disable(gl.BLEND);
        return fbo;
      }
      default:
        return null;
    }
  }

  compClipMat4(w, h) {
    // comp 空间 → 裁剪空间（正交）
    return new Float32Array([2 / w, 0, 0, 0, 0, -2 / h, 0, 0, 0, 0, 1, 0, -1, 1, 0, 1]);
  }

  bindQuad2D(program, w, h) {
    const gl = this.gl;
    // 上传缩放到 w×h 的六顶点四边形
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.quad2d);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0, 0, w, 0, 0, h,
      w, 0, w, h, 0, h,
    ]), gl.DYNAMIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  drawFlatGeometry(g, color) {
    const gl = this.gl;
    const prog = this.prog.flat;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.pos);
    gl.bufferData(gl.ARRAY_BUFFER, g.positions, gl.DYNAMIC_DRAW);
    const loc = gl.getAttribLocation(prog.program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dyn.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.DYNAMIC_DRAW);
    gl.uniform4f(prog.uniforms.u_color, color[0], color[1], color[2], color[3] ?? 1);
    gl.drawElements(gl.TRIANGLES, g.indices.length, gl.UNSIGNED_INT, 0);
    this.stats.drawCalls++;
  }

  drawMesh2D(mesh) {
    const gl = this.gl;
    const prog = this.prog.mesh2d;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.pos);
    // mesh2d 需要 vec2 pos + vec3 normal：打包
    const n = mesh.positions.length / 3;
    const packed = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      packed[i * 5] = mesh.positions[i * 3];
      packed[i * 5 + 1] = mesh.positions[i * 3 + 1];
      packed[i * 5 + 2] = mesh.normals[i * 3];
      packed[i * 5 + 3] = mesh.normals[i * 3 + 1];
      packed[i * 5 + 4] = mesh.normals[i * 3 + 2];
    }
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.DYNAMIC_DRAW);
    const locPos = gl.getAttribLocation(prog.program, 'a_pos');
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 20, 0);
    const locN = gl.getAttribLocation(prog.program, 'a_normal');
    gl.enableVertexAttribArray(locN);
    gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 20, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dyn.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    this.stats.drawCalls++;
  }

  drawPoints2D(points, transform) {
    if (!points.length) return;
    const gl = this.gl;
    const prog = this.prog.point2d;
    gl.useProgram(prog.program);
    gl.uniformMatrix3fv(prog.uniforms.u_transform, false, new Float32Array(transform));
    const data = new Float32Array(points.length * 6 * 9);
    let o = 0;
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]];
    for (const p of points) {
      for (const c of corners) {
        data[o++] = p.x; data[o++] = p.y;
        data[o++] = c[0]; data[o++] = c[1];
        data[o++] = p.size;
        data[o++] = p.color[0]; data[o++] = p.color[1]; data[o++] = p.color[2]; data[o++] = p.color[3] ?? 1;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.point);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const stride = 36;
    const aC = gl.getAttribLocation(prog.program, 'a_center');
    gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 2, gl.FLOAT, false, stride, 0);
    const aK = gl.getAttribLocation(prog.program, 'a_corner');
    gl.enableVertexAttribArray(aK); gl.vertexAttribPointer(aK, 2, gl.FLOAT, false, stride, 8);
    const aS = gl.getAttribLocation(prog.program, 'a_size');
    gl.enableVertexAttribArray(aS); gl.vertexAttribPointer(aS, 1, gl.FLOAT, false, stride, 16);
    const aCol = gl.getAttribLocation(prog.program, 'a_color');
    gl.enableVertexAttribArray(aCol); gl.vertexAttribPointer(aCol, 4, gl.FLOAT, false, stride, 20);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.spriteTex);
    gl.uniform1i(prog.uniforms.u_sprite, 0);
    gl.drawArrays(gl.TRIANGLES, 0, points.length * 6);
    this.stats.drawCalls++;
  }

  // ================= 蒙版 / 效果 / 调整层 =================
  blurFBO(src, radius) {
    const gl = this.gl;
    if (radius < 0.5) return src;
    this.passQuad(src.color, this.fbos.blurA, this.prog.blur, p => {
      gl.uniform2f(p.uniforms.u_dir, 1 / this.fboW, 0);
      gl.uniform1f(p.uniforms.u_radius, radius);
    });
    this.passQuad(this.fbos.blurA.color, this.fbos.blurB, this.prog.blur, p => {
      gl.uniform2f(p.uniforms.u_dir, 0, 1 / this.fboH);
      gl.uniform1f(p.uniforms.u_radius, radius);
    });
    return this.fbos.blurB;
  }

  invertFBO(src) {
    const gl = this.gl;
    this.passQuad(src.color, this.fbos.aux2, this.prog.invert, null);
    return this.fbos.aux2;
  }

  // 计算图层蒙版纹理（maskA = add ∪, maskB = subtract ∪，最终 maskA *= 1-maskB）
  renderMaskTexture(store, comp, layer, time) {
    if (!layer.masks || layer.masks.length === 0) return null;
    const gl = this.gl, ctx = store.evalCtx;
    const worldM2 = evalWorldM2(ctx, comp, layer, time);
    const clip = clipMat3(this.fboW, this.fboH);
    const scaleM = [this.scale, 0, 0, this.scale, 0, 0];
    const transform = mat3mul(clip, mat3mul(mat3FromM2(scaleM), mat3FromM2(worldM2)));
    this.clearFBO(this.fbos.maskA, 0, 0, 0, 1);
    this.clearFBO(this.fbos.maskB, 0, 0, 0, 1);
    let any = false;
    layer.masks.forEach((mask, i) => {
      if (mask.visible === false) return;
      const path = evalProp(ctx, comp, layer, `masks.${i}.path`, time);
      if (!path || !path.contours || !path.contours.length) return;
      const feather = (evalProp(ctx, comp, layer, `masks.${i}.feather`, time) ?? 0) * this.scale;
      const opacity = (evalProp(ctx, comp, layer, `masks.${i}.opacity`, time) ?? 100) / 100;
      any = true;
      this.clearFBO(this.fbos.tempA, 0, 0, 0, 1);
      this.fbos.tempA.bind();
      gl.useProgram(this.prog.flat.program);
      gl.uniformMatrix3fv(this.prog.flat.uniforms.u_transform, false, new Float32Array(transform));
      gl.disable(gl.BLEND);
      for (const c of flattenPath(path)) {
        if (c.points.length < 3) continue;
        const tri = triangulate([{ points: c.points, closed: true }]);
        if (tri.indices.length) this.drawFlatGeometry(tri, [1, 1, 1, opacity]);
      }
      let cur = this.fbos.tempA;
      if (feather > 0.5) cur = this.blurFBO(cur, feather);
      if (mask.inverted) cur = this.invertFBO(cur);
      const target = mask.mode === 'subtract' ? this.fbos.maskB : this.fbos.maskA;
      this.passQuad(cur.color, target, this.prog.quad, p => {
        gl4(gl, p, 'u_tint', [1, 1, 1, 1]);
        gl.uniform1f(p.uniforms.u_opacity, 1);
      }, { blend: () => { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); } });
      gl.blendEquation(gl.FUNC_ADD);
    });
    if (!any) return null;
    // maskA *= (1 - maskB)
    this.fbos.maskA.bind();
    gl.useProgram(this.prog.quad.program);
    bindQuad(gl, this.prog.quad.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fbos.maskB.color);
    gl.uniform1i(this.prog.quad.uniforms.u_tex, 0);
    gl.uniform1f(this.prog.quad.uniforms.u_flipY, 0);
    gl4(gl, this.prog.quad, 'u_tint', [1, 1, 1, 1]);
    gl.uniform1f(this.prog.quad.uniforms.u_opacity, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    return this.fbos.maskA;
  }

  applyMasks(store, comp, layer, time, content) {
    const maskTex = this.renderMaskTexture(store, comp, layer, time);
    if (!maskTex) return null;
    const gl = this.gl;
    content.bind();
    gl.useProgram(this.prog.quad.program);
    bindQuad(gl, this.prog.quad.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTex.color);
    gl.uniform1i(this.prog.quad.uniforms.u_tex, 0);
    gl.uniform1f(this.prog.quad.uniforms.u_flipY, 0);
    gl4(gl, this.prog.quad, 'u_tint', [1, 1, 1, 1]);
    gl.uniform1f(this.prog.quad.uniforms.u_opacity, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    return content;
  }

  applyEffects(store, comp, layer, time, content) {
    if (!layer.effects || layer.effects.length === 0) return null;
    const gl = this.gl, ctx = store.evalCtx;
    let cur = content;
    let other = content === this.fbos.contentA ? this.fbos.contentB : this.fbos.contentA;
    let changed = false;
    for (let i = 0; i < layer.effects.length; i++) {
      const fx = layer.effects[i];
      if (fx.visible === false) continue;
      const P = (key) => evalProp(ctx, comp, layer, `effects.${i}.params.${key}`, time);
      if (fx.type === 'blur') {
        const r = (P('radius') ?? 20) * this.scale;
        if (r > 0.5) { cur = this.blurFBO(cur, r); changed = true; }
      } else if (fx.type === 'glow') {
        const threshold = P('threshold') ?? 0.6;
        const radius = (P('radius') ?? 30) * this.scale;
        const intensity = P('intensity') ?? 1.2;
        const color = P('color') || [1, 0.7, 0.4, 1];
        this.passQuad(cur.color, this.fbos.aux, this.prog.bright, p => {
          gl.uniform1f(p.uniforms.u_threshold, threshold);
        });
        const blurred = this.blurFBO(this.fbos.aux, radius);
        // 着色
        this.passQuad(blurred.color, this.fbos.aux2, this.prog.quad, p => {
          gl4(gl, p, 'u_tint', [color[0], color[1], color[2], 1]);
          gl.uniform1f(p.uniforms.u_opacity, 1);
        });
        // 加到 cur 上：dst=cur, src=aux2 → other
        this.compositeOnto(cur, other, this.fbos.aux2, { mode: 1, opacity: intensity });
        cur = other;
        other = other === this.fbos.contentA ? this.fbos.contentB : this.fbos.contentA;
        changed = true;
      } else if (fx.type === 'shadow') {
        const ox = (P('offsetX') ?? 12) * this.scale;
        const oy = (P('offsetY') ?? 12) * this.scale;
        const radius = (P('radius') ?? 16) * this.scale;
        const opacity = P('opacity') ?? 0.6;
        const color = P('color') || [0, 0, 0, 1];
        this.passQuad(cur.color, this.fbos.aux, this.prog.shadowMake, p => {
          gl.uniform2f(p.uniforms.u_offset, ox / this.fboW, -oy / this.fboH);
          gl.uniform3f(p.uniforms.u_color, color[0], color[1], color[2]);
          gl.uniform1f(p.uniforms.u_opacity, opacity);
        });
        const blurred = this.blurFBO(this.fbos.aux, radius);
        // out = cur over shadow
        this.compositeOnto(blurred, other, cur, { mode: 0, opacity: 1 });
        cur = other;
        other = other === this.fbos.contentA ? this.fbos.contentB : this.fbos.contentA;
        changed = true;
      } else if (fx.type === 'hsb') {
        this.passQuad(cur.color, other, this.prog.hsb, p => {
          gl.uniform1f(p.uniforms.u_hue, P('hue') ?? 0);
          gl.uniform1f(p.uniforms.u_sat, P('saturation') ?? 0);
          gl.uniform1f(p.uniforms.u_bright, P('brightness') ?? 0);
          gl.uniform1f(p.uniforms.u_contrast, P('contrast') ?? 0);
        });
        cur = other;
        other = other === this.fbos.contentA ? this.fbos.contentB : this.fbos.contentA;
        changed = true;
      }
    }
    return changed ? cur : null;
  }

  applyAdjustment2D(store, comp, layer, time, main, partner) {
    const ctx = store.evalCtx;
    this.copyFBO(main, this.fbos.contentA);
    const fx = this.applyEffects(store, comp, layer, time, this.fbos.contentA) || this.fbos.contentA;
    const maskTex = this.renderMaskTexture(store, comp, layer, time);
    const opacity = evalOpacity(ctx, comp, layer, time);
    this.compositeOnto(main, partner, fx, {
      mode: 0, opacity,
      maskTex: maskTex ? maskTex.color : null,
    });
  }

  // ================= 3D 管线 =================
  evalCamera(store, comp, time) {
    const ctx = store.evalCtx;
    const camLayer = comp.layers.find(l => l.type === 'camera' && isLayerActive(l, time));
    let pos, poi, fov, focus, aperture;
    if (camLayer) {
      const worldM = evalWorldM4(ctx, comp, camLayer, time);
      const wp = m4point(worldM, [0, 0, 0]);
      pos = [wp[0], wp[1], wp[2]];
      poi = evalProp(ctx, comp, camLayer, 'camera.pointOfInterest', time) || [comp.width / 2, comp.height / 2, 0];
      fov = evalProp(ctx, comp, camLayer, 'camera.fov', time) ?? 40;
      focus = evalProp(ctx, comp, camLayer, 'camera.focusDistance', time) ?? 1000;
      aperture = evalProp(ctx, comp, camLayer, 'camera.aperture', time) ?? 4;
    } else {
      const D = (comp.height / 2) / Math.tan(deg2rad(20));
      pos = [comp.width / 2, comp.height / 2, -D];
      poi = [comp.width / 2, comp.height / 2, 0];
      fov = 40; focus = D; aperture = 0;
    }
    const near = 10, far = 40000;
    const view = m4lookAt(pos, poi, [0, -1, 0]);
    const proj = m4perspective(deg2rad(fov), comp.width / comp.height, near, far);
    const viewProj = m4mul(proj, view);
    const right = [view[0], view[4], view[8]];
    const up = [view[1], view[5], view[9]];
    const apertureScale = aperture > 0 ? 90 / aperture : 0;
    return { pos, poi, fov, near, far, view, proj, viewProj, right, up, focus, aperture, apertureScale, layer: camLayer };
  }

  evalLights(store, comp, time) {
    const ctx = store.evalCtx;
    const lights = [];
    for (const layer of comp.layers) {
      if (layer.type !== 'light' || !isLayerActive(layer, time)) continue;
      const type = evalProp(ctx, comp, layer, 'light.lightType', time) || 'directional';
      const color = evalProp(ctx, comp, layer, 'light.color', time) || [1, 1, 1, 1];
      const intensity = evalProp(ctx, comp, layer, 'light.intensity', time) ?? 1.5;
      const range = evalProp(ctx, comp, layer, 'light.range', time) ?? 1200;
      const castShadow = (evalProp(ctx, comp, layer, 'light.castShadow', time) ?? false) && type === 'directional';
      const col = [color[0] * intensity, color[1] * intensity, color[2] * intensity];
      if (type === 'directional') {
        const dir = evalProp(ctx, comp, layer, 'light.direction', time) || [-0.4, -0.7, -0.6];
        const L = vnorm([-dir[0], -dir[1], -dir[2]]);
        lights.push({ type: 0, dir: L, color: col, castShadow, layer });
      } else {
        const p2 = evalProp(ctx, comp, layer, 'transform.position', time) || [0, 0];
        const pz = evalProp(ctx, comp, layer, 'transform.positionZ', time) ?? 0;
        lights.push({ type: 1, pos: [p2[0], p2[1], pz], color: col, range, castShadow: false, layer });
      }
      if (lights.length >= 4) break;
    }
    return lights;
  }

  evalMaterial(store, comp, layer, time) {
    const ctx = store.evalCtx;
    if (layer.type === 'solid3d') {
      return {
        baseColor: evalProp(ctx, comp, layer, 'material.baseColor', time) || [0.6, 0.6, 0.65, 1],
        metalness: evalProp(ctx, comp, layer, 'material.metalness', time) ?? 0.8,
        roughness: evalProp(ctx, comp, layer, 'material.roughness', time) ?? 0.35,
        emissionColor: evalProp(ctx, comp, layer, 'material.emissionColor', time) || [1, 0.5, 0.2],
        emissionIntensity: evalProp(ctx, comp, layer, 'material.emissionIntensity', time) ?? 0,
        opacity: evalProp(ctx, comp, layer, 'material.opacity', time) ?? 1,
      };
    }
    const c = evalProp(ctx, comp, layer, 'nodeDisplay.color', time) || [0.5, 0.8, 1, 1];
    return { baseColor: c, metalness: 0.2, roughness: 0.5, emissionColor: [0, 0, 0], emissionIntensity: 0, opacity: c[3] ?? 1 };
  }

  computeLightVP(shadowLight, meshLayers) {
    let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const ml of meshLayers) {
      const p = ml.mesh.positions;
      let lmin = [1e9, 1e9, 1e9], lmax = [-1e9, -1e9, -1e9];
      for (let i = 0; i < p.length; i += 3) {
        lmin[0] = Math.min(lmin[0], p[i]); lmax[0] = Math.max(lmax[0], p[i]);
        lmin[1] = Math.min(lmin[1], p[i + 1]); lmax[1] = Math.max(lmax[1], p[i + 1]);
        lmin[2] = Math.min(lmin[2], p[i + 2]); lmax[2] = Math.max(lmax[2], p[i + 2]);
      }
      for (let c = 0; c < 8; c++) {
        const corner = [c & 1 ? lmax[0] : lmin[0], c & 2 ? lmax[1] : lmin[1], c & 4 ? lmax[2] : lmin[2]];
        const w = m4point(ml.world, corner);
        for (let d = 0; d < 3; d++) {
          min[d] = Math.min(min[d], w[d]); max[d] = Math.max(max[d], w[d]);
        }
      }
    }
    const center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const radius = Math.max(100, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 + 80);
    const L = shadowLight.dir;
    const lightPos = [center[0] + L[0] * radius * 4, center[1] + L[1] * radius * 4, center[2] + L[2] * radius * 4];
    const view = m4lookAt(lightPos, center, [0, -1, 0]);
    const proj = m4ortho(-radius, radius, -radius, radius, 1, radius * 8 + 2000);
    return m4mul(proj, view);
  }

  bindMeshAttribs(program, mesh) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.pos);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    const locPos = gl.getAttribLocation(program, 'a_pos');
    if (locPos >= 0) { gl.enableVertexAttribArray(locPos); gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0); }
    if (mesh.normals) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.nrm);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.DYNAMIC_DRAW);
      const locN = gl.getAttribLocation(program, 'a_normal');
      if (locN >= 0) { gl.enableVertexAttribArray(locN); gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0); }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.dyn.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
  }

  drawMeshPBR(scene, ml, camera, lights, mat, lightVP, shadowIndex) {
    const gl = this.gl;
    const p = this.prog.pbr;
    scene.bind();
    gl.useProgram(p.program);
    gl.uniformMatrix4fv(p.uniforms.u_model, false, ml.world);
    gl.uniformMatrix4fv(p.uniforms.u_viewProj, false, camera.viewProj);
    gl.uniformMatrix3fv(p.uniforms.u_normalMat, false, new Float32Array(normalMat3(ml.world)));
    gl.uniform3f(p.uniforms.u_camPos, camera.pos[0], camera.pos[1], camera.pos[2]);
    const bc = mat.baseColor;
    gl.uniform4f(p.uniforms.u_baseColor, bc[0], bc[1], bc[2], bc[3] ?? 1);
    gl.uniform1f(p.uniforms.u_metalness, mat.metalness);
    gl.uniform1f(p.uniforms.u_roughness, mat.roughness);
    const ec = mat.emissionColor;
    gl.uniform3f(p.uniforms.u_emissionColor, ec[0], ec[1], ec[2]);
    gl.uniform1f(p.uniforms.u_emissionIntensity, mat.emissionIntensity);
    gl.uniform1f(p.uniforms.u_opacity, mat.opacity);
    gl.uniform1f(p.uniforms.u_exposure, 0.92);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.envTex);
    gl.uniform1i(p.uniforms.u_envMap, 1);
    // 灯光
    gl.uniform1i(p.uniforms.u_lightCount, lights.length);
    const types = new Int32Array(4), dirs = new Float32Array(12), poss = new Float32Array(12), cols = new Float32Array(12), ranges = new Float32Array(4);
    lights.forEach((l, i) => {
      types[i] = l.type;
      if (l.type === 0) { dirs[i * 3] = l.dir[0]; dirs[i * 3 + 1] = l.dir[1]; dirs[i * 3 + 2] = l.dir[2]; }
      else { poss[i * 3] = l.pos[0]; poss[i * 3 + 1] = l.pos[1]; poss[i * 3 + 2] = l.pos[2]; ranges[i] = l.range; }
      cols[i * 3] = l.color[0]; cols[i * 3 + 1] = l.color[1]; cols[i * 3 + 2] = l.color[2];
    });
    gl.uniform1iv(p.uniforms.u_lightType, types);
    gl.uniform3fv(p.uniforms.u_lightDir, dirs);
    gl.uniform3fv(p.uniforms.u_lightPos, poss);
    gl.uniform3fv(p.uniforms.u_lightColor, cols);
    gl.uniform1fv(p.uniforms.u_lightRange, ranges);
    // 阴影
    if (lightVP && shadowIndex >= 0) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.fbos.shadow.depth);
      gl.uniform1i(p.uniforms.u_shadowMap, 2);
      gl.uniformMatrix4fv(p.uniforms.u_lightVP, false, lightVP);
      gl.uniform1i(p.uniforms.u_hasShadow, 1);
      gl.uniform1i(p.uniforms.u_shadowLightIndex, shadowIndex);
      gl.uniform2f(p.uniforms.u_shadowTexel, 1 / 1024, 1 / 1024);
    } else {
      gl.uniform1i(p.uniforms.u_hasShadow, 0);
      gl.uniform1i(p.uniforms.u_shadowLightIndex, -1);
    }
    this.bindMeshAttribs(p.program, ml.mesh);
    gl.drawElements(gl.TRIANGLES, ml.mesh.indices.length, gl.UNSIGNED_INT, 0);
    this.stats.drawCalls++;
  }

  drawLayerPlane(scene, content, comp, camera, z, opacity, blendMode) {
    const gl = this.gl;
    const p = this.prog.quad3d;
    scene.bind();
    gl.useProgram(p.program);
    this.bindQuad2D(p.program, comp.width, comp.height);
    gl.uniformMatrix4fv(p.uniforms.u_model, false, m4identity());
    gl.uniformMatrix4fv(p.uniforms.u_viewProj, false, camera.viewProj);
    gl.uniform2f(p.uniforms.u_compSize, comp.width, comp.height);
    gl.uniform1f(p.uniforms.u_z, z);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, content.color);
    gl.uniform1i(p.uniforms.u_tex, 0);
    gl.uniform1f(p.uniforms.u_opacity, opacity);
    gl.enable(gl.BLEND);
    if (blendMode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    this.stats.drawCalls++;
  }

  drawParticles3D(scene, store, comp, layer, time, camera) {
    const gl = this.gl;
    const sim = getParticleSim(store, comp, layer);
    const { particles, trails } = sim.query(time);
    const P = layer.particles;
    scene.bind();
    gl.enable(gl.BLEND);
    const additive = P.additive;
    gl.blendFunc(gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    // 拖尾
    if (P.trails && P.trails.enabled && trails.size) {
      const tcfg = P.trails;
      const width = tcfg.width ?? 2.5;
      const tcolor = hexToRgba(tcfg.color || '#ffb35c');
      const data = [];
      for (const [id, pts] of trails) {
        const particle = particles.find(p => p.id === id);
        const baseA = particle ? particle.a : 1;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i], p1 = pts[i + 1];
          const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, mz = (p0[2] + p1[2]) / 2;
          let dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
          const dl = Math.hypot(dx, dy, dz) || 1e-9;
          dx /= dl; dy /= dl; dz /= dl;
          let vx = camera.pos[0] - mx, vy = camera.pos[1] - my, vz = camera.pos[2] - mz;
          const vl = Math.hypot(vx, vy, vz) || 1e-9;
          vx /= vl; vy /= vl; vz /= vl;
          let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
          const sl = Math.hypot(sx, sy, sz) || 1e-9;
          const fade = tcfg.fade ? (1 - i / pts.length) : 1;
          const w = width * 0.5 * fade;
          sx = sx / sl * w; sy = sy / sl * w; sz = sz / sl * w;
          const a = baseA * fade * 0.8;
          const c = [tcolor[0], tcolor[1], tcolor[2], a];
          const quad = [
            [p0[0] + sx, p0[1] + sy, p0[2] + sz], [p0[0] - sx, p0[1] - sy, p0[2] - sz], [p1[0] + sx, p1[1] + sy, p1[2] + sz],
            [p1[0] + sx, p1[1] + sy, p1[2] + sz], [p0[0] - sx, p0[1] - sy, p0[2] - sz], [p1[0] - sx, p1[1] - sy, p1[2] - sz],
          ];
          for (const q of quad) data.push(q[0], q[1], q[2], c[0], c[1], c[2], c[3]);
        }
      }
      if (data.length) {
        const prog = this.prog.trail;
        gl.useProgram(prog.program);
        gl.uniformMatrix4fv(prog.uniforms.u_viewProj, false, camera.viewProj);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.trail);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
        const aP = gl.getAttribLocation(prog.program, 'a_pos');
        gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 28, 0);
        const aC = gl.getAttribLocation(prog.program, 'a_color');
        gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 28, 12);
        gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
        this.stats.drawCalls++;
      }
    }
    // 精灵
    if (particles.length) {
      const prog = this.prog.sprite;
      gl.useProgram(prog.program);
      gl.uniformMatrix4fv(prog.uniforms.u_viewProj, false, camera.viewProj);
      gl.uniform3f(prog.uniforms.u_camRight, camera.right[0], camera.right[1], camera.right[2]);
      gl.uniform3f(prog.uniforms.u_camUp, camera.up[0], camera.up[1], camera.up[2]);
      const data = new Float32Array(particles.length * 6 * 10);
      let o = 0;
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]];
      for (const pt of particles) {
        for (const c of corners) {
          data[o++] = pt.x; data[o++] = pt.y; data[o++] = pt.z;
          data[o++] = c[0]; data[o++] = c[1];
          data[o++] = pt.size * 2.2;
          data[o++] = pt.r; data[o++] = pt.g; data[o++] = pt.b; data[o++] = pt.a;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dyn.sprite);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      const stride = 40;
      const aC = gl.getAttribLocation(prog.program, 'a_center');
      gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, stride, 0);
      const aK = gl.getAttribLocation(prog.program, 'a_corner');
      gl.enableVertexAttribArray(aK); gl.vertexAttribPointer(aK, 2, gl.FLOAT, false, stride, 12);
      const aS = gl.getAttribLocation(prog.program, 'a_size');
      gl.enableVertexAttribArray(aS); gl.vertexAttribPointer(aS, 1, gl.FLOAT, false, stride, 20);
      const aCol = gl.getAttribLocation(prog.program, 'a_color');
      gl.enableVertexAttribArray(aCol); gl.vertexAttribPointer(aCol, 4, gl.FLOAT, false, stride, 24);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.spriteTex);
      gl.uniform1i(prog.uniforms.u_sprite, 0);
      gl.drawArrays(gl.TRIANGLES, 0, particles.length * 6);
      this.stats.drawCalls++;
    }
    gl.disable(gl.BLEND);
  }

  applyDOF(scene, camera, dofFBO) {
    const gl = this.gl;
    const p = this.prog.dof;
    dofFBO.bind();
    gl.useProgram(p.program);
    bindQuad(gl, p.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene.color);
    gl.uniform1i(p.uniforms.u_color, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, scene.depth);
    gl.uniform1i(p.uniforms.u_depth, 1);
    gl.uniform1f(p.uniforms.u_flipY, 0);
    gl.uniform1f(p.uniforms.u_near, camera.near);
    gl.uniform1f(p.uniforms.u_far, camera.far);
    gl.uniform1f(p.uniforms.u_focus, camera.focus);
    gl.uniform1f(p.uniforms.u_aperture, camera.apertureScale);
    gl.uniform1f(p.uniforms.u_maxCoC, 22 * this.scale);
    gl.uniform2f(p.uniforms.u_texel, 1 / this.fboW, 1 / this.fboH);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.stats.drawCalls++;
  }

  renderScene3D(store, comp, time, centerTime, target, depth) {
    const gl = this.gl, ctx = store.evalCtx;
    const bg = hexToRgba(comp.bg);
    const scene = this.fbos.sceneA;
    const bgA = comp.transparentBg ? 0 : 1; this.clearFBO(scene, bg[0] * bgA, bg[1] * bgA, bg[2] * bgA, bgA);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const camera = this.evalCamera(store, comp, time);
    const lights = this.evalLights(store, comp, time);
    // 收集网格图层
    const meshLayers = [];
    for (const layer of comp.layers) {
      if (!isLayerActive(layer, time)) continue;
      if (layer.type === 'solid3d') {
        const mesh = getSolidMesh(ctx, comp, layer, time);
        if (mesh && mesh.indices.length) meshLayers.push({ layer, mesh, world: evalWorldM4(ctx, comp, layer, time) });
      } else if (layer.type === 'node') {
        const geo = getNodeGeometry(ctx, comp, layer, time);
        if (geo.mesh && geo.mesh.indices.length) meshLayers.push({ layer, mesh: geo.mesh, world: evalWorldM4(ctx, comp, layer, time) });
      }
    }
    // 阴影 pass
    const shadowLight = lights.find(l => l.castShadow && l.type === 0);
    let lightVP = null;
    const shadowIndex = shadowLight ? lights.indexOf(shadowLight) : -1;
    if (shadowLight && meshLayers.length) {
      lightVP = this.computeLightVP(shadowLight, meshLayers);
      const sf = this.fbos.shadow;
      sf.bind();
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.colorMask(false, false, false, false);
      gl.useProgram(this.prog.depth.program);
      gl.uniformMatrix4fv(this.prog.depth.uniforms.u_lightVP, false, lightVP);
      for (const ml of meshLayers) {
        if (ml.layer.castShadow === false) continue;
        const op = this.evalMaterial(store, comp, ml.layer, time).opacity * evalOpacity(ctx, comp, ml.layer, time);
        if (op < 0.05) continue;
        gl.uniformMatrix4fv(this.prog.depth.uniforms.u_model, false, ml.world);
        this.bindMeshAttribs(this.prog.depth.program, ml.mesh);
        gl.drawElements(gl.TRIANGLES, ml.mesh.indices.length, gl.UNSIGNED_INT, 0);
      }
      gl.colorMask(true, true, true, true);
    }
    // 不透明 pass
    scene.bind();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const ml of meshLayers) {
      const mat = this.evalMaterial(store, comp, ml.layer, time);
      mat.opacity *= evalOpacity(ctx, comp, ml.layer, time);
      if (mat.opacity < 0.99) continue;
      this.drawMeshPBR(scene, ml, camera, lights, mat, lightVP, shadowIndex);
    }
    // 透明 pass（自底向上）
    gl.depthMask(false);
    const adjustments = [];
    const screenLayers = [];
    for (let i = comp.layers.length - 1; i >= 0; i--) {
      const layer = comp.layers[i];
      const t = layer.motionBlur ? time : centerTime;
      if (!isLayerActive(layer, t)) continue;
      if (layer.type === 'null' || layer.type === 'camera' || layer.type === 'light' || layer.type === 'audio') continue;
      if (layer.type === 'adjustment') { adjustments.push({ layer, t }); continue; }
      if (layer.screenSpace) { screenLayers.push({ layer, t }); continue; }
      if (layer.type === 'solid3d' || layer.type === 'node') {
        const ml = meshLayers.find(m => m.layer === layer);
        if (ml) {
          const mat = this.evalMaterial(store, comp, layer, t);
          mat.opacity *= evalOpacity(ctx, comp, layer, t);
          if (mat.opacity < 0.99 && mat.opacity > 0.001) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            this.drawMeshPBR(scene, ml, camera, lights, mat, lightVP, shadowIndex);
            gl.disable(gl.BLEND);
          }
          continue;
        }
        // node 无网格则按 2D 内容处理
        if (layer.type === 'solid3d') continue;
      }
      if (layer.type === 'particle') {
        gl.enable(gl.DEPTH_TEST);
        this.drawParticles3D(scene, store, comp, layer, t, camera);
        continue;
      }
      // 2D 图层 → 内容纹理 → 空间中的平面
      let content = this.renderLayerContent(store, comp, layer, t, depth);
      if (!content) continue;
      content = this.applyMasks(store, comp, layer, t, content) || content;
      content = this.applyEffects(store, comp, layer, t, content) || content;
      const opacity = evalOpacity(ctx, comp, layer, t);
      if (opacity <= 0.001) continue;
      const worldM4 = evalWorldM4(ctx, comp, layer, t);
      const zWorld = m4point(worldM4, [0, 0, 0])[2];
      gl.enable(gl.DEPTH_TEST);
      this.drawLayerPlane(scene, content, comp, camera, zWorld, opacity, layer.blend);
    }
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // 景深
    let cur = scene;
    if (camera.aperture > 0 && camera.focus > 0 && camera.apertureScale > 0) {
      this.applyDOF(scene, camera, this.fbos.dof);
      cur = this.fbos.dof;
    }
    // 调整层后处理
    let other = this.fbos.sceneB;
    for (const { layer, t } of adjustments) {
      this.copyFBO(cur, this.fbos.contentA);
      const fx = this.applyEffects(store, comp, layer, t, this.fbos.contentA) || this.fbos.contentA;
      const maskTex = this.renderMaskTexture(store, comp, layer, t);
      const opacity = evalOpacity(ctx, comp, layer, t);
      this.compositeOnto(cur, other, fx, { mode: 0, opacity, maskTex: maskTex ? maskTex.color : null });
      const tmp = cur; cur = other; other = tmp;
    }
    // 屏幕空间图层：不受摄像机影响，按 comp 坐标 1:1 叠加在最上层
    for (const { layer, t } of screenLayers) {
      let content = this.renderLayerContent(store, comp, layer, t, depth);
      if (!content) continue;
      content = this.applyMasks(store, comp, layer, t, content) || content;
      content = this.applyEffects(store, comp, layer, t, content) || content;
      const opacity = evalOpacity(ctx, comp, layer, t);
      if (opacity <= 0.001) continue;
      let matteTex = null, matteMode = 0;
      this.compositeOnto(cur, other, content, { mode: BLEND_MODE_ID[layer.blend] ?? 0, opacity, matteTex, matteMode });
      const tmp = cur; cur = other; other = tmp;
    }
    this.copyFBO(cur, target);
  }

  // ================= 呈现 =================
  present(fbo, comp, view) {
    const gl = this.gl;
    const cw = this.canvas.width, ch = this.canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0.043, 0.043, 0.05, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const fit = Math.min(cw / comp.width, ch / comp.height);
    const z = fit * (view.zoom || 1);
    const w = comp.width * z, h = comp.height * z;
    const x = (cw - w) / 2 + (view.panX || 0);
    const y = (ch - h) / 2 - (view.panY || 0);
    gl.viewport(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    gl.useProgram(this.prog.quad.program);
    bindQuad(gl, this.prog.quad.program, this.quadBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fbo.color);
    gl.uniform1i(this.prog.quad.uniforms.u_tex, 0);
    gl.uniform1f(this.prog.quad.uniforms.u_flipY, 0);
    gl4(gl, this.prog.quad, 'u_tint', [1, 1, 1, 1]);
    gl.uniform1f(this.prog.quad.uniforms.u_opacity, 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

function gl4(gl, prog, name, v) {
  if (prog.uniforms[name]) gl.uniform4f(prog.uniforms[name], v[0], v[1], v[2], v[3]);
}
