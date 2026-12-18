// Main Application Bootstrap: WebGPU Engine, Dual Scenes, Controls, Audio, and window.videoExport API

import { SoundEngine } from './core/audio.js';
import { initWebGPU, resizeCanvasToDisplay } from './core/gpu.js';
import { PostProcessor } from './core/post.js';
import { JellyScene } from './jelly/scene.js';
import { TankScene } from './tank/scene.js';
import { createHUD } from './ui/hud.js';

const DEMO_LABELS = {
  'jelly-center': '演示 · 正中单击',
  'jelly-multi': '演示 · 连击砸裂',
  'jelly-offset': '演示 · 偏心滑移',
  'tank-full': '演示 · 风浪全程',
};

const EXPORT_RUNS = ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'];

class App {
  constructor() {
    this.canvas = document.getElementById('gpu-canvas');
    this.sound = new SoundEngine();
    this.activeSceneId = 'jelly';
    this.paused = false;
    this.speedScale = 1.0;
    this.exporting = false;
    this.exportState = null;
    this.ready = false;
    this.rafId = 0;
    this.lastFrameTime = 0;
    this.telTick = 0;

    this.readyPromise = new Promise((resolve, reject) => {
      this._resolveReady = resolve;
      this._rejectReady = reject;
    });

    this._installExportAPI();
  }

  _getScene(id = this.activeSceneId) {
    return id === 'tank' ? this.tankScene : this.jellyScene;
  }

  _installExportAPI() {
    const app = this;
    window.videoExport = {
      runs: [...EXPORT_RUNS],

      async begin(runId, opts = {}) {
        await app.readyPromise;
        if (!EXPORT_RUNS.includes(runId)) {
          throw new Error(`Unknown runId: ${runId}`);
        }
        const fps = Number(opts.fps);
        if (!Number.isFinite(fps) || fps <= 0) {
          throw new Error(`Invalid fps: ${opts.fps}`);
        }

        app.exporting = true;
        document.body.dataset.exporting = 'true';
        app.sound.setExportMuted(true);
        app.sound.updateWaveBed(0, 0);
        app.paused = false;

        const isTank = runId === 'tank-full';
        app.activeSceneId = isTank ? 'tank' : 'jelly';
        app.hud.setActiveScene(app.activeSceneId);

        const scene = app._getScene();
        const { duration } = isTank ? scene.startDemo() : scene.startDemo(runId);
        const frames = Math.max(1, Math.round(duration * fps));

        app.exportState = { runId, fps, duration, frames, isTank, lastI: -1 };
        await app.device.queue.onSubmittedWorkDone();
        return { frames };
      },

      async frame(i) {
        await app.readyPromise;
        if (!app.exporting || !app.exportState) {
          throw new Error('videoExport.frame() called outside begin/end session');
        }
        const st = app.exportState;
        const targetTime = st.frames > 1 ? Math.min(i / st.fps, st.duration) : 0;
        const scene = app._getScene();
        scene.seekDemoTime(targetTime);
        st.lastI = i;

        // Match exact viewport resolution cleanly, preserving aspect ratio up to 3840x2160
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rawW = Math.max(1, Math.floor((window.innerWidth || app.canvas.clientWidth) * dpr));
        const rawH = Math.max(1, Math.floor((window.innerHeight || app.canvas.clientHeight) * dpr));
        const capScale = Math.min(1, 3840 / rawW, 2160 / rawH);
        const targetW = Math.max(1, Math.floor(rawW * capScale));
        const targetH = Math.max(1, Math.floor(rawH * capScale));
        const sz = resizeCanvasToDisplay(app.canvas, app.device, app.context, app.format, { width: targetW, height: targetH });
        app._renderCurrent(sz.width, sz.height);
        await app.device.queue.onSubmittedWorkDone();
      },

      end() {
        app.exporting = false;
        app.exportState = null;
        delete document.body.dataset.exporting;
        app.sound.setExportMuted(false);
        const scene = app._getScene();
        if (scene) scene.stopDemo();
        app.hud?.setDemoBanner(false);
        if (app.activeSceneId === 'jelly') app.hud?.syncJellySliders(app.jellyScene.world.params);
        else app.hud?.syncTankSliders(app.tankScene.sim.params);
        app._refreshTelemetry();
        app.lastFrameTime = performance.now();
      },
    };
  }

  async init() {
    const sub = document.getElementById('loading-sub');
    try {
      sub.textContent = '初始化 WebGPU 设备与管线…';
      const gpu = await initWebGPU(this.canvas);
      this.adapter = gpu.adapter;
      this.device = gpu.device;
      this.context = gpu.context;
      this.format = gpu.format;

      this.post = new PostProcessor(this.device, this.format);
      await this.post.init();

      sub.textContent = '构建四面体软体与果冻着色器…';
      this.jellyScene = new JellyScene(this.device, this.sound);
      await this.jellyScene.init();

      sub.textContent = '编译三维粒子—网格造浪计算着色器…';
      this.tankScene = new TankScene(this.device, this.sound);
      await this.tankScene.init();

      this._bindHUD();
      this._bindCameraInput();

      // Expose gentle debug handle for inspection
      window.__labApp = this;

      this.ready = true;
      this._resolveReady(true);

      const overlay = document.getElementById('loading-overlay');
      overlay.classList.add('fade-out');
      setTimeout(() => overlay.remove(), 420);

      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame((t) => this._loop(t));
    } catch (err) {
      console.error(err);
      this._rejectReady(err);
      document.getElementById('loading-overlay').classList.add('hidden');
      const errOv = document.getElementById('error-overlay');
      errOv.classList.remove('hidden');
      document.getElementById('error-message').textContent = String(err?.message || err);
    }
  }

  _bindHUD() {
    this.hud = createHUD({
      onSwitchScene: (id) => {
        if (this.activeSceneId === id) return;
        this._stopInteractiveDemo();
        this.activeSceneId = id;
        this.hud.setActiveScene(id);
        this.sound.updateWaveBed(0, 0);
        if (id === 'jelly') this.hud.syncJellySliders(this.jellyScene.world.params);
        else this.hud.syncTankSliders(this.tankScene.sim.params);
        this._refreshTelemetry();
      },
      onResetCamera: () => {
        this._stopInteractiveDemo();
        this._getScene().camera.reset();
      },
      onToggleAudio: async () => {
        return await this.sound.setEnabled(!this.sound.enabled);
      },
      onTogglePause: () => {
        this.paused = !this.paused;
        if (this.paused) this.sound.updateWaveBed(0, 0);
        this.hud.setPaused(this.paused);
      },
      onSetSpeed: (s) => {
        this.speedScale = s;
      },
      onResetScene: () => {
        this._stopInteractiveDemo();
        this._getScene().reset();
        this.sound.updateWaveBed(0, 0);
        this._refreshTelemetry();
      },
      onJellyTrigger: (type) => {
        this._stopInteractiveDemo();
        this.paused = false;
        this.hud.setPaused(false);
        if (type === 'center') this.jellyScene.triggerCenter();
        else if (type === 'offset') this.jellyScene.triggerOffset();
        else if (type === 'multi') this.jellyScene.triggerMulti();
      },
      onJellyParam: (key, val) => {
        this.jellyScene.world.params[key] = val;
      },
      onJellyTarget: (idx) => {
        this.jellyScene.setTargetJelly(idx);
      },
      onToggleWave: () => {
        this._stopInteractiveDemo();
        const next = !this.tankScene.sim.params.waveEnabled;
        this.tankScene.setWaveEnabled(next);
        this.hud.setWaveState(next);
      },
      onTankDropBalls: () => {
        this._stopInteractiveDemo();
        this.paused = false;
        this.hud.setPaused(false);
        this.tankScene.dropSpheres();
      },
      onTankParam: (key, val) => {
        if (key === 'waveAmp') this.tankScene.setWaveAmp(val);
        else if (key === 'waveFreq') this.tankScene.setWaveFreq(val);
      },
      onTankDensity: (idx, val) => {
        this.tankScene.setGroupDensity(idx, val);
      },
      onPlayDemo: (runId) => {
        this.paused = false;
        this.hud.setPaused(false);
        const isTank = runId === 'tank-full';
        this.activeSceneId = isTank ? 'tank' : 'jelly';
        this.hud.setActiveScene(this.activeSceneId);
        const scene = this._getScene();
        const { duration } = isTank ? scene.startDemo() : scene.startDemo(runId);
        if (!isTank) this.hud.syncJellySliders(this.jellyScene.world.params);
        else this.hud.syncTankSliders(this.tankScene.sim.params);
        this.hud.setDemoBanner(true, DEMO_LABELS[runId] || runId, 0, duration);
        this._refreshTelemetry();
      },
      onStopDemo: () => this._stopInteractiveDemo(),
    });
    this.hud.setActiveScene(this.activeSceneId);
    this.hud.syncJellySliders(this.jellyScene.world.params);
    this.hud.syncTankSliders(this.tankScene.sim.params);
    this._refreshTelemetry();
  }

  _refreshTelemetry() {
    const scene = this._getScene();
    if (!scene || !this.hud) return;
    const tel = scene.getTelemetry();
    this.hud.updateTelemetry(tel.main, tel.sub);
    this.telTick = 0;
  }

  _stopInteractiveDemo() {
    this.jellyScene?.stopDemo();
    this.tankScene?.stopDemo();
    this.hud?.setDemoBanner(false);
    if (this.activeSceneId === 'jelly' && this.jellyScene) this.hud?.syncJellySliders(this.jellyScene.world.params);
    else if (this.activeSceneId === 'tank' && this.tankScene) this.hud?.syncTankSliders(this.tankScene.sim.params);
  }

  _bindCameraInput() {
    let dragging = false;
    let panMode = false;
    let lastX = 0, lastY = 0;

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      panMode = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const cam = this._getScene().camera;
      if (panMode) cam.pan(dx, dy);
      else cam.orbit(dx * 0.0065, dy * 0.0055);
    });
    const endDrag = () => { dragging = false; };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this._getScene().camera.zoom(e.deltaY > 0 ? 1.09 : 0.92);
    }, { passive: false });
  }

  _renderCurrent(width, height) {
    this.post.ensureSize(width, height);
    const enc = this.device.createCommandEncoder({ label: 'frame' });
    this._getScene().render(enc, width, height, this.post.hdrTex, this.post.hdrView);
    const swapView = this.context.getCurrentTexture().createView();
    const bloom = this.activeSceneId === 'tank' ? 0.16 : 0.14;
    this.post.encode(enc, swapView, bloom, this.activeSceneId === 'tank' ? 0.94 : 0.90);
    this.device.queue.submit([enc.finish()]);
  }

  _loop(now) {
    this.rafId = requestAnimationFrame((t) => this._loop(t));
    if (this.exporting || !this.ready) return;

    const rawDt = Math.min(0.033, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    const sz = resizeCanvasToDisplay(this.canvas, this.device, this.context, this.format);
    const scene = this._getScene();

    if (!this.paused) {
      const done = scene.step(rawDt * this.speedScale);
      if (scene.demoRunId) {
        const dur = scene.demoConfig?.duration ?? 19.2;
        this.hud.setDemoBanner(true, DEMO_LABELS[scene.demoRunId] || scene.demoRunId, scene.demoTime, dur);
        if (done) {
          this._stopInteractiveDemo();
        }
      }
    }

    this._renderCurrent(sz.width, sz.height);

    this.telTick++;
    if (this.telTick % 12 === 0) {
      const tel = scene.getTelemetry();
      this.hud.updateTelemetry(tel.main, tel.sub);
    }
  }
}

const app = new App();
app.init();
