// 港口建筑：渔协仓库（半拉起卷帘门，可见室内）与候船室（落地玻璃，可见室内）
import * as THREE from 'three';
import { WAREHOUSE as W, WAITROOM as R } from './layout.js';
import { Builder, M, box, cyl, sph, tor, cone, lathe, quad, rectXY, rectZY, rectXZ, setColor, merge, mesh, pipe, tube, worldUV } from '../core/geo.js';
import { toon, MAT, glassMat, ctex, FONT_SANS, FONT_SERIF, U } from '../core/toon.js';
import * as TX from '../core/textures.js';
import { wallX, wallZ, wallGrid, faceNX, facePZ, crate, basket, fishIn } from '../core/parts.js';
import { RNG, TAU, lerp, clamp } from '../core/util.js';

export function buildBuildings(scene, ctx) {
  const b = new Builder(), gl = new Builder();
  const rng = new RNG(808);
  const addDrip = ctx.addDrip;
  const out = {};

  // ================= 渔协仓库 =================
  const sidingTex = ctex(512, 512, (g, w, h) => {
    const r2 = new RNG(13);
    g.fillStyle = '#dfe7ea'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(90,110,120,0.35)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, y + 3, w, 2); }
    for (let x = 0; x < w; x += 256) { g.fillStyle = 'rgba(90,110,120,0.3)'; g.fillRect(x, 0, 3, h); }
    for (let i = 0; i < 40; i++) { const x = r2.next() * w, y0 = r2.next() * h, len = r2.range(40, 220); const s = g.createLinearGradient(0, y0, 0, y0 + len); s.addColorStop(0, `rgba(160,108,70,${r2.range(0.12, 0.4)})`); s.addColorStop(1, 'rgba(160,108,70,0)'); g.fillStyle = s; g.fillRect(x, y0, r2.range(3, 12), len); }
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(120,140,150,${r2.range(0.05, 0.14)})`; g.fillRect(r2.next() * w, r2.next() * h, r2.range(40, 160), r2.range(20, 80)); }
  }, { wrap: true });
  const siding = toon({ map: sidingTex, sheen: 0.12 });
  const t = 0.16, zc = (W.z0 + W.z1) / 2, xc = (W.x0 + W.x1) / 2;
  const wallCol = 0xffffff;
  const dOps = [[W.doorZ0, W.doorZ1, 0, W.doorH], ...W.highZ.map((z) => [z - 0.42, z + 0.42, 3.74, 4.22])];
  // 西墙（卷帘门 + 高窗）
  {
    const before = b.map.get(siding) ? b.map.get(siding).length : 0;
    wallGrid(b, siding, wallCol, 'x', W.x0 + t / 2, W.z0, W.z1, 0, W.eave, t, dOps);
    const l = b.map.get(siding);
    for (let i = before; i < l.length; i++) worldUV(l[i], 4);
    for (const zz of W.highZ) gl.add(quad([W.x0 + t / 2, 3.74, zz - 0.42], [W.x0 + t / 2, 3.74, zz + 0.42], [W.x0 + t / 2, 4.22, zz + 0.42], [W.x0 + t / 2, 4.22, zz - 0.42]), ctx.glassMat);
    for (const zz of W.highZ) for (const s of [-1, 1]) b.add(box(0.05, 0.52, 0.04), MAT.paint, M(W.x0 - 0.005, 3.98, zz + s * 0.42), 0xe9efe9);
    for (const zz of W.highZ) b.add(box(0.05, 0.04, 0.9), MAT.paint, M(W.x0 - 0.005, 3.98, zz), 0xe9efe9);
  }
  // 东墙（后门）
  wallX(b, siding, wallCol, W.x1 - t / 2, W.z0, W.z1, 0, W.eave, t, []);
  worldUV(b.map.get(siding)[b.map.get(siding).length - 1], 4);
  b.add(box(0.06, 2.1, 0.9), MAT.paint, M(W.x1 + 0.01, 1.05, zc), 0x6f8a8c);
  // 南墙（高窗）、北墙
  const sOps = [2.2, 4.6, 6.8].map((dx) => [W.x0 + dx - 0.42, W.x0 + dx + 0.42, 3.35, 3.85]);
  wallZ(b, siding, wallCol, W.z1 - t / 2, W.x0 + t, W.x1 - t, 0, W.eave, t, sOps);
  { const l = b.map.get(siding); for (let i = l.length - sOps.length * 3 - 1; i < l.length; i++) if (l[i].attributes.position.count === 24) worldUV(l[i], 4); }
  for (const [ua, ub, ya, yb] of sOps) { gl.add(quad([ua, ya, W.z1 - t / 2], [ub, ya, W.z1 - t / 2], [ub, yb, W.z1 - t / 2], [ua, yb, W.z1 - t / 2]), ctx.glassMat); for (const s of [-1, 1]) b.add(box(0.04, 0.54, 0.05), MAT.paint, M((ua + ub) / 2 + s * 0.42, 3.6, W.z1 + 0.005), 0xe9efe9); }
  wallZ(b, siding, wallCol, W.z0 + t / 2, W.x0 + t, W.x1 - t, 0, W.eave, t, [[W.x0 + 5.0, W.x0 + 5.8, 2.2, 2.9], [W.x0 + 6.8, W.x0 + 7.6, 2.2, 2.9]]);
  { const l = b.map.get(siding); for (let i = l.length - 6; i < l.length; i++) if (l[i].attributes.position.count === 24) worldUV(l[i], 4); }
  for (const x of [W.x0 + 5.4, W.x0 + 7.2]) gl.add(quad([x - 0.4, 2.2, W.z0 + t / 2], [x + 0.4, 2.2, W.z0 + t / 2], [x + 0.4, 2.9, W.z0 + t / 2], [x - 0.4, 2.9, W.z0 + t / 2]), ctx.glassMat);
  // 山墙三角（外侧 + 内侧）
  for (const [xo, xi, so, si] of [[W.x0, W.x0 + t, -1, 1], [W.x1, W.x1 - t, 1, -1]]) {
    for (const [x, sg] of [[xo, so], [xi, si]]) {
      const g = new THREE.BufferGeometry();
      const P = sg < 0 ? [x, W.eave, W.z0, x, W.eave, W.z1, x, W.ridge, zc] : [x, W.eave, W.z1, x, W.eave, W.z0, x, W.ridge, zc];
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, (W.z1 - W.z0) / 4, 0, (W.z1 - W.z0) / 8, (W.ridge - W.eave) / 4], 2));
      g.computeVertexNormals();
      b.add(g, siding, null, wallCol);
    }
  }
  // 墙基
  b.add(box(t + 0.06, 0.5, W.z1 - W.z0 + 0.06), MAT.paint, M(W.x0 + t / 2, 0.25, zc), 0x9fb0b6);
  b.add(box(W.x1 - W.x0 + 0.06, 0.5, t + 0.06), MAT.paint, M(xc, 0.25, W.z1 - t / 2), 0x9fb0b6);
  b.add(box(W.x1 - W.x0 + 0.06, 0.5, t + 0.06), MAT.paint, M(xc, 0.25, W.z0 + t / 2), 0x9fb0b6);
  // 屋面（波纹铁皮）+ 天花板 + 桁架
  const corr = toon({ map: TX.corrugatedTex('#9fb9c6'), sheen: 0.3, spec: 0.5, specT: 0.6, shin: 40, side: THREE.DoubleSide });
  const ov = 0.38, ox = 0.32, ey = W.eave - 0.12, ry = W.ridge + 0.03;
  const slope = Math.hypot(zc - (W.z1 + ov), ry - ey);
  const roofQ = (z0, z1, ya, yb, flip, dy, mat, col, uS = 2) => {
    const g = flip
      ? quad([W.x1 + ox, ya + dy, z0], [W.x0 - ox, ya + dy, z0], [W.x0 - ox, yb + dy, z1], [W.x1 + ox, yb + dy, z1], [[0, 0], [(W.x1 - W.x0 + 2 * ox) / uS, 0], [(W.x1 - W.x0 + 2 * ox) / uS, slope / uS], [0, slope / uS]])
      : quad([W.x0 - ox, ya + dy, z0], [W.x1 + ox, ya + dy, z0], [W.x1 + ox, yb + dy, z1], [W.x0 - ox, yb + dy, z1], [[0, 0], [(W.x1 - W.x0 + 2 * ox) / uS, 0], [(W.x1 - W.x0 + 2 * ox) / uS, slope / uS], [0, slope / uS]]);
    b.add(g, mat, null, col);
  };
  roofQ(W.z1 + ov, zc, ey, ry, false, 0, corr, 0xffffff);
  roofQ(W.z0 - ov, zc, ey, ry, true, 0, corr, 0xffffff);
  roofQ(W.z1 + ov - 0.04, zc, ey, ry, true, -0.05, MAT.paint, 0xe9e4d6);
  roofQ(W.z0 - ov + 0.04, zc, ey, ry, false, -0.05, MAT.paint, 0xe9e4d6);
  b.add(box(W.x1 - W.x0 + 2 * ox + 0.06, 0.1, 0.3), MAT.paint, M(xc, ry + 0.02, zc), 0x8fa6b2);
  for (const s of [-1, 1]) b.add(box(W.x1 - W.x0 + 2 * ox, 0.14, 0.05), MAT.paint, M(xc, ey - 0.03, zc + s * (zc - W.z1 - ov)), 0xe9efe9);
  for (const x of [W.x0 + 2.0, W.x0 + 4.0, W.x0 + 6.0]) {
    b.add(box(0.12, 0.16, W.z1 - W.z0 - 0.1), MAT.paint, M(x, W.eave - 0.02, zc), 0xb89a72);
    b.add(box(0.1, ry - W.eave - 0.1, 0.1), MAT.paint, M(x, (W.eave + ry) / 2 - 0.05, zc), 0xb89a72);
    for (const s of [-1, 1]) { const len = Math.hypot(zc - W.z1, ry - W.eave); b.add(box(0.1, 0.12, len), MAT.paint, M(x, (W.eave + ry) / 2 - 0.06, zc + s * (zc - W.z1) / 2, s * Math.atan2(ry - W.eave, zc - W.z1), 0, 0), 0xb89a72); }
  }
  // 卷帘门（半拉起）
  const slat = ctex(256, 256, (g, w, h) => {
    const r2 = new RNG(17);
    g.fillStyle = '#c9d2d6'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 24) { g.fillStyle = 'rgba(70,90,100,0.45)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, y + 3, w, 2); }
    for (let i = 0; i < 16; i++) { const x = r2.next() * w, y0 = h * 0.3 + r2.next() * h * 0.7; const s = g.createLinearGradient(0, y0, 0, y0 + 80); s.addColorStop(0, `rgba(160,104,62,${r2.range(0.2, 0.5)})`); s.addColorStop(1, 'rgba(160,104,62,0)'); g.fillStyle = s; g.fillRect(x, y0, r2.range(4, 12), 80); }
  }, { wrap: true });
  const shut = toon({ map: slat, side: THREE.DoubleSide, sheen: 0.2 });
  b.add(quad([W.x0 + 0.03, W.shutter, W.doorZ1], [W.x0 + 0.03, W.shutter, W.doorZ0], [W.x0 + 0.03, W.doorH, W.doorZ0], [W.x0 + 0.03, W.doorH, W.doorZ1], [[0, 0], [1.5, 0], [1.5, 0.5], [0, 0.5]]), shut);
  b.add(box(0.09, 0.1, W.doorZ1 - W.doorZ0), MAT.wet, M(W.x0 + 0.03, W.shutter, zc), 0x8d9aa0);
  b.add(box(0.04, 0.05, 0.3), MAT.wet, M(W.x0 - 0.03, W.shutter + 0.02, zc), 0x4a5256);
  b.add(box(0.3, 0.3, W.doorZ1 - W.doorZ0 + 0.3), MAT.paint, M(W.x0 - 0.1, W.doorH + 0.16, zc), 0xb9c6ca);
  for (const z of [W.doorZ0 - 0.04, W.doorZ1 + 0.04]) b.add(box(0.1, W.doorH, 0.08), MAT.wet, M(W.x0 - 0.01, W.doorH / 2, z), 0x8d9aa0);
  // 山墙招牌
  {
    const tex = ctex(512, 96, (g, w, h) => {
      g.fillStyle = '#2f6f7e'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f7f5ef'; g.font = `bold 54px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('汐見漁業協同組合', w / 2, h / 2 + 3);
      g.strokeStyle = '#f7f5ef'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
    }, { aniso: 16 });
    b.add(box(0.06, 0.62, 3.5), MAT.paint, M(W.x0 - 0.03, 5.0, zc), 0x2f6f7e);
    b.add(faceNX(W.x0 - 0.062, 5.0, zc, 3.4, 0.56), toon({ map: tex }));
  }
  // 门头灯
  b.add(pipe([new THREE.Vector3(W.x0, 3.9, W.doorZ1 + 0.5), new THREE.Vector3(W.x0 - 0.35, 4.05, W.doorZ1 + 0.5)], 0.02, 5), MAT.wet, null, 0x5f7f84);
  b.add(cone(0.14, 0.14, 10), MAT.gloss, M(W.x0 - 0.38, 3.98, W.doorZ1 + 0.5), 0x7f9a94);
  // 落水管
  b.add(cyl(0.045, 0.045, W.eave, 6), MAT.paint, M(W.x0 - 0.06, W.eave / 2, W.z1 - 0.3), 0xb9c6ca);

  // ---- 仓库室内 ----
  const floorMat = toon({ map: TX.concreteDetail(), color: 0xc2cbcd, spec: 0.75, specT: 0.52, shin: 28, sheen: 0.25, edge: 0.5 });
  b.add(rectXZ(W.x0 + t, W.z0 + t, W.x1 - t, W.z1 - t, 0.012, W.x0 / 5, W.z0 / 5, W.x1 / 5, W.z1 / 5), floorMat);
  const stack = (x, z, n, yaw, fish) => { for (let i = 0; i < n; i++) crate(b, x + rng.range(-0.015, 0.015), 0.012 + i * 0.305, z + rng.range(-0.015, 0.015), yaw + rng.range(-0.04, 0.04), 0xf4f4ee, fish && i === n - 1 ? 0xe6f3f6 : (i === n - 1 ? 0x8f9ea4 : 0xcfdde2)); if (fish) fishIn(b, x, 0.012 + n * 0.305 + 0.01, z, yaw); };
  stack(18.75, -9.75, 5, 0.05, false); stack(18.05, -9.8, 4, -0.05, false); stack(18.8, -9.05, 3, 0.1, true); stack(17.35, -9.8, 2, 0.0, false);
  stack(18.8, -4.15, 4, 1.5, false); stack(18.75, -4.9, 3, 1.6, true); stack(18.0, -4.05, 2, 1.55, false); stack(17.3, -4.0, 1, 1.5, false);
  stack(15.2, -9.85, 3, 0.0, true); stack(14.5, -9.85, 2, 0.05, false);
  basket(b, 16.3, 0.012, -9.8, 0.2); basket(b, 16.32, 0.282, -9.8, 0.1); basket(b, 16.95, 0.012, -9.75, 0.0);
  // 冰柜
  {
    const x = 13.0, z = -9.75;
    b.add(box(1.5, 0.82, 0.78), MAT.gloss, M(x, 0.42, z), 0xf4f6f4);
    b.add(box(1.54, 0.07, 0.82), MAT.gloss, M(x, 0.87, z), 0x3f8fb5);
    b.add(box(0.3, 0.04, 0.05), MAT.wet, M(x, 0.8, z + 0.41), 0xc9d0d4);
    b.add(box(0.16, 0.1, 0.02), MAT.paint, M(x + 0.5, 0.6, z + 0.4), 0x2c3539);
    b.add(box(0.5, 0.03, 0.36), MAT.wet, M(x - 0.2, 0.93, z), 0xe9f4f8);
    const ice = sph(0.26, 8, 5); ice.scale(1, 0.35, 0.7); b.add(ice, MAT.gloss, M(x - 0.2, 0.98, z), 0xeaf6fa);
  }
  // 磅秤
  {
    const x = 13.0, z = -4.5;
    b.add(box(0.72, 0.09, 0.72), MAT.wet, M(x, 0.06, z), 0x7f9a94);
    b.add(box(0.66, 0.02, 0.66), MAT.wet, M(x, 0.115, z), 0xb9c6ca);
    b.add(box(0.08, 0.95, 0.08), MAT.wet, M(x + 0.3, 0.55, z), 0x7f9a94);
    b.add(cyl(0.19, 0.19, 0.07, 16), MAT.gloss, M(x + 0.26, 1.12, z, 0, 0, Math.PI / 2), 0xf2f2ec);
    const dial = ctex(96, 96, (g, w, h) => { g.fillStyle = '#fbfaf2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2c3539'; g.lineWidth = 2; g.beginPath(); g.arc(48, 48, 42, 0, TAU); g.stroke(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; g.beginPath(); g.moveTo(48 + Math.cos(a) * 36, 48 + Math.sin(a) * 36); g.lineTo(48 + Math.cos(a) * 42, 48 + Math.sin(a) * 42); g.stroke(); } g.strokeStyle = '#d8493a'; g.lineWidth = 3; g.beginPath(); g.moveTo(48, 48); g.lineTo(66, 30); g.stroke(); g.fillStyle = '#2c3539'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.fillText('kg', 48, 76); });
    b.add(faceNX(x + 0.224, 1.12, z, 0.34, 0.34), toon({ map: dial }));
    crate(b, x, 0.125, z, 0.2, 0xf4f4ee, 0xe6f3f6);
  }
  // 墙上雨靴
  for (const [x, col] of [[14.75, 0x2f5a4a], [15.2, 0x2a2f33], [15.65, 0xf2c230]]) {
    for (const s of [-0.07, 0.07]) {
      b.add(cyl(0.055, 0.05, 0.32, 8), MAT.gloss, M(x + s, 1.95, W.z0 + t + 0.07), col);
      b.add(box(0.1, 0.09, 0.22), MAT.gloss, M(x + s, 1.76, W.z0 + t + 0.12), col);
    }
    b.add(box(0.4, 0.04, 0.05), MAT.wet, M(x, 2.13, W.z0 + t + 0.03), 0x8d9499);
  }
  // 黑板（拍卖价格）
  {
    const tex = ctex(512, 288, (g, w, h) => {
      g.fillStyle = '#2f4a40'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 30; i++) g.fillRect(rng.next() * w, rng.next() * h, rng.range(30, 120), rng.range(4, 14));
      g.fillStyle = '#f4f1e6'; g.font = `bold 34px ${FONT_SANS}`; g.fillText('本日のせり', 22, 46);
      g.strokeStyle = '#f4f1e6'; g.lineWidth = 2; g.beginPath(); g.moveTo(20, 58); g.lineTo(300, 58); g.stroke();
      g.font = `30px ${FONT_SANS}`;
      const rows = [['あじ', '320'], ['さば', '180'], ['たい', '850'], ['いか', '240'], ['さざえ', '600'], ['かつお', '480']];
      rows.forEach(([n, p], i) => { const y = 100 + i * 31; g.fillStyle = '#f4f1e6'; g.fillText(n, 28, y); g.fillText(p, 190, y); g.fillStyle = '#f2e6a0'; g.fillText('円', 262, y); });
      g.strokeStyle = 'rgba(244,241,230,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(310, 20); g.lineTo(310, h - 20); g.moveTo(310, 96); g.lineTo(w - 16, 96); g.stroke();
      g.fillStyle = '#f2e6a0'; g.font = `bold 26px ${FONT_SANS}`; g.fillText('高値', 330, 52);
      g.fillStyle = '#f4f1e6'; g.font = `34px ${FONT_SANS}`; g.fillText('たい', 330, 140); g.fillStyle = '#f08a7a'; g.fillText('1,280', 392, 140);
      g.fillStyle = '#f4f1e6'; g.font = `26px ${FONT_SANS}`; g.fillText('出漁 5隻', 330, 196); g.fillText('天気 雨', 330, 236); g.fillText('波 0.5m', 330, 272);
    }, { aniso: 16 });
    const x = 12.95, y = 1.85, z = W.z0 + t + 0.02;
    b.add(box(2.06, 1.2, 0.04), MAT.paint, M(x, y, z), 0x9a7650);
    b.add(facePZ(x, y, z + 0.022, 1.94, 1.08), toon({ map: tex }));
    b.add(box(2.06, 0.04, 0.1), MAT.paint, M(x, y - 0.62, z + 0.05), 0x9a7650);
    b.add(box(0.1, 0.03, 0.03), MAT.paint, M(x + 0.4, y - 0.59, z + 0.06), 0xf7f5ef);
  }
  // 灭火器、日历
  b.add(cyl(0.08, 0.08, 0.42, 10), MAT.gloss, M(W.x0 + t + 0.12, 0.3, W.doorZ0 - 0.5), 0xd8493a);
  b.add(cyl(0.03, 0.03, 0.1, 6), MAT.paint, M(W.x0 + t + 0.12, 0.56, W.doorZ0 - 0.5), 0x2c3539);
  b.add(box(0.02, 0.6, 0.44), MAT.paint, M(W.x1 - t - 0.01, 1.9, -6.6), 0xfbfaf2);
  b.add(box(0.022, 0.12, 0.44), MAT.paint, M(W.x1 - t - 0.012, 2.14, -6.6), 0xd8493a);
  // 吊灯
  for (const x of [14.2, 17.2]) { b.add(cyl(0.008, 0.008, 0.7, 4), MAT.paint, M(x, W.eave - 0.3, zc), 0x3a464a); b.add(cone(0.22, 0.16, 12), MAT.gloss, M(x, W.eave - 0.72, zc), 0x7f9a94); b.add(sph(0.05, 6, 5), lampGlowLite(), M(x, W.eave - 0.8, zc), 0xfff6d8); }
  // 散落冰块
  for (let i = 0; i < 34; i++) {
    const x = rng.range(12.2, 18.6), z = rng.range(-9.4, -4.2), s = rng.range(0.035, 0.075);
    if (x > 17.8 && z < -8.6) continue;
    b.add(box(s, s, s), MAT.gloss, M(x, 0.012 + s / 2, z, rng.range(-0.4, 0.4), rng.next() * 3, rng.range(-0.4, 0.4)), rng.chance(0.5) ? 0xeaf6fa : 0xd5ecf4);
  }
  // 室内水渍（反射）
  {
    const geos = [];
    [[14.4, -6.5, 1.15, 0.62, 0.2], [16.3, -7.5, 0.85, 0.5, -0.3], [13.3, -8.3, 0.6, 0.4, 0.5]].forEach(([x, z, rx, rz, rot], i) => {
      const g = new THREE.CircleGeometry(1, 32);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) { const px = pos.getX(k), py = pos.getY(k), a = Math.atan2(py, px), r = Math.hypot(px, py); const rr = r * (1 + 0.16 * Math.sin(3 * a + i * 1.7) + 0.09 * Math.sin(5 * a + i * 2.9)); pos.setXY(k, Math.cos(a) * rr, Math.sin(a) * rr); }
      g.applyMatrix4(M(x, 0.02 + i * 0.001, z, -Math.PI / 2, 0, rot, rx, rz, 1));
      geos.push(g);
    });
    const pm = new THREE.Mesh(merge(geos), ctx.puddleMat);
    pm.layers.set(1); pm.renderOrder = 2; scene.add(pm);
    pipelineHideGround.push(pm);
  }
  // 天花板粼光
  {
    const cm = ctx.causticMat.clone();
    cm.uniforms.uTime = U.uTime; cm.uniforms.uOp = { value: 0.55 }; cm.uniforms.uScale = { value: 0.42 };
    cm.uniforms.uCloudTex = U.uCloudTex; cm.uniforms.uCloud = U.uCloud; cm.uniforms.uBand = U.uBand; cm.uniforms.uSunDirW = U.uSunDirW; cm.uniforms.uDim = U.uDim;
    cm.uniforms.uMid.value.set(W.x0 + 3.5, 2, zc - 1.5);
    const mk = (z0, z1, flip) => {
      const g = flip
        ? quad([W.x1 - t, ey - 0.1, z0], [W.x0 + t, ey - 0.1, z0], [W.x0 + t, ry - 0.1, z1], [W.x1 - t, ry - 0.1, z1])
        : quad([W.x0 + t, ey - 0.1, z0], [W.x1 - t, ey - 0.1, z0], [W.x1 - t, ry - 0.1, z1], [W.x0 + t, ry - 0.1, z1]);
      const m = new THREE.Mesh(g, cm); m.layers.set(1); m.renderOrder = 5; scene.add(m);
    };
    mk(W.z1 - t, zc, true); mk(W.z0 + t, zc, false);
    // 北墙上部的粼光
    const g = quad([W.x0 + t, 2.6, W.z0 + t + 0.03], [W.x1 - t, 2.6, W.z0 + t + 0.03], [W.x1 - t, 4.3, W.z0 + t + 0.03], [W.x0 + t, 4.3, W.z0 + t + 0.03]);
    const m = new THREE.Mesh(g, cm); m.layers.set(1); m.renderOrder = 5; scene.add(m);
  }
  // 屋檐滴水
  for (const x of [W.x0 + 1.2, W.x0 + 4.1, W.x0 + 6.9]) addDrip(x, ey - 0.1, W.z1 + ov - 0.03, 3.0 + rng.next() * 2, rng.next() * 6, 0, 0.028);

  // ================= 候船室 =================
  const fy = 0.14;
  const cream = 0xf4efe2, alu = 0xe9efe9;
  b.add(box(R.x1 - R.x0 + 0.3, fy, R.z1 - R.z0 + 0.3), MAT.paint, M((R.x0 + R.x1) / 2, fy / 2, (R.z0 + R.z1) / 2), 0xcfd6d6);
  b.add(rectXZ(R.x0 + 0.07, R.z0 + 0.07, R.x1 - 0.07, R.z1 - 0.07, fy + 0.004, 0, 0, 3, 3.4), toon({ map: TX.woodTex('#dccba8', '#b89a70', 12), sheen: 0.2, spec: 0.4, specT: 0.6, shin: 30, edge: 0.4 }));
  const gy0 = fy + 0.36, gy1 = 2.72, H = R.h;
  const nW = 6, pw = (R.z1 - R.z0) / nW;
  // 西墙：落地玻璃（留一格门洞）
  const doorI = 1;
  for (let i = 0; i <= nW; i++) b.add(box(0.1, gy1 - fy, 0.09), MAT.gloss, M(R.x0, (gy1 + fy) / 2, R.z0 + i * pw), alu);
  for (let i = 0; i < nW; i++) {
    const za = R.z0 + i * pw, zb = za + pw;
    if (i === doorI) { b.add(box(0.12, 0.06, pw), MAT.gloss, M(R.x0, gy1 - 0.0, (za + zb) / 2), alu); continue; }
    b.add(box(0.12, gy0 - fy, pw), MAT.paint, M(R.x0, (gy0 + fy) / 2, (za + zb) / 2), cream);
    b.add(box(0.13, 0.05, pw), MAT.gloss, M(R.x0, gy0, (za + zb) / 2), alu);
    gl.add(quad([R.x0, gy0, za + 0.045], [R.x0, gy0, zb - 0.045], [R.x0, gy1, zb - 0.045], [R.x0, gy1, za + 0.045]), ctx.glassMat);
    b.add(box(0.05, 0.04, pw - 0.09), MAT.gloss, M(R.x0, gy0 + 0.78, (za + zb) / 2), alu);
  }
  b.add(box(0.14, H - gy1, R.z1 - R.z0), MAT.paint, M(R.x0, (H + gy1) / 2, (R.z0 + R.z1) / 2), cream);
  // 南墙：西半落地玻璃，东半实墙
  const sx1 = 15.0, nS = 3, spw = (sx1 - R.x0) / nS;
  for (let i = 0; i <= nS; i++) b.add(box(0.09, gy1 - fy, 0.1), MAT.gloss, M(R.x0 + i * spw, (gy1 + fy) / 2, R.z1), alu);
  for (let i = 0; i < nS; i++) {
    const xa = R.x0 + i * spw, xb = xa + spw;
    b.add(box(spw, gy0 - fy, 0.12), MAT.paint, M((xa + xb) / 2, (gy0 + fy) / 2, R.z1), cream);
    b.add(box(spw, 0.05, 0.13), MAT.gloss, M((xa + xb) / 2, gy0, R.z1), alu);
    gl.add(quad([xa + 0.045, gy0, R.z1], [xb - 0.045, gy0, R.z1], [xb - 0.045, gy1, R.z1], [xa + 0.045, gy1, R.z1]), ctx.glassMat);
  }
  b.add(box(R.x1 - sx1, H - fy, 0.14), MAT.paint, M((sx1 + R.x1) / 2, (H + fy) / 2, R.z1), cream);
  b.add(box(sx1 - R.x0, H - gy1, 0.14), MAT.paint, M((R.x0 + sx1) / 2, (H + gy1) / 2, R.z1), cream);
  // 北墙、东墙
  b.add(box(R.x1 - R.x0, H - fy, 0.14), MAT.paint, M((R.x0 + R.x1) / 2, (H + fy) / 2, R.z0), cream);
  wallX(b, MAT.paint, cream, R.x1, R.z0, R.z1, fy, H, 0.14, [[0.9, 2.3, 1.5, 2.5], [3.0, 4.4, 1.5, 2.5]]);
  for (const [ua, ub, ya, yb] of [[0.9, 2.3, 1.5, 2.5], [3.0, 4.4, 1.5, 2.5]]) { gl.add(quad([R.x1, ya, R.z0 + ua], [R.x1, ya, R.z0 + ub], [R.x1, yb, R.z0 + ub], [R.x1, yb, R.z0 + ua]), ctx.glassMat); for (const s of [ua, ub]) b.add(box(0.16, yb - ya + 0.08, 0.05), MAT.gloss, M(R.x1, (ya + yb) / 2, R.z0 + s), alu); for (const y of [ya, yb]) b.add(box(0.16, 0.05, ub - ua + 0.08), MAT.gloss, M(R.x1, y, R.z0 + (ua + ub) / 2), alu); }
  // 屋面
  b.add(box(R.x1 - R.x0 + 1.1, 0.18, R.z1 - R.z0 + 1.1), MAT.paint, M((R.x0 + R.x1) / 2, H + 0.09, (R.z0 + R.z1) / 2), 0xe4eaec);
  b.add(box(R.x1 - R.x0 + 1.14, 0.05, R.z1 - R.z0 + 1.14), MAT.paint, M((R.x0 + R.x1) / 2, H + 0.2, (R.z0 + R.z1) / 2), 0xb9c6ca);
  b.add(box(0.9, 0.55, 0.6), MAT.paint, M(R.x1 - 1.2, H + 0.5, R.z0 + 1.2), 0xdfe5e6);
  b.add(cyl(0.26, 0.26, 0.08, 12), MAT.paint, M(R.x1 - 1.2, H + 0.8, R.z0 + 1.2), 0x8d9aa0);
  b.add(cyl(0.012, 0.012, 1.4, 4), MAT.wet, M(R.x1 - 0.6, H + 0.9, R.z1 - 0.8), 0x8d9499);
  for (const y of [1.2, 1.45]) b.add(cyl(0.008, 0.008, 0.7, 4), MAT.wet, M(R.x1 - 0.6, H + y, R.z1 - 0.8, 0, 0, Math.PI / 2), 0x8d9499);
  // 檐口招牌「待合室」
  {
    const tex = ctex(384, 96, (g, w, h) => { g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f6f7e'; g.font = `bold 60px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('待合室', w / 2, h / 2 + 3); g.strokeStyle = '#2f6f7e'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); }, { aniso: 16 });
    b.add(box(0.05, 0.34, 1.5), MAT.paint, M(R.x0 - 0.55, H + 0.09, R.z0 + 2.4), 0xf7f5ef);
    b.add(faceNX(R.x0 - 0.577, H + 0.09, R.z0 + 2.4, 1.44, 0.3), toon({ map: tex }));
    b.add(box(1.5, 0.34, 0.05), MAT.paint, M(R.x0 + 0.9, H + 0.09, R.z1 + 0.55), 0xf7f5ef);
    b.add(facePZ(R.x0 + 0.9, H + 0.09, R.z1 + 0.577, 1.44, 0.3), toon({ map: tex }));
  }
  // 门垫
  b.add(box(0.7, 0.02, 0.9), MAT.paint, M(R.x0 + 0.5, fy + 0.012, R.z0 + (doorI + 0.5) * pw), 0x5f8f7a);

  // ---- 候船室室内 ----
  const bench = (x, z, len, yaw, back = true) => {
    const bb = new Builder();
    for (let i = 0; i < 3; i++) bb.add(box(len, 0.035, 0.11), MAT.paint, M(0, 0.46, -0.13 + i * 0.13), 0xc79c6c);
    if (back) for (let i = 0; i < 2; i++) bb.add(box(len, 0.1, 0.03), MAT.paint, M(0, 0.72 + i * 0.14, -0.22, -0.12, 0, 0), 0xc79c6c);
    for (const s of [-len / 2 + 0.2, len / 2 - 0.2]) { bb.add(box(0.04, 0.46, 0.36), MAT.wet, M(s, 0.23, 0), 0x5f7f84); if (back) bb.add(box(0.04, 0.5, 0.04), MAT.wet, M(s, 0.7, -0.22), 0x5f7f84); }
    b.mergeBuilder(bb, M(x, fy, z, 0, yaw, 0));
  };
  bench(14.2, R.z0 + 0.5, 2.3, 0);
  bench(R.x1 - 0.5, 3.1, 2.4, -Math.PI / 2);
  bench(15.9, 4.6, 1.8, Math.PI / 2, false);
  // 褪色航班时刻表
  {
    const tex = ctex(512, 288, (g, w, h) => {
      g.fillStyle = '#f3ecd6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#3f6f86'; g.fillRect(0, 0, w, 50);
      g.fillStyle = '#fbf7ec'; g.font = `bold 30px ${FONT_SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('定期船 発着時刻表', w / 2, 27);
      g.textAlign = 'left'; g.font = `bold 24px ${FONT_SANS}`; g.fillStyle = '#3a464a'; g.fillText('汐見港 発', 20, 82); g.fillText('本島 発', 20, 196);
      g.font = `24px ${FONT_SANS}`;
      ['7:40', '9:15', '12:30', '15:50', '17:40'].forEach((s, i) => { g.fillStyle = i === 3 ? '#c9483a' : '#3a464a'; g.fillText(s, 30 + i * 92, 122); });
      ['8:20', '10:05', '13:10', '16:35', '18:20'].forEach((s, i) => { g.fillStyle = '#3a464a'; g.fillText(s, 30 + i * 92, 236); });
      g.strokeStyle = '#8d9aa0'; g.lineWidth = 2; g.beginPath(); g.moveTo(16, 160); g.lineTo(w - 16, 160); g.stroke();
      g.fillStyle = '#c9483a'; g.font = `bold 22px ${FONT_SANS}`; g.fillText('欠航', 30 + 3 * 92 + 44, 122);
      g.fillStyle = '#6f7f86'; g.font = `20px ${FONT_SANS}`; g.fillText('休航日：水曜・荒天時', 20, 272);
      g.globalAlpha = 0.3; g.fillStyle = '#f6f0dc'; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
      const r2 = new RNG(5);
      for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(150,140,110,${r2.range(0.05, 0.2)})`; g.beginPath(); g.arc(r2.next() * w, r2.next() * h, r2.range(1, 5), 0, TAU); g.fill(); }
    }, { aniso: 16 });
    const x = 13.9, y = fy + 1.75, z = R.z0 + 0.08;
    b.add(box(2.14, 1.24, 0.03), MAT.paint, M(x, y, z), 0x8a745c);
    b.add(facePZ(x, y, z + 0.017, 2.02, 1.12), toon({ map: tex }));
  }
  // 略微歪斜的挂钟
  {
    const tex = ctex(128, 128, (g, w, h) => {
      g.fillStyle = '#fbfaf2'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2c3539'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.stroke();
      g.lineWidth = 3;
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); g.stroke(); }
      g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(-0.35) * 30, 64 + Math.sin(-0.35) * 30); g.stroke();
      g.lineWidth = 3.5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(1.2) * 44, 64 + Math.sin(1.2) * 44); g.stroke();
      g.strokeStyle = '#d8493a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(2.6) * 48, 64 + Math.sin(2.6) * 48); g.stroke();
    });
    const x = 15.7, y = fy + 2.25, z = R.z0 + 0.09;
    const g = new THREE.CircleGeometry(0.25, 24);
    b.add(g, toon({ map: tex }), M(x, y, z, 0, 0, 0.15));
    b.add(cyl(0.27, 0.27, 0.05, 24), MAT.paint, M(x, y, z - 0.02, Math.PI / 2, 0.15, 0), 0x3a464a);
  }
  // 老式收音机（放在小桌上）
  {
    const x = R.x1 - 0.5, z = R.z0 + 1.5;
    b.add(box(0.62, 0.04, 0.46), MAT.paint, M(x, fy + 0.5, z), 0xb89a72);
    for (const sx of [-0.27, 0.27]) for (const sz of [-0.19, 0.19]) b.add(box(0.04, 0.5, 0.04), MAT.paint, M(x + sx, fy + 0.25, z + sz), 0x8a6240);
    const rb = new Builder();
    rb.add(box(0.46, 0.26, 0.17), MAT.paint, M(0, 0.13, 0), 0x9a6a4a);
    rb.add(box(0.2, 0.18, 0.01), MAT.paint, M(-0.1, 0.13, 0.087), 0xd9c9a8);
    for (let i = 0; i < 5; i++) rb.add(box(0.18, 0.012, 0.012), MAT.paint, M(-0.1, 0.07 + i * 0.03, 0.092), 0x6a4a3c);
    rb.add(box(0.17, 0.06, 0.01), MAT.paint, M(0.13, 0.19, 0.087), 0xfbf3d6);
    rb.add(box(0.012, 0.05, 0.012), MAT.paint, M(0.1, 0.19, 0.092), 0xd8493a);
    for (const sx of [0.07, 0.18]) rb.add(cyl(0.025, 0.025, 0.03, 8), MAT.wet, M(sx, 0.07, 0.095, Math.PI / 2, 0, 0), 0xe8e2d0);
    rb.add(cyl(0.005, 0.005, 0.6, 4), MAT.wet, M(0.18, 0.52, -0.05, 0, 0, -0.3), 0xc9d0d4);
    b.mergeBuilder(rb, M(x, fy + 0.52, z, 0, -Math.PI / 2, 0));
  }
  // 角落的热水壶与绿萝
  {
    const x = R.x1 - 0.45, z = R.z0 + 0.45;
    b.add(box(0.5, 0.04, 0.5), MAT.paint, M(x, fy + 0.62, z), 0xb89a72);
    for (const sx of [-0.21, 0.21]) for (const sz of [-0.21, 0.21]) b.add(box(0.04, 0.62, 0.04), MAT.paint, M(x + sx, fy + 0.31, z + sz), 0x8a6240);
    b.add(cyl(0.085, 0.1, 0.24, 12), MAT.gloss, M(x, fy + 0.76, z), 0xe9efe9);
    b.add(cyl(0.07, 0.085, 0.03, 12), MAT.paint, M(x, fy + 0.895, z), 0x3f8fb5);
    b.add(pipe([new THREE.Vector3(x + 0.08, fy + 0.74, z), new THREE.Vector3(x + 0.17, fy + 0.8, z), new THREE.Vector3(x + 0.2, fy + 0.9, z)], 0.014, 5), MAT.gloss, null, 0xe9efe9);
    b.add(tor(0.07, 0.012, 5, 10, Math.PI), MAT.paint, M(x - 0.1, fy + 0.78, z, 0, Math.PI / 2, Math.PI / 2), 0x3a464a);
    // 绿萝
    const px = R.x1 - 0.45, pz = R.z0 + 2.35;
    b.add(cyl(0.17, 0.13, 0.3, 12), MAT.paint, M(px, fy + 0.5, pz), 0xf2efe6);
    b.add(cyl(0.012, 0.012, 0.36, 5), MAT.wet, M(px, fy + 0.18, pz), 0x5f7f84);
    b.add(cyl(0.14, 0.14, 0.02, 12), MAT.wet, M(px, fy + 0.02, pz), 0x5f7f84);
    b.add(cyl(0.155, 0.155, 0.02, 12), MAT.paint, M(px, fy + 0.64, pz), 0x6a5a48);
    for (let i = 0; i < 26; i++) {
      const a = rng.next() * TAU, r = rng.range(0.02, 0.2), h = rng.range(0.66, 0.95);
      const lf = sph(0.075, 6, 5); lf.scale(1, 0.25, 0.72);
      b.add(lf, MAT.gloss, M(px + Math.cos(a) * r, fy + h, pz + Math.sin(a) * r, rng.range(-0.6, 0.6), a, rng.range(-0.6, 0.6)), rng.pick([0x5fae5a, 0x4f9a50, 0x7fc46a]));
    }
    for (let k = 0; k < 5; k++) {   // 垂下的藤蔓
      const a = k / 5 * TAU + 0.4, len = rng.range(0.35, 0.75);
      const pts = [];
      for (let i = 0; i <= 5; i++) { const u = i / 5; pts.push(new THREE.Vector3(px + Math.cos(a) * (0.17 + 0.14 * u), fy + 0.64 - len * u * u - 0.1 * u, pz + Math.sin(a) * (0.17 + 0.14 * u))); }
      b.add(tube(pts, 0.008, 4, false, 10), MAT.paint, null, 0x4f8a48);
      for (let i = 1; i <= 5; i++) { const p = pts[i], lf = sph(0.06, 6, 5); lf.scale(1, 0.25, 0.7); b.add(lf, MAT.gloss, M(p.x + rng.range(-0.03, 0.03), p.y, p.z + rng.range(-0.03, 0.03), rng.range(-0.8, 0.8), a + i, rng.range(-0.8, 0.8)), i % 2 ? 0x5fae5a : 0x7fc46a); }
    }
  }
  // 垃圾桶、墙报、空调
  b.add(cyl(0.15, 0.12, 0.42, 10), MAT.paint, M(R.x0 + 0.45, fy + 0.21, R.z1 - 0.45), 0x6f8a8c);
  {
    const x = R.x1 - 0.085;
    const posters = [['#f2c230', '#2f4f6a', '海の日'], ['#3f8fb5', '#fbf7ec', '島めぐり'], ['#f1ede0', '#c9483a', 'Life']];
    posters.forEach(([bg, fg, tx], i) => {
      const tex = ctex(128, 176, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `bold 26px ${FONT_SANS}`; g.textAlign = 'center'; g.fillText(tx, w / 2, 44); g.fillRect(20, 60, w - 40, 6); g.fillRect(20, 76, w - 60, 4); g.fillRect(20, 90, w - 48, 4); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(w / 2, 132, 26, 0, TAU); g.fill(); });
      b.add(faceNX(x, fy + 1.75, R.z0 + 4.85 + i * 0.58, 0.5, 0.68), toon({ map: tex }));
    });
    b.add(box(0.02, 0.86, 1.8), MAT.paint, M(x + 0.005, fy + 1.75, R.z0 + 5.43), 0xb89a72);
    b.add(box(0.22, 0.26, 0.95), MAT.gloss, M(R.x1 - 0.18, fy + 2.55, R.z0 + 3.4), 0xf2f4f2);
    b.add(box(0.02, 0.05, 0.8), MAT.paint, M(R.x1 - 0.3, fy + 2.48, R.z0 + 3.4), 0x8d9aa0);
  }
  // 透过落地玻璃的光柱
  {
    const sm = ctx.shaftMatFn(0.045);
    sm.uniforms.uMid.value.set(R.x0 + 2.5, 1.5, (R.z0 + R.z1) / 2);
    const LD = [0.657, -0.669, -0.345];
    for (const zc of [R.z0 + 3.5 * pw, R.z0 + 4.5 * pw]) {
      const y0 = 1.5, y1 = 2.5, x = R.x0 + 0.1, zw = pw / 2 - 0.1;
      const k = (y) => (y - fy) / -LD[1];
      const mk = (y, z) => { const s = k(y); return [x + LD[0] * s, fy + 0.01, z + LD[2] * s]; };
      const n = [[x, y0, zc - zw], [x, y0, zc + zw], [x, y1, zc + zw], [x, y1, zc - zw]];
      const f = [mk(y0, zc - zw), mk(y0, zc + zw), mk(y1, zc + zw), mk(y1, zc - zw)];
      const sp = [], at = [];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; sp.push(...n[i], ...n[j], ...f[j], ...n[i], ...f[j], ...f[i]); at.push(0, 0, 1, 0, 1, 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1));
      const m = new THREE.Mesh(g, sm); m.layers.set(1); m.renderOrder = 6; m.frustumCulled = false; scene.add(m);
    }
  }
  // 檐口滴水
  for (const z of [R.z0 + 1.2, R.z0 + 3.9, R.z0 + 5.7]) addDrip(R.x0 - 0.52, H - 0.02, z, 3.2 + rng.next() * 2, rng.next() * 6, 0, 0.028);

  const meshes = b.build(scene);
  const gm = gl.build(scene, { cast: false, receive: false, layer: 1 });
  for (const m of gm) m.renderOrder = 4;
  out.floorMeshes = meshes;
  out.update = () => {};
  return out;
}
function lampGlowLite() { return MAT.gloss; }

/** 需要在地面反射通道隐藏的物体（由 main 收集） */
export const pipelineHideGround = [];
