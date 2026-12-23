// 手绘贴图图集：告示牌、黑板、时刻表、海图、仪表屏等全部在画布上绘制
import * as THREE from 'three';
import { Rng } from './util.js';
const SZ = 4096;
const cv = document.createElement('canvas'); cv.width = cv.height = SZ;
const g = cv.getContext('2d', { willReadFrequently: false });
g.fillStyle = '#dfe6e4'; g.fillRect(0, 0, SZ, SZ);
let cx = 4, cy = 4, rowH = 0; const R = new Rng(77);
export const A = {};
const GO = '"Yu Gothic","YuGothic","Microsoft YaHei","Noto Sans SC",sans-serif';
const MING = '"Noto Serif SC","Yu Mincho","SimSun",serif';
const KAI = '"KaiTi","STKaiti","LXGW 975 Yuan SC",serif';
const ROUND = '"LXGW 975 Yuan SC","ChillYunmoGothic","Yu Gothic",sans-serif';

function add(name, w, h, draw) {
  if (cx + w + 8 > SZ) { cx = 4; cy += rowH + 8; rowH = 0; }
  if (cy + h > SZ) console.warn('atlas overflow', name);
  g.save(); g.translate(cx, cy); g.beginPath(); g.rect(-3, -3, w + 6, h + 6); g.clip(); draw(g, w, h); g.restore();
  A[name] = { uv: [cx / SZ, 1 - (cy + h) / SZ, (cx + w) / SZ, 1 - cy / SZ], w, h };
  cx += w + 8; rowH = Math.max(rowH, h);
}
const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function T(s, x, y, size, c, font = GO, al = 'center', wt = 700, maxW) { g.font = `${wt} ${size}px ${font}`; g.fillStyle = c; g.textAlign = al; g.textBaseline = 'middle'; maxW ? g.fillText(s, x, y, maxW) : g.fillText(s, x, y); }
function V(s, x, y, size, c, font = GO, gap = 1.08, wt = 700) { [...s].forEach((ch, i) => T(ch, x, y + i * size * gap, size, c, font, 'center', wt)); }
// 褪色、剥落
function wear(w, h, amt = 1, col = 'rgba(240,246,244,') {
  for (let i = 0; i < 90 * amt; i++) { const s = R.r(2, 26); g.fillStyle = col + R.r(0.04, 0.28) + ')'; g.beginPath(); g.ellipse(R.r(w), R.r(h), s, s * R.r(0.2, 0.8), R.r(3), 0, 7); g.fill(); }
  for (let i = 0; i < 26 * amt; i++) { g.strokeStyle = col + R.r(0.1, 0.4) + ')'; g.lineWidth = R.r(0.6, 2.5); const x = R.r(w), y = R.r(h); g.beginPath(); g.moveTo(x, y); g.lineTo(x + R.s(50), y + R.s(18)); g.stroke(); }
}
function rustEdge(w, h, n = 20) {
  for (let i = 0; i < n; i++) {
    const side = R.i(3); const x = side === 0 ? R.r(w) : side === 1 ? 0 : w, y = side === 0 ? (R.chance(0.7) ? 0 : h) : R.r(h);
    const s = R.r(6, 26); const q = g.createRadialGradient(x, y, 1, x, y, s); q.addColorStop(0, 'rgba(150,84,48,.75)'); q.addColorStop(0.6, 'rgba(176,112,70,.45)'); q.addColorStop(1, 'rgba(176,112,70,0)');
    g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s);
    if (y < h * 0.4) { g.fillStyle = 'rgba(160,96,60,.22)'; g.fillRect(x - 2, y, R.r(2, 6), R.r(20, h * 0.5)); }
  }
}
const wavy = (y, amp, w, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let x = 0; x <= w; x += 6) g.lineTo(x, y + Math.sin(x * 0.03 + y) * amp); g.stroke(); };

add('white', 32, 32, (g, w, h) => fill('#ffffff', -4, -4, w + 8, h + 8));
// —— 告示牌：港名 + 注意落水 ——
add('sign', 760, 520, (g, w, h) => {
  fill('#f2f0e4', 0, 0, w, h); fill('#4d8f98', 0, 0, w, 170);
  T('日照雨漁港', w / 2, 78, 104, '#f6f7ee', GO, 'center', 700, w - 60); T('SOBAE  FISHING  PORT', w / 2, 146, 26, '#dbeeea', GO);
  g.fillStyle = '#e9bf3c'; g.beginPath(); g.moveTo(120, 214); g.lineTo(216, 380); g.lineTo(24, 380); g.closePath(); g.fill(); g.lineWidth = 10; g.strokeStyle = '#3c4a4c'; g.stroke();
  g.strokeStyle = '#3c4a4c'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.arc(112, 278, 12, 0, 7); g.stroke(); g.beginPath(); g.moveTo(112, 292); g.lineTo(128, 326); g.lineTo(156, 318); g.moveTo(128, 326); g.lineTo(108, 350); g.stroke(); wavy(362, 5, 0, '#3c4a4c', 6);
  g.beginPath(); for (let x = 60; x <= 180; x += 4) g.lineTo(x, 364 + Math.sin(x * 0.18) * 5); g.stroke();
  T('注意落水', 480, 292, 122, '#c4503c', GO, 'center', 700, 480);
  T('雨の日は足元にご注意ください', 480, 382, 32, '#5c6c6c', GO, 'center', 700, 480);
  fill('#c9d3cb', 30, 424, w - 60, 4); T('日照雨漁業協同組合', w / 2, 468, 38, '#5c7676', GO);
  wear(w, h, 1.5); rustEdge(w, h, 26);
});
add('sign2', 300, 420, (g, w, h) => { fill('#f3ead2', 0, 0, w, h); fill('#d6a63a', 0, 0, w, 84); T('注 意', w / 2, 44, 58, '#3b4446'); V('転落危険', 214, 140, 60, '#bb4a38'); V('立入注意', 116, 140, 48, '#46585a'); T('港務所', 60, 380, 26, '#65767a'); wear(w, h, 1); rustEdge(w, h, 14); });
add('chalk', 300, 864, (g, w, h) => { fill('#000', -4, -4, w + 8, h + 8); g.lineCap = 'round'; const L = (f) => { for (let k = 0; k < 3; k++) { g.lineWidth = 11 - k * 2; g.strokeStyle = 'rgba(255,255,255,.62)'; g.save(); g.translate(R.s(2.2), R.s(2.2)); g.beginPath(); f(); g.stroke(); g.restore(); } }; const c = (x, y, r) => L(() => g.arc(x, y, r, 0, 6.4)); c(150, 800, 50); c(150, 690, 50); c(95, 585, 50); c(205, 585, 50); c(150, 480, 50); c(95, 375, 50); c(205, 375, 50); c(150, 270, 50); T('1', 150, 802, 56, '#fff', KAI); T('2', 150, 692, 56, '#fff', KAI); T('3', 95, 587, 56, '#fff', KAI); T('4', 205, 587, 56, '#fff', KAI); T('5', 150, 482, 56, '#fff', KAI); T('6', 95, 377, 56, '#fff', KAI); T('7', 205, 377, 56, '#fff', KAI); T('8', 150, 272, 56, '#fff', KAI); L(() => { g.ellipse(140, 120, 78, 40, 0, 0, 6.4); g.moveTo(216, 120); g.lineTo(262, 86); g.lineTo(256, 154); g.lineTo(216, 120); g.moveTo(98, 112); g.arc(94, 112, 4, 0, 6.4); g.moveTo(120, 90); g.quadraticCurveTo(136, 120, 120, 150); }); });
// —— 仓库招牌 ——
add('coop', 1180, 150, (g, w, h) => { fill('#e9efe9', 0, 0, w, h); fill('#5a9aa3', 0, h - 18, w, 18); T('日照雨漁業協同組合', 420, 66, 82, '#38646e', GO, 'center', 700, 760); T('荷捌所', 1000, 66, 82, '#c0604a', GO); wear(w, h, 1.6); rustEdge(w, h, 26); });
add('waiting', 560, 130, (g, w, h) => { fill('#4f8d97', 0, 0, w, h); T('のりば', 130, 66, 62, '#f7f6ea'); fill('#f7f6ea', 252, 24, 4, h - 48); T('候船室', 410, 66, 76, '#f7f6ea'); wear(w, h, 1); rustEdge(w, h, 12); });
// —— 拍卖黑板 ——
add('board', 860, 560, (g, w, h) => {
  fill('#3f6660', 0, 0, w, h); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(214,232,222,${R.r(0.02, 0.08)})`; g.lineWidth = R.r(10, 50); g.beginPath(); const x = R.r(w), y = R.r(h); g.moveTo(x, y); g.lineTo(x + R.s(260), y + R.s(80)); g.stroke(); }
  const ck = '#f2f4e6'; T('本日のせり値', 250, 58, 60, ck, KAI, 'center', 600); T('七月十八日（金） 日照り雨', 640, 60, 32, '#f0dc9a', KAI, 'center', 600);
  wavy(100, 2, w - 20, 'rgba(240,244,230,.75)', 4);
  const rows = [['真あじ', '三二箱', '８２０円'], ['さ ば', '十八箱', '４５０円'], ['するめいか', '二四箱', '１,１００円'], ['かさご', '六 箱', '１,６８０円'], ['さざえ', '九 籠', '１,３５０円'], ['太刀魚', '四 箱', '２,２００円']];
  rows.forEach((r, i) => { const y = 146 + i * 60; T(r[0], 40, y, 44, ck, KAI, 'left', 600); T(r[1], 360, y, 38, '#bfe0dc', KAI, 'left', 600); T(r[2], 800, y, 44, i === 2 ? '#f4c9a6' : ck, KAI, 'right', 600); g.strokeStyle = 'rgba(230,240,226,.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(30, y + 30); g.lineTo(w - 40, y + 30); g.stroke(); });
  T('あす 朝 五時より ／ 氷は各自', 420, 524, 34, '#f0dc9a', KAI, 'center', 600);
  g.strokeStyle = '#f2f4e6'; g.lineWidth = 3; g.beginPath(); g.ellipse(792, 508, 34, 15, 0, 0, 7); g.moveTo(822, 508); g.lineTo(846, 492); g.lineTo(846, 524); g.closePath(); g.stroke(); g.beginPath(); g.arc(772, 504, 2, 0, 7); g.stroke();
});
// —— 时刻表 ——
add('timetable', 520, 680, (g, w, h) => {
  fill('#efe8d3', 0, 0, w, h); fill('#6fa3a8', 0, 0, w, 96); T('航 班 时 刻 表', w / 2, 50, 54, '#f8f5e8'); T('日照雨港  ⇄  沖ノ小島', w / 2, 128, 30, '#6b7370');
  const rows = [['便', '发 船', '到 港', '备 注'], ['１', '6:40', '7:15', '通学'], ['２', '8:05', '8:40', ''], ['３', '10:30', '11:05', '周末'], ['４', '13:20', '13:55', ''], ['５', '15:45', '16:20', '放学'], ['６', '17:10', '17:45', ''], ['７', '18:55', '19:30', '末班']];
  rows.forEach((r, i) => { const y = 180 + i * 54; if (i % 2) fill('rgba(140,178,176,.22)', 20, y - 27, w - 40, 54); r.forEach((s, j) => T(s, [54, 170, 300, 430][j], y, i ? 34 : 28, i === 5 ? '#b65a48' : i ? '#566466' : '#8a7c62')); });
  g.strokeStyle = 'rgba(100,120,120,.55)'; g.lineWidth = 2; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(20, 153 + i * 54); g.lineTo(w - 20, 153 + i * 54); g.stroke(); } for (const x of [20, 92, 238, 366, w - 20]) { g.beginPath(); g.moveTo(x, 153); g.lineTo(x, 585); g.stroke(); }
  T('风浪大时停航。请勿奔跑。', w / 2, 626, 27, '#7d8078'); fill('rgba(250,246,230,.35)', 0, 0, w, h); wear(w, h, 1.4, 'rgba(250,244,226,');
  g.fillStyle = 'rgba(190,160,110,.18)'; g.fillRect(0, h * 0.75, w, h * 0.25);
});
// —— 海报、日历 ——
add('poster', 360, 500, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#3e6f8c'); q.addColorStop(0.6, '#7fb7bd'); q.addColorStop(1, '#e6d9b8'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (const [x, y, r, c] of [[110, 130, 80, '#ffe9b0'], [250, 200, 60, '#ffc8b0'], [220, 90, 44, '#d8f2ea']]) for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; for (let k = 0.3; k <= 1; k += 0.23) { g.fillStyle = c; g.beginPath(); g.arc(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, 1.5 + k * 3, 0, 7); g.fill(); } } g.fillStyle = '#33566a'; g.beginPath(); g.moveTo(0, 380); g.quadraticCurveTo(100, 340, 200, 378); g.quadraticCurveTo(290, 350, w, 384); g.lineTo(w, 420); g.lineTo(0, 420); g.fill(); T('港の花火大会', w / 2, 318, 48, '#fff7dc'); T('8月9日  夜7時半', w / 2, 460, 36, '#5e6a5c'); fill('rgba(245,244,230,.24)', 0, 0, w, h); wear(w, h, 0.8); });
add('calendar', 240, 320, (g, w, h) => { fill('#f7f4e8', 0, 0, w, h); fill('#78b0b2', 0, 0, w, 120); g.fillStyle = '#eef4ea'; g.beginPath(); g.moveTo(30, 100); g.lineTo(100, 40); g.lineTo(130, 70); g.lineTo(170, 30); g.lineTo(220, 100); g.fill(); T('７', 40, 146, 40, '#5d7373'); for (let i = 0; i < 31; i++) { const c = (i + 2) % 7, r = Math.floor((i + 2) / 7); T(String(i + 1), 28 + c * 31, 182 + r * 27, 18, c === 0 ? '#c0604a' : '#5f6d6c'); } g.strokeStyle = '#c0503c'; g.lineWidth = 3; g.beginPath(); g.arc(28 + ((17 + 2) % 7) * 31, 182 + 2 * 27, 14, 0, 7); g.stroke(); });
add('notice', 220, 300, (g, w, h) => { fill('#f6f1df', 0, 0, w, h); T('お知らせ', w / 2, 34, 34, '#4f6f74'); for (let i = 0; i < 8; i++) fill('rgba(96,112,112,.55)', 24, 74 + i * 24, R.r(110, 172), 5); g.strokeStyle = '#c0503c'; g.lineWidth = 4; g.strokeRect(150, 246, 40, 40); T('組', 170, 267, 26, '#c0503c'); });
// —— 自动贩卖机 ——
add('vend', 520, 860, (g, w, h) => {
  fill('#f4faf8', 0, 0, w, h); fill('#5fb0b6', 0, 0, w, 92); T('つめた〜い', 160, 48, 46, '#ffffff', ROUND); T('そばえ', 410, 48, 54, '#fff4cc', ROUND);
  const cols = ['#e2735a', '#3f8fa8', '#f0c04e', '#6fb07c', '#f4f0e4', '#c65b4a', '#77b9cf', '#e9a24a', '#4d6f8c', '#efe2b0'];
  for (let r = 0; r < 3; r++) { fill('#dceeee', 20, 110 + r * 170, w - 40, 156); for (let i = 0; i < 7; i++) { const x = 34 + i * 66, y = 124 + r * 170; const c = cols[(i * 3 + r * 4) % 10]; const bot = (i + r) % 3 === 0; g.fillStyle = c; if (bot) { g.beginPath(); g.roundRect(x + 14, y, 24, 20, 4); g.fill(); g.beginPath(); g.roundRect(x + 6, y + 18, 40, 82, 10); g.fill(); } else { g.beginPath(); g.roundRect(x + 5, y + 16, 42, 84, 7); g.fill(); } fill('rgba(255,255,255,.75)', x + 12, y + 46, 28, 26); fill('rgba(255,255,255,.4)', x + 11, y + 22, 6, 72); fill('#fffef4', x + 4, y + 106, 44, 18); T(['130', '150', '110'][r], x + 26, y + 116, 15, '#b04c3c'); fill(r === 1 && i > 4 ? '#d2553f' : '#58b58c', x + 14, y + 128, 24, 9); } }
  fill('#dfe9e8', 0, 620, w, h - 620); fill('#8fa6a8', 340, 650, 140, 110); fill('#6d8487', 356, 668, 108, 18); T('コイン', 410, 716, 26, '#f2f6f4'); g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(440, 742, 9, 0, 7); g.fill(); fill('#55696c', 40, 676, 260, 92); fill('#3d5053', 52, 688, 236, 66); fill('#7fc0c4', 40, 780, 260, 12); T('故障の際は組合まで', 410, 800, 20, '#6b7d7e'); rustEdge(w, h, 16);
});
add('vendside', 260, 700, (g, w, h) => { fill('#5fb0b6', 0, 0, w, h); g.fillStyle = '#74c0c4'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(R.r(w), R.r(h), R.r(30, 90), 0, 7); g.fill(); } V('ひとやすみ', w / 2, 130, 92, '#f6fbf4', ROUND, 1.16); wear(w, h, 1); rustEdge(w, h, 22); });
// —— 船名 ——
const nm = (k, s, c = '#33626e') => add(k, 920, 220, (g, w, h) => { fill('#ffffff', 0, 0, w, h); T(s, w / 2, 116, 164, c, KAI, 'center', 700, 880); });
nm('nameA', '第三 凪丸'); nm('nameB', 'シーガル号', '#2f6f86'); nm('nameC', '日照雨丸'); nm('nameD', 'こつぶ', '#b5604c');
const reg = (k, s) => add(k, 630, 105, (g, w, h) => { fill('#ffffff', 0, 0, w, h); T(s, w / 2, 56, 81, '#46606a', GO, 'center', 700, 600); });
reg('regA', 'SB3-1207'); reg('regB', '第 264-0815'); reg('regC', 'SB3-0718'); reg('regD', 'SB3-33');
// —— 海图、潮汐表 ——
add('chart', 560, 420, (g, w, h) => {
  fill('#dcebe6', 0, 0, w, h); g.fillStyle = '#f1e6c2'; g.beginPath(); g.moveTo(0, 0); g.lineTo(210, 0); g.bezierCurveTo(180, 90, 250, 120, 200, 190); g.bezierCurveTo(150, 240, 190, 300, 90, 340); g.lineTo(0, 380); g.fill(); g.strokeStyle = '#8a7a56'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#f1e6c2'; g.beginPath(); g.ellipse(430, 130, 50, 30, 0.4, 0, 7); g.fill(); g.stroke();
  for (let k = 1; k < 5; k++) { g.strokeStyle = `rgba(80,140,156,${0.65 - k * 0.1})`; g.lineWidth = 2; g.beginPath(); g.moveTo(210 + k * 24, 0); g.bezierCurveTo(180 + k * 26, 90, 250 + k * 28, 120, 200 + k * 30, 190); g.bezierCurveTo(150 + k * 32, 250, 190 + k * 30, 310, 90 + k * 44, 420); g.stroke(); }
  for (let i = 0; i < 46; i++) T(String(3 + R.i(48)), R.r(250, w - 14), R.r(12, h - 12), 15, '#5d7f88'); g.strokeStyle = 'rgba(70,110,120,.35)'; g.lineWidth = 1; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * 96, 0); g.lineTo(i * 96, h); g.moveTo(0, i * 74); g.lineTo(w, i * 74); g.stroke(); }
  g.save(); g.translate(330, 320); g.strokeStyle = '#a56b7c'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 54, 0, 7); g.arc(0, 0, 44, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -58); g.lineTo(8, 0); g.lineTo(-8, 0); g.closePath(); g.fillStyle = i % 2 ? 'rgba(165,107,124,.3)' : 'rgba(165,107,124,.75)'; g.fill(); } g.restore();
  g.strokeStyle = '#c5503c'; g.lineWidth = 4; g.setLineDash([12, 8]); g.beginPath(); g.moveTo(206, 180); g.lineTo(320, 210); g.lineTo(420, 180); g.lineTo(520, 260); g.stroke(); g.setLineDash([]); g.fillStyle = '#c5503c'; g.beginPath(); g.arc(520, 260, 7, 0, 7); g.fill();
  T('日照雨港 及 附近', 110, 30, 24, '#6d6248'); T('漁場', 508, 288, 20, '#c5503c');
});
add('tide', 280, 400, (g, w, h) => { fill('#fbf8ec', 0, 0, w, h); T('潮 汐 表', w / 2, 34, 40, '#3e6f7a'); g.strokeStyle = '#4a98a6'; g.lineWidth = 4; g.beginPath(); for (let x = 20; x <= w - 20; x += 4) g.lineTo(x, 116 + Math.sin(x * 0.045) * 36); g.stroke(); for (let i = 0; i < 9; i++) { const y = 180 + i * 23; if (i % 2) fill('#dcebe8', 14, y - 11, w - 28, 22); T(`${14 + i}`, 34, y, 18, i === 4 ? '#c5503c' : '#5b6b6c'); T(`${3 + (i % 5)}:${10 + i * 4}`, 104, y, 18, '#5b6b6c'); T(`${9 + (i % 4)}:${12 + i * 3}`, 178, y, 18, '#5b6b6c'); T(`${(1.2 + i * 0.07).toFixed(1)}m`, 242, y, 18, '#5b6b6c'); } });
// —— 仪表屏 ——
add('radar', 300, 260, (g, w, h) => { fill('#123c3c', 0, 0, w, h); g.save(); g.translate(w / 2 - 20, h / 2); g.strokeStyle = '#4fd6a8'; g.lineWidth = 2.5; for (const r of [30, 62, 94, 118]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(-120, 0); g.lineTo(120, 0); g.moveTo(0, -120); g.lineTo(0, 120); g.stroke(); g.fillStyle = '#ffe27a'; g.beginPath(); g.moveTo(-110, -30); g.quadraticCurveTo(-70, -60, -60, -110); g.lineTo(-90, -90); g.fill(); for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(R.s(95), R.s(95), R.r(2, 5), 0, 7); g.fill(); } g.restore(); T('0.5NM', 262, 24, 18, '#9af0cf'); T('HDG 082', 258, 236, 16, '#9af0cf'); });
add('sonar', 300, 260, (g, w, h) => { fill('#12365c', 0, 0, w, h); for (let x = 0; x < w; x += 3) { const b = 180 + Math.sin(x * 0.03) * 18 + R.s(4); fill('#e0663c', x, b, 3, 12); fill('#f2c24a', x, b + 12, 3, 12); fill('#4ba46a', x, b + 24, 3, h); if (R.chance(0.6)) fill('#3b7ea8', x, R.r(6, 24), 3, R.r(3, 12)); } for (let i = 0; i < 9; i++) { const x = R.r(20, 270), y = R.r(70, 150); g.strokeStyle = R.pick(['#f2c24a', '#e0663c', '#7fd6c0']); g.lineWidth = 6; g.beginPath(); g.arc(x, y + 14, 16, 3.6, 5.8); g.stroke(); } T('4.2m', 46, 30, 32, '#ffffff'); T('18.6℃', 244, 28, 26, '#d8f2f0'); });
add('gps', 260, 180, (g, w, h) => { fill('#0f3340', 0, 0, w, h); T('34°18.2′N', w / 2, 46, 34, '#8df0d0'); T('136°52.7′E', w / 2, 92, 34, '#8df0d0'); T('0.0 kt  七月', w / 2, 142, 28, '#f6da86'); });
add('gauge', 128, 128, (g, w, h) => { fill('#dfe6e2', 0, 0, w, h); g.fillStyle = '#fbfaf0'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.lineWidth = 6; g.strokeStyle = '#51666a'; g.stroke(); for (let i = 0; i < 11; i++) { const a = 2.4 + i * 0.45; g.lineWidth = 3; g.beginPath(); g.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); g.lineTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40); g.stroke(); } g.strokeStyle = '#c5503c'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(38, 36); g.stroke(); });
// —— 护身符、照片 ——
const omam = (k, c, s) => add(k, 120, 190, (g, w, h) => { fill(c, 0, 0, w, h); g.strokeStyle = '#f0d58a'; g.lineWidth = 5; g.strokeRect(8, 30, w - 16, h - 40); g.beginPath(); g.moveTo(30, 0); g.lineTo(60, 26); g.lineTo(90, 0); g.stroke(); V(s, 60, 62, 34, '#fbeec2', MING, 1.05, 800); });
omam('omamori', '#b8433c', '海上安全'); omam('omamori2', '#3c7f8f', '大漁御守');
const photo = (k, sky, sea, fish, n) => add(k, 220, 180, (g, w, h) => { fill('#fbfaf2', 0, 0, w, h); fill(sky, 12, 12, w - 24, 90); fill(sea, 12, 84, w - 24, 62); for (let i = 0; i < n; i++) { const y = 70 + i * 30, x = 110 + i * 10; g.fillStyle = fish; g.beginPath(); g.ellipse(x, y, 62 - i * 8, 17, -0.08, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + 50, y - 4); g.lineTo(x + 84, y - 24); g.lineTo(x + 78, y + 14); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x - 4, y + 7, 46 - i * 8, 6, -0.08, 0, 7); g.fill(); g.fillStyle = '#26383c'; g.beginPath(); g.arc(x - 42 + i * 8, y - 4, 3.6, 0, 7); g.fill(); } T(k === 'photoA' ? '鰤 9.2kg！' : k === 'photoB' ? '真鯛 祝' : '夏・アジ', w / 2, 163, 18, '#6c7776', KAI); });
photo('photoA', '#a8d8de', '#5fa8b4', '#5d8598', 1); photo('photoB', '#f2dcc0', '#79b6b8', '#d8836e', 1); photo('photoC', '#bfe4e2', '#6fb3b4', '#8fa9a4', 2);
// —— 钟、收音机、磅秤 ——
add('clock', 256, 256, (g, w, h) => { fill('#f8f6ea', 0, 0, w, h); for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283; g.strokeStyle = '#4a5c60'; g.lineWidth = i % 5 ? 2 : 6; g.beginPath(); g.moveTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116); g.lineTo(128 + Math.cos(a) * (i % 5 ? 109 : 100), 128 + Math.sin(a) * (i % 5 ? 109 : 100)); g.stroke(); } for (let i = 1; i <= 12; i++) { const a = i / 12 * 6.283 - 1.5708; T(String(i), 128 + Math.cos(a) * 82, 128 + Math.sin(a) * 82, 28, '#4a5c60'); } T('SEIUN', 128, 172, 14, '#8a9694'); });
add('radio', 300, 90, (g, w, h) => { fill('#f3e3b4', 0, 0, w, h); g.strokeStyle = '#7a5c3c'; g.lineWidth = 2; for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(16 + i * 6.8, 40); g.lineTo(16 + i * 6.8, i % 5 ? 52 : 62); g.stroke(); } ['54', '6', '7', '8', '10', '12', '14', '16'].forEach((s, i) => T(s, 24 + i * 36, 24, 18, '#7a5c3c')); fill('#c5503c', 128, 10, 4, 70); T('MW  そばえ放送', 210, 76, 15, '#8f6f4c'); });
add('scale', 256, 256, (g, w, h) => { fill('#f4f6f0', 0, 0, w, h); for (let i = 0; i <= 100; i++) { const a = 2.2 + i / 100 * 5.0; g.strokeStyle = '#42585c'; g.lineWidth = i % 10 ? 1.5 : 4; g.beginPath(); g.moveTo(128 + Math.cos(a) * 116, 128 + Math.sin(a) * 116); g.lineTo(128 + Math.cos(a) * (i % 10 ? 106 : 94), 128 + Math.sin(a) * (i % 10 ? 106 : 94)); g.stroke(); if (i % 20 === 0) T(String(i), 128 + Math.cos(a) * 76, 128 + Math.sin(a) * 76, 22, '#42585c'); } T('kg', 128, 190, 30, '#42585c'); g.strokeStyle = '#c5503c'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(2.2) * 96, 128 + Math.sin(2.2) * 96); g.stroke(); });
// —— 编号与印字（透明底用颜色键：粉底不画） ——
const num = (k, s, bg, fg, w = 260, h = 200, sz = 150) => add(k, w, h, (g) => { fill(bg, 0, 0, w, h); T(s, w / 2, h / 2 + 6, sz, fg, GO, 'center', 800, w - 14); wear(w, h, 1.2, bg === '#f2f4ee' ? 'rgba(242,244,238,' : 'rgba(236,160,130,'); });
num('n07', '07', '#d9694a', '#f6ede0'); num('n12', '12', '#d9694a', '#f6ede0'); num('n03', '03', '#e0b44a', '#46585a');
num('crate', '日照雨漁協', '#f2f4ee', '#4c8d9a', 420, 100, 70); num('crateB', '日照雨漁協', '#4d8fb4', '#e8f2f0', 420, 100, 70);
add('lhplate', 260, 160, (g, w, h) => { fill('#f3f1e4', 0, 0, w, h); T('日照雨港', w / 2, 46, 48, '#4a5c60', MING, 'center', 800); T('防波堤灯台', w / 2, 98, 36, '#4a5c60', MING); T('昭和四十三年', w / 2, 138, 22, '#7a8684', MING); wear(w, h, 0.5); });
add('brass', 900, 180, (g, w, h) => { const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#d6b064'); q.addColorStop(0.35, '#f3dca0'); q.addColorStop(0.6, '#cfa658'); q.addColorStop(1, '#e8c987'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = '#8c6a34'; g.lineWidth = 4; g.strokeRect(12, 12, w - 24, h - 24); T('太陽雨の小漁港', w / 2, 74, 78, '#6b4e26', MING, 'center', 800); T('SUNSHOWER  AT  SOBAE  HARBOR   1 : 100', w / 2, 140, 25, '#7d5e32', GO); });
add('slipmark', 420, 200, (g, w, h) => { fill('#c9d2d0', 0, 0, w, h); T('船 揚 場', w / 2, 100, 96, '#f4f6f0'); wear(w, h, 2.4, 'rgba(201,210,208,'); });
add('stopmark', 420, 160, (g, w, h) => { fill('#c9d2d0', 0, 0, w, h); T('駐車禁止', w / 2, 82, 84, '#e6c25a'); wear(w, h, 2.8, 'rgba(201,210,208,'); });
add('flagA', 420, 280, (g, w, h) => { fill('#f3f6f0', 0, 0, w, h); fill('#d85f48', 0, 0, w, 60); fill('#4a98ac', 0, h - 60, w, 60); g.fillStyle = '#f0c050'; g.beginPath(); g.arc(210, 140, 66, 0, 7); g.fill(); T('大漁', 210, 142, 92, '#b8433c', KAI, 'center', 800); });
add('flagB', 300, 200, (g, w, h) => { fill('#4a98ac', 0, 0, w, h); T('港', w / 2, h / 2, 130, '#f6f7ee', KAI, 'center', 800); });
add('flagC', 300, 200, (g, w, h) => { fill('#f4f2e6', 0, 0, w, h); g.fillStyle = '#d85f48'; g.beginPath(); g.arc(150, 100, 54, 0, 7); g.fill(); });
add('sticker', 200, 120, (g, w, h) => { fill('#f0c85a', 0, 0, w, h); T('吹奏楽部', w / 2, 46, 40, '#3c5a62', ROUND); T('Euphonium', w / 2, 90, 26, '#3c5a62', GO); });
add('sticker2', 140, 140, (g, w, h) => { fill('#c9d1d3', 0, 0, w, h); g.fillStyle = '#e58a72'; g.beginPath(); g.arc(70, 70, 60, 0, 7); g.fill(); T('♪', 70, 74, 84, '#fff6ea'); });
add('tag', 160, 80, (g, w, h) => { fill('#fbf8ea', 0, 0, w, h); T('３年２組', w / 2, 42, 32, '#4d666c', KAI); });
add('icebox', 380, 120, (g, w, h) => { fill('#e9f2f2', 0, 0, w, h); T('冷 凍', 110, 62, 62, '#4a90a4'); T('−20℃', 280, 62, 50, '#4a90a4'); });
add('nosmoke', 160, 200, (g, w, h) => { fill('#f6f4ea', 0, 0, w, h); g.strokeStyle = '#c5503c'; g.lineWidth = 12; g.beginPath(); g.arc(80, 76, 52, 0, 7); g.moveTo(44, 40); g.lineTo(116, 112); g.stroke(); fill('#54666a', 42, 70, 64, 12); T('火気厳禁', 80, 168, 32, '#c5503c'); });
add('stamp', 360, 120, (g, w, h) => { fill('#f3f1e6', 0, 0, w, h); T('← 沖ノ小島 行き', w / 2, 60, 42, '#4f8d97'); wear(w, h, 0.8); });
add('books', 300, 160, (g, w, h) => { const cs = ['#c96b55', '#5d9aa2', '#e4c46a', '#7f9f78', '#46707e', '#d99a7c', '#efe6cf', '#8a6d86']; let x = 0, i = 0; while (x < w) { const bw = R.r(18, 34); fill(cs[i++ % 8], x, R.r(0, 18), bw - 2, h); fill('rgba(255,255,255,.6)', x + 5, 50, bw - 12, 34); x += bw; } });

export const atlasTex = new THREE.CanvasTexture(cv);
atlasTex.colorSpace = THREE.NoColorSpace; atlasTex.anisotropy = 8; atlasTex.generateMipmaps = true; atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
export const atlasCanvas = cv;
