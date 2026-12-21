'use strict';
/* 应用外壳：场景切换、参数面板、暂停/继续/慢放/重置/重跑、演示播放、导出、视角拖动、音效分发 */
(function () {
  const G = window.G;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DT = 1 / 60;
  const DENS_NAME = ['轻球 A', '轻球 B', '中性球', '重球 D', '重球 E'];
  const DENS_COL = [[1.0, 0.86, 0.25], [1.0, 0.45, 0.12], [0.20, 0.86, 0.36], [0.16, 0.56, 1.0], [0.62, 0.22, 0.92]];

  const App = {
    scenes: {}, scene: null, name: '', paused: false, slow: false, busy: false,
    demo: null, exporting: false, fps: 30, sub: 2, acc: 0, last: 0, fAcc: 0, fN: 0, lastAction: null, sound: false, ready: false,
    P: {
      jelly: { soft: 0.55, tough: 0.42, mass: 1.2, height: 0.32, kind: 'metal', target: 0 },
      tank: { amplitude: 0.03, frequency: 1.25, height: 0.16, densities: [250, 620, 1000, 1800, 3200] },
    },
    E() { return Math.round(5000 * Math.pow(16, this.P.jelly.soft)); },

    async init() {
      const msg = $('loadmsg');
      try {
        await G.init($('view'));
        await G.R.init();
        msg.textContent = '正在构建果冻软体（体素网格 + 断裂准则）…';
        await new Promise((r) => setTimeout(r, 30));
        this.scenes.jelly = new G.JellyScene(); await this.scenes.jelly.init();
        msg.textContent = '正在构建水槽流体（MAC 网格 + 多重网格压力求解）…';
        await new Promise((r) => setTimeout(r, 30));
        this.scenes.tank = new G.TankScene(); await this.scenes.tank.init();
      } catch (e) {
        console.error(e);
        msg.textContent = '初始化失败：' + (e && e.message ? e.message : e) + '\n请使用支持 WebGPU 的新版 Chrome 打开（双击 index.html 即可，无需服务器）。';
        return;
      }
      this.buildDensitySliders();
      this.resize();
      this.setScene('jelly');
      this.applyParams();
      this.bind();
      this.labels();
      this.ready = true;
      $('loading').classList.add('hide');
      this.last = performance.now();
      requestAnimationFrame(this.tick);
    },

    resize() {
      if (this.exporting || !G.canvas) return;
      const c = G.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = clamp(Math.round(c.clientWidth * dpr), 64, 3840), h = clamp(Math.round(c.clientHeight * dpr), 64, 2160);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      if (this.scene) this.scene.resize(w, h);
    },

    setScene(name) {
      if (!this.scenes[name]) return;
      this.name = name; this.scene = this.scenes[name];
      this.scene.enter();
      this.scene.resize(G.canvas.width, G.canvas.height);
      document.body.dataset.scene = name;
      for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.scene === name);
      this.acc = 0;
    },

    applyParams() {
      const p = this.P.jelly, t = this.P.tank;
      this.scenes.jelly.setParams({ E: this.E(), tough: p.tough, mass: p.mass, height: p.height, kind: p.kind, target: p.target });
      this.scenes.tank.setParams({ amplitude: t.amplitude, frequency: t.frequency, densities: t.densities });
    },

    labels() {
      const p = this.P.jelly, t = this.P.tank;
      $('o-soft').textContent = (this.E() / 1000).toFixed(1) + ' kPa';
      $('o-tough').textContent = p.tough.toFixed(2);
      $('o-mass').textContent = p.mass.toFixed(2) + ' kg';
      $('o-height').textContent = p.height.toFixed(2) + ' m';
      $('o-amp').textContent = (t.amplitude * 100).toFixed(1) + ' cm';
      $('o-freq').textContent = t.frequency.toFixed(2) + ' Hz';
      $('o-drop').textContent = t.height.toFixed(2) + ' m';
      for (let g = 0; g < 5; g++) $('dv' + g).textContent = String(Math.round(t.densities[g]));
    },

    buildDensitySliders() {
      const box = $('dens');
      for (let g = 0; g < 5; g++) {
        const row = document.createElement('div'); row.className = 'drow';
        const c = DENS_COL[g].map((v) => Math.round(v * 255));
        row.innerHTML = '<span class="chip" style="background:rgb(' + c.join(',') + ')"></span><span class="nm">' + DENS_NAME[g] + '</span>' +
          '<input type="range" id="sd' + g + '" min="100" max="4000" step="10" value="' + this.P.tank.densities[g] + '"><span class="dv" id="dv' + g + '"></span>';
        box.appendChild(row);
        $('sd' + g).addEventListener('input', (e) => { this.P.tank.densities[g] = Number(e.target.value); this.labels(); this.applyParams(); });
      }
    },

    bind() {
      const P = this.P;
      const rng = (id, key, conv) => $(id).addEventListener('input', (e) => { P.jelly[key] = conv ? conv(Number(e.target.value)) : Number(e.target.value); this.labels(); this.applyParams(); });
      rng('s-soft', 'soft'); rng('s-tough', 'tough'); rng('s-mass', 'mass'); rng('s-height', 'height');
      $('s-kind').addEventListener('change', (e) => { P.jelly.kind = e.target.value; this.applyParams(); });
      $('s-target').addEventListener('change', (e) => { P.jelly.target = Number(e.target.value); this.applyParams(); });
      $('s-amp').addEventListener('input', (e) => { P.tank.amplitude = Number(e.target.value); this.labels(); this.applyParams(); });
      $('s-freq').addEventListener('input', (e) => { P.tank.frequency = Number(e.target.value); this.labels(); this.applyParams(); });
      $('s-drop').addEventListener('input', (e) => { P.tank.height = Number(e.target.value); this.labels(); });

      for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => this.run(() => { this.stopDemo(); this.setScene(b.dataset.scene); this.applyParams(); }));
      for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('click', () => this.run(() => this.act(b.dataset.act)));
      for (const b of document.querySelectorAll('[data-demo]')) b.addEventListener('click', () => this.playDemo(b.dataset.demo));
      $('b-pause').addEventListener('click', () => { this.paused = !this.paused; this.syncUI(); });
      $('b-slow').addEventListener('click', () => { this.slow = !this.slow; this.syncUI(); });
      $('b-reset').addEventListener('click', () => this.run(() => this.reset()));
      $('b-rerun').addEventListener('click', () => this.run(() => this.rerun()));
      $('b-sound').addEventListener('click', () => { this.sound = !this.sound; G.Audio.unlock(); G.Audio.setEnabled(this.sound); this.syncUI(); });
      // 浏览器要求用户手势后才能发声：第一次点击界面时解锁音频上下文
      const unlock = () => { if (this.sound) G.Audio.unlock(); };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('resize', () => this.resize());

      // 视角拖动 / 滚轮缩放
      const cv = $('view');
      let drag = null;
      cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); if (this.demo) this.demo.freeCam = true; });
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        const c = G.camera, t = c.target;
        let rx = c.pos[0] - t[0], ry = c.pos[1] - t[1], rz = c.pos[2] - t[2];
        const r = Math.hypot(rx, ry, rz), yaw = Math.atan2(rx, rz) - dx * 0.006, pit = clamp(Math.asin(clamp(ry / r, -1, 1)) + dy * 0.005, -0.05, 1.45);
        c.pos = [t[0] + r * Math.cos(pit) * Math.sin(yaw), t[1] + r * Math.sin(pit), t[2] + r * Math.cos(pit) * Math.cos(yaw)];
      });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('wheel', (e) => {
        e.preventDefault();
        const c = G.camera, t = c.target, k = Math.exp(clamp(e.deltaY, -240, 240) * 0.0012);
        const rx = (c.pos[0] - t[0]) * k, ry = (c.pos[1] - t[1]) * k, rz = (c.pos[2] - t[2]) * k;
        const r = Math.hypot(rx, ry, rz);
        if (r < 0.22 || r > 4.5) return;
        c.pos = [t[0] + rx, t[1] + ry, t[2] + rz];
        if (this.demo) this.demo.freeCam = true;
      }, { passive: false });
    },

    syncUI() {
      $('b-pause').textContent = this.paused ? '继续' : '暂停';
      $('b-pause').classList.toggle('on', this.paused);
      $('b-slow').classList.toggle('on', this.slow);
      $('b-sound').textContent = '声音：' + (this.sound ? '开' : '关');
      $('b-sound').classList.toggle('on', this.sound);
      for (const b of document.querySelectorAll('[data-demo]')) b.classList.toggle('on', !!(this.demo && this.demo.def.id === b.dataset.demo));
    },

    act(kind) {
      const sc = this.scene;
      this.stopDemo();
      if (this.name === 'jelly') { this.lastAction = kind; sc.trigger(kind); }
      else if (kind === 'balls') { this.lastAction = 'balls'; sc.releaseBalls(this.P.tank.height); }
      else if (kind === 'waveOn') { this.lastAction = 'wave'; sc.setWave(true); }
      else if (kind === 'waveOff') sc.setWave(false);
      this.paused = false; this.syncUI();
    },
    reset() {
      this.stopDemo();
      this.scene.reset(); this.applyParams();
      this.paused = false; this.syncUI();
    },
    rerun() {
      const a = this.lastAction;
      this.reset();
      if (this.name === 'tank') { this.scene.releaseBalls(this.P.tank.height); if (a === 'wave') this.scene.setWave(true); }
      else if (a) this.scene.trigger(a);
    },
    stopDemo() { if (this.demo && !this.exporting) { this.demo = null; this.syncUI(); } },

    // 与帧循环互斥地执行一次操作（帧计算是异步的，中途改场景状态会出错）
    async run(fn) {
      while (this.busy) await new Promise((r) => setTimeout(r, 4));
      this.busy = true;
      try { await fn(); } catch (e) { console.error(e); } finally { this.busy = false; }
    },
    async playDemo(id) {
      const def = G.Demos.byId[id];
      if (!def || this.exporting) return;
      await this.run(async () => {
        this.paused = false;
        if (this.name !== def.scene) this.setScene(def.scene);
        const run = new G.Demos.DemoRun(def, this);
        await run.setup();
        this.demo = run; this.acc = 0;
      });
      this.syncUI();
    },

    afterUpdate(sc) {
      const A = G.Audio;
      if (!this.sound || !A.ctx) return;
      for (const e of sc.audioEvents) {
        if (e.type === 'impact') A.impact(e.mag, e.stiffness);
        else if (e.type === 'rebound') A.rebound(e.mag);
        else if (e.type === 'crack') A.crack(e.mag);
        else if (e.type === 'thud') A.thud(e.mag, e.metal);
        else if (e.type === 'clink') A.clink(e.mag, e.metal);
        else if (e.type === 'splash') A.splash(e.mag, e.rho);
        else if (e.type === 'clack') A.clack(e.mag);
      }
      if (this.name === 'tank') A.setWater(sc.waveLevel || 0, (sc.paddleSpeed || 0) / 0.35); else A.silence();
    },

    tick: async (now) => {
      requestAnimationFrame(App.tick);
      if (App.exporting || App.busy || !App.ready) return;
      App.busy = true;
      try {
        const real = clamp((now - App.last) / 1000 || 0, 0, 0.05); App.last = now;
        if (App.demo) {
          const d = App.demo;
          await d.advance(real, DT);
          if (d.freeCam) d.applyCamera = () => {};
          if (d.ended) { App.demo = null; App.syncUI(); }
        } else if (!App.paused) {
          App.acc += real;
          const scale = App.slow ? 0.25 : 1;
          let n = 0;
          while (App.acc >= DT && n < 2) { await App.scene.update(DT * scale); App.afterUpdate(App.scene); App.acc -= DT; n++; }
          if (App.acc > DT) App.acc = 0;
        }
        App.scene.render();
        App.fAcc += real; App.fN++;
        if (App.fAcc >= 0.5) {
          const fps = App.fN / App.fAcc; App.fAcc = 0; App.fN = 0;
          const sc = App.scene, d = App.demo;
          $('status').textContent = (d ? '演示「' + d.def.title + '」 ' + d.T.toFixed(1) + ' / ' + d.def.duration + ' s · ' : '') + (App.paused ? '已暂停 · ' : App.slow ? '慢放 · ' : '') + '仿真 ' + (sc.sim.time !== undefined ? sc.sim.time : sc.sim.simTime).toFixed(2) + ' s · ' + fps.toFixed(0) + ' fps';
        }
      } catch (e) { console.error(e); }
      App.busy = false;
    },

    // ---------------- 导出 ----------------
    async beginExport(id, fps, opts) {
      const def = G.Demos.byId[id];
      if (!def) throw new Error('未知的演示：' + id);
      if (!this.ready) throw new Error('仿真器尚未初始化完成');
      while (this.busy) await new Promise((r) => setTimeout(r, 4));
      this.exporting = true; this.demo = null; this.paused = false;
      document.body.classList.add('export');
      const c = G.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = clamp(Math.round(opts.width || c.clientWidth * dpr), 64, 3840), h = clamp(Math.round(opts.height || c.clientHeight * dpr), 64, 2160);
      c.width = w; c.height = h;
      if (this.name !== def.scene) this.setScene(def.scene);
      this.scene.resize(w, h);
      this.fps = fps; this.sub = fps >= 50 ? 1 : 2;
      const run = new G.Demos.DemoRun(def, this);
      await run.setup();
      this.demo = run;
      this.scene.render();
      await G.present();
      return { frames: Math.round(def.duration * fps), fps, width: w, height: h, duration: def.duration, id };
    },
    async exportFrame(i) {
      const d = this.demo;
      if (!this.exporting || !d) throw new Error('请先调用 begin()');
      const target = i / this.fps;
      if (target > d.T + 1e-9) await d.advance(target - d.T, 1 / (this.fps * this.sub));
      this.scene.render();
      await G.present();
    },
    endExport() {
      if (!this.exporting) return;
      this.exporting = false; this.demo = null;
      document.body.classList.remove('export');
      this.resize();
      this.scene.enter();
      this.last = performance.now(); this.acc = 0;
      this.syncUI();
    },
  };
  window.App = App;
  window.addEventListener('DOMContentLoaded', () => App.init());
})();
