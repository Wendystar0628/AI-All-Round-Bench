// 编队：1 旗舰 + 16 近卫 + 28 前卫；三重编组、上下错层，随时间微调、展开、再收拢
import { hash, loopNoise, rotYPR, rotVec, lerp, smooth, clamp } from '../math.js';
import { T, EV, boost } from './timeline.js';
import { GUARD_NOZ, VAN_NOZ, GUARD_GUNS, GUARD, VAN } from '../models/escorts.js';
import { NOZZLES, TURRETS } from '../models/flagship.js';
const G = [ // 近卫：两侧、后方、上下
  [455, 10, 60], [-470, -30, 90], [430, 150, -210], [-440, 135, -170], [520, -120, -190], [-510, -150, -120], [420, 60, -560], [-430, 40, -600], [230, 215, -520], [-250, -205, -470], [345, -262, -70], [-240, 250, -230], [160, 20, -930], [-180, -70, -1010], [380, -190, -820], [-400, 190, -900],
];
const N = [ // 前卫：前方与外围两翼
  [480, 190, 640], [-345, -40, 680], [470, -110, 860], [-780, 150, 900], [560, 130, 520], [-600, -120, 560], [390, 190, 1060], [-420, -170, 1090], [660, 10, 1130], [-700, 40, 1180], [780, -170, 760], [-820, 170, 790], [860, 90, 360], [-900, -60, 380], [1010, -60, 920], [-1060, 80, 960], [560, -250, 1330], [-590, 240, 1370],
  [900, 230, -300], [-960, -230, -260], [820, -60, -820], [-860, 120, -860], [620, 240, -1260], [-640, -160, -1320], [300, -80, -1500], [-320, 170, -1560], [1180, 60, -1150], [-1240, -40, -1220],
];
export const SHIPS = [];
G.forEach((p, i) => SHIPS.push({ kind: 'guard', p, i, seed: hash(i, 501) })); N.forEach((p, i) => SHIPS.push({ kind: 'van', p, i, seed: hash(i, 502) }));
// 远处继续延伸的后列
const FAR = [[140, 120, -2050], [-170, -90, -2180], [560, -150, -1980], [-600, 90, -2060], [980, 150, -2240], [-1020, -170, -2350]]; FAR.forEach((p, i) => SHIPS.push({ kind: i % 2 ? 'guard' : 'van', p, i: i + 40, seed: hash(i, 503) }));
export const spread = t => (.45 * smooth(EV.spreadA0, EV.spreadA1, t) + .55 * smooth(EV.spread0, EV.spread1, t)) * (1 - smooth(EV.regroup0, EV.regroup1, t)); // 先在舰桥窗外拉开，开火前再展开一次
export const zDelay = z => clamp((1400 - z) / 3400) * 0.7;
export const boostAt = (t, z) => boost(t - ((t % T + T) % T > 40 ? zDelay(z) : 0));
export function shieldAt(t, z) { // {open 0..1, str, thin}
  const u = ((t % T) + T) % T; if (u < 20) { const k = smooth(0.6, 10.5, u); return { open: 1, str: 1 - 0.55 * k, thin: k }; } const s = EV.shield0 + clamp((1100 - z) / 3300) * EV.shieldSpan, o = clamp((u - s) / 2.7); return { open: o, str: smooth(0, 0.12, o), thin: 0 };
}
export function flagPose(t) { const aim = smooth(52, 55, t % T) * (1 - smooth(60, 66, t % T)); return { p: [loopNoise(t, T, 11, 2) * 5, loopNoise(t, T, 12, 2) * 4, loopNoise(t, T, 13, 2) * 4 + 0], r: rotYPR(loopNoise(t, T, 14, 2) * 0.006 * (1 - aim) + aim * -0.012, loopNoise(t, T, 15, 2) * 0.004 * (1 - aim) - aim * 0.010, loopNoise(t, T, 16, 2) * 0.010) }; }
export function shipPose(s, t) {
  const sp = spread(t), b = boost(t), k = s.i, sd = s.kind === 'guard' ? 100 : 200, u = ((t % T) + T) % T; let [x, y, z] = s.p; const ax = Math.abs(x);
  const front = s.kind === 'van' && z > 300; x *= 1 + sp * (front ? 0.34 : 0.13); y *= 1 + sp * (front ? 0.45 : 0.18); if (front) z -= sp * 90;
  z *= 1 + 0.05 * b; const bz = boostAt(t, z) - b; z += -bz * 220; // 加速沿舰列传开
  x += loopNoise(t, T, sd + k, 3) * 11; y += loopNoise(t, T, sd + k + 50, 3) * 9; z += loopNoise(t, T, sd + k + 90, 3) * 16;
  const dsp = (spread(t + 0.3) - spread(t - 0.3)) / 0.6, side = Math.sign(x);
  return { p: [x, y, z], r: rotYPR(loopNoise(t, T, sd + k + 130, 3) * 0.022 + side * dsp * 0.5, loopNoise(t, T, sd + k + 170, 3) * 0.014, loopNoise(t, T, sd + k + 210, 3) * 0.05 - side * dsp * 1.3), u };
}
export const local = (o, l) => { const v = rotVec(o.r, l); return [o.p[0] + v[0], o.p[1] + v[1], o.p[2] + v[2]]; };
export const nozzlesOf = kind => kind === 'guard' ? GUARD_NOZ : VAN_NOZ;
export { NOZZLES, TURRETS, GUARD_GUNS, GUARD, VAN };
