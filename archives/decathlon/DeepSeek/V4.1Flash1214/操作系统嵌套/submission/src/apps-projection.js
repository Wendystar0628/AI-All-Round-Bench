import { h, clear, icon, esc, fmtTime, clamp } from './ui.js';
import { getSceneDevice } from './scene3d.js';
import { buildPlayerControls } from './player-controls.js';
import { drawChart, chartHit, interpolateModel } from './chart.js';

const STATE_CN = { running: '运行中', paused: '已暂停', stopped: '已停止', error: '内核错误' };
function stateCn(s) { return STATE_CN[s] || s; }

export class ProjectionApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv;
    this.system = os.systems.get(win.systemId); // target (ancestor) system
    this.el = h('div', { class: 'projection-app' });
    container.appendChild(this.el);
    this.sourceSystemId = win.sourceSystemId;
    this.sourceWindowId = win.sourceWindowId;
    this.sourceAppId = win.sourceAppId;
    this._builtKey = null;
    this.controls = null;
    this._hoverSent = null;
    this._tick = 0;
    this._renderUI();
  }
  _source() {
    const srcSys = this.os.systems.get(this.sourceSystemId);
    const wv = this.os.windows.get(this.sourceWindowId);
    if (!srcSys || !wv || !wv.win || wv.win.appId !== this.sourceAppId) return null;
    return { sys: srcSys, win: wv.win, wv, app: wv.appView, state: wv.win.appState };
  }
  _frozen() {
    const src = this._source();
    if (!src) return true;
    return src.sys.effectiveState() !== 'running';
  }
  _frozenReason() {
    const src = this._source();
    if (!src) return '来源窗口已关闭';
    const st = src.sys.effectiveState();
    if (st === 'paused') return `源系统 ${src.sys.id} 已暂停`;
    if (st === 'stopped') return `源系统 ${src.sys.id} 已停止`;
    if (st === 'error') return `源系统 ${src.sys.id} 内核错误`;
    return '';
  }
  _renderUI() {
    const src = this._source();
    if (!src || !src.app || !src.state || !src.state.initialized) {
      this._builtKey = null;
      this.controls = null;
      this.el.innerHTML = `<div class="projection-placeholder"><span class="spinner"></span><div><b>正在等待来源窗口…</b><small>${esc(this.sourceSystemId)} / ${esc(this.sourceWindowId)}</small></div></div>`;
      return;
    }
    const key = `${this.sourceSystemId}:${this.sourceWindowId}:${this.sourceAppId}`;
    if (this._builtKey === key) return;
    this._builtKey = key;
    this.el.innerHTML = '';
    if (this.sourceAppId === 'player') this._buildPlayer(src);
    else if (this.sourceAppId === 'charts') this._buildChart(src);
    else this.el.innerHTML = `<div class="projection-placeholder"><div><b>不支持的投送来源</b></div></div>`;
  }
  // ------------------------------------------------------------------
  // Player projection
  // ------------------------------------------------------------------
  _buildPlayer(src) {
    const st = src.state;
    this.el.className = 'projection-app projection-player';
    const head = h('div', { class: 'projection-source-bar' });
    this.headSourceEl = h('span', { class: 'psb-source' });
    this.headStateEl = h('span', { class: 'psb-state' });
    this.headTitleEl = h('b', { class: 'psb-title' });
    head.append(h('span', { class: 'psb-ico', html: icon('projection') }), this.headTitleEl, this.headSourceEl, this.headStateEl);
    this.stageEl = h('div', { class: 'player-stage projection-stage' });
    this.canvas = h('canvas', { class: 'player-canvas', testid: 'player-view', dataset: { systemId: this.win.systemId, windowId: this.win.id }, attrs: { 'aria-label': '投送的三维场景视图' } });
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.stageEl.appendChild(this.canvas);
    const top = h('div', { class: 'player-top-overlay' });
    const badge = h('div', { class: 'player-badge projection-badge' });
    badge.innerHTML = `<span class="pb-number">24</span><span class="pb-text"><b>${esc(st.resource?.name || '24 号直升机')}</b><small>投送视图 · 源应用计算</small></span>`;
    this.phaseEl = h('div', { class: 'player-phase' });
    this.phaseEl.innerHTML = `<span class="phase-dot"></span><span class="phase-text"><b class="player-phase-label">—</b><small class="player-phase-sub"></small></span>`;
    this.phaseLabelEl = this.phaseEl.querySelector('.player-phase-label');
    this.phaseSubEl = this.phaseEl.querySelector('.player-phase-sub');
    top.append(badge, this.phaseEl);
    const bottom = h('div', { class: 'player-bottom-overlay' });
    this.selectionEl = h('div', { class: 'player-selection', testid: 'player-selection', dataset: { systemId: this.win.systemId, windowId: this.win.id }, text: '点击机体部件查看名称与损坏状态' });
    this.frozenEl = h('div', { class: 'player-frozen', hidden: true });
    this.seekingEl = h('div', { class: 'player-seeking', hidden: true });
    this.seekingEl.innerHTML = `<span class="spinner"></span><div><b>源应用正在取样…</b><small>投送不另启播放器，仅显示源进程提交的最新完整帧</small></div>`;
    bottom.append(this.selectionEl, this.frozenEl, this.seekingEl);
    this.stageEl.append(top, bottom);
    this.el.appendChild(head);
    this.el.appendChild(this.stageEl);
    this.controls = buildPlayerControls({
      os: this.os, win: this.win, projection: true, getState: () => this._source()?.state || null,
      getSystem: () => this._source()?.sys || null,
      listControllers: () => { const s = this._source(); try { return s?.app?.listControllers ? s.app.listControllers() : ['/Programs/flight-control.nprog']; } catch (e) { return ['/Programs/flight-control.nprog']; } },
      onAction: (action, value) => this.os.forwardProjectionInput(this.win, action, value),
      local: { continue: () => this.os.forwardProjectionInput(this.win, 'continue-rehearsal') },
      isFrozen: () => this._frozen(),
    });
    // Hide actions that don't make sense on the target shell.
    this.controls.refs.open?.classList.add('hidden');
    this.el.appendChild(this.controls.el);
    if (this.controls.refs.saveBtn) this.controls.refs.saveBtn.classList.add('hidden');
    // canvas input forwarding
    const canvas = this.canvas;
    let drag = null;
    canvas.addEventListener('click', (e) => {
      if (drag && drag.moved) { drag.moved = false; return; }
      if (this._frozen()) return;
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      this.os.forwardProjectionInput(this.win, 'pick', { nx, ny, aspect: rect.width / Math.max(1, rect.height) });
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this._frozen()) return;
      const st2 = this._source()?.state; if (!st2 || st2.cameraMode !== 'free') return;
      e.preventDefault();
      drag = { x: e.clientX, y: e.clientY, moved: false, pid: e.pointerId };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved = true;
      this.os.forwardProjectionInput(this.win, 'camera-orbit', { dx, dy });
    });
    const endDrag = () => { if (!drag) return; try { canvas.releasePointerCapture(drag.pid); } catch (e) { /* ignore */ } setTimeout(() => { drag = null; }, 20); };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => {
      const st2 = this._source()?.state;
      if (!st2 || st2.cameraMode !== 'free' || this._frozen()) return;
      e.preventDefault();
      this.os.forwardProjectionInput(this.win, 'camera-zoom', { delta: Math.sign(e.deltaY) * Math.min(4, Math.abs(e.deltaY) * 0.02 + 0.4) });
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  _renderPlayer() {
    const src = this._source();
    if (!src || this.sourceAppId !== 'player') return;
    const st = src.state, sys = src.sys;
    if (!this.canvas || !st.resource) return;
    this.el.classList.toggle('is-frozen', sys.effectiveState() !== 'running');
    if (this.headTitleEl) this.headTitleEl.textContent = `投送 · ${st.resource.name || '三维场景'}`;
    if (this.headSourceEl) this.headSourceEl.textContent = `来自 ${sys.id} / ${src.win.id}`;
    if (this.headStateEl) { this.headStateEl.textContent = stateCn(sys.effectiveState()); this.headStateEl.className = 'psb-state state-' + sys.effectiveState(); }
    const simT = st.simState?.t ?? st.frameTime ?? 0;
    const pb = st.playback || {};
    const mode = st.mode || 'show';
    let label = '投送视图', sub = '源应用保持独立状态；目标桌面只承载外框、显示与输入转发';
    if (mode === 'show') {
      const phases = st.resource?.show?.phases || [];
      let cur = null; for (const p of phases) { if (p.t <= simT + 1e-6) cur = p; else break; }
      if (cur) { label = cur.label; sub = cur.sub || ''; }
    } else if (mode === 'rehearsal') {
      const sim = st.simState;
      label = sim?.crashed ? '排演 · 撞击与余波' : (sim?.fault && sim.fault !== 'none' ? '排演 · ' + ({ tailRotor: '尾桨失效', mainRotor: '主旋翼失稳', engine: '发动机失效' }[sim.fault] || '故障') : '飞行排演');
      sub = `飞控 ${st.flightPid ? 'PID ' + st.flightPid : '未运行'} · 控制写入 ${st.controlWrites || 0}`;
    } else { label = '排演记录回放'; sub = `记录位置 ${fmtTime(simT)} · 回放结果不随当前预算变化`; }
    if (this.phaseLabelEl) this.phaseLabelEl.textContent = `${label} · ${fmtTime(simT)}`;
    if (this.phaseSubEl) this.phaseSubEl.textContent = sub;
    // selection
    const sel = st.selection;
    if (this.selectionEl) {
      if (sel) {
        this.selectionEl.innerHTML = `${icon('eye')}<span><b>${esc(sel.part)}</b><em>${esc(sel.statusText || '')}</em></span>`;
        this.selectionEl.classList.toggle('damaged', !!sel.damaged);
      } else {
        this.selectionEl.innerHTML = `${icon('mouse')}<span>点击机体部件查看名称与损坏状态${mode === 'rehearsal' ? ' · 点击地面可设为目标航向' : ''}</span>`;
        this.selectionEl.classList.remove('damaged');
      }
    }
    const frozen = sys.effectiveState() !== 'running';
    if (this.frozenEl) {
      this.frozenEl.hidden = !frozen;
      if (frozen) this.frozenEl.innerHTML = `${icon('pause')}<span><b>${esc(this._frozenReason())}</b><small>投送内容冻结在最后提交的完整画面；外框仍可移动、缩放与最小化</small></span>`;
    }
    const seeking = !!(st.simSeeking || st.fxSeeking || st.seeking);
    if (this.seekingEl) this.seekingEl.hidden = !seeking || frozen;
    if (this.controls) this.controls.update();
  }
  // ------------------------------------------------------------------
  // Chart projection
  // ------------------------------------------------------------------
  _buildChart(src) {
    const st = src.state;
    this.el.className = 'projection-app projection-chart';
    const head = h('div', { class: 'projection-source-bar' });
    this.headSourceEl = h('span', { class: 'psb-source' });
    this.headStateEl = h('span', { class: 'psb-state' });
    this.headTitleEl = h('b', { class: 'psb-title' });
    head.append(h('span', { class: 'psb-ico', html: icon('projection') }), this.headTitleEl, this.headSourceEl, this.headStateEl);
    this.el.appendChild(head);
    const bar = h('div', { class: 'pchart-bar' });
    const titleWrap = h('div', { class: 'pchart-title-wrap' });
    this.titleEl = h('h3', { class: 'pchart-title' });
    this.subEl = h('span', { class: 'pchart-sub' });
    titleWrap.append(this.titleEl, this.subEl);
    const tools = h('div', { class: 'pchart-tools' });
    this.connBadge = h('span', { class: 'chart-conn-badge' });
    const rangeWrap = h('label', { class: 'pchart-field' });
    rangeWrap.appendChild(h('span', { text: '区域' }));
    this.rangeInput = h('input', { class: 'text-input', testid: 'chart-range', type: 'text', spellcheck: 'false', attrs: { 'aria-label': '区域，例如 A1:D4' } });
    this.rangeInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.rangeInput.blur(); });
    this.rangeInput.addEventListener('change', () => {
      const v = this.rangeInput.value.trim().toUpperCase();
      if (!v || this._frozen()) return;
      const ok = this.os.forwardProjectionInput(this.win, 'chart-reconfigure', { range: v });
      if (!ok) this.rangeInput.value = (this._source()?.state?.config?.range) || '';
    });
    rangeWrap.appendChild(this.rangeInput);
    const seriesWrap = h('label', { class: 'pchart-field' });
    seriesWrap.appendChild(h('span', { text: '数值列' }));
    this.seriesInput = h('input', { class: 'text-input', testid: 'chart-series', type: 'text', spellcheck: 'false', attrs: { 'aria-label': '数值列，可多个，如 D 或 B,D' } });
    this.seriesInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.seriesInput.blur(); });
    this.seriesInput.addEventListener('change', () => {
      const v = this.seriesInput.value.trim().toUpperCase();
      if (!v || this._frozen()) return;
      const ok = this.os.forwardProjectionInput(this.win, 'chart-reconfigure', { series: v });
      if (!ok) this.seriesInput.value = (this._source()?.state?.config?.series) || '';
    });
    seriesWrap.appendChild(this.seriesInput);
    const typeWrap = h('label', { class: 'pchart-field' });
    typeWrap.appendChild(h('span', { text: '类型' }));
    this.typeSel = h('select', { class: 'text-input', testid: 'chart-type', dataset: { systemId: this.win.systemId, windowId: this.win.id }, attrs: { 'aria-label': '图表类型' } });
    for (const [v, t] of [['bar', '分组柱状图'], ['line', '折线图']]) this.typeSel.appendChild(h('option', { value: v, text: t }));
    this.typeSel.addEventListener('change', () => {
      if (!this._frozen()) this.os.forwardProjectionInput(this.win, 'chart-type', this.typeSel.value);
    });
    typeWrap.appendChild(this.typeSel);
    tools.append(this.connBadge, rangeWrap, seriesWrap, typeWrap);
    bar.append(titleWrap, tools);
    this.el.appendChild(bar);
    this.canvasWrap = h('div', { class: 'chart-canvas-wrap pchart-canvas-wrap' });
    this.canvas = h('canvas', { class: 'chart-canvas', attrs: { 'aria-label': '投送的实时图表视图' } });
    this.canvasWrap.appendChild(this.canvas);
    this.frozenEl = h('div', { class: 'chart-frozen', hidden: true });
    this.canvasWrap.appendChild(this.frozenEl);
    this.el.appendChild(this.canvasWrap);
    this.footEl = h('div', { class: 'pchart-foot' });
    this.el.appendChild(this.footEl);
    let hover = null;
    this.canvas.addEventListener('mousemove', (e) => {
      if (this._frozen()) return;
      const rect = this.canvas.getBoundingClientRect();
      const hit = chartHit(this.canvas, e.clientX - rect.left, e.clientY - rect.top);
      const key = hit ? `${hit.row}:${hit.series ?? ''}` : '';
      if (key === this._hoverSent) return;
      this._hoverSent = key;
      this.os.forwardProjectionInput(this.win, 'chart-hover', hit);
    });
    this.canvas.addEventListener('mouseleave', () => {
      if (this._hoverSent === '') return;
      this._hoverSent = '';
      if (!this._frozen()) this.os.forwardProjectionInput(this.win, 'chart-hover', null);
    });
    this.canvas.addEventListener('click', (e) => {
      if (this._frozen()) return;
      const rect = this.canvas.getBoundingClientRect();
      const hit = chartHit(this.canvas, e.clientX - rect.left, e.clientY - rect.top);
      this.os.forwardProjectionInput(this.win, 'chart-select', hit);
    });
  }
  _chartOpts(src) {
    const st = src.state, app = src.app, sys = src.sys;
    let from = null, progress = 1;
    if (app && typeof app._transitionK === 'function' && typeof app._chartOpts === 'function') {
      try { return app._chartOpts(); } catch (e) { /* fallback */ }
    }
    let k = 1;
    if (st.transitionActive && st.fromModel) k = clamp((sys.clock - st.transitionStart) / Math.max(0.001, st.transitionMs / 1000), 0, 1);
    return { hover: st.hover, selected: st.selected, fromModel: st.transitionActive ? st.fromModel : null, progress: 1 - Math.pow(1 - k, 3), banner: st.connectionState === 'source-closed' ? '数据源工作簿已关闭 · 保留已接收数据' : null, statusText: st.connectionState === 'restored' ? '已恢复，待重新连接' : null, statusColor: '#ffd58d', emptyText: '源图表尚未取得数据' };
  }
  _renderChart() {
    const src = this._source();
    if (!src || this.sourceAppId !== 'charts' || !this.canvas) return;
    const st = src.state, sys = src.sys;
    const frozen = sys.effectiveState() !== 'running';
    this.el.classList.toggle('is-frozen', frozen);
    if (this.headTitleEl) this.headTitleEl.textContent = `投送 · 图表工作台`;
    if (this.headSourceEl) this.headSourceEl.textContent = `来自 ${sys.id} / ${src.win.id}`;
    if (this.headStateEl) { this.headStateEl.textContent = stateCn(sys.effectiveState()); this.headStateEl.className = 'psb-state state-' + sys.effectiveState(); }
    const m = st.model || {};
    if (this.titleEl) this.titleEl.textContent = st.rawData?.title || st.sourceTitle || m.title || '根系统实时数据';
    if (this.subEl) this.subEl.textContent = `${st.rawData?.docId || ''} · ${st.rawData?.range || st.config?.range || ''} · 已处理 v${st.processedVersion || 0}`;
    const labelMap = { disconnected: '未连接', connecting: '正在连接…', connected: '已连接 · 实时', restored: '已恢复，待重新连接', 'source-closed': '数据源已关闭' };
    if (this.connBadge) { this.connBadge.textContent = labelMap[st.connectionState] || st.connectionState; this.connBadge.className = 'chart-conn-badge state-' + st.connectionState; }
    if (this.typeSel && document.activeElement !== this.typeSel) this.typeSel.value = st.chartType || 'bar';
    if (this.typeSel) this.typeSel.disabled = frozen;
    const cfg = st.activeConfig || st.config || {};
    if (this.rangeInput) {
      if (document.activeElement !== this.rangeInput) this.rangeInput.value = cfg.range || st.rawData?.range || 'A1:D4';
      this.rangeInput.disabled = frozen;
    }
    if (this.seriesInput) {
      if (document.activeElement !== this.seriesInput) this.seriesInput.value = cfg.series || 'D';
      this.seriesInput.disabled = frozen;
    }
    if (this.frozenEl) {
      this.frozenEl.hidden = !frozen;
      if (frozen) this.frozenEl.innerHTML = `${icon('pause')}<span><b>${esc(this._frozenReason())}</b><small>投送内容冻结；源图表进程不再计算与提交，外框仍可操作</small></span>`;
    }
    if (this.footEl) this.footEl.innerHTML = `<span>${icon('cast')} 源接收进程 PID ${st.processes?.dataPid ?? '—'}</span><span>${icon('charts')} 源绘制进程 PID ${st.processes?.viewPid ?? '—'}</span><span>${icon('info')} 图表计算归属 ${esc(sys.id)}；当前预算下的每次处理都会记入源系统</span>`;
  }
  // ------------------------------------------------------------------
  renderFrame(now) {
    const src = this._source();
    if (!src) return;
    if (this.sourceAppId === 'player') {
      if (!this.canvas || !src.state?.resource) return;
      if (this.canvas.clientWidth < 2 || this.canvas.clientHeight < 2) return;
      const st = src.state;
      getSceneDevice().renderView({
        canvas: this.canvas, resource: st.resource, sim: st.simState, fx: st.fxState,
        cameraMode: st.cameraMode || 'show', cameraState: { free: st.camera?.free }, t: st.simState?.t ?? st.frameTime ?? 0,
      });
    } else if (this.sourceAppId === 'charts') {
      if (!this.canvas || this.canvas.clientWidth < 4 || this.canvas.clientHeight < 4) return;
      if (!src.state) return;
      if (src.state.transitionActive) {
        const k = clamp((src.sys.clock - src.state.transitionStart) / Math.max(0.001, src.state.transitionMs / 1000), 0, 1);
        if (k >= 1) src.state.transitionActive = false;
      }
      drawChart(this.canvas, src.state.model, this._chartOpts(src));
    }
  }
  tickUi(now, tickCount) {
    if (!this.el || !this.el.isConnected) return;
    const src = this._source();
    if (!src || !src.app || !src.state || !src.state.initialized) {
      this._renderUI();
      return;
    }
    const key = `${this.sourceSystemId}:${this.sourceWindowId}:${this.sourceAppId}`;
    if (this._builtKey !== key) this._renderUI();
    if (this.sourceAppId === 'player') this._renderPlayer();
    else if (this.sourceAppId === 'charts') this._renderChart();
  }
  onRestored() { this._builtKey = null; this._renderUI(); }
  onWindowResized() {}
  onExternalWindowClosed() {}
  async beforeClose() { return true; }
  destroy(force = false) { this.controls = null; }
}
