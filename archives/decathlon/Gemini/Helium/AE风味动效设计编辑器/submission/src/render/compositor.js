// Full AE-style Recursive WebGL 2 Compositor + Unified 3D PBR / Shadows / DoF / Motion Blur Engine

import { m4, v3, clamp } from '../core/math.js';
import { hexToRgb } from '../core/color.js';
import { getCompById, getLayerById } from '../model/schema.js';
import {
  evalProp,
  evalLayerTransform,
  getLayerWorldMatrix,
  getActiveCameraState,
  getActiveLights,
  isLayerActiveAtTime,
} from '../anim/eval.js';
import { gatherFields } from '../geom/fields.js';
import { textToPolylines } from '../geom/font.js';
import { extrudePolylines, createPresetMesh, createEmptyMesh } from '../geom/extrude.js';
import { applyMeshDeformations } from '../geom/deform.js';
import { evaluateNodeGraph, getGraphVersion } from '../geom/nodes.js';
import { evaluateParticlesAtTime } from '../sim/particles.js';
import { rasterizeLayer2D, rasterizeLayerMasks, evaluateShapePolylines } from './layer2d.js';
import { getEnvironmentTexture } from './ibl.js';
import {
  FULLSCREEN_VERT,
  SHADOW_VERT, SHADOW_FRAG,
  PBR_VERT, PBR_FRAG,
  PLANE3D_VERT, PLANE3D_FRAG,
  PARTICLE_VERT, PARTICLE_FRAG,
  TRAIL_VERT, TRAIL_FRAG,
  COPY_FRAG, BLUR_FRAG,
  GLOW_EXTRACT_FRAG, GLOW_COMBINE_FRAG,
  SHADOW_FX_FRAG, HSL_FRAG,
  MASK_MATTE_FRAG, BLEND_FRAG,
  DOF_FRAG, ACCUM_FRAG, TONEMAP_FRAG,
} from './shaders.js';

const BLEND_MODE_IDX = { normal: 0, add: 1, screen: 2, multiply: 3, overlay: 4 };
const MATTE_MODE_IDX = { none: 0, alpha: 1, alphaInverted: 2, luma: 3, lumaInverted: 4 };
const PATTERN_IDX = { none: 0, brushed: 1, hammered: 2, grid: 3 };

export class Compositor {
  constructor(glManager) {
    this.glm = glManager;
    this.gl = glManager.gl;
    this._initPrograms();
    this._initBuffers();
    this.shadowMap = glManager.createShadowMap(2048);

    // Caches
    this._baseMeshCache = new Map();     // layerId -> { sig, mesh }
    this._deformedMeshCache = new Map(); // `${layerId}@${tick}` -> { sig, mesh }
    this._gpuMeshPool = new Map();       // layerId -> { sig, gpu }
    this._layerTexPool = new Map();      // layerId -> WebGLTexture
    this._lastSceneData = {
      cam: null,
      meshes: new Map(), // layerId -> { mesh, worldMat, layer }
      time: 0,
      compId: null,
    };
  }

  _initPrograms() {
    const g = this.glm;
    this.pShadow = g.getProgram('shadow', SHADOW_VERT, SHADOW_FRAG);
    this.pPBR = g.getProgram('pbr', PBR_VERT, PBR_FRAG);
    this.pPlane3D = g.getProgram('plane3d', PLANE3D_VERT, PLANE3D_FRAG);
    this.pParticle = g.getProgram('particle', PARTICLE_VERT, PARTICLE_FRAG);
    this.pTrail = g.getProgram('trail', TRAIL_VERT, TRAIL_FRAG);
    this.pCopy = g.getProgram('copy', FULLSCREEN_VERT, COPY_FRAG);
    this.pBlur = g.getProgram('blur', FULLSCREEN_VERT, BLUR_FRAG);
    this.pGlowExtract = g.getProgram('glowExtract', FULLSCREEN_VERT, GLOW_EXTRACT_FRAG);
    this.pGlowCombine = g.getProgram('glowCombine', FULLSCREEN_VERT, GLOW_COMBINE_FRAG);
    this.pShadowFX = g.getProgram('shadowFX', FULLSCREEN_VERT, SHADOW_FX_FRAG);
    this.pHSL = g.getProgram('hsl', FULLSCREEN_VERT, HSL_FRAG);
    this.pMaskMatte = g.getProgram('maskMatte', FULLSCREEN_VERT, MASK_MATTE_FRAG);
    this.pBlend = g.getProgram('blend', FULLSCREEN_VERT, BLEND_FRAG);
    this.pDoF = g.getProgram('dof', FULLSCREEN_VERT, DOF_FRAG);
    this.pAccum = g.getProgram('accum', FULLSCREEN_VERT, ACCUM_FRAG);
    this.pTonemap = g.getProgram('tonemap', FULLSCREEN_VERT, TONEMAP_FRAG);
  }

  _initBuffers() {
    const gl = this.gl;
    // Unit quad for 3D plane (centered, width=1, height=1, Y-up)
    this.planeVAO = gl.createVertexArray();
    gl.bindVertexArray(this.planeVAO);
    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -0.5, -0.5, 0, 0,
       0.5, -0.5, 1, 0,
      -0.5,  0.5, 0, 1,
       0.5,  0.5, 1, 1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    // Instanced particle billboard VAO
    this.particleVAO = gl.createVertexArray();
    gl.bindVertexArray(this.particleVAO);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.pCenterBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pCenterBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    this.pSizeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pSizeBuf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    this.pColorBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColorBuf);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    // Dynamic ribbon trail VAO
    this.trailVAO = gl.createVertexArray();
    gl.bindVertexArray(this.trailVAO);
    this.trailPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailPosBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.trailColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailColBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  invalidateAllCaches() {
    this._baseMeshCache.clear();
    this._deformedMeshCache.clear();
    // Keep _gpuMeshPool entries alive so _getGPUMesh reuses existing VAOs/VBOs via bufferData()
    // when mesh references change (prevents GPU buffer leaks during live pin/slider dragging!).
    for (const entry of this._gpuMeshPool.values()) {
      entry.mesh = null;
    }
  }

  // Evaluate live base (pre-deformed) mesh for a solid3d layer or node reference
  resolveBaseMesh(project, comp, layer, time, nodeResult = null) {
    if (!layer?.solid3dData) return createEmptyMesh();
    const sd = layer.solid3dData;
    const src = sd.source || {};
    const ext = sd.extrude || {};
    const depth = evalProp(comp, layer, 'solid3dData.extrude.depth', ext.depth, time);
    const bevelSize = evalProp(comp, layer, 'solid3dData.extrude.bevelSize', ext.bevelSize, time);
    const bevelThickness = evalProp(comp, layer, 'solid3dData.extrude.bevelThickness', ext.bevelThickness, time);
    const bevelSegments = ext.bevelSegments ?? 2;
    const subdivide = ext.subdivide ?? 0;

    if (src.kind === 'node' && src.nodeId) {
      const nr = nodeResult || evaluateNodeGraph(comp.nodeGraph, project, comp, time);
      const out = nr.outputs.get(src.nodeId);
      const geo = out?.geo || (out ? Object.values(out).find((v) => v && v.positions) : null);
      if (geo && geo.positions) return geo;
      // If node (or encapsulated group) outputs path, extrude it directly!
      const pathVal = out?.path || (out ? Object.values(out).find((v) => Array.isArray(v) && v[0]?.pts) : null);
      if (pathVal) {
        return extrudePolylines(pathVal, { depth, bevelSize, bevelThickness, bevelSegments, subdivide });
      }
      return createEmptyMesh();
    }

    let sig = `${src.kind}|${src.preset}|${(src.size || []).join(',')}|${src.refId}|${src.text}|${src.fontId}|${src.fontSize}|${depth.toFixed(2)}|${bevelSize.toFixed(2)}|${bevelThickness.toFixed(2)}|${bevelSegments}|${subdivide}`;
    if (src.kind === 'textLayer' && src.refId) {
      const tl = getLayerById(comp, src.refId);
      if (tl?.type === 'text') {
        const fs = evalProp(comp, tl, 'textData.fontSize', tl.textData.fontSize, time);
        const lh = evalProp(comp, tl, 'textData.lineHeight', tl.textData.lineHeight, time);
        const tr = evalProp(comp, tl, 'textData.tracking', tl.textData.tracking, time);
        sig += `|LTXT:${tl.textData.text}|${tl.textData.fontId}|${fs.toFixed(1)}|${lh.toFixed(2)}|${tr.toFixed(1)}|${tl.textData.align}`;
      }
    } else if (src.kind === 'shapeLayer' && src.refId) {
      const sl = getLayerById(comp, src.refId);
      if (sl?.type === 'shape') {
        sig += `|LSHP:${Math.round(time * 30)}:${JSON.stringify(sl.shapeData.operators?.map((o) => o.mode || o.type))}`;
      }
    }

    const cached = this._baseMeshCache.get(layer.id);
    if (cached && cached.sig === sig) return cached.mesh;

    let mesh = createEmptyMesh();
    if (src.kind === 'preset') {
      mesh = createPresetMesh(src.preset || 'box', src.size || [240, 240, 80]);
    } else if (src.kind === 'text') {
      const polys = textToPolylines(src.text || '铭', src.fontId || 'noto-serif-sc-black', src.fontSize || 460, {
        centerBounds: true, clean: true, curveSegments: 5,
      });
      mesh = extrudePolylines(polys, { depth, bevelSize, bevelThickness, bevelSegments, subdivide });
    } else if (src.kind === 'textLayer' && src.refId) {
      const tl = getLayerById(comp, src.refId);
      if (tl?.type === 'text') {
        const fs = evalProp(comp, tl, 'textData.fontSize', tl.textData.fontSize, time);
        const lh = evalProp(comp, tl, 'textData.lineHeight', tl.textData.lineHeight, time);
        const tr = evalProp(comp, tl, 'textData.tracking', tl.textData.tracking, time);
        const polys = textToPolylines(tl.textData.text || '', tl.textData.fontId || 'noto-serif-sc-black', fs, {
          lineHeight: lh, tracking: tr, align: tl.textData.align || 'center', centerBounds: true, clean: true, curveSegments: 5,
        });
        mesh = extrudePolylines(polys, { depth, bevelSize, bevelThickness, bevelSegments, subdivide });
      }
    } else if (src.kind === 'shapeLayer' && src.refId) {
      const sl = getLayerById(comp, src.refId);
      if (sl?.type === 'shape') {
        const polys = evaluateShapePolylines(comp, sl, time, project?.nodeGroups || null);
        mesh = extrudePolylines(polys, { depth, bevelSize, bevelThickness, bevelSegments, subdivide });
      }
    }

    this._baseMeshCache.set(layer.id, { sig, mesh });
    return mesh;
  }

  // Evaluate deformed world-ready mesh for a solid3d layer at time `t`
  resolveDeformedMesh(project, comp, layer, time, nodeResult = null) {
    const base = this.resolveBaseMesh(project, comp, layer, time, nodeResult);
    if (!base || base.positions.length === 0) return base;
    const def = layer.solid3dData?.deform;
    if (!def) return base;

    const wm = getLayerWorldMatrix(comp, layer, time);
    const bend = evalProp(comp, layer, 'solid3dData.deform.bend', def.bend, time);
    const twist = evalProp(comp, layer, 'solid3dData.deform.twist', def.twist, time);
    const fieldStrength = evalProp(comp, layer, 'solid3dData.deform.fieldStrength', def.fieldStrength, time);
    const fields = def.fieldIds?.length ? gatherFields(comp, def.fieldIds, time) : [];

    const pinsEval = (def.pins || []).map((p, idx) => {
      const curPos = p.position ? evalProp(comp, layer, `solid3dData.deform.pins.${idx}.position`, p.position, time) : p.restPos;
      const curRot = p.rotation ? evalProp(comp, layer, `solid3dData.deform.pins.${idx}.rotation`, p.rotation, time) : 0;
      const curScale = p.scale ? evalProp(comp, layer, `solid3dData.deform.pins.${idx}.scale`, p.scale, time) : 100;
      const moved =
        Math.hypot((curPos[0] ?? 0) - p.restPos[0], (curPos[1] ?? 0) - p.restPos[1], (curPos[2] ?? 0) - p.restPos[2]) > 0.1 ||
        Math.abs(curRot) > 0.1 ||
        Math.abs(curScale - 100) > 0.1;
      return {
        enabled: p.enabled !== false,
        restPos: p.restPos,
        curPos,
        curRot,
        curScale,
        radius: p.radius ?? 220,
        active: moved,
      };
    });

    let dentEval = null;
    if (def.dent?.enabled) {
      dentEval = {
        enabled: true,
        center: evalProp(comp, layer, 'solid3dData.deform.dent.center', def.dent.center, time),
        radius: evalProp(comp, layer, 'solid3dData.deform.dent.radius', def.dent.radius, time),
        depth: evalProp(comp, layer, 'solid3dData.deform.dent.depth', def.dent.depth, time),
        ripple: evalProp(comp, layer, 'solid3dData.deform.dent.ripple', def.dent.ripple, time),
      };
    }

    const res = applyMeshDeformations(base, {
      bend,
      bendAxis: def.bendAxis || 'y',
      twist,
      twistAxis: def.twistAxis || 'y',
      pins: pinsEval,
      dent: dentEval,
      fields,
      fieldStrength,
      worldMat: wm,
      time,
    });
    return res;
  }

  // Cached per-frame deformed mesh lookup (massive speedup for particle triangle collision & MB!)
  resolveDeformedMeshCached(project, comp, layer, time, nodeResult = null) {
    const tick = Math.round(time * 60);
    const gv = getGraphVersion();
    const key = `${layer.id}@${tick}@${gv}`;
    const hit = this._deformedMeshCache.get(key);
    if (hit) return hit;
    const mesh = this.resolveDeformedMesh(project, comp, layer, tick / 60, nodeResult);
    if (this._deformedMeshCache.size > 240) this._deformedMeshCache.clear();
    this._deformedMeshCache.set(key, mesh);
    return mesh;
  }

  _getGPUMesh(layerId, mesh) {
    const cached = this._gpuMeshPool.get(layerId);
    if (cached && cached.mesh === mesh && cached.count === mesh.indices.length) return cached.gpu;
    const gpu = this.glm.uploadMeshBuffers(mesh, cached?.gpu || null);
    this._gpuMeshPool.set(layerId, { mesh, count: mesh.indices.length, gpu });
    return gpu;
  }

  _uploadLayerCanvas(key, canvas) {
    const oldTex = this._layerTexPool.get(key) || null;
    const tex = this.glm.uploadCanvasTexture(oldTex, canvas);
    this._layerTexPool.set(key, tex);
    return tex;
  }

  // Apply ordered effect stack onto `inputRT` (returns resulting RT!)
  _applyEffectStack(comp, layer, time, inputRT, w, h, tagPrefix) {
    const gl = this.gl;
    const effects = layer.effects || [];
    if (!effects.some((e) => e.enabled !== false)) return inputRT;

    let current = inputRT;
    const rtA = this.glm.getNamedRT(`${tagPrefix}_fxA`, w, h, { hdr: true });
    const rtB = this.glm.getNamedRT(`${tagPrefix}_fxB`, w, h, { hdr: true });
    const rtBlurTmp = this.glm.getNamedRT(`${tagPrefix}_fxBlurTmp`, w, h, { hdr: true });
    const rtBlurRes = this.glm.getNamedRT(`${tagPrefix}_fxBlurRes`, w, h, { hdr: true });
    let flip = false;
    const nextRT = () => { flip = !flip; return flip ? rtA : rtB; };
    const scaleFactor = w / Math.max(1, comp.width);

    const runBlur = (srcRT, radiusPx, dstRT) => {
      const r = Math.max(0, radiusPx * scaleFactor);
      // H pass
      this.glm.bindRT(rtBlurTmp);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.pBlur.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcRT.tex);
      gl.uniform1i(this.pBlur.loc('uTex'), 0);
      gl.uniform2f(this.pBlur.loc('uDir'), 1 / w, 0);
      gl.uniform1f(this.pBlur.loc('uRadius'), r);
      this.glm.drawQuad();
      // V pass
      this.glm.bindRT(dstRT);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, rtBlurTmp.tex);
      gl.uniform2f(this.pBlur.loc('uDir'), 0, 1 / h);
      gl.uniform1f(this.pBlur.loc('uRadius'), r);
      this.glm.drawQuad();
    };

    for (let i = 0; i < effects.length; i++) {
      const fx = effects[i];
      if (fx.enabled === false) continue;
      const dst = nextRT();
      if (fx.type === 'blur') {
        const radius = evalProp(comp, layer, `effects.${i}.params.radius`, fx.params.radius, time);
        runBlur(current, radius, dst);
        current = dst;
      } else if (fx.type === 'glow') {
        const thr = evalProp(comp, layer, `effects.${i}.params.threshold`, fx.params.threshold, time);
        const radius = evalProp(comp, layer, `effects.${i}.params.radius`, fx.params.radius, time);
        const intensity = evalProp(comp, layer, `effects.${i}.params.intensity`, fx.params.intensity, time);
        const tintHex = evalProp(comp, layer, `effects.${i}.params.colorTint`, fx.params.colorTint, time);
        const tint = hexToRgb(tintHex);
        // Extract brights
        const rtGlow = this.glm.getNamedRT(`${tagPrefix}_fxGlow`, w, h, { hdr: true });
        this.glm.bindRT(rtGlow);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(this.pGlowExtract.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.tex);
        gl.uniform1i(this.pGlowExtract.loc('uTex'), 0);
        gl.uniform1f(this.pGlowExtract.loc('uThreshold'), thr);
        gl.uniform3f(this.pGlowExtract.loc('uTint'), tint[0], tint[1], tint[2]);
        this.glm.drawQuad();
        // Blur brights (2 iterations for lush soft bloom halo!)
        runBlur(rtGlow, radius, rtBlurRes);
        runBlur(rtBlurRes, radius * 0.55, rtGlow);
        // Combine back (extends past layer bounds!)
        this.glm.bindRT(dst);
        gl.useProgram(this.pGlowCombine.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.tex);
        gl.uniform1i(this.pGlowCombine.loc('uBase'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, rtGlow.tex);
        gl.uniform1i(this.pGlowCombine.loc('uGlow'), 1);
        gl.uniform1f(this.pGlowCombine.loc('uIntensity'), intensity);
        this.glm.drawQuad();
        current = dst;
      } else if (fx.type === 'dropShadow') {
        const col = hexToRgb(evalProp(comp, layer, `effects.${i}.params.color`, fx.params.color, time));
        const op = clamp(evalProp(comp, layer, `effects.${i}.params.opacity`, fx.params.opacity, time) / 100, 0, 1);
        const offX = evalProp(comp, layer, `effects.${i}.params.offsetX`, fx.params.offsetX, time);
        const offY = evalProp(comp, layer, `effects.${i}.params.offsetY`, fx.params.offsetY, time);
        const blur = evalProp(comp, layer, `effects.${i}.params.blur`, fx.params.blur, time);
        runBlur(current, blur, rtBlurRes);
        this.glm.bindRT(dst);
        gl.disable(gl.BLEND);
        gl.useProgram(this.pShadowFX.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.tex);
        gl.uniform1i(this.pShadowFX.loc('uBase'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, rtBlurRes.tex);
        gl.uniform1i(this.pShadowFX.loc('uBlurred'), 1);
        gl.uniform2f(this.pShadowFX.loc('uOffsetUV'), offX / comp.width, offY / comp.height);
        gl.uniform3f(this.pShadowFX.loc('uShadowColor'), col[0], col[1], col[2]);
        gl.uniform1f(this.pShadowFX.loc('uShadowOpacity'), op);
        this.glm.drawQuad();
        current = dst;
      } else if (fx.type === 'hsl') {
        const hue = evalProp(comp, layer, `effects.${i}.params.hue`, fx.params.hue, time);
        const sat = evalProp(comp, layer, `effects.${i}.params.saturation`, fx.params.saturation, time);
        const light = evalProp(comp, layer, `effects.${i}.params.lightness`, fx.params.lightness, time);
        this.glm.bindRT(dst);
        gl.disable(gl.BLEND);
        gl.useProgram(this.pHSL.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.tex);
        gl.uniform1i(this.pHSL.loc('uTex'), 0);
        gl.uniform1f(this.pHSL.loc('uHueShift'), hue);
        gl.uniform1f(this.pHSL.loc('uSatShift'), sat);
        gl.uniform1f(this.pHSL.loc('uLightShift'), light);
        this.glm.drawQuad();
        current = dst;
      }
    }
    return current;
  }

  _blendOnto(dstRT, srcTex, outRT, mode, opacity, maskTex = null) {
    const gl = this.gl;
    this.glm.bindRT(outRT);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.pBlend.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, dstRT.tex);
    gl.uniform1i(this.pBlend.loc('uDst'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this.pBlend.loc('uSrc'), 1);
    gl.uniform1i(this.pBlend.loc('uBlendMode'), BLEND_MODE_IDX[mode] ?? 0);
    gl.uniform1f(this.pBlend.loc('uOpacity'), opacity);
    gl.uniform1i(this.pBlend.loc('uUseMask'), maskTex ? 1 : 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, maskTex || this.glm.whiteTex);
    gl.uniform1i(this.pBlend.loc('uMaskTex'), 2);
    this.glm.drawQuad();
  }

  // Render the unified 3D pass (3D solids, 3D planes, particles & trails) sharing ONE depth buffer + Shadow Map + DoF!
  _render3DScene(project, comp, layers3D, time, w, h, tagPrefix, recordSceneData, nodeResult) {
    const gl = this.gl;
    const cam = getActiveCameraState(comp, time);
    const lights = getActiveLights(comp, time);
    // Default soft key light if user didn't add any lights
    const activeLights = lights.length > 0 ? lights.slice(0, 6) : [{
      type: 'directional',
      pos: [520, 740, 720],
      target: [0, 0, 0],
      dir: v3.norm([520, 740, 720]),
      color: '#fff4e0',
      intensity: 2.3,
      castShadow: true,
      shadowBias: 0.0025,
      decay: 800,
    }];

    // Prepare meshes for all active solid3d layers
    const solidItems = [];
    const meshLookup = new Map();
    for (const l of layers3D) {
      if (l.type === 'solid3d') {
        const mesh = this.resolveDeformedMesh(project, comp, l, time, nodeResult);
        if (!mesh || mesh.indices.length === 0) continue;
        const wm = getLayerWorldMatrix(comp, l, time);
        const gpu = this._getGPUMesh(l.id, mesh);
        const tr = evalLayerTransform(comp, l, time);
        solidItems.push({ layer: l, mesh, gpu, wm, tr });
        meshLookup.set(l.id, { mesh, wm, layer: l });
        if (recordSceneData) {
          this._lastSceneData.meshes.set(l.id, { mesh, worldMat: wm, layer: l });
        }
      }
    }

    // Determine shadow-casting light (prefer explicit castShadow directional light)
    let shadowLightIdx = activeLights.findIndex((l) => l.castShadow && l.type === 'directional');
    if (shadowLightIdx < 0) shadowLightIdx = activeLights.findIndex((l) => l.castShadow);
    let lightVP = m4.identity();
    if (shadowLightIdx >= 0) {
      const sl = activeLights[shadowLightIdx];
      const lEye = sl.type === 'directional' ? v3.scale(sl.dir, 1450) : sl.pos;
      const lView = m4.lookAt(lEye, sl.target || [0, 0, 0], [0, 1, 0]);
      const lProj = sl.type === 'directional'
        ? m4.ortho(-860, 860, -680, 680, 200, 3200)
        : m4.perspective(90, 1, 80, 2600);
      lightVP = m4.mul(lProj, lView);

      // 1. Render Shadow Depth Pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMap.fbo);
      gl.viewport(0, 0, this.shadowMap.size, this.shadowMap.size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.pShadow.program);
      for (const item of solidItems) {
        if (!item.layer.solid3dData.castShadow) continue;
        const mvp = m4.mul(lightVP, item.wm);
        gl.uniformMatrix4fv(this.pShadow.loc('uLightMVP'), false, mvp);
        gl.bindVertexArray(item.gpu.vao);
        gl.drawElements(gl.TRIANGLES, item.gpu.count, gl.UNSIGNED_INT, 0);
      }
      gl.bindVertexArray(null);
    }

    // 2. Render Main 3D HDR + DepthTexture Scene
    const sceneRT = this.glm.getNamedRT(`${tagPrefix}_scene3d`, w, h, { hdr: true, depthTexture: true });
    this.glm.bindRT(sceneRT);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const envTex = getEnvironmentTexture(this.glm, comp.envPreset || 'forge');

    // Render opaque solids first, translucent solids second
    const opaqueSolids = [];
    const transSolids = [];
    for (const item of solidItems) {
      const mat = item.layer.solid3dData.material;
      const matOp = evalProp(comp, item.layer, 'solid3dData.material.opacity', mat.opacity, time);
      const totalOp = matOp * item.tr.opacity;
      if (totalOp <= 0.002) continue;
      item.totalOpacity = totalOp;
      if (totalOp < 0.99) transSolids.push(item);
      else opaqueSolids.push(item);
    }

    const drawSolid = (item) => {
      const l = item.layer;
      const mat = l.solid3dData.material;
      const baseCol = hexToRgb(evalProp(comp, l, 'solid3dData.material.baseColor', mat.baseColor, time));
      const metal = evalProp(comp, l, 'solid3dData.material.metallic', mat.metallic, time);
      const rough = evalProp(comp, l, 'solid3dData.material.roughness', mat.roughness, time);
      const emCol = hexToRgb(evalProp(comp, l, 'solid3dData.material.emissiveColor', mat.emissiveColor, time));
      const emInt = evalProp(comp, l, 'solid3dData.material.emissiveIntensity', mat.emissiveIntensity, time);
      const heat = evalProp(comp, l, 'solid3dData.material.heatAmount', mat.heatAmount, time);
      const wire = evalProp(comp, l, 'solid3dData.wireframeOverlay', l.solid3dData.wireframeOverlay, time);
      const dentCenter = l.solid3dData.deform?.dent?.center
        ? evalProp(comp, l, 'solid3dData.deform.dent.center', l.solid3dData.deform.dent.center, time)
        : [0, 0, 0];
      const dentRad = l.solid3dData.deform?.dent?.radius
        ? evalProp(comp, l, 'solid3dData.deform.dent.radius', l.solid3dData.deform.dent.radius, time)
        : 280;

      gl.useProgram(this.pPBR.program);
      gl.uniformMatrix4fv(this.pPBR.loc('uModel'), false, item.wm);
      gl.uniformMatrix4fv(this.pPBR.loc('uViewProj'), false, cam.vp);
      gl.uniformMatrix3fv(this.pPBR.loc('uNormalMat'), false, m4.normalMatrix3(item.wm));
      gl.uniformMatrix4fv(this.pPBR.loc('uLightVP'), false, lightVP);

      gl.uniform3f(this.pPBR.loc('uCamPos'), cam.eye[0], cam.eye[1], cam.eye[2]);
      gl.uniform3f(this.pPBR.loc('uBaseColor'), baseCol[0], baseCol[1], baseCol[2]);
      gl.uniform1f(this.pPBR.loc('uMetallic'), metal);
      gl.uniform1f(this.pPBR.loc('uRoughness'), rough);
      gl.uniform3f(this.pPBR.loc('uEmissiveColor'), emCol[0], emCol[1], emCol[2]);
      gl.uniform1f(this.pPBR.loc('uEmissiveIntensity'), emInt);
      gl.uniform1f(this.pPBR.loc('uHeatAmount'), heat);
      gl.uniform3f(this.pPBR.loc('uHeatCenter'), dentCenter[0], dentCenter[1], dentCenter[2]);
      gl.uniform1f(this.pPBR.loc('uHeatRadius'), Math.max(120, dentRad * 1.45));
      gl.uniform1f(this.pPBR.loc('uOpacity'), item.totalOpacity);
      gl.uniform1f(this.pPBR.loc('uReceiveShadow'), l.solid3dData.receiveShadow ? 1.0 : 0.0);
      gl.uniform1f(this.pPBR.loc('uWireframeOverlay'), wire);
      gl.uniform1i(this.pPBR.loc('uSurfacePattern'), PATTERN_IDX[mat.surfacePattern] ?? 0);
      gl.uniform1f(this.pPBR.loc('uTime'), time);

      gl.uniform1i(this.pPBR.loc('uLightCount'), activeLights.length);
      for (let i = 0; i < activeLights.length; i++) {
        const lt = activeLights[i];
        const lc = hexToRgb(lt.color);
        gl.uniform1i(this.pPBR.loc(`uLightTypes[${i}]`), lt.type === 'point' ? 1 : 0);
        const pd = lt.type === 'point' ? lt.pos : lt.dir;
        gl.uniform3f(this.pPBR.loc(`uLightPosDir[${i}]`), pd[0], pd[1], pd[2]);
        gl.uniform3f(this.pPBR.loc(`uLightColor[${i}]`), lc[0], lc[1], lc[2]);
        gl.uniform1f(this.pPBR.loc(`uLightIntensity[${i}]`), lt.intensity);
        gl.uniform1f(this.pPBR.loc(`uLightDecay[${i}]`), lt.decay || 650);
      }
      gl.uniform1i(this.pPBR.loc('uShadowLightIdx'), shadowLightIdx);
      gl.uniform1f(this.pPBR.loc('uShadowBias'), activeLights[shadowLightIdx]?.shadowBias ?? 0.0025);
      gl.uniform1f(this.pPBR.loc('uEnvIntensity'), comp.envIntensity ?? 1.0);
      gl.uniform1f(this.pPBR.loc('uShadowTexelSize'), 1 / this.shadowMap.size);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, envTex);
      gl.uniform1i(this.pPBR.loc('uEnvMap'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowMap.depthTex);
      gl.uniform1i(this.pPBR.loc('uShadowMap'), 1);

      gl.bindVertexArray(item.gpu.vao);
      gl.drawElements(gl.TRIANGLES, item.gpu.count, gl.UNSIGNED_INT, 0);
    };

    for (const item of opaqueSolids) drawSolid(item);

    // 3. Render 3D Planes (shape / text / precomp layers with is3D=true) sharing the SAME depth buffer!
    // Apply layer masks onto 3D planes, respect blend modes (normal vs add/screen), and discard holes so they never occlude behind!
    const planes3D = layers3D.filter((l) => l.type === 'shape' || l.type === 'text' || l.type === 'precomp');
    const opaquePlanes = planes3D.filter((l) => (l.blendMode || 'normal') === 'normal');
    const blendPlanes = planes3D.filter((l) => (l.blendMode || 'normal') !== 'normal');

    const drawPlane3D = (l, isBlendPass) => {
      const tr = evalLayerTransform(comp, l, time);
      if (tr.opacity <= 0.002) return;
      const wm = getLayerWorldMatrix(comp, l, time);
      let tex = null;
      let planeW = 1024, planeH = 1024;
      if (l.type === 'precomp') {
        const subComp = getCompById(project, l.precompData?.compId);
        if (!subComp) return;
        const subT = this._evalPrecompTime(comp, l, time);
        const subRT = this._renderComp(project, subComp, subT, Math.min(w, subComp.width), Math.min(h, subComp.height), `${tagPrefix}_pc3d_${l.id}`, false);
        tex = subRT.tex;
        planeW = subComp.width;
        planeH = subComp.height;
      } else {
        const c = rasterizeLayer2D(comp, l, time, { localPlane: true, planeW, planeH, renderScale: 1, nodeGroups: project?.nodeGroups || null });
        // Composite layer masks if present on this 3D plane
        if (l.masks?.some((m) => m.enabled !== false)) {
          const mc = rasterizeLayerMasks(comp, l, time, planeW / Math.max(1, comp.width));
          if (mc) {
            const ctx = c.getContext('2d');
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalCompositeOperation = 'destination-in';
            ctx.drawImage(mc, 0, 0, planeW, planeH);
            ctx.restore();
          }
        }
        tex = this._uploadLayerCanvas(`${l.id}:3dplane`, c);
      }
      if (isBlendPass) {
        gl.depthMask(false);
        const bm = l.blendMode || 'add';
        if (bm === 'add') gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        else if (bm === 'screen') gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.depthMask(true);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      const scaleMat = m4.scale(planeW, planeH, 1);
      const mvp = m4.mul(cam.vp, m4.mul(wm, scaleMat));
      gl.useProgram(this.pPlane3D.program);
      gl.uniformMatrix4fv(this.pPlane3D.loc('uMVP'), false, mvp);
      gl.uniform1f(this.pPlane3D.loc('uOpacity'), tr.opacity);
      gl.uniform1f(this.pPlane3D.loc('uAlphaTest'), isBlendPass ? 0.005 : 0.04);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.pPlane3D.loc('uTex'), 0);
      gl.bindVertexArray(this.planeVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    };

    for (const l of opaquePlanes) drawPlane3D(l, false);
    for (const l of blendPlanes) drawPlane3D(l, true);
    gl.depthMask(true);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Translucent 3D solids (sorted back-to-front by center distance)
    if (transSolids.length > 0) {
      transSolids.sort((a, b) => {
        const da = v3.dist(cam.eye, m4.transformPoint(a.wm, a.mesh.bounds.center));
        const db = v3.dist(cam.eye, m4.transformPoint(b.wm, b.mesh.bounds.center));
        return db - da;
      });
      gl.depthMask(false);
      for (const item of transSolids) drawSolid(item);
      gl.depthMask(true);
    }

    // 4. Particles & 3D Ribbon Trails (depth-tested against ALL 3D solids & planes!)
    const particleLayers = layers3D.filter((l) => l.type === 'particle');
    if (particleLayers.length > 0) {
      const camRight = [cam.view[0], cam.view[4], cam.view[8]];
      const camUp = [cam.view[1], cam.view[5], cam.view[9]];

      const meshProvider = (emitterOrCol, simT) => {
        if (emitterOrCol.sourceNodeId) {
          const nr = evaluateNodeGraph(comp.nodeGraph, project, comp, simT);
          const out = nr.outputs.get(emitterOrCol.sourceNodeId);
          return out?.geo || (out ? Object.values(out).find((v) => v && v.positions) : null) || null;
        }
        const lid = emitterOrCol.sourceLayerId || emitterOrCol.layerId;
        if (!lid) return null;
        const sl = getLayerById(comp, lid);
        if (sl?.type === 'solid3d') {
          return this.resolveDeformedMeshCached(project, comp, sl, simT);
        }
        return null;
      };
      const curveProvider = (emitter, simT) => {
        if (!emitter.sourceLayerId) return null;
        const sl = getLayerById(comp, emitter.sourceLayerId);
        if (sl?.type === 'shape') return evaluateShapePolylines(comp, sl, simT, project?.nodeGroups || null);
        if (sl?.type === 'text') {
          const fs = evalProp(comp, sl, 'textData.fontSize', sl.textData.fontSize, simT);
          return textToPolylines(sl.textData.text, sl.textData.fontId, fs, { centerBounds: true, clean: false });
        }
        return null;
      };

      const gVer = getGraphVersion();
      for (const pl of particleLayers) {
        // Include linked source/collider/field state in sim cache key so edits regenerate deterministically!
        const emKey = (pl.particleData.emitters || [])
          .map((e) => {
            const sl = e.sourceLayerId ? getLayerById(comp, e.sourceLayerId) : null;
            return sl ? `${sl.id}:${sl.solid3dData?.source?.text || sl.solid3dData?.source?.preset || sl.textData?.text || sl.shapeData?.items?.length || ''}` : (e.sourceNodeId || '');
          })
          .join(',');
        const colKey = (pl.particleData.collisions || [])
          .map((c) => {
            const sl = c.layerId ? getLayerById(comp, c.layerId) : null;
            return sl ? `${sl.id}:${sl.solid3dData?.source?.text || sl.solid3dData?.source?.preset || ''}` : '';
          })
          .join(',');
        const fldKey = (pl.particleData.fieldIds || [])
          .map((fid) => {
            const fl = getLayerById(comp, fid);
            return fl?.fieldData ? `${fl.id}:${fl.fieldData.fieldType}:${fl.fieldData.strength?.value}:${fl.fieldData.radius?.value}:${(fl.transform?.position?.value || []).join(',')}` : '';
          })
          .join(',');
        const srcKey = `${emKey}|c:${colKey}|f:${fldKey}|gv:${gVer}`;

        const particles = evaluateParticlesAtTime(comp, pl, time, meshProvider, curveProvider, srcKey);
        if (particles.length === 0) continue;

        const tr = evalLayerTransform(comp, pl, time);
        const pd = pl.particleData;
        const isAdd = (pd.render?.blendMode || 'add') === 'add';

        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        if (isAdd) {
          gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }

        // Ribbon Trails (camera-facing extruded line strips!)
        if (pd.trail?.enabled) {
          const trailPos = [];
          const trailCol = [];
          const tColBase = hexToRgb(pd.trail.color || '#ff942e');
          const tWidth = pd.trail.width ?? 4;
          const tFade = pd.trail.fade ?? 0.85;
          for (const p of particles) {
            const pts = p.trail;
            if (!pts || pts.length < 2) continue;
            for (let i = 0; i < pts.length - 1; i++) {
              const a = pts[i], b = pts[i + 1];
              const dir = v3.sub(b, a);
              if (v3.lenSq(dir) < 1e-4) continue;
              const toCam = v3.sub(cam.eye, a);
              const side = v3.norm(v3.cross(dir, toCam));
              const f0 = 1 - i / pts.length;
              const f1 = 1 - (i + 1) / pts.length;
              const w0 = tWidth * f0 * 0.5;
              const w1 = tWidth * f1 * 0.5;
              const a0 = p.alpha * tr.opacity * Math.pow(f0, 1.2) * tFade;
              const a1 = p.alpha * tr.opacity * Math.pow(f1, 1.2) * tFade;
              const c0 = [p.color[0] * 0.7 + tColBase[0] * 0.3, p.color[1] * 0.7 + tColBase[1] * 0.3, p.color[2] * 0.7 + tColBase[2] * 0.3, a0];
              const c1 = [tColBase[0], tColBase[1], tColBase[2], a1];

              const p0L = [a[0] - side[0] * w0, a[1] - side[1] * w0, a[2] - side[2] * w0];
              const p0R = [a[0] + side[0] * w0, a[1] + side[1] * w0, a[2] + side[2] * w0];
              const p1L = [b[0] - side[0] * w1, b[1] - side[1] * w1, b[2] - side[2] * w1];
              const p1R = [b[0] + side[0] * w1, b[1] + side[1] * w1, b[2] + side[2] * w1];
              trailPos.push(...p0L, ...p0R, ...p1R, ...p0L, ...p1R, ...p1L);
              trailCol.push(...c0, ...c0, ...c1, ...c0, ...c1, ...c1);
            }
          }
          if (trailPos.length > 0) {
            gl.useProgram(this.pTrail.program);
            gl.uniformMatrix4fv(this.pTrail.loc('uViewProj'), false, cam.vp);
            gl.bindVertexArray(this.trailVAO);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.trailPosBuf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(trailPos), gl.DYNAMIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.trailColBuf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(trailCol), gl.DYNAMIC_DRAW);
            gl.drawArrays(gl.TRIANGLES, 0, trailPos.length / 3);
            gl.bindVertexArray(null);
          }
        }

        // Instanced particle billboards
        const n = particles.length;
        const centers = new Float32Array(n * 3);
        const sizes = new Float32Array(n);
        const colors = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          const p = particles[i];
          centers[i * 3] = p.x; centers[i * 3 + 1] = p.y; centers[i * 3 + 2] = p.z;
          sizes[i] = p.size;
          colors[i * 4] = p.color[0]; colors[i * 4 + 1] = p.color[1]; colors[i * 4 + 2] = p.color[2]; colors[i * 4 + 3] = p.alpha * tr.opacity;
        }
        gl.useProgram(this.pParticle.program);
        gl.uniformMatrix4fv(this.pParticle.loc('uViewProj'), false, cam.vp);
        gl.uniform3f(this.pParticle.loc('uCamRight'), camRight[0], camRight[1], camRight[2]);
        gl.uniform3f(this.pParticle.loc('uCamUp'), camUp[0], camUp[1], camUp[2]);
        gl.uniform1f(this.pParticle.loc('uGlow'), pd.render?.glow ?? 1.25);
        gl.bindVertexArray(this.particleVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.pCenterBuf);
        gl.bufferData(gl.ARRAY_BUFFER, centers, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.pSizeBuf);
        gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.DYNAMIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.pColorBuf);
        gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.bindVertexArray(null);
      }
      gl.depthMask(true);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    if (recordSceneData) {
      this._lastSceneData.cam = cam;
      this._lastSceneData.time = time;
      this._lastSceneData.compId = comp.id;
    }

    // 5. Real Bokeh Depth of Field driven by linear depth from DEPTH_COMPONENT24 texture!
    if (cam.aperture > 0.05) {
      const dofRT = this.glm.getNamedRT(`${tagPrefix}_dof3d`, w, h, { hdr: true });
      this.glm.bindRT(dofRT);
      gl.useProgram(this.pDoF.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
      gl.uniform1i(this.pDoF.loc('uColor'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sceneRT.depthTex);
      gl.uniform1i(this.pDoF.loc('uDepth'), 1);
      gl.uniform2f(this.pDoF.loc('uTexelSize'), 1 / w, 1 / h);
      gl.uniform1f(this.pDoF.loc('uNear'), cam.near);
      gl.uniform1f(this.pDoF.loc('uFar'), cam.far);
      gl.uniform1f(this.pDoF.loc('uFocusDist'), cam.focusDistance);
      gl.uniform1f(this.pDoF.loc('uAperture'), cam.aperture * (w / Math.max(1, comp.width)));
      this.glm.drawQuad();
      return dofRT;
    }

    return sceneRT;
  }

  _evalPrecompTime(comp, layer, time) {
    const pc = layer.precompData;
    if (pc?.timeRemap?.enabled) {
      return Math.max(0, evalProp(comp, layer, 'precompData.timeRemap.time', pc.timeRemap.time, time));
    }
    return Math.max(0, time - (layer.startTime ?? 0));
  }

  // Render a single comp at exact time `time` into an HDR RenderTarget
  _renderComp(project, comp, time, w, h, tagPrefix, recordSceneData = false, depth = 0) {
    const gl = this.gl;
    if (depth > 4) {
      const empty = this.glm.getNamedRT(`${tagPrefix}_empty`, w, h, { hdr: true });
      this.glm.bindRT(empty);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return empty;
    }

    const bg = hexToRgb(comp.bgColor || '#0d1016');
    const bgA = clamp(comp.bgAlpha ?? 1, 0, 1);

    let dst = this.glm.getNamedRT(`${tagPrefix}_compA`, w, h, { hdr: true });
    let scratch = this.glm.getNamedRT(`${tagPrefix}_compB`, w, h, { hdr: true });
    const swap = () => { const t = dst; dst = scratch; scratch = t; };

    this.glm.bindRT(dst);
    gl.clearColor(bg[0], bg[1], bg[2], bgA);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (recordSceneData) {
      this._lastSceneData.meshes.clear();
      this._lastSceneData.cam = getActiveCameraState(comp, time);
      this._lastSceneData.time = time;
      this._lastSceneData.compId = comp.id;
    }

    const nodeResult = comp.nodeGraph?.nodes?.length
      ? evaluateNodeGraph(comp.nodeGraph, project, comp, time)
      : null;

    // Identify layers used solely as track matte targets so we don't draw them directly
    const matteTargets = new Set();
    for (const l of comp.layers) {
      if (l.trackMatte && l.trackMatte.type !== 'none' && l.trackMatte.layerId) {
        matteTargets.add(l.trackMatte.layerId);
      }
    }

    // Active layers in bottom-to-top rendering order (comp.layers[0] is TOPMOST in AE!)
    const ordered = comp.layers.slice().reverse();
    const layers3D = ordered.filter((l) =>
      isLayerActiveAtTime(l, time) &&
      !matteTargets.has(l.id) &&
      (l.type === 'solid3d' || l.type === 'particle' || (l.is3D && (l.type === 'shape' || l.type === 'text' || l.type === 'precomp')))
    );
    const has3D = layers3D.length > 0;
    let rendered3D = false;

    const applyMaskAndMatte = (layer, rtIn, lTag) => {
      let cur = rtIn;
      // 1. Layer's own masks
      if (layer.masks?.some((m) => m.enabled !== false)) {
        const mc = rasterizeLayerMasks(comp, layer, time, w / Math.max(1, comp.width));
        if (mc) {
          const mTex = this._uploadLayerCanvas(`${lTag}:mask`, mc);
          const rtM = this.glm.getNamedRT(`${lTag}_masked`, w, h, { hdr: true });
          this.glm.bindRT(rtM);
          gl.disable(gl.BLEND);
          gl.useProgram(this.pMaskMatte.program);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, cur.tex);
          gl.uniform1i(this.pMaskMatte.loc('uTex'), 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, mTex);
          gl.uniform1i(this.pMaskMatte.loc('uMatte'), 1);
          gl.uniform1i(this.pMaskMatte.loc('uMode'), 1); // Alpha mask
          this.glm.drawQuad();
          cur = rtM;
        }
      }
      // 2. Track matte (Alpha / AlphaInv / Luma / LumaInv)
      if (layer.trackMatte && layer.trackMatte.type !== 'none' && layer.trackMatte.layerId) {
        const matteLayer = getLayerById(comp, layer.trackMatte.layerId);
        if (matteLayer && isLayerActiveAtTime(matteLayer, time)) {
          const mRT = this._renderSingleLayer2D(project, comp, matteLayer, time, w, h, `${lTag}_tmSrc`, depth + 1, nodeResult);
          const rtTM = this.glm.getNamedRT(`${lTag}_tmOut`, w, h, { hdr: true });
          this.glm.bindRT(rtTM);
          gl.disable(gl.BLEND);
          gl.useProgram(this.pMaskMatte.program);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, cur.tex);
          gl.uniform1i(this.pMaskMatte.loc('uTex'), 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, mRT.tex);
          gl.uniform1i(this.pMaskMatte.loc('uMatte'), 1);
          gl.uniform1i(this.pMaskMatte.loc('uMode'), MATTE_MODE_IDX[layer.trackMatte.type] ?? 0);
          this.glm.drawQuad();
          cur = rtTM;
        }
      }
      return cur;
    };

    const first3DIdx = has3D ? ordered.findIndex((l) => layers3D.includes(l)) : -1;

    for (let idx = 0; idx < ordered.length; idx++) {
      const l = ordered[idx];
      if (!isLayerActiveAtTime(l, time)) continue;
      if (matteTargets.has(l.id)) continue;

      // Render the unified 3D scene pass at the exact stack position of the 3D bin!
      if (has3D && !rendered3D && idx >= first3DIdx) {
        rendered3D = true;
        let rt3d = this._render3DScene(project, comp, layers3D, time, w, h, `${tagPrefix}_3d`, recordSceneData, nodeResult);
        // Apply ordered effects attached to active 3D layers (only once per effect; HDR threshold prevents halos!)
        for (const l3 of layers3D) {
          if (l3.effects?.some((e) => e.enabled !== false)) {
            rt3d = this._applyEffectStack(comp, l3, time, rt3d, w, h, `${tagPrefix}_3dfx_${l3.id}`);
          }
        }
        this._blendOnto(dst, rt3d.tex, scratch, 'normal', 1.0, null);
        swap();
      }

      if (l.type === 'camera' || l.type === 'light' || l.type === 'null' || l.type === 'field' || l.type === 'audio') {
        continue;
      }
      if (layers3D.includes(l)) continue;

      const tr = evalLayerTransform(comp, l, time);
      if (tr.opacity <= 0.002) continue;

      if (l.type === 'adjustment') {
        if (!l.effects?.some((e) => e.enabled !== false)) continue;
        // Apply adjustment layer's effects onto a copy of current composite below, masked by its mask & opacity!
        const fxOut = this._applyEffectStack(comp, l, time, dst, w, h, `${tagPrefix}_adj_${l.id}`);
        let maskTex = null;
        if (l.masks?.some((m) => m.enabled !== false)) {
          const mc = rasterizeLayerMasks(comp, l, time, w / Math.max(1, comp.width));
          if (mc) maskTex = this._uploadLayerCanvas(`${tagPrefix}_adjm_${l.id}`, mc);
        }
        this._blendOnto(dst, fxOut.tex, scratch, l.blendMode || 'normal', tr.opacity, maskTex);
        swap();
        continue;
      }

      // 2D Layer: shape / text / precomp
      let lRT = this._renderSingleLayer2D(project, comp, l, time, w, h, `${tagPrefix}_l_${l.id}`, depth + 1, nodeResult);
      lRT = applyMaskAndMatte(l, lRT, `${tagPrefix}_lm_${l.id}`);
      lRT = this._applyEffectStack(comp, l, time, lRT, w, h, `${tagPrefix}_lfx_${l.id}`);
      this._blendOnto(dst, lRT.tex, scratch, l.blendMode || 'normal', tr.opacity, null);
      swap();
    }

    return dst;
  }

  _renderSingleLayer2D(project, comp, layer, time, w, h, tagPrefix, depth, nodeResult) {
    const gl = this.gl;
    const rt = this.glm.getNamedRT(tagPrefix, w, h, { hdr: true });
    if (layer.type === 'precomp') {
      const subComp = getCompById(project, layer.precompData?.compId);
      if (!subComp) {
        this.glm.bindRT(rt);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return rt;
      }
      const subT = this._evalPrecompTime(comp, layer, time);
      const subRT = this._renderComp(project, subComp, subT, w, h, `${tagPrefix}_sub`, false, depth);
      // Transform the precomp image through this layer's 2D transform onto `rt`!
      const wm = getLayerWorldMatrix(comp, layer, time);
      const camOrtho = m4.ortho(-comp.width * 0.5, comp.width * 0.5, -comp.height * 0.5, comp.height * 0.5, -100, 100);
      const mvp = m4.mul(camOrtho, m4.mul(wm, m4.scale(subComp.width, subComp.height, 1)));
      this.glm.bindRT(rt);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(this.pPlane3D.program);
      gl.uniformMatrix4fv(this.pPlane3D.loc('uMVP'), false, mvp);
      gl.uniform1f(this.pPlane3D.loc('uOpacity'), 1.0);
      gl.uniform1f(this.pPlane3D.loc('uAlphaTest'), 0.0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, subRT.tex);
      gl.uniform1i(this.pPlane3D.loc('uTex'), 0);
      gl.bindVertexArray(this.planeVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      return rt;
    }

    const canvas = rasterizeLayer2D(comp, layer, time, { renderScale: w / Math.max(1, comp.width), nodeGroups: project?.nodeGroups || null });
    const tex = this._uploadLayerCanvas(`${layer.id}:2dtex`, canvas);
    this.glm.bindRT(rt);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pCopy.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.pCopy.loc('uTex'), 0);
    gl.uniform1f(this.pCopy.loc('uOpacity'), 1.0);
    this.glm.drawQuad();
    return rt;
  }

  // Main public render entry: renders `comp` at exact `time` to the WebGL canvas,
  // with optional deterministic temporal Motion Blur accumulation & ACES filmic tone mapping!
  render(project, comp, time, renderWidth = null, renderHeight = null, opts = {}) {
    if (!comp) return;
    const gl = this.gl;
    const w = Math.max(64, Math.round(renderWidth || this.glm.canvas.width || comp.width));
    const h = Math.max(64, Math.round(renderHeight || this.glm.canvas.height || comp.height));
    if (this.glm.canvas.width !== w || this.glm.canvas.height !== h) {
      this.glm.canvas.width = w;
      this.glm.canvas.height = h;
    }

    const mb = comp.motionBlur;
    const anyMB = !!mb?.enabled && comp.layers.some((l) => l.motionBlur && isLayerActiveAtTime(l, time));
    const useMB = anyMB && !opts.disableMotionBlur;

    if (useMB) {
      const samples = Math.max(3, Math.min(12, Math.round(opts.motionBlurSamples ?? mb.samples ?? 6)));
      const frameDur = 1 / Math.max(1, comp.fps || 30);
      const tStart = time + ((mb.shutterPhase ?? -90) / 360) * frameDur;
      const tSpan = ((mb.shutterAngle ?? 180) / 360) * frameDur;
      const accumRT = this.glm.getNamedRT('mb_accum', w, h, { hdr: true });
      this.glm.bindRT(accumRT);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const weight = 1 / samples;
      for (let s = 0; s < samples; s++) {
        const frac = samples === 1 ? 0.5 : s / (samples - 1);
        const st = Math.max(0, tStart + frac * tSpan);
        const isCenter = s === Math.floor(samples * 0.5);
        const frameRT = this._renderComp(project, comp, st, w, h, 'main', isCenter, 0);
        this.glm.bindRT(accumRT);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(this.pAccum.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, frameRT.tex);
        gl.uniform1i(this.pAccum.loc('uTex'), 0);
        gl.uniform1f(this.pAccum.loc('uWeight'), weight);
        this.glm.drawQuad();
        gl.disable(gl.BLEND);
      }

      this.glm.bindRT(null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.useProgram(this.pTonemap.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, accumRT.tex);
      gl.uniform1i(this.pTonemap.loc('uTex'), 0);
      gl.uniform1f(this.pTonemap.loc('uExposure'), comp.exposure ?? 1.05);
      gl.uniform1f(this.pTonemap.loc('uVignette'), (comp.bgAlpha ?? 1) > 0.9 ? 0.28 : 0.0);
      gl.uniform1f(this.pTonemap.loc('uIsAccum'), 1.0);
      this.glm.drawQuad();
    } else {
      const frameRT = this._renderComp(project, comp, time, w, h, 'main', true, 0);
      this.glm.bindRT(null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.useProgram(this.pTonemap.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frameRT.tex);
      gl.uniform1i(this.pTonemap.loc('uTex'), 0);
      gl.uniform1f(this.pTonemap.loc('uExposure'), comp.exposure ?? 1.05);
      gl.uniform1f(this.pTonemap.loc('uVignette'), (comp.bgAlpha ?? 1) > 0.9 ? 0.28 : 0.0);
      gl.uniform1f(this.pTonemap.loc('uIsAccum'), 0.0);
      this.glm.drawQuad();
    }
  }

  getLastSceneData() {
    return this._lastSceneData;
  }
}
