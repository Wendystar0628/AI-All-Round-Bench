// 视频导出接口：逐帧推进，画面与真实时间、机器快慢无关
import { DEMO_IDS, DEMOS } from './demos.js';

export function installExport(app) {
  let cur = null, chain = Promise.resolve();
  const lock = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
  const raf = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 250); });
  const start = async (id) => { await app.player.begin(id); cur.at = -1; };
  window.videoExport = {
    runs: [...DEMO_IDS],
    begin: (runId, { fps } = {}) => lock(async () => {
      await app.whenReady;
      const d = DEMOS.find((x) => x.id === runId); if (!d) throw new Error('未知的 run：' + runId);
      const f = Math.max(1, Math.round(Number(fps) || 60));
      await app.enterExport(); cur = { id: runId, fps: f, frames: Math.max(1, Math.round(d.duration * f)) };
      await start(runId); await app.exportRender(); await raf();
      return { frames: cur.frames };
    }),
    frame: (i) => lock(async () => {
      if (!cur) throw new Error('请先调用 begin');
      i = Math.max(0, Math.min(cur.frames - 1, Math.floor(i)));
      if (i < cur.at) await start(cur.id);
      await app.player.advance(i / cur.fps); cur.at = i;
      await app.exportRender(); await raf(); await raf();
    }),
    end: () => { cur = null; return lock(() => app.leaveExport()); },
  };
}
