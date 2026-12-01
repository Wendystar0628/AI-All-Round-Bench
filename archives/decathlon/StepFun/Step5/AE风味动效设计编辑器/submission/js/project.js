(function(global){
'use strict';
const P={state:null,history:[],future:[],geometryCache:new Map(),glyphCache:new Map(),listeners:[],dirtyGeometry:true};
const baseLayer=(type,name,extra={})=>({id:M.uid(type),type,name,visible:true,locked:false,solo:false,inPoint:0,outPoint:15,blendMode:'normal',motionBlur:false,transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0},parent:null,anim:{},expressions:{},effects:[],masks:[],...extra});
const key=(t,v,extra={})=>({t,v:M.deepClone(v),easeIn:0,easeOut:0,spatial:'bezier',hold:false,...extra});
P.newLayer=(type,name,extra={})=>baseLayer(type,name,extra);
P.comp=()=>P.state?.comps.find(c=>c.id===P.state.activeComp)||P.state?.comps[0];
P.layer=id=>P.comp()?.layers.find(l=>l.id===id);
P.selected=()=>P.comp()?.layers.filter(l=>P.state.selection.includes(l.id))||[];
P.get=(layer,path,time=P.state?.currentTime||0,comp=P.comp(),allowExpression=true)=>X.propertyValue(P.state,comp,layer,path,time,[],allowExpression);
P.keyframe=(layer,path,time,value,opts={})=>{if(path.startsWith('transform.'))delete layer.transform.matrix;if(!layer.anim[path])layer.anim[path]=[];const keys=layer.anim[path];let k=keys.find(k=>Math.abs(k.t-time)<.0005);if(k){k.v=M.deepClone(value);Object.assign(k,opts)}else{keys.push(key(time,value,opts));keys.sort((a,b)=>a.t-b.t)}P.dirtyGeometry=true;P.emit('change')};
P.set=(layer,path,value,time=P.state?.currentTime||0,forceKey=false)=>{if(path.startsWith('transform.'))delete layer.transform.matrix;if(P.isAnimated(layer,path)||forceKey)P.keyframe(layer,path,time,value);else{X.setBase(layer,path,value);P.dirtyGeometry=true;P.emit('change')}};
P.isAnimated=(layer,path)=>!!(layer.anim[path]&&layer.anim[path].length);
P.toggleAnimation=(layer,path)=>{if(P.isAnimated(layer,path)){const v=P.get(layer,path);delete layer.anim[path];X.setBase(layer,path,v)}else P.keyframe(layer,path,P.state.currentTime,P.get(layer,path));P.emit('change')};
P.snapshot=()=>JSON.stringify(P.state);
P.commit=(before)=>{if(!before||before===P.snapshot())return;P.history.push(before);if(P.history.length>80)P.history.shift();P.future=[];P.emit('history')};
P.mutate=(fn)=>{const before=P.snapshot();fn();P.commit(before);P.dirtyGeometry=true;P.emit('change')};
P.undo=()=>{if(!P.history.length)return;P.future.push(P.snapshot());P.state=JSON.parse(P.history.pop());P.dirtyGeometry=true;P.emit('history');P.emit('change');P.emit('project')};
P.redo=()=>{if(!P.future.length)return;P.history.push(P.snapshot());P.state=JSON.parse(P.future.pop());P.dirtyGeometry=true;P.emit('history');P.emit('change');P.emit('project')};
P.on=(event,fn)=>{if(!P.listeners[event])P.listeners[event]=[];P.listeners[event].push(fn)};
P.emit=(event,data)=>{for(const fn of P.listeners[event]||[])fn(data)};
P.time=t=>{P.state.currentTime=M.clamp(t,0,P.comp().duration);P.emit('time',P.state.currentTime)};
P.activeComp=id=>{P.state.activeComp=id;P.state.selection=[];P.emit('project');P.emit('selection')};

P.defaultProject=()=>{
  const now=Date.now().toString(36);
  const hero=baseLayer('text','炽热字形 · 火',{
    text:{content:'火',font:'Microsoft YaHei / SimHei',fontSize:420,lineHeight:110,tracking:0,align:'center',weight:900},
    geometry:{kind:'extrude',depth:.62,bevel:.065,source:'glyph',repeater:{count:1,offset:[0,0,0],scale:[100,100,100],rotation:0},operation:'union'},
    material:{color:'#b86b36',metalness:.92,roughness:.27,emissive:'#ff5a16',emissiveIntensity:2.2,opacity:100},
    transform:{anchor:[0,0,0],position:[0,.2,0],scale:[1,1,1],rotation:[-6,10,-2],opacity:100,z:0},
    motionBlur:true,
    anim:{
      'transform.position':[key(0,[0,.18,0]),key(3.1,[0,.2,0]),key(6.9,[0,.2,0]),key(7.12,[.06,.16,.02]),key(7.42,[0,.2,0]),key(9.17,[-.04,.18,0]),key(9.28,[.02,.2,0]),key(10.98,[0,.19,0]),key(11.1,[.05,.22,-.02]),key(11.5,[0,.2,0]),key(15,[0,.2,0])],
      'transform.rotation':[key(0,[-6,10,-2]),key(3.2,[-8,16,-2]),key(6.7,[-8,18,-1]),key(7.2,[-10,13,-4]),key(7.7,[-7,17,-2]),key(9.25,[-9,15,2]),key(9.8,[-6,18,-1]),key(11.1,[-10,12,-3]),key(11.7,[-7,16,-1]),key(13,[-4,10,0]),key(15,[-3,8,0])],
      'transform.scale':[key(0,[1,1,1]),key(3,[1,1,1]),key(4.8,[1.04,1.04,1]),key(7.1,[.98,1.03,1]),key(7.35,[1.04,.97,1]),key(9.25,[1.02,.98,1]),key(9.45,[.98,1.03,1]),key(11.08,[1.03,.97,1]),key(11.35,[.98,1.02,1]),key(13,[1,1,1]),key(15,[1,1,1])],
      'transform.opacity':[key(0,100),key(2.5,100),key(3.4,100),key(15,100)],
      'geometry.depth':[key(0,.015),key(3.15,.015),key(4.75,.62),key(15,.62)],
      'geometry.bevel':[key(0,0),key(3.2,0),key(4.8,.065),key(15,.065)],
      'material.color':[key(0,'#6c553f'),key(3.2,'#a84a20'),key(5.1,'#9c431f'),key(6.7,'#b95d28'),key(7.12,'#ffb15a'),key(7.6,'#a84a20'),key(8.4,'#b45a28'),key(9.28,'#ffc06a'),key(10.4,'#a84a20'),key(11.1,'#ffd18a'),key(12.2,'#92502a'),key(13.4,'#6f7c86'),key(15,'#8b98a2')],
      'material.emissive':[key(0,'#ff4b0b'),key(3.4,'#ff4a08'),key(5.2,'#ff2f05'),key(6.7,'#ff2605'),key(7.12,'#ffd28a'),key(7.6,'#ff2605'),key(8.4,'#ff3a05'),key(9.28,'#ffe0a0'),key(10.6,'#ff4a08'),key(11.1,'#ffe6b0'),key(12.3,'#c83d10'),key(13.4,'#000000'),key(15,'#000000')],
      'material.emissiveIntensity':[key(0,.18),key(2.8,.35),key(3.8,.8),key(5.1,1.1),key(6.7,.9),key(7.12,4.2),key(7.6,.85),key(8.6,1.05),key(9.28,4.5),key(9.8,.9),key(10.6,1.1),key(11.1,4.8),key(11.7,.85),key(12.5,.4),key(13.5,.04),key(15,0)]
    },
    expressions:{'transform.opacity':{enabled:true,code:'value * (0.975 + wiggle(1.7, 0.025))',overlay:true}},
    effects:[{type:'glow',enabled:true,radius:18,threshold:.65,intensity:1.25}],
    pins:[
      {id:'pin0',base:[-.72,.62],target:[-.72,.62],radius:.72},
      {id:'pin1',base:[.65,.55],target:[.65,.55],radius:.78},
      {id:'pin2',base:[-.58,-.72],target:[-.58,-.72],radius:.68},
      {id:'pin3',base:[.62,-.65],target:[.62,-.65],radius:.7}
    ],
    pinAnim:{
      'pin1.x':[key(6.9,.65),key(7.08,.38),key(7.35,.65),key(9.0,.65),key(9.18,.25),key(9.5,.65),key(10.9,.65),key(11.05,.45),key(11.4,.65),key(15,.65)],
      'pin1.y':[key(6.9,.55),key(7.08,.32),key(7.35,.55),key(9.0,.55),key(9.18,.18),key(9.5,.55),key(10.9,.55),key(11.05,.72),key(11.4,.55),key(15,.55)],
      'pin2.x':[key(6.9,-.58),key(7.15,-.82),key(7.5,-.58),key(9.0,-.58),key(9.28,-.35),key(9.6,-.58),key(10.9,-.58),key(11.12,-.75),key(11.5,-.58),key(15,-.58)],
      'pin0.y':[key(9.0,.62),key(9.22,.82),key(9.55,.62),key(10.9,.62),key(11.08,.4),key(11.4,.62),key(15,.62)]
    }
  });
  const hammer=baseLayer('geometry','锻锤 · HAMMER',{
    geometry:{kind:'hammer'},material:{color:'#89939a',metalness:.82,roughness:.22,emissive:'#2b1b0e',emissiveIntensity:.15,opacity:100},
    transform:{anchor:[0,0,0],position:[3.1,1.15,1.1],scale:[1,1,1],rotation:[8,-12,24],opacity:100,z:0},motionBlur:true,
    anim:{
      'transform.position':[key(0,[3.2,1.0,1.2]),key(4.9,[3.05,1.0,1.1]),key(6.15,[2.7,1.38,1.25]),key(6.78,[1.45,.82,.95]),key(7.08,[.62,.43,.74]),key(7.18,[.55,.4,.72]),key(7.62,[2.35,1.3,1.08]),key(8.5,[2.7,1.42,1.25]),key(8.94,[.1,.62,.92]),key(9.18,[-.42,.29,.76]),key(9.3,[-.36,.26,.74]),key(9.78,[2.45,1.35,1.1]),key(10.48,[2.6,1.48,1.25]),key(10.87,[.72,.78,.94]),key(11.08,[.18,.59,.77]),key(11.2,[.12,.54,.75]),key(11.68,[2.55,1.3,1.08]),key(12.6,[3.15,1.1,1.15]),key(15,[3.45,1.15,1.05])],
      'transform.rotation':[key(0,[8,-12,24]),key(6.1,[8,-12,35]),key(7.08,[4,-5,-18]),key(7.25,[6,-8,-12]),key(7.7,[8,-12,26]),key(8.5,[8,-12,36]),key(9.18,[4,-4,-22]),key(9.35,[6,-8,-16]),key(9.85,[8,-12,25]),key(10.5,[8,-12,37]),key(11.08,[4,-4,-20]),key(11.25,[6,-8,-13]),key(11.75,[8,-12,25]),key(15,[8,-12,22])]
    }
  });
  const sparks=baseLayer('particle','火星 · IMPACT',{
    particle:{seed:7419,emitter:'surface',rate:0,bursts:[{t:7.12,count:260},{t:9.28,count:230},{t:11.1,count:280}],speed:[2.2,6.8],life:[.65,1.9],drag:.32,size:[.018,.055],color:'#ffb24d',colorEnd:'#ff3d0a',gravity:[0,-6.8,0],direction:[0,.4,1],spread:1.1,trail:.16,trailWidth:1.4,collision:true,secondary:true},
    transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}
  });
  const dust=baseLayer('particle','环境微尘 · EMBERS',{
    particle:{seed:1907,emitter:'point',origin:[0,-1.8,0],rate:24,life:[2.4,4.6],speed:[.15,.7],drag:.12,size:[.009,.025],color:'#ffbb69',colorEnd:'#7a2c13',gravity:[0,.22,0],direction:[0,1,0],spread:1.7,trail:.05,trailWidth:.7,collision:false,secondary:false},
    transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:55,z:0}
  });
  const adjust=baseLayer('adjust','辉光调整 · BLOOM',{visible:true,transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:65,z:0},effects:[{type:'glow',enabled:true,radius:22,threshold:.58,intensity:.85}]});
  const ring=baseLayer('geometry','铸造环 · RING',{geometry:{kind:'torus'},material:{color:'#3b3026',metalness:.9,roughness:.32,emissive:'#ff7b28',emissiveIntensity:.55,opacity:100},transform:{anchor:[0,0,0],position:[0,-1.98,0],scale:[1,1,1],rotation:[90,0,0],opacity:100,z:0},anim:{'material.emissiveIntensity':[key(0,.12),key(3.2,.3),key(5.2,1.0),key(7.12,2.8),key(8,1.0),key(9.28,2.6),key(10,1.0),key(11.1,3),key(12,1),key(13.4,.08),key(15,.02)]}});
  const plate=baseLayer('geometry','锻造台 · ANVIL',{geometry:{kind:'plate'},material:{color:'#202931',metalness:.86,roughness:.38,emissive:'#000000',emissiveIntensity:0,opacity:100},transform:{anchor:[0,0,0],position:[0,-2.12,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const floor=baseLayer('geometry','地面 · GRID',{geometry:{kind:'floor'},material:{color:'#11181e',metalness:.55,roughness:.52,emissive:'#000000',emissiveIntensity:0,opacity:100},transform:{anchor:[0,0,0],position:[0,-2.2,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const architecture=baseLayer('geometry','车间结构 · RIG',{geometry:{kind:'rig'},material:{color:'#182129',metalness:.8,roughness:.46,emissive:'#19313a',emissiveIntensity:.13,opacity:100},transform:{anchor:[0,0,0],position:[0,0,-2.2],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const keyLight=baseLayer('light','主光 · WARM KEY',{light:{kind:'directional',color:'#ffd7a1',intensity:2.6,position:[-4,6,6],target:[0,0,0],castShadow:true},transform:{anchor:[0,0,0],position:[-4,6,6],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const rimLight=baseLayer('light','轮廓光 · CYAN RIM',{light:{kind:'point',color:'#63d7d0',intensity:6.5,position:[4,2,-2],distance:14},transform:{anchor:[0,0,0],position:[4,2,-2],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const impactLight=baseLayer('light','锻击光 · IMPACT',{light:{kind:'point',color:'#ff7a24',intensity:0,position:[.5,.5,2],distance:8},transform:{anchor:[0,0,0],position:[.5,.5,2],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0},anim:{'light.intensity':[key(0,0),key(6.95,0),key(7.12,52),key(7.4,8),key(8.8,0),key(9.28,58),key(9.6,7),key(10.8,0),key(11.1,68),key(11.45,6),key(12.2,0),key(15,0)]}});
  const camera=baseLayer('camera','摄像机 · 01',{camera:{fov:34,focus:9.4,aperture:2.2,near:.1,far:80},transform:{anchor:[0,0,0],position:[.4,.45,9.4],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0},anim:{'transform.position':[key(0,[.1,.25,8.2]),key(3.1,[.35,.42,9.2]),key(5.3,[.65,.52,8.9]),key(6.8,[.55,.48,8.55]),key(7.2,[.35,.4,8.35]),key(7.8,[.65,.5,8.65]),key(9.25,[-.5,.42,8.45]),key(9.9,[-.25,.52,8.7]),key(11.1,[.15,.55,8.5]),key(11.8,[.3,.5,8.9]),key(13,[0,.38,10.1]),key(15,[0,.32,10.5])],'camera.focus':[key(0,8.2),key(3.1,9.2),key(6.8,8.55),key(9.25,8.45),key(11.1,8.5),key(13,10.1),key(15,10.5)],'camera.fov':[key(0,32),key(3.2,34),key(6.8,33),key(9.25,33),key(11.1,33),key(13,34),key(15,34)]}});
  const controller=baseLayer('null','控制器 · CTRL',{transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0},anim:{'transform.rotation':[key(0,[0,0,0]),key(15,[0,0,0])],'transform.scale':[key(0,[1,1,1]),key(15,[1,1,1])]}});
  const score=baseLayer('audio','配乐 · FORGE PULSE',{audio:{kind:'score',wave:'sine',volume:.22,tempo:84,root:55,notes:[0,7,12,3,10,7,3,0],duration:15},transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const sfx=baseLayer('audio','音效 · HAMMER HITS',{audio:{kind:'impact',wave:'metal',volume:.5,events:[7.12,9.28,11.1],duration:15},transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}});
  const nodes=[
    {id:'n_glyph',type:'glyph',name:'字形轮廓',x:32,y:92,params:{text:'火',height:3.8,font:'系统黑体'},inputs:[],outputs:[{id:'geom',type:'geometry',name:'几何'}]},
    {id:'n_extrude',type:'extrude',name:'金属挤出',x:238,y:76,params:{depth:.62,bevel:.065},inputs:[{id:'geom',type:'geometry',name:'轮廓'}],outputs:[{id:'geom',type:'geometry',name:'实体'}]},
    {id:'n_field',type:'field',name:'旋涡空间场',x:238,y:202,params:{mode:'vortex',radius:3.2,strength:.12,speed:.35},inputs:[],outputs:[{id:'field',type:'field',name:'场'}]},
    {id:'n_warp',type:'warp',name:'图钉 / 场变形',x:448,y:88,params:{softness:.72,amount:1},inputs:[{id:'geom',type:'geometry',name:'几何'},{id:'field',type:'field',name:'场'}],outputs:[{id:'geom',type:'geometry',name:'变形网格'}]},
    {id:'n_display',type:'output',name:'实体显示',x:664,y:62,params:{},inputs:[{id:'geom',type:'geometry',name:'几何'}],outputs:[]},
    {id:'n_emitter',type:'emitter',name:'表面发射',x:664,y:170,params:{mode:'surface',rate:260},inputs:[{id:'geom',type:'geometry',name:'发射源'},{id:'field',type:'field',name:'力场'}],outputs:[{id:'particles',type:'particles',name:'粒子'}]},
    {id:'n_collision',type:'collision',name:'网格碰撞',x:664,y:282,params:{restitution:.42,friction:.28},inputs:[{id:'geom',type:'geometry',name:'碰撞体'}],outputs:[{id:'events',type:'events',name:'碰撞事件'}]}
  ];
  const wires=[{id:'w1',from:'n_glyph',fromPort:'geom',to:'n_extrude',toPort:'geom'},{id:'w2',from:'n_extrude',fromPort:'geom',to:'n_warp',toPort:'geom'},{id:'w3',from:'n_field',fromPort:'field',to:'n_warp',toPort:'field'},{id:'w4',from:'n_warp',fromPort:'geom',to:'n_display',toPort:'geom'},{id:'w5',from:'n_warp',fromPort:'geom',to:'n_emitter',toPort:'geom'},{id:'w6',from:'n_field',fromPort:'field',to:'n_emitter',toPort:'field'},{id:'w7',from:'n_warp',fromPort:'geom',to:'n_collision',toPort:'geom'},{id:'w8',from:'n_collision',fromPort:'events',to:'n_emitter',toPort:'events'}];
  const comp={id:'comp_main',name:'锻字 · 火',width:1920,height:1080,fps:30,duration:15,workArea:[0,15],background:'#0b1015',motionBlur:true,shutterAngle:180,shutterPhase:0,layers:[hammer,sparks,dust,hero,adjust,ring,plate,floor,architecture,keyLight,rimLight,impactLight,camera,controller,score,sfx],fields:[{id:'field_vortex',name:'旋涡场',type:'vortex',position:[0,.2,.1],radius:3.2,strength:.12,speed:.35,visible:true,anim:{}},{id:'field_pulse',name:'锤击脉冲',type:'distance',position:[.5,.5,.5],radius:1.8,strength:0,visible:false,anim:{'strength':[key(6.9,0),key(7.12,1),key(7.55,0),key(9.1,0),key(9.28,1),key(9.7,0),key(10.9,0),key(11.1,1),key(11.55,0)]}}],nodes,wires,impacts:[{t:7.12,pos:[.55,.43],strength:1},{t:9.28,pos:[-.36,.28],strength:.9},{t:11.1,pos:[.12,.6],strength:1.1}]};
  return {version:1,name:'锻字 · 火',activeComp:comp.id,selection:[hero.id],currentTime:6.45,playing:false,loop:true,snap:true,comps:[comp],view:'comp',bottom:'timeline',zoom:100,tool:'select',showGrid:true,showPaths:true,showHelpers:true,audioEnabled:true};
};

P.loadDefault=()=>{P.state=P.defaultProject();P.history=[];P.future=[];P.geometryCache.clear();P.dirtyGeometry=true;P.emit('project');P.emit('selection');P.emit('time')};
P.getGeometry=(layer,time=P.state.currentTime,comp=P.comp())=>{
  const g=layer.geometry||{};const text=layer.text?.content||'火';const depth=P.get(layer,'geometry.depth',time,comp),bevel=P.get(layer,'geometry.bevel',time,comp);const shapePaths=layer.anim?.['shape.paths']?.length?P.get(layer,'shape.paths',time,comp):(layer.shape?.paths||[]);
  const cacheKey=`${layer.id}|${g.kind}|${text}|${depth.toFixed(3)}|${bevel.toFixed(3)}|${JSON.stringify(g.repeater||{})}|${JSON.stringify(layer.shape||{})}|${JSON.stringify(shapePaths)}`;
  if(P.geometryCache.has(cacheKey))return P.geometryCache.get(cacheKey);
  let geom=null;
  if(g.kind==='extrude'){
    if(g.graphConnected===false){geom=G.box(1.2,1.2,.12);geom.contours={loops:[[[-.6,-.6],[.6,-.6],[.6,.6],[-.6,.6]]],bounds:{minX:-.6,maxX:.6,minY:-.6,maxY:.6}}}else{let contours;const gk='glyph|'+text+'|'+(layer.text?.weight||900);if(P.glyphCache.has(gk))contours=P.glyphCache.get(gk);else{contours=G.glyphContours(text,{height:3.8,weight:layer.text?.weight||900});P.glyphCache.set(gk,contours)}geom=G.extrude(contours.loops,Math.max(.012,depth),Math.max(0,bevel));geom.contours=contours}
  }else if(g.kind==='box')geom=G.box(g.size?.[0]||1,g.size?.[1]||1,g.size?.[2]||1);
  else if(g.kind==='sphere')geom=G.sphere(g.radius||1);
  else if(g.kind==='cylinder')geom=G.cylinder(g.radius||1,g.height||2);
  else if(g.kind==='torus')geom=G.torus(g.radius||2.35,g.tube||.035);
  else if(g.kind==='floor')geom=G.plane(40,40,true);
  else if(g.kind==='plate')geom=G.combine([G.cylinder(2.55,.14,72),G.cylinder(2.15,.05,72)]);
  else if(g.kind==='rig'){const parts=[G.torus(3.15,.055,100,8),G.torus(3.38,.025,100,6)];for(let i=-3;i<=3;i++){const b=G.box(.018,5.8,.035);const arr=b.positions;for(let j=0;j<arr.length;j+=3){arr[j]+=i*.68;arr[j+1]+=.2;arr[j+2]+=.1}parts.push(b)}geom=G.combine(parts)}
  else if(g.kind==='hammer'){const head=G.box(1.35,.58,.68),handle=G.cylinder(.085,1.9,16);const hp=handle.positions;for(let i=0;i<hp.length;i+=3)hp[i+1]+=1.15;geom=G.combine([head,handle]);const collar=G.cylinder(.13,.18,16);const cp=collar.positions;for(let i=0;i<cp.length;i+=3)cp[i+1]+=.62;geom=G.combine([geom,collar])}
  else if(layer.shape){const contours=G.rasterContours(shapePaths.map(p=>p.points),{height:layer.shape.height||3.2,operation:g.operation||'union'});geom=G.extrude(contours.loops,Math.max(.02,depth),Math.max(0,bevel));geom.contours=contours}
  else geom=G.box(1,1,.2);
  if(g.repeater&&g.repeater.count>1){const parts=[];for(let i=0;i<g.repeater.count;i++){const m=M.Mat.compose([i*g.repeater.offset[0],i*g.repeater.offset[1],i*g.repeater.offset[2]],[0,0,i*g.repeater.rotation],[g.repeater.scale[0]/100,g.repeater.scale[1]/100,g.repeater.scale[2]/100]);const copy={positions:new Float32Array(geom.positions.length),normals:new Float32Array(geom.normals),regions:geom.regions};if(geom.alphas)copy.alphas=new Float32Array(geom.alphas);for(let j=0;j<geom.positions.length;j+=3){const p=M.Mat.transformPoint(m,[geom.positions[j],geom.positions[j+1],geom.positions[j+2]]);copy.positions[j]=p[0];copy.positions[j+1]=p[1];copy.positions[j+2]=p[2]}parts.push(copy)}geom=G.combine(parts)}
  if(P.geometryCache.size>120)P.geometryCache.clear();P.geometryCache.set(cacheKey,geom);return geom;
};

P.worldMatrix=(layer,time=P.state.currentTime,comp=P.comp(),includeSelf=true)=>{
  const pos=P.get(layer,'transform.position',time,comp),rot=P.get(layer,'transform.rotation',time,comp),scale=P.get(layer,'transform.scale',time,comp),anchor=P.get(layer,'transform.anchor',time,comp);
  let local=layer.transform?.matrix?new Float32Array(layer.transform.matrix):M.Mat.compose(pos,rot,scale,anchor);if(!includeSelf)return local;
  if(layer.parent){const parent=comp.layers.find(l=>l.id===layer.parent);if(parent)local=M.Mat.multiply(P.worldMatrix(parent,time,comp,true),local)}return local;
};
P.cameraData=(time=P.state.currentTime,comp=P.comp())=>{
  const cam=comp.layers.find(l=>l.type==='camera'&&l.visible)||comp.layers.find(l=>l.type==='camera');if(!cam)return{position:[0,.3,9.5],target:[0,.1,0],fov:34,focus:9.5,aperture:0};
  const m=P.worldMatrix(cam,time,comp),position=[m[12],m[13],m[14]];let target=P.get(cam,'camera.target',time,comp)||[0,.1,0];if(cam.parent){const parent=comp.layers.find(l=>l.id===cam.parent);if(parent){const wm=M.Mat.transformPoint(P.worldMatrix(parent,time,comp),target);target=[wm[0],wm[1],wm[2]]}}return{position,target,fov:P.get(cam,'camera.fov',time,comp),focus:P.get(cam,'camera.focus',time,comp),aperture:P.get(cam,'camera.aperture',time,comp),layer:cam,matrix:m};
};
P.decompose=m=>{const sx=M.Vec.len([m[0],m[1],m[2]])||1,sy=M.Vec.len([m[4],m[5],m[6]])||1,sz=M.Vec.len([m[8],m[9],m[10]])||1;const ry=Math.atan2(m[8],m[10]),rx=Math.asin(M.clamp(-m[9]/sz,-1,1)),rz=Math.atan2(m[1]/sx,m[5]/sy);return{position:[m[12],m[13],m[14]],scale:[sx,sy,sz],rotation:[M.rad(rx),M.rad(ry),M.rad(rz)]}};
P.reparent=(layer,parentId)=>{const before=P.snapshot(),old=P.worldMatrix(layer);const parent=parentId?P.layer(parentId):null;if(parent===layer)return;let anc=parent;while(anc){if(anc.id===layer.id){UI.toast('不能形成父级循环');return}anc=anc.parent?P.layer(anc.parent):null}const next=parent?M.Mat.multiply(M.Mat.invert(P.worldMatrix(parent)),old):old;const d=P.decompose(next);layer.parent=parentId;layer.transform.matrix=Array.from(next);X.setBase(layer,'transform.position',d.position);X.setBase(layer,'transform.rotation',d.rotation);X.setBase(layer,'transform.scale',d.scale);P.commit(before);P.emit('change');P.emit('selection')};
P.addLayer=(type)=>{const names={shape:'形状图层',text:'文字图层',null:'空对象',adjust:'调整图层',precomp:'预合成',camera:'摄像机',light:'灯光',geometry:'三维几何',particle:'粒子系统',audio:'音色图层'};const extra={};if(type==='text'){extra.text={content:'火',font:'Microsoft YaHei / SimHei',fontSize:420,lineHeight:110,tracking:0,align:'center',weight:900};extra.geometry={kind:'extrude',depth:.35,bevel:.04,source:'glyph',repeater:{count:1,offset:[0,0,0],scale:[100,100,100],rotation:0},operation:'union'};extra.material={color:'#c47b45',metalness:.85,roughness:.3,emissive:'#ff6a20',emissiveIntensity:.2,opacity:100}}if(type==='shape'){extra.shape={kind:'rectangle',height:2.2,fill:'#63d7d0',stroke:'#d9ffff',strokeWidth:2,paths:[{id:M.uid('path'),closed:true,points:[[-.8,-.5],[.8,-.5],[.8,.5],[-.8,.5]]}]};extra.geometry={kind:'shape',depth:.12,bevel:.01,operation:'union'};extra.material={color:'#63d7d0',metalness:.25,roughness:.4,emissive:'#000000',emissiveIntensity:0,opacity:100}}if(type==='geometry'){extra.geometry={kind:'box'};extra.material={color:'#7d8b96',metalness:.8,roughness:.32,emissive:'#000000',emissiveIntensity:0,opacity:100}}if(type==='light'){extra.light={kind:'point',color:'#ffd7a1',intensity:20,position:[2,3,3],distance:12}}if(type==='camera'){extra.camera={fov:35,focus:9.5,aperture:1.5,target:[0,0,0]};extra.transform={anchor:[0,0,0],position:[0,0,9.5],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0}}if(type==='particle'){extra.particle={seed:1234,emitter:'point',rate:60,life:[1,2],speed:[1,3],size:[.02,.04],color:'#ffb454',colorEnd:'#ff4d16',gravity:[0,-4,0],trail:.1,trailWidth:1,collision:true,secondary:false}}if(type==='audio'){extra.audio={kind:'score',wave:'sine',volume:.2,tempo:90,root:55,notes:[0,7,12],duration:15}}
  const layer=P.newLayer(type,names[type]||type,extra);layer.outPoint=P.comp().duration;P.mutate(()=>{P.comp().layers.unshift(layer);P.state.selection=[layer.id]});P.emit('project');return layer};
P.deleteSelected=()=>{if(!P.state.selection.length)return;P.mutate(()=>{P.comp().layers=P.comp().layers.filter(l=>!P.state.selection.includes(l.id));for(const l of P.comp().layers)if(P.state.selection.includes(l.parent))l.parent=null;P.state.selection=[]});P.emit('project');P.emit('selection')};
P.duplicateSelected=()=>{const sels=P.selected();if(!sels.length)return;const before=P.snapshot(),copies=[];for(const l of sels){const c=M.deepClone(l);c.id=M.uid(l.type);c.name=l.name+' 副本';c.transform.position[0]+=24;c.transform.position[1]-=24;copies.push(c)}P.comp().layers.unshift(...copies);P.state.selection=copies.map(c=>c.id);P.commit(before);P.emit('project');P.emit('selection')};
P.precompose=()=>{const sels=P.selected();if(!sels.length)return;const before=P.snapshot(),included=new Map();const addWithAncestors=l=>{if(!l||included.has(l.id))return;included.set(l.id,l);if(l.parent)addWithAncestors(P.layer(l.parent))};sels.forEach(addWithAncestors);const id=M.uid('comp'),newComp={id,name:'预合成 '+sels.length+' 个图层',width:P.comp().width,height:P.comp().height,fps:P.comp().fps,duration:P.comp().duration,workArea:[0,P.comp().duration],background:'#000000',motionBlur:true,shutterAngle:180,shutterPhase:0,layers:P.comp().layers.filter(l=>included.has(l.id)).map(l=>M.deepClone(l)),fields:M.deepClone(P.comp().fields||[]),nodes:M.deepClone(P.comp().nodes||[]),wires:M.deepClone(P.comp().wires||[]),impacts:M.deepClone(P.comp().impacts||[])};P.state.comps.push(newComp);const pre=P.newLayer('precomp',newComp.name,{compId:id,startTime:0,timeRemap:[{t:0,v:0},{t:P.comp().duration,v:P.comp().duration}],transform:{anchor:[0,0,0],position:[0,0,0],scale:[1,1,1],rotation:[0,0,0],opacity:100,z:0},material:{color:'#ffffff',metalness:0,roughness:1,emissive:'#000000',emissiveIntensity:0,opacity:100}});const indices=sels.map(l=>P.comp().layers.indexOf(l));const min=Math.min(...indices);for(const l of included.values())if(!sels.includes(l))l.visible=false;P.comp().layers=P.comp().layers.filter(l=>!sels.includes(l));P.comp().layers.splice(min,0,pre);P.state.selection=[pre.id];P.commit(before);P.dirtyGeometry=true;P.emit('project');P.emit('selection')};
P.save=()=>{const blob=new Blob([JSON.stringify(P.state,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=P.state.name.replace(/[\\/:*?"<>|]/g,'_')+'.forge.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
P.load=json=>{const data=typeof json==='string'?JSON.parse(json):json;if(!data.comps||!data.comps.length)throw new Error('不是有效的 FORGE 工程');P.state=data;P.history=[];P.future=[];P.geometryCache.clear();P.dirtyGeometry=true;P.emit('project');P.emit('selection');P.emit('time')};
P.fieldValue=(field,prop,time=P.state.currentTime)=>{const v=field.anim?.[prop];if(v&&v.length)return X.keyframeValue({anim:field.anim},prop,time);return field[prop]};
P.deformPoint=(p,time,comp=P.comp(),layer=null)=>{
  let x=p[0],y=p[1],z=p[2];
  for(const f of comp.fields||[]){const strength=P.fieldValue(f,'strength',time);if(!strength)continue;const fp=P.fieldValue(f,'position',time)||f.position;const dx=x-fp[0],dy=y-fp[1],dz=z-(fp[2]||0),d=Math.hypot(dx,dy,dz),r=P.fieldValue(f,'radius',time)||f.radius||3;if(d>r)continue;const fall=Math.pow(1-d/r,2);if(f.type==='vortex'){const a=strength*fall*(1+Math.sin(time*P.fieldValue(f,'speed',time)*2.4)*.25);const ox=x;x+=(-dy)*a;y+=dx*a;z+=Math.sin(d*3-time*2)*a*.18}else if(f.type==='noise'){const n=M.noise2(x*1.3+time*.3,y*1.3-time*.2);x+=n*strength*fall;y+=M.noise2(y*1.5-time*.25,x*1.2)*strength*fall;z+=M.noise2(z*2+time*.2,x*2)*strength*fall}else{const k=strength*fall*.4;x+=dx*k;y+=dy*k;z+=dz*k}}
  if(layer?.pins){const weights=[];let sum=0;for(const pin of layer.pins){const px=P.pinValue(layer,pin,'x',time,comp),py=P.pinValue(layer,pin,'y',time,comp);const d2=(x-pin.base[0])**2+(y-pin.base[1])**2,r=P.fieldValue(pin,'radius',time)||pin.radius||.7;const w=Math.exp(-d2/(2*r*r));weights.push({dx:px-pin.base[0],dy:py-pin.base[1],w});sum+=w}if(sum>.0001){for(const q of weights){x+=q.dx*q.w/sum;y+=q.dy*q.w/sum}}}
  return [x,y,z];
};
P.pinValue=(layer,pin,axis,time=P.state.currentTime,comp=P.comp())=>{const i=layer.pins.indexOf(pin),path=`pin${i}.${axis}`,keys=layer.pinAnim?.[path];if(keys&&keys.length)return X.keyframeValue({anim:layer.pinAnim},path,time);return pin[axis==='x'?'target':'target']?.[axis==='x'?0:1]??pin.base[axis==='x'?0:1]};
P.deformedGeometry=(layer,time,comp=P.comp())=>{
  const base=P.getGeometry(layer,time,comp);let g=base;const deformable=layer.type==='text'||layer.geometry?.deformable;
  if(deformable&&(layer.pins||(comp.fields||[]).some(f=>P.fieldValue(f,'strength',time)))){g=G.deform(base,p=>P.deformPoint(p,time,comp,layer));for(const impact of comp.impacts||[]){const dt=time-impact.t;if(dt<0||dt>1.4)continue;const pos=impact.pos,strength=impact.strength;g=G.deform(g,p=>{const d=Math.hypot(p[0]-pos[0],p[1]-pos[1]);if(d>1.25)return p;const envelope=Math.exp(-d*d/(.36))*Math.exp(-dt*3.1);const wave=Math.sin(d*9-dt*19)*envelope*strength*.25;return [p[0]+(p[0]-pos[0])*envelope*.055,p[1]+(p[1]-pos[1])*envelope*.055,p[2]-Math.abs(wave)-envelope*.12]})}}
  const ta=layer.text?.animator;if(layer.type==='text'&&ta?.enabled&&base.bounds){const b=base.bounds,w=b.maxX-b.minX,h=b.maxY-b.minY,cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2,unit=ta.unit||'char',count=unit==='line'?Math.max(1,String(layer.text.content||'火').split('\n').length):unit==='word'?Math.max(1,String(layer.text.content||'火').trim().split(/\s+/).length):Math.max(1,[...String(layer.text.content||'火').replace(/\n/g,'')].length),start=ta.start??0,end=ta.end??100,soft=ta.soft??20,off=ta.offset||[0,30],rot=M.deg(ta.rotation||0),sc=(ta.scale??100)/100,taOpacity=M.clamp((ta.opacity??100)/100,0,1);g=G.deform(g,p=>{let idx=0;if(unit==='line')idx=Math.min(count-1,Math.floor((b.maxY-p[1])/h*count));else idx=Math.min(count-1,Math.floor((p[0]-b.minX)/w*count));const order=count<=1?100:idx/(count-1)*100,amount=1-M.smooth(start-soft/2,end+soft/2,order);if(amount<.001)return p;const center=unit==='line'?[cx,b.maxY-(idx+.5)/count*h]:[b.minX+(idx+.5)/count*w,cy],dx=p[0]-center[0],dy=p[1]-center[1],c=Math.cos(rot*amount),s=Math.sin(rot*amount),scale=1+(sc-1)*amount;return[center[0]+(dx*c-dy*s)*scale+off[0]*amount,center[1]+(dx*s+dy*c)*scale+off[1]*amount,p[2],1-(1-taOpacity)*amount]})}
  return g;
};
global.P=P;
})(window);
