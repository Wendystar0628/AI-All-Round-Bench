(function(global){
'use strict';
const $=id=>document.getElementById(id);
const icon=name=>`<svg class="icon"><use href="#i-${name}"/></svg>`;
const fmtTime=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}`;
function edgeKey(a,b){return a<b?a+'|'+b:b+'|'+a;}
class Game{
 constructor(){
  this.renderer=new Renderer($('glcanvas'));this.scene=new Scene(this.renderer);this.audio=audio;
  this.mode='menu';this.mapIndex=0;this.map=null;this.time=0;this.lastFrame=performance.now();this.uiAccum=0;this.exportMode=false;this.exportFPS=30;this.exportLast=0;
  this.towers=[];this.enemies=[];this.projectiles=[];this.effects=[];this.routes={};this.previewRoutes=null;this.previewAction=null;
  this.selectedTower=null;this.selectedNode=null;this.selectedEnemy=null;this.selectedPlatform=null;this.selectedEdge=null;this.selectedObstacle=null;this.hoverNode=null;this.placement=null;this.itemTargeting=null;this.pendingOrientation=null;
  this.cooldowns={isolate:0,downgrade:0,backup:0};this.skillCooldowns={};this.demo=null;this.pendingBossBlackhole=null;this.subtitle=null;this.logs=[];this.toasts=[];this.nextId=1;
  this.bindEvents();this.renderBuildList();this.renderItemDock();this.renderHandbook('towers');this.bindExport();this.resizeDemoCursor();
  requestAnimationFrame(t=>this.loop(t));
  setTimeout(()=>{$('loading').style.opacity='0';setTimeout(()=>$('loading').classList.add('hidden'),500);},350);
 }
 bindEvents(){
  document.querySelectorAll('[data-map]').forEach(b=>b.addEventListener('click',()=>{this.audio.init();this.audio.sfx('ui');this.startMap(+b.dataset.map);}));
  document.querySelectorAll('[data-demo]').forEach(b=>b.addEventListener('click',()=>{this.audio.init();this.audio.sfx('ui');this.startDemo(b.dataset.demo);}));
  $('menu-settings').onclick=()=>{this.audio.init();this.audio.sfx('ui');this.openModal('settings-modal');};
  $('menu-sound').onclick=()=>this.toggleMute();
  $('btn-pause').onclick=()=>this.togglePause();$('resume-btn').onclick=()=>this.togglePause(false);
  $('btn-speed').onclick=()=>this.cycleSpeed();$('btn-camera').onclick=()=>{this.renderer.resetCamera();this.audio.sfx('ui');};
  $('btn-help').onclick=()=>{this.openHandbook();};$('btn-menu').onclick=()=>this.openPause();
  $('pause-restart').onclick=()=>this.startMap(this.mapIndex);$('pause-menu').onclick=()=>this.returnToMenu();
  $('report-restart').onclick=()=>this.startMap(this.mapIndex);$('report-menu').onclick=()=>this.returnToMenu();
  $('exit-demo').onclick=()=>this.returnToMenu();
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>this.closeModal(b.dataset.close));
  document.querySelectorAll('.modal').forEach(m=>m.addEventListener('click',e=>{if(e.target===m&&m.id!=='report-modal')this.closeModal(m.id);}));
  document.querySelectorAll('[data-build-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-build-tab]').forEach(x=>x.classList.toggle('active',x===b));this.buildTab=b.dataset.buildTab;this.renderBuildList();});
  document.querySelectorAll('[data-hb]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-hb]').forEach(x=>x.classList.toggle('active',x===b));this.renderHandbook(b.dataset.hb);});
  $('volume-slider').oninput=e=>{this.audio.init();this.audio.setVolume(+e.target.value/100);};
  $('ui-volume-slider').oninput=e=>{this.audio.init();this.audio.setUIVolume(+e.target.value/100);};
  $('mute-toggle').onclick=()=>this.toggleMute();$('quality-toggle').onclick=()=>{const q=!this.renderer.quality;this.renderer.setQuality(q);$('quality-toggle').classList.toggle('on',q);};
  $('rotate-left').onclick=()=>this.rotateOrientation(-Math.PI/4);$('rotate-right').onclick=()=>this.rotateOrientation(Math.PI/4);
  $('confirm-orientation').onclick=()=>this.confirmOrientation();$('cancel-orientation').onclick=()=>this.cancelOrientation();
  const canvas=$('glcanvas');
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('mousedown',e=>this.onMouseDown(e));window.addEventListener('mousemove',e=>this.onMouseMove(e));window.addEventListener('mouseup',e=>this.onMouseUp(e));
  canvas.addEventListener('wheel',e=>{e.preventDefault();this.renderer.zoom(e.deltaY);},{passive:false});
  canvas.addEventListener('dragover',e=>{e.preventDefault();if(this.placement)this.updatePlacement(e.clientX,e.clientY);});
  canvas.addEventListener('drop',e=>{e.preventDefault();if(this.placement){this.updatePlacement(e.clientX,e.clientY);this.tryDeploy();}});
  window.addEventListener('keydown',e=>this.onKey(e));window.addEventListener('resize',()=>this.resizeDemoCursor());
  document.addEventListener('pointerdown',()=>this.audio.init(),{once:true});document.addEventListener('keydown',()=>this.audio.init(),{once:true});
 }
 loop(now){const dt=Math.min(.05,(now-this.lastFrame)/1000);this.lastFrame=now;if(this.mode==='game'&&!this.exportMode&&!this.paused&&!this.gameOver&&!this.demoPaused)this.update(dt*this.speed);this.render();requestAnimationFrame(t=>this.loop(t));}
 render(){if(this.mode==='menu'){this.scene.render(this,this.time,true);}else if(this.map){this.scene.render(this,this.time,false);}this.uiAccum+=1;if(this.uiAccum>=6){this.uiAccum=0;this.updateHUD();}}
 resetState(){
  this.time=0;this.towers=[];this.enemies=[];this.projectiles=[];this.effects=[];this.routes={};this.previewRoutes=null;this.previewAction=null;this.logs=[];this.nextId=1;
  this.compute=280;this.intel=40;this.integrity=100;this.wave=0;this.speed=1;this.paused=false;this.gameOver=false;this.waveActive=false;this.waveTime=0;this.spawnQueue=[];this.intermission=12;
  this.selectedTower=this.selectedNode=this.selectedEnemy=this.selectedPlatform=this.selectedEdge=this.selectedObstacle=this.hoverNode=null;this.placement=null;this.itemTargeting=null;this.pendingOrientation=null;
  this.cooldowns={isolate:0,downgrade:0,backup:0};this.skillCooldowns={};this.demo=null;this.pendingBossBlackhole=null;this.subtitle=null;this.stats={kills:0,leaks:0,deployed:0,damage:0,routeChanges:0,intelEarned:0};this.demoPaused=false;this.routePulse={};this.seenEnemies={};for(const t of this.toasts||[])t.el.remove();this.toasts=[];
  $('pause-overlay').classList.add('hidden');$('preview-panel').classList.add('hidden');$('orientation-panel').classList.add('hidden');$('selection-panel').classList.add('hidden');$('demo-bar').classList.add('hidden');$('demo-cursor').style.display='none';$('subtitles').style.opacity='0';
  document.querySelectorAll('.modal').forEach(m=>m.classList.add('hidden'));
 }
 startMap(index){
  this.audio.init();this.resetState();this.mapIndex=index;this.map=DATA.buildMapRuntime(index);this.mode='game';this.routes=this.computeRoutes();this.audio.startMap(index);
  $('menu').classList.add('hidden');$('game').classList.remove('hidden');$('hud-map-name').textContent=this.map.name;$('hud-sector').textContent=this.map.sector+' // '+this.map.en;$('wave-total').textContent='/ '+this.map.waves;
  this.renderer.setDefault([0,.2,0],index===2?28:27,.56,.7);this.renderer.resetCamera();this.renderBuildList();this.renderItemDock();
  this.addInitialDefense();this.log('防御进程接入 '+this.map.name,'good');this.log('路由收敛完成，所有入口保持连通','good');this.toast('防御区域已接入 · 12 秒后首波来袭','warn');this.updateHUD();
 }
 addInitialDefense(){
  if(this.mapIndex===0){this.addTower('firewall',{edge:'dmz|n1'},true);this.addTower('interceptor',{platform:'p3',orientation:-Math.PI/2},true);}
  if(this.mapIndex===1){this.addTower('firewall',{edge:'hub|midS'},true);this.addTower('interceptor',{platform:'p3',orientation:-Math.PI/2},true);}
  if(this.mapIndex===2){this.addTower('firewall',{edge:'n2|n3'},true);this.addTower('interceptor',{platform:'p4',orientation:-Math.PI/2},true);}
 }
 returnToMenu(){document.body.classList.remove('exporting');this.audio.stopMap();this.audio.silent=false;this.mode='menu';this.map=null;this.demo=null;this.exportMode=false;$('game').classList.add('hidden');$('menu').classList.remove('hidden');$('demo-cursor').style.display='none';document.querySelectorAll('.modal').forEach(m=>m.classList.add('hidden'));this.renderer.resetCamera();}
 openModal(id){$(id).classList.remove('hidden');this.audio.sfx('ui');}
 closeModal(id){$(id).classList.add('hidden');this.audio.sfx('ui');}
 openHandbook(){this.openModal('handbook-modal');this.renderHandbook('towers');}
 toggleMute(){this.audio.init();this.audio.setMuted(!this.audio.muted);const b=$('menu-sound');b.innerHTML=icon(this.audio.muted?'mute':'sound');$('mute-toggle').classList.toggle('on',!this.audio.muted);this.audio.sfx('ui');}
 togglePause(force){if(this.mode!=='game'||this.gameOver||this.demo)return;this.paused=force===undefined?!this.paused:force;$('pause-overlay').classList.toggle('hidden',!this.paused);$('btn-pause').innerHTML=icon(this.paused?'play':'pause');$('btn-pause').classList.toggle('active',this.paused);this.audio.sfx('ui');}
 openPause(){if(this.demo){this.returnToMenu();return;}if(!this.paused)this.togglePause(true);}
 cycleSpeed(){this.speed=this.speed===1?2:this.speed===2?3:1;$('btn-speed').textContent=this.speed+'×';this.audio.sfx('ui');}
 onKey(e){
  if(e.target.tagName==='INPUT')return;
  if(e.code==='Space'){e.preventDefault();this.togglePause();}
  else if(e.key==='1'||e.key==='2'||e.key==='3'){this.speed=+e.key;$('btn-speed').textContent=this.speed+'×';}
  else if(e.key.toLowerCase()==='h'){this.openHandbook();}
  else if(e.key.toLowerCase()==='r'){this.renderer.resetCamera();}
  else if(e.key==='Escape'){if(this.placement)this.cancelPlacement();else if(this.itemTargeting)this.cancelItem();else if(this.previewAction)this.cancelPreview();else if(this.pendingOrientation)this.cancelOrientation();else if(document.querySelector('.modal:not(.hidden)')){document.querySelectorAll('.modal:not(.hidden)').forEach(m=>{if(m.id!=='report-modal')this.closeModal(m.id);});}else this.clearSelection();}
  else if(['q','w','e'].includes(e.key.toLowerCase())&&this.mode==='game'&&!this.demo){this.beginItem(['isolate','downgrade','backup'][['q','w','e'].indexOf(e.key.toLowerCase())]);}
 else if(e.key.toLowerCase()==='n'&&this.mode==='game'&&!this.waveActive&&!this.demo){this.startWave();}
 }
 /* ---------- routing ---------- */
 nodePassable(map,id,extra=null){const n=map.nodes[id];if(!n)return false;if(extra&&extra.openNode===id)return true;if(n.type==='entry'||n.type==='exit'||n.type==='relay')return true;if(extra&&extra.node===id&&extra.isolated)return false;return !n.isolated&&n.lock<=0&&n.blackhole<=0;}
 edgePassable(map,e,extra=null){return !(extra&&extra.blockedEdge===e.key)&&this.nodePassable(map,e.a,extra)&&this.nodePassable(map,e.b,extra)&&e.blackhole<=0;}
 findPath(map,start,extra=null){
  const dist={},prev={},unvisited=new Set(Object.keys(map.nodes));for(const id of unvisited)dist[id]=Infinity;dist[start]=0;
  while(unvisited.size){let u=null,best=Infinity;for(const id of unvisited)if(dist[id]<best){best=dist[id];u=id;}if(u===null)break;unvisited.delete(u);if(map.nodes[u].type==='exit'){const path=[u];while(prev[u]){u=prev[u];path.unshift(u);}return path;}for(const e of map.edges){if(!this.edgePassable(map,e,extra))continue;let v=null;if(e.a===u)v=e.b;else if(e.b===u)v=e.a;if(v===null||!unvisited.has(v))continue;const a=map.nodes[u].p,b=map.nodes[v].p;let speed=1;if(e.old)speed=.62;if(e.downgrade>0||(extra&&extra.downgradeEdges&&extra.downgradeEdges.has(e.key)))speed*=.55;let policy=1;if(this.map.id===0&&start==='B'&&(u==='n1'||v==='n1'||u==='coreN'||v==='coreN'))policy=1.08;if(this.map.id===1&&(start==='C'||start==='B')&&this.nodePassable(map,'hub')&&(u==='acore'||v==='acore'))policy=2.0;if(this.map.id===1&&start==='A'){if(u==='midN'||v==='midN'||u==='xn'||v==='xn')policy=.84;if(u==='midS'||v==='midS'||u==='ys'||v==='ys')policy=1.18;}const w=V.distance(a,b)/speed*policy;const bias=(start==='B'&&this.map.id===0&&(v==='s1'||v==='coreS'))||(start==='B'&&this.map.id===1&&this.nodePassable(map,'hub')&&(v==='midN'||v==='xn'))?-.001:0;if(dist[u]+w+bias<dist[v]){dist[v]=dist[u]+w;prev[v]=u;}}}
  return null;
 }
 computeRoutes(extra=null){const routes={};for(const entry of this.map.entryList){const p=this.findPath(this.map,entry,extra);if(!p)return null;routes[entry]=p;}return routes;}
 validateIsolation(nodeId,extra=null){
  const n=this.map.nodes[nodeId];if(!n||n.type!=='switch')return{ok:false,reason:'只能隔离交换节点'};if(n.isolated||n.lock>0)return{ok:false,reason:'节点已处于隔离或锁定状态'};if(n.bypassLock>0)return{ok:false,reason:`旁路直通冷却中（${n.bypassLock.toFixed(1)} 秒）`};
  const routes=this.computeRoutes(extra||{node:nodeId,isolated:true});if(!routes){const blocked=this.map.entryList.find(e=>!this.findPath(this.map,e,extra||{node:nodeId,isolated:true}));return{ok:false,reason:'操作被拒绝：会封死 '+(blocked?this.map.entries[blocked].name:'未知入口')};}
  for(const e of this.enemies){if(e.dead||e.flying)continue;const opts=extra||{node:nodeId,isolated:true};const a=e.next&&this.nodePassable(this.map,e.next,opts)?e.next:e.node;if(!a||!this.findPath(this.map,a,opts))return{ok:false,reason:'操作被拒绝：场上敌人将无路可走'};}
  return{ok:true,routes};
 }
 setIsolated(nodeId,isolated,source='manual'){
  const n=this.map.nodes[nodeId];if(!n)return;n.isolated=isolated;if(!isolated){const tower=n.tower?this.towers.find(t=>t.id===n.tower):null;n.bypassLock=tower&&tower.type==='gate'&&tower.level>1?2.5:4;}
  const routes=this.computeRoutes();if(routes){const changed=Object.keys(routes).filter(e=>(this.routes[e]||[]).join()!==routes[e].join());this.routes=routes;this.repathEnemies();for(const e of changed)this.routePulse[e]=2.4;this.stats.routeChanges++;this.effect('ring',[n.p[0],.55,n.p[2]],isolated?'#ff626d':'#72e7bd',1.8,.8);this.audio.sfx('route');this.log((isolated?'隔离 ':'恢复 ')+n.name+(changed.length?' · '+changed.join('/')+' 入口改道':' · 路由已收敛'),isolated?'warn':'good');}
 }
 requestIsolation(nodeId,source='manual'){
  if(this.demo&&!this.demo.allowOperations)return;
  const v=this.validateIsolation(nodeId);if(!v.ok){this.toast(v.reason,'bad');this.audio.sfx('deny');return false;}
  const towerSource=source==='gate'||source==='firewall';
  const cost=towerSource?DATA.TOWER_TYPES[source].cost:source==='manual'?12:source==='item'?DATA.ITEM_TYPES.isolate.cost:0;
  const resource=towerSource?'compute':source==='item'?'intel':'intel';
  if(cost&&this[resource]<cost){this.toast((resource==='intel'?'情报':'算力')+'不足','bad');this.audio.sfx('deny');return false;}
  this.previewAction={nodeId,source,cost,resource,routes:v.routes};this.previewRoutes=v.routes;this.showPreview();return true;
 }
 requestRestore(nodeId){
  const n=this.map.nodes[nodeId];if(!n||!n.isolated||n.tower||n.isolator)return false;const extra={openNode:nodeId},routes=this.computeRoutes(extra);if(!routes){this.toast('操作被拒绝：恢复后将有入口无路可走','bad');this.audio.sfx('deny');return false;}
  for(const e of this.enemies){if(e.dead||e.flying)continue;const options=[e.node,e.next].filter(id=>id&&this.nodePassable(this.map,id,extra)&&this.findPath(this.map,id,extra));if(!options.length){this.toast('操作被拒绝：场上敌人将无路可走','bad');this.audio.sfx('deny');return false;}}
  this.previewAction={nodeId,source:'restore',cost:0,resource:'intel',routes};this.previewRoutes=routes;this.showPreview();return true;
 }
 confirmPreview(){
  const a=this.previewAction;if(!a)return;if(a.cost)this[a.resource]-=a.cost;const n=this.map.nodes[a.nodeId];
  if(a.source==='gate'||a.source==='firewall'){this.addTower(a.source,{node:a.nodeId},false);this.log('部署 '+DATA.TOWER_TYPES[a.source].name+' 并隔离 '+n.name,'good');}
  else if(a.source==='item'){n.isolator={hp:160,maxHp:160,expires:14};this.setIsolated(a.nodeId,true,'item');this.cooldowns.isolate=DATA.ITEM_TYPES.isolate.cooldown;this.effect('ring',[n.p[0],.6,n.p[2]],'#ffbe70',2.2,1);this.log('应急隔离器已接入 '+n.name,'warn');this.audio.sfx('isolate');}
  else if(a.source==='restore'){this.setIsolated(a.nodeId,false,'manual');}
  else{this.setIsolated(a.nodeId,true,'manual');this.stats.intelEarned+=0;}
  this.previewAction=null;this.previewRoutes=null;$('preview-panel').classList.add('hidden');this.audio.sfx('route');this.updateHUD();
 }
 cancelPreview(){this.previewAction=null;this.previewRoutes=null;$('preview-panel').classList.add('hidden');this.audio.sfx('ui');}
 showPreview(){
  const a=this.previewAction,n=this.map.nodes[a.nodeId],panel=$('preview-panel');let html=`<div class="preview-title">路由预览 · ${n.name}<span>虚线为新路线 / 实线为当前路线</span></div><div class="preview-routes">`;
  for(const [entry,route] of Object.entries(a.routes)){const old=this.routes[entry]||[],changed=old.join()!==route.join();html+=`<div class="preview-route" style="--c:${DATA.ENTRY_COLORS[entry]}"><b>${entry} · ${changed?'路线改变':'保持原线'}</b>${route.map(id=>this.map.nodes[id].name).join(' → ')}</div>`;}
  html+=`</div><div class="preview-actions"><button class="btn small ghost" id="preview-cancel">取消</button><button class="btn small primary" id="preview-confirm">${icon('check')} 确认${a.source==='manual'?'隔离 · 12 情报':a.source==='item'?'投放 · 20 情报':a.source==='restore'?'恢复直通':'部署并隔离 · '+a.cost+' 算力'}</button></div>`;
  panel.innerHTML=html;panel.classList.remove('hidden');$('preview-cancel').onclick=()=>this.cancelPreview();$('preview-confirm').onclick=()=>this.confirmPreview();
 }
 repathEnemies(){
  for(const e of this.enemies){if(e.dead||e.flying)continue;
   const edge=this.map.edges.find(x=>x.key===edgeKey(e.node,e.next));const blocked=edge&&!this.edgePassable(this.map,edge);
   const options=[e.node,e.next].filter(id=>id&&this.nodePassable(this.map,id)&&this.findPath(this.map,id)).map(id=>({id,route:this.findPath(this.map,id),d:V.distance(e.pos,this.map.nodes[id].p)})).sort((a,b)=>a.d-b.d);
   if(!options.length)continue;const pick=options[0];
   if(!blocked&&pick.id===e.next&&e.route&&e.route[e.routeIndex]===e.next){e.newRoute=pick.route;e.pendingRoute=true;e.detour=null;continue;}
   e.detour={from:[...e.pos],to:[...this.map.nodes[pick.id].p],t:0};e.newRoute=pick.route;e.newAnchor=pick.id;e.pendingRoute=false;e.blockedBy=null;e.taunt=null;e.nodeAttack=null;
  }
 }
 /* ---------- deployment ---------- */
 renderBuildList(){
  const list=$('build-list');list.innerHTML='';for(const type of DATA.TOWER_ORDER){const d=DATA.TOWER_TYPES[type];if(this.buildTab==='block'&&!['firewall','honeypot','gate'].includes(type))continue;if(this.buildTab==='remote'&&!['interceptor','sandbox','repair'].includes(type))continue;const b=document.createElement('button');b.className='build-card';b.style.setProperty('--tone',d.color);b.dataset.type=type;b.draggable=true;b.innerHTML=`<span class="build-icon">${icon(d.icon)}</span><span><span class="build-name">${d.name}</span><span class="build-role">${d.role}</span></span><span class="build-cost">${d.cost}<small>算力</small></span>`;b.onclick=()=>this.beginPlacement(type);b.ondragstart=e=>{e.dataTransfer.setData('text/plain',type);e.dataTransfer.effectAllowed='copy';this.beginPlacement(type);};b.ondragend=()=>{if(this.placement&&!this.placement.dragging)this.cancelPlacement();};list.appendChild(b);}
 }
 beginPlacement(type){if(this.mode!=='game'||this.gameOver||this.demo)return;this.cancelItem();this.clearSelection();this.placement={type,pos:[0,0,0],valid:false,orientation:0};this.audio.sfx('ui');this.updateBuildSelection();this.toast(DATA.TOWER_TYPES[type].place+' · 移动鼠标预览，左键确认','warn');}
 updateBuildSelection(){document.querySelectorAll('.build-card').forEach(c=>c.classList.toggle('selected',!!this.placement&&c.dataset.type===this.placement.type));}
 updatePlacement(x,y){
  const p=this.renderer.screenToGround(x,y,.55);if(!p||!this.placement)return;this.placement.pos=p;const type=this.placement.type;let spot={valid:false,reason:''};
  if(type==='gate'||type==='firewall'){
   let nearest=null,best=.95;for(const n of Object.values(this.map.nodes)){if(n.type!=='switch')continue;const d=V.distance(p,n.p);if(d<best){best=d;nearest=n;}}
   if(nearest){spot={valid:!nearest.tower&&!nearest.isolator&&nearest.bypassLock<=0,node:nearest.id,pos:[...nearest.p],reason:'节点已被占用或旁路冷却中'};if(spot.valid&&(type==='gate'||type==='firewall')){const check=this.validateIsolation(nearest.id);spot.valid=check.ok;spot.reason=check.reason||'';}}
   if(!nearest){const e=this.nearestEdge(p,.62);if(e&&!this.edgeTower(e.key))spot={valid:true,edge:e.key,pos:this.edgeMidpoint(e),reason:''};}
  }else if(type==='honeypot'){const e=this.nearestEdge(p,.62);if(e&&!this.edgeTower(e.key))spot={valid:true,edge:e.key,pos:this.edgeMidpoint(e),reason:''};}
  else{let nearest=null,best=1.05;for(const pl of this.map.platforms){const d=V.distance(p,pl.p);if(d<best){best=d;nearest=pl;}}if(nearest&&!nearest.tower)spot={valid:true,platform:nearest.id,pos:[...nearest.p],reason:''};}
  if(this.compute<DATA.TOWER_TYPES[type].cost){spot.valid=false;spot.reason='算力不足';}
  Object.assign(this.placement,spot);this.placement.pos=spot.pos||p;this.updateBuildSelection();
 }
 nearestEdge(p,max=.6){let best=max,e=null;for(const edge of this.map.edges){const a=this.map.nodes[edge.a].p,b=this.map.nodes[edge.b].p,dx=b[0]-a[0],dz=b[2]-a[2],l2=dx*dx+dz*dz,t=clamp(((p[0]-a[0])*dx+(p[2]-a[2])*dz)/l2,0,1),q=[a[0]+dx*t,.55,a[2]+dz*t],d=V.distance(p,q);if(d<best){best=d;e=edge;}}return e;}
 edgeMidpoint(e){const a=this.map.nodes[e.a].p,b=this.map.nodes[e.b].p;return V.lerp(a,b,.5);}
 edgeTower(key){return this.towers.find(t=>!t.dead&&t.edge===key);}
 tryDeploy(){
  const p=this.placement;if(!p)return;if(!p.valid){this.toast(p.reason||'这里无法部署该设备','bad');this.audio.sfx('deny');return;}
  if(p.type==='interceptor'){this.pendingOrientation={...p};this.placement=null;this.updateBuildSelection();$('orientation-panel').classList.remove('hidden');$('orientation-dial').style.setProperty('--ang',(p.orientation*180/Math.PI)+'deg');return;}
  if((p.type==='gate'||p.type==='firewall')&&p.node){const ok=this.requestIsolation(p.node,p.type);if(ok){this.placement=null;this.updateBuildSelection();}return;}
  this.placeTower(p);this.placement=null;this.updateBuildSelection();
 }
 placeTower(p){const d=DATA.TOWER_TYPES[p.type];if(this.compute<d.cost)return;this.compute-=d.cost;this.addTower(p.type,p,false);this.audio.sfx('deploy');this.effect('ring',[p.pos[0],.6,p.pos[2]],d.color,1.2,.8);this.toast(d.name+' 部署完成','good');this.log('部署 '+d.name,'good');}
 addTower(type,spot,free=false){
  const d=DATA.TOWER_TYPES[type];let pos=spot.pos?[...spot.pos]:[0,0,0],edgeSpot=null;if(spot.edge){const [a,b]=spot.edge.split('|');edgeSpot=this.map.edges.find(e=>(e.a===a&&e.b===b)||(e.a===b&&e.b===a));if(edgeSpot){pos=this.edgeMidpoint(edgeSpot);pos[1]=.34;}}if(spot.node){pos=[...this.map.nodes[spot.node].p];pos[1]=.5;}if(spot.platform){pos=[...this.map.platforms.find(p=>p.id===spot.platform).p];pos[1]=.78;}
  const t={id:'t'+(this.nextId++),type,level:1,branch:null,pos,hp:d.hp,maxHp:d.hp,cooldown:0,encrypted:0,shield:0,flash:0,orientation:spot.orientation||0,dead:false,invested:d.cost,blocked:[],node:spot.node||null,platform:spot.platform||null,edge:edgeSpot?edgeSpot.key:spot.edge||null,skillCd:0,recoil:0,buildAge:free?1:0,upgradePulse:0};this.towers.push(t);
  if(spot.node){const n=this.map.nodes[spot.node];n.tower=t.id;if(type==='gate'||type==='firewall'){n.isolated=true;const routes=this.computeRoutes();if(routes){this.routes=routes;this.repathEnemies();}}}if(spot.platform)this.map.platforms.find(p=>p.id===spot.platform).tower=t.id;
  if(!free)this.stats.deployed++;return t;
 }
 rotateOrientation(delta){if(!this.pendingOrientation)return;this.pendingOrientation.orientation=(this.pendingOrientation.orientation+delta+Math.PI*2)%(Math.PI*2);this.placement={...this.pendingOrientation,valid:true};$('orientation-dial').style.setProperty('--ang',(this.pendingOrientation.orientation*180/Math.PI)+'deg');this.audio.sfx('ui');}
 confirmOrientation(){const p=this.pendingOrientation;if(!p)return;this.pendingOrientation=null;this.placement=null;$('orientation-panel').classList.add('hidden');this.placeTower(p);}
 cancelOrientation(){this.pendingOrientation=null;this.placement=null;$('orientation-panel').classList.add('hidden');this.updateBuildSelection();this.audio.sfx('ui');}
 cancelPlacement(){this.placement=null;this.updateBuildSelection();}
 /* ---------- items ---------- */
 renderItemDock(){const dock=$('item-dock');dock.innerHTML='';const keys=['Q','W','E'];let i=0;for(const [type,d] of Object.entries(DATA.ITEM_TYPES)){const b=document.createElement('button');b.className='item-card';b.dataset.item=type;b.style.setProperty('--tone',d.color);const place=type==='isolate'?'交换节点':type==='downgrade'?'链路区域':'单塔周围';b.innerHTML=`<span class="item-icon">${icon(d.icon)}</span><span><span class="item-name">${d.name}</span><span class="item-meta">${place}<br>${d.resource==='intel'?'情报':'算力'} ${d.cost} · CD ${d.cooldown}s</span></span><span class="item-key">${keys[i++]}</span><span class="item-cooldown"><i></i></span>`;b.onclick=()=>this.beginItem(type);dock.appendChild(b);}}
 beginItem(type){if(this.mode!=='game'||this.gameOver||this.demo)return;this.cancelPlacement();this.clearSelection();this.itemTargeting={type,pos:[0,0,0],valid:false};this.audio.sfx('ui');this.toast(DATA.ITEM_TYPES[type].desc,'warn');}
 updateItemTarget(x,y){const p=this.renderer.screenToGround(x,y,.55);if(!p||!this.itemTargeting)return;const it=this.itemTargeting;it.pos=p;const d=DATA.ITEM_TYPES[it.type];it.reason='';it.valid=this[d.resource]>=d.cost&&this.cooldowns[it.type]<=0;if(!it.valid)it.reason=this.cooldowns[it.type]>0?'道具冷却中':(d.resource==='intel'?'情报':'算力')+'不足';
  if(it.type==='isolate'){let near=null,best=1;for(const n of Object.values(this.map.nodes)){if(n.type!=='switch')continue;const dd=V.distance(p,n.p);if(dd<best){best=dd;near=n;}}if(near){it.node=near.id;it.pos=[...near.p];const check=this.validateIsolation(near.id);it.valid=it.valid&&check.ok;it.reason=check.reason||it.reason;}else{it.valid=false;it.reason='请将隔离器放在交换节点上';}}
  if(it.type==='backup'){const candidates=this.towers.filter(t=>!t.dead&&V.distance(t.pos,p)<=d.range);it.valid=it.valid&&candidates.length>0;it.target=candidates.sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0]?.id||null;if(!candidates.length)it.reason='范围内没有可还原的设备';}
  if(it.type==='downgrade'){it.edges=this.map.edges.filter(e=>V.distance(this.edgeMidpoint(e),p)<=d.range).map(e=>e.key);it.valid=it.valid&&it.edges.length>0;if(!it.edges.length)it.reason='范围内没有可降级的链路';}
 }
 tryItem(){const it=this.itemTargeting;if(!it)return;if(!it.valid){this.toast(it.reason||'当前目标无效或资源不足','bad');this.audio.sfx('deny');return;}const d=DATA.ITEM_TYPES[it.type];
  if(it.type==='isolate'){const ok=this.requestIsolation(it.node,'item');if(ok){this.itemTargeting=null;}return;}
  if(it.type==='downgrade'){const routes=this.computeRoutes({downgradeEdges:new Set(it.edges)});this.previewAction={source:'downgrade',cost:d.cost,resource:'intel',routes,item:it};this.previewRoutes=routes;this.showItemPreview();return;}
  if(it.type==='backup'){const t=this.towers.find(t=>t.id===it.target);if(!t)return;this.compute-=d.cost;t.hp=Math.min(t.maxHp,t.hp+t.maxHp*.38);t.encrypted=0;this.cooldowns.backup=d.cooldown;this.projectile({from:[t.pos[0],3,t.pos[2]],to:[t.pos[0],t.pos[1]+.6,t.pos[2]],type:'heal',duration:.45,color:'#72e7bd'});this.effect('ring',t.pos,'#72e7bd',1.5,1);this.audio.sfx('heal');this.toast('备份还原完成 · 加密已解除','good');this.itemTargeting=null;}
 }
 showItemPreview(){const it=this.previewAction.item,panel=$('preview-panel');let html=`<div class="preview-title">协议降级预览<span>旧协议将减速地面敌人并显形木马</span></div><div class="preview-routes">`;for(const [entry,route] of Object.entries(this.previewAction.routes)){const changed=route.join()!==(this.routes[entry]||[]).join();html+=`<div class="preview-route" style="--c:${DATA.ENTRY_COLORS[entry]}"><b>${entry} · ${changed?'路线改变':'路线不变'}</b>${route.map(id=>this.map.nodes[id].name).join(' → ')}</div>`;}html+=`</div><div class="preview-actions"><button class="btn small ghost" id="preview-cancel">取消</button><button class="btn small primary" id="preview-confirm">确认降级 · 15 情报</button></div>`;panel.innerHTML=html;panel.classList.remove('hidden');$('preview-cancel').onclick=()=>this.cancelPreview();$('preview-confirm').onclick=()=>this.confirmItemPreview();}
 confirmItemPreview(){const a=this.previewAction;if(!a||a.source!=='downgrade')return;this.intel-=a.cost;for(const key of a.item.edges){const e=this.map.edges.find(e=>e.key===key);if(e)e.downgrade=12;}for(const e of this.enemies)if(e.type==='trojan'&&a.item.edges.includes(edgeKey(e.node,e.next))){e.revealed=true;e.hidden=false;}this.cooldowns.downgrade=DATA.ITEM_TYPES.downgrade.cooldown;const routes=this.computeRoutes();if(routes){this.routes=routes;this.repathEnemies();}this.effect('ring',a.item.pos,'#b69cff',3.5,1.5);this.audio.sfx('downgrade');this.log('协议降级生效，通行速度已改变','warn');this.itemTargeting=null;this.cancelPreview();}
 cancelItem(){this.itemTargeting=null;}
 /* ---------- picking / mouse ---------- */
 onMouseDown(e){
  if(this.mode!=='game'||this.demo)return;this.audio.init();
  if(e.button===1){this.mouse={button:1,x:e.clientX,y:e.clientY,shift:e.shiftKey};e.preventDefault();return;}
  if(e.button!==0)return;
  if(this.pendingOrientation)return;
  if(this.placement){this.updatePlacement(e.clientX,e.clientY);this.tryDeploy();return;}
  if(this.itemTargeting){this.updateItemTarget(e.clientX,e.clientY);this.tryItem();return;}
  this.pick(e.clientX,e.clientY);
 }
 onMouseMove(e){
  if(this.mode!=='game')return;
  if(this.mouse&&this.mouse.button===1){const dx=e.clientX-this.mouse.x,dy=e.clientY-this.mouse.y;if(this.mouse.shift)this.renderer.pan(dx,dy);else this.renderer.orbit(dx,dy);this.mouse.x=e.clientX;this.mouse.y=e.clientY;return;}
  if(this.placement){this.updatePlacement(e.clientX,e.clientY);return;}if(this.itemTargeting){this.updateItemTarget(e.clientX,e.clientY);return;}
  const p=this.renderer.screenToGround(e.clientX,e.clientY,.55);this.hoverNode=null;if(p){let best=.7;for(const n of Object.values(this.map.nodes)){if(n.type!=='switch')continue;const d=V.distance(p,n.p);if(d<best){best=d;this.hoverNode=n.id;}}}
 }
 onMouseUp(e){if(this.mouse&&e.button===1){this.mouse=null;}}
 pick(x,y){
  this.clearSelection();let best=32,hit=null;
  for(const e of this.enemies){if(e.dead)continue;const s=this.renderer.project([e.pos[0],e.pos[1]+.4,e.pos[2]]);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;hit={type:'enemy',id:e.id};}}
  for(const t of this.towers){if(t.dead)continue;const s=this.renderer.project([t.pos[0],t.pos[1]+.55,t.pos[2]]);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;hit={type:'tower',id:t.id};}}
  for(const n of Object.values(this.map.nodes)){if(n.type==='entry'||n.type==='exit')continue;const s=this.renderer.project([n.p[0],.5,n.p[2]]);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;hit={type:'node',id:n.id};}}
  for(const p of this.map.platforms){const s=this.renderer.project([p.p[0],.8,p.p[2]]);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;hit={type:'platform',id:p.id};}}
  for(let i=0;i<this.map.obstacles.length;i++){const o=this.map.obstacles[i],s=this.renderer.project([o.p[0],o.s[1]*.6,o.p[2]]);if(!s)continue;const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;hit={type:'obstacle',id:i};}}
  if(!hit){const p=this.renderer.screenToGround(x,y,.55),edge=p?this.nearestEdge(p,.55):null;if(edge)hit={type:'edge',id:edge.key};}
  if(hit){if(hit.type==='tower')this.selectedTower=hit.id;if(hit.type==='enemy')this.selectedEnemy=hit.id;if(hit.type==='node')this.selectedNode=hit.id;if(hit.type==='platform')this.selectedPlatform=hit.id;if(hit.type==='edge')this.selectedEdge=hit.id;if(hit.type==='obstacle')this.selectedObstacle=hit.id;this.audio.sfx('ui');this.renderSelection();}
 }
 clearSelection(){this.selectedTower=this.selectedNode=this.selectedEnemy=this.selectedPlatform=this.selectedEdge=this.selectedObstacle=null;this.renderSelection();}
 /* ---------- combat ---------- */
 update(dt){
  if(!this.map)return;this.time+=dt;this.updateToasts(dt);for(const k in this.routePulse){this.routePulse[k]=Math.max(0,this.routePulse[k]-dt);if(this.routePulse[k]<=0)delete this.routePulse[k];}
  for(const k in this.cooldowns)this.cooldowns[k]=Math.max(0,this.cooldowns[k]-dt);
  for(const n of Object.values(this.map.nodes)){n.bypassLock=Math.max(0,n.bypassLock-dt);n.lock=Math.max(0,n.lock-dt);n.blackhole=Math.max(0,n.blackhole-dt);if(n.isolator){n.isolator.expires-=dt;if(n.isolator.expires<=0){n.isolator=null;this.setIsolated(n.id,false,'item');this.toast(n.name+' 应急隔离器已过期','warn');}}}
  let routeDirty=false;for(const e of this.map.edges){if((e.blackhole>0||e.downgrade>0)&&Math.max(0,(e.blackhole>0?e.blackhole:e.downgrade)-dt)<=0)routeDirty=true;e.downgrade=Math.max(0,e.downgrade-dt);e.blackhole=Math.max(0,e.blackhole-dt);}if(routeDirty){const routes=this.computeRoutes();if(routes){this.routes=routes;this.repathEnemies();this.log('临时通行效果消退，路由重新收敛','good');}}
  this.compute+=dt*1.4;let held=0;for(const n of Object.values(this.map.nodes))if(n.isolated&&n.type==='switch')held++;if(held){const gain=dt*.22*held;this.intel+=gain;this.stats.intelEarned+=gain;}
  this.updateEffects(dt);this.updateProjectiles(dt);
  if(this.demo){this.updateDemo(dt);}else{this.updateWaves(dt);}
  this.updateTowers(dt);this.updateEnemies(dt);if(this.pendingBossBlackhole&&this.time>=this.pendingBossBlackhole.time){const p=this.pendingBossBlackhole;this.pendingBossBlackhole=null;const edge=this.map.edges.find(e=>e.key===p.edge);if(edge){const extra={blockedEdge:edge.key};const routes=this.computeRoutes(extra);let safe=!!routes;if(safe)for(const e of this.enemies){if(e.dead||e.flying)continue;const anchor=e.next&&this.nodePassable(this.map,e.next,extra)?e.next:e.node;if(!anchor||!this.findPath(this.map,anchor,extra)){safe=false;break;}}if(safe){edge.blackhole=p.boss?9:6;this.routes=routes;this.repathEnemies();this.effect('ring',this.edgeMidpoint(edge),p.boss?'#ff626d':'#b47bff',2.2,1.8);this.log((p.boss?'运维环锁死':'伪路由黑洞')+'：通行状态已改变','bad');this.audio.sfx('route');}else{edge.blackhole=0;this.log('Boss 改道被安全策略拒绝：避免封死入口','warn');}}}this.enemies=this.enemies.filter(e=>!e.dead||(e.deathAge||0)<.55);this.projectiles=this.projectiles.filter(p=>!p.dead);this.effects=this.effects.filter(e=>e.age<e.duration);
  if(this.integrity<=0&&!this.gameOver)this.endGame(false);
 }
 updateWaves(dt){
  if(!this.waveActive){this.intermission-=dt;if(this.intermission<=0)this.startWave();return;}
  this.waveTime+=dt;while(this.spawnQueue.length&&this.spawnQueue[0].t<=this.waveTime){const s=this.spawnQueue.shift();this.spawnEnemy(s.type,s.entry);}
  if(!this.spawnQueue.length&&!this.enemies.some(e=>!e.dead)){this.waveActive=false;this.compute+=34+this.wave*4;this.intel+=9+Math.floor(this.wave/2);this.stats.intelEarned+=9+Math.floor(this.wave/2);this.log(`第 ${this.wave} 波已击退 · 回收算力与情报`,'good');this.toast(`第 ${this.wave} 波防御成功`,'good');if(this.wave>=this.map.waves){this.endGame(true);return;}this.intermission=8;}
 }
 startWave(){
  if(this.waveActive||this.wave>=this.map.waves)return;this.wave++;this.waveTime=0;this.waveActive=true;this.spawnQueue=[];const plan=DATA.wavePlan(this.mapIndex,this.wave);for(const g of plan.groups)for(let i=0;i<g.count;i++)this.spawnQueue.push({t:g.t+i*g.interval,entry:g.entry,type:g.type});this.spawnQueue.sort((a,b)=>a.t-b.t);this.log(`第 ${this.wave} 波 / ${this.map.waves} · ${plan.label}`,this.wave===this.map.waves?'bad':'warn');this.toast(`第 ${this.wave} 波来袭 · ${plan.label}`,this.wave===this.map.waves?'bad':'warn');this.audio.sfx(this.wave===this.map.waves?'boss':'alert');this.updateHUD();
 }
 spawnEnemy(type,entry,opts={}){
  const def=DATA.ENEMY_TYPES[type],boss=type==='boss',bd=boss?DATA.BOSSES[this.mapIndex]:null,scale=1+(this.wave-1)*.05;const route=this.findPath(this.map,entry)||this.routes[entry];if(!route)return;
  const hp=Math.round((boss?bd.hp:def.hp)*scale*(this.demo&&this.demo.enemyScale?this.demo.enemyScale:1)),pos=[...this.map.nodes[entry].p];pos[1]=def.flying?2.25:.12;
  const e={id:'e'+(this.nextId++),type,entry,mapIndex:this.mapIndex,hp,maxHp:hp,shield:def.shield||0,maxShield:def.shield||0,speed:def.speed,damage:def.damage,rate:def.rate,block:def.block,reward:def.reward,color:def.color,radius:def.radius,flying:!!def.flying,pos,prevPos:[...pos],dir:[1,0,0],node:entry,next:route[1],route,routeIndex:0,segT:0,detour:null,cooldown:.4+((this.nextId*37)%100)/100*.3,hidden:type==='trojan'||(boss&&this.mapIndex===2),revealed:false,copied:false,dead:false,slow:0,trapped:0,flash:0,seed:this.nextId*.73,phase:1,abilityTimer:5,armor:0,leakDamage:boss?35:def.flying?5:7,...opts};
  if(boss){e.hp=opts.hp||hp;e.maxHp=opts.hp||hp;e.hidden=opts.hidden!==undefined?opts.hidden:e.hidden;e.abilityTimer=4;}
  this.enemies.push(e);if(!this.seenEnemies[type]&&!this.demo){this.seenEnemies[type]=true;if(type!=='worm')this.toast('新威胁接入 · '+def.name+'：'+def.desc,'warn');}this.effect('ring',[pos[0],.45,pos[2]],def.color,boss?2.8:1,.7);if(boss){this.audio.sfx('boss');this.toast('BOSS 接入 · '+bd.name,'bad');this.log('检测到 Boss 威胁：'+bd.name,'bad');}return e;
 }
 updateEnemies(dt){
  for(const e of this.enemies){if(e.dead){e.deathAge=(e.deathAge||0)+dt;continue;}e.prevPos=[...e.pos];e.cooldown-=dt;e.slow=Math.max(0,e.slow-dt);e.trapped=Math.max(0,e.trapped-dt);e.flash=Math.max(0,e.flash-dt);e.attackAnim=Math.max(0,(e.attackAnim||0)-dt);
   if(e.flying){const exit=this.map.exitList[0],target=this.map.nodes[exit].p;const total=V.distance(this.map.nodes[e.entry].p,target);e.flightT=(e.flightT||0)+e.speed*dt/total;const p=V.lerp(this.map.nodes[e.entry].p,target,clamp(e.flightT,0,1));e.pos=[p[0],2.25+Math.sin(this.time*5+e.seed)*.12,p[2]];e.dir=V.normalize(V.sub(target,e.pos));if(e.flightT>=1)this.leak(e);continue;}
   if(e.type==='boss')this.updateBoss(e,dt);
   if(e.type==='shell'&&e.cooldown<=0){e.cooldown=1.2;for(const o of this.enemies)if(o!==e&&!o.dead&&V.distance(o.pos,e.pos)<2.6)o.shield=Math.min(45,o.shield+12);this.effect('ring',e.pos,'#72e7bd',1.2,1.4);}
   if(e.detour){const d=e.detour,to=d.to,len=V.distance(d.from,to);d.t+=e.speed*dt/Math.max(.1,len);const p=V.lerp(d.from,to,clamp(d.t,0,1));e.dir=V.normalize(V.sub(to,e.pos));e.pos=[p[0],.12,p[2]];e.walkPhase=(e.walkPhase||0)+dt*8;if(d.t>=1){e.node=e.newAnchor;e.route=e.newRoute;e.routeIndex=0;e.next=e.route[1];e.segT=0;e.detour=null;}continue;}
   if(e.taunt){const t=this.towers.find(t=>t.id===e.taunt&&!t.dead);if(!t||V.distance(e.pos,t.pos)>this.towerRange(t)*1.4){e.taunt=null;this.repathEnemyFromPosition(e);}else{this.pursueTaunt(e,t,dt);continue;}}
   if(!e.next){this.leak(e);continue;}
   const edge=this.map.edges.find(x=>x.key===edgeKey(e.node,e.next));if(edge?.old||edge?.downgrade>0){if(e.type==='trojan')e.revealed=true;e.hidden=false;}
   if(e.type==='flood'){
    if(e.nodeAttack){const n=this.map.nodes[e.nodeAttack];if(!n||(!n.isolated&&!n.isolator)||(!n.tower&&!n.isolator)){e.nodeAttack=null;this.repathEnemyFromPosition(e);continue;}const stand=this.floodStandPoint(n);if(this.moveGroundToward(e,stand,e.speed*(e.slow>0?.52:1),dt))this.enemyAttackNode(e,n,dt);continue;}
    const target=this.findFloodTarget(e);if(target){e.nodeAttack=target.id;e.blockedBy=null;const stand=this.floodStandPoint(target);if(this.moveGroundToward(e,stand,e.speed*(e.slow>0?.52:1),dt))this.enemyAttackNode(e,target,dt);continue;}
   }
   if(edge&&!this.edgePassable(this.map,edge)){this.repathEnemyFromPosition(e);continue;}
   let blocker=this.findBlocker(e);if(!blocker&&['worm','flood','shell','trojan'].includes(e.type))blocker=this.findTaunt(e);if(blocker){if(blocker.type==='honeypot'){e.taunt=blocker.id;this.pursueTaunt(e,blocker,dt);continue;}e.blockedBy=blocker.id;const tp=blocker.pos;if(V.distance(e.pos,tp)>1.0){this.moveGroundToward(e,tp,e.speed*(e.slow>0?.52:1),dt);continue;}e.pos=[tp[0]+e.dir[0]*.72,.12,tp[2]+e.dir[2]*.72];if(e.type==='trojan')e.revealed=true;e.hidden=false;if(e.cooldown<=0){e.cooldown=e.rate;e.attackAnim=.28;this.damageTower(blocker,e.damage);this.projectile({from:[e.pos[0],.55,e.pos[2]],to:[blocker.pos[0],blocker.pos[1]+.5,blocker.pos[2]],type:'enemy',duration:.22,color:'#ff626d'});this.enemySfx(e);}continue;}
   e.blockedBy=null;
   if(e.type==='ransom'){const target=this.findRansomTarget(e);if(target&&e.cooldown<=0){e.cooldown=e.rate;e.attackAnim=.28;this.damageTower(target,e.damage);if(target.type!=='honeypot')target.encrypted=Math.max(target.encrypted,3.2);this.projectile({from:[e.pos[0],.7,e.pos[2]],to:[target.pos[0],target.pos[1]+.6,target.pos[2]],type:'enemy',duration:.4,color:'#c084fc'});this.effect('ring',target.pos,'#c084fc',1.1,.8);this.enemySfx(e);}}
   const a=this.map.nodes[e.node].p,b=this.map.nodes[e.next].p,len=V.distance(a,b);let speed=e.speed;if(e.slow>0)speed*=.52;if(e.trapped>0)speed=0;if(edge?.old)speed*=.62;if(edge?.downgrade>0)speed*=.55;e.segT+=speed*dt/Math.max(.1,len);const p=V.lerp(a,b,clamp(e.segT,0,1));e.dir=V.normalize(V.sub(b,a));e.pos=[p[0],.12,p[2]];e.walkPhase=(e.walkPhase||0)+dt*8;
   if(e.segT>=1){if(e.pendingRoute){e.route=e.newRoute;e.routeIndex=0;e.pendingRoute=false;e.newRoute=null;}const arrived=e.next;e.node=arrived;e.routeIndex++;e.segT=0;const n=this.map.nodes[arrived];if(n.type==='exit'){this.leak(e);continue;}if(e.type==='worm'&&!e.copied&&n.type==='switch'&&!n.isolated){e.copied=true;const path=this.findPath(this.map,arrived);const copy=path?this.spawnEnemy('worm',e.entry,{pos:[n.p[0],.12,n.p[2]],node:arrived,route:path,routeIndex:0,next:path[1],segT:0,copied:true}):null;if(copy)this.effect('ring',[n.p[0],.5,n.p[2]],'#f0738c',1,.6);}e.next=e.route[e.routeIndex+1];if(!e.next){const path=this.findPath(this.map,e.node);if(path){e.route=path;e.routeIndex=0;e.next=path[1];}else this.leak(e);}}
  }
 }
 findBlocker(e){
  if(e.segT>.68)return null;
  const reserve=t=>{if(!t||t.dead||!['firewall','honeypot'].includes(t.type))return null;if(!t.blocked.includes(e.id)&&t.blocked.length>=this.blockCapacity(t))return null;if(!t.blocked.includes(e.id))t.blocked.push(e.id);return t;};
  const edgeTower=this.edgeTower(edgeKey(e.node,e.next));if(edgeTower&&e.segT>.46){const t=reserve(edgeTower);if(t)return t;}
  for(const id of [e.next,e.node]){const n=this.map.nodes[id];if(!n?.tower)continue;const t=this.towers.find(t=>t.id===n.tower);if(t?.type==='firewall'&&V.distance(e.pos,t.pos)<1.55){const blocked=reserve(t);if(blocked)return blocked;}}
  return null;
 }
 enemyPriority(e){
  if(e.flying){const exit=this.map.nodes[this.map.exitList[0]].p;return -V.distance(e.pos,exit);}
  if(e.detour)return -V.distance(e.pos,e.detour.to)-2;
  let route=e.route||[],i=e.routeIndex||0,rem=0;if(e.next&&route[i+1])rem+=V.distance(e.pos,this.map.nodes[e.next].p);else rem+=V.distance(e.pos,this.map.nodes[route[i]||e.node]?.p||e.pos);
  for(let j=i+1;j<route.length-1;j++)rem+=V.distance(this.map.nodes[route[j]].p,this.map.nodes[route[j+1]].p);
  return -rem;
 }
findTaunt(e){let best=null,bd=Infinity;for(const t of this.towers)if(!t.dead&&t.type==='honeypot'){const d=V.distance(t.pos,e.pos),range=this.towerRange(t);if(d<range&&d<bd){bd=d;best=t;}}return best;}
 enemySfx(e){this.audio.sfx(e.type==='flood'?'flood':e.type==='ransom'?'ransom':e.type==='shell'?'shell':'worm');}
 pursueTaunt(e,t,dt){const dist=V.distance(e.pos,t.pos);e.blockedBy=t.id;if(e.type==='trojan'){e.hidden=false;e.revealed=true;}if(dist>1.05){const speed=e.speed*(e.slow>0?.52:1)*(e.trapped>0?0:1);this.moveGroundToward(e,t.pos,speed,dt);return true;}if(e.cooldown<=0){e.cooldown=e.rate;e.attackAnim=.28;this.damageTower(t,e.damage);if(t.level>1&&t.branch==='net'){e.slow=Math.max(e.slow,1.8);e.trapped=Math.max(e.trapped,.45);}this.projectile({from:[e.pos[0],.55,e.pos[2]],to:[t.pos[0],t.pos[1]+.5,t.pos[2]],type:'enemy',duration:.22,color:'#ff626d'});this.enemySfx(e);}return true;}
 blockCapacity(t){return DATA.TOWER_TYPES[t.type].block+(t.level>1?1:0);}
 towerRange(t){const d=DATA.TOWER_TYPES[t.type];let r=d.range;if(t.level>1)r*=1.16;if(t.type==='honeypot'&&t.branch==='resonance')r*=1.3;return r;}
 findFloodTarget(e){let best=null,bd=3.15;for(const n of Object.values(this.map.nodes)){if(n.type!=='switch'||(!n.isolated&&!n.isolator)||(!n.tower&&!n.isolator))continue;const d=V.distance(e.pos,n.p);if(d<bd){bd=d;best=n;}}return best;}
 floodStandPoint(n){const options=[];for(const edge of this.map.edges){if(edge.a!==n.id&&edge.b!==n.id)continue;const other=edge.a===n.id?edge.b:edge.a;if(!this.nodePassable(this.map,other)||edge.blackhole>0)continue;options.push(V.lerp(n.p,this.map.nodes[other].p,.24));}if(options.length)return options.sort((a,b)=>V.distance(a,n.p)-V.distance(b,n.p))[0];return[...n.p];}
 moveGroundToward(e,target,speed,dt){const delta=V.sub(target,e.pos);delta[1]=0;const len=V.length(delta);if(len<.001)return true;const dir=V.scale(delta,1/len),step=Math.min(len,speed*dt);let next=[e.pos[0]+dir[0]*step,.12,e.pos[2]+dir[2]*step];const blocked=p=>this.map.obstacles.some(o=>Math.abs(p[0]-o.p[0])<o.s[0]/2+.22&&Math.abs(p[2]-o.p[2])<o.s[2]/2+.22)||this.map.platforms.some(pl=>Math.hypot(p[0]-pl.p[0],p[2]-pl.p[2])<.82);if(blocked(next)){const sx=[e.pos[0]+dir[0]*step,.12,e.pos[2]],sz=[e.pos[0],.12,e.pos[2]+dir[2]*step];if(!blocked(sx))next=sx;else if(!blocked(sz))next=sz;else return false;}e.dir=dir;e.pos=next;e.walkPhase=(e.walkPhase||0)+dt*8;return len<=step+.08;}
 repathEnemyFromPosition(e){const options=Object.values(this.map.nodes).filter(n=>this.nodePassable(this.map,n.id)&&this.findPath(this.map,n.id)).map(n=>({n,d:V.distance(e.pos,n.p)})).sort((a,b)=>a.d-b.d);if(!options.length)return;const {n}=options[0];e.detour={from:[...e.pos],to:[...n.p],t:0};e.newRoute=this.findPath(this.map,n.id);e.newAnchor=n.id;e.pendingRoute=false;e.node=n.id;e.next=e.newRoute[1];e.route=e.newRoute;e.routeIndex=0;e.segT=0;}
 enemyAttackNode(e,n,dt){const defender=n.tower?this.towers.find(t=>t.id===n.tower):null;const iso=n.isolator;if(!defender&&!iso)return;if(e.cooldown<=0){e.cooldown=e.rate*1.4;e.attackAnim=.28;if(defender)this.damageTower(defender,e.damage*1.25);if(iso){iso.hp-=e.damage*1.5;this.effect('burst',[n.p[0],.8,n.p[2]],'#ffbe70',.7,5);if(iso.hp<=0){n.isolator=null;this.setIsolated(n.id,false,'item');this.toast(n.name+' 隔离器被洪泛团冲毁','bad');}}this.projectile({from:[e.pos[0],.6,e.pos[2]],to:[n.p[0],.75,n.p[2]],type:'enemy',duration:.25,color:'#ff8a4f'});this.enemySfx(e);}}
 findRansomTarget(e){let list=this.towers.filter(t=>!t.dead&&V.distance(t.pos,e.pos)<4.7);list.sort((a,b)=>(a.type==='honeypot'?-10:0)+V.distance(a.pos,e.pos)-((b.type==='honeypot'?-10:0)+V.distance(b.pos,e.pos)));return list[0]||null;}
 updateBoss(e,dt){
  const bd=DATA.BOSSES[e.mapIndex];e.abilityTimer-=dt;
  if(e.mapIndex===0&&e.phase===1&&e.hp<e.maxHp*.55){e.phase=2;this.log('万傀进入「群傀释放」阶段','bad');this.toast('万傀释放成群蠕虫','bad');for(let i=0;i<8;i++){const s=this.spawnEnemy('worm',e.entry,{node:e.node,next:e.next,route:e.route,routeIndex:e.routeIndex,segT:Math.max(0,e.segT-.08*i),pos:[...e.pos],copied:true});if(s)s.pos[2]+=(i-4)*.18;}this.effect('ring',e.pos,'#ff5b7f',3,2);}
  if(e.mapIndex===1){if(e.abilityTimer<=0&&e.phase===1){e.abilityTimer=9;const edge=this.map.edges.find(x=>x.key===edgeKey(e.node,e.next));const key=this.findSafeBossEdge(edge?.key);if(key){const target=this.map.edges.find(x=>x.key===key);this.effect('warning',this.edgeMidpoint(target),'#b47bff',2.2,2.2);this.log('蜃楼预告：前方链路将出现伪路由黑洞','warn');this.pendingBossBlackhole={edge:key,time:this.time+2};}}
   if(e.phase===1&&e.hp<e.maxHp*.6){e.phase=2;this.log('蜃楼发动「路由风暴」','bad');for(const t of this.towers)if(t.type!=='honeypot'&&V.distance(t.pos,e.pos)<6){t.shield=0;t.encrypted=Math.max(t.encrypted,1.6);}this.effect('ring',e.pos,'#b47bff',5,2.5);}}
  if(e.mapIndex===2){if(e.hidden&&this.towers.some(t=>t.type==='sandbox'&&!t.dead&&t.encrypted<=0&&V.distance(t.pos,e.pos)<this.towerRange(t))){e.hidden=false;e.revealed=true;e.hidden=false;this.effect('ring',e.pos,'#a78bfa',2,1.4);this.log('沙箱检测：蛰影已显形','good');}
   if(e.phase===1&&e.hp<e.maxHp*.7){e.phase=2;e.armor=.28;this.log('蛰影进入「提权」阶段，护甲强化','bad');for(let i=0;i<4;i++)this.spawnEnemy('trojan',e.entry,{node:e.node,next:e.next,route:e.route,routeIndex:e.routeIndex,segT:Math.max(0,e.segT-.1*i),pos:[...e.pos]});}
   if(e.phase===2&&e.hp<e.maxHp*.4){e.phase=3;this.log('蛰影进入「破坏」阶段','bad');this.lockBossEdge(e);}}
  if(e.abilityTimer<=0){e.abilityTimer=4.2;if(e.mapIndex===0){const n=Object.values(this.map.nodes).filter(n=>n.isolated&&V.distance(n.p,e.pos)<4.5).sort((a,b)=>V.distance(a.p,e.pos)-V.distance(b.p,e.pos))[0];if(n){if(n.isolator){n.isolator.hp-=120;if(n.isolator.hp<=0){n.isolator=null;this.setIsolated(n.id,false,'item');this.toast(n.name+' 隔离器被万傀冲毁','bad');}}if(n.tower){const t=this.towers.find(t=>t.id===n.tower);if(t)this.damageTower(t,e.damage);}this.effect('burst',[n.p[0],.8,n.p[2]],'#ff5b7f',1.4,12);}}for(const t of this.towers)if(!t.dead&&V.distance(t.pos,e.pos)<3.8)this.damageTower(t,e.damage*.6);this.effect('ring',e.pos,bd.color,2.4,1.6);}
 }
 findSafeBossEdge(preferred){const candidates=[];if(preferred)candidates.push(preferred);const b=this.enemies.find(e=>e.type==='boss'&&!e.dead);if(b&&b.route)for(let i=b.routeIndex+1;i<b.route.length-1;i++)candidates.push(edgeKey(b.route[i],b.route[i+1]));for(const e of this.map.edges)if(!candidates.includes(e.key))candidates.push(e.key);for(const key of candidates){const extra={blockedEdge:key},routes=this.computeRoutes(extra);if(!routes)continue;let safe=true;for(const e of this.enemies){if(e.dead||e.flying)continue;const anchor=e.next&&this.nodePassable(this.map,e.next,extra)?e.next:e.node;if(!anchor||!this.findPath(this.map,anchor,extra)){safe=false;break;}}if(safe)return key;}return null;}
 lockBossEdge(e){const preferred=this.map.edges.find(x=>x.key===edgeKey(e.node,e.next))||this.map.edges.find(x=>x.key===edgeKey(e.route[e.routeIndex+1],e.route[e.routeIndex+2]));const key=this.findSafeBossEdge(preferred?.key);if(!key)return;const edge=this.map.edges.find(x=>x.key===key);this.effect('warning',this.edgeMidpoint(edge),'#ff626d',2,2.5);this.pendingBossBlackhole={edge:edge.key,time:this.time+2,boss:true};}
 updateTowers(dt){
  for(const t of this.towers)t.blocked=[];
  // Reassign blocking in route order so closest-to-exit enemies get slots first.
  const sorted=[...this.enemies].filter(e=>!e.dead&&!e.flying).sort((a,b)=>this.enemyPriority(b)-this.enemyPriority(a));for(const e of sorted)this.findBlocker(e);
  for(const t of this.towers){if(t.dead)continue;t.cooldown-=dt;t.encrypted=Math.max(0,t.encrypted-dt);t.shield=Math.max(0,t.shield-dt*2);t.flash=Math.max(0,t.flash-dt);t.skillCd=Math.max(0,t.skillCd-dt);t.recoil=Math.max(0,t.recoil-dt*5);t.buildAge=Math.min(1,(t.buildAge||0)+dt*2.8);t.upgradePulse=Math.max(0,(t.upgradePulse||0)-dt);if(t.encrypted>0)continue;const d=DATA.TOWER_TYPES[t.type],range=this.towerRange(t);
   if(t.type==='repair'){const target=this.towers.filter(o=>o!==t&&!o.dead&&o.hp<o.maxHp&&V.distance(o.pos,t.pos)<range).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0];if(target&&t.cooldown<=0){t.cooldown=.75;const heal=(t.level>1?24:16);target.hp=Math.min(target.maxHp,target.hp+heal);this.projectile({from:[t.pos[0],t.pos[1]+1,t.pos[2]],to:[target.pos[0],target.pos[1]+.5,target.pos[2]],type:'heal',duration:.45,color:'#72e7bd'});this.audio.sfx('heal');}}
   else {if(t.type!=='gate'&&t.type!=='honeypot'&&t.cooldown<=0){const candidates=this.enemies.filter(e=>!e.dead&&(t.type==='sandbox'||!e.hidden)&&V.distance(e.pos,t.pos)<range&&(t.type!=='interceptor'||this.inCone(t,e))&&(t.type==='interceptor'||!e.flying));candidates.sort((a,b)=>this.enemyPriority(b)-this.enemyPriority(a));const target=candidates[0];if(target){t.cooldown=d.rate*(t.level>1?.86:1);t.recoil=1;this.effect('burst',[t.pos[0],t.pos[1]+.8,t.pos[2]],d.color,.22,.35);if(t.type==='sandbox'){const hiddenIds=this.enemies.filter(e=>!e.dead&&e.hidden&&V.distance(e.pos,t.pos)<range).map(e=>e.id);for(const e of this.enemies)if(!e.dead&&V.distance(e.pos,t.pos)<range){e.hidden=false;e.revealed=true;e.hidden=false;}this.projectile({from:[t.pos[0],t.pos[1]+.8,t.pos[2]],to:[target.pos[0],target.pos[1]+.4,target.pos[2]],type:'aoe',duration:.34,color:d.color,targetId:target.id,towerId:t.id,hiddenIds});}
    else{const p={from:[t.pos[0],t.pos[1]+.75,t.pos[2]],to:[target.pos[0],target.pos[1]+.4,target.pos[2]],type:t.level>1&&t.branch==='pierce'?'pierce':'bolt',duration:t.type==='interceptor'?.22:.3,color:d.color,targetId:target.id,towerId:t.id};this.projectile(p);}this.audio.sfx(t.type==='interceptor'?'laser':t.type==='sandbox'?'sandbox':'shoot');}}}
  }
 }
 inCone(t,e){const dx=e.pos[0]-t.pos[0],dz=e.pos[2]-t.pos[2],d=Math.hypot(dx,dz)||1;const dot=(dx/d)*Math.sin(t.orientation)+(dz/d)*Math.cos(t.orientation);return dot>.62;}
 updateProjectiles(dt){for(const p of this.projectiles){p.age+=dt;if(p.age>=p.duration){p.dead=true;if(p.targetId){const e=this.enemies.find(e=>e.id===p.targetId&&!e.dead);const t=this.towers.find(t=>t.id===p.towerId);if(e&&t){if(p.type==='aoe'){const range=t.level>1?1.7:1.35;for(const o of this.enemies)if(!o.dead&&V.distance(o.pos,e.pos)<range)this.damageEnemy(o,DATA.TOWER_TYPES[t.type].damage*(t.level>1?1.35:1),t,'aoe',!!(p.hiddenIds&&p.hiddenIds.includes(o.id)));this.effect('ring',e.pos,DATA.TOWER_TYPES[t.type].color,range,1);}else if(p.type==='pierce'){const dir=V.normalize(V.sub(p.to,p.from));for(const o of this.enemies){if(o.dead)continue;const rel=V.sub(o.pos,p.from),proj=V.dot(rel,dir);if(proj>0&&proj<V.distance(p.to,p.from)+.5&&V.length(V.sub(rel,V.scale(dir,proj)))<.65)this.damageEnemy(o,DATA.TOWER_TYPES.interceptor.damage*1.15,t,'single');}this.effect('burst',p.to,'#9be7ff',1,7);}else{this.damageEnemy(e,DATA.TOWER_TYPES[t.type].damage*(t.level>1?1.28:1),t,'single');if(t.type==='interceptor'&&t.level>1&&t.branch==='suppress')e.slow=3.5;}}}}
 }}
 damageEnemy(e,amount,source,cause='single',wasHidden=false){
  if(e.dead)return;if(e.hidden&&!e.revealed&&cause==='single')return;let dmg=amount;if(e.armor)dmg*=1-e.armor;if(e.shield>0){const absorbed=Math.min(e.shield,dmg);e.shield-=absorbed;dmg-=absorbed;}e.hp-=dmg;e.flash=.09;this.stats.damage+=amount;
  if(e.hp<=0){e.dead=true;e.deathAge=0;e.blockedBy=null;e.taunt=null;e.nodeAttack=null;this.compute+=e.reward;this.stats.kills++;if(['ransom','flood','shell'].includes(e.type)){this.intel+=2;this.stats.intelEarned+=2;}this.effect('burst',e.pos,e.color,e.type==='boss'?2.4:1,e.type==='boss'?18:7);this.audio.sfx(e.type==='boss'?'explode':'hit');if(e.type==='trojan'&&(wasHidden||(!e.revealed&&cause==='aoe'))){for(const t of this.towers)if(!t.dead&&V.distance(t.pos,e.pos)<2.1)this.damageTower(t,32);this.effect('ring',e.pos,'#c99cff',2,1.2);this.toast('木马载荷释放，附近设备受损','bad');}if(e.type==='boss')this.toast(DATA.BOSSES[e.mapIndex].name+' 已被清除','good');}
 }
 damageTower(t,amount){if(t.dead)return;if(!this.demo)amount*=.85;let dmg=amount;if(t.shield>0){const a=Math.min(t.shield,dmg);t.shield-=a;dmg-=a;}t.hp-=dmg;t.flash=.12;if(t.hp<=0){t.hp=0;t.dead=true;this.effect('burst',t.pos,DATA.TOWER_TYPES[t.type].color,1.8,12);this.audio.sfx('explode');this.log(DATA.TOWER_TYPES[t.type].name+' 被摧毁','bad');if(t.node){const n=this.map.nodes[t.node];n.tower=null;if(n.isolated&&!n.isolator){this.setIsolated(t.node,false,'destroyed');this.toast(n.name+' 隔离解除，旁路恢复直通','warn');}}if(t.platform)this.map.platforms.find(p=>p.id===t.platform).tower=null;if(this.selectedTower===t.id)this.clearSelection();}}
 leak(e){if(e.dead)return;e.dead=true;const dmg=(e.type==='boss'?25:e.flying?3:4)*(this.demo?0.35:1);this.integrity=Math.max(0,this.integrity-dmg);this.stats.leaks++;this.effect('ring',[e.pos[0],.5,e.pos[2]],'#ff626d',2,1.4);this.log((e.type==='boss'?DATA.BOSSES[e.mapIndex].name:DATA.ENEMY_TYPES[e.type].name)+' 抵达出口，完整度 -'+dmg,'bad');this.toast('中枢遭到入侵 · 完整度 -'+dmg,'bad');this.audio.sfx('alert');}
 /* ---------- effects ---------- */
 effect(type,pos,color,duration=1,scale=1){this.effects.push({type,pos:[...pos],color,duration,scale,age:0,seed:this.nextId*.37,count:8,spin:this.time});}
 projectile(p){this.projectiles.push({...p,age:0,dead:false});}
 updateEffects(dt){for(const e of this.effects)e.age+=dt;}
 /* ---------- selection actions ---------- */
 renderSelection(){
  const panel=$('selection-panel');if(this.selectedTower){const t=this.towers.find(t=>t.id===this.selectedTower);if(!t||t.dead){panel.classList.add('hidden');return;}const d=DATA.TOWER_TYPES[t.type],upCost=Math.round(d.cost*.7),canUp=t.level<2&&this.compute>=upCost;panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:${d.color}">${icon(d.icon)}</span><div><div class="selection-title">${d.name} · Lv.${t.level}</div><div class="selection-sub">${d.role}${t.branch?' / '+this.branchName(t):''}</div></div></div><div class="selection-stats"><div class="selection-stat">生命<b>${Math.ceil(t.hp)} / ${t.maxHp}</b></div><div class="selection-stat">${d.damage?'伤害':'耐久'}<b>${d.damage?Math.round(d.damage*(t.level>1?1.28:1)):d.hp}</b></div><div class="selection-stat">状态<b>${t.encrypted>0?'加密 '+t.encrypted.toFixed(1)+'s':t.shield>0?'护盾 '+Math.ceil(t.shield):'正常'}</b></div><div class="selection-stat">冷却<b>${t.skillCd>0?t.skillCd.toFixed(1)+'s':'就绪'}</b></div></div>${t.level===1?`<div class="selection-actions"><button class="btn primary" id="sel-upgrade" ${canUp?'':'disabled'}>升级 · ${upCost} 算力</button><button class="btn danger" id="sel-sell">撤下 · +${Math.round(t.invested*.55)}</button></div>`:t.type==='honeypot'||t.type==='interceptor'?`<div class="branch-choices"><button class="branch-choice ${t.branch===(t.type==='honeypot'?'resonance':'pierce')?'active':''}" data-branch="${t.type==='honeypot'?'resonance':'pierce'}" ${t.branch?'disabled':''}>${t.type==='honeypot'?'诱饵共振':'贯穿弹丸'}</button><button class="branch-choice ${t.branch===(t.type==='honeypot'?'net':'suppress')?'active':''}" data-branch="${t.type==='honeypot'?'net':'suppress'}" ${t.branch?'disabled':''}>${t.type==='honeypot'?'反制蜜网':'压制弹丸'}</button></div>`:''}${['honeypot','repair'].includes(t.type)?`<div class="selection-actions" style="margin-top:.4rem"><button class="btn" id="sel-skill" ${t.skillCd>0||t.encrypted>0?'disabled':''}>${t.type==='honeypot'?'诱捕':'冗余切换'} · ${t.skillCd>0?t.skillCd.toFixed(1)+'s':'就绪'}</button></div>`:''}<p class="selection-desc">${d.desc}${t.branch?'<br><span style="color:#9be7ff">'+this.branchDesc(t)+'</span>':''}</p>`;panel.classList.remove('hidden');
if(t.level>1&&!$('sel-sell')){const wrap=document.createElement('div');wrap.className='selection-actions';wrap.style.marginTop='.45rem';wrap.innerHTML=`<button class="btn danger" id="sel-sell">撤下 · +${Math.round(t.invested*.55)}</button>`;panel.appendChild(wrap);}
   if($('sel-upgrade'))$('sel-upgrade').onclick=()=>this.upgradeTower(t);$('sel-sell').onclick=()=>this.sellTower(t);if($('sel-skill'))$('sel-skill').onclick=()=>this.useSkill(t);panel.querySelectorAll('[data-branch]').forEach(b=>b.onclick=()=>this.chooseBranch(t,b.dataset.branch));
  }else if(this.selectedNode){const n=this.map.nodes[this.selectedNode];if(!n){panel.classList.add('hidden');return;}const isolated=n.isolated||n.lock>0;panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:${isolated?'#ff626d':'#ffbe70'}">${icon('gate')}</span><div><div class="selection-title">${n.name}</div><div class="selection-sub">交换节点 / ${isolated?'隔离中':'直通'}</div></div></div><div class="selection-stats"><div class="selection-stat">通行<b>${isolated?'阻断':'直通'}</b></div><div class="selection-stat">再次隔离<b>${n.bypassLock>0?n.bypassLock.toFixed(1)+'s':'就绪'}</b></div></div><div class="selection-actions">${n.type==='switch'?(isolated?(n.tower||n.isolator?'<button class="btn" disabled>设备维持隔离</button>':'<button class="btn primary" id="sel-restore">恢复直通 · 4 秒后再隔离</button>'):`<button class="btn primary" id="sel-isolate" ${n.bypassLock>0?'disabled':''}>${n.bypassLock>0?'旁路冷却 '+n.bypassLock.toFixed(1)+'s':'隔离节点 · 12 情报'}</button>`):'<span class="selection-desc">中继节点用于连接链路，不可隔离。</span>'}</div><p class="selection-desc">${n.isolator?'应急隔离器耐久 '+Math.ceil(n.isolator.hp)+'/'+n.isolator.maxHp+' · 剩余 '+n.isolator.expires.toFixed(1)+' 秒。':''}隔离会同步更新所有入口与场上敌人的路线。若可能导致封死，操作会被拒绝。</p>`;panel.classList.remove('hidden');if($('sel-isolate'))$('sel-isolate').onclick=()=>this.requestIsolation(n.id,'manual');if($('sel-restore'))$('sel-restore').onclick=()=>this.requestRestore(n.id);
  }else if(this.selectedEnemy){const e=this.enemies.find(e=>e.id===this.selectedEnemy);if(!e||e.dead){panel.classList.add('hidden');return;}const d=DATA.ENEMY_TYPES[e.type];panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:${d.color}">${icon('bug')}</span><div><div class="selection-title">${e.type==='boss'?DATA.BOSSES[e.mapIndex].name:d.name}</div><div class="selection-sub">${e.type==='boss'?DATA.BOSSES[e.mapIndex].title:d.name+' / 威胁单位'}</div></div></div><div class="selection-stats"><div class="selection-stat">生命<b>${Math.ceil(e.hp)} / ${e.maxHp}</b></div><div class="selection-stat">护盾<b>${Math.ceil(e.shield)}</b></div><div class="selection-stat">状态<b>${e.hidden&&!e.revealed?'伪装':e.slow>0?'减速':e.trapped>0?'被困':'活跃'}</b></div><div class="selection-stat">阻挡容量<b>${e.block}</b></div></div><p class="selection-desc">${e.type==='boss'?DATA.BOSSES[e.mapIndex].ability:d.desc}</p>`;panel.classList.remove('hidden');
  }else if(this.selectedEdge){const e=this.map.edges.find(e=>e.key===this.selectedEdge);if(!e){panel.classList.add('hidden');return;}const users=Object.entries(this.routes).filter(([id,r])=>r.some((n,i)=>i<r.length-1&&edgeKey(n,r[i+1])===e.key)).map(([id])=>id);panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:${e.old?'#ffbe70':'#55d9ff'}">${icon('route')}</span><div><div class="selection-title">${e.old?'旧协议链路':'业务链路'}</div><div class="selection-sub">${this.map.nodes[e.a].name} ↔ ${this.map.nodes[e.b].name}</div></div></div><div class="selection-stats"><div class="selection-stat">当前入口<b>${users.join(' / ')||'无'}</b></div><div class="selection-stat">协议状态<b>${e.blackhole>0?'黑洞':e.downgrade>0?'旧协议 '+e.downgrade.toFixed(1)+'s':e.old?'旧协议':'标准'}</b></div></div><p class="selection-desc">${e.old?'旧链路使地面敌人减速，并让伪装木马显形。':''}${e.downgrade>0?'协议降级生效中，路线按新的通行速度重新计算。':'防火墙与蜜罐可部署在链路上，阻挡但不会截断道路。'}</p>`;panel.classList.remove('hidden');
  }else if(this.selectedPlatform){const p=this.map.platforms.find(p=>p.id===this.selectedPlatform);panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:#9be7ff">${icon('cpu')}</span><div><div class="selection-title">设备平台 ${p.id.toUpperCase()}</div><div class="selection-sub">远程与支援设备部署位</div></div></div><p class="selection-desc">拦截器、沙箱与修复进程只能部署在平台。平台高于链路，敌人无法通行。</p>`;panel.classList.remove('hidden');
  }else if(this.selectedObstacle!==null){const o=this.map.obstacles[this.selectedObstacle];if(!o){panel.classList.add('hidden');return;}const info={rack:['数据机柜','企业数据设施，占用地面空间，不可通行或部署。'],dc:['数据中心机柜','骨干网络的数据处理设施，不可通行或部署。'],stream:['公网流','横贯战场的公共流量带，不可通行或部署。'],airgap:['中央气隙','工控网的安全隔离区，不可通行或部署。'],plant:['工控设施','过程控制设备，不可通行或部署。']}[o.kind]||['地形障碍','不可通行或部署。'];panel.innerHTML=`<div class="selection-head"><span class="build-icon" style="--tone:#ffbe70">${icon('warning')}</span><div><div class="selection-title">${info[0]}</div><div class="selection-sub">OBSTACLE / 不可部署</div></div></div><p class="selection-desc">${info[1]}</p>`;panel.classList.remove('hidden');
  }else panel.classList.add('hidden');
 }
 branchName(t){return t.type==='honeypot'?(t.branch==='resonance'?'诱饵共振':'反制蜜网'):(t.branch==='pierce'?'贯穿弹丸':'压制弹丸');}
 branchDesc(t){return t.type==='honeypot'?(t.branch==='resonance'?'诱敌范围扩大 30%，更适合覆盖多条链路。':t.branch==='net'?'诱捕持续 6 秒，攻击附带短暂困敌与减速。':'升级后可选择诱饵共振或反制蜜网。'):(t.branch==='pierce'?'弹丸贯穿直线上的多个目标。':t.branch==='suppress'?'命中后使目标减速 3.5 秒。':'升级后可选择贯穿弹丸或压制弹丸。');}
 upgradeTower(t){const d=DATA.TOWER_TYPES[t.type],cost=Math.round(d.cost*.7);if(t.level>=2||this.compute<cost)return;this.compute-=cost;t.level=2;t.maxHp=Math.round(t.maxHp*1.45);t.hp=Math.min(t.maxHp,t.hp+t.maxHp*.35);t.invested+=cost;t.upgradePulse=.8;this.audio.sfx('upgrade');this.effect('ring',t.pos,d.color,1.5,1.2);this.toast(d.name+' 已升至 Lv.2','good');this.renderSelection();}
 chooseBranch(t,branch){if(t.level<2||t.branch)return;const cost=18;if(this.intel<cost){this.toast('情报不足','bad');return;}this.intel-=cost;t.branch=branch;this.audio.sfx('upgrade');this.toast('已选择分支 · '+this.branchName(t),'good');this.renderSelection();}
 sellTower(t){const refund=Math.round(t.invested*.55);this.compute+=refund;t.dead=true;if(t.node){const n=this.map.nodes[t.node];n.tower=null;if(n.isolated&&!n.isolator)this.setIsolated(t.node,false,'sold');}if(t.platform)this.map.platforms.find(p=>p.id===t.platform).tower=null;this.effect('burst',t.pos,DATA.TOWER_TYPES[t.type].color,1,8);this.toast('设备已撤下 · 返还 '+refund+' 算力','warn');this.clearSelection();}
 useSkill(t){if(t.skillCd>0||t.encrypted>0)return;const range=this.towerRange(t);if(t.type==='honeypot'){t.skillCd=16;let caught=0;for(const e of this.enemies)if(!e.dead&&!e.flying&&V.distance(e.pos,t.pos)<range&&(e.taunt===t.id||e.blockedBy===t.id||V.distance(e.pos,t.pos)<2.2)){caught++;e.trapped=t.level>1&&t.branch==='net'?6:4;e.revealed=true;e.hidden=false;this.damageEnemy(e,t.level>1?32:20,t,'skill');}this.effect('ring',t.pos,'#f5a3d5',2,range);this.toast('诱捕已释放 · 困住 '+caught+' 个目标','good');}else if(t.type==='repair'){t.skillCd=18;let protectedCount=0;for(const o of this.towers)if(o!==t&&!o.dead&&V.distance(o.pos,t.pos)<range){protectedCount++;o.shield=Math.max(o.shield,t.level>1?130:90);o.encrypted=0;this.effect('shield',[o.pos[0],o.pos[1]+.5,o.pos[2]],'#72e7bd',1.4,1.8);}this.effect('ring',t.pos,'#72e7bd',2.2,range);this.toast('冗余切换完成 · '+protectedCount+' 台设备获得护盾与解密','good');}this.audio.sfx(t.type==='honeypot'?'trap':'shield');this.renderSelection();}
 /* ---------- HUD / handbook ---------- */
 updateHUD(){
  if(!this.map)return;$('res-compute').textContent=Math.floor(this.compute);$('res-intel').textContent=Math.floor(this.intel);$('res-integrity').textContent=Math.ceil(this.integrity);$('integrity-bar').style.width=this.integrity+'%';$('integrity-bar').style.background=this.integrity<30?'linear-gradient(90deg,#d03b3b,#ff626d)':this.integrity<60?'linear-gradient(90deg,#d95926,#fab219)':'linear-gradient(90deg,#199e70,#55e6bb)';$('res-wave').textContent=this.wave;$('game-clock').textContent=fmtTime(this.time);
  document.querySelectorAll('.build-card').forEach(c=>{const d=DATA.TOWER_TYPES[c.dataset.type];c.classList.toggle('unaffordable',this.compute<d.cost);});
  document.querySelectorAll('.item-card').forEach(c=>{const type=c.dataset.item,d=DATA.ITEM_TYPES[type],cd=this.cooldowns[type];c.classList.toggle('selected',this.itemTargeting?.type===type);c.classList.toggle('unaffordable',this[d.resource]<d.cost||cd>0);c.querySelector('.item-cooldown i').style.width=(cd/d.cooldown*100)+'%';});
  this.renderForecast();this.renderLogs();if(this.selectedTower||this.selectedNode||this.selectedEnemy||this.selectedEdge||this.selectedPlatform||this.selectedObstacle!==null)this.renderSelection();
 }
 renderForecast(){
  const el=$('route-forecast');if(!el)return;const next=!this.waveActive&&this.wave<this.map.waves?DATA.wavePlan(this.mapIndex,this.wave+1):null;$('forecast-wave').textContent=this.waveActive?'LIVE WAVE '+this.wave:next?'NEXT '+fmtTime(Math.max(0,this.intermission)):'ALL CLEAR';let html='';
  const planned={};if(next)for(const g of next.groups)planned[g.entry]=(planned[g.entry]||0)+g.count;
  for(const [entry,route] of Object.entries(this.routes)){const counts={};if(this.waveActive){for(const e of this.enemies)if(!e.dead&&e.entry===entry)counts[e.type]=(counts[e.type]||0)+1;}else if(next){for(const g of next.groups.filter(g=>g.entry===entry))counts[g.type]=(counts[g.type]||0)+g.count;}const active=Object.entries(counts).map(([t,n])=>(t==='boss'?DATA.BOSSES[this.mapIndex].name:DATA.ENEMY_TYPES[t].name)+'×'+n).join(' / ')||(this.waveActive?'链路安静':'未侦测到威胁');const exit=this.map.nodes[route[route.length-1]]?.name||'';html+=`<div class="forecast-entry" style="--c:${DATA.ENTRY_COLORS[entry]}"><i class="forecast-dot"></i><div><div class="forecast-name">${entry} · ${this.map.entries[entry].name}</div><div class="forecast-route">${route.map(id=>this.map.nodes[id].name).join(' → ')}</div><div class="forecast-route">${this.waveActive?'场上':'预报'}：${active} · → ${exit}</div></div><span class="forecast-count">${Object.values(counts).reduce((a,b)=>a+b,0)}</span></div>`;}
  if(next&&!this.demo)html+=`<button class="btn small primary" id="start-wave-btn" style="width:100%">${icon('wave')} 提前启动第 ${this.wave+1} 波</button>`;el.innerHTML=html;if($('start-wave-btn'))$('start-wave-btn').onclick=()=>{if(!this.waveActive)this.startWave();};
 }
 renderLogs(){const el=$('event-log');el.innerHTML=this.logs.slice(-5).reverse().map(l=>`<div class="log-line ${l.type}"><time>${l.time}</time><span>${l.text}</span></div>`).join('');const n=this.map.nodes[this.selectedNode];if(n){$('node-readout').innerHTML=`<div class="row"><span>交换节点</span><b>${n.name}</b></div><div class="row"><span>通行状态</span><b>${n.isolated?'隔离':'直通'}</b></div><div class="row"><span>节点设备</span><b>${n.tower?DATA.TOWER_TYPES[this.towers.find(t=>t.id===n.tower)?.type].name:'无'}</b></div>`;}else $('node-readout').innerHTML='<div class="row"><span>交换节点</span><b>未选中</b></div><div class="row"><span>通行状态</span><b>点击节点查看</b></div>';}
 log(text,type=''){this.logs.push({time:fmtTime(this.time),text,type});if(this.logs.length>40)this.logs.shift();}
 toast(text,type=''){const el=document.createElement('div');el.className='toast '+type;el.innerHTML=icon(type==='bad'?'warning':type==='good'?'check':'intel')+`<span>${text}</span>`;$('toast-stack').appendChild(el);this.toasts.push({el,age:0,duration:2.8});}
 updateToasts(dt){for(let i=this.toasts.length-1;i>=0;i--){const t=this.toasts[i];t.age+=dt;if(t.age>t.duration-.25){t.el.style.opacity='0';t.el.style.transform='translateY(-6px)';}if(t.age>=t.duration){t.el.remove();this.toasts.splice(i,1);}}}
 renderHandbook(tab){
  const root=$('handbook-content');let cards=[];
  if(tab==='towers')for(const type of DATA.TOWER_ORDER){const d=DATA.TOWER_TYPES[type];cards.push({name:d.name,tag:d.role,icon:d.icon,color:d.color,desc:d.desc,lines:[d.place,`造价 ${d.cost} 算力 / 生命 ${d.hp}`,d.upgrade],stats:`Lv.2 生命 ×1.45 · 撤下返还 55% 算力`});}
  if(tab==='enemies')for(const [key,d] of Object.entries(DATA.ENEMY_TYPES)){if(key==='boss')continue;cards.push({name:d.name,tag:key.toUpperCase(),icon:'bug',color:d.color,desc:d.desc,lines:[`生命 ${d.hp} / 速度 ${d.speed}`,`阻挡容量 ${d.block} / 回收 ${d.reward} 算力`,d.flying?'无线层飞行':d.range?'远程攻塔':'地面单位'],stats:d.shield?`初始护盾 ${d.shield}`:'威胁会随波次获得生命增幅'});}
  if(tab==='enemies')for(const [i,b] of Object.entries(DATA.BOSSES))cards.push({name:b.name,tag:'BOSS / '+DATA.MAPS[i].name,icon:'bug',color:b.color,desc:b.ability,lines:[b.title,b.phase,`基础生命 ${b.hp}`],stats:'最终波登场 · 改道前会在战场上预警'});
  if(tab==='items')for(const [key,d] of Object.entries(DATA.ITEM_TYPES))cards.push({name:d.name,tag:d.resource==='intel'?'情报道具':'算力道具',icon:d.icon,color:d.color,desc:d.desc,lines:[`消耗 ${d.cost} ${d.resource==='intel'?'情报':'算力'}`,`冷却 ${d.cooldown} 秒`,`影响半径 ${d.range}`],stats:'投放范围与有效性在确认前可见'});
  if(tab==='systems')for(const s of DATA.HANDBOOK_SYSTEMS)cards.push({name:s.name,tag:s.tag,icon:s.icon,color:'#55d9ff',desc:s.desc,lines:s.lines,stats:'规则与战场实时逻辑一致'});
  root.innerHTML=cards.map(c=>`<article class="handbook-card" style="--tone:${c.color}"><div class="hc-head"><span class="hc-icon">${icon(c.icon)}</span><div><h3>${c.name}</h3><div class="tag">${c.tag}</div></div></div><p>${c.desc}</p><ul>${c.lines.map(l=>'<li>'+l+'</li>').join('')}</ul><div class="statsline">${c.stats}</div></article>`).join('');
 }
 /* ---------- results ---------- */
 endGame(win){this.gameOver=true;this.waveActive=false;this.audio.sfx(win?'win':'lose');$('report-kicker').textContent=win?'INCIDENT CLOSED // DEFENSE SUCCESS':'INCIDENT REPORT // CORE BREACHED';$('report-title').textContent=win?'防御成功':'中枢失守';$('report-desc').textContent=win?`${this.map.name} 的全部 ${this.map.waves} 波威胁已被击退。业务链路保持连通，中枢数据完整。`:`${this.map.name} 的中枢完整度归零。守护进程已生成事件报告，可重开本图重新布防。`;$('report-icon').innerHTML=`<use href="#i-${win?'shield':'warning'}"/>`;const s=this.stats;$('report-stats').innerHTML=`<div class="report-stat"><b>${s.kills}</b><span>清除威胁</span></div><div class="report-stat"><b>${s.leaks}</b><span>出口突破</span></div><div class="report-stat"><b>${s.routeChanges}</b><span>路由变更</span></div><div class="report-stat"><b>${Math.round(s.damage)}</b><span>造成伤害</span></div><div class="report-stat"><b>${s.deployed}</b><span>部署设备</span></div><div class="report-stat"><b>${fmtTime(this.time)}</b><span>防御时长</span></div>`;setTimeout(()=>$('report-modal').classList.remove('hidden'),450);}
 /* ---------- demos ---------- */
 startDemo(id,forExport=false){
  this.audio.init();this.resetState();this.mapIndex=id==='demo-1'?0:id==='demo-2'?1:2;this.map=DATA.buildMapRuntime(this.mapIndex);this.mode='game';this.routes=this.computeRoutes();this.demo={id,time:0,duration:id==='demo-1'?18:id==='demo-2'?20:20,events:{},cursor:null,forExport,allowOperations:true};this.audio.startMap(this.mapIndex);
  $('menu').classList.add('hidden');$('game').classList.remove('hidden');$('demo-bar').classList.remove('hidden');$('hud-map-name').textContent=this.map.name;$('hud-sector').textContent=this.map.sector+' // '+this.map.en;$('wave-total').textContent='/ '+this.map.waves;this.renderer.setDefault([0,.2,0],28,.56,.7);this.renderer.resetCamera();this.renderBuildList();this.renderItemDock();
  if(id==='demo-1')this.setupDemo1();if(id==='demo-2')this.setupDemo2();if(id==='demo-3')this.setupDemo3();this.log('实战演示开始 · '+id,'good');this.updateHUD();
 }
 setupDemo1(){
  this.wave=5;this.compute=420;this.intel=88;this.addTower('firewall',{edge:'a1|west'},true);this.addTower('firewall',{edge:'b1|south'},true);this.addTower('firewall',{edge:'dmz|n1'},true);this.addTower('interceptor',{platform:'p2',orientation:-Math.PI/4},true);this.addTower('sandbox',{platform:'p4',orientation:0},true);this.addTower('repair',{platform:'p6',orientation:0},true);this.towers[0].hp=220;this.demo.enemyScale=.78;
  for(let i=0;i<7;i++)this.spawnAt(i===5?'flood':'worm','A',.04+i*.055);
  for(let i=0;i<4;i++)this.spawnAt('trojan','B',.04+i*.06);
  this.demo.spawns=[{t:1,type:'flood',entry:'A'},{t:5,type:'worm',entry:'A'},{t:9,type:'ransom',entry:'B'},{t:12,type:'worm',entry:'A'}];
 }
 pointOnEnemyRoute(entry,t){const route=this.routes[entry];let total=0;for(let i=0;i<route.length-1;i++)total+=V.distance(this.map.nodes[route[i]].p,this.map.nodes[route[i+1]].p);let d=t*total;for(let i=0;i<route.length-1;i++){const a=this.map.nodes[route[i]].p,b=this.map.nodes[route[i+1]].p,l=V.distance(a,b);if(d<=l){const p=V.lerp(a,b,d/l);p[1]=.12;return p;}d-=l;}return[...this.map.nodes[entry].p];}
 spawnAt(type,entry,t,opts={}){const route=this.routes[entry];let total=0;for(let i=0;i<route.length-1;i++)total+=V.distance(this.map.nodes[route[i]].p,this.map.nodes[route[i+1]].p);let d=t*total,acc=0;for(let i=0;i<route.length-1;i++){const a=this.map.nodes[route[i]].p,b=this.map.nodes[route[i+1]].p,l=V.distance(a,b);if(d<=acc+l||i===route.length-2){const p=V.lerp(a,b,clamp((d-acc)/l,0,1));p[1]=type==='hotspot'?2.25:.12;return this.spawnEnemy(type,entry,{...opts,node:route[i],next:route[i+1],route,routeIndex:i,segT:clamp((d-acc)/l,0,1),pos:p});}acc+=l;}return this.spawnEnemy(type,entry,opts);}
 setupDemo2(){
  this.wave=8;this.compute=460;this.intel=92;this.map.nodes.hub.isolated=true;this.routes=this.computeRoutes();this.addTower('gate',{node:'hub'},true);this.addTower('firewall',{edge:'oldN|hub'},true);this.addTower('interceptor',{platform:'p3',orientation:Math.PI},true);this.addTower('sandbox',{platform:'p7',orientation:0},true);this.addTower('repair',{platform:'p8',orientation:0},true);this.towers[0].hp=150;this.towers[1].hp=220;this.demo.enemyScale=.68;
  for(let i=0;i<5;i++)this.spawnAt('worm','C',.15+i*.07);
  for(let i=0;i<4;i++)this.spawnAt('worm','B',.12+i*.08);
  const f1=this.spawnEnemy('flood','C',{node:'oldN',next:'hub',route:['oldN','hub'],routeIndex:0,segT:.82,pos:V.lerp(this.map.nodes.oldN.p,this.map.nodes.hub.p,.82)});if(f1)f1.pos[1]=.12;
  const f2=this.spawnEnemy('flood','B',{node:'oldS',next:'hub',route:['oldS','hub'],routeIndex:0,segT:.82,pos:V.lerp(this.map.nodes.oldS.p,this.map.nodes.hub.p,.82)});if(f2)f2.pos[1]=.12;
  for(let i=0;i<4;i++)this.spawnEnemy('hotspot','A');
  this.demo.spawns=[{t:1,type:'flood',entry:'C'},{t:4,type:'worm',entry:'B'},{t:5.5,type:'trojan',entry:'A'},{t:10,type:'worm',entry:'C'},{t:13,type:'flood',entry:'B'}];
 }
 setupDemo3(){
  this.wave=16;this.compute=520;this.intel=110;this.addTower('sandbox',{platform:'p2',orientation:0},true);this.addTower('repair',{platform:'p3',orientation:0},true);this.addTower('interceptor',{platform:'p4',orientation:Math.PI},true);this.addTower('firewall',{edge:'n1|n2'},true);this.addTower('firewall',{edge:'s1|s2'},true);this.addTower('firewall',{edge:'centerS|midS'},true);this.towers[1].hp=105;this.towers[0].encrypted=1.4;
  for(let i=0;i<6;i++)this.spawnAt(i===3?'trojan':'worm','A',.1+i*.07);
  for(let i=0;i<4;i++)this.spawnAt('flood','B',.12+i*.09);
  const b=this.spawnAt('boss','A',.12,{hp:1500,hidden:true});if(b)b.phase=1;this.demo.enemyScale=.9;
  this.demo.spawns=[{t:4,type:'trojan',entry:'C'},{t:11,type:'worm',entry:'A'}];
 }
 demoEvent(key,fn){if(!this.demo.events[key]){this.demo.events[key]=true;fn();}}
 updateDemo(dt){
  const d=this.demo;if(!d)return;d.time+=dt;for(const s of d.spawns)if(!s.done&&d.time>=s.t){s.done=true;this.spawnEnemy(s.type,s.entry);}
  if(d.id==='demo-1'){
   if(d.time>1&&d.time<3)this.subtitleAt('操作 01 / 路由改道','将网闸拖到西边界节点，预览 A 入口的新路线。');
   if(d.time>=3&&!d.events.drag){this.demoEvent('drag',()=>{this.beginDemoPlacement('gate','west');});}
   if(d.time>=4.4&&!d.events.preview){this.demoEvent('preview',()=>{this.placement=null;this.requestIsolation('west','gate');});}
   if(d.time>=6.3&&!d.events.confirm){this.demoEvent('confirm',()=>this.confirmPreview());}
   if(d.time>6.5&&d.time<11)this.subtitleAt('路由收敛 / A 入口改道','办公网段敌人掉头，DMZ 互联压力上升；防火墙与拦截器开始交叉覆盖。');
   if(d.time>11&&d.time<15.5)this.subtitleAt('交战反馈 / 设备受损','洪泛团冲击节点，守方造成有效杀伤；修复进程维持关键设备。');
  }
  if(d.id==='demo-2'){
   if(d.time>1&&d.time<3.4)this.subtitleAt('操作 02 / 旁路直通','洪泛团正在冲击旧专线汇聚节点上的网闸。');
   if(d.time>=3.4&&!d.events.break){this.demoEvent('break',()=>{const t=this.towers.find(t=>t.type==='gate');if(t)this.damageTower(t,9999);this.toast('网闸被冲毁 · C、B 路线恢复','bad');});}
   if(d.time>3.6&&d.time<7)this.subtitleAt('关键事件 / 隔离解除','节点旁路直通，C、B 流量改回原数据中心；A 入口同时承压。');
   if(d.time>=7&&!d.events.item){this.demoEvent('item',()=>this.beginDemoItem('downgrade'));}
   if(d.time>7.2&&d.time<10.5)this.subtitleAt('操作 02 / 协议降级','将协议降级投向 A 入口链路，预览旧协议对通行速度与路线的影响。');
   if(d.time>=8.6&&!d.events.preview){this.demoEvent('preview',()=>{this.itemTargeting=null;const routes=this.computeRoutes({downgradeEdges:new Set(['acore|apub','apub|oldN'])});this.previewAction={source:'downgrade',cost:15,resource:'intel',routes,item:{pos:[-4.3,0,0],edges:['acore|apub','apub|oldN']}};this.previewRoutes=routes;this.showItemPreview();});}
   if(d.time>=10.2&&!d.events.confirm){this.demoEvent('confirm',()=>this.confirmItemPreview());}
   if(d.time>10.5&&d.time<15.5)this.subtitleAt('协议降级 / 战场减压','旧协议拖慢地面流量并显形木马，拦截器与沙箱获得反应窗口。');
  }
  if(d.id==='demo-3'){
   if(d.time>.3&&d.time<1.4)this.subtitleAt('阶段 01 / 潜伏','蛰影伪装成封装流量，加密中的沙箱暂时无法完成检测。');
   if(d.time>=1.4&&!d.events.reveal){this.demoEvent('reveal',()=>{const b=this.enemies.find(e=>e.type==='boss'&&!e.dead);if(b){b.hidden=false;b.revealed=true;this.effect('ring',b.pos,'#a78bfa',2.4,1.6);this.log('沙箱检测完成：蛰影显形','good');}});}
   if(d.time>1.45&&d.time<2.1)this.subtitleAt('检测完成 / 蛰影现身','沙箱解除加密并识别真实协议，远程火力获得攻击窗口。');
   if(d.time>=2.1&&!d.events.privilege){this.demoEvent('privilege',()=>{const b=this.enemies.find(e=>e.type==='boss'&&!e.dead);if(b)b.hp=b.maxHp*.68;});}
   if(d.time>2.1&&d.time<2.8)this.subtitleAt('阶段 02 / 提权','蛰影强化护甲并释放木马，火力网开始承受复合威胁。');
   if(d.time>=1.6&&!d.events.warn){this.demoEvent('warn',()=>{const e=this.map.edges.find(e=>e.key==='n2|n3');this.effect('warning',this.edgeMidpoint(e),'#ff626d',2.2,2.2);});}
   if(d.time>=2.8&&!d.events.lock){this.demoEvent('lock',()=>{const b=this.enemies.find(e=>e.type==='boss'&&!e.dead);if(b){b.phase=3;b.hp=b.maxHp*.38;b.armor=.28;}const edge=this.map.edges.find(e=>e.key==='n2|n3');const routes=this.computeRoutes({blockedEdge:'n2|n3'});if(edge&&routes){edge.blackhole=10;this.routes=routes;this.repathEnemies();for(const entry of Object.keys(routes))this.routePulse[entry]=2.4;this.effect('ring',this.edgeMidpoint(edge),'#ff626d',2.4,1.8);this.log('蛰影进入破坏阶段：运维环北段被锁死','bad');this.audio.sfx('boss');}else this.log('Boss 改道被安全策略拒绝','warn');});}
   if(d.time>2.85&&d.time<6.5)this.subtitleAt('阶段 03 / 破坏与路由收敛','运维环北段锁死，A 入口绕行工控总线，南北通道压力重新分配。');
   if(d.time>=6.8&&!d.events.select){this.demoEvent('select',()=>{this.selectedTower=this.towers.find(t=>t.type==='repair').id;this.renderSelection();});}
   if(d.time>=8.2&&!d.events.skill){this.demoEvent('skill',()=>{const t=this.towers.find(t=>t.type==='repair');this.useSkill(t);});}
   if(d.time>8.5&&d.time<13.5)this.subtitleAt('冗余切换 / 防线维持','修复进程为附近设备提供护盾并解除加密，拦截器重新开火。');
   if(d.time>13.5&&d.time<17)this.subtitleAt('威胁反扑 / 双核心牵制','洪泛团持续冲击节点，守方击退部分入侵并承受局部设备损伤。');
  }
  if(d.time>16.8&&d.id!=='demo-3')this.subtitleAt('演示收尾 / 守护进程在线','改道、交战与设备状态均由实时战斗逻辑驱动。');
  this.updateDemoCamera(d.time);this.updateDemoCursor(d.time);
  const bar=$('demo-progress');if(bar)bar.style.width=clamp(d.time/d.duration*100,0,100)+'%';
  if(d.time>=d.duration){$('demo-cursor').style.display='none';if(!d.finished){d.finished=true;this.demoPaused=true;this.subtitleAt('演示结束 / INCIDENT CLOSED','实时战斗已冻结。可点击退出返回关卡选择，或重播其他实战演示。');const label=$('demo-bar')?.querySelector('span');if(label)label.textContent='演示完成';}}
 }
 beginDemoPlacement(type,nodeId){const n=this.map.nodes[nodeId];this.placement={type,node:nodeId,pos:[...n.p],valid:true,orientation:0};this.updateBuildSelection();}
 beginDemoItem(type){const pos=type==='downgrade'?[-4.3,.4,0]:[0,0,0];this.itemTargeting={type,pos,valid:true,edges:type==='downgrade'?['acore|apub','apub|oldN']:[]};}
 subtitleAt(kicker,text){$('subtitle-kicker').textContent=kicker;$('subtitle-text').textContent=text;$('subtitles').style.opacity='1';}
 cameraKeys(keys,t){if(t<=keys[0].t)return keys[0];for(let i=0;i<keys.length-1;i++){if(t<=keys[i+1].t){const a=keys[i],b=keys[i+1],f=(t-a.t)/(b.t-a.t),f2=f*f*(3-2*f);return{target:V.lerp(a.target,b.target,f2),distance:lerp(a.distance,b.distance,f2),yaw:lerp(a.yaw,b.yaw,f2),pitch:lerp(a.pitch,b.pitch,f2)};}}return keys[keys.length-1];}
 updateDemoCamera(t){let keys;if(this.demo.id==='demo-1')keys=[{t:0,target:[0,.2,0],distance:27,yaw:.56,pitch:.7},{t:6,target:[0,.2,0],distance:27,yaw:.56,pitch:.7},{t:9,target:[-2,.3,0],distance:17,yaw:.7,pitch:.62},{t:13,target:[1,.3,0],distance:18,yaw:.45,pitch:.65},{t:18,target:[0,.2,0],distance:27,yaw:.56,pitch:.7}];
  else if(this.demo.id==='demo-2')keys=[{t:0,target:[0,.2,0],distance:28,yaw:.56,pitch:.7},{t:3,target:[-1,.3,0],distance:18,yaw:.6,pitch:.62},{t:7,target:[-2,.3,0],distance:17,yaw:.8,pitch:.6},{t:11,target:[1,.3,0],distance:19,yaw:.45,pitch:.66},{t:15,target:[2,.3,0],distance:18,yaw:.35,pitch:.64},{t:20,target:[0,.2,0],distance:28,yaw:.56,pitch:.7}];
  else keys=[{t:0,target:[0,.2,0],distance:28,yaw:.56,pitch:.7},{t:2,target:[-2,.4,-2],distance:18,yaw:.65,pitch:.62},{t:6,target:[0,.4,-2],distance:18,yaw:.55,pitch:.62},{t:9,target:[-2,.5,2],distance:15,yaw:.8,pitch:.58},{t:13,target:[0,.4,0],distance:20,yaw:.5,pitch:.66},{t:17,target:[1,.3,-1],distance:18,yaw:.4,pitch:.62},{t:20,target:[0,.2,0],distance:28,yaw:.56,pitch:.7}];
  const c=this.cameraKeys(keys,t);if(t>3&&t<this.demo.duration-3){const live=this.enemies.filter(e=>!e.dead);if(live.length){const center=[0,0,0];for(const e of live){center[0]+=e.pos[0];center[2]+=e.pos[2];}center[0]/=live.length;center[2]/=live.length;c.target=V.lerp(c.target,[center[0],.35,center[2]],.22);}}const cam=this.renderer.camera;cam.target=[...c.target];cam.distance=c.distance;cam.yaw=c.yaw;cam.pitch=c.pitch;this.renderer.updateMatrices();
 }
 setCursor(x,y,click=false){const c=$('demo-cursor');c.style.display='block';c.style.left=x+'px';c.style.top=y+'px';c.classList.toggle('click',click);}
 moveCursor(a,b,t){this.setCursor(lerp(a[0],b[0],t),lerp(a[1],b[1],t));}
 updateDemoCursor(t){
  const w=innerWidth,h=innerHeight,id=this.demo.id;if(t<1.2||t>16.5){$('demo-cursor').style.display='none';return;}
  if(id==='demo-1'){
   const card=document.querySelector('.build-card[data-type="gate"]')?.getBoundingClientRect(),node=this.renderer.project(this.map.nodes.west.p),confirm=$('preview-confirm')?.getBoundingClientRect();if(!card||!node)return;const a=[card.x+card.width/2,card.y+card.height/2],b=[node.x,node.y];
   if(t<2.8)this.moveCursor([w*.82,h*.72],a,(t-1.2)/1.6);else if(t<3.15)this.setCursor(a[0],a[1],true);else if(t<4.35)this.moveCursor(a,b,(t-3.15)/1.2);else if(t<4.7)this.setCursor(b[0],b[1],true);else if(confirm&&t<5.9)this.moveCursor(b,[confirm.x+confirm.width/2,confirm.y+confirm.height/2],(t-4.7)/1.2);else if(confirm)this.setCursor(confirm.x+confirm.width/2,confirm.y+confirm.height/2,t<6.3);else this.setCursor(b[0],b[1]);
  }else if(id==='demo-2'){
   const card=document.querySelector('.item-card[data-item="downgrade"]')?.getBoundingClientRect(),target=this.renderer.project([-4.3,.4,0]),confirm=$('preview-confirm')?.getBoundingClientRect();if(!card||!target)return;const a=[card.x+card.width/2,card.y+card.height/2],b=[target.x,target.y];if(t<2.5)this.moveCursor([w*.8,h*.7],a,(t-1.2)/1.3);else if(t<6.6)this.setCursor(a[0],a[1],false);else if(t<6.9)this.setCursor(a[0],a[1],true);else if(t<8.4)this.moveCursor(a,b,(t-6.9)/1.5);else if(t<8.7)this.setCursor(b[0],b[1],true);else if(confirm&&t<9.9)this.moveCursor(b,[confirm.x+confirm.width/2,confirm.y+confirm.height/2],(t-8.7)/1.2);else if(confirm)this.setCursor(confirm.x+confirm.width/2,confirm.y+confirm.height/2,t<10.2);else this.setCursor(b[0],b[1]);
  }else{
   const repair=this.towers.find(t=>t.type==='repair'),p=repair?this.renderer.project([repair.pos[0],repair.pos[1]+.6,repair.pos[2]]):null,skill=$('sel-skill')?.getBoundingClientRect();if(!p)return;const a=[p.x,p.y];if(t<2.7)this.moveCursor([w*.8,h*.72],a,(t-1.2)/1.5);else if(t<6.5)this.setCursor(a[0],a[1],false);else if(t<6.8)this.setCursor(a[0],a[1],true);else if(skill&&t<7.9)this.moveCursor(a,[skill.x+skill.width/2,skill.y+skill.height/2],(t-6.8)/1.1);else if(skill)this.setCursor(skill.x+skill.width/2,skill.y+skill.height/2,t<8.2);else this.setCursor(a[0],a[1]);
  }
 }
 resizeDemoCursor(){}
 /* ---------- deterministic video export ---------- */
 bindExport(){
  global.videoExport={runs:['demo-1','demo-2','demo-3'],begin:async(runId,opts={})=>{if(!global.videoExport.runs.includes(runId))throw new Error('Unknown run '+runId);this.exportMode=true;document.body.classList.add('exporting');this.audio.silent=true;this.audio.stopMap();this.exportFPS=opts.fps||30;this.exportLast=0;this.startDemo(runId,true);this.render();const frames=Math.round(this.demo.duration*this.exportFPS);return{frames};},frame:async i=>{if(!this.exportMode||!this.demo)throw new Error('Export not started');const target=i/this.exportFPS;let guard=0;while(this.time<target-1e-7&&guard++<20000){const step=Math.min(1/60,target-this.time);this.update(step);}this.updateHUD();this.render();this.exportLast=i;},end:()=>{this.exportMode=false;document.body.classList.remove('exporting');this.audio.silent=false;this.returnToMenu();}};
 }
}
function routeLength(route){let l=0;for(let i=0;i<route.length-1;i++)l+=V.distance(route[i],route[i+1]);return l;}
global.game=new Game();
})(window);
