// 生命：海鸥（盘旋/滑翔/停歇/受惊飞走）、港猫（避雨/巡游/回望镜头）、远处渔船
import * as THREE from 'three';
import { WATER_Y, BOLLARDS, LAMPS, DINGHY, SLIP, BW, BOATS } from './layout.js';
import { Builder, M, box, cyl, sph, tor, cone, merge, setColor, colorBy, mesh, register, tube } from '../core/geo.js';
import { toon, MAT, U } from '../core/toon.js';
import { RNG, TAU, lerp, clamp, smooth, ease, sat, pulse, hash1 } from '../core/util.js';
import { gustAt } from '../core/toon.js';
import { CYCLE, WIND } from './story.js';

const WHITE = 0xfbfaf6, GREY = 0xb4bec6, BLACK = 0x2c3336, ORANGE = 0xf2a230;

function buildGull() {
  const g = new THREE.Group();
  const bb = new Builder();
  const body = sph(1, 10, 8); body.scale(0.2, 0.085, 0.09);
  bb.add(body, MAT.paint, M(0, 0, 0), WHITE);
  bb.add(sph(0.058, 8, 6), MAT.paint, M(0.17, 0.055, 0), WHITE);
  bb.add(cone(0.02, 0.085, 6), MAT.paint, M(0.245, 0.045, 0, 0, 0, -Math.PI / 2), ORANGE);
  bb.add(sph(0.012, 5, 4), MAT.paint, M(0.2, 0.07, 0.042), 0x1f2a2e); bb.add(sph(0.012, 5, 4), MAT.paint, M(0.2, 0.07, -0.042), 0x1f2a2e);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0.0, 0.05, -0.16, 0.0, -0.05, -0.33, 0.01, 0], 3));
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0.0, 0.05, -0.16, 0.0, -0.05, -0.33, 0.01, 0, -0.16, 0.0, 0.05, -0.33, 0.01, 0, -0.16, 0.0, -0.05], 3));
  tail.computeVertexNormals();
  bb.add(tail, MAT.double, null, GREY);
  const legG = new Builder();
  for (const s of [-0.035, 0.035]) { legG.add(cyl(0.008, 0.008, 0.1, 4), MAT.paint, M(0.0, -0.12, s), ORANGE); legG.add(box(0.05, 0.008, 0.035), MAT.paint, M(0.012, -0.17, s), ORANGE); }
  const legs = new THREE.Group(); legG.build(legs);
  bb.build(g); g.add(legs);
  const wings = [];
  for (const s of [1, -1]) {
    const inner = new THREE.Group(), outer = new THREE.Group();
    const ib = new Builder(), ob = new Builder();
    const ig = box(0.12, 0.012, 0.26); ib.add(ig, MAT.double, M(0.0, 0, s * 0.13), GREY);
    const og = new THREE.BufferGeometry();
    const z0 = 0, z1 = s * 0.34, z2 = s * 0.3;
    og.setAttribute('position', new THREE.Float32BufferAttribute([0.06, 0, z0, -0.06, 0, z0, 0.02, 0, z1, 0.06, 0, z0, 0.02, 0, z1, -0.06, 0, z0, -0.06, 0, z0, 0.02, 0, z1, -0.03, 0, z2], 3));
    og.computeVertexNormals();
    colorBy(og, (x, y, z) => (Math.abs(z) > 0.2 ? BLACK : GREY));
    ob.add(og, MAT.double);
    inner.add(outer); outer.position.z = s * 0.26;
    ib.build(inner); ob.build(outer);
    inner.position.set(0.03, 0.05, s * 0.07);
    g.add(inner);
    wings.push({ inner, outer, s });
  }
  return { g, wings, legs };
}

export function buildLife(scene, ctx) {
  const rng = new RNG(909);
  const out = {};
  const boatGroup = (i) => ctx.boats.list[i].group;

  // ---------------- 海鸥 ----------------
  const perches = {
    bollard1: () => new THREE.Vector3(BOLLARDS[0].x, 0.56, BOLLARDS[0].z),
    bollard3: () => new THREE.Vector3(BOLLARDS[2].x, 0.56, BOLLARDS[2].z),
    bollardF: () => new THREE.Vector3(BOLLARDS[5].x, 0.56, BOLLARDS[5].z),
    lamp: () => new THREE.Vector3(LAMPS[1].x, 4.23, LAMPS[1].z),
    roofC: (t) => new THREE.Vector3(0.9, 2.2, 0.35).applyMatrix4(boatGroup(2).matrixWorld),
    railB: (t) => new THREE.Vector3(0.5, 2.1, -0.82).applyMatrix4(boatGroup(1).matrixWorld),
    water1: (t) => new THREE.Vector3(-3.5, WATER_Y + 0.03 + 0.02 * Math.sin(t * 1.1), -1.5),
    water2: (t) => new THREE.Vector3(-12.0, WATER_Y + 0.03 + 0.02 * Math.sin(t * 1.3 + 1), 2.5),
    bw: () => new THREE.Vector3(-1.5, 1.36, BW.z0 + 0.18),
    dinghy: () => new THREE.Vector3(DINGHY.x, ctx.dinghyTopY + 0.03, DINGHY.z + 0.3),
    sign: () => new THREE.Vector3(4.2, 2.14, 8.78),
  };
  const sched = [
    { cx: 2, cz: 0, a: 11, b: 8, h: 7.0, w: 0.33, th: 0.4, ev: [[4.0, 14.0, 'bollard1', 2.6]] },
    { cx: -4, cz: -3, a: 13, b: 9, h: 9.0, w: -0.29, th: 2.1, ev: [[17, 27, 'roofC', 2.2], [70, 82, 'water1', 0.5], [140, 152, 'bollard3', 2.9]] },
    { cx: 4, cz: 2, a: 9, b: 7, h: 6.0, w: 0.36, th: 4.0, ev: [[30, 42, 'lamp', 2.4], [95, 108, 'bw', 1.2], [150, 162, 'sign', 2.6]] },
    { cx: -8, cz: 0, a: 10, b: 10, h: 8.0, w: 0.31, th: 5.2, ev: [[44, 56, 'water2', 1.0], [112, 124, 'railB', 2.0]] },
    { cx: 0, cz: -8, a: 14, b: 6, h: 10.0, w: -0.27, th: 1.2, ev: [[60, 72, 'bollardF', 1.8], [130, 142, 'dinghy', 0.8]] },
    { cx: -6, cz: -6, a: 9, b: 8, h: 5.5, w: 0.38, th: 3.3, ev: [], skim: 1 },
    { cx: 6, cz: -2, a: 12, b: 10, h: 11.0, w: -0.25, th: 0.9, ev: [], skim: 0.6 },
  ];
  const gulls = sched.map((d, i) => {
    const m = buildGull();
    m.g.scale.setScalar(1.15);
    scene.add(m.g);
    return { ...m, d, ph: rng.next() * TAU, fl: rng.range(8.0, 9.5), w: d.w };
  });
  const TAPP = 4.5, TDEP = 3.2, D0 = 4.2;
  const orbitPos = (g, t, v) => {
    const d = g.d, th = d.th + d.w * t;
    let y = d.h + 0.7 * Math.sin(th * 2.3 + g.ph);
    if (d.skim) y -= (d.h - 1.2) * smooth(0.82, 1.0, Math.sin(th * 0.5 + g.ph)) * d.skim;
    return v.set(d.cx + Math.cos(th) * d.a, y, d.cz + Math.sin(th) * d.b);
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpP = new THREE.Vector3();
  /** 海鸥在故事时刻 t 的状态（纯函数 + 相机历史） */
  function gullState(g, t, camHist, st) {
    const cycle = Math.floor(t / CYCLE);
    let w = 0, perch = null, yaw = 0, leave = 0;
    for (let c = cycle - 1; c <= cycle + 1; c++) for (const e of g.d.ev) {
      const tl = e[0] + c * CYCLE, tv = e[1] + c * CYCLE;
      if (t < tl - TAPP || t > tv + TDEP + 1) continue;
      const pp = perches[e[2]](t);
      let tvE = tv;
      if (camHist) { const tc = camHist.firstNear(t, pp.x, pp.y, pp.z, D0, 6); if (tc >= tl + 0.6 && tc < tv) tvE = tc; }
      let we = 0;
      if (t < tl) we = ease((t - (tl - TAPP)) / TAPP);
      else if (t <= tvE) we = 1;
      else we = 1 - ease((t - tvE) / TDEP);
      if (we > w) { w = we; perch = pp; yaw = e[3]; leave = t - tvE; }
    }
    return { w, perch, yaw, leave };
  }
  function gullPos(g, t, camHist, v) {
    const s = gullState(g, t, camHist);
    orbitPos(g, t, v);
    if (s.w > 0) { v.lerp(s.perch, s.w); v.y += 0.9 * Math.sin(Math.PI * s.w) * (1 - s.w * 0.5); }
    return s;
  }
  out.gullPos = gullPos;

  // ---------------- 港猫 ----------------
  const cat = buildCat();
  scene.add(cat.g);
  const rampY = (z) => lerp(0, SLIP.yBot, clamp((SLIP.zTop - z) / (SLIP.zTop - SLIP.zBot), 0, 1));
  const groundY = (x, z) => {
    const inRamp = smooth(SLIP.x1 + 0.25, SLIP.x1 - 0.05, x) * smooth(SLIP.zTop + 0.3, SLIP.zTop - 0.1, z);
    return rampY(z) * inRamp;
  };
  const home = { x: DINGHY.x + 0.82, z: DINGHY.z + 0.1 };
  const trips = [
    // 第一趟（偶数循环）：去琴箱旁
    { out: 3.5, sit: [10.3, 14.6], back: 3.0, path: [[home.x, home.z], [-13.2, 11.4], [-12.2, 10.9], [-6.0, 10.6], [0.5, 10.2], [3.6, 10.0], [4.35, 9.55]], backPath: [[4.35, 9.55], [3.2, 10.6], [-2.0, 11.3], [-8.0, 11.2], [-12.4, 11.1], [-13.3, 11.5], [home.x, home.z]], face: 2.5 },
    // 第二趟：去晒网架
    { out: 110.5, sit: [114.9, 119.2], back: 2.4, path: [[home.x, home.z], [-13.2, 11.5], [-12.2, 11.2], [-8.0, 11.9], [-5.6, 12.4]], backPath: [[-5.6, 12.4], [-7.5, 13.2], [-11.0, 13.4], [-12.6, 12.2], [-13.4, 11.6], [home.x, home.z]], face: -1.2 },
    // 奇数循环的第一趟：在绞盘附近转转
    { out: 3.5, sit: [5.6, 8.2], back: 2.2, path: [[home.x, home.z], [-13.2, 11.5], [-12.2, 11.2], [-11.2, 11.3]], backPath: [[-11.2, 11.3], [-11.8, 12.2], [-13.0, 12.0], [-13.4, 11.6], [home.x, home.z]], face: 0.6 },
  ];
  const pathLen = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; };
  const along = (p, d, outP) => {
    let acc = 0;
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (acc + l >= d || i === p.length - 1) { const u = l > 0 ? clamp((d - acc) / l, 0, 1) : 0; outP.x = lerp(p[i - 1][0], p[i][0], u); outP.z = lerp(p[i - 1][1], p[i][1], u); outP.yaw = Math.atan2(-(p[i][1] - p[i - 1][1]), p[i][0] - p[i - 1][0]); return outP; }
      acc += l;
    }
    return outP;
  };
  const cp = { x: 0, z: 0, yaw: 0 };

  // ---------------- 远处渔船（淡雾中驶过） ----------------
  const far = new THREE.Group();
  {
    const fb = new Builder();
    const hz = toon({ vertexColors: true, transparent: true, opacity: 0.9, edge: 0.25, depthWrite: true });
    const hb = new THREE.BufferGeometry();
    const P = [[-1.4, 0.28, 0.42], [1.0, 0.3, 0.42], [1.7, 0.4, 0], [1.0, 0.3, -0.42], [-1.4, 0.28, -0.42], [-1.4, -0.1, 0.3], [1.0, -0.1, 0.3], [1.4, -0.05, 0], [1.0, -0.1, -0.3], [-1.4, -0.1, -0.3]];
    const idx = [[0, 1, 6], [0, 6, 5], [1, 2, 7], [1, 7, 6], [2, 3, 8], [2, 8, 7], [3, 4, 9], [3, 9, 8], [4, 0, 5], [4, 5, 9], [0, 4, 3], [0, 3, 2], [0, 2, 1]];
    const pos = []; for (const f of idx) for (const i of f) pos.push(...P[i]);
    hb.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hb.computeVertexNormals();
    fb.add(hb, hz, null, 0xdfe9ec);
    fb.add(box(0.9, 0.5, 0.6), hz, M(0.2, 0.55, 0), 0xe6eef0);
    fb.add(box(1.0, 0.05, 0.7), hz, M(0.2, 0.82, 0), 0xc3d6da);
    fb.add(cyl(0.015, 0.015, 0.9, 5), hz, M(0.3, 1.25, 0), 0xd3e0e3);
    fb.add(box(1.2, 0.05, 0.8), hz, M(-0.9, 0.75, 0), 0xc3d6da);
    const ms = fb.build(far, { cast: false });
    far.userData.mats = [hz];
    far.scale.setScalar(0.55);
    far.visible = false;
    scene.add(far);
  }

  out.reset = () => {};
  out.update = (st, t, dt, camHist, camera) => {
    // ---- 海鸥 ----
    for (const g of gulls) {
      const s = gullPos(g, t, camHist, tmpA);
      gullPos(g, t + 0.06, camHist, tmpB);
      let yaw, pitch = 0, roll = 0;
      const dx = tmpB.x - tmpA.x, dz = tmpB.z - tmpA.z, dy = tmpB.y - tmpA.y, dl = Math.hypot(dx, dz);
      if (dl > 1e-3) yaw = Math.atan2(-dz, dx); else yaw = s.yaw;
      if (s.w > 0.9) yaw = lerp(yaw, s.yaw, (s.w - 0.9) / 0.1);
      pitch = dl > 1e-3 ? clamp(Math.atan2(dy, dl), -0.6, 0.6) * (1 - s.w) : 0;
      // 盘旋时向内倾斜
      roll = (1 - s.w) * clamp(g.d.w * 0.9, -0.45, 0.45);
      const near = s.w > 0.02 && s.w < 0.98;
      const land = s.w > 0.75 && s.w < 1 && s.leave < 0;
      const glide = smooth(0.25, 0.55, Math.sin(t * 0.45 + g.ph));
      let amp = (1 - glide) * 0.55 + glide * 0.05;
      if (near) amp = 0.62;
      let ang = amp * Math.sin(t * g.fl + g.ph) + 0.1;
      if (land) { ang = 0.38 + 0.12 * Math.sin(t * g.fl * 1.2); pitch += 0.35 * (s.w - 0.75) / 0.25; }
      const fold = smooth(0.86, 1.0, s.w);
      g.g.position.copy(tmpA);
      g.g.rotation.set(roll, yaw, pitch, 'YXZ');
      for (const wg of g.wings) {
        wg.inner.rotation.set(-wg.s * ang * (1 - fold) - wg.s * 0.55 * fold, wg.s * -1.42 * fold, 0);
        wg.outer.rotation.set(-wg.s * (amp * 0.5 * Math.sin(t * g.fl + g.ph - 0.9)) * (1 - fold) - wg.s * 0.2 * fold, wg.s * -0.35 * fold, 0);
        wg.inner.scale.set(1 - 0.3 * fold, 1, 1 - 0.1 * fold);
      }
      g.legs.visible = s.w > 0.8;
      // 停歇时偶尔转头
      if (s.w >= 0.99) g.g.rotation.y += 0.5 * Math.max(0, Math.sin(t * 0.7 + g.ph * 3)) ** 8;
    }

    // ---- 港猫 ----
    {
      const cycle = st.cycle, tau = st.tau;
      const idx = cycle % 2 === 0 ? [trips[0], trips[1]] : [trips[2], trips[1]];
      let mode = 'home', tr = null, u = 0;
      for (const tp of idx) {
        if (tau >= tp.out && tau < tp.sit[0]) { mode = 'out'; tr = tp; u = (tau - tp.out) / (tp.sit[0] - tp.out); }
        else if (tau >= tp.sit[0] && tau < tp.sit[1]) { mode = 'sit'; tr = tp; u = (tau - tp.sit[0]) / (tp.sit[1] - tp.sit[0]); }
        else if (tau >= tp.sit[1] && tau < tp.sit[1] + pathLen(tp.backPath) / tp.back) { mode = 'back'; tr = tp; u = (tau - tp.sit[1]) / (pathLen(tp.backPath) / tp.back); }
      }
      let x = home.x, z = home.z, yaw = 0.9, walk = 0, sit = 0, crouch = 0, sniff = 0;
      if (mode === 'home') {
        sit = 1;   // 蹲坐在舢板舷边
      } else if (mode === 'out') {
        along(tr.path, pathLen(tr.path) * u, cp); x = cp.x; z = cp.z; yaw = cp.yaw; walk = 1; crouch = 1 - smooth(0, 0.06, u);
      } else if (mode === 'back') {
        along(tr.backPath, pathLen(tr.backPath) * u, cp); x = cp.x; z = cp.z; yaw = cp.yaw; walk = 1; sit = 1 - smooth(0, 0.08, u); crouch = smooth(0.94, 1.0, u);
      } else {
        const e = tr.path[tr.path.length - 1]; x = e[0]; z = e[1]; yaw = tr.face; sit = smooth(0, 0.15, u) * (1 - smooth(0.92, 1.0, u)); sniff = pulse(u, 0.05, 0.2, 0.4, 0.55);
      }
      const y = groundY(x, z);
      cat.g.position.set(x, y, z);
      cat.g.rotation.y = yaw;
      cat.pose(t, { walk, sit, crouch, sniff, speed: mode === 'back' ? 1.25 : 1 }, camera);
    }

    // ---- 远处渔船 ----
    {
      const tau = st.tau;
      const a = pulse(tau, 126, 131, 160, 166);
      far.visible = a > 0.01;
      if (far.visible) {
        const u = (tau - 126) / 40;
        far.position.set(lerp(5.2, -17.5, u), WATER_Y + 0.02 * Math.sin(t * 0.9), -17.2 + 0.25 * Math.sin(u * 5));
        far.rotation.set(0.02 * Math.sin(t * 0.8), Math.PI, 0.01);
        for (const m of far.userData.mats) m.opacity = a * 0.92;
      }
    }
  };
  out.gulls = gulls; out.cat = cat;
  return out;
}

/** 港猫（三毛猫）：身体、头、四肢、尾巴；pose() 根据状态驱动 */
function buildCat() {
  const g = new THREE.Group();
  const S = 1.12;
  const fur = (x, y, z) => { const n = Math.sin(x * 23 + 1.3) * Math.cos(z * 19 + y * 11); return n > 0.35 ? 0xe09a4a : n < -0.45 ? 0x3a3a3c : 0xf7f3ea; };
  const bodyG = new THREE.Group();
  const bb = new Builder();
  const body = sph(1, 14, 10); body.scale(0.2, 0.088, 0.092);
  colorBy(body, fur);
  bb.add(body, MAT.paint);
  bb.add(sph(0.075, 10, 8), MAT.paint, M(0.17, 0.02, 0, 0, 0, 0, 1, 1, 0.95), 0xf7f3ea);
  bb.add(sph(0.05, 8, 6), MAT.paint, M(0.13, 0.06, 0.035), 0xe09a4a);
  bb.build(bodyG);
  g.add(bodyG);
  // 头
  const head = new THREE.Group();
  const hb = new Builder();
  const hg = sph(0.074, 12, 10); hg.scale(1.05, 0.92, 1.0);
  colorBy(hg, (x, y, z) => (z > 0.02 && y > 0.01 ? 0xe09a4a : z < -0.02 && y > 0.02 ? 0x3a3a3c : 0xf7f3ea));
  hb.add(hg, MAT.paint);
  for (const s of [-1, 1]) { hb.add(cone(0.03, 0.06, 4), MAT.paint, M(-0.01, 0.075, s * 0.045, s * 0.25, 0, 0), s > 0 ? 0xe09a4a : 0x3a3a3c); hb.add(cone(0.016, 0.035, 4), MAT.paint, M(0.0, 0.072, s * 0.045, s * 0.25, 0, 0), 0xf2b8b0); }
  hb.add(sph(0.03, 8, 6), MAT.paint, M(0.06, -0.018, 0, 0, 0, 0, 0.9, 0.7, 1.0), 0xf7f3ea);
  hb.add(sph(0.011, 5, 4), MAT.paint, M(0.088, -0.008, 0), 0xe89a9a);
  for (const s of [-1, 1]) { hb.add(sph(0.017, 8, 6), MAT.gloss, M(0.058, 0.018, s * 0.034), 0xc8d24a); hb.add(sph(0.009, 6, 5), MAT.paint, M(0.071, 0.018, s * 0.034, 0, 0, 0, 0.5, 1.3, 1), 0x1f2a2e); }
  hb.build(head);
  bodyG.add(head);
  // 腿（挂在身体上）
  const legs = [];
  for (const [x, z] of [[0.12, 0.05], [0.12, -0.05], [-0.12, 0.055], [-0.12, -0.055]]) {
    const lg = new THREE.Group();
    const lb = new Builder();
    lb.add(cyl(0.024, 0.02, 0.14, 6), MAT.paint, M(0, -0.07, 0), x > 0 ? 0xf7f3ea : 0xe09a4a);
    lb.add(sph(0.024, 6, 5), MAT.paint, M(0.008, -0.14, 0, 0, 0, 0, 1.2, 0.6, 1), 0xf7f3ea);
    lb.build(lg);
    lg.position.set(x, -0.03, z);
    bodyG.add(lg); legs.push(lg);
  }
  // 尾巴（三节）
  const tail = [];
  let parent = bodyG, px = -0.19, py = 0.03;
  for (let i = 0; i < 3; i++) {
    const tg = new THREE.Group();
    const tb = new Builder();
    tb.add(cyl(0.02 - i * 0.003, 0.022 - i * 0.003, 0.1, 6), MAT.paint, M(-0.05, 0, 0, 0, 0, Math.PI / 2), i === 2 ? 0x3a3a3c : (i === 1 ? 0xe09a4a : 0xf7f3ea));
    tb.build(tg);
    tg.position.set(px, py, 0);
    parent.add(tg); tail.push(tg);
    parent = tg; px = -0.1; py = 0;
  }
  g.scale.setScalar(S);
  const v = new THREE.Vector3();
  function pose(t, s, camera) {
    const { walk, sit, crouch, sniff, speed } = s;
    const ph = t * 11 * speed;
    // 身体：站立 0.17，趴卧 0.09，坐 0.15 且前倾
    const tilt = 0.5 * sit;
    bodyG.position.y = lerp(lerp(0.17, 0.09, crouch), 0.15, sit) + (walk > 0 ? 0.006 * Math.sin(ph * 2) : 0);
    bodyG.rotation.z = tilt;
    head.position.set(0.2, lerp(0.07, 0.1, sit), 0);
    // 抬头看镜头
    let hx = 0, hy = 0;
    if (camera) {
      v.copy(camera.position); g.worldToLocal(v);
      const d = v.length();
      const k = smooth(9, 5, d);
      if (k > 0) { const yawTo = Math.atan2(-v.z, v.x), pitchTo = Math.atan2(v.y - 0.25, Math.hypot(v.x, v.z)); hy = clamp(yawTo, -1.2, 1.2) * k; hx = clamp(pitchTo, -0.6, 1.0) * k; }
    }
    head.rotation.set(0, hy + 0.25 * Math.sin(t * 0.6) * (1 - walk) * (1 - crouch * 0.7), hx - sniff * 0.7 + 0.05 * Math.sin(t * 1.3) - tilt, 'YXZ');
    for (let i = 0; i < 4; i++) {
      const front = i < 2, sgn = (i % 2 === 0) ? 1 : -1;
      let rx = 0, len = 1;
      if (walk > 0.01) rx = Math.sin(ph + (front ? 0 : Math.PI) + (sgn > 0 ? 0 : Math.PI)) * 0.6 * walk;
      len = lerp(1, 0.28, crouch);
      if (sit > 0.01) { if (front) { rx = lerp(rx, -tilt * 0.9, sit); len = lerp(len, 1.12, sit); } else { len = lerp(len, 0.4, sit); rx = lerp(rx, 0.9, sit); } }
      legs[i].rotation.z = rx;
      legs[i].scale.y = len;
    }
    const sw = Math.sin(t * (walk > 0 ? 3.2 : 1.1)) * (walk > 0 ? 0.3 : 0.12);
    // 站立/行走时尾巴上翘；坐着时尾巴贴地绕到身侧、尾尖勾起
    const up = lerp(lerp(0.5, -0.1, crouch), 0.9, walk * (1 - sit));
    tail[0].rotation.set(0, sw * 0.6, lerp(-up * (1 - crouch * 0.8), -0.35, sit) - tilt * (1 - sit));
    tail[1].rotation.set(0, sw + 0.55 * sit, lerp(-up * 0.5 + (crouch > 0.5 ? 0.5 : 0), -0.05, sit));
    tail[2].rotation.set(0, sw * 1.4 + 0.35 * sit, lerp(-up * 0.3 + (crouch > 0.5 ? 0.4 : 0), -0.85, sit));
  }
  return { g, pose };
}
