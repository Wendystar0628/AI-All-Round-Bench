import {icedCatch} from './submerged.js';
import {wetUniforms,wetReflectionGLSL} from './wetQuay.js';
import { createTabby } from './fauna.js';
import * as THREE from './three.module.js';

const PI = Math.PI;
const TAU = PI * 2;
const floorY = 1.25;
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const mix = THREE.MathUtils.lerp;
const clamp = (a,lo=0,hi=1) => Math.min(hi, Math.max(lo,a));
const smooth = v => {v=clamp(v);return v*v*(3-2*v);};
const materials = new Map();
const cube = new THREE.BoxGeometry(1,1,1);
const sphere = new THREE.SphereGeometry(1,16,12);
const unitRing = new Map();
const standard = {rust:'#92543b', rustHi:'#c8895e', iron:'#364b48', ink:'#263a39', brass:'#ccaa62', milk:'#f8e9ca', mint:'#98c7b6', rope:'#b78d5f', ropeLight:'#dfbd82'};
function mat(col, opt) {
  if (typeof col !== 'string' && typeof col !== 'number') return col;
  if (opt) return new THREE.MeshStandardMaterial({color:col, roughness:.7, ...opt});
  if (!materials.has(col)) materials.set(col,new THREE.MeshStandardMaterial({color:col,roughness:.82,side:THREE.DoubleSide}));
  return materials.get(col);
}
function group(parent,x=0,y=0,z=0) {
  const g = new THREE.Group(); g.position.set(x,y,z); parent.add(g);return g;
}
function mesh(p,geo,m,x=0,y=0,z=0){
  const o = new THREE.Mesh(geo,mat(m));o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o;
}
function box(p,x,y,z,w,h,d,m){const o=mesh(p,cube,m,x,y,z);o.scale.set(w,h,d);return o;}
function ball(p,x,y,z,w,h,d,m){const o=mesh(p,sphere,m,x,y,z);o.scale.set(w,h,d);return o;}
function cyl(p,x,y,z,rTop,rBot,h,m,n=14,open=false){
  return mesh(p,new THREE.CylinderGeometry(rTop,rBot,h,n,1,open),m,x,y,z);
}
function rod(p,a,b,r,m,n=8,r2=r){
  a=Array.isArray(a)?V(...a):a;b=Array.isArray(b)?V(...b):b;
  const delta=b.clone().sub(a),mid=a.clone().lerp(b,.5);
  const o=cyl(p,mid.x,mid.y,mid.z,r2,r,delta.length(),m,n);
  o.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize());return o;
}
const fibreColours=new Set(['#af8259','#b9865d','#655e47','#b58d5d','#ae9371','#b78d5f','#aa9672']);
const ropeVariants=new Map();
let weave;
function ropeFinish(tint,length){
  if(!weave){
    weave=canvasTex(96,64,(c,w,h)=>{
      const px=c.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const a=x/w*TAU-y/h*TAU*3,s=Math.cos(a),fine=Math.cos(a*6+.4*Math.sin(y/h*TAU*4)),v=220+16*s+8*fine-18*Math.pow(Math.max(0,-s),4),k=(y*w+x)*4;
        px.data[k]=v+2;px.data[k+1]=v+1;px.data[k+2]=v;px.data[k+3]=255;
      }c.putImageData(px,0,0);
    });
  }
  const repeat=Math.max(2,Math.min(160,Math.round(length/.119))),key=tint+repeat;
  if(!ropeVariants.has(key)){
    const map=weave.clone();map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(repeat,1);map.needsUpdate=true;
    ropeVariants.set(key,mat(tint,{map,roughness:.93}));
  }
  return ropeVariants.get(key);
}
function wornPaint(base,oxide,density=.075){
  const paint=canvasTex(256,128,(c,w,h)=>{
    c.fillStyle=base;c.fillRect(0,0,w,h);
    for(let k=0;k<Math.ceil(77*density*10);k++){
      const x=random()*w,y=random()*h,sz=.65+Math.pow(random(),4)*11;
      c.fillStyle=k%4===0?'#b1926a':k%4===1?'#947354':oxide;c.beginPath();
      for(let j=0;j<8;j++){const a=j/8*TAU,rr=sz*(.35+random()*.75);const xx=x+rr*Math.cos(a),yy=y+rr*Math.sin(a)*.44;if(j)c.lineTo(xx,yy);else c.moveTo(xx,yy);}c.closePath();c.fill();
      if(sz>5){c.fillStyle='rgba(122,75,45,.21)';c.fillRect(x,y,sz*.34,sz*(.4+random()));}
    }patina(c,w,h,440,'rgba(230,207,164,.16)');
  });
  return mat('#ffffff',{map:paint,roughness:.85});
}
function path(p,pts,r,m,steps=18,radial=6,closed=false){
  const pts3=pts.map(v=>Array.isArray(v)?V(...v):v);
  const c=new THREE.CatmullRomCurve3(pts3,closed,'centripetal');
  return mesh(p,new THREE.TubeGeometry(c,steps,r,radial,closed),fibreColours.has(m)?ropeFinish(m,c.getLength()):m);
}
function ring(p,x,y,z,rr,thick,m,axis='z',arc=TAU){
  const key=[rr,thick,arc].join(':');
  if(!unitRing.has(key))unitRing.set(key,new THREE.TorusGeometry(rr,thick,7,Math.max(12,Math.round(34*arc/TAU)),arc));
  const tor=mesh(p,unitRing.get(key),m,x,y,z);if(axis==='y')tor.rotation.x=PI/2;if(axis==='x')tor.rotation.y=PI/2;return tor;
}
function triMesh(p,vertices,indices,m,uvs){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices.flat(),3));
  if(uvs)g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs.flat(),2));
  g.setIndex(indices.flat());g.computeVertexNormals();return mesh(p,g,m);
}
function canvasTex(w,h,draw){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;return map;
}
function plaque(p,x,y,z,w,h,texture,angle=0, opts={}){
  const m=new THREE.MeshStandardMaterial({map:texture,roughness:.72,side:THREE.FrontSide,...opts});
  const o=mesh(p,new THREE.PlaneGeometry(w,h),m,x,y,z);o.rotation.y=angle;return o;
}
let seed=4927;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
function patina(c,w,h,n,col){
  c.fillStyle=col;for(let i=0;i<n;i++){const x=random()*w,y=random()*h;c.fillRect(x,y,1+random()*4,1+random()*1.5);}
}
function text2(c,txt,x,y,px,colour,weight='700',family='"Yu Gothic","Microsoft YaHei",sans-serif',align='left'){
  c.fillStyle=colour;c.font=weight+' '+px+'px '+family;c.textAlign=align;c.textBaseline='middle';c.fillText(txt,x,y);c.textAlign='left';
}
function roundedBox(p,x,y,z,w,h,d,rad,m,bevel=.012) {
  const s=new THREE.Shape(),a=w/2,b=d/2,r=Math.min(rad,a,b);
  s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
  const g=new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:4});g.rotateX(-PI/2);return mesh(p,g,m,x,y-h/2,z);
}
function fishMark(c,x,y,size,col){
  c.save();c.translate(x,y);c.scale(size,size);c.fillStyle=col;c.beginPath();c.moveTo(-.8,0);c.quadraticCurveTo(-.35,-.58,.48,-.18);c.lineTo(.94,-.48);c.lineTo(.9,.38);c.lineTo(.44,.13);c.quadraticCurveTo(-.31,.58,-.8,0);c.fill();
  c.fillStyle='#eadcba';c.beginPath();c.arc(-.45,-.045,.055,0,TAU);c.fill();c.restore();
}
function bakeOpaque(root){
  root.updateWorldMatrix(true,true);const inv=new THREE.Matrix4().copy(root.matrixWorld).invert(),batches=new Map(),remove=[];
  root.traverse(o=>{
    if(!o.isMesh||Array.isArray(o.material)||o.material.transparent||o.isInstancedMesh)return;
    const mt=o.material;
    const tintOnly=!mt.map && mt.type==='MeshStandardMaterial' && mt.emissive.getHex()===0;
    const key=tintOnly?'v|'+mt.side+'|'+Math.round(mt.roughness*4):mt.uuid;
    if(!batches.has(key)){
      let m=mt;
      if(tintOnly){m=mt.clone();m.vertexColors=true;m.color.set(0xffffff);}
      batches.set(key,{m,tintOnly,pos:[],norm:[],col:[],uv:[],idx:[]});
    }
    const b=batches.get(key),offset=b.pos.length/3,geom=o.geometry.clone();
    geom.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld));
    const pos=geom.getAttribute('position'),nor=geom.getAttribute('normal'),uv=geom.getAttribute('uv');
    for(let j=0;j<pos.count;j++){
      b.pos.push(pos.getX(j),pos.getY(j),pos.getZ(j));b.norm.push(nor.getX(j),nor.getY(j),nor.getZ(j));
      if(tintOnly)b.col.push(mt.color.r,mt.color.g,mt.color.b);
      else b.uv.push(uv?uv.getX(j):0,uv?uv.getY(j):0);
    }
    if(geom.index){for(let j=0;j<geom.index.count;j++)b.idx.push(offset+geom.index.getX(j));}
    else for(let j=0;j<pos.count;j++)b.idx.push(offset+j);
    geom.dispose();remove.push(o);
  });
  remove.forEach(o=>o.removeFromParent());
  for(const b of batches.values()){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.norm,3));
    if(b.col.length)g.setAttribute('color',new THREE.Float32BufferAttribute(b.col,3));
    if(b.uv.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));
    g.setIndex(b.idx);mesh(root,g,b.m);
  }
}

function portSign(p){
  const g=group(p,-10.46,floorY,6.52);g.rotation.y=.48;
  const steel='#526b62';
  for(const x of [-.81,.81]){
    cyl(g,x,.79,-.055,.04,.047,1.59,steel,9);
    box(g,x,.05,-.055,.2,.1,.22,'#a4a69a');
    box(g,x,1.43,-.06,.105,.09,.18,standard.rust);
  }
  roundedBox(g,0,1.63,0,2.17,.80,.10,.04,steel,.018);
  const sign=canvasTex(960,350,(c,w,h)=>{
    c.fillStyle='#3e7470';c.fillRect(0,0,w,h);
    c.strokeStyle='#ced8bf';c.lineWidth=4;c.strokeRect(12,11,w-24,h-22);
    c.fillStyle='#e9d6a8';c.fillRect(52,48,94,94);fishMark(c,99,93,42,'#406e63');
    text2(c,'汐待漁港',506,111,127,'#f5ebce','800','"Yu Mincho","MS Mincho","Songti SC",serif','center');
    text2(c,'S H I O M A C H I    F I S H I N G    P O R T',483,229,27,'#cde1d1','600','Arial,sans-serif','center');
    c.fillStyle='#abc5b4';c.fillRect(90,268,780,2);
    text2(c,'汐待町 漁業協同組合',482,304,23,'#d2dbc9','500',undefined,'center');
    patina(c,w,h,1500,'rgba(231,214,173,.20)');patina(c,w,h,580,'rgba(37,73,69,.32)');
  });
  plaque(g,0,1.64,.082,2.11,.75,sign);
  for(const x of [-.98,.98])for(const y of [1.32,1.94])ball(g,x,y,.093,.018,.018,.008,'#9d9d80');
  const warning=canvasTex(600,128,(c,w,h)=>{
    c.fillStyle='#e5ce91';c.fillRect(0,0,w,h);c.strokeStyle='#877d62';c.lineWidth=3;c.strokeRect(6,5,w-12,h-10);
    c.fillStyle='#af5840';c.beginPath();c.moveTo(47,16);c.lineTo(74,69);c.lineTo(20,69);c.closePath();c.fill();
    text2(c,'!',47,52,37,'#fff0cc','900','Arial','center');
    text2(c,'転落注意',91,53,47,'#6c5642');
    text2(c,'注意落水',410,54,31,'#795c43');
    text2(c,'ぬれた岸壁は滑ります',92,103,22,'#806e51');
    patina(c,w,h,560,'rgba(96,77,54,.16)');
  });
  box(g,0,.88,-.013,1.43,.31,.065,'#958b6b');plaque(g,0,.88,.023,1.41,.30,warning);
  return g;
}

function addLamp(p,x,z,turn,h=3.66){
  const g=group(p,x,floorY,z);g.rotation.y=turn;
  roundedBox(g,0,.07,0,.40,.14,.40,.04,'#a3a390',.008);
  const iron='#526d67',sage='#70877a';
  cyl(g,0,.22,0,.13,.15,.22,iron);cyl(g,0,.44,0,.082,.113,.27,sage);
  cyl(g,0,h/2+.23,0,.050,.082,h-.51,iron,12);
  for(const a of [.57,h-.40])cyl(g,0,a,0,.083,.091,.052,'#b39e79');
  path(g,[[0,h-.29,0],[0,h-.03,0],[.12,h+.14,0],[.40,h+.20,0],[.65,h+.11,0],[.71,h-.04,0]],.049,iron,25,9);
  cyl(g,.71,h-.075,0,.073,.093,.13,sage);
  cyl(g,.71,h-.158,0,.085,.30,.098,iron,30);
  cyl(g,.71,h-.224,0,.305,.305,.033,'#b7ae87',32);
  ball(g,.71,h-.22,0,.16,.085,.16,'#f5e5b4');
  ring(g,.71,h-.258,0,.225,.018,iron,'y');
  for(const a of [0,TAU/3,2*TAU/3]){
    rod(g,[.71+Math.cos(a)*.23,h-.245,Math.sin(a)*.23],[.71+Math.cos(a)*.10,h-.315,Math.sin(a)*.10],.009,iron,5);
  }
  const band=canvasTex(192,96,(c,w,h)=>{c.fillStyle='#ddd8bd';c.fillRect(0,0,w,h);text2(c,'港 ０３',w/2,h/2,37,'#4e6861','700',undefined,'center');});plaque(g,0,1.34,.085,.18,.09,band);
  return {wire:[x,floorY+h-.35,z],lip:V(.71,h-.24,.24).applyAxisAngle(V(0,1,0),turn).add(V(x,floorY,z))};
}
function buntingWire(p,pts){
  path(p,pts,.011,'#445853',40,5);
}
function bollard(p,x,z,id,hanging){
  const o=group(p,x,floorY,z),iron=standard.iron;
  roundedBox(o,0,.035,0,.38,.07,.38,.035,'#60655a',.007);
  for(const dx of [-.13,.13])for(const dz of [-.13,.13])cyl(o,dx,.077,dz,.021,.023,.024,'#a69a79',6);
  cyl(o,0,.115,0,.112,.147,.12,iron);
  cyl(o,0,.238,0,.114,.10,.16,'#3c4b47');
  cyl(o,0,.34,0,.17,.14,.09,iron,18);
  cyl(o,0,.391,0,.132,.163,.028,'#58605a',18);
  if(hanging){
    const wrap=[];for(let i=0;i<=80;i++){const f=i/80,a=f*TAU*2.6;wrap.push([Math.cos(a)*.138,.17+f*.126,Math.sin(a)*.138]);}
    path(o,wrap,.026,'#af8259',94,6);
    const side=id===0?[.33,.06,.18]:[.11,.06,.33];
    const ed=id===0?[.46,-.35,.29]:[.19,-.35,.46];
    path(o,[wrap[wrap.length-1],side,ed,[ed[0]+.04,-.85,ed[2]+.03],[ed[0]+.13,-1.2,ed[2]+.11]],.026,'#b9865d',24);
    path(o,[[ed[0]+.13,-1.2,ed[2]+.11],[ed[0]+.18,-1.46,ed[2]+.18],[ed[0]+.27,-1.63,ed[2]+.33]],.027,'#655e47',12);
  }
}
function ropeCoil(p,x,y,z,rad,turns=4){
  const pts=[];for(let i=0;i<=turns*22;i++){const f=i/(turns*22),a=f*turns*TAU,r=rad*(.45+.58*f);pts.push([x+Math.cos(a)*r*1.19,y+.026+.005*Math.cos(2*a),z+Math.sin(a)*r]);}
  path(p,pts,.022,'#b58d5d',turns*28,5);const last=pts.at(-1);
  path(p,[last,[last[0]+.14,y+.028,last[2]-.09],[last[0]+.34,y+.026,last[2]+.17]],.022,'#b58d5d',9,5);
}


function rampY(x){
  if(x < -7.02) return 1.335+(-7.02-x)*.088;
  return 1.335-(x+7.02)*.67;
}
function stockWood(shade){
  const map=canvasTex(384,96,(c,w,h)=>{c.fillStyle=shade;c.fillRect(0,0,w,h);
    for(let j=0;j<176;j++){const x=random()*w,y=random()*h,len=6+random()*117;
      c.strokeStyle=j%3?'rgba(83,69,54,.18)':'rgba(225,198,156,.37)';c.lineWidth=.4+random()*1.25;c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+len*.22,y-1,x+len*.68,y+1.3,x+len,y+.4);c.stroke();}
    c.strokeStyle='rgba(88,71,57,.34)';c.lineWidth=1.35;c.beginPath();c.ellipse(w*.32,h*.62,17,5,-.08,0,TAU);c.stroke();
  });return mat('#ffffff',{map,roughness:.91,side:THREE.DoubleSide});
}
function slipway(p){
  const zs=[10.97,12.75],xs=[-12.2,-7.02,-5.18];
  for(let j=0;j<2;j++){
    const a=xs[j], b=xs[j+1],yA=rampY(a),yB=rampY(b),low=j===0?floorY:-.19;
    triMesh(p,[[a,yA,zs[0]],[b,yB,zs[0]],[b,yB,zs[1]],[a,yA,zs[1]],[a,low,zs[0]],[b,low,zs[0]],[b,low,zs[1]],[a,low,zs[1]]],
      [[0,2,1],[0,3,2],[0,1,5],[0,5,4],[2,3,7],[2,7,6],[3,0,4],[3,4,7],[1,2,6],[1,6,5]],j===0?'#a9ae9e':'#95a49a');
  }
  for(let i=0;i<15;i++){
    const x=-11.98+i*.47;const sleeper=box(p,x,rampY(x)+.016,11.86,.094,.041,1.55,i%3===0?'#918c6f':'#8e9381');
    sleeper.rotation.z=x<-7.02?-.088:-.59;
  }
  for(const z of [11.2,12.65]){
    for(let j=0;j<2;j++){
      const a=xs[j],b=xs[j+1];rod(p,[a,rampY(a)+.083,z],[b,rampY(b)+.083,z],.036,'#778270',8);
    }
  }
}
function dinghy(p){
  const g=group(p,-9.55,1.928,11.83);g.rotation.z=-.085;g.rotation.x=-.57;
  const N=35,rows=8;
  function surface(f,q,side){
    const x=(f-.5)*3.6+.32*Math.pow(q,1.55)*Math.pow(f,3)-.105*Math.pow(q,1.5)*Math.pow(1-f,4);
    const w=.67*(.80+.29*Math.sin(Math.PI*f*.98))*Math.pow(1-Math.pow(f,2.15),.68)+.018;
    const sheer=.035*Math.pow((f-.45)*2,2)-.115*Math.pow(f,5);
    const y=sheer+.65*(1-Math.pow(q,1.83))*(.91+.13*Math.sin(f*PI));
    return V(x,y,side*w*Math.pow(q,.82));
  }
  const stripes=['#aa794d','#bd9465','#b8895b','#ca9e6c','#cba676','#d4af7b','#c6b388','#8daaa0'];
  const planks=stripes.map((col,k)=>mat('#ffffff',{map:canvasTex(768,68,(c,w,h)=>{
    c.fillStyle=col;c.fillRect(0,0,w,h);
    for(let j=0;j<60;j++){const x=random()*w,y=random()*h,len=4+random()*90;c.strokeStyle=j%3===0?'rgba(245,213,158,.26)':'rgba(107,81,64,.22)';c.lineWidth=.4+random();c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+len*.3,y+1.4,x+len*.7,y-2.4,x+len,y+.5);c.stroke();}
    c.fillStyle='rgba(74,69,52,.29)';c.fillRect(0,h-3,w,2);
    c.fillStyle='rgba(249,221,166,.55)';c.fillRect(0,2,w,1);
    for(let j=1;j<9;j++){const x=j*w/9+(k%2?5:-4);c.fillStyle='#796c55';c.beginPath();c.arc(x,15,1.7,0,TAU);c.fill();c.beginPath();c.arc(x,51,1.7,0,TAU);c.fill();}
    if(k===6){text2(c,'汐  待',520,36,32,'#647b71','700','"Yu Mincho","MS Mincho",serif');}
  }),side:THREE.DoubleSide}));
  for(const side of [-1,1]){
    for(let j=0;j<rows;j++){
      const v=[],uv=[],ix=[];for(let i=0;i<=N;i++){
        const f=i/N;for(let k=0;k<=1;k++){const q=(j+k)/rows;const s=surface(f,q,side);v.push(s.toArray());uv.push([f,1-k]);}
        if(i<N){const n=i*2; ix.push(...(side===1?[[n,n+2,n+1],[n+1,n+2,n+3]]:[[n,n+1,n+2],[n+1,n+3,n+2]]));}
      }
      triMesh(g,v,ix,planks[j],uv);
    }
    const rim=[];for(let i=0;i<=N;i++)rim.push(surface(i/N,1,side));
    path(g,rim,.037,'#738f7c',N,7);
    for(const f of [.08,.30,.54,.76,.93]){const a=surface(f,.98,side);ball(g,a.x,a.y,a.z+side*.014,.025,.022,.012,'#a58b5c');}
  }
  const end=[];for(let j=0;j<=12;j++)end.push(surface(0,j/12,-1));for(let j=12;j>=0;j--)end.push(surface(0,j/12,1));const poly=end.map(v=>v.toArray());
  const indices=[];for(let j=1;j<poly.length-1;j++)indices.push([0,j,j+1]);triMesh(g,poly,indices,'#aa8965');
  const keel=[];for(let i=0;i<=N;i++){const k=surface(i/N,0,1);k.y+=.014;keel.push(k);}
  path(g,keel,.042,'#9d7c52',N,6);
  // Raked stem, inner tamarack ribs and thwarts also read from the open, propped-up side.
  const stem=[];for(let k=0;k<=14;k++){const v=surface(1,k/14,1);v.z=0;stem.push(v);}
  path(g,stem,.038,'#876d51',17,7);
  for(const f of [.105,.263,.43,.608,.79,.93]){
    const inward=[];for(let k=12;k>=0;k--){const v=surface(f,k/12,-1);v.z*=.88;v.y-=.056;inward.push(v);}
    for(let k=1;k<=12;k++){const v=surface(f,k/12,1);v.z*=.88;v.y-=.056;inward.push(v);}
    path(g,inward,.032,f>.8?'#9d8061':'#998267',26,7);
    for(const s of [-1,1]){const v=surface(f,.96,s);ball(g,v.x,v.y,v.z+s*.007,.018,.013,.010,'#847959');}
  }
  for(const f of [.198,.656]){
    const v=surface(f,.89,1);const brace=box(g,v.x,v.y-.043,0,.17,.052,v.z*1.88,'#aa8c68');brace.rotation.z=.018;
  }
  // A little split at the weathered sheer, between two copper repair nails.
  const scar=[];for(let j=0;j<=8;j++){const v=surface(.24+j*.012,.80+.008*Math.sin(j*2),1);v.z+=.002;scar.push(v);}
  path(g,scar,.003,'#a18a68',12,4);
  g.updateWorldMatrix(true,true);
  const localToPort=v=>v.clone().applyMatrix4(g.matrixWorld);
  for(const f of [.15,.43,.72]){
    const a=localToPort(surface(f,1,-1)),y=rampY(a.x);
    const h=Math.max(.039,a.y-y);const br=box(p,a.x,y+h*.5,a.z,.31,h,.31,'#9b8a68');br.rotation.z=-.088;
  }
  const stocks=[stockWood('#a19779'),stockWood('#a18b6e')],crib=localToPort(surface(.165,1,1)),bedY=rampY(crib.x),dh=(crib.y-bedY-.023)/4;
  for(let k=0;k<4;k++){
    const cross=k%2===0,yy=bedY+dh*(k+.5);
    for(const s of [-1,1]){const log=box(p,crib.x+(cross?0:s*.107),yy,crib.z+(cross?s*.107:0),cross?.44:.113,dh,cross?.113:.42,stocks[k%2]);log.rotation.y=.07;log.rotation.z=-.077;}
  }
  const nose=localToPort(surface(.876,1,1)),yf=rampY(nose.x),tire=ring(p,nose.x,yf+.11,nose.z-.07,.185,.074,'#657166','y');
  tire.scale.z=1.4;tire.rotation.z=-.1;
  const wedgeBase=yf+.18,high=nose.y-wedgeBase;
  const wdg=triMesh(p,[[nose.x-.23,wedgeBase,nose.z-.16],[nose.x+.20,wedgeBase,nose.z-.16],[nose.x+.20,wedgeBase,nose.z+.16],[nose.x-.23,wedgeBase,nose.z+.16],
    [nose.x+.11,wedgeBase+high,nose.z-.16],[nose.x+.11,wedgeBase+high,nose.z+.16]],[[0,2,1],[0,3,2],[0,1,4],[3,5,2],[1,2,5],[1,5,4],[0,4,5],[0,5,3]],stocks[1]);
  const wg=wdg.geometry.toNonIndexed(),wp=wg.getAttribute('position'),uv=[];
  for(let k=0;k<wp.count;k++){uv.push((wp.getX(k)-nose.x)*2+.5,(wp.getY(k)-wedgeBase+wp.getZ(k)-nose.z)*2+.4);}
  wg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));wg.computeVertexNormals();wdg.geometry.dispose();wdg.geometry=wg;
  const bow=localToPort(surface(.98,.85,1));ring(p,bow.x,bow.y-.025,bow.z+.024,.046,.011,'#887757');
  path(p,[[bow.x,bow.y-.065,bow.z+.024],[bow.x+.13,bow.y-.27,bow.z+.035],[bow.x+.25,rampY(bow.x+.25)+.058,bow.z+.075],[bow.x+.56,rampY(bow.x+.56)+.051,bow.z+.034]],.016,'#b58d5d',14,5);
}
function buildCat(parent){
  const cat=createTabby(parent),g=cat.root;
  const home=V(-9.36,0,12.30);g.rotation.y=.42;
  function route(cycle){
    const b=Math.sin(cycle*4.41);
    return new THREE.CatmullRomCurve3([home,V(-8.52,0,12.25),V(-8.1+.2*b,0,11.12),V(-8.53+.15*b,0,10.47),V(-9.29+.55*b,0,9.64),V(-9.53+.7*b,0,8.83+b*.28)],false,'centripetal');
  }
  let last=-1,track;
  return (t,state)=>{
    const cycle=Math.floor(t/84),phase=t-cycle*84;if(cycle!==last){track=route(cycle);last=cycle;}
    const walkOut=smooth((phase-22.9)/6.4),walkBack=smooth((phase-33.3)/3.15);
    const progress=walkOut*(1-walkBack),cur=track.getPointAt(clamp(progress)),tan=track.getTangentAt(clamp(progress,0,.9999));
    const returning=phase>33.3,active=(phase>22.9 && phase<29.3)||(phase>33.3&&phase<36.45);
    let y=floorY+.004;
    if(cur.z>10.97) y=mix(y,rampY(cur.x)+.018,smooth((cur.z-10.97)/.2));
    const stride=active?Math.sin(t*(returning?16:9)):0;
    g.position.set(cur.x,y+.01+Math.abs(stride)*.013,cur.z);
    const turn=smooth((phase-32.55)/.8);
    const moveAngle=Math.atan2(tan.x,tan.z)+PI*turn;
    const ang=.42 + Math.atan2(Math.sin(moveAngle-.42),Math.cos(moveAngle-.42))*smooth(progress*10);
    g.rotation.y=ang;
    const close=state.nearAt?clamp(state.nearAt(cur.x,y+.32,cur.z)):clamp(state.near||0);
    const look=state.eye;
    const yaw=look?Math.atan2(look.x-cur.x,look.z-cur.z)-ang:.05;
    const pitch=look?Math.atan2(look.y-y-.33,Math.hypot(look.x-cur.x,look.z-cur.z)):.11;
    cat.pose(t,progress,stride,close,Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch);
  };
}


function instrumentCases(p){
  const back=group(p,-8.72,floorY+.010,7.49),front=group(p,-8.70,floorY+.009,8.04);back.rotation.y=-.25;front.rotation.y=-.20;
  function ceramic(tone,fibre){
    const tex=canvasTex(640,320,(c,w,h)=>{
      c.fillStyle=tone;c.fillRect(0,0,w,h);
      // Subtle original pearl and brushed patterns preserve the broad, unbroken highlights of the moulded lids.
      for(let j=0;j<4500;j++){c.fillStyle=j%3?'rgba(54,74,81,.055)':'rgba(247,247,233,.13)';const x=random()*w,y=random()*h;c.fillRect(x,y,fibre?1.4+random()*5:.6+random()*1.5,.6+random()*.9);}
      for(let j=0;j<38;j++){const x=random()*w,y=random()*h,len=5+random()*20;c.strokeStyle=j%2?'rgba(231,236,227,.24)':'rgba(92,108,112,.16)';c.lineWidth=.50;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+len*.46,y+.6,x+len,y+1.2);c.stroke();}
    });
    return mat('#ffffff',{map:tex,roughness:fibre?.48:.39,metalness:fibre?.105:.155,side:THREE.DoubleSide});
  }
  const chrome=mat('#b6c4c2',{roughness:.40,metalness:.20}),medium=mat('#8d9b99',{roughness:.55,metalness:.12});
  const dark=mat('#566661',{roughness:.79}),nickel=mat('#b9b49b',{roughness:.42,metalness:.17}),silver=mat('#c4ced0',{roughness:.48,metalness:.12});
  const rub='#525c58',bright='#d4dbcc';
  function outline(kind){
    const s=new THREE.Shape();
    if(kind==='sax'){
      s.moveTo(-.718,-.092);s.bezierCurveTo(-.724,-.185,-.660,-.250,-.506,-.259);
      s.bezierCurveTo(-.387,-.274,-.251,-.227,-.151,-.173);
      s.bezierCurveTo(-.018,-.128,.10,-.148,.259,-.158);
      s.bezierCurveTo(.466,-.178,.651,-.163,.686,-.078);
      s.bezierCurveTo(.709,.005,.686,.112,.614,.142);
      s.bezierCurveTo(.477,.180,.239,.154,.052,.168);
      s.bezierCurveTo(-.139,.188,-.222,.269,-.384,.287);
      s.bezierCurveTo(-.536,.306,-.670,.261,-.707,.187);
      s.bezierCurveTo(-.730,.123,-.713,-.019,-.718,-.092);
    }else{
      s.moveTo(-.45,-.203);s.lineTo(.440,-.203);s.bezierCurveTo(.511,-.203,.542,-.169,.542,-.101);
      s.lineTo(.542,.098);s.bezierCurveTo(.542,.167,.511,.203,.441,.203);
      s.lineTo(-.442,.203);s.bezierCurveTo(-.512,.203,-.542,.17,-.542,.099);
      s.lineTo(-.542,-.099);s.bezierCurveTo(-.542,-.167,-.518,-.203,-.45,-.203);
    }
    const points=s.getSpacedPoints(88);points.pop();if(THREE.ShapeUtils.area(points)<0)points.reverse();return points;
  }
  function shell(o,pts,layers,m,accept=null){
    const v=[],uv=[],idx=[],n=pts.length;
    for(const [y,scale]of layers){for(let j=0;j<n;j++){const q=pts[j],x=q.x*scale,z=q.y*scale;v.push([x,y,z]);uv.push([x*.68+.5,z*1.65+.5]);}}
    for(let k=0;k<layers.length-1;k++)for(let j=0;j<n;j++){const q=pts[j];if(accept&&!accept(q))continue;const a=k*n+j,b=k*n+(j+1)%n;idx.push([a,a+n,b],[b,a+n,b+n]);}
    if(!accept){
      for(const [k,lo]of [[0,true],[layers.length-1,false]]){const mid=v.length;v.push([0,layers[k][0],0]);uv.push([.5,.5]);for(let j=0;j<n;j++){const a=k*n+j,b=k*n+(j+1)%n;idx.push(lo?[mid,a,b]:[mid,b,a]);}}
    }
    return triMesh(o,v,idx,m,uv);
  }
  function radius(pts,x,z){
    const len=Math.hypot(x,z);if(len<.0001)return 0;const dx=x/len,dz=z/len;
    let dist=Infinity;
    for(let j=0;j<pts.length;j++){const a=pts[j],b=pts[(j+1)%pts.length],ex=b.x-a.x,ez=b.y-a.y,den=dx*ez-dz*ex;if(Math.abs(den)<.00001)continue;
      const t=(a.x*ez-a.y*ex)/den,u=(a.x*dz-a.y*dx)/den;
      if(t>0&&u>=0&&u<=1)dist=Math.min(t,dist);
    }return len/dist;
  }
  function edge(pts,x,s){
    const list=[];for(let j=0;j<pts.length;j++){const a=pts[j],b=pts[(j+1)%pts.length];
      if((a.x-x)*(b.x-x)>0||Math.abs(a.x-b.x)<.000001)continue;list.push(mix(a.y,b.y,(x-a.x)/(b.x-a.x)));
    }return s>0?Math.max(...list):Math.min(...list);
  }
  const clampLayer=(r,upper)=>{
    for(let k=1;k<upper.length;k++){const [y0,r0]=upper[k-1],[y1,r1]=upper[k];if(r0-r1>.000001&&r<=r0&&r>=r1)return mix(y0,y1,(r0-r)/(r0-r1));}return r>upper[0][1]?upper[0][0]:upper.at(-1)[0];
  };
  function plate(o,x,y,z,w,h,d,material,round=.007){
    const s=new THREE.Shape(),a=w/2,b=h/2,r=Math.min(round,a,b);s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
    return mesh(o,new THREE.ExtrudeGeometry(s,{depth:d,bevelThickness:.0014,bevelSize:.0014,bevelSegments:2,curveSegments:3}),material,x,y,z);
  }
  function screw(o,x,y,z,r=.0055){
    ball(o,x,y,z,r,r,.0027,bright);const cut=box(o,x,y,z+.0024,r*1.24,.0017,.0012,'#697774');cut.rotation.z=.53;
  }
  function hardware(o,contour,x,hinge,brass,j){
    const sign=hinge?-1:1,z=edge(contour,x,sign),dz=(edge(contour,x+.009,sign)-edge(contour,x-.009,sign))/.018;
    const h=group(o,x,0,z);h.rotation.y=-Math.atan(dz)+(hinge?PI:0);
    const metal=brass?nickel:chrome;
    if(hinge){
      plate(h,0,.128,.002,.108,.073,.004,medium);
      for(let n=0;n<3;n++)rod(h,[-.047+n*.035,.139,.013],[-.020+n*.035,.139,.013],.008,metal,10);
      for(const off of [-.033,.033]){screw(h,off,.109,.010,.0045);screw(h,off,.154,.010,.0045);}
      return;
    }
    plate(h,0,.103,.003,.077,.060,.006,medium);plate(h,0,.165,.003,.061,.028,.006,metal,.004);
    for(const off of [-.025,.025])screw(h,off,.092,.012);
    rod(h,[-.028,.165,.015],[.028,.165,.015],.0066,metal,10);
    path(h,[[-.018,.109,.017],[-.024,.145,.023],[-.018,.164,.021],[.018,.164,.021],[.024,.145,.023],[.018,.109,.017]],.0036,chrome,15,6);
    const lever=plate(h,0,.119,.019,.034,.042,.004,metal,.004);lever.rotation.x=-.12;
    box(h,0,.112,.027,.020,.003,.003,'#748482');rod(h,[-.022,.101,.020],[.022,.101,.020],.0046,medium,8);
    if(j===0){ball(h,.004,.132,.026,.0058,.0067,.0018,'#647571');}
  }
  const webbing=canvasTex(128,64,(c,w,h)=>{
    c.fillStyle='#4d5b57';c.fillRect(0,0,w,h);
    for(let y=0;y<64;y+=3)for(let x=0;x<128;x+=4){const n=(x/4+y/3)%3;c.fillStyle=n===0?'#798079':n===1?'#5d6b62':'#435350';c.fillRect(x,y,3,1.4);}
    c.strokeStyle='#9a9982';c.lineWidth=1.6;c.setLineDash([4,5]);for(const y of [5,58]){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
  });webbing.wrapS=THREE.RepeatWrapping;webbing.repeat.x=4;
  const weave=mat('#ffffff',{map:webbing,roughness:.94,side:THREE.DoubleSide});
  function handle(o,pts,length,padded){
    const y=.105,z=edge(pts,0,1),metal=padded?nickel:chrome;
    for(const s of [-1,1]){
      const x=s*length,zz=edge(pts,x,1);plate(o,x,.115,zz+.004,.069,.057,.006,medium,.007);screw(o,x,.125,zz+.011,.005);
      path(o,[[x-.023,.103,zz+.01],[x-.026,.10,zz+.035],[x-.016,.099,zz+.051],[x+.019,.099,zz+.051],[x+.026,.10,zz+.035],[x+.022,.103,zz+.01]],.0048,metal,12,6);
    }
    const curve=new THREE.CatmullRomCurve3([V(-length,y,edge(pts,-length,1)+.039),V(-length-.010,y-.005,z+.086),V(-length+.027,y+.003,z+.126),V(0,y+.010,z+.138),V(length-.025,y+.004,z+.123),V(length+.006,y-.004,z+.083),V(length,y,edge(pts,length,1)+.039)]);
    const v=[],uv=[],ix=[],N=32;
    for(let j=0;j<=N;j++){
      const f=j/N,c=curve.getPointAt(f),t=curve.getTangentAt(f),n=V(-t.z,0,t.x).normalize(),w=(padded?.023:.024)*(.77+.23*Math.sin(f*PI)),d=padded?.012:.006;
      for(const [up,side,U]of [[-1,-1,0],[-1,1,.08],[1,1,.9],[1,-1,1]]){const q=c.clone().addScaledVector(n,d*side);q.y+=up*w;v.push(q.toArray());uv.push([f,U]);}
      if(j<N)for(let k=0;k<4;k++){const a=j*4+k,b=j*4+(k+1)%4;ix.push([a,a+4,b],[b,a+4,b+4]);}
    }
    triMesh(o,v,ix,padded?mat('#817b66',{side:THREE.DoubleSide,roughness:.73}):weave,uv);
    for(const s of [-1,1]){const rim=[];for(let j=0;j<=22;j++){const f=j/22,q=curve.getPointAt(f);q.y+=s*(padded?.021:.023)*(.77+.23*Math.sin(f*PI));rim.push(q);}path(o,rim,.0025,padded?'#b4a285':'#758078',22,5);}
  }
  const nameplate=canvasTex(560,210,(c,w,h)=>{
    c.fillStyle='#d2cbb2';c.fillRect(0,0,w,h);c.fillStyle='#f3ebcd';c.fillRect(8,8,w-16,h-16);c.strokeStyle='#9d9981';c.lineWidth=3;c.strokeRect(17,17,w-34,h-34);
    c.fillStyle='#4f756d';c.fillRect(29,36,61,98);text2(c,'汐',59,84,43,'#f2e5c7','700','serif','center');
    text2(c,'汐待高校　吹奏楽部',109,67,40,'#414f4d','700');
    text2(c,'TENOR SAX.   /   02',112,124,26,'#64716a','600','Arial');
    c.fillStyle='#b47861';c.fillRect(111,153,350,3);
  });
  const backBadge=canvasTex(510,192,(c,w,h)=>{
    c.fillStyle='#607e83';c.fillRect(0,0,w,h);c.strokeStyle='#c7d4be';c.lineWidth=4;c.strokeRect(9,9,w-18,h-18);
    text2(c,'SHIOMACHI',30,57,49,'#e9ecdc','700','Georgia');
    text2(c,'BRASS BAND   •   TRP 06',32,132,27,'#c8d7c7','600','Arial');
  });
  const festival=canvasTex(164,164,(c,w,h)=>{
    c.clearRect(0,0,w,h);c.fillStyle='#bd7967';c.beginPath();c.ellipse(82,82,76,76,0,0,TAU);c.fill();
    c.lineWidth=3;c.strokeStyle='#f2daba';c.beginPath();c.ellipse(82,82,67,67,0,0,TAU);c.stroke();text2(c,'なつ',82,61,40,'#f8dfbd','700',undefined,'center');text2(c,'合 奏 会',82,107,25,'#efd7b1','700',undefined,'center');
  });
  function topLabel(o,contour,upper,x,z,w,h,map,angle,transparent=false){
    const surf=(x,z)=>clampLayer(radius(contour,x,z),upper),c=Math.cos(angle),s=Math.sin(angle),v=[],uv=[],idx=[],n=6;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){const a=(i/n-.5)*w,b=(j/n-.5)*h,X=x+a*c-b*s,Z=z+a*s+b*c;v.push([X,surf(X,Z)+.0028,Z]);uv.push([i/n,1-j/n]);if(i<n&&j<n){const k=j*(n+1)+i;idx.push([k,k+n+1,k+1],[k+1,k+n+1,k+n+2]);}}
    const obj=triMesh(o,v,idx,mat('#ffffff',{map,side:THREE.DoubleSide,roughness:.62,transparent,alphaTest:transparent?.3:0,depthWrite:!transparent}),uv);obj.castShadow=false;
  }
  function ridge(o,pts,upper,a,b,width,hue){
    const v=[],uv=[],ix=[],N=30;
    for(let k=0;k<=N;k++){const f=k/N,xx=mix(a[0],b[0],f),zz=mix(a[1],b[1],f),taper=Math.sin(f*PI)**.43,dir=V(b[0]-a[0],0,b[1]-a[1]).normalize();
      for(let j=-2;j<=2;j++){const d=j/2*width*taper,X=xx-dir.z*d,Z=zz+dir.x*d;v.push([X,clampLayer(radius(pts,X,Z),upper)+.0012+.0075*(1-Math.abs(j/2)**1.5)*taper,Z]);uv.push([f,j/4+.5]);}
      if(k<N)for(let j=0;j<4;j++){const n=k*5+j;ix.push([n,n+1,n+5],[n+1,n+6,n+5]);}
    }return triMesh(o,v,ix,hue,uv);
  }
  for(const [o,isSax]of [[back,false],[front,true]]){
    const pts=outline(isSax?'sax':'trumpet'),base=ceramic(isSax?'#a5b3b4':'#9caeb3',!isSax),lid=ceramic(isSax?'#c0cbca':'#b2c2c6',!isSax);
    const lower=[[.009,.91],[.020,.958],[.044,.988],[.072,1],[.130,1]],upper=[[.148,1],[.168,1],[.192,.985],[.218,.940],[.237,.840],[.247,.67],[.253,.40],[.255,.045]];
    if(!isSax){upper[3][0]=.212;upper[4][0]=.222;upper[5][0]=.228;upper[6][0]=.230;upper[7][0]=.2305;}
    shell(o,pts,lower,base);shell(o,pts,upper,lid);
    shell(o,pts,[[.125,1.004],[.132,1.012],[.140,1.011]],medium);
    shell(o,pts,[[.139,1.010],[.148,1.010]],dark);
    shell(o,pts,[[.147,1.010],[.155,1.012],[.161,1.002]],silver);
    if(!isSax){
      const cap=q=>Math.abs(q.x)>.421&&Math.abs(q.y)>.107;
      shell(o,pts,[[.030,.985],[.048,1.012],[.119,1.012],[.126,1.007]],chrome,cap);
      shell(o,pts,[[.160,1.009],[.187,1.004],[.207,.971],[.212,.955]],chrome,cap);
      for(const x of [-.335,.335])ridge(o,pts,upper,[x,-.184],[x,.184],.017,chrome);
      topLabel(o,pts,upper,-.049,-.034,.268,.102,backBadge,-.10);topLabel(o,pts,upper,.174,.083,.094,.094,festival,.13,true);
    }else{
      ridge(o,pts,upper,[-.54,.157],[.493,.079],.014,silver);ridge(o,pts,upper,[-.53,-.136],[.495,-.078],.013,silver);
      topLabel(o,pts,upper,-.31,-.009,.253,.094,nameplate,.065);
      const runners=mat('#738382',{roughness:.78});for(const x of [-.53,.49])for(const z of [-.104,.103]){roundedBox(o,x,.021,z,.095,.035,.054,.018,runners,.004);}
    }
    const positions=isSax?[-.471,.377]:[-.313,.31];
    positions.forEach((x,j)=>{hardware(o,pts,x,false,isSax,j);hardware(o,pts,x*.93,true,false,j);});
    handle(o,pts,isSax?.126:.116,!isSax);
  }
}


function umbrella(p,drops){
  const g=group(p,-8.07,floorY+.071,9.26);g.rotation.z=-.96;g.rotation.x=.05;g.rotation.y=.20;
  const R=.68,N=8,top=1.19,steel=mat('#9bb2b0',{roughness:.42,metalness:.14}),zinc=mat('#b4c3bf',{roughness:.52,metalness:.12});
  // Vinyl gores stretch between two ribs; the flexible edge bows inward and the middle of each sheet catches a crease.
  function at(panel,u,s){
    const a0=panel*TAU/N,a1=(panel+1)*TAU/N,a=mix(a0,a1,u),bulge=Math.sin(u*PI),chord=.61;
    const xx=mix(Math.cos(a),mix(Math.cos(a0),Math.cos(a1),u),chord);
    const zz=mix(Math.sin(a),mix(Math.sin(a0),Math.sin(a1),u),chord);
    return V(R*s*xx,top-.372*Math.pow(s,1.62)+.036*bulge*s*s+.009*bulge*Math.sin(s*PI)-.007*Math.abs(u-.5)*s,
      R*s*zz);
  }
  const coords=[],uv=[],ix=[],pan=[];
  const nu=14,nr=15;
  for(let j=0;j<N;j++){
    const offset=coords.length/3;
    for(let i=0;i<=nu;i++)for(let k=0;k<=nr;k++){
      const u=i/nu,s=.003+.997*k/nr,q=at(j,u,s);coords.push(q.x,q.y,q.z);uv.push(u,s);pan.push(j);
      if(i<nu&&k<nr){const a=offset+i*(nr+1)+k;ix.push(a,a+1,a+nr+1,a+1,a+nr+2,a+nr+1);}
    }
  }
  const skin=new THREE.BufferGeometry();skin.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));skin.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));skin.setAttribute('gore',new THREE.Float32BufferAttribute(pan,1));skin.setIndex(ix);skin.computeVertexNormals();
  const film=new THREE.ShaderMaterial({
    vertexShader:`attribute float gore;varying vec2 G;varying vec3 P,W,N;varying float sect;
    void main(){G=uv;P=position;sect=gore;W=(modelMatrix*vec4(position,1.)).xyz;N=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 G;varying vec3 P,W,N;varying float sect;
    float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    void main(){
      vec3 eye=normalize(cameraPosition-W),n=normalize(N);float angle=abs(dot(n,eye));if(dot(n,eye)<0.)n=-n;
      vec3 refl=reflect(-eye,n);float F=pow(1.-angle,2.25),arc=sin(G.x*3.141593);
      // Broad broken sky strips curve and shift across each individual rain-softened sheet.
      float t=(P.x*.88+P.z*.57)/.68+.34*(1.-G.y)+.20*refl.x+.045*arc+.034*(fract(sect*.618)-.5);
      float skylight=smoothstep(-.67,-.62,t)*(1.-smoothstep(-.29,-.22,t));
      float second=smoothstep(.38,.407,t)*(1.-smoothstep(.443,.49,t));
      float thin=smoothstep(-.748,-.736,t)*(1.-smoothstep(-.711,-.695,t));
      float fold=G.x-.52-.085*sin(G.y*4.+sect*.43);
      float crease=(1.-smoothstep(.005,.027,abs(fold)))*smoothstep(.13,.43,G.y)*(1.-smoothstep(.73,1.07,G.y));
      float broad=.5+.5*sin(refl.x*3.4+refl.z*2.7+.16*sect);
      vec3 tint=mix(vec3(.22,.375,.408),vec3(.65,.79,.797),.20+.45*broad+.15*arc);
      float window=(.72*skylight+.52*second+.39*thin)*(.64+.36*(.5+.5*refl.y));
      vec3 color=mix(tint,vec3(.91,.94,.875),clamp(window+.37*F+.28*crease,0.,1.));
      float alpha=.232+.073*(1.-broad)+.235*F+.37*window+.11*crease;
      float weld=(1.-smoothstep(.008,.025,min(G.x,1.-G.x)))*smoothstep(.04,.24,G.y);
      color=mix(color,vec3(.58,.73,.72),weld*.42);alpha+=.054*weld;
      // Beads sit in the sheet's coordinates, so their clipped glints remain attached at grazing angles.
      vec2 st=P.xz*37.3,k=floor(st),c=fract(st)-vec2(.28+.44*h(k+1.7),.26+.44*h(k+3.8));
      float r=.11+.09*h(k+5.1),dropletActive=step(.968,h(k+8.4))*smoothstep(.11,.26,G.y);
      vec2 v=c/vec2(r,r*1.19);float d=length(v);
      float disk=dropletActive*(1.-smoothstep(.78,1.17,d));
      float pearl=1.-smoothstep(.15,.65,length(v-vec2(-.28,.36)));
      float shaded=smoothstep(-.42,.7,dot(v,vec2(.43,-.82)));
      color=mix(color,mix(vec3(.15,.34,.36),vec3(.93,.96,.88),pearl+.35*(1.-shaded)),disk*.74);alpha+=disk*.27;
      float lip=smoothstep(.970,.985,G.y),edge=smoothstep(.988,.997,G.y);
      color=mix(color,mix(vec3(.47,.665,.679),vec3(.85,.91,.86),edge),lip*.78);alpha+=.17*lip;
      gl_FragColor=vec4(color,clamp(alpha,.17,.80));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,transparent:true,side:THREE.DoubleSide,depthWrite:false
  });film.forceSinglePass=true;
  const canopy=mesh(g,skin,film);canopy.castShadow=canopy.receiveShadow=false;canopy.renderOrder=5;
  rod(g,[0,.175,0],[0,top+.046,0],.0086,steel,10);
  cyl(g,0,.708,0,.020,.016,.059,zinc,12);cyl(g,0,.738,0,.028,.020,.014,steel,12);
  for(let j=0;j<N;j++){
    const rib=[];for(let k=0;k<=10;k++){const q=at(j,0,k/10);q.y-=.007;rib.push(q);}
    path(g,rib,.0037,zinc,18,5);
    const joint=at(j,0,.56);rod(g,[0,.727,0],[joint.x,joint.y-.012,joint.z],.0029,steel,6);
    ball(g,joint.x,joint.y-.009,joint.z,.007,.005,.006,'#9db2ae');
    const tip=at(j,0,1);ball(g,tip.x,tip.y-.004,tip.z,.008,.010,.008,'#b5c5bd');
    // The rolled hem is only a hairline; most of its width belongs to the clear vinyl panel above.
    const hem=[];for(let k=0;k<=14;k++)hem.push(at(j,k/14,1));
    path(g,hem,.0020,'#b9ceca',16,5);
  }
  const cap=cyl(g,0,top+.024,0,.008,.022,.043,zinc,12);ball(g,0,top+.049,0,.010,.008,.010,'#c3cec2');
  // A pearly J-grip lays across the pavement. The curved heel and the opposite hem support the umbrella.
  const localUp=V(0,1,0).applyQuaternion(g.quaternion.clone().invert());
  const gripPoints=[[0,.232,0],[0,.119,0],[.021,.049,.031],[.066,.023,.083],[.102,.039,.127],[.124,.096,.151],[.123,.146,.146]].map(a=>{
    const q=V(...a),clear=.071+q.dot(localUp);if(clear<.023)q.addScaledVector(localUp,.023-clear);return q;
  });
  path(g,gripPoints,.023,mat('#d8dfd0',{roughness:.51,metalness:.05}),26,9);
  cyl(g,0,.218,0,.020,.023,.045,'#93a49b');cyl(g,0,.240,0,.014,.020,.012,zinc,10);
  const last=gripPoints.at(-1);ball(g,last.x,last.y,last.z,.023,.021,.023,'#c2ccbd');
  g.updateWorldMatrix(true,true);
  const beadMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.FrontSide,vertexShader:`varying vec3 U;varying vec3 N;void main(){U=(modelMatrix*vec4(position,1.)).xyz;N=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec3 U;varying vec3 N;void main(){vec3 n=normalize(N),e=normalize(cameraPosition-U);float f=pow(1.-abs(dot(e,n)),2.);float glint=pow(max(0.,dot(n,normalize(e+vec3(-.58,.74,.35)))),16.);vec3 c=mix(vec3(.28,.54,.55),vec3(.96,.98,.82),f*.65+glint*.8);gl_FragColor=vec4(c,.18+.43*f+.39*glint);
  #include <colorspace_fragment>
  }`});
  const dropProfile=[[.0001,0],[.0024,-.002],[.0041,-.006],[.0062,-.0105],[.0060,-.014],[.0044,-.0166],[.0005,-.018]].map(a=>new THREE.Vector2(...a));
  for(const j of [2,3,5,6]){
    const tip=at(j,0,1).applyMatrix4(g.matrixWorld),local=p.worldToLocal(tip.clone()),d=mesh(p,new THREE.LatheGeometry(dropProfile,12),beadMat,local.x,local.y-.004,local.z);d.castShadow=false;d.renderOrder=6;
    if(j===3||j===5)drops.push({pos:V(tip.x,tip.y-.017,tip.z),fall:Math.max(.04,tip.y-floorY-.032)});
  }
}


function telltale(p,anim){
  const g=group(p,-10.55,floorY,4.66);
  cyl(g,0,.09,0,.14,.20,.18,'#979c87');
  cyl(g,0,1.84,0,.027,.055,3.58,'#71837c',10);
  cyl(g,0,3.59,0,.066,.074,.105,'#a79872');
  ball(g,0,3.68,0,.046,.06,.046,'#b8aa7b');
  const w=group(anim,-10.55,floorY+3.62,4.66),rad=.19;
  rod(w,[0,0,0],[-.25,.065,0],.018,'#8e9782',7);ring(w,-.32,.04,0,rad,.013,'#919b86','x');
  for(let j=0;j<3;j++){const a=j*TAU/3;rod(w,[0,.013,0],[-.32,.04+Math.cos(a)*rad,Math.sin(a)*rad],.007,'#a99e78',5);}
  const N=21,M=16,col=[],v=[],ix=[];
  for(let i=0;i<N;i++){
    for(let j=0;j<M;j++){
      const base=v.length;const a=j*TAU/M,b=(j+1)*TAU/M;
      for(const [row,angle] of [[i,a],[i,b],[i+1,b],[i+1,a]]){
        const f=row/N;v.push([f,angle,0]);const stripe=(Math.floor((i+.1)/(N/6))%2===0);
        let pigment=new THREE.Color(stripe?'#cf7157':'#f1e3c3');pigment.multiplyScalar(1+.050*Math.cos(angle*3+.3));col.push(pigment.r,pigment.g,pigment.b);
      }
      ix.push([base,base+2,base+1],[base,base+3,base+2]);
    }
  }
  const gS=new THREE.BufferGeometry();gS.setAttribute('position',new THREE.BufferAttribute(new Float32Array(v.length*3),3));gS.setAttribute('color',new THREE.Float32BufferAttribute(col,3));gS.setIndex(ix.flat());
  const sock=mesh(w,gS,mat('#ffffff',{side:THREE.DoubleSide,vertexColors:true,roughness:.96}));sock.frustumCulled=false;
  function update(t,state){
    const wind=state.wind(-10.55,4.66),pos=gS.getAttribute('position');
    w.rotation.y=-.19+.09*Math.sin(.69*t)+wind*.22;
    for(let k=0;k<v.length;k++){
      const [f,a]=v[k],wave=Math.sin(a*5+f*11-t*2.1)*.025*f,r=(.193-.109*f)*(1+wave);
      const droop=f*f*(.37-.25*wind)+.037*f*Math.sin(4*f-t*2.2);
      const x=-.32-f*(1.30+.13*wind)+.012*Math.sin(a*3)*f;
      const y=.04-droop+r*Math.cos(a)*(1-.13*f);
      const z=.075*f*Math.sin(t*1.72-f*5)+f*f*.11+r*Math.sin(a);
      pos.setXYZ(k,x,y,z);
    }
    pos.needsUpdate=true;gS.computeVertexNormals();
  }
  return update;
}
function netRack(p,anim){
  const cx=-10.87,cz=2.02,g=group(p,cx,floorY,cz),dynamic=group(anim,cx,floorY,cz);
  g.rotation.y=dynamic.rotation.y=1.21;
  const w=3.18,h=1.78,steel='#61796c';
  for(const s of [-1,1]){
    const x=s*w/2;
    roundedBox(g,x,.045,0,.23,.09,.35,.025,'#a6aa94');
    rod(g,[x,.09,0],[x+s*.04,h+.15,0],.035,steel,9);
    rod(g,[x,.15,-.26],[x,.52,0],.027,'#849688',7);
    rod(g,[x,.15,.20],[x,.5,0],.024,'#71877b',7);
    cyl(g,x,.91,0,.040,.040,.07,'#ab8e6c');
    ball(g,x+s*.04,h+.16,0,.05,.054,.05,'#a7a287');
  }
  rod(g,[-w/2-.09,h+.055,0],[w/2+.09,h+.055,0],.036,steel,8);
  const yarn=canvasTex(64,64,(c)=>{
    c.clearRect(0,0,64,64);c.lineWidth=4.6;c.strokeStyle='#587e70';
    for(let j=-1;j<=1;j++){c.beginPath();c.moveTo(-32+j*64,32);c.lineTo(32+j*64,-32);c.moveTo(-32+j*64,32);c.lineTo(32+j*64,96);c.moveTo(32+j*64,-32);c.lineTo(96+j*64,32);c.moveTo(32+j*64,96);c.lineTo(96+j*64,32);c.stroke();}
    c.fillStyle='#718c78';for(const x of [0,64])for(const y of [0,64]){c.beginPath();c.arc(x,y,4,0,TAU);c.fill();}c.beginPath();c.arc(32,32,3.9,0,TAU);c.fill();
  });yarn.wrapS=yarn.wrapT=THREE.RepeatWrapping;yarn.repeat.set(17,7.6);
  const cols=24,rows=10,geom=new THREE.BufferGeometry(),pa=new Float32Array((cols+1)*(rows+1)*3),uv=[],ix=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){uv.push(i/cols,1-j/rows);if(i<cols&&j<rows){const k=j*(cols+1)+i;ix.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);}}
  geom.setAttribute('position',new THREE.BufferAttribute(pa,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(ix);
  const net=mesh(dynamic,geom,mat('#e6ead8',{map:yarn,transparent:true,alphaTest:.075,side:THREE.DoubleSide,depthWrite:false,roughness:.95}));net.castShadow=false;net.frustumCulled=false;
  function N(u,v,t,W){
    const hang=Math.sin(PI*u),x=(u-.5)*(w-.16)+.031*Math.sin(v*4-u*PI)*v;
    const y=h-.015-.103*hang-v*(1.0+.32*hang+.08*Math.sin(PI*u*2))+.026*Math.cos(u*PI*6+v*4)*v;
    const z=.064+.072*Math.cos(u*PI*6)*(.2+v)+.065*hang*v+( .026+W*.17 )*Math.sin(t*1.6+u*3.1-v*2)*v;
    return [x,y,z];
  }
  const top=[];for(let j=0;j<=32;j++)top.push(N(j/32,0,0,0));path(g,top,.020,standard.rope,34,6);
  for(let j=0;j<=10;j++){const u=j/10,[x,y,z]=N(u,0,0,0);path(g,[[x,y,z],[x-.025,h+.07,-.004],[x+.015,h+.075,-.026],[x+.030,y+.019,z]],.010,'#bda17a',8,5);}
  const strand=[];
  for(let j=0;j<=27;j++){
    const u=j/27,x=(u-.5)*w,y=h+.057-.55*Math.sin(u*PI),z=.15+.12*Math.sin(u*PI);
    strand.push([x,y,z]);
    if(j%2===0){const fl=ball(g,x,y-.013,z,.073,.054,.051,j%6===0?'#c47252':'#d7b67c');fl.rotation.z=.24-.49*u;}
  }
  path(g,strand,.014,'#aa9672',27,6);
  const pennantY=2.20;
  for(const x of [-w/2,w/2])rod(g,[x,h+.09,-.01],[x,pennantY+.03,-.01],.018,'#8b9a85',6);
  const rope=[];for(let j=0;j<=16;j++){const f=j/16;rope.push([(f-.5)*w,pennantY-.21*Math.sin(f*PI),-.01]);}path(g,rope,.009,'#988e70',20,5);
  const flags=[];
  for(const [n,u]of [.13,.37,.65,.84].entries()){
    const x=(u-.5)*w,y=pennantY-.21*Math.sin(u*PI),f=group(dynamic,x,y,-.012),ww=n===2?.24:.16;
    triMesh(f,[[-ww/2,0,0],[ww/2,-.018,0],[ww*.29,-.32,.028*(n+1)]],[[0,1,2]],['#d6ad61','#7baf9a','#ce7e64','#e4d1a1'][n]);flags.push(f);
  }
  return (t,state)=>{
    const W=state.wind(cx,cz),pos=geom.getAttribute('position');let k=0;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++,k++)pos.setXYZ(k,...N(i/cols,j/rows,t,W));
    pos.needsUpdate=true;geom.computeVertexNormals();
    for(const [i,f] of flags.entries()){f.rotation.x=-.14-(.13+W*.42)*Math.sin(t*2.9-i*.65);f.rotation.z=.05*Math.sin(t*2.2-i*.4);}
  };
}


function winch(p){
  const g=group(p,-8.39,floorY,.38);g.rotation.y=.15;
  const iron=wornPaint('#6b8171','#935e48',.13),yellow=wornPaint('#bd9b63','#956849',.13),rust=wornPaint('#9c7453','#88573f',.21),lip='#a59574';
  roundedBox(g,0,.061,0,.86,.12,.80,.04,'#969b84');
  for(const dz of [-.27,.27]){
    box(g,0,.15,dz,.72,.075,.12,iron);
    rod(g,[-.28,.17,dz],[0,.61,dz],.046,iron,8);rod(g,[.27,.17,dz],[0,.61,dz],.046,iron,8);
    ball(g,0,.56,dz,.094,.09,.04,'#9a9a7e');
    for(const dx of [-.29,.29])cyl(g,dx,.20,dz,.027,.029,.031,'#bcaa87',6);
  }
  rod(g,[0,.55,-.45],[0,.55,.48],.053,rust);
  rod(g,[0,.55,-.23],[0,.55,.23],.137,'#9d7957',20);
  for(const dz of [-.228,.228])rod(g,[0,.55,dz-.019],[0,.55,dz+.019],.215,rust,24);
  const wound=[];for(let j=0;j<=170;j++){const f=j/170,a=f*TAU*9.0;wound.push([Math.cos(a)*.153,.55+Math.sin(a)*.153,mix(-.183,.183,f)]);}
  path(g,wound,.018,'#ae9371',170,5);
  const gear=group(g,0,.55,.332);
  rod(gear,[0,0,-.037],[0,0,.037],.159,'#686f60',20);
  for(let j=0;j<12;j++){const a=j*TAU/12;const tooth=box(gear,.159*Math.cos(a),.159*Math.sin(a),0,.055,.048,.064,'#7f816b');tooth.rotation.z=a;}
  ball(g,0,.55,.414,.051,.051,.027,lip);
  rod(g,[0,.55,.425],[.164,.42,.439],.024,yellow,8);
  rod(g,[.164,.42,.415],[.164,.42,.608],.035,'#5b6759',9);
  // Pier-mounted derrick with a twin sheave, hand crank and suspended hook.
  const p0=[.48,.16,-.23],p1=[.51,1.53,-.23],p2=[1.42,1.70,-.23];
  box(g,.49,.066,-.23,.33,.132,.31,'#aaa58b');
  rod(g,p0,p1,.059,iron,10,.038);rod(g,[.48,.62,-.23],p2,.034,iron,8);
  rod(g,p1,p2,.038,yellow,9);rod(g,[0,.70,-.19],[.48,1.52,-.23],.011,'#787c64',6);
  rod(g,p1,p2,.011,'#9a8869',6);
  ring(g,p2[0],p2[1],p2[2],.081,.019,'#8a7358');ring(g,.51,1.53,-.22,.075,.015,'#7e7058');
  path(g,[[1.41,1.78,-.23],[1.49,1.74,-.23],[1.50,1.64,-.23],[1.49,1.05,-.23]],.012,'#8a7b62',10,5);
  path(g,[[1.49,1.08,-.23],[1.49,.985,-.23],[1.445,.932,-.23],[1.389,.956,-.23],[1.38,1.007,-.23]],.016,'#856f52',11,7);
  for(const [x,y] of [[.49,.29],[.485,.67],[.498,1.20]]){const sc=box(g,x+.046,y,-.23,.022,.072,.055,rust);sc.rotation.z=.15;}
}
function crates(p){
  const st=canvasTex(256,77,(c,w,h)=>{
    c.fillStyle='#d9ded1';c.fillRect(0,0,w,h);fishMark(c,47,40,31,'#536e68');text2(c,'汐 漁',97,38,44,'#53766f','800');
    patina(c,w,h,270,'rgba(246,237,208,.32)');
  });
  const blueStencil=canvasTex(256,72,(c,w,h)=>{
    c.fillStyle='#578789';c.fillRect(0,0,w,h);text2(c,'汐待漁協   18',w/2,h/2,29,'#e1e1c6','700',undefined,'center');
  });
  function fishBox(cx,cy,cz,yaw,loaded=false){
    const g=group(p,cx,cy,cz);g.rotation.y=yaw;
    const c='#dedfd2',hi='#f1efe1',w=.87,d=.53,h=.236;
    box(g,0,.036,0,w,.07,d,c);
    for(const x of [-1,1])box(g,x*(w/2-.027),.129,0,.055,.195,d,c);
    for(const z of [-1,1]){
      box(g,0,.129,z*(d/2-.026),w-.053,.195,.052,c);box(g,0,.211,z*d/2,w+.026,.048,.040,hi);
      box(g,0,.074,z*d/2,w+.015,.025,.025,'#bac3b5');
    }
    for(const x of [-1,1])box(g,x*w/2,.211,0,.040,.048,d+.019,hi);
    plaque(g,0,.143,d/2+.006,.314,.094,st);
    if(loaded)icedCatch(g,w-.133,d-.110,.141,loaded-1,true,Array.from({length:112},random));
  }
  function blue(cx,cy,cz,yaw){
    const g=group(p,cx,cy,cz);g.rotation.y=yaw;
    const w=.81,d=.51,h=.33,frame='#538b8d',ribs='#6b9d9c',rim='#78a9a4';
    box(g,0,.032,0,w-.024,.064,d-.02,frame);
    for(const x of [-1,1])for(const z of [-1,1]){box(g,x*(w/2-.022),h/2,z*(d/2-.020),.061,h,.059,frame);}
    for(const z of [-1,1]){
      for(const y of [.06,.144,.218,h-.017])box(g,0,y,z*d/2,w,y>h-.04?.054:.025,.03,y>h-.04?rim:frame);
      for(let j=0;j<=7;j++){const x=(j/7-.5)*(w-.09);box(g,x,h*.53,z*d/2,.023,h*.70,.030,ribs);}
      box(g,0,.27,z*d/2,.27,.081,.031,frame);
    }
    for(const x of [-1,1]){
      for(const y of [.06,.144,.218,h-.017])box(g,x*w/2,y,0,.03,y>h-.04?.054:.025,d,y>h-.04?rim:frame);
      for(let j=0;j<=4;j++)box(g,x*w/2,h*.53,(j/4-.5)*(d-.07),.03,h*.72,.024,ribs);
    }plaque(g,0,.274,d/2+.02,.24,.068,blueStencil);
  }
  fishBox(-10.55,floorY,-.60,.06);fishBox(-10.56,floorY+.242,-.60,.088,1);
  fishBox(-11.38,floorY,-.34,-.14,2);blue(-11.25,floorY,.38,.12);
  blue(-11.29,floorY+.332,.37,.074);
  fishBox(-9.89,floorY,-1.67,-.3);fishBox(-9.90,floorY+.241,-1.69,-.38);blue(-9.92,floorY+.485,-1.67,-.32);
  blue(-8.00,floorY,-4.72,.17);fishBox(-8.82,floorY,-4.69,-.13,3);
  // Shallow galvanised basin with the last catch and a cork float.
  const b=group(p,-9.82,floorY,.18);cyl(b,0,.118,0,.235,.161,.225,mat('#8faaa4',{metalness:.26,roughness:.44,side:THREE.DoubleSide}),32,true);cyl(b,0,.043,0,.17,.16,.045,'#95aca5',22);ring(b,0,.231,0,.234,.012,'#c3d2bf','y');
  ball(b,-.078,.107,.099,.045,.035,.039,'#bd9769');const resting=group(b,.021,0,-.029);resting.rotation.y=.65;icedCatch(resting,.347,.184,.083,3,false);
}
function numberedBuoys(anim){
  const list=[[-2.8,7.4,.32,'０７','#c38459'],[2.4,10.2,.29,'１２','#c5a85e'],[5.62,4.46,.22,'０３','#9aa98b']];
  const data=[];
  for(const [ix,[x,z,r,num,colour]]of list.entries()){
    const g=group(anim,x,0,z),ff=group(g,0,r*.19,0);
    const tex=canvasTex(512,170,(c,w,h)=>{
      c.fillStyle=colour;c.fillRect(0,0,w,h);c.fillStyle='#e5d4a5';c.fillRect(0,32,w,59);c.fillStyle='#8c8066';c.fillRect(0,90,w,2);
      for(const a of [0,1,2,3])text2(c,num,a*128+63,62,35,'#6e7869','bold','serif','center');
      patina(c,w,h,800,'rgba(221,205,155,.28)');
    });
    const pigment=mat('#ffffff',{map:tex,roughness:.67});
    ball(ff,0,.002,0,r,.77*r,r,pigment);ring(ff,0,.01,0,r*.995,.009,'#97866c','y');
    cyl(ff,0,.64*r,0,r*.19,r*.27,r*.18,'#9e8c69');ring(ff,0,.90*r,0,r*.17,r*.044,'#8b795d');
    for(let j=0;j<5;j++){const ch=ring(ff,.012*j,-r*.58-.11*j,.025*j,.063,.011,'#697466',j%2===0?'x':'z');ch.scale.x=.65;}
    bakeOpaque(ff);data.push({g,x,z,ix});
  }
  return(t,state)=>{for(const {g,x,z,ix}of data){
    const wake=state.wake?state.wake(x,z):0;
    g.position.set(x+.021*Math.sin(t*.57+ix),.042+.032*Math.sin(t*1.17+ix*2.6)+.09*wake*Math.sin(t*3+ix),z+.028*Math.cos(t*.68+ix));
    g.rotation.z=.075*Math.sin(t*.83+ix)+.12*wake;g.rotation.x=.048*Math.cos(t*.68+ix*3.1);g.rotation.y=.22*Math.sin(t*.22+ix);
  }};
}
function puddle(p,anim,x,z,w,d,seedPhase,reflectLamp){
  const g=group(p,x,floorY+.008,z),outline=new THREE.Shape(),N=66;
  for(let i=0;i<=N;i++){
    const a=i/N*TAU,k=.92+.067*Math.sin(3*a+seedPhase)+.043*Math.sin(8*a+.7)+.037*Math.sin(13*a+1.2);
    const px=Math.cos(a)*w*.5*k,py=Math.sin(a)*d*.5*k;
    if(i===0)outline.moveTo(px,py);else outline.lineTo(px,py);
  }outline.closePath();
  const geo=new THREE.ShapeGeometry(outline),pos=geo.getAttribute('position'),uv=geo.getAttribute('uv');
  for(let i=0;i<pos.count;i++){uv.setXY(i,pos.getX(i)/w+.5,pos.getY(i)/d+.5);}
  geo.rotateX(-PI/2);
  const map=canvasTex(800,400,(c,W,H)=>{
    const reflection=document.createElement('canvas');reflection.width=W;reflection.height=H;const b=reflection.getContext('2d');
    const sky=b.createLinearGradient(0,0,W,H);sky.addColorStop(0,'#839b9e');sky.addColorStop(.31,'#98afac');sky.addColorStop(.68,'#b5c5bf');sky.addColorStop(1,'#c1c8b7');b.fillStyle=sky;b.fillRect(0,0,W,H);
    function silhouette(points,fill){b.fillStyle=fill;b.beginPath();points.forEach(([x,y],i)=>i?b.lineTo(x,y):b.moveTo(x,y));b.closePath();b.fill();}
    // Only the closest pieces of the boat paint, wheelhouse and dock lamp survive in the shallow reflection.
    if(reflectLamp){
      b.save();b.globalAlpha=.55;
      silhouette([[410,126],[440,131],[573,119],[592,105],[538,112],[474,116]],'#859e9c');
      silhouette([[449,109],[458,88],[526,83],[535,104]],'#a5b8ae');
      silhouette([[455,103],[460,89],[474,88],[472,102]],'#7e9695');
      silhouette([[479,101],[481,88],[499,87],[500,99]],'#869f9c');
      silhouette([[504,99],[504,87],[521,86],[528,97]],'#779394');
      silhouette([[449,85],[456,80],[527,76],[537,82]],'#c7cbb8');
      b.strokeStyle='#8e9f98';b.lineWidth=2.0;b.beginPath();b.moveTo(493,81);b.lineTo(496,35);b.lineTo(499,79);b.stroke();
      b.restore();
      b.save();b.globalAlpha=.61;b.lineCap='round';
      b.lineWidth=6.5;b.strokeStyle='#6f8583';b.beginPath();b.moveTo(145,-22);b.bezierCurveTo(148,40,165,137,182,205);b.bezierCurveTo(189,234,222,232,226,207);b.stroke();
      b.lineWidth=1.5;b.strokeStyle='#b9c2af';b.beginPath();b.moveTo(148,-10);b.bezierCurveTo(152,46,169,138,184,200);b.stroke();
      silhouette([[213,208],[239,202],[237,197],[219,195]],'#81938a');
      b.strokeStyle='#8d9e95';b.lineWidth=1.6;b.beginPath();b.moveTo(21,1);b.quadraticCurveTo(99,42,158,46);b.stroke();
      b.restore();
    }
    // A single reflected image fractures gently at rain-shortened ripples, with increasingly soft edges away from the pole.
    c.drawImage(reflection,0,0);
    for(let j=0;j<H;j+=2){const dx=1.2*Math.sin(j*.12+seedPhase)+1.05*Math.sin(j*.37+seedPhase)*Math.sin(j*.06);c.drawImage(reflection,0,j,W,2,dx,j,W,2);}
    for(let j=0;j<300;j++){const sx=random()*W,sy=random()*H,len=2+random()**2*42;c.fillStyle=j%4===0?'rgba(214,223,201,.21)':'rgba(169,189,179,.14)';c.fillRect(sx,sy,len,.55+random()*.75);}
  });
  const wetClock={value:0};
  const skirtV=[],skirtA=[],skirtI=[];
  for(let i=0;i<=N;i++){
    const a=i/N*TAU,k=.92+.067*Math.sin(3*a+seedPhase)+.043*Math.sin(8*a+.7)+.037*Math.sin(13*a+1.2),outside=1.028+.052*(.5+.5*Math.sin(5*a+1.1));
    for(const [ratio,op]of [[.984,.11],[1.018,.12],[outside,0]]){skirtV.push(Math.cos(a)*w*.5*k*ratio,0,-Math.sin(a)*d*.5*k*ratio);skirtA.push(op);}
    if(i<N){const n=i*3;skirtI.push(n,n+3,n+1,n+1,n+3,n+4,n+1,n+4,n+2,n+2,n+4,n+5);}
  }
  const skirtGeo=new THREE.BufferGeometry();skirtGeo.setAttribute('position',new THREE.Float32BufferAttribute(skirtV,3));skirtGeo.setAttribute('damp',new THREE.Float32BufferAttribute(skirtA,1));skirtGeo.setIndex(skirtI);
  const skirtMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,vertexShader:`attribute float damp;varying float fade;void main(){fade=damp;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying float fade;void main(){gl_FragColor=vec4(.11,.18,.16,fade);}`});
  const skirt=mesh(g,skirtGeo,skirtMat,0,-.001,0);skirt.castShadow=skirt.receiveShadow=false;
  const waterSkin=mat('#ffffff',{map,roughness:.73,metalness:.008,transparent:true,opacity:.83,depthWrite:false});
  waterSkin.onBeforeCompile=s=>{
    Object.assign(s.uniforms,wetUniforms);s.uniforms.poolPhase={value:seedPhase};
    s.vertexShader='varying vec3 wetWorld;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwetWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='uniform float poolPhase;varying vec3 wetWorld;\n'+wetReflectionGLSL+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 circle=vMapUv*2.-1.;float a=atan(circle.y,circle.x);
      float limit=.92+.067*sin(3.*a+poolPhase)+.043*sin(8.*a+.7)+.037*sin(13.*a+1.2);
      float radial=length(circle)/limit;
      float aggregate=wetHash(floor(wetWorld.xz*68.0));
      float rim=1.-smoothstep(.77+.024*aggregate,1.01,radial);
      float graze=1.-clamp(abs(normalize(cameraPosition-wetWorld).y),0.,1.);
      vec3 pulse=wetRain(wetWorld.xz);
      vec3 live=wetImage(wetWorld,pulse.xy,.65);
      vec3 base=diffuseColor.rgb*vec3(.75,.83,.84)+vec3(.016,.026,.027);
      float glass=(.73+.17*graze)*wetReady;
      outgoingLight=mix(base,live,glass)+pulse.z*vec3(.061,.083,.076);
      diffuseColor.a*=rim*(.69+.28*graze);
      #include <opaque_fragment>`);
  };
  waterSkin.customProgramCacheKey=()=>'shiomachi/still-puddle-v3';
  const o=mesh(g,geo,waterSkin);o.castShadow=false;o.renderOrder=1;


  const trim=[];for(let i=9;i<=20;i++){const a=TAU*i/N;const k=.92+.067*Math.sin(3*a+seedPhase)+.043*Math.sin(8*a+.7)+.037*Math.sin(13*a+1.2);trim.push([Math.cos(a)*w*.5*k,.0025,-Math.sin(a)*d*.5*k]);}
  path(g,trim,.0027,'#a8bcb0',15,5);
  const rings=[];for(let i=0;i<2;i++){
    const m=new THREE.MeshBasicMaterial({color:'#f0eccd',transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide});
    const dr=group(anim,x+w*(i?.21:-.16),floorY+.017,z+d*(i?-.05:.17));dr.rotation.x=-PI/2;
    for(const [a,b,start,arc] of [[.932,1,.1,TAU],[.63,.66,1.3,TAU*.91]]){const r=mesh(dr,new THREE.RingGeometry(a,b,40,1,start,arc),m);r.castShadow=r.receiveShadow=false;}
    dr.userData.pigment=m;rings.push(dr);
  }
  let bird=null;if(reflectLamp){
    const bMat=new THREE.MeshBasicMaterial({color:'#7a9b92',transparent:true,opacity:.25,depthWrite:false,side:THREE.DoubleSide});
    bird=triMesh(anim,[[-.21,0,0],[-.09,0,-.020],[0,0,.025],[.11,0,-.033],[.22,0,-.017],[.085,0,-.054],[-.008,0,-.012],[-.095,0,-.040]],[[0,1,7],[1,2,7],[7,2,6],[6,2,3],[3,4,5],[6,3,5]],bMat);bird.castShadow=bird.receiveShadow=false;
  }
  return(t,state)=>{
    wetClock.value=t;
    for(let i=0;i<2;i++){
      const beat=t*(.64+.06*i)+seedPhase+i*.45,u=beat%1,k=Math.floor(beat),s=.02+.155*u;
      const jitter=Math.sin(k*17.97+seedPhase*4+i*3.7);
      rings[i].position.x=x+w*((i?.18:-.18)+jitter*.085);rings[i].position.z=z+d*(.14*Math.sin(k*6.39-i*1.73));
      rings[i].scale.set(s,s,1);rings[i].userData.pigment.opacity=.32*Math.sin(u*PI)*(state.rain*.6+.4);
    }
    if(bird){
      const u=((t+3.9)%12)/12;bird.visible=u<.21;bird.position.set(x+(u/.21-.5)*w*.8,floorY+.019,z+Math.sin(u*8)*.12);bird.rotation.y=-.43;
      bird.material.opacity=.27*Math.sin(clamp(u/.21)*PI);
    }
  };
}
function strayGear(p){
  const oar=group(p,-11.31,floorY+.075,10.62);oar.rotation.y=-.25;
  rod(oar,[-.90,0,0],[.80,0,0],.022,'#aa8d63',8,.032);
  const blade=ball(oar,.75,.003,0,.26,.027,.090,'#ad966f');blade.rotation.y=.02;
  rod(oar,[-.90,0,0],[-.78,0,0],.029,'#837c60',7);
  ropeCoil(p,-10.83,floorY,9.49,.287,4);ropeCoil(p,-7.77,floorY,-.68,.238,4);
  // A wooden tally clipboard tied to the mesh basket.
  const sheet=group(p,-9.55,floorY+.012,-1.1);sheet.rotation.y=.30;
  box(sheet,0,.012,0,.30,.024,.41,'#9c896b');
  const chart=canvasTex(256,350,(c,w,h)=>{
    c.fillStyle='#e7dcb9';c.fillRect(0,0,w,h);text2(c,'水 揚 票',27,52,35,'#65786d');
    c.strokeStyle='#adb4a0';c.lineWidth=2;for(let i=0;i<9;i++){c.beginPath();c.moveTo(21,90+i*26);c.lineTo(230,90+i*26);c.stroke();}
    for(let i=0;i<3;i++){c.beginPath();c.moveTo(26+i*80,85);c.lineTo(26+i*80,300);c.stroke();}
    text2(c,'04 / 28',102,118,18,'#777e68');text2(c,'18.6',142,170,21,'#777e68');text2(c,'さば',29,171,20,'#777e68');
  });const q=plaque(sheet,0,.027,0,.270,.36,chart);q.rotation.x=-PI/2;box(sheet,0,.035,-.158,.115,.016,.042,'#89968b');
}
function shoreBaskets(p){
  function basket(x,z,r,h,angle){
    const g=group(p,x,floorY+.015,z);g.rotation.y=angle;const shades=['#b69b70','#c5ae84','#9d8e67','#b19f79'];
    function pt(a,v,extra=0){const rr=r*(.77+.23*Math.sin(v*PI*.72))+extra;return V(Math.cos(a)*rr,v*h,Math.sin(a)*rr*.84);}
    const base=cyl(g,0,.018,0,r*.79,r*.68,.039,'#9f906e',20);base.scale.z=.84;
    for(let j=0;j<22;j++){
      const a=j*TAU/22,pts=[];for(let k=0;k<=5;k++){pts.push(pt(a+.025*Math.sin(k*PI*.5),k/5));}
      path(g,pts,.012,shades[j%4],8,4);
    }
    for(let k=0;k<10;k++){
      const pts=[],v=.077+k*.097;
      for(let j=0;j<44;j++){const a=j*TAU/44;pts.push(pt(a,v+.008*Math.sin(a*10),.008*Math.cos(a*11+k*PI)));}
      path(g,pts,k===9?.018:.010,k===9?'#a99a70':shades[(k+2)%4],50,5,true);
    }
    for(const s of [-1,1]){
      path(g,[[s*r*.94,h*.68,-.095],[s*r*1.07,h*.99,-.076],[s*r*1.095,h*1.08,0],[s*r*1.06,h*.97,.08],[s*r*.93,h*.69,.095]],.017,'#998b67',12,5);
    }return g;
  }
  function glassFloat(g,x,y,z,r,pigment){
    const f=group(g,x,y,z);f.rotation.z=(random()-.5)*.5;f.rotation.x=(random()-.5)*.44;
    const enamel=mat(pigment,{roughness:.22});ball(f,0,0,0,r,r*.98,r,enamel);
    cyl(f,0,r*.92,0,r*.18,r*.25,r*.14,'#819b86',10);
    const twine='#a9956b';
    for(let n=0;n<6;n++){
      const pts=[];const a=n*TAU/6;
      for(let k=0;k<=8;k++){const t=(.12+.75*k/8)*PI,ph=a+.088*Math.sin(k*PI*.5);
        pts.push([r*1.01*Math.sin(t)*Math.cos(ph),r*.99*Math.cos(t),r*1.01*Math.sin(t)*Math.sin(ph)]);}
      path(f,pts,.006,twine,11,4);
    }
    for(const yy of [-.37,.22,.75])ring(f,0,r*yy,0,r*Math.sqrt(1-yy*yy),.0056,twine,'y');
    const spec=ball(f,-r*.37,r*.48,r*.81,r*.15,r*.058,r*.019,'#cddbba');spec.rotation.z=-.52;
  }
  const floats=basket(-11.81,7.89,.37,.39,.32);
  glassFloat(floats,-.11,.31,-.07,.136,'#83a998');glassFloat(floats,.14,.32,-.055,.129,'#9db49e');
  glassFloat(floats,-.005,.35,.13,.145,'#83a6a1');glassFloat(floats,-.068,.47,-.044,.119,'#90b7a5');
  const net=basket(-12.15,7.14,.34,.345,-.17);
  for(let j=0;j<9;j++){
    const pts=[];for(let k=0;k<=24;k++){const a=k/24*TAU;const rr=.217-j*.006;
      pts.push([.020*Math.cos(j)+rr*Math.cos(a),.216+j*.014+.029*Math.sin(3*a+j*.64),.014*j/9+rr*.83*Math.sin(a)]);}
    path(net,pts,.015,j%2?'#76998a':'#638774',28,5,true);
  }
  const straps=[];for(let j=0;j<5;j++){const v=j/4;straps.push([.07+.15*v,.38-.18*v*v,.14+.18*v]);}
  path(net,straps,.014,'#ae9371',11,5);
  for(let k=0;k<3;k++){const f=k/2;ball(net,.07+.15*f,.38-.18*f*f,.14+.18*f,.054,.034,.035,k%2?'#c4a471':'#bd8868');}
  const bundle=group(p,-12.27,floorY,5.93);bundle.rotation.y=.27;
  // Four bamboo marker poles dry in a short dockside sleeve. The cloth tails have gone pale with salt.
  const sleeve=cyl(bundle,0,.24,0,.135,.157,.45,'#839182',14,true);sleeve.rotation.z=.018;ring(bundle,0,.467,0,.137,.013,'#b8b9a3','y');
  for(let j=0;j<4;j++){
    const a=j*1.78,h=1.38+j*.18,low=V(Math.cos(a)*.065,.18,Math.sin(a)*.065),top=V(Math.cos(a)*.21,h,Math.sin(a)*.20);
    rod(bundle,low,top,.022,j%2?'#baa077':'#9a8766',7,.014);
    const topBit=low.clone().lerp(top,.88),ac= j%2?'#aa7962':'#acaa87';rod(bundle,topBit,top,.017,ac,8,.015);
    for(let k=2;k<=4;k++){const x=low.clone().lerp(top,k*.18),y=x.clone().add(V(0,.025,0));rod(bundle,x,y,.023,'#978666',6);}
    if(j===2||j===3){
      const u=top.clone().add(V(.012,-.028,0));
      triMesh(bundle,[u.toArray(),u.clone().add(V(.20,-.022,.034)).toArray(),u.clone().add(V(.265,-.154,.072)).toArray(),u.clone().add(V(.122,-.112,.065)).toArray(),u.clone().add(V(0,-.12,0)).toArray()],[[0,1,4],[1,3,4],[1,2,3]],j===3?'#c6af7d':'#ad8d73');
    }
  }
}
function drains(p){
  const x=-9.39,z=4.29,cover=canvasTex(384,384,(c,w,h)=>{
    c.translate(w/2,h/2);c.fillStyle='#929a8c';c.fillRect(-w/2,-h/2,w,h);
    for(const [r,color,th]of [[178,'#66786f',8],[170,'#b2b5a0',4],[160,'#73867b',5],[147,'#a3ae99',5],[139,'#73867b',3],[65,'#728679',5],[57,'#abb49d',3]]){
      c.beginPath();c.arc(0,0,r,0,TAU);c.strokeStyle=color;c.lineWidth=th;c.stroke();
    }
    for(let i=0;i<28;i++){const a=i/28*TAU;c.save();c.rotate(a);c.strokeStyle='#77897d';c.lineWidth=6;c.beginPath();c.moveTo(84,-7);c.lineTo(129,9);c.stroke();c.strokeStyle='#b1b7a3';c.lineWidth=2;c.beginPath();c.moveTo(84,-11);c.lineTo(129,5);c.stroke();c.restore();}
    fishMark(c,0,0,40,'#657e70');text2(c,'しおまち',0,115,17,'#5f756a','600',undefined,'center');
  });
  const lip=cyl(p,x,floorY+.009,z,.344,.355,.017,'#8c998a',36),disc=mesh(p,new THREE.CircleGeometry(.332,48),mat('#ffffff',{map:cover,roughness:.50}),x,floorY+.020,z);disc.rotation.x=-PI/2;
  for(const z0 of [5.30,8.44]){
    const g=group(p,-12.58,floorY+.004,z0);box(g,0,.003,0,.232,.014,.76,'#839186');box(g,0,.011,0,.178,.007,.705,'#676f61');
    for(let j=0;j<12;j++){box(g,0,.018,-.327+j*.059,.184,.009,.031,'#929a89');}
    box(g,0,.021,0,.016,.009,.67,'#839487');
  }
}
function fallingDrops(anim,sources){
  const droplets=sources.map((src,i)=>{
    const d=ball(anim,0,0,0,.009,.018,.009,mat('#f0e8c2',{emissive:'#80784d',emissiveIntensity:.16}));d.castShadow=false;return {d,...src,id:i};
  });
  return(t,state)=>{for(const {d,pos,fall,id}of droplets){
    const period=2.35+.56*id,clock=((t+id*.69)%period),ft=Math.sqrt(2*fall/7);
    d.visible=clock<ft;if(d.visible){d.position.set(pos.x-.031*clock*clock,pos.y-3.5*clock*clock,pos.z+.006*clock);d.scale.y=.018+.017*clock/ft;}
  }};
}

export function buildQuay(ctx){
  seed=4927;
  const fixed=group(ctx.scene),actors=group(ctx.scene);fixed.name='汐待・波止場';actors.name='波止場の暮らし';
  const updates=[],drops=[];
  portSign(fixed);slipway(fixed);dinghy(fixed);
  instrumentCases(fixed);umbrella(fixed,drops);strayGear(fixed);
  winch(fixed);crates(fixed);shoreBaskets(fixed);drains(fixed);
  const lights=[addLamp(fixed,-11.82,8.79,.28,3.82),addLamp(fixed,-11.69,-2.96,.23,3.61),addLamp(fixed,7.28,-5.62,-.62,3.91)];
  for(let i=0;i<2;i++){
    const a=lights[i].wire,b=lights[i+1].wire;
    const m=[mix(a[0],b[0],.5),mix(a[1],b[1],.5)-(i?.56:.48),mix(a[2],b[2],.5)-(i?.13:0)];
    buntingWire(fixed,[a,m,b]);
  }
  for(const item of lights)drops.push({pos:item.lip,fall:item.lip.y-floorY-.012});
  for(const [i,x]of [-5.85,-1.7,1.2,5.65,8.1].entries())bollard(fixed,x,-4.27,1,i===1||i===4);
  for(const [i,z]of [-1.4,2.35,6.4].entries())bollard(fixed,-7.25,z,0,i===2);
  updates.push(buildCat(actors),telltale(fixed,actors),netRack(fixed,actors),numberedBuoys(actors),
    puddle(fixed,actors,-9.79,7.69,1.84,.79,.3,true),
    puddle(fixed,actors,-8.57,-2.47,1.67,.60,1.3,false),fallingDrops(actors,drops));
  bakeOpaque(fixed);
  return function update(t,state){wetUniforms.wetAmount.value=state.rain;for(const fn of updates)fn(t,state);};
}

