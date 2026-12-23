// 「满帆」视觉语言的绘图基元：帆、燕尾旗、缆绳、铆环、晨星、文字
import { TAU, clamp, lerp, rgba, mix } from './util.js';

export const C = {
  ink: '#13205f', ink2: '#2f4192', ink3: '#6d80c4', night: '#0a1238', deep: '#0d1a55',
  sail: '#fbfdff', sail2: '#e7effc', sail3: '#c8d8f4', sail4: '#9fb7e6',
  gold: '#ffbf2e', gold2: '#ffe08a', gold3: '#b8770c', coral: '#ff5740', coral2: '#ff9a6b', azure: '#1f78ff', sky: '#6db9ff', up: '#0fae7c', down: '#f0483e', white: '#ffffff',
};

// ---------- 字体 ----------
const CJK = '"Source Han Sans CN","Noto Sans SC","Microsoft YaHei",sans-serif';
export const FONT = {
  ti: ['400', `"205-SSYuRenTi","Alimama DaoLiTi","STXinwei",${CJK}`],       // 羽人：标志、人名、标题
  ac: ['400', `"XinYuGongPinBoTi","DingTalk JinBuTi",${CJK}`],              // 拼搏：奥义、伤害、评价
  nu: ['600', `"Barlow Condensed","Bahnschrift",${CJK}`],
  ni: ['italic 600', `"Barlow Condensed","Bahnschrift",${CJK}`],
  tx: ['500', CJK], tb: ['700', CJK], th: ['900', CJK],
  se: ['600', '"Source Han Serif CN","Noto Serif SC","SimSun",serif'],
  la: ['400', '"Trajan Pro 3","Cormorant Garamond","Georgia",serif'],
  lb: ['700', '"Trajan Pro 3","Cormorant Garamond","Georgia",serif'],
};
export const fontStr = (f, sz) => `${FONT[f][0]} ${sz}px ${FONT[f][1]}`;
const ALIGN = { l: 'left', c: 'center', r: 'right' };
const BASE = { a: 'alphabetic', m: 'middle', t: 'top', b: 'bottom' };

// 文字。o: a 对齐, b 基线, tr 字距, sc 描边色, sw 描边宽, al 不透明度, sx 横向缩放, rot 旋转, sk 斜切
export function T(g, s, x, y, f, sz, c, o) {
  if (s === '' || s == null) return;
  o = o || {};
  const al = o.al == null ? 1 : o.al; if (al <= .003) return;
  g.save();
  g.globalAlpha *= al;
  g.font = fontStr(f, sz); g.textAlign = ALIGN[o.a || 'l']; g.textBaseline = BASE[o.b || 'a'];
  g.letterSpacing = (o.tr || 0) + 'px';
  if (o.tr && o.a === 'c') x += o.tr / 2;
  if (o.tr && o.a === 'r') x += o.tr;
  if (o.rot || o.sx || o.sk || o.sy) { g.translate(x, y); if (o.rot) g.rotate(o.rot); g.transform(o.sx || 1, 0, o.sk || 0, o.sy || 1, 0, 0); x = 0; y = 0; }
  if (o.sw) { g.lineJoin = o.lj || 'round'; g.miterLimit = 3; g.lineWidth = o.sw; g.strokeStyle = o.sc; g.strokeText(s, x, y); }
  if (c) { g.fillStyle = c; g.fillText(s, x, y); }
  g.restore();
}
const mcache = new Map(); let mctx = null;
export function textW(s, f, sz, tr = 0) {
  const k = f + '|' + s; let w = mcache.get(k);
  if (w == null) { if (!mctx) mctx = document.createElement('canvas').getContext('2d'); mctx.font = fontStr(f, 100); mctx.letterSpacing = '0px'; w = mctx.measureText(s).width / 100; mcache.set(k, w); }
  return w * sz + tr * [...String(s)].length;
}
// 逐字绘制：fn(i, n, ch) 返回 {dx,dy,al,sc,rot,c}
export function Tc(g, s, x, y, f, sz, c, o, fn) {
  const chars = [...s], tr = (o && o.tr) || 0; let w = 0; const ws = chars.map(ch => { const v = textW(ch, f, sz) + tr; w += v; return v; });
  let px = x - (o && o.a === 'c' ? (w - tr) / 2 : o && o.a === 'r' ? w - tr : 0);
  chars.forEach((ch, i) => {
    const m = fn(i, chars.length, ch, px); const cx = px + (ws[i] - tr) / 2; px += ws[i];
    if (!m || m.al <= .003) return;
    g.save(); g.translate(cx + (m.dx || 0), y + (m.dy || 0)); if (m.rot) g.rotate(m.rot); if (m.sc != null) g.scale(m.sc, m.sy == null ? m.sc : m.sy); if (m.sk) g.transform(1, 0, m.sk, 1, 0, 0);
    T(g, ch, 0, 0, f, sz, m.c || c, { ...o, a: 'c', tr: 0, al: m.al == null ? 1 : m.al });
    g.restore();
  });
  return w - tr;
}
// 中文折行：标点不落行首
const NOHEAD = '，。、；：？！」』）》…—·,.;:?!)”';
export function wrap(s, f, sz, w, tr = 0) {
  const lines = []; let cur = '', cw = 0;
  for (const ch of s) {
    if (ch === '\n') { lines.push(cur); cur = ''; cw = 0; continue; }
    const k = textW(ch, f, sz) + tr;
    if (cw + k > w && !NOHEAD.includes(ch)) { lines.push(cur); cur = ''; cw = 0; if (ch === ' ') continue; }
    cur += ch; cw += k;
  }
  if (cur) lines.push(cur); return lines;
}
export function para(g, s, x, y, f, sz, c, w, lh, o) { const L = wrap(s, f, sz, w, (o && o.tr) || 0); L.forEach((l, i) => T(g, l, x, y + i * lh, f, sz, c, o)); return L.length; }

// ---------- 基本路径 ----------
export function poly(g, p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath(); }
export function line(g, x1, y1, x2, y2, c, w = 2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
export function circ(g, x, y, r, c) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); if (c) { g.fillStyle = c; g.fill(); } }
export function ringS(g, x, y, r, c, w) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
export function arcS(g, x, y, r, a0, a1, c, w, cap) { if (a1 <= a0) return; g.beginPath(); g.arc(x, y, r, a0, a1); g.lineWidth = w; g.strokeStyle = c; if (cap) g.lineCap = cap; g.stroke(); g.lineCap = 'butt'; }
export function lin(g, x0, y0, x1, y1, stops) { const r = g.createLinearGradient(x0, y0, x1, y1); for (const [p, c] of stops) r.addColorStop(clamp(p), c); return r; }
export function rad(g, x, y, r0, r1, stops) { const r = g.createRadialGradient(x, y, r0, x, y, r1); for (const [p, c] of stops) r.addColorStop(p, c); return r; }

// 晨星：n 角星，凹边。k 为腰部收紧程度
export function starPath(g, x, y, r, o) {
  const n = (o && o.n) || 4, k = (o && o.k) || .16, rot = (o && o.rot) || 0, alt = (o && o.alt) || 0; const N = alt ? n * 2 : n;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const a = rot - Math.PI / 2 + i / N * TAU, R = alt && i % 2 ? r * alt : r, b = a + TAU / N / 2, R2 = alt && (i + 1) % 2 ? r * alt : r; const q = r * k;
    const px = x + Math.cos(a) * R, py = y + Math.sin(a) * R;
    if (!i) g.moveTo(px, py);
    const a2 = a + TAU / N;
    g.quadraticCurveTo(x + Math.cos(a) * q * .9, y + Math.sin(a) * q * .9, x + Math.cos(b) * q, y + Math.sin(b) * q);
    g.quadraticCurveTo(x + Math.cos(a2) * q * .9, y + Math.sin(a2) * q * .9, x + Math.cos(a2) * R2, y + Math.sin(a2) * R2);
  }
  g.closePath();
}
export function star(g, x, y, r, c, o) { if (r <= .2) return; starPath(g, x, y, r, o); g.fillStyle = c; g.fill(); }
// 八芒晨星（长短相间）
export const morningStar = (g, x, y, r, c, rot = 0) => star(g, x, y, r, c, { n: 4, alt: .46, k: .15, rot });

export function glow(L, x, y, r, c, a = 1) { if (a <= .003 || r <= 0) return; L.fillStyle = rad(L, x, y, 0, r, [[0, rgba(c, a)], [.35, rgba(c, a * .42)], [1, rgba(c, 0)]]); L.fillRect(x - r, y - r, r * 2, r * 2); }

// ---------- 缆绳与铆环 ----------
export function rope(g, x1, y1, x2, y2, o) {
  const sag = (o && o.sag) || 0, w = (o && o.w) || 4, c = (o && o.c) || '#e9d9b0', d = (o && o.d) || '#8c6a35';
  const p = () => { g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag * 2, x2, y2); };
  g.lineCap = 'round'; p(); g.lineWidth = w; g.strokeStyle = d; g.stroke();
  p(); g.lineWidth = w * .62; g.setLineDash([w * 1.5, w * .75]); g.strokeStyle = c; g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
}
export function cringle(g, x, y, r) { circ(g, x, y, r, '#a8741d'); circ(g, x - r * .08, y - r * .1, r * .9, '#ffd873'); circ(g, x, y, r * .56, '#8f5f14'); circ(g, x + r * .05, y + r * .08, r * .46, '#1a2760'); }

// ---------- 帆 ----------
// 四角 + 四条弓形边的布面；pt(u,v) 用 Coons 曲面取点，缝线与文字都能贴着布走
export class Sail {
  constructor(TL, TR, BR, BL, bow) { this.set(TL, TR, BR, BL, bow); }
  set(TL, TR, BR, BL, bow) {
    this.c = [TL, TR, BR, BL]; const [bt, br, bb, bl] = bow || [0, 0, 0, 0];
    const mid = (a, b, k) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [(a[0] + b[0]) / 2 + dy / l * k * 2, (a[1] + b[1]) / 2 - dx / l * k * 2]; };
    this.t = mid(TL, TR, bt); this.r = mid(TR, BR, br); this.b = mid(BR, BL, bb); this.l = mid(BL, TL, bl); return this;
  }
  path(g) {
    const [A, B, D, E2] = this.c; g.beginPath(); g.moveTo(A[0], A[1]); g.quadraticCurveTo(this.t[0], this.t[1], B[0], B[1]); g.quadraticCurveTo(this.r[0], this.r[1], D[0], D[1]);
    g.quadraticCurveTo(this.b[0], this.b[1], E2[0], E2[1]); g.quadraticCurveTo(this.l[0], this.l[1], A[0], A[1]); g.closePath();
  }
  pt(u, v) {
    const [A, B, D, F] = this.c, q = (a, m, b, t, i) => (1 - t) * (1 - t) * a[i] + 2 * t * (1 - t) * m[i] + t * t * b[i]; const o = [0, 0];
    for (let i = 0; i < 2; i++) {
      const Ct = q(A, this.t, B, u, i), Cb = q(F, this.b, D, u, i), Cl = q(A, this.l, F, v, i), Cr = q(B, this.r, D, v, i);
      o[i] = (1 - v) * Ct + v * Cb + (1 - u) * Cl + u * Cr - ((1 - u) * (1 - v) * A[i] + u * (1 - v) * B[i] + (1 - u) * v * F[i] + u * v * D[i]);
    } return o;
  }
  uline(g, u, v0 = 0, v1 = 1, n = 10) { g.beginPath(); for (let i = 0; i <= n; i++) { const p = this.pt(u, lerp(v0, v1, i / n)); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } }
  vline(g, v, u0 = 0, u1 = 1, n = 14) { g.beginPath(); for (let i = 0; i <= n; i++) { const p = this.pt(lerp(u0, u1, i / n), v); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } }
  inset(g, k, n = 12) { // 向内缩 k 像素的描线（卷边）
    const W = Math.hypot(this.c[1][0] - this.c[0][0], this.c[1][1] - this.c[0][1]) || 1, H = Math.hypot(this.c[3][0] - this.c[0][0], this.c[3][1] - this.c[0][1]) || 1; const a = k / W, b = k / H; g.beginPath(); let first = true;
    const add = (u, v) => { const p = this.pt(u, v); first ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1]); first = false; };
    for (let i = 0; i <= n; i++) add(lerp(a, 1 - a, i / n), b); for (let i = 1; i <= n; i++) add(1 - a, lerp(b, 1 - b, i / n));
    for (let i = 1; i <= n; i++) add(lerp(1 - a, a, i / n), 1 - b); for (let i = 1; i < n; i++) add(a, lerp(1 - b, b, i / n)); g.closePath();
  }
  get box() { const xs = this.c.map(p => p[0]), ys = this.c.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
}
// 布面着色。o: fill 主色, dark 暗部色, seams 竖缝数, reef [v...] 缩帆带, edge 卷边色, shadow, patch 角补强, al
export function drawSail(g, s, o) {
  o = o || {}; const [x0, y0, x1, y1] = s.box, w = x1 - x0, h = y1 - y0; const fill = o.fill || C.sail, dark = o.dark || '#2450c4';
  g.save(); if (o.al != null) g.globalAlpha *= o.al;
  if (o.shadow !== 0) { g.save(); g.shadowColor = rgba(o.shc || '#0a1a5a', o.shadow || .34); g.shadowBlur = (o.shb || 46) * (g._k || 1); g.shadowOffsetX = (o.shx == null ? 10 : o.shx) * (g._k || 1); g.shadowOffsetY = (o.shy == null ? 20 : o.shy) * (g._k || 1); s.path(g); g.fillStyle = fill; g.fill(); g.restore(); }
  s.path(g); g.fillStyle = o.grad ? lin(g, x0, y0, x0 + w * .35, y1, o.grad) : lin(g, x0, y0, x0 + w * .3, y1, [[0, mix(fill, '#ffffff', .55)], [.45, fill], [1, mix(fill, dark, o.deep == null ? .07 : o.deep)]]); g.fill();
  g.save(); s.path(g); g.clip();
  if (o.paint) o.paint(g, s);
  const n = o.seams == null ? 5 : o.seams;
  for (let i = 1; i < n; i++) { const u = i / n; s.uline(g, u); g.lineWidth = 5; g.strokeStyle = rgba(dark, .035); g.stroke(); s.uline(g, u); g.lineWidth = 1.1; g.strokeStyle = rgba(dark, o.seamA || .11); g.stroke(); }
  const pat = o.patch == null ? 74 : o.patch;
  if (pat) [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v]) => { for (let k = 3; k > 0; k--) { const du = pat * k * .62 / w, dv = pat * k * .62 / h; const a = s.pt(u, v), b = s.pt(Math.abs(u - du * 1.05), Math.abs(v - 0)), m = s.pt(Math.abs(u - du * .58), Math.abs(v - dv * .58)), d = s.pt(Math.abs(u - 0), Math.abs(v - dv * 1.05)); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.quadraticCurveTo(m[0], m[1], d[0], d[1]); g.closePath(); g.fillStyle = rgba(dark, .038); g.fill(); } });
  (o.reef || []).forEach(v => { s.vline(g, v); g.lineWidth = 15; g.strokeStyle = rgba(dark, .055); g.stroke(); s.vline(g, v - 7 / h); g.lineWidth = 1; g.strokeStyle = rgba(dark, .2); g.stroke(); s.vline(g, v + 7 / h); g.stroke(); const m = Math.round(w / 74); for (let i = 1; i < m; i++) { const p = s.pt(i / m, v); g.beginPath(); g.moveTo(p[0], p[1] - 3); g.lineTo(p[0] - 1.5, p[1] + 17); g.lineWidth = 2; g.strokeStyle = rgba('#b98a3a', .7); g.stroke(); circ(g, p[0], p[1], 2.6, '#c79a4a'); } });
  // 受风的鼓起：左缘与右缘略暗，中部透亮
  s.path(g); g.fillStyle = lin(g, x0, 0, x1, 0, [[0, rgba(dark, .13)], [.07, rgba(dark, .02)], [.3, rgba('#ffffff', .22)], [.62, rgba(dark, 0)], [.9, rgba(dark, .06)], [1, rgba(dark, .15)]]); g.fill();
  g.restore();
  if (o.edge !== 0) { s.inset(g, o.edgeK || 9); g.lineWidth = o.edgeW || 1.4; g.strokeStyle = rgba(o.edge || dark, o.edgeA || .26); if (o.dash !== 0) g.setLineDash([9, 5]); g.stroke(); g.setLineDash([]); }
  g.restore();
}

// ---------- 旗 ----------
// 左端系在桅上、右端随风摆动的旗。o: tail 'swallow'|'point'|'flat'|'cut', taper 收窄, amp, t, ph, k
export function flagWave(o, s) { const a = (o.amp == null ? 5 : o.amp); return a * Math.pow(s, .9) * Math.sin(s * TAU * (o.k || .85) - (o.t || 0) * (o.sp || 3.1) + (o.ph || 0)); }
export function flagPath(g, x, y, w, h, o) {
  o = o || {}; const n = o.n || 16, tp = o.taper == null ? .18 : o.taper, tail = o.tail || 'swallow', rise = o.rise || 0; const top = [], bot = [];
  for (let i = 0; i <= n; i++) { const s = i / n, dy = flagWave(o, s) + rise * s, hh = h * (1 - tp * s); top.push([x + w * s, y + dy + (h - hh) / 2]); bot.push([x + w * s, y + dy + (h + hh) / 2]); }
  const e1 = top[n], e2 = bot[n], hh = e2[1] - e1[1], dp = o.depth == null ? hh * .5 : o.depth; g.beginPath(); g.moveTo(top[0][0], top[0][1]); for (let i = 1; i <= n; i++) g.lineTo(top[i][0], top[i][1]);
  if (tail === 'swallow') g.lineTo(e1[0] - dp, (e1[1] + e2[1]) / 2); else if (tail === 'point') g.lineTo(e1[0] + dp, (e1[1] + e2[1]) / 2); else if (tail === 'cut') { g.lineTo(e2[0] - dp, e2[1]); }
  if (tail !== 'cut') g.lineTo(e2[0], e2[1]);
  for (let i = tail === 'cut' ? n - 1 : n - 1; i >= 0; i--) if (tail !== 'cut' || bot[i][0] < e2[0] - dp) g.lineTo(bot[i][0], bot[i][1]); g.closePath();
}
export function drawFlag(g, x, y, w, h, o) {
  o = o || {}; const fill = o.fill || C.sail, dark = o.dark || '#1d3fae'; g.save(); if (o.al != null) g.globalAlpha *= o.al;
  if (o.shadow) { g.save(); g.translate(o.shx == null ? 5 : o.shx, o.shy == null ? 8 : o.shy); flagPath(g, x, y, w, h, o); g.fillStyle = rgba(o.shc || '#0a1a5a', o.shadow); g.fill(); g.restore(); }
  flagPath(g, x, y, w, h, o); g.fillStyle = o.grad || fill; g.fill();
  if (o.paint) { g.save(); flagPath(g, x, y, w, h, o); g.clip(); o.paint(g); g.restore(); }
  // 布浪明暗：沿 x 的一条渐变就够
  const st = []; const N = 12; for (let i = 0; i <= N; i++) { const s = i / N, d = Math.cos(s * TAU * (o.k || .85) - (o.t || 0) * (o.sp || 3.1) + (o.ph || 0)) * Math.min(1, s * 2.2); const A = (o.shade == null ? .16 : o.shade) * Math.min(1, (o.amp == null ? 5 : o.amp) / 4); st.push([s, d > 0 ? rgba(dark, d * A) : rgba('#ffffff', -d * A * 1.5)]); }
  flagPath(g, x, y, w, h, o); g.fillStyle = lin(g, x, 0, x + w, 0, st); g.fill();
  if (o.edge) { flagPath(g, x, y, w, h, o); g.lineWidth = o.edgeW || 2; g.strokeStyle = o.edge; g.lineJoin = 'round'; g.stroke(); }
  if (o.hem !== 0) { g.save(); flagPath(g, x, y, w, h, o); g.clip(); g.fillStyle = rgba(dark, .16); g.fillRect(x, y - 30, 7, h + 60); g.restore(); }
  g.restore();
}
// 贴着旗面起伏的文字
export function flagText(g, s, tx, ty, f, sz, c, o, flag) {
  const { x, w, rise = 0 } = flag; return Tc(g, s, tx, ty, f, sz, c, o, (i, n, ch, px) => { const u = clamp((px - x) / w), d = flagWave(flag, u) + rise * u, d2 = flagWave(flag, u + .03) + rise * (u + .03); return { dy: d, rot: Math.atan2(d2 - d, w * .03) * .8 }; });
}
// 条带（斜切端头的扁平形），生命条等用
export function slant(g, x, y, w, h, k = .5) { const s = h * k; g.beginPath(); g.moveTo(x + s, y); g.lineTo(x + w + s, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); }
// 速度线
export function speedLines(g, n, seed, hashf, p, o) {
  const { x, y, w, h, c, a = 1, ang = 0, len = 600, th = 5 } = o; g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = c; for (let i = 0; i < n; i++) { const r = hashf(seed + i * 7), r2 = hashf(seed + i * 7 + 1), r3 = hashf(seed + i * 7 + 2); const L = len * (.4 + r2), yy = (r - .5) * h, xx = ((r3 + p * (1.2 + r2)) % 1) * (w + L * 2) - w / 2 - L; g.globalAlpha = a * (.35 + r2 * .65); const t = th * (.3 + r3); g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + L, yy - t * .5); g.lineTo(xx + L * 1.02, yy); g.lineTo(xx + L, yy + t * .5); g.closePath(); g.fill(); } g.restore();
}
