// 测绘 / 光学界面的线稿零件（Canvas2D）。线宽三档：发丝 1、细 1.5、主 2.5。
import { mono } from '../core/type.js';
import { TAU } from '../core/time.js';
export const ln = (c, x0, y0, x1, y1, w = 1, col) => { if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
export const ring = (c, x, y, r, w = 1, col, a0 = 0, a1 = TAU) => { if (r <= 0) return; if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); };
export const dot = (c, x, y, r, col) => { if (r <= 0) return; if (col) c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
export const poly = (c, pts, close = false) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath(); };
/** 十字准线：gap 中心留空，r 臂长 */
export function cross(c, x, y, r = 14, gap = 0, w = 1, col) { if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x - gap, y); c.moveTo(x + gap, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y - gap); c.moveTo(x, y + gap); c.lineTo(x, y + r); c.stroke(); }
/** 套准标：圆 + 十字 */
export function reg(c, x, y, r = 9, w = 1, col) { ring(c, x, y, r * .62, w, col); cross(c, x, y, r, 0, w, col); }
/** 四角框 */
export function corners(c, x, y, w, h, len = 18, lw = 1.5, col) { if (col) c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (const [X, Y, a, b] of [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]]) { c.moveTo(X + a * len, Y); c.lineTo(X, Y); c.lineTo(X, Y + b * len); } c.stroke(); }
/** 直尺：沿 dir('h'|'v') 从 (x,y) 起 len 长；step 小格，major 每几格一长线；off 滑动量(px)；label:(n)=>字；side ±1 刻线朝向 */
export function ruler(c, { x, y, len, dir = 'h', step = 12, major = 10, mid = 5, off = 0, s = 6, l = 16, side = 1, w = 1, col, label, size = 11, lcol, base = false }) {
  if (col) c.strokeStyle = col; c.lineWidth = w; const n0 = Math.ceil(off / step), n1 = Math.floor((off + len) / step); c.beginPath();
  for (let n = n0; n <= n1; n++) { const p = n * step - off, m = ((n % major) + major) % major, L = (m === 0 ? l : m === mid ? (s + l) / 2 : s) * side; if (dir === 'h') { c.moveTo(x + p, y); c.lineTo(x + p, y + L); } else { c.moveTo(x, y + p); c.lineTo(x + L, y + p); } }
  if (base) { c.moveTo(x, y); dir === 'h' ? c.lineTo(x + len, y) : c.lineTo(x, y + len); } c.stroke();
  if (label) for (let n = n0; n <= n1; n++) if (((n % major) + major) % major === 0) { const p = n * step - off, s_ = label(n); if (s_ == null) continue; if (dir === 'h') mono(c, s_, x + p, y + (l + 5) * side + (side > 0 ? size * .8 : 0), { size, align: 'c', color: lcol || col }); else mono(c, s_, x + (l + 6) * side, y + p + size * .36, { size, align: side > 0 ? 'l' : 'r', color: lcol || col }); }
}
/** 圆周刻度 */
export function ticks(c, x, y, r, { n = 72, major = 6, s = 6, l = 14, w = 1, col, a0 = 0, inn = true, from = 0, to = TAU } = {}) { if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * TAU; if (a < from || a > to) continue; const L = (i % major ? s : l) * (inn ? -1 : 1), A = a + a0; c.moveTo(x + Math.cos(A) * r, y + Math.sin(A) * r); c.lineTo(x + Math.cos(A) * (r + L), y + Math.sin(A) * (r + L)); } c.stroke(); }
/** 点阵十字网格 */
export function crossGrid(c, x0, y0, x1, y1, g = 120, r = 4, w = 1, col) { if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let y = y0; y <= y1; y += g) for (let x = x0; x <= x1; x += g) { c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); } c.stroke(); }
export function grid(c, x0, y0, x1, y1, g = 40, w = 1, col) { if (col) c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let x = x0; x <= x1 + .1; x += g) { c.moveTo(x, y0); c.lineTo(x, y1); } for (let y = y0; y <= y1 + .1; y += g) { c.moveTo(x0, y); c.lineTo(x1, y); } c.stroke(); }
/** 斜线填充（在当前 clip 内） */
export function hatch(c, x, y, w, h, gap = 10, ang = -Math.PI / 4, lw = 1, col) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); if (col) c.strokeStyle = col; c.lineWidth = lw; c.translate(x + w / 2, y + h / 2); c.rotate(ang); const R = Math.hypot(w, h) / 2; c.beginPath(); for (let q = -R; q <= R; q += gap) { c.moveTo(-R, q); c.lineTo(R, q); } c.stroke(); c.restore(); }
/** 引线标注：点 → 折线 → 文字 */
export function leader(c, x, y, dx, dy, len, s, { col = '#8d99a1', size = 12, k = 1, w = 1 } = {}) { const X = x + dx * k, Y = y + dy * k; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); if (k >= 1) c.lineTo(X + Math.sign(dx || 1) * len, Y); c.stroke(); dot(c, x, y, 2.2, col); if (k >= 1 && s) mono(c, s, X + Math.sign(dx || 1) * (len + 6), Y + size * .36, { size, color: col, align: dx < 0 ? 'r' : 'l' }); }
