/**
 * 满屏盖印（L21）与末句（L22）：白昼画布上一刀一印，只加不减。
 *   import { STAMPS, T21, IMP, stamps, invertFlash, blade, tipAt } from '../kit/stampna.js';
 * STAMPS[i] = { t 拍点, x,y, em, rot, red, a:[x,y], b:[x,y], w }        十一刀十一印（t 为刀落时刻，印在其后 IMP 秒压实）
 * stamps(g,t)                       画到当前层：每拍先一道两端尖的猩红硬边斜痕，再压一枚黑 / 红「na」
 * invertFlash(g,t)                  印压实的一瞬整幅反相（白底黑字互换，猩红不变），读底图
 * blade(g,{ u 0..1 刀尖进度, tail 0..1 刀尾进度, w 半宽, a })   L22 的硬边猩红长刀，返回刀尖 [x,y]        tipAt(u)  刀尖路径（抹净前缘与火星都跟它走）
 */
import { glyph, frame } from '../core/type.js';
import { clamp, E, idx, kick, h2 } from '../core/time.js';

export const IMP = .034, T21 = [198.262, 198.562, 198.862, 199.162, 199.462, 199.612, 199.762, 199.912, 200.062, 200.212, 200.362];
const D = Math.PI / 180;
export const STAMPS = [
  { x: 628, y: 452, em: 1010, rot: -7, a: [-160, 965], b: [1500, -120], w: 46 },
  { x: 1306, y: 700, em: 900, rot: 5, a: [560, 1230], b: [2060, 250], w: 58 },
  { x: 1404, y: 236, em: 720, rot: -5, a: [700, -160], b: [2080, 640], w: 38 },
  { x: 414, y: 846, em: 760, rot: 9, a: [-140, 560], b: [1180, 1240], w: 50 },
  { x: 958, y: 520, em: 1040, rot: -3, a: [-180, 250], b: [2100, 800], w: 34 },
  { x: 1660, y: 520, em: 640, rot: 13, a: [1210, 1200], b: [1990, -140], w: 44 },
  { x: 236, y: 262, em: 660, rot: -13, a: [-120, -60], b: [900, 760], w: 40 },
  { x: 872, y: 150, em: 610, rot: 4, a: [240, -140], b: [1700, 470], w: 30 },
  { x: 1500, y: 930, em: 780, rot: -8, a: [820, 700], b: [2080, 1210], w: 46 },
  { x: 600, y: 660, em: 1000, rot: 7, a: [-160, 1100], b: [1320, 120], w: 54 },
  { x: 1076, y: 486, em: 1330, rot: -5, a: [-200, 830], b: [2140, 60], w: 74 },
].map((s, i) => ({ ...s, rot: s.rot * D, t: T21[i], red: i % 2 === 1 }));

const EM = 900, TW = 1220, TH = 700;
/** 「na」印模：白色留口 = 白，字面 = 纯红通道（着色时换成黑或猩红） */
const die = g => g.still('l21.die', TW, TH, c => { c.translate(TW / 2, TH / 2 - EM * .098); c.lineJoin = 'round'; for (const pass of [0, 1]) { for (const [ch, x] of [['n', -EM * .92 * .599 / 2], ['a', EM * .92 * .697 / 2 - 8]]) { c.save(); c.translate(x, 0); if (!pass) { c.fillStyle = c.strokeStyle = '#ffffff'; glyph(c, ch, EM, { sx: .92, mode: 'both', lw: 34 }); } else { c.fillStyle = '#ff0000'; glyph(c, ch, EM, { sx: .92 }); } c.restore(); } } });
/** 两端尖的刀痕：一缘笔直、一缘微鼓，硬边 */
const spindle = g => g.still('l21.cut', 2048, 128, c => { c.fillStyle = '#e3122a'; c.beginPath(); c.moveTo(0, 74); c.bezierCurveTo(560, 40, 1200, 6, 1560, 18); c.quadraticCurveTo(1900, 40, 2048, 58); c.bezierCurveTo(1500, 74, 900, 126, 420, 104); c.quadraticCurveTo(160, 92, 0, 74); c.closePath(); c.fill(); });
const INK = `float ink=sat((c.r-c.g)/max(a,.01));vec2 gp=uv*vec2(1220.,700.);float gr=fbm(gp*.055+uInk.w*9.),fn=vn(gp*.9+uInk.w*31.),bl=vn(gp*.012+uInk.w*3.);float dry=S(.74,.80,gr*.75+fn*.25+bl*.10);float e=tx(uv+vec2(.0028,.0045)).r-tx(uv+vec2(.0028,.0045)).g;float press=S(.4,.0,e)*ink;vec3 k=uInk.rgb*(.94+.12*bl)*(1.-.18*press);k=mix(k,vec3(1.35),dry*.85);c=mix(vec3(1.5),k,ink)*a;`;

export function stamps(g, t) {
  const S = spindle(g), N = die(g);
  for (const s of STAMPS) {
    const q = t - s.t; if (q < -.034) break; const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), an = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]), run = E.outQuad(clamp((q + .034) / .05));
    g.tex(S, { x: (s.a[0] + s.b[0]) / 2, y: (s.a[1] + s.b[1]) / 2, w: L, h: s.w * 2, rot: an, gain: 1.03, u: { uRn: run }, fx: 'm*=step(uv.x,uRn);' });
    const d = q - IMP; if (q < 0) continue; const land = clamp(1 + d / IMP), z = d < 0 ? 1.6 - .6 * land * land : 1 - .025 * kick(t, s.t + IMP, .10, 2), k = s.em / EM * z;
    g.tex(N, { x: s.x, y: s.y, w: TW, h: TH, s: k, rot: s.rot * (d < 0 ? 1.6 - .6 * land : 1), u: { uInk: [...(s.red ? [.905, .062, .15] : [.020, .024, .028]), h2(s.t, 3)] }, fx: INK });
  }
  // 细方框：先到、落印时收成角线
  g.ink(c => { for (const s of STAMPS) { const d = t - s.t - IMP; if (d < -.06 || d > .26) continue; c.save(); c.translate(s.x, s.y); c.rotate(s.rot); const w = s.em * 1.22, h = s.em * .66, z = d < 0 ? 1.35 - .35 * E.outCubic(1 + d / .06) : 1; c.strokeStyle = s.red ? '#e3122a' : '#07090b'; c.globalAlpha = d < 0 ? 1 + d / .06 : 1 - (d / .26) ** 2; frame(c, 0, 0, w * z, h * z, d < .03 ? 0 : E.outCubic(d / .26), 4); c.restore(); } });
}
export function invertFlash(g, t) {
  const i = idx(t, T21.map(a => a + IMP)); if (i < 0) return 0; const d = t - T21[i] - IMP, lim = i < 4 ? .050 : .034; if (d > lim) return 0;
  g.pass('vec3 c=src(P).rgb;float rd=S(.12,.42,c.r-max(c.g,c.b));vec3 v=vec3(1.55*(1.-sat(luma(c)/1.25)));o=vec4(mix(v,c,rd),1.);', {}, 'l21.inv'); return 1;
}

/** L22 刀光：硬边猩红、微上仰、长尾；tip = 当前刀尖 */
const Y0 = 716, Y1 = 588, X0 = -260, X1 = 2300;
export const tipAt = u => { const x = X0 + (X1 - X0) * u; return [x, Y0 + (Y1 - Y0) * u - 34 * Math.sin(Math.PI * u)]; };
export function blade(g, { u = 0, tail = 0, w = 30, a = 1 } = {}) {
  const tip = tipAt(u); g.ink(c => { const P = [], N = 34, n = []; for (let i = 0; i <= N; i++) { const k = tail + (u - tail) * i / N; P.push(tipAt(k)); } for (let i = 0; i <= N; i++) { const p = P[Math.max(0, i - 1)], q = P[Math.min(N, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; n.push([-(q[1] - p[1]) / l, (q[0] - p[0]) / l]); }
    const wd = k => w * Math.pow(k, 1.15) * (k > .94 ? Math.pow(Math.max(0, (1 - k) / .06), .75) : 1); c.fillStyle = '#e3122a'; c.beginPath(); P.forEach((p, i) => { const k = i / N, h = wd(k) * .55; i ? c.lineTo(p[0] + n[i][0] * h, p[1] + n[i][1] * h) : c.moveTo(...p); }); for (let i = N; i >= 0; i--) { const h = -wd(i / N) * 1.0; c.lineTo(P[i][0] + n[i][0] * h, P[i][1] + n[i][1] * h); } c.closePath(); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 2.4; c.beginPath(); P.forEach((p, i) => { if (i < N * .35) return; i === Math.ceil(N * .35) ? c.moveTo(...p) : c.lineTo(...p); }); c.stroke(); }, { a }); return tip;
}
