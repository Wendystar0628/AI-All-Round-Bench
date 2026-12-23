// 码头街角与港口道具
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { glassMaterial } from '../core/glass.js';
import * as TX from '../core/textures.js';
import { rng, rgb, mixRgb, vnoise, lerp, clamp, TAU, smooth } from '../core/util.js';
import { QUAY_Y, SLIPWAY, WIND } from '../config.js';
import { fishBox, crate } from './buildings.js';
import { slipY } from './base.js';

export const SKIFF = { x: 10.3, z: 12.35 };   // 半拖上岸：船头浸在水里

// ───────── 乐器硬箱 ─────────
function instrumentCases(scene, reg) {
  const b = new Builder();
  const stick = new Builder();
  const silver = 0xc9d0d6, edge = 0x8f9aa2, latch = 0xe8eef0;
  const caseAt = (x, z, ry, L, H, D, decals) => {
    b.group([x, QUAY_Y, z], [0, ry, 0], () => {
      b.box(L, H, D, { p: [0, H / 2 + 0.02, 0], c: silver, bevel: 0.075, seg: 3, spec: 0.9, wet: 0.45 });
      // 中缝铝边与加强筋
      b.box(L + 0.012, 0.028, D + 0.012, { p: [0, H * 0.56 + 0.02, 0], c: edge, spec: 0.9 });
      for (const s of [-0.34, -0.17, 0.17, 0.34]) b.box(0.028, H + 0.008, D + 0.008, { p: [s * L, H / 2 + 0.02, 0], c: 0xb3bcc4, spec: 0.8, line: 0.45 });
      for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) b.sphere(0.042, { p: [sx * (L / 2 - 0.035), 0.02 + 0.035 + sy * (H - 0.07), sz * (D / 2 - 0.035)], c: edge, spec: 1, ws: 8, hs: 6 });
      // 锁扣与提手
      for (const s of [-0.24, 0.24]) {
        b.box(0.085, 0.085, 0.025, { p: [s * L, H * 0.57 + 0.02, D / 2 + 0.012], c: latch, spec: 1, bevel: 0.008 });
        b.box(0.035, 0.022, 0.02, { p: [s * L, H * 0.54 + 0.02, D / 2 + 0.03], c: 0x49545c });
      }
      b.tube([[-0.12, H * 0.62, D / 2 + 0.01], [-0.11, H * 0.55, D / 2 + 0.085], [0.11, H * 0.55, D / 2 + 0.085], [0.12, H * 0.62, D / 2 + 0.01]], 0.022, { c: 0x2e3438, spec: 0.5, segs: 16 });
      for (const s of [-1, 1]) b.box(0.05, 0.05, 0.03, { p: [s * 0.125, H * 0.63, D / 2 + 0.012], c: edge, spec: 1 });
      for (const s of [-0.3, 0.3]) b.box(0.07, 0.03, 0.05, { p: [s * L, 0.01, 0], c: 0x3a4248 });
      // 姓名挂牌
      b.tube([[0.13, H * 0.58, D / 2 + 0.08], [0.2, H * 0.4, D / 2 + 0.05]], 0.005, { c: 0xd2503c, rs: 4 });
      b.box(0.075, 0.1, 0.008, { p: [0.21, H * 0.34, D / 2 + 0.05], r: [0, 0, 0.2], c: 0xfbf8ec, bevel: 0.003 });
      for (const [px, pz, w, h, uvq, rot] of decals) {
        const geo = new THREE.PlaneGeometry(w, h);
        const uv = geo.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uvq % 2) * 0.5 + uv.getX(i) * 0.5, (uvq < 2 ? 0.5 : 0) + uv.getY(i) * 0.5);
        stick.group([x, QUAY_Y, z], [0, ry, 0], () => stick.add(geo, { p: [px, H + 0.024, pz], r: [-Math.PI / 2, 0, rot], c: 0xffffff, spec: 0.6, line: 0.3 }));
      }
    });
    for (let i = 0; i < 46; i++) {
      const r = rng(2501 + i + Math.floor(x * 10));
      const lx = r.range(-L / 2 + 0.08, L / 2 - 0.08), lz = r.range(-D / 2 + 0.08, D / 2 - 0.08);
      const c = Math.cos(ry), s = Math.sin(ry);
      reg.beads.push([x + lx * c + lz * s, QUAY_Y + H + 0.03, z - lx * s + lz * c]);
    }
  };
  caseAt(0.82, 6.05, 0.1, 1.2, 0.3, 0.52, [[-0.32, 0.02, 0.4, 0.2, 0, 0.12], [0.3, -0.04, 0.34, 0.17, 1, -0.2]]);
  caseAt(1.92, 6.0, -0.06, 0.82, 0.36, 0.56, [[0.04, 0.05, 0.36, 0.18, 2, 0.25], [-0.18, -0.13, 0.26, 0.13, 3, -0.15]]);
  scene.add(b.mesh(toonMaterial({})));
  scene.add(stick.mesh(toonMaterial({ map: TX.sticker() })));

  // 弹珠汽水瓶与被风吹动的乐谱
  const g = new Builder();
  const bottle = [[0.001, 0], [0.042, 0], [0.046, 0.02], [0.046, 0.14], [0.036, 0.165], [0.022, 0.18], [0.027, 0.2], [0.021, 0.215], [0.021, 0.262], [0.027, 0.265], [0.027, 0.285], [0.001, 0.285]];
  g.lathe(bottle, 18, { p: [2.62, QUAY_Y, 6.32], c: 0x9fe4dc });
  const glassMesh = new THREE.Mesh(g.geometry(), glassMaterial({ tint: 0x8fe0d4, alpha: 0.42, beads: 0 }));
  glassMesh.layers.set(1);
  glassMesh.renderOrder = 6;
  scene.add(glassMesh);
  const s = new Builder();
  s.cyl(0.04, 0.04, 0.055, 14, { p: [2.62, QUAY_Y + 0.04, 6.32], c: 0x72c8d8, spec: 1, emit: 0.25 });
  s.sphere(0.016, { p: [2.62, QUAY_Y + 0.195, 6.32], c: 0xd8fbff, spec: 1, emit: 0.4 });
  s.cyl(0.029, 0.029, 0.025, 14, { p: [2.62, QUAY_Y + 0.278, 6.32], c: 0x3f8fc0, spec: 0.8 });
  s.cyl(0.0475, 0.0475, 0.055, 18, { p: [2.62, QUAY_Y + 0.1, 6.32], c: 0xf7f4e8, open: true });
  // 压着乐谱的小石子
  s.ico(0.055, 0, { p: [1.2, QUAY_Y + 0.045, 6.66], s: [1.2, 0.7, 1], c: 0x8a928e });
  scene.add(s.mesh(toonMaterial({})));
  const sm = new Builder();
  const sheet = new THREE.PlaneGeometry(0.34, 0.45, 8, 10);
  sm.add(sheet, {
    p: [1.3, QUAY_Y + 0.012, 6.8], r: [-Math.PI / 2, 0, 0.5], c: 0xffffff, line: 0.6,
    sway: (lx, ly) => Math.max(0, -ly / 0.45 + 0.1) * 0.22, phase: 2.0,
  });
  scene.add(sm.mesh(toonMaterial({ sway: 'wind', double: true, map: TX.sheetMusic() })));
}

// ───────── 透明雨伞 ─────────
function umbrella(scene, reg) {
  const solid = new Builder();
  const canopy = new Builder();
  // 撑开的透明长柄伞斜靠在护轮坎旁：伞顶朝斜上方、伞沿与弯钩手柄着地
  const R = 0.5, DEPTH = 0.23, LEN = 0.8;
  const axis = new THREE.Vector3(0.42, 0.62, 0.66).normalize(); // 由伞沿中心指向伞顶
  const sinTilt = Math.sqrt(1 - axis.y * axis.y);
  const C = new THREE.Vector3(3.62, QUAY_Y + R * sinTilt + 0.012, 5.3);
  const ex = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
  const ez = axis.clone().cross(ex).normalize();
  const at = (a, rad, h) => {
    const v = C.clone().addScaledVector(ex, Math.cos(a) * rad).addScaledVector(ez, Math.sin(a) * rad).addScaledVector(axis, h);
    return [v.x, v.y, v.z];
  };
  const N = 8, K = 7;
  const gore = (i, s, mid) => {
    const a = ((i + (mid ? 0.5 : 0)) / N) * TAU;
    const rad = R * Math.sin(s * Math.PI * 0.5) * (mid ? 1 - 0.07 * s : 1);
    const h = DEPTH * Math.cos(s * Math.PI * 0.5) - (mid ? 0.014 * s : 0);
    return at(a, rad, h);
  };
  const apex = at(0, 0, DEPTH);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < K; k++) {
      const s0 = k / K, s1 = (k + 1) / K;
      const a0 = gore(i, s0), a1 = gore(i, s1), c0 = gore(i + 1, s0), c1 = gore(i + 1, s1);
      const m0 = gore(i, s0, true), m1 = gore(i, s1, true);
      canopy.quad(a0, a1, m1, m0, { c: 0xffffff });
      canopy.quad(m0, m1, c1, c0, { c: 0xffffff });
      solid.rod(a0, a1, 0.0075, { c: 0xf4f8f8, spec: 1, seg: 5, line: 0.7 });
    }
    // 伞沿包边与末端珠尾
    const e0 = gore(i, 1), em = gore(i, 1, true), e1 = gore(i + 1, 1);
    solid.tube([e0, em, e1], 0.0075, { c: 0xffffff, rs: 5, segs: 10, line: 0.8 });
    solid.sphere(0.017, { p: e0, c: 0x9fd8d4, spec: 1, ws: 8, hs: 6 });
    // 伞下支撑骨
    solid.rod(at(0, 0, DEPTH - 0.34), gore(i, 0.62).map((v, j) => v - [axis.x, axis.y, axis.z][j] * 0.012), 0.0042, { c: 0xc4ced0, seg: 4 });
  }
  // 伞顶与中棒
  const along = (h) => at(0, 0, h);
  solid.rod(apex, along(DEPTH + 0.08), 0.011, { c: 0xe9eef0, spec: 1, r2: 0.004 });
  solid.sphere(0.026, { p: apex, c: 0xf7f9f6, spec: 1 });
  const end = along(DEPTH - LEN);
  solid.rod(apex, end, 0.013, { c: 0xd4dcde, spec: 0.9 });
  solid.rod(along(DEPTH - 0.36), along(DEPTH - 0.31), 0.025, { c: 0x8a9aa0, spec: 0.8, seg: 10 });
  // J 形手柄（贴地弯回）
  const E = new THREE.Vector3(...end);
  const down = axis.clone().negate();
  const hook = [E.clone().addScaledVector(down, -0.1), E.clone(), E.clone().add(new THREE.Vector3(-0.03, -0.04, -0.05)), E.clone().add(new THREE.Vector3(0.05, -0.03, -0.12)), E.clone().add(new THREE.Vector3(0.11, 0.02, -0.1))];
  for (const v of hook) v.y = Math.max(v.y, QUAY_Y + 0.028);
  solid.tube(hook, 0.027, { c: 0x2f8fa4, spec: 0.9, segs: 28, rs: 8 });
  // 雨珠
  const r = rng(2601);
  for (let k = 0; k < 130; k++) {
    const i = Math.floor(r() * N), s = r.range(0.12, 0.98), t = r();
    const A = gore(i, s), M = gore(i, s, true), B = gore(i + 1, s);
    const P = t < 0.5 ? A.map((v, j) => v + (M[j] - v) * t * 2) : M.map((v, j) => v + (B[j] - v) * (t - 0.5) * 2);
    reg.beads.push([P[0] + axis.x * 0.008, P[1] + axis.y * 0.008, P[2] + axis.z * 0.008]);
  }
  scene.add(solid.mesh(toonMaterial({})));
  const cm = new THREE.Mesh(canopy.geometry(), glassMaterial({ tint: 0xbdf0f0, alpha: 0.36, beads: 0 }));
  cm.layers.set(1);
  cm.renderOrder = 7;
  scene.add(cm);
  // 伞沿滴水点
  const rim = [];
  for (let i = 0; i < N; i++) rim.push(gore(i, 1));
  rim.sort((a, b) => b[1] - a[1]);
  reg.drips.push({ p: rim[3], floor: QUAY_Y, period: 1.7, phase: 0.2 });
  reg.drips.push({ p: rim[1], floor: QUAY_Y, period: 2.6, phase: 1.4 });
}

// ───────── 鱼箱与周转筐、章鱼壶、笼网 ─────────
function cargo(scene, reg) {
  const b = new Builder();
  const r = rng(2701);
  const Y = QUAY_Y;
  const boxes = (x, z, n, ry) => {
    for (let i = 0; i < n; i++) {
      fishBox(b, x + r.range(-0.04, 0.04), Y + i * 0.262, z + r.range(-0.03, 0.03), ry + r.range(-0.1, 0.1), { r, emit: 0, open: false });
    }
    for (let k = 0; k < 12; k++) reg.beads.push([x + r.range(-0.3, 0.3), Y + n * 0.262 + 0.004, z + r.range(-0.2, 0.2)]);
  };
  const crates = (x, z, n, ry, col) => {
    for (let i = 0; i < n; i++) crate(b, x + r.range(-0.03, 0.03), Y + i * 0.31, z + r.range(-0.03, 0.03), ry + r.range(-0.08, 0.08), col, 0);
  };
  // 仓库门前
  boxes(-9.55, -6.55, 4, 1.57);
  boxes(-9.55, -5.95, 3, 1.5);
  boxes(-8.95, -6.45, 2, 1.7);
  crates(-9.45, -0.05, 3, 1.55, 0x3f86c6);
  fishBox(b, -8.6, Y, -5.4, 0.5, { r, emit: 0, open: true });
  // 转角处
  boxes(-7.5, 4.95, 3, 0.15);
  crates(-6.75, 5.45, 2, -0.3, 0x3f86c6);
  crates(-7.65, 5.8, 1, 0.5, 0x2f74b0);
  // 南侧堤岸
  crates(5.6, 16.5, 3, 0.2, 0x3f86c6);
  crates(6.35, 16.65, 2, -0.1, 0x3f86c6);
  boxes(4.7, 16.7, 3, 0.05);
  boxes(9.2, 6.25, 2, 1.4);
  fishBox(b, 9.0, Y, 7.0, 1.9, { r, emit: 0, open: true });
  // 章鱼壶
  const pot = [[0.001, 0], [0.13, 0], [0.19, 0.1], [0.2, 0.22], [0.14, 0.34], [0.1, 0.38], [0.14, 0.43], [0.11, 0.43], [0.08, 0.38]];
  const potAt = (x, y, z, rx, rz, col) => {
    b.lathe(pot, 16, { p: [x, y, z], r: [rx, r() * 6, rz], c: col, spec: 0.35, wet: 0.3 });
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) potAt(-15.6 + i * 0.43, Y, 15.5 + j * 0.45, 0, 0, r.pick([0xb8704c, 0xa86244, 0xc4845a, 0x8a5a48]));
  for (let i = 0; i < 3; i++) potAt(-15.38 + i * 0.43, Y + 0.42, 15.72, r.range(-0.05, 0.05), r.range(-0.05, 0.05), r.pick([0xb8704c, 0xa86244, 0xc4845a]));
  potAt(-13.6, Y + 0.2, 15.9, Math.PI / 2 - 0.1, 0, 0xa86244);
  // 蟹笼
  const cage = (x, y, z, ry) => {
    b.group([x, y, z], [0, ry, 0], () => {
      const w = 0.72, h = 0.34, d = 0.5;
      for (const sx of [-w / 2, 0, w / 2]) {
        b.tube([[sx, 0.02, -d / 2], [sx, h * 0.7, -d / 2], [sx, h, -d / 4], [sx, h, d / 4], [sx, h * 0.7, d / 2], [sx, 0.02, d / 2]], 0.014, { c: 0x4a5a60, rs: 5, segs: 16 });
        b.rod([sx, 0.02, -d / 2], [sx, 0.02, d / 2], 0.014, { c: 0x4a5a60 });
      }
      for (const [yy, zz] of [[0.02, -d / 2], [0.02, d / 2], [h, -d / 4], [h, d / 4], [h * 0.45, -d / 2], [h * 0.45, d / 2]]) b.rod([-w / 2, yy, zz], [w / 2, yy, zz], 0.012, { c: 0x4a5a60 });
      for (let i = 1; i < 12; i++) {
        const x2 = -w / 2 + (w * i) / 12;
        for (const s of [-1, 1]) b.rod([x2, 0.02, s * d / 2], [x2, h * 0.74, s * d / 2], 0.0035, { c: 0x3f8a78, seg: 3, line: 0 });
        b.rod([x2, h, -d / 4], [x2, h, d / 4], 0.0035, { c: 0x3f8a78, seg: 3, line: 0 });
      }
      for (const yy of [h * 0.22, h * 0.6]) for (const s of [-1, 1]) b.rod([-w / 2, yy, s * d / 2], [w / 2, yy, s * d / 2], 0.0035, { c: 0x3f8a78, seg: 3, line: 0 });
      b.torus(0.08, 0.012, { p: [w / 2, h * 0.45, 0], r: [0, Math.PI / 2, 0], c: 0xe0662f, ts: 14, rs: 5 });
    });
  };
  cage(-11.8, Y, 16.2, 0.1);
  cage(-10.95, Y, 16.3, -0.15);
  cage(-11.38, Y + 0.35, 16.25, 0.05);
  // 浮标堆
  const ball = (x, y, z, rad, c) => {
    b.sphere(rad, { p: [x, y, z], c, spec: 0.8, wet: 0.4, ws: 22, hs: 16 });
    b.torus(rad * 0.4, rad * 0.09, { p: [x, y + rad * 0.96, z], c: 0x44525a, ts: 14, rs: 5 });
    b.torus(rad * 1.003, 0.012, { p: [x, y, z], r: [Math.PI / 2, 0, 0], c: 0x8a7a68, ts: 30, rs: 4, line: 0.2 });
  };
  ball(-7.9, Y + 0.3, -9.6, 0.3, 0xe07a2c);
  ball(-7.3, Y + 0.28, -9.4, 0.28, 0xf2ede0);
  ball(-7.65, Y + 0.28, -10.15, 0.28, 0xd9503c);
  ball(-7.6, Y + 0.74, -9.65, 0.25, 0xe0a82c);
  // 木托盘与缆绳盘
  const pallet = (x, z, ry) => {
    b.group([x, Y, z], [0, ry, 0], () => {
      for (let i = 0; i < 6; i++) b.box(0.14, 0.035, 1.1, { p: [-0.5 + i * 0.2, 0.125, 0], c: i % 2 ? 0xb08a5e : 0xa07c52, wet: 0.3 });
      for (const s of [-0.48, 0, 0.48]) b.box(1.14, 0.075, 0.09, { p: [0, 0.07, s], c: 0x8a6844 });
    });
  };
  pallet(-4.6, 15.4, 0.3);
  for (let k = 0; k < 7; k++) b.torus(0.4 - k * 0.022, 0.045, { p: [-4.6, Y + 0.19 + k * 0.05, 15.4], r: [Math.PI / 2, 0, k], c: 0xe8d8a8, ts: 34, rs: 6, line: 0.7 });
  pallet(-17.0, -8.3, 0);
  crates(-17.0, -8.3, 2, 0.4, 0x3f86c6);
  // 油桶
  const drum = (x, z, col) => {
    b.cyl(0.3, 0.3, 0.82, 20, { p: [x, Y + 0.41, z], c: col, spec: 0.5, wet: 0.3 });
    for (const yy of [0.02, 0.27, 0.55, 0.81]) b.torus(0.302, 0.018, { p: [x, Y + yy, z], r: [Math.PI / 2, 0, 0], c: mixRgb(rgb(col), [0, 0, 0], 0.25), ts: 26, rs: 5 });
    for (let k = 0; k < 8; k++) b.box(0.05, 0.12 + r() * 0.2, 0.01, { p: [x + Math.sin(k) * 0.302, Y + r.range(0.15, 0.6), z + Math.cos(k) * 0.302], r: [0, k, 0], c: 0x9a5c38, line: 0 });
    for (let k = 0; k < 16; k++) reg.beads.push([x + r.range(-0.2, 0.2), Y + 0.83, z + r.range(-0.2, 0.2)]);
  };
  drum(-17.2, 13.2, 0x3a7c94);
  drum(-17.25, 14.0, 0xc0503c);
  scene.add(b.mesh(toonMaterial({})));
}

// ───────── 晒网架与浮球绳串 ─────────
function netRack(scene, reg) {
  const b = new Builder();
  const net = new Builder();
  const floats = new Builder();
  const Y = QUAY_Y;
  const r = rng(2801);
  const rack = (x0, x1, z, H, netCol, seed) => {
    for (const x of [x0, (x0 + x1) / 2, x1]) {
      b.rod([x, Y, z - 0.32], [x, Y + H, z], 0.035, { c: 0x6e5a50, spec: 0.3 });
      b.rod([x, Y, z + 0.32], [x, Y + H, z], 0.035, { c: 0x6e5a50, spec: 0.3 });
      b.rod([x, Y + H * 0.45, z - 0.18], [x, Y + H * 0.45, z + 0.18], 0.02, { c: 0x6e5a50 });
    }
    b.rod([x0 - 0.15, Y + H, z], [x1 + 0.15, Y + H, z], 0.04, { c: 0x8a6e58, spec: 0.3 });
    // 渔网：经纬细绳编成的垂幕
    const cols = Math.round((x1 - x0) / 0.14), rows = 13;
    const rr = rng(seed);
    const phase = rr() * 6;
    const P = (i, j, side) => {
      const u = i / cols, v = j / rows;
      const x = x0 + u * (x1 - x0) + Math.sin(u * 23 + j) * 0.02;
      const drop = v * (H - 0.28) * (0.82 + 0.18 * Math.sin(u * 9 + seed)) + Math.sin(u * Math.PI * 4) * 0.05 * v;
      return [x, Y + H - drop + Math.abs(Math.sin(u * cols * 0.5)) * 0.015, z + side * (0.04 + v * 0.16 + Math.sin(u * 17 + v * 5 + seed) * 0.05 * v)];
    };
    for (const side of [1, -1]) {
      const rowsS = side > 0 ? rows : Math.round(rows * 0.6);
      for (let i = 0; i <= cols; i++) {
        for (let j = 0; j < rowsS; j++) {
          const a = P(i, j, side), c = P(Math.min(i + 1, cols), j + 1, side), d = P(Math.max(i - 1, 0), j + 1, side);
          const sw = (lx, ly, lz, wx, wy) => clamp((Y + H - wy) / H, 0, 1) * 0.9;
          if (i < cols) net.rod(a, c, 0.0048, { c: netCol, seg: 3, sway: sw, phase: phase + i * 0.05, line: 0 });
          if (i > 0) net.rod(a, d, 0.0048, { c: netCol, seg: 3, sway: sw, phase: phase + i * 0.05, line: 0 });
        }
      }
      // 下沿坠绳与小浮子
      const pts = [];
      for (let i = 0; i <= cols; i++) pts.push(P(i, rowsS, side));
      net.tube(pts, 0.013, { c: 0xd9b56a, rs: 4, segs: cols * 2, sway: (lx, ly, lz, wx, wy) => clamp((Y + H - wy) / H, 0, 1) * 0.9, phase, line: 0.3 });
      for (let i = 2; i < cols; i += 4) {
        const p = P(i, rowsS, side);
        net.sphere(0.045, { p, c: side > 0 ? 0xf07030 : 0xf2efe4, spec: 0.7, ws: 9, hs: 7, sway: clamp((Y + H - p[1]) / H, 0, 1) * 0.9, phase: phase + i * 0.05, line: 0.5 });
      }
    }
  };
  rack(-4.4, -1.0, 11.6, 1.75, 0x2f7a70, 3);
  rack(-0.2, 2.6, 12.9, 1.5, 0x4a6a9a, 9);
  // 浮球绳串：挂在竖架上
  const post = (x, z, h) => {
    b.cyl(0.05, 0.07, h, 10, { p: [x, Y + h / 2, z], c: 0x6e5a50 });
    b.cyl(0.16, 0.2, 0.1, 12, { p: [x, Y + 0.05, z], c: 0x8e9692 });
  };
  post(-5.6, 12.6, 2.2);
  post(-5.6, 10.6, 2.2);
  b.rod([-5.6, Y + 2.15, 10.5], [-5.6, Y + 2.15, 12.7], 0.035, { c: 0x8a6e58 });
  const colors = [0xf07030, 0xf2efe4, 0xd9503c, 0x3f8fc0, 0xe0a82c];
  for (let s = 0; s < 7; s++) {
    const z = 10.75 + s * 0.29;
    const len = r.range(0.9, 1.65);
    const phase = s * 0.8;
    const sw = (lx, ly, lz, wx, wy) => clamp((Y + 2.15 - wy) / 1.8, 0, 1) * 1.1;
    floats.tube([[-5.6, Y + 2.15, z], [-5.59, Y + 2.15 - len * 0.5, z + 0.02], [-5.6, Y + 2.15 - len, z]], 0.009, { c: 0xc9b888, rs: 4, segs: 8, sway: sw, phase, line: 0.3 });
    const n = Math.floor(len / 0.23);
    for (let k = 1; k <= n; k++) {
      const y = Y + 2.15 - (k / n) * len;
      floats.sphere(r.range(0.075, 0.115), { p: [-5.6 + r.range(-0.02, 0.02), y, z], c: r.pick(colors), spec: 0.8, wet: 0.3, ws: 14, hs: 10, sway: clamp((Y + 2.15 - y) / 1.8, 0, 1) * 1.1, phase, line: 0.8 });
    }
    reg.beads.push([-5.55, Y + 2.19, z]);
  }
  // 靠着架子的一堆浮球网
  for (let i = 0; i < 9; i++) floats.sphere(r.range(0.11, 0.17), { p: [-3.9 + r.range(-0.35, 0.35), Y + 0.13 + (i > 6 ? 0.17 : 0), 12.45 + r.range(-0.25, 0.25)], c: r.pick(colors), spec: 0.8, ws: 16, hs: 12 });
  scene.add(b.mesh(toonMaterial({})));
  scene.add(net.mesh(toonMaterial({ sway: 'wind', double: true }), { castShadow: false }));
  scene.add(floats.mesh(toonMaterial({ sway: 'wind' })));
}

// ───────── 手摇绞盘与小型吊杆 ─────────
function winchAndDavit(scene, reg) {
  const b = new Builder();
  const Y = QUAY_Y;
  const r = rng(2901);
  const rust = 0xa65a32, rust2 = 0x80503c, iron = 0x46565c;
  b.group([-7.55, Y, -0.6], [0, 0, 0], () => {
    b.box(0.95, 0.09, 0.8, { p: [0, 0.045, 0], c: rust2, bevel: 0.015, spec: 0.2 });
    for (const sx of [-0.38, 0.38]) for (const sz of [-0.3, 0.3]) b.cyl(0.035, 0.035, 0.04, 8, { p: [sx, 0.11, sz], c: 0x9a9490, spec: 0.6 });
    for (const s of [-0.3, 0.3]) {
      b.extrude([[-0.28, 0], [0.28, 0], [0.09, 0.56], [-0.09, 0.56]], 0.06, { p: [0, 0.09, s], c: rust, spec: 0.3, bevel: 0.01 });
      b.cyl(0.08, 0.08, 0.09, 14, { p: [0, 0.55, s], r: [Math.PI / 2, 0, 0], c: iron, spec: 0.7 });
    }
    b.cyl(0.14, 0.14, 0.54, 18, { p: [0, 0.55, 0], r: [Math.PI / 2, 0, 0], c: rust2, spec: 0.3 });
    for (let k = 0; k < 11; k++) b.torus(0.152, 0.022, { p: [0, 0.55, -0.22 + k * 0.044], c: k % 3 ? 0xb8b4a0 : 0xa8a290, ts: 22, rs: 5, line: 0.45 });
    for (const s of [-0.27, 0.27]) b.cyl(0.22, 0.22, 0.03, 24, { p: [0, 0.55, s], r: [Math.PI / 2, 0, 0], c: rust, spec: 0.3 });
    // 齿轮
    b.cyl(0.19, 0.19, 0.045, 22, { p: [0, 0.55, 0.375], r: [Math.PI / 2, 0, 0], c: iron, spec: 0.7 });
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      b.box(0.04, 0.05, 0.045, { p: [Math.cos(a) * 0.205, 0.55 + Math.sin(a) * 0.205, 0.375], r: [0, 0, a], c: iron, spec: 0.7 });
    }
    // 手摇柄
    b.rod([0, 0.55, 0.4], [0, 0.55, 0.5], 0.028, { c: iron });
    b.rod([0, 0.55, 0.49], [0.2, 0.74, 0.49], 0.022, { c: rust });
    b.rod([0.2, 0.74, 0.47], [0.2, 0.74, 0.66], 0.03, { c: 0x8a6448, spec: 0.5 });
  });
  // 吊杆
  b.group([-5.72, Y, -2.6], [0, 0, 0], () => {
    b.cyl(0.19, 0.23, 0.12, 18, { p: [0, 0.06, 0], c: rust2 });
    for (let k = 0; k < 6; k++) b.cyl(0.022, 0.022, 0.05, 6, { p: [Math.cos(k) * 0.17, 0.14, Math.sin(k) * 0.17], c: 0x9a9490 });
    b.cyl(0.075, 0.095, 1.85, 14, { p: [0, 1.0, 0], c: 0xe0a12c, spec: 0.4, wet: 0.2 });
    for (const yy of [0.35, 1.5]) b.cyl(0.098, 0.098, 0.08, 14, { p: [0, yy, 0], c: rust });
    b.rod([0, 1.88, 0], [1.3, 2.5, 0.25], 0.055, { c: 0xe0a12c, spec: 0.4 });
    b.rod([0, 1.15, 0], [0.75, 2.22, 0.145], 0.032, { c: rust });
    b.sphere(0.09, { p: [0, 1.92, 0], c: rust });
    b.torus(0.09, 0.028, { p: [1.33, 2.48, 0.256], r: [0, -0.19, 0], c: iron, ts: 20, rs: 6 });
    // 吊索与吊钩
    b.rod([1.42, 2.47, 0.273], [1.42, 1.15, 0.273], 0.01, { c: 0x5a6468, seg: 4 });
    b.cyl(0.05, 0.05, 0.11, 10, { p: [1.42, 1.1, 0.273], c: 0xc0503c, spec: 0.6 });
    b.torus(0.07, 0.018, { p: [1.42, 0.975, 0.273], r: [0, 0, 0.6], c: iron, arc: Math.PI * 1.45, ts: 18, rs: 6 });
    b.rod([1.35, 2.5, 0.26], [0.1, 1.0, 0.05], 0.009, { c: 0x5a6468, seg: 4 });
    // 立柱上的小绞轮
    b.cyl(0.09, 0.09, 0.14, 14, { p: [-0.02, 0.95, 0.13], r: [Math.PI / 2, 0, 0], c: iron });
    b.rod([-0.02, 0.95, 0.2], [0.1, 0.8, 0.22], 0.016, { c: rust });
    b.rod([0.1, 0.8, 0.21], [0.1, 0.8, 0.31], 0.022, { c: 0x8a6448 });
  });
  // 锈渍
  for (let i = 0; i < 30; i++) b.box(r.range(0.03, 0.14), 0.004, r.range(0.02, 0.08), { p: [-7.55 + r.range(-0.7, 0.7), Y + 0.004, -0.6 + r.range(-0.7, 0.7)], r: [0, r() * 3, 0], c: 0xb8906c, line: 0 });
  reg.drips.push({ p: [-4.3, Y + 1.0, -2.33], floor: 0, period: 2.4, phase: 1.1 });
  scene.add(b.mesh(toonMaterial({})));
}

// ───────── 长柄网兜与水桶 ─────────
function dipNet(scene, reg) {
  const b = new Builder();
  const Y = QUAY_Y;
  const wallX = -10.14;
  const dip = (z, len, ringR, col) => {
    const foot = [wallX + 0.62, Y + 0.03, z];
    const head = [wallX + 0.07, Y + len, z + 0.12];
    b.rod(foot, head, 0.022, { c: 0xc9a06a, spec: 0.5 });
    b.group([head[0] + 0.04, head[1] + ringR * 0.8, head[2] + 0.03], [0, Math.PI / 2, 0], () => {
      b.group([0, 0, 0], [-0.12, 0, 0], () => {
        b.torus(ringR, 0.016, { c: 0x8a9aa0, spec: 0.8, ts: 30, rs: 5 });
        for (let k = -4; k <= 4; k++) {
          const x = (k / 4.6) * ringR;
          const h = Math.sqrt(Math.max(ringR * ringR - x * x, 0));
          b.tube([[x, h, 0], [x * 0.8, 0, -0.12 * (1 - Math.abs(k) / 5)], [x, -h, 0]], 0.0035, { c: col, rs: 3, segs: 8, line: 0 });
          b.tube([[-h, x, 0], [0, x * 0.8, -0.12 * (1 - Math.abs(k) / 5)], [h, x, 0]], 0.0035, { c: col, rs: 3, segs: 8, line: 0 });
        }
      });
    });
  };
  dip(0.55, 2.3, 0.3, 0x2f7a70);
  dip(1.0, 2.0, 0.22, 0x4a6a9a);
  // 水桶
  const bucket = (x, z, col) => {
    b.lathe([[0.001, 0], [0.17, 0], [0.22, 0.34], [0.205, 0.34], [0.16, 0.03], [0.001, 0.03]], 22, { p: [x, Y, z], c: col, spec: 0.6, wet: 0.4 });
    b.torus(0.22, 0.013, { p: [x, Y + 0.34, z], r: [Math.PI / 2, 0, 0], c: 0xd4dcde, ts: 28, rs: 5 });
    b.torus(0.205, 0.008, { p: [x, Y + 0.34, z], r: [0.9, 0, 0], c: 0x8a9498, arc: Math.PI, ts: 20, rs: 4 });
    b.circle(0.19, 22, { p: [x, Y + 0.24, z], r: [-Math.PI / 2, 0, 0], c: 0x8fd0d4, spec: 1, wet: 1.5, line: 0.2 });
    reg.drips.push({ p: [x - 0.04, Y + 1.5, z + 0.03], floor: Y + 0.24, period: 4.2 + z, phase: z * 0.7 });
  };
  bucket(-9.62, 1.12, 0x3f88c4);
  bucket(-9.55, 0.28, 0xd86a52);
  // 胶靴刷与卷水管
  b.torus(0.26, 0.032, { p: [-9.75, Y + 0.035, -0.55], r: [Math.PI / 2, 0, 0], c: 0x3f9e8c, ts: 30, rs: 6 });
  b.torus(0.2, 0.032, { p: [-9.73, Y + 0.09, -0.52], r: [Math.PI / 2 + 0.05, 0, 0], c: 0x3f9e8c, ts: 26, rs: 6 });
  scene.add(b.mesh(toonMaterial({})));
}

// ───────── 自动贩卖机 ─────────
function vending(scene, reg) {
  const b = new Builder();
  const panel = new Builder();
  const Y = QUAY_Y;
  const pos = [-9.1, Y, 5.6];
  const ry = 0.62;
  b.group(pos, [0, ry, 0], () => {
    b.box(1.2, 0.08, 0.8, { p: [0, 0.04, 0], c: 0x8e9692, bevel: 0.02 });
    b.box(1.06, 1.86, 0.68, { p: [0, 1.01, 0], c: 0x3d8ca0, bevel: 0.045, spec: 0.7, wet: 0.4 });
    b.box(0.96, 1.2, 0.02, { p: [0, 1.28, 0.335], c: 0x1f3f4a });
    panel.group(pos, [0, ry, 0], () => panel.plane(0.9, 1.13, { p: [0, 1.28, 0.352], c: 0xffffff, emit: 0.95, line: 0.2 }));
    // 投币与取物口
    b.box(0.98, 0.34, 0.02, { p: [0, 0.48, 0.338], c: 0x2f6f82 });
    b.box(0.55, 0.14, 0.03, { p: [-0.16, 0.34, 0.345], c: 0x1c2a30, bevel: 0.01 });
    b.box(0.53, 0.03, 0.04, { p: [-0.16, 0.42, 0.355], c: 0x8a9aa0, spec: 0.9 });
    b.box(0.2, 0.22, 0.02, { p: [0.32, 0.5, 0.352], c: 0xd4dcde, spec: 0.8 });
    b.box(0.022, 0.07, 0.012, { p: [0.28, 0.55, 0.366], c: 0x2a3034 });
    b.box(0.1, 0.022, 0.012, { p: [0.34, 0.44, 0.366], c: 0x2a3034 });
    b.sphere(0.018, { p: [0.37, 0.55, 0.368], c: 0x7cf0a0, emit: 1.3 });
    // 锈蚀遮雨檐
    b.box(1.34, 0.055, 0.62, { p: [0, 2.04, 0.22], r: [0.2, 0, 0], c: 0x7c8e8c, bevel: 0.01, spec: 0.35, wet: 0.5 });
    for (let k = 0; k < 9; k++) b.cyl(0.028, 0.028, 0.61, 7, { p: [-0.6 + k * 0.15, 2.07, 0.22], r: [Math.PI / 2 + 0.2, 0, 0], c: k === 3 || k === 7 ? 0x977a68 : k % 2 ? 0x93a6a4 : 0x829694, spec: 0.55, wet: 0.45, line: 0.45 });
    // 檐面与檐口的锈斑，锈水顺着檐口往下挂
    {
      const q = rng(3090);
      for (let k = 0; k < 40; k++) {
        const x = q.range(-0.62, 0.62), front = k < 24;
        const d = front ? q.range(0.25, 0.31) : q.range(-0.28, 0.2);
        b.sphere(q.range(0.018, 0.05), { p: [x, 2.04 - d * Math.sin(0.2) + 0.052, 0.22 + d * Math.cos(0.2)], r: [0.2, 0, 0], s: [q.range(0.8, 1.9), 0.14, q.range(0.7, 1.4)], c: q.pick([0x9a5a38, 0xb0744a, 0x7c4630]), ws: 9, hs: 5, line: 0 });
      }
      for (let k = 0; k < 11; k++) b.box(q.range(0.012, 0.035), q.range(0.03, 0.11), 0.006, { p: [q.range(-0.64, 0.64), 1.93, 0.525], c: q.pick([0x9a5a38, 0xb0744a]), line: 0 });
    }
    for (const s of [-0.58, 0.58]) b.rod([s, 1.62, 0.34], [s, 1.98, 0.5], 0.018, { c: 0x6a4438 });
    for (let k = 0; k < 14; k++) {
      const x = -0.6 + k * 0.092;
      b.box(0.03, 0.04 + (k % 4) * 0.035, 0.006, { p: [x, 1.9 - (k % 4) * 0.015, 0.345], c: 0xa4683e, line: 0 });
    }
    b.box(0.3, 0.09, 0.008, { p: [-0.2, 1.93, 0.345], c: 0xf7f4e6, emit: 0.2 });
    // 旁边的空罐回收箱
    b.cyl(0.19, 0.17, 0.62, 16, { p: [0.82, 0.31, 0.05], c: 0x6fae9c, spec: 0.5 });
    b.cyl(0.2, 0.2, 0.06, 16, { p: [0.82, 0.65, 0.05], c: 0x4a7a6c });
    b.circle(0.06, 14, { p: [0.82, 0.683, 0.05], r: [-Math.PI / 2, 0, 0], c: 0x1c2a28 });
    b.cyl(0.04, 0.04, 0.11, 10, { p: [0.66, 0.1, 0.42], r: [0, 0, Math.PI / 2 - 0.1], c: 0xd86a52, spec: 0.9 });
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (let k = 0; k < 4; k++) {
    const lx = -0.6 + k * 0.4, lz = 0.53, ly = 1.99;
    reg.drips.push({ p: [pos[0] + lx * c + lz * s, Y + ly - 0.03, pos[2] - lx * s + lz * c], floor: Y, period: 1.8 + k * 0.43, phase: k * 0.6 });
  }
  for (let k = 0; k < 30; k++) {
    const r = rng(3100 + k);
    const lx = r.range(-0.62, 0.62), lz = r.range(-0.05, 0.5);
    reg.beads.push([pos[0] + lx * c + lz * s, Y + 2.085 - (lz - 0.22) * 0.2 + 0.02, pos[2] - lx * s + lz * c]);
  }
  scene.add(b.mesh(toonMaterial({})));
  scene.add(panel.mesh(toonMaterial({ map: TX.vendingPanel() })));
}

// ───────── 滑道与倒扣的小木舢板 ─────────
function slipwayAndSkiff(scene, reg) {
  const b = new Builder();
  const S = SLIPWAY;
  const r = rng(3201);
  // 坡面
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = S.x0 + ((S.xEnd - S.x0) * i) / n, c = S.x0 + ((S.xEnd - S.x0) * (i + 1)) / n;
    const ya = slipY(a), yc = slipY(c);
    const wet = ya < 0.55;
    const col = wet ? (ya < 0.12 ? 0x7f968c : 0xa3aea6) : i % 2 ? 0xc6cac2 : 0xbec3bc;
    b.quad([a, ya, S.z1], [c, yc, S.z1], [c, yc, S.z0], [a, ya, S.z0], { c: col, spec: 0.5, wet: wet ? 0.9 : 0.45, line: 0.4 });
    // 防滑横槽
    b.box(0.06, 0.028, S.z1 - S.z0 - 0.3, { p: [(a + c) / 2, (ya + yc) / 2 + 0.004, (S.z0 + S.z1) / 2], r: [0, 0, Math.atan2(yc - ya, c - a)], c: wet ? 0x687a74 : 0x99a19c, line: 0.3 });
  }
  // 伸出岸外部分的楔形体
  for (const z of [S.z0, S.z1]) {
    const s = z === S.z0 ? -1 : 1;
    const A = [11, -1.6, z], B = [S.xEnd, -1.6, z], C = [S.xEnd, S.yEnd, z], D = [11, slipY(11), z];
    if (s > 0) b.quad(A, B, C, D, { c: 0xa4aca6, line: 0.6 });
    else b.quad(B, A, D, C, { c: 0xa4aca6, line: 0.6 });
  }
  b.quad([S.xEnd, -1.6, S.z1], [S.xEnd, -1.6, S.z0], [S.xEnd, S.yEnd, S.z0], [S.xEnd, S.yEnd, S.z1], { c: 0x98a29c });
  // 坡道两侧的侧壁（陆地缺口内）
  for (const z of [S.z0, S.z1]) {
    const s = z === S.z0 ? 1 : -1;
    const A = [S.x0, QUAY_Y, z], B = [11, slipY(11), z], C = [11, QUAY_Y, z];
    if (s > 0) b.tri(A, B, C, { c: 0xb0b6b0 });
    else b.tri(B, A, C, { c: 0xb0b6b0 });
    b.box(11 - S.x0, 0.07, 0.16, { p: [(S.x0 + 11) / 2, QUAY_Y - 0.03, z - s * 0.07], c: 0xd4d7d0, bevel: 0.02 });
  }
  // 轨道枕木
  for (const z of [S.z0 + 0.55, S.z0 + 1.45]) {
    b.rod([S.x0 + 0.4, slipY(S.x0 + 0.4) + 0.045, z], [S.xEnd - 0.1, slipY(S.xEnd - 0.1) + 0.045, z], 0.04, { c: 0x8a5a40, spec: 0.3 });
  }
  scene.add(b.mesh(toonMaterial({})));

  // 倒扣的舢板：南舷垫起，留出猫的藏身处
  const s = new Builder();
  const L = 3.2;
  const slope = Math.atan2(S.yEnd - QUAY_Y, S.xEnd - S.x0);
  const hb = (u) => 0.66 * (u < 0.5 ? lerp(0.78, 1, smooth(0, 0.5, u)) : 1 - Math.pow((u - 0.5) / 0.5, 2.2));
  const depth = (u) => 0.46 - 0.14 * Math.pow(Math.max(0, u - 0.6) / 0.4, 2);
  const N = 22;
  const lift = 0.44; // 南舷抬起高度
  const cx = SKIFF.x;
  s.group([cx, slipY(cx) + 0.035, SKIFF.z], [0, 0, slope], () => {
    s.group([0, 0, -0.6], [-Math.atan2(lift, 1.2), 0, 0], () => {
      s.group([0, 0, 0.6], () => {
        const prof = (u) => {
          const w = hb(u), d = depth(u);
          return [[-w, 0], [-w * 0.93, d * 0.55], [-w * 0.6, d * 0.9], [0, d], [w * 0.6, d * 0.9], [w * 0.93, d * 0.55], [w, 0]];
        };
        for (let i = 0; i < N; i++) {
          const u0 = i / N, u1 = (i + 1) / N;
          const x0 = -L / 2 + u0 * L, x1 = -L / 2 + u1 * L;
          const p0 = prof(u0), p1 = prof(u1);
          for (let j = 0; j < 6; j++) {
            const col = j % 2 ? 0xa9784c : 0xb98a5c;
            const A = [x0, p0[j][1], p0[j][0]], B = [x1, p1[j][1], p1[j][0]], C = [x1, p1[j + 1][1], p1[j + 1][0]], D = [x0, p0[j + 1][1], p0[j + 1][0]];
            s.quad(A, D, C, B, { c: col, spec: 0.45, wet: 0.45, line: 0.5 });
            s.quad(A, B, C, D, { c: 0x6e4a30, line: 0.3 });
          }
        }
        // 外板接缝、舷侧残漆与苔痕
        for (let j = 1; j < 6; j++) {
          if (j === 3) continue;
          const seam = [];
          for (let i = 0; i <= N; i++) {
            const u = i / N, q = prof(u)[j];
            seam.push([-L / 2 + u * L, q[1] + 0.006, q[0] * 1.004]);
          }
          s.tube(seam, 0.0085, { c: 0x5c3b24, segs: 40, rs: 4, line: 0.0 });
        }
        // 舷缘下的褪色漆带
        for (const j of [0, 5]) {
          for (let i = 0; i < N; i++) {
            const a0 = prof(i / N), c0 = prof((i + 1) / N);
            const lp = (p0, p1, t) => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
            const lo = j === 0 ? 0.04 : 0.42, hi = j === 0 ? 0.58 : 0.96;
            const A = lp(a0[j], a0[j + 1], lo), B = lp(c0[j], c0[j + 1], lo), C = lp(c0[j], c0[j + 1], hi), D = lp(a0[j], a0[j + 1], hi);
            const x0 = -L / 2 + (i / N) * L, x1 = -L / 2 + ((i + 1) / N) * L;
            const o = (q) => q[0] * 1.012;
            s.quad([x0, A[1] + 0.004, o(A)], [x0, D[1] + 0.004, o(D)], [x1, C[1] + 0.004, o(C)], [x1, B[1] + 0.004, o(B)], { c: i % 3 ? 0xb4c9c4 : 0xabc2bd, spec: 0.35, wet: 0.4, line: 0.0 });
          }
          for (let k = 0; k < 16; k++) {
            const u = r.range(0.06, 0.9), q = prof(u), t = r.range(0.1, 0.9);
            const y = q[j][1] + (q[j + 1][1] - q[j][1]) * t, z = (q[j][0] + (q[j + 1][0] - q[j][0]) * t) * 1.016;
            s.sphere(r.range(0.012, 0.034), { p: [-L / 2 + u * L, y + 0.006, z], s: [r.range(1.2, 2.4), 0.3, 0.3], c: r.pick([0x9a6c44, 0x87603e, 0x6f5a40]), ws: 8, hs: 5, line: 0 });
          }
        }
        for (let k = 0; k < 26; k++) {
          const u = r.range(0.04, 0.9), j = r.int(1, 4), t = r();
          const a = prof(u)[j], c = prof(u)[j + 1];
          const y = a[1] + (c[1] - a[1]) * t, z = a[0] + (c[0] - a[0]) * t;
          s.sphere(r.range(0.018, 0.05), { p: [-L / 2 + u * L, y + 0.002, z], s: [1.4, 0.16, 0.9], c: r.pick([0x6f8a4a, 0x87603e, 0xc9a478, 0x5f7a44]), ws: 8, hs: 5, line: 0 });
        }
        // 船尾板
        const p = prof(0);
        for (let j = 1; j < 6; j++) s.tri([-L / 2, p[0][1], p[0][0]], [-L / 2, p[j + 1][1], p[j + 1][0]], [-L / 2, p[j][1], p[j][0]], { c: 0x8a5c3a });
        // 龙骨与舷缘
        const keel = [], g1 = [], g2 = [];
        for (let i = 0; i <= N; i++) {
          const u = i / N, x = -L / 2 + u * L;
          keel.push([x, depth(u) + 0.02, 0]);
          g1.push([x, 0.02, hb(u)]);
          g2.push([x, 0.02, -hb(u)]);
        }
        s.tube(keel, 0.038, { c: 0x6a4228, segs: 40, spec: 0.5 });
        s.tube(g1, 0.036, { c: 0x4a7c8c, segs: 40, spec: 0.6 });
        s.tube(g2, 0.036, { c: 0x4a7c8c, segs: 40, spec: 0.6 });
        for (const u of [0.18, 0.42, 0.66]) {
          const x = -L / 2 + u * L, w = hb(u), d = depth(u);
          s.tube([[x, 0.02, -w], [x, d * 0.57, -w * 0.945], [x, d * 0.93, -w * 0.6], [x, d + 0.01, 0], [x, d * 0.93, w * 0.6], [x, d * 0.57, w * 0.945], [x, 0.02, w]], 0.014, { c: 0x7a5236, segs: 20 });
          s.box(0.09, 0.04, w * 2 - 0.1, { p: [x, 0.09, 0], c: 0x9a6c44 });
        }
        for (let k = 0; k < 70; k++) {
          const u = r.range(0.03, 0.95);
          const w = hb(u), d = depth(u);
          const z = r.range(-0.8, 0.8) * w;
          reg.beads.push({ local: [-L / 2 + u * L, d * (1 - Math.pow(Math.abs(z) / (w + 0.001), 3) * 0.45) + 0.02, z], m: s.matrix.clone() });
        }
      });
    });
    // 垫木
    s.box(0.2, 0.4, 0.2, { p: [-0.95, 0.2, 0.56], r: [0, 0.3, 0], c: 0x8a6844, bevel: 0.02 });
    s.box(0.22, 0.36, 0.2, { p: [1.05, 0.18, 0.44], r: [0, -0.2, 0], c: 0x9a7650, bevel: 0.02 });
    s.box(0.3, 0.09, 0.26, { p: [-0.95, 0.045, 0.56], c: 0x7a5a3c });
    // 干草垫（猫窝）
    s.box(0.7, 0.03, 0.5, { p: [-0.05, 0.015, 0.22], c: 0xb0584a, bevel: 0.012 });
    s.box(0.6, 0.025, 0.4, { p: [-0.05, 0.035, 0.22], c: 0xd8b07a, bevel: 0.01 });
  });
  // 旁边的桨与缆
  s.rod([7.3, slipY(7.3) + 0.05, 10.85], [9.8, slipY(9.8) + 0.05, 10.75], 0.03, { c: 0xc69a68 });
  s.box(0.5, 0.03, 0.14, { p: [10.05, slipY(10.05) + 0.045, 10.74], r: [0, 0.04, slope], c: 0xc69a68, bevel: 0.01 });
  s.tube([[SKIFF.x - 1.6, slipY(SKIFF.x - 1.6) + 0.16, SKIFF.z - 0.2], [6.9, slipY(6.9) + 0.04, 11.9], [6.45, QUAY_Y + 0.05, 11.6], [6.1, QUAY_Y + 0.05, 12.0]], 0.026, { c: 0xe8d8a8, segs: 30 });
  s.cyl(0.07, 0.09, 0.3, 10, { p: [6.05, QUAY_Y + 0.15, 12.0], c: 0x2a2f36, spec: 0.4 });
  scene.add(s.mesh(toonMaterial({ double: true })));
}

// ───────── 告示牌、风向袋、小旗 ─────────
function signs(scene, reg) {
  const b = new Builder();
  const face = new Builder();
  const Y = QUAY_Y;
  const pos = [-4.3, Y, 5.75];
  const ry = 0.4;
  b.group(pos, [0, ry, 0], () => {
    for (const s of [-0.68, 0.68]) {
      b.box(0.11, 1.95, 0.11, { p: [s, 0.97, 0], c: 0x7a5a42, bevel: 0.015 });
      b.box(0.2, 0.09, 0.2, { p: [s, 0.045, 0], c: 0x8e9692 });
      b.cone(0.085, 0.09, 4, { p: [s, 1.99, 0], r: [0, Math.PI / 4, 0], c: 0x55707a });
    }
    b.box(1.46, 0.98, 0.07, { p: [0, 1.28, 0], c: 0x66503e, bevel: 0.012 });
    b.box(1.66, 0.06, 0.2, { p: [0, 1.84, 0.02], r: [0.12, 0, 0], c: 0x4f8c94, spec: 0.5, wet: 0.5 });
  });
  face.group(pos, [0, ry, 0], () => {
    face.plane(1.34, 0.89, { p: [0, 1.28, 0.04], c: 0xffffff, spec: 0.3 });
    face.plane(1.34, 0.89, { p: [0, 1.28, -0.04], r: [0, Math.PI, 0], c: 0xffffff });
  });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (let k = 0; k < 22; k++) {
    const lx = -0.8 + k * 0.076, lz = 0.11;
    reg.beads.push([pos[0] + lx * c + lz * s, Y + 1.865, pos[2] - lx * s + lz * c]);
  }
  reg.drips.push({ p: [pos[0] + 0.75 * c + 0.13 * s, Y + 1.8, pos[2] - 0.75 * s + 0.13 * c], floor: Y, period: 2.8, phase: 0.9 });
  scene.add(b.mesh(toonMaterial({})));
  scene.add(face.mesh(toonMaterial({ map: TX.harborSign() })));

  // 旗绳与小旗
  const fl = new Builder();
  const pole = new Builder();
  const colors = [0xe0503c, 0xf2c22e, 0x3f8fc0, 0xfbf8ec, 0x4fa878, 0xe8825a];
  const bunting = (a, c2, sag, n, seed) => {
    const P = (t) => [lerp(a[0], c2[0], t), lerp(a[1], c2[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c2[2], t)];
    const pts = [];
    for (let k = 0; k <= 14; k++) pts.push(P(k / 14));
    pole.tube(pts, 0.008, { c: 0x66503e, rs: 4, segs: 40, line: 0.2 });
    for (let k = 1; k < n; k++) {
      const t0 = k / n - 0.3 / n, t1 = k / n + 0.3 / n;
      const A = P(t0), B = P(t1), C = P(k / n);
      const tip = [C[0], C[1] - 0.3, C[2]];
      const rows = 3;
      for (let j = 0; j < rows; j++) {
        const v0 = j / rows, v1 = (j + 1) / rows;
        const L0 = [lerp(A[0], tip[0], v0), lerp(A[1], tip[1], v0), lerp(A[2], tip[2], v0)];
        const R0 = [lerp(B[0], tip[0], v0), lerp(B[1], tip[1], v0), lerp(B[2], tip[2], v0)];
        const L1 = [lerp(A[0], tip[0], v1), lerp(A[1], tip[1], v1), lerp(A[2], tip[2], v1)];
        const R1 = [lerp(B[0], tip[0], v1), lerp(B[1], tip[1], v1), lerp(B[2], tip[2], v1)];
        const sw = (lx, ly, lz, wx, wy) => clamp((C[1] - wy) / 0.3, 0, 1) * 0.85;
        fl.quad(L1, R1, R0, L0, { c: colors[(k + seed) % colors.length], sway: sw, phase: k * 0.9 + seed, line: 0.6 });
      }
    }
  };
  pole.cyl(0.05, 0.07, 3.6, 10, { p: [-9.3, Y + 1.8, -8.6], c: 0x8a9498, spec: 0.6 });
  pole.cyl(0.05, 0.07, 3.2, 10, { p: [-7.4, Y + 1.6, 3.3], c: 0x8a9498, spec: 0.6 });
  bunting([-9.3, Y + 3.55, -8.6], [-10.1, Y + 3.95, -5.9], 0.25, 8, 0);
  bunting([-7.4, Y + 3.15, 3.3], [-10.15, Y + 4.0, 0.9], 0.3, 9, 2);
  bunting([-6.35, Y + 3.3, 3.55], [-7.4, Y + 3.15, 3.3], 0.06, 4, 4);
  // 大渔旗（长条幡旗）
  const nobori = (x, z, col, stripe, text, h) => {
    pole.cyl(0.022, 0.028, h, 8, { p: [x, Y + h / 2, z], c: 0xd4dcde, spec: 0.8 });
    pole.cyl(0.14, 0.17, 0.12, 12, { p: [x, Y + 0.06, z], c: 0x6a7478 });
    const w = 0.46, fh = 1.35;
    pole.rod([x, Y + h - 0.03, z], [x + WIND[0] * w, Y + h - 0.03, z + WIND[1] * w], 0.012, { c: 0xd4dcde });
    const cloth = new Builder();
    const nx = 6, ny = 12;
    const sw = (lx, ly, lz, wx, wy, wz) => (Math.hypot(wx - x, wz - z) / w) * 0.55 + clamp((Y + h - wy) / fh, 0, 1) * 0.2;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const P = (a, c3) => [x + WIND[0] * w * a, Y + h - 0.05 - fh * c3, z + WIND[1] * w * a];
        const u0 = i / nx, u1 = (i + 1) / nx, v0 = j / ny, v1 = (j + 1) / ny;
        cloth.quad(P(u0, v1), P(u1, v1), P(u1, v0), P(u0, v0), { c: 0xffffff, uvs: [[u0, 1 - v1], [u1, 1 - v1], [u1, 1 - v0], [u0, 1 - v0]], sway: sw, phase: x + i * 0.6 + j * 0.2, line: 0.0 });
      }
    }
    scene.add(cloth.mesh(toonMaterial({ sway: 'wind', double: true, map: TX.noboriTexture(col, stripe, text) })));
  };
  nobori(-4.3, -0.0 + 16.7, '#2f6fa8', '#d9503c', '大漁', 2.5);
  nobori(-5.55, 3.45, '#d9503c', '#e8a526', '汐見', 2.3);
  nobori(9.3, 16.9, '#2f8a78', '#e8a526', '海幸', 2.2);
  scene.add(pole.mesh(toonMaterial({})));
  scene.add(fl.mesh(toonMaterial({ sway: 'wind', double: true })));
}

function windsock(scene) {
  const Y = QUAY_Y;
  const b = new Builder();
  const base = [-5.85, Y, -10.25];
  const H = 3.4;
  b.cyl(0.045, 0.07, H, 10, { p: [base[0], Y + H / 2, base[2]], c: 0xd4dcde, spec: 0.8 });
  for (let k = 0; k < 4; k++) b.cyl(0.058 - k * 0.003, 0.06 - k * 0.003, 0.25, 10, { p: [base[0], Y + 0.4 + k * 0.6, base[2]], c: 0xd9503c });
  b.cyl(0.15, 0.2, 0.14, 12, { p: [base[0], Y + 0.07, base[2]], c: 0x8e9692 });
  scene.add(b.mesh(toonMaterial({})));
  // 袋身分段，随风力改变下垂角度
  const root = new THREE.Group();
  root.position.set(base[0], Y + H - 0.05, base[2]);
  root.rotation.y = Math.atan2(-WIND[1], WIND[0]);
  scene.add(root);
  const segs = [];
  let parent = root;
  const n = 5;
  const len = 0.27;
  for (let i = 0; i < n; i++) {
    const sb = new Builder();
    const r0 = 0.19 - i * 0.024, r1 = 0.19 - (i + 1) * 0.024;
    const geo = new THREE.CylinderGeometry(r1, r0, len + 0.015, 18, 1, true);
    geo.rotateZ(-Math.PI / 2);
    sb.add(geo, { p: [len / 2, 0, 0], c: i % 2 ? 0xfbf8ec : 0xe0503c, spec: 0.2 });
    if (i === 0) sb.torus(r0, 0.012, { r: [0, Math.PI / 2, 0], c: 0x8a9498, ts: 22, rs: 5 });
    const g = new THREE.Group();
    g.position.x = i === 0 ? 0.08 : len;
    g.add(sb.mesh(toonMaterial({ double: true }), { dynamic: true }));
    parent.add(g);
    parent = g;
    segs.push(g);
  }
  return {
    update(t, env) {
      const gust = env.gustAt(base[0], base[2], t);
      const strength = clamp(0.36 + 0.1 * Math.sin(t * 0.7) + 0.06 * Math.sin(t * 1.9) + gust * 0.6, 0.1, 1);
      const droop = (1 - strength) * 0.42;
      root.rotation.y = Math.atan2(-WIND[1], WIND[0]) + Math.sin(t * 0.43) * 0.16 * (1 - gust) + Math.sin(t * 5) * 0.04 * gust;
      segs.forEach((s, i) => {
        s.rotation.z = -droop * (i === 0 ? 1.6 : 0.62) + Math.sin(t * (3.2 + gust * 5) - i * 0.9) * (0.035 + gust * 0.07);
        s.rotation.y = Math.sin(t * (2.1 + gust * 4) - i * 0.7) * (0.04 + gust * 0.05);
      });
    },
  };
}

// ───────── 街角小店、邮筒、自行车 ─────────
function corner(scene, reg) {
  const b = new Builder();
  const noren = new Builder();
  const Y = QUAY_Y;
  const r = rng(3301);
  // 小店（面向东）
  const x0 = -17.75, x1 = -15.7, z0 = 2.2, z1 = 5.9, H = 2.5;
  const cz = (z0 + z1) / 2;
  b.box(x1 - x0, H, z1 - z0, { p: [(x0 + x1) / 2, Y + H / 2, cz], c: 0x8a6448, bevel: 0.02 });
  for (let z = z0 + 0.14; z < z1; z += 0.18) b.box(0.025, H, 0.04, { p: [x1 + 0.008, Y + H / 2, z], c: 0x6e4c34, line: 0.35 });
  // 店门与橱窗
  b.box(0.04, 1.75, 1.5, { p: [x1 + 0.015, Y + 0.9, cz + 0.75], c: 0x55392b });
  for (const dz of [0.4, 1.1]) b.box(0.03, 1.2, 0.6, { p: [x1 + 0.04, Y + 1.05, cz + dz], c: 0xffe4ac, emit: 0.55, spec: 0.8 });
  for (let k = 0; k < 4; k++) b.box(0.04, 0.025, 1.4, { p: [x1 + 0.062, Y + 0.6 + k * 0.32, cz + 0.75], c: 0x6e4c34 });
  b.box(0.04, 0.9, 1.3, { p: [x1 + 0.015, Y + 1.25, cz - 0.9], c: 0x55392b });
  b.box(0.03, 0.78, 1.18, { p: [x1 + 0.04, Y + 1.25, cz - 0.9], c: 0xbfe4e8, spec: 1, emit: 0.25 });
  for (let i = 0; i < 9; i++) b.cyl(0.05, 0.05, 0.14, 10, { p: [x1 + 0.075, Y + 0.93 + Math.floor(i / 5) * 0.32, cz - 1.38 + (i % 5) * 0.24], c: r.pick([0xe0503c, 0xf2c22e, 0x4fa878, 0x3f8fc0, 0xe890a8]), emit: 0.15 });
  b.box(0.24, 0.06, 1.42, { p: [x1 + 0.12, Y + 0.76, cz - 0.9], c: 0xa9794e });
  // 瓦顶
  const rise = 0.7;
  for (const s of [1, -1]) {
    const half = (x1 - x0) / 2 + 0.35;
    b.group([(x0 + x1) / 2 + (s * half) / 2, Y + H + rise / 2, cz], [0, 0, -s * Math.atan2(rise, half)], () => {
      const slope = Math.hypot(half, rise);
      b.box(slope, 0.07, z1 - z0 + 0.5, { c: 0x3c5260 });
      for (let z = -(z1 - z0) / 2 - 0.2; z <= (z1 - z0) / 2 + 0.21; z += 0.19) b.cyl(0.05, 0.05, slope, 7, { p: [0, 0.045, z], r: [0, 0, Math.PI / 2], c: r() < 0.1 ? 0x6c8494 : 0x4a6272, spec: 0.55, wet: 0.45, line: 0.5 });
    });
    for (let k = 0; k < 16; k++) reg.beads.push([(x0 + x1) / 2 + s * ((x1 - x0) / 2 + 0.34), Y + H + 0.06, z0 - 0.15 + k * 0.26]);
  }
  b.cyl(0.1, 0.1, z1 - z0 + 0.55, 10, { p: [(x0 + x1) / 2, Y + H + rise + 0.07, cz], r: [Math.PI / 2, 0, 0], c: 0x2f4250 });
  for (const z of [z0 + 0.001, z1 - 0.001]) {
    const A = [x0, Y + H, z], C = [x1, Y + H, z], P = [(x0 + x1) / 2, Y + H + rise * 0.82, z];
    if (z > cz) b.tri(A, C, P, { c: 0x7a5640 });
    else b.tri(C, A, P, { c: 0x7a5640 });
  }
  // 雨棚
  b.box(0.75, 0.05, z1 - z0 - 0.3, { p: [x1 + 0.36, Y + 2.06, cz], r: [0, 0, -0.22], c: 0x3f8a94, spec: 0.4, wet: 0.4 });
  for (let k = 0; k < 8; k++) reg.drips.push({ p: [x1 + 0.73, Y + 1.95, z0 + 0.35 + k * 0.45], floor: Y, period: 1.6 + (k % 3) * 0.55, phase: k * 0.33 });
  // 暖帘（随风摆动）
  for (let i = 0; i < 4; i++) {
    const z = cz + 0.13 + i * 0.34;
    const geo = new THREE.PlaneGeometry(0.32, 0.55, 3, 6);
    noren.add(geo, { p: [x1 + 0.13, Y + 1.66, z], r: [0, Math.PI / 2, 0], c: i % 2 ? 0x2f5f8c : 0x376b9c, sway: (lx, ly) => clamp((0.275 - ly) / 0.55, 0, 1) * 0.7, phase: i * 0.6, line: 0.7 });
    noren.circle(0.055, 12, { p: [x1 + 0.135, Y + 1.66, z], r: [0, Math.PI / 2, 0], c: 0xf7f4e6, sway: 0.35, phase: i * 0.6, line: 0 });
  }
  b.rod([x1 + 0.13, Y + 1.95, cz], [x1 + 0.13, Y + 1.95, cz + 1.5], 0.016, { c: 0x6e4c34 });
  // 招牌
  const sg = new Builder();
  sg.plane(2.3, 0.4, { p: [x1 + 0.05, Y + 2.33, cz], r: [0, Math.PI / 2, 0], c: 0xffffff });
  scene.add(sg.mesh(toonMaterial({ map: TX.boardSign('汐見商店　氷・たばこ', { w: 920, h: 160, size: 78, bg: '#f3ead0', fg: '#6a3a28' }) })));
  // 红色圆邮筒
  b.group([-15.25, Y, 6.35], () => {
    b.cyl(0.17, 0.2, 0.12, 18, { p: [0, 0.06, 0], c: 0x3a3438 });
    b.cyl(0.2, 0.2, 0.82, 20, { p: [0, 0.53, 0], c: 0xd8423a, spec: 0.7, wet: 0.45 });
    b.cyl(0.24, 0.24, 0.07, 20, { p: [0, 0.97, 0], c: 0xc43830, spec: 0.7 });
    b.sphere(0.22, { p: [0, 1.0, 0], s: [1, 0.5, 1], c: 0xd8423a, spec: 0.8, t0: 0, tl: Math.PI / 2 });
    b.sphere(0.04, { p: [0, 1.13, 0], c: 0xc43830 });
    b.group([0, 0, 0], [0, Math.PI / 2, 0], () => {
      b.box(0.24, 0.03, 0.03, { p: [0, 0.76, 0.195], c: 0x2a2226 });
      b.box(0.3, 0.04, 0.07, { p: [0, 0.81, 0.2], c: 0xc43830 });
      b.box(0.17, 0.2, 0.012, { p: [0, 0.52, 0.202], c: 0xf7f0e0 });
    });
  });
  // 长条凳与雪糕柜
  b.group([-15.35, Y, 2.85], [0, Math.PI / 2, 0], () => {
    b.box(1.1, 0.07, 0.38, { p: [0, 0.42, 0], c: 0xc0503c, bevel: 0.015 });
    for (const s of [-0.45, 0.45]) b.box(0.07, 0.4, 0.32, { p: [s, 0.2, 0], c: 0x6e4c34 });
  });
  // 自行车（靠在电线杆旁）
  b.group([-6.45, Y, 16.9], [0, 0.35, 0], () => {
    b.group([0, 0, 0], [-0.1, 0, 0], () => {
      const wheel = (x) => {
        b.torus(0.33, 0.03, { p: [x, 0.36, 0], c: 0x262a2e, ts: 34, rs: 6 });
        b.torus(0.29, 0.012, { p: [x, 0.36, 0], c: 0xd4dcde, ts: 34, rs: 4, spec: 0.9 });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI;
          b.rod([x + Math.cos(a) * 0.29, 0.36 + Math.sin(a) * 0.29, 0], [x - Math.cos(a) * 0.29, 0.36 - Math.sin(a) * 0.29, 0], 0.003, { c: 0xc4ced0, seg: 3, line: 0 });
        }
        b.torus(0.37, 0.018, { p: [x, 0.36, 0], c: 0x3f9e9c, arc: Math.PI * 0.6, r: [0, 0, 0.6], ts: 18, rs: 5 });
      };
      wheel(-0.55);
      wheel(0.55);
      const F = 0x3f9e9c;
      const bar = (a, c2, rr = 0.022) => b.rod(a, c2, rr, { c: F, spec: 0.8 });
      bar([-0.55, 0.36, 0], [-0.08, 0.32, 0]);
      bar([-0.55, 0.36, 0], [-0.25, 0.72, 0], 0.018);
      bar([-0.08, 0.32, 0], [-0.27, 0.8, 0]);
      bar([-0.08, 0.32, 0], [0.4, 0.72, 0]);
      bar([-0.22, 0.66, 0], [0.38, 0.79, 0], 0.018);
      bar([0.55, 0.36, 0], [0.37, 0.95, 0]);
      b.box(0.22, 0.055, 0.11, { p: [-0.29, 0.84, 0], c: 0x8a5230, bevel: 0.025, spec: 0.6 });
      b.tube([[0.37, 0.95, 0], [0.36, 1.03, 0], [0.3, 1.05, 0.2], [0.18, 1.04, 0.23]], 0.015, { c: 0xd4dcde, spec: 0.9 });
      b.tube([[0.36, 1.03, 0], [0.3, 1.05, -0.2], [0.18, 1.04, -0.23]], 0.015, { c: 0xd4dcde, spec: 0.9 });
      b.cyl(0.085, 0.085, 0.015, 18, { p: [-0.08, 0.32, 0.04], r: [Math.PI / 2, 0, 0], c: 0xc4ced0, spec: 0.9 });
      b.rod([-0.08, 0.32, 0.06], [0.0, 0.2, 0.07], 0.012, { c: 0x44525a });
      b.box(0.09, 0.025, 0.05, { p: [0.0, 0.2, 0.1], c: 0x262a2e });
      // 车筐
      for (const yy of [0.82, 0.96]) b.torus(0.15, 0.01, { p: [0.62, yy, 0], r: [Math.PI / 2, 0, 0], c: 0x8a9498, ts: 4, rs: 4 });
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        b.rod([0.62 + Math.cos(a) * 0.13, 0.82, Math.sin(a) * 0.13], [0.62 + Math.cos(a) * 0.15, 0.96, Math.sin(a) * 0.15], 0.005, { c: 0x8a9498, seg: 3 });
      }
    });
  });
  // 盆栽一排
  for (let i = 0; i < 11; i++) {
    const x = -17.55 + r.range(-0.08, 0.08), z = 6.9 + i * 0.52 + r.range(-0.1, 0.1);
    if (z > 12.6 && z < 14.4) continue;
    const s = r.range(0.8, 1.25);
    b.cyl(0.14 * s, 0.1 * s, 0.22 * s, 12, { p: [x, Y + 0.11 * s, z], c: r.pick([0xb8694a, 0x6a90a8, 0xc9c4b4]), spec: 0.3 });
    for (let k = 0; k < 7; k++) b.ico(0.085 * s, 1, { p: [x + r.range(-0.11, 0.11) * s, Y + (0.26 + r.range(0, 0.2)) * s, z + r.range(-0.11, 0.11) * s], c: r.pick([0x5a9a58, 0x7cb466, 0x3f7f52]), line: 0.45 });
    if (r() < 0.6) for (let k = 0; k < 5; k++) b.sphere(0.03, { p: [x + r.range(-0.12, 0.12), Y + 0.45 * s + r.range(0, 0.08), z + r.range(-0.12, 0.12)], c: r.pick([0xf090a8, 0xfbf8ec, 0xf2c22e, 0x9fb4f0]), ws: 6, hs: 4, line: 0.3 });
  }
  // 堤岸西缘矮墙
  for (let z = 6.4; z < 17.9; z += 1.16) b.box(0.22, 0.55, 1.12, { p: [-17.86, Y + 0.27, z + 0.3], c: r.pick([0xc4c9c2, 0xb9bfb9]), bevel: 0.04 });
  scene.add(b.mesh(toonMaterial({})));
  scene.add(noren.mesh(toonMaterial({ sway: 'wind', double: true })));
}

export function buildProps(scene, reg) {
  instrumentCases(scene, reg);
  umbrella(scene, reg);
  cargo(scene, reg);
  netRack(scene, reg);
  winchAndDavit(scene, reg);
  dipNet(scene, reg);
  vending(scene, reg);
  slipwayAndSkiff(scene, reg);
  signs(scene, reg);
  corner(scene, reg);
  const sock = windsock(scene);
  return {
    update(t, env) {
      sock.update(t, env);
    },
  };
}
