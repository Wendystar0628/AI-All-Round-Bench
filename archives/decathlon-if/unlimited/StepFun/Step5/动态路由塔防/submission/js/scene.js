(function(global){
'use strict';
const C={bg:'#050b16',panel:'#0b1a2b',edge:'#28455d',cyan:'#55d9ff',green:'#72e7bd',orange:'#ffbe70',red:'#ff626d',violet:'#a78bfa'};
function edgeKey(a,b){return a<b?a+'|'+b:b+'|'+a;}
function routeLength(map,route){let l=0;for(let i=0;i<route.length-1;i++)l+=V.distance(map.nodes[route[i]].p,map.nodes[route[i+1]].p);return l;}
function pointOnRoute(map,route,t){let total=routeLength(map,route),d=((t%1)+1)%1*total;for(let i=0;i<route.length-1;i++){const a=map.nodes[route[i]].p,b=map.nodes[route[i+1]].p,l=V.distance(a,b);if(d<=l){const p=V.lerp(a,b,d/l);p[1]=.58;return p;}d-=l;}const p=[...map.nodes[route[route.length-1]].p];p[1]=.58;return p;}
class Scene{
 constructor(renderer){this.r=renderer;this.labels=new Map();this.labelRoot=document.getElementById('labels');this.menuTime=0;}
 render(game,time,menu=false){
  const r=this.r;r.begin(time);
  this.drawBackdrop(game,time,menu);
  if(!menu&&game.map){this.drawTerrain(game,time);this.drawRoutes(game,time);this.drawNodes(game,time);this.drawPlatforms(game,time);this.drawObstacles(game,time);this.drawTowers(game,time);this.drawEnemies(game,time);this.drawProjectiles(game,time);this.drawEffects(game,time);this.drawTargeting(game,time);}
  r.end();this.updateLabels(game,time,menu);
 }
 drawBackdrop(game,time,menu){
  const r=this.r,mapIndex=menu?0:(game.map?game.map.id:0);
  r.fog=[.018,.05,.095];
  // Deep protocol layers.
  for(let k=0;k<3;k++){const y=-2.4-k*1.25;r.box([0,y,0],[46,.05,32],'#0a2238',{alpha:.10+k*.025,shadow:false,emissive:.15});for(let x=-22;x<=22;x+=2)r.segment([x,y+.03,-16],[x,y+.03,16],.018,'#2b6484',{alpha:.12,shadow:false,emissive:.4});for(let z=-16;z<=16;z+=2)r.segment([-22,y+.03,z],[22,y+.03,z],.018,'#2b6484',{alpha:.12,shadow:false,emissive:.4});}
  // Distant network clusters.
  const rand=seeded(74+mapIndex*17);
  for(let i=0;i<26;i++){const x=(rand()-.5)*52,z=-12-rand()*22,y=-1+rand()*5,s=.25+rand()*.7;const col=i%5===0?'#d95926':i%3===0?'#199e70':'#3987e5';r.box([x,y,z],[s,s,s],col,{alpha:.22+rand()*.25,emissive:.8,shadow:false});if(i%2===0)r.segment([x,y,z],[x+(rand()-.5)*7,y+(rand()-.5)*2,z+(rand()-.5)*4],.025,col,{alpha:.16,emissive:.6,shadow:false});}
  // Drifting data motes.
  for(let i=0;i<38;i++){const x=((i*7.31+time*(.25+i%3*.1))%38)-19,z=-15+((i*11.17)%28),y=-1.4+((i*3.7)%7);r.sphere([x,y,z],[.055,.055,.055],i%6===0?'#ffbe70':'#55d9ff',{alpha:.35,emissive:1.4,shadow:false});}
 }
 drawTerrain(game,time){
  const r=this.r,map=game.map,idx=map.id;
  if(idx===2){
   r.box([-6.2,-.62,0],[11.2,.75,14.6],'#111c28');r.box([6.2,-.62,0],[11.2,.75,14.6],'#111c28');
   r.box([-6.2,-1.08,0],[10.6,.28,14],'#07111d');r.box([6.2,-1.08,0],[10.6,.28,14],'#07111d');
   r.box([0,-1.6,0],[1.1,.15,14.2],'#2a1118',{emissive:.25});
   for(let z=-6;z<=6;z+=1.2)r.box([0,-1.45,z],[.8,.05,.08],'#d95926',{emissive:.8,alpha:.45,shadow:false});
  }else{
   const w=idx===1?24:23,d=idx===1?15:14.5;r.box([0,-.62,0],[w,.75,d],idx===1?'#0c2227':'#101d30');r.box([0,-1.08,0],[w-.7,.28,d-.6],'#07111d');
  }
  const w=idx===2?22.5:23,d=idx===1?14.5:14;
  // Fine grid and edge illumination.
  for(let x=-11;x<=11;x+=1){if(idx===2&&Math.abs(x)<.8)continue;r.segment([x,.01,-d/2],[x,.01,d/2],.014,'#31536d',{alpha:.28,shadow:false,emissive:.25});}
  for(let z=-7;z<=7;z+=1)r.segment([-w/2,.01,z],[w/2,.01,z],.014,'#31536d',{alpha:.25,shadow:false,emissive:.25});
  const accent=idx===0?'#3987e5':idx===1?'#199e70':'#d95926';
  r.segment([-w/2,-.18,-d/2],[w/2,-.18,-d/2],.055,accent,{emissive:1.1,alpha:.8,shadow:false});
  r.segment([-w/2,-.18,d/2],[w/2,-.18,d/2],.055,accent,{emissive:1.1,alpha:.8,shadow:false});
  // Environmental structures.
  if(idx===0)this.enterpriseProps(time);else if(idx===1)this.backboneProps(time);else this.industrialProps(time);
 }
 enterpriseProps(time){
  const r=this.r;
  const blocks=[[-9,-6,1.5,1.3,1.4],[-7.5,-6.2,1.1,2.1,1.2],[8.7,-5.8,1.4,1.7,1.3],[9,5.8,1.6,1.2,1.4],[-9,6,1.5,1.1,1.3]];
  blocks.forEach((b,i)=>{const [x,z,sx,sy,sz]=b;r.box([x,sy/2-.05,z],[sx,sy,sz],'#152b42');r.box([x,sy+.02,z],[sx*.82,.08,sz*.82],'#244967',{emissive:.18});for(let k=0;k<3;k++)r.box([x-sx*.3+k*sx*.3,sy*.58,z+sz*.51],[sx*.16,.08,.02],k===1?'#ffbe70':'#55d9ff',{emissive:1.2,shadow:false});});
  for(let i=0;i<4;i++){const x=-8.5+i*1.05;r.box([x,.55,6.4],[.72,1.1,.65],'#13273c');for(let j=0;j<4;j++)r.box([x,.25+j*.22,6.73],[.42,.035,.02],j===3?'#72e7bd':'#3987e5',{emissive:.9,shadow:false});}
  r.cyl([-1.2,.35,-6.5],[.8,.7,.8],'#1a3550');r.torus([-1.2,.75,-6.5],[1.15,.4,1.15],'#55d9ff',{emissive:.8,alpha:.7,shadow:false,rot:[0,time*.2,0]});
 }
 backboneProps(time){
  const r=this.r;
  // Twin data center towers.
  for(const [x,z,col] of [[9,-4.8,'#199e70'],[9,4.8,'#3987e5']]){r.box([x,1.25,z],[1.5,2.5,1.5],'#102b31');r.box([x,2.55,z],[1.2,.18,1.2],col,{emissive:.45});for(let j=0;j<6;j++)r.box([x,.35+j*.34,z+.76],[1,.04,.02],j%2?'#55d9ff':col,{emissive:1,shadow:false});r.cyl([x,3,z],[.12,.7,.12],col,{emissive:.8});}
  // Public streams match the impassable stream obstacles on both flanks.
  for(const z of[-5.2,5.2])for(let i=0;i<9;i++){const x=-5+i*1.25;r.box([x,.08,z],[.8,.05,1.15],'#d95926',{alpha:.10,emissive:.4,shadow:false});r.segment([x,.13,z-.55],[x+.7,.13,z+.55],.035,'#ff9b62',{alpha:.45,emissive:1,shadow:false});}
  // Fiber arches.
  for(let i=0;i<5;i++){const x=-4+i*2.1;r.torus([x,.3,-6.5],[1.5,1.5,1.5],'#199e70',{alpha:.35,emissive:.7,shadow:false,rot:[Math.PI/2,0,0]});}
  for(let i=0;i<4;i++)r.box([-8+i*1.2,.45,6.5],[.8,.9,.7],'#12313a');
 }
 industrialProps(time){
  const r=this.r;
  // Pipe racks and control cabinets.
  for(const side of[-1,1]){for(let i=0;i<4;i++){const x=-8+i*1.25,z=side*6.4;r.cyl([x,.42,z],[.24,.84,.24],'#4a342b');r.torus([x,.72,z],[.55,.3,.55],'#d95926',{emissive:.3,alpha:.65,shadow:false,rot:[Math.PI/2,0,0]});}}
  for(const [x,z] of [[7.8,-5.8],[7.8,5.8],[-8.8,0]]){r.box([x,.9,z],[.9,1.8,.9],'#2b2425');r.box([x,1.84,z],[.7,.08,.7],'#ffbe70',{emissive:.35});r.box([x,1.1,z+.46],[.45,.28,.02],'#d95926',{emissive:1,shadow:false});}
  // Airgap energy curtain.
  for(let i=0;i<7;i++){const z=-2.7+i*.9;r.box([0,.35,z],[3.7,.03,.025],'#ff626d',{alpha:.22,emissive:1,shadow:false});}
  r.box([0,.1,0],[3.9,.08,3],'#270d18',{alpha:.55,emissive:.3,shadow:false});
 }
 drawRoutes(game,time){
  const r=this.r,map=game.map;
  // Road bed and temporary protocol states.
  for(const e of map.edges){const a=map.nodes[e.a].p,b=map.nodes[e.b].p,aa=[a[0],.12,a[2]],bb=[b[0],.12,b[2]];r.segment(aa,bb,e.old?.58:.5,e.old?'#3b2d28':'#142b40',{height:.12,shadow:false});r.segment([aa[0],.2,aa[2]],[bb[0],.2,bb[2]],.035,e.old?'#a87543':'#3c6682',{height:.025,emissive:e.old?.35:.15,alpha:.8,shadow:false});if(e.old){for(let k=.15;k<1;k+=.22){const p=V.lerp(aa,bb,k);r.box(p,[.16,.025,.07],'#e0a45f',{emissive:.7,alpha:.65,shadow:false,rot:[0,Math.atan2(-(bb[2]-aa[2]),bb[0]-aa[0]),0]});}}
   if(e.downgrade>0){const n=Math.ceil(V.distance(aa,bb)/.38);for(let k=0;k<n;k+=2){const p=V.lerp(aa,bb,k/n),q=V.lerp(aa,bb,Math.min(1,(k+1)/n));p[1]=q[1]=.27;r.segment(p,q,.085,'#b69cff',{height:.035,emissive:1.1,alpha:.8,shadow:false});}const m=V.lerp(aa,bb,.5);r.torus([m[0],.32,m[2]],[.55,.16,.55],'#b69cff',{emissive:1,alpha:.5,shadow:false,rot:[0,time,0]});}
   if(e.blackhole>0){r.segment([aa[0],.17,aa[2]],[bb[0],.17,bb[2]],.82,'#090313',{height:.08,alpha:.92,shadow:false});r.segment([aa[0],.23,aa[2]],[bb[0],.23,bb[2]],.06,'#b47bff',{height:.03,emissive:1.2,alpha:.8,shadow:false});const m=V.lerp(aa,bb,.5);for(let i=0;i<3;i++){const t=(time*.45+i/3)%1,p=V.lerp(aa,bb,t);r.octa([p[0],.38+Math.sin(time*4+i)*.08,p[2]],[.16,.24,.16],'#d8b4fe',{emissive:1.3,alpha:.7,shadow:false,rot:[time*2,i,time]});}r.torus([m[0],.3,m[2]],[1.05,.18,1.05],'#ff626d',{emissive:1.1,alpha:.6,shadow:false,rot:[0,-time*1.4,0]});}
  }
  const drawSet=(routes,preview)=>{let ri=0;for(const [entry,route] of Object.entries(routes||{})){if(!route||route.length<2)continue;const col=DATA.ENTRY_COLORS[entry]||C.cyan,pulse=game.routePulse?.[entry]||0;for(let i=0;i<route.length-1;i++){const a=map.nodes[route[i]].p,b=map.nodes[route[i+1]].p;if(!a||!b)continue;const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1,ox=-dz/len*(ri-1)*.11,oz=dx/len*(ri-1)*.11;const aa=[a[0]+ox,.29,a[2]+oz],bb=[b[0]+ox,.29,b[2]+oz];if(preview){const n=Math.ceil(len/.45);for(let k=0;k<n;k+=2){const p=V.lerp(aa,bb,k/n),q=V.lerp(aa,bb,Math.min(1,(k+1)/n));r.segment(p,q,.075,col,{height:.035,emissive:1.1,alpha:.85,shadow:false});}}else{r.segment(aa,bb,.065+(pulse>0?.035:0),col,{height:.035,emissive:.95+(pulse>0?.7:0),alpha:.82,shadow:false});r.segment([aa[0],.34,aa[2]],[bb[0],.34,bb[2]],.18,col,{height:.02,emissive:.8,alpha:.12,shadow:false,additive:true});for(let d=1.1;d<len-.3;d+=1.65){const c=V.lerp(aa,bb,d/len),dir=[dx/len,0,dz/len],side=[-dir[2],0,dir[0]],tip=[c[0]+dir[0]*.16,.37,c[2]+dir[2]*.16],left=[c[0]-dir[0]*.1+side[0]*.11,.37,c[2]-dir[2]*.1+side[2]*.11],right=[c[0]-dir[0]*.1-side[0]*.11,.37,c[2]-dir[2]*.1-side[2]*.11];r.segment(left,tip,.028,col,{height:.025,emissive:1,alpha:.72,shadow:false});r.segment(right,tip,.028,col,{height:.025,emissive:1,alpha:.72,shadow:false});}}}
   const p=pointOnRoute(map,route,time*.11+ri*.27);r.sphere(p,[.13,.13,.13],col,{emissive:1.5,alpha:.9,shadow:false});r.box([p[0],.42,p[2]],[.08,.18,.08],col,{emissive:1.2,alpha:.65,shadow:false});ri++;}};
  drawSet(game.routes,false);if(game.previewRoutes)drawSet(game.previewRoutes,true);
 }
 drawNodes(game,time){
  const r=this.r,map=game.map;
  for(const n of Object.values(map.nodes)){
   if(n.type==='entry'){this.drawPortal(n,time,DATA.ENTRY_COLORS[n.entry],false);continue;}if(n.type==='exit'){this.drawPortal(n,time,'#72e7bd',true);continue;}
   const p=n.p,sel=game.selectedNode===n.id,hover=game.hoverNode===n.id,isolated=n.isolated||n.lock>0||n.blackhole>0;
   r.cyl([p[0],.18,p[2]],[.92,.3,.92],'#13283d');r.cyl([p[0],.37,p[2]],[.66,.16,.66],isolated?'#4a2430':'#20425a');
   r.torus([p[0],.47,p[2]],[isolated?1.0:.84,.28,.84],isolated?'#ff626d':sel||hover?'#8cecff':'#3d7896',{emissive:isolated?1.1:.45,alpha:isolated?.8:.65,shadow:false});
   if(isolated){const pulse=.5+Math.sin(time*4)*.5;r.cyl([p[0],.85,p[2]],[1.0,1.5,1.0],'#ff626d',{alpha:.07+pulse*.04,emissive:.8,shadow:false});r.torus([p[0],.9+Math.sin(time*2)*.12,p[2]],[1.25,.25,1.25],'#ff8a93',{emissive:1.1,alpha:.5,shadow:false,rot:[0,time*.8,0]});}
   if(n.bypassLock>0){r.torus([p[0],.52,p[2]],[1.12,.2,1.12],'#ffbe70',{emissive:.8,alpha:.6,shadow:false,rot:[0,-time,0]});}
   if(n.isolator){r.box([p[0],.72,p[2]],[.48,.5,.48],'#ffbe70',{emissive:.35});r.torus([p[0],.75,p[2]],[.75,.25,.75],'#ffbe70',{emissive:1,alpha:.6,shadow:false,rot:[0,time,0]});}
   if(sel||hover)r.torus([p[0],.5,p[2]],[1.3,.18,1.3],'#8cecff',{emissive:1.2,alpha:.8,shadow:false,rot:[0,-time*.7,0]});
  }
 }
 drawPortal(n,time,col,exit){
  const r=this.r,p=n.p;
  if(!exit){r.box([p[0],.75,p[2]-.62],[.18,1.5,.18],col,{emissive:.5});r.box([p[0],.75,p[2]+.62],[.18,1.5,.18],col,{emissive:.5});r.box([p[0],1.5,p[2]],[.18,.18,1.42],col,{emissive:.7});r.box([p[0],.75,p[2]],[.08,1.25,1.05],col,{alpha:.12,emissive:1,shadow:false});}
  else{r.cyl([p[0],.65,p[2]],[1.15,1.3,1.15],'#123c3b');r.cyl([p[0],1.35,p[2]],[.72,.55,.72],'#1b5c58');r.octa([p[0],2.05+Math.sin(time*1.8)*.08,p[2]],[.75,.95,.75],'#72e7bd',{emissive:.9,rot:[0,time*.5,0]});r.torus([p[0],1.55,p[2]],[1.5,.25,1.5],'#72e7bd',{emissive:1,alpha:.55,shadow:false,rot:[0,-time*.4,0]});}
 }
 drawPlatforms(game,time){
  const r=this.r;
  for(const p of game.map.platforms){const sel=game.selectedPlatform===p.id;r.box([p.p[0],.42,p.p[2]],[1.45,.55,1.45],'#142b40');r.box([p.p[0],.72,p.p[2]],[1.25,.08,1.25],sel?'#24566d':'#1b3a51');const col=sel?'#8cecff':'#4c86a3';for(const s of[-1,1]){r.box([p.p[0]+s*.58,.78,p.p[2]],[.08,.04,.28],col,{emissive:.6,shadow:false});r.box([p.p[0],.78,p.p[2]+s*.58],[.28,.04,.08],col,{emissive:.6,shadow:false});}if(!p.tower){r.box([p.p[0],.79,p.p[2]],[.32,.035,.06],'#6ea3ba',{alpha:.6,shadow:false});r.box([p.p[0],.79,p.p[2]],[.06,.035,.32],'#6ea3ba',{alpha:.6,shadow:false});}}
 }
 drawObstacles(game,time){
  const r=this.r;
  for(const o of game.map.obstacles){const [x,y,z]=o.p,[sx,sy,sz]=o.s;if(o.kind==='airgap'){r.box([x,-.15,z],[sx,.45,sz],'#160d18',{emissive:.2});for(let i=0;i<5;i++)r.box([x,.12+i*.12,z],[sx*.92,.02,sz*.92],'#ff626d',{alpha:.12,emissive:.8,shadow:false});continue;}r.box([x,sy/2,z],[sx,sy,sz],o.kind==='plant'?'#332823':'#14283c');r.box([x,sy+.03,z],[sx*.85,.08,sz*.85],o.kind==='plant'?'#6b4330':'#274b66',{emissive:.15});const col=o.kind==='stream'?'#d95926':o.kind==='plant'?'#ffbe70':'#55d9ff';for(let i=0;i<3;i++)r.box([x-sx*.28+i*sx*.28,sy*.65,z+sz*.51],[sx*.12,.06,.02],col,{emissive:1,shadow:false});}
 }
 drawTowers(game,time){
  const r=this.r;
  for(const t of game.towers){if(t.dead)continue;const p=t.pos,col=DATA.TOWER_TYPES[t.type].color,enc=t.encrypted>0,flash=t.flash>0;const base=enc?'#5b3a72':flash?'#dff8ff':col;const recoil=t.recoil||0;const build=clamp(t.buildAge===undefined?1:t.buildAge,0,1),bs=.22+.78*(1-Math.pow(1-build,3)),pulse=1+Math.sin(clamp(t.upgradePulse||0,0,.8)/.8*Math.PI)*.08;r.setGroup([p[0],.18,p[2]],[bs*pulse,bs*pulse,bs*pulse],.35+.65*build);
   if(t.type==='firewall'){
    r.box([p[0],p[1]+.18,p[2]],[1.0,.22,.68],'#18364b');r.box([p[0],p[1]+.55,p[2]],[.82,.62,.34],base,{emissive:.25+recoil*.8});r.box([p[0],p[1]+.58,p[2]+.19],[.54,.28,.04],'#9cefff',{emissive:1.1,shadow:false});for(const s of[-1,1])r.box([p[0]+s*.48,p[1]+.42,p[2]],[.12,.72,.52],'#2e6782',{emissive:.2});if(t.level>1){for(const s of[-1,1])r.box([p[0]+s*.62,p[1]+.65,p[2]],[.18,.9,.18],base,{emissive:.5,rot:[0,0,s*.18]});}
   }else if(t.type==='honeypot'){
    r.cyl([p[0],p[1]+.12,p[2]],[.72,.22,.72],'#42263d');r.octa([p[0],p[1]+.65,p[2]],[.62,.82,.62],base,{emissive:.55,rot:[0,time*.8,0]});r.torus([p[0],p[1]+.55,p[2]],[1.0,.22,1.0],base,{emissive:.8,alpha:.65,shadow:false,rot:[0,-time,0]});if(t.level>1&&t.branch==='resonance'){r.torus([p[0],p[1]+.7,p[2]],[1.45,.18,1.45],base,{emissive:1,alpha:.4,shadow:false,rot:[0,time*.6,0]});}if(t.level>1&&t.branch==='net'){for(let i=0;i<4;i++){const a=i*Math.PI/2+time*.3;r.cone([p[0]+Math.cos(a)*.55,p[1]+.55,p[2]+Math.sin(a)*.55],[.12,.5,.12],base,{emissive:.6,rot:[Math.PI/2,0,-a]});}}
   }else if(t.type==='gate'){
    r.box([p[0],p[1]+.12,p[2]],[.95,.2,.95],'#3c2d21');for(const s of[-1,1])r.box([p[0]+s*.36,p[1]+.58,p[2]],[.16,.9,.24],base,{emissive:.35});r.box([p[0],p[1]+1.02,p[2]],[.88,.16,.24],base,{emissive:.45});r.box([p[0],p[1]+.55,p[2]],[.38,.42,.12],'#ffd89b',{emissive:.9});if(t.level>1)r.torus([p[0],p[1]+.6,p[2]],[1.15,.2,1.15],base,{emissive:.8,alpha:.5,shadow:false,rot:[0,time,0]});
   }else if(t.type==='interceptor'){
    r.cyl([p[0],p[1]+.12,p[2]],[.8,.24,.8],'#18364b');r.cyl([p[0],p[1]+.38,p[2]],[.5,.36,.5],'#2e6179');const a=t.orientation||0,dir=[Math.sin(a),0,Math.cos(a)],head=[p[0]-dir[0]*recoil*.18,p[1]+.68,p[2]-dir[2]*recoil*.18];r.box(head,[.62,.34,.62],base,{emissive:.3,rot:[0,a,0]});const muzzle=[head[0]+dir[0]*.55,head[1],head[2]+dir[2]*.55];r.segment(head,muzzle,.14,'#bcefff',{height:.14,emissive:.5});if(t.level>1&&t.branch==='pierce'){for(const s of[-1,1]){const off=[Math.cos(a)*s*.17,0,-Math.sin(a)*s*.17];r.segment(V.add(head,off),V.add(muzzle,off),.08,base,{height:.08,emissive:.8});}}else if(t.level>1){r.torus(muzzle,[.42,.18,.42],base,{emissive:1,alpha:.65,shadow:false,rot:[Math.PI/2,0,0]});}r.box([p[0],p[1]+.92,p[2]],[.16,.08,.16],'#8cecff',{emissive:1,shadow:false,rot:[0,a,0]});
   }else if(t.type==='sandbox'){
    r.box([p[0],p[1]+.12,p[2]],[.95,.2,.95],'#2b2344');r.box([p[0],p[1]+.62,p[2]],[.68,.68,.68],'#40315f',{emissive:.25,rot:[0,time*.25,0]});r.box([p[0],p[1]+.62,p[2]],[.48,.48,.48],base,{alpha:.28,emissive:.9,shadow:false,rot:[0,-time*.4,0]});for(let i=0;i<3;i++){const a=time*.8+i*Math.PI*2/3;r.octa([p[0]+Math.cos(a)*.62,p[1]+.72+Math.sin(time*2+i)*.1,p[2]+Math.sin(a)*.62],[.18,.26,.18],base,{emissive:.8,rot:[0,a,0]});}if(t.level>1)r.torus([p[0],p[1]+.6,p[2]],[1.25,.2,1.25],base,{emissive:.8,alpha:.45,shadow:false,rot:[0,-time,0]});
   }else if(t.type==='repair'){
    r.cyl([p[0],p[1]+.12,p[2]],[.78,.22,.78],'#163c37');r.cyl([p[0],p[1]+.52,p[2]],[.34,.75,.34],base,{emissive:.3});r.box([p[0],p[1]+.82,p[2]],[.58,.16,.16],'#c8ffe9',{emissive:.9});r.box([p[0],p[1]+.82,p[2]],[.16,.58,.16],'#c8ffe9',{emissive:.9});r.torus([p[0],p[1]+.62,p[2]],[1.05,.2,1.05],base,{emissive:.9,alpha:.55,shadow:false,rot:[0,time*.7,0]});if(t.level>1)r.torus([p[0],p[1]+.9,p[2]],[1.35,.16,1.35],base,{emissive:1,alpha:.35,shadow:false,rot:[0,-time,0]});
   }
   if(t.shield>0)r.sphere([p[0],p[1]+.55,p[2]],[1.55,1.55,1.55],'#72e7bd',{alpha:.10+Math.min(.12,t.shield/500),emissive:.7,shadow:false});
   if(enc){r.torus([p[0],p[1]+.7,p[2]],[1.2,.25,1.2],'#c084fc',{emissive:1,alpha:.65,shadow:false,rot:[0,time*1.2,0]});r.octa([p[0],p[1]+1.25,p[2]],[.2,.28,.2],'#d8b4fe',{emissive:1,shadow:false});}
   if(game.selectedTower===t.id){const range=game.towerRange(t);r.torus([p[0],.56,p[2]],[range*2,.16,range*2],'#8cecff',{emissive:.9,alpha:.45,shadow:false});if(t.type==='interceptor'){for(let i=-2;i<=2;i++){const a=t.orientation+i*.32;r.segment([p[0],.58,p[2]],[p[0]+Math.sin(a)*range,.58,p[2]+Math.cos(a)*range],.025,'#8cecff',{height:.02,emissive:.8,alpha:.45,shadow:false});}}}
   if(t.level>1){for(let i=0;i<t.level;i++)r.box([p[0]+(i-(t.level-1)/2)*.18,p[1]+1.38,p[2]],[.11,.07,.11],'#e8fbff',{emissive:1.1,shadow:false});if(t.branch)r.octa([p[0],p[1]+1.55,p[2]],[.13,.18,.13],t.branch==='net'||t.branch==='suppress'?'#f5a3d5':'#9be7ff',{emissive:1.1,shadow:false,rot:[0,time,0]});}
   r.clearGroup();
  }
 }
 towerRange(t){const d=DATA.TOWER_TYPES[t.type];let r=d.range;if(t.level>1)r*=1.16;if(t.type==='honeypot'&&t.branch==='resonance')r*=1.3;return r;}
 drawEnemies(game,time){
  const r=this.r;
  for(const e of game.enemies){if(e.dead&&(e.deathAge||0)>=.55)continue;const p=e.pos,def=DATA.ENEMY_TYPES[e.type],dying=!!e.dead,deathT=dying?clamp((e.deathAge||0)/.55,0,1):0;if(dying)r.setGroup([p[0],p[1]+.3,p[2]],1-deathT*.72,1-deathT);const col=e.flash>0?'#ffffff':e.hidden&&!e.revealed?'#79c9e8':def.color,dir=e.dir||[0,0,1],a=Math.atan2(dir[0],dir[2]),bob=Math.sin(time*7+e.seed)*.05,lunge=(e.attackAnim||0)*.55;
   if(e.type==='hotspot'){
    const y=p[1]+bob;r.cyl([p[0],.035,p[2]],[.72,.025,.72],'#02060d',{alpha:.42,shadow:false});r.segment([p[0],.08,p[2]],[p[0],y-.18,p[2]],.018,'#ffd166',{height:.018,alpha:.22,emissive:.8,shadow:false});r.sphere([p[0],y,p[2]],[.5,.28,.5],col,{emissive:.45,rot:[0,a,0]});for(const s of[-1,1])r.box([p[0]+Math.cos(a)*s*.38,y,p[2]-Math.sin(a)*s*.38],[.45,.06,.18],'#ffd166',{emissive:.5,rot:[0,a,0]});r.torus([p[0],y-.08,p[2]],[.65,.15,.65],col,{emissive:.9,alpha:.5,shadow:false,rot:[Math.PI/2,0,time]});
   }else if(e.type==='worm'){
    for(let i=0;i<3;i++){const off=(i-1)*.24,px=p[0]+dir[0]*(off+lunge),pz=p[2]+dir[2]*(off+lunge);r.sphere([px,p[1]+.24+Math.sin(time*9+i)*.035,pz],[.36,.32,.36],i===0?'#ff9caf':col,{emissive:.18});for(const s of[-1,1])r.box([px+Math.cos(a)*s*.17,p[1]+.08,pz-Math.sin(a)*s*.17],[.06,.18,.06],'#7e2e45',{rot:[0,a,Math.sin(time*10+i+s)*.3]});}
   }else if(e.type==='flood'){
    r.sphere([p[0]+dir[0]*lunge,p[1]+.38,p[2]+dir[2]*lunge],[.92,.78,.92],col,{emissive:.15});r.box([p[0],p[1]+.42,p[2]],[.58,.5,.58],'#5a2c22',{rot:[0,a+time*.3,0]});for(let i=0;i<4;i++){const ang=a+i*Math.PI/2;r.box([p[0]+Math.cos(ang)*.42,p[1]+.22,p[2]+Math.sin(ang)*.42],[.22,.4,.22],'#ffbe70',{emissive:.3,rot:[0,ang,0]});}
   }else if(e.type==='trojan'){
    if(e.hidden&&!e.revealed){r.box([p[0],p[1]+.3,p[2]],[.48,.42,.48],'#87d7f2',{emissive:.35,rot:[0,a,0]});r.box([p[0],p[1]+.3,p[2]+.25],[.28,.18,.02],'#e8fbff',{emissive:.5,shadow:false,rot:[0,a,0]});}else{r.box([p[0],p[1]+.34,p[2]],[.56,.5,.56],col,{emissive:.35,rot:[0,a+Math.sin(time*3)*.08,0]});for(const s of[-1,1])r.cone([p[0]+Math.cos(a)*s*.3,p[1]+.38,p[2]-Math.sin(a)*s*.3],[.12,.36,.12],'#e3c4ff',{emissive:.6,rot:[Math.PI/2,0,-a+s*.4]});}
   }else if(e.type==='ransom'){
    r.octa([p[0],p[1]+.48,p[2]],[.72,.9,.72],col,{emissive:.35,rot:[0,a+time*.5,0]});r.torus([p[0],p[1]+.45,p[2]],[.95,.2,.95],'#ff8b9d',{emissive:.8,alpha:.55,shadow:false,rot:[Math.PI/2,0,-time]});for(let i=0;i<3;i++){const ang=time*1.5+i*Math.PI*2/3;r.box([p[0]+Math.cos(ang)*.52,p[1]+.55,p[2]+Math.sin(ang)*.52],[.1,.34,.1],'#ffd0d6',{emissive:.6,rot:[0,ang,.4]});}
   }else if(e.type==='shell'){
    r.sphere([p[0],p[1]+.4,p[2]],[.76,.72,.76],col,{emissive:.2});r.torus([p[0],p[1]+.42,p[2]],[1.05,.22,1.05],'#9af5df',{emissive:.8,alpha:.6,shadow:false,rot:[Math.PI/2,0,time]});if(e.shield>0)r.sphere([p[0],p[1]+.45,p[2]],[1.35,1.35,1.35],'#72e7bd',{alpha:.09,emissive:.8,shadow:false});
   }else if(e.type==='boss'){
    if(e.hidden&&!e.revealed){r.box([p[0],p[1]+.7,p[2]],[1.05,.85,1.05],'#18384b',{emissive:.35,rot:[0,a+Math.sin(time)*.08,0]});r.octa([p[0],p[1]+.7,p[2]],[.72,.9,.72],'#66c7e8',{alpha:.32,emissive:.8,rot:[0,-time,0]});for(let i=0;i<3;i++){const ang=time*.7+i*Math.PI*2/3;r.box([p[0]+Math.cos(ang)*.75,p[1]+.7,p[2]+Math.sin(ang)*.75],[.16,.16,.16],'#a78bfa',{emissive:1,shadow:false,rot:[time,ang,0]});}r.torus([p[0],p[1]+.45,p[2]],[1.5,.2,1.5],'#a78bfa',{emissive:.9,alpha:.45,shadow:false,rot:[Math.PI/2,0,time]});}else this.drawBoss(e,time,a,col);
   }
   if(e.shield>0&&e.type!=='shell'&&e.type!=='boss')r.sphere([p[0],p[1]+.4,p[2]],[1.05,1.05,1.05],'#72e7bd',{alpha:.08,emissive:.6,shadow:false});
   if(e.slow>0)r.torus([p[0],.3,p[2]],[.9,.16,.9],'#a78bfa',{emissive:.8,alpha:.55,shadow:false,rot:[0,time,0]});
   if(e.trapped>0)r.torus([p[0],.38,p[2]],[1.15,.22,1.15],'#f5a3d5',{emissive:1,alpha:.65,shadow:false,rot:[0,-time*2,0]});
   if(game.selectedEnemy===e.id)r.torus([p[0],.32,p[2]],[1.25,.18,1.25],'#ffffff',{emissive:1,alpha:.75,shadow:false,rot:[0,time,0]});
   if(dying)r.clearGroup();
  }
 }
 drawBoss(e,time,a,col){
  const r=this.r,p=e.pos,phase=e.phase||0,hidden=e.hidden&&!e.revealed;
  r.sphere([p[0],p[1]+.75,p[2]],[1.75,1.55,1.75],col,{emissive:.3,rot:[0,time*.2,0]});r.octa([p[0],p[1]+.85,p[2]],[1.25,1.45,1.25],phase?'#ffb36b':'#5c1830',{emissive:.55,rot:[0,-time*.35,0]});
  if(e.mapIndex===0){const count=phase>1?11:7;for(let i=0;i<count;i++){const ang=time*(phase>1?.75:.45)+i*Math.PI*2/count;r.sphere([p[0]+Math.cos(ang)*1.25,p[1]+.65+Math.sin(time*2+i)*.18,p[2]+Math.sin(ang)*1.25],[.38,.38,.38],'#ff738f',{emissive:.35});r.segment([p[0],p[1]+.7,p[2]],[p[0]+Math.cos(ang)*1.25,p[1]+.65,p[2]+Math.sin(ang)*1.25],.035,'#ff738f',{height:.035,emissive:.7,alpha:.5,shadow:false});}if(phase>1)r.torus([p[0],p[1]+.6,p[2]],[2.35,.22,2.35],'#ff5b7f',{emissive:1,alpha:.55,shadow:false,rot:[0,-time*1.2,0]});}
  if(e.mapIndex===1){for(let i=0;i<(phase>1?5:3);i++)r.torus([p[0],p[1]+.7,p[2]],[2.1+i*.35,.18,2.1+i*.35],i===1?'#ff8bd0':'#b47bff',{emissive:.9,alpha:.5,shadow:false,rot:[Math.PI/2+i*.35,time*(.3+i*.1),i*.5]});if(phase>1){for(let i=0;i<8;i++){const ang=time*1.8+i*Math.PI/4;r.octa([p[0]+Math.cos(ang)*2.4,p[1]+.6+Math.sin(time*3+i)*.3,p[2]+Math.sin(ang)*2.4],[.16,.28,.16],'#ff8bd0',{emissive:1.2,shadow:false,rot:[0,ang,time]});}}}
  if(e.mapIndex===2){for(let i=0;i<(phase>1?9:6);i++){const ang=a+i*Math.PI*2/(phase>1?9:6);r.cone([p[0]+Math.cos(ang)*1.05,p[1]+.55,p[2]+Math.sin(ang)*1.05],[.24,1.15,.24],'#ff785a',{emissive:.4,rot:[Math.PI/2,0,-ang]});}r.torus([p[0],p[1]+.7,p[2]],[phase>2?2.7:2.2,.25,phase>2?2.7:2.2],'#ff626d',{emissive:1,alpha:phase?.7:.35,shadow:false,rot:[0,time*(phase?1.4:.4),0]});if(phase>1)r.torus([p[0],p[1]+.9,p[2]],[1.75,.16,1.75],'#ffbe70',{emissive:1,alpha:.6,shadow:false,rot:[Math.PI/2,time*.9,0]});}
 }
 drawProjectiles(game,time){
  const r=this.r;
  for(const p of game.projectiles){const t=clamp(p.age/p.duration,0,1),pos=V.lerp(p.from,p.to,t);if(p.type==='heal'){r.sphere(pos,[.18,.18,.18],'#72e7bd',{emissive:1.4,shadow:false});r.segment(p.from,pos,.035,'#72e7bd',{height:.03,emissive:1,alpha:.3,shadow:false});}else if(p.type==='enemy'){r.segment(p.from,pos,.045,'#ff626d',{height:.04,emissive:1.2,alpha:.85,shadow:false});r.octa(pos,[.14,.2,.14],'#ff9aa3',{emissive:1.2,shadow:false});}else if(p.type==='aoe'){const col=p.color||'#a78bfa';r.segment(p.from,pos,.06,col,{height:.05,emissive:1.3,alpha:.65,shadow:false});r.octa(pos,[.28,.34,.28],col,{emissive:1.5,shadow:false,rot:[time*5,time*3,0]});r.torus(pos,[.38,.14,.38],col,{emissive:1.2,alpha:.6,shadow:false,rot:[Math.PI/2,time*2,0]});}else{const col=p.color||'#8cecff';r.segment(p.from,pos,p.type==='pierce'?.075:.045,col,{height:.04,emissive:1.4,alpha:.9,shadow:false});r.sphere(pos,[.14,.14,.14],col,{emissive:1.6,shadow:false});}}
 }
 drawEffects(game,time){
  const r=this.r;
  for(const e of game.effects){const t=clamp(e.age/e.duration,0,1),fade=1-t;
   if(e.type==='ring'){r.torus([e.pos[0],Math.max(.35,e.pos[1]),e.pos[2]],[(e.scale||1)*(0.3+t*1.2),.18,(e.scale||1)*(0.3+t*1.2)],e.color,{alpha:fade*.75,emissive:1.2,shadow:false,rot:[0,e.spin||0,0]});}
   else if(e.type==='burst'){for(let i=0;i<(e.count||8);i++){const a=i*2.399+e.seed,d=(e.scale||1)*t;r.box([e.pos[0]+Math.cos(a)*d,e.pos[1]+Math.sin(i*1.7)*d+t*.3,e.pos[2]+Math.sin(a)*d],[.08,.08,.08],e.color,{alpha:fade,emissive:1.2,shadow:false,rot:[t*4,a,t*3]});}}
   else if(e.type==='shield'){r.sphere(e.pos,[(e.scale||1.8)*(0.7+t*.3),(e.scale||1.8)*(0.7+t*.3),(e.scale||1.8)*(0.7+t*.3)],e.color,{alpha:fade*.16,emissive:.9,shadow:false});}
   else if(e.type==='warning'){const s=e.scale||2;r.box([e.pos[0],.3,e.pos[2]],[s,.04,s],e.color,{alpha:.12+Math.sin(time*10)*.06,emissive:1,shadow:false});r.torus([e.pos[0],.34,e.pos[2]],[s*1.2,.2,s*1.2],e.color,{alpha:.65,emissive:1.2,shadow:false,rot:[0,time,0]});}
   else if(e.type==='text'){/* DOM toast handles text */}
  }
 }
 drawTargeting(game,time){
  const r=this.r,p=game.placement;
  if(p){const valid=p.valid!==false,col=valid?'#72e7bd':'#ff626d',def=DATA.TOWER_TYPES[p.type];r.torus([p.pos[0],.62,p.pos[2]],[(def.range||1.2)*2,.18,(def.range||1.2)*2],col,{alpha:.55,emissive:1,shadow:false});if(p.type==='interceptor'){const range=def.range;for(let i=-3;i<=3;i++){const a=(p.orientation||0)+i*.23;r.segment([p.pos[0],.64,p.pos[2]],[p.pos[0]+Math.sin(a)*range,.64,p.pos[2]+Math.cos(a)*range],.035,col,{height:.03,alpha:.65,emissive:1,shadow:false});}}r.cyl([p.pos[0],.7,p.pos[2]],[1.15,1.3,1.15],col,{alpha:.12,emissive:.7,shadow:false});}
  const it=game.itemTargeting;if(it){const def=DATA.ITEM_TYPES[it.type];r.torus([it.pos[0],.62,it.pos[2]],[def.range*2,.2,def.range*2],it.valid===false?'#ff626d':def.color,{alpha:.7,emissive:1.1,shadow:false});r.cyl([it.pos[0],.65,it.pos[2]],[def.range*2,.08,def.range*2],it.valid===false?'#ff626d':def.color,{alpha:.07,emissive:.6,shadow:false});}
 }
 updateLabels(game,time,menu){
  const used=new Set();
  const put=(key,text,pos,cls='',color='')=>{used.add(key);let el=this.labels.get(key);if(!el){el=document.createElement('div');this.labelRoot.appendChild(el);this.labels.set(key,el);}el.className='world-label '+cls;if(color)el.style.setProperty('--c',color);el.textContent=text;const s=this.r.project(pos);if(!s||!s.visible){el.style.display='none';return;}el.style.display='block';el.style.left=s.x+'px';el.style.top=s.y+'px';};
  if(!menu&&game.map){for(const [id,e] of Object.entries(game.map.entries))put('entry-'+id,id+' · '+e.name,[e.pos[0],2.1,e.pos[2]],'entry',DATA.ENTRY_COLORS[id]);for(const [id,e] of Object.entries(game.map.exits))put('exit-'+id,e.name,[e.pos[0],2.9,e.pos[2]],'exit');for(const n of Object.values(game.map.nodes)){if(n.type==='switch'&&(n.key||game.selectedNode===n.id||game.hoverNode===n.id))put('node-'+n.id,n.name+(n.isolated?' · 已隔离':''),[n.p[0],1.25,n.p[2]],n.isolated?'boss':'',n.isolated?'#ff8a93':'');}
   for(const n of Object.values(game.map.nodes)){if(n.isolator)put('iso-'+n.id,'隔离器 '+Math.ceil(n.isolator.hp)+'/'+n.isolator.maxHp+' · '+n.isolator.expires.toFixed(1)+'s',[n.p[0],1.65,n.p[2]],'boss');}
   for(const e of game.map.edges){if(e.old){const a=game.map.nodes[e.a].p,b=game.map.nodes[e.b].p,mid=V.lerp(a,b,.5);put('old-'+e.key,'旧协议',[mid[0],.8,mid[2]],'old');}}
   for(const t of game.towers){if(t.dead)continue;if(t.hp<t.maxHp||game.selectedTower===t.id||t.encrypted>0)put('thp-'+t.id,DATA.TOWER_TYPES[t.type].name+' '+Math.ceil(t.hp)+'/'+t.maxHp+(t.encrypted>0?' · 加密':''),[t.pos[0],t.pos[1]+1.65,t.pos[2]],t.encrypted>0?'boss':'');}
   for(const e of game.enemies){if(e.dead)continue;if(e.type==='boss'||game.selectedEnemy===e.id||e.hp<e.maxHp*.98){const name=e.type==='boss'?DATA.BOSSES[e.mapIndex].name+' · '+(e.phase||'阶段 1'):DATA.ENEMY_TYPES[e.type].name;put('ehp-'+e.id,name+' '+Math.ceil(e.hp)+'/'+e.maxHp,[e.pos[0],e.pos[1]+(e.type==='boss'?2.5:1.05),e.pos[2]],e.type==='boss'?'boss':'');}}
  }
  for(const [k,el]of this.labels)if(!used.has(k))el.style.display='none';
 }
}
global.Scene=Scene;
})(window);
