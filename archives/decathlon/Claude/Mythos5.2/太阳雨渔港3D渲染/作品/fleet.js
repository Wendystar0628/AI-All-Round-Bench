import * as THREE from './three.module.js';

const TAU = Math.PI * 2;
const vec = (x,y,z) => new THREE.Vector3(x,y,z);
const clamp = (n,l=0,h=1) => Math.max(l,Math.min(h,n));
const ease = n => {n=clamp(n);return n*n*(3-2*n);};
const mats = new Map();
function paint(color) {
  if (!mats.has(color)) mats.set(color,new THREE.MeshStandardMaterial({color,roughness:.77,metalness:.025,side:THREE.DoubleSide}));
  return mats.get(color);
}
const colors = {cream:0xf7f3dc,ivory:0xe8eadc,dark:0x244550,metal:0x8caca8,ink:0x30545a,pale:0xc0dbcf,
  canvas:0xe9bb60,copper:0xb96944,rope:0xc4a77e,rust:0xac6349,rubber:0x32464a,darkteal:0x3d6e73};
const unitBox=new THREE.BoxGeometry(1,1,1);
function part(parent,geo,m,x=0,y=0,z=0){
  const o=new THREE.Mesh(geo,typeof m==="number"?paint(m):m);
  o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;
}
function box(g,x,y,z,w,h,d,m){const o=part(g,unitBox,m,x,y,z);o.scale.set(w,h,d);return o}
function oval(g,x,y,z,a,b,c,m){
  const o=part(g,new THREE.SphereGeometry(1,14,9),m,x,y,z);o.scale.set(a,b,c);return o
}
function cylinder(g,x,y,z,rt,rb,h,m,n=16){
  return part(g,new THREE.CylinderGeometry(rt,rb,h,n),m,x,y,z);
}
function rod(g,p,q,r,m,r2=r,n=8){
  const a=vec(...p),b=vec(...q),v=b.clone().sub(a),len=v.length();
  if(len<.0001)return;
  const o=part(g,new THREE.CylinderGeometry(r2,r,len,n),m);
  o.position.copy(a).add(b).multiplyScalar(.5);
  o.quaternion.setFromUnitVectors(vec(0,1,0),v.divideScalar(len));return o;
}
function line(g,points,r,m,smooth=false){
  if(smooth&&points.length>2){
    const curve=new THREE.CatmullRomCurve3(points.map(p=>vec(...p)));
    return part(g,new THREE.TubeGeometry(curve,Math.max(12,points.length*3),r,6,false),m);
  }
  for(let i=1;i<points.length;i++)rod(g,points[i-1],points[i],r,m);
}
function panel(g,pts,m,uv=null,indices=[0,1,2,0,2,3]){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pts.flat(),3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv||[0,0,1,0,1,1,0,1],2));
  geo.setIndex(indices);geo.computeVertexNormals();return part(g,geo,m);
}
function donut(g,x,y,z,size,tube,m,start=0,arc=TAU){
  const o=part(g,new THREE.TorusGeometry(size,tube,8,Math.max(5,Math.ceil(32*arc/TAU)),arc),m,x,y,z);
  o.rotation.z=start;return o;
}
function group(g,x=0,y=0,z=0){const o=new THREE.Group();o.position.set(x,y,z);g.add(o);return o}
function printTexture(w,h,draw,settings={}){
  const cn=document.createElement("canvas");cn.width=w;cn.height=h;
  const c=cn.getContext("2d");draw(c,w,h);const map=new THREE.CanvasTexture(cn);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return new THREE.MeshStandardMaterial({map,color:0xffffff,roughness:.73,side:THREE.DoubleSide,...settings});
}
function seeded(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function fuse(root){
  root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert(), buckets=new Map();
  root.traverse(o=>{
    if(!o.isMesh)return;
    const geom=o.geometry,index=geom.index,pos=geom.attributes.position,uv=geom.attributes.uv,normal=geom.attributes.normal;
    const m=new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld),n=new THREE.Matrix3().getNormalMatrix(m);
    let b=buckets.get(o.material);if(!b)buckets.set(o.material,b={p:[],n:[],uv:[]});
    const v=new THREE.Vector3();
    for(let k=0,L=index?index.count:pos.count;k<L;k++){
      const i=index?index.getX(k):k;
      v.fromBufferAttribute(pos,i).applyMatrix4(m);b.p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i).applyNormalMatrix(n);b.n.push(v.x,v.y,v.z);
      b.uv.push(uv?uv.getX(i):0,uv?uv.getY(i):0);
    }
  });
  root.clear();for(const [m,b] of buckets){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(b.p,3));
    geo.setAttribute("normal",new THREE.Float32BufferAttribute(b.n,3));
    geo.setAttribute("uv",new THREE.Float32BufferAttribute(b.uv,2));
    const o=part(root,geo,m);if(m.transparent){o.castShadow=false;o.renderOrder=3}
  }
}
const table=[
 [0,.69],[.08,.81],[.20,.93],[.33,.987],[.48,1],[.62,.975],[.74,.9],[.84,.77],[.91,.59],[.96,.37],[.988,.15],[1,.012]
];
function beamAt(s){
  for(let i=1;i<table.length;i++)if(s<=table[i][0]){
    const [a,v]=table[i-1],[b,w]=table[i];return v+(w-v)*(s-a)/(b-a);
  }return .012;
}
const sheer=s=>.675+.085*Math.pow(2*s-1,2)+.17*Math.pow(s,5);
const ribs=[[0,-.29,.23],[.13,-.15,.57],[.24,.006,.76],[.36,.15,.87],[.65,.41,.965],[.85,.53,1],[1,.68,1]];
function skin(L,W,s,v,side){
  let i=1;while(i<ribs.length-1&&v>ribs[i][0])i++;
  const [a,y0,b0]=ribs[i-1],[b,y1,b1]=ribs[i],f=(v-a)/(b-a);
  const sheerLift=sheer(s)-.675;
  const y=y0+(y1-y0)*f+sheerLift*(.26+.74*v);
  const bottom=1-v;const tip=.30*Math.pow(s,4)-.055*Math.pow(1-s,4);
  return [(s-.5)*L-bottom*tip,y,side*W*.5*beamAt(s)*(b0+(b1-b0)*f)];
}
function hullPrint(name,number,accent,side,id){
  return printTexture(1536,320,(c,w,h)=>{
    const rand=seeded(412+id);
    c.fillStyle="#faf4df";c.fillRect(0,0,w,h);
    c.fillStyle="#496d72";c.fillRect(0,h*.73,w,h*.27);
    c.fillStyle="#335d65";c.fillRect(0,h*.8,w,h*.2);
    c.fillStyle=accent;c.fillRect(0,h*.54,w,h*.077);
    c.fillStyle="#ba9273";c.fillRect(0,h*.615,w,h*.011);
    c.fillStyle="#9daea5";c.fillRect(0,0,w,5);
    for(let i=0;i<195;i++){
      c.fillStyle=i%5===0?"rgba(171,115,76,.30)":"rgba(122,135,119,.21)";
      const x=rand()*w,y=rand()*h*.77;c.fillRect(x,y,1+rand()*7,1+rand()*1.7);
      if(i<10)c.fillRect(x,y,1.4,2+rand()*13);
    }
    const xd=side>0?1:0;c.textAlign=xd?"right":"left";
    c.fillStyle="#354f54";c.font='bold 51px "Yu Mincho","MS Mincho",serif';
    c.fillText(name,xd?w*.85:w*.15,h*.39);
    c.fillStyle=accent;c.font='bold 19px "Yu Gothic",sans-serif';c.textAlign=xd?"left":"right";
    c.fillText(number,xd?w*.12:w*.88,h*.43);
  });
}
function hull(g,L,W,design){
  const n=32;
  for(const side of [-1,1]){
    let pts=[],uv=[],ix=[];
    for(let i=0;i<=n;i++)for(let j=0;j<ribs.length;j++){
      let s=i/n,v=ribs[j][0];pts.push(skin(L,W,s,v,side));uv.push(side>0?s:1-s,v);
      if(i<n&&j<ribs.length-1){
        let k=i*ribs.length+j,r=ribs.length;
        ix.push(...(side>0?[k,k+r,k+r+1,k,k+r+1,k+1]:[k,k+r+1,k+r,k,k+1,k+r+1]));
      }
    }
    panel(g,pts,hullPrint(design.name,design.license,design.accentHex,side,design.number),uv,ix);
    const border=[],outer=[],inner=[],gunwale=[];
    for(let i=0;i<=n;i++){
      const s=i/n;let p=skin(L,W,s,1,side);outer.push(p);
      inner.push([p[0],p[1]-.004,p[2]*.923]);
      gunwale.push([p[0],p[1]-.016,p[2]*1.01]);
      border.push([p[0],p[1]-.111,p[2]*1.002]);
      if(i){
        const a=outer[i-1],b=outer[i],c=inner[i],d=inner[i-1];
        panel(g,[a,b,c,d],design.edge);
        panel(g,[d,c,[c[0],.44,c[2]],[d[0],.44,d[2]]],design.inner);
      }
    }
    line(g,gunwale,.023,colors.darkteal,true);
    line(g,border,.012,colors.cream,true);
  }
  const deckPts=[],di=[];
  for(let i=0;i<=n;i++){
    let s=i/n,x=(s-.5)*L,w=W*.5*beamAt(s)*.929,y=.451+.025*Math.pow(s,7);
    deckPts.push([x,y,w],[x,y,-w]);
    if(i<n){const j=i*2;di.push(j,j+2,j+1,j+2,j+3,j+1)}
  }
  panel(g,deckPts,design.deck,Array(deckPts.length*2).fill(0),di);
  const tail=[];for(const rib of ribs)tail.push(skin(L,W,0,rib[0],1),skin(L,W,0,rib[0],-1));
  const ix=[];for(let j=0;j<ribs.length-1;j++){let k=j*2;ix.push(k,k+1,k+2,k+1,k+3,k+2)}
  const tailUV=[];
  for(const rib of ribs)tailUV.push(0,rib[0],1,rib[0]);
  const transomPaint=printTexture(384,192,(c,w,h)=>{
    c.fillStyle="#f4efdf";c.fillRect(0,0,w,h);
    c.fillStyle="#496d72";c.fillRect(0,h*.73,w,h*.27);c.fillStyle=design.accentHex;c.fillRect(0,h*.54,w,h*.077);
    c.fillStyle="#536b69";c.textAlign="center";c.font='bold 22px "Yu Mincho",serif';c.fillText(design.name,w*.5,h*.403);
  });
  panel(g,tail,transomPaint,tailUV,ix);
  // Crossbar, endgrain and the little bronze scuppers at the transom.
  const sternX=-L*.5,sternW=W*.5*beamAt(0);
  box(g,sternX,.71,0,.095,.12,sternW*2,design.edge);
  for(const s of [-1,1])box(g,sternX-.043,.48,s*sternW*.66,.035,.047,.13,colors.ink);
}
function guardrail(g,L,W,front=true){
  for(const side of [-1,1]){
    const ss=front?[.69,.76,.83,.90,.956,.989]:[.025,.12,.215,.285];
    const rail=[];
    ss.forEach((s,i)=>{
      let a=skin(L,W,s,1,side);a=[a[0],a[1]+.015,a[2]*.957];
      const h=front?.29:.22;const b=[a[0],a[1]+h,a[2]*1.016];
      if(i%2===0||i===ss.length-1){rod(g,a,b,.014,colors.metal);cylinder(g,...a,.035,.044,.027,colors.darkteal,10)}
      rail.push(b);
    });
    line(g,rail,.017,colors.metal,true);line(g,rail.map(p=>[p[0],p[1]-.115,p[2]]),.009,colors.pale,true);
  }
}
function kitWheel(g,x,y,z){
  const o=group(g,x,y,z);o.rotation.y=Math.PI/2;o.rotation.x=-.15;
  donut(o,0,0,0,.137,.019,colors.dark);
  for(let i=0;i<5;i++){let a=TAU*i/5+.3;rod(o,[0,0,0],[Math.cos(a)*.135,Math.sin(a)*.135,0],.010,colors.metal)}
  oval(o,0,0,.012,.032,.032,.022,colors.copper);
}
function bandedRing(g,x,y,z,r,rotY=0){
  const o=group(g,x,y,z);o.rotation.y=rotY;
  for(let k=0;k<4;k++){
    const a=k*Math.PI*.5+.25;
    donut(o,0,0,0,r,r*.296,colors.cream,a,.49);
    donut(o,0,0,0,r,r*.29,0xde7048,a+.49,Math.PI*.5-.49);
  }
  const knots=[];
  for(let i=0;i<=32;i++){let a=i*TAU/32,d=r*(1.36+.071*Math.cos(a*4));knots.push([d*Math.cos(a),d*Math.sin(a),-.011])}line(o,knots,.008,colors.rope);
}
function bollard(g,x,y,z){
  box(g,x,y+.014,z,.185,.027,.085,colors.metal);
  rod(g,[x,y+.03,z],[x,y+.09,z],.027,colors.metal);
  rod(g,[x-.087,y+.089,z],[x+.087,y+.089,z],.023,colors.darkteal);
}
function anchorGear(g,L,W){
  // Raised whaleback foredeck. Its crown and stem follow the hull's sheer.
  const floor=s=>sheer(s)-.078,pts=[],uv=[],ix=[];
  for(let j=0;j<=15;j++){
    const s=.742+.258*j/15,x=(s-.5)*L,w=beamAt(s)*W*.461,y=floor(s);
    pts.push([x,y,w],[x,y+.027,0],[x,y,-w]);uv.push(0,s,.5,s,1,s);
    if(j<15){let k=j*3;ix.push(k,k+3,k+1,k+3,k+4,k+1,k+1,k+4,k+2,k+4,k+5,k+2)}
  }
  panel(g,pts,0xe3e4d0,uv,ix);
  const rx=L*.242,y0=floor(.742),rw=beamAt(.742)*W*.46;
  panel(g,[[rx,.465,-rw],[rx,.465,rw],[rx,y0,rw],[rx,y0,-rw]],0xc7d0bb);
  rod(g,[rx-.016,y0,-rw*.96],[rx-.016,y0,rw*.96],.019,0x86a59b);
  const hx=L*.307,hy=floor(.807)+.045;
  moldedLid(g,hx,hy,0,.364,.419,.045,.035,0x8fa49e);
  moldedLid(g,hx,hy+.052,0,.316,.373,.017,.024,0xc8d5c6);
  for(const sy of [-1,1])box(g,hx-.164,hy+.052,sy*.101,.048,.036,.039,colors.metal);
  box(g,hx+.121,hy+.086,0,.042,.019,.074,colors.darkteal);
  const x=L*.405,y=floor(.905)+.035;
  cylinder(g,x,y+.041,0,.092,.109,.085,colors.metal);cylinder(g,x,y+.098,0,.072,.065,.035,colors.dark);
  for(let j=0;j<9;j++){
    const a=.405+j*.0096,px=L*a,py=floor(.5+a)+.079,pz=.011*Math.sin(j*.53);
    const link=donut(g,px,py,pz,.02,.006,colors.metal);
    link.rotation.x=j%2?Math.PI/2:.22;link.scale.x=1.32;
  }
  const bx=L*.491;
  rod(g,[bx,.842,.013],[bx,.555,.024],.018,colors.metal);
  line(g,[[bx-.13,.626,.030],[bx-.071,.569,.032],[bx,.561,.033],[bx+.045,.599,.033]],.015,colors.metal);
  for(const side of [-1,1])bollard(g,L*.332,floor(.832)+.023,side*W*.236);
}
const windowMaterial=new THREE.MeshPhysicalMaterial({color:0xa2e0db,roughness:.14,metalness:0,transparent:true,opacity:.108,side:THREE.DoubleSide,depthWrite:false});
const glintMaterial=new THREE.MeshBasicMaterial({color:0xeaf8e9,transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false});
let chartInk,radarInk,depthInk,tidesInk,photoInk,deckInk;
function makePaperwork(){
  if(chartInk)return;
  chartInk=printTexture(384,256,(c,w,h)=>{
    c.fillStyle="#efe5c6";c.fillRect(0,0,w,h);
    c.strokeStyle="#87a7a3";c.lineWidth=1;
    for(let i=0;i<w;i+=25){c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.stroke()}
    for(let i=0;i<h;i+=25){c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke()}
    const pts=[[0,45],[64,31],[78,43],[113,35],[115,50],[145,44],[159,64],[133,80],[142,91],[109,98],[116,110],[89,130],[104,145],[89,175],[62,178],[65,206],[39,214],[23,250],[0,256]];
    for(let a=3;a>=0;a--){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x+a*14,y+a*1.8):c.moveTo(x,y));c.closePath();c.fillStyle=a?"#d5e2cf":"#a9bd91";c.fill();c.strokeStyle="#91a898";c.stroke()}
    c.fillStyle="#426068";c.font='bold 19px serif';c.fillText("沿 岸 海 図",200,34);
    c.font="9px sans-serif";c.fillText("SOUNDINGS IN METRES",210,52);
    c.setLineDash([6,4]);c.strokeStyle="#be725d";c.beginPath();c.moveTo(103,106);c.bezierCurveTo(194,188,291,109,339,198);c.stroke();
    const r=seeded(346);for(let i=0;i<42;i++)c.fillText(""+Math.floor(4+r()*28),143+r()*210,60+r()*176);
    c.strokeStyle="#708c80";c.setLineDash([]);c.beginPath();c.arc(294,168,23,0,TAU);c.stroke();c.beginPath();c.moveTo(294,137);c.lineTo(294,199);c.moveTo(262,168);c.lineTo(326,168);c.stroke();
  });
  tidesInk=printTexture(192,224,(c,w,h)=>{
    c.fillStyle="#f4ebd8";c.fillRect(0,0,w,h);c.fillStyle="#364c58";c.font="bold 26px serif";c.fillText("潮 汐 表",25,35);c.fillRect(16,44,157,2);c.font="14px monospace";
    for(let i=0;i<7;i++){c.fillStyle=i===2?"#af5f52":"#536165";c.fillText((i+8)+"   0"+(i%5+1)+":24    81",17,68+i*21);c.fillStyle="#b9c5b8";c.fillRect(16,72+i*21,158,1)}
  });
  radarInk=printTexture(256,180,(c,w,h)=>{
    c.fillStyle="#144f56";c.fillRect(0,0,w,h);const x=116,y=94;
    c.strokeStyle="#71ada1";c.lineWidth=1.3;
    for(const r of [23,46,70]){c.beginPath();c.arc(x,y,r,0,TAU);c.stroke()}
    for(let j=0;j<8;j++){c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(j*TAU/8)*73,y+Math.sin(j*TAU/8)*73);c.stroke()}
    c.fillStyle="#90dd99";c.beginPath();c.moveTo(x,y);c.arc(x,y,70,-.81,-.57);c.fill();
    const rand=seeded(78);for(let i=0;i<31;i++){const a=rand()*TAU,r=rand()*68;c.fillRect(x+r*Math.cos(a),y+r*Math.sin(a),2+rand()*3,2)}
    c.fillStyle="#a8e0a9";c.font="13px monospace";c.fillText("RANGE 3",7,17);c.fillText("NE",210,20);c.fillText("05.8",205,140);
  },{emissive:0x4caa8c,emissiveIntensity:.35});
  depthInk=printTexture(160,170,(c,w,h)=>{
    c.fillStyle="#23475f";c.fillRect(0,0,w,h);c.fillStyle="#acd9be";c.font="bold 27px monospace";c.fillText("13.8",9,31);
    const rand=seeded(93);for(let i=0;i<70;i++){
      let y=112+15*Math.sin(i*.11)+7*Math.sin(i*.28)+rand()*5;
      c.fillStyle="#d57e50";c.fillRect(i*2.4,y,2.5,170-y);c.fillStyle="#efc66f";c.fillRect(i*2.4,y-4,2.5,7);
      if(i%3===0){c.fillStyle="#83d6ba";c.fillRect(i*2.4,y-rand()*32-7,4,3)}
    }c.fillStyle="#cde3ce";c.font="10px monospace";c.fillText("KHZ 50 / 200",8,47);
  },{emissive:0x59968a,emissiveIntensity:.32});
  photoInk=printTexture(192,168,(c,w,h)=>{
    c.fillStyle="#f1e9d7";c.fillRect(0,0,w,h);c.fillStyle="#9ecbc5";c.fillRect(9,9,174,118);
    c.fillStyle="#588f93";c.fillRect(9,60,174,67);
    c.fillStyle="#d5d4bd";c.beginPath();c.ellipse(95,72,51,14,-.13,0,TAU);c.fill();c.beginPath();c.moveTo(51,76);c.lineTo(26,63);c.lineTo(26,87);c.closePath();c.fill();
    c.fillStyle="#3f5960";c.fillRect(132,64,4,4);c.font="17px serif";c.fillText("水無月　初漁",16,153);
  });
}
function coat(g,x,y,z){
  const o=group(g,x,y,z);o.rotation.z=-.056;
  const shell=printTexture(384,512,(c,w,h)=>{
    c.fillStyle="#e0ae3b";c.fillRect(0,0,w,h);
    const rand=seeded(198);
    for(let k=0;k<7;k++){
      const x=(k+.3)*w/7,y=rand()*h*.39,d=(rand()-.4)*w*.34;
      c.fillStyle="rgba(154,105,34,.21)";c.beginPath();c.moveTo(x,h);c.bezierCurveTo(x+7,h*.73,x+d-12,h*.49,x+d,y);c.bezierCurveTo(x+d+4,h*.47,x+19,h*.78,x+12,h);c.fill();
      c.fillStyle="rgba(255,222,124,.28)";c.beginPath();c.moveTo(x+13,h);c.bezierCurveTo(x+22,h*.69,x+d+6,h*.45,x+d,y+14);c.bezierCurveTo(x+d+13,h*.43,x+28,h*.81,x+20,h);c.fill();
    }
    for(let k=0;k<9;k++){
      const y=rand()*h,x=rand()*w,len=rand()*41+7;c.strokeStyle="rgba(255,228,144,.24)";c.lineWidth=rand()*2+.6;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+len*.45,y-5,x+len,y-3);c.stroke();
    }
  },{roughness:.44,metalness:.012});
  const seam=0xb78631,lining=0x997635,highlight=0xf0c14c;
  // Two separate draping front panels. Shallow stitched ridges run down the oilskin.
  const width=v=>.081+.071*Math.sin(clamp((v-.015)/.26)*Math.PI*.52)-.025*Math.sin(clamp((v-.25)/.73)*Math.PI);
  function surface(v,u,side,back=false){
    const xx=width(v)*u*side+Math.sin(v*3.3)*.007;
    const hem=.009*Math.sin(u*7.1+side*.5)+.007*(side>0?1:-1)*u;
    const yy=.010-v*.414-.049*u*Math.pow(1-v,3)+hem*Math.pow(v,4);
    const fold=.012*Math.cos(u*11+v*1.5)+.006*Math.sin(u*23-v*1.5);
    const zz=back?.006-.017*(1-u*u):.027+.040*(1-u*u)+fold*(.24+.76*v)+.018*Math.sin(Math.PI*v);
    return [xx,yy,zz];
  }
  for(const side of [-1,1]){
    for(const back of [false,true]){
      let pts=[],uv=[],ix=[];for(let j=0;j<=13;j++)for(let i=0;i<=10;i++){
        let v=j/13,u=i/10;pts.push(surface(v,u,side,back));uv.push(u,v);
        if(j<13&&i<10){let k=j*11+i;ix.push(k,k+1,k+11,k+11,k+1,k+12)}
      }
      panel(o,pts,shell,uv,ix);
    }
    let pts=[],uv=[],ix=[];for(let j=0;j<=13;j++){
      const v=j/13;pts.push(surface(v,1,side),surface(v,1,side,true));uv.push(v,0,v,1);
      if(j<13){let k=j*2;ix.push(k,k+1,k+2,k+2,k+1,k+3)}
    }panel(o,pts,shell,uv,ix);
    // The pocket mouth, turned hem and yoke follow the uneven fabric.
    const edge=[];for(let i=0;i<=9;i++){const p=surface(.969,i/9,side);p[2]+=.003;edge.push(p)}line(o,edge,.0026,seam,true);
    const shoulder=[];for(let i=0;i<8;i++){const p=surface(.177+i*.002,.15+i*.103,side);p[2]+=.003;shoulder.push(p)}line(o,shoulder,.0025,highlight,true);
    const pocket=[];for(let i=0;i<6;i++){const pt=surface(.68-i*.013,.31+i*.102,side);pt[2]+=.004;pocket.push(pt)}line(o,pocket,.006,0xc89835,true);
  }
  // Drooping shoulder yoke bridges the upper sleeves and the collapsed collar.
  const yoke=[],yu=[],yi=[];
  for(const [j,[yy,ww,dd]] of [[.027,.045,.029],[.002,.085,.039],[-.036,.125,.048],[-.071,.133,.050]].entries()){
    for(let q=0;q<=22;q++){
      const a=TAU*q/22;const p=[Math.sin(a)*ww,yy-.017*Math.sin(a)*Math.sin(a)+.008*Math.sin(a),.023+Math.cos(a)*dd];
      yoke.push(p);yu.push(q/22,j/3);
      if(j<3&&q<22){let k=j*23+q;yi.push(k,k+1,k+23,k+23,k+1,k+24)}
    }
  }panel(o,yoke,shell,yu,yi);
  let zip=[];for(let i=0;i<=12;i++){const pt=surface(i/12,.042,1);pt[2]+=.004;zip.push(pt)}line(o,zip,.0055,0xbd9136,true);
  for(const v of [.27,.44,.63,.82]){const [px,py,pz]=surface(v,.066,1);oval(o,px,py,pz+.006,.0067,.0067,.0035,0xbd9959)}
  // Loose sleeves are hollow tubes bent at different angles. Both cuffs have a darker turned lining.
  for(const side of [-1,1]){
    const a=side<0?[[-.100,-.058,.022,.046],[-.144,-.105,.034,.043],[-.173,-.171,.048,.038],[-.176,-.228,.071,.033],[-.166,-.267,.094,.031]]:
      [[.101,-.048,.019,.046],[.144,-.102,.034,.045],[.163,-.157,.047,.037],[.148,-.196,.061,.032],[.134,-.224,.088,.030]];
    let pts=[],uv=[],ix=[],cuff=[];
    for(let i=0;i<a.length;i++){
      const [cx,cy,cz,r]=a[i];const prev=a[Math.max(0,i-1)],next=a[Math.min(a.length-1,i+1)];
      const tangent=vec(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      const u=vec(0,0,1).cross(tangent).normalize(),v=tangent.clone().cross(u).normalize();
      const ring=[];for(let j=0;j<=14;j++){
        const f=TAU*j/14,rr=r*(1+.065*Math.sin(f*4+i*.47));
        const p=vec(cx,cy,cz).addScaledVector(u,Math.cos(f)*rr).addScaledVector(v,Math.sin(f)*rr*.78);
        ring.push(p.toArray());pts.push(p.toArray());uv.push(j/14,i/(a.length-1));
        if(i<a.length-1&&j<14){let k=i*15+j;ix.push(k,k+1,k+15,k+15,k+1,k+16)}
      }
      if(i===a.length-1){
        cuff=ring;const cap=[...cuff,[cx-tangent.x*.018,cy-tangent.y*.018,cz-tangent.z*.018]],ci=[];
        for(let j=0;j<14;j++)ci.push(j,j+1,15);panel(o,cap,lining,Array(cap.length*2).fill(0),ci);
      }
    }
    panel(o,pts,shell,uv,ix);line(o,cuff,.004,highlight,true);
  }
  // A collapsed, open hood with a recessed lining. The off-centre crown hangs from the brass hook.
  const mouth=[[-.054,.085],[-.037,.111],[-.017,.126],[.007,.117],[.033,.096],[.051,.069],[.053,.044],[.045,.024],[.026,.006],[.006,-.015],[-.013,-.024],[-.035,-.004],[-.05,.023],[-.061,.053],[-.061,.072]];
  const outer=[],rim=[],recess=[],back=[];
  // Tilt the flattened hood onto the far shoulder so the empty coat reads as cloth on a hook.
  const hoodPose=group(o,-.037,-.008,-.002);hoodPose.rotation.z=.71;hoodPose.rotation.y=-.39;hoodPose.scale.set(.81,.83,.72);
  for(const [px,py] of mouth){
    let yy=py-.019*px;
    rim.push([px-.015,yy,.094+.009*Math.sin(py*39+px*5)]);
    outer.push([(px-.007)*1.30-.015,(yy-.035)*1.19+.037,.052]);
    back.push([px*.87-.032,(yy-.032)*.93+.031,.003]);
    recess.push([px*.64-.018,(yy-.038)*.68+.039,.033+.008*Math.sin(px*26)]);
  }
  const wrap=(one,two,mat)=>{
    const pts=[],uv=[],ix=[];
    for(let i=0;i<=one.length;i++){let j=i%one.length;pts.push(one[j],two[j]);uv.push(i/one.length,0,i/one.length,1);if(i<one.length){let k=i*2;ix.push(k,k+1,k+2,k+2,k+1,k+3)}}
    panel(hoodPose,pts,mat,uv,ix);
  };
  wrap(back,outer,shell);wrap(outer,rim,shell);wrap(rim,recess,lining);
  const hp=[...recess,[-.033,.052,.02]],hi=[];for(let k=0;k<recess.length;k++)hi.push(k,(k+1)%recess.length,recess.length);
  panel(hoodPose,hp,0x88703f,Array(hp.length*2).fill(0),hi);
  line(hoodPose,[...rim,rim[0]],.0046,highlight,true);
  for(const side of [-1,1])line(hoodPose,[[side*.037-.012,.006,.093],[side*.037-.009,-.048,.089],[side*.051-.009,-.073,.079]],.0024,0xe3c278,true);
  line(o,[[-.103,.047,.015],[-.065,.069,.005],[-.01,.085,.003],[.045,.058,.003],[.105,.034,.015]],.012,0x967543,true);
  line(o,[[-.012,.082,.005],[-.012,.128,.006],[-.029,.145,.002],[-.009,.166,-.002],[.017,.15,-.004],[.019,.128,-.003]],.0057,colors.metal,true);
}
function flask(g,x,y,z){
  const steel=new THREE.MeshStandardMaterial({color:0xc1cfc6,roughness:.33,metalness:.39});
  const enamel=new THREE.MeshStandardMaterial({color:0xf0e5c7,roughness:.31,metalness:.08});
  cylinder(g,x,y+.018,z,.046,.044,.035,steel);
  cylinder(g,x,y+.110,z,.047,.048,.172,0x5c8985);
  cylinder(g,x,y+.197,z,.042,.046,.029,steel);
  cylinder(g,x,y+.213,z,.033,.041,.019,steel);
  cylinder(g,x,y+.241,z,.043,.042,.047,0x426665);cylinder(g,x,y+.267,z,.038,.043,.009,steel);
  for(let i=0;i<3;i++)cylinder(g,x,y+.231+i*.009,z,.0436,.0436,.0025,0x69847c);
  line(g,[[x-.010,y+.199,z-.042],[x-.024,y+.186,z-.069],[x-.026,y+.100,z-.069],[x-.016,y+.088,z-.046]],.0063,colors.darkteal,true);
  const xx=x+.117,zz=z+.010;
  cylinder(g,xx,y+.049,zz,.047,.039,.089,enamel);
  cylinder(g,xx,y+.096,zz,.0461,.0461,.006,0x626c66);
  cylinder(g,xx,y+.100,zz,.0405,.0405,.003,0x655343);
  const pts=[];for(const [dx,dy] of [[.041,.080],[.064,.085],[.078,.072],[.079,.052],[.067,.040],[.040,.039]])pts.push([xx+dx,y+dy,zz]);
  line(g,pts,.0085,enamel,true);
}
function screenShell(g,x,y,z,w,h,deep,r,m){
  // The local X axis spans the display, local Y rises, and local +Z faces the skipper.
  const o=group(g,x,y,z);o.rotation.y=-Math.PI/2;
  const sh=new THREE.Shape(),a=w*.5,b=h*.5;
  sh.moveTo(-a+r,-b);sh.lineTo(a-r,-b);sh.quadraticCurveTo(a,-b,a,-b+r);sh.lineTo(a,b-r);
  sh.quadraticCurveTo(a,b,a-r,b);sh.lineTo(-a+r,b);sh.quadraticCurveTo(-a,b,-a,b-r);sh.lineTo(-a,-b+r);sh.quadraticCurveTo(-a,-b,-a+r,-b);
  part(o,new THREE.ExtrudeGeometry(sh,{depth:deep,bevelEnabled:true,bevelSize:.005,bevelThickness:.005,bevelSegments:2,curveSegments:4}),m);
  return o;
}
function bezelledScreen(g,x,y,z,w,h,img){
  const o=group(g,x,y,z);o.rotation.z=.088;
  const support=group(o,.016,-h*.5-.018,0);
  rod(support,[0,-.083,-w*.33],[0,.052,-w*.49],.012,colors.dark);
  rod(support,[0,-.083,w*.33],[0,.052,w*.49],.012,colors.dark);
  box(support,0,-.081,0,.078,.023,w*.75,colors.dark);
  const face=screenShell(o,.034,.002,0,w+.038,h+.057,.062,.017,0x304c52);
  const fz=.069;panel(face,[[-w*.5,-h*.5+.009,fz],[w*.5,-h*.5+.009,fz],[w*.5,h*.5+.009,fz],[-w*.5,h*.5+.009,fz]],img);
  // Backlight buttons and the rubber four-way rocker below the LCD.
  for(let k=0;k<3;k++)box(face,-w*.29+k*w*.15,-h*.5-.010,fz+.003,w*.09,.010,.007,k===0?0x7b9d8e:0x54736f);
  oval(face,w*.36,-h*.5-.008,fz+.005,.010,.009,.006,colors.rubber);
  box(face,-w*.39,h*.5+.024,fz+.002,w*.111,.004,.003,0x9bb3a8);
}
let consoleInk,grainInk;
function bridgeConsole(g,x,w){
  if(!consoleInk){
    consoleInk=printTexture(800,160,(c,W,H)=>{
      c.fillStyle="#436666";c.fillRect(0,0,W,H);
      c.strokeStyle="#749291";c.lineWidth=2;c.strokeRect(4,4,W-8,H-8);c.fillStyle="#c5c9af";c.font="14px sans-serif";c.fillText("MAIN ENGINE  /  機関計器",22,24);
      for(const [cx,rr] of [[103,46],[260,36],[389,36]]){
        const cy=90;c.beginPath();c.arc(cx,cy,rr,0,TAU);c.fillStyle="#b3b6a2";c.fill();
        c.beginPath();c.arc(cx,cy,rr*.87,0,TAU);c.fillStyle="#374e50";c.fill();
        c.strokeStyle="#d5dbc8";c.lineWidth=2;
        for(let a=0;a<11;a++){let angle=Math.PI*(.78+a*.144);c.beginPath();c.moveTo(cx+rr*.61*Math.cos(angle),cy+rr*.61*Math.sin(angle));c.lineTo(cx+rr*.76*Math.cos(angle),cy+rr*.76*Math.sin(angle));c.stroke()}
        c.strokeStyle="#e9b16d";c.lineWidth=3.5;c.beginPath();c.moveTo(cx,cy);c.lineTo(cx-rr*.40,cy-rr*.52);c.stroke();
        c.fillStyle="#d3d4be";c.font="10px monospace";c.fillText(cx<150?"RPM":cx<300?"FUEL":"TEMP",cx-12,cy+18);
      }
      c.font="12px sans-serif";c.fillStyle="#d1d6be";c.fillText("PUMP   NAV   DECK",492,55);
      for(let i=0;i<3;i++){c.fillStyle=["#e2b676","#9abba6","#b77358"][i];c.beginPath();c.arc(516+i*67,89,7.5,0,TAU);c.fill();c.fillStyle="#354c50";c.fillRect(498+i*67,109,34,10)}
      c.fillStyle="#bac3af";c.fillRect(715,58,48,3);c.fillRect(715,68,34,3);
    });
    grainInk=printTexture(512,160,(c,W,H)=>{
      c.fillStyle="#b89c76";c.fillRect(0,0,W,H);
      const rand=seeded(1603);for(let j=0;j<89;j++){
        const y=rand()*H;c.strokeStyle=j%3?"rgba(115,84,59,.18)":"rgba(245,220,171,.27)";c.lineWidth=.6+rand()*1.4;
        c.beginPath();c.moveTo(0,y);c.bezierCurveTo(150,y+rand()*5-2,300,y-3+rand()*4,W,y-2+rand()*5);c.stroke();
      }
    },{roughness:.53});
  }
  // Off-white moulded pedestal, sloped weathered instrument fascia and chart shelf.
  const half=w*.90,side=0xcbd1c0;
  for(const sg of [-1,1])panel(g,[[x-.165,.886,sg*half],[x+.167,.886,sg*half],[x+.158,.625,sg*half],[x+.005,.625,sg*half]],side);
  panel(g,[[x+.009,.625,-half],[x+.009,.625,half],[x-.160,.880,half],[x-.160,.880,-half]],0x92a79d);
  moldedLid(g,x,.880,0,.374,w*1.86,.042,.036,0x9a8367);
  const back=x+.181,front=x-.181;
  panel(g,[[front,.933,-half],[front,.933,half],[back,.933,half],[back,.933,-half]],grainInk);
  for(const sign of [-1,1])rod(g,[front,.933,sign*half],[back,.933,sign*half],.013,0xbfa47c);
  rod(g,[front,.942,-half],[front,.942,half],.013,0x8e795f);
  // Painted control cluster mounted to the inclined lower fascia.
  const px=x-.153,py=.855;
  panel(g,[[px+.038,py-.075,-half+.063],[px+.038,py-.075,half-.062],[px-.020,py+.014,half-.062],[px-.020,py+.014,-half+.063]],consoleInk);
  for(const z of [-half+.078,half-.077])oval(g,px-.022,py+.005,z,.006,.006,.008,colors.metal);
}
function glassSide(g,a,b,c,d){
  panel(g,[a,b,c,d],windowMaterial);
  const mix=(p,q,v)=>p.map((l,i)=>l+(q[i]-l)*v);
  panel(g,[mix(a,b,.23),mix(a,b,.285),mix(d,c,.46),mix(d,c,.405)],glintMaterial);
}
function cabin(g,fish,design){
  const x0=fish?-.25:-.65,x1=fish?1.17:1.13,w=fish?.615:.718;
  const y0=.515,sill=.991,top=fish?1.83:1.72,frontRoof=x1-(fish?.135:.245),backRoof=x0+.033;
  // Bulkheads wrap a real hollow interior. A split partition and a side sliding door leave it visible.
  for(const side of [-1,1]){
    const z=w*side,low=x0+(side>0?.51:.32);
    box(g,(x1+low)*.5,(y0+sill)*.5,z,(x1-low),sill-y0,.057,colors.cream);
    box(g,(x1+low)*.5,sill,z,(x1-low)+.022,.042,.081,design.edge);
    box(g,x0+.064,(y0+sill)*.5,z,.13,sill-y0,.057,colors.cream);
    box(g,backRoof,1.115,z,.075,(top-y0),.068,colors.cream);
    rod(g,[x1,sill,z],[frontRoof,top,z],.044,design.frame);
    rod(g,[low,sill,z],[low+.037,top,z],.036,design.frame);
    const mid=low+(frontRoof-low)*.48;
    glassSide(g,[low+.03,sill+.025,z],[mid,sill+.025,z],[mid-.013,top-.035,z],[low+.054,top-.035,z]);
    glassSide(g,[mid+.023,sill+.025,z],[x1-.027,sill+.025,z],[frontRoof-.028,top-.035,z],[mid+.012,top-.035,z]);
    rod(g,[mid,sill+.014,z],[mid,top-.018,z],.018,design.frame);
    // Sliding-door tracks, weatherstripping and latch.
    const px=x1-.245,py=.875,zz=z+side*.032;
    const xA=side>0?px-.187:px+.187,xB=side>0?px+.187:px-.187;
    plaque(g,[[xA,py-.027,zz],[xB,py-.027,zz],[xB,py+.030,zz],[xA,py+.030,zz]],fish?"#eee6c8":"#e9e9d8",fish?"#977354":"#567b74",fish?"漁  第 七 海 燕":"遊 漁 船   汐 路",46,416);
    for(const r of [-1,1])oval(g,px+r*.21,py,zz+side*.002,.008,.008,.004,colors.metal);
    // Bronze track, sliding-door pulls and drip rails.
    box(g,(frontRoof+x0)*.5,top-.015,z,(frontRoof-x0)+.09,.054,.072,design.frame);
    box(g,x0+.231,.54,z,.51,.037,.088,colors.metal);
    rod(g,[low+.11,.82,z+side*.04],[low+.11,.90,z+side*.04],.012,colors.ink);
    box(g,x0+.114,1.12,z+.036*side,.092,.25,.025,0x9f603c);
  }
  box(g,x1-.012,.745,0,.073,.447,w*2,colors.cream);
  box(g,x1-.032,sill,0,.099,.055,w*2+.03,design.frame);
  const middle=fish?.10:0;
  for(const [za,zb] of [[-w,middle],[middle,w]]){
    glassSide(g,[x1-.019,sill+.023,za+.022],[x1-.019,sill+.023,zb-.022],[frontRoof+.005,top-.043,zb-.018],[frontRoof+.005,top-.043,za+.018]);
    const m=(za+zb)*.5;rod(g,[x1+.003,sill+.085,m-.06],[frontRoof+.087,top-.19,m+.061],.009,colors.dark);
  }
  rod(g,[x1,sill,middle],[frontRoof,top,middle],.023,design.frame);
  const aftZ=-w*.67;
  box(g,x0,y0+.264,aftZ,.06,.535,w*.65,colors.cream);
  rod(g,[x0,y0,aftZ+w*.36],[backRoof,top,aftZ+w*.36],.035,design.frame);
  glassSide(g,[x0,1.065,-w+.039],[x0,1.065,aftZ+w*.33],[backRoof,top-.043,aftZ+w*.33],[backRoof,top-.043,-w+.039]);
  box(g,x0,top-.032,0,.08,.075,w*2,colors.cream);
  const rx=(backRoof+frontRoof)*.5-.065,rw=frontRoof-backRoof+.42;
  moldedLid(g,rx,top+.005,0,rw,w*2+.186,.045,.092,design.frame);
  moldedLid(g,rx,top+.054,0,rw+.025,w*2+.20,.042,.10,colors.cream);
  moldedLid(g,rx,top+.103,0,rw-.057,w*2+.108,.023,.096,design.roof);
  for(const side of [-1,1]){
    rod(g,[rx-rw*.44,top+.059,side*(w+.10)],[rx+rw*.44,top+.059,side*(w+.10)],.014,design.edge);
    for(let k=0;k<3;k++)rod(g,[rx-rw*.34,top+.132,side*(.29+k*.111)],[rx+rw*.34,top+.132,side*(.29+k*.111)],.006,design.roof);
  }
  // Helm and companion kit, sized to be visible through either the glass or the open aft door.
  const dx=x1-.255;
  bridgeConsole(g,dx,w);
  rod(g,[dx-.249,.918,-.17],[dx-.112,.908,-.17],.029,colors.metal,.054);
  rod(g,[dx-.197,.916,-.17],[dx-.180,.912,-.17],.052,colors.darkteal);
  kitWheel(g,dx-.224,.917,-.17);
  // The throttle quadrant, compass and a fist microphone with its coiled lead.
  box(g,dx-.074,.930,.111,.093,.057,.063,colors.dark);
  rod(g,[dx-.055,.949,.111],[dx-.090,1.031,.106],.009,colors.metal);
  oval(g,dx-.092,1.033,.106,.018,.015,.022,0xa36b4c);
  cylinder(g,dx+.071,.939,.373,.056,.065,.048,colors.dark);
  oval(g,dx+.071,.969,.373,.05,.035,.05,0xa6bfb3);
  const mic=box(g,x1-.177,1.157,-w+.062,.070,.103,.031,colors.dark);mic.rotation.z=-.14;
  let cord=[];for(let k=0;k<36;k++){const u=k/35;cord.push([x1-.171-.065*u+.009*Math.sin(k*2.03),1.101-.16*u+.076*u*u,-w+.068+.007*Math.cos(k*2.03)])}line(g,cord,.0044,colors.ink);
  for(let k=0;k<4;k++)box(g,dx-.194,.874,-.47+k*.056,.009,.023,.032,k===1?0xb8755b:0x607d78);
  bezelledScreen(g,dx-.012,1.14,-.295,.299,.178,radarInk);
  bezelledScreen(g,dx-.017,1.104,.022,.147,.177,depthInk);
  const sw=.237,sx=dx-.042,sz=.262;
  panel(g,[[sx-sw/2,.944,sz+sw*.60],[sx+sw/2,.937,sz+sw*.60],[sx+sw/2,.937,sz-sw*.60],[sx-sw/2,.939,sz-sw*.60]],chartInk);
  rod(g,[sx+.113,.943,sz-.05],[sx+.113,.943,sz+.037],.006,colors.metal);
  // Corner seat, chart board and a coat hooked to the inside of the far bulkhead.
  const seatX=fish?.24:.025;
  cylinder(g,seatX,.627,-.185,.045,.070,.27,colors.metal);
  moldedLid(g,seatX,.714,-.185,.281,.336,.028,.047,0x796454);
  moldedLid(g,seatX,.747,-.185,.274,.332,.063,.048,0xb78361);
  const back=group(g,seatX-.121,.847,-.185);
  back.rotation.z=.12;
  const upholstery=moldedLid(back,-.003,-.008,0,.242,.333,.052,.048,0xaa7659);
  upholstery.rotation.set(-Math.PI/2,Math.PI/2,0,"ZXY");
  // Piped seams sewn into the cushion and the weathered seat back.
  for(const z of [-.277,-.094])rod(g,[seatX-.073,.820,z],[seatX+.095,.820,z],.003,0xd7ac86);
  for(const side of [-1,1])rod(g,[seatX-.085,.74,-.185+side*.108],[seatX-.140,.838,-.185+side*.108],.011,colors.metal);
  for(const side of [-1,1]){
    box(back,-.019,-.050,side*.109,.009,.038,.028,colors.metal);
    oval(back,-.025,-.047,side*.109,.005,.006,.006,colors.dark);
  }
  line(back,[[-.017,-.075,-.123],[-.017,.056,-.123],[-.017,.081,-.102],[-.017,.088,0],[-.017,.081,.102],[-.017,.056,.123],[-.017,-.075,.123]],.0027,0xd3a27e,true);
  for(const side of [-1,1]){
    const strut=group(g,seatX-.121,.724,-.185+side*.09);rod(strut,[-.019,-.047,0],[.127,-.047,0],.014,0x76857b);
  }
  box(g,x0+.612,1.405,-w+.029,1.055,.046,.024,0x978668);
  const pg=group(g,x0+.235,1.22,-w+.052);
  pg.rotation.z=-.055;box(pg,0,0,0,.345,.321,.029,0xb3996d);
  panel(pg,[[-.158,-.14,.018],[.156,-.14,.018],[.156,.14,.018],[-.158,.14,.018]],chartInk);
  box(pg,.012,.140,.031,.082,.025,.022,colors.metal);
  coat(g,x0+.855,1.37,-w+.053);
  const tideX=x0+.527;
  panel(g,[[tideX-.085,1.147,-w+.073],[tideX+.085,1.147,-w+.074],[tideX+.085,1.349,-w+.074],[tideX-.085,1.349,-w+.074]],tidesInk);
  // Dark red omamori tied on a mullion and a sun-faded snapshot tucked into the frame.
  const ph=group(g,x1-.316,1.189,-w+.052);ph.rotation.z=-.087;
  panel(ph,[[-.085,-.075,0],[.085,-.075,0],[.085,.075,0],[-.085,.075,0]],photoInk);
  rod(g,[x0+.544,top-.037,w-.065],[x0+.544,top-.142,w-.067],.005,0xb68f70);
  box(g,x0+.544,top-.20,w-.068,.073,.111,.028,0xb75e50);
  box(g,x0+.544,top-.198,w-.051,.022,.063,.005,0xf2cc81);
  box(g,x0+.30,.855,w-.236,.448,.041,.203,0xbc9b71);
  rod(g,[x0+.19,.831,w-.19],[x0+.19,.525,w-.19],.025,colors.metal);
  flask(g,x0+.235,.88,w-.23);
  return {top:top+.14,rx,rw,w,x0,x1};
}


function crate(g,x,y,z,w=.38,d=.28,col=0x638f94){
  const h=.185,r=.026;
  box(g,x,y+r/2,z,w,r,d,col);
  for(const s of [-1,1]){
    for(const t of [.059,.113,h])box(g,x,y+t,z+s*d*.49,w+.006,t===h?.035:.025,r,col);
    for(const f of [-.45,-.17,.16,.45])box(g,x+w*f,y+h*.53,z+s*d*.49,.024,h,r,col);
    for(const t of [.058,.113,h])box(g,x+s*w*.49,y+t,z,r,t===h?.035:.026,d,col);
    box(g,x+s*w*.49,y+h*.53,z,r,h,.024,col);
  }
}
function bucket(g,x,y,z,col=0x789d9b){
  cylinder(g,x,y+.088,z,.105,.081,.173,col);
  cylinder(g,x,y+.179,z,.098,.096,.009,0x52777a);
  const pts=[];for(let i=0;i<=12;i++){const a=Math.PI*i/12;pts.push([x+Math.cos(a)*.104,y+.137+Math.sin(a)*.138,z])}
  line(g,pts,.007,colors.metal);
}
function netMesh(g,x,y,z,sx,sy,sz){
  const print=printTexture(384,192,(c,w,h)=>{
    c.fillStyle="#788e79";c.fillRect(0,0,w,h);c.strokeStyle="#516e68";c.lineWidth=2.2;
    for(let i=-h;i<w+h;i+=15){c.beginPath();c.moveTo(i,0);c.lineTo(i+h,h);c.stroke();c.beginPath();c.moveTo(i,h);c.lineTo(i+h,0);c.stroke()}
    c.strokeStyle="rgba(229,205,140,.6)";c.lineWidth=3.5;
    for(let i=0;i<5;i++){c.beginPath();c.moveTo(0,12+i*38);c.bezierCurveTo(w*.27,41+i*30,w*.62,3+i*39,w,24+i*37);c.stroke()}
  });
  oval(g,x,y,z,sx,sy,sz,print);let pts=[];
  for(let k=0;k<=14;k++){const a=k*TAU/14,px=x+Math.cos(a)*sx*.85,py=y+.04+.08*Math.max(0,Math.sin(a*2)),pz=z+Math.sin(a)*sz*.88;pts.push([px,py,pz]);if(k%2===0)oval(g,px,py,pz,.054,.044,.042,0xd99a4f)}
  line(g,pts,.017,colors.rope,true);
}
function ropeCoil(g,x,y,z,sx=.23,sz=.17){
  const p=[];for(let i=0;i<=98;i++){
    let a=i*.24,rad=.46+.54*i/98;p.push([x+Math.cos(a)*sx*rad,y+.01+i*.00013,z+Math.sin(a)*sz*rad]);
  }line(g,p,.010,colors.rope,true);
}
function plaque(g,points,background,ink,text,size=62,width=512){
  const m=printTexture(width,128,(c,w,h)=>{
    c.fillStyle=background;c.fillRect(0,0,w,h);c.fillStyle=ink;
    c.textAlign="center";c.textBaseline="middle";c.font='bold '+size+'px "Yu Gothic",sans-serif';
    c.fillText(text,w*.5,h*.53,w*.91);
  });
  return panel(g,points,m);
}
function moldedLid(g,x,y,z,length,width,thickness,rad,mat){
  const shape=new THREE.Shape(),a=length/2,b=width/2;
  shape.moveTo(-a+rad,-b);shape.lineTo(a-rad,-b);shape.quadraticCurveTo(a,-b,a,-b+rad);
  shape.lineTo(a,b-rad);shape.quadraticCurveTo(a,b,a-rad,b);shape.lineTo(-a+rad,b);
  shape.quadraticCurveTo(-a,b,-a,b-rad);shape.lineTo(-a,-b+rad);shape.quadraticCurveTo(-a,-b,-a+rad,-b);
  const geo=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:true,bevelSize:.013,bevelThickness:.009,bevelSegments:2,curveSegments:5});
  const o=part(g,geo,mat,x,y,z);o.rotation.x=-Math.PI/2;return o;
}
function navLight(g,x,y,z,m){
  cylinder(g,x,y,z,.049,.058,.043,colors.dark);oval(g,x,y+.035,z,.046,.058,.046,m);
  cylinder(g,x,y+.081,z,.035,.043,.015,colors.cream);
}
function roofHardware(g,def,fish,info,dives){
  const {top,rx,w}=info;
  // The shorter raked arch carries a maritime radar; the workboat instead has a single guyed mast.
  if(!fish){
    for(const sign of [-1,1]){
      line(g,[[rx-.20,top,sign*w*.72],[rx-.29,top+.37,sign*w*.47],[rx-.29,top+.42,sign*w*.37]],.032,colors.cream);
      line(g,[[rx+.022,top,sign*w*.65],[rx-.13,top+.31,sign*w*.46],[rx-.23,top+.38,sign*w*.38]],.022,colors.metal);
    }
    rod(g,[rx-.29,top+.408,-w*.38],[rx-.29,top+.408,w*.38],.033,colors.cream);
    cylinder(g,rx-.26,top+.49,0,.079,.127,.15,colors.cream);
    const radar=group(dives.rotors,rx-.26,top+.574,0);
    box(radar,0,0,0,.137,.10,.676,colors.cream);
    for(const s of [-1,1])oval(radar,0,0,s*.328,.069,.049,.046,colors.cream);
    plaque(radar,[[.072,-.035,.21],[.072,-.035,-.21],[.072,.035,-.21],[.072,.035,.21]],"#efebd6","#557475","N A M I   R A D A R",57,448);
    plaque(radar,[[-.072,-.035,-.21],[-.072,-.035,.21],[-.072,.035,.21],[-.072,.035,-.21]],"#efebd6","#557475","N A M I   R A D A R",57,448);
    dives.radar=radar;
    rod(g,[rx-.47,top+.05,-w*.53],[rx-.62,top+.96,-w*.55],.013,colors.ink,.006);
    rod(g,[rx-.47,top+.08,-w*.53],[rx-.51,top+.39,-w*.533],.023,colors.metal,.013);
    // Cream cowl vent and a low blue-tinted ceiling hatch.
    cylinder(g,rx+.39,top+.07,-.29,.075,.087,.118,colors.cream);oval(g,rx+.41,top+.13,-.29,.101,.065,.082,colors.cream);
    box(g,rx+.19,top+.024,.211,.37,.055,.29,colors.metal);box(g,rx+.19,top+.056,.211,.317,.024,.24,0x9ebebe);
  }else{
    const mx=rx-.33;
    cylinder(g,mx,top+.422,0,.031,.061,.85,0xc9b57e);
    rod(g,[mx-.012,top+.64,-.35],[mx-.012,top+.64,.35],.026,colors.cream);
    for(const side of [-1,1]){
      line(g,[[mx,top+.814,0],[mx-.35,top+.035,w*.83*side]],.0085,colors.ink);
      const f=box(g,mx-.01,top+.614,side*.283,.145,.097,.119,colors.dark);f.rotation.z=.12;
      box(g,mx-.089,top+.615,side*.283,.014,.067,.088,0xe3cf8f);
    }
    cylinder(g,mx,top+.892,0,.044,.05,.093,0xe6d7a3);
    rod(g,[rx+.30,top+.015,-.39],[rx+.359,top+.72,-.40],.014,colors.ink,.006);
    cylinder(g,rx+.24,top+.092,.17,.121,.144,.16,colors.cream);
    oval(g,rx+.24,top+.18,.17,.124,.07,.125,colors.cream);
    const flag=group(dives.rotors,mx,top+.83,0);
    panel(flag,[[0,0,0],[-.348,-.012,0],[-.29,-.139,.008],[0,-.168,.003]],0xb86c51);dives.flag=flag;
  }
  for(const s of [-1,1])navLight(g,rx+.25,top+.028,s*(w+.035),s>0?0xbd5a49:0x5a9d83);
}
function fender(g,x,y,z,r,side,tilt){
  const o=group(g,x,y,z);o.rotation.x=side*.11;o.rotation.z=tilt;
  donut(o,0,0,.011*side,r,.037,colors.rubber);
  donut(o,0,0,.027*side,r*1.011,.014,0x516266);
  for(let i=0;i<11;i++){
    const a=i*TAU/11,rr=r*1.06;
    rod(o,[Math.cos(a)*rr,Math.sin(a)*rr,side*.024],[Math.cos(a+.10)*rr,Math.sin(a+.10)*rr,side*.031],.005,0x637074);
  }
}
function addFenders(g,L,W,design,div){
  const offsets=design.kind==="skiff"?[.21,.65]:design.kind==="cutter"?[.15,.46,.73]:[.18,.58];
  for(const s of [-1,1])offsets.forEach((f,i)=>{
    const p=skin(L,W,f,1,s),r=design.kind==="skiff"?.09:.115,drop=.17+.033*((i+(s+1))%3);
    const z=p[2]+s*.033;
    line(g,[[p[0]-.045,p[1]+.014,p[2]*.946],[p[0]-.044,p[1]-.012,p[2]+s*.019],[p[0]-.021,p[1]-drop+r*.75,z]],.012,colors.rope);
    line(g,[[p[0]+.042,p[1]+.008,p[2]*.946],[p[0]+.035,p[1]-.021,p[2]+s*.02],[p[0]+.021,p[1]-drop+r*.74,z]],.009,0xaa916f);
    fender(div.fenders,p[0],p[1]-drop,z,r,s,.24*Math.sin(f*23));
  });
}
function makeWorkDeck(g,L,W){
  const ax=-L*.30;
  netMesh(g,ax-.33,.555,-.07,.38,.19,.41);
  // A-frame gallows, block and swinging tackle above a netted haul.
  for(const s of [-1,1]){
    const z=s*W*.389;
    line(g,[[ax-.303,.59,z],[ax-.178,1.41,z*.81],[ax-.095,1.64,z*.66]],.039,0xa17d58);
    line(g,[[ax+.225,.58,z],[ax-.117,1.54,z*.71]],.029,0xa17d58);
    box(g,ax-.303,.606,z,.145,.27,.13,colors.metal);
  }
  rod(g,[ax-.099,1.62,-W*.27],[ax-.099,1.62,W*.27],.045,0xbc9767);
  rod(g,[ax+.095,.678,-.21],[ax+.095,.678,.22],.104,colors.rust);
  for(let j=0;j<8;j++)rod(g,[ax+.095,.678,-.159+j*.041],[ax+.095,.678,-.146+j*.041],.108,colors.rope);
  for(const s of [-1,1]){
    rod(g,[ax+.095,.678,s*.178],[ax+.095,.678,s*.222],.158,colors.darkteal);
    box(g,ax+.095,.574,s*.232,.25,.22,.060,colors.metal);
  }
  rod(g,[ax-.114,1.56,.075],[ax-.114,1.46,.075],.014,colors.ink);
  oval(g,ax-.114,1.421,.075,.047,.075,.032,colors.copper);
  line(g,[[ax+.075,.745,-.003],[ax-.105,1.451,.051],[ax-.167,1.394,.088],[ax-.213,1.004,.11]],.012,colors.rope);
  line(g,[[ax-.206,1.016,.11],[ax-.24,.947,.109],[ax-.294,.94,.11],[ax-.30,.983,.11]],.013,colors.dark);
  crate(g,-.66,.463,-.335,.44,.32,0x6c9694);bucket(g,-.71,.454,.31,0xd6d7c4);
  ropeCoil(g,-2.02,.476,.17,.17,.12);
}
function makeCharterDeck(g,L,W){
  for(const s of [-1,1]){
    const z=s*W*.322;
    box(g,-1.45,.565,z,.91,.224,.206,colors.cream);
    box(g,-1.45,.694,z,.947,.06,.236,0xaa997a);
    for(let i=0;i<4;i++)box(g,-1.45,.726,z+(i-1.5)*.047,.91,.01,.012,0xcbb28a);
    // Rod tubes and fine upright trolling rods, lightly bowed at the tips.
    for(const off of [0,.40]){
      const x=-1.79+off;
      rod(g,[x,.597,z],[x-.07,.882,z+s*.072],.037,colors.metal);
      line(g,[[x-.047,.764,z+s*.045],[x-.12,1.014,z+s*.115],[x-.23,1.30,z+s*.20],[x-.304,1.429,z+s*.239]],.009,colors.ink,true);
    }
  }
  box(g,-1.01,.557,.025,.463,.202,.367,0xd5d8bd);
  box(g,-1.01,.678,.025,.484,.059,.39,0x81a5a2);box(g,-1.01,.619,.224,.114,.033,.021,colors.metal);
  bucket(g,-1.77,.455,-.039,0xb7ccc3);ropeCoil(g,-2.02,.462,.16,.155,.137);
  line(g,[[-1.06,.504,.58],[-1.22,1.38,.579],[-1.38,1.405,.58]],.02,colors.metal);
}
function bimini(g,L,W){
  const rx=-.63,rw=1.47,w=W*.48;
  for(const s of [-1,1]){
    for(const i of [-1,1]){
      const x=rx+i*rw*.38,z=s*w*.93;
      rod(g,[x+i*.16,.56,z*.91],[x,1.520,z],.025,colors.metal);
    }
    line(g,[[rx-.56,1.499,s*w*.92],[rx,1.55,s*w*.93],[rx+.635,1.502,s*w*.92]],.018,colors.metal,true);
  }
  const cloth=printTexture(384,256,(c,w,h)=>{
    c.fillStyle="#dfad5f";c.fillRect(0,0,w,h);
    for(let i=0;i<6;i++){let x=i*w/5;c.fillStyle="#cca05f";c.fillRect(x-1,0,2,h);c.fillStyle="#efd093";c.fillRect(x+2,0,1,h)}
    const rand=seeded(307);c.fillStyle="rgba(250,229,165,.20)";for(let i=0;i<4200;i++)c.fillRect(rand()*w,rand()*h,rand()*3+1,1.1);
    for(let y of [8,h-8]){c.strokeStyle="#ad8e57";c.setLineDash([3,3]);c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
  });
  const pts=[],uv=[],idx=[];const row=9,cols=13;
  for(let i=0;i<=cols;i++)for(let j=0;j<=row;j++){
    let x=i/cols,z=j/row,y=1.53+.105*Math.sin(z*Math.PI)+.058*Math.sin(x*Math.PI)-.022*(Math.sin(x*Math.PI*3)**2);
    pts.push([rx+(x-.5)*rw,y,(z-.5)*w*2]);uv.push(x,z);
    if(i<cols&&j<row){const a=i*(row+1)+j;idx.push(a,a+1,a+row+1,a+row+1,a+1,a+row+2)}
  }
  panel(g,pts,cloth,uv,idx);
  for(const s of [-1,1])for(let i=0;i<cols;i++){
    const j=s>0?row:0,a=pts[i*(row+1)+j],b=pts[(i+1)*(row+1)+j],dip=i%3===1?.072:.057;
    panel(g,[a,b,[b[0],b[1]-dip,b[2]],[a[0],a[1]-.057,a[2]]],0xd5a35d);
  }
}
function skiffDeck(g,L,W){
  bimini(g,L,W);
  for(const x of [-1.0,.23,.81]){
    const w=W*beamAt(x/L+.5)*.86;
    box(g,x,.597,0,.237,.068,w,0xb88e62);box(g,x+.061,.635,0,.011,.009,w*.95,0xd3aa7a);
    for(const s of [-1,1])box(g,x,.534,s*w*.33,.093,.093,.133,colors.cream);
  }
  crate(g,-.265,.459,.105,.413,.352,0x648e98);netMesh(g,.64,.543,-.13,.28,.108,.293);bucket(g,1.046,.458,.07);
  for(const s of [-1,1]){
    const x=.316,z=s*W*.339;
    rod(g,[x-.60,.715,z],[x+.64,.681,z*.91],.016,0x957858);
    const blade=oval(g,x+.68,.681,z*.91,.223,.025,.055,0xbf9d68);blade.rotation.y=s*.06;
  }
  const ex=-L*.5-.094;
  box(g,ex+.032,.605,0,.163,.205,.204,colors.dark);
  moldedLid(g,ex-.114,.691,0,.329,.271,.043,.062,colors.rubber);
  moldedLid(g,ex-.120,.744,0,.359,.29,.224,.083,0x526d79);
  moldedLid(g,ex-.122,.962,0,.33,.265,.021,.089,0x6d8791);
  for(const sign of [-1,1]){
    const z=.159*sign;
    const xs=sign===1?[ex-.264,ex+.021]:[ex+.021,ex-.264];
    plaque(g,[[xs[0],.806,z],[xs[1],.806,z],[xs[1],.88,z],[xs[0],.88,z]],"#637d87","#eee9cf","SHIO  9.9",62,384);
    box(g,ex-.129,.793,z,.273,.021,.009,0xb77556);
  }
  for(let i=0;i<4;i++)box(g,ex-.311,.891+i*.017,0,.012,.007,.162,colors.dark);
  box(g,ex-.099,.447,0,.108,.448,.101,colors.darkteal);
  oval(g,ex-.103,.243,0,.102,.099,.063,colors.darkteal);
  box(g,ex-.161,.299,0,.225,.027,.183,colors.darkteal);
  rod(g,[ex-.099,.186,0],[ex-.29,.17,0],.026,colors.metal);
  for(let k=0;k<3;k++){
    const a=k*TAU/3;
    const blade=oval(g,ex-.264,.171+Math.cos(a)*.048,Math.sin(a)*.048,.016,.060,.021,colors.metal);
    blade.rotation.x=a;blade.rotation.z=.22;
  }
  line(g,[[ex-.051,.759,.113],[ex+.084,.801,.217],[ex+.43,.884,.245]],.018,colors.dark);
  ropeCoil(g,1.35,.487,-.128,.155,.115);
}


const boats=[
 {kind:"skiff",name:"朝 凪",license:"KG3 • 0156",number:1,length:4.12,width:1.43,dock:[-3.82,-2.77],angle:Math.PI+.055,accentHex:"#678a91",edge:0x9e9977,inner:0xcae0d1,deck:0xa2bfb2},
 {kind:"cutter",name:"第七 海燕丸",license:"KN2 • 1073",number:2,length:4.89,width:1.66,dock:[-5.65,4.14],angle:-Math.PI*.5+.023,accentHex:"#bc6956",edge:0xb57b61,frame:0x7c8b85,roof:0xd7cab1,inner:0xe5dfc6,deck:0xb0b5a0},
 {kind:"charter",name:"汐 路 丸",license:"KG2 • 0831",number:3,length:4.98,width:1.88,dock:[3.5,-2.41],angle:0,accentHex:"#4e9a93",edge:0x779e92,frame:0x678d88,roof:0xaac2b1,inner:0xd3dfc9,deck:0xa3bcb0}
];
const voyagePoints=[[3.5,-2.41],[4.56,-2.37],[5.75,-1.63],[6.58,-.15],[7.06,1.75],[7.78,3.65],[9.12,4.91],[10.06,5.42],[10.63,6.73],[10.05,8.05],[7.93,8.86],[5.40,8.37],[3.01,6.98],[1.07,4.58],[.05,2.05],[-.21,.12],[.21,-1.26],[1.43,-2.17],[2.56,-2.40],[3.5,-2.41]];
const voyageCurve=new THREE.CatmullRomCurve3(voyagePoints.map(p=>vec(p[0],0,p[1])),false,"centripetal");
voyageCurve.arcLengthDivisions=640;
const period=168,launchAt=44,tripDuration=36;
function progress(t){
  const p=((t%period)+period)%period;
  if(p<=launchAt||p>=launchAt+tripDuration)return 0;
  const u=(p-launchAt)/tripDuration;
  // A short cubic acceleration at the quay, constant cruise, then the same deceleration on return.
  const k=.11,rate=1/(1-k);
  if(u<k)return rate*u*u/(2*k);
  if(u>1-k)return 1-rate*(1-u)*(1-u)/(2*k);
  return rate*(u-k*.5);
}
function location(t,out=vec(0,0,0)){
  const u=progress(t);if(!u)return out.set(3.5,0,-2.41);
  return voyageCurve.getPointAt(u,out);
}
export function fleetTourTarget(t){const p=location(t);p.y=1.03;return p;}
let wakeTime=-1e6,waveCenters=[];
export function fleetWake(t,x,z){
  if(t!==wakeTime){
    waveCenters=[];wakeTime=t;
    for(let i=1;i<=10;i++){
      const age=i*1.38+.5,s=progress(t-age);
      if(s<.025||s>.97)continue;
      const p=location(t-age);waveCenters.push([p.x,p.z,.82*age+.58,Math.exp(-age*.112)]);
    }
  }
  let max=0;for(const [px,pz,r,amp] of waveCenters){
    const d=Math.hypot(x-px,z-pz),dist=Math.abs(d-r);
    if(dist<.78)max=Math.max(max,amp*(1-ease(dist/.78)));
  }return max;
}
function departureRelease(t){
  const u=((t%period)+period)%period;
  if(u>=launchAt&&u<=launchAt+tripDuration)return 1;
  if(u<launchAt&&u>launchAt-1.7)return ease((u-launchAt+1.7)/1.7);
  if(u>launchAt+tripDuration&&u<launchAt+tripDuration+1.65)return 1-ease((u-launchAt-tripDuration)/1.65);
  return 0;
}
const moorings=[
 [[-1.7,1.53,-4.27],[-5.85,1.53,-4.27]],
 [[-7.25,1.53,2.35],[-7.25,1.53,6.4]],
 [[1.2,1.53,-4.27],[5.65,1.53,-4.27]]
];
function makeRope(g){
  const seg=24,rad=7,positions=new Float32Array((seg+1)*(rad+1)*3),uv=[],idx=[];
  for(let i=0;i<=seg;i++)for(let j=0;j<=rad;j++){
    uv.push(i/seg,j/rad);
    if(i<seg&&j<rad){let k=i*(rad+1)+j;idx.push(k,k+1,k+rad+1,k+1,k+rad+2,k+rad+1)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  const ink=printTexture(256,40,(c,w,h)=>{
    c.fillStyle="#ab885c";c.fillRect(0,0,w,h);c.lineWidth=2.5;c.strokeStyle="#d6b988";
    for(let x=-40;x<w+40;x+=8.5){c.beginPath();c.moveTo(x,0);c.lineTo(x+24,h);c.stroke()}
  });
  const o=part(g,geo,ink);o.frustumCulled=false;
  const axis=vec(0,1,0),p=vec(0,0,0),a=vec(0,0,0),b=vec(0,0,0),dir=vec(0,0,0),ort=vec(0,0,0);
  return (start,end,loose,t,phase)=>{
    const gap=start.distanceTo(end);
    if(gap<.07){o.visible=false;return}o.visible=true;
    // A catenary-like sag, with a continuously softening land end during release.
    const sag=Math.min(.48,.16+gap*.08)+loose*.12,shim=.015+.018*Math.sin(t*1.05+phase);
    const point=(u,target)=>target.copy(start).lerp(end,u).addScaledVector(axis,-4*u*(1-u)*sag).addScaledVector(ort,Math.sin(Math.PI*u)*shim);
    ort.copy(end).sub(start).cross(axis).normalize();
    for(let i=0;i<=seg;i++){
      const u=i/seg;point(u,p);point(clamp(u+.018),a);point(clamp(u-.018),b);
      dir.copy(a).sub(b).normalize();a.crossVectors(dir,axis).normalize();b.crossVectors(dir,a).normalize();
      for(let j=0;j<=rad;j++){
        let theta=TAU*j/rad,off=(i*(rad+1)+j)*3,cs=.019*Math.cos(theta),sn=.019*Math.sin(theta);
        positions[off]=p.x+cs*a.x+sn*b.x;positions[off+1]=p.y+cs*a.y+sn*b.y;positions[off+2]=p.z+cs*a.z+sn*b.z;
      }
    }
    geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingSphere();
  };
}
function shoreTurns(g,dock,heading){
  const [x,y,z]=dock,pts=[];
  for(let k=0;k<54;k++){
    const a=heading+k*TAU/25,r=.116+.008*k/53;pts.push([x+Math.cos(a)*r,y-.014+.041*k/53,z+Math.sin(a)*r]);
  }
  line(g,pts,.016,colors.rope,true);
}
// A clear bead holds a tiny sun glint and a cool, thin rim; its centre remains transparent.
const moist=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:`
  varying vec3 nEye;varying vec3 viewDir;
  void main(){vec4 p=modelViewMatrix*vec4(position,1.0);nEye=normalize(normalMatrix*normal);viewDir=-p.xyz;gl_Position=projectionMatrix*p;}
`,fragmentShader:`
  varying vec3 nEye;varying vec3 viewDir;
  void main(){
    vec3 n=normalize(nEye),v=normalize(viewDir);
    float rim=pow(1.0-abs(dot(n,v)),2.2);
    float glint=pow(max(0.0,dot(n,normalize(vec3(-.39,.67,.56)))),25.0);
    vec3 ink=mix(vec3(.40,.65,.63),vec3(1.,.96,.74),glint);
    gl_FragColor=vec4(ink,.048+.34*rim+.78*glint);
    #include <colorspace_fragment>
  }
`});
function cabinLight(g,info,seed){
  const under=group(g);
  const m=new THREE.MeshBasicMaterial({color:0xfdf4bc,transparent:true,opacity:.14,depthWrite:false,side:THREE.DoubleSide});
  for(let k=0;k<5;k++){
    let x=info.rx-.45+k*.19,z=-.31+.13*(k%3),y=info.top-.167-.0004*k;
    panel(under,[[x,y,z],[x+.162,y,z+.06],[x+.227,y,z+.055],[x+.081,y,z-.001]],m);
  }
  const light=printTexture(128,128,(c,w,h)=>{
    const d=c.createLinearGradient(0,0,w,0);d.addColorStop(0,"rgba(255,241,173,0)");d.addColorStop(.27,"rgba(255,234,157,.50)");d.addColorStop(.68,"rgba(255,246,185,.34)");d.addColorStop(1,"rgba(255,248,184,0)");c.fillStyle=d;c.fillRect(0,0,w,h);
  },{transparent:true,depthWrite:false,opacity:.13,emissive:0xe2b87b,emissiveIntensity:.10});
  const beam=panel(g,[[info.x0+.13,.551,info.w*.57],[info.x0+.81,.551,info.w*.49],[info.x1-.24,info.top-.231,-info.w*.92],[info.x1-.65,info.top-.244,-info.w*.87]],light);
  beam.castShadow=false;
  return (t,cloud)=>{under.position.x=.07*Math.sin(t*.83+seed);under.position.z=.12*Math.sin(t*.53+seed);m.opacity=(.12+.058*Math.sin(t*1.39+seed))*(1-cloud*.67);light.opacity=(.145+.021*Math.sin(t*.25))*(1-cloud*.73)};
}
function buildBoat(scene,def,idx){
  const root=group(scene,...[def.dock[0],0,def.dock[1]]);root.rotation.y=def.angle;
  root.name=def.name;const stat=group(root),rotors=group(root),fenders=group(root),div={rotors,fenders};
  const L=def.length,W=def.width;
  hull(stat,L,W,def);guardrail(stat,L,W,true);
  if(def.kind!=="cutter")guardrail(stat,L,W,false);
  let lightUpdate=()=>{};
  if(def.kind==="skiff"){
    skiffDeck(stat,L,W);
    const ringX=-.98,rz=-W*.474;
    rod(stat,[ringX,.593,rz+.028],[ringX,1.055,rz+.028],.020,colors.metal);
    rod(stat,[ringX-.096,1.025,rz+.022],[ringX+.096,1.025,rz+.022],.015,colors.metal);
    bandedRing(stat,ringX,.908,rz-.017,.128,Math.PI);
    line(stat,[[ringX-.049,.997,rz-.07],[ringX-.045,1.064,rz+.006],[ringX+.051,1.044,rz+.013],[ringX+.047,1.005,rz-.067]],.009,colors.rope);
  }
  else{
    const isCutter=def.kind==="cutter",info=cabin(stat,isCutter,def);
    roofHardware(stat,def,isCutter,info,div);anchorGear(stat,L,W);
    if(isCutter){
      makeWorkDeck(stat,L,W);
      bandedRing(stat,info.x0+.31,1.04,-info.w-.05,.142,Math.PI);
      bandedRing(stat,info.x1-.38,.813,info.w+.05,.115,0);
    }else{
      makeCharterDeck(stat,L,W);
      bandedRing(stat,info.x1-.36,.80,info.w+.046,.123);
      bandedRing(stat,-1.585,.673,-W*.435,.134,Math.PI);
    }
    lightUpdate=cabinLight(root,info,idx);
    // Lens-level rivulets clinging to the bright edge of the wheelhouse roof.
    for(const [k,off] of [0,.046,.192,.471,.534,.80,1.095,1.142,1.345].entries()){
      const r=.006+.007*((k*3)%7)/6;
      oval(stat,info.rx-.66+off,info.top-.074-r*(1+k%3*.39),info.w+.107,r,r*(1.18+(k%3)*.43),r,moist);
    }
  }
  addFenders(stat,L,W,def,div);fuse(stat);fuse(fenders);
  const drops=[];
  for(let k=0;k<3;k++){
    const o=oval(root,0,0,0,.012,.025,.012,moist);const s=.21+.257*k;
    const b=skin(L,W,s,1,k%2===0?1:-1);drops.push([o,b,k*.957+idx*.63]);
  }
  const pierSide=idx===0?1:idx===1?1:-1;
  const ropes=[.16,.85].map((s,i)=>{
    const deck=skin(L,W,s,1,pierSide),home=vec(deck[0],deck[1]+.075,deck[2]*.894);
    const base=group(root);bollard(base,home.x,home.y-.071,home.z);fuse(base);
    const anchor=moorings[idx][i],land=vec(...anchor),loop=group(scene);
    shoreTurns(loop,anchor,Math.atan2(def.dock[1]-anchor[2],def.dock[0]-anchor[0]));fuse(loop);
    return {home,land,rope:makeRope(scene),loop};
  });
  const p=vec(0,0,0),q=vec(0,0,0),traj=vec(0,0,0);
  return (t,state)=>{
    const sailing=idx===2,pr=sailing?progress(t):0,phase=idx*2.27;
    if(pr){location(t,traj);const dir=voyageCurve.getTangentAt(pr);root.rotation.y=Math.atan2(-dir.z,dir.x);root.position.x=traj.x;root.position.z=traj.z}
    else{root.rotation.y=def.angle;root.position.x=def.dock[0];root.position.z=def.dock[1]}
    const x=root.position.x,z=root.position.z;
    const wind=state?.wind?.(x,z)||0,wake=pr?0:(state?.wake?.(x,z)??fleetWake(t,x,z));
    const noise=Math.sin(t*.76+phase)*.62+Math.sin(t*1.69+phase*1.4)*.38;
    root.position.y=noise*.029+Math.sin(t*1.64+phase)*wake*.054;
    root.rotation.x=(.011+.017*wake+.006*wind)*Math.sin(t*.92+phase);
    root.rotation.z=(.009+.016*wake)*Math.sin(t*1.11+phase)+.016*Math.sin(pr*Math.PI);
    if(div.radar)div.radar.rotation.y=t*.69+.23;
    if(div.flag){div.flag.rotation.y=.11*Math.sin(t*1.73)+.16*wind;div.flag.rotation.x=.07*Math.sin(t*2.02)}
    fenders.rotation.x=.005*Math.sin(t*1.28+phase)+.014*wake;
    lightUpdate(t,state?.cloud?.(x,z)||0);
    const rel=sailing?departureRelease(t):0;
    for(let i=0;i<ropes.length;i++){
      const {home,land,rope,loop}=ropes[i];root.localToWorld(p.copy(home));
      q.copy(land);if(rel)q.lerp(p,rel);
      rope(p,q,rel,t,idx+.24*i);loop.visible=rel<.77;
    }
    for(const [o,b,delay] of drops){
      const u=((t*.61+delay)%3.1);o.visible=u>=0&&u<.55;
      if(o.visible){o.position.set(b[0]+u*.06,b[1]-.012-2.65*u*u,b[2]);o.scale.set(.011,.017+u*.019,.011)}
    }
  }
}
function wakeStrips(scene){
  const groupWake=group(scene);groupWake.name='Churned wake of the Shiomaru';
  const stations=60,life=7.2;
  const ribbons=[];
  for(const side of [-1,1])for(let strip=0;strip<2;strip++){
    const pts=new Float32Array(stations*6),uv=[],ix=[];
    for(let i=0;i<stations;i++){
      const v=i/(stations-1);uv.push(0,v,1,v);
      if(i<stations-1){const k=2*i;ix.push(k,k+1,k+2,k+2,k+1,k+3)}
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(pts,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(ix);
    const uniforms={clock:{value:0},power:{value:0},salt:{value:side*3.49+strip*8.27},mist:{value:strip}};
    const m=new THREE.ShaderMaterial({transparent:true,side:THREE.DoubleSide,depthWrite:false,uniforms,
      vertexShader:`varying vec2 U;void main(){U=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 U;uniform float clock,power,salt,mist;
      float hash(float a){return fract(sin(a*126.13+salt*45.13)*43758.5);}
      float noise1(float x){float i=floor(x),f=fract(x);return mix(hash(i),hash(i+1.),f*f*(3.-2.*f));}
      void main(){
        float n=noise1(U.y*33.+clock*.9),w=.20+.20*noise1(U.y*13.-clock*.47);
        float center=.5+.13*(n-.5);
        float edge=1.-smoothstep(w*.60,w,abs(U.x-center));
        float n2=noise1(U.y*57.+clock*1.03+.7*U.x);
        float breaks=smoothstep(.23,.49,n*.75+n2*.25+(.42-U.y)*.55);
        float end=(1.-smoothstep(.53,1.,U.y))*(.68+.24*sin(3.14159*U.y));
        float a=power*edge*breaks*end*mix(.93,.64,mist);
        if(a<.008)discard;
        vec3 c=mix(vec3(.91,.965,.872),vec3(.60,.859,.803),mist*.80+(1.-n)*.10);
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`});
    const o=part(groupWake,geo,m);o.frustumCulled=false;o.castShadow=false;o.receiveShadow=false;o.renderOrder=6;
    ribbons.push({side,strip,geo,pts,uniforms});
  }
  // A short cloud of aerated green below the brighter, broken crest lines.
  const frothCount=42,fp=new Float32Array(frothCount*6),fu=[],fi=[];
  for(let i=0;i<frothCount;i++){let u=i/(frothCount-1);fu.push(0,u,1,u);if(i<frothCount-1){let k=i*2;fi.push(k,k+1,k+2,k+2,k+1,k+3)}}
  const frothGeo=new THREE.BufferGeometry();frothGeo.setAttribute('position',new THREE.BufferAttribute(fp,3).setUsage(THREE.DynamicDrawUsage));frothGeo.setAttribute('uv',new THREE.Float32BufferAttribute(fu,2));frothGeo.setIndex(fi);
  const waterTime={value:0},waterPower={value:0};
  const churn=part(groupWake,frothGeo,new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{clock:waterTime,power:waterPower},
    vertexShader:`varying vec2 U;void main(){U=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 U;uniform float clock,power;
    float h(vec2 p){return fract(sin(dot(p,vec2(79.31,113.17)))*43851.3);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    void main(){
      float n=noise(vec2(U.x*7.1+sin(U.y*14.+clock)*.3,U.y*17.5+clock*.47));
      float n2=noise(vec2(U.x*16.+clock*.14,U.y*48.-clock*.78));
      float radius=abs(U.x*2.-1.);
      float margin=1.-smoothstep(.53+.21*n,.83+.18*n,radius);
      float f=margin*(1.-smoothstep(.04,1.,U.y))*(.45+.55*n);
      float bubbles=smoothstep(.52,.66,.62*n+.38*n2);
      float a=(.25+.57*bubbles)*f*power;
      if(a<.008)discard;
      gl_FragColor=vec4(mix(vec3(.47,.83,.77),vec3(.94,.967,.856),bubbles),a);
      #include <colorspace_fragment>
    }`}));
  churn.renderOrder=5;churn.castShadow=false;churn.receiveShadow=false;churn.frustumCulled=false;
  // Tapered brush marks of foam ride inside the wake.
  const count=140,rand=seeded(65293),foam=new Float32Array(count*4*3),col=new Float32Array(count*4*3),index=[],seeds=[];
  for(let i=0;i<count;i++){
    const k=4*i;index.push(k,k+1,k+2,k,k+2,k+3);
    seeds.push({time:rand(),spread:(rand()*2-1),scale:.46+.92*rand(),r:rand()*.9,channel:i%5===0?1:0});
  }
  const fog=new THREE.BufferGeometry();
  fog.setAttribute('position',new THREE.BufferAttribute(foam,3).setUsage(THREE.DynamicDrawUsage));
  fog.setAttribute('color',new THREE.BufferAttribute(col,3).setUsage(THREE.DynamicDrawUsage));fog.setIndex(index);
  const flakes=part(groupWake,fog,new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:.85,depthWrite:false,side:THREE.DoubleSide}));
  flakes.frustumCulled=false;flakes.castShadow=false;flakes.receiveShadow=false;flakes.renderOrder=6;
  const pos=vec(0,0,0),tan=vec(0,0,0);
  const sample=(t,age)=>{
    const f=progress(t-age);location(t-age,pos);
    if(f)voyageCurve.getTangentAt(f,tan);else tan.set(1,0,0);
    // Sample the transom's own curved track as it comes past each point in the water.
    const behind=2.30;pos.addScaledVector(tan,-behind);
  };
  return t=>{
    const pr=progress(t),power=ease(pr/.047)*ease((1-pr)/.066);groupWake.visible=power>.004;
    if(!groupWake.visible)return;
    for(const {side,strip,geo,pts,uniforms} of ribbons){
      uniforms.clock.value=t;uniforms.power.value=power;
      for(let i=0;i<stations;i++){
        const f=i/(stations-1);sample(t,f*life);
        const wiggle=(.014+.077*f)*Math.sin(t*1.43+f*30.7+side)+.042*f*Math.sin(t*.83+f*63.2);
        const center=side*(.31+Math.pow(f,.85)*1.76+strip*(.062+.13*f)+wiggle)*power;
        const half=(strip?.125:.155)*(1-f*.65)*(.85+.25*Math.sin(f*34-t*1.4));
        for(let j=0;j<2;j++){
          const o=i*6+j*3,n=center+(j?half:-half);
          pts[o]=pos.x-tan.z*n;pts[o+1]=.062+strip*.002+.004*Math.sin(t*2+f*20);pts[o+2]=pos.z+tan.x*n;
        }
      }geo.attributes.position.needsUpdate=true;
    }
    waterTime.value=t;waterPower.value=power;
    for(let i=0;i<frothCount;i++){
      const f=i/(frothCount-1);sample(t,f*4.37);
      const half=(.31+.52*Math.sin(f*2.43)+.11*f)*(1+.08*Math.sin(f*33-t*1.4));
      for(let j=0;j<2;j++){
        const o=i*6+j*3,reach=(j?half:-half)*power+.049*Math.sin(f*26+t);
        fp[o]=pos.x-tan.z*reach;fp[o+1]=.060;fp[o+2]=pos.z+tan.x*reach;
      }
    }frothGeo.attributes.position.needsUpdate=true;
    for(let i=0;i<count;i++){
      const q=seeds[i],f=(q.time+t/life)%1,age=life*f;
      sample(t,age);
      const rim=q.channel?Math.sign(q.spread)*(.25+1.67*Math.pow(f,.76)):0;
      const reach=(rim+q.spread*(q.channel?.24:.28+.93*f)+.082*f*Math.sin(t*.7+q.time*27))*power;
      const fade=ease(f/.055)*ease((1-f)/.30)*power;
      const len=(.065+.130*q.scale)*(1+f*.50)*fade;
      const half=(.034+.038*q.r)*(1-f*.61)*fade;
      const xx=pos.x-tan.z*reach,zz=pos.z+tan.x*reach;
      const vert=[[-len*.73,0],[-len*.04,half],[len*.87,half*.16],[len*.21,-half*.65]];
      for(let j=0;j<4;j++){const k=(i*4+j)*3;
        foam[k]=xx+tan.x*vert[j][0]-tan.z*vert[j][1];foam[k+1]=.068+.004*Math.sin(t+q.time*35);foam[k+2]=zz+tan.z*vert[j][0]+tan.x*vert[j][1];
        col[k]=.70+q.r*.22;col[k+1]=.89+q.r*.08;col[k+2]=.79+q.r*.09;
      }
    }
    fog.attributes.position.needsUpdate=true;fog.attributes.color.needsUpdate=true;
  };
}
function distantBoat(scene){
  const o=group(scene),g=group(o);o.name='外港の千鳥丸';
  const d={kind:'cutter',name:'千 鳥 丸',license:'KG3 • 0219',number:4,length:4.17,width:1.48,
    accentHex:'#536d8b',edge:0xb28168,frame:0x5b7484,roof:0xb9cbc3,inner:0xc8d7cc,deck:0xafbfb2};
  hull(g,d.length,d.width,d);guardrail(g,d.length,d.width,true);anchorGear(g,d.length,d.width);
  const house=group(g,-.52,0,0),c=cabin(house,true,d);
  const blueGlass=new THREE.MeshPhysicalMaterial({color:0x769fad,roughness:.21,transparent:true,opacity:.35,side:THREE.DoubleSide,depthWrite:false});
  house.traverse(k=>{if(k.isMesh&&k.material===windowMaterial)k.material=blueGlass});
  // An aft wheelhouse and working bow give the channel boat its own profile.
  const roof=c.top;
  for(const sg of [-1,1])navLight(house,c.rx-.26,roof+.012,sg*(c.w-.009),sg>0?0xa8614e:0x6b968c);
  const mastX=-.71;
  rod(g,[mastX,roof,0],[mastX-.05,roof+.70,0],.034,0xccaf80,.018);
  rod(g,[mastX-.02,roof+.49,-.18],[mastX-.02,roof+.49,.18],.022,0xd9cfad);
  for(const sg of [-1,1])line(g,[[mastX-.05,roof+.63,0],[mastX-.42,roof-.005,sg*.43]],.008,colors.ink);
  panel(g,[[mastX-.044,roof+.63,0],[mastX-.36,roof+.56,0],[mastX-.25,roof+.44,.02],[mastX-.04,roof+.48,0]],0xbc6b50);
  cylinder(g,-.05,roof+.053,.08,.102,.127,.106,colors.cream);
  oval(g,-.045,roof+.115,.08,.102,.061,.102,colors.cream);
  rod(g,[.11,roof,-.37],[.22,roof+.79,-.39],.013,colors.ink,.005);
  // Cold boxes on the forward deck, a stern cowl and salt-darkened fenders.
  crate(g,.91,.465,-.02,.49,.36,0x698e99);
  box(g,-1.36,.587,0,.52,.245,.60,colors.cream);
  moldedLid(g,-1.36,.713,0,.52,.59,.044,.041,0x8aa6a5);
  cylinder(g,-1.67,.718,-.48,.047,.057,.33,colors.darkteal);
  oval(g,-1.673,.892,-.48,.069,.046,.062,colors.metal);
  bandedRing(g,-.47,1.10,.655,.137);
  for(const sg of [-1,1])for(const f of [.19,.66]){
    const p=skin(d.length,d.width,f,1,sg);
    line(g,[[p[0],p[1]+.007,p[2]*.95],[p[0],p[1]-.145,p[2]+.025*sg]],.011,colors.rope);
    fender(g,p[0],p[1]-.235,p[2]+.028*sg,.102,sg,.16);
  }
  fuse(g);o.scale.setScalar(.350);
  return t=>{
    const a=t*.092+1.08;
    o.position.set(12.13+.22*Math.cos(a),.009+Math.sin(t*1.3)*.008,-7.12+2.26*Math.sin(a));
    o.rotation.y=Math.atan2(-2.26*Math.cos(a),-.22*Math.sin(a));
    o.rotation.z=.018*Math.sin(t*.92);o.rotation.x=.026*Math.sin(t*.77);
  };
}
export function buildFleet({scene}){
  makePaperwork();const updateBoats=boats.map((b,i)=>buildBoat(scene,b,i));
  const updateWake=wakeStrips(scene),updateFar=distantBoat(scene);
  return (t,state={})=>{for(const fn of updateBoats)fn(t,state);updateWake(t);updateFar(t)};
}

