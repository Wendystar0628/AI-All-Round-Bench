// 后期：环境遮蔽、细描边、泛光、景深、水彩调色
import { COMMON } from './glsl.js';
export const aoFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uZ,uNrm; uniform vec4 uProj; uniform mat4 uV; 
vec3 octD(vec2 e){e=e*2.-1.;vec3 n=vec3(e,1.-abs(e.x)-abs(e.y));if(n.z<0.)n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);return normalize(n);}
vec3 pos(vec2 uv,float z){return vec3((uv*2.-1.)*uProj.xy*z,-z);}
void main(){ float z=texture(uZ,vUv).r; if(z>400.){o=vec4(1.,z,0.,1.);return;} vec3 n=normalize(mat3(uV)*octD(texture(uNrm,vUv).xy)); vec3 p=pos(vUv,z); float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283; float oc=0.,ws=0.;
  for(int s=0;s<2;s++){ float R=s==0?.22:1.15; float pr=R/(z*uProj.y*2.); pr=min(pr,.16); for(int i=0;i<9;i++){ float a=float(i)*2.399+rot,r=sqrt((float(i)+.6)/9.)*pr; vec2 u=vUv+vec2(cos(a)*uProj.y/uProj.x,sin(a))*r; float zz=texture(uZ,u).r; vec3 q=pos(u,zz)-p; float d=length(q); float k=max(0.,dot(n,q/max(d,1e-4))-.14)*(1.-smoothstep(R*.55,R*1.5,d)); oc+=k; ws+=1.; } }
  o=vec4(1.-sat_(oc/ws*2.5),z,0.,1.); }`.replace('sat_(', 'min(1.,').replace('void main', 'void main');
export const aoBlurFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uD; void main(){ vec4 c=texture(uT,vUv); float s=c.r,w=1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec4 q=texture(uT,vUv+uD*float(i)); float k=exp(-abs(q.g-c.g)/(c.g*.02+.01))*(1.-abs(float(i))*.18); s+=q.r*k; w+=k; } o=vec4(s/w,c.g,0.,1.); }`;

export const edgeFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uCol,uNrm,uZ,uAO; uniform vec2 uTx; uniform float uLine,uDark; 
vec3 octD(vec2 e){e=e*2.-1.;vec3 n=vec3(e,1.-abs(e.x)-abs(e.y));if(n.z<0.)n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);return normalize(n);}
void main(){ vec3 c=texture(uCol,vUv).rgb; vec4 g=texture(uNrm,vUv); float z=texture(uZ,vUv).r; float ao=texture(uAO,vUv).r; 
  if(z<400.){ float k=1.-smoothstep(.35,.95,ao); c*=mix(vec3(1.),vec3(.60,.765,.805),k*.78); }
  float wl=mix(1.25,.62,smoothstep(9.,75.,z))*uLine; vec2 t=uTx*wl; float e=0.; vec3 n0=octD(g.xy); float zmin=z; float am=g.a;
  for(int i=0;i<8;i++){ float a=float(i)*.785398; vec2 u=vUv+vec2(cos(a),sin(a))*t; vec4 q=texture(uNrm,u); float zz=texture(uZ,u).r; float fg=zz<z?q.a:g.a; float dz=abs(zz-z)/max(min(zz,z),.01);
    float el=0.; float idd=step(.5/255.,abs(q.b-g.b)); 
    float slope=1.-abs(dot(n0,octD(q.xy)));
    el=max(el,idd*smoothstep(.0012,.004,dz)*smoothstep(.2,.5,max(fg,.0)));
    el=max(el,idd*.62*min(q.a,g.a)); 
    el=max(el,smoothstep(.035,.075,dz)*fg*1.4);
    el=max(el,smoothstep(.16,.42,slope)*min(q.a,g.a)*.72*step(.46,min(q.a,g.a)));
    zmin=min(zmin,zz); e+=el; }
  e=clamp(e/3.6,0.,1.); e*=mix(1.,.62,smoothstep(20.,85.,zmin)); e*=1.-smoothstep(200.,300.,zmin);
  float L=dot(c,vec3(.3,.55,.15)); vec3 lc=mix(vec3(.17,.27,.32),c*vec3(.38,.50,.55),.45); c=mix(c,lc,e*.80); o=vec4(c,1.); }`;

export const downFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uT; uniform vec2 uTx; uniform float uTh; void main(){ vec3 s=vec3(0.); for(int j=-1;j<=1;j+=2)for(int i=-1;i<=1;i+=2){ vec3 c=min(texture(uT,vUv+vec2(i,j)*uTx).rgb,vec3(2.)); if(uTh>0.){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(uTh,uTh+.22,m); } s+=c; } o=vec4(s*.25,1.); }`;
export const upFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uT,uB; uniform vec2 uTx; void main(){ vec3 s=texture(uT,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i<2?1.:-1.,i%2==0?1.:-1.); s+=texture(uT,vUv+d*uTx).rgb*2.; s+=texture(uT,vUv+(i<2?vec2(d.x,0.)*(i==0?1.:-1.):vec2(0.,d.y))*uTx*1.6).rgb; } o=vec4(s/16.+texture(uB,vUv).rgb,1.); }`;

export const finalFS = /* glsl */`
${COMMON}
in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D uT,uBl,uZ; uniform vec2 uOut,uInT; uniform vec3 uDof; // 焦距, 强度, -
vec3 tap(vec2 u){ return texture(uT,u).rgb; }
void main(){ vec2 px=1./uOut; vec3 c=vec3(0.);
  // 超采样 → 输出
  c+=tap(vUv+px*vec2(-.25,-.25))+tap(vUv+px*vec2(.25,-.25))+tap(vUv+px*vec2(-.25,.25))+tap(vUv+px*vec2(.25,.25)); c*=.25;
  if(uDof.y>0.){ float z=texture(uZ,vUv).r; float coc=clamp(abs(z-uDof.x)/max(z,.01)*uDof.y-.06,0.,1.); 
    float R=.0125*uOut.y; vec3 s=c; float w=1.; for(int i=0;i<44;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+.5)/44.); vec2 u=vUv+vec2(cos(a),sin(a))*r*R*px; float zz=texture(uZ,u).r; float cc=clamp(abs(zz-uDof.x)/max(zz,.01)*uDof.y-.06,0.,1.); float k=zz>z+.02*z?coc:cc; k=smoothstep(r-.12,r+.04,k); vec3 q=min(tap(u),vec3(1.6)); s+=q*k*(1.+smoothstep(.95,1.2,max(q.r,q.g))*1.5); w+=k*(1.+smoothstep(.95,1.2,max(q.r,q.g))*1.5); } c=s/w; }
  vec3 b=texture(uBl,vUv).rgb; c+=b*vec3(.30,.285,.24);
  // 高调水彩：抬黑、暖光自左上漫入、轻微增饱和
  float L=dot(c,vec3(.3,.55,.15)); c=mix(vec3(L),c,1.13); 
  c=c*.955+vec3(.030,.043,.046); 
  float lk=smoothstep(1.25,.0,length((vUv-vec2(.02,1.02))*vec2(uOut.x/uOut.y*.62,1.))); c=1.-(1.-min(c,vec3(1.)))*(1.-lk*vec3(.115,.095,.045)*(1.-uDark)); 
  c=mix(c,c*c*(3.-2.*c),.16);
  vec2 q=vUv*uOut/uOut.y; float pn=texture(uNoise,q*1.9).b*.6+texture(uNoise,q*4.3).b*.4; c+=(pn-.5)*.022*smoothstep(1.,.6,L); float wash=texture(uNoise,q*.33+.2).r-.5; c+=wash*.022;
  float vg=length((vUv-.5)*vec2(1.05,1.)); c=mix(c,c*vec3(.965,.985,.99),smoothstep(.45,.85,vg)*.8);
  o=vec4(clamp(c,0.,1.),1.); }`;

export const noiseFS = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 o;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p,float P,float s){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 a=mod(i,P)+s,b=mod(i+vec2(1,0),P)+s,c=mod(i+vec2(0,1),P)+s,d=mod(i+1.,P)+s; return mix(mix(h(a),h(b),f.x),mix(h(c),h(d),f.x),f.y); }
float fbm(vec2 u,float P,int o_,float s){ float a=.5,r=0.,n=0.; for(int i=0;i<o_;i++){ r+=a*vn(u*P,P,s+float(i)*37.); n+=a; a*=.5; P*=2.; } return r/n; }
float wr(vec2 u,float P){ vec2 p=u*P,i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 r=g+h2(mod(i+g,P)+11.)*.86+.07-f; float d=length(r); if(d<a){b=a;a=d;} else b=min(b,d); } return b-a; }
void main(){ float r=(fbm(vUv,5.,7,3.)-.5)*1.55+.5; float g=1.-smoothstep(0.,.30,wr(vUv,9.)); float b=(fbm(vUv,96.,3,91.)-.5)*1.3+.5; float a=(fbm(vUv,11.,6,53.)-.5)*1.55+.5; o=vec4(r,g,b,a); }`;
