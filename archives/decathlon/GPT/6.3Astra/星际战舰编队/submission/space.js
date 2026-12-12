import {T,V,sides,PI,sin,cos,pow,max,min,abs,sqrt,floor,round,clamp,mix,smooth,rand,scene,camera,group,uniform,shader,quadVS,U,build,clone,white,ice,steel,black,ink,blue,red,gold,cyan,hot,warm,ruby,violet,add,fx,pass,light,resetLights,draw,resize} from './engine.js'

let skyTex=new T.WebGLRenderTarget(4096,2048,{type:T.HalfFloatType})
const clouds=shader(quadVS,`
varying vec2 v;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){
vec3 a=floor(p),w=fract(p);w=w*w*(3.-2.*w);
vec3 o=vec3(1,0,0);
return mix(mix(mix(hash(a),hash(a+o),w.x),mix(hash(a+o.yxz),hash(a+o.yxz+o),w.x),w.y),
 mix(mix(hash(a+o.zyx),hash(a+o.zyx+o),w.x),mix(hash(a+o.zyx+o.yxz),hash(a+1.),w.x),w.y),w.z);}
float fb(vec3 p){
float a=0.,k=.5;
for(int i=0;i<9;i++){a+=k*noise(p);p=p.yzx*2.12+11.44;k*=.52;}return a;}
void main(){
 vec2 uv=(v-.5)*vec2(6.283185,3.14159265);
 vec3 d=vec3(cos(uv.x)*cos(uv.y),sin(uv.y),sin(uv.x)*cos(uv.y));
 vec3 p=d*3.3;
 float n=fb(p+fb(p*1.3)*1.6);
 float m=fb(p*3.4-n*2.);
 float lat=abs(dot(d,normalize(vec3(.32,1.,.27)))-(n-.5)*.63);
 float density=exp(-3.7*lat)*pow(n,3.)*2.;
 vec3 col=mix(vec3(.001,.002,.009),vec3(.012,.024,.065),n);
 col+=mix(vec3(.055,.24,.42),vec3(.34,.12,.23),smoothstep(.33,.67,fb(p*.66)))*density*(.14+m*1.9);
 col+=vec3(.155,.21,.31)*pow(1.-lat*.53,11.)*smoothstep(.51,.73,m);
 col*=1.-.82*smoothstep(.44,.7,fb(p*5.+n*3.))*exp(-lat*5.);
 vec3 axis=normalize(vec3(-.36,-.61,-.73));float radius=.58;
 float a=dot(axis,d),h=length(d-axis*a)/radius;
 if(a>0.){
 vec3 light=normalize(vec3(.73,.69,-.26));
 vec3 atmo=vec3(.12,.51,1.);
 if(h<1.){
 vec3 N=(d-axis*a)/radius-axis*sqrt(1.-h*h);
 float l=max(dot(light,N),0.);
 float f=fb(N*vec3(6.,26.,6.)+fb(N*7.)*3.);
 col=vec3(.004,.009,.023)+vec3(.14,.29,.5)*l*(.14+f*f)+vec3(.66,.68,.71)*l*pow(f,5.);
 col+=atmo*(.06+.94*l)*(.5*pow(h,15.)+1.4*pow(h,110.));
 }
 else col+=atmo*(.06+.94*max(dot(light,(d-axis*a)/radius),0.))*(exp((1.-h)*92.)+.19*exp((1.-h)*13.));
 }
 gl_FragColor=vec4(col,1.);
}`)
pass(clouds,skyTex)
const dome=fx(scene,new T.SphereGeometry(14000,64,36),shader(`
varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,`
varying vec3 d;uniform sampler2D sky;uniform vec3 sun;
void main(){vec3 v=normalize(d);
vec2 p=vec2(atan(v.z,v.x)/6.283185,asin(v.y)/3.14159265)+.5;
vec3 col=texture2D(sky,p).rgb;float l=length(v-sun);
col+=vec3(1.,.73,.45)*(.019/(.008+l*l)+smoothstep(.056,.052,l)*5.);
gl_FragColor=vec4(col*.38,1.);}`,{sky:uniform(skyTex.texture),sun:U.sun},{side:T.BackSide,depthWrite:false}))
dome.frustumCulled=false;dome.renderOrder=-100
function dust(isStar,N){
 let g=new T.BufferGeometry(),a=[],c=[]
 for(let i=0;i<N;i++){
 let v=V((rand()-.5)*3200,(rand()-.5)*1900,(rand()-.5)*3800)
 if(isStar){v=V().setFromSphericalCoords(12000,Math.acos(rand()*2-1),rand()*PI*2)
 if(v.dot(V(-.36,-.61,-.73).normalize())>9750)continue}
 a.push(...v);c.push(rand(),rand(),rand())
 }
 g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.setAttribute('rnd',new T.Float32BufferAttribute(c,3))
 let mat=shader(`
 attribute vec3 rnd;
 varying vec3 C;
 uniform float travel,screenH,boost;uniform vec4 lamp[16];uniform vec3 tint[16];
 void main(){
 vec3 p=position;float b=pow(rnd.z,7.);
 C=mix(vec3(.32,.67,1.),vec3(1.,.78,.56),rnd.x);
 `+(isStar?`
 p+=cameraPosition;C*=.24+3.*b;
 gl_PointSize=max(1.2,(1.+2.7*b)*screenH/800.);`:`
 p.z=mod(p.z+travel+1900.,3800.)-1900.;
 float d=length(cameraPosition-p);
 gl_PointSize=clamp(screenH*(.35+rnd.y)/d,1.,9.);
 vec2 tail=vec2(abs(p.x),p.y);
 float plume=min(length(tail),min(length(tail-vec2(69.,0.)),length(tail-vec2(199.,5.))));
 float scatter=(1.-smoothstep(.0,115.,plume))*smoothstep(482.,537.,p.z)*(1.-smoothstep(623.,888.+250.*boost,p.z));
 C+=vec3(.11,1.23,1.77)*scatter*(2.+boost*6.);
 for(int i=0;i<16;i++){
 float r=lamp[i].w;
 if(r>0.)C+=tint[i]*(1.-smoothstep(.0,r*1.6,distance(lamp[i].xyz,p)));
 }
 C*=(1.-smoothstep(400.,1900.,d))*(.18+1.5*b)*smoothstep(6.,80.,d);`)+`
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`,`varying vec3 C; void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(C*exp(-d*d*14.),1.);}`,{lamp:U.lamp,tint:U.tint,boost:U.boost,screenH:uniform(innerHeight),travel:uniform(0)},add)
 let o=new T.Points(g,mat);o.layers.set(1);o.frustumCulled=false;scene.add(o);return o
}
let stars=dust(true,16500),motes=dust(false,4500)
export function space(t,travel){motes.visible=!U.room.value;motes.material.uniforms.travel.value=travel;stars.material.uniforms.screenH.value=motes.material.uniforms.screenH.value=innerHeight}
export const aqua=[.06,.86,1.6],fire=[1.95,.42,.044],plasma=[.58,.21,1.85]
let sheet=new T.PlaneGeometry(2,2)
export function glow(parent,p,r,col=aqua,k=1,flare=0){
 let m=shader(`varying vec2 v;varying float fade;void main(){v=position.xy;vec4 a=modelViewMatrix*vec4(0.,0.,0.,1.);float r=length(modelMatrix[0].xyz);fade=smoothstep(.16,1.33,-a.z/max(1.,r));a.xy+=v*vec2(r,length(modelMatrix[1].xyz));gl_Position=projectionMatrix*a;}`,`
 varying vec2 v;varying float fade;uniform vec3 col;uniform float strength,flare;void main(){
 float d=length(v);float f=exp(-d*5.)*(1.-smoothstep(.5,1.,d))+.48*exp(-d*d*140.);
 f+=flare*(exp(-abs(v.y)*120.)*exp(-abs(v.x)*4.)+.28*exp(-abs(v.y)*32.-abs(v.x)*3.))*(1.-abs(v.x));
 gl_FragColor=vec4(fade*strength*col*f,1.);}`,{col:uniform(V(...col)),strength:uniform(k),flare:uniform(flare)},add)
 let o=fx(parent,sheet,m,...p);o.scale.setScalar(r);o.k=m.uniforms.strength;return o
}
export function ray(parent,col=aqua,type=0){
 let m=shader(`
 varying vec2 v;
 uniform vec3 A,B;uniform float width;
 void main(){
 v=vec2(position.x,uv.y);
 vec3 axis=normalize(B-A);
 vec3 eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
 vec3 r=normalize(cross(axis,eye-A));
 vec3 p=mix(A,B,v.y)+r*position.x*width;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
 }`,`
 varying vec2 v;
 uniform vec3 col;uniform float strength,time;
 void main(){
 float x=abs(v.x),t=v.y;
 float f=1.;vec3 color;
 `+(type===5?`
 float s=x/(1.-.88*t);
 f=pow(1.-t,1.76);
 float braid=sin(x*34.-t*19.+time*3.4+sin(time*1.7+t*10.));
 float pulse=1.+.10*sin(t*39.-time*15.+v.x*8.)+.08*braid;
 float rim=(x-(.55-.28*t+.053*braid))*(35.+t*23.);
 color=col*(exp(-x*3.8)*.88+exp(-5.*s*s)*2.13*pulse+.28*exp(-rim*rim)*t);
 color+=vec3(.61,.92,1.)*exp(-s*s*15.)*3.4*f;
 float thread=x-.70*(1.-t*.64)+.028*sin(time*3.+t*17.+v.x*5.);
 color+=vec3(.07,.71,1.32)*(.63+.29*cos(time*1.6+t*4.))*exp(-abs(thread)*104.);
 `:type===1?`
 float s=x/(1.-t*.82);
 f=pow(1.-t,1.5);
 float rings=.87+.13*sin(33.*t-time*11.+cos(16.*x))+.05*sin(91.*x-28.*t+time*3.);
 color=(col*(exp(-x*4.)*.94+2.*exp(-5.*s*s)*rings)+vec3(.52,.9,1.)*exp(-s*s*14.)*4.*f);
 `:type===2?`
 float s=x*(1.+.085*sin(27.*t-time*18.));
 color=col*(.55*exp(-s*3.)+2.*exp(-s*s*14.)+exp(-s*s*5.)*.24*sin(t*126.-time*36.+s*32.))+vec3(3.)*(1.-smoothstep(.09,.17,s));
 `:type===3?`
 float head=length(vec2(x*1.65,(t-.80)*5.3));
 float tail=x/(.22+.73*t);
 f=smoothstep(0.,.35,t)*(1.-smoothstep(.86,1.,t));
 color=col*(exp(-tail*4.)*.68+2.*exp(-tail*tail*13.)*t+1.2*exp(-head*head*4.));
 color+=vec3(.75,.86,1.)*(exp(-head*head*10.)*3.4+exp(-tail*tail*54.)*t);
 `:type===4?`
 color=col*(1.35*exp(-x*4.)+1.1*exp(-x*x*15.))+vec3(.9,.65,.42)*exp(-x*x*48.);
 color+=vec3(.62,.32,.19)*exp(-x*x*4.)*.43;
 `:`
 color=col*(exp(-x*4.)+exp(-x*x*12.))+vec3(.98)*exp(-x*x*48.);
 `)+`
 gl_FragColor=vec4(strength*color*f*(1.-smoothstep(.82,1.,x)),1.);}`,{A:uniform(V()),B:uniform(V()),width:uniform(1),time:U.time,col:uniform(V(...col)),strength:uniform(1)},add)
 let o=fx(parent,sheet,m);o.frustumCulled=false;o.set=(a,b,w,k=1)=>{o.visible=k>.001&&w>0;if(!o.visible)return;let u=m.uniforms;u.A.value.copy(a);u.B.value.copy(b);u.width.value=w;u.strength.value=k};return o
}
export function ring(parent,col){
 let m=shader(`varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,`
 varying vec2 v;uniform vec3 col;uniform float strength;
 void main(){float a=abs(length(v)-.83);gl_FragColor=vec4(col*strength*(exp(-a*31.)+1.4*exp(-a*157.)),1.);}`,{col:uniform(V(...col)),strength:uniform(1)},{...add,side:T.DoubleSide})
 let o=fx(parent,sheet,m);o.k=m.uniforms.strength;return o
}
