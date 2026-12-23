// 由时间 t 组装完整画面描述：相机、批次、灯光、特效
import { hash, loopNoise, lerp, smooth, smoother, clamp, add, sub, mul, mad, norm, len, dist, cross, rotYPR, rotAxis, rotMul, rotVec, rotLook, splineAt, IDENT, mix3 } from '../math.js';
import { T, EV, SHOT, boost, flow, speed, S_T } from './timeline.js';
import * as F from './fleet.js';
import * as A from './attack.js';
import { cameraAt } from './camera.js';
import { FXList } from '../render/fx.js';
import { HANGAR, BERTH_Z } from '../models/hangar.js';
import { CORR_BAY, CORR_N } from '../models/interiors.js';
const FL = new FXList(), W = 2 * Math.PI / T;
const ICE = [.10, .66, 1.0], GOLD = [1.0, .36, .07];
const B_OFF = [0, 111, 385]; // 舰桥局部 → 旗舰模型
export const SHR = { flagship: [352, 214, 716], guard: [90, 58, 126], van: [120, 50, 154] };
// —— 小艇路径（旗舰模型坐标）——
const HX = HANGAR.x;
const PATHS = [
  { t: [13, 16.5, 18.4, 20.3, 22, 23.8, 25.6, 27, 28.4, 30, 33], p: [[330, 60, -360], [240, 14, 70], [220, 0, 200], [213, -14, 300], [212, -15, 376], [213, -14, 470], [212, -13, 570], [218, -6, 680], [232, 12, 830], [240, 60, 1060], [230, 160, 1500]] }, // 领航艇：由尾口穿过机库
  { t: [20.0, 21.0, 21.9, 23.0, 24.4, 25.8, 27.2, 29, 32], p: [[HX - 37, -21, 438], [HX - 35, -20.5, 438], [HX - 20, -17, 440], [HX - 13, -10, 474], [HX - 13, -7, 548], [HX - 12, 1, 650], [HX + 4, 22, 800], [HX + 14, 60, 1050], [HX - 6, 120, 1500]], hold: 1 }, // 离泊
  { t: [17, 19.5, 21.4, 23.0, 24.4, 25.3, 26.0, 26.8], p: [[HX + 120, 90, 1250], [HX + 40, 24, 860], [HX + 15, 2, 668], [HX + 14, -10, 560], [HX + 14, -12, 488], [HX + 14, -15, 453], [HX + 23, -20, 440], [HX + 37, -21, 438]], back: 1 }, // 返航入泊
  // 开场伴飞三艇：越过镜头，沿旗舰侧舷掠过机库口与装甲，再从主炮前方横过
  { t: [80.0, 81.6, 82.6, 84, 85.6, 87.2, 88.8, 90.4, 91.8, 93, 95, 98], p: [[640, 80, -440], [582, 58, -202], [548, 40, -7], [461, 24, 229], [363, 16, 436], [320, -2, 612], [290, -4, 766], [255, -8, 937], [190, 10, 1100], [70, 60, 1240], [-160, 140, 1460], [-420, 260, 1860]] },
  { t: [81.2, 82.8, 83.8, 85.2, 86.8, 88.4, 90.0, 91.6, 93.1, 94.6, 96.2, 98.5], p: [[656, 60, -440], [602, 38, -202], [574, 20, -7], [493, 4, 229], [372, -4, 436], [316, -22, 612], [278, -24, 766], [246, -28, 937], [150, -72, 1060], [10, -62, 1180], [-150, -20, 1320], [-300, 60, 1510]] },
  { t: [82.3, 83.9, 84.9, 86.3, 87.9, 89.5, 91.1, 92.7, 94.2, 95.6, 97, 99], p: [[678, 134, -440], [620, 112, -202], [586, 94, -7], [499, 78, 229], [384, 82, 436], [332, 64, 612], [292, 62, 766], [252, 58, 937], [168, 74, 1080], [60, 108, 1200], [-60, 150, 1340], [-200, 260, 1560]] },
  { t: [66, 69, 72, 75, 78, 81, 84, 88], p: [[-330, 120, 300], [-300, 130, 520], [-200, 168, 650], [-60, 200, 680], [84, 212, 570], [180, 176, 330], [240, 120, 60], [HX, 6, -60]] },
  { t: [53, 56, 59, 62, 65], p: [[-240, 104, -200], [-238, 102, 120], [-252, 100, 420], [-300, 110, 700], [-380, 160, 1000]] },
];
const PARK = []; BERTH_Z.forEach((z, i) => { for (const s of [-1, 1]) for (const l of [0, 1]) if (hash(i, s + 2, l, 8) < .80 && !(s < 0 && l === 0 && i === 4) && !(s > 0 && l === 0 && i === 4)) PARK.push([HX + s * 38, l ? 9 : -21, z]); });
function shuttleOn(P, u) { for (const q of [u, u + T, u - T]) { const a = P.t[0], b = P.t[P.t.length - 1]; if (q >= a && q <= b) return splineAt(P.t, P.p, q); } if (P.hold && u < P.t[0]) return P.p[0].slice(); if (P.back && u > P.t[P.t.length - 1]) return P.p[P.p.length - 1].slice(); return null; }
export function sceneAt(tr) {
  const t = ((tr % T) + T) % T, cam = cameraAt(t), id = cam.id, FP = F.flagPose(t), b = boost(t), fx = FL.clear(), lights = [], batches = {}, S = { t, loop: T, id, fx, lights, skyOn: 1, sunOn: 1, exp: 1, aoR: 9, aoK: 1.15 };
  const put = (model, it) => { (batches[model] || (batches[model] = { model, items: [] })).items.push(it); return batches[model]; };
  const f2w = p => F.local(FP, [p[0], p[1], p[2] - 560]);
  if (cam.sp === 'f') { cam.pos = f2w(cam.pos); cam.target = f2w(cam.target); } else if (cam.sp === 'b') { cam.pos = f2w(add(cam.pos, B_OFF)); cam.target = f2w(add(cam.target, B_OFF)); }
  if (cam.sp === 'c') coreScene(S, put, t); else if (cam.sp === 'k') corrScene(S, put, t); else space(S, put, t, tr, cam, FP, b, f2w);
  S.cam = cam; S.batches = Object.values(batches);
  if (S.lights.length > 40) { const c = cam.pos; S.lights.sort((p, q) => rank(q, c) - rank(p, c)); S.lights.length = 40; }
  return S;
}
const rank = (l, c) => (l.c[0] + l.c[1] + l.c[2]) / (Math.min(dist(l.a, c), l.b ? dist(l.b, c) : 1e9) ** 2 + 2e4) + (l.pri || 0);

function space(S, put, t, tr, cam, FP, b, f2w) {
  const { fx, lights, id } = S, inH = id === 'hangar', inB = id === 'bridge', ck = A.chargeAt(t), attack = t > 50 && t < 76, cp = cam.pos;
  const hz = inH ? clamp((cam.target[2] + 560 - 300) / 200) * 0 : 0;
  S.haze = 1 / 21000; S.env = 1; S.amb = 1; S.ambCol = [.034, .056, .076]; S.under = inB ? 0 : inH ? .06 : .23; S.emis = 3.6; S.volGain = 1.15; S.bloom = .15; S.vig = .30; S.exp = 1.10; S.shadowSplits = inB ? [180, 700, 3000] : inH ? [220, 900, 3200] : id === 'fleet' ? [420, 1500, 4600] : [300, 1300, 4200];
  cam.near = inB || inH ? .8 : 2; cam.far = 20000;
  // 旗舰
  const shF = F.shieldAt(t, 0), waveZ = o => lerp(1.15, -1.25, smooth(.25, .92, o)), shOn = shF.str > 0.01 ? 1 : 0, thr = .85 + 1.5 * b + .06 * Math.sin(t * W * 60);
  const shc = (s, rz, piv) => ({ w: piv + waveZ(s.open) * rz, c: [s.str * (1 - s.thin) * .035 * smooth(.3, 1, s.open), s.open < 1 && s.str > 0 ? 1.15 * smooth(.22, .34, s.open) * (1 - smooth(.88, 1, s.open)) : 0, 1 / (rz * .10), 0] });
  { const w = shc(shF, SHR.flagship[2], 560), it = { r: FP.r, p: FP.p, a: [thr, ck, .5, w.w], b: [1, 1, thr, 0], c: w.c }; const B = put('flagship', it); B.shCol = shOn ? [.5, 2.2, 3.0] : null; if (inB) B.clipZ = 534; }
  const host = { model: 'flagship', r: FP.r, p: FP.p };
  // 旗舰尾焰
  F.NOZZLES.forEach(([x, y, z, r], i) => { for (const s of [-1, 1]) { const p = F.local(FP, [s * x, y, z + r * .55 - 560]), d = rotVec(FP.r, [0, 0, -1]), fl = 1 + .05 * Math.sin(t * W * (90 + i * 7) + i); fx.plume(p, d, r * .92, r * (7.2 + 9.5 * b) * fl, .95 + .75 * b, b, hash(i, s + 3), 1); } });
  { const I0 = 30000 * (.8 + 1.6 * b); lights.push({ a: F.local(FP, [0, 0, -575]), b: F.local(FP, [0, 0, -700 - 260 * b]), R: 620, s: 1500, c: mul([1, .47, .15], I0), pri: 1 }); for (const s of [-1, 1]) lights.push({ a: F.local(FP, [s * 122, -4, -530]), b: F.local(FP, [s * 122, -4, -640]), R: 300, s: 500, c: mul([1, .47, .15], 5200 * (.8 + 1.6 * b)) }); }
  // 护盾
  if (shF.str > .01 && !inH && !inB) fx.shield(FP.r, F.local(FP, [0, 20, 0]), SHR.flagship, .37, shF.open, shF.str, shF.thin, .62);
  // 护卫
  const near = [];
  F.SHIPS.forEach((s, k) => {
    const P = F.shipPose(s, t), sh = F.shieldAt(t, s.p[2]), bb = F.boostAt(t, s.p[2]), th = .85 + 1.5 * bb, R = SHR[s.kind], w = shc(sh, R[2], s.kind === 'guard' ? 88 : 110); const B = put(s.kind, { r: P.r, p: P.p, a: [th, -1, s.seed, w.w], b: [1, 1, th, 0], c: w.c }); B.shCol = shOn ? [.5, 2.2, 3.0] : null; B.tint = .5;
    const d = dist(P.p, cp); near.push([d, P, s, bb]);
    F.nozzlesOf(s.kind).forEach(([x, y, z, r], i) => { const pv = s.kind === 'guard' ? 88 : 110; for (const q of x ? [-1, 1] : [1]) fx.plume(F.local(P, [q * x, y, z + r * .5 - pv]), rotVec(P.r, [0, 0, -1]), r * .95, r * ((s.kind === 'guard' ? 7.5 : 10) + 10 * bb) * (1 + .06 * Math.sin(t * W * (100 + k) + k + i)), .95 + .8 * bb, bb, hash(k, i, q + 2), 1); });
    if (sh.str > .01 && !inB && !inH) fx.shield(P.r, F.local(P, [0, s.kind === 'guard' ? 2 : 1, 0]), R, s.seed, sh.open, sh.str, sh.thin, .55);
    if (s.kind === 'guard') F.GUARD_GUNS.forEach((g, j) => { for (const q of [-1, 1]) { if (d > 1500 && !A.GUNNERS.includes(s.i)) continue; const G = A.gunPose(s.i, P, q, j, t); const fr = G.on && s.p[2] > -2000; put('ciws', { r: G.r, p: G.p, a: [0, -1, .5, 0], b: [fr ? 1.5 + .5 * Math.sin(t * 90 + j) : .55 + 1.5 * G.heat, 1, 1, 0] }); if (!fr && G.heat > .05 && d < 260) lights.push({ a: mad(G.p, G.d, 16), R: 50, s: 26, c: mul([1, .48, .16], 170 * G.heat) }); } });
  });
  near.sort((a, b) => a[0] - b[0]); near.slice(0, 7).forEach(([d, P, s, bb]) => lights.push({ a: F.local(P, [0, 0, s.kind === 'guard' ? -92 : -114]), b: F.local(P, [0, 0, -170 - 70 * bb]), R: 190, s: 160, c: mul([1, .46, .14], 1500 * (.8 + 1.8 * bb)) }));
  // 炮台
  const tb = put; for (const s of [1, -1]) F.TURRETS.forEach((p, i) => { const Q = A.turretPose(FP, s, i, t); const ch = smooth(EV.pulse0 - 1.6, EV.pulse0, t) * (1 - smooth(EV.pulse1, EV.pulse1 + 1.6, t)); const B = put('pturret', { r: Q.r, p: Q.p, a: [0, -1, .5, 0], b: [1, .55 + ch * 1.0 + Q.rc * 2.2, 1, 0] }); B.host = host; if (Q.rc > .06) lights.push({ a: mad(Q.p, Q.d, 44), R: 190, s: 60, c: mul(ICE, 3200 * Q.rc) }); });
  // 小艇
  const shu = (p, r, th) => { put('shuttle', { r, p, a: [th, -1, .5, 0], b: [1, 1, .4 + th, 0] }); if (th > .05) for (const q of [-1, 1]) fx.plume(F.local({ r, p }, [q * 4.5, -.5, -13]), rotVec(r, [0, 0, -1]), 2.1, 13 + 16 * th, th, .2, .3 + q * .1, 1); };
  if (inH || id === 'fleet') for (const p of PARK) shu(f2w(p), FP.r, 0);
  PATHS.forEach((P, i) => { const p = shuttleOn(P, t); if (!p) return; const q = shuttleOn(P, t + .12) || p, q0 = shuttleOn(P, t - .12) || p; let d = sub(q, q0), sp = len(d) / .24; const moving = clamp(sp / 26); d = norm(mix3([0, 0, P.back ? -1 : 1], norm(d), P.back || P.hold ? smooth(.10, .9, clamp(Math.abs(q[2] - q0[2]) / 7.5)) : 1)); const q2 = shuttleOn(P, t + .5) || q; const bank = clamp((sub(q2, p)[0] - d[0] * len(sub(q2, p))) * -.05, -.5, .5); const r = rotMul(FP.r, rotLook(d, bank)); shu(f2w(p), r, .15 + .85 * moving); if (dist(f2w(p), cp) < 400) lights.push({ a: f2w(mad(p, d, -40)), R: 80, s: 60, c: mul(GOLD, 120 * moving) }); });
  // 陨石与碎屑
  if (!inH) A.rocks(t, (m, it) => { it.a[1] = -1; put(m, it); });
  if (attack) weapons(S, put, t, FP, cp);
  // 漂浮尘：慢速时为颗粒，高速时拉成细丝
  const v = speed(t), fl = flow(t); const c1 = [.55, .66, .74]; if (!inB) {
    fx.dust.push({ n: inH ? 700 : 1500, box: 600, stretch: inH ? 1 / 90 : 1 / 42, size: inH ? .16 : .42, color: c1, vel: [0, 0, -v], off: [0, 0, -fl], k: inH ? .10 : .34 });
    fx.dust.push({ n: 900, box: 1900 * 1.0 * (S_T / Math.round(S_T / 1900) / 1900), stretch: 1 / 34, size: .95, color: c1, vel: [0, 0, -v], off: [0, 0, -fl], k: inH ? .05 : .20 });
  }
  if (inH) { const ins = smooth(-380, -300, cp[2]) * (1 - smooth(40, 110, cp[2])); S.exp = lerp(1.10, 1.9, ins); S.volGain = lerp(1.15, 1.0, ins); S.fog = { host, dens: .0010 * ins, gm: [.7, 1.5, .1], max: 420, abs: .5 }; S.aoR = 7; S.bloom = .17; }
  if (inB) bridgeScene(S, put, t, FP, f2w);
}
function weapons(S, put, t, FP, cp) {
  const { fx, lights } = S;
  // —— 主炮 ——
  const mz = A.muzzle(FP), ga = A.TBY.A, ck = A.chargeAt(t), bm = A.beamState(t), tA = A.targetPose(ga, t), hA = A.hitPoint(ga, t), fw = norm(sub(hA, mz));
  { const g = smooth(EV.charge0 + .5, EV.beam0, t) * (1 - smooth(EV.beam1, EV.beam1 + 1.4, t)); if (g > 0.01) { const pu = 1 + .12 * Math.sin(t * 50); fx.glow(mad(mz, fw, 8), 58 * g * pu, mul([1, .40, .10], 1.5 * g)); fx.glow(mad(mz, fw, 7), 31 * g * pu, mul([1, .50, .15], 3.4 * g)); fx.glow(mad(mz, fw, 6), 15 * g * pu, mul([1, .74, .40], 7 * g)); lights.push({ a: mad(mz, fw, 14), R: 420, s: 260, c: mul([1, .50, .17], 9000 * g), pri: 2 });
    if (t < EV.beam0 + .1) for (let i = 0; i < 46; i++) { const ph = (t * 1.5 + hash(i, 5)) % 1, a = hash(i, 6) * 6.283, q = (1 - ph) * (46 + 60 * hash(i, 7)), o = [Math.cos(a) * q, Math.sin(a) * q, 34 + (1 - ph) * 70 * (hash(i, 8) - .2)], q1 = q + 9 * (1 - ph) + 2; const p0 = add(mz, o), p1 = add(mz, [Math.cos(a) * q1, Math.sin(a) * q1, o[2] + 3]); fx.line(p0, p1, .42, .18, mul(GOLD, 2.6 * g * Math.sin(ph * 3.14)), .12); } } }
  if (bm) {
    const L = dist(mz, hA) - (t > ga.split ? -1500 * smooth(ga.split, ga.split + .35, t) : 10), a = mad(mz, fw, 6 + L * bm.tail), e = mad(mz, fw, Math.max(8, L * bm.head)), w = 58 * bm.w; if (bm.tail < 1 && w > .5) { fx.line(a, e, w, w * .9, mul([1, 1, 1], (.55 + .45 * bm.w)), 1, 1, .3, .8 + .3 * bm.w, t > ga.split ? 0 : 1);
      lights.push({ a, b: e, R: 520, s: 420, c: mul([1, .42, .11], 8500 * bm.w * (1 - bm.tail)), pri: 5 });
      for (let k = 0; k < 4; k++) { const ph = (t * 2.2 + k / 4) % 1; const z = 20 + ph * 330; if (bm.tail < .1) { const rc = mad(mz, fw, z); ringTo(fx, rc, fw, 22 + ph * 30, mul([1, .40, .10], .85 * (1 - ph) * bm.w * smooth(120, 320, dist(rc, cp)))); }; } // 起射光环
      if (t < ga.split + .8) { const h = smooth(EV.beam0 + .1, EV.split, t); fx.glow(hA, 96 + 60 * h, mul([1, .46, .13], 1.5 + 1.6 * h), 3, t * .7, .2); fx.glow(hA, 36, mul([1, .86, .62], 6 * bm.w)); lights.push({ a: mad(hA, fw, -30), R: 720, s: 900, c: mul([1, .46, .14], 42000 * bm.w * (.5 + h)), pri: 6 });
        for (let i = 0; i < 70; i++) { const ph = (t * (1.1 + hash(i, 3)) + hash(i, 4)) % 1, u = hash(i, 5) * 6.283, el = .25 + hash(i, 6) * 1.0, d = norm([Math.cos(u) * el, Math.sin(u) * el, -1 + hash(i, 7) * .9]), q = ph * (90 + 170 * hash(i, 8)); fx.line(mad(hA, d, q), mad(hA, d, q + 10 + 14 * (1 - ph)), 1.1, .4, mul([1, .5, .16], 3.4 * (1 - ph) * bm.w), .8); } } } }
  if (t > EV.beam1 && t < EV.beam1 + 2.4) { const u = t - EV.beam1, k = Math.exp(-u * 1.5); for (let i = 0; i < 90; i++) { const q = hash(i, 21) * 1300 + u * (160 + 380 * hash(i, 22)), a = hash(i, 23) * 6.28, r = (3 + 26 * hash(i, 24)) * (1 + u); const p = add(mad(mz, fw, 30 + q), [Math.cos(a) * r, Math.sin(a) * r, 0]); fx.line(p, mad(p, fw, 8 + 16 * k), 1.1, .5, mul([1, .5, .17], 2.6 * k), .7); } } // 余屑沿射向前散
  // —— 脉冲 ——
  const gC = A.TBY.C; for (const q of A.PULSES) { const u = t - q.t0; if (u < -.12 || u > 3) continue; const TP = A.turretPose(FP, q.s, q.i, q.t0), m0 = mad(TP.p, TP.d, 40), I = A.pulseImpact(q), th = q.t0 + (dist(m0, [I[0], I[1], I[2] + A.clusterZ(q.t0 + 1)])) / A.PULSE_V, hit = [I[0], I[1], I[2] + A.clusterZ(th)], D = dist(m0, hit), d = norm(sub(hit, m0));
    if (u < .16) { const e = u < 0 ? smooth(-.12, 0, u) : Math.exp(-u * 16); fx.glow(m0, 17 * e + 4, mul(ICE, 4.5 * e), 3, q.h, hash(q.h)); }
    if (u >= 0 && t < th) { const s = u * A.PULSE_V, L = Math.min(s, 52); fx.line(mad(m0, d, s - L), mad(m0, d, s), 5.5, 7.5, mul(ICE, 1.7), 1, 2); }
    const v = t - th; if (v >= 0 && v < 1.3) { const e = Math.exp(-v * 6.5), pz = add(hit, [0, 0, (A.clusterZ(t) - A.clusterZ(th))]); const lat = th > gC.split ? .45 : 1; fx.glow(pz, 24 + 46 * (1 - e), mul([.26, .78, 1], 4.4 * e * lat), 3, q.h, hash(q.h, 4)); if (v < .5) { fx.glow(pz, 14 + 110 * v, mul(ICE, 2.2 * e), 2, 0, hash(q.h, 2), .06); lights.push({ a: add(pz, [0, 0, -18]), R: 330, s: 250, c: mul([.3, .8, 1], 11000 * e * lat) }); } for (let i = 0; i < 5; i++) { const a = hash(q.h, i, 1) * 6.28, dd = norm([Math.cos(a), Math.sin(a), -.7 - hash(q.h, i, 2)]), s = v * (110 + 150 * hash(q.h, i, 3)); fx.line(mad(pz, dd, s), mad(pz, dd, s + 9), .9, .3, mul([.45, .88, 1], 2.6 * Math.exp(-v * 3)), .8); } } }
  // —— 近防 ——
  for (const si of A.GUNNERS) { const sh = F.SHIPS[si]; for (let j = 0; j < 4; j++) for (const q of [-1, 1]) { const n0 = Math.floor((t - EV.ciws0) * A.CIWS_RATE); for (let n = n0 - 14; n <= n0; n++) { if (n < 0) continue; const tf = EV.ciws0 + (n + (j * 2 + (q > 0 ? 1 : 0)) / 8) / A.CIWS_RATE, u = t - tf; if (u < 0 || u > .95) continue; const P = F.shipPose(sh, tf), G = A.gunPose(si, P, q, j, tf); if (!G.on) continue;
    const jt = [hash(n, j, si, 1) - .5, hash(n, j, si, 2) - .5, hash(n, j, si, 3) - .5], d = norm(add(G.d, mul(jt, .020))), up = rotVec(G.r, [(n & 1 ? 1 : -1) * 3, (n & 2 ? 2.5 : -.5), 0]), m = add(mad(G.p, G.d, 20), up), s = u * 1500, L = Math.min(s, 38);
    if (u < .055) { const nr = si === 0 && S.id === 'atk4'; fx.glow(m, nr ? 13 : 7.5, mul([1, .72, .34], nr ? 6.5 : 5), 3, n, hash(n, j)); if (nr) { fx.glow(mad(m, d, 7), 7, mul([1, .85, .6], 7)); lights.push({ a: mad(m, up, .9), R: 95, s: 30, c: mul([1, .60, .24], 2100), pri: 1 }); } else if ((n + j) % 3 === 0) lights.push({ a: m, R: 70, s: 18, c: mul([1, .62, .26], 520) }); }
    fx.line(mad(m, d, s - L), mad(m, d, s), 1.0, 1.5, mul([1, .66, .26], 2.5 * (1 - smooth(.62, .95, u))), 1); } } }
  for (const g of [A.TBY.D0, A.TBY.D1, A.TBY.D2, A.TBY.D3]) if (t > g.hit - .1 && t < g.split + .7) { const P = A.targetPose(g, t).p; for (let n = 0; n < 9; n++) { const sl = Math.floor(t * 15 + n * .37), p = add(P, [(hash(sl, n, 1) - .5) * 56, (hash(sl, n, 2) - .5) * 44, -14 - 16 * hash(sl, n, 3)]), e = 1 - ((t * 15 + n * .37) % 1); fx.glow(p, 11 * e + 5, mul([1, .66, .3], 4 * e), 3, sl, hash(sl, n)); } lights.push({ a: add(P, [0, 0, -34]), R: 160, s: 120, c: mul([1, .6, .25], 2600 * (.6 + .4 * Math.sin(t * 80))) }); }
  // —— 导弹 ——
  for (const m of A.MISSILES) { const u = t - m.t0; if (u < -.02) continue; const st = A.missileAt(m, t), lit = smooth(.22, .5, u);
    if (u < .5) { const p0 = A.missilePath(m).p0; const e = Math.exp(-u * 9); fx.glow(mad(p0, A.missilePath(m).up, 5), 13, mul([1, .6, .25], 3.5 * e), 3, m.id, hash(m.id)); lights.push({ a: mad(p0, A.missilePath(m).up, 10), R: 120, s: 40, c: mul([1, .58, .24], 1500 * e) }); }
    if (st && st.u < 1) { put('missile', { r: rotLook(st.d, u * 1.2), p: st.p, a: [0, -1, .5, 0], b: [1, 1, 1 + 2 * lit, 0] }); const tl = mad(st.p, st.d, -8); fx.line(tl, mad(tl, st.d, -26 * lit - 2), 3.0, 1.2, mul([1, .62, .26], 3.2 * lit + .3), 1, 0, 0, 1, .2); fx.glow(tl, 6.5 * lit + 2, mul([1, .55, .20], 2.2 * lit)); if (m.id % 4 === 0) lights.push({ a: tl, R: 130, s: 40, c: mul([1, .56, .22], 900 * lit) }); }
    // 尾迹：浓淡变化，爆闪后仍停留再松散
    if (u > .24) { const tEnd = Math.min(t, m.t0 + m.T), N = 44, dT = (m.T - .24) / N, pt = ts => { const age = t - ts, q = A.missileAt(m, ts).p, k = (ts - m.t0) * 3; return { p: [q[0] + loopNoise(t, T, m.id * 3 + 1, 5) * age * 3, q[1] + loopNoise(t, T, m.id * 3 + 2, 5) * age * 3 + age * .6, q[2] - age * 9], age, w: 1.5 + age * 2.5 * (1 + .28 * Math.sin(k * 2.3 + m.id) + .2 * Math.sin(k * 5.1 + m.id * 2)), al: .50 * Math.exp(-age * .62) * (.78 + .22 * Math.sin(k * 3.7 + m.id * 1.7)) * (1 - smooth(3.4, 4.6, age)) }; };
      let q0 = null; for (let k = 0; k <= N; k++) { const ts = Math.min(m.t0 + .24 + k * dT, tEnd); if (t - ts < 4.6) { const q1 = pt(ts); if (q0 && ts > q0.ts) { const nr = smooth(30, 260, dist(q1.p, cp)), hot = Math.exp(-q1.age * 7); fx.line(q0.p, q1.p, q0.w, q1.w, add([.30, .315, .35], mul([1.6, .62, .2], hot)), q0.al * nr, 3, hash(m.id, 7), clamp(q1.age * .20), q1.al * nr); } q0 = q1; q0.ts = ts; } if (ts >= tEnd) break; } }
    const v = t - (m.t0 + m.T); if (v >= 0 && v < 2.2) { const p = [st.p[0], st.p[1], st.p[2] + A.clusterZ(t) - A.clusterZ(st.th)], e = Math.exp(-v * 4.2); fx.glow(p, 36 + 66 * (1 - e), mul([1, .44, .12], 3.6 * e), 3, m.id, hash(m.id, 8)); fx.glow(p, 30 + 210 * v, mul([1, .48, .16], .55 * Math.exp(-v * 4)), 2, 0, hash(m.id, 9), .04); if (v < 1.2) lights.push({ a: add(p, [0, 0, -30]), R: 520, s: 500, c: mul([1, .45, .13], 15000 * e), pri: 1 }); for (let i = 0; i < 9; i++) { const a = hash(m.id, i, 1) * 6.28, d = norm([Math.cos(a), Math.sin(a), -.9 + 1.2 * hash(m.id, i, 2)]), s = v * (90 + 210 * hash(m.id, i, 3)) / (1 + v * .5); fx.line(mad(p, d, s), mad(p, d, s + 12), 1.1, .4, mul([1, .54, .2], 3 * Math.exp(-v * 2.2)), .8); } } }
  // —— 分裂瞬间与余烟 ——
  for (const g of A.TG) { const v = t - g.split; if (v < -.05 || v > 11) continue; const P = A.targetPose(g, t).p, k = g.m === 'tD' ? .30 : g.m === 'tC' ? .72 : 1, cl = g.col; if (v >= 0 && v < 2.6) { const e = Math.exp(-v * 3.4); fx.glow(P, (120 + 210 * (1 - e)) * k, mul(cl, 3.4 * e), 3, g.q, g.q * .13); fx.glow(P, (70 + 620 * v) * k, mul(cl, .55 * Math.exp(-v * 2.6)), 2, 0, g.q * .3, .024); lights.push({ a: P, R: 900 * k, s: 1600, c: mul(cl, 52000 * k * k * Math.exp(-v * 2.1)), pri: 4 }); }
    const ns = Math.round(26 * k + 8); for (let i = 0; i < ns; i++) { const h = q => hash(i, q, Math.round(g.q * 100)), d = norm([h(1) - .5, h(2) - .5, h(3) - .5]), q = (20 + 90 * h(4)) * k + (30 + 90 * h(5)) * k * (1 - Math.exp(-Math.max(v, 0) * 1.1)) + Math.max(v, 0) * 6, glow = Math.exp(-Math.max(v, 0) * 1.5); const c = add([.040, .040, .046], mul(cl, .55 * glow)); fx.puff(add(P, mul(d, q)), (34 + 46 * h(6)) * k * (1 + .28 * Math.max(v, 0)), c, .50 * smooth(-.05, .35, v) * (1 - smooth(4, 11, v)), h(7), .30 + .035 * Math.max(v, 0), h(8) * 6 + v * .05 * (h(9) - .5)); } }
}
function ringTo(fx, c, d, r, col) { let x = cross([0, 1, 0], d); x = norm(x); const y = cross(d, x), N = 28; for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832; fx.line(add(c, add(mul(x, Math.cos(a) * r), mul(y, Math.sin(a) * r))), add(c, add(mul(x, Math.cos(b) * r), mul(y, Math.sin(b) * r))), 2.4, 2.4, col, .1); } }

const HOLO_SHIPS = [1, 3, 5, 7, 9, 10, 11, 17, 21]; // 投影中出现的护卫：避开镜头经过的一侧
function bridgeScene(S, put, t, FP, f2w) {
  const { fx, lights } = S, p = f2w(B_OFF), it = { r: FP.r, p: F.local(FP, [B_OFF[0], B_OFF[1], B_OFF[2] - 560]), a: [0, -1, .5, 0], b: [.75 + .06 * Math.sin(t * W * 14), .85 + .08 * Math.sin(t * W * 23), 1, 0] }; put('bridge', it);
  S.exp = 1.45; S.emis = 2.6; S.volGain = 1.5; S.env = .60; S.amb = .95; S.fog = { host: { model: 'bridge', r: it.r, p: it.p }, dens: .0009, gm: [1, 1, 1], max: 180, abs: .4 }; S.bloom = .16; S.aoR = 6; S.haze = 1 / 30000;
  // 投影：舰队缩影
  const L = l => F.local({ r: FP.r, p: it.p }, l), yaw = loopNoise(t, T, 401, 6) * .10, HR = rotMul(FP.r, rotYPR(yaw, .06, 0)), C = [0, 23.5, 74], bob = Math.sin(t * W * 10) * .5, hp = l => { const v = rotVec(rotYPR(yaw, .06, 0), l); return L([C[0] + v[0], C[1] + bob + v[1], C[2] + v[2]]); }, fk = .85 + .15 * Math.sin(t * 40);
  put('holoF', { r: HR, p: hp([0, 0, 0]), a: [0, -1, .5, 0], b: [1.0, .95 * fk, 1, 0] });
  F.SHIPS.forEach((s, k) => { if (!HOLO_SHIPS.includes(k)) return; const a = 1 / 21, q = [s.p[0] * a * 1.08 + loopNoise(t, T, 420 + k, 9) * .7, s.p[1] * a * .8 + loopNoise(t, T, 460 + k, 9) * .5, s.p[2] * a]; put(s.kind === 'guard' ? 'holoG' : 'holoV', { r: HR, p: hp(q), a: [0, -1, .5, 0], b: [1.1, 1.0, 1, 0] }); fx.line(hp([q[0], q[1] - 2, q[2]]), hp([q[0], -10.5, q[2]]), .16, .16, mul(ICE, .42), .1); const f = (t * .8 + hash(k, 4)) % 1; fx.line(hp([q[0], q[1], q[2] + 6]), hp([q[0], q[1], q[2] + 7 + 4 * f]), .18, .08, mul(ICE, .9 * (1 - f)), .2); }); // 护卫光标：垂线落到底盘
  for (const [r, h, n] of [[13, -10.5, 44], [21, -10.5, 60], [29, -10.5, 72]]) for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832 + t * (r > 20 ? -.10 : .14), a1 = a0 + 4.1 / n; if (i % 9 > 6) continue; fx.line(hp([Math.cos(a0) * r, h, Math.sin(a0) * r]), hp([Math.cos(a1) * r, h, Math.sin(a1) * r]), .18, .18, mul(i % 9 < 2 ? GOLD : ICE, .85), .3); }
  for (let k = 0; k < 2; k++) { const ph = (t / 5 + k * .5) % 1, z = lerp(-33, 33, ph), e = Math.sin(ph * 3.14), N = 56; for (let i = 0; i < N; i++) { const u = q => { const a = q / N * 6.2832; return hp([Math.cos(a) * 18.5, 1 + Math.sin(a) * 9.5, z]); }; fx.line(u(i), u(i + 1), .13, .13, mul(ICE, .62 * e), .2); } } // 扫描环沿舰身推进
  for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + t * .05; fx.line(L([Math.cos(a) * 10, 12, 74 + Math.sin(a) * 10]), L([Math.cos(a) * 17, 47, 74 + Math.sin(a) * 17]), .5, 1.3, mul(ICE, .10), 0); } // 上下投影束
  lights.push({ a: L([0, 24, 60]), b: L([0, 24, 88]), R: 90, s: 90, c: mul(ICE, 210) }); fx.dust.push({ n: 420, box: 150, stretch: 0, size: .10, color: [.5, .8, .9], vel: [0, 0, 0], off: [t * .8 * 0, Math.sin(t * W * 2) * 3, 0], k: .16 });
}
function coreScene(S, put, t) {
  const { fx, lights } = S, br = .72 + .28 * Math.sin(t * W * 18) + .10 * Math.sin(t * W * 44 + 1), it = { r: IDENT, p: [0, 0, 0], a: [0, -1, .5, 0], b: [.62, 1.5, br, 0] }; put('core', it); const host = { model: 'core', r: IDENT, p: [0, 0, 0] };
  S.skyOn = 0; S.sunOn = 0; S.env = 0; S.amb = 1; S.ambCol = [.007, .017, .031]; S.emis = 2.8; S.volGain = .17; S.exp = 1.42; S.bloom = .20; S.vig = .42; S.aoR = 11; S.aoK = 1.4; S.fog = { host, dens: .0007, gm: [.35, 4.5, .50 * br], max: 330, abs: .8 }; S.shadowSplits = [10, 20, 30];
  const R = [['ringA', 0, 26, 1, .24, 0], ['ringB', 0, 34, -1, -.17, 1.2], ['ringA', -84, 22, -1, 0, .6], ['ringA', 84, 24, 1, 0, 2.4], ['ringC', 122, 34, -1, 0, 1.4], ['ringC', -120, 30, 1, 0, .4]];
  R.forEach(([m, y, n, s, tilt, ph], i) => { const a = t * W * n * .5 * s + ph, bob = Math.sin(t * W * (7 + i) + i) * 3; const B = put(m, { r: rotMul(rotMul(rotYPR(t * W * 9 * s, 0, 0), rotYPR(0, tilt * 2.0, tilt)), rotYPR(a, 0, 0)), p: [0, y + bob, 0], a: [0, -1, .5, 0], b: [1.3, 1, br, 0] }); B.host = host; });
  lights.push({ a: [0, -120, 0], b: [0, 120, 0], R: 168, s: 380, c: mul([1, .54, .21], 1500 * br), pri: 3 }); // 中心暖光衰减快：近处亮，井壁沉下去
  for (const s of [-1, 1]) for (const z of [-1, 1]) for (const y of [-96, -10, 76]) lights.push({ a: [s * 62, y, z * 108], b: [s * 62, y + 14, z * 108], R: 150, s: 500, c: mul([.50, .78, 1], s * z < 0 ? 2500 : 850), pri: 2 }); // 平台外缘的冷白泛光，一侧强一侧弱，外构架有明暗面
  lights.push({ a: [-20, 126, 0], b: [20, 126, 0], R: 190, s: 900, c: [900, 1450, 1900], pri: 2 });
  for (let i = 0; i < 4; i++) { const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1 : -1, u = ((t * (.034 + .006 * i) + [.82, .07, .66, .20][i]) % 1) * 2, y = -112 + 224 * smoother(.04, .96, u < 1 ? u : 2 - u), p = [sx * 60, y, sz * 22.5]; const B = put('lift', { r: rotYPR(sx > 0 ? 0 : Math.PI, 0, 0), p, a: [0, -1, .5, 0], b: [1, 1, 1, 0] }); B.host = host; lights.push({ a: [sx * 57, y + 7, sz * 22.5], R: 30, s: 14, c: [38, 58, 72], pri: 2 }); }
  for (let i = 0; i < 150; i++) { const a = hash(i, 1) * 6.28 + t * (.1 + .2 * hash(i, 5)), ph = (t * (.05 + .06 * hash(i, 2)) + hash(i, 3)) % 1, r = 24 + 44 * hash(i, 4), y = -125 + ph * 250, p = [Math.cos(a) * r, y, Math.sin(a) * r]; fx.line(p, [p[0], y + 2.5 + 3 * hash(i, 7), p[2]], .5, .2, mul([1, .42, .10], 1.8 * Math.sin(ph * 3.14)), .5); }
  fx.dust.push({ n: 700, box: 240, stretch: 0, size: .17, color: [1, .6, .3], vel: [0, 0, 0], off: [0, t * 3, 0], k: .07 });
}
function corrScene(S, put, t) {
  const { fx, lights } = S, br = .85 + .15 * Math.sin(t * W * 30); put('corr', { r: IDENT, p: [0, 0, 0], a: [0, -1, .5, 0], b: [.46, 1.45, br, 0] }); const host = { model: 'corr', r: IDENT, p: [0, 0, 0] }, end = smooth(51.5, 54, t);
  S.skyOn = 0; S.sunOn = 0; S.env = 0; S.amb = 1; S.ambCol = [.034, .066, .100]; S.emis = 2.6; S.volGain = .50; S.exp = 1.20; S.bloom = .18 + .02 * end; S.vig = .42; S.aoR = 8; S.fog = { host, dens: .0006, gm: [.5, 1.2, 1], max: 420, abs: .8 }; S.shadowSplits = [10, 20, 30];
  const step = x => { const f = Math.floor(x); return f + smoother(.15, .85, x - f); }; // 分批前进：停—进—停
  for (let k = 0; k < 9; k++) { const z = ((k * CORR_BAY + step(t * .9 + .2) * CORR_BAY) % (CORR_BAY * 9)) - 18; if (z > 350) continue; const B = put('block', { r: rotYPR(0, 0, 0), p: [0, -20 + Math.sin(t * 2 + k) * .4, z], a: [0, -1, .5, 0], b: [1, 1, 1.0, 0] }); B.host = host; lights.push({ a: [0, -14, z], R: 62, s: 50, c: mul([1, .5, .18], 210) }); }
  for (const s of [-1, 1]) for (let k = 0; k < 8; k++) { const z = ((k * CORR_BAY + step(t * .9 + .7 + (s > 0 ? .3 : 0)) * CORR_BAY) % (CORR_BAY * 8)); const B = put('block', { r: rotYPR(0, 0, Math.PI / 4 * 0), p: [s * 22, 31, z], a: [0, -1, .5, 0], b: [1, 1, .8, 0] }); B.host = host; }
  for (let k = 0; k <= CORR_N; k++) for (const s of [-1, 1]) { const ph = t * .9 + .2, f = ph - Math.floor(ph), cl = 1 - smooth(.08, .30, f) + smooth(.72, .95, f), op = 1 - cl; const z = 6 + k * CORR_BAY; const B = put('clamp', { r: s > 0 ? IDENT : rotYPR(Math.PI, 0, 0), p: [s * (2 + op * 11), -20, z], a: [0, -1, .5, 0], b: [.7 + cl * 1.2, 1, 1, 0] }); B.host = host; if (cl > .6) for (let i = 0; i < 4; i++) { const h = q => hash(k * 9 + i, q, Math.floor(ph) + (s > 0 ? 50 : 0)); fx.line([s * 6, -20 + (h(1) - .5) * 10, z + (h(2) - .5) * 10], [s * (6 + 6 * h(3)), -20 + (h(1) - .5) * 16, z + (h(2) - .5) * 18], .22, .1, mul(ICE, 2.2 * (cl - .6) * 2), .8); } }
  // 上下层连接结构间的流光
  for (let k = 0; k < CORR_N; k++) for (const s of [-1, 1]) { const zc = 6 + (k + .5) * CORR_BAY, ph = (t * 1.1 + k * .23 + (s > 0 ? .5 : 0)) % 1; for (let i = 0; i < 3; i++) { const q = (ph + i / 3) % 1, y = -30 + q * 60, e = Math.sin(q * 3.14); for (const dz of [-3, 0, 3]) fx.line([s * 22.5, y, zc + dz], [s * 22.5, y + 5 + 5 * hash(k, i, dz + 5), zc + dz], .14, .30, mul(GOLD, 1.5 * e), .1, 0, 0, .1, 1); } const a = [s * 14.5, 14, zc - 9.5], b = [s * 14.5, 14, zc + 9.5]; let p = a; for (let i = 1; i <= 7; i++) { const e = i / 7, sd = Math.floor(t * 14) + k * 31 + (s > 0 ? 7 : 0), n = [a[0] + (hash(sd, i, 1) - .5) * 3 * Math.sin(e * 3.14), 14 + (hash(sd, i, 2) - .5) * 4 * Math.sin(e * 3.14), lerp(a[2], b[2], e)]; if (i === 7) { n[0] = b[0]; n[1] = b[1]; } fx.line(p, n, .28, .28, mul(ICE, 1.6), .9); p = n; } }
  fx.glow([0, 2, 384], 60 + 30 * end, mul([1, .50, .15], .7 + .8 * end)); lights.push({ a: [0, 2, 368], R: 330, s: 700, c: mul([1, .5, .17], 5200 * br), pri: 3 });
  fx.dust.push({ n: 600, box: 160, stretch: 0, size: .12, color: [1, .7, .4], vel: [0, 0, 0], off: [0, 0, t * 6], k: .10 });
}
