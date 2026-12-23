// 核动力炉：静止的炉盘（发光壁）、旋转的曲叶转子、炉罩玻璃
import { T, Rx, Ry, DEG, norm, cross, sub } from '../geo/math.js';
import { MAT } from '../geo/mesh.js';
import { box, lathe, torus, rod } from '../geo/solids.js';
import { RC, RZ } from './torso.js';

export const BLADES = 16;
/** 炉盘：唇后亮起的深赤橙壁，向中心收成金白（颜色由着色器按半径给） */
export function bowl(K) {
  K.push(T(RC[0], RC[1], RZ), Rx(90));
  lathe(K, [[2.76, -0.33], [2.9, -0.4], [3.06, -0.56], [3.1, -0.8], [3.0, -1.1], [2.6, -1.62], [1.9, -2.2], [1.1, -2.58], [0, -2.7]], { mat: MAT.CORE, smoothAll: true, seg: 72, tint: 0 });
  K.pop();
}
/** 转子：以炉心为原点、+z 为轴（渲染时绕 z 旋转） */
export function rotor(K) {
  const s = K.main, M = K.M, NS = 26, NW = 9;
  // 叶片中面：s 径向，w 横向（0 为前缘，压在前一片之上）
  const surf = (i, a, w) => {
    const tipR = 2.93 - 0.3 * Math.pow(Math.abs(2 * w - 0.9), 2.6), r = 0.98 + a * (tipR - 0.98);
    const th = i * 2 * Math.PI / BLADES + 1.42 * Math.pow(a, 0.82) + (w - 0.5) * (0.66 - 0.1 * a) ;
    const z = -2.32 + 1.5 * Math.pow(a, 1.55) - (0.16 + 0.34 * a) * w + 0.13 * Math.sin(Math.PI * w) * (0.4 + a);
    return [r * Math.cos(th), r * Math.sin(th), z];
  };
  const nrm = (i, a, w) => { const e = 0.004, A = Math.min(1 - e, Math.max(e, a)), W = Math.min(1 - e, Math.max(e, w)); const da = sub(surf(i, A + e, W), surf(i, A - e, W)), dw = sub(surf(i, A, W + e), surf(i, A, W - e)); const n = norm(cross(da, dw)); return n[2] < 0 ? [-n[0], -n[1], -n[2]] : n; };
  for (let i = 0; i < BLADES; i++) {
    const top = [], bot = [];
    for (let a = 0; a <= NS; a++) { const A = a / NS, rt = [], rb = []; for (let k = 0; k <= NW; k++) { const w = k / NW, p = surf(i, A, w), n = nrm(i, A, w), e = (k === 0 || a === NS ? 255 : k === 1 ? 90 : 0); rt.push(s.v(M, p, n, MAT.CORE, 255, e, Math.round(w * 255))); rb.push(s.v(M, [p[0] - n[0] * 0.07, p[1] - n[1] * 0.07, p[2] - n[2] * 0.07], [-n[0], -n[1], -n[2]], MAT.CORE, 255, 0, 255)); } top.push(rt); bot.push(rb); }
    for (let a = 0; a < NS; a++) for (let k = 0; k < NW; k++) { s.quad(top[a][k], top[a][k + 1], top[a + 1][k + 1], top[a + 1][k]); s.quad(bot[a][k], bot[a][k + 1], bot[a + 1][k + 1], bot[a + 1][k]); }
    // 厚度边：前缘与叶尖
    const edge = (P, N) => { let q = null; for (let j = 0; j < P.length; j++) { const p = P[j], n = N[j], d = 0.07, m = P.length - 1, t = sub(P[Math.min(m, j + 1)], P[Math.max(0, j - 1)]); let o = norm(cross(t, n)); const c = [p[0] - surf(i, 0.5, 0.5)[0], p[1] - surf(i, 0.5, 0.5)[1], 0]; if (o[0] * c[0] + o[1] * c[1] < 0) o = [-o[0], -o[1], -o[2]]; const a = s.v(M, p, o, MAT.CORE, 255, 255, 0), b = s.v(M, [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d], o, MAT.CORE, 255, 160, 0); if (q) s.quad(q[0], a, b, q[1]); q = [a, b]; } };
    const A = [...Array(NS + 1).keys()].map(a => a / NS), W = [...Array(NW + 1).keys()].map(k => k / NW);
    edge(A.map(a => surf(i, a, 0)), A.map(a => nrm(i, a, 0))); edge(W.map(w => surf(i, 1, w)), W.map(w => nrm(i, 1, w))); edge(A.map(a => surf(i, a, 1)), A.map(a => nrm(i, a, 1)));
  }
  // 轴毂：外环、内环、十条辐条、亮芯
  K.push(Rx(90)); const C = MAT.CORE, o = { mat: C, seg: 64, tint: 200 };
  lathe(K, [[0.92, -2.42], [0.92, -2.06], [0.98, -2.0], [1.08, -2.0], [1.14, -2.06], [1.14, -2.42]], { ...o, b: 0.03 }); lathe(K, [[0.93, -2.3], [0.7, -2.24], [0.66, -2.2]], o);
  lathe(K, [[0.6, -2.4], [0.6, -2.08], [0.65, -2.03], [0.72, -2.03], [0.77, -2.08], [0.77, -2.4]], { ...o, b: 0.02 });
  for (let k = 0; k < 10; k++) { K.push(Ry(k * 36)); box(K, [0, -2.14, 0.45], [0.09, 0.12, 0.36], 0.025, C, { tint: 200 }); K.pop(); K.push(Ry(k * 36 + 18)); box(K, [0, -2.1, 0.83], [0.07, 0.08, 0.1], 0.02, C, { tint: 200, to: 'detail' }); K.pop(); }
  lathe(K, [[0.34, -2.4], [0.34, -2.12], [0.28, -2.02], [0.2, -1.98]], { ...o, seg: 40 }); lathe(K, [[0.22, -2.0], [0.2, -1.92], [0.13, -1.84], [0, -1.8]], { ...o, seg: 32, tint: 90, smoothAll: true }); lathe(K, [[0.6, -2.42], [0, -2.44]], { ...o, tint: 40 });
  K.pop();
}
/** 炉罩：微凸的透明圆盖，挂着雨珠 */
export function cover(K) {
  K.push(T(RC[0], RC[1], RZ), Rx(90)); const s = K.glass, N = 14, SG = 72, rows = [], Rr = 2.82, h = 0.42;
  for (let i = 0; i <= N; i++) { const q = i / N, r = Rr * q, y = -0.3 + h * (1 - q * q), row = []; for (let k = 0; k <= SG; k++) { const t = k / SG * 2 * Math.PI, sl = 2 * h * q / Rr; row.push(s.v(K.M, [r * Math.sin(t), y, r * Math.cos(t)], [sl * Math.sin(t), 1, sl * Math.cos(t)], MAT.GLASS, 128, 0, 0, r * Math.sin(t), r * Math.cos(t))); } rows.push(row); }
  for (let i = 0; i < N; i++) for (let k = 0; k < SG; k++) s.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
  K.pop();
}
