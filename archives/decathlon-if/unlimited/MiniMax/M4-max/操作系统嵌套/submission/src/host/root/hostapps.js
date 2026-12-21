/* 宿主侧：子系统窗口（把子系统的显示表面放进根桌面的窗口）、输入转发、消息泵、跨系统文件拖放 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Host = NOS.Host;
  var Shell = NOS.Shell;
  var Root = NOS.Root;
  var Device = NOS.Device;

  var RA = NOS.RootApps = {
    handlers: {}, systemWins: {}, dismissed: {}, drag: null
  };

  Shell.apps['system-window'] = { title: '子系统', icon: '◈', w: 1040, h: 660 };

  function pixelScale() {
    var s = Shell.settings ? Shell.settings.scale : 1;
    return s * (window.devicePixelRatio || 1);
  }

  function sizeCanvas(sys, body) {
    var w = Math.max(160, Math.floor(body.clientWidth));
    var h = Math.max(120, Math.floor(body.clientHeight));
    var cv = sys.surface.canvas;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    Device.setSurfaceSize(sys, w, h, pixelScale());
  }

  function toLocal(sys, e) {
    var cv = sys.surface.canvas;
    var r = cv.getBoundingClientRect();
    var sx = r.width > 0 ? sys.surface.w / r.width : 1;
    var sy = r.height > 0 ? sys.surface.h / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }

  function forward(sys, type, e) {
    var p = toLocal(sys, e);
    sys.lastMouse = { clientX: e.clientX, clientY: e.clientY };
    var ev = { type: type, x: Math.round(p.x), y: Math.round(p.y), button: e.button || 0 };
    if (type === 'wheel') { ev.dy = e.deltaY; ev.dx = e.deltaX; }
    if (sys.inputQ.length < 200) sys.inputQ.push(ev);
  }

  function forwardKey(sys, type, e) {
    sys.inputQ.push({ type: type, key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey });
  }

  RA.openSystemWindow = function (sysId) {
    var sys = Host.systems[sysId];
    if (!sys) return null;
    if (RA.systemWins[sysId]) {
      var w0 = RA.systemWins[sysId];
      if (w0.min) Shell.restore(w0); else Shell.focusWin(w0);
      return w0;
    }
    var win = Shell.open({
      appId: 'system-window',
      title: sys.name + '（第 ' + (sys.depth + 1) + ' 层）',
      systemId: sysId,
      w: Math.min(1380, window.innerWidth - 120), h: Math.min(820, window.innerHeight - 110),
      x: 96, y: 24,
      build: function (win, body) {
        var cv = sys.surface.canvas;
        cv.className = 'syscanvas';
        cv.setAttribute('data-testid', 'os-desktop');
        cv.setAttribute('data-system-id', sysId);
        body.appendChild(cv);
        win.sys = sys;
        win.onResize = function () { sizeCanvas(sys, body); };
        win.onClose = function () { delete RA.systemWins[sysId]; RA.dismissed[sysId] = sys.uid; };
        win.confirmClose = {
          title: '关闭系统窗口',
          text: '关闭后 ' + sys.name + ' 及其全部后代将停止运行（已保存的快照仍可重新打开）。确定关闭吗？'
        };
        sizeCanvas(sys, body);

        cv.addEventListener('mousedown', function (e) {
          Shell.focusWin(win);
          forward(sys, e.button === 2 ? 'contextmenu' : 'mousedown', e);
          e.preventDefault();
        });
        cv.addEventListener('mousemove', function (e) { forward(sys, 'mousemove', e); });
        cv.addEventListener('mouseup', function (e) {
          if (RA.drag) RA.finishDrag(e);          // 正在跨系统拖放：按指针位置决定落点
          else forward(sys, 'mouseup', e);
        });
        cv.addEventListener('wheel', function (e) { forward(sys, 'wheel', e); e.preventDefault(); }, { passive: false });
        cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        cv.addEventListener('mouseleave', function (e) { forward(sys, 'mouseup', e); });
        cv.addEventListener('dragover', function (e) { e.preventDefault(); });
        cv.addEventListener('drop', function (e) {
          e.preventDefault();
          var txt = e.dataTransfer.getData('text/nos-file');
          if (!txt) return;
          var f = JSON.parse(txt);
          var p = toLocal(sys, e);
          sys.inputQ.push({ type: 'drop', x: Math.round(p.x), y: Math.round(p.y), files: [f] });
        });
      }
    });
    RA.systemWins[sysId] = win;
    return win;
  };

  // ---------------- 跨系统文件拖放（从子系统拖出） ----------------
  RA.startDrag = function (sys, f, e) {
    e = e || sys.lastMouse || { clientX: 0, clientY: 0 };
    RA.drag = { sys: sys, file: f, x: e.clientX, y: e.clientY, ghost: null };
    var g = document.createElement('div');
    g.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;background:#18213a;color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:8px;padding:5px 10px;font-size:12px;box-shadow:0 8px 20px rgba(0,0,0,0.4);';
    g.textContent = '📄 ' + f.name;
    g.style.left = (e.clientX + 12) + 'px';
    g.style.top = (e.clientY + 12) + 'px';
    document.body.appendChild(g);
    RA.drag.ghost = g;
  };
  RA.endDrag = function () {
    if (RA.drag && RA.drag.ghost) RA.drag.ghost.remove();
    RA.drag = null;
  };

  // ---------------- 自动化覆盖层：把子系统画布里的控件映射成带 data-testid 的透明元素 ----------------
  // 画布界面本身没有 DOM 节点；窗口管理程序把控件矩形上报给内核，这里换算到根桌面坐标后
  // 生成透明元素（不拦截鼠标），供自动化定位与点击。
  function sysRect(sys) {
    if (!sys || !sys.surface) return null;
    if (sys.parent === Root.sys) {
      var w = RA.systemWins[sys.id];
      if (!w || w.min) return null;
      var cv = sys.surface.canvas;
      var r = cv.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return null;
      return { x: r.left, y: r.top, scale: r.width / sys.surface.w };
    }
    var pr = sysRect(sys.parent);
    if (!pr) return null;
    var wins = (sys.parent.stats && sys.parent.stats.windows) || [];
    var best = null;
    for (var i = 0; i < wins.length; i++) {
      var ww = wins[i];
      if (ww.sysId !== sys.id || ww.min) continue;
      if (!best || (ww.z || 0) > (best.z || 0)) best = ww;
    }
    if (!best) return null;
    var sc = pr.scale * (best.cw / sys.surface.w);
    return { x: pr.x + pr.scale * best.cx, y: pr.y + pr.scale * best.cy, scale: sc };
  }
  function occluded(sys, winId, x, y) {
    // 同一桌面里被更高层的窗口盖住的控件不暴露
    var wins = (sys.stats && sys.stats.windows) || [];
    var me = null;
    for (var i = 0; i < wins.length; i++) if (wins[i].id === winId) me = wins[i];
    if (!me) return false;
    for (var j = 0; j < wins.length; j++) {
      var o = wins[j];
      if (o.id === winId || o.min) continue;
      if ((o.z || 0) <= (me.z || 0)) continue;
      if (x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) return true;
    }
    return false;
  }
  RA.updateOverlay = function () {
    var box = document.getElementById('overlay');
    if (!box) {
      box = document.createElement('div');
      box.id = 'overlay';
      box.setAttribute('data-testid', 'automation-overlay');
      box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9000;';
      document.body.appendChild(box);
    }
    var want = {};
    var order = [];
    function put(key, testid, x, y, w, h, attrs) {
      want[key] = { testid: testid, x: x, y: y, w: w, h: h, attrs: attrs };
      order.push(key);
    }
    for (var si = 0; si < Host.list.length; si++) {
      var sys = Host.list[si];
      if (sys === Root.sys) continue;
      var R = sysRect(sys);
      if (!R) continue;
      var wins2 = (sys.stats && sys.stats.windows) || [];
      for (var wi = 0; wi < wins2.length; wi++) {
        var w2 = wins2[wi];
        if (w2.min) continue;
        put('w:' + sys.id + ':' + w2.id, 'app-window', R.x + w2.x * R.scale, R.y + w2.y * R.scale, w2.w * R.scale, w2.h * R.scale,
          { 'data-system-id': sys.id, 'data-window-id': String(w2.id), 'data-app-id': w2.appId || 'app', 'data-title': w2.title || '' });
      }
      var ctrls = (sys.stats && sys.stats.controls) || [];
      var seen = {};
      for (var ci = 0; ci < ctrls.length; ci++) {
        var c = ctrls[ci];
        if (!c || !c.id) continue;
        var cx = c.x + c.w / 2, cy = c.y + c.h / 2;
        if (c.win && occluded(sys, c.win, cx, cy)) continue;
        seen[c.id] = (seen[c.id] || 0) + 1;
        var tid = seen[c.id] > 1 ? (c.id + '-' + seen[c.id]) : c.id;
        put('c:' + sys.id + ':' + c.id + ':' + seen[c.id], tid, R.x + c.x * R.scale, R.y + c.y * R.scale, c.w * R.scale, c.h * R.scale,
          { 'data-system-id': sys.id, 'data-window-id': String(c.win || 0), 'data-label': c.label || '', 'data-app-id': (function () {
            for (var k = 0; k < wins2.length; k++) if (wins2[k].id === c.win) return wins2[k].appId || 'app';
            return 'desktop';
          })() });
      }
    }
    // 复用已有元素
    var have = {};
    for (var i = 0; i < box.children.length; i++) {
      var ch = box.children[i];
      have[ch.getAttribute('data-key')] = ch;
    }
    for (var k2 in have) if (!want[k2]) { box.removeChild(have[k2]); delete have[k2]; }
    for (var oi = 0; oi < order.length; oi++) {
      var key = order[oi], d = want[key];
      var e = have[key];
      if (!e) {
        e = document.createElement('div');
        e.setAttribute('data-key', key);
        e.style.cssText = 'position:fixed;pointer-events:none;';
        box.appendChild(e);
      }
      if (e.getAttribute('data-testid') !== d.testid) e.setAttribute('data-testid', d.testid);
      for (var a in d.attrs) { if (e.getAttribute(a) !== d.attrs[a]) e.setAttribute(a, d.attrs[a]); }
      e.style.left = Math.round(d.x) + 'px';
      e.style.top = Math.round(d.y) + 'px';
      e.style.width = Math.max(1, Math.round(d.w)) + 'px';
      e.style.height = Math.max(1, Math.round(d.h)) + 'px';
    }
  };

  // ---------------- 投送窗口（别的系统把窗口投送到根桌面） ----------------
  RA.projWins = {};
  RA.openProjection = function (id, p) {
    if (RA.projWins[id]) return RA.projWins[id];
    var src = Host.systems[p.srcSys];
    var win = Shell.open({
      appId: 'projection',
      title: (p.title || '投送') + ' ← ' + (src ? src.name : p.srcSys),
      w: Math.min(p.w || 640, window.innerWidth - 80),
      h: Math.min((p.h || 360) + 34, window.innerHeight - 120),
      x: 140 + ((Shell.nextId * 30) % 200), y: 90 + ((Shell.nextId * 24) % 120),
      build: function (win2, body) {
        var cv = document.createElement('canvas');
        cv.className = 'syscanvas';
        cv.setAttribute('data-testid', 'projection-view');
        cv.setAttribute('data-projection-id', id);
        cv.style.cssText = 'width:100%;height:100%;display:block;';
        body.appendChild(cv);
        body.style.padding = '0';
        var P = RA.projWins[id] = { id: id, win: win2, canvas: cv, w: 0, h: 0 };
        function fit() {
          var w = Math.max(120, body.clientWidth), h = Math.max(90, body.clientHeight);
          var ps = pixelScale();
          if (P.w === w && P.h === h && cv.width === Math.round(w * ps)) return;
          P.w = w; P.h = h;
          cv.width = Math.round(w * ps); cv.height = Math.round(h * ps);
          Host.projResize(id, w, h);
        }
        win2.onResize = fit;
        win2.onClose = function () {
          delete RA.projWins[id];
          if (Host.projs[id]) {
            // 关掉投送窗口 = 源应用结束投送
            try { Root.call(Root.pid('systems'), 'xsend', [p.srcSys, p.srcPid, { type: 'projClosed', projId: id }]); } catch (e) { }
          }
        };
        fit();
        function local(e) {
          var r = cv.getBoundingClientRect();
          return { x: Math.round((e.clientX - r.left) * (P.w / Math.max(1, r.width))), y: Math.round((e.clientY - r.top) * (P.h / Math.max(1, r.height))) };
        }
        cv.addEventListener('mousedown', function (e) {
          Shell.focusWin(win2);
          var q = local(e);
          Host.projInput(id, { type: 'mousedown', x: q.x, y: q.y, button: e.button || 0 });
          e.preventDefault();
        });
        cv.addEventListener('mousemove', function (e) { var q = local(e); Host.projInput(id, { type: 'mousemove', x: q.x, y: q.y }); });
        cv.addEventListener('mouseup', function (e) { var q = local(e); Host.projInput(id, { type: 'mouseup', x: q.x, y: q.y, button: e.button || 0 }); });
        cv.addEventListener('wheel', function (e) { var q = local(e); Host.projInput(id, { type: 'wheel', x: q.x, y: q.y, dy: e.deltaY, dx: e.deltaX }); e.preventDefault(); }, { passive: false });
      }
    });
    return win;
  };
  RA.closeProjection = function (id, ended) {
    var P = RA.projWins[id];
    if (!P) return;
    delete RA.projWins[id];
    if (ended) Shell.notify('投送已结束：' + P.win.title, 'info');
    var i = Shell.wins.indexOf(P.win);
    if (i >= 0) Shell.wins.splice(i, 1);
    if (P.win.el && P.win.el.parentNode) P.win.el.parentNode.removeChild(P.win.el);
    if (P.win.onClose) P.win.onClose();
    Shell.refreshTaskbar();
  };
  RA.renderProjections = function () {
    for (var id in RA.projWins) {
      var P = RA.projWins[id];
      var p = Host.projs[id];
      if (!p) continue;
      var ps = pixelScale();
      Device.renderViewTo(P.canvas, p.srcSys, p.srcView, P.w, P.h, ps);
      var frozen = Host.isPausedChain(Host.systems[p.srcSys]);
      P.win.titleEl.textContent = (p.title || '投送') + ' ← ' + (Host.systems[p.srcSys] ? Host.systems[p.srcSys].name : p.srcSys) + (frozen ? '（源系统已暂停）' : '');
    }
  };

  // ---------------- 嵌套演示 ----------------
  // 一次创建 root → inner-1 → inner-2 → inner-3，每一层开机时自动创建下一层并开窗
  RA.nestedDemo = function (levels) {
    var n = Math.max(1, Math.min(6, levels || 3));
    var pid = Root.register('systems', '系统管理');
    var r = Root.call(pid, 'systemCreate', ['', { budget: 45000, grant: 45000, chain: n - 1 }]);
    return r;
  };

  Shell.apps.demo = {
    title: '嵌套演示', icon: '🚀', w: 460, h: 330,
    build: function (win, body) {
      body.innerHTML = '';
      body.style.cssText = 'padding:18px 20px;display:flex;flex-direction:column;gap:12px;';
      var h = el('div', '', '一键创建四层嵌套桌面');
      h.style.cssText = 'font-size:16px;font-weight:600;';
      var p = el('div', 'muted', '根系统创建 inner-1，inner-1 开机时创建 inner-2，inner-2 开机时创建 inner-3。' +
        '每一层都是独立的系统：由内核程序 /System/kernel.prog 运行，有自己的文件系统、进程表、窗口管理程序和预算。' +
        '创建后各层窗口自动打开，可以拖动、缩放、暂停、继续或关闭。');
      p.style.cssText = 'font-size:13px;line-height:1.7;';
      var row = el('div', '');
      row.style.cssText = 'display:flex;gap:8px;margin-top:auto;';
      var b3 = el('button', 'btn primary', '创建 3 层子系统');
      b3.setAttribute('data-testid', 'demo-start');
      var b1 = el('button', 'btn', '只创建 1 层');
      b1.setAttribute('data-testid', 'demo-start-one');
      var bClose = el('button', 'btn', '关闭');
      bClose.setAttribute('data-testid', 'demo-close');
      b3.onclick = function () { var r = RA.nestedDemo(3); Shell.notify(r && r.ok ? '已创建 inner-1 → inner-2 → inner-3' : '创建失败', r && r.ok ? 'info' : 'error'); };
      b1.onclick = function () { var r = RA.nestedDemo(1); Shell.notify(r && r.ok ? '已创建 inner-1' : '创建失败', r && r.ok ? 'info' : 'error'); };
      bClose.onclick = function () { Shell.close(win); };
      row.appendChild(b3); row.appendChild(b1); row.appendChild(bClose);
      body.appendChild(h); body.appendChild(p); body.appendChild(row);
    }
  };

  // ---------------- 消息泵 ----------------
  RA.onStep = function () {
    if (!Root.sys || !Root.sys.kernelTask) return;
    // 开机自带的嵌套链：根系统的子系统一出现就开窗
    for (var si = 0; si < Host.list.length; si++) {
      var hs = Host.list[si];
      if (hs.parent !== Root.sys || RA.systemWins[hs.id] || hs.state === 'closed') continue;
      if (RA.dismissed[hs.id] && RA.dismissed[hs.id] === hs.uid) continue;   // 用户自己关掉了这个窗口
      RA.dismissed[hs.id] = hs.uid;
      RA.openSystemWindow(hs.id);
    }
    for (var dk in RA.dismissed) if (!Host.systems[dk]) delete RA.dismissed[dk];
    for (var appId in Root.pids) {
      var h = RA.handlers[appId];
      if (!h) continue;
      var msgs;
      try { msgs = Root.invoke('hostDrain', [Root.pids[appId]]); } catch (e) { continue; }
      if (msgs && msgs.length) {
        for (var i = 0; i < msgs.length; i++) {
          try { h(msgs[i].msg, msgs[i].from); } catch (e2) { }
        }
      }
    }
  };

  var overlayTick = 0;
  RA.onFrame = function () {
    RA.renderProjections();
    if (++overlayTick % 6 === 0) RA.updateOverlay();
    if (RA.drag && RA.drag.ghost) {
      RA.drag.ghost.style.left = (RA.drag.x + 12) + 'px';
      RA.drag.ghost.style.top = (RA.drag.y + 12) + 'px';
    }
  };

  // 文档级鼠标：处理从子系统拖出文件
  window.addEventListener('mousemove', function (e) {
    if (RA.drag) {
      RA.drag.x = e.clientX; RA.drag.y = e.clientY;
      if (RA.drag.ghost) { RA.drag.ghost.style.left = (e.clientX + 12) + 'px'; RA.drag.ghost.style.top = (e.clientY + 12) + 'px'; }
    } else if (RA.press) {
      var dx = e.clientX - RA.press.x, dy = e.clientY - RA.press.y;
      if (dx * dx + dy * dy > 36) {
        var f = RA.press.file;
        RA.press = null;
        RA.startDrag(Root.sys, f, e);
      }
    }
  });
  // 拖放收尾：按指针下的元素决定落点（根桌面的文件管理器 / 别的系统窗口）。
  // 鼠标按下后的后续事件由按下时的元素接收，所以子系统画布的 mouseup 也要走这里。
  RA.finishDrag = function (e) {
    RA.press = null;
    if (!RA.drag) return false;
    var d = RA.drag;
    var target = document.elementFromPoint(e.clientX, e.clientY);
    RA.endDrag();
    // 告诉来源系统拖放结束（不管落在哪里），否则它的窗口管理程序会一直等在“拖出”状态
    if (d.sys && d.sys !== Root.sys && d.sys.inputQ) d.sys.inputQ.push({ type: 'dragEnd' });
    if (!target) return true;
    var winEl = target.closest ? target.closest('.app-window') : null;
    if (winEl && winEl.getAttribute('data-app-id') === 'files') {
      var wid = winEl.getAttribute('data-window-id');
      var itemEl = target.closest ? target.closest('.fileitem') : null;
      var destDir = null;
      if (itemEl && itemEl.getAttribute('data-file-type') === 'dir') destDir = itemEl.getAttribute('data-file-path');
      for (var i = 0; i < Shell.wins.length; i++) {
        if (Shell.wins[i].id === wid && Shell.wins[i].filesDrop) { Shell.wins[i].filesDrop(d.file, destDir); break; }
      }
      return true;
    }
    var cv = target.closest ? target.closest('canvas.syscanvas') : null;
    if (cv) {
      var sid = cv.getAttribute('data-system-id');
      var sys = Host.systems[sid];
      if (sys && sys !== d.sys) {
        var p = toLocal(sys, e);
        sys.inputQ.push({ type: 'drop', x: Math.round(p.x), y: Math.round(p.y), files: [d.file] });
      }
    }
    return true;
  };
  window.addEventListener('mouseup', function (e) { RA.finishDrag(e); });

  // 键盘：焦点在子系统窗口时把按键送到该系统
  window.addEventListener('keydown', function (e) {
    var f = Shell.focus;
    if (f && f.sys && !f.min) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      forwardKey(f.sys, 'keydown', e);
      if (e.key === 'Escape') e.preventDefault();
    }
  });
  window.addEventListener('keyup', function (e) {
    var f = Shell.focus;
    if (f && f.sys && !f.min) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      forwardKey(f.sys, 'keyup', e);
    }
  });
})();
