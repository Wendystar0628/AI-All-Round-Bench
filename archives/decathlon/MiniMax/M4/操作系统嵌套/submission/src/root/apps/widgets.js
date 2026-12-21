/* 根系统小组件：时钟与日历、倒计时与秒表、便笺、剪贴板历史、通知中心、快捷设置。
 * 状态属于根系统，与设置应用共用同一份数据。 */
(function (root) {
  'use strict';
  const UI = root.UI;
  const h = UI.h;

  const State = {
    timer: { total: 0, left: 0, running: false, last: 0 },
    stopwatch: { elapsed: 0, running: false, last: 0 },
    note: '',
    cal: null,
    history: []
  };
  root.ClipboardHistory = { push(it) { State.history.unshift(it); if (State.history.length > 30) State.history.pop(); } };

  function tick(wm) {
    const now = wm.k.time;
    const t = State.timer;
    if (t.running) {
      t.left -= (now - t.last); t.last = now;
      if (t.left <= 0) {
        t.left = 0; t.running = false;
        wm.notify('倒计时结束', '设定的 ' + t.total + ' 秒已到时');
      }
    }
    const s = State.stopwatch;
    if (s.running) { s.elapsed += (now - s.last); s.last = now; }
  }

  function fmtDur(x) {
    const v = Math.max(0, x);
    const m = Math.floor(v / 60), s = Math.floor(v % 60), d = Math.floor((v * 10) % 10);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + d;
  }

  class WidgetsApp {
    static renderPanel(wm, el) {
      tick(wm);
      const now = wm.k.time;
      // 时钟与日历
      const cal = h('div', { class: 'widget' });
      const d = new Date(2026, 0, 1, 0, 0, 0);
      const base = new Date(2026, 0, 1);
      const cur = new Date(base.getTime() + now * 1000);
      if (!State.cal) State.cal = { y: cur.getFullYear(), m: cur.getMonth() };
      const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
      cal.appendChild(h('h4', {}, [h('span', { text: '时钟与日历' })]));
      cal.appendChild(h('div', { class: 'big', 'data-testid': 'widget-clock', text: UI.fmtTime(now) }));
      const head = h('div', { class: 'cal-head' }, [
        h('button', { class: 'btn', 'data-testid': 'widget-cal-prev', text: '‹', onclick: () => { State.cal.m--; if (State.cal.m < 0) { State.cal.m = 11; State.cal.y--; } wm.renderWidgets(); } }),
        h('b', { 'data-testid': 'widget-cal-title', text: State.cal.y + ' 年 ' + monthNames[State.cal.m] }),
        h('button', { class: 'btn', 'data-testid': 'widget-cal-next', text: '›', onclick: () => { State.cal.m++; if (State.cal.m > 11) { State.cal.m = 0; State.cal.y++; } wm.renderWidgets(); } })
      ]);
      cal.appendChild(head);
      const grid = h('div', { class: 'cal-grid' });
      for (const w of ['日', '一', '二', '三', '四', '五', '六']) grid.appendChild(h('div', { class: 'd dim', text: w }));
      const first = new Date(State.cal.y, State.cal.m, 1).getDay();
      const dim = new Date(State.cal.y, State.cal.m + 1, 0).getDate();
      for (let i = 0; i < first; i++) grid.appendChild(h('div', { class: 'd dim', text: '' }));
      for (let i = 1; i <= dim; i++) {
        const isToday = (cur.getFullYear() === State.cal.y && cur.getMonth() === State.cal.m && cur.getDate() === i);
        grid.appendChild(h('div', { class: 'd' + (isToday ? ' today' : ''), 'data-testid': 'widget-cal-day', text: String(i) }));
      }
      cal.appendChild(grid);
      el.appendChild(cal);

      // 倒计时
      const tm = h('div', { class: 'widget' });
      tm.appendChild(h('h4', { text: '倒计时' }));
      tm.appendChild(h('div', { class: 'big', 'data-testid': 'widget-timer-display', text: fmtDur(State.timer.left) }));
      const tin = h('input', { class: 'input', 'data-testid': 'widget-timer-input', value: String(State.timer.total || 5), style: 'width:5rem;' });
      tm.appendChild(h('div', { class: 'row', style: 'margin-top:0.4rem;' }, [tin,
        h('button', { class: 'btn primary', 'data-testid': 'widget-timer-start', text: '开始', onclick: () => { State.timer.total = parseFloat(tin.value) || 5; State.timer.left = State.timer.total; State.timer.running = true; State.timer.last = wm.k.time; wm.renderWidgets(); } }),
        h('button', { class: 'btn', 'data-testid': 'widget-timer-pause', text: '暂停', onclick: () => { State.timer.running = false; wm.renderWidgets(); } }),
        h('button', { class: 'btn', 'data-testid': 'widget-timer-reset', text: '重置', onclick: () => { State.timer.running = false; State.timer.left = State.timer.total; wm.renderWidgets(); } })
      ]));
      el.appendChild(tm);

      // 秒表
      const sw = h('div', { class: 'widget' });
      sw.appendChild(h('h4', { text: '秒表' }));
      sw.appendChild(h('div', { class: 'big', 'data-testid': 'widget-stopwatch-display', text: fmtDur(State.stopwatch.elapsed) }));
      sw.appendChild(h('div', { class: 'row', style: 'margin-top:0.4rem;' }, [
        h('button', { class: 'btn primary', 'data-testid': 'widget-stopwatch-start', text: State.stopwatch.running ? '暂停' : '开始', onclick: () => { State.stopwatch.running = !State.stopwatch.running; State.stopwatch.last = wm.k.time; wm.renderWidgets(); } }),
        h('button', { class: 'btn', 'data-testid': 'widget-stopwatch-reset', text: '清零', onclick: () => { State.stopwatch.running = false; State.stopwatch.elapsed = 0; wm.renderWidgets(); } })
      ]));
      el.appendChild(sw);

      // 便笺
      const nt = h('div', { class: 'widget' });
      nt.appendChild(h('h4', { text: '便笺' }));
      const ta = h('textarea', { class: 'input', 'data-testid': 'widget-note-text', style: 'width:100%;height:5rem;', placeholder: '写点什么…' });
      ta.value = State.note;
      ta.addEventListener('input', () => { State.note = ta.value; });
      ta.addEventListener('mousedown', (e) => e.stopPropagation());
      nt.appendChild(ta);
      nt.appendChild(h('div', { class: 'row', style: 'margin-top:0.4rem;' }, [
        h('button', { class: 'btn primary', 'data-testid': 'widget-note-save', text: '保存便笺', onclick: () => { wm.k.write('/Documents/便笺.txt', State.note); wm.notify('便笺已保存', '/Documents/便笺.txt'); } })
      ]));
      el.appendChild(nt);

      // 剪贴板历史
      const cb = h('div', { class: 'widget' });
      cb.appendChild(h('h4', {}, [h('span', { text: '剪贴板历史' }), h('button', { class: 'btn', 'data-testid': 'widget-clipboard-clear', text: '清空', onclick: () => { State.history = []; wm.renderWidgets(); } })]));
      const cl = h('div', { 'data-testid': 'widget-clipboard-list', class: 'scroll', style: 'max-height:6rem;' });
      if (!State.history.length) cl.appendChild(h('div', { class: 'muted', text: '复制文本或表格选区后会出现在这里' }));
      for (const it of State.history) {
        const row = h('div', { class: 'notif-item', 'data-testid': 'widget-clipboard-item', style: 'cursor:pointer;', title: '点击再次复制' }, [
          h('div', { class: 'tt', text: it.kind || '文本' }),
          h('div', { class: 'tx', text: String(it.text).slice(0, 80) })
        ]);
        row.addEventListener('click', () => { if (root.hostAPI && root.hostAPI.clipboardWrite) root.hostAPI.clipboardWrite(it.text); wm.notify('已复制', '剪贴板历史条目已写入系统剪贴板'); });
        cl.appendChild(row);
      }
      cb.appendChild(cl);
      el.appendChild(cb);

      // 快捷设置（与设置共用状态）
      const qs = h('div', { class: 'widget' });
      qs.appendChild(h('h4', { text: '快捷设置' }));
      qs.appendChild(h('div', { class: 'row', style: 'flex-wrap:wrap;' }, [
        h('button', { class: 'btn' + (wm.settings.dnd ? ' primary' : ''), 'data-testid': 'quick-dnd', text: '免打扰', onclick: () => { wm.settings.dnd = !wm.settings.dnd; wm.renderWidgets(); wm.renderNotif(); } }),
        h('button', { class: 'btn', 'data-testid': 'quick-settings', text: '打开设置', onclick: () => wm.openApp('settings') }),
        h('button', { class: 'btn', 'data-testid': 'quick-notifications', text: '通知中心', onclick: () => wm.toggleNotifications(true) })
      ]));
      qs.appendChild(h('div', { class: 'muted', style: 'margin-top:0.5rem;font-size:0.8rem;', text: '强调色 ' + wm.settings.accent + ' · 缩放 ' + Math.round(wm.settings.scale * 100) + '%' }));
      el.appendChild(qs);

      // 通知摘要
      const nn = h('div', { class: 'widget' });
      nn.appendChild(h('h4', {}, [h('span', { text: '通知' }), h('span', { class: 'tag', text: String(wm.notifications.length) })]));
      const nl = h('div', { 'data-testid': 'widget-notifications', class: 'scroll', style: 'max-height:6rem;' });
      if (!wm.notifications.length) nl.appendChild(h('div', { class: 'muted', text: '暂无通知' }));
      for (let i = wm.notifications.length - 1; i >= 0 && i > wm.notifications.length - 6; i--) {
        const n = wm.notifications[i];
        nl.appendChild(h('div', { class: 'notif-item' }, [h('div', { class: 'tt', text: n.title }), h('div', { class: 'tx', text: n.text })]));
      }
      nn.appendChild(nl);
      el.appendChild(nn);
    }

    static open(wm, opts) {
      const body = h('div', { style: 'height:100%;overflow:auto;padding:0.8rem;display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;' });
      const win = wm.createWindow({ app: 'widgets', title: '小组件', icon: 'widgets', w: 720, h: 520 });
      win.content.appendChild(body);
      const render = () => { body.textContent = ''; WidgetsApp.renderPanel(wm, body); };
      render();
      const iv = setInterval(render, 250);
      win.onClose = () => { clearInterval(iv); return true; };
      return win;
    }
  }

  root.WidgetsApp = WidgetsApp;
  root.WidgetState = State;
  root.WidgetTick = tick;
})(typeof window !== 'undefined' ? window : globalThis);
