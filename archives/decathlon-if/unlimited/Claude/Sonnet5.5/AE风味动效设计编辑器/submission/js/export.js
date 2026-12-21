/* export.js — 整个编辑器的逐帧接口 window.videoExport（begin / frame / end） */
(function () {
  const AE = globalThis.AE = globalThis.AE || {};
  // 等待一帧合成显示；若页面在后台导致 rAF 暂停，则超时放行
  const raf = () => new Promise(r => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(fin); setTimeout(fin, 200); });
  const settle = async () => { await raf(); await raf(); };
  const ready = async () => {
    for (let i = 0; i < 400; i++) { if (AE.App && AE.App.project && AE.Viewer && AE.Viewer.renderer && AE.Timeline && AE.Props) return true; await new Promise(r => setTimeout(r, 25)); }
    return false;
  };
  const S = { fps: 30, frames: 0, active: false, last: -1 };

  const VE = window.videoExport = {
    runs: ['demo'],
    // 回到这一段的起始状态：载入示例工程、预热渲染与着色器，回到第 0 秒
    async begin(runId, o) {
      await ready();
      const App = AE.App; const fps = Math.max(1, Math.round((o && o.fps) || 30));
      App.stopPlay(); App.exporting = true; S.active = true; S.fps = fps; S.last = -1;
      try { if (AE.Audio && AE.Audio.stop) AE.Audio.stop(); } catch (e) { }
      // 起始状态：全新的示例工程（保证导出与用户之前的编辑无关）
      App.setProject(AE.Demo.build()); AE.Demo.prepareUI && AE.Demo.prepareUI(App);
      App.view.zoom = 0; AE.Viewer.setTool && AE.Viewer.setTool('select'); AE.Bottom && AE.Bottom.show('curves'); AE.UI.closePopup && AE.UI.closePopup(); AE.UI.closeModal && AE.UI.closeModal();
      const dur = App.comp.dur; S.frames = Math.round(dur * fps);
      // 预热：编译着色器、生成几何与字形缓存、网格加速结构
      for (const t of [0, 7.0, 10.1]) { App.time = t; App.emit('time', t); try { App.renderNow(); } catch (e) { console.error(e); } }
      AE.Sim && AE.Sim.reset(); AE.Evaluator && App.ev.invalidate && App.ev.invalidate();
      App.time = 0; App.emit('time', 0); App.renderNow(); await settle();
      return { frames: S.frames };
    },
    // 使整个编辑器落在第 i / fps 秒；返回时第 i 帧已完整显示
    async frame(i) {
      const App = AE.App; i = Math.max(0, Math.min(S.frames - 1, Math.round(i)));
      const t = Math.min(i / S.fps, App.comp.dur - 1e-6);
      App.time = t; S.last = i;
      try { App.emit('time', t); } catch (e) { console.error(e); }
      try { App.renderNow(); } catch (e) { console.error(e); }
      await settle();
      return i;
    },
    // 回到正常的可操作状态
    end() {
      const App = AE.App; S.active = false; App.exporting = false;
      App.time = 0; App.emit('time', 0); App.requestRender();
    },
  };
})();
