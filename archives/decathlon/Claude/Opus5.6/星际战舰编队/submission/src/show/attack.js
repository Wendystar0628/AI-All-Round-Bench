// 陨石群与一轮攻击：岩块分裂、碎屑、四种武器的弹道，全部为 t 的封闭形式
import { hash, rng, lerp, smooth, smoother, clamp, add, sub, mul, mad, norm, len, dist, cross, rotAxis, rotMul, rotLook, rotVec, IDENT, mix3 } from '../math.js';
import { T, S_T, EV, flow, boost } from './timeline.js';
import { cameraAt } from './camera.js';
import { TARGETS, PLAIN, seedsOf } from '../models/rocks.js';
import { SHIPS, shipPose, flagPose, local, TURRETS, GUARD_GUNS, GUARD, VAN } from './fleet.js';
import { VAN_CELLS } from '../models/escorts.js';
import { CANNON_Y, MUZZLE_Z } from '../models/flagship.js';
export const ZC = 1980 + flow(57); // 陨石群在世界流场中的纵向位置：57 秒时位于旗舰前方 1980
// 目标：m 模型；o 相对群心；hit 起裂；split 分离；dir 受击方向；pow 力度
export const TG = [
  { id: 'A', m: 'tA', o: [-36, 34, 120], hit: EV.beam0 + 0.12, split: EV.split, pow: 1.25, hp: [10, -6, -92], q: 0.3, col: [1, .45, .12], dr: [-40, -20] },
  { id: 'C', m: 'tC', o: [330, 110, -480], hit: EV.pulse0 + 1.05, split: 61.55, pow: 1.0, hp: [-40, 0, -54], q: 1.9, col: [.3, .8, 1], dr: [14, -64] },
  { id: 'B', m: 'tB', o: [-400, 176, 40], hit: 65.2, split: EV.misHit, pow: 1.35, hp: [40, 10, -74], q: 4.1, col: [1, .5, .16], dr: [-14, 6] },
  { id: 'D0', m: 'tD', o: [318, -66, -960], hit: 61.8, split: 62.45, pow: .8, hp: [0, 0, -28], q: .7, col: [1, .7, .3], dr: [18, -52] },
  { id: 'D1', m: 'tD', o: [392, 40, -900], hit: 62.4, split: 62.95, pow: .8, hp: [0, 0, -28], q: 2.2, col: [1, .7, .3], dr: [18, -52] },
  { id: 'D2', m: 'tD', o: [346, 112, -820], hit: 63.0, split: 63.5, pow: .8, hp: [0, 0, -28], q: 5.2, col: [1, .7, .3], dr: [18, -52] },
  { id: 'D3', m: 'tD', o: [-330, -96, -860], hit: 62.2, split: 62.9, pow: .8, hp: [0, 0, -28], q: 3.2, col: [1, .7, .3] },
];
const TBY = Object.fromEntries(TG.map(g => [g.id, g]));
// 未受击岩块：群内其余 + 航路两侧散布
const STATIC = [
  ['r1', [470, -150, 420], 1.1], ['r1', [-560, -130, 520], 2.4], ['r2', [150, 250, 260], .4], ['r2', [-210, -190, 200], 3.3], ['r2', [560, 210, 60], 5.1], ['r2', [-640, 60, -120], 4.0], ['r1', [60, -260, 760], .2], ['r2', [-120, 330, 620], 2.9],
];
{ const r = rng(77); for (let i = 0; i < 46; i++) { const a = r() * 6.283, q = 150 + 640 * Math.sqrt(r()), m = ['r3', 'r3', 'r4', 'r4', 'r4', 'r5'][Math.floor(r() * 6)]; STATIC.push([m, [Math.cos(a) * q, Math.sin(a) * q * .52 + 30, -420 + r() * 1300], r() * 6.28]); } }
// 稀疏的航路漂浮岩：周期循环，只取远离舰船航道的位置
const LANE = []; { const r = rng(131); let guard = 0; while (LANE.length < 190 && guard++ < 4000) { const x = (r() * 2 - 1) * 1300, y = (r() * 2 - 1) * 560, z = r(); let ok = Math.abs(x) > 330 || Math.abs(y) > 250; for (const s of SHIPS) if (Math.abs(s.p[0] - x) < 125 && Math.abs(s.p[1] - y) < 80) { ok = false; break; } if (ok) LANE.push({ x, y, z, m: ['r4', 'r5', 'r5', 'r6', 'r6', 'r6', 's4', 's3'][Math.floor(r() * 8)], s: r() }); } }
const LANE_P = S_T / 3;
const laneZ = (l, f) => { let z = l.z * LANE_P - (f % LANE_P); return ((z % LANE_P) + LANE_P) % LANE_P - 1500; };
{ // 会贴着镜头掠过、挡住画面的漂浮岩改放到更远的航道
  const cams = []; for (let t = 0; t < T; t += .1) { const c = cameraAt(t); if (c.sp === 'w') cams.push([flow(t), c.pos]); }
  const near = l => cams.some(([f, p]) => { const R = { r4: 30, r5: 18, r6: 10, s4: 8, s3: 5 }[l.m]; return Math.hypot(l.x - p[0], l.y - p[1], laneZ(l, f) - p[2]) < R * 5 + 46; });
  for (const l of LANE) for (let k = 0; k < 24 && near(l); k++) { l.z = (l.z + .137) % 1; if (k % 6 === 5) l.y = -l.y; }
}
const spin = (seed, t, w) => rotMul(rotAxis(norm([hash(seed, 1) - .5, hash(seed, 2) - .5, hash(seed, 3) - .5]), hash(seed, 4) * 6.28 + t * w), IDENT);
export const clusterZ = t => ZC - flow(t); // t 可超出 [0,T)
const drag = (x, k) => (1 - Math.exp(-k * x)) / k; // 先快后慢、始终外漂
// 目标岩块的姿态（未碎时整体微旋）
export function targetPose(g, t) { const w = 0.018 * (g.m === 'tD' ? 3 : 1); return { r: rotMul(rotAxis(norm([.3, 1, .2]), g.q + (t - 57) * w), IDENT), p: [g.o[0], g.o[1], g.o[2] + clusterZ(t)] }; }
const pieceCache = {};
export function pieceState(g, i, t) {
  const R = TARGETS[g.m], key = g.id + i; let c = pieceCache[key]; if (!c) { const s = seedsOf(R)[i], h = k => hash(R.seed + 7 * i, k, g.id.charCodeAt(0) + (g.id.charCodeAt(1) || 0)); const d = norm([s[0] - g.hp[0] * .25, (s[1] - g.hp[1] * .25) * 1.5, s[2] * .55 + 12]); c = pieceCache[key] = { c: s, d, v: (22 + 26 * h(1)) * g.pow * (g.m === 'tD' ? 1.3 : 1), ax: norm([h(2) - .5, h(3) - .5, h(4) - .5]), w: (.10 + .34 * h(5)) * (g.m === 'tA' ? .55 : g.m === 'tD' ? 2.4 : 1) * (h(6) < .5 ? -1 : 1), del: h(7) * .22 }; }
  const P = targetPose(g, t), pre = smooth(g.hit + .5, g.split, t) * 2.2, u = t - g.split - c.del * (g.m === 'tD' ? .4 : 1); let off = pre, ang = 0;
  if (u > 0) { off += c.v * (1.9 * drag(u, 1.5) + .34 * u); ang = c.w * (1.2 * drag(u, 1.1) + .55 * u); }
  { const v = t - g.split; if (v > 0 && g.dr) { const k = v * v / (v + 3); P.p[0] += g.dr[0] * k; P.p[1] += g.dr[1] * k; } } // 余势缓慢偏离舰队航路
  // 绕碎块自身质心翻滚
  const rr = rotMul(P.r, rotAxis(c.ax, ang)), cen = rotVec(P.r, c.c), back = rotVec(rr, c.c), dv = rotVec(P.r, c.d); return { r: rr, p: [P.p[0] + cen[0] - back[0] + dv[0] * off, P.p[1] + cen[1] - back[1] + dv[1] * off, P.p[2] + cen[2] - back[2] + dv[2] * off] };
}
export function hitPoint(g, t) { const P = targetPose(g, t), v = rotVec(IDENT, g.hp); return [P.p[0] + v[0], P.p[1] + v[1], P.p[2] + v[2]]; }
export function heatOf(g, t) { // 裂面温度：由强到弱
  if (t < g.hit) return 0; const up = smooth(g.hit, g.split, t), u = t - g.split; return up * (u < 0 ? .75 : (1.35 * Math.exp(-u * .42) + .20 * Math.exp(-u * .15)) * 1.0); }
// —— 实体碎屑 ——
const DEB = {};
function debris(g) { if (DEB[g.id]) return DEB[g.id]; const R = TARGETS[g.m], n = { tA: 420, tB: 380, tC: 300, tD: 110 }[g.m], r = rng(R.seed * 31 + g.id.charCodeAt(1 % g.id.length)), a = []; const mr = (R.r[0] + R.r[1] + R.r[2]) / 3; for (let i = 0; i < n; i++) { const early = i < n * .3, u = r() * 2 - 1, th = r() * 6.283, q = Math.sqrt(1 - u * u), d0 = [Math.cos(th) * q, u, Math.sin(th) * q]; const f = r(); a.push({ m: ['s0', 's1', 's1', 's2', 's2', 's3', 's4'][Math.min(6, Math.floor(Math.pow(f, 1.5) * 7))], d: early ? norm([d0[0] * .8, d0[1] * .8, -Math.abs(d0[2]) - .15]) : norm([d0[0], d0[1], d0[2] * .7]), v: (34 + 150 * Math.pow(r(), 2)) * (early ? .8 : 1) * (mr / 70) ** .4, r0: early ? 4 + 14 * r() : mr * (.15 + .6 * r()), t0: early ? g.hit + r() * Math.max(.2, g.split - g.hit) : g.split + r() * .22, w: 1 + 4 * r(), s: i, early }); if (early && g.m === 'tC') { const e = a[a.length - 1], k = i / (n * .3), lag = .92; e.t0 = EV.pulse0 + lag + k * (g.split - EV.pulse0 - lag); e.o = notch((e.t0 - lag - EV.pulse0) / (EV.pulse1 - EV.pulse0 + .3), i % 2 ? 1 : -1, i); e.d = norm([e.o[0] * .02 + d0[0] * .5, e.o[1] * .02 + d0[1] * .5, -.55 - .4 * Math.abs(d0[2])]); e.m = ['s1', 's2', 's2', 's3', 's3', 's4'][Math.floor(r() * 6)]; e.r0 = 2 + 6 * r(); e.v = 26 + 60 * r(); } } return DEB[g.id] = a; }
// 护盾撑开后把来流岩块推向两侧：椭圆半径取 √(e²+E²)，像水流绕过船体，岩块不会穿过舰身
// 第二个是镜头绕到舰尾时的净空，免得大块岩石贴着镜头遮住旗舰
const OBST = [{ s: null, a: 400, b: 262, c: 720, p: [0, 20, 0] }, { s: null, a: 300, b: 215, c: 520, p: [345, 150, -960] }, ...SHIPS.map(s => ({ s, a: s.kind === 'guard' ? 104 : 134, b: s.kind === 'guard' ? 72 : 64, c: s.kind === 'guard' ? 126 : 154 }))];
function deflect(p, r, t, u, obs) {
  const g = smooth(66.4, 70.8, u); if (g <= 0) return p;
  for (const o of obs) { const dz = p[2] - o.p[2]; if (dz > o.c * 2.6 || dz < -o.c * 3.4) continue; const E = g * (dz > 0 ? 1 - smooth(o.c * .95, o.c * 2.6, dz) : 1 - smooth(o.c * 1.1, o.c * 3.4, -dz)); if (E <= 0) continue;
    const A = o.a + r, B = o.b + r; let x = (p[0] - o.p[0]) / A, y = (p[1] - o.p[1]) / B; const e2 = x * x + y * y; if (e2 > 9) continue; const e = Math.sqrt(e2) || 1e-3, k = Math.sqrt(e2 + E * E * Math.max(0, 1 - e2 / 9)) / e; p[0] = o.p[0] + x * k * A; p[1] = o.p[1] + y * k * B; }
  return p;
}
const RAD = { r1: 105, r2: 78, r3: 48, r4: 30, r5: 18, r6: 10, s0: 1, s1: 2, s2: 3, s3: 5, s4: 8 };
/* 把岩块/碎屑写入批次；t 为展开时间（可 <0 或 >T，用于前后两轮的陨石群） */
export function rocks(t, out) {
  const obs = OBST.map(o => ({ a: o.a, b: o.b, c: o.c, p: o.s ? shipPose(o.s, t).p : o.p }));
  for (const k of [-1, 0, 1]) { // 上一轮、本轮、下一轮的陨石群
    const u = t - k * T, z = clusterZ(u); if (z < -7000 || z > 14000) continue;
    for (const g of TG) { const R = TARGETS[g.m], h = heatOf(g, u), rad = u > g.hit ? 10 + (u - g.hit) * (R.r[0] * 2.3 / Math.max(.4, g.split - g.hit)) : 0; for (let i = 0; i < R.pieces; i++) { const s = pieceState(g, i, u); { const c0 = seedsOf(R)[i], w = rotVec(s.r, c0), q = [s.p[0] + w[0], s.p[1] + w[1], s.p[2] + w[2]], q1 = deflect(q.slice(), g.m === 'tD' ? 16 : 40, t, u, obs); s.p = [s.p[0] + q1[0] - q[0], s.p[1] + q1[1] - q[1], s.p[2]]; } s.a = [0, 0, .5, 0]; s.b = [1, 1, 1, h]; s.c = [g.hp[0], g.hp[1], g.hp[2], rad]; out(g.m + '_' + i, s); }
      if (u > g.hit && u < g.hit + 30) { const P = targetPose(g, u); for (const d of debris(g)) { const v = u - d.t0; if (v < 0) continue; const o = d.o || (d.early ? g.hp : [0, 0, 0]), q = d.r0 + d.v * (1.2 * drag(v, .9) + .30 * v); out(d.m, { r: rotAxis(norm([hash(d.s, 1) - .5, hash(d.s, 2) - .5, .2]), d.w * drag(v, .12) + d.s), p: deflect([P.p[0] + o[0] + d.d[0] * q, P.p[1] + o[1] + d.d[1] * q, P.p[2] + o[2] + d.d[2] * q], 4, t, u, obs), a: [0, 0, hash(d.s, 5), 0], b: [1, 1, 1, 1.0 * Math.exp(-v * .9)] }); } } }
    for (let i = 0; i < STATIC.length; i++) { const [m, o, q] = STATIC[i]; out(m, { r: spin(i + 900, u, .02 + .04 * hash(i, 9)), p: deflect([o[0], o[1], o[2] + z], RAD[m] || 20, t, u, obs), a: [0, 0, hash(i, 3), 0], b: [1, 1, 1, 0] }); }
  }
  const f = flow(t); LANE.forEach((l, i) => { const z = laneZ(l, f); if (z > 2300) return; out(l.m, { r: spin(i + 300, t, Math.PI * 2 * Math.round(2 + l.s * 12) / T), p: [l.x, l.y, z], a: [0, 0, l.s, 0], b: [1, 1, 1, 0] }); });
}
// —— 武器 ——
export const muzzle = F => local(F, [0, CANNON_Y, MUZZLE_Z - 6 - 560]);
export const chargeAt = t => smooth(EV.charge0, EV.beam0 - .15, t) * (1 - smooth(EV.beam1 - .1, EV.beam1 + 2.2, t));
export function beamState(t) { // 起势、脉动、收束
  if (t < EV.beam0 || t > EV.beam1 + .9) return null; const a = clamp((t - EV.beam0) / .16), on = smooth(EV.beam0, EV.beam0 + .22, t), off = clamp((t - EV.beam1) / .55), w = on * (1 - smooth(0, 1, off) * .82) * (1 + .25 * Math.exp(-(t - EV.beam0) * 3)); return { head: a, tail: smoother(0, 1, (t - EV.beam1 - .12) / .6), w, off };
}
// 脉冲：每座炮台三连发，相邻炮台错开半拍
export const PULSES = []; { const beat = .30; for (let s = 0; s < 2; s++) TURRETS.forEach((p, i) => { for (let v = 0; v < 4; v++) for (let k = 0; k < 3; k++) PULSES.push({ s: s ? -1 : 1, i, k, t0: EV.pulse0 + v * beat * 2.7 + (i % 2) * beat * .5 + (s ? beat * .25 : 0) + k * .075 + i * .012, h: v * 100 + i * 10 + k + s * 1000 }); }); }
export const PULSE_V = 1150;
export function turretPose(F, s, i, t) { const p = TURRETS[i], hov = Math.sin(t * 2 * Math.PI * (6 + i % 3) / T + i) * 1.3, base = local(F, [s * p[0], p[1] + hov, p[2] - 560]); const g = TBY.C, aim = smooth(EV.pulse0 - 2.6, EV.pulse0 - .5, t) * (1 - smooth(EV.pulse1 + .8, EV.pulse1 + 3, t)); const tgt = targetPose(g, Math.min(Math.max(t, 50), 66)).p; const d = norm(mix3([s * .05, .02, 1], norm(sub(tgt, base)), aim)); let rc = 0; for (const q of PULSES) if (q.i === i && (q.s === s)) { const u = t - q.t0; if (u > 0 && u < .35) rc = Math.max(rc, Math.exp(-u * 12)); } return { r: rotLook(d), p: mad(base, d, -rc * 3), d, rc }; }
// 命中点沿岩面一弧缺口依次跳动：两舷各从一端起，向同一侧推进
export function notch(p, side, h) { const n = Math.floor(clamp(p, 0, .999) * 13) + (side < 0 ? .5 : 0), a = -2.35 + 4.1 * n / 13, r = 47; return [Math.cos(a) * -r + (hash(h, 1) - .5) * 11, Math.sin(a) * r * .74 + (hash(h, 2) - .5) * 9, -46 - 6 * hash(h, 3)]; }
export function pulseImpact(q) { const g = TBY.C, v = notch((q.t0 - EV.pulse0) / (EV.pulse1 - EV.pulse0 + .3), q.s, q.h); return [g.o[0] + v[0], g.o[1] + v[1], g.o[2] + v[2]]; }
// 近防：近卫 0/2/4/10（右）与 1（左）参与
export const GUNNERS = [0, 2, 4, 10, 1, 5]; const GT = { 0: ['D1', 'D2'], 2: ['D1', 'D2'], 4: ['D0', 'D2'], 10: ['D0', 'D1'], 1: ['D3', 'D3'], 5: ['D3', 'D3'] };
export const CIWS_RATE = 14;
const stopAt = si => si === 0 ? 63.42 : EV.ciws1 - (si % 2) * .2; // 近景那艘先停火：末几道曳光继续飞远，枪座余热最后才暗下去
export function gunPose(si, P, side, j, t) { const g = GUARD_GUNS[j], pv = GUARD.pivot, l = [side * g[0], g[1] - pv[1], g[2] - pv[2]], p = local(P, l), act = GUNNERS.includes(si); let d = rotVec(P.r, [side * .06, .05, 1]); let on = 0; if (act) { const [a, b] = GT[si], sw = si === 0 ? 62.98 : EV.ciws0 + 1.75, gp = si === 0 ? .05 : .18; const f = smooth(sw - .25, sw + .25, t); const pa = targetPose(TBY[a], t).p, pb = targetPose(TBY[b], t).p; const am = smooth(EV.ciws0 - 2, EV.ciws0 - .4, t) * (1 - smooth(EV.ciws1 + .8, EV.ciws1 + 2.6, t)); d = norm(mix3(d, norm(sub(mix3(pa, pb, f), p)), am)); on = t > EV.ciws0 + (si % 3) * .16 && t < stopAt(si) && Math.abs(t - sw) > gp ? 1 : 0; } const heat = act && t > EV.ciws0 ? smooth(EV.ciws0, EV.ciws0 + .8, t) * (t < stopAt(si) ? 1 : Math.exp(-(t - stopAt(si)) * 1.5)) : 0; return { p, d, on, heat, r: rotLook(d) }; }
// 导弹：前卫 0..5，依次离舱
export const MISSILES = []; { const vans = [3, 5, 0, 7, 2]; let n = 0;
  // 镜头近旁的前卫舰：沿发射槽由前至后一枚接一枚离舱，另一舷错半拍
  for (let k = 0; k < 8; k++) MISSILES.push({ v: 1, c: VAN_CELLS[(7 - k) * 2 + k % 2], s: -1, near: 1, t0: EV.misNear + k * .19, id: n++, T: 2.3 - .035 * k });
  for (let k = 0; k < 6; k++) MISSILES.push({ v: 1, c: VAN_CELLS[(7 - k) * 2 + (k + 1) % 2], s: 1, near: 1, t0: EV.misNear + .1 + k * .25, id: n++, T: 2.35 - .04 * k });
  vans.forEach((v, a) => { for (let k = 0; k < 6; k++) { const c = VAN_CELLS[(k * 5 + a * 3) % VAN_CELLS.length], s = k % 2 ? -1 : 1; MISSILES.push({ v, c, s, t0: EV.mis0 + a * .13 + k * .22, id: n++, T: 2.4 + .25 * hash(n, 61) + (v % 2 ? 0 : .3) }); } }); }
const misCache = new Map();
export function missilePath(m) { // 起点取离舱瞬间，终点取目标当时位置
  let c = misCache.get(m.id); if (c) return c; const sh = SHIPS[16 + m.v], P = shipPose(sh, m.t0), l = [m.s * (m.c[0]), 10 - VAN.pivot[1], m.c[2] - VAN.pivot[2]], p0 = local(P, l), th = m.t0 + m.T, g = TBY.B, G = targetPose(g, th).p, h = [hash(m.id, 1) - .5, hash(m.id, 2) - .5, hash(m.id, 3)]; const p3 = [G[0] + h[0] * 90, G[1] + h[1] * 80, G[2] - 62 + h[2] * 26], up = rotVec(P.r, [m.s * .18 + h[0] * .3, .86, .42]);
  const p1 = mad(p0, up, 95 + 50 * hash(m.id, 4)), p2 = add(p3, [Math.sign(p0[0] - p3[0]) * (60 + 130 * hash(m.id, 5)) + h[0] * 200, 90 + 160 * h[1] + (m.id % 3) * 50, -430 - 120 * h[2]]); c = { p0, p1, p2, p3, th, up }; misCache.set(m.id, c); return c;
}
export function missileAt(m, t) { const c = missilePath(m), u = (t - m.t0) / m.T; if (u < 0) return null; const w = u < 0 ? 0 : Math.pow(Math.min(u, 1), 1.0) * (.30 + .70 * Math.pow(Math.min(u, 1), 1.4)), b = 1 - w, q = i => b * b * b * c.p0[i] + 3 * b * b * w * c.p1[i] + 3 * b * w * w * c.p2[i] + w * w * w * c.p3[i], dq = i => 3 * b * b * (c.p1[i] - c.p0[i]) + 6 * b * w * (c.p2[i] - c.p1[i]) + 3 * w * w * (c.p3[i] - c.p2[i]); return { p: [q(0), q(1), q(2)], d: norm([dq(0), dq(1), dq(2)]), u, th: c.th }; }
export { TBY };
