// textures.js — every texture is drawn procedurally on a 2D canvas (signs, screens, charts, rope, net ...)
import { canvasTex, FONT, FONT_SERIF, rng } from './geo.js';

function speckle(ctx, w, h, n, color, r, s0 = 0.5, s1 = 2.5, a0 = 0.05, a1 = 0.25) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = a0 + r() * (a1 - a0);
    ctx.fillStyle = color;
    const s = s0 + r() * (s1 - s0);
    ctx.beginPath(); ctx.arc(r() * w, r() * h, s, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function streaks(ctx, w, h, n, color, r, len0 = 0.2, len1 = 0.7, a = 0.25) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h * 0.6, l = h * (len0 + r() * (len1 - len0)), wd = 2 + r() * 7;
    const g = ctx.createLinearGradient(0, y, 0, y + l);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = a * (0.4 + r() * 0.6); ctx.fillStyle = g;
    ctx.fillRect(x, y, wd, l);
  }
  ctx.globalAlpha = 1;
}
function txt(ctx, s, x, y, size, color, o = {}) {
  ctx.font = `${o.weight || 700} ${size}px ${o.serif ? FONT_SERIF : FONT}`;
  ctx.textAlign = o.align || 'center'; ctx.textBaseline = o.base || 'middle';
  ctx.fillStyle = color;
  if (o.rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot); ctx.fillText(s, 0, 0); ctx.restore(); }
  else ctx.fillText(s, x, y);
}
function fish(ctx, x, y, len, col, r, o = {}) {
  ctx.save(); ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(-len * 0.1, -len * 0.26, len * 0.36, -len * 0.04);
  ctx.lineTo(len * 0.52, -len * 0.17); ctx.lineTo(len * 0.47, 0); ctx.lineTo(len * 0.52, len * 0.17);
  ctx.lineTo(len * 0.36, len * 0.04);
  ctx.quadraticCurveTo(-len * 0.1, len * 0.26, -len * 0.5, 0);
  ctx.fill();
  ctx.fillStyle = o.eye || '#1b2a33';
  ctx.beginPath(); ctx.arc(-len * 0.33, -len * 0.03, len * 0.035, 0, 7); ctx.fill();
  if (o.belly) { ctx.fillStyle = o.belly; ctx.beginPath(); ctx.ellipse(-len * 0.08, len * 0.07, len * 0.3, len * 0.07, 0, 0, 7); ctx.fill(); }
  ctx.restore();
}

export function makeTextures() {
  const T = {};
  const r = rng(77);

  // rope strands
  T.rope = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#9a9a9a'; c.lineWidth = 7;
    for (let i = -2; i < 6; i++) { c.beginPath(); c.moveTo(i * 16, h); c.lineTo(i * 16 + 64, 0); c.stroke(); }
    c.strokeStyle = '#ffffff'; c.lineWidth = 3;
    for (let i = -2; i < 6; i++) { c.beginPath(); c.moveTo(i * 16 + 8, h); c.lineTo(i * 16 + 72, 0); c.stroke(); }
  }, { repeat: true });

  // fishing net (diamond mesh)
  T.net = canvasTex(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.lineCap = 'round';
    for (let i = -4; i < 8; i++) {
      c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 128, 128); c.stroke();
      c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 - 128, 128); c.stroke();
    }
  }, { repeat: true });

  // harbour sign: name + caution
  T.signPort = canvasTex(640, 448, (c, w, h) => {
    c.fillStyle = '#eef1ea'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2f6f9a'; c.lineWidth = 14; c.strokeRect(14, 14, w - 28, h - 28);
    txt(c, '汐見港', w / 2, 108, 124, '#234a66', { serif: true, weight: 900 });
    c.strokeStyle = '#3f86b3'; c.lineWidth = 6;
    c.beginPath(); for (let x = 90; x <= w - 90; x += 4) { const y = 186 + Math.sin(x * 0.07) * 7; x === 90 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke();
    c.fillStyle = '#f3c62a'; c.fillRect(60, 214, w - 120, 150);
    c.strokeStyle = '#22262b'; c.lineWidth = 6; c.strokeRect(60, 214, w - 120, 150);
    // warning triangle
    c.fillStyle = '#d8402f'; c.beginPath(); c.moveTo(140, 240); c.lineTo(196, 340); c.lineTo(84, 340); c.closePath(); c.fill();
    txt(c, '!', 140, 304, 76, '#fff', { weight: 900 });
    txt(c, '注意落水', 370, 288, 92, '#c8321f', { weight: 900 });
    txt(c, '足元にご注意ください', w / 2, 398, 30, '#3b5a6b', { weight: 600 });
    // weathering
    streaks(c, w, h, 16, '#8a5a34', r, 0.25, 0.8, 0.22);
    speckle(c, w, h, 260, '#7b6a55', r, 0.6, 2.6, 0.05, 0.22);
    c.fillStyle = 'rgba(238,241,234,0.28)'; c.fillRect(0, 0, w, h);
    for (const [x, y] of [[30, 30], [w - 30, 30], [30, h - 30], [w - 30, h - 30]]) { c.fillStyle = '#7a5a3c'; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
  });

  // blackboard with auction prices
  T.blackboard = canvasTex(640, 448, (c, w, h) => {
    c.fillStyle = '#8a6a45'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2c4a40'; c.fillRect(16, 16, w - 32, h - 32);
    c.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 40; i++) c.fillRect(20 + r() * (w - 80), 20 + r() * (h - 60), 40 + r() * 120, 6 + r() * 16);
    txt(c, '本日の競り価格', w / 2, 70, 54, '#f4f1e4', { weight: 700 });
    c.strokeStyle = '#f4f1e4'; c.lineWidth = 4; c.beginPath(); c.moveTo(120, 104); c.lineTo(w - 120, 104); c.stroke();
    const rows = [['アジ', '280'], ['サバ', '190'], ['ブリ', '520'], ['タコ', '640'], ['イワシ', '120'], ['カレイ', '310']];
    rows.forEach((row, i) => {
      const y = 152 + i * 46;
      txt(c, row[0], 150, y, 40, i % 2 ? '#f7e9a8' : '#f4f1e4', { align: 'left', weight: 600 });
      txt(c, row[1], 420, y, 42, '#f4f1e4', { align: 'right', weight: 700 });
      txt(c, '円/kg', 432, y + 3, 28, '#cfd8cf', { align: 'left', weight: 500 });
    });
    fish(c, 540, 300, 110, '#f4f1e4', r, { rot: -0.25, eye: '#2c4a40' });
    txt(c, '大漁', 545, 150, 44, '#f2a08a', { weight: 700, rot: 0.12 });
    c.fillStyle = '#d8d2c0'; c.fillRect(w - 130, h - 34, 90, 12);
  });

  // ferry timetable (faded)
  T.timetable = canvasTex(512, 640, (c, w, h) => {
    c.fillStyle = '#efe8d4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#4f86a8'; c.fillRect(24, 24, w - 48, 96);
    txt(c, '旅客船 時刻表', w / 2, 74, 58, '#f6f3e8', { weight: 800 });
    c.strokeStyle = '#6f8a96'; c.lineWidth = 3;
    const cols = [60, 230, 330, 430];
    ['行先', '1便', '2便', '3便'].forEach((s, i) => txt(c, s, cols[i] + (i ? 40 : 50), 164, 34, '#3c5d6e', { weight: 700 }));
    c.beginPath(); c.moveTo(40, 190); c.lineTo(w - 40, 190); c.stroke();
    const rows = [['沖ノ島', '8:40', '12:10', '16:30'], ['本土', '9:15', '14:20', '17:45'], ['灯台回り', '10:05', '15:10', '—']];
    rows.forEach((row, j) => {
      const y = 244 + j * 92;
      row.forEach((s, i) => txt(c, s, cols[i] + (i ? 40 : 50), y, i ? 40 : 36, '#41565f', { weight: i ? 700 : 800 }));
      c.beginPath(); c.moveTo(40, y + 46); c.lineTo(w - 40, y + 46); c.stroke();
    });
    c.fillStyle = '#d9603f'; c.fillRect(60, 520, w - 120, 70);
    txt(c, '最終便 17:45', w / 2, 556, 40, '#fbf3e6', { weight: 800 });
    txt(c, '汐見港 旅客係', w / 2, 612, 24, '#6b7c84', { weight: 600 });
    c.fillStyle = 'rgba(239,232,212,0.42)'; c.fillRect(0, 0, w, h);
    streaks(c, w, h, 10, '#9a7a52', r, 0.2, 0.6, 0.16);
    speckle(c, w, h, 200, '#8c7c62', r, 0.5, 2.2, 0.04, 0.16);
  });

  // buoy numbers atlas (4 cells)
  T.buoys = canvasTex(512, 128, (c, w, h) => {
    const cols = ['#e8a13a', '#e2683a', '#e8c23a', '#d9583a'];
    const nums = ['3', '7', '12', '5'];
    for (let i = 0; i < 4; i++) {
      c.fillStyle = cols[i]; c.fillRect(i * 128, 0, 128, h);
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(i * 128, 0, 128, 22); c.fillRect(i * 128, h - 26, 128, 26);
      txt(c, nums[i], i * 128 + 64, 66, nums[i].length > 1 ? 62 : 84, '#f6f1e2', { weight: 900 });
    }
    speckle(c, w, h, 500, '#f2ede0', r, 0.6, 3, 0.1, 0.4);
    speckle(c, w, h, 300, '#6b4a34', r, 0.6, 2.5, 0.1, 0.35);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, 0, w, h);
  });

  // radar screen (emissive)
  T.radar = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#06140f'; c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const g = c.createRadialGradient(cx, cy, 4, cx, cy, 118);
    g.addColorStop(0, 'rgba(60,255,170,0.30)'); g.addColorStop(1, 'rgba(20,120,80,0.04)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, 118, 0, 7); c.fill();
    c.strokeStyle = '#3fe89a'; c.lineWidth = 2;
    for (const rr of [30, 60, 90, 118]) { c.beginPath(); c.arc(cx, cy, rr, 0, 7); c.stroke(); }
    c.beginPath(); c.moveTo(cx - 118, cy); c.lineTo(cx + 118, cy); c.moveTo(cx, cy - 118); c.lineTo(cx, cy + 118); c.stroke();
    const sg = c.createConicGradient(-0.9, cx, cy);
    sg.addColorStop(0, 'rgba(90,255,180,0.75)'); sg.addColorStop(0.16, 'rgba(60,255,170,0.0)'); sg.addColorStop(1, 'rgba(60,255,170,0.0)');
    c.fillStyle = sg; c.beginPath(); c.arc(cx, cy, 118, 0, 7); c.fill();
    c.fillStyle = '#d8ffe8';
    for (const [x, y, s] of [[70, 90, 5], [88, 82, 3], [150, 70, 4], [176, 150, 5], [100, 170, 4], [60, 140, 3], [140, 190, 3]]) { c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); }
    txt(c, '1.5NM', cx, h - 14, 15, '#7dffbf', { weight: 600 });
  });

  // fish finder (emissive)
  T.fishfinder = canvasTex(256, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a4a'); g.addColorStop(1, '#06142a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { c.strokeStyle = 'rgba(120,190,255,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y < h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    // bottom echo
    c.fillStyle = '#f0a030'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) c.lineTo(x, 170 + Math.sin(x * 0.045) * 16 + Math.sin(x * 0.13) * 6 + r() * 5);
    c.lineTo(w, h); c.closePath(); c.fill();
    c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) c.lineTo(x, 182 + Math.sin(x * 0.045) * 16 + Math.sin(x * 0.13) * 6 + r() * 4);
    c.lineTo(w, h); c.closePath(); c.fill();
    // fish marks
    for (const [x, y, s] of [[60, 110, 9], [82, 122, 7], [150, 96, 10], [176, 118, 6], [200, 104, 8], [112, 140, 7]]) {
      c.strokeStyle = '#ff6a3a'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, s, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.strokeStyle = '#ffe070'; c.lineWidth = 2; c.beginPath(); c.arc(x, y + 1, s, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    }
    txt(c, '32.4m', w - 12, 22, 22, '#bfe6ff', { align: 'right', weight: 700 });
    txt(c, '18.4℃', 12, 22, 20, '#bfe6ff', { align: 'left', weight: 700 });
  });

  // sea chart
  T.chart = canvasTex(384, 512, (c, w, h) => {
    c.fillStyle = '#f1ead2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#cfe6ea'; c.fillRect(14, 14, w - 28, h - 28);
    // land masses
    c.fillStyle = '#e6dfb4'; c.strokeStyle = '#5b6b5e'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(14, 14); c.lineTo(170, 14); c.quadraticCurveTo(150, 90, 100, 120); c.quadraticCurveTo(60, 150, 80, 210); c.quadraticCurveTo(40, 250, 14, 240); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(w - 14, h - 14); c.lineTo(w - 14, 330); c.quadraticCurveTo(300, 340, 270, 390); c.quadraticCurveTo(220, 420, 200, h - 14); c.closePath(); c.fill(); c.stroke();
    // depth contours
    c.strokeStyle = 'rgba(60,120,150,0.5)'; c.lineWidth = 1.5;
    for (let k = 1; k <= 4; k++) {
      c.beginPath();
      for (let t = 0; t <= 1.001; t += 0.02) { const a = t * Math.PI * 2; const rr = 60 + k * 34 + Math.sin(a * 3 + k) * 12; const x = 210 + Math.cos(a) * rr * 0.9, y = 250 + Math.sin(a) * rr; t === 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
      c.stroke();
    }
    // grid
    c.strokeStyle = 'rgba(70,90,100,0.25)'; c.lineWidth = 1;
    for (let x = 64; x < w; x += 64) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x, h - 14); c.stroke(); }
    for (let y = 64; y < h; y += 64) { c.beginPath(); c.moveTo(14, y); c.lineTo(w - 14, y); c.stroke(); }
    // route
    c.strokeStyle = '#d8402f'; c.lineWidth = 3; c.setLineDash([10, 7]);
    c.beginPath(); c.moveTo(96, 150); c.quadraticCurveTo(200, 200, 250, 300); c.quadraticCurveTo(270, 360, 230, 420); c.stroke(); c.setLineDash([]);
    // compass rose
    c.save(); c.translate(300, 90); c.strokeStyle = '#3c5a6a'; c.fillStyle = '#3c5a6a'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, 34, 0, 7); c.stroke();
    for (let i = 0; i < 8; i++) { c.save(); c.rotate(i * Math.PI / 4); c.beginPath(); c.moveTo(0, -34); c.lineTo(5, -8); c.lineTo(-5, -8); c.closePath(); c.fill(); c.restore(); }
    c.restore();
    txt(c, 'N', 300, 44, 18, '#3c5a6a', { weight: 800 });
    txt(c, '汐見港', 150, 60, 22, '#4a5a50', { weight: 700 });
    txt(c, '水深 20m', 210, 252, 15, '#3c6a80', { weight: 600 });
    c.strokeStyle = 'rgba(120,100,70,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
  });

  // tide table
  T.tide = canvasTex(256, 384, (c, w, h) => {
    c.fillStyle = '#f3eedd'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3f7fa6'; c.fillRect(16, 16, w - 32, 54);
    txt(c, '潮汐表', w / 2, 44, 36, '#f6f3e8', { weight: 800 });
    c.strokeStyle = '#8aa0aa'; c.lineWidth = 1.5;
    for (let y = 110; y <= 250; y += 35) { c.beginPath(); c.moveTo(26, y); c.lineTo(w - 26, y); c.stroke(); }
    c.strokeStyle = '#2f6f9a'; c.lineWidth = 4; c.beginPath();
    for (let x = 26; x <= w - 26; x += 3) { const y = 180 - Math.sin((x - 26) / (w - 52) * Math.PI * 3.2 + 0.6) * 56; x === 26 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    c.strokeStyle = '#d8402f'; c.lineWidth = 3; c.beginPath(); c.moveTo(150, 96); c.lineTo(150, 256); c.stroke();
    txt(c, '現在', 150, 86, 17, '#d8402f', { weight: 800 });
    const rows = [['満潮', '6:12', '18:40'], ['干潮', '12:38', '0:55']];
    rows.forEach((row, i) => {
      const y = 296 + i * 38;
      txt(c, row[0], 58, y, 26, '#3c5d6e', { weight: 800 });
      txt(c, row[1], 140, y, 26, '#41565f', { weight: 700 }); txt(c, row[2], 214, y, 26, '#41565f', { weight: 700 });
    });
    speckle(c, w, h, 120, '#8c7c62', r, 0.5, 2, 0.04, 0.15);
  });

  // catch photos + amulet atlas (4 cells)
  T.photos = canvasTex(256, 256, (c, w, h) => {
    const bgs = ['#9fd0e6', '#f0e6d0', '#7fb7d6', '#e8d8c0'];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 128, y = Math.floor(i / 2) * 128;
      c.fillStyle = '#ffffff'; c.fillRect(x, y, 128, 128);
      c.fillStyle = bgs[i]; c.fillRect(x + 7, y + 7, 114, 114);
      if (i === 0) { fish(c, x + 64, y + 64, 92, '#d9584a', r, { belly: '#f4b8a8' }); }
      else if (i === 1) { c.fillStyle = '#cfe8f0'; c.fillRect(x + 7, y + 78, 114, 43); fish(c, x + 46, y + 58, 56, '#8fa9b8', r, { rot: 0.2, belly: '#e6eef2' }); fish(c, x + 84, y + 84, 50, '#7f9aab', r, { rot: -0.3, belly: '#e6eef2' }); }
      else if (i === 2) { c.fillStyle = '#3f86b3'; c.fillRect(x + 7, y + 76, 114, 45); c.fillStyle = '#f4f1e6'; c.beginPath(); c.moveTo(x + 26, y + 78); c.lineTo(x + 100, y + 78); c.lineTo(x + 90, y + 96); c.lineTo(x + 36, y + 96); c.closePath(); c.fill(); c.fillStyle = '#e2683a'; c.fillRect(x + 52, y + 56, 22, 22); c.fillStyle = '#f6d36a'; c.beginPath(); c.arc(x + 70, y + 30, 12, 0, 7); c.fill(); }
      else { fish(c, x + 44, y + 46, 58, '#e0a040', r, { rot: 0.15 }); fish(c, x + 80, y + 70, 62, '#d9584a', r, { rot: -0.2, belly: '#f4b8a8' }); fish(c, x + 52, y + 94, 54, '#8fa9b8', r, { rot: 0.05, belly: '#e6eef2' }); }
    }
  });
  T.amulet = canvasTex(128, 192, (c, w, h) => {
    c.fillStyle = '#f6f1e2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#c8321f'; c.fillRect(14, 34, 100, 144);
    c.fillStyle = '#f6f1e2'; c.fillRect(22, 42, 84, 128);
    c.fillStyle = '#c8321f'; c.fillRect(22, 42, 84, 34);
    txt(c, '大漁', 64, 60, 28, '#f6e7a8', { weight: 900 });
    txt(c, '安全', 64, 112, 38, '#c8321f', { weight: 900, serif: true });
    c.strokeStyle = '#d9a441'; c.lineWidth = 5; c.beginPath(); c.moveTo(34, 152); c.quadraticCurveTo(64, 136, 94, 152); c.stroke();
    c.strokeStyle = '#d9a441'; c.lineWidth = 6; c.beginPath(); c.moveTo(64, 34); c.quadraticCurveTo(64, 6, 86, 6); c.stroke();
  });

  // vending machine front (base colour) + emissive light box
  const vend = (emissive) => (c, w, h) => {
    c.fillStyle = emissive ? '#000' : '#e9eeec'; c.fillRect(0, 0, w, h);
    // body
    if (!emissive) { c.fillStyle = '#3f86b3'; c.fillRect(0, 560, w, 70); c.fillStyle = '#2f6f9a'; c.fillRect(0, 630, w, 394); }
    // light box
    c.fillStyle = emissive ? '#f8fbff' : '#f4f8fa'; c.fillRect(34, 40, w - 68, 480);
    const drinkCols = ['#5fae5a', '#d9583a', '#e8c23a', '#3f86b3', '#f2f2ee', '#8a5a3c', '#e68aa8', '#3aa6a0', '#f0a030'];
    for (let row = 0; row < 3; row++) {
      const y0 = 62 + row * 154;
      c.fillStyle = emissive ? '#dfeaf2' : '#dbe6ec'; c.fillRect(46, y0 + 112, w - 92, 26);
      for (let i = 0; i < 7; i++) {
        const x = 62 + i * 58, col = drinkCols[(row * 3 + i) % drinkCols.length];
        c.fillStyle = col; c.fillRect(x, y0 + 26, 36, 84);
        c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(x + 4, y0 + 46, 28, 26);
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + 14, y0 + 8, 8, 18);
        c.fillStyle = emissive ? '#7fe0ff' : '#3f86b3'; c.fillRect(x + 8, y0 + 118, 20, 12);
      }
    }
    // coin slot / buttons
    if (!emissive) {
      c.fillStyle = '#22303a'; c.fillRect(w - 120, 660, 80, 120); c.fillStyle = '#c9d2d6'; c.fillRect(w - 100, 690, 40, 8); c.fillRect(w - 100, 720, 40, 30);
      c.fillStyle = '#1b262e'; c.fillRect(60, 900, w - 120, 80);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(60, 900, w - 120, 14);
      txt(c, 'つめた〜い', 250, 596, 40, '#f4f8fa', { weight: 800 });
      streaks(c, w, h, 18, '#8a5a34', r, 0.15, 0.5, 0.3);
      speckle(c, w, h, 300, '#7b5a3c', r, 0.6, 3, 0.05, 0.3);
    } else {
      c.fillStyle = '#1c3a52'; c.fillRect(60, 900, w - 120, 80);
      c.fillStyle = '#0c2233'; c.fillRect(w - 120, 660, 80, 120);
    }
  };
  T.vending = canvasTex(512, 1024, vend(false));
  T.vendingGlow = canvasTex(512, 1024, vend(true));

  // boat name boards (4 cells)
  T.boatNames = canvasTex(512, 128, (c, w, h) => {
    const names = ['汐見丸', '海幸丸', '第三汐見丸', 'はやて'];
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#f6f6f0'; c.fillRect(i * 128, 0, 128, h);
      c.strokeStyle = '#2f6f9a'; c.lineWidth = 6; c.strokeRect(i * 128 + 6, 6, 116, h - 12);
      const s = names[i].length > 3 ? 30 : 44;
      txt(c, names[i], i * 128 + 64, 66, s, '#1f3d52', { weight: 900, serif: true });
    }
    speckle(c, w, h, 160, '#8a6a4c', r, 0.5, 2.2, 0.05, 0.25);
  });

  // brass name plate on the plinth
  T.plate = canvasTex(640, 112, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f0c768'); g.addColorStop(1, '#c9952f');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#8a641c'; c.lineWidth = 4; c.strokeRect(8, 8, w - 16, h - 16);
    txt(c, '太陽雨の小漁港', w / 2, 58, 58, '#6e4e12', { weight: 900, serif: true });
  });

  // warehouse fascia sign
  T.whSign = canvasTex(768, 128, (c, w, h) => {
    c.fillStyle = '#eef1ea'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2f6f9a'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16);
    txt(c, '汐見漁業協同組合  荷捌所', w / 2, 66, 58, '#234a66', { weight: 900 });
    streaks(c, w, h, 14, '#8a5a34', r, 0.3, 0.9, 0.25);
    speckle(c, w, h, 200, '#7b6a55', r, 0.6, 2.6, 0.05, 0.2);
    c.fillStyle = 'rgba(238,241,234,0.2)'; c.fillRect(0, 0, w, h);
  });
  T.waitSign = canvasTex(384, 112, (c, w, h) => {
    c.fillStyle = '#f1ede0'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#3f7f6a'; c.lineWidth = 7; c.strokeRect(7, 7, w - 14, h - 14);
    txt(c, '乗船待合所', w / 2, 58, 60, '#2c5a4c', { weight: 900 });
    streaks(c, w, h, 8, '#8a5a34', r, 0.3, 0.9, 0.2);
  });

  // wall clock (after school, 3:40)
  T.clock = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#5a4634'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill();
    c.fillStyle = '#f4efdf'; c.beginPath(); c.arc(128, 128, 108, 0, 7); c.fill();
    c.strokeStyle = '#2a3338'; c.lineWidth = 5;
    for (let i = 0; i < 12; i++) { c.save(); c.translate(128, 128); c.rotate(i * Math.PI / 6); c.beginPath(); c.moveTo(0, -100); c.lineTo(0, i % 3 ? -88 : -80); c.stroke(); c.restore(); }
    const hand = (ang, len, wd) => { c.save(); c.translate(128, 128); c.rotate(ang); c.lineWidth = wd; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 10); c.lineTo(0, -len); c.stroke(); c.restore(); };
    hand(Math.PI / 2 + 0.2, 54, 9); hand(Math.PI + 0.9, 82, 6);
    c.fillStyle = '#c8321f'; c.beginPath(); c.arc(128, 128, 8, 0, 7); c.fill();
    speckle(c, w, h, 80, '#b8a888', r, 0.6, 3, 0.05, 0.15);
  });

  // posters (2 cells) for the waiting room
  T.posters = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#f2ead6'; c.fillRect(0, 0, 128, 256);
    c.fillStyle = '#d8402f'; c.fillRect(10, 10, 108, 60);
    txt(c, '海難事故防止', 64, 42, 19, '#fff', { weight: 900 });
    c.strokeStyle = '#2f6f9a'; c.lineWidth = 5; c.beginPath(); c.arc(64, 150, 40, 0, 7); c.stroke();
    c.fillStyle = '#e2683a'; c.beginPath(); c.moveTo(64, 118); c.lineTo(92, 168); c.lineTo(36, 168); c.closePath(); c.fill();
    txt(c, '救命胴衣', 64, 218, 22, '#234a66', { weight: 900 });
    c.fillStyle = '#e6f0f2'; c.fillRect(128, 0, 128, 256);
    c.fillStyle = '#3f86b3'; c.fillRect(128, 0, 128, 44);
    txt(c, '航路図', 192, 24, 26, '#fff', { weight: 900 });
    c.strokeStyle = '#2f6f9a'; c.lineWidth = 4; c.beginPath(); c.moveTo(146, 200); c.quadraticCurveTo(170, 120, 200, 130); c.quadraticCurveTo(230, 140, 240, 70); c.stroke();
    c.fillStyle = '#e6dfb4'; c.beginPath(); c.arc(160, 100, 22, 0, 7); c.fill(); c.beginPath(); c.arc(236, 210, 18, 0, 7); c.fill();
    for (const [x, y] of [[146, 200], [200, 130], [240, 70]]) { c.fillStyle = '#d8402f'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(242,234,214,0.3)'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 120, '#8c7c62', r, 0.5, 2, 0.04, 0.14);
  });

  // calendar for the warehouse
  T.calendar = canvasTex(256, 320, (c, w, h) => {
    c.fillStyle = '#f6f3e8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7fb7d6'; c.fillRect(12, 12, w - 24, 150);
    c.fillStyle = '#f4f1e6'; c.beginPath(); c.moveTo(50, 120); c.lineTo(206, 120); c.lineTo(190, 146); c.lineTo(66, 146); c.closePath(); c.fill();
    c.fillStyle = '#e2683a'; c.fillRect(110, 86, 36, 34);
    c.fillStyle = '#d8402f'; c.fillRect(12, 12, w - 24, 34);
    txt(c, '12月', w / 2, 30, 24, '#fff', { weight: 900 });
    txt(c, '2', w / 2, 232, 110, '#d8402f', { weight: 900 });
    txt(c, '水曜日', w / 2, 300, 22, '#41565f', { weight: 700 });
  });

  // scale dial
  T.dial = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#f4f1e6'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill();
    c.strokeStyle = '#2a3338'; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 58, 0, 7); c.stroke();
    for (let i = 0; i <= 10; i++) { c.save(); c.translate(64, 64); c.rotate(-Math.PI * 0.75 + i * Math.PI * 0.15); c.beginPath(); c.moveTo(0, -54); c.lineTo(0, -44); c.stroke(); c.restore(); }
    c.strokeStyle = '#c8321f'; c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(92, 38); c.stroke();
    txt(c, 'kg', 64, 96, 20, '#2a3338', { weight: 800 });
  });

  // radio dial (emissive)
  T.radio = canvasTex(128, 64, (c, w, h) => {
    c.fillStyle = '#1c1a16'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f2e2a8'; c.fillRect(8, 10, w - 16, 26);
    c.strokeStyle = '#4a3a22'; c.lineWidth = 2;
    for (let x = 14; x < w - 12; x += 8) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x, x % 24 === 14 ? 30 : 22); c.stroke(); }
    txt(c, 'FM  82  88  94  100  106', w / 2, 48, 9, '#f2e2a8', { weight: 600 });
    c.fillStyle = '#ff5a3a'; c.fillRect(70, 8, 3, 30);
  });

  // stickers for the instrument cases (4 cells)
  T.stickers = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#f4f1e6'; c.fillRect(0, 0, w, h);
    // music note
    c.fillStyle = '#f6c62a'; c.beginPath(); c.arc(64, 64, 58, 0, 7); c.fill();
    c.fillStyle = '#22303a'; c.beginPath(); c.ellipse(48, 86, 14, 10, -0.4, 0, 7); c.fill(); c.fillRect(58, 34, 6, 54); c.fillRect(58, 34, 30, 8); c.fillRect(82, 34, 6, 44); c.beginPath(); c.ellipse(74, 76, 14, 10, -0.4, 0, 7); c.fill();
    // star
    c.fillStyle = '#3f86b3'; c.beginPath(); c.arc(192, 64, 58, 0, 7); c.fill();
    c.fillStyle = '#f6f1e2'; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 20 : 46; c.lineTo(192 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); }
    c.closePath(); c.fill();
    // wave
    c.fillStyle = '#f4f1e6'; c.fillRect(6, 134, 116, 116);
    c.strokeStyle = '#2f9aa0'; c.lineWidth = 9;
    for (let k = 0; k < 3; k++) { c.beginPath(); for (let x = 16; x <= 112; x += 4) { const y = 164 + k * 26 + Math.sin(x * 0.12 + k) * 7; x === 16 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); }
    // cat face
    c.fillStyle = '#e2683a'; c.beginPath(); c.arc(192, 200, 52, 0, 7); c.fill();
    c.beginPath(); c.moveTo(150, 170); c.lineTo(158, 132); c.lineTo(186, 156); c.closePath(); c.fill(); c.beginPath(); c.moveTo(234, 170); c.lineTo(226, 132); c.lineTo(198, 156); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(192, 212, 30, 24, 0, 0, 7); c.fill();
    c.fillStyle = '#22303a'; c.beginPath(); c.arc(174, 192, 6, 0, 7); c.arc(210, 192, 6, 0, 7); c.fill();
    c.beginPath(); c.moveTo(186, 206); c.lineTo(198, 206); c.lineTo(192, 214); c.closePath(); c.fill();
  });

  // wooden plank pattern for the dinghy / doors
  T.planks = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = `rgba(90,60,30,${0.05 + r() * 0.12})`; c.fillRect(0, i * 32, w, 32);
      c.fillStyle = 'rgba(60,40,20,0.55)'; c.fillRect(0, i * 32, w, 3);
      for (let k = 0; k < 5; k++) { c.fillStyle = 'rgba(70,45,20,0.10)'; c.fillRect(r() * w, i * 32 + 4 + r() * 22, 30 + r() * 90, 2); }
    }
  }, { repeat: true });

  // corrugated metal siding
  T.siding = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
      c.fillStyle = g; c.fillRect(x, 0, 16, h);
    }
  }, { repeat: true });

  return T;
}
