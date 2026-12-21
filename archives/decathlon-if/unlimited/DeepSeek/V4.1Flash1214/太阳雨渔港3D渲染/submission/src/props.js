import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, sstep, smooth01, mulberry32, canvasTexture, makeCanvas, toon, basic, glassMaterial,
  addBox, addCyl, addSphere, addGroup, addEdges, addOutline, mergeGeos, xform, tubeFromPoints,
  ctext, grunge, roundRect, PALETTE, ropeTwistTexture,
} from './utils.js';
import { buildFishBox, buildCrate } from './buildings.js';
import { addPuddle, buildQuaySplash } from './puddle.js';

const FONT_JP = '"Yu Gothic", "Yu Gothic UI", "Meiryo", "MS Gothic", sans-serif';
const FONT_SERIF = '"Yu Mincho", "Yu Gothic", "Mincho", serif';
const TOP = 1.2;

/* ================================================================== textures */
function hazardTexture(seed = 3) {
  return canvasTexture(1024, 96, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#e6bf46'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2c3537';
    for (let x = -h; x < w + h; x += 74) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 36, 0); ctx.lineTo(x + 36 + h, h); ctx.lineTo(x + h, h); ctx.closePath(); ctx.fill();
    }
    // wear: concrete showing through
    for (let i = 0; i < 130; i++) {
      const x = rng() * w, y = rng() * h, r = 3 + rng() * 18;
      ctx.fillStyle = rng() < 0.6 ? 'rgba(198,208,203,0.85)' : 'rgba(120,138,136,0.5)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, rng() * 0.5, 0, TAU); ctx.fill();
    }
    // shadow edge & wet sheen
    ctx.fillStyle = 'rgba(255,255,250,0.22)'; ctx.fillRect(0, 5, w, 8);
    ctx.fillStyle = 'rgba(30,48,52,0.35)'; ctx.fillRect(0, h - 10, w, 10);
  }, { aniso: 8 });
}

function brushedMetalTexture(seed = 1, base = '#c7d0d3') {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = rng() * h;
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(90,108,112,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(rng() * w, y); ctx.lineTo(rng() * w, y + (rng() - 0.5) * 3); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const x = rng() * w, y = rng() * h, r = 20 + rng() * 40;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.26)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    grunge(ctx, w, h, rng, 30, ['rgba(70,90,96,0.08)', 'rgba(255,255,255,0.1)'], 12);
  }, { aniso: 8 });
}

function stickerTexture(lines, bg = '#e9e1c8', fg = '#345a62', border = '#345a62') {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; roundRect(ctx, 8, 8, w - 16, h - 16, 22); ctx.fill();
    ctx.strokeStyle = border; ctx.lineWidth = 8; roundRect(ctx, 16, 16, w - 32, h - 32, 16); ctx.stroke();
    lines.forEach((ln, i) => {
      const arr = Array.isArray(ln) ? ln : [ln];
      ctext(ctx, arr[0], w / 2, h / 2 + (i - (lines.length - 1) / 2) * 54, arr[1] || `800 42px ${FONT_JP}`, arr[2] || fg);
    });
  });
}

function netTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // diamond mesh with knots
    ctx.lineCap = 'round';
    for (let i = -h; i < w + h; i += 22) {
      ctx.strokeStyle = 'rgba(38,92,94,0.95)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + h, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,186,174,0.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(i + 1, 0); ctx.lineTo(i + h + 1, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 22) for (let x = 0; x < w; x += 22) {
      ctx.fillStyle = 'rgba(22,66,70,0.95)'; ctx.beginPath(); ctx.arc(x + ((Math.floor(y / 22) % 2) ? 11 : 0), y, 4.2, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(150,208,190,0.5)'; ctx.beginPath(); ctx.arc(x + ((Math.floor(y / 22) % 2) ? 11 : 0) - 1, y - 1, 1.6, 0, TAU); ctx.fill();
    }
    // torn holes & frays
    const rng = mulberry32(44);
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 12 + rng() * 18, 8 + rng() * 14, rng() * 3, 0, TAU); ctx.fill(); ctx.restore();
    }
  }, { repeat: [4, 2], aniso: 4 });
}

function windSockTexture() {
  return canvasTexture(512, 64, (ctx, w, h) => {
    const rng = mulberry32(77);
    const cols = ['#e9783f', '#f2ecd8', '#e9783f', '#f2ecd8', '#e9783f'];
    const seg = w / cols.length;
    cols.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * seg, 0, seg + 1, h); });
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(120,92,64,0.15)' : 'rgba(255,255,248,0.18)';
      ctx.fillRect(rng() * w, rng() * h, 6 + rng() * 28, 2 + rng() * 5);
    }
    ctx.fillStyle = 'rgba(70,60,44,0.25)'; ctx.fillRect(0, h - 7, w, 7);
  }, { aniso: 4 });
}

function vendingFrontTexture() {
  return canvasTexture(512, 1024, (ctx, w, h) => {
    const rng = mulberry32(808);
    // body
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#dfe9e6'); bg.addColorStop(0.5, '#f2f5ef'); bg.addColorStop(1, '#cbd9d6');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3b6168'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, w - 12, h - 12);
    // top lightbox (bright)
    const lb = ctx.createLinearGradient(0, 24, 0, 176);
    lb.addColorStop(0, '#fffdf0'); lb.addColorStop(0.5, '#f4f8e6'); lb.addColorStop(1, '#d8ecd8');
    ctx.fillStyle = lb; roundRect(ctx, 26, 24, w - 52, 154, 16); ctx.fill();
    ctx.strokeStyle = '#3c656c'; ctx.lineWidth = 7; roundRect(ctx, 26, 24, w - 52, 154, 16); ctx.stroke();
    // logo: sun over waves
    ctx.save(); ctx.translate(92, 100);
    ctx.fillStyle = '#e9823f'; ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#e9823f'; ctx.lineWidth = 6;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 46, Math.sin(a) * 46); ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 58); ctx.stroke(); }
    ctx.fillStyle = '#4e9a9e'; ctx.beginPath(); ctx.moveTo(-64, 30); ctx.quadraticCurveTo(-40, 12, -12, 30); ctx.quadraticCurveTo(18, 48, 48, 28); ctx.lineTo(48, 46); ctx.lineTo(-64, 46); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctext(ctx, '潮風ドリンク', 332, 78, `900 52px ${FONT_SERIF}`, '#2f5960');
    ctext(ctx, 'SHIOKAZE  DRINK', 332, 130, `700 26px Georgia, serif`, '#4d7c7e');
    ctext(ctx, 'つめた〜い', w - 96, 158, `700 20px ${FONT_JP}`, '#c45c48');
    // display window
    ctx.fillStyle = '#24454d'; roundRect(ctx, 34, 198, w - 68, 454, 12); ctx.fill();
    ctx.strokeStyle = '#345c64'; ctx.lineWidth = 9; roundRect(ctx, 34, 198, w - 68, 454, 12); ctx.stroke();
    const cols = ['#d85745', '#e8953f', '#e8c548', '#5fae72', '#4f97b8', '#6d79b6', '#e2e2d4', '#d46a8a'];
    const shelves = [346, 488, 630];
    shelves.forEach((sy, row) => {
      // shelf
      ctx.fillStyle = 'rgba(190,224,220,0.3)'; ctx.fillRect(48, sy, w - 96, 7);
      for (let i = 0; i < 8; i++) {
        const bx = 74 + i * 52;
        const c = cols[(i * 3 + row * 2) % cols.length];
        const canH = 52 + (i % 3) * 9;
        const by = sy - canH - 4;
        // can / bottle
        ctx.fillStyle = c; roundRect(ctx, bx - 16, by, 32, canH, 8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.fillRect(bx - 11, by + 6, 5, canH - 12);
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(bx - 13, by + canH * 0.36, 26, canH * 0.26);
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(bx, by + canH * 0.49, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d8ddd4'; ctx.fillRect(bx - 14, by, 28, 5);
        // price button
        const hot = (i === 3 && row === 0) || (i === 5 && row === 2);
        ctx.fillStyle = hot ? '#c95245' : '#f3ecd6'; roundRect(ctx, bx - 15, sy + 12, 30, 17, 4); ctx.fill();
        ctext(ctx, hot ? '130' : (i % 2 ? '120' : '140'), bx, sy + 21, '700 13px Arial', hot ? '#fff' : '#3b5c60');
        if (hot) { ctx.fillStyle = '#e9e3c8'; ctx.save(); ctx.translate(bx, by - 8); ctx.rotate(-0.12); ctx.fillRect(-21, -10, 42, 17); ctx.restore(); ctext(ctx, 'SOLD OUT', bx, by - 8, '700 11px Arial', '#b44a3d', 'center'); }
      }
    });
    // glass highlight
    ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(70, 202); ctx.lineTo(150, 202); ctx.lineTo(70, 520); ctx.closePath(); ctx.fill();
    ctx.restore();
    // control panel
    ctx.fillStyle = '#d5e0dc'; roundRect(ctx, 42, 670, w - 84, 150, 10); ctx.fill();
    ctx.strokeStyle = '#739293'; ctx.lineWidth = 4; roundRect(ctx, 42, 670, w - 84, 150, 10); ctx.stroke();
    // digital display
    ctx.fillStyle = '#1b2d30'; roundRect(ctx, 62, 690, 150, 46, 6); ctx.fill();
    ctext(ctx, '¥ 130', 137, 712, '700 30px "Consolas", monospace', '#ff9d4f');
    // coin slot / bill slot
    ctx.fillStyle = '#36575e'; roundRect(ctx, 246, 688, 70, 52, 6); ctx.fill();
    ctx.fillStyle = '#111f22'; ctx.fillRect(276, 696, 8, 34);
    ctx.fillStyle = '#c9d4d0'; roundRect(ctx, 344, 692, 96, 20, 4); ctx.fill();
    ctx.fillStyle = '#263c42'; ctx.fillRect(352, 699, 80, 5);
    // buttons rows
    const bcols = ['#e46f4c', '#e8b64c', '#5fa877', '#4f96b5', '#e9e4cf', '#e46f4c', '#5fa877', '#4f96b5'];
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = bcols[i]; roundRect(ctx, 62 + i * 48, 760, 34, 24, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(40,62,66,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    }
    // coin return lever
    ctx.fillStyle = '#4a6b6e'; roundRect(ctx, 358, 752, 70, 34, 8); ctx.fill();
    ctext(ctx, '返却', 393, 769, `700 18px ${FONT_JP}`, '#eef0e2');
    // pickup flap
    ctx.fillStyle = '#2e4b52'; roundRect(ctx, 56, 838, w - 112, 132, 12); ctx.fill();
    ctx.strokeStyle = '#5f8183'; ctx.lineWidth = 5; roundRect(ctx, 64, 846, w - 128, 116, 8); ctx.stroke();
    ctext(ctx, '取 出 口', w / 2, 886, `800 36px ${FONT_JP}`, '#d7e4de');
    ctext(ctx, 'PUSH  ·  あたたかい / つめた〜い', w / 2, 928, `600 18px ${FONT_JP}`, '#9db9b8');
    // bottom strip
    ctx.fillStyle = '#466d72'; ctx.fillRect(0, 980, w, 44);
    ctext(ctx, '潮見飲料  ·  SHIOMI BEVERAGE', w / 2, 1002, `700 20px Georgia, ${FONT_JP}`, 'rgba(238,240,226,0.85)');
    // rust & grime
    for (let i = 0; i < 10; i++) {
      const x = rng() < 0.5 ? 10 + rng() * 30 : w - 10 - rng() * 30, y = h * 0.5 + rng() * h * 0.5, len = 30 + rng() * 130;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, 'rgba(150,84,42,0.55)'); g.addColorStop(1, 'rgba(150,84,42,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 5 + rng() * 8, len);
    }
    grunge(ctx, w, h, rng, 50, ['rgba(80,100,96,0.07)', 'rgba(255,255,250,0.08)'], 14);
  }, { aniso: 8 });
}

function rustSheetTexture(seed = 12) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#9c8b74'; ctx.fillRect(0, 0, w, h);
    // corrugation ribs
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = 'rgba(50,54,52,0.35)'; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = 'rgba(255,246,224,0.26)'; ctx.fillRect(x + 4, 0, 3, h);
    }
    for (let i = 0; i < 24; i++) {
      const x = rng() * w, y = rng() * h, r = 14 + rng() * 55;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(156,82,40,0.85)'); g.addColorStop(0.55, 'rgba(172,100,48,0.45)'); g.addColorStop(1, 'rgba(170,100,50,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.75, 0.2, 0, TAU); ctx.fill();
    }
    // rust holes
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(42,44,40,0.85)'; ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 5 + rng() * 9, 3 + rng() * 5, 0.4, 0, TAU); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(236,228,206,0.25)'; ctx.fillRect(0, 0, w, 10);
    grunge(ctx, w, h, rng, 40, ['rgba(60,54,44,0.15)', 'rgba(255,238,206,0.1)'], 16);
  }, { aniso: 8 });
}

function harborSignTexture() {
  return canvasTexture(1024, 640, (ctx, w, h) => {
    const rng = mulberry32(909);
    // weathered board
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#eee8d5'); bg.addColorStop(0.6, '#e3dcc5'); bg.addColorStop(1, '#d2c8ab');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // subtle wood grain & panel lines
    for (let i = 0; i < 30; i++) {
      ctx.strokeStyle = 'rgba(112,94,66,0.14)'; ctx.lineWidth = 1 + (i % 3);
      const y = rng() * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + 8, w * 0.7, y - 8, w, y + 3); ctx.stroke();
    }
    // border
    ctx.strokeStyle = '#315b63'; ctx.lineWidth = 18; ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.strokeStyle = 'rgba(238,232,212,0.5)'; ctx.lineWidth = 6; ctx.strokeRect(38, 38, w - 76, h - 76);
    // top emblem waves
    ctx.save(); ctx.translate(120, 118);
    ctx.fillStyle = '#3e7f8c';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(0, k * 22, 46 - k * 6, Math.PI * 1.1, Math.PI * 1.9); ctx.lineWidth = 12; ctx.strokeStyle = '#3e7f8c'; ctx.stroke(); }
    ctx.fillStyle = '#dd7b45'; ctx.beginPath(); ctx.arc(8, 64, 20, 0, TAU); ctx.fill();
    ctx.restore();
    // main harbor name
    ctext(ctx, '潮 見 漁 港', w / 2 + 56, 178, `900 150px ${FONT_SERIF}`, '#274e58');
    ctext(ctx, 'SHIOMI FISHING HARBOR', w / 2 + 30, 282, `700 40px Georgia, ${FONT_SERIF}`, '#426c72');
    // divider
    ctx.strokeStyle = 'rgba(46,86,94,0.65)'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(90, 326); ctx.lineTo(w - 90, 326); ctx.stroke();
    // warning triangle
    ctx.save(); ctx.translate(176, 456);
    ctx.fillStyle = '#c8523f';
    ctx.beginPath(); ctx.moveTo(0, -88); ctx.lineTo(88, 68); ctx.lineTo(-88, 68); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2ecd8';
    ctx.beginPath(); ctx.moveTo(0, -54); ctx.lineTo(56, 46); ctx.lineTo(-56, 46); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8523f';
    ctx.beginPath(); ctx.moveTo(-10, -16); ctx.lineTo(10, -16); ctx.lineTo(6, 18); ctx.lineTo(-6, 18); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 34, 8, 0, TAU); ctx.fill();
    ctx.restore();
    ctext(ctx, '注 意 落 水', 660, 432, `900 108px ${FONT_JP}`, '#c14e3c');
    ctext(ctx, 'DANGER  ·  DEEP WATER  ·  NO SWIMMING', 660, 520, `700 30px Georgia, sans-serif`, '#9f4b40');
    ctext(ctx, '潮見町 ・ 潮見漁業協同組合', 660, 574, `700 30px ${FONT_JP}`, '#5b7374');
    // peeling paint & rust
    for (let i = 0; i < 160; i++) {
      const x = rng() * w, y = rng() * h, r = 4 + rng() * 26;
      ctx.fillStyle = rng() < 0.55 ? 'rgba(190,199,190,0.72)' : 'rgba(140,160,154,0.5)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.35 + rng() * 0.5), rng() * 3, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = rng() * w, y = rng() * h * 0.4, len = 50 + rng() * 170;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, 'rgba(152,86,44,0.6)'); g.addColorStop(1, 'rgba(152,86,44,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 5 + rng() * 7, len);
    }
    // nails
    for (const [nx, ny] of [[52, 52], [w - 52, 52], [52, h - 52], [w - 52, h - 52], [52, h / 2], [w - 52, h / 2]]) {
      ctx.fillStyle = 'rgba(74,60,44,0.8)'; ctx.beginPath(); ctx.arc(nx, ny, 10, 0, TAU); ctx.fill();
      const g = ctx.createLinearGradient(0, ny, 0, ny + 60); g.addColorStop(0, 'rgba(148,82,42,0.5)'); g.addColorStop(1, 'rgba(148,82,42,0)');
      ctx.fillStyle = g; ctx.fillRect(nx - 4, ny, 8, 60);
    }
  }, { aniso: 8 });
}

function rampTexture() {
  return canvasTexture(256, 512, (ctx, w, h) => {
    const rng = mulberry32(303);
    ctx.fillStyle = '#aab9b4'; ctx.fillRect(0, 0, w, h);
    // top = damp lighter, bottom (waterline) darker algae
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(214,222,216,0.35)'); g.addColorStop(0.55, 'rgba(130,156,150,0.25)'); g.addColorStop(0.8, 'rgba(62,104,92,0.6)'); g.addColorStop(1, 'rgba(28,72,78,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // concrete aggregate
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(78,102,102,0.22)' : 'rgba(238,244,236,0.24)';
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 1 + rng() * 3);
    }
    // grooves along slope
    for (const x of [w * 0.32, w * 0.68]) {
      ctx.fillStyle = 'rgba(58,84,86,0.55)'; ctx.fillRect(x - 9, 0, 18, h);
      ctx.fillStyle = 'rgba(210,224,218,0.35)'; ctx.fillRect(x + 9, 0, 4, h);
      ctx.fillStyle = 'rgba(28,52,58,0.4)'; ctx.fillRect(x - 3, 0, 6, h);
    }
    // joints
    ctx.strokeStyle = 'rgba(54,80,82,0.5)'; ctx.lineWidth = 5;
    for (const y of [h * 0.28, h * 0.55, h * 0.8]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // wet shine stripe
    const sg = ctx.createLinearGradient(w * 0.2, 0, w * 0.6, 0);
    sg.addColorStop(0, 'rgba(232,250,244,0)'); sg.addColorStop(0.5, 'rgba(232,250,244,0.28)'); sg.addColorStop(1, 'rgba(232,250,244,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    // algae streaks
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(66,118,86,0.35)';
      ctx.fillRect(rng() * w, h * 0.55 + rng() * h * 0.35, 4 + rng() * 14, 8 + rng() * 30);
    }
  }, { aniso: 8 });
}

function skiffWoodTexture(seed = 6) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#b08a5e'; ctx.fillRect(0, 0, w, h);
    // planks along u (x)
    for (let i = 0; i < 7; i++) {
      const y = i * (h / 7);
      ctx.fillStyle = i % 2 ? 'rgba(236,214,176,0.2)' : 'rgba(84,62,40,0.14)';
      ctx.fillRect(0, y, w, h / 7);
      ctx.fillStyle = 'rgba(74,54,36,0.65)'; ctx.fillRect(0, y, w, 5);
      ctx.fillStyle = 'rgba(238,220,184,0.35)'; ctx.fillRect(0, y + 5, w, 2);
    }
    // grain
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(86,62,40,0.25)' : 'rgba(244,228,194,0.22)';
      ctx.lineWidth = 1 + rng() * 1.5;
      const y = rng() * h, x = rng() * w, len = 30 + rng() * 120;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + len * 0.3, y + 4, x + len * 0.7, y - 4, x + len, y + 1); ctx.stroke();
    }
    // faded blue paint remnants
    ctx.fillStyle = 'rgba(76,132,148,0.55)'; ctx.fillRect(0, 18, w, 26); ctx.fillRect(0, h - 44, w, 26);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = 'rgba(176,138,94,0.85)';
      ctx.beginPath(); ctx.ellipse(rng() * w, 18 + rng() * 26, 4 + rng() * 16, 3 + rng() * 8, rng() * 3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(rng() * w, h - 44 + rng() * 26, 4 + rng() * 16, 3 + rng() * 8, rng() * 3, 0, TAU); ctx.fill();
    }
    // nails & seams
    for (let x = 40; x < w; x += 86) for (let y = 20; y < h; y += 36) {
      ctx.fillStyle = 'rgba(60,46,34,0.75)'; ctx.beginPath(); ctx.arc(x + (y % 72 ? 8 : -8), y, 4, 0, TAU); ctx.fill();
    }
    // water stain
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(70,106,102,0.35)'); g.addColorStop(0.12, 'rgba(70,106,102,0)'); g.addColorStop(0.86, 'rgba(70,106,102,0)'); g.addColorStop(1, 'rgba(70,106,102,0.35)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    grunge(ctx, w, h, rng, 60, ['rgba(60,48,36,0.12)', 'rgba(250,234,204,0.1)'], 18);
  }, { aniso: 8 });
}

/* ================================================================== cloth / flag shaders */
const GUST_FN = /* glsl */`
  float gustHere(vec3 wp) {
    vec2 flow = normalize(vec2(-0.78, 0.62));
    float gd = dot(wp.xz, flow);
    float band = exp(-pow((gd - uGustFront) / 2.4, 2.0)) * uGust;
    return band;
  }
`;

export function makeFlagMesh(S, parent, opts) {
  const { x, y, z, w = 0.45, h = 0.28, tex, color = '#e9763e', axisX = 1, phase = 0, rotY = 0, rotZ = 0, rotX = 0, opacity = 0.96 } = opts;
  const geo = new THREE.PlaneGeometry(w, h, 8, 3);
  if (axisX) geo.translate(w / 2, 0, 0); else geo.translate(0, -h / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: S.U.time, uWind: S.U.wind, uGust: S.U.gust, uGustFront: S.U.gustFront,
      uColor: { value: new THREE.Color(color) }, uPhase: { value: phase }, uAxis: { value: axisX ? 1.0 : 0.0 },
      uHasMap: { value: tex ? 1.0 : 0.0 }, uMap: { value: tex || null }, uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */`
      uniform float uTime, uWind, uGust, uGustFront, uPhase, uAxis;
      varying vec2 vUv; varying float vWind;
      ${GUST_FN}
      void main(){
        vUv = uv;
        vec3 p = position;
        vec4 wp0 = modelMatrix * vec4(p, 1.0);
        float gf = gustHere(wp0.xyz);
        float windHere = clamp(uWind * 0.9 + gf * 1.55, 0.0, 1.8);
        vWind = windHere;
        float wgt = mix(1.0 - uv.y, uv.x, uAxis);
        wgt = pow(wgt, 1.25);
        float t = uTime;
        float ph = uPhase + wp0.x * 0.6 + wp0.z * 0.4;
        float amp = (0.035 + 0.24 * windHere) * min(wgt * 2.2, 1.0);
        p.z += (sin(uv.x * 7.0 - t * (4.0 + 4.5 * windHere) + ph) * 0.62
              + sin(uv.x * 13.0 - t * 6.8 + ph * 1.7 + uv.y * 2.0) * 0.26) * wgt * amp;
        p.y += sin(uv.x * 6.0 - t * 3.2 + ph) * 0.02 * wgt * windHere;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uHasMap, uOpacity, uWind; uniform sampler2D uMap;
      varying vec2 vUv; varying float vWind;
      void main(){
        vec3 col = uColor;
        if (uHasMap > 0.5) {
          vec4 tx = texture2D(uMap, vUv);
          col = tx.rgb; if (tx.a < 0.35) discard;
        }
        // simple flat cel shading: light on one side, shadow fold bands
        float fold = 0.84 + 0.16 * sin(vUv.x * 9.0 + vUv.y * 2.0);
        col *= fold;
        col = mix(col, col * vec3(0.78, 0.86, 0.88), smoothstep(0.55, 1.1, vWind) * 0.25);
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rotX, rotY, rotZ);
  m.frustumCulled = false;
  m.castShadow = false;
  parent.add(m);
  return m;
}

function flagCanvas(c1, c2, stripes = 2, triangle = false) {
  return canvasTexture(128, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (triangle) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, h / 2); ctx.lineTo(0, h); ctx.closePath(); }
    else ctx.beginPath(), ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c2;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i += 2) ctx.fillRect(i * sw, 0, sw, h);
    const rng = mulberry32(19);
    grunge(ctx, w, h, rng, 16, ['rgba(70,84,70,0.16)', 'rgba(255,252,236,0.12)'], 12);
    ctx.restore();
  }, { aniso: 4 });
}

/* ================================================================== hazard strips */
function addHazardStrip(S, parent, x0, x1, z, seed = 1) {
  const len = x1 - x0;
  const geo = new THREE.PlaneGeometry(len, 0.2);
  geo.rotateX(-Math.PI / 2);
  const mat = toon('#ffffff', { map: hazardTexture(seed), unique: true });
  // stretch uvs are fine with repeat wrap
  const tex = mat.map; tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(Math.max(1, Math.round(len / 2.4)), 1);
  const m = new THREE.Mesh(geo, mat);
  m.position.set((x0 + x1) / 2, TOP + 0.094, z);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function addHazardStripZ(S, parent, x, z0, z1, seed = 3) {
  const len = z1 - z0;
  const geo = new THREE.PlaneGeometry(len, 0.2);
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(Math.PI / 2);
  const mat = toon('#ffffff', { map: hazardTexture(seed), unique: true });
  mat.map.wrapS = THREE.RepeatWrapping; mat.map.repeat.set(Math.max(1, Math.round(len / 2.4)), 1);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, TOP + 0.094, (z0 + z1) / 2);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ================================================================== bollards */
function latheBollard(S) {
  const pts = [
    [0.15, 0], [0.155, 0.045], [0.12, 0.075], [0.105, 0.2], [0.09, 0.3], [0.088, 0.42],
    [0.105, 0.49], [0.14, 0.53], [0.158, 0.56], [0.15, 0.6], [0.1, 0.63], [0.04, 0.645], [0.0, 0.65],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, 18);
}

function buildBollards(S, parent) {
  const geo = latheBollard(S);
  const mat = toon('#283438');
  const matPlate = toon('#2e3b3f');
  const ropeMat = toon('#ffffff', { map: ropeTwistTexture('#cd7d52', '#9d5b3a', '#e6a577') });
  const ropeMatB = toon('#ffffff', { map: ropeTwistTexture('#d08558', '#a3613f', '#edb082') });
  const ropeDark = toon('#604839');
  S.bollards = [];
  const xs = [3.02, 3.82, 5.3, 6.86, 9.32];
  const ropeTails = new Set([0, 2, 4, 1]);
  xs.forEach((bx, i) => {
    const bz = 4.42;
    const g = addGroup(parent, 'bollard' + i);
    g.position.set(bx, TOP, bz);
    // base plate & bolts
    addBox(g, 0.4, 0.055, 0.4, matPlate, 0, 0.028, 0, { edges: 30, inkOpacity: 0.6, rotY: 0.06 });
    for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
      addCyl(g, 0.032, 0.036, 0.035, 6, toon('#1d282b'), dx, 0.068, dz, {});
    }
    const post = new THREE.Mesh(geo, mat);
    post.position.y = 0.055; post.castShadow = true; post.receiveShadow = true;
    addOutline(post, 0.02);
    g.add(post);
    // cross pin
    addCyl(g, 0.025, 0.025, 0.36, 6, toon('#1f2a2e'), 0, 0.56, 0, { rotX: Math.PI / 2, outline: 0.01 });
    // thick mooring rope wrapped several turns around the waist
    for (let k = 0; k < 5; k++) {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(0.122 + k * 0.004, 0.030, 7, 20), k % 2 ? ropeMatB : ropeMat);
      tor.rotation.x = Math.PI / 2 + (k - 2) * 0.035;
      tor.rotation.z = 0.15 * k;
      tor.position.y = 0.265 + k * 0.053;
      tor.castShadow = true;
      addOutline(tor, 0.011);
      g.add(tor);
    }
    // loose rope tail hanging into the water
    if (ropeTails.has(i) && i !== 1) {
      const ax = bx + 0.1;
      const ptsAbove = [
        new THREE.Vector3(bx + 0.13, TOP + 0.34, bz - 0.06),
        new THREE.Vector3(bx + 0.19, TOP + 0.37, bz - 0.22),
        new THREE.Vector3(bx + 0.16, TOP + 0.18, 4.14),
        new THREE.Vector3(bx + 0.12, TOP - 0.18, 4.02),
        new THREE.Vector3(bx + 0.08, 0.55, 3.82),
        new THREE.Vector3(bx + 0.04, 0.12, 3.66),
        new THREE.Vector3(bx + 0.02, 0.015, 3.55),
      ];
      const ptsBelow = [
        new THREE.Vector3(bx + 0.02, 0.03, 3.56),
        new THREE.Vector3(bx + 0.0, -0.14, 3.48),
        new THREE.Vector3(bx - 0.02, -0.38, 3.44),
        new THREE.Vector3(bx - 0.03, -0.62, 3.42),
      ];
      const ta = tubeFromPoints(ptsAbove, 0.048, 44, 6);
      const ma = new THREE.Mesh(ta.geo, ropeMat); ma.castShadow = true; addOutline(ma, 0.014); parent.add(ma);
      const tb = tubeFromPoints(ptsBelow, 0.048, 18, 6);
      const mb = new THREE.Mesh(tb.geo, ropeDark); mb.castShadow = true; parent.add(mb);
      // coil end wrap
      addCyl(parent, 0.056, 0.056, 0.08, 8, toon('#8f5a3e'), bx + 0.16, TOP + 0.15, 4.05, { rotX: 0.5 });
    }
    S.bollards.push({ pos: new THREE.Vector3(bx, TOP, bz) });
  });
  // a couple more coils of rope on the quay near bollard 2
  for (let k = 0; k < 3; k++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.2 - k * 0.02, 0.05, 7, 18), k % 2 ? ropeMatB : ropeMat);
    r.position.set(5.85, TOP + 0.055 + k * 0.05, 4.72); r.rotation.x = Math.PI / 2; r.castShadow = true; addOutline(r, 0.014); parent.add(r);
  }
}

/* ================================================================== lamp posts & wires */
function buildLampPost(S, parent, x, z, label = '灯 04') {
  const g = addGroup(parent, 'lamppost');
  g.position.set(x, TOP, z);
  const dark = toon('#2d4b53');
  const pale = toon('#dde4dc');
  // base
  addCyl(g, 0.34, 0.38, 0.14, 14, toon('#aebdb8'), 0, 0.07, 0, { outline: 0.022 });
  addCyl(g, 0.18, 0.24, 0.22, 12, dark, 0, 0.25, 0, { outline: 0.02 });
  // post (slightly tapered) with collars
  addCyl(g, 0.075, 0.105, 3.36, 12, dark, 0, 2.02, 0, { outline: 0.022 });
  for (const yy of [0.48, 1.1, 2.5, 3.55]) {
    addCyl(g, 0.125, 0.125, 0.07, 12, toon('#3c636b'), 0, yy, 0, { outline: 0.016 });
  }
  // service hatch
  addBox(g, 0.14, 0.34, 0.03, toon('#385d64'), 0, 1.2, 0.095, { edges: 30, inkOpacity: 0.6 });
  addSphere(g, 0.02, toon('#c9b06a'), 0, 1.2, 0.115, { cast: false });
  // small number plate
  const pt = canvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e9e5d2'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3a5e65'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctext(ctx, label, w / 2, h / 2 + 2, `800 30px ${FONT_JP}`, '#31555d');
  });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), basic('#ffffff', { map: pt }));
  pl.position.set(0, 1.62, 0.098); pl.rotation.x = -0.02; g.add(pl);
  // top collar & stem
  addCyl(g, 0.14, 0.11, 0.14, 12, dark, 0, 3.73, 0, { outline: 0.02 });
  addCyl(g, 0.04, 0.055, 0.42, 8, dark, 0, 3.98, 0, { outline: 0.014 });
  // circular ring lamp shade
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1c8') });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.095, 12, 30), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 4.24; ring.castShadow = false; g.add(ring);
  addOutline(ring, 0.0);
  // rain beads collecting on the upper rim of the ring shade
  {
    const dropMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e9fbfa'), transparent: true, opacity: 0.82, roughness: 0.02, clearcoat: 1, depthWrite: false });
    const rngD = mulberry32(71);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rngD() * 0.4;
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.026 + rngD() * 0.012, 7, 5), dropMat);
      d.position.set(Math.cos(a) * 0.38, 4.345, Math.sin(a) * 0.38);
      d.scale.y = 0.8; d.renderOrder = 13; g.add(d);
    }
  }
  // metal rim bands above / below the glowing ring
  for (const yy of [4.14, 4.34]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.022, 6, 30), dark);
    rim.rotation.x = Math.PI / 2; rim.position.y = yy; g.add(rim);
  }
  // three spokes & top cap
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    addBox(g, 0.34, 0.028, 0.03, dark, Math.cos(a) * 0.18, 4.24, -Math.sin(a) * 0.18, { rotY: a, cast: false });
  }
  addCyl(g, 0.06, 0.2, 0.14, 12, dark, 0, 4.5, 0, { outline: 0.018 });
  addSphere(g, 0.055, toon('#d9b561'), 0, 4.6, 0, { outline: 0.012 });
  // bulb inside ring + glow
  addSphere(g, 0.09, basic('#fff7dd'), 0, 4.16, 0, { cast: false, receive: false });
  const glowTex = canvasTexture(128, 128, (ctx, w, h) => {
    const gr = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,246,214,0.95)'); gr.addColorStop(0.3, 'rgba(255,232,170,0.5)'); gr.addColorStop(0.65, 'rgba(255,224,160,0.18)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 4.2, 0); glow.scale.set(2.1, 2.1, 1); g.add(glow);
  const light = new THREE.PointLight(0xffe0a8, 3.4, 6.0, 2.0);
  light.position.set(0, 4.05, 0); g.add(light);
  // little hanging sign bracket? a small pennant
  S.markReflect(g);
  return { group: g, glow, glowMat, light, top: new THREE.Vector3(x, TOP + 3.75, z), lampPos: new THREE.Vector3(x, TOP + 4.24, z) };
}

function makeWire(S, parent, a, b, sag = 0.5, radius = 0.014) {
  const pts = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = a.clone().lerp(b, u);
    p.y -= Math.sin(Math.PI * u) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 44, radius, 4, false);
  const m = new THREE.Mesh(geo, basic('#293e44'));
  m.castShadow = false;
  parent.add(m);
  // small insulators at ends
  addCyl(parent, 0.03, 0.03, 0.07, 8, toon('#d8d4c1'), a.x, a.y, a.z, { cast: false });
  addCyl(parent, 0.03, 0.03, 0.07, 8, toon('#d8d4c1'), b.x, b.y, b.z, { cast: false });
  return m;
}

/* ================================================================== instrument cases */
function caseOutlineShape(len, wid, kind = 'guitar') {
  const pts = [];
  const N = 34;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let w;
    if (kind === 'guitar') {
      const base = Math.pow(Math.sin(Math.PI * clamp(t, 0, 1) * 0.98 + 0.03), 0.3);
      const body = 0.82 + 0.25 * smooth01((t - 0.4) / 0.25);
      const neck = 0.52 + 0.48 * smooth01(t / 0.38);
      const waist = 1 - 0.1 * Math.exp(-Math.pow((t - 0.56) / 0.07, 2));
      w = (wid / 2) * base * body * neck * waist;
    } else {
      const base = Math.pow(Math.sin(Math.PI * clamp(t, 0, 1) * 0.98 + 0.03), 0.42);
      const waist = 1 - 0.14 * Math.exp(-Math.pow((t - 0.52) / 0.12, 2));
      w = (wid / 2) * base * waist;
    }
    const x = -len / 2 + t * len;
    pts.push([x, Math.max(0.02, w)]);
  }
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], -pts[i][1]);
  for (let i = pts.length - 1; i >= 0; i--) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  return sh;
}

function buildInstrumentCase(S, parent, opts) {
  const { x, z, rotY = 0, len = 1.5, wid = 0.46, height = 0.2, kind = 'guitar', seed = 1, stickers = [] } = opts;
  const g = addGroup(parent, 'instrumentCase');
  g.position.set(x, TOP + 0.012, z);
  g.rotation.y = rotY;
  // dark rubber gasket / bottom shell (a visible dark seam around the middle)
  const shB = caseOutlineShape(len * 1.02, wid * 1.05, kind);
  const geoB = new THREE.ExtrudeGeometry(shB, { depth: 0.075, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 2 });
  geoB.rotateX(-Math.PI / 2);
  const bot = new THREE.Mesh(geoB, toon('#33474d'));
  bot.castShadow = true; bot.receiveShadow = true;
  addEdges(bot, 38, '#1b363c', 0.82);
  g.add(bot);
  // silver top shell
  const shT = caseOutlineShape(len, wid, kind);
  const geoTop = new THREE.ExtrudeGeometry(shT, { depth: height - 0.075, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 2 });
  geoTop.rotateX(-Math.PI / 2);
  const silverMat = toon('#eef2f2', { map: brushedMetalTexture(seed, '#a9b5ba'), unique: true });
  const top = new THREE.Mesh(geoTop, silverMat);
  top.position.y = 0.08;
  top.castShadow = true; top.receiveShadow = true;
  addEdges(top, 40, '#33494f', 0.66);
  addOutline(top, 0.014);
  g.add(top);
  const lidTopY = 0.08 + (height - 0.075) + 0.03;
  // raised reinforcement ribs on the lid
  for (const dz of [-wid * 0.26, wid * 0.26]) {
    addBox(g, len * 0.62, 0.022, 0.035, toon('#c6d1d5'), 0.02, lidTopY - 0.008, dz, { edges: 32, inkOpacity: 0.55, rotY: 0 });
  }
  // aluminium edge trim tube around the upper rim
  {
    const shPts = caseOutlineShape(len * 1.0, wid * 1.0, kind).getPoints(46);
    const pts2 = [];
    for (const p of shPts) pts2.push(new THREE.Vector3(p.x * 1.006, 0.155, -p.y * 1.006));
    const curve2 = new THREE.CatmullRomCurve3(pts2, true, 'centripetal');
    const tg = new THREE.TubeGeometry(curve2, 110, 0.026, 5, true);
    const trim = new THREE.Mesh(tg, toon('#d2dcdf')); trim.castShadow = true; g.add(trim);
  }
  // dark corner protectors
  for (const end of [-1, 1]) {
    addBox(g, 0.13, 0.19, wid * 0.54, toon('#3a4f55'), end * (len / 2 - 0.13), 0.115, 0, { edges: 30, inkOpacity: 0.68, outline: 0.012 });
  }
  // latches on the camera-facing side (+z local)
  for (const lx of [-len * 0.28, len * 0.28]) {
    addBox(g, 0.12, 0.085, 0.045, toon('#e0e7e7'), lx, 0.135, wid * 0.475, { edges: 30, inkOpacity: 0.72 });
    addBox(g, 0.06, 0.045, 0.055, toon('#7b8e93'), lx, 0.135, wid * 0.497, { cast: false });
    addBox(g, 0.04, 0.03, 0.06, toon('#486067'), lx, 0.18, wid * 0.465, { cast: false });
  }
  // carry handle arching across the width, with a small luggage tag
  {
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.024, 7, 16, Math.PI), toon('#27373b'));
    hd.position.set(0, lidTopY + 0.03, 0.0);
    hd.rotation.y = Math.PI / 2;
    hd.castShadow = true; addOutline(hd, 0.012);
    g.add(hd);
    for (const hz of [-0.105, 0.105]) addBox(g, 0.08, 0.032, 0.06, toon('#42575c'), 0, lidTopY + 0.012, hz, { cast: false, edges: 30 });
    addBox(g, 0.02, 0.02, 0.05, toon('#c9a06a'), 0, lidTopY + 0.035, 0.15, { cast: false });
    const tagTex = canvasTexture(128, 80, (ctx, w, h) => {
      ctx.fillStyle = '#efb058'; roundRect(ctx, 3, 3, w - 6, h - 6, 10); ctx.fill();
      ctx.strokeStyle = '#8b5b2e'; ctx.lineWidth = 4; roundRect(ctx, 5, 5, w - 10, h - 10, 8); ctx.stroke();
      ctext(ctx, '潮見高', w / 2, 28, `800 30px ${FONT_JP}`, '#57381f');
      ctext(ctx, '2年A組', w / 2, 58, `700 22px ${FONT_JP}`, '#6e4927');
    }, { aniso: 4 });
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.08), basic('#ffffff', { map: tagTex, side: THREE.DoubleSide }));
    tag.position.set(0.03, lidTopY - 0.005, 0.19);
    tag.rotation.y = 0.2; g.add(tag);
  }
  // stickers on the lid
  stickers.forEach((s, i) => {
    const tex = stickerTexture(s.lines, s.bg, s.fg, s.border || '#345a62');
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), basic('#ffffff', { map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    sm.rotation.x = -Math.PI / 2;
    sm.position.set(s.x, lidTopY + 0.008, s.z);
    sm.rotation.z = s.rot || 0;
    g.add(sm);
  });
  // rain beads on the case
  {
    const dropMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e9fbfa'), transparent: true, opacity: 0.82, roughness: 0.02, clearcoat: 1, depthWrite: false });
    const rng = mulberry32(seed * 13 + 3);
    for (let i = 0; i < 14; i++) {
      const t = 0.15 + rng() * 0.7;
      const ds = 0.018 + rng() * 0.012;
      const d = new THREE.Mesh(new THREE.SphereGeometry(ds, 6, 5), dropMat);
      d.position.set(-len / 2 + t * len, lidTopY + ds * 0.4, (rng() - 0.5) * wid * 0.45);
      d.scale.y = 0.6; g.add(d);
    }
  }
  S.markReflect(g);
  return g;
}

/* ================================================================== transparent umbrella */
function buildUmbrella(S, parent, tip, handleDir) {
  const dir = handleDir.clone().sub(tip).normalize();
  const L = tip.distanceTo(handleDir);
  const g = addGroup(parent, 'umbrella');
  g.position.copy(tip);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  // shaft (aluminium)
  addCyl(g, 0.014, 0.014, L, 8, toon('#d7dedd'), 0, L / 2, 0, { outline: 0.008 });
  // ferrule tip
  addCyl(g, 0.02, 0.012, 0.06, 8, toon('#4a5b5e'), 0, 0.02, 0, {});
  // canopy: shallow clear dome, top near L-0.06, rim around L-0.3
  const R = 0.62;
  const canopyGeo = new THREE.SphereGeometry(R, 24, 10, 0, TAU, 0, Math.PI * 0.42);
  canopyGeo.scale(1, 0.52, 1);
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e4f4f6'), transparent: true, opacity: 0.40, roughness: 0.04, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.04, side: THREE.DoubleSide, depthWrite: false,
    transmission: 0.0, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'),
  });
  const topY = L - 0.02;
  const cy = topY - R * 0.52;
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.y = cy;
  canopy.renderOrder = 12;
  g.add(canopy);
  // clear vinyl fresnel dome: catches bright sky highlights along its curved edge
  const fresnelMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main(){
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        vec3 col = mix(vec3(0.78, 0.93, 0.95), vec3(1.0, 0.97, 0.84), fr * 0.55);
        gl_FragColor = vec4(col, 0.06 + fr * 0.34);
        #include <colorspace_fragment>
      }`,
  });
  const canopy2 = new THREE.Mesh(canopyGeo.clone(), fresnelMat);
  canopy2.position.y = cy; canopy2.scale.set(1.006, 1.006, 1.006); canopy2.renderOrder = 12; g.add(canopy2);

  // white rim binding
  const rimR = R * Math.sin(Math.PI * 0.42);
  const rimY = cy + R * 0.52 * Math.cos(Math.PI * 0.42);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.014, 6, 36), toon('#eef4f0'));
  rim.rotation.x = Math.PI / 2; rim.position.y = rimY; g.add(rim);
  // ribs (8) as thin curved tubes
  const ribMat = toon('#5d6c6e');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const th = (k / 6) * Math.PI * 0.42;
      const rr = R * Math.sin(th) * 0.985, yy = cy + R * 0.52 * Math.cos(th) * 0.985;
      pts.push(new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr));
    }
    const tg = tubeFromPoints(pts, 0.008, 12, 4);
    const rm = new THREE.Mesh(tg.geo, ribMat); g.add(rm);
    // stretcher strut from shaft to mid-rib
    const mid = pts[3];
    const sg = tubeFromPoints([[0, cy*0.72, 0], mid], 0.007, 4, 4);
    const sm = new THREE.Mesh(sg.geo, ribMat); g.add(sm);
    // rib tip cap
    addSphere(g, 0.017, toon('#4d5d60'), pts[6].x, pts[6].y, pts[6].z, { cast: false, ws: 6, hs: 5 });
  }
  // top cap
  addCyl(g, 0.035, 0.05, 0.05, 10, toon('#4a5b5e'), 0, topY + 0.01, 0, { outline: 0.01 });
  addCyl(g, 0.014, 0.014, 0.07, 6, toon('#4a5b5e'), 0, topY + 0.07, 0, {});
  // J handle (off-white plastic)
  {
    const hp = [];
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI * 1.15;
      const rr = 0.075;
      hp.push(new THREE.Vector3(Math.sin(a) * rr * 0.9, L + 0.01 + (1 - Math.cos(a)) * rr * 0.75, 0));
    }
    const tg = tubeFromPoints(hp, 0.024, 16, 6);
    const hm = new THREE.Mesh(tg.geo, toon('#e9e4d2')); hm.castShadow = true; addOutline(hm, 0.01); g.add(hm);
    addCyl(g, 0.03, 0.03, 0.1, 10, toon('#3c4e52'), 0, L - 0.06, 0, { outline: 0.01 });
  }
  // water beads hanging on canopy
  {
    const dropMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e9fbfb'), transparent: true, opacity: 0.85, roughness: 0.02, clearcoat: 1, depthWrite: false });
    const rng = mulberry32(717);
    for (let i = 0; i < 18; i++) {
      const a = rng() * TAU, th = (0.15 + rng() * 0.27) * Math.PI;
      const rr = R * Math.sin(th) * 0.97, yy = cy + R * 0.52 * Math.cos(th) * 0.97 + 0.014;
      const s = 0.013 + rng() * 0.014;
      const d = new THREE.Mesh(new THREE.SphereGeometry(s, 6, 5), dropMat);
      d.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr); d.scale.y = 0.8;
      d.renderOrder = 13; g.add(d);
    }
  }
  // compute world drip point near rim (world position)
  g.updateMatrixWorld(true);
  const dripLocal = new THREE.Vector3(0.12, rimY - 0.01, rimR * 0.95);
  const dripWorld = dripLocal.applyMatrix4(g.matrixWorld);
  S.markReflect(g);
  return { group: g, dripWorld, rimY, topWorld: new THREE.Vector3(0, topY, 0).applyMatrix4(g.matrixWorld) };
}

/* ================================================================== net rack + floats */
function buildNetRack(S, parent) {
  const g = addGroup(parent, 'netRack');
  g.position.set(0, TOP, 6.75);
  const iron = toon('#385b61');
  const rust = toon('#9a6844');
  const x0 = -8.35, x1 = -5.45, zH = 0;
  const barY = 2.42;
  // A-frame ends
  for (const x of [x0, x1]) {
    for (const s of [-1, 1]) {
      const leg = addCyl(g, 0.038, 0.048, 2.55, 7, iron, x, 1.22, s * 0.44, { rotX: s * 0.34, outline: 0.014 });
      addSphere(g, 0.055, toon('#2e4f56'), x, 2.5, 0, { cast: false });
    }
    addBox(g, 0.08, 0.06, 0.5, toon('#6b5a48'), x, 0.03, 0, { edges: 30 });
    // diagonal brace
    addCyl(g, 0.022, 0.022, 0.85, 5, rust, x, 1.15, 0, { rotX: 1.0 });
  }
  // top bar (wooden/rusty) along x
  addCyl(g, 0.04, 0.04, x1 - x0 + 0.3, 8, rust, (x0 + x1) / 2, barY, 0, { rotZ: Math.PI / 2, outline: 0.016 });
  // lower bar for hanging floats
  addCyl(g, 0.022, 0.022, x1 - x0 + 0.1, 6, iron, (x0 + x1) / 2, 1.15, 0.03, { rotZ: Math.PI / 2 });
  // net geometry: two sheets draped over the bar (front +z, back -z)
  const netMat = new THREE.ShaderMaterial({
    transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: S.U.time, uWind: S.U.wind, uGust: S.U.gust, uGustFront: S.U.gustFront,
      uMap: { value: netTexture() }, uPhase: { value: 0.6 },
    },
    vertexShader: /* glsl */`
      uniform float uTime, uWind, uGust, uGustFront, uPhase;
      varying vec2 vUv; varying float vWind; varying vec3 vW;
      ${GUST_FN}
      void main(){
        vUv = uv;
        vec3 p = position;
        vec4 wp0 = modelMatrix * vec4(p, 1.0);
        float gf = gustHere(wp0.xyz);
        float windHere = clamp(0.22 + uWind * 0.75 + gf * 1.75, 0.0, 2.15);
        vWind = windHere;
        float wgt = pow(uv.y, 1.55);
        float t = uTime;
        float ph = uPhase + p.x * 1.7 + p.z * 0.8;
        float amp = (0.045 + 0.33 * windHere);
        // billow mainly along z (towards camera), a little lift
        p.z += (0.32 * windHere + sin(t * (1.8 + 1.6 * windHere) + ph) * amp * 0.85 + sin(t * 3.1 + ph * 1.9 + uv.y * 5.0) * amp * 0.35) * wgt;
        p.y += pow(uv.y, 1.8) * (0.16 * windHere + sin(t * 2.2 + ph) * 0.05 * windHere);
        // gentle breathing across x
        p.z += sin(p.x * 2.0 + t * 0.9) * 0.04 * wgt;
        vW = (modelMatrix * vec4(p, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uTime; varying vec2 vUv; varying float vWind; varying vec3 vW;
      void main(){
        vec4 tx = texture2D(uMap, vUv);
        if (tx.a < 0.25) discard;
        vec3 col = tx.rgb;
        // cel shading & sun glint along the wet net
        float lum = 0.72 + 0.28 * smoothstep(-0.2, 0.8, sin(vUv.x * 18.0 + vUv.y * 8.0 + uTime * 0.7));
        col *= lum;
        float glint = pow(max(0.0, sin(vUv.x * 46.0 - uTime * 2.4 + vUv.y * 12.0)), 24.0) * 0.55 * (0.4 + 0.6 * vWind);
        col += vec3(0.82, 0.95, 0.88) * glint;
        gl_FragColor = vec4(col, tx.a);
        #include <colorspace_fragment>
      }`,
  });
  // front sheet draped from bar down/outward
  for (const side of [1, -1]) {
    const NX = 18, NY = 9;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NY; j++) {
      const v = j / NY;
      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const x = lerp(x0 - 0.2, x1 + 0.2, u) + Math.sin(v * 3.0 + u * 5.0 + side) * 0.06;
        const y = barY - v * 1.98 - Math.sin(u * 9.0 + side) * 0.07 * v;
        const z = side * (0.045 + v * 0.34 + Math.pow(v, 2.0) * 0.24);
        pos.push(x, y, z);
        uv.push(u * 1.0, v * 1.0);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const net = new THREE.Mesh(geo, netMat);
    net.frustumCulled = false;
    net.renderOrder = 8;
    g.add(net);
  }
  // net rolled on top of the bar + rope bindings
  for (const xx of [-8.0, -7.3, -6.4, -5.75]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 6, 12), toon('#c7a06c'));
    r.position.set(xx, barY + 0.01, 0); r.rotation.y = Math.PI / 2; r.rotation.x = 0.1; g.add(r);
  }
  // float string draped on the bar & hanging
  {
    const cols = ['#e8783f', '#f0ead6', '#e8783f', '#f0ead6', '#e8783f', '#f0ead6'];
    for (let i = 0; i < 6; i++) {
      addSphere(g, 0.085, toon(cols[i]), -7.95 + i * 0.115, barY + 0.11 + Math.sin(i * 1.3) * 0.02, 0.03 + (i % 2) * 0.03, { ws: 12, hs: 8, outline: 0.016 });
    }
    // hanging strings on the front
    const strings = [];
    for (const [sx, ph, count] of [[-7.65, 0.4, 5], [-6.25, 1.7, 4]]) {
      const sg = addGroup(g, 'floatString');
      sg.position.set(sx, barY - 0.05, 0.22);
      addCyl(sg, 0.008, 0.008, count * 0.2, 5, toon('#d8c9a4'), 0, -count * 0.1, 0, { cast: false });
      for (let k = 0; k < count; k++) {
        const col = k % 2 ? '#e8783f' : '#f1ead4';
        addSphere(sg, 0.078 + (k % 2) * 0.012, toon(col), 0, -0.14 - k * 0.2, 0.02, { ws: 11, hs: 8, outline: 0.016 });
      }
      strings.push({ g: sg, phase: ph, amp: 0.11 });
    }
    S.swayStrings = (S.swayStrings || []).concat(strings);
  }
  // small flags on the rack ends
  const flagTexO = flagCanvas('#e9783f', '#f2ecd8', 2, true);
  const flagTexT = flagCanvas('#4d8b90', '#eef0e0', 2, true);
  makeFlagMesh(S, g, { x: x0 - 0.06, y: barY + 0.68, z: 0.02, w: 0.5, h: 0.3, tex: flagTexO, axisX: 1, phase: 0.3, rotY: 0.2 });
  makeFlagMesh(S, g, { x: x1 + 0.02, y: barY + 0.56, z: -0.02, w: 0.42, h: 0.26, tex: flagTexT, axisX: 1, phase: 2.1, rotY: -0.2 });
  addCyl(g, 0.014, 0.014, 0.95, 6, iron, x0 - 0.06, barY + 0.38, 0.02, {});
  addCyl(g, 0.014, 0.014, 0.85, 6, iron, x1 + 0.03, barY + 0.34, -0.02, {});
  S.markReflect(g);
  return g;
}

/* ================================================================== winch & davit */
function buildWinchDavit(S, parent) {
  const g = addGroup(parent, 'winchDavit');
  g.position.set(-4.62, TOP, 0.9);
  const rustMat = toon('#93603f');
  const rustDark = toon('#704731');
  const iron = toon('#344b51');
  const wood = toon('#b18a5c');
  // --- winch base plate
  addBox(g, 0.52, 0.07, 0.72, iron, -0.05, 0.035, 0, { edges: 30, inkOpacity: 0.65 });
  addBox(g, 0.44, 0.09, 0.12, rustDark, -0.05, 0.09, -0.26, { edges: 30 });
  addBox(g, 0.44, 0.09, 0.12, rustDark, -0.05, 0.09, 0.26, { edges: 30 });
  // side frames
  for (const zz of [-0.2, 0.2]) {
    addBox(g, 0.12, 0.48, 0.06, rustMat, -0.06, 0.3, zz, { edges: 30, inkOpacity: 0.62 });
    addSphere(g, 0.06, rustDark, -0.08, 0.55, zz, { cast: true, outline: 0.014 });
  }
  // drum (axis z)
  const drum = addCyl(g, 0.155, 0.155, 0.34, 16, toon('#4e5c5e'), -0.08, 0.42, 0, { rotX: Math.PI / 2, outline: 0.018 });
  // cable wraps
  for (let k = 0; k < 5; k++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.162, 0.018, 5, 16), toon('#2f3d41'));
    t.position.set(-0.08, 0.42, -0.12 + k * 0.06); g.add(t);
  }
  // gear wheel on +z side
  {
    const gear = addGroup(g);
    gear.position.set(-0.08, 0.42, 0.27);
    const disc = addCyl(gear, 0.19, 0.19, 0.035, 18, toon('#5a5a50'), 0, 0, 0, { rotX: Math.PI / 2, outline: 0.014 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      addBox(gear, 0.055, 0.05, 0.045, toon('#6b6558'), Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, { rotZ: a, cast: false });
    }
    // crank arm & handle
    addBox(gear, 0.045, 0.3, 0.04, iron, 0.0, 0.13, 0.045, { edges: 30 });
    addCyl(gear, 0.028, 0.028, 0.16, 8, wood, 0, 0.27, 0.1, { rotX: Math.PI / 2, outline: 0.012 });
    addSphere(gear, 0.036, wood, 0, 0.27, 0.19, { cast: false });
    addCyl(gear, 0.035, 0.035, 0.04, 10, toon('#c7a15a'), 0, 0, 0.03, { rotX: Math.PI / 2 });
  }
  // --- davit post
  addBox(g, 0.24, 0.08, 0.36, iron, 0.16, 0.04, 0.38, { edges: 30 });
  addCyl(g, 0.055, 0.075, 2.55, 9, rustMat, 0.16, 1.36, 0.38, { outline: 0.022 });
  for (const yy of [0.35, 1.2, 2.2]) addCyl(g, 0.085, 0.085, 0.06, 9, rustDark, 0.16, yy, 0.38, { outline: 0.014 });
  // curved davit arm (extends +x over water), made from tube
  const armPts = [
    new THREE.Vector3(0.16, 2.55, 0.38),
    new THREE.Vector3(0.32, 2.92, 0.38),
    new THREE.Vector3(0.75, 3.06, 0.38),
    new THREE.Vector3(1.45, 3.02, 0.38),
    new THREE.Vector3(1.78, 2.9, 0.38),
  ];
  const arm = tubeFromPoints(armPts, 0.05, 28, 7);
  const armM = new THREE.Mesh(arm.geo, rustMat); armM.castShadow = true; addOutline(armM, 0.02); g.add(armM);
  // brace
  const brace = tubeFromPoints([[0.2, 1.95, 0.38], [0.72, 2.75, 0.38], [1.15, 3.0, 0.38]], 0.03, 14, 6);
  const bm = new THREE.Mesh(brace.geo, rustDark); bm.castShadow = true; g.add(bm);
  // pulley at end + hook cable
  {
    const pg = addGroup(g);
    pg.position.set(1.78, 2.85, 0.38);
    addBox(pg, 0.14, 0.24, 0.06, rustDark, 0, 0.06, 0, { edges: 30 });
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.032, 6, 18), toon('#576468'));
    wheel.rotation.y = Math.PI / 2; wheel.position.y = -0.03; addOutline(wheel, 0.012); pg.add(wheel);
    addCyl(pg, 0.028, 0.028, 0.1, 8, iron, 0, -0.05, 0, { rotX: Math.PI / 2 });
    // cable
    addCyl(pg, 0.012, 0.012, 1.65, 5, toon('#303f43'), 0.03, -0.88, 0, {});
    // hook
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 6, 12, Math.PI * 1.45), toon('#3c4d52'));
    hook.position.set(0.03, -1.74, 0); hook.rotation.z = 0.4; addOutline(hook, 0.012); pg.add(hook);
    // hanging fish basket
    const bg = addGroup(pg);
    bg.position.set(0.03, -2.28, 0);
    addCyl(bg, 0.13, 0.155, 0.22, 12, toon('#6e9ea2'), 0, 0, 0, { outline: 0.016 });
    addCyl(bg, 0.16, 0.16, 0.03, 12, toon('#d9d2b8'), 0, 0.12, 0, { outline: 0.012 });
    const rope = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.016, 5, 12, Math.PI), toon('#c9a875'));
    rope.position.set(0, 0.13, 0); bg.add(rope);
    for (const a of [-0.12, 0.0, 0.12]) addCyl(bg, 0.008, 0.008, 0.34, 4, toon('#c9a875'), a, 0.26, 0, { rotZ: -a * 1.6, cast: false });
    for (let i = 0; i < 3; i++) addSphere(bg, 0.055, toon(i % 2 ? '#bfd4d8' : '#8fb9c2'), -0.05 + i * 0.05, 0.12, 0.02 * i, { sx: 1.7, sy: 0.75, sz: 0.75, ws: 8, hs: 6 });
  }
  // bucket beside davit base
  addCyl(g, 0.115, 0.095, 0.22, 12, toon('#6f9fa0'), 0.42, 0.11, 0.62, { outline: 0.016 });
  const hb = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 5, 12, Math.PI), toon('#c9a875'));
  hb.position.set(0.42, 0.24, 0.62); g.add(hb);
  S.markReflect(g);
  return g;
}

/* ================================================================== net & bucket by the wall */
function buildLandingNetBucket(S, parent) {
  const g = addGroup(parent, 'netBucket');
  g.position.set(-4.86, TOP, 3.86);
  // long-handled landing net leaning on waiting room corner
  const poleTop = new THREE.Vector3(-4.98, 2.15, 3.7); // world relative group? use absolute local offsets
  const p0 = new THREE.Vector3(0, 0, 0.02);
  const p1 = new THREE.Vector3(-0.1, 1.95, -0.24);
  const dir = p1.clone().sub(p0).normalize();
  const pole = tubeFromPoints([p0, p0.clone().lerp(p1, 0.5).add(new THREE.Vector3(0, 0.02, 0)), p1], 0.022, 12, 6);
  const pm = new THREE.Mesh(pole.geo, toon('#c7a26e')); pm.castShadow = true; addOutline(pm, 0.012); g.add(pm);
  // hoop
  const hoopC = p1.clone().add(new THREE.Vector3(-0.06, 0.24, -0.02));
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 6, 22), toon('#3e7c86'));
  hoop.position.copy(hoopC);
  hoop.rotation.set(-0.2, 0.5, 0.3);
  hoop.castShadow = true; addOutline(hoop, 0.012); g.add(hoop);
  // net bag
  const bagGeo = new THREE.SphereGeometry(0.23, 12, 8, 0, TAU, Math.PI * 0.42, Math.PI * 0.58);
  bagGeo.scale(0.95, 1.25, 0.95);
  const bagTex = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(66,132,128,0.95)'; ctx.lineWidth = 4;
    for (let i = -128; i < 256; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 128, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + 128, 0); ctx.lineTo(i, 128); ctx.stroke();
    }
  }, { repeat: [2, 1] });
  const bag = new THREE.Mesh(bagGeo, toon('#ffffff', { map: bagTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, unique: true }));
  bag.position.copy(hoopC).add(new THREE.Vector3(0, -0.12, 0.04)); bag.rotation.set(-0.2, 0.5, 0.3); bag.castShadow = true;
  g.add(bag);
  // blue bucket
  const bg = addGroup(g);
  bg.position.set(0.16, 0, 0.02);
  addCyl(bg, 0.17, 0.135, 0.3, 14, toon('#4c8ba8'), 0, 0.15, 0, { outline: 0.018 });
  addCyl(bg, 0.175, 0.175, 0.03, 14, toon('#356c86'), 0, 0.3, 0, { outline: 0.01 });
  addCyl(bg, 0.15, 0.15, 0.01, 14, toon('#2e556c'), 0, 0.27, 0, { cast: false });
  const hb = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.013, 5, 14, Math.PI), toon('#d6dcd4'));
  hb.position.set(0, 0.3, 0); bg.add(hb);
  // small fish inside bucket (tails)
  addSphere(bg, 0.05, toon('#b5d3d7'), 0.03, 0.31, 0.02, { sx: 1.6, sy: 0.5, sz: 0.7, ws: 8, hs: 6 });
  // second bucket near skiff
  const b2 = addGroup(parent);
  b2.position.set(8.15, TOP, 4.65);
  addCyl(b2, 0.16, 0.13, 0.28, 14, toon('#d9ddd2'), 0, 0.14, 0, { outline: 0.016 });
  addCyl(b2, 0.165, 0.165, 0.03, 14, toon('#4e7c92'), 0, 0.28, 0, { cast: false });
  addSphere(b2, 0.06, toon('#e8783f'), 0.0, 0.3, 0.0, { ws: 10, hs: 7, outline: 0.012 });
  S.markReflect(g);
  return g;
}

/* ================================================================== vending machine */
function buildVendingMachine(S, parent) {
  const g = addGroup(parent, 'vending');
  const x = -4.86, z = -0.48;
  const w = 1.02, h = 1.86, d = 0.64; // w along z, d along x
  const frontMat = new THREE.MeshBasicMaterial({ map: vendingFrontTexture() });
  const bodyTex = canvasTexture(256, 512, (ctx, cw, ch) => {
    const rng = mulberry32(321);
    ctx.fillStyle = '#d6e2df'; ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#4d7e8c'; ctx.fillRect(0, 40, cw, 86);
    ctext(ctx, '潮風ドリンク', cw / 2, 88, `900 36px ${FONT_SERIF}`, 'rgba(244,244,232,0.95)');
    ctx.fillStyle = 'rgba(88,116,118,0.25)';
    for (let y = 160; y < ch; y += 44) ctx.fillRect(0, y, cw, 2);
    for (let i = 0; i < 12; i++) {
      const x0 = rng() < 0.5 ? 0 : cw - 30, y0 = 80 + rng() * (ch - 150), len = 40 + rng() * 160;
      const gr = ctx.createLinearGradient(0, y0, 0, y0 + len);
      gr.addColorStop(0, 'rgba(150,84,42,0.6)'); gr.addColorStop(1, 'rgba(150,84,42,0)');
      ctx.fillStyle = gr; ctx.fillRect(x0, y0, 10 + rng() * 20, len);
    }
    // small vent grille bottom
    ctx.fillStyle = '#587477'; ctx.fillRect(40, ch - 64, cw - 80, 30);
    ctx.fillStyle = '#22383e'; for (let x0 = 50; x0 < cw - 50; x0 += 14) ctx.fillRect(x0, ch - 58, 6, 18);
    grunge(ctx, cw, ch, rng, 40, ['rgba(64,86,88,0.12)', 'rgba(255,255,250,0.1)'], 16);
  }, { aniso: 8 });
  const sideMat = toon('#ffffff', { map: bodyTex, unique: true });
  const plainMat = toon('#cfdcda');
  const geo = new THREE.BoxGeometry(d, h, w);
  const mats = [frontMat, plainMat, plainMat, plainMat, sideMat, sideMat];
  const body = new THREE.Mesh(geo, mats);
  body.position.set(x, TOP + 0.05 + h / 2, z);
  body.castShadow = true; body.receiveShadow = true;
  addEdges(body, 30, '#18343b', 0.78);
  g.add(body);
  const fx = x + d / 2; // front plane x
  // feet
  for (const dz of [-0.4, 0.4]) addBox(g, d - 0.08, 0.07, 0.1, toon('#334c54'), x, TOP + 0.035, z + dz, { cast: false });
  // protruding top lightbox
  {
    const lbTex = canvasTexture(512, 150, (ctx, cw, ch) => {
      const gr = ctx.createLinearGradient(0, 0, 0, ch);
      gr.addColorStop(0, '#fffbea'); gr.addColorStop(0.5, '#f6f7e4'); gr.addColorStop(1, '#d7e9d9');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#3d646b'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, cw - 12, ch - 12);
      ctx.save(); ctx.translate(84, 80);
      ctx.fillStyle = '#e9823f'; ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4e9a9e'; ctx.beginPath(); ctx.moveTo(-58, 28); ctx.quadraticCurveTo(-30, 8, 0, 28); ctx.quadraticCurveTo(30, 48, 62, 24); ctx.lineTo(62, 46); ctx.lineTo(-58, 46); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctext(ctx, '潮風ドリンク', 320, 64, `900 54px ${FONT_SERIF}`, '#2f5960');
      ctext(ctx, 'SHIOKAZE DRINK  ·  つめた〜い', 320, 112, `700 24px ${FONT_JP}`, '#5c8080');
    });
    const lbMat = new THREE.MeshBasicMaterial({ map: lbTex });
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.3, 0.92), [lbMat, plainMat, plainMat, plainMat, plainMat, plainMat]);
    lb.position.set(fx + 0.035, TOP + 0.05 + h - 0.21, z);
    lb.castShadow = true;
    g.add(lb);
    addEdges(lb, 30, '#1c3a41', 0.7);
    // warm glow plane & sprite
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3c8'), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), glowMat);
    glow.position.set(fx + 0.08, TOP + 0.05 + h - 0.21, z); glow.rotation.y = Math.PI / 2; glow.renderOrder = 14;
    g.add(glow);
    const pl = new THREE.PointLight(0xeaf4d2, 2.4, 3.4, 2.0);
    pl.position.set(fx + 0.7, TOP + 1.5, z);
    g.add(pl);
  }
  // display glass & frame
  {
    const gm = glassMaterial('#dff2ef', 0.16);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.94), gm);
    pane.position.set(fx + 0.035, TOP + 1.03, z); pane.rotation.y = Math.PI / 2; pane.renderOrder = 13; g.add(pane);
    // thin frame bars
    for (const dy of [-0.5, 0.5]) addBox(g, 0.04, 0.045, 0.9, toon('#3d636a'), fx + 0.025, TOP + 1.03 + dy, z, { cast: false, edges: 30 });
    for (const dz of [-0.45, 0.45]) addBox(g, 0.04, 1.04, 0.045, toon('#3d636a'), fx + 0.025, TOP + 1.03, z + dz, { cast: false });
  }
  // side 3D details: coin slot, pickup flap lip, coin return cup
  addBox(g, 0.05, 0.16, 0.04, toon('#34575e'), fx + 0.035, TOP + 0.62, z - 0.3, { edges: 30, inkOpacity: 0.6 });
  addBox(g, 0.05, 0.05, 0.7, toon('#3b5f66'), fx + 0.03, TOP + 0.16, z, { edges: 30 });
  // rusted corrugated awning on top
  {
    const aw = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 1.26), toon('#ffffff', { map: rustSheetTexture(14), unique: true }));
    aw.position.set(fx + 0.3, TOP + 2.1, z);
    aw.rotation.z = -0.2; aw.rotation.y = 0.0;
    aw.castShadow = true;
    addEdges(aw, 30, '#4a3628', 0.7);
    g.add(aw);
    // brackets
    for (const dz of [-0.42, 0.42]) {
      const br = addBox(g, 0.6, 0.035, 0.035, toon('#7d5a3e'), fx + 0.22, TOP + 1.96, z + dz, { edges: 30, rotZ: 0.26 });
    }
    // small drip edge tube
    addCyl(g, 0.03, 0.03, 1.24, 8, toon('#8f6d4e'), fx + 0.72, TOP + 2.0, z, { rotX: Math.PI / 2, outline: 0.012 });
  }
  // recycle bin beside the machine
  {
    const bin = addGroup(g);
    bin.position.set(-4.68, TOP, 0.27);
    addCyl(bin, 0.2, 0.17, 0.62, 14, toon('#4d86a2'), 0, 0.31, 0, { outline: 0.02 });
    addCyl(bin, 0.205, 0.205, 0.06, 14, toon('#d9ded4'), 0, 0.63, 0, { outline: 0.014 });
    addCyl(bin, 0.09, 0.09, 0.02, 12, toon('#1f3339'), 0, 0.665, 0, { cast: false });
    addCyl(bin, 0.12, 0.12, 0.025, 12, toon('#3c718a'), 0, 0.28, 0.0, { cast: false });
    // bottle in bin
    addCyl(bin, 0.032, 0.036, 0.16, 8, toon('#9cc8c4'), 0.08, 0.71, 0.03, { rotZ: -0.5, outline: 0.008 });
  }
  S.vending = { group: g, pos: new THREE.Vector3(fx + 0.3, TOP + 1.4, z) };
  S.markReflect(g);
  return g;
}

/* ================================================================== harbor sign */
function buildHarborSign(S, parent) {
  const g = addGroup(parent, 'harborSign');
  g.position.set(-3.08, TOP, 8.48);
  g.rotation.y = -0.07;
  const wood = toon('#6a5a48');
  const woodDark = toon('#4d4136');
  // posts
  for (const px of [-0.82, 0.82]) {
    addBox(g, 0.11, 2.9, 0.11, wood, px, 1.45, 0, { edges: 30, inkOpacity: 0.72 });
    addBox(g, 0.22, 0.16, 0.22, toon('#9aa8a2'), px, 0.08, 0, { edges: 30 });
    addBox(g, 0.17, 0.06, 0.17, woodDark, px, 2.93, 0, { edges: 30 });
  }
  // board frame
  const bw = 2.2, bh = 1.36, by = 2.02;
  addBox(g, bw + 0.16, bh + 0.16, 0.07, wood, 0, by, 0.08, { edges: 30, inkOpacity: 0.75 });
  const tex = harborSignTexture();
  const boardMat = toon('#ffffff', { map: tex, unique: true });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), boardMat);
  board.position.set(0, by, 0.122);
  board.receiveShadow = true;
  g.add(board);
  // timber back frame: cross battens, diagonal braces and rusty bolts (seen when the sign frames the net rack)
  {
    for (const yy of [-0.44, 0.44]) addBox(g, bw - 0.08, 0.11, 0.055, woodDark, 0, by + yy, 0.03, { edges: 30, inkOpacity: 0.6 });
    addBox(g, 0.085, bh - 0.12, 0.045, woodDark, 0, by, 0.026, { edges: 30, inkOpacity: 0.55 });
    addBox(g, bw * 0.93, 0.09, 0.04, wood, 0, by, 0.012, { rotZ: 0.6, edges: 30, inkOpacity: 0.5 });
    addBox(g, bw * 0.56, 0.075, 0.036, woodDark, 0.33, by - 0.04, 0.008, { rotZ: -0.52, edges: 30, inkOpacity: 0.45 });
    for (const [bx2, by2] of [[-0.92, 2.56], [0.92, 2.56], [-0.92, 1.48], [0.92, 1.48], [0, 2.02]]) {
      addCyl(g, 0.036, 0.036, 0.045, 8, toon('#8a5a3d'), bx2, by2, 0.016, { rotX: Math.PI / 2, cast: false });
    }
    // small horizontal ground brace between the feet
    addBox(g, 1.74, 0.07, 0.08, woodDark, 0, 0.36, 0.0, { edges: 30, inkOpacity: 0.55, rotZ: 0.015 });
  }
  // small wooden little eave on top
  addBox(g, bw + 0.3, 0.07, 0.3, toon('#466a6e'), 0, by + bh / 2 + 0.15, 0.08, { edges: 30, rotX: 0.16, inkOpacity: 0.7 });
  addEdges(board, 0, '#2e4d54', 0.45);
  // hanging small lifebuoy ring on the left post (extra harbour flavor)
  const lr = addGroup(g);
  lr.position.set(-0.86, 1.12, 0.18);
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.042, 7, 7, Math.PI / 4 - 0.01), toon(i % 2 ? '#f2eddc' : '#e7743d'));
    seg.rotation.z = i * Math.PI / 4; addOutline(seg, 0.012); lr.add(seg);
  }
  // second small warning post near steps
  const sg = addGroup(parent, 'stepWarning');
  sg.position.set(2.02, TOP, 4.18);
  addCyl(sg, 0.035, 0.045, 1.15, 8, toon('#3c5f66'), 0, 0.575, 0, { outline: 0.014 });
  const wt = canvasTexture(192, 160, (ctx, w, h) => {
    ctx.fillStyle = '#e9c24c'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2b3638';
    for (let i = -h; i < w + h; i += 46) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 20, 0); ctx.lineTo(i + 20 + h, h); ctx.lineTo(i + h, h); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = 'rgba(240,236,214,0.94)'; ctx.fillRect(14, 34, w - 28, 92);
    ctext(ctx, '足元注意', w / 2, 68, `900 36px ${FONT_JP}`, '#2f4c52');
    ctext(ctx, 'SLIPPERY', w / 2, 104, '800 20px Arial', '#476468');
  });
  const wp = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.4), toon('#ffffff', { map: wt, unique: true }));
  wp.position.set(0, 1.15, 0.02); sg.add(wp);
  addBox(sg, 0.52, 0.05, 0.05, toon('#35565d'), 0, 1.15, -0.01, { edges: 30 });
  S.markReflect(g);
  S.markReflect(sg);
  return g;
}

/* ================================================================== steps, platform, handrail */
function buildSteps(S, parent) {
  const g = addGroup(parent, 'steps');
  const conc = toon('#c6d1cd');
  const concDark = toon('#a8b9b5');
  const rng = mulberry32(404);
  // 3 steps down toward water
  const steps = [
    { z0: 4.02, z1: 3.62, y: 1.05, h: 0.62 },
    { z0: 3.62, z1: 3.24, y: 0.88, h: 0.55 },
    { z0: 3.24, z1: 2.88, y: 0.72, h: 0.5 },
  ];
  steps.forEach((s, i) => {
    const d = s.z0 - s.z1;
    addBox(g, 1.56, s.h, d, i % 2 ? conc : concDark, 1.0, s.y - s.h / 2, (s.z0 + s.z1) / 2, { edges: 32, inkOpacity: 0.55 });
    // nosing strip
    addBox(g, 1.56, 0.035, 0.09, toon('#dde4dc'), 1.0, s.y + 0.012, s.z1 + 0.045, { cast: false });
    // damp worn stain
    addBox(g, 1.2, 0.008, d - 0.14, toon('#95aeab'), 1.0, s.y + 0.004, (s.z0 + s.z1) / 2, { cast: false, receive: true });
  });
  // lower landing platform
  const py = 0.56;
  addBox(g, 1.86, 0.14, 0.9, conc, 1.0, py - 0.07, 2.44, { edges: 32, inkOpacity: 0.6 });
  addBox(g, 1.9, 0.05, 0.94, toon('#d6dfda'), 1.0, py + 0.02, 2.44, { edges: 32, inkOpacity: 0.5 });
  // piers down into water
  for (const px of [0.2, 1.0, 1.8]) addBox(g, 0.2, 1.5, 0.2, concDark, px, -0.2, 2.15, { edges: 32, inkOpacity: 0.45 });
  // side cheek walls
  for (const px of [0.16, 1.84]) {
    addBox(g, 0.12, 0.72, 1.34, concDark, px, 0.62, 3.38, { edges: 32, inkOpacity: 0.5, rotX: 0.31 });
  }
  // hazard nosing on top step edge & platform edge
  const hzTex = hazardTexture(44);
  const hzMat = toon('#ffffff', { map: hzTex, unique: true });
  const nosing = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.085), hzMat);
  nosing.rotation.x = -Math.PI / 2; nosing.position.set(1.0, 1.056, 3.99); g.add(nosing);
  // mooring cleat + coiled rope + orange buoy on the platform
  addBox(g, 0.3, 0.06, 0.13, toon('#3b555b'), 1.3, py + 0.075, 2.3, { edges: 30, outline: 0.012 });
  for (let k = 0; k < 2; k++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 14), toon(k ? '#d18a5c' : '#c39864'));
    r.position.set(0.65, py + 0.08 + k * 0.045, 2.55); r.rotation.x = Math.PI / 2; g.add(r);
  }
  addSphere(g, 0.09, toon('#e8783f'), 0.55, py + 0.18, 2.25, { ws: 12, hs: 8, outline: 0.016 });
  addCyl(g, 0.014, 0.014, 0.22, 5, toon('#c9a676'), 0.68, py + 0.12, 2.45, { rotZ: 0.8, cast: false });
  // stainless handrail along the right side of the steps
  {
    const steel = toon('#d2dddb');
    const postA = new THREE.Vector3(1.88, 1.2, 4.02);
    const postB = new THREE.Vector3(1.88, 1.2, 3.24);
    // posts
    addCyl(g, 0.028, 0.032, 1.05, 8, steel, 1.9, 1.72, 4.08, { outline: 0.012 });
    addBox(g, 0.16, 0.05, 0.16, toon('#b4c4c0'), 1.9, 1.225, 4.08, { edges: 30 });
    addCyl(g, 0.028, 0.032, 1.0, 8, steel, 1.9, 0.86 + 0.5, 3.32, { outline: 0.012 });
    addBox(g, 0.15, 0.05, 0.15, toon('#b4c4c0'), 1.9, 0.885, 3.32, { edges: 30 });
    addCyl(g, 0.028, 0.032, 0.98, 8, steel, 1.9, 0.56 + 0.49, 2.62, { outline: 0.012 });
    addBox(g, 0.15, 0.05, 0.15, toon('#b4c4c0'), 1.9, 0.585, 2.62, { edges: 30 });
    // top rail
    const rail = tubeFromPoints([[1.9, 2.24, 4.08], [1.9, 2.0, 3.66], [1.9, 1.66, 3.32], [1.9, 1.42, 2.96], [1.9, 1.25, 2.62]], 0.03, 26, 7);
    const rm = new THREE.Mesh(rail.geo, steel); rm.castShadow = true; addOutline(rm, 0.012); g.add(rm);
    // mid rail
    const rail2 = tubeFromPoints([[1.9, 1.85, 4.08], [1.9, 1.65, 3.66], [1.9, 1.32, 3.32], [1.9, 1.1, 2.96], [1.9, 0.93, 2.62]], 0.02, 22, 6);
    const rm2 = new THREE.Mesh(rail2.geo, steel); rm2.castShadow = true; g.add(rm2);
  }
  // mark steps/platform for reflection
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  S.markReflect(g);
  return g;
}

/* ================================================================== slipway ramp & overturned skiff */
function rampY(z) {
  const y0 = 1.205, z0 = 4.02, slope = 0.72;
  return y0 - (z0 - z) * slope;
}

function buildSlipway(S, parent) {
  const g = addGroup(parent, 'slipway');
  const x0 = 8.08, x1 = 9.52, zTop = 4.02, zBot = 2.05;
  const yTop = rampY(zTop), yBot = rampY(zBot);
  const w = x1 - x0;
  // ramp top surface (subdivided a little for nicer wet reflection/highlight)
  {
    const geo = new THREE.BufferGeometry();
    const pos = [x0, yTop + 0.008, zTop, x1, yTop + 0.008, zTop, x1, yBot + 0.008, zBot, x0, yBot + 0.008, zBot];
    const uv = [0, 0, 1, 0, 1, 1, 0, 1];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const mat = toon('#ffffff', { map: rampTexture(), side: THREE.DoubleSide, unique: true });
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    g.add(m);
    // ink side edges via thin strips
  }
  // side walls & body
  const sideMat = toon('#a9b9b5');
  for (const xx of [x0, x1]) {
    const geo = new THREE.BufferGeometry();
    const X = xx;
    const yb = -1.85;
    // quad side: top edge from (zTop,yTop) to (zBot,yBot), bottom to yb
    const pos = [X, yb, zTop, X, yTop, zTop, X, yBot, zBot, X, yb, zBot];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(xx === x0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, sideMat); m.receiveShadow = true; g.add(m);
    addEdges(m, 30, '#29474f', 0.65);
    // low side curb on the ramp
    const len = Math.hypot(zTop - zBot, yTop - yBot);
    const curb = addBox(g, 0.1, 0.14, len, toon('#c4d0cb'), xx === x0 ? x0 - 0.02 : x1 + 0.02, (yTop + yBot) / 2 + 0.06, (zTop + zBot) / 2, { edges: 30, inkOpacity: 0.55, rotX: Math.atan2(yTop - yBot, zTop - zBot) });
  }
  // top end wall against quay (hidden mostly), bottom lip underwater
  addBox(g, w, 0.6, 0.14, sideMat, (x0 + x1) / 2, 0.95, zTop - 0.06, { cast: false });
  // wet glint strip down the middle of the ramp
  {
    const glintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8faf3'), transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
    const geo = new THREE.BufferGeometry();
    const z0 = 3.9, z1 = 2.75;
    const pos = [x0 + 0.45, rampY(z0) + 0.02, z0, x0 + 0.95, rampY(z0) + 0.02, z0, x0 + 1.0, rampY(z1) + 0.02, z1, x0 + 0.35, rampY(z1) + 0.02, z1];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, glintMat); m.renderOrder = 8; g.add(m);
  }

  // ---------------- overturned wooden skiff, propped on stones
  const sk = addGroup(g, 'skiff');
  sk.position.set(8.8, 0.88, 3.12);
  sk.rotation.y = -Math.PI / 2;
  const inner = addGroup(sk);
  inner.rotation.z = 0.61;
  const SL = 2.14, SW = 0.86, SH = 0.4;
  const woodTex = skiffWoodTexture();
  const woodMat = toon('#ffffff', { map: woodTex, side: THREE.DoubleSide, unique: true });
  {
    const N = 16, M = 4, K = 2 * M + 1;
    const pos = [], uv = [], idx = [];
    const halfW = (t) => (SW / 2) * Math.min(1, Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)) * 0.88 + 0.16, 0.55));
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = -SL / 2 + t * SL;
      const w = halfW(t);
      for (let k = 0; k < K; k++) {
        const port = k <= M;
        const s = port ? 1 - k / M : (k - M) / M;
        const ang = s * Math.PI * 0.5;
        const z = (port ? -1 : 1) * w * Math.sin(ang);
        const y = SH * (1 - Math.pow(Math.cos(ang), 0.85));
        pos.push(x, y, z);
        uv.push(t, k / (K - 1));
      }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) {
      const a = i * K + k, b = a + K, c = a + 1, d = b + 1;
      idx.push(a, c, b, c, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const hull = new THREE.Mesh(geo, woodMat);
    hull.castShadow = true; hull.receiveShadow = true;
    addOutline(hull, 0.024);
    inner.add(hull);
    // keel strip along the top ridge
    const keelPts = [];
    for (let i = 0; i <= 10; i++) { const t = 0.06 + (i / 10) * 0.88; keelPts.push(new THREE.Vector3(-SL / 2 + t * SL, SH + 0.02, 0)); }
    const kg = tubeFromPoints(keelPts, 0.042, 24, 5);
    const km = new THREE.Mesh(kg.geo, toon('#7a5a3d')); km.castShadow = true; inner.add(km);
    // gunwale rim (dark wood) around the opening
    const rimPts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; rimPts.push(new THREE.Vector3(-SL / 2 + t * SL, 0.012, -halfW(t))); }
    for (let i = 12; i >= 0; i--) { const t = i / 12; rimPts.push(new THREE.Vector3(-SL / 2 + t * SL, 0.012, halfW(t))); }
    const rc = new THREE.CatmullRomCurve3(rimPts, true, 'centripetal');
    const rm = new THREE.Mesh(new THREE.TubeGeometry(rc, 70, 0.042, 6, true), toon('#6f5239'));
    rm.castShadow = true; inner.add(rm);
    // ribs across the hull (darker strips)
    for (const rx of [-0.62, -0.18, 0.28, 0.68]) {
      const t = (rx + SL / 2) / SL;
      const w = halfW(t);
      const rpts = [];
      for (let k = 0; k <= 8; k++) {
        const s = k / 8;
        const ang = s * Math.PI * 0.5;
        const z = (s < 0.5 ? -(1 - s * 2) : (s * 2 - 1)) * w;
        const sy = SH * (1 - Math.pow(Math.cos((s < 0.5 ? 1 - s * 2 : s * 2 - 1) * Math.PI * 0.5), 0.85));
        rpts.push(new THREE.Vector3(rx, sy + 0.025, z));
      }
      const rb = tubeFromPoints(rpts, 0.024, 14, 4);
      const rbm = new THREE.Mesh(rb.geo, toon('#896646')); rbm.castShadow = false; inner.add(rbm);
    }
    // inner cross seats (visible from below at the open end)
    for (const bx of [-0.55, 0.15, 0.62]) addBox(inner, 0.16, 0.035, SW * 0.68, toon('#a27e58'), bx, 0.1, 0, { edges: 30, inkOpacity: 0.5 });
    // faded painted number on the top (upside-down hull) - small decal on curved surface approximated flat near keel
    const numTex = canvasTexture(128, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctext(ctx, '潮-12', w / 2, h / 2, `900 48px ${FONT_SERIF}`, 'rgba(54,104,120,0.85)');
    });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), basic('#ffffff', { map: numTex, transparent: true, depthWrite: false }));
    num.position.set(0.12, SH * 0.93, 0.29); num.rotation.x = -1.02; inner.add(num);
  }
  // support stones & blocks under the skiff
  addBox(g, 0.34, 0.22, 0.28, toon('#a7b6b1'), 8.42, 0.99, 3.42, { edges: 30, rotY: 0.3, outline: 0.016 });
  addBox(g, 0.3, 0.24, 0.26, toon('#8fa29f'), 9.18, 1.0, 3.48, { edges: 30, rotY: -0.2, outline: 0.016 });
  addBox(g, 0.34, 0.26, 0.3, toon('#b1bfba'), 8.55, 0.9, 2.95, { edges: 30, rotY: 0.12, outline: 0.014 });
  // mooring rope tying the skiff to a stake on the quay
  {
    const stake = addGroup(g);
    stake.position.set(9.6, 0, 4.28);
    addCyl(stake, 0.05, 0.07, 0.62, 8, toon('#7a5f45'), 0, TOP + 0.28, 0, { outline: 0.014 });
    const ropePts = [[9.58, TOP + 0.45, 4.26], [9.45, TOP + 0.32, 4.12], [9.3, 1.34, 4.02], [9.14, 1.18, 3.92], [9.02, 1.1, 3.86]];
    const rg = tubeFromPoints(ropePts, 0.03, 16, 5);
    const rmesh = new THREE.Mesh(rg.geo, toon('#c39864')); rmesh.castShadow = true; g.add(rmesh);
  }
  S.skiff = { rampY, zTop, zBot, x0, x1 };
  S.markReflect(g);
  return g;
}

/* ================================================================== windsock & flags */
function buildWindsock(S, parent) {
  const g = addGroup(parent, 'windsock');
  g.position.set(8.25, TOP, 6.65);
  const poleMat = toon('#e4e8df');
  const dark = toon('#31545c');
  addCyl(g, 0.26, 0.3, 0.14, 12, toon('#aab9b4'), 0, 0.07, 0, { outline: 0.02 });
  addCyl(g, 0.05, 0.07, 3.72, 10, poleMat, 0, 1.95, 0, { outline: 0.02 });
  for (const yy of [0.5, 1.8, 3.1, 3.78]) addCyl(g, 0.085, 0.085, 0.06, 10, dark, 0, yy, 0, { outline: 0.014 });
  addSphere(g, 0.07, toon('#d8b25a'), 0, 3.86, 0, { outline: 0.014 });
  // swivel collar
  addCyl(g, 0.11, 0.11, 0.07, 10, dark, 0, 3.68, 0, {});
  // guy wires
  for (const [dx, dz] of [[1.2, 0.4], [-0.9, 0.9], [-0.7, -0.8]]) {
    const a = new THREE.Vector3(0, 3.35, 0), b = new THREE.Vector3(dx, 0.05, dz);
    const mid = a.clone().lerp(b, 0.5); mid.y -= 0.06;
    const { geo } = tubeFromPoints([a, mid, b], 0.01, 8, 4);
    const m = new THREE.Mesh(geo, basic('#3e5458')); g.add(m);
  }
  // windsock group pointing downwind
  const ws = addGroup(g, 'sock');
  ws.position.set(0, 3.68, 0);
  const flowAng = Math.atan2(-0.62, -0.78); // local +X mapped to wind flow (-0.78,+0.62)
  ws.rotation.y = flowAng + 0.35;
  // sock mesh: rings along +X, mouth radius .21 -> tail .085
  const L = 0.96, rings = 10, radial = 12;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    const r = lerp(0.165, 0.06, Math.pow(u, 0.85)) * (1.0 + 0.04 * Math.sin(u * 9.0));
    const x = 0.1 + u * L;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      pos.push(x, Math.sin(a) * r, Math.cos(a) * r);
      uv.push(u, j / radial);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: S.U.time, uWind: S.U.wind, uGust: S.U.gust, uGustFront: S.U.gustFront,
      uMap: { value: windSockTexture() }, uPhase: { value: 0.4 },
    },
    vertexShader: /* glsl */`
      uniform float uTime, uWind, uGust, uGustFront, uPhase;
      varying vec2 vUv; varying float vShade; varying vec3 vN; varying float vWind;
      ${GUST_FN}
      void main(){
        vUv = uv;
        vec3 p = position;
        vec4 wp0 = modelMatrix * vec4(p, 1.0);
        float gf = gustHere(wp0.xyz);
        float windHere = clamp(0.25 + uWind * 0.8 + gf * 1.7, 0.0, 2.1);
        vWind = windHere;
        float u = uv.x;
        float t = uTime;
        // droop more when wind is weak; straighten in gust
        float droop = (0.92 - 0.58 * min(windHere, 1.5)) * u * (0.35 + 0.65 * u) * 1.15;
        p.y -= droop;
        p.z += sin(u * 6.0 - t * (4.2 + 3.2 * windHere) + uPhase) * (0.10 + 0.10 * windHere) * u
             + sin(u * 11.0 - t * 7.5 + uPhase * 1.7) * 0.035 * u;
        p.y += cos(u * 5.0 - t * 3.8 + uPhase) * 0.055 * u * windHere;
        // mouth sways around its collar
        p.y += sin(t * 1.1 + uPhase) * 0.04 * (1.0 - u) * (0.4 + windHere);
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying float vWind;
      void main(){
        vec4 tx = texture2D(uMap, vUv);
        vec3 col = tx.rgb;
        // cel-ish band shading across the sock
        float band = 0.78 + 0.24 * smoothstep(-0.4, 0.6, sin(vUv.y * 6.2831 + 0.6));
        col *= band;
        col += vec3(0.20, 0.16, 0.08) * smoothstep(0.5, 1.3, vWind) * 0.35;
        gl_FragColor = vec4(col, 0.97);
        #include <colorspace_fragment>
      }`,
  });
  const sock = new THREE.Mesh(geo, mat);
  sock.castShadow = true; sock.frustumCulled = false;
  ws.add(sock);
  // mouth ring (metal)
  const mr = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.02, 6, 20), dark);
  mr.rotation.y = Math.PI / 2; mr.position.x = 0.1; ws.add(mr);
  // small flag on the pole below the sock
  const ftex = flagCanvas('#e9783f', '#f1ebd4', 3, true);
  makeFlagMesh(S, g, { x: 0.06, y: 3.1, z: 0.0, w: 0.56, h: 0.34, tex: ftex, axisX: 1, phase: 0.8, rotY: 0.4 });
  S.markReflect(g);
  S.windsock = { group: g, poleTop: new THREE.Vector3(8.25, TOP + 3.68, 6.65) };
  return g;
}

function addBunting(S, parent, a, b, count = 5, sag = 0.25, seed = 1) {
  // rope with small triangular flags hanging
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10; const p = a.clone().lerp(b, u); p.y -= Math.sin(Math.PI * u) * sag; pts.push(p);
  }
  const { geo } = tubeFromPoints(pts, 0.012, 20, 4);
  parent.add(new THREE.Mesh(geo, basic('#35525a')));
  const cols = [['#e9783f', '#f2ecd8'], ['#4d8b90', '#eef0e0'], ['#e9bf4d', '#f2ecd8'], ['#cf5a4c', '#f2ecd8']];
  const curve = new THREE.CatmullRomCurve3(pts);
  const rng = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const u = (i + 0.7) / (count + 0.4);
    const p = curve.getPoint(u);
    const tex = flagCanvas(cols[i % cols.length][0], cols[i % cols.length][1], 1, true);
    makeFlagMesh(S, parent, { x: p.x, y: p.y - 0.01, z: p.z, w: 0.22, h: 0.28, tex, axisX: 0, phase: rng() * 4, rotY: Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, opacity: 0.96 });
  }
}

/* ================================================================== quay wall extras: barnacles, ladders, puddles */
function buildWallDetails(S, parent) {
  // barnacles / oysters (instanced)
  const geo = new THREE.SphereGeometry(1, 6, 4, 0, TAU, 0, Math.PI * 0.55);
  geo.scale(1, 0.55, 1);
  const mat = toon('#ffffff');
  const N = 190;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const rng = mulberry32(553);
  const yQ = (y) => y; // world y
  for (let i = 0; i < N; i++) {
    const front = i < 105;
    let x, y, z, ry;
    if (front) {
      x = -3.6 + rng() * 13.3; z = 3.978; ry = Math.PI; // face -z
      // skip steps/ramp areas? fine
      if (x > 8.0 && x < 9.6) x -= 2.4;
      y = -0.55 + rng() * 0.85;
    } else {
      z = -9.5 + rng() * 13.1; x = -3.978; ry = Math.PI / 2; // face +x
      y = -0.55 + rng() * 0.85;
    }
    // cluster more near waterline
    if (rng() < 0.5) y = -0.2 + rng() * 0.45;
    const s = 0.03 + rng() * 0.065;
    dummy.position.set(x + (front ? 0 : 0.018), y, z + (front ? -0.018 : 0));
    dummy.rotation.set(front ? Math.PI / 2 : 0, ry, 0);
    if (!front) dummy.rotation.set(0, 0, -Math.PI / 2);
    dummy.scale.set(s * (0.8 + rng() * 0.6), s * (0.8 + rng() * 0.6), s);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    const c = rng();
    if (c < 0.5) col.setRGB(0.78 + rng() * 0.12, 0.78 + rng() * 0.1, 0.7 + rng() * 0.12);
    else if (c < 0.8) col.setRGB(0.52 + rng() * 0.1, 0.5 + rng() * 0.1, 0.48 + rng() * 0.1);
    else col.setRGB(0.56, 0.44, 0.46);
    inst.setColorAt(i, col);
  }
  inst.receiveShadow = false; inst.castShadow = false;
  parent.add(inst);

  // rusty iron ladders
  const rust = toon('#8c5b3e');
  const rustD = toon('#6e4632');
  const addLadder = (x, z, ry, yTop, yBot, facing) => {
    const g = addGroup(parent, 'wallLadder');
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const h = yTop - yBot;
    for (const sx of [-0.19, 0.19]) {
      addCyl(g, 0.024, 0.024, h, 6, rust, sx, (yTop + yBot) / 2, -0.07, { outline: 0.01 });
      // wall brackets
      for (const yy of [yBot + 0.2, (yTop + yBot) / 2, yTop - 0.2]) addBox(g, 0.05, 0.04, 0.1, rustD, sx, yy, -0.02, { cast: false });
    }
    const n = Math.round(h / 0.26);
    for (let i = 0; i < n; i++) {
      const yy = yBot + 0.15 + i * 0.27;
      if (yy > yTop - 0.05) break;
      addCyl(g, 0.019, 0.019, 0.4, 6, i % 3 === 0 ? rustD : rust, 0, yy, -0.07, { rotZ: Math.PI / 2 });
    }
    return g;
  };
  // front wall: facing -z, at x=4.65, wall z=3.98
  addLadder(4.62, 3.94, 0, 1.18, -0.72, -1);
  // left quay wall: facing +x at z=-2.72, x=-3.94; rotate y=+PI/2 so local -z? ladder offset toward +x
  addLadder(-3.95, -2.72, Math.PI / 2, 1.18, -0.65, 1);
  // drainage pipes
  for (const [px, pz, ry] of [[6.2, 3.955, 0], [1.35, 3.955, 0], [-3.955, -4.9, Math.PI / 2], [-3.955, 3.2, Math.PI / 2]]) {
    const pg = addGroup(parent);
    pg.position.set(px, 0.34, pz); pg.rotation.y = ry;
    addCyl(pg, 0.075, 0.075, 0.16, 10, rustD, 0, 0, -0.04, { rotX: Math.PI / 2, outline: 0.012 });
    addCyl(pg, 0.06, 0.06, 0.02, 10, toon('#1f3238'), 0, 0, -0.125, { rotX: Math.PI / 2, cast: false });
  }
  // quay edge bollard rings (wall rings) along front & left walls
  for (const [x, z, ry] of [[3.4, 3.965, 0], [7.55, 3.965, 0], [-3.965, -6.0, Math.PI / 2], [-3.965, -1.75, Math.PI / 2]]) {
    const rg = addGroup(parent);
    rg.position.set(x, 0.86, z); rg.rotation.y = ry;
    addBox(rg, 0.18, 0.2, 0.035, toon('#475e62'), 0, 0, -0.02, { edges: 30 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 6, 14), toon('#3a4d52'));
    ring.position.set(0, -0.07, -0.06); ring.rotation.x = 0.15; ring.castShadow = true; rg.add(ring);
  }
}

/* ================================================================== quay puddles */
function buildPuddles(S, parent) {
  addPuddle(S, parent, 2.16, TOP + 0.008, 4.93, 1.25, 0.74, { strength: 1.0, seed: 1.2, ripples: 1.2, tint: '#123f48', baseAlpha: 0.8, blockScale: 1.0, rotY: 0.18 });
  addPuddle(S, parent, -0.32, TOP + 0.008, 7.05, 1.8, 0.92, { strength: 1.0, seed: 2.7, ripples: 1.0, tint: '#123f48', baseAlpha: 0.8, blockScale: 0.9, rotY: -0.12 });
  addPuddle(S, parent, -6.05, TOP + 0.008, 7.35, 1.55, 0.82, { strength: 0.95, seed: 3.9, ripples: 1.0, tint: '#123f48', baseAlpha: 0.78, blockScale: 1.1, rotY: 0.1 });
  addPuddle(S, parent, -4.4, TOP + 0.008, 4.55, 1.18, 0.64, { strength: 0.9, seed: 4.6, ripples: 1.0, tint: '#123f48', baseAlpha: 0.76, blockScale: 1.2, rotY: -0.25 });
  addPuddle(S, parent, 6.95, TOP + 0.008, 5.4, 1.45, 0.75, { strength: 0.98, seed: 5.4, ripples: 1.0, tint: '#123f48', baseAlpha: 0.8, blockScale: 1.0, rotY: 0.2 });
  addPuddle(S, parent, 4.35, TOP + 0.008, 8.75, 1.0, 0.56, { strength: 0.9, seed: 6.2, ripples: 0.9, tint: '#123f48', baseAlpha: 0.76, blockScale: 1.2, rotY: -0.1 });
}

/* foreground catch: a pallet with an open fish box, a cooler and a lifebuoy by the puddle */
function buildForegroundCatch(S, parent) {
  const wood = toon('#b58d60'), woodDark = toon('#8e6a47'), woodLight = toon('#c79f70');
  // wooden pallet
  const pg = addGroup(parent, 'pallet');
  pg.position.set(6.05, TOP, 8.78); pg.rotation.y = 0.16;
  for (let i = 0; i < 5; i++) addBox(pg, 1.0, 0.028, 0.135, i % 2 ? wood : woodLight, 0, 0.115, -0.32 + i * 0.16, { edges: 30, inkOpacity: 0.55 });
  for (const xx of [-0.4, 0, 0.4]) {
    addBox(pg, 0.12, 0.075, 0.78, woodDark, xx, 0.06, 0, { edges: 30, inkOpacity: 0.5 });
    for (const zz of [-0.33, 0.33]) addBox(pg, 0.12, 0.035, 0.12, woodDark, xx, 0.018, zz, { cast: false });
  }
  // open styrofoam box with the morning catch and crushed ice
  const fb = addGroup(pg, 'openFishBox'); fb.position.set(-0.04, 0.13, 0.02); fb.rotation.y = 0.08;
  addBox(fb, 0.68, 0.26, 0.46, toon('#f1f0e6'), 0, 0.13, 0, { edges: 30, inkOpacity: 0.55 });
  addBox(fb, 0.72, 0.05, 0.50, toon('#dfe7e3'), 0, 0.245, 0, { edges: 30, inkOpacity: 0.4 });
  addBox(fb, 0.60, 0.03, 0.38, toon('#314c55'), 0, 0.25, 0, { cast: false });
  addBox(fb, 0.52, 0.015, 0.075, toon('#3a6f8e'), 0, 0.15, 0.233, { cast: false });
  const fishCols = ['#83a9c4', '#9bbdd1', '#c2d5dc', '#739bb7', '#adc8d5'];
  for (let i = 0; i < 5; i++) {
    const fx = -0.21 + i * 0.105, fz = (i % 2 ? 0.075 : -0.07) + (i % 3 - 1) * 0.02;
    const fish = addSphere(fb, 0.093, toon(fishCols[i]), fx, 0.305 + (i % 2) * 0.008, fz, { sx: 1.82, sy: 0.6, sz: 0.55, ws: 10, hs: 7, outline: 0.012 });
    fish.rotation.y = (i - 2) * 0.12;
    addBox(fb, 0.09, 0.09, 0.02, toon(fishCols[(i + 2) % 5]), fx - 0.168, 0.305, fz, { rotY: (i - 2) * 0.12 + 0.5, rotZ: Math.PI / 4, cast: false });
    addSphere(fb, 0.012, toon('#1f3b49'), fx + 0.1, 0.335, fz + 0.036, { ws: 6, hs: 5, cast: false });
  }
  const ice = [[-0.26, 0.31, 0.14], [0.2, 0.315, -0.12], [0.25, 0.32, 0.1], [-0.09, 0.32, -0.15]];
  for (const [ix, iy, iz] of ice) addBox(fb, 0.06, 0.048, 0.058, toon('#d7f0ed'), ix, iy, iz, { rotY: ix * 3, rotZ: iz * 2, cast: false, edges: 24, inkOpacity: 0.28 });
  // closed cooler beside the pallet
  const cg = addGroup(parent, 'cooler'); cg.position.set(5.28, TOP, 8.72); cg.rotation.y = -0.12;
  addBox(cg, 0.56, 0.30, 0.4, toon('#eef0e7'), 0, 0.15, 0, { edges: 30, inkOpacity: 0.55 });
  addBox(cg, 0.6, 0.075, 0.44, toon('#3e7fa1'), 0, 0.335, 0, { edges: 30, inkOpacity: 0.55 });
  addBox(cg, 0.1, 0.045, 0.05, toon('#e8c66c'), 0, 0.29, 0.225, { cast: false });
  const hd = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 5, 10, Math.PI), toon('#e8e9dd'));
  hd.position.set(0, 0.375, -0.01); hd.rotation.y = Math.PI / 2; cg.add(hd);
  const lbl = canvasTexture(128, 64, (ctx, w, hh) => {
    ctx.fillStyle = '#e9eadf'; ctx.fillRect(0, 0, w, hh);
    ctx.strokeStyle = '#3a6f8e'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, hh - 4);
    ctext(ctx, '鮮魚', w / 2, hh / 2 + 1, `800 30px ${FONT_JP}`, '#2f5f7a');
  });
  const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), basic('#ffffff', { map: lbl }));
  lp.position.set(0, 0.15, 0.203); cg.add(lp);
  // orange/white lifebuoy leaning by the cooler at the puddle edge
  const ring = addGroup(parent, 'quayLifeRing'); ring.position.set(4.84, TOP + 0.34, 8.3); ring.rotation.y = 0.32; ring.rotation.x = -0.16;
  const tor = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 10, 24), toon('#e9773f')); tor.castShadow = true; addOutline(tor, 0.018); ring.add(tor);
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.073, 8, 5, Math.PI * 0.28), toon('#f0e8d2'));
    band.rotation.z = i * Math.PI / 2 + Math.PI * 0.1; band.castShadow = true; ring.add(band);
  }
  const grab = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.012, 5, 24), toon('#d6c7a4')); ring.add(grab);
}

/* small traces of the harbour cat: a water bowl by the skiff shelter and tiny wet paw prints */
function buildCatCorner(S, parent) {
  // blue enamel water bowl with a few kibbles, just outside the skiff shelter
  const bg = addGroup(parent, 'catBowl');
  bg.position.set(8.7, TOP, 4.9);
  addCyl(bg, 0.12, 0.09, 0.055, 16, toon('#4d88a2'), 0, 0.028, 0, { outline: 0.012 });
  addCyl(bg, 0.098, 0.098, 0.012, 16, toon('#2e4d59'), 0, 0.05, 0, { cast: false });
  addCyl(bg, 0.083, 0.083, 0.01, 16, toon('#bfe4e2'), 0, 0.058, 0, { cast: false });
  const kr = mulberry32(41);
  for (let i = 0; i < 5; i++) {
    const a = kr() * TAU, rr = kr() * 0.055;
    addSphere(bg, 0.013, toon(i % 2 ? '#c48e58' : '#8d6a45'), Math.cos(a) * rr, 0.064, Math.sin(a) * rr, { ws: 6, hs: 4, cast: false });
  }
  // wet paw-print trail wandering from the shelter toward the sitting spots
  const pawTex = canvasTexture(512, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rngP = mulberry32(207);
    for (let i = 0; i < 13; i++) {
      const x = 24 + i * 36 + (rngP() - 0.5) * 8;
      const y = 80 + (i % 2 ? 1 : -1) * 15 + (rngP() - 0.5) * 10;
      ctx.save();
      ctx.translate(x, y); ctx.rotate((rngP() - 0.5) * 0.3 + (i % 2 ? 0.12 : -0.12));
      ctx.fillStyle = `rgba(34,66,74,${0.30 + rngP() * 0.12})`;
      ctx.beginPath(); ctx.ellipse(1.5, 0, 5.8, 5.2, 0, 0, TAU); ctx.fill();
      for (const [tx, ty] of [[-6.5, -5.2], [-8.6, -1.8], [-8.6, 1.8], [-6.5, 5.2]]) {
        ctx.beginPath(); ctx.ellipse(tx, ty, 1.9, 2.4, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  });
  const pawMat = new THREE.MeshBasicMaterial({ map: pawTex, transparent: true, opacity: 0.62, depthWrite: false, fog: false });
  const pawGeo = new THREE.PlaneGeometry(2.5, 0.78); pawGeo.rotateX(-Math.PI / 2);
  const paw = new THREE.Mesh(pawGeo, pawMat);
  paw.position.set(7.25, TOP + 0.0056, 5.02); paw.rotation.y = -0.06; paw.renderOrder = 2; parent.add(paw);
  // fallen hydrangea petals resting on the nearby puddle and damp concrete
  const petalCols = ['#8ea9e4', '#a48fd6', '#e3d4ee', '#c3a4d8', '#7f9edd', '#d7a8cf'];
  const petals = [
    [6.78, 5.22, 0.2], [7.12, 5.48, 1.1], [6.56, 5.62, 2.2], [7.36, 5.3, 0.7],
    [8.02, 4.86, 1.5], [6.15, 5.28, 2.8],
  ];
  petals.forEach(([px, pz, rot], i) => {
    const m = addSphere(parent, 0.042, toon(petalCols[i % petalCols.length]), px, TOP + 0.014, pz, { sx: 1.0, sy: 0.12, sz: 0.58, ws: 12, hs: 6, cast: false, outline: 0.003 });
    m.rotation.y = rot;
  });
}

/* soft wet-sheen, lamp light pools, footprint trail and rain puddles of light on the concrete */
function buildWetDecals(S, parent) {
  const rng = mulberry32(913);
  const warmTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, 62);
    g.addColorStop(0, 'rgba(255,240,204,0.92)');
    g.addColorStop(0.42, 'rgba(255,228,174,0.38)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const streakTex = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 28; i++) {
      const len = w * (0.3 + rng() * 0.62);
      const x = (w - len) / 2 + (rng() - 0.5) * 26;
      const y = h / 2 + (rng() - 0.5) * h * 0.62;
      const g = ctx.createLinearGradient(x, 0, x + len, 0);
      const a = 0.10 + rng() * 0.22;
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, len, 1.2 + rng() * 2.6);
    }
  });
  const footTex = canvasTexture(128, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 15; i++) {
      const y = 28 + i * 31;
      const side = i % 2 ? 1 : -1;
      const x = w / 2 + side * (13 + rng() * 4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(side * 0.13 + (rng() - 0.5) * 0.08);
      ctx.fillStyle = `rgba(26,58,66,${0.42 + rng() * 0.16})`;
      ctx.beginPath(); ctx.ellipse(0, 0, 10, 16, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 21, 8, 8, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  });
  const addDecal = (tex, x, z, w, d, rotY, color, opacity, additive = true) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: new THREE.Color(color), transparent: true, opacity,
      depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, TOP + 0.0065, z); m.rotation.y = rotY;
    m.renderOrder = 4; m.receiveShadow = false; m.castShadow = false;
    parent.add(m);
  };
  // warm pools thrown down by the ring lamps
  addDecal(warmTex, 3.55, 7.65, 2.7, 2.05, 0.1, '#ffe6b2', 0.34);
  addDecal(warmTex, -3.55, 5.28, 2.25, 1.7, -0.08, '#ffe6b2', 0.30);
  addDecal(warmTex, 7.9, 2.9, 1.7, 1.35, 0.2, '#ffe9be', 0.18); // spill from the dynamic boat's stern lamp
  // cool green-white spill from the vending machine lightbox
  if (S.vending && S.vending.pos) {
    addDecal(warmTex, -4.52, S.vending.pos.z, 0.8, 1.75, 0.04, '#dcf8e6', 0.28);
    addDecal(streakTex, -4.46, S.vending.pos.z, 0.42, 1.5, 0.02, '#e4fbed', 0.24);
  }
  // elongated lamp reflections shimmering on the damp concrete
  addDecal(streakTex, 3.55, 6.72, 0.56, 1.85, 0.07, '#ffe9bb', 0.34);
  addDecal(streakTex, -3.55, 4.52, 0.46, 1.55, -0.05, '#ffe9bb', 0.30);
  addDecal(streakTex, 2.35, 6.05, 1.5, 0.42, 0.42, '#ffe4b0', 0.22);
  // soft sky reflections on the wet concrete
  addDecal(streakTex, -2.6, 5.65, 3.1, 0.86, 0.26, '#eafcff', 0.28);
  addDecal(streakTex, 1.3, 6.15, 2.7, 0.62, -0.2, '#eafcff', 0.24);
  addDecal(streakTex, 5.4, 6.65, 2.3, 0.62, 0.16, '#eafcff', 0.22);
  addDecal(streakTex, -6.2, 5.9, 2.5, 0.72, -0.12, '#eafcff', 0.22);
  addDecal(streakTex, 2.8, 8.85, 2.4, 0.58, 0.22, '#eafcff', 0.20);
  addDecal(streakTex, 0.1, 4.55, 1.5, 0.52, 0.02, '#eafcff', 0.22);
  // faint wet footprints wandering from the steps past the umbrella toward the instrument cases
  addDecal(footTex, 1.78, 6.02, 0.8, 3.15, 2.6, '#ffffff', 0.42, false);

  // worn painted mooring-bay numbers and an anchor stencil on the concrete
  {
    const wr = mulberry32(77);
    const wear = (ctx, w, h, n = 34) => {
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.25 + wr() * 0.5})`;
        ctx.beginPath(); ctx.ellipse(wr() * w, wr() * h, 1.5 + wr() * 5, 1 + wr() * 3, wr() * TAU, 0, TAU); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    };
    const numTex = (label) => canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(240,235,215,0.80)'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(64, 64, 50, 0, TAU); ctx.stroke();
      ctext(ctx, label, 64, 66, `800 62px ${FONT_JP}`, 'rgba(240,235,215,0.86)');
      wear(ctx, w, h, 26);
    });
    const anchorTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(236,232,214,0.82)'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(128, 34, 16, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(128, 52); ctx.lineTo(128, 206); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(80, 92); ctx.lineTo(176, 92); ctx.stroke();
      ctx.beginPath(); ctx.arc(128, 138, 74, Math.PI * 0.16, Math.PI * 0.84); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(52, 154); ctx.lineTo(76, 176); ctx.moveTo(204, 154); ctx.lineTo(180, 176); ctx.stroke();
      wear(ctx, w, h, 46);
    });
    const paint = (tex, x, z, size, rotY = 0, opacity = 0.78) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, fog: false });
      const geo = new THREE.PlaneGeometry(size, size); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, TOP + 0.0058, z); m.rotation.y = rotY; m.renderOrder = 2; parent.add(m);
    };
    const bx = [3.02, 3.82, 5.3, 6.86, 9.32];
    bx.forEach((x, i) => paint(numTex(`0${i + 1}`), x + 0.48, 4.78, 0.24, (wr() - 0.5) * 0.2, 0.72));
    paint(anchorTex, 6.95, 6.85, 0.86, 0.22, 0.62);
  }
}

/* ================================================================== entry */
export function buildProps(S) {
  const scene = S.scene;
  const props = addGroup(scene, 'props');
  S.props = { group: props };

  // hazard strips (top of the kerbs)
  addHazardStrip(S, props, -3.86, 0.02, 3.93, 3);
  addHazardStrip(S, props, 1.98, 7.98, 3.93, 5);
  addHazardStrip(S, props, 9.62, 9.98, 3.93, 7);
  addHazardStripZ(S, props, -3.93, -9.9, 3.86, 9);

  buildBollards(S, props);

  // lamp posts & wires
  const L1 = buildLampPost(S, props, 3.55, 7.65, '灯 04');
  const L2 = buildLampPost(S, props, -3.55, 5.28, '灯 03');
  S.lamps = [L1, L2];
  makeWire(S, props, L1.top.clone(), new THREE.Vector3(-4.96, 4.42, 3.22), 0.62, 0.014);
  makeWire(S, props, L1.top.clone(), new THREE.Vector3(-5.24, 4.52, -1.42), 0.95, 0.013);
  makeWire(S, props, L2.top.clone(), L1.top.clone().add(new THREE.Vector3(-0.05, -0.08, -0.05)), 0.5, 0.013);
  makeWire(S, props, L2.top.clone(), new THREE.Vector3(-5.1, 4.45, 3.05), 0.35, 0.012);

  // steps, platform, handrail
  const stepsInfo = buildSteps(S, props);

  // two silver instrument cases on the quay
  buildInstrumentCase(S, props, {
    x: -0.3, z: 8.02, rotY: 0.17, len: 1.52, wid: 0.46, height: 0.2, kind: 'guitar', seed: 5,
    stickers: [
      { x: -0.42, z: 0.02, w: 0.3, h: 0.3, rot: 0.15, lines: [['潮見高校', `800 34px ${FONT_JP}`], ['吹奏楽部', `800 38px ${FONT_JP}`]], bg: '#ece5c8', fg: '#234e57', border: '#234e57' },
      { x: 0.2, z: 0.08, w: 0.2, h: 0.2, rot: -0.2, lines: [['★', '900 84px Arial', '#e27932']], bg: '#f4eedb', fg: '#e27932', border: '#e27932' },
      { x: 0.45, z: -0.07, w: 0.25, h: 0.13, rot: 0.08, lines: [['FRAGILE', '800 40px Georgia', '#bb4a3a']], bg: '#f2ecd8', fg: '#bb4a3a', border: '#bb4a3a' },
    ],
  });
  buildInstrumentCase(S, props, {
    x: 1.1, z: 8.13, rotY: -0.09, len: 1.0, wid: 0.43, height: 0.17, kind: 'oval', seed: 9,
    stickers: [
      { x: -0.18, z: 0.01, w: 0.26, h: 0.24, rot: -0.12, lines: [['2 - A', '900 58px "KaiTi", Arial', '#2b5660'], ['音楽準備室', `700 26px ${FONT_JP}`]], bg: '#ece5cc', fg: '#2b5660', border: '#2b5660' },
      { x: 0.2, z: 0.05, w: 0.19, h: 0.19, rot: 0.2, lines: [['♪', '900 78px Arial', '#347a8c']], bg: '#f3eedc', fg: '#347a8c', border: '#347a8c' },
    ],
  });

  // transparent umbrella leaning by the handrail at the stairs
  const tip = new THREE.Vector3(2.52, TOP + 0.02, 4.72);
  const handleTop = new THREE.Vector3(2.02, TOP + 1.02, 4.14);
  const umb = buildUmbrella(S, props, tip, handleTop);
  S.umbrella = umb;

  // fish crate stacks on the quay
  {
    // stack A: left corner by the waiting room side
    buildFishBox(props, -8.86, TOP, 5.12, { rotY: 0.08 });
    buildFishBox(props, -8.2, TOP, 5.08, { rotY: -0.06 });
    buildFishBox(props, -8.82, TOP + 0.345, 5.12, { rotY: -0.04 });
    buildFishBox(props, -8.22, TOP + 0.345, 5.07, { rotY: 0.07 });
    buildCrate(props, -8.53, TOP + 0.69, 5.1, { rotY: 0.03 });
    buildCrate(props, -8.5, TOP + 0.99, 5.11, { rotY: -0.07, light: true });
    buildCrate(props, -7.42, TOP, 5.28, { rotY: 0.24 });
    buildFishBox(props, -7.45, TOP + 0.3, 5.3, { rotY: 0.28 });
    // stack B: right foreground
    buildFishBox(props, 7.78, TOP, 7.94, { rotY: -0.14 });
    buildFishBox(props, 8.4, TOP, 7.98, { rotY: 0.06 });
    buildCrate(props, 7.82, TOP + 0.35, 7.94, { rotY: -0.1 });
    buildFishBox(props, 8.38, TOP + 0.35, 7.96, { rotY: 0.12 });
    buildCrate(props, 8.12, TOP + 0.69, 7.95, { rotY: 0.05, light: true });
    buildCrate(props, 8.82, TOP, 7.62, { rotY: 0.3, light: true });
    buildFishBox(props, 8.8, TOP + 0.3, 7.62, { rotY: 0.25 });
    // stack C: near lamp & small puddle
    buildFishBox(props, 3.12, TOP, 6.28, { rotY: 0.2 });
    buildCrate(props, 3.16, TOP + 0.35, 6.26, { rotY: 0.15, light: true });
    buildCrate(props, 3.6, TOP, 6.52, { rotY: -0.2 });
    // stack D: far left quay by the warehouse
    buildFishBox(props, -4.68, TOP, -5.95, { rotY: 0.05 });
    buildFishBox(props, -4.66, TOP + 0.345, -5.96, { rotY: -0.06 });
    buildCrate(props, -4.66, TOP + 0.69, -5.95, { rotY: 0.04, light: true });
    buildCrate(props, -4.7, TOP, -0.05 + 0.62, { rotY: 0.1 }); // near vending
    // stack E: rear loading yard behind the warehouse (visible when orbiting around the back)
    buildFishBox(props, -8.98, TOP, -8.86, { rotY: 0.12 });
    buildFishBox(props, -8.3, TOP, -8.92, { rotY: -0.08 });
    buildCrate(props, -8.93, TOP + 0.345, -8.86, { rotY: -0.05, light: true });
    buildFishBox(props, -8.27, TOP + 0.35, -8.92, { rotY: 0.16 });
    buildCrate(props, -8.58, TOP + 0.69, -8.88, { rotY: 0.06 });
    buildCrate(props, -7.36, TOP, -8.7, { rotY: 0.32 });
    buildFishBox(props, -7.38, TOP + 0.3, -8.72, { rotY: 0.26 });
  }

  // net drying rack
  buildNetRack(S, props);

  // winch & davit
  buildWinchDavit(S, props);

  // landing net & buckets
  buildLandingNetBucket(S, props);

  // vending machine
  buildVendingMachine(S, props);

  // harbor signs
  buildHarborSign(S, props);

  // slipway & overturned skiff
  buildSlipway(S, props);

  // windsock
  buildWindsock(S, props);

  // waiting room roof bunting + flags on the roof edge / lamp
  addBunting(S, props,
    new THREE.Vector3(-5.02, 4.22, 3.86), new THREE.Vector3(-5.0, 4.24, 0.55),
    6, 0.16, 31);
  // small flags on lamps
  const flagO = flagCanvas('#e9783f', '#f2ecd8', 3, true);
  const flagT = flagCanvas('#4d8b90', '#eef0e0', 2, true);
  makeFlagMesh(S, props, { x: 4.3, y: TOP + 4.62, z: 7.65, w: 0.42, h: 0.25, tex: flagO, axisX: 1, phase: 1.2, rotY: 0.35 });
  makeFlagMesh(S, props, { x: -4.25, y: TOP + 4.6, z: 5.28, w: 0.38, h: 0.23, tex: flagT, axisX: 1, phase: 3.1, rotY: 0.2 });
  addCyl(props, 0.012, 0.012, 0.45, 5, toon('#2f4d55'), 4.02, TOP + 4.6, 7.65, { rotZ: 1.2, cast: false });

  // quay wall details (barnacles, ladders, pipes, rings)
  buildWallDetails(S, props);

  // puddles on the quay
  buildPuddles(S, props);
  // tiny rain rings jumping all over the wet concrete
  buildQuaySplash(S, props, TOP);
  // pallet with the morning catch, cooler and a lifebuoy by the puddle
  buildForegroundCatch(S, props);
  // traces of the harbour cat: water bowl, paw prints and fallen petals
  buildCatCorner(S, props);
  // damp sheen, lamp pools and the wet footprints left by whoever just walked away
  buildWetDecals(S, props);

  // quay drain cover 3D + extra small stones
  addBox(props, 0.5, 0.025, 0.32, toon('#526f73'), 3.72, TOP + 0.014, 6.02, { edges: 30, inkOpacity: 0.7, cast: false });
  for (let i = -3; i <= 3; i++) addBox(props, 0.035, 0.02, 0.24, toon('#233c42'), 3.72 + i * 0.062, TOP + 0.031, 6.02, { cast: false });

  S.markReflect(props);
}
