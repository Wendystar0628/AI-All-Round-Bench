// export.js — window.videoExport 逐帧接口
export function installVideoExport(app) {
  window.videoExport = {
    runs: ['demo'],
    async begin(runId, opts = {}) {
      if (runId !== 'demo') throw new Error('未知 run: ' + runId);
      const fps = opts.fps || 30;
      app.exportFps = fps;
      app.exportMode = true;
      const comp = app.activeComp();
      app.setTime(0);
      await app.renderNow();
      return { frames: Math.round(comp.duration * fps) };
    },
    async frame(i) {
      const fps = app.exportFps || 30;
      app.setTime(i / fps);
      await app.renderNow();
    },
    async end() {
      app.exportMode = false;
      app.setTime(0);
      await app.renderNow();
    },
  };
}
