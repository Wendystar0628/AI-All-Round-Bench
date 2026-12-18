// Interactive Composition Viewport + SVG Gizmo/Motion-Path/Anchor/Pin/Field/Camera/Light Overlay
// Uses the exact same camera projection matrix as the WebGL2 compositor so picking, axes, pins,
// and motion paths match the rendered image pixel-for-pixel even under animated parent chains!

import { m4, v3, cubicBezierPoint, rayPlane } from '../core/math.js';
import {
  evalProp,
  evalLayerTransform,
  getLayerWorldMatrix,
  getLayerParentWorldMatrix,
  getActiveCameraState,
  isLayerActiveAtTime,
  moveAnchorPreserveVisual,
} from '../anim/eval.js';
import { getSpatialArcTable, setPropValueAtTime } from '../anim/keyframes.js';
import { pickLayerAtScreenPoint, getLayerScreenBounds } from '../render/picking.js';
import { invalidateParticleCache } from '../sim/particles.js';
import { createId } from '../core/id.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export class ViewportController {
  constructor(app) {
    this.app = app;
    this.stage = document.getElementById('viewport-stage');
    this.frame = document.getElementById('canvas-frame');
    this.canvas = document.getElementById('gl-canvas');
    this.overlay = document.getElementById('overlay-svg');
    this.emptyHint = document.getElementById('viewport-empty-hint');
    this.zoomMode = 'fit';
    this.showGizmos = true;
    this.showGrid = false;
    this.showChecker = false;
    this.dragState = null;

    this._bindEvents();
  }

  resizeCanvasToFit() {
    const comp = this.app.getActiveComp();
    if (!comp) return { displayW: 640, displayH: 360, renderW: 640, renderH: 360 };
    const rect = this.stage.getBoundingClientRect();
    const availW = Math.max(200, rect.width - 16);
    const availH = Math.max(120, rect.height - 16);
    const aspect = comp.width / Math.max(1, comp.height);

    let dw, dh;
    if (this.zoomMode === 'fit') {
      if (availW / availH > aspect) {
        dh = availH;
        dw = dh * aspect;
      } else {
        dw = availW;
        dh = dw / aspect;
      }
    } else {
      const scale = parseFloat(this.zoomMode) || 0.5;
      dw = comp.width * scale;
      dh = comp.height * scale;
      if (dw > availW * 1.6) {
        const k = (availW * 1.6) / dw;
        dw *= k; dh *= k;
      }
    }
    dw = Math.max(120, Math.round(dw));
    dh = Math.max(68, Math.round(dh));
    this.frame.style.width = `${dw}px`;
    this.frame.style.height = `${dh}px`;
    this.frame.classList.toggle('checker', this.showChecker);
    this.overlay.setAttribute('viewBox', `0 0 ${dw} ${dh}`);

    // Internal WebGL resolution scales cleanly with DPR up to comp native resolution (sharp at 4K videoExport!)
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rw = Math.min(comp.width, Math.max(480, Math.round(dw * dpr)));
    const rh = Math.min(comp.height, Math.max(270, Math.round(dh * dpr)));
    return { displayW: dw, displayH: dh, renderW: rw, renderH: rh };
  }

  renderOverlay() {
    const comp = this.app.getActiveComp();
    const svg = this.overlay;
    svg.innerHTML = '';
    if (!comp) return;

    const hasVisible = comp.layers.some((l) => l.enabled);
    this.emptyHint.hidden = comp.layers.length > 0;
    if (!hasVisible && comp.layers.length === 0) return;

    const w = this.frame.clientWidth || 640;
    const h = this.frame.clientHeight || 360;
    const time = this.app.currentTime;
    const scene = this.app.compositor.getLastSceneData();
    const cam = scene?.cam || getActiveCameraState(comp, time);

    // Optional reference grid
    if (this.showGrid) {
      const g = svgEl('g', { stroke: 'rgba(148,163,184,0.16)', 'stroke-width': 1 });
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const x = (w * i) / steps;
        g.appendChild(svgEl('line', { x1: x, y1: 0, x2: x, y2: h }));
      }
      const rSteps = 8;
      for (let i = 1; i < rSteps; i++) {
        const y = (h * i) / rSteps;
        g.appendChild(svgEl('line', { x1: 0, y1: y, x2: w, y2: y }));
      }
      g.appendChild(svgEl('line', { x1: w * 0.5, y1: 0, x2: w * 0.5, y2: h, stroke: 'rgba(56,189,248,0.28)', 'stroke-dasharray': '4 4' }));
      g.appendChild(svgEl('line', { x1: 0, y1: h * 0.5, x2: w, y2: h * 0.5, stroke: 'rgba(56,189,248,0.28)', 'stroke-dasharray': '4 4' }));
      svg.appendChild(g);
    }

    if (!this.showGizmos) return;

    const selSet = this.app.selectedLayerIds;
    const activeTool = this.app.activeTool;

    // Draw auxiliary spatial helpers (fields, lights, camera target)
    for (const layer of comp.layers) {
      if (!isLayerActiveAtTime(layer, time)) continue;
      const isSel = selSet.has(layer.id);
      const wm = getLayerWorldMatrix(comp, layer, time);
      const wp = m4.transformPoint(wm, [0, 0, 0]);
      const sp = m4.project(cam.vp, wp, w, h);
      if (!sp) continue;

      if (layer.type === 'field' && (layer.fieldData?.showGizmo || isSel)) {
        const rad = evalProp(comp, layer, 'fieldData.radius', layer.fieldData.radius, time);
        const edgeP = m4.project(cam.vp, [wp[0] + rad, wp[1], wp[2]], w, h);
        const screenR = edgeP ? Math.max(12, Math.abs(edgeP.x - sp.x)) : 40;
        svg.appendChild(svgEl('circle', {
          cx: sp.x, cy: sp.y, r: screenR,
          fill: isSel ? 'rgba(52,211,153,0.06)' : 'none',
          stroke: isSel ? '#34d399' : 'rgba(52,211,153,0.34)',
          'stroke-width': isSel ? 1.5 : 1,
          'stroke-dasharray': layer.fieldData.fieldType === 'vortex' ? '5 4' : layer.fieldData.fieldType === 'noise' ? '2 3' : 'none',
          'pointer-events': 'none',
        }));
        svg.appendChild(svgEl('circle', {
          cx: sp.x, cy: sp.y, r: 5, fill: '#34d399', stroke: '#0c0e12', 'stroke-width': 1.5,
          style: 'cursor:pointer', 'data-layer-id': layer.id,
        }));
      } else if (layer.type === 'light' && isSel) {
        const tp = layer.lightData?.target ? evalProp(comp, layer, 'lightData.target', layer.lightData.target, time) : [0, 0, 0];
        const sTarget = m4.project(cam.vp, tp, w, h);
        if (sTarget && layer.lightData.lightType === 'directional') {
          svg.appendChild(svgEl('line', {
            x1: sp.x, y1: sp.y, x2: sTarget.x, y2: sTarget.y,
            stroke: 'rgba(253,224,71,0.55)', 'stroke-dasharray': '4 3', 'pointer-events': 'none',
          }));
        }
        svg.appendChild(svgEl('circle', {
          cx: sp.x, cy: sp.y, r: 7, fill: '#fde047', stroke: '#0c0e12', 'stroke-width': 1.5,
          style: 'cursor:pointer', 'data-layer-id': layer.id,
        }));
      } else if (layer.type === 'camera' && isSel) {
        const tp = evalProp(comp, layer, 'cameraData.target', layer.cameraData.target, time);
        const sT = m4.project(cam.vp, tp, w, h);
        if (sT) {
          svg.appendChild(svgEl('circle', {
            cx: sT.x, cy: sT.y, r: 5, fill: 'none', stroke: '#fb7185', 'stroke-width': 1.5, 'pointer-events': 'none',
          }));
        }
      }
    }

    // Selected layer bounds, anchor, motion path, 3D axes, pins!
    const selected = comp.layers.filter((l) => selSet.has(l.id) && isLayerActiveAtTime(l, time));
    if (selected.length === 0) return;

    // Multi-select union bounding box
    if (selected.length > 1) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const l of selected) {
        const b = getLayerScreenBounds(comp, l, time, w, h, scene);
        if (!b) continue;
        minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
      }
      if (Number.isFinite(minX)) {
        svg.appendChild(svgEl('rect', {
          x: minX, y: minY, width: maxX - minX, height: maxY - minY,
          fill: 'none', stroke: 'rgba(245,158,11,0.7)', 'stroke-dasharray': '5 3', 'pointer-events': 'none',
        }));
      }
    }

    for (const layer of selected) {
      const wm = getLayerWorldMatrix(comp, layer, time);
      const pWM = getLayerParentWorldMatrix(comp, layer, time);
      const tr = evalLayerTransform(comp, layer, time);

      // 1. Selection bounding box (skip camera/light/field/audio)
      if (layer.type === 'solid3d' || layer.type === 'shape' || layer.type === 'text' || layer.type === 'precomp') {
        const b = getLayerScreenBounds(comp, layer, time, w, h, scene);
        if (b && b.width > 4 && b.height > 4) {
          svg.appendChild(svgEl('rect', {
            x: b.minX, y: b.minY, width: b.width, height: b.height,
            fill: 'none', stroke: 'rgba(56,189,248,0.68)', 'stroke-width': 1.2, 'pointer-events': 'none',
          }));
          // Corner scale handles
          const corners = [
            [b.minX, b.minY], [b.maxX, b.minY],
            [b.maxX, b.maxY], [b.minX, b.maxY],
          ];
          for (const [cx, cy] of corners) {
            svg.appendChild(svgEl('rect', {
              x: cx - 3.5, y: cy - 3.5, width: 7, height: 7,
              fill: '#0c0e12', stroke: '#38bdf8', 'stroke-width': 1.3,
              style: 'cursor:nwse-resize',
              'data-handle': 'scale', 'data-layer-id': layer.id,
            }));
          }
          // Top rotation handle
          const rx = (b.minX + b.maxX) * 0.5;
          const ry = b.minY - 22;
          svg.appendChild(svgEl('line', { x1: rx, y1: b.minY, x2: rx, y2: ry, stroke: '#38bdf8', 'stroke-width': 1, 'pointer-events': 'none' }));
          svg.appendChild(svgEl('circle', {
            cx: rx, cy: ry, r: 4.5, fill: '#0c0e12', stroke: '#38bdf8', 'stroke-width': 1.5,
            style: 'cursor:grab', 'data-handle': 'rotate', 'data-layer-id': layer.id,
          }));
        }
      }

      // 2. Motion Path + Draggable Spatial Bezier Handles (transformed by parent world matrix!)
      const posProp = layer.transform?.position;
      if (posProp?.animated && posProp.keyframes?.length >= 2 && layer.type !== 'camera') {
        const kfs = posProp.keyframes.slice().sort((a, b) => a.time - b.time);
        const pathGroup = svgEl('g', { class: 'motion-path-group' });
        for (let i = 0; i < kfs.length - 1; i++) {
          const table = getSpatialArcTable(kfs[i], kfs[i + 1], 24);
          let d = '';
          for (let s = 0; s <= 24; s++) {
            const pt = cubicBezierPoint(table.p0, table.p1, table.p2, table.p3, s / 24);
            const wp = m4.transformPoint(pWM, pt);
            const sp = m4.project(cam.vp, wp, w, h);
            if (!sp) continue;
            d += `${d ? 'L' : 'M'}${sp.x.toFixed(1)},${sp.y.toFixed(1)} `;
          }
          if (d) {
            pathGroup.appendChild(svgEl('path', {
              d, fill: 'none', stroke: 'rgba(245,158,11,0.72)', 'stroke-width': 1.4, 'stroke-dasharray': '3 3', 'pointer-events': 'none',
            }));
          }
        }
        // Keyframe vertices & spatial handles
        for (let i = 0; i < kfs.length; i++) {
          const kf = kfs[i];
          const wp = m4.transformPoint(pWM, kf.value);
          const sp = m4.project(cam.vp, wp, w, h);
          if (!sp) continue;
          if (kf.spatialType !== 'linear') {
            for (const dir of ['in', 'out']) {
              const hOff = dir === 'in' ? kf.spatialIn : kf.spatialOut;
              if (!hOff) continue;
              const hp = [kf.value[0] + (hOff[0] || 0), kf.value[1] + (hOff[1] || 0), kf.value[2] + (hOff[2] || 0)];
              const shp = m4.project(cam.vp, m4.transformPoint(pWM, hp), w, h);
              if (shp && Math.hypot(shp.x - sp.x, shp.y - sp.y) > 2) {
                pathGroup.appendChild(svgEl('line', { x1: sp.x, y1: sp.y, x2: shp.x, y2: shp.y, stroke: 'rgba(56,189,248,0.65)', 'stroke-width': 1, 'pointer-events': 'none' }));
                pathGroup.appendChild(svgEl('circle', {
                  cx: shp.x, cy: shp.y, r: 3.5, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1,
                  style: 'cursor:pointer', 'data-handle': 'spatialTangent', 'data-layer-id': layer.id, 'data-kf-id': kf.id, 'data-dir': dir,
                }));
              }
            }
          }
          pathGroup.appendChild(svgEl('rect', {
            x: sp.x - 3.5, y: sp.y - 3.5, width: 7, height: 7, fill: '#f59e0b', stroke: '#0c0e12', 'stroke-width': 1,
            transform: `rotate(45 ${sp.x} ${sp.y})`,
            style: 'cursor:move', 'data-handle': 'spatialKf', 'data-layer-id': layer.id, 'data-kf-id': kf.id,
          }));
        }
        svg.appendChild(pathGroup);
      }

      // 3. Anchor point & 3D XYZ Axis Gizmo
      const originW = m4.transformPoint(pWM, tr.position);
      const originS = m4.project(cam.vp, originW, w, h);
      if (originS) {
        if (layer.is3D && layer.type !== 'camera') {
          const axisLen = 74;
          const axes = [
            { id: 'x', vec: [axisLen, 0, 0], color: '#fb7185' },
            { id: 'y', vec: [0, axisLen, 0], color: '#4ade80' },
            { id: 'z', vec: [0, 0, axisLen], color: '#38bdf8' },
          ];
          for (const ax of axes) {
            const endW = m4.transformPoint(pWM, [tr.position[0] + ax.vec[0], tr.position[1] + ax.vec[1], tr.position[2] + ax.vec[2]]);
            const endS = m4.project(cam.vp, endW, w, h);
            if (!endS) continue;
            svg.appendChild(svgEl('line', {
              x1: originS.x, y1: originS.y, x2: endS.x, y2: endS.y,
              stroke: ax.color, 'stroke-width': 2.2, 'stroke-linecap': 'round',
              style: 'cursor:pointer', 'data-handle': 'axis', 'data-axis': ax.id, 'data-layer-id': layer.id,
            }));
            svg.appendChild(svgEl('circle', {
              cx: endS.x, cy: endS.y, r: 5, fill: ax.color, stroke: '#0c0e12', 'stroke-width': 1.2,
              style: 'cursor:move', 'data-handle': 'axis', 'data-axis': ax.id, 'data-layer-id': layer.id,
            }));
          }
        }
        // Anchor reticle (prominent when Pivot tool active!)
        const isPivot = activeTool === 'pivot';
        svg.appendChild(svgEl('circle', {
          cx: originS.x, cy: originS.y, r: isPivot ? 8 : 5,
          fill: isPivot ? 'rgba(245,158,11,0.28)' : 'none',
          stroke: isPivot ? '#fbbf24' : '#ffffff', 'stroke-width': 1.5,
          style: 'cursor:move', 'data-handle': isPivot ? 'anchor' : 'move', 'data-layer-id': layer.id,
        }));
        svg.appendChild(svgEl('line', { x1: originS.x - 9, y1: originS.y, x2: originS.x + 9, y2: originS.y, stroke: isPivot ? '#fbbf24' : '#fff', 'stroke-width': 1, 'pointer-events': 'none' }));
        svg.appendChild(svgEl('line', { x1: originS.x, y1: originS.y - 9, x2: originS.x, y2: originS.y + 9, stroke: isPivot ? '#fbbf24' : '#fff', 'stroke-width': 1, 'pointer-events': 'none' }));
      }

      // 4. Deformation Pins (for solid3d layers!)
      if (layer.type === 'solid3d' && layer.solid3dData?.deform?.pins?.length) {
        layer.solid3dData.deform.pins.forEach((pin, idx) => {
          const pp = pin.position ? evalProp(comp, layer, `solid3dData.deform.pins.${idx}.position`, pin.position, time) : pin.restPos;
          const wp = m4.transformPoint(wm, pp);
          const sp = m4.project(cam.vp, wp, w, h);
          if (!sp) return;
          svg.appendChild(svgEl('circle', {
            cx: sp.x, cy: sp.y, r: 7, fill: '#f59e0b', stroke: '#0c0e12', 'stroke-width': 1.8,
            style: 'cursor:move', 'data-handle': 'pin', 'data-layer-id': layer.id, 'data-pin-idx': idx,
          }));
          svg.appendChild(svgEl('circle', {
            cx: sp.x, cy: sp.y, r: 2.5, fill: '#0c0e12', 'pointer-events': 'none',
          }));
        });
      }

      // 5. Bezier path vertices AND tangent handles (in/out) for ALL free-path items on a Shape layer!
      if (activeTool === 'pen' && layer.type === 'shape' && Array.isArray(layer.shapeData?.items)) {
        layer.shapeData.items.forEach((it, itemIdx) => {
          if (it.enabled === false || it.kind !== 'path' || !it.contours) return;
          const evalShapeContours = evalProp(comp, layer, `shapeData.items.${itemIdx}.contours`, it.contours, time);
          const contour = evalShapeContours?.[0];
          if (!contour) return;
          const pts = contour.points || [];
          // Draw live contour polyline preview so open/edited Bezier paths are crystal clear
          if (pts.length >= 2) {
            let pd = '';
            const segs = contour.closed ? pts.length : pts.length - 1;
            for (let i = 0; i < segs; i++) {
              const a = pts[i], b = pts[(i + 1) % pts.length];
              const sp0 = m4.project(cam.vp, m4.transformPoint(wm, [a.p[0], a.p[1], 0]), w, h);
              const sc1 = m4.project(cam.vp, m4.transformPoint(wm, [a.p[0] + (a.out?.[0] || 0), a.p[1] + (a.out?.[1] || 0), 0]), w, h);
              const sc2 = m4.project(cam.vp, m4.transformPoint(wm, [b.p[0] + (b.in?.[0] || 0), b.p[1] + (b.in?.[1] || 0), 0]), w, h);
              const sp3 = m4.project(cam.vp, m4.transformPoint(wm, [b.p[0], b.p[1], 0]), w, h);
              if (sp0 && sp3 && sc1 && sc2) {
                if (!pd) pd += `M${sp0.x.toFixed(1)},${sp0.y.toFixed(1)} `;
                pd += `C${sc1.x.toFixed(1)},${sc1.y.toFixed(1)} ${sc2.x.toFixed(1)},${sc2.y.toFixed(1)} ${sp3.x.toFixed(1)},${sp3.y.toFixed(1)} `;
              }
            }
            if (pd) {
              svg.appendChild(svgEl('path', {
                d: contour.closed ? pd + 'Z' : pd,
                fill: 'none', stroke: 'rgba(251,191,36,0.75)', 'stroke-width': 1.2, 'stroke-dasharray': '3 2', 'pointer-events': 'none',
              }));
            }
          }
          pts.forEach((pt, idx) => {
            const wp = m4.transformPoint(wm, [pt.p[0], pt.p[1], 0]);
            const sp = m4.project(cam.vp, wp, w, h);
            if (!sp) return;
            for (const dir of ['in', 'out']) {
              const hOff = pt[dir] || [0, 0];
              if (Math.hypot(hOff[0], hOff[1]) < 1) continue;
              const sh = m4.project(cam.vp, m4.transformPoint(wm, [pt.p[0] + hOff[0], pt.p[1] + hOff[1], 0]), w, h);
              if (!sh) continue;
              svg.appendChild(svgEl('line', { x1: sp.x, y1: sp.y, x2: sh.x, y2: sh.y, stroke: 'rgba(56,189,248,0.7)', 'stroke-width': 1, 'pointer-events': 'none' }));
              svg.appendChild(svgEl('circle', {
                cx: sh.x, cy: sh.y, r: 3.5, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1,
                style: 'cursor:move', 'data-handle': 'pathTangent', 'data-layer-id': layer.id, 'data-item-idx': itemIdx, 'data-node-idx': idx, 'data-dir': dir,
              }));
            }
            svg.appendChild(svgEl('rect', {
              x: sp.x - 4, y: sp.y - 4, width: 8, height: 8,
              fill: idx === 0 && !contour.closed ? '#4ade80' : '#fbbf24', stroke: '#0c0e12', 'stroke-width': 1.2,
              style: 'cursor:move', 'data-handle': 'pathNode', 'data-layer-id': layer.id, 'data-item-idx': itemIdx, 'data-node-idx': idx,
            }));
          });
        });
      }

      // 6. Editable Mask Path overlay & draggable vertices (supports animated mask path keyframes!)
      if (activeTool === 'pen' && (layer.type !== 'shape' || layer.shapeData?.items?.[0]?.kind !== 'path') && layer.masks?.length) {
        layer.masks.forEach((m, mIdx) => {
          if (m.enabled === false) return;
          const contours = evalProp(comp, layer, `masks.${mIdx}.path`, m.path, time) || [];
          const contour = contours[0];
          const pts = contour?.points || [];
          if (pts.length < 2) return;
          let md = '';
          const segs = contour.closed !== false ? pts.length : pts.length - 1;
          for (let i = 0; i < segs; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            const sp0 = m4.project(cam.vp, m4.transformPoint(wm, [a.p[0], a.p[1], 0]), w, h);
            const sc1 = m4.project(cam.vp, m4.transformPoint(wm, [a.p[0] + (a.out?.[0] || 0), a.p[1] + (a.out?.[1] || 0), 0]), w, h);
            const sc2 = m4.project(cam.vp, m4.transformPoint(wm, [b.p[0] + (b.in?.[0] || 0), b.p[1] + (b.in?.[1] || 0), 0]), w, h);
            const sp3 = m4.project(cam.vp, m4.transformPoint(wm, [b.p[0], b.p[1], 0]), w, h);
            if (sp0 && sp3 && sc1 && sc2) {
              if (!md) md += `M${sp0.x.toFixed(1)},${sp0.y.toFixed(1)} `;
              md += `C${sc1.x.toFixed(1)},${sc1.y.toFixed(1)} ${sc2.x.toFixed(1)},${sc2.y.toFixed(1)} ${sp3.x.toFixed(1)},${sp3.y.toFixed(1)} `;
            }
          }
          if (md) {
            svg.appendChild(svgEl('path', {
              d: contour.closed !== false ? md + 'Z' : md,
              fill: 'none', stroke: '#a78bfa', 'stroke-width': 1.4, 'stroke-dasharray': '4 3', 'pointer-events': 'none',
            }));
          }
          pts.forEach((pt, idx) => {
            const sp = m4.project(cam.vp, m4.transformPoint(wm, [pt.p[0], pt.p[1], 0]), w, h);
            if (!sp) return;
            svg.appendChild(svgEl('rect', {
              x: sp.x - 4, y: sp.y - 4, width: 8, height: 8,
              fill: '#a78bfa', stroke: '#0c0e12', 'stroke-width': 1.2,
              style: 'cursor:move', 'data-handle': 'maskNode', 'data-layer-id': layer.id, 'data-mask-idx': mIdx, 'data-node-idx': idx,
            }));
          });
        });
      }
    }
  }

  _bindEvents() {
    this.overlay.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', () => this._onPointerUp());
    this.overlay.addEventListener('wheel', (e) => {
      // Quick zoom via wheel on canvas when Ctrl held
      if (!e.ctrlKey) return;
      e.preventDefault();
      const comp = this.app.getActiveComp();
      if (!comp) return;
      const cur = this.zoomMode === 'fit' ? 0.5 : parseFloat(this.zoomMode);
      const next = Math.max(0.25, Math.min(2.0, cur * (e.deltaY < 0 ? 1.1 : 0.9)));
      this.zoomMode = String(next.toFixed(2));
      this.app.renderNow();
    }, { passive: false });
  }

  _getLocalXY(e) {
    const rect = this.frame.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      w: Math.max(1, rect.width),
      h: Math.max(1, rect.height),
    };
  }

  _onPointerDown(e) {
    if (e.button !== 0) return;
    const comp = this.app.getActiveComp();
    if (!comp) return;
    const { x, y, w, h } = this._getLocalXY(e);
    const time = this.app.currentTime;
    const scene = this.app.compositor.getLastSceneData();
    const cam = scene?.cam || getActiveCameraState(comp, time);
    const target = e.target;
    const handle = target.getAttribute?.('data-handle');
    const hitLayerId = target.getAttribute?.('data-layer-id');
    const tool = this.app.activeTool;

    // Shape/Text creation tools directly on canvas!
    if (tool === 'rect' || tool === 'ellipse' || tool === 'text') {
      const ray = m4.unprojectRay(cam.invVP, x, y, w, h);
      const hp = rayPlane(ray.origin, ray.dir, [0, 0, 0], [0, 0, 1]);
      const p = hp ? hp.point : [0, 0, 0];
      const layer = this.app.addLayer(tool === 'text' ? 'text' : 'shape', { kind: tool, pos: [p[0], p[1], 0] });
      if (layer) this.app.selectLayers([layer.id]);
      this.app.setTool('select');
      return;
    }

    // Pen tool: click empty canvas to start/append an open custom Bezier path!
    if (tool === 'pen' && !handle) {
      const selMasked = comp.layers.find((l) => this.app.selectedLayerIds.has(l.id) && l.type !== 'shape' && l.masks?.length > 0);
      if (selMasked) return; // Keep focus on dragging the selected layer's mask vertices
      const ray = m4.unprojectRay(cam.invVP, x, y, w, h);
      const hp = rayPlane(ray.origin, ray.dir, [0, 0, 0], [0, 0, 1]);
      const pWorld = hp ? hp.point : [0, 0, 0];
      let selShape = comp.layers.find((l) =>
        this.app.selectedLayerIds.has(l.id) &&
        l.type === 'shape' &&
        l.shapeData?.items?.[0]?.kind === 'path' &&
        l.shapeData.items[0].contours?.value?.[0]?.closed === false
      );
      if (!selShape) {
        selShape = this.app.addLayer('shape', { name: '自由路径形状' });
        selShape.shapeData.items = [{
          id: createId('sh'),
          name: '自由路径',
          kind: 'path',
          enabled: true,
          contours: { value: [{ closed: false, points: [] }], animated: false, keyframes: [], expression: { enabled: false, code: '' } },
        }];
        selShape.shapeData.fill.enabled = false;
        selShape.shapeData.stroke.enabled = true;
        selShape.shapeData.stroke.width.value = 5;
        this.app.selectLayers([selShape.id]);
      }
      const wm = getLayerWorldMatrix(comp, selShape, time);
      const lp = m4.transformPoint(m4.invert(wm), pWorld);
      const contour = selShape.shapeData.items[0].contours.value[0];
      this.app.history.pushBefore(this.app.project, '添加路径控制点');
      const newPt = { p: [lp[0], lp[1]], in: [0, 0], out: [0, 0] };
      contour.points.push(newPt);
      this.dragState = {
        handle: 'pathNewTangent',
        layer: selShape,
        ptObj: newPt,
        startX: x, startY: y, w, h, cam,
      };
      this.app.renderNow(false);
      return;
    }

    // Close open path when clicking first green anchor with Pen tool!
    if (tool === 'pen' && handle === 'pathNode' && Number(target.getAttribute('data-node-idx')) === 0 && hitLayerId) {
      const layer = comp.layers.find((l) => l.id === hitLayerId);
      const itIdx = Number(target.getAttribute('data-item-idx') || 0);
      const c = layer?.shapeData?.items?.[itIdx]?.contours?.value?.[0];
      if (c && !c.closed && c.points.length >= 3) {
        this.app.history.pushBefore(this.app.project, '闭合路径');
        c.closed = true;
        layer.shapeData.fill.enabled = true;
        this.app.renderNow(false);
        this.app.toast('已闭合路径并启用填充');
        return;
      }
    }

    // Pin tool: add a new deformation pin onto the hit solid3d layer!
    if (tool === 'pin' && !handle) {
      const hit = pickLayerAtScreenPoint(comp, time, x, y, w, h, scene);
      if (hit && hit.layer.type === 'solid3d') {
        this.app.history.pushBefore(this.app.project, '添加变形图钉');
        const def = hit.layer.solid3dData.deform;
        if (!Array.isArray(def.pins)) def.pins = [];
        const lp = hit.localPos.slice();
        def.pins.push({
          id: createId('pin'),
          name: `图钉 ${def.pins.length + 1}`,
          enabled: true,
          restPos: lp,
          radius: 220,
          position: { value: lp.slice(), animated: true, keyframes: [{ id: createId('kf'), time, value: lp.slice(), interpIn: 'bezier', interpOut: 'bezier', inInfluence: 33, outInfluence: 33 }], expression: { enabled: false, code: '' } },
          rotation: { value: 0, animated: false, keyframes: [], expression: { enabled: false, code: '' } },
          scale: { value: 100, animated: false, keyframes: [], expression: { enabled: false, code: '' } },
        });
        this.app.selectLayers([hit.layer.id]);
        this.app.refreshAll();
        return;
      }
    }

    // Handle drag on active gizmo / anchor / spatial handle / pin / path node!
    if (handle && hitLayerId) {
      const layer = comp.layers.find((l) => l.id === hitLayerId);
      if (!layer || layer.locked) return;
      this.app.history.beginTransaction(this.app.project, `编辑 ${layer.name}`);
      const tr = evalLayerTransform(comp, layer, time);
      const pWM = getLayerParentWorldMatrix(comp, layer, time);
      const invPWM = m4.invert(pWM);
      this.dragState = {
        handle,
        axis: target.getAttribute('data-axis'),
        kfId: target.getAttribute('data-kf-id'),
        dir: target.getAttribute('data-dir'),
        pinIdx: Number(target.getAttribute('data-pin-idx')),
        maskIdx: Number(target.getAttribute('data-mask-idx')),
        itemIdx: Number(target.getAttribute('data-item-idx') || 0),
        nodeIdx: Number(target.getAttribute('data-node-idx')),
        layer,
        startX: x, startY: y, w, h,
        startTr: tr,
        startPos: tr.position.slice(),
        startAnchor: tr.anchor.slice(),
        startScalePct: tr.scalePct.slice(),
        startRotZ: tr.rotDeg[2],
        pWM, invPWM,
        cam,
      };
      e.stopPropagation();
      return;
    }

    // Standard hit-test picking across 3D deformed meshes, 3D planes, lights, cameras, fields!
    const hit = pickLayerAtScreenPoint(comp, time, x, y, w, h, scene);
    if (hit) {
      if (e.shiftKey) {
        const next = new Set(this.app.selectedLayerIds);
        if (next.has(hit.layer.id)) next.delete(hit.layer.id);
        else next.add(hit.layer.id);
        this.app.selectLayers([...next]);
      } else {
        if (!this.app.selectedLayerIds.has(hit.layer.id)) {
          this.app.selectLayers([hit.layer.id]);
        }
      }
      // Begin direct drag translate on picked layer!
      const tr = evalLayerTransform(comp, hit.layer, time);
      const pWM = getLayerParentWorldMatrix(comp, hit.layer, time);
      this.app.history.beginTransaction(this.app.project, tool === 'pivot' ? '移动锚点' : `移动 ${hit.layer.name}`);
      this.dragState = {
        handle: tool === 'pivot' ? 'anchor' : 'move',
        layer: hit.layer,
        startX: x, startY: y, w, h,
        startTr: tr,
        startPos: tr.position.slice(),
        startAnchor: tr.anchor.slice(),
        pWM, invPWM: m4.invert(pWM),
        cam,
      };
    } else if (!e.shiftKey) {
      this.app.selectLayers([]);
    }
  }

  _onPointerMove(e) {
    if (!this.dragState) return;
    const ds = this.dragState;
    const comp = this.app.getActiveComp();
    const { x, y, w, h } = this._getLocalXY(e);
    const time = this.app.currentTime;
    const dx = x - ds.startX;
    const dy = y - ds.startY;
    const layer = ds.layer;

    // Project pixel delta accurately onto layer's depth plane under active camera!
    const originW = m4.transformPoint(ds.pWM, ds.startPos);
    const depth = Math.max(80, v3.dist(ds.cam.eye, originW));
    const worldPerPx = (2 * depth * Math.tan((ds.cam.fov * Math.PI) / 360)) / Math.max(1, h);

    if (ds.handle === 'move' || ds.handle === 'axis') {
      const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
      const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
      let dW = v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx));
      let dLocal = m4.transformVec(ds.invPWM, dW);
      if (ds.handle === 'axis') {
        if (ds.axis === 'x') dLocal = [dLocal[0], 0, 0];
        else if (ds.axis === 'y') dLocal = [0, dLocal[1], 0];
        else if (ds.axis === 'z') dLocal = [0, 0, (-dx + dy) * worldPerPx];
      }
      const nextPos = [
        ds.startPos[0] + dLocal[0],
        ds.startPos[1] + dLocal[1],
        ds.startPos[2] + dLocal[2],
      ];
      setPropValueAtTime(layer.transform.position, time, nextPos);
      if (layer.type === 'field' || layer.type === 'solid3d') invalidateParticleCache();
      this.app.renderNow(false);
      this.app.syncInspectorValues();
    } else if (ds.handle === 'anchor') {
      // Transform screen delta into layer's true un-anchored local space (works under rotation/scale/parent!)
      const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
      const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
      const dW = v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx));
      const noAncMat = m4.mul(ds.pWM, m4.composeAE(ds.startPos, [0, 0, 0], ds.startTr.scale, ds.startTr.rotDeg));
      const dLocal = m4.transformVec(m4.invert(noAncMat), dW);
      const nextAnc = [ds.startAnchor[0] + dLocal[0], ds.startAnchor[1] + dLocal[1], ds.startAnchor[2] + (layer.is3D ? dLocal[2] : 0)];
      moveAnchorPreserveVisual(comp, layer, nextAnc, time);
      this.app.renderNow(false);
      this.app.syncInspectorValues();
    } else if (ds.handle === 'scale') {
      const factor = Math.max(0.05, 1 + (dx - dy) * 0.005);
      const next = [
        ds.startScalePct[0] * factor,
        ds.startScalePct[1] * factor,
        ds.startScalePct[2] * (layer.is3D ? factor : 1),
      ];
      setPropValueAtTime(layer.transform.scale, time, next);
      this.app.renderNow(false);
      this.app.syncInspectorValues();
    } else if (ds.handle === 'rotate') {
      const next = ds.startRotZ + dx * 0.55;
      setPropValueAtTime(layer.transform.rotationZ, time, next);
      this.app.renderNow(false);
      this.app.syncInspectorValues();
    } else if (ds.handle === 'spatialKf') {
      const kf = layer.transform.position.keyframes.find((k) => k.id === ds.kfId);
      if (kf) {
        if (!ds.kfStartVal) ds.kfStartVal = kf.value.slice();
        const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
        const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
        const dLocal = m4.transformVec(ds.invPWM, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
        kf.value = [ds.kfStartVal[0] + dLocal[0], ds.kfStartVal[1] + dLocal[1], ds.kfStartVal[2] + dLocal[2]];
        if (layer.type === 'field' || layer.type === 'solid3d') invalidateParticleCache();
        this.app.renderNow(false);
        this.app.syncInspectorValues();
      }
    } else if (ds.handle === 'spatialTangent') {
      const kf = layer.transform.position.keyframes.find((k) => k.id === ds.kfId);
      if (kf) {
        const key = ds.dir === 'in' ? 'spatialIn' : 'spatialOut';
        const opp = ds.dir === 'in' ? 'spatialOut' : 'spatialIn';
        if (!ds.tanStartVal) ds.tanStartVal = (kf[key] || [0, 0, 0]).slice();
        const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
        const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
        const dLocal = m4.transformVec(ds.invPWM, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
        kf[key] = [ds.tanStartVal[0] + dLocal[0], ds.tanStartVal[1] + dLocal[1], ds.tanStartVal[2] + dLocal[2]];
        if (!kf.spatialBroken && kf.spatialType === 'bezier') {
          kf[opp] = [-kf[key][0], -kf[key][1], -kf[key][2]];
        }
        if (layer.type === 'field' || layer.type === 'solid3d') invalidateParticleCache();
        this.app.renderNow(false);
        this.app.syncInspectorValues();
      }
    } else if (ds.handle === 'pin') {
      const pin = layer.solid3dData?.deform?.pins?.[ds.pinIdx];
      if (pin) {
        if (!ds.pinStart) ds.pinStart = evalProp(comp, layer, `solid3dData.deform.pins.${ds.pinIdx}.position`, pin.position, time).slice();
        const wm = getLayerWorldMatrix(comp, layer, time);
        const inv = m4.invert(wm);
        const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
        const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
        const dLocal = m4.transformVec(inv, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
        setPropValueAtTime(pin.position, time, [ds.pinStart[0] + dLocal[0], ds.pinStart[1] + dLocal[1], ds.pinStart[2] + dLocal[2]]);
        this.app.compositor.invalidateAllCaches();
        invalidateParticleCache();
        this.app.renderNow(false);
        this.app.syncInspectorValues();
      }
    } else if (ds.handle === 'pathNode') {
      const itIdx = Number.isInteger(ds.itemIdx) && ds.itemIdx >= 0 ? ds.itemIdx : 0;
      const cProp = layer.shapeData?.items?.[itIdx]?.contours;
      if (cProp) {
        if (!ds.shapeBaseContours) {
          ds.shapeBaseContours = structuredClone(evalProp(comp, layer, `shapeData.items.${itIdx}.contours`, cProp, time));
        }
        const nextContours = structuredClone(ds.shapeBaseContours);
        const pt = nextContours?.[0]?.points?.[ds.nodeIdx];
        if (pt) {
          const wm = getLayerWorldMatrix(comp, layer, time);
          const inv = m4.invert(wm);
          const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
          const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
          const dLocal = m4.transformVec(inv, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
          pt.p = [pt.p[0] + dLocal[0], pt.p[1] + dLocal[1]];
          setPropValueAtTime(cProp, time, nextContours);
          this.app.compositor.invalidateAllCaches();
          this.app.renderNow(false);
        }
      }
    } else if (ds.handle === 'pathTangent') {
      const itIdx = Number.isInteger(ds.itemIdx) && ds.itemIdx >= 0 ? ds.itemIdx : 0;
      const cProp = layer.shapeData?.items?.[itIdx]?.contours;
      if (cProp) {
        if (!ds.shapeBaseContours) {
          ds.shapeBaseContours = structuredClone(evalProp(comp, layer, `shapeData.items.${itIdx}.contours`, cProp, time));
        }
        const nextContours = structuredClone(ds.shapeBaseContours);
        const pt = nextContours?.[0]?.points?.[ds.nodeIdx];
        if (pt) {
          const opp = ds.dir === 'in' ? 'out' : 'in';
          const baseTan = (pt[ds.dir] || [0, 0]).slice();
          const wm = getLayerWorldMatrix(comp, layer, time);
          const inv = m4.invert(wm);
          const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
          const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
          const dLocal = m4.transformVec(inv, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
          const nx = baseTan[0] + dLocal[0];
          const ny = baseTan[1] + dLocal[1];
          pt[ds.dir] = [nx, ny];
          if (!e.altKey) pt[opp] = [-nx, -ny];
          setPropValueAtTime(cProp, time, nextContours);
          this.app.compositor.invalidateAllCaches();
          this.app.renderNow(false);
        }
      }
    } else if (ds.handle === 'pathNewTangent' && ds.ptObj) {
      const wm = getLayerWorldMatrix(comp, layer, time);
      const inv = m4.invert(wm);
      const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
      const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
      const dLocal = m4.transformVec(inv, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
      ds.ptObj.out = [dLocal[0], dLocal[1]];
      ds.ptObj.in = [-dLocal[0], -dLocal[1]];
      this.app.compositor.invalidateAllCaches();
      this.app.renderNow(false);
    } else if (ds.handle === 'maskNode') {
      const mask = layer.masks?.[ds.maskIdx];
      if (mask?.path) {
        if (!ds.maskBaseContours) {
          ds.maskBaseContours = structuredClone(evalProp(comp, layer, `masks.${ds.maskIdx}.path`, mask.path, time));
        }
        const nextContours = structuredClone(ds.maskBaseContours);
        const pt = nextContours?.[0]?.points?.[ds.nodeIdx];
        if (pt) {
          const wm = getLayerWorldMatrix(comp, layer, time);
          const inv = m4.invert(wm);
          const camRight = [ds.cam.view[0], ds.cam.view[4], ds.cam.view[8]];
          const camUp = [ds.cam.view[1], ds.cam.view[5], ds.cam.view[9]];
          const dLocal = m4.transformVec(inv, v3.add(v3.scale(camRight, dx * worldPerPx), v3.scale(camUp, -dy * worldPerPx)));
          pt.p = [pt.p[0] + dLocal[0], pt.p[1] + dLocal[1]];
          setPropValueAtTime(mask.path, time, nextContours);
          this.app.renderNow(false);
        }
      }
    }
  }

  _onPointerUp() {
    if (!this.dragState) return;
    this.dragState = null;
    if (this.app.history.commitTransaction(this.app.project)) {
      this.app.refreshTimeline();
      this.app.refreshCurveEditor();
      this.app.refreshUndoButtons();
    }
  }
}
