// 小工具：插值、缓动、固定种子的随机数
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ss = (a, b, x) => { const t = seg(x, a, b); return t * t * (3 - 2 * t); };
export const ease = {
  io: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  sine: t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t)),
  out: t => 1 - (1 - t) ** 3,
  out5: t => 1 - (1 - t) ** 5,
  in: t => t * t * t,
  in2: t => t * t,
  back: (t, s = 1.3) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2,
};
// 在 [a,b] 里进、在 [c,d] 里出的 0–1 包络
export const inout = (t, a, b, c, d) => Math.min(ss(a, b, t), 1 - ss(c, d, t));
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const mixHex = (a, b, t) => {
  const p = hex(a), q = hex(b);
  return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], clamp(t)) * 255)).join(',')})`;
};
