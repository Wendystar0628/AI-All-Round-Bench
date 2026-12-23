// 四处舱内空间的装置动态、局部照明与体积光
import { M4, V, lerp, smooth, mulberry32, fract } from '../core/math.js';
import { FLAG } from '../layout.js';
import { PORTALS } from '../models/gallery.js';
import { CORE_LEVELS } from '../models/core.js';
import { HANGAR_ORIGIN } from './boats.js';
import { spread, wrap } from './fleet.js';
import { Fx } from './fx.js';

const TAU = Math.PI * 2;

export class Interiors {
  constructor() {
    const rnd = mulberry32(64);
    this.motes = [];
    for (let i = 0; i < 260; i++) this.motes.push([rnd(), rnd(), rnd(), rnd()]);
  }

  // ───────── 机库（嵌入旗舰右舷舷舱） ─────────
  hangar(f, t, flagP) {
    const O = V.add(HANGAR_ORIGIN, flagP);
    const P = (p) => V.add(O, p);
    const m = M4.translate(O);
    const amb = [[0.050, 0.068, 0.100], [0.030, 0.034, 0.046]];
    f.draws.push({ model: 'hangar', matrix: m, interior: 1, amb, emit: 0.78, castShadow: V.dist(f.camera.eye, P([0, 30, 180])) < 500 });
    const d = V.dist(f.camera.eye, P([0, 30, 180]));
    if (d > 1500) return;
    // 灯光：顶灯、桥下灯、导引地灯、远端光缝
    for (let z = 34; z < 350; z += 62) f.lights.push({ p: P([0, 54, z]), r: 76, c: [1.25, 1.35, 1.5] });
    for (const z of [90, 182, 300]) f.lights.push({ p: P([0, 35, z]), r: 52, c: [1.6, 1.45, 1.15] });
    for (let z = 20; z < 340; z += 80) { f.lights.push({ p: P([17, 6, z]), r: 34, c: [0.15, 1.0, 1.25] }); f.lights.push({ p: P([-17, 6, z]), r: 34, c: [0.15, 1.0, 1.25] }); }
    f.lights.push({ p: P([0, 24, 338]), r: 130, c: [1.3, 3.4, 4.0] });
    f.lights.push({ p: P([0, 44, 222]), r: 60, c: [2.4, 1.2, 0.4] });
    f.lights.push({ p: P([0, 16, 8]), r: 60, c: [0.8, 1.3, 1.6] });
    if (f.shot === 'hangar') {
      f.volumes.push({ p: P([0, 26, 346]), r: 60, c: [0.020, 0.055, 0.070] });
      for (const z of [90, 182, 300]) f.volumes.push({ p: P([0, 34, z]), r: 34, c: [0.035, 0.030, 0.022] });
      // 浮尘
      for (const s of this.motes) {
        const q = P([(s[0] - 0.5) * 70, 4 + s[1] * 50, fract(s[2] + t * 0.006 * (s[3] - 0.5)) * 340 + 4]);
        if (V.dist(f.camera.eye, q) > 180 || V.dist(f.camera.eye, q) < 6) continue;
        Fx.glow(f, q, V.add(q, [0, 0.05, 0]), 0.06, 0.45, [0.6, 0.8, 1.0], 0.28, 0.08);
      }
    }
    // 维修臂上的焊光
    for (const [x, y, z, k] of [[18, 9, 62, 0], [-18, 9, 142, 1], [18, 9, 202, 2], [-18, 9, 262, 3]]) {
      const on = Math.sin(t * 2.1 + k * 2.3) > 0.45 ? 1 : 0;
      if (!on) continue;
      const fl = 0.5 + 0.5 * Math.abs(Math.sin(t * 41 + k));
      const p = P([x, y, z]);
      Fx.sprite(f.sprites, p, 3.4, [0.5, 0.85, 1.0], 2.2 * fl, 1, k, 0, t * 7);
      f.lights.push({ p, r: 26, c: [1.2 * fl, 2.0 * fl, 2.6 * fl] });
      for (let i = 0; i < 6; i++) {
        const u = fract(t * 2.4 + i * 0.17 + k);
        const q = V.add(p, [Math.sin(i * 7.1) * u * 6, -u * u * 9 + Math.sin(i) * u * 2, Math.cos(i * 4.3) * u * 6]);
        Fx.glow(f, V.add(q, [0, 0.8, 0]), q, 0.08, 0.5, [1.0, 0.7, 0.35], (1 - u) * 2, (1 - u) * 0.6, 0, i, 1);
      }
    }
  }

  // ───────── 舰桥（嵌入上层建筑） ─────────
  bridge(f, t, flagP, active) {
    const O = V.add(FLAG.bridgeOrigin, flagP);
    const P = (p) => V.add(O, p);
    const d = V.dist(f.camera.eye, P([0, 30, 0]));
    if (d > 900 && !active) return;
    const amb = [[0.058, 0.076, 0.112], [0.032, 0.038, 0.054]];
    f.draws.push({ model: 'bridge', matrix: M4.translate(O), interior: 1, amb, occ: 0.85, emit: 0.55, castShadow: active });
    const pulse = 0.92 + 0.08 * Math.sin(t * 2.4);
    f.lights.push({ p: P([0, 20, 0]), r: 66, c: V.mul([0.2, 0.95, 1.2], 1.9 * pulse) });
    f.lights.push({ p: P([0, 40, 0]), r: 42, c: [0.9, 1.2, 1.4] });
    f.lights.push({ p: P([0, 34, 56]), r: 80, c: [0.55, 0.75, 1.3] });
    for (const z of [-44, -14, 16, 44]) for (const x of [-26, 26]) f.lights.push({ p: P([x, 46, z]), r: 40, c: [0.95, 0.85, 0.65] });
    for (const s of [1, -1]) {
      for (const z of [-32, 16]) f.lights.push({ p: P([s * 46, 24, z]), r: 34, c: [0.14, 0.85, 1.0] });
      f.lights.push({ p: P([s * 56, 40, 0]), r: 38, c: [1.1, 0.75, 0.35] });
      f.lights.push({ p: P([s * 26, 4, 36]), r: 30, c: [0.15, 0.8, 1.1] });
      f.lights.push({ p: P([s * 40, 6, -30]), r: 30, c: [0.9, 0.55, 0.2] });
    }
    f.lights.push({ p: P([0, 6, -46]), r: 40, c: [0.3, 0.75, 1.0] });
    if (!active) return;
    this._holo(f, t, P);
    f.volumes.push({ p: P([0, 18, 0]), r: 26, c: [0.010, 0.050, 0.062] });
    f.volumes.push({ p: P([0, 32, 62]), r: 44, c: [0.008, 0.016, 0.034] });
    // 全息投射光柱
    Fx.glow(f, P([0, 10.5, 0]), P([0, 28, 0]), 0.4, 6, [0.12, 0.7, 0.95], 0.08, 0.05, 0.35, 3, 0);
    for (let k = 0; k < 3; k++) {
      const u = fract(t * 0.35 + k / 3);
      Fx.ring(f, P([0, 11 + u * 18, 0]), [0, 1, 0], 7 + u * 14, 0.08, 0.4, [0.2, 0.85, 1.0], (1 - u) * 0.5, (1 - u) * 0.15, 40);
    }
  }

  _holo(f, t, P0) {
    // 整组投影向来人一侧仰起，编队的平面布局从舷侧平台就能读清
    const TILT = 0.34, ct = Math.cos(TILT), st = Math.sin(TILT);
    const P = (p) => P0([p[0], 25 + (p[1] - 25) * ct + p[2] * st, -(p[1] - 25) * st + p[2] * ct]);
    const push = (model, p, yaw = 0, alpha = 1, flat = false) => {
      const w = flat ? P0(p) : P(p);
      // 镜头从投影件旁掠过时淡出，避免近处大块半透明体糊住舷窗
      alpha *= smooth(16, 34, V.dist(f.camera.eye, w));
      if (alpha <= 0.004) return;
      let m = M4.translate(w);
      if (!flat) m = M4.mul(m, M4.rotX(-TILT));
      if (yaw) m = M4.mul(m, M4.rotY(yaw));
      f.draws.push({ model, matrix: m, holo: true, holoAlpha: alpha, cull: true, occ: 0, castShadow: false });
    };
    const rot = t * 0.05;
    push('holoGrid', [0, 18, 0], rot, 0.2);
    const sp = spread(t);
    const bob = (i) => Math.sin(t * 1.3 + i * 2.1) * 0.6;
    push('holoFlag', [0, 25 + bob(0), -3], 0, 0.75);
    const guards = [[-10, 23, -4], [10, 26, -6], [-11, 29, -15], [10, 21, -16], [0, 33, -14], [8, 23, 7]];
    const vans = [[-13, 24, 10], [12, 28, 12], [-19, 21, -2], [18, 30, -4], [-7, 31, 15], [6, 20, 17]];
    const ships = [];
    guards.forEach((p, i) => ships.push({ m: 'holoGuard', p: [p[0] * (1 + 0.15 * sp), p[1] + bob(i + 1), p[2]] }));
    vans.forEach((p, i) => ships.push({ m: 'holoVan', p: [p[0] * (1 + 0.4 * sp), p[1] + bob(i + 9), p[2]] }));
    ships.forEach((s) => push(s.m, s.p, 0, 0.6));
    // 目标岩群
    push('holoRock', [2, 25, 31], t * 0.2, 0.45);
    push('holoRock', [13, 29, 28], -t * 0.3, 0.3);
    push('holoRock', [-13, 22, 29], t * 0.25, 0.3);
    // 航迹与线带
    const lines = [{ p: [0, 25, -16] }, ...ships];
    lines.forEach((s, i) => {
      const x = s.p[0], y = s.p[1], z = s.p[2] - 3;
      for (let k = 0; k < 7; k++) {
        const u = fract(k / 7 - t * 0.7);
        const zz = z - u * 13;
        Fx.glow(f, P([x, y, zz]), P([x, y, zz - 1.0]), 0.09, 0.45, i ? [0.2, 0.8, 1.0] : [1.0, 0.65, 0.25], (1 - u) * 1.4, (1 - u) * 0.4);
      }
    });
    // 指向目标的弹道预示线
    const k = smooth(44, 46.5, wrap(t));
    if (k > 0) {
      for (let i = 0; i < 12; i++) {
        const u = (i + fract(t * 2)) / 12;
        const a = [0, 25, 12], b = [2, 25, 29];
        const p = V.lerp(a, b, u);
        Fx.glow(f, P(p), P(V.lerp(a, b, Math.min(1, u + 0.045))), 0.1, 0.55, [1.0, 0.6, 0.2], 1.5 * k, 0.45 * k);
      }
      Fx.ring(f, P([2, 25, 31]), [0, st, ct], 6 - 1.2 * fract(t), 0.07, 0.35, [1.0, 0.55, 0.15], 0.7 * k, 0.22 * k, 32);
    }
    // 悬浮投影屏
    const screens = [['holoScreen0', [-30, 36, 12], 0.7], ['holoScreen1', [30, 37, 14], -0.7], ['holoScreen1', [-22, 40, -30], 0.35], ['holoScreen0', [24, 39, -28], -0.4], ['holoScreen0', [0, 40, 40], 0]];
    screens.forEach(([m, p, yaw], i) => push(m, [p[0], p[1] + Math.sin(t * 0.8 + i) * 0.5, p[2]], yaw + Math.PI, i === 4 ? 0.07 : 0.2, true));
  }

  // ───────── 动力核心中庭 ─────────
  core(f, t) {
    const breath = 0.78 + 0.34 * Math.sin((t - 34) * 2.3) + 0.08 * Math.sin((t - 34) * 6.1);
    f.env = {
      interior: true, sunDir: [0, 1, 0], sunColor: [0, 0, 0], fillDir: [0, -1, 0], fillColor: [0, 0, 0],
      rimColor: [0.020, 0.075, 0.115], ambSky: [0.040, 0.062, 0.100], ambGround: [0.020, 0.030, 0.050],
      fog: [0.005, 0.017, 0.032, 0.0019], clear: [0.004, 0.012, 0.022], occStrength: 1.0,
    };
    f.post = { exposure: 1.08, bloom: 0.66, vignette: 0.26 };
    f.draws.push({ model: 'core', matrix: M4.identity(), breath, flow: 1.4 });
    // 旋转环带
    const rings = [
      ['ring0', -70, 0.17, 0, 0], ['ring3', -30, -0.12, 0.07, 1.6], ['ring1', 16, 0.22, -0.05, 0.6], ['ring2', 61, -0.19, 0.03, 2.4], ['ring0', 100, 0.14, 0, 1.0],
    ];
    rings.forEach(([model, y, w, tilt, ph], i) => {
      let m = M4.translate([0, y + Math.sin(t * 0.7 + i) * 2.0, 0]);
      if (tilt) m = M4.mul(m, M4.rotZ(tilt * Math.sin(t * 0.4 + ph)));
      m = M4.mul(m, M4.rotY(ph + t * w));
      f.draws.push({ model, matrix: m, flow: 2.0, occ: 0 });
    });
    // 漂浮机械
    for (let i = 0; i < 14; i++) {
      const rr = 44 + (i * 23) % 40, y = -86 + ((i * 47) % 170), sp = (i % 2 ? 1 : -1) * (0.12 + (i % 3) * 0.04);
      const a = i * 2.39 + t * sp;
      const p = [Math.sin(a) * rr, y + Math.sin(t * 1.1 + i) * 3, Math.cos(a) * rr];
      if (V.dist(p, f.camera.eye) < 14) continue;
      f.draws.push({ model: 'drone', matrix: M4.compose(p, a + Math.PI / 2 * Math.sign(sp), 0, Math.sin(t + i) * 0.1), occ: 0 });
    }
    // 照明
    const C = [0.16, 0.82, 1.0];
    for (const y of [-92, -46, 0, 46, 92]) {
      const k = breath * (y === 0 ? 1.5 : 1);
      f.lights.push({ p: [0, y, 34], r: 104, c: V.mul(C, 0.72 * k) });
      f.lights.push({ p: [0, y, -34], r: 104, c: V.mul(C, 0.72 * k) });
      f.lights.push({ p: [34, y + 14, 0], r: 92, c: V.mul(C, 0.52 * k) });
      f.lights.push({ p: [-34, y - 14, 0], r: 92, c: V.mul(C, 0.52 * k) });
    }
    // 一侧暖色补光，让外骨骼的象牙结构与青色内层分开
    for (const y of [-52, 8, 68]) {
      f.lights.push({ p: [58, y, -40], r: 96, c: [1.25, 0.82, 0.48] });
    }
    CORE_LEVELS.forEach((lv, li) => {
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + li * 0.7;
        const r = lv.rout - 12;
        f.lights.push({ p: [Math.sin(a) * r, lv.y + 11, Math.cos(a) * r], r: 44, c: k % 2 ? [2.0, 1.15, 0.45] : [0.25, 0.8, 1.0] });
        // 呼吸能量光照亮平台底面
        const b = a + Math.PI / 4, rm = (lv.rin + lv.rout) * 0.5;
        f.lights.push({ p: [Math.sin(b) * rm, lv.y - 12, Math.cos(b) * rm], r: 46, c: V.mul(C, 1.7 * breath * breath) });
      }
    });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + 0.3;
      f.lights.push({ p: [Math.sin(a) * 106, -60 + (k % 3) * 62, Math.cos(a) * 106], r: 60, c: k % 2 ? [0.9, 0.5, 0.2] : [0.15, 0.6, 0.9] });
    }
    for (const y of [-112, 112]) f.lights.push({ p: [0, y, 0], r: 130, c: V.mul(C, 2.2 * breath) });
    // 体积光
    for (let y = -104; y <= 104; y += 26) f.volumes.push({ p: [0, y, 0], r: 36, c: V.mul([0.010, 0.052, 0.068], breath * (Math.abs(y) < 30 ? 1.7 : 1)) });
    f.volumes.push({ p: [0, -126, 0], r: 74, c: [0.008, 0.034, 0.050] });
    // 沿支撑与平台外流的能量脉冲
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4, s = Math.sin(a), c = Math.cos(a), y = k % 2 ? -30 : 62;
      for (let j = 0; j < 3; j++) {
        const u = fract(t * 0.55 + j / 3 + k * 0.17);
        const r = 30 + u * 86;
        const p = [s * r, y - 10.5, c * r], q = [s * (r - 9), y - 10.5, c * (r - 9)];
        Fx.glow(f, q, p, 0.7, 3.4, C, 3.0 * (1 - u * 0.5), 1.0 * (1 - u * 0.5), 0, j, 1);
        if (j === 0) f.lights.push({ p, r: 36, c: V.mul(C, 2.4 * (1 - u)) });
      }
    }
    // 核心弧光
    const rnd = mulberry32(Math.floor(t * 12) + 5);
    for (let k = 0; k < 5; k++) {
      let p = [0, -34 + rnd() * 68, 0];
      let ang = rnd() * TAU;
      p = [Math.sin(ang) * 12, p[1], Math.cos(ang) * 12];
      for (let i = 0; i < 6; i++) {
        const r = 12 + (i + 1) * 2.1;
        ang += (rnd() - 0.5) * 0.4;
        const q = [Math.sin(ang) * r, p[1] + (rnd() - 0.5) * 7, Math.cos(ang) * r];
        Fx.glow(f, p, q, 0.18, 1.3, [0.4, 0.95, 1.0], 1.6 * breath, 0.5 * breath, 0, i, 0);
        p = q;
      }
    }
    // 能量微粒沿核心上升
    for (const s of this.motes) {
      const a = s[0] * TAU + t * (0.1 + s[3] * 0.25);
      const r = 27 + s[1] * s[1] * 66;
      const y = fract(s[2] + t * (0.015 + s[3] * 0.03)) * 230 - 115;
      const p = [Math.sin(a) * r, y, Math.cos(a) * r];
      if (V.dist(p, f.camera.eye) < 8) continue;
      Fx.glow(f, p, [p[0], p[1] - 1.8 - s[3] * 3, p[2]], 0.12, 0.8, C, 0.8, 0.22, 0, 0, 1);
    }
  }

  // ───────── 能量装填与导能长廊 ─────────
  gallery(f, t) {
    f.env = {
      interior: true, sunDir: [0, 1, 0], sunColor: [0, 0, 0], fillDir: [0, -1, 0], fillColor: [0, 0, 0],
      rimColor: [0.030, 0.070, 0.105], ambSky: [0.048, 0.064, 0.096], ambGround: [0.024, 0.030, 0.046],
      fog: [0.005, 0.014, 0.028, 0.0028], clear: [0.003, 0.009, 0.018], occStrength: 1.0,
    };
    f.post = { exposure: 1.05, bloom: 0.66, vignette: 0.26 };
    const tg = t - 49;
    f.draws.push({ model: 'gallery', matrix: M4.identity(), flow: 2.2, emit: 0.72, charge: [fract(tg * 0.45), 1.1, 6, 396], muzzle: 0.45 + 0.55 * smooth(3, 6, tg) });
    // 装填能量块分批前进
    const shelves = [12, 23, 33, 43];
    for (let k = 0; k < PORTALS.length; k++) {
      const z0 = PORTALS[k] + 14, z1 = PORTALS[k] + 46;
      if (z1 > 368) continue;
      for (let lv = 0; lv < 4; lv++) {
        const phase = tg * 1.35 + k * 0.37 + lv * 0.55;
        const step = Math.floor(phase) + smooth(0, 0.55, fract(phase));
        for (const s of [1, -1]) {
          for (let b = 0; b < 2; b++) {
            const u = fract((step * 8 + b * 16 + (s > 0 ? 0 : 5)) / 32);
            const z = z0 + 6 + u * 20;
            const fade = Math.min(1, u * 8, (1 - u) * 8);
            const warm = (lv + k) % 2 === 1;
            f.draws.push({ model: warm ? 'blockW' : 'block', matrix: M4.translate([s * 37.5, shelves[lv], z]), occ: 0, emit: 0.8, breath: fade });
            if (b === 0 && lv === (k % 2 ? 2 : 1)) f.lights.push({ p: [s * 30, shelves[lv] + 3, z], r: 28, c: warm ? [2.4, 1.15, 0.35] : [0.25, 1.3, 1.6] });
          }
        }
      }
    }
    // 抽象机械爪缓慢合分
    for (let k = 0; k < PORTALS.length - 1; k++) {
      const z = PORTALS[k] + 34;
      const open = smooth(0.2, 0.8, 0.5 + 0.5 * Math.sin(tg * 1.7 + k * 1.3));
      for (const s of [1, -1]) {
        const x = s * (21 + open * 6);
        let m = M4.translate([x, k % 2 ? 26 : 18, z]);
        if (s < 0) m = M4.mul(m, M4.rotY(Math.PI));
        f.draws.push({ model: 'claw', matrix: m, occ: 0 });
      }
      if (open < 0.25) {
        const y = k % 2 ? 26 : 18;
        const fl = (1 - open / 0.25) * (0.7 + 0.3 * Math.sin(t * 47 + k));
        const rz = mulberry32(Math.floor(t * 18) * 31 + k);
        let prev = [-10.5, y, z];
        for (let i = 1; i <= 8; i++) {
          const q = i === 8 ? [10.5, y, z] : [-10.5 + i * 2.62, y + (rz() - 0.5) * 4.5, z + (rz() - 0.5) * 2];
          Fx.glow(f, prev, q, 0.12, 0.9, [0.45, 0.92, 1.0], 1.7 * fl, 0.45 * fl, 0, i, 0);
          prev = q;
        }
        f.lights.push({ p: [0, y, z], r: 40, c: V.mul([0.3, 1.2, 1.6], fl * 1.8) });
      }
    }
    // 照明
    for (let k = 0; k < PORTALS.length; k++) {
      const z = PORTALS[k];
      f.lights.push({ p: [0, 58, z - 8], r: 62, c: k % 2 ? [1.5, 1.05, 0.62] : [1.05, 1.15, 1.35] });
      f.lights.push({ p: [30, 34, z + 30], r: 44, c: [0.2, 1.05, 1.35] });
      f.lights.push({ p: [-30, 34, z + 30], r: 44, c: [0.2, 1.05, 1.35] });
      f.lights.push({ p: [0, 7, z + 26], r: 30, c: [0.15, 0.95, 1.25] });
      f.lights.push({ p: [34, 10, z + 2], r: 24, c: [1.7, 0.8, 0.24] });
      f.lights.push({ p: [-34, 10, z + 2], r: 24, c: [1.7, 0.8, 0.24] });
    }
    f.lights.push({ p: [0, 32, 362], r: 150, c: [1.4, 4.6, 5.4] });
    f.lights.push({ p: [0, 32, 330], r: 90, c: [0.6, 2.0, 2.4] });
    f.volumes.push({ p: [0, 32, 384], r: 60, c: [0.040, 0.150, 0.190] });
    for (const z of [60, 160, 260]) f.volumes.push({ p: [0, 8, z], r: 26, c: [0.004, 0.022, 0.030] });
    for (const z of [110, 210, 310]) f.volumes.push({ p: [0, 52, z], r: 26, c: [0.012, 0.018, 0.028] });
    // 上下流光：沿天顶与地沟持续传递
    const C = [0.16, 0.85, 1.0];
    for (const [x, y] of [[25, 66.5], [-25, 66.5], [0, 0.5], [8.5, 50.8], [-8.5, 50.8]]) {
      for (let j = 0; j < 7; j++) {
        const u = fract(tg * 0.32 + j / 7 + x * 0.013);
        const z = u * 366;
        Fx.glow(f, [x, y, z], [x, y, z + 14], 0.55, 3.0, C, 2.6, 0.8, 0, j, 1);
      }
    }
    // 尽头腔口光环
    for (let j = 0; j < 4; j++) {
      const u = fract(tg * 0.5 + j / 4);
      Fx.ring(f, [0, 32, 388 - u * 22], [0, 0, 1], 12 + u * 24, 0.35, 1.8, [0.3, 0.9, 1.0], (1 - u) * 2.0, (1 - u) * 0.7, 56, 0.3);
    }
    Fx.sprite(f.sprites, [0, 32, 381], 26 + 3 * Math.sin(t * 9), [0.35, 0.9, 1.0], 1.1, 0, 1);
    for (const s of this.motes) {
      const p = [(s[0] - 0.5) * 90, 3 + s[1] * 60, fract(s[2] + tg * (0.03 + 0.04 * s[3])) * 366];
      const d = V.dist(p, f.camera.eye);
      if (d < 5 || d > 150) continue;
      Fx.glow(f, p, [p[0], p[1], p[2] - 1.2], 0.07, 0.5, C, 0.5, 0.14);
    }
  }
}
