// 丝：全片唯一的线。折线 → 面向镜头的带子，按圆柱着色，可生长、可走光。
import * as THREE from '../../vendor/three.module.js';
import { U } from './stage.js';
import { COMMON, LIGHT, SHADE } from './glsl.js';

/** lines: [{pts:[[x,y,z]...], id?, a?:[4]}] */
export function threadGeometry(lines) {
  let nv = 0, ni = 0; for (const l of lines) { nv += l.pts.length * 2; ni += (l.pts.length - 1) * 6; }
  const prev = new Float32Array(nv * 3), pos = new Float32Array(nv * 3), next = new Float32Array(nv * 3), m = new Float32Array(nv * 4), a = new Float32Array(nv * 4), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  lines.forEach((l, li) => {
    const P = l.pts, n = P.length; const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    const rnd = l.id ?? ((Math.sin(li * 127.1 + 3.7) * 43758.5453) % 1 + 1) % 1;
    for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) {
      const p = P[i], q = i ? P[i - 1] : [2 * p[0] - P[1][0], 2 * p[1] - P[1][1], 2 * p[2] - P[1][2]], r = i < n - 1 ? P[i + 1] : [2 * p[0] - P[i - 1][0], 2 * p[1] - P[i - 1][1], 2 * p[2] - P[i - 1][2]];
      pos.set(p, v * 3); prev.set(q, v * 3); next.set(r, v * 3); m.set([s * 2 - 1, L[i], L[n - 1], rnd], v * 4); a.set(l.a || [0, 0, 0, 0], v * 4);
      if (i < n - 1 && s === 0) { idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], k); k += 6; } v++;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPrev', new THREE.BufferAttribute(prev, 3)); g.setAttribute('aNext', new THREE.BufferAttribute(next, 3)); g.setAttribute('aM', new THREE.BufferAttribute(m, 4)); g.setAttribute('aA', new THREE.BufferAttribute(a, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}

const VERT = /* glsl */`
in vec3 aPrev, aNext; in vec4 aM, aA; uniform float uWidth, uMinPx, uPxScale, uFat; out vec3 vW; out vec4 vM; out vec4 vA; out float vAl; out vec3 vS; out vec3 vF; out vec3 vTan; out float vPxU;
//HEAD
vec3 warp(vec3 p, vec4 m, vec4 a){
//WARP
return p; }
void main(){
  vec3 P = (modelMatrix*vec4(warp(position, aM, aA),1.)).xyz, A = (modelMatrix*vec4(warp(aPrev, aM, aA),1.)).xyz, B = (modelMatrix*vec4(warp(aNext, aM, aA),1.)).xyz;
  float ms = length(modelMatrix[0].xyz);
  vec3 C = normalize(cameraPosition-P), d0 = P-A, d1 = B-P; d0 = length(d0)>1e-9?normalize(d0):normalize(d1); d1 = length(d1)>1e-9?normalize(d1):d0;
  vec3 t = normalize(d0+d1+d0*1e-4), s = normalize(cross(t,C)), s0 = normalize(cross(d0,C)); float k = 1./max(.42, dot(s,s0));
  float dist = max(1e-6, -(viewMatrix*vec4(P,1.)).z), ppu = uPxScale/dist; float wm = 1.;
  //WIDTH
  float w = uWidth*wm*ms*(1.+uFat); float wp = w*ppu; float W = max(w, uMinPx/ppu); vAl = min(1., wp/uMinPx); vPxU = ppu*ms;
  W += 1.4/ppu; // 留一像素给抗锯齿
  vM = aM; vA = aA; vS = s; vF = C; vTan = t; vM.x = aM.x*(W*ppu)/max(max(wp,uMinPx),1e-3);
  vec3 Q = P + s*aM.x*W*.5*k; vW = Q; gl_Position = projectionMatrix*viewMatrix*vec4(Q,1.);
}`;

const FRAG = /* glsl */`
uniform float uGrow, uSpread, uPulse, uPulseSpeed, uPulseLen, uPulseTail, uLum, uAlpha, uEmisDay, uEmisNight, uRev; uniform vec3 uCol, uPulseCol, uNightCol; in vec3 vW; in vec4 vM; in vec4 vA; in float vAl; in vec3 vS, vF, vTan; in float vPxU;
//HEADF
void main(){
  float x = vM.x, len = vM.y, tot = vM.z, rnd = vM.w; float n = nightAt(vW);
  //NIGHT
  float gk = clamp(uGrow*(1.+uSpread)-vA.x*uSpread, 0., 1.); float cut = 1.; float gEnd = gk*(tot+1e-4); cut *= step(len, gEnd)*step(1e-5, gk);
  float ex = fwidth(x); float al = sat((1.-abs(x))/max(ex,1e-4)+.5)*vAl*uAlpha*cut;
  float ph = (uRev>.5?tot-len:len) - uTime*uPulseSpeed; float cyc = fract(ph/uPulseLen + rnd); float pul = exp(-(1.-cyc)*uPulseLen/uPulseTail)*uPulse;
  vec3 col = uCol; float extra = 0.;
  //MOD
  if (al < .003) discard;
  float nx = clamp(x,-1.,1.); vec3 N = normalize(vS*nx + vF*sqrt(max(0.,1.-nx*nx))); vec3 V = normalize(cameraPosition-vW);
  Surf s = surf(col, 1., .34); vec3 c = shade(s, vW, N, V, n, 1.);
  c = mix(c, c*.35 + col*.55, .45*(1.-n)) ;
  c += uNightCol*uEmisNight*n + col*uEmisDay*(1.-n);
  c += uPulseCol*pul*uLum*(1.+extra);
  float head = exp(-abs(gEnd-len)*vPxU/14.)*step(gk,.999)*step(.001,gk); c += vec3(1.,.9,.6)*head*3.0;
  //LAST
  if (!(dot(c,c) < 1e7)) c = vec3(0.);
  o_ = vec4(c, sat(al));
}`;

export function threadMaterial(o = {}) {
  const u = {
    ...U, uWidth: { value: o.width ?? .2 }, uMinPx: { value: o.minPx ?? 1.1 }, uFat: { value: 0 }, uGrow: { value: 1 }, uSpread: { value: o.spread ?? 0 }, uPulse: { value: o.pulse ?? 0 }, uPulseSpeed: { value: o.speed ?? 20 }, uPulseLen: { value: o.gap ?? 40 }, uPulseTail: { value: o.tail ?? 6 }, uLum: { value: o.lum ?? 3 },
    uAlpha: { value: o.alpha ?? 1 }, uEmisDay: { value: o.emisDay ?? .05 }, uEmisNight: { value: o.emisNight ?? .5 }, uRev: { value: o.rev ? 1 : 0 },
    uCol: { value: new THREE.Color().setRGB(...(o.color || [1, .69, .27])) }, uNightCol: { value: new THREE.Color().setRGB(...(o.nightColor || o.color || [1, .62, .22])) }, uPulseCol: { value: new THREE.Color().setRGB(...(o.pulseColor || [1, .92, .70])) }, ...(o.uniforms || {}),
  };
  const head = COMMON + LIGHT + SHADE;
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: u, transparent: o.opaque ? false : true, depthWrite: !!o.opaque, depthTest: o.depthTest ?? true, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
    vertexShader: VERT.replace('//HEAD', o.head || '').replace('//WARP', o.warp || '').replace('//WIDTH', o.widthMod || ''),
    fragmentShader: 'layout(location=0) out vec4 o_;\n' + head + FRAG.replace('//HEADF', o.headF || '').replace('//MOD', o.mod || '').replace('//NIGHT', o.night || '').replace('//LAST', o.last || ''),
  });
  if (o.a2c) { m.alphaToCoverage = true; m.transparent = false; m.depthWrite = true; }
  return m;
}

/** 丝在地上的软影：同一几何加宽、压暗 */
export function threadShadowMaterial(src, o = {}) {
  const u = { ...src.uniforms, uFat: { value: o.fat ?? 1.8 }, uShA: { value: o.alpha ?? .5 }, uOff: { value: new THREE.Vector3(...(o.offset || [.25, -.05, .18])) } };
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: VERT.replace('//HEAD', (o.head || '') + 'uniform vec3 uOff;').replace('//WARP', (o.warp || '') + '\n p += uOff;'),
    fragmentShader: `layout(location=0) out vec4 o_;\n` + COMMON + `uniform float uGrow, uSpread, uAlpha, uShA; in vec3 vW; in vec4 vM; in vec4 vA; in float vAl; in vec3 vS, vF, vTan; in float vPxU;
      void main(){ float gk = clamp(uGrow*(1.+uSpread)-vA.x*uSpread, 0., 1.); if (gk < 1e-5 || vM.y > gk*(vM.z+1e-4)) discard; float n = nightAt(vW); float a = smoothstep(1.,.0,abs(vM.x))*uShA*vAl*uAlpha*(1.-n*.6); o_ = vec4(mix(vec3(.004,.022,.014), vec3(.001,.002,.008), n), a); }` });
}
