/* 铸帧 ForgeFrame · 启动入口 */
"use strict";
(function(){
const FF=window.FF;
function boot(){
  try{
    if(!FF.GL.init(document.getElementById('glcanvas'))) return;
    FF.R2D.init();
    FF.R3D.init();
    FF.Compositor.init();
    FF.Timeline.init();
    FF.Curves.init();
    FF.NodeEditor.init();
    FF.CanvasView.init();
    FF.app.init();
    FF.CanvasView.resize();
    FF.loadDemo();
    window.addEventListener('resize',()=>{
      FF.CanvasView.resize();
      app_needsRender();
    });
    FF.app.renderFrame();
  }catch(e){
    console.error('初始化失败',e);
    const d=document.createElement('div');
    d.style.cssText='position:fixed;left:0;right:0;bottom:0;padding:10px 14px;background:#4d1414;color:#ffd7d7;font:12px Consolas,monospace;z-index:99999';
    d.textContent='初始化失败: '+(e&&e.message?e.message:e);
    document.body.appendChild(d);
  }
}
function app_needsRender(){ if(FF.app) FF.app.needsRender=true; }
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
else boot();
})();
