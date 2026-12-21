// 船只：船壳、驾驶舱及内部陈设、桅杆/雷达/天线/遮阳架、护舷、救生圈、缆绳、出港航行动态
import * as THREE from 'three';
import { BOATS, WATER_Y, BOLLARDS, ARM_X } from './layout.js';
import { makeHull } from './hull.js';
import { Builder, M, box, cyl, sph, tor, cone, lathe, quad, setColor, colorBy, merge, setSway, mesh, register, pipe } from '../core/geo.js';
import { toon, MAT, glassMat, ctex, FONT_SANS, FONT_SERIF, U, GLSL_CLOUD } from '../core/toon.js';
import { hullTex } from '../core/textures.js';
import { RNG, TAU, lerp, clamp, smooth, ease, hash1, pulse } from '../core/util.js';
import { boatTrip, castOff, wakeEnv, WIND } from './story.js';
import { wallX, wallZ, faceNX, facePZ } from '../core/parts.js';
import { gustAt } from '../core/toon.js';

const WHITE = 0xf7f5ef, DECK = 0xdfe6e2, DARK = 0x3d4a52;

let TEX = null;
function textures() {
  if (TEX) return TEX;
  const radar = ctex(160, 120, (g, w, h) => {
    g.fillStyle = '#06201f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2fd6a0'; g.lineWidth = 1.5;
    for (let r = 14; r <= 56; r += 14) { g.beginPath(); g.arc(w / 2, h / 2 + 4, r, 0, TAU); g.stroke(); }
    g.beginPath(); g.moveTo(w / 2, h / 2 + 4); g.lineTo(w / 2 - 58, h / 2 + 4); g.moveTo(w / 2, h / 2 + 4); g.lineTo(w / 2, h - 4); g.stroke();
    const gr = g.createConicGradient(-0.6, w / 2, h / 2 + 4);
    gr.addColorStop(0, 'rgba(90,255,190,0.75)'); gr.addColorStop(0.12, 'rgba(90,255,190,0.0)'); gr.addColorStop(1, 'rgba(90,255,190,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(w / 2, h / 2 + 4, 56, 0, TAU); g.fill();
    g.fillStyle = '#eaff7a';
    for (const [x, y] of [[100, 44], [112, 58], [92, 70], [66, 36], [120, 80]]) { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); }
    g.fillStyle = '#7af0c8'; g.font = '10px monospace'; g.fillText('6NM', 6, 12); g.fillText('0.5', w - 26, h - 6);
  });
  const finder = ctex(128, 104, (g, w, h) => {
    g.fillStyle = '#081a34'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1b5a8a'); gr.addColorStop(1, '#0a2a52');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f09a3a'; g.beginPath(); g.moveTo(0, h);
    const pts = [70, 78, 66, 74, 82, 88, 76, 60, 54, 64, 80, 90, 84];
    pts.forEach((y, i) => g.lineTo(i * (w / (pts.length - 1)), y)); g.lineTo(w, h); g.closePath(); g.fill();
    g.fillStyle = '#ffe36a';
    for (const [x, y] of [[28, 34], [36, 40], [70, 28], [84, 36], [100, 22]]) { g.beginPath(); g.ellipse(x, y, 4, 2, 0, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    for (let y = 16; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = '#dff4ff'; g.font = '10px monospace'; g.fillText('38.2m', 4, 12); g.fillText('16.5℃', w - 44, 12);
  });
  const chart = ctex(192, 144, (g, w, h) => {
    g.fillStyle = '#d3e9ef'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9e6c4'; g.beginPath(); g.moveTo(0, 0); g.lineTo(70, 0); g.lineTo(58, 26); g.lineTo(84, 44); g.lineTo(60, 70); g.lineTo(30, 74); g.lineTo(18, 104); g.lineTo(0, 110); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(w, h); g.lineTo(w, 96); g.lineTo(150, 108); g.lineTo(126, 128); g.lineTo(110, h); g.closePath(); g.fill();
    g.strokeStyle = '#7d9aa6'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(70, 0); g.lineTo(58, 26); g.lineTo(84, 44); g.lineTo(60, 70); g.lineTo(30, 74); g.lineTo(18, 104); g.lineTo(0, 110); g.stroke();
    g.strokeStyle = 'rgba(90,130,150,0.35)';
    for (let x = 24; x < w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 24; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = '#d8493a'; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(96, 60); g.lineTo(128, 52); g.lineTo(150, 78); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#3f6f86'; g.lineWidth = 1.5; g.beginPath(); g.arc(120, 34, 9, 0, TAU); g.moveTo(120, 22); g.lineTo(120, 46); g.moveTo(108, 34); g.lineTo(132, 34); g.stroke();
    g.fillStyle = '#3f6f86'; g.font = '9px sans-serif'; g.fillText('汐見港', 92, 86);
  });
  const tide = ctex(96, 128, (g, w, h) => {
    g.fillStyle = '#fbfaf2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f5f86'; g.fillRect(0, 0, w, 18); g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText('潮汐表', 24, 13);
    g.strokeStyle = '#3f8fc0'; g.lineWidth = 2; g.beginPath();
    for (let x = 6; x <= w - 6; x += 2) { const y = 50 + Math.sin((x - 6) / (w - 12) * TAU * 1.5) * 18; x === 6 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
    g.strokeStyle = '#9aa'; g.lineWidth = 1; g.beginPath(); g.moveTo(6, 50); g.lineTo(w - 6, 50); g.stroke();
    g.fillStyle = '#334'; g.font = '9px monospace';
    ['6:12 3.9', '12:30 0.4', '18:48 4.1', '0:55 0.6'].forEach((s, i) => g.fillText(s, 10, 82 + i * 12));
  });
  const photo = (fishCol, bg) => ctex(80, 60, (g, w, h) => {
    g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, w, h);
    g.fillStyle = bg; g.fillRect(5, 5, w - 10, h - 10);
    g.fillStyle = fishCol; g.beginPath(); g.ellipse(36, 30, 20, 9, -0.1, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(54, 28); g.lineTo(68, 18); g.lineTo(66, 40); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(24, 27, 2.2, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(5, 44, w - 10, 5);
  });
  TEX = {
    radar: toon({ color: 0x000000, emissive: 0xffffff, emissiveMap: radar }),
    finder: toon({ color: 0x000000, emissive: 0xffffff, emissiveMap: finder }),
    chart: toon({ map: chart }), tide: toon({ map: tide }),
    photo1: toon({ map: photo('#3f6f8f', '#9fd0e0') }), photo2: toon({ map: photo('#c9483a', '#bfe0e8') }), photo3: toon({ map: photo('#5a6f7a', '#d8ecf0') }),
    glass: glassMat({ opacity: 0.09 }),
  };
  return TEX;
}

/** 驾驶舱内部陈设 */
function interior(b, o) {
  const { x0, x1, hw, y0, y1 } = o;
  const T = textures();
  const cx0 = x1 - 0.44, cx1 = x1 - 0.04;
  // 操纵台
  b.add(box(cx1 - cx0, 0.8, 2 * hw - 0.12), MAT.paint, M((cx0 + cx1) / 2, y0 + 0.4, 0), 0x56676f);
  b.add(box(0.36, 0.05, 2 * hw - 0.14), MAT.paint, M(cx0 + 0.1, y0 + 0.84, 0, 0, 0, 0.3), 0x3d4a52);
  b.add(box(0.02, 0.12, 2 * hw - 0.16), MAT.paint, M(cx0 - 0.01, y0 + 0.6, 0), 0x2f3a40);
  // 雷达屏
  b.add(box(0.1, 0.3, 0.4), MAT.paint, M(cx0 + 0.1, y0 + 1.03, -0.36), 0x2c3539);
  b.add(faceNX(cx0 + 0.049, y0 + 1.03, -0.36, 0.34, 0.25), T.radar);
  // 鱼探仪
  b.add(box(0.09, 0.24, 0.3), MAT.paint, M(cx0 + 0.1, y0 + 1.0, 0.44), 0x2c3539);
  b.add(faceNX(cx0 + 0.054, y0 + 1.0, 0.44, 0.25, 0.19), T.finder);
  // 开关面板
  b.add(box(0.02, 0.1, 0.22), MAT.paint, M(cx0 - 0.005, y0 + 0.74, -0.3), 0x1f2a2e);
  for (let i = 0; i < 5; i++) b.add(box(0.02, 0.03, 0.03), MAT.wet, M(cx0 - 0.02, y0 + 0.74, -0.38 + i * 0.04), [0xd8493a, 0xf2c230, 0x3fae6a, 0x3f78b8, 0xe8e8e8][i]);
  // 船舵
  const wx = cx0 - 0.06, wy = y0 + 0.98, wz = 0.04;
  b.add(cyl(0.03, 0.03, 0.14, 8), MAT.paint, M(wx + 0.07, wy, wz, 0, 0, Math.PI / 2), 0x2c3539);
  b.add(tor(0.17, 0.02, 6, 20), MAT.wet, M(wx, wy, wz, 0, Math.PI / 2, 0), 0x8a6a4c);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; b.add(cyl(0.012, 0.012, 0.34, 5), MAT.wet, M(wx, wy, wz, a, 0, 0), 0x8a6a4c); }
  b.add(cyl(0.04, 0.04, 0.03, 8), MAT.wet, M(wx - 0.01, wy, wz, 0, 0, Math.PI / 2), 0xc9d0d4);
  // 油门杆
  b.add(box(0.05, 0.05, 0.07), MAT.paint, M(cx0 + 0.04, y0 + 0.9, 0.22), 0x2c3539);
  b.add(cyl(0.01, 0.01, 0.16, 5), MAT.wet, M(cx0 + 0.02, y0 + 0.98, 0.22, 0, 0, 0.4), 0xc9d0d4);
  b.add(sph(0.025, 6, 5), MAT.paint, M(cx0 - 0.01, y0 + 1.05, 0.22), 0x1f2a2e);
  // 靠墙小搁板 + 保温壶 + 搪瓷杯
  const xs = x0 + 0.62, zs = -hw + 0.12;
  b.add(box(0.46, 0.03, 0.18), MAT.paint, M(xs, y0 + 0.66, zs), 0x9a7650);
  b.add(cyl(0.046, 0.046, 0.25, 10), MAT.wet, M(xs - 0.1, y0 + 0.8, zs), 0xc9d0d4);
  b.add(cyl(0.04, 0.04, 0.05, 10), MAT.paint, M(xs - 0.1, y0 + 0.95, zs), 0xc9483a);
  b.add(cyl(0.043, 0.036, 0.085, 10), MAT.gloss, M(xs + 0.1, y0 + 0.718, zs), 0xf7f5ef);
  b.add(tor(0.043, 0.006, 5, 12), MAT.paint, M(xs + 0.1, y0 + 0.761, zs, Math.PI / 2, 0, 0), 0x2f5f9e);
  b.add(tor(0.025, 0.006, 5, 8, Math.PI), MAT.paint, M(xs + 0.148, y0 + 0.72, zs, 0, 0, -Math.PI / 2), 0xf7f5ef);
  // 海图与潮汐表（夹在板上）
  const xb = x0 + 1.12, yb = y0 + 0.56, zb = -hw + 0.045;
  b.add(box(0.5, 0.36, 0.02), MAT.paint, M(xb, yb, zb, 0.04, 0, 0), 0x9a7650);
  b.add(facePZ(xb - 0.09, yb - 0.005, zb + 0.014, 0.28, 0.21), T.chart);
  b.add(facePZ(xb + 0.155, yb - 0.005, zb + 0.014, 0.14, 0.19), T.tide);
  b.add(box(0.1, 0.03, 0.03), MAT.wet, M(xb - 0.09, yb + 0.165, zb + 0.02), 0xc9d0d4);
  b.add(box(0.06, 0.03, 0.03), MAT.wet, M(xb + 0.155, yb + 0.165, zb + 0.02), 0xc9d0d4);
  // 黄色雨衣（挂在钩上）
  const xr = x0 + 0.2, zr = -hw + 0.09;
  b.add(cyl(0.012, 0.012, 0.05, 5), MAT.wet, M(xr, y0 + 0.98, zr - 0.03, Math.PI / 2, 0, 0), 0xc9d0d4);
  const coat = cyl(0.09, 0.17, 0.62, 10); coat.scale(1, 1, 0.42);
  b.add(coat, MAT.paint, M(xr, y0 + 0.64, zr), 0xf2c230);
  b.add(sph(0.085, 8, 6), MAT.paint, M(xr, y0 + 0.98, zr, 0, 0, 0, 1, 1.1, 0.6), 0xf2c230);
  for (const s of [-1, 1]) b.add(cyl(0.035, 0.045, 0.5, 6), MAT.paint, M(xr + s * 0.13, y0 + 0.68, zr, 0, 0, s * 0.12), 0xe9b92a);
  b.add(box(0.03, 0.5, 0.012), MAT.paint, M(xr, y0 + 0.64, zr + 0.075), 0xd9a824);
  // 座椅
  b.add(box(0.36, 0.36, 0.38), MAT.paint, M(x0 + 0.86, y0 + 0.18, 0.34), 0xe8e6de);
  b.add(box(0.38, 0.06, 0.4), MAT.paint, M(x0 + 0.86, y0 + 0.39, 0.34), 0x2f6f7e);
  b.add(box(0.06, 0.36, 0.4), MAT.paint, M(x0 + 0.66, y0 + 0.56, 0.34), 0x2f6f7e);
  // 护身符与渔获照片（贴在前窗内侧）
  const fx = x1 - 0.035, fy = y1 - 0.3;
  b.add(box(0.012, 0.1, 0.065), MAT.paint, M(fx, fy, 0.5), 0xd8493a);
  b.add(box(0.014, 0.03, 0.067), MAT.wet, M(fx, fy + 0.03, 0.5), 0xd9b45a);
  b.add(cyl(0.004, 0.004, 0.1, 4), MAT.paint, M(fx, fy + 0.1, 0.5), 0xd9b45a);
  b.add(faceNX(fx, fy - 0.02, -0.5, 0.17, 0.13), T.photo1);
  b.add(faceNX(fx, fy - 0.03, -0.28, 0.17, 0.13), T.photo2);
  b.add(faceNX(fx, fy + 0.01, 0.3, 0.15, 0.11), T.photo3);
  // 地板防滑垫
  b.add(box(1.2, 0.012, 0.9), MAT.paint, M(x0 + 0.85, y0 + 0.008, 0), 0x8a9a9c);
}

/** 驾驶舱外壳 */
function cabin(b, gl, o) {
  const { x0, x1, hw, y0, y1, col = WHITE, trim = 0x2f6f9e, door = true } = o;
  const T = textures();
  const t = 0.05, yw0 = y0 + 0.86, yw1 = y1 - 0.15, xm = (x0 + x1) / 2;
  const W = col;
  const ops = {
    front: [[-hw + 0.09, -0.3, yw0, yw1], [-0.22, 0.22, yw0, yw1], [0.3, hw - 0.09, yw0, yw1]],
    aft: [[-0.4, 0.4, yw0, yw1]],
    far: [[x0 + 0.14, xm - 0.06, yw0, yw1], [xm + 0.06, x1 - 0.14, yw0, yw1]],
    near: [[x0 + 0.05, x0 + 0.74, y0 + 0.03, y1 - 0.07], [xm + 0.12, x1 - 0.14, yw0, yw1]],
  };
  wallX(b, MAT.gloss, W, x1, -hw, hw, y0, y1, t, ops.front);
  wallX(b, MAT.gloss, W, x0, -hw, hw, y0, y1, t, ops.aft);
  wallZ(b, MAT.gloss, W, -hw, x0, x1, y0, y1, t, ops.far);
  wallZ(b, MAT.gloss, W, hw, x0, x1, y0, y1, t, ops.near);
  // 玻璃
  const gl2 = (g) => gl.add(g, T.glass);
  for (const [ua, ub, ya, yb] of ops.front) gl2(quad([x1, ya, ua], [x1, ya, ub], [x1, yb, ub], [x1, yb, ua]));
  for (const [ua, ub, ya, yb] of ops.aft) gl2(quad([x0, ya, ua], [x0, ya, ub], [x0, yb, ub], [x0, yb, ua]));
  for (const [ua, ub, ya, yb] of ops.far) gl2(quad([ua, ya, -hw], [ub, ya, -hw], [ub, yb, -hw], [ua, yb, -hw]));
  for (const [ua, ub, ya, yb] of ops.near.slice(1)) gl2(quad([ua, ya, hw], [ub, ya, hw], [ub, yb, hw], [ua, yb, hw]));
  // 窗框
  const fr = 0x3d4a52;
  for (const z of [-0.26, 0.26]) b.add(box(0.06, yw1 - yw0, 0.035), MAT.paint, M(x1, (yw0 + yw1) / 2, z), fr);
  for (const x of [xm]) { b.add(box(0.035, yw1 - yw0, 0.06), MAT.paint, M(x, (yw0 + yw1) / 2, -hw), fr); b.add(box(0.035, yw1 - yw0, 0.06), MAT.paint, M(x, (yw0 + yw1) / 2, hw), fr); }
  // 腰线
  const ys = y0 + 0.78;
  b.add(box(t + 0.012, 0.07, 2 * hw + 0.012), MAT.gloss, M(x1, ys, 0), trim);
  b.add(box(t + 0.012, 0.07, 2 * hw + 0.012), MAT.gloss, M(x0, ys, 0), trim);
  b.add(box(x1 - x0, 0.07, t + 0.012), MAT.gloss, M(xm, ys, -hw), trim);
  b.add(box(x1 - x0 - 0.7, 0.07, t + 0.012), MAT.gloss, M(xm + 0.35, ys, hw), trim);
  // 敞开的舱门
  if (door) {
    const dw = 0.68, dh = y1 - y0 - 0.1, hingeX = x0 + 0.05, ang = 1.95;
    const db = new Builder();
    wallZ(db, MAT.gloss, W, 0, 0, dw, 0, dh, 0.04, [[0.08, dw - 0.08, dh * 0.5, dh - 0.1]]);
    db.add(quad([0.08, dh * 0.5, 0], [dw - 0.08, dh * 0.5, 0], [dw - 0.08, dh - 0.1, 0], [0.08, dh - 0.1, 0]), T.glass);
    db.add(box(0.03, 0.1, 0.06), MAT.wet, M(dw - 0.06, dh * 0.45, 0.03), 0xc9d0d4);
    db.add(box(dw, 0.05, 0.045), MAT.gloss, M(dw / 2, dh * 0.42, 0), trim);
    // 门绕铰链旋转：+x（门宽方向）→ 指向外侧(+z)并略向后
    b.mergeBuilder(db, M(hingeX, y0 + 0.04, hw + 0.02, 0, -ang, 0));
  }
  // 舱顶
  const ry = y1 + 0.035;
  b.add(box(x1 - x0 + 0.44, 0.07, 2 * hw + 0.3), MAT.gloss, M(xm + 0.05, ry, 0), WHITE);
  b.add(box(x1 - x0 + 0.46, 0.03, 2 * hw + 0.32), MAT.gloss, M(xm + 0.05, ry - 0.045, 0), trim);
  b.add(box(0.3, 0.02, 2 * hw + 0.26), MAT.gloss, M(x1 + 0.2, y1 - 0.01, 0, 0, 0, -0.22), trim);
  // 舱顶设备：桅杆、天线、雷达罩、号笛、探照灯、护栏
  const top = ry + 0.035;
  const mx = x1 - 0.85;
  b.add(cyl(0.022, 0.03, 1.35, 8), MAT.gloss, M(mx, top + 0.675, 0), WHITE);
  b.add(cyl(0.014, 0.014, 0.86, 6), MAT.gloss, M(mx, top + 1.0, 0, Math.PI / 2, 0, 0), WHITE);
  b.add(box(0.06, 0.07, 0.05), MAT.paint, M(mx, top + 1.0, -0.43), 0xd8493a);
  b.add(box(0.06, 0.07, 0.05), MAT.paint, M(mx, top + 1.0, 0.43), 0x3fae6a);
  b.add(sph(0.04, 6, 5), MAT.gloss, M(mx, top + 1.38, 0), 0xfff6d8);
  b.add(cyl(0.005, 0.009, 1.5, 5), MAT.paint, M(x0 + 0.3, top + 0.75, -hw + 0.1), 0x2c3539);
  b.add(cyl(0.005, 0.009, 1.1, 5), MAT.paint, M(x0 + 0.3, top + 0.55, -hw + 0.22), 0x2c3539);
  b.add(box(0.2, 0.1, 0.2), MAT.gloss, M(x1 - 0.32, top + 0.05, 0), WHITE);
  b.add(lathe([[0.0, 0.22], [0.1, 0.2], [0.17, 0.14], [0.2, 0.05], [0.2, 0.0]], 14), MAT.gloss, M(x1 - 0.32, top + 0.1, 0), WHITE);
  b.add(cyl(0.02, 0.05, 0.2, 8), MAT.wet, M(x1 - 0.05, top + 0.1, hw - 0.2, 0, 0, Math.PI / 2), 0xc9d0d4);
  b.add(cyl(0.07, 0.06, 0.1, 10), MAT.wet, M(x1 + 0.12, top + 0.09, -hw + 0.25, 0, 0, Math.PI / 2), 0xc9d0d4);
  for (const s of [-1, 1]) {
    b.add(cyl(0.012, 0.012, x1 - x0 + 0.2, 5), MAT.wet, M(xm, top + 0.13, s * (hw + 0.1), 0, 0, Math.PI / 2), 0xc9d0d4);
    for (const x of [x0 - 0.02, xm, x1 + 0.12]) b.add(cyl(0.012, 0.012, 0.13, 5), MAT.wet, M(x, top + 0.065, s * (hw + 0.1)), 0xc9d0d4);
  }
  return { mx, top, yw0, yw1 };
}

/** 船舷护舷轮胎、救生圈、缆桩、艏栏杆 */
function fittings(b, hull, o) {
  const { L, stripe, tireS = [0.2, 0.66], ringAt = null } = o;
  const black = 0x2c3336;
  for (const s of [0.2, 0.66]) for (const side of [1, -1]) {
    const p = hull.sheerPt(s, side);
    const z = p[2] + side * 0.1, y = p[1] - 0.48;
    const g = tor(0.24, 0.095, 8, 18);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { const k = Math.sin(Math.atan2(g.attributes.position.getY(i), g.attributes.position.getX(i)) * 12) > 0 ? 1 : 0.78; c[i * 3] = 0.17 * k; c[i * 3 + 1] = 0.2 * k; c[i * 3 + 2] = 0.215 * k; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    b.add(g, MAT.paint, M(p[0], y, z, 0, side > 0 ? 0 : Math.PI, 0));
    b.add(cyl(0.014, 0.014, 0.34, 5), MAT.paint, M(p[0], p[1] - 0.16, z - side * 0.02), 0xd9c9a8);
  }
  // 救生圈
  if (ringAt) {
    const g = tor(0.25, 0.062, 8, 24);
    colorBy(g, (x, y) => { const a = Math.atan2(y, x), k = Math.abs(Math.sin(a * 2)) < 0.34; return k ? 0xf7f5ef : 0xf07a2a; });
    b.add(g, MAT.gloss, M(ringAt[0], ringAt[1], ringAt[2], ringAt[3] || 0, ringAt[4] || 0, 0));
  }
  // 缆桩
  const cleat = (x, y, z) => { b.add(box(0.2, 0.03, 0.05), MAT.wet, M(x, y + 0.06, z), 0x8d9499); b.add(cyl(0.02, 0.02, 0.06, 6), MAT.wet, M(x, y + 0.03, z), 0x8d9499); };
  const bow = hull.sheerPt(0.93, 1), stern = hull.sheerPt(0.04, 1);
  cleat(bow[0] - 0.25, bow[1], 0.0); cleat(stern[0] + 0.1, stern[1], 0);
  // 艏栏杆
  for (const side of [1, -1]) {
    const a = hull.sheerPt(0.74, side), c = hull.sheerPt(0.985, side);
    b.add(pipe([new THREE.Vector3(a[0], a[1], a[2] - side * 0.04), new THREE.Vector3(a[0], a[1] + 0.3, a[2] - side * 0.04), new THREE.Vector3(c[0] - 0.2, c[1] + 0.32, c[2] * 0.5 - side * 0.03), new THREE.Vector3(c[0] - 0.05, c[1] + 0.05, c[2] * 0.2)], 0.014, 5), MAT.wet, null, 0xc9d0d4);
  }
}

/** 后甲板：遮阳铁架、冰箱、水桶、网堆、油桶、缆绳盘 */
function aftDeck(b, hull, o) {
  const { x0, hw, y0, y1, tarp = 0xbcd8e6, L } = o;
  const xa = Math.max(x0 - 2.25, -L / 2 + 0.3), ya = y1 + 0.08, k = (x0 - xa) / 2.25;
  const zA = hull.halfAt(0.1, 0.6) - 0.08;
  for (const side of [1, -1]) {
    b.add(cyl(0.02, 0.02, ya - 0.55, 6), MAT.wet, M(xa, (ya + 0.55) / 2, side * zA), 0x7f9aa0);
    b.add(cyl(0.02, 0.02, ya - y0, 6), MAT.wet, M(x0 - 0.08, (ya + y0) / 2, side * (hw + 0.08)), 0x7f9aa0);
    b.add(cyl(0.018, 0.018, x0 - 0.08 - xa, 6), MAT.wet, M((xa + x0 - 0.08) / 2, ya, side * ((zA + hw + 0.08) / 2), 0, -Math.atan2(zA - hw - 0.08, x0 - 0.08 - xa), Math.PI / 2), 0x7f9aa0);
  }
  b.add(cyl(0.018, 0.018, 2 * (hw + 0.08), 6), MAT.wet, M(xa, ya, 0, Math.PI / 2, 0, 0), 0x7f9aa0);
  b.add(cyl(0.018, 0.018, 2 * (hw + 0.08), 6), MAT.wet, M(x0 - 0.08, ya, 0, Math.PI / 2, 0, 0), 0x7f9aa0);
  // 篷布（中间略下垂）
  const tp = new THREE.PlaneGeometry(x0 - 0.02 - xa, 2 * (hw + 0.14), 6, 4); tp.rotateX(-Math.PI / 2);
  const p = tp.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.035 - 0.07 * (1 - (2 * p.getX(i) / (x0 - 0.02 - xa)) ** 2) * (1 - (2 * p.getZ(i) / (2 * (hw + 0.14))) ** 2));
  tp.computeVertexNormals();
  b.add(tp, MAT.double, M((xa + x0 - 0.02) / 2, ya + 0.03, 0), tarp);
  // 冰箱
  b.add(box(0.52, 0.32, 0.36), MAT.gloss, M(x0 - 0.95 * k, y0 + 0.16, -0.42), 0xf2f2ec);
  b.add(box(0.54, 0.06, 0.38), MAT.gloss, M(x0 - 0.95 * k, y0 + 0.35, -0.42), 0x3f78b8);
  // 水桶
  b.add(cyl(0.12, 0.095, 0.22, 10), MAT.gloss, M(x0 - 1.55 * k, y0 + 0.11, 0.5), 0x3f8fb5);
  b.add(tor(0.12, 0.012, 5, 12, Math.PI), MAT.wet, M(x0 - 1.55 * k, y0 + 0.22, 0.5, 0, 0, 0), 0xc9d0d4);
  // 网堆
  const net = sph(0.42 * Math.max(k, 0.7), 10, 6); net.scale(1.2, 0.36, 0.85);
  b.add(net, MAT.paint, M(x0 - 1.85 * k, y0 + 0.13, -0.25), 0x4f8f7a);
  for (let i = 0; i < 5; i++) b.add(sph(0.06, 6, 5), MAT.gloss, M(x0 - 2.15 * k + i * 0.16 * k, y0 + 0.26 - Math.abs(i - 2) * 0.03, -0.2 + (i % 2) * 0.2), i % 2 ? 0xf2c230 : 0xf08a3c);
  // 油桶
  b.add(cyl(0.19, 0.19, 0.52, 12), MAT.gloss, M(x0 - 0.42, y0 + 0.26, -0.5), 0x3f78b8);
  b.add(tor(0.19, 0.012, 5, 12), MAT.paint, M(x0 - 0.42, y0 + 0.36, 0, Math.PI / 2, 0, 0), 0x2f5f9e);
  // 缆绳盘
  for (let i = 0; i < 3; i++) b.add(tor(0.2 - i * 0.015, 0.03, 5, 14), MAT.paint, M(x0 - 0.5, y0 + 0.035 + i * 0.05, 0.5, Math.PI / 2, 0, 0), 0xd8573a);
}

/** 水线泡沫圈 */
function waterRing(hull) {
  const n = 24, pos = [], idx = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const s = i / n, p = hull.waterPt(s, side, 0.02);
      const w = 0.06 + 0.07 * Math.sin(s * 9 + side) ** 2;
      pos.push(p[0], 0.03, p[2] - side * 0.01, p[0], 0.03, p[2] + side * w);
    }
    for (let i = 0; i < n; i++) { const a = base + i * 2; if (side > 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xf6fbf9, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  m.layers.set(1); m.renderOrder = 3;
  return m;
}

function nameDecal(text, color = '#1f3a4a') {
  const tex = ctex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = color; g.font = `bold 40px ${FONT_SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
  return toon({ map: tex, alphaTest: true, side: THREE.DoubleSide, transparent: false, edge: 0.5 });
}

/** 缆绳（动态悬链线管） */
class Rope {
  constructor(parent, segs = 14, radial = 6, radius = 0.034) {
    this.segs = segs; this.radial = radial; this.radius = radius;
    const nv = (segs + 1) * radial;
    this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3); this.col = new Float32Array(nv * 3);
    const idx = [];
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const a = i * radial + j, b = i * radial + (j + 1) % radial, c = a + radial, d = b + radial; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    g.setIndex(idx);
    this.mesh = mesh(g, MAT.paint, { cast: true, receive: true });
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.cA = new THREE.Color(0xd8573a); this.cB = new THREE.Color(0x7c3a2c);
  }
  set(ax, ay, az, bx, by, bz, length) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1e-4;
    const sag = Math.min(Math.sqrt(Math.max(0, 3 * d * (length - d) / 8)), d * 0.45);
    const T = new THREE.Vector3(), N1 = new THREE.Vector3(), N2 = new THREE.Vector3(), P = new THREE.Vector3(), ref = new THREE.Vector3();
    const n = this.segs, pts = this._pts || (this._pts = Array.from({ length: n + 1 }, () => new THREE.Vector3()));
    const dh = Math.hypot(dx, dz), sp = dh / n;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const y = ay + dy * u - sag * 4 * u * (1 - u);
      // 靠近系船柱的一段搭在护轮坎上，不穿进坎体
      const lift = smooth(1.2 + sp, 0.7 + sp, (1 - u) * dh) * (0.29 - y);
      pts[i].set(ax + dx * u, y + (lift > 0 ? lift : 0), az + dz * u);
    }
    for (let i = 0; i <= n; i++) {
      P.copy(pts[i]);
      if (i === 0) {
        T.subVectors(pts[1], pts[0]);
        // 起始标架：选与整条缆绳方向最不平行的参考轴
        ref.set(0, 1, 0); if (Math.abs(dy / d) > 0.8) ref.set(1, 0, 0);
      } else {
        T.subVectors(pts[Math.min(n, i + 1)], pts[i - 1]);
        // 平行移动标架（避免相邻环之间扭转产生鳍状破面）
        N1.addScaledVector(T, -N1.dot(T));
      }
      T.normalize();
      if (i === 0) N1.crossVectors(T, ref).normalize(); else N1.normalize();
      N2.crossVectors(T, N1);
      const c = P.y < WATER_Y + 0.03 ? this.cB : this.cA;
      for (let j = 0; j < this.radial; j++) {
        const a = j / this.radial * TAU, ca = Math.cos(a), sa = Math.sin(a), k = (i * this.radial + j) * 3;
        const nx = ca * N1.x + sa * N2.x, ny = ca * N1.y + sa * N2.y, nz = ca * N1.z + sa * N2.z;
        this.pos[k] = P.x + nx * this.radius; this.pos[k + 1] = P.y + ny * this.radius; this.pos[k + 2] = P.z + nz * this.radius;
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
        this.col[k] = c.r; this.col[k + 1] = c.g; this.col[k + 2] = c.b;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.attributes.color.needsUpdate = true;
  }
}

export function buildBoats(scene, ctx) {
  const rng = new RNG(606);
  const T = textures();
  const hullMat = toon({ map: hullTex(), vertexColors: true, spec: 0.45, specT: 0.62, shin: 50, sheen: 0.12 });
  const flagMat = toon({ vertexColors: true, side: THREE.DoubleSide, sway: { amp: 0.09, freq: 5.0, phase: 2.0, dir: [0.8, 0.1, 0.6], osc: 0.5, gustOsc: 1.2, lean: 0.6, lift: 0.5 }, edge: 0.6 });
  const boats = [];
  const names = { A: 'はるかぜ', B: '第一汐見丸', C: '海幸丸', D: '汐見丸' };

  for (const def of BOATS) {
    const g = new THREE.Group();
    const b = new Builder(), gl = new Builder();
    const isCabin = def.kind !== 'open';
    const L = def.len, Bm = def.beam;
    const hull = makeHull({ L, B: Bm, D: 0.55, freeboard: 0.62, sheer: 0.34, rake: 0.55, stripe: def.stripe, bottom: 0x24506a, boot: 0xc9483a });
    const y0 = 0.26;
    b.add(hull.geo, hullMat);
    b.add(hull.deck(y0), MAT.paint);
    const boat = { def, group: g, hull, cleats: [], fenders: [], ph: def.phase };
    { const bc = hull.sheerPt(0.93, 1), sc = hull.sheerPt(0.04, 1); boat.cleats = [[bc[0] - 0.25, bc[1] + 0.07, 0], [sc[0] + 0.1, sc[1] + 0.07, 0]]; }
    const name = nameDecal(names[def.id]);
    b.add(hull.patch(0.66, 0.86, 0.2, 0.44, 1), name);
    b.add(hull.patch(0.66, 0.86, 0.2, 0.44, -1), name);

    if (isCabin) {
      const sport = def.kind === 'sport';
      const cx0 = sport ? -0.55 : -0.35, cx1 = sport ? 2.15 : Math.min(1.75, L / 2 - 1.2), hw = sport ? 0.9 : Math.min(0.74, Bm / 2 - 0.36), y1 = sport ? 2.12 : 1.95;
      const o = { x0: cx0, x1: cx1, hw, y0, y1, trim: def.stripe };
      const cab = cabin(b, gl, o);
      interior(b, o);
      fittings(b, hull, { L, stripe: def.stripe, ringAt: [cx0 - 0.05, y0 + 0.52, -0.45, 0, Math.PI / 2] });
      aftDeck(b, hull, { x0: cx0, hw, y0, y1, L, tarp: sport ? 0xf2efe4 : 0xbcd8e6 });
      // 舱顶小旗
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.1, 0, 0, -0.1, 0, 0.42, 0, 0, 0, 0.1, 0, 0.42, 0, 0, 0, -0.1, 0], 3));
      fg.computeVertexNormals(); setColor(fg, def.stripe === 0xd8573a ? 0xf2c230 : 0xd8493a);
      setSway(fg, (x) => x / 0.42);
      const flag = mesh(fg, flagMat, { cast: false });
      flag.position.set(cab.mx, cab.top + 1.28, 0); flag.rotation.y = -0.64; flag.customDepthMaterial = flagMat.userData.depth;
      g.add(flag);
      if (sport) {
        // 钓竿架与外伸竿、搏鱼椅
        const ya = y1 + 0.12;
        for (let i = 0; i < 6; i++) { const z = -0.6 + i * 0.24; b.add(cyl(0.03, 0.03, 0.34, 6), MAT.wet, M(cx0 - 0.25, ya + 0.12, z, 0, 0, 0.9), 0xc9d0d4); b.add(cyl(0.008, 0.008, 1.3, 4), MAT.paint, M(cx0 - 0.85, ya + 0.52, z, 0, 0, 0.9), 0x2c3539); }
        for (const s of [-1, 1]) b.add(cyl(0.012, 0.02, 3.0, 5), MAT.gloss, M(cx0 + 0.2, y1 + 0.5, s * (hw + 0.75), s * 0.75, 0, 0.5), WHITE);
        b.add(cyl(0.09, 0.12, 0.5, 10), MAT.wet, M(cx0 - 1.1, y0 + 0.25, 0), 0xc9d0d4);
        b.add(box(0.46, 0.1, 0.46), MAT.paint, M(cx0 - 1.1, y0 + 0.55, 0), 0x2f6f7e);
        b.add(box(0.1, 0.5, 0.46), MAT.paint, M(cx0 - 1.34, y0 + 0.8, 0), 0x2f6f7e);
        b.add(box(0.4, 0.06, 0.08), MAT.paint, M(cx0 - 1.1, y0 + 0.82, 0.26), 0x2f6f7e); b.add(box(0.4, 0.06, 0.08), MAT.paint, M(cx0 - 1.1, y0 + 0.82, -0.26), 0x2f6f7e);
      }
      // 驾驶舱顶棚水光 + 透过舷窗的光柱
      const cg = new THREE.PlaneGeometry(cx1 - cx0 - 0.1, 2 * hw - 0.1); cg.rotateX(Math.PI / 2);
      const cm = new THREE.Mesh(cg, ctx.causticMat.clone());
      cm.material.uniforms.uTime = U.uTime; cm.material.uniforms.uOp = { value: 0.5 };
      cm.position.set((cx0 + cx1) / 2, y1 - 0.02, 0); cm.layers.set(1); cm.renderOrder = 5; g.add(cm);
      const LD = [0.657, -0.669, -0.345];
      const sx = cx0 + 0.6, sy = y0 + 1.3, sz = hw - 0.05;
      const k = (y) => (y - y0) / -LD[1];
      const s0 = k(sy), s1 = k(sy - 0.6);
      const pA = [[sx, sy, sz], [sx + 0.8, sy, sz], [sx + 0.8, sy - 0.6, sz], [sx, sy - 0.6, sz]];
      const pB = pA.map(([x, y, z]) => [x + LD[0] * k(y), y0 + 0.01, z + LD[2] * k(y)]);
      const sp = [], at = [];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; sp.push(...pA[i], ...pA[j], ...pB[j], ...pA[i], ...pB[j], ...pB[i]); at.push(0, 0, 1, 0, 1, 1); }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aT', new THREE.Float32BufferAttribute(at, 1));
      const sm = new THREE.Mesh(sg, ctx.shaftMat.clone());
      sm.material.uniforms.uTime = U.uTime; sm.material.uniforms.uOp = { value: 0.11 };
      sm.material.uniforms.uCloudTex = U.uCloudTex; sm.material.uniforms.uCloud = U.uCloud; sm.material.uniforms.uBand = U.uBand; sm.material.uniforms.uSunDirW = U.uSunDirW; sm.material.uniforms.uDim = U.uDim;
      sm.layers.set(1); sm.renderOrder = 6; g.add(sm);
    } else {
      // 小型敞舱渔船
      fittings(b, hull, { L, stripe: def.stripe, ringAt: [0.9, y0 + 0.3, -0.55, 0, 0, 0] });
      // 艏部小舱（升高甲板）
      const bw = hull.halfAt(0.8, y0) - 0.1;
      b.add(box(1.2, 0.3, 2 * bw * 0.9), MAT.gloss, M(1.75, y0 + 0.15, 0), WHITE);
      b.add(box(1.24, 0.04, 2 * bw * 0.9 + 0.04), MAT.gloss, M(1.75, y0 + 0.32, 0), def.stripe);
      b.add(box(0.4, 0.03, 0.4), MAT.paint, M(1.6, y0 + 0.35, 0), 0x8a9a9c);
      // 横坐板
      for (const x of [-1.6, -0.2]) b.add(box(0.3, 0.05, 2 * hull.halfAt((x + L / 2) / L, y0) - 0.12), MAT.paint, M(x, y0 + 0.3, 0), 0x9a7650);
      // 舷外机
      b.add(box(0.3, 0.42, 0.34), MAT.gloss, M(-L / 2 - 0.1, y0 + 0.5, 0), 0x2c3539);
      b.add(box(0.26, 0.08, 0.3), MAT.gloss, M(-L / 2 - 0.1, y0 + 0.75, 0), WHITE);
      b.add(cyl(0.04, 0.04, 0.9, 6), MAT.paint, M(-L / 2 - 0.12, y0 - 0.05, 0), 0x2c3539);
      b.add(cyl(0.012, 0.012, 0.7, 5), MAT.paint, M(-L / 2 + 0.3, y0 + 0.55, 0.05, 0, 0, 1.2), 0x2c3539);
      // 遮阳铁架 + 篷布
      const ya = 1.95;
      for (const side of [1, -1]) for (const x of [-1.9, 0.3]) b.add(cyl(0.02, 0.02, ya - 0.6, 6), MAT.wet, M(x, (ya + 0.6) / 2, side * (hull.halfAt((x + L / 2) / L, 0.6) - 0.06)), 0x7f9aa0);
      for (const side of [1, -1]) b.add(cyl(0.018, 0.018, 2.2, 6), MAT.wet, M(-0.8, ya, side * 0.82, 0, 0, Math.PI / 2), 0x7f9aa0);
      for (const x of [-1.9, 0.3]) b.add(cyl(0.018, 0.018, 1.64, 6), MAT.wet, M(x, ya, 0, Math.PI / 2, 0, 0), 0x7f9aa0);
      const tp = new THREE.PlaneGeometry(2.36, 1.8, 6, 4); tp.rotateX(-Math.PI / 2);
      const p = tp.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, 0.03 - 0.08 * (1 - (p.getX(i) / 1.18) ** 2) * (1 - (p.getZ(i) / 0.9) ** 2));
      tp.computeVertexNormals();
      b.add(tp, MAT.double, M(-0.8, ya + 0.03, 0), 0xf2efe4);
      // 小桅杆 + 雷达罩 + 航行灯
      b.add(cyl(0.02, 0.026, 1.0, 6), MAT.gloss, M(0.3, ya + 0.5, 0), WHITE);
      b.add(cyl(0.012, 0.012, 0.6, 5), MAT.gloss, M(0.3, ya + 0.8, 0, Math.PI / 2, 0, 0), WHITE);
      b.add(box(0.05, 0.06, 0.04), MAT.paint, M(0.3, ya + 0.8, -0.3), 0xd8493a); b.add(box(0.05, 0.06, 0.04), MAT.paint, M(0.3, ya + 0.8, 0.3), 0x3fae6a);
      b.add(lathe([[0.0, 0.16], [0.08, 0.15], [0.13, 0.1], [0.15, 0.03], [0.15, 0.0]], 12), MAT.gloss, M(0.3, ya + 0.08, 0), WHITE);
      b.add(cyl(0.005, 0.008, 1.1, 4), MAT.paint, M(-1.9, ya + 0.55, 0.8), 0x2c3539);
      // 渔网、浮球、冰箱、鱼箱
      const net = sph(0.5, 10, 6); net.scale(1.3, 0.34, 0.9);
      b.add(net, MAT.paint, M(-0.9, y0 + 0.14, 0.1), 0x4f8f7a);
      for (let i = 0; i < 7; i++) b.add(sph(0.06, 6, 5), MAT.gloss, M(-1.4 + i * 0.17, y0 + 0.27 - Math.abs(i - 3) * 0.03, 0.1 + (i % 2) * 0.26 - 0.1), i % 2 ? 0xf2c230 : 0xf08a3c);
      b.add(box(0.5, 0.3, 0.34), MAT.gloss, M(0.55, y0 + 0.15, 0.35), 0x3f8fb5);
      b.add(box(0.52, 0.05, 0.36), MAT.gloss, M(0.55, y0 + 0.32, 0.35), WHITE);
      b.add(box(0.56, 0.24, 0.38), MAT.paint, M(0.6, y0 + 0.12, -0.4), 0xf2f2ec);
      for (let i = 0; i < 4; i++) { const f = sph(0.12, 8, 5); f.scale(1.5, 0.3, 0.5); b.add(f, MAT.gloss, M(0.6 + (i % 2) * 0.14 - 0.07, y0 + 0.25, -0.5 + i * 0.07), 0xa9c8d8); }
      b.add(cyl(0.11, 0.09, 0.2, 10), MAT.gloss, M(-1.7, y0 + 0.1, -0.5), 0xf08a3c);
      // 钓竿
      b.add(cyl(0.008, 0.012, 1.7, 4), MAT.paint, M(-1.5, y0 + 0.95, 0.62, 0.3, 0, 0.35), 0x2c3539);
      b.add(cyl(0.008, 0.012, 1.5, 4), MAT.paint, M(-1.2, y0 + 0.9, -0.6, -0.25, 0, 0.5), 0x8a6a4c);
    }

    // 船首护舷（偶尔轻碰岸壁）
    for (const side of [1, -1]) {
      const fb = new Builder();
      const g2 = tor(0.22, 0.09, 8, 16);
      const c = new Float32Array(g2.attributes.position.count * 3);
      for (let i = 0; i < g2.attributes.position.count; i++) { const k = Math.sin(Math.atan2(g2.attributes.position.getY(i), g2.attributes.position.getX(i)) * 10) > 0 ? 1 : 0.78; c[i * 3] = 0.17 * k; c[i * 3 + 1] = 0.2 * k; c[i * 3 + 2] = 0.215 * k; }
      g2.setAttribute('color', new THREE.BufferAttribute(c, 3));
      fb.add(g2, MAT.paint, M(0, -0.52, 0, 0, Math.PI / 2, 0));
      fb.add(cyl(0.014, 0.014, 0.36, 5), MAT.paint, M(0, -0.16, 0), 0xd9c9a8);
      const fg = new THREE.Group();
      fb.build(fg);
      const bp = hull.sheerPt(0.985, side);
      fg.position.set(bp[0] + 0.12, bp[1], side * 0.28);
      g.add(fg); boat.fenders.push(fg);
    }

    b.build(g);
    const glass = gl.build(g, { cast: false, receive: false, layer: 1 });
    for (const m of glass) m.renderOrder = 4;
    const ring = waterRing(hull); g.add(ring);
    scene.add(g);
    boats.push(boat);
  }

  // ---- 缆绳 ----
  const ropes = [];
  const bol = BOLLARDS;
  const attach = (boat, which, bolIdx, slack) => {
    const r = new Rope(scene, which === 1 ? 20 : 14, 6, 0.036);
    const bp = bol[bolIdx];
    let cl = boat.cleats[which];
    if (which === 1) {
      // 艉缆：从靠系船柱一侧的艉角出缆，沿船舷外侧走，不穿过船体
      const side = Math.sign(bp.z - boat.def.z) || 1;
      const sc = boat.hull.sheerPt(0.04, side);
      cl = [sc[0] + 0.1, sc[1] + 0.07, sc[2] + side * 0.06];
    }
    const d0 = Math.hypot(bp.x - (boat.def.x + cl[0]), 0.42 - (WATER_Y + cl[1]), bp.z - (boat.def.z + cl[2]));
    ropes.push({ r, boat, cl: new THREE.Vector3(...cl), bx: bp.x, by: 0.4, bz: bp.z, len: d0 * slack });
  };
  attach(boats[0], 0, 0, 1.05); attach(boats[0], 1, 0, 1.07);
  attach(boats[1], 0, 1, 1.05); attach(boats[1], 1, 1, 1.07);
  attach(boats[2], 0, 2, 1.05); attach(boats[2], 1, 2, 1.07);
  attach(boats[3], 0, 3, 1.05); attach(boats[3], 1, 2, 1.07);

  const v = new THREE.Vector3();
  const out = { boats, ropes, list: boats };
  out.update = (st, t, dt) => {
    const tau = st.tau;
    for (let i = 0; i < boats.length; i++) {
      const bt = boats[i], d = bt.def, g = bt.group;
      const ph = bt.ph;
      const gk = gustAt(d.x, d.z, st.gustT, WIND.speed, WIND.dx, WIND.dz) * (st.gustAmp || 0);
      const wk = wakeEnv('boat' + d.id, d.x, d.z, tau);
      const amp = 1 + gk * 1.3 + wk * 2.2;
      let x = d.x, z = d.z, yaw = 0, speed = 0, turn = 0, cast = 0;
      if (d.id === 'D') {
        const p = boatTrip(tau), p2 = boatTrip(tau + 0.5);
        x = p.x; z = p.z; yaw = -p.th; speed = p.speed; cast = castOff(tau);
        let dth = (p2.th - p.th); if (dth > Math.PI) dth -= TAU; if (dth < -Math.PI) dth += TAU;
        turn = clamp(dth / 0.5, -1.2, 1.2);
        // 靠泊时缓慢对准
      }
      const heave = 0.035 * Math.sin(t * 0.9 + ph) * amp + 0.02 * Math.sin(t * 1.7 + ph * 2);
      const roll = (0.035 * Math.sin(t * 0.75 + ph * 1.3) + 0.018 * Math.sin(t * 1.9 + ph)) * amp + turn * 0.07;
      const pitch = 0.016 * Math.sin(t * 1.05 + ph * 0.7) * amp + Math.min(speed, 2.2) * 0.014;
      const drift = 0.05 * Math.sin(t * 0.33 + ph) * amp;
      g.position.set(x - Math.cos(yaw) * 0 + drift * Math.cos(yaw), WATER_Y + heave, z + drift * Math.sin(yaw));
      g.rotation.set(roll, yaw, pitch, 'YXZ');
      g.userData.cast = cast; g.userData.speed = speed; g.userData.x = x; g.userData.z = z;
      // 船首护舷轻碰岸壁
      for (let k = 0; k < bt.fenders.length; k++) {
        const f = bt.fenders[k];
        const bump = Math.max(0, Math.sin(t * 0.8 + ph + k * 1.3)) ** 6;
        f.rotation.z = 0.05 * Math.sin(t * 1.3 + ph + k) + bump * 0.1 * (cast > 0.5 ? 0 : 1);
        f.position.x = (bt.hull.sheerPt(0.985, k ? -1 : 1)[0]) + 0.1 + bump * 0.05;
      }
      g.updateMatrixWorld(true);
    }
    for (const rp of ropes) {
      const g = rp.boat.group;
      v.copy(rp.cl).applyMatrix4(g.matrixWorld);
      const cast = g.userData.cast || 0;
      if (cast >= 0.985) { rp.r.mesh.visible = false; continue; }
      rp.r.mesh.visible = true;
      const bx = lerp(rp.bx, v.x, cast), by = lerp(rp.by, v.y + 0.05, cast), bz = lerp(rp.bz, v.z, cast);
      rp.r.set(v.x, v.y + 0.06, v.z, bx, by, bz, rp.len * (1 - cast * 0.85));
    }
  };
  out.attachDrips = (addDrip) => {
    for (const bt of boats) {
      const d = bt.def;
      for (const s of [0.15, 0.4, 0.62, 0.85]) {
        const p = bt.hull.sheerPt(s, 1);
        addDrip(d.x + p[0], WATER_Y + p[1] - 0.02, d.z + p[2] + 0.02, 2.4 + rng.next() * 3, rng.next() * 5, WATER_Y, 0.03);
      }
    }
  };
  return out;
}
