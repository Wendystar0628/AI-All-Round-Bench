import { AnimProp, InterpolationType, Keyframe, Layer, PropValue, Vec3 } from '../core/types';
import { clamp, lerp } from '../core/math';
import { applyEasyEase, evaluateKeyframes, evaluatePropertySpeed, sortKeyframes } from '../core/animation';
import { EvalContext } from '../core/expressions';
import { EditorStore, listLayerAnimProps } from './store';

const CHANNEL_COLORS = ['#f59e0b', '#ef4444', '#22c55e', '#38bdf8'];

export class GraphPanel {
  private container: HTMLElement;
  private store: EditorStore;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private propSelect!: HTMLSelectElement;
  private chanSelect!: HTMLSelectElement;
  private inTypeSel!: HTMLSelectElement;
  private outTypeSel!: HTMLSelectElement;
  private infoEl!: HTMLElement;
  private activeChannel: number | 'all' = 'all';

  private viewMinV = -10;
  private viewMaxV = 110;
  private drag: {
    kind: 'kf' | 'outHandle' | 'inHandle' | 'scrub';
    kfIdx: number;
    channel: number;
    segNextIdx?: number;
  } | null = null;

  constructor(container: HTMLElement, store: EditorStore) {
    this.container = container;
    this.store = store;
    this.buildDOM();
    this.bindEvents();
  }

  private buildDOM(): void {
    this.container.innerHTML = `
      <div class="graph-toolbar">
        <div class="graph-left">
          <span class="panel-mini-title">曲线属性</span>
          <select id="graph-prop-sel" name="graph-prop-sel" class="mini-select"></select>
          <select id="graph-chan-sel" name="graph-chan-sel" class="mini-select" title="筛选显示/编辑的分量通道">
            <option value="all">全部通道</option>
            <option value="0">X / R</option>
            <option value="1">Y / G</option>
            <option value="2">Z / B</option>
          </select>
          <div class="seg-group">
            <button class="seg-btn active" id="graph-mode-val">值曲线</button>
            <button class="seg-btn" id="graph-mode-spd">速度曲线</button>
          </div>
          <span class="graph-sep">进入</span>
          <select id="gr-in-type" name="gr-in-type" class="mini-select" title="单独设置进入插值">
            <option value="linear">线性</option>
            <option value="bezier">贝塞尔</option>
            <option value="hold">定格</option>
          </select>
          <span class="graph-sep">离开</span>
          <select id="gr-out-type" name="gr-out-type" class="mini-select" title="单独设置离开插值">
            <option value="linear">线性</option>
            <option value="bezier">贝塞尔</option>
            <option value="hold">定格</option>
          </select>
        </div>
        <div class="graph-right">
          <button class="mini-btn" id="gr-ease">F9 缓入缓出</button>
          <button class="mini-btn" id="gr-linear">线性</button>
          <button class="mini-btn" id="gr-hold">定格</button>
          <button class="mini-btn" id="gr-sp-curve" title="为位置关键帧生成平滑空间路径手柄">空间曲线</button>
          <button class="mini-btn" id="gr-sp-lin" title="位置空间路径设为直线/尖角">空间直线</button>
          <span class="graph-info" id="graph-info"></span>
        </div>
      </div>
      <div class="graph-canvas-wrap" id="graph-canvas-wrap">
        <canvas id="graph-canvas"></canvas>
      </div>
    `;

    this.propSelect = this.container.querySelector('#graph-prop-sel')!;
    this.chanSelect = this.container.querySelector('#graph-chan-sel')!;
    this.inTypeSel = this.container.querySelector('#gr-in-type')!;
    this.outTypeSel = this.container.querySelector('#gr-out-type')!;
    this.canvas = this.container.querySelector('#graph-canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.infoEl = this.container.querySelector('#graph-info')!;

    this.propSelect.addEventListener('change', () => {
      const [layerId, propPath] = this.propSelect.value.split('||');
      if (layerId && propPath) {
        this.store.graphTarget = { layerId, propPath, propLabel: this.propSelect.selectedOptions[0]?.textContent || '' };
        this.activeChannel = 'all';
        this.chanSelect.value = 'all';
        this.render();
      }
    });

    this.chanSelect.addEventListener('change', () => {
      const v = this.chanSelect.value;
      this.activeChannel = v === 'all' ? 'all' : Number(v);
      this.render();
    });

    this.container.querySelector('#graph-mode-val')!.addEventListener('click', () => {
      this.store.graphMode = 'value';
      this.render();
    });
    this.container.querySelector('#graph-mode-spd')!.addEventListener('click', () => {
      this.store.graphMode = 'speed';
      this.render();
    });

    const getTargetKfs = () => {
      const target = this.resolveActiveProp();
      if (!target) return { target: null, kfs: [] as Keyframe[] };
      const sel = target.prop.keyframes.filter((k) => this.store.selectedKeyframeIds.has(k.id));
      return { target, kfs: sel.length > 0 ? sel : target.prop.keyframes };
    };

    const applyMode = (m: 'ease' | 'easeIn' | 'easeOut' | 'linear' | 'hold') => {
      const { kfs } = getTargetKfs();
      if (kfs.length === 0) return;
      this.store.beginEdit();
      kfs.forEach((k) => applyEasyEase(k, m));
      this.store.commitEdit();
    };
    this.container.querySelector('#gr-ease')!.addEventListener('click', () => applyMode('ease'));
    this.container.querySelector('#gr-linear')!.addEventListener('click', () => applyMode('linear'));
    this.container.querySelector('#gr-hold')!.addEventListener('click', () => applyMode('hold'));

    // Independent Entering / Leaving temporal interpolation (2.3)
    this.inTypeSel.addEventListener('change', () => {
      const { kfs } = getTargetKfs();
      if (kfs.length === 0) return;
      this.store.beginEdit();
      const t = this.inTypeSel.value as InterpolationType;
      for (const k of kfs) {
        k.inType = t;
        if (t === 'bezier') k.inHandle = [0.58, 1.0];
        if (t === 'linear') k.inHandle = [0.667, 0.667];
      }
      this.store.commitEdit();
    });
    this.outTypeSel.addEventListener('change', () => {
      const { kfs } = getTargetKfs();
      if (kfs.length === 0) return;
      this.store.beginEdit();
      const t = this.outTypeSel.value as InterpolationType;
      for (const k of kfs) {
        k.outType = t;
        if (t === 'bezier') k.outHandle = [0.42, 0.0];
        if (t === 'linear') k.outHandle = [0.333, 0.333];
      }
      this.store.commitEdit();
    });

    // Spatial Path Curve / Linear toggles (2.3)
    this.container.querySelector('#gr-sp-curve')!.addEventListener('click', () => {
      const { target, kfs } = getTargetKfs();
      if (!target || !target.isSpatial) { this.store.showToast('空间路径仅适用于位置/目标点属性'); return; }
      this.store.beginEdit();
      const all = target.prop.keyframes;
      for (const k of kfs) {
        const idx = all.indexOf(k);
        const prev = all[Math.max(0, idx - 1)].value as Vec3;
        const next = all[Math.min(all.length - 1, idx + 1)].value as Vec3;
        const dir: Vec3 = [(next[0] - prev[0]) * 0.22, (next[1] - prev[1]) * 0.22 - 45, ((next[2] ?? 0) - (prev[2] ?? 0)) * 0.22];
        k.spatialLinear = false;
        k.spatialBroken = false;
        k.outSpatialTangent = [dir[0], dir[1], dir[2]];
        k.inSpatialTangent = [-dir[0], -dir[1], -dir[2]];
      }
      this.store.commitEdit();
      this.store.showToast('已生成空间贝塞尔曲线手柄（可在画布直接拖拽调节，Alt 拖动可断开成尖角）');
    });
    this.container.querySelector('#gr-sp-lin')!.addEventListener('click', () => {
      const { target, kfs } = getTargetKfs();
      if (!target || !target.isSpatial) return;
      this.store.beginEdit();
      for (const k of kfs) {
        k.spatialLinear = true;
        k.inSpatialTangent = [0, 0, 0];
        k.outSpatialTangent = [0, 0, 0];
      }
      this.store.commitEdit();
      this.store.showToast('已将所选位置关键帧设为空间直线');
    });
  }

  private resolveActiveProp(): { layer: Layer; prop: AnimProp<any>; path: string; label: string; isSpatial: boolean } | null {
    const comp = this.store.getActiveComp();
    if (this.store.graphTarget) {
      const l = comp.layers.find((x) => x.id === this.store.graphTarget!.layerId);
      if (l) {
        const found = listLayerAnimProps(l).find((p) => p.path === this.store.graphTarget!.propPath);
        if (found && found.prop.type !== 'path') return { layer: l, ...found };
      }
    }
    const sel = this.store.getPrimarySelectedLayer() ?? comp.layers[0];
    if (!sel) return null;
    const props = listLayerAnimProps(sel).filter((p) => p.prop.type !== 'path');
    const anim = props.find((p) => p.prop.animated || p.prop.expressionEnabled) ?? props[0];
    return anim ? { layer: sel, ...anim } : null;
  }

  public syncPropDropdown(): void {
    const comp = this.store.getActiveComp();
    const selLayers = this.store.getSelectedLayers();
    const ordered = [
      ...selLayers,
      ...comp.layers.filter((l) => !this.store.selectedLayerIds.has(l.id)),
    ];
    const options: string[] = [];
    for (const l of ordered) {
      const isSel = this.store.selectedLayerIds.has(l.id);
      for (const p of listLayerAnimProps(l)) {
        if (p.prop.type === 'path') continue;
        const isCurrentTarget = this.store.graphTarget?.layerId === l.id && this.store.graphTarget?.propPath === p.path;
        if (isCurrentTarget || p.prop.animated || p.prop.expressionEnabled || (isSel && (p.path === 'position' || p.path === 'rotation' || p.path === 'opacity'))) {
          const badge = p.prop.expressionEnabled ? ' [fx]' : p.prop.animated ? ` (${p.prop.keyframes.length}帧)` : '';
          options.push(`<option value="${l.id}||${p.path}">${l.name} · ${p.label}${badge}</option>`);
        }
      }
    }
    this.propSelect.innerHTML = options.join('');
    const active = this.resolveActiveProp();
    if (active) {
      this.propSelect.value = `${active.layer.id}||${active.path}`;
    }
  }

  private getPlotRect(w: number, h: number) {
    return { x0: 54, y0: 18, x1: w - 18, y1: h - 26 };
  }

  private timeToX(t: number, rect: { x0: number; x1: number }, dur: number): number {
    return lerp(rect.x0, rect.x1, t / Math.max(0.1, dur));
  }

  private xToTime(x: number, rect: { x0: number; x1: number }, dur: number): number {
    return clamp(((x - rect.x0) / Math.max(1, rect.x1 - rect.x0)) * dur, 0, dur);
  }

  private valToY(v: number, rect: { y0: number; y1: number }): number {
    const f = (v - this.viewMinV) / Math.max(1e-4, this.viewMaxV - this.viewMinV);
    return lerp(rect.y1, rect.y0, f);
  }

  private yToVal(y: number, rect: { y0: number; y1: number }): number {
    const f = (rect.y1 - y) / Math.max(1, rect.y1 - rect.y0);
    return lerp(this.viewMinV, this.viewMaxV, f);
  }

  private getVisibleChannels(prop: AnimProp<any>, isSpeed: boolean): number[] {
    const numChannels = isSpeed ? 1 : prop.type === 'scalar' ? 1 : prop.type === 'vec2' ? 2 : 3;
    if (isSpeed || numChannels === 1 || this.activeChannel === 'all') {
      return Array.from({ length: numChannels }, (_, i) => i);
    }
    const c = clamp(this.activeChannel, 0, numChannels - 1);
    return [c];
  }

  private readChanVal(val: PropValue, ch: number): number {
    if (typeof val === 'number') return val;
    if (Array.isArray(val)) return Number(val[ch] ?? val[0] ?? 0);
    return 0;
  }

  private segmentAverageSpeed(k0: Keyframe, k1: Keyframe): number {
    const dt = Math.max(1e-4, k1.time - k0.time);
    const v0 = k0.value, v1 = k1.value;
    if (typeof v0 === 'number' && typeof v1 === 'number') {
      return Math.abs(v1 - v0) / dt;
    }
    if (Array.isArray(v0) && Array.isArray(v1)) {
      let sumSq = 0;
      for (let i = 0; i < v0.length; i++) {
        const d = Number(v1[i] ?? 0) - Number(v0[i] ?? 0);
        sumSq += d * d;
      }
      return Math.sqrt(sumSq) / dt;
    }
    return 0;
  }

  public render(): void {
    this.syncPropDropdown();
    this.container.querySelector('#graph-mode-val')?.classList.toggle('active', this.store.graphMode === 'value');
    this.container.querySelector('#graph-mode-spd')?.classList.toggle('active', this.store.graphMode === 'speed');

    const wrap = this.container.querySelector('#graph-canvas-wrap') as HTMLElement;
    if (!wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(120, wrap.clientWidth);
    const h = Math.max(100, wrap.clientHeight);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0f131a';
    ctx.fillRect(0, 0, w, h);

    const comp = this.store.getActiveComp();
    const target = this.resolveActiveProp();
    if (!target) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px "Microsoft YaHei", sans-serif';
      ctx.fillText('请选择一个带有关键帧或表达式的属性查看曲线', 24, 48);
      return;
    }

    const { layer, prop, path, isSpatial } = target;
    const isSpeed = this.store.graphMode === 'speed';
    const numChannels = isSpeed ? 1 : prop.type === 'scalar' ? 1 : prop.type === 'vec2' ? 2 : 3;

    // Show/hide channel selector for multi-channel properties in Value Graph
    this.chanSelect.style.display = !isSpeed && numChannels > 1 ? '' : 'none';
    if (typeof this.activeChannel === 'number' && this.activeChannel >= numChannels) {
      this.activeChannel = 'all';
      this.chanSelect.value = 'all';
    }

    // Sync Entering / Leaving interpolation dropdowns to currently selected keyframe
    const selKf = prop.keyframes.find((k) => this.store.selectedKeyframeIds.has(k.id)) ?? prop.keyframes[0];
    if (selKf) {
      this.inTypeSel.value = selKf.inType;
      this.outTypeSel.value = selKf.outType;
    }

    const visibleChans = this.getVisibleChannels(prop, isSpeed);
    const rect = this.getPlotRect(w, h);
    const ec = new EvalContext(comp, this.store.project);
    const samples = 220;

    // Sample curve(s) across comp.duration
    const kfCurves: number[][] = Array.from({ length: numChannels }, () => []);
    const exprCurves: number[][] = Array.from({ length: numChannels }, () => []);
    let minV = Infinity, maxV = -Infinity;

    const evalFinal = (t: number): PropValue => ec.evaluateProp(layer, prop, path, t, isSpatial);
    const evalBase = (t: number): PropValue => evaluateKeyframes(prop, t, isSpatial);

    for (let s = 0; s <= samples; s++) {
      const t = (s / samples) * comp.duration;
      if (isSpeed) {
        const spBase = evaluatePropertySpeed(evalBase, prop, t, isSpatial);
        const spFinal = prop.expressionEnabled ? evaluatePropertySpeed(evalFinal, prop, t, isSpatial) : spBase;
        kfCurves[0].push(spBase);
        exprCurves[0].push(spFinal);
        minV = Math.min(minV, spBase, spFinal);
        maxV = Math.max(maxV, spBase, spFinal);
      } else {
        const vb = evalBase(t);
        const vf = prop.expressionEnabled ? evalFinal(t) : vb;
        for (const c of visibleChans) {
          const bNum = this.readChanVal(vb, c);
          const fNum = this.readChanVal(vf, c);
          kfCurves[c].push(bNum);
          exprCurves[c].push(fNum);
          minV = Math.min(minV, bNum, fNum);
          maxV = Math.max(maxV, bNum, fNum);
        }
      }
    }

    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) { minV = 0; maxV = 100; }
    if (Math.abs(maxV - minV) < 1e-3) { minV -= 10; maxV += 10; }
    const pad = (maxV - minV) * 0.18;
    if (!this.drag) {
      this.viewMinV = isSpeed ? Math.min(0, minV - pad * 0.25) : minV - pad;
      this.viewMaxV = maxV + pad;
    }

    // Draw Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.fillStyle = '#64748b';
    ctx.font = '10px "Consolas", monospace';
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const y = lerp(rect.y1, rect.y0, f);
      const val = lerp(this.viewMinV, this.viewMaxV, f);
      ctx.beginPath(); ctx.moveTo(rect.x0, y); ctx.lineTo(rect.x1, y); ctx.stroke();
      ctx.fillText(val.toFixed(Math.abs(val) >= 100 ? 0 : 1), 6, y + 3);
    }
    const secStep = comp.duration > 12 ? 2 : 1;
    for (let s = 0; s <= comp.duration + 0.01; s += secStep) {
      const x = this.timeToX(s, rect, comp.duration);
      ctx.beginPath(); ctx.moveTo(x, rect.y0); ctx.lineTo(x, rect.y1); ctx.stroke();
      ctx.fillText(`${s}s`, x - 6, h - 8);
    }

    // Plot Base Keyframe Curves
    for (const c of visibleChans) {
      ctx.strokeStyle = isSpeed ? '#38bdf8' : (numChannels === 1 ? CHANNEL_COLORS[0] : CHANNEL_COLORS[c + 1]);
      ctx.lineWidth = prop.expressionEnabled ? 1.2 : 2.0;
      ctx.globalAlpha = prop.expressionEnabled ? 0.42 : 1.0;
      ctx.beginPath();
      for (let s = 0; s <= samples; s++) {
        const x = lerp(rect.x0, rect.x1, s / samples);
        const y = this.valToY(kfCurves[c][s], rect);
        if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1.0;

    // Plot Expression Final Evaluated Curve (2.4!)
    if (prop.expressionEnabled) {
      for (const c of visibleChans) {
        ctx.strokeStyle = c === 0 ? '#22d3ee' : c === 1 ? '#a3e635' : '#f472b6';
        ctx.lineWidth = 2.1;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        for (let s = 0; s <= samples; s++) {
          const x = lerp(rect.x0, rect.x1, s / samples);
          const y = this.valToY(exprCurves[c][s], rect);
          if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Draw Interactive Keyframes & Cubic Bezier Handles!
    const kfs = prop.keyframes;
    if (prop.animated && kfs.length > 0) {
      const handleChan = visibleChans[0];
      for (let ki = 0; ki < kfs.length; ki++) {
        const kf = kfs[ki];
        const kx = this.timeToX(kf.time, rect, comp.duration);
        const sel = this.store.selectedKeyframeIds.has(kf.id);

        // Draw outgoing & incoming Bezier handles (in BOTH Value Graph AND Speed Graph!)
        if (ki < kfs.length - 1 && kf.outType !== 'hold') {
          const nextKf = kfs[ki + 1];
          const nx = this.timeToX(nextKf.time, rect, comp.duration);
          if (isSpeed) {
            const avgSpd = this.segmentAverageSpeed(kf, nextKf);
            const outSpd = Math.max(0, avgSpd * (kf.outHandle[1] / Math.max(0.02, kf.outHandle[0])));
            const inSpd = Math.max(0, avgSpd * ((1 - nextKf.inHandle[1]) / Math.max(0.02, 1 - nextKf.inHandle[0])));
            const kyOut = this.valToY(outSpd, rect);
            const nyIn = this.valToY(inSpd, rect);
            const outHX = lerp(kx, nx, kf.outHandle[0]);
            const inHX = lerp(kx, nx, nextKf.inHandle[0]);

            ctx.strokeStyle = 'rgba(250,204,21,0.8)';
            ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(kx, kyOut); ctx.lineTo(outHX, kyOut); ctx.stroke();
            ctx.fillStyle = '#fde047';
            ctx.beginPath(); ctx.arc(outHX, kyOut, 4.5, 0, Math.PI * 2); ctx.fill();

            ctx.strokeStyle = 'rgba(56,189,248,0.8)';
            ctx.beginPath(); ctx.moveTo(nx, nyIn); ctx.lineTo(inHX, nyIn); ctx.stroke();
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath(); ctx.arc(inHX, nyIn, 4.5, 0, Math.PI * 2); ctx.fill();
          } else {
            const ky = this.valToY(this.readChanVal(kf.value, handleChan), rect);
            const ny = this.valToY(this.readChanVal(nextKf.value, handleChan), rect);
            const outHX = lerp(kx, nx, kf.outHandle[0]);
            const outHY = lerp(ky, ny, kf.outHandle[1]);
            ctx.strokeStyle = 'rgba(250,204,21,0.75)';
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(outHX, outHY); ctx.stroke();
            ctx.fillStyle = '#fde047';
            ctx.beginPath(); ctx.arc(outHX, outHY, 4, 0, Math.PI * 2); ctx.fill();

            const inHX = lerp(kx, nx, nextKf.inHandle[0]);
            const inHY = lerp(ky, ny, nextKf.inHandle[1]);
            ctx.strokeStyle = 'rgba(56,189,248,0.75)';
            ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(inHX, inHY); ctx.stroke();
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath(); ctx.arc(inHX, inHY, 4, 0, Math.PI * 2); ctx.fill();
          }
        }

        // Keyframe node(s) across all visible channels
        for (const c of visibleChans) {
          const val0 = isSpeed
            ? evaluatePropertySpeed(evalBase, prop, kf.time + 1e-3, isSpatial)
            : this.readChanVal(kf.value, c);
          const ky = this.valToY(val0, rect);
          ctx.fillStyle = sel ? '#38bdf8' : (isSpeed || numChannels === 1 ? '#f59e0b' : CHANNEL_COLORS[c + 1]);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(kx, ky, 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
    }

    // Playhead vertical line
    const phX = this.timeToX(this.store.currentTime, rect, comp.duration);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(phX, rect.y0); ctx.lineTo(phX, rect.y1); ctx.stroke();

    this.infoEl.textContent = isSpeed
      ? (isSpatial ? '沿空间路径速率 (单位/秒) · 横拖影响力/竖拖速度' : '变化速率 (单位/秒) · 横拖影响力/竖拖速度')
      : (prop.expressionEnabled ? '虚线 = 表达式最终曲线 · 实线 = 关键帧基线' : '拖动任意通道关键帧或黄/蓝手柄编辑时间缓动');
  }

  private bindEvents(): void {
    const getPos = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.store.isExportMode) return;
      const target = this.resolveActiveProp();
      if (!target) return;
      const comp = this.store.getActiveComp();
      const { x, y, w, h } = getPos(e);
      const rect = this.getPlotRect(w, h);
      const isSpeed = this.store.graphMode === 'speed';
      const kfs = target.prop.keyframes;
      const visibleChans = this.getVisibleChannels(target.prop, isSpeed);
      const handleChan = visibleChans[0];

      if (target.prop.animated) {
        // Test Bezier handles first (in BOTH Value & Speed Graph!)
        for (let ki = 0; ki < kfs.length - 1; ki++) {
          const k0 = kfs[ki], k1 = kfs[ki + 1];
          if (k0.outType === 'hold') continue;
          const kx = this.timeToX(k0.time, rect, comp.duration);
          const nx = this.timeToX(k1.time, rect, comp.duration);
          let outHX: number, outHY: number, inHX: number, inHY: number;
          if (isSpeed) {
            const avgSpd = this.segmentAverageSpeed(k0, k1);
            const outSpd = Math.max(0, avgSpd * (k0.outHandle[1] / Math.max(0.02, k0.outHandle[0])));
            const inSpd = Math.max(0, avgSpd * ((1 - k1.inHandle[1]) / Math.max(0.02, 1 - k1.inHandle[0])));
            outHX = lerp(kx, nx, k0.outHandle[0]);
            outHY = this.valToY(outSpd, rect);
            inHX = lerp(kx, nx, k1.inHandle[0]);
            inHY = this.valToY(inSpd, rect);
          } else {
            const ky = this.valToY(this.readChanVal(k0.value, handleChan), rect);
            const ny = this.valToY(this.readChanVal(k1.value, handleChan), rect);
            outHX = lerp(kx, nx, k0.outHandle[0]);
            outHY = lerp(ky, ny, k0.outHandle[1]);
            inHX = lerp(kx, nx, k1.inHandle[0]);
            inHY = lerp(ky, ny, k1.inHandle[1]);
          }

          if (Math.hypot(x - outHX, y - outHY) < 11) {
            this.store.beginEdit();
            k0.outType = 'bezier';
            this.drag = { kind: 'outHandle', kfIdx: ki, channel: handleChan, segNextIdx: ki + 1 };
            return;
          }
          if (Math.hypot(x - inHX, y - inHY) < 11) {
            this.store.beginEdit();
            k1.inType = 'bezier';
            this.drag = { kind: 'inHandle', kfIdx: ki + 1, channel: handleChan, segNextIdx: ki };
            return;
          }
        }
      }

      // Test Keyframe points across all visible channels (closest hit wins!)
      if (target.prop.animated) {
        const evalBase = (t: number) => evaluateKeyframes(target.prop, t, target.isSpatial);
        let bestHit: { ki: number; ch: number; dist: number } | null = null;
        for (let ki = 0; ki < kfs.length; ki++) {
          const kf = kfs[ki];
          const kx = this.timeToX(kf.time, rect, comp.duration);
          for (const ch of visibleChans) {
            const v0 = isSpeed
              ? evaluatePropertySpeed(evalBase, target.prop, kf.time + 1e-3, target.isSpatial)
              : this.readChanVal(kf.value, ch);
            const ky = this.valToY(v0, rect);
            const d = Math.hypot(x - kx, y - ky);
            if (d < 12 && (!bestHit || d < bestHit.dist)) {
              bestHit = { ki, ch, dist: d };
            }
          }
        }
        if (bestHit) {
          const kf = kfs[bestHit.ki];
          if (!e.shiftKey) this.store.selectedKeyframeIds.clear();
          this.store.selectedKeyframeIds.add(kf.id);
          this.store.beginEdit();
          this.drag = { kind: 'kf', kfIdx: bestHit.ki, channel: bestHit.ch };
          this.render();
          return;
        }
      }

      // Otherwise scrub time
      this.drag = { kind: 'scrub', kfIdx: -1, channel: 0 };
      this.store.setTime(this.xToTime(x, rect, comp.duration));
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const target = this.resolveActiveProp();
      if (!target) return;
      const comp = this.store.getActiveComp();
      const { x, y, w, h } = getPos(e);
      const rect = this.getPlotRect(w, h);

      if (this.drag.kind === 'scrub') {
        this.store.setTime(this.xToTime(x, rect, comp.duration));
        return;
      }

      const kfs = target.prop.keyframes;
      if (this.drag.kind === 'kf') {
        const kf = kfs[this.drag.kfIdx];
        if (!kf) return;
        kf.time = this.xToTime(x, rect, comp.duration);
        if (this.store.graphMode === 'value') {
          const nv = this.yToVal(y, rect);
          if (typeof kf.value === 'number') kf.value = nv;
          else if (Array.isArray(kf.value)) kf.value[this.drag.channel] = nv;
        }
        sortKeyframes(target.prop);
        this.drag.kfIdx = kfs.indexOf(kf);
        this.store.notify('full');
      } else if (this.drag.kind === 'outHandle') {
        const k0 = kfs[this.drag.kfIdx], k1 = kfs[this.drag.segNextIdx!];
        if (!k0 || !k1) return;
        const kx = this.timeToX(k0.time, rect, comp.duration);
        const nx = this.timeToX(k1.time, rect, comp.duration);
        const fx = clamp((x - kx) / Math.max(1, nx - kx), 0.02, 0.98);
        if (this.store.graphMode === 'speed') {
          const avgSpd = this.segmentAverageSpeed(k0, k1);
          const targetSpd = Math.max(0, this.yToVal(y, rect));
          const fy = avgSpd > 1e-4 ? clamp((targetSpd / avgSpd) * fx, -0.5, 2.5) : 0.0;
          k0.outHandle = [fx, fy];
        } else {
          const ch = this.drag.channel;
          const v0 = this.readChanVal(k0.value, ch);
          const v1 = this.readChanVal(k1.value, ch);
          const ky = this.valToY(v0, rect), ny = this.valToY(v1, rect);
          const fy = Math.abs(ny - ky) > 2 ? clamp((y - ky) / (ny - ky), -0.8, 1.8) : 0.333;
          k0.outHandle = [fx, fy];
        }
        this.store.notify('full');
      } else if (this.drag.kind === 'inHandle') {
        const k1 = kfs[this.drag.kfIdx], k0 = kfs[this.drag.segNextIdx!];
        if (!k0 || !k1) return;
        const kx = this.timeToX(k0.time, rect, comp.duration);
        const nx = this.timeToX(k1.time, rect, comp.duration);
        const fx = clamp((x - kx) / Math.max(1, nx - kx), 0.02, 0.98);
        if (this.store.graphMode === 'speed') {
          const avgSpd = this.segmentAverageSpeed(k0, k1);
          const targetSpd = Math.max(0, this.yToVal(y, rect));
          const fy = avgSpd > 1e-4 ? clamp(1 - (targetSpd / avgSpd) * (1 - fx), -1.5, 1.5) : 1.0;
          k1.inHandle = [fx, fy];
        } else {
          const ch = this.drag.channel;
          const v0 = this.readChanVal(k0.value, ch);
          const v1 = this.readChanVal(k1.value, ch);
          const ky = this.valToY(v0, rect), ny = this.valToY(v1, rect);
          const fy = Math.abs(ny - ky) > 2 ? clamp((y - ky) / (ny - ky), -0.8, 1.8) : 0.667;
          k1.inHandle = [fx, fy];
        }
        this.store.notify('full');
      }
    });

    window.addEventListener('pointerup', () => {
      if (!this.drag) return;
      const kind = this.drag.kind;
      this.drag = null;
      if (kind !== 'scrub') this.store.commitEdit();
    });
  }
}
