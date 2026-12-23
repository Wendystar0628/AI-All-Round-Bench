// 水面几何：渠、潭、跌水与泻入云海的长瀑。写进 water 缓冲，由前向的水材质绘制。
import { norm, cross, sub, add, mul, lerp, TAU, clamp } from './util.js';

/** 类型：流水 / 跌水 / 静潭 */
export const W = { FLOW: 0, FALL: 1, POOL: 2 };
/** 水材质参数：类型、流速（m/s，上限 12）、泡沫 0..2、不透明度 0..2 */
export const wmat = (g, type, speed = 1, foam = .2, alpha = 1, prog = 0) => { g.mat(type, [foam, alpha, prog], Math.min(1, speed / 12), 0, 0); return g; };
const setC = (g, foam, alpha, prog) => { g.c = [clamp(foam * 128, 0, 255) | 0, clamp(alpha * 128, 0, 255) | 0, clamp(prog * 128, 0, 255) | 0]; };

/** 沿折线的流水面，顺流方向；uv = (横向米, 沿程米) */
export function flow(g, pts, w, o = {}) {
  const { speed = 1.2, foam = .18, alpha = 1, v0 = 0, foamAt = null } = o, n = pts.length, W2 = typeof w === 'function' ? w : () => w;
  g.into('water', () => {
    wmat(g, W.FLOW, speed, foam, alpha); let v = v0, pv = null;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = norm([b[0] - a[0], 0, b[2] - a[2]]), s = [t[2], 0, -t[0]], h = W2(i / (n - 1)) / 2, p = pts[i]; if (i) v += Math.hypot(...sub(p, pts[i - 1]));
      if (foamAt) setC(g, foamAt(i / (n - 1)), alpha, 0);
      const nn = norm(cross(sub(b, a), mul(s, -1))), N = nn[1] < 0 ? mul(nn, -1) : nn, A = g.v(p[0] - s[0] * h, p[1], p[2] - s[2] * h, ...N, -h, v), B = g.v(p[0] + s[0] * h, p[1], p[2] + s[2] * h, ...N, h, v);
      if (pv) g.cur.quad(pv[0], pv[1], B, A); pv = [A, B];
    }
  }); return v0;
}
/** 自水口 a-b 跌落：沿 dir 抛出，落差 h；uv = (横向米, 飞行时间秒) */
export function fall(g, a, b, dir, h, o = {}) {
  const { v = 1.2, foam = .55, alpha = 1, nx = 3, spread = 0, curve = 0, prog = false, t0 = 0, thin = 1 } = o, G = 9.81, tE = Math.sqrt(2 * h / G), ny = o.ny ?? Math.max(4, Math.min(48, Math.round(h * 1.2))), w = Math.hypot(...sub(b, a)), sd = norm(sub(b, a));
  g.into('falls', () => {
    wmat(g, W.FALL, 1, foam, alpha); const N = norm(add(dir, [0, .25, 0])); let pr = null;
    for (let i = 0; i <= ny; i++) {
      const f = i / ny, t = tE * Math.sqrt(f), y = -.5 * G * t * t, row = [];
      if (prog) setC(g, lerp(foam * .6, foam * 1.5, f), alpha, f); else setC(g, lerp(foam * .55, foam * 1.3, f), alpha, 0);
      for (let j = 0; j <= nx; j++) { const s = j / nx, k = (s - .5) * 2, e = k * spread * f, cv = curve * (1 - k * k), p = add(add(add(a, mul(sub(b, a), s)), mul(dir, v * t + cv)), add(mul(sd, e), [0, y, 0])); g.wet = Math.round(s * 127); row.push(g.v(p[0], p[1], p[2], ...N, (s - .5) * w * thin, t0 + t)); } g.wet = 0;
      if (pr) for (let j = 0; j < nx; j++) g.cur.quad(pr[j], pr[j + 1], row[j + 1], row[j]); pr = row;
    }
  });
}
/** 圆潭；src 为跌水点 [x, z, 半径]，附近起白沫 */
export function pool(g, cx, y, cz, r, o = {}) {
  const { seg = 32, foam = .08, src = [], alpha = 1, rings = 5, speed = .4, a0 = 0, a1 = TAU } = o;
  g.into('water', () => {
    wmat(g, W.POOL, speed, foam, alpha); let pr = null;
    for (let i = 0; i <= rings; i++) { const R = r * i / rings, row = []; for (let j = 0; j <= seg; j++) { const a = a0 + (a1 - a0) * j / seg, x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R; let f = foam; for (const s of src) f += 1.3 * Math.exp(-((x - s[0]) ** 2 + (z - s[1]) ** 2) / (s[2] * s[2])); setC(g, f, alpha, 0); row.push(g.v(x, y, z, 0, 1, 0, x, z)); } if (pr) for (let j = 0; j < seg; j++) { if (i === 1) g.cur.tri(pr[j], row[j], row[j + 1]); else g.cur.quad(pr[j], pr[j + 1], row[j + 1], row[j]); } pr = row; }
  });
}
/** 矩形 / 任意四边形水面 */
export function poolQuad(g, a, b, c, d, o = {}) { const { foam = .08, alpha = 1, speed = .4 } = o; g.into('water', () => { wmat(g, W.POOL, speed, foam, alpha); const V = p => g.v(p[0], p[1], p[2], 0, 1, 0, p[0], p[2]); g.cur.quad(V(a), V(b), V(c), V(d)); }); }
