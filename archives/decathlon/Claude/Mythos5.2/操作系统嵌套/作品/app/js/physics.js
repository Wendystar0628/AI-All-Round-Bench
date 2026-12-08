/* 直升机飞行物理与地形：作为“协处理器”内建函数提供给 NS 程序（飞行场景进程调用），
   工作按已完成的子步计量；预算不足时保留进度，由调用方继续。
   地形/障碍来自场景资源（世界数据），改动资源里的地形或障碍，飞行结果随之变化。*/
(function (G) {
'use strict';
const NS = G.NS;
const DT = 1 / 240;
const M = NS.mapOf;

// ---------------------------------------------------------------- 向量/四元数
function qmul(a, b) { return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]; }
function qrot(q, v) { // 旋转向量 v
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
function qrotInv(q, v) { return qrot([q[0], -q[1], -q[2], -q[3]], v); }
function qnorm(q) { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= n; q[1] /= n; q[2] /= n; q[3] /= n; }
function qeuler(q) { // roll(x) pitch(z) yaw(y) —— 机体系：x 向前，y 向上，z 向右
  const fwd = qrot(q, [1, 0, 0]), up = qrot(q, [0, 1, 0]), right = qrot(q, [0, 0, 1]);
  const yaw = Math.atan2(-fwd[2], fwd[0]);
  const pitch = Math.asin(Math.max(-1, Math.min(1, fwd[1])));
  const roll = Math.atan2(-right[1], up[1]);
  return [roll, pitch, yaw];
}
function qaxis(ax, ang) { const s = Math.sin(ang / 2); return [Math.cos(ang / 2), ax[0] * s, ax[1] * s, ax[2] * s]; }
function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------- 地形与障碍（渲染与物理共用同一份数据）
function heightAt(world, x, z) {
  const T = world.terrain; let h = T.base || 0;
  const hills = T.hills; for (let i = 0; i < hills.length; i++) { const k = hills[i]; const dx = x - k.x, dz = z - k.z; const s = k.r * 0.5; h += k.h * Math.exp(-(dx * dx + dz * dz) / (2 * s * s)); }
  const sd = T.seed || 0; h += 0.55 * Math.sin(x * 0.045 + sd) * Math.cos(z * 0.038 - sd * 0.7) + 0.3 * Math.sin(x * 0.11 + z * 0.09 + sd * 2);
  const pads = T.pads; for (let i = 0; i < pads.length; i++) { const p = pads[i]; const d = Math.hypot(x - p.x, z - p.z); const w = 1 - smooth(p.r, p.r + 9, d); if (w > 0) h = h * (1 - w) + p.h * w; }
  const roads = T.flats; if (roads) for (let i = 0; i < roads.length; i++) { const p = roads[i]; const dx = Math.abs(x - p.x) - p.w / 2, dz = Math.abs(z - p.z) - p.d / 2; const d = Math.max(dx, dz); const w = 1 - smooth(0, 8, d); if (w > 0) h = h * (1 - w) + p.h * w; }
  return h;
}
function obstacleHit(world, ob, x, y, z) { // 点是否在盒体内；返回 [穿透深度, nx, ny, nz] 或 null
  const c = Math.cos(ob.rot || 0), s = Math.sin(ob.rot || 0); const dx = x - ob.x, dz = z - ob.z;
  const lx = dx * c + dz * s, lz = -dx * s + dz * c; const hw = ob.w / 2, hd = ob.d / 2; const y0 = ob.y0 != null ? ob.y0 : 0;
  if (lx < -hw || lx > hw || lz < -hd || lz > hd || y < y0 || y > y0 + ob.h) return null;
  const pen = [hw - Math.abs(lx), hd - Math.abs(lz), y0 + ob.h - y]; let m = 0; for (let i = 1; i < 3; i++) if (pen[i] < pen[m]) m = i;
  if (m === 0) { const sx = lx > 0 ? 1 : -1; return [pen[0], sx * c, 0, -sx * s]; } if (m === 1) { const sz = lz > 0 ? 1 : -1; return [pen[1], sz * s, 0, sz * c]; }
  return [pen[2], 0, 1, 0];
}
function prepWorld(world) { // 给障碍补上地面基高（缓存）
  if (world._prep) return world; for (const ob of world.obstacles || []) ob.y0 = (ob.y0 != null) ? ob.y0 : heightAt(world, ob.x, ob.z) - 0.3; world._prep = true; return world;
}

// ---------------------------------------------------------------- 机体参数
const P = {
  g: 9.81, thrust0: 0.25, thrust1: 1.5, kc: 14, ku: 5.2, kd: 1.25, kt: 9, qk: 4.2, kdy: 0.65, kv: 0.16, kq: 0.010, tauUp: 0.55, tauDown: 2.4,
  hubK: 0.0, kN: 4200, cN: 70, mu: 0.8, thrHit: 1.4, rotorR: 4.1, rotorY: 1.15
};
const CONTACTS = [ // 机体系接触点：[x,y,z, 部件, 阈值倍率]
  [0.95, -0.92, 0.62, 'skidR', 1], [-0.9, -0.92, 0.62, 'skidR', 1], [0.95, -0.92, -0.62, 'skidL', 1], [-0.9, -0.92, -0.62, 'skidL', 1],
  [2.0, -0.25, 0, 'cockpit', 0.45], [0.2, 0.75, 0, 'fuselage', 0.5], [0, 0.1, 0.85, 'doorR', 0.6], [0, 0.1, -0.85, 'doorL', 0.6], [-3.3, 0.55, 0, 'boom', 0.5], [-4.35, 1.05, 0, 'fin', 0.5], [-1.1, 0.0, 0, 'fuselage', 0.5]
];
const PART_HP = { skidL: 100, skidR: 100, cockpit: 60, fuselage: 400, doorL: 40, doorR: 40, boom: 70, fin: 50, blade0: 40, blade1: 40, blade2: 40, blade3: 40, tailrotor: 30, antenna: 10 };
const DEBRIS_DIM = { skidL: [1.3, 0.05, 0.05], skidR: [1.3, 0.05, 0.05], cockpit: [0.55, 0.45, 0.5], doorL: [0.45, 0.4, 0.03], doorR: [0.45, 0.4, 0.03], boom: [1.6, 0.14, 0.14], fin: [0.4, 0.55, 0.04], blade0: [2.0, 0.02, 0.13], blade1: [2.0, 0.02, 0.13], blade2: [2.0, 0.02, 0.13], blade3: [2.0, 0.02, 0.13], tailrotor: [0.4, 0.02, 0.05], antenna: [0.02, 0.3, 0.02] };
const PART_ORDER = ['fuselage', 'skidL', 'skidR', 'cockpit', 'doorL', 'doorR', 'boom', 'fin', 'blade0', 'blade1', 'blade2', 'blade3', 'tailrotor', 'antenna'];

function heliNew(world, padId, opts) {
  prepWorld(world); const pad = (world.terrain.pads.find((p) => p.id === padId) || world.terrain.pads[0]);
  const hh = heightAt(world, pad.x, pad.z); const o = opts || {};
  const s = { t: 0, p: [pad.x, hh + 0.93, pad.z], v: [0, 0, 0], q: o.q || [1, 0, 0, 0], w: [0, 0, 0], om: o.om != null ? o.om : 0.1, rot: 0, trot: 0, f: { tail: 0, eng: 0, blade: 0, warn: 0 }, wind: [0, 0], hd: o.hd != null ? o.hd : 0,
    ci: 0, ei: 0, c: [0.3, 0, 0, 0], hp: {}, att: {}, debris: [], crash: null, fire: null, seed: o.seed || 1, hit: 0, maxImpact: 0, contacts: 0, shake: 0, spool: 0.25 };
  for (const k of PART_ORDER) { s.hp[k] = PART_HP[k]; s.att[k] = 1; }
  return s;
}
function rnd(s) { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return s.seed / 4294967296; }
function bodyPoint(s, l) { const r = qrot(s.q, l); return [s.p[0] + r[0], s.p[1] + r[1], s.p[2] + r[2]]; }
function pointVel(s, l) { const wl = [s.w[1] * l[2] - s.w[2] * l[1], s.w[2] * l[0] - s.w[0] * l[2], s.w[0] * l[1] - s.w[1] * l[0]]; const r = qrot(s.q, wl); return [s.v[0] + r[0], s.v[1] + r[1], s.v[2] + r[2]]; }
const PART_POS = { skidL: [0, -0.92, -0.62], skidR: [0, -0.92, 0.62], cockpit: [1.9, -0.1, 0], doorL: [-0.58, 0.08, -0.8], doorR: [-0.58, 0.08, 0.8], boom: [-3.05, 0.5, 0], fin: [-4.2, 0.5, 0], tailrotor: [-4.45, 0.95, 0.1], antenna: [-1.5, 0.9, 0], blade0: [0, 1.15, 0], blade1: [0, 1.15, 0], blade2: [0, 1.15, 0], blade3: [0, 1.15, 0] };

function detach(s, id, kick) {
  if (!s.att[id]) return; s.att[id] = 0; s.hp[id] = 0;
  const lp = PART_POS[id] || [0, 0, 0]; let pos = bodyPoint(s, lp); let vel = pointVel(s, lp); let qd = s.q.slice();
  if (id.startsWith('blade')) { const i = +id.slice(5); const a = s.rot + i * Math.PI / 2; const r = qrot(s.q, [Math.cos(a) * 2.0, 1.15, Math.sin(a) * 2.0]); pos = [s.p[0] + r[0], s.p[1] + r[1], s.p[2] + r[2]]; const tang = qrot(s.q, [-Math.sin(a), 0, Math.cos(a)]); const spd = 22 * s.om; vel = [vel[0] + tang[0] * spd, vel[1] + tang[0] * 0 + 2 + rnd(s) * 3, vel[2] + tang[2] * spd]; qd = qmul(s.q, qaxis([0, 1, 0], -a)); }
  const k = kick || 1;
  s.debris.push({ id, p: pos, v: [vel[0] + (rnd(s) - 0.5) * 4 * k, vel[1] + rnd(s) * 3 * k, vel[2] + (rnd(s) - 0.5) * 4 * k], q: qd, w: [(rnd(s) - 0.5) * 12 * k, (rnd(s) - 0.5) * 12 * k, (rnd(s) - 0.5) * 12 * k], rest: 0, t0: s.t });
  if (id === 'boom') { s.att.fin = 0; s.att.tailrotor = 0; s.hp.fin = 0; s.hp.tailrotor = 0; s.f.tail = 1; s.debris.push({ id: 'fin', p: bodyPoint(s, PART_POS.fin), v: [vel[0] + (rnd(s) - 0.5) * 3, vel[1] + rnd(s) * 2, vel[2] + (rnd(s) - 0.5) * 3], q: s.q.slice(), w: [(rnd(s) - 0.5) * 9, (rnd(s) - 0.5) * 9, (rnd(s) - 0.5) * 9], rest: 0, t0: s.t }); }
}
function damage(s, id, impact, mult) {
  const thr = P.thrHit * mult; if (impact < thr) return; const dmg = (impact - thr) * 28; if (!s.att[id]) return; s.hp[id] -= dmg; s.hit = s.t;
  if (s.hp[id] <= 0 && id !== 'fuselage') detach(s, id, 1); else if (s.hp[id] < 0) s.hp[id] = 0;
  if (impact > 6 && !s.crash) { s.crash = { t: s.t, p: s.p.slice(), v: s.v.slice(), imp: impact }; }
  if (impact > s.maxImpact) s.maxImpact = impact;
}

function subStep(s, world, dt, ctl) {
  const c = ctl[0], a = ctl[1], b = ctl[2], r = ctl[3];
  // 旋翼转速
  const eng = s.f.eng ? 0 : 1; const spoolOn = s.t >= s.spool || s.om > 0.3 ? 1 : 0; const omCmd = eng * (spoolOn ? 1 : 0.1);
  const tau = omCmd > s.om ? P.tauUp : P.tauDown; s.om += (omCmd - s.om) * Math.min(1, dt / tau);
  s.rot += s.om * 44 * dt; if (s.rot > 1e4) s.rot -= 1e4; s.trot += s.om * 95 * dt;
  const om2 = s.om * s.om;
  // 推力方向与力
  const up = qrot(s.q, [0, 1, 0]); const thrustMag = P.g * om2 * (P.thrust0 + P.thrust1 * Math.max(0, Math.min(1, c)));
  const blade = s.f.blade ? 0.78 : 1;
  const F = [up[0] * thrustMag * blade, up[1] * thrustMag * blade - P.g, up[2] * thrustMag * blade];
  const vr = [s.v[0] - s.wind[0], s.v[1], s.v[2] - s.wind[1]]; const sp = Math.hypot(vr[0], vr[1], vr[2]);
  F[0] -= vr[0] * (P.kv + P.kq * sp); F[1] -= vr[1] * (P.kv * 1.2 + P.kq * sp); F[2] -= vr[2] * (P.kv + P.kq * sp);
  // 力矩（机体系）：控制 + 不稳定 + 阻尼 + 偏航
  const gx = [up[2], 0, -up[0]]; // ŷ × u（世界系）
  const tw = [gx[0] * P.ku, 0, gx[2] * P.ku]; const tb = qrotInv(s.q, tw);
  const jam = s.f.jam ? 0 : 1; const cb = jam * b, ca = jam * a;
  let tx = P.kc * cb * om2 + tb[0] - P.kd * s.w[0];
  let tz = -P.kc * ca * om2 + tb[2] - P.kd * s.w[2];
  const tail = s.f.tail ? 0 : 1; let ty = P.kt * r * om2 * tail - P.qk * (0.2 + 0.8 * c) * om2 - P.kdy * s.w[1] + P.qk * 0.5 * om2 * 0.0;
  if (s.f.blade) { tx += 3.2 * Math.sin(s.rot * 1.0); tz += 3.2 * Math.cos(s.rot * 1.0); s.shake = 1; }
  s.shake = s.f.warn ? Math.max(s.shake, 0.5 * s.om) : s.shake * 0.99;
  // 接触：地面、障碍、旋翼叶尖
  let contacts = 0;
  const pts = CONTACTS; const obs = world.obstacles || [];
  const tryPoint = (lp, partId, mult, soft) => {
    const wp = bodyPoint(s, lp); const gh = heightAt(world, wp[0], wp[2]); let pen = gh - wp[1]; let n = [0, 1, 0];
    if (pen <= 0) { for (let i = 0; i < obs.length; i++) { const o = obs[i]; if (Math.abs(wp[0] - o.x) > 30) continue; const hit = obstacleHit(world, o, wp[0], wp[1], wp[2]); if (hit) { pen = hit[0]; n = [hit[1], hit[2], hit[3]]; break; } } }
    if (pen <= 0) return;
    const pv = pointVel(s, lp); const vn = pv[0] * n[0] + pv[1] * n[1] + pv[2] * n[2];
    let fn = P.kN * pen - P.cN * vn; if (fn < 0) fn = 0; if (fn > 40 * P.g) fn = 40 * P.g;
    const vt = [pv[0] - vn * n[0], pv[1] - vn * n[1], pv[2] - vn * n[2]]; const vts = Math.hypot(vt[0], vt[1], vt[2]);
    const fr = vts > 1e-3 ? P.mu * fn / Math.max(vts, 0.25) : 0;
    const fw = [n[0] * fn - vt[0] * fr, n[1] * fn - vt[1] * fr, n[2] * fn - vt[2] * fr];
    F[0] += fw[0]; F[1] += fw[1]; F[2] += fw[2];
    const lw = qrotInv(s.q, fw); const tq = [lp[1] * lw[2] - lp[2] * lw[1], lp[2] * lw[0] - lp[0] * lw[2], lp[0] * lw[1] - lp[1] * lw[0]];
    tx += tq[0]; ty += tq[1]; tz += tq[2]; contacts++;
    if (vn < -0.6) { const imp = -vn; if (soft) damage(s, partId, imp, mult); else damage(s, partId, imp, mult); }
  };
  for (let i = 0; i < pts.length; i++) { const pt = pts[i]; if (!s.att[pt[3]] && pt[3] !== 'fuselage') continue; tryPoint([pt[0], pt[1], pt[2]], pt[3], pt[4], false); }
  for (let i = 0; i < 4; i++) { const id = 'blade' + i; if (!s.att[id]) continue; const ang = s.rot + i * Math.PI / 2; const lp = [Math.cos(ang) * P.rotorR, P.rotorY, Math.sin(ang) * P.rotorR];
    const wp = bodyPoint(s, lp); const gh = heightAt(world, wp[0], wp[2]); let hit = wp[1] < gh + 0.05; if (!hit) for (let k = 0; k < obs.length; k++) { const o = obs[k]; if (Math.abs(wp[0] - o.x) < 20 && obstacleHit(world, o, wp[0], wp[1], wp[2])) { hit = true; break; } }
    if (hit && s.om > 0.2) { detach(s, id, 1.6); s.hit = s.t; tx += (rnd(s) - 0.5) * 6; tz += (rnd(s) - 0.5) * 6; contacts++; if (!s.crash && s.maxImpact > 3) { /* 叶片触地即撞击迹象 */ } } }
  s.contacts = contacts;
  // 积分
  s.v[0] += F[0] * dt; s.v[1] += F[1] * dt; s.v[2] += F[2] * dt;
  s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt;
  s.w[0] += tx * dt; s.w[1] += ty * dt; s.w[2] += tz * dt;
  if (contacts > 0) { const k = 1 - Math.min(0.5, 1.4 * dt); s.w[0] *= k; s.w[1] *= k; s.w[2] *= k; } // 接触阻尼
  const wq = [0, s.w[0], s.w[1], s.w[2]]; const dq = qmul(s.q, wq);
  s.q[0] += 0.5 * dt * dq[0]; s.q[1] += 0.5 * dt * dq[1]; s.q[2] += 0.5 * dt * dq[2]; s.q[3] += 0.5 * dt * dq[3]; qnorm(s.q);
  if (s.crash && !s.fire && s.t - s.crash.t > 0.12) s.fire = { t0: s.t, p: s.p.slice() };
  // 碎片
  for (let i = 0; i < s.debris.length; i++) debrisStep(s, s.debris[i], world, dt);
}
function debrisStep(s, d, world, dt) {
  if (d.rest) return; const he = DEBRIS_DIM[d.id] || [0.3, 0.1, 0.1];
  const F = [-d.v[0] * 0.08, -d.v[1] * 0.08 - P.g, -d.v[2] * 0.08]; const T = [0, 0, 0]; let touching = 0;
  for (let k = 0; k < 8; k++) {
    const lp = [(k & 1 ? 1 : -1) * he[0], (k & 2 ? 1 : -1) * he[1], (k & 4 ? 1 : -1) * he[2]]; const r = qrot(d.q, lp); const wp = [d.p[0] + r[0], d.p[1] + r[1], d.p[2] + r[2]];
    const gh = heightAt(world, wp[0], wp[2]); const pen = gh - wp[1]; if (pen <= 0) continue; touching++;
    const pv = [d.v[0] + (d.w[1] * r[2] - d.w[2] * r[1]), d.v[1] + (d.w[2] * r[0] - d.w[0] * r[2]), d.v[2] + (d.w[0] * r[1] - d.w[1] * r[0])];
    let fn = 1800 * pen - 22 * pv[1]; if (fn < 0) fn = 0; if (fn > 200) fn = 200; const vts = Math.hypot(pv[0], pv[2]); const fr = vts > 1e-3 ? 0.7 * fn / Math.max(vts, 0.3) : 0;
    const fw = [-pv[0] * fr, fn, -pv[2] * fr]; F[0] += fw[0]; F[1] += fw[1]; F[2] += fw[2];
    T[0] += r[1] * fw[2] - r[2] * fw[1]; T[1] += r[2] * fw[0] - r[0] * fw[2]; T[2] += r[0] * fw[1] - r[1] * fw[0];
  }
  d.v[0] += F[0] * dt; d.v[1] += F[1] * dt; d.v[2] += F[2] * dt; d.p[0] += d.v[0] * dt; d.p[1] += d.v[1] * dt; d.p[2] += d.v[2] * dt;
  const inertia = 0.06 + he[0] * he[0] * 0.5; d.w[0] += T[0] / inertia * dt; d.w[1] += T[1] / inertia * dt; d.w[2] += T[2] / inertia * dt;
  const damp = touching ? 1 - 3.2 * dt : 1 - 0.1 * dt; d.w[0] *= damp; d.w[1] *= damp; d.w[2] *= damp;
  const dq = qmul(d.q, [0, d.w[0], d.w[1], d.w[2]]); d.q[0] += 0.5 * dt * dq[0]; d.q[1] += 0.5 * dt * dq[1]; d.q[2] += 0.5 * dt * dq[2]; d.q[3] += 0.5 * dt * dq[3]; qnorm(d.q);
  const sp = Math.hypot(d.v[0], d.v[1], d.v[2]) + Math.hypot(d.w[0], d.w[1], d.w[2]) * 0.3;
  if (touching && sp < 0.18) { d.still = (d.still || 0) + dt; if (d.still > 0.4) d.rest = 1; } else d.still = 0;
}

// 控制/事件按虚拟时间生效；落后时补算仍用当时的控制量
function applyEvents(s, evs) {
  while (s.ei < evs.length && evs[s.ei][0] <= s.t + 1e-9) {
    const e = evs[s.ei]; s.ei++; const k = e[1];
    if (k === 'wind') { s.wind = [e[2], e[3]]; } else if (k === 'heading') { s.hd = e[2]; } else if (k === 'warn') { s.f.warn = 1; }
    else if (k === 'tail') { s.f.tail = 1; } else if (k === 'engine') { s.f.eng = 1; } else if (k === 'blade') { s.f.blade = 1; } else if (k === 'jam') { s.f.jam = 1; }
  }
}
function heliAdv(s, world, ctls, evs, target, vm) {
  prepWorld(world); const unit = 70; let n = 0;
  while (s.t + DT <= target + 1e-9) {
    if (vm && vm.bleft < unit + 6 * s.debris.length) break; // 预算不足：保留已完成进度
    while (s.ci < ctls.length && ctls[s.ci][0] <= s.t + 1e-9) { const e = ctls[s.ci]; s.c = [e[1], e[2], e[3], e[4]]; s.ci++; }
    applyEvents(s, evs);
    subStep(s, world, DT, s.c); s.t += DT; n++;
    if (vm) vm.bleft -= unit + 6 * s.debris.length + 3 * s.contacts;
    if (s.p[1] < -50) { s.p[1] = -50; }
  }
  if (Math.abs(target - s.t) < DT * 0.51) { /* 吸附 */ }
  return s.t;
}
function kinView(kfs, t) { // 关键帧场景：根部位姿按关键帧插值（欧拉角，度），状态只由时刻决定
  kfs = kfs && kfs.length ? kfs : [{ t: 0, p: [0, 0, 0], r: [0, 0, 0] }]; let i = 0; while (i < kfs.length - 1 && kfs[i + 1].t <= t) i++; const a = kfs[i], b = kfs[Math.min(i + 1, kfs.length - 1)];
  const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0; const lp = (x, y) => x + (y - x) * k; const p = [lp(a.p[0], b.p[0]), lp(a.p[1], b.p[1]), lp(a.p[2], b.p[2])]; const r = [lp(a.r[0], b.r[0]), lp(a.r[1], b.r[1]), lp(a.r[2], b.r[2])].map((x) => x * Math.PI / 180);
  const qx = qaxis([1, 0, 0], r[0]), qy = qaxis([0, 1, 0], r[1]), qz = qaxis([0, 0, 1], r[2]); const q = qmul(qy, qmul(qz, qx));
  return { t, p, q, rot: 0, trot: 0, om: 0, hp: {}, att: {}, debris: [], wind: [0, 0], shake: 0, warn: 0, tailFail: 0, engFail: 0, crash: null, fire: null, contacts: 0, v: [0, 0, 0], c: [0, 0, 0, 0], gh: 0 };
}
function heliView(s) { // 渲染用精简状态
  const hp = {}; for (const k of PART_ORDER) hp[k] = Math.max(0, Math.round(s.hp[k])); const att = {}; for (const k of PART_ORDER) att[k] = s.att[k];
  const deb = []; for (const d of s.debris) deb.push([d.id, round3(d.p[0]), round3(d.p[1]), round3(d.p[2]), round4(d.q[0]), round4(d.q[1]), round4(d.q[2]), round4(d.q[3]), d.rest ? 1 : 0]);
  return { t: s.t, p: s.p.map(round3), q: s.q.map(round4), rot: s.rot % (Math.PI * 2), trot: s.trot % (Math.PI * 2), om: round3(s.om), hp, att, debris: deb, wind: s.wind.slice(), shake: round3(s.shake), warn: s.f.warn, tailFail: s.f.tail, engFail: s.f.eng, crash: s.crash, fire: s.fire, contacts: s.contacts, v: s.v.map(round3), c: s.c.slice() };
}
function round3(x) { return Math.round(x * 1000) / 1000; } function round4(x) { return Math.round(x * 10000) / 10000; }
function heliSense(s, world, pad) {
  const e = qeuler(s.q); const gh = heightAt(world, s.p[0], s.p[2]); const wr = qrotInv(s.q, s.v);
  return { t: s.t, p: s.p.slice(), v: s.v.slice(), roll: e[0], pitch: e[1], yaw: e[2], w: s.w.slice(), om: s.om, agl: s.p[1] - 0.93 - gh, gh, vb: wr, hd: s.hd, wind: s.wind.slice(), contacts: s.contacts, warn: s.f.warn };
}

// ---------------------------------------------------------------- 镜头（纯函数：状态 + 时间 → 机位）
function camEval(cams, mode, params, v, t) {
  const p = v.p; const fwd = qrot(v.q, [1, 0, 0]); const yaw = Math.atan2(-fwd[2], fwd[0]);
  if (mode === 'free') { const az = params.az, el = params.el, d = params.d; return { eye: [p[0] + Math.cos(el) * Math.cos(az) * d, p[1] + Math.sin(el) * d + 1, p[2] + Math.cos(el) * Math.sin(az) * d], tgt: [p[0], p[1] + 0.8, p[2]], fov: params.fov || 50 }; }
  if (mode === 'follow') { const az = params.az != null ? params.az : 2.4; const d = params.d || 15; const sp = Math.hypot(v.v[0], v.v[2]); return { eye: [p[0] + Math.cos(az) * d, p[1] + 3.4 + sp * 0.12, p[2] + Math.sin(az) * d], tgt: [p[0] + v.v[0] * 0.25, p[1] + 0.4, p[2] + v.v[2] * 0.25], fov: 52 }; }
  const shots = (cams && cams.show) || []; if (!shots.length) { const a = t * 0.5; return { eye: [p[0] + Math.cos(a) * 9, p[1] + 4, p[2] + Math.sin(a) * 9], tgt: [p[0], p[1] + 0.8, p[2]], fov: 50 }; }
  let sh = shots[shots.length - 1]; for (const s of shots) if (t < s.t1) { sh = s; break; }
  const lt = Math.min(1, Math.max(0, (t - sh.t0) / Math.max(0.01, sh.t1 - sh.t0))); const A = sh.a || [0, 0, 0]; const B = sh.b || A;
  if (sh.type === 'orbit') { const az = sh.az0 + (sh.az1 - sh.az0) * lt; const d = sh.d0 + (sh.d1 - sh.d0) * lt; const hgt = sh.h0 + (sh.h1 - sh.h0) * lt; const c = sh.track ? p : A; return { eye: [c[0] + Math.cos(az) * d, c[1] + hgt, c[2] + Math.sin(az) * d], tgt: [p[0], p[1] + 0.9, p[2]], fov: sh.fov || 48 }; }
  if (sh.type === 'chase') { const d = sh.d0 + (sh.d1 - sh.d0) * lt; const az = yaw + Math.PI + (sh.off || 0.5); return { eye: [p[0] + Math.cos(az) * d, p[1] + sh.h0 + (sh.h1 - sh.h0) * lt, p[2] - Math.sin(az) * d], tgt: [p[0], p[1] + 0.4, p[2]], fov: sh.fov || 50 }; }
  // static / crash：固定机位，看向机体（可带轻微推拉）
  const e = [A[0] + (B[0] - A[0]) * lt, A[1] + (B[1] - A[1]) * lt, A[2] + (B[2] - A[2]) * lt]; return { eye: e, tgt: [p[0], p[1] + 0.6, p[2]], fov: sh.fov0 != null ? sh.fov0 + (sh.fov1 - sh.fov0) * lt : (sh.fov || 46) };
}

// ---------------------------------------------------------------- 注册为 NS 内建函数
const def = NS.def;
def('heli_new', (vm, a) => { vm.bleft -= 60; return heliNew(a[0], a[1], a[2] || {}); });
def('heli_adv', (vm, a) => { const s = a[0]; const t = heliAdv(s, a[1], a[2], a[3], a[4], vm); return t; });
def('heli_view', (vm, a) => { vm.bleft -= 30 + 3 * a[0].debris.length; return NS.copyVal(heliView(a[0]))[0]; });
def('heli_sense', (vm, a) => { vm.bleft -= 25; return NS.mapOf(heliSense(a[0], a[1], a[2])); });
def('cam_eval', (vm, a) => { vm.bleft -= 30; return NS.copyVal(camEval(a[0], a[1], a[2] || {}, a[3], a[4]))[0]; });
def('qrot', (vm, a) => { vm.bleft -= 8; return qrot(a[0], a[1]); });
def('kin_view', (vm, a) => { vm.bleft -= 40; return NS.copyVal(kinView(a[0], a[1]))[0]; });
def('terrain_h', (vm, a) => { vm.bleft -= 3; return heightAt(prepWorld(a[0]), a[1], a[2]); });
def('heli_copy', (vm, a) => { const [c, n] = NS.copyVal(a[0]); vm.bleft -= n >> 4; return c; });

G.NOSPhys = { kinView, heliNew, heliAdv, heliView, heliSense, camEval, heightAt, obstacleHit, prepWorld, qrot, qmul, qeuler, DT, P, PART_ORDER, PART_POS, DEBRIS_DIM, CONTACTS };
if (typeof module !== 'undefined' && module.exports) module.exports = G.NOSPhys;
})(typeof globalThis !== 'undefined' ? globalThis : window);
