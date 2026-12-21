// 合成画布与交互式控件叠加层：2D/3D 变换拖拽（父级下跟手）、锚点无偏移调整、空间运动路径与手柄编辑、钢笔/形状绘制、图钉编辑与辅助指示

import {
  clamp,
  lerp,
  mat4Invert,
  mat4Multiply,
  mat4TransformPoint,
  mat4TransformVector,
  composeAERotScale,
  evalCubicBezier,
  DEG2RAD,
} from '../core/math.js';
import { addOrUpdateKeyframe, cloneVal, invalidateSpatialCache } from '../core/property.js';
import { evalProperty } from '../core/expressions.js';
import {
  getLayerById,
  getCompById,
  getLayerLocalTransform,
  getLayerWorldMatrix,
  getParentWorldMatrix,
  moveAnchorPreserveVisual,
  createLayer,
  createPuppetPin,
  isLayerActiveAtTime,
  defaultRectPath,
  defaultEllipsePath,
} from '../core/project.js';
import { evaluateShapeLayerGeometry, flattenContour, contourSignedAreaPts } from '../geometry/shapes.js';
import { layoutText } from '../geometry/fonts.js';
import { evaluateNodeGraphOutput } from '../nodes/nodeGraph.js';
import { evaluateMesh3DLayerLocal } from '../sim/particles.js';

export class ViewportController {
  constructor(containerEl, app) {
    this.containerEl = containerEl;
    this.app = app;

    this.stageEl = document.createElement('div');
    this.stageEl.className = 'viewport-stage';
    this.containerEl.appendChild(this.stageEl);

    this.glCanvas = document.createElement('canvas');
    this.glCanvas.className = 'viewport-gl-canvas';
    this.stageEl.appendChild(this.glCanvas);

    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.className = 'viewport-overlay-canvas';
    this.stageEl.appendChild(this.overlayCanvas);
    this.octx = this.overlayCanvas.getContext('2d');

    this.emptyHintEl = document.createElement('div');
    this.emptyHintEl.className = 'viewport-empty-hint';
    this.emptyHintEl.innerHTML =
      '<div class="hint-title">当前合成暂无可见图层</div><div class="hint-sub">点击上方「+ 新建图层」或使用矩形 / 椭圆 / 钢笔 / 文字工具直接在画布创作</div>';
    this.stageEl.appendChild(this.emptyHintEl);

    this.hudBadgeEl = document.createElement('div');
    this.hudBadgeEl.className = 'viewport-hud-badge';
    this.stageEl.appendChild(this.hudBadgeEl);

    // 视图缩放与平移状态
    this.viewZoom = 1;
    this.viewFit = true;
    this.viewPan = [0, 0];
    this.showGrid = false;
    this.showGizmos = true;
    this.tool = 'select'; // 'select' | 'hand' | 'anchor' | 'pen' | 'rect' | 'ellipse' | 'text' | 'pin' | 'orbit'

    this._drag = null;
    this._penDraft = null;
    this._penTargetLayerId = null;
    this._penAsHole = false;
    this._interactiveHandles = [];
    this._pickGizmoTargets = [];
    this._layoutMetrics = { scale: 1, offsetX: 0, offsetY: 0, dispW: 1280, dispH: 720 };

    this._bindEvents();
  }

  startPenForLayerContour(layerId, asHole = false) {
    this._penTargetLayerId = layerId;
    this._penAsHole = !!asHole;
    this._penDraft = null;
    this.tool = 'pen';
    this.drawOverlays();
  }

  getCanvas() {
    return this.glCanvas;
  }

  // 计算画布与容器之间的屏幕像素映射
  updateLayoutMetrics(comp) {
    if (!comp) return;
    const rect = this.stageEl.getBoundingClientRect();
    const availW = Math.max(100, rect.width - 24);
    const availH = Math.max(100, rect.height - 24);
    const fitScale = Math.min(availW / comp.width, availH / comp.height);
    const scale = this.viewFit ? fitScale : fitScale * this.viewZoom;
    const dispW = Math.max(2, comp.width * scale);
    const dispH = Math.max(2, comp.height * scale);
    const offsetX = (rect.width - dispW) * 0.5 + this.viewPan[0];
    const offsetY = (rect.height - dispH) * 0.5 + this.viewPan[1];

    this._layoutMetrics = { scale, offsetX, offsetY, dispW, dispH, stageW: rect.width, stageH: rect.height };

    this.glCanvas.style.width = `${dispW}px`;
    this.glCanvas.style.height = `${dispH}px`;
    this.glCanvas.style.left = `${offsetX}px`;
    this.glCanvas.style.top = `${offsetY}px`;
    this.glCanvas.classList.toggle('transparent-checker', !!comp.transparentBg);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ow = Math.max(2, Math.round(rect.width * dpr));
    const oh = Math.max(2, Math.round(rect.height * dpr));
    if (this.overlayCanvas.width !== ow || this.overlayCanvas.height !== oh) {
      this.overlayCanvas.width = ow;
      this.overlayCanvas.height = oh;
    }
    this.overlayCanvas.style.width = `${rect.width}px`;
    this.overlayCanvas.style.height = `${rect.height}px`;
  }

  clientToStage(clientX, clientY) {
    const r = this.stageEl.getBoundingClientRect();
    return [clientX - r.left, clientY - r.top];
  }

  stageToNormalized(sx, sy) {
    const { offsetX, offsetY, dispW, dispH } = this._layoutMetrics;
    return [(sx - offsetX) / dispW, (sy - offsetY) / dispH];
  }

  compToStage(cx, cy, comp) {
    const { offsetX, offsetY, dispW, dispH } = this._layoutMetrics;
    return [offsetX + (cx / comp.width) * dispW, offsetY + (cy / comp.height) * dispH];
  }

  aePointToStage(aePt, comp) {
    const norm = this.app.compositor.projectAEPointToNormalized(aePt, comp);
    const { offsetX, offsetY, dispW, dispH } = this._layoutMetrics;
    return {
      x: offsetX + norm.x * dispW,
      y: offsetY + norm.y * dispH,
      visible: norm.visible,
    };
  }

  // 根据当前 3D 摄像机投影，计算屏幕像素增量在目标世界平面上的 AE 世界位移
  screenDeltaToWorldDelta(dxStage, dyStage, refWorldAE, comp) {
    const { dispW, dispH } = this._layoutMetrics;
    const cam = this.app.compositor.getActiveThreeCamera();
    if (!cam) {
      return [(dxStage / dispW) * comp.width, (dyStage / dispH) * comp.height, 0];
    }
    // 使用中心深度比例把像素增量映射到与摄影机正交且经过 refWorldAE 的平面
    const p0 = this.aePointToStage(refWorldAE, comp);
    const pX = this.aePointToStage([refWorldAE[0] + 100, refWorldAE[1], refWorldAE[2] || 0], comp);
    const pY = this.aePointToStage([refWorldAE[0], refWorldAE[1] + 100, refWorldAE[2] || 0], comp);

    // 2x2 屏幕雅可比逆映射（即使摄像机倾斜/旋转依然精确跟手）
    const ax = (pX.x - p0.x) / 100;
    const ay = (pX.y - p0.y) / 100;
    const bx = (pY.x - p0.x) / 100;
    const by = (pY.y - p0.y) / 100;
    const det = ax * by - ay * bx;
    if (Math.abs(det) > 1e-5) {
      return [
        (dxStage * by - dyStage * bx) / det,
        (ax * dyStage - ay * dxStage) / det,
        0,
      ];
    }
    return [(dxStage / dispW) * comp.width, (dyStage / dispH) * comp.height, 0];
  }

  // 把世界增量经父级矩阵逆变换到本地 position 增量
  applyWorldDeltaToLayerPosition(project, comp, layer, worldDelta, time) {
    const parentM = getParentWorldMatrix(project, comp, layer, time);
    const invParentM = mat4Invert(parentM);
    const localDelta = mat4TransformVector(invParentM, worldDelta);
    const curPos = evalProperty(project, comp, layer, 'transform.position', time);
    const nextPos = [
      (curPos[0] || 0) + localDelta[0],
      (curPos[1] || 0) + localDelta[1],
      layer.is3D ? (curPos[2] || 0) + localDelta[2] : (curPos[2] || 0),
    ];
    this.app.setPropertyValue(layer, 'transform.position', nextPos, time);
  }

  drawOverlays() {
    const project = this.app.project;
    const comp = this.app.getActiveComp();
    if (!comp) return;
    this.updateLayoutMetrics(comp);

    const hasVisible = comp.layers.some((l) => l.visible);
    this.emptyHintEl.style.display = hasVisible ? 'none' : 'flex';

    const t = comp.currentTime;
    const selIds = project.selectedLayerIds || [];
    this.hudBadgeEl.textContent = `${comp.name} · ${comp.width}×${comp.height} · ${comp.fps}fps · ${
      selIds.length === 0 ? '未选中图层' : selIds.length === 1 ? `已选: ${getLayerById(comp, selIds[0])?.name || ''}` : `已多选 ${selIds.length} 个图层`
    }`;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ctx = this.octx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, this._layoutMetrics.stageW, this._layoutMetrics.stageH);

    // 辅助参考网格
    if (this.showGrid) {
      this._drawGrid(ctx, comp);
    }

    if (!this.showGizmos || this.app.isExportMode) {
      ctx.restore();
      return;
    }

    // 1. 绘制场景中所有空间场、光源、摄像机与空物体辅助指示
    this._interactiveHandles = [];
    this._pickGizmoTargets = [];
    let fieldIdx = 0;
    for (const lyr of comp.layers) {
      if (!isLayerActiveAtTime(lyr, t)) continue;
      const isSel = selIds.includes(lyr.id);
      if (lyr.spatialField && lyr.spatialField.enabled) {
        this._drawSpatialFieldGizmo(ctx, project, comp, lyr, t, isSel, fieldIdx++);
      }
      if (lyr.type === 'light') {
        this._drawLightGizmo(ctx, project, comp, lyr, t, isSel);
      }
      if (lyr.type === 'camera') {
        this._drawCameraTargetGizmo(ctx, project, comp, lyr, t, isSel);
      }
      if (lyr.type === 'null' && !isSel) {
        this._drawNullIconGizmo(ctx, project, comp, lyr, t);
      }
    }

    // 2. 绘制选中图层的边界、变换手柄、运动路径与控制点（仅当图层在当前时间可见且激活）
    for (const lid of selIds) {
      const lyr = getLayerById(comp, lid);
      if (!lyr || !lyr.visible || !isLayerActiveAtTime(lyr, t)) continue;
      this._drawLayerGizmos(ctx, project, comp, lyr, t, selIds.length === 1);
    }

    // 多选联合提示框
    if (selIds.length > 1) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const lid of selIds) {
        const lyr = getLayerById(comp, lid);
        if (!lyr) continue;
        const wp = mat4TransformPoint(getLayerWorldMatrix(project, comp, lyr, t), [0, 0, 0]);
        const sp = this.aePointToStage(wp, comp);
        minX = Math.min(minX, sp.x); minY = Math.min(minY, sp.y);
        maxX = Math.max(maxX, sp.x); maxY = Math.max(maxY, sp.y);
      }
      if (Number.isFinite(minX)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(minX - 24, minY - 24, maxX - minX + 48, maxY - minY + 48);
        ctx.restore();
      }
    }

    // 钢笔草稿预览
    if (this._penDraft && this._penDraft.points.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const pts = this._penDraft.points;
      const p0 = this.compToStage(pts[0].x, pts[0].y, comp);
      ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const c1 = this.compToStage(a.x + a.outX, a.y + a.outY, comp);
        const c2 = this.compToStage(b.x + b.inX, b.y + b.inY, comp);
        const p = this.compToStage(b.x, b.y, comp);
        ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p[0], p[1]);
      }
      ctx.stroke();
      for (const pt of pts) {
        const sp = this.compToStage(pt.x, pt.y, comp);
        ctx.fillStyle = '#fff';
        ctx.fillRect(sp[0] - 3.5, sp[1] - 3.5, 7, 7);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawGrid(ctx, comp) {
    const { offsetX, offsetY, dispW, dispH } = this._layoutMetrics;
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, dispW, dispH);
    ctx.clip();

    const step = 80;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= comp.width; x += step) {
      const sx = offsetX + (x / comp.width) * dispW;
      ctx.beginPath(); ctx.moveTo(sx, offsetY); ctx.lineTo(sx, offsetY + dispH); ctx.stroke();
    }
    for (let y = 0; y <= comp.height; y += step) {
      const sy = offsetY + (y / comp.height) * dispH;
      ctx.beginPath(); ctx.moveTo(offsetX, sy); ctx.lineTo(offsetX + dispW, sy); ctx.stroke();
    }
    // 中心十字与动作安全框
    const [cx, cy] = this.compToStage(comp.width * 0.5, comp.height * 0.5, comp);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy); ctx.lineTo(cx + 16, cy);
    ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 16);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(offsetX + dispW * 0.05, offsetY + dispH * 0.05, dispW * 0.9, dispH * 0.9);
    ctx.restore();
  }

  _drawSpatialFieldGizmo(ctx, project, comp, lyr, t, isSel, fieldIdx = 0) {
    const wm = getLayerWorldMatrix(project, comp, lyr, t);
    const wp = mat4TransformPoint(wm, [0, 0, 0]);
    const radius = evalProperty(project, comp, lyr, 'spatialField.radius', t);
    const sp = this.aePointToStage(wp, comp);
    const spEdge = this.aePointToStage([wp[0] + radius, wp[1], wp[2]], comp);
    if (!sp.visible) return;

    const rPx = Math.max(12, Math.hypot(spEdge.x - sp.x, spEdge.y - sp.y));
    const kind = lyr.spatialField?.kind || 'noise';
    const kindNames = { noise: '噪波', radial: '辐射', vortex: '涡旋', directional: '定向' };
    this._pickGizmoTargets.push({ layerId: lyr.id, x: sp.x, y: sp.y, r: 14 });

    ctx.save();
    ctx.strokeStyle = isSel ? 'rgba(251, 113, 133, 0.92)' : 'rgba(251, 113, 133, 0.28)';
    ctx.lineWidth = isSel ? 1.5 : 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 场类型中心微图标（径向箭头 / 涡旋弧线 / 定向矢量 / 噪波波浪）
    ctx.strokeStyle = isSel ? '#fb7185' : 'rgba(251, 113, 133, 0.72)';
    ctx.fillStyle = isSel ? '#fb7185' : 'rgba(251, 113, 133, 0.72)';
    ctx.lineWidth = 1.4;
    if (kind === 'radial') {
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(a) * 3, sp.y + Math.sin(a) * 3);
        ctx.lineTo(sp.x + Math.cos(a) * 11, sp.y + Math.sin(a) * 11);
        ctx.stroke();
      }
    } else if (kind === 'vortex') {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 9, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 5, Math.PI, Math.PI * 2.4);
      ctx.stroke();
    } else if (kind === 'directional') {
      const dir = evalProperty(project, comp, lyr, 'spatialField.direction', t) || [1, 0, 0];
      const ang = Math.atan2(dir[1] || 0, dir[0] || 1);
      ctx.beginPath();
      ctx.moveTo(sp.x - Math.cos(ang) * 8, sp.y - Math.sin(ang) * 8);
      ctx.lineTo(sp.x + Math.cos(ang) * 10, sp.y + Math.sin(ang) * 10);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(sp.x - 9, sp.y);
      ctx.quadraticCurveTo(sp.x - 4.5, sp.y - 6, sp.x, sp.y);
      ctx.quadraticCurveTo(sp.x + 4.5, sp.y + 6, sp.x + 9, sp.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // 标签错开角度分布在外圈边缘，避免多个空间场共享锚点时文字重叠
    const ang = -0.35 - (fieldIdx % 4) * 0.42;
    const labelOff = Math.min(rPx, 118);
    const lx = sp.x + Math.cos(ang) * labelOff + 6;
    const ly = sp.y + Math.sin(ang) * labelOff;
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText(isSel ? `${lyr.name}(${kindNames[kind] || kind})` : `场:${lyr.name}`, lx, ly);
    ctx.restore();
  }

  _drawLightGizmo(ctx, project, comp, lyr, t, isSel) {
    const wm = getLayerWorldMatrix(project, comp, lyr, t);
    const wp = mat4TransformPoint(wm, [0, 0, 0]);
    const sp = this.aePointToStage(wp, comp);
    if (!sp.visible) return;
    const col = evalProperty(project, comp, lyr, 'light.color', t);
    const css = `rgb(${Math.round(col[0] * 255)}, ${Math.round(col[1] * 255)}, ${Math.round(col[2] * 255)})`;
    this._pickGizmoTargets.push({ layerId: lyr.id, x: sp.x, y: sp.y, r: 15 });

    ctx.save();
    ctx.strokeStyle = isSel ? '#fde047' : css;
    ctx.fillStyle = css;
    ctx.lineWidth = isSel ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(sp.x + Math.cos(a) * 7.5, sp.y + Math.sin(a) * 7.5);
      ctx.lineTo(sp.x + Math.cos(a) * 11.5, sp.y + Math.sin(a) * 11.5);
      ctx.stroke();
    }
    if (lyr.light.lightType === 'directional') {
      const tgt = evalProperty(project, comp, lyr, 'light.target', t);
      const tsp = this.aePointToStage(tgt, comp);
      if (isSel) {
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(tsp.x, tsp.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // 目标点手柄（仅选中灯光时展示且支持拖拽）
        ctx.strokeStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(tsp.x, tsp.y, 6, 0, Math.PI * 2);
        ctx.moveTo(tsp.x - 9, tsp.y); ctx.lineTo(tsp.x + 9, tsp.y);
        ctx.moveTo(tsp.x, tsp.y - 9); ctx.lineTo(tsp.x, tsp.y + 9);
        ctx.stroke();
        this._interactiveHandles.push({
          kind: 'lightTarget',
          layerId: lyr.id,
          x: tsp.x,
          y: tsp.y,
          worldAnchor: tgt,
        });
      } else {
        // 未选中灯光仅画短朝向指示线，不跨画面拉长虚线
        const ang = Math.atan2(tsp.y - sp.y, tsp.x - sp.x);
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(ang) * 12, sp.y + Math.sin(ang) * 12);
        ctx.lineTo(sp.x + Math.cos(ang) * 26, sp.y + Math.sin(ang) * 26);
        ctx.stroke();
      }
    }
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = isSel ? '#fef08a' : 'rgba(226, 232, 240, 0.72)';
    ctx.fillText(lyr.name, sp.x + 12, sp.y + 4);
    ctx.restore();
  }

  _drawCameraTargetGizmo(ctx, project, comp, lyr, t, isSel) {
    const wm = getLayerWorldMatrix(project, comp, lyr, t);
    const camW = mat4TransformPoint(wm, [0, 0, 0]);
    const csp = this.aePointToStage(camW, comp);
    if (csp.visible) {
      this._pickGizmoTargets.push({ layerId: lyr.id, x: csp.x, y: csp.y, r: 14 });
      ctx.save();
      ctx.strokeStyle = isSel ? '#38bdf8' : 'rgba(56, 189, 248, 0.5)';
      ctx.fillStyle = isSel ? 'rgba(56, 189, 248, 0.25)' : 'rgba(56, 189, 248, 0.1)';
      ctx.lineWidth = 1.3;
      ctx.fillRect(csp.x - 8, csp.y - 5, 13, 10);
      ctx.strokeRect(csp.x - 8, csp.y - 5, 13, 10);
      ctx.beginPath();
      ctx.moveTo(csp.x + 5, csp.y - 2);
      ctx.lineTo(csp.x + 11, csp.y - 5);
      ctx.lineTo(csp.x + 11, csp.y + 5);
      ctx.lineTo(csp.x + 5, csp.y + 2);
      ctx.closePath();
      ctx.stroke();
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = isSel ? '#38bdf8' : 'rgba(148, 163, 184, 0.78)';
      ctx.fillText(lyr.name, csp.x + 14, csp.y + 4);
      ctx.restore();
    }
    if (!isSel || !lyr.camera.useTarget) return;
    const tgt = evalProperty(project, comp, lyr, 'camera.target', t);
    const tsp = this.aePointToStage(tgt, comp);
    if (!tsp.visible) return;
    ctx.save();
    if (csp.visible) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(csp.x, csp.y);
      ctx.lineTo(tsp.x, tsp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(tsp.x, tsp.y, 7, 0, Math.PI * 2);
    ctx.moveTo(tsp.x - 11, tsp.y); ctx.lineTo(tsp.x + 11, tsp.y);
    ctx.moveTo(tsp.x, tsp.y - 11); ctx.lineTo(tsp.x, tsp.y + 11);
    ctx.stroke();
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('摄像机目标点', tsp.x + 10, tsp.y - 6);
    this._interactiveHandles.push({
      kind: 'cameraTarget',
      layerId: lyr.id,
      x: tsp.x,
      y: tsp.y,
      worldAnchor: tgt,
    });
    ctx.restore();
  }

  _drawNullIconGizmo(ctx, project, comp, lyr, t) {
    const wm = getLayerWorldMatrix(project, comp, lyr, t);
    const wp = mat4TransformPoint(wm, [0, 0, 0]);
    const sp = this.aePointToStage(wp, comp);
    if (!sp.visible) return;
    this._pickGizmoTargets.push({ layerId: lyr.id, x: sp.x, y: sp.y, r: 12 });
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sp.x - 6, sp.y - 6, 12, 12);
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(248, 113, 113, 0.65)';
    ctx.fillText(lyr.name, sp.x + 9, sp.y + 3);
    ctx.restore();
  }

  _getMaskWorldMatrix(project, comp, lyr, worldM) {
    if (lyr.type === 'precomp') {
      const cc = getCompById(project, lyr.precomp?.compId);
      if (cc) {
        return mat4Multiply(worldM, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, cc.width * 0.5, cc.height * 0.5, 0, 1]);
      }
    }
    return worldM;
  }

  _computeLayerLocalBounds(project, comp, lyr, t, anchor) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const z = anchor?.[2] || 0;
    const expand = (x, y) => {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    };
    if (lyr.type === 'shape') {
      const geom = evaluateShapeLayerGeometry(project, comp, lyr, t, (gId, oId, evT) =>
        evaluateNodeGraphOutput(project, comp, gId, oId, evT)
      );
      for (const c of geom.contours || []) {
        for (const p of flattenContour(c, 4)) expand(p[0], p[1]);
      }
    } else if (lyr.type === 'text') {
      const fontSize = evalProperty(project, comp, lyr, 'text.fontSize', t);
      const tracking = evalProperty(project, comp, lyr, 'text.tracking', t);
      const layout = layoutText(lyr.text?.content || '', {
        fontId: lyr.text?.fontId,
        fontSize,
        tracking,
        leading: lyr.text?.leading || 1.28,
        align: lyr.text?.align || 'center',
      });
      for (const item of layout.items || []) {
        const half = Math.max(fontSize * 0.5, item.adv * 0.55);
        expand(item.cx - half, item.cy - fontSize * 0.6);
        expand(item.cx + half, item.cy + fontSize * 0.6);
      }
    } else if (lyr.type === 'mesh3d') {
      const mData = evaluateMesh3DLayerLocal(project, comp, lyr, t);
      if (mData && mData.positions) {
        for (let i = 0; i < mData.positions.length; i += 3) {
          expand(mData.positions[i], -mData.positions[i + 1]);
        }
      }
    } else if (lyr.type === 'precomp') {
      const cc = getCompById(project, lyr.precomp?.compId);
      const cw = cc?.width || 400;
      const ch = cc?.height || 400;
      expand(0, 0);
      expand(cw, ch);
    }

    if (!Number.isFinite(minX) || maxX - minX < 16 || maxY - minY < 16) {
      const ax = anchor?.[0] || 0;
      const ay = anchor?.[1] || 0;
      return { minX: ax - 76, maxX: ax + 76, minY: ay - 76, maxY: ay + 76, z };
    }
    return { minX: minX - 10, maxX: maxX + 10, minY: minY - 10, maxY: maxY + 10, z };
  }

  _drawLayerGizmos(ctx, project, comp, lyr, t, isSingle) {
    const worldM = getLayerWorldMatrix(project, comp, lyr, t);
    const parentM = getParentWorldMatrix(project, comp, lyr, t);
    const anchor = evalProperty(project, comp, lyr, 'transform.anchorPoint', t);

    // 世界原点（即锚点落点）
    const anchorWorld = mat4TransformPoint(worldM, anchor);
    const originSP = this.aePointToStage(anchorWorld, comp);

    // 1. 运动路径（在最终画面投影下绘制，支持父级下拖动关键帧和空间切线手柄）
    const posProp = lyr.transform.position;
    if (posProp.animated && posProp.keyframes.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.4;
      const kfs = posProp.keyframes;
      for (let i = 0; i < kfs.length - 1; i++) {
        const k0 = kfs[i], k1 = kfs[i + 1];
        const p0 = k0.value, p3 = k1.value;
        const p1 = [p0[0] + (k0.outTangent?.[0] || 0), p0[1] + (k0.outTangent?.[1] || 0), (p0[2] || 0) + (k0.outTangent?.[2] || 0)];
        const p2 = [p3[0] + (k1.inTangent?.[0] || 0), p3[1] + (k1.inTangent?.[1] || 0), (p3[2] || 0) + (k1.inTangent?.[2] || 0)];
        ctx.beginPath();
        for (let s = 0; s <= 24; s++) {
          const lp = evalCubicBezier(p0, p1, p2, p3, s / 24);
          const wp = mat4TransformPoint(parentM, lp);
          const sp = this.aePointToStage(wp, comp);
          if (s === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 空间关键帧点与空间切线手柄
      for (let i = 0; i < kfs.length; i++) {
        const kf = kfs[i];
        const kw = mat4TransformPoint(parentM, kf.value);
        const ksp = this.aePointToStage(kw, comp);
        if (!ksp.visible) continue;

        const drawTangentHandle = (tang, kind) => {
          if (!tang || Math.hypot(tang[0] || 0, tang[1] || 0, tang[2] || 0) < 0.5) return;
          const tw = mat4TransformPoint(parentM, [kf.value[0] + tang[0], kf.value[1] + tang[1], (kf.value[2] || 0) + (tang[2] || 0)]);
          const tsp = this.aePointToStage(tw, comp);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.beginPath(); ctx.moveTo(ksp.x, ksp.y); ctx.lineTo(tsp.x, tsp.y); ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath(); ctx.arc(tsp.x, tsp.y, 4, 0, Math.PI * 2); ctx.fill();
          this._interactiveHandles.push({
            kind: 'spatialTangent',
            layerId: lyr.id,
            kfIndex: i,
            tangentKind: kind,
            x: tsp.x,
            y: tsp.y,
            worldAnchor: tw,
          });
        };

        drawTangentHandle(kf.inTangent, 'in');
        drawTangentHandle(kf.outTangent, 'out');

        ctx.fillStyle = Math.abs(kf.time - t) < 0.02 ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(ksp.x - 4, ksp.y - 4, 8, 8);
        if (kf.tangentBroken) {
          ctx.strokeStyle = '#fb7185';
          ctx.strokeRect(ksp.x - 6, ksp.y - 6, 12, 12);
        }
        this._interactiveHandles.push({
          kind: 'spatialKf',
          layerId: lyr.id,
          kfIndex: i,
          x: ksp.x,
          y: ksp.y,
          worldAnchor: kw,
        });
      }
      ctx.restore();
    }

    if (!originSP.visible) return;

    // 2. 锚点准星（在锚点位置绘制）
    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(originSP.x, originSP.y, 6, 0, Math.PI * 2);
    ctx.moveTo(originSP.x - 9, originSP.y); ctx.lineTo(originSP.x + 9, originSP.y);
    ctx.moveTo(originSP.x, originSP.y - 9); ctx.lineTo(originSP.x, originSP.y + 9);
    ctx.stroke();
    this._interactiveHandles.push({
      kind: 'anchor',
      layerId: lyr.id,
      x: originSP.x,
      y: originSP.y,
      worldAnchor: anchorWorld,
    });

    // 3. 2D/3D 轴向与真实包围盒缩放/旋转手柄（仅单选时显示完整手柄以免混乱）
    if (isSingle && lyr.type !== 'camera') {
      const axisLen = 68;
      const xTipW = mat4TransformPoint(worldM, [anchor[0] + axisLen, anchor[1], anchor[2] || 0]);
      const yTipW = mat4TransformPoint(worldM, [anchor[0], anchor[1] + axisLen, anchor[2] || 0]);
      const xTip = this.aePointToStage(xTipW, comp);
      const yTip = this.aePointToStage(yTipW, comp);

      const lt = getLayerLocalTransform(project, comp, lyr, t);
      const rotOnlyM = composeAERotScale({
        scale: [100, 100, 100],
        rotationX: lt.rotationX,
        rotationY: lt.rotationY,
        rotationZ: lt.rotationZ,
      });
      const parentAxisX = mat4TransformVector(rotOnlyM, [1, 0, 0]);
      const parentAxisY = mat4TransformVector(rotOnlyM, [0, 1, 0]);
      const parentAxisZ = mat4TransformVector(rotOnlyM, [0, 0, -1]);

      // X 轴 (红)
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(originSP.x, originSP.y); ctx.lineTo(xTip.x, xTip.y); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(xTip.x, xTip.y, 4.5, 0, Math.PI * 2); ctx.fill();

      // Y 轴 (绿)
      ctx.strokeStyle = '#22c55e';
      ctx.beginPath(); ctx.moveTo(originSP.x, originSP.y); ctx.lineTo(yTip.x, yTip.y); ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(yTip.x, yTip.y, 4.5, 0, Math.PI * 2); ctx.fill();

      if (lyr.is3D) {
        const zTipW = mat4TransformPoint(worldM, [anchor[0], anchor[1], (anchor[2] || 0) - axisLen]);
        const zTip = this.aePointToStage(zTipW, comp);
        ctx.strokeStyle = '#3b82f6';
        ctx.beginPath(); ctx.moveTo(originSP.x, originSP.y); ctx.lineTo(zTip.x, zTip.y); ctx.stroke();
        ctx.fillStyle = '#3b82f6';
        ctx.beginPath(); ctx.arc(zTip.x, zTip.y, 4.5, 0, Math.PI * 2); ctx.fill();
        this._interactiveHandles.push({
          kind: 'axisZ',
          layerId: lyr.id,
          x: zTip.x,
          y: zTip.y,
          worldAnchor: anchorWorld,
          parentAxisDir: parentAxisZ,
        });
      }

      this._interactiveHandles.push({
        kind: 'axisX',
        layerId: lyr.id,
        x: xTip.x,
        y: xTip.y,
        worldAnchor: anchorWorld,
        parentAxisDir: parentAxisX,
      });
      this._interactiveHandles.push({
        kind: 'axisY',
        layerId: lyr.id,
        x: yTip.x,
        y: yTip.y,
        worldAnchor: anchorWorld,
        parentAxisDir: parentAxisY,
      });

      // 基于真实包围盒的外框、四角缩放手柄与顶部旋转手柄
      const b = this._computeLayerLocalBounds(project, comp, lyr, t, anchor);
      const midX = (b.minX + b.maxX) * 0.5;
      const corners = [
        [b.minX, b.minY, b.z],
        [b.maxX, b.minY, b.z],
        [b.maxX, b.maxY, b.z],
        [b.minX, b.maxY, b.z],
      ].map((pt) => this.aePointToStage(mat4TransformPoint(worldM, pt), comp));

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      ctx.lineTo(corners[1].x, corners[1].y);
      ctx.lineTo(corners[2].x, corners[2].y);
      ctx.lineTo(corners[3].x, corners[3].y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      for (const cSP of corners) {
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.fillRect(cSP.x - 4, cSP.y - 4, 8, 8);
        ctx.strokeRect(cSP.x - 4, cSP.y - 4, 8, 8);
        this._interactiveHandles.push({
          kind: 'scale',
          layerId: lyr.id,
          x: cSP.x,
          y: cSP.y,
          centerX: originSP.x,
          centerY: originSP.y,
        });
      }

      const topMidSP = this.aePointToStage(mat4TransformPoint(worldM, [midX, b.minY, b.z]), comp);
      const rotSP = this.aePointToStage(mat4TransformPoint(worldM, [midX, b.minY - 36, b.z]), comp);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(topMidSP.x, topMidSP.y); ctx.lineTo(rotSP.x, rotSP.y); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(rotSP.x, rotSP.y, 5, 0, Math.PI * 2); ctx.fill();
      this._interactiveHandles.push({ kind: 'rotate', layerId: lyr.id, x: rotSP.x, y: rotSP.y, centerX: originSP.x, centerY: originSP.y });
    }

    // 4. 形状路径与蒙版路径节点/切线手柄编辑（共用辅助绘制）
    if (isSingle && lyr.type === 'shape' && lyr.shape.source === 'path' && (this.tool === 'select' || this.tool === 'pen')) {
      const pathVal = evalProperty(project, comp, lyr, 'shape.path', t);
      this._drawEditablePathHandles(ctx, comp, lyr, worldM, pathVal, 'shape.path', '#f59e0b', '#f472b6', false);
    }

    if (isSingle && lyr.masks && lyr.masks.length > 0 && (this.tool === 'select' || this.tool === 'pen')) {
      const maskWorldM = this._getMaskWorldMatrix(project, comp, lyr, worldM);
      for (let mIdx = 0; mIdx < lyr.masks.length; mIdx++) {
        const mask = lyr.masks[mIdx];
        if (!mask.enabled) continue;
        const mPath = evalProperty(project, comp, lyr, `masks.${mIdx}.path`, t);
        const col = mask.mode === 'subtract' ? '#fb7185' : '#34d399';
        this._drawEditablePathHandles(ctx, comp, lyr, maskWorldM, mPath, `masks.${mIdx}.path`, col, '#a78bfa', true);
      }
    }

    // 5. 图钉（Puppet Pins）绘制与交互
    const pins = lyr.shape?.puppetPins || lyr.text?.puppetPins || [];
    for (let idx = 0; idx < pins.length; idx++) {
      const pin = pins[idx];
      const propPath = lyr.type === 'text' ? `text.puppetPins.${idx}.pos` : `shape.puppetPins.${idx}.pos`;
      const pPos = evalProperty(project, comp, lyr, propPath, t);
      const wp = mat4TransformPoint(worldM, [pPos[0], pPos[1], 0]);
      const sp = this.aePointToStage(wp, comp);
      if (this.tool === 'pin' || this._drag?.handle?.kind === 'puppetPin') {
        const edgeSP = this.aePointToStage(mat4TransformPoint(worldM, [pPos[0] + (pin.radius || 90), pPos[1], 0]), comp);
        const radPx = Math.max(10, Math.hypot(edgeSP.x - sp.x, edgeSP.y - sp.y));
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.36)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, radPx, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = '10px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(pin.name || `图钉${idx + 1}`, sp.x + 9, sp.y - 4);
      this._interactiveHandles.push({
        kind: 'puppetPin',
        layerId: lyr.id,
        pinIdx: idx,
        propPath,
        x: sp.x,
        y: sp.y,
        worldAnchor: wp,
      });
    }

    ctx.restore();
  }

  _drawEditablePathHandles(ctx, comp, lyr, matW, pathVal, propPath, nodeColor, tangColor, drawOutline) {
    if (!pathVal || !Array.isArray(pathVal.contours)) return;
    if (drawOutline) {
      ctx.save();
      ctx.strokeStyle = nodeColor;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 3]);
      for (const cont of pathVal.contours) {
        const pts = flattenContour(cont, 10);
        if (pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const sp = this.aePointToStage(mat4TransformPoint(matW, [pts[i][0], pts[i][1], 0]), comp);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        if (cont.closed) ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let cIdx = 0; cIdx < pathVal.contours.length; cIdx++) {
      const cont = pathVal.contours[cIdx];
      for (let pIdx = 0; pIdx < cont.points.length; pIdx++) {
        const pt = cont.points[pIdx];
        const wp = mat4TransformPoint(matW, [pt.x, pt.y, 0]);
        const sp = this.aePointToStage(wp, comp);

        const drawBezHandle = (hx, hy, kind) => {
          if (Math.hypot(hx, hy) < 0.5 && this.tool !== 'pen') return;
          const hwp = mat4TransformPoint(matW, [pt.x + hx, pt.y + hy, 0]);
          const hsp = this.aePointToStage(hwp, comp);
          ctx.strokeStyle = tangColor;
          ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(hsp.x, hsp.y); ctx.stroke();
          ctx.fillStyle = tangColor;
          ctx.beginPath(); ctx.arc(hsp.x, hsp.y, 3.8, 0, Math.PI * 2); ctx.fill();
          this._interactiveHandles.push({
            kind: 'pathTangent',
            layerId: lyr.id,
            propPath,
            isMask: drawOutline,
            cIdx,
            pIdx,
            tKind: kind,
            x: hsp.x,
            y: hsp.y,
            worldAnchor: hwp,
          });
        };
        drawBezHandle(pt.inX || 0, pt.inY || 0, 'in');
        drawBezHandle(pt.outX || 0, pt.outY || 0, 'out');

        ctx.fillStyle = '#fff';
        ctx.strokeStyle = nodeColor;
        ctx.lineWidth = 1.5;
        ctx.fillRect(sp.x - 4, sp.y - 4, 8, 8);
        ctx.strokeRect(sp.x - 4, sp.y - 4, 8, 8);
        this._interactiveHandles.push({
          kind: 'pathNode',
          layerId: lyr.id,
          propPath,
          isMask: drawOutline,
          cIdx,
          pIdx,
          x: sp.x,
          y: sp.y,
          worldAnchor: wp,
        });
      }
    }
  }

  _toggleSpatialKfSmoothness(prop, kfIdx) {
    const kfs = prop?.keyframes;
    if (!kfs || !kfs[kfIdx]) return;
    const kf = kfs[kfIdx];
    const hasTang = Math.hypot(kf.inTangent?.[0] || 0, kf.inTangent?.[1] || 0, kf.inTangent?.[2] || 0) > 1
      || Math.hypot(kf.outTangent?.[0] || 0, kf.outTangent?.[1] || 0, kf.outTangent?.[2] || 0) > 1;
    if (hasTang) {
      kf.inTangent = [0, 0, 0];
      kf.outTangent = [0, 0, 0];
      kf.tangentBroken = false;
    } else {
      const prev = kfs[Math.max(0, kfIdx - 1)].value;
      const next = kfs[Math.min(kfs.length - 1, kfIdx + 1)].value;
      const vx = ((next[0] || 0) - (prev[0] || 0)) * 0.22;
      const vy = ((next[1] || 0) - (prev[1] || 0)) * 0.22;
      const vz = ((next[2] || 0) - (prev[2] || 0)) * 0.22;
      kf.inTangent = kfIdx === 0 ? [0, 0, 0] : [-vx, -vy, -vz];
      kf.outTangent = kfIdx === kfs.length - 1 ? [0, 0, 0] : [vx, vy, vz];
      kf.tangentBroken = false;
    }
    invalidateSpatialCache(prop);
  }

  _togglePathNodeSmoothness(cont, pIdx) {
    const pts = cont?.points;
    if (!pts || !pts[pIdx]) return;
    const pt = pts[pIdx];
    const hasTang = Math.hypot(pt.inX || 0, pt.inY || 0) > 1 || Math.hypot(pt.outX || 0, pt.outY || 0) > 1;
    if (hasTang) {
      pt.inX = 0; pt.inY = 0; pt.outX = 0; pt.outY = 0; pt._broken = false;
    } else {
      const prev = pts[(pIdx - 1 + pts.length) % pts.length];
      const next = pts[(pIdx + 1) % pts.length];
      const vx = (next.x - prev.x) * 0.22;
      const vy = (next.y - prev.y) * 0.22;
      pt.inX = -vx; pt.inY = -vy;
      pt.outX = vx; pt.outY = vy;
      pt._broken = false;
    }
  }

  _bindEvents() {
    this.stageEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.viewFit = false;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.viewZoom = clamp(this.viewZoom * factor, 0.2, 6.0);
      this.drawOverlays();
    }, { passive: false });

    this.stageEl.addEventListener('pointerdown', (e) => {
      this.app.audio.unlock();
      const project = this.app.project;
      const comp = this.app.getActiveComp();
      if (!comp || this.app.isExportMode) return;

      const [sx, sy] = this.clientToStage(e.clientX, e.clientY);
      const [nx, ny] = this.stageToNormalized(sx, sy);
      const compX = nx * comp.width;
      const compY = ny * comp.height;
      const t = comp.currentTime;

      // 中键或抓手工具：平移画布
      if (e.button === 1 || this.tool === 'hand') {
        this._drag = { mode: 'pan', lastX: sx, lastY: sy };
        this.stageEl.setPointerCapture(e.pointerId);
        return;
      }

      // 相机环绕工具
      if (this.tool === 'orbit') {
        const camLyr = comp.layers.find((l) => l.type === 'camera' && isLayerActiveAtTime(l, t));
        if (camLyr) {
          this.app.history.beginTransaction(project, '调整摄像机视角');
          this._drag = {
            mode: 'orbitCam',
            layerId: camLyr.id,
            lastX: sx,
            lastY: sy,
            initPos: [...evalProperty(project, comp, camLyr, 'transform.position', t)],
            initTgt: [...evalProperty(project, comp, camLyr, 'camera.target', t)],
          };
          this.stageEl.setPointerCapture(e.pointerId);
        }
        return;
      }

      // 创建矩形/椭圆工具
      if (this.tool === 'rect' || this.tool === 'ellipse') {
        this.app.history.recordAction(project, this.tool === 'rect' ? '绘制矩形' : '绘制椭圆', () => {
          const lyr = createLayer('shape', comp, {
            name: this.tool === 'rect' ? '新建矩形' : '新建椭圆',
            shapeSource: this.tool,
            position: [compX, compY, 0],
            rectSize: [240, 180],
            ellipseSize: [220, 220],
            fillColor: [0.95, 0.56, 0.2, 1],
            strokeColor: [1, 0.9, 0.72, 1],
          });
          comp.layers.unshift(lyr);
          project.selectedLayerIds = [lyr.id];
        });
        this.app.refreshAll();
        return;
      }

      // 创建文字工具
      if (this.tool === 'text') {
        this.app.history.recordAction(project, '新建文字图层', () => {
          const lyr = createLayer('text', comp, {
            name: '新建文字',
            text: '锻字新篇',
            fontSize: 110,
            position: [compX, compY, 0],
          });
          comp.layers.unshift(lyr);
          project.selectedLayerIds = [lyr.id];
        });
        this.tool = 'select';
        this.app.refreshAll();
        return;
      }

      // 图钉工具：若点到已有图钉则直接拖拽，否则在选中形状或文字图层表面放置图钉
      if (this.tool === 'pin') {
        const hitPin = (this._interactiveHandles || []).find((h) => h.kind === 'puppetPin' && Math.hypot(sx - h.x, sy - h.y) < 12);
        if (hitPin) {
          const lyr = getLayerById(comp, hitPin.layerId);
          if (lyr && !lyr.locked) {
            this.app.history.beginTransaction(project, '移动图钉');
            this._drag = { mode: 'handle', handle: hitPin, lastX: sx, lastY: sy, startX: sx, startY: sy };
            this.stageEl.setPointerCapture(e.pointerId);
            return;
          }
        }
        const lid = project.selectedLayerIds[0];
        const lyr = getLayerById(comp, lid);
        if (lyr && (lyr.type === 'shape' || lyr.type === 'text')) {
          const wm = getLayerWorldMatrix(project, comp, lyr, t);
          const localPt = mat4TransformPoint(mat4Invert(wm), [compX, compY, 0]);
          const pins = lyr.type === 'text' ? lyr.text.puppetPins : lyr.shape.puppetPins;
          this.app.history.recordAction(project, '添加图钉', () => {
            pins.push(createPuppetPin(localPt[0], localPt[1], `图钉 ${pins.length + 1}`));
          });
          this.app.refreshAll();
        }
        return;
      }

      // 钢笔工具：添加贝塞尔路径节点（双击或点起点闭合）
      if (this.tool === 'pen') {
        if (!this._penDraft) {
          this._penDraft = { points: [{ x: compX, y: compY, inX: 0, inY: 0, outX: 0, outY: 0 }] };
        } else {
          const first = this._penDraft.points[0];
          const firstSP = this.compToStage(first.x, first.y, comp);
          if (this._penDraft.points.length >= 3 && Math.hypot(sx - firstSP[0], sy - firstSP[1]) < 12) {
            this._commitPenDraft(true);
            return;
          }
          this._penDraft.points.push({ x: compX, y: compY, inX: 0, inY: 0, outX: 0, outY: 0 });
        }
        this._drag = { mode: 'penHandle', lastX: sx, lastY: sy };
        this.stageEl.setPointerCapture(e.pointerId);
        this.drawOverlays();
        return;
      }

      // 1. 先检查控件手柄命中
      let hitHandle = null;
      let minD = 12;
      for (const h of this._interactiveHandles || []) {
        const d = Math.hypot(sx - h.x, sy - h.y);
        if (d < minD) {
          minD = d;
          hitHandle = h;
        }
      }

      if (hitHandle) {
        const lyr = getLayerById(comp, hitHandle.layerId);
        if (!lyr || lyr.locked) return;
        let activeHandle = hitHandle;
        this.app.history.beginTransaction(project, '画布直接编辑');
        if (e.altKey && hitHandle.kind === 'spatialKf') {
          const kf = lyr.transform.position.keyframes[hitHandle.kfIndex];
          if (kf) {
            kf.inTangent = kf.inTangent || [0, 0, 0];
            kf.outTangent = kf.outTangent || [0, 0, 0];
            kf.tangentBroken = false;
            activeHandle = {
              kind: 'spatialTangent',
              layerId: lyr.id,
              kfIndex: hitHandle.kfIndex,
              tangentKind: 'out',
              x: hitHandle.x,
              y: hitHandle.y,
              worldAnchor: hitHandle.worldAnchor,
              pulledFromKf: true,
            };
          }
        } else if (e.altKey && hitHandle.kind === 'pathNode') {
          const propPath = hitHandle.propPath || 'shape.path';
          const pathVal = cloneVal(evalProperty(project, comp, lyr, propPath, t));
          const pt = pathVal.contours?.[hitHandle.cIdx]?.points?.[hitHandle.pIdx];
          if (pt) {
            pt._broken = false;
            this.app.setPropertyValue(lyr, propPath, pathVal, t);
            activeHandle = {
              kind: 'pathTangent',
              layerId: lyr.id,
              propPath,
              isMask: hitHandle.isMask,
              cIdx: hitHandle.cIdx,
              pIdx: hitHandle.pIdx,
              tKind: 'out',
              x: hitHandle.x,
              y: hitHandle.y,
              worldAnchor: hitHandle.worldAnchor,
              pulledFromNode: true,
            };
          }
        }
        this._drag = {
          mode: 'handle',
          handle: activeHandle,
          lastX: sx,
          lastY: sy,
          startX: sx,
          startY: sy,
          altKey: !!e.altKey,
          initRot: evalProperty(project, comp, lyr, lyr.is3D ? 'transform.rotationZ' : 'transform.rotation', t),
          initScale: [...evalProperty(project, comp, lyr, 'transform.scale', t)],
        };
        this.stageEl.setPointerCapture(e.pointerId);
        return;
      }

      // 2. 先检查灯光/摄像机/空间场/空物体辅助图标点击，再检测图层几何表面
      let hitGizmo = null;
      let minGD = 14;
      for (const g of this._pickGizmoTargets || []) {
        const d = Math.hypot(sx - g.x, sy - g.y);
        if (d <= (g.r || minGD) && d < minGD) {
          minGD = d;
          hitGizmo = g;
        }
      }
      const hitLayerId = hitGizmo ? hitGizmo.layerId : this.app.compositor.pickLayerAtNormalized(nx, ny, project, comp, t);
      if (hitLayerId) {
        if (e.shiftKey) {
          const set = new Set(project.selectedLayerIds);
          if (set.has(hitLayerId)) set.delete(hitLayerId);
          else set.add(hitLayerId);
          project.selectedLayerIds = Array.from(set);
        } else if (!project.selectedLayerIds.includes(hitLayerId)) {
          project.selectedLayerIds = [hitLayerId];
        }
        const lyr = getLayerById(comp, hitLayerId);
        this.app.refreshPanelsOnly();
        if (lyr && !lyr.locked) {
          const wm = getLayerWorldMatrix(project, comp, lyr, t);
          const anchor = evalProperty(project, comp, lyr, 'transform.anchorPoint', t);
          const worldAnchor = mat4TransformPoint(wm, anchor);
          this.app.history.beginTransaction(project, this.tool === 'anchor' ? '调整锚点' : '移动图层');
          this._drag = {
            mode: this.tool === 'anchor' ? 'anchorDrag' : 'moveLayer',
            layerIds: [...project.selectedLayerIds],
            primaryId: hitLayerId,
            lastX: sx,
            lastY: sy,
            worldAnchor,
          };
          this.stageEl.setPointerCapture(e.pointerId);
        }
      } else if (!e.shiftKey) {
        project.selectedLayerIds = [];
        this.app.refreshAll();
      }
    });

    this.stageEl.addEventListener('dblclick', (e) => {
      const project = this.app.project;
      const comp = this.app.getActiveComp();
      if (!comp) return;
      if (this.tool === 'pen' && this._penDraft && this._penDraft.points.length >= 2) {
        this._commitPenDraft(false);
        return;
      }
      const [sx, sy] = this.clientToStage(e.clientX, e.clientY);
      const hitHandle = (this._interactiveHandles || []).find((h) => Math.hypot(sx - h.x, sy - h.y) < 12);
      if (!hitHandle) return;
      const lyr = getLayerById(comp, hitHandle.layerId);
      if (!lyr || lyr.locked) return;
      const t = comp.currentTime;
      if (hitHandle.kind === 'spatialKf') {
        this.app.history.recordAction(project, '切换空间关键帧切线', () => {
          this._toggleSpatialKfSmoothness(lyr.transform.position, hitHandle.kfIndex);
        });
        this.app.invalidateCaches?.();
        this.app.renderCurrentFrame();
        this.app.refreshAll();
      } else if (hitHandle.kind === 'pathNode') {
        const propPath = hitHandle.propPath || 'shape.path';
        this.app.history.recordAction(project, '切换路径点平滑/角点', () => {
          const pathVal = cloneVal(evalProperty(project, comp, lyr, propPath, t));
          const cont = pathVal.contours?.[hitHandle.cIdx];
          this._togglePathNodeSmoothness(cont, hitHandle.pIdx);
          this.app.setPropertyValue(lyr, propPath, pathVal, t);
        });
        this.app.renderCurrentFrame();
        this.app.refreshAll();
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this._drag) return;
      const project = this.app.project;
      const comp = this.app.getActiveComp();
      if (!comp) return;
      const [sx, sy] = this.clientToStage(e.clientX, e.clientY);
      const dx = sx - this._drag.lastX;
      const dy = sy - this._drag.lastY;
      this._drag.lastX = sx;
      this._drag.lastY = sy;
      const t = comp.currentTime;

      if (this._drag.mode === 'pan') {
        this.viewPan[0] += dx;
        this.viewPan[1] += dy;
        this.drawOverlays();
        return;
      }

      if (this._drag.mode === 'penHandle' && this._penDraft) {
        const lastPt = this._penDraft.points[this._penDraft.points.length - 1];
        const scale = this._layoutMetrics.scale || 1;
        lastPt.outX += dx / scale;
        lastPt.outY += dy / scale;
        lastPt.inX = -lastPt.outX;
        lastPt.inY = -lastPt.outY;
        this.drawOverlays();
        return;
      }

      if (this._drag.mode === 'orbitCam') {
        const camLyr = getLayerById(comp, this._drag.layerId);
        if (!camLyr) return;
        const pos = evalProperty(project, comp, camLyr, 'transform.position', t);
        const tgt = evalProperty(project, comp, camLyr, 'camera.target', t);
        const vx = pos[0] - tgt[0], vy = pos[1] - tgt[1], vz = (pos[2] || 0) - (tgt[2] || 0);
        const yaw = -dx * 0.006;
        const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
        const nx = vx * cosY - vz * sinY;
        const nz = vx * sinY + vz * cosY;
        const ny = vy - dy * 1.4;
        this.app.setPropertyValue(camLyr, 'transform.position', [tgt[0] + nx, tgt[1] + ny, tgt[2] + nz], t);
        this.app.renderCurrentFrame();
        return;
      }

      if (this._drag.mode === 'moveLayer') {
        const wd = this.screenDeltaToWorldDelta(dx, dy, this._drag.worldAnchor, comp);
        for (const lid of this._drag.layerIds) {
          const lyr = getLayerById(comp, lid);
          if (!lyr || lyr.locked) continue;
          this.applyWorldDeltaToLayerPosition(project, comp, lyr, wd, t);
        }
        this.app.renderCurrentFrame();
        this.app.refreshPropertiesValuesOnly();
        return;
      }

      if (this._drag.mode === 'anchorDrag') {
        const lyr = getLayerById(comp, this._drag.primaryId);
        if (!lyr) return;
        const wd = this.screenDeltaToWorldDelta(dx, dy, this._drag.worldAnchor, comp);
        const wm = getLayerWorldMatrix(project, comp, lyr, t);
        const localDa = mat4TransformVector(mat4Invert(wm), wd);
        const curA = evalProperty(project, comp, lyr, 'transform.anchorPoint', t);
        const newA = [curA[0] + localDa[0], curA[1] + localDa[1], (curA[2] || 0) + localDa[2]];
        const compRes = moveAnchorPreserveVisual(project, comp, lyr, newA, t);
        this.app.setPropertyValue(lyr, 'transform.anchorPoint', compRes.anchorPoint, t);
        this.app.setPropertyValue(lyr, 'transform.position', compRes.position, t);
        this.app.renderCurrentFrame();
        this.app.refreshPropertiesValuesOnly();
        return;
      }

      if (this._drag.mode === 'handle') {
        const h = this._drag.handle;
        const lyr = getLayerById(comp, h.layerId);
        if (!lyr) return;

        if (h.kind === 'anchor') {
          const wd = this.screenDeltaToWorldDelta(dx, dy, h.worldAnchor, comp);
          const wm = getLayerWorldMatrix(project, comp, lyr, t);
          const localDa = mat4TransformVector(mat4Invert(wm), wd);
          const curA = evalProperty(project, comp, lyr, 'transform.anchorPoint', t);
          const newA = [curA[0] + localDa[0], curA[1] + localDa[1], (curA[2] || 0) + localDa[2]];
          const compRes = moveAnchorPreserveVisual(project, comp, lyr, newA, t);
          this.app.setPropertyValue(lyr, 'transform.anchorPoint', compRes.anchorPoint, t);
          this.app.setPropertyValue(lyr, 'transform.position', compRes.position, t);
        } else if (h.kind === 'axisX' || h.kind === 'axisY' || h.kind === 'axisZ') {
          const parentM = getParentWorldMatrix(project, comp, lyr, t);
          const curPos = evalProperty(project, comp, lyr, 'transform.position', t);
          const axisDir = h.parentAxisDir || (h.kind === 'axisX' ? [1, 0, 0] : h.kind === 'axisY' ? [0, 1, 0] : [0, 0, -1]);
          const p0 = this.aePointToStage(mat4TransformPoint(parentM, [curPos[0], curPos[1], curPos[2] || 0]), comp);
          const p100 = this.aePointToStage(
            mat4TransformPoint(parentM, [
              curPos[0] + axisDir[0] * 100,
              curPos[1] + axisDir[1] * 100,
              (curPos[2] || 0) + axisDir[2] * 100,
            ]),
            comp
          );
          const vx = p100.x - p0.x;
          const vy = p100.y - p0.y;
          const lenSq = vx * vx + vy * vy;
          const stepUnits = lenSq > 4 ? (100 * (dx * vx + dy * vy)) / lenSq : (h.kind === 'axisZ' ? -dy * 1.5 : (dx + dy) * 0.8);
          const next = [
            curPos[0] + axisDir[0] * stepUnits,
            curPos[1] + axisDir[1] * stepUnits,
            (curPos[2] || 0) + axisDir[2] * stepUnits,
          ];
          this.app.setPropertyValue(lyr, 'transform.position', next, t);
        } else if (h.kind === 'lightTarget' || h.kind === 'cameraTarget') {
          const propPath = h.kind === 'lightTarget' ? 'light.target' : 'camera.target';
          const cur = evalProperty(project, comp, lyr, propPath, t);
          const wd = this.screenDeltaToWorldDelta(dx, dy, cur, comp);
          this.app.setPropertyValue(lyr, propPath, [cur[0] + wd[0], cur[1] + wd[1], (cur[2] || 0) + wd[2]], t);
          h.worldAnchor = [cur[0] + wd[0], cur[1] + wd[1], (cur[2] || 0) + wd[2]];
        } else if (h.kind === 'rotate') {
          const a0 = Math.atan2(this._drag.startY - h.centerY, this._drag.startX - h.centerX);
          const a1 = Math.atan2(sy - h.centerY, sx - h.centerX);
          const degDelta = ((a1 - a0) * 180) / Math.PI;
          const propPath = lyr.is3D ? 'transform.rotationZ' : 'transform.rotation';
          this.app.setPropertyValue(lyr, propPath, this._drag.initRot + degDelta, t);
        } else if (h.kind === 'scale') {
          const d0 = Math.max(10, Math.hypot(this._drag.startX - h.centerX, this._drag.startY - h.centerY));
          const d1 = Math.max(4, Math.hypot(sx - h.centerX, sy - h.centerY));
          const ratio = d1 / d0;
          const nextS = [this._drag.initScale[0] * ratio, this._drag.initScale[1] * ratio, this._drag.initScale[2] * (lyr.is3D ? ratio : 1)];
          this.app.setPropertyValue(lyr, 'transform.scale', nextS, t);
        } else if (h.kind === 'spatialKf') {
          const wd = this.screenDeltaToWorldDelta(dx, dy, h.worldAnchor, comp);
          const parentM = getParentWorldMatrix(project, comp, lyr, t);
          const localD = mat4TransformVector(mat4Invert(parentM), wd);
          const kf = lyr.transform.position.keyframes[h.kfIndex];
          if (kf) {
            kf.value[0] += localD[0];
            kf.value[1] += localD[1];
            kf.value[2] = (kf.value[2] || 0) + localD[2];
            invalidateSpatialCache(lyr.transform.position);
            this.app.invalidateCaches?.();
          }
        } else if (h.kind === 'spatialTangent') {
          const wd = this.screenDeltaToWorldDelta(dx, dy, h.worldAnchor, comp);
          const parentM = getParentWorldMatrix(project, comp, lyr, t);
          const localD = mat4TransformVector(mat4Invert(parentM), wd);
          const kf = lyr.transform.position.keyframes[h.kfIndex];
          if (kf) {
            const isIn = h.tangentKind === 'in';
            const tang = isIn ? (kf.inTangent = kf.inTangent || [0, 0, 0]) : (kf.outTangent = kf.outTangent || [0, 0, 0]);
            const opp = isIn ? (kf.outTangent = kf.outTangent || [0, 0, 0]) : (kf.inTangent = kf.inTangent || [0, 0, 0]);
            tang[0] += localD[0]; tang[1] += localD[1]; tang[2] = (tang[2] || 0) + localD[2];
            if (e.altKey && !h.pulledFromKf) {
              kf.tangentBroken = true;
            } else if (!kf.tangentBroken) {
              opp[0] = -tang[0]; opp[1] = -tang[1]; opp[2] = -tang[2];
            }
            invalidateSpatialCache(lyr.transform.position);
            this.app.invalidateCaches?.();
          }
        } else if (h.kind === 'pathNode' || h.kind === 'pathTangent') {
          const wd = this.screenDeltaToWorldDelta(dx, dy, h.worldAnchor, comp);
          const wm = h.isMask ? this._getMaskWorldMatrix(project, comp, lyr, getLayerWorldMatrix(project, comp, lyr, t)) : getLayerWorldMatrix(project, comp, lyr, t);
          const localD = mat4TransformVector(mat4Invert(wm), wd);
          const propPath = h.propPath || 'shape.path';
          const pathVal = cloneVal(evalProperty(project, comp, lyr, propPath, t));
          const pt = pathVal.contours[h.cIdx]?.points[h.pIdx];
          if (pt) {
            if (h.kind === 'pathNode') {
              pt.x += localD[0]; pt.y += localD[1];
            } else if (h.tKind === 'in') {
              pt.inX += localD[0]; pt.inY += localD[1];
              if (e.altKey && !h.pulledFromNode) pt._broken = true;
              else if (!pt._broken) { pt.outX = -pt.inX; pt.outY = -pt.inY; }
            } else {
              pt.outX += localD[0]; pt.outY += localD[1];
              if (e.altKey && !h.pulledFromNode) pt._broken = true;
              else if (!pt._broken) { pt.inX = -pt.outX; pt.inY = -pt.outY; }
            }
            this.app.setPropertyValue(lyr, propPath, pathVal, t);
          }
        } else if (h.kind === 'puppetPin') {
          const wd = this.screenDeltaToWorldDelta(dx, dy, h.worldAnchor, comp);
          const wm = getLayerWorldMatrix(project, comp, lyr, t);
          const localD = mat4TransformVector(mat4Invert(wm), wd);
          const cur = evalProperty(project, comp, lyr, h.propPath, t);
          this.app.setPropertyValue(lyr, h.propPath, [cur[0] + localD[0], cur[1] + localD[1]], t);
        }

        this.app.renderCurrentFrame();
        this.app.refreshPropertiesValuesOnly();
      }
    });

    window.addEventListener('pointerup', () => {
      if (!this._drag) return;
      const mode = this._drag.mode;
      this._drag = null;
      if (mode !== 'pan' && mode !== 'penHandle') {
        this.app.history.commitTransaction(this.app.project);
        this.app.refreshAll();
      }
    });
  }

  _commitPenDraft(closed) {
    const project = this.app.project;
    const comp = this.app.getActiveComp();
    if (!comp || !this._penDraft) return;
    const pts = this._penDraft.points;
    this._penDraft = null;
    if (pts.length < 2) {
      this._penTargetLayerId = null;
      this._penAsHole = false;
      return;
    }

    // 若从属性面板发起了为现有形状追加轮廓/孔洞的绘制模式，则写入该图层
    if (this._penTargetLayerId) {
      const targetLyr = getLayerById(comp, this._penTargetLayerId);
      const asHole = this._penAsHole;
      this._penTargetLayerId = null;
      this._penAsHole = false;
      if (targetLyr && targetLyr.type === 'shape' && targetLyr.shape.source === 'path') {
        const t = comp.currentTime;
        const invW = mat4Invert(getLayerWorldMatrix(project, comp, targetLyr, t));
        let localPts = pts.map((p) => {
          const lp = mat4TransformPoint(invW, [p.x, p.y, 0]);
          const li = mat4TransformVector(invW, [p.inX || 0, p.inY || 0, 0]);
          const lo = mat4TransformVector(invW, [p.outX || 0, p.outY || 0, 0]);
          return { x: lp[0], y: lp[1], inX: li[0], inY: li[1], outX: lo[0], outY: lo[1] };
        });
        const nextPath = cloneVal(evalProperty(project, comp, targetLyr, 'shape.path', t));
        nextPath.contours = nextPath.contours || [];
        if (asHole && nextPath.contours.length > 0) {
          const baseArea = contourSignedAreaPts(flattenContour(nextPath.contours[0], 6));
          const newArea = contourSignedAreaPts(flattenContour({ closed: true, points: localPts }, 6));
          if ((baseArea >= 0 && newArea >= 0) || (baseArea < 0 && newArea < 0)) {
            localPts = localPts.slice().reverse().map((p) => ({ x: p.x, y: p.y, inX: p.outX, inY: p.outY, outX: p.inX, outY: p.inY }));
          }
        }
        this.app.history.recordAction(project, asHole ? '画布添加孔洞轮廓' : '画布追加子路径轮廓', () => {
          nextPath.contours.push({ closed: asHole ? true : closed, points: localPts });
          this.app.setPropertyValue(targetLyr, 'shape.path', nextPath, t);
        });
        this.tool = 'select';
        this.app.refreshAll();
        return;
      }
    }

    // 以包围盒中心为图层位置与锚点，方便后续居中旋转与缩放
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const localPts = pts.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy }));

    this.app.history.recordAction(project, '创建贝塞尔路径图层', () => {
      const lyr = createLayer('shape', comp, {
        name: '自绘贝塞尔路径',
        shapeSource: 'path',
        position: [cx, cy, 0],
        path: { fillRule: 'nonzero', contours: [{ closed, points: localPts }] },
        fillEnabled: closed,
        fillColor: [0.95, 0.56, 0.2, 1],
        strokeEnabled: true,
        strokeColor: [1, 0.9, 0.72, 1],
        strokeWidth: 6,
      });
      comp.layers.unshift(lyr);
      project.selectedLayerIds = [lyr.id];
    });
    this.tool = 'select';
    this.app.refreshAll();
  }
}
