// 画布辅助层与直接编辑：选择框、手柄、运动路径、三维轴、图钉、场范围与视图工具
import {
  createEvalContext, evaluateProp, worldMatrix2D, worldMatrix3D, evalTransform,
  layerWorldAnchor, layerParent, moveAnchorKeepWorld, setPropAtTime, findLayer,
} from './anim.js';
import { evalShapeGeometry } from './shapes.js';
import { textLayout } from './font.js';
import {
  m4, m2Mul, m2Invert, m2Point, m2Dir, deg2rad, rad2deg, clamp, hexToRgb, v3, smoothstep,
} from './math.js';
import { uid } from './util.js';
import { TYPE_META, esc } from './dom.js';

const textBoundsCache = new Map();
const PI2 = Math.PI * 2;

function P(x, y) { return `${x.toFixed(2)},${y.toFixed(2)}`; }
function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function ensureInfo(app) {
  const info = app.renderer.frameInfo;
  if (info && info.compId === app.comp.id && Math.abs(info.time - app.time) < 1e-6) return info;
  return app.renderer.buildOverlayInfo(app.comp, app.time, app.project);
}
function eventToComp(app, e) {
  const rect = app.canvas.getBoundingClientRect();
  const comp = app.comp;
  return {
    x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * comp.width - comp.width / 2,
    y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * comp.height - comp.height / 2,
    rect,
  };
}
function canvasScale(app) {
  const rect = app.canvas.getBoundingClientRect();
  return Math.max(0.01, rect.width / Math.max(1, app.comp.width));
}

function layerLocalBounds(app, layer, t, ctx) {
  const comp = app.comp;
  if (layer.type === 'shape') {
    try {
      const geom = evalShapeGeometry(layer, comp, t, ctx);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const lp of geom.loops) for (const p of (lp.pts || lp)) {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      }
      if (Number.isFinite(minX)) {
        const sw = layer.shape?.strokeEnabled ? (Number(app.evalProp(layer.shape.strokeWidth, { layer, comp }, t)) || 0) / 2 : 0;
        return { x0: minX - sw, y0: minY - sw, x1: maxX + sw, y1: maxY + sw };
      }
    } catch (e) { /* fall through */ }
    const s = layer.shape || {};
    const w = s.width || 100, h = s.height || 100;
    return { x0: -w / 2, x1: w / 2, y0: -h / 2, y1: h / 2 };
  }
  if (layer.type === 'text') {
    const tx = layer.text || {};
    const content = String(tx.content || '');
    const size = Number(app.evalProp(tx.size, { layer, comp }, t)) || 200;
    const tracking = Number(app.evalProp(tx.tracking, { layer, comp }, t)) || 0;
    const lineHeight = Number(app.evalProp(tx.lineHeight, { layer, comp }, t)) || 1.1;
    const align = tx.align || 'center';
    const key = `${content}|${size}|${tracking}|${lineHeight}|${align}`;
    let c = textBoundsCache.get(key);
    if (!c) {
      const lay = textLayout(content, { size, tracking, lineHeight, align, yUp: false });
      c = { w: lay.width, h: lay.height };
      if (textBoundsCache.size > 80) textBoundsCache.delete(textBoundsCache.keys().next().value);
      textBoundsCache.set(key, c);
    }
    return { x0: -c.w / 2, x1: c.w / 2, y0: -c.h / 2, y1: c.h / 2 };
  }
  if (layer.type === 'precomp') return { x0: -comp.width / 2, x1: comp.width / 2, y0: -comp.height / 2, y1: comp.height / 2 };
  if (layer.type === 'adjustment') return { x0: -comp.width / 2, x1: comp.width / 2, y0: -comp.height / 2, y1: comp.height / 2 };
  if (layer.type === 'particles') {
    const pos = app.evalProp(layer.transform.position, { layer, comp }, t);
    const anchor = app.evalProp(layer.transform.anchor, { layer, comp }, t);
    return { x0: pos[0] - anchor[0] - 60, x1: pos[0] - anchor[0] + 60, y0: pos[1] - anchor[1] - 60, y1: pos[1] - anchor[1] + 60 };
  }
  return { x0: -60, x1: 60, y0: -40, y1: 40 };
}

function compute2DBox(app, layer, t, ctx, info, uiPx) {
  const comp = app.comp;
  const b = layerLocalBounds(app, layer, t, ctx);
  const W = worldMatrix2D(layer, t, ctx);
  const corners = [
    m2Point(W, [b.x0, b.y0]), m2Point(W, [b.x1, b.y0]), m2Point(W, [b.x1, b.y1]), m2Point(W, [b.x0, b.y1]),
  ];
  const tvals = evalTransform(layer, t, ctx);
  const anchorW = m2Point(W, tvals.anchor);
  const mx = (corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) / 4;
  const my = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
  const nTop = mid(corners[0], corners[1]);
  const nBottom = mid(corners[3], corners[2]);
  let vx = nTop[0] - nBottom[0], vy = nTop[1] - nBottom[1];
  const vl = Math.hypot(vx, vy) || 1;
  const rot = [nTop[0] + (vx / vl) * 26 * uiPx, nTop[1] + (vy / vl) * 26 * uiPx];
  const handles = {
    nw: corners[0], n: nTop, ne: corners[1], e: mid(corners[1], corners[2]),
    se: corners[2], s: nBottom, sw: corners[3], w: mid(corners[0], corners[3]),
  };
  return { corners, center: [mx, my], anchor: anchorW, handles, rot, tvals, bbox: b };
}

function isActiveAt(layer, t) {
  return t >= (layer.inPoint ?? 0) - 1e-5 && t <= (layer.outPoint ?? 1e9) + 1e-5;
}

function project2(app, info, p) {
  return info.projectPoint(p);
}

export function drawOverlay(app) {
  const svg = app.overlay;
  if (!svg) return;
  const comp = app.comp;
  if (!comp) return;
  if (app.exportMode) { svg.innerHTML = ''; app._overlayHits = []; return; }
  const W = comp.width, H = comp.height;
  svg.setAttribute('viewBox', `${-W / 2} ${-H / 2} ${W} ${H}`);
  const info = app.renderer.frameInfo || app.renderer.buildOverlayInfo(comp, app.time, app.project);
  app._info = info;
  const ctx = createEvalContext(comp, app.time);
  const uiPx = W / Math.max(100, app.canvas.getBoundingClientRect().width || app.canvas.clientWidth || W);
  const hits = [];
  let out = '';

  if (app.view.grid) {
    out += `<g opacity="0.4" stroke="#6b7890" stroke-width="0.6" vector-effect="non-scaling-stroke">`;
    for (let i = 1; i < 8; i++) out += `<line x1="${-W / 2 + (W * i) / 8}" y1="${-H / 2}" x2="${-W / 2 + (W * i) / 8}" y2="${H / 2}" stroke-opacity="${i === 4 ? 0.8 : 0.34}"/>`;
    for (let i = 1; i < 8; i++) out += `<line x1="${-W / 2}" y1="${-H / 2 + (H * i) / 8}" x2="${W / 2}" y2="${-H / 2 + (H * i) / 8}" stroke-opacity="${i === 4 ? 0.8 : 0.34}"/>`;
    out += `<rect x="${-W * 0.4}" y="${-H * 0.4}" width="${W * 0.8}" height="${H * 0.8}" fill="none" stroke-dasharray="5 5" stroke-opacity="0.5"/></g>`;
  }
  if (!app.view.gizmo) { svg.innerHTML = out; app._overlayHits = hits; return; }

  // corner safe marks
  const m = 18 * uiPx, l = 22 * uiPx;
  out += `<g stroke="rgba(255,210,165,0.38)" stroke-width="1" fill="none" vector-effect="non-scaling-stroke">
    <path d="M ${-W / 2 + m} ${-H / 2 + m + l} V ${-H / 2 + m} H ${-W / 2 + m + l}"/>
    <path d="M ${W / 2 - m - l} ${-H / 2 + m} H ${W / 2 - m} V ${-H / 2 + m + l}"/>
    <path d="M ${-W / 2 + m} ${H / 2 - m - l} V ${H / 2 - m} H ${-W / 2 + m + l}"/>
    <path d="M ${W / 2 - m - l} ${H / 2 - m} H ${W / 2 - m} V ${H / 2 - m - l}"/>
  </g>`;

  // ---------- fields ----------
  const camRight = [info.cam.view[0], info.cam.view[4], info.cam.view[8]];
  const camUp = [info.cam.view[1], info.cam.view[5], info.cam.view[9]];
  for (const field of comp.fields || []) {
    if (field.enabled === false) continue;
    let vals;
    try {
      const pos = evaluateProp(field.position, app.time, ctx, { comp, field });
      const radius = Number(evaluateProp(field.radius, app.time, ctx, { comp, field })) || 0;
      const strength = Number(evaluateProp(field.strength, app.time, ctx, { comp, field })) || 0;
      vals = { pos, radius, strength };
    } catch (e) { continue; }
    const selected = app.selectedFieldId === field.id;
    if (!selected && Math.abs(vals.strength) < 0.04) continue;
    const pc = project2(app, info, vals.pos);
    if (!pc.visible) continue;
    const pr = project2(app, info, [vals.pos[0] + camRight[0] * vals.radius, vals.pos[1] + camRight[1] * vals.radius, vals.pos[2] + camRight[2] * vals.radius]);
    const radPx = Math.max(8, Math.hypot(pr.x - pc.x, pr.y - pc.y));
    const col = field.type === 'swirl' ? '#b48cff' : field.type === 'noise' ? '#7fb9ff' : '#ff9a52';
    if (!selected) {
      out += `<g opacity="0.2"><circle cx="${pc.x}" cy="${pc.y}" r="${radPx.toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.9" stroke-dasharray="4 7"/><circle cx="${pc.x}" cy="${pc.y}" r="2.4" fill="${col}"/></g>`;
      continue;
    }
    const op = selected ? 0.95 : 0.36;
    out += `<g opacity="${op}">
      <circle cx="${pc.x}" cy="${pc.y}" r="${radPx.toFixed(1)}" fill="${col}" fill-opacity="0.07" stroke="${col}" stroke-width="${selected ? 1.6 : 1}" stroke-dasharray="7 5" vector-effect="non-scaling-stroke"/>
      <circle cx="${pc.x}" cy="${pc.y}" r="${(radPx * 0.5).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.8" stroke-dasharray="2 6" stroke-opacity="0.6"/>
      <circle cx="${pc.x}" cy="${pc.y}" r="3.2" fill="${col}"/>
      <line x1="${pc.x}" y1="${pc.y}" x2="${pc.x + radPx}" y2="${pc.y}" stroke="${col}" stroke-width="1" stroke-dasharray="3 4"/>
    </g>`;
    out += `<g transform="translate(${pc.x + 8},${pc.y - radPx - 9})">
      <rect x="0" y="0" width="${(field.name.length * 11 + 50) * uiPx}" height="${17 * uiPx}" rx="${4 * uiPx}" fill="rgba(10,12,17,0.82)" stroke="${col}" stroke-opacity="0.5" stroke-width="0.8"/>
      <text x="${5 * uiPx}" y="${12 * uiPx}" fill="${col}" font-size="${10.5 * uiPx}" font-family="Microsoft YaHei, sans-serif">场 · ${esc(field.name)}  ${vals.strength.toFixed(2)}</text>
    </g>`;
    hits.push({ type: 'field', id: field.id, x: pc.x, y: pc.y, r: Math.max(12, 12 * uiPx) });
  }

  // ---------- lights ----------
  for (const layer of comp.layers || []) {
    if (layer.type !== 'light' || !layer.enabled || layer.light?.enabled === false) continue;
    if (!isActiveAt(layer, app.time)) continue;
    const sel = app.selectedLayerIds.includes(layer.id);
    if (!sel) continue;
    let pos;
    try {
      pos = layerWorldAnchor(layer, app.time, ctx);
      if (layer.light.kind === 'directional') {
        const dir = app.evalProp(layer.light.direction, { layer, comp });
        pos = [-dir[0] * 3.6, 2.3 - dir[1] * 1.2, 2.2 - dir[2] * 1.2];
      }
    } catch (e) { continue; }
    const p = project2(app, info, pos);
    if (!p.visible) continue;
    const col = '#f0c35a';
    const size = (sel ? 13 : 10) * uiPx;
    out += `<g transform="translate(${p.x},${p.y})" opacity="${sel ? 0.95 : 0.55}">
      <circle r="${size}" fill="rgba(12,10,6,0.7)" stroke="${col}" stroke-width="${sel ? 1.6 : 1}"/>
      <path d="M -4.5 -1 A 5 5 0 0 1 4.5 -1 M -3 2 H 3 M -2 4.5 H 2" fill="none" stroke="${col}" stroke-width="1.4" stroke-linecap="round"/>
      <text x="${size + 5}" y="-2" fill="${col}" font-size="${10.5 * uiPx}" font-family="Microsoft YaHei, sans-serif">${esc(layer.name)}</text>
    </g>`;
    if (layer.light.kind === 'point') {
      const rad = Number(layer.light.radius || 10);
      const pr = project2(app, info, [pos[0] + camRight[0] * 2.2, pos[1] + camRight[1] * 2.2, pos[2] + camRight[2] * 2.2]);
      const rpx = Math.hypot(pr.x - p.x, pr.y - p.y);
      out += `<circle cx="${p.x}" cy="${p.y}" r="${rpx.toFixed(1)}" fill="none" stroke="${col}" stroke-opacity="0.16" stroke-width="0.8" stroke-dasharray="4 7"/>`;
    }
    hits.push({ type: 'gizmo-layer', layerId: layer.id, x: p.x, y: p.y, r: 14 * uiPx });
  }

  // ---------- camera ----------
  const camLayer = info.cam.layer;
  if (camLayer && app.selectedLayerIds.includes(camLayer.id)) {
    const cp = project2(app, info, info.cam.pos);
    const tp = project2(app, info, info.cam.target);
    const sel = app.selectedLayerIds.includes(camLayer.id);
    let ix = cp.x, iy = cp.y;
    const margin = 28 * uiPx;
    const clampPt = (v, lim) => Math.max(-lim + margin, Math.min(lim - margin, v));
    ix = clampPt(ix, W / 2); iy = clampPt(iy, H / 2);
    out += `<g opacity="${sel ? 0.95 : 0.5}">
      <line x1="${ix}" y1="${iy}" x2="${tp.x}" y2="${tp.y}" stroke="#57c7c2" stroke-width="1" stroke-dasharray="5 5"/>
      <g transform="translate(${ix},${iy})">
        <rect x="${-11 * uiPx}" y="${-7 * uiPx}" width="${15 * uiPx}" height="${14 * uiPx}" rx="${2 * uiPx}" fill="rgba(9,16,18,0.85)" stroke="#57c7c2" stroke-width="1.4"/>
        <path d="M ${4 * uiPx} ${-2 * uiPx} L ${11 * uiPx} ${-6 * uiPx} V ${6 * uiPx} L ${4 * uiPx} ${2 * uiPx} Z" fill="#57c7c2" fill-opacity="0.5" stroke="#57c7c2" stroke-width="1.2"/>
        <text x="${-9 * uiPx}" y="${-11 * uiPx}" fill="#7fe0dc" font-size="${10.5 * uiPx}" font-family="Microsoft YaHei, sans-serif">${esc(camLayer.name)}</text>
      </g>
      <g transform="translate(${tp.x},${tp.y})" opacity="0.75">
        <circle r="${4 * uiPx}" fill="none" stroke="#7fe0dc" stroke-width="1"/>
        <path d="M ${-7 * uiPx} 0 H ${7 * uiPx} M 0 ${-7 * uiPx} V ${7 * uiPx}" stroke="#7fe0dc" stroke-width="0.8"/>
      </g>
    </g>`;
    hits.push({ type: 'gizmo-layer', layerId: camLayer.id, x: ix, y: iy, r: 15 * uiPx });
  }

  const selected = app.selectedLayers();
  const primary = app.primaryLayer();

  // ---------- motion paths ----------
  for (const layer of selected) {
    if (layer.type === 'camera' || layer.type === 'light' || layer.type === 'audio') continue;
    const posProp = layer.transform?.position;
    if (!posProp || !posProp.keys || posProp.keys.length < 2) continue;
    if (layer.threeD) {
      // 三维运动路径：按父级世界矩阵投影关键帧，并沿真实求值路径采样
      const keys = posProp.keys;
      const parent3 = layerParent(layer, comp);
      const worldAt = (tt, local) => {
        const c3 = createEvalContext(comp, tt);
        let w = local;
        if (parent3) { const pm3 = worldMatrix3D(parent3, tt, c3); w = m4.transformPoint(pm3, local); }
        return w;
      };
      const pts3 = [];
      for (let ki = 0; ki < keys.length - 1; ki++) {
        const a = keys[ki], b = keys[ki + 1];
        const sc = Math.min(18, Math.max(8, Math.ceil(18 / Math.max(1, keys.length - 1))));
        for (let j = 0; j <= sc; j++) {
          if (ki > 0 && j === 0) continue;
          const tt = a.t + ((b.t - a.t) * j) / sc;
          const c3 = createEvalContext(comp, tt);
          const pv = evaluateProp(posProp, tt, c3, { layer, comp });
          let w = pv;
          if (parent3) w = m4.transformPoint(worldMatrix3D(parent3, tt, c3), pv);
          const p = project2(app, info, w);
          if (p.visible) pts3.push([p.x, p.y]);
        }
      }
      if (pts3.length >= 2) {
        out += `<polyline points="${pts3.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="#7fe0dc" stroke-width="1.25" stroke-dasharray="4 4" opacity="0.85"/>`;
      }
      const pmNow = parent3 ? worldMatrix3D(parent3, app.time, ctx) : null;
      for (const k of keys) {
        const kw = pmNow ? m4.transformPoint(pmNow, k.v) : k.v;
        const kp = project2(app, info, kw);
        if (!kp.visible) continue;
        const isCurve3 = k.spatial === 'smooth' || k.spatial === 'corner';
        if (isCurve3) {
          const sOutL = [k.v[0] + (k.sOut?.[0] || 0), k.v[1] + (k.sOut?.[1] || 0), k.v[2] + (k.sOut?.[2] || 0)];
          const sInL = [k.v[0] + (k.sIn?.[0] || 0), k.v[1] + (k.sIn?.[1] || 0), k.v[2] + (k.sIn?.[2] || 0)];
          if (Math.hypot(k.sOut?.[0] || 0, k.sOut?.[1] || 0, k.sOut?.[2] || 0) > 1e-4) {
            const hp = project2(app, info, pmNow ? m4.transformPoint(pmNow, sOutL) : sOutL);
            if (hp.visible) {
              out += `<line x1="${kp.x}" y1="${kp.y}" x2="${hp.x}" y2="${hp.y}" stroke="#7fe0dc" stroke-width="1" opacity="0.7"/><circle cx="${hp.x}" cy="${hp.y}" r="${3.4 * uiPx}" fill="#0c1618" stroke="#7fe0dc" stroke-width="1.2"/>`;
              hits.push({ type: 'motionHandle3d', layerId: layer.id, key: k, side: 'out', x: hp.x, y: hp.y });
            }
          }
          if (Math.hypot(k.sIn?.[0] || 0, k.sIn?.[1] || 0, k.sIn?.[2] || 0) > 1e-4) {
            const hp = project2(app, info, pmNow ? m4.transformPoint(pmNow, sInL) : sInL);
            if (hp.visible) {
              out += `<line x1="${kp.x}" y1="${kp.y}" x2="${hp.x}" y2="${hp.y}" stroke="#7fe0dc" stroke-width="1" opacity="0.7"/><circle cx="${hp.x}" cy="${hp.y}" r="${3.4 * uiPx}" fill="#0c1618" stroke="#7fe0dc" stroke-width="1.2"/>`;
              hits.push({ type: 'motionHandle3d', layerId: layer.id, key: k, side: 'in', x: hp.x, y: hp.y });
            }
          }
        }
        const selKey3 = app.curveSelKey === k;
        out += `<rect x="${kp.x - 4 * uiPx}" y="${kp.y - 4 * uiPx}" width="${8 * uiPx}" height="${8 * uiPx}" transform="rotate(45 ${kp.x} ${kp.y})" fill="${selKey3 ? '#fff3e2' : '#7fe0dc'}" stroke="#062a2c" stroke-width="1"/>`;
        hits.push({ type: 'motionKey3d', layerId: layer.id, key: k, x: kp.x, y: kp.y });
      }
      continue;
    }
    const parent = layerParent(layer, comp);
    const keys = posProp.keys;
    const sampleCount = Math.min(22, Math.max(8, Math.ceil(18 / Math.max(1, keys.length - 1))));
    const pts = [];
    for (let si = 0; si < keys.length - 1; si++) {
      const a = keys[si], b = keys[si + 1];
      for (let j = 0; j <= sampleCount; j++) {
        if (si > 0 && j === 0) continue;
        const tt = a.t + ((b.t - a.t) * j) / sampleCount;
        const c2 = createEvalContext(comp, tt);
        const pv = evaluateProp(posProp, tt, c2, { layer, comp });
        const pw = parent ? worldMatrix2D(parent, tt, c2) : null;
        const wp = pw ? m2Point(pw, pv) : [pv[0], pv[1]];
        pts.push(wp);
      }
    }
    if (pts.length >= 2) {
      out += `<polyline points="${pts.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="#ffb266" stroke-width="1.35" stroke-dasharray="5 4" opacity="0.9"/>`;
    }
    const pmNow = parent ? worldMatrix2D(parent, app.time, ctx) : null;
    for (let ki = 0; ki < keys.length; ki++) {
      const k = keys[ki];
      const kw = pmNow ? m2Point(pmNow, k.v) : [k.v[0], k.v[1]];
      const hasIn = pmNow ? m2Point(pmNow, [k.v[0] + (k.sIn?.[0] || 0), k.v[1] + (k.sIn?.[1] || 0)]) : [k.v[0] + (k.sIn?.[0] || 0), k.v[1] + (k.sIn?.[1] || 0)];
      const hasOut = pmNow ? m2Point(pmNow, [k.v[0] + (k.sOut?.[0] || 0), k.v[1] + (k.sOut?.[1] || 0)]) : [k.v[0] + (k.sOut?.[0] || 0), k.v[1] + (k.sOut?.[1] || 0)];
      if (k.spatial === 'smooth' || k.spatial === 'corner') {
        if (Math.hypot(k.sOut?.[0] || 0, k.sOut?.[1] || 0) > 1e-4) {
          out += `<line x1="${kw[0]}" y1="${kw[1]}" x2="${hasOut[0]}" y2="${hasOut[1]}" stroke="#ffb266" stroke-width="1" opacity="0.7"/><circle cx="${hasOut[0]}" cy="${hasOut[1]}" r="${3.4 * uiPx}" fill="#1a120b" stroke="#ffb266" stroke-width="1.2"/>`;
          hits.push({ type: 'motionHandle', layerId: layer.id, key: k, side: 'out', x: hasOut[0], y: hasOut[1] });
        }
        if (Math.hypot(k.sIn?.[0] || 0, k.sIn?.[1] || 0) > 1e-4) {
          out += `<line x1="${kw[0]}" y1="${kw[1]}" x2="${hasIn[0]}" y2="${hasIn[1]}" stroke="#ffb266" stroke-width="1" opacity="0.7"/><circle cx="${hasIn[0]}" cy="${hasIn[1]}" r="${3.4 * uiPx}" fill="#1a120b" stroke="#ffb266" stroke-width="1.2"/>`;
          hits.push({ type: 'motionHandle', layerId: layer.id, key: k, side: 'in', x: hasIn[0], y: hasIn[1] });
        }
      }
      const selKey = app.curveSelKey === k;
      out += `<rect x="${kw[0] - 4.5 * uiPx}" y="${kw[1] - 4.5 * uiPx}" width="${9 * uiPx}" height="${9 * uiPx}" transform="rotate(45 ${kw[0]} ${kw[1]})" fill="${selKey ? '#fff3e2' : '#ffb266'}" stroke="#3a1a08" stroke-width="1"/>`;
      hits.push({ type: 'motionKey', layerId: layer.id, key: k, x: kw[0], y: kw[1] });
    }
  }

  // ---------- selected layer boxes / 3D axes / pins ----------
  if (primary && primary.masks && primary.masks.length && !['geometry', 'particles', 'camera', 'light', 'audio'].includes(primary.type)) {
    for (let mi = 0; mi < primary.masks.length; mi++) {
      const mask = primary.masks[mi];
      if (!mask || mask.enabled === false) continue;
      try {
        const mInfo = app.renderer._maskLoops(mask, app.time, ctx, comp, primary);
        const loops = mInfo.loops || [];
        const mcol = mInfo.inverted ? '#ff9f6e' : '#7fe0dc';
        out += `<g opacity="0.82" data-mask-outline="${mi}">`;
        for (const lp of loops) {
          const pts = lp.pts || lp;
          if (pts.length >= 2) out += `<polyline points="${pts.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="${mcol}" stroke-width="1.05" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`;
        }
        if (mInfo.feather > 0.3) {
          for (const lp of loops) {
            const pts = lp.pts || lp;
            if (pts.length >= 2) out += `<polyline points="${pts.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="${mcol}" stroke-width="${Math.min(14, mInfo.feather * 0.55)}" opacity="0.1" vector-effect="non-scaling-stroke"/>`;
          }
        }
        out += `<text x="${loops[0] ? (loops[0].pts || loops[0])[0][0] + 8 * uiPx : 0}" y="${loops[0] ? (loops[0].pts || loops[0])[0][1] - 7 * uiPx : 0}" fill="${mcol}" font-size="${9.5 * uiPx}" font-family="Microsoft YaHei, sans-serif">蒙版 ${mi + 1}</text>`;
        out += `</g>`;
        if (mask.type === 'path') {
          let raw = mask.path;
          if (raw && typeof raw === 'object' && Array.isArray(raw.keys)) raw = evaluateProp(raw, app.time, ctx, { layer: primary, comp });
          let pts = [];
          if (Array.isArray(raw)) pts = raw;
          else if (raw && raw.points) pts = raw.points;
          const mpos = app.evalProp(mask.position, { layer: primary, comp }) || [0, 0];
          const selIdx = app._maskSel && app._maskSel.maskIndex === mi ? app._maskSel.index : -1;
          for (let j = 0; j < pts.length; j++) {
            const pt = pts[j];
            const px = (Array.isArray(pt) ? pt[0] : pt.x) + (mpos[0] || 0);
            const py = (Array.isArray(pt) ? pt[1] : pt.y) + (mpos[1] || 0);
            const active = j === selIdx;
            out += `<circle cx="${px}" cy="${py}" r="${(active ? 6.5 : 5) * uiPx}" fill="${active ? '#fff3e2' : '#123238'}" stroke="${mcol}" stroke-width="1.5"/>`;
            hits.push({ type: 'maskPoint', layerId: primary.id, maskIndex: mi, index: j, x: px, y: py });
          }
        }
      } catch (e) { /* skip mask overlay */ }
    }
  }

  for (const layer of selected) {
    const isPrimary = layer === primary;
    if (layer.type === 'geometry') {
      const solid = info.solids?.find((s) => s.layerId === layer.id);
      const selCol = '#ffb266';
      if (solid && isActiveAt(layer, app.time)) {
        const b = solid.mesh.bounds;
        const cs = [];
        for (const z of [b.min[2], b.max[2]]) for (const y of [b.min[1], b.max[1]]) for (const x of [b.min[0], b.max[0]]) {
          const w = m4.transformPoint(solid.model, [x, y, z]);
          cs.push(project2(app, info, w));
        }
        if (cs.some((c) => c.visible)) {
          const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
          out += `<g opacity="${isPrimary ? 0.95 : 0.55}">`;
          for (const [a, b2] of edges) out += `<line x1="${cs[a].x}" y1="${cs[a].y}" x2="${cs[b2].x}" y2="${cs[b2].y}" stroke="${selCol}" stroke-width="1.05" vector-effect="non-scaling-stroke" ${isPrimary ? '' : 'stroke-dasharray="4 4"'}/>`;
          out += `</g>`;
        }
        // 3D axes at local origin
        const o = project2(app, info, m4.transformPoint(solid.model, [0, 0, 0]));
        const axes = [
          { v: [1, 0, 0], c: '#ff6b6b', n: 'X' }, { v: [0, 1, 0], c: '#8fd67c', n: 'Y' }, { v: [0, 0, 1], c: '#6aa9ff', n: 'Z' },
        ];
        const len = 1.0;
        if (o.visible) {
          for (const ax of axes) {
            const e = project2(app, info, m4.transformPoint(solid.model, [ax.v[0] * len, ax.v[1] * len, ax.v[2] * len]));
            if (!e.visible) continue;
            out += `<line x1="${o.x}" y1="${o.y}" x2="${e.x}" y2="${e.y}" stroke="${ax.c}" stroke-width="2" opacity="0.95" vector-effect="non-scaling-stroke"/>`;
            out += `<circle cx="${e.x}" cy="${e.y}" r="${3.2 * uiPx}" fill="${ax.c}"/>`;
            out += `<text x="${e.x + 5 * uiPx}" y="${e.y - 4 * uiPx}" fill="${ax.c}" font-size="${10 * uiPx}" font-weight="700" font-family="Cascadia Code, monospace">${ax.n}</text>`;
            hits.push({ type: 'axis3d', layerId: layer.id, axis: ax.n, x: e.x, y: e.y });
          }
          out += `<circle cx="${o.x}" cy="${o.y}" r="${4 * uiPx}" fill="none" stroke="#fff2df" stroke-width="1.2"/>`;
        }
        // pins
        for (const pin of layer.pins || []) {
          if (pin.enabled === false) continue;
          try {
            const ppos = app.evalProp(pin.position, { layer, comp }) || [0, 0, 0];
            const prad = Number(app.evalProp(pin.radius, { layer, comp })) || 1;
            const pw = m4.transformPoint(solid.model, ppos);
            const pp = project2(app, info, pw);
            if (!pp.visible) continue;
            const pr = project2(app, info, m4.transformPoint(solid.model, [ppos[0] + prad, ppos[1], ppos[2]]));
            const rpx = Math.hypot(pr.x - pp.x, pr.y - pp.y);
            out += `<g opacity="0.92">
              <circle cx="${pp.x}" cy="${pp.y}" r="${rpx.toFixed(1)}" fill="rgba(180,140,255,0.05)" stroke="#b48cff" stroke-width="1" stroke-dasharray="4 4"/>
              <circle cx="${pp.x}" cy="${pp.y}" r="${6 * uiPx}" fill="rgba(34,22,54,0.85)" stroke="#c9a8ff" stroke-width="1.6"/>
              <path d="M ${pp.x - 3 * uiPx} ${pp.y} H ${pp.x + 3 * uiPx} M ${pp.x} ${pp.y - 3 * uiPx} V ${pp.y + 3 * uiPx}" stroke="#e6d4ff" stroke-width="1.1"/>
              <text x="${pp.x + 9 * uiPx}" y="${pp.y - 8 * uiPx}" fill="#cfaefc" font-size="${10 * uiPx}" font-family="Microsoft YaHei, sans-serif">${esc(pin.name)}</text>
            </g>`;
            hits.push({ type: 'pin', layerId: layer.id, pin, x: pp.x, y: pp.y });
          } catch (e) { /* skip */ }
        }
      } else {
        // inactive/hidden geometry: anchor cross only
        const w = layerWorldAnchor(layer, app.time, ctx);
        const pp = project2(app, info, w);
        if (pp.visible) {
          out += `<g opacity="0.55"><circle cx="${pp.x}" cy="${pp.y}" r="${8 * uiPx}" fill="none" stroke="${selCol}" stroke-dasharray="3 3"/><path d="M ${pp.x - 10 * uiPx} ${pp.y} H ${pp.x + 10 * uiPx} M ${pp.x} ${pp.y - 10 * uiPx} V ${pp.y + 10 * uiPx}" stroke="${selCol}" stroke-width="1"/></g>`;
        }
      }
      continue;
    }
    if (layer.type === 'camera' || layer.type === 'light') continue;
    if (layer.type === 'particles') {
      const w = layerWorldAnchor(layer, app.time, ctx);
      const pp = project2(app, info, w);
      if (pp.visible) {
        out += `<g opacity="${isPrimary ? 0.95 : 0.6}"><circle cx="${pp.x}" cy="${pp.y}" r="${11 * uiPx}" fill="rgba(255,110,110,0.08)" stroke="#ff8f8f" stroke-width="1.1" stroke-dasharray="4 3"/><path d="M ${pp.x} ${pp.y - 15 * uiPx} l ${3.5 * uiPx} ${8 * uiPx} ${8 * uiPx} ${1.5 * uiPx} -6 * uiPx 6 * uiPx" fill="none" stroke="#ff8f8f" stroke-width="1.2"/><text x="${pp.x + 13 * uiPx}" y="${pp.y - 10 * uiPx}" fill="#ffaaaa" font-size="${10 * uiPx}" font-family="Microsoft YaHei, sans-serif">粒子发射域</text></g>`;
      }
      continue;
    }
    if (layer.type === 'null') {
      if (layer.threeD) {
        const w = layerWorldAnchor(layer, app.time, ctx);
        const pp = project2(app, info, w);
        if (pp.visible) {
          out += `<g opacity="0.95" stroke="#c7cedf" stroke-width="1.2"><circle cx="${pp.x}" cy="${pp.y}" r="${7 * uiPx}" fill="rgba(15,18,24,0.6)"/><path d="M ${pp.x - 13 * uiPx} ${pp.y} H ${pp.x + 13 * uiPx} M ${pp.x} ${pp.y - 13 * uiPx} V ${pp.y + 13 * uiPx}"/><text x="${pp.x + 13 * uiPx}" y="${pp.y - 10 * uiPx}" fill="#c7cedf" font-size="${10 * uiPx}" font-family="Microsoft YaHei, sans-serif">${esc(layer.name)}</text></g>`;
        }
      } else {
        const box = compute2DBox(app, layer, app.time, ctx, info, uiPx);
        out += `<g opacity="${isPrimary ? 0.9 : 0.55}" stroke="#c7cedf" stroke-width="1" fill="none"><circle cx="${box.anchor[0]}" cy="${box.anchor[1]}" r="${7 * uiPx}"/><path d="M ${box.anchor[0] - 13 * uiPx} ${box.anchor[1]} H ${box.anchor[0] + 13 * uiPx} M ${box.anchor[0]} ${box.anchor[1] - 13 * uiPx} V ${box.anchor[1] + 13 * uiPx}"/></g>`;
      }
      continue;
    }
    // 2D layers
    if (!isActiveAt(layer, app.time) && !isPrimary) continue;
    const box = compute2DBox(app, layer, app.time, ctx, info, uiPx);
    const active = isActiveAt(layer, app.time);
    const selCol = layer.type === 'precomp' ? '#c79bff' : '#ffb266';
    const op = active ? (isPrimary ? 0.96 : 0.55) : 0.35;
    out += `<g opacity="${op}">`;
    out += `<polygon points="${box.corners.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="${selCol}" stroke-width="${isPrimary ? 1.4 : 1}" ${isPrimary ? '' : 'stroke-dasharray="5 4"'} vector-effect="non-scaling-stroke"/>`;
    if (isPrimary && active) {
      out += `<line x1="${box.handles.n[0]}" y1="${box.handles.n[1]}" x2="${box.rot[0]}" y2="${box.rot[1]}" stroke="${selCol}" stroke-width="1" opacity="0.8"/>`;
      out += `<circle cx="${box.rot[0]}" cy="${box.rot[1]}" r="${5 * uiPx}" fill="#1b120b" stroke="${selCol}" stroke-width="1.6"/>`;
      for (const role of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
        const h = box.handles[role];
        if (!h) continue;
        out += `<rect x="${h[0] - 4 * uiPx}" y="${h[1] - 4 * uiPx}" width="${8 * uiPx}" height="${8 * uiPx}" fill="#16100b" stroke="${selCol}" stroke-width="1.4"/>`;
      }
      // anchor cross
      const ax = box.anchor[0], ay = box.anchor[1];
      out += `<g stroke="#ffe5c8" stroke-width="1.5"><circle cx="${ax}" cy="${ay}" r="${7 * uiPx}" fill="rgba(30,17,8,0.45)"/><path d="M ${ax - 11 * uiPx} ${ay} H ${ax + 11 * uiPx} M ${ax} ${ay - 11 * uiPx} V ${ay + 11 * uiPx}"/><circle cx="${ax}" cy="${ay}" r="${2 * uiPx}" fill="#ffe5c8" stroke="none"/></g>`;
      out += `<text x="${ax + 10 * uiPx}" y="${ay + 18 * uiPx}" fill="#ffd9b3" font-size="${9.5 * uiPx}" font-family="Microsoft YaHei, sans-serif">锚点</text>`;
    }
    out += `</g>`;
    if (isPrimary && !active) {
      out += `<text x="${box.center[0]}" y="${box.center[1] - 12 * uiPx}" text-anchor="middle" fill="rgba(255,210,170,0.55)" font-size="${10 * uiPx}" font-family="Microsoft YaHei, sans-serif">当前时刻不在入出点范围内</text>`;
    }
    if (isPrimary && active) {
      hits.push({ type: 'rotate', layerId: layer.id, x: box.rot[0], y: box.rot[1] });
      for (const role of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
        const h = box.handles[role]; if (h) hits.push({ type: 'scale', role, layerId: layer.id, x: h[0], y: h[1] });
      }
      hits.push({ type: 'anchor', layerId: layer.id, x: box.anchor[0], y: box.anchor[1], layer });
    }
  }

  // ---------- path edit mode ----------
  if (app.pathEditMode && primary && primary.type === 'shape' && primary.shape?.kind === 'path') {
    const W = worldMatrix2D(primary, app.time, ctx);
    const pts = primary.shape.path?.points || [];
    const closed = primary.shape.path?.closed !== false;
    out += `<g>`; let firstW = null, prevW = null;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (pt.out && (Math.abs(pt.out[0]) + Math.abs(pt.out[1]) > 1e-4)) {
        const hw = m2Point(W, [pt.x + pt.out[0], pt.y + pt.out[1]]);
        const pw = m2Point(W, [pt.x, pt.y]);
        out += `<line x1="${pw[0]}" y1="${pw[1]}" x2="${hw[0]}" y2="${hw[1]}" stroke="#57c7c2" stroke-width="1" opacity="0.7"/><circle cx="${hw[0]}" cy="${hw[1]}" r="${3.5 * uiPx}" fill="#0d1417" stroke="#57c7c2" stroke-width="1.2"/>`;
        hits.push({ type: 'pathHandle', index: i, side: 'out', layerId: primary.id, x: hw[0], y: hw[1] });
      }
      if (pt.in && (Math.abs(pt.in[0]) + Math.abs(pt.in[1]) > 1e-4)) {
        const hw = m2Point(W, [pt.x + pt.in[0], pt.y + pt.in[1]]);
        const pw = m2Point(W, [pt.x, pt.y]);
        out += `<line x1="${pw[0]}" y1="${pw[1]}" x2="${hw[0]}" y2="${hw[1]}" stroke="#57c7c2" stroke-width="1" opacity="0.7"/><circle cx="${hw[0]}" cy="${hw[1]}" r="${3.5 * uiPx}" fill="#0d1417" stroke="#57c7c2" stroke-width="1.2"/>`;
        hits.push({ type: 'pathHandle', index: i, side: 'in', layerId: primary.id, x: hw[0], y: hw[1] });
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const pw = m2Point(W, [pt.x, pt.y]);
      out += `<rect x="${pw[0] - 5 * uiPx}" y="${pw[1] - 5 * uiPx}" width="${10 * uiPx}" height="${10 * uiPx}" fill="${i === (app._pathSelIdx ?? -1) ? '#fff3e2' : '#57c7c2'}" stroke="#08201f" stroke-width="1.2"/>`;
      hits.push({ type: 'pathPoint', index: i, layerId: primary.id, x: pw[0], y: pw[1] });
    }
    out += `</g>`;
  }

  // ---------- pen preview ----------
  if (app.tool === 'pen' && app.penPoints.length) {
    const pts = app.penPoints.map((p) => [p.x, p.y]);
    const preview = app.penPreview ? [...pts, [app.penPreview.x, app.penPreview.y]] : pts;
    if (preview.length >= 2) out += `<polyline points="${preview.map((p) => P(p[0], p[1])).join(' ')}" fill="none" stroke="#ffb266" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    for (const p of pts) out += `<rect x="${p.x - 4 * uiPx}" y="${p.y - 4 * uiPx}" width="${8 * uiPx}" height="${8 * uiPx}" fill="#ffb266" stroke="#2a1306" stroke-width="1"/>`;
  }

  // ---------- shape tool preview ----------
  if (app.dragState?.previewRect) {
    const r = app.dragState.previewRect;
    const x = Math.min(r.x0, r.x1), y = Math.min(r.y0, r.y1), w = Math.abs(r.x1 - r.x0), h = Math.abs(r.y1 - r.y0);
    if (app.dragState.kind === 'ellipse') {
      out += `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="rgba(255,138,61,0.14)" stroke="#ffb266" stroke-width="1.4" stroke-dasharray="6 4"/>`;
    } else {
      out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${6 * uiPx}" fill="rgba(255,138,61,0.14)" stroke="#ffb266" stroke-width="1.4" stroke-dasharray="6 4"/>`;
    }
    out += `<text x="${x + 6 * uiPx}" y="${y - 6 * uiPx}" fill="#ffd8b5" font-size="${10 * uiPx}" font-family="Cascadia Code, monospace">${Math.round(w)} × ${Math.round(h)}</text>`;
  }

  svg.innerHTML = out;
  app._overlayHits = hits;
}

// ---------------- interactions ----------------
function pick2D(app, cp, ctx) {
  const comp = app.comp;
  const layers = comp.layers || [];
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer.enabled) continue;
    if (layer.type === 'geometry' || layer.type === 'camera' || layer.type === 'light' || layer.type === 'null' ||
      layer.type === 'particles' || layer.type === 'adjustment' || layer.type === 'precomp' || layer.type === 'audio') continue;
    if (!isActiveAt(layer, app.time)) continue;
    if (layer.locked) continue;
    let b;
    try { b = layerLocalBounds(app, layer, app.time, ctx); } catch (e) { continue; }
    const W = worldMatrix2D(layer, app.time, ctx);
    const local = m2Point(m2Invert(W), [cp.x, cp.y]);
    const pad = 4 / canvasScale(app);
    if (local[0] >= b.x0 - pad && local[0] <= b.x1 + pad && local[1] >= b.y0 - pad && local[1] <= b.y1 + pad) return layer;
  }
  return null;
}

function beginMoveDrag(app, e, cp) {
  const comp = app.comp, ctx = app.uiContext(app.time);
  const layers = app.selectedLayers().filter((l) => !l.locked);
  if (!layers.length) return;
  const info = ensureInfo(app);
  const start = { x: cp.x, y: cp.y }, startC = e.clientX;
  let started = false;
  const orig = layers.map((layer) => ({
    layer,
    pos: app.evalProp(layer.transform.position, { layer, comp }).slice(),
  }));
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - start.x, now.y - start.y) * canvasScale(app) < 3) return;
    if (!started) { started = true; app.beginTx(); }
    const dx = now.x - start.x, dy = now.y - start.y;
    const ctx2 = createEvalContext(comp, app.time);
    for (const item of orig) {
      const layer = item.layer;
      if (layer.threeD) {
        const cam = info.cam;
        const wpos = layerWorldAnchor(layer, app.time, ctx2);
        const vp = m4.transformPoint(cam.view, wpos);
        const depth = Math.max(0.25, -vp[2]);
        const wpp = (2 * depth * Math.tan(deg2rad(cam.fov / 2))) / comp.height;
        const cr = [cam.view[0], cam.view[4], cam.view[8]], cu = [cam.view[1], cam.view[5], cam.view[9]];
        const wd = [cr[0] * dx * wpp - cu[0] * dy * wpp, cr[1] * dx * wpp - cu[1] * dy * wpp, cr[2] * dx * wpp - cu[2] * dy * wpp];
        const parent = layerParent(layer, comp);
        let d = wd;
        if (parent) {
          const pw = worldMatrix3D(parent, app.time, ctx2);
          const inv = m4.invert(pw);
          d = m4.transformDir(inv, wd);
        }
        const np = [item.pos[0] + d[0], item.pos[1] + d[1], item.pos[2] + d[2]];
        setPropAtTime(layer.transform.position, app.time, np);
      } else {
        const parent = layerParent(layer, comp);
        let d = [dx, dy];
        if (parent) d = m2Dir(m2Invert(worldMatrix2D(parent, app.time, ctx2)), [dx, dy]);
        const np = [item.pos[0] + d[0], item.pos[1] + d[1], item.pos[2] ?? 0];
        setPropAtTime(layer.transform.position, app.time, np);
      }
    }
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) {
      app.endTx();
      app.refreshAll();
      app.renderNow();
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginAxis3DDrag(app, e, cp, hit) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const info = ensureInfo(app);
  const ctx = createEvalContext(comp, t);
  const model = worldMatrix3D(layer, t, ctx);
  const ai = hit.axis === 'X' ? 0 : hit.axis === 'Y' ? 1 : 2;
  const idx = ai * 4;
  let wdir = [model[idx], model[idx + 1], model[idx + 2]];
  const wl = Math.hypot(wdir[0], wdir[1], wdir[2]) || 1;
  wdir = [wdir[0] / wl, wdir[1] / wl, wdir[2] / wl];
  const origin = m4.transformPoint(model, [0, 0, 0]);
  const p1 = project2(app, info, origin);
  const p2 = project2(app, info, [origin[0] + wdir[0], origin[1] + wdir[1], origin[2] + wdir[2]]);
  const vx = p2.x - p1.x, vy = p2.y - p1.y;
  const vv = vx * vx + vy * vy;
  if (!(vv > 1e-6)) return;
  const parent = layerParent(layer, comp);
  const pm = parent ? worldMatrix3D(parent, t, ctx) : null;
  const pmInv = pm ? m4.invert(pm) : null;
  const origLong = [layer.transform.position.value?.[0] ?? 0, layer.transform.position.value?.[1] ?? 0, layer.transform.position.value?.[2] ?? 0];
  const orig = (app.evalProp(layer.transform.position, { layer, comp }, t) || [0, 0, 0]).slice();
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    const dx = now.x - cp.x, dy = now.y - cp.y;
    if (!started && Math.hypot(dx, dy) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const sWorld = (dx * vx + dy * vy) / vv;
    const wd = [wdir[0] * sWorld, wdir[1] * sWorld, wdir[2] * sWorld];
    const ld = pmInv ? m4.transformDir(pmInv, wd) : wd;
    setPropAtTime(layer.transform.position, t, [orig[0] + ld[0], orig[1] + ld[1], orig[2] + ld[2]]);
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginFieldDrag(app, e, cp, hit) {
  const comp = app.comp;
  const field = (comp.fields || []).find((f) => f.id === hit.id);
  if (!field || !field.position) return;
  const t = app.time;
  const info = ensureInfo(app);
  const cam = info.cam;
  const orig = (app.evalProp(field.position, { field, comp }, t) || [0, 0, 0]).slice();
  const vp = m4.transformPoint(cam.view, orig);
  const depth = Math.max(0.25, -vp[2]);
  const wpp = (2 * depth * Math.tan(deg2rad(cam.fov / 2))) / comp.height;
  const cr = [cam.view[0], cam.view[4], cam.view[8]], cu = [cam.view[1], cam.view[5], cam.view[9]];
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const dx = now.x - cp.x, dy = now.y - cp.y;
    const wd = [cr[0] * dx * wpp - cu[0] * dy * wpp, cr[1] * dx * wpp - cu[1] * dy * wpp, cr[2] * dx * wpp - cu[2] * dy * wpp];
    setPropAtTime(field.position, t, [orig[0] + wd[0], orig[1] + wd[1], orig[2] + wd[2]]);
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginScaleDrag(app, e, cp, hit, uiPx) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const ctx = createEvalContext(comp, t);
  const tv = evalTransform(layer, t, ctx);
  const W0 = layer.threeD ? worldMatrix3D(layer, t, ctx) : null;
  const inv0 = layer.threeD ? m4.invert(W0) : m2Invert(worldMatrix2D(layer, t, ctx));
  const anchor = tv.anchor;
  const toLocal = (p) => {
    if (layer.threeD) { const r = m4.transformPoint(inv0, [p.x, p.y, 0]); return [r[0], r[1], r[2]]; }
    return m2Point(inv0, [p.x, p.y]);
  };
  const ls = toLocal(cp);
  let started = false;
  const origScale = tv.scale.slice();
  const anchorComp = layer.threeD
    ? (() => { const p = project2(app, ensureInfo(app), layerWorldAnchor(layer, t, ctx)); return p; })()
    : m2Point(worldMatrix2D(layer, t, ctx), anchor);
  const startDist = Math.hypot(cp.x - anchorComp.x, cp.y - anchorComp.y) || 1;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    if (layer.threeD) {
      const curDist = Math.hypot(now.x - anchorComp.x, now.y - anchorComp.y);
      const f = clamp(curDist / startDist, 0.05, 8);
      setPropAtTime(layer.transform.scale, t, [origScale[0] * f, origScale[1] * f, (origScale[2] ?? 100) * f]);
    } else {
      const lc = m2Point(inv0, [now.x, now.y]);
      const da = [anchor[0], anchor[1]];
      const ds = [ls[0] - da[0], ls[1] - da[1]];
      const dc = [lc[0] - da[0], lc[1] - da[1]];
      let fx = 1, fy = 1;
      const role = hit.role;
      if (role.includes('e')) fx = Math.abs(ds[0]) > 1e-4 ? dc[0] / ds[0] : 1;
      if (role.includes('w')) fx = Math.abs(ds[0]) > 1e-4 ? dc[0] / ds[0] : 1;
      if (role.includes('s')) fy = Math.abs(ds[1]) > 1e-4 ? dc[1] / ds[1] : 1;
      if (role.includes('n')) fy = Math.abs(ds[1]) > 1e-4 ? dc[1] / ds[1] : 1;
      if (e.shiftKey && role.length === 2) { const f = (Math.abs(fx) + Math.abs(fy)) / 2; fx = Math.sign(fx || 1) * f; fy = Math.sign(fy || 1) * f; }
      fx = clamp(fx, 0.02, 20); fy = clamp(fy, 0.02, 20);
      setPropAtTime(layer.transform.scale, t, [origScale[0] * fx, origScale[1] * fy, origScale[2] ?? 100]);
    }
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginRotateDrag(app, e, cp, layerId) {
  const layer = app.layerById(layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const ctx = createEvalContext(comp, t);
  const tv = evalTransform(layer, t, ctx);
  let anchorC;
  if (layer.threeD) anchorC = project2(app, ensureInfo(app), layerWorldAnchor(layer, t, ctx));
  else anchorC = m2Point(worldMatrix2D(layer, t, ctx), tv.anchor);
  const a0 = Math.atan2(cp.y - anchorC.y, cp.x - anchorC.x);
  const r0 = tv.rotation || 0;
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const a1 = Math.atan2(now.y - anchorC.y, now.x - anchorC.x);
    let d = rad2deg(a1 - a0);
    if (e.shiftKey) d = Math.round(d / 15) * 15;
    // 父级旋转：世界旋转增量近似直接加到本地旋转
    setPropAtTime(layer.transform.rotation, t, r0 + d);
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginAnchorDrag(app, e, cp, layerId) {
  const layer = app.layerById(layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const ctx = createEvalContext(comp, t);
    let local;
    if (layer.threeD) {
      const info = ensureInfo(app);
      const cam = info.cam;
      const wpos = layerWorldAnchor(layer, t, ctx);
      const vp = m4.transformPoint(cam.view, wpos);
      const depth = Math.max(0.25, -vp[2]);
      const wpp = (2 * depth * Math.tan(deg2rad(cam.fov / 2))) / comp.height;
      const cr = [cam.view[0], cam.view[4], cam.view[8]], cu = [cam.view[1], cam.view[5], cam.view[9]];
      const cur = [layerWorldAnchor(layer, t, ctx)];
      const tdrag = [cr[0] * (now.x - cp.x) * wpp - cu[0] * (now.y - cp.y) * wpp, cr[1] * (now.x - cp.x) * wpp - cu[1] * (now.y - cp.y) * wpp, cr[2] * (now.x - cp.x) * wpp - cu[2] * (now.y - cp.y) * wpp];
      const W = worldMatrix3D(layer, t, ctx);
      const inv = m4.invert(W);
      const dloc = m4.transformDir(inv, tdrag);
      const tv = evalTransform(layer, t, ctx);
      local = [tv.anchor[0] + dloc[0], tv.anchor[1] + dloc[1], (tv.anchor[2] ?? 0) + dloc[2]];
    } else {
      const W = worldMatrix2D(layer, t, ctx);
      local = m2Point(m2Invert(W), [now.x, now.y]);
    }
    moveAnchorKeepWorld(layer, local, t, ctx);
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginPinDrag(app, e, cp, hit) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const pin = layer.pins?.[layer.pins.indexOf(hit.pin)];
  if (!pin) return;
  const comp = app.comp, t = app.time;
  const info = ensureInfo(app);
  const solid = info.solids?.find((s) => s.layerId === layer.id);
  if (!solid) return;
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const cam = info.cam;
    const pw = m4.transformPoint(solid.model, app.evalProp(pin.position, { layer, comp }, t));
    const vp = m4.transformPoint(cam.view, pw);
    const depth = Math.max(0.25, -vp[2]);
    const wpp = (2 * depth * Math.tan(deg2rad(cam.fov / 2))) / comp.height;
    const cr = [cam.view[0], cam.view[4], cam.view[8]], cu = [cam.view[1], cam.view[5], cam.view[9]];
    const wd = [cr[0] * (now.x - cp.x) * wpp - cu[0] * (now.y - cp.y) * wpp, cr[1] * (now.x - cp.x) * wpp - cu[1] * (now.y - cp.y) * wpp, cr[2] * (now.x - cp.x) * wpp - cu[2] * (now.y - cp.y) * wpp];
    const inv = m4.invert(solid.model);
    const dloc = m4.transformDir(inv, wd);
    const orig = app.evalProp(pin.position, { layer, comp }, t);
    setPropAtTime(pin.position, t, [orig[0] + dloc[0], orig[1] + dloc[1], (orig[2] ?? 0) + dloc[2]]);
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginMotionDrag(app, e, cp, hit, isHandle) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const ctx = createEvalContext(comp, t);
  const parent = layerParent(layer, comp);
  const pm = parent ? worldMatrix2D(parent, t, ctx) : null;
  const pmInv = pm ? m2Invert(pm) : null;
  let started = false;
  if (isHandle) {
    const key = hit.key, side = hit.side;
    const orig = key[side === 'out' ? 'sOut' : 'sIn'] ? key[side === 'out' ? 'sOut' : 'sIn'].slice() : [0, 0];
    const move = (ev) => {
      const now = eventToComp(app, ev);
      if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
      if (!started) { started = true; app.beginTx(); }
      const wd = [now.x - cp.x, now.y - cp.y];
      const ld = pm ? m2Dir(pmInv, wd) : wd;
      const nv = [orig[0] + ld[0], orig[1] + ld[1]];
      if (key.spatial !== 'smooth' && key.spatial !== 'corner') key.spatial = 'smooth';
      if (side === 'out') key.sOut = nv; else key.sIn = nv;
      app.liveEdit({ structure: false });
      app.syncTimeUI();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  } else {
    const key = hit.key;
    const orig = key.v.slice();
    const move = (ev) => {
      const now = eventToComp(app, ev);
      if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
      if (!started) { started = true; app.beginTx(); }
      const lp = pm ? m2Point(pmInv, [now.x, now.y]) : [now.x, now.y];
      key.v = [lp[0], lp[1], orig[2] ?? 0];
      app.liveEdit({ structure: false });
      app.syncTimeUI();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}

function beginMotion3DDrag(app, e, cp, hit, isHandle) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const info = ensureInfo(app);
  const cam = info.cam;
  const ctx = createEvalContext(comp, t);
  const parent = layerParent(layer, comp);
  const pm = parent ? worldMatrix3D(parent, t, ctx) : null;
  const pmInv = pm ? m4.invert(pm) : null;
  const key = hit.key;
  const side = hit.side || 'out';
  let orig, localPos;
  if (isHandle) {
    orig = (side === 'out' ? key.sOut : key.sIn) ? (side === 'out' ? key.sOut : key.sIn).slice() : [0, 0, 0];
    localPos = [key.v[0] + (orig[0] || 0), key.v[1] + (orig[1] || 0), (key.v[2] ?? 0) + (orig[2] || 0)];
  } else {
    orig = [key.v[0], key.v[1], key.v[2] ?? 0];
    localPos = orig.slice();
  }
  const worldPos = pm ? m4.transformPoint(pm, localPos) : localPos;
  const vp = m4.transformPoint(cam.view, worldPos);
  const depth = Math.max(0.25, -vp[2]);
  const wpp = (2 * depth * Math.tan(deg2rad(cam.fov / 2))) / comp.height;
  const cr = [cam.view[0], cam.view[4], cam.view[8]], cu = [cam.view[1], cam.view[5], cam.view[9]];
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const dx = now.x - cp.x, dy = now.y - cp.y;
    const wd = [cr[0] * dx * wpp - cu[0] * dy * wpp, cr[1] * dx * wpp - cu[1] * dy * wpp, cr[2] * dx * wpp - cu[2] * dy * wpp];
    const ld = pmInv ? m4.transformDir(pmInv, wd) : wd;
    if (isHandle) {
      if (key.spatial !== 'smooth' && key.spatial !== 'corner') key.spatial = 'corner';
      const nv = [orig[0] + ld[0], orig[1] + ld[1], orig[2] + ld[2]];
      if (side === 'out') key.sOut = nv; else key.sIn = nv;
    } else {
      key.v = [orig[0] + ld[0], orig[1] + ld[1], orig[2] + ld[2]];
      layer.transform.position.spatial = true;
    }
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginMaskPointDrag(app, e, cp, hit) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const m = (layer.masks || [])[hit.maskIndex];
  if (!m) return;
  const comp = app.comp, t = app.time;
  const ctx = createEvalContext(comp, t);
  const rawProp = m.path;
  const isP = !!(rawProp && typeof rawProp === 'object' && !Array.isArray(rawProp) && Array.isArray(rawProp.keys));
  const rawVal = isP ? evaluateProp(rawProp, t, ctx, { layer, comp }) : rawProp;
  const srcPts = Array.isArray(rawVal) ? rawVal : (rawVal && rawVal.points ? rawVal.points : []);
  if (!srcPts.length) return;
  const pts = srcPts.map((p) => (Array.isArray(p) ? [p[0], p[1]] : { ...p }));
  let started = false;
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const dx = now.x - cp.x, dy = now.y - cp.y;
    const idx = Math.min(pts.length - 1, Math.max(0, hit.index));
    const pt = pts[idx];
    if (Array.isArray(pt)) { pt[0] += dx; pt[1] += dy; }
    else { pt.x += dx; pt.y += dy; }
    const newVal = pts.map((p) => (Array.isArray(p) ? [p[0], p[1]] : { ...p }));
    if (isP) {
      if ((rawProp.keys || []).length > 0) setPropAtTime(rawProp, t, newVal);
      else rawProp.value = newVal;
    } else {
      m.path = newVal;
    }
    app._maskSel = { maskIndex: hit.maskIndex, index: idx };
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function beginPathDrag(app, e, cp, hit, isHandle) {
  const layer = app.layerById(hit.layerId);
  if (!layer || layer.locked) return;
  const comp = app.comp, t = app.time;
  const pt = layer.shape.path.points[hit.index];
  if (!pt) return;
  const ctx = createEvalContext(comp, t);
  const W = worldMatrix2D(layer, t, ctx);
  const inv = m2Invert(W);
  let started = false;
  const origPt = { x: pt.x, y: pt.y, in: (pt.in || [0, 0]).slice(), out: (pt.out || [0, 0]).slice() };
  const move = (ev) => {
    const now = eventToComp(app, ev);
    if (!started && Math.hypot(now.x - cp.x, now.y - cp.y) * canvasScale(app) < 2) return;
    if (!started) { started = true; app.beginTx(); }
    const lp = m2Point(inv, [now.x, now.y]);
    if (isHandle) {
      const h = [lp[0] - pt.x, lp[1] - pt.y];
      if (hit.side === 'out') pt.out = h; else pt.in = h;
    } else {
      pt.x = lp[0]; pt.y = lp[1];
    }
    app.liveEdit({ structure: false });
    app.syncTimeUI();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (started) { app.endTx(); app.refreshAll(); app.renderNow(); }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function finishPen(app, closed = true) {
  let pts = app.penPoints.slice();
  if (pts.length >= 2) {
    const a = pts[pts.length - 1], b = pts[pts.length - 2];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 6 / canvasScale(app)) pts.pop();
  }
  if (pts.length < 2) { app.penPoints = []; app.penPreview = null; app.setTool('select'); drawOverlay(app); return; }
  const beforeSnap = app.snapshot();
  const comp = app.comp;
  const layer = {
    id: uid('layer'), name: closed ? '路径形状' : '开放路径', type: 'shape',
    label: 'orange', enabled: true, locked: false, shy: false, solo: false,
    threeD: false, motionBlur: false, inPoint: 0, outPoint: comp.duration, parentId: null,
    blendMode: 'normal', masks: [], effects: [], trackMatte: { layerId: null, type: 'alpha', invert: false },
    transform: {
      anchor: makePropLocal([0, 0, 0]), position: makePropLocal([0, 0, 0]), scale: makePropLocal([100, 100, 100]),
      rotation: makePropLocal(0), rotationX: makePropLocal(0), rotationY: makePropLocal(0), opacity: makePropLocal(100),
    },
    shape: {
      kind: 'path', width: 200, height: 200, radius: 0, offset: [0, 0],
      path: { closed, points: pts.map((p) => ({ x: p.x, y: p.y, in: [0, 0], out: [0, 0] })) },
      fill: '#ff8a3d', fillEnabled: closed, stroke: '#ffd2a6', strokeEnabled: true, strokeWidth: 3, ops: [],
    },
  };
  app.penPoints = []; app.penPreview = null;
  comp.layers.push(layer);
  app.pushUndoSnapshot(beforeSnap);
  app.selectedLayerIds = [layer.id]; app.selectedNodeId = null; app.selectedFieldId = null;
  app.tool = 'select'; app.pathEditMode = true;
  app._pathSelIdx = 0;
  document.body.dataset.tool = 'select';
  app.refreshAll();
  app.renderNow();
  app.toast('已创建贝塞尔路径；可在画布拖动节点与切线手柄', 'ok');
}
function makePropLocal(v) { return { value: Array.isArray(v) ? v.slice() : v, keys: [], expr: '', exprEnabled: false, spatial: false }; }

export function bindCanvas(app) {
  const canvas = app.canvas;
  if (!canvas) return;

  canvas.addEventListener('pointerdown', (e) => {
    if (app.exportMode || e.button !== 0) return;
    if (app.playing) app.pause(false);
    const { x: cx, y: cy, rect } = eventToComp(app, e);
    const cp = { x: cx, y: cy };
    const scale = canvasScale(app);
    const hitTolC = 11 / scale;
    const comp = app.comp;
    const ctx = createEvalContext(comp, app.time);

    // ---------- pen tool ----------
    if (app.tool === 'pen') {
      e.preventDefault();
      const last = app.penPoints[app.penPoints.length - 1];
      if (!last || Math.hypot(last.x - cp.x, last.y - cp.y) > 5 / scale) app.penPoints.push(cp);
      app.penPreview = null;
      drawOverlay(app);
      return;
    }
    // ---------- rect / ellipse draw ----------
    if (app.tool === 'rect' || app.tool === 'ellipse') {
      e.preventDefault();
      const kind = app.tool;
      app.dragState = { type: 'draw', kind, previewRect: { x0: cp.x, y0: cp.y, x1: cp.x, y1: cp.y } };
      const move = (ev) => {
        const p = eventToComp(app, ev);
        app.dragState.previewRect = { x0: cp.x, y0: cp.y, x1: p.x, y1: p.y };
        drawOverlay(app);
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        const r = app.dragState?.previewRect;
        app.dragState = null;
        if (!r) return;
        const w = Math.abs(r.x1 - r.x0), h = Math.abs(r.y1 - r.y0);
        if (w < 6 || h < 6) { drawOverlay(app); return; }
        const center = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
        const beforeSnap = app.snapshot();
        const layer = {
          id: uid('layer'), name: kind === 'ellipse' ? '椭圆' : '矩形', type: 'shape', label: 'orange',
          enabled: true, locked: false, shy: false, solo: false, threeD: false, motionBlur: false,
          inPoint: 0, outPoint: comp.duration, parentId: null, blendMode: 'normal', masks: [], effects: [],
          trackMatte: { layerId: null, type: 'alpha', invert: false },
          transform: {
            anchor: makePropLocal([0, 0, 0]), position: makePropLocal([center[0], center[1], 0]), scale: makePropLocal([100, 100, 100]),
            rotation: makePropLocal(0), rotationX: makePropLocal(0), rotationY: makePropLocal(0), opacity: makePropLocal(100),
          },
          shape: {
            kind, width: Math.round(w * 10) / 10, height: Math.round(h * 10) / 10, radius: kind === 'rect' ? Math.min(18, w * 0.12, h * 0.12) : 0, offset: [0, 0],
            path: { closed: true, points: [] }, fill: '#ff8a3d', fillEnabled: true,
            stroke: '#ffd2a6', strokeEnabled: false, strokeWidth: 2, ops: [],
          },
        };
        comp.layers.push(layer);
        app.pushUndoSnapshot(beforeSnap);
        app.selectedLayerIds = [layer.id]; app.selectedNodeId = null; app.selectedFieldId = null;
        app.tool = 'select'; app.pathEditMode = false;
        document.body.dataset.tool = 'select';
        canvas.style.cursor = 'default';
        app.refreshAll();
        app.renderNow();
        app.toast(`已创建${kind === 'ellipse' ? '椭圆' : '矩形'}：${Math.round(w)} × ${Math.round(h)}`, 'ok');
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    const hits = app._overlayHits || [];
    const findHit = (pred, tol = hitTolC) => {
      let best = null, bd = Infinity;
      for (const h of hits) {
        if (!pred(h)) continue;
        const d = Math.hypot(h.x - cp.x, h.y - cp.y);
        if (d <= (h.r || tol) && d < bd) { bd = d; best = h; }
      }
      return best;
    };

    // path editing takes priority
    if (app.pathEditMode) {
      const ph = findHit((h) => h.type === 'pathHandle', 9 / scale);
      if (ph) { e.preventDefault(); app._cancelDrag = null; beginPathDrag(app, e, cp, ph, true); return; }
      const pp = findHit((h) => h.type === 'pathPoint', 10 / scale);
      if (pp) { e.preventDefault(); app._pathSelIdx = pp.index; beginPathDrag(app, e, cp, pp, false); return; }
    }
    // control handles
    const pinHit = findHit((h) => h.type === 'pin', 12 / scale);
    if (pinHit) { e.preventDefault(); beginPinDrag(app, e, cp, pinHit); return; }
    const axHit = findHit((h) => h.type === 'axis3d', 10 / scale);
    if (axHit) { e.preventDefault(); beginAxis3DDrag(app, e, cp, axHit); return; }
    const maskHit = findHit((h) => h.type === 'maskPoint', 10 / scale);
    if (maskHit) { e.preventDefault(); beginMaskPointDrag(app, e, cp, maskHit); return; }
    const mh3 = findHit((h) => h.type === 'motionHandle3d', 9 / scale);
    if (mh3) { e.preventDefault(); beginMotion3DDrag(app, e, cp, mh3, true); return; }
    const mk3 = findHit((h) => h.type === 'motionKey3d', 10 / scale);
    if (mk3) { e.preventDefault(); beginMotion3DDrag(app, e, cp, mk3, false); return; }
    const mh = findHit((h) => h.type === 'motionHandle', 9 / scale);
    if (mh) { e.preventDefault(); beginMotionDrag(app, e, cp, mh, true); return; }
    const mk = findHit((h) => h.type === 'motionKey', 10 / scale);
    if (mk) { e.preventDefault(); beginMotionDrag(app, e, cp, mk, false); return; }
    const rotH = findHit((h) => h.type === 'rotate', 11 / scale);
    if (rotH) { e.preventDefault(); beginRotateDrag(app, e, cp, rotH.layerId); return; }
    const scH = findHit((h) => h.type === 'scale', 10 / scale);
    if (scH) { e.preventDefault(); beginScaleDrag(app, e, cp, scH, 1 / scale); return; }
    const anH = findHit((h) => h.type === 'anchor', 12 / scale);
    if (anH && (app.tool === 'anchor' || e.altKey)) { e.preventDefault(); beginAnchorDrag(app, e, cp, anH.layerId); return; }

    // gizmo icons for fields / lights / cameras / null layers
    const giz = findHit((h) => h.type === 'field' || h.type === 'gizmo-layer', 14 / scale);
    if (giz) {
      e.preventDefault();
      if (giz.type === 'field') { app.selectField(giz.id); beginFieldDrag(app, e, cp, giz); return; }
      app.selectLayer(giz.layerId);
      if (app.tool === 'rotate') beginRotateDrag(app, e, cp, giz.layerId);
      else if (app.tool !== 'anchor') beginMoveDrag(app, e, cp);
      return;
    }

    // 3D picking + 2D picking
    let pick3d = null;
    try { pick3d = app.renderer.pick3D(comp, app.time, cx, cy, app.project); } catch (err) { pick3d = null; }
    const layer2d = pick2D(app, cp, ctx);
    let picked = null;
    if (pick3d && layer2d) {
      const i3 = comp.layers.findIndex((l) => l.id === pick3d.layerId);
      const i2 = comp.layers.findIndex((l) => l.id === layer2d.id);
      picked = i3 > i2 ? app.layerById(pick3d.layerId) : layer2d;
    } else picked = pick3d ? app.layerById(pick3d.layerId) : layer2d;

    if (picked) {
      e.preventDefault();
      const additive = e.shiftKey;
      if (!app.selectedLayerIds.includes(picked.id)) {
        app.selectLayer(picked.id, { toggle: additive });
      } else if (additive) {
        app.selectLayer(picked.id, { toggle: true });
        return;
      }
      // if user chose rotate tool on selected layer
      if (app.tool === 'rotate') { beginRotateDrag(app, e, cp, picked.id); return; }
      if (app.tool === 'anchor') {
        const ah = findHit((h) => h.type === 'anchor' && h.layerId === picked.id, 14 / scale);
        if (ah) { beginAnchorDrag(app, e, cp, picked.id); return; }
      }
      beginMoveDrag(app, e, cp);
      return;
    }

    // empty click: deselect unless modifier; check after movement threshold
    const start = { x: e.clientX, y: e.clientY };
    const up = (ev) => {
      window.removeEventListener('pointerup', up);
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4 && !e.shiftKey) {
        app.clearSelection();
      }
    };
    window.addEventListener('pointerup', up);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (app.exportMode) return;
    if (app.tool === 'pen') {
      const p = eventToComp(app, e);
      app.penPreview = { x: p.x, y: p.y };
      drawOverlay(app);
      return;
    }
    if (app.dragState) return;
    // cursor hint
    if (app.tool === 'rect' || app.tool === 'ellipse' || app.tool === 'pen') canvas.style.cursor = 'crosshair';
    else if (app.tool === 'rotate') canvas.style.cursor = 'alias';
    else canvas.style.cursor = 'default';
  });

  canvas.addEventListener('dblclick', (e) => {
    if (app.exportMode) return;
    if (app.tool === 'pen') { e.preventDefault(); finishPen(app, true); }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerleave', () => {
    if (app.tool === 'pen') { app.penPreview = null; drawOverlay(app); }
  });
}
