// Panel, toolbar, keyboard and pointer controls.
import { SPEEDS } from './main.js';

const $ = (id) => document.getElementById(id);

export function bindUI(app) {
  const canvas = app.canvas;
  const jelly = () => app.scenes.jelly;
  const tank = () => app.scenes.tank;

  // ---- scene tabs
  const tabs = [...document.querySelectorAll('[data-scene]')];
  tabs.forEach((b) => b.addEventListener('click', async () => {
    app.stopDemo();
    await app.useScene(b.dataset.scene);
  }));
  app.onSceneChange = (kind) => {
    tabs.forEach((b) => b.classList.toggle('on', b.dataset.scene === kind));
    document.querySelectorAll('[data-for]').forEach((s) => s.classList.toggle('on', s.dataset.for === kind));
    sync();
  };

  // ---- jelly controls
  const sliders = {
    mass: (v) => `${v.toFixed(1)} kg`,
    height: (v) => `${(v * 100).toFixed(0)} cm`,
    softness: (v) => `${v < 0.9 ? '偏硬' : v > 1.15 ? '偏软' : '适中'} · ${v.toFixed(2)}×`,
    toughness: (v) => `${v < 0.85 ? '易裂' : v > 1.25 ? '结实' : '适中'} · ${v.toFixed(2)}×`,
    amp: (v) => (v < 0.02 ? '静止' : v < 0.35 ? `平缓长波 · ${(v * 100).toFixed(0)}%` : v < 0.65 ? `陡波 · ${(v * 100).toFixed(0)}%` : `破碎浪 · ${(v * 100).toFixed(0)}%`),
    freq: (v) => `${v.toFixed(2)} Hz`,
  };
  const show = (id) => { $(`o-${id}`).textContent = sliders[id](Number($(id).value)); };

  for (const id of ['mass', 'height', 'softness', 'toughness']) {
    $(id).addEventListener('input', () => {
      app.stopDemo();
      jelly()?.setParams({ [id]: Number($(id).value) });
      show(id);
    });
  }
  for (const id of ['amp', 'freq']) {
    $(id).addEventListener('input', () => {
      app.stopDemo();
      tank()?.setParams({ [id]: Number($(id).value) });
      show(id);
    });
  }

  const segment = (id, apply) => {
    $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      apply(b.dataset.v);
      sync();
    }));
  };
  segment('target', (v) => jelly().setParams({ target: Number(v) }));
  segment('ball', async (v) => {
    const { BALL_TYPES } = await import('./jelly/world.js');
    jelly().setParams({ ball: v, mass: BALL_TYPES[v].mass });
    sync();
  });

  const impact = (kind) => app.trigger(() => jelly().impact(kind));
  $('hit-center').addEventListener('click', () => impact('center'));
  $('hit-offset').addEventListener('click', () => impact('offset'));
  $('hit-multi').addEventListener('click', () => impact('multi'));

  // ---- tank controls
  $('release').addEventListener('click', () => app.trigger(() => tank().release()));
  $('wave').addEventListener('click', () => {
    app.stopDemo();
    const scene = tank();
    scene.setWave(!scene.waveOn);
    sync();
  });

  const densityBox = $('densities');
  const buildDensities = () => {
    const scene = tank();
    if (!scene || densityBox.childElementCount) return;
    scene.groups.forEach((g, i) => {
      const label = document.createElement('label');
      label.className = 'slider';
      label.innerHTML = `<span><i class="dot" style="--c:${g.css}"></i>${g.label}</span><output id="o-rho${i}"></output><input type="range" id="rho${i}" min="0.15" max="3" step="0.05">`;
      densityBox.appendChild(label);
      const input = label.querySelector('input');
      input.addEventListener('input', () => {
        app.stopDemo();
        scene.setDensity(i, Number(input.value));
        showDensity(i);
      });
    });
  };
  const showDensity = (i) => {
    const v = Number($(`rho${i}`).value);
    $(`o-rho${i}`).textContent = `${v.toFixed(2)} · ${v < 0.93 ? '上浮' : v <= 1.07 ? '悬浮' : '下沉'}`;
  };

  // ---- toolbar
  const pauseButton = $('pause'), slowButton = $('slow'), soundButton = $('sound');
  const togglePause = () => { app.paused = !app.paused; sync(); };
  const cycleSpeed = () => {
    app.speed = SPEEDS[(SPEEDS.indexOf(app.speed) + 1) % SPEEDS.length];
    sync();
  };
  pauseButton.addEventListener('click', togglePause);
  slowButton.addEventListener('click', cycleSpeed);
  $('reset').addEventListener('click', async () => { await app.reset(); sync(); });
  $('rerun').addEventListener('click', async () => { await app.rerun(); sync(); });
  const demoButtons = [...document.querySelectorAll('[data-demo]')];
  demoButtons.forEach((b) => b.addEventListener('click', async () => { await app.playDemo(b.dataset.demo); sync(); }));
  soundButton.addEventListener('click', () => {
    app.sound.setEnabled(!app.sound.enabled);
    sync();
  });
  app.onDemoChange = (id) => {
    demoButtons.forEach((b) => b.classList.toggle('on', b.dataset.demo === id));
    if (!id) $('progress').style.width = '0';
    sync();
  };
  app.onProgress = (p) => { $('progress').style.width = `${(p * 100).toFixed(1)}%`; };

  // reflect the current state of the scenes in the widgets
  function sync() {
    pauseButton.textContent = app.paused ? '继续' : '暂停';
    pauseButton.classList.toggle('on', app.paused);
    slowButton.textContent = `慢放 ${app.speed}×`;
    slowButton.classList.toggle('on', app.speed !== 1);
    soundButton.textContent = `声音：${app.sound.enabled ? '开' : '关'}`;
    soundButton.setAttribute('aria-pressed', String(app.sound.enabled));
    const j = jelly();
    if (j) {
      const p = j.params;
      for (const id of ['mass', 'height', 'softness', 'toughness']) { $(id).value = p[id]; show(id); }
      $('target').querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === p.target));
      $('ball').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === p.ball));
    }
    const t = tank();
    if (t) {
      buildDensities();
      for (const id of ['amp', 'freq']) { $(id).value = t.params[id]; show(id); }
      t.groups.forEach((g, i) => { $(`rho${i}`).value = g.density; showDensity(i); });
      $('wave').firstChild.textContent = t.waveOn ? '停止造浪' : '开始造浪';
      $('wave').classList.toggle('on', t.waveOn);
    }
  }
  app.syncUI = sync;

  // ---- keyboard
  addEventListener('keydown', async (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || app.exporting) return;
    const k = e.key.toLowerCase();
    const isJelly = app.scene?.kind === 'jelly';
    if (k === ' ') { e.preventDefault(); togglePause(); }
    else if (k === 's') cycleSpeed();
    else if (k === 'r') { await app.reset(); sync(); }
    else if (k === 'enter') { e.preventDefault(); await app.rerun(); sync(); }
    else if (k === 'h') document.body.classList.toggle('clean');
    else if (k === 'm') soundButton.click();
    else if (k === 'tab') { e.preventDefault(); app.stopDemo(); await app.useScene(isJelly ? 'tank' : 'jelly'); }
    else if (isJelly && k === '1') impact('center');
    else if (isJelly && k === '2') impact('offset');
    else if (isJelly && k === '3') impact('multi');
    else if (!isJelly && k === 'b') $('release').click();
    else if (!isJelly && k === 'w') $('wave').click();
  });

  // ---- pointer: orbit, pan, zoom, pick
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey };
    canvas.setPointerCapture(e.pointerId);
    app.sound.unlockIfEnabled();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || app.demo) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.pan) app.camera.pan(dx, dy);
    else app.camera.orbit(dx, dy);
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!app.demo) app.camera.zoom(e.deltaY);
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((e.clientY - rect.top) / rect.height) * 2;
    const m = app.camera.invViewProj;
    const unproject = (z) => {
      const p = [0, 1, 2, 3].map((r) => m[r] * nx + m[4 + r] * ny + m[8 + r] * z + m[12 + r]);
      return [p[0] / p[3], p[1] / p[3], p[2] / p[3]];
    };
    const a = unproject(0.1), b = unproject(0.99);
    const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...dir);
    app.scene.pick?.(app, app.camera.eye, dir.map((c) => c / l));
  });
}
