import {T,V,clamp,rng,material,group,mesh,box,cyl,ball,beam,path,hoop,canvasMap,face,instance} from './model.js';
const rr=rng(8813),PI=Math.PI;
function paint(color){
 const m=material(color,{roughness:.74});m.onBeforeCompile=s=>{
 s.vertexShader='varying vec3 lightP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlightP=position;');
 s.fragmentShader='varying vec3 lightP;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float n=fract(sin(dot(floor(lightP.xy*90.)+floor(lightP.z*90.),vec2(19.27,71.09)))*4725.415);
 diffuseColor.rgb*=.985+.026*n;
 `);};return m;
}
export function buildBeacon(scene){
 let p=group(scene,9.93,1.26,-.15);p.name='North light | Shiomachi';
 const cream=paint('#f3e9ce'),red=paint('#d75339'),redDark=paint('#a14332'),metal=material('#344e51',{roughness:.53}),sage=material('#4f807d'),brass=material('#c4a267',{roughness:.43,metalness:.32}),gray=material('#bbbaa6'),warm=material('#fff3c8');
 // A widened pier cap gives maintenance crews room around the lighthouse footing.
 const capShape=new T.Shape();const ring=[[-1.28,-1.35],[1.28,-1.35],[1.28,1.32],[1.03,1.59],[-.99,1.59],[-1.28,1.31]];
 ring.forEach(([x,z],i)=>i?capShape.lineTo(x,-z):capShape.moveTo(x,-z));capShape.closePath();
 let capG=new T.ExtrudeGeometry(capShape,{depth:.17,bevelEnabled:true,bevelSize:.018,bevelThickness:.016,bevelSegments:1});capG.rotateX(-Math.PI/2);mesh(p,capG,gray,0,-.176,0);
 const bands=[[0,.16,1.24,1.24,gray],[.16,.31,1.19,1.11,cream],[.31,.47,1.09,.96,gray],[.47,1.47,.94,.87,cream],[1.47,2.27,.87,.80,red],[2.27,3.32,.80,.715,cream],[3.32,3.88,.715,.67,red],[3.88,4.04,.69,.82,redDark],[4.04,4.13,.87,.87,cream]];
 for(const [a,b,rb,rt,m] of bands){let o=cyl(p,0,(a+b)/2,0,rt,rb,b-a,m,40);o.rotation.y=Math.PI/40;}
 // Door with a raised eyebrow lintel, separate hinges and an oval inspection light.
 let door=group(p,0,.53,.925);box(door,0,.44,-.02,.58,.96,.10,gray);box(door,0,.43,.041,.464,.854,.035,sage);
 for(let i=0;i<5;i++)box(door,-.18+.09*i,.43,.063,.006,.8,.006,metal);
 box(door,-.13,.43,.08,.094,.023,.035,brass);for(let h of [.16,.68])box(door,.172,h,.086,.084,.028,.021,brass);
 for(let i=0;i<5;i++)box(door,0,.189+i*.024,.074,.19,.012,.009,metal);
 ball(door,-.125,.392,.09,.018,.021,.014,metal,1);
 box(door,0,.935,.01,.68,.073,.32,cream).rotation.x=.10;
 box(p,0,.265,1.06,.88,.12,.48,gray);box(p,0,.18,1.23,1.04,.10,.42,gray);
 const sign=canvasMap(256,152,(g,w,h)=>{g.fillStyle='#33585c';g.fillRect(0,0,w,h);g.strokeStyle='#c7ae74';g.lineWidth=5;g.strokeRect(5,5,w-10,h-10);g.textAlign='center';g.fillStyle='#f4edd5';g.font='bold 49px "Yu Mincho",serif';g.fillText('汐待燈',128,70);g.font='24px Georgia';g.fillText('N o.  0 3',128,116);});
 face(door,sign,0,.661,.074,.287,.172);
 // Brush lettering is laid directly on the curved body, as on a maintained harbour light.
 const stamp=canvasMap(160,344,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle='#3f5d62';g.textAlign='center';g.font='600 103px "Yu Mincho","SimSun",serif';g.fillText('汐',80,122);g.fillText('待',80,235);g.font='22px Georgia';g.fillText('N O . 0 3',80,284);
 g.fillStyle='#b96345';g.fillRect(115,247,16,16);});
 let inscription=mesh(p,new T.CylinderGeometry(.741,.789,.745,22,1,true,.48,.54),material('white',{map:stamp,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}),0,2.87,0);inscription.castShadow=false;
 // The entrance lamp is a caged milk-glass oval on a patinated bronze backplate.
 let sc=group(p,-.40,1.35,.763);sc.rotation.y=-.49;box(sc,0,0,0,.153,.244,.058,metal);ball(sc,0,0,.046,.059,.095,.054,warm,2);
 for(let x of [-.039,.039])path(sc,[[x,-.089,.032],[x,-.062,.087],[x,.063,.087],[x,.092,.032]],.006,brass,6,10);
 for(let y of [-.043,.043])beam(sc,[-.051,y,.088],[.051,y,.088],.006,brass,6);
 for(let j of [0,1]){let w=group(p,j?.77:.00,j?2.64:3.03,j?0:.745);w.rotation.y=j?Math.PI/2:0;box(w,0,0,0,.3,.55,.05,gray);box(w,0,.01,.03,.20,.40,.035,metal);box(w,0,.02,.058,.155,.33,.012,material('#96b8ae'));box(w,0,.01,.068,.019,.33,.014,cream);box(w,0,-.03,.072,.16,.022,.016,cream);}
 cyl(p,0,4.16,0,1.03,.94,.14,metal,48);cyl(p,0,4.25,0,1.01,1.02,.055,redDark,48);
 for(let i=0;i<16;i++){let a=Math.PI*2*i/16,x=Math.cos(a),z=Math.sin(a);beam(p,[x*.99,4.28,z*.99],[x*.99,4.86,z*.99],.023,metal);if(i%2===0)beam(p,[x*.72,3.90,z*.72],[x*.978,4.13,z*.978],.035,metal);}
 for(let y of [4.52,4.84])hoop(p,0,y,0,.99,.024,metal,'xz',64);
 cyl(p,0,4.39,0,.56,.63,.25,cream,16);cyl(p,0,4.55,0,.58,.56,.12,metal,16);
 const gl=material('#c1e7df',{transparent:true,opacity:.19,roughness:.18,side:T.DoubleSide,depthWrite:false});
 cyl(p,0,4.97,0,.54,.56,.8,gl,12);
 const panes=canvasMap(1024,256,(c,W,H)=>{c.clearRect(0,0,W,H);
 for(let k=0;k<8;k++){const x=k*128;c.save();c.beginPath();c.rect(x+7,4,114,248);c.clip();
 const sky=c.createLinearGradient(x,0,x+118,190);sky.addColorStop(0,'rgba(215,242,223,.13)');sky.addColorStop(.43,'rgba(179,217,219,.04)');sky.addColorStop(1,'rgba(168,202,196,.11)');c.fillStyle=sky;c.fillRect(x,0,128,H);
 c.fillStyle=k%3===0?'rgba(248,251,225,.25)':'rgba(233,248,233,.11)';
 c.beginPath();c.moveTo(x+84,0);c.lineTo(x+105,0);c.lineTo(x-14,199);c.lineTo(x-26,202);c.closePath();c.fill();
 for(let j=0;j<5;j++){const px=x+13+rr()*96,py=25+rr()*178,len=5+rr()*25;
 c.strokeStyle='rgba(168,203,202,.44)';c.lineWidth=.8;c.beginPath();c.moveTo(px,py);c.quadraticCurveTo(px-.4,py+len*.45,px+1.2,py+len);c.stroke();
 c.fillStyle='rgba(245,249,224,.69)';c.beginPath();c.ellipse(px+1,py+len,1.3,2.1,0,0,7);c.fill();}
 c.restore();}});
 const optics=mesh(p,new T.CylinderGeometry(.547,.568,.796,48,1,true),new T.MeshBasicMaterial({map:panes,transparent:true,depthWrite:false}),0,4.97,0);optics.castShadow=false;
 for(let i=0;i<8;i++){let a=2*Math.PI*(i+.5)/8;beam(p,[Math.cos(a)*.55,4.61,Math.sin(a)*.55],[Math.cos(a)*.535,5.37,Math.sin(a)*.535],.025,metal);}
 const lensMat=material('#ffda88',{emissive:'#ffc16a',emissiveIntensity:.26,roughness:.2,metalness:.12});
 cyl(p,0,4.68,0,.18,.21,.14,brass);cyl(p,0,4.75,0,.112,.14,.068,metal,20);
 ball(p,0,4.96,0,.098,.175,.098,lensMat,2);
 const prism=material('#cae5cf',{transparent:true,opacity:.49,side:T.DoubleSide,roughness:.13,metalness:.08,depthWrite:false});
 for(let k=0;k<11;k++){let f=k/10,ra=.127+.111*Math.sin(f*PI);
 let o=cyl(p,0,4.755+f*.405,0,ra-.019,ra,.037,prism,36);o.castShadow=false;
 hoop(p,0,4.743+f*.405,0,ra-.004,.0057,k===5?warm:prism,'xz',36);}
 for(let j=0;j<3;j++){let a=j*2*PI/3+.36;beam(p,[Math.cos(a)*.21,4.73,Math.sin(a)*.21],[Math.cos(a)*.21,5.18,Math.sin(a)*.21],.009,brass,7);}
 cyl(p,0,5.175,0,.137,.163,.041,brass,24);
 cyl(p,0,5.38,0,.61,.55,.09,metal,32);cyl(p,0,5.45,0,.72,.72,.075,redDark,40);cyl(p,0,5.64,0,.145,.728,.34,red,40);
 for(let k=0;k<10;k++){let a=k*Math.PI/5;beam(p,[Math.cos(a)*.72,5.49,Math.sin(a)*.72],[Math.cos(a)*.14,5.814,Math.sin(a)*.14],.009,redDark,6);}
 hoop(p,0,5.457,0,.713,.013,redDark,'xz',48);
 for(let i=0;i<23;i++){let a=(i+.24)*2*PI/23;ball(p,.716*Math.cos(a),5.454,.716*Math.sin(a),.013,.011,.013,i%9===0?brass:redDark,0);}
 ball(p,0,5.83,0,.121,.10,.121,brass,1);beam(p,[0,5.85,0],[0,6.25,0],.021,metal);box(p,.005,6.11,0,.47,.023,.025,metal);
 const arrow=new T.Shape();arrow.moveTo(.29,0);arrow.lineTo(.176,.048);arrow.lineTo(.19,.012);arrow.lineTo(-.14,.012);arrow.lineTo(-.198,.082);arrow.lineTo(-.267,.089);arrow.lineTo(-.224,0);arrow.lineTo(-.26,-.035);arrow.lineTo(-.17,-.027);arrow.lineTo(-.12,-.007);arrow.lineTo(.19,-.007);arrow.lineTo(.176,-.038);arrow.closePath();
 let va=group(p,0,6.11,0);va.rotation.y=.29;mesh(va,new T.ExtrudeGeometry(arrow,{depth:.014,bevelEnabled:false}),brass);
 for(let i=0;i<5;i++){let a=i*2*PI/5;ball(p,Math.sin(a)*.91,4.205,Math.cos(a)*.91,.028,.027,.028,brass,0);}
 for(let y=.55;y<4.2;y+=.27)beam(p,[-.18,y,-(.96-.07*y)],[.18,y,-(.96-.07*y)],.018,metal);
 for(let x of [-.18,.18])beam(p,[x,.47,-.94],[x,4.12,-.683],.024,metal);
 const glowMap=canvasMap(128,128,(c)=>{let grad=c.createRadialGradient(64,64,2,64,64,64);grad.addColorStop(0,'rgba(255,246,176,1)');grad.addColorStop(.15,'rgba(255,225,143,.72)');grad.addColorStop(.48,'rgba(255,217,132,.15)');grad.addColorStop(1,'rgba(255,219,145,0)');c.fillStyle=grad;c.fillRect(0,0,128,128);});
 let sm=new T.SpriteMaterial({map:glowMap,transparent:true,depthWrite:false,opacity:0,blending:T.AdditiveBlending});let flare=new T.Sprite(sm);p.add(flare);flare.position.y=4.97;flare.scale.set(2.8,2.8,1);
 const tet=group(scene);tet.name='Armour units';const tm=[material('#c9caba'),material('#b5bcad'),material('#d5d3bd')];
 const placements=[[11.37,-.14,1.92,1.03],[12.15,-.33,1.07,.90],[11.74,-.14,.07,1.04],[11.82,.09,2.74,.91],[12.57,-.30,2.13,.79],[10.92,-.28,2.54,.82],[12.45,-.27,-11.28,.51],[12.09,-.24,-11.98,.51],[11.41,-.25,-12.56,.47]];
 for(let i=0;i<placements.length;i++){let [x,y,z,s]=placements[i],g=group(tet,x,y,z);g.scale.setScalar(s);g.rotation.set((rr()-.5)*.67,rr()*6.28,(rr()-.5)*.96);let m=tm[i%3];ball(g,0,.025,0,.37,.34,.37,m,1);
 const dirs=[[0,1,0],...[0,1,2].map(a=>[Math.cos(a*2.094)*.943,-.333,Math.sin(a*2.094)*.943])];
 for(const u of dirs){let n=V(...u);let leg=cyl(g,u[0]*.44,u[1]*.44,u[2]*.44,.218,.328,.89,m,8);leg.quaternion.setFromUnitVectors(V(0,1,0),n);}
 }
 return {update(t,state){const pulse=state.beacon;sm.opacity=.04+pulse*.68;lensMat.emissiveIntensity=.22+pulse*2.25;},staticGroups:[p,tet]};
}

