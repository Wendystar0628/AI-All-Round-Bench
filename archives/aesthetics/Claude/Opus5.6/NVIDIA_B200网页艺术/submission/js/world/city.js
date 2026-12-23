// 夜城：版图上的每个矩形就是一栋楼。高度为零时是平面图，升起来就是街区；数据沿街流动，送到哪里哪里亮灯。
import * as THREE from '../../vendor/three.module.js';
import { Boxes, boxMaterial } from '../core/boxes.js';
import { threadGeometry, threadMaterial } from '../core/threads.js';
import { DIE, dieRects, routes, T, smSites } from './layout.js';
import { DIE_TOP } from './package.js';

export const PULSE = { gap: 15, speed: 9 }; // 光脉冲的间距与速度（毫米、毫米/秒），楼宇的明灭按同一公式对时

const CITY_HEAD = /* glsl */`
uniform vec2 uSupply;   // 左、右晶粒的供数 0–1
uniform float uRise, uPlan, uTile; uniform sampler2D uUser; uniform vec3 uFocusSM;
float order_(float sm, vec2 xz){ float s = xz.x > 0. ? 1. : 0.; vec2 a = abs(xz); return .10 + .62*clamp((a.y-2.)/12.5,0.,1.)*.55 + .30*hash11(sm*3.17+5.) ; }
float smLight(float sm, float ph, vec2 xz){ // 供数到了就亮；不够时只剩呼吸
  float sup = xz.x > 0. ? uSupply.y : uSupply.x; float on = smoothstep(0., .16, sup*1.06 - order_(sm, xz)); float a = exp(-fract(uTime*${(PULSE.speed / PULSE.gap).toFixed(4)} - ph)*3.2);
  float us = texture(uUser, vec2((mod(sm,16.)+.5)/16., (floor(sm/16.)+.5)/10.)).r; return max(on*(.62 + .55*a), us*1.15);
}
`;
const CITY_MATS = /* glsl */`
  else if (id>=40){ int t = id-40; float sm = B.x, ph = B.y; vec2 xz = P.xz; bool isSM = sm >= 0.; float sup = P.x>0.?uSupply.y:uSupply.x; float lit = isSM ? smLight(sm, ph, xz) : smoothstep(.0,.25,sup)*(.55+.25*sin(uTime*1.7+rnd*30.));
    float up = (L.y+S.y*.5); // 离街面的高度
    s = surf(mix(vec3(.010,.024,.070), vec3(.020,.044,.110), sat(up*.6)), .35, .30); s.f0 = vec3(.05,.075,.14);
    vec3 warm = mix(vec3(1.,.56,.17), vec3(1.,.78,.42), hash11(rnd*91.)), grn = vec3(.50,1.,.22); float gsel = step(.62, hash11(sm*7.7+floor(rnd*3.)*.0)); vec3 lc = mix(warm, grn, gsel*.85);
    float idle = pow(.5+.5*sin(uTime*1.3+hash11(sm)*6.28), 3.)*(1.-sat(lit*4.)); // 空等：极暗的呼吸
    if (top){ vec4 k = layPat(t, q+qs*.5, qs, rnd); float ln = k.y; s.emis = vec3(1.,.62,.22)*ln*(mix(.10,.40,uPlan) + .26*lit + idle*.10); vec2 pc = floor((q+qs*.5)/vec2(.085,.085)); s.emis += lc*k.w*(1.-ln)*lit*(.05 + .95*pow(hash12(pc+rnd*77.), 3.5))*mix(1.1,1.35,uPlan); if (t==0) s.emis *= .35; if (t==1||t==2) s.emis *= .8; }
    else { // 立面：窗
      vec2 w = vec2(q.x+qs.x*.5, up); vec2 c = vec2(.0625,.088); vec2 g = w/c; vec2 f = fract(g); vec2 cid = floor(g); vec2 fw = fwidth(g); float win = smoothstep(0.,.10+fw.x,f.x-.16)*smoothstep(0.,.10+fw.x,.88-f.x)*smoothstep(0.,.10+fw.y,f.y-.22)*smoothstep(0.,.10+fw.y,.84-f.y); win = mix(win, .40, smoothstep(.45,1.1,max(fw.x,fw.y)));
      float h = hash12(cid+vec2(rnd*131.,sm)), hb = hash12(cid*1.7+rnd*9.); float on = step(h, .10+.72*lit); vec3 wc = mix(lc, vec3(1.,.86,.62), step(.86,hb));
      s.emis = wc*win*on*(.34+3.2*pow(hb,2.2))*sat(lit*1.3)*(1.+.6*smoothstep(.45,1.1,max(fw.x,fw.y))) + vec3(1.,.6,.2)*win*step(h,.05)*(.10+.30*idle); s.emis += vec3(1.,.58,.18)*.05*grid1(w.y/.44,.03); s.emis += lc*exp(-up*4.2)*.22*lit; }
    s.emis *= n;
  }
`;

export class City extends THREE.Group {
  constructor() {
    super(); const R = dieRects(), list = [], IN = routes(false), OUT = routes(true); const first = new Map(); for (const r of IN) if (!first.has(r.sm)) first.set(r.sm, r);
    for (const side of [1, -1]) for (const r of R) {
      if (r.t === T.BASE) continue; const u = r.u + r.w / 2, v = r.v + r.h / 2; const sm = r.sm === undefined ? -1 : r.sm + (side > 0 ? 0 : 80); const f = first.get(sm); const ph = f ? ((f.len / PULSE.gap + f.id) % 1) : r.r;
      list.push({ p: [side * (DIE.GAP / 2 + u), 0, side * v], s: [r.w, Math.max(.01, r.z), r.h], m: 40 + r.t, r: r.r, b: .012, u: [sm, ph, r.t, side] });
    }
    this.user = new THREE.DataTexture(new Uint8Array(160 * 4), 16, 10, THREE.RGBAFormat); this.user.magFilter = this.user.minFilter = THREE.NearestFilter;
    this.uni = { uSupply: { value: new THREE.Vector2(0, 0) }, uRise: { value: 0 }, uPlan: { value: 1 }, uTile: { value: 0 }, uUser: { value: this.user }, uFocusSM: { value: new THREE.Vector3(0, 0, 0) } };
    this.mat = boxMaterial({ uniforms: this.uni, head: 'uniform float uRise; uniform vec3 uFocusSM;', warp: `float hz = max(.012, siz.y*uRise); float fl = 1.; if (iB.z >= 3. && iB.z < 6.) { } siz.y = hz; pos.y = ${DIE_TOP.toFixed(3)} + hz*.5 + .004*iB.z;`, headF: CITY_HEAD, mats: CITY_MATS });
    this.mat.uniforms.uLine = this.uLine = { value: 1 }; this.mesh = new Boxes(list, this.mat, { lod: 1, cast: false }); this.add(this.mesh);
    const y = DIE_TOP + .075, mk = (rs, o) => { const g = threadGeometry(rs.map(r => ({ pts: r.pts.map(p => [p[0], y, p[1]]), id: r.id, a: [r.side > 0 ? 1 : 0, r.ss > 0 ? 1 : 0, r.j, r.len] }))); const m = threadMaterial({ width: .060, minPx: .9, pulse: 1, gap: PULSE.gap, speed: PULSE.speed, tail: 2.6, lum: 5.2, emisDay: .1, emisNight: .10, uniforms: { uSupply: this.uni.uSupply, uFlow: { value: 1 } }, headF: 'uniform vec2 uSupply; uniform float uFlow;', mod: /* glsl */`{ float sup = mix(uSupply.x, uSupply.y, vA.x); float gate = step(fract(rnd*31.7 + floor(uTime*${(PULSE.speed / PULSE.gap).toFixed(4)} - len/${PULSE.gap.toFixed(1)} - rnd)*.618), .08+sup*1.05); pul *= gate*smoothstep(0.,.05,sup+.04); al *= mix(.30, 1., max(sup, pul))*uFlow; }`, ...o }); const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 6; this.add(q); return q; };
    this.inn = mk(IN, { pulseColor: [.62, 1.0, .34] }); this.out = mk(OUT, { pulseColor: [1.0, .60, .20], lum: 4.2 });
    this.sites = smSites();
  }
  /** 观众用光标点亮过的街区 */
  paint(levels) { const d = this.user.image.data; for (let i = 0; i < 160; i++) d[i * 4] = Math.round(Math.min(1, levels[i]) * 255); this.user.needsUpdate = true; }
}
