// 画布视口：成像 + 叠加层（选择框、手柄、运动路径、场/灯光/摄像机）+ 直接操作工具
import { store } from '../core/store.js';
import { Renderer } from '../render/renderer.js';
import { makeCamera, defaultCameraState } from '../render/camera.js';
import { h, menu, select, clear, toast } from './dom.js';
import * as A from './actions.js';
import { setKey, hasKeys, isAnimated, spatialTangentsOf, cloneVal } from '../core/anim.js';
import { m4mul, m4invert, m4point, m4dir, DEG } from '../core/math.js';
import { evalShape, shapesToContours } from '../geom/shapes.js';
import { layerGeometry, meshBVH, layerPins } from '../geom/geometry.js';
import { meshBounds } from '../geom/mesh.js';
import { textUnits, shapeItems, textItems } from '../render/draw.js';
import { flattenPath, pointInContours, distToContours, rectPath, ellipsePath, polygonPath, starPath } from '../geom/path.js';
import { LAYER_TYPES } from '../core/project.js';

const VIEW_MODES = [['camera', '活动摄像机'], ['custom', '自定义视图'], ['top', '顶视图'], ['left', '左视图'], ['front', '正视图']];
const AXIS_COLORS = ['#ff5a52', '#56d364', '#4c9dff'];
const isVisual = (l) => !['camera', 'light', 'null', 'field', 'audio'].includes(l.type);

export class Viewport {
  constructor(app) {
    this.app = app;
    this.handles = [];
    this.drag = null;
    this.tool = null;
    this.penPath = null;
    this.hover = null;
    this.editPathLayer = null;
    this.playSamples = 6;
    this.shapeKind = 'rect';
    this.maskMode = false;
    this.scale = 1; this.ox = 0; this.oy = 0;
    this.build();
  }
  build() {
    this.gl = h('canvas', { class: 'vp-gl' });
    this.overlay = h('canvas', { class: 'vp-overlay', tabindex: '0', 'aria-label': '合成画布' });
    this.stage = h('div', { class: 'vp-stage' }, this.gl, this.overlay);
    this.bar = h('div', { class: 'vp-bar' });
    this.status = h('div', { class: 'vp-status' });
    this.el = h('section', { class: 'viewport', 'aria-label': '画布' }, this.bar, this.stage, this.status);
    this.renderer = new Renderer(this.gl);
    this.ctx = this.overlay.getContext('2d');
    this.overlay.addEventListener('pointerdown', (e) => this.onDown(e));
    this.overlay.addEventListener('pointermove', (e) => this.onMove(e));
    this.overlay.addEventListener('pointerup', (e) => this.onUp(e));
    this.overlay.addEventListener('pointercancel', (e) => this.onUp(e));
    this.overlay.addEventListener('dblclick', (e) => this.onDouble(e));
    this.overlay.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.overlay.addEventListener('contextmenu', (e) => this.onContext(e));
    new ResizeObserver(() => this.app.invalidate()).observe(this.stage);
    this.buildBar();
  }
  buildBar() {
    const v = store.view;
    clear(this.bar);
    const toggle = (key, label, title) => h('button', { class: `chip${v[key] ? ' on' : ''}`, type: 'button', title, onclick: () => { v[key] = !v[key]; this.buildBar(); this.app.invalidate(); } }, label);
    this.crumb = h('div', { class: 'vp-crumb' });
    this.bar.append(
      this.crumb,
      h('span', { class: 'spacer' }),
      select(VIEW_MODES, v.mode, (m) => { v.mode = m; if (m !== 'camera') this.resetOrbit(m); this.renderer.invalidate(); this.app.invalidate(); }, { class: 'vp-select', title: '三维视图' }),
      toggle('overlays', '辅助', '显示路径、控制点、场范围、灯光和摄像机（Ctrl+Shift+H）'),
      toggle('grid', '网格', '网格与参考线'),
      toggle('wireframe', '线框', '显示变形网格与三角化结果'),
      toggle('safe', '安全框', '标题安全框'),
      select([['1', '完整分辨率'], ['0.5', '二分之一'], ['0.33', '三分之一']], String(v.resolution), (r) => { v.resolution = Number(r); this.app.invalidate(); }, { class: 'vp-select', title: '预览分辨率' }),
      select([['fit', '适合'], ['25', '25%'], ['50', '50%'], ['100', '100%'], ['200', '200%']], String(v.zoom), (z) => { v.zoom = z === 'fit' ? 'fit' : Number(z); v.pan = [0, 0]; this.app.invalidate(); }, { class: 'vp-select', title: '缩放' }),
    );
    this.updateCrumb();
  }
  updateCrumb() {
    if (!this.crumb) return;
    clear(this.crumb);
    const comps = store.project.comps;
    for (const id of store.project.compOrder) {
      if (!comps[id]) continue;
      this.crumb.append(h('button', { class: `crumb${id === store.compId ? ' on' : ''}`, type: 'button', title: `打开 ${comps[id].name}`, onclick: () => store.openComp(id) }, comps[id].name));
    }
  }
  resetOrbit(mode) {
    const o = store.view.orbit;
    o.target = null;
    if (mode === 'top') { o.yaw = 0; o.pitch = -90; }
    else if (mode === 'left') { o.yaw = 90; o.pitch = 0; }
    else if (mode === 'front') { o.yaw = 0; o.pitch = 0; }
    else { o.yaw = -32; o.pitch = -24; }
    o.dist = 1.6;
  }
  viewState() {
    const comp = store.comp, o = store.view.orbit;
    const base = defaultCameraState(comp);
    const target = o.target || [comp.width / 2, comp.height / 2, 0];
    const dist = Math.hypot(base.pos[2]) * o.dist;
    const yaw = o.yaw * DEG, pitch = Math.max(-90, Math.min(90, o.pitch)) * DEG;
    const pos = [target[0] - Math.sin(yaw) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] - Math.cos(yaw) * Math.cos(pitch) * dist];
    return { pos, poi: target.slice(), roll: 0, fov: base.fov, focus: dist, aperture: 0 };
  }
  camera() {
    const comp = store.comp, t = store.time;
    let st;
    if (store.view.mode !== 'camera') st = this.viewState();
    else { const cam = store.scene.activeCamera(comp, t); st = cam ? store.scene.cameraState(comp, t, cam) : defaultCameraState(comp); }
    return makeCamera(st, comp.width, comp.height);
  }

  // ---------- 布局与渲染 ----------
  layout() {
    const comp = store.comp;
    const W = this.stage.clientWidth, H = this.stage.clientHeight;
    if (!W || !H) return false;
    const pad = store.exporting ? 8 : 24;
    const fit = Math.max(0.02, Math.min((W - pad) / comp.width, (H - pad) / comp.height));
    const s = store.view.zoom === 'fit' ? fit : store.view.zoom / 100;
    this.scale = s;
    this.ox = Math.round((W - comp.width * s) / 2 + store.view.pan[0]);
    this.oy = Math.round((H - comp.height * s) / 2 + store.view.pan[1]);
    const dpr = window.devicePixelRatio || 1;
    const res = store.exporting ? 1 : store.view.resolution;
    const cw = Math.max(2, Math.round(Math.min(comp.width * s * dpr, comp.width * Math.max(1, Math.min(2, s))) * res));
    const ch = Math.max(2, Math.round((cw * comp.height) / comp.width));
    this.renderer.resize(cw, ch);
    Object.assign(this.gl.style, { left: `${this.ox}px`, top: `${this.oy}px`, width: `${comp.width * s}px`, height: `${comp.height * s}px` });
    const ow = Math.round(W * dpr), oh = Math.round(H * dpr);
    if (this.overlay.width !== ow || this.overlay.height !== oh) { this.overlay.width = ow; this.overlay.height = oh; }
    this.dpr = dpr;
    return true;
  }
  // 返回 true 表示当前帧已累积完成
  render({ samples } = {}) {
    if (!this.layout()) return true;
    const comp = store.comp;
    const r = this.renderer;
    r.viewCamera = store.view.mode === 'camera' ? null : this.viewState();
    r.particles.sync(store);
    const busy = store.playing || !!this.drag || !!store.editing;
    const N = samples || (busy ? (store.playing ? this.playSamples : 1) : 16);
    const t0 = performance.now();
    const done = r.renderFrame(store.scene, comp, store.time, {
      samples: N, progressive: !store.playing && !store.exporting && !samples, batch: 3,
      key: `${store.rev}|${store.view.mode}|${JSON.stringify(store.view.orbit)}`,
    });
    if (store.playing) {
      const ms = performance.now() - t0;
      if (ms > 26 && this.playSamples > 1) this.playSamples = Math.max(1, this.playSamples - 1);
      else if (ms < 9 && this.playSamples < 8) this.playSamples++;
    }
    this.drawOverlay();
    this.updateStatus();
    return done;
  }
  updateStatus() {
    const sel = store.selectedLayers();
    const comp = store.comp;
    let hint;
    const tool = store.view.tool;
    if (tool === 'pen') hint = this.penPath ? '单击添加顶点（拖动拉出切线）· 单击首点闭合 · 回车结束 · Esc 取消' : '钢笔：选中形状图层时画路径，选中其他图层时画蒙版';
    else if (tool === 'rect' || tool === 'ellipse') hint = '拖动绘制；选中非形状图层时生成蒙版（Shift 保持比例）';
    else if (tool === 'pin') hint = sel.length ? '单击图层放置图钉，拖动图钉变形；右键删除' : '先选中一个图层，再放置图钉';
    else if (tool === 'camera') hint = '左键环绕 · Shift/右键平移 · 滚轮推拉';
    else if (tool === 'hand') hint = '拖动平移画布';
    else if (tool === 'zoom') hint = '单击放大，Alt 单击缩小';
    else if (tool === 'text') hint = '单击画布新建文字图层';
    else if (!sel.length) hint = '未选择图层 · 单击画布中的对象或时间轴中的图层';
    else if (sel.length > 1) hint = `已选 ${sel.length} 个图层 · 拖动整体移动 · Ctrl+Shift+C 预合成 · Ctrl+D 复制`;
    else hint = `${sel[0].name}（${LAYER_TYPES[sel[0].type].name}）· 拖动移动 · 方块缩放 · 圆点旋转 · Y 移锚点`;
    const text = `${hint}`;
    if (this.status.dataset.text !== text) { this.status.dataset.text = text; this.status.textContent = text; this.status.append(h('span', { class: 'spacer' }), h('span', { class: 'vp-meta' })); }
    const meta = this.status.querySelector('.vp-meta');
    const parts = [`${comp.width}×${comp.height}`, `${comp.fps} fps`];
    if (this.renderer.stats.particles) parts.push(`粒子 ${this.renderer.stats.particles}`);
    const errs = store.scene.errors.size;
    if (errs) parts.push(`表达式错误 ${errs}`);
    if (meta) meta.textContent = parts.join(' · ');
  }

  // ---------- 坐标 ----------
  toScreen(p) { return [this.ox + p[0] * this.scale, this.oy + p[1] * this.scale]; }
  toComp(x, y) { return [(x - this.ox) / this.scale, (y - this.oy) / this.scale]; }
  world(layer, t = store.time) { return store.scene.world(store.comp, layer, t); }
  // 世界点 → 屏幕
  ws(w, is3d, cam) {
    if (!is3d) return this.toScreen(w);
    const p = cam.project(w);
    return p[2] <= cam.near ? null : this.toScreen(p);
  }
  // 图层局部点 → 屏幕
  ls(layer, p, M, cam) { return this.ws(m4point(M, p), layer.threeD, cam); }
  // 屏幕合成坐标 → 图层局部（三维层与 z=planeZ 平面求交）
  toLocal(layer, c, M, cam, planeZ = 0) {
    const inv = m4invert(M);
    if (!layer.threeD) return m4point(inv, [c[0], c[1], 0]);
    const ray = cam.ray(c[0], c[1]);
    const o = m4point(inv, ray.o), d = m4dir(inv, ray.d);
    const s = Math.abs(d[2]) < 1e-9 ? 0 : (planeZ - o[2]) / d[2];
    return [o[0] + d[0] * s, o[1] + d[1] * s, planeZ];
  }

  // 图层局部包围盒
  bounds(layer, t = store.time) {
    const comp = store.comp, scene = store.scene;
    const box = (x0, y0, x1, y1, z0 = 0, z1 = 0) => ({ x0, y0, x1, y1, z0, z1 });
    const fromContours = (cs, pad = 0) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const c of cs) for (const p of c.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      return x0 > x1 ? null : box(x0 - pad, y0 - pad, x1 + pad, y1 + pad);
    };
    if (layer.type === 'shape') {
      const pad = layer.shape.stroke.on ? scene.value(comp, layer.id, 'shape.stroke.width', t) / 2 : 0;
      if (layer.pins.length) { const it = shapeItems(scene, comp, layer, t); return fromContours(it.items.map((i) => ({ pts: meshPts(i.mesh) }))) || box(-40, -40, 40, 40); }
      return fromContours(shapesToContours(evalShape(scene, comp, layer, t)), pad) || box(-40, -40, 40, 40);
    }
    if (layer.type === 'text') {
      const { units } = textUnits(scene, comp, layer, t);
      const pts = [];
      for (const u of units) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = m4point(u.matrix, [(sx * u.w) / 2, (sy * u.h) / 2, 0]); pts.push(p); }
      return fromContours([{ pts }]) || box(-60, -40, 60, 40);
    }
    if (layer.type === 'solid') return box(-layer.solid.width / 2, -layer.solid.height / 2, layer.solid.width / 2, layer.solid.height / 2);
    if (layer.type === 'precomp') { const c = scene.project.comps[layer.precomp.compId]; return c ? box(-c.width / 2, -c.height / 2, c.width / 2, c.height / 2) : null; }
    if (layer.type === 'adjustment') return box(-comp.width / 2, -comp.height / 2, comp.width / 2, comp.height / 2);
    if (layer.type === 'geo') {
      const g = layerGeometry(scene, comp, layer, t);
      if (!g || !g.mesh.pos.length) return box(-50, -50, 50, 50);
      const b = meshBounds(g.mesh.pos);
      return box(b.min[0], b.min[1], b.max[0], b.max[1], b.min[2], b.max[2]);
    }
    if (layer.type === 'null') return box(-40, -40, 40, 40);
    if (layer.type === 'field') { const r = scene.value(comp, layer.id, 'field.radius', t); return box(-r, -r, r, r); }
    if (layer.type === 'particles') return box(-30, -30, 30, 30);
    return null;
  }

  // ---------- 叠加层 ----------
  drawOverlay() {
    const c = this.ctx, dpr = this.dpr || 1;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.overlay.width, this.overlay.height);
    this.handles = [];
    const comp = store.comp, t = store.time, v = store.view;
    const s = this.scale;
    // 合成边界
    c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1;
    c.strokeRect(this.ox - 0.5, this.oy - 0.5, comp.width * s + 1, comp.height * s + 1);
    if (store.exporting && !store.selection.length) return;
    if (v.grid) {
      c.strokeStyle = 'rgba(255,255,255,0.09)';
      c.beginPath();
      const step = comp.width / 16;
      for (let x = step; x < comp.width; x += step) { c.moveTo(this.ox + x * s, this.oy); c.lineTo(this.ox + x * s, this.oy + comp.height * s); }
      for (let y = step; y < comp.height; y += step) { c.moveTo(this.ox, this.oy + y * s); c.lineTo(this.ox + comp.width * s, this.oy + y * s); }
      c.stroke();
      c.strokeStyle = 'rgba(79,179,191,0.45)';
      c.beginPath();
      c.moveTo(this.ox + (comp.width / 2) * s, this.oy); c.lineTo(this.ox + (comp.width / 2) * s, this.oy + comp.height * s);
      c.moveTo(this.ox, this.oy + (comp.height / 2) * s); c.lineTo(this.ox + comp.width * s, this.oy + (comp.height / 2) * s);
      c.stroke();
    }
    if (v.safe) {
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      for (const k of [0.05, 0.1]) c.strokeRect(this.ox + comp.width * s * k, this.oy + comp.height * s * k, comp.width * s * (1 - 2 * k), comp.height * s * (1 - 2 * k));
    }
    if (!v.overlays) return;
    const cam = this.camera();
    if (v.mode !== 'camera') this.drawFloorGrid(cam);
    const sel = new Set(store.selection);
    for (const L of comp.layers) {
      if (!L.visible || !store.scene.active(L, t)) continue;
      try {
        if (L.type === 'camera') this.drawCamera(L, cam, sel.has(L.id));
        else if (L.type === 'light') this.drawLight(L, cam, sel.has(L.id));
        else if (L.type === 'field') this.drawField(L, cam, sel.has(L.id));
        else if (L.type === 'null' && !sel.has(L.id)) this.drawNull(L, cam);
      } catch (e) { console.warn(e); }
    }
    for (const id of store.selection) {
      const L = store.layer(id);
      if (!L || L.type === 'audio') continue;
      try {
        this.drawMotionPath(L, cam, id === store.selection[store.selection.length - 1]);
        if (!store.scene.active(L, t)) continue;
        if (L.type === 'particles') this.drawEmitters(L, cam);
        this.drawSelection(L, cam, store.selection.length === 1);
        if (L.masks.length) this.drawPaths(L, cam, L.masks.map((m) => ({ path: `masks.${m.id}.path`, color: '#ffd24a', label: m.name })));
        if (L.type === 'shape' && (v.tool === 'pen' || this.editPathLayer === L.id)) this.drawPaths(L, cam, L.shape.items.filter((i) => i.type === 'path').map((i) => ({ path: `shape.items.${i.id}.path`, color: '#4fd0ff' })));
        if (L.pins && L.pins.length) this.drawPins(L, cam);
        if (v.wireframe) this.drawWire(L, cam);
      } catch (e) { console.warn(e); }
    }
    if (v.wireframe && !store.selection.length) for (const L of comp.layers) if (L.visible && L.pins?.length && store.scene.active(L, t)) this.drawWire(L, cam);
    if (this.penPath) this.drawPenPreview(cam);
    if (this.drag && this.drag.rect) {
      const [a, b] = this.drag.rect;
      const p = this.toScreen(a), q = this.toScreen(b);
      c.strokeStyle = '#ff7a2b'; c.setLineDash([5, 3]);
      if (this.drag.ellipse) { c.beginPath(); c.ellipse((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.abs(q[0] - p[0]) / 2, Math.abs(q[1] - p[1]) / 2, 0, 0, 7); c.stroke(); }
      else c.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]);
      c.setLineDash([]);
    }
  }
  poly(points, close = false) {
    const c = this.ctx;
    c.beginPath();
    let started = false;
    for (const p of points) {
      if (!p) { started = false; continue; }
      if (!started) { c.moveTo(p[0], p[1]); started = true; } else c.lineTo(p[0], p[1]);
    }
    if (close) c.closePath();
    c.stroke();
  }
  dot(p, r, fill, stroke) {
    const c = this.ctx;
    c.beginPath(); c.arc(p[0], p[1], r, 0, 7);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.stroke(); }
  }
  square(p, r, fill, stroke = '#111') {
    const c = this.ctx;
    c.fillStyle = fill; c.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
    c.strokeStyle = stroke; c.strokeRect(p[0] - r + 0.5, p[1] - r + 0.5, r * 2 - 1, r * 2 - 1);
  }
  label(text, p, color = '#d6d3cd') {
    const c = this.ctx;
    c.font = '11px "Noto Sans SC UI", sans-serif';
    const w = c.measureText(text).width;
    c.fillStyle = 'rgba(16,16,18,0.78)'; c.fillRect(p[0] - 3, p[1] - 11, w + 6, 15);
    c.fillStyle = color; c.fillText(text, p[0], p[1]);
  }
  drawFloorGrid(cam) {
    const c = this.ctx, comp = store.comp;
    c.strokeStyle = 'rgba(150,160,180,0.13)'; c.lineWidth = 1;
    const y = comp.height;
    for (let i = -6; i <= 6; i++) {
      const x = comp.width / 2 + i * 200;
      this.poly([this.ws([x, y, -1200], true, cam), this.ws([x, y, 1200], true, cam)]);
      this.poly([this.ws([comp.width / 2 - 1200, y, i * 200], true, cam), this.ws([comp.width / 2 + 1200, y, i * 200], true, cam)]);
    }
    // 合成画面边框（z=0）
    c.strokeStyle = 'rgba(255,122,43,0.35)';
    this.poly([[0, 0, 0], [comp.width, 0, 0], [comp.width, comp.height, 0], [0, comp.height, 0]].map((p) => this.ws(p, true, cam)), true);
  }
  drawSelection(L, cam, full) {
    const c = this.ctx, M = this.world(L);
    if (L.type === 'camera' || L.type === 'light') return;
    const b = this.bounds(L);
    if (!b) return;
    const color = '#ff7a2b';
    c.strokeStyle = color; c.lineWidth = 1.2;
    const is3box = L.threeD && b.z1 - b.z0 > 1;
    if (is3box) {
      const corners = [];
      for (const z of [b.z0, b.z1]) for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) corners.push(this.ls(L, [x, y, z], M, cam));
      this.poly(corners.slice(0, 4), true); this.poly(corners.slice(4), true);
      for (let i = 0; i < 4; i++) this.poly([corners[i], corners[i + 4]]);
    } else if (L.type !== 'field') {
      this.poly([[b.x0, b.y0, 0], [b.x1, b.y0, 0], [b.x1, b.y1, 0], [b.x0, b.y1, 0]].map((p) => this.ls(L, p, M, cam)), true);
    }
    const anchor = store.scene.value(store.comp, L.id, 'transform.anchorPoint', store.time);
    const ap = this.ls(L, [anchor[0], anchor[1], L.threeD ? anchor[2] || 0 : 0], M, cam);
    if (!full) { if (ap) this.dot(ap, 3, color); return; }
    const tool = store.view.tool;
    // 缩放手柄
    if (L.type !== 'field' && L.type !== 'particles' && (tool === 'select' || tool === 'rotate')) {
      const z = is3box ? b.z0 : 0;
      const xs = [b.x0, (b.x0 + b.x1) / 2, b.x1], ys = [b.y0, (b.y0 + b.y1) / 2, b.y1];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (i === 1 && j === 1) continue;
        const p = this.ls(L, [xs[i], ys[j], z], M, cam);
        if (!p) continue;
        this.square(p, 3.5, '#fff', color);
        this.handles.push({ x: p[0], y: p[1], r: 6, type: 'scale', id: L.id, h: [xs[i], ys[j], z], axis: i === 1 ? 'y' : j === 1 ? 'x' : 'xy', cursor: i === 1 ? 'ns-resize' : j === 1 ? 'ew-resize' : 'nwse-resize' });
      }
      // 旋转手柄
      const top = this.ls(L, [(b.x0 + b.x1) / 2, b.y0, z], M, cam), mid = this.ls(L, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, z], M, cam);
      if (top && mid) {
        const d = [top[0] - mid[0], top[1] - mid[1]], len = Math.hypot(...d) || 1;
        const rp = [top[0] + (d[0] / len) * 22, top[1] + (d[1] / len) * 22];
        c.strokeStyle = color; this.poly([top, rp]);
        this.dot(rp, 5, '#1c1c20', color);
        this.handles.push({ x: rp[0], y: rp[1], r: 8, type: 'rotate', id: L.id, cursor: 'grab' });
      }
    }
    // 锚点
    if (ap) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.4;
      this.dot(ap, 4.5, 'rgba(0,0,0,0.5)', '#fff');
      this.poly([[ap[0] - 9, ap[1]], [ap[0] + 9, ap[1]]]); this.poly([[ap[0], ap[1] - 9], [ap[0], ap[1] + 9]]);
      if (tool === 'anchor') this.handles.push({ x: ap[0], y: ap[1], r: 10, type: 'anchor', id: L.id, cursor: 'move' });
    }
    // 三维坐标轴
    if (L.threeD && ap && L.type !== 'particles') {
      const pos = store.scene.value(store.comp, L.id, 'transform.position', store.time);
      const origin = m4point(store.scene.parentMatrix(store.comp, L, store.time), pos);
      const depth = cam.project(origin)[2];
      const len = (depth / cam.zoom) * (64 / Math.max(0.05, this.scale)); // 轴长约 64 屏幕像素
      for (let i = 0; i < 3; i++) {
        const dir = [M[i * 4], M[i * 4 + 1], M[i * 4 + 2]];
        const n = Math.hypot(...dir) || 1;
        const end = [origin[0] + (dir[0] / n) * len, origin[1] + (dir[1] / n) * len, origin[2] + (dir[2] / n) * len];
        const a = this.ws(origin, true, cam), e = this.ws(end, true, cam);
        if (!a || !e) continue;
        c.strokeStyle = AXIS_COLORS[i]; c.lineWidth = 2;
        this.poly([a, e]);
        this.dot(e, tool === 'rotate' ? 6 : 4, tool === 'rotate' ? '#1c1c20' : AXIS_COLORS[i], AXIS_COLORS[i]);
        c.fillStyle = AXIS_COLORS[i]; c.font = 'bold 11px sans-serif'; c.fillText('XYZ'[i], e[0] + 6, e[1] - 4);
        this.handles.push({ x: e[0], y: e[1], r: 10, type: tool === 'rotate' ? 'rotaxis' : 'axis', id: L.id, axis: i, a, e, dir: dir.map((q) => q / n), len, cursor: 'move' });
      }
      c.lineWidth = 1.2;
    }
  }
  drawMotionPath(L, cam, primary) {
    const c = this.ctx, comp = store.comp, scene = store.scene, t = store.time;
    const paths = [['transform.position', '#ff7a2b']];
    if (L.type === 'camera') paths.push(['camera.pointOfInterest', '#4fb3bf']);
    for (const [path, color] of paths) {
      const prop = store.prop(L.id, path);
      if (!prop || !isAnimated(prop)) continue;
      const keys = prop.keys || [];
      const exprOn = prop.expr && prop.exprOn !== false;
      if (keys.length < 2 && !exprOn) continue;
      const pm = scene.parentMatrix(comp, L, t);
      const is3 = L.threeD || L.type === 'camera' || L.type === 'light';
      const scr = (p) => this.ws(m4point(pm, [p[0], p[1], p[2] || 0]), is3, cam);
      const t0 = exprOn ? comp.workStart : keys[0].t, t1 = exprOn ? comp.workEnd : keys[keys.length - 1].t;
      const n = Math.min(600, Math.max(2, Math.ceil((t1 - t0) * comp.fps) * 2));
      const pts = [], dots = [];
      for (let i = 0; i <= n; i++) {
        const tt = t0 + ((t1 - t0) * i) / n;
        const p = scr(scene.value(comp, L.id, path, tt));
        pts.push(p);
        if (i % 2 === 0 && p) dots.push(p);
      }
      c.strokeStyle = color; c.lineWidth = 1; this.poly(pts);
      for (const p of dots) { c.fillStyle = color; c.fillRect(p[0] - 1, p[1] - 1, 2, 2); }
      const selected = new Set(store.selectedKeys.filter((k) => k.o === L.id && k.p === path).map((k) => k.id));
      keys.forEach((k, i) => {
        const p = scr(k.v);
        if (!p) return;
        const isSel = selected.has(k.id);
        if (prop.spatial && (isSel || (primary && keys.length <= 12))) {
          const [si, so] = spatialTangentsOf(keys, i);
          for (const [side, tan] of [['si', si], ['so', so]]) {
            if ((side === 'si' && i === 0) || (side === 'so' && i === keys.length - 1)) continue;
            if (Math.hypot(tan[0], tan[1], tan[2] || 0) < 0.5) continue;
            const q = scr([k.v[0] + tan[0], k.v[1] + tan[1], (k.v[2] || 0) + (tan[2] || 0)]);
            if (!q) continue;
            c.strokeStyle = 'rgba(255,255,255,0.6)'; this.poly([p, q]);
            this.dot(q, 3.5, '#fff', color);
            this.handles.push({ x: q[0], y: q[1], r: 7, type: 'mpTan', id: L.id, path, key: k.id, side, cursor: 'move' });
          }
        }
        this.square(p, isSel ? 4.5 : 3.5, isSel ? '#fff' : color);
        this.handles.push({ x: p[0], y: p[1], r: 7, type: 'mpKey', id: L.id, path, key: k.id, cursor: 'move' });
      });
    }
  }
  drawCamera(L, cam, selected) {
    if (store.view.mode === 'camera') {
      const active = store.scene.activeCamera(store.comp, store.time);
      if (active === L) {
        if (!selected) return;
        const st = store.scene.cameraState(store.comp, store.time, L);
        const p = this.ws(st.poi, true, cam);
        if (!p) return;
        this.ctx.strokeStyle = '#4fb3bf';
        this.dot(p, 7, null, '#4fb3bf'); this.poly([[p[0] - 11, p[1]], [p[0] + 11, p[1]]]); this.poly([[p[0], p[1] - 11], [p[0], p[1] + 11]]);
        this.label('目标点', [p[0] + 10, p[1] - 8], '#4fb3bf');
        this.handles.push({ x: p[0], y: p[1], r: 10, type: 'camPoi', id: L.id, cursor: 'move' });
        return;
      }
    }
    const c = this.ctx, st = store.scene.cameraState(store.comp, store.time, L);
    const cm = makeCamera(st, store.comp.width, store.comp.height);
    const p = this.ws(st.pos, true, cam), q = this.ws(st.poi, true, cam);
    const color = selected ? '#ff7a2b' : '#e08a5a';
    c.strokeStyle = color; c.lineWidth = 1;
    const dist = Math.min(500, Math.hypot(st.poi[0] - st.pos[0], st.poi[1] - st.pos[1], st.poi[2] - st.pos[2]) * 0.35);
    const fr = [[0, 0], [store.comp.width, 0], [store.comp.width, store.comp.height], [0, store.comp.height]].map((u) => this.ws(cm.unproject(u[0], u[1], dist), true, cam));
    this.poly(fr, true);
    for (const f of fr) this.poly([p, f]);
    c.setLineDash([4, 4]); this.poly([p, q]); c.setLineDash([]);
    if (st.aperture > 0.5) {
      // 对焦平面
      const fd = [[0, 0], [store.comp.width, 0], [store.comp.width, store.comp.height], [0, store.comp.height]].map((u) => this.ws(cm.unproject(u[0], u[1], st.focus), true, cam));
      c.strokeStyle = 'rgba(79,179,191,0.6)'; c.setLineDash([2, 3]); this.poly(fd, true); c.setLineDash([]);
    }
    if (p) { this.square(p, 5, color); this.label(L.name, [p[0] + 9, p[1] - 7], color); this.handles.push({ x: p[0], y: p[1], r: 9, type: 'camPos', id: L.id, cursor: 'move' }); }
    if (q) { this.dot(q, 5, '#1c1c20', '#4fb3bf'); this.handles.push({ x: q[0], y: q[1], r: 9, type: 'camPoi', id: L.id, cursor: 'move' }); }
  }
  drawLight(L, cam, selected) {
    const c = this.ctx, comp = store.comp, t = store.time, scene = store.scene;
    const pm = scene.parentMatrix(comp, L, t);
    const pos = m4point(pm, scene.value(comp, L.id, 'transform.position', t));
    const tgt = m4point(pm, scene.value(comp, L.id, 'light.target', t));
    let p = this.ws(pos, true, cam);
    const col = scene.value(comp, L.id, 'light.color', t);
    const css = `rgb(${col.map((v) => Math.round(v * 255)).join(',')})`;
    const inView = p && p[0] > this.ox - 30 && p[0] < this.ox + comp.width * this.scale + 30 && p[1] > this.oy - 30 && p[1] < this.oy + comp.height * this.scale + 30;
    if (!selected && !inView && store.view.mode === 'camera') return;
    if (!p) return;
    c.strokeStyle = selected ? '#ff7a2b' : css; c.lineWidth = 1.2;
    this.dot(p, 6, css, '#111');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.poly([[p[0] + Math.cos(a) * 9, p[1] + Math.sin(a) * 9], [p[0] + Math.cos(a) * 13, p[1] + Math.sin(a) * 13]]); }
    this.label(`${L.name}${L.parent ? ' ⛓' : ''}`, [p[0] + 15, p[1] + 4]);
    this.handles.push({ x: p[0], y: p[1], r: 11, type: 'lightPos', id: L.id, cursor: 'move' });
    if (selected || L.light.type === 'directional') {
      const q = this.ws(tgt, true, cam);
      if (q) {
        c.setLineDash([3, 4]); c.strokeStyle = selected ? '#ff7a2b' : 'rgba(255,230,160,0.35)'; this.poly([p, q]); c.setLineDash([]);
        if (selected) { this.dot(q, 5, '#1c1c20', css); this.handles.push({ x: q[0], y: q[1], r: 9, type: 'lightTarget', id: L.id, cursor: 'move' }); }
      }
    }
  }
  drawField(L, cam, selected) {
    const c = this.ctx, comp = store.comp, t = store.time, scene = store.scene;
    const M = this.world(L);
    const radius = scene.value(comp, L.id, 'field.radius', t), inner = scene.value(comp, L.id, 'field.inner', t) / 100;
    const color = selected ? '#ff7a2b' : 'rgba(214,120,184,0.55)';
    const f = L.field;
    const center = this.ws(m4point(M, [0, 0, 0]), true, cam);
    if (!center) return;
    c.lineWidth = 1;
    const ring = (r, plane) => {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
        pts.push(this.ws(m4point(M, plane === 0 ? [x, y, 0] : plane === 1 ? [x, 0, y] : [0, x, y]), true, cam));
      }
      this.poly(pts);
    };
    if (selected || store.view.mode !== 'camera') {
      c.strokeStyle = color;
      if (f.shape === 'box') {
        const cs = [];
        for (const z of [-radius, radius]) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cs.push(this.ws(m4point(M, [x * radius, y * radius, z]), true, cam));
        this.poly(cs.slice(0, 4), true); this.poly(cs.slice(4), true);
        for (let i = 0; i < 4; i++) this.poly([cs[i], cs[i + 4]]);
      } else if (f.shape === 'linear') {
        for (const z of [-radius, radius]) this.poly([[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]].map(([x, y]) => this.ws(m4point(M, [x, z, y]), true, cam)), true);
      } else { ring(radius, 0); ring(radius, 1); ring(radius, 2); }
      if (inner > 0.02) { c.setLineDash([3, 3]); ring(radius * inner, 0); c.setLineDash([]); }
      if (f.type === 'vortex') {
        this.poly([this.ws(m4point(M, [0, 0, -radius]), true, cam), this.ws(m4point(M, [0, 0, radius]), true, cam)]);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const p1 = this.ws(m4point(M, [Math.cos(a) * radius * 0.6, Math.sin(a) * radius * 0.6, 0]), true, cam);
          const p2 = this.ws(m4point(M, [Math.cos(a + 0.5) * radius * 0.6, Math.sin(a + 0.5) * radius * 0.6, 0]), true, cam);
          if (p1 && p2) this.arrow(p1, p2);
        }
      }
      if (f.type === 'falloff' && f.direction !== 'radial') {
        const vec = scene.value(comp, L.id, 'field.vector', t);
        const e = this.ws(m4point(M, vec.map((q) => q * radius * 0.6)), true, cam);
        if (e) this.arrow(center, e);
      }
      if (selected) {
        const rp = this.ws(m4point(M, [radius, 0, 0]), true, cam);
        if (rp) { this.dot(rp, 5, '#1c1c20', color); this.handles.push({ x: rp[0], y: rp[1], r: 9, type: 'fieldRadius', id: L.id, cursor: 'ew-resize' }); }
      }
    }
    this.square(center, 4, selected ? '#ff7a2b' : '#d678b8');
    if (selected) this.label(L.name, [center[0] + 9, center[1] - 7], '#f0b6dc');
    this.handles.push({ x: center[0], y: center[1], r: 8, type: 'fieldPos', id: L.id, cursor: 'move' });
  }
  arrow(a, b) {
    const c = this.ctx;
    this.poly([a, b]);
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, u = [d[0] / l, d[1] / l];
    this.poly([[b[0] - u[0] * 7 - u[1] * 4, b[1] - u[1] * 7 + u[0] * 4], b, [b[0] - u[0] * 7 + u[1] * 4, b[1] - u[1] * 7 - u[0] * 4]]);
    void c;
  }
  drawNull(L, cam) {
    const M = this.world(L);
    this.ctx.strokeStyle = 'rgba(201,111,111,0.55)'; this.ctx.lineWidth = 1;
    const pts = [[-40, -40, 0], [40, -40, 0], [40, 40, 0], [-40, 40, 0]].map((p) => this.ls(L, p, M, cam));
    this.poly(pts, true);
  }
  drawEmitters(L, cam) {
    const c = this.ctx, comp = store.comp, t = store.time, scene = store.scene;
    const M = this.world(L);
    for (const e of L.particles.emitters) {
      const V = (k) => scene.value(comp, L.id, `particles.emitters.${e.id}.${k}`, t);
      c.strokeStyle = '#ff8a4c'; c.lineWidth = 1.2;
      if (e.type === 'point') {
        const pos = V('position'), dir = V('direction');
        const p = this.ws(m4point(M, pos), L.threeD, cam);
        const n = Math.hypot(...dir) || 1;
        const q = this.ws(m4point(M, pos.map((v, i) => v + (dir[i] / n) * 90)), L.threeD, cam);
        if (!p) continue;
        this.dot(p, 6, 'rgba(255,138,76,0.35)', '#ff8a4c');
        if (q) this.arrow(p, q);
        this.label(e.name, [p[0] + 9, p[1] - 8], '#ffb489');
        this.handles.push({ x: p[0], y: p[1], r: 10, type: 'emitter', id: L.id, em: e.id, cursor: 'move' });
      } else {
        const src = e.source && store.layer(e.source);
        if (!src) continue;
        const SM = this.world(src);
        const b = this.bounds(src);
        if (!b) continue;
        const p = this.ls(src, [(b.x0 + b.x1) / 2, b.y0, b.z0], SM, cam);
        if (p) this.label(`${e.name} ← ${src.name}`, [p[0], p[1] - 6], '#ffb489');
      }
    }
    for (const a of L.particles.attractors) {
      const pos = scene.value(comp, L.id, `particles.attractors.${a.id}.position`, t);
      const str = scene.value(comp, L.id, `particles.attractors.${a.id}.strength`, t);
      const rad = scene.value(comp, L.id, `particles.attractors.${a.id}.radius`, t);
      const p = this.ws(pos, L.threeD, cam);
      if (!p) continue;
      c.strokeStyle = str >= 0 ? '#4fc1b0' : '#ff5a52';
      this.dot(p, 7, null, c.strokeStyle);
      const e = this.ws([pos[0] + rad, pos[1], pos[2]], L.threeD, cam);
      if (e) { c.setLineDash([2, 4]); this.dot(p, Math.hypot(e[0] - p[0], e[1] - p[1]), null, c.strokeStyle); c.setLineDash([]); }
      this.label(str >= 0 ? '吸引' : '排斥', [p[0] + 10, p[1] - 6], c.strokeStyle);
      this.handles.push({ x: p[0], y: p[1], r: 10, type: 'attractor', id: L.id, at: a.id, cursor: 'move' });
    }
  }
  drawPaths(L, cam, list) {
    const c = this.ctx, comp = store.comp, t = store.time;
    const M = this.world(L);
    const active = store.view.tool === 'pen' || this.editPathLayer === L.id || L.type !== 'shape';
    for (const item of list) {
      const paths = store.scene.value(comp, L.id, item.path, t);
      if (!Array.isArray(paths)) continue;
      paths.forEach((p, ci) => {
        const sc = (q) => this.ls(L, [q[0], q[1], 0], M, cam);
        c.strokeStyle = item.color; c.lineWidth = 1.1;
        const flat = flattenPath(p, 0.6);
        this.poly(flat.pts.map(sc), p.c);
        if (!active) return;
        p.v.forEach((v, vi) => {
          const s = sc(v);
          if (!s) return;
          const selV = this.selVert && this.selVert.path === item.path && this.selVert.ci === ci && this.selVert.vi === vi;
          if (selV || p.v.length <= 14) {
            for (const part of ['i', 'o']) {
              const tan = p[part][vi];
              if (Math.abs(tan[0]) + Math.abs(tan[1]) < 0.5) continue;
              const q = sc([v[0] + tan[0], v[1] + tan[1]]);
              if (!q) continue;
              c.strokeStyle = 'rgba(255,255,255,0.45)'; this.poly([s, q]);
              this.dot(q, 3, '#fff', item.color);
              this.handles.push({ x: q[0], y: q[1], r: 6, type: 'vert', id: L.id, path: item.path, ci, vi, part, cursor: 'move' });
            }
          }
          this.square(s, selV ? 4.5 : 3.5, selV ? '#fff' : item.color);
          this.handles.push({ x: s[0], y: s[1], r: 7, type: 'vert', id: L.id, path: item.path, ci, vi, part: 'v', cursor: 'move' });
        });
      });
      if (item.label && paths[0]?.v.length) { const s = this.ls(L, [paths[0].v[0][0], paths[0].v[0][1], 0], M, cam); if (s) this.label(item.label, [s[0] + 8, s[1] - 6], item.color); }
    }
  }
  drawPins(L, cam) {
    const c = this.ctx, M = this.world(L);
    const pins = layerPins(store.scene, store.comp, L, store.time);
    pins.forEach((p, i) => {
      const z = L.type === 'geo' ? this.bounds(L).z0 : 0;
      const s = this.ls(L, [p.q[0], p.q[1], z], M, cam);
      if (!s) return;
      const color = p.type === 'position' ? '#ffd24a' : p.type === 'rotate' ? '#7ee0a0' : '#8fb8ff';
      this.dot(s, 7, color, '#1a1a1a');
      this.dot(s, 2, '#1a1a1a');
      c.fillStyle = color; c.font = '10px sans-serif'; c.fillText(String(i + 1), s[0] + 9, s[1] - 5);
      this.handles.push({ x: s[0], y: s[1], r: 10, type: 'pin', id: L.id, pin: p.id, z, cursor: 'grab' });
    });
  }
  drawWire(L, cam) {
    const c = this.ctx, M = this.world(L), comp = store.comp, t = store.time;
    let meshes = [];
    if (L.type === 'geo') { const g = layerGeometry(store.scene, comp, L, t); if (g) meshes = [{ mesh: g.mesh }]; }
    else if (L.type === 'shape') meshes = shapeItems(store.scene, comp, L, t).items.map((i) => ({ mesh: i.mesh }));
    else if (L.type === 'text') meshes = textItems(store.scene, comp, L, t).items.map((i) => ({ mesh: i.mesh, matrix: i.matrix }));
    c.strokeStyle = 'rgba(120,220,255,0.45)'; c.lineWidth = 0.6;
    for (const { mesh, matrix } of meshes) {
      const m = matrix ? m4mul(M, matrix) : M;
      const n = mesh.pos.length / 3, sp = new Array(n);
      const get = (i) => sp[i] || (sp[i] = this.ls(L, [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]], m, cam));
      const step = Math.max(1, Math.floor(mesh.idx.length / 3 / 2500));
      c.beginPath();
      for (let k = 0; k < mesh.idx.length; k += 3 * step) {
        const a = get(mesh.idx[k]), b = get(mesh.idx[k + 1]), d = get(mesh.idx[k + 2]);
        if (!a || !b || !d) continue;
        c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(a[0], a[1]);
      }
      c.stroke();
    }
  }
  drawPenPreview(cam) {
    const P = this.penPath;
    const c = this.ctx;
    const scr = (q) => (P.layer ? this.ls(store.layer(P.layer), [q[0], q[1], 0], this.world(store.layer(P.layer)), cam) : this.toScreen(q));
    c.strokeStyle = '#ff7a2b'; c.lineWidth = 1.4;
    const flat = flattenPath({ v: P.v, i: P.i, o: P.o, c: false }, 0.6);
    this.poly(flat.pts.map(scr));
    if (this.hover && P.v.length) { c.setLineDash([4, 4]); this.poly([scr(P.v[P.v.length - 1]), this.toScreen(this.hover)]); c.setLineDash([]); }
    P.v.forEach((v, i) => { const s = scr(v); if (s) this.square(s, i === 0 ? 5 : 3.5, i === 0 ? '#fff' : '#ff7a2b'); });
  }

  // ---------- 点选 ----------
  hit2D(L, cx, cy) {
    const comp = store.comp, t = store.time, scene = store.scene;
    const M = this.world(L);
    const p = m4point(m4invert(M), [cx, cy, 0]);
    const x = p[0], y = p[1];
    if (L.masks.length && L.masks.some((m) => m.mode === 'add')) {
      const inAny = L.masks.filter((m) => m.mode === 'add').some((m) => {
        const paths = scene.value(comp, L.id, `masks.${m.id}.path`, t);
        return pointInContours(x, y, paths.map((q) => flattenPath(q))) !== m.inverted;
      });
      if (!inAny) return false;
    }
    if (L.type === 'shape') {
      const shapes = evalShape(scene, comp, L, t);
      const cs = shapesToContours(shapes);
      if (L.shape.fill.on && pointInContours(x, y, cs)) return true;
      const sw = L.shape.stroke.on ? scene.value(comp, L.id, 'shape.stroke.width', t) / 2 : 0;
      return distToContours(x, y, cs) <= Math.max(sw, 5 / this.scale);
    }
    if (L.type === 'text') {
      const { units } = textUnits(scene, comp, L, t);
      return units.some((u) => { const q = m4point(m4invert(u.matrix), [x, y, 0]); return Math.abs(q[0]) <= u.w / 2 && Math.abs(q[1]) <= u.h / 2; });
    }
    const b = this.bounds(L);
    return !!b && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
  }
  // 返回沿射线的距离，未命中返回 null
  rayHit3D(L, cx, cy, cam) {
    const comp = store.comp, t = store.time;
    const M = this.world(L), inv = m4invert(M);
    const ray = cam.ray(cx, cy);
    const o = m4point(inv, ray.o), d = m4dir(inv, ray.d);
    if (L.type === 'geo') {
      const g = layerGeometry(store.scene, comp, L, t);
      if (!g || !g.mesh.idx.length) return null;
      if (store.scene.value(comp, L.id, 'geo.material.opacity', t) < 5) return null;
      const hit = meshBVH(g.mesh).intersect(o[0], o[1], o[2], d[0], d[1], d[2]);
      return hit ? hit.t : null;
    }
    if (Math.abs(d[2]) < 1e-9) return null;
    const s = -o[2] / d[2];
    if (s <= 0) return null;
    const x = o[0] + d[0] * s, y = o[1] + d[1] * s;
    if (L.type === 'shape') { const cs = shapesToContours(evalShape(store.scene, comp, L, t)); return pointInContours(x, y, cs) || distToContours(x, y, cs) < 6 ? s : null; }
    const b = this.bounds(L);
    return b && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 ? s : null;
  }
  hitTest(cx, cy) {
    const comp = store.comp, t = store.time, scene = store.scene;
    const cam = this.camera();
    const list = comp.layers.filter((l) => l.visible && !l.locked && scene.active(l, t) && l.type !== 'audio');
    // 空对象按屏幕范围优先
    for (const L of list) {
      if (L.type !== 'null' || !store.view.overlays) continue;
      const p = m4point(m4invert(this.world(L)), [cx, cy, 0]);
      if (!L.threeD && Math.abs(p[0]) <= 40 && Math.abs(p[1]) <= 40) return L.id;
    }
    let i = 0;
    while (i < list.length) {
      const L = list[i];
      if (!isVisual(L) || L.type === 'adjustment' || L.type === 'particles') { i++; continue; }
      if (scene.opacity(comp, L, t) <= 0.01) { i++; continue; }
      if (L.threeD) {
        let best = null, bestD = Infinity;
        while (i < list.length && (list[i].threeD || !isVisual(list[i]))) {
          const X = list[i++];
          if (!isVisual(X) || !X.threeD || X.type === 'particles' || scene.opacity(comp, X, t) <= 0.01) continue;
          const d = this.rayHit3D(X, cx, cy, cam);
          if (d !== null && d < bestD - 0.5) { bestD = d; best = X; }
        }
        if (best) return best.id;
        continue;
      }
      if (this.hit2D(L, cx, cy)) return L.id;
      i++;
    }
    return null;
  }
  handleAt(x, y) {
    let best = null, bd = 1e9;
    for (let i = this.handles.length - 1; i >= 0; i--) {
      const hd = this.handles[i];
      const d = Math.hypot(hd.x - x, hd.y - y);
      if (d <= hd.r && d < bd - 0.5) { best = hd; bd = d; }
    }
    return best;
  }

  // ---------- 指针 ----------
  evPos(e) {
    const r = this.overlay.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    return { x, y, c: this.toComp(x, y), shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
  }
  onDown(e) {
    this.overlay.focus({ preventScroll: true });
    const p = this.evPos(e);
    const tool = this.spaceDown ? 'hand' : store.view.tool;
    let drag = null;
    if (e.button === 1 || tool === 'hand') drag = this.panDrag(p);
    else if (e.button === 2) { if (tool === 'camera' || store.view.mode !== 'camera') drag = this.cameraDrag(p, 'pan'); else return; }
    else if (tool === 'zoom') { this.zoomAt(p, p.alt ? 1 / 1.5 : 1.5); return; }
    else if (tool === 'camera') drag = this.cameraDrag(p, p.shift ? 'pan' : p.ctrl ? 'dolly' : 'orbit');
    else if (store.view.mode !== 'camera' && p.alt) drag = this.cameraDrag(p, 'orbit');
    else if (tool === 'pen') drag = this.penDown(p);
    else if (tool === 'rect' || tool === 'ellipse') drag = this.shapeDrag(p, tool);
    else if (tool === 'text') { const l = A.addText('文字', [p.c[0], p.c[1], 0]); store.view.tool = 'select'; this.app.toolChanged(); this.app.focusText(l.id); return; }
    else {
      const hd = this.handleAt(p.x, p.y);
      if (tool === 'pin') drag = hd && hd.type === 'pin' ? this.handleDrag(hd, p) : this.pinDown(p);
      else if (hd) drag = this.handleDrag(hd, p);
      else drag = this.selectDrag(p, tool);
    }
    if (!drag) return;
    this.drag = drag;
    this.overlay.setPointerCapture(e.pointerId);
    e.preventDefault();
    this.app.invalidate();
  }
  onMove(e) {
    const p = this.evPos(e);
    this.hover = p.c;
    if (this.drag) { this.drag.move?.(p); this.app.invalidate(); return; }
    const tool = this.spaceDown ? 'hand' : store.view.tool;
    if (this.penPath) this.app.invalidate();
    const hd = tool === 'select' || tool === 'anchor' || tool === 'rotate' || tool === 'pin' || tool === 'pen' ? this.handleAt(p.x, p.y) : null;
    this.overlay.style.cursor = hd ? hd.cursor : tool === 'hand' ? 'grab' : tool === 'zoom' ? 'zoom-in' : tool === 'text' ? 'text' : ['pen', 'rect', 'ellipse', 'pin'].includes(tool) ? 'crosshair' : tool === 'camera' ? 'move' : 'default';
  }
  onUp(e) {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    d.up?.(this.evPos(e));
    this.app.invalidate();
    this.app.refresh();
  }
  onDouble(e) {
    const p = this.evPos(e);
    if (store.view.tool === 'pen' && this.penPath) { this.finishPen(false); return; }
    const id = this.hitTest(p.c[0], p.c[1]) || store.primary?.id;
    const L = id && store.layer(id);
    if (!L) return;
    if (L.type === 'text') this.app.focusText(L.id);
    else if (L.type === 'precomp') store.openComp(L.precomp.compId);
    else if (L.type === 'shape') { store.select(L.id); this.editPathLayer = this.editPathLayer === L.id ? null : L.id; this.app.invalidate(); if (!L.shape.items.some((i) => i.type === 'path')) toast('这是参数化图形：右键可转换为贝塞尔路径后编辑顶点'); }
  }
  onWheel(e) {
    e.preventDefault();
    const p = this.evPos(e);
    if (store.view.tool === 'camera' || (store.view.mode !== 'camera' && !p.ctrl)) { this.dolly(e.deltaY > 0 ? 1.08 : 1 / 1.08); return; }
    this.zoomAt(p, e.deltaY > 0 ? 1 / 1.15 : 1.15);
  }
  zoomAt(p, f) {
    const cur = this.scale * 100;
    const nz = Math.max(5, Math.min(800, cur * f));
    const c = this.toComp(p.x, p.y);
    store.view.zoom = nz;
    const comp = store.comp, s = nz / 100;
    store.view.pan = [p.x - c[0] * s - (this.stage.clientWidth - comp.width * s) / 2, p.y - c[1] * s - (this.stage.clientHeight - comp.height * s) / 2];
    this.buildBar();
    this.app.invalidate();
  }
  dolly(f) {
    if (store.view.mode !== 'camera') { store.view.orbit.dist = Math.max(0.1, Math.min(8, store.view.orbit.dist * f)); this.app.invalidate(); return; }
    const cam = store.scene.activeCamera(store.comp, store.time);
    if (!cam) { toast('当前合成没有摄像机：图层菜单中新建摄像机'); return; }
    store.commit('推拉摄像机', () => {
      const pos = store.value(cam.id, 'transform.position'), poi = store.value(cam.id, 'camera.pointOfInterest');
      store.writeProp(store.prop(cam.id, 'transform.position'), pos.map((v, i) => poi[i] + (v - poi[i]) * f));
    }, 'value');
    this.app.refresh();
  }
  onContext(e) {
    e.preventDefault();
    const p = this.evPos(e);
    if (store.view.tool === 'camera' || store.view.mode !== 'camera') return;
    const hd = this.handleAt(p.x, p.y);
    if (hd && hd.type === 'pin') { menu(e.clientX, e.clientY, [{ label: '删除图钉', action: () => A.removePin(hd.id, hd.pin) }, ...['position', 'rotate', 'scale'].map((tp) => ({ label: { position: '位置图钉', rotate: '旋转图钉', scale: '缩放图钉' }[tp], checked: store.layer(hd.id).pins.find((x) => x.id === hd.pin)?.type === tp, action: () => store.setPlain(hd.id, `pins.${hd.pin}.type`, tp, '图钉类型') }))]); return; }
    if (hd && hd.type === 'mpKey') {
      store.selectedKeys = [{ o: hd.id, p: hd.path, id: hd.key }]; store.emit('selection');
      menu(e.clientX, e.clientY, [{ header: '运动路径顶点' }, ...[['auto', '自动平滑曲线'], ['linear', '直线（尖角）'], ['smooth', '平滑（手柄联动）'], ['corner', '转角（手柄独立）']].map(([m, label]) => ({ label, action: () => A.setSpatialMode(m) })), '-', { label: '删除关键帧', action: () => A.deleteKeys() }]);
      return;
    }
    if (hd && hd.type === 'vert') { this.vertexMenu(e, hd); return; }
    const id = this.hitTest(p.c[0], p.c[1]);
    if (id && !store.selection.includes(id)) store.select(id);
    this.app.layerContextMenu(e.clientX, e.clientY);
  }
  vertexMenu(e, hd) {
    const edit = (label, fn) => {
      store.commit(label, () => {
        const paths = cloneVal(store.value(hd.id, hd.path));
        fn(paths[hd.ci]);
        store.writeProp(store.prop(hd.id, hd.path), paths.filter((q) => q.v.length > 1));
      }, 'value');
      this.app.refresh();
    };
    menu(e.clientX, e.clientY, [
      { label: '平滑顶点', action: () => edit('平滑顶点', (q) => { const n = q.v.length, a = q.v[(hd.vi - 1 + n) % n], b = q.v[(hd.vi + 1) % n]; const t = [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6]; q.o[hd.vi] = t; q.i[hd.vi] = [-t[0], -t[1]]; }) },
      { label: '转为尖角', action: () => edit('尖角顶点', (q) => { q.i[hd.vi] = [0, 0]; q.o[hd.vi] = [0, 0]; }) },
      { label: '删除顶点', action: () => edit('删除顶点', (q) => { q.v.splice(hd.vi, 1); q.i.splice(hd.vi, 1); q.o.splice(hd.vi, 1); }) },
      { label: '切换开放／闭合', action: () => edit('切换闭合', (q) => { q.c = !q.c; }) },
    ]);
  }

  // ---------- 拖动实现 ----------
  panDrag(p0) {
    const pan0 = store.view.pan.slice();
    return { move: (p) => { store.view.pan = [pan0[0] + p.x - p0.x, pan0[1] + p.y - p0.y]; } };
  }
  cameraDrag(p0, mode) {
    if (store.view.mode !== 'camera') {
      const o = store.view.orbit;
      const s0 = { yaw: o.yaw, pitch: o.pitch, target: (o.target || [store.comp.width / 2, store.comp.height / 2, 0]).slice() };
      const cam = this.camera();
      return {
        move: (p) => {
          const dx = p.x - p0.x, dy = p.y - p0.y;
          if (mode === 'orbit') { o.yaw = s0.yaw + dx * 0.35; o.pitch = Math.max(-90, Math.min(90, s0.pitch - dy * 0.35)); }
          else if (mode === 'dolly') o.dist = Math.max(0.1, Math.min(8, o.dist * (1 + (p.y - p0.y) * 0.0004)));
          else {
            const k = Math.hypot(cam.pos[0] - s0.target[0], cam.pos[1] - s0.target[1], cam.pos[2] - s0.target[2]) / cam.zoom / this.scale;
            o.target = s0.target.map((v, i) => v - (cam.r[i] * dx + cam.d[i] * dy) * k);
          }
        },
      };
    }
    const camL = store.scene.activeCamera(store.comp, store.time);
    if (!camL) { toast('当前合成没有摄像机：图层菜单中新建摄像机，或切换到自定义视图'); return null; }
    store.begin(mode === 'orbit' ? '环绕摄像机' : mode === 'pan' ? '平移摄像机' : '推拉摄像机');
    const pos0 = store.value(camL.id, 'transform.position'), poi0 = store.value(camL.id, 'camera.pointOfInterest');
    const cam = this.camera();
    return {
      move: (p) => {
        const dx = p.x - p0.x, dy = p.y - p0.y;
        const rel = pos0.map((v, i) => v - poi0[i]);
        const dist = Math.hypot(...rel);
        if (mode === 'orbit') {
          const yaw = Math.atan2(rel[0], -rel[2]) - dx * 0.006;
          const pitch = Math.max(-1.5, Math.min(1.5, Math.asin(Math.max(-1, Math.min(1, rel[1] / dist))) - dy * 0.006));
          store.writeProp(store.prop(camL.id, 'transform.position'), [poi0[0] + Math.sin(yaw) * Math.cos(pitch) * dist, poi0[1] + Math.sin(pitch) * dist, poi0[2] - Math.cos(yaw) * Math.cos(pitch) * dist]);
        } else if (mode === 'pan') {
          const k = dist / cam.zoom / this.scale;
          const off = [0, 1, 2].map((i) => -(cam.r[i] * dx + cam.d[i] * dy) * k);
          store.writeProp(store.prop(camL.id, 'transform.position'), pos0.map((v, i) => v + off[i]));
          store.writeProp(store.prop(camL.id, 'camera.pointOfInterest'), poi0.map((v, i) => v + off[i]));
        } else {
          const f = Math.max(0.05, 1 + dy * 0.004);
          store.writeProp(store.prop(camL.id, 'transform.position'), rel.map((v, i) => poi0[i] + v * f));
        }
        store.touch('value');
      },
      up: () => store.end(),
    };
  }
  selectDrag(p0, tool) {
    const id = this.hitTest(p0.c[0], p0.c[1]);
    if (id) {
      if (p0.shift || p0.ctrl) { store.select(id, { toggle: true }); return null; }
      if (!store.selection.includes(id)) store.select(id);
    } else {
      // 框选
      if (!p0.shift) store.select([]);
      return this.marquee(p0);
    }
    if (tool === 'rotate') return this.rotateDrag(store.layer(id), p0);
    if (tool === 'anchor') return null;
    return this.moveDrag(p0);
  }
  marquee(p0) {
    const drag = {
      rect: [p0.c, p0.c],
      move: (p) => { drag.rect = [p0.c, p.c]; },
      up: (p) => {
        const [a, b] = drag.rect;
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
        if (x1 - x0 < 4 && y1 - y0 < 4) return;
        const cam = this.camera();
        const ids = store.comp.layers.filter((L) => {
          if (!L.visible || L.locked || !store.scene.active(L, store.time) || !isVisual(L) || L.type === 'particles' || L.type === 'adjustment') return false;
          const bx = this.bounds(L);
          if (!bx) return false;
          const q = this.ls(L, [(bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2, bx.z0], this.world(L), cam);
          if (!q) return false;
          const c = this.toComp(q[0], q[1]);
          return c[0] >= x0 && c[0] <= x1 && c[1] >= y0 && c[1] <= y1;
        }).map((l) => l.id);
        store.select(ids, { add: p.shift });
      },
    };
    return drag;
  }
  moveDrag(p0) {
    const comp = store.comp, t = store.frameTime();
    const cam = this.camera();
    const sel = store.selectedLayers().filter((l) => !l.locked && l.type !== 'audio');
    // 父层也被选中时子层不重复移动
    const ids = new Set(sel.map((l) => l.id));
    const hasSelectedAncestor = (l) => { let c = l; const seen = new Set(); while (c && c.parent && !seen.has(c.id)) { seen.add(c.id); if (ids.has(c.parent)) return true; c = store.layer(c.parent); } return false; };
    const items = sel.filter((l) => !hasSelectedAncestor(l)).map((L) => {
      const pm = store.scene.parentMatrix(comp, L, t);
      const pos = store.scene.value(comp, L.id, 'transform.position', t);
      const w = m4point(pm, pos);
      const is3 = L.threeD || L.type === 'camera' || L.type === 'light';
      const poi = L.type === 'camera' ? store.scene.value(comp, L.id, 'camera.pointOfInterest', t) : null;
      return { L, inv: m4invert(pm), w, is3, depth: is3 ? cam.project(w)[2] : 0, z: pos[2] || 0, poi: poi && m4point(pm, poi) };
    });
    if (!items.length) return null;
    let started = false;
    return {
      move: (p) => {
        if (!started) { if (Math.hypot(p.x - p0.x, p.y - p0.y) < 3) return; started = true; store.begin('移动图层'); }
        let dx = p.c[0] - p0.c[0], dy = p.c[1] - p0.c[1];
        if (p.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        for (const it of items) {
          let target;
          if (it.is3) {
            const k = it.depth / cam.zoom;
            target = it.w.map((v, i) => v + (cam.r[i] * dx + cam.d[i] * dy) * k);
          } else target = [it.w[0] + dx, it.w[1] + dy, it.w[2]];
          const local = m4point(it.inv, target);
          if (!it.is3) local[2] = it.z;
          this.writePosition(it.L, local, t);
          if (it.poi) {
            const k = it.depth / cam.zoom;
            const pt = it.poi.map((v, i) => v + (cam.r[i] * dx + cam.d[i] * dy) * k);
            store.writeProp(store.prop(it.L.id, 'camera.pointOfInterest'), m4point(it.inv, pt), t);
          }
        }
        store.touch('value');
      },
      up: () => store.end(),
    };
  }
  writePosition(L, v, t) {
    const prop = store.prop(L.id, 'transform.position');
    if (prop.expr && prop.exprOn !== false && !this.warnedExpr) { this.warnedExpr = true; toast('该位置由表达式控制：拖动修改的是表达式读取的原值', 'warn'); }
    store.writeProp(prop, v, t);
  }
  rotateDrag(L, p0) {
    if (!L) return null;
    const M = this.world(L), cam = this.camera();
    const an = store.value(L.id, 'transform.anchorPoint');
    const c = this.ls(L, [an[0], an[1], L.threeD ? an[2] || 0 : 0], M, cam);
    if (!c) return null;
    const r0 = store.value(L.id, 'transform.rotation');
    const ry0 = L.threeD ? store.value(L.id, 'transform.yRotation') : 0, rx0 = L.threeD ? store.value(L.id, 'transform.xRotation') : 0;
    let prev = Math.atan2(p0.y - c[1], p0.x - c[0]), acc = 0;
    const flip = M[0] * M[5] - M[1] * M[4] < 0 ? -1 : 1;
    const t = store.frameTime();
    let started = false;
    const trackball = L.threeD && store.view.tool === 'rotate';
    return {
      move: (p) => {
        if (!started) { started = true; store.begin('旋转图层'); }
        if (trackball) {
          store.writeProp(store.prop(L.id, 'transform.yRotation'), ry0 + (p.x - p0.x) * 0.4, t);
          store.writeProp(store.prop(L.id, 'transform.xRotation'), rx0 - (p.y - p0.y) * 0.4, t);
        } else {
          const a = Math.atan2(p.y - c[1], p.x - c[0]);
          let d = a - prev;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          acc += d; prev = a;
          let v = r0 + (acc / DEG) * flip;
          if (p.shift) v = Math.round(v / 15) * 15;
          store.writeProp(store.prop(L.id, 'transform.rotation'), Math.round(v * 10) / 10, t);
        }
        store.touch('value');
      },
      up: () => store.end(),
    };
  }
  handleDrag(hd, p0) {
    const comp = store.comp, t = store.frameTime(), scene = store.scene;
    const cam = this.camera();
    const L = store.layer(hd.id);
    if (!L) return null;
    const editing = (label, move) => {
      let started = false;
      return {
        move: (p) => { if (!started) { if (Math.hypot(p.x - p0.x, p.y - p0.y) < 2) return; started = true; store.begin(label); } move(p); store.touch('value'); },
        up: () => store.end(),
      };
    };
    // 沿屏幕平面移动一个三维/二维点
    const dragPoint = (label, worldStart, is3, write) => {
      const depth = is3 ? cam.project(worldStart)[2] : 0;
      return editing(label, (p) => {
        let dx = p.c[0] - p0.c[0], dy = p.c[1] - p0.c[1];
        if (p.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const k = depth / cam.zoom;
        write(is3 ? worldStart.map((v, i) => v + (cam.r[i] * dx + cam.d[i] * dy) * k) : [worldStart[0] + dx, worldStart[1] + dy, worldStart[2]], p);
      });
    };
    const M0 = this.world(L, t);
    if (hd.type === 'rotate') return this.rotateDrag(L, p0);
    if (hd.type === 'scale') {
      const s0 = store.value(L.id, 'transform.scale').slice();
      const an = store.value(L.id, 'transform.anchorPoint');
      const start = this.toLocal(L, p0.c, M0, cam, hd.h[2]);
      return editing('缩放图层', (p) => {
        const now = this.toLocal(L, p.c, M0, cam, hd.h[2]);
        const ratio = (i) => { const d = start[i] - an[i]; return Math.abs(d) < 1e-3 ? 1 : (now[i] - an[i]) / d; };
        let rx = hd.axis.includes('x') ? ratio(0) : 1, ry = hd.axis.includes('y') ? ratio(1) : 1;
        if (p.shift && hd.axis === 'xy') { const u = Math.abs(rx) > Math.abs(ry) ? rx : ry; rx = u; ry = u; }
        const v = [Math.round(s0[0] * rx * 10) / 10, Math.round(s0[1] * ry * 10) / 10, s0[2] ?? 100];
        store.writeProp(store.prop(L.id, 'transform.scale'), v, t);
      });
    }
    if (hd.type === 'anchor') {
      const an0 = store.value(L.id, 'transform.anchorPoint').slice();
      const pos0 = store.value(L.id, 'transform.position').slice();
      const local0 = scene.localMatrix(comp, L, t);
      const start = this.toLocal(L, p0.c, M0, cam, an0[2] || 0);
      const anchorProp = store.prop(L.id, 'transform.anchorPoint'), posProp = store.prop(L.id, 'transform.position');
      const rigid = !['rotation', 'scale', 'xRotation', 'yRotation'].some((k) => isAnimated(L.transform[k]));
      const keys0 = posProp.keys ? posProp.keys.map((k) => ({ id: k.id, v: k.v.slice() })) : null;
      const value0 = posProp.value.slice();
      return editing('移动锚点', (p) => {
        const now = this.toLocal(L, p.c, M0, cam, an0[2] || 0);
        const d = [now[0] - start[0], now[1] - start[1], 0];
        const na = [Math.round((an0[0] + d[0]) * 10) / 10, Math.round((an0[1] + d[1]) * 10) / 10, an0[2] || 0];
        const real = [na[0] - an0[0], na[1] - an0[1], 0];
        const dp = m4dir(local0, real);
        store.writeProp(anchorProp, na, t);
        if (keys0 && rigid) {
          for (const k0 of keys0) { const k = posProp.keys.find((x) => x.id === k0.id); k.v = k0.v.map((v, i) => v + (dp[i] || 0)); }
        } else if (!keys0 && !hasKeys(posProp)) posProp.value = value0.map((v, i) => v + (dp[i] || 0));
        else store.writeProp(posProp, pos0.map((v, i) => v + (dp[i] || 0)), t);
      });
    }
    if (hd.type === 'axis' || hd.type === 'rotaxis') {
      const dirScreen = [hd.e[0] - hd.a[0], hd.e[1] - hd.a[1]];
      const l2 = dirScreen[0] ** 2 + dirScreen[1] ** 2 || 1;
      if (hd.type === 'rotaxis') {
        const path = ['transform.xRotation', 'transform.yRotation', 'transform.rotation'][hd.axis];
        const r0 = store.value(L.id, path);
        const n = [-dirScreen[1], dirScreen[0]], nl = Math.hypot(...n) || 1;
        return editing('旋转图层', (p) => { store.writeProp(store.prop(L.id, path), Math.round((r0 + (((p.x - p0.x) * n[0] + (p.y - p0.y) * n[1]) / nl) * 0.7) * 10) / 10, t); });
      }
      const pm = scene.parentMatrix(comp, L, t), inv = m4invert(pm);
      const w0 = m4point(pm, store.value(L.id, 'transform.position'));
      return editing('沿轴移动', (p) => {
        const u = ((p.x - p0.x) * dirScreen[0] + (p.y - p0.y) * dirScreen[1]) / l2;
        const w = w0.map((v, i) => v + hd.dir[i] * hd.len * u);
        this.writePosition(L, m4point(inv, w), t);
      });
    }
    if (hd.type === 'mpKey' || hd.type === 'mpTan') {
      const prop = store.prop(L.id, hd.path);
      const key = prop.keys.find((k) => k.id === hd.key);
      if (!key) return null;
      const pm = scene.parentMatrix(comp, L, store.time), inv = m4invert(pm);
      const is3 = L.threeD || L.type === 'camera' || L.type === 'light';
      store.selectedKeys = [{ o: L.id, p: hd.path, id: key.id }];
      store.emit('selection');
      if (hd.type === 'mpKey') {
        const w0 = m4point(pm, [key.v[0], key.v[1], key.v[2] || 0]);
        return dragPoint('编辑运动路径', w0, is3, (w) => {
          const v = m4point(inv, w);
          const k = store.prop(L.id, hd.path).keys.find((x) => x.id === hd.key);
          k.v = k.v.length > 2 ? [v[0], v[1], is3 ? v[2] : k.v[2]] : [v[0], v[1]];
        });
      }
      const i = prop.keys.indexOf(key);
      const [si, so] = spatialTangentsOf(prop.keys, i);
      const base = hd.side === 'si' ? si : so;
      const other = hd.side === 'si' ? so : si;
      const tip0 = m4point(pm, [key.v[0] + base[0], key.v[1] + base[1], (key.v[2] || 0) + (base[2] || 0)]);
      const otherLen = Math.hypot(...other);
      const wasAuto = !key.sm || key.sm === 'auto';
      return dragPoint('编辑路径手柄', tip0, is3, (w, p) => {
        const k = store.prop(L.id, hd.path).keys.find((x) => x.id === hd.key);
        const v = m4point(inv, w);
        const tan = [v[0] - k.v[0], v[1] - k.v[1], is3 ? v[2] - (k.v[2] || 0) : base[2] || 0];
        if (wasAuto && k.sm !== 'corner') { k.si = si.slice(); k.so = so.slice(); k.sm = 'smooth'; }
        if (p.alt) k.sm = 'corner';
        k[hd.side] = tan;
        if (k.sm === 'smooth') {
          const len = Math.hypot(...tan) || 1;
          k[hd.side === 'si' ? 'so' : 'si'] = tan.map((q) => (-q / len) * (otherLen || len));
        }
      });
    }
    if (hd.type === 'vert') {
      this.selVert = { path: hd.path, ci: hd.ci, vi: hd.vi };
      if (store.view.tool === 'pen' && this.penPath) return null;
      const paths0 = cloneVal(store.value(L.id, hd.path));
      const start = this.toLocal(L, p0.c, M0, cam, 0);
      return editing('编辑路径', (p) => {
        const now = this.toLocal(L, p.c, M0, cam, 0);
        const d = [now[0] - start[0], now[1] - start[1]];
        const paths = cloneVal(paths0);
        const q = paths[hd.ci];
        if (hd.part === 'v') q.v[hd.vi] = [q.v[hd.vi][0] + d[0], q.v[hd.vi][1] + d[1]];
        else {
          q[hd.part][hd.vi] = [q[hd.part][hd.vi][0] + d[0], q[hd.part][hd.vi][1] + d[1]];
          const opp = hd.part === 'i' ? 'o' : 'i';
          if (!p.alt) {
            const a = q[hd.part][hd.vi], len = Math.hypot(...a) || 1, ol = Math.hypot(...paths0[hd.ci][opp][hd.vi]);
            const colinear = Math.abs(paths0[hd.ci].i[hd.vi][0] * paths0[hd.ci].o[hd.vi][1] - paths0[hd.ci].i[hd.vi][1] * paths0[hd.ci].o[hd.vi][0]) < 0.05 * ol * ol + 1;
            if (colinear && ol > 0.5) q[opp][hd.vi] = [(-a[0] / len) * ol, (-a[1] / len) * ol];
          }
        }
        store.writeProp(store.prop(L.id, hd.path), paths, t);
      });
    }
    if (hd.type === 'pin') {
      const prop = store.prop(L.id, `pins.${hd.pin}.position`);
      const q0 = store.value(L.id, `pins.${hd.pin}.position`).slice();
      const start = this.toLocal(L, p0.c, M0, cam, hd.z);
      return editing('移动图钉', (p) => {
        const now = this.toLocal(L, p.c, M0, cam, hd.z);
        setKeyOrValue(prop, t, [q0[0] + now[0] - start[0], q0[1] + now[1] - start[1]], true);
      });
    }
    if (hd.type === 'camPos' || hd.type === 'camPoi' || hd.type === 'lightPos' || hd.type === 'lightTarget' || hd.type === 'fieldPos') {
      if (!store.selection.includes(L.id)) store.select(L.id);
      const path = { camPos: 'transform.position', camPoi: 'camera.pointOfInterest', lightPos: 'transform.position', lightTarget: 'light.target', fieldPos: 'transform.position' }[hd.type];
      const pm = scene.parentMatrix(comp, L, t), inv = m4invert(pm);
      const w0 = m4point(pm, store.value(L.id, path));
      return dragPoint('移动', w0, true, (w) => { store.writeProp(store.prop(L.id, path), m4point(inv, w), t); });
    }
    if (hd.type === 'fieldRadius') {
      const c = this.ws(m4point(M0, [0, 0, 0]), true, cam);
      const r0 = store.value(L.id, 'field.radius');
      const d0 = Math.max(4, Math.hypot(p0.x - c[0], p0.y - c[1]));
      return editing('调整场范围', (p) => { store.writeProp(store.prop(L.id, 'field.radius'), Math.round((r0 * Math.hypot(p.x - c[0], p.y - c[1])) / d0), t); });
    }
    if (hd.type === 'emitter') {
      const path = `particles.emitters.${hd.em}.position`;
      const inv = m4invert(M0);
      const w0 = m4point(M0, store.value(L.id, path));
      return dragPoint('移动发射器', w0, L.threeD, (w) => { store.writeProp(store.prop(L.id, path), m4point(inv, w), t); });
    }
    if (hd.type === 'attractor') {
      const path = `particles.attractors.${hd.at}.position`;
      const w0 = store.value(L.id, path).slice();
      return dragPoint('移动吸引点', w0, L.threeD, (w) => { store.writeProp(store.prop(L.id, path), w, t); });
    }
    return null;
  }

  // ---------- 绘制工具 ----------
  drawTarget() {
    const L = store.primary;
    if (!L) return { kind: 'new' };
    if (L.type === 'shape' && !this.maskMode) return { kind: 'shape', L };
    if (['camera', 'light', 'null', 'field', 'audio', 'particles'].includes(L.type)) return { kind: 'new' };
    return { kind: 'mask', L };
  }
  shapeDrag(p0, tool) {
    const target = this.drawTarget();
    const drag = {
      rect: [p0.c, p0.c], ellipse: tool === 'ellipse',
      move: (p) => {
        let b = p.c;
        if (p.shift) { const s = Math.max(Math.abs(b[0] - p0.c[0]), Math.abs(b[1] - p0.c[1])); b = [p0.c[0] + Math.sign(b[0] - p0.c[0]) * s, p0.c[1] + Math.sign(b[1] - p0.c[1]) * s]; }
        drag.rect = p.alt ? [[2 * p0.c[0] - b[0], 2 * p0.c[1] - b[1]], b] : [p0.c, b];
      },
      up: () => {
        const [a, b] = drag.rect;
        const w = Math.abs(b[0] - a[0]), hh = Math.abs(b[1] - a[1]);
        if (w < 4 || hh < 4) return;
        const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        const kind = tool === 'ellipse' ? 'ellipse' : this.shapeKind;
        const item = { size: [w, hh], radius: Math.min(w, hh) / 2, inner: Math.min(w, hh) / 4 };
        if (target.kind === 'new') A.addShape(kind, { item, position: [cx, cy, 0] });
        else {
          const M = this.world(target.L), cam = this.camera();
          const l = this.toLocal(target.L, [cx, cy], M, cam, 0);
          const la = this.toLocal(target.L, a, M, cam, 0), lb = this.toLocal(target.L, b, M, cam, 0);
          const lw = Math.abs(lb[0] - la[0]), lh = Math.abs(lb[1] - la[1]);
          if (target.kind === 'shape') A.addShapeItem(target.L.id, kind, { size: [lw, lh], position: [l[0], l[1]], radius: Math.min(lw, lh) / 2, inner: Math.min(lw, lh) / 4 });
          else {
            const path = kind === 'ellipse' ? ellipsePath(lw, lh, l[0], l[1]) : kind === 'polygon' ? polygonPath(6, Math.min(lw, lh) / 2, l[0], l[1]) : kind === 'star' ? starPath(5, Math.min(lw, lh) / 2, Math.min(lw, lh) / 4, l[0], l[1]) : rectPath(lw, lh, 0, l[0], l[1]);
            A.addMask(target.L.id, [path]);
            toast(`已为「${target.L.name}」添加蒙版`);
          }
          store.emit('selection');
        }
      },
    };
    return drag;
  }
  penDown(p) {
    const hd = this.handleAt(p.x, p.y);
    if (!this.penPath && hd && hd.type === 'vert') return this.handleDrag(hd, p);
    let P = this.penPath;
    if (!P) {
      const target = this.drawTarget();
      P = this.penPath = { v: [], i: [], o: [], layer: target.kind === 'new' ? null : target.L.id, kind: target.kind };
    }
    const toPathSpace = (c) => {
      if (!P.layer) return c.slice();
      const L = store.layer(P.layer);
      const q = this.toLocal(L, c, this.world(L), this.camera(), 0);
      return [q[0], q[1]];
    };
    if (P.v.length > 2) {
      const cam = this.camera();
      const first = P.layer ? this.ls(store.layer(P.layer), [P.v[0][0], P.v[0][1], 0], this.world(store.layer(P.layer)), cam) : this.toScreen(P.v[0]);
      if (first && Math.hypot(first[0] - p.x, first[1] - p.y) < 9) { this.finishPen(true); return null; }
    }
    const local = toPathSpace(p.c);
    P.v.push(local); P.i.push([0, 0]); P.o.push([0, 0]);
    const idx = P.v.length - 1;
    return {
      move: (q) => {
        const l = toPathSpace(q.c);
        const t = [l[0] - local[0], l[1] - local[1]];
        if (Math.hypot(q.x - p.x, q.y - p.y) < 4) return;
        P.o[idx] = t; P.i[idx] = [-t[0], -t[1]];
      },
    };
  }
  finishPen(closed) {
    const P = this.penPath;
    this.penPath = null;
    if (!P || P.v.length < 2) { this.app.invalidate(); return; }
    // 双击结束时末尾可能有重合点
    const n = P.v.length;
    if (n > 2 && Math.hypot(P.v[n - 1][0] - P.v[n - 2][0], P.v[n - 1][1] - P.v[n - 2][1]) < 3) { P.v.pop(); P.i.pop(); P.o.pop(); }
    const path = { v: P.v, i: P.i, o: P.o, c: closed };
    if (P.kind === 'mask') { A.addMask(P.layer, [path]); }
    else if (P.kind === 'shape') A.addShapeItem(P.layer, 'path', { path: [path] });
    else {
      let cx = 0, cy = 0;
      for (const v of path.v) { cx += v[0] / path.v.length; cy += v[1] / path.v.length; }
      path.v = path.v.map((v) => [v[0] - cx, v[1] - cy]);
      A.addShape('path', { item: { path: [path] }, position: [cx, cy, 0], fillOn: closed, strokeOn: !closed });
    }
    store.emit('selection');
    this.app.invalidate();
  }
  cancelPen() { this.penPath = null; this.app.invalidate(); }
  pinDown(p) {
    let L = store.primary;
    const hit = this.hitTest(p.c[0], p.c[1]);
    if ((!L || !['shape', 'text', 'geo'].includes(L.type)) && hit) { store.select(hit); L = store.layer(hit); }
    if (!L) { toast('先选中一个形状、文字或三维图层，再放置图钉'); return null; }
    if (!['shape', 'text', 'geo'].includes(L.type)) { toast('图钉支持形状、文字与三维几何图层；其他图层可先转换为形状', 'warn'); return null; }
    const M = this.world(L), cam = this.camera();
    const z = L.type === 'geo' ? this.bounds(L).z0 : 0;
    const local = this.toLocal(L, p.c, M, cam, z);
    // 在已变形的图层上放置时，反查静止位置
    let rest = [local[0], local[1]];
    const pins = layerPins(store.scene, store.comp, L, store.time);
    if (pins.length) {
      let best = 1e9;
      for (const q of pins) { const d = Math.hypot(q.q[0] - local[0], q.q[1] - local[1]); if (d < best) { best = d; rest = [local[0] - (q.q[0] - q.p[0]), local[1] - (q.q[1] - q.p[1])]; } }
    }
    store.commit('添加图钉', () => {
      const pin = A.addPinAt(L.id, rest);
      pin.position.value = [local[0], local[1]];
      setKey(pin.position, store.frameTime(), [local[0], local[1]]);
    });
    this.app.refresh();
    return null;
  }
  setSpace(down) { this.spaceDown = down; this.overlay.style.cursor = down ? 'grab' : 'default'; }
}

function setKeyOrValue(prop, t, v, forceKey) {
  if (hasKeys(prop) || forceKey) setKey(prop, t, v);
  else prop.value = v.slice();
}
function meshPts(mesh) {
  const out = [];
  for (let i = 0; i < mesh.pos.length; i += 3) out.push([mesh.pos[i], mesh.pos[i + 1]]);
  return out;
}
