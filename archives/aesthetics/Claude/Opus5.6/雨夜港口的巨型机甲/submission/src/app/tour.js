// tour：14 个镜头，59 秒。镜头内以匀速为主，只有收尾一镜放缓；硬切，切点都落在运动中
import * as THREE from 'three';
import { heli, seaH } from '../env/world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), D = Math.PI / 180, mix = (a, b, u) => a + (b - a) * u, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const line = (a, b) => u => V(mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u));
/** 绕竖轴的圆弧：c 圆心，r 半径，az 方位（0 = 机甲正前方，正 = 机甲左侧），y 高度 */
const arc = (c, r0, r1, a0, a1, y0, y1) => u => { const r = mix(r0, r1, u), a = mix(a0, a1, u) * D; return V(c[0] + r * Math.sin(a), mix(y0, y1, u), c[1] + r * Math.cos(a)); };
/** 二次曲线，按弧长匀速 */
const bez = (a, b, c) => { const f = u => V(...[0, 1, 2].map(i => (1 - u) * (1 - u) * a[i] + 2 * u * (1 - u) * b[i] + u * u * c[i])), N = 64, L = [0]; let p = f(0); for (let i = 1; i <= N; i++) { const q = f(i / N); L.push(L[i - 1] + q.distanceTo(p)); p = q; } return u => { const s = clamp(u, 0, 1) * L[N]; let i = 1; while (i < N && L[i] < s) i++; return f((i - 1 + (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])) / N); }; };
/** 先匀速、末段平滑停住：最后 k 比例的时间减速到零 */
const settle = (u, k) => { const v = 1 / (1 - k / 2); return u < 1 - k ? v * u : v * (1 - k) + v * (u - 1 + k) * (1 - (u - 1 + k) / (2 * k)); };

export const SHOTS = [
  // —— 登场：远 → 中 → 近 ——
  { id: '低掠海面', d: 5.2, ...(() => { const p = line([-116, 0, 258], [-68, 0, 160]), q = line([7, 26, 0], [4, 28, 0]); return { at(u, t) { const a = p(u); a.y = 4.7 + 0.35 * seaH(a.x, a.z, t); return [a, q(u), 35]; } }; })() },
  { id: '自脚下仰起', d: 4.6, at: u => { const p = V(mix(-30, -25, u), mix(4.4, 27, u), mix(80, 75, u)), e = mix(4, 15.5, u) * D, a = Math.atan2(mix(1.5, .5, u) - p.x, 1 - p.z); return [p, V(p.x + Math.sin(a) * Math.cos(e) * 60, p.y + Math.sin(e) * 60, p.z + Math.cos(a) * Math.cos(e) * 60), 29]; } },
  { id: '面罩', d: 3.0, ...(() => { const p = line([-7.6, 53.9, 16.2], [-4.0, 56.1, 14.4]), q = line([.2, 55.0, 2.4], [.2, 55.7, 2.4]); return { at: u => [p(u), q(u), 31] }; })() },
  // —— 上身：绕、移、推 ——
  { id: '肩甲与翼板', d: 4.0, ...(() => { const p = arc([9.5, -1], 27, 25, 14, 58, 57.5, 55), q = line([8.6, 51.6, -.6], [9.6, 51.4, -1.4]); return { at: u => [p(u), q(u), 37] }; })() },
  { id: '腰部横移', d: 3.2, ...(() => { const p = line([-21, 38.6, 23.5], [-1, 39.2, 25]); return { at: u => { const a = p(u); return [a, V(a.x + 2.0, a.y - .3, a.z - 25), 35]; } }; })() },
  { id: '核动力炉', d: 3.8, ...(() => { const p = line([-8.5, 43.6, 34], [.6, 46.5, 18.6]), q = line([1.1, 46.4, 7.1], [1.3, 46.8, 7.1]); return { at: u => [p(u), q(u), 35] }; })() },
  // —— 港口：俯瞰、箱间、背后 ——
  { id: '直升机俯瞰', d: 4.6, at: (u, t) => { const h = heli(0, t).pos; return [V(h[0] + mix(-1, -7, u), h[1] + mix(15.5, 11, u), h[2] + mix(38, 9, u)), V(mix(10, 12, u), mix(24, 20, u), mix(-14, -24, u)), 46]; } },
  { id: '集装箱之间', d: 4.4, ...(() => { const p = line([10.4, 6.0, -165], [-5.0, 6.6, -162]), q = line([3.4, 25.5, 0], [-1.0, 27, 0]); return { at: u => [p(u), q(u), 31] }; })() },
  { id: '背部', d: 4.4, ...(() => { const p = arc([0, -2], 40, 45, 205, 256, 51, 47.5), q = line([0, 44, -3], [0, 43, -2]); return { at: u => [p(u), q(u), 41] }; })() },
  // —— 双臂、海浪、闪电 ——
  { id: '右臂到掌', d: 3.8, ...(() => { const p = bez([-32, 38.5, -13], [-36, 31, 2], [-27.5, 21.0, 20.5]), q = line([-18, 36, -1.5], [-16.9, 25.0, 4.4]); return { at: u => [p(u), q(u), 37] }; })() },
  { id: '链锯剑', d: 4.0, ...(() => { const p = line([32.5, 29.5, 18.5], [36, 6.6, 23]), q = line([20.4, 28.2, 2.2], [25.7, 5.2, 7.9]); return { at: u => [p(u), q(u), 35] }; })() },
  { id: '大浪撞腿', d: 4.4, wave: 1.5, ...(() => { const p = line([-35, 0, 30], [-25, 0, 36.5]); return { at(u, t) { const a = p(u); a.y = Math.max(3.2, seaH(a.x, a.z, t) + 1.9) * .5 + 2.0; return [a, V(mix(-3, 0, u), mix(9.4, 12.6, u), 0), 47]; } }; })() },
  { id: '闪电剪影', d: 4.2, bolt: .75, ...(() => { const p = line([62, 0, 208], [80, 0, 200]), q = line([7, 29, 0], [9, 29, 0]); return { at(u, t) { const a = p(u); a.y = 5 + 0.2 * seaH(a.x, a.z, t); return [a, q(u), 22]; } }; })() },
  { id: '收尾', d: 5.4, ...(() => { const p = bez([-36, 37, 39], [-39, 17, 64], [-38, 7.2, 95]), q = line([.6, 44, 4], [2, 31, 0]); return { at: u => { const s = settle(u, .62); return [p(s), q(s), mix(41, 42, s)]; } }; })() },
];
const START = []; let L = 0; for (const s of SHOTS) { START.push(L); L += s.d; } export const LENGTH = Math.round(L * 1000) / 1000;
const at = k => START[SHOTS.findIndex(s => s[k] !== undefined)] + SHOTS.find(s => s[k] !== undefined)[k];
export const SCHEDULE = { len: 1e5, ev: [{ type: 'wave', t: at('wave'), a: 5.6 }, { type: 'bolt', t: at('bolt'), far: 0, az: -29, el: 21, p: 1.3 }], horn: [29.2], creak: [25.2, 33.6, 55.6] };

export function tourPose(t) { let i = SHOTS.length - 1; while (i > 0 && t < START[i] - 1e-6) i--; const s = SHOTS[i], u = clamp((t - START[i]) / s.d, 0, 1); const [p, q, fov] = s.at(u, t); return { p, q, fov, shot: i, u }; }
export function createTour() {
  const cam = new THREE.PerspectiveCamera(42, 16 / 9, .3, 3200);
  return { length: LENGTH, schedule: SCHEDULE, starts: START, shots: SHOTS, pose: tourPose, fade: () => 1, camera(t, as) { const o = tourPose(t); cam.aspect = as; cam.fov = as >= 1.6 ? o.fov : 2 * Math.atan(Math.tan(o.fov * D / 2) * Math.min(1.9, 1.6 / as)) / D; cam.position.copy(o.p); cam.up.set(0, 1, 0); cam.lookAt(o.q); cam.updateProjectionMatrix(); return cam; } };
}
