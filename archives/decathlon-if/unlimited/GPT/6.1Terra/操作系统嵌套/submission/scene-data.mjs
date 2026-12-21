// Default scene is a data document. Nodes and keyframes can be edited in the system editor.
const cylinder=(name,color,geometry,position,scale,rotation)=>({name,shape:'cylinder',color,geometry,position,scale,rotation});
const box=(name,color,scale,position,rotation)=>({name,shape:'box',color,scale,position,rotation});
const sphere=(name,color,scale,position)=>({name,shape:'sphere',color,scale,position});
let rotor={name:'主旋翼',role:'rotor',position:[0,1.35,0],children:[cylinder('旋翼轴','#313b3f',[.12,.12,.5], [0,0,0])]};
for(let i=0;i<4;i++)rotor.children.push({name:'桨叶 '+(i+1),rotation:[0,i*Math.PI/2,0],children:[box('桨叶','#34383c',[4.7,.06,.28],[2.3,0,0])]});
let tailRotor={name:'尾旋翼',role:'tailRotor',position:[-5,.25,0],children:[box('尾桨 A','#303c3b',[.08,1.6,.12]),box('尾桨 B','#303c3b',[.08,1.6,.12],[0,0,0],[Math.PI/2,0,0])]};
let actor={name:'24 号直升机',role:'actor',children:[sphere('机身','#583987',[2.5,1.15,1.05]),sphere('机头','#dfb831',[1.1,.78,.9],[1.5,0,0]),sphere('驾驶舱','#274955',[.85,.65,.88],[1.7,.35,0]),{name:'尾梁',shape:'cone',color:'#593d80',geometry:[.42,4],position:[-3.5,0,0],rotation:[0,0,-Math.PI/2]},rotor,tailRotor,{name:'编号右',shape:'label',text:'24',color:'#f5d34b',scale:[1.2,.6,1],position:[.58,-.28,1.07]},{name:'编号左',shape:'label',text:'24',color:'#f5d34b',scale:[1.2,.6,1],position:[.58,-.28,-1.07],rotation:[0,Math.PI,0]}]};
// Surface details remain part of the editable scene document.
for (let side of [-1,1]) {
 const z=side*1.02;
 actor.children.push(
  box('????','#987cb0',[1.05,.85,.035],[-.72,.08,z]),
  box('????','#563b7e',[.96,.76,.04],[-.72,.08,z+side*.025]),
  box('????','#e6c75c',[.22,.045,.06],[-.39,.12,z+side*.055]),
  box('????','#e5ba3d',[2.6,.12,.045],[-.35,-.55,z*.85]),
  sphere('???','#365d68',[.35,.3,.07],[.45,.39,z*.9]),
  box('??','#dfb836',[.85,.1,1.8],[-3.9,.05,0]),
  sphere('???',side>0?'#ed6b55':'#82d5c4',[.1,.1,.1],[-3.8,.12,side*.9])
 );
}
actor.children.push(
 cylinder('????','#39314a',[.5,.56,1.5],[-.9,1,0],[1,1,1],[0,0,Math.PI/2]),
 box('??????','#232e35',[.6,.35,.8],[-1.15,1.15,0]),
 cylinder('???','#b6a77b',[.23,.3,.25],[0,1.42,0]),
 box('?????','#e2b942',[.12,1.1,.15],[-4.85,.42,0]),
 box('?????','#f9e7aa',[.2,.16,.26],[2.45,-.3,0]),
 box('??','#3a3452',[1.6,.18,1.1],[0,-1.05,0])
);
for(let z of [-.8,.8])actor.children.push(box('滑橇','#333e42',[4,.12,.12],[0,-1.35,z]),box('支架','#333e42',[.12,.8,.12],[0,-1,z]));
let nodes=[{name:'地面',shape:'plane',color:'#728d79',scale:[150,150,1],rotation:[-Math.PI/2,0,0]},cylinder('停机坪','#495c5a',[7,7,.15],[0,.08,0]),{name:'标记环',shape:'ring',color:'#e8cf8b',geometry:[5.4,5.6],position:[0,.17,0],rotation:[-Math.PI/2,0,0]},actor];
nodes.push(cylinder('备用停机坪','#526968',[5,5,.12],[-18,.07,-12]),{name:'备用标记环',shape:'ring',color:'#e5cb8c',geometry:[3.8,4],position:[-18,.15,-12],rotation:[-Math.PI/2,0,0]});
for(let i=0;i<3;i++){let x=-21+i*8,z=13;nodes.push({name:'机库 '+(i+1),position:[x,0,z],children:[box('机库墙','#9ba89a',[6,3.5,4],[0,1.75,0]),box('屋顶','#4b6360',[6.6,.35,4.6],[0,3.65,0]),box('机库门','#40565a',[3.5,2.5,.12],[0,1.25,2.06]),box('门顶标线','#ddbc72',[3.5,.12,.15],[0,2.6,2.08])]})}
for(let i=0;i<75;i++){let x=(i*37%74)-37,z=(i*53%68)-34;if(Math.abs(x)<9&&Math.abs(z)<9)continue;nodes.push(box('草丛 '+i,i%2?'#6c9872':'#80a577',[.06,.3+(i%3)*.12,.06],[x,.2,z],[0,0,(i%3-1)*.25]))}
for(let i=0;i<7;i++)nodes.push({name:'远山 '+i,shape:'cone',color:i%2?'#6e8a7e':'#7c9688',geometry:[9+i%3*3,12+i%2*4],scale:[1.5,1,.8],position:[-42+i*14,2,-34]});
for(let i=0;i<25;i++){let x=(i*17%60)-30,z=(i*31%60)-30;if(Math.abs(x)<9&&Math.abs(z)<9)continue;nodes.push({name:'松树 '+i,position:[x,0,z],children:[cylinder('树干','#655846',[.15,.25,2],[0,1,0]),{name:'树冠',shape:'cone',color:i%2?'#466f60':'#577c65',geometry:[1.2,3],position:[0,3,0]}]})}
export const DEFAULT_SCENE={version:1,name:'紫翼 24',duration:15,background:'#a5c4bd',fog:90,camera:{position:[9,6,13],fov:38},lights:{sky:'#e8f5e4',ground:'#44524d',sun:'#ffe5ad',sunPosition:[8,20,12]},nodes,animation:{actor:[{time:0,position:[0,1.6,0],rotation:0},{time:3,position:[1.5,4,0],rotation:0},{time:9,position:[5.3,4,0],rotation:0},{time:11,position:[6,3.1,0],rotation:.4},{time:13,position:[6,1.5,0],rotation:1.2},{time:15,position:[6,1.5,0],rotation:1.2}],rotorSpeed:15,tailRotorSpeed:19,impactTime:13}};
export function sampleFrames(frames,time){if(!frames?.length)return null;let i=frames.findIndex(f=>f.time>=time);if(i<=0)return frames[0];if(i<0)return frames.at(-1);let a=frames[i-1],b=frames[i],t=(time-a.time)/(b.time-a.time||1);return {position:a.position.map((x,j)=>x+(b.position[j]-x)*t),rotation:a.rotation+(b.rotation-a.rotation)*t}}
