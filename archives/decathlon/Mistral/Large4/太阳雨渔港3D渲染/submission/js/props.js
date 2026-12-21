// 码头道具、动物（海鸥/港猫）、人迹静物、滴水
import * as THREE from 'three';
import { makeCanvas, mulberry32, toonMat, textTexture, addOutline, box, cyl, sph, clamp, lerp, smoothstep } from './util.js';
import { rainIntensity, windDir, gustStrength } from './sky.js';
import { WATER_Y } from './base.js';

function netTexture() {
  return makeCanvas(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(230,228,214,0.9)'; g.lineWidth = 2;
    for (let i = 0; i <= w; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.strokeStyle = 'rgba(200,196,180,0.9)';
    for (let i = 0; i <= w; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 6, h); g.stroke(); }
  });
}
function vendingTexture() {
  return makeCanvas(128, 192, (g, w, h) => {
    g.fillStyle = '#d8dee0'; g.fillRect(0, 0, w, h);
    // 灯箱招牌
    g.fillStyle = '#2a4a5a'; g.fillRect(0, 0, w, 34);
    g.fillStyle = '#ffe9a8'; g.font = 'bold 20px "Microsoft YaHei"'; g.textAlign = 'center';
    g.fillText('饮  料', w / 2, 24);
    // 饮品格
    const cols = ['#e86a5a', '#5aa8e8', '#f2c832', '#6ac98a', '#e89a5a', '#b48ae0'];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      g.fillStyle = cols[(r * 4 + c) % 6];
      g.fillRect(8 + c * 29, 44 + r * 34, 22, 26);
    }
    // 取货口
    g.fillStyle = '#3a4044'; g.fillRect(10, 152, w - 20, 30);
    // 磨损
    const rng = mulberry32(9);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(${rng() > 0.5 ? '120,80,60' : '220,224,222'},${0.08 + rng() * 0.15})`;
      g.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

export function buildProps(scene, ctx) {
  const g = new THREE.Group(); scene.add(g);
  const rng = mulberry32(314);

  // ---------- 系船柱（黑色铸铁） ----------
  const bollardMat = toonMat(0x2e3236);
  ctx.bollards = [];
  for (const z of ctx.bollardZs) {
    const b = new THREE.Group();
    const base = cyl(0.34, 0.42, 0.25, bollardMat, 0, 0.12, 0, 12);
    const post = cyl(0.2, 0.24, 0.55, bollardMat, 0, 0.5, 0, 12);
    const cap = sph(0.24, bollardMat, 0, 0.82, 0, 10, 8);
    b.add(base, post, cap);
    b.traverse(o => { o.castShadow = true; });
    b.position.set(-0.9, 0, z);
    g.add(b);
    ctx.bollards.push(b);
  }

  // ---------- 码头灯柱 + 环形灯罩 + 电线 ----------
  const poleMat = toonMat(0x3a4448);
  ctx.lampPosts = [];
  const lampZs = [-44, 0, 40];
  for (const z of lampZs) {
    const lp = new THREE.Group();
    const pole = cyl(0.09, 0.13, 6.4, poleMat, 0, 3.2, 0, 10);
    pole.castShadow = true;
    lp.add(pole);
    const arm = cyl(0.06, 0.06, 1.2, poleMat, 0.5, 6.3, 0, 8); arm.rotation.z = Math.PI / 2;
    lp.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 18), toonMat(0x2e3a3e));
    ring.position.set(1.05, 6.15, 0); ring.rotation.y = Math.PI / 2;
    lp.add(ring);
    addOutline(pole, 0.035); addOutline(ring, 0.03);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d0 });
    const bulb = sph(0.24, bulbMat, 1.05, 6.15, 0, 10, 8);
    lp.add(bulb);
    // 小旗
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), toonMat(0xe86a5a, { side: THREE.DoubleSide }));
    flag.position.set(0.4, 6.0, 0);
    lp.add(flag);
    lp.userData.flag = flag;
    lp.position.set(-7, 0, z);
    g.add(lp);
    ctx.lampPosts.push(lp);
  }
  // 电线（灯柱间悬链线）
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2c3034 });
  for (let i = 0; i < lampZs.length - 1; i++) {
    const a = new THREE.Vector3(-7, 6.3, lampZs[i]);
    const b = new THREE.Vector3(-7, 6.3, lampZs[i + 1]);
    const mid = a.clone().lerp(b, 0.5); mid.y -= 1.6;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)), wireMat);
    g.add(wire);
  }

  // ---------- 白色塑料鱼箱 + 蓝色周转筐（淋湿叠放） ----------
  const crateW = toonMat(0xeef0ec), crateB = toonMat(0x5a9fd0);
  const crateStack = new THREE.Group();
  const stackPos = [[-9, -14], [-9, -12.4], [-10.6, -13.2], [-9, -10.8]];
  stackPos.forEach(([x, z], i) => {
    const c = box(1.7, 0.62, 1.1, i % 3 ? crateW : crateB, x, 0.31 + Math.floor(i / 4) * 0.64, z);
    c.rotation.y = (i * 0.7) % 0.5 - 0.25;
    c.castShadow = c.receiveShadow = true;
    crateStack.add(c);
  });
  for (let i = 0; i < 3; i++) {
    const c = box(1.5, 0.55, 1.0, crateB, -12 + i * 0.3, 0.28 + i * 0.56, -16.5);
    c.rotation.y = i * 0.4;
    c.castShadow = c.receiveShadow = true;
    crateStack.add(c);
  }
  g.add(crateStack);

  // ---------- 晒渔网的铁架 ----------
  ctx.netRack = new THREE.Group();
  const frameMat = toonMat(0x7a8288);
  for (const dx of [-2.2, 2.2]) {
    const leg = cyl(0.05, 0.05, 2.6, frameMat, dx, 1.3, 0);
    ctx.netRack.add(leg);
  }
  const topBar = cyl(0.05, 0.05, 4.6, frameMat, 0, 2.6, 0, 8); topBar.rotation.z = Math.PI / 2;
  ctx.netRack.add(topBar);
  const netTex = netTexture();
  const net = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.3, 1, 1),
    new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, opacity: 0.95 }));
  net.position.set(0, 1.45, 0.02);
  ctx.netRack.add(net);
  ctx.netRack.userData.net = net;
  ctx.netRack.position.set(-15, 0, 7);
  g.add(ctx.netRack);

  // ---------- 缀满浮球的绳串 ----------
  ctx.buoyString = new THREE.Group();
  const ropePts = [];
  for (let i = 0; i <= 12; i++) ropePts.push(new THREE.Vector3(0, 0.25 + Math.sin(i / 12 * Math.PI) * 0.15, i * 0.9 - 5.4));
  const stringRope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts), 20, 0.03, 4), toonMat(0xc9b892));
  ctx.buoyString.add(stringRope);
  for (let i = 0; i <= 12; i++) {
    const f = sph(0.16, toonMat(i % 2 ? 0xf2c832 : 0xe86a4a), 0, ropePts[i].y, ropePts[i].z, 7, 5);
    ctx.buoyString.add(f);
  }
  ctx.buoyString.position.set(11, WATER_Y + 0.1, 2);
  scene.add(ctx.buoyString);

  // ---------- 锈蚀手摇绞盘 + 小吊杆 ----------
  const winch = new THREE.Group();
  const drum = cyl(0.4, 0.4, 0.9, toonMat(0x8a5a40), 0, 0.55, 0, 12); drum.rotation.z = Math.PI / 2;
  winch.add(drum);
  winch.add(box(1.2, 0.14, 0.7, toonMat(0x6a4a34), 0, 0.07, 0));
  for (const dx of [-0.55, 0.55]) winch.add(box(0.12, 0.55, 0.6, toonMat(0x6a4a34), dx, 0.3, 0));
  const handle = cyl(0.04, 0.04, 0.7, toonMat(0x3a3e42), 0.75, 0.85, 0, 6); handle.rotation.z = 1.2;
  winch.add(handle);
  winch.traverse(o => { o.castShadow = true; });
  winch.position.set(-3.2, 0, 33);
  g.add(winch);
  // 吊杆
  const davit = new THREE.Group();
  davit.add(cyl(0.08, 0.1, 3.4, toonMat(0x7a8288), 0, 1.7, 0, 8));
  const jib = cyl(0.05, 0.05, 2.6, toonMat(0x7a8288), 1.1, 3.2, 0, 6); jib.rotation.z = -0.9;
  davit.add(jib);
  davit.add(cyl(0.02, 0.02, 1.6, toonMat(0x3a3e42), 2.0, 2.5, 0, 4));
  davit.traverse(o => { o.castShadow = true; });
  davit.position.set(-2.5, 0, 36);
  g.add(davit);

  // ---------- 自动贩卖机（锈蚀遮雨檐、灯箱微亮） ----------
  const vend = new THREE.Group();
  const body = box(1.9, 3.0, 1.1, toonMat(0xdde2e4), 0, 1.5, 0);
  body.castShadow = true;
  vend.add(body);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.8), new THREE.MeshBasicMaterial({ map: vendingTexture() }));
  front.position.set(0, 1.5, 0.56);
  vend.add(front);
  const signGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85 }));
  signGlow.position.set(0, 2.82, 0.57);
  vend.add(signGlow);
  const awningTex = makeCanvas(64, 32, (gg, w, h) => {
    gg.fillStyle = '#8a7a6a'; gg.fillRect(0, 0, w, h);
    const r2 = mulberry32(4);
    for (let i = 0; i < 160; i++) { gg.fillStyle = `rgba(120,70,40,${0.2 + r2() * 0.4})`; gg.fillRect(r2() * w, r2() * h, 2, 2); }
  });
  const awning = box(2.1, 0.08, 0.9, toonMat(0xffffff, { map: awningTex }), 0, 3.15, 0.35);
  awning.rotation.x = 0.25;
  awning.castShadow = true;
  vend.add(awning);
  vend.position.set(-26, 0, -27);
  vend.rotation.y = 0.15;
  g.add(vend);
  ctx.vendingGlow = signGlow;

  // ---------- 告示牌 ----------
  const sign1 = new THREE.Group();
  sign1.add(box(0.12, 2.2, 0.12, toonMat(0x6a5a44), -0.8, 1.1, 0));
  sign1.add(box(0.12, 2.2, 0.12, toonMat(0x6a5a44), 0.8, 1.1, 0));
  const board1 = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.0), new THREE.MeshBasicMaterial({ map: textTexture(['太阳雨渔港'], { w: 256, h: 96, bg: '#7a9a8a', fg: '#f2f0e4', font: 'bold 40px "Microsoft YaHei"' }) }));
  board1.position.set(0, 1.9, 0.08);
  sign1.add(board1);
  sign1.position.set(-12, 0, -47);
  sign1.rotation.y = 0.4;
  g.add(sign1);
  const sign2 = new THREE.Group();
  sign2.add(cyl(0.07, 0.09, 1.8, toonMat(0x8a8f92), 0, 0.9, 0, 8));
  const board2 = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), new THREE.MeshBasicMaterial({ map: textTexture(['注意落水'], { w: 192, h: 96, bg: '#e8c83c', fg: '#3a3428', font: 'bold 40px "Microsoft YaHei"', border: '#3a3428' }) }));
  board2.position.set(0, 1.7, 0.09);
  sign2.add(board2);
  sign2.position.set(3.5, 0, -13.5);
  sign2.rotation.y = Math.PI / 2 + 0.2;
  g.add(sign2);

  // ---------- 风向袋 + 小旗 ----------
  ctx.windsock = new THREE.Group();
  const wsPole = cyl(0.07, 0.1, 5.2, poleMat, 0, 2.6, 0, 8);
  ctx.windsock.add(wsPole);
  const arm = new THREE.Group();
  arm.position.set(0, 5.1, 0);
  const segs = [];
  const sockCols = [0xe86a4a, 0xf2ede2, 0xe86a4a, 0xf2ede2];
  let x = 0.2;
  for (let i = 0; i < 4; i++) {
    const r0 = 0.34 - i * 0.07;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.05, r0, 0.55, 10, 1, true), toonMat(sockCols[i], { side: THREE.DoubleSide }));
    seg.rotation.z = Math.PI / 2;
    seg.position.set(x + 0.28, 0, 0);
    arm.add(seg); segs.push(seg);
    x += 0.55;
  }
  ctx.windsock.add(arm);
  ctx.windsock.userData.arm = arm;
  ctx.windsock.position.set(9, 0, -47);
  g.add(ctx.windsock);

  // ---------- 补充堆场小物：卷缆绳、额外鱼箱垛、水桶 ----------
  const coil = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55 - i * 0.12, 0.09, 6, 16), toonMat(0xc96a3a));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.09 + i * 0.17;
    ring.castShadow = true;
    coil.add(ring);
  }
  coil.position.set(-18, 0, -22);
  g.add(coil);
  for (let i = 0; i < 4; i++) {
    const c = box(1.6, 0.6, 1.05, i % 2 ? crateW : crateB, -24 + (i % 2) * 1.75, 0.3 + Math.floor(i / 2) * 0.62, -8 - Math.floor(i / 2) * 1.2);
    c.rotation.y = i * 0.35;
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  }
  for (let i = 0; i < 2; i++) {
    const barrel = cyl(0.34, 0.3, 0.85, toonMat(0x4a7a9a), -29.5, 0.42, -21 + i * 0.9, 12);
    barrel.castShadow = true;
    g.add(barrel);
  }

  // ---------- 手推车（人刚离开的痕迹） ----------
  const cart = new THREE.Group();
  const cartMat = toonMat(0x9aa0a4);
  const bed = box(1.6, 0.08, 0.9, cartMat, 0, 0.55, 0);
  bed.castShadow = true;
  cart.add(bed);
  for (const dx of [-0.7, 0.7]) cart.add(box(0.08, 0.5, 0.9, cartMat, dx, 0.3, 0));
  const handleBar = cyl(0.04, 0.04, 1.2, cartMat, -0.95, 0.75, 0, 6); handleBar.rotation.z = 0.6;
  cart.add(handleBar);
  const wheelGeo = new THREE.TorusGeometry(0.26, 0.07, 6, 14);
  for (const dz of [-0.42, 0.42]) {
    const wh = new THREE.Mesh(wheelGeo, toonMat(0x3a3e42));
    wh.position.set(0.55, 0.26, dz);
    wh.castShadow = true;
    cart.add(wh);
  }
  cart.add(box(1.2, 0.5, 0.7, crateB, -0.1, 0.85, 0)); // 车上一箱鱼
  cart.position.set(-20, 0, 2);
  cart.rotation.y = -0.5;
  g.add(cart);

  // ---------- 第二张晒网 + 箱垛 ----------
  const netRack2 = ctx.netRack.clone(true);
  netRack2.position.set(-17, 0, 14);
  netRack2.rotation.y = 0.4;
  g.add(netRack2);
  ctx.netRack2 = netRack2;
  for (let i = 0; i < 3; i++) {
    const c = box(1.6, 0.6, 1.05, i === 1 ? crateB : crateW, -13 + (i % 2) * 1.7, 0.3 + Math.floor(i / 2) * 0.62, -26 + i * 0.5);
    c.rotation.y = -0.2 + i * 0.3;
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  }

  // ---------- 岸边旧轮胎堆 + 木托盘 ----------
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.22, 7, 16), toonMat(0x2c2c2a));
    t.position.set(-4.5, 0.22 + i * 0.42, 18.5);
    t.rotation.x = Math.PI / 2;
    t.castShadow = true;
    g.add(t);
  }
  const pallet = new THREE.Group();
  const plankMat = toonMat(0xa98a5e);
  for (let i = 0; i < 5; i++) {
    const p = box(2.2, 0.07, 0.24, plankMat, 0, 0.05, -0.5 + i * 0.25);
    p.castShadow = p.receiveShadow = true;
    pallet.add(p);
  }
  for (const dx of [-0.9, 0, 0.9]) pallet.add(box(0.2, 0.12, 1.3, toonMat(0x8a6f4a), dx, -0.02, 0));
  pallet.position.set(-13, 0, -20);
  pallet.rotation.y = 0.3;
  g.add(pallet);

  // ---------- 靠墙的长柄网兜 + 水桶 ----------
  const scoop = new THREE.Group();
  scoop.add(cyl(0.05, 0.05, 2.4, toonMat(0x9a6f4a), 0, 1.2, 0, 6));
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 6, 14), toonMat(0x9a6f4a));
  hoop.position.set(0, 2.4, 0);
  scoop.add(hoop);
  const netBag = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 8, 1, true), new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide }));
  netBag.rotation.x = Math.PI;
  netBag.position.set(0, 2.05, 0);
  scoop.add(netBag);
  scoop.position.set(-27.5, 0, -6);
  scoop.rotation.z = 0.18; scoop.rotation.y = 0.5;
  g.add(scoop);
  for (let i = 0; i < 2; i++) {
    const bucket = cyl(0.28, 0.22, 0.5, toonMat(i ? 0x4a7a9a : 0x8a9296), -28.5 + i * 0.7, 0.25, -4.5 + i * 0.4, 10);
    bucket.castShadow = true;
    g.add(bucket);
  }

  // ---------- 两只银灰色乐器硬箱 ----------
  const caseMat = toonMat(0xb9bec2);
  ctx.instrumentCases = [];
  for (const dz of [-0.85, 0.85]) {
    const c = new THREE.Group();
    const body = box(2.0, 0.55, 0.75, caseMat, 0, 0.28, 0);
    body.castShadow = body.receiveShadow = true;
    c.add(body);
    const lid = box(2.0, 0.1, 0.75, toonMat(0xa9aeb2), 0, 0.6, 0);
    c.add(lid);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 12, Math.PI), toonMat(0x6a7076));
    handle.position.set(0, 0.58, 0.38);
    c.add(handle);
    for (const dx of [-0.7, 0.7]) c.add(box(0.1, 0.12, 0.2, toonMat(0x8a9094), dx, 0.42, 0.38));
    c.position.set(-5.5, 0, -4.6 + dz * 1.7);
    c.rotation.y = 0.12 + dz * 0.3;
    g.add(c);
    ctx.instrumentCases.push(c);
  }

  // ---------- 透明雨伞（斜靠台阶边，伞面雨珠、偶尔滴水） ----------
  ctx.umbrella = new THREE.Group();
  const canopyMat = new THREE.MeshPhongMaterial({
    color: 0xcfe8ee, transparent: true, opacity: 0.38, shininess: 140, specular: 0xffffff, side: THREE.DoubleSide, depthWrite: false,
  });
  const canopyGeo = new THREE.SphereGeometry(1.05, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.6);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.scale.set(1, 0.55, 1);
  ctx.umbrella.add(canopy);
  // 伞骨
  const ribMat = toonMat(0x8a9498);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = cyl(0.015, 0.015, 1.02, ribMat, Math.cos(a) * 0.5, 0.12, Math.sin(a) * 0.5, 4);
    rib.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    ctx.umbrella.add(rib);
  }
  const shaft = cyl(0.03, 0.03, 1.7, toonMat(0x6a7478), 0, -0.35, 0, 6);
  ctx.umbrella.add(shaft);
  // 伞面雨珠纹理
  const dropTex = makeCanvas(128, 64, (gg, w, h) => {
    gg.clearRect(0, 0, w, h);
    const r2 = mulberry32(21);
    for (let i = 0; i < 90; i++) {
      const x = r2() * w, y = r2() * h, r = 1 + r2() * 2.2;
      const grd = gg.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,252,230,0.95)');
      grd.addColorStop(1, 'rgba(255,252,230,0)');
      gg.fillStyle = grd; gg.beginPath(); gg.arc(x, y, r, 0, 7); gg.fill();
    }
  });
  const dropLayer = new THREE.Mesh(canopyGeo.clone(), new THREE.MeshBasicMaterial({ map: dropTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  dropLayer.scale.set(1.001, 0.552, 1.001);
  ctx.umbrella.add(dropLayer);
  ctx.umbrella.position.set(1.6, 1.05, -4.2);
  ctx.umbrella.rotation.z = 0.5;
  ctx.umbrella.rotation.y = 0.6;
  g.add(ctx.umbrella);

  // ---------- 倒扣的小木舢板 ----------
  const sampan = new THREE.Group();
  const woodMat = toonMat(0xa97c50);
  const hullGeo = new THREE.CapsuleGeometry(0.72, 2.6, 4, 10);
  const sampanHull = new THREE.Mesh(hullGeo, woodMat);
  sampanHull.rotation.x = Math.PI / 2; // 船轴沿 z，圆底朝上（倒扣）
  sampanHull.scale.set(0.82, 0.78, 1);
  sampanHull.castShadow = true;
  sampan.add(sampanHull);
  addOutline(sampanHull, 0.05);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.07, 6, 22), toonMat(0x8a6238));
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.25, 1, 0.62);
  rim.position.y = 0.1;
  sampan.add(rim);
  for (let i = 0; i < 3; i++) {
    const plank = box(1.5, 0.06, 0.28, toonMat(0x8a6238), 0, 0.62, -0.7 + i * 0.7);
    sampan.add(plank);
  }
  sampan.position.set(0.8, 0.42, 31);
  sampan.rotation.y = 0.7;
  g.add(sampan);
  ctx.sampan = sampan;

  // ---------- 海鸥 ----------
  ctx.gulls = [];
  const gullBodyMat = toonMat(0xf6f7f4), gullWingMat = toonMat(0xe8eae6, { side: THREE.DoubleSide }), beakMat = toonMat(0xe8a03a);
  const landSpots = [
    { p: new THREE.Vector3(-0.9, 1.1, -22), type: 'bollard' },
    { p: new THREE.Vector3(-0.9, 1.1, 10), type: 'bollard' },
    { p: new THREE.Vector3(6, 2.1, -22), type: 'boat' },
    { p: new THREE.Vector3(14, WATER_Y + 0.15, -8), type: 'water' },
    { p: new THREE.Vector3(6, 2.1, 10), type: 'boat' },
    { p: new THREE.Vector3(-0.9, 1.1, -38), type: 'bollard' },
  ];
  for (let i = 0; i < 6; i++) {
    const gull = new THREE.Group();
    const body = sph(0.22, gullBodyMat, 0, 0, 0, 8, 6); body.scale.set(1.5, 1, 0.9);
    const head = sph(0.13, gullBodyMat, 0.3, 0.14, 0, 8, 6);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), beakMat);
    beak.rotation.z = -Math.PI / 2; beak.position.set(0.46, 0.12, 0);
    const tail = box(0.22, 0.04, 0.1, gullWingMat, -0.36, 0.02, 0);
    const wingGeo = new THREE.PlaneGeometry(0.55, 0.3);
    wingGeo.translate(0.27, 0, 0);
    const wl = new THREE.Mesh(wingGeo, gullWingMat); wl.position.set(0, 0.05, 0.1);
    const wr = new THREE.Mesh(wingGeo, gullWingMat); wr.position.set(0, 0.05, -0.1); wr.rotation.y = Math.PI;
    gull.add(body, head, beak, tail, wl, wr);
    gull.userData = {
      seed: i * 17.3, wl, wr,
      r: 14 + (i % 3) * 9, h: 7 + (i % 4) * 2.5, w: (0.25 + (i % 3) * 0.07) * (i % 2 ? 1 : -1),
      spot: landSpots[i % landSpots.length], period: 24 + (i % 3) * 7,
    };
    scene.add(gull);
    ctx.gulls.push(gull);
  }

  // ---------- 港猫 ----------
  const cat = new THREE.Group();
  const catMat = toonMat(0x5a6068), darkMat = toonMat(0x3f444a);
  const catBody = sph(0.34, catMat, 0, 0.3, 0, 10, 8); catBody.scale.set(1.6, 0.9, 0.9);
  const catHeadG = new THREE.Group();
  const catHead = sph(0.22, catMat, 0, 0.05, 0.42, 10, 8);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 4), darkMat); earL.position.set(-0.11, 0.18, 0.42);
  const earR = earL.clone(); earR.position.x = 0.11;
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a22 });
  const eyeL = sph(0.03, eyeMat, -0.09, 0.08, 0.6, 5, 4); const eyeR = eyeL.clone(); eyeR.position.x = 0.09;
  catHeadG.add(catHead, earL, earR, eyeL, eyeR);
  catHeadG.position.set(0, 0.42, 0.45);
  const tail = cyl(0.05, 0.03, 0.7, catMat, 0, 0.4, -0.55, 6); tail.rotation.x = 1.2;
  cat.add(catBody, catHeadG, tail);
  cat.userData = { head: catHeadG, home: new THREE.Vector3(3.0, 0.28, 34.2), patrol: [[-16, -30], [-16, 22], [-5, 22], [-5, -30]] };
  scene.add(cat);
  ctx.cat = cat;

  // ---------- 滴水（伞沿/灯罩/船舷） ----------
  ctx.drips = [];
  const dripGeo = new THREE.SphereGeometry(0.05, 6, 5);
  const dripMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.9 });
  const emitters = [
    { p: new THREE.Vector3(2.3, 1.35, -4.6), rate: 0.7, ph: 0.1 },   // 伞沿
    { p: new THREE.Vector3(1.05, 5.9, -44), rate: 0.5, ph: 0.5 },     // 灯罩
    { p: new THREE.Vector3(6, 1.5, -22), rate: 0.6, ph: 0.8 },         // 船舷
    { p: new THREE.Vector3(-0.9, 0.9, 10), rate: 0.55, ph: 0.3 },      // 系船柱旁
  ];
  for (const e of emitters) {
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(dripGeo, dripMat);
      d.visible = false;
      scene.add(d);
      ctx.drips.push({ mesh: d, e, off: i / 2 });
    }
  }

  // ---------- 动画 ----------
  ctx.updaters.push((t, camPos) => {
    const gust = gustStrength(t);
    const wind = windDir(t);
    // 灯柱小旗
    for (const lp of ctx.lampPosts) {
      lp.userData.flag.rotation.y = Math.sin(t * 2 + lp.position.z) * (0.2 + gust * 0.7);
      lp.userData.flag.scale.x = 1;
    }
    // 风向袋
    if (ctx.windsock) {
      const arm = ctx.windsock.userData.arm;
      arm.rotation.y = -wind + Math.PI; // 指向风去的方向
      arm.rotation.z = -0.12 - gust * 0.55; // 风大时扬起
      arm.position.y = 5.1;
    }
    // 渔网摆动
    if (ctx.netRack) {
      ctx.netRack.userData.net.rotation.x = Math.sin(t * 1.6) * (0.04 + gust * 0.3);
      ctx.netRack.rotation.z = Math.sin(t * 0.9) * (0.01 + gust * 0.05);
    }
    if (ctx.netRack2) {
      ctx.netRack2.children.forEach(ch => { if (ch.geometry && ch.geometry.type === 'PlaneGeometry') ch.rotation.x = Math.sin(t * 1.3 + 2) * (0.04 + gust * 0.3); });
      ctx.netRack2.rotation.z = Math.cos(t * 0.8) * (0.01 + gust * 0.05);
    }
    // 浮球绳串
    if (ctx.buoyString) {
      ctx.buoyString.rotation.z = Math.sin(t * 1.2) * 0.06 + gust * 0.12;
      ctx.buoyString.rotation.x = Math.cos(t * 0.9) * 0.05;
    }
    // 贩卖机灯箱微亮闪烁
    if (ctx.vendingGlow) ctx.vendingGlow.material.opacity = 0.75 + 0.12 * Math.sin(t * 7.3) * Math.sin(t * 1.7);
    // 雨伞微微颤动
    if (ctx.umbrella) ctx.umbrella.rotation.z = 0.5 + Math.sin(t * 3.1) * (0.008 + gust * 0.02);
    // 滴水
    for (const d of ctx.drips) {
      const u = ((t * d.e.rate + d.e.ph + d.off) % 1);
      if (u < 0.35) {
        d.mesh.visible = true;
        d.mesh.position.set(d.e.p.x + Math.sin(d.off * 9) * 0.15, d.e.p.y - (u / 0.35) * 1.3, d.e.p.z + Math.cos(d.off * 7) * 0.1);
        d.mesh.scale.setScalar(1 - u * 1.6);
      } else d.mesh.visible = false;
    }
    // 海鸥
    for (const gull of ctx.gulls) {
      const u = gull.userData;
      const cyc = ((t / u.period) + u.seed * 0.13) % 1;
      const landed = cyc > 0.62;
      const nearCam = camPos.distanceTo(gull.position) < 9;
      const flying = !landed || nearCam;
      if (flying) {
        const a = t * u.w + u.seed;
        const R = u.r * (1 + 0.15 * Math.sin(t * 0.3 + u.seed));
        gull.position.set(Math.cos(a) * R, u.h + Math.sin(t * 0.8 + u.seed) * 1.2, Math.sin(a) * R * 0.8 + 5);
        gull.rotation.y = -a - Math.PI / 2;
        const flap = Math.sin(t * (7 + u.seed % 3)) * 0.75;
        u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
        gull.position.y += Math.sin(t * 2 + u.seed) * 0.2;
      } else {
        gull.position.copy(u.spot.p);
        gull.rotation.y = u.seed * 3;
        u.wl.rotation.z = 1.35; u.wr.rotation.z = -1.35; // 收翅
        gull.position.y += Math.sin(t * 2.2 + u.seed) * 0.02;
      }
    }
    // 港猫
    const cat = ctx.cat;
    const rain = rainIntensity(t);
    const hide = smoothstep(clamp((rain - 0.42) / (0.55 - 0.42), 0, 1)); // 雨大跑回舢板下
    const loop = cat.userData.patrol;
    const per = 26;
    const cu = ((t / per) + 0.0) % 1;
    const seg = Math.floor(cu * loop.length), ft = cu * loop.length - seg;
    const a = loop[seg % loop.length], b = loop[(seg + 1) % loop.length];
    const patrolPos = new THREE.Vector3(lerp(a[0], b[0], smoothstep(ft)), 0.28, lerp(a[1], b[1], smoothstep(ft)));
    const pos = patrolPos.lerp(cat.userData.home, hide);
    cat.position.copy(pos);
    const moving = hide < 0.5;
    cat.rotation.y = moving ? Math.atan2(b[0] - a[0], b[1] - a[1]) : Math.atan2(camPos.x - pos.x, camPos.z - pos.z) + Math.PI;
    cat.userData.head.rotation.y = hide > 0.5 || camPos.distanceTo(pos) < 12 ? Math.atan2(camPos.x - pos.x, camPos.z - pos.z) - cat.rotation.y : 0;
    // 走路摆尾
    cat.children[2].rotation.x = 1.2 + (moving ? Math.sin(t * 6) * 0.25 : Math.sin(t * 1.5) * 0.06);
  });

  return g;
}
