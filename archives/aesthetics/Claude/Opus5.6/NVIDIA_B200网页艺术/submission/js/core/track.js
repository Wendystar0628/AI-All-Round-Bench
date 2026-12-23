// 时间轴工具：全部是滚动位置 S 的纯函数，停则停、退则退。
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (x, a, b) => clamp((x - a) / (b - a));
export const smooth = t => t * t * (3 - 2 * t);
export const smoother = t => t * t * t * (t * (t * 6 - 15) + 10);
export const sm = (x, a, b) => smooth(seg(x, a, b));
export const smr = (x, a, b) => smoother(seg(x, a, b));
export const easeOut = t => 1 - Math.pow(1 - t, 3);
export const easeIn = t => t * t * t;
export const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
/** 进–停–出 的梯形包络 */
export const env = (x, a, b, c, d) => Math.min(sm(x, a, b), 1 - sm(x, c, d));
export const fract = x => x - Math.floor(x);

/** 单调三次插值的关键帧轨：[[s, v], ...]，不会冲过关键值 */
export function track(keys) {
  const n = keys.length, X = keys.map(k => k[0]), Y = keys.map(k => k[1]), d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((Y[i + 1] - Y[i]) / Math.max(1e-9, X[i + 1] - X[i]));
  m[0] = d[0] || 0; m[n - 1] = d[n - 2] || 0; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], h = Math.hypot(a, b); if (h > 3) { const t = 3 / h; m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  m[0] = 0; m[n - 1] = 0;
  return x => {
    if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1]; let i = 0; while (x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** 镜头轨：每个关键帧 {s, x,y,z 目标, d 距离, az, el, roll, fov, sx, sy 画面偏移(NDC)}；缺省值沿用上一帧 */
export function cameraTrack(keys) {
  const F = ['x', 'y', 'z', 'd', 'az', 'el', 'roll', 'fov', 'sx', 'sy'], def = { x: 0, y: 0, z: 0, d: 400, az: 0, el: 50, roll: 0, fov: 22, sx: 0, sy: 0 }; let last = def;
  const full = keys.map(k => (last = { ...last, ...k })); const T = {}; for (const f of F) T[f] = track(full.map(k => [k.s, f === 'd' ? Math.log(k.d) : k[f]]));
  return s => { const o = {}; for (const f of F) o[f] = T[f](s); o.d = Math.exp(o.d); return o; };
}

/** 弹簧：可随时改目标，从当前状态转过去 */
export class Spring {
  constructor(v = 0, { k = 120, c = 18 } = {}) { this.v = v; this.t = v; this.u = 0; this.k = k; this.c = c; }
  step(dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.u += (-this.k * (this.v - this.t) - this.c * this.u) * h; this.v += this.u * h; } if (Math.abs(this.v - this.t) < 1e-5 && Math.abs(this.u) < 1e-5) { this.v = this.t; this.u = 0; } return this.v; }
  set(v) { this.v = this.t = v; this.u = 0; }
}
