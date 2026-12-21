// 码头街角与港口道具：系船柱、灯柱、电线、乐器箱、雨伞、鱼箱、晒网架、绞盘吊杆、浮标、
//  vending 机、滑道舢板、告示牌、风向袋、小旗等
import * as THREE from 'three';
import { BOLLARDS, LAMPS, BUOYS, WATER_Y, FRONT_Z, ARM_X, SLIP, DINGHY, STEPS, WAREHOUSE, WAITROOM } from './layout.js';
import { makeHull } from './hull.js';
import { Builder, M, box, cyl, sph, tor, cone, lathe, quad, rectXY, rectZY, rectXZ, extrude, rrect, setColor, colorBy, merge, setSway, mesh, register, pipe, tube, flat } from '../core/geo.js';
import { toon, MAT, glassMat, ctex, FONT_SANS, FONT_SERIF } from '../core/toon.js';
import * as TX from '../core/textures.js';
import { RNG, TAU, lerp, clamp, smooth, hash1 } from '../core/util.js';
import { gustAt } from '../core/toon.js';
import { crate, basket, fishIn, facePZ } from '../core/parts.js';
import { wakeEnv, WIND } from './story.js';

const RUST = 0x9a6a4a, RUST_D = 0x6a4a3c, IRON = 0x5f7f84, BLACK = 0x2a2f33;

export function buildProps(scene, ctx) {
  const b = new Builder();
  const rng = new RNG(707);
  const out = {};
  const { addDrip } = ctx;

  // ---------- 系船柱 + 缆绳圈 + 垂入水中的绳尾 ----------
  const bolGeo = lathe([[0, 0], [0.2, 0], [0.2, 0.05], [0.13, 0.07], [0.115, 0.36], [0.17, 0.4], [0.19, 0.46], [0.15, 0.54], [0, 0.56]], 14);
  BOLLARDS.forEach((p, i) => {
    b.add(bolGeo, MAT.matte, M(p.x, 0, p.z), BLACK);
    for (let k = 0; k < 3; k++) b.add(tor(0.15 - k * 0.004, 0.036, 6, 14), MAT.paint, M(p.x, 0.13 + k * 0.065, p.z, Math.PI / 2, 0, 0), 0xd8573a);
    // 绳尾：从柱上越过护轮坎垂入水中
    // 自缆绳圈外缘起，沿平缓的弧线越过护轮坎，再垂入水中
    const pts = p.z > FRONT_Z
      ? [[p.x + 0.06, 0.2, p.z - 0.13], [p.x + 0.08, 0.29, p.z - 0.2], [p.x + 0.1, 0.32, p.z - 0.32], [p.x + 0.11, 0.3, FRONT_Z + 0.16], [p.x + 0.11, 0.2, FRONT_Z + 0.06], [p.x + 0.12, 0.02, FRONT_Z - 0.01], [p.x + 0.12, -0.5, FRONT_Z - 0.07], [p.x + 0.12, WATER_Y - 1.6, FRONT_Z - 0.09]]
      : [[p.x - 0.13, 0.2, p.z + 0.06], [p.x - 0.2, 0.29, p.z + 0.09], [p.x - 0.32, 0.32, p.z + 0.1], [ARM_X + 0.16, 0.3, p.z + 0.11], [ARM_X + 0.06, 0.2, p.z + 0.12], [ARM_X - 0.01, 0.02, p.z + 0.12], [ARM_X - 0.05, -0.5, p.z + 0.12], [ARM_X - 0.08, WATER_Y - 1.6, p.z + 0.12]];
    const g = tube(pts.map((q) => new THREE.Vector3(...q)), 0.034, 6, false, 24);
    colorBy(g, (x, y) => (y < WATER_Y + 0.02 ? 0x7c3a2c : 0xd8573a));
    b.add(g, MAT.paint);
  });

  // ---------- 码头灯柱（顶端圆环形灯罩） ----------
  const lampGlow = toon({ color: 0xfffaf0, emissive: 0x8a7f5c, edge: 0.6 });
  const lampShade = 0x7f9a94;
  for (const p of LAMPS) {
    b.add(cyl(0.11, 0.14, 0.26, 10), MAT.paint, M(p.x, 0.13, p.z), 0x5f7f84);
    b.add(cyl(0.04, 0.058, 3.5, 8), MAT.gloss, M(p.x, 1.9, p.z), 0xa9bcb6);
    b.add(tor(0.34, 0.042, 8, 24), lampGlow, M(p.x, 3.78, p.z, Math.PI / 2, 0, 0));
    b.add(lathe([[0.52, 0.1], [0.5, 0.13], [0.3, 0.25], [0.08, 0.33], [0.05, 0.4], [0, 0.42]], 18), MAT.gloss, M(p.x, 3.8, p.z), lampShade);
    b.add(lathe([[0.0, 0.42], [0.05, 0.4], [0.08, 0.33], [0.3, 0.25], [0.5, 0.13], [0.52, 0.1]], 18), MAT.paint, M(p.x, 3.8, p.z), 0xe9efe9);
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; b.add(cyl(0.012, 0.012, 0.36, 4), MAT.paint, M(p.x + Math.cos(a) * 0.18, 3.8, p.z + Math.sin(a) * 0.18, Math.PI / 2, 0, a + Math.PI / 2), 0x5f7f84); }
    b.add(cyl(0.05, 0.04, 0.1, 8), MAT.gloss, M(p.x, 3.72, p.z), lampShade);
    addDrip(p.x + 0.34, 3.72, p.z, 3.1 + rng.next() * 2, rng.next() * 6, p.x < ARM_X ? WATER_Y : 0, 0.03);
    addDrip(p.x - 0.2, 3.72, p.z + 0.27, 3.6 + rng.next() * 2, rng.next() * 6, p.x < ARM_X ? WATER_Y : 0, 0.03);
  }

  // ---------- 电线杆与电线 ----------
  const wire = (p0, p1, sag = 0.4, r = 0.006, n = 10) => {
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push(new THREE.Vector3(lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u) - sag * 4 * u * (1 - u), lerp(p0[2], p1[2], u))); }
    b.add(tube(pts, r, 4, false, n * 2), MAT.paint, null, 0x5c6c72);
  };
  {
    const ux = -19.2, uz = 13.2;
    b.add(cyl(0.1, 0.14, 7.2, 10), MAT.paint, M(ux, 3.6, uz), 0xb9bcb4);
    for (const y of [6.6, 5.9]) { b.add(box(1.5, 0.08, 0.08), MAT.paint, M(ux, y, uz, 0, 0.5, 0), 0x8d918a); for (const s of [-0.6, 0, 0.6]) b.add(cyl(0.035, 0.035, 0.12, 6), MAT.gloss, M(ux + s * Math.cos(0.5), y + 0.1, uz - s * Math.sin(0.5)), 0xf2f2ec); }
    b.add(cyl(0.2, 0.2, 0.55, 10), MAT.paint, M(ux + 0.28, 5.2, uz), 0x8d9499);
    b.add(box(0.1, 0.3, 0.1), MAT.paint, M(ux + 0.14, 5.2, uz), 0x6f767a);
    const L = LAMPS.map((p) => [p.x, 4.05, p.z]);
    const U = [ux, 6.75, uz], U2 = [ux, 6.05, uz];
    wire(U2, L[3]); wire(L[3], L[1]); wire(L[3], L[4]); wire(L[4], U); wire(L[1], L[0]); wire(L[1], L[2]);
    wire(L[0], L[2]); wire(L[2], [WAREHOUSE.x0 + 0.2, 4.5, WAREHOUSE.z1 - 0.6]); wire(L[1], [WAITROOM.x0 + 0.3, 3.3, WAITROOM.z1 - 0.5]);
    wire(L[0], [WAREHOUSE.x0 + 0.1, 4.6, WAREHOUSE.z0 + 1.2]);
    wire(L[2], [11.3, 4.75, -12.4]);
  }

  // ---------- 乐器硬箱（银灰） ----------
  const caseMat = toon({ color: 0xc9ced2, spec: 0.8, specT: 0.5, shin: 70, sheen: 0.3 });
  // 乐器箱轮廓：prof = [[u(0..1 沿长度), 半宽], ...]
  const caseGeo = (len, prof, depth) => {
    const pts = [], n = 30, top = [], bot = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      let k = 0; while (k < prof.length - 2 && u > prof[k + 1][0]) k++;
      const [u0, w0] = prof[k], [u1, w1] = prof[k + 1];
      let w = lerp(w0, w1, smooth(u0, u1, u));
      const e = Math.min(u, 1 - u); w *= smooth(0, 0.06, e) * 0.75 + 0.25 * smooth(0, 0.16, e);
      top.push([(u - 0.5) * len, w]); bot.push([(u - 0.5) * len, -w]);
    }
    for (let i = 0; i <= n; i++) pts.push(top[i]);
    for (let i = n - 1; i >= 1; i--) pts.push(bot[i]);
    const g = extrude(pts, depth, 0.012); g.rotateX(-Math.PI / 2);
    return g;
  };
  const hardCase = (x, z, yaw, len, wid, depth, prof) => {
    const cb = new Builder();
    cb.add(caseGeo(len, prof, depth), caseMat, M(0, 0.012, 0));
    cb.add(box(len * 0.5, 0.012, 0.012), MAT.paint, M(0, depth * 0.5 + 0.014, 0), 0x8d9499);
    for (const sx of [-0.2, 0.2]) { cb.add(box(0.05, 0.03, 0.03), MAT.wet, M(sx * len, depth * 0.5 + 0.02, wid * 0.3), 0xeef0f0); cb.add(box(0.05, 0.03, 0.03), MAT.wet, M(sx * len, depth * 0.5 + 0.02, -wid * 0.3), 0xeef0f0); }
    cb.add(tor(0.06, 0.012, 5, 10, Math.PI), MAT.paint, M(-len * 0.12, depth * 0.5, wid * 0.36, 0, 0, 0), 0x4a5256);
    for (const sx of [-1, 1]) cb.add(box(0.05, depth * 0.9, wid * 0.5), MAT.paint, M(sx * len * 0.47, depth * 0.5, 0), 0x6f777b);
    cb.add(box(0.1, 0.004, 0.07), MAT.paint, M(len * 0.18, depth + 0.026, 0.02), 0xf2c230);
    cb.add(box(0.07, 0.004, 0.05), MAT.paint, M(len * 0.24, depth + 0.026, -0.04), 0x3f8fb5);
    b.mergeBuilder(cb, M(x, 0, z, 0, yaw, 0));
  };
  hardCase(5.05, 9.05, 0.22, 0.82, 0.27, 0.13, [[0, 0.135], [0.3, 0.135], [0.45, 0.1], [0.6, 0.115], [0.8, 0.085], [1, 0.06]]);
  hardCase(5.74, 9.34, -0.1, 1.04, 0.36, 0.15, [[0, 0.18], [0.28, 0.18], [0.42, 0.125], [0.56, 0.15], [0.7, 0.075], [0.92, 0.07], [1, 0.085]]);

  // ---------- 透明雨伞（斜靠在台阶边） ----------
  {
    const ub = new Builder(), ug = new Builder();
    const H = 0.86, R = 0.5, yRim = 0.56, n = 8;
    const rim = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU; rim.push([Math.cos(a) * R, yRim - 0.02 * (i % 2), Math.sin(a) * R]); }
    const glass = glassMat({ opacity: 0.2, glint: 0.45, freq: 2.2 });
    for (let i = 0; i < n; i++) {
      const p0 = rim[i], p1 = rim[(i + 1) % n];
      const mid = (k) => [(p0[k] + p1[k]) / 2 * 1.06, (p0[1] + p1[1]) / 2 + 0.035, (p0[2] + p1[2]) / 2 * 1.06];
      const m = mid(0);
      const pm = [(p0[0] + p1[0]) / 2 * 1.06, (p0[1] + p1[1]) / 2 + 0.035, (p0[2] + p1[2]) / 2 * 1.06];
      const tri = (a, b2, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b2, ...c], 3)); g.computeVertexNormals(); return g; };
      ug.add(tri([0, H, 0], p1, p0), glass); ug.add(tri([0, H, 0], pm, p1), glass); ug.add(tri([0, H, 0], p0, pm), glass);
      ub.add(pipe([new THREE.Vector3(0, H, 0), new THREE.Vector3(...p0)], 0.006, 4), MAT.gloss, null, 0xf7f7f2);
      ub.add(pipe([new THREE.Vector3(...p0), new THREE.Vector3(...p1)], 0.006, 4), MAT.gloss, null, 0xf7f7f2);
    }
    ub.add(cyl(0.007, 0.007, H + 0.05, 5), MAT.gloss, M(0, (H + 0.05) / 2, 0), 0xf2f2ec);
    ub.add(cone(0.012, 0.07, 6), MAT.gloss, M(0, H + 0.08, 0), 0xf2f2ec);
    ub.add(cyl(0.014, 0.014, 0.14, 6), MAT.gloss, M(0, 0.07, 0), 0xf7f7f2);
    ub.add(tor(0.045, 0.013, 6, 10, Math.PI), MAT.gloss, M(0.045, 0.0, 0, 0, 0, Math.PI), 0xf7f7f2);
    // 伞面雨珠
    for (let i = 0; i < 16; i++) { const a = rng.next() * TAU, r = rng.range(0.12, 0.46) * R / 0.5; const y = H - (H - yRim) * (r / R); ub.add(sph(rng.range(0.008, 0.014), 6, 5), MAT.gloss, M(Math.cos(a) * r, y + 0.012, Math.sin(a) * r), 0xeafcff); }
    const g = new THREE.Group();
    ub.build(g);
    const gm = ug.build(g, { cast: false, receive: false, layer: 1 });
    for (const m of gm) m.renderOrder = 5;
    g.position.set(6.6, 0.0, 8.66);
    g.rotation.set(-0.62, 0, -0.42, 'YXZ');
    scene.add(g);
    out.umbrella = g;
    // 伞沿滴水
    const wp = new THREE.Vector3();
    g.updateMatrixWorld(true);
    for (const i of [1, 3, 5, 6]) { wp.set(...rim[i]).applyMatrix4(g.matrixWorld); addDrip(wp.x, wp.y - 0.02, wp.z, 2.2 + rng.next() * 2.5, rng.next() * 5, wp.z < FRONT_Z ? WATER_Y : 0, 0.026); }
  }

  // ---------- 台阶扶手 ----------
  {
    const x = STEPS.x0 - 0.06;
    b.add(cyl(0.022, 0.022, 0.86, 6), MAT.wet, M(x, 0.43, 8.02), IRON);
    b.add(cyl(0.022, 0.022, 1.2, 6), MAT.wet, M(x, 0.22, 6.92), IRON);
    b.add(pipe([new THREE.Vector3(x, 0.86, 8.02), new THREE.Vector3(x, 0.86, 7.6), new THREE.Vector3(x, 0.82, 6.92)], 0.022, 6), MAT.wet, null, IRON);
    b.add(pipe([new THREE.Vector3(x, 0.46, 8.02), new THREE.Vector3(x, 0.46, 7.6), new THREE.Vector3(x, 0.42, 6.92)], 0.016, 6), MAT.wet, null, IRON);
  }

  // ---------- 告示牌（港名 + 注意落水） ----------
  {
    const tex = ctex(512, 300, (g, w, h) => {
      const r2 = new RNG(31);
      g.fillStyle = '#f1ede0'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#3f7f8a'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#2f4f6a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `bold 96px ${FONT_SERIF}`; g.fillText('汐見港', w / 2, 100);
      g.fillStyle = '#c9483a'; g.fillRect(60, 172, w - 120, 78);
      g.fillStyle = '#fbf7ec'; g.font = `bold 58px ${FONT_SANS}`; g.fillText('注意落水', w / 2, 213);
      g.fillStyle = '#5a6a70'; g.font = `22px ${FONT_SANS}`; g.fillText('足元・頭上にご注意ください', w / 2, 272);
      // 褪色与锈痕
      g.globalAlpha = 0.28; g.fillStyle = '#f6f4ec'; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
      for (let i = 0; i < 26; i++) { const x = r2.next() * w, y0 = r2.next() * h * 0.5, len = r2.range(40, 200); const s = g.createLinearGradient(0, y0, 0, y0 + len); s.addColorStop(0, `rgba(160,104,62,${r2.range(0.2, 0.5)})`); s.addColorStop(1, 'rgba(160,104,62,0)'); g.fillStyle = s; g.fillRect(x, y0, r2.range(3, 10), len); }
      for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(150,150,140,${r2.range(0.05, 0.2)})`; g.beginPath(); g.arc(r2.next() * w, r2.next() * h, r2.range(1, 4), 0, TAU); g.fill(); }
    }, { aniso: 16 });
    const sm = toon({ map: tex });
    const x = 4.2, z = 8.78;
    for (const s of [-0.68, 0.68]) b.add(box(0.07, 2.1, 0.07), MAT.paint, M(x + s, 1.05, z), 0x8a745c);
    b.add(box(1.56, 0.96, 0.05), MAT.paint, M(x, 1.58, z), 0x8a745c);
    b.add(facePZ(x, 1.58, z + 0.028, 1.46, 0.86), sm);
    b.add(box(1.7, 0.06, 0.16), MAT.paint, M(x, 2.1, z + 0.02, 0.25, 0, 0), 0x6f8a8c);
  }

  // ---------- 救生圈架 ----------
  {
    const x = 9.78, z = 6.75;
    b.add(box(0.07, 1.5, 0.07), MAT.paint, M(x, 0.75, z), 0xd8493a);
    b.add(box(0.04, 0.7, 0.6), MAT.paint, M(x - 0.03, 1.15, z), 0xf7f5ef);
    const g = tor(0.24, 0.06, 8, 22);
    colorBy(g, (px, py) => (Math.abs(Math.sin(Math.atan2(py, px) * 2)) < 0.34 ? 0xf7f5ef : 0xf07a2a));
    b.add(g, MAT.gloss, M(x - 0.1, 1.15, z, 0, Math.PI / 2, 0));
    b.add(box(0.05, 0.05, 0.66), MAT.paint, M(x - 0.03, 1.52, z), 0xd8493a);
  }

  // ---------- 鱼箱 / 周转筐 ----------
  const stack = (x, z, n, yaw, col, withFish) => {
    for (let i = 0; i < n; i++) crate(b, x + rng.range(-0.015, 0.015), i * 0.305, z + rng.range(-0.015, 0.015), yaw + rng.range(-0.04, 0.04), col, withFish && i === n - 1 ? 0xdfeef2 : (i === n - 1 ? 0x8f9ea4 : 0xcfdde2));
    if (withFish) fishIn(b, x, n * 0.305 + 0.01, z, yaw);
  };
  // 街角
  stack(10.55, 7.75, 4, 0.1, 0xf4f4ee, false); stack(11.25, 7.72, 3, -0.05, 0xf4f4ee, true); stack(10.6, 8.42, 2, 1.5, 0xf4f4ee, false);
  basket(b, 11.3, 0, 8.45, 0.3); basket(b, 11.32, 0.27, 8.44, 0.2); basket(b, 10.1, 0, 8.3, 1.2);
  // 琴箱旁
  stack(7.55, 12.55, 3, 0.25, 0xf4f4ee, true); stack(8.25, 12.75, 2, 0.1, 0xf4f4ee, false); stack(7.7, 13.25, 4, -0.1, 0xf4f4ee, false);
  basket(b, 8.4, 0, 13.5, 0.4); basket(b, 8.42, 0.27, 13.48, 0.3); basket(b, 7.0, 0, 12.2, 1.0);
  b.add(box(1.5, 0.09, 1.2), MAT.paint, M(7.9, 0.045, 12.9, 0, 0.15, 0), 0xb99a72);
  // 仓库门口
  stack(10.55, -3.55, 3, 1.55, 0xf4f4ee, false); stack(10.6, -2.85, 2, 1.6, 0xf4f4ee, true);
  basket(b, 10.5, 0, -2.1, 0.1); basket(b, 10.52, 0.27, -2.1, 0.2);
  // 滑道旁
  stack(-11.2, 12.6, 3, 0.3, 0xf4f4ee, false); basket(b, -10.5, 0, 12.9, 0.5); basket(b, -10.48, 0.27, 12.92, 0.4);
  // 手推车
  {
    const x = 12.5, z = 10.7, yaw = 0.5;
    const cb = new Builder();
    cb.add(box(0.95, 0.05, 0.62), MAT.paint, M(0, 0.2, 0), 0x6f8a8c);
    for (const sx of [-0.38, 0.38]) for (const sz of [-0.24, 0.24]) cb.add(cyl(0.09, 0.09, 0.05, 10), MAT.paint, M(sx, 0.09, sz, Math.PI / 2, 0, 0), 0x2c3336);
    cb.add(pipe([new THREE.Vector3(-0.47, 0.2, -0.26), new THREE.Vector3(-0.56, 0.86, -0.26), new THREE.Vector3(-0.56, 0.86, 0.26), new THREE.Vector3(-0.47, 0.2, 0.26)], 0.018, 5), MAT.wet, null, 0xc9d0d4);
    crate(cb, 0.1, 0.225, 0, 0, 0xf4f4ee, 0xdfeef2); fishIn(cb, 0.1, 0.535, 0, 0);
    b.mergeBuilder(cb, M(x, 0, z, 0, yaw, 0));
  }

  // ---------- 晒网铁架 + 渔网 + 浮球绳串 ----------
  {
    const cx = -6.7, cz = 13.6, hx = 1.75, top = 1.95;
    for (const s of [-1, 1]) for (const dz of [-0.62, 0.62]) b.add(pipe([new THREE.Vector3(cx + s * hx, 0, cz + dz), new THREE.Vector3(cx + s * hx, top, cz)], 0.03, 6), MAT.wet, null, 0x7f9aa0);
    b.add(cyl(0.028, 0.028, 2 * hx + 0.3, 6), MAT.wet, M(cx, top, cz, 0, 0, Math.PI / 2), 0x7f9aa0);
    b.add(cyl(0.022, 0.022, 2 * hx, 6), MAT.wet, M(cx, 1.02, cz + 0.36, 0, 0, Math.PI / 2), 0x7f9aa0);
    b.add(cyl(0.022, 0.022, 2 * hx, 6), MAT.wet, M(cx, 1.02, cz - 0.36, 0, 0, Math.PI / 2), 0x7f9aa0);
    const ntex = TX.netTex('#3f7f86'); ntex.generateMipmaps = false; ntex.minFilter = THREE.LinearFilter; ntex.repeat.set(9, 4);
    const netMat = toon({ map: ntex, alphaTest: true, side: THREE.DoubleSide, sway: { amp: 0.07, freq: 1.5, phase: 1.3, dir: [0.8, 0, 0.6], osc: 0.45, gustOsc: 1.5, lean: 1.1, lift: 0.15 }, edge: 0.4 });
    const mkNet = (z0, z1, yb, x0, x1) => {
      const g = new THREE.PlaneGeometry(x1 - x0, 1, 14, 6);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = (p.getY(i) + 0.5); p.setXYZ(i, cx + p.getX(i), lerp(top + 0.02, yb, u), lerp(z0, z1, u) + 0.06 * Math.sin(p.getX(i) * 3 + u * 4)); }
      g.computeVertexNormals(); setSway(g, (x, y) => clamp((top - y) / (top - yb), 0, 1) ** 1.3);
      const m = mesh(g, netMat, { cast: true });
      m.customDepthMaterial = netMat.userData.depth;
      scene.add(m);
    };
    mkNet(cz, cz + 0.42, 0.32, cx - hx + 0.1, cx + hx - 0.1);
    mkNet(cz, cz - 0.36, 0.55, cx - hx + 0.1, cx + hx - 0.1);
    // 浮球绳串
    const fg = [], cols = [0xf08a3c, 0xf2c230, 0xf7f5ef, 0xf08a3c, 0x3f8fb5];
    const fl = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, x = lerp(cx - hx + 0.05, cx + hx - 0.05, u), y = 1.02 - 0.2 * 4 * u * (1 - u) - 0.02, z = cz + 0.4;
      if (i < 16) { const u2 = (i + 1) / 16; fg.push([x, y, z, lerp(cx - hx + 0.05, cx + hx - 0.05, u2), 1.02 - 0.2 * 4 * u2 * (1 - u2) - 0.02, z]); }
      if (i > 0 && i < 16) { const s = sph(0.075, 8, 6); s.translate(x, y - 0.02, z); setColor(s, cols[i % cols.length]); setSway(s, () => 0.35 + 0.3 * Math.sin(i)); fl.push(s); }
    }
    const floatMat = toon({ vertexColors: true, sway: { amp: 0.07, freq: 1.5, phase: 1.3, dir: [0.8, 0, 0.6], osc: 0.45, gustOsc: 1.5, lean: 1.1, lift: 0.1 }, spec: 0.5, specT: 0.6, shin: 40 });
    const fm = mesh(merge(fl), floatMat, { cast: true });
    fm.customDepthMaterial = floatMat.userData.depth; scene.add(fm);
    for (const [x0, y0, z0, x1, y1, z1] of fg) { const g = cyl(0.012, 0.012, Math.hypot(x1 - x0, y1 - y0), 4); g.rotateZ(Math.PI / 2); g.translate((x0 + x1) / 2, (y0 + y1) / 2, z0); setColor(g, 0xd9c9a8); setSway(g, () => 0.35); b.add(g, floatMat); }
    // 架脚网堆
    const heap = sph(0.55, 10, 6); heap.scale(1.3, 0.4, 0.9);
    b.add(heap, MAT.paint, M(cx + 0.9, 0.16, cz + 0.75), 0x4f8f7a);
    for (let i = 0; i < 6; i++) b.add(sph(0.065, 6, 5), MAT.gloss, M(cx + 0.4 + i * 0.2, 0.33 - Math.abs(i - 2.5) * 0.03, cz + 0.75 + (i % 2) * 0.2), i % 2 ? 0xf2c230 : 0xf08a3c);
  }

  // ---------- 手摇绞盘 + 小型吊杆 ----------
  {
    const dx = SLIP.x1 + 0.38, dz = 9.55;
    b.add(cyl(0.07, 0.095, 2.7, 8), MAT.wet, M(dx, 1.35, dz), IRON);
    b.add(cyl(0.13, 0.15, 0.1, 10), MAT.wet, M(dx, 0.05, dz), RUST_D);
    b.add(pipe([new THREE.Vector3(dx, 2.55, dz), new THREE.Vector3(dx - 0.12, 2.95, dz), new THREE.Vector3(dx - 0.6, 3.12, dz), new THREE.Vector3(dx - 1.25, 2.95, dz)], 0.05, 6), MAT.wet, null, IRON);
    b.add(pipe([new THREE.Vector3(dx, 1.9, dz), new THREE.Vector3(dx - 0.75, 2.98, dz)], 0.025, 5), MAT.wet, null, RUST);
    b.add(tor(0.1, 0.035, 6, 12), MAT.wet, M(dx - 1.25, 2.86, dz, 0, Math.PI / 2, 0), RUST_D);
    b.add(cyl(0.01, 0.01, 1.5, 4), MAT.paint, M(dx - 1.25, 2.1, dz), 0x4a5256);
    b.add(tor(0.06, 0.016, 5, 10, Math.PI * 1.4), MAT.wet, M(dx - 1.25, 1.3, dz, 0, 0, -0.4), RUST_D);
    // 绞盘
    const wx = SLIP.x1 + 1.1, wz = 10.45, yaw = 0.25;
    const wb = new Builder();
    wb.add(box(0.7, 0.08, 0.6), MAT.wet, M(0, 0.04, 0), RUST_D);
    for (const s of [-0.24, 0.24]) wb.add(box(0.5, 0.5, 0.04), MAT.wet, M(0, 0.32, s), RUST);
    wb.add(cyl(0.15, 0.15, 0.44, 12), MAT.wet, M(0, 0.38, 0, Math.PI / 2, 0, 0), RUST_D);
    for (let i = 0; i < 6; i++) wb.add(tor(0.165, 0.03, 5, 12), MAT.paint, M(0, 0.38, -0.18 + i * 0.072, 0, 0, 0), 0xd8573a);
    wb.add(cyl(0.2, 0.2, 0.03, 14), MAT.wet, M(0, 0.38, 0.27, Math.PI / 2, 0, 0), RUST_D);
    wb.add(tor(0.23, 0.022, 6, 18), MAT.wet, M(0, 0.38, 0.34, 0, 0, 0), RUST);
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; wb.add(cyl(0.014, 0.014, 0.46, 4), MAT.wet, M(0, 0.38, 0.34, 0, 0, a), RUST); }
    wb.add(cyl(0.02, 0.02, 0.16, 5), MAT.wet, M(0.23, 0.38, 0.42, Math.PI / 2, 0, 0), 0xc9d0d4);
    wb.add(cyl(0.02, 0.02, 0.5, 5), MAT.wet, M(0, 0.38, 0.3, Math.PI / 2, 0, 0), RUST_D);
    b.mergeBuilder(wb, M(wx, 0, wz, 0, yaw, 0));
    // 钢缆：绞盘 → 吊杆滑轮
    b.add(pipe([new THREE.Vector3(wx, 0.52, wz), new THREE.Vector3(dx - 0.6, 3.1, dz), new THREE.Vector3(dx - 1.25, 2.98, dz)], 0.009, 4), MAT.paint, null, 0x4a5256);
  }

  // ---------- 倒扣的小木舢板（半拖上岸） ----------
  {
    const hull = makeHull({ L: 2.8, B: 1.2, D: 0.4, freeboard: 0.14, sheer: 0.08, rake: 0.25, bottom: 0xb98a5e, boot: 0xb98a5e, top: 0xc79c6c, stripe: 0x8a6240, ns: 14 });
    const wood = toon({ map: TX.woodTex('#c79c6c', '#8a6240', 10), vertexColors: true });
    const db = new Builder();
    db.add(hull.geo, wood, M(0, 0.2, 0, Math.PI, -Math.PI / 2, 0));
    db.add(box(0.07, 0.05, 2.5), MAT.paint, M(0, 0.2 + 0.42, 0.05), 0x7a5638);
    // 垫木
    db.add(box(0.16, 0.16, 0.9), MAT.paint, M(0.5, 0.08, -0.7), 0x9a7650);
    db.add(box(0.16, 0.1, 0.9), MAT.paint, M(-0.5, 0.05, 0.6), 0x9a7650);
    db.add(box(0.16, 0.2, 0.5), MAT.paint, M(0.46, 0.1, 0.75), 0x9a7650);
    // 船首缆绳
    db.add(tube([new THREE.Vector3(0, 0.3, -1.42), new THREE.Vector3(0.5, 0.12, -2.0), new THREE.Vector3(1.6, 0.03, -2.2), new THREE.Vector3(2.55, 0.05, -0.95)], 0.022, 5), MAT.paint, null, 0xd9c9a8);
    const g = new THREE.Group();
    db.build(g);
    const slope = Math.atan2(-SLIP.yBot, SLIP.zTop - SLIP.zBot);
    const y = lerp(0, SLIP.yBot, (SLIP.zTop - DINGHY.z) / (SLIP.zTop - SLIP.zBot));
    g.position.set(DINGHY.x, y + 0.02, DINGHY.z);
    g.rotation.set(-slope, 0, 0.1, 'XYZ');
    scene.add(g);
    out.dinghy = g; out.dinghyTopY = y + 0.66;
    // 舢板龙骨滴水
    addDrip(DINGHY.x - 0.05, y + 0.62, DINGHY.z + 0.3, 4.2, 1.1, 0, 0.028);
  }

  // ---------- 自动贩卖机（锈蚀遮雨檐，灯箱微亮） ----------
  {
    const vm = ctex(256, 256, (g, w, h) => {
      g.fillStyle = '#eaf1f4'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#3f8fb5'; g.fillRect(0, h * 0.72, w, h * 0.28);
      g.fillStyle = '#f7f7f2'; g.fillRect(8, 8, w - 16, h * 0.52);
      g.fillStyle = '#cfe6ee'; g.fillRect(14, 14, w - 28, h * 0.52 - 12);
      const cols = ['#e8533f', '#f2b230', '#3fae6a', '#3f78b8', '#f7f5ef', '#8a5a9a', '#f08a3c', '#2f9d8f'];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
        const x = 22 + c * 27, y = 22 + r * 40;
        g.fillStyle = cols[(r * 3 + c) % cols.length]; g.fillRect(x, y, 17, 26);
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + 2, y + 3, 4, 18);
        g.fillStyle = '#2f4f6a'; g.fillRect(x - 1, y + 28, 19, 6);
        g.fillStyle = r === 0 ? '#3f8fb5' : '#d8493a'; g.fillRect(x + 4, y + 29, 9, 4);
      }
      g.fillStyle = '#2c3539'; g.fillRect(20, h * 0.6, w - 40, 12);
      g.fillStyle = '#1f2a2e'; g.fillRect(w - 60, h * 0.78, 40, 26); g.fillRect(30, h * 0.8, 110, 30);
      g.fillStyle = '#8d9aa0'; g.fillRect(w - 54, h * 0.8, 28, 6);
      g.fillStyle = '#f7f7f2'; g.font = `bold 20px ${FONT_SANS}`; g.fillText('つめた〜い', 34, h * 0.66);
      const r2 = new RNG(77);
      for (let i = 0; i < 18; i++) { const x = r2.next() * w, y0 = r2.next() * h * 0.6, len = r2.range(30, 120); const s = g.createLinearGradient(0, y0, 0, y0 + len); s.addColorStop(0, `rgba(160,104,62,${r2.range(0.2, 0.5)})`); s.addColorStop(1, 'rgba(160,104,62,0)'); g.fillStyle = s; g.fillRect(x, y0, r2.range(3, 9), len); }
    }, { aniso: 8 });
    const vmat = toon({ map: vm, emissive: 0xffffff, emissiveMap: vm, emissiveK: 0.28, sheen: 0.2 });
    const x = 16.2, z = WAITROOM.z1 + 0.4;
    b.add(box(1.02, 1.86, 0.74), MAT.gloss, M(x, 0.93, z), 0xeaf1f4);
    b.add(facePZ(x, 0.93, z + 0.372, 0.96, 1.78), vmat);
    b.add(box(1.06, 0.06, 0.8), MAT.paint, M(x, 0.03, z), 0x3a464a);
    // 遮雨檐（锈蚀波纹铁皮）
    const aw = toon({ map: TX.corrugatedTex('#c98a5a'), side: THREE.DoubleSide });
    b.add(box(1.36, 0.035, 0.95), aw, M(x, 2.06, z + 0.32, 0.3, 0, 0.03));
    for (const s of [-0.6, 0.6]) b.add(pipe([new THREE.Vector3(x + s, 1.75, z + 0.36), new THREE.Vector3(x + s, 1.95, z + 0.72)], 0.016, 4), MAT.wet, null, RUST);
    b.add(box(0.9, 0.24, 0.1), lampGlow, M(x, 2.02, z + 0.05), 0xffffff);
    b.add(facePZ(x, 2.02, z + 0.102, 0.84, 0.2), toon({ map: ctex(256, 64, (g, w, h) => { g.fillStyle = '#f7f4e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8493a'; g.font = `bold 40px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('のみもの', w / 2, h / 2 + 2); }), emissive: 0xffffff }));
    addDrip(x - 0.5, 1.93, z + 0.76, 3.4, 0.7, 0, 0.028); addDrip(x + 0.45, 1.93, z + 0.76, 4.1, 2.9, 0, 0.028);
  }

  // ---------- 靠墙的长柄网兜与水桶 ----------
  {
    const x = WAREHOUSE.x0 - 0.1, z = WAREHOUSE.z1 - 0.75;
    const top = new THREE.Vector3(x - 0.02, 2.15, z - 0.45), bot = new THREE.Vector3(x - 0.34, 0.02, z + 0.12);
    b.add(pipe([bot, top], 0.016, 5), MAT.paint, null, 0xc9b27a);
    b.add(tor(0.26, 0.014, 5, 16), MAT.wet, M(top.x, top.y + 0.2, top.z - 0.1, 0.25, Math.PI / 2, 0), 0x8d9499);
    const ntex = TX.netTex('#4f8f7a'); ntex.generateMipmaps = false; ntex.minFilter = THREE.LinearFilter; ntex.repeat.set(5, 3);
    const ng = new THREE.ConeGeometry(0.26, 0.5, 12, 1, true); ng.rotateX(Math.PI); ng.translate(0, -0.25, 0);
    const nm = toon({ map: ntex, alphaTest: true, side: THREE.DoubleSide, edge: 0.4 });
    b.add(ng, nm, M(top.x, top.y + 0.2, top.z - 0.1, 0.25, 0, 0));
    b.add(cyl(0.17, 0.13, 0.3, 12), MAT.wet, M(x - 0.22, 0.15, z - 0.95), 0xb9c2c6);
    b.add(tor(0.17, 0.012, 5, 14), MAT.wet, M(x - 0.22, 0.3, z - 0.95, Math.PI / 2, 0, 0), 0x8d9499);
    b.add(tor(0.17, 0.008, 4, 12, Math.PI), MAT.wet, M(x - 0.22, 0.3, z - 0.95, 0, 0.4, 0), 0x8d9499);
    b.add(cyl(0.15, 0.15, 0.02, 12), MAT.paint, M(x - 0.22, 0.25, z - 0.95), 0x5f8fa8);
  }

  // ---------- 风向袋 ----------
  {
    const px = 0.5, pz = 10.5;
    b.add(cyl(0.035, 0.05, 3.7, 8), MAT.gloss, M(px, 1.85, pz), 0xe9efe9);
    b.add(cyl(0.09, 0.11, 0.14, 8), MAT.paint, M(px, 0.07, pz), 0x5f7f84);
    b.add(sph(0.05, 6, 5), MAT.wet, M(px, 3.72, pz), 0xc9d0d4);
    const N = 8, R = 8, len = 1.55, pos = [], col = [], sw = [], idx = [];
    const cO = new THREE.Color(0xf07a2a), cW = new THREE.Color(0xf7f5ef);
    for (let i = 0; i <= N; i++) {
      const u = i / N, r = lerp(0.21, 0.085, u), x = u * len;
      for (let j = 0; j < R; j++) { const a = j / R * TAU; pos.push(x, Math.cos(a) * r - 0.03 * u * u, Math.sin(a) * r); const c = Math.floor(u * 5.99) % 2 ? cW : cO; col.push(c.r, c.g, c.b); sw.push(u * u); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b2 = i * R + (j + 1) % R, c = a + R, d = b2 + R; idx.push(a, b2, c, b2, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
    g.setIndex(idx); g.computeVertexNormals();
    const sm = toon({ vertexColors: true, side: THREE.DoubleSide, sway: { amp: 0.06, freq: 5.5, phase: 2.5, dir: [0.8, 0.25, 0.6], osc: 0.6, gustOsc: 1.3, lean: 0.25, lift: 0.6 }, edge: 0.7 });
    const sock = mesh(g, sm, { cast: true });
    sock.customDepthMaterial = sm.userData.depth;
    const piv = new THREE.Group();
    piv.position.set(px, 3.6, pz);
    sock.position.set(0.1, 0, 0);
    piv.add(sock);
    const ring = mesh(tor(0.21, 0.012, 5, 16), MAT.wet, { color: 0xc9d0d4 });
    ring.rotation.y = Math.PI / 2; ring.position.x = 0.1; piv.add(ring);
    scene.add(piv);
    out.windsock = piv;
  }

  // ---------- 小旗串 ----------
  {
    const A = [-10.4, 15.6], Bp = [-5.2, 16.4], h = 2.7;
    for (const p of [A, Bp]) { b.add(cyl(0.03, 0.04, h, 6), MAT.gloss, M(p[0], h / 2, p[1]), 0xe9efe9); b.add(sph(0.045, 6, 5), MAT.wet, M(p[0], h + 0.03, p[1]), 0xd9b45a); }
    const sag = 0.28, n = 8, pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push(new THREE.Vector3(lerp(A[0], Bp[0], u), h - 0.04 - sag * 4 * u * (1 - u), lerp(A[1], Bp[1], u))); }
    b.add(tube(pts, 0.008, 4, false, 16), MAT.paint, null, 0x3a464a);
    const cols = [0xd8493a, 0xf2c230, 0xf7f5ef, 0x3f78b8, 0xf08a3c, 0x3fae6a, 0xd8493a, 0xf7f5ef];
    const fm = toon({ vertexColors: true, side: THREE.DoubleSide, sway: { amp: 0.1, freq: 4.6, phase: 2.4, dir: [0.8, 0.1, 0.6], osc: 0.5, gustOsc: 1.4, lean: 1.0, lift: 0.7 }, edge: 0.7 });
    const parts = [];
    for (let k = 0; k < 7; k++) {
      const u = (k + 0.8) / 8, cx = lerp(A[0], Bp[0], u), cy = h - 0.05 - sag * 4 * u * (1 - u), cz = lerp(A[1], Bp[1], u);
      const dx = (Bp[0] - A[0]) / Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), dz = (Bp[1] - A[1]) / Math.hypot(Bp[0] - A[0], Bp[1] - A[1]);
      const g = new THREE.PlaneGeometry(0.36, 0.46, 3, 3);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const lx = p.getX(i), ly = p.getY(i), t = (0.23 - ly) / 0.46; const w = 0.36 * (1 - t); const off = 0.26 * t * t; p.setXYZ(i, cx + dx * (lx * (w / 0.36) + off) + 0.8 * off, cy - t * 0.46, cz + dz * (lx * (w / 0.36) + off) + 0.6 * off); }
      g.computeVertexNormals();
      const c = new THREE.Color(cols[k]);
      const ca = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      setSway(g, (x, y) => clamp((cy - y) / 0.46, 0, 1) ** 1.2);
      parts.push(g);
    }
    const fl = mesh(merge(parts), fm, { cast: true });
    fl.customDepthMaterial = fm.userData.depth;
    scene.add(fl);
  }

  // ---------- 缆绳盘、排水沟盖 ----------
  for (const [x, z] of [[9.95, 0.8], [-2.7, 9.35], [10.3, -8.9]]) for (let i = 0; i < 4; i++) b.add(tor(0.26 - i * 0.02, 0.034, 5, 16), MAT.paint, M(x, 0.036 + i * 0.06, z, Math.PI / 2, 0, 0), i % 2 ? 0xd8573a : 0xc94f34);
  for (const [x, z, ry] of [[2.6, 8.72, 0], [-9.2, 8.72, 0], [9.72, -3.0, Math.PI / 2], [9.72, 3.9, Math.PI / 2], [-3.5, 19.3, 0], [16, 19.2, 0]]) {
    b.add(box(0.56, 0.016, 0.3), MAT.paint, M(x, 0.008, z, 0, ry, 0), 0x55646a);
    for (let i = -2; i <= 2; i++) b.add(box(0.04, 0.02, 0.24), MAT.wet, M(x + (ry ? 0 : i * 0.1), 0.012, z + (ry ? i * 0.1 : 0), 0, ry, 0), 0x8d9aa0);
  }

  b.build(scene);

  // ---------- 系船浮标（动态） ----------
  {
    const list = [];
    const body = lathe([[0, -0.34], [0.3, -0.3], [0.36, -0.1], [0.36, 0.14], [0.28, 0.3], [0.1, 0.4], [0.0, 0.42]], 16);
    for (const d of BUOYS) {
      const g = new THREE.Group();
      const bb = new Builder();
      const numTex = ctex(128, 128, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.fillStyle = 'rgba(40,48,52,0.78)'; c.font = `bold 96px ${FONT_SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(d.num, w / 2, h / 2 + 6);
        c.globalCompositeOperation = 'destination-out';
        const r2 = new RNG(d.num.charCodeAt(0));
        for (let i = 0; i < 90; i++) { c.globalAlpha = r2.range(0.3, 0.9); c.beginPath(); c.arc(r2.next() * w, r2.next() * h, r2.range(1, 5), 0, TAU); c.fill(); }
      });
      const nm = toon({ map: numTex, alphaTest: true });
      const c = new THREE.Color(d.color);
      bb.add(body, MAT.gloss, null, d.color);
      bb.add(cyl(0.365, 0.365, 0.1, 16, true), MAT.gloss, M(0, 0.02, 0), 0xf7f5ef);
      bb.add(cyl(0.02, 0.02, 0.5, 6), MAT.wet, M(0, 0.6, 0), 0x8d9499);
      bb.add(tor(0.07, 0.016, 5, 10), MAT.wet, M(0, 0.88, 0), 0x8d9499);
      bb.add(sph(0.05, 6, 5), MAT.paint, M(0, 0.42, 0), 0xd8493a);
      for (const a of [0.6, 0.6 + Math.PI]) { const gg = new THREE.CylinderGeometry(0.365, 0.365, 0.24, 8, 1, true, a - 0.45, 0.9); bb.add(gg, nm, M(0, 0.02, 0)); }
      bb.build(g);
      const chain = mesh(cyl(0.018, 0.018, 1, 5), MAT.paint, { color: 0x6a4a3c, cast: false });
      chain.position.set(d.x, -2.0, d.z); chain.scale.y = 3.4; scene.add(chain);
      g.position.set(d.x, WATER_Y, d.z);
      scene.add(g);
      list.push({ g, d, ph: rng.next() * TAU });
    }
    out.buoys = list;
  }

  out.update = (st, t) => {
    const gk = gustAt(0.5, 10.5, st.gustT, WIND.speed, WIND.dx, WIND.dz) * (st.gustAmp || 0);
    // 风向袋：微风时斜垂，阵风时吹平
    const droop = 0.85 - 0.72 * gk + 0.06 * Math.sin(t * 0.7);
    out.windsock.rotation.set(0, -0.6435 + 0.12 * Math.sin(t * 0.5) + 0.1 * gk * Math.sin(t * 2.3), -droop, 'YXZ');
    for (const b of out.buoys) {
      const wk = wakeEnv('buoy' + b.d.num, b.d.x, b.d.z, st.tau);
      const g2 = gustAt(b.d.x, b.d.z, st.gustT, WIND.speed, WIND.dx, WIND.dz) * (st.gustAmp || 0);
      const amp = 1 + g2 * 1.5 + wk * 3.2;
      b.g.position.y = WATER_Y + 0.03 * Math.sin(t * 1.1 + b.ph) * amp;
      b.g.rotation.set(0.07 * Math.sin(t * 0.9 + b.ph) * amp, b.ph * 0.2 + 0.1 * Math.sin(t * 0.3 + b.ph), 0.07 * Math.sin(t * 1.25 + b.ph * 2) * amp);
    }
  };
  return out;
}
