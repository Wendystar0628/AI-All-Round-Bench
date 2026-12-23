// 天空、远海、淡雾、云、彩虹：一张全屏背景，随视角解析求交
import { COMMON, GBUF_OUT } from './glsl.js';
export const skyVS = /* glsl */`
uniform mat4 uInvPV; out vec3 vDir; uniform vec3 uCamP;
void main(){ vec4 a=uInvPV*vec4(position.xy,1.,1.); vDir=a.xyz/a.w-uCamP; gl_Position=vec4(position.xy,.999999,1.); }`;
export const SKYFN = /* glsl */`
uniform float uDip,uFarY;
vec4 nw(vec2 p){return textureLod(uNoise,p,0.);}
float cloudD(vec2 q,float t){ // q.x 为整圈归一化的方位（系数取整数，绕一圈首尾相接），q.y 为仰角斜率
  float n=nw(vec2(q.x*3.+t,.13+q.y*.546)).r*.62+nw(vec2(q.x*11.+t*2.6,.61+q.y*1.764)).a*.38;
  float pf=abs(2.*nw(vec2(q.x*26.+t*4.,q.y*4.4+.3)).a-1.); float pf2=abs(2.*nw(vec2(q.x*61.+t*7.,q.y*10.3+.1)).r-1.); // 一团团鼓起的云头
  n+=(.30-pf)*.085+(.28-pf2)*.030; float prof=smoothstep(.0,.05,q.y)*(1.-smoothstep(.10,.34,q.y)); return n+prof*.17-smoothstep(.12,.42,q.y)*.22+.055*smoothstep(.13,.03,q.y); }
vec3 cloudLayer(vec3 c,vec3 d,float e,float u){
  float t=uTime*.0003; vec2 q=vec2(u,e); float n=cloudD(q,t); float a=smoothstep(.565,.577,n);
  if(a>0.&&e<.45){ float sd=sin(atan(uSun.x,-uSun.z)-u*6.2831853)>0.?1.:-1.; vec2 L=vec2(sd*.0022,.017); float n1=cloudD(q+L,t),n2=cloudD(q+L*2.7,t); // 朝太阳方向还有厚云，就落在阴影里
    float s1=smoothstep(.612,.622,n1),s2=smoothstep(.655,.668,n2)*s1; vec3 cc=vec3(1.,1.003,.985); cc=mix(cc,vec3(.915,.965,.968),s1); cc=mix(cc,vec3(.862,.932,.948),s2*.85); cc=mix(vec3(.945,.978,.972),cc,smoothstep(.565,.60,n)); c=mix(c,cc,a*.90*(1.-smoothstep(.30,.42,e))); }
  // 高处薄云丝
  float s=nw(vec2(u*1.+e*.5,e*.55+.2)+t*3.).r*.6+nw(vec2(u*4.+e*1.4,e*1.7)).a*.4; float st=smoothstep(.53,.545,s)*smoothstep(.12,.3,e)*(1.-smoothstep(.8,1.,e)); float st2=smoothstep(.60,.612,s);
  c=mix(c,vec3(.965,.99,.985),st*(.42+.22*st2)*smoothstep(.12,.3,e));
  return c;
}
vec3 background(vec3 d,vec3 cam,bool full){
  float hl=length(d.xz); float slope=d.y/max(hl,1e-4); float e=(slope+uDip); float az=atan(d.x,-d.z); float uA=az*.15915494,uB=fract(uA); float u=fwidth(uA)<=fwidth(uB)?uA:uB; // 绕回处换一支连续的坐标，避免接缝
  vec3 mist=vec3(.905,.962,.955);
  if(e>0.){
    vec3 c=skyBase(normalize(vec3(d.x,d.y+uDip*hl,d.z)),0.);
    if(full) c=cloudLayer(c,d,e,u);
    // 云隙光：天边几道斜光
    float r=nw(vec2(u*3.-.231*e+uTime*.0006,.37)).r; float r2=nw(vec2(u*11.-.714*e-uTime*.0009,.77)).a; float ray=smoothstep(.50,.72,r*.65+r2*.35)*smoothstep(.0,.05,e)*(1.-smoothstep(.20,.62,e)); c+=ray*vec3(.075,.060,.022)*(1.-uCloud.z*.4)*(1.-uDark);
    // 彩虹：平涂色带
    if(uRainbow>.001){ float x=(mod(az+.50+3.14159,6.28318)-3.14159)/.50,y=(e+.030)/.185; float rr=length(vec2(x,y)); float b=(rr-.80)/.2; if(b>0.&&b<1.){ float q=floor(b*6.)/5.; vec3 rb=q<.1?vec3(.70,.66,.92):q<.3?vec3(.58,.80,.96):q<.5?vec3(.62,.92,.78):q<.7?vec3(.98,.94,.62):q<.9?vec3(1.,.80,.62):vec3(.98,.66,.68); float ed=smoothstep(0.,.05,b)*(1.-smoothstep(.95,1.,b)); c=mix(c,rb,ed*uRainbow*.31*smoothstep(.0,.05,e)); } }
    vec3 hz=vec3(.935,.975,.965); c=mix(hz,c,smoothstep(.0,.045,e));
    return c;
  }
  // 远海
  float D=uFarY/max(-e,1e-4); vec2 p=cam.xz+normalize(d.xz)*D; float r=length(p);
  vec2 sp=vec2(u*6.,log2(max(D,1.))*1.35);
  float n=texture(uNoise,sp+uTime*vec2(.0010,-.0016)).r*.6+texture(uNoise,sp*vec2(3.,2.6)+uTime*vec2(-.0014,-.0024)).a*.4;
  vec3 near=vec3(.60,.835,.835),far=vec3(.735,.905,.905); vec3 s=mix(near,far,smoothstep(90.,520.,D));
  float band=smoothstep(.515,.53,n),band2=smoothstep(.60,.612,n),dk=smoothstep(.43,.42,n);
  float fz=mix(.45,1.,smoothstep(70.,260.,D)); s=mix(s,s+vec3(.075,.045,.04),band*.8*fz); s=mix(s,vec3(.93,.985,.965),band2*.50*fz); s=mix(s,s*vec3(.88,.94,.955),dk*.6*fz);
  if(full){ vec2 g=p*vec2(.09,.22),gc=floor(g),gf=fract(g)-.5; float h=hash21(gc); float tw=pow(max(0.,sin(uTime*(.7+h)+h*40.)),12.); float sz=(.22+.2*h)*tw; float gl=step(abs(gf.x)*.8+abs(gf.y)*2.2,sz)*step(.62,h)*(1.-smoothstep(160.,620.,D)); s=mix(s,vec3(1.08,1.06,.96),gl*.85*(1.-uDark)*(1.-uCloud.z*.6)); }
  float fogN=texture(uNoise,vec2(u*2.+uTime*.0022,e*1.3)).r; 
  vec3 c=mix(s,vec3(.925,.972,.962),smoothstep(260.,1500.,D)*.88);
  float bandFog=smoothstep(.50,.60,texture(uNoise,vec2(u*3.-uTime*.0030,D*.0016)).r)*smoothstep(120.,240.,D)*(1.-smoothstep(600.,1200.,D)); c=mix(c,mist+.02,bandFog*.42);
  float m=smoothstep(58.,140.,r+(fogN-.5)*60.)*smoothstep(48.,120.,D+(fogN-.5)*40.);
  float m2=smoothstep(.0,.02,m-.0)*.0+m; float q=floor(m2*7.+.5)/7.; m2=mix(m2,q,.35);
  // 底座周围的雾白底色
  float dn=smoothstep(0.,1.3,-slope); vec3 ground=mix(vec3(.885,.955,.950),vec3(.795,.905,.910),dn);
  float gy=-8.35; float tt=(gy-cam.y)/min(d.y,-1e-4); if(d.y<0.&&tt>0.){ vec3 gp=cam+d*tt; vec2 bq=abs(gp.xz-vec2(1.6,-1.2))-24.4; float bd=length(max(bq,0.))+min(max(bq.x,bq.y),0.); float ao=exp(-max(bd,0.)*.20); ground*=mix(vec3(1.),vec3(.70,.835,.86),ao*.85); float rg=abs(fract(bd*.115-uTime*.012)-.5); ground+=vec3(.018)*smoothstep(.46,.485,1.-rg-.02)*exp(-bd*.045); }
  return mix(ground,c,m2);
}
`;
export const skyFS = /* glsl */`
${COMMON}
${GBUF_OUT}
in vec3 vDir;
${SKYFN}
void main(){ vec3 d=normalize(vDir); vec3 c=mood(background(d,uCam,true)); oCol=vec4(c,1.); oNrm=vec4(.5,.5,0.,0.); oZ=vec4(5000.,0.,0.,1.); }`;

// 远景物件（长防波堤、远处渔船、岛影）：顶点按同一套“下沉地平线”投影
export const farVS = /* glsl */`
${COMMON}
uniform float uDip,uFarY; in vec4 aCol; out vec3 vN,vC,vP; out float vD2; out float vZ;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vec2 r=w.xz-uCam.xz; float D=length(r); w.y=uCam.y-uFarY-uDip*D+w.y; vP=position; vN=normalize(mat3(modelMatrix)*normal); vC=aCol.rgb; vD2=D; vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v; }`;
export const farFS = /* glsl */`
${COMMON}
${GBUF_OUT}
in vec3 vN,vC,vP; in float vD2; in float vZ; uniform float uHaze;
void main(){ vec3 N=normalize(vN); float l=smoothstep(.0,.1,dot(N,uSun)); vec3 c=vC*mix(vec3(.62,.78,.83),vec3(1.03,1.02,.98),l); float h=sat(uHaze+(1.-uHaze)*smoothstep(200.,900.,vD2)*.6); h=max(h,smoothstep(3.,-.5,vP.y)*.55); c=mix(c,vec3(.90,.962,.958),h); oCol=vec4(mood(c),1.); oNrm=vec4(octE(N),.02,.0); oZ=vec4(vZ,0.,0.,1.); }`;
