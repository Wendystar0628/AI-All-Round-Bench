import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, mulberry32, canvasTexture, makeCanvas, toon, basic, glassMaterial,
  addBox, addCyl, addSphere, addGroup, addEdges, addOutline, mergeGeos, xform, tubeFromPoints,
  ctext, grunge, roundRect, PALETTE, outlineMaterial,
} from './utils.js';
import { makeCausticMaterial } from './water.js';
import { addPuddle, makeLightShaft } from './puddle.js';

const FONT_JP = '"Yu Gothic", "Yu Gothic UI", "Meiryo", "MS Gothic", sans-serif';
const FONT_SERIF = '"Yu Mincho", "Yu Gothic", "MS Mincho", serif';

function plane(parent, w, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz, opts.order || 'XYZ');
  m.castShadow = opts.cast || false;
  m.receiveShadow = opts.receive !== false;
  if (opts.renderOrder !== undefined) m.renderOrder = opts.renderOrder;
  parent.add(m);
  return m;
}

/* ================================================================== textures */
function corrugatedTexture(base, dark, rust = 0.5, seed = 5, sign = null) {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // vertical ribs
    for (let x = 0; x < w; x += 18) {
      ctx.fillStyle = dark; ctx.globalAlpha = 0.36; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.22; ctx.fillRect(x + 4, 0, 3, h);
      ctx.globalAlpha = 1;
    }
    // panel seams
    for (let x = 0; x < w; x += 256) {
      ctx.fillStyle = 'rgba(40,62,66,0.35)'; ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x + 3, 0, 2, h);
    }
    // weather streaks
    for (let i = 0; i < 80; i++) {
      const x = rng() * w, y = rng() * h * 0.5, len = 60 + rng() * 320;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      const rustCol = rng() < 0.35;
      g.addColorStop(0, rustCol ? 'rgba(150,84,44,0.34)' : 'rgba(62,88,88,0.26)');
      g.addColorStop(1, 'rgba(70,92,88,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 3 + rng() * 8, len);
    }
    // rust blooms
    const nr = Math.round(10 + rust * 16);
    for (let i = 0; i < nr; i++) {
      const x = rng() * w, y = rng() * h, r = 10 + rng() * 42;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(154,82,40,0.55)'); g.addColorStop(0.55, 'rgba(170,98,48,0.25)'); g.addColorStop(1, 'rgba(160,90,48,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 0.8, r * 1.25, rng(), 0, TAU); ctx.fill();
      // drip
      const gg = ctx.createLinearGradient(0, y, 0, y + r * 2.4);
      gg.addColorStop(0, 'rgba(148,80,40,0.42)'); gg.addColorStop(1, 'rgba(148,80,40,0)');
      ctx.fillStyle = gg; ctx.fillRect(x - 2, y, 4 + rng() * 4, r * 2.2);
    }
    // lower wainscot + wet band
    ctx.fillStyle = 'rgba(38,68,76,0.5)'; ctx.fillRect(0, h * 0.86, w, h * 0.14);
    ctx.fillStyle = 'rgba(44,76,82,0.42)'; ctx.fillRect(0, h * 0.83, w, 8);
    const wg = ctx.createLinearGradient(0, h * 0.72, 0, h);
    wg.addColorStop(0, 'rgba(50,84,86,0)'); wg.addColorStop(1, 'rgba(34,66,72,0.55)');
    ctx.fillStyle = wg; ctx.fillRect(0, h * 0.72, w, h * 0.28);
    // rivets along seams
    for (let y = 30; y < h; y += 96) for (let x = 28; x < w; x += 128) {
      ctx.fillStyle = 'rgba(48,68,70,0.55)'; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(230,240,235,0.5)'; ctx.beginPath(); ctx.arc(x - 1, y - 1, 1.6, 0, TAU); ctx.fill();
    }
    if (sign) sign(ctx, w, h, rng);
  }, { aniso: 8 });
}

function warehouseSignDrawer(ctx, w, h, rng) {
  ctx.save();
  // faded painted band
  ctx.translate(w * 0.08, h * 0.15);
  ctx.fillStyle = 'rgba(244,240,222,0.86)';
  ctext(ctx, '潮見漁業協同組合', w * 0.42, 96, `900 104px ${FONT_JP}`, 'rgba(243,238,220,0.88)');
  ctx.fillStyle = 'rgba(214,82,66,0.82)';
  ctext(ctx, '第 2 倉 庫', w * 0.42, 206, `900 84px ${FONT_JP}`, 'rgba(214,82,66,0.84)');
  ctx.strokeStyle = 'rgba(243,238,220,0.7)'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(30, 258); ctx.lineTo(w * 0.86, 258); ctx.stroke();
  ctext(ctx, 'SHIOMI FISHERIES CO-OP  ·  WAREHOUSE No.2', w * 0.42, 302, `700 34px Georgia, serif`, 'rgba(243,238,220,0.78)');
  // simple fish emblem
  ctx.save();
  ctx.translate(w * 0.80, 90);
  ctx.fillStyle = 'rgba(243,238,220,0.85)';
  ctx.beginPath(); ctx.ellipse(0, 0, 82, 40, 0.15, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(62, -2); ctx.lineTo(122, -44); ctx.lineTo(116, 4); ctx.lineTo(126, 44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(52,86,92,0.85)'; ctx.beginPath(); ctx.arc(-42, -8, 8, 0, TAU); ctx.fill();
  ctx.restore();
  // weathering: peel paint with base colour blotches
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(128,154,152,0.55)' : 'rgba(110,140,140,0.4)';
    const x = rng() * w * 0.92, y = rng() * 360 + 20;
    ctx.beginPath(); ctx.ellipse(x, y, 3 + rng() * 18, 2 + rng() * 8, rng() * 3, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // lower windows on this facade (painted dark)
  for (let i = 0; i < 2; i++) {
    const x = 160 + i * 540, y = 540, ww = 190, wh = 130;
    ctx.fillStyle = '#385b62'; roundRect(ctx, x, y, ww, wh, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,232,170,0.75)'; roundRect(ctx, x + 12, y + 12, ww - 24, wh - 24, 4); ctx.fill();
    ctx.strokeStyle = '#27464d'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(x + ww / 2, y + 8); ctx.lineTo(x + ww / 2, y + wh - 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(39,70,77,0.6)'; ctx.lineWidth = 4; ctx.strokeRect(x - 4, y - 4, ww + 8, wh + 8);
  }
}

function whBackWallTexture() {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    const rng = mulberry32(61);
    // top = higher y. lower wainscot concrete at bottom
    ctx.fillStyle = '#cfdad7'; ctx.fillRect(0, 0, w, h);
    // soft plaster variations
    for (let i = 0; i < 60; i++) {
      const x = rng() * w, y = rng() * h, r = 30 + rng() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(104,136,136,0.14)' : 'rgba(255,255,250,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // concrete wainscot
    const g = ctx.createLinearGradient(0, h * 0.68, 0, h);
    g.addColorStop(0, 'rgba(118,148,148,0.65)'); g.addColorStop(1, 'rgba(70,108,112,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, h * 0.68, w, h * 0.32);
    ctx.fillStyle = 'rgba(236,242,234,0.55)'; ctx.fillRect(0, h * 0.68, w, 7);
    // seams
    ctx.strokeStyle = 'rgba(72,100,102,0.32)'; ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 170) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h * 0.68); ctx.stroke(); }
    // damp & drips
    for (let i = 0; i < 16; i++) {
      const x = 40 + rng() * (w - 80), len = 90 + rng() * 250;
      const gg = ctx.createLinearGradient(0, 0, 0, len);
      gg.addColorStop(0, 'rgba(76,112,110,0.35)'); gg.addColorStop(1, 'rgba(76,112,110,0)');
      ctx.fillStyle = gg; ctx.fillRect(x, 0, 5 + rng() * 10, len);
    }
    // peg rail
    ctx.fillStyle = '#7b5c42'; ctx.fillRect(70, 372, w - 140, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(70, 372, w - 140, 3);
    for (let x = 110; x < w - 80; x += 92) { ctx.fillStyle = '#6b4d36'; ctx.beginPath(); ctx.arc(x, 362, 8, 0, TAU); ctx.fill(); }
    grunge(ctx, w, h, rng, 120, ['rgba(62,96,98,0.10)', 'rgba(255,255,255,0.08)'], 22);
  }, { aniso: 8 });
}

function whSideWallTexture() {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    const rng = mulberry32(62);
    ctx.fillStyle = '#c4d2cf'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 50; i++) {
      const x = rng() * w, y = rng() * h, r = 40 + rng() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(82,118,118,0.15)' : 'rgba(250,252,246,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // concrete block wainscot
    ctx.fillStyle = 'rgba(96,130,130,0.6)'; ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.strokeStyle = 'rgba(52,82,86,0.45)'; ctx.lineWidth = 3;
    for (let y = h * 0.7; y < h; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let r = 0; r < 2; r++) for (let x = (r % 2) * 80; x < w; x += 160) {
      ctx.beginPath(); ctx.moveTo(x, h * 0.7 + r * 60); ctx.lineTo(x, h * 0.7 + r * 60 + 60); ctx.stroke();
    }
    // steel columns
    for (const x of [120, w / 2, w - 120]) {
      ctx.fillStyle = 'rgba(56,86,92,0.85)'; ctx.fillRect(x - 14, 0, 28, h * 0.72);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(x - 14, 0, 5, h * 0.72);
    }
    // faded white paint panel lines
    ctx.strokeStyle = 'rgba(242,238,224,0.4)'; ctx.lineWidth = 6;
    ctx.strokeRect(40, 40, w - 80, h * 0.62);
    // rust & damp
    for (let i = 0; i < 12; i++) {
      const x = rng() * w, y = rng() * h * 0.4, len = 80 + rng() * 260;
      const gg = ctx.createLinearGradient(0, y, 0, y + len);
      gg.addColorStop(0, 'rgba(142,82,46,0.35)'); gg.addColorStop(1, 'rgba(142,82,46,0)');
      ctx.fillStyle = gg; ctx.fillRect(x, y, 4 + rng() * 8, len);
    }
    grunge(ctx, w, h, rng, 110, ['rgba(60,94,96,0.10)', 'rgba(255,255,250,0.07)'], 20);
  }, { aniso: 8 });
}

function blackboardTexture() {
  return canvasTexture(1024, 560, (ctx, w, h) => {
    const rng = mulberry32(101);
    ctx.fillStyle = '#27433f'; ctx.fillRect(0, 0, w, h);
    // chalkboard smears
    for (let i = 0; i < 46; i++) {
      const x = rng() * w, y = rng() * h, r = 24 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(220,232,220,0.075)'); g.addColorStop(1, 'rgba(220,232,220,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.strokeStyle = 'rgba(240,240,224,0.85)'; ctx.lineWidth = 4;
    ctext(ctx, '本日のせり価格', 44, 66, `800 62px ${FONT_JP}`, 'rgba(248,246,228,0.94)', 'left');
    ctx.beginPath(); ctx.moveTo(44, 108); ctx.lineTo(w - 56, 108); ctx.stroke();
    const rows = [
      ['アジ', '1kg', '¥1,280', '#f6efcc'],
      ['サバ', '1kg', '¥ 960', '#f6efcc'],
      ['タイ', '1kg', '¥3,400', '#ffe3a6'],
      ['イカ', '1kg', '¥1,650', '#f6efcc'],
      ['タコ', '1kg', '¥2,100', '#f6efcc'],
    ];
    rows.forEach(([name, unit, price, col], i) => {
      const y = 172 + i * 70;
      ctext(ctx, name, 74, y, `700 50px ${FONT_JP}`, col, 'left');
      ctext(ctx, unit, 250, y, `600 36px ${FONT_JP}`, 'rgba(240,238,214,0.78)', 'left');
      ctext(ctx, price, 790, y, `800 54px "Segoe Print", "Yu Gothic", sans-serif`, col, 'right');
      ctx.strokeStyle = 'rgba(232,230,208,0.3)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(60, y + 32); ctx.lineTo(w - 60, y + 32); ctx.stroke();
    });
    // chalk notes and arrow
    ctext(ctx, '※ 値は税込・潮見漁協', 60, h - 40, `600 30px ${FONT_JP}`, 'rgba(238,236,214,0.7)', 'left');
    ctx.save();
    ctx.translate(880, 420); ctx.rotate(-0.3);
    ctx.strokeStyle = 'rgba(255,224,150,0.85)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-44, 0); ctx.lineTo(30, 0); ctx.lineTo(10, -16); ctx.moveTo(30, 0); ctx.lineTo(10, 16); ctx.stroke();
    ctx.restore();
    // chalk dust
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = 'rgba(246,244,230,0.22)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 5, 1 + rng() * 2);
    }
  }, { aniso: 8 });
}

function scaleDialTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const c = w / 2;
    ctx.fillStyle = '#f1eedf'; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2b444a'; ctx.lineWidth = 18; ctx.beginPath(); ctx.arc(c, c, c - 14, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#34565c';
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU, r0 = i % 5 === 0 ? 82 : 94;
      ctx.lineWidth = i % 5 === 0 ? 5 : 2.5;
      ctx.beginPath(); ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); ctx.lineTo(c + Math.sin(a) * 104, c - Math.cos(a) * 104); ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ctext(ctx, String(i), c + Math.sin(a) * 64, c - Math.cos(a) * 64, `700 26px Arial`, '#2b444a');
    }
    ctext(ctx, 'kg', c, c + 42, `700 24px Arial`, '#48676b');
    ctext(ctx, '潮見衡器', c, c - 38, `600 16px ${FONT_JP}`, '#5d7778');
  }, { aniso: 4 });
}

function warehouseFloorTexture() {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    const rng = mulberry32(303);
    ctx.fillStyle = '#849b99'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      const x = rng() * w, y = rng() * h, r = 40 + rng() * 150;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.55 ? 'rgba(40,72,78,0.28)' : 'rgba(176,198,190,0.18)'); g.addColorStop(1, 'rgba(120,150,150,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // expansion joints
    ctx.strokeStyle = 'rgba(40,66,72,0.55)'; ctx.lineWidth = 5;
    for (const x of [0, 256, 512, 768, 1024]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (const y of [0, 340, 680, 1024]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // drain channel
    ctx.fillStyle = 'rgba(42,68,76,0.8)'; ctx.fillRect(0, h * 0.47, w, 26);
    for (let x = 8; x < w; x += 22) { ctx.fillStyle = 'rgba(150,178,172,0.55)'; ctx.fillRect(x, h * 0.47 + 5, 10, 16); }
    // painted safety line near the door (right side of canvas is +x? no matter, decorative)
    ctx.fillStyle = 'rgba(238,202,96,0.55)'; ctx.fillRect(w * 0.86, 40, 26, h - 80);
    // wet shine streaks
    for (let i = 0; i < 18; i++) {
      const x = rng() * w, y = rng() * h;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rng() * 3); ctx.scale(1, 0.3);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 90);
      g.addColorStop(0, 'rgba(214,238,232,0.34)'); g.addColorStop(1, 'rgba(214,238,232,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 90, 0, TAU); ctx.fill(); ctx.restore();
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(50,80,84,0.25)' : 'rgba(220,232,222,0.2)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 5, 1 + rng() * 3);
    }
  }, { aniso: 8 });
}

function rollerTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(404);
    ctx.fillStyle = '#b3c6c4'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      const g = ctx.createLinearGradient(0, y, 0, y + 32);
      g.addColorStop(0, 'rgba(240,246,238,0.55)'); g.addColorStop(0.25, 'rgba(150,176,176,0.15)');
      g.addColorStop(0.85, 'rgba(52,80,86,0.45)'); g.addColorStop(1, 'rgba(30,54,62,0.75)');
      ctx.fillStyle = g; ctx.fillRect(0, y, w, 32);
    }
    // rust drips + scuffs
    for (let i = 0; i < 10; i++) {
      const x = rng() * w, len = 30 + rng() * 120;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(154,86,48,0.5)'); g.addColorStop(1, 'rgba(154,86,48,0)');
      ctx.fillStyle = g; ctx.fillRect(x, rng() * 100, 4 + rng() * 7, len);
    }
    // faded notice
    ctx.fillStyle = 'rgba(242,238,220,0.8)'; ctx.fillRect(82, 96, 104, 58);
    ctext(ctx, '安全第一', 134, 114, `700 22px ${FONT_JP}`, '#3c5f64');
    ctext(ctx, '潮見漁協', 134, 139, `600 16px ${FONT_JP}`, '#56757a');
  }, { aniso: 8 });
}

function roofTile(base, dark, seed = 7) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = dark; ctx.globalAlpha = 0.5; ctx.fillRect(0, y, w, 4);
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.2; ctx.fillRect(0, y + 4, w, 2); ctx.globalAlpha = 1;
    }
    for (let x = 0; x < w; x += 24) {
      ctx.fillStyle = dark; ctx.globalAlpha = 0.36; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.16; ctx.fillRect(x + 4, 0, 2, h); ctx.globalAlpha = 1;
    }
    const rng = mulberry32(seed);
    grunge(ctx, w, h, rng, 70, ['rgba(26,54,58,0.12)', 'rgba(230,244,236,0.10)'], 18);
    for (let i = 0; i < 5; i++) {
      const x = rng() * w, y = rng() * h * 0.5, len = 30 + rng() * 90;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, 'rgba(152,84,46,0.4)'); g.addColorStop(1, 'rgba(152,84,46,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 5 + rng() * 7, len);
    }
  }, { repeat: [2, 2], aniso: 8 });
}

function waitingFloorTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(515);
    ctx.fillStyle = '#d6b98c'; ctx.fillRect(0, 0, w, h);
    const pw = 64;
    for (let i = 0; i < 8; i++) {
      const x = i * pw;
      ctx.fillStyle = i % 2 ? 'rgba(255,244,214,0.16)' : 'rgba(120,86,48,0.10)';
      ctx.fillRect(x, 0, pw, h);
      ctx.fillStyle = 'rgba(92,64,38,0.5)'; ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(255,246,220,0.35)'; ctx.fillRect(x + 3, 0, 2, h);
      for (let y = (i % 2) * 170; y < h; y += 340) { ctx.fillStyle = 'rgba(92,64,38,0.45)'; ctx.fillRect(x, y, pw, 3); }
      // grain
      for (let k = 0; k < 12; k++) {
        ctx.strokeStyle = 'rgba(126,92,54,0.16)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); const yy = rng() * h; ctx.moveTo(x + 6, yy); ctx.bezierCurveTo(x + 22, yy + 8, x + 40, yy - 8, x + pw - 4, yy + 3); ctx.stroke();
      }
    }
    grunge(ctx, w, h, rng, 60, ['rgba(90,64,40,0.08)', 'rgba(255,248,224,0.10)'], 22);
  }, { aniso: 8 });
}

function clapboardTexture(base = '#eee5cf', line = 'rgba(126,106,78,0.3)') {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(88);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 36) {
      ctx.fillStyle = line; ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = 'rgba(255,255,250,0.28)'; ctx.fillRect(0, y + 3, w, 3);
      ctx.fillStyle = 'rgba(120,100,72,0.06)'; ctx.fillRect(0, y + 6, w, 30);
    }
    for (let i = 0; i < 10; i++) {
      const x = rng() * w, y = rng() * h * 0.4, len = 50 + rng() * 150;
      const g = ctx.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, 'rgba(116,104,82,0.20)'); g.addColorStop(1, 'rgba(116,104,82,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 4 + rng() * 8, len);
    }
    grunge(ctx, w, h, rng, 55, ['rgba(90,76,54,0.07)', 'rgba(255,252,238,0.10)'], 20);
  }, { aniso: 8 });
}

function waitingBackTexture() {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    const rng = mulberry32(606);
    ctx.fillStyle = '#e9e1cd'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 45; i++) {
      const x = rng() * w, y = rng() * h, r = 40 + rng() * 120;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(128,112,84,0.10)' : 'rgba(255,250,236,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // lower wood wainscot
    const wh = h * 0.36;
    ctx.fillStyle = '#79a09b'; ctx.fillRect(0, h - wh, w, wh);
    // vertical board lines
    for (let x = 0; x < w; x += 54) {
      ctx.fillStyle = 'rgba(42,78,82,0.35)'; ctx.fillRect(x, h - wh, 3, wh);
      ctx.fillStyle = 'rgba(230,244,238,0.18)'; ctx.fillRect(x + 3, h - wh, 2, wh);
    }
    ctx.fillStyle = '#e8e2cf'; ctx.fillRect(0, h - wh - 16, w, 16);
    ctx.fillStyle = 'rgba(70,100,102,0.5)'; ctx.fillRect(0, h - wh - 4, w, 4);
    // subtle stains near ceiling
    for (let i = 0; i < 8; i++) {
      const x = rng() * w, len = 60 + rng() * 160;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(126,114,88,0.25)'); g.addColorStop(1, 'rgba(126,114,88,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 5 + rng() * 10, len);
    }
    grunge(ctx, w, h, rng, 80, ['rgba(96,86,64,0.07)', 'rgba(255,252,240,0.10)'], 22);
  }, { aniso: 8 });
}

function timetableTexture() {
  return canvasTexture(768, 1024, (ctx, w, h) => {
    const rng = mulberry32(707);
    // aged paper
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f5edd7'); bg.addColorStop(0.6, '#efe4c8'); bg.addColorStop(1, '#e2d3b2');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // sun fade blotches
    for (let i = 0; i < 40; i++) {
      const x = rng() * w, y = rng() * h, r = 30 + rng() * 110;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(180,148,94,0.16)' : 'rgba(255,252,236,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // border
    ctx.strokeStyle = 'rgba(74,112,116,0.7)'; ctx.lineWidth = 6; ctx.strokeRect(22, 22, w - 44, h - 44);
    // header band
    ctx.fillStyle = 'rgba(74,126,130,0.86)'; ctx.fillRect(38, 38, w - 76, 150);
    ctext(ctx, '潮見港 定期船 時刻表', w / 2, 92, `800 54px ${FONT_SERIF}`, 'rgba(250,246,226,0.95)');
    ctext(ctx, '潮見  ⇄  青ヶ島   ·   SHIOMI  FERRY', w / 2, 150, `600 26px ${FONT_JP}`, 'rgba(250,246,226,0.88)');
    // subtitle
    ctext(ctx, '2025年 4月 改正', 70, 238, `600 28px ${FONT_JP}`, 'rgba(70,92,96,0.85)', 'left');
    ctext(ctx, '運航：潮見町渡船組合', w - 70, 238, `600 26px ${FONT_JP}`, 'rgba(70,92,96,0.8)', 'right');
    // table
    const x0 = 60, x1 = w - 60, top = 278, rowH = 104;
    ctx.fillStyle = 'rgba(88,130,132,0.22)'; ctx.fillRect(x0, top, x1 - x0, 64);
    ctext(ctx, '便名', x0 + 90, top + 32, `700 32px ${FONT_JP}`, '#365c62');
    ctext(ctx, '潮見発', x0 + 340, top + 32, `700 32px ${FONT_JP}`, '#365c62');
    ctext(ctx, '青ヶ島着', x0 + 570, top + 32, `700 32px ${FONT_JP}`, '#365c62');
    const rows = [['第 1 便', '07:20', '08:05'], ['第 2 便', '10:40', '11:25'], ['第 3 便', '14:15', '15:00'], ['第 4 便', '17:30', '18:15']];
    rows.forEach((r, i) => {
      const y = top + 64 + i * rowH;
      ctx.strokeStyle = 'rgba(86,112,112,0.45)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      ctx.fillStyle = i % 2 ? 'rgba(255,250,232,0.2)' : 'rgba(120,150,140,0.08)'; ctx.fillRect(x0, y, x1 - x0, rowH);
      ctext(ctx, r[0], x0 + 90, y + 52, `700 38px ${FONT_JP}`, '#3a4c4c');
      ctext(ctx, r[1], x0 + 340, y + 52, `700 42px "Segoe UI", Arial, sans-serif`, '#2f4a50');
      ctext(ctx, r[2], x0 + 570, y + 52, `700 42px "Segoe UI", Arial, sans-serif`, '#2f4a50');
    });
    ctx.strokeStyle = 'rgba(86,112,112,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(x0, top, x1 - x0, 64 + rows.length * rowH);
    // vertical dividers
    for (const x of [x0 + 180, x0 + 410]) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + 64 + rows.length * rowH); ctx.stroke(); }
    // notes
    ctext(ctx, '※ 天候・海象により欠航となる場合があります。', 64, 800, `600 28px ${FONT_JP}`, 'rgba(80,92,86,0.86)', 'left');
    ctext(ctx, '※ 乗船券は船内にてお求めください。', 64, 846, `600 28px ${FONT_JP}`, 'rgba(80,92,86,0.82)', 'left');
    ctext(ctx, 'お問い合わせ  潮見町役場 水産観光課  ☎ 0123-45-6789', 64, 902, `600 24px ${FONT_JP}`, 'rgba(80,92,86,0.76)', 'left');
    // faded red stamp
    ctx.save(); ctx.translate(w - 170, h - 118); ctx.rotate(-0.2);
    ctx.strokeStyle = 'rgba(198,86,72,0.55)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 58, 0, TAU); ctx.stroke();
    ctext(ctx, '潮見町', 0, -10, `700 26px ${FONT_JP}`, 'rgba(198,86,72,0.6)'); ctext(ctx, '渡船', 0, 22, `700 24px ${FONT_JP}`, 'rgba(198,86,72,0.6)');
    ctx.restore();
    // crease lines & stains
    ctx.strokeStyle = 'rgba(110,92,64,0.24)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, h * 0.42); ctx.lineTo(w, h * 0.42 + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.52, 0); ctx.lineTo(w * 0.52 - 6, h); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const x = rng() * w, y = rng() * h, r = 8 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(142,106,62,0.24)'); g.addColorStop(1, 'rgba(142,106,62,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { aniso: 8 });
}

function clockTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const c = w / 2;
    ctx.fillStyle = '#f6f1df'; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(c, c, 20, c, c, c);
    g.addColorStop(0, 'rgba(255,255,245,0.4)'); g.addColorStop(1, 'rgba(160,150,120,0.35)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#28484f';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU, r0 = i % 5 === 0 ? 90 : 104;
      ctx.lineWidth = i % 5 === 0 ? 7 : 2.5;
      ctx.beginPath(); ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); ctx.lineTo(c + Math.sin(a) * 112, c - Math.cos(a) * 112); ctx.stroke();
    }
    for (const [n, a] of [[12, 0], [3, 90], [6, 180], [9, 270]]) {
      const rad = (a * Math.PI) / 180;
      ctext(ctx, String(n), c + Math.sin(rad) * 76, c - Math.cos(rad) * 76, `800 38px Georgia, ${FONT_JP}`, '#2a474e');
    }
    ctext(ctx, 'SHIOMI', c, c + 46, `700 15px Georgia, serif`, 'rgba(52,86,92,0.7)');
    ctext(ctx, 'MARINE CLOCK', c, c - 42, `600 12px Georgia, serif`, 'rgba(52,86,92,0.55)');
    // water stain at edge
    ctx.strokeStyle = 'rgba(160,130,80,0.3)'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(c + 6, c + 4, 92, 1.2, 2.5); ctx.stroke();
  }, { aniso: 4 });
}

function radioFaceTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    // wood front
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#9a6a41'); g.addColorStop(0.5, '#845733'); g.addColorStop(1, '#6c4628');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = 'rgba(60,38,22,0.28)'; ctx.lineWidth = 1.5 + (i % 3);
      const y = 8 + i * 9.4;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + Math.sin(i) * 5, w * 0.6, y - Math.cos(i) * 5, w, y + 2); ctx.stroke();
    }
    // speaker grille
    ctx.fillStyle = '#c9b78e'; roundRect(ctx, 34, 38, 250, 176, 16); ctx.fill();
    ctx.strokeStyle = '#4a3524'; ctx.lineWidth = 6; roundRect(ctx, 34, 38, 250, 176, 16); ctx.stroke();
    ctx.fillStyle = 'rgba(70,50,34,0.75)';
    for (let x = 52; x < 276; x += 16) ctx.fillRect(x, 52, 7, 148);
    ctx.fillStyle = 'rgba(230,210,160,0.35)';
    for (let x = 58; x < 276; x += 16) ctx.fillRect(x, 52, 2, 148);
    // dial window
    const dg = ctx.createLinearGradient(0, 54, 0, 156);
    dg.addColorStop(0, '#ffe6a8'); dg.addColorStop(0.55, '#f3c574'); dg.addColorStop(1, '#d99b4e');
    ctx.fillStyle = dg; roundRect(ctx, 310, 48, 166, 106, 10); ctx.fill();
    ctx.strokeStyle = '#3e2c1e'; ctx.lineWidth = 7; roundRect(ctx, 310, 48, 166, 106, 10); ctx.stroke();
    ctx.strokeStyle = 'rgba(64,44,28,0.85)'; ctx.lineWidth = 3;
    for (let i = 0; i < 11; i++) {
      const x = 326 + i * 14.3;
      ctx.beginPath(); ctx.moveTo(x, 60 + (i % 2) * 6); ctx.lineTo(x, 96); ctx.stroke();
    }
    ctx.strokeStyle = '#b3432e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(388, 62); ctx.lineTo(400, 100); ctx.stroke();
    ctext(ctx, 'FM 80  88  96', 393, 126, `700 19px Arial`, '#5f3c20');
    // brand plate
    ctext(ctx, '潮見電機  SHIOMI', w - 120, 188, `700 24px ${FONT_SERIF}`, 'rgba(244,224,178,0.92)');
    ctext(ctx, 'MODEL SR-58', w - 120, 218, `600 16px Georgia, serif`, 'rgba(240,218,170,0.7)');
    // knobs painted backing
    for (const x of [330, 408, 466]) { ctx.fillStyle = '#d8c49c'; ctx.beginPath(); ctx.arc(x, 222, 13, 0, TAU); ctx.fill(); }
  }, { aniso: 8 });
}

function leafTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#8fd28e'); g.addColorStop(0.5, '#57ad70'); g.addColorStop(1, '#2f7d5e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 60);
    ctx.bezierCurveTo(-52, 40, -60, -24, 0, -60);
    ctx.bezierCurveTo(60, -24, 52, 40, 0, 60);
    ctx.fill();
    // pointed tip & notches
    ctx.fillStyle = '#3f8a64';
    ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(-10, 38); ctx.lineTo(0, 30); ctx.lineTo(10, 38); ctx.closePath(); ctx.fill();
    // veins
    ctx.strokeStyle = 'rgba(206,240,180,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 64); ctx.lineTo(0, -56); ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const y = 30 - i * 20;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(-20, y - 8, -34, y - 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(20, y - 8, 34, y - 24); ctx.stroke();
    }
    ctx.restore();
  }, { aniso: 4 });
}

function streakTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.rotate(-0.55);
    for (const [x, ww, a] of [[-46, 30, 0.55], [-8, 12, 0.4], [34, 22, 0.32]]) {
      const g = ctx.createLinearGradient(x - ww, 0, x + ww, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - ww, -190, ww * 2, 380);
    }
    ctx.restore();
  }, { aniso: 4 });
}

/* ================================================================== small shared helpers */
function addLeaf(parent, mat, x, y, z, s = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2 * s, 0.17 * s), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function buildPothos(S, parent, x, y, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
  const leafMat = toon('#ffffff', { map: leafTexture(), side: THREE.DoubleSide, alphaTest: 0.4, unique: true });
  const potMat = toon('#e2c3a4');
  const soilMat = toon('#4a3a2c');
  addCyl(g, 0.125, 0.095, 0.22, 14, potMat, 0, 0.11, 0, { outline: 0.018 });
  addCyl(g, 0.14, 0.14, 0.035, 14, toon('#d1b08d'), 0, 0.225, 0, { outline: 0.014 });
  addCyl(g, 0.11, 0.11, 0.02, 12, soilMat, 0, 0.235, 0, { cast: false });
  const stemMat = toon('#4d8e58');
  const rng = mulberry32(77);
  // up stems + trailing vines
  const vines = [
    [[0, 0.23, 0], [0.08, 0.5, 0.02], [0.2, 0.68, 0.1], [0.36, 0.72, 0.16]],
    [[0, 0.23, 0], [-0.1, 0.46, -0.04], [-0.26, 0.56, 0.02], [-0.4, 0.52, 0.1]],
    [[0, 0.23, 0], [0.02, 0.24, 0.1], [0.16, 0.1, 0.24], [0.22, -0.04, 0.36], [0.18, -0.14, 0.46]],
    [[-0.03, 0.23, 0], [-0.12, 0.15, 0.12], [-0.26, 0.02, 0.2], [-0.36, -0.08, 0.3], [-0.4, -0.1, 0.42]],
    [[0.02, 0.23, 0], [0.14, 0.32, -0.06], [0.28, 0.34, -0.12], [0.38, 0.28, -0.18]],
  ];
  vines.forEach((pts, vi) => {
    const v3 = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(v3);
    const tg = new THREE.TubeGeometry(curve, 14, 0.012, 5, false);
    const tm = new THREE.Mesh(tg, stemMat); tm.castShadow = true; g.add(tm);
    const nL = 5;
    for (let i = 1; i <= nL; i++) {
      const u = i / (nL + 0.6);
      const p = curve.getPointAt(u);
      const lx = (rng() - 0.5) * 0.8 + (rng() < 0.5 ? 0.9 : -0.9);
      const leaf = addLeaf(g, leafMat, p.x + (rng() - 0.5) * 0.05, p.y + 0.02, p.z + 0.02 + (vi >= 2 ? 0.04 : 0),
        0.85 + rng() * 0.55, -0.3 + rng() * 0.9, lx, (rng() - 0.5) * 1.2 + (vi < 2 ? 0.5 : 1.5));
    }
  });
  return g;
}

function hangingBoots(parent, x, y, z, color = '#e8bd4b', rotY = 0, faceNormal = 'x') {
  // built in local frame hanging from a peg at (0,0,0), toe pointing +z local
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (faceNormal === 'x') g.rotation.y = rotY;
  parent.add(g);
  const bootMat = toon(color);
  const soleMat = toon('#34464a');
  for (const dx of [-0.075, 0.075]) {
    const b = new THREE.Group();
    b.position.set(dx, 0, 0);
    // shaft hanging down
    addCyl(b, 0.062, 0.072, 0.42, 10, bootMat, 0, -0.25, 0.0, { outline: 0.014 });
    // foot pointing forward (+z) at bottom, slightly sideways
    const foot = addCyl(b, 0.07, 0.058, 0.25, 10, bootMat, 0, -0.47, 0.1, { rotX: Math.PI / 2 - 0.15, outline: 0.014 });
    addSphere(b, 0.068, bootMat, 0, -0.5, 0.22, { sx: 1, sy: 0.85, sz: 1.1, ws: 10, hs: 7 });
    // sole
    addBox(b, 0.15, 0.04, 0.32, soleMat, 0, -0.552, 0.11, { edges: 30 });
    // cuff rim
    addCyl(b, 0.075, 0.07, 0.06, 10, toon('#d3a53a'), 0, -0.03, 0, {});
    // strap loop
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 5, 10), soleMat);
    loop.position.set(0, 0.02, 0); loop.rotation.x = Math.PI / 2; b.add(loop);
    g.add(b);
  }
  return g;
}

export function buildFishBox(parent, x, y, z, opts = {}) {
  const { rotY = 0, scale = 1, tilt = 0, mat = null } = opts;
  const g = new THREE.Group();
  g.position.set(x, y + 0.17 * scale, z);
  g.rotation.y = rotY;
  g.rotation.z = tilt;
  g.scale.setScalar(scale);
  parent.add(g);
  const boxMat = mat || defaultFoamMat();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.42), boxMat);
  m.castShadow = true; m.receiveShadow = true;
  addEdges(m, 28, '#31565e', 0.7);
  g.add(m);
  // lid lip
  addBox(g, 0.65, 0.045, 0.45, toon('#e7e8df'), 0, 0.165, 0, { cast: false, edges: 30, inkOpacity: 0.5 });
  return g;
}

let _foamMat = null;
function defaultFoamMat() {
  if (_foamMat) return _foamMat;
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eef0e9'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(190,200,196,0.35)' : 'rgba(255,255,255,0.4)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(120,140,140,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(6, 6, w - 12, h - 12);
    // blue label band
    ctx.fillStyle = 'rgba(58,112,152,0.85)'; ctx.fillRect(0, 166, w, 42);
    ctext(ctx, '潮見漁協  ·  鮮魚', w / 2, 188, `800 28px ${FONT_JP}`, 'rgba(244,246,236,0.95)');
    // fish mark
    ctx.fillStyle = 'rgba(64,118,154,0.8)';
    ctx.beginPath(); ctx.ellipse(128, 76, 62, 28, -0.1, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(184, 66); ctx.lineTo(222, 42); ctx.lineTo(216, 76); ctx.lineTo(224, 106); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eef0e9'; ctx.beginPath(); ctx.arc(92, 68, 5, 0, TAU); ctx.fill();
  }, { aniso: 4 });
  _foamMat = toon('#ffffff', { map: tex, unique: true });
  return _foamMat;
}

let _crateGeo = null;
function crateGeometry() {
  if (_crateGeo) return _crateGeo;
  const geos = [];
  const W_ = 0.6, H_ = 0.3, D_ = 0.42, t = 0.035;
  // bottom slats
  for (let i = 0; i < 4; i++) geos.push(xform(new THREE.BoxGeometry(W_, 0.03, 0.075), { pos: [0, -H_ / 2 + 0.02, -D_ / 2 + 0.07 + i * 0.093] }));
  // side rails: top rim and bottom rim along x (z sides)
  for (const zz of [-D_ / 2, D_ / 2]) {
    geos.push(xform(new THREE.BoxGeometry(W_ + 0.04, 0.055, t), { pos: [0, H_ / 2 - 0.03, zz] }));
    geos.push(xform(new THREE.BoxGeometry(W_ + 0.04, 0.05, t), { pos: [0, -H_ / 2 + 0.05, zz] }));
    // vertical slats on z faces
    for (let i = 0; i < 5; i++) geos.push(xform(new THREE.BoxGeometry(0.055, H_ - 0.06, t * 0.8), { pos: [-W_ / 2 + 0.05 + i * (W_ - 0.1) / 4, 0, zz] }));
    // horizontal mid slat
    geos.push(xform(new THREE.BoxGeometry(W_ + 0.03, 0.045, t * 0.7), { pos: [0, 0.0, zz] }));
  }
  // end faces (x ends)
  for (const xx of [-W_ / 2, W_ / 2]) {
    geos.push(xform(new THREE.BoxGeometry(t, H_, D_ + 0.04), { pos: [xx, 0, 0] }));
    for (const zz of [-D_ / 2 + 0.06, D_ / 2 - 0.06]) geos.push(xform(new THREE.BoxGeometry(t * 0.8, H_ - 0.08, 0.08), { pos: [xx, 0, zz] }));
  }
  // corner posts
  for (const xx of [-W_ / 2, W_ / 2]) for (const zz of [-D_ / 2, D_ / 2]) {
    geos.push(xform(new THREE.BoxGeometry(0.055, H_ + 0.01, 0.055), { pos: [xx, 0, zz] }));
  }
  _crateGeo = mergeGeos(geos);
  return _crateGeo;
}

let _crateMat = null, _crateMat2 = null;
export function buildCrate(parent, x, y, z, opts = {}) {
  const { rotY = 0, scale = 1, light = false } = opts;
  if (!_crateMat) _crateMat = toon('#3d7ea6');
  if (!_crateMat2) _crateMat2 = toon('#5b99b8');
  const m = new THREE.Mesh(crateGeometry(), light ? _crateMat2 : _crateMat);
  m.position.set(x, y + 0.15 * scale, z);
  m.rotation.y = rotY;
  m.scale.setScalar(scale);
  m.castShadow = true; m.receiveShadow = true;
  addEdges(m, 32, '#1f445a', 0.68);
  parent.add(m);
  return m;
}

/* ================================================================== warehouse */
function buildWarehouse(S) {
  const scene = S.scene;
  const wh = addGroup(scene, 'warehouse');
  S.warehouse = { group: wh, center: new THREE.Vector3(-7.42, 2.5, -3.4) };
  const floorY = 1.22;
  const x0 = -9.62, x1 = -5.22, z0 = -5.35, z1 = -1.45;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const wallH = 3.25, topY = floorY + wallH; // 4.47
  const ridgeH = 0.76, ridgeY = topY + ridgeH;
  const doorZ0 = -4.18, doorZ1 = -1.92, doorC = (doorZ0 + doorZ1) / 2;
  const openTop = 2.72;

  // ---------- exterior walls
  const corrMat = toon('#ffffff', { map: corrugatedTexture('#aac1c0', '#5f8a8e', 0.5, 15), unique: true });
  const signMat = toon('#ffffff', { map: corrugatedTexture('#adc3c1', '#608a8d', 0.4, 21, warehouseSignDrawer), unique: true });
  const trimMat = toon('#3c6168');
  const edgeOpts = { edges: 30, inkOpacity: 0.72 };

  // back wall
  addBox(wh, 0.14, wallH, z1 - z0, corrMat, x0 + 0.07, floorY + wallH / 2, cz, edgeOpts);
  // side z0 wall
  addBox(wh, x1 - x0, wallH, 0.14, corrMat, cx, floorY + wallH / 2, z0 + 0.07, edgeOpts);
  // side z1 wall (exterior +z shows the big faded sign)
  {
    const g = new THREE.BoxGeometry(x1 - x0, wallH, 0.14);
    const mats = [corrMat, corrMat, corrMat, corrMat, signMat, corrMat];
    const m = new THREE.Mesh(g, mats);
    m.position.set(cx, floorY + wallH / 2, z1 - 0.07);
    m.castShadow = true; m.receiveShadow = true;
    addEdges(m, 30, '#16353c', 0.72);
    wh.add(m);
  }
  // front +x wall segments around the roller door
  addBox(wh, 0.14, wallH, doorZ0 - z0, corrMat, x1 - 0.07, floorY + wallH / 2, (z0 + doorZ0) / 2, edgeOpts);
  addBox(wh, 0.14, wallH, z1 - doorZ1, corrMat, x1 - 0.07, floorY + wallH / 2, (doorZ1 + z1) / 2, edgeOpts);
  addBox(wh, 0.14, topY - 3.62, doorZ1 - doorZ0, corrMat, x1 - 0.07, (3.62 + topY) / 2, doorC, edgeOpts);
  // corner boards & base plinth trim
  for (const [xx, zz] of [[x1, z0], [x1, z1], [x0, z1]]) {
    addBox(wh, 0.13, wallH + 0.02, 0.13, trimMat, xx - (xx === x1 ? 0.09 : -0.02), floorY + wallH / 2, zz + (zz === z0 ? 0.09 : (zz === z1 ? -0.09 : 0)), { edges: 30, inkOpacity: 0.65 });
  }
  addBox(wh, 0.08, 0.24, z1 - z0 + 0.06, toon('#5f8587'), x1 - 0.01, floorY + 0.13, cz, { cast: false });
  // rear service facade: a painted cooperative sign, service door, louver and drainpipe
  {
    const backSignTex = canvasTexture(512, 160, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(57,92,97,0.78)';
      ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = 'rgba(236,229,207,0.85)'; ctx.lineWidth = 5; ctx.strokeRect(16, 16, w - 32, h - 32);
      ctext(ctx, '潮見漁業協同組合', w / 2, 62, `800 42px ${FONT_SERIF}`, 'rgba(240,233,214,0.92)');
      ctext(ctx, 'SHIOMI FISHERIES CO-OP  ·  STORE No.2', w / 2, 104, '700 18px Georgia, serif', 'rgba(240,233,214,0.78)');
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = 'rgba(240,233,214,0.55)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(w - 100, 122 + i * 8); ctx.quadraticCurveTo(w - 78, 114 + i * 8, w - 56, 122 + i * 8); ctx.quadraticCurveTo(w - 80, 130 + i * 8, w - 100, 122 + i * 8); ctx.stroke();
      }
    });
    const sp = plane(wh, 2.5, 0.78, toon('#d9ded8', { map: backSignTex, unique: true }), x0 - 0.006, 3.42, cz, 0, -Math.PI / 2, 0, { receive: false });
    sp.renderOrder = 1;
    addBox(wh, 0.05, 1.72, 0.78, toon('#a9bfbc'), x0 - 0.03, floorY + 0.86, z1 - 1.18, { edges: 30, inkOpacity: 0.55 });
    addBox(wh, 0.06, 0.09, 0.92, trimMat, x0 - 0.035, floorY + 1.76, z1 - 1.18, { edges: 30, inkOpacity: 0.6 });
    addCyl(wh, 0.03, 0.03, 0.16, 6, toon('#dfe6df'), x0 - 0.065, floorY + 0.95, z1 - 1.42, { cast: false });
    for (let i = 0; i < 4; i++) addBox(wh, 0.025, 0.035, 0.44, toon('#34565d'), x0 - 0.06, 3.08 - i * 0.085, z0 + 1.05, { cast: false });
    addBox(wh, 0.04, 0.42, 0.56, toon('#507579'), x0 - 0.025, 2.99, z0 + 1.05, { edges: 30, inkOpacity: 0.5 });
    addCyl(wh, 0.045, 0.045, wallH - 0.15, 8, toon('#6f9092'), x0 - 0.08, floorY + wallH / 2, z0 + 0.25, {});
  }
  // gable triangles front & back
  {
    const sh = new THREE.Shape();
    sh.moveTo(-(z1 - z0) / 2, 0); sh.lineTo((z1 - z0) / 2, 0); sh.lineTo(0, ridgeH * 0.98); sh.closePath();
    for (const [xx, ry] of [[x1 - 0.07, Math.PI / 2], [x0 + 0.07, -Math.PI / 2]]) {
      const tri = new THREE.Mesh(new THREE.ShapeGeometry(sh), toon('#a4bcbb'));
      tri.position.set(xx, topY, cz);
      tri.rotation.y = ry;
      tri.castShadow = false; tri.receiveShadow = true;
      wh.add(tri);
    }
    // round louver vent in the front gable
    const vent = addCyl(wh, 0.3, 0.3, 0.07, 20, toon('#446a70'), x1 - 0.01, topY + 0.32, cz, { rotZ: Math.PI / 2, cast: false });
    for (let i = -2; i <= 2; i++) addBox(wh, 0.025, 0.045, 0.46, toon('#27464e'), x1 + 0.03, topY + 0.32 + i * 0.09, cz, { cast: false });
  }

  // ---------- roof
  const roofMat = toon('#ffffff', { map: roofTile('#4e7d84', '#315a63', 17), unique: true });
  {
    const half = (x1 - x0) / 2;
    const ang = Math.atan2(ridgeH, half);
    const slopeLen = Math.sqrt(half * half + ridgeH * ridgeH) + 0.46;
    const roofD = (z1 - z0) + 0.72;
    for (const s of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.085, roofD), roofMat);
      const mx = cx + s * (half * 0.5 + 0.1 * s);
      const my = topY + ridgeH * 0.5 + 0.05;
      slab.position.set(mx, my, cz);
      slab.rotation.z = -s * ang;
      slab.castShadow = true; slab.receiveShadow = true;
      addEdges(slab, 32, '#16353c', 0.75);
      wh.add(slab);
    }
    addBox(wh, 0.22, 0.11, roofD + 0.04, toon('#2c515b'), cx, ridgeY + 0.085, cz, { edges: 30, inkOpacity: 0.7 });
    // gutter & downspout on the harbour side
    const eaveX = cx + half + 0.52, eaveY = topY - 0.06;
    addBox(wh, 0.11, 0.11, roofD - 0.1, toon('#6f9092'), eaveX, eaveY, cz, { edges: 30, inkOpacity: 0.5 });
    addCyl(wh, 0.045, 0.045, eaveY - floorY - 0.1, 8, toon('#6f9092'), eaveX - 0.04, (eaveY + floorY) / 2 - 0.05, z1 - 0.22, {});
    addCyl(wh, 0.05, 0.05, 0.22, 8, toon('#6f9092'), eaveX - 0.04, eaveY - 0.02, z1 - 0.22, { rotX: Math.PI / 2 });
    // roof vent
    addBox(wh, 0.36, 0.26, 0.36, toon('#8ca8a6'), cx - 0.5, ridgeY + 0.12, cz - 0.9, { edges: 30 });
    addCyl(wh, 0.28, 0.28, 0.06, 10, toon('#385d64'), cx - 0.5, ridgeY + 0.28, cz - 0.9, { edges: 35 });
    // slim rooftop TV antenna against the sky
    const antM = toon('#35545b');
    addCyl(wh, 0.017, 0.024, 1.05, 6, antM, cx - 0.35, ridgeY + 0.55, cz + 1.35, { cast: false });
    addBox(wh, 0.5, 0.022, 0.022, antM, cx - 0.35, ridgeY + 0.93, cz + 1.35, { cast: false, rotY: 0.5 });
    for (let i = 0; i < 4; i++) addBox(wh, 0.24 - i * 0.03, 0.016, 0.016, antM, cx - 0.47 + i * 0.075, ridgeY + 0.99, cz + 1.35 - 0.03 + i * 0.015, { cast: false, rotY: 0.5 });
    addBox(wh, 0.3, 0.018, 0.018, antM, cx - 0.35, ridgeY + 0.72, cz + 1.35, { cast: false, rotY: 0.5 });
  }

  // ---------- door frame & half-raised roller shutter
  const frameMat = toon('#294c55');
  addBox(wh, 0.12, 2.52, 0.11, frameMat, x1 - 0.01, floorY + 1.26, doorZ0 - 0.02, { edges: 30 });
  addBox(wh, 0.12, 2.52, 0.11, frameMat, x1 - 0.01, floorY + 1.26, doorZ1 + 0.02, { edges: 30 });
  addBox(wh, 0.16, 0.14, doorZ1 - doorZ0 + 0.3, frameMat, x1 - 0.02, 3.69, doorC, { edges: 30 });
  // roll housing
  addBox(wh, 0.34, 0.26, doorZ1 - doorZ0 + 0.34, toon('#9bb4b2'), x1 - 0.04, 3.84, doorC, { edges: 30, inkOpacity: 0.6 });
  addCyl(wh, 0.15, 0.15, doorZ1 - doorZ0 + 0.2, 12, toon('#496e74'), x1 - 0.05, 3.68, doorC, { rotX: Math.PI / 2 });
  // half-lowered curtain: y from 2.72 to 3.62
  {
    const cm = toon('#ffffff', { map: rollerTexture(), unique: true });
    const curtain = addBox(wh, 0.055, 3.62 - openTop, doorZ1 - doorZ0 - 0.04, cm, x1 + 0.045, (openTop + 3.62) / 2, doorC, { edges: 28, inkOpacity: 0.55 });
    addBox(wh, 0.085, 0.075, doorZ1 - doorZ0 - 0.02, toon('#263f46'), x1 + 0.055, openTop - 0.02, doorC, { cast: false });
    // guide rails
    for (const zz of [doorZ0 + 0.035, doorZ1 - 0.035]) addBox(wh, 0.09, 2.5, 0.055, toon('#436970'), x1 + 0.07, floorY + 1.25, zz, {});
  }
  // high windows above the door (glowing panes)
  for (const [zc, ww] of [[-4.58, 0.72], [-3.42, 0.8], [-2.26, 0.72]]) {
    addBox(wh, 0.06, 0.54, ww + 0.12, frameMat, x1 + 0.015, 4.06, zc, { cast: false, edges: 30, inkOpacity: 0.6 });
    const pane = plane(wh, ww, 0.42, basic('#fff1c6'), x1 + 0.05, 4.06, zc, 0, Math.PI / 2, 0, { cast: false });
    addBox(wh, 0.035, 0.46, 0.035, frameMat, x1 + 0.065, 4.06, zc, { cast: false });
    addBox(wh, 0.035, 0.035, ww, frameMat, x1 + 0.065, 4.06, zc, { cast: false });
  }
  // entry threshold slab
  addBox(wh, 0.55, 0.06, doorZ1 - doorZ0 + 0.25, toon('#b9c9c4'), x1 + 0.3, floorY + 0.025, doorC, { cast: false, edges: 30, inkOpacity: 0.4 });
  // small plate "第2倉庫"
  const plateTex = canvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#e9e2ca'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#456a70'; ctx.lineWidth = 7; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctext(ctx, '第 2 倉 庫', w / 2, h / 2 + 2, `800 46px ${FONT_JP}`, '#35585e');
  });
  plane(wh, 0.62, 0.24, basic('#ffffff', { map: plateTex }), x1 + 0.015, 3.45, doorZ0 - 0.55, 0, Math.PI / 2, 0);

  // ---------- interior shell
  const floorMat = toon('#b9c8c6', { map: warehouseFloorTexture(), unique: true });
  {
    const fl = plane(wh, x1 - x0 - 0.25, z1 - z0 - 0.25, floorMat, cx - 0.05, floorY + 0.012, cz, -Math.PI / 2, 0, 0, { receive: true });
    fl.receiveShadow = true;
  }
  // back interior wall
  const backTex = whBackWallTexture();
  plane(wh, z1 - z0 - 0.26, 3.2, toon('#dde5e3', { map: backTex, unique: true }), x0 + 0.155, floorY + 1.6, cz, 0, Math.PI / 2, 0);
  // far-side interior wall (+z facing)
  const sideTex = whSideWallTexture();
  plane(wh, x1 - x0 - 0.26, 3.2, toon('#d3dedc', { map: sideTex, unique: true }), cx - 0.05, floorY + 1.6, z0 + 0.155, 0, 0, 0);
  // near-side interior wall (-z facing, rarely seen)
  plane(wh, x1 - x0 - 0.26, 3.2, toon('#b9cac8'), cx - 0.05, floorY + 1.6, z1 - 0.155, 0, Math.PI, 0);
  // interior ceiling
  plane(wh, x1 - x0 - 0.26, z1 - z0 - 0.26, toon('#3e5e68'), cx - 0.05, 4.36, cz, Math.PI / 2, 0, 0, { receive: false });
  for (const xb of [-9.0, -7.75, -6.5, -5.7]) {
    addBox(wh, 0.08, 0.09, z1 - z0 - 0.26, toon('#2c4a55'), xb, 4.31, cz, { cast: false });
  }
  // ceiling water-light caustics (slowly swaying)
  {
    const cm = makeCausticMaterial(S, { strength: 0.78, color: '#ffe2a6', scale: 10.5, speed: 0.32, mode: 1 });
    const ceil = plane(wh, x1 - x0 - 0.4, z1 - z0 - 0.4, cm, cx - 0.05, 4.305, cz, Math.PI / 2, 0, 0, { receive: false, cast: false });
    ceil.renderOrder = 3;
    S.warehouseCausticMat = cm;
  }

  // ---------- blackboard on back wall
  {
    const bg = addGroup(wh, 'blackboard');
    bg.position.set(x0 + 0.19, 3.36, -3.04);
    bg.rotation.y = Math.PI / 2; // local +z faces +x
    const wood = toon('#6b4c33');
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.94), toon('#ffffff', { map: blackboardTexture(), unique: true }));
    board.position.z = 0.035; bg.add(board);
    addBox(bg, 1.88, 0.075, 0.07, wood, 0, 0.5, 0.04, { edges: 30 });
    addBox(bg, 1.88, 0.075, 0.07, wood, 0, -0.5, 0.04, { edges: 30 });
    addBox(bg, 0.075, 1.07, 0.07, wood, -0.9, 0, 0.04, { edges: 30 });
    addBox(bg, 0.075, 1.07, 0.07, wood, 0.9, 0, 0.04, { edges: 30 });
    addBox(bg, 1.9, 0.055, 0.14, wood, 0, -0.55, 0.1, { edges: 30 });
    // chalk sticks & eraser
    addCyl(bg, 0.015, 0.015, 0.13, 6, toon('#f4f1e2'), -0.4, -0.51, 0.13, { rotZ: Math.PI / 2, cast: false });
    addCyl(bg, 0.015, 0.015, 0.11, 6, toon('#f0d28a'), -0.24, -0.51, 0.14, { rotZ: Math.PI / 2, rotY: 0.3, cast: false });
    addBox(bg, 0.18, 0.06, 0.07, toon('#394f56'), 0.45, -0.5, 0.13, { cast: false });
  }

  // ---------- work table & platform scale
  {
    const tg = addGroup(wh, 'worktable');
    tg.position.set(-8.52, floorY + 0.02, -3.05);
    const woodT = toon('#8f7559');
    const metal = toon('#3d5d63');
    addBox(tg, 0.92, 0.06, 1.18, toon('#a58c6c'), 0, 0.72, 0, { edges: 30, inkOpacity: 0.65 });
    for (const [lx, lz] of [[-0.4, -0.52], [0.4, -0.52], [-0.4, 0.52], [0.4, 0.52]]) addBox(tg, 0.055, 0.7, 0.055, metal, lx, 0.35, lz, { edges: 30 });
    addBox(tg, 0.82, 0.035, 1.05, toon('#7d8e88'), 0, 0.24, 0, { edges: 30 });
    // platform scale
    const sg = addGroup(tg, 'scale');
    sg.position.set(-0.05, 0.75, 0.12);
    addBox(sg, 0.46, 0.075, 0.38, toon('#35545c'), 0, 0.04, 0.05, { edges: 30 });
    addBox(sg, 0.42, 0.04, 0.34, toon('#cfd7d1'), 0.02, 0.1, 0.1, { edges: 30 });
    addBox(sg, 0.075, 0.5, 0.085, toon('#35545c'), -0.17, 0.28, -0.12, { edges: 30 });
    // dial housing (axis along x, facing +x)
    addCyl(sg, 0.235, 0.235, 0.095, 22, toon('#e9e5d4'), 0.03, 0.56, -0.12, { rotZ: Math.PI / 2, outline: 0.018 });
    addCyl(sg, 0.25, 0.25, 0.035, 22, toon('#35545c'), 0.0, 0.56, -0.12, { rotZ: Math.PI / 2 });
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), basic('#ffffff', { map: scaleDialTexture() }));
    dial.position.set(0.082, 0.56, -0.12); dial.rotation.y = Math.PI / 2; sg.add(dial);
    const needlePivot = addGroup(sg);
    needlePivot.position.set(0.092, 0.56, -0.12);
    needlePivot.rotation.x = -0.72;
    addBox(needlePivot, 0.012, 0.185, 0.022, toon('#c44e3f'), 0, 0.06, 0, { cast: false });
    addCyl(sg, 0.024, 0.024, 0.03, 8, toon('#2f4b52'), 0.1, 0.56, -0.12, { rotZ: Math.PI / 2 });
    // a couple of fish on a tray beside the dial
    addBox(tg, 0.3, 0.025, 0.2, toon('#cbd6d1'), 0.22, 0.765, -0.4, { cast: false });
    for (const [fx, fz, ry] of [[0.18, -0.4, 0.2], [0.28, -0.38, -0.15]]) {
      const fishM = addSphere(tg, 1, toon('#a8cbd0'), fx, 0.81, fz, { sx: 0.12, sy: 0.035, sz: 0.045, ws: 10, hs: 7 });
      fishM.rotation.y = ry;
    }
  }

  // ---------- chest freezer along the far-side wall
  {
    const fg = addGroup(wh, 'freezer');
    fg.position.set(-8.2, floorY + 0.02, -4.94);
    addBox(fg, 1.34, 0.84, 0.56, toon('#eef0e8'), 0, 0.44, 0, { edges: 30, inkOpacity: 0.65 });
    addBox(fg, 1.37, 0.085, 0.59, toon('#f4f5ee'), 0, 0.9, 0, { edges: 30, inkOpacity: 0.6 });
    addBox(fg, 1.4, 0.07, 0.6, toon('#6f9ca8'), 0, 0.33, 0, { cast: false });
    addBox(fg, 0.5, 0.045, 0.05, toon('#34555d'), 0.25, 0.86, 0.31, { cast: false });
    addBox(fg, 0.46, 0.05, 0.03, toon('#b8c4c0'), -0.28, 0.88, 0.305, { cast: false });
    // label
    const lblTex = canvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#6f9ca8'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(246,244,232,0.95)';
      ctext(ctx, '冷凍ストッカー  −18℃', w / 2, 48, `800 42px ${FONT_JP}`, 'rgba(246,246,236,0.96)');
      ctext(ctx, '潮見漁協  ·  鮮度保持', w / 2, 96, `600 26px ${FONT_JP}`, 'rgba(246,246,236,0.86)');
    });
    plane(fg, 1.16, 0.28, basic('#ffffff', { map: lblTex }), 0, 0.6, 0.287, 0, 0, 0);
    // snowflake icon on lid
    const snowTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(84,132,146,0.9)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.save(); ctx.translate(w / 2, h / 2);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -48); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(-13, -42); ctx.moveTo(0, -30); ctx.lineTo(13, -42); ctx.moveTo(0, -44); ctx.lineTo(-9, -52); ctx.moveTo(0, -44); ctx.lineTo(9, -52); ctx.stroke();
      }
      ctx.restore();
    });
    plane(fg, 0.34, 0.34, basic('#ffffff', { map: snowTex, transparent: true, depthWrite: false }), -0.34, 0.948, 0.02, -Math.PI / 2, 0, 0);
    // small dial on the front
    addCyl(fg, 0.07, 0.07, 0.03, 12, toon('#dfe5df'), 0.52, 0.62, 0.295, { rotX: Math.PI / 2 });
    // feet
    for (const fx of [-0.56, 0.56]) addBox(fg, 0.08, 0.06, 0.44, toon('#3d555c'), fx, 0.03, 0, { cast: false });
  }

  // ---------- fish boxes, crates & pallets inside
  {
    // pallet helper
    const palletMat = toon('#a98b62');
    const pallet = (px, py, pz, w = 0.9, d = 0.65) => {
      addBox(wh, w, 0.05, d, palletMat, px, py + 0.025, pz, { edges: 30, inkOpacity: 0.55 });
      for (const dx of [-w / 2 + 0.06, 0, w / 2 - 0.06]) addBox(wh, 0.07, 0.07, d, toon('#8a6f4e'), px + dx, py - 0.015, pz, { cast: false });
    };
    // near-door left stack (visible through the opening)
    pallet(-6.98, floorY + 0.08, -4.78, 0.95, 0.58);
    buildFishBox(wh, -7.18, floorY + 0.115, -4.78, { rotY: 0.04 });
    buildFishBox(wh, -6.8, floorY + 0.115, -4.75, { rotY: -0.05 });
    buildFishBox(wh, -7.0, floorY + 0.455, -4.77, { rotY: 0.1 });
    buildCrate(wh, -6.96, floorY + 0.8, -4.78, { rotY: 0.04 });
    // back-left corner stack
    buildFishBox(wh, -9.05, floorY + 0.0, -4.17, { rotY: 0.02 });
    buildFishBox(wh, -9.05, floorY + 0.345, -4.16, { rotY: -0.04 });
    buildFishBox(wh, -9.03, floorY + 0.69, -4.18, { rotY: 0.06 });
    buildCrate(wh, -9.04, floorY + 1.03, -4.17, { rotY: 0.02, light: true });
    // back-right (near freezer but toward door) stack
    buildFishBox(wh, -6.1, floorY + 0.0, -2.0, { rotY: -1.52 });
    buildFishBox(wh, -6.1, floorY + 0.345, -2.01, { rotY: -1.5 });
    buildCrate(wh, -6.08, floorY + 0.69, -2.0, { rotY: -1.55 });
    buildCrate(wh, -7.0, floorY + 0.0, -1.88, { rotY: 0.02 });
    buildCrate(wh, -7.0, floorY + 0.3, -1.9, { rotY: -0.05, light: true });
    buildFishBox(wh, -7.0, floorY + 0.64, -1.88, { rotY: 0.04 });
    // a small stack on the left side near the table
    buildCrate(wh, -8.35, floorY + 0.0, -4.42, { rotY: 0.12 });
    buildFishBox(wh, -8.35, floorY + 0.32, -4.42, { rotY: 0.16 });
  }

  // ---------- hanging rain boots (far interior wall)
  hangingBoots(wh, -6.25, floorY + 1.98, z0 + 0.2, '#e9be45', 0, 'z');
  hangingBoots(wh, -5.92, floorY + 1.96, z0 + 0.2, '#5d8c7b', 0, 'z');
  // peg rail on that wall
  addBox(wh, 0.72, 0.06, 0.06, toon('#7b5c42'), -6.1, floorY + 2.0, z0 + 0.17, { cast: false });
  // and one pair hanging near the door on the back wall (right of blackboard)
  hangingBoots(wh, x0 + 0.24, 3.55, -1.72, '#d7a744', Math.PI / 2, 'x');

  // ---------- hanging lamp & warm light
  {
    const lampX = -7.35, lampZ = -3.02;
    addCyl(wh, 0.012, 0.012, 0.62, 5, toon('#2d484f'), lampX, 4.06, lampZ, { cast: false });
    addCyl(wh, 0.06, 0.27, 0.2, 16, toon('#3d646c'), lampX, 3.72, lampZ, { open: true, outline: 0.016 });
    addSphere(wh, 0.085, basic('#fff0c4'), lampX, 3.67, lampZ, { cast: false });
    const pl = new THREE.PointLight(0xffd9a2, 8.5, 7.0, 2.0);
    pl.position.set(lampX, 3.5, lampZ);
    wh.add(pl);
    S.warehouse.lampLight = pl;
  }

  // ---------- scattered ice cubes & wet floor puddles
  {
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d6eff0'), roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.78,
      clearcoat: 1.0, clearcoatRoughness: 0.04, emissive: new THREE.Color('#9ecfd2'), emissiveIntensity: 0.12,
    });
    const iceGeo = new THREE.BoxGeometry(0.12, 0.075, 0.1);
    const ice = new THREE.InstancedMesh(iceGeo, iceMat, 26);
    const rng = mulberry32(494);
    const d = new THREE.Object3D();
    for (let i = 0; i < 26; i++) {
      const nearDoor = i < 15;
      const x = nearDoor ? -6.9 + rng() * 1.5 : -8.7 + rng() * 2.9;
      const z = nearDoor ? -4.1 + rng() * 2.0 : -4.5 + rng() * 2.6;
      d.position.set(x, floorY + 0.06 + rng() * 0.015, z);
      d.rotation.set(rng() * 0.4, rng() * TAU, rng() * 0.4);
      const s = 0.65 + rng() * 0.75;
      d.scale.set(s, s * (0.7 + rng() * 0.4), s);
      d.updateMatrix(); ice.setMatrixAt(i, d.matrix);
    }
    ice.castShadow = true; ice.receiveShadow = true;
    wh.add(ice);
    // glints among the ice
    const glintMat = basic('#ffffff', { transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const [gx, gz, gs] of [[-6.25, -3.55, 0.2], [-6.8, -2.75, 0.16], [-7.35, -3.3, 0.13], [-6.45, -4.05, 0.18]]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(gs, gs * 0.25), glintMat);
      g.rotation.x = -Math.PI / 2; g.position.set(gx, floorY + 0.05, gz); g.renderOrder = 8; wh.add(g);
    }
    addPuddle(S, wh, -6.72, floorY + 0.02, -3.05, 1.85, 1.25, { strength: 0.8, seed: 2.4, ripples: 0.7, tint: '#395f66', baseAlpha: 0.5, blockScale: 1.5 });
    addPuddle(S, wh, -8.25, floorY + 0.02, -2.55, 1.2, 0.72, { strength: 0.65, seed: 5.7, ripples: 0.5, tint: '#395f66', baseAlpha: 0.45, blockScale: 1.8 });
    addPuddle(S, wh, -7.05, floorY + 0.02, -4.05, 0.98, 0.62, { strength: 0.7, seed: 8.1, ripples: 0.5, tint: '#395f66', baseAlpha: 0.5, blockScale: 1.6 });
  }

  // ---------- golden light shafts from the high windows
  {
    const beams = [];
    const defs = [
      [new THREE.Vector3(x1 + 0.08, 4.12, -4.58), new THREE.Vector3(-8.55, 1.42, -5.02), 0.26, 0.78, 0.0],
      [new THREE.Vector3(x1 + 0.08, 4.12, -3.42), new THREE.Vector3(-8.5, 1.42, -3.95), 0.3, 0.86, 1.7],
      [new THREE.Vector3(x1 + 0.08, 4.12, -2.26), new THREE.Vector3(-8.2, 1.42, -2.86), 0.26, 0.78, 3.4],
    ];
    for (const [a, b, w0, w1, seed] of defs) {
      const m = makeLightShaft(S, a, b, w0, w1, { strength: 0.62, seed, color: '#ffda94', sparkle: true });
      wh.add(m); beams.push(m);
    }
    S.warehouse.beams = beams;
  }

  // ---------- tiny sunlit rain streaks drifting down through the warehouse light shafts
  {
    const N = 34;
    const rngB = mulberry32(88);
    const base = new Float32Array(N * 3), seed = new Float32Array(N * 4);
    const beamZ = [[-4.58, -5.02], [-3.42, -3.95], [-2.26, -2.86]];
    for (let i = 0; i < N; i++) {
      const k = i % 3;
      const u = rngB();
      base[i * 3] = (x1 + 0.08) * (1 - u) + (-8.4) * u + (rngB() - 0.5) * 0.4;
      base[i * 3 + 1] = 4.12;
      base[i * 3 + 2] = beamZ[k][0] * (1 - u) + beamZ[k][1] * u + (rngB() - 0.5) * 0.35;
      seed[i * 4] = rngB(); seed[i * 4 + 1] = rngB(); seed[i * 4 + 2] = rngB(); seed[i * 4 + 3] = rngB();
    }
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1, 1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    geo.instanceCount = N;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: S.U.time, uSun: S.U.sun, uCloud: S.U.cloud },
      vertexShader: /* glsl */`
        attribute vec3 aBase; attribute vec4 aSeed;
        uniform float uTime, uSun, uCloud;
        varying vec2 vUv; varying float vA;
        void main(){
          vUv = uv;
          float speed = 0.55 + aSeed.w * 0.5;
          float fall = mod(aSeed.w * 2.7 - uTime * speed * 0.42 + 10.0, 2.7);
          float t = fall / 2.7;
          vec3 pos = vec3(aBase.x - 0.30 * t, 4.12 - fall, aBase.z - 0.07 * t + sin(uTime * 0.6 + aSeed.x * 20.0) * 0.035);
          vec3 dir = normalize(vec3(-0.5, -1.0, -0.1));
          vec4 mv = viewMatrix * vec4(pos, 1.0);
          vec4 mv2 = viewMatrix * vec4(pos + dir, 1.0);
          vec3 dv = normalize(mv2.xyz - mv.xyz);
          vec3 side = normalize(cross(dv, normalize(-mv.xyz)));
          float len = 0.16 + aSeed.y * 0.22;
          mv.xyz += side * (position.x * 0.024) + dv * ((position.y - 0.5) * len);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(uTime * (2.6 + aSeed.z * 3.2) + aSeed.x * 37.0);
          vA = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.82, t) * (0.35 + 0.65 * tw) * step(aSeed.z, 0.9);
        }`,
      fragmentShader: /* glsl */`
        uniform float uSun, uCloud;
        varying vec2 vUv; varying float vA;
        void main(){
          float across = abs(vUv.x - 0.5) * 2.0;
          float edge = smoothstep(1.0, 0.1, across);
          float along = smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
          float a = edge * along * vA * 0.50 * (0.35 + 0.65 * uSun) * (1.0 - 0.35 * uCloud);
          if (a < 0.008) discard;
          gl_FragColor = vec4(1.0, 0.88, 0.62, a);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 14;
    wh.add(mesh);
    S.warehouse.beamRain = mesh;
  }

  S.markReflect(wh);
  return wh;
}

/* ================================================================== waiting room */
function buildWaitingRoom(S) {
  const scene = S.scene;
  const wr = addGroup(scene, 'waiting');
  S.waiting = { group: wr, center: new THREE.Vector3(-7.46, 2.5, 2.0) };
  const floorY = 1.22;
  const x0 = -9.62, x1 = -5.3, z0 = 0.35, z1 = 3.65;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const wallH = 2.84, topY = floorY + wallH; // 4.06
  const ridgeH = 0.62, ridgeY = topY + ridgeH;

  const creamMat = toon('#ffffff', { map: clapboardTexture('#efe7d2'), unique: true });
  const creamPlain = toon('#efe7d2');
  const tealWood = toon('#4f7c7d');
  const darkFrame = toon('#2c4c54');
  const paleTrim = toon('#f3eedf');

  // ---------- shell walls (back + alley side)
  addBox(wr, 0.14, wallH, z1 - z0, creamMat, x0 + 0.07, floorY + wallH / 2, cz, { edges: 30, inkOpacity: 0.7 });
  addBox(wr, x1 - x0, wallH, 0.14, creamMat, cx, floorY + wallH / 2, z0 + 0.07, { edges: 30, inkOpacity: 0.7 });
  // lower wainscot on +x and +z
  addBox(wr, 0.17, 0.3, z1 - z0, tealWood, x1 - 0.09, floorY + 0.15, cz, { edges: 30, inkOpacity: 0.65 });
  addBox(wr, x1 - x0 - 0.18, 0.3, 0.17, tealWood, cx + 0.09, floorY + 0.15, z1 - 0.09, { edges: 30, inkOpacity: 0.65 });
  // top fascias
  addBox(wr, 0.17, 0.26, z1 - z0, paleTrim, x1 - 0.09, 3.93, cz, { edges: 30, inkOpacity: 0.65 });
  addBox(wr, x1 - x0 - 0.18, 0.26, 0.17, paleTrim, cx + 0.09, 3.93, z1 - 0.09, { edges: 30, inkOpacity: 0.65 });
  // rear street-side facade with two warm windows, a vent box and a drainpipe
  {
    for (const zz of [1.3, 2.55]) {
      addBox(wr, 0.05, 0.92, 0.66, darkFrame, x0 - 0.027, 2.62, zz, { edges: 30, inkOpacity: 0.55 });
      const gp = new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.78), basic('#ffe5aa'));
      gp.position.set(x0 - 0.056, 2.62, zz); gp.rotation.y = -Math.PI / 2; wr.add(gp);
      addBox(wr, 0.035, 0.04, 0.55, darkFrame, x0 - 0.062, 2.62, zz, { cast: false });
      addBox(wr, 0.035, 0.78, 0.04, darkFrame, x0 - 0.062, 2.62, zz, { cast: false });
      addBox(wr, 0.14, 0.05, 0.78, paleTrim, x0 - 0.07, 2.15, zz, { cast: false });
    }
    addBox(wr, 0.3, 0.3, 0.72, toon('#c6d2cc'), x0 - 0.18, 3.35, z1 - 1.05, { edges: 30, inkOpacity: 0.5 });
    for (let i = 0; i < 4; i++) addBox(wr, 0.025, 0.03, 0.58, toon('#6f8c8d'), x0 - 0.34, 3.44 - i * 0.06, z1 - 1.05, { cast: false });
    addCyl(wr, 0.042, 0.042, 2.55, 8, paleTrim, x0 - 0.08, 2.48, z0 + 0.28, {});
    // small fluorescent security light over the rear service area
    addBox(wr, 0.07, 0.06, 0.36, toon('#e8edd9'), x0 - 0.1, 3.82, z0 + 1.9, { cast: false });
  }
  // corner posts
  for (const [px, pz, ph] of [[x1 - 0.08, z1 - 0.08, 2.84], [x1 - 0.08, z0 + 0.08, 2.84], [x0 + 0.08, z1 - 0.08, 2.84]]) {
    addBox(wr, 0.15, ph, 0.15, darkFrame, px, floorY + ph / 2, pz, { edges: 30, inkOpacity: 0.7 });
  }
  // gable ends facing +z and -z
  {
    const sh = new THREE.Shape();
    const half = (x1 - x0) / 2;
    sh.moveTo(-half, 0); sh.lineTo(half, 0); sh.lineTo(0, ridgeH * 0.96); sh.closePath();
    for (const [zz, ry] of [[z1 - 0.07, 0], [z0 + 0.07, Math.PI]]) {
      const tri = new THREE.Mesh(new THREE.ShapeGeometry(sh), creamPlain);
      tri.position.set(cx, topY, zz); tri.rotation.y = ry; tri.receiveShadow = true; wr.add(tri);
    }
    // battens on front gable
    for (const bx of [-1.5, -0.75, 0, 0.75, 1.5]) {
      const hh = ridgeH * 0.96 * (1 - Math.abs(bx) / half);
      addBox(wr, 0.055, hh, 0.05, toon('#8a6a4c'), cx + bx, topY + hh / 2, z1 - 0.035, { cast: false });
    }
    // round vent window on gable
    const vent = addCyl(wr, 0.2, 0.2, 0.05, 18, darkFrame, cx, topY + 0.28, z1 - 0.02, { rotX: Math.PI / 2, cast: false, edges: 35 });
    const vp = new THREE.Mesh(new THREE.CircleGeometry(0.16, 18), basic('#ffe8b2'));
    vp.position.set(cx, topY + 0.28, z1 + 0.012); wr.add(vp);
    addBox(wr, 0.025, 0.3, 0.02, darkFrame, cx, topY + 0.28, z1 + 0.022, { cast: false });
    addBox(wr, 0.3, 0.025, 0.02, darkFrame, cx, topY + 0.28, z1 + 0.022, { cast: false });
  }

  // ---------- roof
  const roofMat = toon('#ffffff', { map: roofTile('#567f84', '#355e66', 29), unique: true });
  {
    const half = (x1 - x0) / 2;
    const ang = Math.atan2(ridgeH, half);
    const slopeLen = Math.sqrt(half * half + ridgeH * ridgeH) + 0.52;
    const roofD = (z1 - z0) + 0.82;
    for (const s of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.085, roofD), roofMat);
      slab.position.set(cx + s * (half * 0.5 + 0.06), topY + ridgeH * 0.5 + 0.06, cz);
      slab.rotation.z = -s * ang;
      slab.castShadow = true; slab.receiveShadow = true;
      addEdges(slab, 32, '#16353c', 0.75);
      wr.add(slab);
    }
    addBox(wr, 0.2, 0.1, roofD + 0.03, toon('#2c515b'), cx, ridgeY + 0.1, cz, { edges: 30, inkOpacity: 0.7 });
    // eave trim & gutter
    const eaveY = topY - 0.06;
    addBox(wr, 0.11, 0.11, roofD - 0.16, toon('#769395'), cx + half + 0.56, eaveY, cz + 0.02, { edges: 30, inkOpacity: 0.5 });
    addCyl(wr, 0.045, 0.045, eaveY - floorY - 0.05, 8, toon('#769395'), cx + half + 0.52, (eaveY + floorY) / 2 - 0.03, z1 - 0.14, {});
    addCyl(wr, 0.05, 0.05, 0.2, 8, toon('#769395'), cx + half + 0.52, eaveY - 0.04, z1 - 0.14, { rotX: Math.PI / 2 });
  }

  // ---------- glass facade (+x) with open door
  const glassMat = glassMaterial('#d2f0f2', 0.13);
  glassMat.envMapIntensity = 0.4;
  const streakMat = basic('#ffffff', { map: streakTexture(), transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending });
  // glass plane for +x (single sheet behind mullions)
  {
    const gp = plane(wr, 3.06, 2.32, glassMat, x1 - 0.055, 2.65, 2.02, 0, Math.PI / 2, 0, { renderOrder: 12, receive: false, cast: false });
    // add highlight streaks just outside
    const s1 = plane(wr, 1.05, 2.0, streakMat, x1 - 0.035, 2.66, 1.05, 0, Math.PI / 2, 0.08, { renderOrder: 13, receive: false });
    const s2 = plane(wr, 0.68, 1.6, streakMat, x1 - 0.035, 2.72, 3.12, 0, Math.PI / 2, 0.08, { renderOrder: 13, receive: false });
  }
  // mullions (dark frame) for +x facade
  for (const zz of [0.5, 1.7, 2.69, 3.55]) addBox(wr, 0.1, 2.4, 0.075, darkFrame, x1 - 0.045, 2.65, zz, { edges: 30, inkOpacity: 0.7 });
  addBox(wr, 0.11, 0.085, 3.12, darkFrame, x1 - 0.045, 1.49, 2.02, { edges: 30 });
  addBox(wr, 0.11, 0.085, 3.12, darkFrame, x1 - 0.045, 3.81, 2.02, { edges: 30 });
  // +z glass facade
  {
    plane(wr, 3.86, 2.32, glassMat, -7.49, 2.65, z1 - 0.055, 0, 0, 0, { renderOrder: 12, receive: false, cast: false });
    plane(wr, 1.0, 2.0, streakMat, -6.2, 2.66, z1 - 0.035, 0, 0, 0.08, { renderOrder: 13, receive: false });
    plane(wr, 0.72, 1.7, streakMat, -8.7, 2.72, z1 - 0.035, 0, 0, 0.08, { renderOrder: 13, receive: false });
  }
  for (const xx of [-9.42, -8.15, -6.87, -5.58]) addBox(wr, 0.075, 2.4, 0.1, darkFrame, xx, 2.65, z1 - 0.045, { edges: 30, inkOpacity: 0.7 });
  addBox(wr, 3.9, 0.085, 0.11, darkFrame, -7.5, 1.49, z1 - 0.045, { edges: 30 });
  addBox(wr, 3.9, 0.085, 0.11, darkFrame, -7.5, 3.81, z1 - 0.045, { edges: 30 });
  // rain beads clinging to the outside of both glass facades
  {
    const drGeo = new THREE.SphereGeometry(0.011, 6, 4);
    const drMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e8fbfa'), transparent: true, opacity: 0.62, roughness: 0.02, metalness: 0, clearcoat: 1, depthWrite: false });
    const drops = new THREE.InstancedMesh(drGeo, drMat, 24);
    const rngD = mulberry32(613);
    const dd = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const s = 0.5 + rngD() * 0.6;
      if (i < 14) dd.position.set(x1 - 0.03, 1.66 + rngD() * 1.95, 0.66 + rngD() * 2.74);
      else dd.position.set(-9.16 + rngD() * 3.45, 1.62 + rngD() * 2.05, z1 - 0.03);
      dd.scale.set(s, s * (1.15 + rngD() * 0.9), s);
      dd.updateMatrix(); drops.setMatrixAt(i, dd.matrix);
    }
    drops.renderOrder = 14; drops.castShadow = false; drops.receiveShadow = false;
    wr.add(drops);
  }

  // open glass door leaf hinged at z = 2.69, swung outward (+x)
  {
    const hinge = addGroup(wr, 'door');
    hinge.position.set(x1 - 0.04, floorY + 0.27, 2.69);
    hinge.rotation.y = -1.12;
    const dh = 2.22, dw = 0.96;
    // local leaf lies in x=0 plane spanning z from -dw..0, y 0..dh
    addBox(hinge, 0.065, dh, 0.07, darkFrame, 0, dh / 2, -0.035, { edges: 30, inkOpacity: 0.7 });
    addBox(hinge, 0.065, dh, 0.07, darkFrame, 0, dh / 2, -dw + 0.035, { edges: 30, inkOpacity: 0.7 });
    addBox(hinge, 0.065, 0.09, dw, darkFrame, 0, 0.045, -dw / 2, { edges: 30 });
    addBox(hinge, 0.065, 0.09, dw, darkFrame, 0, dh - 0.045, -dw / 2, { edges: 30 });
    addBox(hinge, 0.065, 0.06, dw, darkFrame, 0, 1.08, -dw / 2, { cast: false });
    const dg = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.1, dh - 0.16), glassMat);
    dg.rotation.y = Math.PI / 2; dg.position.set(0, dh / 2, -dw / 2); dg.renderOrder = 12; hinge.add(dg);
    const dl = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.6), streakMat);
    dl.rotation.y = Math.PI / 2; dl.position.set(0.01, dh / 2 + 0.1, -dw / 2); dl.rotation.z = 0; dl.renderOrder = 13; hinge.add(dl);
    // handle bar
    addCyl(hinge, 0.02, 0.02, 0.34, 8, toon('#c8d4cf'), 0.06, 1.05, -0.13, {});
    // kick plate
    addBox(hinge, 0.03, 0.2, dw - 0.12, toon('#88a5a5'), 0.025, 0.18, -dw / 2, { cast: false });
  }

  // "待合室" sign above door (facing +x)
  {
    const signTex = canvasTexture(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f3edd9'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#3e666d'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, w - 12, h - 12);
      ctext(ctx, '待 合 室', w / 2 - 46, h / 2 + 2, `800 62px ${FONT_SERIF}`, '#2f555d');
      ctext(ctx, 'WAITING ROOM', w - 110, h / 2 + 4, `700 22px Georgia, serif`, '#4e777c');
    });
    addBox(wr, 0.07, 0.36, 1.28, darkFrame, x1 + 0.01, 3.95, 2.2, { edges: 30, inkOpacity: 0.6 });
    plane(wr, 1.2, 0.3, basic('#ffffff', { map: signTex }), x1 + 0.055, 3.95, 2.2, 0, Math.PI / 2, 0);
    // small wall lamp by the door
    addBox(wr, 0.08, 0.1, 0.2, darkFrame, x1 + 0.02, 3.62, 1.36, { cast: false, edges: 30 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), basic('#ffe9b7'));
    bulb.position.set(x1 + 0.12, 3.58, 1.36); wr.add(bulb);
  }

  // indigo noren curtain hanging over the doorway, breathing in the sea breeze
  {
    const rodM = toon('#36575d');
    addCyl(wr, 0.018, 0.018, 1.04, 6, rodM, x1 + 0.1, 3.34, 2.2, { rotX: Math.PI / 2 });
    for (const zz of [1.68, 2.72]) addBox(wr, 0.06, 0.06, 0.06, rodM, x1 + 0.085, 3.34, zz, { cast: false });
    S.noren = [];
    // z increases to the viewer's left from the harbour, so list the glyphs accordingly
    const glyphs = ['港', '見', '潮'];
    glyphs.forEach((ch, i) => {
      const tex = canvasTexture(128, 208, (ctx, w, h) => {
        ctx.fillStyle = '#2c5069'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, w, 16);
        ctx.strokeStyle = 'rgba(236,239,226,0.72)'; ctx.lineWidth = 5; ctx.strokeRect(9, 22, w - 18, h - 40);
        ctext(ctx, ch, w / 2, 92, `800 76px ${FONT_SERIF}`, 'rgba(245,241,226,0.95)');
        ctx.strokeStyle = 'rgba(240,237,224,0.7)'; ctx.lineWidth = 4;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          for (let x2 = 26; x2 <= w - 26; x2 += 4) {
            const y2 = 156 + k * 14 + Math.sin(x2 * 0.22 + k * 1.4 + i) * 4;
            if (x2 === 26) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
          }
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(20,40,52,0.35)'; ctx.fillRect(0, h - 9, w, 9);
      }, { aniso: 4 });
      const p = addGroup(wr, 'norenPanel');
      p.position.set(x1 + 0.1, 3.32, 1.88 + i * 0.32);
      const mat = toon('#ffffff', { map: tex, side: THREE.DoubleSide, unique: true });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.52), mat);
      pl.rotation.y = Math.PI / 2; pl.position.y = -0.26; pl.castShadow = false; p.add(pl);
      S.noren.push({ p, phase: i * 1.3 + 0.4, z: 1.88 + i * 0.32 });
    });
  }

  // ---------- interior shell
  const iw = x1 - x0 - 0.3, id = z1 - z0 - 0.3;
  // floor
  plane(wr, iw, id, toon('#e7d6b2', { map: waitingFloorTexture(), unique: true }), cx, floorY + 0.012, cz, -Math.PI / 2, 0, 0, { receive: true });
  // back interior wall
  plane(wr, id, 2.62, toon('#ffffff', { map: waitingBackTexture(), unique: true }), x0 + 0.155, floorY + 1.31, cz, 0, Math.PI / 2, 0);
  // alley-side interior wall
  plane(wr, iw, 2.62, toon('#e8dfc9'), cx, floorY + 1.31, z0 + 0.155, 0, 0, 0);
  // interior side of the +z glass wall? (glass is transparent; add a low painted wainscot inside)
  addBox(wr, iw, 0.3, 0.06, tealWood, cx, floorY + 0.15, z1 - 0.16, { cast: false });
  // ceiling & beams
  plane(wr, iw, id, toon('#d8c8a6'), cx, 3.94, cz, Math.PI / 2, 0, 0, { receive: false });
  for (const zb of [0.78, 1.42, 2.06, 2.7, 3.34]) addBox(wr, iw, 0.075, 0.085, toon('#967653'), cx, 3.89, zb, { cast: false, edges: 30, inkOpacity: 0.45 });

  // ---------- bench (along back wall) with left-behind newspaper and cloth
  {
    const b = addGroup(wr, 'bench');
    const wMat = toon('#b98b5c');
    const wDark = toon('#8f6842');
    const iron = toon('#314c54');
    // seat slats
    for (const dx of [-0.18, 0, 0.18]) addBox(b, 0.155, 0.06, 1.95, wMat, -8.8 + dx, 1.7, 2.06, { edges: 30, inkOpacity: 0.65, rotY: 0 });
    // back slats
    for (const yy of [2.08, 2.34]) addBox(b, 0.06, 0.18, 1.95, wMat, -9.02, yy, 2.06, { edges: 30, inkOpacity: 0.65 });
    // frame legs & arms
    for (const zz of [1.15, 2.06, 2.95]) {
      addBox(b, 0.055, 0.46, 0.055, iron, -8.62, 1.47, zz, { edges: 30 });
      addBox(b, 0.055, 0.46, 0.055, iron, -8.99, 1.47, zz, { edges: 30 });
      addBox(b, 0.055, 0.95, 0.055, iron, -9.04, 1.95, zz, { edges: 30 });
      addBox(b, 0.5, 0.055, 0.06, wDark, -8.8, 1.95, zz + (zz === 2.06 ? 0 : 0.02 - 0.02), { edges: 30 });
    }
    // newspaper left on the bench
    const paperTex = canvasTexture(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#e9e1c8'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#334f55'; ctx.fillRect(14, 12, w - 28, 26);
      ctext(ctx, '潮見日報', 24, 26, `800 20px ${FONT_JP}`, 'rgba(244,240,224,0.95)', 'left');
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = 'rgba(80,86,80,0.45)';
        const len = 110 + ((i * 37) % 90);
        ctx.fillRect(16, 52 + i * 14 + (i > 3 ? 8 : 0), len, 4);
        if (i > 2) ctx.fillRect(140, 52 + (i - 3) * 14 + (i > 3 ? 8 : 0), 98, 4);
      }
      ctx.fillStyle = 'rgba(86,116,124,0.3)'; ctx.fillRect(146, 56, 92, 52);
    });
    const paper = addBox(b, 0.26, 0.012, 0.36, toon('#ffffff', { map: paperTex, unique: true }), -8.78, 1.745, 2.78, { cast: false, rotY: 0.5, rotZ: 0.03 });
    addEdges(paper, 30, '#55564a', 0.5);
    // folded cloth / cardigan left behind
    addBox(b, 0.34, 0.075, 0.42, toon('#7da3a2'), -8.76, 1.77, 1.34, { edges: 30, inkOpacity: 0.45, rotY: -0.14 });
    addBox(b, 0.28, 0.045, 0.33, toon('#a9c4bd'), -8.74, 1.83, 1.33, { edges: 30, inkOpacity: 0.35, rotY: -0.2 });
  }

  // ---------- flight timetable poster on the back wall
  {
    const tg = addGroup(wr, 'timetable');
    tg.position.set(x0 + 0.185, 2.88, 1.42);
    tg.rotation.y = Math.PI / 2;
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 1.32), toon('#ffffff', { map: timetableTexture(), unique: true }));
    poster.position.z = 0.012; tg.add(poster);
    const fm = toon('#7c5f42');
    addBox(tg, 1.1, 0.045, 0.035, fm, 0, 0.68, 0.02, { cast: false });
    addBox(tg, 1.1, 0.045, 0.035, fm, 0, -0.68, 0.02, { cast: false });
    addBox(tg, 0.045, 1.4, 0.035, fm, -0.53, 0, 0.02, { cast: false });
    addBox(tg, 0.045, 1.4, 0.035, fm, 0.53, 0, 0.02, { cast: false });
    // tape corners
    const tapeMat = basic('#e8d9a8', { transparent: true, opacity: 0.72 });
    for (const [tx, ty] of [[-0.46, 0.6], [0.46, 0.6], [-0.46, -0.6], [0.46, -0.6]]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.055), tapeMat);
      t.position.set(tx, ty, 0.03); t.rotation.z = tx * ty > 0 ? 0.7 : -0.7; tg.add(t);
    }
  }

  // ---------- crooked wall clock
  {
    const clockBody = addGroup(wr, 'clock');
    clockBody.position.set(x0 + 0.175, 3.42, 2.42);
    clockBody.rotation.y = Math.PI / 2;
    const inner = addGroup(clockBody);
    inner.rotation.z = -0.16; // crooked
    // rim
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.038, 10, 28), toon('#2f525a'));
    rim.position.z = 0.035; rim.castShadow = true; addOutline(rim, 0.012); inner.add(rim);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 28), toon('#3a6068'));
    back.rotation.x = Math.PI / 2; back.position.z = 0.0; inner.add(back);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.242, 28), basic('#ffffff', { map: clockTexture() }));
    face.position.z = 0.036; inner.add(face);
    // glass glint (transparent circle omitted; add arc highlight)
    const gl = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.2, 12, 1, 0.6, 0.9), basic('#ffffff', { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
    gl.position.z = 0.05; gl.renderOrder = 14; inner.add(gl);
    const hub = addCyl(inner, 0.022, 0.022, 0.04, 8, toon('#2f4448'), 0, 0, 0.06, { rotX: Math.PI / 2, cast: false });
    const mkHand = (len, wid, ang, color, zz) => {
      const p = addGroup(inner);
      p.position.set(0, 0, zz);
      p.rotation.z = -ang;
      p.userData.ang0 = ang;
      addBox(p, wid, len, 0.012, toon(color), 0, len * 0.34, 0, { cast: false });
      return p;
    };
    const hHand = mkHand(0.2, 0.028, ((4 + 37 / 60) / 12) * TAU, '#2c444a', 0.055);
    const mHand = mkHand(0.3, 0.019, (37 / 60) * TAU, '#2c444a', 0.065);
    const sHand = mkHand(0.32, 0.009, 0.72 * TAU, '#c45344', 0.075);
    S.clock = { hour: hHand, minute: mHand, second: sHand };
    addCyl(inner, 0.024, 0.024, 0.02, 10, toon('#c45344'), 0, 0, 0.082, { rotX: Math.PI / 2, cast: false });
  }

  // ---------- small wooden table with old radio by the +z glass
  {
    const tbl = addGroup(wr, 'sideTable');
    tbl.position.set(-6.16, floorY + 0.004, 3.0);
    const wMat = toon('#a98057');
    addBox(tbl, 0.86, 0.055, 0.52, wMat, 0, 0.72, 0, { edges: 30, inkOpacity: 0.65 });
    addBox(tbl, 0.72, 0.035, 0.4, toon('#90704f'), 0, 0.34, 0, { edges: 30 });
    for (const [lx, lz] of [[-0.36, -0.2], [0.36, -0.2], [-0.36, 0.2], [0.36, 0.2]]) addBox(tbl, 0.045, 0.7, 0.045, toon('#5e4a36'), lx, 0.35, lz, { edges: 30 });
    // radio
    const radio = addGroup(wr, 'radio');
    radio.position.set(-6.14, floorY + 0.752, 2.99);
    radio.rotation.y = 0.64;
    const wood = toon('#7f5432');
    addBox(radio, 0.56, 0.32, 0.25, wood, 0, 0.185, 0, { edges: 30, inkOpacity: 0.7 });
    // rounded top strip
    addBox(radio, 0.58, 0.045, 0.26, toon('#654226'), 0, 0.365, 0, { edges: 30 });
    // front face panel
    const faceMat = new THREE.MeshBasicMaterial({ map: radioFaceTexture() });
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.27), faceMat);
    rf.position.set(0, 0.18, 0.128); radio.add(rf);
    // glowing dial pane
    const dialGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.085), basic('#ffe9b0', { transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    dialGlow.position.set(0.075, 0.22, 0.133); radio.add(dialGlow);
    // knobs
    for (const kx of [0.075, 0.185, 0.275]) addCyl(radio, 0.035, 0.035, 0.045, 12, toon('#d9c69c'), kx, 0.055, 0.15, { rotX: Math.PI / 2, outline: 0.01 });
    // carry handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.017, 6, 14, Math.PI), toon('#3b2a1c'));
    handle.position.set(0, 0.39, -0.01); handle.rotation.x = 0; radio.add(handle);
    // antenna
    addCyl(radio, 0.008, 0.008, 0.62, 5, toon('#c9d1cc'), 0.22, 0.62, -0.07, { rotZ: -0.32, rotX: -0.15, cast: false });
    // feet
    for (const fx of [-0.2, 0.2]) addBox(radio, 0.05, 0.03, 0.16, toon('#2f241b'), fx, 0.014, 0, { cast: false });
    // small doily + a folded note
    addBox(tbl, 0.22, 0.008, 0.16, toon('#f1e8d2'), -0.24, 0.752, 0.1, { cast: false, rotY: 0.2 });
    // a forgotten cup near radio
    addCyl(tbl, 0.05, 0.038, 0.085, 12, toon('#eef0e6'), 0.25, 0.79, 0.12, { outline: 0.01 });
  }

  // ---------- corner cabinet with electric kettle + potted pothos
  {
    const cab = addGroup(wr, 'cornerCabinet');
    cab.position.set(-9.05, floorY + 0.004, 3.24);
    addBox(cab, 0.78, 0.68, 0.56, toon('#e7d9bb'), 0, 0.36, 0, { edges: 30, inkOpacity: 0.65 });
    addBox(cab, 0.83, 0.055, 0.6, toon('#6d9492'), 0, 0.725, 0, { edges: 30, inkOpacity: 0.65 });
    // doors & knobs
    addBox(cab, 0.33, 0.5, 0.035, toon('#dccbaa'), -0.18, 0.36, 0.295, { cast: false, edges: 30, inkOpacity: 0.45 });
    addBox(cab, 0.33, 0.5, 0.035, toon('#dccbaa'), 0.18, 0.36, 0.295, { cast: false, edges: 30, inkOpacity: 0.45 });
    addSphere(cab, 0.028, toon('#8c6a45'), -0.035, 0.38, 0.325, { cast: false });
    addSphere(cab, 0.028, toon('#8c6a45'), 0.035, 0.38, 0.325, { cast: false });
    for (const fx of [-0.32, 0.32]) addBox(cab, 0.06, 0.07, 0.46, toon('#6e553d'), fx, 0.035, 0, { cast: false });

    // kettle
    const kettle = addGroup(wr, 'kettle');
    kettle.position.set(-8.82, floorY + 0.756, 3.13);
    addCyl(kettle, 0.15, 0.16, 0.045, 18, toon('#37545a'), 0, 0.02, 0, { outline: 0.012 });
    addCyl(kettle, 0.125, 0.155, 0.3, 18, toon('#f0efe4'), 0, 0.2, 0, { outline: 0.016 });
    addCyl(kettle, 0.132, 0.132, 0.03, 18, toon('#d9d5c3'), 0, 0.36, 0, { outline: 0.01 });
    addCyl(kettle, 0.045, 0.06, 0.045, 12, toon('#324d54'), 0, 0.395, 0, { outline: 0.01 });
    addSphere(kettle, 0.035, toon('#324d54'), 0, 0.425, 0, { sy: 0.6, cast: false });
    // spout
    addCyl(kettle, 0.028, 0.045, 0.2, 10, toon('#e9e8dc'), 0.18, 0.28, 0, { rotZ: -0.85, outline: 0.01 });
    // handle
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 7, 14, Math.PI * 1.12), toon('#324d54'));
    hd.position.set(-0.145, 0.22, 0); hd.rotation.z = Math.PI / 2 + 0.06; kettle.add(hd);
    // indicator light
    addSphere(kettle, 0.022, basic('#ffb45e'), 0.06, 0.07, 0.14, { cast: false });
    // power cord
    const cord = tubeFromPoints([[0.0, 0.03, -0.14], [0.15, 0.015, -0.22], [0.34, 0.012, -0.18]], 0.012, 12, 5);
    const cm = new THREE.Mesh(cord.geo, toon('#35474c')); cab.add(cm); cm.position.copy(kettle.position).sub(cab.position);

    // pothos on the cabinet corner
    buildPothos(S, wr, -9.21, floorY + 0.756, 3.28, 1.22);
    // small tea tin beside it
    addCyl(wr, 0.055, 0.055, 0.12, 12, toon('#c65a48'), -8.95, floorY + 0.82, 3.42, { outline: 0.01 });
    addCyl(wr, 0.058, 0.058, 0.025, 12, toon('#e8d8b8'), -8.95, floorY + 0.895, 3.42, {});
  }

  // ---------- pendant lamp & warm interior light
  {
    const lx = -7.25, lz = 1.95;
    addCyl(wr, 0.012, 0.012, 0.5, 5, toon('#2d464c'), lx, 3.69, lz, { cast: false });
    addCyl(wr, 0.07, 0.27, 0.2, 18, toon('#e8d7ae'), lx, 3.42, lz, { open: true, outline: 0.018 });
    addCyl(wr, 0.28, 0.28, 0.02, 18, toon('#6e8d8a'), lx, 3.32, lz, { cast: false });
    addSphere(wr, 0.075, basic('#fff1c9'), lx, 3.37, lz, { cast: false });
    const pl = new THREE.PointLight(0xffdba6, 11, 6.5, 2.0);
    pl.position.set(lx, 3.22, lz);
    wr.add(pl);
    S.waiting.lampLight = pl;
  }

  // ---------- entrance mat, rug, small stool & wall shelf
  {
    const matTex = canvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#476f70'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(232,224,198,0.8)'; ctx.lineWidth = 8; ctx.strokeRect(12, 12, w - 24, h - 24);
      ctext(ctx, 'WELCOME  潮見港', w / 2, h / 2 + 2, `700 26px ${FONT_JP}`, 'rgba(238,230,204,0.9)');
    });
    plane(wr, 0.86, 0.52, toon('#ffffff', { map: matTex, unique: true }), -5.7, floorY + 0.022, 2.14, -Math.PI / 2, 0, 0.0);
    // faded rug
    const rugTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#7aa39b'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(230,224,196,0.65)'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.strokeStyle = 'rgba(210,150,88,0.55)'; ctx.lineWidth = 5; ctx.strokeRect(28, 28, w - 56, h - 56);
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = 'rgba(232,226,198,0.35)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(w / 2, 44 + i * 28); ctx.lineTo(w / 2 + 60, 70 + i * 28); ctx.moveTo(w / 2, 44 + i * 28); ctx.lineTo(w / 2 - 60, 70 + i * 28); ctx.stroke();
      }
    });
    plane(wr, 1.4, 1.0, toon('#ffffff', { map: rugTex, unique: true }), -7.0, floorY + 0.024, 2.55, -Math.PI / 2, 0, 0.06);
    // small wall shelf with pamphlets, right of the clock
    addBox(wr, 0.18, 0.035, 0.62, toon('#a58059'), x0 + 0.26, 2.86, 3.12, { edges: 30, inkOpacity: 0.5 });
    for (let i = 0; i < 5; i++) {
      addBox(wr, 0.11, 0.17 + (i % 2) * 0.03, 0.035, toon(['#e8dec2', '#7fb0ad', '#e3c184', '#d7836b', '#f0ead8'][i]), x0 + 0.27, 2.97, 2.88 + i * 0.075, { rotY: 0.1 * (i % 2), cast: false, edges: 30, inkOpacity: 0.4 });
    }
    // small stool by the table
    addCyl(wr, 0.2, 0.18, 0.065, 16, toon('#b78b5d'), -6.95, 1.64, 3.05, { outline: 0.014 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      addCyl(wr, 0.028, 0.035, 0.4, 7, toon('#6b503a'), -6.95 + Math.cos(a) * 0.13, 1.42, 3.05 + Math.sin(a) * 0.13, { outline: 0.01 });
    }
  // small hanging pothos near the harbour-side window top
    buildPothos(S, wr, -5.95, 3.46, 0.96, 0.9);
    // macrame cords holding the hanging pot from the ceiling
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      const px = -5.95 + Math.cos(a) * 0.105, pz = 0.96 + Math.sin(a) * 0.105;
      const cord = addCyl(wr, 0.007, 0.007, 0.5, 5, toon('#c7b086'), (px - 5.95) * 0.55 - 5.95, 3.66, (pz - 0.96) * 0.55 + 0.96, { cast: false });
      cord.rotation.set(-(pz - 0.96) * 2.4, 0, (px - 5.95) * 2.4);
    }
    addCyl(wr, 0.018, 0.018, 0.045, 8, toon('#8c7a5f'), -5.95, 3.92, 0.96, { rotZ: Math.PI / 2, cast: false });
    // ---- interior alley-side wall: harbour guide map, safety notice & a straw hat on a peg
    {
      const mapTex = canvasTexture(640, 448, (ctx, w, h) => {
        const rng = mulberry32(818);
        ctx.fillStyle = '#ebe3cb'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#466f76'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#4f8488'; ctx.fillRect(22, 22, w - 44, 70);
        ctext(ctx, '潮見港 周辺 ご案内', w / 2, 58, `800 42px ${FONT_SERIF}`, '#faf5e3');
        // sea base
        ctx.fillStyle = '#c3dfd8'; ctx.fillRect(22, 96, w - 44, h - 156);
        // islands / coast blobs
        const blob = (cx, cy, rx, ry, col) => {
          ctx.fillStyle = col; ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * TAU, r = 1 + 0.12 * Math.sin(a * 5 + cx);
            const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#5f8068'; ctx.lineWidth = 4; ctx.stroke();
        };
        blob(120, 250, 86, 120, '#bed09a'); // main island left
        blob(470, 300, 95, 62, '#c7d6a3'); // smaller island right
        blob(380, 170, 46, 32, '#cbd8a7'); // islet
        // ferry routes
        ctx.strokeStyle = '#c65845'; ctx.lineWidth = 5; ctx.setLineDash([12, 8]);
        ctx.beginPath(); ctx.moveTo(190, 290); ctx.quadraticCurveTo(310, 250, 432, 300); ctx.stroke();
        ctx.setLineDash([]);
        // lighthouse mark & labels
        ctx.fillStyle = '#c65845'; ctx.fillRect(184, 272, 14, 36); ctx.fillStyle = '#f6f1e0'; ctx.fillRect(184, 284, 14, 9);
        ctext(ctx, '潮見港', 118, 232, `800 30px ${FONT_JP}`, '#355c60');
        ctext(ctx, '青ヶ島', 476, 290, `800 26px ${FONT_JP}`, '#355c60');
        ctext(ctx, '潮見沖', 320, 392, `700 22px ${FONT_JP}`, '#4d777b');
        // current location pin
        ctx.fillStyle = '#d95744'; ctx.beginPath(); ctx.arc(236, 258, 17, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.arc(236, 258, 6, 0, TAU); ctx.fill();
        // compass
        ctx.strokeStyle = '#3d666d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(w - 76, 160, 30, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#c65845'; ctx.beginPath(); ctx.moveTo(w - 76, 128); ctx.lineTo(w - 68, 162); ctx.lineTo(w - 84, 162); ctx.closePath(); ctx.fill();
        ctext(ctx, 'N', w - 76, 118, '800 20px Georgia', '#355c60');
        // footer notes
        ctx.fillStyle = '#3e6368';
        ctext(ctx, '定期船 約45分  ·  潮見町渡船組合', 40, h - 34, `700 22px ${FONT_JP}`, '#3e6368', 'left');
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = rng() < 0.5 ? 'rgba(255,252,236,0.35)' : 'rgba(120,104,72,0.16)';
          ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 3 + rng() * 14, 2 + rng() * 8, rng() * 3, 0, TAU); ctx.fill();
        }
      }, { aniso: 8 });
      const mg = addGroup(wr, 'wallMap');
      mg.position.set(-7.15, 2.62, 0.515);
      addBox(mg, 1.26, 0.94, 0.035, toon('#7c5d40'), 0, 0, -0.02, { edges: 30, inkOpacity: 0.6 });
      const mp = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.84), toon('#ffffff', { map: mapTex, unique: true }));
      mp.position.z = 0.006; mg.add(mp);
      // straw hat on a peg to the left of the map
      const hat = addGroup(wr, 'strawHat');
      hat.position.set(-8.35, 2.72, 0.58);
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.05, 7, 22), toon('#e2c078'));
      brim.scale.set(1, 1, 0.35); hat.add(brim);
      const crown = addCyl(hat, 0.105, 0.14, 0.1, 14, toon('#e6c57e'), 0, 0.04, 0.0, { rotX: Math.PI / 2, outline: 0.014 });
      addCyl(hat, 0.142, 0.142, 0.035, 14, toon('#4e7578'), 0, 0.04, 0.075, { rotX: Math.PI / 2 });
      addCyl(wr, 0.018, 0.018, 0.09, 6, toon('#6d543c'), -8.35, 2.82, 0.535, { rotX: Math.PI / 2 });
      // small safety notice board
      const noticeTex = canvasTexture(256, 320, (ctx, w, h) => {
        ctx.fillStyle = '#f1ecd9'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#4e7f84'; ctx.fillRect(0, 0, w, 52);
        ctext(ctx, '乗船のご案内', w / 2, 27, `800 26px ${FONT_JP}`, '#f7f2df');
        const lines = ['① 足元にご注意ください', '② 船が着いてから乗船', '③ 救命胴衣は備え付け', '④ 小雨の日も徐行運航', '⑤ 濡れた甲板はすべり易い'];
        lines.forEach((l, i) => ctext(ctx, l, 18, 96 + i * 42, `700 21px ${FONT_JP}`, '#3d5c60', 'left'));
        ctx.strokeStyle = '#c65845'; ctx.lineWidth = 4; ctx.strokeRect(14, 14, w - 28, h - 28);
      });
      const nb = addGroup(wr, 'noticeBoard');
      nb.position.set(-5.85, 2.55, 0.518);
      addBox(nb, 0.56, 0.7, 0.03, toon('#7c5d40'), 0, 0, -0.015, { edges: 30, inkOpacity: 0.6 });
      const np = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.63), toon('#ffffff', { map: noticeTex, unique: true }));
      np.position.z = 0.006; nb.add(np);
    }
  }

  S.markReflect(wr);
  return wr;
}

/* ================================================================== entry */
export function buildBuildings(S) {
  buildWarehouse(S);
  buildWaitingRoom(S);
}
