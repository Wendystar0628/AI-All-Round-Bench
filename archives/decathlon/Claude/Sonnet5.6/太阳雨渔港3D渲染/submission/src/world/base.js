// 正方形底座：地面、岸壁、剖面地层、海床、底托
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { rng, rgb, mixRgb, vnoise, fbm, clamp } from '../core/util.js';
import { HALF, QUAY_Y, SEABED_Y, BASE_Y, PLINTH_H, SLIPWAY, STEPS, inWater } from '../config.js';
import * as TX from '../core/textures.js';
import { hillHeight } from './hill.js';

export function seabedY(x, z) {
  let y = SEABED_Y + (fbm(x * 0.35 + 7, z * 0.35, 3) - 0.45) * 0.55;
  // 岸壁脚下的抛石堆
  const d1 = x > -5 && x < 11 && z < 4 ? 4 - z : 99;
  const d2 = z > 4 && x > 11 ? x - 11 : 99;
  const d3 = x > -5 && z < 4 ? x + 5 : 99;
  const d = Math.min(d1, d2, d3);
  y += Math.max(0, 1 - d / 1.8) * 0.5;
  return y;
}

export function slipY(x) {
  const t = clamp((x - SLIPWAY.x0) / (SLIPWAY.xEnd - SLIPWAY.x0), 0, 1);
  return QUAY_Y + (SLIPWAY.yEnd - QUAY_Y) * t;
}

function shapeXZ(pts) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}

// 一段由混凝土块层层砌筑的岸壁
function blockWall(b, o) {
  const { from, to, n, yTop, yBot, seed } = o;
  const r = rng(seed);
  const dx = to[0] - from[0], dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len;
  const ry = Math.atan2(n[0], n[1]); // 局部 +z 指向墙外
  const at = (s, y, out) => [from[0] + ux * s + n[0] * out, y, from[1] + uz * s + n[1] * out];
  // 底板（石缝深色）
  b.box(len, yTop - yBot, 0.2, { p: at(len / 2, (yTop + yBot) / 2, -0.12), r: [0, ry, 0], c: 0x5c6462, line: 0.3 });
  const rowH = 0.56;
  let row = 0;
  for (let y1 = yTop; y1 > yBot + 0.05; y1 -= rowH, row++) {
    const y0 = Math.max(yBot, y1 - rowH);
    let s = 0;
    let first = true;
    while (s < len - 0.02) {
      let w = r.range(0.95, 1.6);
      if (first && row % 2) w *= 0.55;
      first = false;
      if (len - (s + w) < 0.5) w = len - s;
      const shade = r.pick([0xb4bab6, 0xbdc0b8, 0xa9b1af, 0xc4c4b9, 0xb0b5ae, 0x9fa9a8]);
      const out = r.range(-0.045, 0.035);
      b.box(w - 0.045, y1 - y0 - 0.045, 0.16, {
        p: at(s + w / 2, (y0 + y1) / 2, out - 0.03), r: [0, ry, r.range(-0.006, 0.006)],
        c: shade, bevel: 0.035, seg: 1, line: 0.8,
      });
      s += w;
    }
  }
}

// 海床上的沉物与生物：旧轮胎、锚与锚链、海草丛、海星、空瓶
function seabedDetails(scene) {
  const b = new Builder();
  const grass = new Builder();
  const r = rng(461);

  const tire = (x, z, s, rx, ry) => {
    const y = seabedY(x, z) + 0.13 * s;
    b.group([x, y, z], [rx, ry, 0], [s, s, s], () => {
      b.torus(0.42, 0.15, { r: [Math.PI / 2, 0, 0], c: 0x252b30, rs: 10, ts: 28, spec: 0.25 });
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        b.box(0.07, 0.2, 0.05, { p: [Math.cos(a) * 0.565, 0, Math.sin(a) * 0.565], r: [0, -a, 0.35], c: 0x3a4248 });
      }
      b.torus(0.29, 0.025, { p: [0, 0.11, 0], r: [Math.PI / 2, 0, 0], c: 0x59636a, ts: 24, rs: 5 });
      for (let k = 0; k < 9; k++) {
        const a = r() * 6.28;
        b.cyl(0.012, 0.035, 0.04, 6, { p: [Math.cos(a) * 0.4, 0.15, Math.sin(a) * 0.4], c: 0xdcd8c4 });
      }
    });
  };
  tire(14.4, 6.4, 1.15, 0.22, 0.4);
  tire(15.9, 7.1, 0.95, -0.5, 2.1);
  tire(14.2, 16.4, 1.1, 0.3, 1.2);
  tire(-3.2, -3.4, 1.0, 0.18, 0.9);
  tire(5.4, 1.2, 0.9, -0.2, 2.6);

  // 锚链：一节节交错相扣
  const chain = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const n = Math.floor(curve.getLength() / 0.17);
    const link = new THREE.TorusGeometry(0.088, 0.028, 6, 14);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), t.clone().setY(0).normalize());
      if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.25));
      else q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.25));
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, seabedY(p.x, p.z) + 0.09, p.z), q, new THREE.Vector3(1.45, 1, 1));
      b.add(link.clone(), { m, c: i % 5 === 0 ? 0x8a5a40 : 0x45524f, spec: 0.5, line: 0.6 });
    }
  };
  const anchor = (x, z, ry) => {
    const y = seabedY(x, z) + 0.12;
    b.group([x, y, z], [0, ry, 0], () => {
      b.rod([-0.6, 0.06, 0], [0.55, 0.02, 0], 0.055, { c: 0x45524f });
      b.torus(0.12, 0.035, { p: [-0.72, 0.07, 0], r: [Math.PI / 2, 0, 0], c: 0x45524f, ts: 18, rs: 6 });
      b.rod([-0.42, 0.06, -0.36], [-0.42, 0.06, 0.36], 0.035, { c: 0x45524f });
      b.torus(0.4, 0.055, { p: [0.18, 0.04, 0], r: [Math.PI / 2, 0, -Math.PI * 0.42], arc: Math.PI * 0.84, c: 0x6a4a3a, ts: 24, rs: 6 });
      for (const s of [-1, 1]) b.cone(0.11, 0.24, 8, { p: [0.28, 0.04, s * 0.38], r: [0, 0, Math.PI / 2], c: 0x6a4a3a });
    });
  };
  chain([[16.9, 2.6], [15.6, 3.4], [15.9, 5.0], [14.3, 7.8], [15.0, 9.8], [13.2, 11.6]]);
  anchor(17.0, 2.3, -0.5);
  chain([[12.0, 16.9], [13.4, 17.2], [15.2, 15.9], [16.9, 16.3]]);
  anchor(11.7, 16.8, 0.2);
  chain([[4.0, 3.2], [2.2, 1.4], [0.4, 1.7], [-1.6, 0.2]]);

  // 海草丛（随水流摆动）
  const clumps = [
    [16.9, -4.5], [16.2, -0.8], [17.2, 5.6], [15.1, 4.6], [16.6, 9.2], [13.0, 8.6], [17.0, 12.4], [15.4, 12.8], [12.4, 13.9],
    [12.6, 17.1], [14.9, 17.5], [16.3, 17.2], [13.9, 14.9], [11.9, 5.4], [11.8, 10.8], [-3.9, 1.2], [-3.6, -5.6], [-1.2, 3.1],
    [2.8, 3.0], [8.4, 3.2], [1.0, -5.0], [6.8, -7.4], [-2.6, -9.0], [10.4, -3.0], [13.4, -7.0], [16.4, -11.0], [3.2, -16.6], [12.8, -16.8],
  ];
  for (const [cx, cz] of clumps) {
    const tall = r.range(0.55, 1.35);
    const base = r.pick([0x4f8f46, 0x3f7a52, 0x7a9a3a, 0x8a7a34, 0x2f6e58]);
    const n = r.int(12, 22);
    for (let k = 0; k < n; k++) {
      const x = Math.min(17.8, cx + r.range(-0.42, 0.42)), z = Math.min(17.8, Math.max(-17.8, cz + r.range(-0.42, 0.42)));
      const L = tall * r.range(0.5, 1.1);
      const geo = new THREE.PlaneGeometry(r.range(0.06, 0.12), L, 1, 8);
      const p = geo.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const h = p.getY(i) / L + 0.5;
        p.setX(i, p.getX(i) * (1 - h * 0.8) + Math.sin(h * 5 + k) * 0.06 * h);
        p.setZ(i, Math.sin(h * 3 + k * 2) * 0.12 * h);
      }
      geo.computeVertexNormals();
      grass.add(geo, {
        p: [x, seabedY(x, z) + L / 2 - 0.02, z], r: [0, r() * 6.28, r.range(-0.2, 0.2)], c: base,
        sway: (lx, ly) => Math.pow(Math.max(0, ly / L + 0.5), 1.5) * 1.5, phase: cx * 2.1 + cz + k * 0.35, line: 0.35,
      });
    }
  }

  // 海星
  for (let k = 0; k < 16; k++) {
    const x = r.range(11.4, 17.4), z = r.range(-9, 17.4);
    const col = r.pick([0xe0704a, 0xd8533f, 0xe8a04a]);
    b.group([x, seabedY(x, z) + 0.07, z], [r.range(-0.2, 0.2), r() * 6.28, 0], () => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.rod([0, 0.02, 0], [Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19], 0.045, { r2: 0.012, c: col });
      }
      b.sphere(0.055, { s: [1, 0.55, 1], p: [0, 0.02, 0], c: col });
    });
  }
  // 空瓶与旧木箱
  b.group([14.9, seabedY(14.9, 8.8) + 0.1, 8.8], [0, 0.7, Math.PI / 2 - 0.15], () => {
    b.cyl(0.09, 0.09, 0.34, 12, { c: 0x6fb89a, spec: 1 });
    b.cyl(0.035, 0.085, 0.09, 12, { p: [0, 0.215, 0], c: 0x6fb89a, spec: 1 });
    b.cyl(0.035, 0.035, 0.07, 10, { p: [0, 0.29, 0], c: 0xd9b56a, spec: 1 });
  });
  b.group([15.3, seabedY(15.3, 14.0) + 0.2, 14.0], [0.25, 0.5, 0.4], () => {
    b.box(0.72, 0.46, 0.52, { c: 0x6e5a42, bevel: 0.03 });
    for (const y of [-0.17, 0.17]) b.box(0.76, 0.07, 0.56, { p: [0, y, 0], c: 0x8a7452 });
  });

  scene.add(b.mesh(toonMaterial({}), { castShadow: false }));
  scene.add(grass.mesh(toonMaterial({ sway: 'water', double: true }), { castShadow: false }));
}

export function buildBase(scene) {
  const g = TX.groundTextures();
  const groundMat = toonMaterial({ ground: true, groundTex: g.map, maskTex: g.mask });

  // ── 码头地面 ──
  const gb = new Builder();
  const land = [
    [-HALF, -11], [-5, -11], [-5, 4], [11, 4], [11, SLIPWAY.z0], [SLIPWAY.x0, SLIPWAY.z0],
    [SLIPWAY.x0, SLIPWAY.z1], [11, SLIPWAY.z1], [11, HALF], [-HALF, HALF],
  ];
  gb.add(shapeXZ(land), { p: [0, QUAY_Y, 0], c: 0xffffff, spec: 0.35, wet: 0.35, line: 0.0 });
  const ground = gb.mesh(groundMat);
  scene.add(ground);

  // ── 岸壁 ──
  const wallMat = toonMaterial({ wall: true });
  const wb = new Builder();
  blockWall(wb, { from: [-5, 4], to: [11, 4], n: [0, -1], yTop: QUAY_Y - 0.24, yBot: SEABED_Y - 0.3, seed: 101 });
  blockWall(wb, { from: [11, 4], to: [11, SLIPWAY.z0], n: [1, 0], yTop: QUAY_Y - 0.24, yBot: SEABED_Y - 0.3, seed: 102 });
  blockWall(wb, { from: [11, SLIPWAY.z0], to: [11, SLIPWAY.z1], n: [1, 0], yTop: slipY(11) - 0.12, yBot: SEABED_Y - 0.3, seed: 103 });
  blockWall(wb, { from: [11, SLIPWAY.z1], to: [11, HALF], n: [1, 0], yTop: QUAY_Y - 0.24, yBot: SEABED_Y - 0.3, seed: 104 });
  blockWall(wb, { from: [-5, -HALF], to: [-5, 4], n: [1, 0], yTop: QUAY_Y - 0.24, yBot: SEABED_Y - 0.3, seed: 105 });
  // 压顶石
  const coping = (from, to, n, seed) => {
    const r = rng(seed);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const ux = (to[0] - from[0]) / len, uz = (to[1] - from[1]) / len;
    const ry = Math.atan2(n[0], n[1]);
    let s = 0;
    while (s < len - 0.01) {
      let w = r.range(1.6, 2.2);
      if (len - s - w < 0.8) w = len - s;
      wb.box(w - 0.025, 0.25, 0.5, {
        p: [from[0] + ux * (s + w / 2) - n[0] * 0.17, QUAY_Y - 0.122, from[1] + uz * (s + w / 2) - n[1] * 0.17],
        r: [0, ry, 0], c: r.pick([0xd3d6d0, 0xcbd0cc, 0xdadbd2]), bevel: 0.035, seg: 1, spec: 0.3, wet: 0.4, line: 0.9,
      });
      s += w;
    }
  };
  coping([-5, 4], [11, 4], [0, -1], 201);
  coping([11, 4], [11, SLIPWAY.z0], [1, 0], 202);
  coping([11, SLIPWAY.z1], [11, HALF], [1, 0], 203);
  coping([-5, -11], [-5, 4], [1, 0], 204);
  scene.add(wb.mesh(wallMat));

  // ── 剖面地层（陆地一侧） ──
  const secTex = TX.sectionTexture();
  const secMat = toonMaterial({ map: secTex });
  const sb = new Builder();
  const secStrip = (from, to, topFn, botFn, n, uScale = 7) => {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.round(len / 0.5));
    for (let i = 0; i < steps; i++) {
      const a = i / steps, c = (i + 1) / steps;
      const p0 = [from[0] + (to[0] - from[0]) * a, from[1] + (to[1] - from[1]) * a];
      const p1 = [from[0] + (to[0] - from[0]) * c, from[1] + (to[1] - from[1]) * c];
      const t0 = topFn(p0[0], p0[1]), t1 = topFn(p1[0], p1[1]);
      const u0 = (len * a) / uScale, u1 = (len * c) / uScale;
      const b0 = botFn(p0[0], p0[1]), b1 = botFn(p1[0], p1[1]);
      const uv = (u, y, top) => [u, clamp(1 - (top - y) / 5.8, 0, 1)];
      let A = [p0[0], b0, p0[1]], B = [p1[0], b1, p1[1]], C = [p1[0], t1, p1[1]], D = [p0[0], t0, p0[1]];
      let uvs = [uv(u0, b0, t0), uv(u1, b1, t1), uv(u1, t1, t1), uv(u0, t0, t0)];
      // 保证法线朝外
      const ex = B[0] - A[0], ez = B[2] - A[2];
      const nx = -ez, nz = ex; // cross(e, up) 的水平分量
      if (nx * n[0] + nz * n[1] < 0) {
        [A, B, C, D] = [B, A, D, C];
        uvs = [uvs[1], uvs[0], uvs[3], uvs[2]];
      }
      sb.quad(A, B, C, D, { uvs, c: 0xffffff, line: 0.5 });
    }
  };
  const flat = () => QUAY_Y;
  const floorY = () => BASE_Y;
  secStrip([-HALF, HALF], [11, HALF], flat, floorY, [0, 1]);
  secStrip([-HALF, -11], [-HALF, HALF], flat, floorY, [-1, 0]);
  secStrip([-HALF, -HALF], [-HALF, -11], (x, z) => hillHeight(x, z), floorY, [-1, 0]);
  secStrip([-HALF, -HALF], [-5, -HALF], (x, z) => hillHeight(x, z), floorY, [0, -1]);
  // 水域一侧的海床剖面
  const bed = (x, z) => seabedY(x, z);
  secStrip([11, HALF], [HALF, HALF], bed, floorY, [0, 1]);
  secStrip([HALF, HALF], [HALF, -HALF], bed, floorY, [1, 0]);
  secStrip([HALF, -HALF], [-5, -HALF], bed, floorY, [0, -1]);
  scene.add(sb.mesh(secMat));

  // 剖面里嵌着的石块、管道与切开的岸壁砌块
  const rb = new Builder();
  const r = rng(301);
  const faces = [
    { from: [-HALF, HALF], to: [11, HALF], n: [0, 1], n2: 70 },
    { from: [-HALF, -11], to: [-HALF, HALF], n: [-1, 0], n2: 60 },
  ];
  for (const f of faces) {
    for (let i = 0; i < f.n2; i++) {
      const t = r();
      const x = f.from[0] + (f.to[0] - f.from[0]) * t, z = f.from[1] + (f.to[1] - f.from[1]) * t;
      const y = r.range(BASE_Y + 0.25, QUAY_Y - 0.65);
      const s = r.range(0.09, 0.26);
      rb.ico(s, 0, {
        p: [x + f.n[0] * 0.02, y, z + f.n[1] * 0.02], r: [r() * 3, r() * 3, r() * 3], s: [1.2, 0.8, 1],
        c: r.pick([0xb9b2a2, 0x9b958b, 0xcfc5ae, 0x827b73]), line: 0.9,
      });
    }
    // 顶部混凝土面层
    const len = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
    const ry = Math.atan2(f.n[0], f.n[1]);
    let s = 0;
    while (s < len - 0.01) {
      let w = r.range(2.2, 3.4);
      if (len - s - w < 1) w = len - s;
      const t = (s + w / 2) / len;
      rb.box(w - 0.03, 0.32, 0.14, {
        p: [f.from[0] + (f.to[0] - f.from[0]) * t - f.n[0] * 0.05, QUAY_Y - 0.161, f.from[1] + (f.to[1] - f.from[1]) * t - f.n[1] * 0.05],
        r: [0, ry, 0], c: r.pick([0xc9ccc6, 0xbfc4c1, 0xd2d3ca]), bevel: 0.02, seg: 1,
      });
      s += w;
    }
  }
  // 南侧剖面东端：切开的岸壁砌块
  for (let row = 0; row < 9; row++) {
    const y = QUAY_Y - 0.6 - row * 0.56;
    if (y < BASE_Y + 0.3) break;
    const w = 1.45 + (row % 2) * 0.45 + row * 0.06;
    rb.box(w, 0.51, 0.16, { p: [11 - w / 2 - 0.02, y, HALF - 0.04], c: row % 2 ? 0xb6bbb4 : 0xc4c6bc, bevel: 0.03, seg: 1 });
  }
  // 排水管断面
  for (const [x, y] of [[-9.5, -0.6], [1.5, -1.9]]) {
    rb.torus(0.32, 0.08, { p: [x, y, HALF + 0.03], c: 0x8f9a97, rs: 8, ts: 20 });
    rb.circle(0.3, 20, { p: [x, y, HALF + 0.035], c: 0x2f3b3c });
  }
  scene.add(rb.mesh(toonMaterial({})));

  // ── 海床 ──
  const fb = new Builder();
  const cell = 0.6;
  const sandA = rgb(0xc9c6a8), sandB = rgb(0x8f9c8c), sandC = rgb(0xb5ab90);
  for (let x = -5; x < HALF - 1e-3; x += cell) {
    for (let z = -HALF; z < HALF - 1e-3; z += cell) {
      const x1 = Math.min(x + cell, HALF), z1 = Math.min(z + cell, HALF);
      const cx = (x + x1) / 2, cz = (z + z1) / 2;
      if (!inWater(cx, cz)) continue;
      const xx0 = cz >= 4 ? Math.max(x, 11) : x;
      if (x1 - xx0 < 0.01) continue;
      const pts = [[xx0, z1], [x1, z1], [x1, z], [xx0, z]].map(([a, c]) => [a, seabedY(a, c), c]);
      const n = vnoise(cx * 0.55, cz * 0.55);
      const col = n > 0.6 ? mixRgb(sandA, sandC, vnoise(cx * 2, cz * 2)) : mixRgb(sandB, sandC, n);
      fb.quad(pts[0], pts[1], pts[2], pts[3], { c: col, line: 0 });
    }
  }
  const stones = [new THREE.IcosahedronGeometry(1, 0), new THREE.DodecahedronGeometry(1, 0)];
  const rs = rng(401);
  let placed = 0;
  while (placed < 1500) {
    const x = rs.range(-4.9, HALF - 0.1), z = rs.range(-HALF + 0.1, HALF - 0.1);
    if (!inWater(x, z) || (z >= 3.9 && x < 11.1)) continue;
    placed++;
    const big = rs() < 0.045;
    const s = big ? rs.range(0.22, 0.55) : rs.range(0.035, 0.13);
    fb.add(stones[rs.int(0, 1)], {
      p: [x, seabedY(x, z) + s * 0.25, z], r: [rs() * 3, rs() * 6, rs() * 3], s: [s * rs.range(0.9, 1.5), s * rs.range(0.5, 0.8), s],
      c: rs.pick([0xb7b9ac, 0x8b948f, 0xd2cdb4, 0x6f7d7c, 0xa49a84]), line: big ? 0.8 : 0.35,
    });
  }
  // 岸壁脚下抛石
  for (const [from, to] of [[[-4.6, 3.5], [10.8, 3.5]], [[11.5, 4.3], [11.5, 17.5]], [[-4.5, -17], [-4.5, 3.4]]]) {
    for (let i = 0; i < 46; i++) {
      const t = rs();
      const x = from[0] + (to[0] - from[0]) * t + rs.range(-0.3, 0.35), z = from[1] + (to[1] - from[1]) * t + rs.range(-0.35, 0.3);
      const s = rs.range(0.18, 0.45);
      fb.add(stones[rs.int(0, 1)], {
        p: [x, seabedY(x, z) + s * 0.2, z], r: [rs() * 3, rs() * 6, rs() * 3], s: [s * 1.2, s * 0.7, s],
        c: rs.pick([0x9aa39e, 0x808a87, 0xb3b5a6]),
      });
    }
  }
  scene.add(fb.mesh(toonMaterial({})));

  seabedDetails(scene);

  // ── 底托（收藏模型的木座） ──
  const pb = new Builder();
  const W = HALF * 2;
  const wood = (lx, ly, lz) => {
    const n = vnoise(lx * 0.35 + lz * 0.35, ly * 14) * 0.7 + vnoise(lx * 2 + lz * 2, ly * 40) * 0.3;
    return mixRgb(rgb(0x5b3a28), rgb(0x8a5c3c), n);
  };
  const sideBox = (w, h, d, p, o) => {
    // 长边细分，让木纹有变化
    const geo = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.6)), 6, Math.max(1, Math.round(d / 0.6)));
    pb.add(geo, { p, colorFn: wood, ...o });
  };
  const yC = BASE_Y - PLINTH_H / 2;
  sideBox(W + 0.9, PLINTH_H, 0.45, [0, yC, HALF + 0.225], { spec: 0.5 });
  sideBox(W + 0.9, PLINTH_H, 0.45, [0, yC, -HALF - 0.225], { spec: 0.5 });
  sideBox(0.45, PLINTH_H, W, [HALF + 0.225, yC, 0], { spec: 0.5 });
  sideBox(0.45, PLINTH_H, W, [-HALF - 0.225, yC, 0], { spec: 0.5 });
  pb.box(W, 0.3, W, { p: [0, BASE_Y - 0.16, 0], c: 0x4a2f22 });
  // 黄铜镶线与铭牌
  for (const [w, d, x, z] of [[W + 0.98, 0.06, 0, HALF + 0.47], [W + 0.98, 0.06, 0, -HALF - 0.47], [0.06, W + 0.98, HALF + 0.47, 0], [0.06, W + 0.98, -HALF - 0.47, 0]]) {
    pb.box(w, 0.07, d, { p: [x, BASE_Y - 0.16, z], c: 0xd9b56a, spec: 0.9 });
    pb.box(w, 0.05, d, { p: [x, BASE_Y - PLINTH_H + 0.16, z], c: 0xd9b56a, spec: 0.9 });
  }
  scene.add(pb.mesh(toonMaterial({})));

  const plq = new Builder();
  const tex = TX.plaque();
  plq.plane(4.6, 0.86, { p: [-2.0, yC, HALF + 0.485], c: 0xffffff, spec: 0.7 });
  scene.add(plq.mesh(toonMaterial({ map: tex })));
  const frame = new Builder();
  frame.box(4.76, 1.0, 0.05, { p: [-2.0, yC, HALF + 0.455], c: 0x6e5128, bevel: 0.02 });
  scene.add(frame.mesh(toonMaterial({})));

  return { groundTex: g };
}

export { STEPS };
