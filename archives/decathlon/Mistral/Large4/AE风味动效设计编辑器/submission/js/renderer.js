// renderer.js — composition renderer: 2D layers as textured quads + 3D meshes, one WebGL2 canvas
import { makeCtx, evalProp, evalTransform, worldMatrix, localMatrix } from './eval.js';
import { rasterLayer } from './raster2d.js';
import { extrudePaths, textPaths, deformMesh, transformMesh } from './mesh3d.js';
import { graphOutputMesh, collectFields, evalGraph } from './nodes.js';
import { simulateParticles, buildColliders, meshToCollider, invalidateSim } from './particles.js';
import { findLayer } from './model.js';
import { m4perspective, m4ortho, m4lookAt, m4mul, m4apply, m4invert, m4ident, m4translate, m4scale, deg, clamp, lerp } from './util.js';
import { program, makeFBO, canvasTexture, updateTexture, makeQuadVAO, QUAD_VS, QUAD2_VS, QUAD_FS, MESH_VS, MESH_FS, POINT_VS, POINT_FS, LINE_VS, LINE_FS, POST_FS, VS_FULL, deleteFBO } from './gl.js';

const BLEND = {
  normal: [0x0302, 0x8803, 0x0302, 0x8803],   // SRC_ALPHA, ONE_MINUS_SRC_ALPHA
  add: [0x0302, 0x8006, 0x0302, 0x8006],      // SRC_ALPHA, ONE
  screen: [0x8006, 0x8005, 0x8006, 0x8005],  // ONE, ONE_MINUS_SRC_COLOR
  multiply: [0x8001, 0x8803, 0x8001, 0x8803],// DST_COLOR, ONE_MINUS_SRC_ALPHA
  overlay: [0x8006, 0x8005, 0x8006, 0x8005], // approx screen
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 不可用');
    this.gl = gl;
    this.quadProg = program(gl, QUAD2_VS, QUAD_FS);
    this.meshProg = program(gl, MESH_VS, MESH_FS);
    this.pointProg = program(gl, POINT_VS, POINT_FS);
    this.lineProg = program(gl, LINE_VS, LINE_FS);
    this.postProg = program(gl, VS_FULL, POST_FS);
    this.quadVAO = makeQuadVAO(gl);
    this.rasterCache = new Map();   // key -> {tex, canvas, version, t}
    this.meshCache = new Map();     // layerId -> {version, base}
    this.edgeTexCache = new Map();
    this.version = 0;
    this.fbo = null; this.acc = null; this.shadow = null;
    this.viewProj = m4ident();
    this.proj = m4ident(); this.view = m4ident();
    this.mode3d = false;
    this.lastCam = { eye: [0, 0, -1000], target: [0, 0, 0], fov: 50 };
  }
  bump() { this.version++; this.rasterCache.clear(); this.meshCache.clear(); invalidateSim(); }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr), h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
      deleteFBO(this.gl, this.fbo); deleteFBO(this.gl, this.acc); deleteFBO(this.gl, this.shadow);
      this.fbo = null; this.acc = null; this.shadow = null;
    }
    return [w, h];
  }
  ensureFBOs(w, h) {
    const gl = this.gl;
    if (!this.fbo || this.fbo.w !== w || this.fbo.h !== h) {
      deleteFBO(gl, this.fbo); deleteFBO(gl, this.acc); deleteFBO(gl, this.shadow);
      this.fbo = makeFBO(gl, w, h, true);
      this.acc = makeFBO(gl, w, h, false);
      this.shadow = makeFBO(gl, 1024, 1024, true);
    }
  }

  // pick camera / mode
  pickCamera(project, comp, t) {
    const cam = comp.layers.find(l => l.type === 'camera' && l.enabled);
    const has3d = comp.layers.some(l => ['geo3d', 'particle'].includes(l.type) && l.enabled && this.inRange(comp, l, t));
    if (cam) {
      const ctx = makeCtx(project, comp, cam, t);
      const tr = evalTransform(ctx, cam, t);
      const wm = worldMatrix(ctx, cam, t);
      const eye = [wm[12], wm[13], wm[14]];
      const poi = evalProp(ctx, cam.content.pointOfInterest, t);
      const target = poi; // pointOfInterest 已在合成世界坐标中
      return { eye, target, fov: evalProp(ctx, cam.content.fov, t), focus: evalProp(ctx, cam.content.focusDistance, t), aperture: evalProp(ctx, cam.content.aperture, t), layer: cam };
    }
    if (has3d) {
      const cx = comp.width / 2, cy = comp.height / 2;
      const dist = Math.max(comp.width, comp.height) / (2 * Math.tan(deg(50) / 2)) * 1.2;
      return { eye: [cx, cy, -dist], target: [cx, cy, 0], fov: 50, focus: dist, aperture: 8, layer: null };
    }
    return null;
  }
  inRange(comp, l, t) { return l.enabled && t >= l.inPoint && t < l.outPoint; }

  // main entry
  render(project, comp, t, view = {}) {
    const gl = this.gl;
    const [w, h] = this.resize();
    this.ensureFBOs(w, h);
    const cam = this.pickCamera(project, comp, t);
    this.mode3d = !!cam;
    const zoom = view.zoom || 1;
    const pan = view.pan || [0, 0];
    let viewProj;
    if (cam) {
      const aspect = w / h;
      this.proj = m4mul([1,0,0,0, 0,-1,0,0, 0,0,1,0, 0,0,0,1], m4perspective(deg(cam.fov), aspect, 1, 100000));
      this.view = m4lookAt(cam.eye, cam.target, [0, 1, 0]);
      this.lastCam = cam;
    } else {
      const cw = w / zoom, ch = h / zoom;
      this.proj = m4ortho(-cw / 2, cw / 2, ch / 2, -ch / 2, -100000, 100000);
      const cx = comp.width / 2 + pan[0] / zoom, cy = comp.height / 2 + pan[1] / zoom;
      this.view = m4mul(m4scale(zoom, zoom, 1), m4translate(-cx, -cy, 0));
    }
    viewProj = this.viewProj = m4mul(this.proj, this.view);

    // motion blur sub-sampling
    const mb = comp.motionBlur && comp.motionBlur.enabled;
    const N = mb ? 10 : 1;
    const shutterSec = mb ? (comp.motionBlur.shutterAngle / 360) / comp.fps : 0;
    const phase = mb ? (comp.motionBlur.shutterPhase || 0) : 0;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fb);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(comp.bg[0], comp.bg[1], comp.bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);

    const scene = (tt, weight) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fb);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clearDepth(1);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      this.drawScene(project, comp, tt, viewProj, weight, cam);
    };
    if (N === 1) {
      gl.blendFunc(gl.ONE, gl.ZERO);
      scene(t, 1);
      if (window.__capProbe) window.__renderVP = Array.from(viewProj).map(x=>Math.round(x*1000)/1000);
    } else {
      gl.blendFunc(gl.ONE, gl.ONE); // accumulate
      for (let i = 0; i < N; i++) {
        const tt = t + ((i / (N - 1)) - 0.5 + phase) * shutterSec;
        gl.clearColor(comp.bg[0], comp.bg[1], comp.bg[2], 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        scene(tt, 1 / N);
      }
    }
    // post: DOF for 3d, then to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo.fb);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    // copy acc into fbo via post (no DOF yet)
    this.blit(this.acc.tex, 1, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    if (cam) {
      // DOF post from fbo (color+depth)
      const cocScale = cam.aperture > 0 ? (1 / cam.aperture) * 900 : 0;
      const focusDepth = this.worldToDepth(cam, cam.focus);
      gl.useProgram(this.postProg.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fbo.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fbo.depth);
      gl.uniform1i(this.postProg.u.uTex, 0);
      gl.uniform1i(this.postProg.u.uDepth, 1);
      gl.uniform1f(this.postProg.u.uCocScale, Math.min(cocScale, 30));
      gl.uniform1f(this.postProg.u.uFocus, focusDepth);
      gl.uniform2f(this.postProg.u.uInvSize, 1 / w, 1 / h);
      gl.bindVertexArray(this.quadVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else {
      this.blit(this.fbo.tex, 1, 0, 1);
    }
    gl.bindVertexArray(null);
  }
  worldToDepth(cam, dist) {
    // convert focus distance (world units from camera) to depth [0,1] with our proj
    const near = 1, far = 100000;
    const z = -dist; // view space z negative in front
    // perspective depth: (f+n)/(n-f) + 2fn/((n-f)z) ... compute via proj
    const p = this.proj;
    const clipZ = p[10] * z + p[14];
    const clipW = -z;
    return clipZ / clipW * 0.5 + 0.5;
  }
  blit(tex, weight, dummy, dummy2) {
    const gl = this.gl;
    gl.useProgram(this.postProg.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.postProg.u.uTex, 0);
    gl.uniform1i(this.postProg.u.uDepth, 0);
    gl.uniform1f(this.postProg.u.uCocScale, 0);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  drawScene(project, comp, t, viewProj, weight, cam) {
    const gl = this.gl;
    // lights
    const lights = [];
    for (const l of comp.layers) {
      if (l.type !== 'light' || !l.enabled || !this.inRange(comp, l, t)) continue;
      const ctx = makeCtx(project, comp, l, t);
      const tr = evalTransform(ctx, l, t);
      const wm = worldMatrix(ctx, l, t);
      const pos = [wm[12], wm[13], wm[14]];
      // direction: -z of light transform
      const dir = m4apply(wm, [0, 0, -1]);
      const dirv = [dir[0] - pos[0], dir[1] - pos[1], dir[2] - pos[2]];
      const dl = Math.hypot(...dirv) || 1;
      lights.push({
        type: l.content.lightType === 'point' ? 1 : 0,
        pos, dir: [dirv[0] / dl, dirv[1] / dl, dirv[2] / dl],
        color: evalProp(ctx, l.content.color, t),
        intensity: evalProp(ctx, l.content.intensity, t) * 1.2,
        castShadow: !!l.content.castShadow,
      });
    }
    // shadow map from first shadow-casting directional light
    let shadowVP = m4ident(), shadowLight = lights.find(l => l.castShadow && l.type === 0);
    if (shadowLight) {
      const center = [comp.width / 2, comp.height / 2, 0];
      const size = Math.max(comp.width, comp.height) * 1.5;
      const lp = [center[0] - shadowLight.dir[0] * size, center[1] - shadowLight.dir[1] * size, center[2] - shadowLight.dir[2] * size];
      const sv = m4lookAt(lp, center, [0, 1, 0]);
      const sp = m4ortho(-size / 2, size / 2, size / 2, -size / 2, -size * 2, size * 2);
      shadowVP = m4mul(sp, sv);
      // render depth
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fb);
      gl.viewport(0, 0, 1024, 1024);
      gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.useProgram(this.meshProg.p);
      gl.uniformMatrix4fv(this.meshProg.u.uMVP, false, shadowVP);
      gl.uniformMatrix4fv(this.meshProg.u.uModel, false, m4ident());
      gl.uniformMatrix4fv(this.meshProg.u.uShadowVP, false, m4ident());
      gl.uniform1i(this.meshProg.u.uHasShadow, 0);
      gl.uniform1i(this.meshProg.u.uCapMode, 0);
      this.drawMeshes(project, comp, t, shadowVP, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fb);
      gl.viewport(0, 0, this.acc.w, this.acc.h);
      gl.enable(gl.BLEND);
    }
    // draw layers bottom -> top (comp.layers[0] is top)
    const layers = [...comp.layers].reverse();
    const solos = comp.layers.some(l => l.solo);
    const fields = collectFields(project, comp, t);
    const colliders = [];
    for (const l of layers) {
      if (l.type === 'geo3d' && l.content.collideWith && l.enabled) {
        const m = this.getGeoMesh(project, comp, l, t, fields);
        if (m) colliders.push(meshToCollider({ positions: m.positions, indices: m.indices }));
      }
    }
    // precompute meshes for particle sources
    const getMeshWorld = (layer, tt) => {
      const m = this.getGeoMesh(project, comp, layer, tt, fields);
      if (!m) return null;
      const ctx = makeCtx(project, comp, layer, tt);
      const wm = worldMatrix(ctx, layer, tt);
      return transformMesh(m, wm);
    };
    for (const l of layers) {
      if (!l.enabled) continue;
      if (solos && !l.solo) continue;
      if (!this.inRange(comp, l, t)) continue;
      const ctx = makeCtx(project, comp, l, t);
      const tr = evalTransform(ctx, l, t);
      const opacity = tr.opacity / 100;
      if (opacity <= 0) continue;
      const wm = worldMatrix(ctx, l, t);
      if (l.type === 'shape' || l.type === 'text') this.drawQuadLayer(project, comp, l, t, wm, opacity, viewProj, weight, cam);
      else if (l.type === 'precomp') this.drawPrecomp(project, comp, l, t, wm, opacity, viewProj, weight, cam);
      else if (l.type === 'geo3d') this.drawGeoLayer(project, comp, l, t, wm, opacity, viewProj, weight, cam, lights, shadowVP, !!shadowLight, fields);
      else if (l.type === 'particle') this.drawParticles(project, comp, l, t, wm, opacity, viewProj, weight, cam, getMeshWorld, colliders, fields);
    }
  }

  drawQuadLayer(project, comp, layer, t, wm, opacity, viewProj, weight, cam) {
    const gl = this.gl;
    const key = layer.id + '@' + t.toFixed(4) + '@' + this.version;
    let entry = this.rasterCache.get(key);
    if (!entry) {
      const r = rasterLayer(null, layer, comp, project, t);
      if (!r) return;
      const tex = canvasTexture(gl, r.canvas);
      entry = { tex, w: r.canvas.width, h: r.canvas.height, off: r.offset };
      if (this.rasterCache.size > 400) this.rasterCache.clear();
      this.rasterCache.set(key, entry);
    }
    // matte: layer above (index-1 in comp.layers)
    const idx = comp.layers.indexOf(layer);
    let matteTex = null, matteMode = 0;
    if (layer.trackMatteId) {
      const ml = findLayer(comp, layer.trackMatteId);
      if (ml && ml.type !== 'camera') {
        const mk = ml.id + '@' + t.toFixed(4) + '@' + this.version;
        let me = this.rasterCache.get(mk);
        if (!me && (ml.type === 'shape' || ml.type === 'text')) {
          const r = rasterLayer(null, ml, comp, project, t);
          if (r) { me = { tex: canvasTexture(gl, r.canvas), w: r.canvas.width, h: r.canvas.height, off: r.offset }; this.rasterCache.set(mk, me); }
        }
        if (me) { matteTex = me.tex; matteMode = { alpha: 1, luma: 2, alphaInv: 3, lumaInv: 4 }[layer.trackMatteMode] || 1; }
      }
    }
    // quad corners in layer space: offset..offset+size
    const [ox, oy] = entry.off;
    const corners = [[ox, oy], [ox + entry.w, oy], [ox + entry.w, oy + entry.h], [ox, oy + entry.h]];
    const wcorners = corners.map(c => m4apply(wm, [c[0], c[1], 0]));
    this.drawTexturedQuad(entry.tex, wcorners, opacity * weight, viewProj, layer.blendMode, matteTex, matteMode, wm);
  }
  drawTexturedQuad(tex, wcorners, opacity, viewProj, blendMode, matteTex, matteMode, wm) {
    const gl = this.gl;
    const b = BLEND[blendMode] || BLEND.normal;
    gl.blendFuncSeparate(b[0], b[1], b[2], b[3]);
    gl.useProgram(this.quadProg.p);
    // build quad from two triangles using corner positions via rect uniform: use bounding approach —
    // we pass corners through a small VBO
    if (!this._qbuf) this._qbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._qbuf);
    const data = new Float32Array([
      wcorners[0][0], wcorners[0][1], 0, 0,
      wcorners[1][0], wcorners[1][1], 1, 0,
      wcorners[2][0], wcorners[2][1], 1, 1,
      wcorners[0][0], wcorners[0][1], 0, 0,
      wcorners[2][0], wcorners[2][1], 1, 1,
      wcorners[3][0], wcorners[3][1], 0, 1,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    if (!this._qvao) {
      this._qvao = gl.createVertexArray();
      gl.bindVertexArray(this._qvao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._qbuf);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
      gl.bindVertexArray(null);
    }
    gl.bindVertexArray(this._qvao);
    // QUAD_VS expects aPos in [-1,1] with uRect; instead use direct world positions: override shader path
    // We use a simpler variant: treat aPos as world via uRect trick is messy; use dedicated program if available
    gl.uniformMatrix4fv(this.quadProg.u.uMVP, false, viewProj);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.quadProg.u.uTex, 0);
    gl.uniform1f(this.quadProg.u.uOpacity, opacity);
    gl.uniform4f(this.quadProg.u.uTint, 1, 1, 1, 1);
    if (matteTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, matteTex);
      gl.uniform1i(this.quadProg.u.uMatte, 1);
      gl.uniform1i(this.quadProg.u.uMatteMode, matteMode);
    } else {
      gl.uniform1i(this.quadProg.u.uMatteMode, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  drawPrecomp(project, comp, layer, t, wm, opacity, viewProj, weight, cam) {
    const sub = project.comps.find(c => c.id === layer.content.compId);
    if (!sub) return;
    const ctx = makeCtx(project, comp, layer, t);
    const srcT = evalProp(ctx, layer.timeRemap, t); // source time in seconds
    // render sub comp into its own FBO
    const gl = this.gl;
    const fbo = makeFBO(gl, sub.width, sub.height, true);
    const savedCanvas = this.canvas;
    // temporarily render sub comp into fbo: reuse render pipeline by direct call
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fb);
    gl.viewport(0, 0, sub.width, sub.height);
    gl.clearColor(sub.bg[0], sub.bg[1], sub.bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    const subCam = this.pickCamera(project, sub, srcT);
    let vp;
    if (subCam) {
      const aspect = sub.width / sub.height;
      const p = m4mul([1,0,0,0, 0,-1,0,0, 0,0,1,0, 0,0,0,1], m4perspective(deg(subCam.fov), aspect, 1, 100000));
      vp = m4mul(p, m4lookAt(subCam.eye, subCam.target, [0, 1, 0]));
    } else {
      const p = m4ortho(0, sub.width, sub.height, 0, -100000, 100000);
      vp = m4mul(p, m4ident());
    }
    this.drawScene(project, sub, srcT, vp, 1, subCam);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const tex = fbo.tex;
    // draw as quad with layer transform
    const cw = sub.width, ch = sub.height;
    const corners = [[0, 0], [cw, 0], [cw, ch], [0, ch]];
    const wcorners = corners.map(c => m4apply(wm, [c[0] - cw / 2, c[1] - ch / 2, 0]));
    this.drawTexturedQuad(tex, wcorners, opacity * weight, viewProj, layer.blendMode, null, 0, wm);
    deleteFBO(gl, fbo);
  }

  getGeoMesh(project, comp, layer, t, fields = []) {
    const ctx = makeCtx(project, comp, layer, t);
    const ct = layer.content;
    let base = this.meshCache.get(layer.id);
    if (!base || base.version !== this.version) {
      let mesh = null;
      if (ct.source === 'text') {
        const paths = textPaths(String(ct.text ?? '字'), evalProp(ctx, ct.fontSize, t));
        mesh = extrudePaths(paths, evalProp(ctx, ct.extrude, t), evalProp(ctx, ct.bevel, t), ct.bevelSegments || 2);
      } else if (ct.source === 'shape') {
        const ref = findLayer(comp, ct.shapeRefId);
        if (ref && ref.type === 'shape') {
          const paths = [];
          (function walk(items) { for (const it of items) { if (it.type === 'path') { const v = evalProp(ctx, it.shape, t); if (v) paths.push(v); } else if (it.type === 'group') walk(it.items); } })(ref.content.items);
          mesh = extrudePaths(paths, evalProp(ctx, ct.extrude, t), evalProp(ctx, ct.bevel, t), ct.bevelSegments || 2);
        }
      } else if (ct.source === 'node' && ct.graphId) {
        const g = project.graphs[ct.graphId];
        if (g) mesh = graphOutputMesh(g, ctx);
      }
      base = { version: this.version, mesh };
      this.meshCache.set(layer.id, base);
    }
    if (!base.mesh) return null;
    // deformation by pins + fields
    const pins = (ct.pins || []).map(p => ({
      mode: p.mode || 'position',
      pos: evalProp(ctx, p.position, t),
      base: evalProp(ctx, p.base, t),
      rot: evalProp(ctx, p.rotation, t) || 0,
      scale: evalProp(ctx, p.scale, t) || 1,
      radius: evalProp(ctx, p.radius, t) || 100,
    }));
    if (pins.length || (fields && fields.length)) {
      return deformMesh(base.mesh, pins, fields, 1);
    }
    return base.mesh;
  }

  getEdgeTexture(mesh) {
    const gl = this.gl;
    const key = mesh.capContours ? JSON.stringify(mesh.capBBox) + ':' + mesh.capContours.length : '';
    let tex = this.edgeTexCache.get(key);
    if (tex) return tex;
    const edges = [];
    const bb = mesh.capBBox;
    const sx = 1 / (bb[2] - bb[0] || 1), sy = 1 / (bb[3] - bb[1] || 1);
    for (const c of mesh.capContours) {
      for (let i = 0; i < c.length; i++) {
        const a = c[i], b = c[(i + 1) % c.length];
        edges.push((a[0] - bb[0]) * sx, (a[1] - bb[1]) * sy, (b[0] - bb[0]) * sx, (b[1] - bb[1]) * sy);
      }
    }
    const W = 1024, H = Math.ceil(edges.length / 4 / W);
    const data = new Float32Array(W * H * 4);
    data.set(edges);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.edgeTexCache.set(key, { tex, count: edges.length / 4, size: [W, H] });
    return this.edgeTexCache.get(key);
  }

  drawMeshes(project, comp, t, viewProj, depthOnly = false, lights = [], shadowVP = m4ident(), hasShadow = false, weight = 1, cam = null) {
    const gl = this.gl;
    for (const l of [...comp.layers].reverse()) {
      if (l.type !== 'geo3d' || !l.enabled || !this.inRange(comp, l, t)) continue;
      const ctx = makeCtx(project, comp, l, t);
      const fields = [];
      const mesh = this.getGeoMesh(project, comp, l, t, fields);
      if (!mesh) continue;
      const wm = worldMatrix(ctx, l, t);
      const tr = evalTransform(ctx, l, t);
      const opacity = tr.opacity / 100;
      if (depthOnly) {
        if (!l.content.castShadow) continue;
        this.drawMeshDepth(mesh, wm, viewProj);
      } else {
        this.drawGeoLayerMesh(project, comp, l, t, mesh, wm, opacity, viewProj, weight, cam, lights, shadowVP, hasShadow);
      }
    }
  }

  drawGeoLayer(project, comp, layer, t, wm, opacity, viewProj, weight, cam, lights, shadowVP, hasShadow, fields) {
    const mesh = this.getGeoMesh(project, comp, layer, t, fields);
    if (!mesh) return;
    this.drawGeoLayerMesh(project, comp, layer, t, mesh, wm, opacity, viewProj, weight, cam, lights, shadowVP, hasShadow);
  }
  drawGeoLayerMesh(project, comp, layer, t, mesh, wm, opacity, viewProj, weight, cam, lights, shadowVP, hasShadow) {
    const gl = this.gl;
    const ctx = makeCtx(project, comp, layer, t);
    const ct = layer.content;
    const mat = ct.material;
    const baseColor = [...(evalProp(ctx, mat.baseColor, t) || [0.8, 0.8, 0.8, 1])];
    baseColor[3] = (baseColor[3] ?? 1) * opacity * (evalProp(ctx, mat.opacity, t) / 100);
    gl.useProgram(this.meshProg.p);
    gl.uniformMatrix4fv(this.meshProg.u.uMVP, false, viewProj);
    gl.uniformMatrix4fv(this.meshProg.u.uModel, false, wm);
    gl.uniformMatrix4fv(this.meshProg.u.uShadowVP, false, shadowVP);
    gl.uniform4fv(this.meshProg.u.uBaseColor, baseColor);
    gl.uniform1f(this.meshProg.u.uMetallic, evalProp(ctx, mat.metallic, t));
    gl.uniform1f(this.meshProg.u.uRoughness, evalProp(ctx, mat.roughness, t));
    const em = evalProp(ctx, mat.emissive, t) || [0, 0, 0, 1];
    gl.uniform4f(this.meshProg.u.uEmissive, em[0], em[1], em[2], 1);
    gl.uniform1f(this.meshProg.u.uEmissiveStrength, evalProp(ctx, mat.emissiveStrength, t) * weight + (weight === 1 ? 0 : 0));
    const camPos = cam ? cam.eye : [comp.width / 2, comp.height / 2, -1000];
    gl.uniform3f(this.meshProg.u.uCamPos, camPos[0], camPos[1], camPos[2]);
    const n = Math.min(lights.length, 8);
    gl.uniform1i(this.meshProg.u.uLightCount, n);
    const lpos = [], ldir = [], lcol = [], lint = [], ltype = [];
    for (let i = 0; i < n; i++) {
      lpos.push(...lights[i].pos); ldir.push(...lights[i].dir);
      const c = lights[i].color; lcol.push(c[0], c[1], c[2]);
      lint.push(lights[i].intensity); ltype.push(lights[i].type);
    }
    gl.uniform3fv(this.meshProg.u.uLightPos, lpos);
    gl.uniform3fv(this.meshProg.u.uLightDir, ldir);
    gl.uniform3fv(this.meshProg.u.uLightColor, lcol);
    gl.uniform1fv(this.meshProg.u.uLightIntensity, lint);
    gl.uniform1iv(this.meshProg.u.uLightType, ltype);
    if (hasShadow) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.shadow.tex);
      gl.uniform1i(this.meshProg.u.uShadowMap, 2);
      gl.uniform1i(this.meshProg.u.uHasShadow, 1);
    } else gl.uniform1i(this.meshProg.u.uHasShadow, 0);
    // geometry
    if (!this._meshBuf) { this._meshBuf = { pos: gl.createBuffer(), nrm: gl.createBuffer(), idx: gl.createBuffer(), vao: gl.createVertexArray() }; }
    const B = this._meshBuf;
    gl.bindVertexArray(B.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.nrm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.DYNAMIC_DRAW);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (mesh.hasShaderCaps) {
      const et = this.getEdgeTexture(mesh);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, et.tex);
      gl.uniform1i(this.meshProg.u.uEdges, 3);
      gl.uniform2f(this.meshProg.u.uEdgeTexSize, et.size[0], et.size[1]);
      gl.uniform1i(this.meshProg.u.uEdgeCount, et.count);
      gl.uniform4f(this.meshProg.u.uCapBBox, mesh.capBBox[0], mesh.capBBox[1], mesh.capBBox[2], mesh.capBBox[3]);
      // side walls: capMode 0
      gl.uniform1i(this.meshProg.u.uCapMode, 0);
      gl.uniform1i(this.meshProg.u.uCapDebug, window.__capDebug || 0);
      if (!window.__capsOnly) gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
      // caps
      if (!B.capIdx) B.capIdx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.capIdx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.capIndices.bottom.concat(mesh.capIndices.top)), gl.DYNAMIC_DRAW);
      gl.uniform1i(this.meshProg.u.uCapMode, 1);
      if (window.__capProbe) {
        const prog = gl.getParameter(gl.CURRENT_PROGRAM);
        window.__capProbeUniforms = {
          capMode: gl.getUniform(prog, this.meshProg.u.uCapMode),
          edgeCount: gl.getUniform(prog, this.meshProg.u.uEdgeCount),
          edgeTexSize: gl.getUniform(prog, this.meshProg.u.uEdgeTexSize),
          capBBox: gl.getUniform(prog, this.meshProg.u.uCapBBox),
          tex3: gl.getParameter(gl.TEXTURE_BINDING_2D) === null ? 'null' : 'bound',
          activeTex: gl.getParameter(gl.ACTIVE_TEXTURE),
        };
      }
      gl.drawElements(gl.TRIANGLES, mesh.capIndices.bottom.length, gl.UNSIGNED_INT, 0);
      if (window.__capProbe) { const vp = gl.getParameter(gl.VIEWPORT); const buf = new Uint8Array(vp[2]*vp[3]*4); gl.readPixels(vp[0],vp[1],vp[2],vp[3],gl.RGBA,gl.UNSIGNED_BYTE,buf); let n=0; for(let i=0;i<vp[2]*vp[3];i++) if(Math.abs(buf[i*4]-11)+Math.abs(buf[i*4+1]-13)+Math.abs(buf[i*4+2]-17)>12) n++; (window.__capProbeResult=window.__capProbeResult||[]).push('bottom:'+n); }
      gl.uniform1i(this.meshProg.u.uCapMode, 2);
      gl.drawElements(gl.TRIANGLES, mesh.capIndices.top.length, gl.UNSIGNED_INT, mesh.capIndices.bottom.length * 4);
      if (window.__capProbe) { const vp = gl.getParameter(gl.VIEWPORT); const buf = new Uint8Array(vp[2]*vp[3]*4); gl.readPixels(vp[0],vp[1],vp[2],vp[3],gl.RGBA,gl.UNSIGNED_BYTE,buf); let n=0; for(let i=0;i<vp[2]*vp[3];i++) if(Math.abs(buf[i*4]-11)+Math.abs(buf[i*4+1]-13)+Math.abs(buf[i*4+2]-17)>12) n++; (window.__capProbeResult=window.__capProbeResult||[]).push('top:'+n); }
      gl.uniform1i(this.meshProg.u.uCapMode, 0);
      if (window.__capProbe) {
        const vp = gl.getParameter(gl.VIEWPORT);
        const buf = new Uint8Array(vp[2] * vp[3] * 4);
        gl.readPixels(vp[0], vp[1], vp[2], vp[3], gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let n = 0;
        for (let i = 0; i < vp[2] * vp[3]; i++) if (Math.abs(buf[i*4]-11)+Math.abs(buf[i*4+1]-13)+Math.abs(buf[i*4+2]-17) > 12) n++;
        window.__capProbeResult = (window.__capProbeResult || []).concat([n]);
      }
    } else {
      gl.uniform1i(this.meshProg.u.uCapMode, 0);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  drawMeshDepth(mesh, wm, viewProj) {
    const gl = this.gl;
    if (!this._meshBuf) { this._meshBuf = { pos: gl.createBuffer(), nrm: gl.createBuffer(), idx: gl.createBuffer(), vao: gl.createVertexArray() }; }
    const B = this._meshBuf;
    gl.bindVertexArray(B.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.nrm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(this.meshProg.u.uModel, false, wm);
    gl.uniformMatrix4fv(this.meshProg.u.uMVP, false, viewProj);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  drawParticles(project, comp, layer, t, wm, opacity, viewProj, weight, cam, getMeshWorld, colliders, fields) {
    const gl = this.gl;
    const parts = simulateParticles(layer, comp, project, t, getMeshWorld, colliders, fields);
    if (!parts.length) return;
    // points
    const pos = [], col = [], size = [];
    for (const p of parts) {
      pos.push(...p.pos);
      const c = p.color;
      col.push(c[0], c[1], c[2], c[3] * p.opacity * opacity);
      size.push(p.size);
    }
    gl.useProgram(this.pointProg.p);
    gl.uniformMatrix4fv(this.pointProg.u.uMVP, false, viewProj);
    const dist = cam ? Math.hypot(cam.eye[0] - comp.width / 2, cam.eye[1] - comp.height / 2, cam.eye[2]) : 1000;
    const h = this.canvas.height;
    const fovH = cam ? deg(cam.fov) : deg(50);
    gl.uniform1f(this.pointProg.u.uPixelRatio, (h * 0.5) / Math.tan(fovH / 2));
    if (!this._pbuf) this._pbuf = { pos: gl.createBuffer(), col: gl.createBuffer(), size: gl.createBuffer(), vao: gl.createVertexArray() };
    const B = this._pbuf;
    gl.bindVertexArray(B.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.pos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.col); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(col), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.size); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(size), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, parts.length);
    // trails
    const lt = layer.content;
    const trailW = (evalProp(makeCtx(project, comp, layer, t), lt.trailWidth, t) || 2);
    if (parts.some(p => p.trail && p.trail.length > 1)) {
      const lp = [], lc = [];
      for (const p of parts) {
        const tr2 = p.trail || [];
        for (let i = 1; i < tr2.length; i++) {
          const a = tr2[i - 1], b = tr2[i];
          const fade = (i / tr2.length);
          lp.push(...a, ...b);
          const c = p.color;
          lc.push(c[0], c[1], c[2], c[3] * p.opacity * opacity * fade * 0.7, c[0], c[1], c[2], c[3] * p.opacity * opacity * fade * 0.7);
        }
      }
      if (lp.length) {
        gl.useProgram(this.lineProg.p);
        gl.uniformMatrix4fv(this.lineProg.u.uMVP, false, viewProj);
        if (!this._lbuf) this._lbuf = { pos: gl.createBuffer(), col: gl.createBuffer(), vao: gl.createVertexArray() };
        const LB = this._lbuf;
        gl.bindVertexArray(LB.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, LB.pos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lp), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, LB.col); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lc), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, lp.length / 3);
      }
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  // project world point to canvas pixel coords (for gizmos / picking)
  project(world) {
    const p = m4apply(this.viewProj, world);
    return [(p[0] * 0.5 + 0.5) * this.canvas.width, (0.5 - p[1] * 0.5) * this.canvas.height, p[2]];
  }
  unproject(sx, sy) {
    // returns world ray {o, d}
    const nx = (sx / this.canvas.width) * 2 - 1;
    const ny = 1 - (sy / this.canvas.height) * 2;
    const inv = m4invert(this.viewProj);
    const a = m4apply(inv, [nx, ny, -1]);
    const b = m4apply(inv, [nx, ny, 1]);
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    return { o: a, d: [d[0] / l, d[1] / l, d[2] / l] };
  }
}
