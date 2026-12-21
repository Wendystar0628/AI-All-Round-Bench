/* 根系统小组件面板：时钟与日历、倒计时、秒表、便签、剪贴板历史、快捷设置 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Shell = NOS.Shell;
  var el = Shell.el;

  var state = {
    calYear: 0, calMonth: 0,
    cd: { total: 0, left: 0, running: false, timer: null },
    sw: { ms: 0, running: false, t0: 0, timer: null },
    notes: '',
    clip: [],
    quick: { wifi: true, bt: false, night: false, vol: 60, bright: 80 }
  };
  var boxes = [];

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function loadSettings() {
    var s = Shell.settings || {};
    if (s.notes !== undefined) state.notes = s.notes;
    if (s.quick) state.quick = s.quick;
    if (s.clip) state.clip = s.clip;
  }
  function saveSettings() {
    if (!Shell.settings) return;
    Shell.settings.notes = state.notes;
    Shell.settings.quick = state.quick;
    Shell.settings.clip = state.clip.slice(0, 12);
    Shell.saveSettings();
  }

  function card(title, testid) {
    var d = el('div', '');
    d.style.cssText = 'background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:10px 12px;margin-bottom:10px;';
    if (testid) d.setAttribute('data-testid', testid);
    var h = el('div', '', title);
    h.style.cssText = 'font-size:12px;color:#9fb0d6;margin-bottom:8px;font-weight:600;letter-spacing:.5px;';
    d.appendChild(h);
    return d;
  }
  function row() {
    var r = el('div', '');
    r.style.cssText = 'display:flex;gap:8px;align-items:center;';
    return r;
  }
  function button(text, testid, cls) {
    var b = el('button', 'btn' + (cls ? ' ' + cls : ''), text);
    if (testid) b.setAttribute('data-testid', testid);
    return b;
  }

  // ---------------- 倒计时 ----------------
  function fmtCd(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60); s = s % 60;
    return pad(m) + ':' + pad(s);
  }
  function startCountdown(sec) {
    stopCountdown();
    state.cd.total = sec * 1000;
    state.cd.left = sec * 1000;
    state.cd.running = true;
    state.cd.t0 = Date.now();
    state.cd.timer = setInterval(function () {
      state.cd.left = state.cd.total - (Date.now() - state.cd.t0);
      if (state.cd.left <= 0) {
        state.cd.left = 0;
        stopCountdown();
        Shell.notify('倒计时结束（' + sec + ' 秒）', 'info');
        refresh();
      }
      refresh();
    }, 200);
    refresh();
  }
  function stopCountdown() {
    if (state.cd.timer) clearInterval(state.cd.timer);
    state.cd.timer = null;
    state.cd.running = false;
  }

  // ---------------- 秒表 ----------------
  function fmtSw(ms) {
    var m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, d = Math.floor(ms / 100) % 10;
    return pad(m) + ':' + pad(s) + '.' + d;
  }

  // ---------------- 日历 ----------------
  function monthTitle() { return state.calYear + ' 年 ' + (state.calMonth + 1) + ' 月'; }
  function buildCalendar(box) {
    var first = new Date(state.calYear, state.calMonth, 1);
    var start = (first.getDay() + 6) % 7;      // 周一为首列
    var days = new Date(state.calYear, state.calMonth + 1, 0).getDate();
    var today = new Date();
    var grid = el('div', '');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(7,1fr);gap:2px;font-size:12px;text-align:center;';
    ['一', '二', '三', '四', '五', '六', '日'].forEach(function (d) {
      var h = el('div', '', d); h.style.cssText = 'color:#8ea0c8;padding:2px 0;'; grid.appendChild(h);
    });
    for (var i = 0; i < start; i++) grid.appendChild(el('div', '', ''));
    for (var d2 = 1; d2 <= days; d2++) {
      var c = el('div', '', String(d2));
      c.setAttribute('data-testid', 'widget-calendar-day');
      c.setAttribute('data-day', String(d2));
      c.style.cssText = 'padding:3px 0;border-radius:6px;';
      if (d2 === today.getDate() && state.calMonth === today.getMonth() && state.calYear === today.getFullYear()) {
        c.style.background = '#4c6fff'; c.style.color = '#fff'; c.style.fontWeight = '600';
      }
      grid.appendChild(c);
    }
    box.appendChild(grid);
  }

  // ---------------- 渲染 ----------------
  function build(box) {
    loadSettings();
    var now = new Date();
    if (!state.calYear) { state.calYear = now.getFullYear(); state.calMonth = now.getMonth(); }
    box.innerHTML = '';
    box.setAttribute('data-testid', 'widgets-panel');
    boxes.push(box);
    refresh();
  }

  function refresh() {
    boxes = boxes.filter(function (b) { return b.isConnected; });
    for (var i = 0; i < boxes.length; i++) renderInto(boxes[i]);
  }

  function renderInto(box) {
    var scroll = box.scrollTop;
    box.innerHTML = '';
    var now = new Date();

    // 时钟
    var c1 = card('时钟', 'widget-clock');
    var t = el('div', '', pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()));
    t.style.cssText = 'font-size:28px;font-weight:600;letter-spacing:1px;';
    var sub = el('div', 'muted', now.getFullYear() + ' 年 ' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日 · 星期' + '日一二三四五六'.charAt(now.getDay()));
    c1.appendChild(t); c1.appendChild(sub);
    box.appendChild(c1);

    // 倒计时
    var c2 = card('倒计时', 'widget-countdown');
    var r2 = row();
    var inp = el('input', 'ipt');
    inp.setAttribute('data-testid', 'widget-countdown-input');
    inp.style.cssText = 'width:80px;height:28px;';
    inp.value = '5';
    inp.type = 'number'; inp.min = '1'; inp.max = '3600';
    var bStart = button('开始', 'widget-countdown-start', 'primary');
    var bStop = button('停止', 'widget-countdown-stop');
    var cdText = el('span', '', state.cd.running || state.cd.left > 0 ? fmtCd(state.cd.left) : '00:00');
    cdText.setAttribute('data-testid', 'widget-countdown-remaining');
    cdText.style.cssText = 'margin-left:auto;font-size:18px;font-weight:600;';
    bStart.onclick = function () {
      var s = Math.max(1, Math.min(3600, parseInt(inp.value, 10) || 5));
      startCountdown(s);
      Shell.notify('倒计时已开始：' + s + ' 秒', 'info');
    };
    bStop.onclick = function () { stopCountdown(); state.cd.left = 0; refresh(); };
    r2.appendChild(inp); r2.appendChild(el('span', 'muted', '秒')); r2.appendChild(bStart); r2.appendChild(bStop); r2.appendChild(cdText);
    c2.appendChild(r2);
    box.appendChild(c2);

    // 秒表
    var c3 = card('秒表', 'widget-stopwatch');
    var r3 = row();
    var swText = el('span', '', fmtSw(state.sw.ms));
    swText.setAttribute('data-testid', 'widget-stopwatch-value');
    swText.style.cssText = 'font-size:18px;font-weight:600;';
    var bSw = button(state.sw.running ? '暂停' : '开始', 'widget-stopwatch-toggle');
    var bSwReset = button('归零', 'widget-stopwatch-reset');
    bSw.onclick = function () {
      if (state.sw.running) { state.sw.ms += Date.now() - state.sw.t0; state.sw.running = false; }
      else { state.sw.t0 = Date.now(); state.sw.running = true; }
      refresh();
    };
    bSwReset.onclick = function () { state.sw.ms = 0; state.sw.running = false; refresh(); };
    r3.appendChild(swText); r3.appendChild(bSw); r3.appendChild(bSwReset);
    c3.appendChild(r3);
    box.appendChild(c3);

    // 日历
    var c4 = card('日历', 'widget-calendar');
    var r4 = row();
    var bPrev = button('◀ 上月', 'widget-calendar-prev');
    var bNext = button('下月 ▶', 'widget-calendar-next');
    var title = el('span', '', monthTitle());
    title.setAttribute('data-testid', 'widget-calendar-title');
    title.style.cssText = 'flex:1;text-align:center;font-weight:600;';
    bPrev.onclick = function () { state.calMonth--; if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; } refresh(); };
    bNext.onclick = function () { state.calMonth++; if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; } refresh(); };
    r4.appendChild(bPrev); r4.appendChild(title); r4.appendChild(bNext);
    c4.appendChild(r4);
    buildCalendar(c4);
    box.appendChild(c4);

    // 便签
    var c5 = card('便签', 'widget-notes');
    var ta = el('textarea', 'ipt');
    ta.setAttribute('data-testid', 'widget-notes-input');
    ta.style.cssText = 'width:100%;height:76px;resize:vertical;padding:6px 8px;font-size:13px;';
    ta.value = state.notes;
    ta.placeholder = '写点什么…';
    ta.oninput = function () { state.notes = ta.value; saveSettings(); };
    c5.appendChild(ta);
    box.appendChild(c5);

    // 剪贴板历史
    var c6 = card('剪贴板历史', 'widget-clipboard');
    if (!state.clip.length) c6.appendChild(el('div', 'muted', '暂无记录。在表格或编辑器里复制内容后会出现在这里。'));
    state.clip.slice().reverse().forEach(function (txt, i) {
      var d = el('div', '', txt.replace(/\s+/g, ' ').slice(0, 60));
      d.setAttribute('data-testid', 'widget-clipboard-item');
      d.style.cssText = 'padding:5px 8px;border-radius:6px;background:rgba(255,255,255,0.05);margin-bottom:4px;font-size:12px;cursor:pointer;';
      d.onclick = function () {
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt); } catch (e) { }
        Shell.notify('已复制到系统剪贴板', 'info');
      };
      c6.appendChild(d);
    });
    var bClear = button('清空', 'widget-clipboard-clear');
    bClear.onclick = function () { state.clip = []; saveSettings(); refresh(); };
    c6.appendChild(bClear);
    box.appendChild(c6);

    // 快捷设置
    var c7 = card('快捷设置', 'widget-quick');
    var r7 = row();
    [['wifi', '无线网络'], ['bt', '蓝牙'], ['night', '夜间模式']].forEach(function (kv) {
      var on = state.quick[kv[0]];
      var b = button(kv[1] + (on ? '：开' : '：关'), 'widget-quick-' + kv[0]);
      b.style.flex = '1';
      if (on) b.className = 'btn primary';
      b.onclick = function () { state.quick[kv[0]] = !state.quick[kv[0]]; saveSettings(); refresh(); };
      r7.appendChild(b);
    });
    c7.appendChild(r7);
    box.appendChild(c7);

    box.scrollTop = scroll;
  }

  // 面板可见时每秒刷新时钟
  setInterval(function () {
    if (!boxes.length) return;
    if (state.sw.running) state.sw.ms += Date.now() - state.sw.t0, state.sw.t0 = Date.now();
    refresh();
  }, 1000);

  Shell.apps.widgets = {
    title: '小组件', icon: '🧩', w: 380, h: 520,
    build: function (win, body) { build(body); }
  };

  NOS.Widgets = {
    build: build,
    pushClipboard: function (text) {
      if (!text) return;
      if (state.clip.indexOf(text) < 0) { state.clip.push(text); if (state.clip.length > 12) state.clip.shift(); saveSettings(); refresh(); }
    },
    state: state
  };

  // 监听系统剪贴板（用户许可时）
  window.addEventListener('copy', function () {
    try {
      var s = window.getSelection ? String(window.getSelection()) : '';
      if (s) NOS.Widgets.pushClipboard(s);
    } catch (e) { }
  });
})();
