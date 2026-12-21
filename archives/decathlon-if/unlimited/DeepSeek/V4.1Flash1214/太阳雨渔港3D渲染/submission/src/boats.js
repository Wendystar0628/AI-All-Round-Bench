import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, sstep, smooth01, mulberry32, canvasTexture, makeCanvas, toon, basic, glassMaterial,
  addBox, addCyl, addSphere, addGroup, addEdges, addOutline, mergeGeos, xform, tubeFromPoints,
  ctext, grunge, roundRect, PALETTE, ropeTwistTexture,
} from './utils.js';
import { makeCausticMaterial } from './water.js';
import { makeLightShaft } from './puddle.js';

const FONT_JP = '"Yu Gothic", "Yu Gothic UI", "Meiryo", "MS Gothic", sans-serif';
const FONT_SERIF = '"Yu Mincho", "Yu Gothic", "Mincho", serif';

/* ================================================================== textures */
function hullTexture(seed = 1, stripe = '#d45846') {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const rng = mulberry32(seed);
    // v=0 (port gunwale top) -> canvas y=h ; v=0.5 keel -> y=h/2 ; v=1 star gunwale -> y=0
    ctx.fillStyle = '#f2f0e6'; ctx.fillRect(0, 0, w, h);
    // subtle panel / paint variation
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, y = rng() * h * 0.55 + h * 0.22, r = 30 + rng() * 110;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(196,200,190,0.22)' : 'rgba(255,255,250,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // deep teal bottom
    ctx.fillStyle = '#2b616b';
    ctx.fillRect(0, 0, w, h * 0.165); ctx.fillRect(0, h * 0.835, w, h * 0.165);
    // waterline stripe
    ctx.fillStyle = stripe;
    ctx.fillRect(0, h * 0.165, w, h * 0.052); ctx.fillRect(0, h * 0.783, w, h * 0.052);
    // thin shadow line under stripe
    ctx.fillStyle = 'rgba(48,72,78,0.38)';
    ctx.fillRect(0, h * 0.217, w, h * 0.018); ctx.fillRect(0, h * 0.765, w, h * 0.018);
    // white top gloss line
    ctx.fillStyle = 'rgba(255,255,250,0.65)';
    ctx.fillRect(0, h * 0.135, w, 5); ctx.fillRect(0, h * 0.855, w, 5);
    // scupper / plank seams
    for (let x = 80; x < w; x += 170) {
      ctx.fillStyle = 'rgba(112,138,138,0.28)'; ctx.fillRect(x, h * 0.24, 3, h * 0.52);
      ctx.fillStyle = 'rgba(255,255,250,0.4)'; ctx.fillRect(x + 3, h * 0.24, 2, h * 0.52);
    }
    // rust blooms & streaks along the waterline and bow
    const nr = 12 + Math.floor(rng() * 8);
    for (let i = 0; i < nr; i++) {
      const top = rng() < 0.5;
      const x = rng() * w, y = top ? h * 0.16 + rng() * 60 : h * 0.84 - rng() * 60;
      const r = 10 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(158,88,44,0.72)'); g.addColorStop(0.5, 'rgba(170,104,52,0.4)'); g.addColorStop(1, 'rgba(160,96,50,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 0.9, r * 1.3, rng() * 0.5, 0, TAU); ctx.fill();
      const dir = top ? -1 : 1;
      const g2 = ctx.createLinearGradient(0, y, 0, y + dir * 55);
      g2.addColorStop(0, 'rgba(150,84,42,0.55)'); g2.addColorStop(1, 'rgba(150,84,42,0)');
      ctx.fillStyle = g2; ctx.fillRect(x - 2, Math.min(y, y + dir * 55), 4 + rng() * 3, 55);
    }
    // grime & scuffs
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(90,114,114,0.22)' : 'rgba(255,255,250,0.3)';
      ctx.lineWidth = 1 + rng() * 2;
      const x = rng() * w, y = h * 0.28 + rng() * h * 0.44, len = 10 + rng() * 46;
      ctx.beginPath(); ctx.moveTo(x, y + (rng() - 0.5) * 4); ctx.lineTo(x + len, y + (rng() - 0.5) * 4); ctx.stroke();
    }
    // faint sheen bands
    for (let i = 0; i < 8; i++) {
      const x = rng() * w;
      const g = ctx.createLinearGradient(x, 0, x + 60, 0);
      g.addColorStop(0, 'rgba(255,255,250,0)'); g.addColorStop(0.5, 'rgba(255,255,250,0.25)'); g.addColorStop(1, 'rgba(255,255,250,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 60, h);
    }
  }, { aniso: 8 });
}

function deckTexture(seed = 3) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#ddd6c2'; ctx.fillRect(0, 0, w, h);
    // planks along x
    for (let i = 0; i < 9; i++) {
      const y = i * (h / 9);
      ctx.fillStyle = i % 2 ? 'rgba(250,246,232,0.2)' : 'rgba(120,104,78,0.10)';
      ctx.fillRect(0, y, w, h / 9);
      ctx.fillStyle = 'rgba(86,78,62,0.42)'; ctx.fillRect(0, y, w, 2.5);
      ctx.fillStyle = 'rgba(255,252,240,0.35)'; ctx.fillRect(0, y + 2.5, w, 1.5);
    }
    // scattered grain / anti-slip speckles
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(100,88,66,0.24)' : 'rgba(255,250,232,0.32)';
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 1 + rng() * 3);
    }
    // wet dark patches
    for (let i = 0; i < 9; i++) {
      const x = rng() * w, y = rng() * h, r = 20 + rng() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(82,108,110,0.26)'); g.addColorStop(1, 'rgba(82,108,110,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { aniso: 8 });
}

function cabinTexture(seed = 4) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.fillStyle = '#f3f1e8'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      const x = rng() * w, y = rng() * h, r = 24 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.5 ? 'rgba(182,196,190,0.18)' : 'rgba(255,255,252,0.26)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // panel seams
    ctx.strokeStyle = 'rgba(118,138,138,0.36)'; ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 170) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, h * 0.52); ctx.lineTo(w, h * 0.52); ctx.stroke();
    // rust at lower edge & corners
    const g = ctx.createLinearGradient(0, h * 0.7, 0, h);
    g.addColorStop(0, 'rgba(120,142,140,0)'); g.addColorStop(1, 'rgba(94,116,116,0.5)');
    ctx.fillStyle = g; ctx.fillRect(0, h * 0.7, w, h * 0.3);
    for (let i = 0; i < 10; i++) {
      const x = rng() * w, y = rng() * h * 0.72 + h * 0.12, r = 6 + rng() * 16;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, 'rgba(158,92,48,0.62)'); gg.addColorStop(1, 'rgba(158,92,48,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.5, 0.2, 0, TAU); ctx.fill();
      const g2 = ctx.createLinearGradient(0, y, 0, y + 46);
      g2.addColorStop(0, 'rgba(150,88,46,0.5)'); g2.addColorStop(1, 'rgba(150,88,46,0)');
      ctx.fillStyle = g2; ctx.fillRect(x - 2, y, 4, 46);
    }
    grunge(ctx, w, h, rng, 45, ['rgba(110,136,134,0.08)', 'rgba(255,255,250,0.1)'], 16);
  }, { aniso: 8 });
}

function radarTexture() {
  return canvasTexture(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#163238'; ctx.fillRect(0, 0, w, h);
    // bezel
    ctx.strokeStyle = '#7f9892'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    const cx = w * 0.46, cy = h * 0.5, R = h * 0.4;
    // radar screen
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, R);
    g.addColorStop(0, '#8ff5cf'); g.addColorStop(0.35, '#38b890'); g.addColorStop(0.8, '#0f5f60'); g.addColorStop(1, '#08383f');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    // range rings
    ctx.strokeStyle = 'rgba(178,255,214,0.5)';
    for (const rr of [0.33, 0.66, 1.0]) { ctx.lineWidth = rr === 1 ? 4 : 2; ctx.beginPath(); ctx.arc(cx, cy, R * rr, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    // sweep wedge
    ctx.save();
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, -0.9, -0.25); ctx.closePath();
    const sg = ctx.createRadialGradient(cx, cy, 2, cx, cy, R);
    sg.addColorStop(0, 'rgba(210,255,228,0.75)'); sg.addColorStop(1, 'rgba(120,246,190,0.05)');
    ctx.fillStyle = sg; ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#dcffe9'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(-0.9) * R, cy + Math.sin(-0.9) * R); ctx.stroke();
    // blips
    for (const [dx, dy, s] of [[0.35, -0.3, 5], [-0.4, 0.25, 4], [0.12, 0.52, 3.5], [-0.2, -0.5, 3]]) {
      ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.arc(cx + dx * R, cy + dy * R, s, 0, TAU); ctx.fill();
    }
    // readouts
    ctext(ctx, 'RADAR', 14, 20, '700 15px Arial', '#a8ead0', 'left');
    ctext(ctx, '1.5nm', w - 14, 20, '700 15px "Consolas"', '#a8ead0', 'right');
    ctext(ctx, 'N-UP', 14, h - 18, '700 14px Arial', '#83cfb5', 'left');
    ctext(ctx, '潮見沖', w - 14, h - 18, `700 15px ${FONT_JP}`, '#83cfb5', 'right');
  }, { aniso: 4 });
}

function sonarTexture() {
  return canvasTexture(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#0d2a3e'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#7f9892'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    // water column
    const g = ctx.createLinearGradient(0, 18, 0, h - 18);
    g.addColorStop(0, '#1e6f9a'); g.addColorStop(0.55, '#1a567c'); g.addColorStop(1, '#102f47');
    ctx.fillStyle = g; ctx.fillRect(16, 16, w - 32, h - 32);
    // bottom contour
    ctx.fillStyle = '#6c7c5e';
    ctx.beginPath(); ctx.moveTo(16, h - 16);
    for (let x = 16; x <= w - 16; x += 12) ctx.lineTo(x, h - 46 - Math.sin(x * 0.05) * 10 - x * 0.04);
    ctx.lineTo(w - 16, h - 16); ctx.closePath(); ctx.fill();
    // sonar arcs & fish blips
    ctx.strokeStyle = 'rgba(255,196,86,0.9)'; ctx.lineWidth = 3;
    for (let x = 20; x < w - 16; x += 22) { ctx.beginPath(); ctx.arc(x, h - 40, 16, Math.PI, Math.PI * 2); ctx.stroke(); }
    for (const [x, y, s] of [[90, 78, 6], [118, 92, 5], [150, 76, 7], [132, 64, 4], [170, 96, 4], [70, 104, 4]]) {
      ctx.fillStyle = '#ffb24e'; ctx.beginPath(); ctx.ellipse(x, y, s * 1.5, s * 0.7, -0.3, 0, TAU); ctx.fill();
    }
    ctext(ctx, 'FISH', 18, 34, '700 15px Arial', '#d8f2ff', 'left');
    ctext(ctx, '12.4m', w - 18, 34, '700 16px "Consolas"', '#ffe39a', 'right');
    ctext(ctx, '28.6℃', 18, h - 26, '700 14px "Consolas"', '#a8daf2', 'left');
    ctext(ctx, '潮見港', w - 18, h - 26, `700 14px ${FONT_JP}`, '#a8daf2', 'right');
  }, { aniso: 4 });
}

function chartTexture() {
  return canvasTexture(512, 400, (ctx, w, h) => {
    const rng = mulberry32(88);
    ctx.fillStyle = '#f3ead0'; ctx.fillRect(0, 0, w, h);
    // sea tint
    ctx.fillStyle = '#cfe3d8'; ctx.fillRect(10, 10, w - 20, h - 20);
    // grid / meridians
    ctx.strokeStyle = 'rgba(84,118,122,0.35)'; ctx.lineWidth = 2;
    for (let x = 30; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, h - 10); ctx.stroke(); }
    for (let y = 26; y < h; y += 56) { ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(w - 10, y); ctx.stroke(); }
    // coastline (land on left-top)
    ctx.fillStyle = '#e6d5ad';
    ctx.beginPath();
    ctx.moveTo(10, 10); ctx.lineTo(220, 10);
    ctx.bezierCurveTo(190, 70, 210, 100, 150, 130);
    ctx.bezierCurveTo(100, 150, 130, 210, 76, 240);
    ctx.bezierCurveTo(50, 262, 70, 300, 10, 340);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b5a3e'; ctx.lineWidth = 4; ctx.stroke();
    // breakwater & harbour marks
    ctx.strokeStyle = '#3e6770'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(156, 156); ctx.lineTo(262, 158); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(330, 250); ctx.lineTo(448, 252); ctx.stroke();
    // depth soundings
    ctx.fillStyle = 'rgba(56,92,98,0.85)';
    for (let i = 0; i < 34; i++) {
      const x = 180 + rng() * 300, y = 48 + rng() * 310;
      ctext(ctx, String(3 + Math.floor(rng() * 22)), x, y, '600 16px "Consolas", monospace', 'rgba(56,92,98,0.82)');
    }
    // route dashed red
    ctx.strokeStyle = 'rgba(198,78,64,0.85)'; ctx.lineWidth = 4; ctx.setLineDash([12, 9]);
    ctx.beginPath(); ctx.moveTo(190, 180); ctx.bezierCurveTo(280, 195, 330, 260, 430, 320); ctx.stroke();
    ctx.setLineDash([]);
    // compass rose
    ctx.save(); ctx.translate(420, 92);
    ctx.strokeStyle = '#355e66'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 28, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#c45a48'; ctx.beginPath(); ctx.moveTo(0, -46); ctx.lineTo(10, 0); ctx.lineTo(0, 46); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#355e66'; ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(0, 9); ctx.lineTo(46, 0); ctx.lineTo(0, -9); ctx.closePath(); ctx.fill();
    ctext(ctx, 'N', 0, -58, '800 22px Georgia', '#355e66');
    ctx.restore();
    // title block
    ctx.fillStyle = 'rgba(247,241,222,0.94)'; ctx.fillRect(14, h - 76, 250, 60);
    ctx.strokeStyle = 'rgba(70,100,104,0.8)'; ctx.lineWidth = 3; ctx.strokeRect(14, h - 76, 250, 60);
    ctext(ctx, '潮見港 周辺 海図', 30, h - 54, `800 27px ${FONT_SERIF}`, '#2f525a', 'left');
    ctext(ctx, 'SHIOMI HARBOUR  ·  CHART No.217', 30, h - 30, '600 13px Georgia, serif', '#496f74', 'left');
    // hand annotations
    ctx.save(); ctx.translate(300, 120); ctx.rotate(-0.14);
    ctext(ctx, '大物ポイント!', 0, 0, `800 26px "KaiTi", "Yu Gothic", sans-serif`, 'rgba(196,70,56,0.9)');
    ctx.restore();
    // creases & stains
    ctx.strokeStyle = 'rgba(120,100,66,0.28)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2 - 8, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, h * 0.52); ctx.lineTo(w, h * 0.52 + 6); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const x = rng() * w, y = rng() * h, r = 12 + rng() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(150,116,66,0.22)'); g.addColorStop(1, 'rgba(150,116,66,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { aniso: 8 });
}

function tideTexture() {
  return canvasTexture(256, 320, (ctx, w, h) => {
    const rng = mulberry32(89);
    ctx.fillStyle = '#eef0e2'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4d7e86'; ctx.fillRect(0, 0, w, 46);
    ctext(ctx, '潮見港 潮汐表', w / 2, 24, `800 26px ${FONT_SERIF}`, '#f6f2e0');
    ctx.fillStyle = '#3e5b60';
    ctext(ctx, '2025年 4月 17日 (木)', w / 2, 68, `700 19px ${FONT_JP}`, '#3e5b60');
    // table
    ctx.strokeStyle = 'rgba(70,100,102,0.6)'; ctx.lineWidth = 2;
    ctx.strokeRect(18, 88, w - 36, 168);
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(18, 88 + i * 28); ctx.lineTo(w - 18, 88 + i * 28); ctx.stroke(); }
    const rows = [['満潮', '05:12', '2.1m'], ['干潮', '11:38', '0.4m'], ['満潮', '17:46', '2.3m'], ['干潮', '23:55', '0.5m'], ['日出', '05:31', '—'], ['日没', '18:42', '—']];
    rows.forEach((r, i) => {
      const y = 88 + i * 28 + 15;
      ctext(ctx, r[0], 54, y, `700 17px ${FONT_JP}`, i < 4 ? '#2f5d68' : '#7a6a50');
      ctext(ctx, r[1], 140, y, '700 19px "Consolas", monospace', '#344c50');
      ctext(ctx, r[2], 212, y, '700 17px "Consolas", monospace', '#344c50');
    });
    ctext(ctx, '※ 干潮 11:38 前後に作業', 20, 284, `700 17px "KaiTi", ${FONT_JP}`, 'rgba(190,74,58,0.9)', 'left');
    ctext(ctx, '潮見町 水産課', w - 20, 308, `600 13px ${FONT_JP}`, '#6b7c7c', 'right');
    for (let i = 0; i < 4; i++) {
      const x = rng() * w, y = rng() * h, r = 10 + rng() * 24;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(140,110,66,0.2)'); g.addColorStop(1, 'rgba(140,110,66,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { aniso: 8 });
}

function photoTexture() {
  return canvasTexture(256, 320, (ctx, w, h) => {
    // polaroid
    ctx.fillStyle = '#f7f3e6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7fc5cf'; ctx.fillRect(18, 18, w - 36, 206);
    const g = ctx.createLinearGradient(0, 18, 0, 224);
    g.addColorStop(0, '#a7dfe2'); g.addColorStop(0.55, '#55aebe'); g.addColorStop(1, '#2e6f82');
    ctx.fillStyle = g; ctx.fillRect(18, 18, w - 36, 206);
    // sea sparkles
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    for (let i = 0; i < 22; i++) ctx.fillRect(24 + (i * 53) % (w - 54), 120 + (i * 37) % 86, 10 + (i % 3) * 5, 3);
    ctx.fillStyle = '#efe1c0'; ctx.fillRect(18, 190, w - 36, 34); // deck
    // big sea bream
    ctx.save(); ctx.translate(w / 2 - 4, 148); ctx.rotate(-0.12);
    ctx.fillStyle = '#d96058'; ctx.beginPath(); ctx.ellipse(0, 0, 66, 40, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e98774'; ctx.beginPath(); ctx.ellipse(-6, -6, 48, 24, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b52f39'; ctx.beginPath(); ctx.ellipse(56, -18, 8, 17, 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c44e48'; ctx.beginPath(); ctx.moveTo(52, 2); ctx.lineTo(98, -28); ctx.lineTo(92, 6); ctx.lineTo(104, 34); ctx.lineTo(50, 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6ead6'; ctx.beginPath(); ctx.moveTo(-22, -18); ctx.lineTo(18, -22); ctx.lineTo(-32, 20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#23343a'; ctx.beginPath(); ctx.arc(-42, -8, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-44, -10, 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#9c3036'; ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 18 - 6, -30); ctx.lineTo(i * 18 - 14, 30); ctx.stroke(); }
    ctx.restore();
    // caption on white border
    ctext(ctx, '大物! 真鯛 5.2kg', w / 2, 252, `800 27px "KaiTi", ${FONT_JP}`, '#3a5055');
    ctext(ctx, '潮見沖  ·  4月17日', w / 2, 286, `600 20px ${FONT_JP}`, '#6b7f80');
    // tape
    ctx.fillStyle = 'rgba(226,210,160,0.75)'; ctx.save(); ctx.translate(40, 14); ctx.rotate(-0.5); ctx.fillRect(-22, -10, 44, 20); ctx.restore();
    ctx.save(); ctx.translate(w - 40, 14); ctx.rotate(0.5); ctx.fillRect(-22, -10, 44, 20); ctx.restore();
  }, { aniso: 4 });
}

function rustTexture(seed = 5) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(seed);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      const x = 30 + rng() * (w - 60), y = 20 + rng() * (h - 80), r = 8 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(152,80,40,0.7)'); g.addColorStop(0.5, 'rgba(164,96,48,0.4)'); g.addColorStop(1, 'rgba(160,92,46,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.4, 0.2, 0, TAU); ctx.fill();
      const g2 = ctx.createLinearGradient(0, y, 0, y + 70);
      g2.addColorStop(0, 'rgba(148,82,42,0.5)'); g2.addColorStop(1, 'rgba(148,82,42,0)');
      ctx.fillStyle = g2; ctx.fillRect(x - 2.5, y, 5, 70);
    }
  }, { aniso: 4 });
}

function nameTexture(name, sub = '', color = '#2f555d', bg = null) {
  return canvasTexture(512, 128, (ctx, w, h) => {
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); } else ctx.clearRect(0, 0, w, h);
    ctext(ctx, name, w / 2, h / 2 - 10, `900 64px ${FONT_SERIF}`, color);
    if (sub) ctext(ctx, sub, w / 2, h - 22, `700 22px Georgia, "Yu Gothic", serif`, color);
  }, { aniso: 4 });
}

function stripeCanvasTexture(c1 = '#f1ead3', c2 = '#4e8388', seed = 3) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 48) { ctx.fillStyle = c2; ctx.fillRect(x, 0, 24, h); }
    // fold lines & dirt
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 4, h);
    const rng = mulberry32(seed);
    grunge(ctx, w, h, rng, 40, ['rgba(84,92,74,0.12)', 'rgba(255,252,235,0.1)'], 20);
  }, { repeat: [2, 1], aniso: 4 });
}

function gaugeTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const c = w / 2;
    ctx.fillStyle = '#f2eedc'; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3a555a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c, c, c - 4, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#c45844'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + 15, c - 14); ctx.stroke();
    ctx.fillStyle = '#33505a'; ctx.beginPath(); ctx.arc(c, c, 4, 0, TAU); ctx.fill();
  });
}

/* ================================================================== geometry helpers */
function hullHalfWidth(t, L, W) {
  if (t < 0.55) return (W / 2) * lerp(0.8, 1.0, smooth01(t / 0.55));
  const u = (t - 0.55) / 0.45;
  return Math.max(0.012, (W / 2) * Math.pow(Math.cos(u * Math.PI * 0.5), 0.62));
}

function buildHullGeo(L, W, D, deckY, bulwark = 0.26) {
  const N = 22, M = 5;
  const K = 2 * M + 1;
  const topY = deckY + bulwark;
  const Htot = D + bulwark;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = -L / 2 + t * L;
    const w = hullHalfWidth(t, L, W);
    for (let k = 0; k < K; k++) {
      const port = k <= M;
      const s = port ? 1 - k / M : (k - M) / M;
      const ang = s * Math.PI * 0.5;
      const z = (port ? -1 : 1) * w * Math.pow(Math.sin(ang), 0.75);
      const y = topY - Htot * Math.pow(Math.cos(ang), 0.86);
      pos.push(x, y, z);
      uv.push(t, k / (K - 1));
    }
  }
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k, b = a + K, c = a + 1, d = b + 1;
      // outward-facing winding (left side etc.); DoubleSide material used anyway
      idx.push(a, c, b, c, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildDeckGeo(L, W, deckY) {
  const N = 20;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = 0.006 + (i / N) * 0.988;
    const x = -L / 2 + t * L;
    const w = hullHalfWidth(t, L, W) * 0.95;
    pos.push(x, deckY, -w, x, deckY, w);
    uv.push(t, 0, t, 1);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ================================================================== cabin builder */
function buildCabin(S, cfg) {
  const { cl, cd, ch, seed = 1, variant = 0 } = cfg;
  const cabin = new THREE.Group();
  const whiteMat = toon('#ffffff', { map: cabinTexture(seed), unique: true });
  const roofMat = toon('#f1efe4');
  const trimMat = toon('#3a636b');
  const aluMat = toon('#cfd9d5');
  const darkMat = toon('#2d4b53');
  const frameMat = toon('#f2efe3');
  const sill = 0.44;
  const zHalf = cd / 2;
  const xF = cl / 2, xB = -cl / 2;
  const doorC = -0.04, doorW = 0.64, doorH = ch - 0.1;
  const dz0 = doorC - doorW / 2, dz1 = doorC + doorW / 2;
  const xFc = (0.045 + xF - 0.075) / 2 - 0.01;
  const glassMat = S.boatGlassMat;

  // lower wall panels
  addBox(cabin, 0.065, sill, cd, whiteMat, xF - 0.0325, sill / 2, 0, { edges: 30, inkOpacity: 0.65 });
  addBox(cabin, cl, sill, 0.065, whiteMat, 0, sill / 2, zHalf - 0.0325, { edges: 30, inkOpacity: 0.65 });
  addBox(cabin, cl, sill, 0.065, whiteMat, 0, sill / 2, -zHalf + 0.0325, { edges: 30, inkOpacity: 0.65 });
  // back wall strips & lintel
  const leftW = zHalf + dz0;
  const rightW = zHalf - dz1;
  addBox(cabin, 0.065, ch, leftW, whiteMat, xB + 0.0325, ch / 2, (-zHalf + dz0) / 2, { edges: 30, inkOpacity: 0.65 });
  addBox(cabin, 0.065, ch, rightW, whiteMat, xB + 0.0325, ch / 2, (dz1 + zHalf) / 2, { edges: 30, inkOpacity: 0.65 });
  addBox(cabin, 0.065, ch - doorH, doorW, whiteMat, xB + 0.0325, (ch + doorH) / 2, doorC, { edges: 30, inkOpacity: 0.65 });
  // lower wooden strip along bottom edge for contrast
  addBox(cabin, 0.075, 0.08, cd + 0.01, trimMat, xF - 0.0325, 0.05, 0, { cast: false });
  addBox(cabin, cl + 0.01, 0.08, 0.075, trimMat, 0, 0.05, zHalf - 0.0325, { cast: false });
  addBox(cabin, cl + 0.01, 0.08, 0.075, trimMat, 0, 0.05, -zHalf + 0.0325, { cast: false });

  // corner posts & headers
  for (const [px, pz] of [[xF - 0.035, zHalf - 0.035], [xF - 0.035, -zHalf + 0.035], [xB + 0.035, -zHalf + 0.035], [xB + 0.035, zHalf - 0.035]]) {
    addBox(cabin, 0.075, ch, 0.075, frameMat, px, ch / 2, pz, { edges: 30, inkOpacity: 0.65 });
  }
  addBox(cabin, 0.07, 0.085, cd + 0.02, frameMat, xF - 0.035, ch - 0.042, 0, { edges: 30 });
  addBox(cabin, cl + 0.02, 0.085, 0.07, frameMat, 0, ch - 0.042, zHalf - 0.035, { edges: 30 });
  addBox(cabin, cl + 0.02, 0.085, 0.07, frameMat, 0, ch - 0.042, -zHalf + 0.035, { edges: 30 });
  // window sills (trim)
  addBox(cabin, 0.075, 0.055, cd - 0.05, trimMat, xF - 0.02, sill + 0.028, 0, { edges: 30, inkOpacity: 0.6 });
  addBox(cabin, cl - 0.05, 0.055, 0.075, trimMat, 0, sill + 0.028, zHalf - 0.02, { edges: 30, inkOpacity: 0.6 });
  addBox(cabin, cl - 0.05, 0.055, 0.075, trimMat, 0, sill + 0.028, -zHalf + 0.02, { edges: 30, inkOpacity: 0.6 });

  // center mullions
  const gy0 = sill + 0.055, gy1 = ch - 0.085, gh = gy1 - gy0, gyc = (gy0 + gy1) / 2;
  addBox(cabin, 0.07, gh, 0.065, frameMat, xF - 0.032, gyc, 0, { edges: 30, inkOpacity: 0.55 });
  addBox(cabin, 0.055, gh, 0.07, frameMat, 0.02, gyc, zHalf - 0.032, { edges: 30, inkOpacity: 0.55 });
  addBox(cabin, 0.055, gh, 0.07, frameMat, 0.02, gyc, -zHalf + 0.032, { edges: 30, inkOpacity: 0.55 });

  // glass panes
  // front windshield (2 panes split by center post)
  for (const s of [-1, 1]) {
    const pw = (cd - 0.17) / 2;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(pw, gh - 0.02), glassMat);
    g.position.set(xF - 0.015, gyc, s * (0.035 + pw / 2));
    g.rotation.y = Math.PI / 2;
    g.renderOrder = 11; cabin.add(g);
  }
  // port side (-z): two full panes
  for (const sx of [-1, 1]) {
    const pw = (cl - 0.14) / 2 - 0.03;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(pw, gh - 0.02), glassMat);
    g.position.set(sx * (0.045 + pw / 2) + 0.02, gyc, -zHalf + 0.004);
    g.rotation.y = Math.PI;
    g.renderOrder = 11; cabin.add(g);
  }
  // starboard (+z): front pane glazed, rear window open (sliding window pushed open, top vent glazed)
  {
    const pwF = (cl - 0.14) / 2 - 0.03;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(xF - 0.075 - 0.055, gh - 0.02), glassMat);
    g.position.set(xFc, gyc, zHalf - 0.004);
    g.renderOrder = 11; cabin.add(g);
    // upper vent pane above the open section
    const openW = -0.045 - (xB + 0.09);
    const xOpenC = (xB + 0.09 - 0.045) / 2;
    const ventH = gh * 0.34;
    const vg = new THREE.Mesh(new THREE.PlaneGeometry(openW, ventH), glassMat);
    vg.position.set(xOpenC, gy1 - ventH / 2 - 0.005, zHalf - 0.004);
    vg.renderOrder = 11; cabin.add(vg);
    // open window frame: mid rail + side rails
    addBox(cabin, openW + 0.02, 0.04, 0.05, aluMat, xOpenC, gy1 - ventH - 0.01, zHalf - 0.02, { cast: false, edges: 30 });
    addBox(cabin, 0.04, gh, 0.05, aluMat, xB + 0.075, gyc, zHalf - 0.02, { cast: false });
    addBox(cabin, 0.04, gy1 - gy0, 0.05, aluMat, -0.03, gyc, zHalf - 0.02, { cast: false });
    // slid-open pane stacked against the front pane (thin, offset inward)
    const slide = new THREE.Mesh(new THREE.PlaneGeometry(openW * 0.92, (gy1 - gy0) * 0.62 - 0.04), glassMat);
    slide.position.set(-0.1, gy0 + (gy1 - gy0) * 0.312, zHalf - 0.03);
    slide.renderOrder = 11; cabin.add(slide);
  }
  // glass highlight streaks on the camera-facing side
  {
    const streakTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-0.5);
      for (const [x, ww, a] of [[-22, 16, 0.5], [8, 7, 0.36], [28, 12, 0.28]]) {
        const g = ctx.createLinearGradient(x - ww, 0, x + ww, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(x - ww, -85, ww * 2, 170);
      }
      ctx.restore();
    });
    const sm = basic('#ffffff', { map: streakTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const sf = planeP(cabin, xF - 0.075 - 0.055, gh - 0.08, sm, xFc, gyc, zHalf + 0.006, 0, 0, 0.06, 12);
    const sp = planeP(cabin, (cl - 0.14) / 2 - 0.06, gh - 0.08, sm, -(cl / 2 - 0.1), gyc, -zHalf - 0.006, 0, Math.PI, 0.06, 12);
  }

  // back door frame & open door leaf
  addBox(cabin, 0.085, 0.075, doorW + 0.08, trimMat, xB - 0.005, doorH, doorC, { edges: 30 });
  addBox(cabin, 0.085, doorH, 0.06, trimMat, xB - 0.005, doorH / 2, dz0 - 0.015, { edges: 30 });
  addBox(cabin, 0.085, doorH, 0.06, trimMat, xB - 0.005, doorH / 2, dz1 + 0.015, { edges: 30 });
  {
    const door = addGroup(cabin, 'cabinDoor');
    door.position.set(xB - 0.03, 0.02, dz1 + 0.02);
    door.rotation.y = 1.72; // swung open outward (towards the stern)
    const dw = doorW + 0.02, dh = doorH - 0.04;
    addBox(door, 0.05, dh, 0.07, frameMat, 0, dh / 2, -0.035, { edges: 30, inkOpacity: 0.6 });
    addBox(door, 0.05, dh, 0.07, frameMat, 0, dh / 2, -dw + 0.035, { edges: 30, inkOpacity: 0.6 });
    addBox(door, 0.05, 0.09, dw, frameMat, 0, dh - 0.045, -dw / 2, { edges: 30 });
    addBox(door, 0.05, 0.09, dw, frameMat, 0, 0.045, -dw / 2, { edges: 30 });
    const dgw = dw - 0.12, dgh = dh - 0.28;
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(dgw, dgh), glassMat);
    gm.rotation.y = Math.PI / 2; gm.position.set(0, dh - 0.09 - dgh / 2, -dw / 2); gm.renderOrder = 11; door.add(gm);
    // lower panel
    addBox(door, 0.04, 0.16, dgw, frameMat, 0, 0.17, -dw / 2, { cast: false });
    addCyl(door, 0.018, 0.018, 0.2, 7, aluMat, 0.05, dh * 0.55, -dw + 0.14, {});
    // catch photo & lucky charm taped to the open door leaf, facing out toward the quay
    {
      const phD = addGroup(door, 'doorPhoto');
      phD.position.set(-0.046, 0.67, -dw * 0.72);
      phD.rotation.y = -Math.PI / 2;
      phD.rotation.z = -0.05;
      phD.add(new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.175), basic('#ffffff', { map: photoTexture() })));
      const tapeD = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.036), basic('#e8d9a8', { transparent: true, opacity: 0.75 }));
      tapeD.position.set(0, 0.09, 0.002); tapeD.rotation.z = 0.08; phD.add(tapeD);
    }
    {
      const omD = addGroup(door, 'doorOmamori');
      omD.position.set(-0.062, 0.87, -dw * 0.3);
      omD.rotation.y = -Math.PI / 2;
      omD.rotation.z = 0.06;
      addCyl(omD, 0.006, 0.006, 0.18, 5, toon('#c25a48'), 0, 0.12, 0, { cast: false });
      addBox(omD, 0.06, 0.085, 0.016, toon('#c94f45'), 0, 0.02, 0, { edges: 30, inkOpacity: 0.55 });
      addBox(omD, 0.034, 0.034, 0.02, toon('#e9c66c'), 0, 0.03, 0, { cast: false });
      addCyl(omD, 0.006, 0.004, 0.06, 5, toon('#e9c66c'), 0, -0.045, 0, { cast: false });
    }
  }

  // roof
  addBox(cabin, cl + 0.24, 0.075, cd + 0.24, roofMat, 0, ch + 0.0375, 0, { edges: 30, inkOpacity: 0.68 });
  // roof drip rail / trim
  addBox(cabin, cl + 0.26, 0.035, 0.035, trimMat, 0, ch + 0.008, cd / 2 + 0.125, { cast: false });
  addBox(cabin, cl + 0.26, 0.035, 0.035, trimMat, 0, ch + 0.008, -cd / 2 - 0.125, { cast: false });
  // front visor
  addBox(cabin, 0.2, 0.03, cd + 0.12, roofMat, xF + 0.16, ch - 0.012, 0, { edges: 30, inkOpacity: 0.5, rotZ: 0.12 });
  // interior ceiling & floor
  planeP(cabin, cl - 0.14, cd - 0.14, toon('#e4e0d1'), 0, ch - 0.012, 0, Math.PI / 2, 0, 0, 0);
  planeP(cabin, cl - 0.12, cd - 0.12, toon('#b9ad92'), 0, 0.036, 0, -Math.PI / 2, 0, 0, 0);
  // ceiling caustic shimmer
  {
    const cm = makeCausticMaterial(S, { strength: 0.30, color: '#ffdfa6', scale: 4.8, speed: 0.36, mode: 1 });
    const cp = planeP(cabin, cl - 0.24, cd - 0.24, cm, 0, ch - 0.022, 0, Math.PI / 2, 0, 0, 3);
    cp.renderOrder = 3;
  }

  // ---------------- console / dashboard
  const conX = xF - 0.33, conW = 0.25, conD = cd - 0.2;
  const conBack = conX - conW / 2;
  addBox(cabin, conW, 0.42, conD, toon('#e7e2d1'), conX, 0.44, 0, { edges: 30, inkOpacity: 0.6 });
  addBox(cabin, conW + 0.06, 0.045, conD + 0.04, toon('#395c64'), conX - 0.01, 0.662, 0, { edges: 30, inkOpacity: 0.65 });
  // console drawers/locker fronts facing aft
  addBox(cabin, 0.03, 0.2, conD * 0.45, toon('#d9d4c2'), conBack - 0.012, 0.4, -conD * 0.22, { cast: false, edges: 30, inkOpacity: 0.4 });
  addBox(cabin, 0.03, 0.2, conD * 0.45, toon('#d9d4c2'), conBack - 0.012, 0.4, conD * 0.22, { cast: false, edges: 30, inkOpacity: 0.4 });
  addCyl(cabin, 0.014, 0.014, 0.12, 6, aluMat, conBack - 0.04, 0.47, -conD * 0.22, { rotX: Math.PI / 2, cast: false });
  addCyl(cabin, 0.014, 0.014, 0.12, 6, aluMat, conBack - 0.04, 0.47, conD * 0.22, { rotX: Math.PI / 2, cast: false });

  // radar + fishfinder screens (facing aft -X)
  const radarTex = radarTexture(), sonarTex = sonarTexture();
  const screenDefs = [
    [conBack - 0.055, 0.588, -0.225, 0.165, 0.13, radarTex, '#7ff2c8'],
    [conBack - 0.055, 0.575, -0.055, 0.125, 0.105, sonarTex, '#ffc46e'],
  ];
  const screenMats = [];
  for (const [sx, sy, sz, sw, sh, tex, glowC] of screenDefs) {
    addBox(cabin, 0.06, sh + 0.045, sw + 0.045, toon('#243f47'), sx + 0.012, sy, sz, { edges: 30, inkOpacity: 0.55, rotY: 0.0 });
    // mounting neck
    addCyl(cabin, 0.022, 0.022, 0.08, 7, toon('#243f47'), sx + 0.04, sy - sh / 2 - 0.04, sz, {});
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat);
    face.position.set(sx - 0.021, sy, sz);
    face.rotation.y = -Math.PI / 2;
    cabin.add(face);
    screenMats.push(mat);
    // faint additive halo in front of the screen
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(sw * 1.5, sh * 1.45), basic(glowC, { transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.set(sx - 0.03, sy, sz); halo.rotation.y = -Math.PI / 2; halo.renderOrder = 9; cabin.add(halo);
  }
  // gauges above console top (front dash)
  const gTex = gaugeTexture();
  for (const [gz, gy] of [[-0.02, 0.735], [0.075, 0.735], [0.34, 0.72]]) {
    const gm = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), basic('#ffffff', { map: gTex }));
    gm.position.set(conBack - 0.01, gy, gz + 0.0);
    gm.rotation.y = -Math.PI / 2;
    // mounted on small stalk
    addCyl(cabin, 0.012, 0.012, 0.07, 5, toon('#2c474e'), conBack - 0.005, gy - 0.05, gz, { cast: false });
    cabin.add(gm);
  }

  // steering wheel (right/starboard side of console, facing aft)
  {
    const wg = addGroup(cabin, 'helm');
    wg.position.set(conBack - 0.10, 0.78, 0.215);
    wg.rotation.y = -Math.PI / 2;
    wg.rotation.x = -0.25;
    const wheelMat = toon('#8f5f3d');
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.017, 8, 26), wheelMat);
    rim.castShadow = true; addOutline(rim, 0.012); wg.add(rim);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      addBox(wg, 0.018, 0.105, 0.018, wheelMat, Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0, { rotZ: -a, cast: false });
    }
    addCyl(wg, 0.032, 0.032, 0.045, 12, toon('#d4ad62'), 0, 0, 0.005, { rotX: Math.PI / 2, outline: 0.01 });
    addSphere(wg, 0.034, toon('#d4ad62'), 0, 0, 0.025, { sy: 0.5, cast: false });
    // column
    const col = addCyl(cabin, 0.026, 0.032, 0.2, 8, toon('#314c54'), conBack - 0.03, 0.74, 0.215, { rotZ: Math.PI / 2 - 0.1 });
  }
  // throttle lever & switch panel
  addBox(cabin, 0.11, 0.06, 0.2, toon('#2e4b53'), conBack - 0.075, 0.7, 0.08, { edges: 30 });
  addCyl(cabin, 0.012, 0.012, 0.14, 6, toon('#d3dcd8'), conBack - 0.1, 0.77, 0.05, { rotZ: 0.35, cast: false });
  addSphere(cabin, 0.028, toon('#d25546'), conBack - 0.125, 0.83, 0.05, { cast: false });
  for (let i = 0; i < 4; i++) {
    addBox(cabin, 0.025, 0.03, 0.028, basic(['#e5b554', '#c85745', '#6ab3a9', '#e7e2d0'][i]), conBack - 0.068, 0.7, -0.015 - i * 0.028, { cast: false });
  }

  // props on console top: thermos, enamel cup, small tray
  {
    const ty = 0.685;
    // thermos
    const th = addGroup(cabin, 'thermos');
    th.position.set(conX - 0.025, ty, 0.045);
    addCyl(th, 0.05, 0.052, 0.2, 14, toon('#2f7696'), 0, 0.1, 0, { outline: 0.013 });
    addCyl(th, 0.053, 0.053, 0.026, 14, toon('#f0e8cf'), 0, 0.188, 0, { outline: 0.009 });
    addCyl(th, 0.045, 0.048, 0.058, 14, toon('#ded9c8'), 0, 0.24, 0, { outline: 0.011 });
    addCyl(th, 0.035, 0.041, 0.03, 14, toon('#22414b'), 0, 0.283, 0, { outline: 0.009 });
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.013, 6, 12, Math.PI * 0.9), toon('#22414b'));
    hd.position.set(-0.058, 0.19, 0); hd.rotation.z = Math.PI * 0.55; th.add(hd);
    // enamel cup
    const cupG = addGroup(cabin, 'cup');
    cupG.position.set(conX - 0.09, ty, -0.045);
    addCyl(cupG, 0.05, 0.04, 0.09, 14, toon('#f4f2e8'), 0, 0.045, 0, { outline: 0.012 });
    addCyl(cupG, 0.052, 0.052, 0.014, 14, toon('#2c5d7d'), 0, 0.087, 0, { cast: false });
    const ch = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 5, 10, Math.PI * 1.2), toon('#2c5d7d'));
    ch.position.set(0.052, 0.05, 0); ch.rotation.z = -0.3; cupG.add(ch);
    addCyl(cupG, 0.038, 0.038, 0.005, 12, toon('#6b4a30'), 0, 0.074, 0, { cast: false });
    // small tray with folded cloth / fish knife
    addBox(cabin, 0.16, 0.018, 0.25, toon('#ad8b5f'), conX + 0.02, ty - 0.008, 0.255, { edges: 30, inkOpacity: 0.4 });
    addBox(cabin, 0.1, 0.035, 0.12, toon('#7fa7a2'), conX + 0.02, ty + 0.02, 0.27, { rotY: 0.2, cast: false });
  }

  // chart clipboard + tide card mounted on the port interior wall (facing +Z, visible through starboard window)
  {
    const bg = addGroup(cabin, 'chartBoard');
    bg.position.set(0.24, 0.86, -zHalf + 0.09);
    bg.scale.setScalar(1.28);
    bg.rotation.x = -0.06;
    const wood = toon('#8d6a46');
    addBox(bg, 0.44, 0.34, 0.028, wood, 0, 0, -0.014, { edges: 30, inkOpacity: 0.6 });
    const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), toon('#b7b2a3', { map: chartTexture(), unique: true }));
    chart.position.set(-0.005, 0.0, 0.006); bg.add(chart);
    // clip
    addBox(bg, 0.09, 0.035, 0.03, toon('#c9d3ce'), -0.14, 0.16, 0.02, { cast: false, edges: 30 });
    addCyl(bg, 0.014, 0.014, 0.05, 8, toon('#d9b25c'), -0.14, 0.185, 0.02, { rotZ: Math.PI / 2, cast: false });
    // tide card overlapping lower right
    const tg = addGroup(bg);
    tg.position.set(0.135, -0.045, 0.022); tg.rotation.z = -0.07;
    addBox(tg, 0.18, 0.225, 0.012, toon('#e9e6d2'), 0, 0, 0, { cast: false, edges: 30, inkOpacity: 0.4 });
    const tide = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.215), basic('#ffffff', { map: tideTexture() }));
    tide.position.z = 0.008; tg.add(tide);
    // pencil on a string
    addCyl(bg, 0.008, 0.008, 0.18, 5, toon('#e3b84c'), -0.06, -0.17, 0.03, { rotZ: 1.35, cast: false });
  }

  // yellow raincoat hanging on the port interior wall near the door (facing +Z)
  {
    const rc = addGroup(cabin, 'raincoat');
    rc.position.set(-0.15, 0.87, -zHalf + 0.075);
    rc.rotation.z = 0.04;
    const coatShape = new THREE.Shape();
    coatShape.moveTo(-0.045, 0.08); // neck left
    coatShape.quadraticCurveTo(-0.14, 0.03, -0.2, -0.1); // left shoulder/sleeve
    coatShape.lineTo(-0.245, -0.32);
    coatShape.lineTo(-0.185, -0.36);
    coatShape.lineTo(-0.155, -0.2);
    coatShape.lineTo(-0.17, -0.6);
    coatShape.lineTo(0.17, -0.6);
    coatShape.lineTo(0.155, -0.2);
    coatShape.lineTo(0.185, -0.36);
    coatShape.lineTo(0.245, -0.32);
    coatShape.lineTo(0.2, -0.1);
    coatShape.quadraticCurveTo(0.14, 0.03, 0.045, 0.08);
    coatShape.closePath();
    const coatMatY = toon('#f0c83f', { side: THREE.DoubleSide });
    const coat = new THREE.Mesh(new THREE.ShapeGeometry(coatShape, 8), coatMatY);
    coat.castShadow = true; cabin.add;
    rc.add(coat);
    // subtle dark crease & hem
    addBox(rc, 0.012, 0.56, 0.008, toon('#d2a92e'), 0.005, -0.28, 0.006, { cast: false, rotZ: 0.015 });
    for (let i = 0; i < 3; i++) addCyl(rc, 0.014, 0.014, 0.012, 8, toon('#7a6328'), -0.02, -0.06 - i * 0.16, 0.012, { rotX: Math.PI / 2, cast: false });
    // hood
    const hood = addSphere(rc, 0.085, toon('#e9be37'), 0.0, 0.07, 0.01, { sx: 1.0, sy: 0.8, sz: 0.7, ws: 12, hs: 8 });
    // collar & hanger
    addBox(rc, 0.16, 0.05, 0.02, toon('#dcb230'), 0, 0.1, 0.008, { cast: false, rotZ: 0.02 });
    const hk = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 5, 10, Math.PI), toon('#c7d1cd'));
    hk.position.set(0, 0.16, 0.01); rc.add(hk);
    addCyl(rc, 0.016, 0.016, 0.07, 7, toon('#7d5f3f'), 0, 0.21, -0.005, { rotX: Math.PI / 2, cast: false });
    // a hanging orange life vest beside the coat
    const lv = addGroup(cabin);
    lv.position.set(xB + 0.14, 0.78, -zHalf + 0.082);
    addBox(lv, 0.065, 0.28, 0.045, toon('#e9793e'), 0, 0, 0, { edges: 30, inkOpacity: 0.5, rotZ: 0.06 });
    addBox(lv, 0.068, 0.06, 0.048, toon('#f4ebd5'), 0, 0.05, 0.006, { cast: false, rotZ: 0.06 });
    addBox(lv, 0.068, 0.06, 0.048, toon('#f4ebd5'), 0, -0.07, 0.006, { cast: false, rotZ: 0.06 });
  }

  // omamori charm & catch photo on the starboard side
  {
    // photo taped inside the front starboard glazing, facing +Z
    const ph = addGroup(cabin, 'photo');
    ph.position.set(xF - 0.29, 0.82, zHalf - 0.03);
    ph.rotation.z = 0.06;
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.16), basic('#ffffff', { map: photoTexture() }));
    ph.add(photo);
    // omamori hanging near the middle post, facing +Z
    const om = addGroup(cabin, 'omamori');
    om.position.set(0.115, 0.86, zHalf - 0.055);
    om.rotation.z = -0.06;
    addCyl(om, 0.006, 0.006, 0.2, 5, toon('#c25a48'), 0, 0.13, 0, { cast: false });
    addBox(om, 0.055, 0.075, 0.016, toon('#c94f45'), 0, 0.02, 0, { edges: 30, inkOpacity: 0.5 });
    addBox(om, 0.03, 0.03, 0.019, toon('#e9c66c'), 0, 0.03, 0, { cast: false });
    addCyl(om, 0.006, 0.004, 0.055, 5, toon('#e9c66c'), 0, -0.04, 0, { cast: false });
    addCyl(om, 0.006, 0.006, 0.05, 5, toon('#c94f45'), 0, 0.21, 0, { cast: false });
    // second small charm on the front windshield top
    addCyl(cabin, 0.005, 0.005, 0.12, 5, toon('#e7c56a'), xF - 0.1, ch - 0.16, 0, { cast: false });
    addBox(cabin, 0.045, 0.06, 0.012, toon('#e6c363'), xF - 0.1, ch - 0.24, 0.0, { cast: false, rotY: 0.4 });
    // a duplicate catch photo & omamori taped beside the stern doorway (facing the open door)
    const phJ = addGroup(cabin, 'photoDoor');
    phJ.position.set(xB + 0.075, 0.88, (dz1 + zHalf) / 2 + 0.01);
    phJ.rotation.y = -Math.PI / 2;
    phJ.rotation.z = -0.05;
    phJ.add(new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.165), basic('#ffffff', { map: photoTexture() })));
    const omJ = addGroup(cabin, 'omamoriDoor');
    omJ.position.set(xB + 0.09, 0.79, dz1 + 0.075);
    omJ.rotation.y = -Math.PI / 2;
    omJ.rotation.z = 0.07;
    addCyl(omJ, 0.006, 0.006, 0.2, 5, toon('#c25a48'), 0, 0.13, 0, { cast: false });
    addBox(omJ, 0.058, 0.08, 0.016, toon('#c94f45'), 0, 0.02, 0, { edges: 30, inkOpacity: 0.55 });
    addBox(omJ, 0.032, 0.032, 0.019, toon('#e9c66c'), 0, 0.03, 0, { cast: false });
    addCyl(omJ, 0.006, 0.004, 0.06, 5, toon('#e9c66c'), 0, -0.045, 0, { cast: false });
  }

  // small interior extras: fire extinguisher on the corner post near the door (port side)
  {
    const ext = addGroup(cabin, 'extinguisher');
    ext.position.set(xB + 0.14, 0.42, zHalf - 0.11);
    addCyl(ext, 0.045, 0.05, 0.2, 12, toon('#c94c3f'), 0, 0, 0, { outline: 0.01 });
    addCyl(ext, 0.022, 0.03, 0.055, 8, toon('#2c454c'), 0, 0.125, 0, {});
    addCyl(ext, 0.011, 0.011, 0.085, 6, toon('#2c454c'), 0.03, 0.16, 0, { rotZ: -0.9, cast: false });
    addBox(ext, 0.035, 0.05, 0.012, toon('#f0ead7'), 0, 0.0, 0.05, { cast: false });
  }
  // interior warm light
  {
    const pl = new THREE.PointLight(0xffdba8, 0.85, 2.4, 2.0);
    pl.position.set(0.0, ch - 0.28, 0.0);
    cabin.add(pl);
  }
  // thin golden sun shafts falling through the wheelhouse glazing
  {
    const b1 = makeLightShaft(S, new THREE.Vector3(xF - 0.08, ch - 0.1, 0.24), new THREE.Vector3(conX - 0.34, 0.3, 0.1), 0.16, 0.42, { strength: 0.42, seed: seed * 1.3 + 0.2, color: '#ffe0a0', sparkle: true });
    const b2 = makeLightShaft(S, new THREE.Vector3(xF - 0.08, ch - 0.1, -0.24), new THREE.Vector3(conX - 0.2, 0.34, -0.16), 0.15, 0.36, { strength: 0.36, seed: seed * 2.1 + 1.7, color: '#ffe2a6', sparkle: true });
    cabin.add(b1, b2);
  }

  return { group: cabin, radarTex, sonarTex, conBack, xF, xB, zHalf, gyc };
}

function planeP(parent, w, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, renderOrder = undefined) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  if (renderOrder !== undefined) m.renderOrder = renderOrder;
  parent.add(m);
  return m;
}

/* ================================================================== deck fittings */
function addLifeRing(S, parent, x, y, z, rotY = 0, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = rotY; g.scale.setScalar(scale);
  parent.add(g);
  const orange = toon('#e9753e');
  const white = toon('#f4f1e5');
  const R = 0.16, tube = 0.048;
  for (let i = 0; i < 8; i++) {
    const geo = new THREE.TorusGeometry(R, tube, 8, 8, Math.PI / 4 - 0.01);
    const m = new THREE.Mesh(geo, i % 2 ? white : orange);
    m.rotation.z = (i * Math.PI) / 4;
    m.castShadow = true;
    addOutline(m, 0.014);
    g.add(m);
  }
  // grab ropes
  const ropeMat = toon('#efe6cc');
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(R + 0.035, 0.012, 5, 8, 0.5), ropeMat);
    r.rotation.z = a - 0.25; r.position.z = 0.01; g.add(r);
  }
  return g;
}

function addTyreFender(S, parent, x, y, z, ropeTopY, side = 1, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  const tyreMat = toon('#273236');
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.165 * scale, 0.075 * scale, 8, 16), tyreMat);
  t.castShadow = true;
  addOutline(t, 0.016);
  g.add(t);
  // inner rim shading ring
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.1 * scale, 0.022 * scale, 6, 14), toon('#3a474b'));
  g.add(rim);
  // rope up to the gunwale
  if (ropeTopY > y) {
    addCyl(g, 0.014, 0.014, ropeTopY - y, 5, toon('#c8a676'), 0, (ropeTopY - y) / 2, 0, { cast: false });
  }
  return g;
}

function addMastAndGear(S, parent, roofY, cfg) {
  const { variant = 0, seed = 1 } = cfg;
  const rng = mulberry32(seed * 31 + 7);
  const metal = toon('#d7dedb');
  const dark = toon('#2e4a52');
  const orange = toon('#e46f3d');
  const white = toon('#f2f0e4');
  const g = addGroup(parent, 'mastGear');
  // main mast
  const mastH = variant === 3 ? 1.45 : 1.15;
  const mx = cfg.mastX ?? -0.25, mz = cfg.mastZ ?? -0.06;
  addCyl(g, 0.028, 0.05, mastH, 8, metal, mx, roofY + mastH / 2, mz, { outline: 0.016 });
  // crossbar
  addCyl(g, 0.02, 0.02, 0.72, 6, metal, mx, roofY + mastH * 0.8, mz, { rotX: Math.PI / 2, outline: 0.012 });
  addCyl(g, 0.016, 0.016, 0.42, 6, metal, mx, roofY + mastH * 0.62, mz, { rotX: Math.PI / 2 });
  // diagonal braces
  addCyl(g, 0.012, 0.012, 0.56, 5, metal, mx - 0.02, roofY + mastH * 0.86, mz + 0.2, { rotX: -0.85, cast: false });
  addCyl(g, 0.012, 0.012, 0.56, 5, metal, mx - 0.02, roofY + mastH * 0.86, mz - 0.2, { rotX: 0.85, cast: false });
  // masthead light + small pulleys
  addSphere(g, 0.034, basic('#fff0bd'), mx, roofY + mastH + 0.035, mz, { cast: false });
  addCyl(g, 0.03, 0.035, 0.05, 8, dark, mx, roofY + mastH - 0.01, mz, {});
  // antennas (whip)
  addCyl(g, 0.006, 0.01, 1.15, 5, metal, mx - 0.28, roofY + 0.62, mz - 0.05, { rotZ: 0.2, cast: false });
  addCyl(g, 0.006, 0.01, 0.86, 5, metal, mx + 0.3, roofY + 0.5, mz - 0.1, { rotZ: -0.28, cast: false });
  // radar dome (larger on variants 1-3)
  if (variant >= 1) {
    const rx = mx + 0.28, rz = (cfg.radarZ ?? 0.08);
    addCyl(g, 0.035, 0.04, 0.16, 8, metal, rx, roofY + 0.08, rz, {});
    addCyl(g, 0.135, 0.135, 0.09, 18, white, rx, roofY + 0.2, rz, { outline: 0.016 });
    addSphere(g, 0.135, white, rx, roofY + 0.25, rz, { sy: 0.52, ws: 18, hs: 8, outline: 0.016 });
    addCyl(g, 0.137, 0.137, 0.02, 18, dark, rx, roofY + 0.158, rz, {});
  } else {
    const rx = mx + 0.26, rz = 0.05;
    addCyl(g, 0.03, 0.035, 0.12, 8, metal, rx, roofY + 0.06, rz, {});
    addCyl(g, 0.1, 0.1, 0.075, 16, white, rx, roofY + 0.16, rz, { outline: 0.014 });
    addSphere(g, 0.1, white, rx, roofY + 0.2, rz, { sy: 0.55, ws: 16, hs: 8, outline: 0.014 });
  }
  // open-array scanner for the tour boat (variant 3)
  if (variant === 3) {
    const sx = mx - 0.3, sz = 0.1;
    addCyl(g, 0.03, 0.035, 0.26, 7, metal, sx, roofY + 0.13, sz, {});
    addBox(g, 0.07, 0.065, 0.52, white, sx, roofY + 0.3, sz, { edges: 30, outline: 0.014, rotY: 0.2 });
  }
  // horn
  addCyl(g, 0.035, 0.06, 0.16, 10, toon('#c9d4d0'), mx - 0.22, roofY + 0.14, 0.18, { rotZ: Math.PI / 2, rotY: 0.2 });
  addCyl(g, 0.022, 0.022, 0.1, 6, metal, mx - 0.28, roofY + 0.1, 0.18, {});
  // exhaust stack at the back of the roof
  addCyl(g, 0.035, 0.042, 0.3, 9, toon('#8d9c99'), mx - 0.34, roofY + 0.15, -0.22, { outline: 0.012 });
  addCyl(g, 0.05, 0.042, 0.05, 9, toon('#596f73'), mx - 0.34, roofY + 0.31, -0.22, {});
  // roof floodlight
  addBox(g, 0.11, 0.03, 0.04, dark, mx + 0.05, roofY + 0.07, 0.27, { cast: false });
  addCyl(g, 0.05, 0.06, 0.08, 10, white, mx + 0.05, roofY + 0.12, 0.28, { rotX: Math.PI / 2, outline: 0.012 });
  addCyl(g, 0.045, 0.045, 0.01, 10, basic('#fff0b8'), mx + 0.05, roofY + 0.12, 0.323, { rotX: Math.PI / 2, cast: false });
  // nav lights on roof corners
  addSphere(g, 0.024, basic('#e9574a'), cfg.navX ?? (cfg.cl / 2 - 0.02), roofY + 0.04, -(cfg.cd / 2 + 0.02), { cast: false });
  addSphere(g, 0.024, basic('#55d49a'), cfg.navX ?? (cfg.cl / 2 - 0.02), roofY + 0.04, (cfg.cd / 2 + 0.02), { cast: false });
  // grab rails on the roof sides
  for (const sz of [-1, 1]) {
    const rail = tubeFromPoints([[mx - 0.55, roofY + 0.05, sz * (cfg.cd / 2 - 0.02)], [mx - 0.55, roofY + 0.13, sz * (cfg.cd / 2 - 0.03)], [mx + 0.45, roofY + 0.13, sz * (cfg.cd / 2 - 0.03)], [mx + 0.45, roofY + 0.05, sz * (cfg.cd / 2 - 0.02)]], 0.014, 22, 5);
    const rm = new THREE.Mesh(rail.geo, metal); rm.castShadow = true; g.add(rm);
  }
  // flag on pole at the mast top
  const fg = addGroup(g, 'flag');
  fg.position.set(mx, roofY + mastH * 0.9, mz);
  addCyl(fg, 0.008, 0.008, 0.55, 5, metal, 0, 0.1, 0, { cast: false });
  const fgeo = new THREE.PlaneGeometry(0.34, 0.22, 8, 1);
  fgeo.translate(0.17, 0, 0);
  const fmat = toon(variant % 2 ? '#e9793e' : '#5aa1a4', { side: THREE.DoubleSide });
  const flag = new THREE.Mesh(fgeo, fmat);
  flag.position.set(0.02, 0.34, 0);
  flag.rotation.y = -0.3;
  fg.add(flag);
  S.flags.push({ mesh: flag, baseGeo: fgeo.clone(), phase: seed * 1.7, amp: 0.07, freq: 5.0, type: 'flag', windScale: 1 });
  S.markReflect(g);
  return g;
}

function addAftSunshade(S, parent, cfg, L, W, deckY, gunwaleY) {
  const { variant = 0, seed = 1, cl = 1.3, cd = 0.9 } = cfg;
  const aftX0 = -L / 2 + 0.28, aftX1 = -cl / 2 - 0.18;
  const x0 = Math.min(aftX0, aftX1), x1 = Math.max(aftX0, aftX1);
  const hw = W / 2 - 0.25;
  const topY = deckY + (variant === 3 ? 1.42 : 1.3);
  const metal = toon('#d3dcd8');
  const g = addGroup(parent, 'aftFrame');
  // four posts
  for (const [px, pz] of [[x0, -hw], [x0, hw], [x1, -hw], [x1, hw]]) {
    addCyl(g, 0.017, 0.017, topY - deckY, 6, metal, px, (topY + deckY) / 2, pz, { outline: 0.01 });
    addSphere(g, 0.028, metal, px, topY, pz, { cast: false });
  }
  // top frame
  for (const pz of [-hw, hw]) addCyl(g, 0.016, 0.016, x1 - x0, 6, metal, (x0 + x1) / 2, topY, pz, { rotZ: Math.PI / 2 });
  for (const px of [x0, x1]) addCyl(g, 0.016, 0.016, hw * 2, 6, metal, px, topY, 0, { rotX: Math.PI / 2 });
  // mid cross bar
  addCyl(g, 0.013, 0.013, hw * 2, 6, metal, (x0 + x1) / 2, topY, 0, { rotX: Math.PI / 2 });
  if (variant === 2 || variant === 3) {
    // striped awning canopy (mostly rolled for the tour boat, half unrolled for the cruiser)
    const stripes = stripeCanvasTexture('#f2ecd8', variant === 2 ? '#4f858a' : '#d7694c', seed);
    const mat = toon('#ffffff', { map: stripes, side: THREE.DoubleSide, unique: true });
    const canopy = new THREE.Group();
    g.add(canopy);
    if (variant === 2) {
      // stretched canopy with gentle sag
      const cw = x1 - x0 + 0.1, cdp = hw * 2 + 0.12;
      const shape = new THREE.PlaneGeometry(cw, cdp, 8, 6);
      const p = shape.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i), lz = p.getZ(i);
        p.setY(i, -0.04 - 0.1 * Math.cos((lx / cw) * Math.PI) * Math.cos((lz / cdp) * Math.PI));
      }
      shape.computeVertexNormals();
      const m = new THREE.Mesh(shape, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, topY + 0.025, 0);
      m.castShadow = true;
      canopy.add(m);
      // scalloped front valance
      addBox(canopy, 0.015, 0.13, cdp, mat, x0 - 0.02, topY - 0.045, 0, { cast: false });
    } else {
      // rolled awning along the aft edge
      addCyl(g, 0.075, 0.075, hw * 2 + 0.1, 12, mat, x0 + 0.03, topY + 0.05, 0, { rotX: Math.PI / 2, outline: 0.016 });
      for (const pz of [-hw * 0.6, 0, hw * 0.6]) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.012, 5, 12), toon('#c9a676'));
        r.position.set(x0 + 0.03, topY + 0.05, pz); r.rotation.y = Math.PI / 2; g.add(r);
      }
      // small half-drawn canvas from the rolled edge
      const cw = 0.55;
      const shape = new THREE.PlaneGeometry(cw, hw * 1.2, 2, 2);
      const m = new THREE.Mesh(shape, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x0 + 0.03 + cw / 2, topY + 0.04, 0);
      m.castShadow = true;
      canopy.add(m);
    }
  }
  // hanging float string on the frame (small orange & white floats on a rope)
  if (variant === 1 || variant === 3) {
    const rope = addGroup(g, 'floatString');
    const sx = (x0 + x1) / 2, z = hw + 0.015;
    addCyl(rope, 0.008, 0.008, 0.62, 5, toon('#cba979'), sx, topY - 0.3, z, { cast: false });
    for (let i = 0; i < 4; i++) {
      addSphere(rope, 0.055, toon(i % 2 ? '#e7e2d0' : '#e8783f'), sx + (i - 1.5) * 0.095 * (i % 2 ? 1 : -1) * 0.9, topY - 0.14 - i * 0.14, z, { ws: 10, hs: 7, outline: 0.012 });
    }
    S.flags.push({ mesh: rope, baseGeo: null, phase: seed * 2.3, amp: 0.1, freq: 1.2, type: 'sway', windScale: 1, origin: rope.position.clone() });
  }
  return g;
}

/* static mooring lines + quay rings */
function addStaticMooring(S, scene, boat, cfg) {
  const { L, W, deckY, bulwark } = cfg;
  const ringMat = toon('#3c5357');
  const ropeMat = toon('#ffffff', { map: ropeTwistTexture('#c49762', '#956b42', '#e3b987') });
  const ropeDark = toon('#ffffff', { map: ropeTwistTexture('#8d6a47', '#6a4d34', '#a9835c') });
  const pts = [];
  for (const end of [-1, 1]) {
    const lx = end * L * 0.34;
    const w = hullHalfWidth(0.5 + (end * 0.34 * L) / L, L, W) * 0.8;
    const local = new THREE.Vector3(lx, deckY + bulwark + 0.07, w + 0.02);
    const world = local.clone();
    boat.root.updateMatrixWorld(true);
    boat.root.localToWorld(world);
    const qz = boat.root.position.z - end * L * 0.43;
    const ringPos = new THREE.Vector3(-3.94, 0.92, qz);
    // mooring ring on quay wall
    const rg = addGroup(scene);
    rg.position.copy(ringPos);
    const plate = addBox(rg, 0.05, 0.16, 0.16, ringMat, 0.02, 0, 0, { cast: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 6, 14), ringMat);
    ring.position.set(0.055, -0.06, 0); ring.rotation.y = Math.PI / 2; ring.castShadow = true; rg.add(ring);
    // sagging rope from quay ring to boat cleat
    const a = new THREE.Vector3(-3.88, 0.9, qz);
    const b = world.clone();
    const mid = a.clone().lerp(b, 0.5); mid.y -= 0.22;
    pts.push(a, a.clone().lerp(mid, 0.5), mid, mid.clone().lerp(b, 0.5), b);
    // cleat on the gunwale
    const cl = addGroup(boat.bob);
    cl.position.set(lx, deckY + bulwark + 0.03, w * 0.86);
    addCyl(cl, 0.022, 0.022, 0.14, 6, ringMat, 0, 0, 0, { rotX: Math.PI / 2, cast: false });
    addBox(cl, 0.035, 0.06, 0.035, ringMat, 0, -0.02, 0, { cast: false });
    S.markReflect(rg);
  }
  // split into two ropes
  for (let k = 0; k < 2; k++) {
    const seg = pts.slice(k * 5, k * 5 + 5);
    const { geo } = tubeFromPoints(seg, 0.028, 26, 5);
    const m = new THREE.Mesh(geo, k === 0 ? ropeMat : ropeDark);
    m.castShadow = true;
    scene.add(m);
    S.markReflect(m);
    // remember the line so it can tighten and slacken a little in the swell
    (S.staticRopes = S.staticRopes || []).push({
      geo, mesh: m,
      base: geo.attributes.position.array.slice(),
      uv: geo.attributes.uv,
      phase: (cfg.seed || 1) * 0.37 + k * 1.9 + (cfg.phase || 0),
    });
  }
}

/* ================================================================== boat assembly */
function buildOneBoat(S, cfg) {
  const scene = S.scene;
  const { L, W, D = 0.86, deckY = 0.42, bulwark = 0.26, cabin, seed = 1, variant = 0, name = '', sub = '', nameColor = '#2e555e', world, rotY = Math.PI / 2, bobAmp = 1 } = cfg;
  const root = addGroup(scene, 'boat-' + name);
  root.position.set(world[0], 0, world[1]);
  root.rotation.y = rotY;
  const bob = addGroup(root, 'bob');
  const gunwaleY = deckY + bulwark;
  const hw = W / 2;

  // hull
  const hullMat = toon('#ffffff', { map: hullTexture(seed, variant % 2 ? '#d65a48' : '#d16a45'), side: THREE.DoubleSide, unique: true });
  const hull = new THREE.Mesh(buildHullGeo(L, W, D, deckY, bulwark), hullMat);
  hull.castShadow = true; hull.receiveShadow = true;
  hull.layers.enable(1);
  bob.add(hull);
  // stern transom
  const transom = addBox(bob, 0.075, D * 0.72, W * 0.6, hullMat, -L / 2 + 0.055, deckY - D * 0.3, 0, { edges: 30, inkOpacity: 0.65 });
  transom.layers.enable(1);
  // deck
  const deck = new THREE.Mesh(buildDeckGeo(L, W, deckY + 0.006), toon('#ffffff', { map: deckTexture(seed + 3), unique: true }));
  deck.receiveShadow = true;
  bob.add(deck);
  // gunwale rim tube
  {
    const pts = [];
    const N = 12;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push(new THREE.Vector3(-L / 2 + t * L, gunwaleY, -hullHalfWidth(t, L, W)));
    }
    for (let i = N - 1; i >= 0; i--) {
      const t = i / N;
      pts.push(new THREE.Vector3(-L / 2 + t * L, gunwaleY, hullHalfWidth(t, L, W)));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const tg = new THREE.TubeGeometry(curve, 90, 0.045, 6, true);
    const rim = new THREE.Mesh(tg, toon('#35616b'));
    rim.castShadow = true; rim.layers.enable(1); bob.add(rim);
    addOutline(rim, 0.018);
    // rub rail at deck level (warm wood)
    const pts2 = pts.map((p) => new THREE.Vector3(p.x, deckY + 0.045, p.z * 1.015));
    const c2 = new THREE.CatmullRomCurve3(pts2, true, 'centripetal');
    const tg2 = new THREE.TubeGeometry(c2, 90, 0.032, 5, true);
    const rr = new THREE.Mesh(tg2, toon('#c9a06a')); rr.layers.enable(1); bob.add(rr);
  }

  // cabin
  const cab = buildCabin(S, { ...cabin, seed: seed * 3 + variant, variant, cl: cabin.cl, cd: cabin.cd, ch: cabin.ch });
  cab.group.position.set(cabin.cx, deckY + 0.012, 0);
  cab.group.traverse((o) => { if (o.isMesh) o.layers.enable(1); });
  bob.add(cab.group);
  const roofTop = deckY + 0.012 + cabin.ch + 0.075;

  // rust decals on hull + cabin sides
  {
    const rt = rustTexture(seed * 7 + 1);
    const rm = basic('#ffffff', { map: rt, transparent: true, opacity: 0.85, depthWrite: false });
    const addDecal = (w, h, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), rm);
      m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 1; bob.add(m);
    };
    addDecal(0.5, 0.34, -L * 0.36, deckY - 0.18, hullHalfWidth(0.14, L, W) + 0.015, 0.1);
    addDecal(0.42, 0.28, L * 0.33, deckY - 0.26, hullHalfWidth(0.83, L, W) + 0.012, -0.14);
    addDecal(0.36, 0.3, cabin.cx - cabin.cl * 0.25, deckY + 0.3 + 0.02, cabin.cd / 2 + 0.006, 0.02);
    addDecal(0.3, 0.26, cabin.cx + cabin.cl * 0.3, deckY + 0.24 + 0.02, -cabin.cd / 2 - 0.006, Math.PI - 0.02);
  }

  // name decals
  {
    const nTex = nameTexture(name, sub, nameColor);
    const nm = basic('#ffffff', { map: nTex, transparent: true, depthWrite: false });
    // cabin side facing +Z
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(cabin.cl * 0.62, 1.05), 0.17), nm);
    s1.position.set(cabin.cx, deckY + 0.012 + 0.3, cabin.cd / 2 + 0.014);
    s1.renderOrder = 2; bob.add(s1);
    // stern name plate
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(W * 0.56, 0.8), 0.15), nm);
    sm.position.set(-L / 2 - 0.0, deckY - 0.15, 0);
    sm.rotation.y = -Math.PI / 2;
    sm.renderOrder = 2; bob.add(sm);
  }

  // mast gear, sunshade, life rings, fenders, bow rail, deck gear
  addMastAndGear(S, bob, roofTop, { ...cfg, ...cabin, variant, seed });
  addAftSunshade(S, bob, { ...cabin, variant, seed }, L, W, deckY, gunwaleY);

  // life rings
  addLifeRing(S, bob, cabin.cx + cabin.cl * 0.22, deckY + 0.012 + 0.68, cabin.cd / 2 + 0.085, 0, 0.92);
  if (variant === 3) addLifeRing(S, bob, cabin.cx - cabin.cl * 0.22, deckY + 0.012 + 0.68, -cabin.cd / 2 - 0.085, Math.PI, 0.92);

  // tyre fenders on the camera-facing side + one opposite
  const fxs = [-L * 0.24, L * 0.08, L * 0.36];
  fxs.forEach((fx, i) => {
    const t = (fx + L / 2) / L;
    const zs = hullHalfWidth(t, L, W) + 0.09;
    addTyreFender(S, bob, fx, deckY - 0.24, zs, gunwaleY, i, 0.86 + (i % 2) * 0.08);
  });
  addTyreFender(S, bob, -L * 0.32, deckY - 0.24, -(hullHalfWidth(0.18, L, W) + 0.09), gunwaleY, Math.PI, 0.84);

  // bow rail (pulpit)
  {
    const metal = toon('#d6dedb');
    const t0 = 0.66, t1 = 0.95;
    const railPts = [];
    for (let i = 0; i <= 8; i++) {
      const t = t0 + (i / 8) * (t1 - t0);
      const w = hullHalfWidth(t, L, W) * 0.82;
      railPts.push(new THREE.Vector3(-L / 2 + t * L, gunwaleY + 0.26, -w));
    }
    for (let i = 8; i >= 0; i--) {
      const t = t0 + (i / 8) * (t1 - t0);
      const w = hullHalfWidth(t, L, W) * 0.82;
      railPts.push(new THREE.Vector3(-L / 2 + t * L, gunwaleY + 0.26, w));
    }
    const c = new THREE.CatmullRomCurve3(railPts, false, 'centripetal');
    const tm = new THREE.Mesh(new THREE.TubeGeometry(c, 44, 0.018, 5, false), metal); tm.castShadow = true; tm.layers.enable(1); bob.add(tm);
    for (const t of [t0, 0.76, 0.88, t1 - 0.015]) {
      for (const s of [-1, 1]) {
        const w = hullHalfWidth(t, L, W) * 0.82;
        addCyl(bob, 0.016, 0.016, 0.27, 5, metal, -L / 2 + t * L, gunwaleY + 0.135, s * w, { cast: true });
      }
    }
    // bow cleat & anchor roller
    addBox(bob, 0.26, 0.06, 0.12, toon('#35565e'), L / 2 - 0.24, gunwaleY + 0.055, 0, { edges: 30, outline: 0.012 });
    addCyl(bob, 0.035, 0.045, 0.2, 8, toon('#8b9a97'), L / 2 - 0.08, gunwaleY - 0.05, 0, { rotZ: 0.6 });
  }
  // nav lights at bow
  addSphere(bob, 0.03, basic('#e9574a'), L * 0.36, gunwaleY + 0.16, -hullHalfWidth(0.86, L, W) + 0.02, { cast: false });
  addSphere(bob, 0.03, basic('#55d49a'), L * 0.36, gunwaleY + 0.16, hullHalfWidth(0.86, L, W) - 0.02, { cast: false });

  // bow deck details: hatch & rope coil & buoys
  addBox(bob, 0.36, 0.05, 0.34, toon('#d7d0bb'), cabin.cx + cabin.cl / 2 + 0.32, deckY + 0.045, 0, { edges: 30, inkOpacity: 0.55 });
  addBox(bob, 0.3, 0.025, 0.28, toon('#b8c3bf'), cabin.cx + cabin.cl / 2 + 0.32, deckY + 0.08, 0, { edges: 30, inkOpacity: 0.4 });
  {
    // rope coil on foredeck
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.11 - i * 0.012, 0.022, 5, 14), toon(i % 2 ? '#c9a672' : '#b48e5f'));
      r.position.set(cabin.cx + cabin.cl / 2 + 0.5, deckY + 0.055 + i * 0.032, 0.24);
      r.rotation.x = Math.PI / 2; bob.add(r);
    }
  }
  // deck clutter per variant
  const crateBlue = toon('#3d7ea6'), crateBlue2 = toon('#5a97b6'), crateWhite = toon('#e9ebe2');
  const aftX = -L / 2 + 0.42;
  if (variant === 0 || variant === 1) {
    addBox(bob, 0.42, 0.26, 0.32, crateBlue, aftX - 0.1, deckY + 0.14, -0.22, { edges: 30, inkOpacity: 0.6, rotY: 0.06, outline: 0.016 });
    addBox(bob, 0.36, 0.22, 0.28, crateWhite, aftX - 0.04, deckY + 0.13, 0.24, { edges: 30, inkOpacity: 0.6, rotY: -0.1, outline: 0.014 });
    addBox(bob, 0.34, 0.035, 0.27, toon('#5d97b4'), aftX - 0.04, deckY + 0.257, 0.24, { rotY: -0.1, cast: false });
    if (variant === 1) {
      addBox(bob, 0.34, 0.21, 0.27, crateBlue2, aftX - 0.06, deckY + 0.375, 0.24, { edges: 30, inkOpacity: 0.6, rotY: 0.12, outline: 0.014 });
    }
    // bucket
    addCyl(bob, 0.09, 0.075, 0.17, 12, toon('#6ca6a4'), aftX + 0.3, deckY + 0.095, 0.3, { outline: 0.012 });
    // two fishing rods strapped along the starboard roof edge, reels hanging over the eave
    for (let i = 0; i < 2; i++) {
      const rz = cabin.cd / 2 + 0.085 + i * 0.05;
      addCyl(bob, 0.008, 0.014, 1.5, 5, toon(i ? '#d2a658' : '#3d4c52'), cabin.cx - 0.05 + i * 0.12, roofTop + 0.075, rz, { rotZ: 1.36, cast: false });
      addCyl(bob, 0.026, 0.026, 0.055, 8, toon('#b6c4c1'), cabin.cx - 0.64 + i * 0.12, roofTop + 0.075, rz, { rotZ: 1.36, cast: false });
    }
    // coiled rope
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 5, 14), toon('#c39a66'));
      r.position.set(aftX + 0.32, deckY + 0.04 + i * 0.032, -0.28); r.rotation.x = Math.PI / 2; bob.add(r);
    }
    // hanging orange buoy
    addSphere(bob, 0.07, toon('#e8783f'), aftX + 0.06, deckY + 0.42, -0.32, { ws: 10, hs: 7, outline: 0.014 });
    addCyl(bob, 0.012, 0.012, 0.22, 5, toon('#c9a676'), aftX + 0.06, deckY + 0.27, -0.32, { cast: false });
  } else if (variant === 2) {
    // cruiser: cooler + fishing rods + folded chair
    addBox(bob, 0.46, 0.3, 0.34, toon('#f0f0e8'), aftX + 0.06, deckY + 0.16, -0.24, { edges: 30, inkOpacity: 0.6, outline: 0.016, rotY: 0.05 });
    addBox(bob, 0.48, 0.07, 0.36, toon('#5a9db4'), aftX + 0.06, deckY + 0.34, -0.24, { edges: 30, inkOpacity: 0.55, rotY: 0.05 });
    addBox(bob, 0.2, 0.04, 0.04, toon('#34565e'), aftX + 0.06, deckY + 0.39, -0.24, { cast: false, rotY: 0.05 });
    // rods
    for (let i = 0; i < 2; i++) {
      addCyl(bob, 0.009, 0.014, 1.35, 5, toon(i ? '#3a4a52' : '#d0a24f'), aftX - 0.1 + i * 0.12, deckY + 0.72, 0.24 + i * 0.05, { rotZ: -0.55 + i * 0.14, rotX: 0.1, cast: false });
      addCyl(bob, 0.03, 0.03, 0.05, 8, toon('#b8c7c3'), aftX + 0.24 + i * 0.08, deckY + 0.34, 0.24 + i * 0.05, { rotZ: 0.2 });
    }
    // orange life jackets pile
    addBox(bob, 0.3, 0.11, 0.26, toon('#e9793e'), aftX + 0.34, deckY + 0.08, 0.14, { edges: 30, inkOpacity: 0.5, rotY: 0.2, outline: 0.014 });
    addBox(bob, 0.26, 0.07, 0.22, toon('#f2ead2'), aftX + 0.34, deckY + 0.16, 0.14, { edges: 30, inkOpacity: 0.4, rotY: 0.28 });
    addCyl(bob, 0.1, 0.085, 0.17, 12, toon('#d8d5c8'), aftX + 0.36, deckY + 0.095, 0.36, { outline: 0.012 });
  } else {
    // tour boat: fish boxes, net heap, buoys, bucket
    addBox(bob, 0.44, 0.27, 0.32, crateWhite, aftX - 0.14, deckY + 0.15, -0.25, { edges: 30, inkOpacity: 0.6, outline: 0.016, rotY: 0.04 });
    addBox(bob, 0.37, 0.22, 0.28, toon('#d7d9cf'), aftX - 0.12, deckY + 0.395, -0.25, { edges: 30, inkOpacity: 0.55, outline: 0.014, rotY: -0.08 });
    addBox(bob, 0.4, 0.26, 0.3, crateBlue, aftX + 0.32, deckY + 0.14, -0.3, { edges: 30, inkOpacity: 0.6, outline: 0.016, rotY: -0.1 });
    addBox(bob, 0.34, 0.2, 0.26, crateBlue2, aftX + 0.31, deckY + 0.37, -0.3, { edges: 30, inkOpacity: 0.55, outline: 0.014, rotY: 0.08 });
    // net heap
    const netTex = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(46,94,94,0.95)'; ctx.lineWidth = 4;
      for (let i = -128; i < 256; i += 18) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 128, 128); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i, 128); ctx.lineTo(i + 128, 0); ctx.stroke(); }
    }, { repeat: [2, 2] });
    const netMat = toon('#ffffff', { map: netTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, unique: true });
    const ng = new THREE.SphereGeometry(0.2, 10, 6, 0, TAU, 0, Math.PI * 0.5);
    ng.scale(1.1, 0.55, 0.85);
    const net = new THREE.Mesh(ng, netMat);
    net.position.set(aftX + 0.3, deckY + 0.02, 0.24); net.rotation.y = 0.4; bob.add(net);
    // wooden handle gaff
    addCyl(bob, 0.014, 0.018, 1.2, 6, toon('#c2a06a'), aftX + 0.42, deckY + 0.2, 0.12, { rotZ: 1.25, rotX: 0.15, cast: false });
    // buoy balls
    for (const [bx, bz, col] of [[aftX + 0.2, 0.36, '#e8783f'], [aftX + 0.31, 0.31, '#e9e3cf']]) {
      addSphere(bob, 0.075, toon(col), bx, deckY + 0.09, bz, { ws: 10, hs: 7, outline: 0.014 });
    }
    // bucket
    addCyl(bob, 0.095, 0.08, 0.18, 12, toon('#6ca6a4'), aftX + 0.06, deckY + 0.1, 0.36, { outline: 0.012 });
  }

  // rain droplets on roof edge, gunwale, life ring, canopy frame
  {
    const dropGeo = new THREE.SphereGeometry(0.022, 7, 5);
    const dropMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e9fbfa'), transparent: true, opacity: 0.8, roughness: 0.02, metalness: 0, clearcoat: 1, depthWrite: false });
    const droplets = new THREE.InstancedMesh(dropGeo, dropMat, 30);
    const rng = mulberry32(seed * 17 + 5);
    const d = new THREE.Object3D();
    for (let i = 0; i < 30; i++) {
      const kind = i % 4;
      if (kind === 0) {
        d.position.set(cabin.cx - cabin.cl * 0.45 + rng() * cabin.cl * 0.9, roofTop - 0.025, (cabin.cd / 2 + 0.125) * (rng() < 0.5 ? 1 : -1));
      } else if (kind === 1) {
        const fx = -L * 0.3 + rng() * L * 0.62;
        const t = (fx + L / 2) / L;
        d.position.set(fx, gunwaleY + 0.045, (hullHalfWidth(t, L, W) + 0.015) * (rng() < 0.72 ? 1 : -1));
      } else if (kind === 2) {
        d.position.set(cabin.cx + cabin.cl * 0.22 + (rng() - 0.5) * 0.22, deckY + 0.012 + 0.68 + 0.16 * (rng() < 0.5 ? 1 : -1), cabin.cd / 2 + 0.135);
      } else {
        // beads clinging to the glossy white hull side
        const fx = -L * 0.34 + rng() * L * 0.66;
        const t = (fx + L / 2) / L;
        d.position.set(fx, 0.16 + rng() * 0.26, (hullHalfWidth(t, L, W) * 0.86 + 0.012) * (rng() < 0.8 ? 1 : -1));
      }
      const s = 0.65 + rng() * 0.85;
      d.scale.set(s, s * 1.25, s);
      d.updateMatrix(); droplets.setMatrixAt(i, d.matrix);
    }
    droplets.renderOrder = 13;
    bob.add(droplets);
  }

  // mark all layer 1 for reflection
  root.traverse((o) => { if (o.isMesh) o.layers.enable(1); if (o.isMesh && o.name !== 'outline') { o.castShadow = true; } });

  const boat = { root, bob, cfg: { ...cfg, gunwaleY, hw, roofTop }, phase: cfg.phase || 0, bobAmp, wakeRock: 0, isTour: !!cfg.isTour };
  if (!cfg.isTour) addStaticMooring(S, scene, boat, { ...cfg, bulwark, deckY });
  return boat;
}

/* ================================================================== dynamic rope (tube) for the tour boat */
export class DynRope {
  constructor(color = '#c9a06a', radius = 0.032, segs = 16, radial = 5) {
    this.segs = segs; this.radial = radial; this.radius = radius;
    const vcount = (segs + 1) * radial;
    this.pos = new Float32Array(vcount * 3);
    const idx = [];
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j, b = i * radial + (j + 1) % radial, c = a + radial, d = b + radial;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.geo = g;
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 1.0 });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.castShadow = false; this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  update(A, B, sag = 0.2, sway = 0, t = 0) {
    const pts = [];
    const mid = A.clone().add(B).multiplyScalar(0.5);
    mid.y -= sag;
    mid.x += Math.sin(t * 0.9 + sway) * 0.025;
    const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
    const up = new THREE.Vector3(0, 1, 0);
    const T = new THREE.Vector3(), N = new THREE.Vector3(), Bn = new THREE.Vector3();
    const { segs, radial, radius, pos } = this;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = curve.getPoint(u);
      curve.getTangent(u, T);
      N.crossVectors(T, up);
      if (N.lengthSq() < 1e-5) N.set(1, 0, 0); else N.normalize();
      Bn.crossVectors(T, N).normalize();
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU;
        const cx = Math.cos(a) * radius, cy = Math.sin(a) * radius;
        const o = (i * radial + j) * 3;
        pos[o] = p.x + N.x * cx + Bn.x * cy;
        pos[o + 1] = p.y + N.y * cx + Bn.y * cy;
        pos[o + 2] = p.z + N.z * cx + Bn.z * cy;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/* ================================================================== entry */
export function buildBoats(S) {
  S.flags = S.flags || [];
  S.boatGlassMat = glassMaterial('#d4f0f2', 0.15);
  S.markReflect; // no-op
  const boats = [];
  // B1 - small fishing boat
  const b1 = buildOneBoat(S, {
    name: '白鷗丸', sub: 'SHIOMI  ·  SM-114', L: 3.1, W: 1.3, D: 0.82, deckY: 0.42, bulwark: 0.24,
    cabin: { cl: 1.22, cd: 0.84, ch: 1.05, cx: -0.08 }, variant: 0, seed: 11,
    world: [-2.92, -4.18], rotY: Math.PI / 2, phase: 0.4, bobAmp: 0.9, mastX: -0.22, radarZ: 0.04,
  });
  b1.cfg.name = '白鷗丸'; boats.push(b1);
  // B2 - fishing boat with wheelhouse
  const b2 = buildOneBoat(S, {
    name: '潮風丸', sub: 'SHIOMI  ·  SM-207', L: 3.5, W: 1.42, D: 0.88, deckY: 0.43, bulwark: 0.26,
    cabin: { cl: 1.46, cd: 0.92, ch: 1.1, cx: 0.02 }, variant: 1, seed: 23,
    world: [-2.95, -0.72], rotY: Math.PI / 2, phase: 1.9, bobAmp: 1.0, mastX: -0.25, radarZ: 0.06,
  });
  b2.cfg.name = '潮風丸'; boats.push(b2);
  // B3 - pleasure fishing boat with awning
  const b3 = buildOneBoat(S, {
    name: '釣舟 しおさい', sub: 'CHARTER  ·  SM-305', L: 3.25, W: 1.38, D: 0.84, deckY: 0.42, bulwark: 0.25,
    cabin: { cl: 1.3, cd: 0.9, ch: 1.04, cx: 0.12 }, variant: 2, seed: 37,
    world: [-2.6, 2.42], rotY: Math.PI / 2, phase: 3.4, bobAmp: 0.85, mastX: -0.2, radarZ: 0.05, nameColor: '#365c60',
  });
  b3.cfg.name = 'しおさい'; boats.push(b3);
  // B4 - the tour boat / outermost berth, with a sailing schedule
  const b4 = buildOneBoat(S, {
    name: '第七 潮見丸', sub: 'SHIOMI  ·  SM-217', L: 4.1, W: 1.42, D: 0.95, deckY: 0.45, bulwark: 0.28,
    cabin: { cl: 1.62, cd: 0.98, ch: 1.16, cx: 0.16 }, variant: 3, seed: 51,
    world: [5.4, 2.95], rotY: Math.PI, phase: 4.6, bobAmp: 1.0, isTour: true, mastX: -0.28, radarZ: 0.08, nameColor: '#2d5760',
  });
  b4.cfg.name = '第七潮見丸'; boats.push(b4);
  S.boats = boats;

  // ---------------- tour boat route (closed loop from berth, around the breakwater end and back)
  const wp = [
    [5.4, 2.95], [4.35, 2.86], [3.2, 2.32], [2.5, 1.05], [2.32, -0.75], [2.1, -2.7],
    [1.78, -4.5], [1.66, -6.0], [2.12, -7.3], [2.78, -7.85], [2.84, -8.14], [2.28, -8.18],
    [1.06, -6.62], [1.22, -5.3], [1.62, -3.95], [2.28, -2.55], [3.25, -1.3], [4.4, -0.32],
    [5.58, 0.46], [6.52, 1.34], [6.95, 2.18], [6.55, 2.78], [5.88, 2.94],
  ];
  const curve = new THREE.CatmullRomCurve3(wp.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal', 0.5);
  curve.arcLengthDivisions = 400;
  const totalLen = curve.getLength();
  const departC = 53.2, period = 84.0, duration = 24.4, cruiseEnd = departC + duration;
  // pre-sample rough speeds for time->u mapping (ease-in/out)
  function progress(tau) {
    if (tau <= 0 || tau >= duration) return 0;
    const T1 = 1.6, T2 = 2.4;
    const vmax = 1 / (duration - T1 * 0.5 - T2 * 0.5);
    // integrate a trapezoid velocity profile normalized to cover 0..1
    // closing speed ramps: ease-in (T1), cruise, ease-out (T2)
    if (tau < T1) return 0.5 * (tau * tau / T1) * (1 / (duration - T1 * 0.5 - T2 * 0.5)) * (T1 / 1);
    // simpler: smooth trapezoid integrated numerically with closed form
    return trapezoid(tau);
  }
  function trapIntegral(t, T1, Tc, T2) {
    if (t <= 0) return 0;
    if (t < T1) return 0.5 * t * t / T1;
    const area1 = 0.5 * T1;
    if (t < T1 + Tc) return area1 + (t - T1);
    const t2 = t - T1 - Tc;
    if (t2 < T2) return area1 + Tc + t2 - 0.5 * t2 * t2 / T2;
    return area1 + Tc + 0.5 * T2;
  }
  function trapezoid(tau) {
    const T1 = 1.7, T2 = 2.6, Tc = duration - T1 - T2;
    const total = trapIntegral(duration, T1, Tc, T2);
    return clamp(trapIntegral(clamp(tau, 0, duration), T1, Tc, T2) / total, 0, 1);
  }
  const voyage = {
    curve, totalLen, departC, period, duration, cruiseEnd,
    c84: (t) => ((t % period) + period) % period,
    at(t, ahead = 0) {
      const c = (((t % period) + period) % period);
      const tauRaw = c - departC;
      const tau = tauRaw + ahead;
      if (tau <= 0 || tau >= duration) {
        return { active: false, u: 0, pos: new THREE.Vector3(5.4, 0, 2.95), tangent: new THREE.Vector3(-1, 0, 0), speed: 0 };
      }
      const u = trapezoid(tau);
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      // numeric speed
      const du = 0.004;
      const u2 = clamp(u + du, 0, 1);
      const speed = (u2 - u) * totalLen / (du * (duration - 1.7 * 0.5 - 2.6 * 0.5));
      return { active: true, tau, u, pos, tangent: new THREE.Vector3(tan.x, 0, tan.z).normalize(), speed };
    },
  };
  S.boatOut = { boat: b4, voyage };

  // dynamic mooring ropes for the tour boat (bow & stern to front quay bollards)
  const rope1 = new DynRope('#c9a06a', 0.03, 14, 5);
  const rope2 = new DynRope('#b98f5e', 0.03, 14, 5);
  S.scene.add(rope1.mesh, rope2.mesh);
  S.boatOut.ropes = {
    list: [rope1, rope2],
    bollards: [new THREE.Vector3(3.82, 1.7, 4.38), new THREE.Vector3(6.86, 1.7, 4.38)],
  };

  // far boat route (beyond the long breakwater)
  S.farBoat = { z: -9.62, speed: 0.42, period: 42, startX: -4.8, span: 8.2 };
}
