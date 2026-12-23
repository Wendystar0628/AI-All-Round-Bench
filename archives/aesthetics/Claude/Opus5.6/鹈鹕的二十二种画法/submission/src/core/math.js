// 时间、缓动、噪声、骑行相位。全部是纯函数：同一时刻永远得到同一结果。
export const TAU = Math.PI * 2;
export const PI = Math.PI;
export const BEAT = 0.5;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, u) => a + (b - a) * u;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const step = (t, a) => (t >= a ? 1 : 0);
export const mod = (a, n) => ((a % n) + n) % n;
export const rad = d => (d * PI) / 180;
export const deg = r => (r * 180) / PI;
export const quant = (t, fps) => Math.floor(t * fps + 1e-6) / fps;
export const n2 = n => Math.round(n * 100) / 100;

export const E = {
  lin: u => u,
  inS: u => 1 - Math.cos((u * PI) / 2),
  outS: u => Math.sin((u * PI) / 2),
  ioS: u => 0.5 - 0.5 * Math.cos(u * PI),
  inQ: u => u * u,
  outQ: u => 1 - (1 - u) * (1 - u),
  ioQ: u => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
  inC: u => u * u * u,
  outC: u => 1 - (1 - u) ** 3,
  ioC: u => (u < 0.5 ? 4 * u ** 3 : 1 - 4 * (1 - u) ** 3),
  in4: u => u ** 4,
  out4: u => 1 - (1 - u) ** 4,
  io4: u => (u < 0.5 ? 8 * u ** 4 : 1 - 8 * (1 - u) ** 4),
  out5: u => 1 - (1 - u) ** 5,
  inX: u => (u <= 0 ? 0 : 2 ** (10 * u - 10)),
  outX: u => (u >= 1 ? 1 : 1 - 2 ** (-10 * u)),
  outB: u => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2,
  outBB: u => 1 + 4 * (u - 1) ** 3 + 3 * (u - 1) ** 2,
  inB: u => 2.70158 * u ** 3 - 1.70158 * u * u,
  outEl: u => (u <= 0 ? 0 : u >= 1 ? 1 : 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * (TAU / 3)) + 1),
  hold: u => (u >= 1 ? 1 : 0),
  bounce(u) {
    const n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
    return n * (u -= 2.625 / d) * u + 0.984375;
  },
};
/** 段内缓动：t 从 a 到 b，返回 0..1 */
export const ez = (t, a, b, e = 'ioC') => E[e](seg(t, a, b));

/** 关键帧：[[t, v, ease], …]，v 可以是数字或数组 */
export function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t < k[0]) {
      const p = keys[i - 1];
      const u = E[k[2] || 'ioC']((t - p[0]) / (k[0] - p[0]));
      if (typeof p[1] === 'number') return p[1] + (k[1] - p[1]) * u;
      return p[1].map((v, j) => v + (k[1][j] - v) * u);
    }
  }
  return keys[keys.length - 1][1];
}

/** 阻尼弹簧：从 0 弹到 1 */
export const spring = (t, w = 18, d = 7) => (t <= 0 ? 0 : 1 - Math.exp(-d * t) * Math.cos(w * t));
/** 衰减振动：在 t=0 被敲一下 */
export const ring = (t, w = 30, d = 8) => (t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(w * t));
/** 一次性脉冲：t=0 处为 1，随后衰减 */
export const hit = (t, d = 8) => (t < 0 ? 0 : Math.exp(-d * t));

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.f = (lo, hi) => lo + (hi - lo) * r();
  r.i = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.sg = () => (r() < 0.5 ? -1 : 1);
  r.g = () => (r() + r() + r() - 1.5) / 1.5;
  return r;
}
export const hash = (n, s = 0) => {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((s | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function noise1(x, s = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i, s), hash(i + 1, s), u) * 2 - 1;
}
export function noise2(x, y, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const h = (a, b) => hash(a * 7919 + b * 104729, s);
  return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) * 2 - 1;
}

/**
 * 骑行相位：踏板转过的圈数，随时间的平滑函数。
 * keys: [[t, 圈数, 圈/秒], …]，三次 Hermite 插值；正常骑行 1 圈/秒（两拍一圈）。
 * 车轮转角、地面位移都从它推出，所以放慢、停车时踏板、车轮、前进永远一致。
 */
export function phase(keys) {
  return t => {
    const a = keys[0], z = keys[keys.length - 1];
    if (t <= a[0]) return a[1] + (t - a[0]) * a[2];
    if (t >= z[0]) return z[1] + (t - z[0]) * z[2];
    let i = 1;
    while (t > keys[i][0]) i++;
    const p = keys[i - 1], q = keys[i], h = q[0] - p[0], u = (t - p[0]) / h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p[1] + (u3 - 2 * u2 + u) * h * p[2] + (-2 * u3 + 3 * u2) * q[1] + (u3 - u2) * h * q[2];
  };
}

/** 两段骨骼反解，返回关节点；bend=±1 决定弯向 */
export function ik(ax, ay, bx, by, l1, l2, bend = 1) {
  const dx = bx - ax, dy = by - ay;
  let d = Math.hypot(dx, dy) || 1e-6;
  d = Math.min(d, (l1 + l2) * 0.9995);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const th = Math.atan2(dy, dx) + bend * a;
  return [ax + Math.cos(th) * l1, ay + Math.sin(th) * l1];
}
