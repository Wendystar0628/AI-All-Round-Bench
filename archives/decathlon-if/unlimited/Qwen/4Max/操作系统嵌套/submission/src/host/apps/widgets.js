'use strict';
// 根系统小组件：时钟日历、倒计时与秒表、便笺、剪贴板历史、通知中心、快捷设置。
const { el, iconEl } = require('../desktop.js');

class WidgetsApp {
  constructor(os) {
    this.os = os;
    this.panel = null;
    this.notifPanel = null;
    this.timer = { total: 5, remain: 5, running: false };
    this.stopwatch = { elapsed: 0, running: false };
    this.calOffset = 0;
    os.on('tick', () => this.onTick());
  }
  reset() {
    this.closePanel(); this.closeNotif();
    this.timer = { total: 5, remain: 5, running: false };
    this.stopwatch = { elapsed: 0, running: false };
    this.calOffset = 0;
  }
  open() { this.togglePanel(); }
  onTick() {
    const dt = 1 / 30;
    if (this.timer.running) {
      this.timer.remain -= dt;
      if (this.timer.remain <= 0) {
        this.timer.remain = 0; this.timer.running = false;
        this.os.notifyRoot('倒计时', '倒计时 ' + this.timer.total + ' 秒已结束');
      }
      this.updateTimerDisplay();
    }
    if (this.stopwatch.running) { this.stopwatch.elapsed += dt; this.updateStopwatchDisplay(); }
    this.updateClock();
  }
  togglePanel() {
    if (this.panel) { this.closePanel(); return; }
    this.closeNotif();
    const p = el('div', 'widgets-panel');
    p.dataset.testid = 'widgets-panel';
    p.dataset.systemId = 'outer';
    this.panel = p;
    this.buildPanel();
    this.os.desktop.desktopEl.appendChild(p);
  }
  closePanel() { if (this.panel) { this.panel.remove(); this.panel = null; } }
  buildPanel() {
    const p = this.panel;
    p.innerHTML = '';
    p.appendChild(this.clockCard());
    p.appendChild(this.timerCard());
    p.appendChild(this.stopwatchCard());
    p.appendChild(this.noteCard());
    p.appendChild(this.clipboardCard());
    p.appendChild(this.quickCard());
  }
  card(title, icon) {
    const c = el('div', 'widget-card');
    const h = el('h4');
    h.appendChild(iconEl(icon, 15, '#f5b942'));
    h.appendChild(document.createTextNode(title));
    c.appendChild(h);
    return c;
  }
  clockCard() {
    const c = this.card('时钟与日历', 'clock');
    const time = el('div', 'w-clock-time'); time.dataset.testid = 'widget-clock';
    const date = el('div', 'w-clock-date');
    c.append(time, date);
    this._clockTime = time; this._clockDate = date;
    const calHead = el('div', 'w-cal-head');
    const prev = el('button', 'btn small'); prev.textContent = '‹'; prev.setAttribute('aria-label', '上个月');
    const next = el('button', 'btn small'); next.textContent = '›'; next.setAttribute('aria-label', '下个月');
    next.dataset.testid = 'widget-cal-next';
    const label = el('span', 'lbl');
    prev.onclick = () => { this.calOffset--; this.renderCal(); };
    next.onclick = () => { this.calOffset++; this.renderCal(); };
    calHead.append(prev, label, next);
    const grid = el('div', 'w-cal-grid');
    c.append(calHead, grid);
    this._calLabel = label; this._calGrid = grid;
    this.updateClock(); this.renderCal();
    return c;
  }
  updateClock() {
    if (!this._clockTime) return;
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    this._clockTime.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    this._clockDate.textContent = d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · 星期' + week;
  }
  renderCal() {
    if (!this._calGrid) return;
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth() + this.calOffset;
    const base = new Date(y, m, 1);
    const yy = base.getFullYear(), mm = base.getMonth();
    this._calLabel.textContent = yy + ' 年 ' + (mm + 1) + ' 月';
    const grid = this._calGrid;
    grid.innerHTML = '';
    for (const d of ['日', '一', '二', '三', '四', '五', '六']) {
      const dow = el('div', 'dow'); dow.textContent = d; grid.appendChild(dow);
    }
    const firstDow = new Date(yy, mm, 1).getDay();
    const days = new Date(yy, mm + 1, 0).getDate();
    const prevDays = new Date(yy, mm, 0).getDate();
    const today = new Date();
    for (let i = 0; i < firstDow; i++) {
      const d = el('div', 'day other'); d.textContent = prevDays - firstDow + 1 + i; grid.appendChild(d);
    }
    for (let d = 1; d <= days; d++) {
      const cell = el('div', 'day');
      cell.textContent = d;
      if (d === today.getDate() && mm === today.getMonth() && yy === today.getFullYear()) cell.classList.add('today');
      grid.appendChild(cell);
    }
    const total = firstDow + days;
    const tail = (7 - (total % 7)) % 7;
    for (let i = 1; i <= tail; i++) { const d = el('div', 'day other'); d.textContent = i; grid.appendChild(d); }
  }
  timerCard() {
    const c = this.card('倒计时', 'clock');
    const disp = el('div', 'w-timer-display'); disp.dataset.testid = 'widget-timer-display';
    c.appendChild(disp);
    this._timerDisp = disp;
    const row = el('div', 'w-timer-row');
    const inp = el('input', 'field');
    inp.dataset.testid = 'widget-timer-input';
    inp.type = 'number'; inp.min = '1'; inp.value = String(this.timer.total);
    inp.style.width = '70px';
    inp.addEventListener('keydown', e => e.stopPropagation());
    inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (v > 0) { this.timer.total = v; if (!this.timer.running) this.timer.remain = v; this.updateTimerDisplay(); } });
    const start = el('button', 'btn small primary'); start.textContent = '开始'; start.dataset.testid = 'widget-timer-start';
    const pause = el('button', 'btn small'); pause.textContent = '暂停'; pause.dataset.testid = 'widget-timer-pause';
    const reset = el('button', 'btn small'); reset.textContent = '重置'; reset.dataset.testid = 'widget-timer-reset';
    start.onclick = () => { if (this.timer.remain <= 0) this.timer.remain = this.timer.total; this.timer.running = true; this.updateTimerDisplay(); };
    pause.onclick = () => { this.timer.running = false; this.updateTimerDisplay(); };
    reset.onclick = () => { this.timer.running = false; this.timer.remain = this.timer.total; this.updateTimerDisplay(); };
    row.append(inp, start, pause, reset);
    c.appendChild(row);
    this.updateTimerDisplay();
    return c;
  }
  updateTimerDisplay() {
    if (!this._timerDisp) return;
    const r = Math.max(0, this.timer.remain);
    const s = Math.ceil(r);
    this._timerDisp.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    this._timerDisp.style.color = this.timer.running ? 'var(--accent2)' : 'var(--fg)';
  }
  stopwatchCard() {
    const c = this.card('秒表', 'clock');
    const disp = el('div', 'w-timer-display'); disp.dataset.testid = 'widget-stopwatch-display';
    c.appendChild(disp);
    this._swDisp = disp;
    const row = el('div', 'w-timer-row');
    const start = el('button', 'btn small primary'); start.textContent = '开始'; start.dataset.testid = 'widget-stopwatch-start';
    const pause = el('button', 'btn small'); pause.textContent = '暂停'; pause.dataset.testid = 'widget-stopwatch-pause';
    const reset = el('button', 'btn small'); reset.textContent = '重置'; reset.dataset.testid = 'widget-stopwatch-reset';
    start.onclick = () => { this.stopwatch.running = true; };
    pause.onclick = () => { this.stopwatch.running = false; };
    reset.onclick = () => { this.stopwatch.running = false; this.stopwatch.elapsed = 0; this.updateStopwatchDisplay(); };
    row.append(start, pause, reset);
    c.appendChild(row);
    this.updateStopwatchDisplay();
    return c;
  }
  updateStopwatchDisplay() {
    if (!this._swDisp) return;
    const e = this.stopwatch.elapsed;
    const m = Math.floor(e / 60), s = Math.floor(e % 60), cs = Math.floor((e * 100) % 100);
    this._swDisp.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
  }
  noteCard() {
    const c = this.card('便笺', 'note');
    c.classList.add('w-note');
    const ta = el('textarea');
    ta.dataset.testid = 'widget-note-text';
    const f = this.os.rootFS['/Documents/便笺.txt'];
    ta.value = f ? f.content : '';
    ta.addEventListener('keydown', e => e.stopPropagation());
    const save = el('button', 'btn small primary'); save.textContent = '保存便笺'; save.dataset.testid = 'widget-note-save';
    save.style.marginTop = '6px';
    save.onclick = () => {
      this.os.rootEnsureDir('/Documents');
      this.os.rootFS['/Documents/便笺.txt'] = { dir: false, content: ta.value };
      this.os.onRootFSChanged();
      this.os.notifyRoot('便笺', '便笺已保存到 /Documents/便笺.txt');
    };
    c.append(ta, save);
    return c;
  }
  clipboardCard() {
    const c = this.card('剪贴板历史', 'clipboard');
    const list = el('div');
    list.dataset.testid = 'widget-clipboard-list';
    list.style.cssText = 'max-height:120px;overflow:auto;';
    c.appendChild(list);
    this._clipList = list;
    this.renderClipboard();
    return c;
  }
  renderClipboard() {
    if (!this._clipList) return;
    const list = this._clipList;
    list.innerHTML = '';
    const hist = this.os.clipboardHistory || [];
    if (!hist.length) { list.innerHTML = '<div class="lbl" style="padding:6px;">暂无复制记录</div>'; return; }
    for (const h of hist.slice(0, 12)) {
      const item = el('div', 'w-clip-item');
      item.textContent = h.text.replace(/\n/g, ' ⏎ ');
      item.title = h.text;
      item.onclick = () => {
        this.os.clipboardText = h.text;
        try { navigator.clipboard.writeText(h.text); } catch (e) { }
        this.os.notifyRoot('剪贴板', '已重新复制');
      };
      list.appendChild(item);
    }
  }
  quickCard() {
    const c = this.card('快捷设置', 'settings-sliders');
    const mkRow = (label) => { const r = el('div'); r.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;'; const l = el('span', 'lbl'); l.textContent = label; r.appendChild(l); return r; };
    // 免打扰
    const dndRow = mkRow('免打扰');
    const dnd = el('button', 'btn small'); dnd.dataset.testid = 'widget-dnd';
    const syncDnd = () => { dnd.textContent = this.os.dnd ? '已开启' : '已关闭'; dnd.classList.toggle('primary', !!this.os.dnd); };
    dnd.onclick = () => { this.os.dnd = !this.os.dnd; syncDnd(); this.os.apps.settings.syncQuick && this.os.apps.settings.syncQuick(); };
    syncDnd();
    dndRow.appendChild(dnd);
    c.appendChild(dndRow);
    // 强调色
    const accRow = mkRow('强调色');
    const accWrap = el('div'); accWrap.style.cssText = 'display:flex;gap:5px;';
    for (const col of ['#8b5cf6', '#f5b942', '#5cc8ff', '#7dd88f', '#ff8a94']) {
      const dot = el('button', 'accent-dot');
      dot.style.cssText = 'width:20px;height:20px;background:' + col + ';';
      dot.dataset.testid = 'widget-accent';
      dot.dataset.value = col;
      dot.onclick = () => { this.os.settings.accent = col; this.os.persistSettings(); this.os.desktop.applySettings(); this.os.apps.settings.syncQuick && this.os.apps.settings.syncQuick(); };
      accWrap.appendChild(dot);
    }
    accRow.appendChild(accWrap);
    c.appendChild(accRow);
    // 缩放
    const scaleRow = mkRow('界面缩放');
    const scaleWrap = el('div'); scaleWrap.style.cssText = 'display:flex;gap:5px;';
    for (const s of [1, 1.25, 1.5]) {
      const b = el('button', 'btn small'); b.textContent = s + '×';
      b.dataset.testid = 'widget-scale'; b.dataset.value = String(s);
      b.onclick = () => { this.os.settings.scale = s; this.os.persistSettings(); this.os.desktop.applySettings(); };
      scaleWrap.appendChild(b);
    }
    scaleRow.appendChild(scaleWrap);
    c.appendChild(scaleRow);
    return c;
  }
  // ---------- 通知中心 ----------
  toggleNotifications() {
    if (this.notifPanel) { this.closeNotif(); return; }
    this.closePanel();
    const p = el('div', 'widgets-panel');
    p.dataset.testid = 'widget-notifications';
    p.dataset.systemId = 'outer';
    p.style.width = '320px';
    this.notifPanel = p;
    const head = el('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;';
    const h = el('h4'); h.style.cssText = 'font-size:13px;color:var(--accent2);'; h.textContent = '通知中心';
    const dnd = el('button', 'btn small'); dnd.dataset.testid = 'notif-dnd';
    const syncDnd = () => { dnd.textContent = this.os.dnd ? '免打扰:开' : '免打扰:关'; };
    dnd.onclick = () => { this.os.dnd = !this.os.dnd; syncDnd(); };
    syncDnd();
    head.append(h, dnd);
    p.appendChild(head);
    const list = el('div');
    list.style.cssText = 'overflow:auto;flex:1;';
    const ns = this.os.notifications;
    if (!ns.length) list.innerHTML = '<div class="lbl" style="padding:10px;">暂无通知</div>';
    for (const n of ns.slice(0, 40)) {
      const item = el('div', 'w-notif-item');
      const t = el('div', 'nt'); t.textContent = n.title;
      const b = el('div', 'nb'); b.textContent = n.body;
      const s = el('div', 'ns'); s.textContent = n.systemName + ' · ' + new Date(n.time).toLocaleTimeString('zh-CN');
      item.append(t, b, s);
      list.appendChild(item);
    }
    p.appendChild(list);
    this.os.desktop.desktopEl.appendChild(p);
    this.os.desktop.notifDot.classList.add('hidden');
  }
  closeNotif() { if (this.notifPanel) { this.notifPanel.remove(); this.notifPanel = null; } }
}

module.exports = { WidgetsApp };
