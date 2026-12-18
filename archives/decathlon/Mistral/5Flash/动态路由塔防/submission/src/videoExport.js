// 视频导出接口：window.videoExport
// begin(runId, {fps}) 回到演示起始局面并返回总帧数；frame(i) 同步推进到第 i 帧并呈现；end() 回到可操作状态。
export function installVideoExport(hooks) {
  window.videoExport = {
    runs: ['demo-1', 'demo-2', 'demo-3'],
    async begin(runId, opts = {}) {
      const fps = opts.fps ?? 60;
      if (!window.videoExport.runs.includes(runId)) throw new Error('unknown run: ' + runId);
      const frames = hooks.startExport(runId, fps);
      return { frames };
    },
    async frame(i) {
      hooks.exportFrame(i);
      // 渲染已在 exportFrame 内同步完成；等待一帧确保合成器呈现
      await new Promise(r => requestAnimationFrame(() => r()));
    },
    end() {
      hooks.endExport();
    },
  };
}
