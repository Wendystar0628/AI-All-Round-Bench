// 实例化圆角盒：全片的实体几乎都由它搭成。材质编号决定表面做法，图案按毫米计算，可近看。
import * as THREE from '../../vendor/three.module.js';
import { U } from './stage.js';
import { COMMON, LIGHT, SHADE, SHADOW } from './glsl.js';

/** seg: 倒角分段。顶点 = 角的符号 + 倒角法线，尺寸在着色器里展开，倒角半径不随尺寸缩放 */
export function roundedBox(seg = 1) {
  const pos = [], nrm = [], face = [], idx = []; const N = seg * 2 + 2;
  const F = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [a, b, c, s] of F) {
    const base = pos.length / 3;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const f = k => seg === 0 ? 0 : k <= seg ? -(1 - k / seg) : (k - seg - 1) / seg; const sg = k => k <= seg ? -1 : 1;
      const n = [0, 0, 0], p = [0, 0, 0]; n[a] = f(i); n[b] = f(j); n[c] = s; const l = Math.hypot(...n); p[a] = sg(i); p[b] = sg(j); p[c] = s; const ff = [0, 0, 0]; ff[c] = s;
      pos.push(...p); nrm.push(n[0] / l, n[1] / l, n[2] / l); face.push(...ff);
    }
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const q = base + j * N + i; s > 0 ? idx.push(q, q + 1, q + N, q + 1, q + N + 1, q + N) : idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 3)); g.setIndex(idx); return g;
}
const LOD = [roundedBox(0), roundedBox(1), roundedBox(2)];

// —— 版图纹样：贴图、夜城顶面、机房地面共用 ——
export const LAYPAT = /* glsl */`
float lnE(float d, float w){ float f = fwidth(d)+1e-6; return sat((w-d)/f+.5)*min(1., w*2./f+.25); }
// q: 自矩形一角起的毫米坐标；返回 (调子, 线, 随机, 发光类别)
vec4 layPat(int t, vec2 q, vec2 s, float r){
  vec2 e2 = min(q, s-q); float ed = min(e2.x,e2.y); float l = lnE(ed, .020), tone = .18, em = 0.;
  if (t==0){ l = 0.; tone = .10; vec2 g = q/.42; l = .22*max(grid1(g.x,.03), grid1(g.y,.03)); }
  else if (t==1){ tone = .16; l = lnE(ed,.045); }
  else if (t==2){ tone = .24; l = .8*lnE(ed,.016); }
  else if (t==3){ vec2 g = q/s*vec2(8.,6.); l = max(l, .75*max(grid1(g.x,.075), grid1(g.y,.075))); tone = .84; em = 1.; }
  else if (t==4){ l = max(l, .8*grid1(q.x/s.x*14., .12)); tone = .42; em = .55; }
  else if (t==5){ vec2 g = q/s*vec2(4.,3.); l = max(l, .8*max(grid1(g.x,.07), grid1(g.y,.07))); tone = .66; em = .9; }
  else if (t==6){ vec2 g = q/vec2(.055,.14); l = max(l, .55*grid1(g.x,.14)); tone = .34; em = .45; }
  else if (t==7){ vec2 g = q/s*vec2(4.,2.); l = max(l, .9*max(grid1(g.x,.03), grid1(g.y,.035))); vec2 h = fract(g); l = max(l, .4*grid1(h.y*9.,.16)); tone = .50; em = .6; }
  else if (t==8){ l = max(l, .8*grid1(q.y/s.y*9.,.12)); tone = .30; em = .5; }
  else if (t==9){ l = max(l, .9*grid1(q.y/s.y*8.,.16)); tone = .58; em = .7; }
  else if (t==10){ l = max(l, .9*grid1(q.x/s.x*6.,.16)); tone = .56; em = .6; }
  else if (t==11){ l = max(l, grid1(q.y/s.y*3.,.18)); tone = .70; em = .8; }
  return vec4(tone, sat(l), r, em);
}
// 晶粒坐标 → SM 编号（0–79），q 为格内坐标
float smAt(vec2 uv, out vec2 q){
  float gi = uv.x < 12.8 ? 0. : 1., u0 = gi<.5 ? 1.75 : 13.15, gj = uv.y < 0. ? 0. : 1., v0 = gj<.5 ? -14.35 : 2.55;
  vec2 c = vec2((uv.x-u0)/2.675, (uv.y-v0)/2.36); q = fract(c); if (c.x<0.||c.x>=4.||c.y<0.||c.y>=5.) return -1.; vec2 k = floor(c); return (gi*2.+gj)*20.+k.y*4.+k.x;
}
`;

export const BOX_VERT = /* glsl */`
in vec3 aFace; in vec3 iPos, iSize; in vec4 iA, iB;
out vec3 vW, vN, vL, vS, vF, vC; out vec4 vB; out float vR; flat out int vM; out float vYaw; out float vSc;
//HEAD
void main(){
  vec3 pos = iPos, siz = iSize; vec4 iB_ = iB;
  //WARP
  float cy = cos(iA.w), sy = sin(iA.w); mat3 R = mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
  //ROT
  vec3 hs = siz*.5; float bev = min(iA.z, min(hs.x,min(hs.y,hs.z))); vec3 lp = position*(hs-bev) + normal*bev;
  //POST
  vec4 W = modelMatrix*vec4(R*lp+pos, 1.); vW = W.xyz; mat3 M3 = mat3(modelMatrix); vN = normalize(M3*(R*normal)); vL = lp; vS = siz; vF = aFace; vC = (modelMatrix*vec4(pos,1.)).xyz; vB = iB_; vR = iA.y; vM = int(iA.x+.5); vYaw = iA.w; vSc = length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix*viewMatrix*W;
}`;

// 表面做法
export const BOX_MATS = /* glsl */`
uniform sampler2D uLay; uniform float uLoad, uDieGlow, uFilm;
float load_(float id, float t){ // 每个 SM 的亮度：成片亮起，偶有明灭
  float h = hash11(id*1.37+2.1); float w = .5+.5*sin(t*(.6+h*.9)+h*40.); return smoothstep(h*.92, h*.92+.10, uLoad)*(.55+.45*w);
}
vec3 perturb(vec3 N, vec3 T, float a){ return normalize(N + T*a); }

Surf boxMat(int id, vec3 L, vec3 S, vec3 F, float ed, float rnd, vec4 B, vec3 P, vec3 V, inout vec3 N, float n){
  bool top = F.y > .5; vec2 q = top||F.y<-.5 ? L.xz : abs(F.x)>.5 ? L.zy : L.xy; vec2 qs = top||F.y<-.5 ? S.xz : abs(F.x)>.5 ? S.zy : S.xy;
  float nv = sat(abs(dot(N,V))); Surf s = surf(vec3(.05), 0., .5);
  if (id==0){ // 拉丝金
    q = abs(F.y)>.5 ? P.xz : q; float br = vnoise(vec2(q.x*.35, q.y*42.))*.6 + vnoise(vec2(q.x*1.3, q.y*90.))*.4; vec3 Tn = abs(F.y)>.5 ? vec3(0,0,1) : vec3(0,1,0); N = perturb(N, Tn, (br-.5)*.10);
    s = surf(mix(GOLD, vec3(1.,.78,.44), .35)*(.86+.14*br), 1., .27+.10*br); s.emis = n*vec3(.020,.011,.004)*(.6+.4*br);
  } else if (id==1){ // 阻焊面：近黑的石绿，走线微微鼓起
    s = surf(vec3(.010,.028,.022), 0., .42); s.f0 = vec3(.05);
    if (top){ vec2 a = abs(q); vec2 e = S.xz*.5-a; float hor = step(a.y*S.x, a.x*S.z); float c = hor>.5 ? q.y : q.x; float l = grid1(c/.62,.13)*step(.5, hash11(floor(c/.62+.5)*3.1+hor*7.)); s.alb += vec3(.030,.080,.058)*l; s.rough = .42-.12*l; }
    else { float l = grid1(L.y/.28,.10); s.alb = mix(vec3(.030,.052,.036), GOLDD*.7, l); s.metal = l*.8; s.rough = .5; }
  } else if (id==2){ // 中介层：密布的重布线
    s = surf(vec3(.020,.030,.044), .35, .32); vec2 a = abs(q); float l = max(grid1(q.x/.17,.12)*step(16.2,a.y), grid1(q.y/.17,.12)*step(a.x,1.2)); s.alb = mix(s.alb, GOLD*.8, l*.75); s.metal = mix(.35,1.,l);
    if (!top) { s.alb = vec3(.09,.075,.05); }
  } else if (id==3){ // 计算晶粒
    if (top){ vec2 uv = vec2(L.x*B.x + S.x*.5, L.z*B.x); vec2 tuv = vec2(uv.x/S.x, uv.y/S.z+.5); vec4 t = texture(uLay, tuv); vec2 cq; float sm = smAt(uv, cq);
      float h = .30 + .22*uFilm + .20*t.r + .05*t.b + .16*(tuv.y-.5) - .10*tuv.x + (sm>=0.? .020*hash11(sm+B.x*31.):0.); vec3 fc = filmColor(h, nv);
      vec3 al = mix(vec3(.050,.066,.090), fc, .35+.60*t.r)*(.42+.75*t.r); s = surf(al, 1., .13+.20*t.b*t.r); s.alb = mix(s.alb, vec3(1.,.76,.40), t.g*.70); s.f0 = s.alb;
      float id2 = sm + (B.x<0.?80.:0.); float ld = sm>=0. ? load_(id2, uTime) : .30*uLoad; float br = pow(t.b, 2.2); vec3 lc = mix(vec3(1.,.66,.27), vec3(.55,1.,.26), step(.62, hash11(id2*3.3+1.)));
      s.emis = n*uDieGlow*( t.a*ld*lc*(.16 + 1.9*br)*(1.-t.g*.85) + t.g*vec3(.50,.32,.10)*.26 );
      s.alb = mix(s.alb, s.alb*vec3(.30,.40,.75), n); s.f0 = s.alb;
    } else { float y = (L.y+S.y*.5)/S.y; float l = grid1(y*11.,.14)*step(y,.45); s = surf(mix(vec3(.10,.13,.19), GOLD, l*.8), 1., .22); s.emis = n*uDieGlow*l*vec3(.9,.5,.14)*.7; }
  } else if (id==4||id==5){ // HBM：金色晶片层
    s = surf(mix(GOLD,vec3(1.,.80,.48),.3)*.92, 1., .24);
    if (top){ vec2 a = q/qs+.5; float l = lnE(ed,.05); float bus = step(abs(q.x),qs.x*.42)*grid1(q.x/.30,.10)*smoothstep(.55,.35,abs(q.y)); float ce = max(grid1(q.x/(qs.x/8.),.012), grid1(q.y/(qs.y/4.),.012)); float br = vnoise(vec2(q.x*.5,q.y*36.)); N = perturb(N, vec3(0,0,1),(br-.5)*.07);
      s.alb *= 1.-.45*sat(l+ce+bus*.6); s.rough = .22+.10*br; s.emis = n*(vec3(1.,.55,.16)*(l*.55+bus*.75+ce*.25))*uDieGlow*.9; }
    else { float y = L.y/S.y; s.alb = mix(vec3(.13,.11,.10), GOLD, .55+.45*step(.0,y)); s.rough=.3; s.emis = n*vec3(1.,.52,.14)*lnE(abs(L.y),.02)*uDieGlow*.8; }
    s.alb = mix(s.alb, s.alb*vec3(.40,.42,.62), n);
  } else if (id==6){ // 电容
    float en = step(S.x*.28, abs(L.x)); s = surf(mix(vec3(.30,.19,.10), vec3(.92,.84,.70), en), en, .32);
  } else if (id==7){ s = surf(GOLD, 1., .22); }
  else if (id==8){ s = surf(vec3(.012,.013,.016), .0, .36); s.f0 = vec3(.055); float g = vnoise(q*7.); s.rough = .36+.1*g; }
  else if (id==9){ float br = vnoise(vec2(q.x*.12,q.y*11.)); s = surf(vec3(.78,.78,.74)*(.9+.1*br), 1., .30+.1*br); }
  else if (id==15){ s = surf(vec3(.16,.22,.36), 1., .20); if (top){ float l = grid1(q.y/.10,.16); s.alb = mix(s.alb, GOLD, l); } s.emis = n*GOLD*.2; }
  else if (id==14){ // 基板内层：铜图形
    s = surf(vec3(.020,.060,.044), 0., .5);
    if (top){ vec2 g = q*1.0; float k = B.y; vec2 c = floor(g/3.2); float h = hash12(c+k*9.1); vec2 f = fract(g/3.2)-.5; if (h>.5) f = f.yx; float l = grid1(f.y*3.2/.40,.22)*step(abs(f.x),.46); float pad = smoothstep(.30,.26,length(fract(g/1.6)-.5)*1.6); float pl = step(abs(q.x),S.x*.42)*step(abs(q.y),S.z*.42); s.alb = mix(s.alb, COPPER, pl*sat(k<1.5?l:pad)); s.metal = pl*sat(k<1.5?l:pad); s.rough = .32; }
    else { s.alb = mix(vec3(.05,.10,.07), COPPER, grid1(L.y/(S.y/3.),.16)); s.metal = grid1(L.y/(S.y/3.),.16); }
  }
  //MATS
  return s;
}
`;

const BOX_FRAG = /* glsl */`
in vec3 vW, vN, vL, vS, vF, vC; in vec4 vB; in float vR; flat in int vM; in float vYaw, vSc;
uniform mat4 projectionMatrix; uniform float uCut, uGhost, uLine, uFade;
void main(){
  vec3 V = normalize(cameraPosition-vW), N = normalize(vN), P = vW, L = vL, F = vF; bool cap = false;
#ifdef CUT
  float sd = seamSide(vW); gl_FragDepth = gl_FragCoord.z;
  if (uCut > .5) {
    if (sd > 0.) { // 被剖去的一侧：只留金线轮廓
      vec3 e0 = vS*.5-abs(vL); if (vM==0) e0.x = 1e3; float d0 = abs(vF.y)>.5 ? min(e0.x,e0.z) : abs(vF.x)>.5 ? min(e0.y,e0.z) : min(e0.x,e0.y); float f = fwidth(d0); float a = sat(1.15 - d0/max(f,1e-6)*.9)*uGhost; if (vM==14||vM==2) a *= .8; if (vS.x*vS.z < 1.) a = 0.; if (vM==17) a *= vB.y*.6; if (vM==28) a *= .30; if (vM==4 && vB.y>.5) a *= smoothstep(3.,9.,.092/max(f,1e-6))*.8;
      if (a < .12) discard; o_ = vec4(vec3(1.,.66,.26)*1.05*a, 1.); return; }
    if (!gl_FrontFacing) { // 截面：视线与剖面求交，得到实心断面
      float t = (uSeam.w - dot(cameraPosition,uSeam.xyz))/dot(-V,uSeam.xyz); P = cameraPosition - V*t; L = (P - vC)/vSc; float cy = cos(vYaw), sy = sin(vYaw); L = vec3(cy*L.x-sy*L.z, L.y, sy*L.x+cy*L.z); F = vec3(1.,0.,0.); N = uSeam.xyz; cap = true; if (dot(N,V)<0.) N = -N; vec3 ins = vS*.5+vec3(vM==0?vS.z*.5:1e-4,1e-4,1e-4)-abs(L); if (min(ins.x,min(ins.y,ins.z)) < 0.) discard; vec4 cp = projectionMatrix*viewMatrix*vec4(P,1.); gl_FragDepth = cp.z/cp.w*.5+.5;
    }
  } else if (!gl_FrontFacing) discard;
#endif
  if (!cap && !gl_FrontFacing) N = -N;
  vec3 e = vS*.5-abs(L); if (vM==0) e.x = 1e3; float ed = abs(F.y)>.5 ? min(e.x,e.z) : abs(F.x)>.5 ? min(e.y,e.z) : min(e.x,e.y);
  float n = nightAt(P); if (cap) n = 1.;
  //NIGHT
  vec3 c;
  if (cap) { c = section(vM, L, vS, ed, vB, P); }
  else {
    Surf s = boxMat(vM, L, vS, F, ed, vR, vB, P, V, N, n); float sh = n < 1. ? shadowAt(P, N, gl_FragCoord.xy) : 1.;
    c = shade(s, P, N, V, n, sh);
    float f = fwidth(ed); float l = sat(1.2-ed/max(f,1e-6)*.8)*min(1.,min(vS.x,min(vS.y,vS.z))/max(f,1e-6)*.10); c += l*uLine*mix(vec3(1.,.74,.36)*.55, vec3(1.,.60,.20)*.85, n);
  }
  float g = seamSide(P); float gf = fwidth(g)+1e-6; c += uSeamGlow*vec3(1.,.86,.55)*exp(-abs(g)/gf*.55)*3.;
  if (!(dot(c,c) < 1e7)) c = vec3(0.);
  o_ = vec4(c, uFade);
}`;

const SECTION = /* glsl */`
// 断面：平涂 + 金线，像建筑剖面图
vec3 section(int id, vec3 L, vec3 S, float ed, vec4 B, vec3 P){
  vec3 g = vec3(1.,.66,.25); float y = L.y, z = L.z; vec3 c = vec3(.02,.05,.10); float l = lnE(ed, .035);
  if (id==0){ c = GOLD*.50; l = max(l*.0, grid1((y+z)/.42,.10)); c = mix(c, vec3(.05,.03,.01), l); return c; }
  if (id==1){ c = vec3(.007,.040,.034); l = max(l, .9*grid1(y/.28,.10)); float v = grid1(z/1.05,.11); l = max(l, v*.85); }
  else if (id==14){ c = vec3(.006,.030,.028); l = max(l, .9*grid1(y/(S.y/3.),.10)); l = max(l, grid1(z/(B.y<1.5?1.4:2.1)+.25,.12)); }
  else if (id==2){ c = vec3(.030,.055,.130); l = max(l, .9*grid1(y/.13,.12)); l = max(l, .8*grid1(z/.34,.10)); }
  else if (id==3){ c = AZURL*.60; float k = (y+S.y*.5)/S.y; l = max(l, step(k,.42)*grid1(k*14.,.16)); l = max(l, step(k,.42)*.7*grid1(z/.22,.12)); c = mix(c, vec3(.10,.30,.80), smoothstep(.42,1.,k)*.35); }
  else if (id==4||id==5){ c = mix(vec3(.30,.13,.03), GOLD*.55, .5); l = max(l, .9*grid1(z/.42,.12)*step(abs(z),S.z*.40)); c *= .8; }
  else if (id==15){ c = vec3(.10,.32,.90)*.8; l = max(l, .8*grid1(y/.08,.16)); }
  else { float h = P.y+P.z, sp = exp2(ceil(log2(max(fwidth(h),1e-7)*9.))); c = vec3(.010,.026,.070); l = max(l, .62*grid1(h/sp,.09)); } // 斜线剖面，疏密随观看尺度换档
  return mix(c, g*1.25, sat(l));
}
`;

const DEPTH_FRAG = /* glsl */`
precision highp float; in vec3 vW; uniform vec4 uSeam; uniform float uCut; layout(location=0) out vec4 o_;
void main(){ if (uCut > .5 && dot(vW,uSeam.xyz)-uSeam.w > 0.) discard; o_ = vec4(1.); }`;

let _lay = { value: null };
export const setLayoutTexture = t => (_lay.value = t);
export const boxShared = { uLay: _lay, uLoad: { value: .8 }, uDieGlow: { value: 1 }, uFilm: { value: 0 }, uCut: { value: 0 }, uGhost: { value: 1 }, uLine: { value: 1 } };

/** o: {cut, mats(GLSL 追加材质), warp, head, uniforms} */
export function boxMaterial(o = {}) {
  const uniforms = { ...U, ...boxShared, uFade: { value: 1 }, ...(o.uniforms || {}) };
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms, side: o.cut ? THREE.DoubleSide : THREE.FrontSide, defines: o.cut ? { CUT: 1 } : {},
    vertexShader: BOX_VERT.replace('//HEAD', o.head || '').replace('//WARP', o.warp || '').replace('//POST', o.post || '').replace('//ROT', o.rot || ''),
    fragmentShader: 'layout(location=0) out vec4 o_;\n' + COMMON + LIGHT + SHADE + SHADOW + LAYPAT + (o.headF || '') + BOX_MATS.replace('//MATS', o.mats || '') + SECTION + BOX_FRAG.replace('//NIGHT', o.night || ''),
  });
  m.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: BOX_VERT.replace('//HEAD', o.head || '').replace('//WARP', o.warp || '').replace('//POST', o.post || '').replace('//ROT', o.rot || ''), fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide });
  return m;
}

/** list: [{p:[x,y,z], s:[w,h,d], m:材质, r?, b?:倒角, yaw?, u?:[4]}] */
export class Boxes extends THREE.Mesh {
  constructor(list, material, { lod = 1, cast = true } = {}) {
    const g = new THREE.InstancedBufferGeometry(), src = LOD[lod]; g.index = src.index; for (const k of ['position', 'normal', 'aFace']) g.setAttribute(k, src.attributes[k]);
    const n = list.length, P = new Float32Array(n * 3), S = new Float32Array(n * 3), A = new Float32Array(n * 4), B = new Float32Array(n * 4);
    list.forEach((b, i) => { P.set(b.p, i * 3); S.set(b.s, i * 3); A.set([b.m, b.r ?? ((Math.sin(i * 91.7 + 1.3) * 43758.5453) % 1 + 1) % 1, b.b ?? .05, b.yaw ?? 0], i * 4); B.set(b.u || [0, 0, 0, 0], i * 4); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); g.setAttribute('iSize', new THREE.InstancedBufferAttribute(S, 3)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
    g.instanceCount = n; super(g, material); this.frustumCulled = false; this.list = list;
    if (cast) { this.layers.enable(1); this.userData.depthMat = material.userData.depth; }
  }
}

const PRIM_VERT = /* glsl */`
in vec3 iPos, iSize; in vec4 iA; out vec3 vW, vN, vL, vC, vS; out float vR; flat out int vM;
//HEAD
void main(){ vec3 pos = iPos, siz = iSize;
  //WARP
  vC = (modelMatrix*vec4(pos,1.)).xyz; vS = siz*length(modelMatrix[0].xyz);
  vec4 W = modelMatrix*vec4(position*siz+pos,1.); vW = W.xyz; vN = normalize(mat3(modelMatrix)*(normal/siz)); vL = position; vR = iA.y; vM = int(iA.x+.5); gl_Position = projectionMatrix*viewMatrix*W; }`;
const PRIM_FRAG = /* glsl */`
in vec3 vW, vN, vL, vC, vS; in float vR; flat in int vM; uniform mat4 projectionMatrix; uniform float uCut, uGhost, uFade;
void main(){ vec3 V = normalize(cameraPosition-vW), N = normalize(vN);
#ifdef CUT
  float sd = seamSide(vW); gl_FragDepth = gl_FragCoord.z;
  if (uCut > .5) { if (sd > 0.) discard; if (!gl_FrontFacing) { float t = (uSeam.w - dot(cameraPosition,uSeam.xyz))/dot(-V,uSeam.xyz); vec3 P = cameraPosition - V*t; if (length((P-vC)/vS) > 1.02) discard; vec4 cp = projectionMatrix*viewMatrix*vec4(P,1.); gl_FragDepth = cp.z/cp.w*.5+.5; o_ = vec4(GOLD*.95, 1.); return; } }
  else if (!gl_FrontFacing) discard;
#endif
  float n = nightAt(vW); Surf s;
  if (vM==0) s = surf(GOLD*.96, 1., .24); else if (vM==1) s = surf(vec3(.74,.76,.76), 1., .22); else if (vM==2) s = surf(COPPER, 1., .26); else if (vM==3) s = surf(vec3(.012,.014,.018), 0., .38); else if (vM==4) { s = surf(vec3(.75,.75,.72), 1., .3); } else s = surf(vec3(.05),0.,.5);
  //MATS
  float sh = n<1. ? shadowAt(vW,N,gl_FragCoord.xy) : 1.; o_ = vec4(shade(s,vW,N,V,n,sh), uFade); }`;
export function primMaterial(o = {}) {
  const uniforms = { ...U, ...boxShared, uFade: { value: 1 }, ...(o.uniforms || {}) }; const vs = PRIM_VERT.replace('//HEAD', o.head || '').replace('//WARP', o.warp || '');
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, side: o.cut ? THREE.DoubleSide : THREE.FrontSide, defines: o.cut ? { CUT: 1 } : {}, vertexShader: vs, fragmentShader: 'layout(location=0) out vec4 o_;\n' + COMMON + LIGHT + SHADE + SHADOW + (o.headF || '') + PRIM_FRAG.replace('//MATS', o.mats || '') });
  m.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: vs, fragmentShader: DEPTH_FRAG }); return m;
}
/** 任意基础几何的实例化：list [{p,s,m,r}] */
export class Prims extends THREE.Mesh {
  constructor(base, list, material, { cast = true } = {}) {
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k of ['position', 'normal']) g.setAttribute(k, base.attributes[k]);
    const n = list.length, P = new Float32Array(n * 3), S = new Float32Array(n * 3), A = new Float32Array(n * 4); list.forEach((b, i) => { P.set(b.p, i * 3); S.set(typeof b.s === 'number' ? [b.s, b.s, b.s] : b.s, i * 3); A.set([b.m || 0, b.r ?? ((i * .61803) % 1), 0, 0], i * 4); });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); g.setAttribute('iSize', new THREE.InstancedBufferAttribute(S, 3)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n; super(g, material); this.frustumCulled = false;
    if (cast) { this.layers.enable(1); this.userData.depthMat = material.userData.depth; }
  }
}
