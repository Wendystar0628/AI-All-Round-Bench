// 全局时间线：所有状态都是 t 的纯函数；t 与 t+T 完全同态
import { smooth, smoother, clamp } from '../math.js';
export const T = 80;
// 镜头段（最后一段跨过循环点，一直延续到下一轮的 16.5 秒）
export const SHOT = { hangar: 16.5, bridge: 28, core: 37, corr: 46.5, atk0: 54, atk1: 56.0, atk2: 57.7, atk3: 60.1, atk4: 62.2, atk5: 64.0, shield: 68 };
export const EV = {
  spreadA0: 33.6, spreadA1: 38.2, spread0: 53.4, spread1: 57.6, regroup0: 66.5, regroup1: 75,
  charge0: 52.6, beam0: 55.7, beam1: 59.7, split: 58.45,
  pulse0: 59.2, pulse1: 62.4, ciws0: 61.0, ciws1: 64.4, mis0: 62.8, misNear: 63.92, misHit: 66.5,
  shield0: 68.3, shieldSpan: 2.6, boost0: 71.6, boost1: 79.3,
};
export const V0 = 70, S_T = 11400;
const D0 = [0.8, 11.5]; // 开头由高速缓降到巡航
const I = x => { x = clamp(x); return x * x * x - 0.5 * x * x * x * x; }; // ∫smoothstep
const dOpen = D0[0] + (D0[1] - D0[0]) * 0.5, dEnd = (EV.boost1 - EV.boost0) * 0.5 + (T - EV.boost1);
export const V1 = V0 + (S_T - V0 * T) / (dOpen + dEnd);
// 加速程度 0..1（循环连续）
export function boost(t) { t = ((t % T) + T) % T; return t < 40 ? 1 - smooth(D0[0], D0[1], t) : smooth(EV.boost0, EV.boost1, t); }
export const speed = t => V0 + (V1 - V0) * boost(t);
// 环境向身后流过的路程（可取任意实数 t）
export function flow(t) {
  const k = Math.floor(t / T), u = t - k * T; let s = V0 * u; const dv = V1 - V0;
  s += dv * (Math.min(u, D0[0]) + (u > D0[0] ? (Math.min(u, D0[1]) - D0[0]) - (D0[1] - D0[0]) * I((u - D0[0]) / (D0[1] - D0[0])) : 0));
  if (u > EV.boost0) s += dv * ((EV.boost1 - EV.boost0) * I((u - EV.boost0) / (EV.boost1 - EV.boost0)) + Math.max(0, u - EV.boost1)); return s + k * S_T;
}
export { smooth, smoother, clamp };
