import {icedCatch} from './submerged.js';
import * as THREE from './three.module.js';

// Handmade waterfront architecture. Lengths are in the common harbour coordinate system.
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const TAU = Math.PI * 2;
let seed = 937418;
function random() { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; }
function between(a,b){return a+(b-a)*random()}
function group(parent,x=0,y=0,z=0){const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g}
const colors=new Map();
function mat(c){
  if(typeof c!=='string')return c;
  if(!colors.has(c))colors.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.83,metalness:.025}));
  return colors.get(c);
}
const primitive={box:new THREE.BoxGeometry(),quad:new THREE.PlaneGeometry(),leaf:new THREE.IcosahedronGeometry(1,0),crown:new THREE.IcosahedronGeometry(1,1)};
const cylinders=new Map();
function mesh(g,geo,m,x,y,z){const o=new THREE.Mesh(geo,mat(m));o.position.set(x,y,z);g.add(o);o.castShadow=true;o.receiveShadow=true;return o}
function box(g,x,y,z,w,h,d,c){let o=mesh(g,primitive.box,c,x,y,z);o.scale.set(w,h,d);return o}
function cylinder(g,x,y,z,top,bottom,height,c,n=12){
  const key=[top,bottom,height,n].join('_');
  if(!cylinders.has(key))cylinders.set(key,new THREE.CylinderGeometry(top,bottom,height,n));
  return mesh(g,cylinders.get(key),c,x,y,z);
}
function stick(g,a,b,r,c,n=6){
  const p=V(...a),q=V(...b),dir=q.clone().sub(p);
  let o=cylinder(g,(p.x+q.x)/2,(p.y+q.y)/2,(p.z+q.z)/2,r,r,dir.length(),c,n);
  o.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize());return o
}
function beam(g,a,b,width,depth,c){
  const p=V(...a),q=V(...b),d=q.clone().sub(p);const o=box(g,(p.x+q.x)/2,(p.y+q.y)/2,(p.z+q.z)/2,width,d.length(),depth,c);
  o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o
}
function blob(g,x,y,z,sx,sy,sz,c,geo=primitive.leaf){const o=mesh(g,geo,c,x,y,z);o.scale.set(sx,sy,sz);return o}
function face(g,points,uv,c){
  const geom=new THREE.BufferGeometry();const pos=[],tex=[];
  const ids=points.length===3?[0,1,2]:[0,1,2,0,2,3];
  for(const i of ids){pos.push(...points[i]);tex.push(...uv[i])}
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));geom.computeVertexNormals();
  return mesh(g,geom,c,0,0,0);
}
const rectUV=[[0,0],[1,0],[1,1],[0,1]];
function board(g,x,y,z,w,h,m,ry=0){const o=mesh(g,primitive.quad,m,x,y,z);o.scale.set(w,h,1);o.rotation.y=ry;return o}
function surface(g,x,y,z,w,d,m){const o=mesh(g,primitive.quad,m,x,y,z);o.scale.set(w,d,1);o.rotation.x=-Math.PI/2;return o}
function canvasMaterial(w,h,draw,opt={}){
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const c=cv.getContext('2d');c.lineJoin='round';c.lineCap='round';draw(c,w,h);
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
  return opt.basic?new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide,transparent:!!opt.alpha,depthWrite:!opt.alpha}):
    new THREE.MeshStandardMaterial({map:tex,roughness:opt.rough??.85,metalness:.015,side:THREE.DoubleSide,transparent:!!opt.alpha,depthWrite:!opt.alpha,emissive:opt.emit??0,emissiveIntensity:.15})
}
function txt(c,s,x,y,size,color,weight=500,align='left',family='sans-serif'){
  c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';c.font=weight+' '+size+'px "Yu Gothic","Meiryo","Microsoft YaHei",'+family;c.fillText(s,x,y)
}
function fill(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function stroke(c,pts,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.stroke()}
function circle(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}
function grain(c,w,h,n=1500){for(let i=0;i<n;i++){c.fillStyle=random()<.55?'rgba(255,251,227,.12)':'rgba(40,59,51,.07)';c.fillRect(random()*w,random()*h,between(.3,4),between(.4,2))}}
function emblem(c,x,y,r,ink,paper){
  circle(c,x,y,r,ink);circle(c,x,y,r*.92,paper);circle(c,x,y,r*.84,ink);
  // A flying fish and three swell marks form the cooperative seal.
  c.save();c.translate(x,y);c.scale(r/70,r/70);c.fillStyle=paper;c.beginPath();c.moveTo(-40,0);c.quadraticCurveTo(-7,-29,30,-16);c.quadraticCurveTo(37,-13,42,-10);c.quadraticCurveTo(14,16,-27,10);c.lineTo(-44,24);c.lineTo(-41,7);c.lineTo(-55,-4);c.closePath();c.fill();
  circle(c,25,-11,2.4,ink);c.beginPath();c.moveTo(-16,-12);c.lineTo(11,-39);c.lineTo(1,-14);c.fill();
  stroke(c,[[-32,31],[-17,28],[-3,31],[13,28],[29,29]],paper,3);c.restore()
}
function makeSigns(){
  const wh=canvasMaterial(1024,150,(c,w,h)=>{
    fill(c,0,0,w,h,'#eee5ca');fill(c,0,0,16,h,'#c45d3c');fill(c,22,8,3,h-16,'#b58c65');emblem(c,93,74,49,'#285554','#ede6cd');
    txt(c,'汐 待 漁 業 協 同 組 合',177,62,64,'#27484a',800);
    txt(c,'S H I O M A C H I     F I S H E R I E S     C O - O P',180,119,19,'#64716a',700);
    for(const x of [10,w-10])for(const y of [9,h-9])circle(c,x,y,2.8,'#6b7265');grain(c,w,h,900)
  });
  const auction=canvasMaterial(512,320,(c,w,h)=>{
    fill(c,0,0,w,h,'#2e4c48');fill(c,8,8,w-16,h-16,'#385752');txt(c,'本日のせり値',28,42,38,'#f4e7c4',700);
    txt(c,'六月十二日',w-24,45,19,'#c8d4bd',500,'right');stroke(c,[[22,77],[490,75]],'#bacabb',3);
    const rows=[['真あじ','680'],['いさき','1,420'],['太刀魚','960'],['さわら','1,250']];
    rows.forEach((r,i)=>{let y=110+i*48;txt(c,r[0],38,y,32,'#eae3ca',500);txt(c,r[1]+' 円',465,y,29,i===1?'#f3bd7c':'#dfdfbf',500,'right');stroke(c,[[27,y+24],[481,y+23]],'#6d8a7d',1)});grain(c,w,h)
  });
  const wait=canvasMaterial(800,150,(c,w,h)=>{
    fill(c,0,0,w,h,'#305451');fill(c,9,8,w-18,2,'#c6cbb0');fill(c,9,h-10,w-18,2,'#c6cbb0');
    circle(c,76,75,48,'#f4e8cf');c.fillStyle='#315554';c.beginPath();c.moveTo(52,81);c.lineTo(101,81);c.lineTo(93,94);c.lineTo(62,94);c.fill();fill(c,64,66,23,13,'#315554');fill(c,74,57,8,20,'#315554');stroke(c,[[49,102],[60,100],[72,103],[85,100],[102,101]],'#315554',3);
    txt(c,'汐 待   待 合 所',148,61,64,'#f4ead0',700);txt(c,'S H I O M A C H I    F E R R Y    L A N D I N G',151,119,19,'#c6d3bf');grain(c,w,h,500)
  });
  const timetable=canvasMaterial(410,430,(c,w,h)=>{
    fill(c,0,0,w,h,'#eae2c9');fill(c,0,0,w,79,'#36736c');txt(c,'連 絡 船 時 刻 表',w/2,39,35,'#fff3da',700,'center');
    txt(c,'汐待港 発　→　灯島 行',22,109,24,'#804e3e',700);
    ['便 名','発 時 刻','着 時 刻'].forEach((v,i)=>txt(c,v,37+i*126,161,21,'#315c55',600));
    [['第一便','07:20','07:45'],['第二便','09:10','09:35'],['第三便','12:40','13:05'],['第四便','15:15','15:40'],['最終便','17:30','17:55']].forEach((r,i)=>{let y=203+i*39;if(i%2===0)fill(c,16,y-18,w-32,38,'#d4dcc8');r.forEach((v,j)=>txt(c,v,38+j*125,y,23,'#3e5048',600))});
    txt(c,'荒天時は運航を見合わせます。',20,405,15,'#6c705f');grain(c,w,h,850)
  });
  const small=(big,sub,bg,ink)=>canvasMaterial(360,140,(c,w,h)=>{fill(c,0,0,w,h,bg);txt(c,big,w/2,56,48,ink,700,'center');txt(c,sub,w/2,108,18,ink,500,'center');grain(c,w,h,300)});
  const whSide=canvasMaterial(480,490,(c,w,h)=>{
    fill(c,0,0,w,h,'#cee0d4');emblem(c,240,183,124,'#497875','#cee0d4');txt(c,'汐 待 漁 協',240,373,57,'#456865',700,'center');txt(c,'SHIOMACHI   F.C.',240,431,23,'#597b70',700,'center');grain(c,w,h)
  });
  const clock=canvasMaterial(256,256,(c,w,h)=>{circle(c,128,128,125,'#455954');circle(c,128,128,117,'#d6ceaa');circle(c,128,128,110,'#f5edda');
    for(let i=0;i<60;i++){let a=i*TAU/60-Math.PI/2;let major=i%5===0,r=major?86:99;stroke(c,[[128+r*Math.cos(a),128+r*Math.sin(a)],[128+104*Math.cos(a),128+104*Math.sin(a)]],'#425555',major?4:1)}
    txt(c,'12',128,52,22,'#425555',700,'center');txt(c,'3',200,128,21,'#425555',700,'center');txt(c,'6',128,202,21,'#425555',700,'center');txt(c,'9',56,128,21,'#425555',700,'center');
    stroke(c,[[128,128],[172,163]],'#3f504b',8);stroke(c,[[128,128],[208,145]],'#3f504b',5);stroke(c,[[121,148],[158,47]],'#bc684d',2);circle(c,128,128,6,'#b27b48')},{alpha:true});
  return {wh,auction,wait,timetable,whSide,clock,door:small('事 務 所','OFFICE  08:00—17:00','#355a58','#e1e3c9'),ice:small('製　氷','氷を大切に','#dbdfd0','#416576'),crate:small('汐待漁協','SHIOMACHI','#d7e4d8','#447c7d'),pier:small('の り ば','FERRY  →','#e3dfca','#27605c')};
}
function roofSheet(ca,cb){
  return canvasMaterial(256,512,(c,w,h)=>{
    fill(c,0,0,w,h,ca);for(let i=0;i<90;i++){c.fillStyle=i%3?'rgba(255,255,230,.024)':'rgba(24,66,61,.024)';c.fillRect(random()*w,random()*h,between(1,20),between(30,400))}
    fill(c,0,0,5,h,cb);fill(c,4,0,3,h,'rgba(250,255,235,.29)');for(let i=0;i<30;i++){let x=random()*w,y=between(h*.82,h);fill(c,x,y,between(1,5),between(2,16),'rgba(128,97,71,.09)')} grain(c,w,h,900)
  },{rough:.62})
}
function makeGlass(){
 const g=canvasMaterial(256,384,(c,w,h)=>{
   fill(c,0,0,w,h,'rgba(143,216,205,.08)');
   let grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'rgba(166,226,221,.17)');grad.addColorStop(.42,'rgba(202,238,222,0.01)');grad.addColorStop(1,'rgba(79,150,142,.12)');c.fillStyle=grad;c.fillRect(0,0,w,h);
   for(let i=0;i<14;i++){const x=random()*w,y=random()*h;stroke(c,[[x,y],[x-.2,y+between(2,16)]],'rgba(234,251,241,.52)',between(.5,1.5));circle(c,x,y+1,between(.65,1.2),'rgba(218,247,241,.6)')}
   stroke(c,[[49,74],[2,143]],'rgba(242,253,235,.18)',3);stroke(c,[[65,68],[20,133]],'rgba(242,253,235,.11)',1)
 },{alpha:true});return g;
}
function frame(g,x,y,z,w,h,trim,glass,side=false){
 const pane=group(g,x,y,z);if(side)pane.rotation.y=Math.PI/2;
 box(pane,-w/2,0,0,.056,h+.07,.081,trim);box(pane,w/2,0,0,.056,h+.07,.081,trim);
 box(pane,0,h/2,0,w+.05,.057,.081,trim);box(pane,0,-h/2,0,w+.05,.065,.09,trim);
 board(pane,0,0,-.008,w-.035,h-.04,glass);
}
function fixture(g,x,y,z,width){
  box(g,x,y,z,width,.054,.145,'#667d72');box(g,x,y-.04,z,width*.88,.035,.095,'#f6eccc');
}
function fishBox(g,x,y,z,w,d,h,type,signs,fish=false){
 const p=group(g,x,y,z),blue=type==='blue';
 if(blue){
  const plastic='#428da8',rim='#70b3c3',shadow='#347590',edge='#569caf';
  box(p,0,.033,0,w*.966,.056,d*.95,plastic);
  for(let i=0;i<8;i++)box(p,0,.064,-d*.39+i*d*.112,w*.91,.012,.011,'#528ba0');
  for(const xx of [-w/2+.022,w/2-.022])for(const zz of [-d/2+.022,d/2-.022]){
   box(p,xx,h*.52,zz,.057,h*.91,.055,plastic);
   box(p,xx,.028,zz,.082,.055,.072,shadow);
  }
  for(const side of [-1,1]){
   const s=group(p,0,0,side*d*.5);if(side<0)s.rotation.y=Math.PI;
   for(const [yy,ht,col] of [[.052,.065,plastic],[h*.50,.024,edge],[h*.79,.031,plastic],[h*.950,.042,rim]])box(s,0,yy,0,w,ht,.038,col);
   box(s,0,h*.698,0,w*.355,h*.24,.036,plastic);
   for(let i=1;i<12;i++){const xx=-w/2+w*i/12;box(s,xx,h*.48,0,.020,h*.78,.035,plastic);box(s,xx+.006,h*.46,.021,.005,h*.55,.005,'#67aabc')}
   for(const dx of [-1,1]){beam(s,[dx*w*.371,.066,.020],[dx*w*.473,h*.78,.020],.015,.014,edge)}
   const label=canvasMaterial(320,76,(c,W,H)=>{fill(c,0,0,W,H,'#4b92a5');txt(c,'汐待漁協',15,37,32,'#e3e6ce',750);txt(c,'20 L',W-18,39,25,'#c7dbd1',700,'right');grain(c,W,H,280)});
   board(s,0,h*.70,.021,w*.34,h*.20,label);
   const end=group(p,side*w*.5,0,0);end.rotation.y=side*Math.PI/2;
   box(end,0,.055,0,d,.071,.039,plastic);box(end,0,h*.49,0,d,.032,.039,plastic);
   for(let n=1;n<9;n++)box(end,-d*.5+d*n/9,h*.34,0,.021,h*.49,.038,plastic);
   for(const dx of [-1,1]){box(end,dx*d*.397,h*.70,0,d*.206,h*.39,.039,plastic);box(end,dx*d*.238,h*.74,0,.025,h*.28,.039,edge)}
   box(end,0,h*.611,0,d,.037,.040,plastic);box(end,0,h*.942,0,d+.012,.055,.055,rim);
  }
 }else{
  box(p,0,h*.12,0,w,h*.22,d,'#e5e6d7');box(p,0,h*.24,0,w*.87,.02,d*.82,'#b0c3b8');
  for(const sign of [-1,1]){
   box(p,0,h*.53,sign*(d/2-.024),w,h*.88,.049,'#e5e6d7');box(p,0,h*.96,sign*d/2,w+.04,.048,.065,'#f4f1df');
   box(p,sign*(w/2-.024),h*.53,0,.049,h*.88,d,'#e5e6d7');box(p,sign*w/2,h*.96,0,.066,.048,d+.032,'#f4f1df');
   for(const dx of [-.37,.37])box(p,w*dx,h*.77,sign*(d/2+.002),w*.119,.043,.014,'#acbdb1');
   box(p,sign*w*.33,.04,0,w*.08,.07,d*.85,'#acbdb1');
  }
  if(w>.65)board(p,0,h*.48,d/2+.008,.3,.085,signs.crate);
 }
 if(fish)icedCatch(p,w-.109,d-.105,h*.655,fish-1,true,Array.from({length:24},random));
 return p
}
function mechanicalScale(g,x,y,z){
 const p=group(g,x,y,z),enameled=finish('#568d88',.40,.09),pale=finish('#7aa79a',.38,.08),metal=finish('#acb8b2',.29,.40),rim=finish('#7d9795',.32,.34),cast=finish('#507573',.54,.12);
 for(const xx of [-.20,.20])for(const zz of [-.174,.174])cylinder(p,xx,.018,zz,.035,.042,.033,'#3e5556',12);
 lowSlab(p,0,.054,0,.55,.48,.062,.051,cast);lowSlab(p,0,.095,0,.535,.469,.061,.057,enameled);lowSlab(p,0,.126,-.005,.492,.432,.028,.05,pale);
 const housing=roundPlate(p,0,.226,-.034,.276,.198,.259,.046,enameled);for(const dx of [-1,1]){const arm=group(p,dx*.103,0,.006);arm.rotation.z=-dx*.123;roundPlate(arm,0,.311,0,.058,.241,.111,.021,enameled)}
 const skirt=cylinder(p,0,.404,.028,.189,.173,.125,enameled,40);skirt.rotation.x=Math.PI/2;
 const bezel=cylinder(p,0,.407,.099,.190,.190,.031,rim,48);bezel.rotation.x=Math.PI/2;
 const dial=canvasMaterial(512,512,(c,w,h)=>{
  c.clearRect(0,0,w,h);const grad=c.createRadialGradient(201,165,30,248,247,253);grad.addColorStop(0,'#f4efda');grad.addColorStop(.74,'#ebe3c9');grad.addColorStop(1,'#c9c4a9');c.fillStyle=grad;c.beginPath();c.arc(256,256,246,0,TAU);c.fill();
  for(let j=0;j<=100;j++){const a=(-132+264*j/100)*Math.PI/180,major=j%10===0,mid=j%5===0,rr=major?183:mid?190:201;
    stroke(c,[[256+Math.sin(a)*rr,256-Math.cos(a)*rr],[256+Math.sin(a)*214,256-Math.cos(a)*214]],major?'#3b5552':'#65736a',major?4.5:mid?2.8:1.7);
    if(major)txt(c,''+(j/10),256+Math.sin(a)*163,256-Math.cos(a)*163,27,'#425652',650,'center')
  }
  txt(c,'汐待衡器',256,208,25,'#5a736a',700,'center');txt(c,'SHIOMACHI',256,234,12,'#7c8876',600,'center');txt(c,'10 kg',256,320,37,'#465f58',750,'center');txt(c,'最小目盛 50 g',256,354,14,'#737a68',550,'center');
  const end=-2.12;stroke(c,[[256-Math.sin(end)*22,256+Math.cos(end)*22],[256+Math.sin(end)*168,256-Math.cos(end)*168]],'#ad5444',6);circle(c,256,256,12,'#849082');circle(c,254,254,7,'#babc9d');
  grain(c,w,h,900)
 },{alpha:true});
 board(p,0,.407,.118,.357,.357,dial);ring3(p,0,.407,.119,.1805,.0071,metal, 'xy',48);
 for(const a of [-.83,.83,2.42,-2.42])screw(p,.167*Math.sin(a),.407+.167*Math.cos(a),.125,.0046,'#929f91');
 cylinder(p,0,.604,-.036,.027,.027,.099,metal,20);turn(p,0,0,-.036,[[.054,.545],[.060,.554],[.052,.571],[.036,.584],[.036,.591]],cast,22);cylinder(p,0,.645,-.036,.073,.052,.023,rim,24);
 // Pressed stainless fish pan with a dished centre, rolled lip and two formed handles.
 const pan=group(p,0,.643,-.036);pan.scale.set(1,1,.743);
 const panMat=canvasMaterial(480,128,(c,w,h)=>{const gg=c.createLinearGradient(0,0,w,0);[['#738f95',0],['#bbc9c2',.23],['#edf0d8',.34],['#a5b6b2',.48],['#8da4a7',.68],['#ccd7c9',.85],['#839da0',1]].forEach(([color,s])=>gg.addColorStop(s,color));c.fillStyle=gg;c.fillRect(0,0,w,h);
 for(let i=0;i<110;i++)fill(c,random()*w,random()*h,between(12,104),.66,'rgba(239,243,223,.20)')},{rough:.31});
 turn(pan,0,0,0,[[.0001,0],[.11,.001],[.18,.012],[.247,.032],[.293,.057],[.301,.062],[.306,.068],[.304,.074],[.297,.077],[.29,.071],[.251,.05],[.175,.027],[.086,.018],[.001,.018]],panMat,48);
 ring3(pan,0,.069,0,.301,.0045,'#c5d2ca','xz',48);
 for(const xx of [-.236,.236]){tubing(p,[ [xx,.701,-.188],[xx*1.18,.729,-.137],[xx*1.19,.732,-.035],[xx*1.18,.729,.066],[xx,.701,.114]],.007,rim)}
 const badge=canvasMaterial(280,86,(c,w,h)=>{fill(c,0,0,w,h,'#335f62');fill(c,5,4,w-10,2,'#d0c9a0');txt(c,'汐待  S-10',w/2,44,33,'#e0ddbf',700,'center')});
 roundPlate(p,0,.090,.250,.155,.044,.005,.005,metal);board(p,0,.091,.255,.144,.036,badge);
 for(const xx of [-.185,.185])for(const zz of [-.167,.166]){const nut=cylinder(p,xx,.144,zz,.015,.016,.012,metal,6);box(p,xx,.152,zz,.018,.002,.003,'#657a72')}
 const knob=cylinder(p,.166,.268,-.027,.034,.034,.038,cast,16);knob.rotation.z=-Math.PI/2;
 for(let j=0;j<6;j++){const a=j*TAU/6;blob(p,.189,.268+.024*Math.sin(a),-.027+.024*Math.cos(a),.005,.004,.004,'#b3bda9')}
 return p;
}
function chestFreezer(g,x,y,z){
 const p=group(g,x,y,z),metal=finish('#adafa1',.28,.35),ivory=finish('#d4e1d8',.47,.07);
 const w=1.60,d=.80;
 for(const xx of [-.64,.64])for(const zz of [-.29,.29]){cylinder(p,xx,.043,zz,.038,.039,.08,'#627976',12);cylinder(p,xx,.085,zz,.053,.044,.027,metal,12)}
 lowSlab(p,0,.107,0,w-.05,d-.055,.10,.057,'#708980');
 roundPlate(p,0,.514,0,w,.795,d,.043,ivory);
 lowSlab(p,0,.923,0,w+.006,d+.023,.029,.044,'#728b87');
 const coating=canvasMaterial(600,270,(c,W,H)=>{const gg=c.createLinearGradient(0,0,W*.45,H);gg.addColorStop(0,'#dfe9df');gg.addColorStop(.6,'#d2dfd5');gg.addColorStop(1,'#bccfc5');c.fillStyle=gg;c.fillRect(0,0,W,H);
 for(let i=0;i<82;i++){let x=random()*W,y=between(H*.7,H);stroke(c,[[x,y],[x+between(1,5),y+between(0,2)]],i%3?'rgba(224,228,202,.30)':'rgba(102,130,117,.20)',.8)}grain(c,W,H,620)},{rough:.45});
 board(p,0,.515,.409,w-.088,.70,coating);
 for(const xx of [-.399,.399]){
  lowSlab(p,xx,.962,0,.778,.829,.064,.034,'#e6ecdE');
  const h=group(p,xx,.93,.424);for(const dx of [-.107,.107]){box(h,dx,0,.005,.045,.058,.05,'#92a49a');stick(h,[dx,0,.011],[dx,.041,.05],.013,metal,10)}
  stick(h,[-.109,.041,.05],[.109,.041,.05],.016,'#b5c2b4',12);stick(h,[-.067,.041,.05],[.067,.041,.05],.017,'#68807b',12);
  for(const dx of [-.21,.21]){box(p,xx+dx,.912,-.412,.085,.056,.039,metal);const ax=cylinder(p,xx+dx,.944,-.432,.017,.017,.09,metal,12);ax.rotation.z=Math.PI/2}
 }
 const label=canvasMaterial(360,144,(c,W,H)=>{fill(c,0,0,W,H,'#3e7078');fill(c,6,6,W-12,3,'#c5d9c9');txt(c,'西浜冷機',23,57,44,'#e7eed7',700);txt(c,'ICE CHEST   H-22',25,110,19,'#c6ddcd',650);circle(c,306,72,24,'#d9e6d3');txt(c,'氷',306,72,26,'#4b8282',700,'center');grain(c,W,H,390)});
 roundPlate(p,-.47,.666,.414,.437,.165,.012,.017,metal);board(p,-.47,.666,.423,.416,.152,label);
 const temp=canvasMaterial(180,80,(c,W,H)=>{fill(c,0,0,W,H,'#415951');txt(c,'−18°',W*.55,H*.52,47,'#c4d297',650,'center')});
 roundPlate(p,.53,.73,.413,.264,.108,.014,.013,'#86998c');board(p,.53,.73,.424,.223,.074,temp);
 for(const xx of [.43,.49]){const led=cylinder(p,xx,.618,.419,.013,.013,.012,xx<.45?'#83a777':'#c19562',12);led.rotation.x=Math.PI/2}
 roundPlate(p,.52,.304,.419,.433,.201,.012,.018,'#aab9af');
 for(let j=0;j<4;j++){roundPlate(p,.52,.242+j*.040,.428,.362,.012,.003,.006,'#708c87')}
 const service=canvasMaterial(200,92,(c,W,H)=>{fill(c,0,0,W,H,'#ede1b4');txt(c,'点検済',W*.5,34,29,'#8b7356',650,'center');txt(c,'6 月  7 日',W*.5,69,17,'#716b56',500,'center')});
 const sticker=board(p,-.51,.435,.412,.161,.074,service);sticker.rotation.z=.033;
 tubing(p,[[.79,.20,-.21],[.85,.12,-.28],[.88,.02,-.30],[.92,.025,-.45]],.011,'#637b74');
 return p;
}
function chippedIce(g){
 const core=finish('#c6eaf0',.14,.05);core.transparent=true;core.opacity=.21;core.depthWrite=false;
 const edge=finish('#d9f4f1',.16,.08);edge.transparent=true;edge.opacity=.43;edge.depthWrite=false;
 const frost=new THREE.MeshBasicMaterial({color:'#ecfcf6',side:THREE.DoubleSide,transparent:true,opacity:.79,depthWrite:false});
 const shade=finish('#8ebfc6',.16,.04);shade.transparent=true;shade.opacity=.33;shade.depthWrite=false;
 for(let j=0;j<26;j++){
  const a=j*2.399,rad=.53*Math.sqrt(j/26),x=-1.52+Math.cos(a)*rad+.07*Math.sin(j),z=.36+Math.sin(a)*rad*.62+(j>18?.14*(j-18):0);
  const w=j%6===0?between(.10,.14):between(.044,.084),d=w*between(.59,.94),h=w*between(.40,.67);
  const p=group(g,x,.104,z);p.rotation.y=between(-3,3);const q=[[-.49,-.36],[-.34,-.50],[.39,-.49],[.50,-.35],[.485,.32],[.35,.50],[-.37,.48],[-.50,.34]];
  const foot=q.map(([a,b])=>[a*w*.92,.002,b*d*.91]),mid=q.map(([a,b])=>[a*w,h*.58,b*d]),top=q.map(([a,b],i)=>[a*w*between(.85,.99)+.024*w,h*(.85+.11*Math.sin(i*.79+j)),b*d*.79]);
  for(let k=0;k<q.length;k++){const n=(k+1)%q.length;
    face(p,[foot[k],foot[n],mid[n],mid[k]],rectUV,k%4===2?shade:core);face(p,[mid[k],mid[n],top[n],top[k]],rectUV,k%4===1?edge:core);
    face(p,[top[k],top[n],[.02*w,h*.99,-.052*d]],[[0,0],[1,0],[.5,1]],k%5===2?edge:core);
    if(k===(j%6)||k===(j+2)%7)stick(p,top[k],top[n],w*.015,frost,5)
  }
  const rr=w*.024;for(let k=0;k<2;k++)blob(p,between(-w*.19,w*.16),h*between(.26,.6),between(-d*.2,d*.13),rr,rr*.7,rr*.7,frost);
  if(j%3===0){const a=[-w*.26,h*.67,d*.28],b=[w*.03,h*.73,d*.15],c=[w*.16,h*.60,-d*.15];stick(p,a,b,w*.012,frost,5);stick(p,b,c,w*.009,frost,5)}
 }
}


function residentialWindows(g,x,y,z,w,h,c,gl,side=false){
  frame(g,x,y,z,w,h,c,gl,side);const d=group(g,x,y,z);if(side)d.rotation.y=Math.PI/2;
  box(d,0,0,.011,.048,h,.066,c);box(d,0,h*.1,.01,w,.038,.068,c);
}
function lamp(g,x,y,z){
  stick(g,[x,y+.16,z-.15],[x,y+.16,z+.005],.027,'#4e655e');stick(g,[x,y+.16,z+.005],[x,y+.08,z+.018],.026,'#536b63');
  cylinder(g,x,y+.03,z+.018,.074,.19,.11,'#476e66',16);cylinder(g,x,y-.028,z+.018,.162,.16,.012,'#dcc796',16);blob(g,x,y-.064,z+.018,.07,.084,.07,'#fff0b8',primitive.crown)
}
function shutterSurface(){return canvasMaterial(512,220,(c,w,h)=>{
 fill(c,0,0,w,h,'#789e9b');for(let y=0;y<h;y+=12){fill(c,0,y,w,3,'#648985');fill(c,0,y+3,w,2,'#9cb4a5');fill(c,0,y+8,w,1,'#86a8a0')}
 for(let i=0;i<240;i++){const x=random()*w,y=random()*h;fill(c,x,y,between(.5,3),between(1,12),random()<.6?'rgba(142,105,70,.17)':'rgba(245,239,211,.14)')}grain(c,w,h,1600)
})}
function siding(){return canvasMaterial(300,330,(c,w,h)=>{fill(c,0,0,w,h,'#d8dccc');for(let x=0;x<300;x+=25){fill(c,x,0,2,h,'#aab9ac');fill(c,x+2,0,2,h,'#e8e6d6')}
 for(let i=0;i<190;i++)fill(c,random()*w,random()*h,between(.4,2.5),between(1,29),'rgba(122,116,86,.085)');grain(c,w,h)
})}
function norenTexture(){
 return canvasMaterial(400,220,(c,w,h)=>{
 fill(c,0,0,w,h,'#345f79');fill(c,0,9,w,3,'#9caeaa');emblem(c,100,89,35,'#e4dcc4','#345f79');txt(c,'漁　協',270,83,49,'#e4dcc4',700,'center');
 for(let k=0;k<3;k++){c.strokeStyle=k===0?'#b0c4bd':'#76999c';c.lineWidth=k===0?5:2;c.beginPath();for(let i=0;i<=w;i+=2){const y=159+k*12+6*Math.sin(i/24);if(i)c.lineTo(i,y);else c.moveTo(i,y)}c.stroke()}
 for(const x of [131,264])c.clearRect(x,35,4,185);grain(c,w,h,900)
 },{alpha:true})
}
function warehouse(root,signs,glass,anim){
 const g=group(root,-4.12,1.26,-7.27),w=6.63,d=4.54,a=w/2,b=d/2,E=3.72,R=4.86;
 const dark='#496462',wood='#7d7a61',trim='#658b8a',cream='#dee8df',sill='#6a8a85';
 // The open central bay, a glazed side bay and a separate office form the front elevation.
 box(g,0,.045,0,w+.14,.09,d+.14,'#a3b3a9');box(g,0,E/2,-b,w,E,.12,cream);
 box(g,0,.53,-b+.07,w,1.02,.04,'#95afa2');box(g,0,1.09,-b+.085,w,.09,.037,'#718d80');
 box(g,-a,E/2,0,.12,E,d,cream);box(g,-a+.065,.54,0,.05,1.03,d,'#98b1a4');
 box(g,a,.62,0,.12,1.24,d,cream);box(g,a,3.28,0,.12,.88,d,cream);
 for(const z of [-b,-1.06,.0,1.08,b])box(g,a,2,z,.12,1.64,.095,trim);
 for(let j=0;j<4;j++){const zz=-b+(j+.5)*d/4;frame(g,a,2.03,zz,d/4-.06,1.56,trim,glass,true)}
 // A weathered emblem on the seaward side sits between a pair of downspouts.
 board(g,a+.071,1.998,-1.57,.947,1.50,signs.whSide,Math.PI/2);
 board(g,a+.061,1.998,-1.57,.947,1.50,signs.whSide,-Math.PI/2);
 box(g,a,3.12,0,.15,.07,d+.08,sill);
 for(const z of [-b,b]){box(g,0,E,z,w+.17,.14,.175,dark);for(const x of [-a,a])box(g,x,E*.49,z,.17,E,.18,trim)}
 const s=siding();box(g,-3.12,1.51,b,.4,3.02,.12,cream);board(g,-3.12,1.58,b+.065,.36,2.73,s);
 const officeL=1.02;box(g,2.15,.5,b,2.35,.95,.11,cream);box(g,2.15,2.91,b,2.34,.34,.12,cream);
 // Office clerestory + open service doorway.
 box(g,1.42,1.78,b,.81,1.72,.105,'#6e857c');board(g,1.42,1.87,b+.06,.58,1.31,glass);
 box(g,1.42,1.36,b+.09,.58,.66,.06,'#8fa79b');box(g,1.72,1.62,b+.14,.052,.22,.056,'#d5c69c');
 residentialWindows(g,2.59,1.86,b+.025,1.31,1.68,trim,glass);board(g,2.59,1.14,b+.085,.49,.19,signs.door);
 box(g,2.15,2.75,b+.08,2.42,.09,.14,dark);
 for(const x of [-2.91,officeL]){box(g,x,1.56,b,.14,3.12,.18,'#748e82');box(g,x,1.53,b+.102,.053,2.99,.032,'#4f6863')}
 box(g,-.955,2.625,b,3.8,.88,.07,'#92a8a0');board(g,-.955,2.635,b+.044,3.78,.88,shutterSurface());
 box(g,-.955,2.185,b+.04,3.83,.07,.1,'#536e67');box(g,-.955,3.10,b+.02,4.1,.20,.26,'#b6c5b5');
 for(let i=0;i<8;i++){let x=-a+(i+.5)*w/8;frame(g,x,3.411,b,w/8-.06,.404,trim,glass)}
 // The triangular gable has vertical painted boarding and a porcelain enamel sign.
 face(g,[[-a,E,b],[a,E,b],[0,R,b]],[[0,0],[1,0],[.5,1]],s);face(g,[[a,E,-b],[-a,E,-b],[0,R,-b]],[[0,0],[1,0],[.5,1]],s);
 box(g,0,3.925,b+.12,4.43,.67,.125,'#566e62');board(g,0,3.927,b+.187,4.35,.595,signs.wh);
 // Folded sheet roof built from individually seamed panels.
 const sheets=[roofSheet('#69aab0','#598b94'),roofSheet('#76b0b5','#598b94'),roofSheet('#83babb','#64949a')];
 const aw=a+.31,bd=b+.25,ER=E-.04,RR=R+.105;
 for(const sign of [-1,1]){
   const mx=sign*aw/2,H=RR-ER;
   const roof=box(g,mx,(ER+RR)/2,0,Math.hypot(aw,H),.105,bd*2,'#658b8a');roof.rotation.z=-sign*Math.atan2(H,aw);
   let panels=13;
   for(let i=0;i<panels;i++){const z=-bd+i*bd*2/panels,zw=bd*2/panels,x=sign*aw;
      const coords=[[0,RR+.06,z],[0,RR+.06,z+zw],[x,ER+.06,z+zw],[x,ER+.06,z]];
      face(g,coords,[[0,1],[1,1],[1,0],[0,0]],sheets[(i*7+(sign>0?1:0))%3]);
      beam(g,[0,RR+.075,z],[x,ER+.075,z],.034,.036,'#628f97');
   }
   for(const z of [-bd,bd])beam(g,[0,RR+.025,z],[sign*aw,ER+.025,z],.12,.10,'#637e73');
   box(g,sign*aw,ER,0,.125,.12,bd*2+.12,'#657e73');
   stick(g,[sign*(a+.18),E-.12,-bd],[sign*(a+.18),E-.12,bd],.065,'#607d78',10);
 }
 stick(g,[0,RR+.13,-bd-.04],[0,RR+.13,bd+.04],.077,'#638e94',10);
 // Downspout, elbows and brackets.
 for(const zz of [b-.07,-b+.09]){
   const x=a+.116;stick(g,[a+.20,E-.12,zz],[x,E-.43,zz],.044,'#789282',10);stick(g,[x,E-.43,zz],[x,.16,zz],.045,'#7c9587',10);
   for(const y of [.55,1.88,3.0])cylinder(g,x,y,zz,.052,.052,.045,'#486861',10)
 }
 // Interior structure and trusses are visible through the door and side glazing.
 box(g,0,E-.05,0,w-.20,.075,d-.06,'#b7b8a2');
 for(const z of [-1.83,-.75,.42,1.63]){box(g,0,E-.15,z,w-.15,.17,.11,'#8b9480');fixture(g,.22,E-.31,z,1.18)}
 for(const x of [-2.98,-1.35,.2,2.62])box(g,x,2.32,-b+.13,.083,2.6,.09,trim);
 box(g,-.77,2.26,-b+.185,2.18,1.40,.07,'#8a7960');board(g,-.77,2.26,-b+.225,2.085,1.315,signs.auction);
 box(g,-.77,1.53,-b+.21,2.21,.04,.13,'#7b7c62');
 for(let i=0;i<3;i++)box(g,-1.38+i*.18,1.57,-b+.23,.105,.019,.02,i===1?'#ebd297':'#e4e8d8');
 // Both machines stand on the warehouse's sealed slab.
 chestFreezer(g,1.07,.095,-1.46);mechanicalScale(g,-.70,.097,.75);
 // Stacked hollow crates keep a dark, readable cavity on the top layer.
 [[-2.48,-1.48,4,'white'],[-1.65,-1.62,2,'blue'],[-2.62,-.52,3,'white'],[-1.86,-.70,1,'white'],[.17,1.22,2,'blue'],[-2.47,1.37,1,'white']].forEach(([x,z,n,col],j)=>{
   for(let i=0;i<n;i++){const p=fishBox(g,x+(i%2)*.016,.097+i*.31,z,.78,.55,.31,col,signs,(i===n-1&&j%2===1)?1+(j-1)/2:0);p.rotation.y=(j%3-1)*.055+(i%2)*.02}
 });
 // Hanging pairs of rubber boots. A steel peg and individual leather loop hold each pair.
 box(g,-2.39,2.16,-b+.23,.96,.105,.087,'#88927c');
 for(const [idx,k] of [-.29,-.094,.14,.32].entries()){
   let x=-2.39+k;stick(g,[x,2.17,-b+.155],[x,2.19,-b+.25],.012,'#536562');
   stick(g,[x,2.18,-b+.24],[x,2.055,-b+.24],.013,'#a8aa8c');
   cylinder(g,x,1.853,-b+.255,.095,.077,.40,idx<2?'#6b8170':'#aa8b50',10);
   blob(g,x,1.622,-b+.3,.094,.08,.155,idx<2?'#687c69':'#a78c59',primitive.crown);
   box(g,x,1.566,-b+.31,.184,.035,.245,'#53655d');
 }
 // Shallow pools and fragments of crushed ice on the wet concrete floor.
 // Window reflections break up across shallow meltwater.
 meltedIceWater(g,-1.49,.40,1.42,.80,1.6);meltedIceWater(g,-.86,1.36,.87,.45,2.2);meltedIceWater(g,1.24,.62,.85,.44,3.8);
 chippedIce(g);
 // Fluorescent tubes, auction wash tap and a branch circuit running along the wall.
 box(g,2.01,1.49,-b+.14,.18,.24,.09,'#8e9c8e');stick(g,[2.02,1.60,-b+.11],[2.02,3.36,-b+.11],.025,'#839586');
 const curtain=group(g,1.42,2.63,b+.19);stick(curtain,[-.54,.03,0],[.54,.03,0],.025,'#7e7966');board(curtain,0,-.245,.008,.98,.5,norenTexture());
 anim.flags.push({g:curtain,x:-2.7,z:-4.8,k:1});
 lamp(g,-2.63,3.04,b+.27);
 // Sun shafts through the maritime clerestory, drawn as very faint feathered planes.
 const light=canvasMaterial(128,256,(c)=>{const h=c.createLinearGradient(0,0,128,0);h.addColorStop(0,'rgba(255,238,178,0)');h.addColorStop(.20,'rgba(255,240,184,.16)');h.addColorStop(.8,'rgba(255,239,185,.11)');h.addColorStop(1,'rgba(255,240,195,0)');c.fillStyle=h;c.fillRect(0,0,128,256);
 c.globalCompositeOperation='destination-in';const v=c.createLinearGradient(0,0,0,256);v.addColorStop(0,'rgba(255,255,255,.2)');v.addColorStop(.2,'white');v.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=v;c.fillRect(0,0,128,256)},{alpha:true,basic:true});
 for(const z of [-1.23,-.35,.55])face(g,[[.20,.24,z+.13],[1.04,.24,z+.13],[a-.25,2.78,z-.2],[a-.57,2.78,z-.2]],rectUV,light);anim.light.push(light);
 const caustic=canvasMaterial(256,256,(c)=>{for(let i=0;i<14;i++){let x=between(15,210),y=between(15,230);stroke(c,[[x,y],[x+14,y-4],[x+28,y+1],[x+46,y-5]],'rgba(207,242,221,.35)',between(1,4))}},{alpha:true,basic:true});
 const shimmer=surface(g,0,E-.091,.5,4.8,2.4,caustic);shimmer.rotation.x=Math.PI/2;anim.shimmer.push({g:shimmer,m:caustic,x:0,z:.5});
 return g
}

function tileMap(cols,rows,palette){
 return canvasMaterial(768,512,(c,w,h)=>{
 const cw=w/cols,rh=h/rows;fill(c,0,0,w,h,palette[0]);
 for(let j=0;j<rows+1;j++)for(let i=-1;i<=cols;i++){
   let x=i*cw,y=(j-.04)*rh;const m=palette[Math.floor(random()*palette.length)];
   fill(c,x+1,y+1,cw-1,rh,m);fill(c,x,y,cw,rh*.09,'rgba(24,51,53,.15)');
   fill(c,x+cw*.07,y,cw*.17,rh,'rgba(167,191,183,.16)');fill(c,x+cw*.23,y,cw*.07,rh,'rgba(225,235,213,.16)');
   fill(c,x+cw*.82,y,cw*.10,rh,'rgba(20,42,53,.12)');
   stroke(c,[[x+2,y+rh*.92],[x+cw*.3,y+rh*.98],[x+cw*.66,y+rh*.96],[x+cw-1,y+rh*.89]],'rgba(32,53,57,.38)',2);
   stroke(c,[[x+cw*.1,y+rh*.86],[x+cw*.33,y+rh*.91],[x+cw*.62,y+rh*.88]],'rgba(205,221,203,.30)',2)
 }grain(c,w,h,3600)
 },{rough:.63})
}
// Curved hip roof. Front and end faces use aligned tile coordinates across their respective slopes.
function hipRoof(g,x,y,z,w,d,h,small=false,variant=0){
 const p=group(g,x,y,z),aw=w/2,bd=d/2,rx=Math.max(.1,aw-bd*.73);
 const palette=[['#486b80','#587c8e','#506f87','#618396','#4f7186'],['#687a82','#75868c','#788b8b','#647984'],['#9c8174','#a48b77','#af957d','#968477']][variant];
 const tile=tileMap(Math.max(10,Math.round(w/.17)),small?7:10,palette);
 const edge=variant===2?'#837266':'#48647b',ridge=variant===2?'#988372':'#58728a';
 box(p,0,-.076,0,w,.12,d,'#605f53');
 box(p,0,-.15,0,w-.14,.08,d-.14,'#8c876f');
 const layers=[0,.48,1],height=t=>h*t-.07*Math.sin(t*Math.PI);
 const patch=(side,end,t,u)=>{
   const bend=.062*Math.pow(1-t,3)*Math.pow(Math.abs(u),4)*(small?.6:1);
   if(side===0)return [u*(aw+(rx-aw)*t),height(t)+bend,end*bd*(1-t)];
   return [end*(aw+(rx-aw)*t),height(t)+bend,u*bd*(1-t)];
 };
 for(const side of [0,1])for(const end of [-1,1]){
   for(let k=0;k<2;k++)for(let j=0;j<8;j++){
     let t=layers[k],s=layers[k+1],u=-1+j/4,v=u+.25;
     let uv=(t,u)=>[(u*(side===0?(aw+(rx-aw)*t)/aw:1-t)+1)*.5,t];
     face(p,[patch(side,end,t,u),patch(side,end,t,v),patch(side,end,s,v),patch(side,end,s,u)],[uv(t,u),uv(t,v),uv(s,v),uv(s,u)],tile);
   }
   for(let j=0;j<8;j++){const a=patch(side,end,0,-1+j/4),b=patch(side,end,0,-.75+j/4);stick(p,a,b,small?.047:.075,edge,8)}
 }
 for(const ex of [-1,1])for(const ez of [-1,1]){
   let prev=[ex*aw,.064,ez*bd];for(let k=1;k<=7;k++){const t=k/7;const next=[ex*(aw+(rx-aw)*t),height(t)+.045,ez*bd*(1-t)];stick(p,prev,next,small?.045:.077,ridge,9);prev=next}
 }
 stick(p,[-rx-.045,h+.07,0],[rx+.045,h+.07,0],small?.066:.102,ridge,10);
 for(const end of [-1,1]){const q=cylinder(p,end*(rx+.05),h+.075,0,small?.08:.126,small?.08:.126,.075,edge,12);q.rotation.z=Math.PI/2;blob(p,end*(rx+.081),h+.077,0,.027,small?.042:.07,small?.042:.07,ridge,primitive.crown)}
 return p;
}
function bench(g,x,z,length,back=true){
 const p=group(g,x,.09,z),planks=['#a47b54','#ad835c','#ba8d61'];
 for(let i=0;i<4;i++)box(p,0,.39,-.215+i*.143,length,.08,.128,planks[i%3]);
 for(const xx of [-length*.36,length*.36]){
   for(const zz of [-.17,.17]){const f=box(p,xx,.184,zz,.075,.39,.081,'#47665e');f.rotation.x=zz*.3}
   box(p,xx,.30,0,.096,.084,.53,'#556c61');
   if(back){const o=box(p,xx,.65,-.21,.062,.55,.073,'#4f695f');o.rotation.x=-.096}
 }
 if(back)for(let i=0;i<3;i++)box(p,0,.56+i*.115,-.221-i*.015,length,.097,.073,planks[(i+1)%3]);
 return p
}
function leaf(g,x,y,z,len,width,color,tilt,turn){
 const p=group(g,x,y,z);p.rotation.order='YXZ';p.rotation.y=turn;p.rotation.x=tilt*.58;p.rotation.z=between(-.25,.25);
 const mid=[0,len*.455,width*.33],tip=[0,len*.69,len*.56],base=[0,.005,0],lp=[-width*.64,len*.42,width*.68],rp=[width*.64,len*.42,width*.68],ll=[-width*.43,len*.53,len*.34],rr=[width*.43,len*.53,len*.34];
 const co=mat(color);co.side=THREE.DoubleSide;for(const pts of [[base,lp,mid],[base,mid,rp],[lp,ll,mid],[mid,rr,rp],[ll,tip,mid],[mid,tip,rr]])face(p,pts,[[0,0],[1,0],[.5,1]],co);
 return p
}
function houseplant(g,x,y,z,s,flower=false){
 const p=group(g,x,y,z);p.scale.setScalar(s);
 cylinder(p,0,.21,0,.225,.155,.41,flower?'#b58b6a':'#ba9c78',12);
 cylinder(p,0,.385,0,.236,.235,.09,flower?'#b28d6d':'#d3b593',12);cylinder(p,0,.429,0,.19,.19,.012,'#5f6550',12);
 const greens=flower?['#568569','#649475','#76a17d']:['#73976c','#87a26a','#597e5c','#a1b57b'];
 for(let i=0;i<(flower?8:7);i++){
   const angle=i*2.40+.2,len=between(.38,.60);const ex=Math.sin(angle)*between(.15,.35),ez=Math.cos(angle)*between(.15,.35),ey=.43+len;
   stick(p,[0,.42,0],[ex,ey,ez],.011,'#708763',5);leaf(p,ex*.58,ey-.14,ez*.6,.32,.145,greens[i%greens.length],1.13+random()*.38,angle+.3);
   leaf(p,ex,ey-.045,ez,.28,.127,greens[(i+1)%greens.length],1.28,angle-.2);
   if(flower&&i%2===0){
    const cols=['#8a9fb4','#9ba8ca','#b9b7d1','#a4b6c5','#c4c8d1'];
    for(let n=0;n<24;n++){const a=n*2.399,r=.11*Math.sqrt(n/24);const xx=ex+r*Math.cos(a),zz=ez+r*Math.sin(a),yy=ey+.07+.085*Math.sqrt(1-Math.pow(r/.115,2));blob(p,xx,yy,zz,.042,.032,.042,cols[(n+i)%5])}
   }
 }
 if(!flower){for(let i=0;i<2;i++){const end=[.22+.05*i,.11,.13*i];stick(p,[.11,.66,0],end,.013,'#778d65',5);for(let j=0;j<4;j++)leaf(p,.13+j*.037,.5-j*.12,.04*i,.25,.115,greens[(j+i)%4],1.85,1.12+j*.74)}}
 return p
}
function roundPlate(g,x,y,z,w,h,d,r,co){
 const s=new THREE.Shape(),l=-w/2,b=-h/2,rr=Math.min(r,w*.48,h*.48);
 s.moveTo(l+rr,b);s.lineTo(-l-rr,b);s.quadraticCurveTo(-l,b,-l,b+rr);s.lineTo(-l,-b-rr);s.quadraticCurveTo(-l,-b,-l-rr,-b);s.lineTo(l+rr,-b);s.quadraticCurveTo(l,-b,l,-b-rr);s.lineTo(l,b+rr);s.quadraticCurveTo(l,b,l+rr,b);
 const bevel=Math.min(d*.16,rr*.27,.008);
 const geo=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:6});
 const pos=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
 for(let i=0;i<pos.count;i++){const X=pos.getX(i),Y=pos.getY(i),Z=pos.getZ(i),nz=Math.abs(n.getZ(i)),ny=Math.abs(n.getY(i));if(nz>.45)uv.setXY(i,X/w+.5,Y/h+.5);else if(ny>.6)uv.setXY(i,X/w+.5,Z/d);else uv.setXY(i,Z/d,Y/h+.5)}
 return mesh(g,geo,co,x,y,z-d/2)
}
function lowSlab(g,x,y,z,w,d,h,r,c){
 const a=group(g,x,y,z);a.rotation.x=-Math.PI/2;return roundPlate(a,0,0,0,w,d,h,r,c)
}
function turn(g,x,y,z,pts,co,n=28){
 const geo=new THREE.LatheGeometry(pts.map(([a,b])=>new THREE.Vector2(a,b)),n);return mesh(g,geo,co,x,y,z)
}
function ring3(g,x,y,z,r,t,c,plane='xy',n=32){
 const o=mesh(g,new THREE.TorusGeometry(r,t,7,n),c,x,y,z);if(plane==='xz')o.rotation.x=Math.PI/2;if(plane==='yz')o.rotation.y=Math.PI/2;return o
}
function tubing(g,coords,r,co,n=8){
 const path=new THREE.CatmullRomCurve3(coords.map(p=>V(...p)));
 return mesh(g,new THREE.TubeGeometry(path,Math.max(12,coords.length*3),r,n,false),co,0,0,0)
}
function finish(color,roughness,metalness=0){return new THREE.MeshStandardMaterial({color,roughness,metalness,side:THREE.DoubleSide})}
function screw(g,x,y,z,r,co,slot='#536160'){
 const q=cylinder(g,x,y,z,r,r*.95,.008,co,14);q.rotation.x=Math.PI/2;
 const s=box(g,x,y,z+.0055,r*1.07,r*.15,.002,slot);s.rotation.z=.38
}
function kettle(g,x,y,z){
 const p=group(g,x,y,z);p.rotation.y=-.19;
 const enamel=finish('#dce4d8',.33,.08),blue=finish('#62899a',.28,.13),alloy=finish('#abb5a6',.25,.39),grip=finish('#6b5746',.46),body=[[.085,0],[.104,.009],[.128,.025],[.146,.067],[.155,.124],[.15,.18],[.129,.214],[.09,.233],[.081,.238],[.075,.229]];
 turn(p,0,0,0,body,enamel,40);ring3(p,0,.018,0,.117,.004,blue,'xz');ring3(p,0,.215,0,.120,.0035,blue,'xz');
 turn(p,0,0,0,[[.085,.230],[.100,.236],[.098,.246],[.071,.258],[.026,.267],[.002,.269]],enamel,36);ring3(p,0,.24,0,.098,.0048,blue,'xz');
 turn(p,0,0,0,[[.013,.265],[.015,.280],[.028,.285],[.026,.296],[.017,.304],[.002,.305]],grip,20);
 const spout=group(p,0,0,0);spout.rotation.y=.12;
 const rings=[[-.103,.10,.049],[-.145,.125,.049],[-.182,.157,.040],[-.205,.197,.031],[-.231,.215,.031],[-.241,.221,.036]];
 const ps=[],ns=[],uv=[];for(let i=0;i<rings.length-1;i++)for(let j=0;j<20;j++){
   function at(k,n){let [cx,cy,r]=rings[k],a=n*TAU/20;return [cx+.54*r*Math.sin(a),cy+.84*r*Math.sin(a),r*Math.cos(a)]}
   for(const v of [at(i,j),at(i+1,j),at(i+1,j+1),at(i,j),at(i+1,j+1),at(i,j+1)])ps.push(...v);
 }
 const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.Float32BufferAttribute(ps,3));sg.computeVertexNormals();mesh(spout,sg,enamel,0,0,0);
 const opening=cylinder(spout,-.239,.220,0,.029,.029,.004,'#547078',20);opening.rotation.z=.985;
 const rim=ring3(spout,-.242,.222,0,.034,.0034,blue);rim.rotation.set(Math.PI/2,0,0);rim.rotateY(.986);
 const curve=[];for(let i=0;i<=20;i++){const a=Math.PI*i/20;curve.push([.123*Math.cos(a),.19+.198*Math.sin(a),-.015])}tubing(p,curve,.0105,alloy);
 tubing(p,curve.slice(5,16),.017,grip);for(const xx of [-.122,.122]){screw(p,xx,.190,.001,.012,'#85978b');stick(p,[xx,.165,0],[xx,.198,0],.013,alloy)}
 const blossom=canvasMaterial(300,140,(c,W,H)=>{c.clearRect(0,0,W,H);stroke(c,[[30,112],[82,96],[125,78],[178,58],[225,31]],'#60848c',3.5);
 for(const [xx,yy,a] of [[77,97,-.58],[109,85,.31],[142,73,-.62],[177,57,.14],[201,40,-.78]]){
  c.save();c.translate(xx,yy);c.rotate(a);c.fillStyle='#72949b';c.beginPath();c.moveTo(0,0);c.bezierCurveTo(7,-13,20,-16,35,-16);c.quadraticCurveTo(24,-3,0,0);c.fill();c.restore()}
 for(let i=0;i<5;i++){const a=i*TAU/5;circle(c,176+Math.cos(a)*9,56+Math.sin(a)*9,6,'#ba826d')}circle(c,176,56,4,'#d5b780')
 },{alpha:true});mesh(p,new THREE.CylinderGeometry(.156,.158,.073,24,1,true,-1.03,1.65),blossom,0,.139,0);
}
function enamelCup(g,x,y,z){
 const p=group(g,x,y,z);const ivory=finish('#e7eadb',.26,.07),blue=finish('#577e8f',.25,.12);
 turn(p,0,0,0,[[.039,0],[.052,.005],[.059,.096],[.060,.102],[.054,.104],[.051,.096],[.046,.017],[0,.017]],ivory,30);
 ring3(p,0,.100,0,.058,.004,blue,'xz');ring3(p,0,.006,0,.048,.0025,blue,'xz');
 cylinder(p,0,.073,0,.051,.048,.003,finish('#9e7848',.18,.06),26);
 tubing(p,[[.052,.081,0],[.079,.082,0],[.086,.063,0],[.079,.039,0],[.054,.034,0]],.0075,ivory);
}


let pothosMaps;
function pothosTexture(base,mark,index){
 return canvasMaterial(240,340,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,w,h);grad.addColorStop(0,base[0]);grad.addColorStop(.47,base[1]);grad.addColorStop(1,base[0]);c.fillStyle=grad;c.fillRect(0,0,w,h);
  // Variegation belongs to the leaf and waxy ridges, including a few cream sectors.
  for(let i=0;i<(index%2?18:10);i++){
   let xx=between(.13,.85)*w, yy=between(.13,.82)*h,rad=between(4,20),sgn=xx<w*.52?-1:1;
   c.fillStyle=i%3?mark[0]:mark[1];c.globalAlpha=between(.39,.83);c.beginPath();c.moveTo(xx,yy);
   c.bezierCurveTo(xx+sgn*rad*.45,yy-rad*.45,xx+sgn*rad,yy-rad*1.75,xx+sgn*rad*1.2,yy-rad*1.91);
   c.bezierCurveTo(xx+sgn*rad*.93,yy-rad*.77,xx+sgn*rad*1.04,yy-rad*.51,xx+sgn*rad*.64,yy-rad*.34);
   c.lineTo(xx+sgn*rad*.69,yy-rad*.52);c.quadraticCurveTo(xx+sgn*rad*.22,yy+rad*.06,xx,yy);c.fill();
  }
  c.globalAlpha=1;
  if(index===1||index===3){c.fillStyle=index===1?'#bbc783':'#d0c98c';c.globalAlpha=.64;c.beginPath();c.moveTo(136,111);c.bezierCurveTo(158,94,189,63,214,50);c.bezierCurveTo(219,72,198,104,171,122);c.lineTo(186,110);c.lineTo(164,139);c.lineTo(158,129);c.quadraticCurveTo(149,127,136,146);c.fill();c.globalAlpha=1;}
  for(let k=0;k<9;k++){const yy=47+k*30;for(const s of [-1,1]){let reach=w*(.335-.023*k);c.strokeStyle='rgba(193,209,137,.54)';c.lineWidth=k<5?1.6:1;
   c.beginPath();c.moveTo(w*.505,yy);c.quadraticCurveTo(w*.50+s*reach*.53,yy+2,w*.5+s*reach,yy-22+k*.8);c.stroke()}}
  c.strokeStyle='rgba(213,218,148,.78)';c.lineWidth=3.1;c.beginPath();c.moveTo(121,46);c.bezierCurveTo(115,130,124,231,120,333);c.stroke();stroke(c,[[123,49],[121,155],[124,236],[121,332]],'rgba(66,114,68,.44)',1.5);grain(c,w,h,1000)
 },{rough:.49})
}
function heartLeaf(g,point,dir,length,width,variant,roll){
 if(!pothosMaps)pothosMaps=[
  pothosTexture(['#3f7959','#639361'],['#a7bb77','#d3cf8b'],0),pothosTexture(['#538658','#76a66a'],['#b8c47e','#ded699'],1),
  pothosTexture(['#366f57','#588963'],['#87a96e','#a9b67c'],2),pothosTexture(['#648e59','#8aa46a'],['#c4c47e','#e4dba0'],3)];
 const p=group(g,...point),vy=V(...dir).normalize(),nz=V(-.02,1,.80).addScaledVector(vy,-V(-.02,1,.80).dot(vy)).normalize(),vx=vy.clone().cross(nz).normalize();
 p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vx,vy,nz));p.rotateY(roll);
 // Strings around the cordate outline run through the basal notch, the lobed
 // shoulders and the long drip tip. The raised midrib folds both halves.
 const edge=[[0,0],[.24,-.13],[.41,-.128],[.515,-.01],[.54,.17],[.49,.35],[.41,.50],[.31,.63],[.20,.76],[.10,.88],[0,1]];
 const v=[],t=[],idx=[];for(let i=0;i<edge.length;i++){
  const a=i/(edge.length-1),[wr,ye]=edge[i],yc=a*.97,spineZ=(.105*Math.sin(a*Math.PI)-.135*a*a)*length;
  for(const side of [-1,-.5,0,.5,1]){const k=Math.abs(side),yy=yc+(ye-yc)*k,xx=side*wr;
   const zz=spineZ-.16*width*k*k*Math.sin(a*Math.PI)+.024*length*k*Math.sin(a*6.3+variant);
   v.push(xx*width,yy*length,zz);t.push(.5+xx*.91,1.-(yy+.15)/1.15);
  }
  if(i)for(let j=0;j<4;j++){const a=(i-1)*5+j,b=a+1,c=a+5,d=c+1;idx.push(a,b,d,a,d,c)}
 }
 const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(t,2));geom.setIndex(idx);geom.computeVertexNormals();mesh(p,geom,pothosMaps[variant%4],0,0,0)
}
function goldenPothos(g,x,y,z,size,stand){
 const p=group(g,x,y,z);p.scale.setScalar(size);
 let potY=.028;
 if(stand){
   const oak=finish('#a38462',.55);for(const xx of [-.161,.161])for(const zz of [-.148,.148]){const q=box(p,xx,.105,zz,.045,.21,.044,oak);q.rotation.z=-xx*.17;q.rotation.x=zz*.16}
   lowSlab(p,0,.217,0,.444,.405,.043,.033,oak);box(p,0,.159,.14,.34,.055,.035,'#8c765b');box(p,-.145,.159,0,.033,.055,.32,'#8d775d');potY=.246;
 }
 const pot=group(p,0,potY,0),glaze=finish('#93aba0',.37,.035),lip=finish('#abbaa5',.36,.045);
 turn(pot,0,0,0,[[.142,0],[.194,.008],[.209,.022],[.209,.036],[.194,.042],[.156,.026]],lip,32);
 turn(pot,0,.026,0,[[.135,0],[.153,.009],[.160,.048],[.183,.205],[.202,.282],[.200,.298],[.216,.307],[.217,.327],[.206,.337],[.187,.333],[.177,.303]],glaze,36);
 ring3(pot,0,.353,0,.211,.003,lip,'xz');ring3(pot,0,.099,0,.166,.0025,'#81988c','xz');
 cylinder(pot,0,.331,0,.187,.177,.016,'#655d45',26);
 for(let i=0;i<30;i++){const a=i*2.4,r=.16*Math.sqrt(i/30);blob(pot,r*Math.cos(a),.341,r*Math.sin(a),between(.006,.013),.006,between(.005,.013),i%4?'#817351':'#b8af83')}
 for(let vine=0;vine<7;vine++){
   const a=vine*2.399+.13,ux=Math.cos(a),uz=Math.sin(a),trailing=vine===0||vine===2||vine===4||vine===6;
   const ht=.49+.09*Math.sin(vine*1.7),start=[ux*.05,.34,uz*.05];
   const points=trailing?[start,[ux*.13,.49,uz*.12],[ux*.226,ht,uz*.213],[ux*.27,.39,uz*.245],[ux*.29,.24,uz*.27],[ux*.252,.118,uz*.26],[ux*.29,stand?-.02:.06,uz*.29]]:
                        [start,[ux*.075,.45,uz*.065],[ux*.12,.57,uz*.11],[ux*.16,.66,uz*.14],[ux*.20,.694,uz*.18]];
   const path=new THREE.CatmullRomCurve3(points.map(v=>V(...v)));mesh(pot,new THREE.TubeGeometry(path,22,.0063,6,false),'#849665',0,0,0);
   for(let k=0;k<(trailing?5:4);k++){
    const u=(k+1)/(trailing?6:5),at=path.getPointAt(u),angle=a+(k%2?.78:-.64),cx=Math.cos(angle),cz=Math.sin(angle),fall=trailing&&k>1;
    const tip=at.clone().add(V(cx*.073,.031,cz*.065));
    stick(pot,at.toArray(),tip.toArray(),.0051,'#9caa73',5);
    let len=(trailing?.20:.243)*(1-.13*Math.abs(.4-u))*(.92+.13*Math.sin(k*2+vine));
    heartLeaf(pot,tip.toArray(),[cx*.62,fall?-.65-.13*k:.05+.21*Math.cos(k*2.1),cz*.84],len,len*(.77+.07*Math.sin(vine)),(k+2*vine)%4,(k%2-.5)*.29);
   }
 }
 const trailing=new THREE.CatmullRomCurve3([V(.06,.342,.07),V(.148,.505,.16),V(.191,.483,.223),V(.21,.322,.248),V(.19,.17,.258),V(.186,.083,.253)]);
 mesh(pot,new THREE.TubeGeometry(trailing,20,.0065,6,false),'#95a16b',0,0,0);
 for(const [t,dx,sz,varn] of [[.41,-.32,.226,3],[.65,.48,.207,1],[.88,-.23,.19,0]]){const o=trailing.getPointAt(t),tip=o.clone().add(V(dx*.11,.022,.018));stick(pot,o.toArray(),tip.toArray(),.005,'#9aa76c',5);heartLeaf(pot,tip.toArray(),[dx,-.89,.14],sz,sz*.89,varn,-.07)}
 return p;
}


function vending(g,x,y,z){
 const p=group(g,x,y,z);p.rotation.y=.05;
 const fac=canvasMaterial(512,860,(c,w,h)=>{
 fill(c,0,0,w,h,'#d5dfd5');fill(c,18,13,476,116,'#3c797d');txt(c,'汐 風 サ イ ダ ー',257,55,42,'#f6f4dd',700,'center');txt(c,'S H I O K A Z E   S O D A',255,103,19,'#d4e5d8',600,'center');
 fill(c,20,143,473,388,'#738f88');fill(c,30,154,453,367,'#d4e9dc');
 const cols=['#d6aa59','#96b5ae','#dc8d79','#7dabb3','#a6b477','#cbab80','#a7abbd'];
 for(let j=0;j<3;j++){for(let i=0;i<7;i++){const xx=49+i*62,yy=175+j*119;const co=cols[(i+j*3)%7];
  fill(c,xx+7,yy+1,21,8,'#839d96');fill(c,xx+9,yy+8,16,6,'#c2d8c9');fill(c,xx+3,yy+15,30,62,co);
  fill(c,xx+3,yy+30,30,25,'#e5e4c8');fill(c,xx+6,yy+33,24,4,co);fill(c,xx+6,yy+40,18,3,co);fill(c,xx+5,yy+17,3,52,'rgba(255,255,255,.43)');
  fill(c,xx,yy+83,37,12,'#446767');circle(c,xx+19,yy+89,3,'#c0dfad')}
  fill(c,28,273+j*119,456,7,'#8ba59a')}
 fill(c,24,546,234,76,'#4d8c8a');txt(c,'つ め た い',142,582,30,'#e3ebd5',700,'center');
 fill(c,333,556,146,154,'#719190');fill(c,352,570,105,33,'#394e4d');txt(c,'120',437,586,24,'#d8bf8e',700,'right');
 fill(c,351,627,52,10,'#3f5654');circle(c,435,648,16,'#a1ab99');fill(c,427,642,19,3,'#69766c');
 fill(c,33,727,278,62,'#5d7771');fill(c,45,743,254,34,'#384f4d');for(let j=0;j<7;j++)fill(c,351,738+j*9,105,4,'#95aaa0');
 grain(c,w,h,3700)
 },{emit:0xa3b49b});
 box(p,0,.92,0,.92,1.80,.48,'#9eb8af');box(p,0,.93,.248,.93,1.81,.09,'#cbd6ca');board(p,0,.94,.298,.87,1.71,fac);
 for(const xx of [-.31,.31])box(p,xx,.044,0,.16,.086,.34,'#697b70');
 let aw=box(p,0,1.99,.13,1.17,.075,.88,'#798e80');aw.rotation.x=.105;box(p,0,1.936,.565,1.19,.07,.051,'#9a8268');
 for(let i=0;i<12;i++){const xx=between(-.55,.55);box(p,xx,1.94,.593,between(.009,.05),between(.007,.04),.007,'#ac805f')}
 for(const xx of [-.47,.47])beam(p,[xx,1.74,-.17],[xx,1.97,.4],.036,.035,'#6b8072');
}
function waitingRoom(root,signs,glass,anim){
 const g=group(root,3.07,1.26,-7.45),w=5.18,d=3.87,a=w/2,b=d/2,E=2.65;
 const wood='#876f51',dark='#52655a',sill='#84998a';
 box(g,0,.05,0,w+.20,.1,d+.18,'#9cafa4');box(g,0,.13,0,w-.03,.09,d-.04,'#bbc0a8');
 box(g,0,1.40,-b,w,2.61,.112,'#dedcc3');box(g,0,.42,-b+.064,w,.6,.035,'#91a59b');box(g,0,.744,-b+.07,w,.057,.044,'#898c78');
 // The tongue-and-groove back wall is lit through uninterrupted glazing on two faces.
 for(let i=0;i<33;i++)box(g,-a+.09+.155*i,.425,-b+.087,.012,.58,.009,'#8e9988');
 for(const x of [-a,-1.21,.12,1.42,a])box(g,x,1.42,-b+.065,.084,2.7,.079,wood);
 box(g,-a,1.40,0,.13,2.61,d,'#d0d0b8');
 box(g,a,.18,0,.1,.28,d,'#95aa9a');
 box(g,0,E,0,w+.13,.14,d+.15,'#8b876c');box(g,0,E-.091,0,w-.15,.044,d-.12,'#ded9bd');
 for(const z of [-1.32,-.19,1.0])box(g,0,E-.14,z,w-.08,.098,.081,wood);
 for(const x of [-a,-1.61,-.63,.36,1.46,a]){
   box(g,x,1.42,b,.095,2.62,.105,wood);box(g,x,.24,b,.114,.24,.134,'#718d7f')
 }
 // An open sliding door to the left. The front sill ends at the door frame.
 for(const [l,r] of [[-a,-1.61],[-.63,.36],[.36,1.46],[1.46,a]]){
   let x=(l+r)/2;frame(g,x,1.25,b,r-l-.075,2.12,wood,glass);box(g,x,.81,b+.03,r-l,.047,.057,sill);
 }
 box(g,0,2.36,b,w+.03,.10,.127,wood);for(const [l,r] of [[-a,-1.61],[-1.61,-.63],[-.63,.36],[.36,1.46],[1.46,a]])frame(g,(l+r)/2,2.487,b,r-l-.076,.183,wood,glass);
 for(let i=0;i<3;i++){let z=-b+(i+.5)*d/3;frame(g,a,1.37,z,d/3-.075,2.12,wood,glass,true);box(g,a,0.82,z,.092,.048,d/3-.035,sill)}
 // A hand-painted enamel ferry sign and projecting boarding marker.
 box(g,.04,2.50,b+.099,2.85,.53,.088,'#5f6c5d');board(g,.04,2.50,b+.149,2.77,.474,signs.wait);
 box(g,-a+.14,1.94,b+.09,.45,.234,.084,'#a2a58d');board(g,-a+.14,1.94,b+.137,.41,.203,signs.pier);
 hipRoof(g,0,E+.21,0,w+.7,d+.76,.89);
 // Wooden benches and a passenger's folded local paper.
 bench(g,-.64,-.93,2.64,true);const sideBench=bench(g,-2.02,-.19,1.38,true);sideBench.rotation.y=Math.PI/2;
 const newspaper=canvasMaterial(250,180,(c,w,h)=>{fill(c,0,0,w,h,'#dfdcc5');txt(c,'港町だより',13,27,27,'#5a6355',700);fill(c,12,49,226,2,'#657064');for(let n=0;n<11;n++)for(let j=0;j<3;j++)fill(c,13+j*77,58+n*9,between(45,66),2,'#919585');fill(c,93,65,61,39,'#8b9e8d');grain(c,w,h,300)});
 let paper=surface(g,-.28,.527,-.92,.37,.235,newspaper);paper.rotation.z=.18;
 box(g,1.047,.70,-1.39,1.30,.067,.53,wood);for(const xx of [.49,1.60])for(const zz of [-1.58,-1.20])box(g,xx,.423,zz,.051,.51,.057,wood);
 kettle(g,1.465,.735,-1.42);enamelCup(g,1.60,.735,-1.205);
 goldenPothos(g,2.07,.175,-1.33,.95,true);goldenPothos(g,-2.22,.175,1.35,.59,false);
 box(g,-.39,1.57,-b+.084,1.05,1.12,.05,'#8d8170');board(g,-.39,1.57,-b+.112,.996,1.075,signs.timetable);
 const clk=board(g,1.08,2.03,-b+.125,.505,.505,signs.clock);clk.rotation.z=-.062;
 const postcard=canvasMaterial(270,340,(c,w,h)=>{fill(c,0,0,w,h,'#e9debe');fill(c,12,12,246,203,'#aec9be');circle(c,176,80,31,'#efce91');
 for(let j=0;j<3;j++){c.fillStyle=['#94b2a4','#739c93','#5f8b88'][j];c.beginPath();c.moveTo(12,176);for(let i=0;i<=25;i++)c.lineTo(12+i*9.8,134+j*13+16*Math.sin(i*.43+j*1.5)+5*Math.sin(i));c.lineTo(258,214);c.lineTo(12,214);c.fill()}
 txt(c,'灯 島 へ',135,254,35,'#476b60',700,'center');txt(c,'ちいさな船の旅',135,301,20,'#847c62',500,'center');grain(c,w,h)});
 board(g,-1.52,1.62,-b+.08,.66,.83,postcard);for(const dx of [-.276,.276])box(g,-1.52+dx,2.02,-b+.094,.063,.067,.006,'#c4b997');
 // Period lamps pendant from short brass stems.
 for(const x of [-1.23,1.19]){stick(g,[x,E-.08,.24],[x,E-.36,.24],.014,'#6e7160');cylinder(g,x,E-.42,.24,.07,.195,.11,'#8a9686',18);cylinder(g,x,E-.475,.24,.167,.17,.015,'#f4e7bd',18)}
 for(let i=0;i<6;i++)box(g,-1.13,.168,b-.19+i*.069,.78,.014,.032,'#8c9b8c');
 // Annexe on the right with a sheltered soda vending machine and a hydrangea pot.
 vending(g,a+.65,.055,.71);houseplant(g,2.58,.05,b+.32,.73,true);houseplant(g,-1.95,.055,b+.32,.61,true);
 for(const z of [-b+.12,b-.19]){stick(g,[a+.27,2.73,z],[a+.12,2.37,z],.038,'#839486');stick(g,[a+.12,2.37,z],[a+.12,.15,z],.04,'#879b8b');for(const y of [.53,1.85])cylinder(g,a+.12,y,z,.045,.045,.05,'#5d7d70',10)}
 lamp(g,-1.64,2.24,b+.15);
 return g
}

function makeTreeCrown(seedOffset){
 const bands=9,sides=18,pts=[],norm=[],cols=[],uv=[],n1=seedOffset*.78,n2=seedOffset*.46;
 function pt(j,i){
  const theta=TAU*i/sides,lat=-Math.PI/2+Math.PI*j/bands,ct=Math.cos(lat),st=Math.sin(lat);
  let rad=ct*(1+.147*Math.sin(5*theta+n1+1.72*lat)*ct+.086*Math.cos(3*theta+lat*3+n2)*ct+.082*Math.sin(7*theta-lat*5)*ct+.055*Math.cos(theta*2+lat*3.6+n1));
  const yy=st*(1+.11*ct*Math.sin(theta*5+n2))+.103*ct*Math.cos(theta*3+n1)+.043*ct*Math.sin(theta*6+lat*4+n2);
  return V(rad*Math.cos(theta),yy,rad*Math.sin(theta))
 }
 function tri(p,q,r){const normal=q.clone().sub(p).cross(r.clone().sub(p)).normalize();const mid=p.clone().add(q).add(r).divideScalar(3);
   if(normal.dot(mid)<0){let k=q;q=r;r=k;normal.multiplyScalar(-1)}
   const lum=Math.max(0,Math.min(1,(mid.y*.32+.58-.15*mid.x+.105*mid.z)))+.044*Math.sin(5*mid.x+4*mid.y+n1)+.024*Math.cos(mid.z*9+mid.y*6+n2);
   // A slightly cooler lower crown and sunlit leaves with ochre tips.
   const shadow=new THREE.Color('#659f96'),light=new THREE.Color('#b9d69e');const col=shadow.lerp(light,Math.max(0,Math.min(1,lum)));
   for(const v of [p,q,r]){pts.push(v.x,v.y,v.z);const sn=v.clone().normalize().lerp(normal,.27).normalize();norm.push(sn.x,sn.y,sn.z);cols.push(col.r,col.g,col.b);uv.push(0,0)}
 }
 for(let j=0;j<bands;j++)for(let i=0;i<sides;i++){const p=pt(j,i),q=pt(j,i+1),r=pt(j+1,i+1),s=pt(j+1,i);if(j>0)tri(p,q,s);if(j<bands-1)tri(q,r,s)}
 const geo=new THREE.BufferGeometry();for(const [name,array,n] of [['position',pts,3],['normal',norm,3],['color',cols,3],['uv',uv,2]])geo.setAttribute(name,new THREE.Float32BufferAttribute(array,n));return geo;
}
function pineTree(g,x,y,z,h,width,anim,type='pine'){
 const trunk=group(g,x,y,z),id=random()*17,lean=between(-.16,.14),isPine=type==='pine';const bark=['#6a7363','#727565','#777969'][Math.floor(random()*3)];
 const p0=[0,0,0],p1=[-h*.036,h*.39,h*.012],p2=[lean*h,h*.76,-h*.033],p3=[h*(lean+.02),h*.93,h*.048];
 stick(trunk,p0,p1,h*.043,bark,7);stick(trunk,p1,p2,h*.033,bark,7);stick(trunk,p2,p3,h*.021,bark,6);
 let n=isPine?5:6;
 const canopy=group(trunk,0,0,0),variety=['#a5c4a0','#a8cdaa','#aac7a4','#b5cda4','#a8c6a7'];
 const col=variety[Math.floor(random()*variety.length)];
 const m=new THREE.MeshStandardMaterial({color:col,roughness:1,vertexColors:true,side:THREE.DoubleSide});
 for(let i=0;i<n;i++){
   const a=i*2.399+id,percent=i/(n-1),r=(1-percent*.65)*width*between(.33,.59);
   const xx=p2[0]*percent*.58+Math.cos(a)*r,zz=Math.sin(a)*r,hp=h*((isPine?.47:.56)+percent*(isPine?.49:.41));
   const inner=[p1[0]*(1-percent)+p2[0]*percent,hp-h*.15,p1[2]+p2[2]*percent];
   stick(trunk,inner,[xx*.63,hp-h*.11,zz*.65],h*.018,bark,6);stick(trunk,[xx*.63,hp-h*.11,zz*.65],[xx,hp,zz],h*.013,bark,6);
   for(let j=0;j<(isPine?3:2);j++){
     const g1=makeTreeCrown(id+i+j*.8),rr=width*(isPine?.47:.48)*between(.74,1.18)*(1-percent*.13),sy=rr*(isPine?between(.31,.55):between(.72,1.02));
     const o=mesh(canopy,g1,m,xx+(j-1)*rr*.46,hp+(j%2)*sy*.25,zz+Math.sin(a+j)*rr*.26);o.scale.set(rr,sy,rr*between(.63,.9));o.rotation.y=between(-3,3);
     fluffCrown(canopy,o.position.x,o.position.y,o.position.z,o.scale.x,o.scale.y,o.scale.z,isPine,j);
   }
 }
 anim.trees.push({g:canopy,x,z,k:id,bark:trunk});
 return trunk;
}
function hillFront(x){
 const pts=[[-12.91,-6.35],[-11.4,-6.83],[-9.50,-7.90],[-8.50,-8.9],[-7.72,-9.91],[-6.1,-10.37],[-4.72,-11.53]];
 for(let i=1;i<pts.length;i++)if(x<=pts[i][0]){let t=(x-pts[i-1][0])/(pts[i][0]-pts[i-1][0]);return pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t}
 return -11.53
}
function hillHeight(x,z){
 const depth=hillFront(x)+12.92,q=THREE.MathUtils.clamp((-z+hillFront(x))/depth,0,1),l=THREE.MathUtils.clamp((-x-4.65)/8.2,0,1);
 return .42+(1.0+2.42*l)*Math.min(1,q*1.45)+.29*l+(.13*Math.sin(x*2.0+z)+.09*Math.sin(1.3*z-x))*(.2+.8*q);
}
function geologicalCut(topHeight,length,west){
 // A continuous texture crosses every triangle of the cut. Beds have a slight
 // geological dip; only the loam, turf seam and roots follow the hillside.
 const maxY=4.35, H=480,W=960;
 return canvasMaterial(W,H,(c,w,h)=>{
  const yy=worldY=>h*(1-(worldY+.05)/maxY);
  const crest=u=>yy(topHeight(Math.max(0,Math.min(1,u))));
  const base=c.createLinearGradient(0,0,0,h);base.addColorStop(0,'#a5b7a5');base.addColorStop(.47,'#a0af9f');base.addColorStop(1,'#839b99');c.fillStyle=base;c.fillRect(0,0,w,h);
  // Water-worn silty sandstone over darker lenticular beds.
  const beds=['rgba(92,118,116,.36)','rgba(165,169,141,.41)','rgba(189,186,155,.44)','rgba(122,150,143,.51)','rgba(142,147,129,.36)','rgba(191,194,167,.31)'];
  for(let j=0;j<14;j++){
   const level=-.37+j*.30,thick=between(.05,.22),phase=between(0,6);
   let upper=[],lower=[];
   for(let i=0;i<=52;i++){
    const u=i/52,y=level+(west?.22:-.27)*(u-.5)+.051*Math.sin(u*11.3+phase)+.023*Math.sin(u*24+j*.34)+.012*Math.sin(u*61+j*.7);
    upper.push([u*w,yy(y)]);lower.push([u*w,yy(y-thick*(.70+.28*Math.sin(u*9+j))-.014*Math.sin(u*33+phase))]);
   }
   c.beginPath();c.moveTo(...upper[0]);for(const p of upper.slice(1))c.lineTo(...p);for(const p of lower.reverse())c.lineTo(...p);c.closePath();c.fillStyle=beds[j%beds.length];c.fill();
   if(j%3!==0)stroke(c,upper,'rgba(81,112,110,.24)',between(.7,1.9));
  }
  for(let i=0;i<190;i++){let x=between(0,w),y=between(0,h),r=between(4,28);stroke(c,[[x,y],[x+r*.42,y+between(-1,1)],[x+r,y+between(-2,2)]],i%3?'rgba(206,210,184,.22)':'rgba(83,111,107,.15)',between(.55,1.8))}
  for(let j=0;j<15;j++){
    let x=between(0,w),y=between(30,h-36);const n=3+(j%6),pts=[[x,y]];
    for(let k=0;k<n;k++){x+=between(-6,8);y+=between(5,13);pts.push([x,y])}
    stroke(c,pts,'rgba(71,100,96,.30)',between(.7,1.5));if(j%3===0)stroke(c,[pts[1],[pts[1][0]+9,pts[1][1]+6],[pts[1][0]+14,pts[1][1]+6]],'rgba(83,109,101,.25)',.85)
  }
  const loam=u=>crest(u)+(28+8*Math.sin(13*u)+6*Math.sin(u*28+.4));
  let top=[],bottom=[];for(let i=0;i<=120;i++){let u=i/120;top.push([u*w,crest(u)-2]);bottom.push([u*w,loam(u)])}
  c.beginPath();c.moveTo(...top[0]);for(const p of top.slice(1))c.lineTo(...p);for(const p of bottom.slice().reverse())c.lineTo(...p);c.closePath();c.fillStyle='#9b9e84';c.fill();
  stroke(c,bottom,'rgba(125,138,116,.65)',2);const seam=top.map(([x,y])=>[x,y+5.4+1.7*Math.sin(x*.06)]);
  stroke(c,seam,'#879b79',10);stroke(c,top.map(([x,y])=>[x,y+1.5]),'#a6b78d',3.4);
  for(let i=0;i<1150;i++){
    const x=between(0,w),u=x/w,y=between(crest(u)+8,loam(u)-2),rr=between(.6,2.8);c.fillStyle=i%3?'rgba(189,188,158,.50)':'rgba(104,119,97,.41)';
    c.beginPath();c.moveTo(x-rr,y);c.lineTo(x+rr*.26,y-rr*.62);c.lineTo(x+rr,y);c.lineTo(x+rr*.36,y+rr*.54);c.fill()
  }
  for(let i=0;i<33;i++){
    const x=between(8,w-8),y=crest(x/w)+4.2,d=between(8,31),s=between(-8,8);stroke(c,[[x,y],[x+s*.3,y+d*.34],[x+s*.12,y+d*.65],[x+s,y+d]],'rgba(192,180,145,.73)',between(.5,1.3));
    if(i%3===0)stroke(c,[[x+s*.12,y+d*.65],[x+s*.12+6,y+d*.8],[x+s*.12+7,y+d*.90]],'rgba(192,180,145,.65)',.76)
  }
  grain(c,w,h,9000)
 })
}


function terrain(g){
 const cols=31,rows=22,pp=[],cc=[],nn=[],tex=[];
 function point(i,j){const x=-12.91+(12.91-4.72)*i/cols,z=-12.91+(hillFront(x)+12.91)*j/rows;return V(x,hillHeight(x,z),z)}
 function tri(...points){
   const n=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();if(n.y<0){[points[1],points[2]]=[points[2],points[1]];n.negate()}
   for(const p of points){
    const moss=.50+.15*Math.sin(p.x*2.22+p.z*1.4)+.12*Math.cos(p.x*.84-p.z*2.15);
    const c=new THREE.Color('#83a58f').lerp(new THREE.Color('#b5c396'),moss);
    pp.push(p.x,p.y,p.z);cc.push(c.r,c.g,c.b);nn.push(n.x,n.y,n.z);tex.push(0,0)
   }
 }
 for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){let a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);tri(a,b,c);tri(a,c,d)}
 const ge=new THREE.BufferGeometry();
 for(const [k,ary,size] of [['position',pp,3],['color',cc,3],['normal',nn,3],['uv',tex,2]])ge.setAttribute(k,new THREE.Float32BufferAttribute(ary,size));
 mesh(g,ge,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}),0,0,0);
 const faceMat=new THREE.MeshStandardMaterial({color:'#849184',side:THREE.DoubleSide,roughness:1});
 const westCut=geologicalCut(u=>hillHeight(-12.91,-12.91+u*(hillFront(-12.91)+12.91)),hillFront(-12.91)+12.91,true);
 const northCut=geologicalCut(u=>hillHeight(-12.91+(12.91-4.72)*u,-12.91),12.91-4.72,false);
 function cut(a,b,u,v,material){face(g,[[a.x,-.05,a.z],[b.x,-.05,b.z],[b.x,b.y,b.z],[a.x,a.y,a.z]],[[u,0],[v,0],[v,(b.y+.05)/4.35],[u,(a.y+.05)/4.35]],material)}
 for(let i=0;i<cols;i++)for(const j of [0,rows])cut(point(i,j),point(i+1,j),i/cols,(i+1)/cols,j===0?northCut:faceMat);
 for(let j=0;j<rows;j++)for(const i of [0,cols])cut(point(i,j),point(i,j+1),j/rows,(j+1)/rows,i===0?westCut:faceMat);
 // Irregular dry-stone retaining course, with moss growing out of the joints.
 const stone=['#849e98','#a2b2a6','#adb8ac','#91aaa1','#b2bbaa'];
 for(let j=0;j<3;j++){let x=-12.83,i=0;while(x<-4.89){
   const len=between(.24,.46),xx=x+len/2,zz=hillFront(xx),slope=(hillFront(xx+.08)-hillFront(xx-.08))/.16,h=.155+((i+j)%3)*.012;
   retainingStone(g,xx,.072+j*.158,zz+.027,len*Math.sqrt(1+slope*slope)-.015,h,-Math.atan(slope),stone[(i+j)%5]);
   x+=len;i++
 }}
 for(let i=0;i<175;i++){
 const x=between(-12.73,-4.9),z=between(-12.78,hillFront(x)-.13),y=hillHeight(x,z);const h=between(.065,.17);
 for(let j=0;j<3;j++){const a=between(0,TAU),xx=x+Math.cos(a)*.05,zz=z+Math.sin(a)*.05;const m=mat(j%2?'#8caa75':'#a8b782');m.side=THREE.DoubleSide;
 face(g,[[xx-.018,y-.01,zz],[xx+.025,y,zz-.018],[xx+Math.sin(a)*.07,y+h,zz+Math.cos(a)*.06]],[[0,0],[1,0],[.5,1]],m)}
 }
}
function shutters(g,x,y,z,w,h){
 box(g,x,y,z,w,h,.035,'#6c7e75');for(let i=0;i<8;i++)box(g,x-w*.43+i*w*.122,y,z+.024,w*.09,h*.96,.028,i%2?'#819082':'#748879');
 for(const k of [-1,1])box(g,x,y+k*h*.43,z+.031,w*.99,.035,.043,'#62776d')
}
function home(g,x,y,z,w,d,h,variant,gl){
 const p=group(g,x,y,z),E=h,wall=['#e8dfc3','#d6d7c0','#e7cbae'][variant],beams=['#897962','#7e8270','#8d7b62'][variant];
 box(p,0,-.115,0,w+.14,.25,d+.12,'#9caa97');box(p,0,E/2,0,w,E,d,wall);
 for(const xx of [-w/2+.04,w/2-.04])for(const zz of [-d/2+.02,d/2-.02])box(p,xx,E/2,zz,.075,E,.065,beams);
 for(const yy of [E*.09,E*.47,E*.90])box(p,0,yy,d/2+.016,w,.045,.045,beams);
 for(const [xx,ww] of [[-w*.245,w*.325],[w*.175,w*.32]]){
 const yy=E*.65,ht=E*.287;
 box(p,xx,yy,d/2+.032,ww+.07,ht+.09,.04,'#727a68');box(p,xx,yy,d/2+.061,ww,ht,.03,'#96ada6');box(p,xx+ww*.2,yy,d/2+.08,.025,ht,.018,beams);
 board(p,xx-ww*.22,yy+.014,d/2+.085,ww*.436,ht*.76,gl);shutters(p,xx-ww*.63,yy,d/2+.025,ww*.22,ht+.018);
 box(p,xx,yy-ht*.57,d/2+.085,ww+.09,.042,.11,beams);
 }
 box(p,-w*.20,E*.22,d/2+.028,w*.25,E*.41,.037,'#7c7e6a');for(let j=0;j<5;j++)box(p,-w*.30+j*w*.051,E*.22,d/2+.053,.014,E*.394,.013,'#a49e83');
 box(p,w*.235,E*.245,d/2+.032,w*.30,E*.27,.032,'#a4b6aa');for(let i=0;i<3;i++)box(p,w*.1+i*w*.11,E*.245,d/2+.058,.019,E*.27,.015,beams);
 box(p,w/2+.017,E*.64,0,.035,E*.27,d*.5,'#95aca2');for(let j=0;j<4;j++)box(p,w/2+.043,E*.64,-d*.238+j*d*.15,.024,E*.27,.024,beams);
 if(variant===1)hipRoof(p,0,E+.075,0,w+.32,d+.32,.43,true,variant);
 else gableTileRoof(p,0,E+.075,0,w+.32,d+.32,.52,variant);
 const aw=box(p,0,E*.464,d/2+.14,w+.13,.055,.37,'#798984');aw.rotation.x=.15;
 if(variant===0){const ext=group(p,-w*.25,.05,d/2+.17);box(ext,0,E*.35,0,w*.52,E*.7,.47,'#d3d5bd');const r=box(ext,0,E*.74,0,w*.65,.074,.68,'#71858a');r.rotation.x=.16;
 box(ext,0,E*.40,.244,w*.39,E*.37,.026,'#99ada0');box(ext,0,E*.40,.268,.025,E*.40,.019,beams)}
 if(variant===1){
 const poleX=w*.22;stick(p,[poleX,E+.16,-.08],[poleX,E+1.18,-.08],.018,'#7c8c80',7);
 stick(p,[poleX-.31,E+1.08,-.08],[poleX+.32,E+1.08,-.08],.012,'#7b8b80',6);
 for(let j=0;j<5;j++)stick(p,[poleX-.26+j*.13,E+1.08,-.22],[poleX-.26+j*.13,E+1.08,.08],.012,'#7b8b80',5);
 }
 return p
}
function hillside(root,glass,anim){
 const g=group(root,.065,1.25,.035);terrain(g);richerHills(g);
 // Roof heights descend toward the quay, with a narrow stone path between the front gardens.
 for(const [x,z,w,d,h,varn,angle] of [[-11.55,-11.59,1.94,1.40,1.59,0,-.10],[-8.89,-11.93,1.88,1.37,1.49,1,.12],[-6.41,-12.04,1.55,1.2,1.25,2,-.14]]){
 const ground=hillHeight(x,z);const p=home(g,x,ground+.04,z,w,d,h,varn,glass);p.rotation.y=angle;
 // The front porch meets the terrace with a stone foundation, even on the downward side.
 box(p,0,-.29,0,w+.17,.53,d+.12,'#97a18e');
 }
 for(const [x,z,h,rad,kind] of [
 [-11.90,-9.83,2.53,1.11,'pine'],[-10.40,-10.88,2.58,.97,'pine'],[-11.99,-12.03,2.87,.77,'broad'],
 [-9.86,-12.17,2.15,.73,'broad'],[-7.72,-12.10,2.29,.76,'pine'],[-5.43,-12.20,1.66,.52,'broad'],
 [-10.91,-8.74,1.65,.80,'pine'],[-8.85,-9.62,1.51,.68,'broad'],[-7.35,-10.61,1.36,.56,'broad'],
 [-11.98,-7.71,1.34,.51,'broad'],[-6.15,-10.99,1.06,.41,'pine']
 ])pineTree(g,x,hillHeight(x,z),z,h,rad,anim,kind);
 // Tan gravel steps with individual leading edges, rising from the harbour track.
 for(let i=0;i<23;i++){const t=i/22,x=-10.17+.31*Math.sin(t*6.1)+t*.20,z=-7.47-t*3.64;const yy=hillHeight(x,z);
   const o=box(g,x,yy+.023,z,.43,.069,.237,i%3?'#c0b8a1':'#b1af99');o.rotation.y=.12*Math.cos(t*6.1);
 }
 for(let i=0;i<37;i++){const x=between(-12.41,-6.0),z=between(-12.28,hillFront(x)-.22),yy=hillHeight(x,z);
 if(Math.abs(x+10.1)<.43)continue;for(let j=0;j<3;j++){let m=mat(['#8da585','#809e7c','#a3b48c'][(i+j)%3]);const o=blob(g,x+j*.10,yy+.07,z+Math.sin(j)*.07,.25,.16,.22,m,primitive.crown);o.rotation.y=random()*5}
 }
}

function gear(root){
 // A fine-mesh landing net leans against the waterside wall beside the work pails.
 const g=group(root,-1.04,1.28,-4.855);
 const n=group(g,0,.01,0);n.rotation.z=-.31;n.rotation.x=-.15;stick(n,[0,0,0],[0,1.47,0],.023,'#a59169',9);
 stick(n,[0,.035,0],[0,.225,0],.030,'#62776c',9);stick(n,[0,1.37,0],[0,1.50,0],.036,'#8d9b87',9);
 for(let i=0;i<24;i++){const a=i*TAU/24,b=(i+1)*TAU/24;stick(n,[.255*Math.cos(a),1.79+.31*Math.sin(a),0],[.255*Math.cos(b),1.79+.31*Math.sin(b),0],.014,'#788f84',7)}
 const net=canvasMaterial(128,160,(c)=>{const gg=c.createRadialGradient(64,78,5,64,78,78);gg.addColorStop(0,'rgba(34,78,77,.05)');gg.addColorStop(.8,'rgba(46,79,77,.18)');gg.addColorStop(1,'rgba(46,79,77,0)');
 c.save();c.beginPath();c.ellipse(64,80,63,79,0,0,TAU);c.clip();c.fillStyle=gg;c.fillRect(0,0,128,160);for(let j=-180;j<160;j+=13){stroke(c,[[j,0],[j+170,160]],'rgba(76,106,92,.8)',1.7);stroke(c,[[j+150,0],[j-20,160]],'rgba(76,106,92,.75)',1.55)}c.restore()},{alpha:true});
 board(n,0,1.79,.0002,.51,.62,net);
 for(let i=0;i<2;i++){
 const p=group(g,.36+i*.34,.012,.057+i*.035),co=i?'#85a5aa':'#c8c6aa';cylinder(p,0,.136,0,.153,.123,.26,co,16);cylinder(p,0,.267,0,.151,.15,.012,'#668782',16);cylinder(p,0,.269,0,.128,.128,.015,'#85a39a',16);
 for(let j=0;j<12;j++){const a=j*Math.PI/12,b=(j+1)*Math.PI/12;stick(p,[.153*Math.cos(a),.22+.173*Math.sin(a),.035*Math.sin(a)],[.153*Math.cos(b),.22+.173*Math.sin(b),.035*Math.sin(b)],.008,'#72877b',5)}
 }
}
function compact(base,exclude) {
 // Batch static parts in object space; preserve the separately animated crowns, curtain and caustics.
 base.updateWorldMatrix(true,true);
 const inverse=base.matrixWorld.clone().invert(),matrix=new THREE.Matrix4(),nm=new THREE.Matrix3(),p=V(0,0,0),n=V(0,0,0);
 const todo=[],bags=new Map(),colorMat=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.84,metalness:.025,side:THREE.DoubleSide,vertexColors:true});
 function collect(obj){if(exclude.has(obj)||obj.isInstancedMesh)return;if(obj.isMesh)todo.push(obj);for(const child of obj.children)collect(child)}
 for(const child of base.children)collect(child);
 for(const obj of todo){
   const m=obj.material,geo=obj.geometry;
   let keepsMaterial=!!m.map||m.transparent||m.roughness<.5;const dest=keepsMaterial?m:colorMat;
   if(!bags.has(dest))bags.set(dest,{pos:[],norm:[],uv:[],color:[]});
   const bag=bags.get(dest),att=geo.attributes,ind=geo.index,tint=m.color;
   matrix.multiplyMatrices(inverse,obj.matrixWorld);nm.getNormalMatrix(matrix);
   const count=ind?ind.count:att.position.count;
   for(let i=0;i<count;i++){
     const j=ind?ind.getX(i):i;p.fromBufferAttribute(att.position,j).applyMatrix4(matrix);bag.pos.push(p.x,p.y,p.z);
     if(att.normal){n.fromBufferAttribute(att.normal,j).applyNormalMatrix(nm);bag.norm.push(n.x,n.y,n.z)}else bag.norm.push(0,1,0);
     if(att.uv)bag.uv.push(att.uv.getX(j),att.uv.getY(j));else bag.uv.push(0,0);
     if(!keepsMaterial){if(att.color)bag.color.push(att.color.getX(j)*tint.r,att.color.getY(j)*tint.g,att.color.getZ(j)*tint.b);else bag.color.push(tint.r,tint.g,tint.b)}
   }
   obj.removeFromParent()
 }
 for(const [material,b] of bags){const geo=new THREE.BufferGeometry();
   for(const [k,ary,sz] of [['position',b.pos,3],['normal',b.norm,3],['uv',b.uv,2],['color',b.color,3]])if(ary.length)geo.setAttribute(k,new THREE.Float32BufferAttribute(ary,sz));
   geo.computeBoundingSphere();const o=new THREE.Mesh(geo,material);o.castShadow=!material.transparent;o.receiveShadow=!material.transparent;base.add(o);
 }
}
function woodPalettes(){
 const panels=[['#a47b54',0],['#ad835c',0],['#ba8d61',0],['#876f51',1],['#7d7a61',1],['#8a7960',0]];
 for(const [color,vertical] of panels){
  colors.set(color,canvasMaterial(vertical?124:512,vertical?512:124,(c,w,h)=>{
    fill(c,0,0,w,h,color);c.save();if(vertical){c.translate(w,0);c.rotate(Math.PI*.5);[w,h]=[h,w]}
    for(let i=0;i<64;i++){
      let yy=random()*h,x0=random()*w*.63,len=between(28,w*.74),pts=[];
      for(let n=0;n<9;n++)pts.push([x0+len*n/8,yy+.9*Math.sin(n*.78+i)+.5*Math.cos(n*1.42+i)]);
      stroke(c,pts,i%4?'rgba(69,50,37,.13)':'rgba(242,214,164,.16)',between(.45,1.5));
    }
    for(let j=0;j<3;j++){c.beginPath();c.ellipse(between(30,w-30),between(12,h-12),between(5,14),between(.7,2),0,0,TAU);c.strokeStyle='rgba(88,57,41,.12)';c.lineWidth=1.2;c.stroke()}
    c.restore()
  }))
 }
}
function wallPanel(warehouse){
 return canvasMaterial(1000,480,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,warehouse?'#c9dacf':'#d7d3b9');grad.addColorStop(.18,warehouse?'#e4e8d4':'#eee4c7');grad.addColorStop(.77,warehouse?'#dae5d7':'#dddcc3');grad.addColorStop(1,'#c2cab6');c.fillStyle=grad;c.fillRect(0,0,w,h);
  const band=warehouse?h*.68:h*.74;fill(c,0,band,w,h-band,warehouse?'#91b4ad':'#a0ac99');
  fill(c,0,band+1,w,4,warehouse?'#7c998b':'#849482');fill(c,0,band+5,w,1,'#c7cfb7');
  for(let i=0;i<(warehouse?7:15);i++){const x=72+i*(warehouse?142:66);stroke(c,[[x,0],[x+.5,band-2]],'rgba(119,134,115,.16)',1);if(!warehouse)stroke(c,[[x,band+9],[x,h]],'rgba(91,110,92,.25)',2)}
  for(let i=0;i<1100;i++){const x=random()*w,y=band+random()*(h-band);fill(c,x,y,between(1,4),between(.5,1.6),random()<.6?'rgba(230,231,200,.19)':'rgba(84,100,82,.11)')}
  for(let i=0;i<90;i++){const x=random()*w,y=between(.55*h,h);stroke(c,[[x,y],[x+between(0,2),y+between(1,13)]],'rgba(118,125,102,.07)',between(.5,2))}
  grain(c,w,h,6200);
 })
}
function utility(g,x,y,z,rot=0){
 const p=group(g,x,y,z);p.rotation.y=rot;box(p,0,0,0,.45,.61,.155,'#9ea99a');box(p,0,0,.088,.414,.573,.041,'#b5bea9');box(p,.14,.001,.119,.025,.090,.032,'#687e6d');
 for(let i=0;i<6;i++)box(p,-.08,-.14+i*.021,.112,.17,.008,.005,'#849782');
 const yellow=canvasMaterial(100,90,(c)=>{fill(c,0,0,100,90,'#e5ca80');c.fillStyle='#636247';c.beginPath();c.moveTo(58,8);c.lineTo(27,49);c.lineTo(47,48);c.lineTo(39,80);c.lineTo(75,35);c.lineTo(53,38);c.fill()});
 board(p,-.06,.112,.112,.101,.09,yellow);
 for(const xx of [-.135,.10]){
   stick(p,[xx,-.32,-.012],[xx,-.49,-.012],.017,'#7d9482');
   stick(p,[xx,-.49,-.012],[xx+.06,-.6,-.012],.017,'#7d9482');
   stick(p,[xx+.06,-.6,-.012],[xx+.06,-.95,-.012],.017,'#7d9482');
 }
}
function dressBuildings(wh,wt,signs,glass){
 const ww=6.63,wd=4.54,a=ww/2,b=wd/2;
 board(wh,0,1.88,-b+.096,ww-.19,3.54,wallPanel(true));
 board(wt,0,1.37,-1.935+.096,5.03,2.38,wallPanel(false));
 const contact=canvasMaterial(192,128,(c,w,h)=>{c.save();c.translate(w/2,h/2);c.scale(w/2,h/2);const grad=c.createRadialGradient(0,0,.15,0,0,1);grad.addColorStop(0,'rgba(20,57,50,.31)');grad.addColorStop(.51,'rgba(28,63,51,.19)');grad.addColorStop(.82,'rgba(35,65,55,.075)');grad.addColorStop(1,'rgba(35,65,55,0)');c.fillStyle=grad;c.fillRect(-1,-1,2,2);c.restore()},{alpha:true,basic:true});
 for(const r of [[-2.37,-.98,2.22,2.12],[-2.46,1.37,1.3,.90],[.16,1.22,1.34,.90],[-.70,.75,.85,.7],[1.08,-1.45,2.24,1.28]])surface(wh,r[0],.096,r[1],r[2],r[3],contact);
 for(const r of [[-.64,-.93,3.36,1.02],[-2.02,-.19,.9,2.08],[1.04,-1.39,1.45,.87],[2.04,-1.33,.8,.7],[-2.22,1.35,.49,.43]])surface(wt,r[0],.18,r[1],r[2],r[3],contact);
 // A translucent corrugated roof light and an old cowl show how this work shed is ventilated.
 const sy=x=>4.965-(4.965-3.68)*x/3.625;
 const xx1=.82,xx2=2.62,zz1=-1.66,zz2=-.61;
 const sky=canvasMaterial(300,200,(c,w,h)=>{const grad=c.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#a6c9c1');grad.addColorStop(.57,'#bcd8cb');grad.addColorStop(1,'#94b8b1');c.fillStyle=grad;c.fillRect(0,0,w,h);
 for(let x=0;x<w;x+=11){fill(c,x,0,2,h,'rgba(92,135,131,.24)');fill(c,x+2,0,2,h,'rgba(232,245,223,.3)')}
 for(let i=0;i<32;i++)stroke(c,[[random()*w,random()*h],[random()*w,random()*h]],'rgba(222,239,219,.035)',1);grain(c,w,h,500)
 },{rough:.31});
 face(wh,[[xx1,sy(xx1)+.105,zz1],[xx1,sy(xx1)+.105,zz2],[xx2,sy(xx2)+.105,zz2],[xx2,sy(xx2)+.105,zz1]],rectUV,sky);
 for(const x of [xx1,xx2])beam(wh,[x,sy(x)+.12,zz1],[x,sy(x)+.12,zz2],.052,.06,'#687f77');for(const z of [zz1,zz2])beam(wh,[xx1,sy(xx1)+.12,z],[xx2,sy(xx2)+.12,z],.052,.054,'#687f77');
 const vent=group(wh,-1.43,sy(1.43),-1.26);cylinder(vent,0,.26,0,.15,.17,.43,'#91a094',14);cylinder(vent,0,.45,0,.22,.20,.13,'#83998e',16);
 for(let j=0;j<3;j++)cylinder(vent,0,.50+j*.045,0,.204,.232,.025,'#a5b6a6',16);cylinder(vent,0,.674,0,.062,.24,.145,'#93a79b',16);
 // On the back elevation the washroom sash, power intake and pipework have their own practical layout.
 utility(wh,-1.88,1.48,-b-.10,Math.PI);
 for(const x of [.55,1.76]){
  const p=group(wh,x,2.37,-b-.076);p.rotation.y=Math.PI;box(p,0,0,0,1.03,.65,.07,'#6d877b');box(p,0,0,.044,.935,.55,.028,'#9db9aa');
  for(let i=0;i<3;i++)box(p,-.31+i*.31,0,.064,.024,.55,.025,'#839588');
  box(p,0,-.346,.046,1.08,.041,.16,'#7c9182');
 }
 const bVent=group(wh,0,4.06,-b-.06);bVent.rotation.y=Math.PI;box(bVent,0,0,0,.83,.41,.065,'#758b7c');for(let j=0;j<6;j++){const l=box(bVent,0,-.158+j*.061,.057,.77,.026,.078,'#b2beaa');l.rotation.x=.32}
 utility(wt,-1.19,1.28,-1.99,Math.PI);
 const sash=group(wt,.8,1.73,-1.994);sash.rotation.y=Math.PI;box(sash,0,0,0,1.53,.78,.06,'#7c8878');
 for(const xx of [-.365,.365]){box(sash,xx,0,.046,.68,.675,.041,'#a4bcaf');box(sash,xx,0,.069,.028,.675,.024,'#839182')}
 const aw=box(sash,0,.444,.09,1.68,.065,.34,'#849487');aw.rotation.x=-.10;
 // A small stack of route brochures sits on the old parcel counter.
 const stamp=canvasMaterial(210,260,(c,w,h)=>{fill(c,0,0,w,h,'#efe5c8');fill(c,12,14,w-24,139,'#93bbbd');circle(c,143,49,21,'#f3d093');c.fillStyle='#7b9f94';c.beginPath();c.moveTo(12,138);c.lineTo(64,95);c.lineTo(90,111);c.lineTo(141,83);c.lineTo(198,136);c.lineTo(198,153);c.lineTo(12,153);c.fill();txt(c,'灯島航路',w/2,191,30,'#40665e',700,'center');txt(c,'夏の時刻表',w/2,232,16,'#6c7e69',500,'center')});
 box(wt,.525,.75,-1.53,.17,.033,.18,'#d5d8be');surface(wt,.525,.769,-1.53,.168,.176,stamp);
 const calendar=canvasMaterial(204,272,(c,w,h)=>{fill(c,0,0,w,h,'#f1e8cf');fill(c,0,0,w,46,'#a97155');txt(c,'みなと暦',102,24,21,'#fff0d5',700,'center');txt(c,'六月',102,82,37,'#485c51',700,'center');for(let j=0;j<5;j++)for(let i=0;i<7;i++){const day=1+j*7+i;if(day<32)txt(c,String(day),17+i*28,119+j*29,16,i===0?'#ad6a52':'#53645a',500,'center')}c.strokeStyle='#a86c51';c.lineWidth=2;c.beginPath();c.ellipse(17+4*28,148,12,11,-.13,0,TAU);c.stroke()});
 board(wt,1.86,1.53,-1.815,.397,.53,calendar);
 const tag=canvasMaterial(264,90,(c,w,h)=>{fill(c,0,0,w,h,'#e6dfbd');txt(c,'仕分け済',132,39,43,'#7d6e53',700,'center');stroke(c,[[37,70],[226,70]],'#ad876a',2)});
 const marker=group(wh,-2.49,1.48,-1.48);marker.rotation.x=-.12;box(marker,0,-.065,0,.024,.25,.027,'#ac9d78');board(marker,0,.06,.018,.43,.15,tag);
}


function foldPoster(g,x,y,z,w,h,m,ry=0){
 const p=group(g,x,y,z);p.rotation.y=ry;board(p,0,0,0,w,h,m);const paper='#d7d0b7';
 face(p,[[w*.5,-h*.50,.001],[w*.5,-h*.37,.001],[w*.41,-h*.49,.023]],[[0,0],[0,1],[1,0]],paper);
 for(const xx of [-w*.414,w*.414]){const nail=cylinder(p,xx,h*.444,.006,.012,.011,.013,'#947e59',9);nail.rotation.x=Math.PI/2}
 return p
}
function fishDrawing(c,x,y,w,h,flip=false){
 c.save();c.translate(x,y);c.scale(flip?-w/300:w/300,h/120);
 const body=c.createLinearGradient(0,-43,1,42);body.addColorStop(0,'#356c79');body.addColorStop(.36,'#649ba1');body.addColorStop(.52,'#acc5b3');body.addColorStop(.87,'#e1dfbd');body.addColorStop(1,'#a8b5a6');
 c.fillStyle=body;c.strokeStyle='#4d7173';c.lineWidth=2;c.beginPath();c.moveTo(-126,-1);c.bezierCurveTo(-89,-25,-14,-57,67,-35);c.quadraticCurveTo(119,-19,139,-8);c.quadraticCurveTo(147,-3,131,8);c.bezierCurveTo(77,31,44,48,-30,32);c.quadraticCurveTo(-82,23,-126,6);c.bezierCurveTo(-137,14,-151,26,-161,30);c.lineTo(-147,2);c.lineTo(-162,-23);c.quadraticCurveTo(-144,-18,-126,-1);c.fill();c.stroke();
 c.fillStyle='#73988b';c.beginPath();c.moveTo(-56,-32);c.lineTo(-28,-57);c.lineTo(-7,-46);c.lineTo(9,-38);c.fill();c.beginPath();c.moveTo(20,32);c.lineTo(-11,52);c.lineTo(3,32);c.fill();
 c.fillStyle='#8caa99';c.beginPath();c.moveTo(59,2);c.lineTo(14,23);c.lineTo(36,5);c.fill();c.strokeStyle='#739895';c.beginPath();c.moveTo(72,-25);c.quadraticCurveTo(53,0,75,23);c.stroke();
 stroke(c,[[-116,1],[-82,-1],[-36,-3],[8,-1],[51,-3]],'#c6cdb1',2.4);circle(c,99,-10,7,'#e4d5a0');circle(c,99,-10,4.5,'#34545b');circle(c,100,-12,1.5,'#f7efce');
 for(let j=0;j<55;j++){const xx=between(-101,65),yy=between(-13,12);stroke(c,[[xx,yy],[xx+1.8,yy+1.6],[xx+4,yy-.1]],'rgba(74,108,111,.27)',.75)}
 c.restore()
}
function illustratedChart(){
 return canvasMaterial(560,420,(c,w,h)=>{
  fill(c,0,0,w,h,'#eae3c9');fill(c,12,12,w-24,h-24,'#f2e9ce');fill(c,12,12,w-24,65,'#407c86');txt(c,'近 海 の 魚',35,45,36,'#f7efd0',700);txt(c,'汐待漁協',524,49,15,'#c5e1d2',600,'right');
  fishDrawing(c,197,160,240,79);fishDrawing(c,390,279,199,69,true);
  txt(c,'マアジ',47,220,25,'#446369',700);txt(c,'TRACHURUS JAPONICUS',46,249,12,'#6b7c72',600);
  stroke(c,[[309,128],[346,102],[429,102]],'#ba815f',2);txt(c,'第二背びれ',352,91,14,'#976e52');
  stroke(c,[[337,293],[306,335],[240,335]],'#b67a5d',2);txt(c,'体側のようす',187,354,15,'#926c51');txt(c,'サバ',436,338,24,'#446369',700);
  for(let i=0;i<3;i++)fill(c,37,h-53+i*8,between(86,169),1.4,'#a1a492');txt(c,'海の標本室　No. 03',527,388,15,'#7d8676',500,'right');
  stroke(c,[[w*.53,78],[w*.526,h-14]],'rgba(141,141,114,.22)',1);stroke(c,[[w*.53+2,78],[w*.526+2,h-14]],'rgba(255,252,228,.55)',2);grain(c,w,h,2200)
 })
}
function islandPoster(){
 return canvasMaterial(450,560,(c,w,h)=>{
 fill(c,0,0,w,h,'#f1dfbe');fill(c,13,12,w-26,383,'#a9cfce');
 const grad=c.createLinearGradient(0,13,0,390);grad.addColorStop(0,'#96c6cb');grad.addColorStop(.58,'#e8ddb6');grad.addColorStop(1,'#b2cebb');c.fillStyle=grad;c.fillRect(14,14,w-28,375);circle(c,327,99,48,'#f9d095');
 function hill(pts,co){c.beginPath();c.moveTo(14,388);for(const p of pts)c.lineTo(...p);c.lineTo(436,388);c.closePath();c.fillStyle=co;c.fill()}
 hill([[14,223],[63,195],[104,207],[169,152],[204,176],[260,193],[312,168],[368,177],[435,180]],'#9db8a6');
 hill([[14,298],[73,284],[129,300],[178,281],[252,256],[308,221],[353,232],[399,210],[436,224]],'#6b9890');
 hill([[14,245],[54,226],[83,219],[136,246],[186,273],[223,282],[267,293],[326,296],[402,289],[436,263]],'#4c817e');
 fill(c,14,301,422,88,'#74a9aa');for(let i=0;i<160;i++){const xx=between(18,423),y=between(308,386);fill(c,xx,y,between(2,19),between(.7,2.6),i%3?'#a6c5b8':'#d3d3ad')}
 for(let i=0;i<15;i++){const xx=between(35,173),y=between(270,297);fill(c,xx,y,8,7,'#dfdbb7');c.fillStyle='#8c7867';c.beginPath();c.moveTo(xx-2,y);c.lineTo(xx+4,y-4);c.lineTo(xx+10,y);c.fill()}
 // The ferry, breakwater lantern and a narrow orange wake are painted at miniature scale.
 fill(c,275,267,6,30,'#e8ddd0');fill(c,275,273,6,7,'#bf6d59');fill(c,273,263,10,5,'#696c62');stroke(c,[[243,298],[325,291]],'#82958a',3);
 c.fillStyle='#e9dfba';c.beginPath();c.moveTo(150,333);c.lineTo(220,328);c.lineTo(208,339);c.lineTo(158,341);c.fill();fill(c,167,322,31,7,'#dce4cd');fill(c,179,316,10,6,'#a66552');stroke(c,[[131,343],[149,339],[166,342]],'#e4d3a5',3);
 for(const [xx,yy] of [[75,91],[173,108],[270,60]])stroke(c,[[xx-7,yy-3],[xx,yy],[xx+5,yy-5]],'#627d75',1.7);
 txt(c,'あしたは、灯島。',w/2,450,44,'#315d63',800,'center');txt(c,'青い入江と、潮風をわたる船。',w/2,503,17,'#65877c',500,'center');fill(c,30,528,390,2,'#c37e63');grain(c,w,h,3000)
 })
}
function memoBoard(g,x,y,z,w,h,rot=0){
 const slip=canvasMaterial(570,440,(c,W,H)=>{
 fill(c,0,0,W,H,'#a77f57');for(let y=0;y<H;y+=9)fill(c,0,y,W,between(.5,1.6),'rgba(83,72,42,.18)');
 const sheets=[[25,34,212,158,-.03,'せり当番','#ebe7cc'],[267,25,244,135,.06,'作業予定表','#d4debf'],[114,191,180,227,.015,'水揚げ伝票','#e8d7ad'],[325,205,209,177,-.06,'出荷控え','#dbd9cb']];
 for(const [xx,yy,ww,hh,rot,title,paper] of sheets){c.save();c.translate(xx,yy);c.rotate(rot);fill(c,3,5,ww,hh,'rgba(60,56,42,.23)');fill(c,0,0,ww,hh,paper);txt(c,title,ww*.5,hh*.20,ww*.135,'#59675d',700,'center');
 for(let i=0;i<6;i++)fill(c,ww*.08,hh*.35+i*hh*.091,ww*(i%3===0?.69:.83),1.4,'#9b9e86');for(let i=0;i<4;i++)stroke(c,[[ww*.12,hh*.47+i*.093*hh],[ww*.21,hh*.45+i*.093*hh],[ww*.29,hh*.48+i*.093*hh],[ww*.44,hh*.46+i*.093*hh]],'#737c68',1.3);
 circle(c,ww/2,11,5,'#a15d4e');circle(c,ww/2-1,10,2,'#c79172');stroke(c,[[ww*.53,0],[ww*.52,hh]],'rgba(132,130,106,.27)',1);c.restore()}
 grain(c,W,H,2200)
 });
 const p=group(g,x,y,z);p.rotation.y=rot;box(p,0,0,0,w+.05,h+.06,.046,'#846f56');board(p,0,0,.028,w,h,slip)
}
function publicPhone(g,x,y,z){
 const p=group(g,x,y,z);p.rotation.y=.1;box(p,0,-.27,0,.54,.05,.32,'#91826b');
 box(p,.04,-.045,0,.31,.386,.212,'#629691');box(p,.04,-.13,.074,.32,.214,.189,'#7caca0');
 box(p,.052,.06,.113,.162,.052,.01,'#344f55');box(p,.052,.063,.123,.099,.009,.007,'#afbc9d');
 for(let j=0;j<3;j++)for(let i=0;i<3;i++)box(p,-.014+i*.053,-.085-j*.046,.173,.035,.028,.021,'#e0d5b2');
 const phone=group(p,-.152,.008,.093);phone.rotation.z=-.088;
 box(phone,0,0,0,.055,.23,.071,'#385e61');for(const yy of [-.117,.117])blob(phone,0,yy,.013,.064,.048,.062,'#426d6b',primitive.crown);
 const curve=new THREE.CatmullRomCurve3([V(-.153,-.144,.095),V(-.201,-.258,.10),V(-.151,-.292,.095),V(-.110,-.223,.098),V(-.091,-.175,.098)]);
 const cord=new THREE.TubeGeometry(curve,18,.009,5,false);mesh(p,cord,'#415d59',0,0,0);
 const t=canvasMaterial(220,75,(c,W,H)=>{fill(c,0,0,W,H,'#e2ddc4');txt(c,'公 衆 電 話',W/2,H*.53,32,'#476d65',700,'center')});
 board(p,.0,.247,-.052,.38,.126,t)
}
function meltedIceWater(g,x,z,w,d,phase){
 const tex=canvasMaterial(320,200,(c,W,H)=>{
  c.clearRect(0,0,W,H);const points=[];
  for(let i=0;i<90;i++){let a=i*TAU/90,r=.84+.075*Math.sin(3*a+phase)+.047*Math.sin(7*a-phase*.8)+.025*Math.cos(11*a+.2);
   points.push([W*(.50+.47*r*Math.cos(a)),H*(.5+.46*r*Math.sin(a))])}
  c.save();c.beginPath();c.moveTo(...points[0]);for(const q of points.slice(1))c.lineTo(...q);c.closePath();c.clip();
  const gg=c.createLinearGradient(20,0,W*.55,H);gg.addColorStop(0,'rgba(75,114,123,.23)');gg.addColorStop(.48,'rgba(102,140,142,.28)');gg.addColorStop(.7,'rgba(150,178,171,.18)');gg.addColorStop(1,'rgba(97,137,142,.28)');c.fillStyle=gg;c.fillRect(0,0,W,H);
  for(let i=0;i<4;i++){const xx=W*(.18+i*.16);c.fillStyle='rgba(203,222,211,.085)';c.beginPath();c.moveTo(xx,H*.23);c.lineTo(xx+W*.085,H*.2);c.lineTo(xx+W*.23,H*.67);c.lineTo(xx+W*.155,H*.69);c.fill()}
  for(let i=0;i<7;i++){const xx=between(W*.15,W*.80),yy=between(H*.3,H*.81);stroke(c,[[xx,yy],[xx+8,yy-2],[xx+between(12,23),yy-1]],'rgba(220,239,225,.42)',between(.55,1.2))}
  c.restore();for(let j=0;j<3;j++){const first=(Math.floor(phase*7)+j*27)%86;stroke(c,points.slice(first,Math.min(90,first+6+j)),'rgba(203,225,216,.45)',1.8)}
 },{alpha:true,rough:.21});
 const o=surface(g,x,.100,z,w,d,tex);o.rotation.z=.14*phase
}
function cushionCloth(g,x,z,co,ang){
 const p=group(g,x,.525,z);p.rotation.y=ang;
 const h=.050,w=.485,d=.391,side='#5b8190';
 const tex=canvasMaterial(420,330,(c,W,H)=>{
   fill(c,0,0,W,H,co);let shade=c.createRadialGradient(W*.49,H*.47,5,W*.49,H*.48,W*.63);shade.addColorStop(0,'rgba(186,205,197,.17)');shade.addColorStop(.7,'rgba(151,176,174,.04)');shade.addColorStop(1,'rgba(31,65,88,.26)');c.fillStyle=shade;c.fillRect(0,0,W,H);
   for(let yy=0;yy<H;yy+=4)stroke(c,[[0,yy],[W,yy+.4]],'rgba(217,225,210,.09)',1);
   for(let xx=-H;xx<W;xx+=5)stroke(c,[[xx,0],[xx+H,H]],'rgba(196,217,209,.09)',1);
   for(const k of [23,W-23]){c.setLineDash([4,4]);stroke(c,[[k,26],[k,H-26]],'#9bb6ac',1.5)}for(const k of [21,H-21])stroke(c,[[24,k],[W-24,k]],'#9bb6ac',1.5);c.setLineDash([]);
   for(const [u,v] of [[.33,.43],[.68,.57]]){const xx=W*u,yy=H*v;const st=c.createRadialGradient(xx,yy,0,xx,yy,24);st.addColorStop(0,'rgba(35,64,78,.49)');st.addColorStop(1,'rgba(40,70,78,0)');c.fillStyle=st;c.fillRect(xx-25,yy-25,50,50);stroke(c,[[xx-4,yy-2],[xx+4,yy+2]],'#c1c9ae',2.3)}
   grain(c,W,H,650)
 });
 const pos=[],uv=[],index=[],N=16;
 function at(u,v){const xx=(u-.5)*w*(1.-.073*Math.pow(Math.abs(v-.5)*2,6)),zz=(v-.5)*d*(1.-.091*Math.pow(Math.abs(u-.5)*2,6));const pillow=Math.pow(Math.max(0,Math.sin(u*Math.PI)*Math.sin(v*Math.PI)),.41);
   let yy=.008+h*pillow-.013*Math.exp(-((u-.33)**2+(v-.43)**2)*116)-.012*Math.exp(-((u-.68)**2+(v-.57)**2)*128);
   return [xx,yy,zz]}
 for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){let u=i/N,v=j/N;pos.push(...at(u,v));uv.push(u,1-v);if(i<N&&j<N){let a=j*(N+1)+i;index.push(a,a+N+1,a+1,a+1,a+N+1,a+N+2)}}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(index);geo.computeVertexNormals();mesh(p,geo,tex,0,0,0);
 const perimeter=[];for(let i=0;i<N;i++)perimeter.push(at(i/N,0));for(let i=0;i<N;i++)perimeter.push(at(1,i/N));for(let i=0;i<N;i++)perimeter.push(at(1-i/N,1));for(let i=0;i<=N;i++)perimeter.push(at(0,1-i/N));
 tubing(p,perimeter,.0066,side,6);
 for(const dx of [-.184,.186]){const pts=[[dx,.008,-d*.465],[dx+.014,.004,-d*.53],[dx-.005,-.003,-d*.58],[dx-.021,.002,-d*.57],[dx-.012,.006,-d*.51]];tubing(p,pts,.0038,'#7696a0',5)}
}


function chime(g,anim){
 const p=group(g,-1.125,2.525,1.86);stick(p,[0,0,0],[0,-.27,0],.006,'#7d8579',5);
 const bell=group(p,0,-.30,0);const clear=new THREE.MeshStandardMaterial({color:'#a3d7da',metalness:.11,roughness:.18,transparent:true,opacity:.49,side:THREE.DoubleSide,depthWrite:false});
 const geo=new THREE.LatheGeometry([new THREE.Vector2(.006,.055),new THREE.Vector2(.062,.058),new THREE.Vector2(.096,.012),new THREE.Vector2(.102,-.043),new THREE.Vector2(.082,-.089)],20);
 mesh(bell,geo,clear,0,0,0);const ring=new THREE.Mesh(new THREE.TorusGeometry(.083,.006,5,20),mat('#67a4ac'));ring.rotation.x=Math.PI/2;ring.position.y=-.089;bell.add(ring);
 for(let i=0;i<7;i++){const a=i*TAU/7;blob(bell,Math.cos(a)*.095,-.026+.013*Math.sin(a),Math.sin(a)*.095,.018,.012,.018,i%3?'#5a9eae':'#c87468')}
 stick(bell,[0,-.05,0],[0,-.284,0],.004,'#8a988a');blob(bell,0,-.11,0,.020,.047,.02,'#95835f');
 const paper=canvasMaterial(81,250,(c,w,h)=>{fill(c,0,0,w,h,'#e5e3c9');circle(c,w*.5,h*.25,16,'#c86c59');txt(c,'汐',w/2,h*.55,38,'#3d8290',700,'center');txt(c,'待',w/2,h*.77,38,'#3d8290',700,'center')});
 board(bell,0,-.408,0,.075,.245,paper);anim.flags.push({g:bell,x:1.9,z:-5.6,k:3.82});
}
function finishInteriors(wh,wt,anim){
 // Posters, slips and tools sit on different walls so every camera angle reveals another work station.
 foldPoster(wh,-3.246,2.0,-.14,1.45,1.08,illustratedChart(),Math.PI/2);
 memoBoard(wh,.94,2.19,-2.10,.93,.766);memoBoard(wh,-3.247,1.71,1.30,.80,.66,Math.PI/2);
 // A coiled wash hose and gaffs hang clear of the damp floor.
 const rack=group(wh,-3.18,1.17,-1.34);rack.rotation.y=Math.PI/2;box(rack,0,.30,0,.79,.065,.049,'#849c91');
 for(let i=0;i<3;i++){const tor=new THREE.TorusGeometry(.188+i*.024,.016,6,30);mesh(rack,tor,'#4f8784',-.12,.04,.065+i*.016)}
 stick(rack,[.13,.12,.106],[.186,-.24,.10],.017,'#528b85');stick(rack,[.186,-.24,.10],[.24,-.32,.12],.023,'#b2aa79');
 for(const xx of [.23,.34]){stick(rack,[xx,.31,.05],[xx,-.26,.05],.019,'#b39870');stick(rack,[xx,-.23,.05],[xx,-.36,.08],.011,'#91a49a');stick(rack,[xx,-.36,.08],[xx+.045,-.326,.09],.011,'#91a49a')}
 // Damp paper folds and a low warm light reflected off the floor.
 const shaft=canvasMaterial(256,512,(c,w,h)=>{let v=c.createLinearGradient(0,0,0,h);v.addColorStop(0,'rgba(255,236,162,.09)');v.addColorStop(.28,'rgba(255,239,174,.37)');v.addColorStop(.70,'rgba(255,239,189,.22)');v.addColorStop(1,'rgba(255,239,189,.02)');c.fillStyle=v;c.fillRect(0,0,w,h);c.globalCompositeOperation='destination-in';let a=c.createLinearGradient(0,0,w,0);a.addColorStop(0,'transparent');a.addColorStop(.17,'#fff');a.addColorStop(.36,'#fff');a.addColorStop(.47,'rgba(0,0,0,.34)');a.addColorStop(.61,'#fff');a.addColorStop(.88,'#fff');a.addColorStop(1,'transparent');c.fillStyle=a;c.fillRect(0,0,w,h)},{alpha:true,basic:true});
 for(const [x,z,width] of [[-1.25,-.86,.48],[-.60,-.92,.25],[-2.32,.23,.39]])face(wh,[[x-.29,.11,z+.39],[x+width,.11,z+.39],[x+width+1.12,3.45,z-.49],[x+1.03,3.45,z-.49]],rectUV,shaft);
 shaft.userData.sunOpacity=.58;anim.light.push(shaft);
 // The wall-facing travel print stays clear of the clockwise-tilted dial and the departure table.
 foldPoster(wt,-1.55,1.66,-1.806,.79,.983,islandPoster());
 foldPoster(wt,-2.515,1.73,-.09,.97,1.24,tideMap(),Math.PI/2);
 publicPhone(wt,-2.12,1.10,-1.64);cushionCloth(wt,-1.44,-.92,'#587c91',-.047);cushionCloth(wt,.264,-.92,'#738e9b',.065);chime(wt,anim);
}


function retainingStone(g,x,y,z,w,h,angle,color){
 const p=group(g,x,y,z);p.rotation.y=angle;const edge=.037;
 const pts=[[-w/2+.03,-h/2],[-w/2,-h*.22],[-w/2+.016,h*.30],[-w*.33,h*.5],[w*.34,h*.48],[w/2,h*.29],[w*.49,-h*.37],[w*.32,-h/2]];
 const outline=new THREE.Shape();outline.moveTo(...pts[0]);for(const v of pts.slice(1))outline.lineTo(...v);outline.closePath();
 const geo=new THREE.ExtrudeGeometry(outline,{depth:.084,bevelEnabled:true,bevelSize:edge*.45,bevelThickness:edge*.4,bevelSegments:1,curveSegments:1});mesh(p,geo,color,0,0,-.046)
}
function fluffCrown(canopy,x,y,z,rx,ry,rz,isPine,j){
 // Small leafy fringes interrupt the outline of every crown. Greens at the lower rim turn blue.
 const pos=[],nor=[],cols=[],uv=[];const shade=new THREE.Color(),light=new THREE.Color(),base=V(0,0,0);
 const skyColors=isPine?['#8fb991','#a1bf8a','#84ad89']:['#98bf87','#a2c28c','#98b88b'];
 const coolColors=isPine?['#598d82','#5d9386','#628f7c']:['#699781','#588f7d','#72a086'];
 for(let k=0;k<25;k++){const theta=k*2.399+random()*.41,el=between(-.38,.94),r=Math.sqrt(1-el*el);
   const xx=rx*r*Math.cos(theta),zz=rz*r*Math.sin(theta),yy=el*ry;
   const up=V(Math.cos(theta)*r*.44,.52+el*.34,Math.sin(theta)*r*.44).normalize();
   shade.set(coolColors[(k+j)%3]);light.set(skyColors[(k+j)%3]);shade.lerp(light,Math.max(0,Math.min(1,.24+.83*el))); 
   const len=rx*between(isPine?.14:.10,isPine?.25:.205),w=len*(isPine?.25:.48),d=V(Math.cos(theta),between(-.26,.34),Math.sin(theta)).normalize();
   const cross=V(-Math.sin(theta),0,Math.cos(theta));base.set(x+xx,y+yy,z+zz);
   const mid=base.clone().addScaledVector(d,len*.40).addScaledVector(up,len*.10);
   const tip=base.clone().addScaledVector(d,len).addScaledVector(up,len*.08);
   const left=base.clone().addScaledVector(d,len*.44).addScaledVector(cross,w),right=base.clone().addScaledVector(d,len*.40).addScaledVector(cross,-w);
   for(const v of [base,left,mid,mid,left,tip,base,mid,right,mid,tip,right]){pos.push(v.x,v.y,v.z);nor.push(up.x,up.y,up.z);cols.push(shade.r,shade.g,shade.b);uv.push(0,0)}
 }
 const geo=new THREE.BufferGeometry();for(const [n,arr,s] of [['position',pos,3],['normal',nor,3],['uv',uv,2],['color',cols,3]])geo.setAttribute(n,new THREE.Float32BufferAttribute(arr,s));
 mesh(canopy,geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1}),0,0,0)
}
function richerHills(g){
 // Shrub masses are continuous along the foot of the terraces, leaving the lane itself open.
 const bushMat=new THREE.MeshStandardMaterial({color:'#aec8a8',vertexColors:true,roughness:1});
 for(const [cx,cz,spread,count] of [[-12.00,-7.19,.72,19],[-11.38,-8.1,.71,22],[-12.21,-8.90,.57,14],[-9.43,-8.77,.53,14],[-8.65,-9.86,.45,11],[-7.55,-10.69,.53,12],[-10.52,-10.18,.47,13],[-5.6,-11.57,.37,7],[-8.92,-10.38,.39,7]]){
   for(let i=0;i<count;i++){
     const a=i*2.399,t=Math.sqrt(i/count),x=cx+Math.cos(a)*spread*t,z=cz+Math.sin(a)*spread*t*.70;
     if(z>hillFront(x)-.05)continue;const yy=hillHeight(x,z),h=between(.16,.34),sz=between(.24,.46);
     const o=mesh(g,makeTreeCrown(i+cx*.72),bushMat,x,yy+h*.38,z);o.scale.set(sz,h,sz*between(.67,.90));o.rotation.y=between(-3,3);
     if(i%3===0){for(let j=0;j<5;j++){const a=j*2.40+i,rr=sz*.4;blob(g,x+Math.cos(a)*rr,yy+h*(.94+.2*Math.sin(a)),z+Math.sin(a)*rr,sz*.11,h*.18,sz*.13,i%2?'#a2be92':'#95b58b')}}
   }
 }
 // Dry-stone revetment below the three cottages, with capstones and short garden fences.
 const stones=['#859e98','#acb9a8','#94aaa2','#a2b2a7','#899f97'];
 for(const [cx,cz,w,d] of [[-11.55,-11.59,1.94,1.40],[-8.89,-11.93,1.88,1.37],[-6.41,-12.04,1.55,1.20]]){
   const y=hillHeight(cx,cz),z=cz+d/2+.19;box(g,cx,y-.071,z-.18,w+.21,.16,.59,'#c0bfaa');
   let i=0;for(let x=cx-w*.5;x<cx+w*.5+.01;x+=.268){let h=y-hillHeight(x,z)+.08;if(h>.09){let n=Math.ceil(h/.18);for(let j=0;j<n;j++)retainingStone(g,x,y-.08-(j+.5)*h/n,z,.255,h/n-.007,0,stones[(i+j)%5])}i++}
   const hr=.30;for(const dx of [-.46,-.24,.28,.47])stick(g,[cx+w*dx,y,z],[cx+w*dx,y+hr,z],.022,'#9e8f70',7);
   for(const xx of [[-.48,-.20],[.25,.5]])for(const dy of [.15,.24])stick(g,[cx+w*xx[0],y+dy,z],[cx+w*xx[1],y+dy,z],.014,'#a99971',6);
 }
 // A weathered pipe handrail follows the bends in the hillside steps.
 let prev=null;for(let j=0;j<=6;j++){const t=.04+j*.146,x=-10.17+.31*Math.sin(t*6.1)+t*.2+.267,z=-7.47-t*3.64,y=hillHeight(x,z)+.045;
   stick(g,[x,y,z],[x,y+.34,z],.015,'#829b93',6);let next=[x,y+.34,z];if(prev)stick(g,prev,next,.018,'#829b93',7);prev=next
 }
}


function tideMap(){
 return canvasMaterial(440,560,(c,w,h)=>{
  fill(c,0,0,w,h,'#eae0c6');fill(c,13,13,w-26,72,'#447d8a');txt(c,'灯 島 航 路 図',w/2,48,37,'#f7eecf',700,'center');
  fill(c,20,99,400,331,'#b0cecb');c.save();c.beginPath();c.rect(20,99,400,331);c.clip();
  for(let n=0;n<7;n++){let a=.83+n*.10;c.strokeStyle='rgba(86,143,144,.25)';c.lineWidth=2;c.beginPath();c.ellipse(102,266,85*a,126*a,-.27,0,TAU);c.stroke()}
  const island=(pts,col)=>{c.beginPath();c.moveTo(...pts[0]);for(const pt of pts.slice(1))c.lineTo(...pt);c.closePath();c.fillStyle=col;c.fill();c.strokeStyle='#759b8a';c.lineWidth=2;c.stroke()};
  island([[0,101],[78,100],[103,133],[100,162],[144,180],[158,211],[148,244],[114,245],[107,286],[75,309],[72,338],[35,362],[20,397],[0,404]],'#c2c4a2');
  island([[300,245],[326,224],[360,229],[369,254],[388,274],[385,314],[359,333],[348,357],[319,354],[307,331],[306,306],[282,278]],'#c3c8a5');
  for(const [x,y] of [[91,152],[67,181],[337,265],[351,288],[323,302]]){c.fillStyle='#8ea992';c.beginPath();c.moveTo(x-13,y+7);c.lineTo(x,y-10);c.lineTo(x+12,y+7);c.fill()}
  const route=[[132,243],[171,277],[206,297],[244,314],[284,316],[307,307]];
  c.setLineDash([9,6]);stroke(c,route,'#bc735e',4);c.setLineDash([]);for(const [x,y] of [route[0],route[route.length-1]]){circle(c,x,y,6,'#a96655');circle(c,x,y,2.3,'#f3ebd0')}
  txt(c,'汐待',80,224,21,'#50736b',700);txt(c,'灯島',334,324,21,'#50736b',700);
  for(let i=0;i<5;i++)for(let j=0;j<4;j++)stroke(c,[[38+i*85,112+j*91],[43+i*85,112+j*91]],'rgba(65,119,120,.22)',1);c.restore();
  txt(c,'汐待ー灯島',w/2,475,31,'#486e70',700,'center');txt(c,'片道 約25分   ｜   港から港へ',w/2,522,17,'#768778',500,'center');grain(c,w,h,2900)
 })
}
function gableTileRoof(g,x,y,z,w,d,h,variant){
 const r=group(g,x,y,z),a=w/2,b=d/2,col=variant===2?'#a18575':'#5b737e',edge=variant===2?'#89726b':'#536c76';
 const tile=tileMap(Math.max(12,Math.round(w/.12)),6,variant===2?['#957767','#a08773','#9b7d71','#ae917c']:['#526e7b','#66818a','#577782','#70878c']);
 for(const sign of [-1,1]){const co=[[-a,h,0],[a,h,0],[a,0,sign*b],[-a,0,sign*b]];
  face(r,co,[[0,1],[1,1],[1,0],[0,0]],tile);
  stick(r,[-a-.025,.008,sign*b],[a+.025,.008,sign*b],.052,edge,9);
  for(let i=0;i<=18;i++){let xx=-a+i*(2*a/18);stick(r,[xx,h+.013,0],[xx,.022,sign*b],.016,col,6)}
 }
 for(const ex of [-1,1]){
   face(r,[[ex*(a-.13),0,-b+.09],[ex*(a-.13),0,b-.09],[ex*(a-.13),h-.018,0]],[[0,0],[1,0],[.5,1]],'#dfdbc3');
   for(const ez of [-1,1])beam(r,[ex*a,.004,ez*b],[ex*a,h+.05,0],.068,.063,edge);
   box(r,ex*(a-.11),.035,0,.047,.072,d-.09,'#877b65');
   box(r,ex*(a-.106),h*.48,0,.048,h*.8,.04,'#91836b');
 }
 stick(r,[-a-.045,h+.055,0],[a+.045,h+.055,0],.062,col,10);
 for(const ex of [-1,1]){const o=cylinder(r,ex*(a+.04),h+.055,0,.078,.078,.06,edge,12);o.rotation.z=Math.PI/2}
 return r
}
function bicycle(root){
 const p=group(root,-10.67,1.27,-6.28);p.rotation.y=-.34;p.rotation.x=-.085;
 const teal='#468a8d',silver='#a8bbba',rim='#c9cfc2',rubber='#3f5155';
 const line=(a,b,r,co,n=7)=>stick(p,a,b,r,co,n);
 const tube=(pts,r,co)=>mesh(p,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q=>V(...q))),20,r,6,false),co,0,0,0);
 const hoop=(x,y,z,r,t,co,span=TAU,off=0)=>{let m=mesh(p,new THREE.TorusGeometry(r,t,7,span===TAU?36:22,span),co,x,y,z);m.rotation.z=off;return m};
 const wr=.264;
 for(const [j,x] of [-.485,.485].entries()){
   hoop(x,wr,0,wr,.021,rubber);hoop(x,wr,0,wr-.021,.009,rim);
   for(let i=0;i<24;i++){
     const a=i*TAU/24,b=a+.39*(i%2?1:-1);line([x+.027*Math.cos(b),wr+.027*Math.sin(b),(i%2?1:-1)*.032],[x+(wr-.028)*Math.cos(a),wr+(wr-.028)*Math.sin(a),0],.0036,silver,4)
   }
   const hub=cylinder(p,x,wr,0,.027,.027,.096,'#879e9f',9);hub.rotation.x=Math.PI/2;
   hoop(x,wr,0,wr+.031,.015,silver,Math.PI*(j?1.19:1.36),j?-.08:.00);
 }
 const crank=[-.055,.256,0],seat=[-.20,.694,0],head=[.34,.66,0],fork=[.48,wr,0];
 for(const side of [-1,1]){line([-.485,wr,side*.043],[crank[0],crank[1],side*.035],.016,teal);
  line([-.485,wr,side*.042],[-.184,.631,side*.025],.014,teal);
  tube([[.34,.59,side*.024],[.403,.418,side*.039],[.444,.306,side*.043],fork],.016,teal)}
 line(crank,seat,.025,teal);tube([head,[.27,.51,0],[.15,.358,0],[.03,.312,0],crank],.026,teal);
 tube([[.33,.579,0],[.207,.395,0],[.053,.357,0],[-.12,.409,0]],.018,teal);
 line([.315,.585,0],[.352,.692,0],.030,teal);line([.35,.684,0],[.299,.795,0],.016,silver);
 tube([[.257,.77,-.15],[.335,.806,-.15],[.355,.828,-.068],[.32,.815,0],[.354,.828,.082],[.324,.804,.15],[.24,.777,.15]],.012,silver);
 for(const zz of [-.151,.151])line([.241,.777,zz],[.30,.795,zz],.017,'#715f4e');
 line(seat,[-.217,.746,0],.015,silver);blob(p,-.202,.762,0,.11,.035,.067,'#785d48',primitive.crown);
 hoop(crank[0],crank[1],.051,.076,.010,'#7b9090');line([-.485,.30,.042],[-.055,.323,.046],.008,'#6f8785');line([-.485,.232,.042],[-.055,.184,.046],.008,'#6f8785');
 for(const side of [-1,1]){line([crank[0],crank[1],side*.058],[crank[0]+side*.04,crank[1]-side*.07,side*.074],.012,silver);box(p,crank[0]+side*.04,crank[1]-side*.07,side*.10,.059,.022,.07,'#4e6261')}
 for(const zz of [-.041,.041]){line([-.58,.59,zz],[-.281,.59,zz],.011,silver);line([-.54,.59,zz],[-.48,wr,zz],.011,silver)}
 line([-.58,.59,-.042],[-.58,.59,.042],.011,silver);
 tube([[.263,.783,.121],[.204,.738,.097],[.35,.553,.062],[.431,.394,.044]],.006,'#546c6c');
 // Wire basket tapers to the bottom; the pressed headlamp sits just below its front rim.
 for(const yy of [.573,.651,.729]){const t=(yy-.573)/.156,ww=.166+t*.045,dd=.132+t*.028,cx=.553+t*.011;
  line([cx-ww/2,yy,-dd],[cx+ww/2,yy,-dd],.006,silver);line([cx-ww/2,yy,dd],[cx+ww/2,yy,dd],.006,silver);
  for(const k of [-1,1])line([cx+k*ww/2,yy,-dd],[cx+k*ww/2,yy,dd],.006,silver)}
 for(const k of [-1,1]){for(let n=0;n<7;n++){const z=-.128+n*.043;line([.553+k*.083,.573,z],[.564+k*.105,.729,z*1.23],.0045,silver,5)}
  for(let n=0;n<4;n++){const x=-.081+n*.054;line([.553+x,.573,k*.132],[.564+x*1.25,.729,k*.16],.0045,silver,5)}
  line([.48,wr,k*.047],[.553,.582,k*.09],.009,silver)}
 blob(p,.620,.53,0,.047,.036,.037,silver,primitive.crown);blob(p,.655,.535,0,.013,.027,.028,'#e3d8ac');
 line([-.21,.272,-.027],[-.273,.01,-.12],.012,silver);
}


export function buildVillage(ctx){
 seed=937418;const root=group(ctx.scene),anim={trees:[],flags:[],light:[],shimmer:[]};
 root.name='汐待漁業協同組合・待合所・山の家';
 woodPalettes();const signs=makeSigns(),glass=makeGlass();const wh=warehouse(root,signs,glass,anim);
 // Independent paint seeds keep the other buildings and ridge stable when an interior changes.
 seed=2607280695;const wt=waitingRoom(root,signs,glass,anim);
 seed=1390709171;dressBuildings(wh,wt,signs,glass);finishInteriors(wh,wt,anim);
 seed=3553641160;hillside(root,glass,anim);gear(root);bicycle(root);
 const dynamic=new Set([...anim.trees.map(o=>o.g),...anim.flags.map(o=>o.g),...anim.shimmer.map(o=>o.g)]);
 compact(root,dynamic);for(const o of [...anim.trees,...anim.flags])compact(o.g,new Set());
 return function update(t,state){
   for(const q of anim.trees){const wind=state.wind(q.x,q.z);q.g.rotation.z=(.003+.019*wind)*Math.sin(t*(1.0+.015*q.k)+q.k)-.015*wind;q.g.rotation.x=(.0023+.009*wind)*Math.sin(t*.84+q.k*.73)}
   for(const q of anim.flags){const wind=state.wind(q.x,q.z);q.g.rotation.x=-.033-.085*wind+(.032+.075*wind)*Math.sin(t*2.47+q.k)}
   const cloud=state.cloud(-4,-7);
   for(const m of anim.light)m.opacity=.57*(m.userData.sunOpacity??1)*(1-.70*cloud);
   for(const q of anim.shimmer){q.g.position.x=q.x+.22*Math.sin(.37*t);q.g.position.z=q.z+.11*Math.sin(.73*t+.9);q.m.opacity=(.48+.15*Math.sin(1.36*t))*(1-.63*cloud)}
 }
}

