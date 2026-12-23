// 渲染底座：渲染器、共用 uniform、全屏通道、程序化纹理
import * as THREE from 'three';
import { HEAD, MATH, NL } from './glsl.js';

export const U = { // 所有材质共享同一份引用
  uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFlash: { value: new THREE.Vector4(0, 1, 0, 0) }, uGust: { value: 0 },
  uNoise: { value: null }, uFoam: { value: null }, uSpray: { value: null }, uAtlas: { value: null },
  uNL: { value: NL }, uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, uLD: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2)) },
  uLC: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, uLS: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, .5, 0, 0)) },
  uSM: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, uShadow: { value: null }, uShTexel: { value: 1 / 2048 },
  uEnv: { value: null }, uSH: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) }, uEnvK: { value: 1 },
  uRain: { value: 1 }, uClipY: { value: -1e4 }, uPulse: { value: 1 }, uRInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1, 1) }, uPxH: { value: 1 },
};
export const raw = (vs, fs, uniforms = {}, o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: HEAD + vs, fragmentShader: HEAD + fs, uniforms, ...o });

const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export const VS_FULL = `in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class Pass {
  constructor(fs, uniforms = {}, o = {}) {
    this.m = raw(VS_FULL, fs, uniforms, { depthTest: false, depthWrite: false, ...o }); this.u = this.m.uniforms;
    this.mesh = new THREE.Mesh(tri, this.m); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false;
  }
  render(R, target) { R.setRenderTarget(target || null); R.render(this.scene, fsCam); }
}
export const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o });

export function makeRenderer(canvas) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  R.autoClear = false; R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false; R.sortObjects = false;
  return R;
}

const TILE_NOISE = `
vec2 g2(vec2 p,float per){ p=mod(p,per); float a=hash12(p+17.3)*6.2831853; return vec2(cos(a),sin(a)); }
float pn(vec2 p,float per){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(g2(i,per),f),dot(g2(i+vec2(1,0),per),f-vec2(1,0)),u.x),mix(dot(g2(i+vec2(0,1),per),f-vec2(0,1)),dot(g2(i+vec2(1,1),per),f-vec2(1,1)),u.x),u.y); }
float fbm(vec2 p,float per,int o){ float s=0.,a=.5; for(int i=0;i<o;i++){ s+=a*pn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
vec2 wor(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),h=hash22(mod(i+g,per)+3.1),r=g+h-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(vec2(a,b)); }
`;
/** 预计算的可平铺纹理（GPU 生成，结果确定） */
export function makeTextures(R) {
  const mk = (size, fs, o = {}) => { const rt = RT(size, size, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, ...o }); const p = new Pass(MATH + TILE_NOISE + 'in vec2 vUv; out vec4 o;' + fs); p.render(R, rt); p.m.dispose(); return rt.texture; };
  // R 大云斑 G 细颗粒 B 划痕 A 剥落斑
  U.uNoise.value = mk(1024, `
  float scr(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float m=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) for(int k=0;k<2;k++){ vec2 g=vec2(x,y); vec4 h=hash41(dot(mod(i+g,per),vec2(1.,57.))+float(k)*911.); vec2 c=g+h.xy-f; float a=h.z*6.283; vec2 d=vec2(cos(a),sin(a)); float t=dot(-c,d); vec2 q=-c-d*clamp(t,-.55*h.w-.1,.55*h.w+.1); float bend=.03*sin(t*7.+h.x*9.); float l=length(q+vec2(-d.y,d.x)*bend); m=max(m,(1.-smoothstep(.004,.016,l))*(.35+.65*h.y)); } return m; }
  void main(){ vec2 p=vUv; float a=fbm(p*4.,4.,7); float g=fbm(p*48.,48.,4); float s=scr(p*7.,7.); vec2 w=wor(p*22.+a*1.6*0.,22.); float c=fbm(p*14.,14.,5)*.9+(.35-w.x*.6)*.55;
    o=vec4(sat(a*.95+.5),sat(g*1.1+.5),s,sat(c*.9+.5)); }`);
  // R 泡沫网 G 泡沫细泡 B 柔和团 A 雨点扰动
  U.uFoam.value = mk(1024, `
  void main(){ vec2 p=vUv; vec2 q=p+vec2(fbm(p*5.,5.,4),fbm(p*5.+vec2(2.,3.),5.,4))*.09; vec2 a=wor(q*8.,8.),b=wor(q*19.+.3,19.),c=wor(q*47.,47.); float web=max(1.-smoothstep(.02,.2,a.y-a.x),(1.-smoothstep(.02,.24,b.y-b.x))*.75); float bub=1.-smoothstep(.0,.42,c.y-c.x); float n=fbm(p*6.,6.,6)*.9+.5; float r=1.-smoothstep(.0,.3,wor(p*30.+7.,30.).x);
    o=vec4(sat(web*(.35+.9*n)),sat(bub*.8+web*.3),sat(n),r); }`);
  // 4×4 水花精灵：R 不透明度 G 亮边 B 细雾
  U.uSpray.value = mk(2048, `
  void main(){ vec2 c=floor(vUv*4.); vec2 f=fract(vUv*4.)*2.-1.; float id=dot(c,vec2(1.,4.)); vec2 s=vec2(id*3.7,id*1.9); float r=length(f);
    vec2 w=f+vec2(fbm(f*2.+s+8.,256.,5),fbm(f*2.-s+40.,256.,5))*.55; float ang=atan(w.y,w.x); float ray=fbm(vec2(ang*1.9+s.x*3.+20.,length(w)*1.3+s.y+20.),256.,5);
    float body=smoothstep(1.,.05,length(w)+ray*.75); float ed=smoothstep(1.,.72,r); float n=fbm(f*4.5+s*2.+60.,256.,6)*.5+.5; float d=body*smoothstep(.28,.75,n+body*.25)*ed;
    float dr=0.; for(int k=0;k<3;k++){ float fr=11.+float(k)*13.; vec2 g=f*fr+s*5.+100.; vec2 i=floor(g),q=fract(g)-.5; vec4 h=hash41(dot(i,vec2(1.,113.))+float(k)*7.); vec2 o2=q-(h.xy-.5)*.6; float e=length(o2*vec2(1.,.8)); float keep=step(.62-.42*body,h.z)*ed*smoothstep(.98,.55,r+h.w*.2); dr=max(dr,(1.-smoothstep(.07,.26*(.4+.6*h.w),e))*keep); }
    float mist=exp(-r*r*3.2)*(.55+.45*n)*ed; o=vec4(sat(max(d*.85,dr)),sat(dr+d*d*.6),sat(mist),1.); }`, { anisotropy: 1, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  R.setRenderTarget(null);
}
