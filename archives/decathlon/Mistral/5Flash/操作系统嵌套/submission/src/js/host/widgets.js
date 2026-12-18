/* Nested OS — 小组件面板 + 设置应用 */
(function () {
'use strict';
const Host = window.Host;
const { Icons, FS, WM, Notifications, UI, Clipboard, Settings } = Host;
const Apps = Host.Apps;

// ================= 小组件 =================
const Widgets = Host.Widgets = {
  timer: { remaining: 0, running: false, total: 0, mode: 'countdown', stopwatchStart: 0, elapsed: 0 },
  _timerInterval: null,
  noteText: '',

  init() {
    // 从文件恢复便笺
    const note = FS.read('/Documents/便笺.txt');
    if (note !== null) this.noteText = note;
    this._timerInterval = setInterval(() => this._tickTimer(), 200);
  },

  _tickTimer() {
    const t = this.timer;
    if (t.mode === 'countdown' && t.running) {
      t.remaining -= 0.2;
      if (t.remaining <= 0) {
        t.remaining = 0;
        t.running = false;
        Notifications.notify({ title: '倒计时结束', body: '设定的 ' + t.total + ' 秒倒计时已到时', source: 'outer' });
        if (Host.onWidgetUpdate) Host.onWidgetUpdate();
      }
    } else if (t.mode === 'stopwatch' && t.running) {
      t.elapsed = (Date.now() - t.stopwatchStart) / 1000;
    }
    if (Host.onWidgetUpdate) Host.onWidgetUpdate();
  },

  startCountdown(seconds) {
    const t = this.timer;
    t.mode = 'countdown';
    t.total = seconds;
    t.remaining = seconds;
    t.running = true;
  },
  pauseTimer() { this.timer.running = false; },
  resetTimer() {
    const t = this.timer;
    t.running = false;
    t.remaining = t.mode === 'countdown' ? t.total : 0;
    t.elapsed = 0;
  },
  startStopwatch() {
    const t = this.timer;
    t.mode = 'stopwatch';
    t.stopwatchStart = Date.now() - t.elapsed * 1000;
    t.running = true;
  },
  saveNote(text) {
    this.noteText = text;
    FS.ensureDir('/Documents');
    FS.write('/Documents/便笺.txt', text);
  }
};

Apps.register({
  appId: 'widgets', name: '小组件', icon: Icons.get('widgets'), keywords: 'widget 小组件 时钟 日历 倒计时 便笺 剪贴板',
  launch() {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;overflow-y:auto;padding:12px;gap:12px;';

    // 时钟与日历
    const clockCard = document.createElement('div');
    clockCard.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid var(--border);border-radius:10px;padding:14px;';
    clockCard.innerHTML = `
      <div style="display:flex;gap:16px;align-items:flex-start">
        <div style="flex:0 0 auto">
          <div id="w-clock-time" style="font-size:34px;font-weight:200;font-variant-numeric:tabular-nums"></div>
          <div id="w-clock-date" class="dim" style="font-size:12px;margin-top:2px"></div>
        </div>
        <div style="flex:1">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
            <button id="w-cal-prev" style="padding:1px 8px">‹</button>
            <span id="w-cal-title" style="flex:1;text-align:center;font-size:13px;font-weight:bold"></span>
            <button id="w-cal-next" style="padding:1px 8px">›</button>
          </div>
          <table id="w-cal-grid" style="width:100%;border-collapse:collapse;font-size:11px;text-align:center"></table>
        </div>
      </div>`;
    content.appendChild(clockCard);

    // 倒计时与秒表
    const timerCard = document.createElement('div');
    timerCard.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid var(--border);border-radius:10px;padding:14px;';
    timerCard.innerHTML = `
      <div style="font-size:13px;font-weight:bold;margin-bottom:8px">倒计时与秒表</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input id="w-timer-input" data-testid="widget-timer-input" type="number" min="1" max="3600" value="5" style="width:80px" />
        <span class="dim" style="font-size:12px">秒</span>
        <button data-testid="widget-timer-start" class="primary" id="w-timer-start">开始倒计时</button>
        <button data-testid="widget-timer-pause" id="w-timer-pause">暂停</button>
        <button data-testid="widget-timer-reset" id="w-timer-reset">重置</button>
        <button id="w-stopwatch">秒表</button>
      </div>
      <div id="w-timer-display" style="font-size:26px;font-weight:200;margin-top:10px;font-variant-numeric:tabular-nums">5.0</div>`;
    content.appendChild(timerCard);

    // 便笺
    const noteCard = document.createElement('div');
    noteCard.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid var(--border);border-radius:10px;padding:14px;';
    noteCard.innerHTML = `
      <div style="font-size:13px;font-weight:bold;margin-bottom:8px">便笺</div>
      <textarea data-testid="widget-note-text" id="w-note" style="width:100%;height:70px;resize:vertical;font-size:12px" placeholder="记录点什么…"></textarea>
      <div style="display:flex;justify-content:flex-end;margin-top:6px"><button data-testid="widget-note-save" class="primary" id="w-note-save">保存便笺</button></div>`;
    content.appendChild(noteCard);

    // 剪贴板历史
    const clipCard = document.createElement('div');
    clipCard.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid var(--border);border-radius:10px;padding:14px;';
    clipCard.innerHTML = `<div style="font-size:13px;font-weight:bold;margin-bottom:8px">剪贴板历史</div>
      <div data-testid="widget-clipboard-list" id="w-clip-list" style="max-height:120px;overflow-y:auto;font-size:12px;display:flex;flex-direction:column;gap:4px"></div>`;
    content.appendChild(clipCard);

    // 快捷设置
    const quickCard = document.createElement('div');
    quickCard.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid var(--border);border-radius:10px;padding:14px;';
    quickCard.innerHTML = `
      <div style="font-size:13px;font-weight:bold;margin-bottom:8px">快捷设置</div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:12px">
        <span class="dim">强调色</span>
        <span id="w-accent-swatches" style="display:flex;gap:6px"></span>
        <span class="dim">缩放</span>
        <button id="w-scale-down">−</button><span id="w-scale-val"></span><button id="w-scale-up">+</button>
        <button id="w-dnd"></button>
      </div>`;
    content.appendChild(quickCard);

    const win = WM.createWindow({
      appId: 'widgets', title: '小组件', icon: Icons.get('widgets'),
      w: 420, h: 640, contentEl: content
    });

    // ---- 日历状态 ----
    let calYear = new Date().getFullYear();
    let calMonth = new Date().getMonth();
    function renderCalendar() {
      const title = document.getElementById('w-cal-title');
      const grid = document.getElementById('w-cal-grid');
      if (!title || !grid) return;
      title.textContent = calYear + ' 年 ' + (calMonth + 1) + ' 月';
      const first = new Date(calYear, calMonth, 1);
      const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
      const startDay = first.getDay();
      const today = new Date();
      let html = '<tr>' + ['日', '一', '二', '三', '四', '五', '六'].map(d => `<th style="color:var(--text-dim);font-weight:normal;padding:2px">${d}</th>`).join('') + '</tr>';
      let day = 1;
      for (let w = 0; w < 6 && day <= daysInMonth; w++) {
        html += '<tr>';
        for (let d = 0; d < 7; d++) {
          if ((w === 0 && d < startDay) || day > daysInMonth) { html += '<td style="padding:3px"></td>'; continue; }
          const isToday = day === today.getDate() && calMonth === today.getMonth() && calYear === today.getFullYear();
          html += `<td style="padding:3px;border-radius:5px;${isToday ? 'background:var(--accent);color:#06121c;font-weight:bold' : ''}">${day}</td>`;
          day++;
        }
        html += '</tr>';
      }
      grid.innerHTML = html;
    }
    document.getElementById('w-cal-prev').addEventListener('click', () => { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(); });
    document.getElementById('w-cal-next').addEventListener('click', () => { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); });
    renderCalendar();

    // ---- 时钟 ----
    function renderClock() {
      const t = document.getElementById('w-clock-time');
      const d = document.getElementById('w-clock-date');
      if (!t) return;
      const now = new Date();
      t.textContent = [now.getHours(), now.getMinutes(), now.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
      d.textContent = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 星期' + '日一二三四五六'[now.getDay()];
    }
    renderClock();
    const clockInterval = setInterval(renderClock, 1000);

    // ---- 倒计时 ----
    const timerInput = document.getElementById('w-timer-input');
    const timerDisplay = document.getElementById('w-timer-display');
    document.getElementById('w-timer-start').addEventListener('click', () => {
      const sec = parseFloat(timerInput.value);
      if (!isFinite(sec) || sec <= 0) { UI.toast('倒计时', '请输入有效的秒数'); return; }
      Widgets.startCountdown(sec);
    });
    document.getElementById('w-timer-pause').addEventListener('click', () => Widgets.pauseTimer());
    document.getElementById('w-timer-reset').addEventListener('click', () => Widgets.resetTimer());
    document.getElementById('w-stopwatch').addEventListener('click', () => {
      if (Widgets.timer.mode === 'stopwatch' && Widgets.timer.running) Widgets.pauseTimer();
      else Widgets.startStopwatch();
    });
    Host.onWidgetUpdate = () => {
      const t = Widgets.timer;
      if (!timerDisplay) return;
      if (t.mode === 'countdown') timerDisplay.textContent = t.remaining.toFixed(1) + (t.running ? '' : '（暂停）');
      else timerDisplay.textContent = t.elapsed.toFixed(1) + ' 秒表' + (t.running ? '' : '（暂停）');
    };
    Host.onWidgetUpdate();

    // ---- 便笺 ----
    const noteEl = document.getElementById('w-note');
    noteEl.value = Widgets.noteText;
    document.getElementById('w-note-save').addEventListener('click', () => {
      Widgets.saveNote(noteEl.value);
      Notifications.notify({ title: '便笺已保存', body: '/Documents/便笺.txt', source: 'outer' });
    });

    // ---- 剪贴板历史 ----
    function renderClipboard() {
      const list = document.getElementById('w-clip-list');
      if (!list) return;
      list.innerHTML = '';
      if (!Clipboard.history.length) { list.innerHTML = '<span class="dim">暂无记录</span>'; return; }
      Clipboard.history.slice(0, 20).forEach((item, i) => {
        const el = document.createElement('div');
        el.style.cssText = 'padding:4px 8px;background:rgba(255,255,255,0.05);border-radius:6px;cursor:default;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        el.textContent = (item.text.length > 60 ? item.text.slice(0, 60) + '…' : item.text) || '(空)';
        el.title = item.text;
        el.addEventListener('click', () => {
          Clipboard.current = item;
          UI.toast('剪贴板', '已选择历史记录');
        });
        list.appendChild(el);
      });
    }
    renderClipboard();
    const clipInterval = setInterval(renderClipboard, 1500);
    Host.onClipboard = () => renderClipboard();

    // ---- 快捷设置 ----
    const swatches = document.getElementById('w-accent-swatches');
    const colors = ['#4fc3f7', '#f2c230', '#e07a5f', '#5ac98a', '#c792ea', '#ef6aa0'];
    for (const c of colors) {
      const b = document.createElement('button');
      b.style.cssText = `width:22px;height:22px;border-radius:50%;background:${c};border:2px solid ${Settings.data.accent === c ? '#fff' : 'transparent'};padding:0`;
      b.dataset.testid = 'settings-accent';
      b.dataset.value = c;
      b.addEventListener('click', () => { Settings.set('accent', c); renderQuick(); });
      swatches.appendChild(b);
    }
    function renderQuick() {
      document.getElementById('w-scale-val').textContent = Math.round(Settings.data.scale * 100) + '%';
      const dnd = document.getElementById('w-dnd');
      dnd.textContent = Settings.data.dnd ? '免打扰：开' : '免打扰：关';
      [...swatches.children].forEach(b => {
        b.style.border = '2px solid ' + (Settings.data.accent === b.dataset.value ? '#fff' : 'transparent');
      });
    }
    document.getElementById('w-scale-down').addEventListener('click', () => { Settings.set('scale', Math.max(0.8, Math.round((Settings.data.scale - 0.1) * 10) / 10)); renderQuick(); });
    document.getElementById('w-scale-up').addEventListener('click', () => { Settings.set('scale', Math.min(1.6, Math.round((Settings.data.scale + 0.1) * 10) / 10)); renderQuick(); });
    document.getElementById('w-dnd').addEventListener('click', () => { Settings.set('dnd', !Settings.data.dnd); renderQuick(); });
    renderQuick();

    const origClose = win.onClose;
    win.onClose = () => { clearInterval(clockInterval); clearInterval(clipInterval); Host.onWidgetUpdate = null; Host.onClipboard = null; return true; };
    return win;
  }
});

// ================= 设置应用 =================
Apps.register({
  appId: 'settings', name: '设置', icon: Icons.get('settings'), keywords: 'settings 壁纸 强调色 缩放 系统名称',
  launch() {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;height:100%;overflow-y:auto;padding:18px 22px;gap:18px;';

    function section(title) {
      const h = document.createElement('div');
      h.textContent = title;
      h.style.cssText = 'font-size:13px;font-weight:bold;color:var(--accent);border-bottom:1px solid var(--border);padding-bottom:6px;';
      content.appendChild(h);
      return h;
    }

    section('系统');
    const nameRow = document.createElement('div');
    nameRow.className = 'panel-row';
    nameRow.innerHTML = '<span style="width:90px" class="dim">系统名称</span>';
    const nameInput = document.createElement('input');
    nameInput.value = Settings.data.systemName;
    nameInput.style.width = '220px';
    nameInput.addEventListener('change', () => Settings.set('systemName', nameInput.value || 'Aurora OS'));
    nameRow.appendChild(nameInput);
    content.appendChild(nameRow);

    section('壁纸');
    const wpRow = document.createElement('div');
    wpRow.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;';
    const wallpapers = Host.Wallpapers || [
      { name: '暮色湖山', value: 'assets/wallpapers/dusk-lake.png' },
      { name: '晨曦山谷', value: 'assets/wallpapers/dawn-valley.png' },
      { name: '星夜高原', value: 'assets/wallpapers/star-night.png' },
      { name: '沙丘黄昏', value: 'assets/wallpapers/dune-dusk.png' }
    ];
    for (const wp of wallpapers) {
      const el = document.createElement('div');
      el.dataset.testid = 'settings-wallpaper';
      el.dataset.value = wp.value;
      el.style.cssText = `width:120px;height:74px;border-radius:8px;background-image:url("${wp.value}");background-size:cover;border:2px solid ${Settings.data.wallpaper === wp.value ? 'var(--accent)' : 'var(--border)'};cursor:default;position:relative;overflow:hidden`;
      const label = document.createElement('div');
      label.textContent = wp.name;
      label.style.cssText = 'position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,0.55);font-size:11px;text-align:center;padding:2px';
      el.appendChild(label);
      el.addEventListener('click', () => { Settings.set('wallpaper', wp.value); renderWp(); });
      wpRow.appendChild(el);
    }
    content.appendChild(wpRow);
    function renderWp() {
      [...wpRow.children].forEach(el => {
        el.style.border = '2px solid ' + (Settings.data.wallpaper === el.dataset.value ? 'var(--accent)' : 'var(--border)');
      });
    }

    section('强调色');
    const accentRow = document.createElement('div');
    accentRow.style.cssText = 'display:flex;gap:10px;';
    const colors = ['#4fc3f7', '#f2c230', '#e07a5f', '#5ac98a', '#c792ea', '#ef6aa0'];
    for (const c of colors) {
      const b = document.createElement('button');
      b.dataset.testid = 'settings-accent';
      b.dataset.value = c;
      b.style.cssText = `width:30px;height:30px;border-radius:50%;background:${c};border:3px solid ${Settings.data.accent === c ? '#fff' : 'transparent'};padding:0`;
      b.addEventListener('click', () => { Settings.set('accent', c); renderAccent(); });
      accentRow.appendChild(b);
    }
    content.appendChild(accentRow);
    function renderAccent() {
      [...accentRow.children].forEach(b => {
        b.style.border = '3px solid ' + (Settings.data.accent === b.dataset.value ? '#fff' : 'transparent');
      });
    }

    section('界面缩放');
    const scaleRow = document.createElement('div');
    scaleRow.className = 'panel-row';
    const scaleVal = document.createElement('span');
    scaleVal.style.width = '50px';
    const scaleSlider = document.createElement('input');
    scaleSlider.type = 'range'; scaleSlider.min = '80'; scaleSlider.max = '160'; scaleSlider.step = '10';
    scaleSlider.value = String(Math.round(Settings.data.scale * 100));
    scaleSlider.dataset.testid = 'settings-scale';
    scaleSlider.dataset.value = scaleSlider.value;
    scaleSlider.style.flex = '1';
    function renderScale() {
      scaleVal.textContent = Math.round(Settings.data.scale * 100) + '%';
      scaleSlider.value = String(Math.round(Settings.data.scale * 100));
      scaleSlider.dataset.value = scaleSlider.value;
    }
    scaleSlider.addEventListener('input', () => {
      Settings.set('scale', parseInt(scaleSlider.value, 10) / 100);
      renderScale();
    });
    scaleRow.appendChild(scaleSlider);
    scaleRow.appendChild(scaleVal);
    content.appendChild(scaleRow);
    renderScale();

    section('通知');
    const dndRow = document.createElement('div');
    dndRow.className = 'panel-row';
    const dndBtn = document.createElement('button');
    dndBtn.dataset.testid = 'settings-dnd';
    function renderDnd() { dndBtn.textContent = Settings.data.dnd ? '免打扰：开' : '免打扰：关'; }
    dndBtn.addEventListener('click', () => { Settings.set('dnd', !Settings.data.dnd); renderDnd(); });
    renderDnd();
    dndRow.appendChild(dndBtn);
    content.appendChild(dndRow);

    section('关于');
    const about = document.createElement('div');
    about.className = 'dim';
    about.style.fontSize = '12px';
    about.innerHTML = 'Nested OS 1.0 · 递归嵌套图形操作系统<br>根系统由宿主实现，子系统由内核程序驱动。按「操作说明」了解程序格式与系统接口。';
    content.appendChild(about);

    return WM.createWindow({
      appId: 'settings', title: '设置', icon: Icons.get('settings'),
      w: 560, h: 620, contentEl: content
    });
  }
});

})();
