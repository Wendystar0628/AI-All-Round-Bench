// 合：六百四十台机柜，站在晶粒上六百四十个张量核心原来的位置。机房的平面，就是芯片的平面。
import * as THREE from '../../vendor/three.module.js';
import { Boxes, boxMaterial } from '../core/boxes.js';
import { Ground } from './ground.js';
import { towerSites, RACK_SCALE as RS, SM } from './layout.js';
import { DIE_TOP } from './package.js';
import { RK, XC, GY } from './server.js';

export const SITES = towerSites(); export const HOME = SITES.find(s => s.side > 0 && s.g === 1 && s.r === 2 && s.c === 1 && s.k === 1);
export { RS };
/** 机柜坐标（毫米，真实尺寸）→ 晶粒坐标 */
export const toDie = (x, y, z) => [HOME.x + (x - XC) * RS, DIE_TOP + .012 + (y - GY) * RS, HOME.z + (z - RK.zc) * RS];
export const toRack = (x, y, z) => [XC + (x - HOME.x) / RS, GY + (y - DIE_TOP - .012) / RS, RK.zc + (z - HOME.z) / RS];

const MATS = /* glsl */`
  else if (id==50) { vec3 mm = vec3(L.x*B.y, L.y, L.z*B.y)*${(1 / RS).toFixed(3)}; float hy = mm.y + S.y*${(.5 / RS).toFixed(3)}; s = surf(vec3(.012,.014,.020), .4, .40); float lit = uHallLit*(.55+.45*sin(uTime*.9+rnd*40.));
    if (abs(F.z) > .5) { bool fr = F.z*B.y < 0.; float f = fwidth(hy)+1e-4; float x = mm.x; float tray = grid1((hy-168.)/46.5, .10)*step(168.,hy)*step(hy,1890.)*step(abs(x),238.); float fade = smoothstep(26.,8.,f);
      if (fr) { float inside = step(168.+186.,hy)*step(hy,168.+1442.)*step(abs(x),240.); float bz = lnE(abs(max(abs(x)-246., max(168.+181.-hy, hy-168.-1446.))), 7.); s.alb = mix(vec3(.022,.020,.018), GOLD*.22, inside*.6); s.alb = mix(s.alb, GOLD*.85, max(bz, tray*inside*.6)); s.metal = max(bz, .5); vec2 g = vec2((x+240.)/22., (hy-168.)/46.5); float h = hash12(floor(g)+rnd*91.); float led = step(.62,h)*lnE(length((fract(g)-vec2(.5,.35))*vec2(22.,46.5)), 4.6)*step(168.,hy)*step(hy,1890.); float bl = .4+.6*step(.35, fract(uTime*(.5+h)+h*9.)); led = mix(.045*step(168.,hy)*step(hy,1890.)*step(abs(x),238.), led, smoothstep(14.,4.,f)); s.emis = mix(vec3(1.,.62,.22), vec3(.50,1.,.24), step(.5,fract(h*7.3)))*led*bl*lit*5.2 + n*GOLD*(bz*.55 + tray*inside*.10*fade); }
      else { float c = lnE(abs(x)-104.,.01)*step(354.,hy)*step(hy,1610.); float ln = grid1(x/9.,.3); s.alb = mix(s.alb, GOLD*.6, c*ln); s.emis = n*(GOLD*c*ln*.35*lit + vec3(1.,.55,.16)*lnE(abs(x),11.)*1.6*lit + vec3(.10,.34,1.)*lnE(abs(abs(x)-186.),13.)*1.3*lit + CINN*lnE(abs(abs(x)-226.),13.)*1.4*lit); } }
    if (top) { float e_ = lnE(ed, .010); s.emis = n*vec3(1.,.62,.22)*(e_*.55 + .10*lnE(abs(q.x),.012)); s.alb = vec3(.012,.020,.050); }
  }
`;

export class Hall extends THREE.Group {
  constructor() {
    super(); this.uni = { uHall: { value: 0 }, uHallLit: { value: 1 }, uSkip: { value: 1 } }; const w = 600 * RS, d = RK.D * RS, h = RK.H * RS; const D = SITES.map(s => Math.hypot(s.x - HOME.x, s.z - HOME.z)), mx = Math.max(...D);
    const list = SITES.map((s, i) => ({ p: [s.x, DIE_TOP + .012, s.z], s: [w, h, d], m: 50, b: .006, u: [D[i] / mx, s.face > 0 ? 1 : -1, s === HOME ? 1 : 0, 0] }));
    const mat = boxMaterial({ uniforms: this.uni, head: 'uniform float uHall, uSkip;', headF: 'uniform float uHallLit;', mats: MATS, warp: 'float g_ = clamp(uHall*2.1 - iB.x*1.1, 0., 1.); g_ = 1.-pow(1.-g_,3.); if (iB.z > .5 && uSkip > .5) g_ = 0.; siz.y = max(siz.y*g_, .0004); siz.xz *= step(.0005, g_); pos.y += siz.y*.5;' }); mat.uniforms.uLine = this.uLine = { value: .4 };
    this.racks = new Boxes(list, mat, { lod: 0, cast: false }); this.add(this.racks);
    // 换尺度时的地面：先是机柜脚下的绢，再慢慢透出晶粒的版图
    const g = this.floor = new Ground(); g.dome.visible = false; g.plane.material.transparent = true; g.plane.renderOrder = -1; g.plane.material.depthWrite = false; this.add(g);
  }
}
