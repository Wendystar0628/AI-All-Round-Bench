import {wetUniforms,wetReflectionGLSL} from './wetQuay.js';
import {T,V,clamp,rng,material,group,mesh,box,cyl,ball,beam,path,hoop,canvasMap,face,instance,planeXZ} from './model.js';
const rand=rng(44231);
const ink=material('#253f45'), iron=material('#455e60'), copper=material('#a57349'), shell=material('#f0e6ce');
function roughnessPaper(){
 const tex=canvasMap(768,768,(g,w,h)=>{
  g.fillStyle='#e2e1d8';g.fillRect(0,0,w,h);
  for(let i=0;i<1100;i++){let x=rand()*w,y=rand()*h,r=rand()*25+1.8;
   g.fillStyle=i%3?'rgba(110,133,126,.030)':'rgba(249,245,218,.22)';
   g.beginPath();for(let j=0;j<8;j++){const a=j*Math.PI/4;let k=.62+rand()*.48;let X=x+Math.cos(a)*r*k,Y=y+Math.sin(a)*r*k*.48;if(j)g.lineTo(X,Y);else g.moveTo(X,Y);}g.closePath();g.fill();
  }
  for(let i=0;i<22500;i++){g.fillStyle=i%4?'rgba(95,116,111,.12)':'rgba(255,253,222,.65)';let r=.35+rand()*1.6;g.fillRect(rand()*w,rand()*h,r*1.5,r);}
 });
 tex.wrapS=tex.wrapT=T.RepeatWrapping;return tex;
}
const paper=roughnessPaper(),concrete=material('#ffffff',{map:paper,roughness:.56,metalness:.065});

const tideClock={value:0};
export function tideTime(t){tideClock.value=t;}
const textureFns=`
 float hh(vec2 p){return fract(sin(dot(p,vec2(27.195,81.714)))*43758.5453);}
 float nv(vec2 p){vec2 cell=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(cell),hh(cell+vec2(1,0)),f.x),mix(hh(cell+vec2(0,1)),hh(cell+1.),f.x),f.y);}
 float fb(vec2 p){return nv(p)*.58+nv(p*2.11+vec2(1.4,3.7))*.28+nv(p*5.3)*.14;}
`;
concrete.onBeforeCompile=s=>{
 Object.assign(s.uniforms,wetUniforms);
 s.vertexShader='varying vec3 slabWorld;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nslabWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
 const basinFn='float basin(vec2 p,vec2 center,vec2 scale,float skew){vec2 v=p-center;v.x+=v.y*skew;return max(0.,1.-length(v/scale));}\n';
 s.fragmentShader='varying vec3 slabWorld;\n'+textureFns+basinFn+wetReflectionGLSL+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec2 pq=slabWorld.xz;
 float coarse=fb(pq*vec2(.71,1.22)+vec2(2.3,-1.3));
 float fine=nv(pq*9.7),grit=nv(pq*66.),seep=fb(pq*.45+vec2(1.3,6.9));
 float hollow=max(
   max(basin(pq,vec2(-9.7,6.93),vec2(1.47,2.05), .39),basin(pq,vec2(-8.68,.85),vec2(1.46,2.46),-.21)),
   max(basin(pq,vec2(-10.45,-2.7),vec2(1.35,2.15),.34),basin(pq,vec2(-8.9,10.94),vec2(1.92,1.13),.38)));
 hollow=max(hollow,max(basin(pq,vec2(-4.05,-5.33),vec2(3.53,.93),1.07),basin(pq,vec2(2.53,-5.06),vec2(3.20,.77),-.54)));
 hollow=max(hollow,max(basin(pq,vec2(9.86,-1.71),vec2(.79,2.49),.045),basin(pq,vec2(7.42,-5.33),vec2(1.63,1.09),.18)));
 float pocket=.52*coarse+.29*seep+.34*hollow+.043*fine;
 float film=smoothstep(.395,.585,pocket);
 float mirrorWet=smoothstep(.543,.616,pocket+.016*grit);
 float pooled=mirrorWet*smoothstep(1.20,1.245,slabWorld.y);
 float damp=smoothstep(.324,.541,pocket);
 float dampRim=smoothstep(.47,.54,pocket)*(1.-smoothstep(.54,.60,pocket));
 float sandgrain=(.94+.085*grit+.025*fine)*(1.-.046*dampRim);
 diffuseColor.rgb*=mix(vec3(.91,.935,.92),vec3(.55,.644,.642),damp)*sandgrain;
 diffuseColor.rgb*=mix(vec3(1.),vec3(.84,.91,.92),film);
 `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 roughnessFactor=mix(.91,.48,film);
 `).replace('#include <opaque_fragment>',`
 float grazing=pow(1.-clamp(abs(normalize(cameraPosition-slabWorld).y),0.,1.),1.18);
 vec3 ripple=wetRain(pq);
 vec3 reflected=wetImage(slabWorld,ripple.xy,mix(3.0,.70,pooled));
 float reflectedWeight=wetReady*(.038*film+pooled*(.33+.49*grazing));
 outgoingLight=mix(outgoingLight,reflected,reflectedWeight);
 outgoingLight+=ripple.z*(vec3(.074,.092,.084)*pooled);
 #include <opaque_fragment>`);
};
concrete.customProgramCacheKey=()=>'shiomachi/wet-apron-v3';
const aggregate=material('#a4a99a',{roughness:.84}),joint=material('#7d8c83');
const blockMat=material('#ffffff',{roughness:.9});
blockMat.onBeforeCompile=s=>{
 s.vertexShader='varying vec3 wallP;\n'+s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nwallP=(modelMatrix*wp).xyz;');
 s.uniforms.tideTime=tideClock;
 s.fragmentShader='varying vec3 wallP; uniform float tideTime;\n'+textureFns+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec2 rel=vec2(wallP.x+wallP.z*.973,wallP.y);
 float splash=fb(rel*vec2(1.8,4.2));float speck=nv(rel*vec2(64.,67.));
 float drip=nv(vec2(rel.x*32.,rel.y*1.43))*nv(vec2(rel.x*5.5,rel.y*1.02));
 float scratches=smoothstep(.89,.967,speck);
 diffuseColor.rgb*=.91+.12*splash+.048*speck;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.32,.28),drip*.16+scratches*.15);
 float tideH=wallP.y+.20*(splash-.46) + .06*sin(wallP.z*2.2+wallP.x*.8)+.04*sin(wallP.x*4.1+wallP.z*3.);
 float tide=smoothstep(-.46,.62,tideH);
 diffuseColor.rgb*=mix(vec3(.25,.46,.43),vec3(1.),tide);
 float seam=smoothstep(.13,.19,tideH)*(1.-smoothstep(.22,.32,tideH));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.43,.34),seam*(.15+.38*splash));
 float crust=(1.-smoothstep(.018,.075,abs(tideH-.47-.055*nv(rel*7.))))*smoothstep(.34,.77,splash);
 diffuseColor.rgb+=vec3(.15,.16,.13)*crust;
 float seaweed=smoothstep(.49,.81,splash+drip*.19)*(1.-smoothstep(-.21,.25,tideH));
 diffuseColor.rgb*=mix(vec3(1.),vec3(.64,.78,.70),seaweed);
 float light=sin(rel.x*3.4+rel.y*5.+1.56*sin(rel.x*1.24-tideTime*.42)+tideTime*.48);
 diffuseColor.rgb+=vec3(.06,.13,.12)*smoothstep(.84,.99,light)*smoothstep(.3,.72,splash)*(1.-smoothstep(-.61,.00,wallP.y));
 `);
};
function pavement(p,x1,x2,z1,z2){
 box(p,(x1+x2)/2,(-2.36+1.11)/2,(z1+z2)/2,x2-x1,3.47,z2-z1,aggregate);
 let slab=box(p,(x1+x2)/2,1.16,(z1+z2)/2,x2-x1,.18,z2-z1,concrete);
 // Use metres for paving UVs, so the aprons share one grain scale.
 slab.geometry=slab.geometry.clone();let uv=slab.geometry.attributes.uv,pos=slab.geometry.attributes.position;
 for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)*slab.scale.x+slab.position.x)/5,(pos.getZ(i)*slab.scale.z+slab.position.z)/5);uv.needsUpdate=true;
}
function masonry(p,blocks,axis,c,a,b,sgn,ya=-2.31,yb=1.19){
 const pals=['#aeb4a5','#c4c4ad','#bac2b0','#a3b1a3','#d0cdb8','#b8bbae'];
 for(let row=0;row<6;row++){const h=(yb-ya)/6;let t=a;
  while(t<b-.001){const len=Math.min(b-t,(row%2&&t===a?.75:1.5)+rand()*.77);
   const body={p:[],s:[],c:pals[Math.floor(rand()*pals.length)]};
   let thick=.055+rand()*.055;body.p=axis==='x'?[t+len*.5,ya+(row+.5)*h,c+sgn*(thick*.5)]:[c+sgn*(thick*.5),ya+(row+.5)*h,t+len*.5];
   body.s=axis==='x'?[len-.017,h-.023,thick]:[thick,h-.023,len-.017];blocks.push(body);t+=len;
  }
 }
}
function caution(p,axis,x,z,len){
 const tx=canvasMap(640,72,(g,w,h)=>{g.fillStyle='#dab24f';g.fillRect(0,0,w,h);
 for(let k=-1;k<10;k++){g.fillStyle='#424a43';g.beginPath();g.moveTo(k*89,0);g.lineTo(k*89+34,0);g.lineTo(k*89-6,h);g.lineTo(k*89-40,h);g.closePath();g.fill();}
 for(let i=0;i<350;i++){g.fillStyle=i%2?'rgba(198,193,162,.55)':'rgba(121,122,101,.35)';g.fillRect(rand()*w,rand()*h,rand()*9+1,rand()*3+1);}
 });let o=group(p,x,1.265,z);if(axis==='z')o.rotation.y=Math.PI/2;
 box(o,0,.07,0,len,.14,.17,aggregate);planeXZ(o,0,.142,0,len,.17,material('white',{map:tx}));face(o,tx,0,.073,.087,len,.115);
}
function nameTile(p){
 const t=canvasMap(768,160,(g,w,h)=>{g.fillStyle='#456267';g.fillRect(0,0,w,h);
 g.strokeStyle='#cfbd8b';g.lineWidth=3;g.strokeRect(8,8,w-16,h-16);
 g.fillStyle='#ece5c8';g.font='600 66px "Yu Mincho","SimSun",serif';g.textAlign='center';g.fillText('汐 待 漁 港',w/2,83);
 g.font='500 23px Georgia';g.fillText('S H I O M A C H I     F I S H I N G     P O R T',w/2,125);
 for(const X of [22,w-22])for(const Y of [22,h-22]){g.fillStyle='#c6b284';g.beginPath();g.arc(X,Y,4,0,7);g.fill();}
 });box(p,-10,-.56,13.10,4.14,.91,.105,iron);face(p,t,-10,-.56,13.155,4.03,.82);
}
function tideGauge(p,x,y,z,angle=0){
 const tx=canvasMap(96,512,(g,w,h)=>{g.fillStyle='#e4debb';g.fillRect(0,0,w,h);g.font='600 26px Georgia';
 for(let i=0;i<30;i++){let yy=8+i*17;g.fillStyle=Math.floor(i/5)%2?'#c35943':'#384d52';g.fillRect(6,yy,i%5===0?49:24,4);if(i%5===0)g.fillText((30-i)/5,57,yy+19);}
 });face(p,tx,x,y,z,.34,2.1,angle);
}
function barnacleStone(){
 let p=[],c=[],idx=[],segments=8;const rim=['#879784','#bdbe9c','#e6dfc0','#eee9cc','#707c66','#455953'];
 for(let k=0;k<6;k++)for(let j=0;j<segments;j++){let a=j/segments*2*Math.PI,r=[.99,.87,.60,.38,.33,.001][k]*(1+.10*Math.cos(a*3.0)+.071*Math.sin(a*2.));
 let z=[0,.15,.64,.76,.53,.51][k]+(k>1&&k<5?.08*Math.sin(a*3.):0);
 p.push(r*Math.cos(a)+(k*.018),r*Math.sin(a)*.92+k*.011,z);let col=new T.Color(rim[k]);col.multiplyScalar(.93+.10*((j+2)%3)/2);c.push(col.r,col.g,col.b);
 if(k){let i=(k-1)*segments+j,n=(k-1)*segments+(j+1)%segments;idx.push(i,n,i+segments,n,n+segments,i+segments);}}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function oysterShell(){
 let p=[],cols=[],ix=[],n=18;for(let k=0;k<=6;k++)for(let j=0;j<n;j++){
 let f=k/6,a=j*2*Math.PI/n,r=f*(1+.094*Math.cos(5*a)+.062*Math.cos(3*a+.5));
 let x=Math.cos(a)*r*(.78+.17*Math.sin(a)),y=Math.sin(a)*r*1.19;
 let z=.47*(1-f*f)+.093*Math.cos(a*7.+f*4)*f+.047*Math.sin(f*18.);p.push(x,y,z);
 let color=new T.Color(k===6?'#71867a':k===5?'#dbd3b6':k===4?'#a7ac91':k===3?'#d1c7ac':'#aaa796');color.multiplyScalar(.94+.06*Math.cos(a*5.));cols.push(color.r,color.g,color.b);
 if(k){let i=(k-1)*n+j,h=(k-1)*n+(j+1)%n;ix.push(i,i+n,h,h,i+n,h+n);}}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.setIndex(ix);g.computeVertexNormals();return g;
}
export function buildTerrain(scene){
 const p=group(scene);p.name='Cast quay and slipway';const seabottom=material('#314e51');
 box(p,0,-2.57,0,26.22,.25,26.22,seabottom);box(p,0,-2.429,0,26.14,.045,26.14,material('#b8ad8c'));box(p,0,-2.356,0,26.08,.11,26.08,material('#738f87'));
 pavement(p,-13,-7,-4,13);pavement(p,-13,7,-13,-4);pavement(p,7,11.05,-7,-4);pavement(p,8.84,11.05,-4,1.65);
 const walls=[];for(const a of [['x',13,-13,-7,1],['z',-13,-13,13,-1],['x',-13,-13,7,-1],['z',-7,-4,13,1],['x',-4,-7,8.84,1],['z',8.84,-4,1.65,-1],['x',1.65,8.84,11.05,1],['z',11.05,-7,1.65,1],['x',-7,7,11.05,-1],['z',7,-13,-7,1]])masonry(p,walls,...a);
 instance(p,new T.BoxGeometry(),blockMat,walls);
 // Expansion joints and channel drains follow the functional circulation paths.
 for(let z=-2;z<13;z+=3.45)box(p,-10,1.253,z,5.92,.006,.014,joint);
 for(let x=-11.4;x<10;x+=3.62)box(p,x,1.253,-5.42,.012,.004,2.78,joint);
 for(let i=0;i<4;i++){let z=-2.2+i*3.8;box(p,-7.67,1.256,z,.22,.01,.79,iron);
 for(let j=0;j<8;j++)box(p,-7.67,1.263,z-.318+j*.090,.207,.014,.042,aggregate);}
 for(const [x,z,len] of [[-5.69,-4.14,1.9],[-1.3,-4.14,2],[4.2,-4.14,2.35],[7.85,-4.14,1.25]])caution(p,'x',x,z,len);
 for(const z of [-2.7,1.45,5.65])caution(p,'z',-7.15,z,z===11.85?1.25:1.55);
 for(let i=0;i<5;i++){
 let x=-6.81+i*.39,h=1.16-i*.193;box(p,x,(h-.54)/2,9.28,.405,h+.54,2.48,aggregate);
 box(p,x,h+.026,9.28,.42,.055,2.5,concrete);
 }
 box(p,-4.52,.08,9.28,1.08,.27,2.5,aggregate);
 for(let z of [8.18,10.36]){let ty=hoop(p,-3.97,.02,z,.18,.085,ink,'yz');ty.scale.y=1.35;beam(p,[-4.08,.235,z],[-3.955,.02,z],.022,copper);}
 // Minimal iron handrail along a single side leaves a clear view of the steps.
 for(let i of [0,2,4]){let x=-6.81+i*.39,h=1.2-i*.193;beam(p,[x,h,10.47],[x,h+.71,10.47],.029,iron);}
 beam(p,[-6.98,1.999,10.47],[-5.11,1.077,10.47],.035,iron);
 // Salt-streaked ladders are bolted through the coping.
 for(const [x,z,rot] of [[-7.005,2.35,Math.PI/2],[.35,-4.015,0],[9.98,1.68,0]]){
 let g=group(p,x,0,z);g.rotation.y=rot;for(const xx of [-.22,.22]){
 path(g,[[xx,-1.15,.19],[xx,.75,.19],[xx,1.44,.18],[xx,1.53,.08],[xx,1.52,-.17],[xx,1.26,-.21]],.036,copper,8,24);
 for(let yy of [-.68,.62])beam(g,[xx,yy,0],[xx,yy,.2],.031,iron);
 }
 for(let i=0;i<8;i++)beam(g,[-.22,-.97+i*.29,.19],[.22,-.97+i*.29,.19],.026,iron);
 }
 tideGauge(p,-6.884,-.05,6.94,Math.PI/2);tideGauge(p,8.07,.11,-3.885);nameTile(p);
 // The back channel meets its curved breakwater and landing in outerport.js.
 const crusts=[],oysters=[],orient=new T.Euler(),turn=new T.Quaternion(),twist=new T.Quaternion();
 for(let k=0;k<86;k++){const left=k%2===0,a=left?-3.6+rand()*16.3:-6.4+rand()*15.0;
 let yy=-.14-rand()*1.53;for(let j=0;j<3+rand()*7;j++){let u=a+(rand()-.5)*.48,v=yy+(rand()-.5)*.29,calcium=rand()>.27,r=calcium?.044+rand()*.069:.065+rand()*.085;
 turn.setFromAxisAngle(V(0,1,0),left?Math.PI/2:0);twist.setFromAxisAngle(V(0,0,1),rand()*6.28);turn.multiply(twist);orient.setFromQuaternion(turn);
 (calcium?crusts:oysters).push({p:left?[-6.921,v,u]:[u,v,-3.921],s:[r,r*(.84+rand()*.40),r],r:[orient.x,orient.y,orient.z]});}}
 const salt=material('#ffffff',{vertexColors:true,side:T.DoubleSide,roughness:.91});instance(p,barnacleStone(),salt,crusts);instance(p,oysterShell(),salt,oysters);return p;
}

