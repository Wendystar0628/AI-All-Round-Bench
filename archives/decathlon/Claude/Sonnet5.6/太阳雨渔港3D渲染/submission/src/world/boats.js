// 泊位里的船：船体放样、驾驶舱内饰、缆绳与航迹
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial, pickU } from '../core/materials.js';
import { glassMaterial, screenMaterial } from '../core/glass.js';
import { NOISE, ENV } from '../core/glsl.js';
import * as TX from '../core/textures.js';
import { rng, lerp, clamp, smooth, rgb, TAU, fract } from '../core/util.js';
import { QUAY_Y } from '../config.js';
import { voyagePose, wakeArrivals, wakeSignal, BERTH_D, VOYAGE_DUR } from '../director/voyage.js';

const ORANGE_ROPE = 0xe0662f;

// ───────────────────────── 船体 ─────────────────────────
function hullShape(spec) {
  const { L, B, D, draft } = spec;
  const halfBeam = (s) => (s < 0.5 ? (B / 2) * lerp(0.84, 1.0, smooth(0, 0.5, s)) : (B / 2) * (1 - Math.pow((s - 0.5) / 0.5, 2.3)));
  const sheer = (s) => D + 0.36 * Math.pow(Math.max(0, s - 0.35) / 0.65, 2) + 0.07 * Math.pow(1 - s, 2);
  const keel = (s) => -draft + (s > 0.78 ? Math.pow((s - 0.78) / 0.22, 2) * (draft + 0.28) : 0) + (s < 0.1 ? (0.1 - s) * 0.9 : 0);
  const rake = (s, y) => smooth(0.7, 1, s) * 0.5 * clamp((y + draft) / (D + draft + 0.36), 0, 1);
  const xAt = (s, y) => -L / 2 + s * L + rake(s, y);
  const profile = (s) => {
    const b = halfBeam(s), h = sheer(s), k = keel(s);
    return [
      [b, h], [b * 0.99, lerp(h, 0.14, 0.45)], [b * 0.95, 0.14], [b * 0.87, Math.max(-0.07, k + 0.14)], [b * 0.5, k + 0.08], [0, k],
    ];
  };
  return { halfBeam, sheer, keel, xAt, profile, L, B, D, draft };
}

function hullMesh(H, tex) {
  const N = 30;
  const b = new Builder();
  const vOf = (y) => clamp((y + 0.34) / (H.D + 0.74), 0, 1);
  for (const side of [1, -1]) {
    const pos = [], uv = [], idx = [];
    const M = H.profile(0).length;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const pr = H.profile(s);
      for (let j = 0; j < M; j++) {
        const [z, y] = pr[j];
        pos.push(H.xAt(s, y), y, side * z);
        uv.push(side > 0 ? s : 1 - s, (side > 0 ? 0.5 : 0) + vOf(y) * 0.5);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < M - 1; j++) {
        const a = i * M + j, bb = (i + 1) * M + j, c = (i + 1) * M + j + 1, d = i * M + j + 1;
        if (side > 0) idx.push(a, d, c, a, c, bb);
        else idx.push(a, c, d, a, bb, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add(g, { c: 0xffffff, spec: 0.75, wet: 0.3 });
  }
  // 尾封板
  const pr = H.profile(0);
  const ring = [];
  for (let j = 0; j < pr.length; j++) ring.push([H.xAt(0, pr[j][1]), pr[j][1], -pr[j][0]]);
  for (let j = pr.length - 2; j >= 0; j--) ring.push([H.xAt(0, pr[j][1]), pr[j][1], pr[j][0]]);
  const top = [H.xAt(0, H.sheer(0)), H.sheer(0), 0];
  for (let k = 0; k < ring.length - 1; k++) {
    const uvf = (p) => [0.06 + (p[2] / H.B) * 0.08, 0.5 + vOf(p[1]) * 0.5];
    b.tri(top, ring[k], ring[k + 1], { c: 0xf2f4ee, uvs: [uvf(top), uvf(ring[k]), uvf(ring[k + 1])], spec: 0.6 });
  }
  return b.mesh(toonMaterial({ map: tex }), { dynamic: true });
}

// 甲板、舷墙内侧、舷缘
function deckAndGunwale(b, H, o) {
  const N = 30;
  const deckY = H.D - 0.2;
  const inner = (s) => Math.max(H.halfBeam(s) - 0.07, 0);
  for (let i = 0; i < N; i++) {
    const s0 = i / N, s1 = (i + 1) / N;
    const x0 = H.xAt(s0, deckY), x1 = H.xAt(s1, deckY);
    const a = inner(s0), c = inner(s1);
    // 甲板木条
    const strips = 8;
    for (let k = 0; k < strips; k++) {
      const u0 = -1 + (2 * k) / strips, u1 = -1 + (2 * (k + 1)) / strips;
      b.quad([x0, deckY, u1 * a], [x1, deckY, u1 * c], [x1, deckY, u0 * c], [x0, deckY, u0 * a], { c: k % 2 ? o.deck : o.deck2, line: 0.5, wet: 0.5, spec: 0.3 });
    }
    for (const side of [1, -1]) {
      const t0 = H.sheer(s0), t1 = H.sheer(s1);
      const A = [x0, deckY, side * a], B = [x1, deckY, side * c], C = [H.xAt(s1, t1), t1, side * c], D = [H.xAt(s0, t0), t0, side * a];
      if (side > 0) b.quad(B, A, D, C, { c: 0xe6ebe4, line: 0.6 });
      else b.quad(A, B, C, D, { c: 0xe6ebe4, line: 0.6 });
    }
  }
  // 舷缘与护舷木
  for (const side of [1, -1]) {
    const cap = [], rub = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const h = H.sheer(s);
      cap.push([H.xAt(s, h), h + 0.015, side * (H.halfBeam(s) - 0.025)]);
      const y = h * 0.56;
      rub.push([H.xAt(s, y) + (i === N ? 0.02 : 0), y, side * (H.halfBeam(s) * 0.99 + 0.02)]);
    }
    b.tube(cap, 0.052, { c: o.trim, spec: 0.7, segs: 60, rs: 7 });
    b.tube(rub, 0.028, { c: o.rub ?? 0x3a5560, spec: 0.4, segs: 60, rs: 5 });
  }
  b.rod([H.xAt(0, H.sheer(0)), H.sheer(0) + 0.015, -H.halfBeam(0) + 0.025], [H.xAt(0, H.sheer(0)), H.sheer(0) + 0.015, H.halfBeam(0) - 0.025], 0.052, { c: o.trim, spec: 0.7 });
  // 甲板排水孔锈痕
  for (const s of [0.14, 0.34, 0.52]) { // 避开船名所在的舷段
    for (const side of [1, -1]) {
      b.box(0.13, 0.05, 0.03, { p: [H.xAt(s, deckY), deckY + 0.02, side * (H.halfBeam(s) * 0.985)], c: 0x4a3428, line: 0.2 });
    }
  }
  return deckY;
}

// 墙面按开口切分
function wallRects(u0, u1, h, openings) {
  const res = [];
  const ops = [...openings].sort((a, b) => a.u0 - b.u0);
  let u = u0;
  for (const o of ops) {
    if (o.u0 > u + 1e-3) res.push([u, o.u0, 0, h]);
    if (o.v0 > 1e-3) res.push([o.u0, o.u1, 0, o.v0]);
    if (o.v1 < h - 1e-3) res.push([o.u0, o.u1, o.v1, h]);
    u = o.u1;
  }
  if (u1 > u + 1e-3) res.push([u, u1, 0, h]);
  return res;
}

// ───────────────────────── 驾驶舱 ─────────────────────────
function wheelhouse(parts, o) {
  const { b, glass, ceil, screens, pics } = parts;
  const { cx, y: y0, l, w, h, color, trim, seed } = o;
  const T = 0.055;
  const r = rng(seed);
  const sill = 0.84, head = 1.55;
  const panel = (mapFn, sizeFn, rects) => {
    for (const [u0, u1, v0, v1] of rects) b.box(...sizeFn(u1 - u0 + 0.001, v1 - v0 + 0.001), { p: mapFn((u0 + u1) / 2, (v0 + v1) / 2), c: color, spec: 0.55, line: 0.9 });
  };
  const frame = (mapFn, sizeFn, op) => {
    const t = 0.035;
    const cu = (op.u0 + op.u1) / 2, cv = (op.v0 + op.v1) / 2;
    const du = op.u1 - op.u0, dv = op.v1 - op.v0;
    b.box(...sizeFn(du + t, t, true), { p: mapFn(cu, op.v0), c: trim, spec: 0.6, line: 0.7 });
    b.box(...sizeFn(du + t, t, true), { p: mapFn(cu, op.v1), c: trim, spec: 0.6, line: 0.7 });
    b.box(...sizeFn(t, dv, true), { p: mapFn(op.u0, cv), c: trim, spec: 0.6, line: 0.7 });
    b.box(...sizeFn(t, dv, true), { p: mapFn(op.u1, cv), c: trim, spec: 0.6, line: 0.7 });
  };
  const pane = (mapFn, ry, op) => {
    const du = op.u1 - op.u0, dv = op.v1 - op.v0;
    glass.plane(du, dv, { p: mapFn((op.u0 + op.u1) / 2, (op.v0 + op.v1) / 2), r: [0, ry, 0] });
  };
  const xF = cx + l / 2, xB = cx - l / 2;
  // 前墙（三联窗）
  {
    const map = (u, v) => [xF, y0 + v, u];
    const size = (du, dv, fr) => [fr ? T + 0.02 : T, dv, du];
    const gap = 0.055, wu = (w - 0.16 - gap * 2) / 3;
    const ops = [0, 1, 2].map((i) => {
      const a = -w / 2 + 0.08 + i * (wu + gap);
      return { u0: a, u1: a + wu, v0: sill, v1: head };
    });
    panel(map, size, wallRects(-w / 2, w / 2, h, ops));
    ops.forEach((op) => { frame(map, size, op); pane(map, Math.PI / 2, op); });
  }
  // 右舷墙（两扇大窗）
  {
    const map = (u, v) => [cx + u, y0 + v, w / 2];
    const size = (du, dv, fr) => [du, dv, fr ? T + 0.02 : T];
    const ops = [{ u0: -l / 2 + 0.11, u1: -0.035, v0: sill, v1: head }, { u0: 0.035, u1: l / 2 - 0.11, v0: sill, v1: head }];
    panel(map, size, wallRects(-l / 2, l / 2, h, ops));
    ops.forEach((op) => { frame(map, size, op); pane(map, 0, op); });
    b.rod([cx - l / 2 + 0.15, y0 + h - 0.16, w / 2 + 0.08], [cx + l / 2 - 0.15, y0 + h - 0.16, w / 2 + 0.08], 0.018, { c: 0xc4ced0, spec: 0.9 });
    for (const u of [-l / 2 + 0.15, l / 2 - 0.15]) b.rod([cx + u, y0 + h - 0.16, w / 2], [cx + u, y0 + h - 0.16, w / 2 + 0.085], 0.014, { c: 0xc4ced0 });
  }
  // 左舷墙（前窗；后半为实墙，挂雨衣与潮汐表）
  {
    const map = (u, v) => [cx + u, y0 + v, -w / 2];
    const size = (du, dv, fr) => [du, dv, fr ? T + 0.02 : T];
    const ops = [{ u0: 0.02, u1: l / 2 - 0.11, v0: sill, v1: head }, { u0: -l / 2 + 0.16, u1: -l / 2 + 0.44, v0: 1.06, v1: head }];
    panel(map, size, wallRects(-l / 2, l / 2, h, ops));
    ops.forEach((op) => { frame(map, size, op); pane(map, 0, op); });
    // 内衬板：透过右舷窗能看到水面反光在舱壁上晃动
    for (const [u0, u1, v0, v1] of wallRects(-l / 2 + 0.03, l / 2 - 0.03, h - 0.02, ops)) {
      ceil.box(u1 - u0, v1 - v0, 0.003, { p: [cx + (u0 + u1) / 2, y0 + (v0 + v1) / 2, -w / 2 + T / 2 + 0.002], c: 0xdbe6e0, line: 0.0 });
    }
  }
  // 后墙（敞开的舱门 + 小窗）
  const door = { u0: -0.02, u1: w / 2 - 0.1, v0: 0, v1: 1.68 };
  {
    const map = (u, v) => [xB, y0 + v, u];
    const size = (du, dv, fr) => [fr ? T + 0.02 : T, dv, du];
    const ops = [{ u0: -w / 2 + 0.11, u1: -0.15, v0: sill, v1: head }, door];
    panel(map, size, wallRects(-w / 2, w / 2, h, ops));
    frame(map, size, ops[0]);
    pane(map, Math.PI / 2, ops[0]);
    frame(map, size, door);
  }
  // 敞开的门板（向外推开）
  {
    const dw = door.u1 - door.u0 - 0.02;
    const sub = (B) => {
      B.group([xB - 0.035, y0, door.u1], [0, 1.85, 0], () => {
        const d = -dw / 2;
        if (B === b) {
          B.box(0.045, 0.82, dw, { p: [0, 0.41, d], c: color, spec: 0.5 });
          B.box(0.045, 0.12, dw, { p: [0, 1.61, d], c: color });
          for (const s of [-1, 1]) B.box(0.045, 0.76, 0.09, { p: [0, 1.19, d + s * (dw / 2 - 0.045)], c: color });
          B.box(0.06, 0.04, 0.12, { p: [-0.02, 0.92, -dw + 0.1], c: 0xd9b56a, spec: 1 });
          B.box(0.055, 0.3, dw - 0.18, { p: [0, 0.34, d], c: trim, line: 0.5 });
        } else {
          B.plane(dw - 0.16, 0.74, { p: [0, 1.19, d], r: [0, Math.PI / 2, 0] });
        }
      });
    };
    sub(b);
    sub(glass);
  }
  // 地板、内衬
  b.box(l - 0.04, 0.02, w - 0.04, { p: [cx, y0 + 0.012, 0], c: 0x8a6a4c, line: 0.3 });
  for (let k = 0; k < 6; k++) b.box(l - 0.05, 0.004, 0.008, { p: [cx, y0 + 0.024, -w / 2 + 0.15 + k * (w - 0.3) / 5], c: 0x5e4432, line: 0.0 });
  // 顶棚（承接水面反光）
  ceil.quad([cx - l / 2, y0 + h - 0.004, -w / 2], [cx + l / 2, y0 + h - 0.004, -w / 2], [cx + l / 2, y0 + h - 0.004, w / 2], [cx - l / 2, y0 + h - 0.004, w / 2], { c: 0xc4d2cc, line: 0.0 });
  // 舱顶
  b.box(l + 0.36, 0.085, w + 0.26, { p: [cx + 0.03, y0 + h + 0.043, 0], c: 0xf4f6f0, bevel: 0.035, spec: 0.7, wet: 0.5 });
  b.box(l + 0.39, 0.035, w + 0.29, { p: [cx + 0.03, y0 + h + 0.012, 0], c: trim, spec: 0.5 });
  // 前檐遮阳板
  b.box(0.28, 0.04, w + 0.1, { p: [xF + 0.16, y0 + h - 0.06, 0], r: [0, 0, -0.22], c: trim, spec: 0.5 });

  // —— 内部 ——
  const xc = xF - 0.2;
  // 操作台
  b.box(0.3, 0.76, w - 0.12, { p: [xc, y0 + 0.4, 0], c: 0x5d8a8c, bevel: 0.02, spec: 0.4 });
  b.box(0.36, 0.045, w - 0.1, { p: [xc - 0.015, y0 + 0.8, 0], c: 0xa9794e, bevel: 0.012, spec: 0.6 });
  for (let k = 0; k < 5; k++) {
    b.cyl(0.018, 0.018, 0.02, 8, { p: [xc - 0.155, y0 + 0.65, -0.3 + k * 0.1], r: [0, 0, Math.PI / 2], c: k % 2 ? 0xd9b56a : 0x2c3438, spec: 1 });
    b.box(0.008, 0.028, 0.04, { p: [xc - 0.152, y0 + 0.56, -0.3 + k * 0.1], c: k === 1 ? 0xff7a5a : k === 3 ? 0x9cf0a8 : 0xe9ece4, emit: k === 1 || k === 3 ? 0.9 : 0, line: 0.3 });
  }
  // 船舵
  b.group([xc - 0.24, y0 + 0.93, w * 0.21], [0, 0, 0.3], () => {
    b.torus(0.185, 0.022, { r: [0, Math.PI / 2, 0], c: 0x8a5230, spec: 0.8, ts: 32, rs: 8 });
    b.cyl(0.045, 0.045, 0.06, 12, { r: [0, 0, Math.PI / 2], c: 0xd9b56a, spec: 1 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.26;
      b.rod([0, 0, 0], [0, Math.sin(a) * 0.25, Math.cos(a) * 0.25], 0.012, { c: 0xa9693c, spec: 0.7 });
      b.sphere(0.022, { p: [0, Math.sin(a) * 0.25, Math.cos(a) * 0.25], c: 0x8a5230, spec: 0.8, ws: 8, hs: 6 });
    }
    b.rod([0.0, 0, 0], [0.2, -0.06, 0], 0.022, { c: 0x44545a });
  });
  // 雷达
  b.group([xc - 0.03, y0 + 1.0, -w * 0.08], [0, 0, -0.3], () => {
    b.box(0.1, 0.33, 0.35, { c: 0x2b383e, bevel: 0.025, spec: 0.5 });
    b.box(0.012, 0.29, 0.31, { p: [-0.052, 0, 0], c: 0x45585e });
    screens.push({ type: 0, w: 0.25, h: 0.25, circle: true, m: b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(-0.061, 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1))) });
    b.torus(0.128, 0.008, { p: [-0.06, 0, 0], r: [0, Math.PI / 2, 0], c: 0xc9d4d2, spec: 1, ts: 30, rs: 6, line: 0.4 });
    b.box(0.05, 0.1, 0.06, { p: [0.0, -0.2, 0], c: 0x2b383e });
  });
  // 鱼探仪
  b.group([xc - 0.05, y0 + 0.98, -w * 0.33], [0, 0.18, -0.24], () => {
    b.box(0.09, 0.25, 0.34, { c: 0xd8ddd8, bevel: 0.02, spec: 0.5 });
    b.box(0.012, 0.215, 0.29, { p: [-0.046, 0.008, 0], c: 0x222c34 });
    screens.push({ type: 1, w: 0.27, h: 0.19, m: b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(-0.054, 0.008, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1))) });
    for (let k = 0; k < 4; k++) b.cyl(0.009, 0.009, 0.012, 6, { p: [-0.047, -0.11, -0.09 + k * 0.06], r: [0, 0, Math.PI / 2], c: 0x3a464c });
    b.box(0.05, 0.08, 0.05, { p: [0.0, -0.16, 0], c: 0x3a464c });
  });
  // 罗盘与无线电
  b.cyl(0.06, 0.07, 0.04, 14, { p: [xc + 0.02, y0 + 0.845, 0.14], c: 0xd9b56a, spec: 1 });
  b.sphere(0.052, { p: [xc + 0.02, y0 + 0.862, 0.14], c: 0x9fd4dc, spec: 1, t0: 0, tl: Math.PI / 2 });
  b.box(0.12, 0.09, 0.22, { p: [xF - 0.14, y0 + h - 0.11, w * 0.24], c: 0x32404a, bevel: 0.015, spec: 0.5 });
  b.box(0.008, 0.02, 0.08, { p: [xF - 0.205, y0 + h - 0.1, w * 0.24 - 0.03], c: 0x9cf0c8, emit: 1, line: 0 });
  {
    const pts = [];
    for (let k = 0; k <= 60; k++) {
      const t = k / 60;
      pts.push([xF - 0.2 + Math.cos(k * 1.3) * 0.018 - t * 0.05, y0 + h - 0.15 - Math.sin(t * Math.PI) * 0.22 - t * 0.12, w * 0.24 + 0.08 + Math.sin(k * 1.3) * 0.018]);
    }
    b.tube(pts, 0.006, { c: 0x2c343a, rs: 4, segs: 90, line: 0.0 });
    b.box(0.05, 0.085, 0.04, { p: [xF - 0.27, y0 + h - 0.29, w * 0.24 + 0.08], c: 0x2c343a, bevel: 0.012 });
  }
  // 保温壶与搪瓷杯
  {
    const tx = xc - 0.08, tz = w / 2 - 0.17;
    const ty = y0 + 0.823;
    b.cyl(0.066, 0.07, 0.25, 18, { p: [tx, ty + 0.125, tz], c: 0xc6d2d8, spec: 0.95 });
    b.cyl(0.071, 0.071, 0.04, 18, { p: [tx, ty + 0.05, tz], c: 0x3d7f8c, spec: 0.6 });
    b.cyl(0.05, 0.064, 0.05, 18, { p: [tx, ty + 0.273, tz], c: 0xc6d2d8, spec: 0.9 });
    b.cyl(0.052, 0.052, 0.06, 18, { p: [tx, ty + 0.328, tz], c: 0xd2503c, spec: 0.8 });
    b.torus(0.06, 0.012, { p: [tx - 0.07, ty + 0.17, tz], c: 0x3d7f8c, ts: 16, rs: 6, arc: TAU });
    const mx = xc - 0.13, mz = 0.035;
    b.cyl(0.055, 0.052, 0.105, 18, { p: [mx, ty + 0.053, mz], c: 0xfbfbf4, spec: 0.9 });
    b.torus(0.055, 0.008, { p: [mx, ty + 0.106, mz], r: [Math.PI / 2, 0, 0], c: 0x2f62a8, ts: 20, rs: 5, line: 0.3 });
    b.circle(0.049, 18, { p: [mx, ty + 0.096, mz], r: [-Math.PI / 2, 0, 0], c: 0x6a4428, spec: 1 });
    b.torus(0.033, 0.01, { p: [mx - 0.062, ty + 0.055, mz], c: 0xfbfbf4, ts: 14, rs: 5 });
    b.cyl(0.02, 0.02, 0.003, 10, { p: [mx - 0.055, ty + 0.05, mz], r: [0, 0, Math.PI / 2], c: 0x2f62a8, line: 0 });
  }
  // 海图台（左前方，海图夹在板上）
  b.group([xc - 0.42, y0 + 0.74, -w / 2 + 0.25], [-0.02, 0, 0.3], () => {
    b.box(0.44, 0.03, 0.4, { c: 0x9a6c44, bevel: 0.01, spec: 0.3 });
    pics.push({ tex: 'chart', w: 0.36, h: 0.38, m: b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.02, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -Math.PI / 2)), new THREE.Vector3(1, 1, 1))) });
    b.box(0.035, 0.025, 0.16, { p: [0.2, 0.033, 0], c: 0xc9d4d2, spec: 1 });
    b.rod([-0.17, 0.028, 0.08], [0.02, 0.028, -0.1], 0.006, { c: 0xd2503c });
    b.torus(0.04, 0.006, { p: [-0.11, 0.026, -0.1], r: [Math.PI / 2, 0, 0], c: 0xd9b56a, ts: 16, rs: 4 });
  });
  b.rod([xc - 0.42, y0, -w / 2 + 0.25], [xc - 0.42, y0 + 0.74, -w / 2 + 0.25], 0.035, { c: 0x44545a });
  // 潮汐表（左舷后墙，夹板）
  b.group([cx - 0.16, y0 + 1.14, -w / 2 + T / 2 + 0.012], () => {
    b.box(0.27, 0.38, 0.018, { c: 0x9a6c44, bevel: 0.006 });
    pics.push({ tex: 'tide', w: 0.235, h: 0.31, m: b.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.016, 0.012)) });
    b.box(0.1, 0.045, 0.025, { p: [0, 0.17, 0.012], c: 0xc9d4d2, spec: 1 });
    b.cyl(0.008, 0.008, 0.02, 6, { p: [0, 0.215, 0.006], r: [Math.PI / 2, 0, 0], c: 0x6a7478 });
  });
  // 挂钩上的黄色雨衣
  b.group([cx - l / 2 + 0.3, y0 + 1.47, -w / 2 + 0.105], () => {
    const Y = 0xf7c52c, Y2 = 0xe3a81c;
    b.cyl(0.012, 0.012, 0.09, 6, { p: [0, 0.02, -0.04], r: [Math.PI / 2, 0, 0], c: 0x8a9498, spec: 1 });
    b.sphere(0.012, { p: [0, 0.02, 0.008], c: 0x8a9498 });
    b.sphere(0.115, { p: [0, -0.09, 0.0], s: [1, 1.05, 0.55], c: Y, spec: 0.8 });
    b.sphere(0.07, { p: [0, -0.1, 0.038], s: [0.9, 1.1, 0.35], c: 0x9a7418 });
    b.lathe([[0.02, -0.72], [0.2, -0.72], [0.17, -0.55], [0.14, -0.36], [0.125, -0.22], [0.06, -0.15], [0.01, -0.14]], 14, { s: [1, 1, 0.42], p: [0, 0, 0.005], c: Y, spec: 0.8 });
    for (const s of [-1, 1]) {
      b.cyl(0.04, 0.052, 0.4, 10, { p: [s * 0.16, -0.39, 0.015], r: [0, 0, s * 0.2], c: Y, spec: 0.8 });
      b.cyl(0.046, 0.046, 0.03, 10, { p: [s * 0.2, -0.58, 0.015], r: [0, 0, s * 0.2], c: Y2 });
    }
    b.box(0.012, 0.48, 0.012, { p: [0, -0.45, 0.085], c: Y2, line: 0.5 });
    for (let k = 0; k < 4; k++) b.sphere(0.012, { p: [0.022, -0.27 - k * 0.12, 0.09], c: 0x5a4a20, ws: 6, hs: 4 });
    for (const s of [-1, 1]) b.box(0.09, 0.09, 0.012, { p: [s * 0.075, -0.55, 0.075], c: Y2, bevel: 0.004 });
  });
  // 护身符（挂在前窗边）
  b.group([xF - 0.07, y0 + head - 0.01, w * 0.055], () => {
    b.rod([0, 0, 0], [0, -0.11, 0.0], 0.005, { c: 0xf0e8d0, line: 0.2 });
    b.sphere(0.018, { p: [0, -0.112, 0], c: 0xf0c860, ws: 8, hs: 6 });
    b.box(0.02, 0.13, 0.085, { p: [0, -0.19, 0], c: 0xc8433a, bevel: 0.008 });
    pics.push({ tex: 'omamori', w: 0.08, h: 0.12, m: b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(-0.012, -0.19, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1))) });
    pics.push({ tex: 'omamori', w: 0.08, h: 0.12, m: b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0.012, -0.19, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), new THREE.Vector3(1, 1, 1))) });
  });
  // 渔获照片（窗边）
  const photoAt = (px, py, pz, ry, rz, k, pw = 0.17) => {
    const m = b.matrix.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    pics.push({ tex: 'photos', w: pw, h: pw * 0.74, quad: k, m });
  };
  photoAt(cx + 0.2, y0 + 1.7, -w / 2 + T / 2 + 0.008, 0, 0.06, 0);
  photoAt(cx + 0.41, y0 + 1.69, -w / 2 + T / 2 + 0.01, 0, -0.08, 1);
  photoAt(cx + 0.61, y0 + 1.71, -w / 2 + T / 2 + 0.008, 0, 0.03, 2);
  photoAt(cx - 0.5, y0 + 0.82, -w / 2 + T / 2 + 0.01, 0, 0.1, 3, 0.19);
  photoAt(xF - T / 2 - 0.012, y0 + 1.68, -w * 0.3, -Math.PI / 2, -0.07, 1);
  // 贴在窗玻璃角上的渔获照片（两面都印，舱内舱外都能看到）
  const taped = (px, py, pz, ry, tilt, k, pw) => {
    const nx = Math.sin(ry), nz = Math.cos(ry);
    for (const f of [0, 1]) photoAt(px + nx * (f ? -0.003 : 0.003), py, pz + nz * (f ? -0.003 : 0.003), ry + f * Math.PI, f ? -tilt : tilt, k, pw);
    b.box(Math.abs(nz) * 0.05 + 0.008, 0.022, Math.abs(nx) * 0.05 + 0.008, { p: [px, py + pw * 0.37, pz], c: 0xf3e2b0, line: 0.2 });
  };
  taped(xF - 0.016, y0 + head - 0.095, -w / 2 + 0.185, -Math.PI / 2, 0.09, 0, 0.16);
  taped(xF - 0.016, y0 + head - 0.125, -w / 2 + 0.355, -Math.PI / 2, -0.11, 2, 0.14);
  taped(xF - 0.016, y0 + head - 0.095, w / 2 - 0.19, -Math.PI / 2, -0.07, 1, 0.15);
  taped(xF - 0.34, y0 + head - 0.1, -w / 2 + 0.016, 0, 0.08, 3, 0.17);
  // 凳子
  b.cyl(0.14, 0.14, 0.06, 18, { p: [xc - 0.6, y0 + 0.5, w * 0.2], c: 0xc86a4a, spec: 0.3 });
  b.cyl(0.03, 0.04, 0.48, 10, { p: [xc - 0.6, y0 + 0.25, w * 0.2], c: 0x6a7a80, spec: 0.8 });
  b.cyl(0.13, 0.15, 0.03, 16, { p: [xc - 0.6, y0 + 0.02, w * 0.2], c: 0x6a7a80 });
  // 搁板与杂物
  b.box(0.16, 0.025, 0.5, { p: [xB + 0.11, y0 + 0.66, -w * 0.28], c: 0x9a6c44 });
  for (let k = 0; k < 4; k++) b.box(0.11, 0.17 + r() * 0.04, 0.035, { p: [xB + 0.11, y0 + 0.77, -w * 0.28 - 0.16 + k * 0.045], c: [0x3f6a8c, 0xc0503c, 0xe0b040, 0x5a8a64][k], bevel: 0.004 });
  b.box(0.13, 0.11, 0.16, { p: [xB + 0.11, y0 + 0.73, -w * 0.28 + 0.13], c: 0xeceee4, bevel: 0.02 });
  b.box(0.008, 0.03, 0.09, { p: [xB + 0.18, y0 + 0.74, -w * 0.28 + 0.13], c: 0xd2503c });
}

// 舱顶设备：桅杆、天线、雷达罩、号灯
function roofGear(b, o, swayB) {
  const { cx, y0, l, w, h, mast = 1.55, trim } = o;
  const top = y0 + h + 0.086;
  b.cyl(0.028, 0.045, mast, 8, { p: [cx - 0.35, top + mast / 2, 0], c: 0xe8ece8, spec: 0.7 });
  b.rod([cx - 0.35, top + mast * 0.72, -0.42], [cx - 0.35, top + mast * 0.72, 0.42], 0.018, { c: 0xe8ece8, spec: 0.7 });
  b.rod([cx - 0.35, top + mast * 0.5, -0.02], [cx - 0.02, top + 0.02, 0], 0.014, { c: 0xdfe4e2 });
  b.sphere(0.05, { p: [cx - 0.35, top + mast + 0.03, 0], c: 0xfff4c8, emit: 0.7, ws: 8, hs: 6 });
  for (const s of [-1, 1]) {
    b.rod([cx - 0.35, top + mast * 0.72, s * 0.42], [cx - 0.35, top + mast * 0.72 + 0.34, s * 0.42], 0.007, { c: 0x44525a });
    b.rod([cx - l / 2 + 0.02, top, s * (w / 2 - 0.05)], [cx - l / 2 - 0.18, top + 1.7, s * (w / 2 + 0.02)], 0.009, { c: 0x3a4850, r2: 0.004 });
  }
  // 舱顶后段栏杆
  {
    const xa = cx - l / 2 + 0.02, xm = cx - l / 2 + 0.56, hw = w / 2 - 0.03, ry = top + 0.19;
    for (const s of [-1, 1]) {
      for (const px of [xa, xm]) b.rod([px, top - 0.01, s * hw], [px, ry, s * hw], 0.014, { c: 0xc4ced0, spec: 0.9 });
      b.rod([xa, ry, s * hw], [xm, ry, s * hw], 0.018, { c: 0xd4dcde, spec: 0.9 });
    }
    b.rod([xa, ry, -hw], [xa, ry, hw], 0.018, { c: 0xd4dcde, spec: 0.9 });
    b.rod([xa, top - 0.01, 0], [xa, ry, 0], 0.014, { c: 0xc4ced0, spec: 0.9 });
  }
  // 雷达罩
  b.cyl(0.07, 0.1, 0.14, 10, { p: [cx + 0.34, top + 0.07, 0], c: 0xc9d0ce });
  b.cyl(0.27, 0.29, 0.1, 24, { p: [cx + 0.34, top + 0.19, 0], c: 0xf6f8f2, spec: 0.8, wet: 0.5 });
  b.sphere(0.27, { p: [cx + 0.34, top + 0.235, 0], s: [1, 0.34, 1], c: 0xf6f8f2, spec: 0.8, t0: 0, tl: Math.PI / 2, ws: 24, hs: 6, line: 0.5 });
  b.torus(0.283, 0.012, { p: [cx + 0.34, top + 0.19, 0], r: [Math.PI / 2, 0, 0], c: trim, ts: 28, rs: 5, line: 0.3 });
  // 舷灯
  for (const [s, c] of [[1, 0x46d890], [-1, 0xff6a50]]) {
    b.box(0.11, 0.1, 0.09, { p: [cx + l / 2 - 0.05, top + 0.05, s * (w / 2 - 0.04)], c: 0x2c363c, bevel: 0.015 });
    b.sphere(0.035, { p: [cx + l / 2 + 0.015, top + 0.055, s * (w / 2 - 0.04)], c, emit: 0.8, ws: 8, hs: 6 });
  }
  // 喇叭与探照灯
  b.cyl(0.08, 0.025, 0.16, 12, { p: [cx + 0.05, top + 0.09, -w * 0.28], r: [0, 0, -Math.PI / 2], c: 0xdfe4e2, spec: 0.9 });
  b.cyl(0.085, 0.07, 0.1, 14, { p: [cx + l / 2 - 0.22, top + 0.14, w * 0.1], r: [0, 0, -Math.PI / 2 - 0.2], c: 0x3d4e56, spec: 0.8 });
  b.circle(0.07, 14, { p: [cx + l / 2 - 0.167, top + 0.151, w * 0.1], r: [0, Math.PI / 2, 0], c: 0xfff2c0, emit: 0.55 });
  b.rod([cx + l / 2 - 0.22, top, w * 0.1], [cx + l / 2 - 0.22, top + 0.1, w * 0.1], 0.02, { c: 0x3d4e56 });
}

// 遮阳铁架
function awning(b, o) {
  const { x0, x1, w, y, deck, canvas } = o;
  for (const s of [-1, 1]) {
    b.rod([x0, deck, s * w / 2], [x0, y, s * w / 2], 0.022, { c: 0xaab6ba, spec: 0.8 });
    b.rod([x0, y, s * w / 2], [x1, y + 0.04, s * w / 2], 0.022, { c: 0xaab6ba, spec: 0.8 });
    b.rod([x0, y - 0.35, s * w / 2], [x0 + 0.35, y, s * w / 2], 0.012, { c: 0xaab6ba });
  }
  b.rod([x0, y, -w / 2], [x0, y, w / 2], 0.022, { c: 0xaab6ba, spec: 0.8 });
  b.rod([(x0 + x1) / 2, y + 0.02, -w / 2], [(x0 + x1) / 2, y + 0.02, w / 2], 0.014, { c: 0xaab6ba });
  if (canvas) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const u0 = -w / 2 + (w * i) / n, u1 = -w / 2 + (w * (i + 1)) / n;
      const sag = (u) => Math.cos((u / w) * Math.PI) * 0.06;
      b.quad([x0 - 0.04, y + 0.03 + sag(u0), u0], [x0 - 0.04, y + 0.03 + sag(u1), u1], [x1, y + 0.07 + sag(u1), u1], [x1, y + 0.07 + sag(u0), u0], { c: i % 2 ? canvas : 0xe9ecdf, line: 0.5, spec: 0.3, wet: 0.3 });
      b.quad([x0 - 0.04, y + 0.028 + sag(u0), u0], [x1, y + 0.068 + sag(u0), u0], [x1, y + 0.068 + sag(u1), u1], [x0 - 0.04, y + 0.028 + sag(u1), u1], { c: canvas, line: 0 });
      b.box(0.02, 0.09, (w / n) * 0.96, { p: [x0 - 0.05, y - 0.015 + sag((u0 + u1) / 2), (u0 + u1) / 2], c: canvas, line: 0.4 });
    }
  }
}

function lifebuoy(b, p, r = [0, 0, 0]) {
  b.group(p, r, () => {
    const geo = new THREE.TorusGeometry(0.205, 0.058, 12, 40).toNonIndexed();
    geo.computeVertexNormals();
    const pos = geo.getAttribute('position');
    const cols = [];
    for (let i = 0; i < pos.count; i += 3) {
      const mx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, my = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const a = Math.atan2(my, mx);
      const seg = fract((a / TAU) * 4 + 0.06);
      cols.push(seg < 0.3 ? rgb(0xfbfaf4) : rgb(0xf26a2a));
    }
    let k = 0;
    b.add(geo, { colorFn: () => cols[Math.floor(k++ / 3)], spec: 0.6 });
    const rope = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU;
      const rr = 0.272 + Math.abs(Math.sin(a * 2)) * 0.03;
      rope.push([Math.cos(a) * rr, Math.sin(a) * rr, 0]);
    }
    b.tube(rope, 0.009, { c: 0xf3ead2, rs: 4, segs: 48, line: 0.4 });
  });
}

function tireFender(b, x, y, z, topY) {
  b.torus(0.165, 0.078, { p: [x, y, z], c: 0x2b2f32, rs: 9, ts: 20, spec: 0.25 });
  b.torus(0.165, 0.083, { p: [x, y, z], c: 0x1f2225, rs: 3, ts: 20, s: [1, 1, 0.55], line: 0.5 });
  b.rod([x, y + 0.2, z], [x, topY, z - Math.sign(z) * 0.07], 0.016, { c: ORANGE_ROPE });
}

function cleat(b, x, y, z) {
  b.cyl(0.02, 0.026, 0.07, 6, { p: [x, y + 0.035, z], c: 0x49555a, spec: 0.8 });
  b.rod([x - 0.09, y + 0.08, z], [x + 0.09, y + 0.08, z], 0.022, { c: 0x49555a, spec: 0.8 });
}

function deckClutter(b, H, deckY, seed, o = {}) {
  const r = rng(seed);
  // 盘好的缆绳
  const coil = (x, z, col) => {
    for (let k = 0; k < 4; k++) b.torus(0.19 - k * 0.012, 0.026, { p: [x + r.range(-0.02, 0.02), deckY + 0.03 + k * 0.035, z + r.range(-0.02, 0.02)], r: [Math.PI / 2, 0, r()], c: col, ts: 22, rs: 5, line: 0.5 });
  };
  coil(o.coilX ?? H.L * 0.27, 0.22, 0xe8dcb8);
  // 鱼舱盖
  b.box(0.62, 0.13, 0.66, { p: [o.hatchX ?? H.L * 0.13, deckY + 0.07, -0.08], c: 0xd5ddd8, bevel: 0.03, spec: 0.5, wet: 0.4 });
  b.box(0.5, 0.03, 0.54, { p: [o.hatchX ?? H.L * 0.13, deckY + 0.145, -0.08], c: 0xbcc8c4, bevel: 0.008 });
  b.torus(0.05, 0.012, { p: [(o.hatchX ?? H.L * 0.13) + 0.18, deckY + 0.165, -0.08], r: [Math.PI / 2, 0, 0], c: 0x8a5a3c, ts: 14, rs: 5 });
  // 桶
  const bx = o.bucketX ?? -H.L * 0.34;
  b.cyl(0.14, 0.11, 0.24, 14, { p: [bx, deckY + 0.12, o.bucketZ ?? 0.42], c: 0x3f88c4, spec: 0.5, open: false });
  b.torus(0.14, 0.012, { p: [bx, deckY + 0.24, o.bucketZ ?? 0.42], r: [Math.PI / 2, 0, 0], c: 0x2f6a9c, ts: 18, rs: 5 });
  b.torus(0.13, 0.007, { p: [bx, deckY + 0.25, o.bucketZ ?? 0.42], r: [0.35, 0, 0], c: 0x9aa4a4, ts: 18, rs: 4, arc: Math.PI });
}

function bowRail(b, H) {
  for (const side of [1, -1]) {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const s = 0.7 + (k / 8) * 0.295;
      const h = H.sheer(s);
      pts.push([H.xAt(s, h), h + 0.34, side * Math.max(H.halfBeam(s) - 0.06, 0.02)]);
      if (k % 2 === 0) b.rod([H.xAt(s, h), h, side * Math.max(H.halfBeam(s) - 0.06, 0.02)], pts[pts.length - 1], 0.016, { c: 0xc4ced0, spec: 0.9 });
    }
    b.tube(pts, 0.022, { c: 0xd4dcde, spec: 0.9, segs: 24, rs: 6 });
  }
  const h = H.sheer(1);
  b.rod([H.xAt(1, h) - 0.02, h + 0.34, -0.03], [H.xAt(1, h) - 0.02, h + 0.34, 0.03], 0.022, { c: 0xd4dcde });
  // 船首锚
  b.group([H.xAt(0.99, h) - 0.16, h + 0.07, 0.0], [0, 0, -0.1], () => {
    b.rod([-0.18, 0, 0], [0.2, 0, 0], 0.022, { c: 0x3d4448, spec: 0.5 });
    b.torus(0.11, 0.024, { p: [0.2, -0.02, 0], r: [Math.PI / 2, 0, 0], c: 0x3d4448, arc: Math.PI, ts: 12, rs: 6 });
    b.torus(0.035, 0.01, { p: [-0.21, 0, 0], c: 0x3d4448, ts: 12, rs: 5 });
  });
}

// ───────────────────────── Boat 类 ─────────────────────────
const picTexCache = {};
function picTex(name) {
  if (!picTexCache[name]) picTexCache[name] = { chart: TX.chart, tide: TX.tideTable, omamori: TX.omamori, photos: TX.photos }[name]();
  return picTexCache[name];
}

function buildBoat(spec) {
  const H = hullShape(spec);
  const group = new THREE.Group();
  const b = new Builder();
  const glass = new Builder();
  const ceil = new Builder();
  const screens = [];
  const pics = [];
  group.add(hullMesh(H, TX.hullTexture(spec.name, spec.seed, spec.tex)));
  const deckY = deckAndGunwale(b, H, spec.colors);
  const parts = { b, glass, ceil, screens, pics };
  const cleatBow = [H.xAt(0.9, H.sheer(0.9)), H.sheer(0.9), 0];
  const cleatStern = [H.xAt(0.05, H.sheer(0.05)) + 0.05, H.sheer(0.05), 0];
  for (const side of [1, -1]) {
    cleat(b, cleatBow[0], H.sheer(0.9), side * (H.halfBeam(0.9) - 0.06));
    cleat(b, cleatStern[0], H.sheer(0.05), side * (H.halfBeam(0.05) - 0.08));
  }
  let roof = null;
  if (spec.house) {
    const o = { ...spec.house, y: deckY, color: spec.house.color ?? 0xf3f5ee, trim: spec.colors.trim, seed: spec.seed + 7 };
    wheelhouse(parts, o);
    roofGear(b, { ...o, y0: deckY });
    roof = { x0: o.cx - o.l / 2 - 0.15, x1: o.cx + o.l / 2 + 0.25, w: o.w / 2 + 0.15, y: deckY + o.h + 0.09 };
    // 两舷舱壁各挂一只，从港里和堤岸上都看得见
    lifebuoy(b, [o.cx - o.l / 2 + 0.34, deckY + 0.5, o.w / 2 + 0.09]);
    lifebuoy(b, [o.cx - o.l / 2 + 0.34, deckY + 0.5, -o.w / 2 - 0.09], [0, Math.PI, 0]);
    // 舱壁锈迹
    for (const [dx, dy, ww, hh] of [[0.35, 0.3, 0.05, 0.3], [-0.55, 0.2, 0.03, 0.22], [0.62, 0.55, 0.025, 0.2]]) {
      for (const side of [1, -1]) b.box(ww, hh, 0.006, { p: [o.cx + dx * o.l * 0.6, deckY + dy, side * (o.w / 2 + 0.031)], c: 0xc99468, line: 0.0 });
    }
    if (spec.awning) awning(b, { x0: o.cx - o.l / 2 - spec.awning.len, x1: o.cx - o.l / 2 - 0.1, w: o.w - 0.05, y: deckY + o.h - 0.02, deck: deckY, canvas: spec.awning.canvas });
    deckClutter(b, H, deckY, spec.seed + 3, spec.clutter);
    bowRail(b, H);
  }
  if (spec.extra) spec.extra(parts, H, deckY);
  // 护舷轮胎与侧挂
  for (const [s, side] of spec.fenders) tireFender(b, H.xAt(s, 0.2), 0.2, side * (H.halfBeam(s) + 0.085), H.sheer(s));
  group.add(b.mesh(toonMaterial({ double: false }), { dynamic: true }));
  if (!glass.empty) {
    const gm = new THREE.Mesh(glass.geometry(), glassMaterial({ alpha: 0.075 }));
    gm.layers.set(1);
    gm.renderOrder = 6;
    group.add(gm);
  }
  if (!ceil.empty) group.add(ceil.mesh(toonMaterial({ ceiling: true }), { dynamic: true }));
  // 屏幕
  for (const s of screens) {
    const geo = s.circle ? new THREE.CircleGeometry(s.w / 2, 40) : new THREE.PlaneGeometry(s.w, s.h);
    const m = new THREE.Mesh(geo, screenMaterial(s.type, spec.seed % 7));
    s.m.decompose(m.position, m.quaternion, m.scale);
    group.add(m);
  }
  // 贴纸类小图
  const byTex = {};
  for (const p of pics) (byTex[p.tex] ||= []).push(p);
  for (const [name, list] of Object.entries(byTex)) {
    const pb = new Builder();
    for (const p of list) {
      const geo = new THREE.PlaneGeometry(p.w, p.h);
      if (p.quad !== undefined) {
        const uv = geo.getAttribute('uv');
        const ox = (p.quad % 2) * 0.5 + 0.035, oy = (p.quad < 2 ? 0.5 : 0) + 0.04;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ox + uv.getX(i) * 0.43, oy + uv.getY(i) * 0.42);
      }
      pb.add(geo, { m: p.m, c: 0xffffff, line: 0.5, emit: 0.12 });
    }
    group.add(pb.mesh(toonMaterial({ map: picTex(name) }), { dynamic: true }));
  }
  group.traverse((o) => {
    if (o.isMesh && o.layers.mask === 1) o.userData.castShadow = true;
  });
  return { group, H, deckY, cleatBow, cleatStern, roof };
}

// 敞开式小船的额外内容
function openBoatExtras({ b }, H, deckY) {
  for (const x of [-0.9, 0.35]) {
    const s = (x + H.L / 2) / H.L;
    b.box(0.3, 0.06, H.halfBeam(s) * 2 - 0.1, { p: [x, deckY + 0.3, 0], c: 0x9a7452, bevel: 0.015, spec: 0.4, wet: 0.4 });
    for (const z of [-0.3, 0.3]) b.box(0.08, 0.28, 0.06, { p: [x, deckY + 0.14, z], c: 0x7a5a40 });
  }
  // 舷外机
  const xs = H.xAt(0, H.sheer(0)) - 0.02;
  b.box(0.3, 0.34, 0.24, { p: [xs - 0.14, H.sheer(0) + 0.16, 0], c: 0x3c6e8a, bevel: 0.08, spec: 0.8 });
  b.box(0.32, 0.06, 0.26, { p: [xs - 0.14, H.sheer(0) + 0.0, 0], c: 0x2c3c46, bevel: 0.02 });
  b.cyl(0.045, 0.055, 0.85, 10, { p: [xs - 0.13, H.sheer(0) - 0.42, 0], c: 0x4a5a62, spec: 0.6 });
  b.rod([xs - 0.02, H.sheer(0) + 0.14, 0.05], [xs + 0.42, H.sheer(0) + 0.3, 0.14], 0.024, { c: 0x2c3c46 });
  // 桨
  b.rod([-1.2, deckY + 0.36, -0.52], [1.25, deckY + 0.4, -0.45], 0.026, { c: 0xc69a68 });
  b.box(0.46, 0.035, 0.14, { p: [1.42, deckY + 0.4, -0.445], c: 0xc69a68, bevel: 0.012 });
  // 渔网堆与浮子
  const r = rng(907);
  for (let i = 0; i < 40; i++) b.torus(r.range(0.07, 0.15), 0.008, { p: [1.0 + r.range(-0.25, 0.3), deckY + r.range(0.02, 0.18), r.range(-0.25, 0.3)], r: [r() * 3, r() * 3, 0], c: r.pick([0x3d8a78, 0x4a9c8c, 0x2f6e66]), ts: 10, rs: 3, line: 0.0 });
  for (let i = 0; i < 6; i++) b.sphere(0.06, { p: [1.0 + r.range(-0.25, 0.3), deckY + 0.16, r.range(-0.25, 0.3)], c: i % 2 ? 0xf07030 : 0xf2efe4, spec: 0.8, ws: 10, hs: 8 });
  // 保温箱与桶
  b.box(0.5, 0.3, 0.36, { p: [-0.35, deckY + 0.16, 0.2], c: 0xf2f4ee, bevel: 0.04, spec: 0.6 });
  b.box(0.52, 0.07, 0.38, { p: [-0.35, deckY + 0.34, 0.2], c: 0x4a94c8, bevel: 0.02, spec: 0.6 });
  b.cyl(0.13, 0.1, 0.22, 12, { p: [-1.35, deckY + 0.11, 0.28], c: 0xd86a4a, spec: 0.4 });
  // 小旗杆
  b.rod([xs + 0.15, deckY, -0.48], [xs + 0.05, deckY + 1.35, -0.5], 0.014, { c: 0xc4ced0 });
}

// ───────────────────────── 缆绳 ─────────────────────────
class DynRope {
  constructor(seg, radius, material) {
    this.seg = seg;
    this.radius = radius;
    this.rad = 6;
    const R = this.rad + 1;
    const n = (seg + 1) * R;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    const col = new Float32Array(n * 3), fx = new Float32Array(n * 4), sway = new Float32Array(n * 2);
    const c = rgb(ORANGE_ROPE);
    for (let i = 0; i < n; i++) {
      col.set(c, i * 3);
      fx.set([0, 0, 0.75, 0], i * 4);
    }
    const idx = [];
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < this.rad; j++) {
        const a = i * R + j, b = (i + 1) * R + j, cc = (i + 1) * R + j + 1, d = i * R + j + 1;
        idx.push(a, d, b, d, cc, b);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4));
    g.setAttribute('aSway', new THREE.BufferAttribute(sway, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.userData.castShadow = true;
    this.curve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)], false, 'centripetal');
  }
  update(points) {
    this.curve.points = points;
    this.curve.updateArcLengths();
    const seg = this.seg, R = this.rad + 1;
    const p = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), bn = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let len = 0;
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      this.curve.getPoint(i / seg, p);
      this.curve.getTangent(clamp(i / seg, 0.001, 0.999), t);
      if (i === 0) {
        n.crossVectors(t, up);
        if (n.lengthSq() < 1e-4) n.set(1, 0, 0);
      }
      bn.crossVectors(t, n).normalize();
      n.crossVectors(bn, t).normalize();
      if (prev) len += p.distanceTo(prev);
      prev = prev || new THREE.Vector3();
      prev.copy(p);
      for (let j = 0; j < R; j++) {
        const a = (j / this.rad) * TAU;
        const cx = Math.cos(a), sx = Math.sin(a);
        const nx = n.x * cx + bn.x * sx, ny = n.y * cx + bn.y * sx, nz = n.z * cx + bn.z * sx;
        const k = (i * R + j);
        this.pos[k * 3] = p.x + nx * this.radius;
        this.pos[k * 3 + 1] = p.y + ny * this.radius;
        this.pos[k * 3 + 2] = p.z + nz * this.radius;
        this.nor[k * 3] = nx;
        this.nor[k * 3 + 1] = ny;
        this.nor[k * 3 + 2] = nz;
        this.uv[k * 2] = len * 1.2;
        this.uv[k * 2 + 1] = j / this.rad;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
  }
}

// ───────────────────────── 航迹 ─────────────────────────
class Wake {
  constructor() {
    this.K = 90;
    const rows = 3; // 左臂、尾流、右臂
    const n = rows * this.K * 2;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.data = new Float32Array(n * 4); // 横向(-1..1), 年龄, 强度, 类型
    const idx = [];
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < this.K - 1; i++) {
        const a = (r * this.K + i) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: pickU('uTime', 'uSunDir', 'uWind', 'uGust', 'uCloud', 'uCloudDir', 'uDark', 'uRain'),
      vertexShader: /* glsl */ `
        attribute vec4 aData; varying vec4 vD; varying vec3 vW;
        void main(){ vD = aData; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        layout(location = 0) out highp vec4 oColor;
        varying vec4 vD; varying vec3 vW;
        ${NOISE}
        ${ENV}
        void main(){
          float side = vD.x, age = vD.y, k = vD.z, type = vD.w;
          float n = vnoise(vW.xz * 4.2 + vec2(uTime * 0.6, -uTime * 0.4)) * 0.62 + vnoise(vW.xz * 11.0 - uTime * 0.9) * 0.38;
          float a;
          vec3 col = vec3(0.97, 1.0, 1.0);
          if (type < 0.5) {
            // 尾流翻涌
            float fade = 1.0 - smoothstep(0.0, 6.5, age);
            float th = 0.30 + age * 0.06 + abs(side) * 0.28;
            a = smoothstep(th, th + 0.04, n) * fade;
            float a2 = (1.0 - smoothstep(0.5, 0.95, abs(side))) * (1.0 - smoothstep(2.0, 13.0, age)) * 0.34;
            col = mix(vec3(0.68, 0.93, 0.92), col, step(0.3, a));
            a = max(a * 0.95, a2);
          } else {
            // 扇形浪线
            float fade = 1.0 - smoothstep(3.0, 14.0, age);
            float line = 1.0 - smoothstep(0.35, 0.55, abs(side + (vnoise(vW.xz * 2.0) - 0.5) * 0.8));
            a = line * smoothstep(0.28 + age * 0.028, 0.33 + age * 0.028, n) * fade;
            float line2 = (1.0 - smoothstep(0.12, 0.2, abs(side + 0.72))) * fade * 0.5;
            col = mix(col, vec3(0.16, 0.45, 0.55), line2 > a ? 1.0 : 0.0);
            a = max(a, line2 * 0.7);
          }
          a *= k;
          if (a < 0.02) discard;
          col *= mix(vec3(1.0), vec3(0.65, 0.73, 0.9), uDark);
          col *= 1.0 - cloudShade(vW.xz) * 0.12;
          oColor = vec4(col, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }
  update(tau) {
    if (tau < 0.5 || tau > VOYAGE_DUR + 13) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const pose = {};
    const K = this.K;
    for (let i = 0; i < K; i++) {
      const age = (i / (K - 1)) * 14;
      const tt = tau - age;
      voyagePose(clamp(tt, 0, VOYAGE_DUR), pose);
      const k = tt <= 0.3 || tt >= VOYAGE_DUR ? 0 : clamp((pose.speed - 0.25) / 1.2, 0, 1);
      const fx = Math.cos(pose.heading), fz = -Math.sin(pose.heading);
      const sx = -fz, sz = fx;
      const stern = 2.55;
      const bx = pose.x - fx * stern, bz = pose.z - fz * stern;
      const rows = [
        { off: -(0.85 + age * 0.3), hw: 0.2 + age * 0.05, type: 1, flip: -1, x: pose.x - fx * 0.8, z: pose.z - fz * 0.8 },
        { off: 0, hw: 0.55 + age * 0.13, type: 0, flip: 1, x: bx, z: bz },
        { off: 0.85 + age * 0.3, hw: 0.2 + age * 0.05, type: 1, flip: 1, x: pose.x - fx * 0.8, z: pose.z - fz * 0.8 },
      ];
      for (let r = 0; r < 3; r++) {
        const R = rows[r];
        for (let e = 0; e < 2; e++) {
          const s = e ? 1 : -1;
          const v = (r * K + i) * 2 + e;
          const off = R.off + s * R.hw;
          this.pos[v * 3] = clamp(R.x + sx * off, -4.9, 17.9);
          this.pos[v * 3 + 1] = 0.045 + r * 0.002;
          this.pos[v * 3 + 2] = clamp(R.z + sz * off, -17.9, 3.95);
          this.data[v * 4] = s * R.flip;
          this.data[v * 4 + 1] = age;
          this.data[v * 4 + 2] = k;
          this.data[v * 4 + 3] = R.type;
        }
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aData.needsUpdate = true;
  }
}

// ───────────────────────── 整个泊位 ─────────────────────────
export function buildBoats(scene, reg) {
  const specs = [
    {
      id: 'C', bump: 0.27, name: '汐風丸', seed: 1101, L: 5.8, B: 2.16, D: 0.68, draft: 0.36, x: 0.0, z: 2.45, ry: 0,
      tex: { band: '#2f7fa8', band2: '#2c5f70', reg: 'SM3-20418' },
      colors: { deck: 0xc7d6d0, deck2: 0xbccbc6, trim: 0x2f86a0 },
      house: { cx: -0.55, l: 1.8, w: 1.54, h: 1.86 },
      awning: { len: 0.95, canvas: 0x3f8fa8 },
      fenders: [[0.16, 1], [0.42, 1], [0.9, 1], [0.34, -1]],
    },
    {
      id: 'D', bump: 0.34, name: '白鷺丸', seed: 1201, L: 5.6, B: 2.2, D: 0.72, draft: 0.38, x: BERTH_D.x, z: BERTH_D.z, ry: 0,
      tex: { band: '#e0662f', band2: '#a94436', reg: 'SM2-11052' },
      colors: { deck: 0xd8cfb4, deck2: 0xcdc3a8, trim: 0xd9603a },
      house: { cx: -0.6, l: 1.76, w: 1.56, h: 1.88 },
      awning: { len: 0.92, canvas: null },
      fenders: [[0.18, 1], [0.45, 1], [0.44, -1], [0.16, -1]],
      clutter: { bucketZ: -0.5 },
    },
    {
      id: 'A', bump: -0.15, name: '第三かもめ丸', seed: 1301, L: 6.3, B: 2.2, D: 0.66, draft: 0.35, x: -3.55, z: -2.0, ry: Math.PI / 2,
      tex: { band: '#3a8a72', band2: '#2d4f74', reg: 'SM3-07731' },
      colors: { deck: 0xc9ccc0, deck2: 0xbec2b6, trim: 0x3a8a72 },
      house: { cx: -0.25, l: 1.82, w: 1.56, h: 1.86 },
      awning: { len: 1.5, canvas: null },
      fenders: [[0.16, -1], [0.44, -1], [0.9, -1], [0.4, 1]],
      clutter: { hatchX: 1.35, coilX: 2.1, bucketX: -2.3, bucketZ: -0.55 },
      extra: ({ b }, H, deckY) => {
        // 游钓船：钓竿与竿架、钓箱
        for (const [x, z, a] of [[-2.55, 0.86, 0.45], [-1.85, 0.93, 0.3], [-2.55, -0.86, -0.4]]) {
          b.cyl(0.035, 0.035, 0.22, 8, { p: [x, H.D + 0.08, z], r: [a, 0, 0.1], c: 0x49555a });
          b.rod([x, H.D + 0.1, z], [x - 0.35, H.D + 1.75, z + a * 1.2], 0.014, { c: 0x2c3438, r2: 0.004 });
          b.cyl(0.045, 0.045, 0.05, 10, { p: [x - 0.04, H.D + 0.3, z + a * 0.12], r: [Math.PI / 2, 0, 0], c: 0xc9d2d6, spec: 1 });
        }
        b.box(0.6, 0.34, 0.34, { p: [-2.45, deckY + 0.18, 0.1], c: 0x4a94c8, bevel: 0.05, spec: 0.6 });
        b.box(0.62, 0.08, 0.36, { p: [-2.45, deckY + 0.39, 0.1], c: 0xf2f4ee, bevel: 0.025, spec: 0.6 });
      },
    },
    {
      id: 'B', bump: -0.17, name: '汐見三号', seed: 1401, L: 4.1, B: 1.56, D: 0.5, draft: 0.26, x: -3.85, z: -7.35, ry: Math.PI / 2,
      tex: { band: '#2f86a0', band2: '#486a86', reg: 'SM3-55120' },
      colors: { deck: 0x9fc4c0, deck2: 0x94b9b6, trim: 0x2f6f96 },
      house: null,
      extra: openBoatExtras,
      fenders: [[0.16, -1], [0.42, -1]],
    },
  ];

  const ropeMat = toonMaterial({ rope: true });
  const boats = specs.map((spec, i) => {
    const boat = buildBoat(spec);
    boat.spec = spec;
    boat.id = spec.id;
    boat.phase = i * 1.93 + 0.4;
    boat.arrivals = wakeArrivals(spec.x, spec.z);
    scene.add(boat.group);
    return boat;
  });

  // 缆绳：系船柱 → 岸沿 → 入水 → 船上缆桩
  const lines = [
    { boat: 0, cleat: 'cleatBow', side: 1, bollard: [2.75, 4.65], edge: [2.8, 3.9] },
    { boat: 0, cleat: 'cleatStern', side: 1, bollard: [-3.6, 4.65], edge: [-3.45, 3.9] },
    { boat: 1, cleat: 'cleatStern', side: 1, bollard: [7.3, 4.65], edge: [7.2, 3.9] },
    { boat: 1, cleat: 'cleatBow', side: 1, bollard: [10.3, 4.65], edge: [10.4, 3.9] },
    { boat: 2, cleat: 'cleatBow', side: -1, bollard: [-5.65, -4.6], edge: [-4.9, -4.6] },
    { boat: 2, cleat: 'cleatStern', side: -1, bollard: [-5.65, 2.6], edge: [-4.9, 2.45] },
    { boat: 3, cleat: 'cleatBow', side: -1, bollard: [-5.65, -8.9], edge: [-4.9, -8.9] },
    { boat: 3, cleat: 'cleatStern', side: -1, bollard: [-5.65, -4.6], edge: [-4.9, -4.75] },
  ];
  for (const L of lines) {
    L.rope = new DynRope(46, 0.048, ropeMat);
    scene.add(L.rope.mesh);
  }
  const wake = new Wake();
  scene.add(wake.mesh);

  // 缆桩上随船移动的滴水点
  for (const boat of boats) {
    const H = boat.H;
    const list = [];
    for (const [s, side] of [[0.3, 1], [0.62, -1], [0.82, 1]]) list.push({ boat, local: new THREE.Vector3(H.xAt(s, H.sheer(s)), H.sheer(s) - 0.02, side * (H.halfBeam(s) + 0.01)), floor: 0, period: 2.1 + s * 2.3, phase: s * 3.1 + boat.phase });
    if (boat.roof) {
      list.push({ boat, local: new THREE.Vector3(boat.roof.x1 - 0.05, boat.roof.y - 0.06, boat.roof.w - 0.02), floor: boat.deckY, period: 2.7, phase: boat.phase });
      list.push({ boat, local: new THREE.Vector3(boat.roof.x0 + 0.05, boat.roof.y - 0.06, -boat.roof.w + 0.02), floor: boat.deckY, period: 3.9, phase: boat.phase * 2 });
    }
    reg.boatDrips.push(...list);
    // 舱顶与舷缘上的雨珠（随船）
    const beads = [];
    const r = rng(boat.spec.seed + 11);
    if (boat.roof) for (let k = 0; k < 90; k++) beads.push([r.range(boat.roof.x0 + 0.05, boat.roof.x1 - 0.05), boat.roof.y + 0.004, r.range(-boat.roof.w + 0.05, boat.roof.w - 0.05)]);
    for (let k = 0; k < 46; k++) {
      const s = r.range(0.04, 0.96), side = r.sign();
      beads.push([H.xAt(s, H.sheer(s)) , H.sheer(s) + 0.062, side * (H.halfBeam(s) - 0.02 + r.range(-0.02, 0.02))]);
    }
    reg.boatBeads.push({ boat, pts: beads });
  }

  const tmp = new THREE.Vector3();
  const api = {
    boats,
    state: boats.map((b) => ({ x: b.spec.x, z: b.spec.z, heading: b.spec.ry, hl: b.spec.L / 2, hw: b.spec.B / 2 })),
    voyageTau: -1,
    update(t, env) {
      let tau = -1;
      for (const t0 of env.voyages) if (t >= t0 && t < t0 + VOYAGE_DUR + 13) tau = t - t0;
      api.voyageTau = tau;
      boats.forEach((boat, i) => {
        const sp = boat.spec, ph = boat.phase;
        const g = env.gustAt(sp.x, sp.z, t);
        const wk = wakeSignal(boat.arrivals, env.voyages, t);
        let x = sp.x, z = sp.z, heading = sp.ry;
        let roll = 0.022 * Math.sin((t * TAU) / (4.1 + i * 0.63) + ph) + g * 0.028 * Math.sin(t * 2.6 + ph);
        let pitch = 0.009 * Math.sin((t * TAU) / (5.3 + i * 0.41) + ph * 1.7);
        let heave = 0.022 * Math.sin((t * TAU) / (3.4 + i * 0.37) + ph * 2.3);
        // 缆绳松紧引起的横向漂移
        const drift = 0.075 * Math.sin((t * TAU) / (9.5 + i * 1.3) + ph) + 0.035 * Math.sin((t * TAU) / (5.7 + i) + ph * 3) - g * 0.05;
        const yaw = 0.008 * Math.sin((t * TAU) / (7.7 + i) + ph);
        let moving = 0;
        if (sp.id === 'D' && tau >= 0 && tau <= VOYAGE_DUR) {
          const pose = voyagePose(tau);
          x = pose.x;
          z = pose.z;
          heading = pose.heading;
          moving = clamp(pose.speed / 1.2, 0, 1);
          roll += -clamp(pose.turn * 2.2, -0.09, 0.09) * moving + 0.012 * Math.sin(t * 5.1) * moving;
          pitch += 0.035 * moving + 0.008 * Math.sin(t * 6.3) * moving;
          heave += 0.012 * Math.sin(t * 7.0) * moving;
        }
        const own = sp.id === 'D' && tau >= 0 && tau <= VOYAGE_DUR ? 0 : 1;
        roll += wk * 0.11 * own;
        heave += wk * 0.09 * own;
        pitch += wk * 0.04 * own;
        // 每隔十几秒被水流推向岸边，护舷轮胎轻撞岸壁后弹开（各船周期错开）
        const bs = fract((t + ph * 2.9) / (13.5 + i * 3.1)) * (13.5 + i * 3.1);
        const after = bs - 1.9;
        const bump = after < 0 ? (bs / 1.9) * (bs / 1.9) : Math.exp(-after * 1.3) * Math.cos(after * 2.1);
        const push = own * bump;
        if (after > 0) roll += own * 0.024 * Math.exp(-after * 2.6) * Math.sin(after * 8.5) * Math.sign(sp.bump);
        const lat = (own ? drift : drift * (1 - moving)) * (1 - Math.abs(push)) + sp.bump * push;
        const latAxis = [Math.sin(sp.ry), Math.cos(sp.ry)];
        boat.group.position.set(x + latAxis[0] * lat * (1 - moving), heave, z + latAxis[1] * lat * (1 - moving));
        boat.group.rotation.set(roll, heading + yaw * (1 - moving), pitch, 'YXZ');
        boat.group.updateMatrixWorld(true);
        const st = api.state[i];
        st.x = boat.group.position.x;
        st.z = boat.group.position.z;
        st.heading = heading;
        st.moving = moving;
      });
      // 缆绳
      for (const L of lines) {
        const boat = boats[L.boat];
        const away = L.boat === 1 && tau >= 0.4 && tau <= VOYAGE_DUR - 0.6;
        L.rope.mesh.visible = !away;
        if (away) continue;
        const c = boat[L.cleat];
        const hb = boat.H.halfBeam(L.cleat === 'cleatBow' ? 0.9 : 0.05) - 0.06;
        tmp.set(c[0], c[1] + 0.09, L.side * hb);
        const cleatW = boat.group.localToWorld(tmp.clone());
        const [bx, bz] = L.bollard, [ex, ez] = L.edge;
        const dx = ex - bx, dz = ez - bz;
        const dl = Math.hypot(dx, dz);
        const A = new THREE.Vector3(bx + (dx / dl) * 0.2, QUAY_Y + 0.27, bz + (dz / dl) * 0.2);
        const E = new THREE.Vector3(ex - (dx / dl) * 0.1, QUAY_Y + 0.045, ez - (dz / dl) * 0.1);
        const E2 = new THREE.Vector3(ex + (dx / dl) * 0.07, QUAY_Y - 0.16, ez + (dz / dl) * 0.07);
        // 越紧越高于水面
        const rest = Math.hypot(boat.spec.x - ex, boat.spec.z - ez);
        const now = Math.hypot(boat.group.position.x - ex, boat.group.position.z - ez);
        const tension = clamp((now - rest) * 5 + 0.3 * Math.sin(t * 0.9 + L.boat * 2 + (L.cleat === 'cleatBow' ? 1 : 0)), -1, 1);
        const dipY = -0.21 + tension * 0.2;   // 松时垂入水中，绷紧时刚好提出水面
        const mid = new THREE.Vector3().lerpVectors(E2, cleatW, 0.52);
        mid.y = dipY;
        const m1 = new THREE.Vector3().lerpVectors(E2, mid, 0.45);
        m1.y = lerp(E2.y, mid.y, 0.72);
        const m2 = new THREE.Vector3().lerpVectors(mid, cleatW, 0.62);
        m2.y = lerp(mid.y, cleatW.y, 0.4);
        L.rope.update([A, E, E2, m1, mid, m2, cleatW]);
      }
      wake.update(tau);
    },
    // 供雨幕剔除：舱顶包围盒（世界坐标）
    roofs() {
      return boats.filter((b) => b.roof).map((b) => ({ boat: b, roof: b.roof }));
    },
  };
  return api;
}
