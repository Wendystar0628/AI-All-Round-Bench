// 各界面共用的部件：标题长旗、键帽、行动旗、战力高度计、桅杆
import { TAU, clamp, lerp, E, seg, rgba, mix, comma, smooth } from './util.js';
import { C, T, Tc, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, lin, poly, Sail, drawSail } from './gfx.js';
import { icon, pal, MONO, INKP } from '../art/icons.js';

// 键帽：小小的梯形布签
export function keycap(g, x, y, s, o) {
  o = o || {}; const h = o.h || 30, w = Math.max(h * 1.06, textW(s, 'nu', h * .66) + h * .7); const k = h * .16; g.save(); g.translate(o.a === 'c' ? x - w / 2 : o.a === 'r' ? x - w : x, y - h / 2); if (o.al != null) g.globalAlpha *= o.al;
  poly(g, [[k, 0], [w + k * .4, 0], [w - k, h], [-k * .4, h]]); g.fillStyle = o.bg || C.ink; g.fill(); if (o.bd) { g.lineWidth = 1.6; g.strokeStyle = o.bd; g.stroke(); }
  T(g, s, w / 2, h * .735, 'nu', h * .66, o.c || '#ffffff', { a: 'c' }); g.restore(); return w;
}
// 屏幕左上的标题长旗：从画面外的桅上飘进来
export function header(g, L, t, tt, cn, en, o) {
  o = o || {}; const p = E.outQuint(clamp((tt - (o.d || 0)) / .8)); if (p <= 0) return; const w = lerp(120, o.w || 640, p), x = -14, y = o.y || 42, h = 92; const f = { t, amp: 6 + (1 - p) * 16, k: .8, taper: .22, tail: 'swallow', depth: 34, fill: C.ink, dark: '#050a2a', shade: .3, shadow: .22 };
  drawFlag(g, x, y, w, h, { ...f, grad: lin(g, 0, 0, w, 0, [[0, '#101a55'], [.7, '#1b2f86'], [1, '#2a49bb']]) });
  const wv = { x, w, amp: f.amp, k: f.k, t }; const a = clamp((tt - (o.d || 0) - .2) / .4); if (a <= 0) return;
  g.save(); g.globalAlpha *= a; morningStar(g, 58, y + h / 2 + flagWave(wv, .1), 25, C.gold); flagText(g, cn, 98, y + 61, 'ti', 50, '#ffffff', {}, wv); const cw = textW(cn, 'ti', 50); flagText(g, en, 114 + cw, y + 58, 'la', 17, '#a9c4ff', { tr: 3 }, wv); g.restore();
}
// 桅杆
export function mast(g, x1, y1, x2, y2, w = 20) {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l; g.save(); poly(g, [[x1 + nx * w * .36, y1 + ny * w * .36], [x2 + nx * w * .5, y2 + ny * w * .5], [x2 - nx * w * .5, y2 - ny * w * .5], [x1 - nx * w * .36, y1 - ny * w * .36]]); const m = [(x1 + x2) / 2, (y1 + y2) / 2]; g.fillStyle = lin(g, m[0] - nx * w * .5, m[1] - ny * w * .5, m[0] + nx * w * .5, m[1] + ny * w * .5, [[0, '#0c1446'], [.35, '#33489f'], [.55, '#5f79d2'], [1, '#121c5a']]); g.fill();
  for (let i = 1; i < l / 170; i++) { const s = i * 170 / l, cx = x1 + dx * s, cy = y1 + dy * s, ww = w * lerp(.36, .5, s) + 2; g.save(); g.translate(cx, cy); g.rotate(Math.atan2(dy, dx) - Math.PI / 2); g.fillStyle = lin(g, -ww, 0, ww, 0, [[0, '#a56a12'], [.45, '#ffe08a'], [1, '#a56a12']]); g.fillRect(-ww, -7, ww * 2, 5); g.fillRect(-ww, 2, ww * 2, 5); g.restore(); } g.restore();
}
// 行动旗：出发 / 出击
export function actionFlag(g, L, z, x, y, w, h, label, t, o) {
  o = o || {}; const hv = z.h, pr = z.p, c = o.c || C.coral, d = o.d || '#9c1420'; const ap = o.ap == null ? 1 : o.ap; if (ap <= .01) return; const e = E.outBackS(clamp(ap)); g.save(); g.translate(x, y + h / 2); g.scale(lerp(.4, 1, e) * (1 - pr * .04), (1 - pr * .06)); g.translate(0, -h / 2); g.globalAlpha *= clamp(ap * 3);
  const W = w + hv * 26, f = { t, amp: 7 + hv * 4, k: .8, sp: 3.4 + hv * 1.2, taper: .16, tail: 'swallow', depth: h * .42 };
  drawFlag(g, 0, 0, W, h, { ...f, fill: c, dark: d, grad: lin(g, 0, 0, W, h, [[0, mix(c, d, .25)], [.5, c], [1, mix(c, '#ffd27a', .35 + hv * .3)]]), shadow: .28, shy: 12, shx: 7, shade: .22, paint: gg => { gg.fillStyle = 'rgba(255,255,255,.94)'; gg.fillRect(0, h * .1, W, 4); gg.fillRect(0, h * .9 - 4, W, 4); if (hv > .01) { const s = ((t * .75) % 1.3) * (W + 240) - 160; gg.fillStyle = `rgba(255,255,255,${.34 * hv})`; gg.beginPath(); gg.moveTo(s, -10); gg.lineTo(s + 70, -10); gg.lineTo(s + 10, h + 10); gg.lineTo(s - 60, h + 10); gg.fill(); } } });
  const wv = { x: 0, w: W, amp: f.amp, k: f.k, sp: f.sp, t }; const sz = o.sz || h * .56; const tw = textW(label, 'ti', sz) + (o.tr || 10) * label.length; const tx = o.tx || h * .55; flagText(g, label, tx, h * .5 + sz * .36, 'ti', sz, '#ffffff', { tr: o.tr || 10, sc: d, sw: 8 }, wv);
  if (o.en) flagText(g, o.en, tx + tw + 14, h * .5 + 7, 'la', 18, '#ffe3d6', { tr: 3 }, wv);
  if (o.key) keycap(g, W - h * .62 - 14, h * .5 + flagWave(wv, .82), o.key, { a: 'r', bg: '#ffffff', c: d, h: 34 });
  cringle(g, 4, 10, 9); cringle(g, 4, h - 10, 9); g.restore(); if (hv > .02) glow(L, x + w * .45, y + h * .5, w * .62, c, .22 * hv);
}
// 战力高度计：推荐战力是岛的高度，队伍战力是船的高度
export function altimeter(g, x, y, h, need, have, t, p, o) {
  o = o || {}; const lo = need * .86, hi = need * 1.12; const Y = v => y + h - clamp((v - lo) / (hi - lo), .02, .98) * h; const ok = have >= need, c = ok ? C.up : C.down; g.save(); g.globalAlpha *= clamp(p * 2);
  const n = 26; for (let i = 0; i <= n; i++) { const yy = y + h * i / n, big = i % 5 === 0; const q = clamp(p * 2.2 - i / n); line(g, x, yy, x + (big ? 24 : 12) * q, yy, rgba(C.ink, big ? .6 : .32), big ? 2.4 : 1.6); }
  line(g, x, y, x, y + h * clamp(p * 1.4), rgba(C.ink, .7), 3);
  const yn = Y(need), hv = lerp(lo, have, E.outCubic(clamp(p * 1.15 - .1))), ys = Y(hv) + Math.sin(t * 2) * 2;
  g.fillStyle = rgba(c, .16); g.fillRect(x + 2, Math.min(yn, ys), 92, Math.abs(yn - ys));
  g.setLineDash([9, 6]); line(g, x - 6, yn, x + 128, yn, C.ink, 2.6); g.setLineDash([]); icon(g, 'earth', x + 112, yn + 8, 44, pal('#8a6a3c')); 
  poly(g, [[x + 2, ys], [x + 22, ys - 11], [x + 22, ys + 11]]); g.fillStyle = c; g.fill(); line(g, x + 20, ys, x + 34, ys, c, 4); icon(g, 'ui_ship', x + 62, ys - 4, 54, pal(c)); g.restore();
  return { yn, ys, ok, c };
}
export const drawPower = (g, x, y, n, sz, c, o) => { icon(g, 'ui_power', x + sz * .42, y - sz * .34, sz * .86, pal(c)); T(g, comma(n), x + sz * 1.0, y, 'nu', sz, c, o); return sz + textW(comma(n), 'nu', sz); };
