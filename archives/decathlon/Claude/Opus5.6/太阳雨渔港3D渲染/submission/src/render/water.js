// 港湾水体：水面 + 剖面。色块化倒影用移动的 Voronoi 碎块取样镜像图，再归并到青绿/深蓝/白几级平涂。
import { COMMON } from './glsl.js';
import { SKYFN } from './sky.js';
export const NTRAIL = 48;
export const WAKE = /* glsl */`
uniform vec4 uTrail[${NTRAIL}]; uniform int uTrailN; // x,z,时间,强度
vec2 wakeAt(vec2 p){ // x: 抬升, y: 能量
  float h=0.,e=0.; for(int i=0;i<uTrailN;i++){ vec4 q=uTrail[i]; float a=uTime-q.z; if(a<0.) continue; float d=length(p-q.xy); float s=d-1.15*a; float w=exp(-s*s*1.6)*exp(-d*.085)*q.w; h+=w*sin(s*3.2); e+=w; } return vec2(h*.035,min(e,1.6)); }
`;
export const waterVS = /* glsl */`
${COMMON}
${WAKE}
in float aSide; out vec3 vW; flat out float vS; out float vZ; out vec4 vP; out vec2 vWk;
void main(){ vec3 p=position; vWk=vec2(0.); if(p.y>-.5){ vWk=wakeAt(p.xz); p.y=waveH(p.xz)+vWk.x; } vW=p; vS=aSide; vec4 v=viewMatrix*vec4(p,1.); vZ=-v.z; vP=projectionMatrix*v; gl_Position=vP; }`;
export const waterFS = /* glsl */`
${COMMON}
${SKYFN}
layout(location=0) out vec4 oCol;
in vec3 vW; flat in float vS; in float vZ; in vec4 vP; in vec2 vWk;
uniform sampler2D uScene,uZ,uMirW,uSdf; uniform mat4 uMirWM; uniform vec3 uCamF; uniform vec4 uBoats[5]; uniform vec4 uBoatS[5]; uniform float uHullW[68];
float hullW(int i,float u){ u=sat(u)*16.; int k=min(int(u),15); return mix(uHullW[i*17+k],uHullW[i*17+k+1],u-float(k)); }
float line(float d,float w){float f=fwidth(d);return 1.-smoothstep(w-f*.5,w+f,abs(d));}
float ripples(vec2 p,float sc,float dens){ float o=0.; p*=sc; for(int l=0;l<3;l++){ vec2 q=p*(1.+float(l)*.37)+float(l)*vec2(3.7,8.1),c=floor(q),f=fract(q)-.5; float h=hash21(c+float(l)*19.); float per=1.7+h*1.6; float t=uTime/per+h*7.; float cyc=floor(t); t=fract(t); vec2 r=hash22(c+cyc*3.1+float(l)*7.)-.5; if(hash21(c+cyc*1.7+3.)>dens) continue; float d=length(f-r*.30); float R=t*.34; float fw=fwidth(d)*1.05+.006; float a=(1.-t)*(1.-smoothstep(.05,.25,fw)); o+=a*(1.-smoothstep(0.,fw,abs(d-R)))+a*.55*(1.-smoothstep(0.,fw,abs(d-R*.52))); } return sat(o); }
// 移动种子的 Voronoi，返回碎块中心
vec3 cells(vec2 p,float t){ vec2 c=floor(p),f=fract(p); float md=9.,m2=9.; vec2 mc=p; float id=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 h=hash22(c+g); vec2 o=.5+.38*sin(t*(.5+.5*h.yx)+6.283*h); vec2 r=g+o-f; float d=dot(r,r); if(d<md){m2=md;md=d;mc=p+r;id=h.x+h.y*7.;} else m2=min(m2,d);} return vec3(mc,id); }
vec3 poster(vec3 c){ float L=dot(c,vec3(.28,.52,.20)); vec3 wh=vec3(.955,.99,.975),lt=vec3(.625,.895,.880),tl=vec3(.335,.715,.730),dp=vec3(.175,.475,.570),dd=vec3(.120,.345,.460);
  vec3 q=L>.80?wh:L>.64?lt:L>.47?tl:L>.31?dp:dd; float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)); float sa=(mx-mn)/max(mx,.01); vec3 ch=floor(c*5.+.5)/5.; float warm=smoothstep(.06,.25,c.r-c.b); return mix(q,ch*.94+.03,.16+.58*warm*smoothstep(.15,.4,sa)); }
void main(){
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(uScene,0)); float sz=texture(uZ,uv).r; if(vZ>sz+.02) discard; if(vS<.5&&max(abs(vW.x),abs(vW.z))>23.7&&texture(uSdf,(vW.xz+24.)/48.).r<.004) discard;
  vec3 V=normalize(vW-uCam); float ct=max(dot(V,uCamF),.05); vec3 d=V; vec2 p=vW.xz; float cv=sunVis(vW); float g=gustAt(p);
  // 射线在水箱内的出口
  vec3 e1=(vec3(-24.,-7.,-24.)-vW)/d,e2=(vec3(24.,0.,24.)-vW)/d; vec3 em=max(e1,e2); float tx=min(em.x,em.z); if(d.y<0.) tx=min(tx,em.y); 
  vec2 off=vec2(0.);
  if(vS<.5){ vec2 a=vec2(texture(uNoise,p*.22+uTime*.021).r,texture(uNoise,p*.20-uTime*.018+.5).a)-.5; off=a*vec2(.030,.021)/(1.+vZ*.06); }
  else { float q=p.x+p.y; off=vec2(texture(uNoise,vec2(q*.07+uTime*.01,vW.y*.12)).r-.5,0.)*.010; }
  if(vS>.5&&(sz-vZ)/ct*(abs(p.x)>23.9?abs(d.x):abs(d.z))<.13) discard; float z2=texture(uZ,uv+off).r; if(z2<vZ+.05) {off=vec2(0.);z2=sz;} vec3 sc=texture(uScene,uv+off).rgb;
  if(vS<.5){ // 隔着水面看：细碎的线条在水里化开，只留色块
    float bl=sat((z2-vZ)*.35)*.0042/(1.+vZ*.045); vec2 as=vec2(1.,float(textureSize(uScene,0).x)/float(textureSize(uScene,0).y))*bl; vec3 s5=sc*1.4; float ws=1.4; for(int i=0;i<8;i++){ float an=float(i)*.7854+.3; vec2 o=vec2(cos(an),sin(an))*as*((i&1)==0?1.:.55); vec2 u2=uv+off+o; float zz=texture(uZ,u2).r; float w=step(vZ+.05,zz); s5+=texture(uScene,u2).rgb*w; ws+=w; } sc=s5/ws; }
  float path=(z2-vZ)/ct; bool out_=path>tx; vec3 col;
  float up=1e5; if(d.y>.001) up=-vW.y/d.y;
  path=min(path,tx);
  vec3 ex=vW+d*path; float depthAvg=clamp(-(vW.y+ex.y)*.5,0.,5.);
  vec3 body=mix(vec3(.545,.855,.835),vec3(.200,.530,.590),1.-exp(-path*.085)); body=mix(body,body*vec3(.72,.86,.90),smoothstep(1.5,5.,depthAvg)*.55);
  vec3 tr=exp(-path*vec3(.205,.058,.060)*(vS<.5?1.05:.80));
  if(out_&&vS<.5){ sc=mix(sc,vec3(.80,.93,.92),.5); }
  if(vS>.5&&up<path+.01&&d.y>.001){ // 从剖面仰看水面下表面
    vec2 q=vW.xz+d.xz*up; float c1=texture(uNoise,q*.10+uTime*.01).r; vec3 un=mix(vec3(.52,.83,.82),vec3(.80,.955,.93),smoothstep(.5,.53,c1)); un=mix(un,vec3(.98,1.,.97),smoothstep(.42,.5,caustic(q,uTime*1.5))*.6*cv); sc=un; path=up; tr=exp(-path*vec3(.205,.058,.060)*.8); body=mix(vec3(.545,.855,.835),vec3(.200,.530,.590),1.-exp(-path*.085)); }
  body*=mix(vec3(.80,.885,.915),vec3(1.02,1.015,1.),cv); sc*=mix(vec3(.90,.94,.95),vec3(1.),cv);
  col=mix(body,sc,tr*vec3(.98,1.,1.));
  if(vS<.5){
    vec3 T=-d; float fr=pow(1.-sat(T.y),2.6);
    float wn=texture(uNoise,p*.055+uTime*vec2(.006,-.004)).r*.55+texture(uNoise,p*.17-uTime*vec2(.010,.007)).a*.45;
    // 水面自身的平涂起伏
    vec3 sky=vec3(.70,.905,.900); col=mix(col,sky,.10+.46*fr); 
    float b1=smoothstep(.535,.547,wn),b2=smoothstep(.452,.442,wn); col=mix(col,col*vec3(.86,.945,.955),b2*.55); col=mix(col,mix(col,vec3(.86,.975,.955),.55),b1*(.40+.3*fr));
    float br=texture(uNoise,p*vec2(.42,.42)+uTime*vec2(.03,.022)).a; col=mix(col,vec3(.93,.995,.975),smoothstep(.615,.63,br+.05*g)*.34*(.6+fr)*(1.-.6*smoothstep(34.,75.,vZ)));
    // 阵风猫爪纹：细碎波纹向岸推进
    if(g>.01){ vec2 q=vec2(dot(p,uGustDir),dot(p,vec2(-uGustDir.y,uGustDir.x))); float r=texture(uNoise,q*vec2(.62,.17)-vec2(uTime*.42,0.)).r*.6+texture(uNoise,q*vec2(1.3,.4)-vec2(uTime*.6,.3)).a*.4; col=mix(col,vec3(.30,.60,.655),smoothstep(.545,.56,r)*g*.55); col=mix(col,vec3(.94,1.,.98),smoothstep(.60,.615,r)*g*mix(.5,.28,smoothstep(20.,70.,vZ))); }
    // 色块化倒影
    vec2 w=(vec2(texture(uNoise,p*.13+uTime*.013).r,texture(uNoise,p*.13-uTime*.011+.37).a)-.5)*1.5; float cs=vZ<40.?1.55:.95; vec2 q=(p+w*.55)*cs; vec3 vc=cells(q,uTime*.85); vec2 pc=p+(vc.xy-q)/cs;
    float r1=fract(vc.z*5.31),r2=fract(vc.z*9.17); vec2 vd=normalize(d.xz); float far=smoothstep(4.,60.,vZ);
    float slow=sin(uTime*(.5+.5*r2)+r1*6.283); vec2 wc=(vec2(texture(uNoise,pc*.13+uTime*.013).r,texture(uNoise,pc*.13-uTime*.011+.37).a)-.5)*1.5; wc=mix(wc,w,mix(.10,.45,far)); // 碎块内部基本同色，才是平涂
    vec2 ps=mix(pc,p,.16)+vd*((r1-.5)*.75+slow*.16+wc.x*.5*(1.+g))+vec2(-vd.y,vd.x)*((r2-.5)*.30+wc.y*.28);
    vec4 mc=uMirWM*vec4(ps.x,0.,ps.y,1.); vec4 m=textureLod(uMirW,mc.xy/mc.w*.5+.5,mix(2.6,.8,smoothstep(4.,30.,vZ)));
    vec4 mc2=uMirWM*vec4(p.x+vd.x*w.x*.55,0.,p.y+vd.y*w.x*.55,1.); vec4 mm=textureLod(uMirW,mc2.xy/mc2.w*.5+.5,mix(4.4,2.2,smoothstep(3.,26.,vZ)));
    float a=smoothstep(.42,.55,m.a); vec3 rc=poster(m.rgb/max(m.a,.05)); float hole=step(r2,.12+.10*g); a*=1.-hole*.85; 
    float aa=smoothstep(.4,.6,mm.a); vec3 rs=poster(mm.rgb/max(mm.a,.05)); col=mix(col,mix(rs,col,.42),aa*(.42+.30*fr)); 
    col=mix(col,rc*mix(vec3(.93,.96,.97),vec3(1.),cv),a*(.62+.26*fr));
    // 云白天光碎片
    float sk=step(.86,r1)*step(m.a,.3); col=mix(col,vec3(.90,.985,.965),sk*(.22+.28*fr));
    // 船身接触线
    for(int i=0;i<4;i++){ vec4 b=uBoats[i]; vec4 s=uBoatS[i]; vec2 r=p-b.xy; if(s.x<.1||dot(r,r)>(s.x+2.)*(s.x+2.)) continue; vec2 l=vec2(dot(r,b.zw),dot(r,vec2(-b.w,b.z))); float hw=hullW(i,l.x/s.x*.5+.5); vec2 ex=vec2(max(abs(l.x)-s.x,0.),max(abs(l.y)-hw,0.)); float dd=length(ex);
      float n=texture(uNoise,p*.55+uTime*vec2(.022,.017)).r*.6+texture(uNoise,p*1.7-uTime*.03).a*.4; float w=.015+.11*smoothstep(.44,.62,n)+s.w*(.10+.55*smoothstep(-.2,1.,l.x/s.x)*exp(-abs(l.x/s.x-.72)*2.))*smoothstep(.36,.58,n);
      float fo=1.-smoothstep(w,w+.02+fwidth(dd)*.7,dd); col=mix(col,col*vec3(.66,.82,.87),smoothstep(.62,.0,dd)*.50); col=mix(col,vec3(.95,.995,.98),fo*smoothstep(.40,.47,n+s.w*.12)*.85); float w2=w+.13+.10*sin(uTime*.8+l.x*1.3); col=mix(col,vec3(.90,.985,.97),(1.-smoothstep(.012,.03+fwidth(dd)*.5,abs(dd-w2)))*smoothstep(.50,.56,n)*.55); }
    // 岸边泡沫
    vec4 S=texture(uSdf,(p+24.)/48.); float sd=S.r*8.; float en=S.g; float fn=texture(uNoise,p*.34+uTime*vec2(.012,.009)).r*.6+texture(uNoise,p*1.1-uTime*.02).a*.4; float wk=vWk.y;
    float br2=.5+.5*sin(uTime*.9+texture(uNoise,p*.04).r*12.); float wd=mix(.07,.62,en)*(.65+.5*br2)+wk*.8; float f=smoothstep(.0,.03,wd*(fn*1.7-.22)-sd*.55); f*=mix(1.,smoothstep(.40,.45,texture(uNoise,p*1.9+uTime*vec2(-.02,.03)).r*.6+texture(uNoise,p*4.3).a*.4),.75*(1.-en)*smoothstep(16.,7.,vZ)); col=mix(col,vec3(.965,1.,.985),f*.9); 
    float l2=sd-(.34+.5*en+.25*br2+wk*.7)-(fn-.5)*.9; float ln=(1.-smoothstep(.02,.045,abs(l2)))*smoothstep(.44,.52,fn); col=mix(col,vec3(.93,.995,.975),ln*(.35+.45*en)); col=mix(col,col*vec3(.78,.90,.93),smoothstep(.9,.0,sd)*.35*(1.-f));
    if(wk>.02){ float ws=smoothstep(.25,.75,wk*(.5+fn)); col=mix(col,vec3(.90,.985,.97),ws*.26); }
    float rp=ripples(p,1.35,.10+.55*uRain); col+=rp*vec3(.15,.13,.12)*(1.-.5*far);
    // 粼光
    vec2 gq=p*1.15+w*.4,gc=floor(gq),gf=fract(gq)-.5; float h=hash21(gc),h2=hash21(gc+31.); float cl=smoothstep(.47,.60,texture(uNoise,p*.035+uTime*.004).r); float tw=pow(max(0.,sin(uTime*(.8+1.3*h2)+h*50.)),16.); vec2 go=gf-(hash22(gc)-.5)*.5; float s=(.16+.24*h)*tw*(cl*.85+.22)*mix(.30,1.,smoothstep(2.,13.,vZ)); float gl=step(abs(go.x)+abs(go.y),s*.62)+step(abs(go.x)*5.+abs(go.y)*.75,s)+step(abs(go.y)*5.+abs(go.x)*.75,s); col=mix(col,vec3(1.22,1.17,.98),sat(gl)*step(.55,h)*cv);
    // 水箱边缘细线
    float eb=min(24.-abs(p.x),24.-abs(p.y)); col=mix(col,vec3(.95,1.,.985),line(eb,.035)*.8);
  } else {
    float wy=waveH(p)+vWk.x; float dy=wy-vW.y; float hq=abs(p.x)>23.9?p.y:p.x;
    float shaft=texture(uNoise,vec2(hq*.045+vW.y*.05+uTime*.003,.21)).r*.6+texture(uNoise,vec2(hq*.13+vW.y*.09-uTime*.004,.71)).a*.4; col+=smoothstep(.50,.62,shaft)*vec3(.085,.105,.075)*exp(-dy*.42)*cv;
    float cs=caustic(vec2(hq,vW.y*1.6),uTime*1.4); col+=smoothstep(.36,.52,cs)*vec3(.09,.10,.08)*exp(-dy*.65)*cv;
    col=mix(col,vec3(.90,.985,.965),line(dy-.05,.035)*.85); col=mix(col,vec3(.42,.73,.74),line(dy-.17-.05*sin(hq*1.3+uTime),.022)*.5); col=mix(col,vec3(.78,.95,.93),smoothstep(.6,.0,dy)*.22);
    float n=texture(uNoise,vec2(hq*.10,vW.y*.35-uTime*.010)).r; col=mix(col,vec3(.72,.92,.90),smoothstep(.60,.615,n)*.12*exp(-dy*.3));
    float cr=24.-max(min(abs(p.x),abs(p.y)),0.); col=mix(col,vec3(.93,1.,.985),line(cr,.045)*.75);
    // 上升的小气泡
    vec2 bq=vec2(hq*1.4,vW.y*1.1-uTime*.20),bc=floor(bq); vec2 bf=fract(bq)-.5-(hash22(bc)-.5)*.6; float bh=hash21(bc+5.); float br=.03+.05*bh; float bd=length(bf*vec2(1.,1.27)); col=mix(col,vec3(.95,1.,.99),step(.90,bh)*smoothstep(1.4,3.6,vZ)*(line(bd-br,.008)*.8+step(length(bf-vec2(-.02,.02)),.013)));
    float fr=pow(1.-abs(dot(V,abs(p.x)>23.9?vec3(1,0,0):vec3(0,0,1))),3.); col=mix(col,vec3(.84,.965,.955),fr*.45);
  }
  oCol=vec4(mood(col)/mix(1.,1.,uDark),1.);
  if(uDark>0.) {}
}`;
