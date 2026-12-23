// 渔协仓库（半拉起的卷帘门）与候船室（落地玻璃），室内陈设
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { glassMaterial } from '../core/glass.js';
import * as TX from '../core/textures.js';
import { rng, rgb, mixRgb, vnoise, TAU } from '../core/util.js';
import { QUAY_Y, BUILDINGS } from '../config.js';

// 带开口的墙：沿 u 方向，开口 {u0,u1,v0,v1}
function wallWithOpenings(b, o) {
  const { u0, u1, h, openings, place, size, color } = o;
  const ops = [...openings].sort((a, c) => a.u0 - c.u0);
  const cuts = new Set([u0, u1]);
  ops.forEach((p) => { cuts.add(p.u0); cuts.add(p.u1); });
  const xs = [...cuts].sort((a, c) => a - c);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], c = xs[i + 1];
    if (c - a < 1e-3) continue;
    const inside = ops.filter((p) => p.u0 < c - 1e-3 && p.u1 > a + 1e-3).sort((p, q) => p.v0 - q.v0);
    let v = 0;
    for (const p of inside) {
      if (p.v0 > v + 1e-3) b.box(...size(c - a, p.v0 - v), { p: place((a + c) / 2, (v + p.v0) / 2), c: color });
      v = Math.max(v, p.v1);
    }
    if (h > v + 1e-3) b.box(...size(c - a, h - v), { p: place((a + c) / 2, (v + h) / 2), c: color });
  }
}

function frameOpening(b, glass, o) {
  const { u0, u1, v0, v1, place, size, ry, color, cols = 2, rows = 1, pane = true } = o;
  const bar = (a, c, w, h, t = 0.06) => b.box(...size(w, h, t), { p: place(a, c), c: color, line: 0.8 });
  bar((u0 + u1) / 2, v0, u1 - u0 + 0.08, 0.07, 0.26);
  bar((u0 + u1) / 2, v1, u1 - u0 + 0.08, 0.07, 0.24);
  bar(u0, (v0 + v1) / 2, 0.07, v1 - v0, 0.24);
  bar(u1, (v0 + v1) / 2, 0.07, v1 - v0, 0.24);
  for (let i = 1; i < cols; i++) bar(u0 + ((u1 - u0) * i) / cols, (v0 + v1) / 2, 0.045, v1 - v0, 0.07);
  for (let j = 1; j < rows; j++) bar((u0 + u1) / 2, v0 + ((v1 - v0) * j) / rows, u1 - u0, 0.045, 0.07);
  if (pane) glass.plane(u1 - u0, v1 - v0, { p: place((u0 + u1) / 2, (v0 + v1) / 2), r: [0, ry, 0] });
}

function fishBox(b, x, y, z, ry, o = {}) {
  const { open = false, color = 0xf4f5ee, r, emit = 0.1 } = o;
  b.group([x, y, z], [0, ry, 0], () => {
    const w = 0.66, h = 0.26, d = 0.44;
    b.box(w, h, d, { p: [0, h / 2, 0], c: color, bevel: 0.025, seg: 1, spec: 0.45, wet: 0.35, emit });
    b.box(w + 0.015, 0.035, d + 0.015, { p: [0, h - 0.035, 0], c: mixRgb(rgb(color), [0.55, 0.65, 0.68], 0.25), line: 0.3, emit });
    b.box(0.2, 0.05, d + 0.02, { p: [0, h * 0.62, 0], c: 0x9fb0b2, line: 0.3, emit });
    b.box(0.16, 0.08, 0.006, { p: [-w * 0.24, h * 0.35, d / 2 + 0.004], c: o.label ?? 0x3f82ac, line: 0.0, emit });
    if (open) {
      b.box(w - 0.07, 0.02, d - 0.07, { p: [0, h + 0.001, 0], c: 0x8fa8ae, line: 0.3 });
      for (let i = 0; i < 40; i++) b.box(0.05 + r() * 0.04, 0.04, 0.05 + r() * 0.04, { p: [r.range(-w * 0.4, w * 0.4), h + 0.015 + r() * 0.015, r.range(-d * 0.38, d * 0.38)], r: [r(), r(), r()], c: r.pick([0xf2fdff, 0xd2eef2, 0xffffff]), spec: 0.9, emit: 0.25, line: 0.25 });
      for (let i = 0; i < 4; i++) {
        const fx = -w * 0.28 + i * 0.19;
        b.group([fx, h + 0.055, r.range(-0.04, 0.04)], [0, Math.PI / 2 + r.range(-0.2, 0.2), 0], () => {
          b.sphere(0.12, { s: [1.35, 0.34, 0.5], c: 0x6f97ad, spec: 0.9, ws: 10, hs: 8, emit });
          b.sphere(0.1, { p: [0, -0.008, 0], s: [1.35, 0.3, 0.46], c: 0xd9e6e8, spec: 0.9, ws: 10, hs: 8, emit });
          b.cone(0.05, 0.08, 4, { p: [-0.18, 0, 0], r: [0, 0, -Math.PI / 2], s: [0.3, 1, 1], c: 0x5a7d92, emit });
          b.sphere(0.012, { p: [0.11, 0.028, 0.03], c: 0x1c262c, ws: 6, hs: 4 });
        });
      }
    }
  });
}

function crate(b, x, y, z, ry, color, emit = 0.08) {
  b.group([x, y, z], [0, ry, 0], () => {
    const w = 0.62, h = 0.3, d = 0.42;
    const dark = mixRgb(rgb(color), [0, 0.05, 0.12], 0.3);
    b.box(w - 0.05, 0.025, d - 0.05, { p: [0, 0.02, 0], c: dark, emit });
    for (const yy of [0.03, h * 0.5, h - 0.025]) {
      for (const s of [-1, 1]) {
        b.box(w, 0.045, 0.028, { p: [0, yy, s * d / 2], c: color, spec: 0.55, wet: 0.3, emit });
        b.box(0.028, 0.045, d, { p: [s * w / 2, yy, 0], c: color, spec: 0.55, wet: 0.3, emit });
      }
    }
    for (let i = 0; i <= 5; i++) {
      for (const s of [-1, 1]) b.box(0.028, h, 0.022, { p: [-w / 2 + (i * w) / 5, h / 2, s * d / 2], c: color, spec: 0.5, emit });
    }
    for (let i = 1; i < 3; i++) for (const s of [-1, 1]) b.box(0.022, h, 0.028, { p: [s * w / 2, h / 2, -d / 2 + (i * d) / 3], c: color, emit });
    b.box(w + 0.02, 0.035, 0.05, { p: [0, h, d / 2], c: color, emit });
    b.box(w + 0.02, 0.035, 0.05, { p: [0, h, -d / 2], c: color, emit });
  });
}

export { fishBox, crate };

// ───────────────────────── 渔协仓库 ─────────────────────────
function warehouse(scene, reg) {
  const B = BUILDINGS.warehouse;
  const { x0, x1, z0, z1, h, peak } = B;
  const y0 = QUAY_Y;
  const T = 0.18;
  const b = new Builder();
  const glass = new Builder();
  const ceil = new Builder();
  const r = rng(1601);
  const WALL = 0xe9e3cf;
  const WOODTRIM = 0x55707a;

  // 地面（湿漉漉的水磨地）
  b.box(x1 - x0, 0.05, z1 - z0, { p: [(x0 + x1) / 2, y0 + 0.012, (z0 + z1) / 2], c: 0x9fb0ae, spec: 0.8, wet: 1.0, line: 0.3, emit: 0.06 });
  b.box(0.5, 0.012, z1 - z0 - 0.6, { p: [x0 + 2.6, y0 + 0.04, (z0 + z1) / 2], c: 0x72827f, spec: 0.6, wet: 0.8, line: 0.4 });
  for (let z = z0 + 0.5; z < z1 - 0.4; z += 0.14) b.box(0.42, 0.006, 0.05, { p: [x0 + 2.6, y0 + 0.048, z], c: 0x3c4a4a, line: 0 });
  // 水渍
  const splash = new THREE.CircleGeometry(1, 24);
  splash.rotateX(-Math.PI / 2);
  for (const [x, z, sx, sz] of [[x1 - 1.2, -2.4, 0.85, 0.5], [x1 - 2.6, -0.6, 0.55, 0.4], [x1 - 1.6, -4.4, 0.5, 0.65], [x1 - 3.6, -3.0, 0.7, 0.45], [x1 - 0.4, -1.1, 0.45, 0.35]]) {
    const geo = splash.clone();
    const p = geo.getAttribute('position');
    for (let i = 1; i < p.count; i++) {
      const k = 0.72 + 0.45 * vnoise(i * 0.7, x * 3);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    b.add(geo, { p: [x, y0 + 0.042, z], s: [sx, 1, sz], c: 0x8ea8ac, spec: 1, wet: 1.6, line: 0.25, emit: 0.04 });
  }

  // 正面（东墙）
  const eastPlace = (u, v) => [x1 - T / 2, y0 + v, u];
  const eastSize = (du, dv, t = T) => [t, dv, du];
  const door = { u0: -5.6, u1: -0.5, v0: 0, v1: 3.05 };
  const hw = [[-5.4, -4.2], [-3.65, -2.45], [-1.9, -0.7]].map(([a, c]) => ({ u0: a, u1: c, v0: 3.33, v1: 3.92 }));
  const sideWin = { u0: 0.05, u1: 0.95, v0: 1.0, v1: 2.2 };
  wallWithOpenings(b, { u0: z0, u1: z1, h, openings: [door, ...hw, sideWin], place: eastPlace, size: eastSize, color: WALL });
  hw.forEach((w) => {
    frameOpening(b, glass, { ...w, place: eastPlace, size: eastSize, ry: Math.PI / 2, color: WOODTRIM, cols: 2 });
    reg.shafts.push({
      kind: 'indoor',
      pts: [[x1 - T, y0 + w.v0, w.u0 + 0.06], [x1 - T, y0 + w.v0, w.u1 - 0.06], [x1 - T, y0 + w.v1, w.u1 - 0.06], [x1 - T, y0 + w.v1, w.u0 + 0.06]],
      floor: y0 + 0.05, maxLen: 5.4, strength: 1.0, min: [x0 + T, z0 + T],
    });
  });
  frameOpening(b, glass, { ...sideWin, place: eastPlace, size: eastSize, ry: Math.PI / 2, color: WOODTRIM, cols: 2, rows: 2 });
  // 卷帘门：导轨、卷轴箱、半拉起的帘片
  for (const z of [door.u0, door.u1]) b.box(0.1, door.v1 + 0.02, 0.09, { p: [x1 + 0.015, y0 + door.v1 / 2, z], c: 0x7f8d90, spec: 0.7 });
  b.box(0.34, 0.3, door.u1 - door.u0 + 0.26, { p: [x1 + 0.04, y0 + door.v1 + 0.13, (door.u0 + door.u1) / 2], c: 0x8a9c9e, bevel: 0.05, spec: 0.7, wet: 0.4 });
  const bottom = 2.12;
  for (let y = door.v1 - 0.04; y > bottom + 0.05; y -= 0.092) {
    const rust = r() < 0.2;
    b.cyl(0.052, 0.052, door.u1 - door.u0 - 0.04, 8, { p: [x1 - 0.015, y0 + y, (door.u0 + door.u1) / 2], r: [Math.PI / 2, 0, 0], s: [0.6, 1, 1], c: rust ? 0xa9b0ac : 0xc3ced0, spec: 0.75, wet: 0.35, line: 0.6 });
  }
  b.box(0.09, 0.1, door.u1 - door.u0 - 0.04, { p: [x1 - 0.005, y0 + bottom, (door.u0 + door.u1) / 2], c: 0x6d7d82, spec: 0.8, bevel: 0.015 });
  for (const z of [-4.3, -1.8]) b.torus(0.05, 0.012, { p: [x1 + 0.045, y0 + bottom - 0.05, z], r: [0, Math.PI / 2, 0], c: 0x3a464c, ts: 12, rs: 5 });
  // 锈迹：沿帘片接缝横向蔓延，个别处向下淌
  for (let i = 0; i < 16; i++) {
    const rz = r.range(door.u0 + 0.3, door.u1 - 0.3);
    const ry0 = y0 + door.v1 - 0.04 - 0.092 * r.int(1, 9) + 0.046;
    const col = r.pick([0xb99a80, 0xaa8a72, 0xc7ab92, 0x9d7a64]);
    const wide = r.range(0.07, 0.34);
    for (let k = 0; k < 4; k++) b.sphere(0.014, { p: [x1 + 0.017, ry0 + r.range(-0.008, 0.008), rz + r.range(-wide, wide) * 0.5], s: [0.2, r.range(0.35, 0.8), r.range(1.2, wide * 18)], c: col, ws: 8, hs: 5, line: 0 });
    if (r() < 0.4) {
      const dz = rz + r.range(-wide, wide) * 0.3;
      b.rod([x1 + 0.018, ry0, dz], [x1 + 0.018, ry0 - r.range(0.07, 0.3), dz + r.range(-0.006, 0.006)], 0.005, { c: col, r2: 0.001, seg: 4, line: 0 });
    }
  }
  // 底梁两端的锈蚀
  for (const [z, len] of [[door.u0 + 0.35, 0.5], [door.u1 - 0.55, 0.8], [-3.0, 0.3]]) b.box(0.006, 0.045, len, { p: [x1 + 0.043, y0 + bottom - 0.022, z], c: 0x9d7a64, line: 0 });
  // 招牌
  const sign = new Builder();
  sign.plane(4.6, 0.56, { p: [x1 + 0.135, y0 + h + 0.03, -3.05], r: [0, Math.PI / 2, 0], c: 0xffffff });
  scene.add(sign.mesh(toonMaterial({ map: TX.boardSign('汐見漁業協同組合', { w: 1024, h: 128, size: 82 }) })));
  b.box(0.08, 0.66, 4.74, { p: [x1 + 0.08, y0 + h + 0.03, -3.05], c: 0x2d5560 });

  // 南墙（朝向观众：两扇大窗 + 高窗）
  const southPlace = (u, v) => [u, y0 + v, z1 - T / 2];
  const southSize = (du, dv, t = T) => [du, dv, t];
  const sWins = [{ u0: -15.7, u1: -13.75, v0: 0.85, v1: 2.45 }, { u0: -13.0, u1: -11.0, v0: 0.85, v1: 2.45 }];
  const sHigh = [{ u0: -15.3, u1: -14.1, v0: 3.05, v1: 3.7 }, { u0: -12.6, u1: -11.4, v0: 3.05, v1: 3.7 }];
  wallWithOpenings(b, { u0: x0, u1: x1 - T, h, openings: [...sWins, ...sHigh], place: southPlace, size: southSize, color: WALL });
  sWins.forEach((w) => frameOpening(b, glass, { ...w, place: southPlace, size: southSize, ry: 0, color: WOODTRIM, cols: 2, rows: 2 }));
  sHigh.forEach((w) => {
    frameOpening(b, glass, { ...w, place: southPlace, size: southSize, ry: 0, color: WOODTRIM, cols: 2 });
    reg.shafts.push({
      kind: 'indoor',
      pts: [[w.u0 + 0.06, y0 + w.v0, z1 - T], [w.u1 - 0.06, y0 + w.v0, z1 - T], [w.u1 - 0.06, y0 + w.v1, z1 - T], [w.u0 + 0.06, y0 + w.v1, z1 - T]],
      floor: y0 + 0.05, maxLen: 5, strength: 0.8, min: [x0 + T, z0 + T],
    });
  });
  // 西墙、北墙
  b.box(T, h, z1 - z0, { p: [x0 + T / 2, y0 + h / 2, (z0 + z1) / 2], c: WALL });
  b.box(x1 - x0, h, T, { p: [(x0 + x1) / 2, y0 + h / 2, z0 + T / 2], c: WALL });
  // 墙脚与竖向板条
  for (let z = z0 + 0.2; z < z1; z += 0.42) {
    if (z > door.u0 - 0.1 && z < door.u1 + 0.1) continue;
    if (z > sideWin.u0 - 0.1 && z < sideWin.u1 + 0.1) continue;
    b.box(0.03, h, 0.05, { p: [x1 + 0.012, y0 + h / 2, z], c: 0xd8d0b8, line: 0.35 });
  }
  const gapS = (x) => [...sWins].some((w) => x > w.u0 - 0.12 && x < w.u1 + 0.12);
  for (let x = x0 + 0.25; x < x1 - 0.2; x += 0.42) {
    if (!gapS(x)) b.box(0.05, 2.9, 0.03, { p: [x, y0 + 1.45, z1 + 0.012], c: 0xd8d0b8, line: 0.35 });
  }
  b.box(T + 0.1, 0.34, z1 - z0 + 0.1, { p: [x0 + T / 2, y0 + 0.17, (z0 + z1) / 2], c: 0x88979a });
  b.box(x1 - x0 + 0.08, 0.34, 0.08, { p: [(x0 + x1) / 2, y0 + 0.17, z1 + 0.03], c: 0x88979a });
  b.box(0.08, 0.34, z1 - door.u1, { p: [x1 + 0.03, y0 + 0.17, (z1 + door.u1) / 2], c: 0x88979a });
  // 屋顶：波纹铁皮
  const cx = (x0 + x1) / 2, half = (x1 - x0) / 2 + 0.45, rise = peak - h;
  const ang = Math.atan2(rise, half);
  const slope = Math.hypot(half, rise);
  const zlen = z1 - z0 + 0.8;
  for (const s of [1, -1]) {
    b.group([cx + (s * half) / 2, y0 + h + rise / 2, (z0 + z1) / 2], [0, 0, -s * ang], () => {
      b.box(slope, 0.07, zlen, { c: 0x5d8a92, spec: 0.4 });
      const n = Math.floor(zlen / 0.17);
      for (let i = 0; i <= n; i++) {
        const z = -zlen / 2 + 0.04 + (i * (zlen - 0.08)) / n;
        const k = r();
        b.cyl(0.042, 0.042, slope - 0.01, 7, { p: [0, 0.035, z], r: [0, 0, Math.PI / 2], c: k < 0.3 ? 0x72a2a8 : 0x65949c, spec: 0.6, wet: 0.45, line: 0.45 });
        // 锈迹多从檐口往上爬：长短不一的斑驳小段
        if (k > 0.78) {
          let x = (s * slope) / 2 - s * r.range(0.05, 0.3);
          for (let m = r.int(2, 5); m > 0; m--) {
            const len = r.range(0.05, 0.24);
            b.sphere(0.047, { p: [x, 0.037, z + r.range(-0.012, 0.012)], s: [len / 0.09, 1, r.range(0.8, 1.15)], c: r.pick([0x8f8a78, 0xa08a70, 0x9a7a62, 0x7c8c84]), ws: 10, hs: 6, line: 0 });
            x -= s * (len + r.range(0.03, 0.5));
            if (Math.abs(x) > slope / 2 - 0.1) break;
          }
        }
      }
      // 铁皮上的锈斑
      for (let i = 0; i < 12; i++) {
        const x = s * slope * r.range(0.12, 0.45), z = r.range(-zlen * 0.45, zlen * 0.45);
        for (let m = 0; m < 4; m++) b.sphere(r.range(0.04, 0.1), { p: [x + r.range(-0.14, 0.14), 0.012, z + r.range(-0.1, 0.1)], s: [r.range(0.9, 1.9), 0.1, 1], c: r.pick([0x8c8272, 0x977a62, 0x7f9088]), ws: 10, hs: 5, line: 0 });
      }
      b.box(0.1, 0.12, zlen + 0.02, { p: [(s * slope) / 2, 0.0, 0], c: 0x3f646c });
    });
    for (let k = 0; k < 26; k++) reg.beads.push([cx + s * half * 0.985, y0 + h + 0.085, z0 - 0.35 + (zlen * k) / 26]);
  }
  b.cyl(0.11, 0.11, zlen + 0.05, 10, { p: [cx, y0 + peak + 0.07, (z0 + z1) / 2], r: [Math.PI / 2, 0, 0], c: 0x3f646c, spec: 0.6 });
  // 通风器
  for (const z of [-5.2, -1.0]) {
    b.cyl(0.2, 0.24, 0.3, 14, { p: [cx, y0 + peak + 0.2, z], c: 0xb9c6c8, spec: 0.7 });
    b.cyl(0.34, 0.26, 0.14, 16, { p: [cx, y0 + peak + 0.42, z], c: 0x8fa4a8, spec: 0.7, wet: 0.4 });
  }
  // 山墙三角
  for (const [z, s] of [[z1 - T / 2, 1], [z0 + T / 2, -1]]) {
    const yb = y0 + h, k = ((x1 - x0) / 2) / half;
    const A = [x0, yb, z + s * T / 2], C = [x1, yb, z + s * T / 2], P = [cx, yb + rise, z + s * T / 2];
    const inner = [rise * (1 - k)];
    const P1 = [x0, yb + inner[0], z + s * T / 2], P2 = [x1, yb + inner[0], z + s * T / 2];
    if (s > 0) { b.tri(A, C, P, { c: WALL }); b.tri(A, P, P1, { c: WALL }); b.tri(C, P2, P, { c: WALL }); }
    else { b.tri(C, A, P, { c: WALL }); b.tri(P, A, P1, { c: WALL }); b.tri(P2, C, P, { c: WALL }); }
    b.cyl(0.2, 0.2, 0.05, 18, { p: [cx, yb + 0.55, z + s * (T / 2 + 0.01)], r: [Math.PI / 2, 0, 0], c: 0x55707a });
    for (let i = -2; i <= 2; i++) b.box(0.34, 0.025, 0.02, { p: [cx, yb + 0.55 + i * 0.07, z + s * (T / 2 + 0.045)], c: 0x9fb4b8, line: 0.3 });
  }
  // 屋檐雨水滴落
  for (let k = 0; k < 6; k++) reg.drips.push({ p: [x1 + 0.46, y0 + h - 0.04, -6.4 + k * 1.45], floor: y0, period: 1.9 + (k % 3) * 0.6, phase: k * 0.43 });
  // 落水管
  b.cyl(0.055, 0.055, h, 10, { p: [x1 + 0.08, y0 + h / 2, z1 - 0.12], c: 0x8fa4a8, spec: 0.6 });

  // 顶棚与梁
  ceil.quad([x0 + T, y0 + h - 0.06, z0 + T], [x1 - T, y0 + h - 0.06, z0 + T], [x1 - T, y0 + h - 0.06, z1 - T], [x0 + T, y0 + h - 0.06, z1 - T], { c: 0x9fb0aa, line: 0 });
  for (let z = z0 + 1.1; z < z1 - 0.5; z += 1.75) ceil.box(x1 - x0 - 0.3, 0.14, 0.14, { p: [cx, y0 + h - 0.14, z], c: 0x8a6a4c });
  // 吊灯管
  for (const [x, z] of [[x0 + 2.2, -2.6], [x0 + 4.4, -5.2]]) {
    b.rod([x, y0 + h - 0.06, z - 0.45], [x, y0 + 3.25, z - 0.45], 0.008, { c: 0x44525a });
    b.rod([x, y0 + h - 0.06, z + 0.45], [x, y0 + 3.25, z + 0.45], 0.008, { c: 0x44525a });
    b.box(0.16, 0.06, 1.2, { p: [x, y0 + 3.24, z], c: 0x8a9aa0, bevel: 0.015 });
    b.cyl(0.026, 0.026, 1.12, 8, { p: [x, y0 + 3.19, z], r: [Math.PI / 2, 0, 0], c: 0xfffce6, emit: 1.0, line: 0.2 });
  }

  // —— 室内陈设 ——
  const E = 0.12;
  // 成垛鱼箱（北侧与里侧）
  const stack = (x, z, n, ry, openTop, kind = 'white') => {
    for (let i = 0; i < n; i++) {
      const jx = r.range(-0.035, 0.035), jz = r.range(-0.03, 0.03), ja = ry + r.range(-0.07, 0.07);
      if (kind === 'white') fishBox(b, x + jx, y0 + 0.05 + i * 0.262, z + jz, ja, { open: openTop && i === n - 1, r, emit: E });
      else crate(b, x + jx, y0 + 0.05 + i * 0.31, z + jz, ja, 0x3f86c6, E);
    }
  };
  stack(x0 + 1.0, z0 + 0.6, 6, 0, false);
  stack(x0 + 1.75, z0 + 0.62, 5, 0, false);
  stack(x0 + 2.55, z0 + 0.6, 4, 0, true);
  stack(x0 + 3.35, z0 + 0.62, 5, 0, false, 'blue');
  stack(x0 + 4.05, z0 + 0.65, 3, 0, false, 'blue');
  stack(x0 + 0.75, z0 + 1.45, 4, Math.PI / 2, false);
  stack(x1 - 1.3, z0 + 0.9, 3, 0.2, true);
  stack(x1 - 2.1, z0 + 0.95, 2, -0.1, true);
  stack(x1 - 1.35, -0.9, 2, 1.4, true);
  stack(x1 - 2.2, -0.75, 1, 1.75, true);
  // 台车
  b.group([x1 - 2.4, y0 + 0.05, -4.2], [0, 0.5, 0], () => {
    b.box(0.9, 0.06, 0.58, { p: [0, 0.16, 0], c: 0x5a7a86, emit: E, spec: 0.5 });
    for (const sx of [-0.35, 0.35]) for (const sz of [-0.22, 0.22]) b.cyl(0.08, 0.08, 0.05, 12, { p: [sx, 0.08, sz], r: [Math.PI / 2, 0, 0], c: 0x2a3034 });
    for (const sz of [-0.26, 0.26]) b.rod([-0.45, 0.16, sz], [-0.55, 0.9, sz], 0.022, { c: 0x8a9aa0, spec: 0.7 });
    b.rod([-0.55, 0.9, -0.26], [-0.55, 0.9, 0.26], 0.022, { c: 0x8a9aa0, spec: 0.7 });
    fishBox(b, 0.05, 0.2, 0, 0, { open: true, r, emit: E });
  });
  // 冰柜
  b.group([x0 + 0.62, y0 + 0.04, -0.55], [0, Math.PI / 2, 0], () => {
    b.box(1.75, 0.86, 0.8, { p: [0, 0.5, 0], c: 0xf2f7f6, bevel: 0.07, spec: 0.8, emit: E });
    b.box(1.8, 0.1, 0.84, { p: [0, 0.97, 0], c: 0xc8d8da, bevel: 0.035, spec: 0.8, emit: E });
    for (const s of [-0.43, 0.43]) {
      b.box(0.8, 0.02, 0.66, { p: [s, 1.03, 0], c: 0x9fd8e4, spec: 1, emit: 0.4 });
      b.box(0.04, 0.035, 0.3, { p: [s + (s > 0 ? -0.3 : 0.3), 1.055, 0], c: 0x55707a });
    }
    for (let i = 0; i < 7; i++) b.box(0.35, 0.018, 0.01, { p: [0.55, 0.16 + i * 0.04, 0.405], c: 0x8aa0a6, line: 0 });
    b.box(0.34, 0.16, 0.012, { p: [-0.45, 0.62, 0.405], c: 0x3f88c4, emit: 0.3 });
    b.sphere(0.02, { p: [-0.72, 0.8, 0.41], c: 0x7cf0a0, emit: 1.2 });
    b.box(0.5, 0.06, 0.03, { p: [-0.45, 0.63, 0.415], c: 0xffffff, line: 0, emit: 0.3 });
    for (const s of [-0.8, 0.8]) b.box(0.1, 0.08, 0.7, { p: [s, 0.04, 0], c: 0x44525a });
  });
  // 磅秤
  b.group([x1 - 2.05, y0 + 0.045, -2.05], [0, Math.PI / 2 - 0.25, 0], () => {
    b.box(0.82, 0.13, 0.66, { p: [0, 0.07, 0], c: 0x3d6e7a, bevel: 0.025, spec: 0.6, emit: E });
    b.box(0.72, 0.025, 0.56, { p: [0, 0.147, 0], c: 0xb9c6c8, spec: 0.9, emit: E });
    for (let i = -3; i <= 3; i++) b.box(0.018, 0.008, 0.52, { p: [i * 0.09, 0.163, 0], c: 0x8a9a9e, line: 0 });
    b.rod([0, 0.13, -0.38], [0, 0.86, -0.38], 0.038, { c: 0x3d6e7a, spec: 0.6 });
    b.cyl(0.23, 0.23, 0.12, 30, { p: [0, 1.02, -0.38], r: [Math.PI / 2, 0, 0], c: 0x3d6e7a, spec: 0.7, emit: E });
    b.circle(0.195, 30, { p: [0, 1.02, -0.315], c: 0xfbf8ea, emit: 0.35 });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      b.box(0.008, i % 6 ? 0.025 : 0.045, 0.003, { p: [Math.sin(a) * 0.162, 1.02 + Math.cos(a) * 0.162, -0.312], r: [0, 0, -a], c: 0x2c3840, line: 0 });
    }
    b.box(0.012, 0.155, 0.004, { p: [0.046, 1.071, -0.308], r: [0, 0, -0.75], c: 0xd2503c, line: 0 });
    b.sphere(0.022, { p: [0, 1.02, -0.305], c: 0x2c3840 });
    // 秤上的一箱鱼
    fishBox(b, 0.02, 0.16, 0.03, 0.1, { open: true, r, emit: E });
  });
  // 冰铲与冰块
  for (let i = 0; i < 130; i++) {
    const cluster = r.pick([[x1 - 1.3, -1.6], [x1 - 1.8, -3.7], [x0 + 1.6, -0.5], [x1 - 0.7, -3.0]]);
    const s = r.range(0.035, 0.085);
    b.box(s, s * 0.7, s, { p: [cluster[0] + r.range(-0.55, 0.55) * r(), y0 + 0.042 + s * 0.3, cluster[1] + r.range(-0.6, 0.6) * r()], r: [r() * 0.5, r() * 3, r() * 0.5], c: r.pick([0xf4feff, 0xd6f2f6, 0xc2e8f0]), spec: 1, wet: 0.8, emit: 0.3, line: 0.45 });
  }
  b.group([x0 + 1.7, y0 + 0.05, -0.1], [0, 0.8, 0], () => {
    b.box(0.3, 0.02, 0.36, { p: [0, 0.02, 0], c: 0xb9c6c8, spec: 0.9 });
    b.rod([0, 0.03, -0.18], [0, 0.55, -0.62], 0.02, { c: 0xa9794e });
  });
  // 墙上的雨靴（挂在里墙木架上）
  const boot = (z, color, sole, yy) => {
    b.group([x0 + T + 0.13, y0 + yy, z], () => {
      b.cyl(0.085, 0.072, 0.46, 14, { p: [0, 0.02, 0], c: color, spec: 0.85, emit: E });
      b.torus(0.085, 0.014, { p: [0, 0.25, 0], r: [Math.PI / 2, 0, 0], c: sole, ts: 16, rs: 5, emit: E });
      b.sphere(0.075, { p: [0.07, -0.22, 0], s: [1.55, 0.8, 1], c: color, spec: 0.85, emit: E });
      b.box(0.24, 0.03, 0.14, { p: [0.05, -0.278, 0], c: sole, bevel: 0.012 });
    });
  };
  b.box(0.05, 0.09, 1.9, { p: [x0 + T + 0.03, y0 + 2.04, -1.55], c: 0x8a6448, emit: E });
  [[-2.3, 0xf6f6ee, 0x6d8c96], [-2.08, 0xf6f6ee, 0x6d8c96], [-1.62, 0x2f3c48, 0x1c242a], [-1.4, 0x2f3c48, 0x1c242a], [-0.98, 0xf2c22e, 0x8a6a20], [-0.76, 0xf2c22e, 0x8a6a20]].forEach(([z, c, s]) => {
    boot(z, c, s, 1.7);
    b.rod([x0 + T, y0 + 2.04, z], [x0 + T + 0.14, y0 + 1.96, z], 0.012, { c: 0x55646a });
  });
  // 黑板
  const bb = new Builder();
  bb.plane(2.5, 1.82, { p: [x0 + T + 0.075, y0 + 1.95, -4.45], r: [0, Math.PI / 2, 0], c: 0xffffff, emit: 0.3 });
  scene.add(bb.mesh(toonMaterial({ map: TX.blackboard() })));
  b.box(0.06, 1.96, 2.64, { p: [x0 + T + 0.03, y0 + 1.95, -4.45], c: 0x8a6448, emit: E });
  b.box(0.12, 0.04, 2.5, { p: [x0 + T + 0.1, y0 + 0.98, -4.45], c: 0x8a6448, emit: E });
  for (const [z, c] of [[-5.25, 0xffffff], [-5.05, 0xf6dc7a], [-4.9, 0xff9d86]]) b.cyl(0.013, 0.013, 0.09, 8, { p: [x0 + T + 0.11, y0 + 1.012, z], r: [Math.PI / 2, 0, 0], c, emit: 0.3 });
  b.box(0.07, 0.05, 0.18, { p: [x0 + T + 0.11, y0 + 1.025, -3.75], c: 0x5a86a0, emit: E });
  // 账桌
  b.group([x0 + 1.05, y0 + 0.04, -3.85], () => {
    b.box(0.7, 0.05, 1.15, { p: [0, 0.74, 0], c: 0xb08a5e, bevel: 0.012, spec: 0.3, emit: E });
    for (const sx of [-0.29, 0.29]) for (const sz of [-0.5, 0.5]) b.box(0.055, 0.72, 0.055, { p: [sx, 0.36, sz], c: 0x8a6448, emit: E });
    b.box(0.26, 0.04, 0.34, { p: [0.05, 0.785, -0.25], r: [0, 0.2, 0], c: 0xc0503c, emit: E });
    b.box(0.24, 0.006, 0.32, { p: [0.05, 0.81, -0.25], r: [0, 0.2, 0], c: 0xfbf8ea, emit: 0.3 });
    b.box(0.14, 0.025, 0.2, { p: [0.08, 0.778, 0.12], r: [0, -0.15, 0], c: 0x44545c, emit: E });
    for (let i = 0; i < 12; i++) b.box(0.025, 0.008, 0.028, { p: [0.045 + (i % 3) * 0.034, 0.795, 0.08 + Math.floor(i / 3) * 0.038], c: 0xe8ece8, line: 0 });
    b.cyl(0.04, 0.038, 0.09, 12, { p: [0.1, 0.81, 0.38], c: 0xf6f6ee, emit: E });
    b.cyl(0.12, 0.1, 0.05, 14, { p: [-0.12, 0.79, 0.4], c: 0x3f6a8c, emit: E });
  });
  // 水管卷盘、扫帚、日历
  b.torus(0.24, 0.035, { p: [x0 + 3.0, y0 + 1.25, z0 + T + 0.07], c: 0x3f9e8c, ts: 26, rs: 6, emit: E });
  b.torus(0.17, 0.035, { p: [x0 + 3.0, y0 + 1.25, z0 + T + 0.09], c: 0x3f9e8c, ts: 22, rs: 6, emit: E });
  b.cyl(0.09, 0.09, 0.14, 12, { p: [x0 + 3.0, y0 + 1.25, z0 + T + 0.07], r: [Math.PI / 2, 0, 0], c: 0xc0503c });
  b.rod([x0 + T + 0.3, y0 + 0.08, -5.75], [x0 + T + 0.06, y0 + 1.5, -5.75], 0.022, { c: 0xa9794e });
  b.cone(0.16, 0.36, 8, { p: [x0 + T + 0.32, y0 + 0.2, -5.75], r: [0, 0, 0.17], s: [0.45, 1, 1], c: 0xc9a860 });
  const cal = new Builder();
  cal.plane(0.55, 0.78, { p: [x0 + T + 0.01, y0 + 1.75, 0.75], r: [0, Math.PI / 2, 0], c: 0xffffff, emit: 0.25 });
  scene.add(cal.mesh(toonMaterial({ map: TX.posterTex(91, '大漁', '七月', '#f3ead0', '#b4432f') })));

  scene.add(b.mesh(toonMaterial({})));
  scene.add(ceil.mesh(toonMaterial({ ceiling: true })));
  const g = new THREE.Mesh(glass.geometry(), glassMaterial({ alpha: 0.1 }));
  g.layers.set(1);
  g.renderOrder = 6;
  scene.add(g);
}

// ───────────────────────── 候船室 ─────────────────────────
function bench(b, len, E) {
  // 长椅：朝 +z 坐
  for (let i = 0; i < 4; i++) b.box(len, 0.045, 0.11, { p: [0, 0.46, -0.18 + i * 0.125], c: i % 2 ? 0xb07c4a : 0xbd8a56, bevel: 0.012, spec: 0.45, emit: E });
  for (let i = 0; i < 3; i++) b.box(len, 0.11, 0.04, { p: [0, 0.62 + i * 0.14, -0.27 - i * 0.025], r: [-0.17, 0, 0], c: i % 2 ? 0xbd8a56 : 0xb07c4a, bevel: 0.012, spec: 0.45, emit: E });
  for (const s of [-len / 2 + 0.1, 0, len / 2 - 0.1]) {
    b.box(0.06, 0.44, 0.06, { p: [s, 0.22, 0.17], c: 0x6e4a30, emit: E });
    b.box(0.06, 0.95, 0.06, { p: [s, 0.475, -0.25], r: [-0.1, 0, 0], c: 0x6e4a30, emit: E });
    b.box(0.06, 0.06, 0.42, { p: [s, 0.41, -0.02], c: 0x6e4a30, emit: E });
  }
}

function waitingRoom(scene, reg) {
  const B = BUILDINGS.waiting;
  const { x0, x1, z0, z1, h } = B;
  const y0 = QUAY_Y;
  const fy = y0 + 0.17;
  const b = new Builder();
  const glass = new Builder();
  const E = 0.16;
  const r = rng(1701);
  const WALL = 0xf0ead6;
  const FRAME = 0x2f6f7c;

  // 台基与木地板
  b.box(x1 - x0 + 0.3, 0.17, z1 - z0 + 0.3, { p: [(x0 + x1) / 2, y0 + 0.085, (z0 + z1) / 2], c: 0xaeb6b2, bevel: 0.03 });
  for (let i = 0; i < 22; i++) {
    const w = (x1 - x0 - 0.1) / 22;
    b.box(w - 0.008, 0.012, z1 - z0 - 0.1, { p: [x0 + 0.05 + w * (i + 0.5), fy + 0.004, (z0 + z1) / 2], c: r.pick([0xc59a6c, 0xb98c60, 0xcfa878]), spec: 0.55, line: 0.25, emit: 0.08 });
  }
  b.box(1.0, 0.012, 1.3, { p: [x1 - 0.75, fy + 0.016, 10.3], c: 0x5a8a86, emit: 0.1 });
  b.box(0.55, 0.14, 1.5, { p: [x1 + 0.38, y0 + 0.07, 10.3], c: 0xbfc6c0, bevel: 0.02 });
  // 西墙、北墙
  b.box(0.16, h, z1 - z0, { p: [x0 + 0.08, fy + h / 2, (z0 + z1) / 2], c: WALL });
  b.box(x1 - x0, h, 0.16, { p: [(x0 + x1) / 2, fy + h / 2, z0 + 0.08], c: WALL });
  b.box(0.03, 0.9, z1 - z0 - 0.2, { p: [x0 + 0.17, fy + 0.45, (z0 + z1) / 2], c: 0x9a7452, emit: E });
  b.box(x1 - x0 - 0.2, 0.9, 0.03, { p: [(x0 + x1) / 2, fy + 0.45, z0 + 0.17], c: 0x9a7452, emit: E });
  for (let z = z0 + 0.3; z < z1; z += 0.22) b.box(0.035, 0.9, 0.02, { p: [x0 + 0.185, fy + 0.45, z], c: 0x80603f, line: 0.3, emit: E });
  // 外墙护板
  for (let z = z0 + 0.2; z < z1; z += 0.3) b.box(0.02, h, 0.04, { p: [x0 - 0.005, fy + h / 2, z], c: 0xd9d2bc, line: 0.3 });
  // 落地玻璃：南面
  const southPlace = (u, v) => [u, fy + v, z1 - 0.07];
  const southSize = (du, dv, t = 0.1) => [du, dv, Math.min(t, 0.11)];
  const sCols = 4;
  for (let i = 0; i < sCols; i++) {
    const u0 = x0 + 0.12 + ((x1 - x0 - 0.24) * i) / sCols, u1 = x0 + 0.12 + ((x1 - x0 - 0.24) * (i + 1)) / sCols;
    frameOpening(b, glass, { u0, u1, v0: 0.05, v1: 2.45, place: southPlace, size: southSize, ry: 0, color: FRAME, cols: 1 });
    frameOpening(b, glass, { u0, u1, v0: 2.5, v1: h - 0.05, place: southPlace, size: southSize, ry: 0, color: FRAME, cols: 1 });
  }
  // 落地玻璃：东面（含半开的拉门）
  const eastPlace = (u, v) => [x1 - 0.07, fy + v, u];
  const eastSize = (du, dv, t = 0.1) => [Math.min(t, 0.11), dv, du];
  for (const [u0, u1] of [[z0 + 0.12, 9.55], [11.05, z1 - 0.12]]) {
    const n = 2;
    for (let i = 0; i < n; i++) {
      const a = u0 + ((u1 - u0) * i) / n, c = u0 + ((u1 - u0) * (i + 1)) / n;
      frameOpening(b, glass, { u0: a, u1: c, v0: 0.05, v1: 2.45, place: eastPlace, size: eastSize, ry: Math.PI / 2, color: FRAME, cols: 1 });
    }
  }
  frameOpening(b, glass, { u0: z0 + 0.12, u1: z1 - 0.12, v0: 2.5, v1: h - 0.05, place: eastPlace, size: eastSize, ry: Math.PI / 2, color: FRAME, cols: 5 });
  // 半开拉门
  frameOpening(b, glass, { u0: 10.45, u1: 11.3, v0: 0.05, v1: 2.45, place: (u, v) => [x1 + 0.03, fy + v, u], size: eastSize, ry: Math.PI / 2, color: FRAME, cols: 1 });
  b.box(0.04, 0.34, 0.035, { p: [x1 + 0.09, fy + 1.15, 10.55], c: 0xd9b56a, spec: 1 });
  b.box(0.1, 0.06, 1.55, { p: [x1 - 0.01, fy + 2.49, 10.3], c: 0x8a9aa0 });
  // 立柱
  for (const [x, z] of [[x0 + 0.08, z1 - 0.08], [x1 - 0.08, z1 - 0.08], [x1 - 0.08, z0 + 0.08], [x0 + 0.08, z0 + 0.08]]) b.box(0.18, h, 0.18, { p: [x, fy + h / 2, z], c: 0x2a5c68 });
  // 屋顶
  const ry = fy + h;
  b.box(x1 - x0 + 0.9, 0.16, z1 - z0 + 0.9, { p: [(x0 + x1) / 2 + 0.1, ry + 0.08, (z0 + z1) / 2 + 0.1], c: 0xf3f0e0, bevel: 0.03, emit: 0.05 });
  b.box(x1 - x0 + 0.95, 0.12, z1 - z0 + 0.95, { p: [(x0 + x1) / 2 + 0.1, ry + 0.21, (z0 + z1) / 2 + 0.1], c: 0x3f8a94, bevel: 0.03, spec: 0.5, wet: 0.35 });
  b.box(x1 - x0 + 0.5, 0.08, z1 - z0 + 0.5, { p: [(x0 + x1) / 2 + 0.1, ry + 0.3, (z0 + z1) / 2 + 0.1], c: 0x70a8ae, spec: 0.5, wet: 0.55 });
  for (let x = x0; x < x1 + 0.3; x += 0.55) b.box(0.05, 0.035, z1 - z0 + 0.5, { p: [x, ry + 0.355, (z0 + z1) / 2 + 0.1], c: 0x4f8c94, line: 0.4 });
  b.box(0.7, 0.3, 0.55, { p: [x0 + 1.2, ry + 0.5, z0 + 1.4], c: 0xc9d4d2, bevel: 0.05, spec: 0.6 });
  b.cyl(0.19, 0.19, 0.04, 16, { p: [x0 + 1.2, ry + 0.66, z0 + 1.4], c: 0x55666c });
  b.cyl(0.07, 0.07, 0.55, 10, { p: [x0 + 0.6, ry + 0.55, z1 - 0.8], c: 0x9aaaae });
  b.cyl(0.12, 0.12, 0.05, 10, { p: [x0 + 0.6, ry + 0.85, z1 - 0.8], c: 0x6a7a80 });
  for (let k = 0; k < 40; k++) reg.beads.push([x0 - 0.3 + r() * (x1 - x0 + 0.8), ry + 0.375, z0 - 0.3 + r() * (z1 - z0 + 0.8)]);
  for (let k = 0; k < 5; k++) reg.drips.push({ p: [x1 + 0.56, ry + 0.02, z0 + 0.6 + k * 1.3], floor: y0, period: 2.2 + (k % 2) * 0.9, phase: k * 0.37 });
  for (let k = 0; k < 4; k++) reg.drips.push({ p: [x0 + 0.7 + k * 1.5, ry + 0.02, z1 + 0.56], floor: y0, period: 2.6 + (k % 3) * 0.5, phase: k * 0.71 });
  // 招牌
  const sign = new Builder();
  sign.plane(3.2, 0.46, { p: [x1 + 0.6, ry + 0.17, (z0 + z1) / 2], r: [0, Math.PI / 2, 0], c: 0xffffff });
  sign.plane(3.2, 0.46, { p: [(x0 + x1) / 2, ry + 0.17, z1 + 0.6], c: 0xffffff });
  scene.add(sign.mesh(toonMaterial({ map: TX.boardSign('汐見港　船舶待合室', { w: 896, h: 128, size: 70, bg: '#f7f3e0' }) })));

  // —— 室内陈设 ——
  b.group([x0 + 0.62, fy, 11.5], [0, Math.PI / 2, 0], () => bench(b, 2.3, E));
  b.group([x0 + 2.9, fy, z0 + 0.72], () => bench(b, 2.2, E));
  // 坐垫与遗落的书包
  b.box(0.44, 0.07, 0.4, { p: [x0 + 0.66, fy + 0.52, 11.0], c: 0xd86a52, bevel: 0.03, emit: E });
  b.box(0.44, 0.07, 0.4, { p: [x0 + 3.5, fy + 0.52, z0 + 0.72], c: 0x5a96b0, bevel: 0.03, emit: E });
  // 时刻表与告示
  const tt = new Builder();
  tt.plane(0.98, 1.26, { p: [x0 + 0.2, fy + 1.82, 10.95], r: [0, Math.PI / 2, 0], c: 0xffffff, emit: 0.3 });
  scene.add(tt.mesh(toonMaterial({ map: TX.timetable() })));
  b.box(0.035, 1.34, 1.06, { p: [x0 + 0.175, fy + 1.82, 10.95], c: 0x8a6448, emit: E });
  const p1 = new Builder();
  p1.plane(0.6, 0.84, { p: [x0 + 2.0, fy + 1.82, z0 + 0.19], c: 0xffffff, emit: 0.3 });
  scene.add(p1.mesh(toonMaterial({ map: TX.posterTex(92, '夏祭り', '汐見港まつり', '#2f5f8c', '#ffe9b0') })));
  const p2 = new Builder();
  p2.plane(0.55, 0.77, { p: [x0 + 3.2, fy + 1.85, z0 + 0.19], r: [0, 0, 0.03], c: 0xffffff, emit: 0.3 });
  scene.add(p2.mesh(toonMaterial({ map: TX.posterTex(93, '海の安全', '汐見海上保安', '#e9e4cc', '#2f6f7c') })));
  // 老式收音机（小柜上）
  b.group([x0 + 0.52, fy, 9.55], [0, Math.PI / 2, 0], () => {
    b.box(0.85, 0.06, 0.48, { p: [0, 0.72, 0], c: 0x8a5c3c, bevel: 0.015, spec: 0.5, emit: E });
    b.box(0.78, 0.66, 0.42, { p: [0, 0.36, 0], c: 0x9a6c48, emit: E });
    for (const s of [-0.19, 0.19]) { b.box(0.35, 0.55, 0.012, { p: [s, 0.36, 0.215], c: 0x855c3c, emit: E }); b.sphere(0.022, { p: [s * 0.2, 0.42, 0.23], c: 0xd9b56a, spec: 1 }); }
    // 收音机本体
    b.box(0.6, 0.38, 0.22, { p: [0, 0.95, 0], c: 0x7a4428, bevel: 0.08, spec: 0.8, emit: E });
    b.box(0.29, 0.27, 0.012, { p: [-0.12, 0.95, 0.112], c: 0xd8c9a0, emit: E });
    for (let i = 0; i < 11; i++) b.box(0.29, 0.008, 0.012, { p: [-0.12, 0.84 + i * 0.022, 0.119], c: 0x9a8458, line: 0 });
    b.box(0.19, 0.09, 0.012, { p: [0.155, 1.02, 0.112], c: 0xffe4a0, emit: 0.85 });
    for (let i = 0; i < 9; i++) b.box(0.004, i % 4 ? 0.025 : 0.045, 0.004, { p: [0.08 + i * 0.019, 1.035, 0.121], c: 0x4a3018, line: 0 });
    b.box(0.006, 0.075, 0.004, { p: [0.19, 1.02, 0.123], c: 0xd2402c, line: 0 });
    for (const s of [0.1, 0.21]) b.cyl(0.033, 0.033, 0.045, 14, { p: [s, 0.87, 0.125], r: [Math.PI / 2, 0, 0], c: 0xe8dcb0, spec: 1, emit: 0.2 });
    b.rod([0.24, 1.13, -0.05], [0.52, 1.62, -0.07], 0.007, { c: 0xc9d2d6, spec: 1 });
    b.sphere(0.014, { p: [0.52, 1.62, -0.07], c: 0xc9d2d6 });
  });
  // 热水壶与茶杯（小桌）
  b.group([x0 + 0.62, fy, 8.0], () => {
    b.box(0.66, 0.045, 0.72, { p: [0, 0.68, 0], c: 0xbd8a56, bevel: 0.012, emit: E, spec: 0.4 });
    for (const sx of [-0.27, 0.27]) for (const sz of [-0.3, 0.3]) b.box(0.045, 0.66, 0.045, { p: [sx, 0.33, sz], c: 0x6e4a30, emit: E });
    b.cyl(0.14, 0.15, 0.34, 20, { p: [0.0, 0.875, -0.1], c: 0xfbf6ec, spec: 0.9, emit: E });
    b.cyl(0.152, 0.152, 0.05, 20, { p: [0.0, 0.8, -0.1], c: 0xd86a52, emit: E });
    b.cyl(0.09, 0.14, 0.07, 20, { p: [0.0, 1.08, -0.1], c: 0x55707a, spec: 0.8, emit: E });
    b.torus(0.1, 0.016, { p: [0, 1.08, -0.1], c: 0x3c505a, arc: Math.PI, ts: 16, rs: 6 });
    b.box(0.13, 0.03, 0.04, { p: [0.17, 0.98, -0.1], c: 0x55707a });
    b.sphere(0.014, { p: [0.155, 0.9, -0.03], c: 0xff8a4a, emit: 1.2 });
    b.box(0.34, 0.02, 0.24, { p: [0.05, 0.715, 0.2], c: 0x8a5c3c, emit: E });
    for (const [x, z, c] of [[-0.05, 0.17, 0xfbfbf4], [0.09, 0.23, 0x7fb4c4], [0.15, 0.14, 0xfbfbf4]]) b.cyl(0.042, 0.034, 0.08, 14, { p: [x, 0.765, z], c, spec: 0.8, emit: E });
  });
  // 绿萝（东南角花架）
  b.group([x1 - 0.55, fy, z1 - 0.55], () => {
    b.cyl(0.21, 0.21, 0.035, 18, { p: [0, 0.82, 0], c: 0x8a5c3c, emit: E });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      b.rod([Math.cos(a) * 0.13, 0.81, Math.sin(a) * 0.13], [Math.cos(a) * 0.21, 0.02, Math.sin(a) * 0.21], 0.018, { c: 0x6e4a30 });
    }
    b.cyl(0.2, 0.14, 0.26, 18, { p: [0, 0.97, 0], c: 0xc87a52, spec: 0.3, emit: E });
    b.torus(0.2, 0.022, { p: [0, 1.1, 0], r: [Math.PI / 2, 0, 0], c: 0xd88a60, ts: 22, rs: 6, emit: E });
    const leaf = new THREE.SphereGeometry(1, 8, 6);
    const lp = leaf.getAttribute('position');
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i);
      lp.setXYZ(i, x * (1 - Math.max(0, z) * 0.45), y * 0.14 + x * x * 0.25, z * 1.3);
    }
    leaf.computeVertexNormals();
    const greens = [0x5fae5a, 0x7cc46a, 0x3f8a4c, 0xa4d67a];
    for (let i = 0; i < 70; i++) {
      const a = r() * TAU, rad = r() * 0.22;
      b.add(leaf, { p: [Math.cos(a) * rad, 1.12 + r() * 0.24 - rad * 0.3, Math.sin(a) * rad], r: [r.range(-0.6, 0.6), -a + Math.PI / 2, r.range(-0.5, 0.5)], s: r.range(0.045, 0.07), c: r.pick(greens), spec: 0.4, emit: E, line: 0.6 });
    }
    for (let v = 0; v < 6; v++) {
      const a = -2.4 + v * 0.62 + r.range(-0.2, 0.2);
      const len = r.range(0.45, 1.05);
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        pts.push([Math.cos(a) * (0.18 + Math.sin(t * 1.5) * 0.14 + r.range(-0.02, 0.02)), 1.13 - t * t * len, Math.sin(a) * (0.18 + Math.sin(t * 1.5) * 0.14)]);
      }
      b.tube(pts, 0.008, { c: 0x4a8a48, rs: 4, emit: E, line: 0.2 });
      for (let k = 1; k <= 6; k++) {
        const p = pts[k];
        for (const s of [-1, 1]) if (r() < 0.75) b.add(leaf, { p: [p[0] + s * 0.035, p[1] + 0.02, p[2] + r.range(-0.03, 0.03)], r: [r.range(0.3, 1.1), r() * TAU, s * 0.4], s: r.range(0.035, 0.055), c: r.pick(greens), emit: E, line: 0.5 });
      }
    }
  });
  // 挂钟（略微歪斜）
  const clockPos = [x0 + 0.215, fy + 2.52, 8.95];
  const TILT = 0.19;
  b.group(clockPos, [0, Math.PI / 2, 0], () => {
    b.group([0, 0, 0], [0, 0, TILT], () => {
      b.torus(0.27, 0.035, { c: 0x6e4a30, spec: 0.7, ts: 32, rs: 8, emit: E });
      b.cyl(0.27, 0.27, 0.05, 32, { p: [0, 0, -0.02], r: [Math.PI / 2, 0, 0], c: 0x8a5c3c, emit: E });
      b.box(0.1, 0.13, 0.04, { p: [0, -0.36, -0.015], c: 0x6e4a30, emit: E });
    });
    b.rod([0, 0.32, -0.02], [0.02, 0.45, -0.02], 0.006, { c: 0x44525a });
  });
  const face = new Builder();
  face.group(clockPos, [0, Math.PI / 2, 0], () => face.circle(0.255, 32, { p: [0, 0, 0.012], r: [0, 0, TILT], c: 0xffffff, emit: 0.35 }));
  scene.add(face.mesh(toonMaterial({ map: TX.clockFace() })));
  // 指针（随时间走动）
  const hand = (len, w, color, z) => {
    const hb = new Builder();
    hb.box(w, len, 0.006, { p: [0, len * 0.36, 0], c: color, line: 0.0, emit: 0.3 });
    const m = hb.mesh(toonMaterial({}), { dynamic: true, castShadow: false });
    const holder = new THREE.Group();
    holder.position.set(clockPos[0] + z, clockPos[1], clockPos[2]);
    holder.rotation.y = Math.PI / 2;
    holder.add(m);
    scene.add(holder);
    return m;
  };
  const hHand = hand(0.14, 0.024, 0x2c3840, 0.022);
  const mHand = hand(0.21, 0.016, 0x2c3840, 0.028);
  const sHand = hand(0.22, 0.006, 0xd2402c, 0.034);
  // 吊灯
  b.rod([(x0 + x1) / 2, ry, 10.2], [(x0 + x1) / 2, fy + 2.72, 10.2], 0.01, { c: 0x44525a });
  b.cyl(0.08, 0.28, 0.16, 22, { p: [(x0 + x1) / 2, fy + 2.66, 10.2], c: 0x2f6f7c, spec: 0.7 });
  b.sphere(0.09, { p: [(x0 + x1) / 2, fy + 2.55, 10.2], c: 0xfff0c0, emit: 1.1 });
  // 伞架与遗落的伞
  b.group([x1 - 0.45, fy, z0 + 0.55], () => {
    b.cyl(0.17, 0.15, 0.55, 16, { p: [0, 0.28, 0], c: 0x3f6a8c, spec: 0.6, emit: E });
    b.cyl(0.035, 0.012, 0.85, 8, { p: [0.03, 0.62, 0.02], r: [0.14, 0, -0.1], c: 0xd86a52, emit: E });
    b.torus(0.05, 0.014, { p: [0.07, 1.06, 0.08], c: 0x8a5c3c, arc: Math.PI * 1.2, ts: 12, rs: 6 });
  });
  // 杂志架
  b.group([x0 + 4.7, fy, z0 + 0.34], () => {
    b.box(0.6, 0.04, 0.18, { p: [0, 0.3, 0], c: 0x6e4a30, emit: E });
    b.box(0.6, 0.04, 0.18, { p: [0, 0.75, 0], c: 0x6e4a30, emit: E });
    for (const s of [-0.29, 0.29]) b.box(0.035, 1.0, 0.18, { p: [s, 0.5, 0], c: 0x6e4a30, emit: E });
    for (let i = 0; i < 4; i++) {
      b.box(0.11, 0.3, 0.02, { p: [-0.19 + i * 0.125, 0.47, 0.02], r: [-0.18, 0, r.range(-0.08, 0.08)], c: r.pick([0xf0e6c8, 0xd86a52, 0x6aa4c0, 0xf2c94a]), emit: E });
      b.box(0.11, 0.26, 0.02, { p: [-0.19 + i * 0.125, 0.9, 0.02], r: [-0.18, 0, r.range(-0.08, 0.08)], c: r.pick([0xfbfbf4, 0x7cb48a, 0xe9a0b0]), emit: E });
    }
  });

  scene.add(b.mesh(toonMaterial({})));
  const g = new THREE.Mesh(glass.geometry(), glassMaterial({ alpha: 0.055, beads: 1 }));
  g.layers.set(1);
  g.renderOrder = 6;
  scene.add(g);

  return {
    update(t) {
      const base = 16 * 3600 + 12 * 60 + 8 + t;
      sHand.rotation.z = TILT - ((Math.floor(base) % 60) / 60) * TAU;
      mHand.rotation.z = TILT - (((base / 60) % 60) / 60) * TAU;
      hHand.rotation.z = TILT - (((base / 3600) % 12) / 12) * TAU;
      sHand.updateMatrix();
      mHand.updateMatrix();
      hHand.updateMatrix();
    },
  };
}

// ───────── 建筑背面：窗、后门、雨水管、电表、室外机与堆放物 ─────────
function rearDetails(scene, reg) {
  const b = new Builder();
  const Y = QUAY_Y;
  const r = rng(1901);
  const FRAME = 0x55707a, PIPE = 0x6d8890, WOOD = 0x8a6448;

  // 朝外的装饰窗：at(u, v, d) 把墙面坐标换到世界坐标，d 为离墙距离
  const window_ = (at, size, u, v, w, h, o = {}) => {
    b.box(...size(w, h, 0.03), { p: at(u, v, 0.02), c: o.lit ? 0xffe4ac : 0x5f8f9e, spec: 1, emit: o.lit ? 0.5 : 0.04, line: 0.6 });
    for (const dv of [-h / 2, h / 2]) b.box(...size(w + 0.09, 0.06, 0.09), { p: at(u, v + dv, 0.05), c: FRAME, line: 0.7 });
    for (const du of [-w / 2, 0, w / 2]) b.box(...size(du ? 0.06 : 0.035, h, 0.08), { p: at(u + du, v, 0.045), c: FRAME, line: 0.5 });
    b.box(...size(w, 0.03, 0.07), { p: at(u, v, 0.045), c: FRAME, line: 0.3 });
    b.box(...size(w + 0.16, 0.035, 0.14), { p: at(u, v - h / 2 - 0.05, 0.07), c: 0xc9ccc0, line: 0.6 });
    if (o.bars) for (let k = 1; k < 8; k++) b.box(...size(0.018, h + 0.06, 0.018), { p: at(u - w / 2 + (w * k) / 8, v, 0.11), c: 0x8fa4aa, spec: 0.8, line: 0.4 });
    if (o.eave) {
      const e = at(u, v + h / 2 + 0.17, 0.16);
      b.box(...size(w + 0.3, 0.035, 0.36), { p: e, c: 0x3f8a94, spec: 0.5, wet: 0.5 });
      for (let k = 0; k < 4; k++) reg.beads.push([e[0], e[1] + 0.03, e[2] + (k - 1.5) * 0.22]);
    }
  };
  const door = (at, size, u, w, h) => {
    b.box(...size(w + 0.14, h + 0.07, 0.04), { p: at(u, h / 2 + 0.035, 0.02), c: FRAME });
    b.box(...size(w, h, 0.05), { p: at(u, h / 2, 0.035), c: WOOD, spec: 0.25 });
    for (let k = 1; k < 6; k++) b.box(...size(0.014, h - 0.06, 0.012), { p: at(u - w / 2 + (w * k) / 6, h / 2, 0.066), c: 0x6a4a34, line: 0.0 });
    b.box(...size(w * 0.5, 0.36, 0.02), { p: at(u, h * 0.74, 0.066), c: 0x9fc8cc, spec: 1 });
    b.sphere(0.035, { p: at(u + w * 0.34, h * 0.47, 0.09), c: 0xd9b56a, spec: 1, ws: 10, hs: 8 });
    b.box(...size(w + 0.3, 0.09, 0.34), { p: at(u, 0.045, 0.17), c: 0xc4c9c2, bevel: 0.02 });
  };
  const meter = (at, size, u, v, top) => {
    b.box(...size(0.34, 0.44, 0.16), { p: at(u, v, 0.08), c: 0xd8dcd4, bevel: 0.03, spec: 0.5, wet: 0.3 });
    b.box(...size(0.2, 0.16, 0.012), { p: at(u, v + 0.07, 0.166), c: 0x3c505a, spec: 1 });
    b.box(...size(0.13, 0.035, 0.012), { p: at(u, v + 0.08, 0.175), c: 0xf2f0e0, line: 0 });
    b.rod(at(u - 0.08, v + 0.22, 0.05), at(u - 0.08, top, 0.05), 0.018, { c: PIPE, spec: 0.6 });
    b.rod(at(u + 0.08, v - 0.22, 0.05), at(u + 0.08, 0.02, 0.05), 0.018, { c: PIPE, spec: 0.6 });
  };
  const downpipe = (at, u, top) => {
    b.rod(at(u, top, 0.09), at(u, 0.2, 0.09), 0.045, { c: PIPE, spec: 0.7, wet: 0.4 });
    b.rod(at(u, 0.2, 0.09), at(u, 0.07, 0.3), 0.045, { c: PIPE, spec: 0.7 });
    for (let v = 0.55; v < top; v += 0.85) b.sphere(0.058, { p: at(u, v, 0.07), c: 0x55707a, s: [1, 0.45, 1], ws: 10, hs: 8 });
    reg.drips.push({ p: at(u, 0.09, 0.33), floor: Y, period: 0.9 + (Math.abs(u) % 1) * 0.6, phase: Math.abs(u) });
  };
  const acUnit = (p, ry) => {
    b.group(p, [0, ry, 0], () => {
      b.box(0.34, 0.54, 0.82, { p: [0, 0.35, 0], c: 0xe4e8e0, bevel: 0.035, spec: 0.6, wet: 0.45 });
      for (const rr of [0.06, 0.12, 0.18]) b.torus(rr, 0.01, { p: [-0.175, 0.35, -0.13], r: [0, Math.PI / 2, 0], c: 0x6d8088, ts: 24, rs: 4, line: 0.2 });
      b.circle(0.2, 24, { p: [-0.172, 0.35, -0.13], r: [0, -Math.PI / 2, 0], c: 0x3c4c54 });
      for (let k = 0; k < 6; k++) b.box(0.012, 0.025, 0.2, { p: [-0.176, 0.22 + k * 0.055, 0.24], c: 0x8a9a9e, line: 0 });
      for (const z of [-0.3, 0.3]) b.box(0.3, 0.08, 0.07, { p: [0, 0.04, z], c: 0x55646a });
    });
  };
  const pallet = (p, ry) => {
    b.group(p, [0, ry, 0], () => {
      for (const y of [0.015, 0.125]) for (let k = -2; k <= 2; k++) b.box(0.13, 0.025, 0.9, { p: [k * 0.19, y, 0], c: 0xb08a5e, line: 0.6 });
      for (const z of [-0.4, 0, 0.4]) b.box(0.89, 0.085, 0.08, { p: [0, 0.07, z], c: 0x8a6c48 });
    });
  };

  // —— 仓库西墙 ——
  {
    const W = BUILDINGS.warehouse;
    const at = (u, v, d) => [W.x0 - d, Y + v, u];
    const atG = (u, v, d) => [W.x0 - d, v < 0.5 ? Y + v : Y + v, u];
    const size = (du, dv, t) => [t, dv, du];
    window_(at, size, -5.4, 3.25, 1.0, 0.6);
    window_(at, size, -2.9, 3.25, 1.0, 0.6);
    window_(at, size, -0.3, 3.25, 1.0, 0.6);
    window_(at, size, -4.35, 1.65, 1.35, 1.0, { bars: true, eave: true });
    door(atG, size, -1.35, 0.92, 2.1);
    b.box(0.5, 0.035, 1.35, { p: [W.x0 - 0.23, Y + 2.42, -1.35], r: [0, 0, 0.24], c: 0x3f8a94, spec: 0.5, wet: 0.5 });
    b.sphere(0.07, { p: [W.x0 - 0.1, Y + 2.25, -0.55], c: 0xfff0bc, emit: 0.9 });
    b.cone(0.13, 0.09, 12, { p: [W.x0 - 0.1, Y + 2.35, -0.55], c: 0x2f5560, spec: 0.6 });
    reg.drips.push({ p: [W.x0 - 0.45, Y + 2.3, -1.8], floor: Y, period: 2.2, phase: 0.7 });
    // 檐沟与雨水管
    b.rod([W.x0 - 0.12, Y + W.h - 0.06, W.z0 + 0.05], [W.x0 - 0.12, Y + W.h - 0.06, W.z1 - 0.05], 0.07, { c: 0x55707a, spec: 0.6, wet: 0.5 });
    downpipe(at, W.z0 + 0.22, W.h - 0.06);
    downpipe(at, W.z1 - 0.22, W.h - 0.06);
    meter(at, size, -2.55, 1.55, W.h - 0.1);
    acUnit([W.x0 - 0.3, Y, -6.15], 0);
    // 货板、木箱与油桶
    pallet([-17.25, Y, -3.1], 0.04);
    pallet([-17.27, Y + 0.14, -3.12], -0.07);
    crate(b, -17.27, Y + 0.28, -3.25, Math.PI / 2 + 0.1, 0x2f6fb0);
    crate(b, -17.25, Y + 0.28, -2.82, Math.PI / 2 - 0.05, 0x2f6fb0);
    crate(b, -17.28, Y + 0.59, -3.05, Math.PI / 2 + 0.22, 0x3f8a94);
    for (const [z, c] of [[0.25, 0x3f7fc0], [0.82, 0xd9604a]]) {
      b.cyl(0.25, 0.25, 0.72, 20, { p: [-17.2, Y + 0.36, z], c, spec: 0.6, wet: 0.45 });
      for (const v of [0.18, 0.54, 0.72]) b.torus(0.252, 0.016, { p: [-17.2, Y + v, z], r: [Math.PI / 2, 0, 0], c: mixRgb(rgb(c), [0, 0.05, 0.1], 0.35), ts: 24, rs: 5 });
    }
    for (let k = 0; k < 3; k++) fishBox(b, -17.3, Y + k * 0.29, -4.9 + r.range(-0.05, 0.05), Math.PI / 2 + r.range(-0.1, 0.1), { r });
    // 靠墙的浮子串与备用缆绳
    for (let k = 0; k < 7; k++) b.sphere(0.13, { p: [W.x0 - 0.15, Y + 2.3 - k * 0.2, -6.55 + (k % 2) * 0.14], c: k % 3 === 0 ? 0xf2f0e4 : 0xf07030, spec: 0.8, wet: 0.5, ws: 16, hs: 12 });
    for (let k = 0; k < 4; k++) b.torus(0.3 - k * 0.02, 0.035, { p: [-17.2, Y + 0.04 + k * 0.055, -0.5 + r.range(-0.03, 0.03)], r: [Math.PI / 2, 0, r() * 3], c: 0xe0662f, ts: 28, rs: 6 });
  }

  // —— 仓库北墙 ——
  {
    const W = BUILDINGS.warehouse;
    const at = (u, v, d) => [u, Y + v, W.z0 - d];
    const size = (du, dv, t) => [du, dv, t];
    window_(at, size, -14.9, 1.75, 1.2, 0.9, { bars: true, eave: true });
    window_(at, size, -12.0, 1.75, 1.2, 0.9, { bars: true, eave: true });
  }

  // —— 小店后背（西墙）——
  {
    const at = (u, v, d) => [-17.75 - d * 0.6, Y + v, u];
    const size = (du, dv, t) => [t * 0.6, dv, du];
    window_(at, size, 3.05, 1.55, 0.72, 0.62, { lit: true, bars: true });
    meter(at, size, 3.85, 1.35, 2.4);
    downpipe(at, 5.75, 2.45);
    downpipe(at, 2.35, 2.45);
    for (const z of [4.7, 5.05]) {
      b.cyl(0.12, 0.12, 0.82, 18, { p: [-17.87, Y + 0.45, z], c: 0xb9c4c6, spec: 0.8, wet: 0.4 });
      b.sphere(0.12, { p: [-17.87, Y + 0.86, z], s: [1, 0.55, 1], c: 0xb9c4c6, spec: 0.8, ws: 16, hs: 8 });
      b.torus(0.06, 0.014, { p: [-17.87, Y + 0.95, z], r: [Math.PI / 2, 0, 0], c: 0x55646a, ts: 14, rs: 5 });
    }
    b.rod([-17.99, Y + 0.65, 4.5], [-17.99, Y + 0.65, 5.25], 0.008, { c: 0x3c464a });
  }

  // —— 候船室西墙 ——
  {
    const W = BUILDINGS.waiting;
    const at = (u, v, d) => [W.x0 - d - 0.02, Y + v, u];
    const size = (du, dv, t) => [t, dv, du];
    window_(at, size, 8.35, 1.8, 1.0, 0.7);
    door(at, size, 10.0, 0.86, 2.05);
    downpipe(at, W.z0 + 0.2, W.h - 0.05);
    downpipe(at, W.z1 - 0.2, W.h - 0.05);
    meter(at, size, 11.0, 1.5, W.h - 0.1);
    acUnit([W.x0 - 0.34, Y, 11.9], 0);
    const poster = new Builder();
    poster.plane(0.62, 0.86, { p: [W.x0 - 0.075, Y + 1.7, 12.85], r: [0, -Math.PI / 2, 0], c: 0xffffff, emit: 0.2 });
    scene.add(poster.mesh(toonMaterial({ map: TX.posterTex(94, '朝市', '毎週日曜 汐見港', '#c8503c', '#ffe9b0') })));
    // 扫帚、簸箕与收起的木箱
    b.rod([W.x0 - 0.5, Y + 0.03, 8.95], [W.x0 - 0.09, Y + 1.35, 9.02], 0.018, { c: 0xb08a5e });
    b.cone(0.15, 0.3, 10, { p: [W.x0 - 0.5, Y + 0.15, 8.95], c: 0xd8b25a });
    b.box(0.3, 0.05, 0.28, { p: [W.x0 - 0.4, Y + 0.03, 9.35], c: 0x3f8fc0, bevel: 0.015 });
    crate(b, W.x0 - 0.4, Y, 7.35, Math.PI / 2, 0xd9a63a);
    crate(b, W.x0 - 0.42, Y + 0.31, 7.38, Math.PI / 2 + 0.12, 0xd9a63a);
  }
  scene.add(b.mesh(toonMaterial({})));
}

export function buildBuildings(scene, reg) {
  rearDetails(scene, reg);
  warehouse(scene, reg);
  return waitingRoom(scene, reg);
}
