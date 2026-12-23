// 4.1 红黑拼贴风 —— 斜切海报。只有红、黑、白。鹈鹕是一张一张剪下来的定格姿态。
import { E, TAU, PI, clamp, ez, hit, kf, lerp, phase, quant, ring, rng, seg, ik, hash } from '../core/math.js';
import { poly, star, rays, torn, zigzag, halftone, spokes, circ, burst, xf } from '../core/geom.js';
import { path, rect, circle, g, text, line, mv, op, show, tf, d, set } from '../core/svg.js';

const R = '#d8121b', K = '#0b0a0a', W = '#f7f3ea';
const F = {
  big: "'BigruixianBlackGBV1.0','Source Han Sans CN Heavy','SimHei',sans-serif",
  king: "'CKTKingKong','Source Han Sans CN Heavy',sans-serif",
  song: "'Source Han Serif CN Heavy','Source Han Serif Heavy','SimSun',serif",
  shu: "'Alimama ShuHeiTi','Source Han Sans CN Heavy',sans-serif",
  xc: "'XiangcuiDazijitiW40','Source Han Serif CN Heavy',serif",
  con: "'寒蝉活黑体_復 ConBold','Source Han Sans CN Heavy',sans-serif",
  en: "'Anton','Impact',sans-serif", en2: "'HelveticaInserat','Impact',sans-serif", ty: "'Underwood Champion','Courier New',monospace",
};
const STEP = 8; // 每秒 8 张定格

/* ---------- 邮戳：锯齿方章「急件」 ---------- */
function toothSquare(h, n, a) {
  return poly([...zigzag(-h, -h, h, -h, n, a).slice(0, -1), ...zigzag(h, -h, h, h, n, a).slice(0, -1), ...zigzag(h, h, -h, h, n, a).slice(0, -1), ...zigzag(-h, h, -h, -h, n, a).slice(0, -1)]);
}
function postmark() {
  return g({ tf: 'rotate(-9)' },
    path(toothSquare(80, 14, 6), { fill: K, tf: 'translate(7 8)' }),
    path(toothSquare(80, 14, 6), { fill: R }),
    path(poly([[-66, -66], [66, -66], [66, 66], [-66, 66]]), { fill: 'none', stroke: W, sw: 5 }),
    path(poly([[-66, 34], [-34, 66], [-66, 66]]), { fill: K }), path(poly([[66, -34], [34, -66], [66, -66]]), { fill: K }),
    text(-30, 26, '急', { size: 74, font: F.big, fill: W, anchor: 'middle', tf: 'rotate(4 -30 0)' }),
    text(32, 26, '件', { size: 74, font: F.big, fill: W, anchor: 'middle', tf: 'rotate(-3 32 0)' }),
    path('M-60 -40l30 -6M20 52l40 -5M-52 48l12 -3', { stroke: R, sw: 4, fill: 'none' }));
}

/* ---------- 鹈鹕：刀剪出来的多边形 ---------- */
const RW = 62, RH = [-95, -62], FH = [95, -62], BB = [-8, -60], CR = 26, HIP = [-40, -166], GEAR = 1.55;
export const PER_REV = TAU * RW * GEAR;
const BODY = [[-158, -222], [-104, -226], [-34, -256], [20, -266], [60, -252], [86, -226], [72, -194], [26, -170], [-40, -156], [-96, -170], [-126, -186], [-150, -176], [-136, -196], [-164, -200], [-142, -210]];
const NECK = [[28, -232], [52, -304], [56, -336], [74, -362], [52, -372], [80, -376], [66, -394], [104, -376], [130, -364], [134, -338], [112, -318], [106, -290], [106, -258], [84, -200]];
const UPPER = [[124, -366], [150, -362], [300, -324], [308, -308], [296, -300], [288, -312], [132, -334]];
const POUCH = [[106, -322], [134, -334], [288, -310], [270, -276], [232, -244], [186, -226], [142, -232], [114, -268]];
const EYE = [[92, -352], [122, -360], [116, -344], [100, -342]];
const WINGS = [ // 三张翅膀姿态
  [[44, -244], [-8, -240], [-70, -232], [-46, -216], [-94, -206], [-52, -198], [-86, -180], [-28, -180], [22, -190], [52, -214]],
  [[44, -244], [4, -276], [-62, -314], [-52, -286], [-112, -300], [-82, -270], [-126, -268], [-78, -244], [-20, -214], [40, -208]],
  [[46, -246], [22, -310], [-22, -398], [-26, -352], [-76, -396], [-62, -338], [-116, -362], [-82, -304], [-112, -300], [-60, -258], [0, -222], [40, -214]],
];
const POSES = [ // rot, dy, 翅膀, 头前探, 围巾
  { r: 0, y: 0, w: 0, h: 0, s: [[60, -262], [0, -286], [-70, -268], [-52, -286], [-120, -300], [-30, -304], [40, -290]] },
  { r: 3, y: -5, w: 1, h: 5, s: [[60, -262], [10, -300], [-60, -318], [-40, -326], [-112, -356], [-20, -340], [46, -290]] },
  { r: -3, y: 2, w: 2, h: -5, s: [[60, -262], [6, -278], [-50, -250], [-44, -272], [-124, -262], [-40, -296], [42, -290]] },
  { r: 2, y: -5, w: 1, h: 4, s: [[60, -262], [0, -296], [-78, -290], [-54, -304], [-130, -326], [-24, -322], [44, -290]] },
];
const limb = (a, b, w0, w1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / L, y = (b[0] - a[0]) / L; return [[a[0] + x * w0, a[1] + y * w0], [b[0] + x * w1, b[1] + y * w1], [b[0] - x * w1, b[1] - y * w1], [a[0] - x * w0, a[1] - y * w0]]; };

function letterMark(k, o = {}) { // 剪纸信封，120×78，中心原点
  return g({ k, ...o },
    path(poly([[-62, -40], [61, -38], [60, 41], [-60, 39]]), { fill: W, stroke: K, sw: 5, join: 'miter' }),
    path(poly([[-58, -37], [2, 8], [57, -35]]), { fill: R, stroke: K, sw: 4 }),
    rect(34, -30, 18, 22, { fill: K, stroke: W, sw: 2 }));
}
export function rig() {
  const wheel = (k, x, y) => g({ k, tf: `translate(${x} ${y})` },
    circle(0, 0, RW + 4, { fill: W }), circle(0, 0, RW, { fill: K }), circle(0, 0, RW - 11, { fill: W }),
    g({ k: k + 's' }, path([0, 1, 2, 3, 4, 5].map(i => { const a = i * TAU / 6; return poly([[Math.cos(a) * 52, Math.sin(a) * 52], [Math.cos(a + 0.34) * 52, Math.sin(a + 0.34) * 52], [Math.cos(a + 0.2) * 6, Math.sin(a + 0.2) * 6]]); }).join(''), { fill: K }), path(poly([[52, 0], [Math.cos(0.34) * 52, Math.sin(0.34) * 52], [6, 1]]), { fill: R })),
    circle(0, 0, 11, { fill: R, stroke: K, sw: 4 }));
  const frame = poly([RH, [-42, -146], [72, -150], BB], true);
  const markup = g({ k: 'pel' },
    g({ k: 'farleg' }, path('', { k: 'ft[]', stroke: W, sw: 8, fill: W }), path('', { k: 'fs[]', stroke: W, sw: 8, fill: W }), path('', { k: 'ff[]', stroke: W, sw: 8, fill: W }),
      path('', { k: 'ft[]', fill: K }), path('', { k: 'fs[]', fill: K }), path('', { k: 'ff[]', fill: K })),
    wheel('rw', ...RH), wheel('fw', ...FH),
    path(frame, { fill: 'none', stroke: W, sw: 17, join: 'miter' }), path(poly([FH, [70, -160], [64, -186]], false), { fill: 'none', stroke: W, sw: 17 }),
    path(frame, { fill: 'none', stroke: K, sw: 9, join: 'miter' }), path(poly([[-42, -146], [-50, -160]], false), { stroke: K, sw: 9 }),
    path(poly([FH, [70, -160], [64, -190], [100, -196]], false), { fill: 'none', stroke: K, sw: 9, join: 'miter' }),
    path(poly([[-38, -141], [66, -145]], false), { stroke: R, sw: 4 }), path(poly([[-78, -166], [-18, -164], [-26, -152], [-70, -152]]), { fill: K, stroke: W, sw: 3 }),
    g({ k: 'crank', tf: `translate(${BB})` }, circle(0, 0, 17, { fill: K, stroke: W, sw: 3 }), path(poly([[0, -5], [CR, -4], [CR, 4], [0, 5]]), { fill: R }), path(poly([[0, -5], [-CR, -4], [-CR, 4], [0, 5]]), { fill: K, stroke: W, sw: 1.5 })),
    path(poly([[104, -204], [176, -206], [164, -152], [112, -152]]), { fill: K, stroke: W, sw: 5 }), path('M118 -200L124 -156M136 -201L136 -156M154 -202L149 -156M108 -186L172 -188M110 -170L168 -171', { stroke: W, sw: 2.5 }),
    letterMark('let', { tf: 'translate(146 -214) rotate(-8) scale(.78)' }),
    path(poly([[108, -206], [172, -208], [170, -196], [109, -194]]), { fill: K }),
    g({ k: 'up' },
      path('', { k: 'scarf', fill: R, stroke: W, sw: 6, po: 'stroke', join: 'miter' }),
      g({ k: 'wf[]', tf: 'translate(-14 6)' }, ...WINGS.map((w, i) => path(poly(w), { k: 'wingB[]', fill: K, stroke: W, sw: 7, po: 'stroke' }))),
      path(poly(BODY), { fill: K, stroke: W, sw: 10, po: 'stroke' }),
      g({ k: 'head' },
        path(poly(NECK), { fill: K, stroke: W, sw: 10, po: 'stroke' }), path(poly(UPPER), { fill: K, stroke: W, sw: 10, po: 'stroke' }), path(poly(POUCH), { fill: R, stroke: W, sw: 8, po: 'stroke' }),
        path(poly(NECK), { fill: K }), path(poly(UPPER), { fill: K }), path(poly([[140, -331], [284, -311], [292, -305], [270, -304]]), { fill: W }),
        path(poly([[132, -308], [150, -262], [186, -244], [156, -270]]), { fill: W }), path(poly([[166, -306], [184, -270], [214, -256], [190, -280]]), { fill: W }), path(poly([[204, -304], [218, -282], [240, -274], [224, -290]]), { fill: W }),
        path(poly(EYE), { fill: W }), path(poly([[104, -354], [114, -357], [111, -345], [105, -344]]), { fill: R }),
        path(poly([[62, -330], [70, -338], [66, -296], [54, -268], [44, -258]]), { fill: R }), path(poly([[140, -360], [292, -321], [288, -317], [146, -350]]), { fill: R })),
      path(poly([[-100, -214], [-34, -244], [18, -254], [-30, -236]]), { fill: R }),
      path(poly([[-20, -172], [30, -178], [66, -200], [40, -170]]), { fill: R }),
      g({ k: 'wn' }, ...WINGS.map((w, i) => g({ k: 'wingA[]' }, path(poly(w), { fill: K, stroke: W, sw: 7, po: 'stroke' }),
        path(i === 0 ? poly([[20, -232], [-52, -226], [-30, -214], [-70, -203], [10, -206]]) : i === 1 ? poly([[24, -240], [-40, -290], [-34, -272], [-84, -282], [-20, -236]]) : poly([[28, -246], [-16, -356], [-20, -324], [-58, -364], [-30, -290]]), { fill: R })))),
      path('', { k: 'arm[]', fill: W, stroke: W, sw: 7 }), path('', { k: 'arm[]', fill: K })),
    g({}, path('', { k: 'nt[]', fill: W, stroke: W, sw: 8 }), path('', { k: 'ns[]', fill: W, stroke: W, sw: 7 }), path('', { k: 'nf[]', fill: W, stroke: W, sw: 7 }),
      path('', { k: 'nt[]', fill: K }), path('', { k: 'ns[]', fill: R }), path('', { k: 'nf[]', fill: R })));
  return {
    markup,
    /** q：踏板圈数（已量化） */
    pose(r, q) {
      const a = q * TAU, p = POSES[((Math.floor(q * 4 + 1e-4) % 4) + 4) % 4];
      tf(r.rws, `rotate(${(a * GEAR * 180) / PI})`); tf(r.fws, `rotate(${(a * GEAR * 180) / PI + 40})`);
      tf(r.crank, `translate(${BB})rotate(${(a * 180) / PI})`);
      tf(r.up, `translate(0 ${p.y})rotate(${p.r} -30 -160)`); tf(r.head, `translate(${p.h} -20)rotate(${p.h * 0.5 - 3} 70 -240)`);
      d(r.scarf, poly(p.s));
      r.wingA.forEach((e, i) => show(e, i === p.w)); r.wingB.forEach((e, i) => show(e, i === p.w));
      const arm = [...limb([54, -226 + p.y], [84, -200], 13, 8), ...[]]; const ap = poly([arm[0], arm[1], [104, -204], [106, -190], [84, -188], arm[3]]);
      r.arm.forEach(e => d(e, ap));
      const leg = (th, T, S, Ft) => {
        const px = BB[0] + Math.cos(th) * CR, py = BB[1] + Math.sin(th) * CR, hy = HIP[1] + p.y, kn = ik(HIP[0], hy, px - 4, py - 8, 72, 74, -1);
        const A1 = poly(limb([HIP[0], hy], kn, 17, 8)), B1 = poly(limb(kn, [px - 4, py - 8], 7, 5)), C1 = poly([[px - 12, py - 14], [px + 2, py - 12], [px + 34, py + 2], [px + 30, py + 8], [px - 16, py + 6]]);
        T.forEach(e => d(e, A1)); S.forEach(e => d(e, B1)); Ft.forEach(e => d(e, C1));
      };
      leg(a, r.nt, r.ns, r.nf); leg(a + PI, r.ft, r.fs, r.ff);
    },
  };
}

/* ---------- 画外砸下来的巨印 ---------- */
const giantStamp = () => g({ k: 'gs' },
  path(poly([[-40, -430], [260, -1500], [700, -1400], [170, -400]]), { fill: K, stroke: W, sw: 14, po: 'stroke' }),
  path(poly([[-70, -520], [210, -430], [176, -350], [-96, -430]]), { fill: W, stroke: K, sw: 10 }), path(star(52, -436, 40, 17, 5, -1.2), { fill: R }),
  path(poly([[-58, -430], [58, -430], [66, -224], [-66, -224]]), { fill: R, stroke: W, sw: 14, po: 'stroke' }), path(poly([[20, -430], [58, -430], [66, -224], [26, -224]]), { fill: K }),
  path(poly([[-150, -490], [-96, -530], [150, -462], [158, -340], [120, -286], [-60, -286], [-130, -322], [-164, -390]]), { fill: K, stroke: W, sw: 14, po: 'stroke' }),
  path('M-140 -442L-10 -412M-150 -394L6 -370M-136 -342L10 -328', { stroke: W, sw: 9, fill: 'none' }), path(poly([[-164, -390], [-150, -490], [-120, -508], [-118, -330]]), { fill: R }),
  path(poly([[-250, -230], [250, -230], [300, -40], [-300, -40]]), { fill: R, stroke: W, sw: 14, po: 'stroke' }), path(poly([[110, -230], [250, -230], [300, -40], [136, -40]]), { fill: K }), path(poly([[-234, -214], [70, -214], [74, -192], [-240, -192]]), { fill: W }), path(poly([[-262, -118], [84, -118], [86, -104], [-266, -104]]), { fill: K }),
  path(poly([[-300, -40], [300, -40], [290, 6], [-290, 6]]), { fill: K, stroke: W, sw: 14, po: 'stroke' }));

/* ---------- 人群 ---------- */
function figure(i, rg) {
  const h = rg.f(0.9, 1.18), hat = i % 5, sign = '急让快件路冲信闪'[i % 8], red = i % 3 === 1, slow = i === 6;
  const head = [[-30, -196], [-14, -224], [18, -226], [32, -200], [26, -168], [-20, -166]];
  const bw = 86, bh = 74, tilt = rg.f(-9, 9);
  return g({ k: 'fig[]', tf: '' }, g({ tf: `scale(${h})` },
    path(poly([[30, -150], [42, -154], [58, -330], [46, -330]]), { fill: K, stroke: W, sw: 6, po: 'stroke' }),
    path(poly([[-70, 60], [-62, -110], [-30, -150], [34, -150], [66, -106], [76, 60]]), { fill: K, stroke: W, sw: 8, po: 'stroke' }),
    path(poly([[28, -140], [66, -210], [40, -262], [62, -268], [92, -206], [56, -108]]), { fill: K, stroke: W, sw: 6, po: 'stroke' }),
    path(poly(head), { fill: K, stroke: W, sw: 8, po: 'stroke' }),
    hat === 0 ? path(poly([[-44, -204], [44, -210], [34, -220], [22, -252], [-20, -248], [-28, -214]]), { fill: R, stroke: W, sw: 5, po: 'stroke' }) : hat === 2 ? path(poly([[-34, -200], [-24, -238], [10, -252], [40, -222], [54, -206], [30, -204]]), { fill: K, stroke: W, sw: 5, po: 'stroke' }) : hat === 3 ? path(poly([[-32, -206], [-44, -250], [-14, -232], [4, -262], [18, -232], [46, -246], [34, -200]]), { fill: K, stroke: W, sw: 5, po: 'stroke' }) : '',
    path(poly([[2, -204], [20, -208], [18, -199], [4, -197]]), { fill: W }), path(poly([[4, -186], [28, -192], [24, -172], [8, -174]]), { fill: hat === 2 ? W : R }),
    path(poly([[-62, 0], [-50, -96], [-34, -110], [-44, 30]]), { fill: red ? R : W }),
    g({ tf: `translate(52 -356) rotate(${tilt})` },
      path(poly([[-bw, -bh], [bw - 6, -bh + 6], [bw, bh - 4], [-bw + 5, bh]]), { fill: red ? R : W, stroke: K, sw: 8 }),
      text(0, 44, sign, { k: 'sg[]', size: 124, font: [F.big, F.song, F.king, F.xc][i % 4], fill: red ? W : i % 2 ? R : K, anchor: 'middle' }))));
}
/** 蜗牛：举着「慢件」小牌 */
const snail = () => g({ k: 'snail' }, path(poly([[-60, 0], [-50, -14], [-10, -18], [34, -16], [44, -48], [56, -52], [70, -40], [66, -8], [50, 0]]), { fill: K, stroke: W, sw: 6, po: 'stroke' }),
  path(poly([[-46, -14], [-52, -44], [-30, -72], [4, -74], [26, -50], [22, -18]]), { fill: R, stroke: W, sw: 6, po: 'stroke' }), path('M-8 -20L-34 -34L-24 -60L2 -58L8 -38L-10 -32L-14 -44', { fill: 'none', stroke: W, sw: 5, join: 'miter' }),
  path('M50 -50L46 -72M60 -48L66 -70', { stroke: K, sw: 5 }), circle(46, -74, 5, { fill: K, stroke: W, sw: 2 }), circle(67, -72, 5, { fill: K, stroke: W, sw: 2 }),
  path(poly([[-8, -72], [0, -72], [8, -150], [0, -150]]), { fill: K, stroke: W, sw: 3 }), path(poly([[-54, -206], [62, -200], [60, -142], [-50, -146]]), { fill: W, stroke: K, sw: 6 }), text(4, -156, '慢件', { size: 48, font: F.king, fill: K, anchor: 'middle' }));

const scrap = (x, y, w, h, fill, ch, font, size, color, rot, seed, k) => g({ k, tf: `translate(${x} ${y}) rotate(${rot})` },
  path(poly(torn([[-w / 2, -h / 2], [w / 2, -h / 2 + 5], [w / 2 - 4, h / 2], [-w / 2 + 5, h / 2 - 4]], 15, 4, seed)), { fill: K, tf: 'translate(9 10)' }),
  path(poly(torn([[-w / 2, -h / 2], [w / 2, -h / 2 + 5], [w / 2 - 4, h / 2], [-w / 2 + 5, h / 2 - 4]], 13, 4.5, seed + 9)), { fill: W }),
  path(poly([[-w / 2 + 9, -h / 2 + 8], [w / 2 - 9, -h / 2 + 12], [w / 2 - 12, h / 2 - 9], [-w / 2 + 12, h / 2 - 12]]), { fill }),
  text(0, size * 0.36, ch, { size, font, fill: color, anchor: 'middle' }));

const TILT = -16, YG = 742;
const rev = phase([[-1, -1, 1], [2, 2, 1], [2.5, 2.28, 0.24], [3.9, 2.6, 0.22], [5, 4.0, 1], [7, 6, 1]]);

export default {
  id: 'collage', no: 1, zh: '红黑拼贴风', en: 'Red-Black Collage',
  postmark,
  pelican(ctx) { const p = rig(), m = ctx.mount(p.markup); return { node: m.node, update: t => p.pose(m.r, quant(t, STEP)) }; },
  build(ctx) {
    const rg = rng(7), P = rig();
    const Xp = t => rev(t) * PER_REV;
    const X0 = Xp(2);
    /* 天空 */
    const dots = halftone(-300, -420, 2700, 1000, 34, (u, v) => 13 * clamp(1 - Math.hypot((u - 0.86) * 1.5, (v - 0.2)) * 1.25), PI / 5);
    const tower = (x, w, h, k, r) => { // 锋利的楼影
      const top = r.i(0, 3), s = r.sg() * r.f(12, 60);
      const pts = top === 0 ? [[x, 40], [x, -h + Math.max(0, s)], [x + w, -h + Math.max(0, -s)], [x + w, 40]] : top === 1 ? [[x, 40], [x, -h], [x + w * 0.42, -h], [x + w * 0.5, -h - 92], [x + w * 0.58, -h], [x + w, -h], [x + w, 40]] : top === 2 ? [[x, 40], [x, -h + 60], [x + w * 0.5, -h - 30], [x + w, -h + 60], [x + w, 40]] : [[x, 40], [x, -h], [x + w * 0.6, -h], [x + w * 0.6, -h + 74], [x + w, -h + 74], [x + w, 40]];
      let win = '';
      if (k) for (let yy = -h + 96; yy < -60; yy += 46) for (let xx = x + 16; xx < x + w - 22; xx += 34) if (r() < 0.42) win += poly([[xx, yy], [xx + 16, yy - 4], [xx + 16, yy + 20], [xx, yy + 24]]);
      return [poly(pts), win];
    };
    const sky = (seed, n, w0, w1, h0, h1, k) => { const r = rng(seed); let x = -900, a = '', b = ''; for (let i = 0; i < n; i++) { const w = r.f(w0, w1), t = tower(x, w, r.f(h0, h1), k, r); a += t[0]; b += t[1]; x += w + r.f(-6, 26); } return [a, b]; };
    const [farS] = sky(3, 26, 90, 200, 210, 470, 0), [nearS, nearW] = sky(11, 26, 120, 240, 90, 330, 1);
    /* 路面与剪报 */
    const roadTop = torn([[-1500, 0], [6200, 0], [6200, 96], [-1500, 96]], 17, 5, 5), half = PER_REV / 2;
    let dash = ''; for (let x = -1500; x < 6200; x += half) dash += poly([[x, 58], [x + 120, 52], [x + 112, 66], [x - 8, 72]]);
    let news = ''; for (let i = 0; i < 46; i++) { const x = -1400 + i * 164; for (let j = 0; j < 30; j++) if (rg() < 0.9) news += rect(x, 124 + j * 17, rg.f(70, 142), 5, { fill: K }); }
    const heads = ['急件出发', 'EXPRESS', '二十二种', 'PELICAN', '号外！', '22 WORLDS', '画风尽头', 'SPECIAL', '骑车送信', 'URGENT'].map((s, i) => { const x = -1300 + i * 720, w = /[A-Z]/.test(s) ? 470 : 600; return g({ tf: `translate(${x} ${200 + (i % 3) * 66}) rotate(${rg.f(-7, 7)})` }, path(poly(torn([[-26, -132], [w, -124], [w - 10, 40], [-14, 46]], 16, 5, 30 + i)), { fill: [W, R, K, W][i % 4], stroke: K, sw: 4 }), text(8, 8, s, { size: 138, font: /[A-Z]/.test(s) ? F.en : F.song, fill: [K, W, R, R][i % 4] })); }).join('');
    /* 人群位置：高光时刻身边 */
    const figs = []; for (let i = 0; i < 15; i++) figs.push([X0 - 360 + i * 186 + rg.f(-24, 24), 424 + (i % 2) * 70]);

    /* 特写 A：眼睛 */
    const eyeShot = g({ k: 'pa' },
      path(poly([[-420, -760], [560, -760], [330, 760], [-650, 760]]), { fill: K, tf: 'translate(26 22)' }),
      g({ clip: ctx.clip('pa', path(poly([[-420, -760], [560, -760], [330, 760], [-650, 760]]))) },
        rect(-700, -800, 1400, 1600, { fill: W }), path(rays(-40, -70, 1300, 26, 0.05, 0.42), { fill: R }),
        g({ k: 'paIn' },
          path(poly([[-430, 700], [-330, 250], [-300, -20], [-250, -220], [-330, -300], [-214, -290], [-300, -420], [-140, -330], [-170, -470], [-30, -350], [130, -330], [250, -230], [270, -60], [160, 40], [90, 190], [80, 700]]), { fill: K, stroke: W, sw: 18, po: 'stroke' }),
          path(poly([[236, -226], [900, -60], [900, 20], [250, -76]]), { fill: K, stroke: W, sw: 18, po: 'stroke' }), path(poly([[160, 30], [252, -70], [900, 40], [900, 420], [420, 330], [190, 190]]), { fill: R, stroke: W, sw: 18, po: 'stroke' }),
          path(poly([[300, -36], [900, 74], [900, 108], [330, 6]]), { fill: K }), path(poly([[-300, 160], [-262, -60], [-220, -190], [-232, 0], [-262, 330]]), { fill: R }), path(poly([[250, -210], [900, -46], [900, -24], [262, -172]]), { fill: R }),
          path(poly([[-130, -160], [60, -256], [226, -170], [120, -70], [-40, -76]]), { fill: W }), circle(66, -160, 62, { fill: R }), path(poly([[44, -224], [92, -222], [84, -98], [56, -100]]), { fill: K }), path(star(96, -190, 26, 7, 4, 0), { fill: W }),
          path(poly([[-150, -176], [66, -290], [248, -196], [60, -250]]), { fill: K }), path(halftone(-330, 40, 420, 600, 26, (u, v) => 9 * clamp(v * 1.2 - u * 0.3), 0.5), { fill: W }))),
      path(poly([[-420, -760], [560, -760], [330, 760], [-650, 760]]), { fill: 'none', stroke: W, sw: 22 }));
    /* 特写 B：踏板与车轮 */
    const wheelShot = g({ k: 'pb' },
      path(poly([[-620, -330], [640, -330], [540, 330], [-720, 330]]), { fill: K, tf: 'translate(24 22)' }),
      g({ clip: ctx.clip('pb', path(poly([[-620, -330], [640, -330], [540, 330], [-720, 330]]))) },
        rect(-760, -360, 1500, 720, { fill: R }), path(halftone(-760, -360, 1500, 720, 30, (u, v) => 11 * clamp(1.1 - v * 1.5), 0.4), { fill: K }),
        path(poly([[-760, 214], [760, 196], [760, 380], [-760, 380]]), { fill: K }), g({ k: 'pbDash' }, path([0, 1, 2, 3, 4, 5, 6].map(i => poly([[-1200 + i * 560, 268], [-960 + i * 560, 262], [-970 + i * 560, 292], [-1212 + i * 560, 298]])).join(''), { fill: W })),
        ...[-330, 330].map((x, i) => g({ tf: `translate(${x} 0)` }, circle(0, 0, 220, { fill: W }), circle(0, 0, 208, { fill: K }), circle(0, 0, 172, { fill: W }), g({ k: 'pbw[]' }, path([0, 1, 2, 3, 4, 5].map(j => { const a = j * TAU / 6; return poly([[Math.cos(a) * 176, Math.sin(a) * 176], [Math.cos(a + 0.34) * 176, Math.sin(a + 0.34) * 176], [Math.cos(a + 0.2) * 16, Math.sin(a + 0.2) * 16]]); }).join(''), { fill: K }), path(poly([[176, 0], [166, 59], [16, 4]]), { fill: R })), circle(0, 0, 34, { fill: R, stroke: K, sw: 12 }))),
        path(poly([[-330, 0], [-30, 8], [-120, -400]]), { fill: 'none', stroke: W, sw: 48 }), path(poly([[-330, 0], [-30, 8], [-120, -400]]), { fill: 'none', stroke: K, sw: 30 }), path('M-30 8L240 -400', { stroke: W, sw: 48 }), path('M-30 8L240 -400', { stroke: K, sw: 30 }),
        g({ k: 'pbc', tf: 'translate(-30 8)' }, circle(0, 0, 62, { fill: K, stroke: W, sw: 10 }), path(star(0, 0, 44, 18, 6), { fill: R }), path(poly([[0, -16], [104, -12], [104, 12], [0, 16]]), { fill: R, stroke: W, sw: 6 }), path(poly([[0, -16], [-104, -12], [-104, 12], [0, 16]]), { fill: K, stroke: W, sw: 6 })),
        path('', { k: 'pbl[]', fill: W, stroke: W, sw: 24 }), path('', { k: 'pbl[]', fill: K }), path('', { k: 'pbf[]', fill: W, stroke: W, sw: 20 }), path('', { k: 'pbf[]', fill: R })),
      path(poly([[-620, -330], [640, -330], [540, 330], [-720, 330]]), { fill: 'none', stroke: W, sw: 20 }));

    const title = g({ k: 'title' },
      ...[['红', R, W, F.big, 176, -6], ['黑', K, W, F.king, 184, 4], ['拼', W, K, F.song, 170, -3], ['贴', K, R, F.xc, 186, 6], ['风', R, W, F.shu, 172, -5]].map(([c, bg, fg, ft, h, ro], i) => scrap(i * 172, (i % 2) * 14, 160, h, bg, c, ft, 142, fg, ro, 40 + i, 'tc[]')),
      g({ k: 'ten' }, path(poly(torn([[-84, 118], [800, 104], [806, 186], [-78, 198]], 16, 4, 77)), { fill: K, stroke: W, sw: 6 }), text(-52, 178, 'RED-BLACK COLLAGE', { size: 68, font: F.en, fill: W, ls: 7 }), path(star(752, 146, 34, 14), { fill: R })));

    const head5 = [['急', R, W, F.big, 236], ['件', K, W, F.song, 236], ['', W, R, F.en, 150], ['鹈', W, K, F.shu, 236], ['鹕', R, W, F.king, 236]];
    const hx = [0, 232, 412, 596, 832];
    const headline = g({ k: 'hl' }, ...head5.map(([c, bg, fg, ft, h], i) => i === 2 ? g({ k: 'hc[]' }, path(star(0, 0, 66, 27, 5), { fill: K, stroke: W, sw: 14, po: 'stroke' }), circle(0, 0, 17, { fill: W })) : scrap(0, 0, 222, h, bg, c, ft, 196, fg, 0, 60 + i, 'hc[]')));

    const env = g({ k: 'env' },
      path(poly(torn([[-520, -318], [518, -322], [524, 316], [-516, 322]], 22, 5, 91)), { fill: K, tf: 'translate(26 30)' }), path(poly(torn([[-520, -318], [518, -322], [524, 316], [-516, 322]], 20, 5, 92)), { fill: W }),
      path((() => { let s = ''; for (let i = 0; i < 26; i++) { const x = -500 + i * 40; if (i % 2 === 0) s += poly([[x, -302], [x + 26, -302], [x + 12, -276], [x - 14, -276]]) + poly([[x, 278], [x + 26, 278], [x + 12, 304], [x - 14, 304]]); } return s; })(), { fill: R }),
      path((() => { let s = ''; for (let i = 0; i < 25; i++) { const x = -500 + i * 40; if (i % 2) s += poly([[x, -302], [x + 26, -302], [x + 12, -276], [x - 14, -276]]) + poly([[x, 278], [x + 26, 278], [x + 12, 304], [x - 14, 304]]); } return s; })(), { fill: K }),
      path('M-500 -262L0 70L500 -262', { fill: 'none', stroke: K, sw: 9, join: 'miter' }), path('M-500 270L-120 -12M500 270L120 -12', { stroke: K, sw: 6 }),
      g({ tf: 'translate(180 178)' }, text(0, 0, '收件人', { size: 60, font: F.king, fill: K }), path(poly([[196, -58], [312, -62], [318, 16], [192, 14]]), { fill: K }), path(poly([[318, -62], [246, -62], [318, 0]]), { fill: R, stroke: W, sw: 5 })),
      g({ tf: 'translate(386 -166) rotate(5)' }, path(poly([[-82, -92], [82, -92], [82, 92], [-82, 92]]), { fill: W, stroke: K, sw: 6, dash: '14 8' }), rect(-66, -76, 132, 152, { fill: K }), path(star(0, -8, 56, 23), { fill: R }), text(0, 66, '22', { size: 40, font: F.en, fill: W, anchor: 'middle' })),
      g({ k: 'seal', tf: 'translate(-160 26) rotate(2) scale(1.95)' }, postmark()));

    const m = ctx.mount(g({ k: 'root' },
      rect(-200, -200, 2320, 1480, { fill: R }),
      g({ k: 'wide' }, g({ tf: `rotate(${TILT} 960 540)` },
        g({ k: 'ray' }, path(rays(1560, 60, 2600, 22, 0, 0.36), { fill: W })), path(dots, { fill: K }),
        path(star(1560, 60, 300, 128, 5, -1.1), { fill: W, stroke: K, sw: 16 }), path(star(1560, 60, 190, 78, 5, -1.1), { fill: R }),
        g({ k: 'far' }, path(farS, { fill: W, stroke: K, sw: 5 })), g({ k: 'near' }, path(nearS, { fill: K, stroke: W, sw: 8, po: 'stroke' }), path(nearW, { fill: R })),
        g({ k: 'gnd' },
          rect(-1600, 60, 8000, 1500, { fill: W }), g({ op: 1 }, news), heads,
          path(poly(roadTop), { fill: K, stroke: W, sw: 16, po: 'stroke' }), path(dash, { fill: W })),
        g({ k: 'pelWrap' }, P.markup),
        g({ k: 'crowd' }, ...figs.map((f, i) => g({ tf: `translate(${f[0]} ${f[1]})` }, figure(i, rg))), g({ tf: `translate(${X0 + 640} 300) scale(1.2)` }, snail())),
        path('', { k: 'gust', fill: W, stroke: K, sw: 5 }), headline)),
      wheelShot, eyeShot, title,
      g({ k: 'close' }, rect(-200, -200, 2320, 1480, { fill: R }), g({ tf: `rotate(${TILT} 960 540)` },
        g({ k: 'ray2' }, path(rays(800, 566, 2200, 20, 0, 0.5), { fill: K })), path(halftone(-300, -500, 2600, 2000, 46, (u, v) => 15 * clamp(Math.abs(v - 0.5) * 2.2 - 0.5), 0.7), { fill: W }),
        path(burst(800, 566, 900, 560, 18, 5, 0.3), { k: 'boom', fill: W, stroke: K, sw: 14 }), env, giantStamp(),
        path(poly([[-900, 300], [-300, -900], [-200, -420], [160, -1000], [130, -400], [560, -900], [420, -240], [900, -520], [600, 60], [1100, 60], [500, 420], [900, 800], [100, 620], [-500, 900]]), { k: 'wipe', fill: K, stroke: W, sw: 30 }))),
      path((() => { const r = rng(21); let s = ''; for (let i = 0; i < 900; i++) { const x = r.f(0, 1920), y = r.f(0, 1080), a = r.f(0.6, 2.6); s += `M${x.toFixed(1)} ${y.toFixed(1)}l${a.toFixed(1)} ${(-a * 0.4).toFixed(1)}l${(-a * 0.3).toFixed(1)} ${a.toFixed(1)}Z`; } return s; })(), { fill: K }),
      path((() => { const r = rng(22); let s = ''; for (let i = 0; i < 700; i++) { const x = r.f(0, 1920), y = r.f(0, 1080), a = r.f(0.8, 3); s += `M${x.toFixed(1)} ${y.toFixed(1)}l${a.toFixed(1)} ${(a * 0.5).toFixed(1)}l${(-a * 0.5).toFixed(1)} ${a.toFixed(1)}Z`; } return s; })(), { fill: W })));
    const { r } = m;

    // 头条字的起飞点：前两个从标语牌上飞，其余从画外四角
    const from = [[1180, 900, -40, 0.5], [1560, 980, 60, 0.5], [2150, -300, 200, 2.2], [-420, -260, -220, 1.6], [2100, 1300, 260, 1.8]];
    const land = [2.75, 2.875, 3.0, 3.25, 3.5];
    const HL = [840, 330];
    const camOf = t => { // 倾斜坐标里鹈鹕所在屏幕位置与镜头倍率
      const z = kf(t, [[1.9, 1.5], [2.45, 1.12, 'ioC'], [3.7, 1.16, 'lin'], [4.9, 1.34, 'hold']]);
      const x = t < 4.5 ? kf(t, [[-0.6, 80], [0.0, 640, 'lin'], [0.7, 1120, 'outS'], [2.0, 1200, 'lin'], [2.5, 430, 'ioC'], [3.8, 480, 'lin']]) : kf(t, [[4.9, 640], [5.5, 1080, 'outQ'], [6.0, 1420, 'inQ'], [6.2, 1700, 'lin']]);
      return [x, z];
    };
    const update = t => {
      const tq = quant(t, STEP), q = rev(tq), [sx, z] = camOf(t), xp = q * PER_REV;
      const close = t >= 3.75 && t < 5.0;
      show(r.wide, !close); show(r.close, close);
      const sh = 26 * ring(t - 4.0, 70, 9);
      tf(r.root, `translate(${sh * 0.5} ${sh})`);
      if (!close) {
        tf(r.ray, `rotate(${quant(t, 4) * 6} 1560 60)`);
        mv(r.far, 500 - xp * 0.07 * z, YG - 60, 0, lerp(1, z, 0.25)); mv(r.near, 300 - xp * 0.16 * z, YG - 6, 0, lerp(1, z, 0.4));
        tf(r.gnd, `translate(${sx} ${YG})scale(${z})translate(${-xp} 0)`); tf(r.pelWrap, `translate(${sx} ${YG})scale(${z})`);
        P.pose(r, q);
        const cv = t > 1.7; show(r.crowd, cv);
        if (cv) {
          const up = t < 4.5 ? ez(t, 1.85, 2.2, 'outB') : 1, xc = t < 4.5 ? xp : xp - (Xp(5) - X0) + 120;
          tf(r.crowd, `translate(${sx} ${YG + (1 - up) * 520 + (t > 4.5 ? 80 : 0)})scale(${z})translate(${-xc} 0)`);
          r.fig.forEach((e, i) => { const b = Math.floor(t * 4 + i * 0.5) % 2; tf(e, `translate(0 ${b ? -16 : 0})rotate(${b ? 2.5 : -2.5})`); });
          r.sg.forEach((e, i) => { const u = seg(t, 2.32 + (i % 7) * 0.045, 2.95 + (i % 7) * 0.045); show(e, u < 1); if (u > 0) mv(e, 420 * u * u * (1 + (i % 3) * 0.6), -520 * E.inQ(u) - 40 * Math.sin(u * 6), u * (i % 2 ? 260 : -200)); else tf(e, ''); });
          tf(r.snail, `translate(${Math.floor(t * 4) * 3} 0)`);
        }
        const gu = seg(t, 2.25, 3.1); show(r.gust, gu > 0 && gu < 1);
        if (gu > 0 && gu < 1) { // 一阵风：三道锋利的弧
          let s = ''; for (let i = 0; i < 4; i++) { const v = clamp(gu * 1.5 - i * 0.12), x0 = lerp(-900, 2100, E.inQ(clamp(v - 0.18))), x1 = lerp(-500, 2300, E.outQ(v)), y = 900 - i * 190, w = 26 * Math.sin(PI * clamp(v)); if (x1 - x0 > 20) { const mx = (x0 + x1) / 2; s += `M${x0} ${y}Q${mx} ${y - 190} ${x1} ${y - 60}Q${mx} ${y - 190 + w * 2.4} ${x0} ${y}Z`; } }
          d(r.gust, s || 'M0 0');
        }
        const hv = t > 2.35; show(r.hl, hv);
        if (hv) r.hc.forEach((e, i) => {
          const a = land[i], u = seg(t, a - 0.42, a), w = E.inQ(u), f = from[i], k = 1 + 0.32 * hit(t - a, 9), jig = t > a ? (hash(Math.floor(t * 8), i) - 0.5) * 2.4 : 0;
          const L3 = t > 4.5, S3 = L3 ? 0.72 : 1, bx = L3 ? 250 : HL[0], by = L3 ? 165 : HL[1];
          show(e, u > 0); mv(e, lerp(f[0], bx + hx[i] * S3, w), lerp(f[1], by + (i % 2 ? 12 : -8) * S3, w), lerp(f[2], [-5, 4, 0, -4, 6][i], w) + jig, lerp(f[3], S3, w) * k);
        });
      } else {
        tf(r.ray2, `rotate(${quant(t, 8) * 9} 800 566)`);
        const k = 1 + 0.1 * (1 - ez(t, 3.75, 3.95, 'outC')) + 0.05 * ez(t, 4.3, 5, 'lin');
        tf(r.env, `translate(960 540)rotate(${1.5 * ring(t - 4, 40, 8)})scale(${k * (1 - 0.05 * hit(t - 4, 12))})`);
        show(r.seal, t >= 4.0); set(r.boom, 'visibility', t >= 4.0 && t < 4.42 ? 'visible' : 'hidden'); tf(r.boom, `translate(800 566)scale(${0.7 + 0.5 * ez(t, 4, 4.2, 'outC')})rotate(${Math.floor(t * 12) * 17})translate(-800 -566)`);
        const dn = t < 4.0 ? lerp(-1700, 0, E.inQ(seg(t, 3.76, 4.0))) : -2100 * E.inC(seg(t, 4.18, 4.55));
        mv(r.gs, 800 + (t > 4.18 ? 260 * E.inQ(seg(t, 4.18, 4.55)) : 0), 738 + dn, t < 4 ? 10 * (1 - seg(t, 3.76, 4.0)) : 12 * seg(t, 4.18, 4.55), 1.4, 1.4 - 0.13 * hit(t - 4, 16));
        const wu = seg(t, 4.72, 5.05); show(r.wipe, wu > 0); mv(r.wipe, lerp(-1500, 1000, E.ioS(wu)), lerp(1100, 560, wu), -20 + wu * 40, 1.5);
      }
      /* 分格 */
      const pa = t > 0.98 && t < 2.2; show(r.pa, pa);
      if (pa) { const x = t < 1.7 ? lerp(1500, 0, ez(t, 1.0, 1.16, 'outC')) : lerp(0, 1500, ez(t, 1.95, 2.12, 'inC')); mv(r.pa, 1440 + x, 520 - x * 0.28, 0, 1); const b = Math.floor(tq * 8) % 4; mv(r.paIn, (t - 1.0) * -26 + (b % 2) * 8, b % 2 ? -10 : 0, 0, 1 + 0.05 * (t - 1)); }
      const pb = t > 1.46 && t < 2.2; show(r.pb, pb);
      if (pb) {
        const x = t < 1.8 ? lerp(-1500, 0, ez(t, 1.5, 1.66, 'outC')) : lerp(0, -1500, ez(t, 1.95, 2.12, 'inC')); mv(r.pb, 560 + x, 800 - x * 0.28, TILT, 1);
        const a = q * TAU; r.pbw.forEach(e => tf(e, `rotate(${(a * GEAR * 180) / PI})`)); tf(r.pbc, `translate(-30 8)rotate(${(a * 180) / PI})`); mv(r.pbDash, -((q * TAU * 208 * GEAR) % 560), 0);
        const px = -30 + Math.cos(a) * 104, py = 8 + Math.sin(a) * 104, hx0 = -120, hy = -460, kn = ik(hx0, hy, px, py - 20, 300, 300, -1), L = poly([...limb([hx0, hy], kn, 60, 34).slice(0, 2), ...limb(kn, [px - 8, py - 26], 30, 18), ...limb([hx0, hy], kn, 60, 34).slice(2)]);
        r.pbl.forEach(e => d(e, L)); const Fp = poly([[px - 44, py - 46], [px + 6, py - 40], [px + 130, py + 4], [px + 120, py + 26], [px - 60, py + 22]]); r.pbf.forEach(e => d(e, Fp));
      }
      const tv = t < 2.35; show(r.title, tv);
      if (tv) { const out = ez(t, 2.05, 2.3, 'inC'); mv(r.title, 176 - out * 1500, 330 + out * 420, TILT, 1); r.tc.forEach((e, i) => { const a = 0.04 + i * 0.0625, u = ez(t, a, a + 0.12, 'outC'), j = (hash(Math.floor(t * 6), i + 9) - 0.5) * 3; mv(e, i * 172, (i % 2) * 14 - (1 - u) * 300, [-6, 4, -3, 6, -5][i] + j, 1 + 0.5 * (1 - u)); op(e, u > 0 ? 1 : 0); }); const v = ez(t, 0.4, 0.55, 'outC'); mv(r.ten, (1 - v) * -900, 0); }
    };
    const exit = t => { const [sx, z] = camOf(t), a = (TILT * PI) / 180, lx = sx + 152 * z - 960, ly = YG - 224 * z - 540; return { x: 960 + lx * Math.cos(a) - ly * Math.sin(a), y: 540 + lx * Math.sin(a) + ly * Math.cos(a), w: 30, rot: TILT - 10 }; };
    return { node: m.node, update, exit };
  },
};
