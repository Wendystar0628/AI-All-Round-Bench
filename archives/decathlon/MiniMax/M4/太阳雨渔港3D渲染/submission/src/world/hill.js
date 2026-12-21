// 远角山坡：梯田地形、石垣、绿树、瓦顶民家
import * as THREE from 'three';
import { B, HILL, BW, ARM_Z0 } from './layout.js';
import { hillY } from './base.js';
import { Builder, M, box, cyl, sph, quad, rectXY, rectZY, rectXZ, setColor, colorBy, merge, setSway, register } from '../core/geo.js';
import { toon, MAT } from '../core/toon.js';
import * as TX from '../core/textures.js';
import { RNG, fbm, vnoise, smooth, TAU, lerp, hash1 } from '../core/util.js';

export function buildHill(scene, base) {
  const b = new Builder();
  const rng = new RNG(505);
  const out = {};
  const { x0, x1, z0, z1 } = HILL;

  // ---- 地形 ----
  {
    const step = 0.25, nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
    const pos = [], col = [], idx = [];
    const c = new THREE.Color(), grass = [0x7fb86a, 0x6aa85e, 0x8cc474, 0x5f9c58], stone = [0xb5b8ab, 0xa3a89c, 0xc3c5b8];
    const path = [[12.3, -11.0], [12.3, -12.6], [13.6, -13.8], [15.2, -14.6], [15.4, -16.2], [16.8, -17.2]];
    const dPath = (x, z) => { let m = 1e9; for (let i = 0; i < path.length - 1; i++) { const [ax, az] = path[i], [bx, bz] = path[i + 1]; const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); m = Math.min(m, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az))); } return m; };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      pos.push(x, hillY(x, z), z);
      const hx = hillY(x + 0.12, z) - hillY(x - 0.12, z), hz = hillY(x, z + 0.12) - hillY(x, z - 0.12);
      const steep = Math.hypot(hx, hz) > 0.42;
      const n = vnoise(x * 1.1 + 3, z * 1.1 + 8), n2 = fbm(x * 0.5, z * 0.5, 2);
      if (dPath(x, z) < 0.42) c.set(0xd6d2c2);
      else if (steep) c.set(stone[Math.floor(n * 3) % 3]);
      else c.set(grass[Math.floor((n2 * 2.2 + n * 0.6) * 2) % 4]);
      col.push(c.r, c.g, c.b);
    }
    const vid = (i, j) => j * (nx + 1) + i;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      if (x < 11 - 1e-6 && z > BW.z0 - 1e-6) continue; // 码头延伸段
      const a = vid(i, j), bb = vid(i + 1, j), cc = vid(i + 1, j + 1), d = vid(i, j + 1);
      idx.push(a, d, cc, a, cc, bb);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, MAT.paint);
    m.castShadow = true; m.receiveShadow = true; m.layers.set(0); register(m);
    scene.add(m);
    // 石垣（南缘、码头延伸段西缘）
    const wall = (ax, az, bx, bz, facing) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const xa = lerp(ax, bx, t0), za = lerp(az, bz, t0), xb = lerp(ax, bx, t1), zb = lerp(az, bz, t1);
        const ya = hillY(xa, za) + 0.12, yb = hillY(xb, zb) + 0.12;
        const u0 = Math.hypot(xa - ax, za - az) / 3, u1 = Math.hypot(xb - ax, zb - az) / 3;
        let q;
        if (facing === 's') q = quad([xa, 0, za], [xb, 0, zb], [xb, yb, zb], [xa, ya, za], [[u0, 0], [u1, 0], [u1, ya / 3], [u0, yb / 3]]);
        else q = quad([xb, 0, zb], [xa, 0, za], [xa, ya, za], [xb, yb, zb], [[u1, 0], [u0, 0], [u0, ya / 3], [u1, yb / 3]]);
        b.add(q, base.mats.stone);
        // 压顶石
        b.add(box(Math.hypot(xb - xa, zb - za) + 0.02, 0.1, 0.26), MAT.paint, M((xa + xb) / 2, (ya + yb) / 2 + 0.02, (za + zb) / 2, 0, Math.atan2(-(zb - za), xb - xa), 0), 0xc9cbc0);
      }
    };
    wall(11, z1, x1, z1, 's');
    wall(11, BW.z0, 11, z1, 'w');
    // 石阶小径
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.42);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t);
        b.add(box(0.7, 0.16, 0.44), MAT.paint, M(x, hillY(x, z) + 0.05, z, 0, Math.atan2(-(bz - az), bx - ax), 0), k % 2 ? 0xd9d5c6 : 0xcfcabb);
      }
    }
    out.path = path;
  }

  // ---- 民家 ----
  const houses = [
    { x: 12.7, z: -14.8, yaw: 0.12, w: 2.2, d: 1.7, roof: 0x4d5d70, wall: 0xf1ede2, kind: 'gable' },
    { x: 16.7, z: -13.5, yaw: -0.2, w: 2.4, d: 1.8, roof: 0xa9623c, wall: 0xe9e2d0, kind: 'gable' },
    { x: 17.6, z: -17.6, yaw: -0.1, w: 2.3, d: 1.8, roof: 0x586a7c, wall: 0xf3efe6, kind: 'hip' },
  ];
  const tileTex = { 0x4d5d70: TX.tileTex('#52627a', '#73869c', '#33404f'), 0xa9623c: TX.tileTex('#b06a44', '#cc8a5e', '#7d452c'), 0x586a7c: TX.tileTex('#5c6f82', '#7f93a6', '#3a4856') };
  const tileMats = {};
  for (const k in tileTex) tileMats[k] = toon({ map: tileTex[k], sheen: 0.25, spec: 0.5, specT: 0.6, shin: 40 });
  out.houses = [];
  for (const h of houses) {
    const y = hillY(h.x, h.z) + 0.1;
    const hb = new Builder();
    const hw = h.w / 2, hd = h.d / 2, wh = 1.55;
    // 石基
    hb.add(box(h.w + 0.5, 1.4, h.d + 0.5), MAT.paint, M(0, -0.6, 0), 0xb4b6aa);
    // 墙
    hb.add(box(h.w, wh, h.d), MAT.paint, M(0, 0.1 + wh / 2, 0), h.wall);
    hb.add(box(h.w + 0.02, 0.32, h.d + 0.02), MAT.paint, M(0, 0.26, 0), 0x8f7a62);          // 腰板
    // 窗与门（朝南 / 朝西）
    const win = (x, yy, z, w, hh, ry) => {
      hb.add(box(w + 0.1, hh + 0.1, 0.05), MAT.paint, M(x, yy, z, 0, ry, 0), 0xf7f5ee);
      hb.add(box(w, hh, 0.07), MAT.paint, M(x, yy, z, 0, ry, 0), 0x4a6a78);
      hb.add(box(0.03, hh, 0.09), MAT.paint, M(x, yy, z, 0, ry, 0), 0xf7f5ee);
    };
    win(-hw * 0.45, 1.05, hd + 0.01, 0.62, 0.5, 0); win(hw * 0.5, 1.05, hd + 0.01, 0.5, 0.5, 0);
    win(-hw - 0.01, 1.05, 0, 0.6, 0.48, Math.PI / 2);
    hb.add(box(0.55, 1.05, 0.06), MAT.paint, M(0.05, 0.62, hd + 0.01), 0x7a5a40);
    hb.add(box(0.75, 0.06, 0.3), MAT.paint, M(0.05, 0.1, hd + 0.14), 0xb9b6a8);
    // 屋面
    const ov = 0.34, rh = h.kind === 'hip' ? 0.95 : 1.0, rw = hw + ov, rd = hd + ov, y0 = 0.1 + wh, ridge = y0 + rh;
    const tm = tileMats[h.roof];
    const slope = Math.hypot(rd, rh), v1 = slope / 0.9, u1 = (h.w + ov * 2) / 0.9;
    hb.add(quad([-rw, y0 - 0.1, rd], [rw, y0 - 0.1, rd], [rw * (h.kind === 'hip' ? 0.45 : 1), ridge, 0], [-rw * (h.kind === 'hip' ? 0.45 : 1), ridge, 0], [[0, 0], [u1, 0], [u1, v1], [0, v1]]), tm);
    hb.add(quad([rw, y0 - 0.1, -rd], [-rw, y0 - 0.1, -rd], [-rw * (h.kind === 'hip' ? 0.45 : 1), ridge, 0], [rw * (h.kind === 'hip' ? 0.45 : 1), ridge, 0], [[0, 0], [u1, 0], [u1, v1], [0, v1]]), tm);
    // 山墙三角
    const gx = h.kind === 'hip' ? 0.45 : 1;
    for (const s of [-1, 1]) {
      const x = s * hw;
      const tri = new THREE.BufferGeometry();
      const P = s > 0 ? [x, y0, hd, x, y0, -hd, x, y0 + rh * (hd / rd), 0] : [x, y0, -hd, x, y0, hd, x, y0 + rh * (hd / rd), 0];
      tri.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tri.computeVertexNormals();
      hb.add(tri, MAT.paint, null, h.wall);
    }
    if (h.kind === 'hip') {
      for (const s of [-1, 1]) {
        const x = s * rw;
        const tri = new THREE.BufferGeometry();
        const P = s > 0 ? [x, y0 - 0.1, -rd, x, y0 - 0.1, rd, x * 0.45, ridge, 0] : [x, y0 - 0.1, rd, x, y0 - 0.1, -rd, x * 0.45, ridge, 0];
        tri.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); tri.computeVertexNormals();
        hb.add(tri, tm);
      }
    }
    // 屋脊
    const rl = h.kind === 'hip' ? rw * 0.9 : rw * 2 + 0.1;
    hb.add(box(rl, 0.13, 0.16), MAT.paint, M(0, ridge + 0.03, 0), h.roof);
    hb.add(box(rl + 0.06, 0.05, 0.22), MAT.paint, M(0, ridge - 0.05, 0), 0xe9e6dc);
    // 檐下
    hb.add(box(h.w + ov * 2 - 0.1, 0.07, h.d + ov * 2 - 0.1), MAT.paint, M(0, y0 - 0.12, 0), 0x8a745c);
    b.mergeBuilder(hb, M(h.x, y, h.z, 0, h.yaw, 0));
    out.houses.push({ ...h, y });
  }

  // ---- 树 ----
  {
    const parts = [];
    const palette = [[0x5fa35a, 0x3f7f4f, 0x93c76c], [0x6fae5c, 0x4a8a52, 0xa8d274], [0x4f9460, 0x35704c, 0x7fba70], [0x8cbf5e, 0x5f9a50, 0xbcd97a]];
    const occupied = houses.map((h) => [h.x, h.z, 1.5]);
    const spots = [];
    let guard = 0;
    while (spots.length < 34 && guard++ < 900) {
      const x = rng.range(x0 + 0.5, x1 - 0.5), z = rng.range(z0 + 0.5, z1 - 0.5);
      if (x < 11.4 && z > BW.z0 - 0.4) continue;
      if (occupied.some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r + 0.45)) continue;
      if (spots.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 1.0)) continue;
      // 小径留空
      let near = false;
      for (const p of out.path) if (Math.hypot(x - p[0], z - p[1]) < 0.9) near = true;
      if (near) continue;
      spots.push([x, z]);
    }
    for (const [x, z] of spots) {
      const y = hillY(x, z), s = rng.range(0.8, 1.25), pal = rng.pick(palette);
      const th = rng.range(0.7, 1.1) * s;
      const trunk = cyl(0.06 * s, 0.1 * s, th, 6); trunk.translate(0, th / 2, 0);
      setColor(trunk, 0x8a6a4c);
      setSway(trunk, (px, py) => 0.25 * py / th);
      const tg = trunk.applyMatrix4(M(x, y - 0.05, z));
      parts.push(tg);
      const n = rng.int(2, 4), cy = y + th + 0.35 * s;
      const cs = new THREE.Color(pal[1]), cm = new THREE.Color(pal[0]), ct = new THREE.Color(pal[2]);
      for (let k = 0; k < n; k++) {
        const r = rng.range(0.55, 0.85) * s * (k === 0 ? 1.15 : 0.85);
        const g = new THREE.IcosahedronGeometry(r, 1);
        const ox = k === 0 ? 0 : rng.range(-0.5, 0.5) * s, oz = k === 0 ? 0 : rng.range(-0.5, 0.5) * s, oy = k === 0 ? 0.15 * s : rng.range(-0.25, 0.3) * s;
        g.scale(1, 0.82, 1);
        g.translate(x + ox, cy + oy, z + oz);
        const p = g.attributes.position, col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          const t = (p.getY(i) - (cy - 0.7 * s)) / (1.5 * s), nn = hash1(Math.round(p.getX(i) * 13) + Math.round(p.getY(i) * 29) + Math.round(p.getZ(i) * 17));
          const c = t < 0.36 ? cs : (t > 0.72 || (nn > 0.8 && t > 0.5) ? ct : cm);
          col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        setSway(g, (px, py) => 0.45 + 0.55 * Math.min(1, Math.max(0, (py - y) / (th + 1.2 * s))));
        g.computeVertexNormals();
        parts.push(g);
      }
    }
    const mat = toon({ vertexColors: true, sway: { amp: 0.11, freq: 1.5, phase: 0.9, dir: [WINDX, 0, WINDZ], osc: 0.35, gustOsc: 1.6, lean: 1.1, lift: 0.15 }, edge: 0.9 });
    const m = new THREE.Mesh(merge(parts), mat);
    m.castShadow = true; m.receiveShadow = true; m.layers.set(0); register(m);
    m.customDepthMaterial = mat.userData.depth;
    scene.add(m);
    out.trees = m;
  }

  // 电线杆（山坡脚下）
  {
    b.add(cyl(0.07, 0.09, 5.2, 8), MAT.paint, M(11.3, 2.6, -12.4), 0x9a9c96);
    b.add(box(1.1, 0.07, 0.07), MAT.paint, M(11.3, 4.7, -12.4), 0x7d7f7a);
    b.add(cyl(0.13, 0.13, 0.34, 8), MAT.paint, M(11.3, 4.2, -12.4), 0x8a8c86);
  }

  b.build(scene);
  return out;
}
const WINDX = 0.8, WINDZ = 0.6;
