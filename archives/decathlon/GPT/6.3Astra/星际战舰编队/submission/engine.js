import * as T from './three.module.min.js'
export {T}
export const V=(...p)=>new T.Vector3(...p),sides=[-1,1],{PI,sin,cos,pow,max,min,abs,sqrt,floor,round}=Math,clamp=n=>max(0,min(1,n)),mix=(a,b,x)=>a+(b-a)*x,smooth=(a,b,t)=>{let x=clamp((t-a)/(b-a));return x*x*(3-2*x)}
let seed=728012
export const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
export const scene=new T.Scene,camera=new T.PerspectiveCamera(55,1,.7,18000),renderer=new T.WebGLRenderer({powerPreference:'high-performance',preserveDrawingBuffer:true})
document.body.append(renderer.domElement)
export function group(parent=scene,x=0,y=0,z=0){let o=new T.Group;parent.add(o);o.position.set(x,y,z);return o}
export const uniform=value=>({value}),shader=(vertexShader,fragmentShader,uniforms={},options={})=>new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,...options})
export const quadVS='varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
const sun=V(.63,.86,-.46).normalize()
let sc=new T.OrthographicCamera(-740,740,740,-740,5,3700),sm=new T.WebGLRenderTarget(3072,3072,{depthTexture:new T.DepthTexture(3072,3072)})
sc.position.copy(sun).multiplyScalar(1800);sc.lookAt(0,0,0);sc.updateMatrixWorld()
const lights=Array.from({length:16},()=>new T.Vector4()),tints=lights.map(()=>V())
let li=0
export function resetLights(){li=0;lights.forEach(l=>l.w=0)}
export function light(p,r,col,k=1){if(li>=lights.length)return;lights[li].set(...p,r);tints[li++].set(...col).multiplyScalar(k)}
export const U={time:uniform(0),room:uniform(0),sun:uniform(sun),shadowTex:uniform(sm.depthTexture),shadowVP:uniform(sc.projectionMatrix.clone().multiply(sc.matrixWorldInverse)),lamp:uniform(lights),tint:uniform(tints),boost:uniform(0),shield:uniform(0)}
const vs=`
attribute vec4 paint;
varying vec3 P,N,L,D;
varying vec4 C;
void main(){
mat4 m=modelMatrix*instanceMatrix;
P=(m*vec4(position,1.)).xyz;N=normalize(mat3(m)*normal);C=paint;
D=vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
L=position*D;
gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
 gl_Position.z-=gl_Position.w*(C.w>0.?8.e-7:dot(C.rgb,vec3(1.2e-7)));
}`
const fs=`
varying vec3 P,N,L,D;
varying vec4 C;
uniform float time,room,boost,shield;
uniform vec3 sun;
uniform vec4 lamp[16];
uniform vec3 tint[16];
uniform mat4 shadowVP;
uniform sampler2D shadowTex;
float shadow(){
 vec3 q=(shadowVP*vec4(P+N*.65,1.)).xyz*.5+.5;
 if(max(abs(q.x-.5),abs(q.y-.5))>.499)return 1.;
 float a=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)
 a+=step(q.z-.00013,textureLod(shadowTex,q.xy+vec2(x,y)/3072.,0.).r);
 return a/9.;
}
float hash(vec3 p){return fract(52.982*fract(dot(p,vec3(.06711056,.00583715,.09999))));}
void main(){
 vec3 n=normalize(N),v=normalize(cameraPosition-P);
 float dist=distance(cameraPosition,P),fres=pow(1.-abs(dot(n,v)),3.);
 vec3 e=D*.5-abs(L);
 float edge=max(min(e.x,e.y),max(min(e.x,e.z),min(e.z,e.y)));
 float pixel=max(.001,fwidth(edge));
 float bevel=(1.-smoothstep(.02,.18+pixel,edge))/(1.+pixel*2.);
 vec3 cube=L+D*.5-n*.01;
 float grain=hash(floor(cube))-.5;
 vec3 seam=abs(fract(L+D*.5)-.5);
 vec3 density=fwidth(L);
 vec3 gridLine=smoothstep(.457-min(density*.4,.45),vec3(.5),seam)*max(vec3(0.),1.-density*2.4);
 vec3 face=1.-step(.49,seam)*step(density,vec3(.00001));
 float joint=dot(gridLine,face);
 vec3 base=pow(C.rgb,vec3(2.15));
 float metal=base.r;
 vec3 amb=mix(vec3(.084,.114,.202),vec3(.27,.36,.56),n.y*.5+.5);
 amb+=vec3(.06,.075,.11)*n.z;
 vec3 col;
 bool exterior=room==0.||(room==3.&&P.x< -273.)||(room==1.&&P.z< -79.);
 if(exterior){
 float d=max(dot(n,sun),0.);
 float k=d>0.&&room==0.?shadow():1.;
 float spec=max(dot(n,normalize(sun+v)),0.);
 col=base*(amb+vec3(1.32,1.08,.87)*k*d);
 col+=vec3(1.,.84,.69)*k*(pow(spec,18.)*.26+pow(spec,110.)*.67)*(.17+metal);
 col+=vec3(.28,.54,.82)*max(-dot(n,sun),0.)*(.05+fres)*(.1+metal);
 col+=vec3(.045,.29,.63)*(shield*(fres+.13)+boost*.14*max(0.,n.z))*(base+.12);
 if(room==0.&&abs(P.x)<260.){
 float tail=smoothstep(420.,516.,P.z);
 vec2 delta=vec2(abs(P.x),P.y);
 float engine=min(min(length(delta),length(delta-vec2(69.,0.))),length(delta-vec2(199.,5.)));
 float plume=exp(-engine*.024)*smoothstep(500.,588.,P.z)*(1.-smoothstep(730.,1024.,P.z));
 float flux=exp(-engine*.044)*tail*(.62+boost*2.37)+plume*(1.2+boost*3.5);
 col+=flux*vec3(.035,.68,1.3)*(base+.23);
 float wave=abs((P.z+700.)/798.-time+68.06);
 col+=vec3(.13,.86,1.7)*exp(-wave*10.)*(.23+base);
 float strip=exp(-abs(P.y-7.)*.21)*(1.-smoothstep(-139.,-103.,P.z));
 col+=strip*vec3(.015,.19,.32)*(base+.1);
 }
 }else{
 col=base*(amb*.37+vec3(.05,.052,.065));
 if(room==1.){
 col+=base*max(0.,-n.z)*vec3(.45,.56,.81);
 float pool=exp(-length(P.xz-vec2(0.,-4.))*.069);
 col+=vec3(.024,.21,.43)*pool*max(n.y,0.)*(.47+.31*cos(time*2.3+length(P.xz)*.41));
 }
 if(room==2.){
 float a=length(P.xz); float f=(.72+.24*sin(time*2.-P.y*.037))*pow(36./max(a,34.),1.8);
 col+=vec3(.035,.77,1.28)*f*(base+.14)*((.62+.23*sin(time*3.-.09*P.y))*(.55+max(0.,dot(n,normalize(-vec3(P.x,0.,P.z))))));
 }
 if(room==3.){
 float inLight=smoothstep(12.,159.,P.x);
 float outLight=1.-smoothstep(-243.,-158.,P.x);
 col+=base*vec3(.77,.9,1.16)*(inLight*(.38+max(.0,n.x))+outLight*(.25+max(.0,-n.x)));
 }
 }
 for(int i=0;i<16;i++){
  vec3 delta=lamp[i].xyz-P;float r=lamp[i].w;float d2=dot(delta,delta);
  if(d2<r*r){
  float a=1.-sqrt(d2)/r;
  vec3 l=normalize(delta);float nd=max(dot(n,l),0.);
  col+=tint[i]*a*a*((.22+nd)*(base+.073)+(.12+metal)*pow(max(0.,dot(normalize(l+v),n)),24.));
  }
 }
 col*=1.+grain*.132*max(0.,1.-dist/190.)-.075*joint;
 col+=bevel*(.008+sqrt(col)*.123)*(.45+metal);
 if(C.a<0.){
 float u=time+C.a;
 float span=C.a< -63.? 2.59:C.a< -52.? 2.8:2.98;
 float heat=smoothstep(0.,.29,u)*(1.-smoothstep(span*.47,span,u));
 float front=exp(-abs(u-.255)*5.6);
 col+=vec3(3.,.45,.022)*heat*(.8+.2*sin(time*12.+P.x)+.26*bevel);
 col+=vec3(1.12,.54,.14)*front+.3*vec3(1.,.19,.01)*smoothstep(.15,.6,u)*(1.-smoothstep(span,span+.72,u));
 }
 if(C.a>100.){float u=time-(C.a-100.);col=col*.17+base*4.*(1.-smoothstep(.21,2.17,u));}
 else if(C.a>19.5){float u=time-45.86-.18*(29.-C.a);float flux=smoothstep(0.,.3,u)*(1.-smoothstep(51.,52.8,time));col=base*(.075+flux*5.8);}
 else if(C.a>0.){
 col=base*C.a*(.94+.06*sin(time*4.+.07*P.z+.13*P.y));
 if(room==0.&&P.z>466.&&P.z<540.&&abs(P.x)<235.&&abs(P.y)<52.){
 float ramp=smoothstep(73.72,75.04,time)*(1.-smoothstep(79.,84.,time));
 col*=.66+.92*ramp;
 }
 }
 float haze=exterior?smoothstep(370.,5400.,dist)*.77:1.-exp(-.0021*dist);
 col=mix(col,exterior?vec3(.048,.075,.15):vec3(.008,.034,.068),haze);
 if(!exterior)col*=room==1.? .43:room==2.? .52:room==4.? .49:.69;
 if(room==2.&&C.a>0.){
 float r=length(P.xz);
 float rise=.5+.5*cos(.20*abs(P.y)+time*4.);
 col*=mix(.72+1.35*rise,1.,smoothstep(18.,34.,r));
 col*=1.-.33*smoothstep(68.,106.,r);
 }
 gl_FragColor=vec4(col,1.);
}`
const surface=shader(vs,fs,U)
const cube=new T.BoxGeometry()
export const white=0xe3e6e1,ice=0xb4c4d4,steel=0x75869f,black=0x131e33,ink=0x26354f,blue=0x405574,red=0xe4421e,gold=0xff962c,
cyan=[0x42eeff,3.6],hot=[0xafffff,6],warm=[0xff932f,4],ruby=[0xff3915,3],violet=[0x8d84ff,3]
export function build(parent,fn,x=0,y=0,z=0){
 let a=[],c=[]
 function b(x,y,z,w,h,d,color=white){
 w=round(w);h=round(h);d=round(d);if(min(w,h,d)<1)return
 a.push(w,0,0,0,0,h,0,0,0,0,d,0,round(x-w/2)+w/2,round(y-h/2)+h/2,round(z-d/2)+d/2,1)
 let k=color[0]??color;c.push((k>>16)/255,((k>>8)&255)/255,(k&255)/255,color[1]||0)
 }
 fn(b)
 let g=new T.InstancedBufferGeometry()
 g.index=cube.index;g.attributes={...cube.attributes};g.setAttribute('paint',new T.InstancedBufferAttribute(new Float32Array(c),4))
 let obj=new T.InstancedMesh(g,surface,c.length/4);obj.instanceMatrix.array.set(a);obj.position.set(x,y,z);parent.add(obj);return obj
}
export function clone(parent,o,x,y,z){let k=o.clone();parent.add(k);k.position.set(x,y,z);return k}
export const add={transparent:true,depthWrite:false,blending:T.AdditiveBlending}
const depthMat=new T.MeshBasicMaterial()
const screen=new T.Scene,screenCam=new T.Camera,plane=new T.Mesh(new T.PlaneGeometry(2,2));plane.frustumCulled=false;screen.add(plane)
export function pass(m,rt){plane.material=m;renderer.setRenderTarget(rt);renderer.render(screen,screenCam)}
const rt=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
const frame=rt();frame.depthBuffer=true;frame.depthTexture=new T.DepthTexture(1,1);let filtered=rt()
const br=Array.from({length:5},rt),tmp=br.map(rt)
const ao=shader(quadVS,`
varying vec2 v;
uniform sampler2D colorTex,Z;
uniform vec2 stepUV;
float readZ(vec2 p){return .7/(1.-texture2D(Z,p).x*.99996111);}
void main(){
 vec3 col=texture2D(colorTex,v).rgb;
 float z=readZ(v);
 if(z<4800.){
  float occ=0.;float size=clamp(5./z,.003,.06);
  vec2 dir=vec2(.8,.6);
  for(int i=0;i<10;i++){
   vec2 dx=dir*vec2(.5625,1.)*size*(float(i)+1.)*.1;
   float rad=length(dx)*z;
   float a=z-readZ(v+dx),b=z-readZ(v-dx);
   vec2 h=vec2(a,b)/rad;
   vec2 oc=h*inversesqrt(1.+h*h)*(1.-smoothstep(2.,6.,abs(h)));
   occ+=max(.0,oc.x+oc.y-.08);
   dir=mat2(-.737,.676,-.676,-.737)*dir;
  }
  col*=exp(-occ*.105);
 }

 gl_FragColor=vec4(col,1.);
}`,{colorTex:uniform(frame.texture),Z:uniform(frame.depthTexture),stepUV:uniform(null)})
const blur=shader(quadVS,`
varying vec2 v;uniform vec2 dx;uniform sampler2D tex;uniform float first;
void main(){
 vec3 c=texture2D(tex,v).rgb*.227;
 c+=(texture2D(tex,v+dx*1.385).rgb+texture2D(tex,v-dx*1.385).rgb)*.316;
 c+=(texture2D(tex,v+dx*3.23).rgb+texture2D(tex,v-dx*3.23).rgb)*.0705;
 if(first>0.)c*=smoothstep(.34,1.55,max(c.r,max(c.g,c.b)));
 gl_FragColor=vec4(min(c,vec3(10.)),1.);
}`,{tex:uniform(null),dx:uniform(new T.Vector2),first:uniform(0)})
const final=shader(quadVS,`
varying vec2 v;
uniform sampler2D tex,b0,b1,b2,b3,b4;
uniform vec2 px;
vec3 sampleC(vec2 p){return texture2D(tex,p).rgb;}
float luma(vec3 c){return dot(c,vec3(.26,.62,.12));}
void main(){
 vec3 a=sampleC(v);
 float x=luma(sampleC(v+px*vec2(1.,0.))),y=luma(sampleC(v+px*vec2(0.,1.))),z=luma(sampleC(v-px*vec2(1.,0.))),w=luma(sampleC(v-px*vec2(0.,1.)));
 vec2 dir=vec2(w-y,x-z);
 float contrast=max(abs(x-z),abs(y-w));
 if(contrast>.045){
 vec2 d=clamp(dir/(min(abs(dir.x),abs(dir.y))+.05*(x+y+z+w)+.006),-3.,3.)*px;
 a=mix(a,(sampleC(v+d*.32)+sampleC(v-d*.32))*.5,.54);
 }
 vec3 c=a+texture2D(b0,v).rgb*.061+texture2D(b1,v).rgb*.089+texture2D(b2,v).rgb*.105+texture2D(b3,v).rgb*.129+texture2D(b4,v).rgb*.16;
 vec2 p=v-.5;c*= .79-.64*dot(p,p);
 c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
 c=pow(clamp(c,.0,1.),vec3(.47));
 c+=.014*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5);
 gl_FragColor=vec4(c,1.);
}`,{px:uniform(new T.Vector2),tex:uniform(filtered.texture),...Object.fromEntries(br.map((b,i)=>['b'+i,uniform(b.texture)]))})
export function resize(){
 let w=innerWidth,h=innerHeight
 renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()
 let ss=min(1.48,max(1,2304/w));w=round(w*ss);h=round(h*ss)
 frame.setSize(w,h);filtered.setSize(w,h)
 br.forEach((b,i)=>{let d=2**(1+i);b.setSize(max(1,w>>i+1),max(1,h>>i+1));tmp[i].setSize(b.width,b.height)})
 final.uniforms.px.value.set(1/w,1/h)
}
resize()
export function draw(){
 if(!U.room.value){
 scene.overrideMaterial=depthMat;renderer.setRenderTarget(sm);renderer.render(scene,sc);scene.overrideMaterial=null
 }
 renderer.setRenderTarget(frame);renderer.render(scene,camera)
 pass(ao,filtered)
 br.forEach((b,i)=>{
 let u=blur.uniforms;u.first.value=i?0:1;u.tex.value=i?br[i-1].texture:filtered.texture;u.dx.value.set(1/b.width,0);pass(blur,tmp[i])
 u.first.value=0;u.tex.value=tmp[i].texture;u.dx.value.set(0,1/b.height);pass(blur,b)
 });pass(final,null)
}
camera.layers.enable(1)
export function fx(parent,g,m,x=0,y=0,z=0){let o=new T.Mesh(g,m);o.layers.set(1);o.position.set(x,y,z);parent.add(o);return o}
