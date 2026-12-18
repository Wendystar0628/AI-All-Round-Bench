// window.videoExport：整个编辑器的逐帧导出接口
export function installVideoExport(app) {
  const store = app.store;
  let exportFps = 30;
  let active = false;

  const api = {
    runs: ['demo'],
    async begin(runId, opts = {}) {
      if (runId !== 'demo') throw new Error('未知运行段: ' + runId);
      exportFps = opts.fps || 30;
      active = true;
      window.__exportActive = true;
      // 回到示例起始状态
      store.playing = false;
      if (app.audio) app.audio.stop();
      // 重新载入示例工程，保证确定性起点
      const { buildDemoProject } = await import('./demo/demo.js');
      const project = buildDemoProject();
      store.project = project;
      store.time = 0;
      store.setSelection({ layers: [], keys: [], props: [] });
      store.version++;
      store.evalCtx.cache.clear();
      store.evalCtx.transformCache.clear();
      app.invalidateCaches();
      app.refreshAll();
      app.canvasView.zoomFit();
      // 等待两帧确保首帧已显示
      await nextFrame(); await nextFrame();
      app.canvasView.render();
      await nextFrame();
      const comp = store.activeComp;
      return { frames: Math.round(comp.duration * exportFps) };
    },
    async frame(i) {
      if (!active) throw new Error('请先调用 begin()');
      const t = i / exportFps;
      store.setTime(t, { force: true });
      // 同步全部界面
      app.refreshTransport();
      if (app.timeline) app.timeline.refresh();
      if (app.propsPanel) app.propsPanel.refresh();
      if (app.curveEditor && app.bottomTab === 'curve') app.curveEditor.refresh();
      app.canvasView.render();
      // 确保第 i 帧已完整显示在页面上
      await nextFrame(); await nextFrame();
      return true;
    },
    end() {
      active = false;
      store.playing = false;
      app.refreshAll();
    },
    get active() { return active; },
  };
  window.videoExport = api;
  return api;
}

function nextFrame() {
  return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}
