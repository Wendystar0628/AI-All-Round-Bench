// 任务柜台：桅杆上升起的一串委托旗，右侧一面大帆是委托书
import { TAU, clamp, lerp, E, seg, rgba, mix, comma, approach, hash } from '../core/util.js';
import { C, T, Tc, para, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, lin, poly, Sail, drawSail } from '../core/gfx.js';
import { W, H, FocusStar } from '../core/app.js';
import { header, mast, keycap, actionFlag, altimeter } from '../core/widgets.js';
import { icon, pal, INKP, MONO } from '../art/icons.js';
import { DIFF, signal, elemBadge, rarity, EL } from '../art/livery.js';
import { QUESTS, QTYPE, ITEMS } from '../data/data.js';
import { partyPower } from '../data/save.js';

export class QuestScene {
  constructor() { this.sky = 'forenoon'; this.sail = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.fs = new FocusStar(); }
  enter(d) {
    this.tier = d.tier != null ? d.tier : 0; this.sel = d.sel != null ? d.sel : 0; this.prev = null; this.tierT = -.25; this.selT = -.55; this.goT = -1; this.fs = new FocusStar(); this.pw = partyPower(this.app.save); this.lastSel = -1;
  }
  get q() { return QUESTS[this.tier][this.sel]; }
  setTier(k) { k = (k + 4) % 4; if (k === this.tier) return; this.prev = { tier: this.tier, t: 0, sel: this.sel }; this.tier = k; this.sel = 0; this.tierT = 0; this.selT = -.12; this.app.kick({ k: 'shake', a: 2.4, d: .22 }); }
  select(i) { if (i === this.sel) return; this.sel = i; this.selT = 0; }
  row(i) { return { x: 146 - i * 3.4, y: 316 + i * 124, h: 100 }; }
  update(dt) {
    const a = this.app; this.tierT += dt; this.selT += dt; if (this.prev) { this.prev.t += dt; if (this.prev.t > .3) this.prev = null; }
    for (let i = 0; i < 4; i++) a.zone('t' + i, 196 + i * 182, 176, 170, 92, () => this.setTier(i), { sel: i === this.tier, group: 't' });
    QUESTS[this.tier].forEach((q, i) => { const r = this.row(i); a.zone('q' + i, r.x, r.y - 6, 730, r.h + 12, () => this.select(i), { sel: i === this.sel, group: 'q', first: i === 0, onFocus: () => { if (a.kbd) this.select(i); } }); });
    a.zone('go', 1392, 924, 490, 128, () => this.depart(), { group: 'go' });
    const r = this.row(this.sel); this.fs.update(dt, r.x + 4, r.y + r.h / 2, this.t > .7);
  }
  depart() { this.app.save.quest = [this.tier, this.sel]; this.app.flash('#ffffff', .35, .3); this.app.go('party', { cols: ['#ff8a6a', '#ffffff', '#1f78ff'] }); }
  key(k) { if (k === 'q' || k === 'Q') { this.setTier(this.tier + 3); return true; } if (k === 'e' || k === 'E') { this.setTier(this.tier + 1); return true; } if (k === 'f' || k === 'F') { this.depart(); return true; } }
  enterKey() { this.depart(); }
  back() { this.app.go('title', { dir: -1, data: { menu: true } }); }

  draw(g, L) {
    const t = this.app.t, a = this.app, tt = this.t, px = a.par.x, py = a.par.y; const D = DIFF[this.tier];
    // ---- 右侧委托书 ----
    g.save(); g.translate(-px * 7, -py * 5); this.drawSheet(g, L, t, tt, D); g.restore();
    // ---- 左侧桅杆与委托旗 ----
    g.save(); g.translate(-px * 3, -py * 3);
    if (this.prev) { const p = 1 - E.inCubic(clamp(this.prev.t / .22)); QUESTS[this.prev.tier].forEach((q, i) => this.drawRow(g, L, q, i, t, p, DIFF[this.prev.tier], i === this.prev.sel ? 1 : 0, 0, 0, clamp(p * 1.4 - .4))); }
    QUESTS[this.tier].forEach((q, i) => { const p = E.outBackS(seg(this.tierT, .10 + i * .055, .5)); if (p <= 0) return; const z = a.st('q' + i); this.drawRow(g, L, q, i, t, p, D, z.s, z.h, z.p, seg(this.tierT, .28 + i * .055, .3)); });
    mast(g, 176, -30, 124, 1110, 26);
    QUESTS[this.tier].forEach((q, i) => { const r = this.row(i); cringle(g, r.x + 2, r.y + 10, 8); cringle(g, r.x + 2, r.y + r.h - 10, 8); });
    // 信号索与四面难度旗
    const p0 = E.outCubic(seg(tt, .1, .6)); const rx = lerp(200, 930, p0); rope(g, 166, 176, rx, 160, { sag: 12 * p0, w: 5 });
    DIFF.forEach((d, i) => this.drawTier(g, L, d, i, t, E.outBack(seg(tt, .22 + i * .07, .45))));
    this.fs.draw(g, L, 25, C.gold);
    g.restore();
    header(g, L, t, tt, '任务柜台', 'QUEST COUNTER', { w: 640, y: 34 });
    // ---- 操作提示 ----
    const hp = seg(tt, .7, .4); if (hp > 0) { g.save(); g.globalAlpha *= hp; let x = 206; const y = 1022; const it = (k, s) => { x += keycap(g, x, y, k, { h: 30 }) + 10; T(g, s, x, y + 8, 'tx', 21, C.ink); x += textW(s, 'tx', 21) + 30; }; it('Q', ''); x -= 32; it('E', '切换难度'); it('↑↓', '选择委托'); it('Esc', '返回'); g.restore(); }
    // ---- 出发 ----
    actionFlag(g, L, a.st('go'), 1396, 930, 470, 108, '出发', t, { ap: seg(tt, .75, .5), key: 'F', en: 'SET SAIL', tr: 14 });
  }

  drawTier(g, L, d, i, t, p) {
    if (p <= 0) return; const z = this.app.st('t' + i), s = z.s, h = z.h; const w = 164, hh = 72, x = 200 + i * 182, y = 182 + s * 8 + (i === 0 ? 4 : i === 3 ? 2 : 6); g.save(); g.translate(x + w / 2, y); const k = p * (1 + s * .07 + h * .03 - z.p * .05); g.scale(k, k); g.translate(-w / 2, 0);
    rope(g, 14, 4, 14, -14, { w: 3 }); rope(g, 126, 4, 126, -16, { w: 3 }); const f = { t, ph: i * 1.3, amp: 3 + s * 1.5 + h * 2, k: .7, tail: 'swallow', depth: 18, taper: .10, n: 12 };
    drawFlag(g, 0, 0, w, hh, { ...f, fill: d.a, dark: d.d, shadow: .22, shx: 4, shy: 7, paint: gg => { gg.fillStyle = lin(gg, 0, 0, w, 0, [[0, d.a], [1, mix(d.a, d.l, .35)]]); gg.fillRect(-10, -30, w + 40, hh + 60); gg.save(); gg.beginPath(); gg.rect(-10, -30, 62, hh + 60); gg.clip(); signal(gg, i, 58, hh); gg.restore(); gg.fillStyle = 'rgba(255,255,255,.9)'; gg.fillRect(52, -30, 3, hh + 60); if (s < .98) { gg.fillStyle = `rgba(235,244,255,${.30 * (1 - s) * (1 - h)})`; gg.fillRect(-10, -30, w + 40, hh + 60); } } });
    const wv = { x: 0, w, amp: f.amp, k: f.k, ph: f.ph, t }; flagText(g, d.n, 68, 47, 'ti', 33, '#ffffff', { sc: d.d, sw: 5 }, wv);
    g.restore(); if (s > .02) { morningStar(g, x + w / 2, y - 18, 20 * s, C.ink); morningStar(g, x + w / 2, y - 18, 15 * s, C.gold); }
  }

  drawRow(g, L, q, i, t, p, D, s, h, pr, ca) {
    if (p <= .01) return; const r = this.row(i), a = Math.max(s, h * .35); const w = lerp(676, 760, s) * p + h * 14 * (1 - s) - pr * 10, hh = r.h, x = r.x, y = r.y; const f = { t, ph: i * .9, amp: 3.4 + s * 3.4 + h * 1.6, k: .75, sp: 3, taper: .10, tail: 'swallow', depth: 30, n: 18 };
    const base = mix('#fbfdff', mix('#ffffff', D.l, .25), h); drawFlag(g, x, y, w, hh, { ...f, fill: mix(base, D.a, s), dark: s > .5 ? D.d : '#2450c4', shadow: .2 + s * .1, shx: 5 + s * 3, shy: 8 + s * 5, shade: .17, paint: gg => { if (s > .01) { gg.fillStyle = lin(gg, x, 0, x + w, 0, [[0, rgba(D.d, s)], [.42, rgba(D.a, s)], [1, rgba(mix(D.a, D.l, .5), s)]]); gg.fillRect(x - 5, y - 40, w + 40, hh + 80); gg.fillStyle = `rgba(255,255,255,${.92 * s})`; gg.fillRect(x, y + 8, w, 3); gg.fillRect(x, y + hh - 11, w, 3); } else { gg.fillStyle = rgba(D.a, .9); gg.fillRect(x, y - 20, 13, hh + 40); } } });
    if (ca <= 0) return; const wv = { x, w, amp: f.amp, k: f.k, ph: f.ph, sp: f.sp, t }; const at = u => flagWave(wv, u); g.save(); g.globalAlpha *= ca; const c1 = mix(C.ink, '#ffffff', s), c2 = mix(C.ink2, mix(D.x, '#fff', .3), s);
    const iy = y + hh / 2 + at(.09); circ(g, x + 66, iy, 34, s > .5 ? '#ffffff' : C.ink); icon(g, q.ty, x + 66, iy, 45, s > .5 ? pal(D.a) : MONO);
    flagText(g, q.n, x + 116, y + 46, 'ti', 37, c1, {}, wv); T(g, QTYPE[q.ty], x + 118, y + 80 + at(.2), 'tb', 20, c2); const tw = textW(QTYPE[q.ty], 'tb', 20); icon(g, 'ui_place', x + 136 + tw, y + 73 + at(.24), 19, s > .5 ? MONO : pal(C.ink2)); T(g, q.place, x + 150 + tw, y + 80 + at(.3), 'tx', 20, c2);
    const nx = x + 556; T(g, '推荐战力', nx, y + 36 + at(.76), 'tx', 17, c2, { a: 'r' }); T(g, comma(q.pw), nx, y + 76 + at(.76), 'nu', 38, c1, { a: 'r' });
    const m = [...q.rw].sort((A, B) => ITEMS[B[0]].r - ITEMS[A[0]].r)[0], I = ITEMS[m[0]]; rarity(g, I.r, x + 612, y + hh / 2 + 2 + at(.84), 62, [I.ic, I.c], { t });
    g.restore(); if (s > .3) glow(L, x + w * .5, y + hh / 2, 330, D.a, .10 * s);
  }

  drawSheet(g, L, t, tt, D) {
    const q = this.q, st = this.selT, kick = st > 0 ? Math.exp(-st * 4.2) * Math.sin(st * 13) : 0; const op = E.outBackS(seg(tt, .12, .75)); if (op <= 0) return; const s = this.sail;
    const bt = lerp(120, 940, op), bw = 22 + 7 * Math.sin(t * 1.15) + kick * 34, bf = -44 + 5 * Math.sin(t * .9 + 1) + kick * 18; s.set([964, 98], [1826, 74], [1862, bt], [936, bt + 26], [-5, bw * op, bf * op, -13 + kick * 14]);
    // 帆桁
    rope(g, 1100, 84, 1380, -30, { w: 5 }); rope(g, 1690, 68, 1410, -30, { w: 5 });
    drawSail(g, s, { seams: 6, reef: op > .95 ? [.272, .735] : [], patch: 92, shadow: .34, edgeA: .3 });
    g.save(); mast(g, 916, 90, 1880, 62, 24); g.restore(); for (let i = 0; i < 9; i++) { const p = s.pt(i / 8, 0); rope(g, p[0], p[1] + 8, p[0], p[1] - 22, { w: 5 }); }
    // 帆号
    const A = seg(st, .05, .35, E.outCubic); if (A <= 0) return; const Y = (i) => (1 - E.outCubic(seg(st, .02 + i * .035, .4))) * 26, AL = i => seg(st, .02 + i * .035, .3); const sway = bw * .10;
    g.save(); g.translate(sway, 0);
    // 首领水印
    if (q.boss) { g.save(); g.globalAlpha *= .085 * A; icon(g, 'ignis', 1372, 500, 560, { a: D.a, b: D.a, h: D.a, c: 'rgba(255,255,255,.9)', x: D.a }); g.restore(); } else { g.save(); g.globalAlpha *= .06 * A; icon(g, q.ty, 1360, 500, 470, { a: C.ink, b: C.ink, h: C.ink, c: 'rgba(255,255,255,.9)', x: C.ink }); g.restore(); }
    // 标题
    g.save(); g.globalAlpha *= AL(0); g.translate(0, Y(0)); circ(g, 1032, 160, 27, C.ink); icon(g, q.ty, 1032, 160, 37, MONO); T(g, QTYPE[q.ty], 1072, 169, 'tb', 25, C.ink); const tw = textW(QTYPE[q.ty], 'tb', 25);
    drawFlag(g, 1090 + tw, 142, 96, 36, { t, amp: 1.6, tail: 'swallow', depth: 12, fill: D.a, dark: D.d, n: 8 }); T(g, D.n, 1106 + tw, 169, 'ti', 25, '#ffffff'); g.restore();
    const nsz = Math.min(70, 640 / textW(q.n, 'ti', 1)); g.save(); g.globalAlpha *= AL(1); g.translate(0, Y(1)); T(g, q.n, 1006, 252, 'ti', nsz, C.ink); g.restore();
    g.save(); g.globalAlpha *= AL(2); g.translate(0, Y(2)); icon(g, 'ui_place', 1022, 293, 26, pal(D.a)); T(g, q.place, 1044, 302, 'tx', 25, C.ink2); g.restore();
    // 目标
    const lab = (s2, x, y) => { T(g, s2, x + 20, y, 'ti', 27, D.d); star(g, x + 5, y - 9, 12, D.a); };
    g.save(); g.globalAlpha *= AL(3); g.translate(0, Y(3)); lab('目标', 1006, 384); para(g, q.goal, 1008, 426, 'tx', 25, C.ink, 560, 39); g.restore();
    // 首领
    g.save(); g.globalAlpha *= AL(5); g.translate(0, Y(5));
    if (q.boss) { const b = q.boss; lab('首领', 1006, 566); g.save(); g.translate(1062, 625); circ(g, 0, 0, 43, '#fff'); circ(g, 0, 0, 39, null); g.fillStyle = lin(g, 0, -40, 0, 40, [[0, '#7c1420'], [1, '#2b0716']]); g.fill(); icon(g, 'ignis', 0, 0, 62, pal('#ffb35a', { x: '#ff6a2a', c: 'rgba(30,0,10,.9)' })); g.restore(); T(g, b.kind, 1120, 614, 'tb', 20, D.a); T(g, b.n, 1120, 653, 'ti', 37, C.ink); const bw2 = textW(b.n, 'ti', 37); T(g, 'Lv.' + b.lv, 1120 + textW(b.kind, 'tb', 20) + 14, 615, 'nu', 24, C.ink2); T(g, '属性', 1148 + bw2, 612, 'tx', 19, C.ink2, { a: 'c' }); elemBadge(g, b.el, 1148 + bw2, 640, 42); }
    else { lab('首领', 1006, 566); T(g, '本委托没有首领反应', 1008, 618, 'tx', 25, C.ink3); }
    g.restore();
    if (q.boss) { g.save(); g.globalAlpha *= AL(6); g.translate(0, Y(6)); const wx = 1206 + textW(q.boss.n, 'ti', 37); T(g, '弱点', wx, 612, 'tx', 19, C.ink2, { a: 'c' }); elemBadge(g, q.boss.weak, wx, 640, 42); g.restore(); }
    // 奖励
    g.save(); g.globalAlpha *= AL(7); g.translate(0, Y(7)); lab('可能获得的奖励', 1006, 762); g.restore();
    q.rw.forEach((r, i) => { const I = ITEMS[r[0]], p = E.outBack(seg(st, .28 + i * .05, .34)); if (p <= 0) return; const x = 1054 + i * 128, y = 822; g.save(); g.translate(x, y); g.scale(p, p); rarity(g, I.r, 0, 0, 88, [I.ic, I.c], { t, sheen: I.r === 2 ? ((t * .4 + i * .3) % 1.6) : null }); g.restore(); T(g, I.n, x, y + 62, 'tb', 18, C.ink, { a: 'c', al: clamp(p) }); T(g, '×' + comma(r[1]), x, y + 84, 'nu', 22, C.ink2, { a: 'c', al: clamp(p) }); });
    // 战力高度计
    const ap = seg(st, .18, .8); if (ap > 0) { const M = altimeter(g, 1668, 374, 262, q.pw, this.pw, t, ap); g.save(); g.globalAlpha *= clamp(ap * 2);
      T(g, '推荐战力', 1654, 404, 'tx', 19, C.ink2, { a: 'r' }); T(g, comma(q.pw), 1654, 442, 'nu', 36, C.ink, { a: 'r' }); T(g, '队伍战力', 1654, 494, 'tx', 19, C.ink2, { a: 'r' }); T(g, comma(lerp(0, this.pw, E.outCubic(clamp(ap * 1.2)))), 1654, 532, 'nu', 36, M.c, { a: 'r' }); const df = this.pw - q.pw; T(g, (df >= 0 ? '+' : '−') + comma(Math.abs(df)), 1654, 564, 'ni', 23, M.c, { a: 'r' }); T(g, M.ok ? '顺风，可以出航' : '逆风，建议调整编队', 1690, 668, 'tb', 19, M.c, { a: 'c' }); g.restore(); }
    g.restore();
  }
}
