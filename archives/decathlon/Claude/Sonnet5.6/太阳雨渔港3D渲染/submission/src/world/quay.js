// 堤岸与系泊设施
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { rng, rgb, mixRgb, vnoise, lerp } from '../core/util.js';
import { QUAY_Y, SEABED_Y, STEPS, BOLLARDS, LAMPS, SLIPWAY } from '../config.js';
import { canvasTex } from '../core/textures.js';

const ROPE_ORANGE = 0xe0662f;

function stripeTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    const r = rng(81);
    g.fillStyle = '#f2c22e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2b2e';
    g.fillRect(w / 2, 0, w / 2, h);
    // 掉漆露出水泥：少量成片缺口，加细碎磨痕
    for (let i = 0; i < 9; i++) {
      const cx = r() * w, cy = r.pick([r.range(0, 26), r.range(h - 26, h), r.range(0, h)]);
      g.globalAlpha = r.range(0.75, 0.95);
      g.fillStyle = r.pick(['#c6c9c1', '#b9bdb5']);
      g.beginPath();
      for (let k = 0; k < 7; k++) {
        const an = (k / 7) * Math.PI * 2, rr = r.range(3, 11);
        g.lineTo(cx + Math.cos(an) * rr * 1.5, cy + Math.sin(an) * rr * 0.7);
      }
      g.fill();
    }
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = r.range(0.2, 0.55);
      g.fillStyle = r.pick(['#c9ccc4', '#b4b8b0', '#d8d9d0']);
      const s = r.range(1, 3.5);
      g.fillRect(r() * w, r() * h, s * r.range(0.8, 2.4), s * 0.8);
    }
    g.globalAlpha = 0.32;
    g.fillStyle = '#9a6a3c';
    for (let i = 0; i < 24; i++) g.fillRect(r() * w, r() * h, r.range(1, 3), r.range(2, 9));
    g.globalAlpha = 1;
  }, { repeat: true });
}

// 斜纹警示护轮坎
function wheelStops(scene) {
  const b = new Builder();
  const r = rng(801);
  const seg = (from, to) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const ux = (to[0] - from[0]) / len, uz = (to[1] - from[1]) / len;
    const ry = Math.atan2(-uz, ux);
    const n = Math.max(1, Math.round(len / 1.75));
    const w = len / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * w;
      const geo = new THREE.BoxGeometry(w - 0.14, 0.2, 0.26, 1, 1, 1);
      const p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
      // 倒角：顶面收窄
      for (let k = 0; k < p.count; k++) {
        if (p.getY(k) > 0) p.setZ(k, p.getZ(k) * 0.68);
      }
      geo.computeVertexNormals();
      const off = r() * 0.3;
      for (let k = 0; k < p.count; k++) {
        const u = (p.getX(k) + s + p.getY(k) * 1.1 + p.getZ(k) * 1.1) / 0.56;
        uv.setXY(k, u + off * 0, (p.getZ(k) + p.getY(k)) * 2 + off);
      }
      b.add(geo, { p: [from[0] + ux * s, QUAY_Y + 0.1, from[1] + uz * s], r: [0, ry + r.range(-0.008, 0.008), 0], c: 0xffffff, spec: 0.45, wet: 0.25 });
    }
  };
  seg([-4.75, 4.26], [STEPS.x0 - 0.12, 4.26]);
  seg([STEPS.px1 + 0.12, 4.26], [10.9, 4.26]);
  seg([10.74, 4.45], [10.74, SLIPWAY.z0 - 0.1]);
  seg([10.74, SLIPWAY.z1 + 0.1], [10.74, 17.9]);
  seg([-5.26, -9.4], [-5.26, 3.85]);
  scene.add(b.mesh(toonMaterial({ map: stripeTexture() })));
}

function steps(scene, reg) {
  const b = new Builder();
  const { x0, x1, px1 } = STEPS;
  const w = x1 - x0, cx = (x0 + x1) / 2;
  const tops = [1.08, 0.79, 0.5];
  tops.forEach((top, i) => {
    const z = 4 - (i + 0.5) * 0.46;
    b.box(w, top - 0.14 - SEABED_Y, 0.46, { p: [cx, (top - 0.14 + SEABED_Y) / 2, z], c: i % 2 ? 0xb2b8b4 : 0xbcc0ba });
    b.box(w + 0.07, 0.15, 0.52, { p: [cx, top - 0.074, z - 0.02], c: 0xd4d7d0, bevel: 0.03, seg: 1, spec: 0.4, wet: 0.55 });
    b.box(w + 0.02, 0.03, 0.07, { p: [cx, top - 0.001, z - 0.24], c: 0xe8c244, line: 0.4, spec: 0.4 });
  });
  // 上下船平台
  const pw = px1 - x1, pcx = (x1 + px1) / 2;
  b.box(pw - 0.05, 0.24 - SEABED_Y, 1.3, { p: [pcx, (0.24 + SEABED_Y) / 2, 3.33], c: 0xaab1ad });
  b.box(pw + 0.04, 0.16, 1.42, { p: [pcx + 0.02, 0.31, 3.3], c: 0xcdd1cb, bevel: 0.035, seg: 1, spec: 0.5, wet: 0.75 });
  b.box(pw - 0.1, 0.025, 0.08, { p: [pcx, 0.395, 2.68], c: 0xe8c244, line: 0.3 });
  // 平台上的小缆桩与系缆环
  b.cyl(0.07, 0.09, 0.2, 10, { p: [px1 - 0.25, 0.49, 2.85], c: 0x262a30, spec: 0.4 });
  b.cyl(0.11, 0.09, 0.07, 10, { p: [px1 - 0.25, 0.62, 2.85], c: 0x262a30, spec: 0.4 });
  // 平台护舷旧轮胎
  for (const x of [x1 + 0.35, px1 - 0.4]) b.torus(0.17, 0.075, { p: [x, 0.16, 2.58], c: 0x2c3033, rs: 8, ts: 18 });
  b.torus(0.17, 0.075, { p: [px1 + 0.09, 0.16, 3.3], r: [0, Math.PI / 2, 0], c: 0x2c3033, rs: 8, ts: 18 });
  // 扶手
  for (const z of [3.95, 2.75]) {
    const y = z > 3.5 ? QUAY_Y : 0.5;
    b.rod([x0 + 0.07, y - 0.1, z], [x0 + 0.07, y + 0.62, z], 0.028, { c: 0x8a9a9e, spec: 0.8 });
  }
  b.rod([x0 + 0.07, QUAY_Y + 0.62, 3.95], [x0 + 0.07, 1.12, 2.75], 0.028, { c: 0x8a9a9e, spec: 0.8 });
  reg.drips.push({ p: [x0 + 0.07, 1.1, 2.76], floor: 0, period: 2.9, phase: 0.3 });
  scene.add(b.mesh(toonMaterial({})));
}

function bollards(scene, reg) {
  const b = new Builder();
  const coil = new Builder();
  const r = rng(821);
  const profile = [[0.001, 0], [0.31, 0], [0.31, 0.05], [0.2, 0.09], [0.15, 0.16], [0.135, 0.36], [0.17, 0.43], [0.255, 0.47], [0.265, 0.53], [0.22, 0.6], [0.12, 0.645], [0.001, 0.66]];
  BOLLARDS.forEach(([x, z], i) => {
    b.group([x, QUAY_Y, z], () => {
      b.lathe(profile, 22, { c: 0x2a2f36, spec: 0.3, wet: 0.18 });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        b.cyl(0.028, 0.028, 0.035, 6, { p: [Math.cos(a) * 0.25, 0.065, Math.sin(a) * 0.25], c: 0x4a4038 });
      }
      b.torus(0.146, 0.012, { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], c: 0x5a4638, ts: 20, rs: 5, line: 0.3 });
    });
    reg.beads.push([x + 0.1, QUAY_Y + 0.635, z + 0.08], [x - 0.13, QUAY_Y + 0.615, z - 0.05], [x + 0.02, QUAY_Y + 0.66, z - 0.12]);
    if (i % 3 !== 2) {
      const turns = 3 + (i % 2);
      for (let k = 0; k < turns; k++) {
        coil.torus(0.19 + r.range(-0.008, 0.012), 0.043, {
          p: [x + r.range(-0.012, 0.012), QUAY_Y + 0.19 + k * 0.07, z + r.range(-0.012, 0.012)],
          r: [Math.PI / 2 + r.range(-0.08, 0.08), r.range(-0.08, 0.08), r() * 6], c: ROPE_ORANGE, ts: 26, rs: 7, uvScale: [1.2, 1], line: 0.75,
        });
      }
      // 盘在脚边的绳尾
      const pts = [];
      for (let k = 0; k <= 22; k++) {
        const a = k * 0.55 + i;
        const rad = 0.42 - k * 0.008;
        pts.push([x + Math.cos(a) * rad + (i % 2 ? 0.25 : -0.25) * (k / 22), QUAY_Y + 0.045 + (k > 18 ? 0.03 : 0), z + Math.sin(a) * rad * 0.8]);
      }
      if (i % 2 === 0) coil.tube(pts, 0.038, { c: ROPE_ORANGE, rs: 6, uvScale: [3.4, 1], segs: 80, line: 0.7 });
    }
  });
  scene.add(b.mesh(toonMaterial({})));
  scene.add(coil.mesh(toonMaterial({ rope: true })));
}

function laddersAndRings(scene) {
  const b = new Builder();
  const r = rng(831);
  const rust = () => mixRgb(rgb(0x8a4a2c), rgb(0x5e4a42), r());
  const ladder = (x, z, nx, nz) => {
    const ry = Math.atan2(nx, nz);
    b.group([x, 0, z], [0, ry, 0], () => {
      for (const s of [-0.23, 0.23]) {
        b.tube([[s, -1.6, 0.12], [s, 0, 0.13], [s, 1.2, 0.13], [s, 1.75, 0.08], [s, 1.95, -0.14], [s, 1.7, -0.34], [s, QUAY_Y - 0.02, -0.34]], 0.032, { c: 0x86492f, spec: 0.25, segs: 30 });
        for (const y of [-1.3, -0.1, 0.9]) b.box(0.06, 0.06, 0.14, { p: [s, y, 0.05], c: 0x6e4536 });
      }
      for (let y = -1.45; y < QUAY_Y; y += 0.3) b.rod([-0.23, y, 0.13], [0.23, y, 0.13], 0.024, { c: rust() });
    });
  };
  ladder(-4.3, 4, 0, -1);
  ladder(-5, -4.95, 1, 0);
  ladder(11, 8.6, 1, 0);
  const ring = (x, y, z, nx, nz) => {
    const ry = Math.atan2(nx, nz);
    b.group([x, y, z], [0, ry, 0], () => {
      b.box(0.3, 0.3, 0.06, { p: [0, 0.06, 0.05], c: 0x5a4a44, bevel: 0.015 });
      for (const sx of [-0.1, 0.1]) for (const sy of [-0.04, 0.16]) b.sphere(0.022, { p: [sx, sy, 0.09], c: 0x8a5a3c, ws: 6, hs: 4 });
      b.torus(0.04, 0.022, { p: [0, 0.06, 0.1], r: [0, Math.PI / 2, 0], c: 0x3a3230, ts: 10, rs: 6 });
      b.torus(0.13, 0.026, { p: [0, -0.07, 0.11], r: [0.15, 0, 0], c: 0x80503a, spec: 0.3, ts: 20, rs: 7 });
      // 锈水
      b.box(0.08, 0.34, 0.01, { p: [0.02, -0.34, 0.05], c: 0x9a6a46, line: 0.0 });
    });
  };
  ring(-1.1, 0.62, 4, 0, -1);
  ring(2.2, 0.5, 4, 0, -1);
  ring(8.7, 0.62, 4, 0, -1);
  ring(11, 0.6, 6.2, 1, 0);
  ring(11, 0.55, 15.7, 1, 0);
  ring(-5, 0.6, 1.5, 1, 0);
  ring(-5, 0.6, -2.4, 1, 0);
  ring(-5, 0.55, -7.4, 1, 0);
  scene.add(b.mesh(toonMaterial({})));
}

// 岸壁底部：藤壶、牡蛎壳、海藻
function wallLife(scene) {
  const walls = [
    { from: [-5, 4], to: [3.25, 4], n: [0, -1] },
    { from: [6.55, 4], to: [11, 4], n: [0, -1] },
    { from: [11, 4], to: [11, 10.1], n: [1, 0] },
    { from: [11, 14.5], to: [11, 18], n: [1, 0] },
    { from: [-5, -17.9], to: [-5, 3.9], n: [1, 0] },
  ];
  const b = new Builder();
  const weed = new Builder();
  const r = rng(851);
  const up = new THREE.Vector3(0, 1, 0);
  // 藤壶：带竖棱的矮壳锥，顶缘参差，口内是两片合拢的小盖板
  const barnacle = (() => {
    const N = 12;
    const ring = (rad, y, ridge, i) => {
      const a = (i / N) * Math.PI * 2;
      const k = rad * (i % 2 ? 1 - ridge : 1 + ridge * 0.5);
      return [Math.cos(a) * k, y + (i % 2 ? -0.05 : 0.05) * (y > 0 ? 1 : 0), -Math.sin(a) * k];
    };
    const band = (r0, y0, k0, r1, y1, k1) => {
      const v = [];
      for (let i = 0; i < N; i++) {
        const A = ring(r0, y0, k0, i), B = ring(r0, y0, k0, i + 1), C = ring(r1, y1, k1, i + 1), D = ring(r1, y1, k1, i);
        v.push(...A, ...B, ...C, ...A, ...C, ...D);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
      g.computeVertexNormals();
      return g;
    };
    const lid = new THREE.CircleGeometry(0.3, 8);
    lid.rotateX(-Math.PI / 2);
    lid.scale(1, 1, 0.55);
    return {
      wall: band(1, -0.4, 0.16, 0.5, 0.36, 0.1),
      lip: band(0.5, 0.36, 0.1, 0.34, 0.26, 0.04),
      pit: band(0.34, 0.26, 0.04, 0.24, 0.08, 0),
      lid,
    };
  })();
  // 牡蛎壳：从壳顶一圈圈长出来的层叠壳片，边缘起伏
  const shellBands = (() => {
    const NA = 16, NB = 4, hy = 0.85;
    const edge = (a) => {
      const wob = 1 + (vnoise(Math.cos(a) * 2.6 + 3, Math.sin(a) * 2.6 + 5) - 0.5) * 0.5 + Math.sin(a * 7) * 0.05;
      return [Math.cos(a) * 0.68 * wob, Math.sin(a) * wob];
    };
    const at = (t, a, lift) => {
      const e = edge(a);
      return [e[0] * t, hy + (e[1] - hy) * t, 0.42 * Math.sin(Math.min(t, 1) * Math.PI * 0.82) + lift];
    };
    return Array.from({ length: NB }, (_, k) => {
      const t0 = k / NB, t1 = (k + 1) / NB;
      const v = [];
      for (let i = 0; i < NA; i++) {
        const a0 = (i / NA) * Math.PI * 2, a1 = ((i + 1) / NA) * Math.PI * 2;
        const p00 = at(t0, a0, 0), p01 = at(t0, a1, 0), p10 = at(t1, a0, 0.13), p11 = at(t1, a1, 0.13);
        v.push(...p00, ...p10, ...p11);
        if (k) v.push(...p00, ...p11, ...p01);
        // 每层外沿的台阶
        const q0 = at(t1, a0, k === NB - 1 ? -0.14 : 0), q1 = at(t1, a1, k === NB - 1 ? -0.14 : 0);
        v.push(...p10, ...q0, ...q1, ...p10, ...q1, ...p11);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
      g.computeVertexNormals();
      return g;
    });
  })();
  const SHELLS = [
    [0x56564e, 0x8c887a, 0x6a685e, 0xbab29a],
    [0x4c5048, 0x6e7266, 0x8f8c7c, 0xa8a590],
    [0x6a6258, 0xa29a86, 0x7d7668, 0xcdc4ac],
  ];
  for (const w of walls) {
    const len = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
    const ux = (w.to[0] - w.from[0]) / len, uz = (w.to[1] - w.from[1]) / len;
    const n3 = new THREE.Vector3(w.n[0], 0, w.n[1]);
    const qn = new THREE.Quaternion().setFromUnitVectors(up, n3);
    const at = (s, y, out) => new THREE.Vector3(w.from[0] + ux * s + w.n[0] * out, y, w.from[1] + uz * s + w.n[1] * out);
    // 藤壶簇
    const clusters = Math.floor(len * 2.4);
    for (let c = 0; c < clusters; c++) {
      const s0 = r() * len, y0 = r.range(-0.42, 0.26);
      const m = r.int(4, 16);
      for (let k = 0; k < m; k++) {
        const s = Math.min(Math.max(s0 + r.range(-0.22, 0.22), 0), len), y = y0 + r.range(-0.16, 0.14);
        const sz = r.range(0.022, 0.058);
        const col = r.pick([0xd9d6c4, 0xc6c3b0, 0xafb2a2, 0xe6e2d4]);
        const q = qn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * Math.PI * 2));
        const mat = new THREE.Matrix4().compose(at(s, y, 0.082 + sz * 0.2), q, new THREE.Vector3(sz, sz * r.range(0.75, 1.15), sz));
        b.add(barnacle.wall, { m: mat, c: col, line: 0.4 });
        b.add(barnacle.lip, { m: mat, c: 0xebe7d8, line: 0.0 });
        b.add(barnacle.pit, { m: mat, c: 0x8d8a7a, line: 0.0 });
        const lm = mat.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.1, 0));
        b.add(barnacle.lid, { m: lm, c: 0x605c4e, line: 0.2 });
      }
    }
    // 牡蛎壳：成簇叠生
    const qz = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n3);
    const beds = Math.floor(len * 1.15);
    for (let c = 0; c < beds; c++) {
      const s0 = r() * len, y0 = r.range(-1.3, -0.05) + vnoise(s0 * 1.7, 2) * 0.3 - 0.15;
      const m = r.int(3, 8);
      const roll0 = r.range(-0.9, 0.9);
      for (let k = 0; k < m; k++) {
        const s = Math.min(Math.max(s0 + r.range(-0.17, 0.17), 0.05), len - 0.05), y = y0 + r.range(-0.11, 0.11);
        const sz = r.range(0.055, 0.105);
        const q = qz.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-0.45, 0.05), r.range(-0.2, 0.2), roll0 + r.range(-0.6, 0.6) + (r() < 0.3 ? Math.PI : 0), 'ZXY')));
        const mat = new THREE.Matrix4().compose(at(s, y, 0.078 + k * 0.006), q, new THREE.Vector3(sz, sz * 1.2, sz * 0.8));
        const pal = r.pick(SHELLS);
        shellBands.forEach((g, i) => b.add(g.clone(), { m: mat, c: pal[i], line: i === 3 ? 0.6 : 0.25, spec: 0.2, wet: 0.3 }));
      }
    }
    // 海藻：底部长叶丛
    const tufts = Math.floor(len * 1.25);
    for (let t = 0; t < tufts; t++) {
      const s0 = r() * len;
      const rootY = r() < 0.55 ? SEABED_Y + r.range(0, 0.45) : r.range(-2.2, -0.95);
      const ph = r() * 6.28;
      const blades = r.int(3, 7);
      const col = r.pick([0x4f7a3a, 0x3e6b42, 0x6f7a2e, 0x7a5c34, 0x2f7a5a]);
      for (let k = 0; k < blades; k++) {
        const L = r.range(0.45, 1.25);
        const geo = new THREE.PlaneGeometry(r.range(0.05, 0.11), L, 1, 8);
        const p = geo.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const h = p.getY(i) / L + 0.5;
          p.setX(i, p.getX(i) * (1 - h * 0.75) + Math.sin(h * 7 + k) * 0.035 * h);
          p.setZ(i, Math.sin(h * 3 + k * 2) * 0.09 * h);
        }
        geo.computeVertexNormals();
        const at0 = at(Math.min(Math.max(s0 + r.range(-0.15, 0.15), 0), len), rootY + L / 2, r.range(0.1, 0.24));
        weed.add(geo, {
          p: [at0.x, at0.y, at0.z], r: [0, r() * 3.14, r.range(-0.15, 0.15)], c: col,
          sway: (lx, ly) => Math.pow(Math.max(0, ly / L + 0.5), 1.4), phase: ph + k * 0.5, line: 0.3,
        });
      }
    }
    // 水线处垂挂的青苔丝
    const fr = Math.floor(len * 9);
    for (let k = 0; k < fr; k++) {
      const s = r() * len;
      if (vnoise(s * 0.9, w.from[0]) < 0.42) continue;
      const L = r.range(0.12, 0.34);
      const geo = new THREE.PlaneGeometry(0.035, L, 1, 3);
      const q = at(s, -L / 2 + r.range(-0.02, 0.09), r.range(0.075, 0.11));
      weed.add(geo, {
        p: [q.x, q.y, q.z], r: [0, Math.atan2(w.n[0], w.n[1]) + r.range(-0.5, 0.5), r.range(-0.25, 0.25)], c: r.pick([0x5c8a3c, 0x457a48, 0x7c8c36]),
        sway: (lx, ly) => (0.5 - ly / L) * 0.3, phase: r() * 6, line: 0.0,
      });
    }
  }
  scene.add(b.mesh(toonMaterial({ double: true })));
  scene.add(weed.mesh(toonMaterial({ sway: 'water', double: true }), { castShadow: false }));
}

function lampPosts(scene, reg) {
  const b = new Builder();
  LAMPS.forEach((L, i) => {
    b.group([L.x, QUAY_Y, L.z], [0, L.ry, 0], () => {
      const H = L.h;
      b.cyl(0.17, 0.2, 0.22, 12, { p: [0, 0.11, 0], c: 0x8e9996 });
      b.cyl(0.055, 0.085, H, 12, { p: [0, H / 2, 0], c: 0x2f5560, spec: 0.5, wet: 0.2 });
      b.cyl(0.09, 0.09, 0.06, 10, { p: [0, 0.55, 0], c: 0x254450 });
      b.cyl(0.075, 0.075, 0.05, 10, { p: [0, H - 0.45, 0], c: 0x254450 });
      // 弯臂
      b.tube([[0, H - 0.05, 0], [0.04, H + 0.22, 0], [0.22, H + 0.36, 0], [0.44, H + 0.3, 0]], 0.036, { c: 0x2f5560, spec: 0.5, segs: 20 });
      // 支撑花纹
      b.tube([[0.03, H - 0.42, 0], [0.2, H - 0.2, 0], [0.16, H + 0.06, 0], [0.06, H + 0.02, 0]], 0.016, { c: 0x2f5560, segs: 18 });
      // 圆环形灯罩
      b.group([0.46, H + 0.1, 0], () => {
        b.rod([0, 0.2, 0], [0, 0.13, 0], 0.022, { c: 0x254450 });
        b.cyl(0.05, 0.15, 0.09, 16, { p: [0, 0.09, 0], c: 0x2f5560, spec: 0.7, wet: 0.4 });
        b.torus(0.31, 0.055, { p: [0, -0.02, 0], r: [Math.PI / 2, 0, 0], c: 0x3b6a74, rs: 10, ts: 36, spec: 0.8, wet: 0.4 });
        b.torus(0.31, 0.018, { p: [0, -0.078, 0], r: [Math.PI / 2, 0, 0], c: 0xfff1c4, rs: 6, ts: 36, emit: 0.85, line: 0.2 });
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          b.rod([Math.cos(a) * 0.1, 0.07, Math.sin(a) * 0.1], [Math.cos(a) * 0.3, -0.01, Math.sin(a) * 0.3], 0.016, { c: 0x2f5560 });
        }
        b.sphere(0.085, { p: [0, -0.02, 0], c: 0xfff0bc, emit: 0.9, s: [1, 1.15, 1], line: 0.3 });
        b.cyl(0.05, 0.05, 0.06, 8, { p: [0, 0.055, 0], c: 0x254450 });
      });
    });
    const c = Math.cos(L.ry), s = Math.sin(L.ry);
    const hx = L.x + 0.46 * c, hz = L.z - 0.46 * s, hy = QUAY_Y + L.h + 0.1;
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + i;
      reg.beads.push([hx + Math.cos(a) * 0.31, hy + 0.038, hz + Math.sin(a) * 0.31]);
    }
    reg.drips.push({ p: [hx + 0.31, hy - 0.08, hz], floor: QUAY_Y, period: 2.3 + i * 0.37, phase: i * 0.29 });
    reg.drips.push({ p: [hx - 0.2, hy - 0.08, hz + 0.24], floor: QUAY_Y, period: 3.4 + i * 0.21, phase: i * 0.61 });
  });
  scene.add(b.mesh(toonMaterial({})));
}

function wires(scene, reg) {
  const b = new Builder();
  // 电线杆只立在西侧，避免遮挡前景
  const poles = [
    { p: [-17.2, QUAY_Y, 4.8], h: 7.4 },
    { p: [-17.3, QUAY_Y, 17.1], h: 6.6 },
    { p: [-17.3, QUAY_Y, -9.2], h: 6.8 },
  ];
  poles.forEach((P, i) => {
    const [x, y, z] = P.p;
    b.cyl(0.1, 0.16, P.h, 12, { p: [x, y + P.h / 2, z], c: 0x8a8478, line: 0.9 });
    for (let k = 0; k < 3; k++) b.cyl(0.12 + k * 0.003, 0.12 + k * 0.003, 0.08, 12, { p: [x, y + 1 + k * 0.14, z], c: k % 2 ? 0x2b2c2e : 0xf2c22e, line: 0.4 });
    b.group([x, y + P.h - 0.35, z], [0, i === 1 || i === 3 ? 0.25 : 1.2, 0], () => {
      b.box(1.1, 0.08, 0.08, { c: 0x66503e });
      b.box(0.8, 0.07, 0.07, { p: [0, -0.42, 0], c: 0x66503e });
      for (const s of [-0.48, -0.18, 0.18, 0.48]) b.cyl(0.035, 0.045, 0.1, 8, { p: [s, 0.09, 0], c: 0xe9eee8, spec: 0.8 });
      b.cyl(0.16, 0.16, 0.34, 12, { p: [0.0, -0.9, 0.2], c: 0x9aa4a4, spec: 0.3 });
    });
    for (let k = 0; k < 4; k++) reg.beads.push([x + 0.1, y + P.h - 0.29, z + 0.02 * k]);
  });
  const top = (i, dy = 0, dx = 0, dz = 0) => [poles[i].p[0] + dx, poles[i].p[1] + poles[i].h - 0.25 + dy, poles[i].p[2] + dz];
  const wire = (a, c, sag, r = 0.0075) => {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      pts.push([lerp(a[0], c[0], t), lerp(a[1], c[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c[2], t)]);
    }
    b.tube(pts, r, { c: 0x2c3a42, rs: 4, segs: 36, line: 0.0 });
  };
  wire(top(2, 0, 0.18), top(0, 0, 0.18, 0), 0.45);
  wire(top(2, -0.4, -0.15), top(0, -0.4, -0.15), 0.6);
  wire(top(0, 0, 0.3), top(1, 0, -0.3), 0.55);
  wire(top(0, -0.4, 0), top(1, -0.4, 0), 0.75);
  // 斜向越过灯杆上空的细电线
  wire(top(0, 0.02, 0.3), [-6.35, QUAY_Y + 4.0, 3.55], 0.35);
  wire([-6.3, QUAY_Y + 3.8, -8.1], top(2, -0.4, 0.3), 0.3);
  wire(top(1, -0.1, 0.2), [-4.6, QUAY_Y + 3.9, 16.4], 0.45);
  wire([-4.6, QUAY_Y + 3.9, 16.4], [8.6, QUAY_Y + 4.0, 5.5], 0.6);
  wire([-6.35, QUAY_Y + 3.82, 3.55], [8.6, QUAY_Y + 3.85, 5.5], 0.75);
  wire(top(0, -0.4, 0.2), [-15.8, QUAY_Y + 3.1, 7.2], 0.3);
  wire(top(2, 0, -0.1), [-15.2, 6.4, -14.6], 0.4);
  scene.add(b.mesh(toonMaterial({})));
}

export function buildQuay(scene, reg) {
  wheelStops(scene);
  steps(scene, reg);
  bollards(scene, reg);
  laddersAndRings(scene);
  wallLife(scene);
  lampPosts(scene, reg);
  wires(scene, reg);
}
