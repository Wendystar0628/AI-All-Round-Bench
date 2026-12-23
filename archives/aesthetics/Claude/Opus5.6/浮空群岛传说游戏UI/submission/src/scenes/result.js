// 结算：金色日落里返航。贡献写成旗的长度，评价是一枚越转越亮的罗盘，三只宝箱依次打开
import { TAU, clamp, lerp, E, seg, pulse, rgba, mix, comma, hash, clockMs, vec, approach } from '../core/util.js';
import { C, T, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, arcS, lin, rad, poly, Sail, drawSail } from '../core/gfx.js';
import { W, H, FocusStar, windLines } from '../core/app.js';
import { mast, keycap } from '../core/widgets.js';
import { icon, pal, MONO } from '../art/icons.js';
import { EL, RAR, DIFF, crest, rarity } from '../art/livery.js';
import { ITEMS, QUESTS } from '../data/data.js';

const TM = { head: .1, rows: .6, mvp: 1.8, grade: [2.05, 2.4, 2.72, 3.04, 3.8], exp: 4.45, box: [5.4, 6.45, 7.55], end: 11.3 };
const G0 = TM.box[2], KN = [.42, .72, .98], OPEN = 1.26, BACK = 2.95; // 金箱：三次叩击 → 打开 → 归位
const LOOT = [[['ore', 8], ['feather', 12], ['coin', 18000]], [['horn', 3], ['fang', 2], ['scroll', 1]], [['scale', 1], ['core', 2], ['sigil2', 1]]];
const GR = [{ s: 'C', a: '#8fa3cf', d: '#33457f', l: '#dbe6ff' }, { s: 'B', a: '#2f8bff', d: '#0b3a9e', l: '#a8d6ff' }, { s: 'A', a: '#12b98a', d: '#04604a', l: '#9ff5d2' }, { s: 'S', a: '#ff6a2a', d: '#9c1a14', l: '#ffd08a' }, { s: 'S+', a: '#ffbf2e', d: '#a3480a', l: '#fff3b0' }];
const GAIN = 6840;

export class ResultScene {
  constructor() { this.spoil = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.fs = new FocusStar(); }
  enter(d) {
    const sv = this.app.save; this.R = d.dealt ? d : { dealt: [9187540, 5216308, 7094426, 4730118], party: [...sv.party], time: 276.52 }; this.u = 0; this.p0 = -1; this.skipT = -9; this.done = false; this.left = false; this.fs = new FocusStar(); this.sel = 0;
    const mx = Math.max(...this.R.dealt), sum = this.R.dealt.reduce((a, b) => a + b, 0); this.rows = this.R.party.map((id, i) => { const ch = sv.chars[id], e0 = ch.exp[0] / ch.exp[1], up = ch.exp[0] + GAIN >= ch.exp[1]; return { id, ch, v: this.R.dealt[i], q: this.R.dealt[i] / mx, pc: this.R.dealt[i] / sum, mvp: this.R.dealt[i] === mx, e0, up, e1: up ? (ch.exp[0] + GAIN - ch.exp[1]) / (ch.exp[1] * 1.03) : (ch.exp[0] + GAIN) / ch.exp[1] }; });
    this.checks = [['通关时间', clockMs(this.R.time)], ['承受伤害', '轻微'], ['连锁奥义', '全员连锁'], ['首领破防', '达成']];
  }
  get quest() { const q = this.app.save.quest; return { q: QUESTS[q[0]][q[1]], d: DIFF[q[0]] }; }
  skip() { if (this.done || this.u < .5) return; this.u = Math.max(this.u, TM.end - .01); this.p0 = this.u; this.skipT = this.app.t; this.app.flash('#fff6dc', .85, .45); }
  tap() { this.skip(); }
  enterKey() { this.skip(); }
  key(k) { if (!this.done) { this.skip(); return true; } if (k === 'r' || k === 'R') { this.again(); return true; } if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'a' || k === 'd') { this.app.kbd = true; this.sel ^= 1; this.app.focus = 'o' + this.sel; return true; } if (k === 'Enter' || k === ' ') { this.sel ? this.back() : this.again(); return true; } }
  again() { if (this.left) return; this.left = true; this.app.go('battle', { cols: ['#ff8a3a', '#ff5740', '#5a0a1c'], dur: .6 }); }
  back() { if (!this.done) return this.skip(); if (this.left) return; this.left = true; this.app.go('quest', { dir: -1, data: { tier: this.app.save.quest[0], sel: this.app.save.quest[1] } }); }
  X(T) { return this.p0 < T && this.u >= T; }
  update(dt) {
    const a = this.app; this.p0 = this.u; this.u += dt; const X = T => this.X(T); if (X(TM.mvp)) { a.shake(9, .3); }
    TM.grade.forEach((T, i) => { if (X(T)) { a.shake(i === 4 ? 26 : 5 + i * 2, i === 4 ? .7 : .22); if (i === 4) { a.flash('#fff2c0', .9, .4); a.shock(1414, 366, .05, .9); a.punch(.05, .5); a.radial(.12, .4, 1414 / W, 1 - 366 / H, .004); } } });
    if (X(TM.exp + .75)) a.shake(4, .2); [0, 1].forEach(i => { if (X(TM.box[i] + .42)) { a.shake(7 + i * 4, .3); a.flash(i ? '#dfeaff' : '#ffe2c4', .28 + i * .14, .25); } });
    KN.forEach((k, i) => { if (X(G0 + k)) a.shake(6 + i * 6, .24); }); if (X(G0 + OPEN)) { a.flash('#fffbe6', 1, .7); a.shake(36, 1); a.punch(.10, .8); a.radial(.24, .8, .5, .44, .008); a.shock(960, 640, .07, 1.1); a.impact(.05, '#7a3a00', '#fffbe0', .5); }
    if (this.u >= TM.end) this.done = true;
    if (this.done) { [0, 1].forEach(i => a.zone('o' + i, i ? 1560 : 1190, 966, i ? 300 : 340, 92, () => (i ? this.back() : this.again()), { group: 'o', first: !i, sel: this.sel === i, onFocus: () => { this.sel = i; } })); }
    this.fs.update(dt, this.sel ? 1556 : 1186, 1012, this.done);
    const f = E.inOutCubic(seg(this.u, G0, .4)) * (1 - E.inOutCubic(seg(this.u, G0 + BACK, .5))); this.foc = f;
  }
  fxNow() { const u = this.u - G0 - OPEN, o = 1 - seg(this.u, G0 + BACK - .05, .4); if (u < 0 || o <= 0) return []; return [{ name: 'light', uT: this.app.t * .8, uP: clamp(u / .9), uA: o, uC: [.5, .44], uK0: vec('#c26a08'), uK1: vec('#ffb21e'), uK2: vec('#ffe07a'), uK3: [1, 1, 1] }]; }

  draw(g, L) {
    const t = this.app.t, u = this.u, px = this.app.par.x, py = this.app.par.y, bg = 1 - this.foc; windLines(g, t, 7, .7 * bg, .9, { y0: 60, y1: 900 });
    if (bg > .004) { g.save(); g.globalAlpha *= bg; g.save(); g.translate(px * -4, py * -3); this.head(g, L, t, u); this.list(g, L, t, u); g.restore(); g.save(); g.translate(px * -6, py * -4); this.grade(g, L, t, u); g.restore(); this.spoils(g, L, t, u); g.restore(); }
    if (u >= G0 - .02) this.gold(g, L, t, u); this.foot(g, L, t, u);
  }
  head(g, L, t, u) {
    const p = E.outQuint(seg(u, TM.head, .7)); if (p <= 0) return; const { q, d } = this.quest, f = { t, amp: 8, k: .8, sp: 3, taper: .12, tail: 'swallow', depth: 54, n: 22 }; drawFlag(g, -20, 34, 900 * p, 132, { ...f, fill: C.coral, dark: '#8a1220', shadow: .3, shy: 12, grad: lin(g, 0, 0, 880, 0, [[0, '#d9302c'], [.6, '#ff5740'], [1, '#ffae4a']]), paint: gg => { gg.fillStyle = 'rgba(255,255,255,.95)'; gg.fillRect(-20, 48, 1000, 4); gg.fillRect(-20, 146, 1000, 4); } });
    const wv = { x: -20, w: 900, ...f }, a = seg(u, TM.head + .25, .3); if (a > 0) { g.save(); g.globalAlpha *= a; morningStar(g, 70, 100, 36, '#8a1220'); morningStar(g, 70, 100, 30, C.gold, t * .2); flagText(g, '任务完成', 118, 128, 'ti', 86, '#ffffff', { tr: 8, sc: '#8a1220', sw: 10 }, wv); flagText(g, 'QUEST COMPLETE', 506, 122, 'la', 22, '#ffe9d0', { tr: 4 }, wv); g.restore(); }
    const b = E.outCubic(seg(u, TM.head + .4, .4)); if (b > 0) { g.save(); g.globalAlpha *= b; g.translate((1 - b) * -40, 0); drawFlag(g, 62, 190, 96, 40, { t, amp: 1.8, tail: 'swallow', depth: 13, n: 8, fill: d.a, dark: d.d, shadow: .2 }); T(g, d.n, 78, 220, 'ti', 27, '#ffffff'); T(g, q.n, 174, 223, 'ti', 38, C.ink, { sc: 'rgba(255,255,255,.92)', sw: 8 }); const x = 190 + textW(q.n, 'ti', 38); icon(g, 'ui_clock', x + 18, 210, 32, pal(C.ink)); T(g, '通关时间', x + 42, 219, 'tb', 22, C.ink, { sc: 'rgba(255,255,255,.92)', sw: 7 }); const tp = E.outCubic(seg(u, TM.head + .5, .8)); T(g, clockMs(this.R.time * tp), x + 142, 224, 'nu', 44, C.ink, { sc: 'rgba(255,255,255,.92)', sw: 9 }); g.restore(); }
  }
  // 贡献：旗越长，出力越多
  list(g, L, t, u) {
    const p0 = E.outCubic(seg(u, TM.rows - .3, .4)); if (p0 <= 0) return; mast(g, 66, 246, 52, lerp(250, 690, p0), 20);
    this.rows.forEach((r, i) => {
      const p = E.outBackS(seg(u, TM.rows + i * .11, .55)); if (p <= 0) return; const c = EL[r.ch.el], y = 262 + i * 104, h = 88, x = 62 - i * 3, n = E.outCubic(seg(u, TM.rows + .25 + i * .11, .9)), w = (560 + 300 * r.q * n) * Math.min(1, p), mv = r.mvp ? E.outBack(seg(u, TM.mvp, .4)) : 0, m2 = clamp(mv), f = { t, ph: i, amp: 4 + m2 * 2, sp: 3, taper: .10, tail: 'swallow', depth: 30, n: 18 };
      drawFlag(g, x, y, w, h, { ...f, fill: '#fbfdff', dark: m2 > .5 ? '#8a4a04' : '#2450c4', shadow: .26, shx: 5, shy: 9, grad: m2 > .01 ? lin(g, x, 0, x + w, 0, [[0, mix('#ffffff', '#ffe28a', m2)], [1, mix('#ffffff', '#ffb51e', m2)]]) : null, paint: gg => { gg.fillStyle = c.a; gg.fillRect(x, y - 20, 14, h + 40); } }); cringle(g, x + 3, y + 10, 7); cringle(g, x + 3, y + h - 10, 7);
      const a = seg(u, TM.rows + .2 + i * .11, .3); if (a <= 0) return; g.save(); g.globalAlpha *= a; crest(g, r.ch, x + 66, y + 45, 34, { es: .7 }); T(g, r.ch.n, x + 116, y + 39, 'ti', 35, C.ink); const nw = textW(r.ch.n, 'ti', 35);
      // 经验与升级
      const ep = E.inOutCubic(seg(u, TM.exp + i * .06, .95)), lv = r.up && ep > .55, cur = r.up ? (ep < .55 ? lerp(r.e0, 1, ep / .55) : lerp(0, r.e1, (ep - .55) / .45)) : lerp(r.e0, r.e1, ep); T(g, 'Lv.' + (r.ch.lv + (lv ? 1 : 0)), x + 126 + nw, y + 38, 'nu', 27, lv ? '#d8480e' : C.ink2); const bx = x + 116, bw = 262; for (let k = 0; k < 30; k++) { const X = bx + k * bw / 30; poly(g, [[X + 3, y + 53], [X + 8, y + 53], [X + 5, y + 66], [X, y + 66]]); g.fillStyle = k / 30 < cur ? c.a : rgba(C.ink, .16); g.fill(); } if (ep > 0) T(g, '经验 +' + comma(GAIN * ep), bx + bw + 14, y + 66, 'nu', 21, c.d); if (lv) { const e = E.outBack(seg(ep, .55, .25)); g.save(); g.translate(x + 236 + nw, y + 28); g.scale(e, e); drawFlag(g, -26, -17, 122, 34, { t, amp: 2, tail: 'swallow', depth: 11, n: 8, fill: '#ff6a2a', dark: '#8a1408' }); T(g, '升级！', -10, 9, 'ti', 25, '#ffffff'); icon(g, 'ui_up', 72, 0, 20, MONO); g.restore(); if (ep < .8) glow(L, x + 200, y + 44, 220, '#ffb03a', .3 * (1 - (ep - .55) / .25)); }
      T(g, comma(r.v * n), x + w - 60, y + 43 + flagWave({ ...f }, .85), 'nu', 41, C.ink, { a: 'r' }); T(g, (r.pc * 100 * n).toFixed(1) + '%', x + w - 60, y + 70 + flagWave({ ...f }, .85), 'nu', 22, C.ink2, { a: 'r' }); g.restore();
      if (mv > 0) { const X = x + w + 34, Y = y + 42; g.save(); g.translate(X, Y); g.scale(lerp(2.2, 1, clamp(mv)), lerp(2.2, 1, clamp(mv))); g.globalAlpha *= clamp(mv * 2); star(g, 3, 6, 62, 'rgba(90,30,0,.3)', { n: 12, k: .72 }); star(g, 0, 0, 62, '#a3480a', { n: 12, k: .72 }); star(g, 0, 0, 55, '#ffcf3a', { n: 12, k: .72, rot: t * .3 }); circ(g, 0, 0, 37, '#ff5740'); T(g, 'MVP', 0, 12, 'nu', 35, '#ffffff', { a: 'c' }); g.restore(); if (u < TM.mvp + .6) glow(L, X, Y, 200, '#ffd35a', .5 * (1 - seg(u, TM.mvp, .6))); }
    });
  }
  // 综合评价：条件逐条达成，罗盘一级一级往上拨
  grade(g, L, t, u) {
    const p = E.outBackS(seg(u, TM.grade[0] - .35, .5)); if (p <= 0) return; let k = 0; TM.grade.forEach((T0, i) => { if (u >= T0) k = i; }); const age = u - TM.grade[k], q = GR[k], top = k === 4, cx = 1414, cy = 366, R = 196 * p; const pop = 1 + (top ? .3 : .12) * Math.exp(-Math.max(0, age) * 9);
    if (top) { const e = E.outCubic(seg(age, 0, .5)); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU + t * .12, r1 = R * (1.24 + (i % 2 ? .42 : .22) * e); g.beginPath(); g.moveTo(cx + Math.cos(a - .075) * R, cy + Math.sin(a - .075) * R); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a + .075) * R, cy + Math.sin(a + .075) * R); g.closePath(); g.fillStyle = i % 2 ? '#ffffff' : '#ffc83a'; g.fill(); } glow(L, cx, cy, 460, '#ffc24a', .17 + .02 * Math.sin(t * 3)); }
    circ(g, cx + 8, cy + 18, R * 1.04, 'rgba(60,30,90,.25)'); g.fillStyle = '#ffffff'; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + u * .06, r1 = R * (i % 4 ? i % 2 ? 1.06 : 1.10 : 1.19); g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a + .08) * R * .98, cy + Math.sin(a + .08) * R * .98); g.lineTo(cx + Math.cos(a - .08) * R * .98, cy + Math.sin(a - .08) * R * .98); g.closePath(); g.fill(); }
    circ(g, cx, cy, R, '#ffffff'); circ(g, cx, cy, R * .94, null); g.fillStyle = lin(g, cx - R, cy - R, cx + R, cy + R, [[0, mix(q.d, C.ink, .3)], [1, '#0a1238']]); g.fill(); g.save(); circ(g, cx, cy, R * .94, null); g.clip(); g.fillStyle = rad(g, cx, cy, 0, R, [[0, rgba(q.a, .75)], [1, rgba(q.a, 0)]]); g.fillRect(cx - R, cy - R, R * 2, R * 2); g.save(); g.translate(cx, cy); g.rotate(t * .1); g.fillStyle = rgba(q.l, .10); for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(-26, -R); g.lineTo(26, -R); g.fill(); } g.restore(); g.restore(); ringS(g, cx, cy, R * .86, q.l, 4);
    if (u >= TM.grade[0]) { const sx = top ? 1 : Math.abs(Math.cos(clamp(age / .16) * Math.PI / 2 - Math.PI / 2)) * .9 + .1, sz = top ? 226 : 262, big = top ? lerp(3, 1, E.outQuart(clamp(age / .2))) : 1; g.save(); g.translate(cx, cy + 6); g.scale(sx * pop * big, pop * big); g.globalAlpha *= clamp(age / .06 + .2); T(g, q.s, 8, 14, 'ac', sz, 'rgba(0,0,20,.35)', { a: 'c', b: 'm' }); T(g, q.s, 0, 0, 'ac', sz, lin(g, 0, -120, 0, 120, [[0, '#ffffff'], [.5, q.l], [1, q.a]]), { a: 'c', b: 'm', sc: q.d, sw: 26 }); T(g, q.s, 0, 0, 'ac', sz, lin(g, 0, -120, 0, 120, [[0, '#ffffff'], [.5, q.l], [1, q.a]]), { a: 'c', b: 'm' }); g.restore(); }
    // 刻度：C B A S S+
    GR.forEach((z, i) => { const a = Math.PI * (.80 - i * .15), X = cx + Math.cos(a) * R * 1.0, Y = cy + Math.sin(a) * R * 1.0, on = i <= k && u >= TM.grade[0]; circ(g, X, Y, 25, '#ffffff'); circ(g, X, Y, 21.5, on ? z.a : '#c3cfe8'); T(g, z.s, X, Y + 10, 'nu', 27, '#ffffff', { a: 'c' }); });
    drawFlag(g, cx - 260, cy - 292, 250, 50, { t, amp: 3, tail: 'swallow', depth: 17, fill: C.ink, dark: '#03061e', shadow: .25, n: 10 }); T(g, '综合评价', cx - 232, cy - 256, 'ti', 34, '#ffffff', { tr: 4 });
    this.checks.forEach(([n, v], i) => { const e = E.outBackS(seg(u, TM.grade[i + 1] - .12, .36)); if (e <= 0) return; const x = 1622 + [6, 22, 22, 6][i], y = 208 + i * 84; drawFlag(g, x, y, 262 * e, 68, { t, ph: i * 1.3, amp: 3, tail: 'swallow', depth: 22, n: 12, fill: '#ffffff', shadow: .24, shx: 4, shy: 7, paint: gg => { gg.fillStyle = GR[i + 1].a; gg.fillRect(x, y - 10, 9, 90); } }); if (e > .7) { T(g, n, x + 24, y + 27, 'tb', 18, C.ink2); T(g, v, x + 24, y + 56, /[\d:]/.test(v) ? 'nu' : 'ti', /[\d:]/.test(v) ? 31 : 28, C.ink); morningStar(g, x + 206, y + 35, 18, GR[i + 1].d); morningStar(g, x + 206, y + 35, 14, GR[i + 1].a); } });
  }
  // ---------- 战利品 ----------
  slot(k, j) { return [48 + k * 618 + 272 + j * 118, 818]; }
  chestAt(k) { return [48 + k * 618 + 118, 866]; }
  spoils(g, L, t, u) {
    const p = E.outBackS(seg(u, TM.box[0] - .75, .6)); if (p <= 0) return; const y = lerp(1140, 716, p), s = this.spoil, br = Math.sin(t * 1.1); s.set([30, y + 6], [1894, y - 10], [1916, y + 226], [12, y + 238], [-6 + br, 8, -12 + br * 2, 6]); drawSail(g, s, { seams: 12, patch: 50, shadow: .3, shb: 34 }); mast(g, 10, y, 1912, y - 18, 16);
    [1, 2].forEach(i => { const X = 48 + i * 618 - 24; g.setLineDash([8, 6]); line(g, X, y + 26, X - 4, y + 208, rgba(C.ink, .28), 1.8); g.setLineDash([]); }); g.save(); g.translate(0, y - 716);
    for (let k = 0; k < 3; k++) { const T0 = TM.box[k] + (k === 2 ? BACK + .1 : 0), v = u - TM.box[k], [cx, cy] = this.chestAt(k); morningStar(g, 48 + k * 618 + 236, 755, 11, RAR[k].t); T(g, RAR[k].n + '宝箱', 48 + k * 618 + 252, 764, 'ti', 27, RAR[k].t, { tr: 2 }); T(g, RAR[k].en + ' CHEST', 48 + k * 618 + 356, 762, 'la', 14, C.ink3, { tr: 2 }); if (k === 2 && u >= G0 && u < G0 + BACK + .5) continue; const op = k < 2 ? E.outBack(seg(v, .42, .35)) : u >= G0 + BACK ? 1 : 0, sh = k < 2 && v > 0 && v < .42 ? Math.sin(v * 70) * 5 * (v / .42) : 0; chest(g, L, k, cx + sh, cy, .92, op, t, { idle: v < 0 }); if (k < 2 && v > .4 && v < 1.1) { const a = 1 - (v - .4) / .7; glow(L, cx, cy - 60, 240, RAR[k].l, .5 * a); ringS(g, cx, cy - 40, 60 + 150 * (1 - a), rgba('#ffffff', a), 9 * a); }
      if (k < 2) LOOT[k].forEach((q, j) => { const e = seg(v, .46 + j * .10, .42); if (e <= 0) return; const [x, sy] = this.slot(k, j), X = lerp(cx, x, E.outCubic(e)), Y = lerp(cy - 60, sy, e) - Math.sin(e * Math.PI) * 130; this.item(g, L, q, X, Y, lerp(40, 88, E.outBack(e)), clamp(e * 2 - 1), t, e, j); }); else if (u >= G0 + BACK + .5) LOOT[2].forEach((q, j) => { const [x, sy] = this.slot(2, j); this.item(g, L, q, x, sy, 88, 1, t, 1, j); }); }
    g.restore();
  }
  item(g, L, q, x, y, sz, la, t, e, j, big) { const I = ITEMS[q[0]]; g.save(); g.translate(x, y); if (e < 1) g.rotate((1 - e) * 5); rarity(g, I.r, 0, 0, sz, [I.ic, I.c], { t, sheen: I.r === 2 ? (t * .5 + j * .3) % 1.5 : e >= 1 ? ((t * .3 + j * .2) % 2.4) : null }); g.restore(); if (la > 0) { const w = big ? 34 : textW(I.n, 'tb', 19) > 112 ? 16 : 19; T(g, I.n, x, y + sz * .5 + (big ? 58 : 24), big ? 'ti' : 'tb', w, big ? '#ffffff' : C.ink, { a: 'c', al: la, ...(big ? { sc: '#7a3a00', sw: 11 } : {}) }); T(g, '×' + comma(q[1]), x, y + sz * .5 + (big ? 100 : 48), 'nu', big ? 38 : 24, big ? '#fff3b0' : RAR[I.r].t, { a: 'c', al: la, ...(big ? { sc: '#7a3a00', sw: 9 } : {}) }); } }
  // 金箱：全场让开，三声叩击之后光从箱缝里涌出来
  gold(g, L, t, u) {
    const v = u - G0; if (v >= BACK + .5) return; const f = E.inOutCubic(seg(v, 0, .38)), b = E.inOutCubic(seg(v, BACK, .5)), k = f * (1 - b), [sx, sy] = this.chestAt(2); const hop = E.inOutCubic(seg(v, OPEN, .35)) * (1 - b), X = lerp(sx, 960, k), Y = lerp(sy, 860, k) + hop * 118, S = lerp(.92, 2.5, k) - hop * .3; if (v < OPEN) { g.fillStyle = rgba('#0a0a34', .82 * f); g.fillRect(0, 0, W, H); }
    let kn = 0, ka = 9; KN.forEach((q, i) => { if (v >= q) { kn = i + 1; ka = v - q; } }); const jolt = Math.exp(-ka * 12) * kn, op = v >= OPEN ? E.outBack(clamp((v - OPEN) / .3)) : 0; const charge = clamp(v / OPEN);
    if (v < OPEN && f > .2) { for (let i = 0; i < 36; i++) { const c = (t * (.5 + hash(i) * .7) + hash(i * 3)) % 1, a = hash(i * 7) * TAU, r = lerp(900, 120, c); line(g, X + Math.cos(a) * r, Y - 150 + Math.sin(a) * r * .8, X + Math.cos(a) * (r + 60), Y - 150 + Math.sin(a) * (r + 60) * .8, rgba('#ffd35a', c * f * .8), 3 + 3 * c); } glow(L, X, Y - 140, 300 + 300 * charge, '#ffb52a', .16 + .16 * kn); for (let i = 0; i < kn; i++) { const a = -Math.PI / 2 + (i - 1) * .55; g.save(); g.translate(X, Y - 170); g.rotate(a + Math.PI / 2); g.fillStyle = lin(g, 0, 0, 0, -900, [[0, `rgba(255,232,150,${.75 * clamp(ka * 8)})`], [1, 'rgba(255,220,120,0)']]); g.beginPath(); g.moveTo(-6, 0); g.lineTo(-66, -900); g.lineTo(66, -900); g.lineTo(6, 0); g.fill(); g.restore(); } }
    if (v >= OPEN && b < 1) { const a = (1 - b) * clamp((v - OPEN) / .15); g.save(); g.globalAlpha *= a; g.fillStyle = lin(g, 0, Y - 180, 0, -60, [[0, 'rgba(255,255,255,.95)'], [1, 'rgba(255,246,200,.0)']]); g.beginPath(); g.moveTo(X - 210, Y - 170); g.lineTo(X - 640, -60); g.lineTo(X + 640, -60); g.lineTo(X + 210, Y - 170); g.fill(); g.restore(); glow(L, X, Y - 220, 620, '#ffe08a', .13 * a); }
    chest(g, L, 2, X + Math.sin(ka * 80) * jolt * 5, Y - jolt * 7, S * (1 + jolt * .012), op, t, { leak: kn / 3 * (v < OPEN ? 1 : 0) });
    if (v >= OPEN) { const d = v - OPEN; for (let i = 0; i < 70; i++) { const h = hash(i * 5 + 77), h2 = hash(i * 5 + 78), a = -Math.PI / 2 + (h - .5) * 2.3, r = (500 + h2 * 1100) * (1 - Math.exp(-d * 2)), x = 960 + Math.cos(a) * r, y = 640 + Math.sin(a) * r + d * d * 210; g.save(); g.globalAlpha *= clamp(2.4 - d) * (1 - b); g.translate(x, y); g.rotate(d * 6 * (h - .5) + i); star(g, 0, 0, 8 + h2 * 18, i % 3 ? '#ffffff' : '#ff8a1e', { k: .3 }); g.restore(); }
      LOOT[2].forEach((q, j) => { const e = seg(d, .08 + j * .13, .5); if (e <= 0) return; const cx = 960 + [0, -480, 480][j], cy = [318, 400, 400][j], [x1, y1] = this.slot(2, j), eo = E.outCubic(e); let x = lerp(960, cx, eo), y = lerp(640, cy, eo) - Math.sin(e * Math.PI) * 90, sz = lerp(60, j ? 216 : 240, E.outBack(e)); x = lerp(x, x1, b); y = lerp(y + Math.sin(t * 2 + j) * 6 * (1 - b), y1, b); sz = lerp(sz, 88, b); glow(L, x, y, sz * 1.1, '#ffd35a', .05 * (1 - b)); this.item(g, L, q, x, y, sz, clamp(e * 3 - 2) * (1 - clamp(b * 4)), t, e, j, true); });
      const tp = E.outBack(seg(d, .5, .35)) * (1 - seg(d, BACK - OPEN - .25, .25)); if (tp > 0) { g.save(); g.translate(960, 112); g.scale(tp, tp); T(g, '金色宝箱', 0, 0, 'ac', 88, '#ffffff', { a: 'c', sc: '#8a3a04', sw: 24, tr: 8 }); T(g, 'LEGENDARY SPOILS', 0, 40, 'la', 23, '#fff3b0', { a: 'c', tr: 8, sc: '#8a3a04', sw: 9 }); g.restore(); } }
  }
  foot(g, L, t, u) {
    if (!this.done && this.foc < .3 && u > .8) { const x = 1856; keycap(g, x, 1022, 'Enter', { a: 'r', h: 28, bg: '#ffffff', c: C.ink }); T(g, '跳过演出', x - 78, 1030, 'tb', 21, '#ffffff', { a: 'r', sc: C.ink, sw: 7, al: .7 + .3 * Math.sin(t * 4) }); }
    const p = Math.max(seg(u, TM.end, .45), 0); if (p <= 0) return; [['再来一次', 'R', C.coral, '#9c1420', 1190, 330], ['返回', 'Esc', C.ink, '#03061e', 1560, 290]].forEach(([n, k, c, d, x, w], i) => { const e = E.outBackS(clamp(p * 1.4 - i * .3)); if (e <= 0) return; const z = this.app.st('o' + i), s = z.s, y = 970; drawFlag(g, x, y, (w + s * 26) * e - z.p * 10, 82, { t, ph: i, amp: 4 + s * 4, sp: 3 + s, tail: 'swallow', depth: 30, taper: .1, fill: mix(mix(c, '#ffffff', .0), c, s), dark: d, shadow: .3, shade: .22, paint: gg => { gg.fillStyle = `rgba(255,255,255,${.35 + .6 * s})`; gg.fillRect(x, y + 8, 600, 3); gg.fillRect(x, y + 71, 600, 3); } }); if (e > .7) { T(g, n, x + 40, y + 55, 'ti', 43, '#ffffff', { tr: 4 }); keycap(g, x + w - 46, y + 41, k, { a: 'r', h: 30, bg: '#ffffff', c: d }); } }); this.fs.draw(g, L, 24);
  }
}

// 宝箱：木色随品级变化，箱盖向后翻开时露出里面的光
const WOOD = [['#8a5530', '#5a3218', '#b67a48'], ['#2f56a8', '#162c66', '#5d8ae0'], ['#c8262c', '#6e0c1c', '#ff6a4a']];
function chest(g, L, k, x, y, s, op, t, o) {
  o = o || {}; const R = RAR[k], w = WOOD[k], o1 = clamp(op), br = o.idle ? 1 + .012 * Math.sin(t * 3 + k) : 1; g.save(); g.translate(x, y); g.scale(s, s * br); g.save(); g.scale(1, .22); circ(g, 0, 12, 118, 'rgba(10,14,60,.28)'); g.restore();
  const band = (a, b) => lin(g, a, 0, b, 0, [[0, R.d], [.35, R.l], [.6, R.a], [1, R.d]]);
  // 翻开的盖内侧
  if (o1 > .35) { const h = 84 * clamp((o1 - .35) / .65) * (op > 1 ? op : 1); g.beginPath(); g.moveTo(-94, -84); g.lineTo(94, -84); g.quadraticCurveTo(108, -84 - h * .9, 74, -84 - h); g.quadraticCurveTo(0, -84 - h * 1.28, -74, -84 - h); g.quadraticCurveTo(-108, -84 - h * .9, -94, -84); g.closePath(); g.fillStyle = lin(g, 0, -84, 0, -84 - h, [[0, k === 2 ? '#fff6cf' : mix(w[1], '#fff0c0', .5)], [.4, w[1]], [1, mix(w[1], '#000010', .3)]]); g.fill(); g.lineWidth = 9; g.strokeStyle = R.a; g.stroke(); g.lineWidth = 3; g.strokeStyle = R.d; g.stroke(); }
  if (o1 > .1) { g.beginPath(); g.ellipse(0, -84, 92, 13 * o1, 0, 0, TAU); g.fillStyle = k === 2 ? '#fffbe0' : k ? '#e6f0ff' : '#ffe8cc'; g.fill(); }
  if (k === 2) for (const m of [1, -1]) { g.save(); g.scale(m, 1); for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(92, -66 + i * 15); g.quadraticCurveTo(122, -78 + i * 12, 158 - i * 15, -118 + i * 24 + Math.sin(t * 2) * 2); g.quadraticCurveTo(142 - i * 12, -62 + i * 14, 94, -48 + i * 15); g.closePath(); g.fillStyle = lin(g, 92, 0, 158, 0, [[0, R.a], [1, R.l]]); g.fill(); g.lineWidth = 1.8; g.strokeStyle = R.d; g.stroke(); } g.restore(); }
  // 箱身
  g.beginPath(); g.moveTo(-100, -84); g.lineTo(100, -84); g.lineTo(92, 4); g.lineTo(-92, 4); g.closePath(); g.fillStyle = lin(g, 0, -84, 0, 4, [[0, w[2]], [.2, w[0]], [1, w[1]]]); g.fill(); for (let i = 1; i < 3; i++) line(g, -98 + i * 2, -84 + i * 29, 98 - i * 2, -84 + i * 29, rgba(w[1], .8), 2.6);
  for (const m of [-1, 1]) { g.beginPath(); g.moveTo(m * 100, -84); g.lineTo(m * 72, -84); g.lineTo(m * 67, 4); g.lineTo(m * 92, 4); g.closePath(); g.fillStyle = band(m * 67, m * 100); g.fill(); for (let i = 0; i < 3; i++) circ(g, m * (84 - i * 1.4), -68 + i * 29, 4, R.d); } g.beginPath(); g.moveTo(-96, -10); g.lineTo(96, -10); g.lineTo(92, 6); g.lineTo(-92, 6); g.closePath(); g.fillStyle = band(-96, 96); g.fill();
  // 箱盖（合拢 → 后翻压扁）
  if (o1 < .5) { const h = 70 * (1 - o1 * 1.7); g.save(); g.translate(0, -84 - o1 * 24); g.beginPath(); g.moveTo(-106, 0); g.quadraticCurveTo(-110, -h * .92, -74, -h); g.quadraticCurveTo(0, -h * 1.18, 74, -h); g.quadraticCurveTo(110, -h * .92, 106, 0); g.closePath(); g.fillStyle = lin(g, 0, -h, 0, 0, [[0, w[2]], [.5, w[0]], [1, w[1]]]); g.fill(); for (const m of [-1, 1]) { g.beginPath(); g.moveTo(m * 106, 0); g.quadraticCurveTo(m * 110, -h * .92, m * 74, -h); g.lineTo(m * 56, -h * 1.05); g.quadraticCurveTo(m * 80, -h * .8, m * 76, 0); g.closePath(); g.fillStyle = band(m * 60, m * 106); g.fill(); } g.fillStyle = band(-106, 106); g.fillRect(-107, -11, 214, 14); g.restore(); }
  if (o.leak > 0) { g.fillStyle = rgba('#fffbe0', .5 + .5 * o.leak); g.fillRect(-100, -90, 200, 4 + 8 * o.leak); glow(L, x, y - 88 * s, 200 * s * .8, '#ffe08a', .30 * o.leak); }
  // 锁扣：品级星
  const ly = -80 + o1 * 14; circ(g, 0, ly + 4, 24, R.d); circ(g, 0, ly + 3, 21, R.a); star(g, 0, ly + 3, 19, '#ffffff', { k: k ? .3 : .5, n: k === 2 ? 8 : 4 }); circ(g, 0, ly + 3, 5, R.d); g.restore();
}
