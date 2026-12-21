/* 动态路由塔防 · 主程序：应用状态、实时循环、关卡与演示的切换 */
(function (g) {
  'use strict';
  var TD = g.TD, STEP = 1 / 60;
  var BACKDROP = {
    intranet: [['interceptor', 9, 6, 180], ['sandbox', 9, 7], ['firewall', 8, 8], ['interceptor', 7, 8, 0], ['repair', 7, 6], ['interceptor', 7, 2, -90], ['firewall', 12, 3], ['sandbox', 10, 3]],
    backbone: [['interceptor', 2, 4, 0], ['interceptor', 4, 4, 180], ['firewall', 3, 5], ['sandbox', 2, 8], ['interceptor', 4, 8, 180], ['firewall', 3, 8], ['repair', 4, 7], ['interceptor', 14, 8, 180], ['sandbox', 12, 8]],
    airgap: [['interceptor', 3, 4, 0], ['sandbox', 3, 5], ['interceptor', 3, 8, 0], ['interceptor', 15, 5, 180], ['sandbox', 15, 4], ['firewall', 14, 7], ['interceptor', 15, 8, 180], ['repair', 15, 7]]
  };

  function App() {
    this.world = new TD.World(document.getElementById('view'), document.getElementById('labels'));
    this.audio = new TD.Audio();
    this.settings = { quality: 2, autoStart: true };
    this.sim = null; this.mapId = 'intranet';
    this.ui = new TD.UI(this);
    this.inMenu = true; this.paused = false; this.speed = 1; this.acc = 0; this.last = performance.now();
    this.demo = null; this.demoEndT = 0; this.exportMode = false; this.overT = -1; this.backT = 0;
    var self = this;
    window.addEventListener('resize', function () { self.world.resize(); self.ui._insets(); });
    document.addEventListener('mousedown', function () { self.audio.init(); });
    document.addEventListener('keydown', function () { self.audio.init(); });
    this.toMenu();
    this._loop = function (now) {
      var dt = Math.min(0.1, Math.max(0, (now - self.last) / 1000)); self.last = now;
      if (!self.exportMode) self.tick(dt);
      requestAnimationFrame(self._loop);
    };
    requestAnimationFrame(this._loop);
  }

  /* 菜单背景：一张自动作战的地图 */
  App.prototype._backdrop = function () {
    var id = this.mapId, sim = new TD.Sim(id, { seed: 4242 + ((Math.random() * 1000) | 0), autoStart: true });
    sim.compute = 6000; sim.intel = 300; sim.wave = 3;
    var list = BACKDROP[id] || BACKDROP.intranet;
    for (var i = 0; i < list.length; i++) { var p = list[i]; try { sim.place(p[0], sim.grid.idx(p[1], p[2]), (p[3] || 0) * Math.PI / 180); } catch (e) { } }
    sim.events.length = 0;
    sim.startWave();
    this.sim = sim; this.world.loadMap(sim); this.world.rig.k = 2.2;
    this.world.setInsets({ left: 0, right: 0, top: 0, bottom: 0 });
    this.audio.setMap(id);
  };
  App.prototype.toMenu = function () {
    this.inMenu = true; this.demo = null; this.paused = false; this.speed = 1; this.overT = -1;
    this.ui.setHud(false); this.ui.setDemo(false); this.ui.nav = []; this.ui.show('menu');
    this._backdrop();
  };
  App.prototype.toLevels = function () {
    this.inMenu = true; this.demo = null; this.paused = false; this.overT = -1;
    this.ui.setHud(false); this.ui.setDemo(false); this.ui.nav = []; this.ui.show('levels');
    if (!this.sim || this.sim.phase === 'won' || this.sim.phase === 'lost') this._backdrop();
  };
  App.prototype.startLevel = function (id) {
    this.mapId = id; this.demo = null; this.inMenu = false; this.paused = false; this.speed = 1; this.acc = 0; this.overT = -1;
    var sim = this.sim = new TD.Sim(id, { autoStart: this.settings.autoStart });
    this.world.loadMap(sim); this.world.rig.k = 5;
    this.ui.bind(sim); this.ui.setHud(true); this.ui.nav = []; this.ui.show(null);
    this.audio.init(); this.audio.setMap(id);
    this.ui.banner(sim.map.name, sim.map.sub);
    this.ui._insets(); this.world.fit(true);
  };
  App.prototype.restart = function () { this.startLevel(this.mapId); };
  App.prototype.openPause = function () { if (this.inMenu || this.demo) return; this.ui._cancel(); this.paused = true; this.ui.nav = []; this.ui.show('pause'); };
  App.prototype.closePause = function () { if (this.inMenu) return; this.ui.show(null); this.paused = false; };
  App.prototype.togglePause = function () {
    if (this.inMenu) return;
    if (this.ui.current === 'pause') { this.closePause(); return; }
    this.paused = !this.paused; this.ui._syncTop();
  };
  App.prototype.setSpeed = function (n) { this.speed = n; this.ui._syncTop(); };
  App.prototype.cycleSpeed = function () { this.setSpeed(this.speed >= 3 ? 1 : this.speed + 1); };
  App.prototype.startWave = function () {
    var sim = this.sim;
    if (!sim || this.inMenu || this.demo || this.paused) return;
    if (sim.phase === 'prep') { var r = sim.startWave(); if (!r.ok) this.ui.toast(r.reason, 'bad'); }
  };
  App.prototype.onGameOver = function (win) { this.overT = win ? 2.6 : 2.0; };
  App.prototype.toggleMute = function () { this.audio.init(); this.audio.setMuted(!this.audio.muted); this.ui._syncSettings(); };
  App.prototype.setMuted = function (m) { this.audio.setMuted(m); this.ui._syncSettings(); };
  App.prototype.setQuality = function (q) { this.settings.quality = q; this.world.setQuality(q); };
  App.prototype.setAutoStart = function (v) { this.settings.autoStart = v; if (this.sim && !this.inMenu) this.sim.autoStart = v; };

  /* 实战演示 */
  App.prototype.startDemo = function (id) {
    this.inMenu = false; this.paused = false; this.speed = 1; this.acc = 0; this.overT = -1; this.demoEndT = 0;
    this.demo = new TD.Demo(this, id);
    this.sim = this.demo.sim; this.mapId = this.demo.def.map;
    this.ui.setHud(true); this.ui.nav = []; this.ui.show(null);
    this.audio.init(); this.audio.setMap(this.mapId);
    this.ui._insets(); this.world.fit(true);
    this.demo.update(0);
  };
  App.prototype.exitDemo = function () { this.demo = null; this.exportMode = false; this.toMenu(); };

  /* 推进一帧：dt 为“游戏时间” */
  App.prototype.advance = function (dt, exact) {
    var sim = this.sim, n = 0;
    if (sim && !this.paused && dt > 0) {
      this.acc += dt * (exact ? 1 : this.speed);
      while (this.acc >= STEP - 1e-9 && n < 10) { sim.update(STEP); this.acc -= STEP; n++; }
      if (exact) { if (this.acc > 1e-7) { sim.update(this.acc); this.acc = 0; } }
      else if (n >= 10) this.acc = 0;
    }
    if (this.demo) this.demo.update(dt);
    if (sim) {
      var ev = sim.events;
      if (ev.length) {
        this.world.handleEvents(ev);
        if (this.ui.sim === sim && !this.demo) this.ui.handleEvents(ev);
        ev.length = 0;
      }
    }
  };
  App.prototype.tick = function (dt) {
    var sim = this.sim;
    this.advance(dt, false);
    if (this.inMenu && sim) {
      // 背景对局自动循环，镜头缓慢环绕
      this.world.rig.goal.yaw += dt * 0.035;
      if (sim.phase === 'won' || sim.phase === 'lost') { this.backT += dt; if (this.backT > 3) { this.backT = 0; this._backdrop(); } }
    }
    if (this.overT > 0 && sim) { this.overT -= dt; if (this.overT <= 0 && this.ui.sim === sim && !this.demo) this.ui.showReport(sim); }
    if (this.demo && this.demo.done && !this.exportMode) { this.demoEndT += dt; if (this.demoEndT > 2.5) { this.exitDemo(); return; } }
    var vdt = this.paused ? 0 : dt * Math.min(this.speed, 2.2);
    this.world.frame(vdt);
    this.ui.frame(dt);
    var I = this.inMenu ? 0.25 : (sim ? (sim.phase === 'wave' ? (sim.wave === sim.totalWaves - 1 ? 2 : 1) : 0.45) : 0.2);
    if (this.paused) I = 0.15;
    this.audio.update(dt, I);
  };
  /* 导出模式：按帧精确推进（不依赖真实时间） */
  App.prototype.exportAdvance = function (dt) {
    this.advance(dt, true);
    this.world.frame(dt);
    this.ui.frame(dt);
  };

  TD.App = App;
  TD.app = new App();
})(window);
