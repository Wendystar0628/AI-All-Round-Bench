// 战斗常驻信息：首领牌（逆风的焦帆）、队伍旗、技能风筝、连携罗盘、锁定之星、伤害数字
import { TAU, clamp, lerp, E, seg, rgba, mix, comma, hash, noise1, pad2 } from '../core/util.js';
import { C, T, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, arcS, lin, rad, poly, slant, drawSail, starPath } from '../core/gfx.js';
import { W, H } from '../core/app.js';
import { mast, keycap } from '../core/widgets.js';
import { icon, pal, MONO, INKP } from '../art/icons.js';
import { EL, crest, paintLivery, elemBadge, skillKite, kitePath } from '../art/livery.js';
import { SKILLS, BOSS } from '../data/data.js';

// 八层生命的颜色：自冠顶的金焰一路烧到余烬
export const HPC = ['#ff3b2f', '#b0269a', '#d9246e', '#f0334a', '#ff5236', '#ff7a2a', '#ffa12e', '#ffcf4a'];
const INKS = 'rgba(9,12,48,.92)';
const lab = (g, s, x, y, f, sz, c, o) => T(g, s, x, y, f, sz, c, { sc: INKS, sw: Math.max(4, sz * .22), ...o });

export function drawHud(s, g, L) {
  const a = s.hudA || 0, t = s.app.t, px = s.app.par.x, py = s.app.par.y;
  if (a > .004) {
    g.save(); g.globalAlpha *= clamp(a * 1.5); lock(s, g, L, t); g.restore();
    g.save(); g.globalAlpha *= clamp(a * 1.5); g.translate((1 - a) * -460 - px * 4, -py * 2); party(s, g, L, t); g.restore();
    g.save(); g.globalAlpha *= clamp(a * 1.5); g.translate((1 - a) * 460 - px * 4, -py * 2); rose(s, g, L, t); skills(s, g, L, t); g.restore();
    act(s, g, L, t, a);
    const z = s.app.st('pz'); g.save(); g.globalAlpha *= clamp(a * 1.5) * lerp(.72, 1, z.h); g.translate((1 - a) * -160, 0); g.translate(z.p * 3, z.p * 2); const kw = keycap(g, 34, 48, 'Esc', { h: 28, bg: z.h > .4 ? C.gold : '#ffffff', c: C.ink }); lab(g, '暂停', 46 + kw, 56, 'tb', 20, '#ffffff'); g.restore();
  }
  if (!s.cine) hits(s, g, L, t);
  if ((s.bossA || 0) > .004) { g.save(); g.globalAlpha *= clamp(s.bossA * 1.4); g.translate(px * -3, (1 - s.bossA) * -190); boss(s, g, L, t); g.restore(); }
  if (s.boss && a > .1) threat(s, g, L, t, a);
}

// ---------- 首领 ----------
function boss(s, g, L, t) {
  const over = s.state === 'over', brk = s.state === 'break', x = 556, w = 812, y = 82, h = 30, LY = BOSS.hp / BOSS.layers; const hit = Math.exp(-Math.max(0, s.bt - s.bHurt) * 15); g.save(); g.translate(over ? noise1(t * 22) * 2.2 : 0, hit * 2 + (over ? noise1(t * 19 + 40) * 1.6 : 0));
  // 徽章
  const ex = x - 54, ey = y + 22; g.save(); g.translate(ex, ey); const rr = 50 * (1 + hit * .03); const col = brk ? '#9fc4e8' : over ? '#ff3a1c' : '#ff8a35'; if (over) glow(L, ex, ey, 170, '#ff4a1c', .20 + .05 * Math.sin(t * 9)); g.fillStyle = col; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * (over ? .5 : .08), k = i % 2 ? 1.16 : 1.30 + (over ? .1 * Math.sin(t * 13 + i) : 0); g.beginPath(); g.moveTo(Math.cos(a) * rr * k, Math.sin(a) * rr * k); g.lineTo(Math.cos(a + .17) * rr * .96, Math.sin(a + .17) * rr * .96); g.lineTo(Math.cos(a - .17) * rr * .96, Math.sin(a - .17) * rr * .96); g.closePath(); g.fill(); } circ(g, 0, 0, rr, '#1a0a20'); ringS(g, 0, 0, rr - 2, col, 4); circ(g, 0, 0, rr - 6, null); g.fillStyle = rad(g, 0, 18, 0, rr, [[0, brk ? '#4a6a9a' : '#8a1a1c'], [1, '#1c0a22']]); g.fill(); icon(g, 'ignis', 0, 0, 78, brk ? pal('#cfe2f5', { x: '#8fb4da', c: '#1a1a3a' }) : pal(over ? '#ffd35a' : '#ffb35a', { x: over ? '#ff5a2a' : '#ff6a2a', c: '#2a0610' })); if (brk) for (let i = 0; i < 4; i++) { const a = i * 1.7 + .4; line(g, Math.cos(a) * 6, Math.sin(a) * 6, Math.cos(a + .3) * 46, Math.sin(a + .3) * 46, 'rgba(230,246,255,.9)', 2.4); } g.restore();
  // 名字与弱点
  lab(g, BOSS.n, x + 8, y - 15, 'ti', 40, '#ffffff', { sw: 10 }); const nw = textW(BOSS.n, 'ti', 40); lab(g, 'Lv.' + BOSS.lv, x + 22 + nw, y - 16, 'nu', 29, '#ffd98a'); lab(g, '弱点', x + w - 34, y - 17, 'tb', 21, '#ffffff', { a: 'r' }); elemBadge(g, BOSS.weak, x + w - 6, y - 25, 42 + (s.M.some(m => m.el === BOSS.weak) ? 2 * Math.sin(t * 4) : 0));
  let cx = x + w - 96; const chip = (s2, c, ic) => { const cw = 44 + textW(s2, 'tb', 18); cx -= cw + 8; drawFlag(g, cx, y - 44, cw, 30, { t, amp: 1.2, tail: 'swallow', depth: 9, n: 6, fill: c, dark: '#050a2a' }); icon(g, ic, cx + 16, y - 29, 18, MONO); T(g, s2, cx + 28, y - 22, 'tb', 18, '#ffffff'); }; if (s.slow) chip('迟缓', '#0d8f74', 'ui_clock'); if (brk) chip('无法行动', '#2f6fd0', 'tr_break');
  // 生命：层与层叠着
  slant(g, x - 7, y - 6, w + 14, h + 12, .5); g.fillStyle = '#0d0a26'; g.fill(); g.lineWidth = 2; g.strokeStyle = brk ? 'rgba(190,220,250,.9)' : 'rgba(255,214,150,.75)'; g.stroke();
  const l0 = clamp(Math.ceil(s.hpS / LY - 1e-6), 0, 8), l = Math.max(1, l0), f = clamp(s.hpS / LY - (l - 1)), fg = clamp(s.hpG / LY - (l - 1)), cur = HPC[l - 1], nx = l > 1 ? HPC[l - 2] : '#1b1236'; g.save(); slant(g, x, y, w, h, .5); g.clip(); g.fillStyle = l > 1 ? lin(g, 0, y, 0, y + h, [[0, mix(nx, '#120818', .30)], [1, mix(nx, '#120818', .56)]]) : '#1b1236'; g.fillRect(x, y, w + 20, h);
  if (fg > f) { slant(g, x + w * f, y, w * (fg - f), h, .5); g.fillStyle = '#fff3d0'; g.fill(); } if (f > 0) { slant(g, x - 20, y, w * f + 20, h, .5); g.fillStyle = lin(g, 0, y, 0, y + h, [[0, mix(cur, '#ffffff', .45)], [.28, cur], [1, mix(cur, '#3a0418', .42)]]); g.fill(); g.save(); g.clip(); for (let i = 0; i < 22; i++) { const xx = x - 60 + ((i * 44 - t * 26) % (22 * 44) + 22 * 44) % (22 * 44); slant(g, xx, y, 16, h, .5); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill(); } g.restore(); slant(g, x + w * f - 5, y, 5, h, .5); g.fillStyle = '#ffffff'; g.fill(); }
  for (let i = 1; i < 4; i++) { slant(g, x + w * i / 4, y, 2, h, .5); g.fillStyle = 'rgba(10,6,30,.35)'; g.fill(); } if (hit > .05) { g.fillStyle = `rgba(255,255,255,${.35 * hit})`; g.fillRect(x, y, w + 20, h); } g.restore();
  const lk = s.fall.length ? Math.exp(-(s.bt - s.fall[s.fall.length - 1].t) * 5) : 0; T(g, '×' + l0, x + w + 30, y + 34, 'nu', 58 * (1 + lk * .35), l <= 2 ? '#ff8a7a' : '#ffffff', { sc: INKS, sw: 12 });
  // 剩余层数：一层一面小旗，烧尽就落
  const py = y + h + 13, pxx = i => x + w - 26 - (7 - i) * 29; rope(g, pxx(0) - 14, py - 1, x + w + 6, py - 3, { w: 3, sag: 1 }); const pen = (X, Y, c, k) => { g.beginPath(); g.moveTo(X - 10, Y); g.lineTo(X + 10, Y); g.lineTo(X + 10, Y + 25 * k); g.lineTo(X, Y + 17 * k); g.lineTo(X - 10, Y + 25 * k); g.closePath(); g.fillStyle = c; g.fill(); };
  for (let i = 0; i < 8; i++) { const on = i < l0, X = pxx(i); if (on) { pen(X + 1.5, py + 2.5, 'rgba(8,8,36,.6)', 1); pen(X, py, HPC[i], 1 + .05 * Math.sin(t * 4 + i)); } else { g.beginPath(); g.moveTo(X - 9, py); g.lineTo(X + 9, py); g.lineTo(X + 7, py + 6); g.lineTo(X + 3, py + 3); g.lineTo(X - 1, py + 8); g.lineTo(X - 6, py + 3); g.closePath(); g.fillStyle = '#2a1430'; g.fill(); } }
  for (const q of s.fall) { const a = s.bt - q.t, X = pxx(q.l - 1) - a * 60, Y = py + a * a * 190 + a * 20; g.save(); g.globalAlpha *= 1 - a; g.translate(X, Y); g.rotate(-a * 5); pen(0, 0, '#ffe9a0', 1); g.restore(); glow(L, pxx(q.l - 1), py + 10, 90 * (1 - a), '#ffb04a', .5 * (1 - a)); }
  // 模式槽
  const mx = x + 74, my = y + h + 17, mw = 412, mh = 15, m = s.modeS / 100; const nm = brk ? '破防' : over ? '超载' : '模式'; if (over || brk) { drawFlag(g, x - 2, my - 8, 70, 32, { t, amp: 1.5, sp: 6, tail: 'swallow', depth: 9, n: 7, fill: over ? '#e0201c' : '#2f6fd0', dark: '#2a0410' }); T(g, nm, x + 8, my + 16, 'ti', 23, '#ffffff'); } else lab(g, nm, x + 12, my + 15, 'ti', 24, '#ffe3b0');
  slant(g, mx - 5, my - 4, mw + 10, mh + 8, .5); g.fillStyle = '#0d0a26'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = over ? '#ff7a4a' : brk ? '#a8cdf5' : 'rgba(255,214,150,.55)'; g.stroke(); g.save(); slant(g, mx, my, mw, mh, .5); g.clip(); const q = brk ? 1 - clamp(s.brkT / 2.6) : m; const c1 = brk ? '#8fd0ff' : over ? '#ff3420' : mix('#ffd45a', '#ff8a2a', m); slant(g, mx - 10, my, mw * q + 10, mh, .5); g.fillStyle = lin(g, 0, my, 0, my + mh, [[0, mix(c1, '#ffffff', .5)], [.4, c1], [1, mix(c1, '#30040c', .35)]]); g.fill(); if (over) { for (let i = 0; i < 30; i++) { const X = mx + ((i * 31 - t * 210) % (30 * 31) + 930) % 930; if (X < mx + mw * q) { poly(g, [[X, my + mh], [X + 8, my + 2 + 5 * hash(i)], [X + 17, my + mh]]); g.fillStyle = 'rgba(255,214,90,.75)'; g.fill(); } } } else if (!brk && m > .78) { g.fillStyle = `rgba(255,255,255,${.28 + .28 * Math.sin(t * 13)})`; g.fillRect(mx, my, mw * q, mh); } g.restore();
  lab(g, brk ? `${Math.max(0, 2.6 - s.brkT).toFixed(1)}s` : Math.round(s.modeS) + '%', mx + mw + 18, my + 15, 'nu', 24, over ? '#ffb08a' : '#ffffff'); g.restore();
}
// 首领蓄力：从右向左展开的逆风旗
function threat(s, g, L, t, a) {
  const b = s.boss, p = E.outBackS(seg(b.t, 0, .25)), q = clamp(b.t / b.d), w = 452 * p, x = 1186, y = 170; g.save(); g.globalAlpha *= clamp(a * 1.5) * clamp(p * 2); g.save(); g.translate(x, y); g.scale(-1, 1); drawFlag(g, 0, 0, w, 56, { t, amp: 4, sp: 7, tail: 'swallow', depth: 22, taper: .08, fill: '#c4181c', dark: '#30040e', shadow: .4, grad: lin(g, 0, 0, 452, 0, [[0, '#ff5a2a'], [.5, '#d11f1f'], [1, '#7a0f22']]) }); g.restore(); if (p > .7) { icon(g, 'boss', x - 388, y + 28, 34, pal('#ffd98a')); T(g, b.n, x - 360, y + 39, 'ti', 34, '#ffffff', { tr: 3 }); T(g, '来袭', x - 26, y + 37, 'tb', 20, '#ffd98a', { a: 'r' }); } slant(g, x - 400, y + 62, 380, 8, .5); g.fillStyle = 'rgba(12,6,28,.85)'; g.fill(); slant(g, x - 400, y + 62, 380 * q, 8, .5); g.fillStyle = q > .75 ? '#ffffff' : '#ffb03a'; g.fill(); g.restore();
}

// ---------- 队伍 ----------
const ROW = [0, 618, 704, 790];
// 奥义帆：奥义槽就是一面正在升起的帆，满槽 = 满帆
export function ogSail(g, L, S, x, y, w, h, q, m, t, o) {
  o = o || {}; const c = EL[m.el], full = q >= 1, br = Math.sin(t * (full ? 5 : 1.6) + m.i), pop = full ? Math.exp(-Math.max(0, o.age || 0) * 4) : 0; g.save(); mast(g, x, y - h * .12, x, y + h * 1.06, Math.max(5, w * .07));
  g.beginPath(); g.moveTo(x - w * .42, y); g.lineTo(x + w * .42, y); g.quadraticCurveTo(x + w * .56, y + h * .5, x + w * .5, y + h); g.quadraticCurveTo(x, y + h * .9, x - w * .5, y + h); g.quadraticCurveTo(x - w * .44, y + h * .5, x - w * .42, y); g.closePath(); g.fillStyle = 'rgba(10,16,60,.66)'; g.fill(); g.setLineDash([5, 4]); g.lineWidth = 1.4; g.strokeStyle = 'rgba(210,226,255,.65)'; g.stroke(); g.setLineDash([]);
  const k = Math.max(.05, q), yt = y + h * (1 - k), hw = lerp(.5, .42, k) * w; S.set([x - hw, yt], [x + hw, yt], [x + w * .5, y + h], [x - w * .5, y + h], [0, w * (.05 + .07 * k) + (full ? br * 2.4 + pop * 10 : br), -h * .05 - (full ? br * 1.6 : 0), w * .02]); drawSail(g, S, { fill: full ? '#ffffff' : c.a, dark: c.dk, paint: full ? paintLivery(m.el) : null, seams: 4, seamA: .22, patch: 0, shadow: 0, edge: 0, grad: full ? null : [[0, c.l], [.5, c.a], [1, c.d]] }); mast(g, x - hw - 4, yt, x + hw + 4, yt, Math.max(4, w * .06));
  if (full) { glow(L, x, y + h * .5, w * 1.7, c.a, .20 + .05 * br + pop * .5); morningStar(g, x, y - h * .14, w * .22 * (1 + pop), C.ink); morningStar(g, x, y - h * .14, w * .17 * (1 + pop), C.gold); if (pop > .05) ringS(g, x, y + h * .5, w * (1.6 - pop), rgba('#ffffff', pop), 5 * pop); } g.restore();
}
function hpBar(g, x, y, w, h, m, t) { const q = m.hp / m.st.hp, gq = m.hpG / m.st.hp, low = q < .3, c = low ? '#ff4636' : q < .55 ? '#ffb32e' : '#27cf8a'; slant(g, x - 4, y - 3, w + 8, h + 6, .5); g.fillStyle = '#070b2c'; g.fill(); if (gq > q) { slant(g, x, y, w * gq, h, .5); g.fillStyle = '#ff8a70'; g.fill(); } const v = Math.min(q, gq + .002); slant(g, x, y, Math.max(1, w * v), h, .5); g.fillStyle = lin(g, 0, y, 0, y + h, [[0, mix(c, '#ffffff', .5)], [.45, c], [1, mix(c, '#052a2a', .3)]]); g.fill(); if (low) { slant(g, x, y, w * v, h, .5); g.fillStyle = `rgba(255,255,255,${.25 + .25 * Math.sin(t * 11)})`; g.fill(); } }
function party(s, g, L, t) {
  mast(g, 30, 590, 20, 1110, 18);
  // 全队强化
  if (s.calm > .02) { const k = E.outBackS(clamp(s.calm * 1.2)); g.save(); g.globalAlpha *= clamp(s.calm * 1.6); drawFlag(g, 28, 540, 540 * k, 54, { t, amp: 4, sp: 5, tail: 'swallow', depth: 20, fill: '#0fae7c', dark: '#04362f', shadow: .3, grad: lin(g, 28, 0, 568, 0, [[0, '#0a6a58'], [.6, '#12b98a'], [1, '#ffd35a']]) }); T(g, '全队强化', 56, 577, 'ti', 29, '#ffffff'); [['tr_atk', '攻击 +30%'], ['tr_crit', '暴击 +20%'], ['ui_ff', '速度 +25%']].forEach(([ic, n], i) => { const x = 206 + i * 116; icon(g, ic, x, 567, 22, MONO); T(g, n, x + 14, 575, 'tb', 18, '#ffffff'); }); g.restore(); }
  for (let i = 1; i < 4; i++) ally(s, g, L, t, s.M[i], ROW[i]); leader(s, g, L, t, s.M[0]);
}
function ally(s, g, L, t, m, y) {
  const c = EL[m.el], ha = s.bt - m.hurt, hk = ha >= 0 ? Math.exp(-ha * 7) : 0, x = 28 + Math.sin(ha * 60) * 8 * hk, w = 398, h = 72, up = Math.exp(-(s.bt - m.up) * 2.2), hl = Math.exp(-(s.bt - m.heal) * 2.6); const f = { t, ph: m.i * 1.4, amp: 3 + s.calm * 2, sp: 3 + s.calm * 2, tail: 'swallow', depth: 22, taper: .10, n: 14 };
  drawFlag(g, x, y, w, h, { ...f, fill: '#17276f', dark: '#03061e', shadow: .34, shx: 4, shy: 7, grad: lin(g, x, 0, x + w, 0, [[0, mix('#101b58', '#c81e1e', hk * .8)], [.6, mix('#1a2d80', '#c81e1e', hk * .6)], [1, '#2a49bb']]), paint: gg => { gg.fillStyle = c.a; gg.fillRect(x, y - 20, 12, h + 40); if (m.og >= 100) { gg.fillStyle = `rgba(255,255,255,${.10 + .07 * Math.sin(t * 6)})`; gg.fillRect(x, y - 20, w, h + 40); } }, edge: s.calm > .05 ? rgba('#8affd8', s.calm) : m.og >= 100 ? c.l : null, edgeW: 2.4 });
  crest(g, m.ch, x + 52, y + 36, 27 + up * 3, { es: .74 }); lab(g, m.ch.n, x + 98, y + 34, 'ti', 30, '#ffffff', { sw: 0 }); const nw = textW(m.ch.n, 'ti', 30); T(g, 'Lv.' + m.ch.lv, x + 106 + nw, y + 33, 'nu', 20, '#a9c4ff'); T(g, comma(m.hp), x + 306, y + 34, 'nu', 22, m.hp / m.st.hp < .3 ? '#ff9a8a' : '#ffffff', { a: 'r' }); hpBar(g, x + 98, y + 45, 200, 11, m, t);
  if (hl > .05) { for (let i = 0; i < 5; i++) { const k = ((s.bt - m.heal) * .8 + i * .2) % 1; icon(g, 'ui_up', x + 116 + i * 40, y + 58 - k * 40, 16, pal('#7dffc4')); } } 
  ogSail(g, L, s.S[m.i], x + 340, y + 9, 40, 48, m.og / 100, m, t, { age: s.bt - m.full }); if (m.og < 100) lab(g, Math.floor(m.og) + '%', x + 341, y + 49, 'nu', 19, '#ffffff', { a: 'c', sw: 4 }); else lab(g, '满', x + 341, y + 47, 'ti', 25, '#ffffff', { a: 'c', sw: 7, sc: c.dk });
  if (m.say) { const q = m.say, p = E.outBackS(seg(q.t, 0, .22)) * (1 - E.inCubic(seg(q.t, q.d - .18, .18))); if (p > .02) { const tw = textW(q.s, q.ic ? 'ti' : 'tx', q.ic ? 27 : 23) + (q.ic ? 92 : 58), X = x + 408, Y = y + 13; g.save(); g.globalAlpha *= clamp(p * 1.6); drawFlag(g, X, Y, tw * p, 46, { t, ph: 2, amp: 2.4, tail: 'swallow', depth: 15, taper: .05, n: 10, fill: q.ic ? c.a : '#ffffff', dark: q.ic ? c.dk : '#2450c4', shadow: .3, shx: 3, shy: 6 }); if (p > .6) { if (q.ic) icon(g, q.ic, X + 34, Y + 23, 34, MONO); T(g, q.s, X + (q.ic ? 58 : 22), Y + (q.ic ? 33 : 31), q.ic ? 'ti' : 'tx', q.ic ? 27 : 23, q.ic ? '#ffffff' : C.ink); } g.restore(); } }
}
function leader(s, g, L, t, m) {
  const c = EL[m.el], ha = s.bt - m.hurt, hk = ha >= 0 ? Math.exp(-ha * 7) : 0, sh = Math.sin(ha * 60) * 11 * hk, S = s.S[0], br = Math.sin(t * 1.3), full = m.og >= 100; const x = 30 + sh, y = 884; S.set([x, y + 6], [x + 612, y - 6], [x + 640, y + 158], [x - 8, y + 168], [-4, 14 + br * 3 + hk * 12, -13 + br * 2, -4]); drawSail(g, S, { seams: 6, patch: 44, shadow: .42, shb: 30, shy: 10, fill: mix('#fbfdff', '#ffb3a4', hk), paint: (gg, q) => { gg.save(); gg.beginPath(); const N = 10; for (let i = 0; i <= N; i++) { const p = q.pt(lerp(.0, .27, 1) + .05 * Math.sin(i / N * Math.PI), i / N); i ? gg.lineTo(...p) : gg.moveTo(...p); } for (let i = N; i >= 0; i--) gg.lineTo(...q.pt(-.02, i / N)); gg.closePath(); gg.clip(); paintLivery(m.el)(gg, q); gg.restore(); }, edge: full ? c.a : null, edgeA: full ? .9 : .26 }); if (s.calm > .05) { S.path(g); g.lineWidth = 4; g.strokeStyle = rgba('#5affc8', s.calm * .9); g.stroke(); }
  crest(g, m.ch, x + 88, y + 84, 58, { es: .6 }); drawFlag(g, x + 8, y - 26, 128, 36, { t, amp: 2, tail: 'swallow', depth: 12, fill: C.coral, dark: '#9c1420', shadow: .25, n: 8 }); T(g, '操作角色', x + 22, y, 'ti', 23, '#ffffff');
  const X = x + 184; T(g, m.ch.n, X, y + 52, 'ti', 50, C.ink, { tr: 3 }); const nw = textW(m.ch.n, 'ti', 50, 3); T(g, 'Lv.' + m.ch.lv, X + nw + 8, y + 50, 'nu', 29, C.ink2); elemBadge(g, m.el, X + nw + 92, y + 38, 36); T(g, c.n, X + nw + 116, y + 47, 'tb', 22, c.d);
  T(g, comma(m.hp), X + 356, y + 54, 'nu', 42, m.hp / m.st.hp < .3 ? '#e0281c' : C.ink, { a: 'r' }); T(g, '/' + comma(m.st.hp), X + 360, y + 53, 'nu', 21, C.ink3); hpBar(g, X + 4, y + 67, 414, 20, m, t);
  T(g, '奥义', X, y + 121, 'ti', 26, full ? c.d : C.ink); const gx = X + 62, gw = 282; slant(g, gx - 4, y + 103, gw + 8, 20, .5); g.fillStyle = '#070b2c'; g.fill(); slant(g, gx, y + 106, Math.max(1, gw * m.og / 100), 14, .5); g.fillStyle = lin(g, gx, 0, gx + gw, 0, [[0, c.d], [.6, c.a], [1, c.l]]); g.fill(); if (full) { const k = (t * 1.2) % 1; g.save(); slant(g, gx, y + 106, gw, 14, .5); g.clip(); slant(g, gx + gw * k * 1.3 - 60, y + 106, 50, 14, .5); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill(); g.restore(); } T(g, Math.floor(m.og) + '%', gx + gw + 78, y + 124, 'nu', 32, full ? c.d : C.ink, { a: 'r' });
  if (m.say) { const q = m.say, p = E.outBackS(seg(q.t, 0, .22)) * (1 - E.inCubic(seg(q.t, q.d - .18, .18))); if (p > .02) { const tw = textW(q.s, 'tb', 24) + 60; g.save(); g.globalAlpha *= clamp(p * 1.6); drawFlag(g, x + 652, y + 50, tw * p, 50, { t, amp: 2.6, tail: 'swallow', depth: 16, taper: .05, fill: '#ffffff', shadow: .3, n: 10 }); if (p > .6) T(g, q.s, x + 676, y + 83, 'tb', 24, C.ink); g.restore(); } }
}

// ---------- 技能与奥义 ----------
function skills(s, g, L, t) {
  const m = s.lead, c = EL[m.el]; for (let i = 0; i < 4; i++) rope(g, 1242 + i * 122, 948 - i * 18 + 44, 1850, 1110, { w: 2.6, sag: 20 + i * 5 });
  m.ch.sk.forEach((id, i) => {
    const k = SKILLS[id], cd = m.cd[i], x = 1242 + i * 122, bob = Math.sin(t * 1.7 + i * 1.1) * 3, z = s.app.st('k' + i), ua = s.bt - m.use[i], ra = s.bt - m.rd[i], na = s.bt - m.no[i]; const y = 948 - i * 18 + bob, r = 47; let sc = 1 + z.h * .06 - z.p * .08; if (ua < .5) sc *= 1 + .32 * Math.exp(-ua * 9); if (ra < .6) sc *= 1 + .22 * Math.exp(-ra * 7); const dx = na < .4 ? Math.sin(na * 60) * 7 * Math.exp(-na * 9) : 0;
    // 风筝尾
    g.save(); g.translate(x + dx, y); g.scale(sc, sc); skillKite(g, k.ic, 0, 0, r, m.el, { ring: cd > 0 ? '#8a97c4' : '#ffffff' });
    if (cd > 0) { const q = cd / k.cd; g.save(); kitePath(g, 0, 0, r); g.clip(); g.fillStyle = 'rgba(8,12,48,.60)'; g.fillRect(-80, -80, 160, 160); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 90, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, q)); g.closePath(); g.fillStyle = 'rgba(8,12,48,.52)'; g.fill(); g.restore(); const a2 = -Math.PI / 2 + TAU * q; line(g, 0, 0, Math.cos(a2) * r * .74, Math.sin(a2) * r * .74, 'rgba(255,255,255,.8)', 2); T(g, cd >= 10 ? Math.ceil(cd) + '' : cd.toFixed(1), 0, 15, 'nu', 42, '#ffffff', { a: 'c', sc: 'rgba(8,12,48,.9)', sw: 8 }); }
    else { const e = clamp(ra / .55); if (ra < .55) { g.save(); g.globalAlpha *= 1 - e; kitePath(g, 0, 0, r * (1.1 + e * .8)); g.lineWidth = 8 * (1 - e); g.strokeStyle = '#ffffff'; g.stroke(); kitePath(g, 0, 0, r); g.fillStyle = `rgba(255,255,255,${.9 * (1 - e)})`; g.fill(); g.restore(); } const sw = ((t * .55 + i * .22) % 1.6); if (sw < 1) { g.save(); kitePath(g, 0, 0, r); g.clip(); g.fillStyle = 'rgba(255,255,255,.34)'; const X = lerp(-90, 90, sw); poly(g, [[X, -60], [X + 18, -60], [X - 26, 60], [X - 44, 60]]); g.fill(); g.restore(); } morningStar(g, 0, -r * 1.12, 13 + 2 * Math.sin(t * 5 + i), C.ink); morningStar(g, 0, -r * 1.12, 9.5 + 2 * Math.sin(t * 5 + i), C.gold); }
    g.restore(); if (ra < .5) glow(L, x, y, 130, c.l, .55 * (1 - ra / .5)); if (ua < .35) glow(L, x, y, 170, '#ffffff', .5 * (1 - ua / .35));
    keycap(g, x - 34, y + 38, String(i + 1), { a: 'c', h: 30, bg: cd > 0 ? '#5a668f' : '#ffffff', c: C.ink }); lab(g, k.n, x + 4, y + 78, 'tb', 19, cd > 0 ? '#aab6da' : '#ffffff', { a: 'c' }); if (na < .5) lab(g, '冷却中', x, y - 66 - na * 16, 'tb', 20, '#ff9a8a', { a: 'c', al: 1 - na * 2 });
  });
  // 奥义：主帆
  const q = m.og / 100, full = q >= 1, x = 1796, y = 800, z = s.app.st('kr'), na = s.bt - s.ogNo, dx = na < .4 ? Math.sin(na * 60) * 8 * Math.exp(-na * 9) : 0; g.save(); g.translate(x + dx, y + 80); const k = 1 + z.h * .05 - z.p * .06 + (full ? .02 * Math.sin(t * 7) : 0); g.scale(k, k); g.translate(-x, -y - 80); if (full) { g.save(); g.translate(x, y + 74); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + t * .5; g.beginPath(); g.moveTo(Math.cos(a - .06) * 90, Math.sin(a - .06) * 90); g.lineTo(Math.cos(a) * (132 + 12 * Math.sin(t * 8 + i * 2)), Math.sin(a) * (132 + 12 * Math.sin(t * 8 + i * 2))); g.lineTo(Math.cos(a + .06) * 90, Math.sin(a + .06) * 90); g.closePath(); g.fillStyle = rgba(i % 2 ? c.l : '#ffffff', .85); g.fill(); } g.restore(); }
  ogSail(g, L, s.S[4], x, y, 138, 148, q, m, t, { age: s.bt - m.full }); if (!full) { lab(g, Math.floor(m.og) + '%', x, y + 98, 'nu', 50, '#ffffff', { a: 'c', sw: 10 }); } else { icon(g, m.ch.wp, x, y + 72, 92, { a: '#ffffff', b: '#ffffff', h: '#ffffff', c: c.dk, x: '#ffffff' }); T(g, '奥义', x, y + 92, 'ac', 74, '#ffffff', { a: 'c', sc: c.dk, sw: 20 }); } g.restore();
  keycap(g, x - 62, y + 150, 'R', { a: 'c', h: 36, bg: full ? C.gold : '#ffffff', c: C.ink }); lab(g, m.ch.ougi.n, x + 16, y + 180, 'ti', 28, full ? c.x : '#ffffff', { a: 'c' }); lab(g, full ? '奥义就绪' : '蓄势中', x + 16, y + 206, 'tb', 18, full ? '#ffe08a' : '#b8c6ea', { a: 'c' }); if (na < .5) lab(g, '奥义槽未满', x, y - 34 - na * 14, 'tb', 21, '#ff9a8a', { a: 'c', al: 1 - na * 2 });
}
// 连携罗盘：四瓣各属一名队员，依次点亮
function rose(s, g, L, t) {
  const x = 1796, y = 606, r = 92, v = s.linkS, on = s.slow, near = v > 88 && !on; const k = 1 + (on ? .05 * Math.sin(t * 8) : 0) + (near ? .03 * Math.sin(t * 16) : 0); g.save(); g.translate(x, y); g.scale(k, k); if (on || near) glow(L, x, y, 240, on ? '#6affd0' : '#ffd35a', on ? .30 : .16);
  g.save(); g.rotate(Math.PI / 4 + (on ? t * .5 : 0)); star(g, 3, 6, r * .84, 'rgba(6,10,44,.5)', { k: .30 }); star(g, 0, 0, r * .84, on ? '#fff0b8' : '#26398f', { k: .30 }); g.restore();
  for (let i = 0; i < 4; i++) { const m = s.M[i], c = EL[m.el], q = clamp(v / 25 - i); g.save(); g.rotate(i * Math.PI / 2 + (on ? Math.sin(t * 2) * .05 : 0)); const pet = R => { g.beginPath(); g.moveTo(0, -16); g.quadraticCurveTo(R * .44, -R * .50, 0, -R); g.quadraticCurveTo(-R * .44, -R * .50, 0, -16); g.closePath(); }; pet(r * 1.14); g.fillStyle = '#ffffff'; g.fill(); pet(r); g.fillStyle = '#101b58'; g.fill(); if (q > 0) { g.save(); circ(g, 0, 0, lerp(16, r + 2, q), null); g.clip(); pet(r); g.fillStyle = lin(g, 0, -20, 0, -r, [[0, c.d], [.6, c.a], [1, c.l]]); g.fill(); g.restore(); } g.beginPath(); g.moveTo(0, -20); g.lineTo(0, -r + 12); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke(); g.restore(); }
  circ(g, 0, 0, 38, '#ffffff'); circ(g, 0, 0, 34, on ? '#0a6a58' : C.ink); if (on) arcS(g, 0, 0, 36, -Math.PI / 2, -Math.PI / 2 + TAU * v / 100, C.gold, 6); T(g, Math.round(v) + '', 0, 14, 'nu', 41, '#ffffff', { a: 'c' }); g.restore();
  lab(g, on ? '连携时刻' : '连携', x - 6, y + 130, 'ti', on ? 34 : 28, on ? '#ffe08a' : '#ffffff', { a: 'c', sw: 8 }); if (!on) lab(g, Math.round(v) + '%', x + 48, y + 129, 'nu', 24, near ? '#ffe08a' : '#cfdcff', { a: 'c' }); else lab(g, `剩余 ${(v / 100 * 4.8).toFixed(1)} 秒`, x - 4, y + 156, 'tb', 18, '#d8fff0', { a: 'c' });
}

// ---------- 锁定 ----------
function lock(s, g, L, t) {
  const { x, y } = s.lk, a = s.bt - s.lkIn; if (a < 0) return; const e = E.outBackS(seg(a, 0, .5)), hit = Math.exp(-Math.max(0, s.bt - s.bHurt) * 14), over = s.state === 'over', brk = s.state === 'break', c = over ? '#ff6a4a' : brk ? '#a8e0ff' : '#ffffff', R = lerp(230, 108, e) + hit * 7; g.save(); g.globalAlpha *= clamp(a * 5); g.translate(x, y);
  for (const [w, col] of [[7, 'rgba(9,12,48,.75)'], [3, c]]) for (let i = 0; i < 4; i++) { const b = i * Math.PI / 2 + t * .22; arcS(g, 0, 0, R, b + .30, b + Math.PI / 2 - .30, col, w); }
  for (let i = 0; i < 4; i++) { const b = i * Math.PI / 2 + t * .22; g.save(); g.rotate(b); g.beginPath(); g.moveTo(R - 20, 0); g.lineTo(R + 7, -9); g.lineTo(R + 1, 0); g.lineTo(R + 7, 9); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = 'rgba(9,12,48,.8)'; g.stroke(); g.fillStyle = over ? '#ff5a3a' : C.gold; g.fill(); g.restore(); }
  morningStar(g, 0, 0, 21 + hit * 5, 'rgba(9,12,48,.85)', 0); morningStar(g, 0, 0, 15 + hit * 5, over ? '#ff5a3a' : C.gold, 0); circ(g, 0, 0, 3.4, '#ffffff');
  const f = clamp(a * 3 - .6); if (f > 0) { line(g, R * .74, -R * .74, R * .74 + 30, -R * .74 - 26, c, 2.4); drawFlag(g, R * .74 + 30, -R * .74 - 50, 156 * f, 38, { t, amp: 2, tail: 'swallow', depth: 12, n: 8, fill: over ? '#c4181c' : C.ink, dark: '#03061e' }); if (f > .8) { T(g, '锁定', R * .74 + 44, -R * .74 - 23, 'ti', 25, '#ffffff'); T(g, 'LOCK', R * .74 + 100, -R * .74 - 24, 'nu', 18, '#a9c4ff', { tr: 1 }); } } g.restore();
}

// ---------- 伤害数字：普通 = 细白；暴击 = 金色爆星；弱点 = 蓝色涟漪 ----------
function hits(s, g, L, t) {
  const only = s.app.settings.dmg === 1; for (const h of [...s.hits].sort((p, q) => (p.k === 'n' ? 0 : 1) - (q.k === 'n' ? 0 : 1) || p.t0 - q.t0)) {
    const a = s.bt - h.t0; if (a < 0 || (only && h.k === 'n')) continue; const life = h.k === 'n' ? .72 : .95; if (a > life) continue; const pop = a < .10 ? lerp(2.1, .92, a / .10) : lerp(.92, 1, clamp((a - .10) / .08)), al = 1 - E.inQuad(clamp((a - life + .28) / .28)), dy = -E.outCubic(clamp(a / life)) * (h.k === 'n' ? 46 : 30), dx = h.dx * 26 * E.outCubic(a / life); g.save(); g.translate(h.x + dx, h.y + dy); g.scale(pop * h.s, pop * h.s); g.globalAlpha *= al; const v = comma(h.v);
    if (h.k === 'n') T(g, v, 0, 14, 'ni', 42, '#ffffff', { a: 'c', sc: 'rgba(16,24,84,.95)', sw: 8 });
    if (h.k === 'c') { const w = textW(v, 'ni', 66); g.save(); g.scale(1, .56); g.rotate(hash(h.hs) * 3); star(g, 0, 0, w * .78 * (1 + .25 * E.outCubic(clamp(a * 5))), 'rgba(255,74,34,.92)', { n: 11, k: .52 }); star(g, 0, 0, w * .62, '#ffd84a', { n: 11, k: .52 }); g.restore(); T(g, v, 0, 22, 'ni', 66, lin(g, 0, -28, 0, 26, [[0, '#ffffff'], [.45, '#fff2a8'], [1, '#ffb01e']]), { a: 'c', sc: '#8a1408', sw: 13 }); T(g, '暴击', -w / 2 + 4, -30, 'ac', 33, '#ffffff', { sc: '#c2260e', sw: 9, a: 'c' }); }
    if (h.k === 'w') { const w = textW(v, 'ni', 62), e = E.outCubic(clamp(a / .5)); g.save(); g.scale(1, .5); for (let i = 0; i < 2; i++) ringS(g, 0, 8, w * (.34 + i * .22) * (.5 + e), rgba(i ? '#8fe4ff' : '#1d83ff', (1 - e) * .95), 12 * (1 - e) + 2); g.restore(); T(g, v, 0, 21, 'ni', 62, lin(g, 0, -26, 0, 24, [[0, '#ffffff'], [.5, '#c4f3ff'], [1, '#49c2ff']]), { a: 'c', sc: '#073a9e', sw: 13 }); const X = w / 2 + 4; elemBadge(g, 'water', X + 6, -20, 30); T(g, '弱点', X + 24, -12, 'tb', 21, '#ffffff', { sc: '#0a3fae', sw: 7 }); }
    g.restore();
  }
}
// 施放技能时掠过的名旗
function act(s, g, L, t, a) {
  const q = s.act; if (!q || s.mom) return; const k = SKILLS[q.id], m = s.lead, c = EL[m.el], p = E.outQuint(seg(q.t, 0, .26)), o = E.inCubic(seg(q.t, .82, .3)); g.save(); g.globalAlpha *= a * (1 - o); g.translate(lerp(-260, 0, p) + o * 300, 0); const w = 150 + textW(k.n, 'ti', 48, 4), x = 960 - w / 2, y = 742; drawFlag(g, x, y, w, 74, { t, amp: 4, sp: 5, tail: 'swallow', depth: 28, taper: .06, fill: c.a, dark: c.dk, shadow: .34, grad: lin(g, x, 0, x + w, 0, [[0, c.d], [1, c.a]]), paint: gg => { gg.fillStyle = 'rgba(255,255,255,.9)'; gg.fillRect(x, y + 6, w, 3); gg.fillRect(x, y + 65, w, 3); } }); icon(g, k.ic, x + 56, y + 37, 54, MONO); T(g, k.n, x + 96, y + 54, 'ti', 48, '#ffffff', { tr: 4 }); g.restore();
}

// ---------- 暂停 ----------
export function drawPause(s, g, L) {
  const p = s.pz, t = s.app.t; g.save(); g.fillStyle = rgba('#0a1246', .72 * p); g.fillRect(0, 0, W, H); const S = s.S[11], e = E.outBackS(p), br = Math.sin(t); S.set([610, 300], [1310, 288], [1340, lerp(320, 826, e)], [586, lerp(320, 838, e)], [-5, 16 + br * 4, -28, -8]); drawSail(g, S, { seams: 6, patch: 80, shadow: .5 }); mast(g, 570, 294, 1350, 278, 22); g.globalAlpha *= clamp(p * 2 - 1); morningStar(g, 700, 372, 22, C.gold); T(g, '暂停', 734, 394, 'ti', 58, C.ink, { tr: 6 }); T(g, 'PAUSE', 884, 390, 'la', 20, C.ink3, { tr: 5 });
  [['pgo', '继续战斗', 'Esc'], ['pre', '重新开始', ''], ['pout', '撤退，返回编队', '']].forEach(([id, n, k], i) => { const z = s.app.st(id), hv = Math.max(z.h, s.app.focus === id ? 1 : 0), y = 474 + i * 110; drawFlag(g, 720, y + z.p * 4, 440 + hv * 40 - z.p * 18, 80, { t, ph: i, amp: 3 + hv * 3, tail: 'swallow', depth: 28, taper: .08, fill: mix('#e6eefc', C.azure, hv), dark: hv > .5 ? '#0a2a90' : '#2450c4', shadow: .22 }); T(g, n, 762, y + 54, 'ti', 40, mix(C.ink, '#ffffff', hv), { tr: 2 }); if (k) keycap(g, 1090, y + 41, k, { a: 'r', h: 30, bg: hv > .5 ? '#ffffff' : C.ink, c: hv > .5 ? C.azure : '#ffffff' }); }); g.restore();
}
