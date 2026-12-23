// 版图：一颗晶粒的平面。封装贴图、版画、夜城、机房都从这一份数据里长出来。
// 单位毫米。晶粒局部坐标 (u, v)：u 自接缝向外 0–25.5，v 沿接缝 −16.25–16.25。
// 右晶粒 x = +GAP/2 + u, z = v；左晶粒是同一颗转 180°：x = −GAP/2 − u, z = −v。

export const DIE = { W: 25.5, H: 32.5, GAP: 0.5 };
export const T = { BASE: 0, GPC: 1, SM: 2, TENSOR: 3, REG: 4, CORE: 5, L1: 6, L2: 7, XBAR: 8, HBM: 9, NVL: 10, HBI: 11, MISC: 12 };

const rnd = (() => { let s = 1337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

export const GPC_U = [[1.75, 12.45], [13.15, 23.85]];
export const GPC_V = [[-14.35, -2.55], [2.55, 14.35]];
// SM 之间留一条街（约 0.4 mm），走线从街上过
export const SM = { pu: 10.7 / 4, pv: 11.8 / 5, st: 0.40, tw: 0.50, td: 0.89, tv: 0.20, sub: (10.7 / 4 - 0.40) / 4 };
export const RACK_SCALE = SM.tw / 600; // 机柜 600 mm 宽 ↔ 塔楼 0.50 mm 宽

/** 一颗晶粒上的全部矩形 */
export function dieRects() {
  const R = [], add = (u, v, w, h, t, z, ex = {}) => R.push({ u, v, w, h, t, z, r: rnd(), ...ex });
  add(0, -16.25, DIE.W, DIE.H, T.BASE, 0);
  // 接缝侧：NV-HBI，密排的梳齿
  for (let i = 0; i < 56; i++) add(0.22, -15.9 + i * (31.8 / 56), 1.05, 31.8 / 56 * 0.62, T.HBI, 0.16 + 0.10 * (i % 2));
  // 外侧：NVLink 与 PCIe
  for (let i = 0; i < 9; i++) { const v = -15.6 + i * 3.47; for (let k = 0; k < 5; k++) add(24.18, v + k * 0.62, 1.05, 0.46, T.NVL, 0.22 + 0.2 * ((k * 7 + i) % 3 === 0)); }
  // 上下沿：HBM PHY，每边两组，每组 16 通道
  for (const s of [-1, 1]) for (const c of [6.9, 18.6]) for (let k = 0; k < 16; k++) add(c - 5.2 + k * 0.65, s > 0 ? 14.72 : -16.0, 0.46, 1.28, T.HBM, 0.24);
  // 中央：L2 与交叉开关
  for (const s of [0, 1]) for (let i = 0; i < 14; i++) for (let k = 0; k < 2; k++) {
    const u = 1.75 + i * 1.584 + (i > 6 ? 0.0 : 0); add(u, s ? 0.56 + k * 0.78 : -2.12 + k * 0.78, 1.42, 0.66, T.L2, 0.26 + 0.1 * rnd());
  }
  for (let i = 0; i < 44; i++) add(1.75 + i * 0.503, -0.42, 0.34, 0.84, T.XBAR, 0.12 + 0.14 * (i % 3 === 0));
  // GPC → SM → 四个子核（张量核心 / 寄存器 / 运算阵列）+ L1
  GPC_U.forEach((gu, gi) => GPC_V.forEach((gv, gj) => {
    const g = gi * 2 + gj; add(gu[0] - 0.12, gv[0] - 0.06, 10.94, 11.92, T.GPC, 0.02, { g });
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
      const sm = g * 20 + r * 4 + c, su = gu[0] + c * SM.pu, sv = gv[0] + r * SM.pv, flip = gj === 0;
      add(su + SM.st - 0.05, sv + 0.10, SM.pu - SM.st + 0.05, SM.pv - 0.26, T.SM, 0.05, { g, sm });
      for (let k = 0; k < 4; k++) {
        const tu = su + SM.st + k * SM.sub + (SM.sub - SM.tw) / 2, tv = flip ? sv + SM.pv - SM.tv - SM.td : sv + SM.tv, id = sm * 4 + k;
        const parts = [[0, 0.38, T.TENSOR, 1.86], [0.40, 0.14, T.REG, 0.62], [0.56, 0.33, T.CORE, 1.18]];
        for (const [o, d, t, z] of parts) { const oo = flip ? SM.td - o - d : o; add(tu, tv + oo, SM.tw, d, t, z * (t === T.TENSOR ? 1 : 0.86 + 0.28 * rnd()), { g, sm, id }); }
      }
      const lv = flip ? sv + 0.18 : sv + SM.tv + SM.td + 0.16, lw = (SM.pu - SM.st - 0.06) / 6;
      for (let k = 0; k < 6; k++) add(su + SM.st + 0.03 + k * lw, lv, lw - 0.05, 0.46, T.L1, 0.12 + 0.06 * (k % 2), { g, sm });
      add(su + SM.st + 0.03, flip ? lv + 0.54 : lv + 0.54, SM.pu - SM.st - 0.10, 0.12, T.MISC, 0.05, { g, sm });
    }
  }));
  return R;
}

/** 640 个子核塔楼的中心（世界坐标，左右两颗晶粒），机房里就是 640 台机柜 */
export function towerSites() {
  const out = [];
  for (const side of [1, -1]) GPC_U.forEach((gu, gi) => GPC_V.forEach((gv, gj) => {
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) {
      const flip = gj === 0, su = gu[0] + c * SM.pu, sv = gv[0] + r * SM.pv;
      const u = su + SM.st + k * SM.sub + SM.sub / 2, v = (flip ? sv + SM.pv - SM.tv - SM.td : sv + SM.tv) + SM.td / 2;
      out.push({ side, g: gi * 2 + gj + (side > 0 ? 0 : 4), r, c, k, sm: (side > 0 ? 0 : 80) + (gi * 2 + gj) * 20 + r * 4 + c, x: side * (DIE.GAP / 2 + u), z: side * v, face: (flip ? -1 : 1) * side });
    }
  }));
  return out;
}

/** 160 个 SM 的中心 */
export function smSites() {
  const out = [];
  for (const side of [1, -1]) GPC_U.forEach((gu, gi) => GPC_V.forEach((gv, gj) => {
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) out.push({ side, gi, gj, r, c, sm: (side > 0 ? 0 : 80) + (gi * 2 + gj) * 20 + r * 4 + c, u: gu[0] + (c + .5) * SM.pu, v: gv[0] + (r + .5) * SM.pv, x: side * (DIE.GAP / 2 + gu[0] + (c + .5) * SM.pu), z: side * (gv[0] + (r + .5) * SM.pv) });
  }));
  return out;
}

export const toWorld = (side, u, v) => [side * (DIE.GAP / 2 + u), side * v];

// HBM 堆栈：上下各四组
export const HBM = { w: 11.0, d: 10.4, cu: [6.9, 18.6], cz: 16.25 + 0.75 + 5.2 };
export const hbmSites = () => { const o = []; for (const zs of [-1, 1]) for (const xs of [-1, 1]) for (const cu of HBM.cu) o.push({ x: xs * (DIE.GAP / 2 + cu), z: zs * HBM.cz }); return o; };

/** 数据走的路：HBM → 街 → 中央缓存（可跨过接缝）→ 街 → SM；返回时走另一侧车道 */
export function routes(out = false) {
  const L = [], S = smSites(), ave = (side, gi, c) => side * (DIE.GAP / 2 + GPC_U[gi][0] + c * SM.pu + SM.st / 2); let s = out ? 77 : 41; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) rn();
  for (const m of S) for (let j = 0; j < 2; j++) {
    const cross = rn() < .30, ss = cross ? -m.side : m.side, gi = rn() < .7 ? m.gi : 1 - m.gi, c = Math.floor(rn() * 4), zs = rn() < .72 ? Math.sign(m.z) : -Math.sign(m.z); const o = out ? .115 : -.115;
    const xs = ave(ss, gi, c) + o - .045 * j, xt = ave(m.side, m.gi, m.c) + o * .42 + .03 * j, zl = (out ? -1 : 1) * (.22 + Math.floor(rn() * 6) * .30), z0 = zs * (HBM.cz + (rn() - .5) * 5), zt = m.z + (out ? .16 : -.16) * m.side, xe = m.x + m.side * (SM.st / 2 - .2);
    const P = [[xs, z0], [xs, zl], [xt, zl], [xt, zt], [xe, zt]]; // 直角路口切 45°
    const Q = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], e = P[i + 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lb = Math.hypot(e[0] - b[0], e[1] - b[1]), k = Math.min(.34, la * .45, lb * .45); if (k < .01) { Q.push(b); continue; } Q.push([b[0] + (a[0] - b[0]) / la * k, b[1] + (a[1] - b[1]) / la * k], [b[0] + (e[0] - b[0]) / lb * k, b[1] + (e[1] - b[1]) / lb * k]); } Q.push(P[4]);
    let len = 0; for (let i = 1; i < Q.length; i++) len += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (out) Q.reverse(); L.push({ pts: Q, sm: m.sm, side: m.side, ss, len, id: rn(), j });
  }
  return L;
}
