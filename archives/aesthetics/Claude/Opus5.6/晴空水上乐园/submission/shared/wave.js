// 造浪函数：JS（漂浮物）与 GLSL（水面网格/泡沫）共用同一套参数
import { WAVE } from './layout.js';
export const AMPS = [0.58, 0.82, 1.08, 1.36, 1.60], GAP = 4.3, LEAD = 3.2, WAVE_LEN = LEAD + GAP * 4 + 15;
const cl = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const travel = s => -10.5 * Math.log(1 - 0.5556 * s);
export const crestTime = (t0, k, r) => t0 + LEAD + k * GAP + travel(cl((r - WAVE.r0) / 52.5, 0, 1));
export function waveHeight(x, z, t, t0) {
  const dx = x - WAVE.ax, dz = z - WAVE.az, r = Math.hypot(dx, dz), ang = Math.atan2(dx, dz), s = cl((r - WAVE.r0) / 52.5, 0, 1), T = travel(s);
  let h = 0.016 * Math.sin(r * 0.9 - t * 1.7) + 0.014 * Math.sin(x * 0.7 + t * 1.3) + 0.012 * Math.sin(z * 1.1 - x * 0.4 - t * 1.9);
  const b = t - t0, side = 1 - ss(0.76, 1, Math.abs(ang) / WAVE.ang) * mix(0.45, 0.88, ss(0.5, 0.72, s)); h += 0.17 * Math.exp(-(((r - 46) / 7) ** 2)) * ss(0.2, 2.2, b) * (1 - ss(2.2, 4.0, b));
  for (let k = 0; k < 5; k++) { const ph = t - (t0 + LEAD + k * GAP) - T - 0.18 * Math.sin(ang * 7 + k * 2.1); if (ph < -5 || ph > 8) continue; const A = AMPS[k] * (1 + 0.45 * s) * mix(1, 0.45, ss(0.72, 1, s)) * side, wf = mix(0.8, 0.22, ss(0.2, 0.85, s)), wb = mix(0.95, 0.85, s), c = 1 / Math.cosh(ph < 0 ? ph / wf : ph / wb) ** 2; h += A * c - A * 0.2 * Math.exp(-(((ph - 1.9) / 0.8) ** 2)); }
  return WAVE.level + h;
}
export const WAVE_GLSL = /* glsl */`
uniform float uWT0;
const float AMPS[5] = float[5](${AMPS.map(a => a.toFixed(2)).join(',')});
const float W_ANG = ${WAVE.ang.toFixed(5)}, W_RS = ${WAVE.rs.toFixed(2)};
float wTravel(float s){ return -10.5 * log(1.0 - 0.5556 * s); }
float swashFn(float u){ return u < 0.0 ? 0.0 : u < 1.5 ? sin(u / 1.5 * 1.5708) : pow(max(0.0, 1.0 - (u - 1.5) / 3.4), 1.4); }
// 返回浪高（相对静水面），foam = 该处泡沫密度
float waveH(float r, float ang, vec2 xz, float t, out float foam){
  float s = clamp((r - 44.0) / 52.5, 0.0, 1.0), T = wTravel(s); foam = 0.0;
  float h = 0.016 * sin(r * 0.9 - t * 1.7) + 0.014 * sin(xz.x * 0.7 + t * 1.3) + 0.012 * sin(xz.y * 1.1 - xz.x * 0.4 - t * 1.9);
  float b = t - uWT0, side = 1.0 - smoothstep(0.76, 1.0, abs(ang) / W_ANG) * mix(0.45, 0.88, smoothstep(0.5, 0.72, s)); h += 0.17 * exp(-pow((r - 46.0) / 7.0, 2.0)) * smoothstep(0.2, 2.2, b) * (1.0 - smoothstep(2.2, 4.0, b));
  for (int k = 0; k < 5; k++) {
    float ph = t - (uWT0 + ${LEAD.toFixed(2)} + float(k) * ${GAP.toFixed(2)}) - T - 0.18 * sin(ang * 7.0 + float(k) * 2.1); if (ph < -5.0 || ph > 8.0) continue;
    float A = AMPS[k] * (1.0 + 0.45 * s) * mix(1.0, 0.45, smoothstep(0.72, 1.0, s)) * side, wf = mix(0.8, 0.22, smoothstep(0.2, 0.85, s)), wb = mix(0.95, 0.85, s); float c = 1.0 / pow(cosh(ph < 0.0 ? ph / wf : ph / wb), 2.0);
    h += A * c - A * 0.2 * exp(-pow((ph - 1.9) / 0.8, 2.0));
    float brk = smoothstep(0.60, 0.78, s); foam += smoothstep(0.62, 0.97, c) * smoothstep(0.5, 1.05, AMPS[k] * (1.0 + 0.45 * s)) * (0.55 + 0.45 * brk) + brk * smoothstep(-wf * 1.1, -wf * 0.2, ph) * exp(-max(ph, 0.0) / 1.5) * 0.95 + (1.0 - brk) * step(0.0, ph) * exp(-ph / 0.7) * 0.16 * AMPS[k];
  } return h;
}
float swashTip(float ang, float t){ float s4 = 0.0; for (int k = 0; k < 5; k++) { float u = t - (uWT0 + ${LEAD.toFixed(2)} + float(k) * ${GAP.toFixed(2)}) - wTravel(1.0) - 0.18 * sin(ang * 7.0 + float(k) * 2.1); s4 += pow(AMPS[k] * swashFn(u), 4.0); } return pow(s4, 0.25) * 5.3 * (1.0 - smoothstep(0.80, 0.985, abs(ang) / W_ANG)) * (1.0 + 0.14 * sin(ang * 31.0) + 0.09 * sin(ang * 67.0 + 1.7)); }
`;
