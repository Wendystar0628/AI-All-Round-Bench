/* 铸帧 ForgeFrame · 「锻字」15 秒示例工程
   主题：汉字「金」从笔画写成 → 炽热金属字块 → 三次锤击锻打 → 冷却定型。
   全部内容由普通图层、节点图、关键帧、表达式、材质与粒子模拟生成，
   与空工程共用同一套编辑 / 求值 / 渲染机制。修改「源字」文字即可整体再生成。 */
"use strict";
(function(){
const FF=window.FF, P=FF.P, K=FF.K;

/* 关键帧助手：可指定进入/离开缓动 */
function key(t,v,eo,ei){
  const k=K(t,v,'bez');
  if(eo) k.eo=eo.slice();
  if(ei) k.ei=ei.slice();
  return k;
}
function keys(p,list){ p.keys=list; p.value=FF.cloneVal(list[0].v); return p; }
const EASE=[0.42,0.42], IN=[0.55,0], OUT=[0.3,1];

function build(){
  const proj=FF.makeProject('锻字 · 示例工程');
  const DUR=15, FPS=30, W=1280, H=720;

  /* ================= 节点图 ================= */
  // 金字几何：文字轮廓 → 挤出（深度/倒角由几何图层属性驱动）
  const gChar=FF.makeGraph('金字几何');
  const nGlyph=FF.makeNode('textGlyph',60,80);
  nGlyph.params.textLayer='源字'; nGlyph.params.text=P('text','金'); nGlyph.params.size=P('num',400);
  const nCharEx=FF.makeNode('extrude',360,80);
  nCharEx.inputs.in={node:nGlyph.id,port:'out'};
  gChar.nodes.push(nGlyph,nCharEx);
  proj.nodeGraphs.push(gChar);

  // 锤几何：锤头 + 锤柄 → 合并 → 挤出
  const gHammer=FF.makeGraph('锤几何');
  const nHead=FF.makeNode('rect',40,40);
  nHead.params.size=P('vec2',[150,92]); nHead.params.roundness=P('num',10); nHead.params.position=P('vec2',[0,0]);
  const nHandle=FF.makeNode('rect',40,200);
  nHandle.params.size=P('vec2',[27,252]); nHandle.params.roundness=P('num',6); nHandle.params.position=P('vec2',[0,-160]);
  const nHMerge=FF.makeNode('merge',300,110);
  nHMerge.inputs.a={node:nHead.id,port:'out'}; nHMerge.inputs.b={node:nHandle.id,port:'out'};
  const nHEx=FF.makeNode('extrude',520,110);
  nHEx.params.depth=P('num',92); nHEx.params.bevel=P('num',6);
  nHEx.inputs.in={node:nHMerge.id,port:'out'};
  gHammer.nodes.push(nHead,nHandle,nHMerge,nHEx);
  proj.nodeGraphs.push(gHammer);

  // 砧座几何：台面 + 腰 + 底座
  const gAnvil=FF.makeGraph('砧座几何');
  const nTop=FF.makeNode('rect',40,30);
  nTop.params.size=P('vec2',[560,72]); nTop.params.roundness=P('num',8);
  const nWaist=FF.makeNode('rect',40,170);
  nWaist.params.size=P('vec2',[300,92]); nWaist.params.roundness=P('num',4); nWaist.params.position=P('vec2',[0,76]);
  const nBase=FF.makeNode('rect',40,310);
  nBase.params.size=P('vec2',[430,62]); nBase.params.roundness=P('num',6); nBase.params.position=P('vec2',[0,142]);
  const nAMerge=FF.makeNode('merge',300,170);
  nAMerge.inputs.a={node:nTop.id,port:'out'}; nAMerge.inputs.b={node:nWaist.id,port:'out'};
  const nAMerge2=FF.makeNode('merge',480,220);
  nAMerge2.inputs.a={node:nAMerge.id,port:'out'}; nAMerge2.inputs.b={node:nBase.id,port:'out'};
  const nAEx=FF.makeNode('extrude',680,220);
  nAEx.params.depth=P('num',260); nAEx.params.bevel=P('num',8);
  nAEx.inputs.in={node:nAMerge2.id,port:'out'};
  gAnvil.nodes.push(nTop,nWaist,nBase,nAMerge,nAMerge2,nAEx);
  proj.nodeGraphs.push(gAnvil);

  // 地面几何
  const gFloor=FF.makeGraph('地面几何');
  const nFloor=FF.makeNode('rect',60,80);
  nFloor.params.size=P('vec2',[2400,1600]); nFloor.params.roundness=P('num',0);
  const nFEx=FF.makeNode('extrude',340,80);
  nFEx.params.depth=P('num',6); nFEx.params.bevel=P('num',0);
  nFEx.inputs.in={node:nFloor.id,port:'out'};
  gFloor.nodes.push(nFloor,nFEx);
  proj.nodeGraphs.push(gFloor);

  /* ================= 背景预合成 ================= */
  const bgComp=FF.makeComp('氛围背景',W,H,FPS,DUR);
  bgComp.bg=[0,0,0,0];
  const bgGlow=FF.makeLayer('shape','炉光');
  {
    const it=FF.makeShapeItem('ellipse');
    it.size=P('vec2',[1150,540]); it.position=P('vec2',[0,0]);
    it.fill.color=P('color',[0.52,0.21,0.06]);
    it.fill.color2=P('color',[0.02,0.01,0.02]);
    it.fill.gradRadius=580;
    bgGlow.shapes.push(it);
    bgGlow.transform.position.value=[640,780];
    bgGlow.blend='add';
    // 跨合成引用 + valueAtTime：背景炉光跟随主合成炉火强度
    bgGlow.transform.opacity.expr='clamp(comp("锻字").layer("炉火").light.intensity.valueAtTime(time)*0.55,0,100)';
    bgGlow.transform.opacity.exprOn=true;
  }
  const bgGrad=FF.makeLayer('shape','底渐变');
  {
    const it=FF.makeShapeItem('ellipse');
    it.size=P('vec2',[2300,1650]);
    it.fill.color=P('color',[0.11,0.08,0.08]);
    it.fill.color2=P('color',[0.015,0.02,0.035]);
    it.fill.gradRadius=950;
    bgGrad.shapes.push(it);
    bgGrad.transform.position.value=[640,400];
  }
  bgComp.layers.push(bgGlow,bgGrad);
  proj.comps.push(bgComp);

  /* ================= 主合成 ================= */
  const comp=FF.makeComp('锻字',W,H,FPS,DUR);
  comp.bg=[0.015,0.02,0.035,1];
  comp.workArea=[0,DUR];
  comp.motionBlur={enabled:true,shutterAngle:180,phase:0};
  proj.comps.push(comp);

  const L=[]; // 按索引 0=最上层收集

  /* ---- 0 冷却调色（调整层） ---- */
  const adj=FF.makeLayer('adjustment','冷却调色');
  {
    const e=FF.makeEffect('hsl');
    keys(e.saturation,[key(11,0),key(13.2,-18),key(15,-18)]);
    keys(e.lightness,[key(11,0),key(13.2,2),key(15,2)]);
    adj.effects.push(e);
    adj.inPoint=11; adj.outPoint=DUR;
  }
  L.push(adj);

  /* ---- 1 火花（粒子：表面发射 + 三次爆发 + 碰撞 + 拖尾） ---- */
  const sparks=FF.makeLayer('particles','火花');
  {
    const p=sparks.particles;
    p.seed=11;
    p.gravity=P('vec3',[0,460,0]); p.drag=P('num',0.55);
    p.sizeStart=P('num',8); p.sizeEnd=P('num',1.2);
    p.opacityStart=P('num',100); p.opacityEnd=P('num',0);
    p.colorStops=[[0,[1,1,0.95]],[0.2,[1,0.78,0.3]],[0.6,[0.95,0.32,0.08]],[1,[0.3,0.07,0.02]]];
    p.restitution=P('num',0.42); p.friction=P('num',0.65);
    p.hitFlash=true; p.hitLifeLoss=P('num',0.1); p.secondary=P('num',1);
    p.trails={enabled:true,length:P('num',9),width:P('num',2.4),fade:P('num',1.7),color:P('color',[1,0.55,0.18])};
    p.emitters.push({
      kind:'surface', sourceLayer:'金字', enabled:true,
      rate:keys(P('num',0),[key(0,0),key(6.85,0),key(7.1,36),key(10.9,30),key(11.3,0),key(15,0)]),
      speed:P('num',175), life:P('num',0.95), spread:55, direction:[0,-0.5,1],
      offset:[0,0,0], inherit:0.25, window:[6.85,11.35],
      bursts:[
        {t:7.4,count:70,speed:520,dir:[0.25,-0.85,0.45],spread:1.0,life:1.15,pos:[70,-130,42],area:26},
        {t:8.8,count:75,speed:540,dir:[-0.35,-0.8,0.45],spread:1.05,life:1.2,pos:[-60,-30,42],area:26},
        {t:10.2,count:85,speed:560,dir:[0.2,-0.8,0.5],spread:1.1,life:1.25,pos:[30,100,42],area:28},
      ],
    });
    sparks.motionBlur=true;
  }
  L.push(sparks);

  /* ---- 2 蒸汽（淬火） ---- */
  const steam=FF.makeLayer('particles','蒸汽');
  {
    const p=steam.particles;
    p.seed=23;
    p.gravity=P('vec3',[0,-70,0]); p.drag=P('num',1.4);
    p.sizeStart=P('num',12); p.sizeEnd=P('num',34);
    p.opacityStart=P('num',30); p.opacityEnd=P('num',0);
    p.colorStops=[[0,[0.8,0.82,0.85]],[1,[0.45,0.47,0.5]]];
    p.additive=false;
    p.emitters.push({
      kind:'surface', sourceLayer:'金字', enabled:true,
      rate:keys(P('num',0),[key(0,0),key(11.15,0),key(11.5,55),key(12.6,40),key(13.4,0),key(15,0)]),
      speed:P('num',85), life:P('num',2.3), spread:35, direction:[0,-1,0.25],
      offset:[0,0,0], inherit:0.1, window:[11.15,13.5], bursts:[],
    });
  }
  L.push(steam);

  /* ---- 3 余烬（环境粒子） ---- */
  const embers=FF.makeLayer('particles','余烬');
  {
    const p=embers.particles;
    p.seed=5;
    p.gravity=P('vec3',[0,-42,0]); p.drag=P('num',0.9); p.wind=P('vec3',[14,0,8]);
    p.sizeStart=P('num',3.2); p.sizeEnd=P('num',0.4);
    p.opacityStart=P('num',70); p.opacityEnd=P('num',0);
    p.colorStops=[[0,[1,0.6,0.2]],[0.6,[0.9,0.3,0.08]],[1,[0.4,0.1,0.03]]];
    const em={
      kind:'point', enabled:true,
      rate:keys(P('num',22),[key(0,22),key(6.5,26),key(7.4,34),key(11,20),key(12.6,0),key(15,0)]),
      speed:P('num',55), life:P('num',3.2), spread:70, direction:[0,-1,0],
      offset:[0,380,0], inherit:0, bursts:[],
    };
    em.rate.expr='value>0.5?value+wiggle(1.3,5):0'; em.rate.exprOn=true;
    p.emitters.push(em);
  }
  L.push(embers);

  /* ---- 4 锤（三维几何，旋转由控制器表达式驱动） ---- */
  const hammer=FF.makeLayer('geo','锤');
  {
    hammer.geo.graphId=gHammer.id; hammer.geo.outputNode=nHEx.id; hammer.geo.useOwnExtrude=false;
    hammer.transform.anchor=P('vec3',[0,-270,0]);
    const m=hammer.geo.material;
    m.baseColor=P('color',[0.4,0.42,0.46]); m.metallic=P('num',90); m.roughness=P('num',38);
    hammer.transform.rotationZ.expr='thisComp.layer("锤控制器").transform.rotation';
    hammer.transform.rotationZ.exprOn=true;
    hammer.motionBlur=true;
    const rest=[330,-40,190];
    const poses=[
      [0,rest],[6.55,rest],
      [6.6,[280,-380,200]],[7.02,[300,-430,230]],[7.4,[166,-449,75]],[7.53,[200,-360,140]],[7.9,[240,-330,170]],
      [8.0,[280,-380,200]],[8.42,[300,-430,230]],[8.8,[18,-352,75]],[8.93,[200,-360,140]],[9.3,[240,-330,170]],
      [9.4,[280,-380,200]],[9.82,[300,-430,230]],[10.2,[94,-224,75]],[10.33,[200,-360,140]],[10.7,[240,-330,170]],
      [11.0,[330,-160,170]],[11.7,rest],[15,rest],
    ];
    const pk=poses.map(([t,v],i)=>{
      const nxt=poses[i+1];
      let eo=null,ei=null;
      // 蓄力→击打：加速；击打→回弹：快速减速
      if(nxt){
        const dt=nxt[0]-t;
        if(dt<0.4&&dt>0.05&&nxt[2]===75){ eo=IN; }
        if(v[2]===75){ eo=[0,0.5]; }
      }
      if(t===7.4||t===8.8||t===10.2) ei=[1,1];
      if(t===7.53||t===8.93||t===10.33) ei=OUT;
      return key(t,v,eo,ei);
    });
    keys(hammer.transform.position,pk);
  }
  L.push(hammer);

  /* ---- 5 金字（主角：文字轮廓挤出 + 材质动画 + 图钉变形 + 热浪场） ---- */
  const gold=FF.makeLayer('geo','金字');
  {
    gold.geo.graphId=gChar.id; gold.geo.outputNode=nCharEx.id; gold.geo.useOwnExtrude=true;
    gold.transform.position=P('vec3',[0,10,0]);
    gold.motionBlur=true;
    keys(gold.geo.depth,[key(0,2),key(4.3,2),key(6.1,62),key(15,62)]);
    keys(gold.geo.bevel,[key(0,0),key(4.3,0),key(6.1,5),key(15,5)]);
    keys(gold.geo.bend,[key(0,0),key(7.3,0),key(7.5,3.5),key(8.1,1.8),key(8.9,4.5),key(9.5,2.6),key(10.3,5.5),key(11.2,3.2),key(15,2.8)]);
    keys(gold.geo.twist,[key(0,0),key(7.3,0),key(7.5,1.5),key(8.1,0.5),key(8.9,-1.8),key(9.5,-0.6),key(10.3,2.2),key(11.2,1),key(15,0.8)]);
    const m=gold.geo.material;
    keys(m.baseColor,[key(4.1,[0.32,0.14,0.08]),key(6.5,[0.36,0.16,0.09]),key(11.4,[0.5,0.34,0.24]),key(13.2,[0.68,0.7,0.74]),key(15,[0.68,0.7,0.74])]);
    keys(m.metallic,[key(4.1,72),key(6.5,88),key(13.2,92),key(15,92)]);
    keys(m.roughness,[key(4.1,58),key(6.5,46),key(11.4,40),key(13.2,30),key(15,30)]);
    keys(m.emissive,[key(4.1,[1,0.3,0.05]),key(6.5,[1,0.36,0.07]),key(11.3,[0.9,0.22,0.04]),key(12.7,[0.2,0.04,0.01]),key(13.5,[0,0,0]),key(15,[0,0,0])]);
    keys(m.emissiveStrength,[key(0,0),key(4.0,0),key(5.1,42),key(6.5,58),
      key(7.42,125),key(7.95,66),key(8.82,135),key(9.35,70),key(10.22,145),key(10.75,76),
      key(11.3,52),key(12.7,14),key(13.5,0),key(15,0)]);
    m.emissiveStrength.expr='value>0.5?value+wiggle(6.5,6):0'; m.emissiveStrength.exprOn=true;
    keys(gold.transform.opacity,[key(0,0),key(4.15,0),key(5.15,100),key(15,100)]);
    // 三处锻打图钉（局部坐标，随锤击塑性变形）
    const pinDefs=[
      {base:[70,-140,25],r:120,hit:7.4,dent:[60,-126,-10],set:[63,-131,2],rot:[0,7,3]},
      {base:[-60,-40,25],r:110,hit:8.8,dent:[-68,-28,-9],set:[-65,-32,3],rot:[0,-6,-2.5]},
      {base:[30,90,25],r:115,hit:10.2,dent:[24,102,-9],set:[26,99,3],rot:[0,5,2]},
    ];
    for(const pd of pinDefs){
      gold.geo.pins.push({
        base:pd.base.slice(), radius:pd.r, enabled:true,
        pos:keys(P('vec3',pd.base.slice()),[key(0,pd.base.slice()),key(pd.hit-0.04,pd.base.slice()),
          key(pd.hit+0.04,pd.dent,IN,[1,1]),key(pd.hit+0.45,pd.set,OUT),key(15,pd.set)]),
        rotation:keys(P('num',0),[key(0,0),key(pd.hit-0.04,0),key(pd.hit+0.04,pd.rot[1]),key(pd.hit+0.45,pd.rot[2]),key(15,pd.rot[2])]),
        scale:P('num',100),
      });
    }
  }
  L.push(gold);

  /* ---- 6 砧座 ---- */
  const anvil=FF.makeLayer('geo','砧座');
  {
    anvil.geo.graphId=gAnvil.id; anvil.geo.outputNode=nAEx.id; anvil.geo.useOwnExtrude=false;
    anvil.transform.position=P('vec3',[0,250,0]);
    const m=anvil.geo.material;
    m.baseColor=P('color',[0.13,0.14,0.17]); m.metallic=P('num',85); m.roughness=P('num',62);
  }
  L.push(anvil);

  /* ---- 7 地面 ---- */
  const floor=FF.makeLayer('geo','地面');
  {
    floor.geo.graphId=gFloor.id; floor.geo.outputNode=nFEx.id; floor.geo.useOwnExtrude=false;
    floor.transform.position=P('vec3',[0,436,0]);
    floor.transform.rotationX=P('num',90);
    const m=floor.geo.material;
    m.baseColor=P('color',[0.045,0.05,0.065]); m.metallic=P('num',20); m.roughness=P('num',88);
  }
  L.push(floor);

  /* ---- 8 主光（平行光，投影） ---- */
  const keyLight=FF.makeLayer('light','主光');
  {
    keyLight.light.lightType='parallel';
    keyLight.transform.position=P('vec3',[-420,-520,620]);
    keyLight.light.target=P('vec3',[0,60,0]);
    keyLight.light.color=P('color',[0.85,0.9,1]);
    keyLight.light.intensity=P('num',95);
    keyLight.light.castsShadow=true;
  }
  L.push(keyLight);

  /* ---- 9 炉火（点光，强度表达式闪烁） ---- */
  const forgeLight=FF.makeLayer('light','炉火');
  {
    forgeLight.transform.position=P('vec3',[0,430,280]);
    forgeLight.light.color=P('color',[1,0.42,0.12]);
    keys(forgeLight.light.intensity,[key(0,95),key(4,100),key(6.5,115),key(7.4,125),key(8.8,115),
      key(10.2,135),key(11.3,90),key(12.6,35),key(13.8,18),key(15,16)]);
    forgeLight.light.intensity.expr='value+wiggle(7,5)'; forgeLight.light.intensity.exprOn=true;
  }
  L.push(forgeLight);

  /* ---- 10 轮廓光 ---- */
  const rimLight=FF.makeLayer('light','轮廓光');
  {
    rimLight.transform.position=P('vec3',[430,-180,-400]);
    rimLight.light.color=P('color',[0.35,0.55,1]);
    keys(rimLight.light.intensity,[key(0,55),key(6.5,70),key(11,80),key(13.5,65),key(15,65)]);
  }
  L.push(rimLight);

  /* ---- 11 冲击光（父级=金字，随锤击闪烁） ---- */
  const hitLight=FF.makeLayer('light','冲击光');
  {
    hitLight.parent=gold.id;
    hitLight.light.color=P('color',[1,0.75,0.4]);
    keys(hitLight.transform.position,[key(0,[70,-140,90]),key(7.3,[70,-140,90]),
      key(8.7,[-60,-40,90]),key(10.1,[30,90,90]),key(15,[30,90,90])]);
    keys(hitLight.light.intensity,[key(0,0),key(7.32,0),key(7.4,320),key(7.6,40),key(7.9,0),
      key(8.72,0),key(8.8,340),key(9.0,40),key(9.3,0),
      key(10.12,0),key(10.2,360),key(10.4,45),key(10.7,0),key(15,0)]);
  }
  L.push(hitLight);

  /* ---- 12 热浪（噪声场：同时作用于金字顶点与火花运动） ---- */
  const heat=FF.makeLayer('field','热浪');
  {
    heat.parent=gold.id;
    heat.field.fieldType='noise';
    heat.transform.position=P('vec3',[0,-10,60]);
    heat.field.radius=P('num',320); heat.field.freq=P('num',1.6);
    keys(heat.field.strength,[key(0,0),key(4.3,0),key(5.3,9),key(11,9),key(12.6,0),key(15,0)]);
    heat.field.strength.expr='value>0.5?value+wiggle(2.2,2.5):0'; heat.field.strength.exprOn=true;
  }
  L.push(heat);
  gold.geo.fields.push({layerId:heat.id,strength:P('num',1)});
  sparks.particles.fields.push({layerId:heat.id});
  sparks.particles.collideWith=[gold.id,anvil.id,floor.id];
  steam.particles.collideWith=[];

  /* ---- 13 锤控制器（空对象，旋转关键帧驱动锤表达式） ---- */
  const ctrl=FF.makeLayer('null','锤控制器');
  {
    ctrl.transform.position=P('vec2',[640,600]);
    const rot=[[0,18],[6.55,18],[6.6,-25],[7.02,-38],[7.4,12],[7.53,-8],[7.9,-15],
      [8.0,-25],[8.42,-38],[8.8,8],[8.93,-8],[9.3,-15],
      [9.4,-25],[9.82,-38],[10.2,5],[10.33,-8],[10.7,-15],
      [11.0,8],[11.7,18],[15,18]];
    keys(ctrl.transform.rotation,rot.map(([t,v],i)=>{
      let eo=null,ei=null;
      const nxt=rot[i+1];
      if(nxt&&nxt[0]-t<0.4&&nxt[0]-t>0.05&&(nxt[1]===12||nxt[1]===8||nxt[1]===5)) eo=IN;
      if(v===12||v===8&&t===8.8||v===5) eo=[0,0.5];
      if(t===7.4||t===8.8||t===10.2) ei=[1,1];
      if(t===7.53||t===8.93||t===10.33) ei=OUT;
      return key(t,v,eo,ei);
    }));
  }
  L.push(ctrl);

  /* ---- 14 摄像机（推拉 + 环绕 + 冲击抖动表达式 + 景深） ---- */
  const cam=FF.makeLayer('camera','摄像机');
  {
    keys(cam.transform.position,[
      key(0,[0,0,1060]),key(3.9,[0,0,989]),key(4.7,[180,-120,950]),key(6.3,[300,-170,880]),
      key(7.0,[250,-130,800]),key(11.1,[245,-125,805]),key(12.7,[170,-80,1000]),
      key(13.9,[150,-70,1080]),key(15,[150,-70,1080])]);
    cam.transform.position.expr=[
      'var hits=[7.4,8.8,10.2]; var s=0;',
      'for(var i=0;i<hits.length;i++){ var d=time-hits[i]; if(d>=0&&d<0.45){ s=Math.max(s,1-d/0.45); } }',
      'value+wiggle(22,16*s)',
    ].join('\n');
    cam.transform.position.exprOn=true;
    keys(cam.camera.target,[key(0,[0,0,0]),key(6.3,[0,5,0]),key(7.0,[0,10,0]),key(11.1,[0,10,0]),key(13.9,[0,15,0]),key(15,[0,15,0])]);
    keys(cam.camera.fov,[key(0,40),key(6.3,40),key(7.0,37),key(11.1,37),key(13.0,40),key(15,40)]);
    keys(cam.camera.focusDistance,[key(0,1060),key(3.9,989),key(4.7,950),key(6.3,880),key(7.0,810),key(11.1,815),key(12.7,1000),key(13.9,1090),key(15,1090)]);
    keys(cam.camera.aperture,[key(0,0),key(6.5,0),key(7.1,13),key(11.0,13),key(11.8,0),key(15,0)]);
  }
  L.push(cam);

  /* ---- 15 书写（笔画逐一出现，引用源字） ---- */
  const writing=FF.makeLayer('shape','书写');
  {
    writing.transform.position=P('vec2',[640,370]);
    writing.transform.anchor=P('vec2',[50,50]);
    writing.transform.scale=P('vec2',[400,400]);
    // 24 个笔画槽：按源字实际笔画数自适应书写节奏，换字后整体再生成
    for(let i=0;i<24;i++){
      const it=FF.makeShapeItem('strokeRef');
      it.sourceLayer='源字'; it.strokeIndex=i; it.name='笔画 '+(i+1);
      it.fill.color=P('color',[1,0.62,0.2]);
      it.write=P('num',0);
      it.write.expr='var n=Math.max(1,strokeCount(thisComp.layer("源字").text.content));\nvar s=0.35+'+i+'*(3.3/n);\nclamp((time-s)/0.38,0,1)*100';
      it.write.exprOn=true;
      writing.shapes.push(it);
    }
    const glow=FF.makeEffect('glow');
    glow.threshold=P('num',0.3); glow.radius=P('num',16); glow.intensity=P('num',1.15);
    glow.color=P('color',[1,0.5,0.15]);
    writing.effects.push(glow);
    keys(writing.transform.opacity,[key(0,100),key(4.5,100),key(5.3,0),key(15,0)]);
  }
  L.push(writing);

  /* ---- 16 字稿（淡色底稿，第 0 帧即成立） ---- */
  const ghost=FF.makeLayer('shape','字稿');
  {
    ghost.transform.position=P('vec2',[640,370]);
    ghost.transform.anchor=P('vec2',[50,50]);
    ghost.transform.scale=P('vec2',[400,400]);
    for(let i=0;i<24;i++){
      const it=FF.makeShapeItem('strokeRef');
      it.sourceLayer='源字'; it.strokeIndex=i; it.name='底稿 '+(i+1);
      it.fill.color=P('color',[0.5,0.55,0.62]);
      it.write=P('num',100);
      ghost.shapes.push(it);
    }
    keys(ghost.transform.opacity,[key(0,14),key(3.9,14),key(4.6,0),key(15,0)]);
  }
  L.push(ghost);

  /* ---- 17 氛围背景（预合成引用） ---- */
  const bgRef=FF.makeLayer('precomp','氛围背景');
  bgRef.compId=bgComp.id; bgRef.startTime=0;
  bgRef.transform.position=P('vec2',[0,0]);
  L.push(bgRef);

  /* ---- 18 源字（文字数据源，隐藏；修改内容即整体再生成） ---- */
  const srcText=FF.makeLayer('text','源字');
  srcText.visible=false;
  srcText.text.content=P('text','金');
  srcText.text.fontSize=P('num',400);
  srcText.transform.position=P('vec2',[640,370]);
  L.push(srcText);

  /* ---- 19-24 音色图层 ---- */
  const drone=FF.makeLayer('audio','氛围');
  {
    drone.audio.instrument='drone';
    keys(drone.audio.amp,[key(0,0),key(0.8,30),key(4,38),key(6.5,50),key(7.4,62),key(8.8,58),key(10.2,66),key(11.3,40),key(12.8,22),key(14,10),key(15,8)]);
    keys(drone.audio.freq,[key(0,52),key(6.5,55),key(7.4,62),key(11,55),key(13,48),key(15,45)]);
    keys(drone.audio.filter,[key(0,240),key(4,400),key(6.5,900),key(7.4,1600),key(11,1200),key(12.5,500),key(14,260),key(15,240)]);
  }
  L.push(drone);
  const brush=FF.makeLayer('audio','笔触');
  {
    brush.audio.instrument='brush';
    brush.audio.events=[];
    for(let i=0;i<8;i++) brush.audio.events.push({t:0.35+i*0.42,vel:0.65,note:620+i*55});
  }
  L.push(brush);
  const hitSnd=FF.makeLayer('audio','锤击');
  {
    hitSnd.audio.instrument='hit';
    hitSnd.audio.freq=P('num',170); hitSnd.audio.decay=P('num',1.5);
    hitSnd.audio.tone=P('num',0.55); hitSnd.audio.noise=P('num',0.45); hitSnd.audio.filter=P('num',2400);
    hitSnd.audio.events=[{t:7.4,vel:1.25},{t:8.8,vel:1.3},{t:10.2,vel:1.4}];
  }
  L.push(hitSnd);
  const whoosh=FF.makeLayer('audio','挥锤');
  {
    whoosh.audio.instrument='whoosh';
    whoosh.audio.events=[{t:7.02,vel:0.8,dur:0.36},{t:8.42,vel:0.85,dur:0.36},{t:9.82,vel:0.9,dur:0.36}];
  }
  L.push(whoosh);
  const hiss=FF.makeLayer('audio','淬火');
  {
    hiss.audio.instrument='hiss';
    hiss.audio.events=[{t:11.25,vel:0.85,dur:2.6}];
  }
  L.push(hiss);
  const bell=FF.makeLayer('audio','定型');
  {
    bell.audio.instrument='bell';
    bell.audio.freq=P('num',523); bell.audio.decay=P('num',2.4);
    bell.audio.events=[{t:13.55,vel:0.7,note:523}];
  }
  L.push(bell);

  comp.layers=L;
  proj.comps=[comp,bgComp];
  return proj;
}

FF.Demo={build};
})();
