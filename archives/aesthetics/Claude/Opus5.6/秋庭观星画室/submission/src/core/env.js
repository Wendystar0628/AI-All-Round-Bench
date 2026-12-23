// 时间表：阵风、云影、球环对齐等“较明显的事”错开发生；全部是时间的闭式函数
import { U } from './materials.js';
import { hash1, smooth, clamp } from './util.js';

export const WIND = [-0.894, -0.447];
const CUM = [0]; for (let i = 1; i <= 160; i++) { const t = i * 0.05; CUM.push(CUM[i - 1] + 0.05 * smooth(0, 0.9, t) * (1 - smooth(2.4, 7, t))); }
const cum = (t) => { const k = Math.min(t / 0.05, 159.999), i = Math.floor(k); return CUM[i] + (CUM[i + 1] - CUM[i]) * (k - i); };
export class Env {
  constructor() { this.t = 0; this.gusts = []; this.clouds = []; this.mode = 'live'; }
  // 互动时的循环节目单：168 秒一轮，每轮微调
  live(t) {
    const P = 168, k = Math.floor(t / P), g = [], c = [];
    for (let i = k - 1; i <= k; i++) { const o = i * P, h = (n) => hash1(i * 9.7 + n) * 6 - 3; g.push([o + 16 + h(1), 1], [o + 84 + h(2), 0.85], [o + 138 + h(3), 1.05]); c.push([o + 48 + h(4), 0.94], [o + 112 + h(5), 0.90]); }
    this.gusts = g; this.clouds = c;
  }
  set(t) {
    this.t = t; if (this.mode === 'live') this.live(t);
    let g = [-100, 0]; for (const [s, a] of this.gusts) if (t >= s && t < s + 16) g = [t - s, a];
    U.uTime.value = t; U.uGust.value.set(g[0], g[1], 6.5, 0);
    let c = [-100, 0]; for (const [s, a, v = 3.1] of this.clouds) if (t >= s && t < s + 53 / v) c = [(t - s) * v - 25, a];   // v：云影移动的速度
    U.uCloud.value.set(c[0], 6.0, 4.5, c[1]);
    this.gust = g; this.cloud = c;
  }
  gustAt(x, z, t = this.t) { const d = ((x - 11) * WIND[0] + (z - 11) * WIND[1]) / 6.5; let g = 0; for (const [s, a] of this.gusts) { const u = t - s - d; if (u > 0 && u < 7) g = Math.max(g, a * smooth(0, 0.9, u) * (1 - smooth(2.4, 7, u))); } return g; }
  // 自开场以来吹过 (x,z) 的风的累计量（闭式），风车的转角由它决定
  windSum(x, z, t = this.t) {
    const d = ((x - 11) * WIND[0] + (z - 11) * WIND[1]) / 6.5; let s = 0; const add = (t0, a) => { const q = t - t0 - d; if (q > 0) s += a * cum(q); };
    if (this.mode !== 'live') { for (const [t0, a] of this.gusts) add(t0, a); return s; }
    const k = Math.max(0, Math.floor(t / 168)); if (!(this._k >= k)) { this._k = k; const h = (i, n) => hash1(i * 9.7 + n) * 6 - 3; this._all = []; for (let i = 0; i <= k; i++) this._all.push([i * 168 + 16 + h(i, 1), 1], [i * 168 + 84 + h(i, 2), 0.85], [i * 168 + 138 + h(i, 3), 1.05]); }
    for (const [t0, a] of this._all) add(t0, a); return s;
  }
  shade(x, y, z) { const s = U.uSun.value, q0 = x - (s.x / s.y) * y, q1 = z - (s.z / s.y) * y, c = q0 * 0.86 + q1 * 0.51 - this.cloud[0]; return this.cloud[1] * smooth(-10.5, -6, c) * (1 - smooth(6, 10.5, c)); }
}
