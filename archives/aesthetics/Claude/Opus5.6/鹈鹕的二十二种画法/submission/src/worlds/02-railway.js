// 4.2 星际列车风 —— 叠在星空上的航线星图。深色剪影、金色细线、车窗暖光。
import { E, TAU, PI, clamp, ez, hit, kf, lerp, mod, phase, ring, rng, seg, ik, noise1 } from '../core/math.js';
import { poly, smooth, brush, star, spokes, circ, rrect, arc, sample, track } from '../core/geom.js';
import { path, rect, circle, ellipse, g, text, line, mv, op, show, tf, d, set, draw } from '../core/svg.js';

const GOLD = '#f2d08a', GOLD2 = '#c79a4b', INK = '#0e1130', INK2 = '#191c4a', WARM = '#ffca72', PALE = '#fff3d2';
const F = { zh: "'三极锦宋简体 中粗','Source Han Serif CN SemiBold','STZhongsong',serif", en: "'Trajan Pro 3','Cormorant Garamond',serif", en2: "'Cormorant Garamond SemiBold','Cormorant Garamond','EB Garamond',serif" };

/* ---------- 邮戳：检票钳打出的星形孔 ---------- */
const roundStar = (R, r, k = 0.13) => { const p = []; for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r : R; p.push([Math.cos(a) * q, Math.sin(a) * q]); } return smooth(p, true, k * 0.5); };
function postmark(ctx) {
  const sky = ctx.rad('pmSky', [[0, '#3a3f9a'], [0.7, '#141640'], [1, '#090b24']], {});
  let ticks = ''; for (let i = 0; i < 60; i++) { const a = i * TAU / 60, r0 = i % 5 ? 84 : 79; ticks += `M${Math.cos(a) * r0} ${Math.sin(a) * r0}L${Math.cos(a) * 89} ${Math.sin(a) * 89}`; }
  const holes = []; const rg = rng(4); for (let i = 0; i < 26; i++) holes.push(circle(rg.f(-46, 46), rg.f(-46, 46), rg.f(0.6, 2), { fill: PALE, op: rg.f(0.5, 1) }));
  return g({},
    circle(0, 0, 92, { fill: 'none', stroke: GOLD2, sw: 2 }), path(ticks, { stroke: GOLD2, sw: 1.8 }), circle(0, 0, 74, { fill: 'none', stroke: GOLD2, sw: 1.2, dash: '1 6', cap: 'round' }),
    path(roundStar(68, 34), { fill: '#7a5a22', tf: 'translate(3 4)', op: 0.55 }), path(roundStar(68, 34), { fill: sky, stroke: '#fbe6b4', sw: 5 }),
    g({ clip: ctx.clip('pmStar', path(roundStar(66, 33))) }, holes.join(''), path('M-60 30Q0 -10 70 -36', { stroke: GOLD, sw: 2.5, fill: 'none' }), path('M-60 34Q0 -5 70 -31', { stroke: GOLD, sw: 1, fill: 'none', op: 0.7 }), circle(-14, 14, 9, { fill: '#8f7bff' }), ellipse(-14, 14, 17, 4.5, { fill: 'none', stroke: PALE, sw: 1.6, tf: 'rotate(-18 -14 14)' })),
    path(roundStar(68, 34), { fill: 'none', stroke: GOLD2, sw: 1.5 }));
}

/* ---------- 鹈鹕：细长、流线、像掐丝 ---------- */
const RW = 58, RH = [-102, -58], FH = [102, -58], BB = [-6, -56], CR = 25, HIP = [-34, -160], GEAR = 1.6;
export const PER_REV = TAU * RW * GEAR;
const BODY = [[-168, -196], [-118, -214], [-62, -240], [-4, -258], [46, -254], [76, -228], [70, -192], [28, -166], [-36, -160], [-96, -172], [-140, -186]];
const NECK = [[46, -226], [80, -250], [88, -290], [82, -326], [98, -358]];
export function rig(ctx, { fine = 1 } = {}) {
  const st = { fill: INK, stroke: GOLD, sw: 2.6 * fine, join: 'round' };
  const thin = { fill: 'none', stroke: GOLD, sw: 1.2 * fine, op: 0.75, cap: 'round' };
  const wheel = (k, [x, y]) => g({ tf: `translate(${x} ${y})` }, circle(0, 0, RW, { fill: INK, fo: 0.35, stroke: GOLD, sw: 3.2 * fine }), circle(0, 0, RW - 6, { fill: 'none', stroke: GOLD2, sw: 1.2 * fine }),
    g({ k }, path(spokes(0, 0, RW - 6, 20, 0, 9), { stroke: GOLD, sw: 0.9 * fine, op: 0.7 }), path(star(0, 0, 30, 12, 8, 0), { fill: 'none', stroke: GOLD2, sw: 1.2 * fine }), circle(0, -RW + 6, 3.4, { fill: PALE })), circle(0, 0, 7, { fill: GOLD }));
  const quill = (pts, w) => path(brush(pts, w, { n: 8 }), { ...st, sw: 1.8 * fine });
  const markup = g({ k: 'pel' },
    path('', { k: 'legF', fill: 'none', stroke: GOLD, sw: 9.5, cap: 'round', join: 'round' }), path('', { k: 'legF2', fill: 'none', stroke: INK, sw: 5.5, cap: 'round', join: 'round' }), path('', { k: 'footF', ...st, sw: 2 }),
    wheel('rw', RH), wheel('fw', FH),
    ...[[GOLD, 7.5], [INK, 3.4]].map(([c, w]) => path(`M${RH}L-38 -146L74 -152L${BB}ZM-38 -146L${BB}M${FH}Q92 -110 72 -164L68 -184Q84 -200 104 -192`, { fill: 'none', stroke: c, sw: w * fine, join: 'round', cap: 'round' })),
    path('M-66 -166Q-40 -174 -14 -160Q-36 -150 -62 -156Z', st),
    g({ k: 'crank', tf: `translate(${BB})` }, circle(0, 0, 15, { ...st }), path(star(0, 0, 12, 5, 8), { fill: GOLD }), path(`M0 0L${CR} 0M0 0L${-CR} 0`, { stroke: GOLD, sw: 4 * fine, cap: 'round' })),
    path('M-102 -66Q-50 -74 -6 -72M-102 -50Q-50 -44 -6 -40', { ...thin, dash: '3 3' }),
    g({ k: 'up' },
      quill([[-96, -196], [-150, -214], [-212, -206]], [20, 12, 0]), quill([[-92, -188], [-150, -196], [-200, -182]], [20, 12, 0]), quill([[-90, -180], [-136, -178], [-172, -160]], [18, 10, 0]),
      path(smooth(BODY, true), st), path(brush(NECK, [50, 34, 25, 22, 26], { n: 14 }), st),
      path(smooth(BODY, true), { fill: INK }), path(brush(NECK, [46, 30, 21, 18, 22], { n: 14 }), { fill: INK }),
      path('M66 -240Q96 -268 92 -300Q86 -330 98 -346', { ...thin }), path('M-120 -196Q-40 -226 40 -216M-104 -184Q-30 -204 48 -192', thin),
      g({ k: 'head' }, path('M90 -378Q70 -400 44 -398M86 -370Q60 -384 34 -376M84 -362Q64 -366 46 -354', { fill: 'none', stroke: GOLD, sw: 2 * fine, cap: 'round' }),
        path('M96 -352C112 -332 142 -300 178 -300C214 -300 250 -322 274 -334L118 -362Z', st), path('M118 -340Q150 -312 180 -312M128 -346Q160 -326 200 -322', thin),
        path('M84 -364C84 -384 102 -390 116 -382L272 -342C282 -338 280 -326 272 -326L120 -352C104 -342 84 -346 84 -364Z', st), path('M120 -368L262 -336', thin),
        circle(103, -368, 5, { fill: PALE }), circle(103, -368, 9, { fill: 'none', stroke: GOLD, sw: 1.2 })),
      g({ k: 'wing' }, ...[[[36, -240], [-40, -262], [-128, -268], [-176, -250]], [[34, -232], [-40, -244], [-120, -244], [-166, -224]], [[32, -224], [-36, -228], [-104, -222], [-146, -202]], [[30, -214], [-28, -212], [-82, -202], [-118, -184]]].map((p, i) => quill(p, [34, 30, 18, 0])),
        path('M40 -246Q58 -228 48 -206Q20 -196 -8 -206Q6 -232 40 -246Z', st)),
      path('', { k: 'arm', ...st })),
    g({ k: 'bask' }, g({ k: 'let', tf: 'translate(134 -208) rotate(-8)' }, path(rrect(-40, -27, 80, 54, 4), { fill: '#f7ecd0', stroke: GOLD2, sw: 2 }), path('M-39 -25L0 6L39 -25', { fill: 'none', stroke: GOLD2, sw: 1.8 }), rect(20, -21, 14, 17, { fill: '#6a5fd0' }), path(roundStar(8, 4), { k: 'hole', tf: 'translate(-22 9)', fill: INK })),
      path('M98 -194L170 -194L160 -146L108 -146Z', { fill: INK, fo: 0.9, stroke: GOLD, sw: 2.2 * fine }), path('M112 -194L118 -146M127 -194L129 -146M141 -194L139 -146M156 -194L150 -146M101 -178L167 -178M104 -162L164 -162', thin)),
    path('', { k: 'legN', fill: 'none', stroke: GOLD, sw: 11, cap: 'round', join: 'round' }), path('', { k: 'legN2', fill: 'none', stroke: INK, sw: 6.5, cap: 'round', join: 'round' }), path('', { k: 'footN', ...st, sw: 2 }));
  return {
    markup,
    pose(r, q, t = q) {
      const a = q * TAU, deg = a * 180 / PI, bob = Math.sin(a * 2) * 2.2;
      tf(r.rw, `rotate(${mod(deg * GEAR, 360)})`); tf(r.fw, `rotate(${mod(deg * GEAR + 50, 360)})`); tf(r.crank, `translate(${BB})rotate(${mod(deg, 360)})`);
      tf(r.up, `translate(0 ${bob})rotate(${Math.sin(a * 2 + 1) * 0.8} -30 -160)`); tf(r.head, `rotate(${Math.sin(a * 2 - 0.6) * 1.6} 90 -340)`); tf(r.wing, `rotate(${Math.sin(a * 2 + 0.6) * 1.6 + 2} 30 -230)`);
      d(r.arm, brush([[38, -222], [66, -196], [102, -196]], [24, 15, 6], { n: 8 }));
      const leg = (th, L, L2, Fo) => { const px = BB[0] + Math.cos(th) * CR, py = BB[1] + Math.sin(th) * CR, k = ik(HIP[0], HIP[1] + bob, px, py - 6, 68, 70, -1), s = `M${HIP[0]} ${HIP[1] + bob}L${k[0].toFixed(1)} ${k[1].toFixed(1)}L${px.toFixed(1)} ${(py - 6).toFixed(1)}`; d(L, s); d(L2, s); d(Fo, `M${px - 10} ${py - 7}L${px + 26} ${py + 3}L${px - 6} ${py + 4}Z`); };
      leg(a, r.legN, r.legN2, r.footN); leg(a + PI, r.legF, r.legF2, r.footF);
    },
  };
}

/* 车窗里的乘客，窗口 170×200，原点为窗底中点 */
const pax = [
  () => g({}, path('M-52 0Q-54 -62 -22 -72L22 -72Q54 -62 52 0Z', { fill: '#3c2a63' }), circle(0, -102, 40, { fill: '#4a3474' }), circle(-36, -134, 18, { fill: '#4a3474' }), circle(36, -134, 18, { fill: '#4a3474' }), circle(-13, -100, 6, { fill: PALE }), circle(15, -100, 6, { fill: PALE }), path('M-6 -84Q2 -76 10 -84', { stroke: PALE, sw: 3, fill: 'none', cap: 'round' })),
  () => g({}, path('M-58 0L-50 -56Q0 -78 50 -56L58 0Z', { fill: '#5a5f86' }), circle(0, -98, 48, { fill: '#cfd6ee' }), ellipse(4, -98, 35, 31, { fill: '#2a2e66' }), ellipse(-8, -110, 11, 6, { fill: '#fff', op: 0.75 }), circle(-6, -94, 5, { fill: GOLD }), circle(16, -94, 5, { fill: GOLD }), path('M34 -130L48 -156', { stroke: '#cfd6ee', sw: 4 }), circle(49, -159, 6, { fill: '#ff8a6b' })),
  () => g({}, path('M-54 0L-46 -62L0 -78L46 -62L54 0Z', { fill: '#2b2445' }), path('M-14 -70L0 -40L14 -70Z', { fill: PALE }), ellipse(0, -100, 32, 36, { fill: '#e8c7a0' }), path('M-50 -122Q0 -110 50 -122L46 -114Q0 -102 -46 -114Z', { fill: '#2b2445' }), rect(-32, -176, 64, 60, { fill: '#2b2445' }), rect(-32, -132, 64, 10, { fill: GOLD2 }), path('M-26 -86Q-12 -96 0 -86Q12 -96 26 -86Q14 -76 0 -80Q-14 -76 -26 -86Z', { fill: '#f7f0e4' }), circle(-11, -104, 4, { fill: INK }), circle(13, -104, 4, { fill: INK }), circle(13, -104, 10, { fill: 'none', stroke: GOLD2, sw: 2.5 })),
  () => g({}, path('M-48 0Q-46 -58 0 -64Q46 -58 48 0Z', { fill: '#24406b' }), path('M-40 -112L-46 -164L-14 -140Q0 -144 14 -140L46 -164L40 -112Q36 -66 0 -64Q-36 -66 -40 -112Z', { fill: '#2f5488' }), ellipse(-15, -106, 8, 10, { fill: '#baffd9' }), ellipse(17, -106, 8, 10, { fill: '#baffd9' }), ellipse(-14, -106, 2.4, 9, { fill: INK }), ellipse(18, -106, 2.4, 9, { fill: INK }), path('M-4 -90L4 -90L0 -85Z', { fill: '#ff9db0' }), path('M-58 -20Q-50 -52 -34 -46L-30 -14Z', { fill: '#2f5488' })),
  () => g({}, circle(0, -72, 46, { fill: '#f0c8a0' }), path('M-48 -80Q-44 -128 0 -128Q46 -126 48 -78Q26 -100 0 -98Q-24 -98 -48 -80Z', { fill: '#7a3b2c' }), circle(-15, -72, 5, { fill: INK }), circle(18, -72, 5, { fill: INK }), circle(1, -58, 8, { fill: '#ffb48f' }), ellipse(1, -40, 7, 9, { fill: '#a3483a' }), ...[-1, 1].map(s => g({}, circle(s * 58, -48, 15, { fill: '#f0c8a0' }), ...[-10, -3, 4, 11].map(o => circle(s * 58 + o, -63, 4.5, { fill: '#f0c8a0' })))), path('M-60 0Q-50 -30 0 -30Q50 -30 60 0Z', { fill: '#ff8a6b' })),
];
const snail = o => g(o, path('M-46 0Q-40 -12 -8 -12L30 -10Q44 -14 46 -34Q56 -40 62 -30Q62 -8 48 0Z', { fill: INK, stroke: GOLD, sw: 2 }), circle(-6, -28, 24, { fill: INK2, stroke: GOLD, sw: 2.4 }), path('M-6 -28m-4 0a5 5 0 1 1 9 3a11 11 0 1 1 -19 -8a17 17 0 1 1 27 21', { fill: 'none', stroke: GOLD, sw: 1.8 }), path('M50 -36L46 -54M56 -36L62 -52', { stroke: GOLD, sw: 1.8 }), circle(46, -56, 2.6, { fill: PALE }), circle(63, -54, 2.6, { fill: PALE }), g({ tf: 'translate(-8 -62) rotate(-8)' }, rect(-15, -10, 30, 20, { fill: PALE, stroke: GOLD2, sw: 1.4 }), path('M-15 -10L0 2L15 -10', { fill: 'none', stroke: GOLD2, sw: 1.2 })));

/* 22 颗星连成的鹈鹕座 */
const CON = [[0, 60], [60, 0], [120, 60], [60, 120], [300, 60], [360, 0], [420, 60], [360, 120], [180, 40], [110, -120], [290, -130], [30, -170], [120, -210], [240, -220], [300, -170], [310, -260], [320, -320], [360, -340], [460, -300], [590, -250], [470, -240], [390, -290]];
const CL = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [1, 9], [9, 8], [8, 1], [9, 10], [10, 8], [10, 5], [11, 12], [12, 13], [13, 14], [14, 10], [11, 9], [13, 15], [15, 16], [16, 17], [17, 18], [18, 19], [19, 20], [20, 21], [21, 14]];

const rev = phase([[-1, -1, 1], [3.25, 3.25, 1], [3.75, 3.54, 0.3], [4.25, 3.7, 0.3], [4.75, 4, 1], [7, 6.25, 1]]);

export default {
  id: 'railway', no: 2, zh: '星际列车风', en: 'Interstellar Railway',
  postmark,
  pelican(ctx) { const p = rig(ctx, { fine: 1.3 }), m = ctx.mount(p.markup); return { node: m.node, update: t => p.pose(m.r, t) }; },
  build(ctx) {
    const rg = rng(22);
    const sky = ctx.lin('sky', [[0, '#050818'], [0.42, '#11133f'], [0.78, '#2a1f63'], [1, '#3a2a72']]);
    const neb = (n, c, a) => ctx.rad(n, [[0, c, a], [0.45, c, a * 0.45], [1, c, 0]]);
    const n1 = neb('n1', '#4f6bff', 0.42), n2 = neb('n2', '#c06bff', 0.34), n3 = neb('n3', '#36c9d8', 0.26), n4 = neb('n4', '#ff9a5c', 0.24);
    const stars = (n, r0, r1, seed) => { const r = rng(seed); let s = ''; for (let i = 0; i < n; i++) { const x = r.f(0, 2400), y = r.f(-60, 1140), q = r0 + (r1 - r0) * r() ** 3; s += circ(x, y, q) + circ(x + 2400, y, q); } return s; };
    const tw = []; for (let i = 0; i < 26; i++) tw.push([rg.f(40, 1880), rg.f(20, 640), rg.f(5, 14), rg.f(0, 9)]);
    const win = ctx.lin('win', [[0, '#ffe9b0'], [0.5, WARM], [1, '#e8893f']]), body = ctx.lin('body', [[0, '#2c2f6c'], [0.35, '#1c1f50'], [1, '#101232']]), goldG = ctx.lin('gg', [[0, '#fff1c4'], [0.5, GOLD], [1, GOLD2]]);
    const planet = ctx.rad('pl', [[0, '#a9c6ff'], [0.5, '#5a6fd0'], [1, '#1f2468']], { cx: 0.35, cy: 0.3, r: 0.8 }), planet2 = ctx.rad('pl2', [[0, '#ffd9a8'], [0.55, '#d9764f'], [1, '#5a2148']], { cx: 0.35, cy: 0.3, r: 0.8 });

    /* ---- 镜头 A：星图大远景 ---- */
    const AX = 1020, AY = 2380, AR = 1780, onArc = a => [AX + Math.sin(a) * AR, AY - Math.cos(a) * AR];
    let sleepers = ''; for (let i = -70; i <= 70; i++) { const a = i * 0.0105, p = [Math.sin(a), -Math.cos(a)]; sleepers += `M${AX + p[0] * (AR - 7)} ${AY + p[1] * (AR - 7)}L${AX + p[0] * (AR + 5)} ${AY + p[1] * (AR + 5)}`; }
    const arcA = arc(AX, AY, AR, -PI / 2 - 0.72, -PI / 2 + 0.72);
    const orb = (x, y, r, o) => circle(x, y, r, { fill: 'none', stroke: GOLD, ...o });
    let tick = ''; for (let i = 0; i < 120; i++) { const a = i * TAU / 120, r0 = i % 10 ? 372 : 360; tick += `M${1420 + Math.cos(a) * r0} ${330 + Math.sin(a) * r0}L${1420 + Math.cos(a) * 382} ${330 + Math.sin(a) * 382}`; }
    const conBg = [[[180, 170], [290, 110], [380, 190], [520, 150], [470, 280], [380, 190]], [[820, 90], [900, 180], [1010, 140], [1080, 240]]];
    const node = (a, s, zh, en, dy) => { const p = onArc(a); return g({}, circle(p[0], p[1], 13, { fill: INK, stroke: goldG, sw: 3 }), circle(p[0], p[1], 5, { fill: PALE }), circle(p[0], p[1], 24, { fill: 'none', stroke: GOLD, sw: 1, dash: '3 5' }), path(`M${p[0]} ${p[1] + 26}v${dy}`, { stroke: GOLD, sw: 1.2, op: 0.7 }), text(p[0], p[1] + 54 + dy, zh, { size: 24, font: F.zh, fill: PALE, anchor: 'middle' }), text(p[0], p[1] + 78 + dy, en, { size: 16, font: F.en2, fill: GOLD, anchor: 'middle', ls: 2 })); };
    const carA = i => g({ k: 'ca[]' }, i === 0
      ? g({}, path('M-46 -8L-46 -40Q-46 -46 -40 -46L10 -46Q44 -44 52 -14L52 -8Z', { fill: body, stroke: GOLD, sw: 1.8 }), rect(-36, -38, 12, 14, { fill: WARM }), rect(-18, -38, 12, 14, { fill: WARM }), path('M4 -38L18 -36Q30 -32 34 -24L4 -24Z', { fill: WARM }), circle(50, -14, 4, { fill: '#fff' }), path('M54 -14L150 -34L150 6Z', { fill: PALE, op: 0.2 }))
      : g({}, path('M-46 -8L-46 -40Q-46 -46 -40 -46L40 -46Q46 -46 46 -40L46 -8Z', { fill: body, stroke: GOLD, sw: 1.8 }), ...[-36, -20, -4, 12, 27].map(x => rect(x, -37, 11, 15, { fill: WARM, rx: 3 })), path('M-46 -14L46 -14', { stroke: GOLD2, sw: 1.4 })), circle(-28, -6, 5, { fill: INK, stroke: GOLD, sw: 1.4 }), circle(28, -6, 5, { fill: INK, stroke: GOLD, sw: 1.4 }));
    const pA = rig(ctx, { fine: 1.9 }), pB = rig(ctx, { fine: 1.15 });

    const plate = g({ k: 'plate' },
      path('M150 -60L150 0M590 -60L590 0', { stroke: goldG, sw: 5 }), path('M130 -60L610 -60', { stroke: goldG, sw: 4 }), circle(130, -60, 7, { fill: GOLD }), circle(610, -60, 7, { fill: GOLD }),
      path(rrect(0, 0, 740, 282, 26), { fill: '#0b0e2c', fo: 0.94, stroke: goldG, sw: 5 }), path(rrect(14, 14, 712, 254, 18), { fill: 'none', stroke: GOLD2, sw: 1.6 }), ...[[14, 14], [726, 14], [14, 268], [726, 268]].map(([x, y]) => path(star(x, y, 15, 5, 4), { fill: GOLD, stroke: '#0b0e2c', sw: 4, po: 'stroke' })),
      text(370, 126, '星际列车风', { size: 96, font: F.zh, fill: PALE, anchor: 'middle', ls: 10 }), text(370, 174, 'INTERSTELLAR RAILWAY', { size: 34, font: F.en, fill: GOLD, anchor: 'middle', ls: 5 }),
      path('M40 198L700 198', { stroke: goldG, sw: 5 }), circle(370, 198, 11, { fill: '#0b0e2c', stroke: PALE, sw: 4 }), circle(60, 198, 6, { fill: GOLD }), path('M690 188L712 198L690 208Z', { fill: GOLD }),
      text(44, 242, '上一站　红黑拼贴风', { size: 25, font: F.zh, fill: GOLD }), text(700, 242, '下一站　奇幻冒险金饰风', { size: 25, font: F.zh, fill: GOLD, anchor: 'end' }));

    /* ---- 镜头 B：侧面并行跟拍 ---- */
    const CW = 1500, car = (x, o = {}) => {
      const wins = [150, 360, 570, 780, 990]; let s = '';
      s += path(`M${x} 0L${x} -386Q${x + 4} -430 ${x + 48} -432L${x + CW - 48} -432Q${x + CW - 4} -430 ${x + CW} -386L${x + CW} 0Z`, { fill: body, stroke: goldG, sw: 5 });
      s += path(`M${x + 40} -432Q${x + 70} -474 ${x + 150} -474L${x + CW - 150} -474Q${x + CW - 70} -474 ${x + CW - 40} -432Z`, { fill: '#15183f', stroke: GOLD2, sw: 3 });
      for (let i = 0; i < 9; i++) s += path(rrect(x + 170 + i * 135, -464, 70, 20, 8), { fill: WARM, op: 0.75 });
      s += path(`M${x + 14} -404L${x + CW - 14} -404M${x + 14} -92L${x + CW - 14} -92M${x + 14} -80L${x + CW - 14} -80`, { stroke: GOLD, sw: 2.4 }) + path(`M${x + 14} -30L${x + CW - 14} -30`, { stroke: GOLD2, sw: 6 });
      for (const w of wins) { const cx = x + w; s += path(`M${cx - 92} -116L${cx - 92} -300Q${cx - 90} -388 ${cx} -390Q${cx + 90} -388 ${cx + 92} -300L${cx + 92} -116Z`, { fill: '#0c0e29', stroke: GOLD, sw: 3 }) + path(`M${cx - 78} -128L${cx - 78} -298Q${cx - 76} -374 ${cx} -376Q${cx + 76} -374 ${cx + 78} -298L${cx + 78} -128Z`, { fill: win }) + path(`M${cx - 78} -300L${cx + 78} -300`, { stroke: '#b8763a', sw: 3, op: 0.6 }) + path(star(cx, -338, 15, 6, 4), { fill: '#fff8df', op: 0.9 }); }
      // 车门
      const dx = x + 1270; s += path(`M${dx - 92} -30L${dx - 92} -330Q${dx - 90} -396 ${dx} -398Q${dx + 90} -396 ${dx + 92} -330L${dx + 92} -30Z`, { fill: '#0c0e29', stroke: GOLD, sw: 4 }) + path(`M${dx - 78} -34L${dx - 78} -326Q${dx - 76} -384 ${dx} -386Q${dx + 76} -384 ${dx + 78} -326L${dx + 78} -34Z`, { fill: win });
      s += path(`M${x + 60} -56Q${x + 200} -70 ${x + 340} -56T${x + 620} -56T${x + 900} -56T${x + 1150} -56`, { fill: 'none', stroke: GOLD2, sw: 2 });
      return s;
    };
    const bogie = x => g({}, path(rrect(x - 130, -26, 260, 34, 10), { fill: '#0c0e29', stroke: GOLD2, sw: 3 }), ...[-78, 78].map(o => g({ tf: `translate(${x + o} 16)` }, circle(0, 0, 40, { fill: '#0c0e29', stroke: goldG, sw: 5 }), g({ k: 'tw[]' }, path(spokes(0, 0, 36, 8, 0, 9), { stroke: GOLD2, sw: 3 }), circle(0, -26, 4, { fill: PALE })), circle(0, 0, 9, { fill: GOLD }))));
    const conductor = g({ k: 'cond' }, // 车门口探身的列车员
      path('M-70 6L-84 -150Q-88 -226 -30 -246L34 -246Q92 -224 88 -150L80 6Z', { fill: '#1b2458', stroke: GOLD, sw: 4 }), path('M-8 -246L-4 0M-34 -244L2 -200L30 -244', { fill: 'none', stroke: GOLD, sw: 3 }), ...[-170, -128, -86, -44].map(y => circle(12, y, 6, { fill: GOLD })), path('M-84 -176L-34 -214M88 -176L44 -214', { stroke: GOLD, sw: 9 }),
      g({ k: 'chead' }, path('M-34 -262Q-38 -322 4 -326Q44 -322 40 -262Q30 -238 4 -238Q-26 -238 -34 -262Z', { fill: '#f1cfa9' }), path('M34 -300Q56 -290 42 -262Z', { fill: '#5d3a2e' }), path('M-36 -300Q-10 -312 42 -304L42 -286Q16 -300 -36 -290Z', { fill: '#5d3a2e' }),
        path('M-46 -312Q-54 -368 4 -372Q62 -368 54 -312Q4 -326 -46 -312Z', { fill: '#1b2458', stroke: GOLD, sw: 4 }), path('M-46 -312Q4 -326 54 -312L52 -298Q4 -312 -44 -298Z', { fill: GOLD }), path('M-44 -299Q-70 -296 -74 -284Q-40 -284 -10 -296Z', { fill: '#0c0e29', stroke: GOLD, sw: 2.5 }), path(star(2, -342, 15, 6.5), { fill: GOLD }),
        circle(-20, -276, 4.5, { fill: INK }), path('M-28 -258Q-18 -250 -8 -257', { stroke: '#7a4630', sw: 3, fill: 'none', cap: 'round' })),
      path('', { k: 'carm', fill: '#24306e', stroke: GOLD, sw: 4 }), g({ k: 'chand' }, circle(0, 0, 21, { fill: '#fff' }), path('M-12 6L-88 24L-96 44L-60 40L2 22Z', { fill: goldG, stroke: '#7a5a22', sw: 3 }), path('M-12 -4L-92 6L-98 -14L-60 -14L2 -16Z', { fill: goldG, stroke: '#7a5a22', sw: 3 })));
    // 放大镜（星图准星）
    const lens = g({ k: 'lens' },
      circle(0, 0, 330, { fill: '#0a0d2b', op: 0.55 }), circle(0, 0, 306, { fill: ctx.rad('lensBg', [[0, '#3b3f96'], [0.7, '#1a1c52'], [1, '#0d0f30']]) }),
      g({ clip: ctx.clip('lens', circle(0, 0, 300)) }, path(stars(60, 0.8, 2.4, 8), { fill: '#fff', op: 0.6, tf: 'translate(-400 -500)' }),
        g({ k: 'lenv' },
          g({ k: 'ticket' }, path('M-196 -92h392v36a16 16 0 0 0 0 32v76h-392v-76a16 16 0 0 0 0 -32Z', { fill: '#fdf0cc', stroke: GOLD2, sw: 3 }), rect(-184, -82, 368, 122, { fill: 'none', stroke: GOLD2, sw: 1.5 }), text(0, -26, '终点站：下一种画法', { size: 37, font: F.zh, fill: '#3a2a72', anchor: 'middle' }), text(0, 6, 'TERMINAL: THE NEXT STYLE', { size: 18, font: F.en, fill: GOLD2, anchor: 'middle', ls: 1 }), text(-170, 32, 'No. 0022', { size: 17, font: F.en2, fill: '#3a2a72' }), text(170, 32, '单程', { size: 17, font: F.zh, fill: '#3a2a72', anchor: 'end' })),
          path(rrect(-225, -52, 450, 272, 12), { fill: '#efe2c0', stroke: goldG, sw: 4 }), path('M-222 -48L0 96L222 -48', { fill: '#f9efd4', stroke: GOLD2, sw: 3 }), path('M-222 216L-50 66M222 216L50 66', { stroke: GOLD2, sw: 2, op: 0.7 }), path(rrect(-212, -39, 424, 246, 8), { fill: 'none', stroke: GOLD2, sw: 1.4 }),
          path(rect(0, 0, 0, 0)), g({ tf: 'translate(-158 14)' }, path(rrect(-34, -40, 68, 82, 3), { fill: '#4b46b0', stroke: '#fff', sw: 4 }), path(star(0, -4, 22, 9, 4), { fill: GOLD }), text(0, 34, '22', { size: 18, font: F.en, fill: '#fff', anchor: 'middle' })),
          g({ k: 'lhole', tf: 'translate(128 124)' }, path(roundStar(58, 29), { fill: '#9b7a3a', op: 0.5, tf: 'translate(3 4)' }), path(roundStar(58, 29), { fill: '#0c0f36', stroke: '#fff3cf', sw: 4 }), path(star(-8, 4, 9, 3, 4) + star(16, -12, 6, 2, 4) + circ(6, 18, 2.4) + circ(-20, -10, 2), { fill: PALE }))),
        g({ k: 'punch' }, path('M-20 -34L110 -72Q250 -110 420 -96L420 -58Q260 -66 120 -24L0 2Z', { fill: goldG, stroke: '#7a5a22', sw: 4 }), g({ k: 'pjaw' }, path('M-20 34L110 50Q250 70 420 66L420 104Q250 108 110 84L-20 66Z', { fill: goldG, stroke: '#7a5a22', sw: 4 })), circle(118, 12, 24, { fill: '#fff1c4', stroke: '#7a5a22', sw: 4 }), circle(118, 12, 8, { fill: '#7a5a22' }), path(rrect(-46, -48, 66, 44, 8), { fill: GOLD2, stroke: '#7a5a22', sw: 4 }))),
      circle(0, 0, 306, { fill: 'none', stroke: goldG, sw: 7 }), circle(0, 0, 322, { fill: 'none', stroke: GOLD, sw: 1.6 }), g({ k: 'lring' }, path((() => { let s = ''; for (let i = 0; i < 72; i++) { const a = i * TAU / 72, r1 = i % 6 ? 336 : 346; s += `M${Math.cos(a) * 326} ${Math.sin(a) * 326}L${Math.cos(a) * r1} ${Math.sin(a) * r1}`; } return s; })(), { stroke: GOLD, sw: 2 }), ...[0, 1, 2, 3].map(i => path(star(Math.cos(i * PI / 2) * 354, Math.sin(i * PI / 2) * 354, 17, 6, 4), { fill: GOLD }))),
      path(roundStar(34, 17), { k: 'chad', fill: '#efe2c0', stroke: GOLD2, sw: 2 }), g({ k: 'spark' }, path(rays8(), { fill: '#fff' })));

    const dust = []; for (let i = 0; i < 64; i++) dust.push([i / 64 * 1.3, rg.f(-200, -40), rg.f(-90, 20), rg.f(6, 19), rg.i(0, 2)]);
    const m = ctx.mount(g({},
      rect(0, 0, 1920, 1080, { fill: sky }),
      g({ k: 'neb' }, ellipse(420, 300, 760, 420, { fill: n1 }), ellipse(1480, 520, 820, 520, { fill: n2 }), ellipse(900, 1000, 900, 420, { fill: n3 }), ellipse(1750, 160, 460, 300, { fill: n4 })),
      g({ k: 's1' }, path(stars(330, 0.5, 1.4, 1), { fill: '#cfd8ff', op: 0.65 })), g({ k: 's2' }, path(stars(170, 0.8, 2.2, 2), { fill: '#fff', op: 0.85 })),
      g({ k: 'bigp' }, circle(0, 0, 128, { fill: planet }), path('M-122 -30Q0 6 122 -26M-126 12Q0 50 124 18M-104 66Q0 98 108 62', { fill: 'none', stroke: '#cfe0ff', sw: 6, op: 0.28 }), ellipse(0, 0, 226, 46, { fill: 'none', stroke: goldG, sw: 5, tf: 'rotate(-17)', dash: '520 200', doff: '-28' }), ellipse(0, 0, 252, 55, { fill: 'none', stroke: GOLD, sw: 1.5, op: 0.7, tf: 'rotate(-17)', dash: '560 240', doff: '-40' })),
      ...tw.map(q => path(star(0, 0, q[2], q[2] * 0.16, 4), { k: 'tws[]', fill: '#fff', tf: `translate(${q[0]} ${q[1]})` })),
      /* A */
      g({ k: 'A' },
        g({ op: 0.55 }, orb(1420, 330, 150, { sw: 1.4 }), orb(1420, 330, 232, { sw: 1.2, dash: '4 9' }), orb(1420, 330, 318, { sw: 1.2 }), orb(1420, 330, 386, { sw: 1.6 }), path(tick, { stroke: GOLD, sw: 1.2 }), path('M1420 -120L1420 780M960 330L1890 330', { stroke: GOLD, sw: 0.8, op: 0.6 })),
        g({ k: 'orbA' }, circle(1420 + 232, 330, 9, { fill: '#8fd0ff' }), circle(1420 - 150, 330, 13, { fill: planet2 }), circle(1420, 330 - 318, 7, { fill: PALE })), circle(1420, 330, 46, { fill: ctx.rad('sun', [[0, '#fff'], [0.4, '#ffe6a6'], [1, '#e39a45']]) }), path(star(1420, 330, 96, 10, 8), { fill: PALE, op: 0.55 }),
        ...conBg.map(c => g({}, path(poly(c, false), { fill: 'none', stroke: '#b9c4ff', sw: 1.2, op: 0.55 }), path(c.map(p => star(p[0], p[1], 9, 2.4, 4)).join(''), { fill: '#fff' }))),
        path(arcA, { fill: 'none', stroke: '#7fb0ff', sw: 34, op: 0.12 }), path(arcA, { fill: 'none', stroke: '#a7c8ff', sw: 16, op: 0.22 }), path(sleepers, { stroke: '#dfe8ff', sw: 2.4, op: 0.75 }), path(arcA, { fill: 'none', stroke: '#fff', sw: 3 }),
        node(-0.38, 1, '红黑拼贴', 'RED-BLACK', 6), node(0.34, 1, '奇幻冒险', 'FANTASY', 6), node(0.5, 1, '蓝白校园', 'CAMPUS', 6),
        ...[7, 6, 5, 4, 3, 2, 1, 0].map(carA), g({ k: 'pa', scope: 'RA' }, pA.markup), plate,
        text(1836, 1022, 'STAR CHART · LINE 22', { size: 24, font: F.en, fill: GOLD, anchor: 'end', ls: 3 }), text(1836, 986, '画风星域航线图', { size: 26, font: F.zh, fill: PALE, anchor: 'end', ls: 4 })),
      /* B */
      g({ k: 'B' },
        g({ k: 'conS' }, ...CL.map(([a, b]) => path(`M${CON[a][0]} ${CON[a][1]}L${CON[b][0]} ${CON[b][1]}`, { k: 'cl[]', pathLength: 1, dash: '1 1.1', stroke: GOLD, sw: 2.6, fill: 'none' })), ...CON.map((p, i) => path(star(p[0], p[1], i === 17 ? 24 : 13, i === 17 ? 6 : 3.4, 4), { k: 'cs[]', fill: '#fff' })), text(300, 196, '鹈 鹕 座', { k: 'cn', size: 34, font: F.zh, fill: PALE, anchor: 'middle', ls: 6 })),
        g({ k: 'train' }, path('M-3000 58L9000 58', { stroke: '#8fb8ff', sw: 36, op: 0.16 }), path('M-3000 58L9000 58', { stroke: '#fff', sw: 4 }), g({ k: 'slp' }, path((() => { let s = ''; for (let i = 0; i < 40; i++) s += `M${-400 + i * 120} 50l-16 24`; return s; })(), { stroke: '#dfe8ff', sw: 4, op: 0.7 })),
          rect(-40, -24, 60, 16, { fill: GOLD2 }), path('M-150 -4L4 -4L4 -34L-150 -34Z', { fill: '#0c0e29', stroke: GOLD, sw: 3 }), path('M-146 -34L-146 -124L0 -124M-110 -34L-110 -124M-74 -34L-74 -124M-38 -34L-38 -124', { fill: 'none', stroke: goldG, sw: 4 }), g({ tf: 'translate(-84 -34) scale(1.15)' }, snail({ k: 'snail' })), circle(-146, -146, 14, { fill: '#ff6b5c' }), circle(-146, -146, 26, { fill: '#ff6b5c', op: 0.25 }), path('M-146 -124L-146 -160', { stroke: GOLD, sw: 4 }),
          bogie(240), bogie(1260), car(0), rect(1500, -40, 80, 18, { fill: GOLD2 }), bogie(1820), car(1580), bogie(2840),
          ...[150, 360, 570, 780, 990].map((x, i) => g({ clip: ctx.clip('w' + i, path(`M${x - 78} -128L${x - 78} -298Q${x - 76} -374 ${x} -376Q${x + 76} -374 ${x + 78} -298L${x + 78} -128Z`)) }, g({ k: 'pax[]' }, pax[i]()))),
          ...[1730, 1940, 2150].map((x, i) => g({ tf: `translate(${x} -128)` }, pax[(i + 1) % 5]())), g({ tf: 'translate(1250 -34)' }, conductor)),
        path('M-100 962L2020 962', { stroke: '#7fb0ff', sw: 46, op: 0.13 }), path('M-100 962L2020 962', { stroke: '#a7c8ff', sw: 20, op: 0.24 }), path('M-100 962L2020 962', { stroke: '#fff', sw: 4.5 }), g({ k: 'slpB' }, path((() => { let s = ''; for (let i = 0; i < 26; i++) s += `M${i * 95} 966l-34 34`; return s; })(), { stroke: '#dfe8ff', sw: 5, op: 0.8 })), path('M-100 1000L2020 1000', { stroke: '#dfe8ff', sw: 2.5, op: 0.6 }),
        g({ k: 'dust' }, ...dust.map(q => path(star(0, 0, q[3], q[3] * 0.28, 4), { k: 'du[]', fill: [GOLD, '#fff', '#bcd4ff'][q[4]] }))),
        g({ k: 'pb', scope: 'RB' }, pB.markup), lens),
      g({ op: 0.8 }, path('M40 76L40 40L76 40M1844 40L1880 40L1880 76M40 1004L40 1040L76 1040M1880 1004L1880 1040L1844 1040', { fill: 'none', stroke: goldG, sw: 3 }), ...[[40, 40], [1880, 40], [40, 1040], [1880, 1040]].map(([x, y]) => path(star(x, y, 14, 4, 4), { fill: GOLD })))));
    const { r } = m;
    const tA = t => 0.066 * t; // 弧上角速度基准
    const PX = 560, SC = 1.42;
    const trainX = t => kf(t, [[1.5, 470, 'lin'], [2, 210, 'lin'], [3.4, -140, 'lin'], [3.8, -200, 'outS'], [4.4, -214, 'lin'], [6, -160, 'inS']]);
    const update = t => {
      const q = rev(t), B = t > 1.62, A = t < 2.1;
      mv(r.s1, -mod(60 + t * 26, 2400), 0); mv(r.s2, -mod(200 + t * 70, 2400), 0); mv(r.neb, -t * 10, 0); mv(r.bigp, 330 - t * 9, 250 + t * 2);
      r.tws.forEach((e, i) => op(e, 0.25 + 0.75 * Math.abs(Math.sin(t * 2.2 + tw[i][3]))));
      show(r.A, A); show(r.B, B);
      if (A) {
        const z = ez(t, 1.55, 2.08, 'inC'), s = 1 + 0.05 * clamp(t, 0, 2) + z * 3.2;
        const lead = -0.16 + tA(t) * 0.86, pel = -0.4 + (q * PER_REV * 0.36) / AR; const f = onArc(pel + 0.05);
        tf(r.A, `translate(${lerp(960, 760, z)} ${lerp(540, 600, z)})scale(${s})translate(${-lerp(960, f[0], ez(t, 1.4, 1.9))} ${-lerp(540, f[1] - 50, ez(t, 1.4, 1.9))})`); op(r.A, 1 - ez(t, 1.8, 2.06, 'lin'));
        r.ca.forEach((e, j) => { const i = 7 - j, a = lead + 0.36 - i * 0.0555, p = onArc(a); mv(e, p[0], p[1] - 4, (a * 180) / PI); });
        const p = onArc(pel); mv(r.pa, p[0], p[1] - 3, (pel * 180) / PI, 0.36); pA.pose(r.RA, q);
        tf(r.orbA, `rotate(${t * 9} 1420 330)`); const v = ez(t, 0.02, 0.42, 'outC'), o = ez(t, 1.5, 1.85, 'inC'); mv(r.plate, 90, 690 + (1 - v) * 420 + o * 60); op(r.plate, 1 - o);
      }
      if (B) {
        const v = ez(t, 1.62, 2.12, 'outC'); op(r.B, ez(t, 1.66, 1.95, 'lin')); tf(r.B, `translate(960 700)scale(${lerp(0.62, 1, v)})translate(-960 -700)`);
        const go = ez(t, 4.95, 6.1, 'inQ'); // 列车沿弧线升向天顶
        tf(r.train, `translate(${lerp(trainX(t), 700, go)} ${lerp(668, -120, go)})rotate(${-13 * ez(t, 4.95, 5.9, 'ioS')})scale(${lerp(1, 0.34, go)})`);
        const dist = q * PER_REV * SC; mv(r.slpB, -mod(dist, 95), 0); mv(r.slp, -mod(dist * 0.82 + 4000 - trainX(t), 120), 0);
        const wa = mod((dist * 0.82 / 40) * 180 / PI, 360); r.tw.forEach(e => tf(e, `rotate(${wa})`));
        [150, 360, 570, 780, 990].forEach((x, i) => { const a = 1.95 + i * 0.25, u = t < a ? 0 : spr(t - a), look = Math.sin(t * 5 + i * 2) * 2.4; mv(r.pax[i], x + (1 - u) * (i % 2 ? 60 : -60), -122 + (1 - u) * 230, look, 1.12); });
        mv(r.snail, Math.sin(t * 2) * 3, 0);
        const ce = ez(t, 3.1, 3.5, 'outB'), cb = ez(t, 4.55, 4.95, 'ioC'), cx = ce * (1 - cb); show(r.cond, ce > 0 && t < 5.4); mv(r.cond, lerp(60, -56, cx), 0, -13 * cx);
        const hx = lerp(-40, -232, cx), hy = lerp(-120, -30, cx) + 6 * ring(t - 4, 40, 9); d(r.carm, brush([[-66, -190], [(-66 + hx) / 2 - 10, (-190 + hy) / 2 + 26], [hx, hy]], [52, 40, 28], { n: 8 })); mv(r.chand, hx, hy, -8);
        mv(r.pb, PX + 20 * Math.sin(t * 1.3), 962, 0, SC); pB.pose(r.RB, q);
        r.du.forEach((e, i) => { const c = dust[i], life = 1.3, a = mod(t - c[0], life) / life; if (a < 0) return; const x = PX - 150 * SC * 0.7 - a * 720, y = 950 + c[2] * a * 2.2 - 50 * a * (i % 3) - 150 * a * a; mv(e, x, y, a * 200, 1.4 * (1 - a) + 0.1); op(e, (1 - a) * 1.1); });
        const lo = ez(t, 3.45, 3.75, 'outB'), lc = ez(t, 5.05, 5.3, 'inC'), ls = lo * (1 - lc); show(r.lens, ls > 0.002);
        if (ls > 0.002) {
          mv(r.lens, 1500, 560, 0, ls); tf(r.lring, `rotate(${t * 26})`);
          const bite = seg(t, 3.72, 4.0), op2 = ez(t, 4.12, 4.4, 'inC'); mv(r.punch, 168 + (1 - E.outC(bite)) * 330 + op2 * 420, 108 + (1 - E.outC(bite)) * -40); tf(r.pjaw, `rotate(${t < 4 ? 17 * (1 - ez(t, 3.92, 4.0, 'inC')) : 14 * ez(t, 4.05, 4.2, 'outC')} 118 12)`);
          mv(r.lenv, 0, -60 + 8 * ring(t - 4, 50, 9), -5 + 2 * ring(t - 4, 40, 8)); show(r.lhole, t >= 4);
          const tk = ez(t, 4.3, 4.75, 'outC'), tk2 = ez(t, 4.78, 5.05, 'ioC'); mv(r.ticket, 0, lerp(-420, -92, tk) + tk2 * 40); show(r.ticket, tk > 0);
          const c = seg(t, 4.0, 4.9); show(r.chad, c > 0); mv(r.chad, 128 - c * 60, 64 - 420 * c + 90 * c * c, c * 520, 1 + c * 0.4); const sp = seg(t, 4, 4.3); show(r.spark, sp > 0 && sp < 1); mv(r.spark, 128, 66, t * 40, 0.5 + sp * 2.2); op(r.spark, 1 - sp);
        }
        // 打下来的小星飞上天，成了鹈鹕座的眼睛
        const cv = t > 5.0; show(r.conS, cv);
        if (cv) { mv(r.conS, 1130, 420, 0, 1.06); r.cl.forEach((e, i) => draw(e, ez(t, 5.05 + i * 0.018, 5.25 + i * 0.018, 'ioS'))); r.cs.forEach((e, i) => { const u = spr(t - 5.02 - i * 0.02); tf(e, `translate(${CON[i][0]} ${CON[i][1]})scale(${u})translate(${-CON[i][0]} ${-CON[i][1]})`); }); op(r.cn, ez(t, 5.4, 5.7, 'lin')); }
      }
    };
    return { node: m.node, update, exit: t => ({ x: PX + 20 * Math.sin(t * 1.3) + 160 * SC, y: 962 - 226 * SC, w: 30, rot: -8 }) };
  },
};
const spr = t => (t <= 0 ? 0 : 1 - Math.exp(-9 * t) * Math.cos(13 * t));
function rays8() { return star(0, 0, 110, 8, 4, 0) + star(0, 0, 64, 7, 4, PI / 4); }
