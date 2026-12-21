// 时间轴：图层列表、关键帧、工作区、框选、拖动、拉伸与吸附
import { collectLayerProps, toggleStopwatch, sortKeys } from './anim.js';
import { NODE_DEFS } from './nodes.js';
import { fmt, esc, icon, TYPE_META } from './dom.js';
import { clamp } from './math.js';

function timeToPct(app, t) {
  const v = app.timelineView;
  const span = Math.max(1e-6, v.end - v.start);
  return ((t - v.start) / span) * 100;
}
function pctToTime(app, pct) {
  const v = app.timelineView;
  return v.start + (pct / 100) * (v.end - v.start);
}
function rowHeight(row) {
  if (row.kind === 'layer') return 24;
  if (row.kind === 'nodeHeader') return 20;
  return 21;
}
function getRows(app) {
  const comp = app.comp;
  const rows = [];
  const layersTop = comp.layers.slice().reverse();
  for (const layer of layersTop) {
    rows.push({ kind: 'layer', layer });
    if (app.expandedLayers.has(layer.id)) {
      const props = collectLayerProps(layer).filter((p) => (p.prop.keys && p.prop.keys.length) || (p.prop.exprEnabled && p.prop.expr && p.prop.expr.trim()));
      if (!props.length) rows.push({ kind: 'propEmpty', layer });
      else for (const p of props) rows.push({ kind: 'prop', layer, propInfo: p });
    }
  }
  const nodeProps = [];
  for (const node of comp.nodes?.nodes || []) {
    const def = NODE_DEFS[node.type];
    if (!def) continue;
    for (const pd of def.params || []) {
      const v = node.params?.[pd.key];
      if (v && typeof v === 'object' && Array.isArray(v.keys) && (v.keys.length || (v.exprEnabled && v.expr && v.expr.trim()))) {
        nodeProps.push({ node, paramDef: pd, prop: v });
      }
    }
  }
  if (nodeProps.length) {
    rows.push({ kind: 'nodeHeader' });
    for (const np of nodeProps) rows.push({ kind: 'nodeProp', ...np });
  }
  return rows;
}
function layerKeyProps(layer) {
  return collectLayerProps(layer).map((p) => p.prop).filter((p) => p.keys && p.keys.length);
}
function summaryTimes(layer) {
  const map = new Map();
  for (const p of layerKeyProps(layer)) {
    for (const k of p.keys) {
      const t = Math.round(k.t * 1e4) / 1e4;
      const prev = map.get(t);
      const expr = !!(p.exprEnabled && p.expr && p.expr.trim());
      map.set(t, { t, expr: (prev?.expr || false) || expr });
    }
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}
function viewTicks(app) {
  const v = app.timelineView, span = Math.max(1e-6, v.end - v.start);
  const cands = [0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 30];
  let step = cands[cands.length - 1];
  for (const s of cands) { if (span / s <= 13) { step = s; break; } }
  const ticks = [];
  const first = Math.ceil((v.start - 1e-9) / step) * step;
  for (let t = first; t <= v.end + 1e-7; t += step) {
    const tt = Math.round(t * 1e5) / 1e5;
    ticks.push({ t: tt, major: true, label: (step < 1 ? tt.toFixed(2).replace(/0$/, '') : (Math.abs(tt - Math.round(tt)) < 1e-4 ? String(Math.round(tt)) : tt.toFixed(1))) + 's' });
  }
  return { ticks, step };
}

export function renderTimelineControls(app) {
  const host = document.getElementById('dockControls');
  if (!host) return;
  const comp = app.comp, v = app.timelineView;
  const zoom = clamp(comp.duration / Math.max(1e-4, v.end - v.start), 1, 12);
  host.innerHTML = `
    <label class="ctrl-check" title="拖动关键帧、擦洗与裁剪时吸附到帧"><input type="checkbox" data-tl="snap" ${app.snapOn ? 'checked' : ''}> 吸附帧</label>
    <span class="ctrl-sep"></span>
    <span class="ctrl-label">时间轴</span>
    <button class="ctrl-btn" data-tl="zoom-out" title="缩小时间轴">－</button>
    <input class="ctrl-slider" type="range" min="1" max="12" step="0.1" value="${zoom.toFixed(1)}" data-tl="zoom" title="时间轴缩放">
    <button class="ctrl-btn" data-tl="zoom-in" title="放大时间轴">＋</button>
    <button class="ctrl-btn" data-tl="fit" title="显示完整时长">适应</button>
    <span class="ctrl-sep"></span>
    <span class="ctrl-label" id="tlViewInfo">${fmt(v.start, 2)}s – ${fmt(v.end, 2)}s</span>
    <span class="ctrl-sep"></span>
    <button class="ctrl-btn" data-tl="delete-keys" title="删除所选关键帧 (Delete)">删除所选关键帧</button>
    <span class="ctrl-label" id="tlKeyCount">${app.selectedKeyObjs?.size || 0} 个已选</span>
  `;
}

function renderRuler(app) {
  const comp = app.comp, v = app.timelineView;
  const { ticks } = viewTicks(app);
  const workS = clamp(comp.workStart ?? 0, v.start, v.end), workE = clamp(comp.workEnd ?? comp.duration, v.start, v.end);
  const wsPct = timeToPct(app, comp.workStart ?? 0), wePct = timeToPct(app, comp.workEnd ?? comp.duration);
  let html = '';
  // dim outside work area
  if (wsPct > 0) html += `<div class="tl-ruler-spacer" style="left:0;width:${clamp(wsPct, 0, 100)}%"></div>`;
  if (wePct < 100) html += `<div class="tl-ruler-spacer" style="left:${clamp(wePct, 0, 100)}%;width:${100 - clamp(wePct, 0, 100)}%"></div>`;
  if (wePct > wsPct) html += `<div class="tl-work-range" style="left:${clamp(wsPct, 0, 100)}%;width:${clamp(wePct - wsPct, 0, 100)}%"></div>`;
  for (const tk of ticks) {
    const x = timeToPct(app, tk.t);
    if (x < -2 || x > 102) continue;
    html += `<div class="tl-ruler-tick" style="left:${x}%">${tk.label}</div>`;
  }
  html += `<div class="tl-work-handle" data-work="start" style="left:calc(${clamp(wsPct, 0, 100)}% - 4px)" title="工作区起点"></div>`;
  html += `<div class="tl-work-handle" data-work="end" style="left:calc(${clamp(wePct, 0, 100)}% - 4px)" title="工作区终点"></div>`;
  html += `<div class="tl-ruler-playhead" id="tlRulerPlayhead" style="left:${timeToPct(app, app.time)}%"></div>`;
  return html;
}

function propPathForRow(row) {
  if (row.kind === 'prop') return row.propInfo.path;
  if (row.kind === 'nodeProp') return `params.${row.paramDef.key}`;
  return null;
}
function curveTargetForRow(app, row) {
  const comp = app.comp;
  if (row.kind === 'prop') {
    return { kind: 'layer', layerId: row.layer.id, path: row.propInfo.path, label: row.propInfo.label, group: row.propInfo.group };
  }
  if (row.kind === 'nodeProp') {
    return { kind: 'node', nodeId: row.node.id, paramKey: row.paramDef.key, label: `${row.node.name} · ${row.paramDef.label}` };
  }
  return null;
}
function isCurveTarget(app, target) {
  const ct = app.curveTarget;
  if (!ct || !target) return false;
  if (target.kind !== ct.kind) return false;
  if (target.kind === 'layer') return target.layerId === ct.layerId && target.path === ct.path;
  if (target.kind === 'node') return target.nodeId === ct.nodeId && target.paramKey === ct.paramKey;
  return false;
}
function keySelected(app, prop, key) {
  if (!app.selectedKeyObjs) return false;
  for (const it of app.selectedKeyObjs) if (it.prop === prop && it.key === key) return true;
  return false;
}

export function renderTimeline(app) {
  const host = document.getElementById('timelineView');
  if (!host) return;
  const comp = app.comp;
  const rows = getRows(app);
  app._tlRows = rows;
  const prevLeftScroll = host.querySelector('#tlLeftScroll')?.scrollTop || 0;
  const prevTrackScroll = host.querySelector('#tlTrackScroll')?.scrollTop || 0;
  const { ticks } = viewTicks(app);
  const v = app.timelineView;
  const workArea = (comp.workStart ?? 0) >= v.end - 1e-6 || (comp.workEnd ?? comp.duration) <= v.start + 1e-6;
  const gridLines = ticks.map((tk) => `<div class="tl-grid-line" style="left:${timeToPct(app, tk.t)}%"></div>`).join('');
  const wsPct = timeToPct(app, comp.workStart ?? 0), wePct = timeToPct(app, comp.workEnd ?? comp.duration);
  let dimHtml = '';
  if (!workArea) {
    const a = clamp(wsPct, 0, 100), b = clamp(wePct, 0, 100);
    if (a > 0) dimHtml += `<div class="tl-work-dim" style="left:0;width:${a}%"></div>`;
    if (b < 100) dimHtml += `<div class="tl-work-dim" style="left:${b}%;width:${100 - b}%"></div>`;
  }

  let leftHtml = '';
  let rightHtml = '';
  let topAccum = 0;

  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    const h = rowHeight(row);
    const top = topAccum;
    topAccum += h;
    if (row.kind === 'layer') {
      const layer = row.layer;
      const meta = TYPE_META[layer.type] || TYPE_META.null;
      const selected = app.selectedLayerIds.includes(layer.id);
      const isPrimary = app.primaryLayer()?.id === layer.id;
      const expanded = app.expandedLayers.has(layer.id);
      const editing = app.editingNameId === layer.id;
      const inPct = timeToPct(app, layer.inPoint ?? 0), outPct = timeToPct(app, layer.outPoint ?? comp.duration);
      const bw = Math.max(0, outPct - inPct);
      const sum = summaryTimes(layer);
      const summaryKeys = sum.map((s) => `<div class="tl-key summary ${s.expr ? 'expr-key' : ''}" style="left:${timeToPct(app, s.t)}%" data-kind="summary" data-row="${ri}" data-t="${s.t}" title="${fmt(s.t, 2)}s"></div>`).join('');
      const keyCount = sum.length;
      leftHtml += `<div class="tl-left-row layer-row ${selected ? 'selected' : ''} ${isPrimary ? 'current' : ''}" data-row="${ri}" data-layer-id="${esc(layer.id)}" style="height:${h}px">
        <button class="tl-layer-caret ${expanded ? 'open' : ''}" data-act="toggle-expand" data-layer-id="${esc(layer.id)}" title="展开动画属性">▶</button>
        <div class="tl-drag" data-act="drag-layer" data-layer-id="${esc(layer.id)}" title="拖动排序">${icon('drag', 10)}</div>
        <div class="tl-layer-ic" style="--type-color:${meta.color}">${icon(meta.icon, 11)}</div>
        <div class="tl-layer-name" data-act="rename" data-layer-id="${esc(layer.id)}" title="${esc(layer.name)} · ${keyCount} 个关键帧">
          ${editing ? `<input class="tl-name-edit" data-rename-input value="${esc(layer.name)}" />` : esc(layer.name)}
        </div>
        ${layer.parentId ? `<span class="tl-parent-mark" title="有父级">↳</span>` : ''}
        <div class="tl-row-actions">
          <button data-act="toggle-eye" data-layer-id="${esc(layer.id)}" class="${layer.enabled !== false ? 'on' : ''}" title="${layer.enabled !== false ? '隐藏图层' : '显示图层'}">${icon(layer.enabled !== false ? 'eye' : 'eyeOff', 11)}</button>
          <button data-act="toggle-lock" data-layer-id="${esc(layer.id)}" class="${layer.locked ? 'on' : ''}" title="${layer.locked ? '解锁' : '锁定'}">${icon(layer.locked ? 'lock' : 'unlock', 11)}</button>
        </div>
      </div>`;
      rightHtml += `<div class="tl-row layer-row ${selected ? 'selected' : ''} ${isPrimary ? 'current' : ''}" data-row="${ri}" data-layer-id="${esc(layer.id)}" style="height:${h}px">
        <div class="tl-row-track">
          ${bw > 0.02 ? `<div class="tl-layer-bar ${selected ? 'selected' : ''}" style="left:${clamp(inPct, 0, 100)}%;width:${clamp(bw, 0, 100 - clamp(inPct, 0, 100))}%;--acc:${meta.color}" data-kind="layerbar" data-row="${ri}">
            ${(layer.inPoint ?? 0) > v.start && (layer.inPoint ?? 0) < v.end ? `<div class="trim-h left" data-trim="in" data-layer-id="${esc(layer.id)}" title="裁剪入点"></div>` : ''}
            ${(layer.outPoint ?? comp.duration) > v.start && (layer.outPoint ?? comp.duration) < v.end ? `<div class="trim-h right" data-trim="out" data-layer-id="${esc(layer.id)}" title="裁剪出点"></div>` : ''}
          </div>` : ''}
          ${summaryKeys}
        </div>
      </div>`;
    } else if (row.kind === 'propEmpty') {
      leftHtml += `<div class="tl-left-row prop-row" style="height:21px;padding-left:32px;color:#4f586a;font-size:9.5px">暂无动画属性 · 在右侧点击秒表</div>`;
      rightHtml += `<div class="tl-row prop-row" style="height:21px" data-row="${ri}"></div>`;
    } else if (row.kind === 'prop') {
      const layer = row.layer, p = row.propInfo;
      const prop = p.prop;
      const anim = prop.keys && prop.keys.length > 0;
      const hasExpr = prop.exprEnabled && prop.expr && prop.expr.trim();
      const target = curveTargetForRow(app, row);
      const ct = isCurveTarget(app, target);
      const keys = (prop.keys || []).map((k, ki) => {
        const sel = keySelected(app, prop, k);
        return `<div class="tl-key ${hasExpr ? 'expr-key' : ''} ${sel ? 'selected' : ''}" style="left:${timeToPct(app, k.t)}%" data-kind="propkey" data-row="${ri}" data-key="${ki}" title="${esc(p.label)} · ${fmt(k.t, 3)}s · 值 ${Array.isArray(k.v) ? k.v.map((x) => fmt(x, 1)).join(',') : fmt(k.v, 2)}"></div>`;
      }).join('');
      leftHtml += `<div class="tl-left-row prop-row ${ct ? 'current-curve' : ''}" data-row="${ri}" style="height:21px" data-act="select-curve-row" data-curve-row="${ri}" title="点击设为曲线目标，双击切换到曲线视图">
        <span class="dot-mark ${anim ? 'anim' : 'off'}"></span>
        <span class="tl-prop-label">${esc(p.label)}${hasExpr ? '<span class="expr-mark">ƒ</span>' : ''}</span>
        <button class="prop-stopwatch ${anim ? 'on' : ''}" data-act="stopwatch-row" data-layer-id="${esc(layer.id)}" data-path="${esc(p.path)}" title="${anim ? '关闭动画（保留当前值）' : '为属性开启关键帧动画'}">${icon('stopwatch', 11)}</button>
      </div>`;
      rightHtml += `<div class="tl-row prop-row" data-row="${ri}" style="height:21px">
        <div class="tl-row-track" data-kind="proprow" data-row="${ri}">${keys}</div>
      </div>`;
    } else if (row.kind === 'nodeHeader') {
      leftHtml += `<div class="tl-left-row prop-row" style="height:20px;background:#11151d;color:#6f7b90;font-size:9px;letter-spacing:.08em;cursor:default">节点参数动画</div>`;
      rightHtml += `<div class="tl-row" style="height:20px;background:rgba(255,255,255,0.02)" data-row="${ri}"></div>`;
    } else if (row.kind === 'nodeProp') {
      const node = row.node, pd = row.paramDef, prop = row.prop;
      const target = curveTargetForRow(app, row);
      const ct = isCurveTarget(app, target);
      const hasExpr = prop.exprEnabled && prop.expr && prop.expr.trim();
      const keys = (prop.keys || []).map((k, ki) => {
        const sel = keySelected(app, prop, k);
        return `<div class="tl-key ${hasExpr ? 'expr-key' : ''} ${sel ? 'selected' : ''}" style="left:${timeToPct(app, k.t)}%" data-kind="propkey" data-row="${ri}" data-key="${ki}" title="${esc(target.label)} · ${fmt(k.t, 3)}s"></div>`;
      }).join('');
      leftHtml += `<div class="tl-left-row prop-row ${ct ? 'current-curve' : ''}" data-row="${ri}" style="height:21px;padding-left:16px" data-act="select-curve-row" data-curve-row="${ri}" title="点击设为曲线目标，双击切换到曲线视图">
        <span class="dot-mark anim"></span>
        <span class="tl-prop-label">${esc(node.name)} · ${esc(pd.label)}${hasExpr ? '<span class="expr-mark">ƒ</span>' : ''}</span>
        <button class="prop-stopwatch on" data-act="stopwatch-node-row" data-node-id="${esc(node.id)}" data-param="${esc(pd.key)}" title="关闭节点参数动画">${icon('stopwatch', 11)}</button>
      </div>`;
      rightHtml += `<div class="tl-row prop-row" data-row="${ri}" style="height:21px"><div class="tl-row-track" data-kind="proprow" data-row="${ri}">${keys}</div></div>`;
    }
  }

  // range handle for scaling selected keys
  let rangeHtml = '';
  const selItems = [...(app.selectedKeyObjs || [])];
  if (selItems.length) {
    const times = selItems.map((it) => it.key.t);
    const tMin = Math.min(...times), tMax = Math.max(...times);
    if (tMax - tMin > 1e-4) {
      // find row of first selected key
      let rowIdx = -1;
      selItems.forEach((it) => {
        const idx = rows.findIndex((r) => (r.kind === 'prop' || r.kind === 'nodeProp') && r.propInfo?.prop === it.prop || (r.kind === 'prop' && r.propInfo?.prop === it.prop) || (r.kind === 'nodeProp' && r.prop === it.prop));
        if (idx >= 0 && (rowIdx < 0 || idx < rowIdx)) rowIdx = idx;
      });
      // fallback find by prop
      if (rowIdx < 0) rowIdx = rows.findIndex((r) => (r.kind === 'prop' && r.propInfo.prop === selItems[0].prop) || (r.kind === 'nodeProp' && r.prop === selItems[0].prop));
      if (rowIdx >= 0) rangeHtml += `<div class="tl-key-range" data-range-row="${rowIdx}" style="left:${timeToPct(app, tMin)}%;width:${Math.max(0.5, timeToPct(app, tMax) - timeToPct(app, tMin))}%;top:${(rows.slice(0, rowIdx).reduce((s, r) => s + rowHeight(r), 0) + 9)}px"><div class="kr-h" data-act="scale-handle" title="拖动以按比例拉伸所选关键帧"></div></div>`;
    }
  }

  const totalH = topAccum;
  host.innerHTML = `
    <div class="timeline-wrap">
      <div class="tl-left">
        <div class="tl-left-head"><span>图层 · LAYERS</span><span>${comp.layers.length}</span></div>
        <div class="tl-left-scroll" id="tlLeftScroll"><div class="tl-left-inner" style="min-height:${Math.max(totalH, 1)}px">${leftHtml}</div></div>
      </div>
      <div class="tl-right">
        <div class="tl-ruler" id="tlRuler">${renderRuler(app)}</div>
        <div class="tl-track-scroll" id="tlTrackScroll">
          <div class="tl-track-inner" id="tlTrackInner" style="min-height:${Math.max(totalH, 1)}px;height:${Math.max(totalH, 1)}px">
            <div class="tl-grid-layer" style="position:absolute;inset:0;pointer-events:none">${gridLines}</div>
            ${rightHtml}
            ${dimHtml}
            ${rangeHtml}
            <div class="tl-playhead" id="tlPlayhead" style="left:${timeToPct(app, app.time)}%"></div>
          </div>
        </div>
      </div>
    </div>
  `;
  const ls = host.querySelector('#tlLeftScroll'), ts = host.querySelector('#tlTrackScroll');
  if (ls) ls.scrollTop = prevLeftScroll;
  if (ts) ts.scrollTop = prevTrackScroll;
  const info = document.getElementById('tlViewInfo');
  if (info) info.textContent = `${fmt(v.start, 2)}s – ${fmt(v.end, 2)}s`;
  const kc = document.getElementById('tlKeyCount');
  if (kc) kc.textContent = `${app.selectedKeyObjs?.size || 0} 个已选`;
  updateTimelinePlayhead(app);
  // focus rename input
  const renameInput = host.querySelector('.tl-name-edit');
  if (renameInput) {
    renameInput.focus(); renameInput.select();
    const finish = (commit) => {
      const layerId = app.editingNameId;
      const val = renameInput.value;
      if (commit && layerId && val.trim()) {
        app.editingNameId = null;
        app.renameLayer(layerId, val);
      } else {
        app.editingNameId = null;
        renderTimeline(app);
      }
    };
    renameInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      ev.stopPropagation();
    });
    renameInput.addEventListener('blur', () => { if (app.editingNameId) finish(true); });
    renameInput.addEventListener('click', (ev) => ev.stopPropagation());
    renameInput.addEventListener('dblclick', (ev) => ev.stopPropagation());
  }
}

export function updateTimelinePlayhead(app) {
  const host = document.getElementById('timelineView');
  if (!host) return;
  const v = app.timelineView;
  const pct = timeToPct(app, app.time);
  for (const id of ['tlPlayhead', 'tlRulerPlayhead']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.style.left = pct + '%';
    el.style.display = (pct >= -0.1 && pct <= 100.1) ? '' : 'none';
  }
  // update ruler work labels? not per frame
}

function setZoom(app, zoom, anchorTime = null) {
  const comp = app.comp;
  const dur = comp.duration;
  const span = clamp(dur / clamp(zoom, 1, 12), Math.min(0.5, dur), dur);
  const anchor = anchorTime ?? (app.timelineView.start + app.timelineView.end) / 2;
  let start = clamp(anchor - ((anchor - app.timelineView.start) / Math.max(1e-6, app.timelineView.end - app.timelineView.start)) * span, 0, Math.max(0, dur - span));
  app.timelineView = { start, end: start + span };
  renderTimelineControls(app);
  renderTimeline(app);
  if (app.bottomTab === 'curve') {
    // curve follows timeline view
    app.renderDock?.();
  }
}

export function bindTimeline(app) {
  const root = document.getElementById('timelineView');
  const controls = document.getElementById('dockControls');
  const getTimeFromClientX = (clientX) => {
    const inner = document.getElementById('tlTrackInner') || document.getElementById('tlRuler');
    if (!inner) return app.time;
    const r = inner.getBoundingClientRect();
    const pct = clamp((clientX - r.left) / Math.max(1, r.width), 0, 1) * 100;
    return pctToTime(app, pct);
  };
  const selectRowTarget = (row) => curveTargetForRow(app, row);
  const activateCurveRow = (ri, openCurve = false) => {
    const row = app._tlRows?.[ri];
    if (!row) return;
    const target = selectRowTarget(row);
    if (!target) return;
    app.curveTarget = target;
    if (openCurve) app.setBottomTab('curve');
    if (app.bottomTab === 'timeline') renderTimeline(app);
  };

  // dock controls
  if (controls) {
    controls.addEventListener('input', (e) => {
      if (e.target.dataset.tl === 'snap') { app.snapOn = e.target.checked; }
      if (e.target.dataset.tl === 'zoom') {
        app.snapOn = app.snapOn;
        setZoom(app, Number(e.target.value), app.time);
      }
    });
    controls.addEventListener('change', (e) => {
      if (e.target.dataset.tl === 'snap') app.snapOn = e.target.checked;
    });
    controls.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tl]');
      if (!b) return;
      const act = b.dataset.tl;
      if (act === 'zoom-in') setZoom(app, app.comp.duration / Math.max(0.01, app.timelineView.end - app.timelineView.start) * 1.45, app.time);
      else if (act === 'zoom-out') setZoom(app, app.comp.duration / Math.max(0.01, app.timelineView.end - app.timelineView.start) / 1.45, app.time);
      else if (act === 'fit') { app.timelineView = { start: 0, end: app.comp.duration }; renderTimelineControls(app); renderTimeline(app); }
      else if (act === 'delete-keys') app.deleteSelectedKeys();
    });
  }

  // tree/list interactions
  root.addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      const act = actEl.dataset.act;
      if (act === 'toggle-expand') {
        const id = actEl.dataset.layerId;
        if (app.expandedLayers.has(id)) app.expandedLayers.delete(id); else app.expandedLayers.add(id);
        renderTimeline(app);
        return;
      }
      if (act === 'toggle-eye') { app.setLayerEnabled(actEl.dataset.layerId, !(app.layerById(actEl.dataset.layerId)?.enabled !== false)); return; }
      if (act === 'toggle-lock') { app.setLayerLocked(actEl.dataset.layerId, !app.layerById(actEl.dataset.layerId)?.locked); return; }
      if (act === 'stopwatch-row') {
        e.stopPropagation();
        const layer = app.layerById(actEl.dataset.layerId);
        const prop = layer ? actEl.dataset.path.split('.').reduce((o, k) => o?.[k], layer) : null;
        if (!prop || !prop.keys) return;
        app.commit(() => {
          const cur = app.evalProp(prop, { layer, comp: app.comp });
          toggleStopwatch(prop, app.time, cur);
        });
        return;
      }
      if (act === 'stopwatch-node-row') {
        e.stopPropagation();
        const node = app.comp.nodes.nodes.find((n) => n.id === actEl.dataset.nodeId);
        const prop = node?.params?.[actEl.dataset.param];
        if (!prop || !Array.isArray(prop.keys)) return;
        app.commit(() => {
          const cur = app.evalProp(prop, { comp: app.comp, node });
          toggleStopwatch(prop, app.time, cur);
        });
        return;
      }
      if (act === 'select-curve-row') {
        const ri = Number(actEl.dataset.curveRow);
        activateCurveRow(ri, false);
        return;
      }
    }
    // layer row click
    const layerRow = e.target.closest('.tl-left-row.layer-row');
    if (layerRow) {
      app.selectLayer(layerRow.dataset.layerId, { additive: e.ctrlKey || e.metaKey, toggle: e.shiftKey });
      return;
    }
  });
  root.addEventListener('dblclick', (e) => {
    const nameEl = e.target.closest('[data-act="rename"]');
    if (nameEl) {
      app.editingNameId = nameEl.dataset.layerId;
      renderTimeline(app);
      return;
    }
    const curveRow = e.target.closest('[data-curve-row]');
    if (curveRow) { activateCurveRow(Number(curveRow.dataset.curveRow), true); return; }
    const layerRow = e.target.closest('.tl-left-row.layer-row');
    if (layerRow) {
      const id = layerRow.dataset.layerId;
      if (app.expandedLayers.has(id)) app.expandedLayers.delete(id); else app.expandedLayers.add(id);
      renderTimeline(app);
    }
  });

  // helper for prop lookup from row
  const propForRow = (ri) => {
    const row = app._tlRows?.[ri];
    if (!row) return null;
    if (row.kind === 'prop') return { prop: row.propInfo.prop, owner: { layer: row.layer, comp: app.comp }, row };
    if (row.kind === 'nodeProp') return { prop: row.prop, owner: { node: row.node, comp: app.comp }, row };
    return null;
  };

  root.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
  });

  root.addEventListener('pointerdown', (e) => {
    if (app.exportMode || e.button !== 0) return;
    const target = e.target;
    // stopwatch in rows handled by click, ignore pointerdown
    if (target.closest('.prop-stopwatch') || target.closest('.tl-row-actions') || target.closest('.tl-layer-caret')) return;

    // ruler scrubbing / work handles
    const ruler = target.closest('.tl-ruler');
    if (ruler) {
      const workHandle = target.closest('.tl-work-handle');
      if (workHandle) {
        e.preventDefault();
        app.beginTx();
        const which = workHandle.dataset.work;
        const move = (ev) => {
          let t = getTimeFromClientX(ev.clientX);
          t = clamp(t, 0, app.comp.duration);
          const frame = 1 / app.fps;
          t = Math.round(t / frame) * frame;
          if (which === 'start') app.comp.workStart = clamp(t, 0, (app.comp.workEnd ?? app.comp.duration) - frame);
          else app.comp.workEnd = clamp(t, (app.comp.workStart ?? 0) + frame, app.comp.duration);
          const rulerEl = document.getElementById('tlRuler');
          if (rulerEl) rulerEl.innerHTML = renderRuler(app);
          renderTimelineControls(app);
          const wd = [...root.querySelectorAll('.tl-grid-layer')]; // keep DOM
          app.requestRender();
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          app.endTx();
          renderTimeline(app);
          renderTimelineControls(app);
          app.updateTopProject?.();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        return;
      }
      e.preventDefault();
      if (app.playing) app.pause(false);
      const scrub = (ev) => { app.seek(getTimeFromClientX(ev.clientX) + 0, { pause: false }); app.time = app.snapTime(getTimeFromClientX(ev.clientX)); app.renderNow(); };
      let t0 = getTimeFromClientX(e.clientX);
      if (app.snapOn) t0 = app.snapTime(t0);
      app.time = clamp(t0, 0, app.comp.duration);
      app.renderNow();
      const move = (ev) => {
        let t = getTimeFromClientX(ev.clientX);
        if (app.snapOn) t = app.snapTime(t);
        app.time = clamp(t, 0, app.comp.duration);
        app.renderNow();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // trim handles
    const trim = target.closest('.trim-h');
    if (trim) {
      e.preventDefault(); e.stopPropagation();
      const layer = app.layerById(trim.dataset.layerId);
      if (!layer || layer.locked) return;
      const which = trim.dataset.trim;
      app.beginTx();
      const move = (ev) => {
        let t = getTimeFromClientX(ev.clientX);
        if (app.snapOn) t = app.snapTime(t, true);
        t = clamp(t, 0, app.comp.duration);
        const frame = 1 / app.fps;
        if (which === 'in') layer.inPoint = clamp(t, 0, (layer.outPoint ?? app.comp.duration) - frame);
        else layer.outPoint = clamp(t, (layer.inPoint ?? 0) + frame, app.comp.duration);
        app.liveEdit({ structure: true });
        app.syncTimeUI();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        app.endTx();
        app.refreshAll();
        app.renderNow();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // drag layer reorder
    const dragHandle = target.closest('[data-act="drag-layer"]');
    if (dragHandle) {
      e.preventDefault();
      const layerId = dragHandle.dataset.layerId;
      const startY = e.clientY;
      let dragging = false;
      const move = (ev) => {
        if (!dragging && Math.abs(ev.clientY - startY) > 4) { dragging = true; app.beginTx(); document.body.style.cursor = 'grabbing'; }
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        document.body.style.cursor = '';
        if (!dragging) return;
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const rowEl = el?.closest?.('.tl-left-row.layer-row');
        if (rowEl && rowEl.dataset.layerId !== layerId) {
          const targetLayer = app.layerById(rowEl.dataset.layerId);
          if (targetLayer) {
            const rect = rowEl.getBoundingClientRect();
            const beforeInVisual = ev.clientY < rect.top + rect.height / 2;
            const targetArrIdx = app.comp.layers.findIndex((l) => l.id === targetLayer.id);
            const insertArrayIdx = beforeInVisual ? targetArrIdx + 1 : targetArrIdx;
            app.reorderLayer(layerId, insertArrayIdx);
          }
        }
        app.endTx();
        app.refreshAll();
        app.renderNow();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // scale range handle
    const scaleHandle = target.closest('[data-act="scale-handle"]');
    if (scaleHandle) {
      e.preventDefault(); e.stopPropagation();
      const items = [...app.selectedKeyObjs];
      if (!items.length) return;
      app.beginTx();
      const times = items.map((it) => it.key.t);
      const tMin = Math.min(...times), tMax = Math.max(...times);
      const origT = new Map(items.map((it) => [it.key, it.key.t]));
      const r = document.getElementById('tlTrackInner').getBoundingClientRect();
      const move = (ev) => {
        const pct = clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1) * 100;
        let newEnd = pctToTime(app, pct);
        if (app.snapOn) newEnd = app.snapTime(newEnd, true);
        const factor = Math.max(0.02, (newEnd - tMin) / Math.max(1e-5, tMax - tMin));
        const props = new Set();
        for (const it of items) {
          it.key.t = clamp(tMin + (origT.get(it.key) - tMin) * factor, 0, app.comp.duration);
          props.add(it.prop);
        }
        for (const p of props) sortKeys(p);
        app.liveEdit({ structure: true });
        app.syncTimeUI();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        app.endTx();
        app.refreshAll();
        app.renderNow();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // key click / drag
    const keyEl = target.closest('.tl-key');
    if (keyEl) {
      e.preventDefault(); e.stopPropagation();
      const ri = Number(keyEl.dataset.row), kind = keyEl.dataset.kind;
      const row = app._tlRows?.[ri];
      if (!row) return;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const items = [];
      if (kind === 'summary') {
        const layer = row.layer;
        const t = Number(keyEl.dataset.t);
        for (const p of collectLayerProps(layer)) {
          for (const k of p.prop.keys || []) {
            if (Math.abs(k.t - t) < 5e-3) items.push({ key: k, prop: p.prop, owner: { layer, comp: app.comp }, layerId: layer.id, path: p.path });
          }
        }
      } else if (kind === 'propkey') {
        const info = propForRow(ri);
        if (!info) return;
        const ki = Number(keyEl.dataset.key);
        const k = info.prop.keys[ki];
        if (!k) return;
        items.push({ key: k, prop: info.prop, owner: info.owner, layerId: row.layer?.id, path: row.propInfo?.path || ('params.' + row.paramDef?.key) });
      }
      if (!items.length) return;
      const already = items.every((it) => app.selectedKeyObjs.has(it) || [...app.selectedKeyObjs].some((s) => s.key === it.key && s.prop === it.prop));
      if (additive) {
        for (const it of items) {
          const exists = [...app.selectedKeyObjs].find((s) => s.key === it.key && s.prop === it.prop);
          if (exists) app.selectedKeyObjs.delete(exists); else app.selectedKeyObjs.add(it);
        }
      } else if (!already) {
        app.selectedKeyObjs = new Set(items);
      }
      app.curveSelKey = null;
      // ensure curve target matches clicked prop for convenience
      if (kind === 'propkey') {
        const ct = curveTargetForRow(app, row);
        if (ct) app.curveTarget = ct;
      }
      const selSnapshot = [...app.selectedKeyObjs];
      const startX = e.clientX, startY = e.clientY;
      let dragging = false;
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) {
          dragging = true; app.beginTx();
          app._tlOrigTimes = new Map(selSnapshot.map((it) => [it.key, it.key.t]));
          app._tlKeyDragStartX = startX;
        }
        if (!dragging) return;
        const r = document.getElementById('tlTrackInner').getBoundingClientRect();
        const deltaT = ((ev.clientX - app._tlKeyDragStartX) / Math.max(1, r.width)) * (app.timelineView.end - app.timelineView.start);
        // snap based on first key
        const first = selSnapshot[0];
        let d = deltaT;
        let targetT = clamp(app._tlOrigTimes.get(first.key) + deltaT, 0, app.comp.duration);
        if (app.snapOn) targetT = app.snapTime(targetT, true);
        d = targetT - app._tlOrigTimes.get(first.key);
        const props = new Set();
        for (const it of selSnapshot) {
          it.key.t = clamp(app._tlOrigTimes.get(it.key) + d, 0, app.comp.duration);
          props.add(it.prop);
        }
        for (const p of props) sortKeys(p);
        app.liveEdit({ structure: true });
        app.syncTimeUI();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (dragging) {
          app.endTx();
          app.refreshAll();
          app.renderNow();
        } else {
          if (app.bottomTab === 'timeline') renderTimeline(app);
          if (app.bottomTab === 'curve') app.renderDock();
        }
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // empty tracks area -> marquee box select
    const trackArea = target.closest('#tlTrackInner');
    if (trackArea) {
      e.preventDefault();
      const innerRect = trackArea.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      let marquee = null;
      const move = (ev) => {
        if (!marquee) {
          if (Math.abs(ev.clientX - sx) < 3 && Math.abs(ev.clientY - sy) < 3) return;
          marquee = document.createElement('div');
          marquee.className = 'tl-marquee';
          trackArea.appendChild(marquee);
        }
        const x = Math.min(sx, ev.clientX), y = Math.min(sy, ev.clientY);
        const w = Math.abs(ev.clientX - sx), h = Math.abs(ev.clientY - sy);
        marquee.style.left = (x - innerRect.left) + 'px';
        marquee.style.top = (y - innerRect.top) + 'px';
        marquee.style.width = w + 'px'; marquee.style.height = h + 'px';
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (!marquee) {
          if (!e.shiftKey) {
            app.selectedKeyObjs.clear(); app.curveSelKey = null;
            renderTimeline(app);
            app.syncTimeUI();
          }
          return;
        }
        const rx = Math.min(sx, ev.clientX), ry = Math.min(sy, ev.clientY), rw = Math.abs(ev.clientX - sx), rh = Math.abs(ev.clientY - sy);
        const rect = { left: rx, top: ry, right: rx + rw, bottom: ry + rh };
        const chosen = [];
        root.querySelectorAll('.tl-key').forEach((el) => {
          if (el.dataset.kind === 'summary') return;
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          if (cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom) {
            const row = app._tlRows?.[Number(el.dataset.row)];
            const info = propForRow(Number(el.dataset.row));
            if (row && info) {
              const k = info.prop.keys[Number(el.dataset.key)];
              if (k) chosen.push({ key: k, prop: info.prop, owner: info.owner, layerId: row.layer?.id, path: row.propInfo?.path });
            }
          }
        });
        if (e.shiftKey) for (const c of chosen) app.selectedKeyObjs.add(c);
        else app.selectedKeyObjs = new Set(chosen);
        marquee.remove();
        renderTimeline(app);
        if (app.bottomTab === 'curve') app.renderDock();
        app.syncTimeUI();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }
  });

  // wheel zoom / scroll sync
  root.addEventListener('wheel', (e) => {
    const right = e.target.closest('.tl-right');
    if (right && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const t = getTimeFromClientX(e.clientX);
      const cur = app.comp.duration / Math.max(0.01, app.timelineView.end - app.timelineView.start);
      setZoom(app, cur * (e.deltaY < 0 ? 1.18 : 0.85), t);
    }
  }, { passive: false });

  root.addEventListener('scroll', (e) => {
    const target = e.target;
    if (target.id === 'tlLeftScroll') {
      const ts = document.getElementById('tlTrackScroll');
      if (ts && ts.scrollTop !== target.scrollTop) ts.scrollTop = target.scrollTop;
    } else if (target.id === 'tlTrackScroll') {
      const ls = document.getElementById('tlLeftScroll');
      if (ls && ls.scrollTop !== target.scrollTop) ls.scrollTop = target.scrollTop;
    }
  }, true);
}
