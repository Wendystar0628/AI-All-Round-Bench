import {icedCatch} from './submerged.js';
import {T,V,clamp,rng,material,group,mesh,box,cyl,ball,beam,path,hoop,canvasMap,face,instance} from './model.js';
import {batch} from './batch.js';
const rand=rng(808620),PI=Math.PI;
const iron=material('#3c5458'),zin=material('#759393',{metalness:.19,roughness:.56}),ivory=material('#ecebd5'),rubber=material('#384e50'),vermil=material('#ba6246'),rope=material('#b59869'),blue=material('#567e91'),ochre=material('#cfac69');
function label(text,sub,bg,ink,w=512,h=175){
 return canvasMap(w,h,(g)=>{g.fillStyle=bg;g.fillRect(0,0,w,h);g.strokeStyle=ink;g.lineWidth=2;g.strokeRect(8,8,w-16,h-16);g.textAlign='center';g.fillStyle=ink;g.font='700 '+Math.round(h*.43)+'px "Yu Mincho","SimSun",serif';g.fillText(text,w/2,h*.58);g.font=Math.round(h*.15)+'px Georgia';g.fillText(sub,w/2,h*.83);for(let i=0;i<55;i++){g.fillStyle='rgba(238,226,191,.21)';g.fillRect(rand()*w,rand()*h,rand()*4,1);}});
}
function timber(col){
 let tx=canvasMap(384,112,(g,w,h)=>{g.fillStyle=col;g.fillRect(0,0,w,h);
 for(let i=0;i<145;i++){let y=rand()*h,xx=rand()*w,len=9+rand()*150;g.strokeStyle=i%4?'rgba(71,66,53,.14)':'rgba(245,228,190,.32)';g.lineWidth=.4+rand()*1.1;g.beginPath();g.moveTo(xx,y);g.bezierCurveTo(xx+len*.27,y-rand()*4,xx+len*.7,y+rand()*5,xx+len,y+rand()*1.5);g.stroke();}
 for(let i=0;i<3;i++){let x=rand()*w,y=rand()*h;g.strokeStyle='rgba(65,65,54,.19)';for(let k=1;k<=3;k++){g.beginPath();g.ellipse(x,y,k*4.7,k*1.16,.012,0,2*PI);g.stroke();}}});
 return material('#ffffff',{map:tx,roughness:.67});
}
const woods=['#ac9b7e','#b7a48b','#a09179','#ad9f88','#bbac8e'].map(timber);
function pill(p,x,z,h){
 cyl(p,x,(h-2.13)/2,z,.082,.095,h+2.13,woods[2],12);cyl(p,x,.018,z,.090,.098,.52,material('#526e68'),12);
 cyl(p,x,h-.14,z,.086,.085,.28,ivory,12);cyl(p,x,h-.325,z,.087,.086,.095,vermil,12);
 cyl(p,x,h+.033,z,.058,.086,.067,zin,12);
}
function cleat(p,x,y,z){
 box(p,x,y+.008,z,.177,.023,.102,zin);beam(p,[x,y+.018,z],[x,y+.092,z],.030,iron);box(p,x,y+.093,z,.210,.026,.038,iron);
}
function coatSlat(p,a,b,w,h,m){
 const dx=b[0]-a[0],dz=b[2]-a[2],dy=b[1]-a[1],len=Math.hypot(dx,dy,dz);
 const o=box(p,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,len,h,w,m);o.rotation.order='YXZ';o.rotation.y=-Math.atan2(dz,dx);o.rotateZ(Math.asin(dy/len));return o;
}
function trap(p,x,y,z,s){
 const g=group(p,x,y,z);g.scale.setScalar(s);for(let yy of [0,.13,.32])hoop(g,0,yy,0,.262-(yy/.32)*.057,.012,iron,'xz',24);
 for(let i=0;i<18;i++){let a=i*2*PI/18,b=a+.36;beam(g,[.262*Math.cos(a),0,.262*Math.sin(a)],[.205*Math.cos(b),.32,.205*Math.sin(b)],.0065,zin,5);
 beam(g,[.262*Math.cos(b),0,.262*Math.sin(b)],[.205*Math.cos(a),.32,.205*Math.sin(a)],.0065,zin,5);}
 hoop(g,0,.324,0,.125,.011,rope,'xz',20);for(let i=0;i<8;i++){let a=i*PI*.25;beam(g,[.21*Math.cos(a),.32,.21*Math.sin(a)],[.111*Math.cos(a),.15,.111*Math.sin(a)],.008,rope,5);}
}
function makeWall(p){
 let line=new T.CatmullRomCurve3([V(6.89,0,-12.09),V(8.76,0,-12.17),V(10.55,0,-12.12),V(11.55,0,-11.77),V(12.00,0,-10.67)],false,'centripetal');
 const masonry=['#b8c5ba','#c3caba','#b2c1b8','#c9cebf'].map(c=>material(c)),algae=material('#6b8b84'),shade=material('#8da49a');
 for(let k=0;k<10;k++){
 const a=line.getPointAt(k/10),b=line.getPointAt((k+1)/10),dx=b.x-a.x,dz=b.z-a.z,ang=-Math.atan2(dz,dx),len=Math.hypot(dx,dz);let s=group(p,(a.x+b.x)*.5,0,(a.z+b.z)*.5);s.rotation.y=ang;
 box(s,0,-.78,0,len+.075,2.84,.542,shade);box(s,0,.345,0,len+.028,.47,.574,masonry[k%4]);
 box(s,0,.623,0,len+.035,.106,.63,masonry[(k+2)%4]);box(s,0,.032,.007,len+.045,.171,.56,algae);
 if(k<7)box(s,0,.707,-.222,len+.027,.091,.144,masonry[k%4]);
 }
 let end=group(p,12.0,.68,-10.67);cyl(end,0,.055,0,.224,.263,.11,masonry[1],12);cyl(end,0,.354,0,.098,.150,.55,material('#5c9189'),12);
 cyl(end,0,.635,0,.12,.12,.056,ivory,12);cyl(end,0,.72,0,.088,.094,.12,material('#b6d7be',{emissive:'#668d75',emissiveIntensity:.20}),12);cyl(end,0,.805,0,.015,.129,.077,material('#547774'),12);
 // Rough granite on the exposed face runs into the reclaimed land at the root.
 let rocks=[];for(let i=0;i<55;i++){let d=rand()*.91,a=line.getPointAt(d),dir=line.getTangentAt(d),side=.36+rand()*.28,sz=.13+rand()*.27;let x=a.x+dir.z*side,z=a.z-dir.x*side;if(x>12.77||z< -12.78)continue;
 rocks.push({p:[x,.035-rand()*.25,z],s:[sz*(1.05+rand()*.36),sz*(.62+rand()*.66),sz],r:[rand()*.7,rand()*6,rand()*.64],c:['#aebcb3','#c7cdbb','#9aada9','#c4c7b2'][i%4]});}
 instance(p,new T.IcosahedronGeometry(1,0),material('#ffffff',{flatShading:true}),rocks);
 const back=group(p,10.23,.39,-11.815);face(back,label('汐 待 港','E A S T    E N T R A N C E','#7a9694','#e7e7ce'),0,0,0,.85,.26);
}
function winchCrate(p,x,y,z,tint){
 const g=group(p,x,y,z);const wet=material(tint,{roughness:.61});
 box(g,0,.032,0,.51,.053,.38,wet);for(const s of [-1,1]){
 box(g,0,.138,s*.18,.50,.202,.024,wet);box(g,s*.248,.131,0,.023,.193,.34,wet);
 box(g,0,.241,s*.18,.53,.028,.041,wet);box(g,s*.251,.239,0,.034,.031,.40,wet);
 for(let k=0;k<5;k++)box(g,-.193+k*.097,.147,s*.196,.015,.18,.014,wet);
 }return g;
}
function canopy(p){
 const shed=group(p,6.17,1.251,-10.51);const pole=zin;
 for(let x of [-.70,.70])for(let z of [-.84,.84]){let y=1.77-x*.24;box(shed,x,.042,z,.192,.084,.182,material('#acb4aa'));beam(shed,[x,.065,z],[x,y,z],.039,pole,10);}
 for(let z of [-.84,.84]){coatSlat(shed,[-.8,1.965,z],[.8,1.582,z],.057,.065,zin);}
 for(let x of [-.72,.72])beam(shed,[x,1.77-x*.24,-.99],[x,1.77-x*.24,1.0],.041,zin,10);
 // A sewn blue canvas fly: rain gathers in the shallow dip between two battens.
 const tx=canvasMap(768,768,(g,w,h)=>{g.fillStyle='#5085a0';g.fillRect(0,0,w,h);
 g.fillStyle='#6696a6';g.fillRect(0,0,168,h);g.fillStyle='#d9ddcc';for(let x of [128,145])g.fillRect(x,0,6,h);
 g.lineWidth=2;for(let i=1;i<6;i++){g.strokeStyle='rgba(38,81,103,.38)';g.beginPath();g.moveTo(i*128,0);g.lineTo(i*128,h);g.stroke();g.strokeStyle='rgba(238,236,209,.42)';g.setLineDash([4,5]);g.beginPath();g.moveTo(i*128+4,0);g.lineTo(i*128+4,h);g.stroke();g.setLineDash([]);}
 for(let k=0;k<5100;k++){g.fillStyle=k%2?'rgba(233,231,203,.08)':'rgba(31,72,93,.10)';g.fillRect(rand()*w,rand()*h,rand()*7+.6,1.0);}
 });
 let gg=new T.PlaneGeometry(1.87,2.22,14,14);gg.rotateX(-PI/2);
 let attr=gg.attributes.position;for(let i=0;i<attr.count;i++){let x=attr.getX(i),z=attr.getZ(i);attr.setY(i,1.806-x*.24-.065*Math.sin((z+1.11)/2.22*PI)*(1-Math.abs(x)/1.1));}gg.computeVertexNormals();
 mesh(shed,gg,material('#fff',{map:tx,side:T.DoubleSide}));
 for(let z of [-1.11,1.11]){coatSlat(shed,[-.937,1.80+.937*.24,z],[.937,1.80-.937*.24,z],.015,.060,material('#537f92'));}
 const awn=material('#5d8a9a',{side:T.DoubleSide});let v=[],uv=[],ii=[];for(let i=0;i<=28;i++){let z=-1.11+i*2.22/28,y=1.58;v.push(.936,y,z,.946,y-.16-.023*Math.sin(i*PI/3.5),z);uv.push(i/28,1,i/28,0);if(i){let k=i*2;ii.push(k-2,k-1,k,k,k-1,k+1);}}
 let edge=new T.BufferGeometry();edge.setAttribute('position',new T.Float32BufferAttribute(v,3));edge.setAttribute('uv',new T.Float32BufferAttribute(uv,2));edge.setIndex(ii);edge.computeVertexNormals();mesh(shed,edge,awn);
 for(let z of [-.76,.76]){beam(shed,[.70,1.46,z],[.91,1.56,z+.10],.017,rope,6);}
 // The weighing bench has a wet zinc worktop, a hanging towel and a tray of silver fish on ice.
 box(shed,-.22,.60,-.11,.74,.092,1.38,zin);for(let x of [-.50,.05])for(let z of [-.69,.45])box(shed,x,.30,z,.068,.59,.063,woods[2]);
 const tray=winchCrate(shed,-.20,.66,.08,'#dedeca');icedCatch(tray,.452,.305,.155,0,true,Array.from({length:57},rand));
 let bin=winchCrate(shed,.17,0,-.58,'#af6953');winchCrate(shed,.18,.254,-.57,'#c67c5d');
 let tx2=label('荷 捌 桟 橋','S H I O M A C H I    ·    0 2','#eee7ca','#385c67');let sg=group(shed,0,1.30,.882);box(sg,0,0,0,1.03,.314,.036,woods[0]);face(sg,tx2,0,0,.021,1.00,.291);
 for(let k of [-.39,.39])beam(sg,[k,.135,0],[k,.40-k*.22,0],.009,rope,5);
 let towel=box(shed,-.21,.475,.604,.216,.28,.018,ivory);for(let k of [0,1])box(shed,-.21,.41+k*.024,.615,.216,.010,.006,blue);
}
function skiff(p){
 const o=group(p);const green=material('#3b6c75'),inter=material('#96afa4'),carvel=material('#f5ecd7'),waterline=material('#bc7857'),gunwale=woods[1];
 // Cross sections run from a square transom to a slightly raked stem.
 let cross=[[-1.07,.232],[-.91,.289],[-.53,.363],[-.01,.384],[.45,.341],[.80,.231],[1.05,.095],[1.16,.011]];
 function yTop(z){return .32+.043*(z+.4)*(z+.4);}
 function shellSegment(up,low,ma){
 let verts=[],ind=[];for(let side of [-1,1]){let off=verts.length/3;for(const [z,w] of cross){for(const fn of [up,low]){let [x,y,zp]=fn(z,w);verts.push(x*side,y,zp);}}
 for(let i=0;i<cross.length-1;i++){let k=off+2*i;ind.push(k,k+1,k+3,k,k+3,k+2);}}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(ind);g.computeVertexNormals();ma.side=T.DoubleSide;mesh(o,g,ma);
 }
 const sheer=(z,w)=>[w,yTop(z),z],inside=(z,w)=>[Math.max(0,w-.028),yTop(z)-.020,z-.002],waist=(z,w)=>[w*.94,.135,z-.020],paint=(z,w)=>[w*.92,.108,z-.026],chine=(z,w)=>[w*.65,-.069,z-.073],keel=(z,w)=>[.011,-.126,z-.098],floor=(z,w)=>[w*.71,.059,z-.072];
 shellSegment(sheer,waist,carvel);shellSegment(waist,paint,waterline);shellSegment(paint,chine,green);shellSegment(chine,keel,green);shellSegment(sheer,inside,gunwale);shellSegment(inside,floor,inter);
 const deck=new T.Shape();cross.forEach(([z,w],i)=>{let x=w*.72;i?deck.lineTo(x,-z):deck.moveTo(x,-z)});for(const [z,w] of [...cross].reverse())deck.lineTo(-w*.72,-z);deck.closePath();
 let ff=new T.ShapeGeometry(deck);ff.rotateX(-PI/2);mesh(o,ff,inter,0,.061,-.052);
 for(let x of [-.17,-.085,0,.085,.17])box(o,x,.085,-.16,.076,.031,1.31,woods[1]);
 for(let [z,w] of [[-.66,.58],[.37,.60]])box(o,0,.258,z,w,.041,.178,woods[3]);
 for(let j of [-1,1])path(o,cross.map(([z,w])=>[j*w,yTop(z)+.009,z]),.020,gunwale,7,25);
 box(o,0,.187,-1.064,.453,.307,.037,inter);let engine=group(o,.035,.268,-1.101);
 box(engine,0,.045,0,.17,.157,.163,iron);box(engine,0,.131,-.012,.201,.065,.199,blue);box(engine,0,.137,-.115,.138,.023,.009,ivory);beam(engine,[0,-.017,-.05],[0,-.46,-.14],.034,zin);
 beam(engine,[.024,.048,.022],[.10,.071,.243],.019,iron);
 trap(o,0,.105,-.067,.76);ball(o,.192,.181,-.24,.074,.073,.072,vermil,1);
 for(let j=0;j<5;j++)hoop(o,.051,.12+j*.014,.72,.085,.012,rope,'xz',20);
 return o;
}
export function buildOuterPort(scene){
 const fixed=group(scene);fixed.name='Outer landing and sea wall';makeWall(fixed);canopy(fixed);
 const landing=group(scene,7.93,.42,-9.24);landing.name='Tide float';
 for(let k=0;k<15;k++)box(landing,0,.04,-1.28+k*.181,.86,.081,.173,woods[k%5]);
 for(let x of [-.29,.29])box(landing,x,-.040,0,.109,.102,2.74,woods[2]);
 for(let z of [-.91,.88]){let tub=cyl(landing,0,-.239,z,.193,.193,.738,material('#567579'),18);tub.rotation.z=PI/2;for(let x of [-.26,.26]){let hoop1=hoop(landing,x,-.239,z,.195,.014,rubber,'yz',22);}}
 for(let z of [-1.05,.98])cleat(landing,.325,.09,z);
 for(let z of [-10.49,-8.04])pill(fixed,8.27,z,1.35);
 const ramp=group(fixed,0,0,0);
 const A=[6.886,1.295,-8.33],B=[7.91,.526,-8.55];for(let z of [-.237,.237]){
 let a=[A[0],A[1],A[2]+z],b=[B[0],B[1],B[2]+z];coatSlat(ramp,a,b,.055,.105,zin);
 if(z>0){for(const f of [0,.50,1]){let x=a[0]+f*(b[0]-a[0]),y=a[1]+f*(b[1]-a[1]),zz=a[2]+f*(b[2]-a[2]);beam(ramp,[x,y,zz],[x,y+.35,zz],.017,zin);}
 beam(ramp,[a[0],a[1]+.35,a[2]],[b[0],b[1]+.35,b[2]],.020,zin);}
 }
 for(let i=0;i<8;i++){let f=i/7;box(ramp,A[0]+f*(B[0]-A[0]),A[1]+f*(B[1]-A[1])+.007,A[2]+f*(B[2]-A[2]),.148,.037,.46,woods[i%4]);}
 trap(landing,-.047,.10,-.61,.91);trap(landing,-.01,.396,-.61,.82);
 const inlet=group(scene,8.84,0,-9.21);inlet.name='Nori tender';const hull=skiff(inlet);for(let k of [-1,1]){
 const z=-9.19+k*.89;path(fixed,[[8.252,.586,z],[8.36,.44,z+k*.03],[8.55,.38,z+k*.06],[8.67,.36,z+k*.09]],.014,rope,6,12);
 }
 batch(fixed);batch(landing);batch(hull);
 return (t,s)=>{landing.position.y=.42+.014*Math.sin(.91*t+.7);inlet.position.y=.01+.024*Math.sin(1.11*t+.6);inlet.rotation.z=.041*Math.sin(t*.80);inlet.rotation.x=.019*Math.sin(t*.74+.8);};
}

