/* 根系统应用：系统窗口（显示子系统桌面）与任务管理器。*/
(function (G) {
'use strict';
const { h, ico, btn, fmtNum, fmtSize, extOf } = G.NOSDom;
const NS = G.NS;
const STATE_TXT = { running: '运行中', paused: '已暂停', starting: '启动中', error: '内核错误', closed: '已关闭' };
const STATE_CLS = { running: 'run', paused: 'susp', starting: 'wait', error: 'err', closed: 'done' };

// ---------------------------------------------------------------- 系统窗口：把子系统桌面完整显示在窗口里
class SysViewApp {
  constructor(desk, win, opts) { this.desk = desk; this.win = win; this.sys = opts.sys; this.root = desk.root; this.last = ''; }
  get rec() { return this.root.kids.get(this.sys); }
  mount(body) {
    const { desk } = this; body.classList.add('col'); const sys = this.sys;
    this.chip = h('span', { class: 'tag', tid: 'system-chip', aria: '系统 ' + sys, text: sys, style: 'background:var(--acc);color:#fff;font-weight:700' });
    this.stateTag = h('span', { class: 'tag', tid: 'system-state', aria: '运行状态' });
    const tid = (t, lb, icon, fn, extra) => btn(extra && extra.label || '', fn, { tid: t, aria: lb, icon, title: lb, attrs: { 'data-target-system-id': sys, 'data-system-id': 'outer' } });
    this.bPause = tid('system-pause', '暂停子树', 'pause', () => this.ctl('pause')); this.bResume = tid('system-resume', '继续子树', 'play', () => this.ctl('resume'));
    this.bStep = tid('system-step', '单步（一个逻辑步 ≈ 16.7ms）', 'step', () => this.ctl('step')); this.bRestart = tid('system-restart', '重启该子系统（重新载入内核）', 'reload', () => this.ctl('restart'));
    this.bSnap = tid('system-snapshot', '为该子树创建快照', 'snap', () => { const r = this.root.ctl(sys, 'snapshot'); if (r && r.err) desk.notify('快照失败', r.err, 'err'); else desk.notify('快照已保存', String(r), 'ok'); this.root.fsChanged(); });
    this.rate = h('input', { class: 'in', style: 'width:54px', tid: 'system-rate', aria: '时间速率', value: '1', title: '虚拟时间速率（不增加执行预算）', 'd-target-system-id': sys, onchange: () => this.ctl('rate', parseFloat(this.rate.value)) });
    this.dcpath = h('span', { class: 'dim mono', style: 'font-size:11px;margin-left:6px' });
    const tb = h('div', { class: 'toolbar', tid: 'system-toolbar', 'd-system-id': 'outer' }, this.chip, this.stateTag, h('span', { class: 'sp' }), this.bPause, this.bResume, this.bStep, h('span', { class: 'dim', text: '速率' }), this.rate, this.bRestart, this.bSnap,
      btn('', () => this.win.minimize(), { tid: 'system-return', aria: '返回父桌面（最小化本窗口）', icon: 'back', title: '返回父桌面' }));
    this.screenWrap = h('div', { class: 'grow', style: 'position:relative;overflow:hidden;background:#05070f' }); this.screen = h('div', { style: 'position:absolute;inset:0', tid: 'system-screen', 'd-system-id': this.sys });
    this.screen.appendChild(desk.display.mountFrame(sys));
    this.ovl = h('div', { class: 'sysv-ovl' }); this.screenWrap.append(this.screen, this.ovl); body.append(tb, this.screenWrap);
    this.hookPointer(); this.ro = new ResizeObserver(() => this.sendScreen()); this.ro.observe(this.screenWrap);
    this.timer = setInterval(() => this.refresh(), 250); this.refresh(); this.screenSent = 0;
  }
  destroy() { clearInterval(this.timer); if (this.ro) this.ro.disconnect(); }
  canClose() { if (!this.rec) return Promise.resolve(true); return new Promise((res) => { const dlg = h('div', { class: 'ctxmenu', style: 'position:absolute;left:50%;top:30%;transform:translateX(-50%);width:420px;padding:16px;z-index:60', tid: 'system-close-confirm', aria: '关闭系统窗口', 'd-target-system-id': this.sys }, h('b', { text: '关闭 ' + this.sys + ' 的系统窗口' }), h('div', { style: 'margin:10px 0', text: '是否同时停止它的整棵子树（包括所有后代系统）？选「仅关闭窗口」时，系统继续在后台运行，可以从任务管理器重新打开窗口。' }), h('div', { class: 'row gap', style: 'justify-content:flex-end' }, btn('停止整棵子树并关闭', () => { dlg.remove(); this.root.ctl(this.sys, 'close'); this.root.fsChanged(); res(true); }, { cls: 'd', tid: 'system-close-stop', attrs: { 'data-target-system-id': this.sys } }), btn('仅关闭窗口', () => { dlg.remove(); res(true); }, { tid: 'system-close-window', attrs: { 'data-target-system-id': this.sys } }), btn('取消', () => { dlg.remove(); res(false); }, { tid: 'system-close-cancel' }))); this.win.body.appendChild(dlg); }); }
  ctl(op, arg) { const r = this.root.ctl(this.sys, op, arg); if (r && r.err) this.desk.notify('操作失败', r.err, 'err'); this.root.fsChanged(); this.refresh(); return r; }
  coords(e) { const r = this.screen.getBoundingClientRect(); const sx = r.width / this.screen.clientWidth || 1, sy = r.height / this.screen.clientHeight || 1; return { x: (e.clientX - r.left) / sx, y: (e.clientY - r.top) / sy }; }
  hookPointer() {
    const s = this.screen; const send = (ev, co) => { const rec = this.rec; if (!rec || rec.paused || rec.state === 'error') return; this.root.pushInput(this.sys, 'wm', { t: 'in', ev }, co); };
    const track = () => { if (this.tracking) return; this.tracking = true; const mv = (ev) => { const c = this.coords(ev); send({ k: 'move', x: c.x, y: c.y, btn: ev.buttons }, 'move'); }; const up = (ev) => { const c = this.coords(ev); send({ k: 'up', x: c.x, y: c.y, btn: ev.button }); this.tracking = false; window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); }; window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); };
    s.addEventListener('pointerdown', (e) => { if (e.target.closest('input,textarea')) { const c = this.coords(e); send({ k: 'down', x: c.x, y: c.y, btn: e.button, ctrl: e.ctrlKey, shift: e.shiftKey }); return; } e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch (x) { } const c = this.coords(e); send({ k: 'down', x: c.x, y: c.y, btn: e.button, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey }); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); track(); });
    s.addEventListener('pointermove', (e) => { if (this.tracking) return; const c = this.coords(e); send({ k: 'move', x: c.x, y: c.y, btn: e.buttons }, 'move'); });
    s.addEventListener('pointerleave', (e) => { if (!(e.buttons & 1)) send({ k: 'leave' }); });
    s.addEventListener('wheel', (e) => { const c = this.coords(e); send({ k: 'wheel', x: c.x, y: c.y, dx: e.deltaX, dy: e.deltaY }, 'wheel'); }, { passive: true });
    s.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  sendScreen() { const w = Math.round(this.screen.clientWidth), hh = Math.round(this.screen.clientHeight); if (w < 40 || hh < 40) return; const key = w + 'x' + hh; if (key === this.lastScr) return; this.lastScr = key; this.root.pushInput(this.sys, 'wm', { t: 'in', ev: { k: 'screen', w, h: hh } }); this.screenSent = performance.now(); }
  onKey(e, dn) {
    const rec = this.rec; if (!rec || rec.paused || rec.state !== 'running') return false;
    const nav = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter', ' ', 'Backspace', 'Delete', 'Escape', 'F2', 'Home', 'End', 'PageUp', 'PageDown'];
    if (nav.includes(e.key) || (e.ctrlKey && e.key.length === 1)) e.preventDefault();
    this.root.pushInput(this.sys, 'wm', { t: 'in', ev: { k: 'key', key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, dn } }); return true;
  }
  refresh() {
    const rec = this.rec; const dev = NS.devs.get(this.sys);
    if (!rec) { this.ovl.className = 'sysv-ovl show'; this.ovl.textContent = '该子系统已关闭'; this.stateTag.textContent = '已关闭'; this.stateTag.className = 'tag done'; return; }
    const st = rec.state; this.stateTag.textContent = (STATE_TXT[st] || st) + (rec.paused && st !== 'paused' ? '' : ''); this.stateTag.className = 'tag ' + (STATE_CLS[st] || '');
    this.bPause.style.display = rec.paused ? 'none' : ''; this.bResume.style.display = rec.paused ? '' : 'none'; this.bStep.disabled = !rec.paused;
    if (document.activeElement !== this.rate) this.rate.value = String(+rec.rate.toFixed(2));
    const title = '系统 ' + this.sys + ' · ' + rec.name + ' · 第 1 层'; if (this.win.title !== title) this.win.setTitle(title);
    if (st === 'error') { this.ovl.className = 'sysv-ovl show err'; this.ovl.textContent = ''; this.ovl.append(h('div', { style: 'font-size:18px;font-weight:700', text: '内核错误 · 子系统已停止' }), h('div', { class: 'mono', tid: 'kernel-error', aria: '内核错误', 'd-system-id': 'outer', 'd-target-system-id': this.sys, style: 'max-width:90%;word-break:break-all;font-size:12px', text: rec.kerr || '' }), h('div', { class: 'dim', text: '父系统和兄弟系统照常运行；改回内核源文件后点击「重启」即可恢复' }), btn('重启该子系统', () => this.ctl('restart'), { cls: 'p', tid: 'system-restart', aria: '重启', attrs: { 'data-target-system-id': this.sys } })); }
    else if (rec.paused) { this.ovl.className = 'sysv-ovl show'; this.ovl.style.background = 'rgba(10,14,30,.35)'; this.ovl.style.pointerEvents = 'none'; const t = '已暂停 · 整棵子树停止推进（祖先与兄弟照常运行）'; if (this.ovl.textContent !== t) this.ovl.textContent = t; }
    else if (st === 'starting') { this.ovl.className = 'sysv-ovl show'; this.ovl.style.pointerEvents = 'none'; if (this.ovl.textContent !== '内核启动中（正在编译/载入）…') this.ovl.textContent = '内核启动中（正在编译/载入）…'; }
    else { this.ovl.className = 'sysv-ovl'; this.ovl.style.background = ''; this.ovl.style.pointerEvents = ''; }
    if (this.lastScr == null || performance.now() - this.screenSent > 1500) { if (st === 'running') { this.lastScr = null; this.sendScreen(); } }
  }
}

// ---------------------------------------------------------------- 任务管理器
class TasksApp {
  constructor(desk, win) { this.desk = desk; this.win = win; this.root = desk.root; this.tab = 'proc'; }
  mount(body) {
    body.classList.add('col'); this.body = body;
    this.tabs = h('div', { class: 'tabs' }); this.main = h('div', { class: 'grow scroll', style: 'padding:10px' });
    body.append(this.tabs, this.main); this.renderTabs(); this.render(); this.timer = setInterval(() => { if (!this.main.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') this.render(); }, 500);
  }
  destroy() { clearInterval(this.timer); }
  renderTabs() {
    this.tabs.textContent = ''; for (const [k, t] of [['proc', '进程'], ['sys', '子系统与快照'], ['res', '预算与配额']]) this.tabs.appendChild(h('button', { class: 'tab' + (this.tab === k ? ' on' : ''), tid: 'tasks-tab-' + k, aria: t, onclick: () => { this.tab = k; this.renderTabs(); this.render(); } }, t));
  }
  render() { this.main.textContent = ''; if (this.tab === 'proc') this.renderProc(); else if (this.tab === 'sys') this.renderSys(); else this.renderRes(); }
  kernelSplit(p) { // 区分子系统内核自身与其内部工作
    if (!p.vm) return null; const gi = p.vm.code.gn.indexOf('ptotal'); const inner = gi >= 0 ? p.vm.globals[gi] || 0 : 0; return { inner, self: Math.max(0, p.vm.used - inner) };
  }
  renderProc() {
    const root = this.root, desk = this.desk; const rows = [];
    for (const w of desk.windows) rows.push({ kind: '应用', name: w.title, state: w.suspended ? 'susp' : (w.minimized ? 'wait' : 'run'), stateTxt: w.suspended ? '挂起' : (w.minimized ? '最小化（仍在运行）' : '运行'), used: w.app && w.app.work || 0, step: 0, mem: w.app && w.app.mem ? w.app.mem() : 0, app: w });
    const lp = root.listProcs();
    for (const p of lp) { const split = p.kind === 'host' ? this.kernelSplit(root.procs.get(p.pid)) : null; rows.push({ kind: p.kind === 'host' ? '子系统承载' : '程序', name: p.name, state: p.dead ? 'done' : (p.err ? 'err' : (p.state.startsWith('wait') ? 'wait' : p.state === 'ready' ? 'run' : p.state)), stateTxt: p.dead ? (p.err ? '异常结束' : '已结束') : p.state, used: p.used, step: p.tused, mem: p.mem, rem: p.rem, err: p.err, cap: p.cap, p, split }); }
    const nweb = desk.windows.filter((w) => w.appId === 'browser').reduce((a, w) => a + (w.app.tabCount ? w.app.tabCount() : 0), 0);
    if (nweb) rows.push({ kind: '网页视图', name: '浏览器网页视图 × ' + nweb + '（Chromium 渲染进程）', state: 'run', stateTxt: '运行', used: 0, note: '不计入自定义指令读数' });
    const tbl = h('table', { class: 'tbl', tid: 'tasks-table', 'd-system-id': 'outer' }, h('thead', null, h('tr', null, ['PID', '名称', '类型', '状态', '累计工作量', '本步用量', '内核自身 / 内部工作', '剩余工作', '内存', '额度/步', '错误/输出', '操作'].map((x) => h('th', { text: x })))));
    const tb = h('tbody'); tbl.appendChild(tb);
    for (const r of rows) {
      const p = r.p; const tr = h('tr', { tid: 'tasks-row', 'd-pid': p ? p.pid : '', 'd-system-id': 'outer' });
      const acts = h('td', { style: 'overflow:visible' });
      if (r.app) { acts.append(btn(r.app.suspended ? '继续' : '挂起', () => { r.app.suspended = !r.app.suspended; r.app.el.style.filter = r.app.suspended ? 'grayscale(.7) opacity(.7)' : ''; r.app.el.style.pointerEvents = r.app.suspended ? 'none' : ''; this.render(); }, { tid: r.app.suspended ? 'task-resume' : 'task-suspend', aria: '挂起/继续' }), ' ', btn('结束', () => r.app.close(), { cls: 'd', tid: 'task-kill', aria: '结束' })); }
      else if (p && !p.dead) {
        if (p.kind !== 'host') { acts.append(btn(p.state === 'susp' ? '继续' : '挂起', () => { const q = root.procs.get(p.pid); if (q) { q.state = q.state === 'susp' ? 'ready' : 'susp'; } this.render(); }, { tid: p.state === 'susp' ? 'task-resume' : 'task-suspend' }), ' ', btn('结束', () => { root.killProc(p.pid); this.render(); }, { cls: 'd', tid: 'task-kill' }), ' '); const ci = h('input', { class: 'in', style: 'width:64px', tid: 'task-cap', aria: '进程额度', title: '每逻辑步可用指令上限（0=不限）', value: String(p.cap || 0), onchange: () => { const q = root.procs.get(p.pid); if (q) q.cap = Math.max(0, parseInt(ci.value, 10) || 0); } }); acts.append(ci); }
        else acts.append(h('span', { class: 'dim', text: '在「子系统」页管理' }));
      }
      tr.append(h('td', { class: 'mono', text: p ? p.pid : '' }), h('td', { text: r.name, title: r.name }), h('td', { text: r.kind }), h('td', null, h('span', { class: 'tag ' + (r.state === 'run' ? 'run' : r.state === 'wait' ? 'wait' : r.state === 'susp' ? 'susp' : r.state === 'err' ? 'err' : 'done'), text: r.stateTxt })),
        h('td', { class: 'mono', text: r.note ? '—' : fmtNum(r.used) }), h('td', { class: 'mono', text: r.step != null ? fmtNum(r.step) : '' }), h('td', { class: 'mono', text: r.split ? fmtNum(r.split.self) + ' / ' + fmtNum(r.split.inner) : '' }), h('td', { class: 'mono', text: r.rem ? fmtNum(r.rem) : '—' }), h('td', { class: 'mono', text: r.mem ? fmtSize(r.mem) : '' }),
        h('td', { class: 'mono', text: r.cap ? fmtNum(r.cap) : '' }), h('td', { style: 'color:#b91c1c;max-width:260px', title: (r.err || '') + ((p && p.out && p.out.length) ? '\n' + p.out.slice(-6).join('\n') : ''), text: r.note || r.err || (p && p.out && p.out.length ? p.out[p.out.length - 1] : '') }), acts);
      tb.appendChild(tr);
    }
    const sm = this.summary(); this.main.append(sm, h('div', { style: 'height:8px' }), tbl);
    if (!rows.length) this.main.appendChild(h('div', { class: 'dim', style: 'padding:30px;text-align:center', text: '没有进程' }));
  }
  summary() {
    const r = this.root; const k = r.kernelStats(); const pct = Math.min(100, Math.round(100 * k.spent / r.budget));
    return h('div', { class: 'row gap', style: 'flex-wrap:wrap' },
      h('div', { class: 'card', style: 'min-width:230px' }, h('div', { class: 'dim', text: '本系统总预算（每逻辑步，单位：指令）' }), h('div', { class: 'row gap', style: 'margin-top:4px' }, h('input', { class: 'in mono', style: 'width:110px', tid: 'tasks-budget', aria: '总预算', 'd-system-id': 'outer', value: String(r.budget), onchange: (e) => { r.setBudget(parseInt(e.target.value, 10) || r.budget); this.render(); } }), h('span', { class: 'dim', text: '本步已用 ' + fmtNum(k.spent) + '（' + pct + '%）' })),
        h('div', { style: 'height:6px;border-radius:3px;background:#e4e8f3;margin-top:6px;overflow:hidden' }, h('div', { style: 'height:100%;width:' + pct + '%;background:var(--acc)' }))),
      h('div', { class: 'card' }, h('div', { class: 'dim', text: '子系统承载累计' }), h('div', { class: 'mono', style: 'font-size:16px;margin-top:4px', text: fmtNum(k.hosted) + ' 指令' })),
      h('div', { class: 'card' }, h('div', { class: 'dim', text: '时间推进' }), h('div', { class: 'mono', style: 'font-size:16px;margin-top:4px', text: (r.clock / 1000).toFixed(1) + ' s · 步 ' + r.stepCount })));
  }
  renderSys() {
    const root = this.root, desk = this.desk;
    const head = h('div', { class: 'row gap', style: 'margin-bottom:10px' }, btn('新建子系统', () => this.newSys(), { cls: 'p', tid: 'system-new', aria: '新建子系统', icon: 'plus', attrs: { 'data-system-id': 'outer' } }), h('span', { class: 'dim', text: '子系统是父系统里的承载进程，由它的内核程序运行；可继续逐层创建（至少四层桌面）。' }));
    const tbl = h('table', { class: 'tbl', tid: 'systems-table' }, h('thead', null, h('tr', null, ['系统', '名称', '状态', '虚拟时间', '速率', '拨付上限/步', '承载消耗', '操作'].map((x) => h('th', { text: x })))));
    const tb = h('tbody'); tbl.appendChild(tb);
    for (const rec of root.kids.values()) {
      const p = rec.proc; const split = p ? this.kernelSplit(p) : null; const tr = h('tr', { tid: 'system-row', 'd-target-system-id': rec.id, 'd-system-id': 'outer' });
      const g = h('input', { class: 'in mono', style: 'width:84px', tid: 'tasks-grant', aria: '拨付上限 ' + rec.id, 'd-target-system-id': rec.id, 'd-system-id': 'outer', value: String(rec.grant), onchange: (e) => { root.ctl(rec.id, 'grant', parseInt(e.target.value, 10) || 0); } });
      const b = (t, lb, icon, fn, cls) => btn(t, fn, { tid: lb[0], aria: lb[1], icon, cls, attrs: { 'data-target-system-id': rec.id, 'data-system-id': 'outer' }, title: lb[1] });
      const acts = h('td', { style: 'overflow:visible' }, b('', ['system-open', '打开系统窗口'], 'monitor', () => this.openSys(rec.id)), ' ', rec.paused ? b('', ['system-resume', '继续'], 'play', () => { root.ctl(rec.id, 'resume'); this.render(); }) : b('', ['system-pause', '暂停'], 'pause', () => { root.ctl(rec.id, 'pause'); this.render(); }), ' ',
        b('', ['system-step', '单步'], 'step', () => { const r = root.ctl(rec.id, 'step'); if (r && r.err) desk.notify('单步', r.err, 'err'); }), ' ', b('', ['system-restart', '重启'], 'reload', () => { root.ctl(rec.id, 'restart'); this.render(); }), ' ',
        b('', ['kernel-open', '在编辑器打开内核源文件'], 'code', () => desk.open('editor', { path: '/System/Kernels/' + rec.id + '.kernel.ns', reuse: '/System/Kernels/' + rec.id + '.kernel.ns' })), ' ',
        b('', ['system-snapshot', '创建快照'], 'snap', () => { const r = root.ctl(rec.id, 'snapshot'); if (r && r.err) desk.notify('快照失败', r.err, 'err'); else desk.notify('快照已保存', String(r), 'ok'); root.fsChanged(); this.render(); }), ' ',
        b('', ['system-close', '关闭（停止整棵子树）'], 'close', () => { if (confirm('关闭 ' + rec.id + ' 将停止它的整棵子树，确定吗？')) { root.ctl(rec.id, 'close'); this.render(); } }, 'd'));
      const rate = h('input', { class: 'in', style: 'width:52px', tid: 'system-rate', aria: '时间速率', 'd-target-system-id': rec.id, value: String(+rec.rate.toFixed(2)), onchange: (e) => root.ctl(rec.id, 'rate', parseFloat(e.target.value)) });
      tr.append(h('td', { class: 'mono', text: rec.id }), h('td', { text: rec.name }), h('td', null, h('span', { class: 'tag ' + (STATE_CLS[rec.state] || ''), text: STATE_TXT[rec.state] || rec.state }), rec.state === 'error' ? h('div', { tid: 'kernel-error', aria: '内核错误', 'd-target-system-id': rec.id, 'd-system-id': 'outer', style: 'color:#b91c1c;font-size:11px;white-space:normal;max-width:240px', text: rec.kerr }) : null),
        h('td', { class: 'mono', text: (rec.clock / 1000).toFixed(1) + ' s' }), h('td', null, rate), h('td', null, g), h('td', { class: 'mono', text: split ? '内核 ' + fmtNum(split.self) + ' / 内部 ' + fmtNum(split.inner) : '' }), acts);
      tb.appendChild(tr);
    }
    this.main.append(head, tbl, this.treeCard()); if (!root.kids.size) this.main.appendChild(h('div', { class: 'dim', style: 'padding:24px;text-align:center', text: '还没有子系统。点击「新建子系统」创建第一个。' }));
    this.main.appendChild(this.snapPanel());
  }
  treeCard() { const root = this.root; const lines = []; const walk = (id, depth) => { const d = NS.devs.get(id); if (!d) return; const rec = root.kids.get(id); lines.push(h('div', { style: 'padding-left:' + depth * 18 + 'px;font-family:var(--mono);font-size:12px', tid: 'system-tree-node', 'd-target-system-id': id, text: (depth ? '└ ' : '') + id + '  ' + (d.name || '') + '  [' + (rec ? (STATE_TXT[rec.state] || rec.state) : (STATE_TXT[d.state] || d.state)) + ']  第 ' + depth + ' 层' })); for (const x of NS.devs.values()) if (x.parent === id) walk(x.id, depth + 1); }; walk('outer', 0); return h('div', { class: 'card', style: 'margin-top:12px', tid: 'system-tree', aria: '系统树' }, h('b', { text: '系统树（父子关系与归属）' }), h('div', { style: 'margin-top:6px' }, lines)); }
  snapPanel() {
    const root = this.root; const snaps = root.disk.list('/Snapshots').filter((e) => e.n.endsWith('.snap'));
    const box = h('div', { class: 'card', style: 'margin-top:14px' }, h('div', { class: 'row gap', style: 'margin-bottom:8px' }, h('b', { text: '快照（保存为本系统文件 /Snapshots）' }), h('span', { class: 'sp' }), btn('从本机导入快照', async () => { const r = await G.nosHost.openFile(); if (r.ok) { root.disk.put('/Snapshots/' + r.name, r.data, Date.now()); root.fsChanged(); this.render(); this.desk.notify('已导入快照', r.name, 'ok'); } }, { icon: 'upload', tid: 'snapshot-import' })));
    if (!snaps.length) box.appendChild(h('div', { class: 'dim', text: '暂无快照。快照保存整棵子树在同一逻辑时点的全部运行状态，可恢复到原实例，也可分叉出独立的新子树。' }));
    for (const s of snaps) {
      const id = s.n.split('-').slice(0, 2).join('-');
      box.appendChild(h('div', { class: 'row gap', style: 'padding:4px 0;border-bottom:1px solid #edf0f7', tid: 'snapshot-item', 'd-file-path': '/Snapshots/' + s.n }, ico('snap', 16), h('span', { class: 'mono', text: s.n }), h('span', { class: 'dim', text: fmtSize(s.s) }), h('span', { class: 'sp' }),
        btn('恢复', () => { const r = root.ctl(id, 'restore', '/Snapshots/' + s.n); if (r && r.err) this.desk.notify('恢复失败', r.err, 'err'); else this.desk.notify('已恢复', id + ' 已回到快照时刻', 'ok'); }, { tid: 'snapshot-restore', attrs: { 'data-target-system-id': id } }),
        btn('分叉', () => { const r = root.ctl(id, 'fork', '/Snapshots/' + s.n); if (r && r.err) this.desk.notify('分叉失败', r.err, 'err'); else { this.desk.notify('已分叉', '新实例 ' + r, 'ok'); this.openSys(r); } this.render(); }, { tid: 'snapshot-fork', attrs: { 'data-target-system-id': id } }),
        btn('保存到本机', async () => { const r = await G.nosHost.saveAs(s.n, root.disk.get('/Snapshots/' + s.n)); if (r.ok) this.desk.notify('已保存到本机', r.path, 'ok'); }, { tid: 'snapshot-export' }), btn('', () => { root.disk.del('/Snapshots/' + s.n); root.fsChanged(); this.render(); }, { icon: 'trash', cls: 'd icon', aria: '删除快照' })));
    }
    return box;
  }
  renderRes() {
    const root = this.root; const du = root.disk.used; const tot = Array.from(NS.devs.values()).reduce((a, d) => a + d.disk.used, 0);
    this.main.append(h('div', { class: 'row gap', style: 'flex-wrap:wrap' },
      h('div', { class: 'card', style: 'min-width:260px' }, h('div', { class: 'dim', text: '内存配额（根系统整体，字节）' }), h('div', { class: 'row gap', style: 'margin-top:4px' }, h('input', { class: 'in mono', style: 'width:120px', tid: 'tasks-memory', aria: '内存配额', 'd-system-id': 'outer', value: String(root.kmemq), onchange: (e) => { root.kmemq = Math.max(1 << 20, parseInt(e.target.value, 10) || root.kmemq); } }), h('span', { class: 'dim', text: '子系统默认配额，逐级拨付' }))),
      h('div', { class: 'card', style: 'min-width:260px' }, h('div', { class: 'dim', text: '存储配额（字节）' }), h('div', { class: 'row gap', style: 'margin-top:4px' }, h('input', { class: 'in mono', style: 'width:120px', tid: 'tasks-storage', aria: '存储配额', 'd-system-id': 'outer', value: String(root.kstorq), onchange: (e) => { root.kstorq = Math.max(1 << 16, parseInt(e.target.value, 10) || root.kstorq); } }), h('span', { class: 'dim', text: '根系统已用 ' + fmtSize(du) + '，整棵树 ' + fmtSize(tot) }))),
      h('div', { class: 'card' }, h('div', { class: 'dim', text: '说明' }), h('div', { style: 'max-width:340px', text: '预算按“逻辑指令”计量：内核、程序、应用服务与子系统承载进程共同竞争本步总预算；调快时间速率、增加实例、投送视图都不会增加预算。宿主的实际绘制与 Chromium 网页执行不计入逻辑预算。' }))));
    const kids = Array.from(root.kids.values()); if (kids.length) { const t = h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['子系统', '内存配额', '存储配额', '存储已用(含后代)'].map((x) => h('th', { text: x }))))); const tb = h('tbody'); t.appendChild(tb);
      for (const k of kids) tb.appendChild(h('tr', null, h('td', { class: 'mono', text: k.id }), h('td', null, h('input', { class: 'in mono', style: 'width:110px', tid: 'tasks-memory', 'd-target-system-id': k.id, 'd-system-id': 'outer', aria: '内存配额 ' + k.id, value: String(k.memq), onchange: (e) => root.ctl(k.id, 'memq', parseInt(e.target.value, 10)) })), h('td', null, h('input', { class: 'in mono', style: 'width:110px', tid: 'tasks-storage', 'd-target-system-id': k.id, 'd-system-id': 'outer', aria: '存储配额 ' + k.id, value: String(k.storq), onchange: (e) => root.ctl(k.id, 'storq', parseInt(e.target.value, 10)) })), h('td', { class: 'mono', text: fmtSize(root.subUsed(k.id)) })));
      this.main.append(h('div', { style: 'height:12px' }), t); }
  }
  newSys() { const rec = this.root.newChild(); this.root.fsChanged(); this.openSys(rec.id); this.desk.notify('子系统已创建', rec.id + ' 正在启动', 'ok', true); this.render(); }
  openSys(id) { const ex = this.desk.windows.find((w) => w.appId === 'sysview' && w.app.sys === id); if (ex) { if (ex.minimized) ex.restore(); else this.desk.focus(ex); return; } const W = this.desk.size(); this.desk.open('sysview', { sys: id, w: W.w - 110, h: W.h - 44 - 6, x: 100, y: 2 }); }
}
G.NOSApps = G.NOSApps || { classes: {} };
G.NOSApps.classes.sysview = SysViewApp; G.NOSApps.classes.tasks = TasksApp;
})(window);
