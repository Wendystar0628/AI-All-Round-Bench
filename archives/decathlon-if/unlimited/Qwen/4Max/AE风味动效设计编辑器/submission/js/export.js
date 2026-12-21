/* 铸帧 ForgeFrame · 整个编辑器的逐帧导出接口
   window.videoExport.runs / begin / frame / end
   导出模式下正常播放循环与音频时钟不推进时间；取样为确定性纯函数。 */
"use strict";
(function(){
const FF=window.FF;

window.videoExport={
  runs:['demo'],
  async begin(runId,opts){
    if(runId!=='demo') throw new Error('未知片段: '+runId);
    const app=FF.app;
    const fps=Math.max(1,(opts&&opts.fps)||60);
    app.pause();
    FF.Audio.stop();
    const proj=FF.Demo.build();
    app.setProject(proj);
    app.exportMode=true;
    app.__exportFps=fps;
    app.loop=false;
    // 展示属性面板与时间轴关键帧：选中主角「金字」
    const gold=FF.layerByName(app.comp,'金字');
    app.selection=gold?[gold.id]:[];
    app.selKeys=[]; app.selProp=null;
    app.hud.paths=false;
    if(gold) FF.Timeline.st.expanded.add(gold.id);
    const tlw=document.getElementById('timelineView').clientWidth||1200;
    FF.Timeline.st.pxPerSec=Math.max(24,Math.min(160,(tlw-FF.Timeline.st.headerW-24)/app.comp.duration));
    FF.Timeline.st.scrollX=0;
    FF.CanvasView.resize();
    app.setTime(0);
    // 预构建粒子模拟（快照缓存使任意时刻取样确定且快速）
    const ctx=FF.Eval.frame(proj,app.comp,0);
    for(const l of app.comp.layers){
      if(l.type==='particles') FF.Particles.stateAt(ctx,l,app.comp.duration);
    }
    app.setTime(0);
    app.refreshAll();
    app.renderFrame();
    FF.GL.gl.flush();
    return {frames:Math.round(app.comp.duration*fps)};
  },
  async frame(i){
    const app=FF.app;
    if(!app.exportMode||!app.comp) return;
    const fps=app.__exportFps||60;
    const t=Math.min(i/fps,app.comp.duration-1e-4);
    app.setTime(t);
    app.renderFrame();
    FF.GL.gl.flush();
  },
  end(){
    const app=FF.app;
    app.exportMode=false;
    app.__exportFps=0;
    app.loop=true;
    app.hud.paths=true;
    app.needsRender=true;
    app.refreshAll();
    app.renderFrame();
  },
};
})();
