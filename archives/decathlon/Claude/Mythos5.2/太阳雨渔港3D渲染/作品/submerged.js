import {T,V,clamp,rng,material,group,mesh,box,cyl,beam,path,hoop,instance,canvasMap} from './model.js';

const TAU=Math.PI*2, clock={value:0}, sunWater={value:1};
const lerp=T.MathUtils.lerp;
const H=(x,z)=>-1.974+.136*Math.sin(.58*x+z*.19)+.075*Math.sin(z*.72-x*.33)+.057*Math.sin(x*.82-z*.45)+.025*Math.sin(z*2+x*.5);
const C=s=>new T.Color(s);
const shadePalette=['#9daea1','#b2b3a0','#c0bc9f','#8faaa0','#aaa99b','#b9bcaf','#94a49d'];
const vsWorld=`
vec4 reefCoord=vec4(transformed,1.0);
#ifdef USE_INSTANCING
 reefCoord=instanceMatrix*reefCoord;
#endif
reefW=(modelMatrix*reefCoord).xyz;
`;
const underFunctions=`
uniform float reefTime;uniform float reefSun;varying vec3 reefW;
float reefHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float reefNoise(vec2 p){vec2 k=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(reefHash(k),reefHash(k+vec2(1,0)),f.x),mix(reefHash(k+vec2(0,1)),reefHash(k+vec2(1)),f.x),f.y);}
float wetLight(vec2 p){
 float t=reefTime*.18;
 vec2 a=p*1.60;
 a+=vec2(.37*sin(a.y*1.17+t)+.15*sin(a.x*1.32-t*.57),.28*sin(a.x*1.27-t*.65)+.15*cos(a.y*1.32+t*.4));
 vec2 base=floor(a),f=fract(a);float m1=5.,m2=5.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 k=vec2(float(i),float(j));vec2 key=base+k;
  float r=reefHash(key),s=reefHash(key+vec2(11.81,4.37));
  vec2 ft=k+.5+.30*vec2(sin(TAU0*r+t*.64),cos(TAU0*s-t*.71))-f;
  float dd=dot(ft,ft);if(dd<m1){m2=m1;m1=dd;}else m2=min(m2,dd);
 }
 float edge=max(0.,m2-m1);
 float fil=1.-smoothstep(.018,.105,edge);
 float bloom=1.-smoothstep(.03,.25,edge);
 float breakup=.16+.84*smoothstep(.14,.77,reefNoise(p*.93+vec2(t*.16,-t*.12)));
 return (fil*.72+bloom*.28)*breakup*reefSun;
}
`.replaceAll('TAU0','6.2831853');
const sandColour=`
vec2 st=reefW.xz;float grain=reefNoise(st*62.);
float detail=1.-smoothstep(.009,.054,max(fwidth(st.x),fwidth(st.y)));
float bank=reefNoise(st*.44+.6*reefNoise(st*.88)),fines=reefNoise(st*3.4+.8*bank);
float ribs=sin(st.y*9.4+st.x*2.9+2.*sin(st.x*.68+st.y*.24)+1.5*reefNoise(st*.7));
float ripple=smoothstep(.15,.97,ribs)*smoothstep(.31,.70,bank);
diffuseColor.rgb*=.88+.16*fines+.065*ripple+(grain-.47)*(.072+.067*detail);
float chip=step(.975,reefHash(floor(st*79.4)))*detail;
diffuseColor.rgb+=chip*vec3(.078,.073,.048);
float dark=step(.972,reefHash(floor((st+.473)*96.)))*detail;
diffuseColor.rgb-=dark*vec3(.023,.022,.015);
`;
const rockColour=`
vec2 st=reefW.xz+reefW.y*vec2(.49,.76);
float old=reefNoise(st*3.4+reefNoise(st*1.2)*.84);
diffuseColor.rgb*=.83+.26*old+.046*reefNoise(st*22.);
float vein=(1.-smoothstep(.012,.067,abs(sin(st.y*15.+st.x*7.+3.2*reefNoise(st*2.7)))))*smoothstep(.4,.76,old);
diffuseColor.rgb+=.023*vein*vec3(1.,.96,.76);
`;
const ironColour=`
vec2 st=reefW.xz*vec2(1.3,1.)+reefW.y*1.62;
float coarse=reefNoise(st*8.1),fine=reefNoise(st*61.);
float oxide=smoothstep(.52,.79,coarse+.19*(fine-.5));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.255,.180,.105),.64*oxide);
diffuseColor.rgb*=.82+.26*fine;diffuseColor.rgb+=.025*smoothstep(.81,.97,fine);
`;
function seabedFinish(base,kind='plain',opts={}){
 const m=material(base,opts);
 m.onBeforeCompile=s=>{
  s.uniforms.reefTime=clock;s.uniforms.reefSun=sunWater;
  s.vertexShader='varying vec3 reefW;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+vsWorld);
  s.fragmentShader=underFunctions+'\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+
    (kind==='sand'?sandColour:kind==='rock'?rockColour:kind==='iron'?ironColour:'')+
    '\nfloat caust=wetLight(reefW.xz+reefW.y*vec2(.12,.17));diffuseColor.rgb=diffuseColor.rgb*(.97+.12*caust)+caust*vec3(.039,.064,.047);');
 };
 m.customProgramCacheKey=()=> 'shiomachi/submerged/'+kind;
 return m;
}
function ground(still,random){
 const sand=seabedFinish('#ffffff','sand',{vertexColors:true,roughness:.80,metalness:0});
 for(const [a,b,c,d]of [[-7.13,13,-4.17,13],[7,13,-13,-4.16]]){
  const geo=new T.PlaneGeometry(b-a,d-c,Math.ceil((b-a)*1.9),Math.ceil((d-c)*1.9));geo.rotateX(-Math.PI/2);geo.translate((a+b)/2,0,(c+d)/2);
  const pos=geo.attributes.position,color=[];
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),z=pos.getZ(i),h=H(x,z);pos.setY(i,h);
   const deposition=clamp(.50+.24*Math.sin(x*.70+z*.42)+.17*Math.sin(z*1.03-x*.31)+.09*Math.sin(x*.97+z*1.11));
   const tint=C('#82a79e').lerp(C('#c9c5a7'),deposition).lerp(C('#a9b897'),.07+.048*Math.cos(z+x));
   color.push(tint.r,tint.g,tint.b);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));geo.computeVertexNormals();mesh(still,geo,sand);
 }
}
function smoothStone(type){
 const random=rng(7300+type*41),geo=new T.SphereGeometry(1,14,9),pos=geo.attributes.position,col=[];
 const phase=random()*TAU,shift=random()*TAU;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),theta=Math.atan2(z,x);
  const scallop=1+.105*Math.sin(3*theta+phase)*(1-y*y)+.060*Math.cos(x*3+z*2.5+shift)+.08*x*y;
  const rockType=type%3,shape=n=>Math.sign(n)*Math.pow(Math.abs(n),rockType===0?.70:rockType===1?1.04:.88);
  const X=shape(x)*scallop*(1+.13*y)+.08*z*z+.08*x*z, Z=shape(z)*(scallop+.065*Math.sin(x*3+shift))+(rockType===1?.13*x*y:0);
  const sy=rockType===0?Math.min(.68,y)*.81:rockType===2?Math.min(.86,y):y;
  const Y=Math.sign(sy)*Math.pow(Math.abs(sy),rockType===0?.44:.75)+.16*x-.063*z*z+.045*Math.cos(theta*3+phase)*(1-y*y);
  pos.setXYZ(i,X,Y,Z);
  const s=.85+.13*clamp(.43+.26*y+.20*Math.sin(x*2.8+z*2.6+phase)+.10*Math.cos(z*5.6+y*2.7));
  col.push(s*.985,s,s*.977);
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.computeVertexNormals();return geo;
}
function stones(still,random){
 const buckets=Array.from({length:7},()=>[]),m=seabedFinish('#ffffff','rock',{vertexColors:true,roughness:.86,metalness:0});
 const safe=(x,z)=>x> -6.91&&x<12.82&&z> -3.85&&z<12.78&&Math.hypot((x-5.77)*.91,z-11.74)>1.49&&Math.hypot(x-2.0,z-10.65)>.85;
 function pebble(x,z,r,wide,colour){
  if(!safe(x,z))return;
  const k=Math.floor(random()*7),sY=r*(.28+random()*.45),rot=random()*TAU;
  buckets[k].push({p:[x,H(x,z)+sY*(.01+random()*.27),z],s:[r*(1.10+wide),sY,r*(.65+random()*.42)],r:[(random()-.5)*.38,rot,(random()-.5)*.29],c:colour});
 }
 // Long low shingle deposits have a large stone at the upstream end and a tapered tail of grit.
 const shoals=[[-5.7,10.8,1.3],[-3.2,7.3,1.3],[-4.5,2.5,1.0],[.05,10.8,.84],[3.1,7.8,.80],[7.6,11.2,.87],[9.15,7.18,1.3],[11.52,9.6,1.4],[11.5,3.2,1.45],[8.1,3.2,1.18],[3.2,1.2,1.45],[-2.3,-1.3,1.39],[3.4,-.73,.72],[6.5,5.33,.79],[-.7,4.6,.79],[11.7,-2.8,1.5]];
 for(const [x,z,size] of shoals){
  const a=random()*TAU,stretch=1.3+random()*.72;
  for(let i=0;i<6+size*6;i++){const f=random(),u=(f-.43)*stretch,v=(random()-.5)*.78;
   const xx=x+u*Math.cos(a)-v*Math.sin(a),zz=z+u*Math.sin(a)+v*Math.cos(a),r=(.06+Math.pow(random(),1.5)*.30)*size*(1.18-f*.5);
   pebble(xx,zz,r,random()*.32,shadePalette[Math.floor(random()*shadePalette.length)]);
  }
  for(let i=0;i<11;i++){const u=(random()-.45)*2.55,v=(random()-.5)*1.0;
   pebble(x+u*Math.cos(a)-v*Math.sin(a),z+u*Math.sin(a)+v*Math.cos(a),.023+random()*.065,random()*.25,shadePalette[Math.floor(random()*7)]);
  }
 }
 for(let i=0;i<74;i++){const x=random()*18.8-6.3,z=random()*15.6-3.05;pebble(x,z,.04+random()*.112,random()*.3,shadePalette[Math.floor(random()*7)]);}
 for(let i=0;i<buckets.length;i++)instance(still,smoothStone(i),m,buckets[i]);
}
function triGeo(v,idx,col){
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(v.flat(),3));geo.setIndex(idx.flat());
 if(col)geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.computeVertexNormals();return geo;
}
function scallop(){
 const v=[],ix=[],col=[],N=24,M=6;
 for(let k=0;k<=M;k++)for(let j=0;j<=N;j++){
  const f=k/M,a=(j/N-.5)*2.04,r=(.19+.81*f)*(1+.04*Math.sin(j/N*Math.PI*22)*f);
  const ripple=Math.cos(j/N*Math.PI*22),x=Math.sin(a)*r,z=Math.cos(a)*r-.54;
  v.push([x,.18*Math.sin(f*Math.PI*.84)+.038*ripple*f,z]);
  const c=C('#d5cbb3').lerp(C('#a8927f'),.21*(1-f)+.107*(1+ripple));col.push(c.r,c.g,c.b);
  if(j<N&&k<M){const n=k*(N+1)+j;ix.push([n,n+N+1,n+1],[n+1,n+N+1,n+N+2]);}
 }return triGeo(v,ix,col);
}
function mussel(){
 const geo=new T.SphereGeometry(1,12,8),po=geo.attributes.position,c=[];
 for(let i=0;i<po.count;i++){const x=po.getX(i),y=po.getY(i),z=po.getZ(i),k=.63+.32*(z+1)*.5;po.setXYZ(i,x*k,y*(.30+.10*k),z);
 const colour=C('#788980').lerp(C('#b0b4a1'),.35+.22*y+.14*Math.sin((z+1)*23));c.push(colour.r,colour.g,colour.b);}
 geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.computeVertexNormals();return geo;
}
function chipsAndStars(still,random){
 const fan=[],mussels=[],chips=[],s=seabedFinish('#ffffff','plain',{side:T.DoubleSide,vertexColors:true,roughness:.81});
 for(let j=0;j<27;j++){
  const cx=-6.3+random()*18.3,cz=-3.1+random()*15.4;
  for(let k=0;k<8;k++){
   const x=cx+(random()-.5)*1.12,z=cz+(random()-.5)*.81;if(x< -6.93||x>12.84||z>12.84)continue;
   const sz=.027+random()*.075,rot=[(random()-.5)*.37,random()*TAU,(random()-.5)*.31],p=[x,H(x,z)+sz*.13,z];
   const d={p,s:[sz,sz*.70,sz],r:rot};
   if(k%4===0)fan.push(d);else if(k%3===0)mussels.push({...d,s:[sz*.80,sz*.55,sz*1.2]});
   else chips.push({p,s:[sz*.54,sz*.13,sz*.68],r:rot,c:random()<.5?'#d0c7ac':'#b9bfad'});
  }
 }
 instance(still,scallop(),s,fan);instance(still,mussel(),s,mussels);instance(still,new T.DodecahedronGeometry(1,0),seabedFinish('#ffffff'),chips);
 const starGeo=(phase)=>{
  const verts=[[0,.085,0]],idx=[],cc=[];const base=C('#ba8f72');cc.push(base.r,base.g,base.b);
  for(let k=0;k<4;k++)for(let j=0;j<50;j++){
   const a=j/50*TAU+phase,f=(k+1)/4,arm=.24+.75*Math.pow(.5+.5*Math.cos(5*(a-phase)),2.8),r=f*arm;
   verts.push([r*Math.cos(a)+.07*f*f*Math.sin(a*2),.085*(1-f)*(1-.6*f)+.021*Math.max(0,Math.cos(5*(a-phase)))*f, r*Math.sin(a)]);
   const c=C('#ad8168').lerp(C('#d2b48a'),.21+.47*Math.pow(Math.max(0,Math.cos(5*(a-phase))),6)*(1-f*.7));cc.push(c.r,c.g,c.b);
   const m=1+k*50+j,n=1+k*50+(j+1)%50;if(k===0)idx.push([0,n,m]);else idx.push([m-50,n-50,m],[n-50,n,m]);
  }return triGeo(verts,idx,cc);
 };
 const stMat=seabedFinish('#ffffff','plain',{vertexColors:true,side:T.DoubleSide});
 for(const [x,z,r,ang]of [[3.32,11.67,.217,.41],[-2.94,10.97,.17,.12],[9.43,7.90,.154,.63]]){
  const star=mesh(still,starGeo(ang),stMat,x,H(x,z)+.023,z);star.scale.setScalar(r);
 }
}


function tyreTexture(){
 return canvasMap(1024,256,(c,w,h)=>{
  c.fillStyle='#525e58';c.fillRect(0,0,w,h);const r=rng(8601);
  for(let i=0;i<12000;i++){const x=r()*w,y=r()*h;c.fillStyle=i%5?'rgba(25,45,43,.14)':'rgba(181,175,133,.23)';c.fillRect(x,y,.5+r()*2,.6+r()*1.6);}
  for(let j=-1;j<36;j++){
   const x=j*w/34;c.strokeStyle='#384743';c.lineWidth=4.4;c.lineCap='round';
   for(const b of [0,1]){const y=122+b*23;c.beginPath();c.moveTo(x,y);c.lineTo(x+11,y+10);c.lineTo(x+8,y+17);c.stroke();}
   c.strokeStyle='#717970';c.lineWidth=1.6;c.beginPath();c.moveTo(x+2,120);c.lineTo(x+13,130);c.stroke();
  }
  for(const y of [44,52,68,105,111,138,160,168,188,206]){c.strokeStyle=y%2?'#6a7469':'#45524c';c.lineWidth=y===138?3.5:1.8;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
  c.textBaseline='middle';c.font='700 17px Arial';c.fillStyle='#768074';c.fillText('SHIOMACHI     6.00 – 12',78,84);c.fillText('SHIOMACHI     6.00 – 12',613,84);
  c.fillStyle='#4a5652';c.font='11px Arial';c.fillText('4   PLY   RATING',315,89);c.fillText('4   PLY   RATING',843,89);
  // Salt bleaching and pits are concentrated on the shoulder which sat against the old quay wall.
  for(let i=0;i<140;i++){const u=(r()+r()+r())/3,x=w*(.44+.48*u),y=52+r()*113,sz=2+r()*14;c.fillStyle=i%3?'rgba(129,139,111,.16)':'rgba(123,111,79,.24)';c.beginPath();for(let k=0;k<8;k++){const a=k*TAU/8,rr=sz*(.24+.76*r()),px=x+Math.cos(a)*rr,py=y+Math.sin(a)*rr*.52;if(k)c.lineTo(px,py);else c.moveTo(px,py);}c.closePath();c.fill();}
  for(let i=0;i<26;i++){const x=r()*w,y=70+84*r();c.strokeStyle='rgba(39,51,47,.50)';c.lineWidth=.8;c.beginPath();c.moveTo(x,y);c.lineTo(x+2,y+2);c.lineTo(x+1.3,y+5);c.lineTo(x+4,y+7);c.stroke();}
  for(let i=0;i<90;i++){const x=r()*w,y=r()*h;c.lineWidth=.6;c.strokeStyle='rgba(191,180,141,.22)';c.beginPath();c.moveTo(x,y);c.lineTo(x+3+r()*14,y+1+r()*1.4);c.stroke();}
 });
}
function buriedFinds(still,clumps,random){
 const rust=seabedFinish('#69716a','iron',{roughness:.90}),iron=seabedFinish('#596c68','iron',{roughness:.92}),barnacle=seabedFinish('#c1c5ac','plain',{roughness:.88}),mouth=material('#748778');
 const tx=2.06,tz=10.60,frame=group(still,tx,H(tx,tz)+.102,tz);
 frame.rotation.set(.29,-.38,-.17);
 const profile=[[.320,-.088],[.358,-.128],[.47,-.147],[.547,-.132],[.597,-.095],[.614,-.042],[.616,.023],[.604,.071],[.574,.113],[.526,.142],[.459,.151],[.373,.129],[.322,.097],[.312,.066],[.309,-.059],[.320,-.088]].map(([a,b])=>new T.Vector2(a,b));
 const rubber=seabedFinish('#ffffff','plain',{map:tyreTexture(),roughness:.82,metalness:0});
 mesh(frame,new T.LatheGeometry(profile,72),rubber);
 const mould=seabedFinish('#667168');for(const [r,y] of [[.338,.112],[.357,.123],[.497,.146]])hoop(frame,0,y,0,r,.006,mould,'xz',64);
 function shells(obj,spots){
  for(const [x,y,z,sz]of spots){const a=cyl(obj,x,y+sz*.13,z,sz*.57,sz,sz*.52,barnacle,7);a.rotation.z=.15;
   cyl(obj,x,y+sz*.418,z,sz*.30,sz*.30,sz*.032,mouth,7);}
 }
 const limps=[];for(let i=0;i<28;i++){const a=1.37+random()*.98,r=.347+random()*.159;limps.push([r*Math.cos(a),.144,r*Math.sin(a),.012+random()*.027]);}
 shells(frame,limps);
 frame.updateWorldMatrix(true,true);
 for(const a of [2.37,2.65,.88]){
  const v=V(Math.cos(a)*.49,.13,Math.sin(a)*.49).applyMatrix4(frame.matrixWorld);
  clumps.push({x:v.x,z:v.z,y:v.y,n:4,h:.14,type:2,spread:.065});
 }
 const ax=5.73,az=11.69;
 const anchor=group(still,ax,H(ax,az)+.039,az),hx=(H(ax+.04,az)-H(ax-.04,az))/.08,hz=(H(ax,az+.04)-H(ax,az-.04))/.08;
 anchor.quaternion.setFromUnitVectors(V(0,1,0),V(-hx,1,-hz).normalize());anchor.rotateY(-.54);
 // A forged kedge anchor. The square shank, crown, arms and pointed flukes are one continuous silhouette.
 const sec=[[-.64,.057,.063],[-.52,.071,.073],[-.32,.058,.063],[.18,.043,.056],[.52,.040,.060],[.62,.047,.057]],v=[],idx=[];
 for(let j=0;j<sec.length;j++){const [x,w,h]=sec[j];
  v.push([x,.071+h,0],[x,.071+h*.42,w],[x,.071-h*.38,w],[x,.071-h,0],[x,.071-h*.38,-w],[x,.071+h*.42,-w]);
  if(j<sec.length-1)for(let k=0;k<6;k++){const a=j*6+k,b=j*6+(k+1)%6;idx.push([a,b,a+6],[b,b+6,a+6]);}
 }
 mesh(anchor,triGeo(v,idx),iron);
 for(const side of [-1,1]){
  path(anchor,[[-.53,.069,0],[-.62,.076,.090*side],[-.65,.083,.244*side],[-.58,.095,.372*side],[-.43,.125,.474*side]],.052,iron,8,18);
  const verts=[[-.59,.11,.39*side],[-.43,.154,.416*side],[-.135,.138,.535*side],[-.42,.10,.591*side],[-.57,.083,.49*side],[-.455,.188,.49*side],[-.455,.084,.49*side]];
  const faces=[[0,1,5],[1,2,5],[2,3,5],[3,4,5],[4,0,5],[1,0,6],[2,1,6],[3,2,6],[4,3,6],[0,4,6]];
  const palm=mesh(anchor,triGeo(verts,faces),iron);palm.material.side=T.DoubleSide;
 }
 path(anchor,[[.312,.083,-.449],[.337,.13,-.362],[.337,.13,-.17],[.337,.13,.10],[.331,.12,.36],[.293,.097,.444]],.030,rust,8,21);
 for(const z of [-.445,.444]){const o=mesh(anchor,new T.SphereGeometry(.048,10,8),rust,.301,.099,z);o.scale.y=.82;}
 const shackle=hoop(anchor,.667,.083,0,.087,.027,iron,'xz',32);shackle.scale.x=1.14;
 beam(anchor,[.581,.107,-.076],[.581,.107,.076],.021,rust,8);
 shells(anchor,[[-.48,.142,.02,.022],[-.49,.14,-.021,.025],[-.52,.14,.032,.017],[.327,.157,-.13,.018],[-.58,.123,.29,.018]]);
 anchor.updateWorldMatrix(true,true);
 for(const f of [[-.57,.11,-.29],[-.34,.115,.52]]){const a=V(...f).applyMatrix4(anchor.matrixWorld);clumps.push({x:a.x,z:a.z,y:a.y,n:3,h:.10,type:2,spread:.034});}
 const eye=V(.685,.081,0).applyMatrix4(anchor.matrixWorld);
 const chainTrack=new T.CatmullRomCurve3([eye,V(eye.x+.50,0,eye.z+.19),V(eye.x+1.05,0,eye.z+.10),V(eye.x+1.77,0,eye.z-.42),V(eye.x+2.43,0,eye.z-.45),V(eye.x+3.06,0,eye.z-.18),V(eye.x+3.67,0,eye.z-.35)].map(a=>V(a.x,0,a.z)),false,'centripetal');
 const profile2=[];for(let j=0;j<16;j++){const a=j/16*TAU;profile2.push(V(Math.cos(a)*.116,0,Math.sin(a)*.058));}
 const ringGeo=new T.TubeGeometry(new T.CatmullRomCurve3(profile2,true,'centripetal'),34,.0175,7,true);
 const mats=[iron,rust,iron,rust,iron],count=Math.ceil(chainTrack.getLength()/.165);
 for(let j=0;j<count;j++){const u=(j+.53)/count,v=chainTrack.getPointAt(u),d=chainTrack.getTangentAt(u),rise=j%2?.058:.033;
  const y=lerp(eye.y,H(v.x,v.z)+rise,Math.min(1,u*14));
  const link=mesh(still,ringGeo,mats[j%5],v.x,y,v.z);link.rotation.order='YXZ';link.rotation.y=Math.atan2(-d.z,d.x);link.rotation.x=j%2?1.08+.15*Math.sin(j*2.4):.17*Math.sin(j*2.9);
 }
 clumps.push({x:8.84,z:11.62,y:H(8.84,11.62)+.028,n:5,h:.21,type:2,spread:.08});
}
function grassMeadows(mov,random,attached){
 const pts=[],cols=[],ix=[],sway=[],ns=[];
 const tint=[['#447f74','#79a28d','#599582','#729e85'],['#76957d','#9cab7f','#87a08a'],['#7e8863','#a09b6f','#849879','#9e986a']];
 function leaf(x,y,z,height,w,dir,bend,type,phase){
  const n=type===1?11:8,base=pts.length/3,dx=Math.cos(dir),dz=Math.sin(dir),c=C(tint[type][Math.floor(random()*tint[type].length)]);
  const fold=(.34+random()*.99)*(random()<.5?-1:1),wave=.08+random()*.13;
  for(let j=0;j<=n;j++){
   const f=j/n,roundTip=1-Math.pow(Math.max(0,(f-.83)/.17),1.3);
   const width=w*(type===0?.53+.42*Math.sin(f*Math.PI*.82):.44+.67*Math.sin(f*Math.PI*.94))*(.045+.955*roundTip)*(type===1?1+.21*Math.sin(f*16+phase):1);
   const sag=height*(f-(.12+.24*bend)*f*f*f),curve=bend*height*(f*f+.2*Math.sin(3*f)*f);
   const wdir=dir+Math.PI*.5+fold*f+.29*Math.sin(f*3+phase),px=x+dx*curve+Math.cos(dir+.75)*height*wave*Math.sin(f*Math.PI)*f,pz=z+dz*curve+Math.sin(dir+.75)*height*wave*Math.sin(f*Math.PI)*f;
   for(let k=-1;k<=1;k++){
    const rid=k===0?width*.19:0;
    pts.push(px+Math.cos(wdir)*width*k+dx*rid,y+sag+.13*width*Math.cos(f*7+phase)*k,pz+Math.sin(wdir)*width*k+dz*rid);
    const lit=.65+.39*f+(k===0?.11:-.018)+.030*Math.sin(f*8+phase);
    const tip=f>.82?(f-.82)*.30:0;cols.push(c.r*lit+tip*.20,c.g*lit+tip*.105,c.b*lit+tip*.018);sway.push(f*f*height,phase);
   }
   if(j<n){const a=base+j*3;ix.push(a,a+3,a+1,a+1,a+3,a+4,a+1,a+4,a+2,a+2,a+4,a+5);}
  }
 }
 const clusters=[[-6,8.0,.67,13,0],[-5.3,4.9,.5,8,1],[-2.36,9.6,.48,9,0],[-.2,11.50,.44,8,1],[2.55,9.85,.34,11,0],[3.42,7.72,.70,15,0],[5.76,9.66,.38,8,1],[7.15,10.68,.43,10,0],[10.35,11.35,.61,13,0],[11.52,8.55,.53,10,1],[10.32,5.99,.77,12,0],[11.25,2.96,.58,11,1],[6.10,3.55,.61,11,0],[4.14,.56,.55,8,0],[.54,2.10,.65,12,0],[-3.06,.84,.55,9,1],[-5.06,-1.66,.71,10,0],[11.68,-6.84,.51,9,1]];
 const all=clusters.map(([x,z,h,n,type])=>({x,z,y:H(x,z),h,n,type,spread:.52}));
 for(let i=0;i<20;i++){const x=-6.67+random()*18.83,z=-3.03+random()*15.6;all.push({x,z,y:H(x,z),h:.11+random()*.21,n:3+Math.floor(random()*4),type:i%3===0?1:0,spread:.22});}
 for(let i=0;i<11;i++){const z=-3.4+random()*15.8;all.push({x:-6.76,z,y:-1.60+random()*.11,h:.49+random()*.31,n:7,type:i%3===0?1:0,spread:.20});}
 all.push(...attached);
 for(const patch of all){
  const bearing=.36+random()*.91,ph=random()*TAU;
  for(let j=0;j<patch.n;j++){const dx=(random()-.5)*patch.spread,dz=(random()-.5)*patch.spread,x=patch.x+dx,z=patch.z+dz,h=patch.h*(.49+random()*.77),w=(patch.type===1?.095:patch.type===2?.037:.037)*(.65+random()*.64);
   const y=patch.y+(patch.spread>.2?H(x,z)-H(patch.x,patch.z):0);
   leaf(x,y-.018,z,h,Math.min(w,h*(patch.type===1?.153:.095)),bearing+(random()-.5)*3.1,.29+random()*.96,patch.type,ph+random()*.79);
  }
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setAttribute('color',new T.Float32BufferAttribute(cols,3));geo.setAttribute('sway',new T.Float32BufferAttribute(sway,2));geo.setIndex(ix);geo.computeVertexNormals();
 const mat=material('#ffffff',{side:T.DoubleSide,vertexColors:true,roughness:.78,metalness:0});
 mat.onBeforeCompile=s=>{s.uniforms.reefTime=clock;s.vertexShader='attribute vec2 sway; uniform float reefTime;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sway.x*(.111*sin(reefTime*.87+position.z*.51+sway.y)+.029*sin(1.57*reefTime-position.y*3.));transformed.z+=sway.x*.071*cos(reefTime*.66+position.x*.47+sway.y);');};
 mat.customProgramCacheKey=()=> 'shiomachi/eelgrass';
 mesh(mov,geo,mat);
}


function sedimentSections(still){
 const v=[],indices=[],col=[],sides=[[-7.13,12.985,12.985,12.985],[12.985,12.985,12.985,-12.985],[12.985,-12.985,7,-12.985]],levels=[0,.17,.35,.58,.69,.85,.95,1];
 const tl=['#728b82','#88998b','#9eab95','#929e8d','#b2b4a0','#aaa994','#bec0aa','#bac0a8'];
 for(const [x1,z1,x2,z2]of sides){
  const N=Math.ceil(Math.hypot(x2-x1,z2-z1)*3.0),base=v.length;
  for(let j=0;j<=N;j++){const f=j/N,x=lerp(x1,x2,f),z=lerp(z1,z2,f),h=H(x,z)+.003;
   for(let k=0;k<levels.length;k++){const l=levels[k],wav=.022*Math.sin(x*.93+z*.79+k*.18)*Math.sin(l*Math.PI);
    v.push([x,lerp(-2.35,h,l)+wav,z]);const c=C(tl[k]).multiplyScalar(.97+.045*Math.sin(x*.83+z*.42+l));col.push(c.r,c.g,c.b);
    if(j<N&&k<levels.length-1){const n=base+j*levels.length+k;indices.push([n,n+levels.length,n+1],[n+1,n+levels.length,n+levels.length+1]);}
   }
  }
 }
 const m=material('#ffffff',{vertexColors:true,side:T.DoubleSide,roughness:.98});
 m.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 reefW;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n'+vsWorld);
  s.fragmentShader=underFunctions+'\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec2 strat=vec2(reefW.x+reefW.z,reefW.y);float grit=reefNoise(strat*vec2(55.,83.));
   float bands=reefNoise(strat*vec2(3.3,36.));diffuseColor.rgb*=.86+.17*grit+.095*bands;
   float gravel=smoothstep(.81,.91,reefNoise(strat*vec2(21.,31.)));diffuseColor.rgb+=gravel*vec3(.086,.086,.059);
  `);
  s.uniforms.reefTime=clock;s.uniforms.reefSun=sunWater;
 };m.customProgramCacheKey=()=> 'shiomachi/strata';mesh(still,triGeo(v,indices,col),m);
}
function inletShelf(still,attached,random){
 const buckets=[[],[],[],[]],shells=[];
 const inserts=[[-11.94,12.41,1],[-10.13,12.49,.84],[-8.47,12.35,1.21],[-6.71,12.55,.97],[-5.10,12.40,1.12],[-3.49,12.58,.68],[-11.71,8.1,.9],[-9.57,9.55,.86],[-7.87,10.23,.91],[-11.60,10.74,.69]];
 for(const [z,x,d]of inserts){
  for(let j=0;j<25;j++){const px=clamp(x+(random()-.5)*1.04,7.13,12.79),pz=clamp(z+(random()-.5)*1.71,-12.82,-2.91),r=(j<3?.19+random()*.21:.037+random()*.12)*d;
   const sx=r*(1.1+random()*.48),lockedX=Math.min(px,12.965-1.29*sx),lockedZ=Math.max(pz,-12.965+1.29*sx);
   buckets[j%4].push({p:[lockedX,H(lockedX,lockedZ)+.026,lockedZ],s:[sx,r*(.32+random()*.33),r*.94],r:[random()*.3,random()*TAU,random()*.24],c:shadePalette[Math.floor(random()*7)]});
   if(j%4===0)shells.push({p:[px+.09,H(px+.09,pz)+.02,pz],s:[.054+random()*.032,.06,.075],r:[.09,random()*TAU,-.15]});
  }
  attached.push({x:x-.12,z:z+.25,y:H(x-.12,z+.25),n:8,h:.52*d,type:Math.abs(z)>9?1:0,spread:.40});
  attached.push({x:x+.12,z:z-.36,y:H(x+.12,z-.36),n:5,h:.32*d,type:0,spread:.34});
 }
 const stone=seabedFinish('#ffffff','rock',{vertexColors:true,roughness:.90});buckets.forEach((data,i)=>instance(still,smoothStone(i+2),stone,data));
 instance(still,scallop(),seabedFinish('#ffffff','plain',{side:T.DoubleSide,vertexColors:true}),shells);
}
const fishGeometryCache=new Map();
function fishTemplate(bream=false){
 if(fishGeometryCache.has(bream))return fishGeometryCache.get(bream);
 const g=new T.Group(),mark=(o,tag=0)=>{o.userData.fin=tag;return o;};
 // x, half breadth, half height, spine height. The bream has a steep forehead and deep belly.
 const rows=bream?[
  [-.46,.017,.035,-.022],[-.38,.035,.048,-.018],[-.30,.062,.078,-.004],[-.21,.091,.132,.008],[-.09,.107,.181,.020],[.04,.118,.202,.032],[.14,.122,.211,.039],[.22,.118,.199,.044],[.293,.105,.169,.048],[.355,.086,.129,.041],[.414,.059,.091,.017],[.459,.034,.048,-.015],[.48,.015,.021,-.021]
 ]:[
  [-.514,.012,.023,-.008],[-.435,.026,.033,-.010],[-.347,.048,.052,-.008],[-.244,.075,.082,-.005],[-.120,.094,.104,0],[.010,.104,.115,.003],[.14,.102,.119,.004],[.245,.097,.114,.009],[.327,.084,.098,.014],[.402,.065,.079,.009],[.477,.035,.044,-.002],[.525,.008,.018,-.009]
 ];
 function at(x,level,side,margin=0){
  let i=0;while(i<rows.length-2&&x>rows[i+1][0])i++;
  const a=rows[i],b=rows[i+1],u=clamp((x-a[0])/(b[0]-a[0])),w=lerp(a[1],b[1],u),h=lerp(a[2],b[2],u),centre=lerp(a[3],b[3],u);
  return [x,centre+level*h,side*(w*Math.sqrt(Math.max(.002,1-level*level))+margin)];
 }
 const nd=28,v=[],ix=[],col=[],pattern=[];
 for(let i=0;i<rows.length;i++){const [x,w,h,y0]=rows[i];
  for(let j=0;j<nd;j++){const a=j*TAU/nd,yn=Math.sin(a);v.push([x,y0+yn*h,Math.cos(a)*w]);pattern.push(x,yn);
   const upper=bream?'#526e71':'#225876',middle=bream?'#a5b9b0':'#73aab6',belly=bream?'#d6d8bd':'#e0e6d9';
   const c=C(upper).lerp(C(middle),clamp((.90-yn)*1.12)).lerp(C(belly),clamp((.11-yn)*1.32));
   if(bream&&x>.23)c.lerp(C('#b8b595'),.21*clamp(1-Math.abs(yn)));
   col.push(c.r,c.g,c.b);
   if(i<rows.length-1){const A=i*nd+j,B=i*nd+(j+1)%nd;ix.push([A,A+nd,B],[B,A+nd,B+nd]);}
  }
 }
 // The lower lip narrows into the muzzle without leaving an open end ring.
 for(const end of [0,1]){
  const row=end?rows.length-1:0,[x,,,y0]=rows[row],center=v.length;
  v.push([x+(end?.014:-.008),y0-.002,0]);pattern.push(x,-.05);
  const c=C(end?(bream?'#a5afa3':'#91b1b0'):'#789797');col.push(c.r,c.g,c.b);
  for(let j=0;j<nd;j++){const a=row*nd+j,b=row*nd+(j+1)%nd;ix.push(end?[center,b,a]:[center,a,b]);}
 }
 const bodyGeo=triGeo(v,ix,col);bodyGeo.setAttribute('pattern',new T.Float32BufferAttribute(pattern,2));mesh(g,bodyGeo,material('#ffffff',{vertexColors:true}));
 const faceColor=bream?'#8c9a80':'#7d9e9a',ribColor=bream?'#a5ac89':'#a4b9a2',finColor=bream?'#7e947f':'#82a998';
 function membrane(points,index,paint,tag=0){return mark(mesh(g,triGeo(points,index),material(paint,{side:T.DoubleSide})),tag);}
 function ray(points,r,paint,tag=0){return mark(path(g,points,r,material(paint),4,7),tag);}
 const xt=rows[0][0];
 function leafGrid(columns,rows,fn,tag=0){
  const vv=[],mm=[],col=[];
  for(let i=0;i<=columns;i++)for(let j=0;j<=rows;j++){
   const q=fn(i/columns,j/rows),c=q.c;vv.push(q.p);col.push(c.r,c.g,c.b);
   if(i<columns&&j<rows){const n=i*(rows+1)+j;mm.push([n,n+rows+1,n+1],[n+1,n+rows+1,n+rows+2]);}
  }
  return mark(mesh(g,triGeo(vv,mm,col),material('#ffffff',{vertexColors:true,side:T.DoubleSide})),tag);
 }
 // A scalloped fin is a flexible membrane, with a continuous peduncle and tapered outer lobes.
 leafGrid(11,36,(u,v)=>{
  const k=v*2-1,a=Math.abs(k),l=(bream?.107:.076)+(bream?.132:.133)*Math.pow(a,1.21)-.015*Math.pow(a,10);
  const span=(bream?.159:.144)*(k<0?.92:1.);
  const x=xt+.041-u*l,y=-.008+lerp(k*.031,k*span,u)+.007*Math.sin(u*Math.PI)*Math.sin(k*Math.PI);
  const z=.014*u*Math.sin(k*2.1+u*1.6)+.012*Math.sin(Math.PI*u)*(1-k*k);
  const fil=Math.pow(.5+.5*Math.cos(k*Math.PI*(bream?11:9)),7),edge=.42*Math.pow(a,6)+.22*Math.pow(u,4);
  const c=C(bream?'#778e82':'#789c98').lerp(C(bream?'#b2b395':'#b3c7af'),.27*u+.21*fil+.20*edge);
  return {p:[x,y,z],c};
 });
 for(const s of [-1,1]){
  const k=.87*s;ray([[xt+.012,.015*k,.001],[xt-.075,.059*k,.009],[xt-(bream?.162:.144),.124*k,.012*Math.sin(k*2+.7)]],.0021,ribColor);
 }
 if(bream){
  const ribs=[.228,.197,.160,.122,.084,.043,.002,-.041,-.085,-.13,-.174,-.217,-.256,-.301,-.345];
  const hs=[.013,.042,.068,.080,.086,.084,.077,.068,.062,.057,.053,.049,.045,.040,.012];
  const vv=[],ii=[],cc=[];
  function col(x,bottom,topY,tone){
   const k=vv.length;vv.push([x,bottom-.014,0],[x-.006,lerp(bottom,topY,.53),.006],[x-.016,topY,0]);
   const q=[C('#6d887e'),C('#8fa594'),C(tone)];q.forEach(c=>cc.push(c.r,c.g,c.b));
   if(k){ii.push([k-3,k,k-2],[k-2,k,k+1],[k-2,k+1,k-1],[k-1,k+1,k+2]);}
  }
  for(let j=0;j<ribs.length;j++){
   const x=ribs[j],base=at(x,.94,1)[1],hi=base+hs[j];col(x,base,hi,'#bec0a2');
   if(j<ribs.length-1){
    const next=ribs[j+1],u=.67,q=lerp(x,next,u),b=at(q,.94,1)[1];
    col(q,b,b+lerp(hs[j],hs[j+1],u)*(j>10?.85:.61),'#a3ae94');
   }
   if(j>0&&j<13)ray([[x,base-.014,.002],[x-.008,base+hs[j]*.52,.006],[x-.016,hi,0]],.0021,'#9da791');
  }
  mesh(g,triGeo(vv,ii,cc),material('#ffffff',{vertexColors:true,side:T.DoubleSide}));
  leafGrid(7,5,(u,k)=>{const x=lerp(-.09,-.306,u),b=at(x,-.91,1)[1],h=.012+.057*Math.sin(u*Math.PI*.9);
   return {p:[x-.013*k,b-h*k,.005*Math.sin(k*Math.PI)],c:C('#91a189').lerp(C('#b5bf9e'),.31*k)};});
 }else{
  leafGrid(11,5,(u,k)=>{const x=lerp(.060,-.224,u),y=at(x,.95,1)[1],lift=.071*Math.sin(Math.pow(u,.82)*Math.PI)+.018*Math.pow(Math.sin(u*Math.PI*6),2)*Math.sin(u*Math.PI);
   return {p:[x-.020*k,y+k*lift,.005*Math.sin(k*Math.PI)],c:C('#6c9595').lerp(C('#b0c1a9'),.42*k+.10*Math.cos(u*TAU*6))};});
  leafGrid(8,4,(u,k)=>{const x=lerp(-.105,-.332,u),b=at(x,-.95,1)[1];return {p:[x-.015*k,b-.033*Math.sin(u*Math.PI)*k,.002],c:C('#9eb3a0')};});
 }


 const muzzle=rows[rows.length-1];ray([[muzzle[0]-.015,muzzle[3]-.006,muzzle[1]*1.14],[muzzle[0]+.004,muzzle[3]-.002,muzzle[1]*.72],[muzzle[0]+.014,muzzle[3]-.002,0],[muzzle[0]+.004,muzzle[3]-.002,-muzzle[1]*.72],[muzzle[0]-.015,muzzle[3]-.006,-muzzle[1]*1.14]],.0017,'#788582');
 const darkIris=material('#233d44'),iris=material(bream?'#bdab76':'#a6b9aa'),nearBlack=material('#536560'),shine=material('#fff1ca');
 function ocularPatch(x,yn,side,rx,ry,rz,m,depth=0,up=0,over=0){
  const P=V(...at(x,yn,side)),d1=V(...at(x+.002,yn,side)).sub(V(...at(x-.002,yn,side))),d2=V(...at(x,yn+.015,side)).sub(V(...at(x,yn-.015,side)));
  const norm=d1.cross(d2).normalize();if(norm.z*side<0)norm.negate();
  const vert=V(0,1,0).addScaledVector(norm,-norm.y).normalize(),horiz=vert.clone().cross(norm).normalize();
  const atEye=P.addScaledVector(norm,depth).addScaledVector(vert,up).addScaledVector(horiz,over),o=mesh(g,new T.SphereGeometry(1,14,9),m,atEye.x,atEye.y,atEye.z);
  o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(horiz,vert,norm));o.scale.set(rx,ry,rz);return o;
 }
 for(const side of [-1,1]){
  const center=bream?.309:.365,eyeW=bream?.033:.0258,ey=.27;
  ocularPatch(center,ey,side,eyeW*1.11,eyeW*.99,.0078,nearBlack,-.0007);
  ocularPatch(center,ey,side,eyeW,eyeW*.88,.0074,iris,.0036);
  ocularPatch(center,ey,side,eyeW*.61,eyeW*.60,.0070,darkIris,.0080,.0004,.0017*side);
  ocularPatch(center,ey,side,.0056,.0062,.0023,shine,.0140,.0061,.0062*side);
  ocularPatch(center,ey,side,.0021,.0027,.0018,shine,.014,-.0057,-.0048*side);
  const gillBase=bream?.205:.231;
  ray([at(gillBase+.037,.56,side,.002),at(gillBase+.005,.31,side,.001),at(gillBase-.017,-.09,side,.001),at(gillBase+.001,-.49,side,.002),at(gillBase+.033,-.68,side,.002)],bream?.0027:.0021,'#6d8987');
  ray([at(gillBase+.033,.36,side,.001),at(gillBase+.009,.04,side,.002),at(gillBase+.019,-.28,side,.003)],.0018,'#c8ccb9');
  ray([at(bream?.472:.520,-.14,side,.0008),at(bream?.433:.483,-.33,side,.001),at(bream?.394:.452,-.38,side,.001),at(bream?.376:.434,-.32,side,.002)],.0019,'#718782');
  const nostril=bream?.396:.441;ocularPatch(nostril,.28,side,.0061,.0031,.0019,nearBlack,.0005);
  // The paired pectoral membranes cup the current. Their tips fan out as the fish turns.
  const base=at(bream?.131:.151,-.10,side,.002),length=bream?.213:.155,span=bream?.090:.058;
  leafGrid(13,12,(u,v)=>{
   const k=v*2-1,width=(bream?.028:.018)*Math.pow(Math.sin(Math.PI*Math.pow(u,.84)),.83);
   const x=base[0]-length*u+.012*k*Math.sin(Math.PI*u);
   const y=base[1]-length*(.45*u+.12*Math.sin(u*Math.PI))+k*width;
   const z=base[2]+side*(span*(1-Math.exp(-u*2.8))+.025*Math.sin(u*Math.PI)*(1-k*k));
   const r=Math.pow(.5+.5*Math.cos((k*.5+.5)*Math.PI*12),5);
   const c=C(bream?'#a09e77':'#89a69c').lerp(C(bream?'#c2b792':'#becbb5'),.35*u+.14*r+.10*k);
   return {p:[x,y,z],c};
  },side);
  const pv=at(.034,-.84,side);
  leafGrid(8,4,(u,v)=>{const k=v*2-1,w=.013*Math.sin(u*Math.PI);
   return {p:[pv[0]-.105*u,pv[1]-.077*u+k*w,pv[2]+side*.036*Math.sin(u*1.8)],c:C(bream?'#aca781':'#a5b6a0').multiplyScalar(.96+.06*k)};},side*.5);
 }


 g.updateWorldMatrix(true,true);const p=[],n=[],c=[],ids=[],finIds=[],markings=[],zones=[];
 g.traverse(o=>{if(!o.isMesh)return;const geom=o.geometry.clone();geom.applyMatrix4(o.matrixWorld);const a=geom.attributes,off=p.length/3,tint=o.material.color;
  for(let i=0;i<a.position.count;i++){p.push(a.position.getX(i),a.position.getY(i),a.position.getZ(i));n.push(a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i));c.push(tint.r*(a.color?a.color.getX(i):1),tint.g*(a.color?a.color.getY(i):1),tint.b*(a.color?a.color.getZ(i):1));markings.push(a.pattern?a.pattern.getX(i):0,a.pattern?a.pattern.getY(i):0);zones.push(a.pattern?1:0,o.userData.fin||0);}
  const dst=o.material.side===T.DoubleSide?finIds:ids;
  if(geom.index){for(let i=0;i<geom.index.count;i++)dst.push(off+geom.index.getX(i));}else for(let i=0;i<a.position.count;i++)dst.push(off+i);geom.dispose();
 });
 const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(p,3));geom.setAttribute('normal',new T.Float32BufferAttribute(n,3));geom.setAttribute('color',new T.Float32BufferAttribute(c,3));geom.setAttribute('pattern',new T.Float32BufferAttribute(markings,2));geom.setAttribute('finZone',new T.Float32BufferAttribute(zones,2));geom.setIndex(ids.concat(finIds));
 geom.addGroup(0,ids.length,0);geom.addGroup(ids.length,finIds.length,1);fishGeometryCache.set(bream,geom);return geom;
}
function speciesPattern(species){return species===0?`
   float lateral=.055+.060*sin((x+.42)*3.4);
   float line=1.-smoothstep(.036,.164,abs(y-lateral));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.80,.70),line*.60);
   float pearl=exp(-19.*abs(y-(lateral+.17)))*smoothstep(-.36,-.16,x)*(1.-smoothstep(.19,.37,x));
   diffuseColor.rgb+=vec3(.057,.021,.047)*pearl;
   float dots=length(vec2((fract((x+.302)/.082)-.5)*.082/.014,(y-.322-.045*cos(x*9.))/.090));
   float spot=(1.-smoothstep(.64,1.06,dots))*smoothstep(-.34,-.30,x)*(1.-smoothstep(.20,.245,x));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.060,.112,.12),spot*.86);
   float shoulder=exp(-30.*abs(x-.232))*exp(-19.*abs(y-.39));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.040,.091,.11),shoulder*.77);
  `:`
   float stripes=pow(.5+.5*cos((x+.044)*41.4+.58*y+.26*sin(y*3.+x)),2.5);
   float bars=stripes*smoothstep(-.48,.25,y)*(1.-smoothstep(.17,.29,x))*smoothstep(-.37,-.26,x);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.091,.093),bars*.71);
   float eyeBand=exp(-37.*abs(x-.31+.034*y))*smoothstep(.11,.65,y);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.129,.155,.125),eyeBand*.30);
  `;}

const iceFishMaterials=new Map();
function iceFishMaterial(species,fin){
 const key=species+'/'+Number(fin);if(iceFishMaterials.has(key))return iceFishMaterials.get(key);
 const m=material('#ffffff',{vertexColors:true,side:T.DoubleSide,roughness:fin?.53:.35,metalness:fin?.035:.16,
  transparent:fin,opacity:fin?.79:1,depthWrite:!fin});
 m.onBeforeCompile=sh=>{
  sh.vertexShader='attribute vec2 pattern,finZone;varying vec3 icedMark,icedN,icedW;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   float spread=(1.-smoothstep(-.095,.14,position.x))*finZone.y;
   transformed.z-=spread*.041;
   float taper=smoothstep(.12,.70,-position.x);
   transformed.y+=taper*.024*sin(instanceMatrix[3].x*47.+instanceMatrix[3].z*31.);
   icedMark=vec3(pattern,finZone.x);
   icedN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
   icedW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
  `);
  sh.fragmentShader='varying vec3 icedMark,icedN,icedW;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   if(icedMark.z>.5){float x=icedMark.x,y=icedMark.y;
   `+speciesPattern(species)+`
    float flank=smoothstep(-.70,-.20,y)*(1.-smoothstep(.33,.78,y));
    float belly=1.-smoothstep(-.94,-.30,y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.76,.79),flank*.26+belly*.15);
    vec2 p=vec2((x+.50)*49.,(y+1.)*9.);p.x+=mod(floor(p.y),2.)*.50;
    vec2 c=fract(p)-vec2(.5,.21);float arc=abs(length(c*vec2(1.,1.5))-.495);
    float arcMask=(1.-smoothstep(.032,.131,arc))*smoothstep(.0,.19,c.y)*(1.-smoothstep(.20,.96,fwidth(p.x)));
    float grain=fract(sin(dot(floor(p),vec2(71.81,29.73)))*8372.23);
    diffuseColor.rgb+=flank*arcMask*(.037+.073*grain)*vec3(.81,.91,.99);
    vec3 N=normalize(icedN),eye=normalize(cameraPosition-icedW);if(dot(N,eye)<0.)N=-N;
    float window=pow(max(0.,dot(N,normalize(eye+normalize(vec3(-.45,.74,.48))))),8.);
    diffuseColor.rgb+=flank*window*vec3(.18,.216,.25);
   }
  `).replace('#include <opaque_fragment>',`
    vec3 wetN=normalize(icedN),eyeDir=normalize(cameraPosition-icedW);
    if(dot(wetN,eyeDir)<0.)wetN=-wetN;
    // Soft sky and the warehouse door remain visible in a wet flank under a roof.
    vec3 reflected=reflect(-eyeDir,wetN);
    float window=pow(max(0.,dot(reflected,normalize(vec3(-.22,.72,.65)))),6.);
    float longGlint=exp(-9.*abs(reflected.x+.25))*smoothstep(.0,.63,reflected.y);
    float flankMask=(1.-smoothstep(.42,.93,abs(icedMark.y)))*(1.-smoothstep(.17,.42,icedMark.x));
    outgoingLight+=icedMark.z*vec3(.93,.99,1.)*((.014+.058*window+.040*longGlint)*flankMask+.019*window);
    if(icedMark.z>.5){
     float x=icedMark.x,y=icedMark.y;
     float shade=1.-.83*smoothstep(.16,.53,dot(outgoingLight,vec3(.23,.67,.10)));
     float sideBand=exp(-pow((y+.04-.081*cos(x*4.3))/.30,2.))*smoothstep(-.51,-.30,x)*(1.-smoothstep(.26,.47,x));
     float bellyGlow=(1.-smoothstep(-.87,-.32,y))*(.69+.31*max(0.,wetN.y));
     vec2 scales=vec2((x+.50)*49.,(y+1.)*9.);scales.x+=mod(floor(scales.y),2.)*.50;
     vec2 cell=fract(scales)-vec2(.5,.21);
     float arc=abs(length(cell*vec2(1.,1.5))-.495);
     float pearls=(1.-smoothstep(.035,.16,arc))*smoothstep(.0,.19,cell.y)*(1.-smoothstep(.23,.94,fwidth(scales.x)));
     float shimmer=fract(sin(dot(floor(scales),vec2(21.15,38.61)))*24231.21);
     outgoingLight+=shade*(sideBand*vec3(.086,.109,.133)+bellyGlow*vec3(.059,.075,.079));
     outgoingLight+=shade*pearls*flankMask*(.18+.82*shimmer)*vec3(.068,.088,.098);
    }else outgoingLight+=vec3(.018,.024,.030)*window;
    #include <opaque_fragment>`);
 };m.customProgramCacheKey=()=> 'shiomachi/landed/'+key;iceFishMaterials.set(key,m);return m;
}
const catchLayouts=[
 [[0,-.14,-.32,.64,.10,-1.42,0],[0,.12,-.10,.66,3.20,1.44,.005],[0,-.13,.13,.63,-.13,1.35,0],[0,.15,.31,.54,3.03,-1.46,.003]],
 [[1,-.105,-.17,.75,-.09,-1.46,0],[1,.10,.14,.70,3.27,1.52,.006],[0,-.21,.32,.41,-.30,-1.36,.007]],
 [[0,-.11,-.30,.69,.20,-1.42,0],[0,.18,-.082,.54,3.31,1.46,.008],[1,.018,.18,.81,-.13,1.47,.008]],
 [[0,-.03,0,.85,.15,-1.46,0]]
];
let contactFrost;
function catchContact(parent,rows,w,d,y){
 if(!contactFrost){
  const mask=canvasMap(96,64,(c,W,H)=>{c.translate(W*.5,H*.5);c.scale(W*.5,H*.5);
   const f=c.createRadialGradient(0,0,.04,0,0,1.);f.addColorStop(0,'rgba(39,67,69,.44)');f.addColorStop(.58,'rgba(48,73,73,.28)');f.addColorStop(1,'rgba(57,82,82,0)');c.fillStyle=f;c.fillRect(-1,-1,2,2);});
  const shape=new T.PlaneGeometry(1,1);shape.rotateX(-Math.PI*.5);
  contactFrost={shape,mat:new T.MeshBasicMaterial({map:mask,transparent:true,depthWrite:false})};
 }
 const o=new T.InstancedMesh(contactFrost.shape,contactFrost.mat,rows.length),tr=new T.Object3D();
 for(const [i,row] of rows.entries()){const [species,x,z,length,angle]=row;
  tr.position.set(x*w,y+.002,z*d);tr.rotation.y=angle;tr.scale.set(w*length*.99,1,w*length*(species?.48:.33));tr.updateMatrix();o.setMatrixAt(i,tr.matrix);
 }
 parent.add(o);
}
let iceElements;
function crushedIce(parent,w,d,y,variant,frostSamples){
 if(!iceElements){
  const shards=[new T.IcosahedronGeometry(1,0),new T.DodecahedronGeometry(1,0)];
  for(const [i,geo] of shards.entries()){
   const a=geo.attributes.position;
   for(let n=0;n<a.count;n++){const x=a.getX(n),y=a.getY(n),z=a.getZ(n);
    const r=.83+.16*Math.cos(x*2.6+y*4.+z*5.+i);
    a.setXYZ(n,x*r+.29*y,Math.min(y+.19*x,.51)*r,z*r-.22*x*y);
   }geo.computeVertexNormals();
  }
  const base=new T.PlaneGeometry(1,1,16,11);base.rotateX(-Math.PI*.5);
  const points=base.attributes.position,colors=[];const random=rng(43933);
  for(let j=0;j<points.count;j++){const px=points.getX(j),pz=points.getZ(j),cut=.013*random();
   points.setXYZ(j,px*(1.-cut),-.004+random()*.007,pz*(1.-cut));
   const c=C('#c3d8d4').lerp(C('#e0e8df'),random()*.88);colors.push(c.r,c.g,c.b);
  }base.setAttribute('color',new T.Float32BufferAttribute(colors,3));base.computeVertexNormals();
  const frost=material('white',{roughness:.23,metalness:.035,flatShading:true,transparent:true,opacity:.77,depthWrite:false});
  frost.onBeforeCompile=sh=>{sh.vertexShader='varying vec3 iceP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\niceP=position;');
   sh.fragmentShader='varying vec3 iceP;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
    float edge=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.);
    float seam=pow(max(0.,cos(dot(iceP,vec3(6.4,11.9,4.1))+.58*sin(iceP.x*7.))),24.);
    outgoingLight=outgoingLight*(.79+.08*iceP.y)+vec3(.051,.076,.085)+vec3(.11,.135,.14)*(edge+seam*.31);
    diffuseColor.a=clamp(.44+edge*.37+abs(iceP.y)*.12+seam*.05,.44,.89);
    #include <opaque_fragment>`);};frost.customProgramCacheKey=()=>'shiomachi/crushed-ice';
  iceElements={shards,base,slush:material('white',{vertexColors:true,roughness:.40,metalness:.035}),frost};
 }
 const {base,shards,slush,frost}=iceElements;
 const under=new T.InstancedMesh(base,slush,1),tr=new T.Object3D();parent.add(under);tr.scale.set(w,1,d);tr.position.y=y-.006;tr.updateMatrix();under.setMatrixAt(0,tr.matrix);under.receiveShadow=true;
 const seed=frostSamples.reduce((n,s)=>Math.imul(n^Math.round(s*65535),16777619),68611+variant*179+Math.round(w*1007));
 const random=rng(seed),colors=['#deeae7','#b8d3d4','#d2e4df','#eff1df','#c7dcd8','#dfe5dc'];
 for(const [k,geom] of shards.entries()){
  const n=Math.round(w*d*145)+4;const chips=new T.InstancedMesh(geom,frost,n);parent.add(chips);
  for(let j=0;j<n;j++){const radius=(.015+random()*.021)*Math.min(1,w/.61);
   tr.position.set((random()-.5)*(w-radius*2.9),y-.005+(random()-.22)*.011,(random()-.5)*(d-radius*2.9));
   tr.scale.set(radius*(1+random()*.54),radius*(.32+random()*.42),radius*(.66+random()*.60));tr.rotation.set(random()*.40,random()*TAU,random()*.41);tr.updateMatrix();
   chips.setMatrixAt(j,tr.matrix);chips.setColorAt(j,C(colors[Math.floor(random()*colors.length)]));
  }chips.receiveShadow=true;
 }
}
// Each row describes a landed fish's species, position in the tray, length, yaw, roll and overlap.
// Fish are rolled onto one flank in the ice. The lower pectoral fin settles into the slush.
export function icedCatch(parent,w,d,iceY,variant=0,addBed=true,frostSamples=[]){
 if(addBed)crushedIce(parent,w,d,iceY,variant,frostSamples);
 const rows=catchLayouts[variant%catchLayouts.length],tr=new T.Object3D(),bounds=new T.Box3();
 if(addBed)catchContact(parent,rows,w,d,iceY);
 for(const species of [0,1]){
  const school=rows.filter(row=>row[0]===species);if(!school.length)continue;
  const model=fishTemplate(species===1);if(!model.boundingBox)model.computeBoundingBox();
  const o=new T.InstancedMesh(model,[iceFishMaterial(species,false),iceFishMaterial(species,true)],school.length);
  o.name=species?'Landed black sea bream':'Landed Japanese sardines';o.castShadow=o.receiveShadow=true;parent.add(o);
  for(const [i,row] of school.entries()){
   const [,x,z,length,yaw,roll,lift]=row,scale=w*length/(model.boundingBox.max.x-model.boundingBox.min.x);
   tr.rotation.set(roll,yaw,.022*Math.sin(i*2.4+variant),'YXZ');tr.scale.setScalar(scale);
   tr.position.set(x*w,iceY+scale*(species?.100:.080)+lift,z*d);tr.updateMatrix();
   bounds.copy(model.boundingBox).applyMatrix4(tr.matrix);
   tr.position.x+=Math.max(0,-w*.5-bounds.min.x)-Math.max(0,bounds.max.x-w*.5);
   tr.position.z+=Math.max(0,-d*.5-bounds.min.z)-Math.max(0,bounds.max.z-d*.5);
   tr.updateMatrix();o.setMatrixAt(i,tr.matrix);
  }
  o.computeBoundingSphere();
 }
}


function swimmingFish(mov,random){
 const descriptors=[
 {x:4.46,z:8.43,y:-.85,rx:1.61,rz:.89,omega:.244,phase:1.72-.244*46,count:9,species:0,size:.52},
 {x:2.71,z:9.50,y:-1.34,rx:1.06,rz:.78,omega:.174,phase:1.32-.174*46,count:4,species:1,size:.78},
 {x:9.38,z:-9.48,y:-.98,rx:.87,rz:1.12,omega:.215,phase:2.04,count:5,species:0,size:.43},
 {x:12.04,z:-7.14,y:-1.21,rx:.25,rz:1.15,omega:.263,phase:1.16,count:4,species:1,size:.40}
 ];
 const buckets=[[],[]],schools=[];
 for(const s of descriptors){const members=[];for(let j=0;j<s.count;j++){
  const tiny=s.x>11,along=(j-(s.count-1)*.5)*(tiny?.27:s.species===1?.51:.32),side=(((j*.38+.17)%1)-.50)*(tiny?.44:1.19);
  const f={j,lead:along+(random()-.5)*.10,side:side+(random()-.5)*.12,up:.16*Math.sin(j*2.14+.3)+(random()-.5)*.057,ph:random()*TAU,spd:.83+random()*.29,size:s.size*(j===0&&s.species===1?1.14:.80+random()*.37),slot:buckets[s.species].length};
  buckets[s.species].push(f);members.push(f);
 }schools.push({s,members,was:0,at:-100,last:-1});}
 const meshes=buckets.map((fishes,species)=>{
  const geom=fishTemplate(species===1).clone();geom.setAttribute('fishPhase',new T.InstancedBufferAttribute(Float32Array.from(fishes,f=>f.ph),1));geom.setAttribute('fishSpeed',new T.InstancedBufferAttribute(Float32Array.from(fishes,f=>f.spd),1));
  geom.setAttribute('fishKick',new T.InstancedBufferAttribute(new Float32Array(fishes.length*2),2).setUsage(T.DynamicDrawUsage));
  const m=material('#ffffff',{vertexColors:true,side:T.DoubleSide,metalness:.085,roughness:.45});
  const markings=speciesPattern(species);
  m.onBeforeCompile=sh=>{sh.uniforms.reefTime=clock;sh.uniforms.reefSun=sunWater;
   sh.vertexShader='varying vec3 reefW;varying vec3 fishN;varying vec3 bodyMark;attribute vec2 finZone,pattern,fishKick;attribute float fishPhase,fishSpeed;uniform float reefTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    float tail=smoothstep(-.10,.72,-position.x),bend=reefTime*6.85*fishSpeed+fishPhase+position.x*5.8+fishKick.y;
    transformed.z+=tail*((.137+.104*fishKick.x)*sin(bend)+.023*sin(bend*2.));transformed.y+=tail*.014*cos(bend);
    float lobe=clamp((.155-position.x)/.235,0.,1.)*abs(finZone.y);
    float flutter=sin(reefTime*(2.25+.63*fishSpeed)+fishPhase+.65*finZone.y);
    transformed.z+=sign(finZone.y)*lobe*(.012+.038*flutter);transformed.y+=lobe*.036*cos(reefTime*2.52+fishPhase+.69*finZone.y);
    fishN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
    bodyMark=vec3(pattern,finZone.x);
   `).replace('#include <project_vertex>','#include <project_vertex>\n'+vsWorld);
   sh.fragmentShader=underFunctions+'\nvarying vec3 fishN; varying vec3 bodyMark;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    if(bodyMark.z>.5){
     float x=bodyMark.x,y=bodyMark.y;
     `+markings+`
     // Individual cycloid scales break the silver flash into pale arcs along the flank.
     vec2 pat=vec2((x+.5)*48.,(y+1.)*9.);pat.x+=.5*mod(floor(pat.y),2.);
     vec2 cell=fract(pat)-vec2(.5,.19);float arc=abs(length(cell*vec2(1.,1.48))-.50);
     float sc=(.20+.72*reefHash(floor(pat)+vec2(.81,2.3)))*(1.-smoothstep(.035,.14,arc))*smoothstep(.00,.22,cell.y)*(1.-smoothstep(.16,.80,fwidth(pat).x));
     float panel=(1.-smoothstep(.40,.92,abs(y)))*(1.-smoothstep(.20,.36,x));
     diffuseColor.rgb+=sc*vec3(.055,.064,.052)*panel;
     diffuseColor.rgb+=(reefHash(floor(pat))-.5)*panel*vec3(.012,.015,.014);
     vec3 N=normalize(fishN),viewN=normalize(cameraPosition-reefW);if(dot(N,viewN)<0.)N=-N;
     vec3 halfN=normalize(normalize(vec3(-.55,.73,.34))+viewN);
     float flash=pow(max(0.,dot(N,halfN)),6.);
     diffuseColor.rgb+=panel*(.33+flash*.67)*flash*vec3(.42,.48,.39);
    }
    diffuseColor.rgb+=vec3(.019,.039,.028)*wetLight(reefW.xz);
   `);
  };m.customProgramCacheKey=()=> 'shiomachi/species/'+species;
  const o=new T.InstancedMesh(geom,m,fishes.length);o.castShadow=o.receiveShadow=true;o.frustumCulled=false;mov.add(o);return o;
 });
 const tmp=new T.Object3D(),pulse=d=>d<=0||d>=4.65?0:(d<.72?Math.sin(d/.72*Math.PI/2)**2:(1-clamp((d-.72)/3.93))**1.6);
 return(t,state)=>{
  for(const school of schools){const {s,members}=school,a=t*s.omega+s.phase,tx=-s.rx*Math.sin(a),tz=s.rz*Math.cos(a),l=Math.hypot(tx,tz),dx=tx/l,dz=tz/l;
   const x=s.x+s.rx*Math.cos(a),z=s.z+s.rz*Math.sin(a),near=state.nearAt?state.nearAt(x,s.y,z):(state.near||0);
   if(!state.exporting){if(t<school.last){school.at=-100;school.was=0;}if(near>.20&&school.was<=.20)school.at=t;school.was=near;school.last=t;}
   const ev=state.exporting?(t%60)-43.8:t-school.at,kicks=meshes[s.species].geometry.attributes.fishKick;
   for(const f of members){const age=ev-.027*f.j-.041*Math.abs(f.lead),split=pulse(age)*near,vel=(pulse(age+.012)-pulse(age-.012))/.024*near;
    const dartX=Math.cos(f.ph)*.56+dx*.43,dartZ=Math.sin(f.ph)*.48+dz*.39;
    const xx=x+f.lead*dx-f.side*dz+split*dartX+.033*Math.sin(t*.61+f.ph),zz=z+f.lead*dz+f.side*dx+split*dartZ;
    const vx=tx*s.omega+dartX*vel,vz=tz*s.omega+dartZ*vel,bank=Math.sin(f.ph)*vel*.39;
    tmp.position.set(xx,s.y+f.up+.054*Math.sin(t*.86+f.ph)+split*.15*Math.sin(f.ph),zz);
    tmp.scale.setScalar(f.size);tmp.rotation.order='YXZ';
    tmp.rotation.y=Math.atan2(-vz,vx)+.07*Math.sin(t*.56+f.ph)+.033*Math.sin(t*6.7*f.spd+f.ph);
    tmp.rotation.z=.072*Math.cos(t*.86+f.ph)+split*.11*Math.cos(f.ph);
    tmp.rotation.x=.105*Math.sin(t*.83+f.ph)+clamp(bank,-.64,.64);
    tmp.updateMatrix();meshes[s.species].setMatrixAt(f.slot,tmp.matrix);
    kicks.setXY(f.slot,Math.min(1,Math.abs(vel))*.85,near*3.4*clamp(age/1.2));
   }
  }
  for(const o of meshes){o.instanceMatrix.needsUpdate=true;o.geometry.attributes.fishKick.needsUpdate=true;}
 };
}


function verge(still,mov,random){
 // Japanese sargassum: flat branching blades, honey-coloured air bladders and wiry stems.
 const pos=[],col=[],motion=[],ix=[];
 function vert(p,c,f,ph){pos.push(p.x,p.y,p.z);col.push(c.r,c.g,c.b);motion.push(f,ph);return pos.length/3-1;}
 const axis=V(0,1,0);
 function stem(points,r,shade,rootY,phase){
  const c=C(shade),N=5,start=pos.length/3;
  for(let j=0;j<points.length;j++){
   const dir=points[Math.min(points.length-1,j+1)].clone().sub(points[Math.max(0,j-1)]).normalize(),normal=axis.clone().cross(dir);if(normal.lengthSq()<.0001)normal.set(1,0,0);normal.normalize();const bin=dir.clone().cross(normal);
   const radius=r*(1-.63*j/(points.length-1));
   for(let k=0;k<N;k++){const a=k/N*TAU,p=points[j].clone().addScaledVector(normal,radius*Math.cos(a)).addScaledVector(bin,radius*Math.sin(a));vert(p,c,(p.y-rootY)*.65,phase);if(j<points.length-1){const n=start+j*N+k,b=start+j*N+(k+1)%N;ix.push(n,n+N,b,b,n+N,b+N);}}
  }
 }
 function blade(base,dx,dz,len,w,tilt,rootY,ph,shade){
  const start=pos.length/3,c=C(shade),N=7;
  for(let j=0;j<=N;j++){const f=j/N,wide=w*Math.pow(Math.sin(Math.PI*f),.77)*(1+.08*Math.cos(f*10)),lift=len*(tilt*f+.23*Math.sin(f*Math.PI));
   const center=base.clone().add(V(dx*len*f,lift,dz*len*f));
   for(let k=-1;k<=1;k++){const p=center.clone().add(V(-dz*k*wide,(k===0?.21:0)*wide,dx*k*wide)),cc=c.clone().multiplyScalar((k? .93:1.09)+.11*f);vert(p,cc,(p.y-rootY)*.68+f*.035,ph);}
   if(j<N){const n=start+j*3;ix.push(n,n+3,n+1,n+1,n+3,n+4,n+1,n+4,n+2,n+2,n+4,n+5);}
  }
 }
 function vesicle(center,r,rootY,phase){
  const st=pos.length/3,n=7,m=5,c=C('#a59c68');for(let j=0;j<=m;j++)for(let k=0;k<n;k++){const a=k*TAU/n,b=j*Math.PI/m;
   const p=center.clone().add(V(r*Math.sin(b)*Math.cos(a),r*1.3*Math.cos(b),r*.83*Math.sin(b)*Math.sin(a)));vert(p,c.clone().multiplyScalar(.83+.20*Math.cos(b)),(p.y-rootY)*.70,phase);
   if(j<m){const u=st+j*n+k,v=st+j*n+(k+1)%n;ix.push(u,v,u+n,v,v+n,u+n);}
  }
 }
 const patches=[[-4.85,8.98,.42,3],[-1.89,4.83,.48,2],[1.69,10.57,.23,2],[3.13,8.66,.54,3],[5.16,11.47,.22,2],[7.45,9.58,.50,3],[10.80,6.13,.62,3],[12.18,-5.76,.62,3],[12.32,-9.16,.52,2],[8.83,-8.39,.53,3],[-5.37,.95,.56,3]];
 for(const [x,z,h,num]of patches){
  const baseY=H(x,z)+(x===1.69?.085:.006),ph=random()*TAU,base=V(x,baseY,z);
  for(let s=0;s<num;s++){const dir=ph+s*2.22,dx=Math.cos(dir),dz=Math.sin(dir),L=h*(.79+random()*.30),rx=base.x+(random()-.5)*.065,rz=base.z+(random()-.5)*.061;
   const Cn=f=>V(rx+dx*L*(.11*f+.48*f*f),baseY+L*(f-.12*f*f*f),rz+dz*L*(.11*f+.48*f*f)+.037*Math.sin(Math.PI*f));
   const stalk=Array.from({length:9},(_,j)=>Cn(j/8));stem(stalk,.0084,'#758262',baseY,ph);
   for(let k=1;k<=6;k++){const f=.13+k*.102+random()*.025,v=Cn(f),side=k%2?1:-1,a=dir+side*(1.04+random()*.34),ex=Math.cos(a),ez=Math.sin(a),bl=L*(.17+.19*Math.sin(f*Math.PI));
    const branch=v.clone().add(V(ex*bl*.48,bl*.35,ez*bl*.48));stem([v,branch],.0053,'#7d8966',baseY,ph);
    blade(branch,ex,ez,bl,.017+.011*(L/.6),.39+random()*.36,baseY,ph,k%2?'#819472':'#9ba37b');
    if(k%3===0){const tip=branch.clone().add(V(ex*.017,bl*.30,ez*.025));stem([branch,tip],.0036,'#9b986a',baseY,ph);vesicle(tip,.014+L*.010,baseY,ph);}
   }
  }
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.setAttribute('sway',new T.Float32BufferAttribute(motion,2));geo.setIndex(ix);geo.computeVertexNormals();
 const seaweed=material('#ffffff',{side:T.DoubleSide,vertexColors:true,roughness:.82});
 seaweed.onBeforeCompile=s=>{s.uniforms.reefTime=clock;s.vertexShader='uniform float reefTime;attribute vec2 sway;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sway.x*.128*sin(reefTime*.68+position.z*.44+sway.y);transformed.z+=sway.x*.068*cos(reefTime*.54+position.x*.74+sway.y);');};
 seaweed.customProgramCacheKey=()=> 'shiomachi/sargassum';mesh(mov,geo,seaweed);
 const ribbed=scallop(),warm=seabedFinish('#d2b8a0','plain',{roughness:.72,vertexColors:true,side:T.DoubleSide}),ivory=seabedFinish('#f3efdb','plain',{roughness:.74,vertexColors:true,side:T.DoubleSide});
 const sites=[[4.42,11.68,.131,.39],[4.59,11.78,.099,-.46],[2.67,11.13,.103,1.27],[2.83,11.07,.088,.24],[6.31,10.29,.114,1.93],[9.57,12.00,.127,2.4],[12.43,-7.08,.106,.79],[12.31,-7.12,.087,1.87]];
 for(let j=0;j<sites.length;j++){const [x,z,size,a]=sites[j],g=group(still,x,H(x,z)+.013,z);g.rotation.y=a;
  const lo=mesh(g,ribbed,j%3?warm:ivory);lo.scale.set(size,size*.72,size);lo.rotation.z=.08;lo.rotation.x=-.05;
  if(j===0||j===2||j===6){const up=mesh(g,ribbed,ivory,0,.023,-.012);up.scale.set(size*.93,size*.60,size*.95);up.rotation.x=-.36;up.rotation.y=.13;}
 }
}


function suspended(mov,random){
 const p=[],phase=[];for(let i=0;i<108;i++){let channel=i>90;p.push(channel?7.45+random()*5.2:-6.5+random()*18.8,-1.70+random()*1.41,channel?-12.75+random()*8.1:-3.6+random()*16);phase.push(random()*TAU);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('mote',new T.Float32BufferAttribute(phase,1));
 const m=new T.ShaderMaterial({uniforms:{t:clock},transparent:true,depthWrite:false,vertexShader:`uniform float t;attribute float mote;varying float alpha;void main(){vec3 q=position;q.x+=.082*sin(t*.37+mote);q.y+=.083*sin(t*.29+mote*1.7);q.z+=.071*cos(t*.26+mote);vec4 v=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(11./max(1.,-v.z),1.0,3.1);alpha=.10+.12*smoothstep(.52,1.,sin(t*.42+mote));}`,
 fragmentShader:`varying float alpha;void main(){float d=length(2.*gl_PointCoord-1.);if(d>1.)discard;gl_FragColor=vec4(.75,.85,.72,alpha*smoothstep(1.,.05,d));}`});const dust=new T.Points(g,m);dust.renderOrder=1;mov.add(dust);
}
export function buildSubmerged(scene){
 const random=rng(813907),p=group(scene),still=group(p),mov=group(p),attached=[];p.name='Through the sea glass';
 ground(still,random);sedimentSections(still);stones(still,random);chipsAndStars(still,random);inletShelf(still,attached,random);buriedFinds(still,attached,random);
 grassMeadows(mov,random,attached);verge(still,mov,rng(518099));const swim=swimmingFish(mov,random);suspended(mov,random);
 return {root:p,staticGroup:still,update(t,state){clock.value=t;sunWater.value=.88-.51*(state.cloud?state.cloud(4,8):0);swim(t,state);}};
}

