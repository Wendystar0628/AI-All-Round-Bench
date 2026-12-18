// 入口：装配工程、渲染器、UI 面板、音频、快捷键与导出接口
import { Store } from './core/store.js';
import { buildDemoProject } from './demo/demo.js';
import { Renderer } from './gl/renderer.js';
import { App } from './ui/app.js';
import { CanvasView } from './ui/canvasview.js';
import { Timeline } from './ui/timeline.js';
import { PropsPanel } from './ui/props.js';
import { CurveEditor } from './ui/curve.js';
import { NodeEditor } from './ui/nodeeditor.js';
import { AudioEngine } from './audio/audio.js';
import { installVideoExport } from './export.js';
import { getProp, listAnimatableProps } from './core/model.js';
import { evalProp } from './core/eval.js';
import { setKeyAt, sortKeys } from './core/props.js';
import { deepClone, clamp, formatTime } from './core/util.js';

async function boot() {
  try { await document.fonts.ready; } catch (e) {}
  const project = buildDemoProject();
  const store = new Store(project);
  const canvas = document.getElementById('glcanvas');
  const renderer = new Renderer(canvas);
  const app = new App(store, renderer);
  app.canvasView = new CanvasView(app);
  app.timeline = new Timeline(app);
  app.propsPanel = new PropsPanel(app);
  app.curveEditor = new CurveEditor(app);
  app.nodeEditor = new NodeEditor(app);
  app.audio = new AudioEngine();
  app.buildUI();
  app.canvasView.zoomFit();
  installVideoExport(app);

  // ---- 事件接线 ----
  store.on('time', () => {
    app.updateTimeDisplay();
    app.markDirty();
    if (app.timeline) app.timeline.draw();
    if (store.playing && app.audio) app.audio.resync(store, store.time);
  });
  store.on('change', () => { app.markDirty(); });
  store.on('selection', () => {
    if (app.propsPanel) app.propsPanel.refresh();
    if (app.timeline) app.timeline.refresh();
    if (app.curveEditor && app.bottomTab === 'curve') app.curveEditor.refresh();
    app.markDirty();
  });
  store.on('project-loaded', () => { app.invalidateCaches(); app.refreshAll(); app.canvasView.zoomFit(); });

  // 首次手势解锁音频
  const unlockAudio = () => { app.audio.ensure(); app.audio.resume(); };
  window.addEventListener('pointerdown', unlockAudio, { once: false });
  window.addEventListener('keydown', unlockAudio, { once: false });

  // ---- 播放循环 ----
  let lastT = performance.now();
  let fpsAccum = 0, fpsCount = 0, fpsShown = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const comp = store.activeComp;
    if (store.playing && comp) {
      let t = store.time + dt;
      if (t >= comp.workEnd) {
        if (comp.loop) t = comp.workStart + ((t - comp.workStart) % Math.max(0.01, comp.workEnd - comp.workStart));
        else { t = comp.workEnd; store.playing = false; if (app.audio) app.audio.stop(); app.refreshTransport(); }
      }
      store.setTime(t);
      app.markDirty();
    }
    if (app.dirty && !window.__exportActive) {
      app.dirty = false;
      try {
        app.canvasView.render();
      } catch (e) {
        console.error('渲染错误', e);
        app.setStatus('渲染错误: ' + e.message);
      }
    }
    // fps 显示
    fpsAccum += dt; fpsCount++;
    if (fpsAccum > 0.5) {
      fpsShown = Math.round(fpsCount / fpsAccum);
      fpsAccum = 0; fpsCount = 0;
      const el = document.getElementById('status-fps');
      if (el) el.textContent = fpsShown + ' fps' + (store.playing ? ' ▶' : '');
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---- 快捷键 ----
  window.addEventListener('keydown', (e) => {
    const target = e.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    const comp = store.activeComp;
    if (e.key === 'Escape') { app.canvasView.penPath = null; app.closeMenu(); return; }
    if (typing) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key;
    // 空格播放暂停
    if (key === ' ' && !ctrl) { e.preventDefault(); app.togglePlay(); return; }
    if (key === 'F9') {
      e.preventDefault();
      applyEase(e.shiftKey ? 'out' : 'both');
      return;
    }
    if (ctrl && key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) app.runCommand('redo'); else app.runCommand('undo');
      return;
    }
    if (ctrl && key.toLowerCase() === 'y') { e.preventDefault(); app.runCommand('redo'); return; }
    if (ctrl && e.shiftKey && key.toLowerCase() === 'c') { e.preventDefault(); app.runCommand('precompose'); return; }
    if (ctrl && key.toLowerCase() === 'c') { e.preventDefault(); app.runCommand('copy'); return; }
    if (ctrl && key.toLowerCase() === 'v') { e.preventDefault(); app.runCommand('paste'); return; }
    if (ctrl && key.toLowerCase() === 'd') { e.preventDefault(); app.runCommand('duplicate-layer'); return; }
    if (ctrl && key.toLowerCase() === 'a') { e.preventDefault(); app.runCommand('select-all'); return; }
    if (ctrl && key.toLowerCase() === 's') { e.preventDefault(); app.runCommand('save-project'); return; }
    if (key === 'Delete' || key === 'Backspace') {
      if (store.selection.keys.length) { e.preventDefault(); app.timeline.deleteSelectedKeys(); }
      else if (store.selection.layers.length) { e.preventDefault(); app.runCommand('delete-layer'); }
      return;
    }
    if (key === 'Home') { e.preventDefault(); store.setTime(comp ? comp.workStart : 0); app.refreshTransport(); return; }
    if (key === 'End') { e.preventDefault(); store.setTime(comp ? comp.workEnd : 0); app.refreshTransport(); return; }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      e.preventDefault();
      const dir = key === 'ArrowLeft' ? -1 : 1;
      if (ctrl) app.jumpKey(dir);
      else app.stepFrame(dir * (e.shiftKey ? 10 : 1));
      return;
    }
    if (key === 'j' || key === 'J') { store.playing = true; if (app.audio) app.audio.play(store, store.time); app.refreshTransport(); return; }
    if (key === 'k' || key === 'K') { store.playing = false; if (app.audio) app.audio.stop(); app.refreshTransport(); return; }
    if (key === 'l' || key === 'L') { store.playing = true; if (app.audio) app.audio.play(store, store.time); app.refreshTransport(); return; }
    const toolKeys = { v: 'select', h: 'hand', z: 'zoom', p: 'pen', r: 'rect', o: 'ellipse', t: 'text' };
    const lk = key.toLowerCase();
    if (toolKeys[lk] && !ctrl) { app.setTool(toolKeys[lk]); return; }
  });

  // F9 缓入缓出
  function applyEase(mode) {
    const comp = store.activeComp;
    const sel = store.selection.keys;
    if (!comp || !sel.length) { app.setStatus('请先在时间轴选择关键帧'); return; }
    store.mutate('缓入缓出', () => {
      for (const kref of sel) {
        const layer = comp.layers.find(l => l.id === kref.layerId);
        if (!layer) continue;
        const prop = getProp(layer, kref.propPath);
        if (!prop) continue;
        const k = prop.keys.find(k => k.id === kref.keyId);
        if (!k) continue;
        const idx = prop.keys.indexOf(k);
        k.outI = 'bezier';
        if (mode === 'both') {
          k.tOut = { x: 0.3, y: 0 };
          const next = prop.keys[idx + 1];
          if (next) { next.inI = 'bezier'; next.tIn = { x: 0.3, y: 0 }; }
        } else {
          k.tOut = { x: 0.25, y: 0.75 };
          const next = prop.keys[idx + 1];
          if (next) { next.inI = 'bezier'; next.tIn = { x: 0.3, y: 0 }; }
        }
      }
    });
    app.invalidateCaches();
    app.refreshAll();
    app.setStatus(mode === 'both' ? '已应用缓入缓出 (F9)' : '已应用缓出 (Shift+F9)');
  }

  // ---- 调试/测试钩子 ----
  window.__editor = {
    store, app, renderer,
    get project() { return store.project; },
    renderAt(t) { store.setTime(t, { force: true }); app.markDirty(); app.canvasView.render(); app.updateTimeDisplay(); if (app.timeline) app.timeline.draw(); return true; },
    setTime(t) { store.setTime(t, { force: true }); },
    clearCaches() { app.invalidateCaches(); store.evalCtx.cache.clear(); },
    get time() { return store.time; },
  };
  window.__ready = true;
  console.log('编辑器就绪：', store.project.name, '—', store.activeComp.name);
  app.setStatus('就绪 — 空格播放，F9 缓入缓出，Ctrl+Shift+C 预合成');
}

boot().catch(e => {
  console.error('BOOT FAILED', e);
  window.__bootError = String(e && e.stack || e);
  const pre = document.createElement('pre');
  pre.style.cssText = 'color:#f66;padding:20px;font-size:13px;white-space:pre-wrap;position:fixed;inset:0;background:#17181c;z-index:9999;overflow:auto';
  pre.textContent = String(e && e.stack || e);
  document.body.appendChild(pre);
});
