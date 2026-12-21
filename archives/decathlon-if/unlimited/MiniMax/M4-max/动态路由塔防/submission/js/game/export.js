/* 动态路由塔防 · 视频导出接口（逐帧确定性推进，第 i 帧对应游戏时刻 i / fps） */
(function (g) {
  'use strict';
  var TD = g.TD;
  var state = { runId: null, fps: 60, frames: 0, last: -1 };

  function begin(runId, opts) {
    var app = TD.app;
    opts = opts || {};
    var fps = (opts.fps > 0 ? opts.fps : 60);
    var def = TD.DEMOS.filter(function (d) { return d.id === runId; })[0];
    if (!def) return Promise.reject(new Error('未知的演示：' + runId + '（可选：' + TD.DEMOS.map(function (d) { return d.id; }).join(', ') + '）'));
    app.exportMode = true;
    app.world.lockCamera = true; // 导出期间镜头只由演示脚本驱动，不随窗口尺寸变化复位
    app.startDemo(runId);
    state.runId = runId; state.fps = fps; state.frames = Math.round(def.dur * fps); state.last = 0;
    app.world.rig.k = 60; app.demo.update(0);
    app.world.frame(0); app.ui.frame(0);
    return Promise.resolve({ frames: state.frames, fps: fps, duration: def.dur });
  }

  function frame(i) {
    var app = TD.app;
    if (!app.exportMode || !app.demo) return Promise.reject(new Error('请先调用 videoExport.begin()'));
    i = Math.max(0, i | 0);
    var target = i / state.fps, guard = 0;
    if (i < state.last) return Promise.reject(new Error('frame(i) 需要从 0 起依次调用'));
    while (app.demo.t < target - 1e-9 && guard++ < 10000) {
      var dt = Math.min(1 / state.fps, target - app.demo.t);
      app.exportAdvance(dt);
    }
    state.last = i;
    return Promise.resolve();
  }

  function end() {
    var app = TD.app;
    app.world.lockCamera = false;
    if (app.exportMode) app.exitDemo();
    state.runId = null; state.last = -1;
    return Promise.resolve();
  }

  g.videoExport = { runs: TD.DEMOS.map(function (d) { return d.id; }), begin: begin, frame: frame, end: end };
})(window);
