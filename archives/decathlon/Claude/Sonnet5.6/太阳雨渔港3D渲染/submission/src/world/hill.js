// 底座远端一角的山坡：石垣、瓦顶民家、绿树、石阶与小鸟居
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { rng, rgb, mixRgb, vnoise, fbm, smooth, clamp, lerp } from '../core/util.js';
import { QUAY_Y } from '../config.js';

const HOUSES = [
  { x: -15.3, z: -15.6, y: 4.55, w: 3.3, d: 2.3, h: 1.7, ry: 0.18, roof: 0x4a6272, wall: 0xf2ead6, laundry: false },
  { x: -10.9, z: -16.0, y: 4.0, w: 2.7, d: 2.0, h: 1.5, ry: -0.12, roof: 0x9a5a48, wall: 0xe9e4d2, laundry: false },
  { x: -13.3, z: -13.0, y: 2.95, w: 2.8, d: 1.9, h: 1.45, ry: 0.06, roof: 0x55707c, wall: 0xd9c8a4, laundry: true },
  { x: -8.1, z: -14.6, y: 2.95, w: 2.2, d: 1.8, h: 1.35, ry: -0.3, roof: 0x3f5662, wall: 0xf4efe0, laundry: false },
];

function baseHeight(x, z) {
  const u = clamp((x + 18) / 13, 0, 1);
  const v = clamp((-11 - z) / 7, 0, 1);
  let h = 2.3 + 2.9 * smooth(0.05, 1.0, v) * (1 - u * 0.55) + 0.55 * (1 - u) * v;
  h -= 0.45 * smooth(0.7, 1.0, u);
  h += (fbm(x * 0.55, z * 0.55, 3) - 0.45) * 0.55 * smooth(0, 0.2, v);
  return h;
}

export function hillHeight(x, z) {
  if (z > -11 || x > -5) return QUAY_Y;
  let h = baseHeight(x, z);
  for (const H of HOUSES) {
    const d = Math.max(Math.abs(x - H.x) - H.w / 2 - 0.15, Math.abs(z - H.z) - H.d / 2 - 0.2, 0);
    h = lerp(h, H.y, 1 - smooth(0, 0.6, d));
  }
  // 石阶通道
  const path = Math.abs(x + 9.6);
  if (path < 0.9) {
    const v = clamp((-11 - z) / 3.2, 0, 1);
    h = lerp(h, 1.9 + v * 1.7, 1 - smooth(0.5, 0.9, path));
  }
  return h;
}

function gableRoof(b, w, d, rise, color, r) {
  const over = 0.28;
  const hw = w / 2 + over, hd = d / 2 + over;
  const slopeLen = Math.hypot(hd, rise);
  const ang = Math.atan2(rise, hd);
  const dark = mixRgb(rgb(color), [0, 0, 0], 0.22);
  const light = mixRgb(rgb(color), [1, 1, 1], 0.14);
  for (const side of [1, -1]) {
    // 屋面板
    b.group([0, rise / 2, side * hd / 2], [side * ang, 0, 0], () => {
      b.box(hw * 2, 0.08, slopeLen, { c: dark, line: 0.9 });
      // 筒瓦
      const n = Math.floor((hw * 2) / 0.19);
      for (let i = 0; i <= n; i++) {
        const x = -hw + 0.06 + (i * (hw * 2 - 0.12)) / n;
        b.cyl(0.052, 0.052, slopeLen - 0.02, 7, { p: [x, 0.045, 0], r: [Math.PI / 2, 0, 0], c: r() < 0.12 ? light : color, spec: 0.55, wet: 0.4, line: 0.55 });
        b.sphere(0.06, { p: [x, 0.05, side * (slopeLen / 2 - 0.02)], c: dark, ws: 7, hs: 5, line: 0.4 });
      }
      for (let k = 1; k < 5; k++) {
        b.box(hw * 2, 0.022, 0.03, { p: [0, 0.095, -slopeLen / 2 + (k * slopeLen) / 5], c: dark, line: 0.2 });
      }
    });
  }
  b.cyl(0.11, 0.11, hw * 2 + 0.06, 10, { p: [0, rise + 0.07, 0], r: [0, 0, Math.PI / 2], c: dark, spec: 0.5 });
  for (const s of [1, -1]) b.box(0.12, 0.26, 0.26, { p: [s * (hw + 0.02), rise + 0.1, 0], c: dark, bevel: 0.05 });
}

function gableFill(b, w, d, rise, color) {
  for (const s of [1, -1]) {
    const a = [s * w / 2, 0, -d / 2], c = [s * w / 2, 0, d / 2], top = [s * w / 2, rise * (d / 2 / (d / 2 + 0.28)), 0];
    if (s > 0) b.tri(c, a, top, { c: color });
    else b.tri(a, c, top, { c: color });
  }
}

function windowFrame(b, x, y, z, w, h, ry, lit) {
  b.group([x, y, z], [0, ry, 0], () => {
    b.box(w + 0.1, h + 0.1, 0.05, { c: 0x6b4a36 });
    b.box(w, h, 0.03, { p: [0, 0, 0.02], c: lit ? 0xffe9ae : 0x8fc0cc, spec: 0.9, emit: lit ? 0.55 : 0, line: 0.6 });
    b.box(0.035, h, 0.04, { p: [0, 0, 0.03], c: 0x6b4a36, line: 0.3 });
    b.box(w, 0.035, 0.04, { p: [0, 0.02, 0.03], c: 0x6b4a36, line: 0.3 });
    b.box(w + 0.18, 0.06, 0.14, { p: [0, -h / 2 - 0.07, 0.04], c: 0x8a6448 });
  });
}

export function buildHill(scene) {
  const b = new Builder();
  const r = rng(501);
  // 地形
  const cell = 0.42;
  const g1 = rgb(0x7fa862), g2 = rgb(0x5f8f58), g3 = rgb(0x9bbd6e), soil = rgb(0xa89470);
  for (let x = -18; x < -5 - 1e-3; x += cell) {
    for (let z = -18; z < -11 - 1e-3; z += cell) {
      const x1 = Math.min(x + cell, -5), z1 = Math.min(z + cell, -11);
      const cx = (x + x1) / 2, cz = (z + z1) / 2;
      const n = vnoise(cx * 0.9, cz * 0.9), n2 = vnoise(cx * 2.7 + 9, cz * 2.7);
      let col = n > 0.62 ? g3 : n < 0.38 ? g2 : g1;
      if (n2 > 0.72) col = soil;
      if (Math.abs(cx + 9.6) < 0.75 && cz > -14.6) col = rgb(0xb4b0a2);
      const P = (a, c) => [a, hillHeight(Math.min(a, -5.001), Math.min(c, -11.001)), c];
      b.quad(P(x, z1), P(x1, z1), P(x1, z), P(x, z), { c: col, line: 0.0 });
    }
  }
  // 草丛
  const blade = new THREE.ConeGeometry(1, 1, 3);
  for (let i = 0; i < 700; i++) {
    const x = r.range(-17.9, -5.2), z = r.range(-17.9, -11.15);
    if (Math.abs(x + 9.6) < 0.7 && z > -14.6) continue;
    const y = hillHeight(x, z);
    const s = r.range(0.05, 0.11);
    b.add(blade, { p: [x, y + s * 0.8, z], s: [s * 0.45, s * 2, s * 0.45], r: [r.range(-0.3, 0.3), r() * 6, r.range(-0.3, 0.3)], c: r.pick([0x86b466, 0x6c9d58, 0xaacb78]), line: 0.15 });
    if (r() < 0.12) b.sphere(0.035, { p: [x + 0.05, y + s * 1.4, z], c: r.pick([0xfff3f0, 0xf5d35e, 0xf09ab0]), ws: 6, hs: 5, line: 0.3 });
  }
  // 石垣（正面与临水面）
  const stoneCol = [0xbdbfb2, 0xa8ada4, 0xcbc7b4, 0x949c96, 0xb3ab98];
  const ishigaki = (from, to, n, topFn, botY) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const ux = (to[0] - from[0]) / len, uz = (to[1] - from[1]) / len;
    const ry = Math.atan2(n[0], n[1]);
    let row = 0;
    for (let y = botY; y < 6.5; y += 0.31, row++) {
      let s = (row % 2) * -0.2;
      while (s < len) {
        const w = r.range(0.34, 0.66);
        const a = Math.max(s, 0), c = Math.min(s + w, len);
        s += w;
        if (c - a < 0.1) continue;
        const px = from[0] + ux * (a + c) / 2, pz = from[1] + uz * (a + c) / 2;
        const top = topFn(px - n[0] * 0.05, pz - n[1] * 0.05);
        if (y > top - 0.06) continue;
        const h = Math.min(0.31, top - y + 0.04);
        b.box(c - a - 0.03, h - 0.03, 0.22, {
          p: [px + n[0] * (r.range(-0.02, 0.05) - 0.06), y + h / 2, pz + n[1] * (r.range(-0.02, 0.05) - 0.06)],
          r: [0, ry, r.range(-0.04, 0.04)], c: r.pick(stoneCol), bevel: 0.06, seg: 1, line: 0.8,
        });
      }
    }
  };
  ishigaki([-18, -11], [-10.45, -11], [0, 1], (x) => hillHeight(x, -11.02), QUAY_Y);
  ishigaki([-8.75, -11], [-5, -11], [0, 1], (x) => hillHeight(x, -11.02), QUAY_Y);
  ishigaki([-5, -11], [-5, -18], [1, 0], (x, z) => hillHeight(-5.02, Math.min(z, -11.02)), QUAY_Y);

  // 石阶
  for (let i = 0; i < 13; i++) {
    const t = i / 13;
    const z = -10.75 - t * 3.3;
    const y = QUAY_Y + (i + 1) * 0.168;
    b.box(1.45, 0.17, 0.34, { p: [-9.6, y - 0.085, z], c: i % 2 ? 0xc3c6bc : 0xb6bab2, bevel: 0.025, seg: 1, wet: 0.3 });
    b.box(1.45, y - QUAY_Y, 0.25, { p: [-9.6, QUAY_Y + (y - QUAY_Y) / 2 - 0.1, z - 0.14], c: 0x9fa49c });
  }
  // 扶手
  for (const s of [-1, 1]) {
    const x = -9.6 + s * 0.78;
    b.rod([x, QUAY_Y + 0.85, -10.8], [x, QUAY_Y + 3.05, -14.1], 0.035, { c: 0x8c4a38 });
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      b.rod([x, QUAY_Y + t * 2.2, -10.8 - t * 3.3], [x, QUAY_Y + t * 2.2 + 0.85, -10.8 - t * 3.3], 0.028, { c: 0x8c4a38 });
    }
  }
  // 小鸟居
  b.group([-9.6, 3.58, -14.4], () => {
    for (const s of [-1, 1]) {
      b.cyl(0.075, 0.09, 1.7, 10, { p: [s * 0.62, 0.85, 0], c: 0xd6523a, spec: 0.3 });
      b.cyl(0.12, 0.13, 0.14, 10, { p: [s * 0.62, 0.07, 0], c: 0x4a4440 });
    }
    b.box(1.75, 0.13, 0.16, { p: [0, 1.74, 0], c: 0x33292a, bevel: 0.03 });
    b.box(1.62, 0.1, 0.13, { p: [0, 1.62, 0], c: 0xd6523a, bevel: 0.02 });
    b.box(1.45, 0.09, 0.1, { p: [0, 1.32, 0], c: 0xd6523a, bevel: 0.02 });
    b.box(0.2, 0.26, 0.06, { p: [0, 1.47, 0.04], c: 0x33292a });
  });

  // 民家
  const laundry = new Builder();
  HOUSES.forEach((H, hi) => {
    const rr = rng(600 + hi);
    b.group([H.x, H.y, H.z], [0, H.ry, 0], () => {
      b.box(H.w + 0.12, 0.34, H.d + 0.12, { p: [0, 0.05, 0], c: 0x9ea39b });
      b.box(H.w, H.h, H.d, { p: [0, H.h / 2 + 0.2, 0], c: H.wall, bevel: 0.015 });
      // 腰板
      b.box(H.w + 0.04, H.h * 0.36, H.d + 0.04, { p: [0, H.h * 0.18 + 0.2, 0], c: 0x7a5a44 });
      for (let x = -H.w / 2; x <= H.w / 2 + 0.01; x += 0.22) b.box(0.035, H.h * 0.36, H.d + 0.07, { p: [x, H.h * 0.18 + 0.2, 0], c: 0x664832, line: 0.3 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.11, H.h, 0.11, { p: [sx * H.w / 2, H.h / 2 + 0.2, sz * H.d / 2], c: 0x5d4030 });
      b.group([0, H.h + 0.2, 0], () => {
        gableFill(b, H.w, H.d, 0.82, H.wall);
        gableRoof(b, H.w, H.d, 0.82, H.roof, rr);
      });
      // 门窗
      windowFrame(b, -H.w * 0.23, H.h * 0.66 + 0.2, H.d / 2 + 0.02, H.w * 0.27, 0.48, 0, hi === 2);
      windowFrame(b, H.w * 0.24, H.h * 0.66 + 0.2, H.d / 2 + 0.02, H.w * 0.22, 0.48, 0, false);
      windowFrame(b, H.w / 2 + 0.02, H.h * 0.66 + 0.2, -0.1, H.d * 0.34, 0.45, Math.PI / 2, false);
      b.box(0.5, 0.8, 0.05, { p: [H.w * 0.24, 0.6, H.d / 2 + 0.035], c: 0x55392b });
      b.sphere(0.025, { p: [H.w * 0.24 + 0.16, 0.62, H.d / 2 + 0.07], c: 0xd9b56a, spec: 1 });
      // 小屋檐
      b.box(H.w * 0.92, 0.05, 0.42, { p: [0, H.h * 0.92 + 0.14, H.d / 2 + 0.16], r: [0.28, 0, 0], c: H.roof, spec: 0.4 });
      // 天线与烟囱
      if (hi % 2 === 0) {
        b.rod([H.w * 0.3, H.h + 0.9, 0], [H.w * 0.3, H.h + 2.0, 0], 0.018, { c: 0x6f7c82 });
        for (let k = 0; k < 3; k++) b.rod([H.w * 0.3 - 0.22, H.h + 1.7 + k * 0.12, 0], [H.w * 0.3 + 0.22, H.h + 1.7 + k * 0.12, 0], 0.012, { c: 0x6f7c82 });
      } else {
        b.box(0.26, 0.6, 0.26, { p: [-H.w * 0.28, H.h + 0.95, -0.2], c: 0x8a6a5a, bevel: 0.02 });
      }
      // 盆栽
      for (let k = 0; k < 3; k++) {
        const x = -H.w * 0.42 + k * 0.22;
        b.cyl(0.08, 0.06, 0.13, 8, { p: [x, 0.28, H.d / 2 + 0.16], c: 0xb8694a });
        b.ico(0.1, 1, { p: [x, 0.43, H.d / 2 + 0.16], c: r.pick([0x5f9a58, 0x86b466, 0xd4677a]) });
      }
    });
    if (H.laundry) {
      laundry.group([H.x, H.y, H.z], [0, H.ry, 0], () => {
        const z = H.d / 2 + 0.55;
        for (const s of [-1, 1]) laundry.rod([s * 1.25, 0.1, z], [s * 1.25, 1.25, z], 0.03, { c: 0x8a9498 });
        laundry.rod([-1.25, 1.2, z], [1.25, 1.2, z], 0.012, { c: 0x8a9498 });
        const items = [[-0.85, 0.42, 0.5, 0xf7f7f2], [-0.3, 0.34, 0.34, 0x8fc7da], [0.18, 0.46, 0.55, 0xf2b9a8], [0.78, 0.5, 0.42, 0xfbfbf4]];
        for (const [x, w, h, c] of items) {
          laundry.plane(w, h, {
            p: [x, 1.19 - h / 2, z], c, ws: 4, hs: 4, line: 0.6,
            sway: (lx, ly) => clamp((h / 2 - ly) / h, 0, 1) * 1.0, phase: x * 3,
          });
        }
      });
    }
  });
  scene.add(b.mesh(toonMaterial({ double: false })));
  if (!laundry.empty) scene.add(laundry.mesh(toonMaterial({ sway: 'wind', double: true })));

  // ── 树 ──
  const tb = new Builder();
  const canopy = (seed) => {
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const pos = geo.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = vnoise(v.x * 3.1 + seed, v.y * 3.1 + v.z * 2.3);
      const n2 = vnoise(v.z * 6 + seed * 2, v.x * 6 - v.y * 4);
      v.multiplyScalar(0.84 + n * 0.28 + n2 * 0.12);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    // 用球面法线保持卡通的整体明暗
    const nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
    return geo;
  };
  const canopies = [canopy(1), canopy(5), canopy(9), canopy(13)];
  const greens = [
    [0x3f7f52, 0x6aa862], [0x4c8a58, 0x82ba68], [0x367060, 0x599a70], [0x5a8f4c, 0x9cc56a],
  ];
  const tuft = new THREE.TetrahedronGeometry(1);
  const tr = rng(701);
  const spots = [];
  const tryPlace = (x, z, s) => {
    for (const H of HOUSES) if (Math.abs(x - H.x) < H.w / 2 + 0.45 && Math.abs(z - H.z) < H.d / 2 + 0.45) return false;
    // 房前留空，避免完全挡住
    for (const H of HOUSES) if (Math.abs(x - H.x) < H.w / 2 && z > H.z && z < H.z + 1.9) return false;
    if (Math.abs(x + 9.6) < 1.15 && z > -15.0) return false;
    for (const [a, c, d] of spots) if ((x - a) ** 2 + (z - c) ** 2 < (0.55 * (s + d)) ** 2) return false;
    spots.push([x, z, s]);
    return true;
  };
  const addTree = (x, z, s) => {
    const y = hillHeight(Math.min(x, -5.05), Math.min(z, -11.05));
    const pal = tr.pick(greens);
    const ph = tr() * 6;
    tb.cyl(0.07 * s, 0.11 * s, 0.9 * s, 7, { p: [x, y + 0.4 * s, z], c: 0x6e503c });
    const blobs = tr.int(3, 5);
    for (let k = 0; k < blobs; k++) {
      const rad = s * tr.range(0.34, 0.55) * (k === 0 ? 1.25 : 1);
      const ox = k === 0 ? 0 : tr.range(-0.42, 0.42) * s, oz = k === 0 ? 0 : tr.range(-0.42, 0.42) * s;
      const cy = y + s * (k === 0 ? 1.15 : tr.range(0.8, 1.55));
      const lo = rgb(pal[0]), hi = rgb(pal[1]);
      tb.add(canopies[tr.int(0, 3)], {
        p: [x + ox, cy, z + oz], s: [rad, rad * 0.86, rad], r: [0, tr() * 6, 0],
        colorFn: (lx, ly) => (ly > 0.34 + 0.2 * vnoise(lx * 4, ly * 7) ? hi : ly > -0.42 ? mixRgb(lo, hi, 0.35) : mixRgb(lo, [0.1, 0.25, 0.3], 0.3)),
        sway: 0.55 + (cy - y) * 0.25, phase: ph + k * 0.6, line: 0.75,
      });
      for (let t = 0; t < 16; t++) {
        const a = tr() * 6.283, e = tr.range(-0.6, 1.3);
        const dx = Math.cos(a) * Math.cos(e), dz = Math.sin(a) * Math.cos(e), dy = Math.sin(e);
        tb.add(tuft, {
          p: [x + ox + dx * rad * 1.0, cy + dy * rad * 0.86, z + oz + dz * rad * 1.0],
          s: rad * 0.16, r: [tr() * 6, tr() * 6, 0],
          c: dy > 0.4 ? hi : mixRgb(lo, hi, 0.4), sway: 0.65 + (cy - y) * 0.25, phase: ph + k * 0.6, line: 0.25,
        });
      }
    }
  };
  // 重要位置的树
  for (const [x, z, s] of [[-17.2, -17.2, 1.25], [-17.0, -13.6, 1.1], [-13.1, -17.2, 1.2], [-6.2, -12.0, 0.95], [-6.0, -17.0, 1.15], [-11.3, -11.7, 0.8], [-17.3, -11.7, 0.85]]) {
    spots.push([x, z, s]);
    addTree(x, z, s);
  }
  let n = 0, guard = 0;
  while (n < 44 && guard++ < 900) {
    const x = tr.range(-17.6, -5.5), z = tr.range(-17.6, -11.6);
    const s = tr.range(0.55, 1.0);
    if (!tryPlace(x, z, s)) continue;
    addTree(x, z, s);
    n++;
  }
  // 灌木
  for (let i = 0; i < 70; i++) {
    const x = tr.range(-17.8, -5.3), z = tr.range(-17.8, -11.2);
    if (Math.abs(x + 9.6) < 0.95 && z > -15) continue;
    if (HOUSES.some((H) => Math.abs(x - H.x) < H.w / 2 + 0.2 && Math.abs(z - H.z) < H.d / 2 + 0.3)) continue;
    const s = tr.range(0.14, 0.3);
    const pal = tr.pick(greens);
    tb.add(canopies[tr.int(0, 3)], { p: [x, hillHeight(x, z) + s * 0.55, z], s: [s, s * 0.75, s], c: tr() < 0.5 ? pal[0] : pal[1], sway: 0.55, phase: tr() * 6, line: 0.6 });
    if (tr() < 0.35) for (let k = 0; k < 6; k++) tb.sphere(0.04, { p: [x + tr.range(-s, s), hillHeight(x, z) + s * tr.range(0.7, 1.2), z + tr.range(-s, s)], c: tr.pick([0x9fbcf0, 0xc9a7ea, 0xfdfdfd]), ws: 6, hs: 4, sway: 0.55, line: 0.2 });
  }
  scene.add(tb.mesh(toonMaterial({ sway: 'wind' })));
}
