import { h, clear, icon, esc, fmtTime, fmtBytes, fmtKB, fmtDate, APP_META, clamp } from './ui.js';
import { normalizePath, joinPath, baseName } from './vfs.js';

const STATE_LABEL = { running: '运行中', paused: '已暂停', stopped: '已停止', error: '内核错误' };
const PROC_STATE = { ready: '就绪', running: '运行中', waiting: '等待', suspended: '已挂起', ended: '已结束', error: '异常' };

export class TasksApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.el = h('div', { class: 'tasks-app' });
    container.appendChild(this.el);
    this._refreshTimer = null;
    this._render();
    this._loadBrowserStats();
  }
  scheduleRefresh() {
    if (this._refreshTimer) return;
    this._refreshTimer = setTimeout(() => { this._refreshTimer = null; if (this.win && this.os.systems.has(this.win.systemId)) this._render(); }, 100);
  }
  _pathText(sys) {
    const anc = [...sys.ancestors(), sys];
    return anc.map((s) => s.id).join(' / ');
  }
  _render() {
    if (!this.el || !this.el.isConnected) return;
    const sys = this.system = this.os.systems.get(this.win.systemId) || this.system;
    if (!sys) return;
    if (typeof sys.reloadRuntimePrograms === 'function') sys.reloadRuntimePrograms();
    const scrollTop = this.el.scrollTop;
    clear(this.el);
    const state = sys.effectiveState();
    const head = h('div', { class: 'tasks-head' });
    head.innerHTML = `<div class="tasks-head-ico">${icon('tasks')}</div>
      <div class="tasks-head-text"><div class="eyebrow">SYSTEM RESOURCE CONTROL · ${esc(sys.isRoot ? 'ROOT' : 'NESTED')}</div>
      <h2>任务与进程管理器 <span class="tasks-sys-chip">${esc(sys.id)}</span></h2>
      <p>${esc(this.os.systemLabel(sys))} · 层级 L${sys.depth() + 1} · <span class="live-state state-${state}" data-live="head-state">${STATE_LABEL[state]}</span> · 调度 <b data-live="scheduler">${esc(sys.isRoot ? 'round-robin (根系统)' : sys.kernelSettings.scheduler)}</b></p></div>`;
    const refreshBtn = h('button', { class: 'ui-btn subtle', type: 'button', attrs: { 'aria-label': '刷新任务管理器' }, html: `${icon('refresh')}<span>刷新</span>` });
    refreshBtn.addEventListener('click', () => { this._render(); this._loadBrowserStats(); });
    head.appendChild(refreshBtn);
    this.el.appendChild(head);
    const body = h('div', { class: 'tasks-body' });
    this.el.appendChild(body);
    // Metrics
    body.appendChild(this._buildMetrics(sys));
    // Settings
    body.appendChild(this._buildConfig(sys));
    // System tree & children
    body.appendChild(this._buildTreeSection(sys));
    // Snapshots
    body.appendChild(this._buildSnapshotSection(sys));
    // Processes
    body.appendChild(this._buildProcessSection(sys));
    if (sys.isRoot) body.appendChild(this._buildBrowserSection());
    // Kernel details
    body.appendChild(this._buildKernelSection(sys));
    this.el.scrollTop = scrollTop;
  }
  _buildMetrics(sys) {
    const sec = h('section', { class: 'tasks-section tasks-metrics' });
    const cards = [
      { key: 'budget', ico: 'cpu', label: '本步逻辑预算', value: `${sys.tickUsed} / ${Math.floor(sys.config.totalBudget)}`, sub: `实际拨付 ${sys.isRoot ? Math.floor(Math.min(sys.config.totalBudget, sys.config.totalBudget - sys.hostPending)) : Math.floor(Math.min(sys.config.totalBudget, sys.config.parentGrant))} 单位 · 1 步 = 40 ms` },
      { key: 'work', ico: 'tasks', label: '累计工作量', value: fmtUnits(sys.workTotal), sub: `内核保留 ${fmtUnits(sys.kernelWorkTotal)} · 服务/表格 ${sys.isRoot ? fmtUnits(sys.hostWorkTotal) : fmtUnits(sys.pendingServiceWork)}` },
      { key: 'memory', ico: 'memory', label: '内存占用', value: `${(sys.totalMemoryKb() / 1024).toFixed(1)} / ${sys.config.memoryLimitMB} MB`, sub: `本系统 ${(sys.ownMemoryKb() / 1024).toFixed(1)} MB · 子树 ${((sys.totalMemoryKb() - sys.ownMemoryKb()) / 1024).toFixed(1)} MB` },
      { key: 'storage', ico: 'disk', label: '存储占用', value: `${(sys.storageUsedKb()).toFixed(1)} / ${sys.config.storageLimitKB} KB`, sub: `文件系统 ${(sys.vfs.du('/') / 1024).toFixed(1)} KB · 子树 ${((sys.storageUsedKb() - sys.vfs.du('/') / 1024)).toFixed(1)} KB` },
      { key: 'clock', ico: 'clock', label: '虚拟时钟', value: `T+${fmtTime(sys.clock, false)}`, sub: sys.isRoot ? '根系统 1×（宿主实时）' : `本实例时率 ${sys.config.timeRate}× · 父 ${sys.parentId}` },
    ];
    for (const c of cards) {
      const el = h('div', { class: 'metric-card', dataset: { metric: c.key } });
      el.innerHTML = `<div class="metric-top"><span class="metric-ico">${icon(c.ico)}</span><span>${c.label}</span></div>
        <b class="metric-value" data-live="metric-${c.key}">${c.value}</b><small data-live="metric-${c.key}-sub">${c.sub}</small>`;
      sec.appendChild(el);
    }
    return sec;
  }
  _numInput(testid, label, value, opts = {}) {
    const wrap = h('label', { class: 'cfg-field' });
    wrap.appendChild(h('span', { class: 'cfg-label', text: label }));
    const input = h('input', {
      class: 'text-input cfg-input', type: 'number', testid, value: String(value),
      attrs: { 'aria-label': label, min: opts.min ?? 0, max: opts.max ?? 100000, step: opts.step ?? 1 },
    });
    if (opts.suffix) wrap.appendChild(h('span', { class: 'cfg-suffix', text: opts.suffix }));
    wrap.appendChild(input);
    input.addEventListener('change', () => { opts.onChange(Number(input.value)); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    return wrap;
  }
  _buildConfig(sys) {
    const sec = h('section', { class: 'tasks-section' });
    sec.innerHTML = `<div class="section-head"><div><b>预算与配额</b><small>额度是进程/子系统的可用上限，不会增加总预算；父系统拨付与自身配置取较小值。</small></div></div>`;
    const grid = h('div', { class: 'cfg-grid' });
    grid.appendChild(this._numInput('tasks-budget', '总执行预算（逻辑单位 / 步）', sys.config.totalBudget, {
      min: 0, max: 400, step: 5,
      onChange: (v) => { sys.config.totalBudget = clamp(Math.floor(v) || 0, 0, 400); this._afterConfigChange(sys, `总预算已设为 ${sys.config.totalBudget} 单位/步`); },
    }));
    grid.appendChild(this._numInput('tasks-process-quota', '进程额度（每系统活跃进程上限）', sys.config.processQuota, {
      min: 1, max: 128, step: 1,
      onChange: (v) => { sys.config.processQuota = clamp(Math.floor(v) || 1, 1, 128); this._afterConfigChange(sys, `进程额度已设为 ${sys.config.processQuota}`); },
    }));
    grid.appendChild(this._numInput('tasks-memory', '内存配额（MB，逐级共享）', sys.config.memoryLimitMB, {
      min: 1, max: 8192, step: 8,
      onChange: (v) => { sys.config.memoryLimitMB = clamp(Math.round(v) || 1, 1, 8192); this._afterConfigChange(sys, `内存配额已设为 ${sys.config.memoryLimitMB} MB`); },
    }));
    grid.appendChild(this._numInput('tasks-storage', '存储配额（KB，逐级共享）', sys.config.storageLimitKB, {
      min: 16, max: 1048576, step: 64,
      onChange: (v) => { sys.config.storageLimitKB = clamp(Math.round(v) || 16, 16, 1048576); this._afterConfigChange(sys, `存储配额已设为 ${sys.config.storageLimitKB} KB`); },
    }));
    if (!sys.isRoot) {
      const ro = h('div', { class: 'cfg-readonly' });
      ro.innerHTML = `${icon('info')}<span>实际拨付上限 = min(本系统总预算 ${sys.config.totalBudget}, 父系统拨付 ${sys.config.parentGrant}) = <b>${Math.floor(Math.min(sys.config.totalBudget, sys.config.parentGrant))}</b> 单位/步。时率 ${sys.config.timeRate}× 由父系统设置。</span>`;
      grid.appendChild(ro);
    } else {
      const ro = h('div', { class: 'cfg-readonly' });
      ro.innerHTML = `${icon('info')}<span>根系统宿主手工工作（表格重算、文件处理等）也会从总预算扣除；<b>任务管理器、设置、电子表格</b>等根应用以合成进程列出。调高时率由父系统对子系统设置，根系统为 1×。</span>`;
      grid.appendChild(ro);
    }
    sec.appendChild(grid);
    return sec;
  }
  _afterConfigChange(sys, message) {
    this.os.notify(sys, { title: '配额已更新', body: message, type: 'success', silent: true });
    this.os.refreshAllTasks();
    this.os.saveStateDebounced();
    this._render();
  }
  _buildTreeSection(sys) {
    const sec = h('section', { class: 'tasks-section' });
    const head = h('div', { class: 'section-head' });
    head.innerHTML = `<div><b>系统树与直属子系统</b><small>系统归属：<code>${esc(this._pathText(sys))}</code> · 每个实例有独立的进程表、时钟、文件系统与桌面。</small></div>`;
    const newBtn = h('button', { class: 'ui-btn primary', testid: 'tasks-new-system', type: 'button', attrs: { 'aria-label': '新建直属子系统' }, html: `${icon('plus')}<span>新建直属子系统</span>` });
    newBtn.disabled = !sys.isActive();
    newBtn.addEventListener('click', () => { this.os.createChild(sys); this.scheduleRefresh(); });
    head.appendChild(newBtn);
    sec.appendChild(head);
    // Full subtree overview
    const tree = h('div', { class: 'sys-tree' });
    const all = sys.subtreeSystems();
    for (const s of all) {
      const st = s.effectiveState();
      const row = h('div', { class: `sys-tree-row depth-${Math.min(4, s.depth() - sys.depth())} ${s.id === sys.id ? 'is-self' : ''}` });
      row.innerHTML = `<span class="tree-indent">${'└─ '.repeat(Math.max(0, s.depth() - sys.depth()))}</span>
        <span class="tree-ico">${icon(s.isRoot ? 'monitor' : 'system')}</span>
        <b>${esc(s.isRoot ? 'outer · ' + this.os.settings.systemName : s.id + ' · ' + s.name)}</b>
        <span class="tree-meta">${s.isRoot ? '根系统' : '父 ' + (s.parentId || '—')} · 深度 L${s.depth() + 1} · ${s.processes.filter((p) => !['ended', 'error'].includes(p.status)).length} 个进程</span>
        <span class="state-badge ${st}">${STATE_LABEL[st]}</span>`;
      tree.appendChild(row);
    }
    sec.appendChild(tree);
    const children = sys.childrenSystems();
    if (!children.length) {
      sec.appendChild(h('div', { class: 'empty-card', html: `${icon('layers')}<div><b>还没有直属子系统</b><small>点击“新建直属子系统”会在本系统中创建 inner-N，并把它的内核源文件保存到本系统 /Kernels/ 下。</small></div>` }));
      return sec;
    }
    const list = h('div', { class: 'child-list' });
    for (const c of children) {
      const st = c.effectiveState();
      const row = h('div', { class: `child-row state-${st}`, dataset: { targetSystemId: c.id } });
      const info = h('div', { class: 'child-info' });
      info.innerHTML = `<div class="child-title"><span class="tree-ico">${icon('system')}</span><b>${esc(c.id)}</b><span class="child-name">${esc(c.name)}</span>
          <span class="state-badge ${st}" data-live="child-state-${c.id}">${STATE_LABEL[st]}</span>
          <span class="depth-mini">L${c.depth() + 1}</span></div>
        <div class="child-meta">父系统 ${esc(sys.id)} · 后代 ${c.descendants().length} 个 · 内核 <code>${esc(c.kernelPath || '')}</code> · 调度 ${esc(c.kernelSettings.scheduler)} · 虚拟时钟 T+${fmtTime(c.clock, false)}</div>
        ${c.kernelError ? `<div class="child-error">${icon('error')} <span>内核错误：${esc(c.kernelError.message)}</span></div>` : ''}`;
      row.appendChild(info);
      const controls = h('div', { class: 'child-controls' });
      const mkBtn = (label, iconName, action, testid, extra = {}) => {
        const b = h('button', {
          class: `ui-btn small ${extra.cls || ''}`, testid, type: 'button',
          dataset: { targetSystemId: c.id, systemId: sys.id },
          attrs: { 'aria-label': `${label} ${c.id}`, title: extra.title || label, ...(extra.attr || {}) },
          html: `${icon(iconName)}<span>${label}</span>`,
        });
        if (extra.disabled) b.disabled = true;
        b.addEventListener('click', (e) => { e.stopPropagation(); if (!extra.disabled) action(); });
        return b;
      };
      const parentActive = sys.isActive();
      controls.appendChild(mkBtn('暂停', 'pause', () => { const r = this.os.pauseSystem(c); if (!r.ok) this.systemView.toast(r.error || '暂停失败', 'warning'); this.scheduleRefresh(); }, 'system-pause', { disabled: !parentActive || st !== 'running', title: '暂停整棵子树（后代保留各自暂停状态）' }));
      controls.appendChild(mkBtn('继续', 'play', () => { const r = this.os.resumeSystem(c); if (!r.ok) this.systemView.toast(r.error || '继续失败', 'warning'); this.scheduleRefresh(); }, 'system-resume', { disabled: !parentActive || c.mode !== 'paused' || st === 'error', title: '继续运行；后代保留各自暂停或挂起状态' }));
      controls.appendChild(mkBtn('单步', 'step', () => { this.os.singleStepChild(c); this.scheduleRefresh(); }, 'system-step', { disabled: !parentActive || c.mode !== 'paused' || !!c.kernelError, title: `单步固定逻辑时间步 ${c.kernelSettings.time_step || 0.1} 秒` }));
      controls.appendChild(mkBtn('重启', 'refresh', () => { this.os.restartSystem(c); this.scheduleRefresh(); }, 'system-restart', { disabled: !parentActive, title: '结束子树内原有进程，重新载入内核源文件后从初始状态启动（保留文件与快照）' }));
      controls.appendChild(mkBtn('内核', 'kernel', () => { this.os.openKernelEditor(c); }, 'kernel-open', { disabled: !parentActive, title: '在父系统编辑器中打开该实例的内核源文件' }));
      controls.appendChild(mkBtn('快照', 'snapshot', async () => { await this.os.createSnapshot(c); this.scheduleRefresh(); }, 'system-snapshot', { disabled: !parentActive, cls: 'soft', title: '保存实例及全部后代到 /Snapshots' }));
      controls.appendChild(mkBtn('关闭', 'close', async () => {
        const ans = await this.systemView.modal({
          title: `关闭 ${c.id}？`, icon: 'warning', danger: true,
          message: `将停止 ${c.id} 子树中的 ${c.descendants().length + 1} 个系统与全部窗口。内核源文件与 /Snapshots 中的快照会保留，之后可重新打开或分叉。`,
          buttons: [{ label: '取消', value: null }, { label: '关闭并移除实例', value: 'ok', primary: true, danger: true }],
        });
        if (ans === 'ok') { this.os.closeSystem(c); this.scheduleRefresh(); }
      }, 'system-close', { disabled: false, cls: 'danger soft', title: '停止全部程序并移除实例（保留文件与快照）' }));
      // Inline parameters row
      const params = h('div', { class: 'child-params' });
      const grantWrap = h('label', { class: 'inline-field' });
      grantWrap.innerHTML = `<span>${icon('cpu')} 拨付上限</span>`;
      const grantInput = h('input', { class: 'text-input mini-num', type: 'number', testid: 'tasks-grant', dataset: { targetSystemId: c.id, systemId: sys.id }, value: String(c.config.parentGrant), attrs: { 'aria-label': `对 ${c.id} 的拨付上限`, min: 0, max: 400, step: 5, 'data-target-system-id': c.id } });
      grantInput.addEventListener('change', () => {
        const v = clamp(Math.floor(Number(grantInput.value)) || 0, 0, 400);
        c.config.parentGrant = v;
        this.os.notify(sys, { title: '拨付上限已更新', body: `${c.id} ← ${v} 单位/步（仍受本系统总预算与调度份额限制）`, type: 'success', silent: true });
        this.os.saveStateDebounced(); this._render();
      });
      grantInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') grantInput.blur(); });
      grantWrap.appendChild(grantInput);
      grantWrap.appendChild(h('span', { class: 'unit', text: '/ 步' }));
      params.appendChild(grantWrap);
      const rateWrap = h('label', { class: 'inline-field' });
      rateWrap.innerHTML = `<span>${icon('clock')} 时间速率</span>`;
      const rateSel = h('select', { class: 'text-input mini-select', dataset: { targetSystemId: c.id, systemId: sys.id }, attrs: { 'aria-label': `${c.id} 的时间速率`, 'data-target-system-id': c.id } });
      for (const r of [0.25, 0.5, 1, 2, 4]) rateSel.appendChild(h('option', { value: String(r), text: `${r}×`, selected: Math.abs(Number(c.config.timeRate) - r) < 0.001 }));
      rateSel.addEventListener('change', () => {
        c.config.timeRate = Number(rateSel.value) || 1;
        this.os.notify(sys, { title: '时间速率已更新', body: `${c.id} · ${c.config.timeRate}×（不增加逻辑预算，不重放已发生事件）`, type: 'success', silent: true });
        this.os.saveStateDebounced(); this._render();
      });
      rateWrap.appendChild(rateSel);
      params.appendChild(rateWrap);
      const kState = h('span', { class: `kernel-mini ${c.kernelError ? 'error' : 'ok'}` });
      kState.innerHTML = c.kernelError ? `${icon('error')} 内核错误：${esc(c.kernelError.message)}` : `${icon('check')} 内核已加载 · ${c.kernelSettings.scheduler} · 固定步 ${c.kernelSettings.time_step || 0.1}s`;
      params.appendChild(kState);
      row.append(controls, params);
      list.appendChild(row);
    }
    sec.appendChild(list);
    return sec;
  }
  _buildSnapshotSection(sys) {
    const sec = h('section', { class: 'tasks-section' });
    const head = h('div', { class: 'section-head' });
    head.innerHTML = `<div><b>快照、恢复与分叉</b><small>范围 = 选定直属子系统及全部后代。快照是父系统 /Snapshots 中的普通文件；恢复或分叉只改变选定子树。</small></div>`;
    const tools = h('div', { class: 'section-tools' });
    const importBtn = h('button', { class: 'ui-btn subtle small', type: 'button', attrs: { 'aria-label': '从本机导入快照' }, html: `${icon('upload')}<span>导入快照</span>` });
    importBtn.addEventListener('click', () => this._importSnapshot(sys));
    tools.appendChild(importBtn);
    head.appendChild(tools);
    sec.appendChild(head);
    const snaps = this.os.listSnapshots(sys);
    if (!snaps.length) {
      sec.appendChild(h('div', { class: 'empty-card', html: `${icon('snapshot')}<div><b>还没有快照</b><small>在上方直属子系统行点击“快照”即可保存当前逻辑时点的完整子树。</small></div>` }));
      return sec;
    }
    const list = h('div', { class: 'snapshot-list' });
    for (const sn of snaps) {
      const meta = sn.meta || {};
      const exists = this.os.systems.has(meta.rootId);
      const row = h('div', { class: 'snapshot-row', dataset: { snapshot: sn.path } });
      const info = h('div', { class: 'snapshot-info' });
      info.innerHTML = `<div class="snapshot-title">${icon('snapshot')}<b>${esc(sn.name)}</b><span class="depth-mini">${esc(meta.rootId || '?')}</span></div>
        <div class="snapshot-meta">${meta.createdAt ? fmtDate(meta.createdAt, true) : '—'} · 虚拟 T+${fmtTime(meta.virtualTime || 0, false)} · ${meta.counts?.systems || 0} 个系统 · ${meta.counts?.processes || 0} 个进程 · ${fmtBytes(sn.size)}${exists ? '' : ' · 原实例已关闭'}</div>`;
      const btns = h('div', { class: 'snapshot-actions' });
      const mk = (label, iconName, handler, cls = '') => {
        const b = h('button', { class: `ui-btn small ${cls}`, type: 'button', attrs: { 'aria-label': `${label} ${sn.name}` }, html: `${icon(iconName)}<span>${label}</span>` });
        b.addEventListener('click', handler);
        return b;
      };
      btns.appendChild(mk(exists ? '恢复到原实例' : '重新打开为子树', 'restoreItem', async () => {
        if (!exists) {
          await this.os.restoreSnapshot(sys, sn.path, 'fork');
        } else {
          const ans = await this.systemView.modal({
            title: `恢复到 ${meta.rootId}？`, icon: 'snapshot', danger: true,
            message: '将用快照替换该实例及全部后代的当前运行状态。范围内未保存的修改会丢失；范围外的系统、文件与投送外框保持。图表连接会变为“已恢复，待重新连接”。',
            buttons: [{ label: '取消', value: null }, { label: '恢复快照', value: 'ok', primary: true }],
          });
          if (ans === 'ok') await this.os.restoreSnapshot(sys, sn.path, 'restore');
        }
        this.scheduleRefresh();
      }, exists ? 'primary' : ''));
      btns.appendChild(mk('分叉新子树', 'system', async () => {
        await this.os.restoreSnapshot(sys, sn.path, 'fork');
        this.scheduleRefresh();
      }));
      btns.appendChild(mk('导出', 'download', async () => {
        try {
          const text = sys.vfs.readFile(sn.path);
          const res = await window.nestedHost.saveFileDialog({ title: '导出快照到本机', defaultPath: sn.name, data: text });
          if (res.ok) this.os.notify(sys, { title: '快照已导出', body: res.filePath, type: 'success' });
        } catch (e) { this.systemView.toast('导出失败：' + e.message, 'error'); }
      }, 'soft'));
      btns.appendChild(mk('删除', 'delete', async () => {
        const ans = await this.systemView.modal({
          title: '删除快照文件？', icon: 'trash', danger: true, message: `${sn.path} 将从本系统文件系统中删除。`, buttons: [{ label: '取消', value: null }, { label: '删除', value: 'ok', primary: true, danger: true }],
        });
        if (ans === 'ok') { try { sys.vfs.remove(sn.path); this.os.notify(sys, { title: '快照已删除', body: sn.path, type: 'warning' }); this.os.saveStateDebounced(); this._render(); } catch (e) { this.systemView.toast('删除失败：' + e.message, 'error'); } }
      }, 'soft danger'));
      row.append(info, btns);
      list.appendChild(row);
    }
    sec.appendChild(list);
    return sec;
  }
  async _importSnapshot(sys) {
    const res = await window.nestedHost.openFileDialog({ title: '从本机导入快照', filters: [{ name: 'NestedOS 快照', extensions: ['snapshot', 'json'] }, { name: '所有文件', extensions: ['*'] }] });
    if (!res.ok) { if (!res.canceled) this.systemView.toast('导入失败：' + (res.error || ''), 'error'); return; }
    try {
      const data = JSON.parse(res.data);
      if (data.format !== 'nested-snapshot-v1' || !data.systems || !data.order) throw new Error('不是合法的 NestedOS 快照文件');
      const kb = String(res.data).length / 1024;
      if (!sys.canStoreKb(kb + 1)) { this.systemView.toast('导入失败：存储配额不足', 'error'); return; }
      sys.vfs.mkdirp('/Snapshots');
      let p = joinPath('/Snapshots', `imported-${Date.now()}.snapshot`), i = 1;
      while (sys.vfs.exists(p)) p = joinPath('/Snapshots', `imported-${Date.now()}-${i++}.snapshot`);
      sys.vfs.writeFile(p, res.data, { overwrite: true });
      this.os.notify(sys, { title: '快照已导入', body: `${res.name} → ${p}`, type: 'success' });
      this.os.saveStateDebounced();
      this._render();
    } catch (e) { this.systemView.toast('导入失败：' + (e.message || e), 'error'); }
  }
  _buildProcessSection(sys) {
    const sec = h('section', { class: 'tasks-section' });
    const procs = sys.processes.slice().sort((a, b) => {
      const rank = (p) => p.kind === 'carrier' ? 0 : p.kind === 'kernel' ? 1 : p.kind === 'service' ? 2 : p.kind === 'app' ? 3 : 4;
      return rank(a) - rank(b) || a.pid - b.pid;
    });
    const activeCount = procs.filter((p) => !['ended', 'error'].includes(p.status)).length;
    sec.innerHTML = `<div class="section-head"><div><b>进程表</b><small>状态、实际工作量、剩余工作、内存占用与错误；挂起保留执行状态，继续从原状态运行</small></div><span class="count-chip">${activeCount} 活跃 / ${procs.length} 条记录</span></div>`;
    if (!procs.length) {
      sec.appendChild(h('div', { class: 'empty-card', html: `${icon('tasks')}<div><b>进程表为空</b><small>启动应用、运行程序或创建直属子系统后，进程会出现在这里。</small></div>` }));
      return sec;
    }
    const tableWrap = h('div', { class: 'proc-table-wrap' });
    const table = h('table', { class: 'proc-table' });
    table.innerHTML = `<thead><tr><th>PID / 关系</th><th>名称与类型</th><th>状态</th><th>工作量与读数</th><th>剩余工作</th><th>内存</th><th>操作</th></tr></thead>`;
    const tbody = h('tbody');
    for (const p of procs) {
      const tr = h('tr', { class: `proc-row kind-${p.kind} status-${p.status}`, dataset: { procPid: String(p.pid) } });
      const meta = APP_META[p.appId] || {};
      const kindLabel = p.kind === 'carrier' ? '承载进程' : p.kind === 'service' ? serviceLabel(p.serviceRole) : p.kind === 'flight' ? '飞控程序' : p.kind === 'app' ? '宿主应用' : '自定义程序';
      let relation = `父 ${p.parentPid || '—'}`;
      if (p.kind === 'carrier') {
        const child = this.os.systems.get(p.targetSystemId);
        relation = `承载 ${p.targetSystemId}${child ? ' · ' + STATE_LABEL[child.effectiveState()] : ' · 已移除'}`;
      }
      if (p.appWindowId) relation += ` · 窗口 ${p.appWindowId}`;
      let workText; let remainingText; let memKb = sys.procMemoryKb(p);
      let stateText = PROC_STATE[p.status] || p.status;
      if (p.kind === 'carrier') {
        const child = this.os.systems.get(p.targetSystemId);
        stateText = p.status === 'ended' ? (p.exitReason === 'system-stopped' ? '已停止' : '已结束') : (p.suspended || p.status === 'suspended' ? '已暂停' : (child ? STATE_LABEL[child.effectiveState()] : '已结束'));
        workText = `CPU ${fmtUnits(p.cpuTotal)} · <span class="kernel-split">内核 ${fmtUnits(p.kernelWork)} / 内部 ${fmtUnits(p.internalWork)}</span>`;
        remainingText = child ? `${child.processes.filter((q) => !['ended', 'error'].includes(q.status)).length} 个内部进程` : '—';
      } else if (p.kind === 'app') {
        workText = `CPU ${fmtUnits(p.cpuTotal)} · 宿主同步工作读数`;
        remainingText = '—';
      } else {
        workText = `CPU ${fmtUnits(p.cpuTotal)} · VM ${p.vm ? p.vm.ops : 0} 指令`;
        remainingText = p.remaining >= 0 ? fmtUnits(p.remaining) : (p.status === 'ended' ? '0' : '持续 / 等待');
      }
      tr.innerHTML = `<td><b>${p.pid}</b><small>${esc(relation)}</small></td>
        <td><div class="proc-name"><span class="proc-kind-dot ${p.kind}"></span><b>${esc(p.name)}</b></div><small>${esc(kindLabel)}${p.programPath ? ' · ' + esc(p.programPath) : (meta.name ? ' · ' + esc(meta.name) : '')}</small></td>
        <td><span class="proc-state ${p.status}">${esc(stateText)}</span>${p.suspended ? '<small>保留执行状态</small>' : ''}</td>
        <td><span class="proc-work">${workText}</span>${p.error ? `<small class="proc-err">${icon('error')} ${esc(p.error.message || JSON.stringify(p.error))}</small>` : ''}${p.lastError ? `<small class="proc-err">${esc(p.lastError)}</small>` : ''}</td>
        <td>${esc(remainingText)}</td>
        <td>${memKb >= 1024 ? (memKb / 1024).toFixed(1) + ' MB' : Math.round(memKb) + ' KB'}${p.messages?.length ? `<small>${p.messages.length} 条消息排队</small>` : ''}</td>
        <td class="proc-actions"></td>`;
      const actions = tr.querySelector('.proc-actions');
      const canAct = p.status !== 'ended' && p.status !== 'error';
      const mkA = (label, iconName, action, act, testid, disabled = false) => {
        const b = h('button', {
          class: 'proc-btn', testid, type: 'button', dataset: { pid: String(p.pid), action: act, systemId: sys.id },
          attrs: { 'aria-label': `${label} PID ${p.pid} ${p.name}`, title: label }, html: icon(iconName),
        });
        b.disabled = disabled;
        b.addEventListener('click', () => { this.os.processAction(sys, p, act); this.scheduleRefresh(); });
        actions.appendChild(b);
        return b;
      };
      if (canAct && p.kind !== 'app') mkA(p.status === 'suspended' ? '继续' : '挂起', p.status === 'suspended' ? 'play' : 'pause', null, p.status === 'suspended' ? 'resume' : 'suspend', p.status === 'suspended' ? 'proc-resume' : 'proc-suspend');
      if (canAct) mkA('结束', 'close', null, 'kill', 'proc-kill', false);
      if (!canAct) actions.appendChild(h('span', { class: 'proc-done', text: p.status === 'error' ? '异常终止' : (p.exitReason === 'killed' ? '已结束' : '已退出') }));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    sec.appendChild(tableWrap);
    sec.appendChild(h('div', { class: 'metric-note' }).appendChild(h('span', { html: `${icon('info')} 逻辑工作单位与宿主实际时间无关：自定义程序每 1 单位执行最多 8 条字节码指令；应用服务的每次取样、计算与提交按规模计费。父系统承载读数中的“内核”为每 5 单位保留 1 单位的边界开销，其余为转发到子系统的内部工作。` })));
    return sec;
  }
  _buildBrowserSection() {
    const sec = h('section', { class: 'tasks-section browser-tasks' });
    sec.innerHTML = `<div class="section-head"><div><b>Chromium 网页视图（独立列出）</b><small>由根系统浏览器服务管理；网页脚本、网络与合成不计入自定义指令预算，也不参与子系统快照。</small></div></div>`;
    this.browserListEl = h('div', { class: 'browser-task-list' });
    sec.appendChild(this.browserListEl);
    this._renderBrowserTasks();
    return sec;
  }
  async _loadBrowserStats() {
    try {
      this._browserStats = await window.nestedHost.getBrowserStats();
      this._renderBrowserTasks();
    } catch (e) { this._browserStats = []; }
  }
  _renderBrowserTasks() {
    const el = this.browserListEl;
    if (!el) return;
    clear(el);
    const tabs = [...this.os.browserTabs.values()];
    if (!tabs.length) {
      el.appendChild(h('div', { class: 'empty-card compact', html: `${icon('browser')}<div><b>没有打开的网页视图</b><small>根系统浏览器中的每个标签对应一个真实 Chromium 页面；在“浏览器”中打开后，这里会单独列出。</small></div>` }));
      return;
    }
    for (const tab of tabs) {
      const row = h('div', { class: 'browser-task-row' });
      row.innerHTML = `<span class="bt-ico">${icon('browser')}</span>
        <span class="bt-text"><b>${esc(tab.title || '加载中的页面')}</b><small>${esc(tab.url || 'about:blank')}</small></span>
        <span class="bt-meta">标签 ${esc(tab.tabId)} · 窗口 ${esc(tab.windowId)} · <span class="bt-state ${tab.loadState}">${tab.loadState === 'loading' ? '加载中' : tab.loadState === 'failed' ? '加载失败' : tab.loadState === 'stopped' ? '已停止' : '已加载'}</span></span>
        <span class="bt-mem">Chromium 进程 · 不计入预算</span>`;
      el.appendChild(row);
    }
  }
  _buildKernelSection(sys) {
    const sec = h('section', { class: 'tasks-section kernel-card' });
    if (sys.isRoot) {
      sec.innerHTML = `<div class="section-head"><div><b>根系统 · 宿主接口</b><small>根系统由宿主直接实现；子系统由父系统文件系统中的内核程序运行。根系统的浏览器网页由真实 Chromium 承载。</small></div></div>
        <div class="kernel-grid"><div><span>系统标识</span><b>outer</b></div><div><span>进程与调度</span><b>宿主 / 内核程序解释器</b></div><div><span>内核实现在</span><b>各子系统的 /Kernels/&lt;id&gt;.kernel</b></div><div><span>编译器</span><b>/System/compiler.nprog</b></div></div>`;
      return sec;
    }
    const k = sys.kernelSettings;
    const program = sys.kernelProgram;
    const wmProc = sys.processes.find((p) => p.serviceRole === 'sys.window-manager');
    const fmProc = sys.processes.find((p) => p.serviceRole === 'sys.file-manager');
    const renderEvents = (proc, fallback) => {
      const log = (proc?.eventLog || []).slice(-6).reverse();
      if (!log.length) return `<div class="rule-event-empty">${esc(fallback)}</div>`;
      return log.map((e) => {
        const pl = e.payload || {};
        const detail = [
          pl.type ? `事件 ${pl.type}` : '',
          pl.path ? `路径 ${pl.path}` : '',
          pl.title ? `窗口 ${pl.title}` : '',
          pl.count !== undefined ? `${pl.count} 项` : '',
          pl.sort ? `排序 ${pl.sort}` : '',
          pl.deleteMode ? `删除 ${pl.deleteMode}` : '',
        ].filter(Boolean).join(' · ') || JSON.stringify(pl).slice(0, 90);
        return `<div class="rule-event-row"><span class="rule-event-time">T+${fmtTime(e.at || 0, false)}</span><b>${esc(e.type || 'event')}</b><span>${esc(detail)}</span></div>`;
      }).join('');
    };
    sec.innerHTML = `<div class="section-head"><div><b>内核程序与运行规则</b><small>内核是父系统文件系统中的普通程序文件：<code>${esc(sys.parentId)}:${esc(sys.kernelPath || '')}</code></small></div>
      <button class="ui-btn subtle small" type="button" data-testid="kernel-open" data-target-system-id="${esc(sys.id)}" data-system-id="${esc(sys.id)}">${icon('edit')}<span>打开内核</span></button></div>
      ${sys.kernelError ? `<div class="child-error">${icon('error')} <span>${esc(sys.kernelError.message)}</span></div>` : ''}
      <div class="kernel-grid">
        <div><span>调度策略</span><b>${esc(k.scheduler)}</b></div>
        <div><span>消息投递</span><b>${esc(k.message_mode)}</b> · 前缀 ${k.message_prefix ? `<code>${esc(k.message_prefix)}</code>` : '无'} · 队列上限 ${k.message_limit ?? 512}</div>
        <div><span>文件行为</span><b>排序 ${esc(k.file_sort)}</b> · 删除 ${esc(sys.fileSettings.delete_mode)} · 窗口 ${esc(sys.wmSettings.stacking)} / ${esc(sys.wmSettings.focus)} / ${esc(sys.wmSettings.hit)}</div>
        <div><span>单步时间步</span><b>${k.time_step ?? 0.1} 虚拟秒</b></div>
        <div><span>字节码指令</span><b>${program ? program.opCount : '—'}</b> · 编译选项 折叠=${program?.compiledWith?.foldConstants ? '开' : '关'}</div>
        <div><span>已定义系统调用</span><b>${program ? (Object.keys(program.syscalls || {}).join(', ') || '（无）') : '—'}</b></div>
      </div>
      <div class="rule-event-columns">
        <div class="rule-event-col">
          <div class="rule-event-title">${icon('layers')} <b>窗口管理规则程序</b><small>PID ${wmProc?.pid ?? '—'} · 已处理 ${wmProc?.cpuTotal ?? 0} 工作单位</small></div>
          ${renderEvents(wmProc, '尚未收到窗口事件；创建、聚焦、最小化或关闭窗口后会在此显示。')}
        </div>
        <div class="rule-event-col">
          <div class="rule-event-title">${icon('folder')} <b>文件管理规则程序</b><small>PID ${fmProc?.pid ?? '—'} · 已处理 ${fmProc?.cpuTotal ?? 0} 工作单位</small></div>
          ${renderEvents(fmProc, '尚未收到文件事件；导航或刷新文件管理器后会在此显示。')}
        </div>
      </div>
      ${(sys.kernelBootOutput || []).length ? `<div class="kernel-boot-line">${icon('code')} <span>内核入口 proc main 已执行，输出：</span><code>${esc((sys.kernelBootOutput || []).join(' | ').slice(0, 220))}</code></div>` : ''}
      <p class="kernel-hint">${icon('info')} 在父系统编辑器修改内核并保存后，点击上方“重启”生效。支持修改调度策略、消息模式/前缀、文件排序、自定义 <code>syscall</code>，或配合 <code>/System/window-manager.nprog</code>、<code>/Programs/file-manager.nprog</code>、<code>/Programs/chart-workbench.nprog</code> 改变应用规则。内核语法错误时本系统显示内核错误，父系统与兄弟系统照常运行。</p>`;
    const open = sec.querySelector('[data-testid="kernel-open"]');
    open.addEventListener('click', () => this.os.openKernelEditor(sys));
    return sec;
  }
  tickUi(now, tickCount) {
    if ((tickCount % 6) !== 0) return;
    const sys = this.system;
    if (!sys || !this.el || !this.el.isConnected) return;
    const st = sys.effectiveState();
    const setText = (key, value) => {
      const el = this.el.querySelector(`[data-live="${key}"]`);
      if (el && el.textContent !== value) el.textContent = value;
    };
    setText('metric-budget', `${sys.tickUsed} / ${Math.floor(sys.config.totalBudget)}`);
    const grant = sys.isRoot ? Math.floor(Math.max(0, sys.config.totalBudget - sys.hostPending)) : Math.floor(Math.min(sys.config.totalBudget, sys.config.parentGrant));
    setText('metric-budget-sub', `实际拨付 ${grant} 单位 · 1 步 = 40 ms`);
    setText('metric-work', fmtUnits(sys.workTotal));
    setText('metric-work-sub', `内核保留 ${fmtUnits(sys.kernelWorkTotal)} · 服务/表格 ${sys.isRoot ? fmtUnits(sys.hostWorkTotal) : fmtUnits(sys.pendingServiceWork)}`);
    setText('metric-memory', `${(sys.totalMemoryKb() / 1024).toFixed(1)} / ${sys.config.memoryLimitMB} MB`);
    setText('metric-storage', `${(sys.storageUsedKb()).toFixed(1)} / ${sys.config.storageLimitKB} KB`);
    setText('metric-clock', `T+${fmtTime(sys.clock, false)}`);
    const hs = this.el.querySelector('[data-live="head-state"]');
    if (hs) { hs.textContent = STATE_LABEL[st]; hs.className = `live-state state-${st}`; }
    for (const p of sys.processes) {
      const tr = this.el.querySelector(`tr[data-proc-pid="${p.pid}"]`);
      if (!tr) continue;
      const stateEl = tr.querySelector('.proc-state');
      const dispState = p.status === 'suspended' ? '已挂起' : (PROC_STATE[p.status] || p.status);
      if (stateEl && stateEl.textContent !== dispState) { stateEl.textContent = dispState; stateEl.className = `proc-state ${p.status}`; }
    }
  }
  onExternalWindowClosed() {}
  onRestored() { this._render(); }
  async beforeClose() { return true; }
  destroy() {
    if (this._refreshTimer) clearTimeout(this._refreshTimer);
  }
  get systemView() { return this.os.views.get(this.system.id); }
}

function fmtUnits(n) { n = Number(n) || 0; return n < 10000 ? String(Math.round(n)) : (n / 1000).toFixed(1) + 'k'; }
function serviceLabel(role) {
  return ({
    'player.timeline': '播放时序服务', 'player.scene': '飞行场景服务', 'player.fx': '环境特效服务',
    'chart.data': '图表数据接收', 'chart.view': '图表更新绘制',
    'sys.window-manager': '窗口管理规则程序', 'sys.file-manager': '文件管理规则程序',
  })[role] || '应用服务';
}
