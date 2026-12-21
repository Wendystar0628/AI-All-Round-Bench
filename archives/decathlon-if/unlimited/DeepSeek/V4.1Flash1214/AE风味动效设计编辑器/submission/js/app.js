// 应用核心：状态、播放、历史、渲染调度、导出接口与工程操作
import {
  createEvalContext, evaluateProp, makeProp, cloneVal, setPropAtTime, findLayer,
  setLayerParent, localMatrix2D, worldMatrix2D, layerWorldAnchor,
} from './anim.js';
import {
  createDemoProject, createEmptyProject, getActiveComp, cloneProject, findLayerById,
  createShapeLayer, createTextLayer, createNullLayer, createAdjustmentLayer, createCameraLayer,
  createLightLayer, createParticleLayer, createAudioLayer, createPrecompLayer, createEmptyComp,
  createGeometryLayer, shapeDefaults, particlesDefaults, getComp,
} from './project.js';
import { uid, downloadText, pickFile } from './util.js';
import { Renderer } from './renderer.js';
import { AudioEngine } from './audio.js';
import { buildSimulation, simSignature } from './sim.js';
import { newNode, newEdge } from './nodes.js';
import { fmtTime, clamp, hexToRgb } from './math.js';
import { $, $$, esc, icon, TYPE_META } from './dom.js';
import { renderLeftPanel, bindLeftPanel } from './ui-project.js';
import { renderInspector, bindInspector, refreshLiveInspector } from './ui-inspector.js';
import { renderTimeline, renderTimelineControls, bindTimeline, updateTimelinePlayhead } from './ui-timeline.js';
import { renderCurve, renderCurveControls, bindCurve, drawCurve } from './ui-curve.js';
import { renderNodes, renderNodeControls, bindNodes, refreshNodeSummaries, fitNodeView } from './ui-nodes.js';
import { bindCanvas, drawOverlay } from './ui-canvas.js';

const AUTOSAVE_KEY = 'forge-motion-project-v1';

class App {
  constructor() {
    this.project = createDemoProject();
    this.demoSnapshot = JSON.stringify(this.project);
    this.time = 0;
    this.playing = false;
    this.loop = false;
    this.exportMode = false;
    this.exportFps = 60;
    this.exportFrame = 0;
    this.tool = 'select';
    this.penPoints = [];
    this.penPreview = null;
    this.pathEditMode = false;
    this.bottomTab = 'timeline';
    this.selectedLayerIds = [];
    this.selectedNodeId = null;
    this.selectedNodeIds = new Set();
    this.selectedFieldId = null;
    this.selectedEdgeId = null;
    this.selectedGroupId = null;
    this.expandedLayers = new Set();
    this.collapsedSections = new Set();
    this.exprEditor = null;
    this.selectedKeyObjs = new Set();
    this.keyClipboard = null;
    this.curveTarget = null;
    this.curveMode = 'value';
    this.curveSelKey = null;
    this.timelineView = { start: 0, end: 15 };
    this.snapOn = true;
    this.nodeView = { x: 24, y: 26, scale: 0.86 };
    this.nodeLibOpen = false;
    this.nodeDrag = null;
    this.view = { gizmo: true, grid: false };
    this.viewZoom = 1;
    this.viewPan = { x: 0, y: 0 };
    this._viewCompId = null;
    this.simCache = new Map();
    this.undoStack = [];
    this.redoStack = [];
    this.txBefore = null;
    this.dragState = null;
    this.uiCtx = null;
    this.renderQueued = false;
    this.statusTimer = null;
    this.editingNameId = null;
    this._curveRev = 0;
    this._curveCache = null;

    this.canvas = $('#glCanvas');
    this.overlay = $('#overlay');
    this.stage = $('#stage');
    this.stageWrap = $('#stageWrap');
    this.stageView = $('#stageView');
    this.renderer = new Renderer(this.canvas);
    this.audio = new AudioEngine();
    this.renderer.ensureSize(640, 360);

    this._bindTopbar();
    this._bindDockTabs();
    this._bindTransport();
    this._bindGlobalKeys();
    this._bindResize();
    this._bindCanvasView();
    bindLeftPanel(this);
    bindInspector(this);
    bindTimeline(this);
    bindCurve(this);
    bindNodes(this);
    bindCanvas(this);
    this._bindEmptyState();
    this._setupExportAPI();
    this._setupAudioGesture();
    this._checkLocalDraft();
    this.timelineView = { start: 0, end: this.comp.duration };
    this.resize();
    this.refreshAll();
    this.renderNow();
    this.status('已载入示例工程「锻字 · 十五秒」');
  }

  // ---------- basic getters ----------
  get selectedNodeId() { return this._selectedNodeId ?? null; }
  set selectedNodeId(v) {
    this._selectedNodeId = v ?? null;
    if (!this.selectedNodeIds) this.selectedNodeIds = new Set();
    if (!v) this.selectedNodeIds = new Set();
    else if (!this.selectedNodeIds.has(v)) this.selectedNodeIds = new Set([v]);
  }
  get comp() { return getActiveComp(this.project); }
  get fps() { return this.comp?.fps || 30; }
  workStart() { return clamp(this.comp?.workStart ?? 0, 0, this.comp?.duration ?? 0); }
  workEnd() { return clamp(this.comp?.workEnd ?? this.comp?.duration ?? 15, 0, this.comp?.duration ?? 15); }
  primaryLayer() {
    if (!this.selectedLayerIds.length) return null;
    return findLayer(this.comp, this.selectedLayerIds[this.selectedLayerIds.length - 1]);
  }
  selectedLayers() {
    return this.selectedLayerIds.map((id) => findLayer(this.comp, id)).filter(Boolean);
  }
  uiContext(t = this.time) {
    if (!this.uiCtx || Math.abs((this.uiCtx._time ?? -1) - t) > 1e-9 || this.uiCtx.comp !== this.comp) {
      this.uiCtx = createEvalContext(this.comp, t);
      this.uiCtx._time = t;
    }
    return this.uiCtx;
  }
  evalProp(prop, owner = { comp: this.comp }, t = this.time) {
    if (!prop) return 0;
    const ctx = this.uiContext(t);
    const own = { comp: this.comp, ...(owner || {}) };
    return evaluateProp(prop, t, ctx, own);
  }
  layerById(id) { return findLayer(this.comp, id) || findLayerById(this.comp, id); }
  compById(id) { return getComp(this.project, id); }

  // ---------- history ----------
  snapshot() { return JSON.stringify(this.project); }
  bumpCurveRev() { this._curveRev = (this._curveRev || 0) + 1; this._curveCache = null; }
  pushUndoSnapshot(before) {
    if (!before) return;
    this.undoStack.push(before);
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
    this.project.demo = false;
    this.simCache.clear();
    this.bumpCurveRev();
    this.updateUndoButtons();
    this.updateTopProject();
  }
  beginTx() { this.txBefore = this.snapshot(); }
  endTx() {
    const before = this.txBefore; this.txBefore = null;
    if (before && before !== this.snapshot()) this.pushUndoSnapshot(before);
  }
  cancelTx() { this.txBefore = null; }
  commit(fn, { refresh = true, silent = false } = {}) {
    const before = this.snapshot();
    const res = fn();
    if (before !== this.snapshot()) {
      this.pushUndoSnapshot(before);
      if (!silent) this.status('已修改工程');
    }
    if (refresh) this.refreshAll();
    return res;
  }
  undo() {
    if (!this.undoStack.length) { this.toast('没有可撤销的操作', 'warn'); return; }
    this.redoStack.push(this.snapshot());
    this.project = JSON.parse(this.undoStack.pop());
    this.afterHistoryRestore();
    this.toast('已撤销');
  }
  redo() {
    if (!this.redoStack.length) { this.toast('没有可重做的操作', 'warn'); return; }
    this.undoStack.push(this.snapshot());
    this.project = JSON.parse(this.redoStack.pop());
    this.afterHistoryRestore();
    this.toast('已重做');
  }
  afterHistoryRestore() {
    if (!getComp(this.project, this.project.activeCompId)) this.project.activeCompId = this.project.comps[0].id;
    const comp = this.comp;
    this.selectedLayerIds = this.selectedLayerIds.filter((id) => !!findLayer(comp, id));
    if (this.selectedNodeId && !(comp.nodes?.nodes || []).some((n) => n.id === this.selectedNodeId)) this.selectedNodeId = null;
    if (this.selectedFieldId && !(comp.fields || []).some((f) => f.id === this.selectedFieldId)) this.selectedFieldId = null;
    this.selectedEdgeId = null; this.selectedGroupId = null; this.selectedKeyObjs.clear(); this.curveSelKey = null;
    this.exprEditor = null; this.pathEditMode = false;
    for (const id of [...this.expandedLayers]) if (!findLayer(comp, id)) this.expandedLayers.delete(id);
    this.timelineView = { start: 0, end: comp.duration };
    this.simCache.clear();
    this.bumpCurveRev();
    this.uiCtx = null;
    this.time = clamp(this.time, 0, comp.duration);
    this.updateUndoButtons();
    this.refreshAll();
    this.renderNow();
  }
  updateUndoButtons() {
    const u = $('#btnUndo'), r = $('#btnRedo');
    if (u) u.disabled = !this.undoStack.length;
    if (r) r.disabled = !this.redoStack.length;
  }

  // ---------- rendering ----------
  requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      if (!this.exportMode) this.renderNow();
    });
  }
  renderNow() {
    if (!this.comp) return;
    this.uiCtx = null;
    try {
      this.renderer.render(this.comp, this.time, {
        project: this.project,
        export: this.exportMode,
        fps: this.exportFps,
        getSim: (comp, layer) => this.getSim(comp, layer),
      });
    } catch (e) {
      console.error(e);
      this.status('渲染错误：' + (e.message || e), true);
    }
    if (!this.exportMode) {
      try {
        this.renderer.buildOverlayInfo(this.comp, this.time, this.project);
        drawOverlay(this);
      } catch (e) { console.warn('overlay error', e); }
    }
    this.syncTimeUI();
  }
  getSim(comp, layer) {
    const key = `${comp.id}:${layer.id}`;
    let sig;
    try { sig = simSignature(comp, layer); } catch (e) { sig = ''; }
    const hit = this.simCache.get(key);
    if (hit && hit.sig === sig) return hit.sim;
    this.status('正在烘焙粒子模拟…');
    const sim = buildSimulation(comp, layer);
    this.simCache.set(key, { sig, sim });
    this.status(`模拟就绪：${sim.stats.emitted} 发射 / ${sim.stats.secondary} 二次 / ${sim.stats.floorHits + sim.stats.meshHits} 碰撞`);
    return sim;
  }
  ensureSimsReady(comp = this.comp) {
    for (const layer of comp.layers || []) {
      if (layer.type === 'particles' && layer.enabled) {
        try { this.getSim(comp, layer); } catch (e) { console.warn(e); }
      }
    }
  }
  resize() {
    const comp = this.comp;
    if (!comp) return;
    const rect = this.stageWrap.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const availW = Math.max(100, rect.width - 32), availH = Math.max(80, rect.height - 22);
    const aspect = comp.width / comp.height;
    let w = availW, h = w / aspect;
    if (h > availH) { h = availH; w = h * aspect; }
    const cssW = Math.max(120, Math.floor(w)), cssH = Math.max(64, Math.floor(h));
    this.stage.style.width = cssW + 'px';
    this.stage.style.height = cssH + 'px';
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    // 基础渲染像素预算：避免高 DPR + 4K 窗口导致多个全尺寸 FBO 超出显存
    const baseBudget = 8.5e6;
    if (cssW * cssH * dpr * dpr > baseBudget) dpr = Math.max(0.75, Math.sqrt(baseBudget / Math.max(1, cssW * cssH)));
    const pw = Math.max(2, Math.round(cssW * dpr)), ph = Math.max(2, Math.round(cssH * dpr));
    const z = this.viewZoom || 1;
    let resFactor = 1;
    if (z > 1) {
      const maxPix = 9.0e6;
      resFactor = Math.max(1, Math.min(z, 2.5, Math.sqrt(maxPix / Math.max(1, pw * ph))));
    }
    const rw = Math.max(2, Math.round(pw * resFactor)), rh = Math.max(2, Math.round(ph * resFactor));
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.renderer.ensureSize(rw, rh);
    this.overlay.setAttribute('viewBox', `${-comp.width / 2} ${-comp.height / 2} ${comp.width} ${comp.height}`);
    this.overlay.setAttribute('preserveAspectRatio', 'none');
    const info = $('#canvasInfo');
    if (info) info.textContent = `${rw}×${rh} · ${Math.round(z * 100)}%`;
    this.applyViewTransform();
    if (!this.exportMode) this.requestRender();
  }
  applyViewTransform() {
    if (!this.stageView) return;
    const z = this.viewZoom || 1, p = this.viewPan || { x: 0, y: 0 };
    this.stageView.style.transform = `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) scale(${z.toFixed(4)})`;
  }
  clampViewPan() {
    const wrap = this.stageWrap ? this.stageWrap.getBoundingClientRect() : null;
    const sw = this.stage ? this.stage.offsetWidth : 0, sh = this.stage ? this.stage.offsetHeight : 0;
    const z = this.viewZoom || 1;
    const maxX = Math.max(0, sw * (z - 1) / 2) + (wrap ? wrap.width * 0.32 : 200) * (z >= 1 ? 1 : 0.6);
    const maxY = Math.max(0, sh * (z - 1) / 2) + (wrap ? wrap.height * 0.32 : 120) * (z >= 1 ? 1 : 0.6);
    this.viewPan.x = clamp(this.viewPan.x, -maxX, maxX);
    this.viewPan.y = clamp(this.viewPan.y, -maxY, maxY);
  }
  setViewZoom(z, anchorClientX, anchorClientY, silent = false) {
    if (this.exportMode) return;
    const oldZ = this.viewZoom || 1;
    const newZ = clamp(Number(z) || 1, 0.35, 4);
    if (Math.abs(newZ - oldZ) < 1e-4) return;
    const wrap = this.stageWrap.getBoundingClientRect();
    const cx = anchorClientX ?? (wrap.left + wrap.width / 2);
    const cy = anchorClientY ?? (wrap.top + wrap.height / 2);
    const dx = cx - (wrap.left + wrap.width / 2);
    const dy = cy - (wrap.top + wrap.height / 2);
    const ratio = newZ / oldZ;
    this.viewPan.x = dx - (dx - this.viewPan.x) * ratio;
    this.viewPan.y = dy - (dy - this.viewPan.y) * ratio;
    this.viewZoom = newZ;
    this.clampViewPan();
    this.applyViewTransform();
    this.resize();
    if (!silent && this.stageWrap) this.stageWrap.style.cursor = '';
  }
  resetView() {
    this.viewZoom = 1;
    this.viewPan = { x: 0, y: 0 };
    this.applyViewTransform();
    this.resize();
  }
  _bindCanvasView() {
    const wrap = this.stageWrap;
    if (!wrap) return;
    wrap.addEventListener('wheel', (e) => {
      if (this.exportMode) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.006 : 0.0016));
      this.setViewZoom(this.viewZoom * factor, e.clientX, e.clientY);
    }, { passive: false });
    wrap.addEventListener('pointerdown', (e) => {
      if (this.exportMode || e.button !== 1) return;
      e.preventDefault();
      const start = { x: e.clientX, y: e.clientY, px: this.viewPan.x, py: this.viewPan.y };
      wrap.classList.add('panning');
      const move = (ev) => {
        this.viewPan.x = start.px + (ev.clientX - start.x);
        this.viewPan.y = start.py + (ev.clientY - start.y);
        this.clampViewPan();
        this.applyViewTransform();
        this.requestRender();
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        wrap.classList.remove('panning');
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }
  _bindResize() {
    let raf = null;
    const doResize = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = null; this.resize(); if (this.exportMode) this.renderNow(); else this.requestRender(); });
    };
    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(doResize);
      this._ro.observe(this.stageWrap);
    }
    window.addEventListener('resize', doResize);
  }

  // ---------- UI refresh ----------
  refreshAll() {
    const comp = this.comp;
    if (!comp) return;
    for (const c of this.project.comps || []) {
      if (!Object.prototype.hasOwnProperty.call(c, '_project') || c._project !== this.project) {
        try { Object.defineProperty(c, '_project', { value: this.project, writable: true, configurable: true, enumerable: false }); } catch (e) { /* noop */ }
      }
    }
    if (this._viewCompId !== comp.id) {
      this._viewCompId = comp.id;
      this.viewZoom = 1; this.viewPan = { x: 0, y: 0 };
      this.applyViewTransform();
    }
    this.time = clamp(this.time, 0, comp.duration);
    this.uiCtx = null;
    this.bumpCurveRev();
    this.updateTopProject();
    renderLeftPanel(this);
    renderInspector(this);
    this.renderDock();
    const es = document.getElementById('emptyState');
    if (es) es.classList.toggle('show', !this.exportMode && (this.comp.layers || []).length === 0);
    this.updateTransportUI();
    this.updateUndoButtons();
    this.requestRender();
    requestAnimationFrame(() => this.resize());
  }
  renderDock() {
    const tab = this.bottomTab;
    const cc = document.getElementById('centerCol');
    if (cc) cc.classList.toggle('nodes-mode', tab === 'nodes');
    const views = { timeline: $('#timelineView'), curve: $('#curveView'), nodes: $('#nodesView') };
    for (const [k, el] of Object.entries(views)) if (el) el.style.display = k === tab ? '' : 'none';
    this.updateDockTabs();
    if (tab === 'timeline') { renderTimelineControls(this); renderTimeline(this); }
    else if (tab === 'curve') { renderCurveControls(this); renderCurve(this); }
    else { renderNodeControls(this); renderNodes(this); }
  }
  setBottomTab(tab) {
    if (this.bottomTab === tab) return;
    this.bottomTab = tab;
    const cc = document.getElementById('centerCol');
    if (cc) cc.classList.toggle('nodes-mode', tab === 'nodes');
    this.renderDock();
    this.renderAfterLayout(() => {
      this.resize();
      if (tab === 'curve') drawCurve(this);
      if (tab === 'nodes') fitNodeView(this, true);
    });
  }
  renderAfterLayout(fn) { requestAnimationFrame(() => requestAnimationFrame(fn)); }
  updateDockTabs() {
    const tabs = $$('.dock-tab');
    let active = null;
    for (const t of tabs) {
      const on = t.dataset.tab === this.bottomTab;
      t.classList.toggle('active', on);
      if (on) active = t;
    }
    const ul = $('#dockUnderline');
    if (active && ul) {
      ul.style.left = (active.offsetLeft + 8) + 'px';
      ul.style.width = Math.max(10, active.offsetWidth - 16) + 'px';
    }
  }
  updateTopProject() {
    const el = $('#topProjectName'), tag = $('#topProjectTag');
    if (el) el.textContent = this.project.name || '未命名工程';
    if (tag) { tag.textContent = this.project.demo ? '示例工程' : '编辑中'; tag.style.color = this.project.demo ? '' : '#9fd5c9'; }
    const comp = this.comp;
    if (comp) {
      const vn = $('#viewerCompName'); if (vn) vn.textContent = comp.name;
      const vm = $('#viewerCompMeta'); if (vm) vm.textContent = `${comp.width}×${comp.height} · ${comp.fps}fps · ${comp.duration}s`;
      const vi = $('#viewerCompIcon'); if (vi) vi.innerHTML = icon('precomp', 13);
    }
  }
  syncTimeUI() {
    const comp = this.comp; if (!comp) return;
    const tc = fmtTime(this.time, comp.fps);
    const tcode = $('#timecode'); if (tcode) tcode.textContent = tc;
    const tsec = $('#timeSec'); if (tsec) tsec.textContent = this.time.toFixed(2) + 's';
    const ht = $('#hudTime'); if (ht) ht.textContent = tc;
    const hc = $('#hudComp'); if (hc) hc.textContent = comp.name;
    const phase = this._phaseAt(this.time);
    const vp = $('#viewerPhase'); if (vp) vp.textContent = phase.full;
    const hi = $('#hudPhaseIdx'); if (hi) hi.textContent = phase.idx;
    const hn = $('#hudPhaseName'); if (hn) hn.textContent = phase.name;
    const hi2 = $('#hudInfo');
    if (hi2) {
      const mb = comp.motionBlur;
      hi2.textContent = `WebGL2 · ${mb?.enabled ? Math.min(mb.samples || 4, 5) + ' 次运动取样' : '运动模糊关'}`;
    }
    this.updateTransportUI();
    updateTimelinePlayhead(this);
    if (this.bottomTab === 'curve') drawCurve(this);
    refreshLiveInspector(this);
    const f = $('#statusRenderMode'); if (f) f.textContent = this.exportMode ? `导出取样 ${this.exportFps}fps` : 'WebGL2';
  }
  _phaseAt(t) {
    if (!this.project.demo) return { idx: '—', name: '编辑', full: '自由编辑' };
    if (t < 3.55) return { idx: '01', name: '写成', full: '壹 · 写成' };
    if (t < 5.2) return { idx: '02', name: '成块', full: '贰 · 成块' };
    if (t < 10.5) return { idx: '03', name: '锻打', full: '叁 · 锻打' };
    return { idx: '04', name: '冷却', full: '肆 · 冷却' };
  }
  updateTransportUI() {
    const play = $('#btnPlay');
    if (play) { play.textContent = this.playing ? '❚❚' : '▶'; play.title = this.playing ? '暂停 (空格)' : '播放 (空格)'; }
    const loop = $('#btnLoop'); if (loop) loop.classList.toggle('active', this.loop);
  }
  status(msg, error = false) {
    const el = $('#statusMessage'); if (!el) return;
    el.textContent = msg;
    el.style.color = error ? '#ff8f8f' : '';
  }

  // ---------- playback ----------
  _setupAudioGesture() {
    const unlock = () => { if (!this.exportMode) this.audio.ensure(); };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }
  play() {
    if (this.exportMode) return;
    const comp = this.comp;
    const end = this.workEnd();
    if (this.time >= end - 1e-4) this.time = this.workStart();
    this.audio.ensure();
    this.playing = true;
    this.playFrom = this.time;
    this.playWall = performance.now();
    this.audio.start(this.project, comp, this.time, end);
    this.updateTransportUI();
    this.requestRender();
    requestAnimationFrame((t) => this._tick(t));
  }
  pause(showStatus = true) {
    if (!this.playing) return;
    this.playing = false;
    this.audio.stop();
    this.updateTransportUI();
    if (showStatus) this.status('已暂停');
    this.syncTimeUI();
  }
  togglePlay() { if (this.playing) this.pause(); else this.play(); }
  _tick(now) {
    if (!this.playing || this.exportMode) return;
    const comp = this.comp;
    const end = this.workEnd();
    let t = null;
    if (this.audio.playing) {
      const at = this.audio.currentTime();
      if (at != null && Number.isFinite(at)) t = at;
    }
    if (t == null) t = this.playFrom + (now - this.playWall) / 1000;
    if (t >= end) {
      if (this.loop) {
        this.time = this.workStart();
        this.playFrom = this.time;
        this.playWall = performance.now();
        this.audio.start(this.project, comp, this.time, end);
        this.renderNow();
        requestAnimationFrame((n) => this._tick(n));
        return;
      }
      this.time = end;
      this.playing = false;
      this.audio.stop();
      this.updateTransportUI();
      this.renderNow();
      this.status('播放结束');
      return;
    }
    this.time = clamp(t, 0, comp.duration);
    this.renderNow();
    requestAnimationFrame((n) => this._tick(n));
  }
  seek(t, { pause = true, immediate = false } = {}) {
    if (this.exportMode) return;
    if (pause && this.playing) this.pause(false);
    this.time = clamp(t, 0, this.comp.duration);
    if (immediate) this.renderNow(); else this.requestRender();
    this.syncTimeUI();
  }
  stepFrame(dir) {
    if (this.playing) this.pause(false);
    const f = this.fps;
    const frame = Math.round(this.time * f) + dir;
    this.time = clamp(frame / f, 0, this.comp.duration);
    this.renderNow();
  }
  allKeyTimes() {
    const comp = this.comp;
    const times = [];
    for (const layer of comp.layers || []) {
      for (const p of collectLayerKeyProps(layer)) {
        for (const k of p.keys || []) times.push(k.t);
      }
    }
    for (const n of comp.nodes?.nodes || []) {
      for (const pd of (n.params || {})) { /* noop */ }
      for (const v of Object.values(n.params || {})) {
        if (v && typeof v === 'object' && Array.isArray(v.keys)) for (const k of v.keys) times.push(k.t);
      }
    }
    return [...new Set(times.map((t) => Math.round(t * 10000) / 10000))].sort((a, b) => a - b);
  }
  jumpKey(dir) {
    if (this.playing) this.pause(false);
    const times = this.allKeyTimes();
    let target = null;
    if (dir > 0) target = times.find((t) => t > this.time + 1e-4);
    else { for (let i = times.length - 1; i >= 0; i--) if (times[i] < this.time - 1e-4) { target = times[i]; break; } }
    if (target == null) { this.toast(dir > 0 ? '后面没有关键帧了' : '前面没有关键帧了', 'info'); return; }
    this.time = clamp(target, 0, this.comp.duration);
    this.renderNow();
  }
  snapTime(t, frameOnly = false) {
    const fps = this.fps;
    if (!this.snapOn && !frameOnly) {
      const all = this.allKeyTimes();
      const near = all.find((k) => Math.abs(k - t) < 0.06);
      return clamp(near ?? t, 0, this.comp.duration);
    }
    return clamp(Math.round(t * fps) / fps, 0, this.comp.duration);
  }

  // ---------- selection ----------
  selectLayer(id, { additive = false, toggle = false, scroll = false } = {}) {
    if (!id) { this.clearSelection(); return; }
    this.selectedNodeId = null; this.selectedFieldId = null; this.selectedEdgeId = null; this.selectedGroupId = null;
    if (toggle) {
      const i = this.selectedLayerIds.indexOf(id);
      if (i >= 0) this.selectedLayerIds.splice(i, 1); else this.selectedLayerIds.push(id);
    } else if (additive) {
      if (!this.selectedLayerIds.includes(id)) this.selectedLayerIds.push(id);
    } else {
      this.selectedLayerIds = [id];
    }
    this.exprEditor = null; this.pathEditMode = false;
    this.selectedKeyObjs.clear(); this.curveSelKey = null;
    renderLeftPanel(this);
    renderInspector(this);
    if (this.bottomTab === 'timeline') renderTimeline(this);
    if (this.bottomTab === 'nodes') renderNodes(this);
    if (scroll && this.bottomTab === 'timeline') {
      const el = document.querySelector(`.tl-left-row[data-layer-id="${id}"]`);
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
    this.requestRender();
  }
  selectField(id) {
    this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedEdgeId = null; this.selectedGroupId = null;
    this.selectedFieldId = id;
    this.exprEditor = null;
    renderLeftPanel(this); renderInspector(this);
    if (this.bottomTab === 'timeline') renderTimeline(this);
    this.requestRender();
  }
  selectNode(id, additive = false) {
    if (additive && id) {
      if (this.selectedNodeIds.has(id)) {
        this.selectedNodeIds.delete(id);
        this.selectedNodeId = [...this.selectedNodeIds].pop() || null;
      } else {
        this.selectedNodeIds.add(id);
        this.selectedNodeId = id;
      }
    } else {
      this.selectedNodeIds = id ? new Set([id]) : new Set();
      this.selectedNodeId = id;
    }
    this.selectedFieldId = null; this.selectedEdgeId = null;
    if (id) this.selectedGroupId = null;
    this.exprEditor = null;
    renderLeftPanel(this); renderInspector(this);
    if (this.bottomTab === 'nodes') renderNodes(this);
    this.requestRender();
  }
  clearSelection() {
    this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedNodeIds = new Set(); this.selectedFieldId = null;
    this.selectedEdgeId = null; this.selectedGroupId = null; this.exprEditor = null; this.pathEditMode = false;
    this.selectedKeyObjs.clear(); this.curveSelKey = null;
    renderLeftPanel(this); renderInspector(this);
    if (this.bottomTab === 'timeline') renderTimeline(this);
    if (this.bottomTab === 'nodes') renderNodes(this);
    this.requestRender();
  }
  selectAllKeysForProp(prop) {
    // helper not heavily used
    this.selectedKeyObjs = new Set([...prop.keys].map((key) => ({ key, prop })));
  }

  // ---------- project actions ----------
  markChanged(parts = {}) {
    this.simCache.clear();
    this.project.demo = false;
    this.updateTopProject();
    if (parts.left !== false) renderLeftPanel(this);
    if (parts.inspector !== false) renderInspector(this);
    if (parts.timeline !== false) { if (this.bottomTab === 'timeline') renderTimeline(this); }
    if (parts.nodes !== false && this.bottomTab === 'nodes') renderNodes(this);
    if (parts.curve !== false && this.bottomTab === 'curve') renderCurve(this);
    this.requestRender();
  }
  liveEdit({ structure = false, nodes = false } = {}) {
    this.simCache.clear();
    this.bumpCurveRev();
    if (structure) {
      renderTimeline(this);
    }
    if (nodes && this.bottomTab === 'nodes') refreshNodeSummaries(this);
    this.requestRender();
  }
  setTool(t) {
    this.tool = t;
    if (t !== 'pen') { this.penPoints = []; this.penPreview = null; }
    const map = { select: 'V', rotate: 'W', anchor: 'Y', rect: 'Q', ellipse: 'E', pen: 'G', text: 'T' };
    this.status(`工具：${({ select: '选择 / 移动', rotate: '旋转', anchor: '锚点', rect: '矩形', ellipse: '椭圆', pen: '钢笔路径', text: '文字' })[t] || t}`);
    document.body.dataset.tool = t;
    renderLeftPanel(this);
    drawOverlay(this);
  }
  renderInspector() { renderInspector(this); }
  renderLeftPanel() { renderLeftPanel(this); }
  duplicateSelectedNode() {
    if (!this.selectedNodeId) { this.toast('请先选择一个节点', 'warn'); return; }
    const comp = this.comp;
    const src = comp.nodes?.nodes.find((n) => n.id === this.selectedNodeId);
    if (!src) return;
    const before = this.snapshot();
    const cp = JSON.parse(JSON.stringify(src));
    cp.id = uid('node'); cp.name = src.name + ' 副本'; cp.x = src.x + 26; cp.y = src.y + 26;
    comp.nodes.nodes.push(cp);
    this.selectedNodeId = cp.id; this.selectedEdgeId = null;
    this.pushUndoSnapshot(before);
    this.nodeLibOpen = false;
    if (this.bottomTab === 'nodes') renderNodes(this);
    this.renderInspector();
    this.requestRender();
    this.toast('已复制节点');
  }
  convertTextToGeometry(textLayer) {
    if (!textLayer || textLayer.type !== 'text') return;
    const comp = this.comp;
    this.commit(() => {
      const layer = createGeometryLayer(comp, 'glyph', {
        text: textLayer.text.content, textLayerId: textLayer.id,
        size: Math.max(1.4, Math.min(4.5, (Number(textLayer.text.size) || 220) / 100)),
      });
      layer.name = `三维字块·${textLayer.text.content}`;
      layer.transform.position = makeProp([0, 0.45, 0]);
      layer.inPoint = 0; layer.outPoint = comp.duration;
      comp.layers.push(layer);
      this.selectedLayerIds = [layer.id]; this.selectedNodeId = null; this.selectedFieldId = null;
    });
    this.toast('已从文字图层生成三维字块：文字轮廓 → 挤出 → 显示；修改文字时同步更新', 'ok');
  }
  addTool(kind) {
    const comp = this.comp;
    if (this.exportMode) return;
    if (this.playing) this.pause(false);
    if (kind === 'rect' || kind === 'ellipse') {
      this.setTool(kind);
      this.toast(kind === 'rect' ? '在画布中拖动绘制矩形' : '在画布中拖动绘制椭圆');
      $('#stage').style.cursor = 'crosshair';
      return;
    }
    if (kind === 'pen') { this.setTool('pen'); this.toast('点击画布添加路径节点，双击闭合路径，Esc 取消'); return; }
    if (kind === 'text') this.setTool('select');
    this.commit(() => {
      let layer = null;
      const offset = [((comp.layers.length * 14) % 80) - 20, ((comp.layers.length * 10) % 60) - 10];
      if (kind === 'rect' || kind === 'ellipse') {
        layer = createShapeLayer(comp, kind, [0, 0]);
      } else if (kind === 'text') {
        layer = createTextLayer(comp, '火', [0, 0]);
        layer.text.size = 180; layer.text.fill = '#ffb266';
      } else if (kind === 'null') {
        layer = createNullLayer(comp, [0, 0, 0], false);
      } else if (kind === 'adjustment') {
        layer = createAdjustmentLayer(comp);
        layer.effects.push({ id: uid('fx'), type: 'glow', name: '辉光', enabled: true, threshold: makeProp(0.5), radius: makeProp(18), intensity: makeProp(0.7) });
      } else if (kind === 'camera') {
        layer = createCameraLayer(comp);
      } else if (kind === 'light') {
        layer = createLightLayer(comp, 'point');
      } else if (kind === 'geometry') {
        layer = createGeometryLayer(comp, comp.layers.some((l) => l.type === 'camera') ? 'roundBox' : 'roundBox');
      } else if (kind === 'particles') {
        layer = createParticleLayer(comp, [0, 0, 0]);
      } else if (kind === 'audio') {
        layer = createAudioLayer(comp, comp.layers.some((l) => l.type === 'audio' && l.audio?.kind === 'forgeScore') ? 'forgeSFX' : 'forgeScore');
        layer.audio.duration = comp.duration;
      } else if (kind === 'precomp') {
        const nc = createEmptyComp(this.project, '预合成 ' + (this.project.comps.length));
        nc.width = comp.width; nc.height = comp.height; nc.fps = comp.fps; nc.duration = comp.duration;
        nc.workStart = 0; nc.workEnd = comp.duration;
        layer = createPrecompLayer(comp, nc.name, nc.id);
      }
      if (layer) {
        layer.inPoint = 0; layer.outPoint = comp.duration;
        layer.transform.position = makeProp(layer.threeD ? [offset[0] / 80, offset[1] / 80 + 0.3, 0] : offset);
        comp.layers.push(layer);
        this.selectedLayerIds = [layer.id];
        this.selectedNodeId = null; this.selectedFieldId = null;
        if (layer.type === 'geometry' && layer.pins === undefined) layer.pins = [];
      }
    });
    this.status('已添加图层');
  }
  addField(type = 'swirl') {
    const comp = this.comp;
    this.commit(() => {
      const id = uid('field');
      const names = { swirl: '旋涡场', noise: '噪声场', radial: '距离衰减场' };
      const n = (comp.fields || []).filter((f) => f.type === type).length + 1;
      comp.fields = comp.fields || [];
      comp.fields.push({
        id, name: `${names[type] || '场'} ${n}`, type, enabled: true,
        position: makeProp([0, 0.5, 0.2]), radius: makeProp(2.6), strength: makeProp(type === 'noise' ? 0.08 : 0.3),
        falloff: 1.4, seed: 7 + n * 3, frequency: 1.2, axis: [0, 1, 0],
      });
      this.selectedFieldId = id; this.selectedLayerIds = []; this.selectedNodeId = null;
    });
    this.toast('已添加空间场；可在右侧调整位置、半径与强度，并添加关键帧');
  }
  addEmptyComp() {
    const cur = this.comp;
    this.commit(() => {
      const nc = createEmptyComp(this.project, '合成 ' + (this.project.comps.length + 1));
      nc.width = cur.width; nc.height = cur.height; nc.fps = cur.fps; nc.duration = cur.duration;
      nc.workStart = 0; nc.workEnd = cur.duration;
      this.project.activeCompId = nc.id;
      this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedFieldId = null;
      this.selectedKeyObjs.clear(); this.curveTarget = null; this.expandedLayers.clear();
      this.exprEditor = null; this.pathEditMode = false;
      this.time = 0;
      this.timelineView = { start: 0, end: nc.duration };
      this.simCache.clear(); this.uiCtx = null;
    });
    this.resize();
    this.renderNow();
    this.toast('已新建空合成；可在合成属性中修改尺寸、帧率、时长与工作区');
  }
  addPinToSelectedGeometry() {
    const layer = this.primaryLayer();
    if (!layer || layer.type !== 'geometry') return;
    this.commit(() => {
      layer.pins = layer.pins || [];
      layer.pins.push({
        id: uid('pin'), name: '图钉 ' + (layer.pins.length + 1), enabled: true,
        radius: makeProp(1.1), strength: makeProp(1), position: makeProp([0, 0, 0]),
        rotation: makeProp(0), scale: makeProp(1), offset: makeProp([0, 0, 0]),
      });
    });
  }
  deleteSelectedLayers() {
    if (!this.selectedLayerIds.length) return;
    if (this.playing) this.pause(false);
    this.commit(() => {
      const comp = this.comp;
      const ids = new Set(this.selectedLayerIds);
      comp.layers = comp.layers.filter((l) => !ids.has(l.id));
      for (const l of comp.layers) {
        if (ids.has(l.parentId)) l.parentId = null;
        if (l.trackMatte && ids.has(l.trackMatte.layerId)) l.trackMatte.layerId = null;
      }
      this.selectedLayerIds = [];
      this.curveTarget = null;
    });
    this.toast('已删除图层（可撤销）');
  }
  duplicateSelectedLayers() {
    if (!this.selectedLayerIds.length) return;
    this.commit(() => {
      const comp = this.comp;
      const newIds = [];
      for (const src of this.selectedLayers().slice().reverse()) {
        const idx = comp.layers.indexOf(src);
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = uid('layer');
        copy.name = src.name + ' 副本';
        copy.parentId = src.parentId ? null : null;
        if (copy.trackMatte) copy.trackMatte.layerId = null;
        comp.layers.splice(idx + 1, 0, copy);
        newIds.push(copy.id);
      }
      this.selectedLayerIds = newIds;
    });
    this.toast('已复制所选图层');
  }
  duplicateLayer(id) {
    this.selectedLayerIds = [id];
    this.duplicateSelectedLayers();
  }
  moveLayerOrder(id, dir) {
    const comp = this.comp;
    const i = comp.layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= comp.layers.length) return;
    this.commit(() => {
      const [l] = comp.layers.splice(i, 1);
      comp.layers.splice(j, 0, l);
    });
  }
  reorderLayer(id, targetArrayIndex) {
    const comp = this.comp;
    const from = comp.layers.findIndex((l) => l.id === id);
    if (from < 0) return;
    const to = clamp(targetArrayIndex, 0, comp.layers.length - 1);
    if (from === to) return;
    this.commit(() => {
      const [l] = comp.layers.splice(from, 1);
      comp.layers.splice(to, 0, l);
    });
  }
  setParentFor(layerId, parentId) {
    if (!layerId) return;
    if (parentId === layerId) { this.toast('图层不能以自身为父级', 'warn'); return; }
    // prevent cycles
    let p = parentId ? findLayer(this.comp, parentId) : null;
    while (p) {
      if (p.id === layerId) { this.toast('不能创建循环父级', 'error'); return; }
      p = p.parentId ? findLayer(this.comp, p.parentId) : null;
    }
    this.commit(() => {
      const layer = findLayer(this.comp, layerId);
      if (!layer) return;
      const ctx = this.uiContext(this.time);
      ctx.matrixCache.clear();
      setLayerParent(layer, parentId || null, this.time, ctx);
    });
    this.toast(parentId ? '已设置父级，并保持当前画面位置' : '已解除父级，并保持当前画面位置');
  }
  precomposeSelection() {
    if (!this.selectedLayerIds.length) { this.toast('请先选择要预合成的图层', 'warn'); return; }
    const comp = this.comp;
    const selected = this.selectedLayerIds.map((id) => findLayer(comp, id)).filter(Boolean)
      .filter((l) => l.type !== 'camera' && l.type !== 'audio' && l.type !== 'light');
    if (!selected.length) { this.toast('所选图层类型不能预合成', 'warn'); return; }
    if (this.playing) this.pause(false);
    let newLayerId = null;
    this.commit(() => {
      const n = this.project.comps.filter((c) => c.name.startsWith('预合成')).length + 1;
      const nc = {
        id: uid('comp'), name: '预合成 ' + n, width: comp.width, height: comp.height, fps: comp.fps, duration: comp.duration,
        workStart: comp.workStart, workEnd: comp.workEnd, isMain: false, transparent: true, background: comp.background || '#07080b',
        motionBlur: JSON.parse(JSON.stringify(comp.motionBlur || { enabled: false, shutterAngle: 180, phase: 0, samples: 4 })),
        layers: [], fields: [], nodes: { nodes: [], edges: [], groups: [] },
      };
      const selIds = new Set(selected.map((l) => l.id));
      // clone external ancestors to preserve parenting animation
      const ancestors = new Map();
      const collectAncestors = (layer) => {
        let pid = layer.parentId;
        while (pid && !selIds.has(pid)) {
          const pl = findLayer(comp, pid);
          if (!pl || ancestors.has(pl.id)) break;
          ancestors.set(pl.id, pl);
          pid = pl.parentId;
        }
      };
      for (const l of selected) collectAncestors(l);
      const idMap = new Map();
      const cloneAncestor = (pl) => {
        if (idMap.has(pl.id)) return idMap.get(pl.id);
        const cp = JSON.parse(JSON.stringify(pl));
        cp.id = uid('layer');
        cp.parentId = pl.parentId && ancestors.has(pl.parentId) ? cloneAncestor(findLayer(comp, pl.parentId)) : (pl.parentId && ancestors.has(pl.parentId) ? idMap.get(pl.parentId) : null);
        if (pl.parentId && ancestors.has(pl.parentId) && !idMap.has(pl.parentId)) {
          const pp = cloneAncestor(findLayer(comp, pl.parentId));
          cp.parentId = pp;
        }
        cp.name = '（继承）' + cp.name;
        idMap.set(pl.id, cp.id);
        nc.layers.push(cp);
        return cp.id;
      };
      for (const id of ancestors.keys()) {
        const pl = findLayer(comp, id);
        if (pl) cloneAncestor(pl);
      }
      const selectedSorted = comp.layers.filter((l) => selIds.has(l.id));
      for (const l of selectedSorted) {
        const cp = JSON.parse(JSON.stringify(l));
        if (cp.parentId && selIds.has(cp.parentId)) cp.parentId = cp.parentId; // keep within selection
        else if (cp.parentId && idMap.has(cp.parentId)) cp.parentId = idMap.get(cp.parentId);
        else cp.parentId = null;
        nc.layers.push(cp);
      }
      // 若包含三维图层，把当前镜头与灯光复制到预合成内，保持空间渲染一致
      if (selectedSorted.some((l) => l.threeD)) {
        for (const l of comp.layers) {
          if (l.type === 'camera' || l.type === 'light') {
            const cp = JSON.parse(JSON.stringify(l));
            cp.id = uid('layer'); cp.name = '（继承）' + cp.name; cp.parentId = null;
            nc.layers.push(cp);
          }
        }
      }
      this.project.comps.push(nc);
      // insertion index: position of topmost selected in parent
      const topIdx = Math.max(...selected.map((l) => comp.layers.indexOf(l)));
      const removeSet = new Set(selected.map((l) => l.id));
      comp.layers = comp.layers.filter((l) => !removeSet.has(l.id));
      for (const l of comp.layers) {
        if (l.parentId && removeSet.has(l.parentId)) l.parentId = null;
        if (l.trackMatte && removeSet.has(l.trackMatte.layerId)) l.trackMatte.layerId = null;
      }
      const insertAt = clamp(topIdx - (selected.length - 1), 0, comp.layers.length);
      const pre = createPrecompLayer(comp, nc.name, nc.id);
      pre.transform.position = makeProp([0, 0]);
      pre.transform.anchor = makeProp([0, 0, 0]);
      pre.precomp.startTime = 0;
      const ctx = this.uiContext(this.time);
      const chosen = selected[0];
      pre.inPoint = 0; pre.outPoint = comp.duration;
      // inherit visibility range: precomp must remain active for selected layers' times, layers keep own in/out
      comp.layers.splice(insertAt, 0, pre);
      newLayerId = pre.id;
      this.selectedLayerIds = [pre.id];
      this.expandedLayers.add(pre.id);
    });
    this.toast('已原位预合成，并保留父级动画与画面');
  }
  renameLayer(id, name) {
    const l = findLayer(this.comp, id);
    if (!l) return;
    const nm = String(name || '').trim();
    if (!nm || nm === l.name) return;
    this.commit(() => { l.name = nm; });
  }
  setLayerEnabled(id, on) {
    const l = findLayer(this.comp, id); if (!l) return;
    this.commit(() => { l.enabled = on; });
  }
  setLayerLocked(id, on) {
    const l = findLayer(this.comp, id); if (!l) return;
    this.commit(() => { l.locked = on; });
  }

  // ---------- project IO ----------
  exportProjectObject() {
    return { format: 'forge-motion', version: 1, exportedAt: new Date().toISOString(), project: this.project };
  }
  saveProject() {
    try {
      const text = JSON.stringify(this.exportProjectObject(), null, 2);
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(this.project));
      const safeName = String(this.project.name || '工程').replace(/[\\/:*?"<>|]+/g, '_').trim() || '工程';
      downloadText(safeName + '.forge.json', text, 'application/json');
      this.toast('工程已保存并下载 .forge.json（同时写入浏览器本地）', 'ok');
      this.status('工程已保存');
    } catch (e) { this.toast('保存失败：' + e.message, 'error'); }
  }
  async openProject() {
    try {
      const file = await pickFile('.json,.forge.json,application/json');
      if (!file) return;
      this.importProjectText(file.text);
    } catch (e) { this.toast('打开失败：' + e.message, 'error'); }
  }
  importProjectText(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { this.toast('工程文件不是有效的 JSON', 'error'); return; }
    const proj = data && data.project ? data.project : data;
    if (!proj || !Array.isArray(proj.comps) || !proj.comps.length) { this.toast('不是有效工程文件：缺少合成数据', 'error'); return; }
    // basic normalize
    for (const c of proj.comps) {
      c.layers = c.layers || []; c.fields = c.fields || [];
      c.nodes = c.nodes || { nodes: [], edges: [], groups: [] };
      c.nodes.nodes = c.nodes.nodes || []; c.nodes.edges = c.nodes.edges || []; c.nodes.groups = c.nodes.groups || [];
      c.motionBlur = c.motionBlur || { enabled: false, shutterAngle: 180, phase: 0, samples: 4 };
    }
    this.project = proj;
    if (!getComp(proj, proj.activeCompId)) proj.activeCompId = proj.comps[0].id;
    this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedFieldId = null; this.exprEditor = null;
    this.expandedLayers.clear(); this.curveTarget = null; this.selectedKeyObjs.clear();
    this.time = 0; this.timelineView = { start: 0, end: this.comp.duration };
    this.simCache.clear(); this.uiCtx = null;
    this.undoStack.push(JSON.stringify(this.demoSnapshot)); this.redoStack = [];
    this.updateUndoButtons();
    this.resize();
    this.refreshAll();
    this.renderNow();
    this.toast('工程已打开：' + (this.project.name || '未命名'), 'ok');
    this.status('工程载入完成，可逐帧检查一致性');
  }
  loadDemo(skipHistory = false) {
    if (this.playing) this.pause(false);
    if (!skipHistory) this.pushUndoSnapshot(this.snapshot());
    this.project = JSON.parse(this.demoSnapshot);
    this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedFieldId = null; this.exprEditor = null;
    this.expandedLayers.clear(); this.curveTarget = null; this.selectedEdgeId = null; this.selectedGroupId = null;
    this.selectedKeyObjs.clear(); this.tool = 'select'; this.penPoints = [];
    this.time = 0; this.simCache.clear(); this.uiCtx = null;
    this.timelineView = { start: 0, end: this.comp.duration };
    this.bottomTab = 'timeline';
    document.body.dataset.tool = 'select';
    this.resize();
    this.refreshAll();
    this.renderNow();
    this.status('已载入示例工程「锻字 · 十五秒」');
  }
  newEmptyProject() {
    if (this.playing) this.pause(false);
    this.pushUndoSnapshot(this.snapshot());
    this.project = createEmptyProject();
    this.selectedLayerIds = []; this.selectedNodeId = null; this.selectedFieldId = null; this.exprEditor = null;
    this.expandedLayers.clear(); this.curveTarget = null; this.selectedKeyObjs.clear(); this.time = 0;
    this.simCache.clear(); this.uiCtx = null; this.timelineView = { start: 0, end: this.comp.duration };
    this.bottomTab = 'timeline'; this.resize(); this.refreshAll(); this.renderNow();
    this.toast('已新建空工程');
  }
  _checkLocalDraft() {
    // 默认加载示例；仅当之前有保存的工程且 URL 带 ?draft=1 时加载草稿
    try {
      const params = new URLSearchParams(location.search);
      if (params.get('draft') === '1') {
        const raw = localStorage.getItem(AUTOSAVE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p && Array.isArray(p.comps) && p.comps.length) {
            this.project = p;
            this.demoSnapshot = JSON.stringify(createDemoProject());
          }
        }
      }
    } catch (e) { /* ignore */ }
  }

  // ---------- toast / modal ----------
  toast(msg, type = 'info', ms = 2600) {
    const host = $('#toastHost'); if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 280); }, ms);
  }
  modal(html) {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-backdrop" data-modal-close><div class="modal">${html}</div></div>`;
    const close = (e) => { if (e.target.matches('[data-modal-close]') || e.target.closest('[data-modal-x]')) { root.innerHTML = ''; } };
    root.querySelector('.modal-backdrop').addEventListener('mousedown', close);
    root.querySelector('.modal-backdrop').addEventListener('click', close);
  }
  openHelp() {
    this.modal(`
      <button class="modal-close" data-modal-x>✕</button>
      <h2>炽字 · 使用指南</h2>
      <div class="modal-sub">以合成与图层为骨架的浏览器动效编辑器；所有画面由工程数据实时生成。</div>
      <div class="help-text">
        <b>示例「锻字」</b>：主合成 15 秒，依次经历「写成 → 成块 → 锻打 → 冷却」。文字图层「字·火（书写）」通过节点「字形·火」驱动三维字块；修改文字内容后，挤出、场变形、粒子发射与碰撞会一起重建。示例工作区覆盖全段，开启运动模糊与 5 次时间取样。首帧带淡描字格，末段 14.25s 后停稳定格。<br/>
        <b>画布与编辑</b>：滚轮缩放、中键拖动平移（也可用视图右上角 − / 适应 / ＋，或 + − 0 键），标尺与手柄随缩放保持一致；钢笔可画开/闭路径并拖动节点与切线；蒙版自由路径可在画布上直接拖动节点并打关键帧；位置属性提供直线 / 曲线 / 尖角三种空间路径。3D 图层的坐标轴、图钉与运动路径均可直接拖动。<br/>
        <b>节点与粒子</b>：节点图的数值参数（形状、挤出、修剪、重复、形变、变形、实体等）均可点击秒表打关键帧或写表达式；Shift / Ctrl 点击可多选节点成组，拖动组标题可整体移动。粒子支持多发射器、吸引/排斥点、运动地面层与相对速度碰撞、二次发射概率与拖尾颜色。
      </div>
      <div class="modal-section-title">快捷键</div>
      <div class="shortcut-grid">
        <div class="sc-row"><span>播放 / 暂停</span><kbd>空格</kbd></div>
        <div class="sc-row"><span>上一帧 / 下一帧</span><kbd>← / →</kbd></div>
        <div class="sc-row"><span>上一个 / 下一个关键帧</span><kbd>J / K</kbd></div>
        <div class="sc-row"><span>缓入缓出（所选关键帧）</span><kbd>F9</kbd></div>
        <div class="sc-row"><span>撤销 / 重做</span><kbd>Ctrl+Z / Ctrl+Y</kbd></div>
        <div class="sc-row"><span>原位预合成所选图层</span><kbd>Ctrl+Shift+C</kbd></div>
        <div class="sc-row"><span>复制 / 粘贴关键帧</span><kbd>Ctrl+C / Ctrl+V</kbd></div>
        <div class="sc-row"><span>删除所选关键帧 / 图层</span><kbd>Delete</kbd></div>
        <div class="sc-row"><span>选择 / 旋转 / 锚点工具</span><kbd>V / W / Y</kbd></div>
        <div class="sc-row"><span>矩形 / 椭圆 / 钢笔工具</span><kbd>Q / E / G</kbd></div>
        <div class="sc-row"><span>缩放时间轴（Ctrl + 滚轮）</span><kbd>Ctrl + Wheel</kbd></div>
        <div class="sc-row"><span>画布缩放 / 平移 / 适应</span><kbd>滚轮 / 中键 / 0</kbd></div>
        <div class="sc-row"><span>多选图层 / 节点 / 关键帧</span><kbd>Shift / Ctrl + 点击</kbd></div>
        <div class="sc-row"><span>保存 / 打开工程</span><kbd>Ctrl+S / Ctrl+O</kbd></div>
      </div>
      <div class="modal-section-title">内置资源与覆盖范围</div>
      <div class="help-text">
        <b>字体「熔金黑」</b>：自制矢量字库，覆盖 20 个汉字：火 山 工 人 大 天 王 中 日 十 口 一 二 三 木 月 字 金 铁 匠。未覆盖字符显示为缺字框；可点击文字属性中的字库快捷字符切换示例用字。<br/>
        <b>音色</b>：内置 Web Audio 合成器，配乐与音效均由「音色」图层参数生成；速度（bpm）与调性会改变锻打音型与移调，起始时间 / 时长 / 入出点会裁剪并对齐画面；首次点击或按键后启用声音，导出取样模式下不播放声音。<br/>
        <b>渲染</b>：WebGL2 三维 PBR、阴影贴图、景深、辉光与二维合成；<code>window.videoExport</code> 提供 demo 逐帧取样接口。
      </div>
      <div class="modal-section-title">工程保存</div>
      <div class="help-text">按「保存」会下载 <code>.forge.json</code> 工程文件，同时写入本地浏览器草稿；「打开」可载入任意此前保存的工程，重开后的关键帧、表达式、节点、粒子模拟与渲染结果保持一致。</div>
    `);
  }
  openNewProjectMenu() { this.newEmptyProject(); }

  // ---------- event binding ----------
  _bindTopbar() {
    $('#btnUndo').addEventListener('click', () => this.undo());
    $('#btnRedo').addEventListener('click', () => this.redo());
    $('#btnSave').addEventListener('click', () => this.saveProject());
    $('#btnOpen').addEventListener('click', () => this.openProject());
    $('#btnDemo').addEventListener('click', () => this.loadDemo());
    $('#btnHelp').addEventListener('click', () => this.openHelp());
    $('#topProjectName').addEventListener('dblclick', () => {
      const nm = prompt('重命名工程：', this.project.name || '未命名工程');
      if (nm && nm.trim()) this.commit(() => { this.project.name = nm.trim(); });
    });
  }
  _bindDockTabs() {
    $('#dockTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.dock-tab');
      if (!tab) return;
      this.setBottomTab(tab.dataset.tab);
    });
  }
  _bindEmptyState() {
    const host = document.getElementById('emptyState');
    if (!host) return;
    host.addEventListener('click', (e) => {
      const add = e.target.closest('[data-add]');
      if (add) {
        const kind = add.dataset.add;
        if (kind === 'rect' || kind === 'ellipse') this.addShapeLayerQuick(kind);
        else this.addTool(kind);
        return;
      }
      if (e.target.closest('[data-demo-load]')) this.loadDemo();
    });
  }
  addShapeLayerQuick(kind = 'rect') {
    if (this.playing) this.pause(false);
    this.commit(() => {
      const comp = this.comp;
      const layer = createShapeLayer(comp, kind, [0, 0]);
      layer.shape.width = kind === 'ellipse' ? 260 : 280;
      layer.shape.height = kind === 'ellipse' ? 190 : 180;
      layer.shape.fill = '#ff8a3d';
      layer.shape.radius = 16;
      comp.layers.push(layer);
      this.selectedLayerIds = [layer.id];
      this.selectedNodeId = null; this.selectedFieldId = null;
    });
    this.setTool('select');
    this.toast(`已添加${kind === 'ellipse' ? '椭圆' : '矩形'}图层`, 'ok');
  }
  _bindTransport() {
    $('#btnPlay').addEventListener('click', () => this.togglePlay());
    $('#btnPrevFrame').addEventListener('click', () => this.stepFrame(-1));
    $('#btnNextFrame').addEventListener('click', () => this.stepFrame(1));
    $('#btnFirst').addEventListener('click', () => { if (this.playing) this.pause(false); this.time = 0; this.renderNow(); });
    $('#btnPrevKey').addEventListener('click', () => this.jumpKey(-1));
    $('#btnNextKey').addEventListener('click', () => this.jumpKey(1));
    $('#btnLoop').addEventListener('click', () => { this.loop = !this.loop; this.updateTransportUI(); this.toast(this.loop ? '循环工作区：开' : '循环工作区：关'); });
    $('#btnToggleGizmo').addEventListener('click', (e) => {
      this.view.gizmo = !this.view.gizmo;
      e.currentTarget.classList.toggle('active', this.view.gizmo);
      drawOverlay(this);
    });
    $('#btnToggleGrid').addEventListener('click', (e) => {
      this.view.grid = !this.view.grid;
      e.currentTarget.classList.toggle('active', this.view.grid);
      drawOverlay(this);
    });
    const zo = $('#btnZoomOut'), zi = $('#btnZoomIn'), zf = $('#btnZoomFit');
    if (zo) zo.addEventListener('click', () => this.setViewZoom(this.viewZoom / 1.25));
    if (zi) zi.addEventListener('click', () => this.setViewZoom(this.viewZoom * 1.25));
    if (zf) zf.addEventListener('click', () => this.resetView());
  }
  _bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const editing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if ($('#modalRoot').innerHTML) { $('#modalRoot').innerHTML = ''; return; }
        if (this.exprEditor) { this.exprEditor = null; renderInspector(this); return; }
        if (this.tool === 'pen') { this.penPoints = []; this.penPreview = null; this.setTool('select'); return; }
        if (this.nodeLibOpen) { this.nodeLibOpen = false; if (this.bottomTab === 'nodes') renderNodes(this); return; }
        if (this.dragState) { this._cancelDrag?.(); return; }
      }
      if (editing) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') { e.preventDefault(); this.togglePlay(); return; }
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); return; }
      if (ctrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); this.redo(); return; }
      if (ctrl && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); this.precomposeSelection(); return; }
      if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); this.saveProject(); return; }
      if (ctrl && e.key.toLowerCase() === 'o') { e.preventDefault(); this.openProject(); return; }
      if (ctrl && e.key.toLowerCase() === 'c') { this.copySelectedKeys(); return; }
      if (ctrl && e.key.toLowerCase() === 'v') { this.pasteKeys(); return; }
      if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicateSelectedLayers(); return; }
      if (ctrl && e.key.toLowerCase() === 'g') { e.preventDefault(); this.groupSelectedNodes(); return; }
      if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); return; }
      if (e.key === 'F9') { e.preventDefault(); this.applyEasyEase(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (this.bottomTab === 'nodes' && this.selectedNodeId) { this.deleteSelectedNode(); return; }
        if (this.bottomTab === 'nodes' && this.selectedEdgeId) { this.deleteEdge(this.selectedEdgeId); return; }
        if (this.selectedKeyObjs && this.selectedKeyObjs.size) { this.deleteSelectedKeys(); return; }
        this.deleteSelectedLayers();
        return;
      }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) this.stepFrames(-10); else this.stepFrame(-1); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) this.stepFrames(10); else this.stepFrame(1); return; }
      if (e.key === 'Home') { e.preventDefault(); this.seek(0); return; }
      if (e.key === 'End') { e.preventDefault(); this.seek(this.comp.duration); return; }
      if (e.key.toLowerCase() === 'j') { this.jumpKey(-1); return; }
      if (e.key.toLowerCase() === 'k') { this.jumpKey(1); return; }
      if (e.key === 'Enter' && this.tool === 'pen') { this.finishPen(false); return; }
      const k = e.key.toLowerCase();
      if (!ctrl && !e.altKey) {
        if (k === 'v') this.setTool('select');
        else if (k === 'w') this.setTool('rotate');
        else if (k === 'y') this.setTool('anchor');
        else if (k === 'q') { this.setTool('rect'); $('#stage').style.cursor = 'crosshair'; }
        else if (k === 'e') { this.setTool('ellipse'); $('#stage').style.cursor = 'crosshair'; }
        else if (k === 'g') this.setTool('pen');
        else if (k === 't') this.addTool('text');
        else if (k === '=' || k === '+') this.setViewZoom(this.viewZoom * 1.25);
        else if (k === '-') this.setViewZoom(this.viewZoom / 1.25);
        else if (k === '0') this.resetView();
      }
    });
  }
  stepFrames(n) {
    if (this.playing) this.pause(false);
    const f = this.fps;
    this.time = clamp((Math.round(this.time * f) + n) / f, 0, this.comp.duration);
    this.renderNow();
  }
  applyEasyEase() {
    let count = 0;
    this.commit(() => {
      for (const item of this.selectedKeyObjs) {
        if (item.key) {
          item.key.in = { interp: 'bezier', dt: 0.33, dv: 0 };
          item.key.out = { interp: 'bezier', dt: 0.33, dv: 0 };
          count++;
        }
      }
    });
    if (count) this.toast(`已对 ${count} 个关键帧应用缓入缓出`, 'ok');
    else this.toast('请先在时间轴或曲线中选择关键帧', 'warn');
  }
  copySelectedKeys() {
    if (!this.selectedKeyObjs || !this.selectedKeyObjs.size) return;
    const items = [...this.selectedKeyObjs];
    const t0 = Math.min(...items.map((it) => it.key.t));
    this.keyClipboard = items.map((it) => ({
      owner: it.owner || null, propRef: it.prop, tOffset: it.key.t - t0,
      v: cloneVal(it.key.v), in: JSON.parse(JSON.stringify(it.key.in)), out: JSON.parse(JSON.stringify(it.key.out)),
      spatial: it.key.spatial, sIn: (it.key.sIn || [0, 0]).slice(), sOut: (it.key.sOut || [0, 0]).slice(),
    }));
    this.toast(`已复制 ${items.length} 个关键帧`, 'ok');
  }
  pasteKeys() {
    if (!this.keyClipboard || !this.keyClipboard.length) return;
    this.commit(() => {
      const newObjs = [];
      for (const it of this.keyClipboard) {
        // only paste to props still belonging to this project
        const prop = it.propRef;
        if (!prop) continue;
        const t = clamp(this.time + it.tOffset, 0, this.comp.duration);
        const k = { t, v: cloneVal(it.v), in: JSON.parse(JSON.stringify(it.in)), out: JSON.parse(JSON.stringify(it.out)), spatial: it.spatial || 'linear', sIn: (it.sIn || [0, 0]).slice(), sOut: (it.sOut || [0, 0]).slice() };
        const existIdx = prop.keys.findIndex((kk) => Math.abs(kk.t - t) < 1e-4);
        if (existIdx >= 0) prop.keys.splice(existIdx, 1);
        prop.keys.push(k);
        prop.keys.sort((a, b) => a.t - b.t);
        newObjs.push({ key: k, prop, owner: it.owner });
      }
      this.selectedKeyObjs = new Set(newObjs);
    });
    this.toast('已粘贴到当前播放头位置', 'ok');
  }
  deleteSelectedKeys() {
    if (!this.selectedKeyObjs || !this.selectedKeyObjs.size) return;
    this.commit(() => {
      for (const it of this.selectedKeyObjs) {
        if (!it.prop || !it.prop.keys) continue;
        const i = it.prop.keys.indexOf(it.key);
        if (i >= 0) it.prop.keys.splice(i, 1);
      }
      this.selectedKeyObjs.clear();
      this.curveSelKey = null;
    });
    this.toast('已删除所选关键帧');
  }
  addOrUpdateKeyAt(prop, owner, value) {
    if (!prop) return;
    setPropAtTime(prop, this.time, value);
  }

  // ---------- nodes actions ----------
  groupSelectedNodes() {
    if (this.bottomTab !== 'nodes' || !this.selectedNodeId) { this.toast('请先在节点图中选择节点（Shift 可多选）', 'warn'); return; }
    const comp = this.comp;
    const ids = this.selectedNodeIds && this.selectedNodeIds.size ? new Set(this.selectedNodeIds) : new Set([this.selectedNodeId]);
    ids.add(this.selectedNodeId);
    const sel = comp.nodes.nodes.filter((n) => ids.has(n.id));
    if (!sel.length) return;
    this.commit(() => {
      comp.nodes.groups = comp.nodes.groups || [];
      const g = {
        id: uid('grp'), name: '节点组 ' + (comp.nodes.groups.length + 1), nodeIds: sel.map((n) => n.id),
        collapsed: false, color: '#ff8a3d',
      };
      comp.nodes.groups.push(g);
      this.selectedGroupId = g.id;
    });
    this.toast('已封装为节点组');
  }
  ungroupSelected() {
    const comp = this.comp;
    const gid = this.selectedGroupId || (comp.nodes.groups || []).find((g) => g.nodeIds.includes(this.selectedNodeId))?.id;
    if (!gid) { this.toast('没有可解散的节点组', 'warn'); return; }
    this.commit(() => {
      comp.nodes.groups = (comp.nodes.groups || []).filter((g) => g.id !== gid);
      this.selectedGroupId = null;
    });
  }
  deleteSelectedNode() {
    if (!this.selectedNodeId) return;
    const id = this.selectedNodeId;
    this.commit(() => {
      const comp = this.comp;
      comp.nodes.nodes = comp.nodes.nodes.filter((n) => n.id !== id);
      comp.nodes.edges = comp.nodes.edges.filter((e) => e.fromNode !== id && e.toNode !== id);
      for (const g of comp.nodes.groups || []) g.nodeIds = g.nodeIds.filter((nid) => nid !== id);
      comp.nodes.groups = (comp.nodes.groups || []).filter((g) => g.nodeIds.length);
      this.selectedNodeId = null;
    });
  }
  deleteEdge(edgeId) {
    if (!edgeId) return;
    this.commit(() => {
      this.comp.nodes.edges = this.comp.nodes.edges.filter((e) => e.id !== edgeId);
      this.selectedEdgeId = null;
    });
  }

  // ---------- export API ----------
  _setupExportAPI() {
    const self = this;
    window.videoExport = {
      runs: ['demo'],
      async begin(runId, opts = {}) {
        if (runId !== 'demo') throw new Error(`未知导出片段：${runId}`);
        self.pause(false);
        self.audio.stop();
        // 始终回到原始示例工程，保证取样确定性
        self.demoSnapshot = JSON.stringify(createDemoProject());
        self.project = JSON.parse(self.demoSnapshot);
        self.exportMode = true;
        self.exportFps = Math.max(1, Math.round(Number(opts.fps) || 60));
        self.exportFrame = 0;
        self.time = 0;
        self.selectedLayerIds = ['layer_fire'];
        self.selectedNodeId = null; self.selectedFieldId = null; self.selectedEdgeId = null; self.selectedGroupId = null;
        self.expandedLayers = new Set();
        self.tool = 'select'; self.penPoints = []; self.penPreview = null; self.exprEditor = null;
        self.simCache.clear(); self.uiCtx = null;
        self.bottomTab = 'timeline';
        { const cc = document.getElementById('centerCol'); if (cc) cc.classList.remove('nodes-mode'); }
        self.viewZoom = 1; self.viewPan = { x: 0, y: 0 }; self._viewCompId = self.comp.id;
        self.applyViewTransform();
        document.body.classList.add('export-mode');
        document.body.dataset.tool = 'select';
        $('#modalRoot').innerHTML = '';
        $('#toastHost').innerHTML = '';
        self.timelineView = { start: 0, end: self.comp.duration };
        self.resize();
        self.refreshAll();
        self.ensureSimsReady(self.comp);
        self.updateDockTabs();
        await new Promise((r) => requestAnimationFrame(() => { self.renderNow(); requestAnimationFrame(() => setTimeout(r, 30)); }));
        return { frames: Math.round(self.comp.duration * self.exportFps) };
      },
      async frame(i) {
        if (!self.exportMode) throw new Error('请先调用 videoExport.begin("demo", { fps })');
        const idx = Math.max(0, Math.floor(Number(i) || 0));
        self.exportFrame = idx;
        self.time = clamp(idx / self.exportFps, 0, self.comp.duration);
        await new Promise((r) => requestAnimationFrame(() => {
          self.renderNow();
          try { self.renderer.gl.finish(); } catch (e) { /* noop */ }
          requestAnimationFrame(() => setTimeout(r, 16));
        }));
        return true;
      },
      end() {
        self.exportMode = false;
        document.body.classList.remove('export-mode');
        self.viewZoom = 1; self.viewPan = { x: 0, y: 0 }; self.applyViewTransform();
        self.audio.stop();
        self.time = clamp(self.time, 0, self.comp.duration);
        self.selectedLayerIds = [];
        self.selectedNodeId = null;
        self.simCache.clear(); self.uiCtx = null;
        self.refreshAll();
        self.renderNow();
        self.updateDockTabs();
        return true;
      },
    };
  }
}

function collectLayerKeyProps(layer) {
  const out = [];
  const add = (prop) => { if (prop && typeof prop === 'object' && Array.isArray(prop.keys) && prop.keys.length) out.push(prop); };
  const scan = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 5) return;
    if (Array.isArray(obj.keys) && 'value' in obj) { if (obj.keys.length) out.push(obj); return; }
    if (Array.isArray(obj)) { for (const x of obj) scan(x, depth + 1); return; }
    for (const k of Object.keys(obj)) {
      if (k === 'keys' || k === 'expr' || k === 'in' || k === 'out') continue;
      const v = obj[k];
      if (v && typeof v === 'object') {
        if (Array.isArray(v.keys) && 'value' in v) { if (v.keys.length) out.push(v); }
        else if (!['parentId', 'precomp', 'trackMatte'].includes(k)) scan(v, depth + 1);
      }
    }
  };
  scan(layer);
  return out;
}

const app = new App();
window.__forgeApp = app;
export default app;
