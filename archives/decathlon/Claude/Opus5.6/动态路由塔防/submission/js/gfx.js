// 渲染器、环境反射与后期处理
import * as THREE from 'three';
import { EffectComposer } from '../lib/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/three/postprocessing/RenderPass.js';
import { ShaderPass } from '../lib/three/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../lib/three/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from '../lib/three/postprocessing/GTAOPass.js';

export function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false; return r;
}
// 由若干发光面板拼出的摄影棚，经 PMREM 预过滤成环境反射
export function studioEnv(renderer, p) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(p.top) }, b: { value: new THREE.Color(p.mid) }, c: { value: new THREE.Color(p.low) } }, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 a,b,c;varying vec3 v;void main(){float h=normalize(v).y;vec3 k=h>0.?mix(b,a,smoothstep(0.,.8,h)):mix(b,c,smoothstep(0.,.5,-h));gl_FragColor=vec4(k,1.);}' })); s.add(dome);
  const pan = (c, i, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  pan(p.key, 9, 7, 4, 6, 10, 5); pan(p.fill, 3.5, 10, 3, -11, 5, -3); pan(p.rim, 4.5, 12, 1.2, 2, 4, -13); pan(p.fill, 1.8, 3, 9, 13, 3, 0); pan(p.key, 2.2, 14, 0.7, 0, 13, -4);
  const t = pm.fromScene(s, 0.035); pm.dispose(); return t.texture;
}
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, tint: { value: new THREE.Color('#ffffff') }, lift: { value: new THREE.Color('#000000') }, sat: { value: 1.06 }, contrast: { value: 1.04 }, vig: { value: 0.32 }, pulse: { value: 0 }, pulseC: { value: new THREE.Color('#ff3355') }, uT: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform float exposure,sat,contrast,vig,pulse,uT;uniform vec3 tint,lift,pulseC;uniform vec2 res;
  vec3 RRTODT(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
  vec3 aces(vec3 c){const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=I*c;c=RRTODT(c);return clamp(O*c,0.,1.);}
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uT)*43758.5453);}
  void main(){vec3 c=texture2D(tDiffuse,vUv).rgb*exposure*tint;c=aces(c*1.45);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=(c-.5)*contrast+.5;c+=lift*(1.-l);vec2 q=vUv-.5;float v=dot(q,q);c*=1.-vig*smoothstep(.12,.62,v);c=mix(c,pulseC,pulse*smoothstep(.12,.55,v)*.7);c+=(h(gl_FragCoord.xy)-.5)/170.;c=max(c,0.);gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)),1.);}`,
};
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.quality = 'high';
    this.build(renderer.domElement.width || 2, renderer.domElement.height || 2);
  }
  build(w, h) {
    this.composer?.dispose?.(); const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality === 'low' ? 2 : 4 });
    const c = this.composer = new EffectComposer(this.renderer, rt); c.setPixelRatio(1);
    this.renderPass = new RenderPass(this.scene, this.camera); c.addPass(this.renderPass);
    this.ao = null; if (this.quality === 'ultra') { this.ao = new GTAOPass(this.scene, this.camera, w, h); this.ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 0.8, scale: 1.1, samples: 12 }); this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 12 }); c.addPass(this.ao); }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.42, 0.62, 0.92); c.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader); this.grade.uniforms.pulseC.value = new THREE.Color('#ff3355'); c.addPass(this.grade);
    if (this.look) this.setLook(this.look); this.w = w; this.h = h;
  }
  setLook(l) { this.look = l; const u = this.grade.uniforms; u.exposure.value = l.exposure ?? 1; u.tint.value = new THREE.Color(l.tint || '#fff'); u.lift.value = new THREE.Color(l.lift || '#000'); u.sat.value = l.sat ?? 1.06; u.contrast.value = l.contrast ?? 1.04; u.vig.value = l.vig ?? 0.32; this.bloom.strength = l.bloom ?? 0.42; this.bloom.radius = l.bloomR ?? 0.6; this.bloom.threshold = l.bloomT ?? 0.92; }
  setQuality(q) { if (q === this.quality) return; this.quality = q; this.build(this.w, this.h); }
  resize(w, h) { this.w = w; this.h = h; this.composer.setSize(w, h); this.bloom.setSize(w / 2, h / 2); this.grade.uniforms.res.value.set(w, h); }
  render(t = 0) { this.grade.uniforms.uT.value = t % 10; this.renderer.info.reset(); this.composer.render(1 / 60); }
}
