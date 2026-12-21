// main.js — bootstrap
import { loadGlyphs, loadFont } from './glyphs.js';
import { buildDemoProject } from './demo.js';
import { Renderer } from './renderer.js';
import { Undo, serialize, deserialize, makeComp } from './model.js';
import * as util from './util.js';
import * as nodes from './nodes.js';
window.__m4invert = util.m4invert;
window.__m4apply = util.m4apply;
window.__model = { makeComp };
window.__nodes = nodes;
import { AudioEngine } from './audio.js';
import { installVideoExport } from './export.js';
import { buildUI } from './ui.js';
import { invalidateSim } from './particles.js';

async function boot() {
  await loadFont();
  await loadGlyphs();

  const app = {
    project: null,
    time: 0,
    playing: false,
    loop: true,
    exportMode: false,
    exportFps: 30,
    view: { zoom: 1, pan: [0, 0] },
    sel: new Set(),          // selected layer ids
    selProp: null,           // {layerId, path} for graph editor
    sideView: 'comp',        // comp | nodes | graph
    tlZoom: 30,
    snap: true,
    renderer: null,
    audio: new AudioEngine(),
    dirty: true,
  };
  app.activeComp = () => app.project.comps.find(c => c.id === app.project.activeCompId) || app.project.comps[0];
  app.setTime = (t) => {
    const comp = app.activeComp();
    t = Math.max(comp.workStart, Math.min(comp.workEnd, t));
    if (t !== app.time) { app.time = t; app.dirty = true; }
  };
  app.markDirty = () => { app.dirty = true; app.renderer && app.renderer.bump(); invalidateSim(); };
  app.renderNow = async () => {
    app.dirty = false;
    const comp = app.activeComp();
    app.renderer.render(app.project, comp, app.time, app.view);
    ui.drawOverlay();
    ui.renderTimeline();
    ui.renderTimecode();
    await new Promise(r => requestAnimationFrame(r));
  };

  // undo (snapshot based)
  const getState = () => serialize(app.project);
  const setState = (s) => {
    app.project = deserialize(s);
    app.renderer.bump();
    app.dirty = true;
    ui.refreshAll();
  };
  app.undo = new Undo(getState, setState);

  // load demo (fresh open always loads the demo project)
  app.project = buildDemoProject();
  app.renderer = new Renderer(document.getElementById('glcanvas'));

  const ui = buildUI(app);
  app.ui = ui;
  installVideoExport(app);

  // playback loop
  let last = performance.now();
  let audioScheduledTo = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (app.playing && !app.exportMode) {
      const comp = app.activeComp();
      let t = app.time + dt;
      if (t > comp.workEnd) {
        if (app.loop) t = comp.workStart + (t - comp.workEnd);
        else { t = comp.workEnd; app.playing = false; }
      }
      app.setTime(t);
      if (app.audio.ctx) {
        const horizon = app.time + 0.25;
        if (audioScheduledTo < app.time) audioScheduledTo = app.time;
        if (audioScheduledTo < horizon) {
          app.audio.scheduleComp(app.project, comp, audioScheduledTo, horizon - audioScheduledTo + 0.05);
          audioScheduledTo = horizon;
        }
      }
    }
    if (app.dirty) app.renderNow();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // first user gesture enables audio
  const unlock = () => { app.audio.ensure(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  // save / open
  document.getElementById('btnSave').onclick = () => {
    localStorage.setItem('ae-editor-project', serialize(app.project));
    ui.flash('已保存到本地');
  };
  document.getElementById('btnOpen').onclick = () => {
    const s = localStorage.getItem('ae-editor-project');
    if (s) { setState(s); ui.flash('已载入本地工程'); } else ui.flash('没有已保存的工程');
  };
  document.getElementById('btnExportJson').onclick = () => {
    const blob = new Blob([serialize(app.project)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (app.project.name || 'project') + '.json';
    a.click();
  };
  const fi = document.getElementById('fileInput');
  document.getElementById('btnImportJson').onclick = () => fi.click();
  fi.onchange = async () => {
    const f = fi.files[0];
    if (f) { setState(await f.text()); ui.flash('已导入工程'); }
  };
  document.getElementById('btnNewComp').onclick = () => {
    app.undo.push('newcomp');
    const c = makeComp('合成 ' + (app.project.comps.length + 1), 1280, 720, 30, 10);
    app.project.comps.push(c);
    app.project.activeCompId = c.id;
    app.renderer.bump();
    ui.refreshAll();
  };

  ui.refreshAll();
  app.setTime(0);
  app.dirty = true;
  window.__app = app;
}
boot().catch(e => {
  document.body.innerHTML = '<pre style="color:#f66;padding:20px">启动失败: ' + e.stack + '</pre>';
  console.error(e);
});
