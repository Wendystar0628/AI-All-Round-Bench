/* 启动与主循环：创建根系统、驱动逻辑步、渲染表面、提供 window.bench 接口 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var Host = NOS.Host;
  var Shell = NOS.Shell;
  var vm = NOS.vm;

  var Root = NOS.Root;

  // ---------------- 主循环 ----------------
  var STEP_MS = 1000 / 60;
  var last = 0, acc = 0;

  function stepOnce() {
    Root.flushCharges();
    if (Root.paused) return;
    Host.stepRoot();
    if (NOS.RootApps && NOS.RootApps.onStep) NOS.RootApps.onStep();
  }

  function frame() {
    var now = performance.now();
    if (!last) last = now;
    var dt = Math.min(120, now - last);
    last = now;
    acc += dt * Root.rate;
    var n = 0;
    while (acc >= STEP_MS && n < 8) { stepOnce(); acc -= STEP_MS; n++; }
    if (acc > STEP_MS * 8) acc = 0;
    if (n > 0 || NOS.Device.forceRender) {
      NOS.Device.forceRender = false;
      NOS.Device.renderAll();
    }
    if (NOS.RootApps && NOS.RootApps.onFrame) NOS.RootApps.onFrame();
  }

  // ---------------- 启动 ----------------
  function bootRoot() {
    Root.pids = {}; Root.charges = {}; Root.pendingNote = 0;
    var sys = Host.createRoot(NOS.SEED, {
      name: (Shell.settings && Shell.settings.name) || 'outer',
      budget: 90000, chain: 0
    });
    Root.sys = sys;
    Root.rate = 1; Root.paused = false;
    // 预热：让内核完成启动并把窗口管理器拉起来
    for (var i = 0; i < 4; i++) Host.stepRoot();
  }

  function start() {
    Shell.init();
    bootRoot();
    Root.running = true;
    setInterval(frame, 8);
  }

  // ---------------- window.bench ----------------
  var benchReady = false;
  window.bench = {
    version: 1,
    ready: function () {
      return new Promise(function (resolve) {
        var n = 0;
        (function wait() {
          if (benchReady || n++ > 200) resolve({ ok: true, version: 1 });
          else setTimeout(wait, 50);
        })();
      });
    },
    reset: function () {
      // 关闭全部应用与子系统实例，恢复预置文件与默认设置，重置实例编号
      Shell.wins.slice().forEach(function (w) { Shell.close(w, true); });
      Shell.wins = [];
      document.getElementById('windows').innerHTML = '';
      Host.reset();
      Host.counter = 0;
      Shell.loadSettings(null);
      Shell.saveSettings();
      Shell.buildIcons();
      bootRoot();
      NOS.Device.forceRender = true;
      return Promise.resolve({ ok: true });
    },
    inspect: function () {
      var out = { systems: [], windows: [], browsers: [], players: [], charts: [], projections: [] };
      Host.list.forEach(function (s) {
        out.systems.push({
          id: s.id, parentId: s.parentId, name: s.name,
          state: s.state === 'running' && s.paused ? 'paused' : s.state,
          depth: s.depth, time: s.time, rate: s.rate, paused: s.paused
        });
        var st = s.stats || {};
        if (st.windows) st.windows.forEach(function (w) { out.windows.push(w); });
        if (st.players) st.players.forEach(function (p) { p.systemId = s.id; out.players.push(p); });
        if (st.charts) st.charts.forEach(function (c) { c.systemId = s.id; out.charts.push(c); });
      });
      Shell.wins.forEach(function (w) {
        out.windows.push({
          id: w.id, systemId: w.systemId, appId: w.appId, title: w.title,
          state: w.min ? 'minimized' : (w.max ? 'maximized' : 'normal')
        });
      });
      for (var id in Host.projs) {
        var p = Host.projs[id];
        var src = Host.systems[p.srcSys];
        out.projections.push({
          windowId: p.windowId || ('proj-' + id), systemId: p.dstSys, sourceSystemId: p.srcSys,
          sourceWindowId: p.srcWin || '', sourceAppId: p.srcApp || 'player', state: p.state,
          frozen: src ? Host.isPausedChain(src) : false
        });
      }
      if (NOS.Browser) out.browsers = NOS.Browser.inspect();
      return out;
    }
  };

  // 异步读取数据目录里的设置后启动
  var boot = function () {
    var go = function (settings) {
      window.__nosSettings = settings;
      start();
      benchReady = true;
    };
    if (window.nosHost) {
      window.nosHost.readData('settings.json').then(function (txt) {
        var s = null;
        try { s = txt ? JSON.parse(txt) : null; } catch (e) { s = null; }
        go(s);
      }).catch(function () { go(null); });
    } else go(null);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
