'use strict';

// ============================================================================
// 星际战舰编队 — deterministic WebGL2 voxel fleet film
// Everything is generated in this file; no network or external assets.
// ============================================================================

const canvas = document.getElementById('stage');
const gl = canvas.getContext('webgl2', {
  antialias: false, alpha: false, depth: true, stencil: false,
  powerPreference: 'high-performance', preserveDrawingBuffer: true
});
if (!gl) {
  document.getElementById('boot').textContent = '此作品需要 WebGL 2';
  throw new Error('WebGL2 unavailable');
}

const DURATION = 76;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = x => x - Math.floor(x);
const hash = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
const V = {
  add: (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]],
  sub: (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  mul: (a,s) => [a[0]*s,a[1]*s,a[2]*s],
  dot: (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross: (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  len: a => Math.hypot(a[0],a[1],a[2]),
  norm: a => { const l=Math.hypot(a[0],a[1],a[2])||1; return [a[0]/l,a[1]/l,a[2]/l]; },
  lerp: (a,b,t) => [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
};

function mat4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function mat4Mul(a,b) {
  const o=new Float32Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  return o;
}
function mat4Perspective(fovy,aspect,near,far) {
  const f=1/Math.tan(fovy/2), nf=1/(near-far);
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
}
function mat4LookAt(eye,center,up) {
  const z=V.norm(V.sub(eye,center)), x=V.norm(V.cross(up,z)), y=V.cross(z,x);
  return new Float32Array([
    x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
    -V.dot(x,eye),-V.dot(y,eye),-V.dot(z,eye),1
  ]);
}
function mat4Invert(m) {
  const o=new Float32Array(16);
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3],a10=m[4],a11=m[5],a12=m[6],a13=m[7];
  const a20=m[8],a21=m[9],a22=m[10],a23=m[11],a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
  const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let d=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if(!d) return mat4Identity(); d=1/d;
  o[0]=(a11*b11-a12*b10+a13*b09)*d; o[1]=(a02*b10-a01*b11-a03*b09)*d;
  o[2]=(a31*b05-a32*b04+a33*b03)*d; o[3]=(a22*b04-a21*b05-a23*b03)*d;
  o[4]=(a12*b08-a10*b11-a13*b07)*d; o[5]=(a00*b11-a02*b08+a03*b07)*d;
  o[6]=(a32*b02-a30*b05-a33*b01)*d; o[7]=(a20*b05-a22*b02+a23*b01)*d;
  o[8]=(a10*b10-a11*b08+a13*b06)*d; o[9]=(a01*b08-a00*b10-a03*b06)*d;
  o[10]=(a30*b04-a31*b02+a33*b00)*d; o[11]=(a21*b02-a20*b04-a23*b00)*d;
  o[12]=(a11*b07-a10*b09-a12*b06)*d; o[13]=(a00*b09-a01*b07+a02*b06)*d;
  o[14]=(a31*b01-a30*b03-a32*b00)*d; o[15]=(a20*b03-a21*b01+a22*b00)*d;
  return o;
}
function quatIdentity(){return [0,0,0,1];}
function quatMul(a,b){
  return [
    a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
    a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
    a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
    a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
  ];
}
function quatAxis(axis,ang){
  const s=Math.sin(ang/2); return [axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(ang/2)];
}
function quatEuler(yaw,pitch,roll){
  return quatMul(quatMul(quatAxis([0,1,0],yaw),quatAxis([1,0,0],pitch)),quatAxis([0,0,1],roll));
}
function quatFromDir(dir){
  // Rotate local -Z onto dir.
  const d=V.norm(dir), from=[0,0,-1];
  const dot=-d[2];
  if(dot < -0.99999) return quatAxis([1,0,0],Math.PI);
  const c=V.cross(from,d),q=[c[0],c[1],c[2],1+dot],l=Math.hypot(q[0],q[1],q[2],q[3])||1;
  return [q[0]/l,q[1]/l,q[2]/l,q[3]/l];
}
function mat4Compose(pos,q,scale){
  const [x,y,z,w]=q;
  const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
  const sx=Array.isArray(scale)?scale[0]:scale, sy=Array.isArray(scale)?scale[1]:scale, sz=Array.isArray(scale)?scale[2]:scale;
  return new Float32Array([
    (1-2*(yy+zz))*sx, 2*(xy+wz)*sx, 2*(xz-wy)*sx,0,
    2*(xy-wz)*sy, (1-2*(xx+zz))*sy, 2*(yz+wx)*sy,0,
    2*(xz+wy)*sz, 2*(yz-wx)*sz, (1-2*(xx+yy))*sz,0,
    pos[0],pos[1],pos[2],1
  ]);
}
function transformPoint(m,p){
  return [m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
}
function hexColor(hex){
  const n=parseInt(hex.replace('#',''),16); return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
}
const C={
  shell:hexColor('#72899b'), shell2:hexColor('#516b80'), light:hexColor('#a6bcc8'),
  dark:hexColor('#122335'), deep:hexColor('#07111f'), mid:hexColor('#314b62'),
  cyan:hexColor('#56e7ff'), blue:hexColor('#398dff'), warm:hexColor('#ffb15b'),
  rock:hexColor('#514d49'), rock2:hexColor('#6b6156'), interior:hexColor('#26394a'),
  floor:hexColor('#172635'), white:hexColor('#d9fbff')
};

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const solidVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iScale;
layout(location=4) in vec3 iColor;
layout(location=5) in vec2 iMat;
layout(location=6) in vec4 iQuat;
uniform mat4 uViewProj, uModel;
out vec3 vWorld, vNormal, vLocal, vLocalNormal, vColor;
out vec2 vMat;
vec3 qrot(vec3 v,vec4 q){return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){
  vec3 p=qrot(aPosition*iScale,iQuat)+iPos;
  vec4 w=uModel*vec4(p,1.0);
  vWorld=w.xyz;
  vNormal=normalize(mat3(uModel)*qrot(aNormal,iQuat));
  vLocal=p; vLocalNormal=qrot(aNormal,iQuat); vColor=iColor; vMat=iMat;
  gl_Position=uViewProj*w;
}`;
const solidFS = `#version 300 es
precision highp float;
in vec3 vWorld,vNormal,vLocal,vLocalNormal,vColor;
in vec2 vMat;
uniform vec3 uCamera,uFogColor,uLightPos[4],uLightColor[4];
uniform float uFog;
out vec4 outColor;
float gridLine(vec2 p){
  vec2 w=max(fwidth(p),vec2(0.001));
  vec2 g=abs(fract(p-0.5)-0.5)/w;
  return 1.0-min(min(g.x,g.y),1.0);
}
void main(){
  vec3 n=normalize(vNormal), v=normalize(uCamera-vWorld);
  vec3 L=normalize(vec3(-0.58,0.82,-0.36));
  float diff=max(dot(n,L),0.0);
  float fill=max(dot(n,normalize(vec3(0.65,0.18,0.72))),0.0);
  float hemi=n.y*.5+.5;
  vec3 ambient=mix(vec3(.028,.045,.075),vec3(.115,.15,.205),hemi);
  vec3 col=vColor*(ambient+diff*vec3(1.02,0.90,0.76)+fill*vec3(0.12,0.23,0.36));
  float rim=pow(1.0-max(dot(n,v),0.0),3.0)*(.25+.75*hemi);
  col+=vec3(.045,.10,.16)*rim;
  for(int i=0;i<4;i++){
    vec3 lp=uLightPos[i]-vWorld; float d=length(lp);
    float att=1.0/(1.0+d*d*0.0018);
    float nd=max(dot(n,normalize(lp)),0.0);
    col+=vColor*uLightColor[i]*att*(0.18+nd*1.25);
  }
  vec3 h=normalize(L+v);
  float spec=pow(max(dot(n,h),0.0),42.0)*0.48+pow(max(dot(n,h),0.0),7.0)*0.055;
  col+=vec3(0.82,0.92,1.0)*spec*max(vMat.y,0.0);
  col+=vColor*vMat.x*2.4;
  vec3 an=abs(normalize(vLocalNormal));
  vec2 gp=an.x>an.y&&an.x>an.z?vLocal.yz:(an.y>an.z?vLocal.xz:vLocal.xy);
  float line=vMat.y<0.0?0.0:gridLine(gp);
  col*=1.0-line*0.14;
  col+=line*vec3(0.012,0.018,0.024);
  float fog=1.0-exp(-distance(uCamera,vWorld)*uFog);
  col=mix(col,uFogColor,fog);
  outColor=vec4(col,1.0);
}`;

const bgVS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.0-1.0,0.999,1.0);}`;
const bgFS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform mat4 uInvVP; uniform vec3 uCamera; uniform float uTime;
float hash(vec3 p){p=fract(p*0.3183099+vec3(.1,.2,.3));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float f=0.0,a=.5;for(int i=0;i<5;i++){f+=a*noise(p);p=p*2.03+vec3(3.1,1.7,2.4);a*=.5;}return f;}
void main(){
  vec4 q=uInvVP*vec4(vUv*2.0-1.0,1.0,1.0); vec3 rd=normalize(q.xyz/q.w-uCamera);
  float drift=sin(uTime*6.2831853/76.0)*0.035;
  float n=fbm(rd*3.2+vec3(1.7+drift,4.2,2.1-drift));
  float n2=fbm(rd*6.0-vec3(4.0-drift,1.0,3.0+drift));
  vec3 col=vec3(0.004,0.008,0.020);
  col+=vec3(0.020,0.055,0.105)*pow(n,2.2);
  col+=vec3(0.065,0.020,0.085)*pow(n2,3.0);
  float band=exp(-pow((rd.y+rd.x*.22-.05)*4.0,2.0));
  col+=vec3(0.014,0.035,0.060)*band*(.3+n);
  float sun=pow(max(dot(rd,normalize(vec3(-0.58,0.82,-0.36))),0.0),1400.0);
  col+=vec3(1.0,0.78,0.48)*sun*2.2;
  // Distant planet / sunlit crescent, deliberately quiet behind the fleet.
  vec3 pc=uCamera+normalize(vec3(-0.72,0.30,-0.64))*6200.0;
  vec3 oc=uCamera-pc; float b=dot(oc,rd), c=dot(oc,oc)-1750.0*1750.0; float h=b*b-c;
  if(h>0.0){
    float t=-b-sqrt(h); vec3 p=uCamera+rd*t; vec3 pn=normalize(p-pc);
    float lit=max(dot(pn,normalize(vec3(-0.8,0.55,-0.25))),0.0);
    float rim=pow(1.0-max(dot(pn,-rd),0.0),3.0);
    vec3 rock=vec3(0.020,0.040,0.070)*(0.25+lit*0.9);
    rock+=vec3(0.025,0.11,0.18)*rim*(0.3+lit);
    col=mix(col,rock,0.88);
  }
  outColor=vec4(col,1.0);
}`;

const starVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aColor; layout(location=2) in float aSize;
uniform mat4 uViewProj; uniform vec3 uCamera; out vec3 vColor;
void main(){vec4 p=uViewProj*vec4(aPos,1.0);gl_Position=p;gl_PointSize=clamp(aSize*5200.0/max(distance(uCamera,aPos),1.0),1.0,3.2);vColor=aColor;}`;
const starFS = `#version 300 es
precision highp float; in vec3 vColor; out vec4 outColor;
void main(){vec2 p=gl_PointCoord-.5;float a=smoothstep(.5,.05,length(p));outColor=vec4(vColor*a,a);}`;

const beamVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 iStart; layout(location=2) in vec3 iEnd;
layout(location=3) in float iWidth; layout(location=4) in vec4 iColor; layout(location=5) in float iStyle;
uniform mat4 uViewProj; uniform vec3 uCamera;
out float vT,vFacing; out vec3 vNormal; out vec4 vColor;
void main(){
  vec3 d=iEnd-iStart; float len=length(d); vec3 f=normalize(d);
  vec3 helper=abs(f.y)<.9?vec3(0,1,0):vec3(1,0,0);
  vec3 u=normalize(cross(f,helper)),v=cross(f,u);
  vec3 radial=normalize(u*aPos.x+v*aPos.z);
  vec3 p=iStart+f*(len*aPos.y)+radial*iWidth;
  vNormal=radial;vT=aPos.y;vFacing=abs(dot(radial,normalize(uCamera-p)));vColor=iColor;
  gl_Position=uViewProj*vec4(p,1.0);
}`;
const beamFS = `#version 300 es
precision highp float;
in float vT,vFacing; in vec3 vNormal; in vec4 vColor; out vec4 outColor;
uniform float uTime;
void main(){
  float ends=smoothstep(0.0,.02,vT)*(1.0-smoothstep(.98,1.0,vT));
  float flow=.86+.14*sin(vT*52.0-uTime*18.0);
  float a=ends*vColor.a*flow*(.38+.62*vFacing);
  outColor=vec4(vColor.rgb*(.8+vFacing*.5)*a,a);
}`;

const particleVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 iPos; layout(location=1) in float iSize; layout(location=2) in vec4 iColor;
uniform mat4 uViewProj; uniform float uPixelScale; out vec4 vColor;
void main(){gl_Position=uViewProj*vec4(iPos,1.0);gl_PointSize=clamp(iSize*uPixelScale/max(gl_Position.w,.1),1.0,512.0);vColor=iColor;}`;
const particleFS = `#version 300 es
precision highp float; in vec4 vColor; out vec4 outColor;
void main(){vec2 p=gl_PointCoord-.5;float r=length(p);float a=exp(-r*r*18.0)*(1.0-smoothstep(.42,.5,r));outColor=vec4(vColor.rgb*a*vColor.a,a*vColor.a);}`;

const shieldVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aUv;
uniform mat4 uViewProj,uModel; out vec3 vWorld,vNormal; out vec2 vUv;
void main(){vec4 w=uModel*vec4(aPos,1.0);vWorld=w.xyz;vNormal=normalize(mat3(uModel)*aNormal);vUv=aUv;gl_Position=uViewProj*w;}`;
const shieldFS = `#version 300 es
precision highp float;
in vec3 vWorld,vNormal; in vec2 vUv; out vec4 outColor;
uniform vec3 uCamera,uColor; uniform float uTime,uOpacity,uSeed;
void main(){
  vec3 n=normalize(vNormal),v=normalize(uCamera-vWorld);
  float fres=pow(1.0-abs(dot(n,v)),2.2);
  float flow=sin(vUv.x*46.0+vUv.y*13.0-uTime*2.2+uSeed)*.5+.5;
  float arcs=pow(max(0.0,sin(vUv.y*34.0+sin(vUv.x*18.0+uTime*.8)*1.8)),18.0);
  float scan=exp(-pow(fract(vUv.y-uTime*.07+uSeed)-.5,2.0)*90.0);
  float a=uOpacity*(.035+fres*.62+flow*.055+arcs*.20+scan*.12);
  vec3 c=uColor*(.65+fres*1.8+arcs*.9+scan*.7);
  outColor=vec4(c*a,a);
}`;

const postVS = `#version 300 es
precision highp float; out vec2 vUv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.0-1.0,0,1);}`;
const brightFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 outColor; uniform sampler2D uTex;
void main(){vec3 c=texture(uTex,vUv).rgb;float b=max(max(c.r,c.g),c.b);float k=smoothstep(.95,2.0,b);outColor=vec4(c*k,1);}`;
const blurFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 outColor; uniform sampler2D uTex; uniform vec2 uDir;
void main(){vec3 c=texture(uTex,vUv).rgb*.227027;c+=texture(uTex,vUv+uDir*1.384615).rgb*.316216;c+=texture(uTex,vUv-uDir*1.384615).rgb*.316216;c+=texture(uTex,vUv+uDir*3.230769).rgb*.070270;c+=texture(uTex,vUv-uDir*3.230769).rgb*.070270;outColor=vec4(c,1);}`;
const compositeFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 outColor; uniform sampler2D uScene,uBloom; uniform vec2 uTexel;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.0,1.0);}
void main(){
  vec3 c=texture(uScene,vUv).rgb;
  vec3 n=texture(uScene,vUv+vec2(uTexel.x,0)).rgb+texture(uScene,vUv-vec2(uTexel.x,0)).rgb+texture(uScene,vUv+vec2(0,uTexel.y)).rgb+texture(uScene,vUv-vec2(0,uTexel.y)).rgb;
  vec3 e=texture(uScene,vUv).rgb;
  float lc=max(max(e.r,e.g),e.b),ln=max(max(n.r,n.g),n.b);
  c=mix(c,(c*4.0+n)*.2,smoothstep(.18,.65,ln-lc)*.32);
  c+=texture(uBloom,vUv).rgb*.22;
  float vig=1.0-.20*pow(length((vUv-.5)*vec2(1.05,1.0)),1.7);
  c*=vig; c=aces(c*1.12); c=pow(c,vec3(1.0/2.2));
  outColor=vec4(c,1);
}`;

function compile(type,src){
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)+'\n'+src);
  return s;
}
function program(vs,fs){
  const p=gl.createProgram(); gl.attachShader(p,compile(gl.VERTEX_SHADER,vs)); gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u={}; const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
  for(let i=0;i<n;i++){const info=gl.getActiveUniform(p,i);u[info.name]=gl.getUniformLocation(p,info.name);}
  return {p,u};
}
const progSolid=program(solidVS,solidFS), progBG=program(bgVS,bgFS), progStar=program(starVS,starFS);
const progBeam=program(beamVS,beamFS), progParticle=program(particleVS,particleFS), progShield=program(shieldVS,shieldFS);
const progBright=program(postVS,brightFS), progBlur=program(postVS,blurFS), progComposite=program(postVS,compositeFS);

// ---------------------------------------------------------------------------
// Geometry builders. Cuboids are greedy meshes of the common one-unit voxel
// grid; the surface shader retains the grid at every distance.
// ---------------------------------------------------------------------------
class Builder {
  constructor(){this.a=[];}
  box(x,y,z,w,h,d,color,em=0,spec=.34,q=null){
    const c=Array.isArray(color)?color:hexColor(color);
    this.a.push(x,y,z,w,h,d,c[0],c[1],c[2],em,spec,...(q||quatIdentity()));
  }
  append(other,dx=0,dy=0,dz=0){
    const a=other.a;
    for(let i=0;i<a.length;i+=15) this.box(a[i]+dx,a[i+1]+dy,a[i+2]+dz,a[i+3],a[i+4],a[i+5],[a[i+6],a[i+7],a[i+8]],a[i+9],a[i+10],[a[i+11],a[i+12],a[i+13],a[i+14]]);
  }
}
function panelColor(seed,base=C.shell){
  const f=.88+hash(seed)*.20;
  return [base[0]*f,base[1]*f,base[2]*f];
}
function addCylinderZ(b,cx,cy,z0,z1,r,color,em=0,inner=0,step=8){
  for(let y=-r;y<r;y+=step){
    const yy=y+step*.5, hw=Math.sqrt(Math.max(0,r*r-yy*yy));
    if(hw<step*.25) continue;
    const outer=Math.floor(hw/step)*step;
    if(inner>0){
      const ih=Math.sqrt(Math.max(0,inner*inner-yy*yy));
      const inw=Math.floor(ih/step)*step;
      if(inw>0){
        if(outer>inw) b.box(cx-(outer+inw)/2,yy+step*.5,(z0+z1)/2,outer-inw,step,z1-z0,color,em);
        if(outer>inw) b.box(cx+(outer+inw)/2,yy+step*.5,(z0+z1)/2,outer-inw,step,z1-z0,color,em);
      } else b.box(cx,yy+step*.5,(z0+z1)/2,outer*2,step,z1-z0,color,em);
    }else b.box(cx,yy+step*.5,(z0+z1)/2,outer*2,step,z1-z0,color,em);
  }
}
function addCylinderY(b,cx,y0,y1,cz,r,color,em=0,inner=0,step=8){
  for(let z=-r;z<r;z+=step){
    const zz=z+step*.5, hw=Math.sqrt(Math.max(0,r*r-zz*zz));
    if(hw<step*.25) continue;
    const outer=Math.floor(hw/step)*step;
    if(inner>0){
      const ih=Math.sqrt(Math.max(0,inner*inner-zz*zz)); const inw=Math.floor(ih/step)*step;
      if(inw>0){
        if(outer>inw)b.box(cx-(outer+inw)/2,(y0+y1)/2,cz+zz+step*.5,outer-inw,y1-y0,step,color,em);
        if(outer>inw)b.box(cx+(outer+inw)/2,(y0+y1)/2,cz+zz+step*.5,outer-inw,y1-y0,step,color,em);
      }else b.box(cx,(y0+y1)/2,cz+zz+step*.5,outer*2,y1-y0,step,color,em);
    }else b.box(cx,(y0+y1)/2,cz+zz+step*.5,outer*2,y1-y0,step,color,em);
  }
}
function addArc(b,cx,cy,cz,r,y,w,h,d,color,em=0,start=0,end=TAU,segments=24){
  for(let i=0;i<segments;i++){
    const a=start+(end-start)*(i+.5)/segments;
    const q=quatAxis([0,1,0],-a);
    b.box(cx+Math.cos(a)*r,cy,cz+Math.sin(a)*r,w,h,d,color,em,.4,q);
  }
}

function buildCraftInto(b,ox=0,oy=0,oz=0,seed=1){
  const shell=panelColor(seed,C.shell2), light=panelColor(seed+2,C.light);
  b.box(ox,oy+2,oz-7,10,7,18,shell);
  b.box(ox,oy+1,oz-18,6,5,8,light);
  b.box(ox,oy+3,oz-11,6,2,5,C.cyan,1.5);
  b.box(ox-10,oy,oz+1,10,3,12,shell,0,.4,quatAxis([0,1,0],-.15));
  b.box(ox+10,oy,oz+1,10,3,12,shell,0,.4,quatAxis([0,1,0],.15));
  b.box(ox,oy-1,oz+10,8,5,6,C.dark);
  b.box(ox-4,oy,oz+14,3,3,3,C.cyan,2.2);
  b.box(ox+4,oy,oz+14,3,3,3,C.cyan,2.2);
  b.box(ox,oy+6,oz+2,2,4,8,C.mid);
}

function buildFlagship(){
  const b=new Builder();
  const sections=[
    [-540,48,34],[-500,68,42],[-440,88,50],[-370,103,56],[-290,113,60],[-200,120,63],[-100,125,65],
    [0,126,66],[100,120,64],[200,112,60],[300,100,54],[390,84,46],[470,66,38],[520,50,31]
  ];
  for(let i=0;i<sections.length-1;i++){
    const [z0,w0,h0]=sections[i],[z1,w1,h1]=sections[i+1];
    const z=(z0+z1)/2,d=z1-z0,w=Math.min(w0,w1)*2,h=Math.min(h0,h1)*2;
    b.box(0,0,z,w,h,d,panelColor(i*3,C.shell));
    b.box(0,0,z+1,w+3,5,d-2,C.dark);
    b.box(0,h/2+2,z,w*.78,4,d-5,panelColor(i*3+1,C.shell2));
    b.box(-w/2-2,4,z,4,Math.max(12,h*.45),d-6,panelColor(i*3+2,C.mid));
    b.box(w/2+2,4,z,4,Math.max(12,h*.45),d-6,panelColor(i*3+2,C.mid));
    b.box(-w*.27,-h/2-7,z,w*.28,14,d-7,C.dark);
    b.box(w*.27,-h/2-7,z,w*.28,14,d-7,C.dark);
    // Broad armour belts are deliberately quiet, but their recessed panels,
    // ribs and service seams keep close passes legible instead of featureless.
    for(const side of [-1,1]){
      b.box(side*(w/2+1.2),h*.12,z,2,h*.44,d*.58,C.dark);
      b.box(side*(w/2+2.3),h*.30,z,2,3,d*.66,C.shell2);
      b.box(side*(w/2+2.3),-h*.20,z,2,2,d*.48,C.mid);
      b.box(side*(w/2+2.5),h*.12,z-d*.31,2,h*.50,3,C.light);
      b.box(side*(w/2+2.5),h*.12,z+d*.31,2,h*.50,3,C.mid);
      if(i%2===0)b.box(side*(w/2+3.1),h*.20,z,1,1,d*.34,C.cyan,.48);
    }
    if(i%2===0){
      b.box(-w*.31,h/2+4.4,z,2,1,d-12,C.cyan,.55);
      b.box(w*.31,h/2+4.4,z,2,1,d-12,C.cyan,.55);
    }
  }
  // Long ventral keel and layered abdominal ribs.
  b.box(0,-58,20,54,22,720,C.dark);
  b.box(0,-72,-40,30,12,560,C.mid);
  for(let z=-300;z<=380;z+=54){
    b.box(0,-82,z,94,8,10,C.shell2);
    b.box(-48,-65,z,8,30,12,C.mid);
    b.box(48,-65,z,8,30,12,C.mid);
  }
  // Bow fork: two heavy stepped prongs around the axial cannon.
  for(let side of [-1,1]){
    for(let z=-610;z<-300;z+=38){
      const u=(z+610)/310, x=side*(48+u*54), w=Math.round(38-u*16), y=8+u*8;
      b.box(x,y,z+19,w,34+u*12,38,panelColor(z+side*9,C.shell2));
      b.box(x,y+19,z+19,w*.7,5,30,C.light);
      b.box(x,y+22,z+19,4,2,24,C.deep);
      b.box(x-side*4,y-17,z+19,6,8,30,C.dark);
    }
    b.box(side*106,18,-325,26,50,70,C.shell);
    b.box(side*106,45,-325,12,6,48,C.cyan,.8);
  }
  // Broad side wings / outriggers, with deep separations.
  for(let side of [-1,1]){
    for(let i=0;i<7;i++){
      const z=-220+i*82, x=side*(142+i*3), w=64-i*3;
      b.box(x,8,z,w,24,74,panelColor(i*7+side,C.shell2));
      b.box(x+side*8,22,z,w*.72,7,60,C.shell);
      b.box(x-side*8,-5,z,10,12,58,C.dark);
      b.box(x,33,z,w*.42,4,42,C.mid);
      for(let k=0;k<3;k++)b.box(x-w*.22+k*w*.22,35.5,z,3,2,30,C.deep);
      if(i%2===0)b.box(x+side*(w*.32),35,z,2,2,30,C.cyan,.7);
    }
    // Side hangar mouth, recessed and framed.
    b.box(side*127,-8,188,5,42,112,C.deep);
    b.box(side*131,18,188,7,7,122,C.light);
    b.box(side*131,-34,188,7,7,122,C.mid);
    for(let z=140;z<=238;z+=24)b.box(side*132,-8,z,7,42,5,C.shell2);
    b.box(side*128,-8,188,2,28,92,C.dark);
    b.box(side*130,-8,188,2,3,82,C.cyan,1.1);
  }
  // Upper citadel: terraced, quiet large surfaces with a few bright seams.
  const upper=[[-210,92,34],[-140,108,42],[-60,116,48],[30,112,50],[120,100,46],[220,82,38],[310,64,30]];
  for(let i=0;i<upper.length-1;i++){
    const [z0,w0,h0]=upper[i],[z1,w1,h1]=upper[i+1],z=(z0+z1)/2,mw=Math.min(w0,w1),len=z1-z0;
    b.box(0,72+h0/2,z,mw*2,h0,len-3,panelColor(i*11,C.shell));
    b.box(0,72+h0+2,z,mw*1.35,4,len-8,C.shell2);
    b.box(-mw*.36,72+h0+4.5,z,2,1,len-15,C.cyan,.65);
    b.box(mw*.36,72+h0+4.5,z,2,1,len-15,C.cyan,.65);
    b.box(0,72+h0+4.15,z,mw*.92,1,len*.42,C.dark);
    b.box(0,72+h0+4.7,z+len*.12,mw*.56,1,len*.18,C.shell);
    for(const side of [-1,1]){
      b.box(side*(mw+1),72+h0*.52,z,2,h0*.48,len*.56,C.dark);
      b.box(side*(mw+2),72+h0*.72,z,2,3,len*.62,C.shell2);
      b.box(side*(mw+2.4),72+h0*.50,z-len*.29,2,h0*.62,3,C.light);
      b.box(side*(mw+2.4),72+h0*.50,z+len*.29,2,h0*.62,3,C.mid);
      if(i%2===1)b.box(side*(mw+3),72+h0*.60,z,1,1,len*.25,C.cyan,.55);
    }
  }
  b.box(0,139,40,44,24,170,C.dark);
  b.box(0,153,20,30,6,120,C.shell2);
  b.box(0,160,5,8,16,54,C.light);
  b.box(0,170,-20,3,12,3,C.cyan,2);
  // Axial beam cannon: largest weapon, stepped barrel and deep muzzle.
  addCylinderZ(b,0,0,-330,-190,48,C.shell2,0,0,8);
  addCylinderZ(b,0,0,-560,-330,27,C.dark,0,0,8);
  addCylinderZ(b,0,0,-620,-560,22,C.shell,0,0,8);
  addCylinderZ(b,0,0,-650,-620,31,C.mid,0,16,8);
  addCylinderZ(b,0,0,-420,-400,34,C.shell2,0,27,8);
  addCylinderZ(b,0,0,-380,-360,38,C.mid,0,30,8);
  addCylinderZ(b,0,0,-340,-325,43,C.dark,0,34,8);
  b.box(0,0,-651,24,24,4,C.cyan,2.8);
  for(let side of [-1,1]){
    b.box(side*24,0,-455,4,5,190,C.cyan,.8);
    b.box(side*31,0,-270,6,8,100,C.light);
  }
  // Engine gallery and nine recessed nozzles.
  b.box(0,0,505,168,92,92,C.dark);
  b.box(0,0,552,142,76,18,C.shell2);
  const engines=[];
  for(let row=0;row<3;row++) for(let col=0;col<3;col++){
    const x=(col-1)*48,y=(row-1)*28,z=568;
    addCylinderZ(b,x,y,z,z+30,22,C.mid,0,14,6);
    addCylinderZ(b,x,y,z+30,z+34,16,C.deep,0,0,6);
    b.box(x,y,z+35,18,18,3,C.cyan,2.5);
    b.box(x,y,z+37,9,9,2,C.white,3.2);
    engines.push([x,y,z+38]);
  }
  // Pulse turret batteries.
  const turrets=[];
  for(let side of [-1,1]){
    for(let i=0;i<7;i++){
      const z=-250+i*92, x=side*(i<4?92:78), y=i<4?69:112;
      b.box(x,y+4,z,14,8,14,C.dark);
      b.box(x,y+10,z,10,6,12,C.shell2);
      b.box(x-4,y+11,z-12,3,3,24,C.light);
      b.box(x+4,y+11,z-12,3,3,24,C.light);
      b.box(x-4,y+11,z-25,3,3,2,C.cyan,1.4);
      b.box(x+4,y+11,z-25,3,3,2,C.cyan,1.4);
      turrets.push([x,y+11,z-26]);
    }
  }
  // Dorsal sensor spires and greeble clusters.
  for(let i=0;i<10;i++){
    const z=-160+i*47, side=i%2?1:-1;
    b.box(side*34,145+(i%3)*5,z,8,14+(i%3)*6,10,C.mid);
    b.box(side*34,154+(i%3)*8,z,3,3,3,i%3?C.cyan:C.warm,1.5);
  }
  return {b,engines,turrets,muzzle:[0,0,-653],bounds:[210,190,650]};
}

function buildGuardian(){
  const b=new Builder(), engines=[], ciws=[];
  const sec=[[-92,18,14],[-70,26,19],[-30,30,22],[20,29,21],[65,23,17],[90,16,13]];
  for(let i=0;i<sec.length-1;i++){
    const [z0,w0,h0]=sec[i],[z1,w1,h1]=sec[i+1],z=(z0+z1)/2;
    b.box(0,0,z,Math.min(w0,w1)*2,Math.min(h0,h1)*2,z1-z0,panelColor(i*5,C.shell2));
    b.box(0,Math.min(h0,h1)+2,z,Math.min(w0,w1)*1.4,4,z1-z0-4,C.shell);
    b.box(0,0,z+1,Math.min(w0,w1)*2+3,4,z1-z0-2,C.dark);
  }
  for(let side of [-1,1]){
    b.box(side*30,2,-12,24,12,66,C.shell);
    b.box(side*39,9,-25,12,5,34,C.light);
    b.box(side*27,-9,25,12,12,30,C.dark);
    for(let i=0;i<3;i++){
      const z=-40+i*38;
      b.box(side*25,18,z,9,6,9,C.dark);
      b.box(side*25,22,z-7,3,3,16,C.light);
      b.box(side*25,22,z-16,3,3,2,C.warm,1.2);
      ciws.push([side*25,22,z-17]);
    }
  }
  b.box(0,28,5,18,12,44,C.mid);
  b.box(0,36,0,10,4,26,C.cyan,.7);
  b.box(0,0,89,46,34,16,C.dark);
  for(let x of [-15,0,15]){
    addCylinderZ(b,x,0,94,108,10,C.mid,0,6,4);
    b.box(x,0,109,9,9,3,C.cyan,2.1); b.box(x,0,111,4,4,2,C.white,2.8); engines.push([x,0,112]);
  }
  return {b,engines,ciws,bounds:[48,50,112]};
}

function buildVanguard(){
  const b=new Builder(), engines=[], missiles=[];
  const sec=[[-104,10,9],[-82,15,13],[-45,17,15],[0,18,15],[50,16,13],[88,12,10]];
  for(let i=0;i<sec.length-1;i++){
    const [z0,w0,h0]=sec[i],[z1,w1,h1]=sec[i+1],z=(z0+z1)/2;
    b.box(0,0,z,Math.min(w0,w1)*2,Math.min(h0,h1)*2,z1-z0,panelColor(i*9,C.shell));
    b.box(0,Math.min(h0,h1)+1,z,Math.min(w0,w1)*1.2,3,z1-z0-3,C.light);
  }
  for(let side of [-1,1]){
    b.box(side*28,0,-15,30,14,116,C.dark);
    b.box(side*31,8,-15,26,4,108,C.shell2);
    for(let row=0;row<2;row++) for(let i=0;i<6;i++){
      const z=-62+i*18,y=row*8-4;
      b.box(side*31,y,z,24,6,13,C.deep);
      b.box(side*31,y,z-1,18,3,9,C.mid);
      b.box(side*31,y,z-7,4,4,4,row?C.warm:C.cyan,.45);
      if(i%2===0)missiles.push([side*31,y,z-9]);
    }
    b.box(side*18,12,35,8,12,30,C.shell2);
  }
  b.box(0,0,98,38,26,18,C.dark);
  for(let x of [-11,11]){
    addCylinderZ(b,x,0,104,117,8,C.mid,0,5,4);
    b.box(x,0,118,7,7,3,C.blue,2); b.box(x,0,120,3,3,2,C.white,2.8); engines.push([x,0,121]);
  }
  return {b,engines,missiles,bounds:[48,34,122]};
}

function buildBridge(){
  const b=new Builder();
  b.box(0,-3,0,132,6,132,C.floor);
  b.box(0,1,0,24,2,120,C.mid);
  b.box(-11,2.2,0,2,1,112,C.cyan,.8); b.box(11,2.2,0,2,1,112,C.cyan,.8);
  // Terraced side galleries.
  for(let side of [-1,1]){
    for(let level=0;level<3;level++){
      const x=side*(38+level*9),y=7+level*10;
      b.box(x,y,8,26,5,104,C.interior);
      b.box(x-side*12,y+3,8,2,5,104,C.mid);
      b.box(x-side*12,y+6,8,2,1,104,C.cyan,.55);
      for(let z=-38;z<=48;z+=22){
        b.box(x,y+5,z,12,7,10,C.dark);
        b.box(x,y+9,z-1,10,1,7,C.cyan,.78,.5,quatAxis([1,0,0],-.22));
        b.box(x,y+15,z+3,8,10,2,C.mid);
        b.box(x,y+15,z+1.8,6,7,1,C.blue,.62);
      }
    }
    b.box(side*61,29,0,8,58,132,C.dark);
    for(let z=-52;z<=52;z+=26)b.box(side*55,29,z,5,48,6,C.mid);
  }
  // Command dais and suspended display lattice.
  b.box(0,5,-12,38,7,34,C.dark);
  b.box(0,10,-12,28,4,26,C.shell2);
  b.box(0,15,-12,16,4,16,C.mid);
  for(let x of [-20,20]) for(let z of [-26,2]) b.box(x,7,z,4,14,4,C.light);
  for(let i=0;i<4;i++){
    const y=25+i*6, w=42-i*6,d=26-i*3;
    b.box(0,y,-14,w,1,1,C.cyan,1.0);
    b.box(0,y,-14,1,1,d,C.cyan,1.0);
    b.box(0,y,-14,w,1,d,C.blue,.10);
  }
  // Window frame: broad forward opening and crossing beams.
  b.box(0,5,-65,124,7,7,C.mid); b.box(0,57,-65,132,8,8,C.dark);
  b.box(-61,31,-65,9,52,8,C.shell2); b.box(61,31,-65,9,52,8,C.shell2);
  b.box(0,49,-64,112,3,3,C.cyan,.75);
  for(let z of [-42,8,48]){
    b.box(0,56,z,122,7,8,C.dark);
    b.box(0,52,z,108,2,3,C.blue,.45);
  }
  // Foreground equipment deliberately clips the edge on the camera path.
  for(let side of [-1,1]){
    b.box(side*52,16,48,18,28,18,C.deep);
    b.box(side*52,31,48,14,2,12,C.cyan,1.0);
  }
  return b;
}

function buildCore(){
  const b=new Builder();
  b.box(0,-4,0,252,8,252,C.floor);
  for(let side of [-1,1]){
    b.box(side*124,125,0,8,250,252,C.dark);
    b.box(0,125,side*124,252,250,8,C.dark);
    for(let y=25;y<=225;y+=50){
      b.box(side*118,y,0,10,10,240,C.mid);
      b.box(0,y,side*118,240,10,10,C.mid);
    }
  }
  // Five huge open galleries.
  for(let level=0;level<5;level++){
    const y=24+level*47, r=83+level*3;
    addArc(b,0,y,0,r,0,24,5,13,C.interior,0,-Math.PI*.15,Math.PI*1.18,18);
    addArc(b,0,y,0,r,0,24,5,13,C.interior,0,Math.PI*.55,Math.PI*1.05,12);
    addArc(b,0,y+5,0,r+10,0,2,2,10,C.cyan,.45,0,TAU,32);
    for(let k=0;k<6;k++){
      const a=k*TAU/6+level*.2;
      b.box(Math.cos(a)*r,y-8,Math.sin(a)*r,8,16,8,C.mid);
    }
  }
  // Central voxel reactor: dark cage, luminous heart, nested rings.
  addCylinderY(b,0,8,242,0,36,C.dark,0,24,8);
  addCylinderY(b,0,18,232,0,21,C.blue,1.35,0,7);
  for(let y=24;y<=225;y+=34){
    addArc(b,0,y,0,31,0,11,7,9,C.shell2,0,0,TAU,12);
    addArc(b,0,y+3,0,25,0,3,2,4,C.cyan,1.4,0,TAU,16);
  }
  for(let i=0;i<8;i++){
    const a=i*TAU/8;
    for(let y of [48,126,204]){
      const q=quatAxis([0,1,0],-a),r=79;
      b.box(Math.cos(a)*r,y,Math.sin(a)*r,76,12,14,C.mid,0,.45,q);
      b.box(Math.cos(a)*118,y,Math.sin(a)*118,18,26,22,C.shell2);
      b.box(Math.cos(a)*55,y+7,Math.sin(a)*55,28,2,3,C.cyan,.8,.4,q);
    }
  }
  // High recesses and vertical light seams.
  for(let side of [-1,1]) for(let z=-84;z<=84;z+=42){
    b.box(side*116,165,z,4,90,18,C.deep);
    b.box(side*113,165,z,2,74,3,C.blue,.9);
  }
  return b;
}
function buildRing(radius,y,color,segments=28){
  const b=new Builder();
  for(let i=0;i<segments;i++){
    const a=i*TAU/segments,q=quatAxis([0,1,0],-a);
    b.box(Math.cos(a)*radius,y,Math.sin(a)*radius,10,5,7,color,.35,.5,q);
    if(i%4===0)b.box(Math.cos(a)*radius,y+4,Math.sin(a)*radius,4,3,4,C.cyan,1.4);
  }
  return b;
}

function buildHangar(){
  const b=new Builder();
  b.box(0,-3,0,112,6,382,C.floor);
  b.box(0,73,0,116,6,382,C.dark);
  for(let side of [-1,1]){
    b.box(side*56,35,0,7,70,382,C.dark);
    b.box(side*52,8,0,3,3,372,C.cyan,.85);
    b.box(side*52,56,0,3,2,372,C.blue,.6);
    for(let z=-160;z<=160;z+=48){
      b.box(side*52,20,z,4,34,34,C.deep);
      b.box(side*49,39,z,7,5,38,C.mid);
      b.box(side*49,3,z,7,5,38,C.shell2);
      b.box(side*46,20,z-18,8,34,4,C.mid);
      const craft=new Builder(); buildCraftInto(craft,0,0,0,Math.abs(z)+side*7);
      b.append(craft,side*35,10,z);
      // Abstract maintenance arms, no humanoid machinery.
      b.box(side*43,31,z+12,18,5,5,C.shell2);
      b.box(side*34,26,z+12,5,14,5,C.mid);
      b.box(side*34,20,z+12,10,3,3,C.cyan,.5);
    }
  }
  for(let z of [-120,-24,72,150]){
    b.box(0,52,z,110,8,12,C.mid);
    b.box(0,47,z,100,2,4,C.cyan,.8);
    b.box(-48,35,z,7,34,9,C.dark); b.box(48,35,z,7,34,9,C.dark);
  }
  // Entrance and second-depth portal.
  b.box(0,37,-191,120,10,9,C.shell2); b.box(-57,20,-191,8,44,9,C.mid); b.box(57,20,-191,8,44,9,C.mid);
  b.box(0,37,191,120,10,9,C.mid); b.box(-57,20,191,8,44,9,C.shell2); b.box(57,20,191,8,44,9,C.shell2);
  b.box(0,20,194,98,34,3,C.blue,1.5);
  b.box(0,2,0,22,1,370,C.mid);
  for(let z=-180;z<=180;z+=12){b.box(-10,2.6,z,2,1,5,C.cyan,.75);b.box(10,2.6,z,2,1,5,C.cyan,.75);}
  return b;
}

function buildCorridor(){
  const b=new Builder();
  b.box(0,-3,0,112,6,366,C.floor);
  b.box(0,77,0,116,6,366,C.dark);
  for(let side of [-1,1]){
    b.box(side*55,37,0,7,74,366,C.dark);
    b.box(side*50,6,0,3,3,356,C.warm,.75);
    for(let z=-144;z<=144;z+=48){
      // Tall loading cassettes.
      b.box(side*33,27,z,24,50,26,C.deep);
      b.box(side*33,53,z,28,5,30,C.shell2);
      b.box(side*33,3,z,28,5,30,C.mid);
      b.box(side*20,27,z,3,38,18,C.blue,1.0);
      for(let y=12;y<=44;y+=8)b.box(side*18.5,y,z,2,3,14,C.cyan,.55);
      b.box(side*45,37,z,7,70,8,C.mid);
      b.box(side*45,72,z,16,5,12,C.shell2);
    }
  }
  for(let z=-162;z<=162;z+=45){
    b.box(0,72,z,108,8,9,C.mid);
    b.box(-47,37,z,8,70,9,C.shell2); b.box(47,37,z,8,70,9,C.shell2);
    b.box(0,68,z,92,2,3,C.warm,.65);
  }
  b.box(0,37,181,108,70,8,C.deep);
  b.box(0,37,177,82,52,3,C.blue,1.7);
  b.box(0,37,175,58,34,2,C.cyan,1.9);
  return b;
}

// ---------------------------------------------------------------------------
// GPU mesh helpers
// ---------------------------------------------------------------------------
const cubeVertices=new Float32Array([
  // front -Z
  -.5,-.5,-.5, 0,0,-1,  .5,-.5,-.5, 0,0,-1,  .5,.5,-.5, 0,0,-1, -.5,.5,-.5, 0,0,-1,
  // back +Z
  .5,-.5,.5, 0,0,1, -.5,-.5,.5, 0,0,1, -.5,.5,.5, 0,0,1, .5,.5,.5, 0,0,1,
  // left -X
  -.5,-.5,.5, -1,0,0, -.5,-.5,-.5, -1,0,0, -.5,.5,-.5, -1,0,0, -.5,.5,.5, -1,0,0,
  // right +X
  .5,-.5,-.5, 1,0,0, .5,-.5,.5, 1,0,0, .5,.5,.5, 1,0,0, .5,.5,-.5, 1,0,0,
  // top +Y
  -.5,.5,-.5, 0,1,0, .5,.5,-.5, 0,1,0, .5,.5,.5, 0,1,0, -.5,.5,.5, 0,1,0,
  // bottom -Y
  -.5,-.5,.5, 0,-1,0, .5,-.5,.5, 0,-1,0, .5,-.5,-.5, 0,-1,0, -.5,-.5,-.5, 0,-1,0
]);
const cubeIndices=new Uint16Array([
  0,1,2,0,2,3, 4,5,6,4,6,7, 8,9,10,8,10,11, 12,13,14,12,14,15, 16,17,18,16,18,19, 20,21,22,20,22,23
]);
function makeMesh(builder, dynamic=false, capacity=0){
  const vao=gl.createVertexArray(); gl.bindVertexArray(vao);
  const vb=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,vb); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(cubeVertices),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,cubeIndices,gl.STATIC_DRAW);
  const inst=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,inst);
  const data=builder?new Float32Array(builder.a):new Float32Array(capacity*15);
  gl.bufferData(gl.ARRAY_BUFFER,data,dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
  const stride=60;
  for(const [loc,size,off] of [[2,3,0],[3,3,12],[4,3,24],[5,2,36],[6,4,44]]){
    gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride,off);gl.vertexAttribDivisor(loc,1);
  }
  gl.bindVertexArray(null);
  return {vao,inst,count:builder?builder.a.length/15:0,capacity:capacity|| (builder?builder.a.length/15:0)};
}
function updateMesh(mesh,data,count){
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.inst);
  if(data.length>mesh.capacity*15){mesh.capacity=data.length/15;gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);}
  else gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
  mesh.count=count;
}

// Unit sphere for transparent shields.
function makeSphere(lon=40,lat=20){
  const p=[],n=[],uv=[],idx=[];
  for(let y=0;y<=lat;y++)for(let x=0;x<=lon;x++){
    const u=x/lon,v=y/lat,a=u*TAU,b=v*Math.PI;
    const nx=Math.sin(b)*Math.cos(a),ny=Math.cos(b),nz=Math.sin(b)*Math.sin(a);
    p.push(nx,ny,nz);n.push(nx,ny,nz);uv.push(u,v);
  }
  for(let y=0;y<lat;y++)for(let x=0;x<lon;x++){
    const a=y*(lon+1)+x,b=a+lon+1;idx.push(a,b,a+1,b,b+1,a+1);
  }
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(p),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  const nb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,nb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(n),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,0,0);
  const ub=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ub);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(uv),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,0,0);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
  gl.bindVertexArray(null);return {vao,count:idx.length};
}

function makeQuad(kind){
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const inst=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,inst);
  const stride=8,cap=20000;gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(cap*stride),gl.DYNAMIC_DRAW);
  for(const [loc,size,off] of [[0,3,0],[1,1,12],[2,4,16]]){
    gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride*4,off*4);
  }
  gl.bindVertexArray(null);return {vao,inst,cap,stride,count:0};
}
function makeBeamTube(){
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const seg=10,pos=[],idx=[];
  for(let i=0;i<=seg;i++){const a=i/seg*TAU,c=Math.cos(a),s=Math.sin(a);pos.push(c,0,s,c,1,s);}
  for(let i=0;i<seg;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pos),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
  const inst=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,inst);
  const stride=12,cap=5000;gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(cap*stride),gl.DYNAMIC_DRAW);
  for(const [loc,size,off] of [[1,3,0],[2,3,12],[3,1,24],[4,4,28],[5,1,44]]){
    gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride*4,off*4);gl.vertexAttribDivisor(loc,1);
  }
  gl.bindVertexArray(null);return {vao,inst,cap,stride,count:0,indices:idx.length};
}


// ---------------------------------------------------------------------------
// Scene assets and fleet
// ---------------------------------------------------------------------------
const assets={
  flagship:buildFlagship(), guardian:buildGuardian(), vanguard:buildVanguard(),
  bridge:buildBridge(), core:buildCore(), hangar:buildHangar(), corridor:buildCorridor(),
  ring1:buildRing(48,0,C.shell2), ring2:buildRing(63,0,C.mid), ring3:buildRing(78,0,C.dark),
  craft:(()=>{const b=new Builder();buildCraftInto(b);return b;})()
};
const mesh={
  flagship:makeMesh(assets.flagship.b), guardian:makeMesh(assets.guardian.b), vanguard:makeMesh(assets.vanguard.b),
  bridge:makeMesh(assets.bridge), core:makeMesh(assets.core), hangar:makeMesh(assets.hangar), corridor:makeMesh(assets.corridor),
  ring1:makeMesh(assets.ring1), ring2:makeMesh(assets.ring2), ring3:makeMesh(assets.ring3), craft:makeMesh(assets.craft),
  dynamic:makeMesh(null,true,50000)
};
const sphere=makeSphere();
const beamQuad=makeBeamTube(), particleQuad=makeQuad('particle');
const emptyVAO=gl.createVertexArray();

const fleet=[];
fleet.push({type:'flagship',base:[0,0,0],phase:0,index:0,mesh:mesh.flagship,data:assets.flagship});
const guardianPos=[
  [-260,42,285],[275,72,305],[-330,-38,105],[335,-28,125],[-265,122,-75],[285,112,-55],
  [-365,28,-255],[355,38,-235],[-220,-102,405],[235,-88,425],[-425,82,435],[425,66,455],
  [-150,158,520],[165,164,535],[-305,-132,-405],[325,-118,-385]
];
const vanguardPos=[
  [-780,70,-760],[-390,120,-820],[0,60,-880],[390,130,-820],[780,80,-770],
  [-900,-40,-1040],[-540,-95,-1090],[-180,-30,-1150],[180,100,-1110],[540,-70,-1070],[900,-30,-1030],
  [-820,150,-1320],[-410,30,-1380],[20,-110,-1430],[430,80,-1370],[830,160,-1310],
  [-690,30,-390],[-720,-90,-170],[700,-80,-180],[735,65,-430]
];
guardianPos.forEach((p,i)=>fleet.push({type:'guardian',base:p,phase:hash(i+4)*TAU,index:fleet.length,mesh:mesh.guardian,data:assets.guardian}));
vanguardPos.forEach((p,i)=>fleet.push({type:'vanguard',base:p,phase:hash(i+41)*TAU,index:fleet.length,mesh:mesh.vanguard,data:assets.vanguard}));

function shipState(s,t,spread,boost){
  const micro=Math.sin(TAU*t/DURATION+s.phase), micro2=Math.sin(TAU*t/DURATION*2+s.phase*1.7);
  const out=V.norm([s.base[0],s.base[1]*.45,s.base[2]*.28]);
  const surge=boost*(s.type==='flagship'?26:48+(s.index%5)*8);
  const pos=[s.base[0]+out[0]*spread*(90+s.index%4*22)+micro*3,
             s.base[1]+out[1]*spread*55+micro2*4,
             s.base[2]+out[2]*spread*80-surge+micro2*3];
  const q=quatEuler(micro*.012+out[0]*spread*.025,micro2*.006,micro*.009);
  return {...s,pos,q,model:mat4Compose(pos,q,1)};
}

// Star field, fixed in world space for true rotational parallax.
const starCount=2400, starData=new Float32Array(starCount*7);
for(let i=0;i<starCount;i++){
  const z=hash(i*3+1)*2-1,a=hash(i*3+2)*TAU,r=3600+hash(i*3+3)*2600,s=Math.sqrt(1-z*z);
  starData.set([Math.cos(a)*s*r,z*r,Math.sin(a)*s*r,.55+hash(i+8)*.45,.68+hash(i+19)*.32,.82+hash(i+27)*.18,.7+hash(i+33)*1.8],i*7);
}
const starVAO=gl.createVertexArray();gl.bindVertexArray(starVAO);
const starVB=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,starVB);gl.bufferData(gl.ARRAY_BUFFER,starData,gl.STATIC_DRAW);
for(const [loc,size,off] of [[0,3,0],[1,3,12],[2,1,24]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,off);}
gl.bindVertexArray(null);

// ---------------------------------------------------------------------------
// Voxel asteroids. Each rock is a packed cluster of common-grid chunks; on a
// hit the chunks separate and tumble, leaving real voids instead of a sprite.
// ---------------------------------------------------------------------------
function makeAsteroid(cx,cy,cz,r,seed,hitTime,mode='random'){
  const chunks=[], step=r>70?18:14, lim=Math.ceil(r/step);
  for(let ix=-lim;ix<=lim;ix++)for(let iy=-lim;iy<=lim;iy++)for(let iz=-lim;iz<=lim;iz++){
    const x=ix*step,y=iy*step,z=iz*step;
    const noise=(hash(seed+ix*17+iy*53+iz*97)-.5)*.34;
    const d=Math.sqrt((x*x)/(r*r)+(y*y)/(r*r*.82)+(z*z)/(r*r*1.08));
    if(d>1+noise)continue;
    if(d>.78&&hash(seed+ix*31+iy*7+iz*13)<.16)continue;
    if(Math.abs(x)<step*.45&&Math.abs(y)<step*.5&&z>0&&hash(seed+iz*9)>.45)continue;
    let dir=V.norm([x+(hash(seed+ix*3)-.5)*30,y+(hash(seed+iy*5)-.5)*30,z+(hash(seed+iz*11)-.5)*30]);
    let speed=34+hash(seed+ix*7+iy*13+iz*19)*54;
    if(mode==='split'){dir=V.norm([Math.sign(x||1)*(.8+hash(seed+iy)*.5),y/r*.55+.15,z/r*.45]);speed=48+hash(seed+iz*3)*38;}
    if(mode==='missile'){dir=V.norm([x/r*.7+(hash(seed+iz)-.5),y/r*.8,z/r*.5+.35]);speed=42+hash(seed+ix*5)*45;}
    const col=hash(seed+ix*2+iy*3+iz*5);
    const base=col>.72?C.rock2:C.rock;
    chunks.push({
      p:[cx+x,cy+y,cz+z], size:[step,step,step], color:[base[0]*(.82+col*.28),base[1]*(.82+col*.28),base[2]*(.82+col*.28)],
      dir, speed, axis:V.norm([hash(seed+iy*9)-.5,hash(seed+iz*7)-.5,hash(seed+ix*3)-.5]),
      spin:.25+hash(seed+ix*11+iz*13)*1.1, hit:hitTime, seed:seed+ix*3+iy*5+iz*7
    });
  }
  return {chunks,c:[cx,cy,cz],r,hitTime,mode};
}
const fieldA=[
  makeAsteroid(-620,70,-1320,72,11,-30,'split'),
  makeAsteroid(-840,-50,-1580,48,23,-30,'random'),
  makeAsteroid(-510,-90,-1730,38,31,-30,'random'),
  makeAsteroid(-960,140,-1850,58,43,-30,'split')
];
const fieldB=[
  makeAsteroid(620,20,-1500,96,101,43.55,'split'),
  makeAsteroid(865,92,-1660,62,111,47.15,'random'),
  makeAsteroid(410,-58,-1370,48,127,48.25,'random'),
  makeAsteroid(1030,-18,-1810,70,131,54.0,'missile'),
  makeAsteroid(770,-105,-1430,34,149,49.1,'random'),
  makeAsteroid(300,95,-1570,30,157,50.2,'random')
];
// A fresh, untouched field waits far ahead for the next leg of the voyage.
const fieldC=[
  makeAsteroid(-260,110,-2380,58,211,999,'random'),
  makeAsteroid(-70,-60,-2520,42,223,999,'random'),
  makeAsteroid(190,150,-2670,68,227,999,'split'),
  makeAsteroid(430,-30,-2440,36,229,999,'random')
];

function asteroidInstance(rock,ch,t,alwaysBroken=false){
  const age=alwaysBroken?18+6*Math.sin(TAU*t/DURATION+ch.seed*.13):Math.max(0,t-ch.hit);
  const live=alwaysBroken||t>=ch.hit;
  const travel=live?(1-Math.exp(-age*.42))*ch.speed*2.0:0;
  const drift=alwaysBroken?Math.sin(TAU*t/DURATION+ch.seed)*3:0;
  const p=[ch.p[0]+ch.dir[0]*travel+drift,ch.p[1]+ch.dir[1]*travel+drift*.4,ch.p[2]+ch.dir[2]*travel];
  const q=live?quatAxis(ch.axis,ch.spin*age):quatIdentity();
  let em=.02,color=ch.color;
  if(!alwaysBroken&&live&&age<3.8){
    const localX=Math.abs(ch.p[0]-rock.c[0]),localY=Math.abs(ch.p[1]-rock.c[1]);
    const crack=rock.mode==='split'?localX<ch.size[0]*1.35:localY<ch.size[1]*1.5||localX<ch.size[0]*.8;
    if(crack){
      const g=1-age/3.8,glow=rock.mode==='missile'?[1,.42,.12]:[.28,.82,1];
      em=.02+g*2.4;color=[ch.color[0]*(1-g*.55)+glow[0]*g*.55,ch.color[1]*(1-g*.55)+glow[1]*g*.55,ch.color[2]*(1-g*.55)+glow[2]*g*.55];
    }
  }
  return {p,q,size:ch.size,color,em,spec:.12};
}

// ---------------------------------------------------------------------------
// Camera program — 76 seconds, hard cuts only where motion is carried.
// ---------------------------------------------------------------------------
const shots=[
  {a:0,b:13,name:'approach',keys:[
    [0,[330,82,480],[150,20,200],53],
    [3.4,[300,105,220],[40,28,40],50],
    [6,[380,210,-80],[0,15,-390],50],
    [7.2,[245,138,-190],[-20,42,-330],48],
    [10.4,[235,155,-505],[0,18,-590],46],
    [13,[430,220,-900],[0,10,-120],52]
  ]},
  {a:13,b:20.5,name:'bridge',keys:[
    [13,[24,42,58],[0,22,-28],58],
    [15.6,[14,38,28],[0,21,-42],55],
    [18.1,[-12,35,-2],[0,20,-62],57],
    [20.5,[-20,29,-38],[8,18,-66],59]
  ]},
  {a:20.5,b:28,name:'core',keys:[
    [20.5,[108,134,42],[0,132,0],62],
    [22.4,[96,142,-28],[0,145,0],60],
    [23.6,[72,156,-72],[0,164,0],59],
    [24.5,[82,176,-82],[0,178,0],58],
    [25.4,[92,190,-52],[0,184,0],59],
    [26.4,[96,224,-44],[0,192,0],60],
    [28,[62,240,-96],[0,186,-8],62]
  ]},
  {a:28,b:35,name:'hangar',keys:[
    [28,[27,34,-246],[0,22,95],57],
    [30.2,[18,29,-126],[0,22,150],55],
    [32.6,[-17,26,30],[0,23,178],54],
    [35,[-34,32,122],[0,24,191],56]
  ]},
  {a:35,b:41,name:'corridor',keys:[
    [35,[7,31,-174],[0,31,160],59],
    [37.1,[-6,35,-83],[0,33,178],57],
    [39.2,[5,29,18],[0,34,181],55],
    [41,[0,34,126],[0,37,181],54]
  ]},
  {a:41,b:46,name:'beam',keys:[
    [41,[170,120,-320],[300,20,-1100],52],
    [43.1,[150,105,-390],[520,22,-1430],49],
    [45.2,[190,125,-470],[620,20,-1500],47],
    [46,[250,150,-580],[650,25,-1530],50]
  ]},
  {a:46,b:50,name:'pulse',keys:[
    [46,[390,135,-905],[300,20,-1290],54],
    [47.7,[430,118,-1010],[410,15,-1380],52],
    [50,[505,150,-1160],[600,30,-1510],55]
  ]},
  {a:50,b:55,name:'missile',keys:[
    [50,[-300,112,-1015],[160,25,-1490],54],
    [52.2,[-210,92,-1190],[430,25,-1600],51],
    [55,[-90,72,-1370],[690,20,-1690],49]
  ]},
  {a:55,b:58,name:'impact',keys:[
    [55,[520,290,-1180],[650,30,-1580],49],
    [56.5,[680,360,-1260],[680,25,-1600],51],
    [58,[900,430,-1450],[650,30,-1550],54]
  ]},
  {a:58,b:67,name:'shields',keys:[
    [58,[760,270,-1660],[0,15,-40],55],
    [61,[980,355,-1450],[0,15,-20],57],
    [64,[1120,410,-650],[0,10,20],59],
    [67,[1080,390,120],[0,10,80],58]
  ]},
  {a:67,b:76,name:'loop',keys:[
    [67,[1080,390,120],[0,10,80],58],
    [69.5,[1130,400,610],[40,15,210],56],
    [72.3,[910,255,880],[120,25,330],54],
    [74.2,[590,145,690],[175,35,330],52],
    [76,[330,82,480],[150,20,200],53]
  ]}
];
function sampleKeys(keys,t){
  let i=0;while(i<keys.length-2&&t>keys[i+1][0])i++;
  const k0=keys[Math.max(0,i-1)],k1=keys[i],k2=keys[i+1],k3=keys[Math.min(keys.length-1,i+2)];
  const u=clamp((t-k1[0])/(k2[0]-k1[0]),0,1),u2=u*u,u3=u2*u;
  const herm=(a,b,c,d)=>{
    const m0=(c-a)/(k2[0]-k0[0]||1),m1=(d-b)/(k3[0]-k1[0]||1);
    return (2*u3-3*u2+1)*b+(u3-2*u2+u)*m0*(k2[0]-k1[0])+(-2*u3+3*u2)*c+(u3-u2)*m1*(k2[0]-k1[0]);
  };
  return {pos:[0,1,2].map(j=>herm(k0[1][j],k1[1][j],k2[1][j],k3[1][j])),
          target:[0,1,2].map(j=>herm(k0[2][j],k1[2][j],k2[2][j],k3[2][j])),
          fov:mix(k1[3],k2[3],smooth(0,1,u))};
}
function cameraAt(t){
  const s=shots.find(s=>t>=s.a&&t<s.b)||shots[shots.length-1];
  const c=sampleKeys(s.keys,clamp(t,s.a,s.b));
  return {...c,shot:s.name};
}

// ---------------------------------------------------------------------------
// Render targets and post processing
// ---------------------------------------------------------------------------
const floatColor=gl.getExtension('EXT_color_buffer_float');
const colorInternal=gl.RGBA8, colorType=gl.UNSIGNED_BYTE;
function makeTarget(w,h,depth=false){
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,colorInternal,w,h,0,gl.RGBA,colorType,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  let dep=null;
  if(depth){dep=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,dep);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,dep);}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return {tex,fb,dep,w,h};
}
let sceneTarget,bloomA,bloomB,renderW=1,renderH=1;
function resize(){
  const aspect=window.innerWidth/window.innerHeight;
  let w=window.innerWidth,h=window.innerHeight;
  const dpr=Math.min(window.devicePixelRatio||1,1.5,3840/w,2160/h);
  renderW=Math.max(2,Math.round(w*dpr));renderH=Math.max(2,Math.round(h*dpr));
  canvas.width=renderW;canvas.height=renderH;
  if(sceneTarget){gl.deleteTexture(sceneTarget.tex);gl.deleteFramebuffer(sceneTarget.fb);gl.deleteRenderbuffer(sceneTarget.dep);}
  if(bloomA){gl.deleteTexture(bloomA.tex);gl.deleteFramebuffer(bloomA.fb);}
  if(bloomB){gl.deleteTexture(bloomB.tex);gl.deleteFramebuffer(bloomB.fb);}
  sceneTarget=makeTarget(renderW,renderH,true);
  bloomA=makeTarget(Math.max(2,renderW>>2),Math.max(2,renderH>>2));
  bloomB=makeTarget(Math.max(2,renderW>>2),Math.max(2,renderH>>2));
}
window.addEventListener('resize',resize);resize();

// ---------------------------------------------------------------------------
// Dynamic effects and entities
// ---------------------------------------------------------------------------
let beamData=[],particleData=[],dynamicData=[],beamCount=0;
let beamCamPos=[0,0,0],beamCamForward=[0,0,-1],beamTime=0;
function addBeam(a,b,w,color,alpha=.8,style=0){
  let aa=a,bb=b;
  const da=V.dot(V.sub(a,beamCamPos),beamCamForward),db=V.dot(V.sub(b,beamCamPos),beamCamForward);
  if(da<2&&db<2)return;
  if(da<2){const k=(2-da)/(db-da);aa=V.lerp(a,b,k);}
  if(db<2){const k=(2-db)/(da-db);bb=V.lerp(b,a,k);}
  const ab=V.sub(bb,aa),den=V.dot(ab,ab)||1,u=clamp(V.dot(V.sub(beamCamPos,aa),ab)/den,0,1);
  const near=V.len(V.sub(beamCamPos,V.lerp(aa,bb,u)));
  alpha*=smooth(w*.7,w*3.2,near);
  if(alpha<.008)return;
  beamCount++;
  // Light and media are exempt from the voxel grid. Overlapping emissive
  // voxels form robust, continuously flowing beams at every camera angle.
  const len=V.len(V.sub(bb,aa));
  if(w<6.5&&len>3){
    const q=quatFromDir(V.sub(bb,aa));
    addDynamic(V.mul(V.add(aa,bb),.5),[w*1.25,w*1.25,len],color,2.2+alpha*3.8,-1,q);
  }
  const step=style===1?Math.max(1,w*.4):style===2?Math.max(1,w*.35):style===3?Math.max(1,w*.75):Math.max(1,w*.7);
  const n=style===3?0:clamp(Math.ceil(len/step),2,style===3?620:420);
  for(let i=0;i<n;i++){
    const u=n===1?0:i/(n-1),p=V.lerp(aa,bb,u),edge=Math.min(1,u*12,(1-u)*12);
    const fs=style===1?.22:style===2?.35:.35;
    addParticle(p,w*(fs+.12*Math.sin(i*2.1+beamTime*TAU/DURATION*13)),color,alpha*edge*.82);
  }
}
function addParticle(p,size,color,alpha=1){
  if(alpha<=.025)return;
  const s=Math.max(.35,size*(.42+.58*Math.sqrt(alpha)));
  addDynamic(p,[s,s,s],color,1.1+alpha*3.2,0);
}
function addDynamic(p,size,color,em=0,spec=.3,q=quatIdentity()){
  dynamicData.push(p[0],p[1],p[2],size[0],size[1],size[2],color[0],color[1],color[2],em,spec,q[0],q[1],q[2],q[3]);
}
function bezier(a,b,c,d,u){
  const v=1-u;return [v*v*v*a[0]+3*v*v*u*b[0]+3*v*u*u*c[0]+u*u*u*d[0],v*v*v*a[1]+3*v*v*u*b[1]+3*v*u*u*c[1]+u*u*u*d[1],v*v*v*a[2]+3*v*v*u*b[2]+3*v*u*u*c[2]+u*u*u*d[2]];
}
function bezierTangent(a,b,c,d,u){const v=1-u;return V.norm([3*v*v*(b[0]-a[0])+6*v*u*(c[0]-b[0])+3*u*u*(d[0]-c[0]),3*v*v*(b[1]-a[1])+6*v*u*(c[1]-b[1])+3*u*u*(d[1]-c[1]),3*v*v*(b[2]-a[2])+6*v*u*(c[2]-b[2])+3*u*u*(d[2]-c[2])]);}

function engineEffects(states,t,boost){
  for(const s of states){
    const flick=.9+.1*Math.sin(TAU*t/DURATION*(5+s.index%4)+s.phase);
    const len=(s.type==='flagship'?112:s.type==='guardian'?48:42)*(1+boost*2.25)*flick;
    const width=s.type==='flagship'?8:s.type==='guardian'?3.5:3;
    for(let i=0;i<s.data.engines.length;i++){
      const p=transformPoint(s.model,s.data.engines[i]);
      const dir=V.norm(transformPoint(s.model,[s.data.engines[i][0],s.data.engines[i][1],s.data.engines[i][2]+1]).map((x,j)=>x-s.pos[j]));
      const end=V.add(p,V.mul(dir,len));
      addBeam(p,end,width*2.7,[.12,.45,1],.20,1);
      addBeam(p,end,width,[.45,.92,1],.78,1);
      addBeam(p,V.add(p,V.mul(dir,len*.42)),width*.38,[.86,1,1],.95,1);
      if((i+s.index)%3===0){
        const u=fract(t*.73+s.phase+i*.17),q=V.add(p,V.mul(dir,len*u));
        addParticle(q,width*(1.3-u*.5),[.25,.7,1],(1-u)*.5);
      }
    }
  }
}

function shieldOpacity(s,t){
  const delay=s.type==='flagship'?0:s.type==='guardian'?.15+(s.index%6)*.16:1.0+Math.floor((s.index-17)/5)*.24;
  const env=smooth(58+delay,59.7+delay,t)*(1-smooth(70+delay*.22,75.4,t));
  return .055+env*.945;
}
function shieldWaveEffects(states,t){
  for(const s of states){
    const delay=s.type==='flagship'?0:s.type==='guardian'?.15+(s.index%6)*.16:1.0+Math.floor((s.index-17)/5)*.24;
    const age=t-(58+delay);if(age<0||age>2.1)continue;
    const k=clamp(age/2.1,0,1),r=.92+k*.22,b=s.data.bounds;
    for(let j=0;j<10;j++){
      const a=j/10*TAU+s.index*.31,y=Math.sin(j*2.3+s.index)*.72;
      const local=[Math.cos(a)*b[0]*1.08*r,y*b[1]*1.1*r,Math.sin(a)*b[2]*1.035*r];
      const p=transformPoint(s.model,local);
      addDynamic(p,[1.6,1.6,1.6],s.type==='vanguard'?[.2,.9,.82]:[.28,.82,1],2.2*(1-k)+.3,0);
    }
  }
}

function exteriorCraftStates(t){
  const out=[];
  for(let i=0;i<8;i++){
    const u=fract(t/19+i/8), side=i%2?1:-1;
    let p,dir;
    if(u<.22){const k=smooth(0,.22,u);p=[side*mix(137,255,k),mix(-8,24,k),mix(188,118,k)];dir=V.norm([side*.7,.25,-1]);}
    else if(u<.58){const k=smooth(.22,.58,u);p=[side*mix(255,228,k),24+Math.sin(k*Math.PI)*36,mix(118,-335,k)];dir=V.norm([side*-.1,.05,-1]);}
    else if(u<.76){const k=smooth(.58,.76,u);p=[side*mix(228,350,k),mix(50,92,k),mix(-335,-170,k)];dir=V.norm([side*.8,.3,.7]);}
    else{const k=smooth(.76,1,u);p=[side*mix(350,137,k),mix(92,-8,k),mix(-170,188,k)];dir=V.norm([-side*.8,-.25,.8]);}
    const q=quatMul(quatFromDir(dir),quatAxis([0,0,1],side*.12*Math.sin(u*TAU)));
    out.push({p,q,model:mat4Compose(p,q,1),phase:i});
  }
  return out;
}
function hangarCraftStates(t){
  const out=[];
  for(let i=0;i<4;i++){
    const u=fract(t/19+i*.25+0.12), side=i%2?1:-1;
    const going=u<.58,k=going?smooth(0,.58,u):smooth(.58,1,u);
    const z=going?mix(142,-265,k):mix(-265,142,k);
    const p=[side*(20+Math.sin(k*Math.PI)*7),15+Math.sin(k*TAU)*3,z];
    const dir=going?[0,0,-1]:[0,0,1];
    const q=quatMul(quatFromDir(dir),quatAxis([0,0,1],side*.06*Math.sin(k*TAU)));
    out.push({p,q,model:mat4Compose(p,q,1),phase:i});
  }
  return out;
}

const explosions=[
  {t:43.55,p:[620,20,-1500],size:34,power:1.5,color:[.45,.85,1],id:1},
  {t:47.15,p:[865,92,-1660],size:22,power:.8,color:[1,.58,.22],id:2},
  {t:48.25,p:[410,-58,-1370],size:18,power:.7,color:[1,.62,.25],id:3},
  {t:49.10,p:[770,-105,-1430],size:13,power:.5,color:[1,.55,.2],id:4},
  {t:50.20,p:[300,95,-1570],size:12,power:.5,color:[1,.65,.28],id:5},
  {t:54.00,p:[1030,-18,-1810],size:38,power:1.3,color:[1,.48,.16],id:6},
  {t:54.65,p:[620,20,-1500],size:30,power:1.1,color:[.55,.8,1],id:7}
];
function explosionEffects(t){
  let light=null;
  for(const e of explosions){
    const age=t-e.t;if(age<0||age>3.2)continue;
    const fade=Math.max(0,1-age/2.4), flash=Math.exp(-age*4.2);
    addParticle(e.p,e.size*(1+age*2.3),e.color,flash*1.8);
    if(age<1.1)light={p:e.p,color:e.color,power:e.power*Math.exp(-age*2.8)};
    for(let i=0;i<42;i++){
      const a=hash(e.id*100+i)*TAU,z=hash(e.id*100+i+50)*2-1,s=Math.sqrt(1-z*z);
      const d=[Math.cos(a)*s,z,Math.sin(a)*s],sp=e.power*(28+hash(e.id*200+i)*90);
      const p=[e.p[0]+d[0]*sp*age,e.p[1]+d[1]*sp*age,e.p[2]+d[2]*sp*age];
      const col=i%5===0?[.45,.85,1]:[1,.48+.25*hash(i+e.id),.16];
      addParticle(p,2+hash(i*7+e.id)*6,col,fade*(.35+hash(i+3)*.65));
    }
    for(let i=0;i<18;i++){
      const a=i/18*TAU,r=e.size*(.5+age*1.8),c=Math.cos(a)*r,s=Math.sin(a)*r;
      addParticle([e.p[0]+c,e.p[1]+s*.65,e.p[2]+Math.sin(a*2)*r*.2],2.5,e.color,fade*.65);
    }
    for(let ring=0;ring<2;ring++)for(let i=0;i<24;i++){
      const a=i/24*TAU+ring*.13,r=e.size*(.35+age*(1.7+ring*.35)+ring*.18);
      addDynamic([e.p[0]+Math.cos(a)*r,e.p[1]+Math.sin(a)*r*.72,e.p[2]+Math.sin(a*2+ring)*r*.28],[1.8,1.8,1.8],e.color,1.8*fade,0);
    }
  }
  // Sustained beam impact bloom and sparks.
  if(t>43.45&&t<46.35){
    const fade=smooth(43.45,43.8,t)*(1-smooth(45.8,46.35,t));
    addParticle([620,20,-1500],42+Math.sin(t*31)*7,[.4,.85,1],fade*1.4);
    for(let i=0;i<28;i++){
      const k=fract(t*1.7+i/28),a=hash(i+700)*TAU;
      addParticle([620+Math.cos(a)*k*95,20+Math.sin(a)*k*70,-1500+k*130],3,[.55,.9,1],fade*(1-k)*.8);
    }
  }
  return light;
}

function pointDefenseDebris(t){
  for(let k=0;k<4;k++)for(let j=0;j<6;j++)for(let n=0;n<24;n++){
    const hit=47.24+k*.19+j*.027+n*.105,age=t-hit;
    if(age<0||age>1.45)continue;
    const base=[390+hash(k*90+j*8+n)*520,-95+hash(k*70+j*5+n)*210,-1320-hash(n+j*9)*260];
    const fade=1-age/1.45;
    addParticle(base,5,[1,.66,.24],Math.max(0,1-age*7)*.9);
    for(let c=0;c<2;c++){
      const id=k*1000+j*100+n*7+c,a=hash(id)*TAU;
      const sp=22+hash(id+4)*46;
      const p=[base[0]+Math.cos(a)*sp*age,base[1]+(hash(id+8)-.25)*sp*age,base[2]+Math.sin(a)*sp*age];
      addDynamic(p,[2+hash(id+2)*3,2+hash(id+3)*3,2+hash(id+5)*3],c?C.rock2:C.rock,.08*fade,.1,quatAxis([hash(id)-.5,hash(id+1)-.5,hash(id+2)-.5],age*(1+hash(id+9))));
    }
  }
}

function weaponEffects(t,states){
  const flagship=states[0], muzzle=transformPoint(flagship.model,assets.flagship.muzzle);
  const charge=smooth(41.2,43.0,t)*(1-smooth(46.0,46.55,t));
  lastMuzzle={p:muzzle,color:[.28,.82,1],power:charge*.7+smooth(43.0,43.32,t)*(1-smooth(45.85,46.5,t))*1.8};
  if(charge>0){
    for(let side of [-1,1])for(let seg=0;seg<6;seg++){
      const z0=-350-seg*48,z1=z0-44;
      const cs=smooth(41.15+seg*.20,41.85+seg*.20,t)*(1-smooth(45.9+seg*.04,46.45+seg*.04,t));
      const a=transformPoint(flagship.model,[side*24,0,z0]),b=transformPoint(flagship.model,[side*24,0,z1]);
      addBeam(a,b,2.2,C.cyan,cs*.75,0);
    }
    addParticle(muzzle,10+charge*30,C.cyan,charge);
    for(let i=0;i<18;i++){
      const u=fract(t*.9+i/18),p=V.lerp(transformPoint(flagship.model,[0,0,-330]),muzzle,u);
      p[0]+=(hash(i+9)-.5)*18;p[1]+=(hash(i+21)-.5)*18;
      addParticle(p,3,C.cyan,charge*(1-u)*.7);
    }
  }
  const fire=smooth(43.0,43.32,t)*(1-smooth(45.85,46.5,t));
  if(fire>0){
    const target=[620,20,-1500],pulse=.88+.12*Math.sin(t*38);
    addBeam(muzzle,target,5.2*pulse,[.55,.92,1],fire,3);
    const ringR=18+Math.sin(t*24)*4;
    for(let i=0;i<20;i++){
      const a=i/20*TAU;
      addParticle([muzzle[0]+Math.cos(a)*ringR,muzzle[1]+Math.sin(a)*ringR,muzzle[2]-3],3.2,C.cyan,fire*.8);
    }
    for(let i=0;i<12;i++){
      const u=fract(t*1.4+i/12),p=V.lerp(muzzle,target,u);p[0]+=(hash(i)-.5)*8;p[1]+=(hash(i+4)-.5)*8;
      addParticle(p,4,C.cyan,fire*.65);
    }
  }
  // Grouped pulse volleys from the flagship turrets.
  for(let g=0;g<8;g++)for(let i=0;i<assets.flagship.turrets.length;i++){
    const launch=46.02+g*.54+i*.036,age=t-launch,flight=.42+(i%3)*.035;
    if(age<0||age>flight)continue;
    const src=transformPoint(flagship.model,assets.flagship.turrets[i]);
    const targets=[[865,92,-1660],[410,-58,-1370],[770,-105,-1430],[300,95,-1570],[620,20,-1500]];
    const dst=targets[(i+g)%targets.length],u=age/flight,p=V.lerp(src,dst,u);
    p[1]+=Math.sin(u*Math.PI)*10;
    const tail=V.lerp(src,dst,Math.max(0,u-.075));
    addBeam(tail,p,9,C.blue,.22,0);addBeam(tail,p,2.8,C.warm,.95,0);addParticle(p,5,C.warm,.9);
    addParticle(src,7,C.warm,Math.max(0,1-age*9));
    if(age<.11)lastPulseLight={p:src,color:[1,.48,.16],power:.7*(1-age/.11)};
  }
  // Dense point-defense streams from four nearby guardians.
  const defenders=[1,3,5,7];
  for(let k=0;k<defenders.length;k++){
    const s=states[defenders[k]];
    for(let j=0;j<s.data.ciws.length;j++){
      for(let n=0;n<48;n++){
        const launch=47.0+k*.19+j*.027+n*.105,age=t-launch,flight=.24;
        if(age<0||age>flight)continue;
        const src=transformPoint(s.model,s.data.ciws[j]);
        const dst=[390+hash(k*90+j*8+n)*520,-95+hash(k*70+j*5+n)*210,-1320-hash(n+j*9)*260];
        const u=age/flight,p=V.lerp(src,dst,u),tail=V.lerp(src,dst,Math.max(0,u-.13));
        addBeam(tail,p,2.2,C.warm,.75,0);addParticle(p,2.8,[1,.72,.32],.8);
        addParticle(src,3.6,[1,.72,.32],Math.max(0,1-age*12));
      }
    }
  }
  // Sequential voxel missiles with curved, lingering trails.
  const missileTargets=[[1030,-18,-1810],[620,20,-1500],[865,92,-1660],[1030,-18,-1810],[620,20,-1500],[410,-58,-1370],[1030,-18,-1810],[620,20,-1500],[865,92,-1660],[1030,-18,-1810],[620,20,-1500],[410,-58,-1370]];
  for(let i=0;i<12;i++){
    const launch=50.0+i*.27,age=t-launch,flight=3.25+(i%3)*.18;
    if(age<0||age>flight+1.1)continue;
    const s=states[17+(i%4)],src=transformPoint(s.model,s.data.missiles[i%s.data.missiles.length]);
    const dst=missileTargets[i],c1=V.add(src,[0,35,-170]),c2=V.add(dst,[0,105,190]);
    if(age<=flight){
      if(age<.22)addParticle(src,11,[1,.55,.18],1-age/.22);
      const raw=clamp(age/flight,0,1),u=Math.pow(raw,1.55),p=bezier(src,c1,c2,dst,u),dir=bezierTangent(src,c1,c2,dst,u),q=quatFromDir(dir);
      addDynamic(p,[5,5,22],C.light,.12,.5,q);
      addDynamic(V.add(p,V.mul(dir,-4)),[11,3,7],C.shell2,0,.4,q);
      addDynamic(V.add(p,V.mul(dir,12)),[6,6,4],C.warm,2.2,.2,q);
      const ignition=smooth(.12,.48,age);
      addBeam(V.add(p,V.mul(dir,-78)),p,10,[1,.35,.08],.30*ignition,2);
      addBeam(V.add(p,V.mul(dir,-34)),p,3.2,[1,.82,.42],.9*ignition,2);
      for(let j=1;j<=11;j++){
        const uu=Math.max(0,u-j*.022),pp=bezier(src,c1,c2,dst,uu);
        addParticle(pp,5-j*.32,[1,.35+.08*j,.08],(.8-j*.055)*(1-u*.4)*ignition);
      }
    }else{
      const fade=1-(age-flight)/1.1;
      for(let j=0;j<7;j++){
        const uu=1-j*.025,a=bezier(src,c1,c2,dst,uu),b=bezier(src,c1,c2,dst,Math.max(0,uu-.018));
        addBeam(a,b,4*(1-j/9),[1,.38,.1],fade*.35,2);
      }
    }
  }
  pointDefenseDebris(t);
}

function bridgeHologram(t){
  const cx=0,cy=37,cz=-14;
  // Three open projection volumes: readable as a holographic fleet chart rather
  // than a cloud of overlapping glow sprites.
  for(let layer=0;layer<3;layer++){
    const y=cy+layer*5,w=56-layer*9,d=36-layer*6;
    addDynamic([cx,y,cz-d/2],[w,.42,.42],C.blue,.62,0);
    addDynamic([cx,y,cz+d/2],[w,.42,.42],C.blue,.42,0);
    addDynamic([cx-w/2,y,cz],[.42,.42,d],C.blue,.42,0);
    addDynamic([cx+w/2,y,cz],[.42,.42,d],C.blue,.42,0);
  }
  // The command ship is a compact voxel glyph at the centre of the formation.
  addDynamic([cx,cy+4,cz],[5,1.2,15],C.cyan,1.15,0);
  addDynamic([cx,cy+5,cz-8],[2,1,6],C.light,1.35,0);
  addDynamic([cx,cy+4,cz+7],[7,1,4],C.blue,.85,0);
  addDynamic([cx,cy+5.2,cz-11],[1.4,1.4,1.4],C.warm,1.4,0);
  // Escort points retain the same fork-and-layer silhouette as the real fleet.
  for(let sq=0;sq<3;sq++)for(let i=0;i<5;i++){
    const col=i-2.5,drift=Math.sin(t*.55+sq*1.7+i)*.7;
    const x=cx+(sq-1)*17+col*3.4+drift,y=cy+sq*4+Math.sin(t*.8+i)*.35,z=cz+Math.abs(col)*4.2;
    addDynamic([x,y,z],[2.2,.75,5.2],i%3===0?C.warm:C.cyan,.95,0);
    addDynamic([x,y,z-2.8],[1.1,.65,1.4],C.light,1.1,0);
    addDynamic([x,y,z+3.1],[1.15,.55,1.15],C.blue,1.25,0);
    for(let j=1;j<=3;j++)addDynamic([x,y+.08,z+3.4+j*1.35],[.42,.30,.9],C.blue,.52*(1-j/4),0);
  }
  // Slow orbital ribbons and navigation tracers move through the projection.
  for(let i=0;i<28;i++){
    const a=t*.35+i*TAU/28,p=[cx+Math.cos(a)*27,cy+2+Math.sin(a*3)*1.4,cz+Math.sin(a)*18];
    addDynamic(p,[.65,.65,.65],i%7===0?C.warm:C.cyan,1.05,0);
  }
  for(let i=0;i<4;i++){
    const a=t*.28+i*TAU/4;
    for(let j=0;j<7;j++){
      const aa=a-j*.035,p=[cx+Math.cos(aa)*24,cy+1.5-j*.10,cz+Math.sin(aa)*15];
      addDynamic(p,[.55,.45,.55],C.blue,.48*(1-j/7),0);
    }
  }
  // Sparse console indicators keep the side galleries alive without bleaching
  // the architecture around them.
  for(let side of [-1,1])for(let level=0;level<3;level++)for(let i=0;i<5;i++){
    const x=side*(38+level*9),y=16+level*10,z=-38+i*22+Math.sin(t*.9+i+level)*2.5;
    addDynamic([x,y,z],[.75,.75,.75],i%3===0?C.warm:C.cyan,.72,0);
  }
}
function coreEnergy(t){
  for(let i=0;i<70;i++){
    const y=18+fract(t*.09+i/70)*214,a=i*2.399+t*.18,r=19+Math.sin(i*1.7+t)*4;
    addParticle([Math.cos(a)*r,y,Math.sin(a)*r],2.8,i%6===0?C.warm:C.cyan,.75);
  }
  for(let i=0;i<18;i++){
    const a=i/18*TAU+t*.12,r=83+Math.sin(t*.3+i)*3,y=24+(i%5)*47;
    addParticle([Math.cos(a)*r,y,Math.sin(a)*r],2,C.blue,.55);
  }
  for(let i=0;i<40;i++){
    const arm=i%8,level=Math.floor(i/8),a=arm*TAU/8,u=fract(t*.16+i*.137),r=mix(34,116,u),y=[48,126,204][level];
    addParticle([Math.cos(a)*r,y+2,Math.sin(a)*r],2.6,level===1?C.warm:C.cyan,.28+u*.55);
  }
}
function hangarGuidePulses(t){
  for(let i=0;i<14;i++){
    const z=-178+fract(t*.085+i/14)*356;
    addParticle([-10,3,z],2.2,C.cyan,.65);
    addParticle([10,3,z],2.2,C.cyan,.65);
  }
  for(let i=0;i<6;i++){
    const z=-150+i*60+Math.sin(t*.5+i)*4;
    addParticle([0,68,z],3,C.blue,.35);
  }
}
function corridorMotion(t){
  for(let side of [-1,1])for(let row=0;row<2;row++)for(let i=0;i<7;i++){
    const u=fract(t*.11+i*.17+row*.31),z=-158+u*326,x=side*21,y=15+row*29;
    addDynamic([x,y,z],[6,6,6],row?C.warm:C.cyan,2.0,.2);
    addParticle([x,y,z],8,row?C.warm:C.cyan,.35);
  }
  for(let side of [-1,1])for(let i=0;i<12;i++){
    const u=fract(t*.18+i/12),z=-168+u*336;
    addParticle([side*49,10+Math.sin(u*Math.PI)*54,z],2.4,i%3?C.cyan:C.warm,.42);
  }
  for(let i=0;i<4;i++){
    const z=-120+i*78,gap=10+Math.sin(t*.7+i)*4;
    for(let side of [-1,1]){
      addDynamic([side*gap,31,z],[7,28,12],C.mid,.05,.5);
      addDynamic([side*(gap-4),31,z-7],[2,20,3],C.warm,.9,.3);
    }
  }
}

function buildFrameDynamics(t,cam,spread,boost){
  beamData=[];particleData=[];dynamicData=[];beamCount=0;
  const states=fleet.map(s=>shipState(s,t,spread,boost));
  if(cam.shot==='bridge'){
    bridgeHologram(t);
  }else if(cam.shot==='core'){
    coreEnergy(t);
  }else if(cam.shot==='corridor'){
    corridorMotion(t);
  }else{
    engineEffects(states,t,boost);
    shieldWaveEffects(states,t);
    // Near-field debris and light dust supply parallax and accelerate past the
    // formation during the final burn without resetting at the loop boundary.
    for(let i=0;i<72;i++){
      const z=-820+fract(t/19+hash(i*5+2)+boost*.28)*1640;
      const x=(hash(i*7+3)-.5)*1500,y=(hash(i*11+4)-.5)*620;
      if(i%3===0)addDynamic([x,y,z],[2+hash(i)*4,2+hash(i+1)*4,2+hash(i+2)*4],i%2?C.rock:C.rock2,0,.1);
      else addParticle([x,y,z],.8+hash(i+9)*1.8,[.22,.55,.82],.10+boost*.42);
    }
    if(boost>.03){
      for(let i=0;i<46;i++){
        const z=-780+fract(t/13+hash(i*13+5)+boost*.34)*1560;
        const x=(hash(i*17+2)-.5)*1350,y=(hash(i*19+7)-.5)*540;
        addDynamic([x,y,z],[.7,.7,14+boost*(55+hash(i)*70)],[.16,.42,.78],1.0+boost,0);
      }
    }
    if(t>=39&&t<=64){
      for(const rock of fieldB)for(const ch of rock.chunks){
        const o=asteroidInstance(rock,ch,t,false);addDynamic(o.p,o.size,o.color,o.em,o.spec,o.q);
      }
    }
    for(const rock of fieldA)for(const ch of rock.chunks){
      const o=asteroidInstance(rock,ch,t,true);addDynamic(o.p,o.size,o.color,o.em,o.spec,o.q);
    }
    for(const rock of fieldC)for(const ch of rock.chunks){
      const o=asteroidInstance(rock,ch,t,false);addDynamic(o.p,o.size,o.color,o.em,o.spec,o.q);
    }
    const crafts=exteriorCraftStates(t);
    for(const c of crafts){
      addDynamic(c.p,[1,1,1],C.shell,0,0,quatIdentity()); // marker replaced by mesh draw below
      dynamicData.length-=15;
      const dir=transformPoint(c.model,[0,0,1]).map((x,j)=>x-c.p[j]);
      addBeam(c.p,V.add(c.p,V.mul(V.norm(dir),18)),3,C.blue,.5,1);
    }
    if(t>=40.5&&t<=58.5){
      weaponEffects(t,states);
      lastBlast=explosionEffects(t);
    }
  }
  return states;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function setSolidUniforms(vp,cam,scene,t,blast){
  gl.useProgram(progSolid.p);
  gl.uniformMatrix4fv(progSolid.u.uViewProj,false,vp);
  gl.uniform3fv(progSolid.u.uCamera,cam.pos);
  gl.uniform3fv(progSolid.u.uFogColor,[.006,.012,.027]);
  gl.uniform1f(progSolid.u.uFog,scene==='exterior'?.000035:.00032);
  let lp=[],lc=[];
  if(scene==='exterior'){
    const burn=smooth(60,67,t)*(1-smooth(72.5,76,t));
    const shieldGlow=smooth(58,63,t)*(1-smooth(70,76,t));
    lp=[[0,0,610],[-700,900,-1200],[900,-300,-600],[0,0,0]];
    lc=[[.10+burn*.16,.38+burn*.34,.72+burn*.28],[.06+shieldGlow*.03,.08+shieldGlow*.16,.12+shieldGlow*.24],[.05,.09,.14],[0,0,0]];
    const event=blast||lastMuzzle;
    if(event){lp[3]=event.p;lc[3]=event.color.map(x=>x*event.power*2.4);}
    if(lastPulseLight){lp[2]=lastPulseLight.p;lc[2]=lastPulseLight.color.map(x=>x*lastPulseLight.power*2.2);}
  }else if(scene==='bridge'){
    lp=[[0,28,-15],[-45,25,-30],[45,25,25],[0,45,-60]];lc=[[.12,.65,.85],[.08,.22,.35],[.1,.3,.42],[.18,.32,.45]];
  }else if(scene==='core'){
    const breath=.86+.14*Math.sin(t*1.35);
    lp=[[0,125,0],[0,220,0],[-90,70,40],[90,170,-40]];lc=[[.18*breath,.85*breath,1.2*breath],[.08,.35,.7],[.08,.18,.3],[.08,.2,.36]];
  }else if(scene==='hangar'){
    lp=[[0,25,-120],[0,25,20],[0,25,150],[0,35,-200]];lc=[[.08,.42,.62],[.1,.5,.7],[.12,.55,.75],[.16,.3,.4]];
  }else{
    lp=[[0,35,150],[0,25,-100],[-25,30,20],[25,30,-70]];lc=[[.15,.65,.9],[.55,.32,.12],[.18,.5,.7],[.6,.35,.13]];
  }
  gl.uniform3fv(progSolid.u['uLightPos[0]'],new Float32Array(lp.flat()));gl.uniform3fv(progSolid.u['uLightColor[0]'],new Float32Array(lc.flat()));
}
function drawMesh(m,model=mat4Identity()){
  if(!m.count)return;
  gl.uniformMatrix4fv(progSolid.u.uModel,false,model);
  gl.bindVertexArray(m.vao);gl.drawElementsInstanced(gl.TRIANGLES,36,gl.UNSIGNED_SHORT,0,m.count);
}
function drawShield(model,color,opacity,t,seed,cam,vp){
  if(opacity<.02)return;
  gl.useProgram(progShield.p);gl.uniformMatrix4fv(progShield.u.uViewProj,false,vp);gl.uniformMatrix4fv(progShield.u.uModel,false,model);
  gl.uniform3fv(progShield.u.uCamera,cam.pos);gl.uniform3fv(progShield.u.uColor,color);gl.uniform1f(progShield.u.uTime,t);gl.uniform1f(progShield.u.uOpacity,opacity);gl.uniform1f(progShield.u.uSeed,seed);
  gl.bindVertexArray(sphere.vao);gl.drawElements(gl.TRIANGLES,sphere.count,gl.UNSIGNED_SHORT,0);
}
function drawEffects(vp,cam,t){
  // Additive light and media.
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);
  if(beamData.length){
    gl.useProgram(progBeam.p);gl.uniformMatrix4fv(progBeam.u.uViewProj,false,vp);gl.uniform3fv(progBeam.u.uCamera,cam.pos);gl.uniform1f(progBeam.u.uTime,t);
    gl.bindBuffer(gl.ARRAY_BUFFER,beamQuad.inst);gl.bufferSubData(gl.ARRAY_BUFFER,0,new Float32Array(beamData));
    gl.bindVertexArray(beamQuad.vao);gl.drawElementsInstanced(gl.TRIANGLES,beamQuad.indices,gl.UNSIGNED_SHORT,0,beamData.length/12);
  }
  if(particleData.length){
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(progParticle.p);gl.uniformMatrix4fv(progParticle.u.uViewProj,false,vp);
    gl.uniform1f(progParticle.u.uPixelScale,renderH/(2*Math.tan(cam.fov*Math.PI/360)));
    gl.bindBuffer(gl.ARRAY_BUFFER,particleQuad.inst);gl.bufferSubData(gl.ARRAY_BUFFER,0,new Float32Array(particleData));
    gl.bindVertexArray(particleQuad.vao);gl.drawArrays(gl.POINTS,0,particleData.length/8);
  }
  gl.depthMask(true);gl.disable(gl.BLEND);
}
function postProcess(){
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.bindVertexArray(emptyVAO);
  gl.bindFramebuffer(gl.FRAMEBUFFER,bloomA.fb);gl.viewport(0,0,bloomA.w,bloomA.h);
  gl.useProgram(progBright.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sceneTarget.tex);gl.uniform1i(progBright.u.uTex,0);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.useProgram(progBlur.p);gl.uniform1i(progBlur.u.uTex,0);
  for(let i=0;i<2;i++){
    gl.bindFramebuffer(gl.FRAMEBUFFER,bloomB.fb);gl.bindTexture(gl.TEXTURE_2D,bloomA.tex);gl.uniform2f(progBlur.u.uDir,1/bloomA.w,0);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,bloomA.fb);gl.bindTexture(gl.TEXTURE_2D,bloomB.tex);gl.uniform2f(progBlur.u.uDir,0,1/bloomA.h);gl.drawArrays(gl.TRIANGLES,0,3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,renderW,renderH);
  gl.useProgram(progComposite.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sceneTarget.tex);gl.uniform1i(progComposite.u.uScene,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,bloomA.tex);gl.uniform1i(progComposite.u.uBloom,1);gl.uniform2f(progComposite.u.uTexel,1/renderW,1/renderH);gl.drawArrays(gl.TRIANGLES,0,3);
}

let lastBlast=null,lastMuzzle=null,lastPulseLight=null;
function renderAt(time){
  const t=clamp(time,0,DURATION-1e-5),cam=cameraAt(t);
  const spread=smooth(36,42,t)*(1-smooth(58,66,t));
  const boost=smooth(60,67,t)*(1-smooth(72.5,76,t));
  beamCamPos=cam.pos;beamCamForward=V.norm(V.sub(cam.target,cam.pos));beamTime=t;
  lastBlast=null;lastMuzzle=null;lastPulseLight=null;
  const states=buildFrameDynamics(t,cam,spread,boost);
  const exterior=!['bridge','core','hangar','corridor'].includes(cam.shot);
  const scene=exterior?'exterior':cam.shot;
  const aspect=renderW/renderH,proj=mat4Perspective(cam.fov*Math.PI/180,aspect,1,12000);
  const cf=V.norm(V.sub(cam.target,cam.pos)),cr=V.norm(V.cross(cf,[0,1,0]));
  const roll=Math.sin(TAU*t/DURATION*3)*(exterior?.016:.006);
  const up=V.add(V.mul([0,1,0],Math.cos(roll)),V.mul(cr,Math.sin(roll)));
  const view=mat4LookAt(cam.pos,cam.target,up),vp=mat4Mul(proj,view),invVP=mat4Invert(vp);

  gl.bindFramebuffer(gl.FRAMEBUFFER,sceneTarget.fb);gl.viewport(0,0,renderW,renderH);
  gl.clearColor(.002,.004,.012,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  gl.useProgram(progBG.p);gl.uniformMatrix4fv(progBG.u.uInvVP,false,invVP);gl.uniform3fv(progBG.u.uCamera,cam.pos);gl.uniform1f(progBG.u.uTime,t);gl.bindVertexArray(emptyVAO);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.useProgram(progStar.p);gl.uniformMatrix4fv(progStar.u.uViewProj,false,vp);gl.uniform3fv(progStar.u.uCamera,cam.pos);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.bindVertexArray(starVAO);gl.drawArrays(gl.POINTS,0,starCount);gl.disable(gl.BLEND);

  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
  setSolidUniforms(vp,cam,scene,t,lastBlast);

  if(exterior){
    // Real voxel debris first; depth sorting is handled by the depth buffer.
    updateMesh(mesh.dynamic,new Float32Array(dynamicData),dynamicData.length/15);drawMesh(mesh.dynamic);
    for(const s of states)drawMesh(s.mesh,s.model);
    for(const c of exteriorCraftStates(t))drawMesh(mesh.craft,c.model);
  }else{
    if(cam.shot==='bridge'){
      // A living fleet beyond the broad forward window.
      const windowShips=[fleet[1],fleet[4],fleet[7],fleet[17],fleet[19],fleet[22],fleet[25],fleet[28]];
      const wp=[[-240,30,-620],[210,70,-780],[-430,-30,-1020],[360,-40,-1120],[0,120,-1320],[-160,10,-1500],[520,60,-1650],[-620,90,-1780]];
      windowShips.forEach((s,i)=>{const p=[wp[i][0]+Math.sin(t*.22+i)*8,wp[i][1]+Math.sin(t*.3+i)*4,wp[i][2]-Math.sin(t*.18+i)*28];const m=mat4Compose(p,quatEuler(Math.sin(t*.1+i)*.03,0,0),1);drawMesh(s.mesh,m);});
    }
    if(cam.shot==='bridge')drawMesh(mesh.bridge);
    if(cam.shot==='core'){
      drawMesh(mesh.core);
      drawMesh(mesh.ring1,mat4Compose([0,86,0],quatAxis([0,1,0],t*.17),1));
      drawMesh(mesh.ring2,mat4Compose([0,146,0],quatAxis([0,1,0],-t*.12),1));
      drawMesh(mesh.ring3,mat4Compose([0,204,0],quatAxis([0,1,0],t*.085),1));
    }
    if(cam.shot==='hangar'){
      drawMesh(mesh.hangar);
      hangarGuidePulses(t);
      for(const c of hangarCraftStates(t)){
        drawMesh(mesh.craft,c.model);
        const d=transformPoint(c.model,[0,0,1]).map((x,j)=>x-c.p[j]);
        addBeam(c.p,V.add(c.p,V.mul(V.norm(d),16)),2.6,C.blue,.65,1);
      }
    }
    if(cam.shot==='corridor')drawMesh(mesh.corridor);
    updateMesh(mesh.dynamic,new Float32Array(dynamicData),dynamicData.length/15);drawMesh(mesh.dynamic);
  }

  if(exterior){
    // Every hull receives its own transparent, sequentially opening shield.
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);gl.disable(gl.CULL_FACE);
    for(const s of states){
      const op=shieldOpacity(s,t),grow=.96+.06*clamp((op-.055)/.945,0,1);
      const bd=s.data.bounds,scale=[bd[0]*1.08*grow,bd[1]*1.10*grow,bd[2]*1.035*grow];
      const color=s.type==='flagship'?[.28,.82,1]:s.type==='guardian'?[.18,.58,1]:[.2,.9,.82];
      drawShield(mat4Compose(s.pos,s.q,scale),color,op,t,s.index*.37,cam,vp);
    }
    gl.depthMask(true);gl.disable(gl.BLEND);gl.enable(gl.CULL_FACE);
  }
  drawEffects(vp,cam,t);
  postProcess();
}

// ---------------------------------------------------------------------------
// Playback and deterministic export interface
// ---------------------------------------------------------------------------
let exporting=false,exportFPS=60,exportTime=0,autoStart=performance.now();
window.videoExport={
  runs:['tour'],
  async begin(runId,{fps=60}={}){
    exporting=true;exportFPS=fps;exportTime=0;renderAt(0);gl.finish();
    return {frames:Math.round(DURATION*fps)};
  },
  async frame(i){
    exportTime=clamp(i/exportFPS,0,DURATION-1e-5);renderAt(exportTime);gl.finish();
  },
  end(){exporting=false;autoStart=performance.now()-exportTime*1000;}
};
window.__tourSeek=t=>{renderAt(t);gl.finish();return {time:t,camera:cameraAt(t)};};
window.__tourInfo={duration:DURATION,ships:fleet.length,webgl2:true};

function loop(now){
  if(!exporting){const t=((now-autoStart)/1000)%DURATION;renderAt(t);}
  requestAnimationFrame(loop);
}
renderAt(0);
document.getElementById('boot').classList.add('hidden');
requestAnimationFrame(loop);


