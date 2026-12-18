// Interactive Value Curve & Arc-Length Speed Curve Editor
// Displays final evaluated curves (including live expressions!), draggable keyframes,
// and interactive cubic bezier tangent handles!

import { resolvePropByPath } from '../model/schema.js';
import { evalProp } from '../anim/eval.js';
import { getScalarSegmentBezier, sampleKeyframeSpeed, sortKeyframes } from '../anim/keyframes.js';
import { invalidateParticleCache } from '../sim/particles.js';
import { collectAnimatedProps } from './timeline.js';
import { clamp } from '../core/math.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export class CurveEditorController {
  constructor(app) {
    this.app = app;
    this.svg = document.getElementById('curve-svg');
    this.wrap = document.getElementById('curve-wrap');
    this.propSelect = document.getElementById('curve-prop-select');
    this.exprBadge = document.getElementById('curve-expr-badge');
    this.mode = 'value'; // 'value' | 'speed'
    this.activeLayerId = null;
    this.activePropPath = null;
    this.dragState = null;

    this.propSelect.onchange = () => {
      const [lid, ...rest] = this.propSelect.value.split('::');
      this.activeLayerId = lid;
      this.activePropPath = rest.join('::');
      this.render();
    };
    window.addEventListener('pointermove', (e) => this._onMove(e));
    window.addEventListener('pointerup', () => this._onUp());
  }

  selectProperty(layerId, propPath) {
    this.activeLayerId = layerId;
    this.activePropPath = propPath;
    this.render();
  }

  setMode(mode) {
    this.mode = mode;
    document.getElementById('btn-curve-value')?.classList.toggle('active', mode === 'value');
    document.getElementById('btn-curve-speed')?.classList.toggle('active', mode === 'speed');
    this.render();
  }

  render() {
    const comp = this.app.getActiveComp();
    if (!comp) return;

    // Populate dropdown with all animated/expression properties of selected layer (or all layers!)
    const selLayers = comp.layers.filter((l) => this.app.selectedLayerIds.has(l.id));
    const sourceLayers = selLayers.length ? selLayers : comp.layers;
    const options = [];
    for (const l of sourceLayers) {
      for (const ap of collectAnimatedProps(l)) {
        options.push({ layer: l, ...ap, key: `${l.id}::${ap.path}` });
      }
    }

    const curKey = `${this.activeLayerId}::${this.activePropPath}`;
    let chosen = options.find((o) => o.key === curKey);
    if (!chosen && options.length > 0) {
      chosen = options[0];
      this.activeLayerId = chosen.layer.id;
      this.activePropPath = chosen.path;
    }

    this.propSelect.innerHTML = '';
    if (options.length === 0) {
      const o = document.createElement('option');
      o.textContent = '（暂无关键帧或表达式属性）';
      this.propSelect.appendChild(o);
      this.exprBadge.hidden = true;
      this.svg.innerHTML = '';
      const t = svgEl('text', { x: '50%', y: '50%', 'text-anchor': 'middle', fill: '#64748b', 'font-size': 12 });
      t.textContent = '请在属性检查器中打开属性的关键帧秒表或表达式，即可在此编辑曲线';
      this.svg.appendChild(t);
      return;
    }
    for (const o of options) {
      const opt = document.createElement('option');
      opt.value = o.key;
      opt.textContent = `${o.layer.name} › ${o.label}${o.prop.expression?.enabled ? ' (fx)' : ''}`;
      if (o.key === chosen.key) opt.selected = true;
      this.propSelect.appendChild(opt);
    }

    const { layer, prop, path } = chosen;
    const hasExpr = !!prop.expression?.enabled && !!prop.expression?.code?.trim();
    this.exprBadge.hidden = !hasExpr;

    const rect = this.wrap.getBoundingClientRect();
    const W = Math.max(420, rect.width || 800);
    const H = Math.max(150, rect.height || 180);
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.innerHTML = '';

    const padL = 52, padR = 20, padT = 16, padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const dur = Math.max(0.5, comp.duration);

    // Sample curve densely to determine Y bounds accurately across ALL vector channels (prevents Y/Z clipping!)
    const samples = 180;
    const pts = [];
    const vecDims = (this.mode === 'value' && Array.isArray(prop.value)) ? Math.min(3, prop.value.length) : 1;
    const evalFn = (t) => evalProp(comp, layer, path, prop, clamp(t, 0, dur));
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * dur;
      let yVal = 0;
      if (this.mode === 'speed') {
        yVal = sampleKeyframeSpeed(prop, t, evalFn);
        if (Number.isFinite(yVal)) {
          if (yVal < minY) minY = yVal;
          if (yVal > maxY) maxY = yVal;
        }
      } else {
        const v = evalFn(t);
        yVal = typeof v === 'number' ? v : Array.isArray(v) ? (v[0] ?? 0) : 0;
        if (Array.isArray(v)) {
          for (let ch = 0; ch < vecDims; ch++) {
            const cv = v[ch] ?? 0;
            if (Number.isFinite(cv)) {
              if (cv < minY) minY = cv;
              if (cv > maxY) maxY = cv;
            }
          }
        } else if (Number.isFinite(yVal)) {
          if (yVal < minY) minY = yVal;
          if (yVal > maxY) maxY = yVal;
        }
      }
      pts.push({ t, y: Number.isFinite(yVal) ? yVal : 0 });
    }
    if (!Number.isFinite(minY)) { minY = -1; maxY = 1; }
    if (this.mode === 'speed') minY = Math.min(0, minY);
    if (Math.abs(maxY - minY) < 1e-3) { minY -= 1; maxY += 1; }
    const padRange = (maxY - minY) * 0.14;
    if (this.mode === 'speed') {
      minY = 0; // Arc-length speed is non-negative; keep clean 0 baseline!
      maxY += padRange;
    } else {
      minY -= padRange;
      maxY += padRange;
    }

    const toX = (t) => padL + (t / dur) * plotW;
    const toY = (v) => padT + (1 - (v - minY) / (maxY - minY)) * plotH;
    this._view = { padL, padT, plotW, plotH, dur, minY, maxY, W, H, layer, prop, path };

    // Grid & axis labels
    const gridG = svgEl('g', { stroke: 'rgba(148,163,184,0.1)', 'stroke-width': 1 });
    for (let i = 0; i <= 4; i++) {
      const gy = padT + (plotH * i) / 4;
      const val = maxY - ((maxY - minY) * i) / 4;
      gridG.appendChild(svgEl('line', { x1: padL, y1: gy, x2: W - padR, y2: gy }));
      const lbl = svgEl('text', { x: padL - 6, y: gy + 3, 'text-anchor': 'end', fill: '#7e8aa0', 'font-size': 10, 'font-family': 'Consolas,monospace' });
      lbl.textContent = Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(1);
      this.svg.appendChild(lbl);
    }
    const tStep = dur <= 5 ? 0.5 : dur <= 15 ? 1 : 2;
    for (let t = 0; t <= dur + 0.001; t += tStep) {
      const gx = toX(t);
      gridG.appendChild(svgEl('line', { x1: gx, y1: padT, x2: gx, y2: H - padB }));
      const lbl = svgEl('text', { x: gx, y: H - 7, 'text-anchor': 'middle', fill: '#7e8aa0', 'font-size': 10, 'font-family': 'Consolas,monospace' });
      lbl.textContent = `${t.toFixed(tStep < 1 ? 1 : 0)}s`;
      this.svg.appendChild(lbl);
    }
    this.svg.insertBefore(gridG, this.svg.firstChild);

    // Zero baseline
    if (minY < 0 && maxY > 0) {
      this.svg.appendChild(svgEl('line', {
        x1: padL, y1: toY(0), x2: W - padR, y2: toY(0),
        stroke: 'rgba(148,163,184,0.28)', 'stroke-dasharray': '3 3',
      }));
    }

    // Playhead indicator
    const phX = toX(this.app.currentTime);
    this.svg.appendChild(svgEl('line', { x1: phX, y1: padT, x2: phX, y2: H - padB, stroke: '#f59e0b', 'stroke-width': 1.2, opacity: 0.75 }));

    // Final curve path (violet when expression-driven, amber for value, cyan for speed!)
    const strokeCol = hasExpr ? '#a78bfa' : this.mode === 'speed' ? '#38bdf8' : '#f59e0b';
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      d += `${i === 0 ? 'M' : 'L'}${toX(pts[i].t).toFixed(1)},${toY(pts[i].y).toFixed(1)} `;
    }
    this.svg.appendChild(svgEl('path', {
      d, fill: 'none', stroke: strokeCol, 'stroke-width': 2, 'stroke-linejoin': 'round',
    }));

    // For multi-dim vector properties in Value mode, plot Y (green) and Z (cyan) secondary curves + legend!
    if (this.mode === 'value' && Array.isArray(prop.value) && prop.value.length >= 2) {
      const colors = [strokeCol, '#4ade80', '#38bdf8'];
      const names = ['X', 'Y', 'Z'];
      for (let ch = 1; ch < vecDims; ch++) {
        let cd = '';
        for (let i = 0; i <= samples; i++) {
          const t = (i / samples) * dur;
          const v = evalFn(t);
          const cv = Array.isArray(v) ? (v[ch] ?? 0) : 0;
          const ny = clamp(toY(cv), padT, H - padB);
          cd += `${i === 0 ? 'M' : 'L'}${toX(t).toFixed(1)},${ny.toFixed(1)} `;
        }
        this.svg.appendChild(svgEl('path', { d: cd, fill: 'none', stroke: colors[ch], 'stroke-width': 1.4, opacity: 0.78 }));
      }
      for (let ch = 0; ch < vecDims; ch++) {
        const lx = W - padR - (vecDims - ch) * 28;
        const lg = svgEl('text', { x: lx, y: padT + 10, fill: colors[ch], 'font-size': 10, 'font-weight': 700, 'font-family': 'Consolas,monospace' });
        lg.textContent = names[ch];
        this.svg.appendChild(lg);
      }
    }

    // Draw interactive Keyframe points & Bezier tangent handles (Value mode scalar!)
    const kfs = (prop.keyframes || []).slice().sort((a, b) => a.time - b.time);
    if (this.mode === 'value' && typeof prop.value === 'number' && kfs.length >= 1) {
      for (let i = 0; i < kfs.length - 1; i++) {
        const a = kfs[i], b = kfs[i + 1];
        if (a.interpOut === 'hold') continue;
        const bez = getScalarSegmentBezier(a, b);
        const ax = toX(bez.p0[0]), ay = toY(bez.p0[1]);
        const h1x = toX(bez.p1[0]), h1y = toY(bez.p1[1]);
        const h2x = toX(bez.p2[0]), h2y = toY(bez.p2[1]);
        const bx = toX(bez.p3[0]), by = toY(bez.p3[1]);

        if (a.interpOut === 'bezier') {
          this.svg.appendChild(svgEl('line', { x1: ax, y1: ay, x2: h1x, y2: h1y, stroke: 'rgba(56,189,248,0.65)', 'stroke-width': 1 }));
          this.svg.appendChild(svgEl('circle', {
            cx: h1x, cy: h1y, r: 4, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1, style: 'cursor:pointer',
            'data-curve-h': 'out', 'data-kf-id': a.id, 'data-next-id': b.id,
          }));
        }
        if (b.interpIn === 'bezier') {
          this.svg.appendChild(svgEl('line', { x1: bx, y1: by, x2: h2x, y2: h2y, stroke: 'rgba(56,189,248,0.65)', 'stroke-width': 1 }));
          this.svg.appendChild(svgEl('circle', {
            cx: h2x, cy: h2y, r: 4, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1, style: 'cursor:pointer',
            'data-curve-h': 'in', 'data-kf-id': b.id, 'data-prev-id': a.id,
          }));
        }
      }
    }

    // Speed mode: horizontal cyan influence handles for dragging ease acceleration directly!
    if (this.mode === 'speed' && kfs.length >= 2) {
      for (let i = 0; i < kfs.length; i++) {
        const kf = kfs[i];
        const sVal = sampleKeyframeSpeed(prop, kf.time, evalFn);
        const kx = toX(kf.time);
        const ky = clamp(toY(sVal), padT, H - padB);
        if (i < kfs.length - 1 && kf.interpOut === 'bezier') {
          const next = kfs[i + 1];
          const hx = toX(kf.time + (next.time - kf.time) * clamp((kf.outInfluence ?? 33) / 100, 0.05, 0.95));
          this.svg.appendChild(svgEl('line', { x1: kx, y1: ky, x2: hx, y2: ky, stroke: 'rgba(56,189,248,0.65)', 'stroke-width': 1 }));
          this.svg.appendChild(svgEl('circle', {
            cx: hx, cy: ky, r: 4, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1, style: 'cursor:ew-resize',
            'data-curve-h': 'out', 'data-kf-id': kf.id, 'data-next-id': next.id,
          }));
        }
        if (i > 0 && kf.interpIn === 'bezier') {
          const prev = kfs[i - 1];
          const hx = toX(kf.time - (kf.time - prev.time) * clamp((kf.inInfluence ?? 33) / 100, 0.05, 0.95));
          this.svg.appendChild(svgEl('line', { x1: kx, y1: ky, x2: hx, y2: ky, stroke: 'rgba(56,189,248,0.65)', 'stroke-width': 1 }));
          this.svg.appendChild(svgEl('circle', {
            cx: hx, cy: ky, r: 4, fill: '#38bdf8', stroke: '#0c0e12', 'stroke-width': 1, style: 'cursor:ew-resize',
            'data-curve-h': 'in', 'data-kf-id': kf.id, 'data-prev-id': prev.id,
          }));
        }
      }
    }

    for (const kf of kfs) {
      const val = this.mode === 'speed'
        ? sampleKeyframeSpeed(prop, kf.time, evalFn)
        : (typeof kf.value === 'number' ? kf.value : Array.isArray(kf.value) ? (kf.value[0] ?? 0) : 0);
      const kx = toX(kf.time);
      const ky = clamp(toY(val), padT, H - padB);
      const pt = svgEl('circle', {
        cx: kx, cy: ky, r: 5,
        fill: '#fde047', stroke: '#0c0e12', 'stroke-width': 1.5,
        style: 'cursor:move',
      });
      pt.onpointerdown = (e) => {
        e.stopPropagation();
        this.app.timeline.selectedKfs.clear();
        this.app.timeline.selectedKfs.set(kf.id, { layerId: layer.id, propPath: path, kf });
        this.syncInterpDropdowns();
        this.app.history.beginTransaction(this.app.project, '编辑曲线关键帧');
        this.dragState = { kind: 'kf', kf, origT: kf.time, origV: kf.value, startX: e.clientX, startY: e.clientY };
      };
      this.svg.appendChild(pt);
    }

    // Bind handle drags
    this.svg.querySelectorAll('[data-curve-h]').forEach((el) => {
      el.onpointerdown = (e) => {
        e.stopPropagation();
        const dir = el.getAttribute('data-curve-h');
        const kf = kfs.find((k) => k.id === el.getAttribute('data-kf-id'));
        const otherId = dir === 'out' ? el.getAttribute('data-next-id') : el.getAttribute('data-prev-id');
        const other = kfs.find((k) => k.id === otherId);
        if (!kf || !other) return;
        this.app.history.beginTransaction(this.app.project, '编辑曲线切线');
        this.dragState = { kind: 'handle', dir, kf, other };
      };
    });
    this.syncInterpDropdowns();
  }

  syncInterpDropdowns() {
    const inSel = document.getElementById('curve-interp-in');
    const outSel = document.getElementById('curve-interp-out');
    if (!inSel || !outSel) return;
    const sel = [...this.app.timeline.selectedKfs.values()][0]?.kf;
    const fallback = this._view?.prop?.keyframes?.find((k) => Math.abs(k.time - this.app.currentTime) < 0.08);
    const kf = sel || fallback;
    if (!kf) return;
    inSel.value = kf.interpIn || 'linear';
    outSel.value = kf.interpOut || 'linear';
  }

  _onMove(e) {
    if (!this.dragState || !this._view) return;
    const v = this._view;
    const rect = this.svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const t = clamp(((mx - v.padL) / Math.max(1, v.plotW)) * v.dur, 0, v.dur);
    const val = v.maxY - ((my - v.padT) / Math.max(1, v.plotH)) * (v.maxY - v.minY);

    if (this.dragState.kind === 'kf') {
      const kf = this.dragState.kf;
      const comp = this.app.getActiveComp();
      kf.time = (this.app.timeline.snapEnabled && comp?.fps > 0 && !e.shiftKey)
        ? clamp(Math.round(t * comp.fps) / comp.fps, 0, v.dur)
        : t;
      if (this.mode === 'value') {
        if (typeof kf.value === 'number') kf.value = val;
        else if (Array.isArray(kf.value)) kf.value[0] = val;
      }
      this.render();
      this.app.renderNow(false);
    } else if (this.dragState.kind === 'handle') {
      const { dir, kf, other } = this.dragState;
      const segDt = Math.max(1e-4, Math.abs(other.time - kf.time));
      const dtHandle = dir === 'out' ? clamp(t - kf.time, segDt * 0.05, segDt * 0.95) : clamp(kf.time - t, segDt * 0.05, segDt * 0.95);
      const inf = clamp((dtHandle / segDt) * 100, 5, 95);
      if (this.mode === 'value') {
        const dvHandle = dir === 'out' ? (val - kf.value) : (kf.value - val);
        const slope = dvHandle / dtHandle;
        if (dir === 'out') {
          kf.interpOut = 'bezier';
          kf.outInfluence = inf;
          kf.outSpeed = slope;
        } else {
          kf.interpIn = 'bezier';
          kf.inInfluence = inf;
          kf.inSpeed = slope;
        }
      } else {
        // Speed mode: adjust influence fraction horizontally (keeping slope smooth at ease endpoints!)
        if (dir === 'out') {
          kf.interpOut = 'bezier';
          kf.outInfluence = inf;
        } else {
          kf.interpIn = 'bezier';
          kf.inInfluence = inf;
        }
      }
      this.render();
      this.app.renderNow(false);
    }
  }

  _onUp() {
    if (!this.dragState) return;
    if (this.dragState.kind === 'kf' && this._view?.prop) {
      sortKeyframes(this._view.prop.keyframes);
    }
    this.dragState = null;
    invalidateParticleCache();
    this.app.compositor.invalidateAllCaches();
    this.app.history.commitTransaction(this.app.project);
    this.app.refreshTimeline();
    this.app.syncInspectorValues();
    this.app.refreshUndoButtons();
  }
}
