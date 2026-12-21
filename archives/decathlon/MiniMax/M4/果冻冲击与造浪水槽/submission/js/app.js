/* 应用入口：界面、时钟、演示时间线、导出接口 */
(function (root) {
  'use strict';
  const M = root.M3;
  const $ = (id) => document.getElementById(id);
  const TICK = 1 / 60;

  class App {
    constructor() {
      this.canvas = $('stage');
      this.mode = 'idle';          // idle | demo | export
      this.sceneId = 'jelly';
      this.paused = false;
      this.slow = false;
      this.tau = 0;                // 演示时钟（秒）
      this.tickT = 0;              // 已完成的最后一个物理步对应的演示时刻
      this.frameIndex = 0;
      this.demo = null; this.demoId = null; this.eventIdx = 0;
      this.lastTrigger = null;
      this.orbit = { yaw: 0, pitch: 0, zoom: 1, dragging: false };
      this.last = 0; this.fps = 60;
      this.exportFps = 60;
      this.busy = false;
    }

    async init() {
      try {
        this.renderer = await root.Renderer.create(this.canvas);
      } catch (e) {
        this.fatal('无法初始化 WebGPU：' + e.message + '\n请使用支持 WebGPU 的桌面版 Chrome / Edge 打开本页面。');
        return;
      }
      const r = this.renderer;
      this.resize();
      const hooks = { onEvents: (evs) => this.onEvents(evs) };
      this.scenes = {
        jelly: new root.JellyScene(r, hooks),
        tank: root.TankScene ? new root.TankScene(r, hooks) : null,
      };
      this.scene = this.scenes.jelly;
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.bindUI();
      this.syncUI();
      $('loading').classList.add('done');
      this.last = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    fatal(msg) { const f = $('fatal'); f.textContent = msg; f.classList.remove('hidden'); $('loading').classList.add('done'); }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = this.canvas.clientWidth * dpr, h = this.canvas.clientHeight * dpr;
      this.renderer.resize(w, h);
    }

    get scene() { return this.scenes[this.sceneId]; }
    set scene(v) { this.scenes[this.sceneId] = v; }

    /* ---------------- 时钟 ---------------- */
    scaleAt(t) {
      let s = 1;
      if ((this.mode === 'demo' || this.mode === 'export') && this.demo) s = this.demo.scale(t);
      if (this.mode !== 'export' && this.slow) s *= 0.25;
      return s;
    }

    // 推进物理到演示时刻 tau，返回插值系数
    advanceTo(tau) {
      let guard = 0;
      while (this.tickT + TICK <= tau + 1e-9 && guard++ < 240) {
        const tEnd = this.tickT + TICK;
        if (this.demo && (this.mode === 'demo' || this.mode === 'export')) {
          const ev = this.demo.events;
          while (this.eventIdx < ev.length && ev[this.eventIdx].t < tEnd - 1e-9) { ev[this.eventIdx].run(this); this.eventIdx++; }
        }
        this.scene.tick(TICK * this.scaleAt(this.tickT + TICK * 0.5));
        this.tickT = tEnd;
      }
      return M.clamp((tau - this.tickT) / TICK, 0, 1);
    }

    loop(now) {
      requestAnimationFrame((t) => this.loop(t));
      if (this.mode === 'export') { this.last = now; return; }
      let dt = (now - this.last) / 1000;
      this.last = now;
      if (dt > 0.25) dt = 0.25;
      this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
      if (!this.paused) {
        // 每帧最多推进 3 个物理步，机器慢时演示放慢而不是跳帧
        const step = Math.min(dt, 3 * TICK);
        this.tau += step;
        if (this.mode === 'demo' && this.demo && this.tau >= this.demo.duration) {
          this.tau = this.demo.duration;
          this.finishDemo();
        }
      }
      const alpha = this.advanceTo(this.tau);
      this.applyCamera();
      this.scene.render(alpha, this.frameIndex++);
      if (this.scene.poll && this.frameIndex % 3 === 0) this.scene.poll();
      this.updateStatus();
    }

    /* ---------------- 镜头 ---------------- */
    applyCamera() {
      const cam = this.scene.camera;
      if (this.mode === 'demo' && this.demo && this.demo.camera) this.demo.camera(this.tau, cam, this);
      if (this.mode === 'idle' || this.demoAllowOrbit) {
        const o = this.orbit;
        const t = cam.target;
        const d = M.v3.sub(cam.pos, t);
        const dist = M.v3.len(d) * o.zoom;
        const yaw0 = Math.atan2(d[0], d[2]), pitch0 = Math.asin(M.clamp(d[1] / M.v3.len(d), -1, 1));
        const yaw = yaw0 + o.yaw, pitch = M.clamp(pitch0 + o.pitch, 0.03, 1.45);
        cam.pos = [t[0] + dist * Math.cos(pitch) * Math.sin(yaw), t[1] + dist * Math.sin(pitch), t[2] + dist * Math.cos(pitch) * Math.cos(yaw)];
      }
    }

    resetOrbit() { this.orbit.yaw = 0; this.orbit.pitch = 0; this.orbit.zoom = 1; }

    /* ---------------- 演示 ---------------- */
    startDemo(id, mode) {
      const d = root.Demos[id];
      if (!d || !this.scenes[d.scene]) return;
      this.demo = d; this.demoId = id; this.eventIdx = 0;
      this.mode = mode || 'demo';
      this.tau = 0; this.tickT = 0; this.paused = false;
      this.resetOrbit();
      this.setScene(d.scene, true);
      d.setup(this);
      this.scene.render(0, this.frameIndex++);
      this.syncUI();
    }

    finishDemo() {
      this.mode = 'idle';
      this.demo = null;
      this.tau = 0; this.tickT = 0;
      this.syncUI();
    }

    stopDemo() {
      if (this.mode === 'demo') { this.mode = 'idle'; this.demo = null; this.tau = 0; this.tickT = 0; }
    }

    setScene(id, keepClock) {
      if (!this.scenes[id]) return;
      this.sceneId = id;
      if (!keepClock) { this.tau = 0; this.tickT = 0; this.resetOrbit(); }
      document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.scene === id));
      $('panelJelly').classList.toggle('hidden', id !== 'jelly');
      $('panelTank').classList.toggle('hidden', id !== 'tank');
      if (root.Sfx) root.Sfx.setScene(id);
      this.syncUI();
    }

    reset() {
      this.stopDemo();
      this.paused = false;
      this.tau = 0; this.tickT = 0;
      this.resetOrbit();
      this.scene.reset();
      this.syncUI();
    }

    replay() {
      if (this.demoId && root.Demos[this.demoId]) { this.startDemo(this.demoId); return; }
      if (this.sceneId === 'jelly' && this.lastTrigger) { this.reset(); this.scene.trigger(this.lastTrigger); }
      else this.reset();
    }

    onEvents(evs) {
      if (this.mode === 'export' || !root.Sfx) return;
      for (const e of evs) root.Sfx.play(e.type, e.intensity, e.pos);
    }

    /* ---------------- 导出接口 ---------------- */
    async beginExport(runId, opt) {
      const fps = (opt && opt.fps) || 60;
      this.exportFps = fps;
      this.startDemo(runId, 'export');
      document.body.classList.add('exporting');
      this.resize();
      await this.renderer.device.queue.onSubmittedWorkDone();
      const frames = Math.max(1, Math.round(this.demo.duration * fps));
      return { frames };
    }

    async exportFrame(i) {
      const tau = i / this.exportFps;
      const alpha = this.advanceTo(tau);
      this.tau = tau;
      this.applyCamera();
      this.scene.render(alpha, i);
      await this.renderer.device.queue.onSubmittedWorkDone();
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    }

    endExport() {
      document.body.classList.remove('exporting');
      this.mode = 'idle'; this.demo = null;
      this.tau = 0; this.tickT = 0;
      this.resize();
      this.syncUI();
    }

    /* ---------------- 界面 ---------------- */
    bindUI() {
      const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
      document.querySelectorAll('#tabs .tab').forEach((b) => b.addEventListener('click', () => { this.stopDemo(); this.setScene(b.dataset.scene); this.scene.reset(); }));
      document.querySelectorAll('[data-trigger]').forEach((b) => b.addEventListener('click', () => {
        this.stopDemo(); this.mode = 'idle'; this.lastTrigger = b.dataset.trigger;
        this.scene.trigger(b.dataset.trigger); this.syncUI();
      }));
      document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => this.startDemo(b.dataset.demo)));
      document.querySelectorAll('#jellyPick button').forEach((b) => b.addEventListener('click', () => { this.scene.params.target = +b.dataset.jelly; this.syncUI(); }));
      document.querySelectorAll('#ballMat button').forEach((b) => b.addEventListener('click', () => { this.scene.params.mat = b.dataset.mat; this.syncUI(); }));
      const js = this.scenes.jelly;
      on('sStiff', 'input', (e) => { js.setJellyParam(js.params.target, 'stiff', +e.target.value); this.syncUI(); });
      on('sTough', 'input', (e) => { js.setJellyParam(js.params.target, 'tough', +e.target.value); this.syncUI(); });
      on('sMass', 'input', (e) => { js.params.mass = +e.target.value; this.syncUI(); });
      on('sHeight', 'input', (e) => { js.params.height = +e.target.value; this.syncUI(); });
      on('sRadius', 'input', (e) => { js.params.radius = +e.target.value; this.syncUI(); });
      const ts = this.scenes.tank;
      if (ts) {
        on('btnDrop', 'click', () => { this.stopDemo(); this.mode = 'idle'; ts.dropBatch(); });
        on('btnWave', 'click', () => { this.stopDemo(); this.mode = 'idle'; ts.toggleWave(); this.syncUI(); });
        for (let g = 0; g < 4; g++) on('sD' + g, 'input', (e) => { ts.setDensity(g, +e.target.value); this.syncUI(); });
        on('sAmp', 'input', (e) => { ts.setWaveAmp(+e.target.value); this.syncUI(); });
        on('sFreq', 'input', (e) => { ts.setWaveFreq(+e.target.value); this.syncUI(); });
      }
      on('btnPause', 'click', () => { this.paused = true; this.syncUI(); });
      on('btnResume', 'click', () => { this.paused = false; this.syncUI(); });
      on('btnSlow', 'click', () => { this.slow = !this.slow; this.syncUI(); });
      on('btnReset', 'click', () => this.reset());
      on('btnReplay', 'click', () => this.replay());
      on('btnSound', 'click', () => { if (root.Sfx) { root.Sfx.unlock(); root.Sfx.setEnabled(!root.Sfx.enabled); } this.syncUI(); });
      on('btnFull', 'click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); });

      // 鼠标：拖动转镜头，滚轮缩放
      const cv = this.canvas;
      cv.addEventListener('pointerdown', (e) => { if (root.Sfx) root.Sfx.unlock(); this.orbit.dragging = true; this.orbit.lx = e.clientX; this.orbit.ly = e.clientY; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => {
        if (!this.orbit.dragging) return;
        const o = this.orbit;
        o.yaw -= (e.clientX - o.lx) * 0.006; o.pitch += (e.clientY - o.ly) * 0.005;
        o.lx = e.clientX; o.ly = e.clientY;
        if (this.mode === 'demo') this.demoAllowOrbit = true;
      });
      const up = () => { this.orbit.dragging = false; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('wheel', (e) => { e.preventDefault(); this.orbit.zoom = M.clamp(this.orbit.zoom * Math.exp(e.deltaY * 0.001), 0.45, 2.2); if (this.mode === 'demo') this.demoAllowOrbit = true; }, { passive: false });

      window.addEventListener('keydown', (e) => {
        if (e.target && e.target.tagName === 'INPUT') return;
        if (e.code === 'Space') { e.preventDefault(); this.paused = !this.paused; this.syncUI(); }
        else if (e.code === 'KeyS') { this.slow = !this.slow; this.syncUI(); }
        else if (e.code === 'KeyR') this.reset();
        else if (e.code === 'Digit1') this.startDemo('jelly-center');
        else if (e.code === 'Digit2') this.startDemo('jelly-multi');
        else if (e.code === 'Digit3') this.startDemo('jelly-offset');
        else if (e.code === 'Digit4') this.startDemo('tank-full');
      });
      // 首次交互解锁音频
      window.addEventListener('pointerdown', () => { if (root.Sfx) root.Sfx.unlock(); }, { once: true });
    }

    syncUI() {
      const js = this.scenes.jelly;
      const d = js.defs[js.params.target];
      const set = (id, v, text) => { const el = $(id); if (!el) return; if (document.activeElement !== el) el.value = v; el.style.setProperty('--fill', ((v - el.min) / (el.max - el.min) * 100) + '%'); $(text).textContent = el.dataset.fmt ? el.dataset.fmt(v) : v; };
      set('sStiff', d.stiff, 'vStiff'); set('sTough', d.tough, 'vTough');
      set('sMass', js.params.mass, 'vMass'); set('sHeight', js.params.height, 'vHeight'); set('sRadius', js.params.radius, 'vRadius');
      $('vStiff').textContent = (d.stiff * 100).toFixed(0) + '%';
      $('vTough').textContent = (d.tough * 100).toFixed(0) + '%';
      $('vMass').textContent = js.params.mass.toFixed(2) + ' kg';
      $('vHeight').textContent = (js.params.height * 100).toFixed(0) + ' cm';
      $('vRadius').textContent = '半径 ' + (js.params.radius * 100).toFixed(1) + ' cm';
      document.querySelectorAll('#jellyPick button').forEach((b) => b.classList.toggle('active', +b.dataset.jelly === js.params.target));
      document.querySelectorAll('#ballMat button').forEach((b) => b.classList.toggle('active', b.dataset.mat === js.params.mat));
      const ts = this.scenes.tank;
      if (ts) {
        for (let g = 0; g < 4; g++) { const el = $('sD' + g); if (document.activeElement !== el) el.value = ts.density[g]; el.style.setProperty('--fill', ((ts.density[g] - el.min) / (el.max - el.min) * 100) + '%'); $('vD' + g).textContent = ts.density[g].toFixed(2) + ' g/cm³'; }
        const ea = $('sAmp'); if (document.activeElement !== ea) ea.value = ts.waveAmp; ea.style.setProperty('--fill', (ts.waveAmp * 100) + '%'); $('vAmp').textContent = (ts.waveAmp * 100).toFixed(0) + '%';
        const ef = $('sFreq'); if (document.activeElement !== ef) ef.value = ts.waveFreq; ef.style.setProperty('--fill', ((ts.waveFreq - ef.min) / (ef.max - ef.min) * 100) + '%'); $('vFreq').textContent = ts.waveFreq.toFixed(2) + ' Hz';
        const bw = $('btnWave'); bw.textContent = ts.waveOn ? '停止造浪' : '开始造浪'; bw.classList.toggle('on', ts.waveOn);
      }
      $('btnSlow').classList.toggle('on', this.slow);
      $('btnPause').classList.toggle('on', this.paused);
      document.querySelectorAll('[data-demo]').forEach((b) => b.classList.toggle('active', this.mode === 'demo' && b.dataset.demo === this.demoId));
      if (root.Sfx) { const bs = $('btnSound'); bs.textContent = root.Sfx.enabled ? '音效：开' : '音效：关'; bs.classList.toggle('off', !root.Sfx.enabled); }
      this.updateStatus();
    }

    updateStatus() {
      const st = $('stState');
      let s = '就绪';
      if (this.mode === 'demo') s = '演示中 · ' + (this.demo ? this.demo.title : '');
      else if (this.mode === 'export') s = '导出中';
      else if (this.paused) s = '已暂停';
      else if (this.sceneId === 'tank' && this.scene.waveOn) s = '造浪中';
      st.textContent = s;
      $('stTime').textContent = this.tau.toFixed(1) + ' s';
      const sp = this.paused ? 0 : this.scaleAt(this.tau);
      $('stSpeed').textContent = sp.toFixed(2) + '×';
    }
  }

  const app = new App();
  root.__app = app;
  window.addEventListener('DOMContentLoaded', () => app.init());

  // 固定的导出接口
  window.videoExport = {
    runs: ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'],
    begin: (runId, opt) => app.beginExport(runId, opt),
    frame: (i) => app.exportFrame(i),
    end: () => app.endExport(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
