// 带子和条块的几何：地面按正上方看，长宽不变形，高度竖直向上画
import { set } from '../draw.js';

const n1 = v => +v.toFixed(1), close = points => `M${points.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}Z`;
// 一条带子：从 from 直走，在 corner 处转一个半径 R 的直角弯，再直走到 to。at(s, v) 是离起点 s、偏离中线 v 的位置，v 朝前进方向的右手边
export function strip({ from, corner, to, R }) {
  const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [[(b[0] - a[0]) / l, (b[1] - a[1]) / l], l]; };
  const [t0, first] = unit(from, corner), [t1, second] = unit(corner, to), n0 = [-t0[1], t0[0]], turn = Math.sign(n0[0] * t1[0] + n0[1] * t1[1]) || 1;
  const L1 = first - R, La = Math.PI * R / 2, start = [from[0] + t0[0] * L1, from[1] + t0[1] * L1], c = [start[0] + turn * R * n0[0], start[1] + turn * R * n0[1]];
  const at = (s, v = 0) => {
    const q = R ? Math.min(1, Math.max(0, (s - L1) / La)) * Math.PI / 2 : s > L1 ? Math.PI / 2 : 0, [i, j] = [Math.cos(q), turn * Math.sin(q)], t = [t0[0] * i + n0[0] * j, t0[1] * i + n0[1] * j], n = [-t[1], t[0]], far = s < L1 ? s - L1 : Math.max(0, s - L1 - La);
    return [c[0] - turn * R * n[0] + t[0] * far + n[0] * v, c[1] - turn * R * n[1] + t[1] * far + n[1] * v];
  };
  // 带子上 a 到 b 的一段，横向从 u 到 v。弯道每 6 度取一点
  const band = (a, b, u, v, step = 6) => {
    const cut = [a, b], every = R * step * Math.PI / 180;
    if (R) for (let s = L1; s <= L1 + La + .1; s += every) if (s > a && s < b) cut.push(s);
    cut.sort((p, q) => p - q);
    return [...cut.map(s => at(s, u)), ...cut.reverse().map(s => at(s, v))];
  };
  return { at, band, length: L1 + La + second - R, L1, La };
}
export const shape = close;
// 高 h 的一块：顶面，和朝向观众的侧面
export function raise(points, h) {
  const area = points.reduce((s, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]; return s + x * v - u * y; }, 0), flip = Math.sign(area) || 1;
  return { top: close(points.map(([x, y]) => [x, y - h])), side: points.map((a, i) => { const b = points[(i + 1) % points.length]; return (a[0] - b[0]) * flip > .05 ? close([a, b, [b[0], b[1] - h], [a[0], a[1] - h]]) : ''; }).join('') };
}
// 一块的两个节点
export const block = (top, side, more = '') => `<g data-n="block"><path fill="${side}"/><path fill="${top}" ${more}/></g>`;
export function put(node, points, h) { const p = points ? raise(points, h) : { top: '', side: '' }; set(node.firstChild, { d: p.side }); set(node.lastChild, { d: p.top }); }
export const square = (x, y, w, h = w) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];


/* ---------- 数组 ---------- */
// 横向 4 格、纵深 3 格、时间 4 层。view：o 左前下角，ex、ez 一格的位移，fx、fz 方块占一格的多少，h 块高，p 层距
export const NX = 4, NZ = 3, NT = 4;
// 远的先画：下层在前，后排在前
export const CELLS = [];
for (let t = 0; t < NT; t++) for (let z = NZ - 1; z >= 0; z--) for (let x = 0; x < NX; x++) CELLS.push([x, z, t]);
export const corners = ({ o, ex, ez, fx, fz, h, p }, [x, z, t], lift = 0) => {
  const at = (i, k, up) => [o[0] + (x + i * fx) * ex[0] + (z + k * fz) * ez[0], o[1] + (x + i * fx) * ex[1] + (z + k * fz) * ez[1] - t * p - up * h - lift];
  return { a: at(0, 0, 1), b: at(1, 0, 1), c: at(1, 1, 1), d: at(0, 1, 1), a0: at(0, 0, 0), b0: at(1, 0, 0), c0: at(1, 1, 0) };
};
