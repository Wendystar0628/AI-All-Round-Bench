// App entry: renderer, scenes, fixed-timestep loop, UI wiring, demos, videoExport.
import { Renderer } from './engine/renderer.js';
import { OrbitCamera, M4, V3 } from './engine/math.js';
import { JellyScene } from './jelly/scene.js';
import { TankScene, BALL_GROUPS } from './water/scene.js';
import { AudioSys } from './audio.js';
import { DEMOS, RUN_ORDER, DemoRunner, FIXED_DT } from './demos.js';

const canvas = document.getElementById('gpu');
const loadingText = document.getElementById('loading-text');
const statusEl = document.getElementById('status');

async function main() {
  const renderer = await Renderer.create(canvas);
  window.__renderer = renderer;

  const camera = new OrbitCamera({ target: [0, 1.0, 0], distance: 5.4, yaw: 0.55, pitch: 0.26 });
  camera.near = 0.05; camera.far = 150;
  window.__camera = camera;

  const audio = new AudioSys();
  window.__audio = audio;

  loadingText.textContent = '正在构建果冻场景…';
  const jellyScene = new JellyScene(renderer, audio);
  window.__jelly = jellyScene;
  loadingText.textContent = '正在构建水槽场景（FLIP 水体初始化）…';
  const tankScene = await TankScene.create(renderer, audio);
  if (tankScene.resetPromise) await tankScene.resetPromise;
  window.__tank = tankScene;

  const scenes = { jelly: jellyScene, tank: tankScene };
  const app = {
    mode: 'interactive', // 'interactive' | 'demo' | 'export'
    scenes,
    camera,
    renderer,
    audio,
    activeScene: 'jelly',
    getAspect: () => canvas.clientWidth / Math.max(1, canvas.clientHeight),
    endDemoPlayback: () => { setMode('interactive'); },
  };
  window.__app = app;
  const runner = new DemoRunner(app);
  app.runner = runner;
  let scene = jellyScene;

  const $ = (id) => document.getElementById(id);

  function setActiveScene(name) {
    app.activeScene = name;
    scene = scenes[name];
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.scene === name));
    $('panel-jelly').classList.toggle('hidden', name !== 'jelly');
    $('panel-tank').classList.toggle('hidden', name !== 'tank');
    if (app.mode === 'interactive') {
      if (name === 'jelly') camera.setFrom([3.1, 2.3, 4.3], [0, 1.0, 0]);
      else camera.setFrom([4.9, 3.1, 6.4], [2.4, 0.85, 0.9]);
    }
  }

  function setMode(mode) {
    app.mode = mode;
    if (mode === 'interactive') {
      runner.stop();
      camera.enabled = true;
      document.querySelectorAll('.demo').forEach((b) => b.classList.remove('on'));
      audio.stopWaveLoop();
    } else if (mode === 'demo') {
      camera.enabled = false;
    }
  }

  // ---------- input ----------
  let dragging = 0, lastX = 0, lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = e.button === 2 ? 2 : 1;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    audio.ensure();
  });
  canvas.addEventListener('pointerup', () => { dragging = 0; });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || app.mode !== 'interactive') return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    if (dragging === 1) camera.orbit(dx, dy); else camera.pan(dx, dy);
  });
  canvas.addEventListener('wheel', (e) => {
    if (app.mode === 'interactive') camera.zoom(e.deltaY);
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (app.mode !== 'interactive') return;
    if (e.code === 'Space') { togglePause(); e.preventDefault(); }
    if (e.code === 'KeyR') { scene.reset(); }
  });

  // ---------- UI ----------
  function togglePause() {
    scene.paused = !scene.paused;
    const btn = app.activeScene === 'jelly' ? $('btn-pause') : $('btn-pause2');
    btn.textContent = scene.paused ? '继续' : '暂停';
    btn.classList.toggle('on', scene.paused);
  }
  function toggleSlow() {
    scene.slowmo = !scene.slowmo;
    const btn = app.activeScene === 'jelly' ? $('btn-slow') : $('btn-slow2');
    btn.classList.toggle('on', scene.slowmo);
  }
  $('btn-pause').onclick = togglePause;
  $('btn-pause2').onclick = togglePause;
  $('btn-slow').onclick = toggleSlow;
  $('btn-slow2').onclick = toggleSlow;
  $('btn-reset').onclick = () => scene.reset();
  $('btn-reset2').onclick = () => scene.reset();
  $('btn-center').onclick = () => jellyScene.triggerCenter(+$('sel-jelly').value);
  $('btn-offset').onclick = () => jellyScene.triggerOffset(+$('sel-jelly').value);
  $('btn-multi').onclick = () => jellyScene.triggerMulti(+$('sel-jelly').value);
  $('btn-drop').onclick = () => tankScene.releaseBalls(8);
  $('btn-wave').onclick = () => {
    tankScene.setPaddle(true, tankScene.params.amp, tankScene.params.freq);
    $('btn-wave').classList.add('on');
    audio.startWaveLoop();
  };
  $('btn-wave-stop').onclick = () => {
    tankScene.setPaddle(false);
    $('btn-wave').classList.remove('on');
    audio.stopWaveLoop();
  };

  function bindSlider(id, valId, fn, fmt) {
    const el = $(id), val = $(valId);
    const update = () => {
      const v = +el.value;
      val.textContent = fmt ? fmt(v) : v;
      fn(v);
    };
    el.addEventListener('input', update);
    update();
  }
  bindSlider('sl-soft', 'val-soft', (v) => jellyScene.setParams({ softness: v / 100 }), (v) => (v / 100).toFixed(2));
  bindSlider('sl-tough', 'val-tough', (v) => jellyScene.setParams({ toughness: v / 100 }), (v) => (v / 100).toFixed(2));
  bindSlider('sl-mass', 'val-mass', (v) => jellyScene.setParams({ ballMass: v / 100 }), (v) => (0.25 + v / 100 * 1.35).toFixed(2) + '×');
  bindSlider('sl-height', 'val-height', (v) => jellyScene.setParams({ dropHeight: v / 100 }), (v) => (0.4 + v / 100 * 2.2).toFixed(1) + 'm');
  bindSlider('sl-amp', 'val-amp', (v) => {
    tankScene.params.amp = 0.02 + (v / 100) * 0.13;
    if (tankScene.flip.params.paddleEnabled > 0.5) tankScene.setPaddle(true, tankScene.params.amp, tankScene.params.freq);
  }, (v) => (0.02 + (v / 100) * 0.13).toFixed(2) + 'm');
  bindSlider('sl-freq', 'val-freq', (v) => {
    tankScene.params.freq = 0.25 + (v / 100) * 1.15;
    if (tankScene.flip.params.paddleEnabled > 0.5) tankScene.setPaddle(true, tankScene.params.amp, tankScene.params.freq);
  }, (v) => (0.25 + (v / 100) * 1.15).toFixed(2) + 'Hz');
  for (let g = 0; g < 4; g++) {
    bindSlider('sl-d' + g, 'val-d' + g, (v) => tankScene.setDensity(g, v * 10), (v) => (v * 10 / 1000).toFixed(2));
  }

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.onclick = () => {
      if (app.mode !== 'interactive') return;
      setActiveScene(tab.dataset.scene);
    };
  });

  document.querySelectorAll('.demo').forEach((btn) => {
    btn.onclick = () => {
      if (app.mode === 'export') return;
      const runId = btn.dataset.run;
      const demo = DEMOS[runId];
      setActiveScene(demo.scene);
      setMode('demo');
      document.querySelectorAll('.demo').forEach((b) => b.classList.toggle('on', b === btn));
      runner.start(runId);
      if (demo.scene === 'tank') audio.startWaveLoop();
    };
  });

  $('btn-help').onclick = () => $('help-overlay').classList.remove('hidden');
  $('btn-help-close').onclick = () => $('help-overlay').classList.add('hidden');
  $('btn-sound').onclick = () => {
    audio.setEnabled(!audio.enabled);
    $('btn-sound').textContent = audio.enabled ? '🔊 音效：开' : '🔇 音效：关';
    $('btn-sound').classList.toggle('on', audio.enabled);
    if (!audio.enabled) audio.stopWaveLoop();
  };

  // ---------- splash detection for audio (ball readback) ----------
  let splashTimer = 0;
  const ballPrevY = new Float32Array(48).fill(-1);
  async function detectSplashes(dt) {
    if (!audio.enabled || app.activeScene !== 'tank') return;
    splashTimer += dt;
    if (splashTimer < 0.12) return;
    splashTimer = 0;
    try {
      const data = await tankScene.flip.readBalls();
      for (let i = 0; i < 24; i++) {
        const active = data[i * 16 + 11];
        const y = data[i * 16 + 1];
        const vy = data[i * 16 + 5];
        if (active === 1 && ballPrevY[i] > 0) {
          const prev = ballPrevY[i];
          if (prev > 1.15 && y <= 1.15 && vy < -1.2) {
            audio.play({ type: 'splash', strength: Math.min(1, -vy / 5) });
          }
        }
        ballPrevY[i] = active === 1 ? y : -1;
      }
    } catch (e) { /* readback failed; ignore */ }
  }

  // ---------- videoExport interface ----------
  let exportFps = 60;
  window.videoExport = {
    runs: RUN_ORDER.slice(),
    async begin(runId, opts = {}) {
      const fps = Math.max(1, Math.round((opts && opts.fps) || 60));
      const demo = DEMOS[runId];
      if (!demo) throw new Error('videoExport.begin: unknown runId "' + runId + '"');
      setMode('export');
      document.body.classList.add('exporting');
      setActiveScene(demo.scene);
      const sc = scenes[demo.scene];
      if (sc.resetPromise) await sc.resetPromise;
      runner.start(runId);
      if (sc.resetPromise) await sc.resetPromise;
      exportFps = fps;
      const frames = Math.max(1, Math.round(demo.duration * fps));
      sc.render(camera, runner.demoTime);
      await renderer.waitIdle();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { frames };
    },
    async frame(i) {
      if (app.mode !== 'export') throw new Error('videoExport.frame: not in export mode');
      const demo = DEMOS[runner.runId];
      const sc = scenes[demo.scene];
      const target = i / exportFps;
      runner.advanceTo(target);
      sc.render(camera, runner.demoTime);
      await renderer.waitIdle();
      await new Promise((r) => requestAnimationFrame(r));
    },
    async end() {
      setMode('interactive');
      document.body.classList.remove('exporting');
      await renderer.waitIdle();
    },
  };

  // ---------- main loop ----------
  let last = performance.now();
  let acc = 0;
  let frames = 0, fpsTime = 0;
  let simTime = 0;

  function frame(now) {
    const realDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    if (app.mode === 'export') return; // export driven by videoExport.frame()
    const aspect = app.getAspect();
    if (app.mode === 'interactive') camera.update(realDt, aspect);
    if (app.mode === 'demo') {
      runner.updateRealtime(realDt);
      simTime = runner.demoTime;
    } else if (!scene.paused && !scene.resetting) {
      const scale = scene.slowmo ? 0.25 : 1.0;
      acc += realDt * scale;
      let steps = 0;
      while (acc >= FIXED_DT && steps < 12) {
        scene.step(FIXED_DT);
        simTime += FIXED_DT;
        acc -= FIXED_DT;
        steps++;
      }
      if (steps === 12) acc = 0;
    }
    scene.render(camera, app.mode === 'demo' ? runner.demoTime : simTime);
    // audio
    if (audio.enabled) {
      for (const ev of scene.drainEvents()) audio.play(ev);
      if (app.activeScene === 'tank') {
        audio.setWaveEnergy(tankScene.waveEnergy);
        detectSplashes(realDt);
      }
    } else {
      scene.drainEvents();
    }
    frames++; fpsTime += realDt;
    if (fpsTime > 0.5) {
      statusEl.textContent = (frames / fpsTime).toFixed(0) + ' FPS';
      frames = 0; fpsTime = 0;
    }
  }
  requestAnimationFrame(frame);
  document.getElementById('loading').classList.add('done');
  window.__ready = true;
}

main().catch((e) => {
  loadingText.textContent = '初始化失败: ' + e.message;
  console.error(e);
  window.__error = e.message + '\n' + (e.stack || '');
});
