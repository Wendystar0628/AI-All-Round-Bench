import { h, clear, icon, fmtTime, fmtDate, clamp, esc } from './ui.js';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export class WidgetsApp {
  constructor(os, win, wv, container) {
    this.os = os; this.win = win; this.wv = wv; this.system = os.systems.get(win.systemId);
    this.state = os.ensureWidgetState();
    this.el = h('div', { class: 'widgets-app' });
    container.appendChild(this.el);
    this._lastClock = '';
    this._lastStop = '';
    this._calendarKey = '';
    this._build();
    this.refreshAll();
  }
  _build() {
    this.el.innerHTML = '';
    const head = h('div', { class: 'widgets-head' });
    head.innerHTML = `<div><div class="eyebrow">ROOT DESKTOP · 小组件面板</div><h2>小组件</h2><p>时钟与日历、倒计时、便笺、剪贴板历史与通知中心</p></div>`;
    this.dndBtn = h('button', { class: 'ui-btn subtle', type: 'button', attrs: { 'aria-label': '切换免打扰' } });
    this.dndBtn.addEventListener('click', () => {
      this.os.updateSettings({ dnd: !this.os.settings.dnd });
      this.showDnd();
      this.os.rootView?.refreshTrayPanel();
    });
    head.appendChild(this.dndBtn);
    const grid = h('div', { class: 'widgets-grid' });
    // Clock & calendar
    const clockCard = h('section', { class: 'widget-card clock-card' });
    this.clockEl = h('div', { class: 'wclock-time', text: '00:00' });
    this.dateEl = h('div', { class: 'wclock-date' });
    const calHead = h('div', { class: 'wcal-head' });
    this.calLabel = h('b', { class: 'wcal-label' });
    const calBtns = h('div', { class: 'wcal-btns' });
    const prev = h('button', { class: 'mini-icon-btn', type: 'button', attrs: { 'aria-label': '上个月', title: '上个月' }, html: icon('chevron-left') });
    const next = h('button', { class: 'mini-icon-btn', type: 'button', attrs: { 'aria-label': '下个月', title: '下个月' }, html: icon('chevron-right') });
    prev.addEventListener('click', () => { this.state.calendar.offsetMonths -= 1; this.os.saveWidgetState(); this.renderCalendar(true); });
    next.addEventListener('click', () => { this.state.calendar.offsetMonths += 1; this.os.saveWidgetState(); this.renderCalendar(true); });
    calBtns.append(prev, next);
    calHead.append(this.calLabel, calBtns);
    this.calGridEl = h('div', { class: 'wcal-grid' });
    clockCard.append(this.clockEl, this.dateEl, calHead, this.calGridEl);
    grid.appendChild(clockCard);
    // Timer & stopwatch
    const timerCard = h('section', { class: 'widget-card timer-card' });
    timerCard.innerHTML = `<div class="widget-title"><span class="widget-title-ico amber">${icon('clock')}</span><div><b>倒计时</b><small>到时发送系统通知</small></div></div>`;
    this.timerDisplay = h('div', { class: 'timer-display', text: '00:05' });
    this.timerRing = h('div', { class: 'timer-ring' });
    this.timerRing.appendChild(this.timerDisplay);
    const timerRow = h('div', { class: 'timer-set-row' });
    this.timerInput = h('input', {
      class: 'timer-input', testid: 'widget-timer-input', type: 'number', min: 1, max: 86400, step: 1,
      value: 5, attrs: { 'aria-label': '倒计时秒数' },
    });
    const unit = h('span', { class: 'timer-unit', text: '秒' });
    this.timerInput.addEventListener('change', () => {
      const t = this.state.timer;
      if (!t.running) {
        const sec = clamp(Number(this.timerInput.value) || 0, 0, 86400);
        t.inputSec = sec; t.durationMs = sec * 1000; t.remainingMs = t.durationMs; t.expired = false;
        this.os.saveWidgetState(); this.refreshTimer(true);
      }
    });
    timerRow.append(this.timerInput, unit);
    const timerBtns = h('div', { class: 'timer-btns' });
    this.timerStartBtn = h('button', { class: 'ui-btn primary', testid: 'widget-timer-start', type: 'button', attrs: { 'aria-label': '开始倒计时' }, html: `${icon('play')}<span>开始</span>` });
    this.timerPauseBtn = h('button', { class: 'ui-btn subtle', testid: 'widget-timer-pause', type: 'button', attrs: { 'aria-label': '暂停倒计时' }, html: `${icon('pause')}<span>暂停</span>` });
    this.timerResetBtn = h('button', { class: 'ui-btn subtle', testid: 'widget-timer-reset', type: 'button', attrs: { 'aria-label': '重置倒计时' }, html: `${icon('restoreItem')}<span>重置</span>` });
    this.timerStartBtn.addEventListener('click', () => this.startTimer());
    this.timerPauseBtn.addEventListener('click', () => this.pauseTimer());
    this.timerResetBtn.addEventListener('click', () => this.resetTimer());
    timerBtns.append(this.timerStartBtn, this.timerPauseBtn, this.timerResetBtn);
    timerCard.append(this.timerRing, timerRow, timerBtns);
    // Stopwatch sub-section
    const sw = h('div', { class: 'stopwatch' });
    sw.innerHTML = `<div class="stopwatch-head"><span>秒表</span><b class="sw-display">00:00.00</b></div>`;
    this.swDisplay = sw.querySelector('.sw-display');
    const swBtns = h('div', { class: 'timer-btns' });
    this.swToggle = h('button', { class: 'ui-btn subtle', testid: 'widget-stopwatch-toggle', type: 'button', attrs: { 'aria-label': '开始或暂停秒表' }, html: `${icon('play')}<span>开始</span>` });
    const swReset = h('button', { class: 'ui-btn subtle', testid: 'widget-stopwatch-reset', type: 'button', attrs: { 'aria-label': '重置秒表' }, html: `${icon('restoreItem')}<span>复位</span>` });
    this.swToggle.addEventListener('click', () => this.toggleStopwatch());
    swReset.addEventListener('click', () => { this.state.stopwatch.running = false; this.state.stopwatch.elapsedMs = 0; this.os.saveWidgetState(); this.refreshStopwatch(true); });
    swBtns.append(this.swToggle, swReset);
    sw.appendChild(swBtns);
    timerCard.appendChild(sw);
    grid.appendChild(timerCard);
    // Notes
    const noteCard = h('section', { class: 'widget-card note-card' });
    noteCard.innerHTML = `<div class="widget-title"><span class="widget-title-ico violet">${icon('note')}</span><div><b>便笺</b><small>保存到根系统 /Documents/note.txt</small></div></div>`;
    this.noteArea = h('textarea', { class: 'note-area', testid: 'widget-note-text', rows: 5, placeholder: '记录想法、待办或今天要验证的项目…', attrs: { 'aria-label': '便笺内容' } });
    this.noteArea.value = this.state.note || '';
    this.noteArea.addEventListener('input', () => {
      this.state.note = this.noteArea.value;
      // Preserve draft notes across panel close/reopen and app restart even
      // before the user explicitly saves them to /Documents/note.txt.
      this.os.saveWidgetState?.();
    });
    const noteFoot = h('div', { class: 'note-foot' });
    this.noteStatus = h('span', { class: 'note-status', text: '尚未修改' });
    const saveNote = h('button', { class: 'ui-btn primary', testid: 'widget-note-save', type: 'button', attrs: { 'aria-label': '保存便笺' }, html: `${icon('save')}<span>保存便笺</span>` });
    saveNote.addEventListener('click', () => this.saveNote());
    noteFoot.append(this.noteStatus, saveNote);
    noteCard.append(this.noteArea, noteFoot);
    grid.appendChild(noteCard);
    // Clipboard
    const clipCard = h('section', { class: 'widget-card clip-card' });
    clipCard.innerHTML = `<div class="widget-title"><span class="widget-title-ico cyan">${icon('clipboard')}</span><div><b>剪贴板历史</b><small>记录实际复制的文本与表格选区</small></div></div>`;
    this.clipList = h('div', { class: 'clipboard-list', testid: 'widget-clipboard-list' });
    const clipFoot = h('div', { class: 'note-foot' });
    clipFoot.appendChild(h('span', { class: 'note-status', text: '点击条目可再次写入系统剪贴板' }));
    const clearClip = h('button', { class: 'mini-link', type: 'button', text: '清空历史', attrs: { 'aria-label': '清空剪贴板历史' } });
    clearClip.addEventListener('click', () => { this.state.clipboard = []; this.os.saveWidgetState(); this.renderClipboard(); });
    clipFoot.appendChild(clearClip);
    clipCard.append(this.clipList, clipFoot);
    grid.appendChild(clipCard);
    // Notifications
    const notifCard = h('section', { class: 'widget-card notif-card' });
    notifCard.innerHTML = `<div class="widget-title"><span class="widget-title-ico rose">${icon('bell')}</span><div><b>通知中心</b><small>倒计时与文件操作的真实事件</small></div></div>`;
    this.notifList = h('div', { class: 'widget-notif-list', testid: 'widget-notifications' });
    const notifFoot = h('div', { class: 'note-foot' });
    const markRead = h('button', { class: 'mini-link', type: 'button', text: '全部已读', attrs: { 'aria-label': '全部标记已读' } });
    markRead.addEventListener('click', () => { this.os.markNotificationsRead(this.system); this.renderNotifications(); });
    const clearN = h('button', { class: 'mini-link', type: 'button', text: '清除通知', attrs: { 'aria-label': '清除全部通知' } });
    clearN.addEventListener('click', () => { this.os.clearNotifications(this.system); this.renderNotifications(); });
    notifFoot.append(markRead, clearN);
    notifCard.append(this.notifList, notifFoot);
    grid.appendChild(notifCard);
    this.el.append(head, grid);
    this.refreshAll();
  }
  refreshAll() {
    this.showDnd();
    this.refreshClock();
    this.renderCalendar(true);
    this.refreshTimer(true);
    this.refreshStopwatch(true);
    this.renderClipboard();
    this.renderNotifications();
    if (this.noteArea) this.noteArea.value = this.state.note || '';
    if (this.timerInput) this.timerInput.value = String(this.state.timer.inputSec ?? 5);
  }
  showDnd() {
    const on = !!this.os.settings.dnd;
    if (!this.dndBtn) return;
    this.dndBtn.innerHTML = `${icon('dnd')}<span>免打扰：${on ? '开' : '关'}</span>`;
    this.dndBtn.classList.toggle('active', on);
  }
  refreshClock() {
    const now = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const s = `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
    if (s !== this._lastClock) {
      this._lastClock = s;
      if (this.clockEl) this.clockEl.textContent = s;
      if (this.dateEl) this.dateEl.innerHTML = `<b>${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日</b><span>星期${WEEKDAYS[now.getDay()]} · 根系统本地时间</span>`;
    }
  }
  renderCalendar(force = false) {
    const now = new Date();
    const off = this.state.calendar.offsetMonths || 0;
    const base = new Date(now.getFullYear(), now.getMonth() + off, 1);
    const key = `${base.getFullYear()}-${base.getMonth()}`;
    if (!force && key === this._calendarKey) return;
    this._calendarKey = key;
    if (this.calLabel) this.calLabel.textContent = `${base.getFullYear()} 年 ${base.getMonth() + 1} 月${off === 0 ? ' · 本月' : ''}`;
    if (!this.calGridEl) return;
    clear(this.calGridEl);
    for (const w of WEEKDAYS) this.calGridEl.appendChild(h('span', { class: 'wcal-wd', text: w }));
    const firstDow = base.getDay();
    const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const prevDays = new Date(base.getFullYear(), base.getMonth(), 0).getDate();
    for (let i = 0; i < 42; i++) {
      const dayNum = i - firstDow + 1;
      const cell = h('span', { class: 'wcal-day' });
      if (dayNum < 1) { cell.textContent = String(prevDays + dayNum); cell.classList.add('muted'); }
      else if (dayNum > days) { cell.textContent = String(dayNum - days); cell.classList.add('muted'); }
      else {
        cell.textContent = String(dayNum);
        const isToday = off === 0 && dayNum === now.getDate();
        if (isToday) { cell.classList.add('today'); }
        if (dayNum === now.getDate() && off === 0) cell.classList.add('today');
      }
      this.calGridEl.appendChild(cell);
    }
  }
  startTimer() {
    const t = this.state.timer;
    const inputSec = clamp(Number(this.timerInput?.value) || 0, 0, 86400);
    if (t.running) return;
    if (t.remainingMs <= 0 || t.expired || inputSec * 1000 !== t.durationMs) {
      if (inputSec <= 0) { this.systemView.toast?.('请输入大于 0 的秒数', 'warning'); return; }
      t.inputSec = inputSec; t.durationMs = inputSec * 1000; t.remainingMs = t.durationMs; t.expired = false;
    }
    if (t.remainingMs <= 0) return;
    t.running = true; t.endEpoch = Date.now() + t.remainingMs;
    this.os.saveWidgetState();
    this.refreshTimer(true);
  }
  pauseTimer() {
    const t = this.state.timer;
    if (!t.running) return;
    t.remainingMs = Math.max(0, t.endEpoch - Date.now());
    t.running = false; t.endEpoch = 0;
    this.os.saveWidgetState(); this.refreshTimer(true);
  }
  resetTimer() {
    const t = this.state.timer;
    const inputSec = clamp(Number(this.timerInput?.value) || t.inputSec || 0, 0, 86400);
    t.running = false; t.expired = false; t.endEpoch = 0; t.inputSec = inputSec;
    t.durationMs = inputSec * 1000; t.remainingMs = t.durationMs;
    this.os.saveWidgetState(); this.refreshTimer(true);
  }
  refreshTimer(force = false) {
    const t = this.state.timer;
    if (!this.timerDisplay) return;
    const active = t.running ? Math.max(0, t.endEpoch - Date.now()) : Math.max(0, t.remainingMs);
    const sec = active / 1000;
    const str = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    if (force || str !== this.timerDisplay.textContent) {
      this.timerDisplay.textContent = str;
      this.timerDisplay.classList.toggle('running', t.running);
      this.timerDisplay.classList.toggle('expired', !!t.expired && !t.running);
    }
    const total = Math.max(1, t.durationMs || 1);
    const frac = clamp(active / total, 0, 1);
    if (this.timerRing) {
      this.timerRing.style.setProperty('--p', String(frac));
      this.timerRing.classList.toggle('running', t.running);
      this.timerRing.classList.toggle('expired', !!t.expired && !t.running);
    }
    if (this.timerStartBtn) {
      this.timerStartBtn.disabled = !!t.running;
      this.timerStartBtn.querySelector('span:last-child').textContent = t.expired ? '重新开始' : (t.remainingMs > 0 && t.remainingMs < t.durationMs && !t.running ? '继续' : '开始');
    }
    if (this.timerPauseBtn) this.timerPauseBtn.disabled = !t.running;
    if (this.timerInput && !t.running && document.activeElement !== this.timerInput && force) this.timerInput.value = String(t.inputSec ?? 5);
  }
  toggleStopwatch() {
    const sw = this.state.stopwatch;
    if (sw.running) { sw.elapsedMs = Math.max(0, (sw.elapsedMs || 0) + (Date.now() - sw.startEpoch)); sw.running = false; sw.startEpoch = 0; }
    else { sw.running = true; sw.startEpoch = Date.now(); }
    this.os.saveWidgetState(); this.refreshStopwatch(true);
  }
  refreshStopwatch(force = false) {
    const sw = this.state.stopwatch;
    if (!this.swDisplay) return;
    const ms = sw.running ? (sw.elapsedMs || 0) + (Date.now() - sw.startEpoch) : (sw.elapsedMs || 0);
    const s = Math.floor(ms / 1000), cs = Math.floor((ms % 1000) / 10);
    const str = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    if (force || str !== this._lastStop) { this._lastStop = str; this.swDisplay.textContent = str; }
    if (this.swToggle) { this.swToggle.innerHTML = `${icon(sw.running ? 'pause' : 'play')}<span>${sw.running ? '暂停' : '开始'}</span>`; }
  }
  async saveNote() {
    const text = this.noteArea?.value ?? '';
    this.state.note = text;
    try {
      this.system.vfs.mkdirp('/Documents');
      const kb = text.length / 1024;
      if (!this.system.canStoreKb(kb)) { this.noteStatus.textContent = '保存失败：存储配额不足'; return; }
      this.system.vfs.writeFile('/Documents/note.txt', text, { overwrite: true });
      const now = new Date();
      this.noteStatus.textContent = `已保存 · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      this.os.notify(this.system, { title: '便笺已保存', body: '/Documents/note.txt', type: 'success', silent: true });
      this.os.saveWidgetState();
      this.os.onFileChanged(this.system, '/Documents/note.txt');
      this.os.saveStateDebounced();
    } catch (e) { this.noteStatus.textContent = '保存失败：' + e.message; }
  }
  renderClipboard() {
    if (!this.clipList) return;
    clear(this.clipList);
    const items = this.state.clipboard || [];
    if (!items.length) {
      this.clipList.appendChild(h('div', { class: 'widget-empty', html: `${icon('clipboard')}<span>还没有复制记录。在电子表格中复制结果，或在任意输入框中复制文本，会记录在这里。</span>` }));
      return;
    }
    for (const item of items) {
      const el = h('button', { class: 'clip-item', type: 'button', attrs: { 'aria-label': '再次复制：' + item.text.slice(0, 30) } });
      el.innerHTML = `<span class="clip-top"><span class="clip-source">${esc(item.source || '剪贴板')}</span><span class="clip-kind">${item.kind === 'table' ? '表格' : '文本'}</span><span class="clip-time">${fmtDate(item.time, false)}</span></span>
        <span class="clip-text">${esc(item.preview || item.text)}</span>`;
      el.addEventListener('click', () => {
        this.os.writeSystemClipboard(item.text, { source: '小组件', kind: item.kind, record: false });
        el.classList.add('copied');
        setTimeout(() => el.classList.remove('copied'), 900);
      });
      this.clipList.appendChild(el);
    }
  }
  renderNotifications() {
    if (!this.notifList) return;
    clear(this.notifList);
    const items = this.system.notifications || [];
    if (!items.length) {
      this.notifList.appendChild(h('div', { class: 'widget-empty', html: `${icon('bell')}<span>暂无通知。倒计时结束、文件保存/删除或快照操作都会出现在这里。</span>` }));
      return;
    }
    for (const n of items.slice(0, 25)) {
      const el = h('div', { class: `widget-notif ${n.read ? '' : 'unread'} type-${n.type || 'info'}` });
      el.innerHTML = `<span class="wn-ico">${icon(n.type === 'error' ? 'error' : n.type === 'warning' ? 'warning' : n.type === 'success' ? 'check' : 'bell')}</span>
        <span class="wn-body"><b>${esc(n.title || '通知')}</b><small>${esc(n.body || '')}</small><em>${fmtDate(n.time, true)}${n.dnd ? ' · 免打扰期间记录' : ''}</em></span>`;
      this.notifList.appendChild(el);
    }
  }
  onNotification(n) { this.renderNotifications(); }
  refreshNotifications() { this.renderNotifications(); }
  refreshClipboard() { this.renderClipboard(); }
  refreshTimerFromOS() { this.refreshTimer(true); }
  syncFromOS() { this.showDnd(); this.refreshAll(); }
  tickUi(now, tickCount) {
    this.refreshClock();
    if ((tickCount % 2) === 0) {
      this.refreshTimer(false);
      this.refreshStopwatch(false);
      this.renderCalendar(false);
    }
  }
  onExternalWindowClosed() {}
  onRestored() { this.state = this.os.ensureWidgetState(); this._build(); this.refreshAll(); }
  destroy() {}
  get systemView() { return this.os.views.get(this.system.id); }
}
