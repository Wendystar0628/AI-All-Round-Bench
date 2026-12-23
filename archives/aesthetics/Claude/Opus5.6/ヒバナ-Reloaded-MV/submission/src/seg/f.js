// 段 F · 第二主歌前半：无彩度死水。F1 刀片狭缝与冷算式 / F2 表盘时间鸟笼 / F3 浓烟熏糊的图纸 / F4 三维胶卷与猩红激光。
import { LB, THREE } from '../core/gfx.js';
import { go, kf, kick, E, clamp, lerp, inv, smooth, ring as wob, h1, h2, n1, TAU } from '../core/time.js';
import { lyric, mono, serif, layout, font, decode } from '../core/type.js';
import { line } from '../core/lyrics.js';
import * as ui from '../kit/ui.js';
import { murk } from '../kit/murk.js';
import { cage, CG } from '../kit/cage.js';
import { films, FM } from '../kit/film_strip.js';
import { sparks } from '../kit/sparks.js';
import { makeCam, project } from '../core/stage3d.js';
import { corridor } from '../kit/corridor.js';
import { SL, cells as slitCells, formula, blade, wallMarks, rings } from '../kit/slit.js';
import { getArt } from '../core/assets.js';

const G = v => { const n = Math.round(clamp(v) * 255).toString(16).padStart(2, '0'); return '#' + n + n + n; };   // 纯中性灰
const LIT = [.80, -.60];   // F 段烟的受光方向：右上
const T2 = line('f2').times, T3 = line('f3').times, T4 = line('f4').times;

/* ============================== F1 ============================== */
const KN = [74.66, 75.26], OPEN = 77.36, END1 = 77.66, FPX = 2000, FOV1 = 2 * Math.atan(540 / FPX) * 180 / Math.PI;
/** 相机匀速微爬；每叩一下僵停 .15 s；尾段随遮幅一起加速 */
const creep = t => { const d = t - KN[0]; return .46 * (d - KN.reduce((s, k) => s + clamp(t - k, 0, .15), 0)) + 1.1 * E.inCubic(inv(OPEN, END1, t)); };
/** 缝半高：首叩阻尼撑开，之后慢慢继续张；次叩上下僵硬一夹；尾段加速撤开 */
const slitH = t => { const d = t - KN[0]; if (d <= 0) return SL.HL; const h = SL.HL + (88 - SL.HL) * (1 - Math.exp(-d * 19) * Math.cos(d * 17)) + 3.4 * d - 27 * kf(t, [[KN[1], 0], [KN[1] + .035, 1, E.inQuad], [KN[1] + .10, 1], [KN[1] + .25, 0, E.ioCubic]]); return lerp(h, 240, E.inCubic(inv(OPEN, END1, t))); };
/** 缺墨的印章横杠 */
const stampArt = s => x => {
  const W = 800, H = 196, dir = s % 2 ? 1 : -1; x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i <= 90; i++) x.lineTo(28 + i / 90 * 744, 34 + 7 * h2(i, s) ** 3 + 3 * Math.sin(i * .21 + s)); for (let i = 0; i <= 90; i++) x.lineTo(772 - i / 90 * 744, 162 - 8 * h2(i, s + 3) ** 3 + 2 * Math.sin(i * .17 + s * 2)); x.closePath(); x.fill(); x.globalCompositeOperation = 'destination-out';
  // 缺墨：横向纤维擦痕 + 朝收笔一端越来越密的露底 + 边缘细麻点
  for (let i = 0; i < 260; i++) { const u = 1 - Math.pow(h2(i, s + 20), 1.9), X = dir > 0 ? 28 + 744 * u : 772 - 744 * u, Y = 34 + 128 * h2(i, s + 21), L = 14 + 120 * h2(i, s + 22) ** 2, k = .25 + .75 * u; x.globalAlpha = (.18 + .72 * h2(i, s + 23)) * k; x.fillRect(X - L / 2, Y, L, .8 + 2.4 * h2(i, s + 24) ** 3 * k); }
  for (let i = 0; i < 900; i++) { const e = h2(i, s + 40) > .5, Y = e ? 34 + 30 * h2(i, s + 41) ** 2.2 : 162 - 34 * h2(i, s + 41) ** 2.2; x.globalAlpha = .7; x.beginPath(); x.arc(28 + 744 * h2(i, s + 42), Y, .6 + 2.2 * h2(i, s + 43) ** 4, 0, TAU); x.fill(); }
};
/** 字压在缝亮部上的部分转深墨，黑底上的部分保持惨白 */
const split = (x, h, on, fn) => { if (!on) return fn(false); x.save(); x.beginPath(); x.rect(0, 540 - h, 1920, 2 * h); x.clip(); fn(true); x.restore(); x.save(); x.beginPath(); x.rect(0, 0, 1920, 540 - h); x.rect(0, 540 + h, 1920, 540); x.clip(); fn(false); x.restore(); };
const BOX = 122, NB = 10;
const F1 = {
  id: 'F1', t0: 74.66, t1: 77.66,
  render(g, t) {
    const P = g.post; P.grain = 0; P.vig = 0; P.sat = 0; P.bloom = .22; const h = slitH(t), cz = 21.3 - creep(t), d1 = t - KN[0], d2 = t - KN[1], hit = Math.max(kick(t, KN[0], .16, 1.6), kick(t, KN[1], .16, 1.6)), sg = Math.floor(t * 12) % 9;
    corridor(g).render(g, makeCam([0, SL.EYE, cz], [0, SL.EYE, 0], FOV1), { tubes: [1, 1, 1, 1, 1, 1, 1], env: .5, hemi: .3, fogc: [.8, .8, .8], fogd: .085, bg: [.8, .8, .8], spot: 0, strip: 0, lamp: 0, haze: 0, heart: null, who: null, mirror: false, win: { pink: 0, lit: 0 } }, { sat: 0, exp: 1, con: 1, bloom: { k: 0, thr: 9 } });
    blade(g, { h, z: cz, F: FPX, exp: 1 + 1.6 * Math.exp(-d1 * 13) + .14 * kick(t, KN[1], .2, 2), edge: hit, seed: sg });
    // 灭点：失色测绘十字与角标；两墙米数
    g.ink(x => { x.beginPath(); x.rect(0, 540 - h, 1920, 2 * h); x.clip(); wallMarks(x, { z: cz, F: FPX }); const q = 1 + .55 * hit, a = smooth(.05, .16, d1); x.globalAlpha = a; ui.cross(x, 960, 540, 21, 5, 1.5, '#0a0a0a'); ui.corners(x, 960 - 104 * q, 540 - 54 * q, 208 * q, 108 * q, 13, 1.6, '#0a0a0a'); });
    // 「＝」：每叩盖下一横
    const tight = E.outExpo(inv(75.95, 76.30, t)), dim = (1 - .74 * smooth(76.40, 76.56, t)) * (1 - E.inQuad(inv(OPEN, 77.54, t))), C = slitCells(tight), eq = C.eq;
    KN.forEach((k, i) => { const d = t - k; if (d < 0) return; const q = E.outExpo(clamp(d / .07)); g.tex(g.still('f1.bar' + i, 800, 196, stampArt(i + 3)), { x: eq.x, y: eq.y + (i ? 25 : -25), w: 800, h: 196, s: .166 * lerp(1.5, 1, q), rot: i ? .012 : -.016, a: dim * (.5 + .5 * q), gain: 1 + .5 * kick(t, k, .12, 1) }); });
    const rowY = 540 - slitH(Math.min(t, OPEN)) - BOX / 2;
    g.ink(x => {
      split(x, h, t > OPEN, ink => {
        const col = ink ? '#0a0a0a' : '#ececec', mid = ink ? '#0a0a0a' : '#9e9e9e';
        if (dim > .004) {
          formula(x, t, { from: 0, a: dim, tight, color: col, boxColor: mid });
          KN.forEach((k, i) => { const d = t - k; if (d < 0 || d > .34) return; const q = E.outQuart(clamp(d / .16)), W = lerp(250, 126, q), H = lerp(150, 34, q); x.globalAlpha = (1 - clamp((d - .1) / .24)) * dim; x.strokeStyle = col; x.lineWidth = 2; x.strokeRect(eq.x - W / 2, eq.y + (i ? 25 : -25) - H / 2, W, H); });
          // 归零：细尺线自等号向两端拉开，三处钉死
          const rk = E.outExpo(inv(76.0, 76.22, t)); if (rk > 0) { const Y = SL.TY + 92.5, xa = lerp(eq.x, C.x0, rk), xb = lerp(eq.x, C.x1, rk); x.globalAlpha = .8 * dim; ui.ln(x, xa, Y, xb, Y, 1, col); x.globalAlpha = .55 * dim; ui.ruler(x, { x: xa, y: Y, len: xb - xa, off: xa - C.x0, step: 12, major: 10, s: 4, l: 9, col }); [[C.x0, 76.16, '0.000', 'l'], [C.x1, 76.16, '0.000', 'r'], [eq.x, 76.24, 'Δ 0.000', 'c']].forEach(([X, T, s, al]) => { const d = t - T; if (d < 0) return; const q = E.outExpo(clamp(d / .08)); x.globalAlpha = dim; x.fillStyle = col; const y0 = Y - 24 * (1 - q); x.beginPath(); x.moveTo(X, y0 + 9); x.lineTo(X - 5, y0 - 5); x.lineTo(X + 5, y0 - 5); x.closePath(); x.fill(); mono(x, decode(s, clamp(d / .16), t, { seed: X }), X, Y + 34, { size: 14, align: al, color: col, a: .85, track: .12 }); }); }
        }
        // 填不满：十格空字框贴在缝上沿，字落进七格，末三格一直空着
        const T7 = T2.slice(0, 7), n = T7.filter(q => t >= q).length;
        for (let i = 0; i < NB; i++) { const on = inv(76.34 + i * .012, 76.40 + i * .012, t); if (on <= 0) continue; const X = SL.X0 + i * BOX, at = i < 7 ? T7[i] : 77.21 + (i - 6) * .142, bl = kick(t, at, .3, 1.4), nx = i === n && i < NB ? .5 : 0; x.globalAlpha = on * Math.min(1, (i < n ? .50 : .62) + bl * .4 + nx * .2); x.strokeStyle = col; x.lineWidth = 1.5; const e = (1 - E.outExpo(on)) * 16; x.strokeRect(X + .75 - e, rowY - BOX / 2 + .75 - e, BOX - 1.5 + 2 * e, BOX - 1.5 + 2 * e); mono(x, String(i + 1).padStart(2, '0'), X + 9, rowY - BOX / 2 + 18, { size: 11, color: col, a: i < n ? .5 : .8 }); }
        lyric(x, t, { id: 'f2', from: 0, to: 7, cells: line('f2').chars.slice(0, 7).map((c, i) => ({ c, i, k: 1, x: SL.X0 + (i + .5) * BOX, y: rowY + 5, w: BOX, h: BOX - 10 })), size: 104, sx: .92, weight: 600, color: col, boxColor: col, life: .05, pad: 0, pop: 0, per: (c, d) => ({ dy: d < 0 ? 0 : -58 * (1 - E.outExpo(clamp(d / .10))), nobox: 1 }) });
        const ca = inv(76.44, 76.52, t); if (ca > 0) { const X = SL.X0 + NB * BOX + 34, nn = String(n).padStart(2, '0'), jm = T7.reduce((m, q) => Math.max(m, kick(t, q, .1, 2)), 0); x.globalAlpha = ca; serif(x, nn, X, rowY + 8 - 7 * jm, { size: 138, weight: 200, color: col, track: -.05, sx: .9 }); mono(x, '/ 10', X + 136, rowY + BOX / 2 - 8, { size: 20, color: col, a: .8 }); ui.ln(x, X + 137, rowY - BOX / 2 + .5, X + 214, rowY - BOX / 2 + .5, 1, col); x.fillStyle = col; x.fillRect(X + 137, rowY - BOX / 2 - 1, 77 * n / 10, 4); }
      });
      // 边角：缩小的本画幅与当下缝高、归零的彩度、爬行读数
      const c2 = '#8c8c8c', fa = 1 - inv(OPEN, 77.5, t); x.globalAlpha = .85 * fa; x.strokeStyle = c2; x.lineWidth = 1; x.strokeRect(236.5, 958.5, 80, 45); x.fillStyle = '#d8d8d8'; x.fillRect(237, 981 - h / 24, 79, h / 12); mono(x, 'SLIT', 330, 972, { size: 12, color: c2 }); mono(x, `${String(Math.round(h * 2)).padStart(4, '0')} / 1080`, 330, 1003, { size: 12, color: c2 });
      mono(x, 'SAT', 1684, 972, { size: 12, color: c2, align: 'r' }); mono(x, '0.000', 1684, 1003, { size: 12, color: c2, align: 'r' }); mono(x, 'Z', 1560, 972, { size: 12, color: c2, align: 'r' }); mono(x, cz.toFixed(3), 1560, 1003, { size: 12, color: c2, align: 'r' });
    });
    rings(g, KN.map((k, i) => { const d = t - k; return d < 0 || d > 1.9 ? null : { r: 640 * d + 8, k: Math.pow(1 - d / 1.9, 1.15), e: .42, s: i + 1 }; }).filter(Boolean), h);
    P.y += 5 * kf(t, [[KN[0], 0], [KN[0] + .03, 1], [KN[0] + .10, 1], [KN[0] + .22, 0]]) + 4 * kf(t, [[KN[1], 0], [KN[1] + .03, 1], [KN[1] + .10, 1], [KN[1] + .22, 0]]);
  }
};
/* ============================== F2 ============================== */
const CELL = 96, GX = 1446, GY = 152, cellAt = (c, r) => [GX + CELL * (c + .5), GY + CELL * (r + .5)], LOCK = 77.96;
/** 空日历格：四列，上下出血；「笼」占并格 */
function calendar(x) {
  x.translate(0, 0); x.strokeStyle = 'rgba(0,0,0,.42)'; x.lineWidth = 1; for (let c = 0; c <= 4; c++) ui.ln(x, 8.5 + c * CELL, 0, 8.5 + c * CELL, 1000, c % 4 ? 1 : 1.6); for (let r = -1; r <= 9; r++) { const y = 80.5 + r * CELL; r === 1 ? (ui.ln(x, 8, y, 8 + CELL, y, 1), ui.ln(x, 8 + 3 * CELL, y, 8 + 4 * CELL, y, 1)) : ui.ln(x, 8, y, 8 + 4 * CELL, y, 1); }
  x.clearRect(8 + CELL + 1, 81, 2 * CELL - 1, 2 * CELL - 1); for (let r = -1; r < 9; r++) for (let c = 0; c < 4; c++) { if ((r === 0 || r === 1) && (c === 1 || c === 2)) continue; mono(x, String(((r + 1) * 4 + c) % 31 + 1).padStart(2, '0'), 8 + c * CELL + 8, 80 + r * CELL + 18, { size: 11, color: '#000', a: .46 }); }
  x.lineWidth = 2; x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeRect(9 + CELL, 81, 2 * CELL - 1, 2 * CELL - 1);
}
/** 空表盘：无针 */
const dialArt = x => { x.translate(512, 512); x.strokeStyle = '#000'; ui.ring(x, 0, 0, 486, 5, '#000'); ui.ring(x, 0, 0, 470, 1.6, '#000'); ui.ticks(x, 0, 0, 458, { n: 60, major: 5, s: 20, l: 48, w: 4, col: '#000' }); ui.ticks(x, 0, 0, 458, { n: 12, major: 3, s: 48, l: 66, w: 10, col: '#000' }); ui.ring(x, 0, 0, 7, 3, '#000'); };
const gridArt = x => { x.strokeStyle = '#000'; for (let i = 0; i <= 7; i++) ui.ln(x, 6 + i * 144, 6, 6 + i * 144, 726, i % 7 ? 2.4 : 5); for (let i = 0; i <= 5; i++) ui.ln(x, 6, 6 + i * 144, 1014, 6 + i * 144, i % 5 ? 2.4 : 5); for (let i = 0; i < 31; i++) mono(x, String(i + 1), 24 + ((i + 3) % 7) * 144, 44 + Math.floor((i + 3) / 7) * 144, { size: 26, color: '#000' }); };
const FAR = [[0, -2.62, 1.46, 1.42, -3.2], [0, -2.25, 1.46, 1.42, -6.6], [0, -1.86, 1.46, 1.42, -11], [0, -1.42, 1.46, 1.42, -17], [0, -1.0, 1.46, 1.42, -25], [1, 1.62, 1.52, 1.30, -7.4], [1, 1.46, 1.52, 1.30, -12.5], [1, 1.2, 1.52, 1.30, -20]];   // 左一列空表盘、右一列空日历格，各自排成纵深
const F2 = {
  id: 'F2', t0: 77.66, t1: 79.46, art: ['H01'],
  render(g, t, s) {
    const wh = go(t, 79.12, 79.46, 0, 1, E.inQuad), hit = kick(t, LOCK, .34, 2), fz = t < LOCK ? t : Math.max(LOCK, t - .10), P = g.post; P.lb = kf(t, [[77.66, 300], [77.86, LB, E.outExpo]]); P.vig = lerp(.16, .34, wh); P.vigR = lerp(.56, .44, wh); P.grain = lerp(.05, .06, wh); P.bloom = lerp(.34, .35, wh); P.thr = lerp(1.0, .92, wh); P.exp = 1 - .30 * kick(t, LOCK, .10, 1);
    const cg = cage(g), A = getArt('H01'), rot = -.115 + (fz - 77.66) * .118 + wob(t - LOCK, 15, 13) * .020, door = t < LOCK ? -.80 * (1 - E.inCubic(inv(77.70, LOCK, t))) : 0, d = lerp(5.66, 5.40, E.sine(s.u)), hx = wob(t - LOCK, 19, 15) * .008;
    // 进度弧：一口气一圈，换气即退空
    const ph = t < 77.75 ? 0 : t < 78.95 ? 1 : 2, N = [7, 6, 11][ph], T = [T2.slice(0, 7), T2.slice(7), T3][ph]; let p = 0; T.forEach((q, i) => { p = lerp(p, (i + 1) / N, E.outExpo(inv(q, q + .14, t))); }); const back = ph === 0 ? 0 : ph === 1 ? 1 - E.outExpo(inv(77.75, 77.89, t)) : 1 - E.outExpo(inv(78.95, 79.07, t)); if (ph && back > .004) p = back; const gh = ph === 0 ? 0 : (ph === 1 ? kick(t, 77.75, .62, 1.3) : kick(t, 78.95, .5, 1.2));
    const warm = .92 + .10 * Math.sin(t * 5.2) + .85 * kick(t, LOCK, .5, 2.2);
    cg.set({ rot, door, prog: [0, p], ghost: [1, gh], warm, x: lerp(.05, -.05, s.u) + hx, d, cx: 822, hy: 700, face: [822, 470, 92, 118] });
    cg.floor(g, A);
    // 远处空表盘与空日历格，一层层退远
    const di = g.still('f2.dial', 1024, 1024, dialArt), gr = g.still('f2.grid', 1020, 732, gridArt); [...FAR].reverse().forEach(([k, X, Y, R, Z]) => { const z = Z - (t - 77.66) * .55, [x, y, u] = cg.px(X, Y, z), w = R * 2 * u, f = clamp(1.15 + z / 27); g.tex(k ? gr : di, { x, y, w, h: k ? w * .7176 : w, a: .17 * f + .02 }); });
    cg.render(g, A);
    // 怀中微光在空气里的一层暖
    const [hx0, hy0] = cg.px(.131, CG.HEAD - 834 / CG.S, 0); g.gen('vec2 q=(P-uH.xy)/vec2(1.,1.06);float d=length(q);float a=exp(-d*d/(uH.z*uH.z))*uH.w;o=vec4(vec3(1.,.58,.53)*a,0.);', { uH: [hx0, hy0, 170, .10 * warm] }, 'screen', 'f2.glow');
    // 右侧日历：当句两列、新句写进左侧空格
    const dead0 = go(t, 77.75, 77.95, 0, 1), dead1 = go(t, 78.95, 79.10, 0, 1), sl = lerp(5, -5, s.u); g.save(); g.translate(sl, 0);
    g.tex(g.still('f2.calendar', 400, 1000, calendar), { x: GX - 8, y: GY - 80, ax: 0, ay: 0, w: 400, h: 1000, a: .86 });
    g.ink(x => {
      const ink = '#0b0b0b', put = (id, from, to, c, r0, dead) => lyric(x, t, { id, from, to, cells: [...line(id).chars.slice(from, to)].map((ch, i) => { const [X, Y] = cellAt(c, r0 + i); return { c: ch, i, k: 'っゃに'.includes(ch) ? .86 : 1, x: X, y: Y, w: 78, h: 78 }; }), size: 82, dir: 'v', color: G(lerp(.045, .56, dead)), boxColor: ink, pad: .06, life: .3 });
      put('f2', 0, 7, 3, 0, dead0); put('f2', 8, 13, 2, 2, dead1); put('f3', 0, 4, 0, 2, 0);
      // 「笼」：并格整格涂黑，字留白——被关进格子里
      const k = t - LOCK, [bx, by] = [GX + 2 * CELL, GY + CELL]; if (k > -.06) { const q = k < 0 ? 0 : E.outExpo(clamp(k / .12)), h = 96 * lerp(.62, 1, q) - 5; x.fillStyle = k < 0 ? 'rgba(0,0,0,0)' : G(lerp(.035, .52, dead1)); x.fillRect(bx - h, by - h, 2 * h, 2 * h); if (k >= .0) serif(x, '笼', bx, by, { size: 172 * lerp(1.22, 1, q), weight: 900, align: 'c', color: G(lerp(.97, .80, dead1)) }); if (k < .5) { const e = E.outQuart(clamp((k + .06) / .5)); x.globalAlpha = (1 - e) * .9; x.strokeStyle = ink; x.lineWidth = 2.2; const R = 96 + 90 * e; x.strokeRect(bx - R, by - R, 2 * R, 2 * R); x.globalAlpha = 1; } }
    }); g.restore();
    // 左：起点旁的进度与闭合计数
    const [lx, ly] = cg.px(-.99, CG.HR + .03, 0), sung = T.filter(q => t >= q).length;
    g.ink(x => {
      const X = 92, Y = Math.round(ly) + .5; ui.ln(x, X, Y, lx - 8, Y, 1, 'rgba(0,0,0,.55)'); ui.ln(x, lx - 8.5, Y - 9, lx - 8.5, Y + 9, 1.5, '#0b0b0b');
      const nn = (ph && back > .3) ? 0 : sung; serif(x, String(nn).padStart(2, '0'), X - 2, Y - 30, { size: 46, weight: 200, color: '#0b0b0b', track: -.04 }); mono(x, '/ ' + String(N).padStart(2, '0'), X + 56, Y - 14, { size: 13, color: '#0b0b0b', a: .6 });
      const full = t >= LOCK, bl = kick(t, LOCK, .2, 1); if (bl > 0) { x.fillStyle = '#0b0b0b'; x.fillRect(X - 6, Y + 13, 92, 24); } mono(x, full ? '60 / 60' : '59 / 60', X, Y + 30, { size: 14, weight: 700, color: bl > 0 ? '#fff' : '#0b0b0b', a: .9 });
      // 门闩：冷白十字闪 + 外扩墨框
      const k = t - LOCK; if (k > -.02 && k < .42) { const a = (CG.DOOR[0] - .4) * TAU / 60 + rot, [qx, qy] = cg.px(Math.sin(a), .925, Math.cos(a)), e = E.outQuart(clamp((k + .02) / .42)); x.globalAlpha = (1 - e); x.strokeStyle = '#0b0b0b'; x.lineWidth = 2.5; for (const m of [0, .35]) { const R = 16 + 120 * Math.max(0, e - m * .4); x.strokeRect(qx - R, qy - R, 2 * R, 2 * R); } }
    });
    const k = t - LOCK; if (k >= 0 && k < .2) { const a = (CG.DOOR[0] - .4) * TAU / 60 + rot, [qx, qy] = cg.px(Math.sin(a), .925, Math.cos(a)); g.gen('vec2 q=abs(P-uXf.xy);float h=exp(-q.y*.55)*exp(-q.x*uXf.z)+exp(-q.x*.55)*exp(-q.y*uXf.z*1.5)+exp(-dot(q,q)*.0045)*1.1;o=vec4(vec3(h)*uXf.w,0.);', { uXf: [qx, qy, .0062, 2.4 * Math.pow(1 - k / .2, 1.6)] }, 'add', 'f2.x'); }
    g.shake([[LOCK, 9, .26, 1.2]]);
    // 尾：地面升起轻烟
    if (t > 79.02) { const M = murk(g), q = Math.pow(inv(79.02, 79.46, t), 1.7), w = [lerp(-.60, 1.55, q), lerp(0, -.95, q * q), lerp(1.35, 0, q)]; M.field({ t, level: .34, slope: .62, white: w }); M.lit({ w: [0, 0, 0, 1], light: LIT, c0: G(.56), c1: G(.36), beam: { k: .36 }, amb: .62, dens: 6, abs: 1.6 }); }
  }
};
/* ============================== F3 ============================== */
const RY = 572, B1 = [612, 452, 292], B2 = [1694, 452, 104];
/** 「完美」图纸：一次画成的静态线稿（白线透明底，2 倍精度） */
function plan(x) {
  x.scale(1.5, 1.5); const w = '#ffffff', L = (a, b, c, d, lw, al, dash) => { x.globalAlpha = al; x.setLineDash(dash || []); ui.ln(x, a, b, c, d, lw, w); x.setLineDash([]); }, R = (cx, cy, r, lw, al, a0, a1) => { x.globalAlpha = al; ui.ring(x, cx, cy, r, lw, w, a0, a1); }, M = (s, a, b, o = {}) => mono(x, s, a, b, { size: 11, color: w, a: .62, ...o });
  // 对位方格 + 大格十字
  x.globalAlpha = .07; ui.grid(x, 0, 92, 1920, 1000, 40, 1, w); x.globalAlpha = .13; ui.grid(x, 0, 92, 1920, 1000, 200, 1, w); x.globalAlpha = .5; ui.crossGrid(x, 200, 292, 1800, 1000, 200, 7, 1, w);
  // 图幅边框分区
  for (let i = 0; i < 12; i++) { L(160 * i, 128, 160 * i, 142, 1, .5); M(String.fromCharCode(65 + i), 160 * i + 80, 141, { align: 'c', size: 10, a: .45 }); }
  const [ax, ay, ar] = B1, [bx, by, br] = B2, cs = (a, r = ar, X = ax, Y = ay) => [X + Math.cos(a) * r, Y + Math.sin(a) * r];
  // 中心线（点划）与两圆外公切线
  L(60, ay, 1880, ay, 1, .55, [26, 6, 4, 6]); L(ax, 128, ax, 960, 1, .5, [26, 6, 4, 6]); L(bx, 250, bx, 760, 1, .45, [18, 5, 3, 5]);
  const D = bx - ax, th = Math.asin((ar - br) / D), n = s => [Math.sin(th), s * Math.cos(th)]; for (const s of [-1, 1]) { const [nx, ny] = n(s), p = [ax + nx * ar, ay + ny * ar], q = [bx + nx * br, by + ny * br], ex = 1.13; L(p[0], p[1], q[0], q[1], 1.6, .9); L(q[0], q[1], p[0] + (q[0] - p[0]) * ex, p[1] + (q[1] - p[1]) * ex, 1, .3); L(ax, ay, p[0], p[1], 1, .35); L(bx, by, q[0], q[1], 1, .35); x.globalAlpha = 1; for (const P of [p, q]) { x.fillStyle = '#0c0c0c'; x.beginPath(); x.arc(P[0], P[1], 4.5, 0, TAU); x.fill(); R(P[0], P[1], 4.5, 1.4, .95); } }
  // 大圆：主圈、刻度环、内接十二边形与全部对角线
  R(ax, ay, ar, 2.6, 1); R(ax, ay, ar + 7, .8, .5); R(ax, ay, ar + 34, 1, .55); x.globalAlpha = .62; ui.ticks(x, ax, ay, ar + 34, { n: 360, major: 10, s: 6, l: 15, w: .8, col: w }); x.globalAlpha = 1; ui.ticks(x, ax, ay, ar + 34, { n: 36, major: 3, s: 15, l: 22, w: 1.2, col: w });
  for (let i = 0; i < 36; i++) { const a = i * 10 * Math.PI / 180, [X, Y] = cs(a - Math.PI / 2, ar + 46); x.save(); x.translate(X, Y); x.rotate(a); M(String(i * 10).padStart(3, '0'), 0, 3, { align: 'c', size: 8.5, a: i % 3 ? .4 : .8 }); x.restore(); }
  const V = [...Array(12)].map((_, i) => cs(i * TAU / 12 - Math.PI / 2)); for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) { const d = Math.min(j - i, 12 - j + i); L(...V[i], ...V[j], d === 1 ? 1.5 : d === 2 ? 1.3 : .7, d === 1 ? .95 : d === 2 ? .7 : d === 6 ? .34 : .22); }
  for (const r of [Math.cos(Math.PI / 12), Math.cos(Math.PI / 6), .5, Math.cos(5 * Math.PI / 12)]) R(ax, ay, ar * r, r === .5 ? 1.3 : .8, r === .5 ? .8 : .4); V.forEach(([X, Y], i) => { x.globalAlpha = 1; x.fillStyle = '#0c0c0c'; x.beginPath(); x.arc(X, Y, 4, 0, TAU); x.fill(); R(X, Y, 4, 1.3, 1); });
  x.globalAlpha = 1; ui.cross(x, ax, ay, 26, 6, 1.6, w); R(ax, ay, 3, 1.4, 1); R(ax, ay, 92, 1, .6, -Math.PI / 2, -Math.PI / 2 + TAU / 12); M('30°00′00″', ax + 30, ay - 98, { size: 11, a: .8 });
  // 小圆
  R(bx, by, br, 2.4, 1); R(bx, by, br + 18, .9, .6); x.globalAlpha = .7; ui.ticks(x, bx, by, br + 18, { n: 120, major: 10, s: 6, l: 14, w: .9, col: w }); const U = [...Array(6)].map((_, i) => cs(i * TAU / 6 - Math.PI / 2, br, bx, by)); for (let i = 0; i < 6; i++) { L(...U[i], ...U[(i + 1) % 6], 1.4, .9); L(...U[i], ...U[(i + 2) % 6], .9, .45); L(...U[i], ...U[(i + 3) % 6], .7, .3); } R(bx, by, br * .5, 1, .6); x.globalAlpha = 1; ui.cross(x, bx, by, 16, 4, 1.4, w); M('Ø208.000', bx + 92, by + 126, { size: 11.5, a: .85 }); M('−0.000', bx + 92, by + 141, { size: 10 });
  // 尺寸线
  const arr = (X, Y, a, s = 9) => { x.save(); x.translate(X, Y); x.rotate(a); x.globalAlpha = .9; x.fillStyle = w; x.beginPath(); x.moveTo(0, 0); x.lineTo(-s * 1.5, s * .32); x.lineTo(-s * 1.5, -s * .32); x.closePath(); x.fill(); x.restore(); };
  const dimV = (X, y0, y1, s) => { L(X, y0, X, y1, 1, .7); arr(X, y0, -Math.PI / 2); arr(X, y1, Math.PI / 2); x.save(); x.translate(X - 7, (y0 + y1) / 2); x.rotate(-Math.PI / 2); M(s, 0, 0, { align: 'c', size: 13, a: .95 }); x.restore(); };
  L(ax, ay - ar, 196, ay - ar, 1, .35); L(ax, ay + ar, 196, ay + ar, 1, .35); dimV(210, ay - ar, ay + ar, 'Ø584.000 ±0.000');
  L(ax, ay, ax, 200, 1, .3); L(bx, by - br, bx, 300, 1, .3); { const Y = 318; L(ax + ar * .62, Y, bx, Y, 1, .0); }
  // 形位公差框 + 引线
  const gd = (X, Y, sym, cells) => { const h = 30; let W = 34; x.globalAlpha = .95; x.strokeStyle = w; x.lineWidth = 1.3; x.strokeRect(X, Y, 34, h); const cx = X + 17, cy = Y + 15; if (sym === 'pos') { R(cx, cy, 7, 1.3, 1); ui.cross(x, cx, cy, 11, 0, 1.3, w); } else if (sym === 'round') R(cx, cy, 8, 1.4, 1); else if (sym === 'conc') { R(cx, cy, 8.5, 1.3, 1); R(cx, cy, 4, 1.3, 1); } else if (sym === 'perp') { L(cx - 9, cy + 8, cx + 9, cy + 8, 1.4, 1); L(cx, cy + 8, cx, cy - 9, 1.4, 1); } else if (sym === 'par') { L(cx - 7, cy + 8, cx - 1, cy - 8, 1.4, 1); L(cx + 1, cy + 8, cx + 7, cy - 8, 1.4, 1); }
    for (const c of cells) { const cw = 16 + c.length * 8.6; x.globalAlpha = .95; x.strokeRect(X + W, Y, cw, h); M(c, X + W + cw / 2, Y + 20, { align: 'c', size: 13, a: 1 }); W += cw; } return X + W; };
  gd(70, 176, 'pos', ['Ø0.000', 'A', 'B']); gd(70, 214, 'round', ['0.000']); gd(70, 252, 'conc', ['0.000', 'A']); x.globalAlpha = .7; ui.poly(x, [[196, 229], [292, 229], [ax - ar * .80, ay - ar * .60]]); x.lineWidth = 1; x.stroke(); arr(ax - ar * .80, ay - ar * .60, .5);
  gd(980, 176, 'perp', ['0.000', 'B']); x.globalAlpha = .6; ui.poly(x, [[980, 191], [930, 191], [842, 262]]); x.stroke(); arr(842, 262, 2.46);
  // 竖列读数
  ['X 0612.000', 'Y 0452.000', 'R 0292.000', 'N 12', 'Δ 0.000'].forEach((s, i) => M(s, 960, 238 + i * 17, { size: 11, a: .55 }));
  x.globalAlpha = .28; ui.hatch(x, 1840, 128, 80, 860, 9, -Math.PI / 4, 1, w); L(1840, 128, 1840, 990, 1.4, .7);
}
/** 钢直尺：顶面受光 + 正面刻度 */
function steelRule(x, W, H) {
  const g0 = x.createLinearGradient(0, 0, 0, 12); g0.addColorStop(0, '#fff'); g0.addColorStop(.25, '#b9b9b9'); g0.addColorStop(1, '#7c7c7c'); x.fillStyle = g0; x.fillRect(0, 0, W, 12);
  const g1 = x.createLinearGradient(0, 12, 0, H); g1.addColorStop(0, '#5a5a5a'); g1.addColorStop(.12, '#383838'); g1.addColorStop(.8, '#262626'); g1.addColorStop(1, '#0c0c0c'); x.fillStyle = g1; x.fillRect(0, 12, W, H - 12);
  for (let i = 0; i < 900; i++) { x.globalAlpha = .05 * h1(i); x.fillStyle = h1(i + 7) > .5 ? '#fff' : '#000'; x.fillRect(h1(i * 3.3) * W, 12 + h1(i * 7.1) * (H - 14), 60 + 400 * h1(i * 1.9), 1); } x.globalAlpha = 1; x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, W, 1.2); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, 12, W, 1);
  for (let i = 0; i <= W / 8; i++) { const X = i * 8 + .5, l = i % 10 === 0 ? 17 : i % 5 === 0 ? 12 : 7; x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(X + 1, 14, 1, l); x.fillStyle = '#e4e4e4'; x.globalAlpha = i % 10 ? .75 : 1; x.fillRect(X, 14, 1, l); x.globalAlpha = 1; } for (let i = 0; i <= W / 80; i++) mono(x, String(i * 10), i * 80 + 5, H - 5, { size: 11, color: '#d8d8d8', a: .9 });
}
const PUFF = [[440, 610, 360], [300, 230, 350], [760, 300, 380], [1010, 470, 330], [1690, 440, 370]];
/** 读烟贴图的线稿着色：烟边抖动 → 晕开错位出重影 → 被吞没 */
const SMUDGE = `vec4 d=textureLod(tD,vec2(scr.x/1920.,1.-scr.y/1080.),0.);float e=1.-exp(-(d.g*3.6+d.a*4.+d.r*.35));float j=S(.02,.45,e);
 vec2 w=vec2(vn(scr*.021+vec2(0.,uK.x*3.))-.5,vn(scr*.021+vec2(31.,uK.x*3.))-.5);vec2 hf=vec2(vn(scr*vec2(.004,.22)+uK.x*9.)-.5,0.);vec2 of=(w*vec2(24.,38.)+hf*16.)*j*uK.zw;
 vec4 s0=texture(tMap,uv+of,-.8+j*3.2),s1=texture(tMap,uv+of*1.9+vec2(9.,-6.)*j*uK.zw,j*3.),s2=texture(tMap,uv-of*1.4+vec2(-7.,13.)*j*uK.zw,j*4.);
 vec4 q=s0*(1.-.35*j)+(s1*.42+s2*.36)*j;`;
const F3 = {
  id: 'F3', t0: 79.46, t1: 81.56, art: ['M13'],
  render(g, t, s) {
    g.post.lb = LB; g.post.sat = 0; g.post.vig = .34; g.post.vigR = .44; g.post.grain = .06; g.post.bloom = .35;
    const M = murk(g), z = 1.004 + .030 * E.sine(s.u), ox = lerp(14, -16, s.u);
    const lv = kf(t, [[79.46, .34], [80.21, .42], [80.97, .66, E.lin], [81.30, .84, E.lin], [81.56, 1.0, E.inQuad]]), out = go(t, 81.24, 81.52, 0, 1, E.inQuad);
    const puffs = PUFF.map(([x, y, r], i) => { const q = t - T3[5 + i]; return { x: x + q * 14, y: y - q * 46, r: r * (.3 + .7 * E.outQuart(clamp(q / .36))) * (1 + q * .25), k: .92 * clamp(q / .07) }; });
    const opening = t < 80.4, fr = go(t, 79.44, 79.93, 1.55, -1.5, k => Math.pow(k, 1.45));
    M.field({ t, level: lv, slope: .62, puffs, white: opening ? [fr, -.95, 0] : [lerp(-1, 1.75, out), 0, .55], hole: { x: 1290, y: 520, rx: lerp(300, 60, out), ry: lerp(520, 100, out) } });
    const beam = { x: 2230, y: -390, ang: 2.47, half: .20, k: 2.5 };
    // 墙：深铅灰，光束斜切落下一片亮
    g.gen(`uniform vec4 uB; void main(){vec2 p=P;float n=fbm(p*.006)*.6+vn(p*.6)*.16+vn(p*.13)*.2;vec2 q=p-uB.xy;float a=(atan(q.y,q.x)-uB.z)/uB.w;float b=S(1.,.72,abs(a))*(.72+.28*vn(vec2(a*34.,3.)))*exp(-length(q)*.00040);float v=.030+.024*n+b*.40*(.66+.68*n);v*=mix(1.,.10,S(540.,960.,p.y));o=vec4(vec3(v),1.);}`, { uB: [beam.x, beam.y, beam.ang, beam.half] }, 'none', 'f3.wall');
    g.cam2({ cx: 1180, cy: 540, x: ox, z }, () => {
      const pl = g.still('f3.plan', 2880, 1620, plan);
      g.tex(pl, { w: 1920, h: 1080, x: 960, y: 540, u: { tD: M.tex, uK: [t, 0, 1 / 1920, 1 / 1080] }, uv: '', fx: SMUDGE + 'float dep=mix(1.,.16,S(540.,900.,scr.y));float lt=.60+.62*S(1500.,200.,distance(scr,vec2(1500.,120.)));float v=(1.-S(.40,.90,e))*dep*lt;c=q.rgb*v;a=q.a*v;' });
      const rl = g.still('f3.rule', 1920, 46, steelRule);
      for (const [y, k, sc] of [[900, .10, .86], [752, .24, .93]]) g.tex(rl, { x: 960, y, ay: 0, w: 1920, h: 46, s: sc * 1.2, mul: [k, k, k], blur: [0, 1.5] });
    });
    M.lit({ w: [1, 0, 0, 0], light: LIT, c0: G(.01), c1: G(.60), beam: { ...beam, k: 1.7 }, amb: .07, dens: 2.4 });
    M.lit({ w: [0, 1, 0, 0], light: LIT, c0: G(.015), c1: G(.94), beam, amb: .20, dens: 5.2, abs: 2.8 });
    g.cam2({ cx: 1180, cy: 540, x: ox * 1.25, z }, () => {
      const rl = g.still('f3.rule', 1920, 46, steelRule); g.gen('uniform float uY;void main(){float d=(P.y-uY);float a=S(0.,6.,d)*exp(-max(d,0.)*.05)*.8;o=vec4(0.,0.,0.,a);}', { uY: RY + 36 }, 'over', 'f3.rsh');
      g.tex(rl, { x: 960, y: RY - 10, ay: 0, w: 1920, h: 46, s: 1.06, fx: 'float k=.34+.85*S(1350.,150.,distance(scr,vec2(1560.,560.)));c*=k;' });
      g.art('M13', { pin: [716, 1004], x: 1300, y: RY, s: .430, sat: 0, exp: 1.10, con: 1.12, grad: { p: [1420, 160, 1180, 930], a: [1.12, 1.12, 1.12], b: [.36, .36, .36] }, rim: { c: '#ffffff', w: 9, k: .95, dir: [.9, -.55] }, rim2: { c: '#8d8d8d', w: 7, k: .5, dir: [-.6, .7] }, shadow: { x: -74, y: 44, b: 40, a: .62 } });
    });
    // 右上精度读数：随烟一路跌落，自己也被熏得错位
    const pr = kf(t, [[80.21, 99.998], [80.28, 98.41, E.outQuad], [80.36, 97.9], [80.44, 91.26, E.outQuad], [80.51, 90.1], [80.6, 78.53, E.outQuad], [80.66, 76.9], [80.75, 61.07, E.outQuad], [80.81, 58.8], [80.9, 40.62, E.outQuad], [80.97, 37.3], [81.1, 21.48, E.outQuad], [81.56, 3.17, E.lin]]), dv = (99.998 - pr) * .0731, sick = clamp((100 - pr) / 80);
    g.ink(x => {
      const R = 1806, col = G(.93), ds = pr.toFixed(3).padStart(6, '0'), cs = layout({ text: ds, x: R - 34, y: 212, size: 84, weight: 200, align: 'r', track: -.035, sx: .86 });
      mono(x, 'PRECISION', R - 34, 160, { size: 13, align: 'r', color: col, a: .62, track: .32 }); serif(x, '%', R, 190, { size: 26, weight: 400, align: 'r', color: col, a: .7 });
      cs.forEach((c, i) => { const live = pr < 99.99 && i > 2, dy = live ? (h2(Math.floor(t * 30), i) - .5) * 5 * sick : 0; x.save(); x.globalAlpha = 1; x.fillStyle = col; x.translate(c.x, c.y + dy); x.font = font(84, 200); x.textAlign = 'center'; x.scale(.86, 1); x.fillText(c.c, 0, 84 * .38); x.restore(); });
      // 公差带：指针滑出界外，偏差值随之浮现
      const X0 = R - 300, X1 = R, Y = 286, zx = lerp(X0, X1, .5), px = lerp(zx, X1 + 6, E.outQuad(clamp(dv / 7.2))) + (pr < 99.99 ? n1(t * 22, 4) * 5 * sick : 0);
      x.globalAlpha = .55; ui.ruler(x, { x: X0, y: Y, len: 300, step: 7.5, major: 10, s: 5, l: 11, col, base: true }); x.globalAlpha = .9; x.fillStyle = col; x.fillRect(zx - 15, Y - 5, 30, 3); x.beginPath(); x.moveTo(px, Y - 2); x.lineTo(px - 6, Y - 14); x.lineTo(px + 6, Y - 14); x.fill();
      x.globalAlpha = .85; ui.ln(x, zx, Y - 9, px, Y - 9, 1.4, col); const da = clamp((99.99 - pr) / 1.2); mono(x, 'DEV', X0, 322, { size: 13, color: col, a: .5, track: .2 }); mono(x, da > 0 ? `+${dv.toFixed(3)} mm` : '±0.000 mm', R, 324, { size: 17, weight: 700, align: 'r', color: col, a: .45 + .5 * da });
    }, { u: { uK: [t, sick, 0, 0] }, fx: `vec2 b=vec2(vn(vec2(scr.y*.16,uK.x*17.))-.5,0.)*uK.y;float cut=step(.72,vn(vec2(scr.y*.07+3.,floor(uK.x*14.))))*uK.y;vec4 q=tx(uv+b*vec2(.010,0.)+vec2(cut*.012,0.))*.62;for(int i=1;i<7;i++){float f=float(i);vec2 o=vec2((vn(vec2(scr.x*.03+uK.x*2.,scr.y*.02+f))-.5)*.010*f*.5,f*.0042)*uK.y;q+=tx(uv+o)*.20*uK.y*(1.-f/7.5);}q+=tx(uv+b*.010)*.38*(1.-uK.y*.6);c=q.rgb;a=q.a;` });
    // 当句唱词：钢尺下、她身侧。「完全」有框有尺寸，「スモーキー」没有
    const TS = i => i === 4 || i === 10 ? .60 : 1, lo = { id: 'f3', x: 138, y: 700, size: 92, track: -.045, sx: .88, sizes: TS };
    const smk = E.outQuad(inv(80.97, 81.42, t));
    g.gen('uniform vec4 uR;void main(){vec2 q=(P-uR.xy)/uR.zw;o=vec4(0.,0.,0.,.62*exp(-dot(q,q)*1.5));}', { uR: [540, 700, 560, 92] }, 'over', 'f3.txsh');
    g.ink(x => { const cs = lyric(x, t, { ...lo, from: 0, to: 5, color: G(.97), life: .3 }); const a = clamp((t - 79.62) / .2) * .8 * (1 - clamp((t - 80.8) / .5)); if (a > 0) { x.globalAlpha = a; x.strokeStyle = G(.8); x.lineWidth = 1; for (const c of cs.slice(0, 4)) if (c.on) x.strokeRect(Math.round(c.x - c.w / 2) + .5, 653.5, Math.round(c.w) - 1, 92); const A = cs[0].x - cs[0].w / 2, B = cs[3].x + cs[3].w / 2; ui.ln(x, A, 764, B, 764, 1, G(.8)); ui.ln(x, A + .5, 750, A + .5, 770, 1); ui.ln(x, B - .5, 750, B - .5, 770, 1); mono(x, '4 × 92.000 = 368.000', (A + B) / 2, 780, { size: 11, align: 'c', color: G(.85) }); } });
    const cells = layout({ ...lo, chars: line('f3').chars });
    g.ink(x => { lyric(x, t, { ...lo, cells: cells.filter(c => c.i >= 5), chars: line('f3').chars, color: G(.97), life: .26 }); }, { u: { uK: [t, smk, 0, 0] }, fx: `if(uK.y>0.){vec2 w=vec2(vn(scr*.018+vec2(0.,uK.x*2.6))-.5,vn(scr*.018+vec2(17.,uK.x*2.6))-.5);vec4 q=t*(1.-.38*uK.y);float W=1.;for(int i=1;i<16;i++){float f=float(i)/15.;vec2 o=vec2((vn(vec2(scr.x*.012+3.,scr.y*.016+uK.x*1.8+f*2.))-.5)*.034*f,f*.052)*uK.y+w*.006*uK.y;q+=tx(uv+o)*.17*(1.-f)*(1.-f)*uK.y;}c=min(q.rgb,vec3(1.));a=min(q.a,1.);}` });
    M.lit({ w: [0, 0, 1, 0], light: LIT, c0: G(.03), c1: G(1), beam: { ...beam, half: .5, k: 1.2 }, amb: .14, dens: 1.5 });
    M.lit({ w: [0, 0, 0, 1], light: LIT, c0: G(.56), c1: G(.36), beam: { k: .36 }, amb: .62, dens: 6, abs: 1.6 });
  }
};
/* ============================== F4 ============================== */
const LAND = [1056, 540], TILT = .42, ART_S = .4586, FIG_X = 904, WIN = [240, 840], SCAR = [.89, .07, .165];   // 激光落点＝G1 锁扣；TILT 猩红细线的斜度；WIN 片窗上下缘
const COOL = { sat: .34, exp: 1.02, con: 1.10, mul: [.965, 1, 1.02] }, NORED = 'float rd=S(.02,.16,c.r-max(c.g,c.b));c=mix(c,vec3(luma(c))*vec3(.97,1.,1.02),rd);';
/** 片窗里的一格：冷灰空室里抱膝的同一个她（1920×960 虚拟画布） */
const cell = (g, id) => films(g).bake(g, id, () => {
  if (!getArt(id).ready) return false; const q = 1.6, x = 960 + (FIG_X - 960) * q, y = 480; g.gen(ROOM, {}, 'none', 'f4.room');
  g.art(id, { pin: [993, 778], x, y, s: ART_S * q, ...COOL, fx: NORED, shadow: { x: -36, y: 24, b: 34, a: .34 }, rim: { c: '#eef6f8', w: 7, k: .34, dir: [.8, -.6] } });
});
const ROOM = `void f4room(vec2 p,out vec4 o){float n=fbm(p*.0042);float v=.60+.13*exp(-pow(length((p-vec2(1240.,330.))/vec2(980.,560.)),2.))-.10*S(500.,960.,p.y)+(n-.5)*.05;float fl=S(690.,716.,p.y);v=mix(v,v*.90+.03,fl);v-=.17*exp(-pow((p.x-700.)/470.,2.)-pow((p.y-890.)/66.,2.))+.10*exp(-pow((p.x-900.)/330.,2.)-pow((p.y-900.)/30.,2.));o=vec4(vec3(v)*vec3(.965,1.,1.025),1.);}\nvoid main(){f4room(P,o);}`;
const offAt = t => kf(t, [[81.72, 0], [82.10, 1, E.ioCubic], [82.54, 1], [82.86, 1.5, E.inQuad], [83.06, 1.5], [83.16, 2, E.outCubic]]);
const line2 = (g, x, y, a, w, k, col = SCAR, blend = 'over') => g.gen('vec2 d=P-uL.xy;float q=abs(d.x*uL.w-d.y*uL.z);float a=S(uW.x*.5+.7,uW.x*.5-.7,q);o=vec4(uC.rgb*a*uC.a,a*uC.a*uW.y);', { uL: [x, y, Math.cos(a), Math.sin(a)], uW: [w, blend === 'over' ? 1 : 0], uC: [...col, k] }, blend, 'f4.line' + (blend === 'over' ? '' : '+'));
/** 冲进去以后的静定片格：上下胶片边 + 冷灰空室 + 深埋的 D03 */
function gate(g, t) {
  const wv = [n1(t * 9, 1) * 1.3, n1(t * 11, 2) * 1.6], fl = 1 + .022 * n1(t * 23, 5) - .03 * (h1(Math.floor(t * 24) + 3) > .86 ? 1 : 0), dk = 1 - .46 * E.outExpo(inv(83.955, 84.02, t)); g.save(); g.translate(...wv);
  g.gen(ROOM.replace('f4room(P,o);}', 'vec2 q=vec2(960.+(P.x-960.-uV.x)*1.6,480.+(P.y-540.-uV.y)*1.6);f4room(q,o);o.rgb*=uV.z*(1.-.22*S(.55,1.15,length((P-vec2(960.,540.))/vec2(1150.,620.))));}').replace('void f4room', 'uniform vec4 uV;void f4room'), { uV: [wv[0], wv[1], fl * dk, 0] }, 'none', 'f4.gate');
  g.art('D03', { pin: [993, 778], x: FIG_X, y: 540, s: ART_S, ...COOL, exp: COOL.exp * fl * dk, fx: NORED, shadow: { x: -24, y: 16, b: 24, a: .36 }, rim: { c: '#eef6f8', w: 5, k: .36 * dk, dir: [.8, -.6] } });
  // 片上的划痕、尘粒
  const fr = Math.floor(t * 24); g.ink(x => { x.strokeStyle = G(.95); for (let i = 0; i < 5; i++) { const X = h1(i * 7.7) * 1920 + n1(t * 3, i) * 8; if (h2(Math.floor(t * 8), i) > .45) { x.globalAlpha = .20 * h1(i + 3) * dk; ui.ln(x, X, 240, X, 840, 1); } } for (let i = 0; i < 7; i++) { const X = h2(fr, i) * 1920, Y = 250 + h2(fr, i + 20) * 580, r = .8 + 2.4 * h2(fr, i + 40) ** 3; x.globalAlpha = .55 * dk; ui.dot(x, X, Y, r, h2(fr, i + 60) > .4 ? G(.12) : G(.95)); } if (h1(fr) > .7) { x.globalAlpha = .5 * dk; x.strokeStyle = G(.1); x.lineWidth = 1.3; const X = h1(fr + 9) * 1800, Y = 300 + 480 * h1(fr + 5); x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + 30, Y - 40 * h1(fr + 2), X + 62, Y + 12); x.stroke(); } });
  // 上下胶片边：炭黑片基、齿孔只露一线
  g.gen('float y=min(P.y-uV.y-(540.-468.5),(540.+468.5)-P.y+uV.y);float n=vn(P*vec2(.012,.9))*.5+vn(P*vec2(.05,2.2))*.5;float win=S(-.8,.8,abs(P.y-540.-uV.y)-300.);float X=P.x-uV.x;vec2 q=vec2((fract(X/136.)-.5)*136.,y-42.5);float pd=sdBox(q,vec2(23.,24.8)-9.)-9.;float pf=S(.8,-.8,pd);vec3 c=vec3(.070,.078,.086)*(.82+.36*n);c+=vec3(.42,.80,.84)*exp(-max(pd,0.)*.06)*.26;c+=vec3(.62,.70,.74)*exp(-abs(abs(P.y-540.-uV.y)-301.5)*1.1)*.55;c+=vec3(.9,.97,1.)*.05*S(500.,0.,abs(X-1500.+(P.y-540.)*.4));c=mix(c,vec3(.60,.86,.885),pf);c*=mix(1.,uV.z,.85);float sh=S(330.,300.,abs(P.y-540.-uV.y))*0.;o=vec4(c*win,win);', { uV: [wv[0], wv[1], dk, 0] }, 'over', 'f4.rail');
  const cs = [...'とモノトニー'], T = T4.slice(8), W = 63, PIT = 534, cells = []; for (let r = -1; r < 4; r++) for (const [Y, of] of [[191, 210], [889, 6]]) cs.forEach((c, i) => cells.push({ c, i, k: 1, x: of + r * PIT + 60 + i * W, y: Y, w: W, h: 72 })); const now = T.filter(q => t >= q).length - 1;
  g.ink(x => { x.fillStyle = G(.36 * dk); for (let r = -1; r < 4; r++) for (const [Y, of] of [[191, 210], [889, 6]]) { const X = of + r * PIT - 22; x.beginPath(); x.moveTo(X - 14, Y - 15); x.lineTo(X + 10, Y); x.lineTo(X - 14, Y + 15); x.fill(); } lyric(x, t, { chars: cs, times: T, cells, size: 72, sx: .86, color: '#fff', life: .22, boxColor: G(.8), per: c => ({ color: G((c.i === now ? .86 : .56) * lerp(.7, 1, dk)) }) }); });
  g.restore(); return dk;
}
const F4 = {
  id: 'F4', t0: 81.56, t1: 84.26, art: ['M03', 'D03'],
  render(g, t, s) {
    const P = g.post; P.lb = LB; P.vig = .30; P.vigR = .5; P.grain = .056; P.bloom = .38; const DIZ = 82.86, IN = 83.06, F = films(g);
    if (t < 83.235) {
      const m0 = cell(g, 'M03'), d0 = cell(g, 'D03'), fr = t < IN ? m0 : d0, u = inv(81.56, DIZ, t), jam = t < DIZ ? 0 : 1, tt = Math.min(t, DIZ), sw = E.inCubic(inv(DIZ, 83.14, t)), rush = E.outExpo(inv(IN, 83.20, t)), tr = jam * Math.exp(-(t - DIZ) * 7), jx = tr * n1(t * 55, 3), jy = tr * n1(t * 55, 8);
      const bg = [.785, .805, .815], ax = F.axes(.50, .150)[0], off = offAt(t) + jx * .012, vel = clamp((offAt(t + .004) - offAt(t - .004)) / .008 / 60 * 1.5, 0, .6);
      const M = F.set('main', { w: 1, o: [0, -.02 + jy * .012, 0], yaw: .50, slant: .150, off, vel, len: 13, twist: [.02 * Math.sin(t * 1.3) + jy * .05, 0, .34 * E.outQuart(inv(DIZ, 82.96, t)) * (1 - rush) + .02, 1.1 + (t - DIZ) * 6 * jam], bend: [.05 * (1 - rush), .8, t * .5, .02 * (1 - rush)], cup: 1 - rush, asp: lerp(2, 3.4, rush), code: 1 - rush, frame: fr, axis: ax, bg });
      const far = 1 + 6 * rush, spin = [2.7 * sw, .42 * E.inQuad(inv(DIZ, 83.14, t))];
      F.set('back', { w: .66, o: [.4, .72, -2.9 - 2 * rush], yaw: -.42, slant: -.36, off: .31 + (tt - 81.56) * .34 + jx * .02, len: 20, twist: [.10, .06, .12, t * .4], bend: [.18, .5, 1 + t * .3, .05], fog: .50, frame: m0, axis: ax, swirl: spin, bg });
      F.set('front', { w: .165, o: [lerp(1.16, .70, inv(81.6, DIZ, t)) * far, .02, 1.52], yaw: -.18, slant: -.98, off: -(tt - 81.56) * .8, len: 7, twist: [.25, .5, .2, t], bend: [.06, 1.4, t, .03], fog: .10, frame: m0, axis: ax, swirl: [spin[0] * 1.1, spin[1]], bg });
      F.set('la', { w: .014, o: [-.2, .95, -1.7], yaw: .2, slant: -.13, len: 20, dash: 1, tint: [.36, .40, .42], fog: .35, axis: ax, swirl: spin, bg }); F.set('lb', { w: .05, o: [.4, -.86, -1.3], yaw: .3, slant: .33, len: 20, dash: 18, off: 0, tint: [.42, .46, .48], fog: .42, axis: ax, swirl: spin, bg }); F.set('lc', { w: .011, o: [lerp(-1.05, -.86, u) * far, .05, 1.25], yaw: 0, slant: .74, len: 12, dash: 1, tint: [.20, .22, .24], fog: .0, axis: ax, swirl: spin, bg });
      // 机位：绕主胶卷慢漂带侧滚 → 目眩侧滚晃动 → 冲进正中一格
      const cam = this.cam ||= new THREE.PerspectiveCamera(40, 16 / 9, .05, 60), ya = lerp(-.085, .075, u) + jx * .02, d = lerp(3.42, 3.20, E.sine(u)), a = new THREE.Vector3(Math.sin(ya) * d, .16 + jy * .03, Math.cos(ya) * d), b = M.dz.clone().multiplyScalar(540 / Math.tan(20 * Math.PI / 180) * FM.WH / (WIN[1] - WIN[0])), rl = lerp(-.034, .026, u) + jam * (.20 * Math.sin((t - DIZ) * 15) * E.outCubic(inv(DIZ, 82.95, t))) * (1 - rush), upv = new THREE.Vector3(Math.sin(rl), Math.cos(rl), 0);
      b.add(new THREE.Vector3(0, -.02, 0)); cam.position.copy(a).lerp(b, rush); cam.up.copy(upv).lerp(M.dy, rush).normalize(); cam.lookAt(0, lerp(-.05, -.02, rush), 0); cam.updateMatrixWorld(true);
      g.gen('float n=fbm(P*.003);float v=1.+.050*S(1300.,0.,length((P-vec2(420.,240.))*vec2(1.,1.4)))-.10*S(700.,1900.,P.x)-.08*S(500.,980.,P.y)+(n-.5)*.045;o=vec4(uB*v,1.);', { uB: bg }, 'none', 'f4.bg');
      const all = 1 - rush; if (all > .02) { F.shadow(g, cam, ['main'], { x: 74, y: 118, r: 74, a: .40 * all, c: [.12, .14, .15] }); F.shadow(g, cam, ['front'], { x: 130, y: 150, r: 60, a: .16 * all, c: [.12, .14, .15] }); F.soft(g, cam, ['la', 'lb'], { r: 3.5, a: .9 * all }); F.soft(g, cam, ['back'], { r: 15, a: .92 * all }); }
      // 目眩：主胶卷拧起并生出重影
      const gh = jam * (1 - rush); if (gh > 0) for (const q of [-1, 1]) F.soft(g, cam, ['main'], { r: 5, a: .34 * gh, x: q * (26 + 30 * Math.sin((t - DIZ) * 30)), y: q * 12 });
      const rt = F.draw(g, cam, ['main']);
      // 冷青巨字：在主胶卷上投淡影，悬在片前
      const out = 1 - E.outExpo(inv(DIZ, 83.0, t)), px = lerp(16, -16, u), big = (x, ch, i, X, Y, size, o = {}) => lyric(x, t, { chars: [ch], times: [T4[i]], cells: [{ c: ch, i: 0, k: 1, x: X, y: Y, w: size * .9, h: size }], size, sx: .9, color: '#64adb4', boxColor: '#2f7780', life: .42, boxLw: 2.4, pad: 0, a: out, ...o });
      const two = (x, o) => { big(x, '孤', 0, 330 - px * 1.6 - 500 * (1 - out), 352, 408, o); big(x, '默', 1, 1470 - px * 2.2 + 600 * (1 - out), 742, 452, o); };
      // 「する声に」随主胶卷缓移的小方框；右上角循环时间码
      const v3 = (q, up) => { const c = M.dx.clone().multiplyScalar(q).add(M.dy.clone().multiplyScalar(up)); return project(cam, [c.x, c.y - .02, c.z]); }, so = lerp(-.70, -.84, u), cy = Math.floor(((tt - 81.56) % .6) * 24 + .01);
      const tc = g.inkTex(x => {
        if (out > .01) { two(x); let q = so; [...'する声に'].forEach((c, i) => { const sz = [88, 86, 100, 80][i], st = [.215, .225, .255, .2][i], [X, Y] = v3(q + st / 2, .60), [X2, Y2] = v3(q + st / 2 + .1, .60); q += st; lyric(x, t, { chars: [c], times: [T4[2 + i]], cells: [{ c, i: 0, k: 1, x: X, y: Y - 26, w: sz * .92, h: sz }], size: sz, sx: .92, color: '#12171a', life: .4, a: out, per: () => ({ rot: Math.atan2(Y2 - Y, X2 - X) }) }); }); }
        x.globalAlpha = .85 * out; mono(x, `08:${String(cy).padStart(2, '0')}`, 1824, 186, { size: 26, weight: 700, color: '#1a2024', track: .06, align: 'r' }); mono(x, 'LOOP', 1824, 208, { size: 12, color: '#1a2024', track: .3, align: 'r' }); x.fillStyle = '#1a2024'; for (let i = 0; i < 15; i++) x.fillRect(1572 + i * 9, 170, i <= cy ? 6 : 1.5, 16);
      });
      if (out > .01) { g.tex(tc, { x: 960 + 48, y: 540 + 68, mul: [0, 0, 0], a: .44, blur: [22, 28], mask: rt.texture }); g.tex(tc, { fx: 'c*=1.05-.24*S(180.,930.,scr.y)+.07*(vn(scr*vec2(.02,.9))-.5);' }); }
      if (all > .02) { F.soft(g, cam, ['lc'], { r: 9, a: .85 * all }); F.soft(g, cam, ['front'], { r: 25, a: .97 * all }); }
      // 四根末级线里的猩红线：前半只是一丝，冲入后仍留在原处
      line2(g, LAND[0] + lerp(-34, 0, u), LAND[1] + lerp(20, 0, u), TILT + lerp(.05, 0, u) + 5.2 * sw * (1 - rush) * (t < IN + .02 ? 1 : 0), lerp(1.5, 2.2, u), lerp(.62, .92, u));
      if (t >= DIZ) {   // 「目眩」
        const tx = g.still('f4.diz', 1500, 720, x => { serif(x, '目眩', 750, 360, { size: 560, weight: 900, align: 'c', color: '#fff', track: -.02, sx: .96 }); }), q = t - DIZ, hit = E.outExpo(clamp(q / .10)), ro = E.inCubic(inv(IN - .01, 83.20, t)), sc = lerp(1.65, .86, hit) * (1 + 3.4 * ro) * (1 + .02 * jx), al = 1 - E.outQuad(inv(IN + .02, 83.18, t)), spinA = lerp(.42, .035, hit) + .05 * Math.abs(Math.sin(q * 21)) + .25 * ro, L = lerp(150, 34, hit) + 12 * Math.sin(q * 60);
        if (al > .01) for (const [dx, a, w] of [[-L, .34, 1.5], [L, .34, 1.5], [0, 1, 1]]) g.tex(tx, { x: 972 + dx + jx * 14, y: 548 + jy * 14, s: sc, w: 1500, h: 720, rot: -.045 + jy * .05, a: a * al, u: { uS: [spinA * w, ro, 0, 0], uCr: [...SCAR, 1] }, fx: 'vec4 q=vec4(0.);for(int i=0;i<15;i++){float f=(float(i)+h21(scr)*.9)/15.-.5;vec2 d=(uv-.5)*vec2(1500.,720.);d=rot(uS.x*f)*d*(1.-uS.y*.35*(f+.5));q+=tx(d/vec2(1500.,720.)+.5);}q/=15.;a=q.a;c=uCr.rgb*q.a;' });
      }
      if (rush > 0) P.rad = .20 * (1 - rush) * inv(IN, IN + .02, t); else if (jam) P.rad = .09 * kick(t, DIZ, .13, 1.5); if (jam && t < IN) { P.x += jx * 16; P.y += jy * 16; }
      if (t < 82.06) { const K = murk(g), q = go(t, 81.56, 82.04, 0, 1, E.outQuad); K.field({ t, level: .4, slope: .62, white: [lerp(1.75, -1.0, q), 0, .55] }); P.sat = clamp((t - 81.56) / .2); K.lit({ w: [0, 0, 0, 1], light: LIT, c0: G(.56), c1: G(.36), beam: { k: .36 }, amb: .62, dens: 6, abs: 1.6 }); }
      return;
    }
    // ---- 静定单格 → 激光 ----
    const dk = gate(g, t), land = E.inCubic(inv(83.86, 83.96, t)), an = TILT * (1 - land); if (t < 83.96) line2(g, ...LAND, an, 2.2 + 1.2 * land, .92);
    const CUT = 84.09, cut = t >= CUT ? E.outExpo(inv(CUT, CUT + .07, t)) : 0, of = 84 * cut, gp = 15 * cut; if (cut > 0) g.pass('float s=P.y<540.?-1.:1.;vec2 q=P-vec2(uK.x*s,uK.y*s);o=src(q);float g=S(uK.y+.8,uK.y-.8,abs(P.y-540.));o.rgb=mix(o.rgb,vec3(.93,.97,.98),g);', { uK: [of, gp, 0, 0] }, 'f4.cut');
    if (t >= 83.94) {   // 猩红激光一划到底
      const k = E.outCubic(inv(83.955, 84.035, t)), tip = lerp(-60, 2080, k), th = t < CUT ? lerp(3.2, 5, k) : 19 - 4 * E.outCubic(inv(CUT, 84.2, t)), fk = 1 + .12 * n1(t * 70, 2);
      g.gen('float y=abs(P.y-540.),x=P.x;float on=S(uLz.x+3.,uLz.x-3.,x);float w=uLz.y*(1.+.18*vn(vec2(x*.02-uLz.w*40.,uLz.w*9.)));float core=S(w*.5+.8,w*.5-.8,y),hot=S(w*.13+.7,w*.13-.7,y);float r=length(vec2(max(x-uLz.x,0.),y));float gl=exp(-r*.085)*.55+exp(-r*.018)*.17;vec3 c=vec3(.93,.045,.125)*(core*on*1.12+gl*(1.-core))*uLz.z+vec3(.55,.62,.62)*hot*on;float bk=max(uLz.x-x,0.),fw=max(x-uLz.x,0.);float h=exp(-bk*.011-fw*.16)*exp(-y*(.10+.02*fw));c+=vec3(1.,.96,.98)*h*2.4*step(uLz.x,2000.);o=vec4(c,on*core);', { uLz: [tip, th, fk, t] }, 'over', 'f4.laser');
      g.ink(x => { sparks(x, t, [...Array(13)].map((_, i) => { const q = (i + .5) / 13, tt = 83.955 + .08 * (1 - Math.cbrt(1 - q)); return { t0: tt, n: 13, x: lerp(-60, 2080, q), y: 540, ang: (i % 2 ? -1 : 1) * (.35 + .5 * h1(i)), spread: 1.1, v: [300, 2600], life: [.05, .19], g: 700, drag: 7, seed: 11 + i * 3, w: 1.25 }; }), { hot: '#ffffff', mid: '#dff3f7', cold: '#8fb6bd', trail: .028 }); if (t >= CUT) sparks(x, t, [{ t0: CUT, n: 60, x: LAND[0], y: 540, ang: 0, spread: .5, v: [600, 3200], life: [.06, .2], g: 0, drag: 5, seed: 5, w: 2 }, { t0: CUT, n: 60, x: LAND[0], y: 540, ang: Math.PI, spread: .5, v: [600, 3200], life: [.06, .2], g: 0, drag: 5, seed: 8, w: 2 }], { hot: '#fff', mid: '#ff8b97', cold: '#e3122a', trail: .03 }); }, { blend: 'add', gain: 1.8 });
    }
    P.ca = 5 * kick(t, CUT, .12); g.shake([[83.96, 7, .12, 0], [CUT, 30, .2]], 3); g.flash(CUT, .5, .05, '#ffffff');
    if (t >= 84.165) {   // 冷炭灰斜幕：自落点向两侧两刀切开，刀口拖猩红扫描毛刺 → G1
      const w = 430 * E.outExpo(inv(84.165, 84.20, t)) + 1650 * E.inQuad(inv(84.205, 84.255, t)); g.gen(`float X=(P.x-1056.)+(P.y-540.)*.624;float sd=X<0.?-1.:1.;float r1=floor(P.y/9.),r2=floor(P.y/3.),sf=floor(uK.y*60.);float a=h21(vec2(r1,sf+sd*7.)),b=h21(vec2(r2,sf+sd*3.));float bur=pow(a,3.)*300.+pow(b,9.)*520.;float d=abs(X)-uK.x;float in1=S(2.,-2.,d-bur*.35);
       float n=fbm(P*.004)-.5;float L=exp(-pow(length((P-vec2(1180.,600.))*vec2(.8,1.))/900.,2.));vec3 c=mix(vec3(.030,.038,.044),vec3(.112,.142,.156),L)*(1.+n*.8);vec2 gq=(.5-abs(fract(P/40.)-.5))*40.;c+=vec3(.36,.62,.66)*S(1.3,.3,min(gq.x,gq.y))*.05;
       float e=S(-150.-bur*.7,0.,d-bur*.35)*in1;float ln=.55+.45*step(.35,fract(P.y/3.));vec3 red=mix(vec3(.42,.02,.05),vec3(.95,.06,.16),step(.45,a))*ln;c=mix(c,red,e*step(.22,a));c+=vec3(1.,.9,.92)*S(26.,0.,abs(d-bur*.35))*step(.80,b)*in1;o=vec4(c*in1,in1);`, { uK: [w, t, 0, 0] }, 'over', 'f4.curtain');
      g.gen('float y=abs(P.y-540.);float w=uLz.y;float k=S(w*.5+.8,w*.5-.8,y);vec3 c=vec3(.93,.045,.125)*(k*1.12+exp(-y*.07)*.5*(1.-k))+vec3(.55,.62,.62)*S(w*.13+.7,w*.13-.7,y);o=vec4(c,k);', { uLz: [0, 13 + 3 * n1(t * 70, 2), 0, 0] }, 'over', 'f4.laser2');
    }
  }
};
export default [F1, F2, F3, F4];
