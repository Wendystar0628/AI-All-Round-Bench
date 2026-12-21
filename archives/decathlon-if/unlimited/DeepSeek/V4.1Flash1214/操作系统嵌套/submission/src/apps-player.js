import { deepClone, TICK_DT } from './runtime.js';
import * as SIM from './sim.mjs';
import { getSceneDevice } from './scene3d.js';
import { buildPlayerControls } from './player-controls.js';
import { h, clear, icon, esc, fmtTime, clamp } from './ui.js';
import { normalizePath, baseName, dirName, extName, byteLength, joinPath } from './vfs.js';

const SIM_DT = SIM.SIM_DT;
const FX_DT = SIM.FX_DT;
const FPS = 30;
const FRAME = 1 / FPS;
const SEEK_STEPS_PER_UNIT = 4;

function quantizeFrame(v) { return Math.round(v * FPS) / FPS; }
function deg(rad) { return rad * 180 / Math.PI; }
function rad(d) { return d * Math.PI / 180; }
function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function stateCn(s) { return s === 'running' ? '运行中' : s === 'paused' ? '已暂停' : s === 'stopped' ? '已停止' : '内核错误'; }

export class PlayerApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.appState = win.appState;
    this.st = this.appState;
    this.el = h('div', { class: 'player-app' });
    container.appendChild(this.el);
    this.closing = false; this._switchingFlight = false; this.pickerEl = null;
    this._lastPhaseKey = ''; this._lastUiSig = ''; this._lastCheckTick = 0;
    this._drag = null; this._orbitAcc = { dx: 0, dy: 0, lastSent: 0 };
    this._init();
  }
  _shortWin() { return String(this.win.id).replace(/^w-/, '').replace(/^inner-/, 'i'); }
  _init() {
    const st = this.st;
    if (st.initialized) {
      this._restoreFromState();
      return;
    }
    st.playback = { status: 'stopped', position: 0, duration: 0, rate: 1, loop: false };
    st.cameraMode = 'show';
    st.camera = { free: { azimuth: 2.42, elevation: 0.32, radius: 17, target: [0, 1.2, 0], fov: 45 } };
    st.epoch = 0; st.simSeeking = false; st.fxSeeking = false; st.seeking = false;
    st.sceneJob = null; st.fxJob = null; st.committedIndices = null; st.fxWorkState = null; st.fxWorkEpoch = 0; st.fxWorkTime = 0;
    st.selection = null; st.error = null; st.controlWrites = 0; st.controlSeq = 0;
    st.record = null; st.flightPid = null; st.controllerError = null;
    st.rehearsalInputs = { windSpeed: 0.65, headingDeg: 0, headingRad: 0, fault: 'none', controllerPath: '/Programs/flight-control.nprog', windDir: { x: 1, z: 0 } };
    st.resourcePath = st.scenePath; st.resource = null;
    st.timelineLastClock = null;
    const mode = st.mode || 'show';
    let resource = null; let rec = null;
    try {
      if (st.rehearsalPath) {
        rec = JSON.parse(this.system.vfs.readFile(st.rehearsalPath));
        if (!rec || rec.format !== 'nested-rehearsal-v1' || !rec.sceneData || !rec.initialSim) throw new Error('不是合法的 NestedOS 排演记录');
        resource = rec.sceneData;
        st.scenePath = rec.scenePath || st.scenePath || '/Demo/helicopter-24.scene';
        st.mode = 'replay';
        this.recordPath = st.rehearsalPath;
      } else {
        const p = normalizePath(st.resourcePath || st.scenePath || '/Demo/helicopter-24.scene');
        st.scenePath = p; st.resourcePath = p;
        resource = JSON.parse(this.system.vfs.readFile(p));
        if (!resource || resource.format !== 'nested-scene-v1') throw new Error('不是合法的 nested-scene-v1 场景资源');
        st.mode = 'show';
      }
    } catch (e) {
      this._failInit(e.message || String(e));
      return;
    }
    st.resource = resource;
    this.resource = resource;
    if (st.mode === 'replay') {
      const safeRec = { ...rec };
      const base = Number(rec.startPosition ?? rec.basePosition ?? 0);
      st.record = { ...safeRec, basePosition: base, startPosition: base, endPosition: Number(rec.endPosition ?? rec.duration ?? base), sceneData: null };
      st.playback = { status: 'paused', position: base, duration: Math.max(base + 0.05, Number(rec.endPosition ?? base)), rate: 1, loop: false };
      st.cameraMode = 'follow';
      try {
        const res = SIM.rehearsalReplayAt(resource, st.record, base, true);
        st.simState = res.sim; st.fxState = res.fx; st.frameTime = res.sim.t;
        st.committedIndices = { time: res.sim.t, evIdx: res.evIdx, ctlIdx: res.ctlIdx };
        st.fxWorkState = deepClone(res.fx); st.fxWorkTime = res.sim.t;
        st.initialSim = deepClone(res.sim);
      } catch (e) { this._failInit('回放记录损坏：' + (e.message || e)); return; }
      st.sceneJob = null; st.simSeeking = false; st.fxSeeking = false; st.seeking = false;
    } else {
      const simulated = resource.simulated !== false;
      st.playback = { status: 'stopped', position: 0, duration: SIM.getShowDuration(resource), rate: 1, loop: false };
      if (simulated) {
        st.simState = SIM.initialSim(resource, { pad: 'A' });
        st.fxState = SIM.initialFx(resource);
        st.frameTime = 0;
        st.initialSim = deepClone(st.simState); st.initialFx = deepClone(st.fxState);
        st.committedIndices = { time: 0, evIdx: 0, ctlIdx: 0 };
        st.fxWorkState = deepClone(st.fxState); st.fxWorkTime = 0;
      } else {
        st.simState = null; st.fxState = null; st.frameTime = 0; st.initialSim = null; st.initialFx = null;
        st.committedIndices = { time: 0, evIdx: 0, ctlIdx: 0 };
      }
    }
    // Camera defaults from the resource
    const fr = resource.cameras?.free;
    if (fr) st.camera.free = { azimuth: fr.azimuth ?? 2.42, elevation: fr.elevation ?? 0.32, radius: fr.radius ?? 17, target: fr.target || [0, 1.2, 0], fov: fr.fov || 45 };
    if (st.mode !== 'replay') {
      const w = resource.environment?.wind || { x: 1, z: 0 };
      const wm = Math.hypot(w.x, w.z);
      st.rehearsalInputs.windSpeed = Number(wm.toFixed(2));
      st.rehearsalInputs.windDir = wm > 1e-4 ? { x: w.x / wm, z: w.z / wm } : { x: 1, z: 0 };
      const th = st.simState?.targetHeading || resource.helipads?.[0]?.yaw || 0;
      st.rehearsalInputs.headingRad = th; st.rehearsalInputs.headingDeg = Math.round(deg(th));
    } else {
      const sim = st.simState;
      const w = sim?.wind || { x: 0, z: 0 }; const wm = Math.hypot(w.x, w.z);
      st.rehearsalInputs.windSpeed = Number(wm.toFixed(2));
      st.rehearsalInputs.windDir = wm > 1e-4 ? { x: w.x / wm, z: w.z / wm } : { x: 1, z: 0 };
      st.rehearsalInputs.headingRad = sim?.targetHeading || 0; st.rehearsalInputs.headingDeg = Math.round(deg(sim?.targetHeading || 0));
      st.rehearsalInputs.fault = sim?.fault || 'none';
      st.rehearsalInputs.controllerPath = st.record.controllerPath || '/Programs/flight-control.nprog';
    }
    // Memory quota check for scene geometry / textures
    const parts = resource.model?.parts?.length || 0;
    const terrainSeg = resource.terrain?.segments || 8;
    const trees = resource.trees?.length || 0;
    const sceneMemKb = 3072 + parts * 42 + terrainSeg * terrainSeg * 0.03 + trees * 8;
    st.sceneMemoryKb = Math.ceil(sceneMemKb);
    this._spawnServices(sceneMemKb);
    if (st.error) return;
    st.initialized = true;
    st.active = true;
    this._finishInit();
  }
  _restoreFromState() {
    const st = this.st;
    this.resource = st.resource;
    if (st.sceneJob && st.sceneJob.kind === 'play' && st.simState) st.simState = st.sceneJob.workSim;
    if (st.sceneJob && st.sceneJob.kind === 'seek') {
      // committed simState stays separate from working simulation
    }
    if (!st.fxSeeking && st.fxState) st.fxWorkState = st.fxState;
    if (!st.rehearsalInputs) st.rehearsalInputs = { windSpeed: 0.65, headingDeg: 0, headingRad: 0, fault: 'none', controllerPath: '/Programs/flight-control.nprog', windDir: { x: 1, z: 0 } };
    if (!st.camera) st.camera = { free: { azimuth: 2.42, elevation: 0.32, radius: 17, target: [0, 1.2, 0], fov: 45 } };
    if (!st.playback) st.playback = { status: 'stopped', position: 0, duration: 15, rate: 1, loop: false };
    st.active = true;
    if (st.initialized && !st.initializedUI) { st.initializedUI = true; }
    this._finishInit();
  }
  _finishInit() {
    const st = this.st;
    if (st.playback && st.playback.status === 'playing') st.timelineLastClock = this.system.clock;
    this._buildUI();
    this._bindCanvas();
    if (this.resource) {
      const title = `播放器 · ${this.resource.name || baseName(st.scenePath || '')}`;
      this.os.updateWindowTitle(this.win, title);
    }
    this.tickUi(performance.now(), 0);
    this.os.saveStateDebounced();
  }
  _spawnServices(sceneMemKb) {
    const st = this.st, sys = this.system;
    const short = this._shortWin();
    const created = [];
    const add = (opts) => {
      const res = sys.addService({ appWindowId: this.win.id, appId: 'player', ...opts });
      if (res.ok) created.push(res.pid);
      return res;
    };
    const tl = add({ role: 'player.timeline', name: `时序 · ${short}`, memoryKb: 192, priority: 5, quota: 12 });
    if (!tl.ok) return this._abortInit(created, tl.error);
    const sc = add({ role: 'player.scene', name: `场景 · ${short}`, memoryKb: 256 + Math.ceil(sceneMemKb), priority: 6, quota: 32 });
    if (!sc.ok) return this._abortInit(created, sc.error);
    const fx = add({ role: 'player.fx', name: `特效 · ${short}`, memoryKb: 384, priority: 5, quota: 28 });
    if (!fx.ok) return this._abortInit(created, fx.error);
    st.processes = { timelinePid: tl.pid, scenePid: sc.pid, fxPid: fx.pid, flightPid: null };
    this._afterServiceSpawn();
  }
  _afterServiceSpawn() {
    // A real process's initial state for service work is plain appState; no
    // extra per-process state is kept in the wrapper.
  }
  _abortInit(pids, error) {
    for (const pid of pids) {
      const p = this.system.findProc(pid);
      if (p) { p.status = 'ended'; p.exitReason = 'init-failed'; p.messages = []; }
    }
    this.system.processes = this.system.processes.filter((p) => !pids.includes(p.pid));
    this._failInit(error);
  }
  _failInit(error) {
    const st = this.st;
    st.error = String(error || '场景载入失败');
    st.processes = null; st.simState = null; st.fxState = null; st.sceneJob = null;
    st.initialized = true; st.active = true;
    this._buildErrorUI();
    this.os.notify(this.system, { title: '播放器无法载入场景', body: st.error, type: 'error' });
    this.os.saveStateDebounced();
  }
  _buildErrorUI() {
    if (this.controls?.el) { this.controls.el.remove(); this.controls = null; }
    this.el.innerHTML = '';
    const box = h('div', { class: 'player-error-card' });
    box.innerHTML = `<div class="pe-ico">${icon('error')}</div><div class="pe-kicker">PLAYER LOAD ERROR</div><h2>无法打开场景资源</h2>
      <p>${esc(this.st.error || '')}</p><div class="pe-path">${esc(this.st.scenePath || '')}</div>
      <small>请检查场景 JSON 是否符合 nested-scene-v1 格式，以及子系统内存/存储配额是否足够。也可以从“打开”选择其他场景。</small>`;
    this.el.appendChild(box);
  }
  _buildUI() {
    const st = this.st;
    if (st.error) { this._buildErrorUI(); return; }
    this.el.innerHTML = '';
    this.el.classList.toggle('mode-rehearsal', st.mode === 'rehearsal');
    this.el.classList.toggle('mode-replay', st.mode === 'replay');
    this.stageEl = h('div', { class: 'player-stage' });
    this.canvas = h('canvas', {
      class: 'player-canvas', testid: 'player-view', tabindex: 0,
      attrs: { 'aria-label': '三维直升机场景视图', 'data-system-id': this.win.systemId, 'data-window-id': this.win.id },
    });
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.stageEl.appendChild(this.canvas);
    const topOverlay = h('div', { class: 'player-top-overlay' });
    const badge = h('div', { class: 'player-badge' });
    const is24 = /helicopter|24/.test(`${this.resource?.id || ''} ${this.resource?.name || ''}`);
    badge.innerHTML = `<span class="pb-number ${is24 ? '' : 'generic'}">${is24 ? '24' : icon('scene')}</span><span class="pb-text"><b>${esc(this.resource?.name || '场景资源')}</b><small>${esc(this.resource?.show?.title || '三维场景')}</small></span>`;
    const phase = h('div', { class: 'player-phase' });
    phase.innerHTML = `<span class="phase-dot"></span><span class="phase-text"><b class="player-phase-label">准备就绪</b><small class="player-phase-sub"></small></span>`;
    this.phaseLabelEl = phase.querySelector('.player-phase-label');
    this.phaseSubEl = phase.querySelector('.player-phase-sub');
    const tech = h('div', { class: 'player-tech-chip' });
    tech.innerHTML = `${icon('eye')}<span>WebGL 2 → 2D 合成设备 · 30 FPS 取样</span>`;
    topOverlay.append(badge, phase, tech);
    const bottomOverlay = h('div', { class: 'player-bottom-overlay' });
    this.selectionEl = h('div', { class: 'player-selection', testid: 'player-selection', text: '点击机体部件查看名称与损坏状态' });
    this.frozenEl = h('div', { class: 'player-frozen', hidden: true });
    this.seekingEl = h('div', { class: 'player-seeking', hidden: true });
    this.seekingEl.innerHTML = `<span class="spinner"></span><div><b>正在按虚拟时间取样…</b><small>预算不足时保留已完成进度，取得额度后继续</small></div>`;
    this.rehearsalInfoEl = h('div', { class: 'player-rehearsal-info', hidden: true });
    bottomOverlay.append(this.selectionEl, this.rehearsalInfoEl, this.frozenEl, this.seekingEl);
    this.stageEl.append(topOverlay, bottomOverlay);
    this.el.appendChild(this.stageEl);
    this.controls = buildPlayerControls({
      os: this.os, win: this.win, getState: () => this.st,
      getSystem: () => this.system, listControllers: () => this.listControllers(),
      onAction: (action, value) => this.handleUiAction(action, value, 'ui'),
      local: { open: () => this.showOpenPicker(), save: () => this.saveRehearsalRecord(), continue: () => this.handleUiAction('continue-rehearsal') },
      isFrozen: () => this.system.effectiveState() !== 'running',
    });
    this.el.appendChild(this.controls.el);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  _bindCanvas() {
    if (!this.canvas) return;
    const canvas = this.canvas;
    canvas.addEventListener('click', (e) => {
      if (this.st.error) return;
      if (this._drag && this._drag.moved) { this._drag.moved = false; return; }
      if (this.system.effectiveState() !== 'running') return;
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      this.handleUiAction('pick', { nx, ny, aspect: rect.width / Math.max(1, rect.height) }, 'ui');
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.st.cameraMode !== 'free') return;
      if (this.system.effectiveState() !== 'running') return;
      e.preventDefault();
      this._drag = { x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this._drag) return;
      const dx = e.clientX - this._drag.x, dy = e.clientY - this._drag.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      this._drag.x = e.clientX; this._drag.y = e.clientY; this._drag.moved = true;
      this.handleUiAction('camera-orbit', { dx, dy }, 'ui');
    });
    const endDrag = (e) => {
      if (!this._drag) return;
      try { canvas.releasePointerCapture(this._drag.pointerId); } catch (err) { /* ignore */ }
      setTimeout(() => { this._drag = null; }, 20);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => {
      if (this.st.cameraMode !== 'free') return;
      e.preventDefault();
      if (this.system.effectiveState() !== 'running') return;
      this.handleUiAction('camera-zoom', { delta: Math.sign(e.deltaY) * Math.min(4, Math.abs(e.deltaY) * 0.02 + 0.4) }, 'ui');
    }, { passive: false });
  }
  listControllers() {
    let files = [];
    try {
      files = this.system.vfs.findFiles((n, p) => p.endsWith('.nprog') && p.startsWith('/Programs/'), '/Programs');
    } catch (e) { files = []; }
    const preferred = '/Programs/flight-control.nprog';
    files.sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : a.localeCompare(b)));
    if (!files.includes(preferred) && this.system.vfs.exists(preferred)) files.unshift(preferred);
    return files;
  }
  // ---------------------------------------------------------------------
  // Input routing into the source system's timeline process
  // ---------------------------------------------------------------------
  forwardInput(action, payload, origin = 'projection') { return this.handleUiAction(action, payload, origin); }
  handleUiAction(action, value, origin = 'ui') {
    if (!this.st.processes?.timelinePid) return false;
    if (this.st.error) return false;
    if (this.system.effectiveState() !== 'running') return false;
    const ok = this.system.sendServiceMessage(null, this.st.processes.timelinePid, 'player.input', { action, value, origin }, { priority: 3 });
    if (!ok) { this.systemView?.toast('播放器时序进程已结束', 'error'); }
    return ok;
  }
  // ---------------------------------------------------------------------
  // Runtime service work: timeline / scene / fx
  // ---------------------------------------------------------------------
  workUnit(proc, sys) {
    if (this.closing || !this.st.initialized) return false;
    switch (proc.serviceRole) {
      case 'player.timeline': return this._timelineUnit(proc, sys);
      case 'player.scene': return this._sceneUnit(proc, sys);
      case 'player.fx': return this._fxUnit(proc, sys);
      default: return false;
    }
  }
  _timelineUnit(proc, sys) {
    const st = this.st;
    if (proc.resumeSkipClock) { proc.resumeSkipClock = false; st.timelineLastClock = sys.clock; }
    const msgs = proc.messages.splice(0);
    for (const m of msgs) {
      if (m.type === 'player.input') {
        try { this._handleTimelineInput(m.payload.action, m.payload.value, m.payload.origin); } catch (e) { console.warn('player input', e); this.systemView?.toast('播放器操作失败', 'error', String(e.message || e)); }
      }
    }
    const pb = st.playback;
    if (!pb) return false;
    if (pb.status === 'playing') {
      if (st.timelineLastClock == null) st.timelineLastClock = sys.clock;
      let dt = sys.clock - st.timelineLastClock;
      if (dt < 0) dt = 0;
      // A suspended/resumed timeline process skips over the unscheduled time
      // via resumeSkipClock; legitimate clock jumps (single-step / time rate)
      // advance the playhead by the full logic step.
      if (dt > 6) dt = 6;
      st.timelineLastClock = sys.clock;
      let target = (pb.position || 0) + dt * (pb.rate || 1);
      const base = st.record?.basePosition ?? 0;
      if (st.mode === 'rehearsal') {
        if (target > pb.duration) pb.duration = Math.max(60, Math.ceil(target / 10) * 10);
        if (st.record) st.record.endPosition = target;
        pb.position = target;
        this._sendSceneTick(target, st.epoch);
      } else {
        const end = pb.duration || 0;
        if (target >= end - 1e-7) {
          if (pb.loop && end > base + 0.05) {
            target = base + ((target - base) % (end - base));
            pb.position = target;
            this._beginSeekInternal(target, { mode: st.mode, loopWrap: true });
            this._sendSceneTick(target, st.epoch);
          } else {
            pb.position = end;
            pb.status = 'ended';
            this._sendSceneTick(end, st.epoch);
          }
        } else {
          pb.position = target;
          this._sendSceneTick(target, st.epoch);
        }
      }
    } else {
      st.timelineLastClock = sys.clock;
    }
    return false;
  }
  _sendSceneTick(target, epoch) {
    const pid = this.st.processes?.scenePid; if (!pid) return;
    this.system.sendServiceMessage(this.st.processes?.timelinePid || null, pid, 'player.tick', { target, epoch, mode: this.st.mode });
  }
  _beginSeekInternal(target, opts = {}) {
    const st = this.st;
    st.epoch = (st.epoch || 0) + 1;
    st.playback.position = target;
    st.seeking = true; st.simSeeking = true; st.fxSeeking = true;
    st.queuedTick = null;
    st.sceneJob = null;
    const pid = st.processes?.scenePid;
    if (pid) this.system.sendServiceMessage(st.processes?.timelinePid || null, pid, 'player.seek', { target, epoch: st.epoch, mode: st.mode, reset: !!opts.reset, loopWrap: !!opts.loopWrap });
  }
  _handleTimelineInput(action, value, origin) {
    const st = this.st, pb = st.playback;
    if (!pb) return;
    const sys = this.system;
    switch (action) {
      case 'play': {
        if (pb.status === 'playing') return;
        const base = st.record?.basePosition ?? 0;
        if (pb.status === 'ended' || (pb.status === 'stopped' && pb.position >= (pb.duration || 0) - 1e-6)) {
          this._beginSeekInternal(base, { reset: true });
          pb.position = base; pb.status = 'playing'; st.timelineLastClock = sys.clock;
          return;
        }
        if (pb.status === 'stopped') {
          const pos = clamp(pb.position || base, base, pb.duration || base);
          pb.position = pos; pb.status = 'playing'; st.timelineLastClock = sys.clock;
          // Scene currently holds the matching initial state; if a seek is still needed, request one.
          this._sendSceneTick(pos, st.epoch);
          return;
        }
        if (pb.status === 'paused') {
          pb.status = 'playing'; st.timelineLastClock = sys.clock;
          return;
        }
        return;
      }
      case 'pause': {
        if (pb.status === 'playing') { pb.status = 'paused'; st.timelineLastClock = sys.clock; }
        return;
      }
      case 'stop': {
        const base = st.record?.basePosition ?? 0;
        pb.status = 'stopped'; st.timelineLastClock = sys.clock;
        if (st.mode === 'rehearsal' && st.record) {
          // Reset to the current segment's start state and clear the unsaved
          // input history so a new run starts cleanly.
          st.playback.position = base;
          st.record.events = []; st.record.controls = []; st.record.endPosition = base;
          st.record.checkpoints = [{ t: base, sim: deepClone(st.record.initialSim), fx: deepClone(st.record.initialFx), evIdx: 0, ctlIdx: 0, control: deepClone(st.record.initialSim.control) }];
          st.record.checkpointNext = base + 0.5;
          st.controlWrites = 0;
        } else {
          st.playback.position = base;
        }
        this._beginSeekInternal(base, { reset: true });
        return;
      }
      case 'seek': {
        let target = Number(value); if (!Number.isFinite(target)) return;
        const base = st.record?.basePosition ?? 0;
        const dur = Math.max(base + FRAME, st.mode === 'rehearsal' ? Math.max(pb.duration, base + FRAME) : pb.duration);
        target = clamp(quantizeFrame(target), base, dur);
        if (st.mode === 'rehearsal' && target > pb.duration) pb.duration = Math.ceil(target);
        if (st.mode === 'rehearsal') this._truncateRehearsalAfter(target);
        if (pb.status === 'stopped' || pb.status === 'ended') pb.status = 'paused';
        st.timelineLastClock = sys.clock;
        this._beginSeekInternal(target, { seek: true });
        return;
      }
      case 'step': {
        if (pb.status === 'playing') pb.status = 'paused';
        const base = st.record?.basePosition ?? 0;
        let target = quantizeFrame((pb.position || base) + FRAME);
        const dur = st.mode === 'rehearsal' ? Math.max(pb.duration, target + 1) : pb.duration;
        target = clamp(target, base, dur);
        if (st.mode === 'rehearsal' && target > pb.duration) pb.duration = Math.ceil(target);
        if (st.mode === 'rehearsal') this._truncateRehearsalAfter(target);
        if (pb.status === 'stopped' || pb.status === 'ended') pb.status = 'paused';
        st.timelineLastClock = sys.clock;
        this._beginSeekInternal(target, { step: true });
        return;
      }
      case 'rate': {
        pb.rate = clamp(Number(value) || 1, 0.25, 4);
        st.timelineLastClock = sys.clock;
        this.os.saveStateDebounced();
        return;
      }
      case 'loop': pb.loop = !!value; this.os.saveStateDebounced(); return;
      case 'camera-mode': {
        if (['show', 'follow', 'free'].includes(value)) {
          if (value === 'free' && !st.camera.free) st.camera.free = { azimuth: 2.42, elevation: 0.32, radius: 17, target: [0, 1.2, 0], fov: 45 };
          st.cameraMode = value;
          if (st.cameraMode === 'show' && st.mode !== 'show' && !this.resource?.cameras?.show?.path) st.cameraMode = 'follow';
          this.os.saveStateDebounced();
        }
        return;
      }
      case 'camera-orbit': {
        const free = st.camera.free || (st.camera.free = { azimuth: 2.42, elevation: 0.32, radius: 17, target: [0, 1.2, 0], fov: 45 });
        free.azimuth = wrapAngle((free.azimuth ?? 2.42) - (Number(value.dx) || 0) * 0.007);
        free.elevation = clamp((free.elevation ?? 0.32) + (Number(value.dy) || 0) * 0.005, -0.04, 1.3);
        return;
      }
      case 'camera-zoom': {
        const free = st.camera.free || (st.camera.free = { azimuth: 2.42, elevation: 0.32, radius: 17, target: [0, 1.2, 0], fov: 45 });
        free.radius = clamp((free.radius ?? 17) + (Number(value.delta) || 0), 5.5, 90);
        return;
      }
      case 'pick': {
        this._processPick(value);
        return;
      }
      case 'rehearsal-start': this._startRehearsal(); return;
      case 'continue-rehearsal': this._continueFromReplay(); return;
      case 'rehearsal-wind': {
        if (st.mode !== 'rehearsal' || !st.record) return;
        const speed = clamp(Number(value) || 0, 0, 14);
        const dir = st.rehearsalInputs.windDir || { x: 1, z: 0 };
        st.rehearsalInputs.windSpeed = speed;
        this._recordEvent('wind', { x: dir.x * speed, z: dir.z * speed });
        return;
      }
      case 'rehearsal-heading': {
        if (st.mode !== 'rehearsal' || !st.record) return;
        const d = clamp(Number(value) || 0, -360, 360);
        const r = rad(d);
        st.rehearsalInputs.headingDeg = d; st.rehearsalInputs.headingRad = r;
        this._recordEvent('heading', r);
        return;
      }
      case 'rehearsal-fault': {
        if (st.mode !== 'rehearsal' || !st.record) return;
        const f = ['none', 'tailRotor', 'mainRotor', 'engine'].includes(value) ? value : 'none';
        st.rehearsalInputs.fault = f;
        this._recordEvent('fault', f);
        return;
      }
      case 'rehearsal-controller': {
        if (!value) return;
        st.rehearsalInputs.controllerPath = normalizePath(value);
        if (st.mode === 'rehearsal') {
          if (st.record) st.record.controllerPath = st.rehearsalInputs.controllerPath;
          this._spawnFlight(st.rehearsalInputs.controllerPath);
        }
        this.os.saveStateDebounced();
        return;
      }
      default: return;
    }
  }
  _recordEvent(type, value) {
    const st = this.st, rec = st.record; if (!rec) return;
    const t = Math.max(0, Number(st.playback.position) || 0);
    // Replace a same-type event at the same instant, otherwise insert sorted.
    const existing = rec.events.findIndex((e) => e.type === type && Math.abs(e.t - t) < 1e-4);
    if (existing >= 0) rec.events[existing].value = deepClone(value);
    else {
      let idx = rec.events.findIndex((e) => e.t > t + 1e-7);
      if (idx < 0) idx = rec.events.length;
      rec.events.splice(idx, 0, { t, type, value: deepClone(value) });
      const job = st.sceneJob;
      if (job && job.evIdx !== undefined && idx < job.evIdx) job.evIdx++;
    }
    rec.dirty = true;
    this.os.saveStateDebounced();
  }
  _truncateRehearsalAfter(target) {
    const st = this.st, rec = st.record; if (!rec) return;
    const eps = 1e-4;
    rec.events = rec.events.filter((e) => e.t <= target + eps);
    rec.controls = rec.controls.filter((c) => c.t <= target + eps);
    rec.checkpoints = rec.checkpoints.filter((c) => c.t <= target + eps);
    if (!rec.checkpoints.length) rec.checkpoints.push({ t: rec.basePosition, sim: deepClone(rec.initialSim), fx: deepClone(rec.initialFx), evIdx: 0, ctlIdx: 0, control: deepClone(rec.initialSim.control) });
    const last = rec.checkpoints[rec.checkpoints.length - 1];
    rec.checkpointNext = Math.max(last.t + 0.5, target);
    rec.endPosition = Math.max(rec.basePosition, target);
    rec.controlCount = rec.controls.length;
    rec.dirty = true;
  }
  _insertControl(write) {
    const rec = this.st.record; if (!rec) return;
    let idx = rec.controls.length;
    for (let i = 0; i < rec.controls.length; i++) {
      if (rec.controls[i].t > write.t + 1e-7) { idx = i; break; }
    }
    rec.controls.splice(idx, 0, write);
    const job = this.st.sceneJob;
    if (job && job.ctlIdx !== undefined && idx < job.ctlIdx) job.ctlIdx++;
    rec.dirty = true;
  }
  _processPick(payload) {
    const st = this.st;
    if (!this.resource || !st.simState) return;
    let res;
    try {
      res = getSceneDevice().pick({
        resource: this.resource, sim: st.simState, cameraMode: st.cameraMode, cameraState: { free: st.camera.free },
        aspect: payload.aspect || 16 / 9, nx: payload.nx || 0, ny: payload.ny || 0, t: st.simState?.t,
      });
    } catch (e) { console.warn('pick', e); res = null; }
    if (!res) { st.selection = null; return; }
    if (res.type === 'part') {
      st.selection = { part: res.part, statusText: res.statusText, damaged: !!res.damaged, partKey: res.partKey };
    } else if (res.type === 'ground' && st.mode === 'rehearsal' && st.record) {
      const sim = st.simState;
      const ang = wrapAngle(Math.atan2(res.point.x - sim.pos.x, res.point.z - sim.pos.z));
      const d = Math.round(deg(ang));
      st.rehearsalInputs.headingDeg = d; st.rehearsalInputs.headingRad = ang;
      this._recordEvent('heading', ang);
      st.selection = { part: '地面目标点', statusText: `已设为目标航向 ${d}°（${res.point.x.toFixed(1)}, ${res.point.z.toFixed(1)}）`, damaged: false };
    } else st.selection = null;
  }
  // ---------------------------------------------------------------------
  // Rehearsal lifecycle
  // ---------------------------------------------------------------------
  _startRehearsal() {
    const st = this.st;
    if (st.mode === 'replay') return this._continueFromReplay();
    if (!this.resource || this.resource.simulated === false) {
      this.systemView?.toast('最小静态场景不支持飞行排演', 'info'); return;
    }
    if (!st.playback) return;
    if (st.mode === 'rehearsal') {
      // Restart a clean mission from the scene's initial show state.
      this._killFlight();
      const fresh = SIM.initialSim(this.resource, { pad: 'A' });
      const freshFx = SIM.initialFx(this.resource);
      st.playback.position = 0; st.playback.duration = 60; st.playback.status = 'playing'; st.playback.loop = false;
      st.mode = 'rehearsal';
      if (st.cameraMode === 'show') st.cameraMode = 'follow';
      st.record = this._newRecord(fresh, freshFx, 0, st.rehearsalInputs.controllerPath || '/Programs/flight-control.nprog');
      st.controlWrites = 0; st.controllerError = null;
      const th = fresh.targetHeading || 0;
      st.rehearsalInputs.headingRad = th; st.rehearsalInputs.headingDeg = Math.round(deg(th));
      st.rehearsalInputs.fault = 'none';
      const w = this.resource.environment?.wind || { x: 0, z: 0 }; const wm = Math.hypot(w.x, w.z);
      st.rehearsalInputs.windSpeed = Number(wm.toFixed(2));
      st.rehearsalInputs.windDir = wm > 1e-4 ? { x: w.x / wm, z: w.z / wm } : { x: 1, z: 0 };
      st.timelineLastClock = this.system.clock;
      this._beginSeekInternal(0, { reset: true, mode: 'rehearsal' });
      this._spawnFlight(st.rehearsalInputs.controllerPath);
      this.os.notify(this.system, { title: '排演已重新开始', body: '从 01 号停机坪初始状态启动新的排演记录。', type: 'info', silent: true });
      this.os.saveStateDebounced();
      return;
    }
    // show -> rehearsal: preserve the currently displayed state, no jump.
    if (!st.simState) return;
    const baseSim = deepClone(st.simState);
    let baseFx = st.fxState ? deepClone(st.fxState) : SIM.initialFx(this.resource);
    baseFx.time = baseSim.t;
    const base = baseSim.t;
    st.mode = 'rehearsal';
    st.playback.position = base; st.playback.duration = Math.max(60, Math.ceil(base + 60)); st.playback.status = 'playing'; st.playback.loop = false;
    if (st.cameraMode === 'show') st.cameraMode = 'follow';
    st.rehearsalInputs.headingRad = baseSim.targetHeading || 0; st.rehearsalInputs.headingDeg = Math.round(deg(baseSim.targetHeading || 0));
    st.rehearsalInputs.fault = baseSim.fault || 'none';
    st.record = this._newRecord(baseSim, baseFx, base, st.rehearsalInputs.controllerPath || '/Programs/flight-control.nprog');
    st.controlWrites = 0; st.controllerError = null;
    st.timelineLastClock = this.system.clock;
    this._beginSeekInternal(base, { reset: true, mode: 'rehearsal' });
    this._spawnFlight(st.rehearsalInputs.controllerPath);
    this.os.notify(this.system, { title: '飞行排演开始', body: '画面从当前状态连续转入排演；飞控进程读取传感器并周期写入控制量。', type: 'info', silent: true });
    this.os.saveStateDebounced();
  }
  _newRecord(sim, fx, base, controllerPath) {
    return {
      format: 'nested-rehearsal-v1', version: 1,
      scenePath: this.st.scenePath, sceneData: null,
      basePosition: base, startPosition: base, endPosition: base,
      controllerPath: controllerPath || '/Programs/flight-control.nprog',
      createdAt: Date.now(),
      initialSim: deepClone(sim), initialFx: deepClone(fx),
      events: [], controls: [], checkpoints: [{ t: base, sim: deepClone(sim), fx: deepClone(fx), evIdx: 0, ctlIdx: 0, control: deepClone(sim.control) }],
      checkpointNext: base + 0.5, dirty: true,
    };
  }
  _continueFromReplay() {
    const st = this.st;
    if (st.mode !== 'replay' || !st.record || !st.simState) return;
    if (!this.resource || this.resource.simulated === false) { this.systemView?.toast('静态场景不能继续排演', 'info'); return; }
    const oldRec = st.record;
    const baseSim = deepClone(st.simState);
    const baseFx = st.fxState ? deepClone(st.fxState) : SIM.initialFx(this.resource);
    baseFx.time = baseSim.t;
    const base = baseSim.t;
    st.mode = 'rehearsal';
    st.playback.position = base; st.playback.duration = Math.max(60, Math.ceil(base + 60)); st.playback.status = 'playing'; st.playback.loop = false;
    if (st.cameraMode === 'show') st.cameraMode = 'follow';
    st.rehearsalInputs.headingRad = baseSim.targetHeading || 0; st.rehearsalInputs.headingDeg = Math.round(deg(baseSim.targetHeading || 0));
    st.rehearsalInputs.fault = baseSim.fault || 'none';
    st.rehearsalInputs.controllerPath = oldRec.controllerPath || '/Programs/flight-control.nprog';
    st.record = this._newRecord(baseSim, baseFx, base, st.rehearsalInputs.controllerPath);
    st.record.continuedFrom = oldRec.createdAt || 0;
    st.controlWrites = 0; st.controllerError = null;
    st.timelineLastClock = this.system.clock;
    this._beginSeekInternal(base, { reset: true, mode: 'rehearsal' });
    this._spawnFlight(st.rehearsalInputs.controllerPath);
    this.os.notify(this.system, { title: '从回放位置继续排演', body: '原排演记录保持不变；当前窗口将保存一段新的连续后续记录。', type: 'success', silent: true });
    this.os.saveStateDebounced();
  }
  _killFlight() {
    const st = this.st;
    if (!st.flightPid) return;
    const pid = st.flightPid;
    st.flightPid = null;
    const p = this.system.findProc(pid);
    if (p && p.status !== 'ended' && p.status !== 'error') {
      this._switchingFlight = true;
      try { this.system.killProcess(pid, 'controller-switch'); } catch (e) { /* ignore */ }
      this._switchingFlight = false;
    }
  }
  _spawnFlight(path) {
    const st = this.st;
    if (st.flightPid) this._killFlight();
    const p = normalizePath(path || '/Programs/flight-control.nprog');
    if (!this.system.vfs.exists(p)) {
      st.controllerError = `飞控程序不存在：${p}`;
      this.systemView?.toast('飞控启动失败', 'error', st.controllerError);
      return false;
    }
    st.controllerError = null;
    const res = this.system.spawnProgram(p, {
      kind: 'flight', appWindowId: this.win.id, appId: 'player',
      name: '飞控 · ' + baseName(p), baseMemoryKb: 160,
    });
    if (!res.ok) {
      st.controllerError = res.error || '启动失败';
      this.systemView?.toast('飞控启动失败', 'error', st.controllerError);
      return false;
    }
    st.flightPid = res.pid;
    this.systemView?.toast('飞控进程已启动', 'success', `PID ${res.pid} · ${baseName(p)}`, 'player');
    this.os.refreshAllTasks();
    return true;
  }
  _recordRehearsalPoint() {
    const st = this.st, rec = st.record;
    if (!rec || st.mode !== 'rehearsal') return;
    if (st.seeking || !st.simState || !st.fxState) return;
    const simT = st.simState.t, fxT = st.fxState.time;
    if (Math.abs(simT - fxT) > FX_DT * 0.6) return;
    const ci = st.committedIndices;
    if (simT < (rec.checkpointNext ?? 0) - 1e-6) return;
    const last = rec.checkpoints[rec.checkpoints.length - 1];
    if (last && simT <= last.t + 0.1) { rec.checkpointNext = last.t + 0.5; return; }
    const evIdx = ci && Math.abs(ci.time - simT) < 1e-4 ? ci.evIdx : (rec.checkpoints[rec.checkpoints.length - 1]?.evIdx || 0);
    const ctlIdx = ci && Math.abs(ci.time - simT) < 1e-4 ? ci.ctlIdx : (rec.checkpoints[rec.checkpoints.length - 1]?.ctlIdx || 0);
    rec.checkpoints.push({ t: simT, sim: deepClone(st.simState), fx: deepClone(st.fxState), evIdx, ctlIdx, control: deepClone(st.simState.control) });
    if (rec.checkpoints.length > 260) rec.checkpoints.splice(1, rec.checkpoints.length - 260);
    rec.checkpointNext = simT + 0.5;
    rec.endPosition = Math.max(rec.endPosition || 0, simT);
  }
  async saveRehearsalRecord() {
    const st = this.st, rec = st.record;
    if (st.mode !== 'rehearsal' || !rec) { this.systemView?.toast('当前没有进行中的排演记录', 'info'); return null; }
    this._recordRehearsalPoint();
    const out = deepClone(rec);
    out.sceneData = deepClone(this.resource);
    out.format = 'nested-rehearsal-v1'; out.version = 1;
    out.endPosition = Math.max(out.endPosition || 0, st.simState?.t || rec.basePosition || 0);
    out.duration = out.endPosition;
    out.dirty = false;
    // Always include a final checkpoint at the latest complete state.
    if (st.simState && st.fxState && Math.abs(st.simState.t - st.fxState.time) <= FX_DT * 0.6) {
      const last = out.checkpoints[out.checkpoints.length - 1];
      if (!last || st.simState.t > last.t + 1e-4) {
        const ci = st.committedIndices;
        out.checkpoints.push({ t: st.simState.t, sim: deepClone(st.simState), fx: deepClone(st.fxState), evIdx: ci && Math.abs(ci.time - st.simState.t) < 1e-4 ? ci.evIdx : (last?.evIdx || 0), ctlIdx: ci && Math.abs(ci.time - st.simState.t) < 1e-4 ? ci.ctlIdx : (last?.ctlIdx || 0), control: deepClone(st.simState.control) });
      }
    }
    out.savedAt = Date.now();
    const text = JSON.stringify(out);
    const kb = byteLength(text) / 1024;
    if (!this.system.canStoreKb(kb + 2)) {
      this.systemView?.toast('保存排演记录失败：存储配额不足', 'error', `需要 ${kb.toFixed(1)} KB`);
      this.os.notify(this.system, { title: '排演记录保存失败', body: '存储配额不足，可先清理回收站或提高存储配额。', type: 'error' });
      return null;
    }
    try {
      this.system.vfs.mkdirp('/Rehearsals');
      const stamp = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const baseNameStr = `rehearsal-${stamp.getFullYear()}${p2(stamp.getMonth() + 1)}${p2(stamp.getDate())}-${p2(stamp.getHours())}${p2(stamp.getMinutes())}${p2(stamp.getSeconds())}`;
      let path = `/Rehearsals/${baseNameStr}.rehearsal`, i = 2;
      while (this.system.vfs.exists(path)) path = `/Rehearsals/${baseNameStr}-${i++}.rehearsal`;
      this.system.vfs.writeFile(path, text, { overwrite: true });
      this.system.chargeAppWork('player', Math.max(2, Math.ceil(kb / 6)));
      rec.dirty = false; rec.savedPath = path;
      this.os.notify(this.system, { title: '排演记录已保存', body: `${path} · ${(kb / 1024).toFixed(2)} MB`, type: 'success' });
      this.os.onFileChanged(this.system, path);
      this.os.saveStateDebounced();
      return path;
    } catch (e) {
      this.systemView?.toast('保存排演记录失败：' + (e.message || e), 'error');
      return null;
    }
  }
  getSensorsForFlight() {
    const st = this.st;
    if (st.error || !this.resource || this.resource.simulated === false) return null;
    const sim = st.simState;
    if (!sim) return null;
    const s = SIM.getSensors(this.resource, sim);
    return s;
  }
  setControlFromFlight(ctrl) {
    const st = this.st;
    if (st.mode !== 'rehearsal' || !st.record) return false;
    if (st.playback?.status !== 'playing' || st.seeking || st.simSeeking || st.fxSeeking) return true;
    const pb = st.playback;
    const t = Math.max(0, Number((pb?.position ?? st.simState?.t ?? 0).toFixed(4)));
    const write = { t, c: clamp(Number(ctrl.c) || 0, 0, 1.25), roll: clamp(Number(ctrl.roll) || 0, -1, 1), pitch: clamp(Number(ctrl.pitch) || 0, -1, 1), yaw: clamp(Number(ctrl.yaw) || 0, -1, 1), seq: ++st.controlSeq };
    this._insertControl(write);
    st.controlWrites = (st.controlWrites || 0) + 1;
    st.record.controlCount = st.record.controls.length;
    st.lastControl = { ...write };
    return true;
  }
  // ---------------------------------------------------------------------
  // Scene process
  // ---------------------------------------------------------------------
  _sceneUnit(proc, sys) {
    const st = this.st;
    if (!st.processes || st.error) return false;
    // Drain messages; a seek supersedes queued ticks and starts a new job.
    let pendingSeek = null, pendingTick = null;
    const msgs = proc.messages.splice(0);
    for (const m of msgs) {
      if (m.type === 'player.seek') { pendingSeek = m.payload; pendingTick = null; }
      else if (m.type === 'player.tick') {
        if (pendingSeek) {
          if (m.payload.epoch === pendingSeek.epoch) { pendingTick = m.payload; /* ignore until after seek commit */ }
          else if (m.payload.epoch > pendingSeek.epoch) { pendingSeek = null; pendingTick = m.payload; }
        } else {
          if (!pendingTick || m.payload.epoch >= pendingTick.epoch) pendingTick = m.payload;
          if (pendingTick && m.payload.epoch > pendingTick.epoch) pendingTick = m.payload;
          pendingTick = m.payload;
        }
      }
    }
    if (pendingSeek) {
      this._startSceneSeek(pendingSeek);
      st.queuedTick = pendingTick;
      pendingTick = null;
    }
    if (this.resource.simulated === false) {
      if (pendingTick) {
        const t = clamp(Number(pendingTick.target) || 0, 0, st.playback?.duration || 0);
        st.frameTime = t; st.simState = null; st.fxState = null; st.seeking = false; st.simSeeking = false; st.fxSeeking = false;
      }
      return false;
    }
    if (pendingTick) this._applySceneTick(pendingTick);
    let job = st.sceneJob;
    if (!job) return false;
    // Rehearsal/replay: authoritative record for inputs.
    const rec = st.record;
    const isSeek = job.kind === 'seek';
    const maxSteps = isSeek ? SEEK_STEPS_PER_UNIT : 1;
    let steps = 0;
    let sentFinal = false;
    for (let n = 0; n < maxSteps; n++) {
      const t = job.workSim.t;
      if (t + SIM_DT > job.target + 1e-6) break;
      if ((job.mode === 'rehearsal' || job.mode === 'replay') && rec) {
        while (job.evIdx < rec.events.length && rec.events[job.evIdx].t <= t + 1e-6) {
          SIM.applyRehearsalEvent(this.resource, job.workSim, rec.events[job.evIdx]);
          job.evIdx++;
        }
        while (job.ctlIdx < rec.controls.length && rec.controls[job.ctlIdx].t <= t + 1e-6) {
          const w = rec.controls[job.ctlIdx++];
          job.workSim.control = { c: w.c, roll: w.roll, pitch: w.pitch, yaw: w.yaw };
          job.workSim.controlSeq = (job.workSim.controlSeq || 0) + 1;
        }
      }
      SIM.stepSim(this.resource, job.workSim, SIM_DT, { autoShow: job.mode === 'show' });
      steps++;
      // FX sample at each 30 Hz boundary
      if (job.workSim.t * FPS >= job.nextFxStep - 1e-5) {
        const final = isSeek && job.workSim.t >= job.target - 1e-6;
        const summary = SIM.fxSummaryFromSim(job.workSim);
        this._sendFxSample({ epoch: job.epoch, time: job.workSim.t, summary, commit: isSeek ? final : true, final: final });
        job.nextFxStep++;
        if (final) { job.finalSent = true; sentFinal = true; }
      }
      if (!isSeek) {
        // Live frame commit while playing.
        st.simState = job.workSim;
        st.frameTime = job.workSim.t;
        st.committedIndices = { time: job.workSim.t, evIdx: job.evIdx, ctlIdx: job.ctlIdx };
      }
    }
    if (!isSeek) {
      st.sceneJob = job;
      if (steps === 0) {
        // Caught up to the target; wait for the next timeline tick. Keep job.
        return false;
      }
      return true;
    }
    // Seek job: has the target been reached?
    const reached = job.workSim.t + SIM_DT > job.target + 1e-6 || job.workSim.t >= job.target - 1e-6;
    if (!reached) { st.sceneJob = job; return true; }
    // Commit the complete frame atomically (first presentation at target).
    st.simState = deepClone(job.workSim);
    st.frameTime = st.simState.t;
    st.committedIndices = { time: st.simState.t, evIdx: job.evIdx, ctlIdx: job.ctlIdx };
    st.simSeeking = false;
    st.sceneJob = null;
    st.queuedTick = null;
    if (!sentFinal) {
      this._sendFxCommit(job.epoch, st.simState.t);
    }
    return false;
  }
  _sendFxSample(payload) {
    const fxPid = this.st.processes?.fxPid; if (!fxPid) return;
    this.system.sendServiceMessage(this.st.processes?.scenePid || null, fxPid, 'fx.sample', payload);
  }
  _sendFxCommit(epoch, time) {
    const fxPid = this.st.processes?.fxPid; if (!fxPid) return;
    this.system.sendServiceMessage(this.st.processes?.scenePid || null, fxPid, 'fx.commit', { epoch, time });
  }
  _applySceneTick(msg) {
    const st = this.st;
    if (!st.playback) return;
    if (st.simSeeking || st.fxSeeking || st.seeking) {
      // A seek is still catching up in the processes; ticks will resume once
      // the complete frame is committed. Keep the latest one if needed.
      if (!st.sceneJob) st.queuedTick = msg;
      return;
    }
    if (!st.sceneJob) {
      if (!st.simState) return;
      if (st.mode === 'replay' && st.fxWorkState && st.fxState && st.fxWorkState !== st.fxState && !st.fxSeeking) {
        // FX state was reset by a replay seek; make it live.
      }
      const ci = st.committedIndices || { evIdx: 0, ctlIdx: 0 };
      const job = {
        kind: 'play', epoch: msg.epoch, target: msg.target, workSim: st.simState,
        evIdx: ci.evIdx ?? 0, ctlIdx: ci.ctlIdx ?? 0,
        nextFxStep: Math.floor(st.simState.t * FPS + 1e-6) + 1,
        mode: st.mode, finalSent: false,
      };
      st.sceneJob = job;
      st.fxWorkState = st.fxState; st.fxWorkEpoch = msg.epoch; st.fxSeeking = false;
    } else {
      const job = st.sceneJob;
      if (msg.epoch < job.epoch) return;
      if (msg.epoch > job.epoch || job.kind === 'seek') { st.queuedTick = msg; return; }
      if (msg.target > job.target) job.target = msg.target;
    }
  }
  _startSceneSeek(msg) {
    const st = this.st, pb = st.playback;
    const epoch = msg.epoch;
    const mode = msg.mode || st.mode;
    let target = Number(msg.target) || 0;
    if (pb && st.mode !== 'rehearsal') target = clamp(target, 0, Math.max(0, pb.duration || target));
    st.epoch = epoch;
    st.seeking = true; st.simSeeking = true; st.fxSeeking = true;
    st.sceneJob = null; st.queuedTick = null;
    if (this.resource.simulated === false) {
      st.frameTime = clamp(target, 0, st.playback?.duration || target);
      st.simState = null; st.fxState = null; st.simSeeking = false; st.fxSeeking = false; st.seeking = false;
      return;
    }
    if (mode === 'replay' && st.record) {
      const res = SIM.rehearsalReplayAt(this.resource, st.record, target, true);
      st.simState = res.sim; st.fxState = res.fx; st.frameTime = res.sim.t;
      st.committedIndices = { time: res.sim.t, evIdx: res.evIdx, ctlIdx: res.ctlIdx };
      st.simSeeking = false; st.fxSeeking = true; st.seeking = true;
      st.fxWorkState = deepClone(res.fx); st.fxWorkEpoch = epoch; st.fxWorkTime = res.sim.t;
      const fxPid = st.processes?.fxPid;
      if (fxPid) {
        this.system.sendServiceMessage(st.processes?.scenePid || null, fxPid, 'fx.reset', { epoch, fxState: res.fx, time: res.sim.t, commit: true });
      } else { st.fxState = res.fx; st.fxSeeking = false; st.seeking = false; }
      return;
    }
    // show / rehearsal: start from initial (or rehearsal base) and catch up.
    let startSim, startFx, startT;
    if (mode === 'rehearsal' && st.record) {
      startSim = deepClone(st.record.initialSim); startT = st.record.basePosition ?? startSim.t; startSim.t = startT;
      startFx = deepClone(st.record.initialFx); startFx.time = startT;
    } else {
      startSim = SIM.initialSim(this.resource, { pad: 'A' }); startT = 0;
      startFx = SIM.initialFx(this.resource); startFx.time = 0;
    }
    const fxPid = st.processes?.fxPid;
    st.fxWorkState = deepClone(startFx); st.fxWorkEpoch = epoch; st.fxWorkTime = startT;
    if (fxPid) {
      this.system.sendServiceMessage(st.processes?.scenePid || null, fxPid, 'fx.reset', { epoch, fxState: startFx, time: startT, commit: false });
    }
    if (target <= startT + 1e-7) {
      st.simState = deepClone(startSim); st.frameTime = startSim.t;
      st.committedIndices = { time: startSim.t, evIdx: 0, ctlIdx: 0 };
      st.simSeeking = false; st.sceneJob = null;
      if (fxPid) this.system.sendServiceMessage(st.processes?.scenePid || null, fxPid, 'fx.reset', { epoch, fxState: startFx, time: startT, commit: true });
      else { st.fxState = deepClone(startFx); st.fxSeeking = false; st.seeking = false; }
      return;
    }
    const targetQ = mode === 'rehearsal' ? target : clamp(target, 0, st.playback?.duration || target);
    st.sceneJob = {
      kind: 'seek', epoch, target: Math.max(targetQ, startT), workSim: startSim,
      evIdx: 0, ctlIdx: 0, nextFxStep: Math.floor(startT * FPS + 1e-6) + 1,
      mode, finalSent: false, targetStrict: target,
    };
  }
  _fxUnit(proc, sys) {
    const st = this.st;
    if (!st.processes || st.error) return false;
    let didSample = false;
    while (proc.messages.length && !didSample) {
      const m = proc.messages.shift();
      if (m.type === 'fx.reset') {
        const pl = m.payload;
        if (pl.epoch < (st.fxWorkEpoch || 0) && !pl.commit) continue;
        st.fxWorkState = deepClone(pl.fxState);
        st.fxWorkTime = pl.time; st.fxWorkEpoch = pl.epoch;
        if (pl.commit) {
          st.fxState = deepClone(st.fxWorkState);
          st.fxState.time = pl.time;
          st.fxSeeking = false; st.seeking = !!(st.simSeeking || st.fxSeeking);
          if (!st.simState && st.playback) st.frameTime = pl.time;
        }
      } else if (m.type === 'fx.sample') {
        const pl = m.payload;
        if (pl.epoch < (st.fxWorkEpoch || 0)) continue;
        if (!st.fxWorkState) st.fxWorkState = deepClone(st.fxState || SIM.initialFx(this.resource));
        if (pl.epoch > (st.fxWorkEpoch || 0)) st.fxWorkEpoch = pl.epoch;
        const summary = pl.summary;
        if (summary && summary.t > (st.fxWorkState.time || 0) + 1e-6) {
          SIM.fxStep(this.resource, summary, st.fxWorkState, FX_DT);
          st.fxWorkState.time = summary.t;
        }
        if (pl.commit) {
          st.fxState = st.fxWorkState;
          if (pl.final) {
            st.fxSeeking = false; st.seeking = !!(st.simSeeking || st.fxSeeking);
          }
        }
        didSample = true;
      } else if (m.type === 'fx.commit') {
        const pl = m.payload;
        if (pl.epoch < (st.fxWorkEpoch || 0)) continue;
        if (!st.fxWorkState) st.fxWorkState = deepClone(st.fxState || SIM.initialFx(this.resource));
        st.fxState = st.fxWorkState;
        st.fxSeeking = false; st.seeking = !!(st.simSeeking || st.fxSeeking);
      }
    }
    return proc.messages.length > 0;
  }
  // ---------------------------------------------------------------------
  // UI, rendering, inspection, lifecycle
  // ---------------------------------------------------------------------
  _phaseFor(t) {
    const res = this.resource || {};
    const phases = res.show?.phases || [];
    let cur = null;
    for (const p of phases) { if (p.t <= t + 1e-6) cur = p; else break; }
    if (cur) return cur;
    return { label: '准备就绪', sub: res.environment?.timeOfDay ? `${res.environment.timeOfDay} · ${res.environment.weather || ''}` : '' };
  }
  tickUi(now, tickCount) {
    const st = this.st;
    if (this.controls) this.controls.update();
    if (st.error || !this.controls) return;
    if ((tickCount % 4) === 0 && st.mode === 'rehearsal' && st.playback?.status === 'playing') this._recordRehearsalPoint();
    const simT = st.simState?.t ?? st.frameTime ?? 0;
    // phase
    let phase;
    if (st.mode === 'rehearsal') {
      const s = st.simState;
      const fault = s?.fault && s.fault !== 'none' ? s.fault : (st.rehearsalInputs?.fault && st.rehearsalInputs.fault !== 'none' ? st.rehearsalInputs.fault : null);
      phase = s?.crashed ? { label: '撞击与余波', sub: '残骸、烟尘与火焰由场景与特效进程演化' } :
        fault === 'tailRotor' ? { label: '尾桨失效 · 偏航失控', sub: '飞控写入周期变长或控制不足时机体发散' } :
        fault === 'mainRotor' ? { label: '主旋翼失稳', sub: '升力不对称，姿态发散' } :
        fault === 'engine' ? { label: '发动机失效', sub: '升力下降' } :
        (s?.onGround ? { label: '排演 · 起飞准备', sub: `飞控：${baseName(st.rehearsalInputs?.controllerPath || '')} · 周期写入总距与舵面` } : { label: '飞行排演', sub: '飞控进程读取带时间戳的传感器并写入控制量' });
    } else if (st.mode === 'replay') {
      phase = { label: '排演记录回放', sub: '回放结果由记录中的初态、输入与控制时序决定，不随当前预算变化' };
    } else {
      phase = this._phaseFor(simT);
    }
    const pk = phase.label + '|' + (phase.sub || '');
    if (pk !== this._lastPhaseKey) {
      this._lastPhaseKey = pk;
      if (this.phaseLabelEl) this.phaseLabelEl.textContent = phase.label;
      if (this.phaseSubEl) this.phaseSubEl.textContent = phase.sub || '';
    }
    // selection
    if (this.selectionEl) {
      const sel = st.selection;
      if (sel) {
        this.selectionEl.innerHTML = `${icon('eye')}<span><b>${esc(sel.part)}</b><em>${esc(sel.statusText || '')}</em></span>`;
        this.selectionEl.classList.toggle('damaged', !!sel.damaged);
        this.selectionEl.classList.add('has-selection');
      } else {
        if (this.selectionEl.dataset.empty !== '1') {
          this.selectionEl.innerHTML = `${icon('mouse')}<span>点击机体部件查看名称与损坏状态${st.mode === 'rehearsal' ? ' · 点击地面可设为目标航向' : ''}</span>`;
          this.selectionEl.classList.remove('damaged'); this.selectionEl.classList.remove('has-selection');
          this.selectionEl.dataset.empty = '1';
        }
      }
      if (sel) this.selectionEl.dataset.empty = '0';
    }
    // overlays
    const frozen = this.system.effectiveState() !== 'running';
    if (this.frozenEl) {
      this.frozenEl.hidden = !frozen;
      if (frozen) this.frozenEl.innerHTML = `${icon('pause')}<span><b>源系统${stateCn(this.system.effectiveState())}</b><small>画面冻结在最后提交的状态；投送外框仍可移动、缩放与最小化</small></span>`;
    }
    const seeking = !!(st.simSeeking || st.fxSeeking || st.seeking);
    if (this.seekingEl) this.seekingEl.hidden = !seeking || frozen;
    // rehearsal info chip
    if (this.rehearsalInfoEl) {
      if (st.mode === 'rehearsal') {
        this.rehearsalInfoEl.hidden = false;
        const kind = st.simState?.fault && st.simState.fault !== 'none' ? faultLabel(st.simState.fault) : '无故障';
        this.rehearsalInfoEl.innerHTML = `<span>${icon('rehearsal')} 排演</span><span>风 ${st.rehearsalInputs?.windSpeed ?? 0} m/s</span><span>目标航向 ${Math.round(st.rehearsalInputs?.headingDeg ?? 0)}°</span><span>故障 ${kind}</span><span>控制写入 ${st.controlWrites || 0}</span>`;
      } else this.rehearsalInfoEl.hidden = true;
    }
    this.el.classList.toggle('is-frozen', frozen);
    this.el.classList.toggle('is-seeking', seeking);
    this.el.classList.toggle('mode-rehearsal', st.mode === 'rehearsal');
    this.el.classList.toggle('mode-replay', st.mode === 'replay');
  }
  renderFrame(now) {
    if (!this.canvas || !this.resource || this.st.error) return;
    if (this.canvas.clientWidth < 2 || this.canvas.clientHeight < 2) return;
    const st = this.st;
    getSceneDevice().renderView({
      canvas: this.canvas, resource: this.resource, sim: st.simState, fx: st.fxState,
      cameraMode: st.cameraMode || 'show', cameraState: { free: st.camera?.free }, t: st.simState?.t ?? st.frameTime ?? 0,
    });
  }
  inspectPlayer() {
    const st = this.st;
    if (!st || !st.initialized) return null;
    const pb = st.playback || { status: 'stopped', position: 0, duration: 0, rate: 1 };
    return {
      windowId: this.win.id, systemId: this.win.systemId,
      state: st.error ? 'error' : (pb.status || 'stopped'),
      position: Number((pb.position || 0).toFixed(4)), duration: Number((pb.duration || 0).toFixed(4)),
      rate: Number(pb.rate || 1), scene: st.scenePath || '', frameTime: Number(((st.simState?.t ?? st.frameTime ?? 0)).toFixed(4)),
      mode: st.mode || 'show', frameRate: FPS, seeking: !!(st.simSeeking || st.fxSeeking || st.seeking),
      error: st.error || null,
    };
  }
  showOpenPicker() {
    if (this.pickerEl) { this.pickerEl.remove(); this.pickerEl = null; return; }
    let files = [];
    try { files = this.system.vfs.findFiles((n, p) => p.endsWith('.scene') || p.endsWith('.rehearsal'), '/'); } catch (e) { /* ignore */ }
    const pop = h('div', { class: 'popover player-picker' });
    pop.appendChild(h('div', { class: 'menu-title', text: '打开场景或排演记录' }));
    const list = h('div', { class: 'editor-picker-list' });
    for (const fp of files) {
      const isRec = fp.endsWith('.rehearsal');
      const b = h('button', { class: `editor-pick-item ${fp === this.st.scenePath ? 'active' : ''}`, type: 'button' });
      b.innerHTML = `<span class="file-badge kind-${isRec ? 'rehearsal' : 'scene'}">${icon(isRec ? 'rehearsal' : 'scene')}</span><span class="pick-text"><b>${esc(baseName(fp))}</b><small>${esc(dirName(fp))}${isRec ? ' · 排演回放' : ' · 场景资源'}</small></span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        pop.remove(); this.pickerEl = null;
        const sys = this.system;
        this.os.removeWindow(this.win, { source: 'player-open-file' });
        if (isRec) this.os.openPlayer(sys, { rehearsalPath: fp, mode: 'replay' });
        else this.os.openPlayer(sys, { scenePath: fp, mode: 'show' });
      });
      list.appendChild(b);
    }
    if (!files.length) list.appendChild(h('div', { class: 'empty-note', text: '本系统没有 .scene 或 .rehearsal 文件' }));
    pop.appendChild(list);
    const r = this.controls.refs.open.getBoundingClientRect(), pr = this.el.getBoundingClientRect();
    const scale = pr.width / (this.el.offsetWidth || 1) || 1;
    pop.style.left = Math.max(8, (r.left - pr.left) / scale) + 'px';
    pop.style.bottom = ((pr.bottom - r.top) / scale + 6) + 'px';
    pop.style.top = 'auto';
    this.el.appendChild(pop);
    this.pickerEl = pop;
    this.os.setActivePopup(this.systemView, 'player-picker');
  }
  closePopups() { if (this.pickerEl) { this.pickerEl.remove(); this.pickerEl = null; } }
  onProgramOutput(proc, line) {}
  onProcessEnded(proc, reason) {
    const st = this.st;
    if (!st || !st.processes) return;
    if (proc.pid === st.flightPid) {
      st.flightPid = null;
      if (!this._switchingFlight && !this.closing && st.mode === 'rehearsal') {
        st.controllerError = proc.error ? `飞控程序错误：${proc.error.message}` : '飞控进程已结束';
        this.os.notify(this.system, { title: '飞控进程已结束', body: st.controllerError, type: 'warning' });
      }
    }
  }
  get isFrozen() { return this.system.effectiveState() !== 'running'; }
  onWindowResized() { this.closePopups(); }
  onRestored() { this._lastPhaseKey = ''; this._lastUiSig = ''; this.tickUi(performance.now(), 0); }
  onExternalWindowClosed() {}
  async beforeClose() { return true; }
  destroy(force = false) {
    if (this.closing) return;
    this.closing = true;
    this.closePopups();
    const st = this.st;
    if (st && st.processes) {
      const pids = [st.processes.flightPid, st.processes.timelinePid, st.processes.scenePid, st.processes.fxPid, st.flightPid].filter((x, i, a) => x && a.indexOf(x) === i);
      for (const pid of pids) {
        const p = this.system.findProc(pid);
        if (p && p.status !== 'ended' && p.status !== 'error') {
          try { this.system.killProcess(pid, 'app-closed'); } catch (e) { /* ignore */ }
        }
      }
    }
    this.controls = null;
  }
}
function faultLabel(f) {
  return f === 'tailRotor' ? '尾桨失效' : f === 'mainRotor' ? '主旋翼失稳' : f === 'engine' ? '发动机失效' : '无';
}
