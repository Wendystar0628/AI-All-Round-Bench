// 渔协仓库（半拉卷帘门 + 可见室内）与候船室（落地玻璃 + 可见室内）
import * as THREE from 'three';
import { makeCanvas, mulberry32, toonMat, textTexture, box, cyl, sph, addOutline } from './util.js';
import { makeGodRay, makeCaustics, SUN_DIR } from './sky.js';

function boardTexture() { // 黑板：拍卖价格
  return makeCanvas(256, 192, (g, w, h) => {
    g.fillStyle = '#2f3a36'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8a6f4d'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#e8f0e8'; g.font = 'bold 22px "Microsoft YaHei"'; g.textAlign = 'left';
    g.fillText('本日拍卖', 18, 34);
    g.font = '18px "Microsoft YaHei"';
    g.fillText('真鯛  ¥1,280/箱', 18, 68);
    g.fillText('鯖鱼  ¥640/箱', 18, 96);
    g.fillText('墨鱼  ¥980/箱', 18, 124);
    g.fillText('海胆  ¥2,400/笼', 18, 152);
    g.fillStyle = 'rgba(232,240,232,0.15)'; g.fillRect(0, 0, w, h);
  });
}
function timetableTexture() {
  return makeCanvas(128, 192, (g, w, h) => {
    g.fillStyle = '#e6e0cc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4a4640'; g.font = 'bold 20px "Microsoft YaHei"'; g.textAlign = 'center';
    g.fillText('航班时刻', w / 2, 26);
    g.font = '15px "Microsoft YaHei"';
    ['07:20  线 ferry', '09:05  express', '11:40  线 ferry', '14:15  express', '16:50  线 ferry', '18:30  末班'].forEach((s, i) => g.fillText(s, w / 2, 56 + i * 22));
    g.fillStyle = 'rgba(220,210,180,0.35)'; g.fillRect(0, 0, w, h);
  });
}
function crateTexture(color = '#eef0ee') {
  return makeCanvas(128, 128, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,100,98,0.55)'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    g.strokeStyle = 'rgba(90,100,98,0.35)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(6, h / 2); g.lineTo(w - 6, h / 2); g.stroke();
    g.fillStyle = 'rgba(70,80,78,0.5)'; g.font = 'bold 22px "Microsoft YaHei"'; g.textAlign = 'center';
    g.fillText('渔協', w / 2, h - 22);
  });
}

export function buildBuildings(scene, ctx) {
  const g = new THREE.Group(); scene.add(g);
  const rng = mulberry32(55);
  const wallMat = toonMat(0xe3e0d6);
  const wallMat2 = toonMat(0xdcd8ce);

  // ================= 渔协仓库 =================
  const W = new THREE.Group();
  W.position.set(-38, 0, -18);
  const wW = 15, wD = 24, wH = 7.2; // x深, z宽, 高
  // 地板（湿水渍反光）
  const floorMat = new THREE.MeshPhongMaterial({ color: 0xb9bdb9, shininess: 140, specular: 0xd8e8e8 });
  const floor = box(wW, 0.2, wD, floorMat, 0, 0.1, 0); floor.receiveShadow = true; W.add(floor);
  // 墙
  const back = box(0.4, wH, wD, wallMat, -wW / 2, wH / 2, 0); back.castShadow = back.receiveShadow = true; W.add(back);
  const sideN = box(wW, wH, 0.4, wallMat, 0, wH / 2, -wD / 2); sideN.receiveShadow = true; W.add(sideN);
  const sideS = box(wW, wH, 0.4, wallMat, 0, wH / 2, wD / 2); sideS.receiveShadow = true; W.add(sideS);
  // 东墙（带半开卷帘门洞 + 高窗）
  const wallE_top = box(0.4, wH - 5.2, wD, wallMat, wW / 2, (wH + 5.2) / 2, 0); W.add(wallE_top);
  const wallE_l = box(0.4, 5.2, (wD - 10) / 2, wallMat, wW / 2, 2.6, -5 - (wD - 10) / 4); W.add(wallE_l);
  const wallE_r = box(0.4, 5.2, (wD - 10) / 2, wallMat, wW / 2, 2.6, 5 + (wD - 10) / 4); W.add(wallE_r);
  // 卷帘门（半拉起）
  const shutterTex = makeCanvas(128, 128, (gg, w, h) => {
    gg.fillStyle = '#b9c2c4'; gg.fillRect(0, 0, w, h);
    gg.strokeStyle = 'rgba(70,80,84,0.5)'; gg.lineWidth = 3;
    for (let y = 6; y < h; y += 10) { gg.beginPath(); gg.moveTo(0, y); gg.lineTo(w, y); gg.stroke(); }
    gg.fillStyle = 'rgba(60,70,74,0.25)'; gg.fillRect(0, h - 18, w, 18);
  });
  shutterTex.wrapS = shutterTex.wrapT = THREE.RepeatWrapping; shutterTex.repeat.set(4, 1);
  const shutter = box(0.25, 2.6, 10, toonMat(0xffffff, { map: shutterTex }), wW / 2 + 0.15, wH - 1.3 - 1.3 + 2.6 / 2 + 0, 0);
  shutter.position.y = wH - 2.6; // 半拉起
  shutter.castShadow = true;
  W.add(shutter);
  // 高窗（东墙门洞上方已占用，改南墙高窗）
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
  const hiWin = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), winMat);
  hiWin.position.set(-wW / 4, wH - 1.6, wD / 2 + 0.21); hiWin.rotation.y = Math.PI;
  W.add(hiWin);
  const hiWinFrame = box(wW / 2 + 0.5, 0.25, 0.5, wallMat2, -wW / 4, wH - 0.6, wD / 2 + 0.1); W.add(hiWinFrame);
  // 屋顶
  const roof = box(wW + 0.8, 0.4, wD + 0.8, toonMat(0xb9beba), 0, wH + 0.2, 0); roof.castShadow = roof.receiveShadow = true; W.add(roof);
  addOutline(roof, 0.08); addOutline(back, 0.06);

  // ---- 仓库室内陈设 ----
  const crateTexW = crateTexture('#eef0ee'), crateTexB = crateTexture('#7fb2d9');
  const crateMatW = toonMat(0xffffff, { map: crateTexW }), crateMatB = toonMat(0xffffff, { map: crateTexB });
  // 成垛鱼箱
  for (let sx = 0; sx < 2; sx++) for (let sy = 0; sy < 3; sy++) for (let sz = 0; sz < 4; sz++) {
    const c = box(1.7, 1.1, 1.2, (sx + sz) % 3 ? crateMatW : crateMatB, -wW / 2 + 2.2 + sx * 1.9, 0.75 + sy * 1.12, -wD / 2 + 3 + sz * 1.35);
    c.castShadow = c.receiveShadow = true;
    W.add(c);
  }
  // 冰柜
  const freezer = box(3.4, 2.0, 1.4, toonMat(0xdfe6e8), -wW / 2 + 2.0, 1.2, wD / 2 - 2.2);
  freezer.castShadow = true; W.add(freezer);
  const freezerTop = box(3.0, 0.15, 1.0, toonMat(0xffffff), -wW / 2 + 2.0, 2.25, wD / 2 - 2.2); W.add(freezerTop);
  // 磅秤
  const scale = new THREE.Group();
  scale.add(box(1.4, 0.18, 1.4, toonMat(0x8a9296), 0, 0.09, 0));
  scale.add(cyl(0.05, 0.05, 1.1, toonMat(0x5a6064), 0.5, 0.65, 0.5));
  scale.add(box(0.9, 0.5, 0.06, toonMat(0x3a4044), 0.5, 1.35, 0.5));
  scale.position.set(-wW / 2 + 6.5, 0.2, wD / 2 - 2.4);
  W.add(scale);
  // 墙上挂雨靴
  const bootMat = toonMat(0x4a7a52);
  for (let i = 0; i < 4; i++) {
    const boot = new THREE.Group();
    boot.add(box(0.34, 0.7, 0.22, bootMat));
    boot.add(box(0.34, 0.24, 0.5, bootMat, 0, -0.28, 0.12));
    boot.position.set(-wW / 2 + 0.35, 2.2 + (i % 2) * 0.9, -3 + i * 1.4);
    boot.rotation.y = Math.PI / 2;
    W.add(boot);
  }
  // 黑板
  const board = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.0), new THREE.MeshBasicMaterial({ map: boardTexture() }));
  board.position.set(-wW / 2 + 0.25, 4.2, 6); board.rotation.y = Math.PI / 2;
  W.add(board);
  const boardFrame = box(0.15, 3.3, 4.7, toonMat(0x8a6f4d), -wW / 2 + 0.18, 4.2, 6);
  W.add(boardFrame);
  // 散落冰块
  const iceMat = new THREE.MeshPhongMaterial({ color: 0xdff4f8, transparent: true, opacity: 0.75, shininess: 120 });
  for (let i = 0; i < 12; i++) {
    const ice = box(0.3 + rng() * 0.3, 0.12, 0.3 + rng() * 0.3, iceMat, -wW / 2 + 3 + rng() * 8, 0.26, -4 + rng() * 8);
    ice.rotation.y = rng() * 3;
    W.add(ice);
  }
  // 室内暖光 + 吊灯
  const wLight = new THREE.PointLight(0xffe2b0, 18, 26, 1.8);
  wLight.position.set(0, wH - 1.2, 0);
  W.add(wLight);
  const cord = cyl(0.02, 0.02, 1.6, toonMat(0x3a3e42), 2, wH - 0.8, 0);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.5, 12, 1, true), toonMat(0x3f6a5a, { side: THREE.DoubleSide }));
  shade.position.set(2, wH - 1.75, 0);
  const bulbW = sph(0.12, new THREE.MeshBasicMaterial({ color: 0xffe9b8 }), 2, wH - 1.95, 0);
  W.add(cord, shade, bulbW);
  // 墙上告示
  const notice = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.3), new THREE.MeshBasicMaterial({ map: textTexture(['注意事项', '禁止烟火 · 小心地滑'], { w: 256, h: 160, bg: '#f0ead6', fg: '#4a4640', font: 'bold 26px "Microsoft YaHei"', faded: 0.3 }) }));
  notice.position.set(-wW / 2 + 0.25, 3.4, -5);
  notice.rotation.y = Math.PI / 2;
  W.add(notice);
  // 高窗金色光柱
  const ray = makeGodRay(2.2, wH + 2, 0xffe9b0, 0.3);
  ray.position.set(-wW / 4, wH / 2 - 0.5, wD / 2 - 1.5);
  ray.rotation.x = -0.5; ray.rotation.z = 0.3;
  W.add(ray);
  ctx.warehouseRay = ray;
  // 天花板水面粼光
  const ca = makeCaustics(wD - 2, wW - 2, 0xbfeef0, 0.4);
  ca.rotation.x = Math.PI / 2; ca.position.set(0, wH - 0.15, 0);
  W.add(ca);
  ctx.warehouseCaustics = ca;
  g.add(W);
  ctx.warehouse = W;

  // ================= 候船室 =================
  const R = new THREE.Group();
  R.position.set(-38, 0, 17);
  const rW = 13, rD = 20, rH = 5.2;
  const floor2 = box(rW, 0.2, rD, floorMat, 0, 0.1, 0); floor2.receiveShadow = true; R.add(floor2);
  const back2 = box(0.4, rH, rD, wallMat2, -rW / 2, rH / 2, 0); R.add(back2);
  const sideN2 = box(rW, rH, 0.4, wallMat2, 0, rH / 2, -rD / 2); R.add(sideN2);
  const sideS2 = box(rW, rH, 0.4, wallMat2, 0, rH / 2, rD / 2); R.add(sideS2);
  // 东侧落地玻璃（透明）
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0xcfeef2, transparent: true, opacity: 0.16, shininess: 140, specular: 0xffffff, depthWrite: false,
  });
  const glass = box(0.15, rH - 0.3, rD - 0.6, glassMat, rW / 2, rH / 2, 0);
  glass.renderOrder = 10;
  R.add(glass);
  // 玻璃框
  const frameMat = toonMat(0x6a7076);
  for (let i = -3; i <= 3; i++) {
    const bar = box(0.12, rH - 0.3, 0.12, frameMat, rW / 2 + 0.1, rH / 2, i * (rD - 0.6) / 6.4);
    R.add(bar);
  }
  const railTop = box(0.12, 0.12, rD, frameMat, rW / 2 + 0.1, rH - 0.2, 0); R.add(railTop);
  const railBot = box(0.12, 0.3, rD, frameMat, rW / 2 + 0.1, 0.15, 0); R.add(railBot);
  // 屋顶
  const roof2 = box(rW + 0.8, 0.35, rD + 0.8, toonMat(0xaeb4b6), 0, rH + 0.18, 0); roof2.castShadow = roof2.receiveShadow = true; R.add(roof2);
  addOutline(roof2, 0.08);
  // ---- 室内 ----
  // 木长椅
  const benchMat = toonMat(0x9a6f4a);
  const bench = new THREE.Group();
  bench.add(box(4.6, 0.18, 1.0, benchMat, 0, 0.55, 0));
  bench.add(box(4.6, 0.9, 0.16, benchMat, 0, 1.0, -0.45));
  for (const dx of [-2.1, 2.1]) bench.add(box(0.16, 0.55, 0.9, benchMat, dx, 0.27, 0));
  bench.position.set(-rW / 2 + 3.4, 0.2, -rD / 2 + 2.2);
  bench.rotation.y = Math.PI / 2;
  bench.traverse(o => { o.castShadow = true; });
  R.add(bench);
  // 航班时刻表
  const tt = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), new THREE.MeshBasicMaterial({ map: timetableTexture() }));
  tt.position.set(-rW / 2 + 0.25, 3.0, 3.5); tt.rotation.y = Math.PI / 2;
  R.add(tt);
  // 老式收音机
  const radio = new THREE.Group();
  radio.add(box(1.6, 1.0, 0.9, toonMat(0x7a5a3e), 0, 0.5, 0));
  radio.add(cyl(0.28, 0.28, 0.06, toonMat(0xd8c9a0), 0.4, 0.72, 0.46, 12).rotateX(Math.PI / 2));
  radio.add(cyl(0.12, 0.12, 0.06, toonMat(0x3a3430), -0.35, 0.72, 0.46, 10).rotateX(Math.PI / 2));
  radio.add(box(1.2, 0.5, 0.05, toonMat(0xc9b892), 0, 0.62, 0.46));
  radio.position.set(-rW / 2 + 3.2, 0.2, 6.5);
  radio.traverse(o => { o.castShadow = true; });
  R.add(radio);
  // 热水壶
  const kettle = new THREE.Group();
  kettle.add(cyl(0.28, 0.34, 0.5, toonMat(0xc8452e), 0, 0.25, 0, 12));
  kettle.add(sph(0.2, toonMat(0xc8452e), 0, 0.55, 0, 10, 8));
  kettle.position.set(-rW / 2 + 1.6, 0.2, rD / 2 - 2.0);
  R.add(kettle);
  // 绿萝盆栽
  const plant = new THREE.Group();
  plant.add(cyl(0.4, 0.3, 0.5, toonMat(0xb06a4a), 0, 0.25, 0, 10));
  const leafMat = toonMat(0x4f9a4e);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9 + rng() * 0.7, 5), leafMat);
    const a = (i / 7) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.22, 0.85, Math.sin(a) * 0.22);
    leaf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    plant.add(leaf);
  }
  plant.position.set(-rW / 2 + 1.8, 0.2, rD / 2 - 4.4);
  R.add(plant);
  // 略歪的挂钟
  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 20), toonMat(0x8a6f4d));
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), new THREE.MeshBasicMaterial({ color: 0xf2eee2 }));
  clockFace.position.z = 0.02;
  const hand = box(0.05, 0.3, 0.02, toonMat(0x333333), 0, 0.1, 0.045);
  const clock = new THREE.Group();
  clock.add(clockRim, clockFace, hand);
  clock.position.set(-rW / 2 + 0.25, 3.6, -2.0);
  clock.rotation.y = Math.PI / 2; clock.rotation.z = 0.12; // 略微歪斜
  R.add(clock);
  // 室内灯
  const rLight = new THREE.PointLight(0xfff0d0, 12, 20, 1.8);
  rLight.position.set(0, rH - 0.8, 0);
  R.add(rLight);
  g.add(R);
  ctx.waitingRoom = R;

  // 动画：光柱与粼光摇曳
  ctx.updaters.push((t) => {
    if (ctx.warehouseRay) {
      ctx.warehouseRay.material.uniforms.uTime.value = t;
      ctx.warehouseRay.material.uniforms.uOp.value = 0.16 + 0.08 * Math.sin(t * 0.5) * Math.sin(t * 0.23 + 2);
      ctx.warehouseRay.rotation.y = Math.sin(t * 0.11) * 0.12;
    }
    if (ctx.warehouseCaustics) ctx.warehouseCaustics.material.uniforms.uTime.value = t;
  });

  return g;
}
