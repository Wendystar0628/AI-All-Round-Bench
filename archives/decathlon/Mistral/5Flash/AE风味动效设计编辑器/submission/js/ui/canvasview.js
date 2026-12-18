// 画布视图：GL 呈现 + 叠加层（选择框/手柄/运动路径/蒙版/场范围/灯光摄像机辅助）+ 工具交互
import { evalProp, evalWorldM2, evalWorldM4, evalLocalM2, isLayerActive } from '../core/eval.js';
import { getShapeGeometry, getSolidWorldMesh, getNodeWorldMesh } from '../geom/service.js';
import { flattenPath, pathBounds, distToPolyline, pointInContour } from '../geom/path.js';
import { layoutText } from '../text/text.js';
import { createLayer, createShapeGroup, createPathItem, createFillItem, createStrokeItem, getProp, listAnimatableProps } from '../core/model.js';
import { createField, createPin } from '../sim/fields.js';
import { setKeyAt, sortKeys } from '../core/props.js';
import { rectPath, ellipsePath, pathFromPoints, transformPath } from '../geom/path.js';
import { m2apply, m2invert, m2mul, m4point, m4identity, clamp, uid, deepClone, hexToRgba, formatTime } from '../core/util.js';

export class CanvasView {
  constructor(app) {
    this.app = app;
    this.store = app.store;
    this.renderer = app.renderer;
    this.glCanvas = document.getElementById('glcanvas');
    this.overlay = document.getElementById('overlay');
    this.wrap = document.getElementById('canvas-wrap');
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.mouse = { x: 0, y: 0, down: false, dragging: null };
    this.penPath = null; // 钢笔绘制中的路径点
    this.marquee = null;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.wrap);
    this.resize();
    this.bindEvents();
  }

  get comp() { return this.store.activeComp; }

  resize() {
    const w = this.wrap.clientWidth, h = this.wrap.clientHeight;
    if (w === 0 || h === 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.glCanvas.width = Math.floor(w * this.dpr);
    this.glCanvas.height = Math.floor(h * this.dpr);
    this.overlay.width = Math.floor(w * this.dpr);
    this.overlay.height = Math.floor(h * this.dpr);
    this.cssW = w; this.cssH = h;
    this.app.markDirty();
  }

  // ---- 坐标变换（与 present 一致）----
  viewRect() {
    const comp = this.comp;
    const cw = this.cssW, ch = this.cssH;
    if (!comp) return { x: 0, y: 0, w: cw, h: ch, z: 1 };
    const fit = Math.min(cw / comp.width, ch / comp.height);
    const z = fit * this.view.zoom;
    const w = comp.width * z, h = comp.height * z;
    const x = (cw - w) / 2 + this.view.panX;
    const yTop = (ch - h) / 2 + this.view.panY;
    return { x, y: yTop, w, h, z };
  }
  compToScreen(cx, cy) {
    const r = this.viewRect();
    const comp = this.comp;
    return [r.x + cx * r.z, r.y + cy * r.z];
  }
  screenToComp(sx, sy) {
    const r = this.viewRect();
    const comp = this.comp;
    return [(sx - r.x) / r.z, (sy - r.y) / r.z];
  }
  // 3D 世界点 → 屏幕（使用当前摄像机）
  worldToScreen(p) {
    const comp = this.comp;
    const is3D = comp && comp.layers.some(l => l.is3D && isLayerActive(l, this.store.time));
    if (!is3D) return this.compToScreen(p[0], p[1]);
    const cam = this.renderer.evalCamera(this.store, comp, this.store.time);
    const vp = cam.viewProj;
    const x = p[0], y = p[1], z = p[2] || 0;
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (Math.abs(cw) < 1e-6) return null;
    const ndcX = cx / cw, ndcY = cy / cw;
    const compX = (ndcX * 0.5 + 0.5) * comp.width;
    const compY = (1 - (ndcY * 0.5 + 0.5)) * comp.height;
    return this.compToScreen(compX, compY);
  }

  zoomFit() { this.view.zoom = 1; this.view.panX = 0; this.view.panY = 0; this.app.markDirty(); this.updateZoomLabel(); }
  setZoom(z) {
    this.view.zoom = clamp(z, 0.05, 40);
    this.app.markDirty();
    this.updateZoomLabel();
  }
  updateZoomLabel() {
    const el = document.getElementById('zoom-label');
    if (el) {
      const r = this.viewRect();
      const comp = this.comp;
      const pct = comp ? Math.round(r.z * 100) : 100;
      el.textContent = pct + '%';
    }
  }

  onToolChange(tool) {
    this.penPath = null;
    this.app.markDirty();
  }

  // ---- 事件 ----
  bindEvents() {
    const ov = this.overlay;
    ov.style.pointerEvents = 'auto';
    ov.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    ov.addEventListener('dblclick', (e) => this.onDblClick(e));
    ov.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    ov.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  localPos(e) {
    const rect = this.overlay.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  onWheel(e) {
    e.preventDefault();
    const [sx, sy] = this.localPos(e);
    if (e.ctrlKey || this.app.tool === 'zoom') {
      const before = this.screenToComp(sx, sy);
      this.setZoom(this.view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
      const after = this.screenToComp(sx, sy);
      this.view.panX += (after[0] - before[0]) * this.viewRect().z;
      this.view.panY += (after[1] - before[1]) * this.viewRect().z;
      this.app.markDirty();
    }
  }

  onKey(e) {
    if (e.key === 'Escape') { this.penPath = null; this.marquee = null; this.app.markDirty(); }
    if (e.key === 'Enter' && this.penPath) { this.finishPenPath(false); }
  }

  // ---- 命中测试 ----
  hitTest(sx, sy) {
    const comp = this.comp;
    if (!comp) return null;
    const t = this.store.time;
    const ctx = this.store.evalCtx;
    const [cx, cy] = this.screenToComp(sx, sy);
    const is3D = comp.layers.some(l => l.is3D && isLayerActive(l, t));
    // 顶层优先
    for (let i = 0; i < comp.layers.length; i++) {
      const layer = comp.layers[i];
      if (!isLayerActive(layer, t) || layer.locked) continue;
      if (layer.type === 'null' || layer.type === 'camera' || layer.type === 'light' || layer.type === 'audio' || layer.type === 'adjustment') continue;
      if (is3D && (layer.type === 'solid3d' || layer.type === 'node')) {
        //射线检测网格
        const hit = this.raycastMesh(layer, sx, sy);
        if (hit) return { layer, point: hit };
        continue;
      }
      // 2D 命中：逆变换到图层空间
      const worldM2 = evalWorldM2(ctx, comp, layer, t);
      const inv = m2invert(worldM2);
      const lp = m2apply(inv, [cx, cy]);
      if (this.hitLayerContent(layer, lp, t)) return { layer, point: [cx, cy] };
    }
    return null;
  }

  hitLayerContent(layer, lp, t) {
    const ctx = this.store.evalCtx, comp = this.comp;
    const tol = 8 / this.viewRect().z;
    if (layer.type === 'shape') {
      const geo = getShapeGeometry(ctx, comp, layer, t);
      for (const f of geo.fills) {
        for (const c of f.contours) {
          if (c.length >= 3 && pointInContour({ x: lp[0], y: lp[1] }, c)) return true;
          if (distToPolyline({ x: lp[0], y: lp[1] }, c, true) < tol) return true;
        }
      }
      for (const s of geo.strokes) {
        for (const pl of s.polylines) {
          if (distToPolyline({ x: lp[0], y: lp[1] }, pl.points, pl.closed) < s.width / 2 + tol) return true;
        }
      }
      return false;
    }
    if (layer.type === 'text') {
      const vals = {
        content: evalProp(ctx, comp, layer, 'text.content', t),
        fontFamily: evalProp(ctx, comp, layer, 'text.fontFamily', t),
        fontSize: evalProp(ctx, comp, layer, 'text.fontSize', t),
        fontWeight: evalProp(ctx, comp, layer, 'text.fontWeight', t),
        lineHeight: evalProp(ctx, comp, layer, 'text.lineHeight', t),
        letterSpacing: evalProp(ctx, comp, layer, 'text.letterSpacing', t),
        align: evalProp(ctx, comp, layer, 'text.align', t),
      };
      const layout = layoutText(vals);
      const pad = 10;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const line of layout.lines) for (const c of line.chars) {
        minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x + c.w);
        minY = Math.min(minY, c.y - vals.fontSize); maxY = Math.max(maxY, c.y + vals.fontSize * 0.25);
      }
      if (minX === Infinity) return false;
      return lp[0] >= minX - pad && lp[0] <= maxX + pad && lp[1] >= minY - pad && lp[1] <= maxY + pad;
    }
    if (layer.type === 'precomp') {
      const ref = this.store.project.comps.find(c => c.id === layer.refComp);
      if (!ref) return false;
      return lp[0] >= 0 && lp[0] <= ref.width && lp[1] >= 0 && lp[1] <= ref.height;
    }
    if (layer.type === 'particle') return false;
    return false;
  }

  raycastMesh(layer, sx, sy) {
    const comp = this.comp, t = this.store.time;
    const cam = this.renderer.evalCamera(this.store, comp, t);
    // 屏幕 → 归一化设备坐标 → 世界射线
    const r = this.viewRect();
    const ndcX = ((sx - r.x) / r.w) * 2 - 1;
    const ndcY = 1 - ((sy - r.y) / r.h) * 2;
    // 反解 viewProj 得到射线（近平面与远平面点）
    const inv = this.invertMat4(cam.viewProj);
    const unproject = (x, y, z) => {
      const cx = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
      const cy = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
      const cz = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
      const cw = inv[3] * x + inv[7] * y + inv[11] * z + inv[15];
      return [cx / cw, cy / cw, cz / cw];
    };
    const near = unproject(ndcX, ndcY, -1);
    const far = unproject(ndcX, ndcY, 1);
    const dir = [far[0] - near[0], far[1] - near[1], far[2] - near[2]];
    const dl = Math.hypot(...dir) || 1;
    dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
    let mesh = null;
    if (layer.type === 'solid3d') mesh = getSolidWorldMesh(this.store.evalCtx, comp, layer, t);
    else if (layer.type === 'node') mesh = getNodeWorldMesh(this.store.evalCtx, comp, layer, t);
    if (!mesh) return null;
    const pos = mesh.positions, idx = mesh.indices;
    let bestT = Infinity, bestPoint = null;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      const hit = this.rayTriangle(near, dir,
        [pos[a], pos[a + 1], pos[a + 2]], [pos[b], pos[b + 1], pos[b + 2]], [pos[c], pos[c + 1], pos[c + 2]]);
      if (hit && hit.t < bestT) { bestT = hit.t; bestPoint = hit.point; }
    }
    return bestPoint;
  }

  invertMat4(m) {
    // 复用 util 的 m4invert
    return m4invertLocal(m);
  }

  rayTriangle(orig, dir, a, b, c) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const p = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-9) return null;
    const inv = 1 / det;
    const tv = [orig[0] - a[0], orig[1] - a[1], orig[2] - a[2]];
    const u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) * inv;
    if (u < 0 || u > 1) return null;
    const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const v = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) * inv;
    if (v < 0 || u + v > 1) return null;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
    if (t < 0) return null;
    return { t, point: [orig[0] + dir[0] * t, orig[1] + dir[1] * t, orig[2] + dir[2] * t] };
  }

  // ---- 鼠标交互 ----
  onMouseDown(e) {
    if (e.button !== 0) return;
    const [sx, sy] = this.localPos(e);
    this.mouse.x = sx; this.mouse.y = sy; this.mouse.down = true;
    const tool = this.app.tool;
    const comp = this.comp;
    if (!comp) return;
    if (tool === 'hand') {
      this.mouse.dragging = { type: 'pan', startX: sx, startY: sy, panX: this.view.panX, panY: this.view.panY };
      return;
    }
    if (tool === 'zoom') {
      this.setZoom(this.view.zoom * (e.altKey ? 1 / 1.5 : 1.5));
      return;
    }
    if (tool === 'pen') { this.penClick(sx, sy, e); return; }
    if (tool === 'rect' || tool === 'ellipse') {
      this.mouse.dragging = { type: 'draw-shape', shape: tool, startX: sx, startY: sy, curX: sx, curY: sy };
      return;
    }
    if (tool === 'text') {
      const [cx, cy] = this.screenToComp(sx, sy);
      this.app.store.mutate('新建文字', () => {
        const layer = createLayer('text', '', comp);
        layer.transform.position.value = [cx, cy];
        layer.inPoint = 0; layer.outPoint = comp.duration;
        comp.layers.unshift(layer);
        this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
      });
      this.app.invalidateCaches();
      this.app.refreshAll();
      this.app.setTool('select');
      return;
    }
    if (tool === 'pin') { this.addPinAt(sx, sy); return; }
    if (tool === 'field') {
      this.mouse.dragging = { type: 'draw-field', startX: sx, startY: sy, curX: sx, curY: sy };
      return;
    }
    // 选择工具
    this.selectMouseDown(sx, sy, e);
  }

  onMouseMove(e) {
    const [sx, sy] = this.localPos(e);
    this.mouse.x = sx; this.mouse.y = sy;
    const d = this.mouse.dragging;
    if (!this.mouse.down || !d) { return; }
    const comp = this.comp;
    if (!comp) return;
    if (d.type === 'pan') {
      this.view.panX = d.panX + (sx - d.startX);
      this.view.panY = d.panY + (sy - d.startY);
      this.app.markDirty();
      return;
    }
    if (d.type === 'draw-shape' || d.type === 'draw-field') {
      d.curX = sx; d.curY = sy;
      this.app.markDirty();
      return;
    }
    if (d.type === 'pen-drag' && this.penPath) {
      // 拖拽生成贝塞尔手柄
      const [cx, cy] = this.screenToComp(sx, sy);
      const pt = this.penPath.points[this.penPath.points.length - 1];
      const dx = cx - pt.x, dy = cy - pt.y;
      if (Math.hypot(dx, dy) > 2) {
        pt.out = { x: dx, y: dy };
        pt.in = { x: -dx, y: -dy };
      }
      this.app.markDirty();
      return;
    }
    if (d.type === 'marquee') {
      d.curX = sx; d.curY = sy;
      this.app.markDirty();
      return;
    }
    if (d.type === 'move-layer') {
      const [cx, cy] = this.screenToComp(sx, sy);
      const dx = cx - d.startComp[0], dy = cy - d.startComp[1];
      for (const item of d.items) {
        const layer = comp.layers.find(l => l.id === item.layerId);
        if (!layer) continue;
        // 将 comp 空间位移转换到父级空间
        let ldx = dx, ldy = dy;
        if (layer.parent) {
          const parent = comp.layers.find(l => l.id === layer.parent);
          if (parent) {
            const pw = evalWorldM2(this.store.evalCtx, comp, parent, this.store.time);
            const inv = m2invert(pw);
            const p0 = m2apply(inv, [0, 0]);
            const p1 = m2apply(inv, [dx, dy]);
            ldx = p1[0] - p0[0]; ldy = p1[1] - p0[1];
          }
        }
        const prop = layer.transform.position;
        const nv = [item.startPos[0] + ldx, item.startPos[1] + ldy];
        if (prop.animated || prop.exprOn) {
          if (prop.exprOn) continue;
          setKeyAt(prop, this.store.time, nv);
        } else prop.value = nv;
      }
      this.store.touch();
      this.app.markDirty();
      if (this.app.propsPanel) this.app.propsPanel.refreshValues();
      return;
    }
    if (d.type === 'scale-layer') {
      const layer = comp.layers.find(l => l.id === d.layerId);
      if (!layer) return;
      const anchorScreen = d.anchorScreen;
      const dist0 = Math.hypot(d.startX - anchorScreen[0], d.startY - anchorScreen[1]) || 1;
      const dist1 = Math.hypot(sx - anchorScreen[0], sy - anchorScreen[1]);
      const ratio = dist1 / dist0;
      const prop = layer.transform.scale;
      const nv = [d.startScale[0] * ratio, d.startScale[1] * ratio];
      if (prop.animated) setKeyAt(prop, this.store.time, nv); else prop.value = nv;
      this.store.touch();
      this.app.markDirty();
      if (this.app.propsPanel) this.app.propsPanel.refreshValues();
      return;
    }
    if (d.type === 'rotate-layer') {
      const layer = comp.layers.find(l => l.id === d.layerId);
      if (!layer) return;
      const a0 = Math.atan2(d.startY - d.anchorScreen[1], d.startX - d.anchorScreen[0]);
      const a1 = Math.atan2(sy - d.anchorScreen[1], sx - d.anchorScreen[0]);
      const deg = (a1 - a0) * 180 / Math.PI;
      const prop = layer.transform.rotation;
      const nv = d.startRotation + deg;
      if (prop.animated) setKeyAt(prop, this.store.time, nv); else prop.value = nv;
      this.store.touch();
      this.app.markDirty();
      if (this.app.propsPanel) this.app.propsPanel.refreshValues();
      return;
    }
    if (d.type === 'anchor-layer') {
      const layer = comp.layers.find(l => l.id === d.layerId);
      if (!layer) return;
      const [cx, cy] = this.screenToComp(sx, sy);
      const dx = cx - d.startComp[0], dy = cy - d.startComp[1];
      // 面板后锚点：锚点与位置同步移动，画面不变
      const aProp = layer.transform.anchor, pProp = layer.transform.position;
      const na = [d.startAnchor[0] + dx, d.startAnchor[1] + dy];
      const np = [d.startPos[0] + dx, d.startPos[1] + dy];
      if (aProp.animated) setKeyAt(aProp, this.store.time, na); else aProp.value = na;
      if (pProp.animated) setKeyAt(pProp, this.store.time, np); else pProp.value = np;
      this.store.touch();
      this.app.markDirty();
      return;
    }
    if (d.type === 'motion-handle') {
      const { layer, keyId, which } = d;
      const prop = layer.transform.position;
      const k = prop.keys.find(k => k.id === keyId);
      if (!k) return;
      const [cx, cy] = this.screenToComp(sx, sy);
      //把手存储为相对关键帧值的偏移
      const kv = k.value;
      const off = [cx - kv[0], cy - kv[1]];
      if (which === 'out') k.sOut = off; else k.sIn = off;
      k.spatial = 'auto';
      this.store.touch();
      this.app.markDirty();
      return;
    }
    if (d.type === 'mask-point') {
      const { layer, maskIndex, pointIndex, which } = d;
      const mask = layer.masks[maskIndex];
      if (!mask) return;
      const [cx, cy] = this.screenToComp(sx, sy);
      const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, this.store.time);
      const lp = m2apply(m2invert(worldM2), [cx, cy]);
      const pathProp = mask.path;
      const path = deepClone(evalProp(this.store.evalCtx, comp, layer, `masks.${maskIndex}.path`, this.store.time) || { contours: [] });
      const contour = path.contours[d.contourIndex || 0];
      if (!contour) return;
      const pt = contour.pts[pointIndex];
      if (!pt) return;
      if (which === 'pt') { pt.x = lp[0]; pt.y = lp[1]; }
      else if (which === 'in') pt.in = { x: lp[0] - pt.x, y: lp[1] - pt.y };
      else if (which === 'out') pt.out = { x: lp[0] - pt.x, y: lp[1] - pt.y };
      if (pathProp.animated) setKeyAt(pathProp, this.store.time, path); else pathProp.value = path;
      this.store.touch();
      this.app.markDirty();
      return;
    }
    if (d.type === 'shape-point') {
      const { layer, groupIndex, itemIndex, contourIndex, pointIndex, which } = d;
      const [cx, cy] = this.screenToComp(sx, sy);
      const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, this.store.time);
      const lp = m2apply(m2invert(worldM2), [cx, cy]);
      const propPath = `content.groups.${groupIndex}.items.${itemIndex}.path`;
      const prop = getProp(layer, propPath);
      if (!prop) return;
      const path = deepClone(evalProp(this.store.evalCtx, comp, layer, propPath, this.store.time) || { contours: [] });
      const contour = path.contours[contourIndex || 0];
      if (!contour) return;
      const pt = contour.pts[pointIndex];
      if (!pt) return;
      if (which === 'pt') { pt.x = lp[0]; pt.y = lp[1]; }
      else if (which === 'in') pt.in = { x: lp[0] - pt.x, y: lp[1] - pt.y };
      else if (which === 'out') pt.out = { x: lp[0] - pt.x, y: lp[1] - pt.y };
      if (prop.animated) setKeyAt(prop, this.store.time, path); else prop.value = path;
      this.store.touch();
      this.app.invalidateCaches();
      this.app.markDirty();
      return;
    }
  }

  onMouseUp(e) {
    const d = this.mouse.dragging;
    this.mouse.down = false;
    this.mouse.dragging = null;
    if (!d) return;
    const comp = this.comp;
    if (d.type === 'pen-drag') { this.app.markDirty(); return; }
    if (d.type === 'pan' || d.type === 'move-layer' || d.type === 'scale-layer' || d.type === 'rotate-layer' || d.type === 'anchor-layer' || d.type === 'motion-handle' || d.type === 'mask-point' || d.type === 'shape-point') {
      this.store.endAction();
      this.app.invalidateCaches();
      this.app.refreshAll();
      return;
    }
    if (d.type === 'marquee') {
      const x0 = Math.min(d.startX, d.curX), x1 = Math.max(d.startX, d.curX);
      const y0 = Math.min(d.startY, d.curY), y1 = Math.max(d.startY, d.curY);
      if (x1 - x0 > 4 || y1 - y0 > 4) {
        const ids = [];
        for (const layer of comp.layers) {
          if (!isLayerActive(layer, this.store.time)) continue;
          const b = this.layerScreenBounds(layer);
          if (!b) continue;
          if (b.x1 >= x0 && b.x0 <= x1 && b.y1 >= y0 && b.y0 <= y1) ids.push(layer.id);
        }
        this.store.setSelection({ layers: ids, keys: [], props: [] });
        this.app.refreshAll();
      }
      this.marquee = null;
      this.app.markDirty();
      return;
    }
    if (d.type === 'draw-shape') {
      const [x0, y0] = this.screenToComp(d.startX, d.startY);
      const [x1, y1] = this.screenToComp(d.curX, d.curY);
      const w = x1 - x0, h = y1 - y0;
      if (Math.abs(w) > 3 && Math.abs(h) > 3) {
        this.store.mutate('绘制形状', () => {
          const layer = createLayer('shape', d.shape === 'rect' ? '矩形' : '椭圆', comp);
          const path = d.shape === 'rect'
            ? rectPath(Math.min(x0, x1), Math.min(y0, y1), Math.abs(w), Math.abs(h))
            : ellipsePath((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(w) / 2, Math.abs(h) / 2);
          const g = createShapeGroup('形状');
          g.items.push(createPathItem(path, '路径'));
          g.items.push(createFillItem('#e8a33d'));
          layer.content.groups.push(g);
          layer.inPoint = 0; layer.outPoint = comp.duration;
          comp.layers.unshift(layer);
          this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
        });
        this.app.invalidateCaches();
        this.app.refreshAll();
        this.app.setTool('select');
      }
      return;
    }
    if (d.type === 'draw-field') {
      const [x0, y0] = this.screenToComp(d.startX, d.startY);
      const [x1, y1] = this.screenToComp(d.curX, d.curY);
      const r = Math.hypot(x1 - x0, y1 - y0);
      if (r > 5) {
        this.store.mutate('新建空间场', () => {
          const f = createField('falloff', '空间场 ' + ((comp.fields || []).length + 1));
          f.position.value = [x0, y0];
          f.radius.value = r;
          f.strength.value = 40;
          comp.fields = comp.fields || [];
          comp.fields.push(f);
        });
        this.app.refreshAll();
        this.app.setTool('select');
        this.app.setStatus('已创建空间场（在属性面板「合成」中编辑）');
      }
      return;
    }
  }

  onDblClick(e) {
    const [sx, sy] = this.localPos(e);
    if (this.app.tool === 'pen' && this.penPath) { this.finishPenPath(false); return; }
    if (this.app.tool === 'select') {
      const hit = this.hitTest(sx, sy);
      if (hit && hit.layer.type === 'text') {
        this.store.setSelection({ layers: [hit.layer.id], keys: [], props: [] });
        this.app.refreshAll();
        setTimeout(() => {
          const ta = document.querySelector('#props-body textarea[data-prop="text.content"]');
          if (ta) { ta.focus(); ta.select(); }
        }, 50);
      }
    }
  }

  // ---- 选择工具 ----
  selectMouseDown(sx, sy, e) {
    const comp = this.comp;
    const sel = this.app.selectedLayers();
    // 1. 检查选中图层的变换手柄
    if (sel.length === 1) {
      const handle = this.hitHandle(sel[0], sx, sy);
      if (handle) {
        this.store.beginAction('变换');
        const layer = sel[0];
        const t = this.store.time;
        const anchor = evalProp(this.store.evalCtx, comp, layer, 'transform.anchor', t) || [0, 0];
        const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
        const anchorComp = m2apply(worldM2, anchor);
        const anchorScreen = this.compToScreen(anchorComp[0], anchorComp[1]);
        if (handle === 'rotate') {
          this.mouse.dragging = { type: 'rotate-layer', layerId: layer.id, anchorScreen, startX: sx, startY: sy, startRotation: evalProp(this.store.evalCtx, comp, layer, 'transform.rotation', t) || 0 };
        } else if (handle === 'anchor') {
          this.mouse.dragging = { type: 'anchor-layer', layerId: layer.id, startComp: this.screenToComp(sx, sy), startAnchor: deepClone(anchor), startPos: deepClone(evalProp(this.store.evalCtx, comp, layer, 'transform.position', t) || [0, 0]) };
        } else {
          this.mouse.dragging = { type: 'scale-layer', layerId: layer.id, anchorScreen, startX: sx, startY: sy, startScale: deepClone(evalProp(this.store.evalCtx, comp, layer, 'transform.scale', t) || [100, 100]) };
        }
        return;
      }
      // 2. 运动路径手柄
      const mh = this.hitMotionHandle(sel[0], sx, sy);
      if (mh) {
        this.store.beginAction('编辑运动路径');
        this.mouse.dragging = { type: 'motion-handle', layer: sel[0], keyId: mh.keyId, which: mh.which };
        return;
      }
      // 3. 蒙版路径点 / 形状路径点
      const mp = this.hitMaskPoint(sel[0], sx, sy);
      if (mp) {
        this.store.beginAction('编辑蒙版');
        this.mouse.dragging = { type: 'mask-point', layer: sel[0], maskIndex: mp.maskIndex, pointIndex: mp.pointIndex, contourIndex: mp.contourIndex || 0, which: mp.which };
        return;
      }
      const sp = this.hitShapePathPoint(sel[0], sx, sy);
      if (sp) {
        this.store.beginAction('编辑路径');
        this.mouse.dragging = { type: 'shape-point', layer: sel[0], groupIndex: sp.groupIndex, itemIndex: sp.itemIndex, contourIndex: sp.contourIndex, pointIndex: sp.pointIndex, which: sp.which };
        return;
      }
    }
    // 4. 图层命中
    const hit = this.hitTest(sx, sy);
    if (hit) {
      const layer = hit.layer;
      let ids;
      if (e.shiftKey) {
        const cur = new Set(this.store.selection.layers);
        if (cur.has(layer.id)) cur.delete(layer.id); else cur.add(layer.id);
        ids = [...cur];
      } else if (!this.store.selection.layers.includes(layer.id)) {
        ids = [layer.id];
      } else {
        ids = this.store.selection.layers;
      }
      this.store.setSelection({ layers: ids, keys: [], props: [] });
      this.app.refreshAll();
      // 准备拖动
      this.store.beginAction('移动图层');
      const t = this.store.time;
      const items = ids.map(id => {
        const l = comp.layers.find(x => x.id === id);
        return { layerId: id, startPos: deepClone(evalProp(this.store.evalCtx, comp, l, 'transform.position', t) || [0, 0]) };
      });
      this.mouse.dragging = { type: 'move-layer', startComp: this.screenToComp(sx, sy), items };
      return;
    }
    // 5. 框选
    if (!e.shiftKey) this.store.setSelection({ layers: [], keys: [], props: [] });
    this.mouse.dragging = { type: 'marquee', startX: sx, startY: sy, curX: sx, curY: sy };
    this.marquee = { x0: sx, y0: sy, x1: sx, y1: sy };
    this.app.refreshAll();
  }

  // ---- 手柄命中 ----
  layerScreenBounds(layer) {
    const comp = this.comp, t = this.store.time;
    const ctx = this.store.evalCtx;
    let bounds = null;
    if (layer.type === 'shape') {
      const geo = getShapeGeometry(ctx, comp, layer, t);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const f of geo.fills) for (const c of f.contours) for (const p of c) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      for (const s of geo.strokes) for (const pl of s.polylines) for (const p of pl.points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      if (minX < Infinity) bounds = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    } else if (layer.type === 'text') {
      const vals = {
        content: evalProp(ctx, comp, layer, 'text.content', t),
        fontFamily: evalProp(ctx, comp, layer, 'text.fontFamily', t),
        fontSize: evalProp(ctx, comp, layer, 'text.fontSize', t),
        fontWeight: evalProp(ctx, comp, layer, 'text.fontWeight', t),
        lineHeight: evalProp(ctx, comp, layer, 'text.lineHeight', t),
        letterSpacing: evalProp(ctx, comp, layer, 'text.letterSpacing', t),
        align: evalProp(ctx, comp, layer, 'text.align', t),
      };
      const layout = layoutText(vals);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const line of layout.lines) for (const c of line.chars) {
        minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x + c.w);
        minY = Math.min(minY, c.y - vals.fontSize * 0.9); maxY = Math.max(maxY, c.y + vals.fontSize * 0.25);
      }
      if (minX < Infinity) bounds = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    } else if (layer.type === 'precomp') {
      const ref = this.store.project.comps.find(c => c.id === layer.refComp);
      if (ref) bounds = { x: 0, y: 0, w: ref.width, h: ref.height };
    }
    if (!bounds) return null;
    // 图层空间 → comp 空间 → 屏幕（取变换后包围盒的近似：变换四个角）
    const worldM2 = evalWorldM2(ctx, comp, layer, t);
    const corners = [[bounds.x, bounds.y], [bounds.x + bounds.w, bounds.y], [bounds.x, bounds.y + bounds.h], [bounds.x + bounds.w, bounds.y + bounds.h]];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of corners) {
      const p = m2apply(worldM2, c);
      const s = this.compToScreen(p[0], p[1]);
      minX = Math.min(minX, s[0]); maxX = Math.max(maxX, s[0]);
      minY = Math.min(minY, s[1]); maxY = Math.max(maxY, s[1]);
    }
    return { x0: minX, y0: minY, x1: maxX, y1: maxY };
  }

  hitHandle(layer, sx, sy) {
    const b = this.layerScreenBounds(layer);
    if (!b) return null;
    const tol = 8;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    // 旋转手柄（上方）
    if (Math.hypot(sx - cx, sy - (b.y0 - 24)) < tol) return 'rotate';
    // 锚点手柄（中心，Alt 显示）
    const comp = this.comp, t = this.store.time;
    const anchor = evalProp(this.store.evalCtx, comp, layer, 'transform.anchor', t) || [0, 0];
    const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
    const ap = m2apply(worldM2, anchor);
    const as = this.compToScreen(ap[0], ap[1]);
    if (Math.hypot(sx - as[0], sy - as[1]) < tol) return 'anchor';
    // 八个缩放手柄
    const pts = [
      [b.x0, b.y0], [cx, b.y0], [b.x1, b.y0],
      [b.x0, cy], [b.x1, cy],
      [b.x0, b.y1], [cx, b.y1], [b.x1, b.y1],
    ];
    for (const p of pts) if (Math.hypot(sx - p[0], sy - p[1]) < tol) return 'scale';
    return null;
  }

  hitMotionHandle(layer, sx, sy) {
    const comp = this.comp, t = this.store.time;
    const prop = layer.transform.position;
    if (!prop.animated || !prop.keys.length) return null;
    const worldM2 = layer.parent ? evalWorldM2(this.store.evalCtx, comp, layer, t) : null;
    for (const k of prop.keys) {
      const kv = k.value;
      // 关键帧值是本地位置；运动路径绘制在父级空间——近似用本地值直接投影（无父级时精确）
      const base = this.compToScreen(kv[0], kv[1]);
      if (Math.hypot(sx - base[0], sy - base[1]) < 7) return { keyId: k.id, which: 'pt' };
      if (k.sOut) {
        const h = this.compToScreen(kv[0] + k.sOut[0], kv[1] + k.sOut[1]);
        if (Math.hypot(sx - h[0], sy - h[1]) < 7) return { keyId: k.id, which: 'out' };
      }
      if (k.sIn) {
        const h = this.compToScreen(kv[0] + k.sIn[0], kv[1] + k.sIn[1]);
        if (Math.hypot(sx - h[0], sy - h[1]) < 7) return { keyId: k.id, which: 'in' };
      }
    }
    return null;
  }

  hitMaskPoint(layer, sx, sy) {
    if (!layer.masks || !layer.masks.length) return null;
    const comp = this.comp, t = this.store.time;
    const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
    for (let mi = 0; mi < layer.masks.length; mi++) {
      const mask = layer.masks[mi];
      if (mask.visible === false) continue;
      const path = evalProp(this.store.evalCtx, comp, layer, `masks.${mi}.path`, t);
      if (!path || !path.contours.length) continue;
      for (let ci = 0; ci < path.contours.length; ci++) {
        const contour = path.contours[ci];
        for (let pi = 0; pi < contour.pts.length; pi++) {
          const pt = contour.pts[pi];
          const wp = m2apply(worldM2, [pt.x, pt.y]);
          const sp = this.compToScreen(wp[0], wp[1]);
          if (Math.hypot(sx - sp[0], sy - sp[1]) < 7) return { maskIndex: mi, contourIndex: ci, pointIndex: pi, which: 'pt' };
          if (pt.in) {
            const hp = m2apply(worldM2, [pt.x + pt.in.x, pt.y + pt.in.y]);
            const hs = this.compToScreen(hp[0], hp[1]);
            if (Math.hypot(sx - hs[0], sy - hs[1]) < 6) return { maskIndex: mi, contourIndex: ci, pointIndex: pi, which: 'in' };
          }
          if (pt.out) {
            const hp = m2apply(worldM2, [pt.x + pt.out.x, pt.y + pt.out.y]);
            const hs = this.compToScreen(hp[0], hp[1]);
            if (Math.hypot(sx - hs[0], sy - hs[1]) < 6) return { maskIndex: mi, contourIndex: ci, pointIndex: pi, which: 'out' };
          }
        }
      }
    }
    return null;
  }

  // 形状图层路径顶点命中
  hitShapePathPoint(layer, sx, sy) {
    if (layer.type !== 'shape') return null;
    const comp = this.comp, t = this.store.time;
    const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
    const groups = layer.content?.groups || [];
    for (let gi = 0; gi < groups.length; gi++) {
      const items = groups[gi].items || [];
      for (let ii = 0; ii < items.length; ii++) {
        if (items[ii].kind !== 'path') continue;
        const path = evalProp(this.store.evalCtx, comp, layer, `content.groups.${gi}.items.${ii}.path`, t);
        if (!path || !path.contours) continue;
        for (let ci = 0; ci < path.contours.length; ci++) {
          const contour = path.contours[ci];
          for (let pi = 0; pi < contour.pts.length; pi++) {
            const pt = contour.pts[pi];
            const wp = m2apply(worldM2, [pt.x, pt.y]);
            const sp = this.compToScreen(wp[0], wp[1]);
            if (Math.hypot(sx - sp[0], sy - sp[1]) < 7) return { groupIndex: gi, itemIndex: ii, contourIndex: ci, pointIndex: pi, which: 'pt' };
            if (pt.in) {
              const hp = m2apply(worldM2, [pt.x + pt.in.x, pt.y + pt.in.y]);
              const hs = this.compToScreen(hp[0], hp[1]);
              if (Math.hypot(sx - hs[0], sy - hs[1]) < 6) return { groupIndex: gi, itemIndex: ii, contourIndex: ci, pointIndex: pi, which: 'in' };
            }
            if (pt.out) {
              const hp = m2apply(worldM2, [pt.x + pt.out.x, pt.y + pt.out.y]);
              const hs = this.compToScreen(hp[0], hp[1]);
              if (Math.hypot(sx - hs[0], sy - hs[1]) < 6) return { groupIndex: gi, itemIndex: ii, contourIndex: ci, pointIndex: pi, which: 'out' };
            }
          }
        }
      }
    }
    return null;
  }

  // ---- 钢笔 ----
  penClick(sx, sy, e) {
    const comp = this.comp;
    const [cx, cy] = this.screenToComp(sx, sy);
    if (!this.penPath) {
      this.penPath = { points: [{ x: cx, y: cy, in: null, out: null }], dragging: true, startX: sx, startY: sy };
      this.mouse.dragging = { type: 'pen-drag' };
    } else {
      const first = this.penPath.points[0];
      const [fx, fy] = this.compToScreen(first.x, first.y);
      if (Math.hypot(sx - fx, sy - fy) < 10 && this.penPath.points.length > 2) {
        this.finishPenPath(true);
        return;
      }
      this.penPath.points.push({ x: cx, y: cy, in: null, out: null });
      this.penPath.dragging = true;
      this.penPath.startX = sx; this.penPath.startY = sy;
      this.mouse.dragging = { type: 'pen-drag' };
    }
    this.app.markDirty();
  }

  finishPenPath(closed) {
    const comp = this.comp;
    const pp = this.penPath;
    this.penPath = null;
    this.mouse.dragging = null;
    if (!pp || pp.points.length < 2) { this.app.markDirty(); return; }
    this.store.mutate('绘制路径', () => {
      const layer = createLayer('shape', '路径', comp);
      const g = createShapeGroup('路径');
      g.items.push(createPathItem(pathFromPoints(pp.points, closed), '路径'));
      g.items.push(createStrokeItem('#e8a33d', 3));
      layer.content.groups.push(g);
      layer.inPoint = 0; layer.outPoint = comp.duration;
      comp.layers.unshift(layer);
      this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
    this.app.setTool('select');
  }

  addPinAt(sx, sy) {
    const comp = this.comp;
    const hit = this.hitTest(sx, sy);
    if (!hit || (hit.layer.type !== 'solid3d' && hit.layer.type !== 'node')) {
      this.app.setStatus('图钉需要放在三维实体或节点图层上');
      return;
    }
    const layer = hit.layer;
    const [cx, cy] = this.screenToComp(sx, sy);
    const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, this.store.time);
    const lp = m2apply(m2invert(worldM2), [cx, cy]);
    this.store.mutate('添加图钉', () => {
      const pin = createPin('图钉 ' + ((layer.pins || []).length + 1));
      pin.position.value = lp;
      layer.pins = layer.pins || [];
      layer.pins.push(pin);
      this.store.setSelection({ layers: [layer.id], keys: [], props: [] });
    });
    this.app.invalidateCaches();
    this.app.refreshAll();
    this.app.setStatus('已添加图钉');
  }

  // ---- 渲染 ----
  render() {
    const comp = this.comp;
    const renderer = this.renderer;
    if (!comp) return;
    const cw = this.glCanvas.width, ch = this.glCanvas.height;
    if (cw === 0 || ch === 0) return;
    // 渲染缩放：按显示尺寸决定，限制在 0.5~2
    const fit = Math.min(cw / comp.width, ch / comp.height);
    renderer.scale = clamp(fit * this.view.zoom * 1.0, 0.4, 2);
    const t = this.store.time;
    const fbo = renderer.renderComp(this.store, comp, t, 0);
    renderer.present(fbo, comp, this.view);
    this.drawOverlay();
    this.updateZoomLabel();
    const info = document.getElementById('render-info');
    if (info) info.textContent = `${renderer.stats.drawCalls} 次绘制 · ${comp.width}×${comp.height}`;
    renderer.stats.drawCalls = 0;
  }

  drawOverlay() {
    const ctx = this.overlay.getContext('2d');
    const comp = this.comp;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (!comp) return;
    const app = this.app;
    const t = this.store.time;
    const r = this.viewRect();
    // 画布边界
    ctx.strokeStyle = 'rgba(120,130,150,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    // 网格
    if (app.showGrid) {
      ctx.strokeStyle = 'rgba(120,130,150,0.12)';
      ctx.beginPath();
      const step = 100 * r.z;
      if (step > 8) {
        for (let gx = 0; gx <= comp.width; gx += 100) {
          const [sx] = this.compToScreen(gx, 0);
          ctx.moveTo(sx, r.y); ctx.lineTo(sx, r.y + r.h);
        }
        for (let gy = 0; gy <= comp.height; gy += 100) {
          const [, sy] = this.compToScreen(0, gy);
          ctx.moveTo(r.x, sy); ctx.lineTo(r.x + r.w, sy);
        }
        ctx.stroke();
      }
    }
    // 3D 辅助：坐标轴/摄像机/灯光/场/图钉
    if (app.showGizmo) this.drawGizmos(ctx);
    // 选中图层包围盒与手柄
    const sels = app.selectedLayers();
    for (const layer of sels) {
      const b = this.layerScreenBounds(layer);
      if (!b) continue;
      ctx.strokeStyle = '#e8a33d';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      ctx.setLineDash([]);
      if (sels.length === 1) {
        // 手柄
        ctx.fillStyle = '#1e2026';
        ctx.strokeStyle = '#e8a33d';
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        const pts = [[b.x0, b.y0], [cx, b.y0], [b.x1, b.y0], [b.x0, cy], [b.x1, cy], [b.x0, b.y1], [cx, b.y1], [b.x1, b.y1]];
        for (const p of pts) {
          ctx.beginPath();
          ctx.rect(p[0] - 4, p[1] - 4, 8, 8);
          ctx.fill(); ctx.stroke();
        }
        // 旋转手柄
        ctx.beginPath();
        ctx.arc(cx, b.y0 - 24, 5, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, b.y0 - 19); ctx.lineTo(cx, b.y0);
        ctx.stroke();
        // 锚点
        const anchor = evalProp(this.store.evalCtx, comp, layer, 'transform.anchor', t) || [0, 0];
        const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
        const ap = m2apply(worldM2, anchor);
        const as = this.compToScreen(ap[0], ap[1]);
        ctx.strokeStyle = '#6fb3e0';
        ctx.beginPath();
        ctx.arc(as[0], as[1], 6, 0, Math.PI * 2);
        ctx.moveTo(as[0] - 9, as[1]); ctx.lineTo(as[0] + 9, as[1]);
        ctx.moveTo(as[0], as[1] - 9); ctx.lineTo(as[0], as[1] + 9);
        ctx.stroke();
        // 运动路径
        if (app.showPath) this.drawMotionPath(ctx, layer);
        // 蒙版路径
        this.drawMaskPaths(ctx, layer);
      }
    }
    // 钢笔绘制中
    if (this.penPath) {
      ctx.strokeStyle = '#e8a33d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this.penPath.points.forEach((p, i) => {
        const [sx, sy] = this.compToScreen(p.x, p.y);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      for (const p of this.penPath.points) {
        const [sx, sy] = this.compToScreen(p.x, p.y);
        ctx.fillStyle = '#e8a33d';
        ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 框选
    const d = this.mouse.dragging;
    if (d && d.type === 'marquee') {
      ctx.strokeStyle = '#6fb3e0';
      ctx.fillStyle = 'rgba(111,179,224,0.12)';
      const x = Math.min(d.startX, d.curX), y = Math.min(d.startY, d.curY);
      const w = Math.abs(d.curX - d.startX), h = Math.abs(d.curY - d.startY);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }
    if (d && d.type === 'draw-shape') {
      ctx.strokeStyle = '#e8a33d';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(Math.min(d.startX, d.curX), Math.min(d.startY, d.curY), Math.abs(d.curX - d.startX), Math.abs(d.curY - d.startY));
      ctx.setLineDash([]);
    }
    if (d && d.type === 'draw-field') {
      ctx.strokeStyle = '#d79dff';
      ctx.beginPath();
      ctx.arc(d.startX, d.startY, Math.hypot(d.curX - d.startX, d.curY - d.startY), 0, Math.PI * 2);
      ctx.stroke();
    }
    // 空工程提示
    if (comp.layers.length === 0) {
      const hint = document.getElementById('canvas-hint');
      hint.style.display = 'block';
      hint.innerHTML = '空合成<br><span style="font-size:11px">使用「图层」菜单或左侧工具创建内容</span>';
    } else {
      document.getElementById('canvas-hint').style.display = 'none';
    }
  }

  drawMotionPath(ctx, layer) {
    const comp = this.comp, t = this.store.time;
    const prop = layer.transform.position;
    if (!prop.animated || prop.keys.length < 2) return;
    const ctxEval = this.store.evalCtx;
    // 采样整段位置曲线
    const t0 = prop.keys[0].time, t1 = prop.keys[prop.keys.length - 1].time;
    ctx.strokeStyle = 'rgba(232,163,61,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const tt = t0 + (t1 - t0) * (i / N);
      const v = evalProp(ctxEval, comp, layer, 'transform.position', tt);
      if (!v) continue;
      const wp = layer.parent ? m2apply(evalWorldM2(ctxEval, comp, layer, tt), [0, 0]) : v;
      const p = layer.parent ? wp : v;
      const [sx, sy] = this.compToScreen(p[0], p[1]);
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    // 关键帧点与空间手柄
    for (const k of prop.keys) {
      const [sx, sy] = this.compToScreen(k.value[0], k.value[1]);
      ctx.fillStyle = '#e8a33d';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 5); ctx.lineTo(sx + 5, sy); ctx.lineTo(sx, sy + 5); ctx.lineTo(sx - 5, sy);
      ctx.closePath(); ctx.fill();
      if (k.sOut) {
        const [hx, hy] = this.compToScreen(k.value[0] + k.sOut[0], k.value[1] + k.sOut[1]);
        ctx.strokeStyle = '#6fb3e0';
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = '#6fb3e0';
        ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fill();
      }
      if (k.sIn) {
        const [hx, hy] = this.compToScreen(k.value[0] + k.sIn[0], k.value[1] + k.sIn[1]);
        ctx.strokeStyle = '#98c379';
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = '#98c379';
        ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawMaskPaths(ctx, layer) {
    const comp = this.comp, t = this.store.time;
    const worldM2 = evalWorldM2(this.store.evalCtx, comp, layer, t);
    // 形状路径顶点
    if (layer.type === 'shape') {
      const groups = layer.content?.groups || [];
      ctx.strokeStyle = 'rgba(232,163,61,0.55)';
      ctx.lineWidth = 1;
      for (let gi = 0; gi < groups.length; gi++) {
        const items = groups[gi].items || [];
        for (let ii = 0; ii < items.length; ii++) {
          if (items[ii].kind !== 'path') continue;
          const path = evalProp(this.store.evalCtx, comp, layer, `content.groups.${gi}.items.${ii}.path`, t);
          if (!path || !path.contours) continue;
          for (const contour of path.contours) {
            for (const pt of contour.pts) {
              const wp = m2apply(worldM2, [pt.x, pt.y]);
              const [sx, sy] = this.compToScreen(wp[0], wp[1]);
              ctx.fillStyle = '#e8a33d';
              ctx.beginPath(); ctx.rect(sx - 3, sy - 3, 6, 6); ctx.fill();
              if (pt.in) {
                const hp = m2apply(worldM2, [pt.x + pt.in.x, pt.y + pt.in.y]);
                const [hx, hy] = this.compToScreen(hp[0], hp[1]);
                ctx.strokeStyle = 'rgba(152,195,121,0.8)';
                ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
                ctx.fillStyle = '#98c379';
                ctx.beginPath(); ctx.arc(hx, hy, 3, 0, Math.PI * 2); ctx.fill();
              }
              if (pt.out) {
                const hp = m2apply(worldM2, [pt.x + pt.out.x, pt.y + pt.out.y]);
                const [hx, hy] = this.compToScreen(hp[0], hp[1]);
                ctx.strokeStyle = 'rgba(111,179,224,0.8)';
                ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
                ctx.fillStyle = '#6fb3e0';
                ctx.beginPath(); ctx.arc(hx, hy, 3, 0, Math.PI * 2); ctx.fill();
              }
            }
          }
        }
      }
    }
    if (!layer.masks || !layer.masks.length) return;
    for (let mi = 0; mi < layer.masks.length; mi++) {
      const mask = layer.masks[mi];
      if (mask.visible === false) continue;
      const path = evalProp(this.store.evalCtx, comp, layer, `masks.${mi}.path`, t);
      if (!path) continue;
      ctx.strokeStyle = 'rgba(111,179,224,0.9)';
      ctx.lineWidth = 1.5;
      for (const contour of path.contours) {
        const flat = flattenPath({ contours: [contour] })[0];
        if (!flat || flat.points.length < 2) continue;
        ctx.beginPath();
        flat.points.forEach((p, i) => {
          const wp = m2apply(worldM2, [p.x, p.y]);
          const [sx, sy] = this.compToScreen(wp[0], wp[1]);
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        if (contour.closed) ctx.closePath();
        ctx.stroke();
        for (const pt of contour.pts) {
          const wp = m2apply(worldM2, [pt.x, pt.y]);
          const [sx, sy] = this.compToScreen(wp[0], wp[1]);
          ctx.fillStyle = '#6fb3e0';
          ctx.beginPath(); ctx.rect(sx - 3, sy - 3, 6, 6); ctx.fill();
        }
      }
    }
  }

  drawGizmos(ctx) {
    const comp = this.comp, t = this.store.time;
    const is3D = comp.layers.some(l => l.is3D && isLayerActive(l, t));
    if (!is3D) {
      // 2D 合成：场范围圆
      for (const f of comp.fields || []) {
        if (f.visible === false) continue;
        const pos = evalProp(this.store.evalCtx, comp, { id: f.id, transform: { position: f.position } }, 'transform.position', t) || f.position.value;
        const rad = evalProp(this.store.evalCtx, comp, { id: f.id, transform: { radius: f.radius } }, 'transform.radius', t) ?? f.radius.value;
        const [sx, sy] = this.compToScreen(pos[0], pos[1]);
        ctx.strokeStyle = 'rgba(215,157,255,0.7)';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(sx, sy, rad * this.viewRect().z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#d79dff';
        ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(215,157,255,0.9)';
        ctx.font = '11px sans-serif';
        ctx.fillText(f.name, sx + 8, sy - 8);
      }
      return;
    }
    const ctxEval = this.store.evalCtx;
    // 3D 坐标轴（原点）
    const O = this.worldToScreen([0, 0, 0]);
    const X = this.worldToScreen([200, 0, 0]);
    const Y = this.worldToScreen([0, 200, 0]);
    const Z = this.worldToScreen([0, 0, 200]);
    if (O && X && Y && Z) {
      const axis = (p, color, label) => {
        ctx.strokeStyle = color; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(O[0], O[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
        ctx.fillStyle = color; ctx.font = '10px sans-serif';
        ctx.fillText(label, p[0] + 3, p[1] + 3);
      };
      axis(X, '#e06c75', 'X'); axis(Y, '#98c379', 'Y'); axis(Z, '#6fb3e0', 'Z');
    }
    // 摄像机
    for (const layer of comp.layers) {
      if (layer.type !== 'camera' || !isLayerActive(layer, t)) continue;
      const pos = evalProp(ctxEval, comp, layer, 'transform.position', t) || [0, 0];
      const pz = evalProp(ctxEval, comp, layer, 'transform.positionZ', t) || 0;
      const poi = evalProp(ctxEval, comp, layer, 'camera.pointOfInterest', t) || [0, 0, 0];
      const camPos = [pos[0], pos[1], pz];
      const sp = this.worldToScreen(camPos);
      const tp = this.worldToScreen(poi);
      if (sp && tp) {
        ctx.strokeStyle = 'rgba(232,163,61,0.8)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(sp[0], sp[1]); ctx.lineTo(tp[0], tp[1]); ctx.stroke();
        ctx.setLineDash([]);
        // 摄像机机身（小梯形）
        ctx.fillStyle = 'rgba(232,163,61,0.9)';
        ctx.beginPath();
        ctx.moveTo(sp[0], sp[1] - 8); ctx.lineTo(sp[0] + 12, sp[1] - 4);
        ctx.lineTo(sp[0] + 12, sp[1] + 4); ctx.lineTo(sp[0], sp[1] + 8);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e8a33d'; ctx.font = '10px sans-serif';
        ctx.fillText(layer.name, sp[0] + 14, sp[1] + 3);
      }
    }
    // 灯光
    for (const layer of comp.layers) {
      if (layer.type !== 'light' || !isLayerActive(layer, t)) continue;
      const pos = evalProp(ctxEval, comp, layer, 'transform.position', t) || [0, 0];
      const pz = evalProp(ctxEval, comp, layer, 'transform.positionZ', t) || 0;
      const sp = this.worldToScreen([pos[0], pos[1], pz]);
      if (!sp) continue;
      const type = evalProp(ctxEval, comp, layer, 'light.lightType', t);
      const color = evalProp(ctxEval, comp, layer, 'light.color', t) || [1, 1, 1];
      const css = `rgb(${Math.round(color[0] * 255)},${Math.round(color[1] * 255)},${Math.round(color[2] * 255)})`;
      ctx.fillStyle = css;
      ctx.strokeStyle = css;
      if (type === 'directional') {
        const dir = evalProp(ctxEval, comp, layer, 'light.direction', t) || [-0.4, -0.7, -0.6];
        const ep = this.worldToScreen([pos[0] - dir[0] * 160, pos[1] - dir[1] * 160, pz - dir[2] * 160]);
        ctx.beginPath(); ctx.arc(sp[0], sp[1], 6, 0, Math.PI * 2); ctx.fill();
        if (ep) {
          ctx.beginPath(); ctx.moveTo(sp[0], sp[1]); ctx.lineTo(ep[0], ep[1]); ctx.stroke();
          // 箭头
          const ang = Math.atan2(ep[1] - sp[1], ep[0] - sp[0]);
          ctx.beginPath();
          ctx.moveTo(ep[0], ep[1]);
          ctx.lineTo(ep[0] - 8 * Math.cos(ang - 0.4), ep[1] - 8 * Math.sin(ang - 0.4));
          ctx.lineTo(ep[0] - 8 * Math.cos(ang + 0.4), ep[1] - 8 * Math.sin(ang + 0.4));
          ctx.closePath(); ctx.fill();
        }
      } else {
        ctx.beginPath(); ctx.arc(sp[0], sp[1], 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sp[0], sp[1], 10, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(220,220,230,0.85)'; ctx.font = '10px sans-serif';
      ctx.fillText(layer.name, sp[0] + 12, sp[1] - 8);
    }
    // 场范围
    for (const f of comp.fields || []) {
      if (f.visible === false) continue;
      const fake = { id: f.id, transform: { position: f.position, radius: f.radius, positionZ: f.positionZ } };
      const pos = evalProp(ctxEval, comp, fake, 'transform.position', t) || [0, 0];
      const pz = evalProp(ctxEval, comp, fake, 'transform.positionZ', t) || 0;
      const rad = evalProp(ctxEval, comp, fake, 'transform.radius', t) ?? 200;
      const c = this.worldToScreen([pos[0], pos[1], pz]);
      const e = this.worldToScreen([pos[0] + rad, pos[1], pz]);
      if (!c || !e) continue;
      const rr = Math.hypot(e[0] - c[0], e[1] - c[1]);
      ctx.strokeStyle = 'rgba(215,157,255,0.75)';
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(c[0], c[1], rr, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#d79dff';
      ctx.beginPath(); ctx.arc(c[0], c[1], 4, 0, Math.PI * 2); ctx.fill();
      ctx.font = '10px sans-serif';
      ctx.fillText(f.name, c[0] + 8, c[1] - 8);
    }
    // 图钉
    for (const layer of comp.layers) {
      if (!layer.pins || !layer.pins.length) continue;
      if (!isLayerActive(layer, t)) continue;
      const worldM2 = evalWorldM2(ctxEval, comp, layer, t);
      for (const pin of layer.pins) {
        const fake = { id: pin.id, transform: { position: pin.position, positionZ: pin.positionZ } };
        const pos = evalProp(ctxEval, comp, fake, 'transform.position', t) || [0, 0];
        const wp = m2apply(worldM2, pos);
        const sp = this.worldToScreen([wp[0], wp[1], 0]);
        if (!sp) continue;
        ctx.strokeStyle = '#ffd479';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sp[0] - 6, sp[1]); ctx.lineTo(sp[0] + 6, sp[1]);
        ctx.moveTo(sp[0], sp[1] - 6); ctx.lineTo(sp[0], sp[1] + 6);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(sp[0], sp[1], 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
}

// 本地 mat4 求逆（避免循环引用）
function m4invertLocal(m) {
  const o = new Float32Array(16);
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3], a10=m[4],a11=m[5],a12=m[6],a13=m[7],
        a20=m[8],a21=m[9],a22=m[10],a23=m[11], a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10,
        b03=a01*a12-a02*a11, b04=a01*a13-a03*a11, b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30, b07=a20*a32-a22*a30, b08=a20*a33-a23*a30,
        b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
  let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if (!det) return m4identity();
  det = 1 / det;
  o[0]=(a11*b11-a12*b10+a13*b09)*det; o[1]=(a02*b10-a01*b11-a03*b09)*det;
  o[2]=(a31*b05-a32*b04+a33*b03)*det; o[3]=(a22*b04-a21*b05-a23*b03)*det;
  o[4]=(a12*b08-a10*b11-a13*b07)*det; o[5]=(a00*b11-a02*b08+a03*b07)*det;
  o[6]=(a32*b02-a30*b05-a33*b01)*det; o[7]=(a20*b05-a22*b02+a23*b01)*det;
  o[8]=(a10*b10-a11*b08+a13*b06)*det; o[9]=(a01*b08-a00*b10-a03*b06)*det;
  o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
  o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det;
  o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
  return o;
}
