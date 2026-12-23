// 总导演：给定时间 t，生成一帧的完整描述（所有状态都是 t 的纯函数）
import { M4, V, clamp, lerp, smooth, mulberry32, fract } from '../core/math.js';
import { FLAG, GUARD, VANGUARD, FLAG_SHIELD } from '../layout.js';
import { cameraAt, DURATION as T } from './camera.js';
import { SHIPS, shipState, flagshipPos, boost, shieldState, FLAG_SHIELD_TIME, shipShieldTime, wrap } from './fleet.js';
import { Weapons } from './weapons.js';
import { Interiors } from './interiors.js';
import { Boats } from './boats.js';
import { Cluster } from './cluster.js';
import { Fx } from './fx.js';

const CYAN = [0.18, 0.85, 1.0];
const TAU = Math.PI * 2;
// 舱室转场：闸板在切点时刻正好盖满画面。[切点, 划行方向]，'y' 与动力核心段上升镜头同向匹配
const WIPES = [[34, 'x', 1], [42, 'y', 1], [49, 'x', -1]];
const WIPE_HALF = 0.42, WIPE_DIST = 14, WIPE_TRAVEL = { x: 66, y: 50 };   // 行程须大于板半长 + 画面半幅，进出场不跳变

export class Director {
  constructor(renderer, meta) {
    this.R = renderer;
    this.meta = meta;
    this.cluster = new Cluster(renderer, meta);
    this.weapons = new Weapons(renderer, meta, this.cluster);
    this.interiors = new Interiors(renderer);
    this.boats = new Boats();
    this._initDust();
    this._initSpeed();
  }

  _initSpeed() {
    // 环境掠过距离 D(t)，一轮结束时恰为尘埃盒长的整数倍
    const N = Math.round(T * 120);
    this.dTable = new Float64Array(N + 1);
    let d = 0;
    for (let i = 0; i <= N; i++) {
      this.dTable[i] = d;
      d += this.envSpeed((i + 0.5) / 120) / 120;
    }
    const total = this.dTable[N];
    this.dustL = total / Math.max(1, Math.round(total / 1800));
  }
  envSpeed(t) { return 70 + 760 * boost(t).len; }
  envDist(t) {
    const a = wrap(t) * 120, i = Math.floor(a), f = a - i;
    const n = this.dTable.length - 1;
    return lerp(this.dTable[Math.min(i, n)], this.dTable[Math.min(i + 1, n)], f);
  }

  _initDust() {
    const rnd = mulberry32(99);
    this.dust = [];
    for (let i = 0; i < 900; i++) this.dust.push([(rnd() - 0.5) * 2600, (rnd() - 0.5) * 1100, rnd(), rnd(), rnd()]);
    this.nearDust = [];
    for (let i = 0; i < 520; i++) this.nearDust.push([rnd(), rnd(), rnd(), rnd(), rnd()]);
  }

  newFrame(t, cam) {
    return {
      time: t, camera: cam, env: null, draws: [], lights: [], glows: [], sprites: [], smoke: [],
      plumes: [], shields: [], debris: [], volumes: [], ribbons: null, post: { exposure: 0.95, bloom: 0.62, vignette: 0.24 },
    };
  }

  frame(t) {
    t = wrap(t);
    const c = cameraAt(t);
    const fwd = V.norm(V.sub(c.target, c.eye));
    const right = V.norm(V.cross(fwd, [0, 1, 0]));
    const up0 = V.cross(right, fwd);
    const up = V.add(V.mul(up0, Math.cos(c.roll)), V.mul(right, Math.sin(c.roll)));
    const scene = c.shot.scene;
    const cam = { eye: c.eye, target: c.target, up, fov: c.fov, near: scene === 'space' ? 2 : 0.8, far: scene === 'space' ? 40000 : 3000, fwd, right };
    const f = this.newFrame(t, cam);
    f.shot = c.shot.name;
    // 舱外着色器时钟的回跳点放在动力核心段（此时看不到护盾与尾焰），循环接缝处纹样保持连续
    if (scene === 'space') f.fxTime = wrap(t - 38) + 38;
    if (scene === 'space') this._space(f, t, c);
    else if (scene === 'core') this.interiors.core(f, t);
    else this.interiors.gallery(f, t);
    this._wipe(f, t);
    return f;
  }

  _wipe(f, t) {
    for (const [tc, axis, dir] of WIPES) {
      const u = (t - tc) / WIPE_HALF;
      if (u <= -1 || u >= 1) continue;
      const cam = f.camera;
      const up = V.norm(cam.up), right = V.norm(V.cross(cam.fwd, up)), back = V.mul(cam.fwd, -1);
      const lift = V.cross(back, right);
      // 闸板的局部 x 轴沿划行方向
      const ax = axis === 'x' ? V.mul(right, dir) : V.mul(lift, dir);
      const ay = axis === 'x' ? V.mul(lift, dir) : V.mul(right, -dir);
      const p = V.madd(V.madd(cam.eye, cam.fwd, WIPE_DIST), ax, -u * WIPE_TRAVEL[axis]);
      const matrix = new Float32Array([ax[0], ax[1], ax[2], 0, ay[0], ay[1], ay[2], 0, back[0], back[1], back[2], 0, p[0], p[1], p[2], 1]);
      f.draws.push({ model: 'gate', matrix, front: true, interior: true, emit: 0.6, occ: 0, castShadow: false, amb: [[0.07, 0.09, 0.15], [0.03, 0.035, 0.05]] });
      // 闸板自带的补光
      const q = V.madd(p, back, 9);
      f.lights.push({ p: V.madd(q, ax, -12), r: 34, c: [0.55, 0.75, 1.0] });
      f.lights.push({ p: V.madd(V.madd(q, ax, 14), ay, 8), r: 30, c: [1.0, 0.68, 0.38] });
    }
  }

  _spaceEnv(f, t) {
    const a = wrap(t);
    f.env = {
      sky: true,
      sunDir: [0.64, 0.52, 0.34], sunColor: [2.6, 2.34, 2.04],
      fillDir: [-0.62, -0.22, 0.75], fillColor: [0.18, 0.20, 0.37],
      rimColor: [0.085, 0.13, 0.27],
      ambSky: [0.040, 0.052, 0.090], ambGround: [0.030, 0.022, 0.034],
      planetDir: [-0.50, -0.27, 0.82], planetAng: 0.245,
      cascades: null, occStrength: 1.0, skyGain: 1.0, shadowLift: 0.09,
    };
    const cam = f.camera;
    const focus = V.madd(cam.eye, cam.fwd, Math.min(230, V.dist(cam.eye, cam.target)));
    // 远级阴影以视线焦点为中心
    const d = Math.min(1100, V.dist(cam.eye, cam.target));
    let far = V.madd(cam.eye, cam.fwd, d);
    if (Math.abs(far[0]) < 500 && Math.abs(far[1]) < 400 && Math.abs(far[2]) < 900) far = [far[0] * 0.3, far[1] * 0.3, far[2] * 0.35];
    f.env.cascades = [{ center: focus, radius: 270 }, { center: far, radius: 1000 }];
  }

  _space(f, t, c) {
    this._spaceEnv(f, t);
    const cam = f.camera;
    const flagP = flagshipPos(t);
    const flagM = M4.translate(flagP);
    const bs = boost(t, 0);
    const fsh = shieldState(t, FLAG_SHIELD_TIME);

    // ── 旗舰 ──
    const charge = this.weapons.chargeState(t);
    const flagDraw = {
      model: 'flagship', matrix: flagM, engine: 1.0 + bs.core * 1.2 + 0.06 * Math.sin((TAU * t * 21) / T),
      charge: charge.u, muzzle: charge.muzzle, flow: 0.8,
    };
    this._hullShield(flagDraw, fsh, FLAG_SHIELD, [0, 0, 0]);
    f.draws.push(flagDraw);
    if (fsh.alpha > 0.003) {
      f.shields.push({
        matrix: flagM, local: FLAG_SHIELD.c, radii: FLAG_SHIELD.r, center: V.add(flagP, FLAG_SHIELD.c),
        scale: lerp(0.64, 1.0, smooth(0.2, 1.0, fsh.prog)), prog: fsh.prog, alpha: fsh.alpha * 0.95, thin: fsh.thin, seed: 0.13, tint: [0.09, 0.52, 0.80],
      });
    }
    this._flagEngines(f, t, flagM, bs);
    this._turrets(f, t, flagM);

    // 机库与舰桥内景（实体位于舰体内部）
    this.interiors.hangar(f, t, flagP);
    this.interiors.bridge(f, t, flagP, c.shot.name === 'bridge');

    // ── 护卫舰 ──
    const planesCull = null;
    for (const s of SHIPS) {
      const st = shipState(s, t);
      const m = M4.compose(st.p, st.yaw, st.pitch, st.roll);
      const info = s.type === 'guard' ? GUARD : VANGUARD;
      const b = boost(t, st.delay);
      const ts = shipShieldTime(s);
      const sh = shieldState(t, ts);
      const d = V.dist(cam.eye, st.p);
      const draw = { model: s.type, matrix: m, engine: 1.0 + b.core * 1.2, flow: 0.8, castShadow: d < 1800 };
      this._hullShield(draw, sh, info.shield, st.p);
      f.draws.push(draw);
      if (sh.alpha > 0.003) {
        f.shields.push({
          matrix: m, local: info.shield.c, radii: info.shield.r, center: st.p,
          scale: lerp(0.66, 1.0, smooth(0.2, 1.0, sh.prog)), prog: sh.prog, alpha: sh.alpha * 0.85, thin: sh.thin, seed: s.seed, tint: [0.09, 0.50, 0.78],
        });
      }
      // 尾焰
      for (const e of info.engines) {
        const p = M4.xform(m, e.p);
        const len = e.len * (1 + b.len * 1.3) * (1 + 0.06 * Math.sin((TAU * t * 17) / T + s.seed * 3));
        f.plumes.push(p[0], p[1], p[2], e.r, len, 0.54 * (1 + b.core * 0.25), s.seed * 7.3, b.core);
      }
      if (d < 900) {
        const p = M4.xform(m, [0, 0, info.engines[0].p[2] - 16]);
        f.lights.push({ p, r: 90, c: V.mul([0.15, 0.7, 0.95], 1.4 * (1 + b.core * 1.4)) });
      }
      if (s.type === 'guard') this._pdTurrets(f, t, s, m, d);
    }

    // 陨石、碎块
    this.cluster.emit(f, t);
    // 小艇
    this.boats.emit(f, t, flagP);
    // 武器
    this.weapons.emit(f, t, flagM);
    // 尘埃
    this._dust(f, t);
  }

  _hullShield(draw, sh, info, pos) {
    if (sh.alpha <= 0.003) return;
    const wave = info.c[2] + (1 - sh.prog * 2.7) * info.r[2];
    draw.shield = [0.14, 0.72, 1.0, wave];
    draw.shieldAmt = sh.alpha * (sh.prog < 1 ? 0.9 : 0.16);
  }

  _flagEngines(f, t, m, b) {
    FLAG.engines.forEach((e, i) => {
      const p = M4.xform(m, e.p);
      const breathe = 1 + 0.05 * Math.sin((TAU * t * 13) / T + i * 1.9) + 0.035 * Math.sin((TAU * t * 29) / T + i);
      const len = e.len * (1 + b.len * 1.15) * breathe;
      f.plumes.push(p[0], p[1], p[2] - 0.5, e.r, len, (e.r > 20 ? 0.56 : 0.5) * (1 + b.core * 0.22), i * 3.7, b.core);
      // 喷口光屑
      const nsp = e.r > 20 ? 26 : 8;
      const rnd = mulberry32(500 + i);
      const sp = 190 + b.len * 500;
      for (let k = 0; k < nsp; k++) {
        const ph = rnd(), ang = rnd() * TAU, rr = (0.45 + rnd() * 0.8) * e.r;
        const cyc = Math.max(1, Math.round((T * sp) / len / 2));
        const u = fract((t * cyc) / T * 1 + ph + 0);
        const z = p[2] - u * len * 1.1;
        const spreadR = rr * (1 + u * 1.3);
        const q = [p[0] + Math.cos(ang) * spreadR, p[1] + Math.sin(ang) * spreadR, z];
        const I = (1 - u) * (1 - u) * (0.5 + b.core);
        f.glows.push(q[0], q[1], q[2], 0.5, q[0], q[1], q[2] - 5 - b.len * 18, 1.8, 0.35, 0.85, 1.0, I * 1.4, I * 0.35, 0, k, 0);
      }
    });
    const glowK = 1 + b.core * 1.5;
    f.lights.push({ p: M4.xform(m, [-32, 0, -604]), r: 230, c: V.mul([0.14, 0.75, 1.0], 1.7 * glowK) });
    f.lights.push({ p: M4.xform(m, [32, 0, -604]), r: 230, c: V.mul([0.14, 0.75, 1.0], 1.7 * glowK) });
    f.lights.push({ p: M4.xform(m, [150, -60, -500]), r: 130, c: V.mul([0.14, 0.7, 1.0], 1.4 * glowK) });
    f.lights.push({ p: M4.xform(m, [-150, -60, -500]), r: 130, c: V.mul([0.14, 0.7, 1.0], 1.4 * glowK) });
    // 腹部龙骨与肋架的结构灯（舰腹掠行时照出阶面）
    for (const [x, z, k] of [[66, -330, 1.0], [70, -170, 0.85], [62, -10, 1.0], [56, 170, 0.8]]) f.lights.push({ p: M4.xform(m, [x, -78, z]), r: 118, c: V.mul([0.34, 0.72, 1.0], 1.5 * k) });
    f.lights.push({ p: M4.xform(m, [170, -96, -240]), r: 120, c: [1.25, 0.72, 0.38] });
    // 舰体固定结构的补光（机库口、舱口灯）
    f.lights.push({ p: M4.xform(m, [134, 6, -486]), r: 90, c: [0.5, 0.85, 1.0] });
  }

  _turrets(f, t, flagM) {
    const mounts = [...FLAG.turretMounts.map((p) => ({ p, float: false })), ...FLAG.floatTurrets.map((p) => ({ p, float: true }))];
    mounts.forEach((mt, i) => {
      let p = mt.p.slice();
      if (mt.float) {
        p[1] += Math.sin((TAU * t * 4) / T + i * 1.7) * 4;
        p[0] += Math.sin((TAU * t * 2) / T + i * 2.9) * 3;
      }
      const pivot = mt.float ? p : [p[0], p[1] + 12, p[2]];
      const aim = this.weapons.turretAim(t, i, V.add(pivot, flagshipPos(t)));
      const bm = M4.mul(flagM, M4.translate(mt.float ? [p[0], p[1] - 12, p[2]] : p));
      f.draws.push({ model: 'turretBase', matrix: bm, occ: 0 });
      let hm = M4.mul(flagM, M4.translate(pivot));
      if (aim.yaw) hm = M4.mul(hm, M4.rotY(aim.yaw));
      if (aim.pitch) hm = M4.mul(hm, M4.rotX(aim.pitch));
      if (aim.recoil) hm = M4.mul(hm, M4.translate([0, 0, -aim.recoil]));
      f.draws.push({ model: 'turretHead', matrix: hm, muzzle: aim.flash, charge: [aim.flash > 0 ? 1 : 0.4, 1, 0, 40], occ: 0 });
      if (mt.float) {
        const q = M4.xform(flagM, [p[0], p[1] - 16, p[2]]);
        f.glows.push(q[0], q[1], q[2], 2.0, q[0], q[1] - 12, q[2], 7, 0.18, 0.8, 1.0, 0.7, 0.35, 0, i, 0);
      }
    });
  }

  _pdTurrets(f, t, s, m, dist) {
    if (dist > 2600) return;
    GUARD.pdMounts.forEach((p, i) => {
      const bm = M4.mul(m, M4.translate(p));
      f.draws.push({ model: 'pdBase', matrix: bm, occ: 0, castShadow: false });
      const aim = this.weapons.pdAim(t, s, i, M4.xform(m, [p[0], p[1] + 3, p[2]]));
      let hm = M4.mul(m, M4.translate([p[0], p[1] + 3, p[2]]));
      const side = p[0] > 0 ? 1 : -1;
      const idleYaw = side * (0.5 + 0.3 * Math.sin((TAU * t * 3) / T + s.seed + i));
      const yaw = lerp(idleYaw, aim.yaw, aim.w), pitch = lerp(-0.08, aim.pitch, aim.w);
      hm = M4.mul(hm, M4.rotY(yaw));
      hm = M4.mul(hm, M4.rotX(pitch));
      f.draws.push({ model: 'pdHead', matrix: hm, muzzle: aim.flash, occ: 0, castShadow: false });
    });
  }

  _dust(f, t) {
    const cam = f.camera;
    const D = this.envDist(t);
    const speed = this.envSpeed(t);
    const L = this.dustL;
    const lights = f.lights;
    const lit = (p) => {
      let r = 0, g = 0, b = 0;
      for (const l of lights) {
        const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2];
        const d2 = dx * dx + dy * dy + dz * dz, R2 = l.r * l.r * 2.2;
        if (d2 > R2) continue;
        const k = 1 - d2 / R2;
        r += l.c[0] * k * k; g += l.c[1] * k * k; b += l.c[2] * k * k;
      }
      return [r, g, b];
    };
    const streak = Math.max(0.8, (speed - 40) * 0.028);
    // 中距离流尘
    for (const s of this.dust) {
      const z = fract(s[2] - D / L) * L - L / 2;
      const p = [s[0], s[1], z];
      if (Math.abs(p[0]) < 210 && Math.abs(p[1]) < 140 && Math.abs(z) < 620) continue;
      const d = V.dist(cam.eye, p);
      if (d > 2200) continue;
      const li = lit(p);
      const base = (0.10 + s[3] * s[3] * 0.34) * (1 - smooth(1200, 2200, d));
      const edge = 1 - smooth(0.42, 0.5, Math.abs(z / L));
      const I = base * edge;
      f.glows.push(p[0], p[1], p[2] + streak, 0.35 + s[4] * 0.6, p[0], p[1], p[2] - streak, 1.8,
        0.55 + li[0] * 0.35, 0.66 + li[1] * 0.35, 0.85 + li[2] * 0.35, I * (1 + (li[0] + li[1] + li[2]) * 0.4), I * 0.2, 0, 0, 0);
    }
    // 镜头旁微尘
    const S = 260;
    for (const s of this.nearDust) {
      const q = [
        fract(s[0] - cam.eye[0] / S) * S - S / 2 + cam.eye[0],
        fract(s[1] - cam.eye[1] / S) * S - S / 2 + cam.eye[1],
        fract(s[2] - (cam.eye[2] + (D / L) * Math.round(L / S) * S) / S) * S - S / 2 + cam.eye[2],
      ];
      const rel = V.sub(q, cam.eye);
      const d = V.len(rel);
      if (d < 12 || d > S / 2) continue;
      if (Math.abs(q[0]) < 200 && q[1] > -80 && q[1] < 130 && Math.abs(q[2]) < 600) continue;
      const li = lit(q);
      const I = (0.10 + s[3] * 0.25) * (1 - smooth(S * 0.3, S / 2, d)) * smooth(12, 40, d);
      const st = streak * 0.45;
      f.glows.push(q[0], q[1], q[2] + st, 0.10 + s[4] * 0.16, q[0], q[1], q[2] - st, 0.7,
        0.65 + li[0] * 0.5, 0.75 + li[1] * 0.5, 0.95 + li[2] * 0.5, I * (1 + (li[0] + li[1] + li[2]) * 0.6), I * 0.15, 0, 0, 0);
    }
  }
}
