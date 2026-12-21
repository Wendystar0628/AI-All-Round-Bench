/* 启动：载入字体与示例工程，初始化各视图，渲染第 0 帧 */
(function () {
  'use strict';
  const AE = window.AE;
  function fail(e) {
    console.error(e);
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:12px;top:12px;right:12px;z-index:999;background:#3a1518;border:1px solid #ff5d5d;color:#ffd9d9;padding:10px 14px;border-radius:6px;white-space:pre-wrap;font:12px/1.5 Consolas,monospace';
    d.textContent = '启动失败：' + (e && e.message ? e.message : e) + '\n' + (e && e.stack ? e.stack : '');
    document.body.appendChild(d);
  }
  function boot() {
    try {
      if (!window.AE_FONT) throw new Error('缺少 assets/font-data.js（内置字体数据）');
      AE.Font.load(window.AE_FONT);
      AE.Demo.build({});
      const A = AE.App, c = A.comp();
      A.time = 0;
      A.sel = [];
      AE.Canvas.init();
      AE.Props.init(); AE.Timeline.init(); AE.Curves.init(); AE.NodeEditor.init(); AE.Shell.init();
      A.emit('project'); A.emit('time', 0);
      A.followMarker(0); // 导览：选中「写成」阶段图层并展开它的属性行
      A.emit('select');
      A.renderNow();
      window.__ready = true;
    } catch (e) { fail(e); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
