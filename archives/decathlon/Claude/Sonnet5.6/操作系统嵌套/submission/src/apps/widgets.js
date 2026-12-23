// 小组件：时钟日历、倒计时与秒表、便签、剪贴板历史、通知（含勿扰）、快捷设置。
// 面板与独立窗口是同一份状态的两个视图。
import { h, icon, button, clockText, dateText } from '../desktop/dom.js';
import { WALLPAPERS, ACCENTS } from '../desktop/wallpapers.js';

const NOTE_PATH = '/Documents/便签.txt';
const pad = (n) => String(n).padStart(2, '0');
const span = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
};
const parseSpan = (t) => {
  const parts = String(t).trim().split(':').map(Number);
  if (!parts.length || parts.some((x) => !Number.isFinite(x) || x < 0)) return null;
  const s = parts.reduce((a, b) => a * 60 + b, 0);
  return s > 0 && s < 100 * 3600 ? s * 1000 : null;
};

export function createWidgetStore(os) {
  const fresh = () => ({
    timer: { total: 0, left: 0, running: false, end: 0, input: '5:00' },
    watch: { running: false, base: 0, start: 0, laps: [] },
    month: 0,
    noteDraft: null,
  });
  const store = {
    state: fresh(),
    listeners: new Set(),
    reset() { this.state = fresh(); this.changed(); },
    changed() { for (const fn of this.listeners) fn(); },
    timerStart() {
      const t = this.state.timer;
      if (t.running) return true;
      if (t.left <= 0) {
        const ms = parseSpan(t.input);
        if (ms === null) return false;
        t.total = t.left = ms;
      }
      t.running = true;
      t.end = os.kernel.now + t.left;
      this.changed();
      return true;
    },
    timerPause() {
      const t = this.state.timer;
      if (!t.running) return;
      t.left = Math.max(0, t.end - os.kernel.now);
      t.running = false;
      this.changed();
    },
    timerReset() {
      const t = this.state.timer;
      t.running = false;
      t.left = 0;
      t.total = 0;
      this.changed();
    },
    timerLeft() {
      const t = this.state.timer;
      return t.running ? Math.max(0, t.end - os.kernel.now) : t.left;
    },
    watchElapsed() {
      const w = this.state.watch;
      return w.base + (w.running ? os.kernel.now - w.start : 0);
    },
    tick() {
      const t = this.state.timer;
      if (t.running && os.kernel.now >= t.end) {
        t.running = false;
        t.left = 0;
        os.notify('倒计时结束', span(t.total) + ' 的倒计时到点了', 'ok');
        this.changed();
      }
      for (const fn of this.tickers) fn();
    },
    tickers: new Set(),
  };
  return store;
}

export function mountWidgets(os, body) {
  const store = os.widgets;
  const cleanups = [];
  const on = (ev, fn) => cleanups.push(os.bus.on(ev, fn));
  const card = (cls, title, ic, ...content) => h('section', { class: 'widget ' + cls }, h('h5', {}, icon(ic, 14), h('span', { text: title })), ...content);

  // 时钟与日历
  const big = h('div', { class: 'clock-big' });
  const sub = h('div', { class: 'clock-sub' });
  const cal = h('div', { class: 'calendar', 'data-testid': 'widget-calendar' });
  const calTitle = h('b');
  const renderCal = () => {
    const now = new Date(os.kernel.now);
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + store.state.month, 1));
    const y = first.getUTCFullYear(), m = first.getUTCMonth();
    calTitle.textContent = y + ' 年 ' + (m + 1) + ' 月';
    cal.textContent = '';
    for (const d of '一二三四五六日') cal.append(h('span', { class: 'dow', text: d }));
    const lead = (first.getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    for (let i = 0; i < lead; i++) cal.append(h('span'));
    for (let d = 1; d <= days; d++) {
      const today = store.state.month === 0 && d === now.getUTCDate();
      cal.append(h('span', { class: today ? 'today' : '', text: String(d) }));
    }
  };
  const clockCard = card('w-clock', '时钟与日历', 'clock', big, sub,
    h('div', { class: 'row cal-head' }, button('', { icon: 'back', title: '上个月', testid: 'widget-calendar-prev', onclick: () => { store.state.month--; store.changed(); } }), calTitle,
      button('', { icon: 'forward', title: '下个月', testid: 'widget-calendar-next', onclick: () => { store.state.month++; store.changed(); } })), cal);

  // 倒计时与秒表
  const tInput = h('input', { class: 'field', 'data-testid': 'widget-timer-input', 'aria-label': '倒计时时长（秒，或 分:秒）', placeholder: '秒 或 分:秒', value: store.state.timer.input });
  tInput.addEventListener('input', () => { store.state.timer.input = tInput.value; if (!store.state.timer.running) store.state.timer.left = 0; });
  tInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startTimer(); });
  const startTimer = () => { if (!store.timerStart()) os.notify('时长无效', '请输入秒数，或 分:秒', 'error'); };
  const tShow = h('div', { class: 'timer-show', 'data-testid': 'widget-timer-display' });
  const tBar = h('div', { class: 'meter' }, h('i'));
  const sShow = h('div', { class: 'timer-show small', 'data-testid': 'widget-stopwatch-display' });
  const laps = h('div', { class: 'laps' });
  const timerCard = card('w-timer', '倒计时与秒表', 'speed',
    h('div', { class: 'row' }, tInput, button('开始', { testid: 'widget-timer-start', primary: true, onclick: startTimer }),
      button('暂停', { testid: 'widget-timer-pause', onclick: () => store.timerPause() }),
      button('重置', { testid: 'widget-timer-reset', onclick: () => store.timerReset() })),
    tShow, tBar,
    h('div', { class: 'row' }, h('span', { class: 'hint', text: '秒表' }), sShow,
      button('启停', { testid: 'widget-stopwatch-toggle', onclick: () => {
        const w = store.state.watch;
        if (w.running) { w.base = store.watchElapsed(); w.running = false; }
        else { w.running = true; w.start = os.kernel.now; }
        store.changed();
      } }),
      button('计次', { onclick: () => { store.state.watch.laps.unshift(store.watchElapsed()); store.changed(); } }),
      button('归零', { testid: 'widget-stopwatch-reset', onclick: () => { Object.assign(store.state.watch, { running: false, base: 0, laps: [] }); store.changed(); } })),
    laps);

  // 便签
  const note = h('textarea', { class: 'note-text', 'data-testid': 'widget-note-text', 'aria-label': '便签内容', placeholder: '记点什么…' });
  note.value = store.state.noteDraft ?? os.fs.read(NOTE_PATH) ?? '';
  const noteState = h('span', { class: 'hint' });
  const syncNote = () => { noteState.textContent = note.value === (os.fs.read(NOTE_PATH) ?? '') ? '已保存到 ' + NOTE_PATH : '有未保存的修改'; };
  const saveNote = () => {
    const r = os.fs.write(NOTE_PATH, note.value);
    if (r !== true) return os.notify('便签保存失败', r.err, 'error');
    store.state.noteDraft = null;
    syncNote();
    store.changed();
  };
  note.addEventListener('input', () => { store.state.noteDraft = note.value; syncNote(); });
  note.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNote(); } });
  const noteCard = card('w-note', '便签', 'text', note, h('div', { class: 'row' }, noteState, h('span', { class: 'spacer' }), button('保存', { testid: 'widget-note-save', primary: true, onclick: saveNote })));

  // 剪贴板历史
  const clips = h('div', { class: 'clip-list', 'data-testid': 'widget-clipboard-list' });
  const renderClips = () => {
    const list = os.services.clipboard;
    clips.replaceChildren(...(list.length ? list.map((c) => h('button', {
      type: 'button', class: 'clip', title: '点击重新复制', 'data-testid': 'widget-clipboard-item',
      onclick: () => { os.services.clipboardSet(c.text, c.kind); navigator.clipboard.writeText(c.text).catch(() => {}); os.notify('已复制', c.text.slice(0, 40), 'info'); },
    }, h('span', { text: c.text.length > 120 ? c.text.slice(0, 120) + '…' : c.text }), h('em', { text: c.kind + ' · ' + clockText(c.at) }))) : [h('div', { class: 'hint', text: '复制过的文本和表格选区会出现在这里' })]));
  };
  const clipCard = card('w-clip', '剪贴板历史', 'clipboard', clips);

  // 通知与勿扰
  const notes = h('div', { class: 'notes-list', 'data-testid': 'widget-notifications' });
  const dnd = h('input', { type: 'checkbox', 'data-testid': 'widget-dnd' });
  dnd.addEventListener('change', () => { os.dnd = dnd.checked; os.bus.emit('dnd'); });
  const renderNotes = () => {
    dnd.checked = os.dnd;
    notes.replaceChildren(...(os.notifications.length ? os.notifications.slice(0, 12).map((n) => h('div', { class: 'note ' + n.level }, h('div', { class: 'note-head' }, h('b', { text: n.title }), h('time', { text: clockText(n.at) })), h('p', { text: n.text }))) : [h('div', { class: 'hint', text: '没有通知' })]));
  };
  const notifyCard = card('w-notify', '通知中心', 'bell', h('div', { class: 'row' }, h('label', { class: 'switch' }, dnd, h('span', { text: '勿扰（不弹出提示）' })), h('span', { class: 'spacer' }),
    button('清空', { onclick: () => { os.notifications.length = 0; renderNotes(); } })), notes);

  // 快捷设置（与“设置”应用共用状态）
  const accentRow = h('div', { class: 'accent-row small' }, ACCENTS.map((a) => h('button', {
    type: 'button', class: 'accent-opt', 'data-value': a.value, title: a.name, 'aria-label': a.name, style: { background: a.value },
    onclick: () => { os.settings.accent = a.value; os.saveSettings(); },
  })));
  const wallSel = h('select', { class: 'field', 'aria-label': '壁纸', 'data-testid': 'widget-wallpaper' }, Object.entries(WALLPAPERS).map(([id, w]) => h('option', { value: id, text: w.name })));
  wallSel.addEventListener('change', () => { os.settings.wallpaper = wallSel.value; os.saveSettings(); });
  const scaleSel = h('select', { class: 'field', 'aria-label': '界面缩放', 'data-testid': 'widget-scale' }, [0.9, 1, 1.15, 1.25, 1.5].map((v) => h('option', { value: String(v), text: Math.round(v * 100) + '%' })));
  scaleSel.addEventListener('change', () => { os.settings.scale = Number(scaleSel.value); os.saveSettings(); });
  const renderQuick = () => {
    wallSel.value = os.settings.wallpaper;
    scaleSel.value = String(os.settings.scale);
    for (const b of accentRow.children) b.classList.toggle('selected', b.getAttribute('data-value') === os.settings.accent);
  };
  const quickCard = card('w-quick', '快捷设置', 'settings', accentRow, h('div', { class: 'row' }, h('span', { class: 'hint', text: '壁纸' }), wallSel, h('span', { class: 'hint', text: '缩放' }), scaleSel));

  body.append(h('div', { class: 'widgets-grid' }, clockCard, timerCard, noteCard, clipCard, quickCard, notifyCard));

  let lastSecond = -1, lastDay = -1;
  const tick = () => {
    const now = os.kernel.now;
    const sec = Math.floor(now / 1000);
    if (sec !== lastSecond) {
      lastSecond = sec;
      big.textContent = clockText(now);
      sub.textContent = dateText(now) + '　星期' + '日一二三四五六'[new Date(now).getUTCDay()];
      const day = Math.floor(now / 86400000);
      if (day !== lastDay) { lastDay = day; renderCal(); }
    }
    const t = store.state.timer;
    const left = store.timerLeft();
    tShow.textContent = span(t.total ? left : (parseSpan(t.input) ?? 0));
    tShow.classList.toggle('running', t.running);
    tBar.firstChild.style.width = t.total ? (100 - (left / t.total) * 100) + '%' : '0%';
    const el = store.watchElapsed();
    sShow.textContent = pad(Math.floor(el / 60000)) + ':' + pad(Math.floor(el / 1000) % 60) + '.' + Math.floor(el / 100) % 10;
  };
  const changed = () => {
    renderCal();
    laps.textContent = store.state.watch.laps.slice(0, 4).map((v, i) => '计次 ' + (store.state.watch.laps.length - i) + '：' + (v / 1000).toFixed(1) + ' 秒').join('　');
    if (document.activeElement !== note) note.value = store.state.noteDraft ?? os.fs.read(NOTE_PATH) ?? '';
    syncNote();
    tick();
  };
  store.listeners.add(changed);
  store.tickers.add(tick);
  cleanups.push(() => { store.listeners.delete(changed); store.tickers.delete(tick); });
  on('clipboard', renderClips);
  on('notify', renderNotes);
  on('dnd', renderNotes);
  on('settings', renderQuick);
  renderClips();
  renderNotes();
  renderQuick();
  changed();
  return () => { for (const f of cleanups) f(); };
}

export default {
  id: 'widgets', name: '小组件', icon: 'widgets', desc: '时钟、倒计时、便签、剪贴板', width: 700, height: 540, minW: 340, minH: 300,
  single: true,
  mount(ctx) {
    const box = h('div', { class: 'widgets-body scroll' });
    ctx.body.append(box);
    ctx.onClose(mountWidgets(ctx.os, box));
    return {};
  },
};
