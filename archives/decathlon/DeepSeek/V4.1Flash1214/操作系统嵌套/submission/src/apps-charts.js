import { deepClone } from './runtime.js';
import { buildChartModel, emptyChartModel, drawChart, chartHit, interpolateModel, parseRange, parseSeriesList, rangeLabel, colToIndex } from './chart.js';
import { h, clear, icon, esc, fmtDate, clamp } from './ui.js';

const CONN_LABEL = {
  disconnected: '未连接', connecting: '正在连接…', connected: '已连接 · 实时', restored: '已恢复，待重新连接',
  'source-closed': '数据源已关闭', error: '连接失败',
};
function stateCn(s) { return s === 'running' ? '运行中' : s === 'paused' ? '已暂停' : s === 'stopped' ? '已停止' : '内核错误'; }

export class ChartApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.systemView = os.views.get(win.systemId);
    this.appState = win.appState;
    this.st = this.appState;
    this.el = h('div', { class: 'chart-app' });
    container.appendChild(this.el);
    this.closing = false;
    this._hoverSent = null;
    this._lastSig = '';
    this._init();
  }
  _init() {
    const st = this.st;
    if (st.initialized) {
      this._fixRestored();
      this._buildUI();
      this._bindCanvas();
      this.tickUi(performance.now(), 0);
      return;
    }
    st.initialized = false;
    st.config = { docId: null, range: 'A1:D4', labelColumn: 'A', series: 'D', chartType: 'bar', title: '根系统实时数据' };
    st.connectionState = 'disconnected'; st.subscriptionId = null; st.sourceTitle = '';
    st.connectionNotice = null; st.connectionError = null;
    st.lastReceivedVersion = 0; st.processedVersion = 0; st.rawData = null;
    st.model = emptyChartModel(st.config); st.fromModel = null; st.transitionStart = 0; st.transitionMs = 350; st.transitionActive = false;
    st.hover = null; st.selected = null; st.chartType = 'bar';
    st.dataJob = null; st.viewJob = null; st.activeConfig = null;
    st.processes = null; st.chartError = null;
    st.errorMessage = null;
    try { this.system.reloadRuntimePrograms(); } catch (e) { /* ignore */ }
    st.chartSettings = { ...(this.system.chartSettings || {}) };
    const d = this.system.addService({ appWindowId: winId(this.win), role: 'chart.data', name: '图表数据 · ' + String(this.win.id).replace(/^w-/, ''), memoryKb: 288, priority: 4, quota: 16, appId: 'charts' });
    if (!d.ok) { this._failInit(d.error); return; }
    const v = this.system.addService({ appWindowId: winId(this.win), role: 'chart.view', name: '图表绘制 · ' + String(this.win.id).replace(/^w-/, ''), memoryKb: 448, priority: 4, quota: 20, appId: 'charts' });
    if (!v.ok) {
      const pd = this.system.findProc(d.pid);
      if (pd) { pd.status = 'ended'; pd.exitReason = 'init-failed'; }
      this.system.processes = this.system.processes.filter((p) => p.pid !== d.pid);
      this._failInit(v.error); return;
    }
    st.processes = { dataPid: d.pid, viewPid: v.pid };
    st.initialized = true; st.active = true;
    st.model = emptyChartModel(st.config);
    // Auto-pick the root system's currently open workbook if available.
    try {
      const sources = this.os.dataService.listSources();
      if (sources.length) {
        st.config.docId = sources[0].docId;
        st.config.title = sources[0].title || '根系统实时数据';
        st.sourceTitle = sources[0].title || '';
      }
    } catch (e) { /* ignore */ }
    this._buildUI();
    this._bindCanvas();
    this.tickUi(performance.now(), 0);
  }
  _fixRestored() {
    const st = this.st;
    st.model = st.model || emptyChartModel(st.config || {});
    st.config = { docId: null, range: 'A1:D4', labelColumn: 'A', series: 'D', chartType: 'bar', title: '根系统实时数据', ...(st.config || {}) };
    st.chartSettings = { ...(this.system.chartSettings || {}), ...(st.chartSettings || {}) };
    st.connectionState = st.connectionState || 'restored';
    st.subscriptionId = null;
    if (st.connectionState === 'connected' || st.connectionState === 'connecting') st.connectionState = 'restored';
    st.connectionNotice = st.connectionNotice || '已恢复，待重新连接';
    // Preserve an in-flight transition across snapshot restore/fork; the
    // virtual clock is restored too, so the eased interpolation resumes at
    // exactly the saved point.
    if (!st.fromModel) st.transitionActive = false;
    if (!Number.isFinite(st.transitionStart)) st.transitionStart = this.system.clock;
    if (!Number.isFinite(st.transitionMs)) st.transitionMs = 350;
    st.hover = st.hover || null;
    st.selected = st.selected || null;
    st.errorMessage = null;
    st.chartError = null;
  }
  _failInit(error) {
    const st = this.st;
    st.chartError = String(error || '图表工作台初始化失败'); st.errorMessage = st.chartError;
    st.initialized = true; st.active = true; st.processes = null;
    this._buildErrorUI();
    this.os.notify(this.system, { title: '图表工作台初始化失败', body: st.chartError, type: 'error' });
    this.os.saveStateDebounced();
  }
  _buildErrorUI() {
    this.el.innerHTML = '';
    const box = h('div', { class: 'player-error-card chart-error-card' });
    box.innerHTML = `<div class="pe-ico">${icon('error')}</div><div class="pe-kicker">CHART INIT ERROR</div><h2>无法启动图表工作台</h2><p>${esc(this.st.chartError || '')}</p><small>图表的数据接收与绘制进程需要内存与进程额度；可在进程管理器提高配额后重试。</small>`;
    this.el.appendChild(box);
  }
  _buildUI() {
    const st = this.st;
    if (st.errorMessage) { this._buildErrorUI(); return; }
    this.el.innerHTML = '';
    // toolbar
    const tb = h('div', { class: 'chart-toolbar' });
    const mkField = (label, node) => { const w = h('label', { class: 'cf' }); w.appendChild(h('span', { class: 'cf-label', text: label })); w.appendChild(node); return w; };
    this.sourceSel = h('select', { class: 'text-input chart-source', testid: 'chart-source', attrs: { 'aria-label': '数据源工作簿' } });
    this.sourceSel.addEventListener('focus', () => this._syncSources(true));
    this.sourceSel.addEventListener('mousedown', () => this._syncSources(true));
    this.sourceSel.addEventListener('change', () => {
      const opt = this.sourceSel.selectedOptions[0];
      st.config.docId = this.sourceSel.value || null;
      st.config.title = opt?.dataset?.title || '根系统实时数据';
      this._configChanged();
    });
    this.rangeInput = h('input', { class: 'text-input chart-range-input', testid: 'chart-range', type: 'text', value: st.config.range, spellcheck: 'false', attrs: { 'aria-label': '区域，例如 A1:D4' } });
    this.rangeInput.addEventListener('change', () => { st.config.range = this.rangeInput.value.trim().toUpperCase(); this._configChanged(); });
    this.rangeInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.rangeInput.blur(); });
    this.labelSel = h('select', { class: 'text-input chart-label-select', testid: 'chart-label-column', attrs: { 'aria-label': '标签列' } });
    for (const c of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) this.labelSel.appendChild(h('option', { value: c, text: '列 ' + c }));
    this.labelSel.addEventListener('change', () => { st.config.labelColumn = this.labelSel.value; this._configChanged(); });
    this.seriesInput = h('input', { class: 'text-input chart-series-input', testid: 'chart-series', type: 'text', value: st.config.series, placeholder: 'D 或 B,D', spellcheck: 'false', attrs: { 'aria-label': '数值列，可多个，如 D 或 B,D' } });
    this.seriesInput.addEventListener('change', () => { st.config.series = this.seriesInput.value.trim().toUpperCase(); this._configChanged(); });
    this.seriesInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') this.seriesInput.blur(); });
    this.typeSel = h('select', { class: 'text-input chart-type-select', testid: 'chart-type', attrs: { 'aria-label': '图表类型' } });
    this.typeSel.appendChild(h('option', { value: 'bar', text: '分组柱状图' }));
    this.typeSel.appendChild(h('option', { value: 'line', text: '折线图' }));
    this.typeSel.addEventListener('change', () => this.handleUiAction('chart-type', this.typeSel.value, 'ui'));
    this.connectBtn = h('button', { class: 'ui-btn primary chart-connect-btn', testid: 'chart-connect', type: 'button', attrs: { 'aria-label': '建立实时数据连接' }, html: `${icon('cast')}<span>连接</span>` });
    this.disconnectBtn = h('button', { class: 'ui-btn subtle chart-disconnect-btn', testid: 'chart-disconnect', type: 'button', attrs: { 'aria-label': '断开实时数据连接' }, html: `${icon('close')}<span>断开</span>` });
    this.connectBtn.addEventListener('click', () => this._connectClicked());
    this.disconnectBtn.addEventListener('click', () => this.handleUiAction('chart-disconnect', null, 'ui'));
    tb.append(mkField('数据源', this.sourceSel), mkField('区域', this.rangeInput), mkField('标签列', this.labelSel), mkField('数值列', this.seriesInput), mkField('类型', this.typeSel), this.connectBtn, this.disconnectBtn);
    // stage
    this.stageEl = h('div', { class: 'chart-stage' });
    const head = h('div', { class: 'chart-headline' });
    const titleWrap = h('div', { class: 'chart-title-wrap' });
    titleWrap.innerHTML = `<div class="eyebrow">LIVE DATA WORKBENCH · 根系统电子表格 → 子系统图表</div><h2 class="chart-display-title">根系统实时数据</h2><p class="chart-display-sub"></p>`;
    this.titleEl = titleWrap.querySelector('.chart-display-title');
    this.subEl = titleWrap.querySelector('.chart-display-sub');
    const badges = h('div', { class: 'chart-badges' });
    this.connBadge = h('span', { class: 'chart-conn-badge' });
    this.typeBadge = h('span', { class: 'chart-type-badge' });
    badges.append(this.connBadge, this.typeBadge);
    head.append(titleWrap, badges);
    this.canvas = h('canvas', {
      class: 'chart-canvas', testid: 'chart-canvas', attrs: { 'aria-label': '实时数据图表', 'data-system-id': this.win.systemId, 'data-window-id': this.win.id },
    });
    this.canvasWrap = h('div', { class: 'chart-canvas-wrap' });
    this.canvasWrap.appendChild(this.canvas);
    this.frozenEl = h('div', { class: 'chart-frozen', hidden: true });
    this.canvasWrap.appendChild(this.frozenEl);
    this.tooltipNote = h('div', { class: 'chart-hint-line' });
    this.tooltipNote.innerHTML = `${icon('info')}<span>图表只保存收到的数据副本；暂停子系统时根系统仍可编辑，更新按序暂存并在恢复后处理。</span>`;
    this.stageEl.append(head, this.canvasWrap, this.tooltipNote);
    // footer process bar
    this.footerEl = h('div', { class: 'chart-footer' });
    this.el.append(tb, this.stageEl, this.footerEl);
    this._syncSources(false);
    this._syncInputs(true);
  }
  _syncSources(force) {
    const st = this.st;
    let sources = [];
    try { sources = this.os.dataService.listSources(); } catch (e) { sources = []; }
    const optSig = sources.map((s) => s.docId + '|' + s.title).join('~');
    if (!force && optSig === this._lastSourceSig) {
      if (st.config.docId && !sources.some((s) => s.docId === st.config.docId) && sources.length && !st.subscriptionId) {
        // fall through to select first available
      } else return;
    }
    this._lastSourceSig = optSig;
    if (!st.config.docId && sources.length) {
      st.config.docId = sources[0].docId; st.config.title = sources[0].title || st.config.title;
      if (!st.sourceTitle) st.sourceTitle = st.config.title;
    }
    const cur = st.config.docId;
    clear(this.sourceSel);
    if (!sources.length) {
      this.sourceSel.appendChild(h('option', { value: '', text: '（根系统未打开工作簿）', dataset: { title: '' } }));
      this.sourceSel.disabled = true;
      st.config.docId = null;
    } else {
      this.sourceSel.disabled = false;
      for (const s of sources) {
        this.sourceSel.appendChild(h('option', { value: s.docId, text: `${s.title} · 根系统`, dataset: { title: s.title } }));
      }
      if (cur && sources.some((s) => s.docId === cur)) this.sourceSel.value = cur;
      else {
        st.config.docId = sources[0].docId; st.config.title = sources[0].title || st.config.title;
        this.sourceSel.value = sources[0].docId;
      }
    }
    this._syncInputs(false);
  }
  _syncInputs(force) {
    const st = this.st;
    const cfg = st.config;
    if (force || document.activeElement !== this.rangeInput) {
      if (force || this.rangeInput.value !== cfg.range) this.rangeInput.value = cfg.range || 'A1:D4';
    }
    if (force || document.activeElement !== this.seriesInput) {
      if (force || this.seriesInput.value !== cfg.series) this.seriesInput.value = cfg.series || 'D';
    }
    if (document.activeElement !== this.labelSel) this.labelSel.value = cfg.labelColumn || 'A';
    if (document.activeElement !== this.typeSel) this.typeSel.value = st.chartType || cfg.chartType || 'bar';
    const frozen = this.system.effectiveState() !== 'running';
    const busy = ['connecting'].includes(st.connectionState);
    this.connectBtn.disabled = frozen || busy;
    this.disconnectBtn.disabled = frozen || !['connected', 'connecting'].includes(st.connectionState);
    for (const el of [this.sourceSel, this.rangeInput, this.labelSel, this.seriesInput, this.typeSel]) el.disabled = frozen;
    this.connectBtn.querySelector('span:last-child').textContent = st.connectionState === 'restored' ? '重新连接' : (['disconnected', 'source-closed'].includes(st.connectionState) ? '连接' : '重新连接');
  }
  _configChanged() {
    const st = this.st;
    if (!st.config.range || !parseRange(st.config.range)) {
      st.connectionError = '区域格式无效，应为 A1:D4 这样的矩形区域'; st.errorMessage = null;
    } else st.connectionError = null;
    this.os.saveStateDebounced();
    this._lastSig = '';
  }
  _connectClicked() {
    const st = this.st;
    const cfg = this._readConfig();
    const parsed = parseRange(cfg.range);
    if (!parsed) { this.systemView?.toast('区域格式无效', 'warning', '示例：A1:D4'); return; }
    if (!cfg.docId) { this.systemView?.toast('没有可连接的根系统工作簿', 'warning', '请先由根系统电子表格打开一个工作簿'); return; }
    const lc = colToIndex(cfg.labelColumn); if (lc < parsed.c1 || lc > parsed.c2) { this.systemView?.toast('标签列不在所选区域内', 'warning'); return; }
    const series = parseSeriesList(cfg.series, parsed.c1, parsed.c2 - parsed.c1 + 1);
    if (!series.length) { this.systemView?.toast('请选择至少一个数值列', 'warning', '数值列应位于区域范围内，如 D 或 B,D'); return; }
    st.errorMessage = null; st.connectionError = null;
    this.handleUiAction('chart-connect', cfg, 'ui');
  }
  _readConfig() {
    const st = this.st;
    st.config.range = this.rangeInput.value.trim().toUpperCase();
    st.config.labelColumn = this.labelSel.value;
    st.config.series = this.seriesInput.value.trim().toUpperCase();
    st.config.docId = this.sourceSel.value || st.config.docId;
    const opt = this.sourceSel.selectedOptions?.[0];
    if (opt?.dataset?.title) st.config.title = opt.dataset.title;
    return { ...st.config };
  }
  _bindCanvas() {
    const canvas = this.canvas;
    canvas.addEventListener('mousemove', (e) => {
      if (this.system.effectiveState() !== 'running') return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const hit = chartHit(canvas, x, y);
      const key = hit ? `${hit.row}:${hit.series ?? ''}` : '';
      if (key === this._hoverSent) return;
      this._hoverSent = key;
      this.handleUiAction('chart-hover', hit, 'ui');
    });
    canvas.addEventListener('mouseleave', () => {
      if (this._hoverSent === '') return;
      this._hoverSent = '';
      if (this.system.effectiveState() === 'running') this.handleUiAction('chart-hover', null, 'ui');
    });
    canvas.addEventListener('click', (e) => {
      if (this.system.effectiveState() !== 'running') return;
      const rect = canvas.getBoundingClientRect();
      const hit = chartHit(canvas, e.clientX - rect.left, e.clientY - rect.top);
      this.handleUiAction('chart-select', hit, 'ui');
    });
  }
  forwardInput(action, payload, origin = 'projection') { return this.handleUiAction(action, payload, origin); }
  handleUiAction(action, value, origin = 'ui') {
    const st = this.st;
    if (st.chartError || !st.processes) return false;
    if (this.system.effectiveState() !== 'running') return false;
    if (action === 'chart-reconfigure' && value && typeof value === 'object') {
      // Mirrors a projected chart's range/series edits back into the source
      // application's state and reconnects through the normal data service.
      const cfg = { ...(st.config || {}) };
      if (value.range !== undefined) cfg.range = String(value.range).trim().toUpperCase();
      if (value.labelColumn !== undefined) cfg.labelColumn = String(value.labelColumn).trim().toUpperCase();
      if (value.series !== undefined) cfg.series = String(value.series).trim().toUpperCase();
      if (!cfg.docId) cfg.docId = st.rawData?.docId || st.activeConfig?.docId || null;
      const parsed = parseRange(cfg.range);
      if (!cfg.docId || !parsed) return false;
      const lettersFor = (ci) => { let s = ''; let n = ci + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
      let lc = colToIndex(cfg.labelColumn);
      if (value.range !== undefined && (lc < parsed.c1 || lc > parsed.c2)) {
        cfg.labelColumn = lettersFor(parsed.c1); lc = parsed.c1;
      }
      let series = parseSeriesList(cfg.series, parsed.c1, parsed.c2 - parsed.c1 + 1);
      if (!series.length && value.range !== undefined && value.series === undefined) {
        // When only the range is narrowed, follow the range's right edge as
        // the new numeric column instead of rejecting the edit.
        cfg.series = lettersFor(parsed.c2);
        series = parseSeriesList(cfg.series, parsed.c1, parsed.c2 - parsed.c1 + 1);
      }
      if (lc < parsed.c1 || lc > parsed.c2 || !series.length) return false;
      st.config = { ...st.config, ...cfg };
      st.activeConfig = { ...cfg };
      st.connectionError = null; st.errorMessage = null;
      return this.handleUiAction('chart-connect', cfg, origin);
    }
    if (action === 'chart-connect' || action === 'chart-disconnect') {
      return this.system.sendServiceMessage(null, st.processes.dataPid, 'chart.control', { action, value, origin }, { priority: 3 });
    }
    return this.system.sendServiceMessage(null, st.processes.viewPid, 'chart.control', { action, value, origin }, { priority: 3 });
  }
  workUnit(proc, sys) {
    if (this.closing || !this.st.initialized || this.st.chartError) return false;
    if (proc.serviceRole === 'chart.data') return this._dataUnit(proc, sys);
    if (proc.serviceRole === 'chart.view') return this._viewUnit(proc, sys);
    return false;
  }
  _dataUnit(proc, sys) {
    const st = this.st;
    // One unit handles at most one message OR one quantum of a receive job.
    if (st.dataJob) {
      st.dataJob.remaining -= 1;
      if (st.dataJob.remaining <= 0) {
        const job = st.dataJob; st.dataJob = null;
        if (job.kind === 'receive') this._finishReceive(job);
        else if (job.kind === 'connect') { this._doConnect(job.config); }
      }
      return !!st.dataJob || proc.messages.length > 0;
    }
    if (!proc.messages.length) { st.dataJob = null; return false; }
    const m = proc.messages.shift();
    if (m.type === 'chart.control') {
      const action = m.payload.action;
      if (action === 'chart-connect') {
        const cfg = { ...m.payload.value };
        st.activeConfig = cfg;
        st.dataJob = { kind: 'connect', config: cfg, remaining: 2 };
      } else if (action === 'chart-disconnect') {
        if (st.subscriptionId) this.os.dataService.unsubscribe(st.subscriptionId);
        st.subscriptionId = null; st.connectionState = st.rawData ? 'disconnected' : 'disconnected';
        st.connectionNotice = '已断开连接，保留最后的图表与数据；重新连接会取得源选区当前完整值。';
        st.connectionError = null; st.dataJob = null;
        this.os.saveStateDebounced();
      }
    } else if (m.type === 'chart.data') {
      const pl = m.payload || {};
      const activeSub = st.subscriptionId || (st.connectionState === 'restored' ? st.restoredSubscriptionId : null);
      if (!activeSub || pl.subscriptionId !== activeSub) return !!st.dataJob || proc.messages.length > 0;
      if (pl.version <= st.lastReceivedVersion) return !!st.dataJob || proc.messages.length > 0;
      const rows = pl.values?.length || 0, cols = pl.values?.[0]?.length || 0;
      const cost = Math.max(2, Math.ceil((rows * cols) / 10) + Math.ceil(rows / 4));
      const cacheOnly = !st.subscriptionId;
      st.dataJob = { kind: 'receive', payload: deepClone(pl), remaining: cost, restored: cacheOnly };
      if (!cacheOnly) { st.connectionState = 'connecting'; st.connectionNotice = null; }
    } else if (m.type === 'chart.source-closed') {
      st.subscriptionId = null;
      st.connectionState = 'source-closed';
      st.connectionNotice = '源工作簿已关闭；已保留已接收的数据。重新打开源工作簿后请重新选择连接。';
      st.connectionError = null;
      this.os.notify(this.system, { title: '图表数据源已关闭', body: '已保留最后一次接收的数据；源工作簿重新打开后需要重新连接。', type: 'warning' });
      this.os.saveStateDebounced();
    }
    return !!st.dataJob || proc.messages.length > 0;
  }
  _doConnect(cfg) {
    const st = this.st;
    if (st.subscriptionId) { this.os.dataService.unsubscribe(st.subscriptionId); st.subscriptionId = null; }
    st.connectionState = 'connecting'; st.connectionNotice = null; st.connectionError = null;
    st.lastReceivedVersion = 0; st.dataJob = null; st.processedVersion = 0; st.viewJob = null;
    st.restoredSubscriptionId = null;
    st.activeConfig = { ...cfg };
    st.config = { ...st.config, ...cfg };
    const res = this.os.dataService.subscribe({
      systemId: this.system.id, windowId: this.win.id, receiverPid: st.processes.dataPid,
      docId: cfg.docId, range: cfg.range, labelColumn: cfg.labelColumn, series: cfg.series, chartType: st.chartType || cfg.chartType || 'bar',
    });
    if (!res.ok) {
      st.connectionState = 'disconnected';
      st.connectionError = res.error || '连接失败';
      st.connectionNotice = '连接失败：' + st.connectionError;
      this.os.notify(this.system, { title: '图表连接失败', body: st.connectionError, type: 'error' });
      this.os.saveStateDebounced();
      return;
    }
    st.subscriptionId = res.subscriptionId;
    st.sourceTitle = res.title || cfg.title || st.sourceTitle || '';
    st.config.range = res.range || cfg.range;
    if (st.model) st.model = { ...st.model, range: st.config.range };
    // The initial full-selection version arrives as a chart.data message.
    this.os.notify(this.system, { title: '图表已连接', body: `${st.sourceTitle} · ${st.config.range} · 初始版本已请求`, type: 'info', silent: true });
    this.os.saveStateDebounced();
  }
  _finishReceive(job) {
    const st = this.st;
    const pl = job.payload;
    const activeSub = st.subscriptionId || (st.connectionState === 'restored' ? st.restoredSubscriptionId : null);
    if (!activeSub || pl.subscriptionId !== activeSub) return;
    if (pl.version <= st.lastReceivedVersion) return;
    st.lastReceivedVersion = pl.version;
    st.rawData = { values: deepClone(pl.values), startCol: pl.startCol, startRow: pl.startRow, range: pl.range, version: pl.version, docId: pl.docId, title: pl.title, ts: pl.ts, subscriptionId: pl.subscriptionId };
    st.sourceTitle = pl.title || st.sourceTitle;
    // Send to the chart view process; each update is processed under its budget.
    const active = st.activeConfig || st.config;
    const cacheOnly = !st.subscriptionId;
    this.system.sendServiceMessage(st.processes.dataPid, st.processes.viewPid, 'chart.update', {
      raw: st.rawData, config: { ...active, chartType: st.chartType || active.chartType || 'bar' },
      settings: { ...(st.chartSettings || this.system.chartSettings || {}) },
      subscriptionId: st.subscriptionId,
      restoredFromSnapshot: cacheOnly,
    });
    this.os.saveStateDebounced();
  }
  _viewUnit(proc, sys) {
    const st = this.st;
    if (st.viewJob) {
      st.viewJob.remaining -= 1;
      if (st.viewJob.remaining <= 0) {
        const job = st.viewJob; st.viewJob = null;
        if (job.kind === 'update') this._applyChartUpdate(job.payload);
      }
      return !!st.viewJob || proc.messages.length > 0;
    }
    if (!proc.messages.length) return false;
    const m = proc.messages.shift();
    if (m.type === 'chart.update') {
      const pl = m.payload;
      if (!pl || !pl.raw) return proc.messages.length > 0;
      const activeSub = st.subscriptionId || (st.connectionState === 'restored' ? st.restoredSubscriptionId : null);
      if (pl.subscriptionId && pl.subscriptionId !== activeSub && !pl.restoredFromSnapshot) return !!st.viewJob || proc.messages.length > 0;
      if (pl.raw.version <= st.processedVersion) return proc.messages.length > 0 || !!st.viewJob;
      const rows = pl.raw.values?.length || 0, cols = pl.raw.values?.[0]?.length || 0;
      const cells = rows * cols;
      const cost = Math.max(3, Math.ceil(cells / 6) + 2);
      st.viewJob = { kind: 'update', payload: pl, remaining: cost, restored: !st.subscriptionId };
    } else if (m.type === 'chart.control') {
      const action = m.payload.action;
      if (action === 'chart-type') {
        const nt = m.payload.value === 'line' ? 'line' : 'bar';
        if (nt !== st.chartType) {
          st.chartType = nt; st.config.chartType = nt;
          if (st.model) st.model = { ...st.model, chartType: nt };
          st.selected = null;
          st.transitionActive = false;
          this.os.saveStateDebounced();
        }
      } else if (action === 'chart-hover') {
        const v = m.payload.value;
        st.hover = v && Number.isFinite(v.row) ? { row: v.row, series: Number.isFinite(v.series) ? v.series : null } : null;
      } else if (action === 'chart-select') {
        const v = m.payload.value;
        st.selected = v && Number.isFinite(v.row) ? { row: v.row, series: Number.isFinite(v.series) ? v.series : null } : null;
      }
    }
    return !!st.viewJob || proc.messages.length > 0;
  }
  _applyChartUpdate(pl) {
    const st = this.st;
    const activeSub = st.subscriptionId || (st.connectionState === 'restored' ? st.restoredSubscriptionId : null);
    if (pl.subscriptionId && pl.subscriptionId !== activeSub && !pl.restoredFromSnapshot) return;
    if (!st.subscriptionId) {
      // A disconnected connection must not change the chart any more.
      if (st.connectionState === 'disconnected') return;
    }
    let newModel;
    try {
      newModel = buildChartModel(pl.raw, { ...(pl.config || st.activeConfig || st.config), chartType: st.chartType || pl.config?.chartType || 'bar' }, pl.settings || st.chartSettings || {});
    } catch (e) {
      st.connectionError = '图表计算失败：' + (e.message || e);
      this.os.notify(this.system, { title: '图表计算失败', body: st.connectionError, type: 'error' });
      return;
    }
    if (st.connectionState === 'disconnected' || st.connectionState === 'source-closed') return;
    if (st.connectionState === 'restored' && !(pl.restoredFromSnapshot || !st.subscriptionId)) return;
    if (st.connectionState === 'connecting' && pl.restoredFromSnapshot) return;
    const nowClock = this.system.clock;
    let fromModel = st.model;
    if (st.transitionActive && st.fromModel && st.model) {
      const curK = clamp((nowClock - st.transitionStart) / Math.max(0.001, st.transitionMs / 1000), 0, 1);
      fromModel = interpolateModel(st.fromModel, st.model, 1 - Math.pow(1 - curK, 3));
    }
    newModel.chartType = st.chartType || 'bar';
    st.fromModel = fromModel;
    st.model = newModel;
    st.processedVersion = newModel.version;
    st.transitionMs = clamp(Number(pl.settings?.animation_ms ?? st.chartSettings?.animation_ms ?? 350), 0, 1600);
    st.transitionStart = nowClock;
    st.transitionActive = st.transitionMs > 0;
    if (st.connectionState !== 'restored') {
      st.connectionState = 'connected';
      st.connectionNotice = null;
    }
    st.connectionError = null;
    st.sourceTitle = newModel.title || st.sourceTitle;
    st.sourceTitle = pl.raw.title || st.rawData?.title || st.sourceTitle;
    st.rawData.title = pl.raw.title || st.rawData.title;
    if (st.hover && st.hover.row >= (newModel.labels?.length || 0)) st.hover = null;
    if (st.selected && st.selected.row >= (newModel.labels?.length || 0)) st.selected = null;
    this.os.saveStateDebounced();
  }
  _transitionK() {
    const st = this.st;
    if (!st.transitionActive || !st.fromModel) return 1;
    const k = clamp((this.system.clock - st.transitionStart) / Math.max(0.001, st.transitionMs / 1000), 0, 1);
    return k;
  }
  _chartOpts() {
    const st = this.st;
    let k = this._transitionK();
    const ease = 1 - Math.pow(1 - k, 3);
    const from = st.transitionActive && st.fromModel ? st.fromModel : null;
    const status = st.connectionState;
    let banner = null, statusText = null, statusColor = null;
    if (status === 'restored') { banner = null; statusText = '已恢复，待重新连接'; statusColor = '#ffd58d'; }
    else if (status === 'source-closed') { banner = '数据源工作簿已关闭 · 保留已接收数据'; }
    else if (status === 'connecting') { statusText = '数据接收中…'; statusColor = '#9cdcff'; }
    else if (status === 'disconnected' && st.rawData) { statusText = '已断开 · 保留最后数据'; statusColor = '#c8c3e6'; }
    else if (st.connectionError) { banner = '连接失败：' + st.connectionError; }
    else if (status === 'connected') { statusText = `v${st.processedVersion} · 实时`; statusColor = '#8ef0c0'; }
    return {
      hover: st.hover, selected: st.selected, fromModel: from, progress: ease,
      banner, statusText, statusColor, compact: false,
      emptyText: st.rawData ? null : (status === 'restored' ? '连接已恢复状态，请点击“重新连接”取得当前选区的完整数据' : '选择根系统工作簿、区域与数值列，然后点击“连接”'),
    };
  }
  renderFrame(now) {
    if (!this.canvas || this.st.chartError) return;
    if (this.canvas.clientWidth < 4 || this.canvas.clientHeight < 4) return;
    if (this.st.transitionActive && this._transitionK() >= 1) this.st.transitionActive = false;
    drawChart(this.canvas, this.st.model, this._chartOpts());
  }
  tickUi(now, tickCount) {
    const st = this.st;
    if (st.chartError || !this.el) return;
    if (!this.sourceSel) return;
    if ((tickCount % 8) === 0) this._syncSources(false);
    const frozen = this.system.effectiveState() !== 'running';
    const m = st.model;
    const cfg = st.activeConfig || st.config;
    const title = st.rawData?.title || st.sourceTitle || (cfg.docId ? '根系统实时数据' : '尚未连接数据源');
    this.titleEl.textContent = title;
    const verText = st.processedVersion ? `已处理版本 v${st.processedVersion}` : '尚无已处理数据';
    this.subEl.textContent = `${st.rawData?.docId || cfg.docId || '未选择工作簿'} · ${st.rawData?.range || cfg.range || '—'} · 标签列 ${(cfg.labelColumn || 'A')} · 数值列 ${(cfg.series || 'D')} · ${verText}`;
    const label = CONN_LABEL[st.connectionState] || st.connectionState;
    this.connBadge.textContent = label;
    this.connBadge.className = `chart-conn-badge state-${st.connectionState}`;
    this.typeBadge.textContent = st.chartType === 'line' ? '折线图' : '分组柱状图';
    this.connBadge.classList.toggle('pulse', st.connectionState === 'connecting');
    this.frozenEl.hidden = !frozen;
    if (frozen) this.frozenEl.innerHTML = `${icon('pause')}<span><b>源系统${stateCn(this.system.effectiveState())}</b><small>图表内容冻结；投送外框仍可操作，根系统电子表格仍可继续编辑并暂存更新</small></span>`;
    // Buttons/config sync (don't overwrite inputs being typed)
    if (document.activeElement !== this.typeSel) this.typeSel.value = st.chartType || 'bar';
    this._syncInputs(false);
    // Footer: process states and real work.
    const dp = st.processes ? this.system.findProc(st.processes.dataPid) : null;
    const vp = st.processes ? this.system.findProc(st.processes.viewPid) : null;
    const pstate = (p) => !p ? '—' : (p.status === 'waiting' ? '等待消息' : p.status === 'suspended' ? '已挂起' : p.status === 'ended' ? '已结束' : p.status === 'error' ? '异常' : '就绪/运行');
    const raw = st.rawData;
    const cells = raw ? (raw.values?.length || 0) * (raw.values?.[0]?.length || 0) : 0;
    this.footerEl.innerHTML = `<span class="cf-item">${icon('cast')} 接收进程 PID ${st.processes?.dataPid ?? '—'} · ${pstate(dp)} · ${dp?.cpuTotal ?? 0} 单位</span>
      <span class="cf-item">${icon('charts')} 更新进程 PID ${st.processes?.viewPid ?? '—'} · ${pstate(vp)} · ${vp?.cpuTotal ?? 0} 单位</span>
      <span class="cf-item">${icon('sheet')} 缓存 ${raw ? `${cells} 单元格` : '空'} · 已收 v${st.lastReceivedVersion} / 已处理 v${st.processedVersion}</span>
      <span class="cf-item right">${st.connectionNotice ? esc(st.connectionNotice) : '数据经系统服务以副本跨层传递'}</span>`;
  }
  inspectChart() {
    const st = this.st;
    if (!st || !st.initialized) return null;
    const cfg = st.activeConfig || st.config || {};
    return {
      windowId: this.win.id, systemId: this.win.systemId,
      sourceTitle: st.sourceTitle || st.config?.title || (st.rawData?.title || ''),
      range: (st.rawData?.range || cfg.range || 'A1:D4'),
      chartType: st.chartType || 'bar',
      connectionState: st.connectionState || 'disconnected',
      version: st.processedVersion || 0, receivedVersion: st.lastReceivedVersion || 0,
      sourceClosed: st.connectionState === 'source-closed',
      error: st.connectionError || null,
    };
  }
  onRestored() {
    this.st.connectionState = this.st.connectionState === 'connected' ? 'restored' : this.st.connectionState;
    this._lastSourceSig = null; this._lastSig = '';
    if (this.el && !this.st.errorMessage) this._buildUI();
    this.tickUi(performance.now(), 0);
  }
  onNotification(n) {}
  onExternalFileChange() {}
  onProgramOutput() {}
  onProcessEnded(proc, reason) {
    const st = this.st;
    if (!st.processes) return;
    if (proc.pid === st.processes.dataPid || proc.pid === st.processes.viewPid) {
      // OS.onProcessEnded handles closing the window and cancelling projection.
    }
  }
  onWindowResized() {}
  onExternalWindowClosed() {}
  async beforeClose() { return true; }
  destroy(force = false) {
    if (this.closing) return;
    this.closing = true;
    const st = this.st;
    try { this.os.dataService.unsubscribeWindow(this.system.id, this.win.id); } catch (e) { /* ignore */ }
    if (st.subscriptionId) { try { this.os.dataService.unsubscribe(st.subscriptionId); } catch (e) { /* ignore */ } st.subscriptionId = null; }
    if (st.processes) {
      for (const pid of [st.processes.dataPid, st.processes.viewPid]) {
        const p = this.system?.findProc(pid);
        if (p && p.status !== 'ended' && p.status !== 'error') {
          try { this.system.killProcess(pid, 'app-closed'); } catch (e) { /* ignore */ }
        }
      }
    }
  }
}
function winId(win) { return win.id; }
