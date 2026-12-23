// 标牌系统：圆角白底板 + 天蓝/柠檬黄色块 + 像素图标 + 编号 + 点阵汉字。全部用 0.125m 小体素。
import fs from 'node:fs';
import { M } from '../shared/palette.js';
import { ICONS, logoAt } from '../shared/icons.js';
const GL = JSON.parse(fs.readFileSync(new URL('./glyphs.json', import.meta.url)));
export const glyph = k => { const r = GL[k]; if (!r) throw new Error('缺少字模 ' + k); return { w: Math.max(...r.map(s => s.length)), h: r.length, get: (x, y) => r[y]?.[x] === '#' }; };
const DIR = { S: [[1, 0, 0], [0, 0, 1]], N: [[-1, 0, 0], [0, 0, -1]], E: [[0, 0, -1], [1, 0, 0]], W: [[0, 0, 1], [-1, 0, 0]] };
export const NAMES = { 1: ['gate', '入口'], 2: ['wave', '造浪池'], 3: ['river', '漂流河'], 4: ['tower', '晴空塔'], 5: ['speed', '垂直高速'], 6: ['loop', '回环滑道'], 7: ['helix', '双螺旋'], 8: ['race', '彩虹竞速'], 9: ['leaf', '山林滑道'], 10: ['funnel', '巨型漏斗'], 11: ['bowl', '巨碗'], 12: ['uboard', 'U型滑板'], 13: ['star', '黑洞管道'], 14: ['family', '家庭筏'], 15: ['twin', '亲子管道'], 16: ['bumps', '短波浪'], 17: ['coaster', '水上过山车'], 18: ['surf', '冲浪模拟器'], 19: ['castle', '戏水城堡'], 20: ['lily', '浮板跳跳'], 21: ['spa', '温泉'], 22: ['cabana', '私人凉亭'], 23: ['food', '美食街'] };
// 牌面坐标：o 为左上角（米），face 为朝向；px 为像素对应的小体素数
export class Board {
  constructor(g, o, face, px = 1) { this.g = g; const [u, n] = DIR[face]; this.u = u; this.n = n; this.px = px; const s = v => Math.round(v / g.vs); this.b = [s(o[0]) + (u[0] < 0 || n[0] < 0 ? -1 : 0), s(o[1]) - 1, s(o[2]) + (u[2] < 0 || n[2] < 0 ? -1 : 0)]; }
  put(x, y, t, m) { const p = this.px; for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) { const X = x * p + i; this.g.set(this.b[0] + this.u[0] * X + this.n[0] * t, this.b[1] - y * p - j, this.b[2] + this.u[2] * X + this.n[2] * t, m); } return this; }
  rect(x, y, w, h, m, { r = 0, t = 0, d = 1 } = {}) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = Math.max(r - 0.5 - i, i - (w - r - 0.5), 0), b = Math.max(r - 0.5 - j, j - (h - r - 0.5), 0); if (r && Math.hypot(a, b) > r - 0.1) continue; for (let k = 0; k < d; k++) this.put(x + i, y + j, t + k, typeof m === 'function' ? m(i, j) : m); } return this; }
  text(key, x, y, m, { t = 1, d = 1 } = {}) { const g = glyph(key); for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.get(i, j)) for (let k = 0; k < d; k++) this.put(x + i, y + j, t + k, m); return g.w; }
  textC(key, cx, y, m, o) { const g = glyph(key); return this.text(key, Math.round(cx - g.w / 2), y, m, o); }
  num(n, x, y, m, { size = 16, t = 1, d = 1, pad = 2 } = {}) { let q = x; for (const c of String(n).padStart(pad, '0')) q += this.text(`n${size}:${c}`, q, y, m, { t, d }) + 1; return q - x - 1; }
  icon(name, x, y, a, b, { t = 1, d = 1, s = 1 } = {}) { const I = ICONS[name]; for (let j = 0; j < 16 * s; j++) for (let i = 0; i < 16 * s; i++) { const c = I[Math.floor(j / s)][Math.floor(i / s)]; if (c === '#' || c === 'o') for (let k = 0; k < d; k++) this.put(x + i, y + j, t + k, c === '#' ? a : b); } return this; }
  logo(cx, cy, R, { t = 0, d = 1 } = {}) { for (let j = -R; j < R; j++) for (let i = -R; i < R; i++) { const c = logoAt((i + 0.5) / R, (j + 0.5) / R); if (c) for (let k = 0; k < d; k++) this.put(cx + i, cy + j, t + k, M[c]); } return this; }
}
// 项目牌：图标块 + 编号（name=true 时带名称条）。返回尺寸（米）
export function projectSign(g, o, face, no, { name = false, tint = M.sky2, bg = M.white, accent = M.lemon, px = 1 } = {}) {
  const [ic, nm] = NAMES[no], B = new Board(g, o, face, px); let W = 22 + 24, H = 22, gt = null; if (name) { gt = glyph('t16:' + nm); W = Math.max(W, gt.w + 10); H = 22 + gt.h + 7; }
  B.rect(0, 0, W, H, tint, { r: 5, d: 2 }).rect(1, 1, W - 2, H - 2, bg, { r: 4, t: 2 }); B.rect(3, 3, 18, H > 22 ? 18 : 16, tint, { r: 3, t: 2, d: 1 }); B.icon(ic, 4, H > 22 ? 4 : 3, M.white, accent, { t: 3 }); const nx = 24; B.num(no, nx, H > 22 ? 4 : 3, tint, { t: 3 });
  if (name) { B.rect(3, 22, W - 6, gt.h + 4, accent, { r: 3, t: 2 }); B.textC('t16:' + nm, W / 2, 24, M.ink, { t: 3 }); } return [W * px * g.vs, H * px * g.vs];
}
export function logoRing(g, cx, cy, cz, R, face, depth = 0.5) { const n = Math.round(R / g.vs), d = Math.round(depth / g.vs), [u] = DIR[face]; const B = new Board(g, [cx - u[0] * n * g.vs, cy + n * g.vs, cz - u[2] * n * g.vs], face); B.logo(n, n, n, { d }); }
// 双面立牌
export function signPost(ctx, x, y, z, no, face = 'S', opt = {}) { const F = ctx.F, name = opt.name ?? true, [, nm] = NAMES[no], w = name ? Math.max(46, glyph('t16:' + nm).w + 10) : 46, wm = w * 0.125, u = DIR[face][0], h = opt.h ?? 5.2; const ox = x - u[0] * wm / 2, oz = z - u[2] * wm / 2; projectSign(F, [ox, y + h, oz], face, no, { name, ...opt }); for (const s of [0.18, 0.82]) { const px = ox + u[0] * wm * s, pz = oz + u[2] * wm * s; F.box(px - 0.125, y, pz - 0.125 - DIR[face][1][2] * 0.12, px + 0.125, y + h - 1, pz + 0.125 - DIR[face][1][2] * 0.12, M.white); } }
// 栏杆：沿水平线段，立柱 + 双横杆
export function rail(F, x0, z0, x1, z1, y, { h = 1, post = 1.5, m = M.white, top = M.sky, y1 = null, glass = 0 } = {}) {
  const L = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)), n = Math.round(L / 0.125); if (!n) return; const pe = Math.round(post / 0.125), H = Math.round(h / 0.125);
  for (let i = 0; i <= n; i++) { const t = i / n, x = Math.round((x0 + (x1 - x0) * t) / 0.125), z = Math.round((z0 + (z1 - z0) * t) / 0.125), yy = Math.round(((y1 === null ? y : y + (y1 - y) * t)) / 0.125); const isP = i % pe === 0 || i === n; for (let k = 0; k < H; k++) if (k === H - 1) F.set(x, yy + k, z, top); else if (isP) F.set(x, yy + k, z, m); else if (k === Math.round(H * 0.45)) F.set(x, yy + k, z, m); else if (glass && k > 0) F.set(x, yy + k, z, glass); }
}
export function railPoly(F, pts, y, o = {}) { for (let i = 0; i + 1 < pts.length; i++) rail(F, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], y, o); }
