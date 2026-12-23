// 时间、节拍、缓动、确定性噪声。全部是 t 的纯函数：同一时刻的画面总是相同。
export const DUR = 205.32, BEAT = 0.3, BAR = 1.2, FIRST = 0.262;
/** 第 n 小节第 b 拍（b 可为小数）的时刻 */
export const bar = (n, b = 1) => FIRST + (n - 1) * BAR + (b - 1) * BEAT;

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, k) => a + (b - a) * k;
export const inv = (a, b, x) => clamp((x - a) / (b - a || 1e-9));
export const smooth = (a, b, x) => { const k = inv(a, b, x); return k * k * (3 - 2 * k); };
export const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const TAU = Math.PI * 2;

export const E = {
  lin: k => k,
  inQuad: k => k * k, outQuad: k => 1 - (1 - k) * (1 - k),
  inCubic: k => k * k * k, outCubic: k => 1 - Math.pow(1 - k, 3), ioCubic: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  inQuart: k => k ** 4, outQuart: k => 1 - Math.pow(1 - k, 4),
  inQuint: k => k ** 5, outQuint: k => 1 - Math.pow(1 - k, 5), ioQuint: k => k < .5 ? 16 * k ** 5 : 1 - Math.pow(-2 * k + 2, 5) / 2,
  inExpo: k => k <= 0 ? 0 : Math.pow(2, 10 * k - 10), outExpo: k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k),
  ioExpo: k => k <= 0 ? 0 : k >= 1 ? 1 : k < .5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2,
  outBack: (k, s = 1.70158) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2),
  inBack: (k, s = 1.70158) => (s + 1) * k * k * k - s * k * k,
  sine: k => .5 - .5 * Math.cos(Math.PI * k),
};
/** t 从 a 走到 b 的缓动进度 0..1 */
export const tw = (t, a, b, e = E.outCubic) => e(inv(a, b, t));
/** 数值补间：t 在 [a,b] 内从 v0 到 v1 */
export const go = (t, a, b, v0, v1, e = E.outCubic) => lerp(v0, v1, e(inv(a, b, t)));
/** 关键帧 [[t,v,ease?],...]，ease 作用于进入该帧的那一段；v 可为数组 */
export function kf(t, ks) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) {
    const k = (ks[i][2] || E.ioCubic)(inv(ks[i - 1][0], ks[i][0], t)), a = ks[i - 1][1], b = ks[i][1];
    return Array.isArray(a) ? a.map((v, j) => lerp(v, b[j], k)) : lerp(a, b, k);
  }
  return ks[ks.length - 1][1];
}
/** 阶梯取值 [[t,v],...]：取不晚于 t 的最后一个 */
export function step(t, ss) { let v = ss[0][1]; for (const s of ss) if (t >= s[0]) v = s[1]; else break; return v; }
/** 不晚于 t 的最后一个时刻的下标（没有则 -1） */
export function idx(t, ts) { let k = -1; for (let i = 0; i < ts.length; i++) if (t >= ts[i]) k = i; else break; return k; }
/** 冲击：t0 时刻为 1，dur 内按 pow 次曲线落回 0；t0 前为 0 */
export const kick = (t, t0, dur = .3, pow = 2) => t < t0 || t >= t0 + dur ? 0 : Math.pow(1 - (t - t0) / dur, pow);
/** 多个冲击取最大 */
export const kicks = (t, ts, dur = .3, pow = 2) => { let m = 0; for (const a of ts) m = Math.max(m, kick(t, a, dur, pow)); return m; };
/** 阻尼弹簧到 1：冲过头再回稳。f=频率Hz，d=阻尼 */
export const spring = (dt, f = 4, d = 9) => dt <= 0 ? 0 : 1 - Math.exp(-d * dt) * Math.cos(TAU * f * dt);
/** 衰减余颤（从 0 起振） */
export const ring = (dt, f = 12, d = 10) => dt <= 0 ? 0 : Math.exp(-d * dt) * Math.sin(TAU * f * dt);
/** 逐档推进：在每个 ts[i] 用 dur 秒从 vs[i] 阻尼走到 vs[i+1] */
export function stairs(t, ts, vs, dur = .14, e = E.outExpo) { let v = vs[0]; for (let i = 0; i < ts.length; i++) if (t >= ts[i]) v = lerp(v, vs[i + 1], e(inv(ts[i], ts[i] + dur, t))); return v; }

// ---- 确定性随机 ----
export const h1 = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); };
export const h2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 269.5 + 74.7) * 43758.5453123; return s - Math.floor(s); };
export const rr = (n, a, b) => a + (b - a) * h1(n);
export const n1 = (x, s = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h2(i, s), h2(i + 1, s), u) * 2 - 1; };
export const fbm1 = (x, s = 0) => n1(x, s) * .57 + n1(x * 2.13, s + 9) * .28 + n1(x * 4.37, s + 21) * .15;
export function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** 震动：hits=[[时刻, 幅度px, 时长?, 方向角?]...]，返回 {x,y,r} */
export function shake(t, hits, seed = 1) {
  let x = 0, y = 0, r = 0;
  for (const [t0, amp, dur = .28, dir] of hits) {
    const dt = t - t0; if (dt < 0 || dt > dur) continue;
    const e = Math.pow(1 - dt / dur, 2) * amp, q = dt * 34 + seed * 13.7 + t0 * 7.1;
    if (dir != null) { const w = Math.cos(dt * 95) * e; x += Math.cos(dir) * w; y += Math.sin(dir) * w; }
    else { x += n1(q, 1) * e; y += n1(q, 2) * e; }
    r += n1(q, 3) * e * .00045;
  }
  return { x, y, r };
}
