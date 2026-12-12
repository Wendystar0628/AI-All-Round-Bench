// 构建初始虚拟盘上的场景数据
export function hangar(){
 let nodes=[],terrain=[],blocks=[],seed=98,r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const materials={plum:['#6222b2',.28,.38],violet:['#8b41d9',.32,.27],night:['#311654',.35,.45],gold:['#ffbf0b',.3,.28],lemon:['#ffe240',.3,.15],glass:['#103755',.13,.56],light:['#70deef',.24,.5],iron:['#263344',.41,.72],rubber:['#171429',.86,.08],steel:['#c1d6e0',.3,.7],snow:['#fcf3d7'],red:['#f84827'],lamp:['#fff9dc',.3,.1,'#ffce70'],green:['#42ff9d',.2,.1,'#22ff79'],slate:['#556578'],ash:['#96a6ab'],pine:['#216851'],fir:['#33855e'],leaf:['#75ac48'],rock:['#7f9ca0'],peak:['#aec5c4'],earth:['#a5bc5b'],grass:['#92af51'],bark:['#815441'],mint:['#548f89']}
 let group='body',id='机身',pi=Math.PI
 function put(g,m,p,s=[1,1,1],rot=[0,0,0],ext={}){nodes.push({group,id,g,m,p,s,rot,...ext})}
 const box=(...a)=>put('box',...a),ell=(...a)=>put('sphere',...a),tube=(m,a,b,r,t=r)=>put('tube',m,a,[r,t,1],[0,0,0],{b})
 const z=[0,0,0]
 let shell=[[-2.12,.02,.28,.35],[-1.71,.02,.63,.69],[-1.06,0,.91,.93],[.42,0,1,1],[1.05,-.035,.94,.94],[1.52,-.14,.82,.81],[1.95,-.27,.62,.59],[2.22,-.38,.38,.36],[2.31,-.43,.06,.09]]
 function skin(m,sections,a,b,scale=1,label){
 let pts=[],uv=[],idx=[]
 sections.forEach(([x,y,w,h],j)=>{for(let i=0;i<=16;i++){let th=a+(b-a)*i/16,k=pts.length/3;pts.push(x,y+Math.sin(th)*h*scale,Math.cos(th)*w*scale);uv.push(j/(sections.length-1),i/16);if(i&&j)idx.push(k-18,k-1,k,k,k-17,k-18)}})
 put('mesh',m,z,undefined,undefined,{pts,uv,idx,label})
 }
 skin('plum',shell,0,pi*2)
 skin('night',shell,-2.48,-.71,1.008)
 skin('gold',shell,-.65,-.48,1.013)
 skin('gold',shell,pi+.48,pi+.65,1.013)
 skin('gold',shell.slice(2,8),.85,pi-.85,1.016)
 id='全景风挡'
 skin('glass',shell.slice(4),-.17,pi+.17,1.028)
 for(let side of [-1,1]){
  let f=side===1?0:pi
  // 舱门弧面标识
  id='舱门 24'
  let door=[[-1.06,0,.91,.93],[-.69,0,.933,.948],[-.32,0,.955,.965],[.05,0,.978,.982],[.42,0,1,1]]
  skin('violet',door,f-.47,f+.38,1.015)
  skin('snow',side<0?door.slice().reverse():door,f-side*.46,f+side*.38,1.022,'24')
  skin('glass',door,f+side*.42,f+side*.87,1.03)
  skin('glass',[shell[3],shell[4]],f-side*.16,f+side*.86,1.025)
  for(let x of [-1.08,.43,1.05]){
   let w=x<0?.93:x>1?.97:1.025
   for(let i=-3;i<6;i++){
    let pt=j=>[x,w*Math.sin(j*.17)-(x>1?.035:0),side*w*Math.cos(j*.17)]
    tube(x<0?'night':'gold',pt(i),pt(i+1),.024)
   }
  }
  for(let j=0;j<10;j++)ell('steel',[-1.06+j*.15,-.56,side*(.77+j*.009)],[.015,.015,.015])
  tube('steel',[.61,-.32,side*.955],[.83,-.32,side*.94],.028)
  id='涡轴发动机'
  ell('violet',[-.72,.84,side*.45],[1.14,.4,.39])
  tube('night',[-1.52,.9,side*.45],[.19,.9,side*.45],.307)
  tube('gold',[.09,.9,side*.45],[.21,.9,side*.45],.32)
  tube('rubber',[.18,.9,side*.45],[.22,.9,side*.45],.264)
  for(let j=-2;j<=2;j++)tube('iron',[.23,.9+j*.082,side*.45-.17],[.23,.9+j*.082,side*.45+.17],.015)
  tube('steel',[-1.53,.92,side*.45],[-1.98,1,side*.45],.22,.26)
  tube('rubber',[-1.98,1,side*.45],[-2,1,side*.45],.207)
  id='起落架'
  for(let x of [-1,.95]){tube('iron',[x,-.67,side*.42],[x,-1.39,side*1.15],.071);tube('gold',[x,-.78,side*.53],[x,-1.05,side*.8],.078)}
  tube('iron',[-1.86,-1.4,side*1.15],[1.55,-1.4,side*1.15],.083)
  tube('gold',[1.55,-1.4,side*1.15],[1.96,-1.23,side*1.15],.081,.062)
  ell('lamp',[1.9,-.65,side*.54],[.14,.1,.09])
 }
 for(let i=4;i<8;i++){
 let pt=([x,y,w,h])=>[x,y+h*1.035,0];tube('gold',pt(shell[i]),pt(shell[i+1]),.043)}
 id='机鼻探照灯';ell('iron',[1.73,-.81,0],[.24,.24,.24]);ell('lamp',[1.91,-.83,0],[.095,.172,.172])
 id='尾梁'
 const tail=x=>[x,.18-(x+1.5)*.124,0]
 tube('plum',tail(-1.42),tail(-6.62),.48,.138)
 tube('gold',tail(-3.63),tail(-4.46),.34,.282)
 tube('gold',tail(-4.67),tail(-4.86),.268,.255)
 box('plum',[-6.49,1.16,0],[.53,2.06,.16],[0,0,.28])
 box('gold',[-6.728,2.02,0],[.55,.38,.18],[0,0,.28])
 ell('red',[-6.79,2.24,0],[.09,.08,.08])
 box('gold',[-5.36,.73,0],[.46,.084,2.46])
 for(let s of [-1,1]){box('plum',[-5.4,.8,s*1.2],[.44,.42,.08],[0,0,.26]);ell(s>0?'green':'red',[-5.23,.95,s*1.21],[.09,.058,.05])}
 id='主轴'
 tube('iron',[0,.86,0],[0,1.89,0],.094)
 for(let j=0;j<4;j++){let x=Math.cos(j*pi/2)*.28,z=Math.sin(j*pi/2)*.28;tube('steel',[x,1,z],[x*.4,1.76,z*.4],.033)}
 for(let y of [1.28,1.48,1.8])tube('iron',[0,y,0],[0,y+.095,0],.27)
 group='main';id='主旋翼'
 ell('gold',z,[.36,.155,.36])
 put('disc','iron',z,[5.76,1,5.76])
 for(let i=0;i<4;i++){
 let t=i*pi/2,p=l=>[Math.cos(t)*l,0,Math.sin(t)*l]
 tube('steel',p(.2),p(.86),.072)
 box('iron',p(3.18),[4.88,.056,.24],[.075,-t,0])
 box('gold',p(5.6),[.37,.063,.25],[.075,-t,0])
 }
 group='rear';id='尾桨'
 for(let i=0;i<3;i++){let t=i*2*pi/3;box('iron',[.45*Math.cos(t),.45*Math.sin(t),0],[.9,.064,.115],[0,0,t]);box('lemon',[.84*Math.cos(t),.84*Math.sin(t),0],[.16,.08,.12],[0,0,t])}
 ell('gold',z,[.16,.16,.15])
 let parts=nodes.length
 group='world';id='草地'
 let heights=[]
 for(let i=-24;i<=24;i++){let row=[];for(let j=-24;j<=24;j++){
 let x=i*5,z=j*5
 row.push(Math.max(0,Math.max(Math.abs(z)-13,-x-12,x-56)*.18)*(1+Math.sin(x*.1+z*.24)*.41+Math.cos(z*.14-x*.14)*.4))
 }heights.push(row)}
 function ground(x,z){return heights[Math.round(x/5)+24][Math.round(z/5)+24]}
 terrain.push({heights,grid:5,m:'grass'})
 for(let x of [0,36]){
 id='停机坪 '+(x?2:1)
 tube('ash',[x,-.1,0],[x,.1,0],6.4);tube('slate',[x,.1,0],[x,.12,0],5.88)
 put('ring','lemon',[x,.127,0],[4.45,4.64,1])
 for(let u of [-1,1])box('snow',[x+u*1.18,.13,0],[.74,.02,4.45])
 box('snow',[x,.131,0],[2.5,.02,.68])
 for(let i=0;i<12;i++){let t=i*pi/6;ell('lamp',[x+Math.cos(t)*6,.15,Math.sin(t)*6],[.12,.1,.12])}
 
 }
 for(let i=-8;i<34;i++)box('snow',[i*2,.02,-8],[1,.02,.19])
 for(let i=0;i<5;i++){
 id='机库';let x=i*19-18,z=-23
 
 box('ash',[x,2,z],[13,7,10]);box('slate',[x,5.7,z],[13.5,.54,10.6]);box('iron',[x,2.5,z+5],[10,4.9,.1]);box('gold',[x,5.1,z+5],[13,.4,.21])
 for(let j=-5;j<=5;j++){
 box('slate',[x+j*.93,1.97,z+5.079],[.064,4.42,.16])
 box('ash',[x+j*.93,2.12,z+5.007],[.84,3.38,.048])
 }
 box('red',[x,1,z+5.19],[10,.32,.12])
 for(let j of [-1,1]){
 box('steel',[x+j*6,2.7,z+5.13],[.27,5.55,.5])
 box('lamp',[x+j*5.5,4.9,z+5.23],[.61,.21,.3])
 }
 for(let j=-4;j<=4;j++)box('glass',[x+j*1.18,4,z+5.1],[1,.86,.15])
 }
 id='塔台'
 tube('snow',[14,0,-15],[14,9,-15],1.53,1.32)
 for(let y of [3,6,9,11.4])tube('red',[14,y,-15],[14,y+.84,-15],y>=9?2.72:1.58)
 tube('glass',[14,9.84,-15],[14,11.4,-15],2.28,2.7)
 tube('steel',[14,11,-15],[14,16,-15],.065)
 ell('red',[14,16,-15],[.2,.2,.2])
 for(let i=0;i<85;i++){
 let t=i*.26,s=14+r()*31
 id='远山';put('cone',i%3?'rock':'peak',[16+Math.cos(t)*(85+r()*38),s*.34,Math.sin(t)*(91+r()*32)],[s*.69,s*1.54,s*.69])
 }
 for(let i=0;i<19;i++){
 let x=-25+i*5,z=-10
 id='跑道灯';box('slate',[x,.32,z],[.17,.64,.17]);ell('red',[x,.74,z],[.19,.16,.19])
 }
 for(let i=0;i<14;i++){
 let x=r()*196-88,y=20+r()*13,z=-65-r()*34
 id='积云'
 for(let j=0;j<4;j++)ell('snow',[x+j*3,y+r()*1.6,z],[r()*6+2,r()*2+1,3])
 }
 let trees=[]
 for(let i=0;i<800;i++){
 let x=r()*167-69,z=r()*140-70
 if(z>-30&&z<20&&x>-26&&x<68)continue
 let s=2+r()*6,y=ground(x,z)-1
 trees.push([x,y,z,s,i%2?'pine':'fir'])
 
 }
 for(let n of nodes){
  if(n.group==='world'&&(n.g==='box'||n.g==='tube'))n.solid=true
  if(n.group==='main'&&n.g==='box')n.breakAt=4
  if(n.group==='rear')n.breakAt=9
 }
 return {title:'24  /  山谷航线',config:'/Demo/航线配置.json',damage:{'主旋翼':4,'尾桨':9,'起落架':2,'尾梁':8,'全景风挡':6,'机身':4,'舱门 24':5,'涡轴发动机':5,'主轴':6,'机鼻探照灯':4},duration:15,fps:50,materials,nodes,terrain,blocks,trees,parts,
 lights:{sun:[38,48,24],power:2.25,sky:'#76c9f4',fog:'#ffefce'},pivots:{main:[0,1.88,0],rear:[-6.49,1.27,.27]},camera:[[0,9,2.2,12.4],[3,6,2.5,16],[6,-1,2.5,17],[8,6,1.1,16],[10,9,4.5,18],[11,6,4,17],[15,-7,5.1,16]],effects:{smoke:94,shards:31,embers:72},flight:true}
}
