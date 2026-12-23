// 段 L 前半 L1–L11（155.06–176.78）：透光 → 收紧 → 首爆 → 光从里面出来①。明度是一条弧：高调冷白 → 剧场暗场 → 光阑合死成针孔 → 164.66 全片最强的一次明暗落差 → 白热 → 半拍全黑 → 再爆。
import { C, THREE } from '../core/gfx.js';
import { glyphData } from '../core/assets.js';
import { tw, kick, kicks, stairs, idx, smooth, inv, clamp, lerp, h1, h2, n1, rng, shake, TAU, E } from '../core/time.js';
import { lyric, mono, layout, glyph, frame, SERIF } from '../core/type.js';
import { line } from '../core/lyrics.js';
import * as ui from '../kit/ui.js';
import { sparks } from '../kit/sparks.js';
import { makeCam, project } from '../core/stage3d.js';
import { theater, strings, cone, HANG, FOOT } from '../kit/theater.js';
import { topdown, heightRuler, tdView, CORE } from '../kit/topdown.js';
import { iris, apEdge } from '../kit/iris.js';
import { corridor, DOOR } from '../kit/corridor.js';
import { std, box } from '../kit/mat.js';
import { swing, swingAt } from '../kit/swing.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';
import { seamLine, bead, arcPoint, strip, steel, feed } from '../kit/weld.js';
import { crackNet, jag } from '../kit/shards.js';

const [Y1, Y2, Y3, Y4, Y6, Y8, Y9] = ['l1', 'l2', 'l3', 'l4', 'l6', 'l8', 'l9'].map(line);
/** 震镜 + 顶近：按前后三帧里最大的位移把画面略推近再松回，边缘永远不会被震出画框 */
function quake(g, hits, seed) {
  const on = hits.filter(h => h[0] <= g.t && g.t - h[0] <= (h[2] ?? .28) + .06); if (!on.length) return; g.shake(on, seed); let m = 0;
  for (let i = -3; i <= 3; i++) { const q = shake(g.t + i / 60, on, seed), r = Math.abs(q.r); m = Math.max(m, Math.abs(q.x) / 960 + r * .5625, Math.abs(q.y) / 540 + r * 1.778); } g.post.zoom *= 1 + m;
}
/** 高调白场的底：后期肩部会把 >.86 压住，这里直接给到 1 以上，出来才是干净的白 */
const paperWhite = (g, { v = 1.1, edge = .16, tint = [.975, 1, 1.018], k = 1 } = {}) => g.gen('uniform vec4 uA; uniform vec3 uC; void main(){ vec2 q=(P-vec2(960.,500.))/vec2(1180.,820.); float r=dot(q,q); float f=(vn(P*vec2(.9,.22))-.5)*.010+(vn(P*vec2(.13,.7)+7.)-.5)*.010; float v=uA.x-uA.y*S(.25,1.5,r)+f; o=vec4(uC*v*uA.z,1.); }', { uA: [v, edge, k, 0], uC: tint }, 'none', 'la.paper');

// ============ L1 白里显影：抱心三变，字环松开 ============
const H1 = [960, 706], HS = .60, HP = [937, 862], CUT1 = [155.962, 156.562], R1 = 572, OPEN1 = Y1.times[13];
const T1a = Y1.times.slice(0, 7).map((v, i) => Math.max(v, 155.10 + i * .03)), T1b = Y1.times.slice(7), CH1b = Y1.chars.slice(7);
function ring1(t, z) { // 下半句九字：先在环上，断口处起依次拉直、上漂
  const a0 = -Math.PI / 2 - .04 + .085 * (t - 156.5), rise = 26 * Math.max(0, t - 156.98) + 330 * Math.pow(inv(157.14, 157.47, t), 2.2);
  return CH1b.map((c, j) => { const a = a0 + (j - 4) * .272, d = Math.abs(j - 6) * .024, u = E.ioCubic(inv(OPEN1 + .03 + d, OPEN1 + .27 + d, t)), X = H1[0] + Math.cos(a) * R1 * z, Y = H1[1] + Math.sin(a) * R1 * z; return { c, i: j, k: 1, w: 88 * z, h: 88 * z, x: lerp(X, 960 + (j - 4) * 184, u), y: lerp(Y, 128, u) - rise * u, rot: (a + Math.PI / 2) * (1 - u), u }; });
}
function L1(g, t, s) {
  const z = stairs(t, CUT1, [1, 1.05, 1.105], .18) * (1 + .017 * s.lt), dv = tw(t, 155.09, 155.80, k => k), id = t < CUT1[0] ? 'H01' : t < CUT1[1] ? 'H02' : 'H03', zf = Math.pow(z, .4), a0 = -Math.PI / 2 + .085 * (t - 156.5);
  paperWhite(g, { edge: .15 });
  // 上半句：淡灰巨字垫在最远一层
  g.ink(c => { c.translate(960, 540); c.scale(zf, zf); c.translate(-960, -540); const kj = ch => '终爱'.includes(ch) ? 1 : .70; lyric(c, t, { chars: Y1.chars.slice(0, 7), times: T1a, x: 960, y: 452, size: 520, sx: .84, align: 'c', track: -.035, sizes: (i, ch) => kj(ch), valign: 'mid', color: '#c3cdd3', boxColor: '#9aa8b0', boxLw: 1.6, life: .5, flash: 0, pop: .04 }); }, { a: .96 });
  // 细墨环与刻度：断口在「な」，环线自断口缩隐
  const gap = Math.PI * E.ioCubic(inv(OPEN1, OPEN1 + .36, t)), ab = a0 - .04 + 2 * .272, ra = tw(t, 155.55, 156.1) * (1 - inv(OPEN1 + .02, OPEN1 + .30, t));
  const ringInk = (c, k) => { c.save(); c.translate(...H1); c.scale(z, z); c.globalAlpha = k; if (gap < Math.PI) { c.strokeStyle = '#1a2126'; c.lineWidth = 1.5; const g0 = gap > 0 ? Math.max(gap, .10) : 0; c.beginPath(); c.arc(0, 0, R1 - 72, ab + g0, ab + TAU - g0); c.stroke(); c.lineWidth = .9; c.globalAlpha = k * .5; c.beginPath(); c.arc(0, 0, R1 + 72, ab + g0, ab + TAU - g0); c.stroke(); } if (ra > 0) { c.globalAlpha = k * ra; c.rotate(a0); c.beginPath(); for (let i = 0; i < 240; i++) { const a = i / 240 * TAU, L = i % 10 ? 7 : 17; c.moveTo(Math.cos(a) * (R1 - 72), Math.sin(a) * (R1 - 72)); c.lineTo(Math.cos(a) * (R1 - 72 + L), Math.sin(a) * (R1 - 72 + L)); } c.lineWidth = 1.2; c.strokeStyle = '#3a444c'; c.stroke(); } c.restore(); };
  g.ink(c => ringInk(c, tw(t, 155.55, 156.05)));
  // 她：最暗处先显出来，再到中间调；只有怀里的心留着本来的颜色
  g.art(id, { x: H1[0], y: H1[1], pin: HP, s: HS * z, sharp: .3, shadow: { x: 26, y: 18, b: 44, a: .20 * dv, c: '#7d8f9a' }, u: { uDv: dv }, fx: `float g=pow(l,.72); float w=(fbm(px*.0042+3.)-.5)*.55*(1.-uDv); float k=S(0.,.30,uDv*1.32-g*.95-w); float hr=length((px-vec2(937.,872.))*vec2(1.,1.04)); float teal=S(.015,.10,min(c.g,c.b)-c.r); float inh=S(330.,200.,hr)*(1.-teal*S(118.,172.,hr));
    vec3 tn=mix(vec3(.225,.255,.275),vec3(1.075,1.09,1.10),S(.02,1.,g)); vec3 pp=vec3(1.05,1.075,1.09); vec3 hk=mix(pp,tn,k); vec3 hc=mix(pp,pow(max(c,0.),vec3(.86))*1.12,S(.22,.75,uDv)); c=mix(hk,hc,inh*S(.0,.4,uDv)); a*=S(0.,.10,uDv);` });
  // 断口弹开的两道短墨
  const bd = t - OPEN1; if (bd >= 0 && bd < .24) g.ink(c => { c.translate(...H1); c.scale(z, z); c.fillStyle = '#07090b'; const k = E.outQuart(bd / .24); for (const s of [-1, 1]) { const a = ab + s * (.055 + .20 * k); c.save(); c.rotate(a); c.translate(R1 - 72 + 10 * k, 0); c.rotate(s * .5 * k); c.globalAlpha = 1 - Math.pow(bd / .24, 2); const L = 44 * (1 - .5 * k); c.beginPath(); c.moveTo(0, -L * s); c.quadraticCurveTo(7, 0, 0, L * s); c.quadraticCurveTo(-4, 0, 0, -L * s); c.fill(); c.restore(); } });
  // 下半句：黑字在环上，唱到「ない」松开、拉直、上漂
  const cells = ring1(t, z); g.ink(c => { lyric(c, t, { chars: CH1b, times: T1b, cells, size: 88 * z, weight: 600, sx: .94, color: '#0b0e11', boxColor: '#2a3339', boxLw: 1.6, per: q => ({ rot: q.rot }) }); });
  // 角落的灰阶楔：随显影一格格变深
  g.ink(c => { const x = 70, y = 982; for (let i = 0; i < 11; i++) { const v = Math.round(255 * (1 - i / 10)), k = clamp(dv * 13 - (10 - i) * .9); c.globalAlpha = .8 * k; c.fillStyle = `rgb(${v * .96 | 0},${v * .985 | 0},${v})`; c.fillRect(x + i * 21, y, 20, 20); } c.globalAlpha = .55 * dv; c.strokeStyle = '#6b7780'; c.lineWidth = 1; c.strokeRect(x - 3.5, y - 3.5, 237, 27); mono(c, `D ${(dv * 2.05 + .05).toFixed(2)}`, x, y - 14, { size: 14, color: '#59656d' }); ui.reg?.(c, 1838, 992, 13, 1, '#8b979e'); });
  g.post.bloom = .0; g.post.vig = .05; g.post.grain = .028; g.flash(155.062, 1, .62, '#ffffff', 1.5); for (const a of CUT1) g.flash(a, .62, .20, '#ffffff', 1.8); quake(g, CUT1.map(a => [a, 4, .2]), 2);
}

// ============ L2 过曝里只剩一双眼，「不安」把线砸成心电 ============
const EYE = [798, 672], BU = Y2.times[7], AN = Y2.times[8], EY = 500, LY = 742;
/** 红线的一帧：两记重字在字底炸出尖峰，再一阵阵向两侧窜开，此后不再平静 */
function ecg(t) {
  const P_ = [], fr = Math.floor(t * 40), N = 180, hits = [[BU, 336, 250], [AN, 1584, 290]], tr = 8.5 * inv(BU + .3, AN + .5, t) + 6 * kick(t, AN, .6, 1.5);
  for (let i = 0; i <= N; i++) {
    const x = i / N * 1920; let e = 0; for (const [t0, x0, A] of hits) { const d = t - t0; if (d < 0) continue; e += A * Math.exp(-d * 4.6) * Math.exp(-(((x - x0) / 185) ** 2)); for (let k = 0; k < 4; k++) { const q = d - k * .15; if (q < 0) continue; for (const s of [-1, 1]) e += A * .62 * Math.pow(.72, k) * Math.exp(-q * 2.3) * Math.exp(-(((x - x0 - s * (90 + 2300 * q)) / 78) ** 2)); } }
    const r = h2(i, fr % 97 + 3), sg = i % 2 ? 1 : -1, tall = r > .74 ? 1.25 : .28 + r * .5; const up = sg > 0 ? 1 - .62 * smooth(560, 660, x) * (1 - smooth(1260, 1360, x)) : .62; P_.push([x, LY - (e * tall * up + tr * (.3 + r)) * sg]);
  } return P_;
}
function L2(g, t, s) {
  const z = 1.20 * (1 + .042 * E.sine(s.u)) * stairs(t, [BU, AN], [1, 1.032, 1.078], .15), op = tw(t, 157.475, 157.86, E.outExpo), H = lerp(1.2, 126, op) + 5 * kick(t, BU, .2) + 8 * kick(t, AN, .24), cv = .55 * (1 - tw(t, 157.5, 157.95, E.outCubic)), jit = inv(BU, BU + .1, t) * (t > AN ? 1 : .6);
  const pos = { x: 960, y: EY, pin: EYE, s: z }, bu = [EY, H, cv, 0], bk = 'float bh=max(uB.y*(1.-uB.z*pow(abs(scr.x-960.)/960.,1.6)),.6); float inb=S(bh+.8,bh-.8,abs(scr.y-uB.x));';
  paperWhite(g, { v: 1.16, edge: .10 });
  g.art('M23', { ...pos, sharp: 0, u: { uB: bu }, fx: 'c=mix(vec3(.945,.965,.975),vec3(1.16,1.17,1.18),S(.0,.62,pow(l,.8)));' });
  // 窄带：浅灰底、正常曝光
  g.gen(`uniform vec4 uB; void main(){vec2 scr=P; ${bk} float d=abs(scr.y-uB.x)/max(bh,1.); vec3 c=mix(vec3(.62,.685,.72),vec3(.80,.86,.885),S(.35,1.,d)); c*=.97+.05*vn(P*vec2(.004,.3)); o=vec4(c,1.)*inb;}`, { uB: bu }, 'over', 'l2.band');
  g.art('M23', { ...pos, exp: 1.34, con: 1.10, sat: .72, keep: .4, sharp: .4, mul: [.97, 1, 1.02], u: { uB: bu }, fx: `${bk} a*=inb;` });
  // 带沿：外面的白往里漫一线
  g.gen(`uniform vec4 uB; void main(){vec2 scr=P; ${bk} float d=bh-abs(scr.y-uB.x); float v=exp(-max(d,0.)/3.2)*.95+exp(-max(d,0.)/20.)*.42+exp(-max(d,0.)/64.)*.13; v*=step(-1.,d); v+=exp(-pow(d/1.6,2.))*.6; o=vec4(vec3(.98,1.,1.02)*v*1.1,0.);}`, { uB: bu }, 'add', 'l2.edge');
  // 唱词小字：上方一行，中段空着，留给那两个字
  g.ink(c => { const o = { size: 78, weight: 600, sx: .94, color: '#11161a', boxColor: '#3a444c', y: 128, track: .015 }; lyric(c, t, { ...o, id: 'l2', from: 0, to: 7, x: 128 }); const q = layout({ text: 'にしてよ', x: 0, y: 128, size: 78, sx: .94, track: .015 }), w = q[3].x + 39; lyric(c, t, { ...o, id: 'l2', from: 9, to: 13, x: 1792 - w }); const x0 = 686, x1 = 1792 - w - 34, k = tw(t, Y2.times[6], AN, E.ioCubic); ui.ln(c, x0, 128, lerp(x0, x1, k), 128, 1.4, '#59656d'); for (const [i, u] of [[7, .36], [8, .64]]) { const on = t >= Y2.times[i]; c.lineWidth = 1.4; c.strokeStyle = '#59656d'; c.fillStyle = on ? '#e3122a' : '#eef2f4'; c.globalAlpha = tw(t, Y2.times[5], Y2.times[6]); c.beginPath(); c.rect(lerp(x0, x1, u) - 9, 119, 18, 18); c.fill(); c.stroke(); c.globalAlpha = 1; } });
  // 「不」「安」
  g.ink(c => { const mk = (ch, i, x) => ({ c: ch, i, k: 1, x: x + jit * 2.6 * n1(t * 31, i + 2), y: 464 + jit * 3.2 * n1(t * 37, i + 7), w: 520, h: 560 }); lyric(c, t, { chars: ['不', '安'], times: [BU, AN], cells: [mk('不', 0, 336), mk('安', 1, 1584)], size: 575, sx: .90, color: '#07090b', boxColor: '#07090b', boxLw: 3, pop: 1.15, life: .42, flash: .034, lead0: .09, pad: .01 }); });
  // 心电
  const pt = ecg(t), dr = (c, w, col, a) => { c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'miter'; c.miterLimit = 5; c.beginPath(); pt.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
  g.ink(c => { dr(c, 15, '#ff2a3c', .13); dr(c, 3.4, '#e3122a', 1); c.globalAlpha = .75; c.fillStyle = '#e3122a'; for (let i = 0; i <= 48; i++) c.fillRect(i * 40 - .5, LY + 116, 1, i % 6 ? 6 : 13); mono(c, `${t < BU ? '000' : String(Math.round(118 + 74 * inv(BU, AN + .5, t) + 6 * n1(t * 9, 3))).padStart(3, '0')} bpm`, 1792, LY + 106, { size: 17, color: '#c8142a', align: 'r' }); });
  g.post.bloom = 0; g.post.vig = .04; g.post.grain = .026; quake(g, [[BU, 17, .3], [AN, 24, .38]], 5); g.flash(BU, .30, .09); g.flash(AN, .38, .11);
}

// ============ L3 熄灯剧场：三记频闪，空台 → 悬着的面具 → 面具后的她 ============
const F3 = [Y3.times[0] + .002, Y3.times[3] + .002, Y3.times[6]], SPOT = Y3.times[9], TE = Y3.times[11], MK = { c: [987, 478], s: .465, r: .27 };
const fade3 = t => { let m = 0; for (const a of F3) m = Math.max(m, kick(t, a, .43, 1.35)); return m; }, white3 = t => { let m = 0; for (const a of F3) { const d = t - a; if (d >= -1e-4 && d < .20) m = Math.max(m, d < .034 ? 1 : Math.pow(1 - (d - .034) / .166, 2.2)); } return m; };
const CUTS3 = Array.from({ length: 17 }, (_, i) => { const z = [1.0, .9, -1.9, -3.8, 1.05, -5.9][i % 6], x = -3.5 + i * .44 + (h1(i * 3.1) - .5) * .5; return { x, z, y: z > 0 ? 6.02 : 5.55, L: 1.0 + 2.7 * h1(i * 7.7 + 2), ph: h1(i * 5.3) * TAU, w: z > 0 ? 2.8 : 1.7 }; });
/** 机位：前推时始终把台沿字格压在画面下缘以上 */
const cam3 = z => { let y = 2.1, c; for (let i = 0; i < 4; i++) { c = makeCam([-3.0, 1.35, z], [.5, y, -1], 42); y -= (project(c, [-2.73, -.44, 1.42])[1] - 1012) / 142; } return c; };
function L3(g, t, s) {
  const push = lerp(8.45, 8.28, inv(s.t0, SPOT, t)) - .27 * tw(t, SPOT, SPOT + .8, E.outCubic) - .08 * inv(SPOT + .5, s.t1, t), cam = cam3(push);
  const k3 = idx(t, F3), fl = fade3(t), wh = white3(t), sp = tw(t, SPOT - .015, SPOT + .12, E.outQuad), yank = t - TE, ten = yank < 0 ? 0 : 1, vib = yank < 0 ? 0 : 9 * Math.exp(-yank * 6);
  const foot = FOOT.map((_, i) => { const T = Y3.times[8 + i]; return t < T ? 0 : .5 + .5 * sp + .45 * kick(t, T, .22, 2) + .30 * kick(t, TE, .3); });
  const th = theater(g, { cam, pal: 'white', seats: false, spot: sp * (1.35 + .6 * kick(t, SPOT, .3) + .35 * kick(t, TE, .25)), pool: [-.25, .05, 2.75, 1.25], amb: .02 * sp, flash: fl * 1.9, line: lerp(1, .8, sp), red: .55 + .45 * fl, foot, back: .5 * fl, haze: .7 });
  const H0 = th.pt(HANG), H = [H0[0], H0[1] + 30, H0[2]], ms = 4.66 / H[2], fy = th.pt([0, 0, .66])[1] - 6, lit = Math.max(fl * 1.2, sp);
  // 频闪的光形：正中最亮，朝两翼与台口迅速沉进黑里
  if (fl > 0) g.gen('uniform vec2 uA; void main(){vec2 q=(P-vec2(900.,520.))/vec2(1020.,640.); float r=dot(q,q); float a=S(.10,1.25,r)*.93; o=vec4(0.,0.,0.,a*uA.x);}', { uA: [clamp(1.25 - wh) * (1 - sp), 0] }, 'over', 'l3.fall');
  // 台板记号：碟子不在了，只剩虚线圆与十字
  g.ink(c => { c.globalAlpha = clamp(fl * 1.1 + sp * .35); c.strokeStyle = '#eef6f8'; c.lineWidth = 2; const R = .92, cz = .02; c.setLineDash([13, 9]); c.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * TAU, p = th.pt([Math.cos(a) * R, .004, cz + Math.sin(a) * R]); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } c.stroke(); c.setLineDash([]); for (const [a, b] of [[[-.22, 0, cz], [.22, 0, cz]], [[0, 0, cz - .22], [0, 0, cz + .22]]]) { const p = th.pt(a), q = th.pt(b); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); } });
  if (sp > 0) cone(g, { k: 1.7 * sp * (1 + .5 * kick(t, SPOT, .3) + .4 * kick(t, TE, .3)), x: H[0] - 95, y0: -330, y1: fy + 22, w0: 90, w1: 560, ell: 62, dust: 1.5, roll: -.02 });
  // 断红线：吊杆上垂着十几根
  const cutA = k3 === 0 ? 1 : k3 === 1 ? .8 : .55; g.ink(c => strings(c, th, CUTS3.filter(q => k3 === 0 || Math.abs(q.x) > 1.5).map(q => ({ a: [q.x, q.y, q.z], b: [q.x + .05 * Math.sin(t * 2.1 + q.ph), q.y - q.L, q.z], sway: 13 * Math.sin(t * 2.6 + q.ph), broken: .02, w: q.w, a_: clamp(fl * 1.25 + sp * .30) * cutA }))));
  // 面具 / 她
  if (k3 === 1) g.art('P12', { x: H[0], y: H[1] + 2 * Math.sin(t * 5), pin: [620, 773], s: ms * MK.s, rot: MK.r + .008 * Math.sin(t * 4.2), exp: 1.32 * fl, con: 1.06, sat: .1, keep: 1, shadow: { x: 26, y: 34, b: 40, a: .5 * fl } });
  if (k3 >= 2) {
    const hood = g.inkTex(c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 1920, 1080); c.globalCompositeOperation = 'destination-out'; for (const f of FOOT) { const p = th.pt([f[0], .06, 1.08]), q = th.pt([f[0] + .33, .06, 1.08]), r = Math.abs(q[0] - p[0]) + 2; c.beginPath(); c.ellipse(p[0], p[1], r, r * 1.02, 0, Math.PI, TAU); c.lineTo(p[0] + r, p[1] + 200); c.lineTo(p[0] - r, p[1] + 200); c.fill(); } });
    g.art('M21', { x: H[0], y: H[1], pin: MK.c, s: ms, con: 1.08, sharp: .3, mask: hood, clip: { n: [0, -1], d: -fy - 6, f: 54 }, rim: { c: '#e4f3f8', w: 5, k: .62 * sp + .2 * fl, dir: [-.12, -1] },
      u: { uL: [fl * 1.12, sp, H[0], H[1]], uY: [fy, ms] }, fx: `float mk=S(1.04,.97,length((px-vec2(985.,478.))/vec2(210.,282.))); vec3 gr=vec3(l)*vec3(.95,1.,1.035); c=mix(gr,c*vec3(1.05,.8,.82),red*mk); float up=S(1480.,120.,px.y); float cx=S(560.,150.,abs(scr.x-uL.z+90.)); vec3 a1=c*uL.x*1.05; vec3 b1=c*(.16+1.02*up)*mix(.42,1.,cx)*mix(.92,1.26,mk); c=a1+b1*uL.y; c*=mix(1.,.34,S(uY.x-230.,uY.x-6.,scr.y));` });
    g.gen('uniform vec4 uA; uniform float uK; void main(){vec2 q=(P-uA.xy)/uA.zw; float a=exp(-dot(q,q)*2.2)*uK; o=vec4(0.,0.,0.,a);}', { uA: [H[0] - 150, fy + 22, 430, 30], uK: .8 }, 'over', 'l3.hole');
  }
  if (sp > 0) cone(g, { k: .42 * sp, x: H[0] - 60, y0: -330, y1: fy + 10, w0: 60, w1: 420, ell: 40, dust: 2.4, roll: -.02 });
  // 五根牵线：悬着面具 → 松垂着仍连在她手里的面具上 → 「て」一拽绷直
  if (k3 >= 1) { const w = .5 * Math.sin(t * 3); g.ink(c => { c._t = t; strings(c, th, [-2.62, -2.02, -1.57, -1.12, -.52].map((a, i) => { const ex = Math.cos(a) * 204 * ms, ey = Math.sin(a) * 270 * ms, cr = Math.cos(MK.r), sr = Math.sin(MK.r); return { a: [-2.3 + i * 1.15, 6.02, 1.0], b: [H[0] + ex * cr - ey * sr, H[1] + ex * sr + ey * cr], sag: k3 === 1 || ten ? 0 : .30 + .10 * h1(i * 3), sway: k3 === 1 || ten ? 0 : (i - 2) * 15 + 8 * w, vib: vib * (.7 + .5 * h1(i)), w: 3, glow: .25 * fl + 1.3 * kick(t, TE, .42, 1.6), a_: clamp(fl * 1.3 + sp * .95) }; })); }); }
  if (wh > 0) g.fill([1.5, 1.52, 1.54], wh);
  // 字：全白的一瞬是墨黑，光退就转白、随之熄灭
  const word = (txt, k, x, y, size, o = {}) => { const d = t - F3[k]; if (k !== k3 || d > .52) return; const b = smooth(.62, .30, wh), col = `rgb(${lerp(7, 244, b) | 0},${lerp(9, 248, b) | 0},${lerp(11, 250, b) | 0})`; g.ink(c => lyric(c, t, { text: txt, times: [...txt].map((_, i) => F3[k] - .10 + i * .012), x, y, size, sx: .92, align: 'c', track: -.02, color: col, boxColor: col, flash: 0, life: .45, a: clamp(fl * 1.9), ...o })); };
  word('いない', 0, H[0], H[1] + 20, 262); word('いない', 1, H[0] - 505, H[1] + 300, 224); word('ばぁ', 2, 1508, 470, 330);
  // 后半句：台沿八格，一盏一字
  g.ink(c => { FOOT.forEach((f, i) => { const T = Y3.times[8 + i], d = t - T; if (d < -.07) return; const p = th.pt([f[0], -.44, 1.42]), u = th.pt([f[0] + .5, -.44, 1.42]), v = th.pt([f[0], -.94, 1.42]), em = .70; c.save(); c.transform((u[0] - p[0]) * 2 / 100, (u[1] - p[1]) * 2 / 100, (v[0] - p[0]) * 2 / 100, (v[1] - p[1]) * 2 / 100, p[0], p[1]); const sz = em * 100, on = clamp(d / .03), br = .62 + .38 * sp; if (d >= 0) { c.globalAlpha = br * on; c.fillStyle = d < .05 ? '#07090b' : '#f4f8fa'; if (d < .05) { c.save(); c.fillStyle = '#f4f8fa'; c.fillRect(-35, -35, 70, 70); c.restore(); } glyph(c, Y3.chars[8 + i], sz, { weight: 900, sx: .94 }); } if (d < .34) { c.globalAlpha = d < 0 ? 1 + d / .07 : 1 - (d / .34) ** 2; c.strokeStyle = '#f4f8fa'; frame(c, 0, 0, 72, 72, d < .05 ? 0 : E.outCubic(clamp(d / .34)), 1.6); } c.restore(); }); }, { gain: 1.15 });
  g.post.bloom = .42; g.post.vig = .30 * (1 - wh); quake(g, [[F3[2], 9, .24], [TE, 11, .26]], 7);
}

// ============ L4–L5 俯拍收紧：一音一档，光阑从四边合拢，最后只剩两眼之间一粒白针孔 ============
const T4 = Y4.times, NA5 = [164.362, 164.512], BOOM = 164.662, IS = 2.34; // 光阑放大到外环在画外
const EYES = [882, 600], RP = [1030, 900, 800, 715, 645, 585, 530, 486, 446, 412, 380, 352], ZM = [.50, .555, .605, .655, .705, .76, .815, .865, .92, .975, 1.03, 1.08];
const GX = [0, -26, 30, -34, 26, -22, 34, -38, 40, -44, 0], GS = [150, 150, 162, 172, 172, 186, 200, 226, 232, 240, 300];
/** L4–L5 的镜头、孔径与光（L6 的炸开也从这里取孔心与转角） */
function st4(t) {
  const z = stairs(t, [...T4, ...NA5], [...ZM, 1.62, 2.55], .13), n = idx(t, T4) + 1, k = stairs(t, T4, T4.map((_, i) => i / 11).concat(1), .13), cr = .012 * inv(162.262, 164.3, t);
  const r = stairs(t, [...T4, ...NA5], [...RP, 122, 7.5], .085), at = [lerp(890, EYES[0], k), lerp(905, EYES[1], E.outQuad(k))], phi = stairs(t, [...T4, ...NA5], [...T4, ...NA5].map((_, i) => i * .085).concat(1.19), .10);
  return { z: z * (1 + cr), n, k, r, at, phi, ring: stairs(t, [...T4, ...NA5], [...T4, ...NA5].map((_, i) => i * TAU / 72).concat(14 * TAU / 72), .1) };
}
function L45(g, t) {
  const q = st4(t), a5 = tw(t, NA5[0], NA5[0] + .05), b5 = tw(t, NA5[1], NA5[1] + .06), hitT = [...T4, ...NA5], hk = kicks(t, hitT, .2, 2), swell = Math.pow(inv(BOOM - .055, BOOM, t), 1.6);
  const td = topdown(g, { at: q.at, zoom: q.z, rot: -.03 + .03 * q.k, art: 'R01', tone: 'cold', survey: lerp(1, .5, q.k), lit: lerp(1.05, 1.10, q.k) * (1 + .16 * hk), pool: { x: lerp(890, 884, q.k), y: lerp(800, 610, q.k), r: lerp(1500, 420, E.outQuad(q.k)), k: 1.1, soft: 1 }, fig: { sat: lerp(.8, .35, q.k), keep: lerp(1, .35, q.k), con: 1.1 }, bloom: .15 });
  // 孔心的顶光只薄薄落在脸上
  g.gen('uniform vec4 uA; void main(){float r=length((P-uA.xy)/vec2(1.,1.14)); float a=1.-S(uA.z*.50,uA.z*1.12,r); o=vec4(0.,0.,0.,(1.-a)*uA.w);}', { uA: [960, 550, q.r, .80 * q.k] }, 'over', 'l4.fall');
  const R = q.r, press = R / IS;
  // 砸在孔下半的字：下一声一来，就向下方外侧左右错开甩没到叶片后面
  const chin = td.pt([894, 766], .2)[1];
  g.ink(c => { for (let i = 0; i < 11; i++) { const dt = t - T4[i], nx = T4[i + 1] ?? 1e9, out = t - nx, last = i === 10; if (dt < -.07 || out > .2 || last) continue; const sz = GS[i], sd = i % 2 ? 1 : -1; let y = Math.max(chin + sz * .56, 540 + Math.min(R * .60, 330)), x = 960 + GX[i], rot = 0, sc = 1, al = 1; if (out > 0) { const u = E.inQuad(clamp(out / .17)); x += sd * 620 * u; y += 470 * u; rot = sd * .55 * u; sc = 1 + .25 * u; al = 1 - .5 * u; }
    lyric(c, t, { chars: [Y4.chars[i]], times: [T4[i]], cells: [{ c: Y4.chars[i], i: 0, k: 1, x, y, w: sz * .94, h: sz }], size: sz, sx: .94, color: '#f4f8fa', boxLw: 2, pop: .75, life: .30, flash: .034, a: al * (1 - a5), per: () => ({ rot, s: sc }) }); } }, { gain: 1.0 });
  // 孔内的白：两声 na 一次比一次刺目
  if (t >= NA5[0]) { const w1 = .50 * a5 + .34 * kick(t, NA5[0], .10), wh = Math.min(1, w1 + b5 + swell); g.gen('uniform vec4 uA; void main(){float r=length(P-vec2(960.,540.)); float c=exp(-pow(r/(uA.x*.62+3.),2.)); float a=sat(uA.y*(.55+.9*c)+uA.z); o=vec4(vec3(1.7,1.78,1.8)*a,a);}', { uA: [R, wh, b5, 0] }, 'over', 'l5.white'); }
  // 光阑
  if (b5 < 1) iris(g, { r: press, phi: q.phi, ring: q.ring, s: IS, cx: 960, cy: 540, light: lerp(.22, .10, q.k) + .5 * hk * q.k + 1.1 * a5 * (1 - b5), tint: t > T4[10] && t < NA5[0] ? '#ffd9d4' : '#e8f6fa', dim: lerp(1.05, .20, Math.pow(q.k, .8)) * (1 + .5 * hk) * (1 - b5) });
  if (b5 > 0) g.fill('#000', b5);
  // 「よ」：最大、转猩红，压在余孔下沿——上半截还在孔里，过了刃口的下半截被叶片咬住，错开一线、沉暗
  if (t > T4[10] - .07 && a5 < 1) g.ink(c => { const dt = t - T4[10], y = 540 + R + 4, hole = () => { c.beginPath(); for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU, r = apEdge(press, a, q.phi) * IS; c.lineTo(960 + Math.cos(a) * r, 540 + Math.sin(a) * r); } c.closePath(); }, yo = (dx, dy, col) => lyric(c, t, { chars: ['よ'], times: [T4[10]], cells: [{ c: 'よ', i: 0, k: 1, x: 960 + dx, y: y + dy, w: 330, h: 350 }], size: 350, sx: .94, color: col, boxColor: '#ff2a3c', boxLw: 2.4, pop: .75, life: .3, flash: .034, a: 1 - a5 }); const b = E.outExpo(inv(.03, .14, dt));
    c.save(); hole(); c.clip(); yo(0, 0, C.red); c.restore(); c.save(); hole(); c.rect(0, 0, 1920, 1080); c.clip('evenodd'); yo(9 * b, 7 * b, `rgb(${lerp(227, 150, b) | 0},${lerp(18, 12, b) | 0},${lerp(42, 26, b) | 0})`); c.restore();
    if (b > 0) { c.save(); c.beginPath(); c.rect(770, 700, 380, 360); c.clip(); c.globalAlpha = (1 - a5) * (.35 + .65 * Math.exp(-dt * 5)); c.strokeStyle = '#ffd9d0'; c.lineWidth = 2.2; hole(); c.stroke(); c.restore(); } });
  // 刃口咬字、合片摩擦的火花
  const B = []; const bite = (t0, n, sp0, seed, k = 1) => { for (let i = 0; i < n; i++) { const a = Math.PI / 2 + (h2(i, seed) - .5) * sp0, rr_ = apEdge(press, a, q.phi) * IS; B.push({ t0: t0 + h2(i, seed + 3) * .02, n: 11, x: 960 + Math.cos(a) * rr_, y: 540 + Math.sin(a) * rr_, ang: a + Math.PI + (h2(i, seed + 5) - .5) * 1.5, spread: 1.7, v: [160, 1100 * k], life: [.12, .42], g: 1500, drag: 3.2, seed: seed + i * 1.3, w: 1.7 }); } };
  if (t >= T4[10]) { bite(T4[10], 9, 1.0, 41); for (let j = 1; j < 7; j++) bite(T4[10] + j * .085, 2, .9, 60 + j, .7); }
  if (t >= NA5[0]) bite(NA5[0], 16, TAU, 81, 1.2); if (B.length && b5 < 1) g.ink(c => sparks(c, t, B), { blend: 'add', gain: 2.6, a: 1 - b5 });
  // 针孔：两眼之间最后一点白，末瞬一胀
  if (t >= NA5[1]) { const R2 = R + 30 * swell, k = b5 * (1 + 1.6 * swell + .8 * kick(t, NA5[1], .14)); g.gen('uniform vec4 uA; void main(){vec2 d=P-vec2(960.,540.); float r=length(d); float c=S(uA.x+1.2,uA.x-1.2,r)*3.; float h=exp(-r/(uA.x*2.2))*.75+exp(-r/(70.+uA.z*240.))*.17+exp(-r/(260.+uA.z*500.))*.035; float st=exp(-abs(d.y)/1.3)*exp(-abs(d.x)/(90.+uA.z*620.))*.7+exp(-abs(d.x)/1.2)*exp(-abs(d.y)/(28.+uA.z*120.))*.35; o=vec4(vec3(1.,.99,.985)*(c+(h+st)*uA.y)*step(.01,uA.y),0.);}', { uA: [R2, k, swell, 0] }, 'add', 'l5.pin'); }
  quake(g, hitT.map((a, i) => [a, i > 10 ? 13 : 4.5 + i * .55, .16]), 11);
  g.post.vig = lerp(.22, .34, q.k) * (1 - b5); g.post.bloom = .5; g.post.grain = .045 * (1 - .6 * b5);
}

// ============ L6 首爆：光阑从针孔处炸开，炽白的核托着失重的她，nanana 是迸出来的火花 ============
const SEAM = -.665, DU = [Math.cos(SEAM), Math.sin(SEAM)], DN = [-DU[1], DU[0]]; // 左下→右上的同一条斜线（L6 亮轨、L7 焊缝）；DN 指右下
const CORE6 = [960, 520], NA6 = [164.662, 164.962, 165.112, 165.262, 165.562, 165.712, 165.862, 166.162, 166.312], LAST6 = 166.462, WHIP6 = 166.66, OFF6 = 300, HV6 = [164.662, 165.262, 165.862, LAST6];
/** 一把火花字：每粒是带细方框的「na」，迸出、拖尾、缩小、由白热冷成猩红 */
const CHIP = NA6.flatMap((t0, k) => { const n = k ? 9 : 17, a0 = h1(k * 7.3) * TAU; return Array.from({ length: n }, (_, i) => { const h = q => h2(k * 13.1 + i * 1.9, q * 5.3 + 1), hv = HV6.includes(t0); return { t0: t0 + h(1) * .035, a: a0 + (i + (h(2) - .5) * .7) / n * TAU, v: (hv ? 1.16 : .92) * lerp(1500, 3900, h(3) ** 1.3), D: lerp(3.0, 4.6, h(4)), g: lerp(60, 420, h(5)), s: lerp(46, 128, h(6) ** 1.7), life: lerp(.62, 1.25, h(7)), rot: (h(8) - .5) * 1.1, spin: (h(9) - .5) * 2.2, front: h(10) > .46, seed: k * 31 + i }; }); });
const HEAT6 = ['#fffaf5', '#ffc9c0', '#ff5a5e', '#d5122a']; // 四个温度、大小两档，各烤一张「na」方框字；飞行时只贴图
const na6 = (g, i, E0) => g.still(`la:na:${i}:${E0}`, Math.ceil(E0 * 1.44) + 12, Math.ceil(E0 * .9) + 12, (c, w, h) => { c.translate(w / 2, h / 2 + E0 * .01); c.fillStyle = c.strokeStyle = HEAT6[i]; c.font = `900 ${E0}px ${SERIF}`; c.textAlign = 'center'; c.fillText('na', 0, E0 * .23); c.lineWidth = E0 > 99 ? 4.4 : 2.7; c.globalAlpha = .88; c.strokeRect(-E0 * .72, -E0 * .46, E0 * 1.44, E0 * .90); }, false).image;
function stamp(c, im, hot, sz) { const E0 = sz > 74 ? 200 : 64, b = im[E0][hot], k = sz / E0; c.scale(k, k); c.drawImage(b, -b.width / 2, -b.height / 2 - E0 * .01); }
function chips(c, t, list, R, im, face) {
  c.imageSmoothingQuality = 'high'; for (const q of list) {
    const d = t - q.t0; if (d < 0 || d > q.life) continue; const k = d / q.life, ca = Math.cos(q.a), sa = Math.sin(q.a), pos = u => { const r = R * .55 + q.v * (1 - Math.exp(-q.D * u)) / q.D; return [CORE6[0] + ca * r, CORE6[1] + sa * r * .92 + q.g * u * u]; }, [x, y] = pos(d), [x1, y1] = pos(Math.max(0, d - .055 * (1 - .4 * k))), [x2, y2] = pos(Math.max(0, d - .15 * (1 - .4 * k))), sp = Math.hypot(x - x1, y - y1), an = Math.atan2(y - y1, x - x1), sz = q.s * (1 - .72 * Math.pow(k, .75)), heat = 1 - k;
    const hot = heat > .78 ? 0 : heat > .56 ? 1 : heat > .34 ? 2 : 3, fd = face ? clamp((Math.hypot(x - face[0], y - face[1]) - 118 - sz * .5) / 60) : 1, al = (k > .8 ? (1 - k) / .2 : 1) * fd; if (al <= 0 || q.front && Math.hypot(x - CORE6[0], y - CORE6[1]) < R * .95) continue;
    // 尾迹：收锋的细长光。刚出膛时整粒就是一道白热的光锋，字随后从锋尖里冷出来
    const wd = inv(.045, .105, d), back = sz * .78 * wd, nx = -Math.sin(an), ny = Math.cos(an), w = sz * (.15 - .05 * (1 - wd)), bx = x - Math.cos(an) * back, by = y - Math.sin(an) * back, tip = sz * .9 * (1 - wd), shp = (m, u) => { c.beginPath(); c.moveTo(lerp(x2, x1, u) - Math.cos(an) * back, lerp(y2, y1, u) - Math.sin(an) * back); c.lineTo(bx + nx * w * m, by + ny * w * m); c.lineTo(bx + Math.cos(an) * tip, by + Math.sin(an) * tip); c.lineTo(bx - nx * w * m, by - ny * w * m); c.fill(); };
    c.globalAlpha = al * .8; c.fillStyle = heat > .6 ? '#ff5a5e' : '#c4102a'; shp(1, 0); c.globalAlpha = al; c.fillStyle = heat > .5 ? '#fff3ee' : '#ff5a5e'; shp(.45, .45); if (wd <= 0) continue;
    // 字：速度快时顺着飞行方向拉长
    const st = clamp(sp / (sz * 1.4), 0, 1.6); c.save(); c.translate(x, y); c.rotate(an); c.scale(1 + st * .9, 1 / (1 + st * .45)); c.rotate(-an + q.rot * .5 + q.spin * d); c.globalAlpha = al * clamp(wd * 2.6); stamp(c, im, hot, sz); c.restore();
  } c.globalAlpha = 1;
}
/** L6 整体镜头：末粒火花斜飞后，先朝线外让一步，再沿线向右上甩 */
const cam6 = t => { const w = 2700 * Math.pow(inv(WHIP6, 166.878, t), 3.2), o = OFF6 * tw(t, LAST6 + .04, WHIP6 + .11, E.ioCubic); return { w, o, x: -DU[0] * w + DN[0] * o, y: -DU[1] * w + DN[1] * o }; };
function L6(g, t, s) {
  const lt = t - BOOM, hits = [...NA6, LAST6], hv = kicks(t, HV6, .30, 2), lk = kicks(t, hits, .22, 2), cm = cam6(t), z = 1 + .018 * lt + .02 * hv;
  const R = lerp(1850, 214, E.outQuart(inv(.10, .56, lt))) * (1 + .15 * hv + .06 * lk) * (1 + .02 * Math.sin(t * 9)), inten = 1 + .35 * hv;
  g.fill('#000'); g.save(); g.translate(cm.x, cm.y); g.translate(...CORE6); g.scale(z); g.translate(-CORE6[0], -CORE6[1]); const cc = [CORE6[0] + cm.x, CORE6[1] + cm.y];
  // 光核：炽白的芯，外沿一圈猩红溢晕，四周死黑
  g.gen(`uniform vec4 uA,uB; void main(){ vec2 d=P-uA.xy; float r=length(d); vec2 e=d/max(r,1.); float R=uA.z; float n=vn(e*2.6+vec2(uT*.7,3.))*.5+vn(e*7.+vec2(1.,uT*1.6))*.3+vn(e*19.+uT*2.1)*.2; float rr=r/(R*(.93+.13*n)); float c=S(1.06,.80,rr); float x=max(r-R*.95,0.)/R; vec3 col=vec3(1.,.985,.97)*c*2.5; col+=vec3(1.,.50,.46)*exp(-x*9.)*(1.-c)*1.15; col+=vec3(1.,.07,.12)*exp(-x*3.1)*(1.-c*.8)*(.72+.45*n); col+=vec3(.75,.03,.07)*exp(-x*1.05)*.115; float st=pow(vn(e*26.+vec2(uT*.25,5.)),7.)*3.4+pow(vn(e*61.+vec2(2.,uT*.4)),9.)*3.; col+=mix(vec3(1.,.62,.58),vec3(1.,.08,.13),sat(x*.9))*st*exp(-x*1.25)*S(-.02,.16,x)*.62; o=vec4(col*uB.x*S(3.9,2.2,x+uB.y),1.); }`, { uA: [cc[0], cc[1], R * z, 0], uB: [inten, 0, 0, 0] }, 'none', 'l6.core');
  const im = { 200: HEAT6.map((_, i) => na6(g, i, 200)), 64: HEAT6.map((_, i) => na6(g, i, 64)) }; g.ink(c => chips(c, t, CHIP.filter(q => !q.front), R, im), { blend: 'add', gain: 2.1 });
  // 她：悬在核前，压暗逆光；轮廓被身后的光勾亮，发里的猩红被照透
  const ms = .665 + .012 * s.u, rot = -.035 + .075 * s.u, my = 548 + 20 - 52 * E.sine(s.u), cr = Math.cos(rot), sr = Math.sin(rot);
  g.art('M05', { x: 962, y: my, pin: [880, 768], s: ms, rot, sharp: .35, a: tw(t, BOOM + .03, BOOM + .15), u: { uC: [cc[0], cc[1], R * z, inten], uQr: [cr, sr, ms * z, 0] }, fx: `vec2 dl=uC.xy-scr; float ds=length(dl); vec2 ld=dl/max(ds,1.); vec2 ad=vec2(uQr.x*ld.x+uQr.y*ld.y,-uQr.y*ld.x+uQr.x*ld.y)/uQr.z; float rm=0.; for(int i=1;i<=6;i++)rm+=1.-aAt(uv+ad*float(i)*1.45/uSz,float(i)*.34); rm/=6.; float wr=1.-textureLod(tMap,uv,5.2).a; float w2=1.-textureLod(tMap,uv,3.4).a; float x=max(ds-uC.z*.8,0.)/uC.z; float fall=exp(-x*.72)*uC.w;
    vec3 gr=vec3(l)*vec3(.62,.80,.92); vec3 b=gr*(.105+.15*fall); vec3 hr=vec3(1.5,.13,.10)*pow(l,.8)*(.62+1.25*fall); b=mix(b,hr,red); vec3 rc=mix(vec3(1.,.20,.20),vec3(1.,.95,.93),S(.34,.92,fall)); b+=rc*(pow(rm,1.7)*2.1*(.20+1.1*fall)+pow(w2,2.6)*.42*fall); b+=vec3(1.,.86,.82)*pow(wr,1.6)*S(uC.z*1.35,uC.z*.35,ds)*1.5; float fc=length((px-vec2(1180.,250.))/vec2(150.,130.)); b+=gr*S(1.2,.2,fc)*.50; c=b;` });
  const hx = 300 * ms, hy = -518 * ms, face = [962 + hx * cr - hy * sr, my + hx * sr + hy * cr]; g.ink(c => chips(c, t, CHIP.filter(q => q.front), R, im, face), { blend: 'add', gain: 2.2 });
  g.restore();
  // 炸飞的光阑：叶片、外环与碎片，一圈白红冲击波
  if (lt < .62) {
    const b = .03 + 1.25 * E.outQuad(inv(.012, .50, lt)); iris(g, { r: 4, phi: 1.19, ring: 14 * TAU / 72 + lt * 1.5, s: IS, cx: 960, cy: 540, burst: b, light: 1.7 * (1 - lt / .62), tint: '#ffe3dc', dim: .42, a: 1 - inv(.22, .36, lt) });
    g.ink(c => { c.translate(960, 540); for (let i = 0; i < 46; i++) { const h = q => h2(i * 2.3, q * 3.7 + 9), a = h(1) * TAU, d = 120 + lerp(900, 3600, h(2)) * (1 - Math.exp(-lt * 4.2)) / 1.6, sz = lerp(8, 46, h(3) ** 2) * (1 + lt * 1.6); c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(h(4) * 9 + lt * (h(5) - .5) * 26); c.globalAlpha = 1 - inv(.35, .62, lt); c.fillStyle = '#0a0c0e'; c.beginPath(); c.moveTo(-sz, -sz * .2 * h(6)); c.lineTo(sz * .7, -sz * .34); c.lineTo(sz, sz * .22); c.lineTo(-sz * .4, sz * .42); c.closePath(); c.fill(); c.strokeStyle = h(7) > .5 ? '#ffffff' : '#ff4a52'; c.lineWidth = 2; c.stroke(); c.restore(); } });
    const wr = 90 + 3300 * (1 - Math.exp(-lt * 3.4)) / 1.55, wk = Math.pow(1 - lt / .62, 1.4); g.gen('uniform vec4 uA; void main(){float r=length(P-vec2(960.,540.)); float x=(r-uA.x)/uA.y; float w=exp(-x*x*3.)*step(0.,-x)+exp(-pow(x*3.4,2.))*step(0.,x); o=vec4((vec3(1.,.96,.94)*exp(-pow((r-uA.x)/9.,2.))*1.5+vec3(1.,.10,.15)*w*.75)*uA.z,0.);}', { uA: [wr, 130, wk, 0] }, 'add', 'l6.wave');
  }
  // 末粒火花字：左下→右上斜飞，亮轨定住
  const dl = t - LAST6; if (dl >= 0) { const P0 = [cc[0], cc[1]], hd = dl > .24 ? 6000 : -120 + 2350 * E.outQuad(clamp(dl / .24)), tail = -120 - 5200 * E.inQuad(clamp((dl - .10) / .16)); seamLine(g, { p: P0, ang: SEAM, s0: tail, s1: hd, k: (.85 + .5 * kick(t, LAST6, .2)) * tw(t, LAST6, LAST6 + .03), w: 4.6 });
    if (hd < 1500) g.ink(c => { const x = P0[0] + DU[0] * hd, y = P0[1] + DU[1] * hd, sz = 124; c.translate(x, y); c.rotate(SEAM); c.scale(1.35, .92); stamp(c, im, 0, sz); }, { blend: 'add', gain: 2.6 });
    const B = feed(t, { ta: LAST6, tb: LAST6 + .24, at: q => { const u = -120 + 2350 * E.outQuad(clamp((q - LAST6) / .24)); return [P0[0] + DU[0] * u, P0[1] + DU[1] * u]; }, every: 1 / 70, n: 5, ang: SEAM + Math.PI, spread: .9, v: [120, 900], life: [.12, .42], g: 1300, seed: 700, w: 1.7 }); if (B.length) g.ink(c => steel(c, t, B), { blend: 'add', gain: 2.4 }); }
  // 每一声都带细火花
  const S6 = [{ t0: BOOM, n: 150, x: 960, y: 530, r0: 60, v: [500, 4600], life: [.2, .75], g: 700, drag: 3.4, seed: 5, w: 2.6 }, ...hits.slice(1).map((a, i) => ({ t0: a, n: HV6.includes(a) ? 34 : 18, x: cc[0], y: cc[1], r0: 150, v: [300, 2500], life: [.16, .55], g: 600, drag: 3.2, seed: 20 + i, w: 1.9 }))].filter(b => t >= b.t0 && t < b.t0 + .8);
  if (S6.length) g.ink(c => sparks(c, t, S6, { mid: '#ff8f7a' }), { blend: 'add', gain: 2.5 });
  const wh = lt < .018 ? 1 : Math.pow(clamp(1 - (lt - .018) / .046), 1.4); if (wh > 0) g.fill([1.6, 1.6, 1.6], wh);
  const bl = clamp(cm.w / 2700) * 560; g.post.bx = DU[0] * bl; g.post.by = DU[1] * bl; g.post.bloom = .5; g.post.thr = 1.0; g.post.vig = 0; g.post.grain = .03; g.post.exp = 1 + .10 * hv + 2.4 * Math.exp(-lt * 17); quake(g, [[BOOM, 34, .42], [BOOM + .15, 22, .34], ...HV6.slice(1).map(a => [a, 10, .24]), ...NA6.filter(a => !HV6.includes(a)).map(a => [a, 4, .16])], 6); g.flash(HV6[1], .10, .08, '#fff1ee'); g.flash(HV6[2], .10, .08, '#fff1ee');
}

// ============ L7 白热焊缝：从下颌一档档推到右眼眼角，烧过的线稿熔成上色 ============
const E7 = [1150, 352], P7 = [925, 382], S7 = 1.02, HIT7 = [167.062, 167.662, 168.262, 168.862], D7 = [315, 190, 100, 42, 0], A7 = [-610, -420, -240, -105, 0]; // 焊缝离终点的法向距离、焊点沿线位置；一档比一档短
const T7 = Y6.times, G7 = [['未', 1, 214], ['完', 2, 464], ['成', 3, 716]], GY7 = 250, GZ7 = 280, GX7 = .90, CR7 = 160;
/** 「成」轮廓上的取样点（画面像素），火花沿它往外溅 */
let rimPts; const outline = () => rimPts ||= (() => { const D = glyphData(), G = D.g['成'], u = 1 / D.upm, a = []; let x = 0, y = 0; for (const p of G.p) { const v = p.slice(1); if (v.length >= 2) { const nx = v[v.length - 2], ny = v[v.length - 1]; if (p[0] !== 'M') for (let k = 1; k <= 3; k++) a.push([lerp(x, nx, k / 3), lerp(y, ny, k / 3)]); x = nx; y = ny; } } return a.map(([X, Y]) => [G7[2][2] + (X * u - G.w * u / 2) * GZ7 * GX7, GY7 - (Y * u - .38) * GZ7]); })();
const hotTex = (g, ch, mode) => g.still(`la:g7:${ch}:${mode}`, 512, 512, c => { c.translate(256, 256); c.fillStyle = c.strokeStyle = '#fff'; glyph(c, ch, 440, { weight: 900, sx: GX7, mode, lw: 6 }); });
function L7(g, t, s) {
  const lt = t - s.t0, d = stairs(t, HIT7, D7, .10), k7 = idx(t, HIT7), aw = stairs(t, HIT7, A7, .13) + (k7 < 3 ? 46 * (t - (k7 < 0 ? s.t0 : HIT7[k7] + .13)) * (t > (k7 < 0 ? 0 : HIT7[k7] + .13) ? 1 : 0) : 0), hk = kicks(t, HIT7, .30, 2), z = 1 + .035 * s.u + .012 * hk + .03 * E.inQuad(inv(168.9, s.t1, t)), whip = 330 * Math.exp(-lt * 15);
  const off = [DU[0] * whip, DU[1] * whip], P0 = [E7[0], E7[1]], ln = { p: P0, ang: SEAM }, pS = [E7[0] + DN[0] * d * z, E7[1] + DN[1] * d * z], wp = [pS[0] + DU[0] * aw * z, pS[1] + DU[1] * aw * z], cl = (n, dd) => ({ n, d: n[0] * E7[0] + n[1] * E7[1] + dd, f: 1.6 }), NU = [-DN[0], -DN[1]];
  // 左上：黑细格上的冷白线稿
  g.gen('uniform vec4 uA; void main(){ vec2 p=(P-uA.xy)/uA.z; vec2 a=abs(fract(p/30.+.5)-.5)*30.; vec2 b=abs(fract(p/150.+.5)-.5)*150.; float m=S(1.1,.2,min(a.x,a.y)); float M=S(1.3,.3,min(b.x,b.y)); float r=length((P-vec2(640.,420.))/vec2(1250.,860.)); vec3 c=vec3(.018,.023,.028)+vec3(.040,.052,.060)*exp(-r*r*2.2); c+=vec3(.30,.38,.42)*(m*.16+M*.20)*exp(-r*r*1.1); o=vec4(c,1.); }', { uA: [E7[0] + off[0], E7[1] + off[1], z, 0] }, 'none', 'l7.grid');
  const pose = { x: E7[0] + off[0], y: E7[1] + off[1], pin: P7, s: S7 * z };
  const cir = tw(t, T7[3] - .06, T7[3] + .16, E.outCubic);
  g.art('G07', { ...pose, fill: '#e9f3f6', a: .92, sharp: 0, u: { uW: [wp[0], wp[1], 1 + .5 * hk, tw(t, 167.6, 168.6)], uC: [G7[2][2], GY7 + 2, CR7, cir], uE: [E7[0], E7[1], DN[0], DN[1]] }, fx: 'float dw=length(scr-uW.xy); c=mix(vec3(.80,.88,.92),vec3(1.15,1.13,1.12),exp(-dw/360.)*uW.z); a*=.74+.26*S(1100.,300.,dw); a*=1.-.86*uC.w*S(uC.z+1.5,uC.z-1.5,length(scr-uC.xy)); vec2 e=scr-uE.xy; float v=dot(e,uE.zw), q=dot(e,vec2(uE.w,-uE.z)); a*=1.-.62*uW.w*S(-124.,-104.,v)*S(-22.,-42.,v)*S(-190.,-260.,q);' });
  g.ink(c => { c.strokeStyle = '#8f9ba2'; c.lineWidth = 1; const x1 = 40 + 900 * tw(t, s.t0, s.t0 + .35, E.outExpo); for (const y of [GY7 - 152, GY7 + 136]) { c.globalAlpha = .55; ui.ln(c, 40, y, x1, y, 1, '#8f9ba2'); } c.globalAlpha = .38; for (let i = 0; i < 31; i++) { const x = 40 + i * 30; if (x < x1) ui.ln(c, x, GY7 + 136, x, GY7 + 136 + (i % 5 ? 6 : 13), 1, '#8f9ba2'); } c.globalAlpha = .22; ui.ln(c, 40, GY7 + 4, x1, GY7 + 4, 1, '#8f9ba2'); });
  // 右下：焊过的一侧，暗底上色
  const side = cl(DN, d * z);
  g.gen('uniform vec4 uA,uB; void main(){ float v=dot(P-uA.xy,uA.zw); float a=S(uB.x-.8,uB.x+.8,v); if(a<=0.)discard; float w=length(P-uB.yz); vec3 c=vec3(.026,.030,.034)*(.75+.5*fbm(P*.004)); c+=vec3(.36,.030,.045)*exp(-(v-uB.x)/120.)*.38; c+=vec3(.50,.20,.19)*exp(-w/250.)*uB.w*.40; o=vec4(c,1.)*a; }', { uA: [E7[0], E7[1], DN[0], DN[1]], uB: [d * z, wp[0], wp[1], .8 + .7 * hk] }, 'over', 'l7.dark');
  g.art('M11', { ...pose, clip: side, exp: .84, con: 1.14, sat: .80, keep: 1, sharp: .35, shadow: { x: 18, y: 26, b: 40, a: 0 }, u: { uW: [wp[0], wp[1], .8 + .8 * hk, d * z], uE: [E7[0], E7[1], DN[0], DN[1]] }, fx: 'float dw=length(scr-uW.xy); float v=dot(scr-uE.xy,uE.zw)-uW.w; c*=mix(vec3(.70,.78,.84),vec3(1.05),S(520.,60.,dw)); c+=l*vec3(1.,.90,.88)*exp(-dw/170.)*uW.z*.62+l*vec3(1.,.16,.20)*exp(-dw/420.)*uW.z*.26; c+=l*vec3(1.,.10,.14)*exp(-v/70.)*.35;' });
  // 刚焊过的条带：先烧白，再冷成余烬；线稿的线烧得最久
  for (let i = 0; i < 4; i++) { const age = t - HIT7[i]; if (age < 0) continue; strip(g, { ...ln, d0: Math.max(D7[i + 1], d) * z, d1: D7[i] * z, age, k: 1 }); if (age < 1.5) { const h = Math.exp(-age * 2.0); g.art('G07', { ...pose, blend: 'add', clip: cl(DN, Math.max(D7[i + 1], d) * z), clip2: cl(NU, -D7[i] * z), fill: '#fff', sharp: 0, u: { uH: h }, fx: 'c=mix(vec3(.9,.03,.06),vec3(1.9,1.7,1.6),S(.35,.95,uH))*uH; a*=1.;' }); } }
  // 焊道、焊缝、焊点
  const lnS = { p: pS, ang: SEAM }; bead(g, { ...lnS, w: 27, pt: aw * z, cool: 250, k: 1 }); seamLine(g, { ...lnS, k: .86 + .5 * hk, w: lerp(4.6, 3.1, tw(t, s.t0, s.t0 + .25)) });
  const fl7 = 1.5 * Math.exp(-lt * 17) + .5 * hk * (k7 === 3 ? 1.5 : 1); if (fl7 > .01) g.gen('uniform vec4 uA,uB; void main(){ vec2 q=P-uA.xy; float v=abs(dot(q,vec2(-uA.w,uA.z))); float w=length(P-uB.yz); o=vec4((vec3(1.,.90,.88)*exp(-v/150.)*.34+vec3(1.,.30,.32)*exp(-v/420.)*.12)*uB.x*(.35+.65*exp(-w/700.)),0.); }', { uA: [pS[0], pS[1], DU[0], DU[1]], uB: [fl7, wp[0], wp[1], 0] }, 'add', 'l7.flare');
  const star = k7 < 3 ? .75 + .5 * hk : 1.35 + .5 * hk; arcPoint(g, { x: wp[0], y: wp[1], k: .9 + .5 * hk, star, seed: 7, r: 8 });
  // 宣言：未、完 是烙上去的；成 只剩一圈白热的空心
  const rh = kicks(t, HIT7, .55, 1.6); for (const [ch, i, x] of G7) { const dt = t - T7[i]; if (dt < -.07) continue; const sc = 1 + .9 * (1 - E.outExpo(clamp(dt / .12))), hollow = ch === '成', h = clamp(1.02 * Math.exp(-dt * 3.4) + .33 + (hollow ? .42 : .30 * rh)); if (dt < 0) continue;
    const tx = hotTex(g, ch, hollow ? 'stroke' : 'fill'), o = { x, y: GY7 + 4, w: 512 * GZ7 / 440 * sc, h: 512 * GZ7 / 440 * sc };
    if (hollow) g.ink(c => { const k = tw(t, T7[3], T7[3] + .35, E.outExpo); c.globalAlpha = .8 * k; c.strokeStyle = '#cfe0e6'; c.lineWidth = 1.4; c.beginPath(); c.arc(x, GY7 + 2, CR7, -1.2, -1.2 + TAU * k); c.stroke(); c.globalAlpha = .4 * k; ui.ticks(c, x, GY7 + 2, CR7, { n: 72, major: 6, s: 5, l: 12, w: 1, inn: false, col: '#cfe0e6' }); ui.ln(c, x - CR7 - 26, GY7 + 2, x + CR7 + 26, GY7 + 2, 1, '#8f9ba2'); ui.ln(c, x, GY7 - CR7 - 26, x, GY7 + CR7 + 30, 1, '#8f9ba2'); });
    const u = { uH: [h, dt < .034 ? 1 : 0, 0, 0] }; g.tex(tx, { ...o, u, fx: `float hh=uH.x+(vn(scr*.020)-.5)*.16+(vn(scr*vec2(.09,.012))-.5)*.10; vec3 q=mix(vec3(.62,.035,.06),vec3(1.10,.09,.14),S(.25,.45,hh)); q=mix(q,vec3(1.5,.72,.66),S(.50,.74,hh)); q=mix(q,vec3(2.1,2.05,2.),S(.70,.98,hh)); c=q*a;` }); g.tex(tx, { ...o, blend: 'add', blur: [hollow ? 20 : 34, 0], mul: '#ff2a3c', gain: .30 + .8 * Math.max(0, h - .4) });
    if (dt < .34) g.ink(c => { c.strokeStyle = '#fff3ee'; c.globalAlpha = 1 - (dt / .34) ** 2; frame(c, x, GY7 + 2, GZ7 * .96, GZ7 * .98, E.outCubic(clamp(dt / .34)), 2.4); }); }
  // 引号：前实后空
  g.ink(c => { for (const [i, ch, x, hol] of [[0, '“', 58, 0], [4, '”', 902, 1]]) { const dt = t - T7[i]; if (dt < 0) continue; const h = Math.exp(-dt * 3.5); c.save(); c.translate(x, GY7 + 4); c.globalAlpha = 1; c.fillStyle = c.strokeStyle = h > .5 ? '#fff3ee' : hol ? '#ff8a90' : '#e3122a'; glyph(c, ch, 214, { weight: 900, sx: .8, mode: hol ? 'stroke' : 'fill', lw: 3 }); c.restore(); } }, { gain: 1.25 });
  // 后半句：顺着最终焊缝，写在线稿一侧
  g.ink(c => { const n = 11, cells = Array.from({ length: n }, (_, j) => { const q = -1052 + j * 73.5, v = -74; return { c: Y6.chars[5 + j], i: j, k: 1, x: E7[0] + (DU[0] * q + DN[0] * v) * z, y: E7[1] + (DU[1] * q + DN[1] * v) * z, w: 72, h: 72 }; }); lyric(c, t, { chars: Y6.chars.slice(5), times: T7.slice(5), cells, size: 74, weight: 900, sx: .94, color: '#f4f8fa', per: () => ({ rot: SEAM }) }); });
  // 火花：焊点一直在喷；重鼓一记一大把；字脚与「成」的轮廓
  const at = q => { const kk = idx(q, HIT7), dd = stairs(q, HIT7, D7, .10), aa = stairs(q, HIT7, A7, .13); return [E7[0] + DN[0] * dd + DU[0] * aa, E7[1] + DN[1] * dd + DU[1] * aa]; };
  const B = feed(t, { ta: s.t0 - .5, tb: s.t1, at, every: 1 / 50, n: 6, ang: SEAM + Math.PI * .92, spread: 1.05, v: [160, 1500], life: [.25, .95], g: 1800, drag: 1.35, seed: 300, w: 1.5 });
  HIT7.forEach((a, i) => { const p = at(a + .1); B.push({ t0: a, n: 58, x: p[0], y: p[1], ang: SEAM + Math.PI * .8, spread: 2.0, v: [260, 2300], life: [.3, 1.05], g: 1700, drag: 1.5, seed: 900 + i * 7, w: 2.2 }); for (const [, gi, x] of G7.slice(0, 2)) if (a > T7[gi]) B.push({ t0: a, n: 7, x: x + 20, y: GY7 + 112, ang: -Math.PI / 2, spread: 1.5, v: [160, 700], life: [.2, .6], g: 1500, seed: 950 + i * 3 + gi, w: 1.4 }); });
  for (const [, gi, x] of G7) for (const sd of [-1, 1]) B.push({ t0: T7[gi], n: 15, x: x + sd * 92, y: GY7 + 118, ang: -Math.PI / 2 + sd * .9, spread: 1.1, v: [240, 1200], life: [.2, .7], g: 1700, seed: 400 + gi * 9 + sd, w: 1.7 });
  const O = outline(); B.push(...feed(t, { ta: T7[3] + .05, tb: s.t1, at: q => O[Math.floor(h1(Math.round(q * 1000) * .37) * O.length) % O.length], every: 1 / 26, n: 2, ang: -Math.PI / 2, spread: 3.1, v: [60, 420], life: [.18, .55], g: 900, drag: 1.2, seed: 60, w: 1.15 }));
  g.ink(c => { c.translate(off[0], off[1]); steel(c, t, B); }, { blend: 'add', gain: 2.3 });
  const bl = 430 * Math.exp(-lt * 17); if (bl > 2) { g.post.bx = DU[0] * bl; g.post.by = DU[1] * bl; } 
  g.post.bloom = .5; g.post.thr = 1.0; g.post.vig = .20; quake(g, HIT7.map((a, i) => [a, 15 + i * 2, .26, Math.atan2(DN[1], DN[0])]), 9);
}

// ============ L8 / L9 走廊：灯箱「na」直冲 → 急刹 → NO 挥空、门缝透光（同一台相机） ============
const N8 = n => 169.312 + .15 * n, TZ = [171.30, 171.42, 171.60, 171.712], ZE = 5.4, V8 = 12.33, V8b = 17, LY8 = 2.80;
/** 机位 z：匀速直冲 → 末段再抢一口 → 0.11 s 刹死在 171.712 */
const z8 = t => { const [a, b, c, d] = TZ, br = V8b * (d - c) / 2; if (t >= d) return ZE; if (t >= c) return ZE + V8b * (d - t) ** 2 / (2 * (d - c)); if (t >= b) return ZE + br + V8b * (c - t); const zb = ZE + br + V8b * (c - b); if (t >= a) { const v = lerp(V8, V8b, (t - a) / (b - a)); return zb + (v + V8b) / 2 * (b - t); } return zb + (V8 + V8b) / 2 * (b - a) + V8 * (a - t); };
const LB8 = Array.from({ length: 16 }, (_, i) => { const n = i - 1, q = Math.floor(n / 4) * 3 + n % 4; return { n, z: n < 13 ? z8(N8(n)) - 3.7 : [8.0, 6.25][n - 13], on: n >= 0 && n % 4 < 3 ? N8(n) : 1e9, red: n >= 0 && q % 2 === 1 }; }); // 每两拍三盏亮、第四盏空暗；冷白与猩红轮换
const BX = { w: 2.06, h: .76, d: .22, y: 3.60 };
let kit8; const boxes8 = g => kit8 ||= (() => {
  const G = new THREE.Group(), { w, h, d, y } = BX, hs = [], bz = [], fc = [], cln = q => { const u = q.index ? q.toNonIndexed() : q; for (const a in u.attributes) if (!['position', 'normal', 'uv', 'aI'].includes(a)) u.deleteAttribute(a); return u; };
  LB8.forEach(({ z }, i) => {
    hs.push(cln(box(w + .12, h + .12, d, { tile: 1, bevel: .02, uo: [h2(i, 1), h2(i, 2)] }).translate(0, y, z - d / 2 - .012)), cln(box(.09, .24, .09, { tile: 1 }).translate(-.72, 4.08, z - .12)), cln(box(.09, .24, .09, { tile: 1 }).translate(.72, 4.08, z - .12)));
    for (const [x, yy, ww, hh] of [[0, y + h / 2 + .022, w + .09, .044], [0, y - h / 2 - .022, w + .09, .044], [-w / 2 - .022, y, .044, h], [w / 2 + .022, y, .044, h]]) bz.push(cln(box(ww, hh, .05, { tile: 1, bevel: .008, uo: [h2(i, x + 3), h2(i, yy)], swap: hh > ww }).translate(x, yy, z + .012)));
    const f = new THREE.PlaneGeometry(w, h).translate(0, y, z), a = new Float32Array(4).fill(i); f.setAttribute('aI', new THREE.BufferAttribute(a, 1)); fc.push(cln(f));
  });
  const cv = document.createElement('canvas'); cv.width = 1400; cv.height = 516; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 1400, 516); c.globalCompositeOperation = 'lighter'; for (const [ch, x] of [['n', 512], ['a', 878]]) { c.save(); c.translate(x, 214); c.fillStyle = '#f00'; glyph(c, ch, 590, { weight: 900, sx: 1.06 }); c.restore(); } c.strokeStyle = '#0f0'; frame(c, 697, 260, 800, 408, 0, 7); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.NoColorSpace; tx.anisotropy = 12;
  const U = { tNa: { value: tx }, uB: { value: LB8.map(() => new THREE.Vector4()) } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'attribute float aI; uniform vec4 uB[16]; varying vec2 vU; varying vec4 vB; void main(){vU=uv; vB=uB[int(aI+.5)]; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 vU; varying vec4 vB; uniform sampler2D tNa; void main(){ vec4 T=texture2D(tNa,vU,-.6); vec2 q=(vU-.5)*2.; float k=vB.x,f=vB.y; float tb=(exp(-pow((q.y-.42)/.17,2.))+exp(-pow((q.y+.42)/.17,2.)))*smoothstep(1.,.80,abs(q.x)); float ed=smoothstep(1.02,.80,abs(q.x))*smoothstep(1.06,.66,abs(q.y));
    vec3 hue=mix(vec3(1.30,1.43,1.48),vec3(.54,.0085,.027),vB.z); vec3 lit=hue*(.70+.46*tb)*(.52+.48*ed)*k; vec3 off=vec3(.036,.042,.046)*(1.+.35*q.y); vec3 c=mix(off,lit,min(k,1.))+vec3(1.,.985,.97)*f*(1.8+5.*tb); c=mix(c,vec3(.004,.005,.007),max(T.r,T.g*vB.w)); gl_FragColor=vec4(c,1.); }` });
  G.add(new THREE.Mesh(mergeGeometries(hs), std(g, 'steel', { color: 0x4a545b, rough: 1.1 })), new THREE.Mesh(mergeGeometries(bz), std(g, 'steel', { color: 0x9aa8b0 })), new THREE.Mesh(mergeGeometries(fc), mat));
  // 门缝：四条炽白细缝 + 缝壁受光
  const seam = new THREE.MeshBasicMaterial({ color: 0 }), W2 = DOOR.w / 2, H2 = DOOR.h, S = new THREE.Group(); for (const [x, yy, ww, hh] of [[-W2 + .005, H2 / 2, .022, H2 - .03], [W2 - .005, H2 / 2, .022, H2 - .03], [0, H2 - .012, DOOR.w - .02, .022], [0, .036, DOOR.w - .02, .020]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), seam); m.position.set(x, yy, .034); S.add(m); }
  const wall = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, uniforms: { uK: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vU; uniform float uK; void main(){float a=exp(-vU.x*2.6)*smoothstep(0.,.02,vU.y)*smoothstep(1.,.98,vU.y);gl_FragColor=vec4(vec3(.90,.98,1.)*a*uK,0.);}' });
  for (const x of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.2, H2 - .03), wall); m.rotation.y = -Math.PI / 2; m.position.set(x * (W2 + .003), H2 / 2, .134); m.renderOrder = 7; S.add(m); } G.add(S); return { G, U, S, seam, wall };
})();
/** 灯箱 i 的 [本色亮度, 白炽闪, 出字细方框]：亮瞬过曝三帧，落到本色后留余光；刹住以后渐收 */
const lit8 = (b, t) => { const dt = t - b.on; if (dt < 0) return [0, 0, 0]; return [(1 + (b.red ? .35 : .9) * Math.exp(-dt * 11)) * (1 - .86 * E.sine(inv(171.72, 172.7, t))), Math.pow(1 - inv(.017, .075, dt), 2), 1 - inv(.16, .25, dt)]; };
const T9 = Y8.times, O9 = { times: [171.712, 171.772], t0: 171.862, c: [960, -470], touch: [960, 246], a0: 2.155, a1: .975, size: 390, gap: 15 }, SLIT = 171.985;
const slit9 = t => t < SLIT ? 0 : t < SLIT + .05 ? 1 : Math.exp(-(t - SLIT - .05) * 6.5) * (1 - .5 * inv(SLIT + .3, SLIT + .7, t));
function cam8(t) {
  const st = E.outCubic(inv(171.575, 171.745, t)), dip = t > 171.60 ? Math.sin(Math.PI * Math.pow(inv(171.60, 172.02, t), .55)) * .052 * (1 - inv(171.60, 172.02, t)) : 0, push = Math.max(0, t - 171.9), y = lerp(LY8, 2.05, st), z = z8(t) - .10 * push, fov = Math.exp(lerp(Math.log(74), Math.log(46), st)) - .55 * push;
  const c = makeCam([0, y, z], [0, y - Math.tan(dip) * 10, z - 10], fov), m = c.projectionMatrix; m.elements[9] = lerp(700 - 540, 0, st) / 540; c.projectionMatrixInverse.copy(m).invert(); return c;
}
function hall8(g, t, q = {}) {
  const cor = corridor(g), K = boxes8(g), cam = cam8(t), zc = cam.position.z, hk = q.hk || 0, sl = q.slit || 0, L = [], rs = cor.rect.slice(2), keep = rs.map(l => [l.position.clone(), l.color.clone()]);
  LB8.forEach((b, i) => { const [k, f, fr] = lit8(b, t); K.U.uB.value[i].set(k, f, b.red ? 1 : 0, fr); if (k > .02 && b.z > zc - 7 && b.z < zc + 7) L.push([Math.abs(b.z - zc), b, k * (.13 + .87 * Math.exp(-(t - b.on) * 11)) + (b.red ? .12 : 1.5) * f]); }); L.sort((a, b) => a[0] - b[0]);
  const pt = L.slice(0, 7).map(([, b, k]) => ({ p: [0, BX.y - .32, b.z + .55], c: b.red ? [1, .016, .040] : [.86, .97, 1], k: (b.red ? 6.0 : 6.2) * k })), tubes = [q.tube ?? 0, 0]; rs.forEach((l, i) => { const p = pt[i]; tubes[i + 2] = p ? p.k / 5.2 : 0; if (p) { l.position.set(...p.p); l.color.setRGB(...p.c, THREE.LinearSRGBColorSpace); } });
  const hs = cor.tubeM.flatMap(m => [m, m.userData.house]); hs.forEach(m => m.scale.setScalar(1e-4)); K.S.visible = sl > .003; K.seam.color.setRGB(15 * sl, 16.4 * sl, 17 * sl, THREE.LinearSRGBColorSpace); K.wall.uniforms.uK.value = 7 * sl;
  const pts = pt.slice(5, 7); if (sl > .003) for (const x of [-1, 1]) pts.unshift({ p: [x * 1.5, 1.2, 1.05], c: [.9, .98, 1], k: 1.9 * sl });
  cor.render(g, cam, { long: true, tubes, who: null, haze: 0, spot: q.spot ?? .1, strip: q.strip ?? .32, lamp: q.lamp ?? 1.15, env: .13 + 2.4 * hk + (q.env || 0), hemi: .03 + 3.4 * hk, wet: .42, heart: { id: 'P10', k: q.heart ?? .5, light: .4, s: 1.08 }, win: { band: .3, pink: 0, room: .3, lit: .3 }, points: pts.slice(0, 3), gap: sl > .003 ? { k: sl, c: [.9, .98, 1], spill: 1.5 } : null, extra: K.G }, { exp: q.exp ?? 1.3, con: 1.08, sat: 1.16, mb: q.mb ? { cam: cam8(t - 1 / 60), k: q.mb } : null, bloom: { k: .30, thr: 1.1 }, fog: { c: [.010, .014, .017], d: .03 } });
  hs.forEach(m => m.scale.setScalar(1)); rs.forEach((l, i) => { l.position.copy(keep[i][0]); l.color.copy(keep[i][1]); }); return cam;
}
const FULL8 = 169.345;
function L8(g, t, s) {
  const vp = project(cam8(t), [DOOR.lamp[0], DOOR.lamp[1], .262]), dt = t - FULL8, hk = dt < 0 ? 1 : Math.exp(-dt * 8.5), hit = LB8.reduce((m, b) => Math.max(m, t >= b.on ? Math.exp(-(t - b.on) * 26) : 0), 0);
  if (t < FULL8) g.fill('#000'); else hall8(g, t, { hk, exp: 1.3 + 4.5 * hk, mb: .95 * (1 - .85 * hit), spot: .1 + .5 * inv(171.45, 171.7, t) });
  // 眼角那粒白点 → 灭点 → 膨满 → 收回尽头、由白转红
  const sl = E.inQuad(inv(s.t0, 169.312, t)), x = lerp(E7[0], vp[0], sl), y = lerp(E7[1], vp[1], sl), px = lerp(E7[0], vp[0], E.inQuad(inv(s.t0, 169.312, t - .016))), py = lerp(E7[1], vp[1], E.inQuad(inv(s.t0, 169.312, t - .016))), grow = E.inExpo(inv(169.300, FULL8, t)), R = t < FULL8 ? 9 + 2600 * grow : 7 + 2300 * Math.exp(-dt * 15), red = inv(.16, .42, dt), a = t < FULL8 ? 1 : 1 - inv(.42, .75, dt);
  if (a > 0) g.gen('uniform vec4 uA,uB; uniform vec2 uC; void main(){ vec2 a=uA.xy,b=uB.xy; vec2 pa=P-a,ba=b-a; float h=sat(dot(pa,ba)/max(dot(ba,ba),1.)); float d=length(pa-ba*h); float R=uA.z; vec3 w=mix(vec3(1.,.995,.985),vec3(1.,.07,.12),uB.z); float soft=R*uC.x+2.; vec3 c=w*S(R+soft*.25,R-soft,d)*1.9+w*exp(-max(d-R*.6,0.)/(16.+R*.55))*.75+mix(vec3(1.,.30,.32),vec3(1.,.04,.08),uB.z)*exp(-d/(90.+R*.6))*.28; float s=exp(-abs(P.y-a.y)/1.3)*exp(-abs(P.x-a.x)/170.)+exp(-abs(P.x-a.x)/1.2)*exp(-abs(P.y-a.y)/120.); c+=w*s*uC.y; float o1=S(R+soft*.25,R-soft,d); o=vec4(c,sat(o1*1.2))*uA.w; }', { uA: [x, y, R, a], uB: [px, py, red, 0], uC: [t < FULL8 ? .12 : .75, t < FULL8 ? 1.2 * (1 - grow) : 0] }, 'over', 'l8.dot');
  const tr = Math.min(1, Math.max(0, dt) * 4) * (1 - inv(171.6, 171.72, t)); g.post.x = n1(t * 38, 3) * 2.6 * tr; g.post.y = n1(t * 41, 7) * 2.6 * tr; g.post.zoom *= 1 + .006 * tr; g.post.rc = [960, vp[1]]; g.post.rad = .052 * tr * (1 - hit); quake(g, [[171.612, 20, .22, Math.PI / 2]], 8); g.post.vig = .30 * (1 - Math.min(1, hk * 1.3)); g.post.bloom = .5;
}
function L9(g, t, s) {
  const S0 = swingAt(t, O9), pre = E.sine(inv(171.862, 171.925, t)) * (1 - inv(SLIT, SLIT + .02, t)), sl = slit9(t), tail = E.outCubic(inv(172.15, 172.9, t));
  const cam = hall8(g, t, { exp: 1.25 * (1 - .74 * pre) * (1 - .30 * S0.glow * (1 - sl)), slit: sl, spot: lerp(.6, .34, tail) * (1 - .5 * sl), strip: .30, env: .15, mb: t < 171.78 ? .8 : 0, heart: .5 + .55 * S0.touch });
  if (sl > .004) { // 四缝的溢光：沿门洞外泄、横向眩光
    const a = project(cam, [-DOOR.w / 2, DOOR.h, .05]), b = project(cam, [DOOR.w / 2, .03, .05]); g.gen('uniform vec4 uR; uniform vec2 uK; void main(){ vec2 c=(uR.xy+uR.zw)*.5,h=(uR.zw-uR.xy)*.5; float d=sdBox(P-c,h); float a=abs(d); vec2 q=P-c; vec2 e=clamp(q,-h,h); vec2 v=q-e; float an=d>0.?atan(v.y+q.y*.12,v.x+q.x*.12):atan(q.y,q.x); float ry=.45+.9*pow(vn(vec2(an*16.,3.+uT*.7)),2.)+.5*pow(vn(vec2(an*47.,9.)),3.); vec3 w=vec3(.93,.985,1.); float out_=S(-3.,3.,d); vec3 col=w*exp(-a/3.4)*1.5+w*exp(-a/17.)*.42+w*exp(-a/150.)*ry*mix(.10,.60,out_); float fl=0.; for(int i=0;i<2;i++){ float y=i==0?uR.y:uR.w; fl+=exp(-abs(P.y-y)/2.2)*exp(-max(abs(q.x)-h.x,0.)/330.)*.95+exp(-abs(P.y-y)/16.)*exp(-max(abs(q.x)-h.x,0.)/210.)*.20; } col+=vec3(.80,.95,1.)*fl; o=vec4(col*uK.x,0.); }', { uR: [a[0], a[1], b[0], b[1]], uK: [sl, sl] }, 'add', 'l9.slit');
  }
  swing(g, O9);
  g.ink(c => { lyric(c, t, { chars: Y8.chars.slice(2, 11), times: T9.slice(2, 11), x: 604, y: 700, size: 70, weight: 900, sx: .92, dir: 'v', align: 'c', track: .045, color: '#eef5f8', life: .4 }); });
  g.post.vig = .30; g.post.bloom = .5; quake(g, [[171.612, 20, .22, Math.PI / 2], [S0.tT, 9, .2, 0], [SLIT, 13, .26]], 8); if (S0.hold) g.post.zoom *= 1.006;
}

// ============ L10 黑里四粒火花聚成一点 ============
const HIT10 = 174.16, FOUR = [[173.70, 176, 128, .10], [173.975, 1752, 958, -.12], [174.03, 1748, 126, .10], [174.10, 170, 962, -.10]]; // 左上 → 右下 → 右上 → 左下
const at10 = ([T, x, y, b], q) => { const h = Math.min(.13, (HIT10 - T) * .30), k = Math.pow(inv(T + h, HIT10, q), 2.6), dx = 960 - x, dy = 540 - y, w = Math.sin(Math.PI * k) * b; return [x + dx * k - dy * w, y + dy * k + dx * w]; };
function L10(g, t, s) {
  g.fill('#000'); const B = [];
  for (const f of FOUR) B.push({ t0: f[0], n: 13, x: f[1], y: f[2], ang: Math.atan2(540 - f[2], 960 - f[1]), spread: 3.1, v: [70, 620], life: [.10, .42], g: 1300, drag: 2.2, seed: 11 + f[1], w: 1.5, fork: .12 });
  B.push({ t0: HIT10, n: 54, x: 960, y: 540, ang: 0, spread: 3.14, v: [120, 1500], life: [.06, .26], g: 500, drag: 3.2, seed: 77, w: 1.7, fork: .1 });
  g.ink(c => { c.lineCap = 'round'; if (t < HIT10 + .05) for (const f of FOUR) { if (t < f[0]) continue; const N = 40, sp = .085; let p = at10(f, Math.min(t, HIT10)); for (let i = 1; i <= N; i++) { const q = at10(f, Math.max(f[0], Math.min(t, HIT10 + .05) - sp * i / N)), k = 1 - i / N, off = t > HIT10 ? 1 - (t - HIT10) / .05 : 1; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > .3) { c.globalAlpha = k * off * .55; c.strokeStyle = '#e3122a'; c.lineWidth = 11 * k + 1; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.stroke(); c.globalAlpha = off * k ** .6; c.strokeStyle = k > .72 ? '#fff8f2' : k > .46 ? '#ff9a86' : '#e3122a'; c.lineWidth = 5.4 * k + .5; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.stroke(); } p = q; } } steel(c, t, B); }, { blend: 'add', gain: 2.4 });
  if (t < HIT10) for (let i = 0; i < 4; i++) { const f = FOUR[i]; if (t < f[0]) continue; const p = at10(f, t), k = kick(t, f[0], .16, 2); arcPoint(g, { x: p[0], y: p[1], k: .62 + .9 * k, star: .16 + .75 * k, seed: 3 + i, r: 7 + 4 * k }); }
  else { const d = t - HIT10, f = Math.exp(-d * 26), pull = E.inCubic(inv(174.215, s.t1, t)); arcPoint(g, { x: 960, y: 540, k: 1 + 1.1 * f, star: .5 + 1.6 * f + .8 * pull, seed: 9, r: (11 + 26 * f) * (1 - .45 * pull) }); g.gen('uniform vec4 uA; void main(){ float d=length(P-vec2(960.,540.)); vec3 c=vec3(1.,.97,.94)*exp(-d/170.)*uA.x*1.1+vec3(1.,.20,.24)*exp(-d/420.)*uA.x*.4; c+=vec3(1.,.93,.90)*exp(-pow((d-uA.y)/2.2,2.))*uA.z; o=vec4(c,0.); }', { uA: [f, 26 + 210 * (1 - pull), .5 * pull * (1 - pull) * 4, 0] }, 'add', 'l10.pop'); }
  g.post.vig = 0; g.post.bloom = .6; g.post.grain = .025; quake(g, [...FOUR.map(f => [f[0], 3, .08]), [HIT10, 8, .1]], 6);
}

// ============ L11 光从里面出来①：裂网喷光，第三次正放 ============
const H11 = [174.262, 174.562, 174.862], T11 = Y9.times, BT11 = Array.from({ length: 9 }, (_, i) => 174.262 + .3 * i), ZM11 = [.585, .65, .72, .79, .855, .91, .96, 1.0, 1.02], END11 = 176.78, NAI = T11[11];
const BIG = [['不', 0, -250, 158, 520], ['甲', 1, 322, 66, 500], ['斐', 2, 890, 20, 500], ['な', 3, 1452, 66, 500], ['い', 4, 2020, 158, 520]].map(([c, i, x, y, z], j) => ({ c, x, y, z, t: Math.max(H11[0] + .012, T11[i]), cut: [H11[1], H11[1], H11[2], H11[2], H11[2] + .06][j], a: Math.atan2(y - CORE[1], x - CORE[0]), rot: (j - 2) * .035 }));
/** 三层裂光（R 主放射 / G 细放射 / B 横向编织），一张静态图，亮到哪由着色器按离裂心的距离放行 */
const NW = 3000, NH = 2120, NX = CORE[0] - NW / 2, NY = CORE[1] - NH / 2;
const net11 = g => g.still('la:l11:net', 2400, 1696, c => {
  c.fillStyle = '#000'; c.fillRect(0, 0, 2400, 1696); c.globalCompositeOperation = 'lighter'; const k = 2400 / NW; c.setTransform(k, 0, 0, k, -NX * k, -NY * k); c.lineCap = 'round'; const [x, y] = CORE;
  const put = (n, col, m) => { c.strokeStyle = col; for (const [a, b, d, e, , , w] of n.segs) { c.lineWidth = Math.max(1.1, w * m); c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } };
  put(crackNet(41, x, y, { rays: 12, len: 1750, step: 60, branch: .16, wob: .26, w: 13 }), '#ff0000', 1); put(crackNet(97, x, y, { rays: 30, len: 1500, step: 44, branch: .30, wob: .34, w: 5.5 }), '#00ff00', 1);
  c.strokeStyle = '#0000ff'; const R = rng(5); for (const [r, n] of [[430, 9], [640, 12], [880, 15], [1150, 18], [1430, 20]]) for (let i = 0; i < n; i++) { if (R() < .16) continue; const a = (i + R() * .5) / n * TAU, b = a + (.8 + R() * .5) / n * TAU, p = jag(Math.floor(r + i * 7), [x + Math.cos(a) * r * (.9 + R() * .2) * 1.1, y + Math.sin(a) * r * (.9 + R() * .2) * .92], [x + Math.cos(b) * r * (.9 + R() * .2) * 1.1, y + Math.sin(b) * r * (.9 + R() * .2) * .92], 9, 20); c.lineWidth = 1.6 + R() * 3.4; c.beginPath(); p.forEach((q, j) => j ? c.lineTo(...q) : c.moveTo(...q)); c.stroke(); }
});
/** 迎面飞射的火星：从地面裂口起，朝镜头飞——离画心越来越快、越来越粗 */
function fly(c, t, C0, zf, L, face) {
  c.lineCap = 'round'; for (const { t0, n, seed, r = [120, 1100], life = [.35, 1.1], w = 2.2, red = .3 } of L) { const dt = t - t0; if (dt < 0 || dt > life[1]) continue; for (let i = 0; i < n; i++) {
    const h = q => h2(i * 1.37 + seed * 9.1, q * 5.3 + seed), T = lerp(life[0], life[1], h(1)), k = dt / T; if (k >= 1) continue; const a = h(2) * TAU, r0 = lerp(r[0], r[1], h(3) ** .8) * zf, D = q => 1 / (1 - .965 * q), pr = D(k) * r0, tl = D(Math.max(0, k - .027 / T)) * r0; if (tl > 1500) continue;
    const ca = Math.cos(a) * 1.08, sa = Math.sin(a) * .94, x1 = C0[0] + ca * pr, y1 = C0[1] + sa * pr, fd = Math.hypot((x1 - face[0]) / face[2], (y1 - face[1]) / (face[2] * 1.15)); if (fd < 1) continue;
    const x0 = C0[0] + ca * tl, y0 = C0[1] + sa * tl, xm = lerp(x0, x1, .55), ym = lerp(y0, y1, .55), W = Math.min(8, w * (.3 + h(5)) * D(k) ** .7), A = Math.min(1, dt * 30, (fd - 1) * 4) * (k > .8 ? (1 - k) / .2 : 1), red_ = h(6) < red; c.strokeStyle = red_ ? '#ff2a3c' : k < .5 ? '#ffe9de' : '#ffb3a6'; c.globalAlpha = A * .5; c.lineWidth = W * .45; c.beginPath(); c.moveTo(x0, y0); c.lineTo(xm, ym); c.stroke(); c.globalAlpha = A; c.lineWidth = W; c.strokeStyle = red_ ? '#ff5a66' : '#fffaf4'; c.beginPath(); c.moveTo(xm, ym); c.lineTo(x1, y1); c.stroke(); } }
}
const BAR = { a: -.125, y: 772, h: 164, t: 174.90 };
const FLY11 = [{ t0: H11[0], n: 90, seed: 3, life: [.22, .75], w: 2.4 }, { t0: H11[1], n: 100, seed: 8, life: [.25, .85], w: 2.5 }, { t0: H11[2], n: 130, seed: 14, life: [.3, 1.1], w: 2.8 }, ...BT11.slice(3).map((T, i) => ({ t0: T, n: 34, seed: 30 + i, life: [.35, .95], w: 2 })), { t0: NAI, n: 70, seed: 60, life: [.25, .8], w: 2.5 }];
function L11(g, t, s) {
  const n = idx(t, H11), id = ['R02', 'R03', 'R04'][n], kh = H11.map((T, i) => kick(t, T, [.34, .30, .46][i], 2)), kk = Math.max(...kh), bi = idx(t, BT11), beat = kick(t, BT11[bi], .16, 2), z = stairs(t, BT11, [.54, ...ZM11], .17) * (1 + .030 * inv(BT11[bi], BT11[bi] + .3, t)), nk = kick(t, NAI, .36, 1.8), out = E.inCubic(inv(END11 - .115, END11, t)), up = 780 * out;
  const dim = H11.slice(1).reduce((m, T) => Math.min(m, t < T ? 1 - .72 * E.sine(inv(T - .085, T - .01, t)) : 1), 1), rot = lerp(-.060, .050, inv(s.t0, s.t1, t)), at = [890, lerp(700, 742, inv(174.8, 176, t))], lum = [.85, 1.05, 1.25][n];
  const crack = stairs(t, H11, [.12, .36, .64, 1.08], .20), y0 = 560 - up, C0 = tdView(g, { at, zoom: z, rot, x: 960, y: y0 }).pt(CORE, 0);
  const td = topdown(g, { art: id, at, x: 960, y: y0, zoom: z, rot, crack, open: [.5, .7, .95][n], tone: 'light', survey: .8, lit: (1.05 + .35 * kk) * dim, pool: { x: 890, y: 700, r: 1500, k: 1.15, soft: 1 }, debris: 1 - .16 * Math.exp(-(t - H11[n]) * 24), bloom: .34,
    front: { k: 3.4 * kh[n] * dim, c: '#fff6ea' }, net: { k: (.10 + .16 * n + .6 * kh[n] + .4 * nk) * dim, c: '#fff1e2' }, pit: { k: (lum + 1.9 * kk + .7 * nk + .3 * beat) * dim }, rays: { k: (lum * .46 + 1.7 * kk + .8 * nk + .22 * beat) * dim, len: .60, c: [1, .965, .90] },
    glow: { c: [1, .93, .84], k: (.55 + .32 * n + .7 * kk + .5 * nk) * dim, w: 5.2 }, fig: { exp: .98, con: 1.16, sat: .06, keep: 1, mul: [.95, 1, 1.04], rim: { c: [1, .95, .88], w: 4, k: (.35 + .25 * n + .5 * kk) * dim, dir: [0, 1] } },
    under: d => {
      // 五个巨字砸在地上：落地震、迸星；随后被一道放射缝劈成两半，缝里透光。落地的合画一层，正在下落的那枚单独一层
      const big = (c, q) => { const dt = t - q.t, f = clamp((dt + .10) / .10), cu = tw(t, q.cut, q.cut + .11, E.outExpo) * (1 + .35 * Math.max(0, t - q.cut - .11)), land = dt >= 0 ? Math.exp(-dt * 22) : 0, nx = -Math.sin(q.a), ny = Math.cos(q.a), G = q.z * .52, ca = Math.cos(q.a), sa = Math.sin(q.a), L = q.z;
        if (dt >= 0) { c.save(); c.translate(q.x + 10, q.y + 13); c.rotate(q.rot); c.globalAlpha = .7; c.fillStyle = '#000204'; glyph(c, q.c, q.z, { weight: 900, sx: .94 }); c.restore(); }
        for (const sd of [-1, 1]) { if (cu <= 0 && sd < 0) continue; c.save(); const o = cu * (9 + 13 * (1 + sd * .3)); c.translate(q.x + nx * sd * o, q.y + ny * sd * o); if (cu > 0) { c.beginPath(); (q.J ||= jag(q.z + q.x, [-ca * L, -sa * L], [ca * L, sa * L], 16, 10)).forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.lineTo(ca * L + nx * sd * L, sa * L + ny * sd * L); c.lineTo(-ca * L + nx * sd * L, -sa * L + ny * sd * L); c.closePath(); c.clip(); }
          c.rotate(q.rot + sd * cu * .022); const k = 1 + .07 * land; c.scale(k, k); c.globalAlpha = clamp(f * 1.8); c.fillStyle = '#e4ebee'; if (dt >= 0 && dt < .03) { c.fillStyle = '#ffffff'; c.fillRect(-G, -G, 2 * G, 2 * G); c.globalCompositeOperation = 'destination-out'; } glyph(c, q.c, q.z, { weight: 900, sx: .94 }); c.restore(); }
        if (dt >= 0 && dt < .32) { c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.strokeStyle = '#ffffff'; c.globalAlpha = 1 - (dt / .32) ** 2; frame(c, 0, 0, q.z * 1.03, q.z * 1.03, E.outCubic(dt / .32), 4); c.restore(); } };
      const vis = BIG.filter(q => { if (t < q.t - .10) return false; const p = d.pt([q.x, q.y]), R = q.z * d.scale(0) * .62; return p[1] > -R && p[0] > -R && p[0] < 1920 + R; }), dn = vis.filter(q => t >= q.t); if (dn.length) d.space(0, () => g.ink(c => dn.forEach(q => big(c, q)))); for (const q of vis) if (t < q.t) d.space((1 - clamp((t - q.t + .10) / .10) ** 2) * d.D * .62, () => g.ink(c => big(c, q)));
      // 裂光盖在字上：主放射 → 细放射 → 横向编织，一拍一层
      const fr = H11.map((T, i) => t < T ? 0 : E.outQuart(inv(T, T + .24, t)) * 1.25), kL = [(.75 + 1.2 * kh[0]) * (1 + .4 * kh[1]), .55 + 1.4 * kh[1], .55 + 1.7 * kh[2]].map((v, i) => t >= H11[i] ? v * (1 + .6 * nk + .2 * beat) * dim : 0);
      d.space(0, () => g.tex(net11(g), { x: CORE[0], y: CORE[1], w: NW, h: NH, blend: 'add', u: { uF: fr, uK: kL, uT2: t }, fx: 'vec2 q=(uv-.5)*vec2(1.18,.96); float r=length(q)*2.; vec3 nm=c; vec3 on=S(uF+vec3(.02),uF-vec3(.05),vec3(r)); vec3 hd=exp(-pow((vec3(r)-uF)/.06,vec3(2.)))*step(uF,vec3(1.2)); float fl=.8+.35*vn(uv*26.+uT2*2.2); vec3 ne=nm*on*(uK+hd*3.)*fl; float v=ne.r*1.15+ne.g*.95+ne.b*.85; v*=mix(1.25,.42,S(.1,1.1,r)); c=vec3(1.,.965,.90)*v; a=0.;' }));
      // 落字迸星
      if (t < 175.55) d.space(0, () => g.ink(c => { for (const q of BIG) sparks(c, t, [{ t0: q.t, n: 26, x: q.x, y: q.y + 150, v: [160, 1300], life: [.16, .55], g: 260, seed: q.z + q.x, w: 4.4 }, { t0: q.cut, n: 22, x: q.x, y: q.y, ang: q.a, spread: .5, v: [260, 1700], life: [.16, .6], g: 200, seed: q.x + 3, w: 4 }], { mid: '#ffb0a0', cold: '#ff2a3c' }); }, { blend: 'add', gain: 1.9 }));
    } });
  // 下半句：高亮细斜线 → 撑成黑斜条 → 字自条上滑出
  let hot = null; const bk = t - BAR.t, ruler = c => { c.save(); c.setTransform(1, 0, 0, 1, 0, -up * .5); const G = c.createLinearGradient(1660, 0, 1920, 0); G.addColorStop(0, 'rgba(4,6,8,0)'); G.addColorStop(.5, 'rgba(4,6,8,.52)'); G.addColorStop(1, 'rgba(4,6,8,.62)'); c.fillStyle = G; c.fillRect(1660, -600, 260, 2300); heightRuler(c, td.D * 2.2, { a: .95 }); c.restore(); };
  if (t > BAR.t - .11) {
    const ln = E.outQuart(inv(BAR.t - .11, BAR.t + .02, t)), op = E.outExpo(inv(BAR.t, BAR.t + .17, t)), H = BAR.h * op, cx = 960, cy = BAR.y - up * 1.15, ca = Math.cos(BAR.a), sa = Math.sin(BAR.a), P = (u, v) => [cx + ca * u - sa * v, cy + sa * u + ca * v];
    const chs = Y9.chars.slice(5), tms = T11.slice(5), cells = layout({ chars: chs, x: 0, y: 0, size: 128, weight: 900, sx: .93, track: .035, align: 'c' }), drift = 16 * Math.max(0, bk), split = t < NAI ? 0 : E.outExpo(inv(NAI, NAI + .10, t)), x4 = cells[3].x + cells[3].w * .5 + 46, J = jag(23, [-1010, 8], [x4, -10], 30, 30);
    g.save(); g.translate(cx, cy); g.rotate(BAR.a);
    g.gen('uniform vec4 uA,uB; void main(){ vec2 q=P-uA.xy; float c=cos(uB.x),s=sin(uB.x); vec2 p=vec2(q.x*c+q.y*s,q.y*c-q.x*s); float h=uA.z*.5; float e=S(h+.8,h-.8,abs(p.y)); float n=vn(p*vec2(.012,.5)); vec3 k=vec3(.016,.019,.023)*(.7+.6*n); float ed=p.y+h; k=mix(k,vec3(.89,.07,.165)*1.05,S(7.4,6.4,ed)*step(-1.,ed)); k+=vec3(1.,.12,.18)*exp(-max(ed-7.,0.)/9.)*.20; float bt=h-p.y; k+=vec3(.75,.82,.86)*S(2.,1.,bt)*.35; o=vec4(k*e,e)*step(.5,uA.z); vec3 g=vec3(1.,.55,.50)*exp(-max(-ed,0.)/16.)*step(ed,0.)*.16*uB.y; o.rgb+=g*(1.-e); }', { uA: [cx, cy, H, 0], uB: [BAR.a, op, 0, 0] }, 'over', 'l11.bar');
    g.ink(c => { // 起笔的亮线
      const a = 1 - inv(BAR.t + .02, BAR.t + .16, t); if (a > 0) { c.globalAlpha = a; c.fillStyle = '#ffffff'; const L = 2300 * ln; c.fillRect(-1150, -2.5, L, 5); c.globalAlpha = a * .4; c.fillRect(-1150, -7, L, 14); }
    }, { gain: 2.2, blend: 'add' });
    const words = (c, sel) => { for (let j = 0; j < 9; j++) { if (!sel(j)) continue; const dt = t - tms[j]; if (dt < 0) continue; const q = cells[j], k = E.outExpo(clamp(dt / .20)), X = q.x + drift + lerp(-64, 0, k), neg = j >= 6 && j <= 7; c.globalAlpha = clamp(dt / .045); c.fillStyle = neg ? '#ff2a3c' : '#f6fafc'; c.save(); c.translate(X, 4); if (j === 6) { const p = 1 + .34 * Math.exp(-dt * 15); c.scale(p, p); } glyph(c, q.c, 128, { weight: 900, sx: .93 }); c.restore(); if (dt < .30) { c.globalAlpha = 1 - (dt / .3) ** 2; c.strokeStyle = neg ? '#ff2a3c' : '#f6fafc'; frame(c, X, 4, 126, 134, E.outCubic(dt / .3), 2); } } };
    g.ink(c => { c.save(); c.beginPath(); c.rect(-2400, -2400, 4800, 4800); c.rect(-1400, -H / 2, 2800, H); c.clip('evenodd'); if (bk >= 0) ruler(c); c.restore(); c.beginPath(); c.rect(-1300, -H / 2 + 9, 2600, H - 10); if (split < .02) c.clip(); if (!split) words(c, () => true); else { words(c, j => j > 3); for (const sd of [-1, 1]) { c.save(); c.beginPath(); J.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.lineTo(x4 + 40, sd * 200); c.lineTo(-1100, sd * 200); c.closePath(); c.clip(); c.translate(sd * 11 * split, sd * 7 * split); words(c, j => j < 4); c.restore(); } } });
    if (split > 0) hot = c => { const hk = Math.exp(-(t - NAI) * 5), N = J.length, m = Math.ceil(N * inv(NAI - .001, NAI + .05, t)); c.save(); c.translate(cx, cy); c.rotate(BAR.a); c.lineCap = 'round'; c.lineJoin = 'miter'; for (const [w, col, a] of [[26, '#ff2a3c', .22], [13, '#ff8a80', .45], [5.5, '#ffffff', 1]]) { c.globalAlpha = a * (.45 + .55 * hk); c.strokeStyle = col; for (let i = 1; i < m; i++) { const e = i > N - 5 ? (N - i) / 5 : 1; c.lineWidth = Math.max(.8, w * e * (.5 + .7 * h1(i * 3.3)) * (.55 + .45 * hk)); c.beginPath(); c.moveTo(...J[i - 1]); c.lineTo(...J[i]); c.stroke(); } } steel(c, t, J.filter((_, i) => i % 3 === 1).map((p, i) => ({ t0: NAI + i * .004, n: 9, x: p[0], y: p[1], ang: -Math.PI / 2, spread: 1.5, v: [200, 1500], life: [.2, .65], g: 1700, seed: 200 + i, w: 1.9 }))); c.restore(); };
    g.restore();
  }
  if (bk < 0) g.ink(ruler);
  const fc = td.pt([888, 610], .2), fr_ = 225 * z; g.ink(c => { fly(c, t, C0, z, FLY11, [fc[0], fc[1], fr_]); hot?.(c); }, { blend: 'add', gain: 2.2 });
  H11.forEach((T, i) => g.flash(T, [1, .9, .95][i], [.072, .060, .072][i], '#fffdf9', 1.3)); quake(g, [[H11[0], 34, .34], [H11[1], 34, .30], [H11[2], 42, .46], ...BIG.map(q => [q.t, 9, .13, Math.PI / 2]), ...BT11.slice(3).map(T => [T, 7, .16, Math.PI / 2]), [NAI, 30, .34]], 11);
  Object.assign(g.post, { bloom: .55 * (1 - .85 * Math.pow(out, 1 / 3)), vig: .30 * inv(H11[0] + .02, H11[0] + .16, t), ca: 5 * kk + 3 * nk, rad: out > 0 ? 0 : .07 * Math.max(...H11.map(T => kick(t, T, .12))) + .03 * beat, rc: [960, 500], by: 360 * Math.pow(out, 2 / 3), exp: 1 + .28 * nk + .10 * kk + H11.reduce((m, T, i) => m + (t < T ? 0 : [2.6, 1.1, 1.5][i] * Math.exp(-(t - T) * 19)), 0) }); // 爆点先一帧全白，随后以过曝退潮：亮处更亮、黑处仍黑
}

export default [
  { id: 'L1', t0: 155.062, t1: 157.462, art: ['H01', 'H02', 'H03'], render: L1 },
  { id: 'L2', t0: 157.462, t1: 159.712, art: ['M23'], render: L2 },
  { id: 'L3', t0: 159.712, t1: 162.262, art: ['P12', 'M21'], render: L3 },
  { id: 'L4', t0: 162.262, t1: 164.30, art: ['R01'], render: L45 },
  { id: 'L5', t0: 164.30, t1: 164.662, art: ['R01'], render: L45 },
  { id: 'L6', t0: 164.662, t1: 166.87, art: ['M05'], render: L6 },
  { id: 'L7', t0: 166.87, t1: 169.25, art: ['M11', 'G07'], render: L7 },
  { id: 'L8', t0: 169.25, t1: 171.712, art: ['P10'], render: L8 },
  { id: 'L9', t0: 171.712, t1: 173.662, art: ['P10'], render: L9 },
  { id: 'L10', t0: 173.662, t1: 174.262, render: L10 },
  { id: 'L11', t0: 174.262, t1: 176.78, art: ['R01', 'R02', 'R03', 'R04'], render: L11 },
];
