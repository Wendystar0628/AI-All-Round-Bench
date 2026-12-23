// 灯塔的光：天色暗下来时亮起一次，两道平涂光束缓缓转动
import * as THREE from 'three';
import { COMMON } from '../render/glsl.js';
import { U, LAY } from '../render/pipeline.js';
export class LampBeam {
  constructor(W, env) {
    this.env = env; const vs = `out vec2 vQ; out float vZ; uniform int uKind; void main(){ vQ=uv; vec4 w=modelMatrix*vec4(position,1.); if(uKind==1){ vec4 c=viewMatrix*vec4(modelMatrix[3].xyz,1.); c.xy+=position.xy*2.6; vZ=-c.z-.6; gl_Position=projectionMatrix*c; return; } vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v; }`;
    const fs = `${COMMON} uniform sampler2D uZ; uniform float uK; uniform int uKind; in vec2 vQ; in float vZ; layout(location=0) out vec4 oCol; void main(){ if(vZ>texture(uZ,gl_FragCoord.xy/vec2(textureSize(uZ,0))).r) discard; float a; if(uKind==1){ float d=length(vQ-.5)*2.; float s=max(0.,1.-abs(vQ.x-.5)*30.)*max(0.,1.-abs(vQ.y-.5)*2.2)+max(0.,1.-abs(vQ.y-.5)*30.)*max(0.,1.-abs(vQ.x-.5)*2.2); a=(1.-smoothstep(.10,.13,d))*.9+(1.-smoothstep(.30,.34,d))*.28+(1.-smoothstep(.62,.67,d))*.14+s*.4; } else { float e=abs(vQ.y-.5)*2.; a=(1.-vQ.x)*(1.-vQ.x)*(.30*(1.-smoothstep(.92,1.,e))+.26*(1.-smoothstep(.45,.50,e))); } a*=uK; oCol=vec4(vec3(1.,.93,.70)*a,a*.25); }`;
    const m = (k) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...U, uK: this.k = this.k || { value: 0 }, uKind: { value: k } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.g = new THREE.Group(); this.g.position.set(...W.lamp); W.scene.add(this.g); const L = 26; const geo = new THREE.BufferGeometry(); const p = [], uv = [], idx = []; let n = 0; for (const s of [1, -1]) for (const [ay, az] of [[1, 0], [.5, .87], [.5, -.87]]) { p.push(0, -.16 * ay, -.16 * az, s * L, -3.0 * ay, -3.0 * az, s * L, 3.0 * ay, 3.0 * az, 0, .16 * ay, .16 * az); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; } geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); this.beam = new THREE.Mesh(geo, m(0)); this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m(1)); for (const o of [this.beam, this.halo]) { o.layers.set(LAY.FX); o.frustumCulled = false; o.renderOrder = 4; this.g.add(o); }
  }
  apply() { const e = this.env; this.k.value = e.lampK || 0; this.g.visible = this.k.value > .001; this.beam.rotation.y = e.lampA || 0; }
}
