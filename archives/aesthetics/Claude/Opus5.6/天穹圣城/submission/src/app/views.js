// 观景点：每处有自己的坐标系、环绕中心、初始机位，以及旋转与缩放的范围。
// t 为环绕中心，p 为初始机位（同一局部坐标系，米）；az 为相对初始方位的左右范围（度，省略为整圈），el 为俯仰范围，d 为距离范围，r 为动态阴影覆盖的半径。
import { MAIN, SAT, ROTUNDA } from '../geo/layout.js';
import { RING } from '../geo/layout.js';
import { xf } from '../geo/builder.js';

const DEG = Math.PI / 180, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], polar = (az, d, y) => [Math.sin(az * DEG) * d, y, Math.cos(az * DEG) * d];
const arc = RING.find(s => s.from === 'light').pts, A = arc[Math.round(arc.length * .60)];
void ROTUNDA;

export const VIEWS = [
  { id: 'all', name: '全景', group: '圣城', t: [0, -22, 0], p: polar(8, 1130, 180), fov: 34, el: [-3, 46], d: [620, 1500], r: 420 },
  { id: 'root', name: '岛底', note: '晶簇 · 锚链 · 守护神像', group: '圣城', m: MAIN, t: [-22, -122, 70], p: [-96, -168, 318], fov: 42, az: [-80, 80], el: [-22, 34], d: [90, 330], r: 170 },
  { id: 'gate', name: '城门与城墙', group: '圣城', m: MAIN, t: [0, 17, 192], p: [52, 30, 296], fov: 42, az: [-75, 75], el: [-14, 48], d: [38, 190], r: 90 },
  { id: 'market', name: '下城集市', group: '圣城', m: MAIN, t: [91, 10, 137], p: [128, 34, 182], fov: 46, az: [-80, 80], el: [12, 66], d: [16, 90], r: 60 },
  { id: 'academy', name: '学院与钟楼', group: '圣城', m: MAIN, t: [-58, 34, 92], p: [-118, 74, 158], fov: 44, az: [-85, 85], el: [8, 68], d: [26, 150], r: 80 },
  { id: 'stair', name: '大台阶与礼仪广场', group: '圣城', m: MAIN, t: [0, 51, 72], p: [34, 78, 158], fov: 44, az: [-85, 85], el: [6, 62], d: [22, 150], r: 80 },
  { id: 'cathedral', name: '主殿', group: '圣城', m: MAIN, t: [0, 92, -8], p: [82, 84, 152], fov: 42, el: [-8, 58], d: [95, 280], r: 130 },
  { id: 'orb', name: '尖塔与水晶球', group: '圣城', m: MAIN, t: [0, 213, -26], p: [34, 208, 36], fov: 36, el: [-32, 50], d: [17, 170], r: 60 },
  { id: 'water', name: '水系', note: '蓄水池 · 层瀑', group: '圣城', m: MAIN, t: [6, 38, -132], p: [96, 104, -262], fov: 42, az: [-80, 80], el: [4, 66], d: [34, 240], r: 100 },
  { id: 'harbor', name: '飞艇港岛', group: '卫星岛', m: SAT.harbor.m, t: [16, 9, 40], p: [104, 34, 132], fov: 42, el: [-20, 58], d: [36, 230], r: 90 },
  { id: 'clock', name: '钟塔岛与悬索桥', group: '卫星岛', m: SAT.clock.m, t: [0, 18, -14], p: [-104, 40, 68], fov: 42, el: [-20, 58], d: [34, 260], r: 90 },
  { id: 'abbey', name: '修道院岛与葡萄园', group: '卫星岛', m: SAT.monastery.m, t: [0, 4, 8], p: [58, 48, 118], fov: 42, el: [-16, 66], d: [36, 230], r: 80 },
  { id: 'mill', name: '水车岛与渡槽', group: '卫星岛', m: SAT.wheel.m, t: [10, 6, -10], p: [82, 30, -92], fov: 42, el: [-16, 60], d: [26, 230], r: 80 },
  { id: 'light', name: '灯塔岛', group: '卫星岛', m: SAT.light.m, t: [0, 16, 2], p: [-86, 34, 92], fov: 42, el: [-18, 60], d: [32, 230], r: 70 },
  { id: 'ruins', name: '废墟岛与断桥', group: '卫星岛', m: SAT.ruins.m, t: [0, 4, -8], p: [-88, 34, 84], fov: 42, el: [-18, 62], d: [30, 240], r: 80 },
  { id: 'ring', name: '外环道路', group: '卫星岛', t: [A[0], A[1] + 4, A[2]], p: [A[0] + 26, A[1] + 22, A[2] + 78], fov: 44, el: [-24, 56], d: [22, 210], r: 80 }
];
/** 换算成世界坐标下的球面参数：中心、方位、俯仰、距离 */
export const RESOLVED = VIEWS.map(v => {
  const m = v.m || I, t = xf(m, v.t), p = xf(m, v.p), x = p[0] - t[0], y = p[1] - t[1], z = p[2] - t[2], d = Math.hypot(x, y, z), az = Math.atan2(x, z), el = Math.asin(y / d);
  return { ...v, c: t, az0: az, el0: el, d0: d, azR: v.az ? [az + v.az[0] * DEG, az + v.az[1] * DEG] : null, elR: [v.el[0] * DEG, v.el[1] * DEG], dR: v.d };
});
export const place = (c, az, el, d) => [c[0] + Math.sin(az) * Math.cos(el) * d, c[1] + Math.sin(el) * d, c[2] + Math.cos(az) * Math.cos(el) * d];
