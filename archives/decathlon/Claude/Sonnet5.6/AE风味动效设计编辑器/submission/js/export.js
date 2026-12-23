// 离线导出接口：按帧推进整个编辑器界面（时间由导出方控制，不走播放循环与音频时钟）
import { store } from './core/store.js';

const RUNS = ['demo'];
const nextPaint = () => new Promise((resolve) => {
  let done = false;
  const finish = () => { if (!done) { done = true; resolve(); } };
  requestAnimationFrame(() => requestAnimationFrame(finish));
  setTimeout(finish, 120);
});

export function installExport(app) {
  let session = null;
  window.videoExport = {
    runs: RUNS.slice(),
    async begin(runId, { fps = 30 } = {}) {
      if (!RUNS.includes(runId)) throw new Error(`未知的导出项目：${runId}`);
      if (!(fps > 0 && fps <= 240)) throw new Error('fps 无效');
      await app.ready;
      await document.fonts.ready;
      if (store.playing) app.pause();
      if (session) this.end();
      window.__exporting = true;
      store.exporting = true;
      document.body.classList.add('exporting');
      // 从确定的初始状态开始：重新载入示例
      const view = { ...store.view, pan: store.view.pan.slice() };
      await app.loadDemo(false);
      app.showTab('timeline');
      Object.assign(store.view, { overlays: false, grid: false, wireframe: false, safe: false, mode: 'camera', zoom: 'fit', pan: [0, 0], resolution: 1, tool: 'select' });
      app.viewport.buildBar();
      app.viewport.renderer.particles.clear();
      app.viewport.renderer.invalidate();
      app.timeline.fitted = true;
      app.timeline.scroller.scrollTop = 0;
      await app.updateAudio();
      store.setTime(0, { snap: false });
      const comp = store.comp;
      session = { fps, frames: Math.round(comp.duration * fps), view, next: 0 };
      app.refreshUI();
      await nextPaint();
      return { frames: session.frames };
    },
    async frame(i) {
      if (!session) throw new Error('请先调用 begin()');
      if (!Number.isInteger(i) || i < 0 || i >= session.frames) throw new Error(`帧号超出范围：${i}`);
      const t = i / session.fps;
      store.time = Math.min(t, store.comp.duration - 1e-6);
      app.refreshUI();
      app.viewport.render({ samples: 24 });
      app.viewport.renderer.gl.finish();
      await nextPaint();
      session.next = i + 1;
    },
    end() {
      if (!session) return;
      Object.assign(store.view, session.view);
      session = null;
      store.exporting = false;
      window.__exporting = false;
      document.body.classList.remove('exporting');
      app.viewport.buildBar();
      store.setTime(0);
      app.demoLayout();
      app.refresh();
    },
  };
}
