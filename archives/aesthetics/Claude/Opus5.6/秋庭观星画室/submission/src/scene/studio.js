// 画室建筑：架高的单层和风木屋，前坡屋面掀去，左墙沿底座边缘剖开
import { THREE, shader, COMMON, ENV, U } from '../core/materials.js';
import { PAT } from '../core/geo.js';
import { Rng, TAU, lerp, clamp, v3, spline } from '../core/util.js';
import { FLOOR as FL, H } from './layout.js';
import { W, wood, lattice, sash, wallHole, tiles, ridge, oni, star, pot } from './kit.js';

export const S = { x0: -11.9, x1: -5.3, z0: -8.2, z1: -1.7, vx: -4.0, vz: -0.4, top: 3.55, ry: 5.45, rz: -4.9, sl: 0.506, door: 1.80, ox0: -10.25, ox1: -6.95 };
export const SKY = [-9.53, 4.29, -7.19];
const roofY = (z) => S.ry - S.sl * Math.abs(z - S.rz);
const ANG = Math.atan(S.sl);

export function buildStudio(ctx) {
  const b = ctx.batch('studio'), r = new Rng(71);
  // —— 础石、短柱与地板下 ——
  const xs = [-11.78, -10.1, -8.45, -6.85, -5.35, -4.12], zs = [-8.25, -6.6, -4.95, -3.3, -1.75, -0.52];
  for (const x of xs) for (const z of zs) {
    b.mat(PAT.stone, r.pick(['#a8a2a0', '#99949c', '#b0a79c']), { par: 0.30 }); b.rock(x, 0.06, z, 0.23, 0.13, 0.22, x * 10 + z * 31, { detail: 2, cuts: 5, rough: 0.12 });
    wood(b, W.dark); b.bb(x - 0.07, 0.16, z - 0.07, x + 0.07, 0.74, z + 0.07, 0.008);
  }
  wood(b, W.dark); for (const z of zs) b.bb(-11.95, 0.66, z - 0.06, S.vx - 0.02, 0.80, z + 0.06, 0.008);
  for (const x of xs) b.bb(x - 0.055, 0.54, S.z0, x + 0.055, 0.66, S.vz, 0.006);
  for (const z of [-0.52]) { b.bb(-11.9, 0.36, z - 0.02, S.vx, 0.44, z + 0.02); } b.bb(S.vx - 0.14, 0.36, S.z0, S.vx - 0.10, 0.44, S.vz);
  // 地板下存放的旧物
  const jar = (x, z, s, c, prof) => { b.mat(PAT.glaze, c, { par: 0.45 }); b.save().T(x, 0.02, z).S(s); b.lathe(prof || [[0, 0], [0.13, 0], [0.20, 0.10], [0.21, 0.22], [0.13, 0.36], [0.105, 0.38], [0.125, 0.42], [0.11, 0.425], [0.09, 0.38]], 22); b.restore(); };
  jar(-11.5, -7.6, 1.15, '#8a4f35'); jar(-11.45, -7.05, 0.85, '#5c6f6a'); jar(-11.55, -5.6, 1.0, '#a8744a'); jar(-10.9, -0.95, 1.05, '#7c4a34'); jar(-10.5, -1.05, 0.8, '#4f6470'); jar(-7.0, -0.95, 0.9, '#94603f');
  const crate = (x, z, a, w = 0.5, h = 0.32, d = 0.34) => { b.save().T(x, 0.03, z).RY(a); wood(b, '#a98560'); for (let i = 0; i < 3; i++) { const y = i * h / 3; for (const s of [-1, 1]) { b.bb(-w / 2, y + 0.008, s * d / 2 - 0.01, w / 2, y + h / 3 - 0.006, s * d / 2 + 0.01); b.bb(s * w / 2 - 0.01, y + 0.008, -d / 2, s * w / 2 + 0.01, y + h / 3 - 0.006, d / 2); } } b.bb(-w / 2, 0, -d / 2, w / 2, 0.015, d / 2); b.restore(); };
  crate(-11.4, -6.35, 0.1); crate(-11.45, -4.4, -0.08, 0.6, 0.36, 0.4); crate(-6.2, -0.95, 0.05); crate(-9.95, -1.0, -0.1, 0.46, 0.3, 0.32);
  for (const [x, z, k] of [[-11.55, -3.75, 1], [-11.4, -3.45, 0.8], [-11.6, -2.7, 1.1], [-5.6, -0.9, 0.9], [-5.25, -1.0, 1.1], [-5.27, -0.98, 0.95]]) pot(b, x, 0.02 + (k === 0.95 ? 0.26 : 0), z, 0.15 * k, 0.24 * k, r.pick(['#b86a45', '#a85d3d', '#c27a52']));

  // —— 榻榻米 ——
  const fb = ctx.batch('floor'), mw = (S.x1 - S.x0) / 4, md = (S.z1 - S.z0) / 4;
  wood(b, W.mid); b.bb(-11.97, 0.80, S.z0 - 0.06, S.x1 + 0.05, 0.90, S.z1 + 0.04, 0.006);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = S.x0 + i * mw, z = S.z0 + j * md, hz = (i + j) % 2 === 0;
    for (let k = 0; k < 2; k++) {
      const [ax, az, w, d] = hz ? [x, z + (k * md) / 2, mw, md / 2] : [x + (k * mw) / 2, z, mw / 2, md], g = 0.004, c = r.pick(['#d2c587', '#cbbf7e', '#d8ca8f', '#c6bd80']);
      fb.mat(PAT.tatami, c, { line: 0.8, jit: 0.02 }); fb.bb(ax + g, 0.90, az + g, ax + w - g, FL, az + d - g, 0, hz ? 0 : 2);
      fb.mat(PAT.cloth, '#3d5648', { line: 0.5 }); if (hz) { fb.bb(ax + g, FL - 0.02, az + g, ax + w - g, FL + 0.0025, az + 0.034); fb.bb(ax + g, FL - 0.02, az + d - 0.034, ax + w - g, FL + 0.0025, az + d - g); } else { fb.bb(ax + g, FL - 0.02, az + g, ax + 0.034, FL + 0.0025, az + d - g); fb.bb(ax + w - 0.034, FL - 0.02, az + g, ax + w - g, FL + 0.0025, az + d - g); }
    }
  }
  // —— 檐廊地板：顺长铺的木板，磨得发亮 ——
  const plank = (x0, z0, x1, z1, alongX, n) => {
    for (let i = 0; i < n; i++) {
      let p = alongX ? x0 : z0; const e = alongX ? x1 : z1; let first = true;
      while (p < e - 0.01) { let l = first ? r.r(0.8, 2.6) : r.r(1.7, 2.7); first = false; if (e - p - l < 0.5) l = e - p; const a = lerp(alongX ? z0 : x0, alongX ? z1 : x1, i / n), w = ((alongX ? z1 - z0 : x1 - x0) / n), c = r.pick(['#b97f50', '#ad7447', '#c48a59', '#a56c42']); fb.mat(PAT.floor, c, { par: 0.55, line: 0.75, jit: 0.03 }); if (alongX) fb.bb(p + 0.002, 0.84, a + 0.002, p + l - 0.002, FL - 0.03, a + w - 0.002, 0.004, 0); else fb.bb(a + 0.002, 0.84, p + 0.002, a + w - 0.002, FL - 0.03, p + l - 0.002, 0.004, 2); p += l; }
    }
  };
  plank(-11.95, S.z1 + 0.06, S.vx, S.vz, true, 8); plank(S.x1 + 0.06, S.z0 - 0.02, S.vx, S.z1 + 0.06, false, 8);
  wood(b, W.dark); b.bb(-11.97, 0.76, S.vz, S.vx + 0.02, 0.925, S.vz + 0.07, 0.008); b.bb(S.vx, 0.76, S.z0 - 0.06, S.vx + 0.07, 0.925, S.vz + 0.07, 0.008);
  // 踏段三级 + 踏脚石
  for (let i = 0; i < 3; i++) { const y = 0.72 - i * 0.215, z = S.vz + 0.10 + i * 0.30; b.mat(PAT.floor, r.pick(['#a9764b', '#9c6a42']), { par: 0.4 }); b.bb(-9.35, y - 0.045, z, -7.85, y, z + 0.32, 0.007); }
  wood(b, W.dark); for (const x of [-9.28, -7.92]) { b.save().T(x, 0, 0); b.save().RY(Math.PI / 2); b.plate([[0.38, 0.86], [0.38, 0.02], [-0.72, 0.02], [-0.72, 0.24], [-0.42, 0.24], [-0.42, 0.46], [-0.12, 0.46], [-0.12, 0.68], [0.18, 0.68], [0.18, 0.86]], 0.05); b.restore(); b.restore(); }

  // —— 柱、梁 ——
  wood(b, W.dark); const post = (x, z, y0, y1, s = 0.13) => b.bb(x - s / 2, y0, z - s / 2, x + s / 2, y1, z + s / 2, 0.010);
  for (const [x, z] of [[S.x0, S.z0], [S.x1, S.z0], [S.x0, S.z1], [S.x1, S.z1], [S.x0, S.rz], [S.x1, -3.55], [-10.34, S.z0], [-8.16, S.z0], [-6.44, S.z0]]) post(x, z, 0.9, S.top);
  post(S.ox0 - 0.05, S.z1, 0.9, 3.2, 0.11); post(S.ox1 + 0.05, S.z1, 0.9, S.top, 0.11);
  b.bb(S.x0 - 0.06, S.top, S.z0 - 0.09, S.x1 + 0.7, S.top + 0.16, S.z0 + 0.09, 0.012);         // 后桁
  b.bb(S.x1 - 0.09, S.top, S.z0 - 0.4, S.x1 + 0.09, S.top + 0.16, S.z1 + 0.4, 0.012);           // 右侧梁
  b.bb(S.ox1 - 0.25, S.top, S.z1 - 0.09, S.x1 + 0.7, S.top + 0.16, S.z1 + 0.09, 0.012);         // 前桁右段（中段随屋面掀去）
  b.bb(S.x0 - 0.06, S.top - 0.10, S.z1 - 0.07, S.ox0 + 0.28, S.top + 0.04, S.z1 + 0.07, 0.012);
  for (const x of [-10.25, -6.95]) { const p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push([x, S.top + 0.09 + 0.16 * Math.sin(Math.PI * t), lerp(S.z0, S.z1 + 0.1, t)]); } wood(b, '#74492f'); b.tube(p, 0.105, 10, { wave: (t, a) => 1 + 0.05 * Math.sin(a * 3 + t * 6) }); wood(b, W.dark); post(x, S.rz, S.top + 0.30, S.ry - 0.24, 0.12); b.bb(x - 0.05, 4.32, -7.05, x + 0.05, 4.42, -2.75, 0.008); }
  post(S.x0, S.rz, S.top, S.ry - 0.24, 0.12);
  // 屋脊梁与檩
  b.bb(-11.97, S.ry - 0.30, S.rz - 0.08, S.x1 + 0.66, S.ry - 0.10, S.rz + 0.08, 0.012);
  for (const z of [-7.0, -2.8]) b.bb(-11.97, roofY(z) - 0.24, z - 0.055, S.x1 + 0.62, roofY(z) - 0.12, z + 0.055, 0.010);

  // —— 墙 ——
  const outer = '#f3ebdc', inner = '#eadbb8';
  // 后墙：下板上灰
  const rear = (x0, x1) => { b.mat(PAT.plaster, inner, { line: 0.6, jit: 0.01 }); b.bb(x0, 0.95, S.z0 + 0.00, x1, S.top, S.z0 + 0.045); b.mat(PAT.plaster, outer, { line: 0.6, jit: 0.01 }); b.bb(x0, 1.95, S.z0 - 0.05, x1, S.top, S.z0); wood(b, '#6a4636'); const n = Math.round((x1 - x0) / 0.17); for (let i = 0; i < n; i++) b.bb(lerp(x0, x1, i / n) + 0.003, 0.86, S.z0 - 0.07, lerp(x0, x1, (i + 1) / n) - 0.003, 1.95, S.z0 - 0.02); b.bb(x0, 1.93, S.z0 - 0.09, x1, 2.0, S.z0 - 0.01); };
  rear(S.x0, -8.16); rear(-6.44, S.x1);
  wood(b, W.mid); b.bb(S.x0, 2.70, S.z0 + 0.03, -8.16, 2.78, S.z0 + 0.075, 0.006); b.bb(-6.44, 2.70, S.z0 + 0.03, S.x1, 2.78, S.z0 + 0.075, 0.006); // 长押
  // 壁龛（向后凹 0.55）
  const T0 = -8.16, T1 = -6.44, TB = S.z0 - 0.55;
  b.mat(PAT.plaster, '#dcc39a', { line: 0.6 }); b.bb(T0, 0.95, TB - 0.05, T1, 3.1, TB); b.bb(T0 - 0.03, 0.95, TB, T0 + 0.02, 3.1, S.z0); b.bb(T1 - 0.02, 0.95, TB, T1 + 0.03, 3.1, S.z0);
  b.mat(PAT.plaster, inner, { line: 0.6 }); b.bb(T0, 2.92, S.z0 - 0.02, T1, S.top, S.z0 + 0.045); wood(b, W.dark); b.bb(T0 - 0.08, 0.80, TB - 0.09, T1 + 0.08, 3.18, TB - 0.05);
  b.mat(PAT.floor, '#7a4a34', { par: 0.6 }); b.bb(T0 + 0.02, 0.95, TB, T1 - 0.02, 1.07, S.z0 + 0.06, 0.008); wood(b, '#5a3527'); b.bb(T0, 0.95, S.z0 + 0.04, T1, 1.085, S.z0 + 0.09, 0.008); b.bb(T0, 2.86, S.z0 - 0.03, T1, 2.96, S.z0 + 0.07, 0.008);
  wood(b, '#8e6444'); b.tube(spline([[T0 + 0.02, 0.95, S.z0 + 0.05], [T0 + 0.05, 1.6, S.z0 + 0.06], [T0 - 0.01, 2.4, S.z0 + 0.05], [T0 + 0.02, S.top, S.z0 + 0.05]], 16), 0.062, 10, { wave: (t, a) => 1 + 0.12 * Math.sin(a * 2 + t * 14) });  // 床柱：带节的天然木
  // 右墙（圆窗）：局部 x 朝 -z
  b.save().T(S.x1, 0, 0).RY(Math.PI / 2);
  b.mat(PAT.plaster, inner, { line: 0.6, jit: 0.01 }); b.save().T(0, 0, -0.02); wallHole(b, 3.61, 0.95, 8.14, S.top, 5.7, 2.28, 0.62, 0.05); b.restore();
  b.mat(PAT.plaster, outer, { line: 0.6, jit: 0.01 }); b.save().T(0, 0, 0.03); wallHole(b, 3.61, 1.40, 8.14, S.top, 5.7, 2.28, 0.62, 0.045); b.restore();
  wood(b, '#6a4636'); for (let i = 0; i < 26; i++) b.bb(3.62 + i * 0.174, 0.86, 0.0, 3.62 + i * 0.174 + 0.168, 1.42, 0.075); b.bb(3.6, 1.40, 0.02, 8.16, 1.46, 0.09);
  wood(b, W.mid); b.save().T(5.7, 2.28, 0).RX(Math.PI / 2); b.hoop(0.635, 0.16, 0.05, 56); b.restore();
  b.bb(3.61, 2.70, -0.075, 5.0, 2.78, -0.03, 0.006); b.bb(6.4, 2.70, -0.075, 8.14, 2.78, -0.03, 0.006);
  // 圆窗里的细枝格
  for (const [x, h0] of [[5.42, 0.55], [5.7, 0.62], [5.98, 0.55]]) b.bb(x - 0.009, 2.28 - h0, -0.012, x + 0.009, 2.28 + h0, 0.012); for (const y of [2.05, 2.48]) b.bb(5.11, y - 0.009, -0.014, 6.29, y + 0.009, 0.014);
  b.restore();
  // 山墙三角
  b.save().T(S.x1, 0, 0).RY(Math.PI / 2); b.mat(PAT.plaster, outer, { line: 0.6, jit: 0.01 }); b.plate([[1.55, S.top + 0.16], [8.35, S.top + 0.16], [8.35, roofY(-8.35) - 0.14], [4.9, S.ry - 0.16], [1.55, roofY(-1.55) - 0.14]], 0.07);
  wood(b, W.dark); for (const z of [3.2, 4.9, 6.6]) b.bb(z - 0.05, S.top + 0.14, 0.02, z + 0.05, roofY(-z) - 0.16, 0.07); b.bb(1.6, 4.28, 0.02, 8.2, 4.38, 0.065); b.restore();

  // —— 门 ——
  const g = (ctx.glass ||= []);
  const LH = FL + S.door;                                                                          // 门楣
  wood(b, W.dark); b.bb(S.x0, LH, S.z1 - 0.065, S.x1, LH + 0.09, S.z1 + 0.065, 0.007); b.bb(S.x0, 0.90, S.z1 - 0.065, S.x1, FL + 0.012, S.z1 + 0.065); b.bb(S.x1 - 0.06, LH, -3.55, S.x1 + 0.06, LH + 0.09, S.z1, 0.007); b.bb(S.x1 - 0.06, 0.90, -3.55, S.x1 + 0.06, FL + 0.012, S.z1);
  // 栏间：细竖格配几道横格，中央嵌星
  const R0 = LH + 0.09, R1 = LH + 0.43; b.bb(S.x0, R1, S.z1 - 0.04, S.x1, R1 + 0.05, S.z1 + 0.04, 0.005);
  wood(b, '#9a6a47', { line: 0.8 }); b.save().T(0, 0, S.z1); for (const [x0, x1] of [[S.x0, S.ox0 - 0.1], [S.ox0, -8.62], [-8.58, S.ox1], [S.ox1 + 0.1, S.x1 - 0.06]]) { const n = Math.round((x1 - x0) / 0.062); for (let i = 1; i < n; i++) { const x = lerp(x0, x1, i / n); b.bb(x - 0.006, R0, -0.012, x + 0.006, R1, 0.012); } for (const y of [0.22, 0.5, 0.78]) b.bb(x0, lerp(R0, R1, y) - 0.007, -0.014, x1, lerp(R0, R1, y) + 0.007, 0.014); } b.restore();
  wood(b, W.dark); for (const x of [-8.6]) b.bb(x - 0.035, R0, S.z1 - 0.04, x + 0.035, R1, S.z1 + 0.04); b.save().T(S.x1, 0, 0).RY(Math.PI / 2); b.bb(1.75, R1, -0.04, 3.5, R1 + 0.05, 0.04, 0.005); wood(b, '#9a6a47', { line: 0.8 }); for (let i = 1; i < 28; i++) b.bb(1.75 + i * 0.0625 - 0.006, R0, -0.012, 1.75 + i * 0.0625 + 0.006, R1, 0.012); b.bb(1.75, (R0 + R1) / 2 - 0.007, -0.014, 3.5, (R0 + R1) / 2 + 0.007, 0.014); b.restore();
  // 左右各两扇玻璃格子门；敞开的四扇叠在它们身后
  const pw = 0.825, door = (x, z, o) => { b.save().T(x, FL + 0.012, z); const q = sash(b, pw, S.door - 0.012, o); if (!o || !o.paper) g.push([x + q[0], FL + 0.012 + q[1], x + q[2], FL + 0.012 + q[3], z]); b.restore(); };
  for (const x of [S.x0 + 0.01, S.x0 + pw - 0.02, S.ox1 + 0.06, S.ox1 + pw + 0.02]) door(x, S.z1 + 0.030);
  for (const x of [S.x0 + 0.06, S.x0 + pw - 0.06]) door(x, S.z1 - 0.030, { paper: true, emi: 0.42, nx: 3, ny: 6, kick: 0.24, c: W.light });
  door(S.ox1 + 0.10, S.z1 - 0.030, { c: W.mid });
  // 右侧前段：两扇和纸拉门收在外侧
  b.save().T(S.x1 + 0.10, FL + 0.012, -3.55).RY(Math.PI / 2); sash(b, 0.86, S.door - 0.012, { paper: true, emi: 0.42, nx: 3, ny: 6, kick: 0.24, c: W.light }); b.save().T(0.10, 0, 0.034); sash(b, 0.86, S.door - 0.012, { paper: true, emi: 0.42, nx: 3, ny: 6, kick: 0.24, c: W.light }); b.restore(); b.restore();

  // —— 屋面 ——
  const rf = ctx.batch('roof', { cast: false }), X0 = -11.99, X1 = S.x1 + 0.72, Lr = X1 - X0, back = 4.28 / Math.cos(ANG), frnt = 3.75 / Math.cos(ANG);
  const cutX = (i) => 1.26 + 0.27 * [0, 0, 1, 1, 0, 1, 2, 1, 1, 2, 1, 0, 1, 1, 2, 2, 1][i % 17];
  const sheath = (bb, w, len, keep) => { // 椽与望板（局部坐标同瓦）
    wood(bb, '#8a5d40'); const n = Math.round(w / 0.45); for (let i = 0; i <= n; i++) { const x = clamp((i / n) * w, 0.03, w - 0.03); bb.bb(x - 0.028, -0.125, 0.0, x + 0.028, -0.050, len + 0.04, 0.004); }
    const m = Math.round(len / 0.21); for (let j = 0; j < m; j++) { if (keep && !keep(j / m)) continue; wood(bb, r.pick(['#a87a53', '#9d6f4a', '#b38459'])); const z0 = (j / m) * len, z1 = ((j + 1) / m) * len - 0.004, h = keep && keep.hole; if (h && z1 > h[1] - h[2] && z0 < h[1] + h[2]) { const q = Math.sqrt(Math.max(0, h[2] ** 2 - Math.max(0, Math.abs((z0 + z1) / 2 - h[1]) - 0.1) ** 2)); bb.bb(0, -0.050, z0, h[0] - q, -0.030, z1); bb.bb(h[0] + q, -0.050, z0, w, -0.030, z1); } else bb.bb(0, -0.050, z0, w, -0.030, z1); }
  };
  // 后坡（局部 x 反向）
  const hx = X1 - SKY[0], hz = Math.abs(SKY[2] - S.rz) / Math.cos(ANG), HR = 0.60;
  rf.save().T(X1, S.ry, S.rz).RY(Math.PI).RX(ANG);
  tiles(rf, Lr, back, { seed: 4, keep: (x, z) => Math.hypot(x - hx, z - hz) > HR + 0.02 }); const kp = () => true; kp.hole = [hx, hz, HR]; sheath(rf, Lr, back, kp);
  // 圆形天窗：木圈、铜檐、辐条与玻璃
  rf.save().T(hx, 0, hz); wood(rf, W.mid); rf.hoop(HR + 0.01, 0.26, 0.07, 48); rf.mat(PAT.metal, '#a9764c', { par: 0.4 }); rf.save().T(0, 0.12, 0); rf.hoop(HR + 0.03, 0.035, 0.12, 48); rf.restore();
  wood(rf, W.mid); for (let i = 0; i < 4; i++) { rf.save().T(0, 0.08, 0).RY((i * Math.PI) / 4); rf.bb(-HR, -0.012, -0.011, HR, 0.012, 0.011); rf.restore(); } rf.save().T(0, 0.08, 0); rf.hoop(0.26, 0.026, 0.022, 32); rf.restore(); rf.restore(); rf.restore();
  // 前坡：只在右端留一条，切口参差露出望板与椽
  rf.save().T(X1, S.ry, S.rz); rf.save().T(-2.7, 0, 0).RX(ANG); const keepF = (x, z, i, j) => 2.7 - x < cutX(j); tiles(rf, 2.7, frnt, { seed: 9, keep: keepF });
  rf.save().T(0.98, 0, 0); { const wd = 1.72; wood(rf, '#8a5d40'); for (let i = 0; i <= 4; i++) { const x = clamp((i / 4) * wd, 0.03, wd - 0.03); rf.bb(x - 0.028, -0.125, 0, x + 0.028, -0.05, frnt + 0.04, 0.004); } const m = 20; for (let j = 0; j < m; j++) { wood(rf, r.pick(['#a87a53', '#9d6f4a', '#b38459'])); const e = 0.10 + 0.22 * [1, 0.4, 0.8, 0, 0.6, 1, 0.2, 0.7, 0.3, 0.9][j % 10]; rf.bb(e, -0.050, (j / m) * frnt, wd, -0.030, ((j + 1) / m) * frnt - 0.004); } } rf.restore(); rf.restore(); rf.restore();
  // 掀去部分剩下的几根椽
  wood(rf, '#8a5d40'); for (const x of [-11.93, -10.25, -6.95]) { rf.save().T(x, S.ry - 0.09, S.rz).RX(ANG); rf.bb(-0.032, -0.06, 0, 0.032, 0.03, frnt - 0.1, 0.005); rf.restore(); }
  // 屋脊、鬼瓦、博风板
  rf.save().T(X0, S.ry - 0.01, S.rz); ridge(rf, Lr, { s: 1.25 }); rf.restore(); rf.save().T(X1 + 0.03, S.ry + 0.02, S.rz); oni(rf, 1.35); rf.restore();
  wood(rf, W.dark); for (const s of [1, -1]) { rf.save().T(X1 + 0.02, S.ry - 0.03, S.rz); if (s < 0) rf.RY(Math.PI); rf.RX(ANG); rf.bb(-0.025, -0.20, -0.02, 0.025, -0.01, s < 0 ? back + 0.02 : frnt + 0.02, 0.006); rf.restore(); }
  wood(rf, W.mid); rf.save().T(X1 + 0.05, S.ry - 0.24, S.rz).RY(Math.PI / 2); rf.plate(star(0.13, 0.055, 6), 0.03); rf.restore();
  // 左缘剖面的瓦口与断木
  wood(rf, '#c99a68'); rf.save().T(X0, S.ry, S.rz).RY(Math.PI).RX(ANG); rf.bb(-0.012, -0.125, 0, 0.012, -0.05, back); rf.restore();
  // 屋檐收口
  wood(rf, W.dark); rf.bb(X0, roofY(-9.18) - 0.13, -9.20, X1, roofY(-9.18) - 0.03, -9.15);

  // —— 庇（檐廊的小屋檐）：右前转角带瓦，中段空开 ——
  const hs = 0.235, HA = Math.atan(hs), hy = 3.40, slope = (x0, x1, len, o) => { tiles(rf, x1 - x0, len, o); };
  // 前面右段（至转角）
  rf.save().T(-6.75, hy, S.z1 + 0.04).RX(HA); const fl = 1.98; tiles(rf, 3.33, fl, { seed: 12, keep: (x, z, i, j) => x > 0.27 * [0, 1, 0, 1, 1, 0, 1, 0][j % 8] && x < 3.33 - Math.max(0, 1.98 - z) * 0.985 + 0.10 });
  wood(rf, '#8a5d40'); for (let i = 0; i <= 7; i++) { const x = 0.03 + i * 0.43, z0 = Math.max(0, x - 1.35); rf.bb(x - 0.024, -0.115, z0, x + 0.024, -0.045, fl + 0.05, 0.004); } for (let j = 0; j < 9; j++) { wood(rf, r.pick(['#a87a53', '#9d6f4a'])); const z = (j / 9) * fl; rf.bb(0.02, -0.045, z, Math.min(3.33, 1.35 + z + 0.2), -0.028, z + fl / 9 - 0.004); } rf.restore();
  // 右侧
  rf.save().T(S.x1 + 0.04, hy, S.z0 - 0.55).RY(Math.PI / 2).T(-7.45, 0, 0).RX(HA); tiles(rf, 7.45 + 1.42, fl, { seed: 14, keep: (x) => true, cw: 0.27 });
  rf.restore();
  // 前面左端一小段
  rf.save().T(S.x0 - 0.08, hy, S.z1 + 0.04).RX(HA); tiles(rf, 1.35, fl, { seed: 15, keep: (x, z, i, j) => x < 1.35 - 0.27 * [0, 1, 1, 2, 1, 0, 1, 2][j % 8] }); wood(rf, '#8a5d40'); for (let i = 0; i < 4; i++) rf.bb(0.03 + i * 0.43 - 0.024, -0.115, 0, 0.03 + i * 0.43 + 0.024, -0.045, fl + 0.05, 0.004); for (let j = 0; j < 9; j++) { wood(rf, r.pick(['#a87a53', '#9d6f4a'])); const z = (j / 9) * fl; rf.bb(0, -0.045, z, 1.30 - 0.2 * (j % 3), -0.028, z + fl / 9 - 0.004); } rf.restore();
  // 檐廊外柱与檐桁
  wood(b, W.dark); const ey = 2.98; for (const [x, z] of [[-11.88, -0.52], [S.ox0 - 0.02, -0.52], [S.ox1 - 0.02, -0.52], [S.vx - 0.10, -0.52], [S.vx - 0.10, -3.4], [S.vx - 0.10, -5.95], [S.vx - 0.10, -8.15]]) post(x, z, 0.92, ey, 0.105);
  b.bb(-11.97, ey - 0.02, -0.58, S.ox0 + 0.35, ey + 0.09, -0.46, 0.008); b.bb(S.ox1 - 0.30, ey - 0.02, -0.58, S.vx + 0.10, ey + 0.09, -0.46, 0.008); b.bb(S.vx - 0.16, ey - 0.02, -8.7, S.vx - 0.04, ey + 0.09, -0.40, 0.008);
  b.bb(S.ox0 + 0.35, ey + 0.012, -0.55, S.ox1 - 0.30, ey + 0.058, -0.49, 0.006);

  // 投影代理：只让后坡靠檐口一段遮光，前半间才有斑驳的日影
  const p = ctx.batch('shadowProxy', { castOnly: true }); p.bb(-12, 3.5, -9.2, S.x1 + 0.6, 3.62, -7.05); p.bb(S.x1 - 0.1, 3.5, -9.2, S.x1 + 0.72, 3.62, -1.6);
  buildGlass(ctx, g);
}

// 玻璃：淡淡的天光、斜向高光带，靠近时映出庭院与花束（平面倒影）
function buildGlass(ctx, rects) {
  const pos = [], uv = [], idx = [];
  for (const [x0, y0, x1, y1, z] of rects) { const b = pos.length / 3; pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z); uv.push(x0, y0, x1, y0, x1, y1, x0, y1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx);
  const f = { bit: 2, scale: 0.75, cam: new THREE.PerspectiveCamera(), uTex: { value: null }, uMat: { value: new THREE.Matrix4() }, uOn: { value: 0 } };
  const pz = S.z1 + 0.030;
  f.active = (cam) => { const p = cam.position, d = Math.hypot(p.x + 6, p.z + 1.2, p.y - 2); f.uOn.value = p.z > pz + 0.05 && d < 13 ? 1 : 0; return f.uOn.value > 0; };
  const M = new THREE.Matrix4().makeScale(1, 1, -1).setPosition(0, 0, 2 * pz);
  f.setup = (cam) => { f.cam.projectionMatrix.copy(cam.projectionMatrix); f.cam.matrixAutoUpdate = false; f.cam.matrixWorldAutoUpdate = false; f.cam.matrixWorld.multiplyMatrices(M, cam.matrixWorld); f.cam.matrixWorldInverse.copy(f.cam.matrixWorld).invert(); f.cam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); };
  f.clip = () => {};
  ctx.pipe.reflectors.push(f);
  const m = shader({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { tR: f.uTex, uRM: f.uMat, uOn: f.uOn },
    vertexShader: `out vec3 vP; out vec2 vU; void main(){ vP = position; vU = uv; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.0); }`,
    fragmentShader: `${ENV}${COMMON} in vec3 vP; in vec2 vU; layout(location=0) out vec4 oC; layout(location=1) out vec4 oG; uniform sampler2D tR; uniform mat4 uRM; uniform float uOn;
      void main(){
        vec3 V = normalize(uEye - vP); float fr = pow(1.0 - abs(V.z), 3.0), j = texture(uBrush, vP.xy*0.7).g - 0.5, cl = cloudSun(vP + vec3(0,0,1.5));
        float s = fract((vU.x*0.85 + vU.y*0.62)*1.25 + j*0.05 + 0.15), band = smoothstep(0.50,0.52,s)*smoothstep(0.63,0.61,s) + 0.6*smoothstep(0.68,0.69,s)*smoothstep(0.72,0.71,s);
        vec3 c = vec3(0.80,0.92,0.97); float a = 0.055 + 0.16*fr + band*0.10;
        if (uOn > 0.5) { vec4 q = uRM*vec4(vP, 1.0); vec2 uv = q.xy/q.w + vec2(j*0.004, 0.0); vec3 r = textureLod(tR, uv, 0.0).rgb; float l = dot(r, vec3(0.3,0.6,0.1)); c = mix(c, r*1.05 + 0.04, 0.88); a = 0.26 + 0.34*fr + 0.12*smoothstep(0.45, 0.75, l) + band*0.08; c = mix(c, vec3(1.0), band*0.25); }
        oC = vec4(c*mix(0.86, 1.0, cl), a); oG = vec4(0.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 60; mesh.userData = { depth: false, reflect: 1 }; ctx.scene.add(mesh); ctx.refs.glass = mesh;
}
