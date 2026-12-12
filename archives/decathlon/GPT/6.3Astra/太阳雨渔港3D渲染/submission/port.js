import * as T from 'three'
import {OrbitControls} from './lib/OrbitControls.js'
const scene=new T.Scene(), cam=new T.PerspectiveCamera(33,1,.045,150)
const renderer=new T.WebGLRenderer({powerPreference:'high-performance',preserveDrawingBuffer:true})
document.body.appendChild(renderer.domElement)
const controls=new OrbitControls(cam,renderer.domElement)
controls.maxPolarAngle=Math.PI*.55;controls.minDistance=.42;controls.maxDistance=138;controls.zoomToCursor=true;controls.zoomSpeed=1.55
const PI=Math.PI,tau=2*PI,{sin,cos,sqrt,exp,abs,max,min,floor,pow}=Math,V=(...p)=>new T.Vector3(...p),C=c=>new T.Color(c)
let seed=1951
function r(a=0,b=1){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
const pick=a=>a[floor(r(0,a.length))],clamp=x=>max(0,min(1,x)),ease=x=>clamp(x)**2*(3-2*clamp(x)),pulse=(t,a,b,d=1)=>ease((t-a)/d)*ease((b-t)/d)
const white=0xfffdf3,navy=0x254151,iron=0x25323e,steel=0x819aa1,silver=0xc1d0cc,blue=0x208baf,red=0xea4937,orange=0xff6523,yellow=0xffbf24,wood=0xb5794e,teal=0x237477,rust=0xa45131,grey=0xadb8b7
let anim=[],clock={value:0},shade={value:0},wind={value:0}
function add(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o}
const G=(p,x,y,z,a=0)=>{let o=add(p,new T.Group(),x,y,z);o.rotation.y=a;return o}
const world=G(scene),moving=G(scene)
const mats=new Map()
function mat(c){if(c.isMaterial)return c
 if(!mats.has(c))mats.set(c,new T.MeshLambertMaterial({color:c}))
 return mats.get(c)}
const clear=(c,opacity,opts={})=>new T.MeshBasicMaterial({color:c,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,...opts}),lit=c=>new T.MeshBasicMaterial({color:c})
const glass=clear(0x98eaf6,.065),shine=clear(0xfcffff,.53),darkglass=0x326279
const cube=new T.BoxGeometry(),orb=new T.SphereGeometry(1,14,10),stone=new T.DodecahedronGeometry(1),plane=new T.PlaneGeometry()
function mesh(p,g,c,x,y,z){let o=add(p,new T.Mesh(g,mat(c)),x,y,z);o.receiveShadow=true;o.castShadow=!o.material.transparent;return o}
function size(o,...s){o.scale.set(...s);return o}
const B=(p,c,x,y,z,w,h,d)=>size(mesh(p,cube,c,x,y,z),w,h,d),S=(p,c,x,y,z,w,h=w,d=w,g=orb)=>size(mesh(p,g,c,x,y,z),w,h,d)
const D=(p,c,x,y,z,w,h,b=w,n=16)=>mesh(p,new T.CylinderGeometry(w,b,h,n),c,x,y,z)
function rod(p,c,a,b,r,s=r,n=8){let v=V(...b).sub(V(...a)),o=D(p,c,...V(...a).lerp(V(...b),.5).toArray(),s,v.length(),r,n);o.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());return o}
function ring(p,c,x,y,z,R,t,ax='z',arc=tau,n=24){let o=mesh(p,new T.TorusGeometry(R,t,6,n,arc),c,x,y,z);if(ax=='y')o.rotation.x=-PI/2;if(ax=='x')o.rotation.y=PI/2;return o}
function tube(p,c,path,t,n=path.length*3){let g=new T.TubeGeometry(new T.CatmullRomCurve3(path.map(pt=>V(...pt))),n,t,6);return mesh(p,g,c)}
function geo(pts,idx,uv){let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));if(idx)g.setIndex(idx);if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g}
function quad(p,c,...pts){let m=mat(c);m.side=T.DoubleSide;return mesh(p,geo(pts,[0,1,2,2,3,0],[0,0,1,0,1,1,0,1]),m)}
function canvas(w,h,draw){let a=document.createElement('canvas');a.width=w;a.height=h;draw(a.getContext('2d'),w,h);let t=new T.CanvasTexture(a);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
function print(p,x,y,z,w,h,draw,az=0,el=0,basic=false){
 let m=new (basic?T.MeshBasicMaterial:T.MeshLambertMaterial)({map:typeof draw=='function'?canvas(512,max(96,Math.round(512*h/w)),draw):draw,alphaTest:.35,side:T.DoubleSide})
 let o=size(mesh(p,plane,m,x,y,z),w,h,1);o.rotation.set(el,az,0,'YXZ');o.castShadow=false;return o}
function text(k,str,x,y,h,c='white',width){k.fillStyle=c;k.font='900 '+h+'px "Yu Gothic","Microsoft YaHei",sans-serif';k.textAlign='center';k.textBaseline='middle';k.fillText(str,x,y,width||k.canvas.width*.95)}
function label(str,bg,fg,small=''){return(k,w,h)=>{if(bg){k.fillStyle=bg;k.fillRect(0,0,w,h);k.strokeStyle=fg;k.lineWidth=3;k.strokeRect(9,9,w-18,h-18)}
 text(k,str,w/2,h*(small?.39:.52),h*(small?.49:.71),fg,w*.89);if(small)text(k,small,w/2,h*.78,h*.18,fg,w*.82)}}
// Fold rigid assemblies into shared buffers. Moving parts keep their own local frames.
function batch(root){
 root.updateWorldMatrix(true,true)
 const inv=root.matrixWorld.clone().invert(),bags=new Map(),rem=[]
 root.traverse(o=>{
 if(!o.isMesh||o.userData.keep)return
 let m=o.material,plain=m.isMeshLambertMaterial&&!m.map&&!m.transparent,key=plain?(m.side?'two':'one'):m
 if(!bags.has(key))bags.set(key,{pos:[],norm:[],col:[],uv:[],idx:[],m:plain?new T.MeshLambertMaterial({vertexColors:true,side:m.side}):m})
 let bag=bags.get(key),a=o.geometry.attributes,offset=bag.pos.length/3,mt=inv.clone().multiply(o.matrixWorld),nm=new T.Matrix3().getNormalMatrix(mt),v=V()
 for(let i=0;i<a.position.count;i++){
 v.fromBufferAttribute(a.position,i).applyMatrix4(mt);bag.pos.push(v.x,v.y,v.z)
 v.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);bag.norm.push(v.x,v.y,v.z)
 if(plain)bag.col.push(m.color.r,m.color.g,m.color.b)
 if(m.map)bag.uv.push(a.uv.getX(i),a.uv.getY(i))}
 let ix=o.geometry.index;for(let i=0;i<(ix?.count||a.position.count);i++)bag.idx.push(offset+(ix?ix.getX(i):i))
 rem.push(o)})
 rem.forEach(o=>o.removeFromParent())
 for(let {pos,norm,col,uv,idx,m} of bags.values()){
 let g=new T.BufferGeometry();for(let [name,data,n] of [['position',pos,3],['normal',norm,3],['color',col,3],['uv',uv,2]])if(data.length)g.setAttribute(name,new T.Float32BufferAttribute(data,n))
 g.setIndex(idx);let o=mesh(root,g,m);o.userData.keep=true;if(m.map?.isCanvasTexture&&m.alphaTest)o.castShadow=false}
 return root}
const smudge=canvas(128,128,k=>{let a=k.createRadialGradient(64,64,0,64,64,64);a.addColorStop(0,'white');a.addColorStop(.52,'#ffffff97');a.addColorStop(1,'#ffffff00');k.fillStyle=a;k.fillRect(0,0,128,128)})
const ao=clear(0x123d49,.42,{map:smudge})
function spot(p,x,y,z,w,d,m=ao){let o=size(mesh(p,plane,m,x,y,z),w,d,1);o.rotation.x=-PI/2;return o}
const sun=add(scene,new T.DirectionalLight(0xffedd0,2.91),13,19,8)
scene.add(new T.HemisphereLight(0xd0edff,0x83bfd0,1.735))
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.2,far:55});sun.shadow.mapSize.set(4096,4096);sun.shadow.bias=-.00013;sun.shadow.normalBias=.012
scene.fog=new T.FogExp2(0xdff9ff,.00251)
scene.background=C(0xdff8fb)
const css=`
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
`
T.ShaderChunk.common+=css.replaceAll('noise(','lagoonNoise(').replaceAll('hash(','lagoonHash(')
T.ShaderChunk.common+='\nuniform float time,cloud; varying vec3 vHarbor;\n'
T.ShaderChunk.project_vertex+='\nvHarbor=(modelMatrix*vec4(transformed,1.)).xyz;\n'
T.ShaderChunk.opaque_fragment=`
 float cloudMask=smoothstep(0.,4.,cloud-vHarbor.x+.35*vHarbor.z)*(1.-smoothstep(19.,25.,cloud-vHarbor.x+.35*vHarbor.z));
 outgoingLight*=mix(vec3(1.),vec3(.59,.73,.82),cloudMask);
 if(vHarbor.y<0.&&vHarbor.y>-2.465&&vHarbor.x>-5.04&&vHarbor.z>-4.32){
   float h=-vHarbor.y;
   vec2 q=vHarbor.xz+vHarbor.y*vec2(.7,.36);
   float n=lagoonNoise(q*1.73+time*.164)+.47*lagoonNoise(q*3.28-time*.212);
   float lens=1.-smoothstep(.012,.069,abs(n-.769));
   float rays=smoothstep(.27,.73,lagoonNoise(q*vec2(1.72,.56)+time*.182));
   outgoingLight*=vec3(.45,.878,.91)*(.76+.35*rays+.26*lens);
   outgoingLight+=vec3(.042,.108,.098)*lens;
   float dist=min(12.-vHarbor.z,12.-vHarbor.x);
   float veil=clamp(.065*h+.052*dist,.05,.635);
   outgoingLight=mix(outgoingLight,vec3(.013,.29,.36),veil);
 }
`+T.ShaderChunk.opaque_fragment
for(let type of ['lambert','basic']){
 T.ShaderLib[type].uniforms.time=clock;T.ShaderLib[type].uniforms.cloud=shade
}
const prog=T.Material.prototype.onBeforeCompile
T.Material.prototype.onBeforeCompile=function(shader,ren){prog.call(this,shader,ren);shader.uniforms.time=clock;shader.uniforms.cloud=shade}
const pigment=canvas(1024,1024,(k,w)=>{
 k.fillStyle='#e8e7df';k.fillRect(0,0,w,w)
 for(let i=0;i<56000;i++){let a=i<600?r(8,80):r(.2,2.7);k.fillStyle=pick(['#527586','#967456','#ffffff'])+(i<600?'08':pick(['28','10','40']));k.beginPath();k.ellipse(r(0,w),r(0,w),a,a*r(.2,1),r(0,4),0,tau);k.fill()}
 for(let i=0;i<13;i++){let x=r(0,w),y=r(0,w);k.strokeStyle='#44596849';k.lineWidth=r(.3,2);k.beginPath();k.moveTo(x,y);for(let j=0;j<r(3,17);j++)k.lineTo(x+=r(-6,17),y+=r(-11,6));k.stroke()}})
const concrete=c=>new T.MeshLambertMaterial({color:c,map:pigment}),cement=concrete(0xe5eceb),wall=concrete(0xa3b7bf)
// Rain-slick concrete. The glints pick out smooth patches between dry grains.
cement.onBeforeCompile=function(shader,ren){
 T.Material.prototype.onBeforeCompile.call(this,shader,ren)
 shader.fragmentShader=css+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(abs(vHarbor.y-1.15)<.006){
   vec2 st=vHarbor.xz;
   float grain=noise(st*43.);
   float moisture=.56*noise(st*1.7)+.28*noise(st*5.)+.16*grain;
   float slick=smoothstep(.48,.59,moisture);
   vec3 dir=normalize(cameraPosition-vHarbor);
   float fresnel=pow(1.-abs(dir.y),2.);
   vec3 spec=reflect(-dir,normalize(vec3((grain-.5)*.14,1.,(noise(st*7.)-.5)*.15)));
   float sunlit=pow(max(0.,dot(spec,normalize(vec3(10.,19.,9.)))),28.);
   outgoingLight*=mix(vec3(1.),vec3(.77,.87,.94),slick);
   outgoingLight+=vec3(.66,.86,1.)*(.08+.51*fresnel)*slick;
   outgoingLight+=vec3(1.,.86,.62)*(.05+.46*slick)*sunlit;
 }
 #include <opaque_fragment>`)
}
const Y=1.15

// A horizontal mirror for the quay and the open basin
const mirrorCam=cam.clone(),mirror=new T.WebGLRenderTarget(1024,768),puddleRT=new T.WebGLRenderTarget(512,384)
const basin=G(scene),pool=G(scene),level=new T.Plane(V(0,1,0),0)
function reflect(y,rt,M){
 let p=cam.position,u=cam.getWorldDirection(V())
 if(p.y<y)return
 mirrorCam.projectionMatrix.copy(cam.projectionMatrix)
 mirrorCam.position.set(p.x,2*y-p.y,p.z)
 mirrorCam.up.set(0,-1,0);u.y*=-1;mirrorCam.lookAt(u.add(mirrorCam.position));mirrorCam.updateMatrixWorld()
 M.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse)
 level.constant=-y+.015;renderer.clippingPlanes=[level]
 renderer.setRenderTarget(rt);renderer.render(scene,mirrorCam)
 renderer.clippingPlanes=[]
}
const M=new T.Matrix4(),MP=M.clone()
const hulls=Array.from({length:4},()=>new T.Vector4())
const fronts=Array.from({length:12},()=>V())
function water(mode){
 return new T.ShaderMaterial({transparent:true,depthWrite:true,side:T.DoubleSide,uniforms:{t:clock,glassMap:{value:mode==1?puddleRT.texture:mirror.texture},proj:{value:mode==1?MP:M},gust:wind,cloud:shade,hulls:{value:hulls},fronts:{value:fronts}},vertexShader:`
 varying vec3 P;uniform float t;
 void main(){P=(modelMatrix*vec4(position,1.)).xyz;
 ${mode==0?'P.y+=.020*sin(P.z*3.+P.x*2.+t*1.6)+.012*sin(P.z*5.-P.x-t*1.7);':''}
 gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}
 `,fragmentShader:`varying vec3 P;uniform sampler2D glassMap;uniform mat4 proj;uniform float t,gust,cloud;
 uniform vec4 hulls[4];uniform vec3 fronts[12];
 ${css}
 void main(){
 vec2 p=P.xz;
 float dark=smoothstep(0.,4.,cloud-P.x+.35*P.z)*(1.-smoothstep(19.,25.,cloud-P.x+.35*P.z));
 float h=clamp(-P.y*.4,0.,1.);
 ${mode==2?`vec3 c=mix(vec3(.04,.76,.72),vec3(.008,.21,.32),h);float lens=noise(vec2((P.x+P.z)*2.85+P.y*1.86+t*.17,P.y*.36));
 c+=.087*lens+.041*noise(vec2(P.x+P.z,P.y)*4.+t*.2);
 c+=vec3(.41,.67,.59)*(1.-smoothstep(.012,.045,h));
 gl_FragColor=vec4(c,.139+.091*h+.127*smoothstep(.65,.87,lens));return;`:''}
 float lee=0.,lip=0.;
 for(int i=0;i<4;i++){
   vec4 boat=hulls[i];vec2 delta=p-boat.xy;
   vec2 axis=boat.zw;
   vec2 rel=vec2(dot(delta,axis),dot(delta,vec2(axis.y,-axis.x)));
   float sd=length(vec2(rel.x*.414,rel.y))-.99;
   lee=max(lee,1.-smoothstep(-.18,.87,sd));
   lip=max(lip,1.-smoothstep(.02,.115,abs(sd)));
 }
 float train=0.;
 if(mod(t,75.)>42.&&mod(t,75.)<69.){
   for(int i=0;i<12;i++){
     vec3 front=fronts[i];
     float r=length(front.xy-p),dt=mod(t,75.)-front.z-r*.54;
     train+=sin(dt*4.72)*smoothstep(0.,.62,dt)*(1.-smoothstep(.8,3.4,dt))/(1.+r*.52);
   }
 }
 float f=noise(p*.475+t*.071);
 float b=noise(p*vec2(1.84,4.72)+vec2(t*.425,f*1.67+t*.622));
 float a=noise(p*vec2(1.14,2.7)+vec2(f*2.6-t*.385,t*.459));
 float g=exp(-pow(abs(P.x*.6+P.z-gust)*.52,2.));
 float ripple=noise(p*vec2(4.6,14.)+vec2(a*3.,t*1.65+train));
 vec4 v=proj*vec4(P,1.);
 vec2 q=v.xy/v.w*.5+.5;
 vec2 offset=vec2(a-.5,(b-.5)*1.9+(a-.5)*1.3+(g+.22)*(ripple-.5)+train*.39);
 q+=offset*${mode==1?'.006':'.0145'}*clamp(23./v.w,.5,2.);
 vec3 refl=texture2D(glassMap,q).rgb;
 float lum=dot(refl,vec3(.27,.57,.16));
 float tw=smoothstep(.837,.875,ripple*.63+b*.37+g*.088+max(train,0.)*.089);
 ${mode==1?`gl_FragColor=vec4(refl*vec3(.92,.97,1.)+.085+tw*.35,.48);return;`:''}
 vec3 col=mix(vec3(.009,.35,.48),vec3(.106,.85,.755),smoothstep(.09,.91,f*.77+.23*a));
 col+=step(.65,b*.61+a*.39)*.069+step(.71,a)*.03;
 float coastline=min(min(P.x+5.,P.z+4.25),max(abs(P.x-8.72)-1.23,P.z-2.5));
 float murk=smoothstep(.0,2.1,coastline);
 col*=mix(vec3(.28,.55,.68),vec3(1.),murk);
 vec3 tiles=lum<.135?vec3(.005,.089,.167):lum<.415?vec3(.01,.257,.349):lum<.77?vec3(.144,.574,.663):vec3(.793,.979,1.);
 if(refl.r>refl.g*1.4)tiles=mix(tiles,refl,.59);
 float sky=step(.923,refl.g)*step(.94,refl.b)*step(.70,refl.r)*step(refl.r,.78);
 col=mix(col,tiles,mix(.75,.034,sky));
 col=mix(col,vec3(.01,.15,.195),.61*lee);
 float hl=smoothstep(.72,.738,ripple*.4+a*.36+b*.24);
 float breaking=smoothstep(.65,.75,ripple*.4+b*.6+train*.089);
 col+=hl*vec3(.123,.191,.177)+tw*vec3(1.25,1.09,.74);
 col+=vec3(.731,.94,.97)*breaking*(lip+.61*(1.-smoothstep(.02,.22,coastline)));
 col+=smoothstep(.255,.31,train)*vec3(.081,.159,.126);
 col*=1.-.37*dark;
 if(cameraPosition.y<0.) col=vec3(.22,.85,.8);
 gl_FragColor=vec4(col,.852+.125*tw);}`})
}
const surf=water(0),cut=water(2),wet=water(1)
let sea=mesh(basin,new T.PlaneGeometry(17,16.25,110,110),surf,3.5,0,3.875);sea.rotation.x=-PI/2;sea.castShadow=false;sea.renderOrder=-4
for(let [x,z,w,a] of [[3.5,12,17,0],[12,3.875,16.25,PI/2]]){
 let o=size(mesh(basin,plane,cut,x,-1.235,z),w,2.49,1);o.rotation.y=a;o.castShadow=false;o.renderOrder=-3}
let puddles=[]
function puddle(x,z,w,d,y=Y){
 let pts=[[0,0,0]],ix=[]
 for(let i=0;i<64;i++){let a=i*tau/64,l=.85+.09*sin(a*5)+.12*cos(a*3)+r(-.07,.07);pts.push([w*l*cos(a),0,d*l*sin(a)]);ix.push(0,i+1,(i+1)%64+1)}
 let o=mesh(pool,geo(pts,ix),wet,x,y+.011,z);o.castShadow=false;o.renderOrder=-2;puddles.push([x,z,w,d,y])}
const rt=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:4});rt.depthTexture=new T.DepthTexture(1,1)
let screen=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
let final=new T.ShaderMaterial({uniforms:{tex:{value:rt.texture},zbuf:{value:rt.depthTexture},unit:{value:new T.Vector2()},rayMat:{value:cam.matrixWorld},focal:{value:cam.projectionMatrixInverse},near:{value:cam.near},far:{value:cam.far},t:clock},vertexShader:'varying vec2 U;void main(){U=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
uniform mat4 rayMat,focal;uniform sampler2D tex,zbuf;uniform vec2 unit;uniform float near,far,t;varying vec2 U;
${css}
float depth(vec2 q){return near*far/(far-texture2D(zbuf,q).x*(far-near));}
void main(){
 float d=depth(U);vec3 c=texture2D(tex,U).rgb;
 float edge=0.,ao=0.;vec3 halo=vec3(0.);
 vec2 px=unit*max(1.,.00083/unit.y);
 for(int i=0;i<8;i++){
 float a=float(i)*.7854;
 vec2 v=vec2(cos(a),sin(a))*px;
 float n=depth(U+v);
 float s=(n-d)/d;
 edge+=smoothstep(.0018,.012,s);
 float k=depth(U+v*4.);
 ao+=smoothstep(.002,.008,(d-k)/d)*(1.-smoothstep(.14,.68,d-k));
 for(int j=0;j<3;j++){
    vec3 color=texture2D(tex,U+v*(1.9+float(j*j)*2.65)).rgb;
    halo+=max(vec3(0.),min(color,vec3(2.8))-.795);
 }
 }
 if(d>145.){
 float n=noise(U*vec2(4.,9.)+t*.009)+.45*noise(U*vec2(10.,21.)+.03*t);
 c=mix(vec3(.94,1.,.99),vec3(.48,.845,.95),U.y)+.08*smoothstep(.6,1.3,n);
 vec2 uv=U-vec2(.49,.195);
 c-=vec3(.427,.231,.165)*exp(-pow(abs(uv.x)*3.15,2.)-pow(abs(uv.y+uv.x*.14)*7.7,2.))*smoothstep(22.,48.,length(rayMat[3].xyz));
 vec3 ray=normalize(mat3(rayMat)*(focal*vec4(2.*U-1.,1.,1.)).xyz);
 float az=atan(ray.x,-ray.z),y=ray.y;
 float layer=smoothstep(-.34,-.085,y)*(1.-smoothstep(.18,.7,y))*smoothstep(.15,1.5,rayMat[3].y);
 float n1=noise(vec2(az*7.-t*.031,y*28.))*.65+.35*noise(vec2(az*14.-t*.017,y*49.));
 vec3 sky=mix(vec3(.87,.98,1.),vec3(.236,.703,.977),smoothstep(.0,.34,y));
 sky+=.161*smoothstep(.43,.61,n1);
 float ridge=noise(vec2(az*9.,1.))*.067+.021*noise(vec2(az*41.,1.));
 if(y<ridge)sky=mix(vec3(.525,.799,.866),vec3(.718,.881,.92),n1);
 if(y<.005)sky=vec3(.404,.79,.87)+.049*noise(vec2(az*9.,y*768.-t));
 // Compressed perspective on the outer breakwater, behind the beacon.
 float u=fract(az*.63662+.266);
 float bottom=-.018+.009*u;
 float wharf=bottom+.011+.001*noise(vec2(u*180.,3.));
 if(u<.417&&y<=wharf&&y>bottom)sky=vec3(.241,.455,.552)+.046*step(.12,fract(u*76.))+.06*step(wharf-.002,y);
 if(u<.417&&abs(y-bottom)<.0016*noise(vec2(az*156.,t)))sky=vec3(.79,.984,1.);
 if(abs(u-.005)<.003&&y<.016&&y>wharf)sky=vec3(.91,.48,.427);
 if(abs(u-.005)<.004&&y>=.015&&y<.019)sky=vec3(.284,.456,.58);
 if(u<.414&&abs(fract(u*8.)-.25)<.0045&&y<wharf+.012&&y>wharf)sky=vec3(.287,.437,.532);
 // Silhouette of the inter-island trawler. Thin spray breaks the horizon behind it.
 float bx=fract(az*.477465-t*.0054+.271)-.5;
 float by=y-.0013+sin(t*1.5)*.00054;
 float bow=abs(bx-.002);
 if(bow<.018+by*.6&&by<.005+.003*smoothstep(.011,.02,bx)&&by>-.003) sky=vec3(.172,.342,.458);
 if(abs(bx-.003)<.007&&by>.004&&by<.014)sky=mix(vec3(.26,.51,.616),vec3(.825,.954,1.),step(by,.009));
 if(abs(bx-.002)<.009&&by>.013&&by<.015||abs(bx)<.00048&&by>.013&&by<.027||abs(bx+.011)<.00034&&by>.004&&by<.026)sky=vec3(.225,.376,.474);
 if(bx<-.009&&bx>-.065&&abs(by+.002)<.003*noise(vec2(bx*268.,t)))sky=vec3(1.);
 float mist=noise(vec2(az*6.+t*.041,y*37.));
 sky=mix(sky,vec3(.926,.978,1.),(.195+.42*mist)*exp(-abs(y)*14.));
 c=mix(c,sky,layer);
 }else{
 c=mix(c,vec3(.012,.055,.098),min(.60,edge*.22));
 c*=1.-ao*.048;
 c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.12);
 c*=vec3(1.065,1.04,1.028);c+=.006;
 }
 c+=halo*vec3(.014,.011,.007);
 c=pow(max(c,vec3(0.)),vec3(.4545));
 c+=(hash(gl_FragCoord.xy)-.5)*.012;
 gl_FragColor=vec4(c,1.);
}`})
screen.add(new T.Mesh(new T.PlaneGeometry(2,2),final))
function resize(){
 let w=innerWidth,h=innerHeight;cam.aspect=w/h;cam.updateProjectionMatrix()
 renderer.setSize(w,h);rt.setSize(w,h);mirror.setSize(floor(w*.65),floor(h*.65));puddleRT.setSize(floor(w*.4),floor(h*.4));final.uniforms.unit.value.set(1/w,1/h)}
function render(){
 cam.updateMatrixWorld();basin.visible=pool.visible=false
 renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true
 reflect(0,mirror,M);reflect(Y,puddleRT,MP)
 basin.visible=pool.visible=true
 renderer.setRenderTarget(rt);renderer.render(scene,cam);renderer.setRenderTarget(null);renderer.render(screen,flat)}

// Masonry and intertidal life
const pier=G(world,0,Y,0)
B(world,0x38555d,0,-2.65,0,24,.36,24)
B(world,0x71908a,3.5,-2.48,3.875,17,.2,16.25)
function quay(x,z,w,d,n,m){
 B(world,wall,x,-.81,z,w-.045,3.38,d-.045)
 for(let i=0;i<n;i++)for(let j=0;j<m;j++)
 B(pier,cement,x+w*((i+.5)/n-.5),-.143,z+d*((j+.5)/m-.5),w/n-.012,.286,d/m-.012)
}
quay(-8.5,-1.485,7,21.03,3,9);quay(-10.68,10.515,2.64,2.97,1,1);quay(3.5,-8.125,17,7.75,7,3)
const masonry=[0x98a6a9,0x899b9e,0x8d9fa3,0xa3aeb0,0xb6bfbc].map(concrete)
// Salt and seaweed leave several irregular high-water marks.
const saltFilm=canvas(1536,192,(k,w,h)=>{
 let saved=seed
 for(let x=0;x<w;x++){
 let cap=46+9*sin(x*.018)+6*sin(.048*x+.7)+3*sin(.41*x)+r(-4,4)
 let band=cap+18+9*sin(.14*x)+r(-5,5)
 k.fillStyle='#86a09b6a';k.fillRect(x,cap-21,1,172)
 k.fillStyle='#36545297';k.fillRect(x,cap,1,149)
 k.fillStyle='#6a763dc2';k.fillRect(x,band,1,r(8,33))
 k.fillStyle='#d4c9a964';k.fillRect(x,cap-1,1,r(1,5))
 if(r()<.12){k.fillStyle='#26474576';k.fillRect(x,cap+3,3,r(16,82))}}
 for(let i=0;i<1104;i++){
 k.fillStyle=i%3?'#a9a87769':'#e3ddae9c';k.fillRect(r(0,w),r(32,155),r(1,6),r(1,3))}
 seed=saved})
const tideMaterial=clear(0xffffff,.71,{map:saltFilm})
function face(x,z,w,a,seaSide=false){
 let p=G(world,x,0,z,a),n=Math.round(w/1.62)
 let bands=max(1,Math.round(w/5.49))
 for(let k=0;k<bands;k++)size(mesh(p,plane,tideMaterial,(k+.5)*w/bands-w*.5,-.103,.064),w/bands,.776,1)
 for(let j=0;j<5;j++)for(let i=0;i<n;i++){
 let xx=-w/2+(i+.5)*w/n,yy=.53-j*.665
 B(p,j>=2?pick([0x526e73,0x427174,0x5d8280]):pick(masonry),xx,yy,-.118,w/n-.018,.651,.27)
 if(j==1){
 B(p,0x5c8180,xx,-.235,.023,w/n-.012,r(.38,.58),.03)
 for(let k=0;k<20;k++){let X=xx+r(-.46,.46)*w/n,h=r(.04,.34)
 B(p,pick([0x647e77,0x435e58,0x597b78]),X,-.12,.045,r(.018,.096),h,.02)
 if(!seaSide||k%3==0)S(p,pick([0xd9d8b5,0x839080,0xc0b59e]),X,r(-.36,.09),.065,r(.02,.075),r(.027,.092),.045,stone)}}
 if(j==0){
 for(let k of [-1,1])D(p,0x647578,xx+.32*k,.63,.022,.034,.016).rotation.x=PI/2
 if(i%3==1){for(let l=-2;l<=2;l++)B(p,l%2?0x98684a:0x986048,xx+.011*l,.483-.035*cos(i*l),.021,.014,.169+.112*cos(l*i+1),.004);ring(p,rust,xx,.44,.09,.135,.023);rod(p,iron,[xx,.56,0],[xx,.56,.13],.038)}}
 }}
face(-10.68,12,2.64,0,true);face(-5,2.39,13.28,PI/2);face(3.5,-4.25,17,0);face(12,-8.125,7.75,PI/2,true);face(0,-12,24,PI,true);face(-12,0,24,-PI/2,true)
function ladder(x,z,a){
 let p=G(world,x,Y,z,a)
 for(let i of [-.255,.255]){
 tube(p,rust,[[i,-.05,-.36],[i,.23,-.31],[i,.26,.04],[i,.07,.2],[i,-1.9,.2]],.041,24)
 for(let y of [-.4,-1.38])rod(p,rust,[i,y,0],[i,y,.22],.047)}
 for(let y=-.12;y>-1.9;y-=.28) rod(p,y< -1?0x635745:0xb57045,[-.26,y,.2],[.26,y,.2],.034)}
ladder(-5,8.05,PI/2);ladder(.25,-4.25,0);ladder(-5,-3.3,PI/2)
function tyre(p,x,y,z,R,a='z'){
 let o=G(p,x,y,z);if(a=='x')o.rotation.y=PI/2;if(a=='y')o.rotation.x=PI/2
 ring(o,iron,0,0,0,R*.75,R*.25)
 for(let i of [-1,1]){ring(o,0x45515a,0,0,i*R*.235,R*.775,R*.021);ring(o,0x182931,0,0,i*.14*R,.58*R,.043*R)}
 return o}
for(let i=0;i<1650;i++){
 let x=r(-4.85,11.91),z=r(-4.08,11.93),s=min(12-x,12-z,r(.026,.21)*(i%7?1:2.5))
 S(world,pick([0x8fa896,0x718989,0x417576,0x9ea899,0xcfc9a3,0x4c666c]),x,-2.37,z,s,s*r(.42,1.25),s*.95,stone).rotation.y=x}
tyre(world,3,-2.071,11.181,.674,'y').rotation.y=.2
tyre(world,11.189,-1.94,3.44,.7,'x').rotation.z=.78
for(let i=0;i<42;i++){
 let o=ring(world,0x613e30,-3+i*.236,-2.23+.05*sin(i),11.35+.48*sin(i*.36),.106,.031,i%2?'z':'y',tau,10);o.scale.x=1.54;o.rotation.y+=.56*cos(i*.36)}
for(let i=0;i<100;i++){
 let x=i<27?-4.88:r(-4.85,11.86),z=i<27?r(-4,11.6):i<56?r(10.21,11.51):r(-4.05,11.51)
 if(z>10.58&&x>1.724&&x<4.78)z-=1.33
 if(z>11.268&&x>-.88&&x<6.825)z-=.783
 x=min(x,11.577)
 let p=G(moving,x,i<27?r(-1.65,-.45):-2.32,z,r(0,tau))
 for(let j=0;j<8;j++){
 let a=r(-.36,.36),b=r(-.2,.2),h=r(.26,.98)
 tube(p,pick([0x3a8258,0x577a34,0x175e50,0x84ab49]),[[0,0,0],[a*.62,h*.42,b*.61],[a,h*.74,b],[a+.085,h,b]],r(.013,.045),6)}
 batch(p);anim.push(t=>p.rotation.z=.17*sin(t*1.62+x+z)+.1)}
// Hazard strip, cleats and hawsers
// Rope texture follows the length of each coiled line
const twist=canvas(1024,128,(k,w,h)=>{
 k.fillStyle='#f69741';k.fillRect(0,0,w,h)
 for(let j=-32;j<w;j+=32){let gradient=k.createLinearGradient(j,0,j+27,0)
 gradient.addColorStop(0,'#a55126');gradient.addColorStop(.36,'#ffd178');gradient.addColorStop(1,'#db6b27')
 k.fillStyle=gradient;k.beginPath();k.moveTo(j,0);k.lineTo(j+32,0);k.lineTo(j+60,h);k.lineTo(j+28,h);k.fill()}
 for(let j=0;j<2048;j++){let x=r(0,w),y=r(0,h);k.strokeStyle=pick(['#ffe8a753','#72361954']);k.beginPath();k.moveTo(x,y);k.lineTo(x+2,y+9);k.stroke()}})
const fiber=new T.MeshLambertMaterial({map:twist})
const stripe=canvas(1024,160,(k,w,h)=>{k.fillStyle='#ffca29';k.fillRect(0,0,w,h);k.fillStyle='#24333d'
 for(let i=-1;i<5;i++){k.beginPath();for(let [x,y] of [[0,0],[128,0],[240,160],[112,160]])k.lineTo(i*256+x,y);k.fill()}
 for(let i=0;i<990;i++){k.fillStyle=pick(['#bbb7a2aa','#635a4b91','#fff9d388']);k.fillRect(r(0,w),r(0,h),r(1,8),r(1,6))}})
let caution=new T.MeshLambertMaterial({map:stripe})
function curb(x,z,a=0,w=1.68){
 let p=G(pier,x,0,z,a);B(p,caution,0,.105,0,w,.21,.245)
 for(let i of [-1,1]){B(p,iron,i*w*.39,.012,0,.15,.025,.3);D(p,steel,i*w*.39,.217,0,.03,.023)}}
for(let z of [-2.25,.6,6.87])curb(-5.21,z,PI/2,z>10?1.35:1.62)
for(let x of [-3.88,-1.34,1.62,4.48,6.66,11])curb(x,-4.46)
function cleat(parent,x,y,z,R=1){
 let p=G(parent,x,y,z);p.scale.setScalar(R);spot(p,0,.01,0,1.25,1.05)
 B(p,iron,0,.05,0,.52,.1,.42)
 D(p,iron,0,.261,0,.136,.36,.167);D(p,iron,0,.445,0,.22,.105,.2)
 D(p,0x424953,0,.504,0,.18,.018)
 for(let i of [-1,1])for(let j of [-1,1])D(p,steel,i*.193,.11,j*.151,.029,.038,.029,6)
 for(let i=0;i<3;i++)ring(p,fiber,0,.158+.063*i,0,.181,.034,'y')
 return p}
for(let z of [-3.86,-.7,1.96,5.45,8.72])cleat(pier,-5.48,0,z)
for(let x of [-2.67,.87,3.33,5.88,9.8])cleat(pier,x,0,-4.85)
tube(world,0xe88432,[[-5.5,1.36,8.88],[-5.19,1.23,8.7],[-4.86,1.12,8.68],[-4.78,.0,8.58]],.045)
tube(world,0x77553e,[[-4.78,0,8.58],[-4.65,-.6,8.51],[-4.93,-1.4,8.25]],.048)
for(let j=0;j<5;j++)ring(pier,fiber,-6,.04+j*.04,8.85,.28+j*.021,.031,'y').scale.y=.75
for(let i=0;i<5;i++)B(world,cement,-4.84+i*.29,.17-.096*i,3.68,.31,1.6-.192*i,2.34)
B(world,wall,-3.22,-.49,3.68,.82,1.68,2.34)
B(world,0x536964,-3.969,-1.469,3.68,2.059,1.98,2.26)
for(let z of [2.68,4.685]){
 D(world,wall,-3.175,-1.69,z,.16,1.586)
 B(world,0x417565,-3.223,.012,z,.841,.146,.246)}
for(let z of [2.717,3.35,4.12,4.717]){
 ring(world,rust,-2.785,.217,z,.072,.014,'x')}
for(let z of [2.68,4.68])cleat(world,-3.28,.35,z,.65)
for(let a of [[-6.99,3.11,1.32,2.04],[-7.46,-.21,1.1,.93],[-2.46,-5.52,1.87,.52],[3.42,-5.52,1.38,.47],[-8.46,6.91,2.03,.65],[-10.7,1,.62,1.68]])puddle(...a)
// Tapered breakwater and beacon
for(let i=0;i<4;i++){
 B(world,i%2?wall:cement,8.75,-.52,-3.51+i*1.44,2.34,3.31,1.425)
 B(world,cement,9.76,1.37,-3.51+i*1.44,.34,.5,1.425)}
D(world,wall,8.73,-.45,1.06,1.42,3.2,1.55,12)
const tower=G(pier,8.73,0,1.06,.19)
D(tower,cement,0,.145,0,1.28,.29,1.39,16)
for(let [y,h,c,b,t] of [[.3,.29,red,1.02,.99],[.59,1.25,white,.975,.83],[1.84,1.13,red,.83,.7],[2.97,1.08,white,.7,.58],[4.05,.24,red,.6,.93],[4.29,.13,red,.97,.97],[4.42,.34,red,.54,.54],[4.76,.78,darkglass,.51,.51],[5.54,.086,red,.61,.61],[5.63,.345,red,.6,.11]]){
 D(tower,c,0,y+h/2,0,t,h,b,32);ring(tower,c,0,y+.016,0,b,.021,'y',tau,32)}
for(let i=0;i<12;i++){
 let a=i*tau/12;D(tower,red,.89*cos(a),4.666,.89*sin(a),.021,.55)
 D(tower,red,.509*cos(a),5.14,.509*sin(a),.024,.81)}
for(let y of [4.65,4.94])ring(tower,red,0,y,0,.89,.024,'y',tau,32)
D(tower,navy,0,6.23,0,.024,.89);S(tower,red,0,6.02,0,.122)
B(tower,white,0,.95,.936,.638,1.32,.102);B(tower,teal,0,.957,1.003,.535,1.22,.042);S(tower,yellow,.165,1,1.04,.042)
print(tower,0,1.48,1.032,.48,.16,label('汐 見 灯 台','#faf5dc','#234152'))
for(let y of [2.45,3.58]){let z=y<3?.775:.649;D(tower,navy,0,y,z,.142,.07).rotation.x=PI/2;ring(tower,steel,0,y,z+.039,.14,.026)}
let flare=clear(0xffe69a,0,{map:smudge,blending:T.AdditiveBlending})
let beacon=size(mesh(moving,plane,flare,8.73,6.28,1.61),4,4,1)
anim.push(t=>{beacon.position.set(8.73,6.29,1.06);beacon.position.addScaledVector(cam.position.clone().sub(beacon.position).normalize(),.712);beacon.quaternion.copy(cam.quaternion);flare.opacity=1.32*pulse(t%84,36.8,40.41,1.2)})
function tetra(x,y,z,s){
 let p=G(world,x,y,z,r(0,tau));p.scale.setScalar(s);p.rotation.z=r(-.88,.78)
 for(let a of [0,tau/3,-tau/3,10]){let b=a==10?[0,.86,0]:[.82*cos(a),-.31,.82*sin(a)]
 rod(p,pick([cement,cement,wall]),[0,0,0],b,.337,.191,9)}}
for(let i=0;i<41;i++)tetra(r(10.3,11.4),r(-.46,.78),r(-3.6,1.84),r(.76,1.31))
for(let i=0;i<11;i++)tetra(r(7.46,10.93),r(-.27,.45),r(2.04,2.74),.91)



// Boats. Local bow points down the positive z axis.
function buoyRing(p,x,y,z,R,a=0){
 let o=G(p,x,y,z,a)
 ring(o,orange,0,0,0,R*.8,R*.21);ring(o,white,0,0,0,R*1.06,.009)
 for(let j=0;j<4;j++)ring(o,white,0,0,0,R*.8,R*.217,'z',.367,6).rotation.z=PI*.5*j-.18}
function cup(p,x,y,z,s=1){
 let o=G(p,x,y,z);o.scale.setScalar(s)
 D(o,white,0,.066,0,.065,.13,.055);ring(o,navy,0,.132,0,.064,.006,'y')
 D(o,0x76442f,0,.132,0,.059,.001);ring(o,white,.067,.072,0,.036,.009)
 ring(o,0x3c7797,0,.028,0,.057,.003,'y')}
function flask(p,x,y,z,c=red){
 D(p,c,x,y+.156,z,.071,.31);for(let i of [0,.27,.32])D(p,silver,x,y+i+.016,z,.074,.032)
 D(p,navy,x,y+.365,z,.062,.061);B(p,navy,x+.088,y+.165,z,.024,.168,.056)}
const paper=canvas(512,384,(k,w,h)=>{
 k.fillStyle='#c2e2df';k.fillRect(0,0,w,h)
 for(let i=0;i<6;i++){k.fillStyle=pick(['#fff1ce','#e9e6c2']);k.beginPath();let x=r(0,460),y=r(0,h);for(let j=0;j<30;j++)k.lineTo(x+r(33,105)*cos(j*.21),y+r(29,99)*sin(j*.21));k.fill()}
 for(let i=0;i<18;i++){k.fillStyle='#13536a54';k.fillRect(i*31,0,1,h);k.fillRect(0,i*31,w,1)}
 k.strokeStyle='#ca5f41';k.lineWidth=4;k.setLineDash([6,3]);k.beginPath();k.moveTo(49,322);k.lineTo(244,230);k.lineTo(356,94);k.stroke();text(k,'汐見湾',102,47,32,'#334a64')})
function times(title){return(k,w,h)=>{
 k.fillStyle='#fff7dc';k.fillRect(0,0,w,h);k.fillStyle='#166786';k.fillRect(0,0,w,h*.19);text(k,title,w/2,.1*h,h*.113)
 for(let i=0;i<7;i++){let y=.25+i*.107
 if(i%2==0){k.fillStyle='#d8e4dd';k.fillRect(0,(y-.04)*h,w,.1*h)}
 text(k,['06 : 20','07 : 45','09 : 10','11 : 35','14 : 20','16 : 55','18 : 30'][i]+'     '+(i%2?'青 島':'日 向')+'    '+(i%3?'普通':'快速'),w/2,y*h,h*.067,i==5?'#b74732':'#223d52')}}}
const radar=canvas(256,256,(k,w,h)=>{
 k.fillStyle='#0c3234';k.fillRect(0,0,w,h)
 k.strokeStyle='#38fb9c';k.lineWidth=2
 for(let j=0;j<5;j++){k.beginPath();k.arc(128,128,23*(j+1),0,tau);k.stroke()}
 k.fillStyle='#6cfda677';k.fillRect(12,127,232,2);k.fillRect(127,12,2,232)
 for(let i=0;i<36;i++)k.fillRect(127+120*sin(i*PI/18),127+120*cos(i*PI/18),2,2)
 for(let i=0;i<22;i++)k.fillRect(r(45,200),r(48,200),8,6);text(k,'N',128,12,21)})
const sonar=canvas(256,256,(k,w,h)=>{k.fillStyle='#15398e';k.fillRect(0,0,w,h)
 for(let j=0;j<3;j++)for(let i=0;i<w;i++){k.fillStyle=['#23cfc9','#ffd647','#f75731'][j];k.fillRect(i,150+21*sin(i*.032)+r(0,21)+16*j,2,94)}
 text(k,'18.7 m',90,48,48)})
function sunbeam(p,x,y,z,dx,H,w){
 // Feathered beams with flecks of light
 let direction=V(dx,-H,-.24),length=direction.length()
 let shaft=G(p,x,y,z)
 shaft.quaternion.setFromUnitVectors(V(0,-1,0),direction.normalize())
 for(let i=0;i<4;i++){
 let m=clear(0xffde8e,.013,{blending:T.AdditiveBlending})
 let radius=w*(.59+i*.27)
 D(shaft,m,0,-length/2,0,radius,length,radius*1.36,17)
 anim.push(t=>{
 const center=shaft.getWorldPosition(V())
 m.opacity=(.009+.003*(3-i))*(1-.89*cloudAt(center.x,center.z,t))*(.937+.061*sin(t*1.421+z))})}
 let mist=clear(0xffedb9,.64,{blending:T.AdditiveBlending})
 for(let j=0;j<16;j++){
 let dust=S(shaft,mist,sin(j*34)*w,0,cos(j*21)*w,.006,.006,.006,stone);dust.userData.keep=true
 anim.push(t=>{
 let u=(j*.624+t*.116)%1
 dust.position.y=-u*length;dust.position.x=w*sin(t*.454+j*16)
 dust.scale.setScalar((w*.023+.0016)*sin(u*PI)*(.73+.26*cos(3*t+j)))})}}
function caustics(p,x,y,z,w,d){
 let m=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{t:clock},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec2 v;uniform float t;${css}void main(){vec2 a=v*vec2(6.,9.);float n=noise(a+t*.54)+.5*noise(a*2.-t*.45);gl_FragColor=vec4(.65,.98,1.,.46*exp(-18.*abs(n-.76)));}`})
 let o=spot(p,x,y,z,w,d,m);o.userData.keep=true}
// Fine surface reflections, kept clear through the middle of each pane.
const paneFilm=clear(0xe7ffff,.091),dropGlimmer=clear(0xf8fffe,.51)
function drizzlePane(p,x,y,z,w,h,a=0){
 let frame=G(p,x,y,z,a)
 for(let i of [0,.092]){
 let l=i-.48,u=l+(i?.019:.059)
 quad(frame,paneFilm,[l*w,-.48*h,0],[u*w,-.48*h,0],[(u+.414)*w,.48*h,0],[(l+.414)*w,.48*h,0])}
 for(let j=1;j<=37;j++){
 let px=w*.484*sin(j*81.56+x),py=h*.474*sin(j*19.097+w)
 let s=.0032+.0042*abs(sin(72*j+x))
 if(abs(px)>.21*w||py>h*.18||j%3===0){
 S(frame,dropGlimmer,px,py,.004,s,s*1.36,s*.46,stone)
 if(j%6===0)rod(frame,paneFilm,[px,py,.006],[px+.005,py+s*6,.006],s*.57,s*.21,5)}}}
function wheelhouse(p,c){
 const h=G(p,0,.605,.12)
 for(let i of [-1,1]){
  drizzlePane(h,.753*i,1.031,.411,1,.748,i*PI/2)
  drizzlePane(h,.366*i,1.021,.945,.661,.711)
 }
 // Gaskets, latch, step and handrail at the open door
 B(h,steel,.237,.046,-.964,.704,.064,.172)
 B(h,navy,.588,.724,-.941,.041,1.397,.028)
 for(let y of [.612,1.027])rod(h,steel,[.627,y,-.958],[.627,y,-1.032],.013)
 rod(h,steel,[.627,.612,-1.032],[.627,1.027,-1.032],.014)
 B(h,0x7a938c,0,.012,0,1.54,.054,1.92)
 for(let i of [-1,1]){
 B(h,white,-i*.526,.34,.922,.49,.68,.065)
 B(h,glass,i<0?-.428:0,1.018,i*.927,i<0?.602:1.48,.768,.019)
 for(let j of [-.732,0,.732]){if(i<0&&j==0)continue;B(h,white,j,1.024,i*.932,.053,.862,.067)}
 for(let j of [-.917,-.108,.913])B(h,white,.734*i,.738,j,.067,1.48,.064)
 B(h,white,.736*i,.315,.408,.066,.63,1.024)
 B(h,glass,.736*i,1.025,.408,.014,.795,1.02)
 B(h,c,.777*i,.594,.404,.027,.069,1.059)
 B(h,white,.745*i,1.412,0,.078,.094,1.85)
 rod(h,silver,[i*.793,.68,-.14],[i*.793,1.18,-.14],.02)}
 B(h,white,0,.324,.926,1.49,.65,.059)
 B(h,white,-.424,.317,-.925,.62,.63,.054);B(h,white,.65,.32,-.925,.2,.64,.054)
 B(h,white,-.109,1,-.925,.05,.86,.06)
 B(h,white,0,1.461,0,1.824,.102,2.134)
 B(h,c,0,1.536,0,1.86,.074,2.16)
 caustics(h,0,1.4,0,1.51,1.91)
 sunbeam(h,.72,1.13,.32,-1.14,1,.086);sunbeam(h,.69,1.18,.56,-.91,.96,.047)
 // helm and navigation station
 B(h,teal,0,.297,.704,1.346,.585,.392)
 B(h,wood,0,.594,.695,1.402,.059,.442)
 for(let x of [-.51,.484]){B(h,0x38525a,x,.401,.501,.283,.162,.022);for(let j=0;j<4;j++)D(h,j==3?red:silver,x-.099+j*.062,.42,.476,.019,.029).rotation.x=PI/2}
 B(h,wood,.165,.079,-.399,.677,.028,.698)
 for(let j=0;j<6;j++)B(h,0x915b3c,j*.11-.12,.095,-.391,.009,.002,.686)
 rod(h,steel,[.027,.501,.52],[.027,.568,.305],.04)
 let throttle=G(h,-.28,.54,.43)
 B(throttle,navy,0,0,0,.134,.107,.12)
 rod(throttle,silver,[0,0,0],[0,.194,-.055],.009)
 S(throttle,red,0,.197,-.054,.024)
 let wheel=G(h,.027,.564,.298);wheel.rotation.x=.34;ring(wheel,0x633e27,0,0,0,.18,.019)
 for(let i=0;i<5;i++)rod(wheel,silver,[0,0,0],[.17*cos(tau*i/5),.17*sin(tau*i/5),0],.011)
 D(wheel,yellow,0,0,0,.042,.065).rotation.x=PI/2
 for(let i of [-1,1]){
 let x=i<0?-.212:.212
 if(i<0){
 let sweep=new T.MeshBasicMaterial({color:0x83ffc7,transparent:true,opacity:.526,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending})
 let path=G(h,x,.796,.625,PI)
 let o=mesh(path,new T.CircleGeometry(.111,12,0,.44),sweep)
 o.scale.x=1.21;o.userData.keep=true
 anim.push(t=>o.rotation.z=-1.718*t)
 }
 B(h,iron,x,.78,.672,.357,.324,.082)
 print(h,x,.797,.628,.318,.249,i<0?radar:sonar,PI,0,true)
 for(let j=0;j<6;j++)B(h,lit(j==4?yellow:teal),x+.045*j-.12,.646,.629,.02,.014,.014)}
 flask(h,-.522,.628,.74,red);cup(h,-.45,.628,.54)
 let chart=G(h,.518,.667,.487,PI)
 chart.rotation.x=-.99
 B(chart,0xb4844b,0,0,0,.331,.221,.014)
 print(chart,0,0,.011,.313,.203,paper)
 B(chart,silver,0,.096,.021,.08,.027,.011)
 B(h,wood,.524,.862,.827,.296,.431,.026)
 print(h,.524,.862,.811,.278,.39,times('潮 汐 表'),PI)
 B(h,silver,.524,1.058,.79,.088,.037,.032)
 rod(h,wood,[.332,.648,.52],[.334,.633,.355],.008)
 D(h,steel,-.414,.244,-.166,.048,.453)
 B(h,navy,-.414,.458,-.166,.403,.091,.35);B(h,navy,-.414,.619,-.337,.328,.218,.07)
 // rain slicker, hood, hook
 let coat=G(h,-.563,.25,-.606,-.28)
 rod(coat,steel,[0,1.098,-.192],[0,.97,-.002],.014)
 ring(coat,steel,0,.944,0,.055,.011)
 D(coat,0xffe997,0,.115,0,.192,.029,.195).scale.z=.57
 for(let i of [-1,1]){
 rod(coat,0xffec95,[i*.206,.233,.087],[i*.209,.205,.093],.068,.069)
 B(coat,0xd28a08,i*.096,.212,.077,.083,.066,.029)
 }
 S(coat,yellow,0,.755,0,.135,.163,.112)
 D(coat,yellow,0,.37,0,.13,.698,.204,12).scale.z=.56
 for(let i of [-1,1])rod(coat,yellow,[i*.12,.681,0],[i*.212,.191,.096],.081,.064)
 B(coat,0xbe6a0c,0,.342,.093,.012,.624,.013)
 for(let i=0;i<4;i++)S(coat,white,.021,.21+i*.115,.094,.012)
 print(h,.687,1.222,.791,.114,.208,label('御守','#cf4128','#ffdb68'),PI)
 print(h,-.476,1.225,.864,.294,.191,(k,w,h)=>{k.fillStyle='white';k.fillRect(0,0,w,h);k.fillStyle='#5fa1c4';k.fillRect(18,20,w-36,h-65);k.fillStyle='#d3d5bc';k.beginPath();k.ellipse(273,137,139,56,-.14,0,tau);k.fill();k.fillStyle='#124761';k.beginPath();k.arc(365,118,11,0,tau);k.fill();k.beginPath();k.moveTo(161,134);k.lineTo(63,99);k.lineTo(72,224);k.fill()},PI).rotation.z=.113
}
const boats=[],drips=[],bead=lit(0xfff3c6)
function boat(x,z,a,c,name,cabin=true,scale=1){
 let p=G(moving,x,0,z,a);p.scale.setScalar(scale)
 let body=G(p)
 const stations=[[-2.64,.818,.716],[-2.37,.949,.685],[-1.54,1.01,.66],[.52,1.01,.713],[1.4,.877,.792],[2.16,.595,.90],[2.84,.025,1.064]]
 function pt(i,j,y,k=1){let [z,w,h]=stations[j];return [i*w*k,h+y,z*k+(1-k)*-.83]}
 for(let i of [-1,1]){
 for(let j=0;j<6;j++){
 function strip(col,y,b,q=1,u=1){quad(body,col,pt(i,j,y,q),pt(i,j+1,y,q),pt(i,j+1,b,u),pt(i,j,b,u))}
 strip(white,0,-.34);strip(c,-.34,-.46);strip(white,-.46,-.66,1,.962);strip(0x214959,-.66,-1.113,.962,.79)
 strip(navy,0,.048,1.012,1.012);strip(white,.047,.086)
 quad(body,0xbacdc9,pt(i,j,0),pt(i,j+1,0),[0,.645,stations[j+1][0]],[0,.645,stations[j][0]])
 for(let y of [.098,.365])rod(body,y>.2?steel:white,pt(i,j,y),pt(i,j+1,y),y>.2?.017:.036)
 rod(body,steel,pt(i,j,.1),pt(i,j,.36),.017)
 if(i==1)drips.push([p,pt(i,j,-.01)])}
 for(let j of [1,2,3]){
 let [X,H,Z]=pt(i,j,0)
 let swing=G(p,X+i*.099,H+.037,Z)
 let bumper=tyre(swing,0,-.332,0,.251,'x')
 for(let side of [-1,1])ring(bumper,0x576169,0,0,.045*side,.217,.006)
 batch(swing)
 anim.push(t=>{
 let phase=1.98*t+j*.47+x
 let touch=pow(max(0,cos(phase*.49)),10)
 swing.rotation.z=i*(.079+.066*sin(phase)-touch*.16)
 swing.rotation.x=.139*sin(phase*.764)
 swing.position.y=H+.037+.027*touch
 })
 tube(body,rust,[[X,.96,Z],[X+.11*i,H+.056,Z],[X+.079*i,H-.163,Z]],.016)
 for(let k=0;k<5;k++)B(body,pick([rust,0xc9855b]),X+i*.006,H-.091,Z+r(-.09,.089),.01,r(.033,.233),.02)}
 buoyRing(body,1.041*i,1.055,.32,.328,i*PI/2)
 let tag=G(body,.741*i,.622,1.773,i*PI/2-i*.342)
 print(tag,0,0,.018,.795,.204,label(name,'#fffcf3','#174262'))
 }
 B(body,white,0,.294,-2.625,1.663,.815,.048);B(body,c,0,.31,-2.658,1.66,.125,.038)
 B(body,navy,0,.347,-2.78,.407,.693,.27);B(body,steel,0,.676,-2.786,.437,.136,.309)
 D(body,steel,0,.868,2.154,.098,.19);ring(body,rust,0,.91,2.15,.202,.034,'y')
 for(let j=0;j<4;j++)ring(body,orange,0,.705+j*.049,1.689,.253-j*.014,.024,'y')
 if(cabin){
 wheelhouse(body,c)
 for(let i of [-1,1]){
 rod(body,steel,[i*.821,.768,-2.425],[i*.821,2.04,-2.425],.024)
 rod(body,steel,[i*.821,2.04,-2.425],[i*.821,2.118,-.777],.024)
 rod(body,steel,[i*.821,1.59,-2.425],[i*.821,2.07,-1.866],.02)}
 B(body,c,0,2.066,-1.72,1.809,.045,1.609).rotation.x=-.047
 for(let i=-4;i<=4;i++)B(body,white,i*.21,2.073,-1.72,.018,.044,1.61).rotation.x=-.047
 rod(body,steel,[0,2.12,.014],[0,3.59,.014],.049,.024)
 rod(body,steel,[-.589,2.978,.014],[.589,2.978,.014],.026)
 for(let i of [-1,1]){
 rod(body,navy,[i*.665,2.16,-.616],[i*.741,3.469,-.913],.013,.006)
 D(body,i==1?red:0x16b889,i*.564,3.062,.014,.058,.115)}
 D(body,white,0,2.371,.676,.276,.265,.302)
 S(body,white,0,2.497,.676,.278,.113,.278);ring(body,navy,0,2.317,.676,.294,.016,'y')
 B(body,white,0,3.363,0,.72,.107,.11);S(body,yellow,0,3.602,0,.057)
 print(body,0,2.083,1.206,1.149,.182,label(name,'#fffcf3','#224666'))
 }else{
 for(let z of [-1.9,-.85,.44,1.31])B(body,wood,0,.785,z,z>1?1.58:1.89,.088,.281)
 B(body,white,0,1.04,-.12,.674,.753,.491);B(body,darkglass,0,1.501,-.12,.666,.234,.052)
 for(let i of [-1,1])rod(body,steel,[i*.759,.706,-1.859],[i*.76,1.932,-1.859],.025)
 B(body,c,0,1.932,-1.59,1.755,.058,1.216)}
 // Painted bilge, stern boarding gear and deck hardware
 for(let j=0;j<6;j++)quad(body,0x123849,pt(-1,j,-1.113,.79),pt(1,j,-1.113,.79),pt(1,j+1,-1.113,.79),pt(-1,j+1,-1.113,.79))
 quad(body,0x233d4c,pt(1,0,-.66,.962),pt(-1,0,-.66,.962),pt(-1,0,-1.113,.79),pt(1,0,-1.113,.79))
 for(let i of [-1,1]){
 let x=i*.554
 rod(body,steel,[x,.413,-2.691],[x,.914,-2.691],.019)
 rod(body,steel,[x,.914,-2.691],[x,.914,-2.49],.019)
 rod(body,steel,[x,.914,-2.49],[x,.71,-2.49],.019)
 for(let j of [-2.33,1.383]){
 D(body,steel,x,.83,j,.043,.134)
 rod(body,navy,[x,.891,j-.119],[x,.891,j+.119],.024)}
 for(let j=0;j<22;j++){
 let z=r(-1.39,.438)
 B(body,pick([0x99a6a1,0xfbe0cd,0xc8b29a]),i*1.013,.404+r(-.033,.048),z,.006,r(.008,.034),r(.015,.072))}
 for(let j=0;j<9;j++)S(body,bead,x*1.82,.782,j*.1-1.28,.009)}
 if(cabin){
 B(body,white,.342,.819,-1.984,.832,.338,.449)
 B(body,teal,.342,1.01,-1.984,.853,.054,.464)
 B(body,silver,.342,.953,-2.224,.226,.052,.027)
 bucket(body,-.574,.683,-2.057,blue)
 for(let i of [-1,1]){
 let x=i*.664
 rod(body,steel,[x,1.731,.385],[x,1.227,1.161],.019)
 rod(body,navy,[x,1.248,1.166],[x*.49,1.248,1.166],.018)
 for(let j of [-1,1])S(body,j<0?0xc7dbd6:yellow,i*.807,2.21,j*.821,.064,.041,.062)}
 for(let j=0;j<5;j++)B(body,silver,0,2.175,-.784+j*.088,.87,.028,.016)}
 batch(body)
 boats.push({p,x,z,a,scale});return p}
boat(-3.72,-.563,0,0x1386aa,'第八 汐風丸')
boat(-3.82,7.379,0,0xe25732,'あさひ',false,.826)
boat(2.694,-2.784,PI/2,0x24628c,'青 葉 丸',true,.92)
boat(.941,4.985,1.25,0x2c9c93,'凪　丸',true,1.04)


// Fish market
function crate(parent,x,y,z,c=white,qty=1,a=0){
 let p=G(parent,x,y,z,a)
 spot(p,0,.009,0,1.28,.94)
 for(let i=0;i<qty;i++){
 let o=G(p,r(-.028,.028),.324*i,0,r(-.09,.09))
 B(o,c,0,.03,0,.758,.06,.502)
 for(let j of [-1,1]){
 B(o,c,0,.156,.234*j,.76,.312,.046)
 B(o,c,.36*j,.15,0,.047,.305,.504)
 B(o,c,.373*j,.313,0,.069,.047,.547)
 B(o,c,0,.313,.243*j,.792,.047,.068)
 B(o,c==white?grey:navy,.387*j,.224,0,.018,.051,.224)
 for(let k=-3;k<=3;k++)B(o,c,k*.107,.162,j*.259,.015,.262,.015)
 for(let k of [.079,.259])B(o,c,0,k,j*.258,.786,.017,.017)}
 if(c===white)B(o,pick([red,navy,blue]),.15,.185,.271,.17,.062,.005)
 if(parent===shop&&z>0)print(o,-.127,.155,.273,.268,.111,label(i?'汐見水産':'活　魚',i?'#f3f4e3':'#ae4625',i?'#20798d':'white'))
 }}
function bucket(p,x,y,z,c=blue){
 D(p,c,x,y+.233,z,.23,.44,.164);D(p,navy,x,y+.458,z,.21,.01)
 ring(p,silver,x,y+.469,z,.229,.018,'y')
 ring(p,steel,x,y+.388,z,.24,.014,'z',PI).rotation.x=1.84}
function roof(p,x,y,z,w,d,h,c,trim=white,tile=false){
 let a=Math.atan2(h,d/2),l=Math.hypot(h,d/2)
 for(let i of [-1,1]){
 let part=G(p,x,y+h/2,z+i*d/4);part.rotation.x=a*i
 B(part,c,0,0,0,w,.146,l+.014)
 B(part,trim,0,-.098,i*(l/2-.033),w,.152,.101)
 for(let j of [-1,1])B(part,trim,j*w*.5,-.043,0,.078,.186,l+.061)
 for(let j=-w*.5+.113;j<w*.5;j+=tile?.164:.341)B(part,c,j,.083,0,tile?.073:.028,.047,l)
 if(tile)for(let q=-l/2;q<l/2;q+=.22)B(part,0x3e515b,0,.079,q,w,.034,.035)
 }
 rod(p,c,[x-w/2-.09,y+h+.094,z],[x+w/2+.09,y+h+.094,z],tile?.127:.08)
 for(let i of [-1,1])quad(p,trim,[x+i*(w/2-.26),y,z-d/2],[x+i*(w/2-.26),y,z+d/2],[x+i*(w/2-.26),y+h,z+.001],[x+i*(w/2-.26),y+h,z-.001])}
let shop=G(pier,-1.55,0,-8.758)
B(shop,cement,0,.063,0,6.08,.126,4.53)
B(shop,0xf4efd7,0,1.824,-2.16,6,3.648,.148)
for(let i of [-1,1]){
 B(shop,0xe7e6d3,i*2.923,1.245,0,.154,2.49,4.38)
 B(shop,glass,i*2.923,2.974,0,.065,1.01,4.36)
 for(let j=-2;j<=2;j++)B(shop,teal,2.935*i,2.994,j*1.022,.147,1.17,.056)
 for(let j=-11;j<=11;j++)B(shop,0x839fa0,3.016*i,1.16,j*.189,.035,2.25,.042)
 B(shop,teal,i*2.93,3.469,0,.201,.342,4.38)
 B(shop,0x769aa1,i*2.535,1.718,2.119,.92,3.44,.162)
 for(let j=-2;j<=2;j++)B(shop,0xc6d0c1,i*2.526+j*.18,1.732,2.207,.097,3.44,.05)
 B(shop,teal,i*2.098,1.52,2.209,.116,3.04,.169)
 B(shop,wall,i*2.548,.298,2.203,.94,.561,.191)
 D(shop,steel,i*2.856,1.698,2.399,.062,3.386)}
B(shop,teal,0,3.39,2.117,6.05,.526,.265)
B(shop,white,0,3.551,0,6,.095,4.49)
caustics(shop,0,3.488,0,5.9,4.25)
roof(shop,0,3.63,0,6.64,5.237,1,0x367588,0xeae4c2)
for(let i=0;i<13;i++)B(shop,i%2?0xc3d2d0:0x9caca9,0,3.24-.089*i,2.189,4.14,.084,.098)
B(shop,navy,0,2.13,2.2,4.14,.082,.125)
B(shop,wood,0,3.231,2.355,4.12,.697,.147)
print(shop,0,3.24,2.436,4.027,.617,label('◉　汐 見 漁 業 協 同 組 合','#faf3d9','#205969'))
for(let i of [-1,1]){
 rod(shop,navy,[i*1.62,3.595,2.39],[i*1.62,3.72,2.829],.023)
 D(shop,teal,i*1.62,3.629,2.829,.075,.162,.185);S(shop,lit(0xffeba6),i*1.62,3.558,2.83,.09)}
for(let i=0;i<4;i++)sunbeam(shop,2.87,3.106,1.57-i*.799,-3.442,3.003,i%2?.172:.256)
B(shop,wood,0,1.944,-2.017,2.682,1.424,.124)
print(shop,0,1.938,-1.949,2.54,1.326,(k,w,h)=>{
 k.fillStyle='#244a46';k.fillRect(0,0,w,h);text(k,'本日の競り　｜　六月二日',256,35,32,'#fee4a5')
 for(let j=0;j<3;j++){text(k,['真あじ  　 1 kg　　  ¥ 860','カツオ　   1 kg　    ¥ 1,230','サバ　　   1 kg　　  ¥ 580'][j],256,93+60*j,36,'#ecf2dc');k.fillStyle='#9bb4a4';k.fillRect(13,119+60*j,484,2)}})
for(let j=0;j<4;j++){let x=1.63+j*.245
 B(shop,wood,2.021,2.31,-1.985,1.26,.134,.12)
 D(shop,j<2?yellow:navy,x,2.02,-1.818,.098,.529,.084)
 S(shop,j<2?yellow:navy,x,1.789,-1.734,.106,.121,.212)
 B(shop,iron,x,1.69,-1.724,.209,.038,.397)}
for(let j=0;j<3;j++)for(let i=0;i<2;i++)crate(shop,-2.37+i*.826,.138,-.978+j*.766,pick([white,blue]),floor(r(2,6)))
crate(shop,-1.563,.138,1.41,white,3);crate(shop,-.765,.138,1.498,blue,2)
B(shop,0xe1eddb,1.812,.681,-.877,1.925,1.07,1.013)
B(shop,white,1.812,1.244,-.877,2,.107,1.102)
B(shop,steel,1.812,1.143,-.342,.58,.071,.079);B(shop,teal,2.486,.433,-.355,.348,.31,.072)
for(let i=0;i<5;i++)B(shop,navy,2.486,.351+.044*i,-.312,.293,.015,.027)
let scales=G(shop,1.274,.132,1.265,-.31)
B(scales,teal,0,.089,0,.91,.178,.682);B(scales,silver,0,.203,0,.856,.077,.62);D(scales,teal,0,.439,-.297,.083,.879)
D(scales,teal,0,.94,-.287,.36,.172).rotation.x=PI/2
D(scales,white,0,.94,-.19,.312,.02).rotation.x=PI/2
for(let i=0;i<24;i++)rod(scales,iron,[.277*sin(i*tau/24),.94+.277*cos(i*tau/24),-.171],[.247*sin(i*tau/24),.94+.247*cos(i*tau/24),-.171],.008)
rod(scales,red,[0,.94,-.156],[.098,1.169,-.156],.014)
puddle(-1.63,-7.37,1.669,.653,Y+.126)
for(let i=0;i<23;i++)B(shop,0xbaf2fb,r(-.84,.36),.19,r(.69,2.24),r(.056,.13),.08,.112).rotation.set(.3,r(0,4),.34)
for(let x of [-4.17,1.64])for(let i=0;i<2;i++)crate(pier,x,0,-5.86+i*.592,i?white:blue,i+2,.058)
bucket(pier,-3.39,0,-5.86)
function netpole(p,x,z){
 let o=G(p,x,0,z);o.rotation.z=.26
 rod(o,wood,[0,0,0],[0,1.832,0],.034);ring(o,navy,0,2.163,0,.342,.023)
 for(let i=-.3;i<=.31;i+=.06){
 let d=sqrt(.342**2-i**2)
 tube(o,steel,[[i,2.163-d,0],[i,2.05,-d*.81],[i,2.163+d,0]],.007)
 tube(o,steel,[[-d,2.163+i,0],[0,2.163+i,-d*.75],[d,2.163+i,0]],.007)}}
netpole(shop,-2.214,2.535)
// Ribbed shell colonies favour the shaded faces of the masonry.
for(let [x,z,a,length] of [[-5,8.44,PI/2,3.91],[-5,.13,PI/2,4.25],[2.496,-4.25,0,10.21],[8.912,-4.25,0,4.913]]){
 let bed=G(world,x,0,z,a)
 for(let i=0;i<42;i++){
 let xx=length*.485*sin(i*56.75),h=-.409+.408*cos(i*27.13)
 for(let j=0;j<5;j++){
 let s=.028+.027*abs(sin(i*56.572+j)),X=xx+.091*sin(j*3+i),H=h+.095*sin(j*1.82+i)
 let shell=G(bed,X,H,.071)
 shell.rotation.z=.97*sin(i*18+j)
 S(shell,0x6d7668,0,0,0,s*.94,s*1.325,s*.513,stone)
 S(shell,j%2?0xddd5b8:0xd9cdad,0,.009,.011,s*.787,s*1.122,s*.601,stone)
 if(j%3==0){
 D(shell,0x918771,0,0,.038,s*.42,.024,s*.527,7).rotation.x=PI/2
 S(shell,0x384847,0,0,.051,s*.237,s*.282,.004,stone)}}}}
// Auction floor
for(let x of [1.63,1.875,2.12,2.365]){
 let c=x<2?yellow:navy
 ring(shop,steel,x,2.282,-1.894,.058,.011)
 D(shop,iron,x,2.293,-1.813,.102,.006)
 ring(shop,c,x,2.298,-1.81,.102,.012,'y')
 D(shop,0xebc784,x,2.181,-1.818,.101,.042)}
for(let j=-1;j<=1;j++){
 B(shop,steel,0,3.326,j*1.506,5.936,.09,.089)
 B(shop,lit(0xfff2cd),0,3.261,j*1.506,1.831,.05,.088)}
for(let j=0;j<10;j++){
 let a=tau*j/10
 print(scales,.21*sin(a),.94+.21*cos(a),-.168,.067,.048,label(String(j),null,'#304e50'))}
print(scales,0,.828,-.165,.165,.058,label('kg',null,'#1c5263'))
S(scales,steel,0,.94,-.145,.032)
print(shop,1.646,.896,-.353,.696,.27,label('製 氷 機','#e4eee8','#2f6992'))
B(shop,white,-.339,1.19,-1.923,.289,.039,.063)
B(shop,wood,1.067,1.214,-1.906,.336,.082,.115)
B(shop,0xfffcdb,1.067,1.26,-1.906,.337,.017,.113)
// Washable crate tags are attached to each box in its local frame.
// ferry terminal
let hall=G(pier,4.486,0,-8.76)
B(hall,cement,0,.091,0,4.627,.182,4.006)
B(hall,0xffebbb,0,1.539,-1.909,4.58,3.08,.14)
B(hall,0x7dabad,0,.562,-1.83,4.58,.922,.066)
for(let i of [-1,1]){
 B(hall,glass,i*2.217,1.418,0,.029,2.57,3.82)
 for(let j=-2;j<=2;j++)B(hall,white,i*2.218,1.417,j*.946,.093,2.74,.065)
 B(hall,teal,i*2.22,2.788,0,.131,.428,3.874)}
for(let i=-2;i<=2;i++){
 B(hall,glass,i*.886,1.418,1.906,.858,2.57,.016)
 drizzlePane(hall,i*.886,1.389,1.927,.852,2.346)
 B(hall,teal,(i+.5)*.886,1.411,1.919,.063,2.676,.071)
 B(hall,white,i*.886,1.047,1.935,.885,.046,.048)}
for(let x of [-.36,.36]){
 B(hall,silver,x,1.299,1.98,.032,.423,.034)
 for(let y of [1.116,1.486])rod(hall,navy,[x,y,1.921],[x,y,1.982],.015)}
 for(let i=0;i<4;i++)for(let j of [-1,1]){
 S(hall,0x824638,-.637+j*.939,.692+i*.139,1.057,.014)
 B(hall,0xb26e47,-.635,.649+.139*i,1.057,2.329,.009,.005)}
 for(let x of [-1.557,.287])B(hall,0x3b525a,x,.861,.974,.059,.737,.064)

B(hall,teal,0,2.79,1.9,4.672,.436,.142)
B(hall,white,0,2.97,0,4.61,.117,3.88)
roof(hall,0,3.01,0,5.036,4.698,.605,0xb34f37,0xffe8ba)
print(hall,0,2.778,1.981,2.691,.377,label('汐 見 港　 待 合 所','#206878','#fff9d9'))
for(let i=0;i<4;i++){
 B(hall,wood,-.636,.54,1.068+i*.137,2.336,.074,.128)
 B(hall,wood,-.636,.692+i*.139,1.021,2.336,.126,.07)}
for(let i of [-1,1])for(let j of [1.111,1.438])B(hall,iron,-.636+i*.919,.342,j,.069,.356,.076)
print(hall,-.791,1.795,-1.813,1.602,1.296,times('航 路 時 刻 表'))
let watch=G(hall,.632,2.13,-1.762)
watch.rotation.z=-.17
D(watch,rust,0,0,0,.377,.123).rotation.x=PI/2
D(watch,white,0,0,.069,.335,.022).rotation.x=PI/2
for(let i=0;i<12;i++)S(watch,iron,.281*cos(PI*i/6),.281*sin(PI*i/6),.09,.019)
for(let a of [[.176,-.086, .109],[-.15,.2,.109]])rod(watch,navy,[0,0,.118],a,.015)
B(hall,wood,1.12,.561,-1.32,1.949,.821,.636)
B(hall,0xd6a065,1.12,.98,-1.32,2.039,.081,.74)
let radio=G(hall,.762,1.017,-1.197,-.21)
B(radio,0x804839,0,.21,0,.839,.414,.266);B(radio,0xffd693,0,.22,.137,.789,.356,.034)
for(let i=0;i<10;i++)B(radio,navy,-.344+i*.033,.21,.166,.011,.306,.011)
for(let x of [.117,.289])D(radio,iron,x,.148,.18,.056,.072).rotation.x=PI/2
B(radio,navy,.195,.291,.169,.31,.086,.03)
rod(radio,steel,[-.317,.376,0],[-.598,1.083,0],.009)
S(hall,0xc4dfd5,1.615,1.242,-1.25,.236,.235,.243)
ring(hall,navy,1.61,1.404,-1.25,.181,.023,'z',PI)
rod(hall,teal,[1.49,1.239,-1.24],[1.261,1.39,-1.24],.083,.058)
cup(hall,1.947,1.022,-1.112,1.295)
function plant(p,x,y,z){
 D(p,0xc26b4c,x,y+.207,z,.224,.401,.159)
 ring(p,0xe58c63,x,y+.379,z,.218,.044,'y')
 for(let i=0;i<22;i++){let a=r(0,tau),h=r(.12,.667)
 rod(p,0x53924b,[x,y+.39,z],[x+.201*cos(a),y+.39+h,z+.201*sin(a)],.011)
 S(p,pick([0x658e2c,0x36834e,0x99b639]),x+.244*cos(a),y+.39+h,z+.244*sin(a),.087,.167,.082).rotation.z=cos(a)}}
plant(hall,-1.82,.182,-1.277);plant(hall,1.759,.649,.921);plant(hall,2.16,0,2.314)

// A trailing pothos, steam and the island ferry poster
function vine(base,x,y,z,length){
 let last=[x,y,z]
 for(let j=1;j<=length;j++){
  let u=j/length,px=x+.084*sin(j*.71),py=y-.071*j,pz=z+.104*sin(u*1.8)
  rod(base,0x4e8134,last,[px,py,pz],.008)
  let side=j%2?1:-1
  let leaf=G(base,px,py,pz)
  leaf.rotation.z=.746*side;leaf.rotation.y=.325*sin(j)
  S(leaf,j%3?0x6a9d27:0x83b93b,0,-.079,0,.063,.107,.029)
  rod(leaf,0xbdd75b,[0,0,.022],[0,-.139,.026],.004,.002)
  last=[px,py,pz]}}
D(hall,wood,1.762,.392,.932,.076,.484)
D(hall,wood,1.762,.638,.932,.327,.05)
D(hall,0xe6bf7b,1.762,.773,.932,.236,.274,.159)
for(let j=0;j<4;j++)vine(hall,1.70+.132*sin(j*2),1.063+.03*j,1.033+.092*cos(j*2),8+j)
for(let j=0;j<2;j++){
 let k=.543+j*.733
 B(hall,0x915a38,k,.573,-.991,.676,.729,.038)
 B(hall,0xb48250,k,.788,-.967,.607,.197,.038)
 S(hall,0xeac079,k,.781,-.938,.036)}
B(hall,0x986546,-.786,1.79,-1.832,1.691,1.382,.026)
for(let j of [-1,1])for(let i of [-1,1])S(hall,steel,-.79+j*.739,1.791+i*.579,-1.805,.024)
B(radio,0xdeb679,.195,.289,.185,.29,.053,.006)
for(let j=0;j<13;j++)B(radio,navy,.063+j*.022,.295,.192,.004,j%3?.017:.033,.005)
B(radio,red,.143,.295,.199,.008,.052,.008)
for(let x of [.117,.289])S(radio,silver,x,.148,.218,.039,.039,.009)
tube(radio,0x794537,[[-.263,.398,0],[-.242,.527,0],[.235,.527,0],[.27,.398,0]],.023)
D(hall,teal,1.615,1.436,-1.25,.144,.041)
S(hall,navy,1.615,1.486,-1.25,.048,.039,.047)
for(let i=0;i<7;i++){
 let vapour=clear(0xfff8db,.08,{map:smudge})
 let puff=mesh(moving,plane,vapour,5.755,2.56,-10.018)
 anim.push(t=>{
 let f=(t*.42+i/7)%1
 puff.position.x=5.752-.069*sin(f*4)-.064*f
 puff.position.y=2.543+.428*f
 puff.quaternion.copy(cam.quaternion);puff.scale.set(.069+.147*f,.163+.145*f,1)
 vapour.opacity=.145*sin(f*PI)})}
print(hall,1.615,2.023,-1.822,.689,.963,(k,w,h)=>{
 k.fillStyle='#74bfd4';k.fillRect(0,0,w,h)
 k.fillStyle='#ffe399';k.beginPath();k.arc(349,284,99,0,tau);k.fill()
 for(let j=0;j<2;j++){k.fillStyle=j?'#206488':'#438e97'
 k.beginPath();k.moveTo(0,h)
 for(let i=0;i<=w;i+=4)k.lineTo(i,h*(.53+j*.152)-(.5+.38*sin(i*.012+j*6))*(1-j*.92)*97)
 k.lineTo(w,h);k.fill()}
 text(k,'青 島 へ',256,94,91,'#fff5c1');text(k,'夏 の 島 旅',256,628,54)
 k.fillStyle='#ffefe4';k.beginPath();k.moveTo(219,477);k.lineTo(300,477);k.lineTo(224,355);k.fill()
 k.fillRect(187,484,117,18)
 k.strokeStyle='#fff2cf';k.lineWidth=16;k.strokeRect(7,7,w-14,h-14)})
// The hill and tiled houses
function cloudAt(x,z,t){
 const d=cloudEdge(t)-x+.35*z
 return ease(d/4)*ease((25-d)/6)}
function cloudEdge(t){return -25+((t+39)%42-27)*5.65}
function gustAt(t,x,z){return pulse((t+2)%30,4.1-(.6*x+z)/4,9-(.6*x+z)/4,1.65)}
const hill=G(pier,-12,0,-12)
function house(x,y,z,a,w,d,c,h=2.52){
 let o=G(hill,x,y,z,a)
 B(o,0xf5e7c8,0,h/2,0,w,h,d)
 for(let j of [-1,1]){
 B(o,0x78533c,j*(w/2-.06),h/2,d/2,.103,h,.096)
 for(let i=0;i<9;i++)B(o,wood,j*w/2,i*.128,0,.045,.115,d+.016)
 for(let i of [-1,1]){
 B(o,darkglass,j*(w/2+.026),h*.69,i*d*.225,.059,.78,.873)
 for(let k of [-.44,0,.44])B(o,wood,j*(w/2+.063),h*.69,i*d*.225+k,.048,.856,.046)}}
 for(let i=0;i<2;i++){
 let X=w*(i-.5)*.466
 B(o,navy,X,h*.49,d/2+.022,w*.387,h*.691,.046)
 for(let j=-2;j<=2;j++)B(o,0xf9dbb1,X+w*.086*j,h*.49,d/2+.054,.032,h*.702,.034)
 for(let j of [-1,0,1])B(o,0xf9dbb1,X,h*.49+h*.327*j,d/2+.054,w*.373,.041,.034)
 B(o,c,X,h*.903,d/2+.233,w*.48,.087,.532).rotation.x=.236}
 roof(o,0,h,0,w+.514,d+.541,.796,c,0x634638,true)
 let back=G(o,0,0,-d*.5,PI)
 B(back,0x846550,0,.374,0,w,.737,.033)
 for(let j=-1;j<=1;j++)B(back,wood,(w-.078)*j*.5,h*.5,.022,.082,h,.071)
 for(let j of [-1,1]){
 let xx=j*w*.24
 windowBay(back,xx,h*.579,.033,w*.369,.937,0x76543a)
 B(back,0x4d626c,xx,h*.579+.528,.121,w*.426,.091,.273).rotation.x=.174}
 D(o,navy,-.926,h+.939,0,.018,2.452)
 for(let j=0;j<5;j++)B(o,silver,-.926,h+1.63+j*.116,0,.67,.022,.024)
 }
B(hill,0x899881,3.556,1.147,2.796,7.11,2.294,5.59)
B(hill,0x78925c,2.3,.456,3.745,4.6,.912,7.49)
for(let i=0;i<8;i++)for(let j=0;j<3;j++)B(hill,pick(masonry),.439+i*.882,.365+.754*j,5.591,.869,.737,.22)
for(let i=0;i<13;i++)B(hill,cement,4.906,.09*i,5.8+(12-i)*.216,1.43,.178*(i+1),.245)
for(let i of [-1,1]){rod(hill,teal,[4.91+i*.65,3.08,5.81],[4.91+i*.65,.811,8.51],.034)
 for(let j=0;j<=3;j++)D(hill,teal,4.91+i*.65,2.65-j*.739,5.84+j*.869,.028,.892)}
house(2.009,2.269,2.51,.29,2.868,2.42,0x425666,2.807)
house(5.42,2.275,2.004,-.141,2.552,2.331,0x9d4d36,2.133)
house(2.066,.912,6.154,.15,2.478,2.14,0x425765,2.14)
function tree(x,y,z,s){
 let p=G(moving,x,y,z);p.scale.setScalar(s)
 D(p,0x665644,0,.64,0,.064,1.283,.148,7)
 for(let i=0;i<5;i++){let a=i*tau/5
 rod(p,wood,[0,.751,0],[.53*sin(a),1.484,.53*cos(a)],.047,.023)}
 let top=G(p,0,1.128,0)
 for(let i=0;i<27;i++){
 let a=r(0,tau),h=r(-.21,1),q=sqrt(1-h*h)*r(.36,.746)
 let col=h>.63?pick([0xb4d749,0x98c542,0x81bb3b]):h>.14?pick([0x6fae39,0x539e40,0x8bb836]):pick([0x307a52,0x407e36,0x549535])
 S(top,col,q*sin(a),h,q*cos(a),r(.31,.556),r(.287,.571),r(.31,.526),stone).rotation.set(a,h,0)
 for(let j=0;j<4;j++)S(top,col,(q+.29)*sin(a)+r(-.24,.24),h+r(.132,.374),(q+.29)*cos(a)+r(-.24,.24),.112,.112,.12,stone)}
 batch(top);anim.push(t=>top.rotation.z=.022*sin(t*1.6+x)+gustAt(t,x,z)*(.16+.059*sin(t*4+z)))}
for(let [x,y,z,s] of [[-10.951,3.44,-7.5,1.277],[-8.432,3.438,-7.94,1.04],[-5.592,2.68,-10.855,.945],[-5.457,2.944,-7.617,.872],[-8.08,1.99,-5.876,1.23],[-10.956,1.19,-3.223,1.627],[-9.164,1.15,-3.01,1.03],[-10.913,1.16,-1.591,.94],[-8.36,3.47,-10.9,1.02],[8.14,1.15,-10.452,1.31],[10.68,1.151,-10.677,1.22]])tree(x,y,z,s)
for(let i=0;i<69;i++){
 let x=r(-11.7,-8.01),z=r(-5,-2.34)
 S(pier,pick([0x77a634,0x547e49,0x508541]),x,r(.29,.986),z,.52,.531,.52,stone)}
// drinks kiosk and its patched sheet-metal awning
const drinkLabels=['柚子','水','茶','海塩'].map(s=>canvas(128,60,label(s,null,'#244557')))
const priceTab=canvas(128,42,label('つめたい',null,'#1c5f81'))
function vending(x,z,a){
 let o=G(pier,x,0,z,a)
 B(o,red,0,1.21,0,1.446,2.42,.877)
 B(o,white,0,1.615,.454,1.245,1.371,.095)
 B(o,lit(0xfffcd9),0,1.674,.512,1.154,1.202,.021)
 for(let j=0;j<3;j++){
 B(o,steel,0,1.153+.394*j,.568,1.161,.068,.171)
 for(let i=-3;i<=3;i++){
 let y=1.335+.387*j,x=.153*i
 D(o,pick([blue,red,teal,yellow,orange]),x,y,.548,.061,.233)
 D(o,white,x,y,.548,.063,.061);D(o,silver,x,y+.117,.548,.06,.023)
 B(o,lit(0x64ddec),x,y-.178,.667,.098,.026,.022)}}
 B(o,glass,0,1.702,.648,1.246,1.165,.019)
 B(o,iron,0,.349,.453,1.135,.29,.046)
 B(o,steel,.377,.741,.47,.434,.263,.047)
 B(o,navy,.408,.76,.505,.246,.049,.02)
 print(o,-.224,.749,.454,.693,.23,label('ラムネ',null,'white'))
 print(o,.732,1.282,0,.675,1.975,label('氷',null,'white'),PI/2)
 for(let i of [-1,1])D(o,rust,.936*i,1.408,-.266,.044,2.816)
 // Bottle labels, returned coin tray, product display and vending logo
 print(o,.38,.736,.521,.312,.121,label('¥ 120','#303b3d','#bffc9a'),0,0,true)
 print(o,-.012,.361,.481,.791,.117,label('取 出 口',null,'#d0d4c9'))
 for(let i=-3;i<=3;i++)for(let j=0;j<3;j++){
 let y=1.335+.387*j,x=.153*i
 D(o,white,x,y+.087,.546,.062,.012)
 D(o,navy,x,y-.098,.547,.061,.012)
 print(o,x,y,.612,.098,.054,drinkLabels[(i+j+3)%4])
 print(o,x,y-.178,.678,.079,.024,priceTab)}
 for(let j=-5;j<=5;j++){B(o,j%4?0x9bbaa8:rust,.187*j,2.756,.265,.193,.064,1.872).rotation.x=.174
 for(let k=0;k<6;k++)B(o,rust,.187*j+r(-.081,.081),2.641,1.154,.04,r(.012,.087),.09)}
 }
vending(-10.971,.388,1.29)
plant(pier,-10.507,0,1.746)
vending(8.322,-7.486,-.443)



// Slipway and an upturned clinker-built tender
const ramp=G(pier,-9.36,0,10.515)
ramp.rotation.z=-.264
const section=G(pier,-9.36,0,10.515)
for(let i of [-1,1]){
quad(section,wall,[0,-3.62,1.482*i],[4.36,-3.62,1.482*i],[4.36,-1.189,1.482*i],[0,-.026,1.482*i])}
B(section,wall,4.336,-2.386,0,.05,2.441,2.964)
B(section,wall,2.18,-2.466,0,4.36,2.31,2.954)
B(ramp,cement,2.246,-.068,0,4.50,.135,2.97)
for(let i of [-1,1]){
 B(ramp,steel,2.23,.032,i*.951,4.502,.065,.091)
 for(let j=0;j<11;j++)B(ramp,0x705341,j*.395+.229,.056,i*.951,.149,.074,.44)}
for(let j=0;j<4;j++){
 let x=.521+j*1.066,y=-.533-.281*x
 D(section,iron,x,y,1.493,.088,.026).rotation.x=PI/2
 ring(section,rust,x,y,1.512,.089,.019)
 for(let k=0;k<5;k++)B(section,0x907c66,x+r(-.063,.063),y-.17,1.487,.016,r(.109,.461),.006)}
for(let j=0;j<25;j++)B(ramp,0x9aa8a5,j*.172+.165,.007,0,.051,.012,2.27)
const tender=G(ramp,2.192,.633,.024,PI/2)
function plank(j,i,k){
 let l=j/12,w=(.662+.166*sin(PI*l))*(1-pow(l,4.6))
 return [i*w*(1-.894*k),.128*l*l+.539*k,4.04*(l-.5)*(1-k*.146)]}
for(let i of [-1,1]){
 for(let j=0;j<12;j++){
 for(let k=0;k<6;k++){
 let y=k/6,h=(k+1)/6
 quad(tender,[teal,0xa45028,0xca7240,0xb25531,0xc16d3a,0x9a4f2a][k],plank(j,i,y),plank(j+1,i,y),plank(j+1,i,h),plank(j,i,h))
 rod(tender,k==0?white:0x663821,plank(j,i,y),plank(j+1,i,y),k?.009:.032)}
 quad(tender,wood,plank(j,1,1),plank(j+1,1,1),plank(j+1,-1,1),plank(j,-1,1))
 rod(tender,wood,plank(j,0,1),plank(j+1,0,1),.06)}
 for(let z of [-1.54,.866]){
 B(tender,0x70452e,0,-.069,z,1.817,.15,.142)
 B(tender,wood,i*.612,-.357,z,.175,.543,.173)}}
quad(tender,wood,plank(0,1,0),plank(0,-1,0),plank(0,-1,1),plank(0,1,1))
spot(ramp,2,.017,0,4.972,2.352)
for(let i=0;i<3;i++)crate(pier,-10.631,0,7.304+i*.676,i==1?blue:white,i==1?3:2,.14)
bucket(pier,-11.033,0,9.556,red)
// Slender street fittings
const lampPoints=[]
function lamp(x,z,a=0){
 let p=G(pier,x,0,z,a);spot(p,0,.009,0,1.12,1.14)
 D(p,navy,0,.081,0,.227,.162,.251)
 D(p,teal,0,.397,0,.12,.591,.168)
 D(p,navy,0,2.417,0,.057,3.878,.087)
 for(let j of [.66,3.642,4.249])D(p,0xb99d63,0,j,0,.102,.097)
 tube(p,navy,[[0,4.311,0],[0,4.728,0],[.158,4.914,0],[.65,4.949,0],[.819,4.812,0],[.819,4.659,0]],.043)
 D(p,teal,.819,4.595,0,.133,.212,.472,28)
 ring(p,navy,.819,4.49,0,.453,.038,'y',tau,32)
 S(p,lit(0xffe4a2),.819,4.443,0,.195,.21,.195)
 ring(p,0xffeeac,.819,4.45,0,.385,.013,'y')
 for(let j=0;j<8;j++)D(p,navy,.819+.188*sin(j*PI/4),4.403,.188*cos(j*PI/4),.009,.212)
 ring(p,navy,.819,4.314,0,.185,.011,'y')
 lampPoints.push([x,Y+4.313,z]);drips.push([p,[1.269,4.48,0]])}
lamp(-6.463,5.804,-.18);lamp(-6.541,-3.962,.439);lamp(6.791,-5.1,PI)
for(let i of [0,1]){
 let [x,y,z]=lampPoints[i],[X,H,Z]=lampPoints[i+1]
 for(let j=0;j<2;j++){
 tube(world,iron,[[x,y-j*.165,z],[(X+x)*.5,y-.762-j*.206,(Z+z)*.5],[X,H-j*.165,Z]],.012,36)}}
function notice(x,z,a=0){
 let p=G(pier,x,0,z,a)
 for(let i of [-.692,.692])D(p,steel,i,.962,0,.045,1.924)
 B(p,rust,0,1.574,0,1.934,1.048,.082)
 print(p,0,1.576,.048,1.885,.98,(k,w,h)=>{k.fillStyle='#f6efcc';k.fillRect(0,0,w,h);k.fillStyle='#26627a';k.fillRect(0,0,w,127)
 text(k,'汐 見 港',w/2,53,81);text(k,'S H I O M I   P O R T',w/2,107,22)
 text(k,'⚠ 注意落水',w/2,184,77,'#bc4320');text(k,'きけん！足もとにご注意ください',w/2,236,24,'#6c4731')
 for(let i=0;i<780;i++){k.fillStyle='#f5e8be70';k.fillRect(r(0,w),r(0,h),r(1,9),r(1,6))}})}
notice(-9.727,6.671,1.075);notice(10.461,-5.197,-.323)
// Drying net strung with corks
for(let j of [0,1]){
 let x=-10.76+j*.227,z=2.66+j*3.482
 D(pier,steel,x,1.335,z,.05,2.67)
 B(pier,wall,x,.114,z,.446,.229,.437)}
rod(pier,navy,[-10.76,2.42,2.66],[-10.533,2.42,6.142],.047)
let net=G(moving,-10.76,Y+2.42,2.66)
function netPt(i,j){let a=i/25,b=j/15;return [.226*a+b*.178*cos(a*11),-.23*sin(a*PI)-b*(1.692+.125*sin(a*17)),a*3.482]}
for(let i=0;i<26;i++)for(let j=0;j<15;j++){
 for(let q of [-1,1]){if(i+q<0||i+q>25||(i+j)%2)continue
 rod(net,j==0?navy:teal,netPt(i,j),netPt(i+q,j+1),.009,.009,4)}}
for(let i=0;i<25;i++)rod(net,wood,netPt(i,0),netPt(i+1,0),.019)
for(let i=0;i<=24;i+=2)S(net,i%4?orange:white,...netPt(i,0),.109)
batch(net)
for(let obj of net.children.filter(o=>o.isMesh)){
 const coords=obj.geometry.attributes.position,rest=coords.array.slice()
 anim.push(t=>{
 let gust=gustAt(t,-10.61,4.3)
 for(let i=0;i<coords.count;i++){
 let j=i*3,x=rest[j],h=-rest[j+1],z=rest[j+2]
 let u=clamp(h*.51),phase=t*2.38+z*2.6-u*2.4
 let lift=u*(.081+.059*sin(phase)+gust*(.437+.163*sin(phase+t)))
 coords.setXYZ(i,x-lift,-h+lift*lift*.31,z+lift*.064*cos(phase*1.1))}
 coords.needsUpdate=true})}
for(let i=0;i<3;i++)crate(pier,-9.552,0,2.303+i*.639,i==1?white:blue,i==1?3:1,r(-.11,.11))
for(let i=0;i<2;i++)crate(pier,-8.817,0,-1.95+i*.612,white,i+2,.13)
// hand winch
let winch=G(pier,-6.557,0,7.978,-.22)
B(winch,wall,0,.127,0,1.021,.25,.824)
for(let i of [-1,1]){
 B(winch,teal,0,.532,i*.293,.45,.627,.073)
 D(winch,rust,0,.785,i*.222,.355,.078).rotation.x=PI/2}
for(let j=-4;j<=4;j++)ring(winch,wood,0,.792,j*.04,.25,.025)
D(winch,steel,0,.789,0,.073,.893).rotation.x=PI/2
B(winch,rust,0,1.021,.449,.072,.53,.061)
rod(winch,iron,[0,1.235,.449],[0,1.235,.657],.034)
rod(winch,0xda732b,[-.32,.24,-.35],[.721,2.453,-.35],.082)
rod(winch,0xe2932d,[.721,2.453,-.35],[2.074,2.83,-.35],.064)
rod(winch,navy,[.31,1.64,-.35],[1.625,2.69,-.35],.034)
tube(winch,navy,[[0,1.041,-.1],[.715,2.53,-.35],[2.129,2.829,-.35],[2.166,1.656,-.35]],.016)
for(let j of [-1,1]){
 ring(winch,0x743b22,0,.785,.259*j,.311,.012)
 for(let k=0;k<10;k++){
 let a=k*tau/10
 S(winch,k%3?0xa76e3e:0xaa8d63,cos(a)*.277,.785+sin(a)*.277,.265*j,.021,.021,.014,stone)}
 for(let x of [-.159,.159])D(winch,0x7e553f,x,.281,.364*j,.033,.071,.033,6)
}
for(let k=0;k<20;k++){
 let a=k*tau/20
 let o=B(winch,k%5?0x80452b:0x917259,.224*cos(a),.789+.224*sin(a),.367,.079,.04,.046)
 o.rotation.z=a}
ring(winch,0x6d4d39,0,.789,.367,.192,.032)
for(let j=0;j<6;j++){
 let a=j*tau/6
 rod(winch,0x6d4d39,[0,.789,.367],[.195*cos(a),.789+.195*sin(a),.367],.021)}
D(winch,rust,2.066,2.831,-.35,.122,.099).rotation.x=PI/2
ring(winch,iron,2.066,2.831,-.296,.086,.02)
ring(winch,rust,2.151,1.545,-.35,.129,.026,'z',5).rotation.z=PI/2
// Silver instrument cases with fittings
function instrument(x,z,h,a){
 let o=G(pier,x,.131,z,a)
 spot(o,0,-.122,0,1,h*1.57)
 B(o,0xa1b1be,0,0,0,.462,.247,h)
 B(o,0xd6dee3,0,.107,0,.448,.077,h-.021)
 for(let j of [-1,1]){
   B(o,silver,0,-.095,h*.493*j,.401,.031,.02)
   B(o,0xeaf3f0,.126*j,.149,0,.008,.006,h-.085)
   B(o,0xdbe5e8,.232*j,-.087,0,.014,.023,h-.068)
   for(let end of [-1,1]){
    S(o,silver,.244*j,.061,end*(h/2-.034),.008,.012,.012)
    S(o,silver,.244*j,-.064,end*(h/2-.034),.008,.012,.012)
    B(o,steel,.262*j,.047,end*.304*h,.009,.057,.053)}}
 for(let j of [-1,1])B(o,steel,-.241,.056,.119*j,.031,.07,.063)
 tube(o,iron,[[-.246,.063,-.125],[-.318,.046,-.091],[-.318,.046,.09],[-.246,.063,.121]],.018)
 print(o,-.023,.15,-.361,.192,.139,(k,w,h)=>{
   k.fillStyle='#fff6d8';k.fillRect(0,0,w,h)
   k.strokeStyle='#98684d';k.lineWidth=17;k.strokeRect(8,8,w-16,h-16)
   text(k,'汐見中学校',256,h*.317,h*.263,'#3c5660',422)
   text(k,x<-6.2?'CL.  03':'FL.  08',256,h*.704,h*.277,'#9b4834',398)
 },0,-PI/2).rotation.z=-.049
 for(let i of [-1,1]){
 B(o,steel,i*.207,.15,0,.025,.021,h-.021)
 B(o,0xe0e5e6,i*.231,.034,0,.019,.029,h)
 for(let j of [-1,1]){B(o,navy,i*.202,.0,j*(h/2-.026),.083,.274,.083)
 B(o,iron,i*.246,.06,j*.304*h,.033,.108,.104)
 B(o,silver,i*.267,.075,j*.304*h,.016,.054,.058)}
 }
 B(o,steel,.232,.034,0,.015,.051,.247)
 print(o,0,.15,.341,.232,.141,label('吹奏楽部','#234560','white'),0,-PI/2)}
instrument(-5.943,3.504,1.533,.123);instrument(-6.657,3.488,1.316,.082)
let umbrella=G(pier,-5.014,.736,2.633,.271)
umbrella.rotation.z=-1.092
D(umbrella,silver,0,-.211,0,.013,1.445)
ring(umbrella,white,-.089,-.887,0,.09,.021,'z',PI).rotation.z=PI
D(umbrella,white,0,.503,0,.025,.169)
let canopy=clear(0xbdeaff,.294)
function dome(a,j,b=0){let w=sin(j*1.26)*.89;return [w*cos(a),.446-j*j*.45-.036*b*j,w*sin(a)]}
for(let i=0;i<8;i++){
 let a=i*PI/4,b=(i+1)*PI/4
 for(let j=0;j<6;j++){
 let f=j/6,u=(j+1)/6
 rod(umbrella,silver,dome(a,f),dome(a,u),.009)
 for(let k=0;k<4;k++){let x=a+k*PI/16,y=x+PI/16,H=sin(k*PI/4),L=sin((k+1)*PI/4)
 quad(umbrella,canopy,dome(x,f,H),dome(y,f,L),dome(y,u,L),dome(x,u,H))
 if(j==5)rod(umbrella,white,dome(x,u,H),dome(y,u,L),.009)}}
 rod(umbrella,steel,[0,-.086,0],dome(a,.68),.007)
 S(umbrella,white,...dome(a,1),.025)
 drips.push([umbrella,dome(a,1)])
 for(let j=0;j<12;j++)S(umbrella,bead,...dome(r(a,b),r(.23,1)),r(.006,.017))}



// Lines, departures and the rolling wake
const voyage=new T.CatmullRomCurve3([[.941,4.985],[3,5.27],[5.82,5.339],[8.044,6.173],[8.943,7.617],[8.129,9.256],[4.526,9.264],[1.885,8.72],[.289,7.397],[.119,5.678],[.941,4.985]].map(([x,z])=>V(x,0,z)))
const sail=t=>ease((t%75-41)/18)
// Both the material and floating objects sample waves shed at the same points.
fronts.forEach((v,i)=>{
 let t=43.3+i*1.22,at=sail(t),p=voyage.getPointAt(at).addScaledVector(voyage.getTangentAt(at),-2.12)
 v.set(p.x,p.z,t)
})
function roll(t,x,z){
 let result=0
 for(let front of fronts){
 let distance=Math.hypot(front.x-x,front.y-z),dt=t%75-front.z-distance*.54
 if(dt>0&&dt<3.4)result+=sin(dt*4.72)*ease(dt/.62)*ease((3.4-dt)/2.6)/(1+distance*.52)}
 return result*1.62}
for(let [i,b] of boats.entries()){
 const {p,x,z,a}=b
 anim.unshift(t=>{
 let v=i==3?sail(t):0,phi=t*(1.54+.119*i)+i*1.81
 p.position.set(x,0,z);p.rotation.y=a
 if(v>0&&v<1){
 let pos=voyage.getPointAt(v),dir=voyage.getTangentAt(v),yaw=Math.atan2(dir.x,dir.z)
 p.position.copy(pos);p.rotation.y=a+(yaw-a)*pulse(v,0,1,.04)}
 let k=i==3?0:roll(t,x,z)
 p.position.y=.02+.034*sin(phi)+.018*sin(t*2.954+x)+k*.131
 p.rotation.x=.014*sin(phi+.542)+k*.052
 p.rotation.z=.026*sin(phi*1.425)+.018*sin(phi)+.079*k
 if(i<2)p.position.x+=.055*sin(phi*.726)
 if(i==2)p.position.z+=.054*cos(phi*.597)
 hulls[i].set(p.position.x,p.position.z,sin(p.rotation.y)/b.scale,cos(p.rotation.y)/b.scale)})}
function hawser(p,where,target,release=false){
 let group=G(moving)
 let rods=Array.from({length:20},(_,i)=>D(group,i%2?0xf99a43:0xc87035,0,0,0,.027,1,.027,6))
 anim.push(t=>{
 let time=t%75;group.visible=!release||time<41.1||time>=59
 if(!group.visible)return
 let a=p.localToWorld(V(...where)),b=typeof target=='function'?target():V(...target)
 if(release)b.lerp(a,pulse(time,39.3,60.4,1.36))
 let mid=a.clone().lerp(b,.5);mid.y-=.36+.099*sin(2*t+b.z)
 let curve=new T.QuadraticBezierCurve3(a,mid,b),prev=a
 rods.forEach((o,j)=>{let next=curve.getPoint((j+1)/20),v=next.clone().sub(prev)
 o.position.lerpVectors(next,prev,.5);o.scale.y=v.length()+.003;o.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());prev=next})})}
hawser(boats[0].p,[-.69,.859,-2.455],[-5.48,1.475,-3.86])
hawser(boats[0].p,[-.481,.996,2.38],[-5.48,1.436,1.96])
hawser(boats[1].p,[-.736,.848,-2.398],[-5.48,1.466,5.45])
hawser(boats[1].p,[-.848,.788,1.039],[-5.48,1.46,8.72])
hawser(boats[2].p,[.715,.826,-2.35],[.87,1.419,-4.85])
hawser(boats[2].p,[.49,.976,2.322],[5.88,1.412,-4.85])
let floats=[]
for(let [i,[x,z]] of [[3.747,3.184],[5.879,7.273],[.871,10.989],[11.164,4.821],[-.248,.454]].entries()){
 let p=G(moving,x,0,z,.548),c=i%2?yellow:0xf05a23
 S(p,c,0,.095,0,.31,.35,.31)
 D(p,white,0,.151,0,.316,.181,.318)
 const paint=canvas(216,126,(k,w,h)=>{
 text(k,'0'+(i+3),w/2,h/2,112,'#47555a')
 for(let j=0;j<123;j++)k.clearRect((j*73)%w,(j*53)%h,1+j%8,1+j%4)})
 for(let az of [0,PI]){
 let side=G(p,0,.155,0,az)
 print(side,0,0,.322,.262,.148,paint)}
 D(p,c,0,.43,0,.083,.134)
 ring(p,iron,0,.534,0,.076,.022)
 floats.push(p)
 anim.push(t=>{let wave=roll(t,x,z);p.position.y=.05*sin(t*2.636+i)+.228*wave;p.rotation.z=.178*cos(t*2+i)+.47*wave;p.position.x=x+.09*sin(t*1.027+i)})}
hawser(boats[3].p,[.584,.935,2.184],()=>floats[0].localToWorld(V(0,.533,0)),true)
const foam=clear(0xeafff9,.763),froth=clear(0xc9fff4,.517)
 // The two arms of the propeller wash trace the past stern positions.
 for(let side of [-1,1]){
 const strip=new T.BufferGeometry(),indices=[],uv=[]
 for(let i=0;i<=52;i++){
 let j=2*i;uv.push(0,i/52,1,i/52)
 if(i<52)indices.push(j,j+1,j+2,j+1,j+2,j+3)}
 const positions=new T.BufferAttribute(new Float32Array(53*6),3)
 strip.setIndex(indices);strip.setAttribute('position',positions);strip.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 const wash=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{t:clock},vertexShader:`
 varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float t;varying vec2 q;${css}
 void main(){
 float n=noise(vec2(q.x*4.,q.y*19.-t*2.31))*.58+noise(vec2(q.x*13.,q.y*45.-t*5.6))*.42;
 float band=abs(2.*q.x-1.);
 float fizz=smoothstep(.25,.46,n-.49*band);
 float alpha=(1.-smoothstep(.31,1.,q.y))*(1.-smoothstep(.63,1.,band));
 gl_FragColor=vec4(mix(vec3(.16,.81,.87),vec3(.94,1.,.97),fizz),alpha*(.31+.53*fizz));
 }`})
 let lane=mesh(basin,strip,wash);lane.frustumCulled=false;lane.castShadow=false
 anim.push(t=>{
 let T=t%75; lane.visible=T>41.51&&T<60.68
 if(!lane.visible)return
 for(let i=0;i<=52;i++){
 let u=i/52,tf=T-u*3.15,f=pulse(tf,41.51,58.29,1.9)*ease((60.68-T)/2.8)
 let v=sail(tf),path=voyage.getPointAt(v),dir=voyage.getTangentAt(v)
 path.addScaledVector(dir,-2.556)
 for(let j of [0,1]){
 let q=(.264+u*1.041+(j-.5)*(.53+u*.873))*side*f
 positions.setXYZ(i*2+j,min(11.975,path.x+q*dir.z),.039+.01*sin(t*3+u*17),min(11.975,path.z-q*dir.x))
 }}
 positions.needsUpdate=true})}
for(let i=0;i<145;i++){
 let o=S(moving,i%3?foam:froth,0,0,0,1,1,1,stone);o.castShadow=false
 let delay=r(0,2.793),side=i%2?1:-1,l=r(.074,.251),off=r(-.334,.236)
 anim.push(t=>{
 let v=sail(t-delay),f=pulse(t%75-delay,41.68,58.46,2.51)
 o.visible=f>.01&&t%75>delay
 if(!o.visible)return
 let pos=voyage.getPointAt(v),dir=voyage.getTangentAt(v)
 pos.addScaledVector(dir,-2.577)
 pos.addScaledVector(V(dir.z,0,-dir.x),side*(.306+delay*.358+off+.098*sin(t*3.26+i)))
 o.visible=pos.x<11.8&&pos.z<11.8;o.position.copy(pos);o.position.y=.041;o.rotation.y=Math.atan2(dir.x,dir.z)
 o.scale.set(l*.522*f,.039*f,l*f*(1+.426*sin(t*4+i)))})}
for(let i=0;i<148;i++){
 let x=i<104?r(7.494,11.81):r(10.66,11.78),z=i<104?r(2.2,3.92):r(-3.6,3.4),sz=r(.026,.187)
 let o=S(moving,i%3?foam:froth,x,.034,z,sz,.052,sz,stone)
 anim.push(t=>{let v=.56+.43*sin(t*2+z*4+x)+.28*abs(roll(t,x,z))
 o.position.y=.035+.048*sin(t*1.93-x+z);o.position.z=z+.143*sin(t*1.79+x);o.scale.set(sz*v*1.55,.047*v,sz*v)})}
// The wake arrives at the ladder, the landing and the corner of the quay.
for(let i=0;i<118;i++){
 let x=i<65?-4.85+.034*cos(i):-.928+(i-65)*.154,z=i<65?-4+i*.197:-4.097
 if(z>2.477&&z<4.869)x=-2.732
 let o=S(moving,i%3?foam:froth,x,.036,z,.047,.022,.047,stone)
 anim.push(t=>{
 let impulse=roll(t,x,z),s=.04+.032*sin(2.96*t+i)+.18*max(0,impulse)
 o.scale.set(s,.014+.036*abs(impulse),s)
 o.position.set(x+.061*sin(i+t),.028+.144*max(0,impulse),z+.045*cos(i+t))
 })}
// Fabric strips deform continuously from their luff
function pennant(parent,x,y,z,s,sock=false){
 let p=G(parent,x,y,z),g=new T.BufferGeometry(),idx=[],cols=[],patch=sock?14:1,rows=patch+1
 let pos=new T.BufferAttribute(new Float32Array(25*rows*3),3)
 for(let i=0;i<=24;i++){
 let col=C(sock?(floor(i/4)%2?white:red):i<6?white:0xf15823)
 for(let j=0;j<rows;j++){
 cols.push(col.r,col.g,col.b)
 if(i<24&&j<patch){let a=i*rows+j;idx.push(a,a+1,a+rows,a+rows,a+1,a+rows+1)}}}
 g.setIndex(idx);g.setAttribute('position',pos);g.setAttribute('color',new T.Float32BufferAttribute(cols,3))
 let obj=mesh(p,g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));obj.frustumCulled=false
 if(sock)ring(p,steel,0,0,0,s*.15,.015,'x')
 anim.push(t=>{
 let pt=p.getWorldPosition(V()),gust=gustAt(t,pt.x,pt.z)
 for(let i=0;i<=24;i++){
 let u=i/24,a=t*4-6*u+pt.x
 let X=-s*u*(.902+.072*gust),Y=s*u*(.052*sin(a)-.291+.28*gust),Z=s*u*(.083+.081*gust)*cos(a)
 for(let j=0;j<=patch;j++){
 let rad=s*(.15-.078*u)
 pos.setXYZ(i*rows+j,X,Y+(sock?rad*sin(j*tau/patch):(.5-j)*s*(.577-.564*u)),Z+(sock?rad*cos(j*tau/patch):0))}}
 pos.needsUpdate=true;g.computeVertexNormals()})}
let mast=G(moving,-8.862,Y,-1.886)
D(mast,steel,0,2.639,0,.035,5.278,.071)
D(mast,teal,0,.514,0,.14,1)
S(mast,yellow,0,5.302,0,.086)
pennant(mast,0,4.973,0,1.89,true)
for(let j of [0,2,3])pennant(boats[j].p,0,3.204,.04,.631)
let post=G(moving,7.49,Y,-3.227)
D(post,navy,0,1.835,0,.037,3.67);pennant(post,0,3.66,0,.959)
// Rain rings and luminous drops
const rippleCount=207,dropMat=lit(0xfff2bc)
let rings=new T.InstancedMesh(new T.RingGeometry(.943,1,32),clear(0xf2fffa,.53),rippleCount*2)
const ringFade=new T.InstancedBufferAttribute(new Float32Array(rippleCount*2),1)
 rings.geometry.setAttribute('falloff',ringFade)
 rings.material.onBeforeCompile=function(shader,ren){
 T.Material.prototype.onBeforeCompile.call(this,shader,ren)
 shader.vertexShader='attribute float falloff;varying float fade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfade=falloff;')
 shader.fragmentShader='varying float fade;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','diffuseColor.a*=fade;\n#include <opaque_fragment>')}
moving.add(rings);rings.rotation.x=0;rings.frustumCulled=false
let droplets=new T.InstancedMesh(orb,dropMat,rippleCount)
moving.add(droplets);droplets.frustumCulled=false
let unit=new T.Object3D()
for(let i=0;i<rippleCount;i++){
 let x=r(-4.83,11.85),z=r(-4.13,11.873),y=0
 if(i<48){let a=pick(puddles);x=a[0]+a[2]*r(-.55,.55);z=a[1]+a[3]*r(-.56,.56);y=a[4]+.017}
 let phase=r(),freq=r(.32,1.13),s=r(.116,.294)
 anim.push(t=>{
 let u=(phase+freq*t)%1,k=clamp(u*1.62);let visibility=(1-ease((k-.48)/.52))*(i/rippleCount<rainLevel(t)+.19?1:.13)
 ringFade.setX(2*i,visibility);ringFade.setX(2*i+1,visibility*.81)
 let H=y||(.023*sin(z*3+x*2+t*1.6)+.012*sin(z*5-x-t*1.7)+.012)
 for(let j=0;j<2;j++){let R=max(.0001,k-.173*j)*s
 unit.position.set(x,H+j*.003,z);unit.rotation.x=-PI/2;unit.scale.setScalar(k<1?R:.00001);unit.updateMatrix();rings.setMatrixAt(i*2+j,unit.matrix)}
 unit.rotation.x=0;unit.position.y=H+.056*sin(k*PI*3);unit.scale.set(.011,.025,.011).multiplyScalar(max(.001,1-k*3));unit.updateMatrix();droplets.setMatrixAt(i,unit.matrix)})}
anim.push(()=>{ringFade.needsUpdate=rings.instanceMatrix.needsUpdate=droplets.instanceMatrix.needsUpdate=true})
for(let [i,[parent,pt]] of drips.entries()){
 let o=S(moving,bead,0,0,0,.016),f=r(.258,.613)
 anim.push(t=>{
 let pos=parent.localToWorld(V(...pt)),u=(t*f+i*.619)%1,h=max(0,u-.696)/f
 o.position.copy(pos);o.position.y-=h*h*4.9
 o.visible=o.position.y>(pos.x<-5?Y:0);o.scale.set(.017,.022+max(0,u-.68)*.158,.017).multiplyScalar(.43+u)})}
const rainN=4701,lines=new Float32Array(6*rainN),rainGeo=new T.BufferGeometry(),rainCoords=[]
rainGeo.setAttribute('position',new T.BufferAttribute(lines,3))
for(let i=0;i<rainN;i++)rainCoords.push([r(-12,12),r(0,10),r(-12,12),r(5.9,9.2),r(.068,.232)])
let drizzle=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xffebad,transparent:true,opacity:.29,blending:T.AdditiveBlending,depthWrite:false}))
drizzle.frustumCulled=false;drizzle.renderOrder=4;basin.add(drizzle)
function rainLevel(t){return .734+.162*sin(.291*t)-.406*pulse(t%75,10,28,3)}
anim.push(t=>{
 drizzle.material.opacity=.215+.133*ease((39-cam.position.length())/24);let count=floor(rainN*rainLevel(t))
 for(let i=0;i<count;i++){
 let [x,y,z,v,l]=rainCoords[i],w=gustAt(t,x,z)
 let Y=(y-t*v%10+10)%10,X=x+(Y-5)*(.245+w*.29)
 if(Y<2.348){
 for(let j=0;j<4;j++){
 let h=hulls[j],dx=X-h.x,dz=z-h.y
 if(abs(dx*h.w-dz*h.z)<.919&&abs(dx*h.z+dz*h.w+.608)<1.781&&Y<(j==1?1.67:2.18)){X=500;break}}}
 if(Y<(X<-5||z<-4.25?1.16:0)||Y<4.9&&z< -6.39&&X>-4.87&&X<7.3||abs(X)>12)X=500
 lines.set([X,Y,z,X+l*(.245+w*.29),Y+l,z+l*.094],i*6)}
 rainGeo.setDrawRange(0,count*2);rainGeo.attributes.position.needsUpdate=true})

// Residents of the harbor
let alertTime=-21
function attention(t,pos,d){return max(pulse(t-alertTime,0,4,.47),ease(1.7-cam.position.distanceTo(pos)/d))}
const amber=0xe49345,patch=0x793923,cream=0xfff4d5
const kittenEyes=[]
const cat=G(moving),torso=G(cat),head=G(torso,0,.346,.244),legs=[]
spot(cat,0,.015,0,.746,1.19)
S(torso,amber,0,.227,-.035,.174,.175,.361)
S(torso,cream,0,.207,.179,.144,.17,.167)
for(let i=0;i<4;i++){
 let z=-.231+i*.104
 S(torso,patch,0,.358,z,.115,.05,.03)
 let leg=G(cat,(i%2?1:-1)*.096,.231,i<2?-.22:.191);legs.push(leg)
 S(leg,amber,0,-.079,0,.058,.134,.063)
 S(leg,cream,0,-.192,.032,.062,.048,.079)}
S(head,amber,0,0,0,.191,.164,.163)
S(head,cream,0,-.068,.091,.143,.09,.092)
for(let i of [-1,1]){
 let ear=D(head,amber,.124*i,.156,-.029,.008,.19,.093,4);ear.rotation.z=-.24*i
 D(head,0xef9a7a,.131*i,.166,.01,.006,.14,.066,3).rotation.z=-.236*i
 let eye=G(head,.089*i,.009,.146)
 kittenEyes.push(eye)
 S(eye,iron,0,0,0,.028,.034,.015)
 S(eye,white,-.007,.013,.016,.009)
 S(eye,0xe1a934,.002,-.019,.012,.012,.005,.003)
 tube(head,0x773a32,[[0,-.074,.188],[.017*i,-.083,.187],[.034*i,-.079,.183]],.0034)
 S(head,0xc57c57,.062*i,-.071,.177,.003)
 S(head,0xc57c57,.076*i,-.084,.172,.003)
 S(head,0xc57c57,.085*i,-.068,.171,.003)
 for(let j=0;j<3;j++)rod(head,cream,[i*.055,-.069,.179],[i*.25,-.116+j*.038,.189],.003)
 for(let j=0;j<2;j++)S(head,patch,i*.156,-.012+j*.053,.064,.014,.011,.052)}
for(let i=-1;i<=1;i++)S(head,patch,i*.055,.106,.086,.015,.048,.021)
rod(head,patch,[0,-.065,.187],[0,-.074,.188],.003)
 S(head,patch,0,-.049,.188,.022,.014,.015)
 S(head,0xe89b86,-.004,-.044,.201,.011,.006,.003)
ring(torso,red,0,.254,.224,.136,.019,'y')
S(torso,yellow,0,.228,.361,.027)
let tail=G(torso,0,.245,-.349)
tube(tail,amber,[[0,0,0],[.191,-.117,-.173],[.383,-.113,-.092],[.39,-.045,.085]],.049)
S(tail,cream,.393,-.052,.079,.052,.054,.064)
// Routes share the ramp, then fan out past the cases and the drying rack.
const walks=[[-8.06,-8.59,-8.547,-8.88],[-7.89,-7.15,-6.524,-6.95],[-7.72,-7.79,-7.84,-9.04],[-8.19,-8.53,-7.72,-6.43],[-7.78,-7.21,-7.73,-7.55]].map(([a,b,c,d])=>
 new T.CatmullRomCurve3([[-7.58,10.871],[-7.89,11.295],[-8.927,11.339],[-9.621,10.617],[-9.54,9.111],[-8.425,8.319],[a,6.437],[b,4.29],[c,1.289],[d,.317]].map(([x,z])=>V(x,0,z))))
anim.push(t=>{
 let T=t%75,route=walks[floor(t/75)%walks.length],f=ease((T-12.2)/7.8)-ease((T-20.74)/4.984)
 let walk=pulse(T,12,25.97,.71)
 cat.position.copy(route.getPointAt(f))
 let {x,z}=cat.position
 let slope=ease((z-9.03)/.21)*ease((x+9.59)/.38)
 cat.position.y=Y-slope*(x+9.36)*.27+.014
 let blink=1-.97*pulse((t+.593)%4.73,0,.198,.071)
 for(let eye of kittenEyes)eye.scale.y=blink
 let dir=route.getTangentAt(f)
 cat.rotation.y=(1-ease(f*29))*.415+ease(f*29)*(Math.atan2(dir.x,dir.z)+PI*ease((T-20)/.69))
 cat.rotation.z=-.238*slope*cos(cat.rotation.y)
 cat.rotation.x=.243*slope*sin(cat.rotation.y)
 let look=exportMode?pulse(t,9.328,12.92,.871):attention(t,cat.position,2.27)
 torso.position.y=-.061*(1-walk)+.017*sin(t*14)*walk
 head.rotation.x=.263-.441*look-.192*walk+.029*sin(t*2.74)
 let toward=Math.atan2(cam.position.x-cat.position.x,cam.position.z-cat.position.z)-cat.rotation.y
 head.rotation.y=.126*sin(t*1.75)+look*max(-.73,min(.73,Math.atan2(sin(toward),cos(toward))))
 head.rotation.z=.114*look+.042*sin(t*1.62)
 tail.rotation.x=.15+walk*1.046+.106*sin(t*2.905)
 legs.forEach((o,i)=>{
 let cycle=f*(T>20?151:177)+(i==0||i==3?PI:0)
 o.rotation.x=-(i<2?-1.13:.614)*(1-walk)+walk*.543*sin(cycle)
 o.position.y=.162+.062*walk+.052*walk*max(0,cos(cycle))
 })})
function gull(j){
 let p=G(moving),wings=[],fold=[],feet=G(p,0,-.068,0)
 S(p,white,0,0,0,.122,.124,.282);let face=G(p,0,.144,.186)
 S(face,white,0,0,0,.105,.108,.103)
 S(face,0xe38329,0,-.028,.133,.033,.018,.071)
 S(face,yellow,0,-.009,.136,.037,.024,.079)
 rod(face,yellow,[0,-.011,.184],[0,-.031,.218],.022,.004)
 for(let i of [-1,1]){
 S(face,iron,i*.074,.016,.067,.016,.018,.016)
 S(face,white,i*.077,.023,.078,.005)
 S(face,0xbf7923,i*.026,-.002,.158,.004,.002,.008)
 let o=G(p,i*.076,.05,.069);wings.push(o)
 let pt=(x,y,z)=>[x*i,y,z]
 quad(o,0xf6f8f2,pt(0,0,.076),pt(.383,.106,.107),pt(.395,.109,-.102),pt(0,-.016,-.24))
 quad(o,0xd8e1e2,pt(.383,.106,.107),pt(.657,.027,-.018),pt(.669,.029,-.129),pt(.395,.109,-.102))
 quad(o,iron,pt(.657,.027,-.018),pt(.859,-.029,-.196),pt(.791,-.031,-.196),pt(.669,.029,-.129))
 let f=G(p,i*.095,.032,-.095);fold.push(f)
 S(f,0xc6d6df,0,0,0,.055,.103,.228)
 S(f,iron,0,0,-.211,.039,.049,.094)
 rod(feet,0xe89725,[.049*i,.011,.021],[.048*i,-.129,.015],.011)
 S(feet,orange,.048*i,-.123,.054,.027,.011,.048)
 for(let q of [-1,0,1])rod(feet,0xe39828,[i*.048,-.122,.057],[i*.048+.028*q,-.128,.101],.009,.006)
 for(let k=0;k<3;k++){
 let tip=G(f,-.014*i,.021-.02*k,-.171)
 S(tip,0x4b5867,.028*i,.018,0,.022,.024,.101-.011*k)
 S(tip,white,.029*i,.017,-.082+.009*k,.012,.014,.015)}
 for(let k=0;k<4;k++)S(o,k%2?0x30394a:0x455365,i*(.778-.022*k),-.004,-.138+.026*k,.118-.008*k,.009,.026).rotation.y=i*.668}
 B(p,white,0,.034,-.292,.189,.032,.191).rotation.x=.171
 let anchor=V(...[[-5.48,1.86,5.45],[5.88,1.859,-4.85],[-5.48,1.863,-.7],[6.98,.119,10.5],[3.33,1.864,-4.85]][j])
 let phase=[0,17,31,6,24][j]
 let tether=V(0,0,0)
 let home=anchor.clone()
 anim.push(t=>{
 face.rotation.y=.26*sin(t*1.717+j)+.101*sin(t*3.476+j)
 face.rotation.z=.118*sin(t*2.06+j)
 let q=(t+phase)%39,u=t*(.249+j*.014)+j*2.32
 if(j==4){
 let boat=boats[2].p
 anchor.copy(boat.localToWorld(tether.set(-.621,2.304,-1.931)))
 }else if(j==3){
 anchor.copy(home);anchor.y+=.029*sin(t*2.39);anchor.x=.48*sin(t*.553)+home.x
 }
 let land=1-pulse(q,7.18,36,4.9)
 let alert=pulse(t-alertTime,0,6,1.366)*ease((16.-cam.position.distanceTo(anchor))/7.)
 if(exportMode&&j==0)alert=max(alert,pulse(t,7.219,14,1.97))
 land*=1-alert
 let h=5.358+sin(u*2)*.803+j*.418
 let skim=(j==1||j==3)?pulse(q,18,25,2.632)*ease((sin(u)-.508)*3.7):0
 h+=(.325+.094*sin(u*4)-h)*skim
 let takeoff=1-land
 let base=.74-j*.516
 let glide=V(.32+7.64*cos(u),h,1.38+7.22*sin(u))
 // Climb first to clear the rigging, then fan out towards the bay.
 p.position.lerpVectors(anchor,glide,takeoff**1.49)
 p.position.y=anchor.y+(glide.y-anchor.y)*takeoff+sin(takeoff*PI)*1.496
 p.position.z+=sin(takeoff*PI)*.318
 let yaw=Math.atan2(sin(-u-base),cos(-u-base))
 p.rotation.y=base+yaw*ease((takeoff-.16)/.84)
 p.rotation.z=takeoff*.157*sin(u);p.rotation.x=-.159*takeoff
 feet.rotation.x=1.562*ease(takeoff*3)
 let k=ease((1-land)*12)
 for(let i=0;i<2;i++){
 wings[i].visible=k>.001;wings[i].scale.x=k;fold[i].visible=k<.49
 wings[i].rotation.z=(2*i-1)*(.086+sin(10.6*t+j)*(.14+.136*sin(t*.69)+.608*land+.38*alert))}})}
for(let i=0;i<5;i++)gull(i)
for(let i=0;i<36;i++){
 let p=G(moving),c=pick([0xdce7bb,0x497b91,0xfcc53e,0x93afb9]),s=r(.646,1.277)
 p.scale.setScalar(s)
 S(p,c,0,0,0,.054,.085,.218)
 S(p,0xe2f2db,0,-.034,.014,.051,.052,.166)
 S(p,0x264758,0,.048,-.003,.041,.038,.177)
 let tail=G(p,0,0,-.149)
 for(let j of [-1,1]){
 S(p,iron,j*.045,.013,.118,.014)
 S(p,white,j*.054,.018,.124,.005)
 S(p,c,j*.051,-.012,.027,.013,.029,.081).rotation.y=j*.47
 S(tail,c,0,.043*j,-.091,.015,.034,.093).rotation.x=j*.72}
 quad(p,0x446b76,[0,.071,-.114],[0,.074,.044],[0,.134,-.088],[0,.122,-.115])
 for(let j of [-1,1])rod(p,0xf8deb4,[j*.054,.014,.056],[j*.033,.009,-.159],.005,.002,5)
 batch(tail);batch(p)
 anim.push(t=>tail.rotation.y=.495*sin(13*t+i))
 let a=r(0,6),b=r(-.38,.381),q=r(-.5,.5)
 anim.push(t=>{
 let f=.533*t+i*.101,X=i<20?1.65+3.094*cos(f):10.562+q*1.249,Z=i<20?10.93+q:6.19+2.436*sin(f)
 let distance=cam.position.distanceTo(V(X,-1.061,Z))
 let k=(exportMode?pulse(t,42.37,45.846,.93):pulse(t-alertTime,0,4.147,.979))*ease((10-distance)/5)*(.4+.6*abs(sin(a)))
 p.position.set(min(11.711,X+.731*sin(a)+k*1.69*cos(a)),-1.242+b+.156*sin(t*2+a)+.44*sin(a)*k,min(11.713,Z+.267*cos(a)+k*.689*sin(a)))
 p.rotation.y=(i<20?-1.57+PI*ease((.12-sin(f))/.24):PI*ease((.12-cos(f))/.24))+.192*sin(12*t+i)})}





// Plankton glints in the sunlit cutaway
const air=clear(0xcafff6,.613)
for(let i=0;i<78;i++){
 let x=i<38?2.84+6.7*sin(i*3.791):11.2+.41*sin(i),z=i<38?11.49+.345*cos(i):3.996+5.74*cos(i)
 let bubble=ring(moving,air,x,-1,z,.012,.002,'z',tau,8)
 anim.push(t=>{
 let u=(i*.618+t*(.173+.028*(i%4)))%1
 bubble.position.y=-2.298+2.275*u
 bubble.position.x=x+.103*cos(t*2.129+i)
 bubble.scale.setScalar(.41+(i%5)*.324*sin(u*PI))
 bubble.quaternion.copy(cam.quaternion)
 })}
// Sun through drizzle
const glitter=canvas(128,128,k=>{let g=k.createRadialGradient(64,64,0,64,64,62);g.addColorStop(0,'#fff9d6');g.addColorStop(.26,'#ffe8ae50');g.addColorStop(1,'#ffca8200');k.fillStyle=g;k.fillRect(0,0,128,128)
 k.fillStyle='#fff9ce';k.beginPath()
 for(let i=0;i<8;i++){let R=i%2?5:60;k.lineTo(64+R*sin(i*PI/4),64+R*cos(i*PI/4))}k.fill()})
let pointMat=clear(0xffdb8c,.893,{map:glitter,blending:T.AdditiveBlending})
for(let i=0;i<116;i++){
 let x=r(-4.67,11.85),z=r(-3.93,11.83),l=r(.162,.54),o=mesh(basin,plane,pointMat,x,.076,z)
 o.renderOrder=3;o.castShadow=false
 anim.push(t=>{
 let u=t*(.459+(i%7)*.114)+i*7.416,f=pow(max(0,cos(u*2)),20)
 let cloud=cloudAt(x,z,t)
 o.scale.setScalar(f*l*(1-.931*cloud));o.visible=f>.026;o.quaternion.copy(cam.quaternion)})}
for(let i=0;i<7;i++){
 let m=clear([0xff9075,0xffbc49,0xffec80,0x9efe79,0x48dfff,0x7a8cff,0xc98fff][i],0)
 let o=mesh(basin,new T.RingGeometry(5.124-i*.105,5.23-i*.105,96,1,0,PI),m,5.692,.1,6.62)
 o.rotation.y=-.433;o.renderOrder=2;o.castShadow=false
 anim.push(t=>{m.opacity=.082*pulse(t%75,14.7,23.64,3);o.visible=m.opacity>.001})}
for(let i=0;i<4;i++){
 let light=new T.MeshBasicMaterial({color:0xffd587,map:smudge,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending})
 let o=size(mesh(basin,plane,light,[-6,1,2.2,9.4][i],4,[3,1,0,-2][i]),[1.5,3,.86,2.27][i],20,1)
 o.castShadow=false;o.renderOrder=3
 anim.push(t=>{light.opacity=.095*(1-.933*cloudAt([-6,1,2.2,9.4][i]+.611*sin(t*.226),o.position.z,t))*(.862+.114*sin(t*.631+i))
 o.quaternion.copy(cam.quaternion);o.rotateZ(-.436);o.position.x=[-6,1,2.2,9.4][i]+.611*sin(t*.226)})}

// Quayside details. The hydrangeas are in bloom during the June rains.
function hydrangeas(x,z,w){
 for(let j=0;j<floor(w*4);j++){
 let X=x+r(-w/2,w/2),Z=z+r(-.343,.343),h=r(.332,.821)
 S(pier,0x42754a,X,h*.5,Z,.32,h*.676,.313,stone)
 for(let k=0;k<11;k++){
 let a=k*tau/11
 S(pier,pick([0x68a544,0x337056,0x548f3b]),X+.206*sin(a),h-.128,Z+.189*cos(a),.104,.086,.221,stone).rotation.set(.38,a,0)}
 let c=pick([0x81a9e8,0xd7c2ec,0x9698e0,0xc8effa])
 for(let k=0;k<12;k++){
 let a=k*2.43,q=r(.026,.14)
 S(pier,c,X+q*sin(a),h+.064+r(-.025,.072),Z+q*cos(a),.068,.073,.068,stone)}
 }}
hydrangeas(-9.917,-2.288,2.324);hydrangeas(-6.23,-6.565,.806)
hydrangeas(10.015,-9.429,2.77)
for(let x of [-4.019,.966]){
 B(pier,navy,x,2.19,-6.469,.53,1.13,.041)
 print(pier,x,2.19,-6.442,.496,1.067,(k,w,h)=>{
 k.fillStyle=x<0?'#e96532':'#14658e';k.fillRect(0,0,w,h)
 for(let i=0;i<3;i++)text(k,(x<0?'朝市魚':'直売所')[i],w/2,h*(.166+i*.305),h*.248)
 k.fillStyle='#f4cd65';k.fillRect(0,h-39,w,39)})}
for(let j of [-.9,1.01]){
 B(shop,grey,3.079,1.889,j,.188,.899,1.043)
 D(shop,navy,3.191,1.875,j,.354,.054).rotation.z=PI/2
 for(let k=1;k<=5;k++)ring(shop,silver,3.225,1.875,j,k*.064,.013,'x')
 for(let k=0;k<4;k++)rod(shop,silver,[3.223,1.875,j],[3.223,1.875+.336*sin(k*PI/2),j+.336*cos(k*PI/2)],.019)}
for(let z of [-2,2]){
 tube(shop,steel,[[3.046,3.329,z],[3.14,2.9,z],[3.139,.447,z],[3.211,.224,z]],.054)
 for(let j=0;j<4;j++)ring(shop,navy,3.14,.39+.751*j,z,.064,.013,'y')}
for(let i=0;i<3;i++){
 let o=G(shop,1.635+i*.258,0,-1.32)
 B(o,0x775842,0,1.378,0,.199,.12,.265)
 D(o,silver,0,1.554,0,.066,.251)
 D(o,pick([red,blue]),0,1.663,0,.068,.063)}
// Pallets of iced catch
function catchBox(x,z,a){
 let p=G(pier,x,0,z,a)
 for(let i of [-1,1])B(p,wood,.336*i,.063,0,.13,.121,.687)
 for(let i=-2;i<=2;i++)B(p,0xd6a576,0,.138,i*.141,.97,.056,.12)
 crate(p,0,.171,0,white)
 B(p,0xaacdd4,0,.387,0,.687,.062,.432)
 for(let i=0;i<49;i++)B(p,pick([white,0xc6eff1,0xe0f2f1]),r(-.306,.306),.426,r(-.178,.178),.074,.061,.071).rotation.set(r(0,2),r(0,2),0)
 for(let i=-1;i<=1;i++){
 let f=G(p,0,.482,i*.115,r(-.162,.162))
 S(f,0xabcad2,0,0,0,.206,.048,.073)
 S(f,0x356577,0,.028,0,.188,.028,.055)
 S(f,navy,.141,.034,.021,.014)
 for(let j of [-1,1])S(f,0x719497,-.217,0,.026*j,.063,.026,.021).rotation.y=j*.579}}
catchBox(-2.926,-5.219,.162);catchBox(-8.19,-1.566,1.589);catchBox(-10.202,8.942,.08)
for(let x of [-11.69,-8.568,-4.934,2.784,10.669]){
 let z=x<-8?5.331:-5.95
 B(pier,steel,x,.008,z,.48,.013,.561)
 for(let j=0;j<7;j++)B(pier,iron,x,.016,z-.222+.074*j,.374,.006,.034)}
for(let z of [1.033,7.117,-3.63]){
 D(pier,0x6a8087,-7.827,.011,z,.338,.021,.339,32)
 ring(pier,navy,-7.827,.022,z,.293,.012,'y')
 for(let j=0;j<7;j++){
 let w=sqrt(.274**2-((j-3)*.076)**2)
 B(pier,navy,-7.827,.022,z+(j-3)*.076,2*w,.008,.012)}}
for(let j=0;j<21;j++){
 let X=-4.46+j*.779
 if(X<7.29||X>10.1)B(pier,0xffeaa1,X,.005,-5.033,.446,.008,.056)}
for(let j=0;j<16;j++)if(j<6||j>10)B(pier,0xfff4cb,-5.743,.005,-3.657+j*.818,.059,.009,.406)
for(let i=0;i<63;i++){
 let z=r(-3.61,11.756),x=r(-11.74,-5.324)
 if(z>8.96&&x>-9.54)continue
 for(let j=0;j<4;j++){
 let a=r(0,tau)
 S(pier,pick([0xa28137,0x9aa349,0xd48e43]),x+r(-.051,.051),.013,z+r(-.213,.213),.021,.008,.059,stone).rotation.y=a}}
// Small patched mooring apron with a coil of orange line
for(let j=0;j<6;j++)ring(pier,fiber,-10.41,.035+j*.055,10.794,.351+j*.016,.036,'y')
tube(pier,0xde6932,[[-10.692,.297,10.791],[-11.049,.065,10.836],[-11.436,.061,10.561],[-11.186,.047,10.162]],.028)
for(let j=0;j<3;j++)crate(pier,10.37+j*.143,0,-6.653-j*.676,j==1?white:blue,j==1?3:1,.14)
// Service lane and retaining walls
function windowBay(p,x,y,z,w,h,c){
 B(p,darkglass,x,y,z,w,h,.056)
 B(p,0x75a6ae,x,y+h*.226,z+.033,w,.435*h,.015)
 for(let i of [-1,0,1]){B(p,c,x+w*i/2,y,z+.064,.052,h,.066);B(p,c,x,y+h*i*.5,z+.064,w+.045,.054,.066)}
 B(p,c,x,y-h*.5,z+.111,w+.139,.048,.19)}
let lane=G(pier,0,0,-10.993,PI)
for(let i=0;i<3;i++){
 let x=-.52+i*2.061
 windowBay(lane,x,2.579,.02,1.477,.92,teal)
 for(let j=-4;j<=4;j++)B(lane,0xbac3bc,x+.208*j,1.014,.031,.04,1.933,.071)
 B(lane,teal,x,1.937,.035,2.06,.136,.127)
 B(lane,wall,x,.202,.059,2.06,.392,.119)}
for(let i of [-1.24,1.347,4.268]){
 D(lane,steel,i,1.717,.18,.061,3.422)
 for(let j=0;j<4;j++)ring(lane,rust,i,.471+j*.837,.181,.072,.012,'y')}
B(lane,teal,.216,1.051,.133,1.175,2.102,.077)
windowBay(lane,.216,1.511,.19,.895,.64,white)
S(lane,silver,.672,.903,.191,.06)
print(lane,2.945,1.363,.102,2.257,.697,label('汐 見 漁 協','#e5ead5','#17556a','SHIOMI   FISHERY   CO-OP'))
for(let x of [2.2,3.081,3.92])crate(lane,x,0,.473,x>3?white:blue,2)
let stationBack=G(pier,4.486,0,-10.753,PI)
B(stationBack,teal,0,.481,.019,4.596,.944,.078)
for(let i of [-1,1]){
 windowBay(stationBack,i*1.405,1.777,.038,1.269,1.208,white)
 B(stationBack,teal,i*2.187,1.477,.082,.136,2.91,.133)}
B(stationBack,teal,0,1.165,.057,1.179,2.33,.123)
windowBay(stationBack,0,1.453,.159,.908,1.205,white)
print(stationBack,0,2.642,.124,1.612,.419,label('汐 見 港 駅','#276672','#ffffff'))
plant(stationBack,1.562,0,.422);plant(stationBack,-.974,0,.544)
for(let p of [G(hill,7.11,0,0,PI),G(hill,0,0,0,-PI/2)]){
 for(let j=0;j<5;j++)for(let i=0;i<8;i++){
 let x=(i+.5)*.889,y=(j+.5)*.449
 B(p,pick(masonry),x,y,.02,.873,.436,.066)
 if(j===4){
 B(p,0x6d9247,x,2.286,.002,.893,.097,.164)
 let h=r(.146,1.048)
 for(let k=0;k<10;k++)S(p,pick([0x54803c,0x558d4e,0x85ad49]),x+.113*sin(k*.597),2.281-h*k*.099,.102,.11,.123,.101,stone)}}}
for(let x of [-3.884,-2.872,1.781]){
 B(pier,steel,x,.34,-11.672,.136,.68,.131)
 B(pier,yellow,x,.491,-11.671,.148,.153,.147)}
batch(world)
let exportMode=false,now=0
function update(t){
 clock.value=t;shade.value=cloudEdge(t);wind.value=23-((t+2)%30)*4
 for(let f of anim)f(t);render()}
function overview(){
 cam.fov=24;cam.updateProjectionMatrix();controls.target.set(0,-.26,0)
 cam.position.copy(controls.target).addScaledVector(V(.525,.649,1).normalize(),max(64,86/cam.aspect));controls.update()}
resize();overview()
window.addEventListener('resize',()=>{resize();render()})
renderer.domElement.addEventListener("wheel",e=>{if(!exportMode&&e.deltaY<0&&cam.position.distanceTo(controls.target)<14&&now-alertTime>5)alertTime=now})
// Double click a detail to place the orbit pivot on it. Open sky returns home.
let focus=null
renderer.domElement.addEventListener('dblclick',e=>{
 if(exportMode||e.button!==0)return
 const ray=new T.Raycaster()
 ray.setFromCamera(new T.Vector2(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight),cam)
 const hit=ray.intersectObjects([world,moving,sea],true).find(h=>h.object===sea||h.object.isMesh&&h.object.material.opacity>=.95&&h.object.visible)
 let dest=hit?hit.point:V(0,-.26,0),distance=hit?max(2.35,min(8.18,cam.position.distanceTo(controls.target)*.42)):max(64,86/cam.aspect)
 let axis=hit?cam.position.clone().sub(controls.target):V(.525,.649,1)
 focus={from:cam.position.clone(),to:axis.normalize().multiplyScalar(distance).add(dest),center:controls.target.clone(),dest,age:0}
 if(hit)alertTime=now})
for(let ev of ['pointerdown','wheel'])renderer.domElement.addEventListener(ev,()=>focus=null)
let last=performance.now()
function loop(ms){let dt=max(0,min(.24,(ms-last)*.001));last=ms
 if(!exportMode){
 now+=dt
 if(focus){
 let k=ease((focus.age+=dt)/.814)
 cam.position.lerpVectors(focus.from,focus.to,k);controls.target.lerpVectors(focus.center,focus.dest,k)
 if(k==1)focus=null}
 controls.update();update(now)}
 requestAnimationFrame(loop)}

loop(last)
// Tour keyframes use seconds and target points, independent of wall time.
const shots=[
 [0,24,[24,35,49],[0,-.47,0],[16,22,34],[-.6,1.4,-.7]],
 [5.6,29,[-2.601,2.664,7.182],[-5.448,1.883,5.45],[-3.8,2.156,6.862],[-5.497,2.046,5.45]],
 [8.16,28,[-6.876,1.367,14.46],[-7.52,.983,10.873],[-7.405,1.029,13.063],[-7.622,.954,10.953]],
 [12.94,35,[-9.514,2.963,.08],[-5.743,1.463,3.391],[-9.116,2.348,3.098],[-5.663,1.561,3.094]],
 [16.53,32,[8.62,5.86,18.656],[1.32,1.934,2.674],[4.83,4.468,16.132],[1.31,2.273,1.948]],
 [20.8,38,[-3.468,1.478,-2.712],[-3.678,1.39,.232],[-3.61,1.568,-1.35],[-3.797,1.337,.232]],
 [25.2,35,[-.342,2.689,-1.119],[-1.451,2.516,-7.945],[-1.932,2.38,-3.623],[-1.432,2.215,-8.4]],
 [29.7,36,[3.523,2.496,-3.61],[4.451,2.421,-9.084],[5.835,2.737,-4.533],[5.061,2.592,-9.159]],
 [33.8,40,[-3.817,3.941,6.075],[-9.716,3.756,1.69],[-3.667,4.473,3.963],[-9.35,4.49,.721]],
 [37.6,34,[15.264,7.512,15.28],[8.634,3.984,1.932],[11.71,3.811,14.242],[8.367,3.693,1.231]],
 [41.3,34,[-.708,2.119,18.071],[1.037,-.308,10.44],[3.886,-.71,16.203],[2.367,-1.248,11.088]],
 [46.2,34,[13.481,5.564,14.746],[5.26,1.342,5.43],[8.824,7.254,18.282],[8.953,1.175,9.1]],
 [51.8,26,[9.48,12.031,22.891],[4.26,1,8.63],[32,34,44],[0,-.461,0]]
]
function tour(t){
 let i=shots.findLastIndex(s=>s[0]<=t),[start,fov,a,b,c,d]=shots[i]
 let u=(t-start)/((shots[i+1]?.[0]||60)-start),k=u*.46+.54*ease(u)
 cam.fov=fov;cam.updateProjectionMatrix()
 cam.position.lerpVectors(V(...a),V(...c),k)
 let target=V(...b).lerp(V(...d),k)
 if(start==5.6){
 let follow=ease((t-7.168)/1.19)
 target.y+=3.711*follow;target.x+=.406*follow;target.z+=.492*follow
 cam.position.y+=1.899*follow;cam.position.x+=.616*follow;cam.position.z+=.713*follow
 }
 if(start==46.2)target=voyage.getPointAt(sail(t)).add(V(0,1.342,0))
 cam.lookAt(target)
 update(t)}
let fps=60,saved
window.videoExport={
 runs:['tour'],
 async begin(runId,options={}){
 if(runId!=='tour')throw new Error('Unknown tour')
 if(!exportMode)saved=[cam.position.clone(),controls.target.clone(),cam.fov,now,alertTime]
 exportMode=true;focus=null;controls.enabled=false;alertTime=-30;fps=options.fps||60
 await document.fonts.ready
 tour(0);return {frames:Math.round(60*fps)}},
 async frame(i){tour(i/fps)},
 end(){exportMode=false;controls.enabled=true
 if(saved){let [pos,target,f,t,a]=saved;cam.position.copy(pos);controls.target.copy(target);cam.fov=f;cam.updateProjectionMatrix();now=t;alertTime=a;controls.update();update(now);saved=null}
 last=performance.now()}
}
