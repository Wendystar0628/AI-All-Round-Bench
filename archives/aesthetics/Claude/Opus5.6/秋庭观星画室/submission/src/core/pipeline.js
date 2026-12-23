// 渲染管线：阴影 → 池面倒影 → 主通道(MRT) → AO → 描边 → 光效 → 泛光 → 调色 → 抗锯齿/多次累积
import * as THREE from '../../vendor/three.module.js';
import { U, uber, depthMat } from './materials.js';

const FS_VS = `out vec2 vUv; void main(){ vUv = position.xy*0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = `precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;`;
const DEP = `
uniform sampler2D tD; uniform mat4 uIP; uniform vec2 uTx;
vec3 vpos(vec2 uv){ float d = textureLod(tD, uv, 0.0).r; vec4 p = uIP*vec4(vec3(uv, d)*2.0 - 1.0, 1.0); return p.xyz/p.w; }
vec3 octD(vec2 e){ e = e*2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t); return normalize(n); }
`;

const AO_FS = `${HEAD}${DEP}
uniform sampler2D tG; uniform float uPx;
void main(){
  vec4 g = textureLod(tG, vUv, 0.0); vec3 p = vpos(vUv), n = octD(g.xy);
  if (p.z < -150.0) { o = vec4(1.0); return; }
  float R = clamp(-p.z*0.045, 0.10, 0.55), rs = R/(-p.z*uPx), occ = 0.0;   // 屏幕半径（像素）
  rs = min(rs, 90.0);
  float a0 = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))*6.2831;
  for (int i = 0; i < 12; i++){
    float t = (float(i) + 0.5)/12.0, a = a0 + t*6.2831*5.0; vec2 uv = vUv + vec2(cos(a), sin(a))*sqrt(t)*rs*uTx;
    vec3 v = vpos(uv) - p; float vv = dot(v, v), vn = dot(v, n);
    occ += max(0.0, vn - 0.012*(-p.z)*0.12 - 0.004)/(vv + 0.0025)*max(0.0, 1.0 - vv/(R*R))*R;
  }
  o = vec4(clamp(1.0 - occ*0.42, 0.0, 1.0));
}`;
const AOB_FS = `${HEAD}${DEP}
uniform sampler2D tA;
void main(){
  float z = vpos(vUv).z, s = 0.0, w = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++){
    vec2 uv = vUv + vec2(x, y)*uTx; float k = exp(-abs(vpos(uv).z - z)/(0.012*-z + 0.01)); s += textureLod(tA, uv, 0.0).r*k; w += k;
  }
  o = vec4(s/max(w, 1e-4));
}`;

const INK_FS = `${HEAD}${DEP}
uniform sampler2D tC, tG, tA; uniform float uPx, uW, uInk; uniform vec3 uSunV; uniform mat4 uPr;
void main(){
  vec4 c = textureLod(tC, vUv, 0.0), g = textureLod(tG, vUv, 0.0);
  float d0 = textureLod(tD, vUv, 0.0).r;
  if (d0 > 0.999999) { o = vec4(c.rgb, 1.0); return; }
  vec3 p = vpos(vUv), n = octD(g.xy); float z = -p.z, px = z*uPx, e = 0.0;
  float gz = clamp(abs(dot(n, normalize(p))), 0.12, 1.0);
  for (int i = 0; i < 4; i++){
    vec2 dir = i == 0 ? vec2(1,0) : i == 1 ? vec2(0,1) : i == 2 ? vec2(-1,0) : vec2(0,-1);
    vec2 uv = vUv + dir*uTx*uW; vec3 q = vpos(uv); vec4 h = textureLod(tG, uv, 0.0);
    float dz = -q.z - z, off = abs(dot(n, q - p));
    float de = smoothstep(2.2, 4.4, off/(px*uW))*step(0.0, dz);
    e = max(e, de);
    if (i < 2){
      float ne = smoothstep(0.24, 0.62, 1.0 - dot(n, octD(h.xy)))*0.62, ie = smoothstep(0.004, 0.010, abs(h.b - g.b))*0.62;
      float near = 1.0 - smoothstep(1.0, 5.0, abs(dz)/(px*uW)*gz);
      e = max(e, max(ne, ie)*near*step(0.02, h.a));
    }
  }
  float fade = mix(1.0, 0.60, smoothstep(9.0, 42.0, z));
  float line = e*g.a*fade*uInk;
  // 逆光亮边：沿太阳在画面上的方向探一步，外侧更远就是受光轮廓
  vec4 s = uPr*vec4(p + uSunV*0.2, 1.0); vec2 sd = s.xy/s.w*0.5 + 0.5 - vUv; float sl = length(sd/uTx); sd = sl > 0.01 ? sd/sl : vec2(0.0);
  float w2 = min(uW*2.6, 0.035/px);
  float rz = -vpos(vUv + sd*w2).z - z;
  float rim = smoothstep(0.03 + px*2.0, 0.10 + px*6.0, rz)*c.a*smoothstep(0.9, 1.6, w2);
  float ao = textureLod(tA, vUv, 0.0).r; ao = smoothstep(0.16, 0.86, ao);
  vec3 k = c.rgb*mix(vec3(0.50,0.44,0.62), vec3(1.0), ao);
  vec3 ink = k*vec3(0.36,0.27,0.34) + vec3(0.015,0.0,0.02);
  k = mix(k, ink, line*0.86*(1.0 - 0.80*rim));
  k += (k*0.75 + vec3(0.20,0.13,0.05))*vec3(1.0,0.86,0.58)*rim*0.62;
  o = vec4(k, 1.0);
}`;

const PRE_FS = `${HEAD} uniform sampler2D t; uniform vec2 uTx;
void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++){ vec2 d = vec2(i&1, i>>1)*2.0 - 1.0; vec3 s = min(textureLod(t, vUv + d*uTx, 0.0).rgb, vec3(3.0)); float l = max(s.r, max(s.g, s.b)); c += s*smoothstep(0.90, 1.35, l); } o = vec4(c*0.25, 1.0); }`;
const DN_FS = `${HEAD} uniform sampler2D t; uniform vec2 uTx;
void main(){ vec3 c = textureLod(t, vUv, 0.0).rgb*4.0; for (int i = 0; i < 4; i++){ vec2 d = vec2(i&1, i>>1)*2.0 - 1.0; c += textureLod(t, vUv + d*uTx, 0.0).rgb; } o = vec4(c/8.0, 1.0); }`;
const UP_FS = `${HEAD} uniform sampler2D t; uniform vec2 uTx; uniform float uK;
void main(){ vec3 c = vec3(0.0);
  c += textureLod(t, vUv + vec2(-2,0)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(2,0)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(0,2)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(0,-2)*uTx, 0.0).rgb;
  c += 2.0*(textureLod(t, vUv + vec2(1,1)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(-1,1)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(1,-1)*uTx, 0.0).rgb + textureLod(t, vUv + vec2(-1,-1)*uTx, 0.0).rgb);
  o = vec4(c/12.0*uK, 1.0); }`;
const FIN_FS = `${HEAD} uniform sampler2D t, tB, uBrush; uniform vec2 uRes; uniform float uBloom;
void main(){
  vec3 c = textureLod(t, vUv, 0.0).rgb + textureLod(tB, vUv, 0.0).rgb*uBloom;
  // 高光收肩：一半按亮度整体压、保住色相，一半逐通道压、留住亮感
  float m = max(c.r, max(c.g, c.b)), ms = min(m, 0.86) + 0.14*(1.0 - exp(-max(m - 0.86, 0.0)/0.26)); vec3 hi = max(c - 0.86, 0.0); c = mix(min(c, 0.86) + 0.14*(1.0 - exp(-hi/0.26)), c*(ms/max(m, 1e-3)), 0.55);
  float l = dot(c, vec3(0.3,0.59,0.11));
  c = mix(vec3(l), c, 1.02);
  c += vec3(0.018,0.006,-0.022)*smoothstep(0.35, 0.95, l) + vec3(-0.008,-0.002,0.020)*smoothstep(0.55, 0.05, l);
  c = mix(c, c*c*(3.0 - 2.0*c), 0.10);
  vec2 q = (vUv - 0.5)*vec2(1.0, 0.86); c *= mix(vec3(1.0), vec3(0.80,0.865,0.925), smoothstep(0.36, 0.88, length(q)));
  float g = texture(uBrush, vUv*uRes/900.0).b - 0.5; c += g*0.012;
  o = vec4(clamp(c, 0.0, 1.0), dot(clamp(c, 0.0, 1.0), vec3(0.299,0.587,0.114)));
}`;
const FXAA_FS = `${HEAD} uniform sampler2D t; uniform vec2 uTx;
float L(vec2 p){ return textureLod(t, p, 0.0).a; }
void main(){
  vec4 m = textureLod(t, vUv, 0.0); float M = m.a;
  float N = L(vUv + vec2(0,1)*uTx), S = L(vUv - vec2(0,1)*uTx), E = L(vUv + vec2(1,0)*uTx), W = L(vUv - vec2(1,0)*uTx);
  float mx = max(M, max(max(N,S), max(E,W))), mn = min(M, min(min(N,S), min(E,W))), r = mx - mn;
  if (r < max(0.035, mx*0.10)) { o = vec4(m.rgb, 1.0); return; }
  float NW = L(vUv + vec2(-1,1)*uTx), NE = L(vUv + vec2(1,1)*uTx), SW = L(vUv + vec2(-1,-1)*uTx), SE = L(vUv + vec2(1,-1)*uTx);
  float sub = clamp(abs((2.0*(N+S+E+W) + NW+NE+SW+SE)/12.0 - M)/r, 0.0, 1.0); sub = sub*sub*(3.0 - 2.0*sub); sub = sub*sub*0.6;
  bool hz = abs(NW + SW - 2.0*W) + 2.0*abs(N + S - 2.0*M) + abs(NE + SE - 2.0*E) >= abs(NW + NE - 2.0*N) + 2.0*abs(W + E - 2.0*M) + abs(SW + SE - 2.0*S);
  float a = hz ? N : E, b = hz ? S : W; float ga = abs(a - M), gb = abs(b - M), st = hz ? uTx.y : uTx.x; float la;
  if (ga >= gb) la = (a + M)*0.5; else { st = -st; la = (b + M)*0.5; ga = gb; }
  vec2 uv = vUv; if (hz) uv.y += st*0.5; else uv.x += st*0.5;
  vec2 k = hz ? vec2(uTx.x, 0) : vec2(0, uTx.y), u1 = uv - k, u2 = uv + k; float e1 = L(u1) - la, e2 = L(u2) - la; bool d1 = abs(e1) >= ga*0.25, d2 = abs(e2) >= ga*0.25;
  for (int i = 0; i < 9; i++){ float q = i < 4 ? 1.0 : (i < 7 ? 2.0 : 4.0); if (!d1){ u1 -= k*q; e1 = L(u1) - la; d1 = abs(e1) >= ga*0.25; } if (!d2){ u2 += k*q; e2 = L(u2) - la; d2 = abs(e2) >= ga*0.25; } if (d1 && d2) break; }
  float D1 = hz ? vUv.x - u1.x : vUv.y - u1.y, D2 = hz ? u2.x - vUv.x : u2.y - vUv.y; bool n1 = D1 < D2; float D = min(D1, D2), T = D1 + D2;
  float of = ((n1 ? e1 : e2) < 0.0) != (M - la < 0.0) ? 0.5 - D/T : 0.0; of = max(of, sub);
  vec2 f = vUv; if (hz) f.y += of*st; else f.x += of*st;
  o = vec4(textureLod(t, f, 0.0).rgb, 1.0);
}`;
const CPY_FS = `${HEAD} uniform sampler2D t; uniform float uK; uniform float uDith; uniform vec2 uRes;
void main(){ vec3 c = textureLod(t, vUv, 0.0).rgb; float n = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; o = vec4(c + n*uDith/255.0, uK); }`;

export class Pipeline {
  constructor(canvas, o = {}) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
    r.setClearColor(0x000000, 0); r.setPixelRatio(1);
    this.cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.fsm = new THREE.Mesh(g); this.fsm.frustumCulled = false; this.fss = new THREE.Scene(); this.fss.add(this.fsm); this.fss.matrixWorldAutoUpdate = false;
    const M = (fs, u, extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...extra });
    const V = (v) => ({ value: v });
    this.uD = V(null); this.uIP = V(new THREE.Matrix4()); this.uPx = V(0);
    this.mAO = M(AO_FS, { tD: this.uD, uIP: this.uIP, uTx: V(new THREE.Vector2()), tG: V(null), uPx: V(0) });
    this.mAOB = M(AOB_FS, { tD: this.uD, uIP: this.uIP, uTx: V(new THREE.Vector2()), tA: V(null) });
    this.mInk = M(INK_FS, { tD: this.uD, uIP: this.uIP, uTx: V(new THREE.Vector2()), tC: V(null), tG: V(null), tA: V(null), uPx: this.uPx, uW: V(1), uInk: V(1), uSunV: V(new THREE.Vector3()), uPr: V(new THREE.Matrix4()) });
    this.mPre = M(PRE_FS, { t: V(null), uTx: V(new THREE.Vector2()) });
    this.mDn = M(DN_FS, { t: V(null), uTx: V(new THREE.Vector2()) });
    this.mUp = M(UP_FS, { t: V(null), uTx: V(new THREE.Vector2()), uK: V(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.mFin = M(FIN_FS, { t: V(null), tB: V(null), uBrush: U.uBrush, uRes: V(new THREE.Vector2()), uBloom: V(0.55) });
    this.mFx = M(FXAA_FS, { t: V(null), uTx: V(new THREE.Vector2()) });
    this.mCpy = M(CPY_FS, { t: V(null), uK: V(1), uDith: V(1), uRes: V(new THREE.Vector2()) });
    this.mAcc = M(CPY_FS, { t: V(null), uK: V(1), uDith: V(0), uRes: V(new THREE.Vector2()) }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });

    // 阴影
    const S = (this.shRes = o.shadow || 4096);
    const dt = new THREE.DepthTexture(S, S, THREE.FloatType); dt.compareFunction = THREE.LessEqualCompare; dt.magFilter = dt.minFilter = THREE.LinearFilter;
    this.shRT = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: dt, generateMipmaps: false });
    this.shCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
    U.uShMap.value = dt; U.uShDep.value = this.shRT.texture;

    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.fx = new THREE.Scene(); this.fx.matrixWorldAutoUpdate = false;
    this.w = this.h = 0; this.reflectors = []; this.shEvery = 1; this.fc = 0; this.ms = o.msaa || 4;
    // 光效通道共用的深度信息
    this.fxU = { tD: this.uD, uIP: this.uIP, uRes: V(new THREE.Vector2()), uPx: this.uPx, uCamW: V(new THREE.Matrix4()) };
  }
  resize(w, h) {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0);
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.r.setSize(w, h, false);
    for (const k of ['main', 'rB', 'rC', 'ao', 'ao2', 'acc']) this[k]?.dispose();
    (this.bl || []).forEach((t) => t.dispose()); (this.bu || []).forEach((t) => t.dispose());
    const N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false };
    const L = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false };
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(w, h, { count: 2, samples: this.ms, type: THREE.HalfFloatType, ...N, depthBuffer: true, depthTexture: dt });
    this.main.storeMultisampledDepthBuffer = true;
    this.main.textures[1].type = THREE.UnsignedByteType;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.ao = new THREE.WebGLRenderTarget(hw, hh, { ...L, type: THREE.UnsignedByteType, format: THREE.RedFormat });
    this.ao2 = this.ao.clone();
    this.rB = new THREE.WebGLRenderTarget(w, h, { ...L, type: THREE.HalfFloatType });
    this.rC = new THREE.WebGLRenderTarget(w, h, { ...L, type: THREE.UnsignedByteType });
    this.acc = null; this.bl = []; this.bu = [];
    let bw = hw, bh = hh;
    for (let i = 0; i < 6; i++) { this.bl.push(new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), { ...L, type: THREE.HalfFloatType })); bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); }
  }
  // 太阳相机：在光空间里贴紧整块底座
  fitSun(box) {
    const s = U.uSun.value, c = this.shCam, up = new THREE.Vector3(0, 1, 0);
    c.position.copy(s).multiplyScalar(30); c.up.copy(up); c.lookAt(0, 0, 0); c.updateMatrixWorld(true);
    const v = new THREE.Vector3(), mn = new THREE.Vector3(1e9, 1e9, 1e9), mx = mn.clone().negate();
    for (const [x, y, z] of box) { v.set(x, y, z).applyMatrix4(c.matrixWorldInverse); mn.min(v); mx.max(v); }
    c.left = mn.x; c.right = mx.x; c.bottom = mn.y; c.top = mx.y; c.near = -mx.z - 0.5; c.far = -mn.z + 0.5; c.updateProjectionMatrix();
    const e = c.matrixWorld.elements;
    U.uShX.value.set(e[0], e[1], e[2]); U.uShY.value.set(e[4], e[5], e[6]);
    U.uShExt.value.set(c.right - c.left, c.top - c.bottom, c.far - c.near);
    U.uShM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  pass(mat, rt) { this.fsm.material = mat; this.r.setRenderTarget(rt); this.r.render(this.fss, this.cam2); }
  // 所有通道的着色器先并行编译好，首帧不卡；等待时页面照常响应
  async warm(cam) {
    const r = this.r, L = this.meshes, q = new THREE.Scene(), jobs = []; for (const m of [this.mAO, this.mAOB, this.mInk, this.mPre, this.mDn, this.mUp, this.mFin, this.mFx, this.mCpy, this.mAcc]) q.add(new THREE.Mesh(this.fsm.geometry, m));
    jobs.push(r.compileAsync(this.scene, cam), r.compileAsync(this.fx, cam), r.compileAsync(q, this.cam2));
    for (const m of L) { m._m = m.material; const d = m.userData.depth; if (d !== false) m.material = d || depthMat(m.material); } jobs.push(r.compileAsync(this.scene, this.shCam)); for (const m of L) m.material = m._m;
    await Promise.all(jobs);
  }
  collect() { this.meshes = []; this.scene.traverse((o) => { if (o.isMesh) this.meshes.push(o); }); }
  shadows() {
    const r = this.r, L = this.meshes;
    for (const m of L) { m._m = m.material; m._v = m.visible; const d = m.userData.depth; if (m.userData.castOnly) m.visible = true; else if (d === false) m.visible = false; if (m.visible) m.material = d || depthMat(m.material); }
    r.setRenderTarget(this.shRT); r.setClearColor(0xffffff, 1); r.clear(true, true, false); r.setClearColor(0x000000, 0);
    r.render(this.scene, this.shCam);
    for (const m of L) { m.material = m._m; m.visible = m._v; }
  }
  // 平面倒影：镜像相机，只画会映进去的东西
  reflect(cam) {
    const r = this.r;
    for (const f of this.reflectors) {
      if (!f.active(cam)) { f.on = false; continue; }
      f.on = true;
      const rw = Math.min(1600, Math.round(this.w * f.scale)), rh = Math.max(2, Math.round((rw * this.h) / this.w));
      if (!f.rt || f.rt.width !== rw || f.rt.height !== rh) { f.rt?.dispose(); f.rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, samples: 2, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); }
      f.setup(cam);
      for (const m of this.meshes) { m._v = m.visible; if (m.visible && !(m.userData.reflect & f.bit)) m.visible = false; }
      const eye = U.uEye.value.clone(); U.uEye.value.setFromMatrixPosition(f.cam.matrixWorld); f.clip(true);
      r.setRenderTarget(f.rt); r.clear(true, true, false); r.render(this.scene, f.cam);
      U.uEye.value.copy(eye); f.clip(false);
      for (const m of this.meshes) m.visible = m._v;
      f.uTex.value = f.rt.texture; f.uMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(f.cam.projectionMatrix).multiply(f.cam.matrixWorldInverse);
    }
  }
  once(cam, target) {
    const r = this.r, w = this.w, h = this.h;
    U.uViewM.value.copy(cam.matrixWorldInverse);
    r.setRenderTarget(this.main); r.clear(true, true, false); r.render(this.scene, cam);
    const px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / cam.zoom / h, T = this.main.textures;
    this.uD.value = this.main.depthTexture; this.uIP.value.copy(cam.projectionMatrixInverse); this.uPx.value = px;
    this.mAO.uniforms.tG.value = T[1]; this.mAO.uniforms.uTx.value.set(2 / w, 2 / h); this.mAO.uniforms.uPx.value = px * 2; this.pass(this.mAO, this.ao);
    this.mAOB.uniforms.tA.value = this.ao.texture; this.mAOB.uniforms.uTx.value.set(2 / w, 2 / h); this.pass(this.mAOB, this.ao2);
    const k = this.mInk.uniforms; k.tC.value = T[0]; k.tG.value = T[1]; k.tA.value = this.ao2.texture; k.uTx.value.set(1 / w, 1 / h); k.uW.value = Math.max(1, h / 1250);
    k.uSunV.value.copy(U.uSun.value).transformDirection(cam.matrixWorldInverse); k.uPr.value.copy(cam.projectionMatrix); this.pass(this.mInk, this.rB);
    if (this.fx.children.length) { this.fxU.uRes.value.set(w, h); this.fxU.uCamW.value.copy(cam.matrixWorld); r.setRenderTarget(this.rB); r.render(this.fx, cam); }
    // 泛光
    let src = this.rB, sw = w, sh = h;
    this.mPre.uniforms.t.value = src.texture; this.mPre.uniforms.uTx.value.set(0.5 / sw, 0.5 / sh); this.pass(this.mPre, this.bl[0]);
    for (let i = 1; i < this.bl.length; i++) { const s = this.bl[i - 1]; this.mDn.uniforms.t.value = s.texture; this.mDn.uniforms.uTx.value.set(1 / s.width, 1 / s.height); this.pass(this.mDn, this.bl[i]); }
    for (let i = this.bl.length - 1; i > 0; i--) { const s = this.bl[i]; this.mUp.uniforms.t.value = s.texture; this.mUp.uniforms.uTx.value.set(0.5 / s.width, 0.5 / s.height); this.mUp.uniforms.uK.value = 0.85; this.pass(this.mUp, this.bl[i - 1]); }
    const f = this.mFin.uniforms; f.t.value = this.rB.texture; f.tB.value = this.bl[0].texture; f.uRes.value.set(w, h); this.pass(this.mFin, target);
  }
  // samples=1 实时；>1 时每次错开亚像素，累积成干净的线条
  render(cam, samples = 1) {
    const r = this.r, w = this.w, h = this.h; r.info.reset();
    this.scene.updateMatrixWorld(); this.fx.updateMatrixWorld();
    cam.aspect = w / h; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    U.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    if (this.fc++ % this.shEvery === 0 || samples > 1) this.shadows();
    this.reflect(cam);
    if (samples <= 1) {
      this.once(cam, this.rC);
      this.mFx.uniforms.t.value = this.rC.texture; this.mFx.uniforms.uTx.value.set(1 / w, 1 / h); this.pass(this.mFx, null);
      return;
    }
    if (!this.acc) this.acc = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    for (let i = 0; i < samples; i++) {
      const a = (i * 0.754877666 + 0.5) % 1, b = (i * 0.569840291 + 0.5) % 1;
      cam.setViewOffset(w, h, (a - 0.5) * 1.1, (b - 0.5) * 1.1, w, h); cam.updateProjectionMatrix();
      this.once(cam, this.rC);
      this.mAcc.uniforms.t.value = this.rC.texture; this.mAcc.uniforms.uK.value = 1 / (i + 1); this.pass(this.mAcc, this.acc);
    }
    cam.clearViewOffset(); cam.updateProjectionMatrix();
    this.mCpy.uniforms.t.value = this.acc.texture; this.mCpy.uniforms.uK.value = 1; this.pass(this.mCpy, null);
  }
}
