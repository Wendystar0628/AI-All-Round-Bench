// Main Editor Application Orchestrator

import { GLManager } from '../render/webgl.js';
import { Compositor } from '../render/compositor.js';
import { HistoryManager } from '../core/history.js';
import { serializeProject, deserializeProject, downloadProjectFile } from '../core/serialize.js';
import { getActiveComp, getCompById, getLayerById, prop } from '../model/schema.js';
import { createEmptyProject, createEmptyComp, createDefaultLayer, makeRectContour, makeEllipseContour } from '../model/defaults.js';
import { preloadAllFonts } from '../geom/font.js';
import { invalidateNodeCache, createNode } from '../geom/nodes.js';
import { invalidateParticleCache } from '../sim/particles.js';
import { ForgeAudioEngine, sampleCompAudioLevels } from '../audio/synth.js';
import { createForgeDemoProject } from '../demo/forgeDemo.js';
import { hydrateIcons, iconSvg } from './icons.js';
import { renderProjectPanel } from './projectPanel.js';
import { ViewportController } from './viewport.js';
import { TimelineController } from './timeline.js';
import { CurveEditorController } from './curveEditor.js';
import { NodeEditorController } from './nodeEditor.js';
import { InspectorController } from './inspector.js';
import { createId } from '../core/id.js';

export class EditorApp {
  constructor() {
    this.project = createEmptyProject('初始化');
    this.history = new HistoryManager(100);
    this.selectedLayerIds = new Set();
    this.activeTool = 'select';
    this.currentTime = 0;
    this.playing = false;
    this.loopWorkArea = true;
    this.isExportMode = false;
    this.bottomTab = 'timeline';
    this._rafId = null;
    this._lastFramePerf = 0;
    this._toastTimer = null;

    this.glManager = new GLManager(document.getElementById('gl-canvas'));
    this.compositor = new Compositor(this.glManager);
    this.audio = new ForgeAudioEngine();

    this.viewport = new ViewportController(this);
    this.timeline = new TimelineController(this);
    this.curveEditor = new CurveEditorController(this);
    this.nodeEditor = new NodeEditorController(this);
    this.inspector = new InspectorController(this);

    hydrateIcons(document);
    this._bindTopBar();
    this._bindSplitter();
    this._bindShortcuts();
    this._bindResize();

    this.readyPromise = this._boot();
  }

  async _boot() {
    try {
      await preloadAllFonts();
    } catch (err) {
      console.error('字体预加载错误:', err);
      this.toast('部分本地字体加载异常，请检查 vendor/fonts/');
    }
    const demo = createForgeDemoProject();
    this.loadProject(demo, 'init', true);
    // Start landing on frame ~5.2s or frame 0? Prompt says "打开时自动载入一段用本编辑器制作的 15 秒示例动画，主合成 15 秒，工作区覆盖全段，可以直接播放",
    // AND "第 0 帧画面已经成立" — starting at 0.0s shows the established Frame 0 and ready to play!
    this.setTime(0);
    this._startMainLoop();
  }

  getActiveComp() {
    return getActiveComp(this.project);
  }

  loadProject(proj, reason = 'load', clearHist = true) {
    this.pause();
    this.audio.stopAll();
    this.project = proj;
    if (clearHist) this.history.clear();
    invalidateNodeCache();
    invalidateParticleCache();
    this.compositor.invalidateAllCaches();
    this.selectedLayerIds.clear();
    const comp = this.getActiveComp();
    if (comp) {
      const hero = comp.layers.find((l) => l.id === 'lyr_hero_solid') || comp.layers[0];
      if (hero) this.selectedLayerIds.add(hero.id);
    }
    this.currentTime = 0;
    this.refreshAll();
    this.renderNow(false);
    if (reason === 'open') this.toast(`已打开工程：${proj.name}`);
  }

  setActiveComp(compId) {
    if (!getCompById(this.project, compId)) return;
    this.pause();
    this.project.activeCompId = compId;
    this.selectedLayerIds.clear();
    const c = this.getActiveComp();
    if (c?.layers?.[0]) this.selectedLayerIds.add(c.layers[0].id);
    this.currentTime = Math.min(this.currentTime, c.duration);
    this.refreshAll();
    this.renderNow(false);
  }

  updateCompProp(key, value, commit = true) {
    const comp = this.getActiveComp();
    if (!comp) return;
    if (commit) this.history.pushBefore(this.project, '修改合成设置');
    comp[key] = value;
    if (!(key === 'bgColor' && !commit)) this.refreshProjectPanel();
    this.updateHeaderInfo();
    this.timeline.render();
    if (commit) this.refreshUndoButtons();
    this.renderNow(false);
  }

  updateCompMB(key, value) {
    const comp = this.getActiveComp();
    if (!comp) return;
    this.history.pushBefore(this.project, '修改动态模糊参数');
    if (!comp.motionBlur) comp.motionBlur = { enabled: true, shutterAngle: 180, shutterPhase: -90, samples: 6 };
    comp.motionBlur[key] = value;
    this.refreshUndoButtons();
    this.renderNow(false);
  }

  addLayer(type, opts = {}) {
    const comp = this.getActiveComp();
    if (!comp) return null;
    this.history.pushBefore(this.project, `添加${type}图层`);
    let extra = {};
    if (type === 'shape' && opts.kind === 'ellipse') {
      extra.items = [{ id: createId('sh'), name: '椭圆 1', kind: 'ellipse', enabled: true, width: prop(260), height: prop(260), cornerRadius: prop(0), pos: prop([0, 0]), contours: prop([makeEllipseContour(130, 130)]) }];
    } else if (type === 'shape' && opts.kind === 'rect') {
      extra.items = [{ id: createId('sh'), name: '矩形 1', kind: 'rect', enabled: true, width: prop(280), height: prop(180), cornerRadius: prop(12), pos: prop([0, 0]), contours: prop([makeRectContour(280, 180, 0, 0, 12)]) }];
    }
    if (opts.pos) extra.position = opts.pos;
    if (type === 'precomp') {
      const other = this.project.comps.find((c) => c.id !== comp.id);
      if (other) extra.compId = other.id;
      else {
        const sub = createEmptyComp(`子合成 ${this.project.comps.length + 1}`, { width: comp.width, height: comp.height, fps: comp.fps, duration: comp.duration });
        this.project.comps.push(sub);
        extra.compId = sub.id;
      }
    }
    const layer = createDefaultLayer(type, comp, extra);
    comp.layers.unshift(layer); // New layer appears on top in AE stack!
    this.selectedLayerIds = new Set([layer.id]);
    this.refreshAll();
    this.renderNow(false);
    return layer;
  }

  convertTextTo3DSolid(textLayer) {
    const comp = this.getActiveComp();
    if (!comp || textLayer.type !== 'text') return;
    this.history.pushBefore(this.project, '文字转为三维字块');
    const solid = createDefaultLayer('solid3d', comp, {
      name: `${textLayer.name} (3D字块)`,
      source: { kind: 'textLayer', refId: textLayer.id },
      depth: 82,
      bevelSize: 7,
      bevelThickness: 9,
      subdivide: 40,
      baseColor: '#d4b483',
      metallic: 0.9,
      roughness: 0.28,
      surfacePattern: 'hammered',
    });
    solid.transform.position.value = textLayer.transform.position.value.slice();
    textLayer.enabled = false;
    comp.layers.unshift(solid);
    this.selectedLayerIds = new Set([solid.id]);
    this.compositor.invalidateAllCaches();
    this.refreshAll();
    this.renderNow(false);
    this.toast('已将文字转为可挤出变形的三维字块（修改源文字会自动重建）');
  }

  selectLayers(ids) {
    this.selectedLayerIds = new Set(ids);
    this.refreshSelectionUI();
    this.viewport.renderOverlay();
  }

  toggleLayerFlag(layerId, key) {
    const comp = this.getActiveComp();
    const l = getLayerById(comp, layerId);
    if (!l) return;
    this.history.pushBefore(this.project, `切换 ${l.name} ${key}`);
    l[key] = !l[key];
    this.timeline.render();
    this.inspector.render();
    this.refreshUndoButtons();
    this.renderNow(false);
  }

  renameLayer(layerId, name) {
    const comp = this.getActiveComp();
    const l = getLayerById(comp, layerId);
    if (!l) return;
    this.history.pushBefore(this.project, '重命名图层');
    l.name = name;
    this.timeline.render();
    this.inspector.render();
    this.refreshUndoButtons();
  }

  reorderLayer(draggedId, targetIdx) {
    const comp = this.getActiveComp();
    const fromIdx = comp.layers.findIndex((l) => l.id === draggedId);
    if (fromIdx < 0 || fromIdx === targetIdx) return;
    this.history.pushBefore(this.project, '调整图层顺序');
    const [moved] = comp.layers.splice(fromIdx, 1);
    comp.layers.splice(targetIdx, 0, moved);
    this.timeline.render();
    this.refreshUndoButtons();
    this.renderNow(false);
  }

  duplicateSelectedLayers() {
    const comp = this.getActiveComp();
    if (!comp || !this.selectedLayerIds.size) return;
    this.history.pushBefore(this.project, '复制图层');
    const newIds = [];
    for (const l of comp.layers.slice()) {
      if (!this.selectedLayerIds.has(l.id)) continue;
      const copy = structuredClone(l);
      copy.id = createId(l.type);
      copy.name = `${l.name} 副本`;
      comp.layers.unshift(copy);
      newIds.push(copy.id);
    }
    this.selectedLayerIds = new Set(newIds);
    this.refreshAll();
    this.renderNow(false);
  }

  deleteSelectedLayers() {
    const comp = this.getActiveComp();
    if (!comp || !this.selectedLayerIds.size) return;
    this.history.pushBefore(this.project, '删除图层');
    comp.layers = comp.layers.filter((l) => !this.selectedLayerIds.has(l.id));
    this.selectedLayerIds.clear();
    invalidateParticleCache();
    this.compositor.invalidateAllCaches();
    this.refreshAll();
    this.renderNow(false);
  }

  // In-place Precompose (Ctrl+Shift+C) preserving exact visual order, parent chains, feather & semi-transparency!
  precomposeSelected() {
    const comp = this.getActiveComp();
    if (!comp || !this.selectedLayerIds.size) {
      this.toast('请先选择要预合成的图层');
      return;
    }
    this.history.pushBefore(this.project, '原位预合成');
    const sel = comp.layers.filter((l) => this.selectedLayerIds.has(l.id));
    const selIds = new Set(sel.map((l) => l.id));
    // Also bring along any parent chain referenced inside selection if selected? Copy into new subcomp keeping relative order!
    const subComp = createEmptyComp(`预合成 ${this.project.comps.length + 1}`, {
      width: comp.width,
      height: comp.height,
      fps: comp.fps,
      duration: comp.duration,
      bgColor: '#000000',
      bgAlpha: 0, // Transparent background preserves alpha, feather, and semi-transparency cleanly!
      motionBlur: structuredClone(comp.motionBlur),
    });
    // Preserve shared external parent chain on the resulting precomp layer so animated parent motion stays 100% intact!
    const externalParents = new Set(
      sel.map((l) => l.parentId).filter((pid) => pid && !selIds.has(pid))
    );
    const sharedExtParent =
      externalParents.size === 1 && sel.every((l) => l.parentId === [...externalParents][0])
        ? [...externalParents][0]
        : null;

    const clonedLayers = sel.map((l) => {
      const c = structuredClone(l);
      if (sharedExtParent && c.parentId === sharedExtParent) c.parentId = null;
      return c;
    });
    subComp.layers = clonedLayers;
    // Preserve node graph inside subcomp if any precomposed layer references procedural nodes!
    const usesNodes = sel.some((l) =>
      l.solid3dData?.source?.kind === 'node' ||
      l.shapeData?.linkTextNodeId ||
      (l.particleData?.emitters || []).some((e) => e.sourceType === 'node' && e.sourceNodeId)
    );
    if (usesNodes && comp.nodeGraph?.nodes?.length) {
      subComp.nodeGraph = structuredClone(comp.nodeGraph);
    }
    this.project.comps.push(subComp);

    const firstIdx = comp.layers.findIndex((l) => selIds.has(l.id));
    const pcLayer = createDefaultLayer('precomp', comp, {
      name: subComp.name,
      compId: subComp.id,
      parentId: sharedExtParent,
      is3D: false,
      inPoint: Math.min(...sel.map((l) => l.inPoint)),
      outPoint: Math.max(...sel.map((l) => l.outPoint)),
    });
    comp.layers = comp.layers.filter((l) => !selIds.has(l.id));
    comp.layers.splice(Math.max(0, firstIdx), 0, pcLayer);
    this.selectedLayerIds = new Set([pcLayer.id]);
    this.refreshAll();
    this.renderNow(false);
    this.toast(`已原位预合成 ${sel.length} 个图层至「${subComp.name}」`);
  }

  instantiateNodeGroup(groupId) {
    const comp = this.getActiveComp();
    const grp = this.project.nodeGroups?.find((g) => g.id === groupId);
    if (!comp || !grp) return;
    this.history.pushBefore(this.project, '实例化节点组');
    const n = createNode('group', 220, 180, { name: grp.name, params: { groupId } });
    comp.nodeGraph.nodes.push(n);
    invalidateNodeCache();
    this.setBottomTab('nodes');
    this.nodeEditor.render();
  }

  setTool(tool) {
    this.activeTool = tool;
    document.querySelectorAll('#tool-strip .tool-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tool') === tool);
    });
    this.viewport.renderOverlay();
  }

  setBottomTab(tab) {
    this.bottomTab = tab;
    document.querySelectorAll('.btab').forEach((b) => b.classList.toggle('active', b.getAttribute('data-btab') === tab));
    document.querySelectorAll('.btab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab}`));
    if (tab === 'curves') this.curveEditor.render();
    else if (tab === 'nodes') this.nodeEditor.render();
    else this.timeline.render();
  }

  setTime(t, forceRender = true) {
    const comp = this.getActiveComp();
    if (!comp) return;
    this.currentTime = Math.max(0, Math.min(comp.duration, t));
    this.updateTimeReadout();
    this.timeline.updatePlayhead();
    this.inspector.syncLiveValues();
    this.updateAudioVU();
    if (this.bottomTab === 'curves') this.curveEditor.render();
    if (this.bottomTab === 'nodes') this.nodeEditor.render();
    if (forceRender) this.renderNow(false);
  }

  play() {
    if (this.isExportMode) return;
    const comp = this.getActiveComp();
    if (!comp) return;
    if (this.currentTime >= comp.workEnd - 0.02) this.currentTime = comp.workStart || 0;
    this.playing = true;
    this._lastFramePerf = performance.now();
    document.getElementById('btn-play').innerHTML = iconSvg('pause');
    this.audio.scheduleCompPlayback(comp, this.currentTime);
  }

  pause() {
    this.playing = false;
    this.audio.stopAll();
    const btn = document.getElementById('btn-play');
    if (btn) btn.innerHTML = iconSvg('play');
  }

  togglePlay() {
    if (this.playing) this.pause();
    else this.play();
  }

  _startMainLoop() {
    const tick = (now) => {
      if (this.playing && !this.isExportMode) {
        const comp = this.getActiveComp();
        if (comp) {
          const dt = Math.min(0.1, (now - this._lastFramePerf) / 1000);
          this._lastFramePerf = now;
          let next = this.currentTime + dt;
          if (next > comp.workEnd) {
            if (this.loopWorkArea) {
              next = comp.workStart || 0;
              this.audio.scheduleCompPlayback(comp, next);
            } else {
              next = comp.workEnd;
              this.pause();
            }
          }
          this.setTime(next, true);
        }
      }
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  renderNow(disableMB = false) {
    const comp = this.getActiveComp();
    if (!comp) return;
    const sz = this.viewport.resizeCanvasToFit();
    try {
      this.compositor.render(this.project, comp, this.currentTime, sz.renderW, sz.renderH, {
        disableMotionBlur: disableMB,
      });
    } catch (err) {
      console.error('渲染帧失败:', err);
    }
    this.viewport.renderOverlay();
  }

  syncInspectorValues() {
    this.inspector.syncLiveValues();
  }

  updateTimeReadout() {
    const comp = this.getActiveComp();
    if (!comp) return;
    const fmt = (s) => {
      const m = Math.floor(s / 60);
      const sec = (s % 60).toFixed(2).padStart(5, '0');
      return `${String(m).padStart(2, '0')}:${sec}`;
    };
    document.getElementById('timecode-readout').innerHTML = `${fmt(this.currentTime)} <span class="tc-dim">/ ${fmt(comp.duration)}</span>`;
    document.getElementById('frame-readout').textContent = `F${Math.round(this.currentTime * comp.fps)}`;
  }

  updateAudioVU() {
    const comp = this.getActiveComp();
    if (!comp) return;
    const lv = sampleCompAudioLevels(comp, this.currentTime);
    document.getElementById('vu-l').style.width = `${Math.round(lv.left * 100)}%`;
    document.getElementById('vu-r').style.width = `${Math.round(lv.right * 100)}%`;
  }

  updateHeaderInfo() {
    const comp = this.getActiveComp();
    if (!comp) return;
    document.getElementById('comp-info-pill').textContent = `${comp.width}×${comp.height} · ${comp.fps}fps · ${comp.duration.toFixed(1)}s`;
    document.getElementById('btn-mb-toggle').classList.toggle('active', !!comp.motionBlur?.enabled);
    const selInfo = document.getElementById('viewport-sel-info');
    selInfo.textContent = this.selectedLayerIds.size === 0 ? '无选中' : `已选 ${this.selectedLayerIds.size} 层`;
  }

  refreshUndoButtons() {
    const u = document.getElementById('btn-undo');
    const r = document.getElementById('btn-redo');
    u.disabled = !this.history.canUndo();
    r.disabled = !this.history.canRedo();
    u.title = this.history.canUndo() ? `撤销: ${this.history.lastUndoLabel()} (Ctrl+Z)` : '撤销 (Ctrl+Z)';
    r.title = this.history.canRedo() ? `重做: ${this.history.lastRedoLabel()} (Ctrl+Shift+Z)` : '重做 (Ctrl+Shift+Z)';
  }

  refreshProjectPanel() {
    renderProjectPanel({
      project: this.project,
      comp: this.getActiveComp(),
      actions: {
        setActiveComp: (id) => this.setActiveComp(id),
        renameComp: (id, name) => {
          const c = getCompById(this.project, id);
          if (!c) return;
          this.history.pushBefore(this.project, '重命名合成');
          c.name = name;
          this.refreshProjectPanel();
          this.refreshUndoButtons();
        },
        deleteComp: (id) => {
          if (this.project.comps.length <= 1) return;
          this.history.pushBefore(this.project, '删除合成');
          this.project.comps = this.project.comps.filter((c) => c.id !== id);
          if (this.project.activeCompId === id) this.setActiveComp(this.project.comps[0].id);
          else this.refreshProjectPanel();
          this.refreshUndoButtons();
        },
        addLayer: (type) => this.addLayer(type),
        updateCompProp: (k, v, commit = true) => this.updateCompProp(k, v, commit),
        updateCompMB: (k, v) => this.updateCompMB(k, v),
        beginUndo: (lbl) => this.history.beginTransaction(this.project, lbl),
        commitUndo: () => { this.history.commitTransaction(this.project); this.refreshUndoButtons(); },
        instantiateNodeGroup: (id) => this.instantiateNodeGroup(id),
      },
    });
  }

  refreshTimeline() {
    this.timeline.render();
  }

  refreshCurveEditor() {
    if (this.bottomTab === 'curves') this.curveEditor.render();
  }

  refreshSelectionUI() {
    this.updateHeaderInfo();
    this.inspector.render();
    this.timeline.render();
    if (this.bottomTab === 'curves') this.curveEditor.render();
  }

  refreshAll() {
    this.updateHeaderInfo();
    this.updateTimeReadout();
    this.updateAudioVU();
    this.refreshProjectPanel();
    this.inspector.render();
    this.timeline.render();
    if (this.bottomTab === 'curves') this.curveEditor.render();
    if (this.bottomTab === 'nodes') this.nodeEditor.render();
    this.refreshUndoButtons();
  }

  _pruneSelectionAfterHistory() {
    if (!getCompById(this.project, this.project.activeCompId) && this.project.comps.length > 0) {
      this.project.activeCompId = this.project.comps[0].id;
    }
    const comp = this.getActiveComp();
    const validIds = new Set((comp?.layers || []).map((l) => l.id));
    for (const id of [...this.selectedLayerIds]) {
      if (!validIds.has(id)) this.selectedLayerIds.delete(id);
    }
    for (const [kfId, entry] of [...this.timeline.selectedKfs.entries()]) {
      if (!validIds.has(entry.layerId)) this.timeline.selectedKfs.delete(kfId);
    }
  }

  undo() {
    const res = this.history.undo(this.project);
    if (!res) return;
    this.project = res.project;
    this._pruneSelectionAfterHistory();
    invalidateNodeCache();
    invalidateParticleCache();
    this.compositor.invalidateAllCaches();
    this.refreshAll();
    this.renderNow(false);
    this.toast(`已撤销：${res.label}`);
  }

  redo() {
    const res = this.history.redo(this.project);
    if (!res) return;
    this.project = res.project;
    this._pruneSelectionAfterHistory();
    invalidateNodeCache();
    invalidateParticleCache();
    this.compositor.invalidateAllCaches();
    this.refreshAll();
    this.renderNow(false);
    this.toast(`已重做：${res.label}`);
  }

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  _bindTopBar() {
    document.getElementById('btn-new-empty').onclick = () => {
      this.loadProject(createEmptyProject('空工程'), 'new', true);
      this.toast('已新建空工程');
    };
    document.getElementById('btn-load-demo').onclick = () => {
      this.loadProject(createForgeDemoProject(), 'demo', true);
      this.toast('已重新载入 15 秒示例「锻字」');
    };
    document.getElementById('btn-save-proj').onclick = () => {
      downloadProjectFile(this.project);
      this.toast('已导出工程文件 (.yfproj.json)');
    };
    const fileInput = document.getElementById('file-open-input');
    document.getElementById('btn-open-proj').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        const proj = deserializeProject(text);
        this.loadProject(proj, 'open', true);
      } catch (err) {
        this.toast(`打开失败：${err.message}`);
      }
      fileInput.value = '';
    };

    document.getElementById('btn-add-comp').onclick = () => {
      this.history.pushBefore(this.project, '新建合成');
      const c = createEmptyComp(`合成 ${this.project.comps.length + 1}`, { width: 1920, height: 1080, fps: 30, duration: 10 });
      this.project.comps.push(c);
      this.setActiveComp(c.id);
    };

    document.querySelectorAll('#tool-strip .tool-btn').forEach((b) => {
      b.onclick = () => this.setTool(b.getAttribute('data-tool'));
    });

    document.getElementById('btn-undo').onclick = () => this.undo();
    document.getElementById('btn-redo').onclick = () => this.redo();

    document.getElementById('btn-mb-toggle').onclick = () => {
      const comp = this.getActiveComp();
      if (!comp) return;
      this.history.pushBefore(this.project, '切换运动模糊');
      comp.motionBlur.enabled = !comp.motionBlur.enabled;
      this.updateHeaderInfo();
      this.refreshUndoButtons();
      this.renderNow(false);
    };

    const muteBtn = document.getElementById('btn-mute');
    muteBtn.onclick = () => {
      const m = !this.audio.muted;
      this.audio.setMuted(m);
      muteBtn.innerHTML = iconSvg(m ? 'volumeMute' : 'volume');
    };

    // Viewport controls
    document.getElementById('viewport-zoom').onchange = (e) => {
      this.viewport.zoomMode = e.target.value;
      this.renderNow(false);
    };
    document.getElementById('btn-toggle-checker').onclick = (e) => {
      this.viewport.showChecker = !this.viewport.showChecker;
      e.target.classList.toggle('active', this.viewport.showChecker);
      this.viewport.resizeCanvasToFit();
    };
    document.getElementById('btn-toggle-gizmos').onclick = (e) => {
      this.viewport.showGizmos = !this.viewport.showGizmos;
      e.target.classList.toggle('active', this.viewport.showGizmos);
      this.viewport.renderOverlay();
    };
    document.getElementById('btn-toggle-grid').onclick = (e) => {
      this.viewport.showGrid = !this.viewport.showGrid;
      e.target.classList.toggle('active', this.viewport.showGrid);
      this.viewport.renderOverlay();
    };

    // Bottom tabs & transport
    document.querySelectorAll('.btab').forEach((b) => {
      b.onclick = () => this.setBottomTab(b.getAttribute('data-btab'));
    });
    document.getElementById('btn-play').onclick = () => this.togglePlay();
    document.getElementById('btn-step-back').onclick = () => {
      const c = this.getActiveComp();
      if (c) this.setTime(this.currentTime - 1 / c.fps);
    };
    document.getElementById('btn-step-fwd').onclick = () => {
      const c = this.getActiveComp();
      if (c) this.setTime(this.currentTime + 1 / c.fps);
    };
    document.getElementById('btn-prev-kf').onclick = () => this.timeline.jumpToAdjacentKf(-1);
    document.getElementById('btn-next-kf').onclick = () => this.timeline.jumpToAdjacentKf(1);
    document.getElementById('btn-loop').onclick = (e) => {
      this.loopWorkArea = !this.loopWorkArea;
      e.currentTarget.classList.toggle('active', this.loopWorkArea);
    };

    document.getElementById('btn-kf-linear').onclick = () => this.timeline.applyInterpToSelected('linear');
    document.getElementById('btn-kf-ease').onclick = () => this.timeline.applyInterpToSelected('ease');
    document.getElementById('btn-kf-hold').onclick = () => this.timeline.applyInterpToSelected('hold');
    document.getElementById('btn-kf-stretch').onclick = () => {
      const raw = prompt('输入关键帧时间拉伸比例（例如 1.5 表示拉长 50%，0.5 表示压缩一半）：', '1.5');
      const f = parseFloat(raw);
      if (Number.isFinite(f) && f > 0.1) this.timeline.stretchSelectedKfs(f);
    };
    document.getElementById('btn-precomp-sel').onclick = () => this.precomposeSelected();
    document.getElementById('chk-snap').onchange = (e) => { this.timeline.snapEnabled = e.target.checked; };
    document.getElementById('tl-zoom').oninput = (e) => {
      this.timeline.zoom = parseFloat(e.target.value) || 1;
      this.timeline.render();
    };

    // Curve Editor toggles
    document.getElementById('btn-curve-value').onclick = () => this.curveEditor.setMode('value');
    document.getElementById('btn-curve-speed').onclick = () => this.curveEditor.setMode('speed');
    document.getElementById('btn-curve-fit').onclick = () => this.curveEditor.render();
    document.getElementById('curve-interp-in').onchange = (e) => this.timeline.setSelectedKfSideInterp('in', e.target.value);
    document.getElementById('curve-interp-out').onchange = (e) => this.timeline.setSelectedKfSideInterp('out', e.target.value);
  }

  _bindSplitter() {
    const splitter = document.getElementById('splitter-h');
    const bottom = document.getElementById('dock-bottom');
    let dragging = false;
    splitter.addEventListener('pointerdown', (e) => { dragging = true; e.preventDefault(); });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const h = Math.max(150, Math.min(window.innerHeight * 0.65, window.innerHeight - e.clientY));
      bottom.style.height = `${h}px`;
      this.renderNow(false);
      if (this.bottomTab === 'curves') this.curveEditor.render();
    });
    window.addEventListener('pointerup', () => { dragging = false; });
  }

  _bindShortcuts() {
    window.addEventListener('keydown', (e) => {
      // NEVER hijack typing inside inputs, textareas, selects, or expression editors!
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        return;
      }
      const ctrl = e.ctrlKey || e.metaKey;
      const shift = e.shiftKey;

      if (e.code === 'Space') {
        e.preventDefault();
        this.togglePlay();
      } else if (e.code === 'F9') {
        e.preventDefault();
        this.timeline.applyInterpToSelected('ease');
      } else if (ctrl && shift && e.code === 'KeyC') {
        e.preventDefault();
        this.precomposeSelected();
      } else if (ctrl && shift && e.code === 'KeyZ') {
        e.preventDefault();
        this.redo();
      } else if (ctrl && e.code === 'KeyY') {
        e.preventDefault();
        this.redo();
      } else if (ctrl && e.code === 'KeyZ') {
        e.preventDefault();
        this.undo();
      } else if (ctrl && e.code === 'KeyC') {
        if (this.timeline.copySelectedKfs()) e.preventDefault();
      } else if (ctrl && e.code === 'KeyV') {
        if (this.timeline.pasteKfsAtCurrentTime()) e.preventDefault();
      } else if (ctrl && e.code === 'KeyS') {
        e.preventDefault();
        downloadProjectFile(this.project);
        this.toast('已导出工程文件 (.yfproj.json)');
      } else if (ctrl && e.code === 'KeyD') {
        e.preventDefault();
        this.duplicateSelectedLayers();
      } else if (e.code === 'Home') {
        const c = this.getActiveComp();
        if (c) this.setTime(c.workStart || 0);
      } else if (e.code === 'End') {
        const c = this.getActiveComp();
        if (c) this.setTime(c.workEnd ?? c.duration);
      } else if (e.code === 'Delete' || e.code === 'Backspace') {
        if (this.bottomTab === 'nodes' && this.nodeEditor.selectedIds.size) {
          this.nodeEditor.deleteSelected();
        } else if (!this.timeline.deleteSelectedKfs()) {
          this.deleteSelectedLayers();
        }
      } else if (e.code === 'PageUp' || e.code === 'ArrowLeft') {
        const c = this.getActiveComp();
        if (c) this.setTime(this.currentTime - (shift ? 10 : 1) / c.fps);
      } else if (e.code === 'PageDown' || e.code === 'ArrowRight') {
        const c = this.getActiveComp();
        if (c) this.setTime(this.currentTime + (shift ? 10 : 1) / c.fps);
      } else if (!ctrl) {
        const toolKeys = { KeyV: 'select', KeyY: 'pivot', KeyP: 'pen', KeyR: 'rect', KeyO: 'ellipse', KeyT: 'text', KeyQ: 'pin' };
        if (toolKeys[e.code]) this.setTool(toolKeys[e.code]);
      }
    });
  }

  _bindResize() {
    window.addEventListener('resize', () => {
      this.renderNow(false);
      this.timeline.render();
      if (this.bottomTab === 'curves') this.curveEditor.render();
    });
  }
}
