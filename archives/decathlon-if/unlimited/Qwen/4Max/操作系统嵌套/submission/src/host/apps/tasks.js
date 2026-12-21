'use strict';
// 根系统任务管理器：应用/自定义进程/子系统承载进程、配额与拨付、浏览器网页视图单列。
const { el, iconEl } = require('../desktop.js');

class TasksApp {
  constructor(os) {
    this.os = os;
    this.win = null;
    this.sel = 0;
    this._last = 0;
    os.on('tick', () => this.onTick());
  }
  reset() { if (this.win) { this.os.desktop.removeWin(this.win); this.win = null; } }
  open() {
    if (this.win) { this.os.desktop.focusWin(this.win.id); this.render(); return; }
    const w = this.os.desktop.createWindow({ appId: 'tasks', title: '任务管理', w: 760, h: 520 });
    this.win = w;
    const body = el('div', 'app-body');
    const quota = el('div', 'tasks-quota');
    const mkQ = (label, testid, get, set, step) => {
      const q = el('div', 'q');
      const l = el('span', 'lbl'); l.textContent = label;
      const inp = el('input', 'field');
      inp.dataset.testid = testid;
      inp.type = 'number'; inp.step = String(step);
      inp.value = String(get());
      inp.addEventListener('keydown', e => e.stopPropagation());
      inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v) && v > 0) { set(v); this.render(); } });
      q.append(l, inp);
      quota.appendChild(q);
      return inp;
    };
    this._budget = mkQ('总预算/步', 'tasks-budget', () => this.os.root.cfg.budget, v => this.os.root.cfg.budget = v, 20000);
    this._memory = mkQ('内存配额', 'tasks-memory', () => this.os.root.cfg.memory, v => this.os.root.cfg.memory = v, 1048576);
    this._storage = mkQ('存储配额', 'tasks-storage', () => this.os.root.cfg.storage, v => this.os.root.cfg.storage = v, 1048576);
    this._grantCap = mkQ('子系统拨付上限', 'tasks-grant-cap', () => this.os.root.cfg.grantCap, v => this.os.root.cfg.grantCap = v, 10000);
    const scroll = el('div', 'app-scroll');
    const table = el('table', 'tasks-table');
    scroll.appendChild(table);
    const childBox = el('div');
    childBox.style.cssText = 'padding:10px 12px;border-top:1px solid var(--line);';
    const browserBox = el('div');
    browserBox.style.cssText = 'padding:10px 12px;border-top:1px solid var(--line);';
    body.append(quota, scroll, childBox, browserBox);
    w.contentEl.appendChild(body);
    w._table = table; w._childBox = childBox; w._browserBox = browserBox;
    w.onClose = () => { this.win = null; };
    this.render();
  }
  onTick() {
    if (!this.win) return;
    const now = Date.now();
    if (now - this._last < 500) return;
    this._last = now;
    this.render();
  }
  stateInfo(s) {
    const map = { ready: ['就绪', '#7dd88f'], running: ['运行', '#7dd88f'], waiting: ['等待', '#5cc8ff'], suspended: ['挂起', '#f5b942'], exited: ['结束', '#565c78'], error: ['异常', '#ff8a94'], paused: ['暂停', '#f5b942'] };
    return map[s] || [s, '#9aa0b8'];
  }
  fmtK(n) {
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n > 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  render() {
    if (!this.win) return;
    const root = this.os.root;
    if (this._budget && document.activeElement !== this._budget) this._budget.value = String(root.cfg.budget);
    if (this._memory && document.activeElement !== this._memory) this._memory.value = String(root.cfg.memory);
    if (this._storage && document.activeElement !== this._storage) this._storage.value = String(root.cfg.storage);
    if (this._grantCap && document.activeElement !== this._grantCap) this._grantCap.value = String(root.cfg.grantCap);
    const table = this.win._table;
    table.innerHTML = '';
    const thead = el('thead');
    const hr = el('tr');
    for (const h of ['PID', '名称', '类型', '状态', '工作量(指令)', '内存', '错误', '操作']) {
      const th = el('th'); th.textContent = h; hr.appendChild(th);
    }
    thead.appendChild(hr); table.appendChild(thead);
    const tbody = el('tbody');
    const procs = Array.from(root.procs.values());
    for (const p of procs) {
      const tr = el('tr' + (this.sel === p.pid ? ' sel' : ''));
      tr.dataset.testid = 'tasks-row';
      tr.dataset.pid = String(p.pid);
      const mk = (txt) => { const td = el('td'); td.textContent = txt; return td; };
      tr.appendChild(mk(String(p.pid)));
      const nameTd = el('td');
      nameTd.textContent = p.name + (p.childInst ? ' → ' + p.childInst.id : '');
      tr.appendChild(nameTd);
      const kindMap = { kernel: '内核', compiler: '编译器', app: '应用', user: '自定义', child: '子系统承载' };
      tr.appendChild(mk(kindMap[p.kind] || p.kind));
      const st = el('td');
      const [label, color] = this.stateInfo(p.state);
      const dot = el('span', 'state-dot'); dot.style.background = color;
      st.appendChild(dot); st.appendChild(document.createTextNode(label));
      tr.appendChild(st);
      tr.appendChild(mk(String(p.work)));
      tr.appendChild(mk(this.fmtK(p.mem || 0)));
      const errTd = el('td'); errTd.textContent = p.error || ''; errTd.style.color = '#ff8a94'; errTd.style.maxWidth = '140px'; errTd.style.overflow = 'hidden'; errTd.style.textOverflow = 'ellipsis';
      tr.appendChild(errTd);
      const act = el('td');
      if (p.kind !== 'kernel') {
        const mkBtn = (label, fn, danger) => {
          const b = el('button', 'btn small' + (danger ? ' danger' : ''));
          b.textContent = label;
          b.onclick = e => { e.stopPropagation(); fn(); this.render(); };
          act.appendChild(b);
        };
        if (p.state === 'suspended') mkBtn('继续', () => this.resume(p));
        else if (p.state !== 'exited' && p.state !== 'error') mkBtn('挂起', () => this.suspend(p));
        if (p.state !== 'exited') mkBtn('结束', () => this.kill(p), true);
      }
      tr.appendChild(act);
      tr.onclick = () => { this.sel = p.pid; this.render(); };
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    this.renderChildren();
    this.renderBrowser();
  }
  suspend(p) {
    if (p.kind === 'child' && p.childInst) { p.childInst.paused = true; this.os.emit('change', { kind: 'tree' }); return; }
    if (p.state !== 'exited' && p.state !== 'error') { p.state = 'suspended'; p.suspended = true; }
  }
  resume(p) {
    if (p.kind === 'child' && p.childInst) { p.childInst.paused = false; this.os.emit('change', { kind: 'tree' }); return; }
    if (p.state === 'suspended') { p.suspended = false; p.state = p.waitInfo ? 'waiting' : 'ready'; }
  }
  kill(p) {
    if (p.kind === 'child' && p.childInst) { this.os.stopInstance(p.childInst); p.state = 'exited'; return; }
    p.state = 'exited';
    if (p.kind === 'app') this.os.desktop.closeAppByPid(p.pid);
    this.os.device.dropOwner(this.os.rootSystem(), p.pid);
  }
  renderChildren() {
    const box = this.win._childBox;
    box.innerHTML = '';
    const h = el('div', 'lbl'); h.style.cssText = 'margin-bottom:8px;font-weight:bold;'; h.textContent = '直属子系统拨付（在总预算内竞争）';
    box.appendChild(h);
    const children = Array.from(this.os.root.procs.values()).filter(p => p.kind === 'child' && p.childInst && p.childInst.state !== 'stopped');
    if (!children.length) { const e = el('div', 'lbl'); e.textContent = '暂无子系统'; box.appendChild(e); return; }
    for (const p of children) {
      const c = p.childInst;
      const row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;';
      const name = el('span'); name.style.cssText = 'font-size:12.5px;min-width:90px;'; name.textContent = c.name + '（' + (c.paused ? '暂停' : '运行') + '）';
      const grant = el('input', 'field');
      grant.dataset.testid = 'tasks-grant';
      grant.dataset.targetSystemId = c.id;
      grant.type = 'number'; grant.step = '5000';
      grant.value = String(p.grant || this.os.root.cfg.grantCap);
      grant.style.width = '90px';
      grant.addEventListener('keydown', e => e.stopPropagation());
      grant.addEventListener('change', () => { const v = parseInt(grant.value, 10); if (v > 0) p.grant = v; });
      const gl = el('span', 'lbl'); gl.textContent = '拨付/步';
      const pause = el('button', 'btn small');
      pause.dataset.testid = c.paused ? 'system-resume' : 'system-pause';
      pause.dataset.targetSystemId = c.id;
      pause.textContent = c.paused ? '继续' : '暂停';
      pause.onclick = () => { c.paused = !c.paused; this.os.emit('change', { kind: 'tree' }); this.render(); };
      row.append(name, grant, gl, pause);
      box.appendChild(row);
    }
  }
  renderBrowser() {
    const box = this.win._browserBox;
    box.innerHTML = '';
    const h = el('div', 'lbl'); h.style.cssText = 'margin-bottom:6px;font-weight:bold;'; h.textContent = '浏览器网页视图（Chromium 执行，不计入自定义指令）';
    box.appendChild(h);
    const tabs = this.os.apps.browser ? this.os.apps.browser.tabsInfo() : [];
    if (!tabs.length) { const e = el('div', 'lbl'); e.textContent = '无网页视图'; box.appendChild(e); return; }
    for (const t of tabs) {
      const row = el('div', 'lbl');
      row.style.cssText = 'padding:3px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      row.textContent = '[' + t.loadState + '] ' + t.url;
      box.appendChild(row);
    }
  }
}

module.exports = { TasksApp };
