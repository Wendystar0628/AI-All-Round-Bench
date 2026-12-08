import {sunshowerField} from './sunshower.js';
import {fleetTourTarget} from './fleet.js';
import {T,V,clamp,rng,material,group,mesh,canvasMap} from './model.js';
const rand=rng(7231);
const regions=[[-7.03,13,-4.04,13],[7,13,-13,-4.04]];
function joinedWater(){
 const v=[],ind=[];for(const [x1,x2,z1,z2] of regions){let start=v.length/3,nx=Math.ceil((x2-x1)*3),nz=Math.ceil((z2-z1)*3);
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)v.push(x1+(x2-x1)*i/nx,0,z1+(z2-z1)*j/nz);
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){let a=start+j*(nx+1)+i;ind.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2);}
 }
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ind);return g;
}
const common=`
 float hsh(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1)),f.x),f.y);}
 float surfaceH(vec2 p,float t){return .023*sin(p.y*1.48+p.x*.29+t*.86)+.012*sin(p.x*2.13-p.y*.65-t*.79)+.005*sin(p.y*4.3+p.x*1.2+t*1.26);}
`;
const swells=`
 uniform vec4 passages[7];
 float passage(vec2 p){float h=0.;for(int i=0;i<7;i++){
 vec4 s=passages[i];float offset=length(p-s.xy)-s.z;
 h=max(h,s.w*exp(-offset*offset*8.1));
 }return h;}
`;
export function buildWater(scene,renderer,submerged,stageFloor){
 const p=group(scene);p.name='Littoral water';
 const fleet=['朝 凪','第七 海燕丸','汐 路 丸','Nori tender'].map(n=>scene.getObjectByName(n));
 const u={passages:{value:Array.from({length:7},()=>new T.Vector4())},boats:{value:Array.from({length:4},()=>new T.Vector4())},
 t:{value:0},mirror:{value:null},mirrorPV:{value:new T.Matrix4()},eye:{value:V()},gale:{value:0},shade:{value:0},rain:{value:.6}
 };
 u.showerTime=u.t;u.showerCloudCover=u.shade;
 const surface=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:true,side:T.FrontSide,
 vertexShader:`uniform float t;uniform mat4 mirrorPV;varying vec3 world;varying vec4 projected;${common}${swells}
 void main(){vec3 v=position;v.y=surfaceH(v.xz,t)+.047*passage(v.xz);world=(modelMatrix*vec4(v,1.)).xyz;projected=mirrorPV*vec4(world,1.);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}
 `,
 fragmentShader:`uniform sampler2D mirror;uniform vec4 boats[4];uniform float t,gale,shade,rain;uniform vec3 eye;varying vec3 world;varying vec4 projected;
 ${common}${swells}${sunshowerField}
 vec3 lin(vec3 sr){return pow(sr,vec3(2.2));}
 float landDist(vec2 p,vec2 lo,vec2 hi){vec2 q=abs(p-(lo+hi)*.5)-(hi-lo)*.5;return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.);}
 void main(){
  vec2 p=world.xz;
  float depthTone=.38+.25*sin(p.x*.26+p.y*.21)+.23*ns(p*.39+vec2(2.,.7))+.12*sin(p.y*.91+p.x*.36);
  float offshore=smoothstep(.40,6.45,min(p.x+7.,p.y+4.));
  float channel=smoothstep(10.72,12.8,p.x)*(1.-smoothstep(-4.,-.6,p.y));
  float deep=max(offshore,channel*.91);
  vec3 shallows=mix(lin(vec3(.235,.595,.687)),lin(vec3(.48,.79,.795)),clamp(depthTone,0.,1.));
  vec3 blueWater=mix(lin(vec3(.135,.445,.625)),lin(vec3(.365,.681,.776)),clamp(depthTone,0.,1.));
  vec3 col=mix(shallows,blueWater,.13+.76*deep);
  // Broad, overlapping wash shapes, with occasional curved facets.
  float swell=sin(p.y*1.8+p.x*.25+t*.58+1.3*ns(p*.71));
  float tide=sin(p.y*4.5-p.x*.56-t*.64+.8*sin(p.x*1.64)+1.5*ns(vec2(p.x*.97,p.y*1.7)));
  float wash=ns(vec2(p.x*.76+p.y*.29,p.y*1.15)-t*.052);
  col=mix(col,lin(vec3(.198,.537,.676)),smoothstep(.63,.72,wash)*.37);
  col=mix(col,lin(vec3(.53,.77,.812)),smoothstep(.70,.75,swell*.6+wash*.56)*.36);
  // Change the horizontal bands of the reflected image into brush-shaped pieces.
  vec2 uv=projected.xy/projected.w*.5+.5;
  float phase=p.y*4.6+p.x*.62+.67*sin(p.x*1.46+p.y*.5)+t*.91;
  float eddy=ns(vec2(p.x*.85+p.y*.25,p.y*3.1)+vec2(0.,t*.19));
  float cut=floor((sin(phase)+.46*sin(phase*1.82-t*.55))*5.)/5.;
  vec2 shift=vec2(cut*.0041+.0028*(eddy-.5),cut*.0056+.0018*sin(p.y*6.4+p.x*.84-t));
  vec4 r=texture2D(mirror,clamp(uv+shift,vec2(.001),vec2(.999)));
  float lum=dot(r.rgb,vec3(.26,.59,.15));
  // Linear-light quantization retains the painted hull colors and muted sky light.
  float q=floor(sqrt(max(.0,lum))*9.+.47)/9.;vec3 raw=r.rgb*(q*q+.018)/(lum+.018);
  float band=floor(clamp(sqrt(lum),0.,1.)*6.+.46)/6.;
  vec3 tonal=mix(lin(vec3(.105,.33,.43)),lin(vec3(.36,.63,.70)),smoothstep(.06,.57,band));
  tonal=mix(tonal,lin(vec3(.84,.93,.85)),smoothstep(.54,.97,band));
  vec3 refl=mix(tonal,raw*vec3(.45,.67,.76)+vec3(.020,.063,.083),.48);
  float angle=pow(1.-max(0.,normalize(eye-world).y),1.24);
  float coverage=smoothstep(.05,.93,r.a);
  float weight=coverage*clamp(.49+.22*angle+.10*cut-.1*smoothstep(.72,.91,tide),.33,.94);
  weight*=.65+.35*smoothstep(.20,.66,eddy+.16*sin(phase));
  col=mix(col,refl,weight);
  // Thin crests occur in groups on the lee side of passing wavelets.
  float ribbon=sin(p.y*7.8+p.x*.47+t*.83+2.5*ns(vec2(p.x*.72,p.y*.88))+ .42*sin(p.x*2.86-t*.5));
  float ribbonMask=smoothstep(.54,.78,ns(vec2(p.x*1.34,p.y*1.77)+vec2(-t*.12,.01)));
  float crest=smoothstep(.941,.995,ribbon)*ribbonMask;
  float flash=smoothstep(.59,.91,ns(vec2(p.x*.78+p.y*.22,p.y*.69)+t*.075));
  col=mix(col,lin(vec3(.88,.97,.89)),crest*(.35+.48*flash)*(1.-shade*.42));
  float gleam=smoothstep(.86,.99,sin(phase*.77))*smoothstep(.68,.88,ns(p*vec2(2.1,3.4)+t*.15));
  col+=lin(vec3(.69,.59,.31))*gleam*.49;
  // Broken pieces of the warm light below the sunlit slit in the cloud.
  // Only a small family of appropriately oriented wave faces catches it at a time.
  float bankAxis=(p.x-1.65)+.36*(p.y+.75)+.29*sin(p.y*.64+t*.057);
  float sunPatch=clamp(.75*showerSunPatch(p)+.42*exp(-bankAxis*bankAxis*.29-(p.y+.20)*(p.y+.20)*.032),0.,1.)*(1.-.88*shade);
  float goldFacet=smoothstep(.69,.94,tide)*smoothstep(.39,.69,eddy);
  col=mix(col,lin(vec3(.98,.85,.57)),sunPatch*(.038+.25*goldFacet)*(1.-.50*coverage));
  float sunCrest=smoothstep(.948,.994,ribbon)*smoothstep(.29,.71,wash+.17*sin(p.y*.91+p.x));
  col=mix(col,lin(vec3(1.,.905,.615)),sunPatch*sunCrest*.90);
  // A gust traverses the basin from open water towards the harbour.
  float front=(mod(t,84.)-14.6+(p.x+p.y)*.087)/2.33;
  float gust=smoothstep(.65,.99,cos((p.x*.37+p.y*.45)-t*2.3))*exp(-front*front);
  col=mix(col,lin(vec3(.76,.91,.85)),gust*.22*smoothstep(.5,.9,tide));
  float shore=min(min(landDist(p,vec2(-13.),vec2(7.,-4.)),landDist(p,vec2(-13.,-4.),vec2(-7.,13.))),
        min(landDist(p,vec2(7.,-7.),vec2(11.05,-4.)),landDist(p,vec2(8.84,-4.),vec2(11.05,1.65))));
  float incoming=passage(p);
  col=mix(col,lin(vec3(.72,.90,.85)),incoming*(.075+.09*smoothstep(.2,.85,ribbon)));
  float shadeEdge=exp(-abs(shore)*1.8);
  col=mix(col,lin(vec3(.19,.48,.56)),shadeEdge*.40);
  float fringe=1.-smoothstep(.015,.088+.075*incoming,abs(shore-.09-.055*sin(p.x*5.+p.y*3.-t*1.2)-.17*incoming));
  col=mix(col,lin(vec3(.86,.94,.85)),fringe*(.27+.30*ns(p*3.1)+.41*incoming));
  // A tight teal occlusion band anchors each painted hull on the water.
  for(int i=0;i<4;i++){vec2 d=p-boats[i].xy;float a=boats[i].z;
   vec2 b=vec2(cos(a)*d.x-sin(a)*d.y,sin(a)*d.x+cos(a)*d.y);
   vec2 radii=i==0?vec2(2.00,.68):(i==1?vec2(2.38,.81):(i==2?vec2(2.47,.91):vec2(1.13,.37)));
   float x=b.x/radii.x;float w=mix(.98,.68,smoothstep(.24,1.,x));
   float hull=length(vec2(x,b.y/(radii.y*w)))-1.;
   float contact=(1.-smoothstep(-.02,.39,hull))*.69;
   col=mix(col,lin(vec3(.105,.357,.429)),contact);
   float kiss=(1.-smoothstep(.012,.051,abs(hull-.065-.025*sin(b.x*6.+t*.77))))*smoothstep(.47,.86,ns(b*3.46+t*.093));
   col=mix(col,lin(vec3(.81,.92,.85)),kiss*.62);
  }
  col*=1.-shade*.075;
  float alpha=clamp(.69+.060*deep+.15*angle+.13*coverage+.10*crest,.5,.96);
  gl_FragColor=vec4(col,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`
 });
 const surf=mesh(p,joinedWater(),surface);surf.castShadow=false;surf.receiveShadow=false;surf.renderOrder=3;
 const lowerSkin=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.BackSide,
 vertexShader:`uniform float t;varying vec3 wp;${common} void main(){wp=position;wp.y=surfaceH(wp.xz,t)-.007;gl_Position=projectionMatrix*modelViewMatrix*vec4(wp,1.);}`,
 fragmentShader:`uniform float t;uniform vec3 eye;varying vec3 wp;${common}
 void main(){float sine=normalize(wp-eye).y;float glancing=1.-smoothstep(.58,.79,sine);
 float w=sin(wp.z*5.2+wp.x*.48+t*.73+2.*ns(wp.xz*1.27));
 vec3 c=mix(vec3(.37,.65,.67),vec3(.115,.415,.50),glancing);c+=vec3(.12,.15,.11)*smoothstep(.88,.99,w);
 gl_FragColor=vec4(c,.18+.62*glancing);
 #include <colorspace_fragment>
 }`});
 const ceiling=mesh(p,surf.geometry,lowerSkin);ceiling.castShadow=false;ceiling.renderOrder=3;
 // The three exposed perimeter windows reveal the sand and fish below the surface.
 let pos=[],idx=[];for(const [a,b] of [[[-7,13],[13,13]],[[13,13],[13,-13]],[[13,-13],[7,-13]]]){
 const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])*3),k=pos.length/3;
 for(let i=0;i<=n;i++){let f=i/n,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f;pos.push(x,-2.32,z,x,0,z);if(i<n){let j=k+i*2;idx.push(j,j+1,j+2,j+2,j+1,j+3);}}
 }
 let geom=new T.BufferGeometry();geom.setIndex(idx);geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 let side=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:u,
 vertexShader:`uniform float t;varying vec3 pos;${common}void main(){pos=position;if(pos.y>-.1)pos.y=surfaceH(pos.xz,t);gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);}`,
 fragmentShader:`uniform float t;varying vec3 pos;${common}void main(){
 float f=clamp(-pos.y/2.31,0.,1.);float a=.20+.26*f;
 vec3 col=mix(vec3(.055,.36,.46),vec3(.026,.20,.32),f);
 float glass=sin((pos.x+pos.z)*1.54+pos.y*1.77+t*.29);
 col+=vec3(.036,.083,.057)*smoothstep(.75,1.,glass)*(.64-.32*f);
 float lip=1.-smoothstep(.012,.052,surfaceH(pos.xz,t)-pos.y);
 col=mix(col,vec3(.61,.84,.72),lip*.77);a+=lip*.35;
 gl_FragColor=vec4(col,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 let pane=mesh(p,geom,side);pane.renderOrder=2;pane.castShadow=false;
 const target=new T.WebGLRenderTarget(820,600,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,type:T.UnsignedByteType,format:T.RGBAFormat});
 u.mirror.value=target.texture;
 const orthoMirror=new T.OrthographicCamera(),perspMirror=new T.PerspectiveCamera(),plane=new T.Plane(V(0,1,0),-.014),rot=new T.Matrix4(),look=V(),up=V(),keep=new T.Color();
 const localPlane=new T.Plane(),clip=new T.Vector4(),farCorner=new T.Vector4(),inverseProjection=new T.Matrix4();
 let w0=0,h0=0;
 function reflect(cam){
 if(cam.position.y<.055)return;
 let w=renderer.domElement.width,h=renderer.domElement.height;let k=Math.min(.74,1440/w,950/h);
 let tw=Math.max(64,Math.round(w*k)),th=Math.max(64,Math.round(h*k));if(w0!==tw||h0!==th){target.setSize(tw,th);w0=tw;h0=th;}
 const mcam=cam.isPerspectiveCamera?perspMirror:orthoMirror;cam.updateMatrixWorld();mcam.copy(cam,false);
 mcam.position.set(cam.position.x,-cam.position.y,cam.position.z);
 cam.getWorldDirection(look);look.y*=-1;look.add(mcam.position);rot.extractRotation(cam.matrixWorld);up.set(0,1,0).applyMatrix4(rot);up.y*=-1;mcam.up.copy(up);mcam.lookAt(look);mcam.updateMatrixWorld();
 // Use the water plane as the reflected camera's oblique near plane.
 // This works for both projection types and keeps global clipping state out of the main pass.
 localPlane.copy(plane).applyMatrix4(mcam.matrixWorldInverse);clip.set(localPlane.normal.x,localPlane.normal.y,localPlane.normal.z,localPlane.constant);
 inverseProjection.copy(mcam.projectionMatrix).invert();farCorner.set(Math.sign(clip.x)||1,Math.sign(clip.y)||1,1,1).applyMatrix4(inverseProjection);
 clip.multiplyScalar(2/clip.dot(farCorner));let pm=mcam.projectionMatrix.elements;
 pm[2]=clip.x-pm[3];pm[6]=clip.y-pm[7];pm[10]=clip.z-pm[11];pm[14]=clip.w-pm[15];
 mcam.projectionMatrixInverse.copy(mcam.projectionMatrix).invert();
 u.mirrorPV.value.multiplyMatrices(mcam.projectionMatrix,mcam.matrixWorldInverse);
 const prev=renderer.getRenderTarget(),prevClip=renderer.clippingPlanes,as=renderer.shadowMap.autoUpdate, bg=scene.background,alpha=renderer.getClearAlpha();
 const ss=stageFloor.visible,sv=submerged.visible;
 renderer.getClearColor(keep);const preWater=p.visible;p.visible=false;stageFloor.visible=false;submerged.visible=false;
 renderer.shadowMap.autoUpdate=false;scene.background=null;renderer.setClearColor(0x000000,0);renderer.setRenderTarget(target);renderer.state.buffers.depth.setMask(true);renderer.state.buffers.color.setMask(true);renderer.clear();renderer.render(scene,mcam);
 renderer.setRenderTarget(prev);renderer.clippingPlanes=prevClip;renderer.setClearColor(keep,alpha);renderer.shadowMap.autoUpdate=as;scene.background=bg;stageFloor.visible=ss;submerged.visible=sv;p.visible=preWater;
 }
 let requested=null;
 surf.onBeforeRender=()=>{if(requested){const c=requested;requested=null;reflect(c);}};
 return {root:p,reflect(cam){requested=cam;},update(t,s,cam){for(let k=0;k<7;k++){const age=1.52+k*1.72,point=fleetTourTarget(t-age),prev=fleetTourTarget(t-age-.12);const motion=clamp(point.distanceTo(prev)*8.1);u.passages.value[k].set(point.x,point.z,.82*age+.58,Math.exp(-.112*age)*motion);}
 for(let i=0;i<fleet.length;i++){let b=fleet[i];u.boats.value[i].set(b?b.position.x:99,b?b.position.z:99,b?b.rotation.y+(i===3?-Math.PI/2:0):0,1);}
 ceiling.visible=cam.position.y<.016;surf.visible=!ceiling.visible;u.t.value=t;u.eye.value.copy(cam.position);u.gale.value=s.wind(2,6);u.shade.value=s.cloud(2,4);u.rain.value=s.rain;}};
}
// Expanding, broken double rings are local and ephemeral, never a repeated water texture.
export function buildRipples(scene){
 let n=90,off=[],geo=new T.InstancedBufferGeometry(),base=new T.PlaneGeometry(2,2);
 geo.index=base.index;geo.setAttribute('position',base.attributes.position);geo.setAttribute('uv',base.attributes.uv);
 for(let i=0;i<n;i++){let x=rand()*19.70-6.87,z=rand()*16.74-3.88;if(i<9){x=7.4+rand()*5.4;z=-12.7+rand()*5.3;}off.push(x,z,rand()*9,rand());}
 geo.setAttribute('drop',new T.InstancedBufferAttribute(new Float32Array(off),4));geo.instanceCount=n;
 const uni={t:{value:0},intensity:{value:1},surge:{value:0}};
 const mat=new T.ShaderMaterial({uniforms:uni,transparent:true,depthWrite:false,
 vertexShader:`attribute vec4 drop;uniform float t,intensity;varying vec2 circle;varying float f,k;${common}void main(){float cycle=1.62+drop.w*2.33;float n=floor((t+drop.z)/cycle);f=fract((t+drop.z)/cycle);k=drop.w;
 vec2 pt=drop.xy+vec2(hsh(vec2(n,drop.z))-.5,hsh(vec2(n+2.,drop.w))-.5)*.37;
 float sz=(.043+f*.25)*(.61+.75*drop.w);circle=uv*2.-1.;vec2 p=pt+vec2(circle.x,-circle.y)*sz;vec3 v=vec3(p.x,surfaceH(p,t)+.013,p.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}`,
 fragmentShader:`varying vec2 circle;varying float f,k;uniform float intensity;void main(){float r=length(circle);
 float aa=max(.022,fwidth(r)*.68);float d=min(abs(r-.91),abs(r-.67)+.009);
 float opacity=(1.-smoothstep(aa,aa*2.1,d))*smoothstep(.0,.09,f)*(1.-smoothstep(.17,.79,f))*(.25+.31*intensity);
 float ang=atan(circle.y,circle.x);opacity*=.37+.63*smoothstep(-.5,.65,cos(ang+k*11.));
 gl_FragColor=vec4(.74,.89,.77,opacity);#include <colorspace_fragment>
 }`.replace(';#include',';\n#include')});
 let o=mesh(scene,geo,mat);o.frustumCulled=false;o.renderOrder=4;o.castShadow=false;
 // A small cluster of lacy swash marks advances between the armour blocks.
 const foamG=new T.PlaneGeometry(2.9,3.9);foamG.rotateX(-Math.PI/2);const fm=new T.ShaderMaterial({uniforms:uni,transparent:true,depthWrite:false,
 vertexShader:`varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec2 p;uniform float t,surge;${common} void main(){float r=length(p*vec2(.96,.96));float n=ns(p*7.6+t*.11);float b=sin(r*26.+n*5.-t*1.52);float a=smoothstep(.77-surge*.21,.93,b)*smoothstep(.38-.10*surge,.63,n)*(1.-smoothstep(.69,1.,r))*(.63+.31*surge);gl_FragColor=vec4(.76,.88,.75,a);
 #include <colorspace_fragment>
 }`});let foam=mesh(scene,foamG,fm,11.55,.072,1.65);foam.renderOrder=4;
 return(t,s)=>{uni.t.value=t;uni.intensity.value=s.rain;uni.surge.value=s.wake(11.55,1.65);foam.scale.setScalar(1+uni.surge.value*.15);};
}



