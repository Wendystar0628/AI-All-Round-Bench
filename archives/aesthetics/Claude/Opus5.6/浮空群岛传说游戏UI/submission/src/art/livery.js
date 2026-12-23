// 身份识别：六属性配色、六名空行者的帆面涂装、纹章，三档稀有度牌框，四档难度信号旗
import { TAU, clamp, lerp, rgba, mix } from '../core/util.js';
import { C, lin, rad, star, morningStar, circ, ringS, poly, T, Sail, starPath } from '../core/gfx.js';
import { icon, pal, iconSil } from './icons.js';

export const EL = {
  fire: { id: 'fire', n: '火', en: 'FIRE', a: '#ff4a2a', d: '#a81c10', l: '#ffa347', x: '#ffe0a0', dk: '#4a0b10' },
  water: { id: 'water', n: '水', en: 'WATER', a: '#1d83ff', d: '#0a3fae', l: '#58cbff', x: '#cdf2ff', dk: '#071f5e' },
  earth: { id: 'earth', n: '土', en: 'EARTH', a: '#c47e28', d: '#6d3f12', l: '#efb452', x: '#ffe9bb', dk: '#33200c' },
  wind: { id: 'wind', n: '风', en: 'WIND', a: '#0fb380', d: '#046a4e', l: '#79edbb', x: '#dcffee', dk: '#04362f' },
  light: { id: 'light', n: '光', en: 'LIGHT', a: '#f7b307', d: '#a86a00', l: '#ffe27a', x: '#fffbe2', dk: '#4d3200' },
  dark: { id: 'dark', n: '暗', en: 'DARK', a: '#7a3cf0', d: '#33128a', l: '#bd8cff', x: '#ecdfff', dk: '#180742' },
};
const EPAL = {}; for (const k in EL) EPAL[k] = pal(EL[k].a, { b: EL[k].d, h: EL[k].l, x: EL[k].x });
export const elPal = e => EPAL[e];

// 属性徽：各自的底形 + 图形（离远了只看剪影也能分辨）
const BASE = {
  fire: g => { g.moveTo(0, -56); g.lineTo(52, 40); g.quadraticCurveTo(0, 60, -52, 40); g.closePath(); },
  water: g => { g.moveTo(0, -56); g.bezierCurveTo(12, -34, 48, -14, 48, 12); g.arc(0, 8, 48, .08, Math.PI - .08); g.bezierCurveTo(-48, -14, -12, -34, 0, -56); g.closePath(); },
  earth: g => { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 55, Math.sin(a) * 55); } g.closePath(); },
  wind: g => { for (let i = 0; i < 3; i++) { const a = i / 3 * TAU - 1.9, b = a + TAU / 3; const p = [Math.cos(a) * 57, Math.sin(a) * 57], q = [Math.cos(b) * 57, Math.sin(b) * 57]; if (!i) g.moveTo(...p); g.bezierCurveTo(Math.cos(a + .75) * 66, Math.sin(a + .75) * 66, Math.cos(b - .42) * 50, Math.sin(b - .42) * 50, Math.cos(b - .1) * 43, Math.sin(b - .1) * 43); g.lineTo(...q); } g.closePath(); },
  light: g => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU - Math.PI / 2, r = i % 2 ? 46 : 58; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); },
  dark: g => { g.moveTo(0, -57); g.quadraticCurveTo(22, -22, 57, 0); g.quadraticCurveTo(22, 22, 0, 57); g.quadraticCurveTo(-22, 22, -57, 0); g.quadraticCurveTo(-22, -22, 0, -57); g.closePath(); const s = 40; g.moveTo(-s, -s); g.quadraticCurveTo(0, -26, s, -s); g.quadraticCurveTo(26, 0, s, s); g.quadraticCurveTo(0, 26, -s, s); g.quadraticCurveTo(-26, 0, -s, -s); g.closePath(); },
};
export function elemBadge(g, e, x, y, size, o) {
  const c = EL[e]; g.save(); g.translate(x, y); g.scale(size / 120, size / 120); if (o && o.al != null) g.globalAlpha *= o.al;
  g.beginPath(); BASE[e](g); if (!(o && o.flat)) { g.lineJoin = 'round'; g.lineWidth = 11; g.strokeStyle = (o && o.ring) || '#ffffff'; g.stroke(); }
  g.fillStyle = lin(g, -40, -56, 40, 56, [[0, mix(c.a, '#fff', .12)], [1, mix(c.a, c.d, .75)]]); g.fill();
  icon(g, e, 0, e === 'fire' ? 9 : e === 'water' ? 6 : 0, e === 'fire' ? 62 : e === 'water' ? 60 : e === 'dark' ? 54 : 74, { a: '#ffffff', b: c.x, h: rgba(c.a, .9), c: c.d, x: c.a });
  g.restore();
}

// ---------- 帆面涂装 ----------
// 以 u,v 坐标在布上铺色块，随帆的鼓动一起变形
function quad(g, s, a, b, c, d, col, n = 6) { // a→b→c→d 四角（uv），边用折线贴合曲面
  g.beginPath(); let f = true; const seg = (p, q) => { for (let i = 0; i <= n; i++) { const t = i / n, r = s.pt(lerp(p[0], q[0], t), lerp(p[1], q[1], t)); f ? g.moveTo(r[0], r[1]) : g.lineTo(r[0], r[1]); f = false; } };
  seg(a, b); seg(b, c); seg(c, d); seg(d, a); g.closePath(); g.fillStyle = col; g.fill();
}
const LIV = {
  // 艾琳：自帆顶铺开的风扇形条幅
  wind(g, s, c) { const cols = [c.d, c.a, '#ffffff', c.l, '#ffffff', c.a, c.x, c.a, c.d]; const n = cols.length; for (let i = 0; i < n; i++) { const e = [], N = 9; g.beginPath(); for (let k = 0; k <= N; k++) { const t = k / N, u = Math.pow(t, .82) * (lerp(-.12, 1.12, i / n) + .16 * Math.sin(t * Math.PI)); const p = s.pt(u + (1 - t) * .16, t * 1.02); k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } for (let k = N; k >= 0; k--) { const t = k / N, u = Math.pow(t, .82) * (lerp(-.12, 1.12, (i + 1) / n) + .16 * Math.sin(t * Math.PI)); const p = s.pt(u + (1 - t) * .16 + .004, t * 1.02); g.lineTo(p[0], p[1]); } g.closePath(); g.fillStyle = cols[i]; g.fill(); } const a = s.pt(0, 0), b = s.pt(.4, 0), d = s.pt(0, .3); },
  // 罗克：向上刺出的人字纹
  fire(g, s, c) { const B = [[-.02, c.d], [.10, c.a], [.30, '#ffffff'], [.38, c.l], [.52, c.a], [.70, '#ffffff'], [.76, c.a], [.94, c.d]]; const rise = .34; quad(g, s, [0, 0], [1, 0], [1, 1], [0, 1], c.a); for (let i = 0; i < B.length; i++) { const v = B[i][0] + .06, w = (i + 1 < B.length ? B[i + 1][0] : 1.5) + .06; quad(g, s, [0, v + rise * .5], [.5, v - rise * .5], [.5, w - rise * .5], [0, w + rise * .5], B[i][1]); quad(g, s, [.5, v - rise * .5], [1, v + rise * .5], [1, w + rise * .5], [.5, w - rise * .5], mix(B[i][1], c.d, .12)); } },
  // 希娅：从帆脚涌起的同心浪弧
  water(g, s, c) { quad(g, s, [0, 0], [1, 0], [1, 1], [0, 1], '#ffffff'); const R = [1.30, 1.12, 1.0, .82, .70, .52, .40, .2], K = [c.x, c.l, '#ffffff', c.a, '#ffffff', c.a, c.d, '#ffffff']; R.forEach((r, i) => { g.beginPath(); for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI, p = s.pt(clamp(.42 + Math.cos(a) * r * .9, -.02, 1.02), clamp(1.06 - Math.sin(a) * r * .92, -.02, 1.05)); k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.closePath(); g.fillStyle = K[i]; g.fill(); }); },
  // 巴尔多：厚重的横幅与菱石
  earth(g, s, c) { quad(g, s, [0, 0], [1, 0], [1, 1], [0, 1], c.x); quad(g, s, [0, 0], [1, 0], [1, .17], [0, .17], c.d); quad(g, s, [0, .17], [1, .17], [1, .24], [0, .24], c.l); quad(g, s, [0, .74], [1, .74], [1, .82], [0, .82], c.l); quad(g, s, [0, .82], [1, .82], [1, 1], [0, 1], c.d); for (let i = -1; i < 4; i++) { const u = i * .34 + .16; quad(g, s, [u, .49], [u + .17, .27], [u + .34, .49], [u + .17, .71], i % 2 ? c.a : mix(c.a, c.d, .4), 3); quad(g, s, [u + .085, .49], [u + .17, .38], [u + .255, .49], [u + .17, .6], c.l, 2); } },
  // 凛：交错的斜斩
  dark(g, s, c) { quad(g, s, [0, 0], [1, 0], [1, 1], [0, 1], c.d); const S = [[-.45, .22, c.a], [-.12, .05, '#ffffff'], [.10, .26, mix(c.d, '#0a0424', .55)], [.40, .06, c.l], [.62, .34, c.a], [1.02, .04, '#ffffff'], [1.12, .3, mix(c.d, '#0a0424', .55)]]; S.forEach(([u, w, k]) => quad(g, s, [u + .42, -.02], [u + w + .42, -.02], [u + w - .05, 1.02], [u - .05, 1.02], k)); quad(g, s, [-.02, .60], [1.02, .22], [1.02, .27], [-.02, .67], c.l); quad(g, s, [-.02, .70], [1.02, .31], [1.02, .325], [-.02, .725], '#ffffff'); },
  // 薇奥拉：正中放射的日芒
  light(g, s, c) { quad(g, s, [0, 0], [1, 0], [1, 1], [0, 1], '#ffffff'); const cx = .5, cy = .46, N = 24; for (let i = 0; i < N; i += 2) { const a0 = i / N * TAU, a1 = (i + 1) / N * TAU; const P = (a, r) => s.pt(clamp(cx + Math.cos(a) * r, -.03, 1.03), clamp(cy + Math.sin(a) * r * .8, -.03, 1.03)); g.beginPath(); let p = P(a0, .05); g.moveTo(p[0], p[1]); for (let k = 1; k <= 5; k++) { p = P(a0, .05 + k * .3); g.lineTo(p[0], p[1]); } for (let k = 5; k >= 1; k--) { p = P(a1, .05 + k * .3); g.lineTo(p[0], p[1]); } g.closePath(); g.fillStyle = i % 4 ? c.l : c.a; g.fill(); } const o = s.pt(cx, cy), q = s.pt(cx + .16, cy), r = Math.hypot(q[0] - o[0], q[1] - o[1]); circ(g, o[0], o[1], r, c.a); circ(g, o[0], o[1], r * .8, '#ffffff'); },
};
export const paintLivery = (el, al = 1) => (g, s) => { g.save(); g.globalAlpha *= al; LIV[el](g, s, EL[el]); g.restore(); };

// ---------- 纹章：舵轮环 + 武器 + 属性徽 ----------
export function crest(g, ch, x, y, r, o) {
  o = o || {}; const c = EL[ch.el]; g.save(); g.translate(x, y); if (o.al != null) g.globalAlpha *= o.al;
  if (o.shadow !== 0) circ(g, r * .05, r * .10, r * 1.03, 'rgba(8,16,60,.22)');
  // 罗盘环：四方长针、四隅短针
  g.fillStyle = '#ffffff'; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + (o.rot || 0), k = i % 2 ? 1.09 : 1.2, w = i % 2 ? .07 : .10; g.beginPath(); g.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k); g.lineTo(Math.cos(a + w) * r * .98, Math.sin(a + w) * r * .98); g.lineTo(Math.cos(a - w) * r * .98, Math.sin(a - w) * r * .98); g.closePath(); g.fill(); }
  circ(g, 0, 0, r, '#ffffff');
  circ(g, 0, 0, r * .93, null); g.fillStyle = lin(g, -r, -r, r, r, [[0, mix(c.d, C.ink, .35)], [1, mix(c.dk, C.night, .3)]]); g.fill();
  ringS(g, 0, 0, r * .85, rgba(c.l, .85), Math.max(1, r * .022));
  g.save(); circ(g, 0, 0, r * .84, null); g.clip(); g.fillStyle = rad(g, 0, -r * .3, 0, r * 1.2, [[0, rgba(c.a, .75)], [1, rgba(c.a, 0)]]); g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  icon(g, ch.wp, 0, 0, r * 1.38, { a: '#ffffff', b: mix('#ffffff', c.d, .30), h: '#ffffff', c: c.dk, x: c.l });
  if (o.elem !== 0) elemBadge(g, ch.el, r * .70, r * .70, r * (o.es || .62));
  g.restore();
}

// ---------- 稀有度：铜盾 / 银翼 / 金冠 ----------
export const RAR = [
  { n: '铜', en: 'BRONZE', a: '#c97a45', l: '#f3b98a', d: '#7a3c1a', f: '#4b2415', t: '#a4562a' },
  { n: '银', en: 'SILVER', a: '#aebfda', l: '#f4f8ff', d: '#5f7398', f: '#2b3b62', t: '#54688f' },
  { n: '金', en: 'GOLD', a: '#ffc02c', l: '#fff0ac', d: '#b06a04', f: '#6a1f1a', t: '#b87400' },
];
const RP = [
  g => { g.moveTo(-37, -42); g.lineTo(37, -42); g.lineTo(37, 20); g.lineTo(0, 45); g.lineTo(-37, 20); g.closePath(); },
  g => { g.moveTo(0, -50); g.lineTo(38, -36); g.lineTo(38, 20); g.lineTo(0, 47); g.lineTo(-38, 20); g.lineTo(-38, -36); g.closePath(); },
  g => { g.moveTo(0, -48); g.lineTo(12, -40); g.lineTo(40, -42); g.lineTo(40, 20); g.lineTo(0, 49); g.lineTo(-40, 20); g.lineTo(-40, -42); g.lineTo(-12, -40); g.closePath(); },
];
const wing = (g, n, s) => { for (let i = 0; i < n; i++) { const y = -26 + i * 15, L = 24 - i * 5.5; g.beginPath(); g.moveTo(36, y + 13); g.quadraticCurveTo(40 + L * .6, y + 4, 40 + L, y - 13); g.quadraticCurveTo(43 + L * .7, y + 12, 36, y + 24); g.closePath(); g.fill(); g.stroke(); } };
export function rarity(g, k, x, y, size, ic, o) {
  o = o || {}; const c = RAR[k]; g.save(); g.translate(x, y); g.scale(size / 100, size / 100); if (o.al != null) g.globalAlpha *= o.al;
  g.lineJoin = 'round';
  if (k > 0) for (const m of [1, -1]) { g.save(); g.scale(m, 1); g.fillStyle = lin(g, 36, -40, 66, 20, [[0, c.l], [1, c.a]]); g.strokeStyle = c.d; g.lineWidth = 1.6; wing(g, k === 2 ? 3 : 1); g.restore(); }
  g.beginPath(); RP[k](g); g.lineWidth = 5; g.strokeStyle = c.d; g.stroke(); g.fillStyle = lin(g, -30, -50, 34, 46, [[0, c.l], [.32, c.a], [.52, c.l], [.72, c.a], [1, c.d]]); g.fill();
  g.save(); g.scale(.84, .84); g.beginPath(); RP[k](g); g.restore(); g.fillStyle = lin(g, 0, -40, 0, 42, [[0, mix(c.f, '#fff', .10)], [1, c.f]]); g.fill();
  if (k === 2) { g.save(); g.scale(.84, .84); g.beginPath(); RP[k](g); g.restore(); g.save(); g.clip(); g.translate(0, 0); g.fillStyle = 'rgba(255,190,70,.20)'; for (let i = 0; i < 12; i += 1) { const a = i / 12 * TAU + (o.t || 0) * .25; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 80, Math.sin(a) * 80); g.lineTo(Math.cos(a + .26) * 80, Math.sin(a + .26) * 80); g.closePath(); g.fill(); } g.restore(); }
  if (ic) icon(g, ic[0], 0, -2, 56, pal(ic[1]));
  if (k === 2) morningStar(g, 0, -47, 17, '#ffffff'), morningStar(g, 0, -47, 13, '#ff9d1c');
  // 品级星点
  for (let i = 0; i <= k; i++) { const px = (i - k / 2) * 13, py = 34 - Math.abs(i - k / 2) * 7 + (k === 0 ? 0 : 1); star(g, px, py, 7.5, c.d, { k: .32 }); star(g, px, py, 5.4, c.l, { k: .32 }); }
  if (o.sheen != null && o.sheen > 0 && o.sheen < 1) { g.beginPath(); RP[k](g); g.save(); g.clip(); const sx = lerp(-90, 90, o.sheen); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(sx, -60); g.lineTo(sx + 16, -60); g.lineTo(sx - 14, 60); g.lineTo(sx - 30, 60); g.closePath(); g.fill(); g.restore(); }
  g.restore();
}

// ---------- 难度信号旗 ----------
export const DIFF = [
  { id: 'normal', n: '普通', en: 'NORMAL', a: '#1f78ff', d: '#0b3fa8', l: '#8fc4ff', x: '#eaf4ff' },
  { id: 'hard', n: '困难', en: 'HARD', a: '#ff9a1f', d: '#a8560a', l: '#ffd07a', x: '#fff3dc' },
  { id: 'extreme', n: '极难', en: 'EXTREME', a: '#f0392f', d: '#8f0f1a', l: '#ff9a7a', x: '#ffe9e2' },
  { id: 'legend', n: '传说', en: 'LEGEND', a: '#5b2fd0', d: '#230a6e', l: '#b89bff', x: '#f0eaff' },
];
// 信号旗图案（在 0..w × 0..h 内绘制，调用处负责裁切）
export function signal(g, k, w, h) {
  const c = DIFF[k]; g.fillStyle = c.a; g.fillRect(-40, -40, w + 80, h + 80);
  if (k === 0) { g.fillStyle = '#fff'; g.fillRect(0, h * .39, w + 40, h * .22); }
  if (k === 1) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -20); g.lineTo(w * .42, -20); g.lineTo(w * .22, h + 20); g.lineTo(0, h + 20); g.fill(); g.fillStyle = c.d; g.beginPath(); g.moveTo(w * .7, -20); g.lineTo(w * .86, -20); g.lineTo(w * .66, h + 20); g.lineTo(w * .5, h + 20); g.fill(); }
  if (k === 2) { g.fillStyle = '#fff'; for (const m of [0, 1]) { g.save(); if (m) { g.translate(0, h); g.scale(1, -1); } g.beginPath(); g.moveTo(-10, -h * .1); g.lineTo(w * .12, -h * .1); g.lineTo(w * 1.02, h * 1.1); g.lineTo(w * .88, h * 1.1); g.fill(); g.restore(); } }
  if (k === 3) { g.fillStyle = c.d; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 1.2, h * .5); g.lineTo(0, h); g.fill(); morningStar(g, w * .34, h * .5, h * .40, '#ffc93a'); }
}

// ---------- 技能风筝：弓边菱形，编队与战斗共用 ----------
export function kitePath(g, x, y, r, sq = 1) { const q = r * .16, h = r * 1.06, w = r * sq; g.beginPath(); g.moveTo(x, y - h); g.quadraticCurveTo(x + w * .5 + q, y - h * .5 - q, x + w, y); g.quadraticCurveTo(x + w * .5 + q * .4, y + h * .5 + q * .4, x, y + h); g.quadraticCurveTo(x - w * .5 - q * .4, y + h * .5 + q * .4, x - w, y); g.quadraticCurveTo(x - w * .5 - q, y - h * .5 - q, x, y - h); g.closePath(); }
export function skillKite(g, ic, x, y, r, el, o) {
  o = o || {}; const c = EL[el]; g.save(); if (o.al != null) g.globalAlpha *= o.al;
  if (o.shadow !== 0) { g.save(); g.translate(r * .06, r * .12); kitePath(g, x, y, r * 1.1); g.fillStyle = 'rgba(8,16,60,.28)'; g.fill(); g.restore(); }
  kitePath(g, x, y, r * 1.12); g.fillStyle = o.ring || '#ffffff'; g.fill(); kitePath(g, x, y, r); g.fillStyle = lin(g, x - r, y - r, x + r, y + r, [[0, mix(c.a, '#ffffff', .12)], [.5, c.a], [1, c.d]]); g.fill();
  g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.2, y); g.lineTo(x, y); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + r * 1.2); g.lineTo(x - r * 1.2, y); g.closePath(); g.fillStyle = 'rgba(4,10,50,.14)'; g.fill(); g.restore();
  icon(g, ic, x, y, r * 1.12, { a: '#ffffff', b: mix('#ffffff', c.d, .26), h: '#ffffff', c: c.d, x: c.l }); g.restore();
}

// ---------- 徽印牌：铜环 / 银齿 / 金翼，中央是特性纹 ----------
export function sigilMedal(g, tr, k, x, y, r, o) {
  o = o || {}; const c = RAR[k]; g.save(); g.translate(x, y); if (o.al != null) g.globalAlpha *= o.al; g.scale(r / 50, r / 50);
  circ(g, 3, 7, 50, 'rgba(8,16,60,.22)');
  if (k === 2) for (const m of [1, -1]) { g.save(); g.scale(m, 1); for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(40, -14 + i * 13); g.quadraticCurveTo(56, -20 + i * 11, 72 - i * 7, -36 + i * 16); g.quadraticCurveTo(66 - i * 5, -8 + i * 11, 42, 4 + i * 13); g.closePath(); g.fillStyle = lin(g, 40, 0, 72, 0, [[0, c.a], [1, c.l]]); g.fill(); g.lineWidth = 1.6; g.strokeStyle = c.d; g.stroke(); } g.restore(); }
  const N = k === 0 ? 0 : k === 1 ? 8 : 12; g.beginPath(); if (!N) g.arc(0, 0, 50, 0, TAU); else for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * TAU - Math.PI / 2, R = i % 2 ? 47 : 54; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } g.closePath();
  g.fillStyle = lin(g, -40, -50, 40, 50, [[0, c.l], [.4, c.a], [.6, c.l], [1, c.d]]); g.fill(); g.lineWidth = 2.4; g.strokeStyle = c.d; g.stroke();
  circ(g, 0, 0, 38, '#ffffff'); circ(g, 0, 0, 35.5, null); g.fillStyle = lin(g, 0, -36, 0, 36, [[0, mix(tr.c, '#ffffff', .06)], [1, mix(tr.c, C.night, .34)]]); g.fill();
  icon(g, tr.ic, 0, 0, 45, { a: '#ffffff', b: 'rgba(255,255,255,.8)', h: '#ffffff', c: mix(tr.c, C.night, .5), x: 'rgba(255,255,255,.9)' }); if (k === 2) { morningStar(g, 0, -53, 14, c.d); morningStar(g, 0, -53, 10, '#ffffff'); } g.restore();
}
