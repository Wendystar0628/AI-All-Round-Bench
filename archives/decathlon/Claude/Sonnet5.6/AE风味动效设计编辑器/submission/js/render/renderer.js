// 合成渲染器：图层合成、蒙版/遮罩/效果/混合、预合成、三维分组、运动模糊与景深累积
import { createGL, GLKit } from './gl.js';
import { Filters } from './effects.js';
import { Scene3D } from './scene3d.js';
import { makeCamera, defaultCameraState } from './camera.js';
import { shapeItems, textItems, quadMesh, triMesh } from './draw.js';
import { EFFECTS } from '../core/project.js';
import { m4ident, m4mul, m4translate, m4point, linColor, halton } from '../core/math.js';
import { layerGeometry } from '../geom/geometry.js';
import { fieldFromLayer, memo } from '../geom/nodes.js';
import { evalField, fieldKey } from '../geom/fields.js';
import { rectPath, flattenPath } from '../geom/path.js';
import { offsetRegions, regionContours, toRegions } from '../geom/clip.js';
import { regionsToTriangles } from '../geom/tri.js';
import { flattenShape } from '../geom/path.js';
import { Particles } from '../sim/particles.js';

const VS_2D = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=3) in vec2 aUV;
uniform mat4 uM; uniform vec2 uComp; out vec2 vP; out vec2 vUV;
void main(){
  vec4 w = uM*vec4(aPos,1.0); vP = aPos.xy; vUV = aUV;
  gl_Position = vec4(w.x/uComp.x*2.0-1.0, 1.0-w.y/uComp.y*2.0, 0.0, 1.0);
}`;
const FS_2D = `#version 300 es
precision highp float; in vec2 vP; in vec2 vUV; out vec4 o;
uniform vec4 uColor; uniform int uMode; uniform vec3 uColor2; uniform vec2 uG0, uG1; uniform sampler2D uTex;
void main(){
  if(uMode==2){ o = texture(uTex, vUV)*uColor.a; return; }
  vec3 c = uColor.rgb;
  if(uMode==1){ vec2 d = uG1-uG0; float k = clamp(dot(vP-uG0,d)/max(dot(d,d),1e-4),0.0,1.0); c = mix(uColor.rgb, uColor2, k); }
  o = vec4(c*uColor.a, uColor.a);
}`;

const IS_VISUAL = (L) => !['camera', 'light', 'null', 'field', 'audio'].includes(L.type);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = createGL(canvas);
    this.kit = new GLKit(this.gl);
    this.filters = new Filters(this.kit);
    this.s3d = new Scene3D(this.kit);
    this.particles = new Particles();
    this.prog = this.kit.program('draw2d', VS_2D, FS_2D);
    this.heatCache = new WeakMap();
    this.progress = null;
    this.viewCamera = null; // 自定义视图摄像机状态（编辑视图）
    this.stats = { particles: 0 };
  }
  resize(W, H) {
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W; this.canvas.height = H;
      this.progress = null;
    }
  }

  // ---------- 图层展开（含折叠变换的预合成） ----------
  visible(comp, L) {
    if (!L.visible) return false;
    const solo = comp.layers.some((x) => x.solo && IS_VISUAL(x));
    return !solo || L.solo || !IS_VISUAL(L);
  }
  expand(ctx, comp, sample, outer, opacity, depth, out) {
    for (let i = comp.layers.length - 1; i >= 0; i--) {
      const L = comp.layers[i];
      if (!this.visible(comp, L)) continue;
      if (!ctx.scene.active(L, sample.t)) continue;
      const mb = ctx.mb && L.motionBlur;
      const tm = mb ? sample.ts : sample.t;
      if (L.type === 'precomp' && L.precomp.collapse && !L.masks.length && !L.effects.length && !L.matte && depth < 6) {
        const inner = ctx.scene.project.comps[L.precomp.compId];
        if (inner) {
          let xf = m4mul(ctx.scene.world(comp, L, tm), m4translate(-inner.width / 2, -inner.height / 2, 0));
          if (outer) xf = m4mul(outer, xf);
          const child = { t: ctx.scene.innerTime(comp, L, sample.t), ts: ctx.scene.innerTime(comp, L, mb ? sample.ts : sample.t) };
          if (child.t >= -1e-6 && child.t <= inner.duration + 1e-6) this.expand(ctx, inner, child, xf, opacity * ctx.scene.opacity(comp, L, tm), depth + 1, out);
          continue;
        }
      }
      out.push({ comp, layer: L, sample, outer, opacity, mb, t: tm, depth });
    }
    return out;
  }
  matrixOf(ctx, e) {
    const m = ctx.scene.world(e.comp, e.layer, e.t);
    return e.outer ? m4mul(e.outer, m) : m;
  }

  // ---------- 二维绘制 ----------
  layerDrawList(ctx, e) {
    const L = e.layer, { scene } = ctx;
    if (L.type === 'shape') return shapeItems(scene, e.comp, L, e.t);
    if (L.type === 'text') return textItems(scene, e.comp, L, e.t);
    if (L.type === 'solid') return { items: [{ mesh: quadMesh(L.solid.width, L.solid.height), color: scene.value(e.comp, L.id, 'solid.color', e.t), alpha: 1 }], wire: [] };
    if (L.type === 'precomp') {
      const inner = scene.project.comps[L.precomp.compId];
      if (!inner || e.depth > 6) return { items: [], wire: [] };
      const child = {
        t: scene.innerTime(e.comp, L, e.sample.t),
        ts: scene.innerTime(e.comp, L, e.mb ? e.sample.ts : e.sample.t),
        lens: ctx.sample.lens, jitter: ctx.sample.jitter,
      };
      if (child.t < -1e-6 || child.t > inner.duration + 1e-6) return { items: [], wire: [] };
      const img = this.renderComp(ctx, inner, child, false, e.depth + 1);
      return { items: [{ mesh: quadMesh(inner.width, inner.height), texture: img, color: [1, 1, 1], alpha: 1 }], wire: [] };
    }
    return { items: [], wire: [] };
  }
  releaseList(list) { for (const it of list.items) if (it.texture) this.kit.release(it.texture); }

  drawItems2D(ctx, items, matrix, opacity = 1) {
    const gl = this.gl, u = this.prog.u;
    gl.useProgram(this.prog.prog);
    gl.uniform2f(u.uComp, ctx.cw, ctx.ch);
    this.kit.tex(0, this.s3d.dummy().white, u.uTex);
    for (const it of items) {
      const m = it.matrix ? m4mul(matrix, it.matrix) : matrix;
      gl.uniformMatrix4fv(u.uM, false, m);
      const c = it.color;
      gl.uniform4f(u.uColor, c[0], c[1], c[2], Math.max(0, Math.min(1, (it.alpha ?? 1) * opacity)));
      if (it.texture) { gl.uniform1i(u.uMode, 2); this.kit.tex(0, it.texture.tex, u.uTex); }
      else if (it.gradient) {
        gl.uniform1i(u.uMode, 1);
        gl.uniform3fv(u.uColor2, it.gradient.color2);
        gl.uniform2fv(u.uG0, it.gradient.g0); gl.uniform2fv(u.uG1, it.gradient.g1);
      } else gl.uniform1i(u.uMode, 0);
      this.s3d.drawGeo(it);
    }
  }
  raster(ctx, items, matrix, opacity) {
    const { kit } = this, gl = this.gl;
    const ms = kit.target(ctx.W, ctx.H, 'msaa');
    kit.bind(ms, [0, 0, 0, 0]);
    gl.disable(gl.DEPTH_TEST);
    kit.blend('over');
    this.drawItems2D(ctx, items, matrix, opacity);
    kit.blend(null);
    const out = kit.resolve(ms);
    kit.release(ms);
    return out;
  }

  // ---------- 蒙版 ----------
  maskImage(ctx, e, matrix) {
    const L = e.layer;
    const list = L.masks.filter((m) => m.mode !== 'none');
    if (!list.length) return null;
    const { scene } = ctx;
    let acc = null;
    let first = true;
    const scaleXY = Math.hypot(matrix[0], matrix[1]) || 1;
    for (const m of list) {
      const V = (k) => scene.value(e.comp, L.id, `masks.${m.id}.${k}`, e.t);
      const shape = V('path');
      let contours = flattenShape(shape, 0.3);
      const exp = V('expansion');
      let regions = toRegions(contours, 'evenodd');
      if (Math.abs(exp) > 0.05) regions = offsetRegions(regionContours(regions), exp, 'round', 'nonzero');
      const mesh = triMesh(regionsToTriangles(regions));
      let img = this.raster(ctx, mesh.idx.length ? [{ mesh, color: [1, 1, 1], alpha: 1 }] : [], matrix, 1);
      const feather = V('feather');
      if (feather > 0.2) {
        const b = this.filters.blur(img, (feather * scaleXY * ctx.scale) / 3);
        this.kit.release(img);
        img = b;
      }
      const init = first ? (m.mode === 'subtract' || m.mode === 'intersect' ? 1 : 0) : -1;
      const next = this.filters.maskCombine(acc, img, m.mode, m.inverted, V('opacity') / 100, init);
      this.kit.release(img);
      if (acc) this.kit.release(acc);
      acc = next;
      first = false;
    }
    return acc;
  }
  evalEffects(ctx, e) {
    const L = e.layer;
    const out = [];
    for (const fx of L.effects) {
      if (!fx.on || EFFECTS[fx.type]?.control) continue;
      const v = { type: fx.type };
      for (const k of Object.keys(EFFECTS[fx.type].params)) v[k] = ctx.scene.value(e.comp, L.id, `effects.${fx.id}.${k}`, e.t);
      out.push(v);
    }
    return out;
  }
  // 图层在合成空间中的图像（含蒙版与效果，不含不透明度与混合）
  layerImage(ctx, e) {
    const { kit } = this;
    const L = e.layer;
    let img;
    const M = this.matrixOf(ctx, e);
    if (L.type === 'adjustment') {
      // 作为遮罩源时取其蒙版区域
      const mesh = quadMesh(ctx.cw, ctx.ch);
      img = this.raster(ctx, [{ mesh, color: [1, 1, 1], alpha: 1 }], M, 1);
    } else {
      const list = this.layerDrawList(ctx, e);
      img = this.raster(ctx, list.items, M, 1);
      this.releaseList(list);
    }
    if (L.masks.length) {
      const mask = this.maskImage(ctx, e, M);
      if (mask) {
        const out = this.filters.matte(img, mask, 'alpha');
        kit.release(img); kit.release(mask);
        img = out;
      }
    }
    const fx = this.evalEffects(ctx, e);
    if (fx.length) img = this.filters.effects(img, fx, ctx.scale * (e.outer ? Math.hypot(e.outer[0], e.outer[1]) : 1), Math.round(e.t * ctx.fps));
    return img;
  }
  applyMatte(ctx, e, img) {
    const L = e.layer;
    if (!L.matte) return img;
    const m = e.comp.layers.find((x) => x.id === L.matte.layer);
    if (!m || m === L) return img;
    let matte;
    const me = { ...e, layer: m, mb: ctx.mb && m.motionBlur, t: ctx.mb && m.motionBlur ? e.sample.ts : e.sample.t };
    if (!ctx.scene.active(m, e.sample.t)) matte = this.kit.target(ctx.W, ctx.H), this.kit.bind(matte, [0, 0, 0, 0]);
    else if (m.threeD && !ctx.noCamera) matte = this.render3D(ctx, [{ ...me }]);
    else {
      matte = this.layerImage(ctx, me);
      const op = ctx.scene.opacity(e.comp, m, me.t);
      if (op < 0.999) { const o = this.kit.target(ctx.W, ctx.H); this.filters.copy(matte, o, op); this.kit.release(matte); matte = o; }
    }
    const out = this.filters.matte(img, matte, L.matte.mode);
    this.kit.release(matte);
    this.kit.release(img);
    return out;
  }

  // ---------- 三维 ----------
  cameraStates(ctx, comp, sample) {
    if (this.viewCamera && comp === ctx.root) return [this.viewCamera, this.viewCamera];
    const cam = ctx.scene.activeCamera(comp, sample.t);
    if (!cam) { const d = defaultCameraState(comp); return [d, d]; }
    const a = ctx.scene.cameraState(comp, sample.t, cam);
    const b = ctx.mb && comp.motionBlur !== false ? ctx.scene.cameraState(comp, sample.ts, cam) : a;
    return [a, b];
  }
  lights(ctx, comp, sample) {
    const out = [];
    const gather = (c, s, depth) => {
      for (const L of c.layers) {
        if (!this.visible(c, L) || !ctx.scene.active(L, s.t)) continue;
        if (L.type === 'light') {
          const V = (k) => ctx.scene.value(c, L.id, k, s.t);
          const pm = ctx.scene.parentMatrix(c, L, s.t);
          const pos = m4point(pm, V('transform.position'));
          const target = m4point(pm, V('light.target'));
          let dir = [target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]];
          const len = Math.hypot(...dir) || 1;
          dir = dir.map((v) => v / len);
          out.push({ type: L.light.type, pos, dir, color: linColor(V('light.color')), intensity: V('light.intensity') * ctx.scene.opacity(c, L, s.t), castShadow: L.light.castShadow, softness: V('light.softness'), range: V('light.range') });
        } else if (L.type === 'precomp' && L.precomp.collapse && depth < 4) {
          const inner = ctx.scene.project.comps[L.precomp.compId];
          if (inner) gather(inner, { t: ctx.scene.innerTime(c, L, s.t) }, depth + 1);
        }
      }
    };
    gather(comp, sample, 0);
    if (!out.length) out.push({ type: 'directional', pos: [0, 0, 0], dir: [0.45, 0.6, 0.66], color: [1, 0.97, 0.94], intensity: 80, castShadow: false });
    return out;
  }
  heatMesh(ctx, comp, mesh, matrix, fieldId, t) {
    const fl = comp.layers.find((l) => l.id === fieldId);
    if (!fl) return mesh;
    const f = fieldFromLayer(ctx.scene, comp, fl, t);
    const key = `${fieldKey(f)}|${matrix.map((v) => Math.round(v * 20)).join(',')}`;
    const hit = this.heatCache.get(mesh);
    if (hit && hit.key === key) return hit.mesh;
    const heat = new Float32Array(mesh.pos.length / 3);
    for (let i = 0; i < heat.length; i++) {
      const p = m4point(matrix, [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]]);
      heat[i] = Math.max(0, Math.min(1.6, evalField(f, p)[0] * 1.6));
    }
    const out = { pos: mesh.pos, idx: mesh.idx, nrm: mesh.nrm, heat };
    this.heatCache.set(mesh, { key, mesh: out });
    return out;
  }
  render3D(ctx, entries, screenSpace = false) {
    const { scene } = ctx;
    const comp = ctx.comp, sample = ctx.sample;
    const states = screenSpace ? [defaultCameraState(comp), defaultCameraState(comp)] : this.cameraStates(ctx, comp, sample);
    const cams = states.map((st) => makeCamera(st, comp.width, comp.height, { lens: screenSpace ? [0, 0] : sample.lens, jitter: screenSpace ? [0, 0] : sample.jitter, targetW: ctx.W, targetH: ctx.H }));
    const s3 = {
      opaque: [], transparent: [], additive: [], casters: [], particles: [], cams,
      lights: this.lights(ctx, comp, sample),
      env: { preset: comp.env.preset, intensity: scene.value(comp, 'comp', 'env.intensity', sample.t), rotation: scene.value(comp, 'comp', 'env.rotation', sample.t) },
    };
    const temps = [];
    let order = 0;
    for (const e of entries) {
      const L = e.layer;
      const op = scene.opacity(e.comp, L, e.t) * e.opacity;
      if (op <= 0.001) continue;
      const cam = e.mb ? 1 : 0;
      if (L.type === 'geo') {
        const g = layerGeometry(scene, e.comp, L, e.t);
        if (!g || !g.mesh.idx.length) continue;
        const M = this.matrixOf(ctx, e);
        const V = (k) => scene.value(e.comp, L.id, `geo.material.${k}`, e.t);
        const mat = L.geo.material;
        const em = V('emissive') / 100;
        const ec = linColor(V('emissiveColor'));
        const material = {
          base: V('baseColor'), metallic: V('metallic') / 100, roughness: V('roughness') / 100,
          emissive: [ec[0] * em, ec[1] * em, ec[2] * em], opacity: (V('opacity') / 100) * op,
          texture: V('texture') / 100, heatAmount: V('heatAmount') / 100, sideCool: (V('sideCool') || 0) / 100,
        };
        let mesh = g.mesh;
        if (mat.heatField && material.heatAmount > 0 && em > 0) mesh = this.heatMesh(ctx, e.comp, mesh, M, mat.heatField, e.t);
        const item = { mesh, model: M, material, cam, receiveShadow: L.receiveShadow !== false, castShadow: L.castShadow };
        if (material.opacity >= 0.999) s3.opaque.push(item); else s3.transparent.push(item);
        if (L.castShadow && material.opacity > 0.4) s3.casters.push(item);
      } else if (L.type === 'particles') {
        const batch = this.particles.segments(scene, e.comp, L, e.t);
        this.stats.particles += batch.alive;
        if (e.outer) for (let i = 0; i < batch.count; i++) for (const o of [0, 3]) { const p = m4point(e.outer, [batch.data[i * 16 + o], batch.data[i * 16 + o + 1], batch.data[i * 16 + o + 2]]); batch.data.set(p, i * 16 + o); }
        s3.particles.push({ ...batch, cam });
      } else if (IS_VISUAL(L) && L.type !== 'adjustment') {
        const M = this.matrixOf(ctx, e);
        const lit = L.lit;
        if (L.masks.length || L.effects.some((f) => f.on && !EFFECTS[f.type]?.control) || L.matte) {
          // 有蒙版/效果的平面层：先在图层空间成像，再贴到三维平面
          const flatCtx = { ...ctx, cw: comp.width, ch: comp.height };
          const flatE = { ...e, outer: null };
          const local = m4translate(comp.width / 2, comp.height / 2, 0);
          let img = this.layerImageWithMatrix(flatCtx, flatE, local);
          img = this.applyMatte(flatCtx, flatE, img);
          temps.push(img);
          const item = { mesh: quadMesh(comp.width, comp.height), model: m4mul(M, m4translate(0, 0, -0.04 * order++)), texture: img.tex, material: { base: [1, 1, 1], opacity: op, metallic: 0, roughness: 0.8 }, unlit: !lit, flat: true, planar: true, cam, receiveShadow: L.receiveShadow !== false };
          if (L.blend === 'add' || L.blend === 'screen') s3.additive.push(item); else s3.transparent.push(item);
          continue;
        }
        const list = this.layerDrawList(ctx, e);
        for (const it of list.items) {
          let model = it.matrix ? m4mul(M, it.matrix) : M;
          model = m4mul(model, m4translate(0, 0, -0.04 * order++));
          const alpha = (it.alpha ?? 1) * op;
          const item = { mesh: it.mesh, model, material: { base: it.color, opacity: alpha, metallic: 0, roughness: 0.75 }, unlit: !lit, flat: true, planar: true, cam, receiveShadow: L.receiveShadow !== false, castShadow: L.castShadow };
          if (it.texture) { item.texture = it.texture.tex; temps.push(it.texture); }
          if (L.blend === 'add' || L.blend === 'screen') s3.additive.push(item);
          else if (it.texture || alpha < 0.999) s3.transparent.push(item);
          else s3.opaque.push(item);
          if (L.castShadow && alpha > 0.4) s3.casters.push(item);
        }
      }
    }
    const out = this.s3d.render(s3, ctx.W, ctx.H);
    temps.forEach((t) => this.kit.release(t));
    return out;
  }
  layerImageWithMatrix(ctx, e, matrix) {
    const L = e.layer;
    const list = this.layerDrawList(ctx, e);
    let img = this.raster(ctx, list.items, matrix, 1);
    this.releaseList(list);
    if (L.masks.length) {
      const mask = this.maskImage(ctx, e, matrix);
      if (mask) { const out = this.filters.matte(img, mask, 'alpha'); this.kit.release(img); this.kit.release(mask); img = out; }
    }
    const fx = this.evalEffects(ctx, e);
    if (fx.length) img = this.filters.effects(img, fx, ctx.scale, Math.round(e.t * ctx.fps));
    return img;
  }

  // ---------- 合成 ----------
  renderComp(ctxIn, comp, sample, isRoot, depth = 0) {
    const scale = isRoot ? ctxIn.rootScale : ctxIn.rootScale * Math.min(1, ctxIn.root.width / comp.width);
    const W = Math.max(1, Math.round(comp.width * scale)), H = Math.max(1, Math.round(comp.height * scale));
    const ctx = { ...ctxIn, comp, sample, W, H, cw: comp.width, ch: comp.height, scale: W / comp.width, fps: comp.fps, noCamera: false };
    const { kit, filters } = this, gl = this.gl;
    let acc = kit.target(W, H);
    const bg = isRoot ? [comp.bg[0] * comp.bgAlpha, comp.bg[1] * comp.bgAlpha, comp.bg[2] * comp.bgAlpha, comp.bgAlpha] : [0, 0, 0, 0];
    kit.bind(acc, bg);
    const entries = this.expand(ctx, comp, sample, null, 1, depth, []);
    // 轨道遮罩源不单独合成（除非其可见性打开且未被引用）
    const over = (img, op, blend) => {
      if (!blend || blend === 'normal') filters.copy(img, acc, op, 'over');
      else {
        const out = filters.blendModes(img, acc, blend, op);
        kit.release(acc);
        acc = out;
      }
      kit.release(img);
    };
    let batch = null;
    const flush = () => {
      if (!batch) return;
      const img = kit.resolve(batch);
      kit.release(batch);
      batch = null;
      over(img, 1, 'normal');
    };
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const L = e.layer;
      if (!IS_VISUAL(L)) continue;
      const is3 = L.threeD && L.type !== 'adjustment';
      if (is3) {
        flush();
        const special = (x) => x.layer.type === 'geo' && (x.layer.effects.some((f) => f.on) || x.layer.matte || x.layer.masks.length);
        if (special(e)) {
          let img = this.render3D(ctx, [e]);
          if (L.masks.length) { const mask = this.maskImage(ctx, e, this.matrixOf(ctx, e)); if (mask) { const o = filters.matte(img, mask, 'alpha'); kit.release(img); kit.release(mask); img = o; } }
          const fx = this.evalEffects(ctx, e);
          if (fx.length) img = filters.effects(img, fx, ctx.scale, Math.round(e.t * ctx.fps));
          img = this.applyMatte(ctx, e, img);
          over(img, 1, L.blend);
          continue;
        }
        // 收集连续的三维层（非可见三维层不打断分组）
        const group = [e];
        while (i + 1 < entries.length) {
          const n = entries[i + 1];
          if (!IS_VISUAL(n.layer)) { i++; continue; }
          if (!n.layer.threeD || n.layer.type === 'adjustment' || special(n)) break;
          group.push(n);
          i++;
        }
        over(this.render3D(ctx, group), 1, 'normal');
        continue;
      }
      if (L.type === 'particles') { flush(); over(this.render3D(ctx, [e], true), 1, L.blend); continue; }
      const op = ctx.scene.opacity(e.comp, L, e.t) * e.opacity;
      if (L.type === 'adjustment') {
        flush();
        const fx = this.evalEffects(ctx, e);
        if (!fx.length || op <= 0.001) continue;
        const effected = filters.effects(filters.clone(acc), fx, ctx.scale, Math.round(e.t * ctx.fps));
        let mask = L.masks.length ? this.maskImage(ctx, e, this.matrixOf(ctx, e)) : null;
        if (L.matte) {
          const full = kit.target(W, H);
          kit.bind(full, [1, 1, 1, 1]);
          let m = mask ? filters.matte(full, mask, 'alpha') : full;
          if (mask) { kit.release(full); kit.release(mask); }
          mask = this.applyMatte(ctx, e, m);
        }
        const out = filters.mix(acc, effected, op, mask);
        kit.release(acc); kit.release(effected); if (mask) kit.release(mask);
        acc = out;
        continue;
      }
      if (op <= 0.001) continue;
      const simple = !L.masks.length && !L.matte && L.blend === 'normal' && op >= 0.999 && !this.evalEffects(ctx, e).length;
      if (simple) {
        const list = this.layerDrawList(ctx, e);
        if (!batch) { batch = kit.target(W, H, 'msaa'); kit.bind(batch, [0, 0, 0, 0]); }
        else kit.bind(batch);
        gl.disable(gl.DEPTH_TEST);
        kit.blend('over');
        this.drawItems2D(ctx, list.items, this.matrixOf(ctx, e), 1);
        kit.blend(null);
        this.releaseList(list);
        continue;
      }
      flush();
      let img = this.layerImage(ctx, e);
      img = this.applyMatte(ctx, e, img);
      over(img, op, L.blend);
    }
    flush();
    return acc;
  }

  // ---------- 帧与采样 ----------
  needsSampling(scene, comp, t, depth = 0) {
    if (depth === 0 && !this.viewCamera) {
      const cam = scene.activeCamera(comp, t);
      if (cam && cam.camera.dofOn && scene.value(comp, cam.id, 'camera.aperture', t) > 0.5 && comp.layers.some((L) => L.threeD && IS_VISUAL(L))) return true;
      if (cam && comp.motionBlur && comp.layers.some((L) => L.motionBlur && L.threeD && IS_VISUAL(L)) && cam) return true;
    }
    if (!comp.motionBlur && depth === 0) return false;
    return comp.layers.some((L) => {
      if (!L.visible || !scene.active(L, t)) return false;
      if (L.motionBlur && IS_VISUAL(L)) return true;
      if (L.type === 'precomp' && depth < 4) { const c = scene.project.comps[L.precomp.compId]; return !!c && this.needsSampling(scene, c, scene.innerTime(comp, L, t), depth + 1); }
      return false;
    });
  }
  sampleAt(comp, t, i, N) {
    if (N <= 1) return { t, ts: t, lens: [0, 0], jitter: [0, 0] };
    const u = (i + 0.5) / N;
    const ts = t + (comp.shutterPhase + comp.shutterAngle * u) / 360 / comp.fps;
    const j = (i * 13 + 5) % N;
    const r = Math.sqrt((j + 0.5) / N), a = j * 2.39996323;
    return { t, ts: Math.max(0, ts), lens: [r * Math.cos(a), r * Math.sin(a)], jitter: [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] };
  }
  order(N) {
    const bits = Math.ceil(Math.log2(Math.max(1, N)));
    const out = [];
    for (let i = 0; i < 1 << bits; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      if (r < N) out.push(r);
    }
    return out;
  }
  makeCtx(scene, comp, W) {
    return { scene, root: comp, rootScale: W / comp.width, mb: comp.motionBlur };
  }
  /**
   * 渲染一帧到画布。samples: 最大子采样数；progressive: 分批累积
   * 返回 true 表示该帧已完成
   */
  renderFrame(scene, comp, t, { samples = 1, progressive = false, batch = 2, checker = true, key = '' } = {}) {
    const W = this.canvas.width, H = this.canvas.height;
    this.stats.particles = 0;
    const need = samples > 1 && this.needsSampling(scene, comp, t);
    const N = need ? samples : 1;
    const ctx = this.makeCtx(scene, comp, W);
    const sizeKeys = new Set([`${W}x${H}`]);
    void sizeKeys;
    if (N === 1) {
      this.progress = null;
      const img = this.renderComp(ctx, comp, this.sampleAt(comp, t, 0, 1), true);
      this.filters.present(img, checker && comp.bgAlpha < 0.999);
      this.lastFrame = img;
      this.kit.release(img);
      return true;
    }
    const pkey = `${key}|${comp.id}|${t}|${N}|${W}x${H}`;
    if (!progressive) {
      this.progress = null;
      const acc = this.kit.target(W, H);
      this.kit.bind(acc, [0, 0, 0, 0]);
      for (let i = 0; i < N; i++) {
        const img = this.renderComp(ctx, comp, this.sampleAt(comp, t, i, N), true);
        this.filters.copy(img, acc, 1 / N, 'add');
        this.kit.release(img);
      }
      this.filters.present(acc, checker && comp.bgAlpha < 0.999);
      this.kit.release(acc);
      return true;
    }
    let p = this.progress;
    if (!p || p.key !== pkey) {
      if (p) this.kit.release(p.acc);
      const acc = this.kit.target(W, H);
      this.kit.bind(acc, [0, 0, 0, 0]);
      p = this.progress = { key: pkey, acc, done: 0, order: this.order(N) };
    }
    const end = Math.min(N, p.done + (p.done === 0 ? 1 : batch));
    for (let k = p.done; k < end; k++) {
      const i = p.order[k];
      const img = this.renderComp(ctx, comp, this.sampleAt(comp, t, i, N), true);
      this.filters.copy(img, p.acc, 1 / N, 'add');
      this.kit.release(img);
    }
    p.done = end;
    if (p.done < N) {
      const tmp = this.kit.target(W, H);
      this.filters.copy(p.acc, tmp, N / p.done);
      this.filters.present(tmp, checker && comp.bgAlpha < 0.999);
      this.kit.release(tmp);
      return false;
    }
    this.filters.present(p.acc, checker && comp.bgAlpha < 0.999);
    return true;
  }
  invalidate() { if (this.progress) { this.kit.release(this.progress.acc); this.progress = null; } }
  // 读取当前画布某像素（用于测试与取色）
  readPixel(x, y) {
    const gl = this.gl, out = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(x, this.canvas.height - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return Array.from(out);
  }
}
export { memo, rectPath, flattenPath, m4ident };
