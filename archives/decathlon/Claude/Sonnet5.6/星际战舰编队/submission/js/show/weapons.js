// 四种武器的时间表、弹道与光效
import { M4, V, clamp, lerp, smooth, mulberry32, fract } from '../core/math.js';
import { FLAG, GUARD, VANGUARD } from '../layout.js';
import { TARGETS, PULSE, PULSE_GUNS, PD_SHOTS, MISSILES, MISSILE_SHIPS, gunPos } from './battle.js';
import { SHIPS, shipState, flagshipPos, wrap } from './fleet.js';
import { FRACTURE_A, FRACTURE_C, BREAK_D } from './cluster.js';
import { Fx } from './fx.js';

const BEAM = [0.16, 0.82, 1.0];
const BEAM_W = [0.55, 0.95, 1.0];
const PULSEC = [0.16, 0.40, 1.0];
const PDC = [1.0, 0.60, 0.16];
const PULSE_SPEED = 1150;
const PD_SPEED = 820;
export const BEAM_FIRE = 57.8;
export const BEAM_END = 62.5;
export const PULSE_T0 = 61.2;
export const PD_T0 = 64.9;
export const MISSILE_T0 = 66.7;

const GUARD0 = SHIPS.find((s) => s.type === 'guard' && s.i === 0);
const GUARD1 = SHIPS.find((s) => s.type === 'guard' && s.i === 9);
const MSHIPS = [SHIPS.find((s) => s.type === 'vanguard' && s.i === 0), SHIPS.find((s) => s.type === 'vanguard' && s.i === 1)];
const PD_MOUNTS = [0, 4, 2]; // 朝向目标一侧的三座炮

export class Weapons {
  constructor(renderer, meta, cluster) {
    this.meta = meta;
    this.cluster = cluster;
    this._missilePaths();
  }

  chargeState(t) {
    const a = wrap(t);
    const prog = smooth(55.15, 57.75, a);
    let amp = 0, muzzle = 0;
    if (a > 55 && a < 64.5) {
      amp = 1.25 * (1 - smooth(62.3, 64.2, a));
      muzzle = smooth(55.6, 57.8, a) * (a < BEAM_FIRE ? 1 : 1.7) * (1 - smooth(62.2, 63.6, a));
    }
    const p = a < 55 || a > 64.5 ? 0 : prog;
    // 蓄能槽范围（旗舰格坐标 = 模型 z + 580）
    return { u: [p, amp, 180 + 580, 430 + 580], muzzle };
  }

  // 脉冲炮台指向与后坐
  turretAim(t, i, pivotWorld) {
    const a = wrap(t);
    const out = { yaw: 0, pitch: 0, flash: 0, recoil: 0 };
    const floating = i >= FLAG.turretMounts.length;
    const sideX = pivotWorld[0] >= 0 ? 1 : -1;
    // 待机姿态：向外舷微偏
    out.yaw = sideX * (floating ? 0.22 : 0.10);
    const k = smooth(59.4, 61.0, a) * (1 - smooth(67.6, 70.5, a));
    if (k > 0 && sideX > 0) {
      const c = this.cluster.at(TARGETS.B.c, a);
      const d = V.sub(c, pivotWorld);
      out.yaw = lerp(out.yaw, Math.atan2(d[0], d[2]), k);
      out.pitch = -Math.atan2(d[1], Math.hypot(d[0], d[2])) * k;
    } else if (k > 0) {
      const d = V.sub(this.cluster.at(TARGETS.C.c, a), pivotWorld);
      out.yaw = lerp(out.yaw, Math.atan2(d[0], d[2]), k * 0.8);
      out.pitch = -Math.atan2(d[1], Math.hypot(d[0], d[2])) * k * 0.8;
    }
    // 开火闪光与后坐
    const gi = PULSE_GUNS.findIndex((g) => (g.kind === 'mount' ? g.i === i : g.i + FLAG.turretMounts.length === i));
    if (gi >= 0 && a > PULSE_T0 && a < PULSE_T0 + 6) {
      for (const p of PULSE) {
        if (p.gun !== gi) continue;
        const dt = a - (PULSE_T0 + p.t);
        if (dt >= 0 && dt < 0.11) { out.flash = Math.max(out.flash, 1 - dt / 0.11); out.recoil = Math.max(out.recoil, 3 * (1 - dt / 0.11)); }
      }
    }
    return out;
  }

  pdAim(t, ship, mount, pivot) {
    const a = wrap(t);
    const out = { yaw: 0, pitch: 0, w: 0, flash: 0 };
    const active = ship === GUARD0 || ship === GUARD1;
    if (!active || a < 63.5 || a > 70) return out;
    out.w = smooth(63.6, 64.7, a) * (1 - smooth(68.6, 70, a));
    let tgt;
    const slot = PD_MOUNTS.indexOf(mount);
    if (ship === GUARD0) {
      // 正在射击的目标
      let cur = 'D1';
      for (const p of PD_SHOTS) if (PD_T0 + p.t <= a + 0.25 && (slot < 0 || p.mount === slot)) cur = p.tgt;
      tgt = this.cluster.at(TARGETS[cur].c, a);
    } else tgt = [-760, -30, 420];
    const d = V.sub(tgt, pivot);
    out.yaw = Math.atan2(d[0], d[2]);
    out.pitch = -Math.atan2(d[1], Math.hypot(d[0], d[2]));
    if (ship === GUARD0 && slot >= 0) {
      let last = -1e9;
      for (const p of PD_SHOTS) {
        if (p.mount !== slot) continue;
        const dt = a - (PD_T0 + p.t);
        if (dt >= 0 && PD_T0 + p.t < 68.3) last = Math.max(last, PD_T0 + p.t);
        if (dt >= 0 && dt < 0.035 && PD_T0 + p.t < 68.3) out.flash = 1;
      }
      // 停射后炮口余温缓缓熄灭
      if (!out.flash && last > 0) out.flash = 0.28 * Math.exp(-(a - last) * 1.6);
    }
    return out;
  }

  emit(f, t, flagM) {
    const a = wrap(t);
    if (a < 54.8 || a > 76) return;
    this._beam(f, a, flagM);
    this._pulses(f, a, flagM);
    this._pd(f, a);
    this._missiles(f, a);
    this._booms(f, a);
  }

  // ───────── 光束主炮 ─────────
  _beam(f, a, flagM) {
    if (a < 55.1 || a > 64.8) return;
    const M = M4.xform(flagM, FLAG.muzzle);
    const hitRef = this.meta['ast:A'].hits.beam;
    const hit = this.cluster.at(hitRef, a);
    const dir = V.norm(V.sub(hit, M));
    const charge = smooth(55.2, 57.8, a);
    const fired = a >= BEAM_FIRE;
    // 炮口蓄能光团
    const orbA = a < BEAM_FIRE ? charge : 1 - smooth(62.3, 63.6, a);
    if (orbA > 0) {
      const flick = 1 + 0.12 * Math.sin(a * 43) + 0.07 * Math.sin(a * 71);
      const sz = (a < BEAM_FIRE ? 5 + 22 * charge * charge : 25) * flick;
      Fx.sprite(f.sprites, V.madd(M, [0, 0, 1], 4), sz, BEAM, orbA * 1.9, 0, 1, 0, 0);
      Fx.sprite(f.sprites, V.madd(M, [0, 0, 1], 5), sz * 0.55, BEAM_W, orbA * 1.7, 1, 2, 0, a * 2);
      f.lights.push({ p: V.madd(M, [0, 0, 1], 18), r: 220, c: V.mul([0.2, 0.85, 1.0], orbA * (fired ? 3.6 : 2.8 * charge) * flick) });
      f.lights.push({ p: V.madd(M, [0, 0, 1], -90), r: 130, c: V.mul([0.2, 0.85, 1.0], orbA * charge * 1.8) });
    }
    // 蓄能：向炮口汇聚的光丝
    if (a < BEAM_FIRE + 0.1) {
      const rnd = mulberry32(77);
      for (let i = 0; i < 70; i++) {
        const d = V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.35]);
        const ph = rnd(), sp = 1.3 + rnd() * 1.2;
        const u = fract(ph + (a - 55) * sp * (0.6 + charge));
        const R = 26 + rnd() * 42;
        const r0 = R * (1 - u * u), r1 = R * (1 - Math.max(0, u - 0.12) ** 2);
        const k = charge * Math.sin(u * Math.PI);
        if (k < 0.03) continue;
        Fx.glow(f, V.madd(M, d, r1), V.madd(M, d, r0), 0.25, 1.6, BEAM, k * 1.5, k * 0.6, 0, i, 1);
      }
    }
    if (!fired) return;
    const dt = a - BEAM_FIRE;
    // 起射光环
    for (let k = 0; k < 4; k++) {
      const u = dt - k * 0.13;
      if (u < 0 || u > 1.1) continue;
      const R = 24 + 110 * (1 - Math.exp(-u * 2.6));
      const I = (1 - u / 1.1) ** 2;
      Fx.ring(f, V.madd(M, dir, 8 + k * 30 + u * 60), dir, R, 0.8, 5, BEAM, I * 2.4, I * 0.9, 56, 0.3);
    }
    if (dt < 0.45) Fx.sprite(f.sprites, M, 80, BEAM_W, (1 - dt / 0.45) ** 2 * 1.2, 1, 4, 0, 0.3);
    // 束身
    const full = V.dist(M, hit);
    const head = Math.min(full, dt * 6500);
    const narrow = 1 - smooth(61.7, BEAM_END, a);
    const tailOff = a > BEAM_END - 0.15 ? (a - (BEAM_END - 0.15)) * 2300 : 0;
    const through = smooth(FRACTURE_A - 0.05, 61.6, a) * 190;
    const end = head + (head >= full ? through : 0);
    const P0 = V.madd(M, dir, tailOff), P1 = V.madd(M, dir, end);
    const fade = 1 - smooth(BEAM_END - 0.1, BEAM_END + 0.55, a);
    if (tailOff < end && fade > 0) {
      const puls = 1 + 0.16 * Math.sin(a * 37) + 0.09 * Math.sin(a * 61 + 1);
      const w = (0.25 + 0.75 * narrow) * puls * smooth(0, 0.14, dt);
      Fx.glow(f, P0, P1, 3.8 * w, 13 * w, BEAM, 3.4 * fade, 1.0 * fade, 0.55, 2, 0);
      Fx.glow(f, P0, P1, 1.8 * w, 30 * w, [0.08, 0.45, 0.9], 1.4 * fade, 0.22 * fade, 0.35, 9, 0);
      // 螺旋细纹
      const side = V.norm(V.cross(dir, [0, 1, 0]));
      const up = V.cross(side, dir);
      for (let s = 0; s < 3; s++) {
        let prev = null;
        for (let d = tailOff; d <= end; d += 13) {
          const ang = d * 0.055 - a * 17 + (s * Math.PI * 2) / 3;
          const rr = (9.5 + 2.5 * Math.sin(d * 0.02 - a * 9)) * w;
          const p = V.add(V.madd(M, dir, d), V.add(V.mul(side, Math.cos(ang) * rr), V.mul(up, Math.sin(ang) * rr)));
          if (prev) Fx.glow(f, prev, p, 0.55 * narrow, 2.6, BEAM_W, 1.1 * fade, 0.35 * fade, 0, s, 0);
          prev = p;
        }
      }
      // 沿束前行的脉冲亮节
      for (let k = 0; k < 6; k++) {
        const d = ((dt * 1500 + k * 170) % Math.max(end, 1));
        if (d < tailOff || d > end - 30) continue;
        Fx.glow(f, V.madd(M, dir, d), V.madd(M, dir, d + 30), 4.2 * w, 16 * w, BEAM_W, 1.6 * fade, 0.55 * fade, 0, k, 0);
      }
      // 束身投光
      for (let d = tailOff + 40; d < end; d += 130) {
        f.lights.push({ p: V.madd(M, dir, d), r: 190, c: V.mul([0.18, 0.75, 1.0], 1.6 * w * fade) });
      }
    }
    // 余辉光屑继续向前散去
    if (a > BEAM_END - 0.3) {
      const u = a - (BEAM_END - 0.3);
      const rnd = mulberry32(5150);
      for (let i = 0; i < 90; i++) {
        const s = rnd() * full, ang = rnd() * 6.28, rr = 4 + rnd() * 16;
        const side = V.norm(V.cross(dir, [0, 1, 0])), up = V.cross(side, dir);
        const off = V.add(V.mul(side, Math.cos(ang) * rr * (1 + u)), V.mul(up, Math.sin(ang) * rr * (1 + u)));
        const p = V.add(V.madd(M, dir, s + u * (180 + rnd() * 260)), off);
        const k = Math.max(0, 1 - u / (1.2 + rnd() * 1.2));
        if (k <= 0) continue;
        Fx.glow(f, V.madd(p, dir, -7), p, 0.35, 2.0, BEAM, k * 1.4, k * 0.5, 0, i, 1);
      }
    }
    // 受击点
    if (head >= full && a < 63.2) {
      const k = (1 - smooth(62.4, 63.2, a));
      const H = V.madd(M, dir, full + through);
      const flick = 1 + 0.25 * Math.sin(a * 53) + 0.2 * Math.sin(a * 31);
      Fx.sprite(f.sprites, V.madd(H, dir, -14), 30 * flick, BEAM_W, 1.5 * k, 1, 3, 0, a * 1.7);
      Fx.sprite(f.sprites, V.madd(H, dir, -14), 54, BEAM, 0.3 * k, 0, 0);
      const rnd = mulberry32(888);
      const back = V.mul(dir, -1);
      for (let i = 0; i < 46; i++) {
        const d = V.norm(V.add(back, V.mul([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 2.3)));
        const u = fract(rnd() + a * (1.5 + rnd()));
        const R = 40 + rnd() * 110;
        const p1 = V.madd(H, d, u * R), p0 = V.madd(H, d, Math.max(0, u * R - 14));
        Fx.glow(f, p0, p1, 0.5, 2.6, i % 3 ? [1.0, 0.66, 0.3] : BEAM_W, (1 - u) * 2.6 * k, (1 - u) * 0.8 * k, 0, i, 1);
      }
      f.lights.push({ p: V.madd(H, dir, -40), r: 300, c: V.mul([0.45, 0.85, 1.0], 2.4 * k * flick) });
    }
  }

  // ───────── 脉冲炮台 ─────────
  _gunMuzzle(gi, a, flagM, barrel) {
    const g = PULSE_GUNS[gi];
    const idx = g.kind === 'mount' ? g.i : g.i + FLAG.turretMounts.length;
    const p = gunPos(g);
    const pivot = M4.xform(flagM, p);
    const aim = this.turretAim(a, idx, pivot);
    let m = M4.translate(pivot);
    m = M4.mul(m, M4.rotY(aim.yaw));
    m = M4.mul(m, M4.rotX(aim.pitch));
    return M4.xform(m, [barrel * 5, 0.5, 38]);
  }

  _pulses(f, a, flagM) {
    if (a < PULSE_T0 - 0.1 || a > PULSE_T0 + 9) return;
    const hits = this.meta['ast:B'].hits;
    for (let i = 0; i < PULSE.length; i++) {
      const p = PULSE[i];
      const t0 = PULSE_T0 + p.t;
      const dt = a - t0;
      if (dt < -0.12 || dt > 4.5) continue;
      const barrel = i % 2 ? 1 : -1;
      const src = this._gunMuzzle(p.gun, t0, flagM, barrel);
      // 发射前短促聚光
      if (dt < 0) {
        Fx.sprite(f.sprites, src, 9 * (1 + dt / 0.12), PULSEC, 1.6 * (1 + dt / 0.12), 0, i);
        continue;
      }
      const hr = hits[i];
      const travel = 1.3;
      const dst = this.cluster.at(hr, t0 + travel);
      const dist = V.dist(src, dst);
      const dir = V.norm(V.sub(dst, src));
      const d = dt * PULSE_SPEED;
      if (dt < 0.14) {
        const k = 1 - dt / 0.14;
        Fx.sprite(f.sprites, src, 11, [0.3, 0.58, 1.0], k * 1.7, 1, i, 0, i);
        f.lights.push({ p: V.madd(src, dir, 8), r: 70, c: V.mul([0.3, 0.55, 1.0], k * 3.6) });
      }
      const tArr = dist / PULSE_SPEED;
      if (dt < tArr) {
        const head = V.madd(src, dir, d);
        const tail = V.madd(src, dir, Math.max(0, d - 105));
        const mid = V.madd(src, dir, Math.max(0, d - 22));
        Fx.glow(f, tail, head, 0.55, 5.2, PULSEC, 0.9, 0.75, 0, i, 1);
        Fx.glow(f, mid, head, 1.35, 8.5, [0.26, 0.55, 1.0], 3.4, 0.8, 0, i, 0);
        if (i % 3 === 0) f.lights.push({ p: head, r: 90, c: [0.5, 0.9, 2.2] });
      } else {
        const age = dt - tArr;
        const at = this.cluster.at(hr, a);
        const off = V.madd(at, dir, -6);
        Fx.explosion(f, off, age, 19 + (i % 5) * 2.5, i + 11, {
          tint: [0.55, 0.75, 1.0], fire: i % 3 === 0, fireDur: 0.8, sparks: 8, smoke: i % 4 === 0, ring: i % 2 === 0, ringCol: [0.45, 0.65, 1.0], flash: 1.0, light: i % 3 === 0, lightK: 1.4,
        });
      }
    }
  }

  // ───────── 近防炮 ─────────
  _pd(f, a) {
    if (a < PD_T0 - 0.1 || a > 70) return;
    const gs = shipState(GUARD0, a);
    const gm = M4.compose(gs.p, gs.yaw, gs.pitch, gs.roll);
    for (let i = 0; i < PD_SHOTS.length; i++) {
      const p = PD_SHOTS[i];
      const t0 = PD_T0 + p.t;
      const dt = a - t0;
      if (dt < 0 || dt > 2.2 || t0 > 68.3) continue;
      const mt = GUARD.pdMounts[PD_MOUNTS[p.mount]];
      const pivot = M4.xform(gm, [mt[0], mt[1] + 3, mt[2]]);
      const hr = this.meta['ast:' + p.tgt].hits[i];
      const dst = this.cluster.at(hr, t0 + 0.34);
      const dir = V.norm(V.sub(dst, pivot));
      const side = V.norm(V.cross(dir, [0, 1, 0]));
      const src = V.madd(V.madd(pivot, dir, 20), side, i % 2 ? 2 : -2);
      const dist = V.dist(src, dst);
      const d = dt * PD_SPEED;
      if (dt < 0.06) {
        Fx.sprite(f.sprites, src, 6, PDC, 2.6, 1, i, 0, i * 1.3);
        f.lights.push({ p: src, r: 55, c: [3.4, 2.0, 0.6] });
      }
      if (d < dist) {
        const head = V.madd(src, dir, d), tail = V.madd(src, dir, Math.max(0, d - 16));
        Fx.glow(f, tail, head, 0.34, 1.35, PDC, 3.8, 0.55, 0, i, 1);
      } else {
        const age = dt - dist / PD_SPEED;
        if (age < 0.6 && t0 + 0.34 < BREAK_D[p.tgt] + 0.3) {
          Fx.explosion(f, this.cluster.at(hr, a), age, 6.5, i + 300, {
            tint: [1.0, 0.78, 0.45], fire: false, sparks: 5, smoke: i % 6 === 0, ring: false, flash: 2.6, light: i % 4 === 0, lightK: 3,
          });
        }
      }
    }
    // 另一艘近卫舰向外侧扫射（远处点射节奏）
    const g1 = shipState(GUARD1, a);
    const g1m = M4.compose(g1.p, g1.yaw, g1.pitch, g1.roll);
    const rnd = mulberry32(99);
    for (let b = 0; b < 16; b++) {
      for (let k = 0; k < 4; k++) {
        const jx = rnd() - 0.5, jy = rnd() - 0.5;
        const t0 = 65.1 + b * 0.21 + k * 0.05;
        const dt = a - t0;
        if (dt < 0 || dt > 0.8) continue;
        const mt = GUARD.pdMounts[b % 2 ? 1 : 5];
        const src = M4.xform(g1m, [mt[0] - 14, mt[1] + 4, mt[2]]);
        const dir = V.norm(V.sub([-900 + jx * 90, -40 + jy * 70, 520], src));
        const d = dt * PD_SPEED;
        Fx.glow(f, V.madd(src, dir, Math.max(0, d - 15)), V.madd(src, dir, d), 0.36, 1.4, PDC, 3.2, 0.5, 0, b, 1);
        if (dt < 0.05) Fx.sprite(f.sprites, src, 6, PDC, 2.2, 1, b, 0, b);
      }
    }
  }

  // ───────── 导弹 ─────────
  _missilePaths() {
    const hits = this.meta['ast:C'].hits;
    const rnd = mulberry32(246);
    this.missiles = MISSILES.map((m, i) => {
      const ship = MSHIPS[m.ship];
      const t0 = MISSILE_T0 + m.t;
      const st = shipState(ship, t0);
      const sm = M4.compose(st.p, st.yaw, st.pitch, st.roll);
      const start = M4.xform(sm, [m.tube[0], m.tube[1], m.tube[2] + 4]);
      const ignite = t0 + 0.42;
      const p0 = V.add(start, [Math.sign(m.tube[0]) * 9, 3, 52]);
      const flight = 2.15 + rnd() * 0.45;
      const hit = hits[i];
      const impact = ignite + flight;
      const end = this.cluster.at(hit, impact);
      const p1 = V.add(p0, [Math.sign(m.tube[0]) * 70 + m.bend[0], m.bend[1] * 1.1, 260]);
      const p2 = V.add(end, [m.bend[0] * 0.9, m.bend[1] * 0.55, -300]);
      return { t0, ignite, impact, flight, start, p0, p1, p2, end, hit, seed: rnd() * 10, i };
    });
  }

  missilePos(m, t) {
    if (t < m.ignite) {
      const u = clamp((t - m.t0) / (m.ignite - m.t0));
      return V.lerp(m.start, m.p0, u * (2 - u));
    }
    let u = clamp((t - m.ignite) / m.flight);
    u = u * (0.35 + 0.65 * u);
    const v = 1 - u;
    const b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
    return [
      b0 * m.p0[0] + b1 * m.p1[0] + b2 * m.p2[0] + b3 * m.end[0],
      b0 * m.p0[1] + b1 * m.p1[1] + b2 * m.p2[1] + b3 * m.end[1],
      b0 * m.p0[2] + b1 * m.p1[2] + b2 * m.p2[2] + b3 * m.end[2],
    ];
  }

  _missiles(f, a) {
    if (a < MISSILE_T0 || a > 76) return;
    const verts = [], ranges = [];
    const cam = f.camera.eye;
    for (const m of this.missiles) {
      if (a < m.t0) continue;
      const flying = a < m.impact;
      if (flying) {
        const p = this.missilePos(m, a);
        const q = this.missilePos(m, a + 0.03);
        let d = V.sub(q, p);
        if (V.len(d) < 0.05 || a < m.ignite) d = [0, 0, 1];
        d = V.norm(d);
        const yaw = Math.atan2(d[0], d[2]), pitch = -Math.asin(clamp(d[1], -1, 1));
        const mat = M4.compose(p, yaw, pitch, a * 2 + m.i);
        f.draws.push({ model: 'missile', matrix: mat, engine: a > m.ignite ? 1.6 : 0, occ: 0, castShadow: false });
        if (a >= m.ignite) {
          const age = a - m.ignite;
          const tail = V.madd(p, d, -9);
          Fx.sprite(f.sprites, tail, 10 + (age < 0.18 ? (1 - age / 0.18) * 22 : 0), [1.0, 0.62, 0.22], 2.6, 1, m.i, 0, a * 9 + m.i);
          Fx.glow(f, V.madd(tail, d, -26), tail, 1.3, 6, [1.0, 0.55, 0.16], 3.6, 1.0, 0.5, m.i, 1);
          f.lights.push({ p: tail, r: age < 0.2 ? 150 : 90, c: V.mul([1.0, 0.55, 0.2], age < 0.2 ? 6 : 2.4) });
        }
      } else {
        const age = a - m.impact;
        const at = this.cluster.at(m.hit, a);
        const big = m.i % 4 === 0;
        Fx.explosion(f, at, age, big ? 34 : 21, m.i + 500, { fireDur: big ? 2.0 : 1.4, sparks: big ? 24 : 12, smoke: m.i % 2 === 0, flash: 1.8, lightK: big ? 4.5 : 3, light: m.i % 2 === 0 });
      }
      // 尾迹
      const from = Math.max(m.ignite, a - 4.4), to = Math.min(a, m.impact);
      if (to - from < 0.04) continue;
      const n = Math.max(3, Math.ceil((to - from) / 0.05));
      const start = verts.length / 7;
      let along = 0, prev = null, prevS = null;
      for (let k = 0; k <= n; k++) {
        const tt = from + ((to - from) * k) / n;
        const p = this.missilePos(m, tt);
        // 限幅中心差分：终点处仍有稳定的切向
        const d = V.norm(V.sub(this.missilePos(m, Math.min(tt + 0.03, m.impact)), this.missilePos(m, Math.max(tt - 0.03, m.ignite))));
        if (prev) along += V.dist(prev, p);
        prev = p;
        const age = a - tt;
        const view = V.norm(V.sub(cam, p));
        let s = V.cross(d, view);
        const face = V.len(s);                 // 顺着尾迹看时收窄，避免扇形拉片
        s = face < 1e-4 ? (prevS || [1, 0, 0]) : V.norm(s);
        if (prevS && V.dot(s, prevS) < 0) s = V.mul(s, -1);
        prevS = s;
        const wig = Math.sin(along * 0.03 + m.seed * 3 + age * 2) * age * 3.4;
        const wid = (2.2 + Math.pow(age, 0.62) * 12.5) * clamp(face * 1.6, 0.2, 1);
        const c = V.add(V.madd(p, s, wig), [0, age * Math.min(age, 2.6) * 0.9, 0]);
        const l = V.madd(c, s, wid), r = V.madd(c, s, -wid);
        verts.push(l[0], l[1], l[2], -1, age, along, m.seed, r[0], r[1], r[2], 1, age, along, m.seed);
      }
      ranges.push([start, verts.length / 7 - start]);
    }
    if (ranges.length) f.ribbons = { data: new Float32Array(verts), ranges };
  }

  // ───────── 陨石爆裂 ─────────
  _booms(f, a) {
    const ev = [];
    const ha = this.meta['ast:A'].hits.beam;
    ev.push([FRACTURE_A, ha, 44, 1, { fireDur: 1.6, sparks: 40, flash: 1.4, lightK: 2.6, tint: [0.75, 0.95, 1.0] }]);
    ev.push([FRACTURE_A + 0.22, V.add(TARGETS.A.c, [30, 40, -40]), 36, 2, { fireDur: 1.6, sparks: 22, flash: 1.2, lightK: 2.2 }]);
    ev.push([FRACTURE_A + 0.5, V.add(TARGETS.A.c, [-50, -30, 10]), 30, 3, { fireDur: 1.4, sparks: 18, flash: 1.2, lightK: 2, ring: false }]);
    ev.push([FRACTURE_C, V.add(TARGETS.C.c, [20, 0, -40]), 60, 4, { fireDur: 2.4, sparks: 60, flash: 1.4, lightK: 2.8 }]);
    ev.push([FRACTURE_C + 0.2, V.add(TARGETS.C.c, [-40, 36, -20]), 40, 5, { fireDur: 1.9, sparks: 20, flash: 1.2, lightK: 2 }]);
    ev.push([FRACTURE_C + 0.42, V.add(TARGETS.C.c, [36, -34, 20]), 42, 6, { fireDur: 1.9, sparks: 20, flash: 1.2, lightK: 2, ring: false }]);
    for (const [k, tb] of Object.entries(BREAK_D)) ev.push([tb, TARGETS[k].c, 20, k.charCodeAt(1), { fireDur: 0.9, sparks: 12, lightK: 3 }]);
    for (let p = 2; p <= 8; p += 2) {
      const ct = this.meta['ast:B'].centers[p - 1];
      ev.push([63.45 + (p - 2) * 0.36, V.add(TARGETS.B.c, [ct[0], ct[1], ct[2]]), 30, p + 20, { fireDur: 1.1, sparks: 10, ring: false, tint: [0.6, 0.8, 1.0] }]);
    }
    for (const [t0, p, size, seed, opt] of ev) {
      const age = a - t0;
      if (age < 0 || age > 4.5) continue;
      Fx.explosion(f, this.cluster.at(p, a), age, size, seed, opt);
    }
  }
}
