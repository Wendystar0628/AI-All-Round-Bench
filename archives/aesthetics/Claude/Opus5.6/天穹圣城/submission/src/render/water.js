// 水：渠与潭（折射 + 反射 + 白沫），以及跌水与长瀑（流动条纹、雾化、与云海的软交接）
import * as THREE from 'three';
import { HEAD } from './pass.js';
import { GLOBALS, SKY, GOBO, FOG } from './glsl.js';
import { SHADOW, GI } from './shaders.js';

const VS = `precision highp float; precision highp int; in vec3 position; in vec4 normal; in vec2 uv; in vec4 color; in vec4 mat; uniform mat4 modelMatrix,viewMatrix,projectionMatrix;
out vec3 vP; out vec3 vN; out vec2 vUV; out vec3 vC; flat out vec2 vM; out float vS;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal.xyz; vUV=uv; vC=color.rgb*1.9921875; vM=vec2(mat.x,mat.y/255.*12.); vS=normal.w; gl_Position=projectionMatrix*viewMatrix*w; }`;
const COMMON = HEAD + GLOBALS + SKY + GOBO + FOG + SHADOW + GI + `in vec3 vP; in vec3 vN; in vec2 vUV; in vec3 vC; flat in vec2 vM; in float vS; layout(location=0) out vec4 o; uniform sampler3D uN3; uniform sampler2D tCopy,gZ; uniform mat4 viewMatrix;
`;
/** 透明物的雾与云遮挡：tV.a 为整条视线的透过率，tV1.r 为云层平均深度 */
export const FXFOG = `uniform sampler2D tV,tV1; float cloudOcc(float vz,float soft){ vec2 u=gl_FragCoord.xy*uRes.zw; float c=textureLod(tV1,u,0.).r,T=textureLod(tV,u,0.).a; if(c<=0.) return 1.; return mix(1.,T,smoothstep(c-soft*.5,c+soft,vz)); }
vec3 fxFog(vec3 c,vec3 P,float a){ vec3 r=P-uCam; float d=length(r); float T=fogT(d,uCam.y,P.y); return c*T+fogCol(r/d)*(1.-T)*a; }
`;
const FS_SURF = COMMON + `
float H(vec2 p,float z){ return texture(uN3,vec3(p,z)).g; }
vec2 grad(vec2 p,float z,float e){ float a=H(p,z); return vec2(H(p+vec2(e,0.),z)-a,H(p+vec2(0.,e),z)-a)/e; }
void main(){ vec3 V=normalize(uCam-vP); bool flowT=vM.x<.5; float sp=vM.y,dist=length(uCam-vP); vec3 X,Z; vec2 q; vec3 N0=normalize(vN); if(N0.y<0.) N0=-N0;
  vec2 g; float fn; if(flowT){ vec3 dx=dFdx(vP),dy=dFdy(vP); vec2 a=dFdx(vUV),b=dFdy(vUV); float det=a.x*b.y-a.y*b.x; det=abs(det)<1e-12?1e-12:det; X=normalize((dx*b.y-dy*a.y)/det+1e-6); Z=normalize((dy*a.x-dx*b.x)/det+1e-6); q=vec2(vUV.x,vUV.y-sp*uTime);
    g=grad(q*vec2(.30,.13),uTime*.06,.012)*.10+grad(q*vec2(.85,.36)+.3,uTime*.13,.02)*.055; float f1=texture(uN3,vec3(q.x*.42,q.y*.12,uTime*.05)).b,f2=texture(uN3,vec3(q.x*1.3+.4,q.y*.45,uTime*.09)).g; fn=f1*.62+f2*.5; }
  else { X=vec3(1.,0.,0.); Z=vec3(0.,0.,1.); q=vP.xz; g=grad(q*.16+uTime*vec2(.011,.007),uTime*.05,.012)*.085+grad(q*.47-uTime*vec2(.02,.013),uTime*.09+.5,.02)*.04; fn=texture(uN3,vec3(q*.21+uTime*.012,uTime*.07)).b*.6+texture(uN3,vec3(q*.7-uTime*.02,uTime*.1)).g*.5; }
  float fade=1./(1.+dist*.004); vec3 N=normalize(N0-(X*g.x+Z*g.y)*fade*(flowT?1.25:.9)); if(dot(N,V)<0.02) N=normalize(N+V*(.04-dot(N,V)));
  vec2 su=gl_FragCoord.xy*uRes.zw; float vz=-(viewMatrix*vec4(vP,1.)).z,zs=textureLod(gZ,su,0.).r; zs=zs<=0.?vz+3.:zs; float th=clamp((zs-vz)*dist/vz,0.,12.);
  vec3 vn=mat3(viewMatrix)*(N-N0); vec2 ru=su+vn.xy*clamp(th,0.,1.2)*.35/max(vz*.05,1.); ru=clamp(ru,uRes.zw,1.-uRes.zw); float zr=textureLod(gZ,ru,0.).r; if(zr<=0.||zr<vz){ ru=su; zr=zs; } th=clamp((zr-vz)*dist/vz,0.,12.); vec3 bg=textureLod(tCopy,ru,0.).rgb;
  float sh=sunVis(vP,N0,dith(gl_FragCoord.xy),1.)*cloudShade(vP); vec3 sun=uSunCol*sh,avg,E=giE(vP,N0,avg); vec3 lit=sun*max(dot(N,uSun),0.)+E;
  vec3 ab=exp(-vec3(.62,.16,.115)*th*1.25); vec3 body=vec3(.030,.120,.125)*lit*1.4; vec3 c=bg*ab+body*(1.-ab);
  float nv=max(dot(N,V),0.),F=.02+.98*pow(1.-nv,5.); vec3 R=reflect(-V,N); R.y=abs(R.y); float oc=clamp(lum(avg)/.42,0.,1.); vec3 rf=envCol(normalize(R))*oc; c=mix(c,rf,F); vec3 h=normalize(V+uSun); float nh=max(dot(N,h),0.); c+=sun*(pow(nh,420.)*9.+pow(nh,60.)*.25)*(.02+.98*pow(1.-max(dot(V,h),0.),5.))*8.;
  float fm=smoothstep(1.02-vC.r*.72,1.30-vC.r*.62,fn+.12*vC.r); c=mix(c,vec3(.86,.89,.90)*lit*.92,clamp(fm,0.,1.)*.92); float ed=smoothstep(.0,.10,th); o=vec4(c,mix(.25,1.,ed)*min(vC.g,1.)); }`;
const FS_FALL = COMMON + FXFOG + `
void main(){ vec3 V=normalize(uCam-vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; float u=vUV.x,v=vUV.y-uTime,s=abs(vS*2.-1.),pg=vC.b; float sd=fract(u*.013+floor(vC.g*3.)*.37);
  float a1=texture(uN3,vec3(u*.115,v*.42,.13+uTime*.01)).a,a2=texture(uN3,vec3(u*.42+.2,v*.62,.4)).g,a3=texture(uN3,vec3(u*1.35,v*1.15,.71)).b; float wob=texture(uN3,vec3(u*.05,v*.9,.9)).a; float n=a1*.55+a2*.42+a3*.34;
  float big=texture(uN3,vec3(u*.03+.5,vUV.y*.20-uTime*.33,.27)).a; float dn=mix(.46,.70+.10*pg,pg); float k=smoothstep(dn-.10,dn+.34,n*.86+vC.r*.16+(pg>0.?(big-.5)*.7*pg:0.)); float ed=1.-smoothstep(mix(.80,.35,pg),1.,s+(wob-.5)*.35*(1.+pg)); float al=k*ed;
  if(pg>0.){ al*=mix(1.,.62,pg)*smoothstep(1.,.93,pg); } al=clamp(al*1.25,0.,1.)*min(vC.g,1.); float vz=-(viewMatrix*vec4(vP,1.)).z; al*=cloudOcc(vz,26.); { float zs=textureLod(gZ,gl_FragCoord.xy*uRes.zw,0.).r; if(zs>0.) al*=smoothstep(0.,.5,zs-vz+.15); } if(al<.004) discard;
  float sh=sunVis(vP+N*.3,N,dith(gl_FragCoord.xy),2.)*cloudShade(vP); vec3 avg,E=giE(vP,N,avg); float nl=dot(N,uSun),bk=pow(max(dot(-V,uSun),0.),3.); vec3 c=vec3(.88,.92,.95)*(uSunCol*sh*(.42*max(nl,0.)+.30+.55*bk)+avg*1.05+E*.25)*(.66+.5*n); c=mix(c,c*vec3(.78,.93,1.),(1.-k)*.55); float d=length(uCam-vP),T=fogT(d,uCam.y,vP.y); c=c*T+fogCol(-V)*(1.-T); o=vec4(c*al,al); }`;

export class Water {
  constructor(P) { this.P = P; const G = P.G; G.tV1 = { value: null }; const mk = (fs, o) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: fs, uniforms: G, side: THREE.DoubleSide, transparent: true, ...o });
    this.surf = mk(FS_SURF, { depthWrite: true, name: 'water' }); this.fall = mk(FS_FALL, { depthWrite: false, name: 'fall', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); }
  add(part, matrix) {
    const out = []; for (const [k, m, s] of [['water', this.surf, this.P.water], ['falls', this.fall, this.P.fx]]) if (part[k]) { const o = new THREE.Mesh(this.P.sg.geo(part[k]), m); o.matrixAutoUpdate = false; o.matrix.copy(matrix); o.matrixWorld.copy(matrix); o.renderOrder = k === 'falls' ? 2 : 0; s.add(o); out.push(o); } return out;
  }
}
