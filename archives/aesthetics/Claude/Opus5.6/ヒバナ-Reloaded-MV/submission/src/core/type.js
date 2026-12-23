// 文字系统：全片唯一字体 + 「细方框出字」。所有函数画在 Canvas2D ctx 上（配合 g.ink 使用）。
import { clamp, inv, E, h2, lerp } from './time.js';
import { line } from './lyrics.js';
export const SERIF = '"HB Serif"', MONO = '"HB Mono"';
export const font = (size, weight = 900, fam = SERIF) => `${weight} ${size}px ${fam}`;
const CJK = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/, wc = new Map(); let mctx;
/** 字符前进宽度（em）。、。等标点按 .5em 收紧 */
export function adv(c, weight = 900, tight = true) {
  if ('、。，'.includes(c)) return tight ? .56 : 1; if ('“”'.includes(c)) return .46; if ('「」'.includes(c)) return .62; if (CJK.test(c)) return 1; if (c === ' ' || c === '　') return .32;
  const k = weight + c; let w = wc.get(k); if (w == null) { mctx ||= document.createElement('canvas').getContext('2d'); mctx.font = font(200, weight); w = mctx.measureText(c).width / 200; wc.set(k, w); } return w;
}
const VROT = 'ー－—–～…‥-', VQ = '「」“”（）()', SMALL = 'っゃゅょぁぃぅぇぉッャュョァィゥェォ';
/**
 * 排版：返回每字格子 [{c,i,x,y,w,h,k}]，x,y 为格心。
 * o: chars|text, x,y（起点；align 决定含义）, size, weight, dir:'h'|'v', track(em), align:'l'|'c'|'r'（竖排为 上/中/下）, sx(字身横向压缩),
 *    sizes:(i,c)=>倍率, valign:'base'|'mid', lines:[每行字数...] 折行, lead(行距em，竖排向左换行)
 */
export function layout(o) {
  const ch = o.chars || [...o.text], { x = 0, y = 0, size = 80, weight = 900, dir = 'h', track = 0, align = 'l', sx = 1, valign = 'base', lead = 1.25 } = o, V = dir === 'v';
  const rows = []; let at = 0; for (const n of o.lines || [ch.length]) { rows.push([at, Math.min(ch.length, at + n)]); at += n; }
  const out = new Array(ch.length);
  rows.forEach(([a, b], r) => {
    let p = 0; const pos = [];
    for (let i = a; i < b; i++) { const k = o.sizes ? o.sizes(i, ch[i]) : 1, em = size * k, A = V ? em * ('、。'.includes(ch[i]) ? .6 : '“”「」'.includes(ch[i]) ? .62 : CJK.test(ch[i]) ? 1 : Math.max(.8, adv(ch[i], weight))) : em * sx * adv(ch[i], weight); pos.push([p + A / 2, A, k]); p += A + (i < b - 1 ? track * size : 0); }
    const off = align === 'c' ? -p / 2 : align === 'r' ? -p : 0;
    for (let i = a; i < b; i++) { const [c, A, k] = pos[i - a], em = size * k; out[i] = V ? { c: ch[i], i, k, x: x - r * size * lead, y: y + off + c, w: em * sx, h: A } : { c: ch[i], i, k, x: x + off + c, y: y + r * size * lead - (valign === 'base' ? (k - 1) * size * .38 : 0), w: A, h: em }; }
  });
  return out;
}
/** 画单个字：以 (0,0) 为格心。mode: fill|stroke|both */
export function glyph(ctx, c, size, { weight = 900, sx = 1, v = false, mode = 'fill', lw = 2, fam = SERIF } = {}) {
  ctx.font = font(size, weight, fam); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
  let dx = 0, dy = size * .38, un = 0; ctx.save(); ctx.scale(sx, 1);
  if (v) { if (VROT.includes(c)) { ctx.rotate(Math.PI / 2); if (c === 'ー') ctx.scale(1, -1); } else if (VQ.includes(c)) { ctx.rotate(Math.PI / 2); un = 1; } else if ('、。'.includes(c)) { dx = size * .62; dy -= size * .42; } else if (SMALL.includes(c)) { dx = size * .1; dy -= size * .08; } }
  else if ('、。'.includes(c)) dx = size * .24; else if ('「“'.includes(c) && un === 0) dx = -size * (c === '「' ? .19 : 0); else if (c === '」') dx = size * .19;
  if (mode !== 'stroke') ctx.fillText(c, dx, dy); if (mode !== 'fill') { ctx.lineWidth = lw; ctx.strokeText(c, dx, dy); } ctx.restore();
}
/** 细方框（四角收线态）。k=0 完整方框 → k=1 只剩极短角线 */
export function frame(ctx, x, y, w, h, k = 0, lw = 1.5) {
  const L = lerp(.5, .1, clamp(k)), a = x - w / 2, b = y - h / 2, c = x + w / 2, d = y + h / 2; ctx.lineWidth = lw; ctx.beginPath();
  if (k <= 0) { ctx.rect(a, b, w, h); } else { const m = Math.min(w, h) * (L / .5) * .5, mx = k < .02 ? w / 2 : m, my = k < .02 ? h / 2 : m; for (const [X, Y, sx, sy] of [[a, b, 1, 1], [c, b, -1, 1], [c, d, -1, -1], [a, d, 1, -1]]) { ctx.moveTo(X + sx * mx, Y); ctx.lineTo(X, Y); ctx.lineTo(X, Y + sy * my); } }
  ctx.stroke();
}
/**
 * 细方框出字。o 除 layout 的参数外：
 *  id（lyrics 行）或 text/chars + times（逐字时刻，可为数字=同时）；from,to 取片段
 *  color, mode, lw；boxColor, boxLw, pad(em), life(框余留秒), lead0(框先到秒), flash(亮块秒，0=安静), pop(落字缩放)
 *  ghost(未唱字的底色透明度), a(整体透明), per:(cell,dt,t)=>({dx,dy,s,sx,sy,rot,a,color,mode,skip,weight}) 逐字动画
 * 返回格子数组（带 t 时刻与 on 标志），供其它图形对位。
 */
export function lyric(ctx, t, o) {
  let ch = o.chars, T = o.times; if (o.id) { const l = line(o.id); ch = l.chars; T = o.times || l.times; } else if (!ch) ch = [...o.text];
  if (o.from != null || o.to != null) { const a = o.from ?? 0, b = o.to ?? ch.length; if (o.id || o.slice) { T = Array.isArray(T) ? T.slice(a, b) : T; } ch = ch.slice(a, b); }
  if (typeof T === 'number' || T == null) T = ch.map(() => T ?? -1e3);
  const { size = 80, weight = 900, sx = 1, dir = 'h', color = '#f4f8fa', mode = 'fill', lw = Math.max(1.5, size * .014), life = .34, lead0 = .07, flash = .05, pop = .1, pad = .02, ghost = 0, a = 1 } = o, V = dir === 'v';
  const cells = o.cells || layout({ ...o, chars: ch }), bc = o.boxColor || color, bl = o.boxLw || Math.max(1.25, Math.min(3, size * .012));
  ctx.save();
  for (const c of cells) {
    const dt = t - T[c.i]; c.t = T[c.i]; c.dt = dt; c.on = dt >= 0; if (c.c === ' ' || c.c === '　') continue;
    const p = o.per ? o.per(c, dt, t) || {} : {}; if (p.skip) continue; const em = size * c.k, col = p.color || color, al = a * (p.a ?? 1), X = c.x + (p.dx || 0), Y = c.y + (p.dy || 0), punct = '、。“”'.includes(c.c);
    if (dt < -lead0) { if (ghost > 0) { ctx.globalAlpha = al * ghost; ctx.fillStyle = ctx.strokeStyle = o.ghostColor || col; ctx.save(); ctx.translate(X, Y); if (p.rot) ctx.rotate(p.rot); glyph(ctx, c.c, em, { weight: p.weight || weight, sx: sx * (p.sx ?? 1), v: V, mode: o.ghostMode || p.mode || mode, lw: o.ghostLw || lw }); ctx.restore(); } continue; }
    const bw = (V ? em * sx : c.w) + pad * em * 2, bh = (V ? c.h : em) + pad * em * 2;
    ctx.save(); ctx.translate(X, Y); if (p.rot) ctx.rotate(p.rot); const S = p.s ?? 1; ctx.scale(S * (p.sx ?? 1), S * (p.sy ?? 1));
    if (dt >= 0) {
      const z = 1 + pop * (1 - E.outExpo(clamp(dt / .16)));
      if (dt < flash && !punct) { ctx.globalAlpha = al; ctx.fillStyle = bc; ctx.fillRect(-bw / 2, -bh / 2, bw, bh); ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; glyph(ctx, c.c, em, { weight: p.weight || weight, sx, v: V }); ctx.globalCompositeOperation = 'source-over'; }
      else { ctx.globalAlpha = al * (flash ? 1 : clamp(dt / .09)); ctx.fillStyle = ctx.strokeStyle = col; ctx.save(); ctx.scale(z, z); glyph(ctx, c.c, em, { weight: p.weight || weight, sx, v: V, mode: p.mode || mode, lw: p.lw || lw }); ctx.restore(); }
    }
    if (!punct && dt < life && !p.nobox) { const k = clamp(dt / life), z = dt < 0 ? 1.42 - .42 * E.outCubic(1 + dt / lead0) : 1; ctx.globalAlpha = al * (dt < 0 ? 1 + dt / lead0 : 1 - k * k); ctx.strokeStyle = bc; frame(ctx, 0, 0, bw * z, bh * z, dt < flash ? 0 : E.outCubic(k), bl); }
    ctx.restore();
  }
  ctx.restore(); return cells;
}
/** 微缩等宽字（编号、读数）。track 单位 em */
export function mono(ctx, s, x, y, { size = 13, color, align = 'l', weight = 400, track = .08, a = 1, rot = 0 } = {}) {
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.globalAlpha *= a; ctx.font = font(size, weight, MONO); ctx.letterSpacing = track * size + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; if (color) ctx.fillStyle = color;
  const w = align === 'l' ? 0 : ctx.measureText(s).width - track * size; ctx.fillText(s, align === 'r' ? -w : align === 'c' ? -w / 2 : 0, 0); ctx.letterSpacing = '0px'; ctx.restore();
}
/** 静态衬线短句（非唱词的标题/编号/算式），以左中/中/右中为锚 */
export function serif(ctx, s, x, y, { size = 40, weight = 600, color, align = 'l', track = 0, sx = 1, a = 1, mode = 'fill', lw = 1.5, dir = 'h' } = {}) {
  ctx.save(); ctx.globalAlpha *= a; if (color) ctx.fillStyle = ctx.strokeStyle = color; const cs = layout({ text: s, x, y, size, weight, align, track, sx, dir }); for (const c of cs) { ctx.save(); ctx.translate(c.x, c.y); glyph(ctx, c.c, size, { weight, sx, v: dir === 'v', mode, lw }); ctx.restore(); } ctx.restore(); return cs;
}
const NOISE = '0123456789/\\|-_=+<>#%&*';
const KATA = 'カキクケコサシスセソタチツテトナニヌネノハヒフヘホ';
/** 解扰：k 0→1 从左到右定住；未定的字按 rate Hz 跳乱码 */
export function decode(s, k, t, { seed = 1, rate = 24, set = NOISE } = {}) { const ch = [...s], n = ch.length, f = Math.floor(t * rate); return ch.map((c, i) => c === ' ' || (i + .5) / n < k ? c : [...set][Math.floor(h2(f + seed * 7, i * 3.1 + seed) * [...set].length)]).join(''); }
decode.KATA = KATA;
/** 沿圆弧排字（环形刻度字）。a0 起角（弧度），dir=1 顺时针，字头朝外 */
export function arc(ctx, s, cx, cy, r, a0, { size = 14, fam = MONO, weight = 400, track = .1, color, align = 'l', dir = 1, inward = false } = {}) {
  ctx.save(); ctx.font = font(size, weight, fam); if (color) ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; const ws = [...s].map(c => ctx.measureText(c).width + track * size), tot = ws.reduce((x, y) => x + y, 0); let p = align === 'c' ? -tot / 2 : align === 'r' ? -tot : 0;
  [...s].forEach((c, i) => { const a = a0 + dir * (p + ws[i] / 2) / r; p += ws[i]; ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(a + (inward ? -Math.PI / 2 : Math.PI / 2)); ctx.fillText(c, 0, inward ? size * .35 : size * .35); ctx.restore(); }); ctx.restore();
}
