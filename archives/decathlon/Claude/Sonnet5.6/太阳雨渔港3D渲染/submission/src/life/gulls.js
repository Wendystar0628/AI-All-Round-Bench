// 海鸥：盘旋、滑翔、掠水、停栖收翅；镜头靠近时扑翅飞走
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { clamp, smooth, lerp, hash2, TAU, easeInOut } from '../core/util.js';
import { QUAY_Y, BOLLARDS, LAMPS, BUILDINGS } from '../config.js';

const APPROACH = 3.6;
const TAKEOFF = 3.4;

// ───────── 模型 ─────────
function makeGullAssets() {
  const mat = toonMaterial({ double: true });
  const mk = (fn) => {
    const b = new Builder();
    fn(b);
    return b.geometry();
  };
  const WHITE = 0xfbfcf8, GREY = 0x8398a6, DARK = 0x222a31, BEAK = 0xf2b22c, LEG = 0xe8963a;
  const body = mk((b) => {
    b.sphere(0.112, { p: [-0.005, -0.004, 0], s: [1.95, 0.95, 0.94], c: WHITE, ws: 22, hs: 14, spec: 0.3 });
    // 前胸
    b.sphere(0.085, { p: [0.11, 0.008, 0], s: [1.25, 1.05, 0.95], c: WHITE, ws: 16, hs: 12 });
    // 背部灰羽
    b.sphere(0.107, { p: [-0.035, 0.022, 0], s: [1.9, 0.86, 0.96], c: GREY, ws: 22, hs: 10, t0: 0, tl: Math.PI * 0.43 });
    // 尾羽
    b.tri([-0.19, 0.03, 0.05], [-0.19, 0.03, -0.05], [-0.4, 0.028, 0], { c: WHITE });
    b.tri([-0.2, 0.018, 0.04], [-0.2, 0.018, -0.04], [-0.38, 0.012, 0], { c: 0xd5dee2 });
  });
  const head = mk((b) => {
    // 颈
    b.cyl(0.036, 0.056, 0.13, 14, { p: [-0.032, -0.052, 0], r: [0, 0, -0.55], c: WHITE });
    b.sphere(0.052, { p: [0.004, 0.004, 0], s: [1.18, 0.95, 0.92], c: WHITE, ws: 18, hs: 14, spec: 0.3 });
    // 长喙：上喙略下钩，下喙带红斑
    b.cyl(0.011, 0.021, 0.1, 10, { p: [0.105, -0.004, 0], r: [0, 0, -Math.PI / 2 - 0.08], c: BEAK, spec: 0.7 });
    b.cone(0.0115, 0.038, 8, { p: [0.166, -0.017, 0], r: [0, 0, -Math.PI / 2 - 0.75], c: BEAK });
    b.cyl(0.006, 0.011, 0.075, 8, { p: [0.096, -0.022, 0], r: [0, 0, -Math.PI / 2 - 0.1], c: 0xe0a024 });
    b.sphere(0.0085, { p: [0.122, -0.026, 0], c: 0xd8483a, ws: 6, hs: 4 });
    for (const s of [-1, 1]) {
      b.sphere(0.0105, { p: [0.028, 0.014, s * 0.046], c: DARK, ws: 8, hs: 6, line: 0 });
      b.sphere(0.0034, { p: [0.032, 0.018, s * 0.055], c: 0xffffff, emit: 1, ws: 5, hs: 4, line: 0 });
      // 过眼的淡纹
      b.rod([0.036, 0.012, s * 0.048], [-0.004, 0.02, s * 0.049], 0.0028, { c: 0x6a7d88, seg: 4, line: 0 });
    }
  });
  // 翼：内段与外段（沿 +z 展开，外侧为翼尖）
  const wingShape = (pts, color, under, y = 0) => (b) => {
    for (let i = 1; i < pts.length - 1; i++) {
      const P = (p) => [p[0], y, p[1]];
      b.tri(P(pts[0]), P(pts[i]), P(pts[i + 1]), { c: color, line: 0.8 });
      b.tri([pts[0][0], y - 0.012, pts[0][1]], [pts[i + 1][0], y - 0.012, pts[i + 1][1]], [pts[i][0], y - 0.012, pts[i][1]], { c: under, line: 0.3 });
    }
  };
  const inner = mk((b) => {
    wingShape([[0.11, 0], [0.1, 0.18], [0.06, 0.31], [-0.11, 0.31], [-0.15, 0.14], [-0.13, 0]], GREY, WHITE)(b);
    b.rod([0.095, 0, 0.0], [0.065, 0, 0.3], 0.016, { c: WHITE, seg: 6 });
    // 次级飞羽白色后缘：连续的一条，略带圆弧
    const trail = [[-0.13, 0, -0.152], [-0.15, 0.14, -0.182], [-0.11, 0.31, -0.135]];
    for (let i = 0; i < trail.length - 1; i++) {
      const [x0, z0, e0] = trail[i], [x1, z1, e1] = trail[i + 1];
      for (const y of [0.001, -0.013]) {
        b.tri([x0, y, z0], [x1, y, z1], [e1, y, z1], { c: WHITE, line: 0.4 });
        b.tri([x0, y, z0], [e1, y, z1], [e0, y, z0], { c: WHITE, line: 0.4 });
      }
    }
  });
  const outer = mk((b) => {
    wingShape([[0.065, 0], [0.03, 0.2], [-0.035, 0.34], [-0.075, 0.27], [-0.11, 0]], GREY, WHITE)(b);
    wingShape([[0.03, 0.2], [-0.035, 0.34], [-0.1, 0.43], [-0.075, 0.27], [-0.05, 0.19]], DARK, 0x55646c, 0.002)(b);
    // 外段后缘白边，与内段衔接
    for (const y of [0.001, -0.013]) {
      b.tri([-0.11, y, 0], [-0.075, y, 0.27], [-0.098, y, 0.2], { c: WHITE, line: 0.4 });
      b.tri([-0.11, y, 0], [-0.098, y, 0.2], [-0.135, y, 0], { c: WHITE, line: 0.4 });
    }
    b.sphere(0.012, { p: [-0.07, 0.006, 0.35], c: WHITE, ws: 6, hs: 4, s: [1.6, 0.4, 1] });
    b.rod([0.065, 0, 0.0], [0.025, 0, 0.21], 0.012, { c: WHITE, seg: 5 });
  });
  // 收起的翅膀
  const folded = mk((b) => {
    for (const s of [-1, 1]) {
      b.sphere(0.082, { p: [-0.045, 0.016, s * 0.082], s: [2.15, 0.86, 0.34], r: [0, s * 0.1, -0.05], c: GREY, ws: 18, hs: 10 });
      // 覆羽白边
      b.rod([0.06, -0.035, s * 0.102], [-0.18, 0.0, s * 0.092], 0.007, { c: WHITE, seg: 4, r2: 0.002 });
      // 交叠在尾上的黑色初级飞羽
      b.tri([-0.15, 0.052, s * 0.098], [-0.18, -0.004, s * 0.082], [-0.47, 0.046, s * 0.008], { c: DARK });
      b.tri([-0.13, 0.066, s * 0.088], [-0.16, 0.052, s * 0.1], [-0.36, 0.056, s * 0.028], { c: 0x47555e });
      b.sphere(0.009, { p: [-0.4, 0.046, s * 0.022], c: WHITE, ws: 6, hs: 4, s: [2, 0.6, 0.5] });
    }
  });
  const legs = mk((b) => {
    for (const s of [-1, 1]) {
      b.rod([0.01, -0.07, s * 0.045], [0.02, -0.185, s * 0.048], 0.01, { c: LEG, seg: 6 });
      for (const a of [-0.45, 0, 0.45]) b.rod([0.02, -0.188, s * 0.048], [0.02 + Math.cos(a) * 0.06, -0.19, s * 0.048 + Math.sin(a) * 0.05], 0.0065, { c: LEG, seg: 4 });
      b.tri([0.02, -0.189, s * 0.048], [0.075, -0.19, s * 0.048 + 0.028], [0.075, -0.19, s * 0.048 - 0.028], { c: LEG });
    }
  });
  return { mat, body, head, inner, outer, folded, legs };
}

function makeGull(A) {
  const g = new THREE.Group();
  const add = (parent, geo) => {
    const m = new THREE.Mesh(geo, A.mat);
    m.userData.castShadow = true;
    parent.add(m);
    return m;
  };
  add(g, A.body);
  const head = new THREE.Group();
  head.position.set(0.21, 0.118, 0);
  add(head, A.head);
  g.add(head);
  const wings = [];
  for (const s of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.04, 0.05, s * 0.085);
    const inner = add(shoulder, A.inner);
    const elbow = new THREE.Group();
    elbow.position.set(-0.008, 0, 0.305);
    add(elbow, A.outer);
    shoulder.add(elbow);
    // 左翼镜像
    if (s < 0) shoulder.scale.z = -1;
    g.add(shoulder);
    wings.push({ shoulder, elbow, s, inner });
  }
  const folded = add(g, A.folded);
  const legs = add(g, A.legs);
  g.scale.setScalar(1.12);
  return { g, head, wings, folded, legs };
}

// ───────── 行为 ─────────
export function buildGulls(scene, boats) {
  const A = makeGullAssets();
  const FOOT = 0.215;

  const bollard = (i) => (t, out) => {
    const [x, z, dx, dz] = BOLLARDS[i];
    out.pos.set(x, QUAY_Y + 0.66 + FOOT, z);
    // 3 号柱是近景机位所对的一根：侧身朝向观众
    out.heading = i === 3 ? Math.PI + 0.35 : Math.atan2(-dz, dx) + Math.sin(i * 7.3) * 0.7;
    return out;
  };
  const onBoat = (bi, local, h) => (t, out) => {
    const boat = boats.boats[bi];
    out.pos.set(...local);
    boat.group.localToWorld(out.pos);
    out.pos.y += FOOT;
    out.heading = boats.state[bi].heading + h;
    return out;
  };
  const water = (x, z, h) => (t, out) => {
    out.pos.set(x + Math.sin(t * 0.17 + x) * 0.5, 0.075 + Math.sin(t * 1.6 + x) * 0.022, z + Math.cos(t * 0.13 + z) * 0.4);
    out.heading = h + Math.sin(t * 0.21) * 0.4;
    out.floating = true;
    return out;
  };
  const fixed = (x, y, z, h) => (t, out) => {
    out.pos.set(x, y + FOOT, z);
    out.heading = h;
    return out;
  };
  // 停在舱顶后缘的栏杆上
  const roofPerch = (bi, dz) => {
    const boat = boats.boats[bi];
    return onBoat(bi, [boat.roof.x0 + 0.17, boat.roof.y + 0.215, dz], Math.PI * 0.7);
  };

  const lampTop = (i) => {
    const L = LAMPS[i];
    return fixed(L.x + 0.46 * Math.cos(L.ry), QUAY_Y + L.h + 0.245, L.z - 0.46 * Math.sin(L.ry), L.ry + 1.2);
  };
  const W = BUILDINGS.warehouse;

  // 停栖点与每只海鸥的日程 [飞行时长, 停栖时长, 停栖点]
  const specs = [
    { offset: 0, seq: [[0.0, 44, bollard(3)], [30, 16, bollard(0)], [26, 18, water(5.6, -2.4, 2.4)]] },
    { offset: 19, seq: [[18, 20, roofPerch(0, -0.3)], [22, 18, bollard(7)], [24, 15, fixed(-2.6, 1.3, -10.0, -1.2)]] },
    { offset: 7, seq: [[24, 17, water(3.2, -4.8, 0.6)], [19, 21, bollard(4)], [27, 14, roofPerch(2, 0.3)]] },
    { offset: 33, seq: [[21, 24, fixed((W.x0 + W.x1) / 2, W.peak + QUAY_Y + 0.18, -3.4, 0.3)], [26, 17, bollard(9)], [18, 15, water(7.8, -7.6, -2.0)]] },
    { offset: 12, seq: [[29, 16, lampTop(2)], [23, 19, onBoat(1, [1.9, 1.29, 0.62], 1.6)], [22, 14, water(13.4, 0.6, 1.1)]] },
    { offset: 26, seq: [[26, 19, fixed(1.6, 1.3, -10.0, 1.8)], [30, 15, bollard(2)], [20, 18, lampTop(0)]] },
    { offset: 41, seq: [[34, 13, water(0.8, -1.9, -0.6)], [28, 16, onBoat(3, [1.1, 0.66, 0.0], 0.4)]] },
    { offset: 3, seq: [[46, 12, water(14.5, -8.4, 2.9)], [40, 14, roofPerch(1, 0.1)]] },
    { offset: 15, seq: [[60, 9, water(4.0, -7.0, 1.0)]] },
  ];
  const circles = [
    { cx: 3.5, cz: -2.0, rx: 6.5, rz: 5.0, y: 5.6, w: 0.34, a: 0.3 },
    { cx: 6.0, cz: -5.5, rx: 7.5, rz: 5.5, y: 6.8, w: -0.27, a: 2.0 },
    { cx: 1.0, cz: -3.0, rx: 5.0, rz: 6.0, y: 4.9, w: 0.39, a: 3.9 },
    { cx: -1.0, cz: 1.0, rx: 8.5, rz: 7.0, y: 7.6, w: -0.23, a: 5.1 },
    { cx: 8.0, cz: 0.5, rx: 6.0, rz: 7.5, y: 6.2, w: 0.3, a: 1.4 },
    { cx: 2.0, cz: 3.0, rx: 9.5, rz: 8.0, y: 8.4, w: 0.21, a: 4.4 },
    { cx: 5.0, cz: -6.0, rx: 4.5, rz: 4.0, y: 4.4, w: -0.42, a: 0.9 },
    { cx: 9.0, cz: -6.0, rx: 5.5, rz: 6.5, y: 5.2, w: 0.33, a: 2.9 },
    { cx: -3.0, cz: -5.0, rx: 7.0, rz: 6.0, y: 9.0, w: -0.19, a: 3.2 },
  ];

  const gulls = specs.map((spec, i) => {
    const m = makeGull(A);
    scene.add(m.g);
    const cycle = spec.seq.reduce((s, c) => s + c[0] + APPROACH + c[1] + TAKEOFF, 0);
    return { ...m, spec, cycle, circle: circles[i], i, startle: null };
  });

  // 某一点上方需要让开的高度：堤岸、泊位里的船、短防波堤与灯塔、浮标
  const boxDist = (dx, dz, hx, hz) => Math.hypot(Math.max(Math.abs(dx) - hx, 0), Math.max(Math.abs(dz) - hz, 0));
  const need = (d, h) => h * (1 - smooth(0.05, 0.9, d));
  const clearHeight = (x, z) => {
    let d = Math.min(x + 4.9, 3.9 - z);
    if (x > 11) d = Math.max(d, x - 11);
    let h = need(Math.max(d, 0), 3.3);
    for (let i = 0; i < boats.state.length; i++) {
      const s = boats.state[i];
      const c = Math.cos(s.heading), sn = Math.sin(s.heading);
      const rx = x - s.x, rz = z - s.z;
      h = Math.max(h, need(boxDist(rx * c - rz * sn, rx * sn + rz * c, s.hl, s.hw), boats.boats[i].roof ? 4.3 : 1.7));
    }
    h = Math.max(h, need(boxDist(x + 0.2, z + 10.5, 4.8, 0.9), 2.3), need(Math.hypot(x - 3.75, z + 10.5) - 0.8, 6.0));
    for (const [bx, bz] of [[2.0, -3.9], [8.3, -5.4], [12.9, 7.6]]) h = Math.max(h, need(Math.hypot(x - bx, z - bz) - 0.45, 1.2));
    return h;
  };

  // 盘旋轨迹（含周期性掠水）
  const circleXZ = (C, t) => {
    const a = C.a + C.w * t;
    return [C.cx + Math.cos(a) * C.rx + Math.sin(a * 2.3) * 0.5, C.cz + Math.sin(a) * C.rz];
  };
  const skimAmount = (G, t) => {
    if (G.i % 2) return 0;
    const P = 23 + G.i * 4.1;
    const u = (((t + G.i * 7.7) % P) + P) % P;
    return smooth(0, 3.0, u) * (1 - smooth(4.2, 7.6, u));
  };
  const circleAt = (G, t, out) => {
    const C = G.circle;
    const [x, z] = circleXZ(C, t);
    let y = C.y + Math.sin(t * 0.53 + G.i) * 0.55;
    // 掠过水面
    const k = skimAmount(G, t);
    if (k > 0) y = lerp(y, 0.27 + 0.05 * Math.sin(t * 2.3), k);
    // 前后两秒内的障碍决定最低高度，提前平缓抬升
    let floor = 0;
    for (let s = -2.4; s <= 2.41; s += 0.3) {
      const [qx, qz] = circleXZ(C, t + s);
      const h = clearHeight(qx, qz);
      if (h > floor) floor = Math.max(floor, h * (1 - smooth(0.2, 2.4, Math.abs(s))));
    }
    if (floor > 0) y = 0.5 * (y + floor + Math.sqrt((y - floor) * (y - floor) + 0.09));
    return out.set(x, y, z);
  };

  const phaseAt = (G, t) => {
    let u = t + G.spec.offset;
    const cyc = Math.floor(u / G.cycle);
    u -= cyc * G.cycle;
    let base = t - u;
    for (let k = 0; k < G.spec.seq.length; k++) {
      const [fly, perch, fn] = G.spec.seq[k];
      const len = fly + APPROACH + perch + TAKEOFF;
      if (u < len) {
        const key = cyc * 10 + k;
        if (u < fly) return { kind: 'fly', u, fn, key };
        if (u < fly + APPROACH) return { kind: 'approach', u: (u - fly) / APPROACH, fn, key, t0: base + fly, t1: base + fly + APPROACH };
        if (u < fly + APPROACH + perch) return { kind: 'perch', u: u - fly - APPROACH, left: fly + APPROACH + perch - u, fn, key };
        return { kind: 'takeoff', u: (u - fly - APPROACH - perch) / TAKEOFF, fn, key, t0: base + fly + APPROACH + perch, t1: base + len };
      }
      u -= len;
      base += len;
    }
    return { kind: 'fly', u: 0, fn: G.spec.seq[0][2], key: cyc * 10 };
  };

  const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), P2 = new THREE.Vector3(), P3 = new THREE.Vector3(), Q = new THREE.Vector3(), Q2 = new THREE.Vector3();
  const bez = (u, out) => {
    const v = 1 - u;
    return out.set(0, 0, 0).addScaledVector(P0, v * v * v).addScaledVector(P1, 3 * v * v * u).addScaledVector(P2, 3 * v * u * u).addScaledVector(P3, u * u * u);
  };
  const perch = { pos: new THREE.Vector3(), heading: 0, floating: false };

  // 计算某时刻的位置与姿态
  function solve(G, t) {
    const ph = phaseAt(G, t);
    const res = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, bank: 0, flap: 0, fold: 0, legs: 0, headYaw: 0, headPitch: 0, ph };
    perch.floating = false;
    ph.fn(t, perch);
    const flightFromCircle = (tt) => {
      circleAt(G, tt, Q);
      circleAt(G, tt + 0.12, Q2).sub(Q);
      return Q2;
    };
    const heading = (v) => Math.atan2(-v.z, v.x);
    let st = G.startle;
    if (st && (st.key !== ph.key || t < st.t)) st = null;

    const gliding = () => {
      const burst = smooth(0.25, 0.75, Math.sin(t * 0.83 + G.i * 2.1) + 0.45 * Math.sin(t * 0.31 + G.i));
      // 贴水掠过时展翅滑翔，翼尖不入水
      res.flap = burst * (1 - smooth(0.2, 0.6, skimAmount(G, t)));
    };
    const takeoffPath = (from, t0, dur, u) => {
      P0.copy(from);
      const tEnd = t0 + dur;
      circleAt(G, tEnd, P3);
      const v = flightFromCircle(tEnd).multiplyScalar(1 / 0.12);
      const hd = heading(v);
      P1.copy(P0).add(Q.set(Math.cos(hd) * 1.15, 1.05, -Math.sin(hd) * 1.15));
      P2.copy(P3).addScaledVector(v, -dur / 3.2);
      bez(u, res.pos);
      bez(Math.min(u + 0.02, 1), Q2);
      if (u >= 0.98) bez(u - 0.02, Q).sub(res.pos).negate();
      else Q.copy(Q2).sub(res.pos);
      res.yaw = heading(Q);
      res.pitch = Math.atan2(Q.y, Math.hypot(Q.x, Q.z)) * 0.55;
      res.flap = 1 - smooth(0.75, 1.0, u) * 0.7;
      res.legs = 1 - smooth(0.0, 0.3, u);
    };

    if (st) {
      const u = (t - st.t) / TAKEOFF;
      if (u < 1) takeoffPath(st.from, st.t, TAKEOFF, clamp(u, 0, 1));
      else {
        circleAt(G, t, res.pos);
        const v = flightFromCircle(t);
        res.yaw = heading(v);
        res.bank = Math.sign(G.circle.w) * 0.24;
        gliding();
      }
      return res;
    }

    if (ph.kind === 'fly') {
      circleAt(G, t, res.pos);
      const v = flightFromCircle(t);
      res.yaw = heading(v);
      res.pitch = Math.atan2(v.y, Math.hypot(v.x, v.z)) * 0.6;
      res.bank = Math.sign(G.circle.w) * 0.24;
      gliding();
    } else if (ph.kind === 'approach') {
      const u = easeInOut(ph.u) * 0.5 + ph.u * 0.5;
      circleAt(G, ph.t0, P0);
      const v = flightFromCircle(ph.t0).multiplyScalar(1 / 0.12);
      P1.copy(P0).addScaledVector(v, APPROACH / 3.4);
      P3.copy(perch.pos);
      P2.copy(P3).add(Q.set(-Math.cos(perch.heading) * 1.5, 1.25, Math.sin(perch.heading) * 1.5));
      bez(u, res.pos);
      if (u < 0.97) bez(u + 0.02, Q).sub(res.pos);
      else {
        bez(u - 0.02, Q);
        Q.sub(res.pos).negate();
      }
      const yaw = heading(Q);
      const k = smooth(0.82, 1.0, u);
      res.yaw = yaw + Math.atan2(Math.sin(perch.heading - yaw), Math.cos(perch.heading - yaw)) * k;
      res.pitch = smooth(0.6, 0.9, u) * 0.55 * (1 - smooth(0.93, 1, u));
      res.flap = smooth(0.45, 0.7, u);
      res.legs = smooth(0.55, 0.8, u);
    } else if (ph.kind === 'perch') {
      res.pos.copy(perch.pos);
      res.yaw = perch.heading;
      res.fold = smooth(0, 0.35, ph.u);
      res.legs = perch.floating ? 0 : 1;
      // 偶尔转头
      const seg = Math.floor(t / 2.3 + G.i * 0.37);
      const f = smooth(0, 0.14, t / 2.3 + G.i * 0.37 - seg);
      const ya = (hash2(seg - 1, G.i) - 0.5) * 2.0, yb = (hash2(seg, G.i) - 0.5) * 2.0;
      res.headYaw = lerp(ya, yb, f);
      res.headPitch = hash2(seg, G.i + 9) < 0.18 ? -0.45 * Math.sin(Math.min((t / 2.3 + G.i * 0.37 - seg) * 2.4, 1) * Math.PI) : 0;
    } else {
      takeoffPath(perch.pos, ph.t0, TAKEOFF, ph.u);
    }
    return res;
  }

  function apply(G, s, t) {
    G.g.position.copy(s.pos);
    G.g.rotation.set(s.bank, s.yaw, s.pitch, 'YXZ');
    const folded = s.fold > 0.6;
    G.folded.visible = folded;
    for (const w of G.wings) {
      w.shoulder.visible = !folded;
      const f = s.flap;
      const beat = Math.sin(t * 11.5 + G.i);
      const glide = 0.14 + Math.sin(t * 1.3 + G.i) * 0.04;
      const up = lerp(glide, beat * 0.78 + 0.08, f);
      const tip = lerp(-0.2, Math.sin(t * 11.5 + G.i - 1.1) * 0.62, f);
      w.shoulder.rotation.set(-up * w.s, -w.s * s.fold * 1.3, 0);
      w.elbow.rotation.set(-tip, -s.fold * 1.6, 0);
    }
    G.legs.visible = s.legs > 0.5;
    G.head.rotation.set(0, s.headYaw, s.headPitch - s.pitch * 0.6);
  }

  return {
    gulls,
    reset() {
      for (const G of gulls) G.startle = null;
    },
    // 固定步长推进“被观看”反应
    step(t, camPos) {
      for (const G of gulls) {
        const ph = phaseAt(G, t);
        if (G.startle && G.startle.key !== ph.key) G.startle = null;
        if (G.startle || !(ph.kind === 'perch')) continue;
        perch.floating = false;
        ph.fn(t, perch);
        // 出海的船开过来时，浮在水面上的海鸥起飞让路
        const v = boats.state[1];
        const boatNear = perch.floating && boats.voyageTau >= 0 && Math.hypot(perch.pos.x - v.x, perch.pos.z - v.z) < 4.2;
        if (boatNear || perch.pos.distanceTo(camPos) < 3.7 + (G.i % 3) * 0.25) G.startle = { t, key: ph.key, from: perch.pos.clone() };
      }
    },
    update(t) {
      for (const G of gulls) apply(G, solve(G, t), t);
    },
  };
}
