// 卫星岛的地形：建筑、道路处平整，边缘与坡地起伏
import { smooth, noise3, lerp, clamp } from './util.js';
import { SAT, ROAD, satR } from './layout.js';
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
/** 平地：[x, z, 半径, 过渡, 高度] */
export const FLAT = {
  harbor: [[0, 6, 26, 8, 0], [26, 22, 12, 6, 0]], monastery: [[4, 8, 25, 5, 0]], wheel: [[0, -14, 22, 6, 0], [16, 2, 14, 6, 0], [31, -4, 8, 5, 0]],
  clock: [[0, -3, 17, 6, 0]], ruins: [[0, 10, 24, 8, 0]], light: [[0, 8, 14, 6, 1.2]]
};
/** 修道院岛的葡萄园坡：沿等高线 s 逐级下降；其余各岛为 0 */
export const contour = (x, z) => z + .0095 * x * x;
export const vineSlope = s => { const d = s - 27.4; return d < -2 ? 0 : -.386 * (d > 2 ? d : (d + 2) * (d + 2) / 8) - .35 * smooth(-2, 2, d); };
export const rimDrop = (k, t) => { if (k !== 'monastery') return 0; const r = satR(SAT[k], t), x = Math.sin(t) * r, z = Math.cos(t) * r; return z > 0 ? vineSlope(contour(x, z)) * smooth(0, 26, z) : 0; };
export function satGround(k) {
  const s = SAT[k], fl = FLAT[k], rd = ROAD[k];
  return (x, z) => {
    const r = Math.hypot(x, z), t = Math.atan2(x, z), R = satR(s, t), e = r / R;
    let y = 1.5 * noise3(x * .045 + s.seed, 1.3, z * .045) + .6 * noise3(x * .13, s.seed, z * .13) + .5;
    const dn = k === 'monastery' && z > 0 ? vineSlope(contour(x, z)) * smooth(0, 26, z) : 0; if (dn) y = lerp(y, dn, smooth(0, -1, dn));
    if (k === 'light') y += 2.4 * smooth(.9, .2, e);
    y = lerp(y, dn - 1.6, smooth(.86, 1, e));
    for (const f of fl) if (!dn) y = lerp(f[4], y, smooth(f[2] - f[3] * .3, f[2] + f[3], Math.hypot(x - f[0], z - f[1])));
    let d = 1e9; for (let i = 0; i < rd.length - 1; i++) d = Math.min(d, segD(x, z, rd[i], rd[i + 1]));
    if (k === 'harbor' && r > 22 && t > -.40 && t < 1.10) y = lerp(y, -.5, smooth(22, 25.5, r)); y = lerp(0, y, smooth(4.2, 8.5, d)); if (Math.abs(x) < 9 && z < 0) y = lerp(0, y, smooth(3.4, 7, Math.abs(x))); return y;
  };
}
