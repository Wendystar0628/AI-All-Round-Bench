// 世界的时间函数：涌浪、事件（闪电 / 大浪 / 阵风）、直升机与货轮位姿。
// 全部是作品时刻 t 的纯函数，画面、声音、导出共用。坐标：y 向上，平均海面 y=0，机甲立于原点面朝 +z（外海），码头前沿 z=-60。
export const QUAY_Z = -60, QUAY_Y = 4;
export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2, G = 9.81;

// —— 涌浪：波长、振幅、方向（与 -z 的夹角，度）、初相 ——
const SW = [[98, 1.05, -9, 0.4], [73, 0.80, 14, 2.1], [51, 0.55, -24, 4.0], [39, 0.42, 21, 1.2], [29, 0.30, -5, 5.3], [22, 0.21, 33, 3.3]];
export const SWELL = SW.map(([L, a, d, ph]) => { const k = TAU / L, r = d * Math.PI / 180; return { k, a, dx: Math.sin(r), dz: -Math.cos(r), w: Math.sqrt(G * k), ph }; });
export const STEEP = 0.78;

// —— 事件表 ——
/** 平时观看：104 秒一轮；导出的 tour 用自己的日程 */
const LIVE = { len: 104, ev: [
  { type: 'bolt', t: 11, far: 1, az: 36, el: 19, p: 0.75 }, { type: 'wave', t: 24.5, a: 5.2 }, { type: 'gust', t: 37, d: 9, p: 1 },
  { type: 'bolt', t: 56, far: 0, az: 2.5, el: 31, p: 1.25 }, { type: 'wave', t: 70, a: 5.6 }, { type: 'gust', t: 82, d: 8, p: 0.85 }, { type: 'bolt', t: 97, far: 1, az: 6, el: 15, p: 0.7 }] };
let sched = LIVE;
export const setSchedule = s => { sched = s || LIVE; };
export const getSchedule = () => sched;
/** t 附近的事件（含跨周期），回调 (事件, 相对时刻) */
export function events(t, before, after, fn) {
  const L = sched.len, c0 = Math.floor((t - after - 40) / L), c1 = Math.floor((t + before) / L);
  for (let c = Math.max(0, c0); c <= Math.max(0, c1); c++) for (const e of sched.ev) { const tau = t - (e.t + c * L); if (tau >= -before && tau <= after) fn(e, tau, c); }
}
/** 闪电：多次回闪 + 云里余光 */
export function flash(t) {
  let s = 0, az = 0, el = 0, bolt = 0, seed = 0;
  events(t, 0, 2.6, (e, u, c) => { if (e.type !== 'bolt') return;
    const pk = (a, k, d) => u < a ? 0 : k * Math.exp(-(u - a) / d); const v = Math.max(pk(0, 1, 0.055), pk(0.075, 0.62, 0.05), pk(0.17, 1.12, 0.085), pk(0.33, 0.42, 0.16), pk(0.36, 0.20, 0.62)) * e.p;
    if (v > s) { s = v; az = e.az; el = e.el; seed = e.t * 1.37 + c * 9.1; bolt = (e.far ? 0.9 : 1.2) * Math.max(pk(0, 1, 0.09), pk(0.17, 1, 0.13)) * (u < 0.5 ? 1 : 0); } });
  const a = az * Math.PI / 180, h = el * Math.PI / 180; return { s, dir: [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)], bolt, seed, az: a, el: h };
}
const bump = (u, d) => u < 0 || u > d ? 0 : sm(0, 2.2, u) * (1 - sm(d - 3.4, d, u));
const bumpI = (u, d) => { // bump 的积分（smoothstep 的原函数拼接）
  const S = x => { x = Math.min(1, Math.max(0, x)); return x * x * x - x * x * x * x / 2; }; if (u <= 0) return 0; const a = 2.2, b = 3.4, v = Math.min(u, d);
  let r = a * S(v / a) + Math.max(0, v - a); if (v > d - b) r -= b * S((v - d + b) / b); return r; };
export function gust(t) { let g = 0; events(t, 0, 12, (e, u) => { if (e.type === 'gust') g += bump(u, e.d) * e.p; }); return g; }
/** 阵风造成的雨滴附加水平位移：∫gust dt，单调不跳变 */
export function gustI(t) { const L = sched.len, c = Math.max(0, Math.floor(t / L)); let s = 0; for (const e of sched.ev) if (e.type === 'gust') s += e.p * (c * bumpI(e.d, e.d) + bumpI(t - c * L - e.t, e.d)); return s; }
/** 大浪：一道陡峭的长浪推向码头，在 t 时刻撞上机甲的腿 */
export const BIG = { c: 14.5, w: 8.5 };
export function bigWave(t) { let r = [0, -1e4]; events(t, 11, 9, (e, u) => { if (e.type === 'wave') { const z = 3.5 - BIG.c * u; const k = sm(-10.5, -4, u) * (1 - 0.72 * sm(0.4, 4.6, u)); r = [e.a * k, z, u]; } }); return r; }
export function bigH(x, z, B) { if (B[0] < 0.01) return 0; const s = (z - B[1] - 0.0022 * x * x * 0.35) / BIG.w, f = s < 0 ? 1.45 : 0.8; const q = Math.exp(-s * s * f); return B[0] * q; }
/** 海面高度（不含小浪） */
export function seaH(x, z, t, B = bigWave(t)) { let h = 0; for (const s of SWELL) h += s.a * Math.cos(s.k * (x * s.dx + z * s.dz) - s.w * t + s.ph); return h + bigH(x, z, B); }

// —— 直升机：缓慢盘旋晃动，探照灯沿机甲缓缓扫动 ——
const HB = [ // 基准位置、摆幅、周期相位、目标扫动
  { p: [60, 60, 84], a: [7, 3, 6], w: [0.105, 0.17, 0.083], ph: 0.4, tg: [1, 31, 3], ta: [6, 17, 0], tw: [0.23, 0.13], yaw: 0.0 },
  { p: [-57, 71, -31], a: [5, 2.6, 5], w: [0.09, 0.15, 0.11], ph: 2.2, tg: [-3, 40, 0], ta: [6, 11, 0], tw: [0.19, 0.11], yaw: 0.0 },
  { p: [80, 55, -30], a: [6, 3, 5], w: [0.08, 0.13, 0.1], ph: 4.1, tg: [7, 27, 0], ta: [7, 14, 0], tw: [0.17, 0.12], yaw: 0.0 }];
export function heli(i, t) {
  const h = HB[i], s = (k, p) => Math.sin(h.w[k] * t + h.ph + p), g = gust(t);
  const pos = [h.p[0] + h.a[0] * s(0, 0) + g * 1.2 * Math.sin(t * 1.3 + i), h.p[1] + h.a[1] * s(1, 1.3) + g * 0.8 * Math.sin(t * 1.9 + i * 2), h.p[2] + h.a[2] * s(2, 2.4)];
  const tgt = [h.tg[0] + h.ta[0] * Math.sin(h.tw[0] * t + h.ph), h.tg[1] + h.ta[1] * Math.sin(h.tw[1] * t + h.ph * 1.7), h.tg[2]];
  const yaw = Math.atan2(tgt[0] - pos[0], tgt[2] - pos[2]) + 0.28 * Math.sin(0.07 * t + h.ph), bank = 0.05 * Math.cos(h.w[0] * t + h.ph) + 0.022 * Math.sin(1.1 * t + i * 2.1) + g * 0.05 * Math.sin(t * 2.3 + i), pitch = 0.055 + 0.02 * Math.sin(0.83 * t + i) + g * 0.03;
  return { pos, tgt, yaw, bank, pitch, rotor: t * 27.5 + i * 0.7 };
}
export const HELIS = HB.length;

// —— 货轮：右舷靠码头，随浪起伏 ——
export const SHIP = { x0: 58, len: 300, beam: 40, z: -39 };
export function ship(t) { const cx = SHIP.x0 + SHIP.len / 2; const f = seaHs(SHIP.x0 + 60, SHIP.z + 20, t), b = seaHs(SHIP.x0 + 240, SHIP.z + 20, t); return { y: (f + b) * 0.16, pitch: (f - b) * 0.0011, roll: 0.011 * Math.sin(0.46 * t + 1) + 0.006 * Math.sin(0.81 * t), cx }; }
const seaHs = (x, z, t) => { let h = 0; for (let i = 0; i < 3; i++) { const s = SWELL[i]; h += s.a * Math.cos(s.k * (x * s.dx + z * s.dz) - s.w * t + s.ph); } return h; };

/** 炉光脉动 */
export const pulse = t => 1 + 0.055 * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 5.3 + 1.2);
/** 腿的水线中心（世界 x,z）与半径 */
export const LEGS = [[-11.7, -0.6, 3.5], [11.7, -0.6, 3.5]];

/** 某处浪峰到达的时刻：向前回看 span 秒内的局部极大（供水花、声音） */
export function crests(x, z, t, span, dt = 0.12) {
  const r = [], n = Math.ceil(span / dt), t0 = Math.floor((t - span) / dt) * dt; let a = h2(x, z, t0 - dt), b = h2(x, z, t0);
  for (let i = 1; i <= n + 1; i++) { const T = t0 + i * dt, c = h2(x, z, T); if (b > a && b >= c && b > 0.35) { const den = a - 2 * b + c, off = den ? 0.5 * (a - c) / den : 0, tc = T - dt + off * dt; if (tc <= t && tc > t - span) r.push({ t: tc, h: b }); } a = b; b = c; }
  return r;
}
const h2 = (x, z, t) => t < -30 ? 0 : seaH(x, z, t);
