// 舰载小艇：离港、伴飞、返回与停泊
import { M4, V, clamp, lerp, smooth } from '../core/math.js';
import { BOAT } from '../layout.js';
import { DURATION as T } from './camera.js';
import { wrap, flagshipPos } from './fleet.js';
import { berths } from '../models/hangar.js';

const TAU = Math.PI * 2;
export const HANGAR_ORIGIN = [134, -42, -440];
const H = (p) => [p[0] + HANGAR_ORIGIN[0], p[1] + HANGAR_ORIGIN[1], p[2] + HANGAR_ORIGIN[2]];

// 关键帧路径 [t, x, y, z]
function path(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0].slice(1);
  if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0;
  while (i < n - 2 && t >= keys[i + 1][0]) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(n - 1, i + 2)];
  const h = c[0] - b[0], s = (t - b[0]) / h, s2 = s * s, s3 = s2 * s;
  return [1, 2, 3].map((j) => {
    const slope = (c[j] - b[j]) / h;
    let m1 = (c[j] - a[j]) / Math.max(1e-3, c[0] - a[0]), m2 = (d[j] - b[j]) / Math.max(1e-3, d[0] - b[0]);
    if (slope === 0) { m1 = 0; m2 = 0; } else {
      if (m1 / slope < 0) m1 = 0; if (m2 / slope < 0) m2 = 0;
      if (Math.abs(m1) > 2.5 * Math.abs(slope)) m1 = 2.5 * slope; if (Math.abs(m2) > 2.5 * Math.abs(slope)) m2 = 2.5 * slope;
    }
    return (2 * s3 - 3 * s2 + 1) * b[j] + (s3 - 2 * s2 + s) * h * m1 + (-2 * s3 + 3 * s2) * c[j] + (s3 - s2) * h * m2;
  });
}

// 离港小艇：从停泊位起飞，经桥架下方与舱口飞到舰外伴飞
const DEPART = [
  [0, ...H([24, 9, 138])], [26.4, ...H([24, 9, 138])], [28.0, ...H([21, 16, 136])], [29.4, ...H([6, 21, 122])],
  [31.2, ...H([-7, 12, 62])], [32.8, ...H([-7, 14, -16])], [34.6, 146, -10, -590], [38, 236, 24, -600], [44, 262, 40, -330], [52, 270, 40, -200],
];
// 返航小艇：镜头跟随它穿过舱口与第二重舱口，落位深处泊位
const RETURN = [
  [24, 188, 42, -880], [26, 150, 12, -690], [27.6, 137, -13, -548], [29.4, ...H([1, 21, 6])], [30.4, ...H([6, 18, 50])],
  [31.4, ...H([-8, 20, 108])], [32.3, ...H([6, 23, 168])], [33.2, ...H([-5, 21, 226])], [34.6, ...H([-12, 20, 288])], [36.4, ...H([-24, 9, 298])], [44, ...H([-24, 9, 298])],
];
// 机库内同时发生的起降：两艘从深处泊位驶向舱口，一艘由通道滑入泊位
const DEPART2 = [
  [0, ...H([-24, 9, 178])], [28.3, ...H([-24, 9, 178])], [29.6, ...H([-21, 17, 174])], [30.8, ...H([-6, 14, 148])],
  [32.0, ...H([7, 13, 96])], [33.2, ...H([7, 13, 30])], [34.2, ...H([7, 14, -30])], [36, 150, -26, -600],
];
const DEPART3 = [
  [0, ...H([24, 9, 258])], [29.2, ...H([24, 9, 258])], [30.4, ...H([19, 15, 254])], [31.6, ...H([8, 15, 224])],
  [33.0, ...H([7, 13, 166])], [34.2, ...H([7, 13, 110])], [36, ...H([6, 14, 30])], [38, 122, -26, -600],
];
const ARRIVE = [
  [0, ...H([8, 28, 330])], [29.5, ...H([8, 28, 330])], [31.0, ...H([10, 26, 290])], [32.4, ...H([19, 19, 262])], [33.6, ...H([22, 9, 258])], [44, ...H([22, 9, 258])],
];
// 开场自舱口驶出、伴随旗舰的小艇
const EGRESS = [
  [0, ...H([-10, 20, 40])], [5.5, ...H([-10, 20, 40])], [7.5, 130, -12, -470], [9, 142, -4, -540], [10.4, 184, 24, -620],
  [12.6, 240, 44, -556], [16, 250, 34, -380], [20, 236, 40, -120], [25, 214, 66, 210], [32, 120, 110, 420], [40, 60, 100, 500],
];
// 掠过上层建筑与主炮
const DORSAL = [[0, 150, 140, -720], [8, 160, 130, -520], [15, 118, 124, -250], [19, 96, 138, 20], [23, 70, 150, 300], [30, 30, 170, 620], [50, -200, 120, 260], [70, -220, 100, -500], [T, 150, 140, -720]];
// 舰桥窗外经过
const WINDOW = [[36, -260, 96, 160], [42, -120, 88, 210], [45.5, -26, 84, 236], [49, 72, 92, 280], [56, 250, 120, 380]];

export class Boats {
  _draw(f, p, yaw, pitch, roll, engine, flagP, plume = true, tag = 'escort') {
    const m = M4.compose(V.add(p, flagP), yaw, pitch, roll);
    f.draws.push({ model: 'boat', tag, matrix: m, engine: 0.6 + engine, occ: 0, castShadow: V.dist(f.camera.eye, p) < 400 });
    if (plume && engine > 0.05) {
      const d = M4.xformDir(m, [0, 0, -1]);
      const len = BOAT.engine.len * (0.5 + engine * 0.7);
      for (const sx of [-2.5, 2.5]) {
        const n = M4.xform(m, [sx, 0.5, -15.5]);
        f.glows.push(n[0] + d[0] * len, n[1] + d[1] * len, n[2] + d[2] * len, 0.2, n[0], n[1], n[2], 2.1, 0.2, 0.85, 1.0, 1.25 * engine, 0.6 * engine, 0.4, p[0] * 0.01 + sx, 1);
      }
      f.lights.push({ p: V.madd(M4.xform(m, [0, 0, -15]), d, 5), r: 42, c: V.mul([0.2, 0.8, 1.0], 2.0 * engine) });
    }
  }

  // 由路径导数得到姿态
  _fly(f, keys, t, flagP, opt = {}) {
    const p = path(keys, t);
    const q = path(keys, t + 0.12), r = path(keys, t - 0.12);
    const v = V.sub(q, r);
    const sp = V.len(v) / 0.24;
    let yaw = 0, pitch = 0, roll = 0;
    if (sp > 4) {
      const d = V.norm(v);
      yaw = Math.atan2(d[0], d[2]);
      pitch = -Math.asin(clamp(d[1], -1, 1)) * 0.8;
      // 低速时回到指定朝向
      const w = smooth(4, 22, sp);
      yaw = lerpAngle(opt.rest ?? 0, yaw, w);
      pitch *= w;
      const q2 = path(keys, t + 0.45), v2 = V.sub(q2, q);
      const turn = Math.atan2(v2[0], v2[2]) - Math.atan2(v[0], v[2]);
      roll = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * -0.7, -0.45, 0.45) * w;
    } else yaw = opt.rest ?? 0;
    const engine = clamp(sp / 70, opt.idle ?? 0.0, opt.emax ?? 1.0);
    this._draw(f, p, yaw, pitch, roll, engine, flagP, true, opt.tag);
    return p;
  }

  emit(f, t, flagP) {
    const a = wrap(t);
    // 停泊小艇（两排泊位）
    const list = berths();
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      // 预留给离港与返航小艇的泊位
      if (b.level === 0 && ((b.side > 0 && (b.p[2] === 138 || b.p[2] === 258)) || (b.side < 0 && (b.p[2] === 298 || b.p[2] === 178)))) continue;
      if ((i * 7) % 11 === 3) continue;
      const p = H(b.p);
      if (V.dist(f.camera.eye, p) > 1400) continue;
      // 船头朝向中央通道
      this._draw(f, p, b.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0, 0.0, flagP, false, 'park');
    }
    // 离港
    this._fly(f, DEPART, a, flagP, { tag: 'DEPART', emax: a > 24 && a < 35 ? 0.55 : 1, rest: -Math.PI / 2 });
    if (a < 38) this._fly(f, DEPART2, a, flagP, { tag: 'DEPART2', emax: a > 24 && a < 35 ? 0.55 : 1, rest: Math.PI / 2, idle: a > 28.3 ? 0.45 : 0 });
    if (a < 40) this._fly(f, DEPART3, a, flagP, { tag: 'DEPART3', emax: a > 24 && a < 35 ? 0.55 : 1, rest: -Math.PI / 2, idle: a > 29.2 ? 0.45 : 0 });
    if (a >= 24 && a < 44) this._fly(f, ARRIVE, a, flagP, { tag: 'ARRIVE', emax: a > 24 && a < 35 ? 0.55 : 1, rest: Math.PI / 2 });
    // 返航
    if (a >= 24 && a < 44) this._fly(f, RETURN, a, flagP, { tag: 'RETURN', emax: a > 24 && a < 35 ? 0.55 : 1, rest: Math.PI / 2 });
    // 开场驶出
    if (a < 40) this._fly(f, EGRESS, a, flagP, { tag: 'EGRESS', rest: Math.PI });
    this._fly(f, DORSAL, a, flagP, { tag: 'DORSAL' });
    if (a > 36 && a < 56) this._fly(f, WINDOW, a, flagP, { tag: 'WINDOW' });
    // 长期伴飞编组（沿舷侧往返）
    const TT = (TAU * a) / T;
    const escorts = [
      [242 + 14 * Math.sin(TT * 2), 14 + 10 * Math.sin(TT * 3 + 1), -360 + 260 * Math.sin(TT + 2.2), 0],
      [266 + 10 * Math.sin(TT * 3), -6 + 8 * Math.sin(TT * 2), -390 + 260 * Math.sin(TT + 2.05), 0],
      [-246 + 16 * Math.sin(TT * 2), 30 + 10 * Math.sin(TT * 2 + 1), -60 + 300 * Math.sin(TT + 0.3), 0],
      [-268 + 12 * Math.sin(TT * 3), 52 + 8 * Math.sin(TT * 3), -92 + 300 * Math.sin(TT + 0.15), 0],
      [126 + 20 * Math.sin(TT * 2), -116 + 12 * Math.sin(TT * 3), 80 + 340 * Math.sin(TT + 4.1), 0],
    ];
    for (const e of escorts) {
      const vz = Math.cos(TT + 2.2);
      this._draw(f, [e[0], e[1], e[2]], Math.sin(TT * 3 + e[1]) * 0.08, 0, Math.sin(TT * 2 + e[0]) * 0.18, 0.55 + 0.2 * vz, flagP);
    }
  }
}

function lerpAngle(a, b, t) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
