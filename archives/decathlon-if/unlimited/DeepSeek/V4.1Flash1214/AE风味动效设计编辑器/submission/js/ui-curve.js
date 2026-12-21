// 曲线视图：值曲线 / 速度曲线、表达式最终值、关键帧与手柄拖动
import {
  collectLayerProps, createEvalContext, evaluateProp, sortKeys, getPropError, makeKey,
} from './anim.js';
import { NODE_DEFS } from './nodes.js';
import { clamp } from './math.js';
import { esc, icon, fmt } from './dom.js';

function isAnimatedProp(p) {
  return !!(p && ((p.keys && p.keys.length) || (p.exprEnabled && p.expr && p.expr.trim())));
}
function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function nodeParamLabel(node, key) {
  const def = NODE_DEFS[node.type]?.params?.find((p) => p.key === key);
  return def?.label || key;
}

export function resolveCurveTarget(app, target = app.curveTarget) {
  if (!target) return null;
  if (target.kind === 'layer') {
    const layer = app.layerById(target.layerId);
    if (!layer) return null;
    const prop = getPath(layer, target.path);
    if (!prop || !Array.isArray(prop.keys)) return null;
    return { prop, owner: { layer, comp: app.comp }, layer, target, path: target.path };
  }
  if (target.kind === 'node') {
    const node = app.comp.nodes?.nodes.find((n) => n.id === target.nodeId);
    if (!node) return null;
    const prop = node.params?.[target.paramKey];
    if (!prop || !Array.isArray(prop.keys)) return null;
    return { prop, owner: { node, comp: app.comp }, node, target, path: `params.${target.paramKey}` };
  }
  return null;
}

function sideProps(app, res) {
  if (!res) {
    const layer = app.primaryLayer();
    if (!layer) return [];
    return collectLayerProps(layer).filter((p) => isAnimatedProp(p.prop)).map((p) => ({ label: p.label, group: p.group, target: { kind: 'layer', layerId: layer.id, path: p.path, label: p.label, group: p.group }, prop: p.prop }));
  }
  if (res.target.kind === 'layer') {
    return collectLayerProps(res.layer).filter((p) => isAnimatedProp(p.prop)).map((p) => ({ label: p.label, group: p.group, target: { kind: 'layer', layerId: res.layer.id, path: p.path, label: p.label, group: p.group }, prop: p.prop }));
  }
  if (res.target.kind === 'node') {
    const node = res.node;
    const def = NODE_DEFS[node.type];
    const out = [];
    for (const pd of def?.params || []) {
      const v = node.params?.[pd.key];
      if (pd.type === 'propNumber' || (v && Array.isArray(v.keys) && isAnimatedProp(v))) {
        out.push({ label: pd.label, group: node.name, target: { kind: 'node', nodeId: node.id, paramKey: pd.key, label: `${node.name} · ${pd.label}` }, prop: v });
      }
    }
    return out;
  }
  return [];
}

function autoPickTarget(app) {
  const cur = resolveCurveTarget(app, app.curveTarget);
  if (cur) return;
  const layer = app.primaryLayer();
  if (layer) {
    const props = collectLayerProps(layer).filter((p) => isAnimatedProp(p.prop));
    let pick = props.find((p) => p.path === 'material.emissiveIntensity') || props.find((p) => p.path === 'text.writeProgress') || props.find((p) => p.group === '变换') || props[0];
    if (pick) {
      app.curveTarget = { kind: 'layer', layerId: layer.id, path: pick.path, label: pick.label, group: pick.group };
      return;
    }
  }
  if (app.selectedNodeId) {
    const node = app.comp.nodes?.nodes.find((n) => n.id === app.selectedNodeId);
    if (node) {
      const def = NODE_DEFS[node.type];
      for (const pd of def?.params || []) {
        const v = node.params?.[pd.key];
        if (pd.type === 'propNumber' || (v && Array.isArray(v.keys) && isAnimatedProp(v))) {
          app.curveTarget = { kind: 'node', nodeId: node.id, paramKey: pd.key, label: `${node.name} · ${pd.label}` };
          return;
        }
      }
    }
  }
  // fallback first animated layer in comp
  for (const l of app.comp.layers || []) {
    const props = collectLayerProps(l).filter((p) => isAnimatedProp(p.prop));
    if (props.length) {
      app.curveTarget = { kind: 'layer', layerId: l.id, path: props[0].path, label: props[0].label, group: props[0].group };
      return;
    }
  }
  app.curveTarget = null;
}

function activeCurveKey(app, res) {
  if (app.curveSelKey && res && res.prop.keys.includes(app.curveSelKey)) return app.curveSelKey;
  if (res && res.prop.keys.length) {
    for (const it of app.selectedKeyObjs || []) {
      if (it.prop === res.prop && res.prop.keys.includes(it.key)) return it.key;
    }
  }
  return null;
}

export function renderCurveControls(app) {
  const host = document.getElementById('dockControls');
  if (!host) return;
  autoPickTarget(app);
  const res = resolveCurveTarget(app, app.curveTarget);
  const key = res ? activeCurveKey(app, res) : null;
  const inMode = key?.in?.interp || 'linear';
  const outMode = key?.out?.interp || 'linear';
  host.innerHTML = `
    <span class="ctrl-label">曲线</span>
    <button class="ctrl-btn ${app.curveMode === 'value' ? 'active' : ''}" data-curve-act="mode-value">值曲线</button>
    <button class="ctrl-btn ${app.curveMode === 'speed' ? 'active' : ''}" data-curve-act="mode-speed">速度曲线</button>
    <span class="ctrl-sep"></span>
    <span class="ctrl-label">进入</span>
    <select class="ctrl-select" data-curve-side="in" ${key ? '' : 'disabled'} title="所选关键帧的进入插值">
      <option value="linear" ${inMode === 'linear' ? 'selected' : ''}>线性</option>
      <option value="bezier" ${inMode === 'bezier' ? 'selected' : ''}>贝塞尔</option>
      <option value="hold" ${inMode === 'hold' ? 'selected' : ''}>定格</option>
    </select>
    <span class="ctrl-label">离开</span>
    <select class="ctrl-select" data-curve-side="out" ${key ? '' : 'disabled'} title="所选关键帧的离开插值">
      <option value="linear" ${outMode === 'linear' ? 'selected' : ''}>线性</option>
      <option value="bezier" ${outMode === 'bezier' ? 'selected' : ''}>贝塞尔</option>
      <option value="hold" ${outMode === 'hold' ? 'selected' : ''}>定格</option>
    </select>
    <button class="ctrl-btn" data-curve-act="ease" ${key || app.selectedKeyObjs?.size ? '' : 'disabled'} title="缓入缓出 (F9)">缓入缓出 F9</button>
    <span class="ctrl-sep"></span>
    <span class="ctrl-label" id="curveModeInfo">${res ? (app.curveMode === 'speed' ? '实际速度' : '最终求值曲线') : '未选择属性'}</span>
  `;
}

export function renderCurve(app) {
  const host = document.getElementById('curveView');
  if (!host) return;
  autoPickTarget(app);
  const res = resolveCurveTarget(app, app.curveTarget);
  const items = sideProps(app, res);
  const activeTarget = app.curveTarget;
  const sideHtml = items.length ? items.map((it) => {
    const t = it.target;
    const isCur = activeTarget && ((t.kind === 'layer' && activeTarget.kind === 'layer' && t.layerId === activeTarget.layerId && t.path === activeTarget.path) ||
      (t.kind === 'node' && activeTarget.kind === 'node' && t.nodeId === activeTarget.nodeId && t.paramKey === activeTarget.paramKey));
    const expr = it.prop?.exprEnabled && it.prop?.expr?.trim();
    return `<div class="curve-prop-item ${isCur ? 'active' : ''} ${expr ? 'expr' : ''}" data-curve-target="${esc(JSON.stringify(t))}" title="${esc(it.group || '')}">
      <span class="cpi-dot"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.label)}</span>${it.prop?.keys?.length ? `<span style="font-family:var(--mono);font-size:8.5px;color:#5d687c">${it.prop.keys.length}◆</span>` : ''}
    </div>`;
  }).join('') : '<div class="empty-inline">当前对象还没有动画属性。<br>在右侧属性面板点击秒表或 ƒ 开启。</div>';
  const ownerName = res ? (res.target.kind === 'node' ? res.node.name : res.layer.name) : '未选择对象';
  const propName = res ? (res.target.kind === 'node' ? nodeParamLabel(res.node, res.target.paramKey) : res.target.label) : '';
  const hasExpr = res && res.prop.exprEnabled && res.prop.expr?.trim();
  host.innerHTML = `
    <div class="curve-wrap">
      <div class="curve-side">
        <div class="curve-side-title">动画属性 · ${esc(ownerName)}</div>
        ${sideHtml}
        <div style="height:1px;background:var(--line);margin:8px 2px"></div>
        <div class="hint-line">在曲线中拖动关键帧改时间与数值；拖动贝塞尔手柄调整缓动。位置属性的速度曲线显示沿运动路径的实际速度。</div>
      </div>
      <div class="curve-main">
        <div class="curve-bar">
          <span class="cb-name">${esc(ownerName)} ${propName ? '› ' + esc(propName) : ''}</span>
          ${hasExpr ? '<span class="cb-badge" title="表达式参与最终求值">ƒ 表达式最终值</span>' : ''}
          <span style="flex:1"></span>
          <span class="ctrl-label">${app.curveMode === 'speed' ? '速度曲线' : '值曲线'} · 关键帧点选后可按 F9</span>
        </div>
        <div class="curve-canvas-wrap" id="curveCanvasWrap">
          <canvas id="curveCanvas"></canvas>
          <div class="curve-readout" id="curveReadout">—</div>
          <div class="curve-empty" id="curveEmpty" style="${res ? 'display:none' : ''}">
            <strong>${items.length ? '请选择一个属性' : '还没有可绘制的曲线'}</strong>
            <span>${items.length ? '在左侧列表点击属性，或在属性面板点击属性名。' : '给属性添加关键帧或表达式后，最终求值曲线会显示在这里。'}</span>
          </div>
        </div>
      </div>
    </div>
  `;
  requestAnimationFrame(() => drawCurve(app));
}

function niceStep(span) {
  const cands = [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  for (const c of cands) if (span / c <= 5.5) return c;
  return 1000;
}

function sampleCurve(app, res, mode, view, cacheKey) {
  if (app._curveCache && app._curveCache.key === cacheKey) return app._curveCache.plot;
  const prop = res.prop, owner = res.owner;
  const comp = app.comp;
  const N = 240;
  const dt = Math.max(1 / 600, 0.002);
  const series = [];
  const compCount = Array.isArray(prop.value) ? prop.value.length : 1;
  if (mode === 'value') {
    for (let c = 0; c < compCount; c++) series.push(new Array(N).fill(0));
  } else {
    series.push(new Array(N).fill(0));
  }
  const ts = [];
  for (let i = 0; i < N; i++) {
    const t = view.start + (view.end - view.start) * (i / (N - 1));
    ts.push(t);
    const ctx = createEvalContext(comp, t);
    try {
      if (mode === 'value') {
        const v = evaluateProp(prop, t, ctx, owner);
        if (Array.isArray(v)) {
          for (let c = 0; c < compCount; c++) series[c][i] = Number(v[c]) || 0;
        } else series[0][i] = Number(v) || 0;
      } else {
        const t1 = clamp(t - dt, 0, comp.duration), t2 = clamp(t + dt, 0, comp.duration);
        const c1 = createEvalContext(comp, t1), c2 = createEvalContext(comp, t2);
        const v1 = evaluateProp(prop, t1, c1, owner), v2 = evaluateProp(prop, t2, c2, owner);
        let sp = 0;
        if (Array.isArray(v1) && Array.isArray(v2)) {
          // 位置：实际速度为沿运动路径的速度大小（含空间路径 / 父级？此处为属性自身最终值）
          let sum = 0;
          const n = Math.max(v1.length, v2.length);
          for (let k = 0; k < n; k++) { const d = (Number(v2[k]) || 0) - (Number(v1[k]) || 0); sum += d * d; }
          sp = Math.sqrt(sum) / Math.max(1e-6, t2 - t1);
        } else {
          sp = Math.abs((Number(v2) || 0) - (Number(v1) || 0)) / Math.max(1e-6, t2 - t1);
        }
        series[0][i] = sp;
      }
    } catch (e) {
      if (mode === 'value') series[0][i] = 0; else series[0][i] = 0;
    }
  }
  let yMin = Infinity, yMax = -Infinity;
  for (const s of series) for (const v of s) { if (v < yMin) yMin = v; if (v > yMax) yMax = v; }
  if (!Number.isFinite(yMin)) { yMin = 0; yMax = 1; }
  if (mode === 'speed') yMin = Math.min(0, yMin);
  const span = yMax - yMin;
  const pad = span < 1e-6 ? Math.max(1, Math.abs(yMax) * 0.2 || 1) : span * 0.12;
  yMin -= pad; yMax += pad;
  const plot = { ts, series, yMin, yMax, mode, compCount };
  app._curveCache = { key: cacheKey, plot };
  return plot;
}

function keyPoints(app, res, plot, plotRect) {
  const prop = res.prop;
  const keys = prop.keys || [];
  const { L, R, T, B, W, H } = plotRect;
  const v = app.timelineView;
  const xt = (t) => L + ((t - v.start) / Math.max(1e-6, v.end - v.start)) * (W - L - R);
  const yv = (val) => T + (1 - (val - plot.yMin) / Math.max(1e-9, plot.yMax - plot.yMin)) * (H - T - B);
  const outKeys = [];
  const handles = [];
  const scalar = !Array.isArray(prop.value);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const val = scalar ? Number(k.v) || 0 : Number(k.v?.[0]) || 0;
    const kp = { x: xt(k.t), y: yv(val), key: k, i };
    outKeys.push(kp);
    if (plot.mode !== 'value' || !scalar) continue;
    const prev = keys[i - 1], next = keys[i + 1];
    if (k.out && k.out.interp === 'bezier' && next) {
      const dt = next.t - k.t, dv = (Number(next.v) || 0) - (Number(k.v) || 0);
      const hx = xt(k.t + clamp(k.out.dt ?? 0.33, 0.005, 0.99) * dt);
      const hy = yv((Number(k.v) || 0) + (k.out.dv ?? 0) * dv);
      handles.push({ x: hx, y: hy, key: k, side: 'out', kx: kp.x, ky: kp.y });
    }
    if (k.in && k.in.interp === 'bezier' && prev) {
      const dt = k.t - prev.t, dv = (Number(k.v) || 0) - (Number(prev.v) || 0);
      const hx = xt(k.t - clamp(k.in.dt ?? 0.33, 0.005, 0.99) * dt);
      const hy = yv((Number(k.v) || 0) - (k.in.dv ?? 0) * dv);
      handles.push({ x: hx, y: hy, key: k, side: 'in', kx: kp.x, ky: kp.y });
    }
  }
  return { keys: outKeys, handles };
}

export function drawCurve(app) {
  const canvas = document.getElementById('curveCanvas');
  if (!canvas) return;
  const host = document.getElementById('curveView');
  if (!host || app.bottomTab !== 'curve') return;
  const wrap = canvas.parentElement;
  const cssW = Math.max(50, wrap.clientWidth), cssH = Math.max(50, wrap.clientHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const res = resolveCurveTarget(app, app.curveTarget);
  const readout = document.getElementById('curveReadout');
  if (!res) {
    if (readout) readout.textContent = '—';
    app._curvePlot = null;
    return;
  }
  const prop = res.prop, owner = res.owner;
  const v = app.timelineView;
  const view = { start: v.start, end: v.end };
  const hasExpr = prop.exprEnabled && prop.expr && prop.expr.trim();
  const cacheKey = JSON.stringify([res.target, app.curveMode, view, app._curveRev || 0, prop.keys?.length, hasExpr ? prop.expr : '', prop.exprEnabled, app.comp.id, app.comp.duration]);
  const plot = sampleCurve(app, res, app.curveMode, view, cacheKey);
  const L = 52, R = 18, T = 14, B = 24;
  const W = cssW, H = cssH;
  const plotRect = { L, R, T, B, W, H };
  const x0 = L, x1 = W - R, y0 = T, y1 = H - B;
  const xt = (t) => x0 + ((t - view.start) / Math.max(1e-6, view.end - view.start)) * (x1 - x0);
  const yv = (val) => y0 + (1 - (val - plot.yMin) / Math.max(1e-9, plot.yMax - plot.yMin)) * (y1 - y0);

  // background
  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(0, 0, W, H);
  // work area shading
  const comp = app.comp;
  const ws = clamp(comp.workStart ?? 0, view.start, view.end), we = clamp(comp.workEnd ?? comp.duration, view.start, view.end);
  ctx.fillStyle = 'rgba(255,255,255,0.016)';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  // horizontal grid & value labels
  const yStep = niceStep((plot.yMax - plot.yMin) / 4);
  const yStart = Math.ceil(plot.yMin / yStep) * yStep;
  ctx.font = '9px "Cascadia Code", Consolas, monospace';
  ctx.textBaseline = 'middle';
  for (let val = yStart; val <= plot.yMax + yStep * 0.01; val += yStep) {
    const y = yv(val);
    if (y < y0 - 1 || y > y1 + 1) continue;
    ctx.strokeStyle = Math.abs(val) < yStep * 0.01 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.fillStyle = '#667186';
    ctx.textAlign = 'right';
    ctx.fillText(fmt(val, Math.abs(val) >= 100 ? 1 : 2), x0 - 7, y);
  }
  // vertical grid & time labels
  const cands = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30];
  let tStep = cands[cands.length - 1];
  for (const s of cands) if ((view.end - view.start) / s <= 10) { tStep = s; break; }
  ctx.textBaseline = 'top';
  for (let t = Math.ceil((view.start - 1e-9) / tStep) * tStep; t <= view.end + 1e-7; t += tStep) {
    const x = xt(t);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.fillStyle = '#667186'; ctx.textAlign = 'center';
    ctx.fillText(t.toFixed(tStep < 1 ? 2 : 1).replace(/\.?0+$/, '') + 's', x, y1 + 6);
  }
  // axis border
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);

  // curve lines
  const colors = ['#ff9a52', '#57c7c2', '#b48cff', '#ff7a9c'];
  const drawSeries = (arr, color, lw = 1.8) => {
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < arr.length; i++) {
      const x = xt(plot.ts[i]), y = yv(arr[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  if (plot.mode === 'value') {
    for (let c = 0; c < plot.series.length; c++) drawSeries(plot.series[c], colors[c % colors.length]);
  } else {
    // 速度曲线填充
    ctx.beginPath();
    ctx.moveTo(xt(plot.ts[0]), yv(plot.series[0][0]));
    for (let i = 1; i < plot.ts.length; i++) ctx.lineTo(xt(plot.ts[i]), yv(plot.series[0][i]));
    ctx.lineTo(xt(plot.ts[plot.ts.length - 1]), y1);
    ctx.lineTo(xt(plot.ts[0]), y1);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, 'rgba(87,199,194,0.25)'); grad.addColorStop(1, 'rgba(87,199,194,0.02)');
    ctx.fillStyle = grad; ctx.fill();
    drawSeries(plot.series[0], '#6ad8d2', 1.9);
  }

  // keyframes & handles
  const points = keyPoints(app, res, plot, plotRect);
  app._curvePlot = { xt, yv, view, plotRect, points, res, cssW, cssH, plot, mode: plot.mode };
  if (plot.mode === 'value') {
    const scalar = !Array.isArray(prop.value);
    for (const h of points.handles) {
      ctx.strokeStyle = 'rgba(255, 180, 110, 0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(h.kx, h.ky); ctx.lineTo(h.x, h.y); ctx.stroke();
      ctx.fillStyle = '#ffd0a0'; ctx.beginPath(); ctx.arc(h.x, h.y, 3.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const kp of points.keys) {
      if (hasExpr && kp.i !== 0) { /* 仍显示 */ }
      const sel = app.curveSelKey === kp.key || [...(app.selectedKeyObjs || [])].some((it) => it.key === kp.key);
      const x = kp.x, y = kp.y, r = sel ? 6 : 4.6;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = sel ? '#fff3e2' : '#ff9a52';
      ctx.strokeStyle = sel ? '#ff8a3d' : '#32170a';
      ctx.lineWidth = sel ? 2 : 1;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
  }

  // playhead
  if (app.time >= view.start && app.time <= view.end) {
    const x = xt(app.time);
    ctx.strokeStyle = 'rgba(255,138,61,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.moveTo(x - 4, y0); ctx.lineTo(x + 4, y0); ctx.lineTo(x, y0 + 6); ctx.closePath(); ctx.fill();
  }

  // readout
  if (readout) {
    let valText = '';
    try {
      const dt = Math.max(1 / 600, 0.002);
      const c = createEvalContext(comp, app.time);
      if (plot.mode === 'value') {
        const r = evaluateProp(prop, app.time, c, owner);
        valText = Array.isArray(r) ? '值 ' + r.map((x) => fmt(x, 2)).join(', ') : '值 ' + fmt(r, 2);
      } else {
        const t1 = clamp(app.time - dt, 0, comp.duration), t2 = clamp(app.time + dt, 0, comp.duration);
        const v1 = evaluateProp(prop, t1, createEvalContext(comp, t1), owner);
        const v2 = evaluateProp(prop, t2, createEvalContext(comp, t2), owner);
        let sp = 0;
        if (Array.isArray(v1) && Array.isArray(v2)) {
          let sum = 0; const n = Math.max(v1.length, v2.length);
          for (let k = 0; k < n; k++) { const d = (v2[k] || 0) - (v1[k] || 0); sum += d * d; }
          sp = Math.sqrt(sum) / Math.max(1e-6, t2 - t1);
        } else sp = Math.abs((v2 || 0) - (v1 || 0)) / Math.max(1e-6, t2 - t1);
        valText = '速度 ' + fmt(sp, 2) + ' /s';
      }
    } catch (e) { valText = '求值错误'; }
    const expr = hasExpr ? ' · ƒ 最终值' : '';
    readout.textContent = `${fmt(app.time, 2)}s · ${valText}${expr}`;
  }
  // expression error badge
  const hasExprErr = getPropError(prop) || (hasExpr && evaluateExprError(app, res));
  if (hasExprErr) {
    ctx.fillStyle = 'rgba(255, 110, 110, 0.92)';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText('表达式错误：已退回关键帧值', x0 + 8, y1 - 6);
  }
}

function evaluateExprError(app, res) {
  try {
    const ctx = createEvalContext(app.comp, app.time);
    evaluateProp(res.prop, app.time, ctx, res.owner);
    return getPropError(res.prop);
  } catch (e) { return e.message; }
}

export function bindCurve(app) {
  const controls = document.getElementById('dockControls');
  const host = document.getElementById('curveView');
  if (controls) {
    controls.addEventListener('click', (e) => {
      const b = e.target.closest('[data-curve-act]');
      if (!b) return;
      const act = b.dataset.curveAct;
      if (act === 'mode-value') { app.curveMode = 'value'; renderCurveControls(app); drawCurve(app); }
      else if (act === 'mode-speed') { app.curveMode = 'speed'; renderCurveControls(app); drawCurve(app); }
      else if (act === 'ease') {
        const res = resolveCurveTarget(app);
        const targets = [];
        if (res) {
          for (const it of app.selectedKeyObjs || []) if (it.prop === res.prop) targets.push(it.key);
          const ak = activeCurveKey(app, res);
          if (ak && !targets.includes(ak)) targets.push(ak);
        }
        if (!targets.length) for (const it of app.selectedKeyObjs || []) targets.push(it.key);
        if (!targets.length) { app.toast('请先在曲线或时间轴中选择关键帧', 'warn'); return; }
        app.commit(() => { for (const k of targets) { k.in = { interp: 'bezier', dt: 0.33, dv: 0 }; k.out = { interp: 'bezier', dt: 0.33, dv: 0 }; } });
        app.toast(`已对 ${targets.length} 个关键帧应用缓入缓出`, 'ok');
      }
    });
    controls.addEventListener('change', (e) => {
      const side = e.target.dataset.curveSide;
      if (!side) return;
      const res = resolveCurveTarget(app);
      if (!res) return;
      const key = activeCurveKey(app, res);
      if (!key) return;
      app.commit(() => {
        key[side] = key[side] || { interp: 'linear', dt: 0.33, dv: 1 / 3 };
        key[side].interp = e.target.value;
        if (e.target.value === 'bezier') {
          if (side === 'out') { key[side].dt = key[side].dt ?? 0.33; key[side].dv = key[side].dv ?? 0.2; }
          else { key[side].dt = key[side].dt ?? 0.33; key[side].dv = key[side].dv ?? 0.2; }
        }
        if (e.target.value === 'linear') { key[side].dt = key[side].dt ?? 0.33; key[side].dv = key[side].dv ?? 1 / 3; }
        if (e.target.value === 'hold') { key[side].dv = 0; }
      });
    });
  }
  if (!host) return;
  host.addEventListener('click', (e) => {
    const item = e.target.closest('[data-curve-target]');
    if (item) {
      try {
        app.curveTarget = JSON.parse(item.dataset.curveTarget);
      } catch (err) { return; }
      app.curveSelKey = null;
      app._curveCache = null;
      renderCurve(app);
      renderCurveControls(app);
    }
  });
  host.addEventListener('dblclick', (e) => {
    const item = e.target.closest('[data-curve-target]');
    if (!item) return;
    try { app.curveTarget = JSON.parse(item.dataset.curveTarget); } catch (err) { return; }
    app.curveSelKey = null; app._curveCache = null;
    renderCurve(app); renderCurveControls(app);
  });
  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const canvas = e.target.closest('#curveCanvas');
    if (!canvas) return;
    const res = resolveCurveTarget(app);
    const cp = app._curvePlot;
    if (!res || !cp) return;
    const prop = res.prop;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const hasExpr = prop.exprEnabled && prop.expr && prop.expr.trim();
    const plot = cp.plot;
    const { L, R, T, B, W, H } = cp.plotRect;
    const x0 = L, x1 = W - R, y0 = T, y1 = H - B;
    const tRange = cp.view.end - cp.view.start;
    // hit test handles then keys (value mode only)
    let hit = null;
    if (plot.mode === 'value') {
      for (const h of cp.points.handles) {
        if (Math.hypot(h.x - mx, h.y - my) <= 7) { hit = { type: 'handle', ...h }; break; }
      }
      if (!hit) {
        for (const kp of cp.points.keys) {
          if (Math.hypot(kp.x - mx, kp.y - my) <= 9) { hit = { type: 'key', ...kp }; break; }
        }
      }
    }
    if (!hit) {
      // 空白点击：跳到对应时间
      const t = cp.view.start + clamp((mx - x0) / (x1 - x0), 0, 1) * (cp.view.end - cp.view.start);
      if (app.playing) app.pause(false);
      app.seek(t, { pause: false, immediate: true });
      return;
    }
    if (hit.type === 'key') {
      app.curveSelKey = hit.key;
      if (!app.selectedKeyObjs) app.selectedKeyObjs = new Set();
      if (!(e.shiftKey || e.ctrlKey || e.metaKey)) {
        app.selectedKeyObjs = new Set([{ key: hit.key, prop, owner: res.owner, layerId: res.layer?.id, path: res.path }]);
      } else {
        app.selectedKeyObjs.add({ key: hit.key, prop, owner: res.owner, layerId: res.layer?.id, path: res.path });
      }
      renderCurveControls(app);
      drawCurve(app);
      if (hasExpr) { app.toast('该属性由表达式替代，关键帧仅作 value 基值，曲线显示最终求值', 'info'); return; }
      if (plot.mode !== 'value' || Array.isArray(prop.value)) {
        // 速度曲线或向量：仅允许水平拖动时间
      }
      const scalar = !Array.isArray(prop.value);
      const startX = e.clientX, startY = e.clientY;
      let dragging = false;
      const tRange = cp.view.end - cp.view.start;
      const pxToT = (dx) => (dx / Math.max(1, x1 - x0)) * tRange;
      const pxToV = (dy) => -(dy / Math.max(1, y1 - y0)) * (plot.yMax - plot.yMin);
      const orig = { t: hit.key.t, v: hit.key.v && Array.isArray(hit.key.v) ? hit.key.v.slice() : hit.key.v };
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) { dragging = true; app.beginTx(); }
        if (!dragging) return;
        let nt = orig.t + pxToT(ev.clientX - startX);
        if (app.snapOn) nt = Math.round(nt * app.fps) / app.fps;
        hit.key.t = clamp(nt, 0, app.comp.duration);
        if (plot.mode === 'value' && scalar) {
          hit.key.v = clamp(Number(orig.v) + pxToV(ev.clientY - startY), -1e9, 1e9);
        }
        sortKeys(prop);
        app._curveCache = null;
        drawCurve(app);
        app.syncTimeUI?.();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (dragging) {
          app.endTx();
          app.refreshAll();
          app.renderNow();
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    } else if (hit.type === 'handle') {
      if (hasExpr || Array.isArray(prop.value) || plot.mode !== 'value') { app.toast('表达式属性或向量属性请使用时间轴编辑关键帧', 'info'); return; }
      const keys = prop.keys;
      const idx = keys.indexOf(hit.key);
      const prev = keys[idx - 1], next = keys[idx + 1];
      const neighbor = hit.side === 'out' ? next : prev;
      if (!neighbor) return;
      const startX = e.clientX, startY = e.clientY;
      const dtSpan = Math.abs(neighbor.t - hit.key.t) || 1e-4;
      const dvSpan = Numeric(neighbor.v) - Numeric(hit.key.v);
      let dragging = false;
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 2) { dragging = true; app.beginTx(); }
        if (!dragging) return;
        const mt = cp.view.start + ((ev.clientX - rect.left - x0) / Math.max(1, x1 - x0)) * tRange;
        const mv = plot.yMin + (1 - ((ev.clientY - rect.top - y0) / Math.max(1, y1 - y0))) * (plot.yMax - plot.yMin);
        if (hit.side === 'out') {
          const dt = clamp((mt - hit.key.t) / ((next.t - hit.key.t) || 1e-4), 0.02, 0.95);
          const dv = Math.abs(dvSpan) > 1e-8 ? (mv - Numeric(hit.key.v)) / dvSpan : 0;
          hit.key.out = { interp: 'bezier', dt, dv: clamp(dv, -1.5, 2.5) };
        } else {
          const dt = clamp((hit.key.t - mt) / ((hit.key.t - prev.t) || 1e-4), 0.02, 0.95);
          const dv = Math.abs(dvSpan) > 1e-8 ? (Numeric(hit.key.v) - mv) / dvSpan : 0;
          hit.key.in = { interp: 'bezier', dt, dv: clamp(dv, -1.5, 2.5) };
        }
        app._curveCache = null;
        drawCurve(app);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (dragging) {
          app.endTx();
          app.refreshAll();
          app.renderNow();
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }
  });
}

function Numeric(v) { return typeof v === 'number' ? v : Number(v) || 0; }
