// 众：20480 = 160 个 SM × 128 个运算单元，每个单元一枚小片，位置就在版图上原来的地方。
// 正面是一枚乘加器（两入一出），背面是织金；一整块任务切成两万份飞来，落到谁身上，谁就翻面。
import * as THREE from '../../vendor/three.module.js';
import { Boxes, boxMaterial } from '../core/boxes.js';
import { threadGeometry, threadMaterial } from '../core/threads.js';
import { glyphMask } from './seam.js';
import { smSites, SM, DIE } from './layout.js';
import { DIE_TOP } from './package.js';

export const PL = { w: .126, h: .244, pu: .140, pv: .262, y: DIE_TOP + .16, NX: 16, NZ: 8 };
export const COLS = 256, ROWS = 80;

/** 两万枚单元的位置；cx, cy 是整片场地上的列与行 */
export function unitSites() {
  const S = smSites(), out = new Array(COLS * ROWS);
  for (const m of S) for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) {
    const x = m.x + m.side * (SM.st / 2 - .02) + (i - 7.5) * PL.pu, z = m.z - m.side * .03 + (j - 3.5) * PL.pv;
    const gc = m.gi * 4 + m.c, gr = m.gj * 5 + m.r; const cx = (m.side > 0 ? 128 + gc * 16 : 112 - gc * 16) + i, cy = (m.side > 0 ? gr : 9 - gr) * 8 + j; out[cy * COLS + cx] = { x, z, cx, cy, sm: m.sm, i, j };
  }
  return out;
}
export const UNITS = unitSites();
export const UNIT0 = UNITS[(6 * 8 + 4) * COLS + 128 + 1 * 16 + 7]; // 镜头要走进去的那一枚

const ORDER = /* glsl */`
uniform float uFly, uSpreadF, uFlip, uGlyphF, uGrowU; uniform highp sampler2D uUserF; uniform sampler2D uMaskF; uniform mat4 uKeyF; uniform vec3 uSlab; uniform vec3 uSlabS; uniform float uCutS, uHide0;
float h1(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float delay_(vec2 c, float r){ return sat_(.62*c.x + .16*sin(c.y*9.+c.x*5.)*.5+.08 + .22*r); }
`.replace(/sat_/g, 'clamp01').replace('float delay_', 'float clamp01(float x){ return clamp(x,0.,1.); }\nfloat delay_');

export class Crowd extends THREE.Group {
  constructor() {
    super(); let s = 91; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.data = new Uint8Array(COLS * ROWS); this.tex = new THREE.DataTexture(this.data, COLS, ROWS, THREE.RedFormat); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.unpackAlignment = 1; this.tex.needsUpdate = true;
    this.uni = { uFly: { value: 0 }, uSpreadF: { value: 1.5 }, uFlip: { value: 0 }, uGlyphF: { value: 0 }, uGrowU: { value: 0 }, uUserF: { value: this.tex }, uMaskF: { value: glyphMask(['众'], 512, 512, () => [16, 16, 480]) }, uKeyF: { value: new THREE.Matrix4() }, uSlab: { value: new THREE.Vector3(-16, 17.5, 3) }, uSlabS: { value: new THREE.Vector3(30, 1.5, 17.5) }, uCutS: { value: 0 }, uLit: { value: 1 }, uHide0: { value: 0 }, uWeave: { value: 0 } };
    // 单元
    const L = UNITS.map(u => ({ p: [u.x, PL.y, u.z], s: [PL.w, .020, PL.h], m: 60, r: rnd(), b: 0, u: [u.cx, u.cy, u.sm, 0] }));
    const flip = /* glsl */`
      vec2 cc = vec2((iB.x+.5)/${COLS}., (iB.y+.5)/${ROWS}.); float land = delay_(cc, iA.y); float f1 = smoothstep(0.,.075, uFlip*1.10 - land*1.02);
      vec4 kq = uKeyF*vec4(iPos,1.); vec2 kp = kq.xy/kq.w; float gm = (kq.w>0.&&abs(kp.x)<1.&&abs(kp.y)<1.) ? step(.5, textureLod(uMaskF, kp*.5+.5, 0.).r) : 0.;
      if (distance(iB.xy, vec2(${UNIT0.cx}., ${UNIT0.cy}.)) < .5) { gm = 1.; siz *= 1.-uHide0; } float f2 = smoothstep(0.,.10, uGlyphF*1.25 - (length(cc-vec2(.5,.5))*.9 + .22*iA.y))*(1.-gm); float us = texelFetch(uUserF, ivec2(iB.xy+.5), 0).r;
      float th = 3.14159265*(f1 + f2 + us); float g = clamp(uGrowU*1.6 - iA.y*.6, 0., 1.); siz.x *= g; siz.z *= g; pos.y += sin(th)*sin(th)*.10 + .018*uGlyphF*(1.-cos(th))*.5; iB_ = vec4(iB.x, iB.y, th, gm);`;
    const mat = boxMaterial({ uniforms: this.uni, head: ORDER, warp: flip, rot: 'float ct = cos(iB_.z), st = sin(iB_.z); R = mat3(ct, st, 0., -st, ct, 0., 0., 0., 1.);', headF: 'uniform float uWeave, uLit;',
      night: 'if (vM == 60) { float dy = smoothstep(-.15,.55,-cos(vB.z))*uLit; n = min(n, 1.-dy); }', mats: /* glsl */`
      else if (id==60) { vec2 p = q/qs; // −.5 … .5
        if (F.y > .5) { // 正面：乘加器
          s = surf(vec3(.012,.030,.095), .2, .36); s.f0 = vec3(.05,.07,.13); float pw = .010; vec2 g = vec2(p.x*qs.x/qs.y, -p.y);
          float d = 1e3; d = min(d, abs(length(g-vec2(-.0,.14))-.085)); d = min(d, abs(length(g-vec2(0.,-.17))-.085)); vec2 a = vec2(abs(g.x)-.13, g.y); d = min(d, max(abs(a.x), .30-a.y)); d = min(d, a.y>.14&&a.y<.31 ? abs(abs(g.x)-.060 - (a.y-.20)*.64)*.84 : 1e3); d = min(d, max(abs(g.x), max(g.y-.055, -.085-g.y))); d = min(d, max(abs(g.x), g.y+.255));
          vec2 m1 = abs(g-vec2(0.,.14)); d = min(d, max(abs(m1.x-m1.y)*.707, length(m1)-.050)); vec2 m2 = abs(g-vec2(0.,-.17)); d = min(d, max(min(m2.x,m2.y), length(m2)-.050));
          float l = lnE(d*qs.y, pw*qs.y); float ede = lnE(ed, .0035); float br = .25+.75*pow(.5+.5*sin(uTime*1.4+rnd*40.),2.); float fr_ = smoothstep(.0020,.0120, fwidth(q.y)); s.emis = n*vec3(1.,.62,.22)*(l*(.42+.5*br)*(1.-.80*fr_) + ede*.34*(1.-.45*fr_)); s.alb += vec3(.0,.010,.050)*fr_;
        } else if (F.y < -.5) { // 背面：织金
          s = surf(mix(GOLD, vec3(1.,.80,.46), .35), 1., .30); float ede = lnE(ed, .0045); vec2 t2 = vec2(q.x/qs.x*64., q.y/qs.y*128.); float wv = grid1(t2.x,.13)*.5+grid1(t2.y,.13)*.5; s.alb *= 1.-.40*wv*uWeave; s.f0 = s.alb; s.alb *= 1.-.55*ede; float brt = .5+.5*sin(uTime*(1.+rnd*1.5)+rnd*50.); s.emis = vec3(1.,.66,.24)*(.10+.22*pow(brt,3.)); s.rough = .24+.16*rnd; N = normalize(N + vec3(rnd-.5, 0., fract(rnd*17.)-.5)*.16); }
        else { s = surf(GOLD*.8, 1., .3); } s.emis *= uLit; s.alb *= .25+.75*uLit; s.f0 *= .25+.75*uLit;
      }` });
    mat.uniforms.uLine = this.uLine = { value: .0 }; this.units = new Boxes(L, mat, { lod: 0, cast: false }); this.add(this.units);
    // 任务的碎片
    const K = UNITS.map(u => ({ p: [u.x, PL.y + .03, u.z], s: [1, 1, 1], m: 61, r: rnd(), b: 0, u: [u.cx, u.cy, rnd(), rnd()] }));
    const fly = /* glsl */`
      vec2 cc = vec2((iB.x+.5)/${COLS}., (iB.y+.5)/${ROWS}.); float dl = delay_(cc, iA.y)*uSpreadF; float t = clamp(uFly*(1.+uSpreadF) - dl, 0., 1.); float e = t*t*(3.-2.*t);
      vec2 sc = cc-.5; float cutg = 1.-.34*uCutS; vec3 cell = vec3(uSlabS.x/${COLS}., uSlabS.y, uSlabS.z/${ROWS}.);
      float ex = 1.+uCutS*.10*(1.-t); vec3 A3 = vec3(sc.x*uSlabS.x*ex, (h1(iB.x*7.1+floor(iB.y/4.)*3.3)-.5)*uCutS*.9*(1.-t), sc.y*uSlabS.z*ex); float ta = .62; A3 = vec3(A3.x, A3.y*cos(ta)-A3.z*sin(ta), A3.y*sin(ta)+A3.z*cos(ta)); float tb = -.26; A3 = vec3(A3.x*cos(tb)-A3.y*sin(tb), A3.x*sin(tb)+A3.y*cos(tb), A3.z); A3 += uSlab;
      float b = sin(3.14159*t); vec3 mid3 = mix(A3, iPos, e); float ph = iB.z*6.283; float sw = b*(2.2+2.8*iB.w);
      vec3 fl = vec3(sin(cc.x*11.+cc.y*6.+t*5.), .8*cos(cc.x*9.-cc.y*7.+t*4.)+.9, cos(cc.y*12.+cc.x*5.-t*4.6))*sw*1.35 + vec3(cos(ph),sin(ph*1.7),sin(ph))*b*.9;
      pos = mid3 + fl; siz = mix(cell*vec3(cutg,1.,cutg), vec3(.066,.020,.15), smoothstep(0.,.35,t)); float gone = smoothstep(.985,1.,t); siz *= 1.-gone; iB_ = vec4(t, e, b, iB.w); float tum = b*(6.+9.*iB.w)*(iB.z>.5?1.:-1.); float k0 = 1.-smoothstep(0.,.35,t);`;
    const pm = boxMaterial({ uniforms: this.uni, head: ORDER, warp: fly, rot: /* glsl */`{ float a1 = mix(tum, .62, k0), a2 = mix(tum*.7, -.26, k0); mat3 X = mat3(1.,0.,0., 0.,cos(a1),sin(a1), 0.,-sin(a1),cos(a1)), Z = mat3(cos(a2),sin(a2),0., -sin(a2),cos(a2),0., 0.,0.,1.); R = Z*X; }`,
      night: 'if (vM == 61) n = 0.;', mats: /* glsl */`else if (id==61) { float br = vnoise(P.xz*3.+P.y*5.); s = surf(mix(GOLD, vec3(1.,.80,.46), .25+.3*rnd)*(.85+.15*br), 1., .22+.12*rnd); s.emis = vec3(1.,.68,.26)*(.16+.45*B.z); s.alb *= 1.-.5*lnE(ed,.004); }` });
    pm.uniforms.uLine = { value: 0 }; this.bits = new Boxes(K, pm, { lod: 0, cast: false }); this.add(this.bits);
    // 层层相套的金框：封装 → 两颗晶粒 → 一颗 → 图形处理簇 → 流式多处理器 → 子核 → 单元
    const u0 = UNIT0, S0 = smSites().find(m => m.sm === u0.sm); const gx = S0.side * (DIE.GAP / 2 + (S0.gi ? 18.5 : 7.1)), gz = S0.side * (S0.gj ? 8.45 : -8.45); const dieX = S0.side * (DIE.GAP / 2 + DIE.W / 2), smx = S0.x + S0.side * (SM.st / 2 - .02), smz = S0.z - S0.side * .03;
    const FR = [[0, 0, 62, 62], [0, 0, 53.6, 34.4], [dieX, 0, 26.0, 33.0], [gx, gz, 11.3, 12.3], [smx, smz, 2.34, 2.20], [smx + (Math.floor(u0.i / 4) - 1.5) * .56, smz, .568, 2.12], [u0.x, u0.z, .137, .256]]; this.frames = FR;
    const fl = []; FR.forEach(([x, z, w, h], i) => { const sz = Math.sqrt(w * h); for (let k = 0; k < 4; k++) { const o = (k - .5) * sz * .0075, a = w / 2 + o, b = h / 2 + o, y = DIE_TOP + .20 + sz * .010; const c = sz * .05 + o * .42; const P = [[-a, -b + c], [-a, b - c], [-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c]]; const rot = (i * 2) % 8, Q = [...P.slice(rot, 8), ...P.slice(0, rot + 1)]; fl.push({ pts: Q.map(q => [x + q[0], y, z + q[1]]), id: k * .1, a: [i / (FR.length - 1), sz, k, 0] }); } });
    this.frMat = threadMaterial({ width: .0034, minPx: 1.0, pulse: 0, emisNight: 1.25, emisDay: .3, spread: 6, widthMod: 'wm = aA.y;', headF: 'uniform float uFrA;', uniforms: { uFrA: { value: 1 } }, mod: 'al *= uFrA;' }); const fm = new THREE.Mesh(threadGeometry(fl), this.frMat); fm.frustumCulled = false; fm.renderOrder = 7; this.add(fm); this.fr = fm;
  }
  setFlips(cur) { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = cur[i] * 255; this.tex.needsUpdate = true; }
}
