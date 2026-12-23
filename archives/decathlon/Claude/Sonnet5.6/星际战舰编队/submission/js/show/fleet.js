// 舰队编队、护卫舰位姿与时间函数
import { smooth } from '../core/math.js';
import { DURATION as T } from './camera.js';
import { GUARD_PD, MISSILE_SHIPS } from './battle.js';

const G = [
  GUARD_PD, [-340, 20, 150], [436, 62, -176], [-312, -52, -212], [392, 30, -430], [-424, 80, -424],
  [176, 286, -524], [-154, -172, -564], [566, -154, 24], [-524, -20, -12], [62, -232, 42], [-232, 204, 122],
  [-124, 266, 304], [-42, 236, -262], [372, -6, -1010], [304, 40, -1650], [-300, -92, -1852], [6, 60, -2800],
];
const V = [
  ...MISSILE_SHIPS, [384, 44, 824], [624, -34, 664], [-186, 174, 904], [204, -174, 866],
  [-724, 92, 902], [764, 84, 924], [-154, -204, 1044], [564, 152, 424], [-564, 170, 332], [844, -62, 304],
  [-864, -22, 262], [904, 42, -202], [-924, 72, -262], [684, 164, -562], [-704, -124, -602], [640, 70, -1060],
  [-444, 62, -984], [152, -62, -1252], [-184, 132, -1404], [624, -84, -1352], [-724, 42, -1504],
  [82, 164, -2104], [524, 104, -2304], [-564, -44, -2504],
];

export const SHIPS = [
  ...G.map((p, i) => ({ type: 'guard', i, base: p, seed: i * 1.7 + 0.3 })),
  ...V.map((p, i) => ({ type: 'vanguard', i, base: p, seed: i * 2.3 + 1.1 })),
];

const TAU = Math.PI * 2;
export const wrap = (t) => ((t % T) + T) % T;

// 加速阶段整队相对镜头的前冲（跨循环连续）
export function accelShift(t, delay = 0) {
  const a = wrap(t);
  if (a > 70) return 150 * smooth(76.6 + delay, T - 0.1, a);
  if (a < 10) return 150 * (1 - smooth(0, 10, a));
  return 0;
}
// 开火前外展（发生在主炮蓄能的舰外大景里，间隙变宽可见）
export function spread(t) {
  const a = wrap(t);
  return smooth(54.2, 59.4, a) * (1 - smooth(72, 82, a));
}
// 推进增压：内层先亮，随后焰长增加
export function boost(t, delay = 0) {
  const a = wrap(t);
  if (a < 10) return { core: 1 - smooth(2.5, 8.5, a), len: 1 - smooth(1.5, 9, a) };
  return { core: smooth(75.8 + delay, 77.8 + delay, a), len: smooth(76.6 + delay, 80.4 + delay, a) };
}

export function shipDelay(s) {
  if (!s) return 0;
  return Math.min(1.6, Math.hypot(s.base[0], s.base[1], s.base[2]) / 1700);
}

export function shipState(s, t) {
  const sd = s.seed;
  const w = (k, ph) => Math.sin((TAU * k * t) / T + ph);
  const p = [
    s.base[0] + w(3, sd) * 6,
    s.base[1] + w(2, sd * 1.9) * 5,
    s.base[2] + w(2, sd * 3.1) * 12,
  ];
  const sp = spread(t);
  const pd = s.type === 'guard' && s.i === 0;
  const k = s.type === 'vanguard' ? (s.i < 2 ? 0.04 : 0.34) : pd ? 0 : 0.2;
  p[0] *= 1 + k * sp;
  p[1] *= 1 + k * 0.7 * sp;
  const d = shipDelay(s);
  p[2] += accelShift(t, d);
  const yaw = w(2, sd * 0.7) * 0.014 + (p[0] > 0 ? 1 : -1) * (s.type === 'vanguard' && s.i >= 2 ? 0.05 : 0.02) * sp * Math.sin(Math.PI * sp);
  return { p, yaw, pitch: w(3, sd * 1.3) * 0.007, roll: w(1, sd * 2.1) * 0.02, delay: d };
}

export function flagshipPos(t) {
  return [0, 0, accelShift(t, 0)];
}

// 护盾：展开进度 / 强度 / 变薄
export function shieldState(t, ts) {
  const a = wrap(t);
  if (a < 10) {
    const fade = 1 - smooth(0.0, 8.6, a);
    return { prog: 1, alpha: fade, thin: smooth(0.0, 7.4, a) };
  }
  if (a < ts) return { prog: 0, alpha: 0, thin: 0 };
  return { prog: Math.min(1, (a - ts) / 2.0), alpha: smooth(ts, ts + 0.15, a), thin: 0 };
}
export const FLAG_SHIELD_TIME = 73.3;   // 镜头摆回旗舰时开始撑盾
export function shipShieldTime(s) {
  const d = Math.hypot(s.base[0], s.base[1] * 1.3, s.base[2]);
  return (s.type === 'guard' ? 73.9 : 74.3) + Math.min(2.0, Math.max(0, d - 330) / 900) + ((s.i * 37) % 10) * 0.04;
}
