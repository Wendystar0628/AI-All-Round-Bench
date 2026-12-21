// 水下环境：海床、碎石、旧轮胎、锚链、海草、藤壶、牡蛎、海藻、鱼群
import * as THREE from 'three';
import { B, BOTTOM_Y, WATER_Y, FRONT_Z, ARM_X, ARM_Z0, BW, PLAT, TETRAPODS } from './layout.js';
import { seabedY } from './base.js';
import { Builder, M, box, cyl, sph, tor, quad, rectXY, rectZY, setColor, colorBy, flat, merge, setSway, register, pipe, tube } from '../core/geo.js';
import { toon, MAT } from '../core/toon.js';
import { RNG, fbm, vnoise, smooth, TAU, lerp, hash1, sat } from '../core/util.js';
import { wakeEnv } from './story.js';

export function buildUnderwater(scene, base) {
  const b = new Builder();
  const rng = new RNG(202);
  const out = {};

  // ---- 海床 ----
  {
    const x0 = -B, x1 = ARM_X, z0 = -B, z1 = FRONT_Z, nx = 64, nz = 60;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = seabedY(x, z);
      pos.setY(i, y);
      const n = fbm(x * 0.3 + 5, z * 0.3 + 1, 3), n2 = vnoise(x * 1.3, z * 1.3);
      const dWall = Math.min(ARM_X - x, FRONT_Z - z);
      c.set(n2 > 0.62 ? 0x8fb596 : n > 0.56 ? 0xc9bd98 : n < 0.42 ? 0xa9a283 : 0xd9cda8);
      if (dWall < 1.2) c.lerp(new THREE.Color(0xb7b3a2), 0.5);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const seabed = new THREE.Mesh(g, MAT.paint);
    seabed.receiveShadow = true; seabed.layers.set(0); register(seabed);
    scene.add(seabed);
    out.seabed = seabed;
    // 剖面裙边
    const sk = (pts, fixed, dir, facing) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [a0, y0] = pts[i], [a1, y1] = pts[i + 1], v0 = (y0 - BOTTOM_Y) / 4, v1 = (y1 - BOTTOM_Y) / 4;
        let q;
        if (dir === 'z') q = facing > 0
          ? quad([fixed, BOTTOM_Y, a1], [fixed, BOTTOM_Y, a0], [fixed, y0, a0], [fixed, y1, a1], [[a1 / 8, 0], [a0 / 8, 0], [a0 / 8, v0], [a1 / 8, v1]])
          : quad([fixed, BOTTOM_Y, a0], [fixed, BOTTOM_Y, a1], [fixed, y1, a1], [fixed, y0, a0], [[a0 / 8, 0], [a1 / 8, 0], [a1 / 8, v1], [a0 / 8, v0]]);
        else q = facing > 0
          ? quad([a0, BOTTOM_Y, fixed], [a1, BOTTOM_Y, fixed], [a1, y1, fixed], [a0, y0, fixed], [[a0 / 8, 0], [a1 / 8, 0], [a1 / 8, v1], [a0 / 8, v0]])
          : quad([a1, BOTTOM_Y, fixed], [a0, BOTTOM_Y, fixed], [a0, y0, fixed], [a1, y1, fixed], [[a1 / 8, 0], [a0 / 8, 0], [a0 / 8, v0], [a1 / 8, v1]]);
        b.add(q, base.mats.sand);
      }
    };
    const n = 60, pL = [], pB = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(-B, FRONT_Z, i / n); pL.push([z, seabedY(-B, z)]);
      const x = lerp(-B, ARM_X, i / n); pB.push([x, seabedY(x, -B)]);
    }
    sk(pL, -B, 'z', -1); sk(pB, -B, 'x', -1);
  }

  // ---- 碎石 ----
  {
    const rock = (r, seed) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + (hash1(Math.round(x * 31) + Math.round(y * 57) + Math.round(z * 13) + seed) - 0.5) * 0.5;
        p.setXYZ(i, x * k, y * k * 0.7, z * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const spots = [];
    for (let i = 0; i < 70; i++) {
      let x = rng.range(-19.2, 8.3), z = rng.range(-19.2, 7.3);
      if (x > 8.2 && z < BW.z0) x = rng.range(-19, 8);
      spots.push([x, z, rng.range(0.12, 0.42)]);
    }
    for (const t of TETRAPODS) for (let k = 0; k < 3; k++) spots.push([t.x + rng.range(-1.3, 1.3), t.z + rng.range(-1.3, 1.3), rng.range(0.18, 0.45)]);
    // 西侧水体剖面外能直接看到的几块碎石
    for (const [x, z, r] of [[-18.6, -2.5, 0.42], [-17.9, -0.9, 0.3], [-18.8, -4.9, 0.36], [-17.5, -3.9, 0.28], [-18.2, 0.7, 0.32], [-18.9, -1.7, 0.25]]) spots.push([x, z, r]);
    for (const [x, z, r] of spots) {
      if (x > 8.4 && z < BW.z0 + 0.5) continue;
      const y = seabedY(x, z);
      b.add(rock(r, x * 7 + z * 3), MAT.paint, M(x, y + r * 0.25, z, rng.range(-0.4, 0.4), rng.next() * TAU, rng.range(-0.4, 0.4)), rng.pick([0x9aa39c, 0xb4b8ac, 0x868f8a, 0xc4c6b8]));
    }
  }

  // ---- 沉底旧轮胎 ----
  {
    const tire = (x, z, rx, ry, rz, s = 1) => {
      const y = seabedY(x, z) + 0.17 * s;
      const g = tor(0.4 * s, 0.17 * s, 10, 22);
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < g.attributes.position.count; i++) {
        const a = Math.atan2(g.attributes.position.getY(i), g.attributes.position.getX(i));
        const tread = Math.sin(a * 14) > 0.2 ? 1.0 : 0.82;
        col[i * 3] = 0.20 * tread; col[i * 3 + 1] = 0.24 * tread; col[i * 3 + 2] = 0.26 * tread;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      b.add(g, MAT.paint, M(x, y, z, rx, ry, rz));
    };
    tire(-7.6, 0.6, Math.PI / 2 + 0.16, 0.3, 0.1, 1.1);
    tire(-6.5, 1.5, Math.PI / 2 - 0.1, 1.1, 0.05, 1.0);
    tire(8.35, -4.6, 0.25, 0.0, 0.2, 1.0);
    tire(-13.4, -6.2, Math.PI / 2 + 0.2, 0.8, 0.0, 1.15);
    tire(-18.3, -1.3, 0.55, 1.35, 0.3, 1.2);      // 斜靠在西侧剖面附近，从水体剖面外侧能直接看到
  }

  // ---- 锚链与旧锚 ----
  const chainAnchor = (pts2, ax, az, ayaw) => {
    const pts = pts2.map(([x, z]) => new THREE.Vector3(x, seabedY(x, z) + 0.07, z));
    const curve = new THREE.CatmullRomCurve3(pts);
    const L = curve.getLength(), n = Math.floor(L / 0.19);
    const link = tor(0.115, 0.03, 6, 12);
    const links = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const yaw = Math.atan2(t.x, t.z);
      e.set(Math.PI / 2 + (i % 2 ? Math.PI / 2 : 0) * 0.92, yaw, 0, 'YXZ'); q.setFromEuler(e);
      m.compose(p, q, new THREE.Vector3(1.35, 1, 0.8));
      const g = link.clone().applyMatrix4(m);
      links.push(g);
    }
    const chain = merge(links);
    setColor(chain, 0x8a5c40);
    b.add(chain, MAT.paint);
    // 锚
    const ay = seabedY(ax, az) + 0.12;
    const am = M(ax, ay, az, 0.25, ayaw, 1.35);
    const parts = [cyl(0.045, 0.045, 1.25, 6).applyMatrix4(M(0, 0.6, 0)), tor(0.42, 0.05, 6, 14, Math.PI).applyMatrix4(M(0, 0.1, 0, 0, 0, Math.PI)), cyl(0.03, 0.03, 0.7, 6).applyMatrix4(M(0, 1.05, 0, 0, 0, Math.PI / 2)), tor(0.09, 0.025, 6, 10).applyMatrix4(M(0, 1.3, 0))];
    for (const s of [-1, 1]) parts.push(coneLike(0.09, 0.26).applyMatrix4(M(s * 0.42, 0.14, 0, 0, 0, s * 0.5)));
    const anchor = merge(parts); setColor(anchor, 0x6e4a38);
    b.add(anchor, MAT.paint, am);
  };
  chainAnchor([[8.2, -2.6], [6.4, -3.2], [4.2, -2.9], [2.0, -3.6], [0.2, -2.9], [-1.6, -3.3], [-3.4, -2.5]], -4.1, -2.2, 0.6);
  chainAnchor([[-19.1, -5.6], [-18.5, -4.7], [-18.7, -3.7], [-17.9, -3.0], [-17.2, -2.9]], -16.9, -2.7, 1.9);

  // ---- 海草 ----
  {
    const blades = [];
    const colors = [0x4f9a78, 0x3f8a6a, 0x6fb08a, 0x5aa884];
    const blade = (x, z, h, w, yaw, lean, col, base) => {
      const seg = 4, pos = [], idx = [], sw = [], cols = [];
      const c = new THREE.Color(col), cd = new THREE.Color(col).multiplyScalar(0.72);
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, ww = w * (1 - t * 0.85), yy = t * h, off = lean * t * t * h;
        const dx = Math.cos(yaw) * ww, dz = Math.sin(yaw) * ww, ox = Math.cos(yaw + 1.57) * off, oz = Math.sin(yaw + 1.57) * off;
        pos.push(x - dx + ox, base + yy, z - dz + oz, x + dx + ox, base + yy, z + dz + oz);
        sw.push(t * t, t * t);
        const cc = i < 2 ? cd : c;
        cols.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
        if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const clumps = [];
    for (let i = 0; i < 30; i++) {
      const x = rng.range(-18.5, 7.5), z = rng.range(-18.5, 6.8);
      if (x > 7.8 && z < BW.z0) continue;
      clumps.push([x, z]);
    }
    for (const [cx, cz] of [[-9.5, 3.2], [-5.2, -1.6], [-12.2, -3.4], [-3.0, -10.2], [3.6, 5.6], [-15.2, -11.6], [5.8, -1.2],
      [-18.8, -3.3], [-18.4, -0.2], [-17.9, -5.4], [-18.9, 1.5], [-17.3, -2.1], [-18.6, -6.6]]) clumps.push([cx, cz]);
    for (const [cx, cz] of clumps) {
      const n = rng.int(7, 12), base = seabedY(cx, cz) - 0.03;
      for (let k = 0; k < n; k++) {
        const a = rng.next() * TAU, r = rng.range(0, 0.32);
        blades.push(blade(cx + Math.cos(a) * r, cz + Math.sin(a) * r, rng.range(0.55, 1.35), rng.range(0.035, 0.06), rng.next() * TAU, rng.range(0.05, 0.3), rng.pick(colors), base));
      }
    }
    const mat = toon({ vertexColors: true, side: THREE.DoubleSide, sway: { amp: 0.2, freq: 1.15, phase: 1.3, dir: [0.7, 0, 0.35], osc: 1.0, gustOsc: 0, lean: 0, lift: 0.2 }, edge: 0.6 });
    const m = new THREE.Mesh(merge(blades), mat);
    m.layers.set(0); m.castShadow = false; m.receiveShadow = false; register(m);
    m.customDepthMaterial = mat.userData.depth;
    scene.add(m);
  }

  // ---- 岸壁附着：藤壶、牡蛎、海藻 ----
  {
    const wallPts = []; // [x, z, nx, nz] 墙面上的点
    const alongX = (xa, xb, z, nz) => { for (let x = xa; x < xb; x += 0.22) wallPts.push([x + rng.range(-0.08, 0.08), z, 0, nz]); };
    const alongZ = (za, zb, x, nx) => { for (let z = za; z < zb; z += 0.22) wallPts.push([x, z + rng.range(-0.08, 0.08), nx, 0]); };
    alongX(-19.8, 6.2, FRONT_Z, -1); alongX(-19.8, 6.2, FRONT_Z, -1);
    alongZ(-10.9, 5.2, ARM_X, -1); alongZ(-10.9, 5.2, ARM_X, -1);
    alongX(BW.x0 + 0.2, BW.x1, BW.z1, 1); alongX(BW.x0 + 0.2, BW.x1, BW.z0, -1);
    alongZ(PLAT.z0, PLAT.z1, PLAT.x0, -1);
    // 藤壶
    const cone = new THREE.ConeGeometry(0.05, 0.07, 6); cone.translate(0, 0.035, 0);
    setColor(cone, 0xffffff);
    const bn = [];
    for (const [x, z, nx, nz] of wallPts) {
      if (rng.chance(0.42)) continue;
      const k = rng.int(1, 5);
      for (let i = 0; i < k; i++) bn.push([x + rng.range(-0.12, 0.12) * Math.abs(nz) + nx * 0.0, rng.range(-1.0, -2.1), z + rng.range(-0.12, 0.12) * Math.abs(nx), nx, nz, rng.range(0.6, 1.5)]);
    }
    const im = register(new THREE.InstancedMesh(cone, MAT.paint, bn.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), c = new THREE.Color();
    bn.forEach(([x, y, z, nx, nz, s], i) => {
      d.set(nx, 0.15, nz).normalize(); q.setFromUnitVectors(up, d);
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m);
      const k = rng.range(0.82, 1.0); c.setRGB(0.93 * k, 0.94 * k, 0.88 * k); im.setColorAt(i, c);
    });
    im.layers.set(0); scene.add(im);
    // 牡蛎
    const og = new THREE.IcosahedronGeometry(0.1, 0); og.scale(1, 0.45, 0.75);
    setColor(og, 0xffffff);
    const on = [];
    for (const [x, z, nx, nz] of wallPts) {
      if (rng.chance(0.86)) continue;
      const k = rng.int(2, 6);
      for (let i = 0; i < k; i++) on.push([x + rng.range(-0.18, 0.18) * Math.abs(nz), rng.range(-1.15, -2.4), z + rng.range(-0.18, 0.18) * Math.abs(nx), nx, nz, rng.range(0.7, 1.6)]);
    }
    const oim = register(new THREE.InstancedMesh(og, MAT.paint, on.length));
    on.forEach(([x, y, z, nx, nz, s], i) => {
      q.setFromEuler(new THREE.Euler(rng.range(-0.5, 0.5), rng.next() * TAU, rng.range(-0.5, 0.5)));
      m.compose(new THREE.Vector3(x + nx * 0.03, y, z + nz * 0.03), q, new THREE.Vector3(s, s, s)); oim.setMatrixAt(i, m);
      const k = rng.range(0.75, 1.0); c.setRGB(0.62 * k, 0.66 * k, 0.6 * k); oim.setColorAt(i, c);
    });
    oim.layers.set(0); scene.add(oim);
    // 海藻（垂挂在岸壁下部）
    const ribbons = [];
    const cols = [0x6f8a4a, 0x8a7a3a, 0x4f7a5a, 0x7a9a52];
    for (const [x, z, nx, nz] of wallPts) {
      if (rng.chance(0.7)) continue;
      const top = rng.range(-2.4, -1.5), len = rng.range(0.6, 1.6), w = rng.range(0.05, 0.1), seg = 5;
      const c1 = new THREE.Color(rng.pick(cols)), c0 = new THREE.Color(c1).multiplyScalar(0.7);
      const pos = [], idx = [], sw = [], cl = [];
      const tx = Math.abs(nz), tz = Math.abs(nx);
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, ww = w * (1 - t * 0.6) * (1 + 0.3 * Math.sin(t * 9));
        const yy = top - t * len, out = 0.04 + 0.1 * Math.sin(t * 3.1);
        pos.push(x - tx * ww + nx * out, yy, z - tz * ww + nz * out, x + tx * ww + nx * out, yy, z + tz * ww + nz * out);
        sw.push(t, t);
        const cc = t < 0.3 ? c0 : c1; cl.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
        if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
      g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
      g.setIndex(idx); g.computeVertexNormals();
      ribbons.push(g);
    }
    const wm = toon({ vertexColors: true, side: THREE.DoubleSide, sway: { amp: 0.16, freq: 0.9, phase: 1.6, dir: [0.3, 0.25, 0.5], osc: 1.0, gustOsc: 0, lean: 0, lift: 0.1 }, edge: 0.6 });
    const rm = new THREE.Mesh(merge(ribbons), wm);
    rm.layers.set(0); register(rm); rm.customDepthMaterial = wm.userData.depth;
    scene.add(rm);
  }

  b.build(scene);

  // ---- 鱼群 ----
  out.fish = buildFish(scene);
  return out;
}

function coneLike(r, h) { const g = new THREE.ConeGeometry(r, h, 6); g.translate(0, h / 2, 0); return g; }

/** 鱼：实例化网格，逐帧更新矩阵 */
function buildFish(scene) {
  const rng = new RNG(77);
  const parts = [];
  const body = sph(1, 10, 8); body.scale(0.24, 0.085, 0.05);
  const bc = new Float32Array(body.attributes.position.count * 3);
  for (let i = 0; i < body.attributes.position.count; i++) {
    const y = body.attributes.position.getY(i), x = body.attributes.position.getX(i);
    const back = y > 0.02 ? 0.55 : 1.0, belly = y < -0.03 ? 1.12 : 1.0;
    bc[i * 3] = 0.62 * back * belly; bc[i * 3 + 1] = 0.80 * back * belly; bc[i * 3 + 2] = 0.88 * back * belly;
    if (x > 0.15) { bc[i * 3] *= 0.9; bc[i * 3 + 1] *= 0.9; bc[i * 3 + 2] *= 0.9; }
  }
  body.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const sw = (g, fn) => { const p = g.attributes.position; const a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = fn(p.getX(i)); g.setAttribute('aSway', new THREE.BufferAttribute(a, 1)); return g; };
  parts.push(sw(body, (x) => sat((0.1 - x) / 0.34) ** 1.5));
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.2, 0, 0, -0.36, 0.1, 0, -0.36, -0.1, 0, -0.2, 0, 0, -0.36, -0.1, 0, -0.36, 0.1, 0], 3));
  tail.computeVertexNormals(); setColor(tail, 0x7fa6b8);
  parts.push(sw(tail, () => 1));
  const fin = new THREE.BufferGeometry();
  fin.setAttribute('position', new THREE.Float32BufferAttribute([0.06, 0.075, 0, -0.08, 0.14, 0, -0.1, 0.07, 0, 0.06, 0.075, 0, -0.1, 0.07, 0, -0.08, 0.14, 0], 3));
  fin.computeVertexNormals(); setColor(fin, 0x7fa6b8);
  parts.push(sw(fin, () => 0.2));
  const geo = merge(parts);
  const mat = toon({ vertexColors: true, side: THREE.DoubleSide, wiggle: true, edge: 0.75 });
  const N = 26;
  const im = register(new THREE.InstancedMesh(geo, mat, N));
  im.layers.set(0); im.castShadow = false; im.frustumCulled = false;
  const c = new THREE.Color();
  const fish = [];
  for (let i = 0; i < N; i++) {
    const school = i < 15 ? 0 : i < 22 ? 1 : 2;
    const big = school === 2;
    fish.push({
      school, s: big ? rng.range(1.9, 2.5) : rng.range(0.75, 1.15),
      ox: rng.range(-1, 1), oy: rng.range(-0.45, 0.45), oz: rng.range(-1, 1),
      ph: rng.next() * TAU, sp: rng.range(0.85, 1.2), jit: [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)],
    });
    if (big) c.setRGB(0.95, 0.52, 0.42); else if (i % 5 === 3) c.setRGB(1.0, 0.78, 0.45); else c.setRGB(1, 1, 1);
    im.setColorAt(i, c);
  }
  scene.add(im);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  let scatter = 0, lastT = null;
  // 学校中心轨迹
  const schoolPos = (k, t, outP) => {
    if (k === 0) { const a = t * 0.085 + 1.0; outP.set(-6.2 + Math.cos(a) * 6.0, -3.3 + Math.sin(a * 2.3) * 0.45, -2.0 + Math.sin(a) * 4.6); return a; }
    if (k === 1) { const a = -t * 0.11 + 2.2; outP.set(3.4 + Math.cos(a) * 2.6, -2.7 + Math.sin(a * 1.7) * 0.3, 1.6 + Math.sin(a) * 3.2); return a; }
    const a = t * 0.05 + 4.0; outP.set(-11.5 + Math.cos(a) * 3.0, -4.7 + Math.sin(a * 1.3) * 0.35, -8.5 + Math.sin(a) * 2.6); return a;
  };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  function update(t, dt, camNear) {
    // 受惊散开：靠近时迅速散开，离开后缓慢聚拢
    const target = camNear;
    if (lastT === null || dt <= 0) lastT = t;
    const tau = target > scatter ? 0.3 : 2.4;
    scatter += (target - scatter) * (1 - Math.exp(-Math.min(dt, 0.5) / tau));
    lastT = t;
    const sp = 1 + scatter * 1.6;
    for (let i = 0; i < N; i++) {
      const f = fish[i];
      const tt = t * f.sp * (f.school === 2 ? 1 : 1) + f.ph * 0.0;
      const a = schoolPos(f.school, t, tmp);
      const a2 = schoolPos(f.school, t + 0.4, tmp2);
      // 航向
      const hx = tmp2.x - tmp.x, hz = tmp2.z - tmp.z, hl = Math.hypot(hx, hz) || 1;
      const fx = hx / hl, fz = hz / hl;
      const rx = fz, rz = -fx; // 右向量
      const rad = f.school === 0 ? 1.25 : f.school === 1 ? 0.8 : 0.9;
      const wob = Math.sin(t * 1.3 * f.sp + f.ph);
      const k = 1 + scatter * 2.4;
      const ox = (f.ox * rad + Math.sin(t * 0.7 + f.ph) * 0.25) * k + scatter * f.jit[0] * 1.6;
      const oy = (f.oy * 0.55 + Math.sin(t * 0.9 + f.ph * 2) * 0.12) * (1 + scatter * 1.2) + scatter * f.jit[1] * 0.9;
      const oz = (f.oz * rad * 0.8 + wob * 0.2) * k + scatter * f.jit[2] * 1.6;
      p.set(tmp.x + rx * ox + fx * oz, tmp.y + oy, tmp.z + rz * ox + fz * oz);
      const yaw = Math.atan2(-fz, fx) + Math.sin(t * 2.1 * f.sp + f.ph) * 0.12 + scatter * Math.sin(t * 5 + f.ph) * 0.5;
      e.set(0, yaw, Math.sin(t * 1.7 + f.ph) * 0.06); q.setFromEuler(e);
      sc.setScalar(f.s);
      m.compose(p, q, sc); im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  return { update, im, schoolPos, get scatter() { return scatter; }, reset() { scatter = 0; lastT = null; } };
}
