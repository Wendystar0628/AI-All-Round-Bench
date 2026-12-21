'use strict';
/* WebGL2 渲染管线：体素着色、阴影、天空、光效、护盾、泛光、合成 */
(function (VS) {
  const M = VS.M;
  const R = VS.R = {};

  let gl, canvas;
  let hdrScale = 1;
  let progs = {};
  let quadVAO, fxVAO, fxBuf, fxData, fxMax = 12000;
  let shadowTex, shadowFBO, shadowSize = 4096;
  let msaaFBO, msaaColor, msaaDepth, sceneFBO, sceneTex, depthRB;
  let bloomChain = [];
  let nebTex, nebFBO;
  let curW = 0, curH = 0;
  const quadIndex = { buf: null, cap: 0 };

  // ---------------- 着色器工具 ----------------
  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error('SHADER ERROR\n' + log + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      throw new Error('shader compile failed: ' + log);
    }
    return s;
  }
  function program(vs, fs, attribs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    if (attribs) attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link failed: ' + gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  // ---------------- 着色器源码 ----------------
  const VOX_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aData;
uniform mat4 uModel, uViewProj, uShadowMat;
out vec3 vWorld; out vec3 vLocal; out vec3 vShadow;
flat out int vMat; flat out int vNrm; out float vAO;
const vec3 NRM[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
void main(){
  vec4 w=uModel*vec4(aPos,1.0);
  vWorld=w.xyz; vLocal=aPos; vMat=int(aData.z+0.5); vNrm=int(aData.x+0.5); vAO=aData.y/3.0;
  vec3 nw=mat3(uModel)*NRM[vNrm];
  vShadow=(uShadowMat*vec4(w.xyz+nw*1.6,1.0)).xyz;
  gl_Position=uViewProj*w;
}`;
  const VOX_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vWorld; in vec3 vLocal; in vec3 vShadow;
flat in int vMat; flat in int vNrm; in float vAO;
uniform vec4 uMatA[64]; uniform vec4 uMatB[64]; uniform vec4 uMatC[64];
uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uCamPos, uFogCol;
uniform float uTime, uFogK, uAmb, uCharge, uEngine, uChamber, uShadowOn, uPre;
uniform vec4 uGlow;
uniform int uNumLights;
uniform vec4 uLightPos[24];
uniform vec3 uLightCol[24];
uniform sampler2DShadow uShadow;
out vec4 oCol;
const vec3 NRM[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
float hash13(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float shadow(){
  vec3 sc=vShadow;
  if(sc.x<0.002||sc.x>0.998||sc.y<0.002||sc.y>0.998||sc.z>1.0||sc.z<0.0) return 1.0;
  float b=0.0006; vec2 tx=vec2(1.0/4096.0)*1.2; float s=0.0;
  s+=texture(uShadow,vec3(sc.xy+tx*vec2(-0.6,-0.6),sc.z-b));
  s+=texture(uShadow,vec3(sc.xy+tx*vec2(0.6,-0.6),sc.z-b));
  s+=texture(uShadow,vec3(sc.xy+tx*vec2(-0.6,0.6),sc.z-b));
  s+=texture(uShadow,vec3(sc.xy+tx*vec2(0.6,0.6),sc.z-b));
  return s*0.25;
}
void main(){
  int m=vMat;
  vec4 mA=uMatA[m], mB=uMatB[m], mC=uMatC[m];
  vec3 N=NRM[vNrm];
  vec3 V=normalize(uCamPos-vWorld);
  vec3 fr=fract(vLocal); vec3 dd=min(fr,1.0-fr);
  float d = vNrm<2 ? min(dd.y,dd.z) : (vNrm<4 ? min(dd.x,dd.z) : min(dd.x,dd.y));
  vec3 fw=fwidth(vLocal);
  float px=max(max(fw.x,fw.y),fw.z);
  float fade=clamp(1.5-px*2.6,0.0,1.0);
  float edge=(1.0-smoothstep(0.0,0.05+px*1.3,d))*fade;
  vec3 cell=floor(vLocal-0.5*NRM[vNrm]*0.02);
  float var=1.0+(hash13(cell)-0.5)*0.085*clamp(1.0-px*1.2,0.0,1.0);
  vec3 base=mA.rgb*var*(1.0-0.20*edge*mC.z);
  float ndl=max(dot(N,uSunDir),0.0);
  float sh=uShadowOn>0.5?shadow():1.0;
  float ao=mix(0.22,1.0,vAO);
  vec3 amb=mix(uGndCol,uSkyCol,N.y*0.5+0.5)*uAmb*mC.y;
  vec3 lit=uSunCol*ndl*sh+amb*ao;
  for(int i=0;i<24;i++){
    if(i>=uNumLights) break;
    vec3 Lv=uLightPos[i].xyz-vWorld; float d2=dot(Lv,Lv); float r=uLightPos[i].w;
    float att=max(0.0,1.0-d2/(r*r)); att*=att;
    float nl=max(dot(N,normalize(Lv)),0.0)*0.8+0.2;
    lit+=uLightCol[i]*att*nl*mix(0.45,1.0,ao);
  }
  vec3 col=base*lit;
  vec3 H=normalize(uSunDir+V);
  float gloss=1.0-mA.w;
  float sp=pow(max(dot(N,H),0.0),mix(6.0,90.0,gloss));
  col+=uSunCol*sp*sh*(0.05+0.75*mC.x)*(1.0+1.6*edge*mC.z)*mix(0.4,1.0,ao);
  float fres=pow(1.0-max(dot(N,V),0.0),4.0);
  col+=uSkyCol*fres*(0.25*mC.x+0.08)*uAmb*ao;
  col+=uSkyCol*edge*mC.z*0.05*uAmb;
  vec3 em=mB.rgb; int ty=int(mB.w+0.5);
  if(ty==1){ em*=0.5+0.5*sin(vLocal.z*0.22-uTime*5.0); }
  else if(ty==2){ float b=0.72+0.28*sin(uTime*1.7); em*=b*(0.65+0.35*sin(vLocal.y*0.11-uTime*3.2)); }
  else if(ty==3){ vec3 c2=floor(vLocal/2.0); float h=hash13(c2); float sc=0.5+0.5*step(0.45,hash13(c2+floor(uTime*0.6))); em*=mix(0.45,1.25,h)*sc; em*=0.85+0.15*sin(vLocal.y*3.14159); }
  else if(ty==4){ em*=uCharge; }
  else if(ty==5){ em*=uEngine; }
  else if(ty==6){ em*=0.82+0.18*sin(uTime*2.0+vLocal.z*0.04); }
  else if(ty==7){ em*=uChamber; }
  else if(ty==8){ em=(mB.rgb+uGlow.rgb*(0.25+1.3*mA.rgb))*uGlow.a; }
  col+=em;
  float dist=length(uCamPos-vWorld);
  float f=1.0-exp(-dist*uFogK);
  col=mix(col,uFogCol,f);
  oCol=vec4(col*uPre,mC.w);
}`;

  const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uModel, uViewProj;
void main(){ gl_Position=uViewProj*uModel*vec4(aPos,1.0); }`;
  const DEPTH_FS = `#version 300 es
precision mediump float;
void main(){}`;

  const FX_VS = `#version 300 es
layout(location=0) in vec2 aC;
layout(location=1) in vec3 iP0;
layout(location=2) in vec3 iP1;
layout(location=3) in vec4 iCol;
layout(location=4) in vec4 iPar;
uniform mat4 uViewProj; uniform vec3 uCamPos, uCamR, uCamU;
out vec2 vUV; out vec4 vCol; out vec4 vPar; out float vLen;
void main(){
  float w=iPar.x, shape=iPar.y;
  vec3 p; vLen=1.0;
  if(shape<0.5){ p=iP0+(uCamR*aC.x+uCamU*aC.y)*w; }
  else if(shape>6.5){
    vec3 ax=iP1-iP0; float len=length(ax); vec3 dir=len>1e-5?ax/len:uCamU;
    vec3 sd=cross(dir,normalize(uCamPos-iP0));
    float sl=length(sd); sd=sl>1e-5?sd/sl:uCamR;
    vec3 up2=cross(sd,dir);
    p=iP0+(sd*aC.x+up2*aC.y)*w;
  }
  else {
    vec3 ax=iP1-iP0; float len=length(ax); vec3 dir=len>1e-5?ax/len:uCamU;
    vec3 mid=mix(iP0,iP1,0.5);
    vec3 side=cross(dir,normalize(uCamPos-mid));
    float sl=length(side); side=sl>1e-5?side/sl:uCamR;
    p=mix(iP0,iP1,aC.y*0.5+0.5)+side*aC.x*w;
    vLen=len;
  }
  vUV=aC; vCol=iCol; vPar=iPar;
  gl_Position=uViewProj*vec4(p,1.0);
}`;
  const FX_FS = `#version 300 es
precision highp float;
in vec2 vUV; in vec4 vCol; in vec4 vPar; in float vLen;
uniform float uTime, uPre;
out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
void main(){
  float shape=vPar.y, seed=vPar.z, ex=vPar.w;
  float u=clamp(vUV.y*0.5+0.5,0.0,1.0), v=clamp(vUV.x,-1.0,1.0);
  float a=0.0;
  if(shape<0.5){
    float r=length(vUV); a=pow(max(0.0,1.0-r),2.0);
    if(ex>0.5) a=pow(a,ex);
  } else if(shape<1.5){ // 尾焰
    float c=1.0-abs(v);
    float n=n2(vec2(v*2.6+seed*17.0,(u*vLen-uTime*ex)*0.055));
    float n2v=n2(vec2(v*6.0-seed*5.0,(u*vLen-uTime*ex*1.6)*0.11));
    float body=pow(c,1.5)*pow(1.0-u,1.25);
    a=body*(0.45+0.8*n)+pow(c,5.0)*exp(-u*5.0)*1.6+body*n2v*0.35;
  } else if(shape<2.5){ // 光束
    float c=1.0-abs(v);
    float core=smoothstep(0.30,0.72,c)*(1.0-ex);
    float glow=pow(c,2.4)*mix(0.42,1.0,ex);
    float n=n2(vec2(v*4.0+seed*9.0,(u*vLen-uTime*620.0)*0.03));
    float pulse=0.82+0.18*sin(uTime*26.0+u*vLen*0.015);
    a=(core*(0.75+0.6*n)*pulse+glow*(0.55+0.7*n))*smoothstep(0.0,0.015,u)*smoothstep(1.0,0.985,u);
  } else if(shape<3.5){ // 弹迹 / 线
    float c=1.0-abs(v);
    a=pow(c,3.0)*smoothstep(0.0,0.2,u)*smoothstep(1.0,0.92,u)*(0.25+0.75*u*u);
  } else if(shape<4.5){ // 环
    float r=length(vUV);
    a=smoothstep(0.14,0.0,abs(r-0.84))*0.9;
  } else if(shape<6.5){ // 垂直于轴向的环
    float r=length(vUV);
    a=smoothstep(0.10,0.0,abs(r-0.88))*0.9+smoothstep(0.5,0.0,abs(r-0.88))*0.15;
  } else { // 烟尘团
    float r=length(vUV);
    float n=n2(vUV*2.2+seed*31.0);
    a=pow(max(0.0,1.0-r),1.4)*(0.35+0.85*n);
  }
  o=vec4(vCol.rgb*a*vCol.a*uPre,1.0);
}`;

  const SHIELD_VS = `#version 300 es
layout(location=0) in vec4 aDirR;
uniform mat4 uModel, uViewProj;
uniform vec3 uCenter; uniform float uHalfLen, uT, uTime;
out vec3 vWorld; out vec3 vLocal; out vec3 vN; out vec2 vE;
void main(){
  vec3 dir=aDirR.xyz; float r=aDirR.w;
  float ax=clamp(dir.z*r/uHalfLen,-1.0,1.0);
  float tt=uT/1.6-(1.0-ax)*0.55;
  float e=smoothstep(0.0,1.0,tt);
  float band=exp(-pow((tt-0.45)/0.22,2.0))*step(0.0,tt)*(1.0-smoothstep(1.2,2.2,tt));
  vec3 p=uCenter+dir*r*(1.0+0.11*e)+dir*band*4.0;
  vec4 w=uModel*vec4(p,1.0);
  vWorld=w.xyz; vLocal=p-uCenter; vN=mat3(uModel)*dir; vE=vec2(e,band);
  gl_Position=uViewProj*w;
}`;
  const SHIELD_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vLocal; in vec3 vN; in vec2 vE;
uniform vec3 uCamPos, uColor; uniform float uIntensity, uTime, uHalfLen, uPre;
out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec3 V=normalize(uCamPos-vWorld);
  vec3 N=normalize(vN);
  float fres=pow(1.0-abs(dot(N,V)),2.2);
  vec3 q=normalize(vLocal);
  float ang=atan(q.y,q.x);
  float zc=q.z*uHalfLen;
  float rings=abs(fract(zc/46.0-uTime*0.12)-0.5);
  float mer=abs(fract(ang/6.2831853*14.0+zc*0.002)-0.5);
  float line=smoothstep(0.035,0.0,rings)*0.9+smoothstep(0.03,0.0,mer)*0.5;
  float flow=n2(vec2(zc*0.012-uTime*0.35,ang*3.0));
  float cells=smoothstep(0.55,0.9,flow);
  float rip=0.5+0.5*sin(zc*0.045-uTime*2.2);
  float a=fres*0.75+line*(0.18+0.6*cells)+0.04*rip*(0.4+fres)+vE.y*1.5;
  a*=smoothstep(0.0,0.25,vE.x);
  a*=0.75+0.25*sin(uTime*1.3+zc*0.01);
  o=vec4(uColor*a*uIntensity*uPre,1.0);
}`;

  const SKY_VS = `#version 300 es
layout(location=0) in vec2 aC;
uniform mat4 uInvVP; uniform vec3 uCamPos;
out vec3 vDir;
void main(){
  vec4 p=uInvVP*vec4(aC,0.999,1.0);
  vDir=p.xyz/p.w-uCamPos;
  gl_Position=vec4(aC,0.9999,1.0);
}`;
  const SKY_FS = `#version 300 es
precision highp float;
in vec3 vDir;
uniform sampler2D uNeb; uniform vec3 uSunDir; uniform float uTime, uPre;
out vec4 o;
float h31(vec3 p){p=fract(p*0.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(0.1031,0.1030,0.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 starLayer(vec3 d,float N,float thr){
  vec3 a=abs(d); vec2 uv; float face;
  if(a.x>a.y&&a.x>a.z){uv=d.yz/a.x;face=d.x>0.0?1.0:2.0;}
  else if(a.y>a.z){uv=d.xz/a.y;face=d.y>0.0?3.0:4.0;}
  else{uv=d.xy/a.z;face=d.z>0.0?5.0:6.0;}
  vec2 g=uv*N; vec2 id=floor(g); vec2 f=fract(g);
  vec3 h=hash33(vec3(id,face*13.0+N));
  vec2 sp=0.2+0.6*h.xy;
  float dist=length(f-sp);
  float mag=pow(h.z,9.0);
  float m=step(thr,hash33(vec3(id,face*7.0+3.0)).x);
  float r=0.035+0.10*mag;
  float s=smoothstep(r,0.0,dist)*(0.25+2.6*mag);
  vec3 tint=mix(vec3(1.0,0.85,0.7),vec3(0.7,0.85,1.0),hash33(vec3(id,face*5.0+1.0)).x);
  return s*m*tint;
}
void main(){
  vec3 d=normalize(vDir);
  vec2 uv=vec2(atan(d.z,d.x)/6.2831853+0.5,acos(clamp(d.y,-1.0,1.0))/3.14159265);
  vec3 col=texture(uNeb,uv).rgb;
  float dens=n3(d*2.2+4.0);
  float thr=mix(0.25,0.85,smoothstep(0.35,0.75,dens));
  col+=starLayer(d,70.0,thr)+starLayer(d,150.0,thr*0.9)*0.6;
  // 行星弧面
  vec3 pc=normalize(vec3(0.62,-0.38,0.69));
  float R=0.42; float D=1.0; float Rp=sin(R);
  float b=dot(pc,d); float disc=Rp*Rp-(1.0-b*b);
  if(disc>0.0){
    float t=b-sqrt(disc);
    vec3 n=normalize(d*t-pc);
    float ndl=dot(n,uSunDir);
    float lit=smoothstep(-0.15,0.55,ndl);
    float bands=0.5+0.5*sin(n.y*26.0+n3(n*5.0)*3.0);
    vec3 surf=mix(vec3(0.06,0.16,0.22),vec3(0.20,0.34,0.36),bands);
    surf=mix(surf,vec3(0.42,0.30,0.18),smoothstep(0.6,1.0,n3(n*3.0+7.0))*0.5);
    float limb=pow(1.0-max(dot(n,-d),0.0),3.0);
    vec3 pcol=surf*lit*(0.25+0.75*smoothstep(0.0,0.3,ndl))+vec3(0.25,0.6,0.9)*limb*(0.15+0.9*lit);
    float edge=smoothstep(0.0,0.02,disc);
    col=mix(col,pcol,edge);
  } else {
    float ang=acos(clamp(b,-1.0,1.0));
    float halo=exp(-(ang-R)*14.0);
    float ndl=dot(normalize(d-pc*0.9),uSunDir);
    col+=vec3(0.10,0.28,0.42)*halo*smoothstep(-0.3,0.6,ndl)*0.55;
  }
  // 主光天体
  float sd=max(dot(d,uSunDir),0.0);
  col+=vec3(1.0,0.93,0.82)*(pow(sd,4000.0)*30.0+pow(sd,500.0)*1.1+pow(sd,60.0)*0.12+pow(sd,8.0)*0.02);
  o=vec4(col*uPre,1.0);
}`;

  const NEB_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
float h31(vec3 p){p=fract(p*0.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.0,a=0.5;for(int i=0;i<6;i++){s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=0.5;}return s;}
void main(){
  float lon=(vUV.x-0.5)*6.2831853, lat=(0.5-vUV.y)*3.14159265;
  vec3 d=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
  vec3 q=d*1.6;
  float w=fbm(q*1.3+vec3(3.1,1.7,5.3));
  float n1=fbm(q*2.0+w*1.6);
  float n2v=fbm(q*3.6-w*2.2+vec3(7.0,2.0,4.0));
  float band=smoothstep(0.42,0.78,n1);
  vec3 col=vec3(0.0045,0.0075,0.016);
  col+=vec3(0.012,0.070,0.105)*band;
  col+=vec3(0.075,0.020,0.105)*smoothstep(0.45,0.85,n2v)*band*1.2;
  col+=vec3(0.20,0.09,0.04)*pow(smoothstep(0.62,0.95,n1),2.0)*0.8;
  // 银河带
  float gb=exp(-pow(dot(d,normalize(vec3(0.35,0.85,-0.4)))*2.6,2.0));
  col+=vec3(0.030,0.040,0.065)*gb*(0.4+0.9*w);
  col+=vec3(0.10,0.045,0.03)*gb*smoothstep(0.5,0.9,n2v)*0.5;
  // 暗空隙
  float voidM=smoothstep(0.52,0.72,fbm(q*1.1+vec3(11.0,5.0,2.0)));
  col*=mix(1.0,0.22,voidM);
  // 主光方向暖色辉光
  vec3 sd=normalize(vec3(-0.55,0.42,0.72));
  float s=max(dot(d,sd),0.0);
  col+=vec3(0.09,0.055,0.03)*pow(s,3.0)*0.8;
  o=vec4(col,1.0);
}`;
  const NEB_VS = `#version 300 es
layout(location=0) in vec2 aC; out vec2 vUV;
void main(){ vUV=aC*0.5+0.5; gl_Position=vec4(aC,0.0,1.0); }`;

  const FS_VS = `#version 300 es
layout(location=0) in vec2 aC; out vec2 vUV;
void main(){ vUV=aC*0.5+0.5; gl_Position=vec4(aC,0.0,1.0); }`;
  const BRIGHT_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex; uniform vec2 uTx; uniform float uThr; out vec4 o;
void main(){
  vec3 c=texture(uTex,vUV+uTx*vec2(-1.0,-1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,-1.0)).rgb
        +texture(uTex,vUV+uTx*vec2(-1.0,1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,1.0)).rgb;
  c*=0.25;
  float l=max(c.r,max(c.g,c.b));
  c*=smoothstep(uThr,uThr*2.2,l);
  o=vec4(min(c,vec3(24.0)),1.0);
}`;
  const DOWN_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex; uniform vec2 uTx; out vec4 o;
void main(){
  vec3 c=texture(uTex,vUV+uTx*vec2(-1.0,-1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,-1.0)).rgb
        +texture(uTex,vUV+uTx*vec2(-1.0,1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,1.0)).rgb;
  o=vec4(c*0.25,1.0);
}`;
  const UP_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex; uniform vec2 uTx; uniform float uK; out vec4 o;
void main(){
  vec3 c=texture(uTex,vUV+uTx*vec2(-1.0,-1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,-1.0)).rgb
        +texture(uTex,vUV+uTx*vec2(-1.0,1.0)).rgb+texture(uTex,vUV+uTx*vec2(1.0,1.0)).rgb;
  o=vec4(c*0.25*uK,1.0);
}`;
  const COMP_FS = `#version 300 es
precision highp float; in vec2 vUV;
uniform sampler2D uScene, uBloom; uniform float uBloomK, uPost, uVig, uExposure; uniform vec2 uRes;
out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
void main(){
  vec3 c=texture(uScene,vUV).rgb*uPost;
  vec3 b=texture(uBloom,vUV).rgb*uPost;
  c+=b*uBloomK;
  c*=uExposure;
  vec2 q=vUV-0.5;
  float v=1.0-uVig*dot(q,q)*1.35;
  c*=clamp(v,0.0,1.0);
  c=aces(c);
  c=pow(c,vec3(1.0/2.2));
  c=mix(vec3(dot(c,vec3(0.299,0.587,0.114))),c,1.08);
  o=vec4(c,1.0);
}`;

  // ---------------- 初始化 ----------------
  R.init = function (cv) {
    canvas = cv;
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 不可用');
    const extF = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    hdrScale = extF ? 1 : 0.25;
    R.gl = gl; R.hdr = !!extF;

    progs.vox = program(VOX_VS, VOX_FS);
    progs.depth = program(DEPTH_VS, DEPTH_FS);
    progs.fx = program(FX_VS, FX_FS);
    progs.shield = program(SHIELD_VS, SHIELD_FS);
    progs.sky = program(SKY_VS, SKY_FS);
    progs.neb = program(NEB_VS, NEB_FS);
    progs.bright = program(FS_VS, BRIGHT_FS);
    progs.down = program(FS_VS, DOWN_FS);
    progs.up = program(FS_VS, UP_FS);
    progs.comp = program(FS_VS, COMP_FS);

    // 全屏四边形
    quadVAO = gl.createVertexArray();
    gl.bindVertexArray(quadVAO);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // 光效实例
    fxData = new Float32Array(fxMax * 15);
    fxVAO = gl.createVertexArray();
    gl.bindVertexArray(fxVAO);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    fxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
    const st = 60;
    [[1, 3, 0], [2, 3, 12], [3, 4, 24], [4, 4, 40]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, st, off);
      gl.vertexAttribDivisor(loc, 1);
    });
    gl.bindVertexArray(null);

    // 共享四边形索引
    quadIndex.buf = gl.createBuffer();
    ensureQuadIndex(4096);

    // 阴影
    shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    bakeNebula();
    R.resize();
  };

  function ensureQuadIndex(n) {
    if (quadIndex.cap >= n) return;
    let cap = Math.max(quadIndex.cap, 4096);
    while (cap < n) cap *= 2;
    const idx = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) {
      const o = i * 4, k = i * 6;
      idx[k] = o; idx[k + 1] = o + 1; idx[k + 2] = o + 2; idx[k + 3] = o; idx[k + 4] = o + 2; idx[k + 5] = o + 3;
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIndex.buf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    quadIndex.cap = cap;
  }

  function bakeNebula() {
    const W = 2048, H = 1024;
    nebTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, nebTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, R.hdr ? gl.RGBA16F : gl.RGBA8, W, H, 0, gl.RGBA, R.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    nebFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, nebFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, nebTex, 0);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(progs.neb.p);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------------- 网格 ----------------
  R.createMesh = function (md) {
    const res = { quads: md.quads, tquads: md.tquads, bbox: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] };
    const p = md.pos;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) { if (p[i + k] < res.bbox[k]) res.bbox[k] = p[i + k]; if (p[i + k] > res.bbox[3 + k]) res.bbox[3 + k] = p[i + k]; }
    }
    ensureQuadIndex(Math.max(md.quads, md.tquads));
    function mk(pos, dat) {
      if (!pos.length) return null;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const db = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, db);
      gl.bufferData(gl.ARRAY_BUFFER, dat, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, quadIndex.buf);
      gl.bindVertexArray(null);
      return vao;
    }
    res.vao = mk(md.pos, md.dat);
    res.tvao = mk(md.tpos, md.tdat);
    return res;
  };
  R.mesh = function (grid) { return R.createMesh(VS.meshGrid(grid)); };

  R.createShield = function (dirs, rads, idx) {
    const n = dirs.length;
    const v = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { v[i * 4] = dirs[i][0]; v[i * 4 + 1] = dirs[i][1]; v[i * 4 + 2] = dirs[i][2]; v[i * 4 + 3] = rads[i]; }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  };

  // ---------------- 尺寸 ----------------
  R.resize = function () {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(64, Math.round(canvas.clientWidth * dpr)), h = Math.max(64, Math.round(canvas.clientHeight * dpr));
    const maxW = 3840, maxH = 2160;
    if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
    if (h > maxH) { w = Math.round(w * maxH / h); h = maxH; }
    if (w === curW && h === curH) return;
    curW = w; curH = h;
    canvas.width = w; canvas.height = h;
    R.w = w; R.h = h;

    // 释放旧资源
    [msaaFBO, sceneFBO].forEach(f => f && gl.deleteFramebuffer(f));
    [msaaColor, msaaDepth, depthRB].forEach(r => r && gl.deleteRenderbuffer(r));
    if (sceneTex) gl.deleteTexture(sceneTex);
    bloomChain.forEach(b => { gl.deleteTexture(b.tex); gl.deleteFramebuffer(b.fbo); });
    bloomChain = [];

    const ifmt = R.hdr ? gl.RGBA16F : gl.RGBA8;
    const type = R.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    R.samples = samples;
    msaaFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFBO);
    msaaColor = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, ifmt, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColor);
    msaaDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepth);

    sceneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    sceneFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let bw = w, bh = h;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, bw, bh, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      bloomChain.push({ tex, fbo, w: bw, h: bh });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // ---------------- 材质 uniform ----------------
  let matU = null;
  function uploadMaterials() {
    if (matU) return;
    matU = { a: new Float32Array(256), b: new Float32Array(256), c: new Float32Array(256) };
    for (const m of VS.MATS) {
      if (!m) continue;
      matU.a.set([m.col[0], m.col[1], m.col[2], m.rough], m.id * 4);
      matU.b.set([m.emis[0], m.emis[1], m.emis[2], m.type], m.id * 4);
      matU.c.set([m.metal, m.amb, m.edge, m.alpha], m.id * 4);
    }
  }

  const view = M.m4.create(), proj = M.m4.create(), vp = M.m4.create(), ivp = M.m4.create();
  const lview = M.m4.create(), lproj = M.m4.create(), lvp = M.m4.create(), shadowMat = M.m4.create();
  const ident = M.m4.create();

  function mat4Invert(o, m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7],
      a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
      b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
      b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
      b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return o;
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  // ---------------- 主渲染 ----------------
  R.render = function (S) {
    const w = curW, h = curH;
    uploadMaterials();
    const cam = S.cam;
    const aspect = w / h;
    const near = 0.6, far = 16000;
    M.m4.persp(proj, cam.fov, aspect, near, far);
    M.m4.lookAt(view, cam.pos, cam.target, cam.up || [0, 1, 0]);
    M.m4.mul(vp, proj, view);
    mat4Invert(ivp, vp);
    const camR = [view[0], view[4], view[8]], camU = [view[1], view[5], view[9]];

    // ---- 阴影 ----
    const sun = S.sunDir;
    const f = S.shadowFocus, rad = S.shadowRadius;
    const eye = [f[0] + sun[0] * rad * 2, f[1] + sun[1] * rad * 2, f[2] + sun[2] * rad * 2];
    M.m4.lookAt(lview, eye, f, [0, 1, 0]);
    M.m4.ortho(lproj, -rad, rad, -rad, rad, rad * 0.2, rad * 4);
    M.m4.mul(lvp, lproj, lview);
    // bias 矩阵
    const bias = M.m4.create();
    bias[0] = bias[5] = bias[10] = 0.5; bias[12] = bias[13] = bias[14] = 0.5;
    M.m4.mul(shadowMat, bias, lvp);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
    gl.useProgram(progs.depth.p);
    gl.uniformMatrix4fv(progs.depth.u.uViewProj, false, lvp);
    for (const d of S.draws) {
      if (d.noShadow || !d.mesh.vao) continue;
      gl.uniformMatrix4fv(progs.depth.u.uModel, false, d.m);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.quads * 6, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);

    // ---- 场景 ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFBO);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 天空
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(progs.sky.p);
    gl.uniformMatrix4fv(progs.sky.u.uInvVP, false, ivp);
    gl.uniform3fv(progs.sky.u.uCamPos, cam.pos);
    gl.uniform3fv(progs.sky.u.uSunDir, sun);
    gl.uniform1f(progs.sky.u.uTime, S.time);
    gl.uniform1f(progs.sky.u.uPre, hdrScale);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nebTex);
    gl.uniform1i(progs.sky.u.uNeb, 0);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 体素
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    const P = progs.vox;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.uViewProj, false, vp);
    gl.uniformMatrix4fv(P.u.uShadowMat, false, shadowMat);
    gl.uniform3fv(P.u.uSunDir, sun);
    gl.uniform3fv(P.u.uSunCol, S.sunCol);
    gl.uniform3fv(P.u.uSkyCol, S.skyCol);
    gl.uniform3fv(P.u.uGndCol, S.gndCol);
    gl.uniform3fv(P.u.uCamPos, cam.pos);
    gl.uniform3fv(P.u.uFogCol, S.fogCol);
    gl.uniform1f(P.u.uTime, S.time);
    gl.uniform1f(P.u.uFogK, S.fogK);
    gl.uniform1f(P.u.uPre, hdrScale);
    gl.uniform1f(P.u.uShadowOn, S.shadowOn === false ? 0 : 1);
    gl.uniform4fv(P.u.uMatA, matU.a); gl.uniform4fv(P.u.uMatB, matU.b); gl.uniform4fv(P.u.uMatC, matU.c);
    gl.uniform1i(P.u.uNumLights, S.numLights);
    if (S.numLights) {
      gl.uniform4fv(P.u.uLightPos, S.lightPos);
      gl.uniform3fv(P.u.uLightCol, S.lightCol);
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(P.u.uShadow, 1);
    const u = P.u;
    for (const d of S.draws) {
      if (!d.mesh.vao) continue;
      gl.uniformMatrix4fv(u.uModel, false, d.m);
      gl.uniform1f(u.uAmb, d.amb === undefined ? 1 : d.amb);
      gl.uniform1f(u.uCharge, d.charge === undefined ? 0 : d.charge);
      gl.uniform1f(u.uEngine, d.engine === undefined ? 1 : d.engine);
      gl.uniform1f(u.uChamber, d.chamber === undefined ? 1 : d.chamber);
      const g = d.glow;
      gl.uniform4f(u.uGlow, g ? g[0] : 0, g ? g[1] : 0, g ? g[2] : 0, g ? g[3] : 0);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawElements(gl.TRIANGLES, d.mesh.quads * 6, gl.UNSIGNED_INT, 0);
    }
    // 透明体素
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const d of S.draws) {
      if (!d.mesh.tvao) continue;
      gl.uniformMatrix4fv(u.uModel, false, d.m);
      gl.uniform1f(u.uAmb, d.amb === undefined ? 1 : d.amb);
      gl.bindVertexArray(d.mesh.tvao);
      gl.drawElements(gl.TRIANGLES, d.mesh.tquads * 6, gl.UNSIGNED_INT, 0);
    }

    // 护盾
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.CULL_FACE);
    const SP = progs.shield;
    gl.useProgram(SP.p);
    gl.uniformMatrix4fv(SP.u.uViewProj, false, vp);
    gl.uniform3fv(SP.u.uCamPos, cam.pos);
    gl.uniform1f(SP.u.uTime, S.time);
    gl.uniform1f(SP.u.uPre, hdrScale);
    for (const s of S.shields) {
      if (s.intensity <= 0.001) continue;
      gl.uniformMatrix4fv(SP.u.uModel, false, s.m);
      gl.uniform3fv(SP.u.uCenter, s.center);
      gl.uniform1f(SP.u.uHalfLen, s.halfLen);
      gl.uniform1f(SP.u.uT, s.t);
      gl.uniform1f(SP.u.uIntensity, s.intensity);
      gl.uniform3fv(SP.u.uColor, s.color);
      gl.bindVertexArray(s.mesh.vao);
      gl.drawElements(gl.TRIANGLES, s.mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    // 光效
    if (S.fxCount > 0) {
      const FP = progs.fx;
      gl.useProgram(FP.p);
      gl.uniformMatrix4fv(FP.u.uViewProj, false, vp);
      gl.uniform3fv(FP.u.uCamPos, cam.pos);
      gl.uniform3fv(FP.u.uCamR, camR); gl.uniform3fv(FP.u.uCamU, camU);
      gl.uniform1f(FP.u.uTime, S.time);
      gl.uniform1f(FP.u.uPre, hdrScale);
      gl.bindVertexArray(fxVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, S.fxData, 0, S.fxCount * 15);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.fxCount);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindVertexArray(null);

    // ---- 解析 MSAA ----
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFBO);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFBO);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    // ---- 泛光 ----
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(quadVAO);
    gl.activeTexture(gl.TEXTURE0);
    const bc = bloomChain;
    gl.bindFramebuffer(gl.FRAMEBUFFER, bc[0].fbo); gl.viewport(0, 0, bc[0].w, bc[0].h);
    gl.useProgram(progs.bright.p);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(progs.bright.u.uTex, 0);
    gl.uniform2f(progs.bright.u.uTx, 1 / w, 1 / h);
    gl.uniform1f(progs.bright.u.uThr, 1.15);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(progs.down.p);
    gl.uniform1i(progs.down.u.uTex, 0);
    for (let i = 1; i < bc.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bc[i].fbo); gl.viewport(0, 0, bc[i].w, bc[i].h);
      gl.bindTexture(gl.TEXTURE_2D, bc[i - 1].tex);
      gl.uniform2f(progs.down.u.uTx, 0.5 / bc[i - 1].w, 0.5 / bc[i - 1].h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.useProgram(progs.up.p);
    gl.uniform1i(progs.up.u.uTex, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = bc.length - 1; i > 0; i--) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bc[i - 1].fbo); gl.viewport(0, 0, bc[i - 1].w, bc[i - 1].h);
      gl.bindTexture(gl.TEXTURE_2D, bc[i].tex);
      gl.uniform2f(progs.up.u.uTx, 1.0 / bc[i].w, 1.0 / bc[i].h);
      gl.uniform1f(progs.up.u.uK, 0.9);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);

    // ---- 合成 ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(progs.comp.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(progs.comp.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bc[0].tex);
    gl.uniform1i(progs.comp.u.uBloom, 1);
    gl.uniform1f(progs.comp.u.uBloomK, 0.06);
    gl.uniform1f(progs.comp.u.uPost, 1 / hdrScale);
    gl.uniform1f(progs.comp.u.uVig, 0.55);
    gl.uniform1f(progs.comp.u.uExposure, S.exposure || 1.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  };

  R.fxMax = fxMax;
})(window.VS);
