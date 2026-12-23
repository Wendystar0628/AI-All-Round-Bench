// 夜空：低云、港口上方的暗橙云底、云内闪光与闪电
import * as THREE from 'three';
import { raw } from '../render/core.js';
import { pick } from '../render/mech.js';
import { MATH, ATMO } from '../render/glsl.js';

export const SKY_GLSL = `
uniform vec4 uBolt; // x 方位 y 仰角 z 可见度 w 种子
float cl(vec2 p,float t){ vec2 q=p*.052; float a=texture(uNoise,q+vec2(.0021,.0008)*t).r,b=texture(uNoise,q*2.7+vec2(-.0043,.0031)*t+a*.16).r,c=texture(uNoise,q*7.3+vec2(.009,.006)*t+b*.10).r; return a*.56+b*.30+c*.17; }
float boltLine(float x,float y,float s,float w){ float o=(textureLod(uNoise,vec2(y*1.7+s,s*.37),0.).r-.5)*.30+(textureLod(uNoise,vec2(y*7.+s*2.,s*.71),0.).r-.5)*.075+(textureLod(uNoise,vec2(y*23.+s,s*1.3),0.).r-.5)*.022; float d=abs(x-o); return w*w/(d*d+w*w); }
vec3 sky(vec3 d){
  float y=max(d.y,0.); vec2 p=d.xz/(y+.13); float t=uT; float c=cl(p,t),c2=cl(p*1.04+normalize(d.xz+1e-4)*.35,t); float port=smoothstep(.25,-.95,d.z/max(.2,length(d.xz)));
  vec3 base=mix(vec3(.0082,.0205,.0370),vec3(.0038,.0098,.0200),smoothstep(0.,.7,y)); float dens=smoothstep(.36,.66,c); float edge=sat((c-c2)*5.+.5);
  vec3 col=base*(.62+.95*dens*(.55+.9*edge));
  float low=exp(-y*6.2); col+=vec3(.118,.050,.013)*port*low*(.16+1.15*dens)*(.45+.9*edge)*.70; col+=vec3(.0055,.0165,.0270)*port*exp(-y*1.9)*(.4+dens);
  // 云内闪光
  if(uFlash.w>.002){ float k=sat(dot(d,uFlash.xyz)); float n=.35+1.5*pow(sat(c*1.25),2.6)*(.45+1.1*edge); vec3 fc=vec3(.60,.76,1.25); col+=fc*uFlash.w*n*(.10+.36*pow(k,3.)+1.15*pow(k,18.)); }
  if(uBolt.z>.001){ float az=atan(d.x,-d.z)-uBolt.x; float el=asin(clamp(d.y,-1.,1.)); float yy=el/max(.05,uBolt.y); if(abs(az)<.5&&yy<1.08&&yy>-.02){ float w=.0016; float l=boltLine(az,el,uBolt.w,w)*smoothstep(1.06,.9,yy); float g=boltLine(az,el,uBolt.w,.013)*.16*smoothstep(1.06,.8,yy);
      float bb=0.; for(int i=0;i<3;i++){ float s=uBolt.w+float(i)*3.7,st=.82-.24*float(i); float dir=i==1?-1.:1.; float base2=(textureLod(uNoise,vec2(st*uBolt.y*1.7+uBolt.w,uBolt.w*.37),0.).r-.5)*.30; if(yy<st) bb+=boltLine(az-base2-dir*(st-yy)*uBolt.y*(.55+.15*float(i))+.0,el,s*.13+2.,.0009)*smoothstep(st-.42,st-.05,yy)*.45*step(0.,yy); }
      col+=(vec3(.80,.90,1.3)*(l+bb)*26.+vec3(.55,.70,1.3)*g*5.)*uBolt.z*exp(-max(0.,.05-el)*20.); } }
  return col; }
`;
const VS = `in vec3 position; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; out vec3 vD; void main(){ vD=position; vec4 q=projectionMatrix*viewMatrix*vec4(uCam+position*2000.,1.); gl_Position=q.xyww; }`;
const FS = MATH + ATMO + SKY_GLSL + `in vec3 vD; out vec4 o; void main(){ vec3 d=normalize(vD); vec3 c=sky(vec3(d.x,abs(d.y),d.z)); float h=exp(-max(d.y,0.)*13.); c=mix(c,fogTint(vec3(d.x,max(d.y,0.),d.z))+flashFog(d),h*.72); o=vec4(c,1.); }`;
export const SKY_SRC = [VS, FS];
export function createSky() {
  const u = { ...pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise']), uBolt: { value: new THREE.Vector4() } };
  const m = raw(VS, FS, u, { side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth }), mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), m); mesh.frustumCulled = false;
  return { mesh, u };
}
