// J 段：间奏（122.66–143.06 s）。删档 → 版面裂变 → 屏息 → 竖井垂直攻坚 → 井底光圈 → 废墟。
import { C, LB, W, H, THREE } from '../core/gfx.js';
import { bar, tw, kick, kicks, E, clamp, lerp, inv, h2, n1 } from '../core/time.js';
import { mono, decode } from '../core/type.js';
import { makeCam, project } from '../core/stage3d.js';
import { shaft, pcam, at, motes, Cast, pit, pitCam, PIT, hang, hangDrop } from '../kit/shaft.js';
import { ruin, RUIN } from '../kit/ruin.js';
import { corridor, DOOR } from '../kit/corridor.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';
import { scope, sway, recoil } from '../kit/scope.js';
import { chirp, strip, cell, tag, voidRect, heartWire, crack } from '../kit/scan.js';
import * as ui from '../kit/ui.js';
const PI = Math.PI, DEG = PI / 180, ss = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const T1 = bar(103, 1), T2 = bar(107, 1), T3 = bar(108, 2), T4 = bar(109, 1), T5 = 130.612, T6 = bar(110, 1), T7 = bar(111, 1), T8 = bar(113, 4), T9 = bar(115, 1), T10 = bar(116, 3), T11 = bar(119, 1), TK = bar(120, 1);

// ===================== J1 删档：同一条走廊，一块一块删掉 =====================
const CUT1 = bar(104, 3), CUT2 = bar(106, 1), TURN = bar(106, 4), CELL = .6;
/** 走廊零件按「左墙/右墙/顶/地/端墙/门」重新合并；材质里注入：选中泛青、按方块抹除（块先亮成青白，留一帧框线，再没） */
class Purge {
  constructor(g) {
    const cor = this.cor = corridor(g), G = this.G = new THREE.Group(), by = {}, V3 = (...a) => new THREE.Vector3(...a); this.U = {}; this.m = {};
    // 每组：块面的两条轴、抹除波的方向（由近及远，朝她收拢）
    const AX = { L: [V3(0, 0, 1), V3(0, 1, 0), [-.075, 0, 1]], R: [V3(0, 0, 1), V3(0, 1, 0), [-.075, 0, 1]], C: [V3(1, 0, 0), V3(0, 0, 1), [0, -.075, 1]], F: [V3(1, 0, 0), V3(0, 0, 1), [0, -.075, 1]], E: [V3(1, 0, 0), V3(0, 1, 0), [-.16, 0, .55]] };
    for (const k in AX) this.U[k] = { uEr: { value: new THREE.Vector4() }, uAu: { value: AX[k][0] }, uAv: { value: AX[k][1] }, uWv: { value: V3(...AX[k][2]) } };
    for (const p of cor.parts) { if ((p.set !== 'base' && p.set !== 'conc') || p.home.z > 15 || (p.tag === 'floor' && p.mat === 'black')) continue; const wall = /wall|guard|bolt|kick|rib|pipe/.test(p.tag) && Math.abs(p.home.x) > 1.45, k = wall ? (p.home.x < 0 ? 'L' : 'R') : /ceil|rib/.test(p.tag) ? 'C' : /floor|plate/.test(p.tag) || (p.tag === 'bolt' && p.home.y < .05) ? 'F' : p.tag === 'end' ? 'E' : 'K'; const q = p.geo.clone().translate(p.home.x, p.home.y, p.home.z), n = q.index ? q.toNonIndexed() : q; for (const a in n.attributes) if (!['position', 'normal', 'uv'].includes(a)) n.deleteAttribute(a); (by[k + '|' + p.mat] ||= []).push(n); }
    for (const id in by) { const [k, mk] = id.split('|'), src = cor.mats[mk], base = mk === 'floor' ? cor.mir.material({ color: 0xd8e2e8 }) : mk === 'plate' ? cor.mir.material({ map: src.map, pack: src.roughnessMap, color: 0x3c454b, bump: .6 }) : k === 'K' ? src : src.clone(), m = new THREE.Mesh(mergeGeometries(by[id]), k === 'K' ? base : this.inject(base, this.U[k], id)); m.castShadow = k === 'K' || k === 'E'; m.receiveShadow = true; m.userData = { k, mk }; (this.m[k] ||= []).push(m); G.add(m); }
  }
  inject(m, U, id) {
    const prev = m.onBeforeCompile, mir = /floor|plate/.test(id) ? 'm' : ''; m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWq;').replace('#include <project_vertex>', '#include <project_vertex>\n vWq=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWq; uniform vec4 uEr; uniform vec3 uAu,uAv,uWv; float hq(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float gEr; float gBd;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ vec2 q=vec2(dot(vWq,uAu),dot(vWq,uAv))/' + CELL.toFixed(2) + ',c=floor(q),f=fract(q);vec2 fw=fwidth(q)*1.3+.006;vec2 b=min(f,1.-f);gBd=1.-min(smoothstep(0.,fw.x,b.x),smoothstep(0.,fw.y,b.y));vec2 cc=(c+.5)*' + CELL.toFixed(2) + ';float th=clamp(uWv.z+dot(vec2(abs(cc.x),abs(cc.y)),uWv.xy),0.,1.)*.72+.28*hq(c+7.);gEr=uEr.x>0.?uEr.x*1.3-th:-1.;if(gEr>.26||(gEr>0.&&gBd<.5))discard; }')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.52,.55),uEr.y);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float pre=smoothstep(-.16,-.01,gEr);float ed=pow(1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.),2.);totalEmissiveRadiance+=vec3(.020,.33,.36)*uEr.y*(.055+.42*gBd+.16*ed)+vec3(.16,1.02,1.10)*pre*(gEr>0.?1.9*(1.-gEr/.26):.30); }'); }; const key = 'purge' + mir; m.customProgramCacheKey = () => key; return m;
  }
  /** st：corridor 状态 + del{L,R,C,F,E}[抹除进度,选中]；没了的部分连灯、影、倒影一起没 */
  render(g, cam, st, o) {
    const c = this.cor, d = st.del, on = k => d[k][0] < 1; for (const k in this.U) { this.U[k].uEr.value.set(d[k][0], d[k][1], 0, 0); for (const m of this.m[k]) m.visible = on(k); }
    c.render(g, cam, { solid: false, lights: true, mirror: false, extra: this.G, bg: [.0003, .0005, .0006], ...st }, { ...o, before: () => {
      c.glass.visible = true; c.tubeM.forEach((m, i) => m.visible = m.userData.house.visible = i < 5 && d.C[0] < .35); c.haze.forEach((m, i) => m.visible = i < 4 && d.C[0] < .2 && (st.tubes[i] || 0) > 0); c.whoShadow.visible = c.who.mesh.visible && d.F[0] < .5; c.rulers.forEach(m => m.visible = d[m.userData.s < 0 ? 'L' : 'R'][0] < .1);
      if (on('F')) c.mir.capture(c.scene, cam, [...this.m.F, c.whoShadow, c.heartGlow, c.gapGlow, ...c.haze]);
    } });
  }
}
/** 建筑线框：[组, 起点, 终点, 线宽, 亮度, 虚线] */
const WIRE = (() => {
  const o = [], A = (k, a, b, w = 1, v = 1, d = 0) => o.push([k, a, b, w, v, d]), Z = 15, X = [];
  for (const s of [-1, 1]) { const k = s < 0 ? 'L' : 'R', x = s * 1.8, r = s * 1.61; for (const y of [0, 4.2]) A(k, [x, y, 0], [x, y, Z], 1.7); A(k, [x, 0, 0], [x, 4.2, 0], 1.7); A(k, [s * 1.765, 1.47, 0], [s * 1.765, 1.47, Z], 1, .55); A(k, [s * 1.755, .19, 0], [s * 1.755, .19, Z], 1, .3);
    for (const z of [3, 6, 9]) { for (const e of [-.1, .1]) { A(k, [r, 0, z + e], [r, 4.1, z + e], 1.5); A(k, [x, 0, z + e], [x, 4.2, z + e], 1, .4); A(k, [r, 0, z + e], [x, 0, z + e], 1, .6); A(k, [r, 4.1, z + e], [x, 4.1, z + e], 1, .6); } A(k, [r, 0, z - .1], [r, 0, z + .1], 1, .6); }
    A(k, [x, 2.84, 0], [x, 2.84, Z], 1, .55, 1); for (const z of [1.5, 4.5, 7.5]) { A(k, [x, 1.47, z], [x, 4.2, z], 1, .55, 1); X.push([k, [x, 2.84, z]]); } for (const z of [3, 6, 9]) X.push([k, [x, 2.84, z]]); for (const [y, dx] of [[3.86, .18], [3.98, .30]]) A(k, [x - s * dx, y, 0], [x - s * dx, y, Z], 1, .32); }
  for (let i = 0; i < 4; i++) { const z = 1.5 + 3 * i, q = [[-.92, 4.07, z - .085], [.92, 4.07, z - .085], [.92, 4.07, z + .085], [-.92, 4.07, z + .085]]; q.forEach((p, n) => A('C', p, q[(n + 1) % 4], 1.4)); A('C', [-.81, 4.03, z], [.81, 4.03, z], 1, .7); } for (const z of [3, 6, 9]) for (const e of [-.1, .1]) for (const y of [4.01, 4.2]) A('C', [-1.61, y, z + e], [1.61, y, z + e], 1, y > 4.1 ? .4 : .8);
  A('F', [0, 0, 1.74], [0, 0, Z], 1.5, 1, 2); for (let z = 2; z < 12; z++) A('F', [z % 5 ? -.06 : -.14, 0, z], [z % 5 ? .06 : .14, 0, z], 1, .8); for (const z of [3, 6, 9]) A('F', [-1.8, 0, z], [1.8, 0, z], 1, .5); { const q = [[-1.48, .026, 1.73], [1.48, .026, 1.73], [1.48, .026, .11], [-1.48, .026, .11]]; q.forEach((p, n) => A('F', p, q[(n + 1) % 4], n === 2 ? 1 : 1.7, n === 2 ? .4 : 1)); for (const x of [-1.38, 1.38]) for (const z of [.2, .92, 1.64]) X.push(['F', [x, .03, z], .5]); }
  A('E', [-1.8, 4.2, 0], [1.8, 4.2, 0], 1.7); A('E', [-1.8, 0, 0], [-1.35, 0, 0], 1.7); A('E', [1.35, 0, 0], [1.8, 0, 0], 1.7); for (const s of [-1, 1]) { A('E', [s * 1.35, 0, .02], [s * 1.35, 3.05, .02], 1.6); A('E', [s * .75, 3.05, .02], [s * .75, 4.2, .02], 1, .55, 1); X.push(['E', [s * .75, 3.4, .02]]); for (const y of [1.5, 3.4]) A('E', [s * (y > 3 ? .42 : 1.35), y, .02], [s * 1.8, y, .02], 1, .55, 1); } A('E', [-1.35, 3.05, .02], [1.35, 3.05, .02], 1.6);
  return { o, X };
})();
function wires(c, cam, K, col = '#3fe3ea') {
  const zc = cam.position.z - .35, P = (a, b) => { if (a[2] > zc && b[2] > zc) return null; const f = (p, q) => p[2] <= zc ? p : p.map((v, i) => lerp(q[i], v, (zc - q[2]) / (p[2] - q[2]))); return [project(cam, f(a, b)), project(cam, f(b, a)), Math.max(.4, zc + .35 - (Math.min(a[2], zc) + Math.min(b[2], zc)) / 2)]; }; c.strokeStyle = col; c.lineCap = 'butt';
  for (const [k, a, b, w, v, d] of WIRE.o) { const q = K[k]; if (!(q > .01)) continue; const r = P(a, b); if (!r) continue; const n = Math.min(1, r[2] / 2.4); c.globalAlpha = clamp(q * v * (.35 + .65 * n)); c.lineWidth = w * clamp(9 / r[2], .75, 1.5); c.setLineDash(d === 1 ? [7, 6] : d === 2 ? [26, 7, 4, 7] : []); c.beginPath(); c.moveTo(r[0][0], r[0][1]); c.lineTo(r[1][0], r[1][1]); c.stroke(); } c.setLineDash([]); c.strokeStyle = '#d9fbfd'; c.lineWidth = 1.2;
  for (const [k, p, m = 1] of WIRE.X) { const q = K[k]; if (!(q > .01) || p[2] > zc - .8) continue; const [x, y] = project(cam, p), s = m * clamp(52 / (zc - p[2]), 4, 11); c.globalAlpha = clamp(q * .9); c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke(); } c.globalAlpha = 1;
}
/** 选框：自 (x0,y0) 拉到 (x1,y1)，k 拉开进度，h 手柄与角标，a 透明；keep=冷白减选框 */
function marquee(c, t, [x0, y0, x1, y1], { k = 1, h = 1, a = 1, keep = false, tag: tg = '', sub = '' } = {}) {
  if (k <= 0 || a <= 0) return; const X = lerp(x0, x1, k), Y = lerp(y0, y1, k), col = keep ? '#f2f8fa' : '#3fe3ea'; c.save(); c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = keep ? 2 : 1.8; c.setLineDash(keep ? [16, 6] : [11, 8]); c.lineDashOffset = (keep ? 1 : -1) * t * 60; c.strokeRect(x0, y0, X - x0, Y - y0); c.setLineDash([]);
  if (k < 1) { ui.ln(c, X - 18, Y, X + 18, Y, 1.4, '#ffffff'); ui.ln(c, X, Y - 18, X, Y + 18, 1.4, '#ffffff'); }
  if (h > 0) { const s = 5.5 * E.outBack(clamp(h * 1.4)); for (const [i, p] of [[x0, y0], [(x0 + x1) / 2, y0], [x1, y0], [x1, (y0 + y1) / 2], [x1, y1], [(x0 + x1) / 2, y1], [x0, y1], [x0, (y0 + y1) / 2]].entries()) { const q = i % 2 ? .72 : 1; c.fillStyle = '#05080a'; c.fillRect(p[0] - s * q, p[1] - s * q, 2 * s * q, 2 * s * q); c.strokeStyle = col; c.lineWidth = 1.6; c.strokeRect(p[0] - s * q, p[1] - s * q, 2 * s * q, 2 * s * q); }
    if (tg) { const w = 18 + tg.length * 9.7, q = E.outExpo(clamp(h)); c.fillStyle = col; c.fillRect(x0 + 14, y0 - 13, w * q, 26); if (h > .35) { mono(c, tg, x0 + 24, y0 + 5, { size: 14, weight: 700, color: '#04080a', track: .06 }); mono(c, sub, x1 - 16, y1 - 14, { size: 13, color: col, align: 'r' }); } } } c.restore();
}
const LAY = [['WALL L + RIBS', CUT1], ['WALL R', CUT2], ['CEILING + LAMPS', CUT2 + .03], ['FLOOR', CUT2 + .06], ['WALL END', CUT2 + .09], ['DOOR', 0], ['FIGURE', 0], ['CORE', 0]];
/** 左下角图层状态：删到哪条，哪条改写 */
function layers(c, t, a) {
  const x = 64, y0 = 838, n = LAY.filter(l => !l[1] || t < l[1]).length; c.save(); c.globalAlpha = a; mono(c, 'LAYERS', x, y0, { size: 13, weight: 700, color: '#dfe9ed' }); mono(c, String(n).padStart(2, '0') + ' / 08', x + 262, y0, { size: 13, color: '#8fa0a8', align: 'r' }); ui.ln(c, x, y0 + 11, x + 262, y0 + 11, 1, 'rgba(150,170,178,.55)');
  LAY.forEach(([s, T], i) => { const y = y0 + 34 + i * 19.5, k = inv(T1 + .55 + i * .045, T1 + .80 + i * .045, t); if (k <= 0) return; const gone = T && t >= T, kp = !T && t > CUT2 - .30, sel = T && !gone && t > (T === CUT1 ? CUT1 - .30 : CUT2 - .46), f = gone ? kick(t, T, .22, 1.4) : 0, col = gone ? (f > .3 ? '#ff4a5a' : '#54636b') : kp ? '#ffffff' : sel ? '#4fe6ec' : '#a9b8bf'; c.globalAlpha = a * clamp(k * 2); c.fillStyle = col; if (gone) { c.strokeStyle = col; c.lineWidth = 1; c.strokeRect(x + .5, y - 8.5, 8, 8); } else c.fillRect(x, y - 9, 9, 9); mono(c, k < 1 ? decode(s, k, t, { seed: i }) : s, x + 22, y, { size: 13, color: col }); mono(c, gone ? 'DELETED' : kp ? 'KEEP' : sel ? 'SELECTED' : 'ON', x + 262, y, { size: 12, color: col, align: 'r' }); if (gone) ui.ln(c, x + 20, y - 4.5, x + 20 + (18 + s.length * 7.8) * E.outExpo(clamp((t - T) / .12)), y - 4.5, 1, col); }); c.restore();
}
let PG;
/** 中轴机位：同 A3 的高度，移轴保证竖线笔直 */
const J1C = t => { const u = t - T1, f = lerp(52, 46.5, ss(u / 3.7)) - 11 * ss((t - CUT2 - .02) / .98), z = 11.3 - .16 * u, y = 1.55, h = 540 / Math.tan(f * DEG / 2) / z; return pcam([0, y, z], 0, f, 0, 0, [0, h * (2.12 - y)]); };
const J1 = { id: 'J1', t0: T1, t1: T2, art: ['M08', 'X01', 'P10'], init(g) { PG ||= new Purge(g); }, render(g, t) {
  const turn = t >= TURN, lamp = i => { const a = t - T1 - [.0, .30, .60, .90, 1.2][i]; return a < 0 ? 0 : a < .034 ? .55 : a < .067 ? .12 : lerp(.55, 1, E.outCubic(clamp((a - .067) / .30))); }, off = t >= CUT2 + .02 ? 0 : 1, e1 = clamp((t - CUT1 + 1 / 60) / .15), e2 = clamp((t - CUT2 + 1 / 60) / .17), s1 = ss((t - CUT1 + .36) / .22), s2 = ss((t - CUT2 + .40) / .26), del = { L: [e1, s1], R: [e2, s2], C: [e2, s2], F: [e2, s2], E: [e2, s2] };
  const tubes = [0, 1, 2, 3, 4, 5, 6].map(i => i < 5 ? lamp(i) * off * (i ? .9 : 1.05) : 0), up = .5 + .5 * E.outCubic(clamp((t - T1) / .5));
  if (!turn) {
    const cam = J1C(t), dark = 1 - off; PG.render(g, cam, { del, tubes, spot: .9 * tubes[0], strip: up * (1 + .15 * dark), lamp: .9 * up, env: lerp(.42, .10, dark) * up, hemi: .10 * off * up, haze: .7, wet: .30, heart: { id: 'P10', k: lerp(.75, .85, dark) * up, light: 0 }, who: { id: 'M08', exp: lerp(.30 * tubes[0] + .02, .25, dark), rim: { c: [.55, .92, 1], w: 12, k: lerp(.75, 1.0, dark) * up, dir: [0, -1] }, grad: dark ? { y0: .06, y1: .80, a: [1.5, 1.54, 1.58], b: [.28, .33, .36] } : undefined }, points: dark ? [{ p: [0, 3.35, 2.9], c: [.66, .92, 1], k: 6.5 }] : [], win: { band: .5, pink: 0, lit: lerp(.9, 1.5, dark) } }, { exp: 1.32, con: 1.08, fog: { c: [.010, .015, .018], d: .016 * off } });
    const w1 = Math.max(.55 * s1, e1 > 0 ? 1 : 0) * lerp(1, .72, ss((t - CUT1 - .1) / .9)), w2 = Math.max(.55 * s2, e2 > 0 ? 1 : 0), fd = lerp(1, .26, ss((t - CUT2 - .12) / .72)), K = { L: w1 * (t > CUT2 ? fd * 1.2 : 1), R: w2 * fd, C: w2 * fd, F: w2 * fd, E: w2 * fd };
    g.ink(c => wires(c, cam, K), { blend: 'add', gain: 1.15 });
    const p = (x, y, z) => project(cam, [x, y, z]), b0 = p(-1.36, 3.98, .2), b1 = p(1.36, -.04, .4), kx = [b0[0] - 16, b0[1] - 10, b1[0] + 16, b1[1] + 16], wx = p(-1.8, 0, .1)[0];
    g.ink(c => { const q = (a, b) => E.ioCubic(inv(a, b, t)); marquee(c, t, [40, 40, wx + 4, 1040], { k: q(CUT1 - .56, CUT1 - .26), h: inv(CUT1 - .26, CUT1 - .12, t), a: t < CUT1 ? 1 : 1 - (t - CUT1) / .10, tag: 'WALL L + RIBS', sub: '4.20 × 11.0 M' });
      marquee(c, t, [40, 40, 1880, 1040], { k: q(CUT2 - .66, CUT2 - .34), h: inv(CUT2 - .34, CUT2 - .22, t), a: t < CUT2 ? 1 : 1 - (t - CUT2) / .10, tag: 'SELECT ALL', sub: '' }); marquee(c, t, kx, { k: q(CUT2 - .32, CUT2 - .14), h: inv(CUT2 - .14, CUT2 - .04, t), a: t < CUT2 + .10 ? 1 : 1 - (t - CUT2 - .10) / .34, keep: true, tag: 'KEEP', sub: '' });
      layers(c, t, clamp((t - T1 - .5) / .15)); });
    g.post.vig = .30; g.post.bloom = .42;
  } else {
    const u = t - TURN, D = 1.50 - .09 * u, f = 1062, cam = pcam([0, 1.15, DOOR.whoZ + D], 0, 2 * Math.atan(540 / f) / DEG, 0, 0, [0, 812 + (1.92 - 1.15) / D * f - 540]);
    PG.render(g, cam, { del, tubes, spot: 0, strip: .85, lamp: .8, env: .16, hemi: .015, haze: 0, points: [{ p: [0, 3.2, 2.9], c: [.66, .92, 1], k: 4 }], heart: { id: 'P10', k: 1.05, light: 0, y: -.455, z: .21, s: .84 }, who: { id: 'X01', exp: .78, sat: 1.0, mul: [.94, 1, 1.05], grad: { y0: .12, y1: .33, a: [1.10, 1.12, 1.14], b: [.46, .52, .56] }, rim: { c: [.62, .95, 1], w: 11, k: .7, dir: [0, -1] } }, win: { band: .30, bandX: .06, pink: 0, lit: 5.2, room: 3.2, focus: .25 } }, { exp: 1.34, con: 1.10, fog: null, dof: { f: D, a: 7, max: 9 } });
    g.post.vig = .34; g.post.bloom = .42;
  }
} };

// ===================== J2–J5 扫频爬升：心崩开 → 版面对半、再对半 =====================
const BREAK = bar(107, 3), HALF = bar(108, 1), QUART = bar(108, 3), OCT = T4, HA = [931, 917], HP = [628, 598], HZ = .90;
const survey = g => g.tex(g.still('j.survey', W, H, c => { ui.grid(c, 0, 0, W, H, 48, 1, 'rgba(70,210,220,.050)'); ui.grid(c, 0, 0, W, H, 240, 1, 'rgba(70,210,220,.085)'); ui.crossGrid(c, 0, 0, W, H, 240, 6, 1, 'rgba(140,225,232,.30)'); }, false), { screen: true });
/** 故障之心的外形（插画像素 731–1131 × 717–1117） */
const heartMask = g => g.still('j.hmask', 512, 512, c => { c.scale(1.28, 1.28); c.translate(-731, -717); c.beginPath(); c.moveTo(944, 803); c.bezierCurveTo(925, 760, 880, 742, 845, 742); c.bezierCurveTo(790, 742, 757, 790, 757, 845); c.bezierCurveTo(757, 925, 850, 1004, 920, 1091); c.bezierCurveTo(1000, 1012, 1104, 930, 1104, 840); c.bezierCurveTo(1104, 785, 1065, 742, 1020, 742); c.bezierCurveTo(985, 742, 958, 765, 944, 803); c.closePath(); c.fill(); }, false);
/** 心部专用：横向错位切片 + 过曝。uGl = [错位px, 种子, 过曝, 心部提亮] */
const HEARTFX = 'float hm=texture(tHm,(px-vec2(731.,717.))/400.).a;if(hm>0.){if(uGl.x>.5){float b=floor(px.y/15.),b2=floor(px.y/47.);float r=h21(vec2(b,uGl.y));float sh=(r<.62?(h21(vec2(b,uGl.y+3.))-.5)*uGl.x:0.)+(h21(vec2(b2,uGl.y+9.))-.5)*uGl.x*.5;vec2 d=vec2(sh+uGl.x*.16,0.)/uSz;vec4 A=texture(tMap,uv+d),M=texture(tMap,uv+vec2(sh*.7,0.)/uSz),B=texture(tMap,uv-d);c=mix(c,vec3(A.r/max(A.a,.02),M.g/max(M.a,.02),B.b/max(B.a,.02))*1.08,hm);}c*=1.+uGl.w*hm;c=mix(c,vec3(1.5,1.55,1.6),hm*uGl.z);}c*=mix(.40,1.16,exp(-pow(length((scr-vec2(640.,470.))/vec2(560.,520.)),2.)));';
const J2 = { id: 'J2', t0: T2, t1: T3, art: ['H02', 'H03', 'M22', 'M23'], render(g, t) {
  const u = t - T2, hot = t >= BREAK, ub = t - BREAK, cut = E.outExpo(clamp((t - HALF) / .24)), k = E.ioCubic(clamp(u / .46)), eighth = kicks(t, [0, .15, .30, .45, .60, .75, .90, 1.05].map(v => T2 + v), .13, 1.6);
  const after = [.15, .30, .45].reduce((s, d) => s + kick(t, BREAK + d, .075, 1), 0), amp = 170 * kick(t, BREAK, .20, 1.3) + 46 * after, z = 1 + .016 * u + (hot ? .052 * E.outCubic(clamp(ub / .7)) : 0) + .03 * kick(t, BREAK, .16, 2);
  g.fill('#000000'); if (cut < .995) g.cam2({ cx: HP[0], cy: HP[1], z: z * (1 - .03 * cut) }, () => {
    survey(g); g.gen('float d=length((P-vec2(640.,500.))/vec2(760.,560.));o=vec4(vec3(.030,.046,.054)*exp(-d*d*1.8),0.);', {}, 'add');
    g.art(hot ? 'H03' : 'H02', { pin: HA, x: HP[0], y: HP[1], s: HZ, exp: 1.02, con: 1.14, sat: hot ? .92 : .80, mul: [.95, 1, 1.04], rim: { c: '#d2eef5', w: 9, k: .85, dir: [.85, -.6] }, grad: { p: [0, 700, 0, 1080], a: [1, 1, 1], b: [.26, .30, .33] }, fx: HEARTFX, u: { tHm: heartMask(g), uGl: [amp, Math.floor(t * 30) % 97, .92 * kick(t, BREAK, .075, .8), hot ? .16 * after : .10 * eighth] } });
    const split = hot ? E.outBack(clamp(ub / .26)) * (1 + .10 * after) : 0, red = clamp(ub / .05);
    g.ink(c => heartWire(c, { cx: HP[0], cy: HP[1], sx: .425, sy: .475, rot: .035, k, split, red: hot ? red : 0, pulse: eighth, box: [242, 236] }), { gain: 1.25 });
    g.ink(c => {
      // 心框 → 标尺：虚线把脉冲送过去
      const x0 = HP[0] + 242 + 34, x1 = 1130, q = E.outCubic(inv(T2 + .20, T2 + .42, t)); c.setLineDash([9, 7]); c.lineDashOffset = -u * 150; ui.ln(c, x0, HP[1], lerp(x0, x1, q), HP[1], 1.4, hot ? '#c8303f' : '#5fd9df'); c.setLineDash([]); if (q > .1) { ui.dot(c, x0, HP[1], 3, hot ? C.redHot : C.cyan); }
      // 左侧引出标注
      const lk = E.outCubic(inv(T2 + .34, T2 + .50, t)), col = hot ? '#ff5a68' : '#a9d8dc', ax = HP[0] - 156, ay = HP[1] - 116; if (lk > 0) { const bx = 74, by = ay - 176; c.globalAlpha = .82 * lk; c.fillStyle = 'rgba(4,7,9,.80)'; c.fillRect(bx - 12, by - 26, 226, 74); c.globalAlpha = 1; ui.poly(c, [[ax, ay], [lerp(ax, bx + 214, lk), lerp(ay, by + 48, lk)], [lerp(ax, bx - 12, lk), lerp(ay, by + 48, lk)]]); c.strokeStyle = col; c.lineWidth = 1.3; c.stroke(); ui.dot(c, ax, ay, 3, col); const kk = inv(T2 + .40, T2 + .56, t); mono(c, hot ? decode('CORE  FAULT', inv(BREAK, BREAK + .16, t), t, { seed: 4 }) : decode('CORE  SEALED', kk, t, { seed: 2 }), bx, by, { size: 17, weight: 700, color: col, track: .06 }); mono(c, hot ? 'SIG LOST   ERR 1F' : 'TEMP  -18.0 C', bx, by + 27, { size: 13, color: hot ? '#d98088' : '#8aa3aa' }); }
    });
    g.ink(c => chirp(c, t, { x: 1130, y: HP[1], w: 700, reveal: E.outCubic(inv(T2 + .06, T2 + .40, t)), err: hot ? kick(t, BREAK, .17, .9) : 0, bar: t >= HALF ? [108, 1] : [107, Math.min(4, 1 + Math.floor(u / .3 + 1e-4))] }), { a: clamp(.35 + u / .06), gain: 1.06 });
  });
  if (t >= HALF) plates(g, t); g.post.vig = .18; g.post.bloom = .45; g.shake([[BREAK, 13, .20], [HALF, 6, .14, 0]], 3); g.post.ca = 3 * kick(t, BREAK, .12, 1);
} };

// 版面：40–1880 × 40–944，缝宽 14；两格 → 四格 → 八格
const mid = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], fmix = (a, b, k) => ({ p: a.p.map((v, i) => lerp(v, b.p[i], k)), at: a.at.map((v, i) => lerp(v, b.at[i], k)), s: a.s * Math.pow(b.s / a.s, k) });
const FR = (r, p, s) => ({ r, p, s, at: mid(r) }), M22H = [770, 1062, 232, 232];
const OLD = { // 先后三档取景：半幅 → 四分 → 八分
  M22: { mode: 'line', no: 1, kind: 'LINE', tc: '00:45.86', heart: M22H, st: [FR([40, 40, 953, 944], [770, 850], .80), FR([40, 40, 953, 485], [770, 1092], .84), FR([40, 40, 489.5, 485], [770, 1082], .82)] },
  M23: { mode: 'dot', no: 2, kind: 'HALFTONE', tc: '00:49.46', st: [FR([967, 40, 1880, 944], [790, 760], .88), FR([967, 499, 1880, 944], [796, 690], 1.02), FR([1430.5, 499, 1880, 944], [775, 790], .68)] },
  R01: { mode: 'neg', no: 3, kind: 'NEGATIVE', tc: '00:53.14', st: [null, FR([40, 499, 953, 944], [884, 530], .56), FR([40, 499, 489.5, 944], [690, 560], .50)] },
  W02: { mode: 'neg', no: 4, kind: 'NEGATIVE', tc: '01:25.04', st: [null, FR([967, 40, 1880, 485], [800, 600], .70), FR([1430.5, 40, 1880, 485], [752, 590], .82)] },
};
const NEW = { Y03: { mode: 'art', no: 5, kind: 'LINE', tc: '01:39.58', f: FR([503.5, 499, 953, 944], [772, 745], .54) }, V01: { mode: 'dot', no: 6, kind: 'HALFTONE', tc: '01:45.86', f: FR([967, 40, 1416.5, 485], [778, 745], .78) }, Q02: { mode: 'neg', no: 7, kind: 'NEGATIVE', tc: '01:47.96', f: FR([503.5, 40, 953, 485], [890, 775], .64) }, X01: { mode: 'neg', no: 8, kind: 'NEGATIVE', tc: '02:07.16', f: FR([967, 499, 1416.5, 944], [688, 345], 1.02) } };
/** 从切线向外印开的裁口：side l/r/t/b = 印刷前沿走向 */
const reveal = (r, side, k) => side === 'l' ? [lerp(r[2], r[0], k), r[1], r[2], r[3]] : side === 'r' ? [r[0], r[1], lerp(r[0], r[2], k), r[3]] : side === 't' ? [r[0], lerp(r[3], r[1], k), r[2], r[3]] : [r[0], r[1], r[2], lerp(r[1], r[3], k)];
const grow = (r, side, d = 14) => side === 'l' ? [r[0], r[1], r[2] + d, r[3]] : side === 'r' ? [r[0] - d, r[1], r[2], r[3]] : side === 't' ? [r[0], r[1], r[2], r[3] + d] : [r[0], r[1] - d, r[2], r[3]];
function plates(g, t, { out = 0 } = {}) {
  const pr = T => E.outExpo(clamp((t - T) / .26)), fe = T => E.outQuart(clamp((t - T) / .46)), q2 = pr(HALF), q4 = pr(QUART), q8 = pr(OCT), n = t >= OCT ? 8 : t >= QUART ? 4 : 2, tl = t >= OCT ? OCT : t >= QUART ? QUART : HALF, q = n === 8 ? q8 : n === 4 ? q4 : q2, done = q > .9985, push = 1 + .030 * (t - HALF), edges = [], tags = [];
  const sq = 1 - .16 * E.inCubic(out), al = (x) => clamp(1.15 - out * 2.1 + .55 * (1 - Math.abs(x - 960) / 920) * out * 0 - Math.abs(x - 960) / 920 * out * 1.2), X = v => 960 + (v - 960) * sq, mr = r => out ? [X(r[0]), r[1], X(r[2]), r[3]] : r;
  const put = (id, o, r, f, side, k, seed) => { const a = al((r[0] + r[2]) / 2), R0 = side ? reveal(r, side, k) : r; if (side && k < .9985) voidRect(g, grow(R0, side)); cell(g, id, mr(R0), { p: f.p, at: [X(f.at[0]), f.at[1]], s: f.s * push }, { mode: o.mode, seed, a, heart: o.heart, size: n === 8 ? 6.5 : n === 4 ? 8 : 8.6 }); if (side && k < .97) edges.push([R0, side, 1 - k]); };
  for (const [i, id] of ['M22', 'M23', 'R01', 'W02'].entries()) {
    const o = OLD[id], s = o.st, born = i > 1; if (born && n < 4) continue; const f = n === 2 ? s[0] : n === 4 ? (born ? s[1] : fmix(s[0], s[1], fe(QUART))) : fmix(s[1], s[2], fe(OCT));
    const lay = n === 2 ? 0 : n === 4 ? 1 : 2, r = born && n === 4 ? s[1].r : done ? s[lay].r : lay ? s[lay - 1].r : s[0].r, side = n === 2 ? (i ? 'r' : 'l') : born && n === 4 ? (id === 'R01' ? 'b' : 't') : null; put(id, o, r, f, side, q, i + 1); tags.push([s[lay].r, o, born ? QUART : HALF]);
  }
  if (n === 8) for (const [id, side, sd] of [['Q02', 'r', 7], ['Y03', 'r', 5], ['V01', 'l', 6], ['X01', 'l', 8]]) { const o = NEW[id]; put(id, o, o.f.r, o.f, side, q8, sd); tags.push([o.f.r, o, OCT]); }
  const dt = t - tl, L = 1 - clamp(dt / .30), w = E.outExpo(clamp((dt + 1 / 60) / .07));
  g.ink(c => { for (const [r, o, T] of tags) tag(c, mr(r), { ...o, dark: o.mode !== 'neg', red: o.no === 1 ? 1 : 0, a: al((r[0] + r[2]) / 2), k: clamp((t - T - .06) / .20) }); });
  g.ink(c => { c.strokeStyle = '#ffffff'; for (const [r, side, a] of edges) { c.globalAlpha = Math.min(1, a * 1.6); c.lineWidth = 2 + 2.5 * a; c.beginPath(); if (side === 'l') { c.moveTo(r[0], r[1]); c.lineTo(r[0], r[3]); } if (side === 'r') { c.moveTo(r[2], r[1]); c.lineTo(r[2], r[3]); } if (side === 't') { c.moveTo(r[0], r[1]); c.lineTo(r[2], r[1]); } if (side === 'b') { c.moveTo(r[0], r[3]); c.lineTo(r[2], r[3]); } c.stroke(); }
    if (L > 0) { c.globalAlpha = L * L; c.lineWidth = 1.2 + 2.6 * L; c.beginPath(); if (n === 2) { c.moveTo(960, 540 - 540 * w); c.lineTo(960, 540 + 540 * w); } if (n === 4) for (const s of [-1, 1]) { c.moveTo(960 + s * 7, 492); c.lineTo(960 + s * (7 + 913 * w), 492); } if (n === 8) for (const x of [496.5, 1423.5]) { c.moveTo(x, 492 - 452 * w); c.lineTo(x, 492 + 452 * w); } c.stroke(); } }, { blend: 'add', gain: 1.8 });
  g.ink(c => strip(c, t, { n, pop: kick(t, tl, .22, 1.4), a: clamp((t - HALF - .02) / .12) * clamp(1 - out * 2.6) }));
}
const J3 = { id: 'J3', t0: T3, t1: T4, art: ['M22', 'M23', 'R01', 'W02'], render(g, t) { g.fill('#000'); plates(g, t); g.post.vig = .10; g.post.bloom = .38; g.shake([[QUART, 6, .14, 1.57]], 3); } };
const J4 = { id: 'J4', t0: T4, t1: T5, art: ['M22', 'M23', 'R01', 'W02', 'V01', 'Q02', 'Y03', 'X01'], render(g, t) { g.fill('#000'); plates(g, t); g.post.vig = .10; g.post.bloom = .38; g.shake([[OCT, 6, .14, 0]], 3); } };
const J5 = { id: 'J5', t0: T5, t1: T6, art: J4.art, render(g, t) {
  const u = t - T5, out = clamp(u / .30); g.fill('#000'); if (out < 1) plates(g, t, { out });
  const on = E.outCubic(clamp(u / .10)), bend = E.outBack(clamp((u - .155) / .10)), cl = 1 - E.inCubic(clamp((u - .295) / .138)), y = lerp(492, 540, E.ioCubic(clamp(u / .2)));
  crack(g, { cy: y, len: Math.max(.004, cl), w: lerp(1.2, 3.4, on), white: on * (1 + .8 * kick(t, T5 + .155, .12)), bend: clamp(bend, 0, 1.12), tip: .9 * clamp((u - .36) / .09) }); g.post.vig = 0; g.post.bloom = .42; g.post.grain = .045 * (1 - ss(u / .4));
} };

// ===================== J6 屏息 =====================
const CUTS = [131.671, 131.812, 131.971, 132.112];
const J6 = { id: 'J6', t0: T6, t1: T7, art: [], render(g, t) {
  const u = t - T6, st = (v, d = .045) => v.slice(1).reduce((s, x, i) => s + (x - v[i]) * E.outExpo(clamp((t - CUTS[i] + 1 / 60) / d)), v[0]), sw = E.inQuad(clamp((t - 132.150) / (T7 - 132.150))), jolt = CUTS.reduce((s, c, i) => s + (i % 2 ? -1 : 1) * kick(t, c, .07, 1.2) * (3 + 2 * i), 0), n = CUTS.filter(c => t >= c - 1 / 120).length;
  g.fill('#000'); crack(g, { len: E.outExpo(clamp((u + 1 / 60) / .075)), w: 3.6 + .5 * n, open: st([0, 13, 27, 45, 70]) + 40 * sw, ext: 1 + .24 * sw, white: 1.02 + .10 * n1(t * 9, 2) + .5 * CUTS.reduce((s, c) => Math.max(s, kick(t, c, .08)), 0), red: st([0, .34, .58, .82, 1.0]) + .1 * sw, core: st([0, .06, .30, .60, .90]) + .35 * sw, fork: st([0, .62, .80, .92, 1]), dx: (n ? .9 : .5) * n1(t * 34, 7) + jolt, slice: 30 * CUTS.reduce((s, c) => Math.max(s, kick(t, c, .05, .6)), 0), sd: n * 5.3 + 1, tip: 1.1 * kick(t, T6, .22, 1.6) });
  g.post.grain = 0; g.post.vig = 0; g.post.bloom = .30 + .05 * n; g.post.thr = .95;
} };

// ===================== J7–J9 同一趟下降 =====================
const DROP = [[bar(112, 1), 1.7], [bar(112, 3), 1.5], [bar(113, 1), 1.7], [bar(113, 3), 1.4], [bar(114, 1), .62], [bar(116, 1), .55]];
/** 她在井中的高度（胸口），重拍各沉一截，其间匀加速到 4.1 m/s */
const V0 = 4.1, RT = bar(112, 1), HY = t => { let y = -.35 + .04 * Math.sin(t * 2.1); for (const [T, a] of DROP) y -= a * E.outExpo(clamp((t - T) / .5)); const q = t - RT; if (q > 0) { const R = T8 - RT; y -= q < R ? V0 * q * q / (2 * R) : V0 * R / 2 + V0 * (q - R); } return y; };
/** 镜头跟随的高度：慢半拍 */
const HS = t => (HY(t - .05) + HY(t - .10) + HY(t - .15)) / 3 - .10 * V0 * clamp((t - RT) / (T8 - RT));
let X2, X3, X4, PR;
const ICE = [.62, .93, 1], COLD = [.80, 1, 1.05], TS = T7 + .034;
const shaftInit = g => { shaft(g); X2 ||= new Cast('X02', { h: 3.2, pin: [850, 980] }); X3 ||= new Cast('X03', { h: 2.8, pin: [1250, 983] }); X4 ||= new Cast('X04', { h: 2.7, pin: [1080, 480] }); PR ||= { a: new Cast('P07', { h: 1.9 }), b: new Cast('P08', { h: 1.5 }), c: new Cast('P09', { h: 1.8 }), d: new Cast('P10', { h: 2.0 }), e: new Cast('P09', { h: 1.7 }) }; };
/** 残骸卡片统一打光：越深越暗，只留顶光那条边 */
const rel = (c, p, o = {}) => ({ c, p, exp: .72, con: 1.22, sat: .45, lift: -.02, mul: [.90, 1, 1.06], ...o, rim: { c: COLD, w: 7, k: .55, dir: [.2, -1], ...(o.rim || {}) } });

const J7 = { id: 'J7', t0: T7, t1: T8, art: ['X02', 'P07', 'P08', 'P09', 'P10'], init: shaftInit, render(g, t) {
  g.post.lb = LB; const u = t - T7, hit = E.outCubic(clamp((u - .03) / .20)), back = E.ioCubic(clamp((u - .22) / .72)), sw = 47 * DEG * hit * (1 - back), rise = E.ioCubic(clamp((u - .03) / .95));
  const dv = E.inCubic(clamp((t - 134.68) / (T8 - 134.68))), y0 = lerp(-4.6, 4.35, rise) + .15 * clamp((u - 1) / 1.4) - 2.7 * ss((t - RT) / 1.5), y = lerp(y0, HY(T8) + 1.9, dv);
  const pit = -PI / 2 + sw + 34 * DEG * E.inQuad(clamp((t - 135.0) / (T8 - 135.0))), fov = lerp(64, 47, rise), cp = [.15 * dv + .05 * Math.sin(u), y, 1.35 * dv], cam = pcam(cp, pit, fov, 0, (-6 * hit * (1 - rise) + 2.6 * clamp(u / 3.3)) * DEG);
  // 她从镜头上方落进井口，停住，再踩拍松手
  const en = tw(t, 132.60, 133.22, E.outCubic), hy = HY(t), px = [.05 + .55 * (1 - en) + .85 * ss((t - 134.5) / 1.05), lerp(6.4, hy, en), .10 - 3.1 * (1 - en)], d = Math.max(.6, Math.hypot(cp[0] - px[0], cp[1] - px[1], cp[2] - px[2])), dep = clamp(-hy / 13), S = shaft(g), bm = tw(t, T7 + .20, T7 + .85, E.outCubic);
  const x2 = t > 132.60 ? { c: X2, p: px, roll: (-9 * (1 - en) - 3 + 5 * clamp(u / 3.3)) * DEG, exp: lerp(1.42, .92, dep), con: 1.12, sat: .84, mul: [.94, 1, 1.04], grad: { y0: .05, y1: .95, a: [1.22, 1.24, 1.26], b: [.66, .72, .76] }, rim: { c: COLD, w: 12, k: 1.35, dir: [.45, -1] }, rim2: { c: ICE, w: 7, k: .35, dir: [-1, -.2] } } : null;
  const dr = u, on = t > 132.8 ? 1 : 0, prop = on ? [
    rel(PR.a, [-1.85, -5.4 - .12 * dr, -.75], { roll: .28 + .07 * dr, tilt: [-.25, .35], exp: .66 }),
    rel(PR.b, [1.35, -8.6 - .1 * dr, -1.85], { roll: -.5 - .05 * dr, tilt: [-.2, -.2], exp: 2.0, sat: .6 }),
    rel(PR.d, [-1.35, -11.2 - .08 * dr, 1.55], { roll: .1 - .06 * dr, exp: .55, sat: .15 }),
    t > 133.2 && t < 135.0 ? rel(PR.c, at(cam, 2.5, lerp(1800, 1640, clamp((t - 133.2) / 1.8)), lerp(1330, -300, clamp((t - 133.2) / 1.7))), { roll: .5 + .34 * dr, tilt: [.2, -.35], exp: .40, con: 1.3, rim: { w: 8, k: .9, dir: [-.7, -1] } }) : null] : [];
  S.render(g, cam, { t, t0: TS, tube: 1.0 + 1.6 * kick(t, T7, .25, 2) - .55 * bm, tubeF: .03 + .07 * bm, beam: bm, beamK: 1.5 * bm, lam: .10, glow: .26, sky: .62, sun: 6.6, tilt: [-.15, -.05], collar: false, leak: 2.8 * kick(t, T7, .34, 1.5), fogc: [.004, .006, .0075], fogd: .040, amb: .006 + .02 * (1 - bm), casts: [x2, ...prop] }, { exp: 1.38 + .4 * kick(t, T7, .22, 2), con: 1.10, dof: { f: t < 132.62 ? 8 : d, a: 4.5, max: 18 } });
  motes(g, cam, t, { n: 1100, k: .8 * bm, vel: [0, 0, 0], box: [7, 9, 9], f: d, blur: .8 });
  g.shake([[T7, 26, .42], [bar(112, 1), 9, .22], [bar(112, 3), 7, .18], [bar(113, 1), 9, .22], [bar(113, 3), 7, .18]], 7); g.post.vig = .36; g.post.rad = .09 * kick(t, T7, .3, 1.6) + .045 * dv;
} };

/** 平视跟拍机位（J9 开头从这里接着走） */
const J8C = t => { const u = clamp((t - T8) / (T9 - T8)), k = lerp(-.62, .70, ss(u)); return { x: 1.5, y: HS(t) + k, z: lerp(5.0, 4.55, u), k }; };
const PORT = { x: 1.40, y: HY(T8) - 1.95, z: -2.95 }, D3 = 1.2;
const side3 = (hy, ov = 0) => ({ c: X3, p: [2.52, hy, -D3], cast: true, exp: 1.10, con: 1.10, sat: .84, mul: [.94, 1, 1.04], grad: { y0: .05, y1: .95, a: [1.22, 1.25, 1.27], b: [.70, .76, .80] }, rim: { c: COLD, w: 10, k: 1.15 * (1 - .5 * ov), dir: [-.35, -1] }, rim2: { c: ICE, w: 6, k: .35 * (1 - ov), dir: [1, .1] }, sil: [.004, .006, .0075, .93 * ss(ov)], edge: { c: [.80, .97, 1.03], k: 1.5 * ss(ov), w: 6 } });
/** 掠过镜头旁的近景残块（J8 起，J9 俯冲时继续留在原处） */
const near8 = t => [[135.70, -.55, 2.1, .95, 0], [136.30, -1.25, 1.5, .8, 1], [136.55, 2.75, 2.7, .55, 2], [136.96, -.30, 2.5, .8, 0]].map(([T, x, z, s, gk], i) => { const u = t - T8; return { g: gk, p: [x, J8C(T).y + (t - T) * .15, z], s, r: [.4 + i + .3 * u, .6 * i - .2 * u, i * 1.7 + .25 * u] }; });
const J8 = { id: 'J8', t0: T8, t1: T9, art: ['X03', 'P07', 'P09'], init: shaftInit, render(g, t) {
  g.post.lb = LB; const u = t - T8, c = J8C(t), Hm = 2 * (c.z + D3) * Math.tan(18 * DEG), hy = HY(t), S = shaft(g), sy = c.k / Hm * 1080, cam = pcam([c.x, c.y, c.z], 0, 36, 0, -.6 * DEG, [118, -sy]);
  // 门洞与她在画面上的重合度 → 逆光剪影
  const p0 = project(cam, [PORT.x, PORT.y + 1.36, PORT.z])[1], p1 = project(cam, [PORT.x, PORT.y - 1.36, PORT.z])[1], me = project(cam, [1.9, hy, -D3])[1], ov = clamp((me + 190 - p0) / 300) * clamp((p1 - me + 130) / 260);
  const prop = [rel(PR.a, [-.72, PORT.y - .25 - .1 * u, -2.0], { roll: -.25 + .1 * u, tilt: [0, .3], exp: .66, rim: { w: 12, k: 1.3 * clamp(ov + .3), dir: [1, 0] } }), rel(PR.c, [-1.35, HY(136.35) - .6, -.2], { roll: .5 + .14 * u, tilt: [.1, .3], exp: .62, rim: { w: 9, k: .9, dir: [.5, -1] } })];
  S.render(g, cam, { t, t0: TS, tube: .55 - .16 * u, tubeF: .03, beam: 1, beamK: 3.0, lam: .030, glow: .42, sky: 1.5, sun: 5.0, tilt: [.012, -.02], cut: 'z', port: { ...PORT, k: 1 }, casts: [side3(hy, ov), ...prop], near: near8(t), fogc: [.010, .0145, .017], fogd: .022, amb: .010 }, { exp: 1.28, con: 1.10, bloom: { k: .22, thr: 1 }, dof: { f: c.z + D3, a: 6, max: 22 } });
  motes(g, cam, t, { n: 1500, k: 1.0, vel: [0, V0, 0], len: .020, box: [9, 7, 9], f: c.z + D3, blur: .7 });
  g.shake([[bar(114, 1), 8, .2]], 9); g.post.vig = .30; g.post.bloom = .35;
} };

const J9 = { id: 'J9', t0: T9, t1: T10, art: ['X03', 'X04', 'P07', 'P08', 'P09', 'P10'], init: shaftInit, render(g, t) {
  g.post.lb = LB; const u = t - T9, a = J8C(T9 - 1e-4), hy = HY(t), S = shaft(g), io = (p, q) => E.ioCubic(clamp((u - p) / (q - p)));
  const rake = ss((u - .24) / .14) * (1 - ss((u - .56) / .16)), from8 = 1 - ss(u / .24), of = (a, b) => lerp(a, b, from8), cy = lerp(HS(t) + a.k, HY(t) - 6.0, io(0, .72)), cz = lerp(a.z, .10, io(.02, .74)), cx = lerp(a.x, .02, io(.05, .74));
  const pit = (-44 * Math.sin(PI * clamp(u / .42)) + 84 * io(.26, .90)) * DEG, fov = lerp(36, 47, io(.1, .7)), sh = 1 - io(0, .3), sy0 = a.k / (2 * (a.z + D3) * Math.tan(18 * DEG)) * 1080, inside = cz < 1.7;
  const cam = pcam([cx, cy, cz], pit, fov, 0, (-.6 * (1 - io(0, .5)) + 2.2 * Math.sin(PI * clamp(u / .9))) * DEG, [118 * sh, -sy0 * sh]);
  // 她自井口正上方压下来：先整个人叠在光圆前，再踩 116 小节首拍逼近
  const T = bar(116, 1), D = lerp(8.6, 5.0, clamp((u - .45) / .75)) - 2.15 * E.outExpo(clamp((t - T) / .22)) - 1.05 * clamp((t - T) / .6), big = clamp((5.6 - D) / 3.6), cam4 = pcam([cx, cy, cz], 84 * DEG, fov, 0, 0), p4 = at(cam4, D, lerp(958, 1030, big), lerp(418, 395, big));
  const x3 = u < .42 ? side3(hy) : null, x4 = u > .30 ? { c: X4, p: p4, exp: lerp(.70, 1.16, big), con: 1.12, sat: .86, mul: [.93, 1, 1.05], grad: { y0: .1, y1: .8, a: [1.10, 1.12, 1.14], b: [.62, .68, .72] }, rim: { c: COLD, w: 9, k: lerp(1.2, .5, big), dir: [-.2, -1] }, edge: { c: [.80, .97, 1.03], k: lerp(1.0, .42, big), w: lerp(7, 5, big) } } : null;
  const prop = [rel(PR.a, [.35, HY(T9 + .20) - 1.6, 2.3], { roll: .4 + .3 * u, tilt: [.2, .2], exp: .6 }), rel(PR.c, [2.0, HY(T9 + .28) - 2.6, 1.7], { roll: -.6 + .3 * u, tilt: [.2, -.2], exp: .6 }),
    ...(u > .3 ? [rel(PR.b, [-1.95, HY(T10) + 6.0, -1.35], { roll: .35 + .05 * u, exp: 1.6, sat: .6, rim: { dir: [1, .3], k: .8 } }), rel(PR.e, [2.0, HY(T10) + 3.4, 1.25], { roll: -.7 + .07 * u, exp: .42, rim: { dir: [-1, -.3], k: 1.0 } }), rel(PR.d, [-1.35, HY(T10) + 12.5, 1.6], { roll: .2, exp: .42, sat: .1, rim: { dir: [.7, -.4], k: .9 } })] : [])];
  S.render(g, cam, { t, t0: TS, tube: of(.36 + .55 * rake, .39), tubeF: of(0, .03), beam: 1, beamK: of(1.5, 3.0), lam: of(.055, .030), glow: of(1.5 - .5 * rake, .42), sky: 1.5, sun: of(3.4 + 20 * rake, 5.0), tilt: [of(.018 * rake, .012), of(-.118 * rake, -.02)], nb: of(.07, .02), near: u < .4 ? near8(t) : null, port: u < .34 ? { ...PORT, k: 1 } : null, bump: 1 - .68 * ss((u - .24) / .14), disc: 2.0, cut: inside ? null : 'z', casts: [x3, x4, ...prop], fogc: [.010, .015, .018], fogd: of(.014, .022), amb: of(.008, .010), lo: 44, hi: 30 }, { exp: 1.28 + .22 * rake, con: 1.10, bloom: { k: .26, thr: 1 }, dof: { f: lerp(u < .4 ? a.z + D3 : D, 3.4, rake), a: 4 - 2 * rake, max: 16 } });
  motes(g, cam, t, { n: 1200, k: .9, vel: [0, V0 * (1 + 1.6 * Math.sin(PI * clamp(u / .72))), 0], len: .018, box: [8, 9, 8], f: Math.max(1, D), blur: .7 });
  g.shake([[T9, 20, .34], [T, 14, .26]], 11); g.post.vig = .32; g.post.rad = .07 * Math.sin(PI * clamp(u / .7)) + .06 * kick(t, T, .25, 1.8); g.post.bloom = .4;
} };

// ===================== J10 井底光圈 =====================
const LOCK = bar(117, 1), KILL = bar(118, 1), SHOT = 141.762, BEAT2 = KILL + .18; let P10;
const J10 = { id: 'J10', t0: T10, t1: T11, art: ['M20', 'W14', 'P07', 'P08', 'P09', 'P10'], init(g) { pit(g); P10 ||= { a: new Cast('P07', { h: 2.3 }), b: new Cast('P08', { h: 1.7 }), c: new Cast('P09', { h: 2.2 }), d: new Cast('P10', { h: 1.7 }), e: new Cast('P09', { h: 2.0 }), f: new Cast('P08', { h: 1.7 }) }; }, render(g, t) {
  g.post.lb = LB; const u = t - T10, set = E.outExpo(clamp(u / .55)), slow = E.sine(inv(T10 + .3, T11, t)), sink = kick(t, LOCK, .34, 1.8), r = (lerp(318, 366, set) + 26 * slow) * (1 - .010 * sink), hold = t >= LOCK, id = t >= KILL ? 'W14' : 'M20', w = sway(t, 1 - tw(t, LOCK, LOCK + .16), 9), k0 = kick(t, KILL, .30, 1.5);
  const cam = pitCam(r, 0, 0, (1.2 - 2.0 * slow) * DEG), lite = tw(t, T10, T10 + .22) * (1 + .10 * kick(t, KILL + .06, .5, 1.4)), dk = .30;
  const cards = [rel(P10.a, [-4.55, .5, 1.05], { roll: .5, exp: dk * 1.35, gs: [3.0, 3.3, .8], rim: { dir: [1, -.2], k: .34, w: 10 } }), rel(P10.b, [4.15, .5, 2.35], { roll: -.35, exp: dk * .9, gs: [3.4, 1.7, .8], rim: { dir: [-1, -.4], k: .30, w: 9 } }), rel(P10.c, [5.05, .5, -1.62], { roll: .9, exp: dk * 1.1, gs: [2.8, 2.6, .8], rim: { dir: [-1, .3], k: .30, w: 10 } }), rel(P10.d, [-3.75, .5, -2.35], { roll: -.25, exp: dk * 1.1, sat: .1, gs: [1.7, 1.6, .75], rim: { dir: [.9, .5], k: .36, w: 9 } }),
    rel(P10.e, [-4.75 - .05 * u, 19 - .55 * u, -1.72], { roll: -.35 - .05 * u, exp: .22, rim: { dir: [1, .7], k: .55, w: 9 } }), rel(P10.f, [5.45 + .04 * u, 15 - .5 * u, -2.32], { roll: .25 + .06 * u, exp: .5, sat: .4, rim: { dir: [-1, .7], k: .5, w: 8 } })];
  const base = g.toTex(() => { pit(g).render(g, cam, { k: lite, bounce: lite, casts: cards }, { dof: { f: PIT.h, a: 60, max: 9 } }); motes(g, cam, t, { n: 700, k: .55, box: [15, 9, 18], rb: 0, size: 1.6, f: PIT.h, blur: 0, fall: .3, near: 4 }); });
  const M = [760, 600], sc = r / 512, art = (o = {}) => g.art(id, { x: 960 + w.x, y: 540 + w.y, pin: M, s: sc, rot: w.r, con: 1.08, ...o });
  g.tex(base.texture, { screen: true });
  // 出了光圈沉进暗里的肩与发
  g.group(() => art({ exp: .16, sat: .5, mul: [.86, .98, 1.06], con: 1.1, fade: [.05, .05, 0, .1] }), { a: lite });
  const eye = [[(628 - M[0]) * sc, (494 - M[1]) * sc, 74], [(932 - M[0]) * sc, (494 - M[1]) * sc, 74]], lock = tw(t, KILL + .03, KILL + .09), tight = tw(t, LOCK, LOCK + .10, E.outExpo), jl = t >= SHOT - .001 ? recoil(t, SHOT, { up: 118, side: 17, tilt: .045 }) : null, j2 = sink > 0 ? { x: 0, y: 11 * Math.sin(PI * clamp((t - LOCK) / .30)) * (1 - clamp((t - LOCK) / .34)), r: 0, z: 1, v: 0 } : null;
  scope(g, t, { r, wall: .034, black: 0, gain: 1 + .10 * kick(t, KILL + .1, .55, 1.3), ca: 4, vig: .34 + .10 * k0, jolt: jl || j2, draw: E.outCubic(inv(T10 + .10, T10 + .46, t)) * 1.02, avoid: eye, mag: lerp(22, 32, set * .62 + .38 * slow), ringHot: kick(t, T10 + .05, .4), lock, flash: kick(t, KILL, .16, 1.4),
    box: { k: tw(t, T10 + .16, T10 + .30, E.lin), w: lerp(lerp(392, 372, slow), 326, tight) * r / 376, h: lerp(lerp(452, 430, slow), 384, tight) * r / 376, len: 38, shut: tw(t, KILL + .02, KILL + .13, E.outExpo) }, range: { dx: -.815 * r, dy: .42 * r, w: 148, h: 46, k: tw(t, T10 + .24, T10 + .38, E.lin), locked: hold ? 1 : 0, val: 46.0, jit: 1.4 }, foot: ['DROP  -' + (hold ? '0.00' : (.10 + Math.abs(n1(Math.floor(t * 18), 3)) * .3).toFixed(2)) + ' MIL', 'WIND  R ' + (hold ? '0.00' : (.12 + n1(Math.floor(t * 14), 4) * .1).toFixed(2))],
    sweep: t >= KILL && t < KILL + .36 ? [lerp(-1.3, 1.3, E.sine((t - KILL) / .36)), 1.5] : null, ret: { tree: 1, dotR: 3.4 + 2.6 * kick(t, KILL, .16, 1.4) }, vital: { x: 72, y: 862, w: 396, h: 38, hold: LOCK, beats: [[KILL, 1], [BEAT2, .6]] } }, () => {
    g.tex(base.texture, { screen: true, mul: '#ffffff' }); g.gen('float d=length((P-uC.xy)*vec2(1.,1.1))/uC.z;o=vec4(vec3(.72,.86,.92)*exp(-d*d*2.2)*uC.w,0.);', { uC: [960, 520, r, .10 * lite] }, 'add');
    art({ exp: .93 * lite, sat: .96, mul: [.96, 1, 1.03], rim: { c: '#e9f8fb', w: 11, k: .75, dir: [-.2, -1] }, grad: { p: [0, 540 + r * .35, 0, 540 + r * 1.02], a: [1, 1, 1], b: [.34, .38, .40], k: 1 }, shadow: { x: 16, y: 30, b: 60, a: .62 } });
    // 光柱里缓落的尘
    g.ink(c => { for (let i = 0; i < 54; i++) { const h = j => h2(i * 1.9 + 3, j * 7.7), x = 960 + (h(1) - .5) * 2 * r + Math.sin(t * (.5 + h(4)) + h(5) * 9) * 9, y = 540 - r + ((h(3) * 2 * r + (t - T10) * (14 + 40 * h(2))) % (2 * r)), q = .7 + 1.8 * h(6) ** 3; if (Math.hypot(x - 960 - eye[0][0], y - 540 - eye[0][1]) < 50 || Math.hypot(x - 960 - eye[1][0], y - 540 - eye[1][1]) < 50) continue; c.globalAlpha = .14 + .5 * h(7); ui.dot(c, x, y, q, '#e6f6fa'); } }, { gain: 1.25 });
    if (t >= KILL) { const X = 960 + (955 - M[0]) * sc + w.x, Y = 540 + (656 - M[1]) * sc + w.y, k = Math.max(kick(t, KILL + .02, .7, 1.4), .26 + .10 * Math.sin(t * 7)); g.gen('vec2 d=P-uS.xy;float a=uS.z;float s=exp(-abs(d.x)/(a*26.+2.))*exp(-abs(d.y)/1.3)+exp(-abs(d.y)/(a*30.+2.))*exp(-abs(d.x)/1.3)+exp(-dot(d,d)/(9.+60.*a));o=vec4(vec3(.86,.98,1.)*s*(.5+a),0.);', { uS: [X, Y, k, 0] }, 'add'); }
  });
  g.free(base); g.post.vig = .30; g.post.bloom = .5; g.shake([[T10, 9, .24, 1.57], [LOCK, 6, .18, 1.57], [KILL, 7, .16]], 5);
} };
// ===================== J11 余寂 =====================
let P11; const mixv = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** 机位：高处俯看 → 拉平到废墟全景。开头带着后坐未尽的上抬 */
const J11C = t => { const u = t - T11, k = ss(u / 1.04), [p1, g1, f1] = RUIN.view.j11, p = mixv([-.80, 5.0, 9.7], p1, k), q = mixv([-.12, .95, 1.8], g1, ss((u - .02) / 1.04)), rc = 1 - E.outCubic(clamp(u / .30)), cr = 1 - .008 * clamp((u - .8) / .4), D = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); return makeCam([p[0], p[1], lerp(q[2], p[2], cr)], [q[0], q[1] + D * .085 * rc, q[2]], lerp(46, f1, k), .032 * rc); };
const J11 = { id: 'J11', t0: T11, t1: TK, art: ['P07', 'P08', 'P09', 'P10'], init(g) { ruin(g); hang(g); P11 ||= { a: new Cast('P07', { h: 2.1 }), b: new Cast('P08', { h: 1.8 }), c: new Cast('P09', { h: 1.9 }), d: new Cast('P10', { h: 1.9 }) }; }, render(g, t) {
  g.post.lb = LB; const u = t - T11, cam = J11C(t), prev = J11C(Math.max(T11, t - 1 / 60)), beam = E.outCubic(clamp((t - 142.40) / .36)), y = (h, v, d) => h + hangDrop(u, v, d), HP = [.02, y(1.90, .09, .02), .10], day = ss(u / .9);
  // 冷掉的心悬在光里，其余三件退在暗处
  const cards = [rel(P11.a, [-2.62, y(2.05, .11, .01), 1.9], { roll: -.20 + .06 * u, tilt: [.1, .28], exp: .62, rim: { c: COLD, w: 8, k: .40, dir: [-.6, -1] } }), rel(P11.b, [-1.62, y(3.32, .10, .02), -.6], { roll: -.30 - .05 * u, tilt: [.1, .2], exp: 1.25, sat: .55, rim: { c: COLD, w: 8, k: .4, dir: [-.5, -1] } }),
    rel(P11.c, [2.42, y(1.05, .13, .0), 2.2], { roll: .95 + .08 * u, tilt: [.3, -.45], exp: .30, rim: { c: mixv(COLD, [.14, .85, .92], beam), w: 7, k: .25 + .18 * beam, dir: [-.8, -1] } }), rel(P11.d, HP, { roll: -.10 + .03 * u, exp: lerp(.62, .95, beam), con: 1.35, sat: .04, mul: mixv([.76, .98, 1.12], [.62, 1.04, 1.12], beam), rim: { c: mixv([.7, .85, .95], [.16, 1.25, 1.32], beam), w: 12, k: .5 + 1.3 * beam, dir: [.68, -.74] } })];
  ruin(g).render(g, cam, { beam: .95 * beam, sky: lerp(1.5, 1.25, day), amb: 1.0, haze: lerp(1.0, 1.3, day), shadow: true, extra: hang(g).set(cam, u, cards), lamps: [{ p: [-9, 7, 11], c: [.80, .93, 1], k: 24, d: 60 }, { p: [-1.5, y(3.2, .10, .02), -.2], c: [.8, .95, 1], k: 2.2, d: 4 }] }, { mb: { cam: prev, k: .7 }, dof: { f: lerp(9.6, 9.2, ss((u - .1) / .8)), a: 8, max: 18 }, exp: 1.42, con: 1.27, lift: [-.012, -.008, -.006], occ: [...HP, .42] });
  ruin(g).dust(g, cam, t, { n: 1700, k: lerp(.35, 1, beam), v: .10, f: 9, blur: .8 }); g.post.by = 16 * kick(t, T11, .07, 1); g.post.vig = .30; g.post.bloom = .4;
} };
export default [J1, J2, J3, J4, J5, J6, J7, J8, J9, J10, J11];
