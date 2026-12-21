/* 根系统桌面外壳（宿主实现）：壁纸、图标、任务栏、开始菜单、窗口、菜单与通知 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Shell = NOS.Shell = {
    wins: [], nextId: 1, zTop: 10, focus: null, apps: {}, settings: null, notifs: [], dnd: false
  };

  var WALLPAPERS = [
    { id: 'lake', name: '湖畔晨曦（默认）', file: '../assets/wallpaper.svg' },
    { id: 'dusk', name: '暮色山脊', file: '../assets/wallpaper-dusk.svg' },
    { id: 'grid', name: '深空网格', file: '../assets/wallpaper-grid.svg' }
  ];
  Shell.WALLPAPERS = WALLPAPERS;

  var DEFAULTS = { name: 'outer', wallpaper: 'lake', accent: '#4f8cff', scale: 1, dnd: false };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  Shell.el = el;
  Shell.$ = $;

  Shell.loadSettings = function (s) {
    Shell.settings = Object.assign({}, DEFAULTS, s || {});
    Shell.applySettings();
  };
  Shell.applySettings = function () {
    var s = Shell.settings;
    document.documentElement.style.setProperty('--accent', s.accent);
    var w = WALLPAPERS[0];
    for (var i = 0; i < WALLPAPERS.length; i++) if (WALLPAPERS[i].id === s.wallpaper) w = WALLPAPERS[i];
    $('wallpaper').style.backgroundImage = 'url(' + w.file + ')';
    var root = $('root');
    root.style.zoom = String(s.scale);
    document.title = 'Nested OS · ' + s.name;
    if (NOS.Root && NOS.Root.sys) NOS.Root.setSystemName(s.name);
    Shell.refreshTaskbar();
  };
  Shell.saveSettings = function () {
    if (window.nosHost) window.nosHost.writeData('settings.json', JSON.stringify(Shell.settings));
  };

  // ---------------- 窗口 ----------------
  Shell.open = function (opts) {
    var app = Shell.apps[opts.appId] || {};
    var id = 'w' + (Shell.nextId++);
    var w = Math.min(opts.w || app.w || 760, window.innerWidth - 20);
    var h = Math.min(opts.h || app.h || 520, window.innerHeight - 70);
    var win = {
      id: id, appId: opts.appId, title: opts.title || app.title || opts.appId,
      x: opts.x !== undefined ? opts.x : 60 + ((Shell.nextId * 28) % 160),
      y: opts.y !== undefined ? opts.y : 40 + ((Shell.nextId * 22) % 100),
      w: w, h: h, min: false, max: false, z: ++Shell.zTop, el: null, body: null,
      onClose: null, onResize: null, systemId: opts.systemId || 'outer', saved: null, app: app
    };
    var e = el('div', 'app-window');
    e.setAttribute('data-testid', 'app-window');
    e.setAttribute('data-app-id', opts.appId);
    e.setAttribute('data-window-id', id);
    e.setAttribute('data-system-id', win.systemId);
    var tb = el('div', 'titlebar');
    tb.setAttribute('data-testid', 'window-titlebar');
    var ic = el('div', 'ticon', app.icon || '▣');
    var tt = el('div', 'ttitle', win.title);
    tt.setAttribute('data-testid', 'window-title');
    var btns = el('div', 'tbtns');
    var bMin = el('button', '', '–'); bMin.setAttribute('data-testid', 'window-minimize'); bMin.title = '最小化';
    var bMax = el('button', '', '□'); bMax.setAttribute('data-testid', 'window-maximize'); bMax.title = '最大化';
    var bClose = el('button', 'close', '×'); bClose.setAttribute('data-testid', 'window-close'); bClose.title = '关闭';
    btns.appendChild(bMin); btns.appendChild(bMax); btns.appendChild(bClose);
    tb.appendChild(ic); tb.appendChild(tt); tb.appendChild(btns);
    var body = el('div', 'wbody');
    body.setAttribute('data-testid', 'window-resize');
    e.appendChild(tb); e.appendChild(body);
    var rz = el('div', 'resizer'); e.appendChild(rz);
    var rze = el('div', 'resizer e'); e.appendChild(rze);
    var rzs = el('div', 'resizer s'); e.appendChild(rzs);
    win.el = e; win.body = body; win.titleEl = tt;
    $('windows').appendChild(e);
    Shell.wins.push(win);
    Shell.place(win);
    Shell.focusWin(win);

    bMin.onclick = function (ev) { ev.stopPropagation(); Shell.minimize(win); };
    bMax.onclick = function (ev) { ev.stopPropagation(); Shell.toggleMax(win); };
    bClose.onclick = function (ev) { ev.stopPropagation(); Shell.close(win); };
    e.addEventListener('mousedown', function () { Shell.focusWin(win); });
    tb.addEventListener('mousedown', function (ev) { startDrag(win, ev); });
    tb.addEventListener('dblclick', function () { Shell.toggleMax(win); });
    rz.addEventListener('mousedown', function (ev) { startResize(win, ev, 'se'); });
    rze.addEventListener('mousedown', function (ev) { startResize(win, ev, 'e'); });
    rzs.addEventListener('mousedown', function (ev) { startResize(win, ev, 's'); });

    if (opts.build) opts.build(win, body, opts);
    else if (app.build) app.build(win, body, opts);
    Shell.refreshTaskbar();
    return win;
  };

  Shell.place = function (win) {
    var s = win.el.style;
    s.left = win.x + 'px'; s.top = win.y + 'px';
    s.width = win.w + 'px'; s.height = win.h + 'px';
    s.zIndex = win.z;
    if (win.onResize) win.onResize(win);
  };

  Shell.focusWin = function (win) {
    if (Shell.focus === win && !win.min) return;
    Shell.focus = win;
    win.z = ++Shell.zTop;
    win.el.style.zIndex = win.z;
    for (var i = 0; i < Shell.wins.length; i++) Shell.wins[i].el.classList.toggle('active', Shell.wins[i] === win);
    Shell.refreshTaskbar();
  };

  Shell.minimize = function (win) {
    win.min = true;
    win.el.classList.add('min');
    if (Shell.focus === win) {
      Shell.focus = null;
      var best = null;
      for (var i = 0; i < Shell.wins.length; i++) {
        var w = Shell.wins[i];
        if (!w.min && (!best || w.z > best.z)) best = w;
      }
      if (best) Shell.focusWin(best);
    }
    Shell.refreshTaskbar();
  };

  Shell.restore = function (win) {
    win.min = false;
    win.el.classList.remove('min');
    Shell.focusWin(win);
  };

  Shell.toggleMax = function (win) {
    if (!win.max) {
      win.saved = { x: win.x, y: win.y, w: win.w, h: win.h };
      win.x = 0; win.y = 0; win.w = window.innerWidth; win.h = window.innerHeight - 44;
      win.max = true;
    } else {
      var s = win.saved || { x: 60, y: 40, w: 760, h: 520 };
      win.x = s.x; win.y = s.y; win.w = s.w; win.h = s.h; win.max = false;
    }
    Shell.place(win);
    Shell.refreshTaskbar();
  };

  Shell.close = function (win, force) {
    var doClose = function () {
      var i = Shell.wins.indexOf(win);
      if (i >= 0) Shell.wins.splice(i, 1);
      if (win.el.parentNode) win.el.parentNode.removeChild(win.el);
      if (win.onClose) win.onClose(win);
      if (Shell.focus === win) {
        Shell.focus = null;
        var best = null;
        for (var j = 0; j < Shell.wins.length; j++) if (!Shell.wins[j].min && (!best || Shell.wins[j].z > best.z)) best = Shell.wins[j];
        if (best) Shell.focusWin(best);
      }
      Shell.refreshTaskbar();
    };
    if (force) { doClose(); return; }
    if (win.confirmClose && win.confirmClose.buttons) {
      // 多选一（例如 保存 / 不保存 / 取消）
      Shell.choose(win.confirmClose.title || '确认', win.confirmClose.text, win.confirmClose.buttons, function (i) {
        if (win.confirmClose.onPick) win.confirmClose.onPick(i, doClose);
        else if (i === 0) doClose();
      });
    } else if (win.confirmClose) {
      Shell.confirm(win.confirmClose.title || '确认', win.confirmClose.text, function (ok) { if (ok) doClose(); });
    } else doClose();
  };

  Shell.choose = function (title, text, buttons, cb) {
    var d = el('div', 'modal');
    d.style.cssText = 'position:absolute;inset:0;background:rgba(8,12,24,0.45);display:flex;align-items:center;justify-content:center;z-index:9800;';
    var box = el('div', '');
    box.style.cssText = 'background:#18213a;border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:18px 20px;min-width:340px;max-width:480px;box-shadow:0 24px 60px rgba(0,0,0,0.6);';
    var h = el('div', '', title); h.style.cssText = 'font-size:15px;font-weight:600;margin-bottom:8px;';
    var p = el('div', '', text); p.style.cssText = 'font-size:13px;color:#b9c6e4;line-height:1.6;margin-bottom:16px;';
    var row = el('div', ''); row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    box.appendChild(h); box.appendChild(p); box.appendChild(row);
    buttons.forEach(function (b, i) {
      var e = el('button', 'btn' + (b.primary ? ' primary' : ''), b.label);
      if (b.testid) e.setAttribute('data-testid', b.testid);
      e.onclick = function () { d.remove(); cb(i); };
      row.appendChild(e);
    });
    d.appendChild(box);
    $('desktop').appendChild(d);
  };

  Shell.confirm = function (title, text, cb) {
    var d = el('div', 'modal');
    d.style.cssText = 'position:absolute;inset:0;background:rgba(8,12,24,0.45);display:flex;align-items:center;justify-content:center;z-index:9800;';
    var box = el('div', '');
    box.style.cssText = 'background:#18213a;border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:18px 20px;min-width:320px;max-width:460px;box-shadow:0 24px 60px rgba(0,0,0,0.6);';
    var h = el('div', '', title); h.style.cssText = 'font-size:15px;font-weight:600;margin-bottom:8px;';
    var p = el('div', '', text); p.style.cssText = 'font-size:13px;color:#b9c6e4;line-height:1.6;margin-bottom:16px;';
    var row = el('div', ''); row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    var cancel = el('button', 'btn', '取消');
    var okb = el('button', 'btn primary', '确定');
    row.appendChild(cancel); row.appendChild(okb);
    box.appendChild(h); box.appendChild(p); box.appendChild(row);
    d.appendChild(box);
    $('desktop').appendChild(d);
    cancel.onclick = function () { d.remove(); cb(false); };
    okb.onclick = function () { d.remove(); cb(true); };
  };

  Shell.prompt = function (title, label, def, cb) {
    var d = el('div', 'modal');
    d.style.cssText = 'position:absolute;inset:0;background:rgba(8,12,24,0.45);display:flex;align-items:center;justify-content:center;z-index:9800;';
    var box = el('div', '');
    box.style.cssText = 'background:#18213a;border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:18px 20px;min-width:340px;';
    var h = el('div', '', title); h.style.cssText = 'font-size:15px;font-weight:600;margin-bottom:10px;';
    var l = el('div', '', label); l.style.cssText = 'font-size:13px;color:#b9c6e4;margin-bottom:6px;';
    var inp = el('input', 'ipt'); inp.style.cssText = 'width:100%;height:32px;margin-bottom:14px;'; inp.value = def || '';
    var row = el('div', ''); row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    var cancel = el('button', 'btn', '取消');
    var okb = el('button', 'btn primary', '确定');
    row.appendChild(cancel); row.appendChild(okb);
    box.appendChild(h); box.appendChild(l); box.appendChild(inp); box.appendChild(row);
    d.appendChild(box);
    $('desktop').appendChild(d);
    inp.focus();
    cancel.onclick = function () { d.remove(); cb(null); };
    okb.onclick = function () { d.remove(); cb(inp.value); };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { d.remove(); cb(inp.value); } if (e.key === 'Escape') { d.remove(); cb(null); } });
  };

  // ---------------- 拖动与缩放 ----------------
  function scaleOf() { return Shell.settings ? Shell.settings.scale : 1; }

  function startDrag(win, ev) {
    if (ev.target.tagName === 'BUTTON') return;
    Shell.focusWin(win);
    var sx = ev.clientX, sy = ev.clientY, ox = win.x, oy = win.y, moved = false;
    var hint = $('snaphint');
    function mv(e) {
      var dx = (e.clientX - sx) / scaleOf(), dy = (e.clientY - sy) / scaleOf();
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      if (win.max) {
        win.max = false;
        var s = win.saved || { w: 760, h: 520 };
        win.w = s.w; win.h = s.h;
        ox = win.x = Math.max(0, Math.min(window.innerWidth - 80, e.clientX / scaleOf() - win.w / 2));
        oy = win.y = Math.max(0, e.clientY / scaleOf() - 15);
        Shell.place(win);
      }
      win.x = Math.max(-win.w + 80, Math.min(window.innerWidth - 80, ox + dx));
      win.y = Math.max(0, Math.min(window.innerHeight - 74, oy + dy));
      Shell.place(win);
      var w = window.innerWidth, h = window.innerHeight - 44;
      if (e.clientX < 10) { hint.style.display = 'block'; hint.style.left = '0'; hint.style.top = '0'; hint.style.width = (w / 2 / scaleOf()) + 'px'; hint.style.height = (h / scaleOf()) + 'px'; }
      else if (e.clientX > window.innerWidth - 10) { hint.style.display = 'block'; hint.style.left = (w / 2 / scaleOf()) + 'px'; hint.style.top = '0'; hint.style.width = (w / 2 / scaleOf()) + 'px'; hint.style.height = (h / scaleOf()) + 'px'; }
      else hint.style.display = 'none';
    }
    function up(e) {
      window.removeEventListener('mousemove', mv);
      window.removeEventListener('mouseup', up);
      hint.style.display = 'none';
      if (!moved) return;
      if (e.clientX < 10) { win.saved = { x: win.x, y: win.y, w: win.w, h: win.h }; win.x = 0; win.y = 0; win.w = window.innerWidth / 2 / scaleOf(); win.h = (window.innerHeight - 44) / scaleOf(); win.max = false; Shell.place(win); }
      else if (e.clientX > window.innerWidth - 10) { win.saved = { x: win.x, y: win.y, w: win.w, h: win.h }; win.x = window.innerWidth / 2 / scaleOf(); win.y = 0; win.w = window.innerWidth / 2 / scaleOf(); win.h = (window.innerHeight - 44) / scaleOf(); win.max = false; Shell.place(win); }
      Shell.refreshTaskbar();
    }
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  }

  function startResize(win, ev, mode) {
    ev.stopPropagation();
    Shell.focusWin(win);
    var sx = ev.clientX, sy = ev.clientY, ow = win.w, oh = win.h;
    function mv(e) {
      var dx = (e.clientX - sx) / scaleOf(), dy = (e.clientY - sy) / scaleOf();
      if (mode.indexOf('e') >= 0) win.w = Math.max(260, ow + dx);
      if (mode.indexOf('s') >= 0) win.h = Math.max(180, oh + dy);
      win.max = false;
      Shell.place(win);
    }
    function up() {
      window.removeEventListener('mousemove', mv);
      window.removeEventListener('mouseup', up);
    }
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  }

  // ---------------- 任务栏 / 开始菜单 ----------------
  var PINS = ['files', 'spreadsheet', 'editor', 'browser', 'tasks', 'systems'];
  Shell.refreshTaskbar = function () {
    var tb = $('taskbar');
    if (!tb) return;
    tb.innerHTML = '';
    var st = el('button', 'start', '开始');
    st.setAttribute('data-testid', 'start-toggle');
    st.onclick = function (e) { e.stopPropagation(); Shell.toggleStart(); };
    tb.appendChild(st);
    PINS.forEach(function (id) {
      var app = Shell.apps[id];
      if (!app) return;
      var b = el('button', 'pin', app.icon || '▣');
      b.title = app.title;
      b.setAttribute('data-testid', 'pin-' + id);
      b.onclick = function () { Shell.launch(id); };
      tb.appendChild(b);
    });
    var items = el('div', 'items');
    Shell.wins.forEach(function (w) {
      var it = el('div', 'titem' + (Shell.focus === w && !w.min ? ' active' : ''));
      it.setAttribute('data-testid', 'taskbar-item');
      it.setAttribute('data-window-id', w.id);
      var dot = el('span', 'dot');
      var t = el('span', '', w.title);
      it.appendChild(dot); it.appendChild(t);
      it.onclick = function () {
        if (w.min) Shell.restore(w);
        else if (Shell.focus === w) Shell.minimize(w);
        else Shell.focusWin(w);
      };
      items.appendChild(it);
    });
    tb.appendChild(items);
    var tray = el('div', 'tray');
    var sysBtn = el('button', 'tbtn', '◈');
    sysBtn.title = '系统管理';
    sysBtn.setAttribute('data-testid', 'tray-systems');
    sysBtn.onclick = function () { Shell.launch('systems'); };
    var nb = el('button', 'tbtn', '🔔');
    nb.title = '通知中心';
    nb.setAttribute('data-testid', 'notifications-toggle');
    nb.onclick = function (e) { e.stopPropagation(); Shell.togglePanel('notifications'); };
    var wb = el('button', 'tbtn', '☰');
    wb.title = '小组件';
    wb.setAttribute('data-testid', 'widgets-toggle');
    wb.onclick = function (e) { e.stopPropagation(); Shell.togglePanel('widgets'); };
    var clock = el('div', 'clock');
    var now = new Date();
    var hh = now.getHours(), mm = now.getMinutes();
    var b1 = el('b', '', (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm);
    var b2 = el('span', '', (now.getMonth() + 1) + '月' + now.getDate() + '日');
    clock.appendChild(b1); clock.appendChild(b2);
    tray.appendChild(sysBtn); tray.appendChild(wb); tray.appendChild(nb); tray.appendChild(clock);
    tb.appendChild(tray);
  };

  Shell.toggleStart = function (force) {
    var m = $('startmenu');
    var open = force !== undefined ? force : !m.classList.contains('open');
    if (open) {
      m.innerHTML = '';
      var h = el('h4', '', '开始');
      var search = el('input', 'search');
      search.placeholder = '查找应用';
      search.setAttribute('data-testid', 'start-search');
      m.appendChild(h); m.appendChild(search);
      var list = el('div', '');
      m.appendChild(list);
      var render = function (q) {
        list.innerHTML = '';
        Object.keys(Shell.apps).forEach(function (id) {
          var app = Shell.apps[id];
          if (app.hidden) return;
          if (q && app.title.indexOf(q) < 0 && id.indexOf(q) < 0) return;
          var a = el('div', 'app');
          a.setAttribute('data-testid', 'launch-' + id);
          a.setAttribute('data-app-id', id);
          var ic = el('div', 'ic', app.icon || '▣');
          var t = el('div', '', app.title);
          a.appendChild(ic); a.appendChild(t);
          a.onclick = function () { Shell.launch(id); Shell.toggleStart(false); };
          list.appendChild(a);
        });
      };
      render('');
      search.oninput = function () { render(search.value); };
      var foot = el('div', 'sysname');
      foot.appendChild(el('span', '', (Shell.settings ? Shell.settings.name : 'outer') + ' · 根系统'));
      foot.appendChild(el('span', '', '第 1 层'));
      m.appendChild(foot);
      m.classList.add('open');
      setTimeout(function () { search.focus(); }, 10);
    } else m.classList.remove('open');
  };

  Shell.launch = function (id, opts) {
    var app = Shell.apps[id];
    if (!app) return null;
    if (app.singleton) {
      for (var i = 0; i < Shell.wins.length; i++) {
        if (Shell.wins[i].appId === id) { Shell.restore(Shell.wins[i]); Shell.focusWin(Shell.wins[i]); return Shell.wins[i]; }
      }
    }
    return Shell.open(Object.assign({ appId: id }, opts || {}));
  };

  Shell.showContext = function (x, y, items) {
    var m = $('ctxmenu');
    m.innerHTML = '';
    items.forEach(function (it) {
      if (it.sep) { m.appendChild(el('div', 'sep')); return; }
      var d = el('div', 'mi', it.label);
      d.setAttribute('data-testid', it.testid || ('ctx-' + items.indexOf(it)));
      d.onclick = function () { m.style.display = 'none'; it.act(); };
      m.appendChild(d);
    });
    m.style.display = 'block';
    m.style.left = Math.min(x, window.innerWidth - 200) + 'px';
    m.style.top = Math.min(y, window.innerHeight - 60 - items.length * 30) + 'px';
  };
  Shell.hideContext = function () { $('ctxmenu').style.display = 'none'; };

  // ---------------- 通知 ----------------
  Shell.notify = function (text, kind) {
    if (Shell.settings && Shell.settings.dnd) {
      Shell.notifs.push({ t: Date.now(), text: text, kind: kind || 'info', read: false });
      return;
    }
    Shell.notifs.push({ t: Date.now(), text: text, kind: kind || 'info', read: false });
    var t = el('div', 'toast', text);
    t.setAttribute('data-testid', 'toast');
    $('toasts').appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 4200);
    if (Shell.panelOpen === 'notifications') Shell.renderPanel('notifications');
  };

  Shell.togglePanel = function (name) {
    var p = $('panels');
    if (Shell.panelOpen === name) { p.innerHTML = ''; Shell.panelOpen = null; return; }
    Shell.panelOpen = name;
    Shell.renderPanel(name);
  };

  Shell.renderPanel = function (name) {
    var p = $('panels');
    p.innerHTML = '';
    var box = el('div', 'panel open');
    box.setAttribute('data-testid', name === 'notifications' ? 'notification-panel' : 'widgets-panel');
    if (name === 'notifications') {
      box.setAttribute('data-testid', 'widgets-notifications');
      var h = el('h3', '', '通知中心');
      box.appendChild(h);
      var row = el('div', 'row');
      var dnd = el('input'); dnd.type = 'checkbox'; dnd.checked = !!(Shell.settings && Shell.settings.dnd);
      dnd.setAttribute('data-testid', 'dnd-toggle');
      dnd.onchange = function () { Shell.settings.dnd = dnd.checked; Shell.saveSettings(); };
      row.appendChild(dnd); row.appendChild(el('span', '', '免打扰'));
      var clr = el('button', 'btn', '清空');
      clr.style.marginLeft = 'auto';
      clr.onclick = function () { Shell.notifs = []; Shell.renderPanel('notifications'); };
      row.appendChild(clr);
      box.appendChild(row);
      if (!Shell.notifs.length) box.appendChild(el('div', 'muted', '暂无通知'));
      Shell.notifs.slice().reverse().forEach(function (n) {
        var d = el('div', '');
        d.style.cssText = 'padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.06);margin-bottom:6px;font-size:13px;';
        d.textContent = n.text;
        box.appendChild(d);
      });
    } else if (NOS.Widgets) {
      NOS.Widgets.build(box);
    }
    p.appendChild(box);
  };

  // ---------------- 桌面图标 ----------------
  Shell.buildIcons = function () {
    var box = $('icons');
    box.innerHTML = '';
    var list = ['files', 'spreadsheet', 'editor', 'browser', 'widgets', 'tasks', 'settings', 'systems', 'demo', 'manual'];
    list.forEach(function (id) {
      var app = Shell.apps[id];
      if (!app) return;
      var d = el('div', 'desk-icon');
      d.setAttribute('data-testid', 'desktop-icon');
      d.setAttribute('data-app-id', id);
      var ic = el('div', 'ic', app.icon || '▣');
      var lb = el('div', 'lb', app.title);
      d.appendChild(ic); d.appendChild(lb);
      var last = 0;
      d.addEventListener('click', function (e) {
        e.stopPropagation();
        var all = box.querySelectorAll('.desk-icon');
        for (var i = 0; i < all.length; i++) all[i].classList.remove('sel');
        d.classList.add('sel');
      });
      d.addEventListener('dblclick', function (e) { e.stopPropagation(); Shell.launch(id); });
      box.appendChild(d);
    });
  };

  Shell.init = function () {
    Shell.loadSettings(window.__nosSettings || null);
    Shell.buildIcons();
    Shell.refreshTaskbar();
    var desk = $('desktop');
    desk.addEventListener('mousedown', function (e) {
      if (e.target === desk || e.target.id === 'wallpaper' || e.target.id === 'icons') {
        Shell.toggleStart(false);
        Shell.hideContext();
        if (Shell.panelOpen) { $('panels').innerHTML = ''; Shell.panelOpen = null; }
      }
    });
    desk.addEventListener('contextmenu', function (e) {
      if (e.target.closest && e.target.closest('.app-window')) return;
      e.preventDefault();
      Shell.showContext(e.clientX, e.clientY, [
        { label: '打开文件管理器', testid: 'ctx-files', act: function () { Shell.launch('files'); } },
        { label: '打开电子表格', testid: 'ctx-sheet', act: function () { Shell.launch('spreadsheet'); } },
        { sep: true },
        { label: '新建子系统', testid: 'ctx-newsys', act: function () { Shell.launch('systems'); } },
        { label: '刷新桌面', testid: 'ctx-refresh', act: function () { Shell.buildIcons(); } }
      ]);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { Shell.toggleStart(false); Shell.hideContext(); }
    });
    window.addEventListener('resize', function () {
      Shell.wins.forEach(function (w) {
        if (w.max) { w.w = window.innerWidth; w.h = window.innerHeight - 44; Shell.place(w); }
      });
    });
    setInterval(function () { Shell.refreshTaskbar(); }, 20000);
  };
})();
