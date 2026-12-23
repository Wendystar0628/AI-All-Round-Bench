// 陨石群：随舰队前进整体后移；目标岩体按裂面分块飞散；实体碎块由 GPU 解析运动
import { M4, V, lerp, smooth, mulberry32, fract } from '../core/math.js';
import { DURATION as T } from './camera.js';
import { wrap } from './fleet.js';
import { TARGETS, PULSE, PD_SHOTS } from './battle.js';
import { MAT } from '../voxel/materials.js';

export const FRACTURE_A = 60.2;
export const FRACTURE_C = 71.15;
export const BREAK_B = (part) => 63.45 + (part - 2) * 0.36;
export const BREAK_D = { D1: 66.25, D2: 66.95, D3: 67.55 };
// 岩体背光面保留可读层次（仅陨石使用的环境补光）
const ROCK_AMB = [[0.17, 0.19, 0.29], [0.13, 0.085, 0.085]];

// 相对接近速度（体素/秒），按一轮周期取值：开场仍处于上一次加速的高速滑行段
function speed(t) {
  const u = ((t % T) + T) % T;
  if (u < 8) return lerp(540, 42, smooth(0, 7, u));
  if (u < 54) return 42;
  if (u < 57) return lerp(42, 14, smooth(54, 57, u));
  if (u < 73) return 14;
  if (u < 76) return lerp(14, 64, smooth(73, 76, u));
  if (u < 82) return lerp(64, 540, smooth(76, 82, u));
  return 540;
}

export class Cluster {
  constructor(renderer, meta) {
    this.R = renderer;
    this.meta = meta;
    // 位移积分表 τ ∈ [-100, 200]
    this.t0 = -100;
    const n = 300 * 40;
    this.tab = new Float64Array(n + 1);
    let acc = 0;
    for (let i = 0; i <= n; i++) {
      this.tab[i] = acc;
      acc -= speed(this.t0 + (i + 0.5) / 40) / 40;
    }
    this.ref = this._raw(61);
    this._rocks();
    this._chunks();
    this._debris();
  }
  _raw(t) {
    const a = (t - this.t0) * 40, i = Math.max(0, Math.min(this.tab.length - 2, Math.floor(a)));
    return lerp(this.tab[i], this.tab[i + 1], a - i);
  }
  // 参考时刻(61s)之后的 z 位移
  dz(tau) { return this._raw(tau) - this.ref; }

  // 目标上一点（参考坐标）在 τ 时的位置
  at(p, tau) { return [p[0], p[1], p[2] + this.dz(tau)]; }
  hit(key, id) { return this.meta['ast:' + key].hits[id]; }

  _rocks() {
    const rnd = mulberry32(4242);
    const rocks = [];
    const push = (p, v) => rocks.push({
      p, v, axis: V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), w: (rnd() - 0.5) * (v > 3 ? 0.08 : 0.3), ph: rnd() * 6.28,
    });
    // 目标周围夹杂的中小岩块
    const near = [
      [[190, -110, 1330], 4], [[-175, 130, 1500], 5], [[230, 40, 1640], 0], [[-240, -150, 1240], 0], [[90, 190, 1560], 1],
      [[-90, -200, 1600], 4], [[570, 250, 1330], 1], [[260, 290, 1060], 2], [[-620, 70, 1210], 4], [[-300, 110, 1430], 1],
      [[-540, -180, 1520], 0], [[130, -80, 1180], 3], [[-120, 60, 1150], 3], [[280, -200, 1500], 2], [[650, -90, 1520], 5],
      [[-700, -40, 1620], 5], [[420, -10, 1420], 3], [[-200, 260, 1850], 4], [[170, 350, 1960], 5], [[-60, -60, 1950], 0],
      [[520, -240, 1720], 4], [[-820, 220, 1500], 2], [[760, 330, 1780], 4], [[30, 320, 1700], 0],
    ];
    near.forEach(([p, v]) => push(p, v));
    // 外围散布（避开编队航道）
    for (let i = 0; i < 110; i++) {
      let p;
      for (;;) {
        p = [(rnd() - 0.5) * 3600, (rnd() - 0.5) * 1500, 1000 + rnd() * 2100];
        const lateral = Math.hypot(p[0], p[1] * 1.6);
        if (lateral > 620) break;
      }
      const r = rnd();
      push(p, r < 0.3 ? 3 : r < 0.55 ? 2 : r < 0.75 ? 1 : r < 0.9 ? 0 : r < 0.97 ? 4 : 5);
    }
    this.rocks = rocks;
  }

  _chunks() {
    const rnd = mulberry32(818);
    this.chunkMotion = {};
    for (const key of Object.keys(TARGETS)) {
      const m = this.meta['ast:' + key];
      const c = TARGETS[key].c;
      this.chunkMotion[key] = m.centers.map((ct, i) => {
        const part = i + 1;
        const local = [ct[0], ct[1], ct[2]];
        const dir = V.norm([local[0] + (rnd() - 0.5) * 20, local[1] + (rnd() - 0.5) * 20, local[2] + (rnd() - 0.5) * 20]);
        const world = V.add(c, local);
        const axisDir = V.norm([world[0] || 1, world[1], 0]);
        let tb = Infinity, sp = 0, push = 0, w = 0;
        if (key === 'A') {
          tb = FRACTURE_A;
          const small = i >= 4;
          sp = small ? 40 + rnd() * 30 : 17 + rnd() * 7;
          push = small ? 30 : 27;
          w = small ? 0.5 + rnd() * 0.6 : 0.045 + rnd() * 0.05;
        } else if (key === 'B') {
          if (i === 0) { tb = 66.0; sp = 3; push = 17; w = 0.035; }
          else { tb = BREAK_B(part); sp = 36 + rnd() * 34; push = 14; w = 0.4 + rnd() * 0.8; }
        } else if (key === 'C') {
          tb = FRACTURE_C + (i === 3 ? 0 : i * 0.05);
          sp = i >= 3 ? 46 + rnd() * 20 : 20 + rnd() * 8;
          push = 30;
          w = i >= 3 ? 0.35 : 0.06 + rnd() * 0.06;
        } else {
          tb = BREAK_D[key];
          sp = 16 + rnd() * 16; push = 8; w = 0.6 + rnd();
        }
        const v = V.add(V.mul(dir, sp), V.mul(axisDir, push));
        const axis = V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
        return { part, centroid: local, tb, v, w, axis };
      });
    }
  }

  // 实体碎块批次
  _debris() {
    const rnd = mulberry32(2718);
    const list = [];
    const mats = [MAT.ROCK, MAT.ROCK, MAT.ROCK2, MAT.ROCKD, MAT.ORE];
    const burst = (p, t0, n, spread, spd, sizes, heat, bias = [0, 0, 0], life = 40) => {
      for (let i = 0; i < n; i++) {
        const d = V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
        const s = rnd();
        const size = sizes[Math.floor(s * s * sizes.length)];
        const sp = spd * (0.25 + rnd() * rnd() * 1.6);
        list.push({
          p: V.add(p, V.mul(d, rnd() * spread)), t0: t0 + rnd() * 0.12,
          v: V.add(V.mul(d, sp), V.mul(bias, 0.3 + rnd())), size,
          axis: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], w: (rnd() - 0.5) * 5,
          mat: mats[Math.floor(rnd() * mats.length)], life: life * (0.6 + rnd() * 0.4), heat: heat * (0.3 + rnd() * 0.9), drag: 1.2 + rnd() * 1.5,
        });
      }
    };
    const rel = (key, id) => this.hit(key, id);
    // A：主炮命中期间持续喷出 + 断裂大爆发
    const ha = rel('A', 'beam');
    for (let k = 0; k < 22; k++) burst(ha, 58.2 + k * 0.09, 14, 12, 90, [1, 1, 2, 3], 1.4, [0, 0, -70]);
    burst(ha, FRACTURE_A, 420, 46, 120, [1, 1, 2, 2, 3, 4, 6], 1.3, [0, 0, -30]);
    burst(TARGETS.A.c, FRACTURE_A + 0.05, 520, 100, 70, [1, 1, 2, 3, 5], 0.9);
    for (let k = 0; k < 14; k++) burst(V.add(ha, [0, 0, 60 + k * 12]), FRACTURE_A + 0.3 + k * 0.13, 10, 20, 60, [1, 2, 3], 1.1, [0, 0, -40]);
    // B：脉冲弹逐发崩落
    PULSE.forEach((p, i) => {
      const h = rel('B', i);
      if (!h) return;
      const ti = 61.2 + p.t + V.dist(h, TARGETS.B.c) * 0 + 1.3;
      if (ti > 68) return;
      burst(h, ti, 9, 5, 52, [1, 2, 2, 3, 4], 0.9, V.mul(V.norm(V.sub(h, TARGETS.B.c)), 46));
    });
    for (let part = 2; part <= 8; part++) {
      const ct = this.meta['ast:B'].centers[part - 1];
      burst(V.add(TARGETS.B.c, [ct[0], ct[1], ct[2]]), BREAK_B(part), 60, 24, 55, [1, 1, 2, 3], 0.8);
    }
    // C：导弹爆裂
    burst(TARGETS.C.c, FRACTURE_C, 620, 90, 105, [1, 1, 2, 2, 3, 5, 7], 1.1);
    this.meta['ast:C'].centers.forEach((ct) => burst(V.add(TARGETS.C.c, [ct[0] * 0.6, ct[1] * 0.6, ct[2] * 0.6]), FRACTURE_C + 0.25, 60, 26, 70, [1, 2, 3, 4], 1.0));
    // D：近防细屑
    PD_SHOTS.forEach((p, i) => {
      const h = rel(p.tgt, i);
      const ti = 64.9 + p.t + 0.34;
      if (!h || ti > BREAK_D[p.tgt] + 0.4 || i % 2) return;
      burst(h, ti, 3, 1.5, 34, [1], 1.0, V.mul(V.norm(V.sub(h, TARGETS[p.tgt].c)), 26), 12);
    });
    for (const k of ['D1', 'D2', 'D3']) burst(TARGETS[k].c, BREAK_D[k], 90, 16, 52, [1, 1, 1, 2, 3], 0.9);
    this.batch = this.R.makeDebris(list);
  }

  _instance(f, tau, fade) {
    const dz = this.dz(tau);
    const cam = f.camera;
    const fog = fade < 1 ? [0.006, 0.008, 0.018, (1 - fade) * (1 - fade) * 0.004 + (1 - fade) * 0.0006] : null;
    // 目标岩体
    for (const key of Object.keys(TARGETS)) {
      const c = TARGETS[key].c;
      const base = [c[0], c[1], c[2] + dz];
      if (V.dist(cam.eye, base) > 9000) continue;
      const motions = this.chunkMotion[key];
      const extra = this.targetFx(key, tau);
      for (const m of motions) {
        const dt = tau - m.tb;
        let mat = M4.translate(base);
        if (dt > 0) {
          const d = dt * 0.62 + (1 - Math.exp(-2.2 * dt)) * 0.75;
          mat = M4.translate(V.add(base, V.mul(m.v, d)));
          const ang = m.w * (dt + (1 - Math.exp(-2.2 * dt)) * 0.5);
          mat = M4.mul(mat, M4.translate(m.centroid));
          mat = M4.mul(mat, rotAxis(m.axis, ang));
          mat = M4.mul(mat, M4.translate([-m.centroid[0], -m.centroid[1], -m.centroid[2]]));
        }
        const heat = dt > -0.05 ? smooth(-0.05, 0.08, dt) * Math.exp(-Math.max(dt, 0) * 0.33) : 0;
        const d2 = { model: 'ast:' + key, part: m.part, matrix: mat, amb: ROCK_AMB, crack: extra.crack, heat: Math.max(heat, extra.heat), hot: extra.hot, hotAmt: extra.hotAmt };
        if (fog) d2.fog = fog;
        f.draws.push(d2);
      }
    }
    // 背景岩块
    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      const p = [r.p[0], r.p[1], r.p[2] + dz];
      const dv = V.sub(p, cam.eye);
      const d = V.len(dv);
      if (d > 7000) continue;
      if (V.dot(dv, cam.fwd) < -250) continue;
      let mat = M4.translate(p);
      mat = M4.mul(mat, rotAxis(r.axis, r.ph + r.w * tau));
      const d2 = { model: 'rock:' + r.v, matrix: mat, amb: ROCK_AMB, castShadow: d < 1400 };
      if (fog) d2.fog = fog;
      f.draws.push(d2);
    }
  }

  targetFx(key, t) {
    const o = this.meta['ast:' + key].origin;
    const g = (w) => [w[0] - TARGETS[key].c[0] - o[0], w[1] - TARGETS[key].c[1] - o[1], w[2] - TARGETS[key].c[2] - o[2]];
    const out = { crack: [0, 0, 0, 0], heat: 0, hot: [0, 0, 0, 1], hotAmt: 0 };
    if (key === 'A') {
      const h = g(this.hit('A', 'beam'));
      const r = smooth(58.15, 60.25, t) * 120 + smooth(59.6, 61.4, t) * 190;
      out.crack = [...h, t > 58.15 ? r : 0];
      out.heat = smooth(58.1, 58.8, t) * Math.exp(-Math.max(0, t - 60.4) * 0.3);
      if (t > 57.9 && t < 63.6) {
        out.hot = [...h, lerp(22, 66, smooth(58, 60.2, t))];
        out.hotAmt = smooth(57.95, 58.4, t) * (1 - smooth(61.2, 63.0, t)) * (t > FRACTURE_A ? 0.3 : 0.9);
      }
    } else if (key === 'B') {
      const h = g([TARGETS.B.c[0] - 30, TARGETS.B.c[1] - 24, TARGETS.B.c[2] - 90]);
      const r = smooth(62.6, 65.9, t) * 175;
      out.crack = [...h, t > 62.6 ? r : 0];
      out.heat = smooth(62.6, 63.2, t) * Math.exp(-Math.max(0, t - 65.8) * 0.45);
      // 最近一发命中处的灼点
      let best = -1, bt = -1e9;
      for (let i = 0; i < PULSE.length; i++) {
        const ti = 61.2 + PULSE[i].t + 1.3;
        if (ti <= t && ti > bt && this.hit('B', i)) { bt = ti; best = i; }
      }
      if (best >= 0 && t - bt < 0.8) { out.hot = [...g(this.hit('B', best)), 22]; out.hotAmt = Math.exp(-(t - bt) * 6) * 0.9; }
    } else if (key === 'C') {
      const h = g([TARGETS.C.c[0] + 40, TARGETS.C.c[1], TARGETS.C.c[2] - 80]);
      const r = smooth(69.7, FRACTURE_C + 0.1, t) * 260;
      out.crack = [...h, t > 69.7 ? r : 0];
      out.heat = smooth(69.7, 70.2, t) * Math.exp(-Math.max(0, t - FRACTURE_C) * 0.32);
      if (t > 69.4 && t < 73) { out.hot = [...h, lerp(30, 90, smooth(69.6, 71.2, t))]; out.hotAmt = smooth(69.45, 70.2, t) * (1 - smooth(71.2, 72.6, t)) * 0.2; }
    } else {
      const tb = BREAK_D[key];
      out.crack = [...g(TARGETS[key].c), smooth(65.3, tb, t) * 40];
      out.heat = smooth(65.3, tb, t) * Math.exp(-Math.max(0, t - tb) * 0.8) * 0.8;
    }
    return out;
  }

  emit(f, t) {
    const tau = wrap(t);
    // 当前一轮
    this._instance(f, tau, 1);
    // 上一轮的残骸（继续向后退去）
    if (tau < 14) this._instance(f, tau + T, 1);
    // 下一轮的新陨石群从远方暗处显现
    if (tau > 74) this._instance(f, tau - T, smooth(74, T - 0.2, tau));
    // 碎块
    for (const tt of [tau, tau + T]) {
      if (tt !== tau && tau > 16) continue;
      if (tt === tau && tau < 57.8) continue;
      const dz = this.dz(tt);
      f.debris.push({ batch: this.batch, offset: [0, 0, dz], time: tt, center: [0, 0, 1300 + dz], radius: 1600 });
    }
  }
}

export function rotAxis(a, t) {
  const c = Math.cos(t), s = Math.sin(t), ic = 1 - c;
  const [x, y, z] = a;
  return new Float32Array([
    c + x * x * ic, y * x * ic + z * s, z * x * ic - y * s, 0,
    x * y * ic - z * s, c + y * y * ic, z * y * ic + x * s, 0,
    x * z * ic + y * s, y * z * ic - x * s, c + z * z * ic, 0,
    0, 0, 0, 1,
  ]);
}
