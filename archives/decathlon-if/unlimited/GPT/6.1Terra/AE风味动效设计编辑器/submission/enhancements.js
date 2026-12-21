// Example controls use the same animated-property mechanism as ordinary layers.
const inspectBeforeExample = inspect;
inspect = function(){
  inspectBeforeExample();
  const layer=project.layers[selected]; if(!layer) return;
  const fields=layer.role==='hero' ? [['reveal','书写进度',1],['build','成块进度',1],['heat','灼热程度',1]] : layer.role==='sound' ? [['volume','音量 %',100],['pitch','音高 %',100]] : [];
  if(!fields.length) return;
  const box=document.createElement('div'); box.className='layer-details';
  box.innerHTML='<div class="section-title">⌄　'+(layer.role==='hero'?'锻字阶段':'锻击音色')+'</div>'+fields.map(([key,label])=>`<div class="prop"><label>${label}</label><input type="number" step="any" data-example="${key}"><span class="diamond" data-example-key="${key}">${layer.anim?.[key]?'◆':'◇'}</span></div>`).join('')+(layer.role==='hero'?'<p class="hint">阶段值范围 0–1；菱形控制关键帧。修改文字会重新生成字形及火星位置。</p>':'<p class="hint">音色由内置振荡器合成，时间轴标记为锻击时刻。</p>');
  document.querySelector('#inspector').append(box);
  fields.forEach(([key,label,def])=>{
    const input=box.querySelector(`[data-example="${key}"]`);input.value=+val(layer,key,def).toFixed(3);
    input.onchange=()=>{let n=Number(input.value);if(!Number.isFinite(n))return;snapshot();setVal(layer,key,layer.role==='hero'?clamp(n):clamp(n,0,200));draw();renderUI()};
    box.querySelector(`[data-example-key="${key}"]`).onclick=()=>{snapshot();layer.anim ||= {};if(layer.anim[key]){layer[key]=val(layer,key,def);delete layer.anim[key]}else layer.anim[key]=[{t:+t.toFixed(4),v:val(layer,key,def)}];renderUI();draw()};
  });
};
// Export samples the original demo without overwriting an open project.
const exportBeginBase=videoExport.begin, exportEndBase=videoExport.end;
let exportRestore=null;
videoExport.begin=async function(id,options){
  if(id!=='demo')throw Error('未知导出片段');
  if(!exportRestore)exportRestore={project:structuredClone(project),selected,t,playing};
  project=structuredClone(initial);selected=3;playing=false;sounded.clear();
  return exportBeginBase(id,options);
};
videoExport.end=function(){
  exportEndBase();
  if(exportRestore){const old=exportRestore;exportRestore=null;project=old.project;selected=old.selected;t=old.t;playing=false;$('#play').textContent='▶';renderUI();draw();}
};
renderUI();draw();
// Re-render once after caches and inspection have settled, so the first sample
// of a newly generated glyph matches later visits to the same frame.
const sampleFrameBase=videoExport.frame;
videoExport.frame=async function(index){await sampleFrameBase(index);draw();await new Promise(requestAnimationFrame)};
// Right click a real timeline key to choose its outgoing temporal interpolation.
const renderBeforeInterpolation=renderUI;
renderUI=function(){
  renderBeforeInterpolation();
  document.querySelectorAll('#tracks .track').forEach((track,index)=>{
    const layer=project.layers[index], keys=Object.entries(layer.anim||{}).flatMap(([property,list])=>list.map(key=>({property,key})));
    track.querySelectorAll('.key').forEach((element,i)=>{
      const entry=keys[i-(layer.keys||[]).length];if(!entry)return;
      element.title='拖动关键帧 · 右键切换插值';
      element.oncontextmenu=event=>{
        event.preventDefault();event.stopPropagation();document.querySelector('.key-menu')?.remove();
        const menu=document.createElement('div');menu.className='key-menu';
        [['linear','线性'],['bezier','缓入缓出'],['hold','定格']].forEach(([kind,label])=>{const button=document.createElement('button');button.textContent=label;button.onclick=()=>{snapshot();entry.key.interpolation=kind;entry.key.ease=false;menu.remove();draw();renderUI();document.querySelector('.curve-editor')?.refreshCurve?.()};menu.append(button)});
        Object.assign(menu.style,{left:event.clientX+'px',top:event.clientY+'px'});document.body.append(menu);
        setTimeout(()=>document.addEventListener('pointerdown',()=>menu.remove(),{once:true}),0);
      };
    });
  });
};
renderUI();
// Corner handles scale; Alt-drag rotates around the displayed layer centre.
selectionFrame.querySelectorAll('i').forEach(handle=>{
  handle.title='拖动缩放 · Alt 拖动旋转';
  handle.addEventListener('pointerdown',event=>{
    const layer=project.layers[selected];if(!layer||layer.locked)return;
    event.preventDefault();event.stopPropagation();snapshot();
    const bounds=selectionFrame.getBoundingClientRect(),cx=bounds.left+bounds.width/2,cy=bounds.top+bounds.height/2;
    const distance=Math.max(1,Math.hypot(event.clientX-cx,event.clientY-cy)),angle=Math.atan2(event.clientY-cy,event.clientX-cx);
    const scale=val(layer,'scale',100),rotation=val(layer,'rotation',0),rotate=event.altKey;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove=move=>{if(!move.buttons)return;if(rotate)setVal(layer,'rotation',rotation+(Math.atan2(move.clientY-cy,move.clientX-cx)-angle)*180/Math.PI);else setVal(layer,'scale',Math.max(1,scale*Math.hypot(move.clientX-cx,move.clientY-cy)/distance));draw();inspect()};
    handle.onpointerup=()=>{handle.onpointermove=null;renderUI()};
  });
});
const inspectBeforeLock=inspect;
inspect=function(){inspectBeforeLock();const layer=project.layers[selected];if(layer?.locked){document.querySelectorAll('#inspector input,#inspector textarea,#inspector select,#inspector button').forEach(el=>el.disabled=true)}};
const renderBeforeLock=renderUI;
renderUI=function(){renderBeforeLock();document.querySelectorAll('#layers .layer-row').forEach((row,i)=>{const lock=row.querySelector('.lock');if(lock){lock.textContent=project.layers[i].locked?'◆　▣':'◇　▣';lock.title=project.layers[i].locked?'解锁图层':'锁定图层'}})};
renderUI();
