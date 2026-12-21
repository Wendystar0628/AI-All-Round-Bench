// L 形码头细节、防波堤与灯塔、山坡民家、远景、水洼、滑道、台阶
import * as THREE from 'three';
import { makeCanvas, mulberry32, toonMat, addOutline, box, cyl, sph, clamp, lerp, smoothstep } from './util.js';
import { gustStrength } from './sky.js';
import { BASE, BASE_H, WATER_Y } from './base.js';

function hazardTexture() {
  return makeCanvas(128, 32, (g, w, h) => {
    g.fillStyle = '#e8b93c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2e2c28';
    for (let x = -h; x < w + h; x += 24) {
      g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 12, 0); g.lineTo(x + 12, h); g.fill();
    }
    // 磨损
    const rng = mulberry32(3);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(230,230,220,${0.05 + rng() * 0.12})`;
      g.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

export function buildStructures(scene, ctx) {
  const g = new THREE.Group(); scene.add(g);
  const rng = mulberry32(77);

  // ---------- 护轮坎黄黑警示条 ----------
  const hzTex = hazardTexture(); hzTex.wrapS = THREE.RepeatWrapping; hzTex.repeat.set(30, 1);
  const hzMat = toonMat(0xffffff, { map: hzTex });
  const hz = box(1.0, 0.16, BASE, hzMat, -0.7, 0.08, 0);
  hz.receiveShadow = true;
  g.add(hz);

  // ---------- 台阶（伸向水边） ----------
  const stepMat = toonMat(0xc4c8c4);
  const steps = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const s = box(1.6, 0.55, 5.5, stepMat, 0.9 + i * 1.5, -0.28 - i * 0.55, -8);
    s.castShadow = s.receiveShadow = true;
    steps.add(s);
  }
  g.add(steps);
  // ---------- 上下船平台 ----------
  const plat = box(5, 0.5, 7, toonMat(0xbfc4c0), 3.5, -1.9, -1);
  plat.castShadow = plat.receiveShadow = true;
  g.add(plat);
  for (const [dx, dz] of [[1.2, -4], [1.2, 2], [5.8, -4], [5.8, 2]]) {
    const p = cyl(0.14, 0.14, 2.6, stepMat, dx, -1.4, dz);
    g.add(p);
  }

  // ---------- 斜坡滑道 ----------
  const ramp = box(3.4, 0.3, 8, toonMat(0xc0c5c1), 3.4, -1.2, 26);
  ramp.rotation.z = 0.42;
  ramp.castShadow = ramp.receiveShadow = true;
  g.add(ramp);

  // ---------- 水洼（色块化倒影 + 涟漪） ----------
  ctx.puddles = [];
  const puddleSpots = [[-14, 16, 4.2], [-28, -6, 3.2], [-10, -22, 2.6], [-38, 30, 3.6], [-8, -6, 2.8], [-20, 8, 2.2]];
  for (const [x, z, r] of puddleSpots) {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rr = r * (0.75 + 0.25 * Math.sin(i * 2.7 + x));
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.8;
      i ? shape.lineTo(px, py) : shape.moveTo(px, py);
    }
    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x9fc6cc, transparent: true, opacity: 0.85, shininess: 160,
      specular: 0xffffff, emissive: 0x24404a, emissiveIntensity: 0.4,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z);
    m.renderOrder = 3;
    g.add(m);
    // 画上去的“倒影”色块（船白、灯杆深、暖金）
    const decals = [];
    const decCols = [0xf2f6f5, 0x2a4a52, 0xffe9b0, 0x7fb8c9];
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(r * (0.12 + rng() * 0.2), 7),
        new THREE.MeshBasicMaterial({ color: decCols[i % 4], transparent: true, opacity: 0.5, depthWrite: false }));
      d.rotation.x = -Math.PI / 2;
      d.position.set(x + (rng() - 0.5) * r, 0.045, z + (rng() - 0.5) * r * 0.8);
      d.renderOrder = 4;
      g.add(d); decals.push(d);
    }
    // 涟漪环
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 28), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.05, z); ring.renderOrder = 4;
    g.add(ring);
    ctx.puddles.push({ mesh: m, ring, ringMat, decals, ph: rng() * 9, x, z, r });
  }

  // ---------- 防波堤（南端短堤）+ 灯塔 ----------
  const bwMat = toonMat(0xcfd3cf);
  const bw = box(46, 9, 5.4, bwMat, 22, -4.5, -52);
  bw.castShadow = bw.receiveShadow = true;
  g.add(bw);
  const bwTop = box(46, 0.5, 5.8, toonMat(0xdde1dd), 22, 0.25, -52);
  bwTop.receiveShadow = true;
  g.add(bwTop);
  addOutline(bwTop, 0.06);
  // 堤边矮 parapet
  const par = box(46, 0.9, 0.5, bwMat, 22, 0.95, -49.6);
  g.add(par);

  // 灯塔
  const lh = new THREE.Group();
  lh.position.set(44, 0.5, -52);
  const towerMatW = toonMat(0xf6f5f0), towerMatR = toonMat(0xd8453a);
  const base = cyl(3.0, 3.4, 1.4, bwMat, 0, 0.7, 0, 18); lh.add(base);
  const segs = [[2.6, 2.2, 3.2, towerMatR], [2.2, 1.9, 3.0, towerMatW], [1.9, 1.6, 2.8, towerMatR], [1.6, 1.4, 2.4, towerMatW]];
  let y = 1.4;
  for (const [rt, rb, h, m] of segs) { const s = cyl(rt, rb, h, m, 0, y + h / 2, 0, 18); s.castShadow = true; lh.add(s); y += h; }
  const gallery = cyl(2.0, 2.0, 0.5, toonMat(0x3a3f42), 0, y + 0.25, 0, 18); lh.add(gallery);
  // 灯室（玻璃 + 发光灯）
  ctx.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff2b8 });
  const lampRoom = cyl(1.15, 1.15, 1.7, new THREE.MeshPhongMaterial({ color: 0xbfe8ea, transparent: true, opacity: 0.45, shininess: 120 }), 0, y + 1.35, 0, 14);
  lh.add(lampRoom);
  const lampCore = sph(0.62, ctx.lampGlowMat, 0, y + 1.35, 0); lh.add(lampCore);
  ctx.lighthouseLamp = lampCore;
  const dome = sph(1.25, towerMatR, 0, y + 2.5, 0, 14, 8); dome.scale.y = 0.75; lh.add(dome);
  const fin = cyl(0.08, 0.08, 0.9, towerMatR, 0, y + 3.2, 0); lh.add(fin);
  addOutline(lh.children[1], 0.05);
  g.add(lh);
  ctx.lighthouse = lh;

  // ---------- 山坡 + 民家（远端西北角） ----------
  const hill = new THREE.Mesh(new THREE.SphereGeometry(26, 24, 16), toonMat(0x86b06b));
  hill.scale.set(1.25, 0.62, 1.0);
  hill.position.set(-46, -7, -46);
  hill.castShadow = hill.receiveShadow = true;
  g.add(hill);
  const hill2 = new THREE.Mesh(new THREE.SphereGeometry(16, 20, 12), toonMat(0x7aa562));
  hill2.scale.set(1.2, 0.5, 1); hill2.position.set(-28, -8.5, -38);
  hill2.castShadow = hill2.receiveShadow = true;
  g.add(hill2);
  // 树
  ctx.trees = [];
  const trunkMat = toonMat(0x6b4f36);
  for (let i = 0; i < 16; i++) {
    const t = new THREE.Group();
    const th = 1.2 + rng() * 1.6;
    t.add(cyl(0.14, 0.2, th, trunkMat, 0, th / 2, 0));
    const cMat = toonMat(rng() > 0.4 ? 0x5f9a52 : 0x6fae60);
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.5 + rng(), 3 + rng() * 2, 8), cMat);
    c1.position.y = th + 1.2; c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.0 + rng() * 0.5, 2.2, 8), cMat);
    c2.position.y = th + 2.4; c2.castShadow = true;
    t.add(c1, c2);
    const a = rng() * Math.PI * 2, rr = 4 + rng() * 20;
    const hx = -46 + Math.cos(a) * rr * 1.25, hz = -46 + Math.sin(a) * rr;
    // 山坡表面高度近似
    const hy = -7 + 26 * 0.62 * Math.sqrt(Math.max(0, 1 - ((hx + 46) / (26 * 1.25)) ** 2 - ((hz + 46) / 26) ** 2));
    t.position.set(hx, Math.max(hy, -0.5), hz);
    t.userData.ph = rng() * 6.3;
    g.add(t); ctx.trees.push(t);
  }
  // 瓦顶民家
  const houseBody = toonMat(0xe8e2d4), roofMat = toonMat(0x596069);
  const houses = [[-40, -40, 5, 4, 3.4, 0.6], [-52, -34, 4.4, 3.4, 3, 2.2], [-33, -50, 4.8, 3.8, 3.2, 4.0]];
  for (const [hx, hz, w, d, h, rot] of houses) {
    const house = new THREE.Group();
    const body = box(w, h, d, houseBody, 0, h / 2, 0); body.castShadow = body.receiveShadow = true;
    house.add(body);
    const roofGeo = new THREE.CylinderGeometry(Math.max(w, d) * 0.72, Math.max(w, d) * 0.72, d + 0.8, 3, 1);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
    roof.scale.set(1, 1, 0.62);
    roof.position.y = h + 0.9; roof.castShadow = true;
    house.add(roof);
    // 窗（暖光）
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd98f });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), winMat);
    win.position.set(w / 2 + 0.01, h * 0.55, 0); win.rotation.y = Math.PI / 2;
    house.add(win);
    const hy = -7 + 26 * 0.62 * Math.sqrt(Math.max(0, 1 - ((hx + 46) / 32.5) ** 2 - ((hz + 46) / 26) ** 2));
    house.position.set(hx, Math.max(hy, 0), hz);
    house.rotation.y = rot;
    g.add(house);
  }

  // ---------- 远景：远处长防波堤 + 渔船剪影 ----------
  const farMat = toonMat(0xb9c4c2);
  const farBW = box(10, 5, 170, farMat, 340, -1, -10);
  g.add(farBW);
  ctx.farBoats = [];
  const farBoatMat = toonMat(0xdfe6e4);
  for (let i = 0; i < 2; i++) {
    const fb = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.6, 9, 4, 8), farBoatMat);
    hull.rotation.z = Math.PI / 2; hull.scale.set(1, 1, 0.45);
    fb.add(hull);
    const cab = box(3, 1.8, 2.4, farBoatMat, -1, 1.4, 0);
    fb.add(cab);
    fb.userData = { seed: i * 40 + 9, sp: 0.008 + i * 0.004 };
    g.add(fb); ctx.farBoats.push(fb);
  }

  // ---------- 远海漂移的极淡雾气 ----------
  ctx.fogPatches = [];
  const fogTex = makeCanvas(256, 256, (gg, w, h) => {
    const r2 = mulberry32(63);
    gg.clearRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) {
      const x = r2() * w, y = r2() * h, r = 30 + r2() * 70;
      const grd = gg.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(240,248,248,0.16)');
      grd.addColorStop(1, 'rgba(240,248,248,0)');
      gg.fillStyle = grd; gg.beginPath(); gg.arc(x, y, r, 0, 7); gg.fill();
    }
  });
  for (let i = 0; i < 7; i++) {
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(90 + (i % 3) * 40, 26 + (i % 2) * 12),
      new THREE.MeshBasicMaterial({ map: fogTex, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    fm.position.set(120 + (i * 67) % 320, 1.5 + (i % 3) * 1.2, -140 + (i * 53) % 280);
    fm.renderOrder = 9;
    fm.userData = { sp: 1.2 + (i % 3) * 0.7, ph: i * 31.7 };
    g.add(fm);
    ctx.fogPatches.push(fm);
  }

  // ---------- 动画 ----------
  ctx.updaters.push((t, camPos) => {
    const gust = gustStrength(t);
    // 淡雾缓慢流动
    for (const fp of ctx.fogPatches) {
      fp.position.x = 120 + ((fp.userData.ph + t * fp.userData.sp) % 320);
      fp.position.z += Math.sin(t * 0.1 + fp.userData.ph) * 0.01;
    }
    // 树冠随风
    for (const tr of ctx.trees) tr.rotation.z = Math.sin(t * (1.2 + gust * 5)) * (0.03 + gust * 0.16) + Math.sin(t * 0.5 + tr.userData.ph) * 0.02;
    // 水洼涟漪
    for (const p of ctx.puddles) {
      const u = ((t * 0.14 + p.ph) % 1);
      p.ring.scale.setScalar(0.3 + u * p.r * 1.1);
      p.ringMat.opacity = 0.5 * (1 - u);
      for (let i = 0; i < p.decals.length; i++) {
        const d = p.decals[i];
        d.position.x += Math.sin(t * 0.6 + p.ph + i * 2) * 0.004;
        d.material.opacity = 0.4 + 0.15 * Math.sin(t * 1.3 + i + p.ph);
      }
    }
    // 远船缓慢游弋
    for (const fb of ctx.farBoats) {
      const u = fb.userData;
      const x = 320 + Math.sin(t * u.sp + u.seed) * 60;
      const z = -10 + Math.cos(t * u.sp * 0.7 + u.seed) * 70;
      fb.position.set(x, WATER_Y + 0.4, z);
      fb.rotation.y = Math.atan2(Math.cos(t * u.sp + u.seed) * 60 * u.sp, -Math.sin(t * u.sp * 0.7 + u.seed) * 49 * u.sp);
    }
    // 灯塔白天偶亮
    const flash = ctx.flash ? ctx.flash(t) : 0;
    if (ctx.lampGlowMat) {
      ctx.lampGlowMat.color.setRGB(1, 0.95, 0.72);
      const s = 1 + flash * 2.2;
      ctx.lighthouseLamp.scale.setScalar(s);
    }
  });

  return g;
}
