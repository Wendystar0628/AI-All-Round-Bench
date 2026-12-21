(function(global){
'use strict';
window.forgeReady=new Promise(resolve=>{window.__resolveForgeReady=resolve});
let needsRender=true,last=performance.now(),lastUI=0,exporting=false,exportFps=30,restorePlaying=false;
function mark(){needsRender=true}
function loop(now){const dt=Math.min(.1,(now-last)/1000);last=now;const comp=P.comp();if(P.state.playing&&!exporting&&comp){let t=P.state.currentTime+dt;const [ws,we]=comp.workArea;if(t>we){if(P.state.loop)t=ws+(t-we)%(we-ws||1);else{t=we;P.state.playing=false}}if(Math.abs(t-P.state.currentTime)>.00001){P.state.currentTime=t;P.emit('time',t);needsRender=true}A.update(t,P.state.playing,comp)}
  if(needsRender&&R.ready&&!exporting){R.render(P.state.currentTime);needsRender=false;if(now-lastUI>80){UI.syncInspectorValues();lastUI=now}}
  requestAnimationFrame(loop);
}
function init(){try{P.loadDefault();N.sync();R.init();UI.attach();UI.renderAll();R.render(P.state.currentTime);UI.updateTime();UI.updateStage();needsRender=false;window.__resolveForgeReady(true);requestAnimationFrame(loop)}catch(e){console.error(e);const el=document.getElementById('emptyState');el.classList.remove('hidden');el.innerHTML=`<div><svg><use href="#i-warning"/></svg><h2>渲染器初始化失败</h2><p>${String(e.message).replace(/[<>]/g,'')}</p></div>`;window.__resolveForgeReady(false)}}
P.on('time',mark);P.on('change',()=>{PS.invalidate();mark()});P.on('project',()=>{PS.invalidate();mark()});P.on('selection',mark);P.on('history',()=>{PS.invalidate();mark()});
window.addEventListener('resize',()=>{if(R.ready)R.resize();mark()});
if(window.ResizeObserver){new ResizeObserver(()=>{if(R.ready)R.resize();mark()}).observe(document.getElementById('viewer'))}
document.addEventListener('visibilitychange',()=>{last=performance.now()});
window.videoExport={
  runs:['demo'],
  async begin(runId,options={}){await window.forgeReady;if(runId!=='demo')throw new Error('未知导出段落：'+runId);exporting=true;exportFps=Number(options.fps||30);restorePlaying=P.state.playing;P.state.playing=false;A.exporting=true;A.scheduled.clear();P.time(0);R.render(0,P.comp());UI.updateTime();UI.updateStage();await new Promise(requestAnimationFrame);return{frames:Math.round(P.comp().duration*exportFps),fps:exportFps}},
  async frame(i){if(!exporting)throw new Error('请先调用 videoExport.begin');i=Math.max(0,Math.floor(i));const t=i/exportFps;P.state.currentTime=M.clamp(t,0,P.comp().duration);P.emit('time',P.state.currentTime);R.render(P.state.currentTime,P.comp());UI.syncInspectorValues();UI.updateStage();await new Promise(requestAnimationFrame);return{frame:i,time:P.state.currentTime}},
  end(){exporting=false;A.exporting=false;P.state.playing=restorePlaying;A.lastTime=P.state.currentTime;mark();return true}
};
window.forge={P,R,UI,T,N,PS,A,G,M,X,render:()=>{R.render(P.state.currentTime);UI.updateTime()},seek:t=>{P.state.playing=false;P.time(t);R.render(P.state.currentTime);UI.updateTime();return P.state.currentTime}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})(window);
