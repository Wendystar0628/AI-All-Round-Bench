// 4.3 奇幻冒险金饰风 —— 带金色雕花边框的风景横幅：高空俯瞰 → 崖边拦路 → 侧后方滑翔。
import { E, TAU, PI, clamp, ez, hit, kf, lerp, mod, phase, ring, rng, seg, ik } from '../core/math.js';
import { poly, smooth, brush, star, spokes, circ, oval, rrect, track, blob } from '../core/geom.js';
import { path, rect, circle, ellipse, g, text, line, mv, op, show, tf, d, set } from '../core/svg.js';

const LN = '#4d3b33', GOLD = '#e9b94f', GOLD_D = '#a26a1f', GOLD_L = '#fff0b8';
const F = { zh: "'ChillHuoSong_F ExBold','Source Han Serif CN Heavy','STZhongsong',serif", song: "'Source Han Serif CN SemiBold','STZhongsong',serif", en: "'Trajan Pro 3','Cormorant Garamond',serif" };
const ELEM = { wind: '#46cdb0', fire: '#ff6f4a', water: '#3aa2f2', bolt: '#a873ff', leaf: '#83c33f', ice: '#8fdcf2', rock: '#f0b13a' };

/* ---------- 元素符号 ---------- */
const sym = {
  wind: 'M-15 -5Q-4 -14 6 -8Q13 -3 7 2Q2 4 1 -1M-16 3Q-2 -5 12 1Q18 5 13 10Q8 12 7 7M-10 11Q-4 6 3 9',
  fire: 'M0 -17Q10 -7 9 2Q14 0 13 -6Q20 8 8 15Q-1 19 -9 14Q-19 6 -10 -5Q-9 1 -5 2Q-7 -9 0 -17Z',
  water: 'M0 -17Q13 0 12 6Q10 16 0 16Q-10 16 -12 6Q-13 0 0 -17Z', bolt: 'M4 -18L-12 3L-2 3L-5 18L12 -5L2 -5Z',
  leaf: 'M-13 13Q-17 -13 14 -15Q17 14 -11 12Q-2 2 6 -6', ice: 'M0 -17L0 17M-15 -8.5L15 8.5M-15 8.5L15 -8.5M-5 -13L0 -8L5 -13M-5 13L0 8L5 13M-14 -2L-8 -4L-9 -11M14 2L8 4L9 11', rock: 'M0 -17L15 -8.5L15 8.5L0 17L-15 8.5L-15 -8.5ZM0 -8L7 -4L7 4L0 8L-7 4L-7 -4Z',
};
const elemIcon = (k, x, y, s = 1) => g({ k: 'el[]', tf: `translate(${x} ${y}) scale(${s})` }, circle(0, 0, 31, { fill: '#3a2a22' }), circle(0, 0, 29, { fill: ELEM[k] }), path('M-23 -14A27 27 0 0 1 23 -14Q0 -4 -23 -14Z', { fill: '#fff', op: 0.35 }), circle(0, 0, 29, { fill: 'none', stroke: GOLD_L, sw: 3 }), circle(0, 0, 32, { fill: 'none', stroke: GOLD_D, sw: 2 }),
  path(sym[k], k === 'fire' || k === 'water' || k === 'bolt' ? { fill: '#fff' } : { fill: 'none', stroke: '#fff', sw: 3.2, cap: 'round', join: 'round' }));

/* ---------- 邮戳：金色纹章火漆 ---------- */
function postmark(ctx) {
  const wax = ctx.rad('wax', [[0, '#ffe9a0'], [0.55, '#e8b13e'], [1, '#a8701f']], { cx: 0.38, cy: 0.32, r: 0.75 });
  const b = [[0, -88], [48, -82], [80, -48], [92, 0], [76, 52], [44, 84], [-4, 90], [-46, 78], [-84, 50], [-88, 2], [-80, -50], [-42, -78]];
  return g({}, path(smooth(b, true), { fill: '#7a4a12', tf: 'translate(3 6)', op: 0.5 }), path(smooth(b, true), { fill: wax, stroke: GOLD_D, sw: 3 }), circle(0, 0, 62, { fill: '#d79a2f' }), circle(0, 0, 62, { fill: 'none', stroke: '#8a5716', sw: 4 }), circle(2, 3, 62, { fill: 'none', stroke: '#ffeaa8', sw: 2.5 }),
    path('M0 -46L34 -34L34 4Q30 34 0 48Q-30 34 -34 4L-34 -34Z', { fill: '#f0c05a', stroke: '#8a5716', sw: 4, join: 'round' }), path('M-20 14Q-26 -8 -6 -14Q2 -26 14 -22L32 -14Q22 -6 14 -4Q18 10 6 20Q-8 26 -20 14Z', { fill: '#8a5716' }), circle(10, -16, 2.6, { fill: '#ffeaa8' }), path('M-8 6Q0 0 8 4', { stroke: '#ffeaa8', sw: 3, fill: 'none', cap: 'round' }),
    path('M-52 -40Q-30 -70 4 -72', { stroke: '#fff6cf', sw: 7, fill: 'none', cap: 'round', op: 0.75 }));
}

/* ---------- 信：羊皮纸 ---------- */
const letterArt = (k, o = {}, seal = '') => g({ k, ...o }, path(rrect(-62, -41, 124, 82, 6), { fill: '#fff2cf', stroke: LN, sw: 4 }), path('M-60 -38L0 10L60 -38', { fill: '#ffe6ab', stroke: LN, sw: 3.4, join: 'round' }), path('M-60 38L-18 0M60 38L18 0', { stroke: '#c9a063', sw: 2.4 }), rect(30, -30, 21, 25, { fill: '#3aa2f2', stroke: '#fff', sw: 2.4 }), path('M34 -10l7 -10l7 10Z', { fill: '#fff' }), seal);

/* ---------- 鹈鹕（侧面） ---------- */
const RW = 56, RH = [-94, -56], FH = [94, -56], BB = [-4, -54], CR = 24, HIP = [-30, -150], GEAR = 1.55;
export const PER_REV = TAU * RW * GEAR;
export function rig() {
  const O = { stroke: LN, sw: 4.6, join: 'round', cap: 'round' };
  const wheel = (k, [x, y]) => g({ tf: `translate(${x} ${y})` }, circle(0, 0, RW, { fill: 'none', stroke: LN, sw: 13 }), circle(0, 0, RW, { fill: 'none', stroke: '#8a5a37', sw: 5.4 }), g({ k }, path(spokes(0, 0, RW - 6, 8, 0, 6), { stroke: '#c98f4a', sw: 4 }), circle(0, -30, 5, { fill: GOLD })), circle(0, 0, 9, { fill: GOLD, ...O, sw: 3 }));
  const bar = (p, c = '#c8702f') => path(p, { fill: 'none', stroke: LN, sw: 14, join: 'round', cap: 'round' }) + path(p, { fill: 'none', stroke: c, sw: 7, join: 'round', cap: 'round' });
  const markup = g({ k: 'pel' },
    path('', { k: 'lF', fill: 'none', stroke: LN, sw: 15, cap: 'round', join: 'round' }), path('', { k: 'lF2', fill: 'none', stroke: '#df7c22', sw: 8, cap: 'round', join: 'round' }), path('', { k: 'fF', fill: '#df7c22', ...O, sw: 3.6 }),
    wheel('rw', RH), wheel('fw', FH), bar(`M${RH}L-40 -128L66 -140L${BB}ZM-40 -128L${BB}`), bar(`M${FH}Q88 -96 66 -146L60 -172Q74 -186 96 -180`, '#8a5a37'),
    path('M-68 -146Q-40 -156 -12 -142Q-30 -130 -58 -134Z', { fill: '#7a4a2c', ...O }),
    g({ k: 'crank', tf: `translate(${BB})` }, circle(0, 0, 15, { fill: GOLD, ...O, sw: 3.6 }), path(`M0 0L${CR} 0M0 0L${-CR} 0`, { stroke: LN, sw: 9, cap: 'round' }), path(`M0 0L${CR} 0M0 0L${-CR} 0`, { stroke: '#d9d9e6', sw: 4, cap: 'round' })),
    g({ k: 'up' },
      path('', { k: 'cape', fill: '#e4523a', ...O }), path('', { k: 'capeL', fill: 'none', stroke: GOLD, sw: 6, cap: 'round' }), path('', { k: 'capeS', fill: '#b9362a', op: 0.9 }),
      path('M-112 -196Q-150 -206 -168 -196Q-150 -184 -122 -180Q-146 -176 -156 -164Q-134 -158 -98 -164Z', { fill: '#dfe9f5', ...O }),
      path(smooth([[-122, -196], [-84, -222], [-24, -248], [36, -244], [64, -210], [52, -170], [4, -144], [-54, -146], [-100, -166]], true), { fill: '#ffffff', ...O }), path('M-108 -170Q-50 -140 4 -148Q50 -164 60 -200Q30 -166 -30 -164Q-74 -164 -108 -170Z', { fill: '#d5e4f4' }),
      g({ k: 'head' }, path('M14 -232Q22 -270 24 -304L88 -300Q82 -262 66 -218Q40 -206 14 -232Z', { fill: '#fff' }), path('M14 -232Q24 -270 26 -306M88 -300Q84 -258 64 -214', { fill: 'none', ...O }), path('M60 -218Q78 -262 82 -298L70 -300Q66 -258 46 -218Z', { fill: '#d5e4f4' }),
        path('M34 -354Q14 -376 -10 -368Q6 -360 14 -350Q-4 -352 -14 -340Q6 -340 22 -330Z', { fill: '#ffd76a', ...O }), circle(56, -328, 41, { fill: '#fff', ...O }), path('M20 -308Q40 -286 76 -294Q92 -304 95 -322Q88 -296 56 -298Q34 -298 20 -308Z', { fill: '#d5e4f4' }),
        path('M82 -312C92 -262 136 -238 176 -254C206 -266 226 -288 232 -300L96 -326Z', { fill: '#ffb443', ...O }), path('M96 -296Q112 -262 146 -258', { fill: 'none', stroke: '#fff', sw: 6, cap: 'round', op: 0.55 }),
        path('M76 -346C104 -356 206 -330 236 -312C242 -304 236 -294 226 -296C180 -306 120 -312 82 -312C74 -322 70 -338 76 -346Z', { fill: '#ff9a2e', ...O }), path('M92 -340Q160 -332 214 -312', { fill: 'none', stroke: '#ffd28a', sw: 6, cap: 'round' }),
        path('M46 -350Q58 -360 74 -352', { fill: 'none', ...O }), ellipse(62, -334, 9.5, 12.5, { fill: '#33251f' }), circle(65.5, -339, 4, { fill: '#fff' }), circle(59, -329, 2.2, { fill: '#fff' }), ellipse(48, -314, 9, 5, { fill: '#ffb7a4', op: 0.8 })),
      path('M18 -254Q52 -238 84 -252L88 -232Q50 -214 14 -234Z', { fill: '#e4523a', ...O }), circle(52, -230, 9, { fill: GOLD, ...O, sw: 3.4 }), circle(52, -230, 3.5, { fill: ELEM.wind })),
    g({ tf: 'translate(112 -168)' }, letterArt('let', { tf: 'translate(24 -26) rotate(-10) scale(.68)' }), path('M-10 -8L64 -10L56 32L2 32Z', { fill: '#d99a4a', ...O }), path('M-8 4L60 2M-4 18L58 16M10 -8L16 32M28 -8L30 32M46 -9L42 32', { stroke: '#8a5a37', sw: 3 })),
    g({ k: 'lamp', tf: 'translate(92 -178)' }, path('M0 0L0 16', { stroke: LN, sw: 4 }), circle(0, 30, 34, { fill: '#ffe08a', op: 0.35 }), path('M-11 18L11 18L14 40L-14 40Z', { fill: '#fff1a8', ...O, sw: 3.6 }), path('M-13 18Q0 6 13 18Z', { fill: GOLD, ...O, sw: 3.4 }), rect(-15, 39, 30, 6, { fill: GOLD, stroke: LN, sw: 3 })),
    g({ k: 'wing' }, path('M40 -224Q-4 -238 -60 -222Q-98 -208 -112 -190Q-90 -188 -78 -190Q-92 -178 -94 -170Q-66 -170 -50 -176Q-58 -166 -58 -158Q-14 -160 20 -182Q46 -200 40 -224Z', { fill: '#fff', ...O }), path('M-78 -190Q-40 -196 -12 -200M-50 -176Q-20 -184 6 -194', { fill: 'none', stroke: '#9fb4cc', sw: 3.6, cap: 'round' })),
    path('', { k: 'arm', fill: '#fff', ...O }),
    path('', { k: 'lN', fill: 'none', stroke: LN, sw: 17, cap: 'round', join: 'round' }), path('', { k: 'lN2', fill: 'none', stroke: '#ff9a2e', sw: 9.5, cap: 'round', join: 'round' }), path('', { k: 'fN', fill: '#ff9a2e', ...O, sw: 3.8 }));
  return {
    markup,
    pose(r, q, t, o = {}) {
      const a = q * TAU, dg = (a * 180) / PI, bob = Math.sin(a * 2) * 3, w = o.wind ?? 1;
      tf(r.rw, `rotate(${mod(dg * GEAR, 360)})`); tf(r.fw, `rotate(${mod(dg * GEAR + 30, 360)})`); tf(r.crank, `translate(${BB})rotate(${mod(dg, 360)})`);
      tf(r.up, `translate(0 ${bob})rotate(${o.lean || 0} -30 -150)`); tf(r.head, `rotate(${Math.sin(a * 2 - 0.7) * 2 + (o.head || 0)} 50 -250)`); mv(r.lamp, 92, -178, Math.sin(t * 7) * 9 * w - 8);
      const L = 120 * w + 30, c = [];
      for (let i = 0; i <= 5; i++) { const u = i / 5; c.push([20 - u * L, -244 + u * (70 - 46 * w) + Math.sin(t * 9 - u * 4.4) * 16 * u * w]); }
      const lo = c.map(([x, y], i) => [x + 10 + i * 3, y + 30 + i * 9 + Math.sin(t * 9 - i - 1) * 5 * w]);
      d(r.cape, smooth(c) + 'L' + smooth(lo.slice().reverse()).slice(1) + 'Z'); d(r.capeL, smooth([c[5], [lerp(c[5][0], lo[5][0], 0.5) - 5, lerp(c[5][1], lo[5][1], 0.5)], lo[5]])); d(r.capeS, smooth(lo) + 'L' + smooth(lo.map(([x, y], i) => [x + 4, y - 12 - i * 3]).reverse()).slice(1) + 'Z');
      const ax = o.hold ? o.hold[0] : 92, ay = o.hold ? o.hold[1] : -184; d(r.arm, brush([[26, -206 + bob], [lerp(26, ax, 0.55), lerp(-206, ay, 0.5) + 16], [ax, ay]], [34, 24, 15], { n: 9 }));
      const leg = (th, L1, L2, Fo) => { const px = BB[0] + Math.cos(th) * CR, py = BB[1] + Math.sin(th) * CR - 6, k = ik(HIP[0], HIP[1] + bob, px, py, 62, 62, -1), s = `M${HIP[0]} ${HIP[1] + bob}L${k[0].toFixed(1)} ${k[1].toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}`; d(L1, s); d(L2, s); d(Fo, `M${px - 12} ${py - 3}Q${px + 14} ${py - 8} ${px + 32} ${py + 6}Q${px + 10} ${py + 12} ${px - 10} ${py + 8}Z`); };
      leg(a, r.lN, r.lN2, r.fN); leg(a + PI, r.lF, r.lF2, r.fF);
    },
  };
}

/* ---------- 侧后方滑翔的鹈鹕 ---------- */
const gliderBird = () => {
  const O = { stroke: LN, sw: 5, join: 'round', cap: 'round' };
  const panel = (s, k) => g({ k, tf: '' }, g({ tf: `scale(${s} 1)` },
    path('M0 -330Q210 -430 520 -300Q600 -262 640 -206Q560 -226 500 -214Q470 -180 400 -196Q352 -160 280 -190Q214 -166 150 -204Q80 -200 0 -262Z', { fill: '#fff6dd', ...O }), path('M0 -330Q210 -430 520 -300Q380 -346 220 -318Q90 -300 0 -290Z', { fill: '#2f9fe8' }), path('M0 -330Q210 -430 520 -300Q360 -372 210 -360Q90 -346 0 -312Z', { fill: '#5cc4f5' }),
    path('M10 -300Q110 -290 150 -204M10 -306Q230 -300 280 -190M10 -312Q340 -330 400 -196M10 -316Q430 -350 500 -214', { fill: 'none', stroke: GOLD, sw: 7, cap: 'round' }), path('M0 -330Q210 -430 520 -300Q600 -262 640 -206', { fill: 'none', stroke: LN, sw: 15, cap: 'round' }), path('M0 -330Q210 -430 520 -300Q600 -262 640 -206', { fill: 'none', stroke: GOLD, sw: 7, cap: 'round' }),
    g({ tf: 'translate(300 -258)' }, circle(0, 0, 25, { fill: ELEM.wind, stroke: GOLD, sw: 5 }), path(sym.wind, { fill: 'none', stroke: '#fff', sw: 4, cap: 'round' }))));
  return g({ k: 'gl' }, panel(-0.82, 'gwL'), panel(1, 'gwR'),
    path('M-14 -330L-70 -96M10 -330L104 -108', { stroke: LN, sw: 9, cap: 'round' }), path('M-14 -330L-70 -96M10 -330L104 -108', { stroke: '#c98f4a', sw: 4.5, cap: 'round' }), path('M-22 -338Q0 -372 24 -338L14 -296L-12 -296Z', { fill: GOLD, ...O }),
    /* 车：前轮远（右上）、后轮近（正下），斜后方看 */
    g({ tf: 'translate(140 58) rotate(-10)' }, ellipse(0, 0, 25, 54, { fill: '#5b4030', fo: 0.18, stroke: LN, sw: 13 }), ellipse(0, 0, 25, 54, { fill: 'none', stroke: '#8a5a37', sw: 5.5 }), path('M0 -52L0 52M-24 0L24 0M-17 -38L17 38M17 -38L-17 38', { stroke: '#c98f4a', sw: 2.6 })),
    path('M-24 122L-16 30L92 -16L140 58M-16 30L44 112L-24 122M44 112L92 -16M92 -16L94 -60M56 -66L132 -78', { fill: 'none', stroke: LN, sw: 15, join: 'round', cap: 'round' }), path('M-24 122L-16 30L92 -16L140 58M-16 30L44 112L-24 122M44 112L92 -16M92 -16L94 -60M56 -66L132 -78', { fill: 'none', stroke: '#c8702f', sw: 7.5, join: 'round', cap: 'round' }),
    g({ tf: 'translate(-24 122) rotate(-6)' }, ellipse(0, 0, 33, 70, { fill: '#5b4030', fo: 0.2, stroke: LN, sw: 15 }), ellipse(0, 0, 33, 70, { fill: 'none', stroke: '#8a5a37', sw: 7 }), g({ k: 'gsp' }, path('M0 -66L0 66M-31 0L31 0M-23 -47L23 47M23 -47L-23 47', { stroke: '#c98f4a', sw: 3.4 })), ellipse(0, 0, 8, 12, { fill: GOLD, stroke: LN, sw: 3 }), path('M-34 -52Q-34 -92 4 -90Q30 -86 36 -54', { fill: 'none', stroke: LN, sw: 13, cap: 'round' }), path('M-34 -52Q-34 -92 4 -90Q30 -86 36 -54', { fill: 'none', stroke: '#e4523a', sw: 6, cap: 'round' }), circle(0, -88, 7, { fill: '#ff5a4a', stroke: LN, sw: 3 })),
    g({ tf: 'translate(146 -72)' }, letterArt('glet', { tf: 'translate(10 -30) rotate(12) scale(.74)' }, g({ tf: 'translate(-22 12) scale(.24)' }, circle(0, 0, 78, { fill: GOLD, stroke: GOLD_D, sw: 10 }))), path('M-34 -10L56 -16L46 34L-24 38Z', { fill: '#d99a4a', ...O }), path('M-32 4L52 -2M-28 20L50 14M-10 -12L-6 36M14 -13L14 36M36 -14L32 34', { stroke: '#8a5a37', sw: 3 })),
    /* 鹈鹕背面 */
    path('M-66 -10Q-92 44 -76 92L-58 90Q-66 44 -38 -4Z', { fill: '#ff9a2e', ...O }), path('M56 -10Q90 30 86 74L68 74Q66 34 30 0Z', { fill: '#ff9a2e', ...O }), path('M-88 88L-46 86L-42 104L-98 106Z', { fill: '#ff9a2e', ...O }), path('M58 72L98 70L104 86L54 88Z', { fill: '#ff9a2e', ...O }),
    path('M-30 24Q-46 56 -26 76Q-14 66 -6 44Q0 74 14 80Q26 62 20 30Z', { fill: '#dfe9f5', ...O }),
    path(smooth([[-6, -150], [54, -132], [88, -76], [78, -12], [30, 36], [-34, 34], [-80, -8], [-88, -72], [-58, -130]], true), { fill: '#fff', ...O }), path('M-84 -40Q-60 26 -2 32Q56 28 80 -20Q66 46 0 46Q-66 40 -84 -40Z', { fill: '#d5e4f4' }),
    path('M-76 -84Q-118 -96 -116 -150Q-104 -176 -78 -200L-60 -186Q-80 -160 -66 -122Z', { fill: '#fff', ...O }), path('M74 -86Q116 -96 126 -140Q122 -170 104 -196L86 -186Q98 -152 66 -124Z', { fill: '#fff', ...O }),
    path('', { k: 'gcape', fill: '#e4523a', ...O }), path('', { k: 'gcapeL', fill: 'none', stroke: GOLD, sw: 7, cap: 'round' }),
    g({ k: 'gh' }, path('M-34 -128Q-30 -170 -22 -198L42 -198Q46 -160 48 -128Q8 -108 -34 -128Z', { fill: '#fff', ...O }), path('M-24 -262Q-54 -280 -66 -262Q-50 -256 -44 -246Q-62 -244 -66 -232Q-44 -230 -30 -226Z', { fill: '#ffd76a', ...O }),
      path('M40 -214C54 -172 98 -156 134 -176C156 -190 170 -206 172 -214L46 -232Z', { fill: '#ffb443', ...O }), path('M36 -244C62 -254 150 -236 176 -222C180 -212 174 -206 166 -208C124 -214 74 -216 42 -214Z', { fill: '#ff9a2e', ...O }), path('M50 -240Q110 -234 156 -220', { fill: 'none', stroke: '#ffd28a', sw: 6, cap: 'round' }),
      circle(10, -226, 42, { fill: '#fff', ...O }), path('M-28 -208Q-8 -184 28 -190Q46 -198 50 -214Q40 -196 10 -196Q-14 -196 -28 -208Z', { fill: '#d5e4f4' }), ellipse(38, -234, 7, 11, { fill: '#33251f' }), circle(40, -239, 3, { fill: '#fff' }), path('M-36 -140Q8 -112 52 -142L54 -120Q6 -92 -40 -118Z', { fill: '#e4523a', ...O })));
};

/* ---------- 守关骑士 ---------- */
const knight = () => {
  const O = { stroke: LN, sw: 5, join: 'round', cap: 'round' };
  return g({ k: 'kn' }, path('', { k: 'kcape', fill: '#2f6fd0', ...O }), path('', { k: 'kl2', fill: '#b9c6de', ...O }), path('', { k: 'kf2', fill: '#8fa0c0', ...O }), g({ k: 'lance' }, path('M-7 -340L7 -340L8 330L-8 330Z', { fill: '#8a5a37', ...O }), path('M0 -510L26 -370L14 -326L-14 -326L-26 -370Z', { fill: '#f3f7ff', ...O }), path('M0 -506L26 -370L14 -326L0 -326Z', { fill: '#b9c6de' }), path('M-26 -332L26 -332L20 -310L-20 -310Z', { fill: GOLD, ...O }), path('', { k: 'penn', fill: '#e4523a', ...O })),
    g({ k: 'kbody' }, path('M-62 -8L-70 -120Q-74 -182 -30 -196L44 -196Q84 -184 78 -118L66 -8Q0 14 -62 -8Z', { fill: '#eef3fb', ...O }), path('M14 -194Q80 -184 78 -118L66 -8Q40 6 10 6Q50 -80 14 -194Z', { fill: '#b9c6de' }), path('M-66 -62Q0 -34 72 -62L70 -40Q0 -12 -65 -40Z', { fill: GOLD, ...O, sw: 4 }), path('M-34 -150L0 -168L34 -150L28 -104L0 -84L-28 -104Z', { fill: '#2f6fd0', ...O, sw: 4 }), path(star(0, -126, 19, 8, 5), { fill: GOLD_L }),
      path('M-60 -10L-74 48L-26 32L0 56L28 32L76 50L64 -10Q0 14 -60 -10Z', { fill: '#2f6fd0', ...O }), path('M-70 42L-26 24L0 47L28 24L73 43', { fill: 'none', stroke: GOLD, sw: 6 }),
      g({ k: 'khead' }, path('M10 -262Q30 -340 100 -330Q70 -318 74 -296Q92 -300 104 -288Q64 -276 40 -246Z', { fill: '#e4523a', ...O }), path('M-44 -200Q-56 -272 0 -284Q56 -274 48 -198Q2 -180 -44 -200Z', { fill: '#eef3fb', ...O }), path('M4 -284Q56 -274 48 -198Q30 -190 10 -190Q34 -240 4 -284Z', { fill: '#b9c6de' }), path('M-52 -243L4 -250L5 -237L-51 -229Z', { fill: '#33251f', ...O, sw: 3 }), path(circ(-34, -213, 2.6) + circ(-22, -211, 2.6) + circ(-30, -203, 2.6), { fill: '#33251f' }), path('M-52 -248Q-20 -262 10 -286L22 -284Q12 -250 6 -192L-8 -192Q-2 -226 -2 -250Q-26 -250 -52 -248Z', { fill: GOLD, ...O, sw: 4 })),
      circle(62, -172, 34, { fill: '#eef3fb', ...O }), path('M40 -198A34 34 0 0 1 94 -160L74 -152Q70 -180 40 -198Z', { fill: GOLD })),
    path('', { k: 'kl1', fill: '#eef3fb', ...O }), path('', { k: 'kf1', fill: '#dfe8f6', ...O }), path('', { k: 'karm', fill: '#eef3fb', ...O }), circle(0, 0, 21, { k: 'khand', fill: GOLD, ...O }), circle(-58, -168, 32, { k: 'kpad', fill: '#eef3fb', ...O }));
};

/* 云、树、城堡 */
const cloud = (x, y, s, seed, a = '#fff', b = '#cfe6fa') => { const r = rng(seed); let p = ''; const n = 7; for (let i = 0; i < n; i++) { const u = i / (n - 1); p += circ((u - 0.5) * 300, -Math.sin(u * PI) * r.f(46, 92), r.f(38, 64) * (0.6 + Math.sin(u * PI) * 0.7)); } p += rrect(-190, -40, 380, 62, 31); return g({ tf: `translate(${x} ${y}) scale(${s})` }, path(p, { fill: b, tf: 'translate(5 12)' }), path(p, { fill: a })); };
const tree = (x, y, s, seed) => { const r = rng(seed); const c = [[-26, -58, 30], [24, -60, 32], [0, -88, 36], [-4, -48, 30]]; return g({ tf: `translate(${x} ${y}) scale(${s})` }, ellipse(0, 2, 46, 10, { fill: '#3f8a44', op: 0.6 }), path('M-7 0L-5 -40L6 -40L8 0Z', { fill: '#8a5a37' }), path(c.map(q => circ(q[0], q[1] + 7, q[2])).join(''), { fill: '#3c9450' }), path(c.map(q => circ(q[0] - 3, q[1], q[2] - 3)).join(''), { fill: '#5fbb55' }), path(c.map(q => circ(q[0] - 9, q[1] - 9, q[2] * 0.52)).join(''), { fill: '#9add6c' })); };
const castle = () => {
  const tw = (x, y, w, h, rh, c = '#3f7fe0') => g({}, rect(x - w / 2, y - h, w, h, { fill: '#fbf6ea' }), rect(x, y - h, w / 2, h, { fill: '#d8dff0' }), path(`M${x - w / 2 - 6} ${y - h}L${x} ${y - h - rh}L${x + w / 2 + 6} ${y - h}Z`, { fill: c }), path(`M${x} ${y - h}L${x} ${y - h - rh}L${x + w / 2 + 6} ${y - h}Z`, { fill: '#2b5cb0' }), path(`M${x} ${y - h - rh}v-26l20 7l-20 8`, { fill: '#ffcf4d', stroke: '#ffcf4d', sw: 2 }), rect(x - 4, y - h + 18, 8, 16, { fill: '#5a6f9c', rx: 4 }));
  return g({}, path('M-230 40Q-150 -34 0 -40Q170 -36 260 40Z', { fill: '#79bf5b' }), path('M20 -40Q170 -36 260 40L90 40Q90 -10 20 -40Z', { fill: '#5aa552' }), tw(-104, -20, 40, 96, 66), tw(112, -20, 44, 108, 74), rect(-110, -76, 226, 62, { fill: '#fbf6ea' }), rect(20, -76, 96, 62, { fill: '#d8dff0' }), path([-104, -76, -48, -20, 8, 36, 64, 92].map(x => `M${x} -76v-13h14v13Z`).join(''), { fill: '#fbf6ea' }), tw(-44, -60, 52, 118, 88), tw(50, -58, 48, 96, 80, '#4a8ae8'), tw(4, -70, 62, 172, 118, '#3f7fe0'), path('M-14 -14L-14 -44Q3 -62 20 -44L20 -14Z', { fill: '#6b4a34' }));
};
const bird = (k) => g({ k }, path('M0 0Q-22 -2 -30 6Q-10 8 0 8Q10 8 30 6Q22 -2 0 0Z', { fill: '#fff', stroke: LN, sw: 2.4 }), path('', { k: 'bw[]', fill: '#fff', stroke: LN, sw: 3, join: 'round' }), path('M28 1L44 5L28 8Z', { fill: '#ff9a2e', stroke: LN, sw: 2 }));

/* 金色雕花 */
const spiral = (x, y, r0, a0, turns, dir, w) => { const p = []; const n = 18; for (let i = 0; i <= n; i++) { const u = i / n, a = a0 + dir * u * turns * TAU, r = r0 * (1 - u * 0.86); p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return brush(p, u => w * (1 - u * 0.55), { raw: true }); };
const corner = () => { const L = [spiral(150, 60, 44, PI, 1.35, 1, 13), spiral(60, 150, 44, -PI / 2, 1.35, -1, 13), spiral(262, 44, 30, PI, 1.3, 1, 9), spiral(44, 262, 30, -PI / 2, 1.3, -1, 9), brush([[30, 30], [70, 74], [120, 104]], [22, 14, 2]), brush([[30, 30], [74, 70], [104, 120]], [22, 14, 2]), brush([[106, 60], [160, 16], [262, 14]], [4, 14, 6]), brush([[60, 106], [16, 160], [14, 262]], [4, 14, 6]), brush([[236, 40], [300, 12], [400, 22]], [3, 11, 1]), brush([[40, 236], [12, 300], [22, 400]], [3, 11, 1])].join(''); const leaf = [[182, 24, 0.5], [24, 182, 1.1], [206, 78, -0.4], [78, 206, 2], [320, 30, 0.2], [30, 320, 1.4]].map(([x, y, a]) => `M${x} ${y}q${18 * Math.cos(a) - 9 * Math.sin(a)} ${18 * Math.sin(a) + 9 * Math.cos(a)} ${40 * Math.cos(a)} ${40 * Math.sin(a)}q${-18 * Math.cos(a) + 9 * Math.sin(a)} ${-18 * Math.sin(a) - 9 * Math.cos(a)} ${-40 * Math.cos(a)} ${-40 * Math.sin(a)}Z`).join(''); return L + leaf; };

const rev = phase([[-1, -1, 1], [1.95, 1.95, 1], [2.45, 2.24, 0], [3.55, 2.24, 0], [3.95, 2.5, 1.3], [4.6, 2.9, 0.3], [6, 3.1, 0.12]]);

export default {
  id: 'fantasy', no: 3, zh: '奇幻冒险金饰风', en: 'Fantasy Adventure',
  postmark,
  pelican(ctx) { const p = rig(), m = ctx.mount(p.markup); return { node: m.node, update: t => p.pose(m.r, t, t) }; },
  build(ctx) {
    const rg = rng(31), P = rig(), P2 = rig();
    const goldG = ctx.lin('gold', [[0, '#fff3c0'], [0.35, '#f2c95c'], [0.6, '#d9982f'], [1, '#ffe392']]);
    const sky = ctx.lin('sky', [[0, '#2f93ee'], [0.55, '#86d2fb'], [1, '#e6f8ff']]), lake = ctx.lin('lake', [[0, '#8be7ee'], [0.4, '#3fbfe0'], [1, '#1f8fc9']]), grass = ctx.lin('grass', [[0, '#b7e673'], [0.5, '#86cf55'], [1, '#58ad4a']]);
    /* ===== A 高空俯瞰 ===== */
    const PT = [[120, 1120], [400, 962], [640, 944], [830, 852], [1040, 846], [1200, 760], [1390, 742], [1500, 690]], PWd = [190, 128, 104, 82, 70, 58, 50, 42];
    const T = track(PT, 260); // 透视：越远越慢越小
    const scaleAt = u => { const x = clamp(u) * (PWd.length - 1), i = Math.min(Math.floor(x), PWd.length - 2); return lerp(PWd[i], PWd[i + 1], x - i) / 190 * 0.78; };
    const tab = [0]; for (let i = 1, s = 330; i <= 700; i++) { s += PER_REV * scaleAt(s / T.len) * 0.01 * 1; tab.push(s); }
    const sAt = q => { const x = clamp(q * 100 + 70, 0, 699), i = Math.floor(x); return i === 0 ? 330 : lerp(tab[i], tab[i + 1], x - i); };
    let flowers = ['', '', '']; for (let i = 0; i < 420; i++) { const y = rg.f(560, 1080), s = (y - 430) / 650; flowers[i % 3] += circ(rg.f(0, y > 660 ? 1530 : 1600), y, 1 + 4 * s); }
    let tufts = ''; for (let i = 0; i < 260; i++) { const y = rg.f(600, 1080), s = (y - 430) / 520, x = rg.f(0, y > 660 ? 1530 : 1600); tufts += `M${x} ${y}l${-5 * s} ${-14 * s}M${x + 5 * s} ${y}l0 ${-18 * s}M${x + 10 * s} ${y}l${6 * s} ${-13 * s}`; }
    const pathEdge = brush(PT, u => { const x = u * 7, i = Math.min(Math.floor(x), 6); return lerp(PWd[i], PWd[i + 1], x - i) * 1.12; }, { n: 40 }), pathIn = brush(PT, u => { const x = u * 7, i = Math.min(Math.floor(x), 6); return lerp(PWd[i], PWd[i + 1], x - i) * 0.94; }, { n: 40 });
    const glit = (n, y0, y1, seed) => { const r = rng(seed); let s = ''; for (let i = 0; i < n; i++) { const y = r.f(y0, y1), k = (y - y0) / (y1 - y0); s += `M${r.f(-100, 2020)} ${y}h${r.f(14, 50) * (0.4 + k * 1.6)}`; } return s; };
    const A_ = g({ k: 'A' }, rect(-100, -100, 2120, 700, { fill: sky }),
      g({ k: 'cA' }, cloud(330, 250, 1.35, 3), cloud(960, 180, 0.9, 5), cloud(1660, 230, 1.5, 8), cloud(1330, 300, 0.7, 12)),
      path('M-60 470L120 330L230 400L390 262L560 404L690 330L860 452L1010 350L1180 450L1330 300L1500 430L1660 320L1820 420L1990 340L1990 520L-60 520Z', { fill: '#a9cdf2' }), path('M390 262L340 306L376 322L398 304L430 330L446 310ZM1330 300L1288 332L1318 350L1340 330L1372 350L1384 340ZM120 330L84 360L116 372L140 356Z', { fill: '#fff' }), path('M390 262L560 404L690 330L860 452L560 500Z', { fill: '#8db6e6', op: 0.6 }),
      rect(-100, 452, 2120, 760, { fill: lake }), path(glit(70, 462, 600, 4), { stroke: '#fff', sw: 3, cap: 'round', op: 0.75 }),
      g({ tf: 'translate(1310 492) scale(1.25)' }, castle(), g({ tf: 'translate(0 78) scale(1 -.5)', op: 0.22 }, castle())),
      g({ k: 'gA' }, path('M-60 560Q200 490 460 540Q700 580 900 556Q1100 540 1290 610Q1480 640 1610 690L1604 742Q1500 980 1640 1160L-60 1160Z', { fill: grass }), path('M-60 560Q200 490 460 540Q560 560 640 566Q420 610 240 640Q60 660 -60 720Z', { fill: '#cdf08a', op: 0.7 }), path('M500 640Q760 560 1000 620Q820 700 560 720Z', { fill: '#a5de66' }), path('M900 760Q1200 640 1520 712Q1330 820 1010 850Z', { fill: '#a5de66', op: 0.8 }),
        path('M1610 690L1604 742Q1500 980 1640 1160L1990 1160L1990 720Q1800 760 1610 690Z', { fill: '#2a9fd2' }), path('M1610 690Q1590 716 1604 742Q1552 860 1562 980Q1580 1080 1640 1160L1720 1160Q1650 1040 1652 930Q1650 800 1690 742Q1650 726 1610 690Z', { fill: '#b89a72' }), path('M1604 742Q1552 860 1562 980Q1580 1080 1640 1160L1610 1160Q1530 1060 1530 960Q1530 830 1604 742Z', { fill: '#8f7150' }), path('M1630 760L1610 900M1660 760L1632 960M1600 880L1590 1000', { stroke: '#8f7150', sw: 6, cap: 'round' }),
        path(pathEdge, { fill: '#d9bf83' }), path(pathIn, { fill: '#f8e9b9' }), path(tufts, { stroke: '#4a9a44', sw: 2.6, fill: 'none', cap: 'round', op: 0.7 }), path(flowers[0], { fill: '#fff' }), path(flowers[1], { fill: '#ffd84f' }), path(flowers[2], { fill: '#ff9db4' }),
        tree(230, 700, 1.3, 1), tree(330, 730, 1.6, 2), tree(90, 780, 1.9, 3), tree(560, 640, 0.8, 4), tree(620, 652, 0.9, 5), tree(980, 700, 0.9, 6), tree(1090, 1010, 2.2, 7), tree(1230, 1060, 2.6, 8), tree(930, 1090, 2.4, 9), tree(1290, 660, 0.6, 10),
        g({ tf: 'translate(700 590)' }, path('M-22 0L-14 -92L14 -92L22 0Z', { fill: '#fbf6ea', stroke: LN, sw: 2.5 }), path('M-18 -92L0 -120L18 -92Z', { fill: '#e4523a', stroke: LN, sw: 2.5 }), g({ k: 'mill', tf: 'translate(0 -88)' }, ...[0, 90, 180, 270].map(a => path('M-3 0L-9 -66L11 -66L3 0Z', { fill: '#fff6dd', stroke: LN, sw: 2.4, tf: `rotate(${a})` })), circle(0, 0, 5, { fill: GOLD }))),
        g({ tf: 'translate(1488 690)' }, path('M-52 6L-48 -84L-28 -84L-24 6ZM28 -10L32 -94L52 -94L56 -10Z', { fill: '#cfc7b8', stroke: LN, sw: 3 }), path('M-54 -84L-22 -84M26 -94L58 -94', { stroke: GOLD, sw: 9 }), g({ tf: 'translate(6 -8) scale(.16)' }, path('M-60 0L-60 -220Q0 -330 60 -220L60 0Z', { fill: '#eef3fb', stroke: LN, sw: 16 }), path('M80 0L80 -460', { stroke: '#8a5a37', sw: 22 }))),
        g({ k: 'pA' }, ellipse(0, 0, 100, 12, { fill: '#3f7f3a', op: 0.4 }), g({ scope: 'RA' }, P.markup))),
      g({ k: 'shad', op: 0.16 }, ellipse(500, 820, 420, 70, { fill: '#12446a' }), ellipse(1300, 900, 360, 60, { fill: '#12446a' })), cloud(150, 1010, 1.0, 20, '#ffffff', '#e4f3ff'));
    /* ===== B 崖边 ===== */
    const letB = g({ k: 'show' }, path('', { k: 'glow', fill: '#fff3b0', op: 0.6 }), g({ tf: 'scale(2.35)' }, letterArt('lb'), g({ k: 'seal', tf: 'translate(-20 12) scale(.3)' }, postmark(ctx))));
    const B_ = g({ k: 'B' }, rect(-100, -100, 2120, 900, { fill: sky }), g({ k: 'cB' }, cloud(420, 330, 1.8, 15), cloud(1080, 420, 1.2, 16), cloud(1690, 300, 2, 17)), path('M700 640L880 520L1010 590L1180 470L1330 600L1500 520L1700 640L2020 540L2020 760L700 760Z', { fill: '#a9cdf2' }), rect(-100, 640, 2120, 640, { fill: lake }), path(glit(60, 650, 900, 9), { stroke: '#fff', sw: 4, cap: 'round', op: 0.7 }), g({ tf: 'translate(1640 690) scale(1.1)' }, castle()),
      path('M-100 838Q300 806 700 826Q1000 838 1376 818Q1420 830 1404 862Q1380 950 1430 1160L-100 1160Z', { fill: grass }), path('M1376 818Q1420 830 1404 862Q1380 950 1430 1160L1320 1160Q1280 980 1330 870Q1360 850 1376 818Z', { fill: '#a98a62' }), path('M1360 880L1340 1010M1390 900L1376 1060', { stroke: '#8f7150', sw: 8, cap: 'round' }), path('M-100 872Q300 846 700 862Q1000 870 1340 856L1320 924Q900 950 -100 960Z', { fill: '#f8e9b9' }), path('M-100 872Q300 846 700 862Q1000 870 1340 856L1338 872Q1000 884 700 876Q300 862 -100 888Z', { fill: '#d9bf83' }),
      path((() => { const r = rng(5); let s = ''; for (let i = 0; i < 90; i++) { const x = r.f(-60, 1340), y = r() < 0.5 ? r.f(836, 852) : r.f(960, 1080), k = y > 900 ? 2 : 1; s += `M${x} ${y}l${-6 * k} ${-17 * k}M${x + 6 * k} ${y}l0 ${-22 * k}M${x + 12 * k} ${y}l${7 * k} ${-16 * k}`; } return s; })(), { stroke: '#4a9a44', sw: 4, cap: 'round', fill: 'none' }), path((() => { const r = rng(6); let s = ''; for (let i = 0; i < 40; i++) s += circ(r.f(-60, 1320), r.f(975, 1070), r.f(4, 9)); return s; })(), { fill: '#fff' }), path((() => { const r = rng(7); let s = ''; for (let i = 0; i < 30; i++) s += circ(r.f(-60, 1320), r.f(975, 1070), r.f(4, 8)); return s; })(), { fill: '#ffd84f' }),
      g({ k: 'pB' }, ellipse(0, 4, 170, 16, { fill: '#a98a4a', op: 0.45 }), g({ scope: 'RB' }, P2.markup)), g({ k: 'knW', tf: 'translate(1170 900)' }, ellipse(0, 4, 150, 16, { fill: '#a98a4a', op: 0.45 }), knight()), path(star(0, 0, 90, 14, 6), { k: 'clang', fill: '#fff' }), letB, path('', { k: 'dustB', fill: '#f8e9b9', op: 0.9 }));
    const say = g({ k: 'say' }, path('M420 846H1500L1536 900L1500 954H420L384 900Z', { fill: '#2a2230', op: 0.82 }), path('M428 854H1492L1524 900L1492 946H428L396 900Z', { fill: 'none', stroke: GOLD, sw: 2.5 }), path(star(396, 900, 15, 6, 4) + star(1524, 900, 15, 6, 4), { fill: GOLD }), text(470, 916, '守关骑士', { size: 38, font: F.zh, fill: '#ffd66e' }), text(700, 916, '', { k: 'sayT', size: 42, font: F.song, fill: '#fff' }));
    /* ===== C 滑翔 ===== */
    const birds = [[-430, -96, 0.9], [-640, 10, 0.75], [-850, 110, 0.62], [420, -150, 0.8], [620, -60, 0.66], [810, 30, 0.54]];
    const C_ = g({ k: 'C' }, g({ k: 'cam' }, rect(-600, -700, 3120, 1300, { fill: sky }), circle(1500, 60, 240, { fill: '#fff', op: 0.2 }), circle(1500, 60, 150, { fill: '#fff', op: 0.35 }), circle(1500, 60, 86, { fill: '#fffbe6' }),
      g({ k: 'cC' }, cloud(200, 420, 1.7, 31), cloud(1000, 380, 1.1, 32), cloud(1780, 440, 1.9, 33), cloud(-300, 400, 1.4, 34), cloud(2300, 400, 1.6, 35)), path('M-600 560L-300 420L-60 520L180 390L430 540L700 430L960 548L1240 400L1500 530L1800 420L2100 540L2520 420L2520 640L-600 640Z', { fill: '#a9cdf2' }), path('M180 390L124 432L168 452L196 430L240 460L256 438ZM1240 400L1184 438L1226 458L1256 436L1300 462L1312 444Z', { fill: '#fff' }),
      rect(-600, 566, 3120, 1200, { fill: ctx.lin('lake2', [[0, '#b7f1f0'], [0.12, '#5fd0e6'], [0.5, '#2ea4d8'], [1, '#1b78b8']]) }), g({ k: 'isl' }, g({ tf: 'translate(1180 590) scale(1.45)' }, castle(), g({ tf: 'translate(0 80) scale(1 -.75)', op: 0.28 }, castle())), path('M-600 580Q-200 540 240 584Q300 600 200 606L-600 620Z', { fill: '#79bf5b' }), path('M1700 590Q2000 548 2520 580L2520 630L1760 612Q1660 604 1700 590Z', { fill: '#79bf5b' }), tree(60, 590, 1, 41), tree(150, 594, 0.8, 42), tree(-60, 590, 1.2, 43), tree(1880, 592, 1.1, 44), tree(1990, 588, 0.9, 45)),
      g({ k: 'gl1' }, path(glit(80, 640, 900, 51), { stroke: '#fff', sw: 5, cap: 'round', op: 0.8 })), g({ k: 'gl2' }, path(glit(46, 860, 1380, 52), { stroke: '#d8fbff', sw: 10, cap: 'round', op: 0.7 })), path('', { k: 'refl', fill: '#eafcff', op: 0.5 })),
      g({ k: 'birds' }, ...birds.map(() => bird('bd[]'))), g({ k: 'sn' }, path('M0 0L0 -120', { stroke: '#fff', sw: 4 }), path((() => { let s = ''; for (let i = 0; i < 13; i++) { const a = -PI / 2 + (i - 6) * 0.24; s += `M0 -118L${Math.cos(a) * 62} ${-118 + Math.sin(a) * 62}`; } return s; })(), { stroke: '#fff', sw: 3.5, cap: 'round' }), path((() => { let s = ''; for (let i = 0; i < 13; i++) { const a = -PI / 2 + (i - 6) * 0.24; s += circ(Math.cos(a) * 64, -118 + Math.sin(a) * 64, 6); } return s; })(), { fill: '#fff' }), path('M-40 12Q-34 0 -6 0L24 2Q36 -2 38 -20Q48 -26 54 -16Q54 8 40 14Z', { fill: '#ffe0b0', stroke: LN, sw: 4, join: 'round' }), circle(-4, -14, 22, { fill: '#ff9db4', stroke: LN, sw: 4 }), path('M-4 -14m-4 0a5 5 0 1 1 9 3a11 11 0 1 1 -17 -10', { fill: 'none', stroke: '#fff', sw: 3.6, cap: 'round' }), path('M42 -22L38 -38M48 -22L56 -36', { stroke: LN, sw: 3.4, cap: 'round' }), circle(37, -40, 3.4, { fill: LN }), circle(57, -38, 3.4, { fill: LN })),
      g({ k: 'pC' }, gliderBird()), g({ k: 'stam' }, circle(0, 0, 40, { fill: 'none', stroke: '#2a2230', sw: 13, op: 0.35 }), circle(0, 0, 40, { k: 'stamA', fill: 'none', stroke: '#ffe14d', sw: 9, pathLength: 1, dash: '1 1.1', cap: 'round', tf: 'rotate(-90)' })), path('', { k: 'streak', fill: '#fff', op: 0.75 }));
    /* ===== 画框 ===== */
    const co = corner();
    const frame = g({}, path('M-20 -20H1940V1100H-20ZM40 40V1040H1880V40Z', { fill: goldG, fr: 'evenodd' }), path('M40 40V1040H1880V40Z', { fill: 'none', stroke: '#6b3f12', sw: 5 }), path('M12 12V1068H1908V12Z', { fill: 'none', stroke: '#6b3f12', sw: 3 }), path('M26 26V1054H1894V26Z', { fill: 'none', stroke: '#fff6cf', sw: 3 }), path('M50 50V1030H1870V50Z', { fill: 'none', stroke: GOLD_L, sw: 2, op: 0.9 }),
      ...[[1, 1, 0, 0], [-1, 1, 1920, 0], [1, -1, 0, 1080], [-1, -1, 1920, 1080]].map(([sx, sy, x, y]) => g({ tf: `translate(${x} ${y}) scale(${sx} ${sy})` }, path(co, { fill: '#5b340e', stroke: '#5b340e', sw: 8, join: 'round' }), path(co, { fill: goldG }), circle(38, 38, 21, { fill: '#5b340e' }), circle(38, 38, 17, { fill: '#38b6e8', stroke: GOLD_L, sw: 3 }), circle(32, 32, 5, { fill: '#fff' }))),
      path('M640 1080Q700 1012 760 1010H1160Q1220 1012 1280 1080Z', { fill: goldG, stroke: '#6b3f12', sw: 5 }), ...Object.keys(ELEM).map((k, i) => elemIcon(k, 960 + (i - 3) * 72, 1040, 0.92)));
    const banner = g({ k: 'ban' }, path('M430 150L470 96H1450L1490 150L1450 262Q960 300 470 262Z', { fill: '#2a2230', op: 0.78 }), path('M446 150L480 108H1440L1474 150L1440 252Q960 288 480 252Z', { fill: 'none', stroke: goldG, sw: 5 }), path(spiral(430, 150, 46, 0, 1.3, -1, 12) + spiral(1490, 150, 46, PI, 1.3, 1, 12) + brush([[384, 160], [320, 130], [230, 152]], [12, 10, 1]) + brush([[1536, 160], [1600, 130], [1690, 152]], [12, 10, 1]), { fill: goldG, stroke: '#6b3f12', sw: 3 }), path(star(960, 96, 30, 11, 4) + star(960, 270, 18, 7, 4), { fill: GOLD_L, stroke: '#6b3f12', sw: 3 }),
      text(960, 206, '奇幻冒险金饰风', { size: 96, font: F.zh, fill: ctx.lin('tt', [[0, '#fffbe6'], [0.55, '#ffe08a'], [1, '#f0b13a']]), anchor: 'middle', ls: 10, stroke: '#5b340e', sw: 7, po: 'stroke' }), text(960, 246, 'FANTASY ADVENTURE', { size: 32, font: F.en, fill: '#fff', anchor: 'middle', ls: 12 }));
    const m = ctx.mount(g({}, A_, B_, C_, g({ k: 'wipe' }, cloud(0, 0, 6, 71), cloud(700, 200, 5, 72), cloud(-600, 260, 5.4, 73)), say, banner, frame));
    const { r } = m, SAY = '站住！出示通行证。';

    const knightPose = (t) => {
      const kn = ez(t, 3.2, 3.55, 'ioC'), blk = ez(t, 2.12, 2.25, 'inC') * (1 - ez(t, 3.1, 3.4, 'ioC')), rx = 3 * ring(t - 2.25, 40, 8);
      const hy = lerp(-196, -120, kn), hx = lerp(0, 26, kn), bow = lerp(0, -13, kn);
      tf(r.kbody, `translate(${hx} ${hy})rotate(${bow})`); tf(r.khead, `rotate(${lerp(0, -16, kn)} 0 -200)`);
      const lg = (fx, fy, e, f, b, w) => { const k = ik(hx + (fx < 0 ? -16 : 22), hy - 6, fx, fy - 20, 104, 104, b); d(e, brush([[hx + (fx < 0 ? -16 : 22), hy - 14], k, [fx, fy - 16]], [58, 46, 34], { n: 10 })); d(f, `M${fx + 22} ${fy - 28}L${fx + 24} ${fy}L${fx - 48} ${fy}Q${fx - 46} ${fy - 24} ${fx - 16} ${fy - 30}Z`); };
      lg(lerp(-34, -76, kn), 0, r.kl1, r.kf1, 1); lg(lerp(44, 116, kn), 0, r.kl2, r.kf2, 1);
      d(r.kcape, smooth([[hx + 20, hy - 176], [hx + 110, hy - 110], [hx + 150 + Math.sin(t * 5) * 8, -40], [hx + 120, -4], [hx + 30, -10], [hx, hy - 60]], true));
      const hxn = lerp(lerp(-104, -150, blk), -96, kn), hyn = lerp(-266, -250, kn), la = -74 * blk + rx;
      { const sl = 215 * blk, ra = la * PI / 180; mv(r.lance, hxn - Math.sin(ra) * -sl * -1, hyn + Math.cos(ra) * sl, la); } mv(r.khand, hxn, hyn); const sh = [hx - 58 + bow * -2, hy - 166]; mv(r.kpad, sh[0] + 58, sh[1] + 168); d(r.karm, brush([sh, [lerp(sh[0], hxn, 0.4) + 6, lerp(sh[1], hyn, 0.6) + 40], [hxn, hyn]], [48, 40, 32], { n: 8 }));
      const w = Math.sin(t * 8) * 10; d(r.penn, `M8 -306Q60 ${-310 + w} 118 ${-282 + w}L84 ${-268 + w}L112 ${-240 + w}Q58 ${-256 - w} 8 -242Z`);
    };
    const update = t => {
      const q = rev(t), A = t < 2.0, B = t >= 1.82 && t < 4.06, C = t >= 3.96;
      show(r.A, A); show(r.B, B); show(r.C, C);
      if (A) {
        const s = sAt(q), k = scaleAt(s / T.len), p = T.at(s), z = ez(t, 1.62, 2.0, 'inC');
        tf(r.A, `translate(${lerp(960, 900, z)} ${lerp(540, 640, z)})scale(${1 + 0.03 * clamp(t, 0, 2) + z * 4})translate(${-lerp(960, p[0], ez(t, 1.4, 1.7))} ${-lerp(540, p[1] - 40, ez(t, 1.4, 1.7))})`); op(r.A, 1 - ez(t, 1.84, 2.0, 'lin'));
        mv(r.pA, p[0], p[1] + 4, ((p[2] * 180) / PI) * 0.55, k); P.pose(r.RA, q, t); tf(r.mill, `translate(0 -88)rotate(${t * 60})`); mv(r.cA, t * 9, 0); mv(r.shad, t * 26, 0);
      }
      if (B) {
        op(r.B, ez(t, 1.82, 1.96, 'lin')); const z = 1 + 0.1 * (1 - ez(t, 1.82, 2.2, 'outC')) + 0.05 * ez(t, 2.4, 3.6, 'ioS'), sh = 9 * ring(t - 2.25, 60, 10); tf(r.B, `translate(${960 + sh} ${600 + sh})scale(${z})translate(-960 -600)`);
        const S = 1.28, x0 = 450, dx = (rev(t) - 2.24) * PER_REV * S; const x = x0 + dx, jump = t > 3.86 ? (t - 3.86) : 0, over = x > 1330;
        const stop = t > 2.0 && t < 3.6 ? 5 * ring(t - 2.3, 16, 5) : 0;
        mv(r.pB, x, 900 + (over ? 900 * jump * jump : 0) - 60 * Math.sin(clamp(jump * 7) * PI), stop + (over ? 6 : 0), S); const sho = ez(t, 2.85, 3.0, 'outB') * (1 - ez(t, 3.6, 3.75, 'ioC'));
        P2.pose(r.RB, q, t, { wind: clamp(0.25 + 0.75 * Math.abs(kf(t, [[1.9, 1], [2.4, 0.1], [3.6, 0.15], [3.9, 1]]))), head: -9 * sho, hold: [lerp(92, 128, sho), lerp(-184, -262, sho)] }); set(r.RB.let, 'visibility', t > 2.84 && t < 3.72 ? 'hidden' : 'visible');
        knightPose(t); const cl = seg(t, 2.25, 2.45); show(r.clang, cl > 0 && cl < 1); mv(r.clang, 762, 612, 30, 0.5 + cl); op(r.clang, 1 - cl);
        const sv = sho > 0.01; show(r.show, sv); if (sv) { mv(r.show, lerp(730, 800, sho), lerp(640, 470, sho), -6 + 5 * ring(t - 3.5, 40, 9), sho * (1 - 0.08 * hit(t - 3.5, 14))); let s = ''; for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + t * 0.7, R = 260 + 40 * Math.sin(t * 9 + i * 2); s += poly([[Math.cos(a - 0.09) * 60, Math.sin(a - 0.09) * 60], [Math.cos(a - 0.07) * R, Math.sin(a - 0.07) * R], [Math.cos(a + 0.07) * R, Math.sin(a + 0.07) * R], [Math.cos(a + 0.09) * 60, Math.sin(a + 0.09) * 60]]); } d(r.glow, s); const se = seg(t, 3.4, 3.5); show(r.seal, se > 0); tf(r.seal, `translate(-20 12)scale(${0.3 * (1 + 2.4 * (1 - E.inC(se)))})`); }
        let ds = ''; const du = t < 3 ? seg(t, 2.02, 2.7) : seg(t, 3.62, 4.0); if (du > 0 && du < 1) for (let i = 0; i < 7; i++) ds += circ((t < 3 ? x + 120 : x - 170) - i * 26 - du * 60, 896 - i * 5 * du, (15 - i) * (1 - du)); d(r.dustB, ds || 'M0 0');
      }
      const sv = t > 2.32 && t < 3.3; show(r.say, sv); if (sv) { const u = ez(t, 2.32, 2.44, 'outC') * (1 - ez(t, 3.16, 3.28, 'inC')); op(r.say, u); mv(r.say, 0, (1 - u) * 24); r.sayT.textContent = SAY.slice(0, Math.floor(clamp((t - 2.42) / 0.05, 0, SAY.length))); }
      if (C) {
        const w = t - 4, bank = kf(t, [[4, -11, 'lin'], [4.8, 5, 'ioS'], [6.1, -3, 'ioS']]); tf(r.cam, `translate(960 ${600 + 26 * Math.sin(w * 1.6)})rotate(${-bank * 0.7})scale(${1.1 + w * 0.05})translate(${-960 - w * 34} ${-566 - 34 + w * 14})`);
        mv(r.cC, -w * 16, 0); mv(r.gl1, 0, w * 34, 0, 1 + w * 0.05); mv(r.gl2, -w * 40, w * 150, 0, 1 + w * 0.12);
        const open = spr(t - 4.0), px = kf(t, [[3.96, 640, 'lin'], [4.5, 800, 'outC'], [6.1, 900, 'ioS']]), py = kf(t, [[3.96, 500], [4.3, 640, 'outC'], [5.1, 560, 'ioS'], [6.1, 600, 'ioS']]) + Math.sin(w * 3.1) * 8, ps = kf(t, [[3.96, 1.5], [4.6, 1.16, 'outC'], [6.1, 1.06, 'lin']]);
        mv(r.pC, px, py, bank, ps); const fl = Math.sin(w * 5) * 0.025; tf(r.gwL, `scale(${Math.max(0.02, open)} ${0.55 + 0.45 * open + fl})`); tf(r.gwR, `scale(${Math.max(0.02, open)} ${0.55 + 0.45 * open - fl})`); tf(r.gh, `rotate(${Math.sin(w * 2.4) * 4} 6 -130)`);
        const c = [], e = []; for (let i = 0; i <= 6; i++) { const u = i / 6; c.push([-28 - u * 236, -142 + u * 34 + Math.sin(t * 10 - u * 5) * 26 * u]); e.push([40 - u * 262, -116 + u * 112 + Math.sin(t * 10 - u * 5 - 0.7) * 24 * u]); } d(r.gcape, smooth(c) + 'L' + smooth(e.slice().reverse()).slice(1) + 'Z'); d(r.gcapeL, smooth([c[6], [(c[6][0] + e[6][0]) / 2 - 12, (c[6][1] + e[6][1]) / 2], e[6]])); tf(r.gsp, `rotate(${(t - 4) * 200 * Math.exp(-(t - 4) * 0.6)})`);
        birds.forEach((b, i) => { const u = ez(t, 4.1 + i * 0.05, 4.8 + i * 0.05, 'outC'); mv(r.bd[i], px + b[0] * lerp(2.2, 1, u) + Math.sin(w * 2 + i) * 10, py - 90 + b[1] + Math.cos(w * 2.3 + i * 1.3) * 12, bank * 0.6, b[2] * 1.7); const f = Math.sin(t * 15 + i * 0.9); d(r.bw[i], `M-8 2Q${-30} ${-26 * f - 6} -66 ${-30 * f}Q-34 ${-6 * f + 2} -4 8ZM8 2Q${22} ${-30 * f - 8} 40 ${-44 * f}Q26 ${-8 * f} 6 8Z`); });
        mv(r.sn, 1560 - w * 60, 300 + w * 60 + Math.sin(w * 2) * 16, Math.sin(w * 2.2) * 8, 1); mv(r.stam, px + 330, py - 40, 0, 1); set(r.stamA, 'stroke-dashoffset', w * 0.16); op(r.stam, ez(t, 4.3, 4.5));
        d(r.refl, oval(px - 40, 1010 + 10 * Math.sin(w * 3), 260 + 30 * Math.sin(w * 7), 9) + oval(px + 60, 1036, 150, 6));
        let s = ''; for (let i = 0; i < 9; i++) { const u = mod(w * 1.5 + i * 0.37, 1), y = 180 + i * 96, x = 2100 - u * 2600, l = 260 + (i % 3) * 120; s += `M${x} ${y + u * 50}q${l / 2} -10 ${l} -4q${-l / 2} 2 ${-l} 8Z`; } d(r.streak, s); op(r.streak, 0.5);
        const wi = r.el[0]; tf(wi, `translate(${960 - 216} ${1040 - 10 * hit(t - 4, 6)})scale(${0.92 + 0.35 * hit(t - 4, 4) + 0.05 * Math.sin(t * 8)})`);
      } else tf(r.el[0], 'translate(744 1040)scale(.92)');
      const wu = seg(t, 3.72, 4.34); show(r.wipe, wu > 0 && wu < 1); mv(r.wipe, lerp(3400, -1500, wu), 640, 0, 1);
      const bn = ez(t, 0.05, 0.4, 'outC') * (1 - ez(t, 1.66, 1.92, 'inC')); show(r.ban, bn > 0.001); mv(r.ban, 0, (1 - bn) * -300);
    };
    const exit = t => { const w = t - 4, px = kf(t, [[4.5, 800], [6.1, 900, 'ioS']]), py = kf(t, [[5.1, 560], [6.1, 600, 'ioS']]) + Math.sin(w * 3.1) * 8, s = 1.07; return { x: px + 172 * s, y: py - 122 * s, w: 30, rot: 10 }; };
    return { node: m.node, update, exit };
  },
};
const spr = t => (t <= 0 ? 0 : 1 - Math.exp(-8 * t) * Math.cos(15 * t));
