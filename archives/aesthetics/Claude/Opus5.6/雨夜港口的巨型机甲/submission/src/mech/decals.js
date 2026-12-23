// 喷字与徽记图集：全部用 Canvas 现画（白底通道 = 覆盖率）
const N = 4096, G = 16, C = N / G; // 16×16 格
const slots = {}; const list = [];
/** 占 w×h 格，返回 [u0, v0, u1, v1]（v 向上） */
function slot(name, x, y, w, h, draw) { slots[name] = [x / G, 1 - (y + h) / G, (x + w) / G, 1 - y / G]; list.push({ x: x * C, y: y * C, w: w * C, h: h * C, draw }); }
const ST = '"Bahnschrift", "Arial Narrow", Arial, sans-serif', BL = 'Impact, "Arial Black", sans-serif';
const txt = (s, font, size, sp = 0, y = 0.5) => (g, w, h) => { g.font = `${size * h}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (sp) g.letterSpacing = sp * h + 'px'; const m = g.measureText(s).width; g.save(); g.translate(w / 2 + (sp * h) / 2, h * y); if (m > w * 0.96) g.scale(w * 0.96 / m, 1); g.fillText(s, 0, 0); g.restore(); if (sp) g.letterSpacing = '0px'; };
/** 漏字板断桥 */
const stencil = (g, w, h, xs) => { g.globalCompositeOperation = 'destination-out'; xs.forEach(([x, y, a, b]) => g.fillRect(x * w, y * h, a * w, b * h)); g.globalCompositeOperation = 'source-over'; };

slot('d0', 0, 0, 3, 4, (g, w, h) => { // 0：粗体漏字板
  g.beginPath(); const r = w * 0.3, x0 = w * 0.08, x1 = w * 0.92, y0 = h * 0.04, y1 = h * 0.96; g.roundRect(x0, y0, x1 - x0, y1 - y0, r); g.roundRect(x0 + w * 0.27, y0 + h * 0.19, x1 - x0 - w * 0.54, y1 - y0 - h * 0.38, r * 0.42); g.fill('evenodd'); stencil(g, w, h, [[0.455, 0, 0.09, 0.3], [0.455, 0.7, 0.09, 0.3]]);
});
slot('d7', 3, 0, 3, 4, (g, w, h) => { g.beginPath(); g.moveTo(w * 0.07, h * 0.04); g.lineTo(w * 0.93, h * 0.04); g.lineTo(w * 0.93, h * 0.25); g.lineTo(w * 0.58, h * 0.96); g.lineTo(w * 0.25, h * 0.96); g.lineTo(w * 0.6, h * 0.235); g.lineTo(w * 0.07, h * 0.235); g.closePath(); g.fill(); stencil(g, w, h, [[0.52, 0, 0.075, 0.235], [0.1, 0.56, 0.8, 0.045]]); });
slot('emblem', 6, 0, 4, 4, (g, w, h) => emblem(g, w, h));
slot('emblemRed', 10, 0, 4, 4, (g, w, h) => { g.beginPath(); g.arc(w / 2, h / 2, w * 0.46, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.save(); g.translate(w * 0.2, h * 0.19); emblem(g, w * 0.6, h * 0.62, true); g.restore(); g.globalCompositeOperation = 'source-over'; });
slot('name', 0, 4, 10, 2, (g, w, h) => { txt('BREAKER DELTA', BL, 0.86, 0.05, 0.54)(g, w, h); stencil(g, w, h, [[0, 0.47, 1, 0.035]]); });
slot('name2', 0, 6, 10, 1, txt('PACIFIC COAST DEFENSE · UNIT 07', ST, 0.62, 0.06));
slot('warn', 10, 4, 1, 1, (g, w, h) => { g.beginPath(); g.moveTo(w / 2, h * 0.08); g.lineTo(w * 0.95, h * 0.9); g.lineTo(w * 0.05, h * 0.9); g.closePath(); g.moveTo(w / 2, h * 0.27); g.lineTo(w * 0.21, h * 0.8); g.lineTo(w * 0.79, h * 0.8); g.closePath(); g.fill('evenodd'); g.fillRect(w * 0.46, h * 0.42, w * 0.08, h * 0.2); g.fillRect(w * 0.46, h * 0.67, w * 0.08, h * 0.07); });
slot('star', 11, 4, 1, 1, (g, w, h) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 0.19 : 0.47) * w; g.lineTo(w / 2 + r * Math.cos(a), h * 0.53 + r * Math.sin(a)); } g.closePath(); g.fill(); });
slot('fish', 12, 4, 2, 1, (g, w, h) => { for (let i = 0; i < 4; i++) g.fillRect(w * (0.08 + i * 0.22), h * (0.2 + (i % 2) * 0.12), w * 0.15, h * 0.5); g.fillRect(w * 0.05, h * 0.8, w * 0.9, h * 0.1); });
slot('tri', 14, 4, 2, 2, (g, w, h) => { g.beginPath(); g.moveTo(w * 0.1, h * 0.3); g.lineTo(w * 0.9, h * 0.3); g.lineTo(w * 0.5, h * 0.95); g.closePath(); g.moveTo(w * 0.27, h * 0.4); g.lineTo(w * 0.5, h * 0.77); g.lineTo(w * 0.73, h * 0.4); g.closePath(); g.fill('evenodd'); for (let i = 0; i < 9; i++) g.fillRect(w * (0.1 + i * 0.09), h * 0.08, w * 0.05, h * 0.14); });
slot('h23', 10, 5, 2, 1, txt('H-23', BL, 0.9)); slot('usf', 0, 7, 6, 1, txt('BD-07  DELTA', BL, 0.84, 0.08)); slot('gd14', 12, 5, 2, 1, txt('GD-14', BL, 0.84, 0.03));
slot('ser1', 6, 7, 3, 1, (g, w, h) => { txt('NO STEP', BL, 0.5, 0.06, 0.32)(g, w, h); txt('REF 4417-K / 38 kN', ST, 0.26, 0.02, 0.74)(g, w, h); });
slot('ser2', 9, 7, 4, 1, (g, w, h) => { for (let r = 0; r < 4; r++) txt(['HYDRAULIC LINE 04 — DEPRESSURIZE BEFORE SERVICE', 'MAX LOAD 6200 T · CHECK SEAL RINGS EVERY 40 H', 'PCD MAINT. BAY 3 · PANEL C-12', 'DO NOT PAINT OVER SENSOR'][r], ST, 0.19, 0.01, 0.14 + r * 0.24)(g, w, h); });
slot('ser3', 13, 6, 3, 1, (g, w, h) => { txt('G/N 086', BL, 0.6, 0.05, 0.36)(g, w, h); txt('LIFT POINT', ST, 0.24, 0.05, 0.8)(g, w, h); });
slot('hatch', 0, 8, 6, 1, (g, w, h) => { for (let i = 0; i < 12; i++) { const x = w * (0.02 + i * 0.081); g.beginPath(); g.moveTo(x + h * 0.32, 0); g.lineTo(x + h * 0.32 + w * 0.045, 0); g.lineTo(x + w * 0.045, h); g.lineTo(x, h); g.closePath(); g.fill(); } });
slot('shield', 6, 8, 2, 2, (g, w, h) => { g.beginPath(); g.moveTo(w * 0.12, h * 0.1); g.lineTo(w * 0.88, h * 0.1); g.lineTo(w * 0.88, h * 0.62); g.lineTo(w * 0.5, h * 0.95); g.lineTo(w * 0.12, h * 0.62); g.closePath(); g.moveTo(w * 0.24, h * 0.22); g.lineTo(w * 0.24, h * 0.57); g.lineTo(w * 0.5, h * 0.8); g.lineTo(w * 0.76, h * 0.57); g.lineTo(w * 0.76, h * 0.22); g.closePath(); g.fill('evenodd'); g.save(); g.translate(w * 0.27, h * 0.24); emblem(g, w * 0.46, h * 0.44, true); g.restore(); });
slot('wingstar', 8, 8, 3, 1, (g, w, h) => { g.lineWidth = h * 0.09; g.strokeStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, h * 0.38, 0, 7); g.stroke(); g.save(); g.translate(w / 2 - h * 0.32, h * 0.18); const s = h * 0.64; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 0.19 : 0.47) * s; g.lineTo(s / 2 + r * Math.cos(a), s * 0.53 + r * Math.sin(a)); } g.fill(); g.restore(); for (const k of [-1, 1]) { g.fillRect(w / 2 + (k > 0 ? h * 0.46 : -h * 1.25), h * 0.33, h * 0.79, h * 0.13); g.fillRect(w / 2 + (k > 0 ? h * 0.46 : -h * 1.25), h * 0.54, h * 0.79, h * 0.13); } });
slot('arrow', 11, 8, 1, 1, (g, w, h) => { g.beginPath(); g.moveTo(w * 0.5, h * 0.1); g.lineTo(w * 0.92, h * 0.86); g.lineTo(w * 0.08, h * 0.86); g.closePath(); g.fill(); });
slot('ring', 12, 8, 1, 1, (g, w, h) => { g.lineWidth = w * 0.13; g.strokeStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.38, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, w * 0.17, 0, 7); g.fill(); });
slot('n07', 13, 7, 2, 2, (g, w, h) => txt('07', BL, 0.86, 0.02, 0.54)(g, w, h));
/** 浪花与锚的徽记 */
function emblem(g, w, h, small) {
  g.save(); g.scale(w / 200, h / 200); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.lineWidth = small ? 15 : 12; g.beginPath(); g.arc(100, 34, 15, 0, 7); g.stroke(); // 锚环
  g.beginPath(); g.moveTo(100, 50); g.lineTo(100, 172); g.stroke(); g.beginPath(); g.moveTo(66, 70); g.lineTo(134, 70); g.stroke(); // 杆与横档
  g.lineWidth = small ? 16 : 13; g.beginPath(); g.arc(100, 112, 62, 0.16 * Math.PI, 0.84 * Math.PI); g.stroke(); // 锚臂
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(100 + s * 72, 122); g.lineTo(100 + s * 36, 128); g.lineTo(100 + s * 62, 162); g.closePath(); g.fill(); }
  if (!small) { // 两侧卷起的浪花
    g.lineWidth = 11; for (const s of [-1, 1]) for (const [y, k] of [[92, 1], [112, 0.8]]) { g.beginPath(); g.moveTo(100 + s * 18, y + 6); g.bezierCurveTo(100 + s * 42, y + 10, 100 + s * 56 * k, y - 4, 100 + s * 64 * k, y - 26 * k); g.bezierCurveTo(100 + s * 72 * k, y - 48 * k, 100 + s * 96 * k, y - 44 * k, 100 + s * 94 * k, y - 26 * k); g.bezierCurveTo(100 + s * 92 * k, y - 14 * k, 100 + s * 80 * k, y - 16 * k, 100 + s * 80 * k, y - 26 * k); g.stroke(); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(14, 186); for (let i = 0; i < 6; i++) g.quadraticCurveTo(14 + i * 28.7 + 14, i % 2 ? 198 : 172, 14 + (i + 1) * 28.7, 186); g.stroke();
  }
  g.restore();
}
export const TILE = slots;
export function makeAtlas(size = N) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  const k = size / N, t = document.createElement('canvas');
  for (const s of list) { const w = Math.round(s.w * k), h = Math.round(s.h * k), pad = Math.round(6 * k); t.width = w; t.height = h; const q = t.getContext('2d'); q.clearRect(0, 0, w, h); q.fillStyle = '#fff'; q.save(); q.translate(pad, pad); s.draw(q, w - pad * 2, h - pad * 2); q.restore(); g.drawImage(t, Math.round(s.x * k), Math.round(s.y * k)); }
  return c;
}
