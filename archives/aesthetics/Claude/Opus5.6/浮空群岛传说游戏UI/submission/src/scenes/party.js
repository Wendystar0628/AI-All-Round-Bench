// 编队与角色养成：四面帆就是四个人；点开一面帆，它放大成养成页的左半幅
import { TAU, clamp, lerp, E, seg, pulse, rgba, mix, comma, hash, approach } from '../core/util.js';
import { C, T, Tc, para, wrap, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, lin, rad, poly, Sail, drawSail } from '../core/gfx.js';
import { W, H, FocusStar, windLines } from '../core/app.js';
import { header, mast, keycap, actionFlag, altimeter } from '../core/widgets.js';
import { icon, pal, MONO, INKP } from '../art/icons.js';
import { EL, crest, paintLivery, elemBadge, skillKite, sigilMedal, RAR, DIFF, kitePath } from '../art/livery.js';
import { ROSTER, WEAPON, SKILLS, TRAITS, STATS, statsOf, traitSum, QUESTS } from '../data/data.js';
import { partyPower } from '../data/save.js';

const SLOT = [{ x: 318, y: 226, a: 368, b: 424, h: 590, k: 1 }, { x: 716, y: 232, a: 310, b: 356, h: 556, k: .86 }, { x: 1066, y: 262, a: 298, b: 342, h: 520, k: .82 }, { x: 1402, y: 288, a: 288, b: 330, h: 488, k: .79 }];
const BIG = { x: 312, y: 176, a: 500, b: 566, h: 832, k: 1.5 };

export class PartyScene {
  constructor() { this.sky = 'noon'; this.sl = SLOT.map(() => new Sail([0, 0], [0, 0], [0, 0], [0, 0])); this.dk = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.sh = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); }
  enter(d) {
    this.mode = 'party'; this.mt = 0; this.slot = 0; this.swap = [0, 0, 0, 0].map(() => ({ t: 9, old: null })); this.fs = new FocusStar(); this.cid = null; this.edit = null; this.et = 0; this.eq = { t: 9 }; this.zf = 0; this.sv = null; this.dt0 = 0; this.pv = null; this.pwShown = partyPower(this.app.save); this.leaving = false; this.pick = -1; this.fl = false; this.lastE = null; this.cand = -1; this.now = this.nowT = this.pvT = null;
    if (d.detail) { this.openDetail(d.detail, true); }
  }
  get sv0() { return this.app.save; }
  get quest() { const q = this.app.save.quest; return QUESTS[q[0]][q[1]]; }
  setMode(m) { this.mode = m; this.mt = 0; this.app.focus = null; }
  openPick(i) { this.slot = i; this.setMode('pick'); this.pick = ROSTER.indexOf(this.sv0.party[i]); this.app.shake(3, .25); }
  choose(id) {
    const P = this.sv0.party, i = this.slot, old = P[i]; if (old !== id) { const j = P.indexOf(id); if (j >= 0) { P[j] = old; this.swap[j] = { t: 0, old: id }; } P[i] = id; this.swap[i] = { t: 0, old }; const g = this.geo(i, 0); this.app.shake(5, .35); this.app.flash('#ffffff', .22, .3); }
    this.setMode('party');
  }
  openDetail(id, inst) { this.cid = id; this.slot = Math.max(0, this.sv0.party.indexOf(id)); this.setMode('detail'); this.edit = null; this.lastE = null; this.fl = false; this.cand = -1; this.dt0 = inst ? .5 : 0; if (inst) this.zf = 1; const s = statsOf(this.sv0.chars[id]); this.sv = { ...s }; this.app.shake(4, .3); }
  closeDetail() { this.setMode('party'); this.edit = null; }
  flip(d) { const i = (ROSTER.indexOf(this.cid) + d + 6) % 6; this.cid = ROSTER[i]; this.edit = null; this.dt0 = .22; this.mt = Math.max(this.mt, .4); this.fl = true; const j = this.sv0.party.indexOf(this.cid); if (j >= 0) this.slot = j; this.app.shake(3, .25); }
  openEdit(type, i) { this.edit = this.lastE = { type, i }; this.et = 0; this.cand = -1; this.app.focus = null; }
  cands() { const e = this.edit, ch = this.sv0.chars[this.cid]; if (!e) return []; return e.type === 'sk' ? ch.pool.map(id => ({ id, on: ch.sk.indexOf(id) })) : this.sv0.bag.map((s, i) => ({ s, i })); }
  equip(k) {
    const e = this.edit, ch = this.sv0.chars[this.cid], c = this.cands()[k]; if (!c) return;
    if (e.type === 'sk') { if (c.on === e.i) return this.endEdit(); if (c.on >= 0) ch.sk[c.on] = ch.sk[e.i]; ch.sk[e.i] = c.id; }
    else { const old = ch.sg[e.i]; ch.sg[e.i] = c.s; this.sv0.bag[c.i] = old; }
    this.eq = { t: 0, type: e.type, i: e.i }; this.app.flash('#ffffff', .25, .3); this.app.shake(5, .3); this.endEdit();
  }
  endEdit() { this.edit = null; this.et = 0; this.app.focus = null; }
  sortie() { if (this.leaving) return; this.leaving = true; const P = this.sv0.party.map(i => EL[this.sv0.chars[i].el].a); this.app.flash('#ffffff', .6, .35); this.app.shake(10, .5); this.app.go('battle', { cols: [P[3], P[2], P[1], P[0]], dur: .72, hold: .5, title: sortieTitle }); }
  back() { if (this.mode === 'detail') { if (this.edit) return this.endEdit(); return this.closeDetail(); } if (this.mode === 'pick') return this.setMode('party'); this.app.go('quest', { dir: -1, data: { tier: this.sv0.quest[0], sel: this.sv0.quest[1] } }); }
  key(k) {
    if (this.mode === 'detail') { if ((k === 'q' || k === 'Q') && !this.edit) { this.flip(-1); return true; } if ((k === 'e' || k === 'E') && !this.edit) { this.flip(1); return true; } return; }
    if (this.mode === 'party') { if (k === 'f' || k === 'F') { this.sortie(); return true; } if (k === 'r' || k === 'R') { const z = (this.app.focus || '').match(/^(s|g)(\d)$/); this.openDetail(this.sv0.party[z ? +z[2] : 0]); return true; } if (/^[1-4]$/.test(k)) { this.openPick(+k - 1); return true; } }
  }
  geo(i, z) { const s = SLOT[i], r = {}; for (const k of ['x', 'y', 'a', 'b', 'h', 'k']) r[k] = lerp(s[k], BIG[k], z); return r; }

  update(dt) {
    const a = this.app; this.mt += dt; this.et += dt; this.eq.t += dt; this.dt0 += dt; this.swap.forEach(s => { s.t += dt; }); const target = this.mode === 'detail' ? 1 : 0; this.zf = clamp(this.zf + (target ? dt : -dt) / .55);
    const pw1 = partyPower(this.sv0); this.pwShown = approach(this.pwShown, pw1, 7, dt); if (Math.abs(this.pwShown - pw1) < 3) this.pwShown = pw1;
    if (this.mode === 'party') {
      SLOT.forEach((s, i) => { a.zone('s' + i, s.x - s.b / 2, s.y, s.b, s.h - 66 * s.k, () => this.openPick(i), { group: 's', first: i === 0 }); a.zone('g' + i, s.x - 74 * s.k, s.y + s.h - 52 * s.k, 170 * s.k, 56 * s.k, () => this.openDetail(this.sv0.party[i]), { group: 'g' }); });
      a.zone('go', 1412, 912, 480, 130, () => this.sortie(), { group: 'go' });
    } else if (this.mode === 'pick') {
      ROSTER.forEach((id, i) => a.zone('r' + i, 150 + i * 216, 862, 206, 196, () => this.choose(id), { group: 'r', sel: this.sv0.party[this.slot] === id, first: this.sv0.party[this.slot] === id })); a.zone('rc', 1500, 960, 240, 70, () => this.setMode('party'), { group: 'rc' });
      let p = -1; ROSTER.forEach((id, i) => { if (a.hot('r' + i)) p = i; }); this.pick = p;
    } else if (this.zf > .8) {
      for (let i = 0; i < 4; i++) a.zone('sk' + i, 700, 218 + i * 104, 580, 96, () => this.openEdit('sk', i), { group: 'sk', sel: this.edit && this.edit.type === 'sk' && this.edit.i === i });
      for (let i = 0; i < 6; i++) a.zone('sg' + i, 700 + i * 97, 722, 92, 210, () => this.openEdit('sg', i), { group: 'sg', sel: this.edit && this.edit.type === 'sg' && this.edit.i === i });
      a.zone('dback', 1600, 958, 240, 70, () => this.back(), { group: 'db' });
      if (!this.edit) { a.zone('pv', 60, 60 + 96, 70, 70, () => this.flip(-1), { group: 'pn' }); a.zone('nx', 500, 60 + 96, 70, 70, () => this.flip(1), { group: 'pn' }); }
      else { const L = this.cands(); const sk = this.edit.type === 'sk', rh = sk ? 96 : 78; L.forEach((c, i) => a.zone('c' + i, 62, 196 + i * rh, 560, rh - 6, () => this.equip(i), { group: 'c', first: i === 0 })); let p = -1; L.forEach((c, i) => { if (a.hot('c' + i)) p = i; }); if (p >= 0) this.cand = p; }
      const ch = this.sv0.chars[this.cid]; this.now = statsOf(ch); this.nowT = traitSum(ch.sg); this.pv = null; this.pvT = null;
      if (this.edit && this.cand >= 0) { const c = this.cands()[this.cand]; if (c) { let sk = ch.sk, sg = ch.sg; if (this.edit.type === 'sk') { sk = [...ch.sk]; if (c.on >= 0) sk[c.on] = sk[this.edit.i]; sk[this.edit.i] = c.id; } else { sg = [...ch.sg]; sg[this.edit.i] = c.s; } this.pv = statsOf(ch, sk, sg); this.pvT = traitSum(sg); } }
      for (const k in this.now) this.sv[k] = approach(this.sv[k], this.now[k], 9, dt);
    }
    const f = a.focus && a.active.find(z => z.id === a.focus); if (f && (f.group === 's' || f.group === 'g')) { const i = +f.id[1], s = SLOT[i]; this.fs.update(dt, s.x - s.a / 2 - 14, s.y - 4, this.mode === 'party'); } else this.fs.update(dt, this.fs.x || 130, this.fs.y || 180, false);
  }

  draw(g, L) {
    const t = this.app.t, tt = this.t, a = this.app, px = a.par.x, py = a.par.y, z = E.inOutCubic(this.zf); windLines(g, t, 7, .6 * (1 - z * .6), 1, { y0: 80, y1: 900 });
    if (z < 1) { g.save(); g.globalAlpha *= 1 - clamp(z * 1.7); g.translate(px * -4 + z * 420, py * -3); this.drawShip(g, L, t, tt); g.restore(); }
    // 四面帆：先画远的
    const P = this.sv0.party; const pk = this.mode === 'pick' ? E.outCubic(seg(this.mt, 0, .3)) : this.mode === 'party' ? 1 - seg(this.mt, 0, .2) : 0;
    [3, 2, 1, 0].forEach(i => { const zoom = z > 0 && i === this.slot; if (zoom) return; const al = 1 - clamp(z * 2.2); if (al <= 0) return; g.save(); g.globalAlpha *= al; g.translate(px * -(5 + i) + z * (i > this.slot ? 500 : -500), py * -4 - pk * 18); this.drawSlot(g, L, i, t, tt, 0, pk > 0 && i !== this.slot && this.mode === 'pick' ? pk : 0); g.restore(); });
    const ep = !this.lastE ? 0 : this.edit ? E.outCubic(seg(this.et, 0, .32)) : 1 - E.outCubic(seg(this.et, .02, .36)); if (z > 0 && ep < .995) { g.save(); g.translate(px * -5 - ep * 640, py * -4); g.rotate(-ep * .05); this.drawSlot(g, L, this.slot, t, tt, z, 0); g.restore(); }
    if (z < 1) { g.save(); g.globalAlpha *= 1 - clamp(z * 2); this.drawPower(g, L, t, tt); g.restore(); }
    if (z < .5) { header(g, L, t, tt, '编队', 'PARTY', { w: 480, y: 34 }); } if (z > .4) header(g, L, t, this.zf * .55 - .1 + this.mt, '角色养成', 'GROWTH', { w: 560, y: 34 });
    if (this.mode === 'party' || this.mt < .3) this.drawFoot(g, L, t, tt, (1 - clamp(z * 2.4)) * (this.mode === 'pick' ? 1 - seg(this.mt, 0, .2) : 1));
    if (this.mode === 'pick' || pk > 0) this.drawRoster(g, L, t, pk);
    if (z > .35) this.drawDetail(g, L, t, z);
    if (this.mode === 'party') this.fs.draw(g, L, 25);
  }

  drawShip(g, L, t, tt) {
    const p = E.outQuint(seg(tt, .05, .9)); g.save(); g.translate((1 - p) * -900, Math.sin(t * .8) * 3);
    // 索具
    const top = i => [SLOT[i].x + 4, SLOT[i].y - 74 * SLOT[i].k]; rope(g, -40, 700, ...top(0), { w: 4, sag: 10 }); for (let i = 0; i < 3; i++) rope(g, ...top(i), ...top(i + 1), { w: 4, sag: 9 }); rope(g, ...top(3), 1790, 806, { w: 4, sag: 12 });
    SLOT.forEach(s => mast(g, s.x + 6, s.y - 80 * s.k, s.x - 6, 900, 22 * s.k));
    // 船身
    g.beginPath(); g.moveTo(-60, 862); g.quadraticCurveTo(900, 912, 1500, 866); g.quadraticCurveTo(1720, 846, 1836, 776); g.quadraticCurveTo(1800, 920, 1640, 984); g.quadraticCurveTo(1400, 1064, 600, 1072); g.lineTo(-60, 1066); g.closePath(); g.fillStyle = lin(g, 0, 850, 0, 1040, [[0, '#2a49bb'], [.22, '#162672'], [1, '#0a1238']]); g.fill();
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-60, 884 + i * 44); g.quadraticCurveTo(900, 934 + i * 40, 1490 - i * 40, 888 + i * 34); g.quadraticCurveTo(1700 - i * 30, 868 + i * 26, 1806 - i * 34, 806 + i * 34); g.lineWidth = i ? 2 : 7; g.strokeStyle = i ? 'rgba(140,175,255,.22)' : C.gold; g.stroke(); }
    morningStar(g, 1836, 776, 40, C.ink); morningStar(g, 1836, 776, 32, C.gold, Math.sin(t) * .06); g.restore();
  }

  drawSlot(g, L, i, t, tt, z, dim) {
    const G = this.geo(i, z), id = z > 0 ? this.cid : this.sv0.party[i], ch = this.sv0.chars[id], c = EL[ch.el], sw = this.swap[i], a = this.app; const hv = z > 0 ? 0 : Math.max(a.st('s' + i).h, a.st('g' + i).h), pr = a.st('s' + i).p; const sel = this.mode === 'pick' && i === this.slot ? 1 : 0;
    const inn = E.outBackS(seg(tt, .22 + i * .09, .65)); let open = inn, who = ch; if (z <= 0 && sw.t < .75) { if (sw.t < .2) { open = 1 - E.inCubic(sw.t / .2); who = this.sv0.chars[sw.old]; } else open = E.outBackS(seg(sw.t, .2, .5)); } if (z > .99 && this.fl && this.dt0 < .62) open = E.outBackS(seg(this.dt0, .22, .4)); if (open <= .01) return;
    const cc = EL[who.el], k = G.k, gust = (sw.t < 2 ? Math.exp(-(sw.t - .3) * 3) * Math.sin(sw.t * 13) * 14 * (sw.t > .3 ? 1 : 0) : 0), br = Math.sin(t * 1.05 + i * 1.4), s = this.sl[i]; const hw = G.a / 2, bw = G.b / 2, y1 = lerp(G.y + 24, G.y + G.h, open), up = hv * 7 + sel * 12;
    s.set([G.x - hw, G.y - up + 4], [G.x + hw, G.y - up - 4], [G.x + bw + br * 3 + 8, y1 - up], [G.x - bw + br * 2, y1 - up + 6], [-4, (17 + br * 5 + hv * 9) * k + gust, (-26 + br * 3) * k * open, (-9 + br * 3) * k - gust * .5]);
    const liv = paintLivery(who.el); const cut = lerp(.60, .535, z); drawSail(g, s, { paint: (gg, q) => { liv(gg, q); gg.fillStyle = '#fbfdff'; gg.beginPath(); for (let j = 0; j <= 14; j++) { const u = j / 14, p = q.pt(u, cut + Math.sin(u * Math.PI) * .035); j ? gg.lineTo(...p) : gg.moveTo(...p); } gg.lineTo(...q.pt(1.02, 1.02)); gg.lineTo(...q.pt(-.02, 1.02)); gg.closePath(); gg.fill(); for (const [d, w, col] of [[0, 7, '#ffffff'], [.012, 3, cc.a]]) { gg.beginPath(); for (let j = 0; j <= 14; j++) { const u = j / 14, p = q.pt(u, cut + d + Math.sin(u * Math.PI) * .035); j ? gg.lineTo(...p) : gg.moveTo(...p); } gg.lineWidth = w; gg.strokeStyle = col; gg.stroke(); } }, seams: 5, seamA: .13, dark: cc.dk, deep: .05, patch: 46 * k, shadow: .36 + hv * .1, shb: 50 });
    if (dim > 0) { s.path(g); g.fillStyle = `rgba(14,34,110,${.42 * dim})`; g.fill(); }
    mast(g, G.x - hw - 20, G.y - up + 2, G.x + hw + 20, G.y - up - 8, 18 * Math.min(1.1, k)); for (let j = 0; j < 6; j++) { const p = s.pt(j / 5, 0); rope(g, p[0], p[1] + 6, p[0], p[1] - 14, { w: 4 }); }
    const ca = clamp(open * 2.4 - 1.4) * (sw.t < .2 && z <= 0 ? 0 : 1); if (ca <= 0) return; g.save(); g.globalAlpha *= ca; const off = 6 * k + (this.par || 0);
    // 纹章
    const cy = G.y - up + G.h * lerp(.30, .262, z); crest(g, who, G.x + off, cy, 102 * k * lerp(1, .98, z), { es: .56 });
    const st = statsOf(who); const ny = G.y - up + G.h * lerp(.735, .628, z);
    if (z < .5) { g.globalAlpha *= 1 - z * 2; const x0 = G.x - bw + 30 * k + off;
      T(g, who.n, x0, ny, 'ti', 58 * k, C.ink); const nw = textW(who.n, 'ti', 58 * k); T(g, 'Lv.' + who.lv, x0 + nw + 14 * k, ny - 2, 'nu', 32 * k, C.ink2);
      const ry = ny + 42 * k; icon(g, who.wp, x0 + 14 * k, ry - 8 * k, 32 * k, INKP); T(g, WEAPON[who.wp], x0 + 36 * k, ry, 'tb', 23 * k, C.ink); elemBadge(g, who.el, x0 + 52 * k + textW(WEAPON[who.wp], 'tb', 23 * k) + 14 * k, ry - 9 * k, 34 * k); T(g, EL[who.el].n, x0 + 90 * k + textW(WEAPON[who.wp], 'tb', 23 * k), ry, 'tb', 23 * k, cc.d);
      const py2 = ny + 92 * k; icon(g, 'ui_power', x0 + 14 * k, py2 - 14 * k, 32 * k, pal(cc.a)); T(g, comma(st.power), x0 + 38 * k, py2, 'nu', 45 * k, C.ink); T(g, '战力', x0 + 48 * k + textW(comma(st.power), 'nu', 45 * k), py2, 'tx', 18 * k, C.ink3);
      // 弱点克制提示
      const Q = this.quest; if (Q.boss && Q.boss.weak === who.el) { const fx = G.x + bw - 118 * k + off, fy = cy + 76 * k; drawFlag(g, fx, fy, 128 * k, 34 * k, { t, amp: 1.6, fill: C.azure, dark: '#0a2a90', tail: 'swallow', depth: 11 * k, n: 8, shadow: .25, shx: 3, shy: 5 }); T(g, '克制首领', fx + 14 * k, fy + 25 * k, 'tb', 20 * k, '#ffffff'); }
      // 养成旗
      const gz = a.st('g' + i), gx = G.x - 74 * k + off, gy = G.y - up + G.h - 50 * k; drawFlag(g, gx, gy + 2 + gz.p * 4, (150 + gz.h * 14 - gz.p * 12) * k, 44 * k, { t, ph: i, amp: 2 + gz.h * 2, fill: mix(C.ink, C.coral, gz.h), dark: '#050a2a', tail: 'swallow', depth: 14 * k, n: 8, shadow: .22, shx: 3, shy: 5 }); T(g, '养成', gx + 20 * k, gy + 34 * k, 'ti', 28 * k, '#ffffff', { tr: 3 }); icon(g, 'ui_go', gx + 106 * k, gy + 24 * k, 20 * k, MONO);
    } else { g.globalAlpha *= z * 2 - 1; this.drawProfile(g, L, t, who, G, off); }
    g.restore();
    // 桅顶标旗
    if (z < .6) { g.save(); g.globalAlpha *= (1 - z * 1.7) * clamp(inn); const mx = G.x + 5, my = G.y - up - 74 * k; if (i === 0) { drawFlag(g, mx, my - 6, 206 * inn, 50, { t, amp: 4, sp: 4, fill: C.coral, dark: '#9c1420', tail: 'swallow', depth: 20, shadow: .22 }); T(g, '操作角色', mx + 22, my + 30 + flagWave({ amp: 4, sp: 4, t }, .4), 'ti', 32, '#ffffff'); morningStar(g, mx, my - 10, 26, C.ink); morningStar(g, mx, my - 10, 20, C.gold); } else { drawFlag(g, mx, my, 112 * k * inn, 38 * k, { t, ph: i, amp: 3, sp: 4, fill: '#ffffff', tail: 'swallow', depth: 14, shadow: .2, shx: 3, shy: 5 }); T(g, '队友 ' + (i + 1), mx + 14 * k, my + 28 * k + flagWave({ amp: 3, sp: 4, t, ph: i }, .4), 'ti', 24 * k, C.ink); circ(g, mx, my, 7, C.gold); } g.restore(); }
  }

  drawPower(g, L, t, tt) {
    const p = seg(tt, .55, .9); if (p <= 0) return; const Q = this.quest, x = 1690, y = 292; let have = this.pwShown, ghost = null; if (this.mode === 'pick' && this.pick >= 0) { const id = ROSTER[this.pick], P = [...this.sv0.party], j = P.indexOf(id); if (id !== P[this.slot]) { if (j < 0) { P[this.slot] = id; ghost = P.reduce((q, w) => q + statsOf(this.sv0.chars[w]).power, 0); } } }
    g.save(); g.translate((1 - E.outCubic(clamp(p * 1.6))) * 160, 0); T(g, '队伍总战力', 1886, 176, 'ti', 30, '#ffffff', { a: 'r', sc: rgba(C.ink, .92), sw: 9 }); const ok = have >= Q.pw; T(g, comma(ghost != null ? ghost : have), 1888, 244, 'nu', 72, ghost != null ? (ghost >= have ? '#0a8f66' : '#d8322a') : ok ? C.ink : '#c9281f', { a: 'r', sc: '#ffffff', sw: 12 });
    const M = altimeter(g, x, y, 330, Q.pw, ghost != null ? ghost : have, t, p); g.globalAlpha *= clamp(p * 2); T(g, '推荐战力', x + 144, M.yn + 58, 'tx', 19, C.ink, { a: 'c' }); T(g, comma(Q.pw), x + 144, M.yn + 92, 'nu', 34, C.ink, { a: 'c' }); const df = Math.round((ghost != null ? ghost : have) - Q.pw); T(g, (df >= 0 ? '+' : '−') + comma(Math.abs(df)), x - 12, M.ys + 9, 'ni', 30, M.c, { a: 'r', sc: '#ffffff', sw: 7 }); drawFlag(g, x - 34, y + 352, 226, 46, { t, amp: 3, fill: M.c, dark: '#04362f', tail: 'swallow', depth: 16, shadow: .2 }); T(g, M.ok ? '顺风，可以出击' : '战力不足', x - 14, y + 384, 'ti', 26, '#ffffff'); g.restore();
  }

  drawFoot(g, L, t, tt, al) {
    if (al <= 0) return; g.save(); g.globalAlpha *= al; const p = E.outQuint(seg(tt, .55, .6)), Q = this.quest, D = DIFF[this.sv0.quest[0]]; g.save(); g.translate((1 - p) * -900, 0);
    drawFlag(g, -14, 926, 1010, 76, { t, amp: 4, k: 1.1, fill: '#ffffff', tail: 'swallow', depth: 30, taper: .06, shadow: .3, paint: gg => { gg.fillStyle = D.a; gg.fillRect(-20, 890, 176, 140); gg.fillStyle = '#ffffff'; gg.fillRect(150, 890, 4, 140); } }); T(g, '目标委托', 28, 975, 'ti', 30, '#ffffff'); icon(g, Q.ty, 192, 965, 40, pal(D.a)); T(g, Q.n, 222, 978, 'ti', 36, C.ink); const w = textW(Q.n, 'ti', 36); T(g, Q.place, 244 + w, 975, 'tx', 21, C.ink2); if (Q.boss) { const w2 = w + textW(Q.place, 'tx', 21); T(g, '弱点', 272 + w2, 975, 'tb', 21, C.ink); elemBadge(g, Q.boss.weak, 340 + w2, 966, 38); } g.restore();
    let x = 40; const y = 1034; g.globalAlpha *= seg(tt, .9, .4); const it = (k, s) => { x += keycap(g, x, y, k, { h: 27, bg: '#ffffff', c: C.ink }) + 9; T(g, s, x, y + 7, 'tx', 19, '#ffffff'); x += textW(s, 'tx', 19) + 26; }; it('← →', '选择'); it('Enter', '换人'); it('R', '养成'); it('Esc', '返回'); g.restore();
    actionFlag(g, L, this.app.st('go'), 1416, 920, 474, 112, '出击', t, { ap: seg(tt, .7, .5) * al, key: 'F', en: 'SORTIE', tr: 14 });
  }

  drawRoster(g, L, t, p) {
    if (p <= 0) return; const s = this.dk, y = lerp(1120, 846, E.outBackS(p)); s.set([-60, y + 20], [1990, y - 16], [1990, 1140], [-60, 1140], [18 + Math.sin(t) * 3, 0, 0, 0]); drawSail(g, s, { fill: '#17276f', dark: '#050a2a', seams: 10, seamA: .3, patch: 0, shadow: .4, shy: -8, edge: '#ffffff', edgeA: .35 }); rope(g, -40, y - 6, 1980, y - 34, { w: 6, sag: -8 });
    ROSTER.forEach((id, i) => { const ch = this.sv0.chars[id], z = this.app.st('r' + i), q = E.outBack(seg(this.mt, .1 + i * .04, .35)); if (q <= 0 || this.mode !== 'pick') return; const x = 246 + i * 216, cy = 928 - z.h * 12, j = this.sv0.party.indexOf(id), c = EL[ch.el]; if (z.h > .02) { g.save(); g.globalAlpha *= z.h; g.fillStyle = rad(g, x, cy + 30, 0, 130, [[0, rgba(c.a, .75)], [1, rgba(c.a, 0)]]); g.fillRect(x - 130, cy - 100, 260, 260); g.restore(); }
      g.save(); g.translate(x, cy); g.scale(q * (1 - z.p * .06), q * (1 - z.p * .06)); crest(g, ch, 0, 0, 54 + z.h * 5, { es: .66 }); if (j >= 0) { const me = j === this.slot; drawFlag(g, -78, -66, me ? 76 : 62, 30, { t, amp: 1.2, fill: me ? C.gold : '#ffffff', tail: 'swallow', depth: 10, n: 6 }); T(g, me ? '当前' : `${j + 1} 号位`, -72, -44, 'tb', 17, C.ink); } g.restore();
      T(g, ch.n, x, cy + 90, 'ti', 34, '#ffffff', { a: 'c', al: q }); const pw = statsOf(ch).power; T(g, 'Lv.' + ch.lv, x - 10, cy + 118, 'nu', 23, '#a9c4ff', { a: 'r', al: q }); T(g, comma(pw), x + 2, cy + 118, 'nu', 25, '#ffffff', { al: q }); if (z.h > .4) morningStar(g, x, cy - 78, 14 * z.h, C.gold); });
    const z = this.app.st('rc'); if (this.mode === 'pick') { T(g, `为 ${this.slot + 1} 号位选择角色`, 1500, 922, 'ti', 28, '#ffffff', { al: p }); drawFlag(g, 1500, 964 + z.p * 4, 220 + z.h * 12 - z.p * 14, 58, { t, amp: 2.6, fill: mix('#ffffff', '#cfe2ff', z.h), tail: 'swallow', depth: 20 }); T(g, '取消', 1536, 1004, 'ti', 32, C.ink, { tr: 4 }); keycap(g, 1680, 993, 'Esc', { a: 'r', h: 27 }); }
  }

  // ---------- 养成 ----------
  drawProfile(g, L, t, ch, G, off) {
    const c = EL[ch.el], x = 78, y0 = 644; const S = this.now || statsOf(ch); T(g, ch.n, x, y0 + 62, 'ti', 84, C.ink, { tr: 4 }); const nw = textW(ch.n, 'ti', 84, 4); T(g, ch.en, x + nw + 14, y0 + 30, 'la', 17, C.ink3, { tr: 3 }); icon(g, ch.wp, x + nw + 30, y0 + 52, 32, INKP); T(g, WEAPON[ch.wp], x + nw + 52, y0 + 60, 'tb', 22, C.ink); elemBadge(g, ch.el, x + nw + 74 + textW(WEAPON[ch.wp], 'tb', 22) + 12, y0 + 51, 36);
    // 等级与经验：一道缝线
    const ly = y0 + 130; T(g, 'Lv.', x, ly, 'nu', 28, C.ink2); T(g, String(ch.lv), x + 32, ly, 'nu', 58, C.ink); const q = ch.exp[0] / ch.exp[1] * E.outCubic(seg(this.dt0, .35, .7)), bx = x + 104, bw = 344; T(g, '经验', bx, ly - 26, 'tx', 18, C.ink3); T(g, `${comma(ch.exp[0])} / ${comma(ch.exp[1])}`, bx + bw, ly - 26, 'nu', 21, C.ink2, { a: 'r' }); const n = 40; for (let i = 0; i < n; i++) { const xx = bx + i * bw / n; poly(g, [[xx + 4, ly - 14], [xx + 8, ly - 14], [xx + 5, ly + 2], [xx + 1, ly + 2]]); g.fillStyle = i / n < q ? c.a : rgba(C.ink, .15); g.fill(); }
    // 武器
    const wy = y0 + 170; g.setLineDash([8, 5]); line(g, x, wy, x + 470, wy - 4, rgba(C.ink, .3), 1.6); g.setLineDash([]); const w = ch.weapon; circ(g, x + 40, wy + 56, 40, null); g.fillStyle = lin(g, 0, wy, 0, wy + 100, [[0, mix(c.d, C.ink, .3)], [1, c.dk]]); g.fill(); ringS(g, x + 40, wy + 56, 40, c.a, 3); icon(g, ch.wp, x + 40, wy + 56, 60, { a: '#ffffff', b: c.x, h: '#ffffff', c: c.dk, x: c.l }); T(g, '武器', x + 96, wy + 32, 'tx', 18, C.ink3); T(g, w.n, x + 96, wy + 68, 'ti', 36, C.ink); const ww = textW(w.n, 'ti', 36); T(g, `Lv.${w.lv}`, x + 110 + ww, wy + 67, 'nu', 27, C.ink2); elemBadge(g, ch.el, x + 196 + ww, wy + 56, 32); T(g, '攻击 +' + w.atk, x + 218 + ww, wy + 66, 'nu', 24, c.d); T(g, w.d, x + 96, wy + 98, 'tx', 18, C.ink2);
  }

  drawDetail(g, L, t, z) {
    const m = clamp((z - .35) / .65), ch = this.sv0.chars[this.cid], c = EL[ch.el], a = this.app, p = E.outBackS(m), s = this.sh, br = Math.sin(t * .9); g.save(); g.translate((1 - E.outCubic(m)) * 900 + a.par.x * -8, a.par.y * -5); g.globalAlpha *= clamp(m * 2);
    s.set([664, 136], [1846, 108], [1872, 1012], [640, 1030], [-7, 18 + br * 4, -30 + br * 3, -10]); drawSail(g, s, { seams: 7, patch: 84, shadow: .34 }); mast(g, 622, 130, 1896, 96, 22); for (let i = 0; i < 10; i++) { const q = s.pt(i / 9, 0); rope(g, q[0], q[1] + 8, q[0], q[1] - 20, { w: 5 }); }
    const D = this.dt0, lab = (n, en, x, y) => { morningStar(g, x + 8, y - 11, 15, c.a); T(g, n, x + 28, y, 'ti', 33, C.ink); T(g, en, x + 40 + textW(n, 'ti', 33), y - 2, 'la', 14, C.ink3, { tr: 3 }); };
    // ---- 技能 ----
    lab('技能', 'SKILLS', 704, 196); ch.sk.forEach((id, i) => this.drawSkill(g, L, t, ch, id, i, seg(D, .25 + i * .06, .35, E.outCubic)));
    // ---- 徽印 ----
    lab('徽印', 'SIGILS', 704, 690); T(g, '点击槽位更换', 1270, 688, 'tx', 17, C.ink3, { a: 'r' }); const rp = E.outCubic(seg(D, .4, .5)); rope(g, 694, 716, lerp(694, 1290, rp), 704, { w: 5, sag: 12 }); ch.sg.forEach((q, i) => this.drawSigil(g, L, t, q, i, E.outBack(seg(D, .45 + i * .05, .4))));
    g.setLineDash([9, 6]); line(g, 1318, 190, 1306, 930, rgba(C.ink, .3), 1.8); g.setLineDash([]);
    // ---- 属性 ----
    lab('属性', 'STATUS', 1346, 188); this.drawStats(g, L, t, c, D);
    lab('特性汇总', 'TRAITS', 1342, 646); this.drawTraits(g, L, t, c, D);
    const bz = a.st('dback'); drawFlag(g, 1604, 962 + bz.p * 4, 226 + bz.h * 12 - bz.p * 14, 60, { t, amp: 3 + bz.h * 2, fill: mix(C.ink, C.azure, bz.h), dark: '#050a2a', tail: 'swallow', depth: 20, shadow: .24 }); T(g, '返回', 1638, 1003, 'ti', 32, '#ffffff', { tr: 4 }); keycap(g, 1788, 992, 'Esc', { a: 'r', bg: '#ffffff', c: C.ink, h: 27 }); g.restore();
    // 翻页 / 备选列表
    if (!this.edit) { for (const [id, x, k, d] of [['pv', 95, 'Q', -1], ['nx', 535, 'E', 1]]) { const h = a.st(id); g.save(); g.globalAlpha *= clamp(m * 3 - 2); g.translate(x + d * h.h * 6, 191); g.scale(1 - h.p * .12, 1 - h.p * .12); circ(g, 0, 0, 30 + h.h * 3, C.ink); circ(g, 0, 0, 27 + h.h * 3, mix('#ffffff', c.a, h.h)); g.beginPath(); g.moveTo(d * 10, 0); g.lineTo(-d * 7, -11); g.lineTo(-d * 7, 11); g.closePath(); g.fillStyle = mix(C.ink, '#ffffff', h.h); g.fill(); g.restore(); keycap(g, x, 238, k, { a: 'c', h: 25, al: clamp(m * 3 - 2) }); } }
    const ep = this.edit ? E.outCubic(seg(this.et, 0, .3)) : 1 - seg(this.et, 0, .18); if (ep > 0 && (this.edit || this.lastE)) this.drawCands(g, L, t, ep, ch, c);
  }

  drawSkill(g, L, t, ch, id, i, p) {
    if (p <= 0) return; const s = SKILLS[id], z = this.app.st('sk' + i), x = 704 + (1 - p) * 60, y = 218 + i * 104, c = EL[ch.el], eq = this.eq.t < 1 && this.eq.type === 'sk' && this.eq.i === i ? this.eq.t : 9; g.save(); g.globalAlpha *= p; const on = Math.max(z.s, z.h * .5);
    if (on > .01) drawFlag(g, x + 40, y + 6, 540, 84, { t, ph: i, amp: 2 + z.s * 2, fill: mix('#e3ecfd', c.a, z.s * .95), dark: z.s > .5 ? c.dk : '#2450c4', tail: 'swallow', depth: 24, taper: .06, al: clamp(on * 1.6), shade: .12 });
    const pop = eq < 1 ? 1 + .35 * Math.exp(-eq * 7) * Math.cos(eq * 18) : 1; g.save(); g.translate(x + 46, y + 48); g.scale(pop * (1 + z.h * .05 - z.p * .06), pop * (1 + z.h * .05 - z.p * .06)); skillKite(g, s.ic, 0, 0, 42, ch.el); g.restore(); keycap(g, x + 14, y + 84, String(i + 1), { a: 'c', h: 25 });
    const c1 = mix(C.ink, '#ffffff', z.s), c2 = mix(C.ink2, '#ffffff', z.s * .9); T(g, s.n, x + 106, y + 41, 'ti', 33, c1); const nw = textW(s.n, 'ti', 33); icon(g, 'ui_clock', x + 128 + nw, y + 30, 21, z.s > .5 ? MONO : pal(c.a)); T(g, s.cd + ' 秒', x + 144 + nw, y + 38, 'nu', 24, c2); wrap(s.d, 'tx', 19, 446).slice(0, 2).forEach((l, j) => T(g, l, x + 106, y + 65 + j * 23, 'tx', 19, c2)); g.restore(); if (eq < 1) glow(L, x + 46, y + 48, 160, c.a, .6 * (1 - eq));
  }
  drawSigil(g, L, t, q, i, p) {
    if (p <= 0) return; const z = this.app.st('sg' + i), tr = TRAITS[q.t], x = 746 + i * 97, sw = Math.sin(t * 1.5 + i * .8) * .035, y0 = 716 - i * 2 + 12 * Math.sin((i + .5) / 6 * Math.PI), on = Math.max(z.s, z.h * .5), eq = this.eq.t < 1 && this.eq.type === 'sg' && this.eq.i === i ? this.eq.t : 9; g.save(); g.translate(x, y0); g.rotate(sw); rope(g, 0, 0, 0, 44, { w: 3.6 }); g.scale(p, p); if (on > .01) { g.save(); g.globalAlpha *= on; g.fillStyle = rad(g, 0, 84, 0, 74, [[0, rgba(tr.c, .55)], [1, rgba(tr.c, 0)]]); g.fillRect(-74, 10, 148, 148); g.restore(); } const pop = eq < 1 ? 1 + .4 * Math.exp(-eq * 7) * Math.cos(eq * 18) : 1; sigilMedal(g, tr, q.r, 0, 84, (35 + z.h * 3 + z.s * 3 - z.p * 4) * pop); T(g, tr.n, 0, 150, 'tb', tr.n.length > 3 ? 18 : 20, C.ink, { a: 'c' }); T(g, 'Lv.' + q.lv, 0, 178, 'nu', 24, RAR[q.r].t, { a: 'c' }); g.restore(); if (z.s > .2) { morningStar(g, x, 922 + Math.sin(t * 5) * 3, 13 * z.s, C.coral); } if (eq < 1) glow(L, x, y0 + 84, 150, tr.c, .6 * (1 - eq));
  }

  drawStats(g, L, t, c, D) {
    const S = this.sv || {}, now = this.now, pv = this.pv; if (!now) return; const MAX = { atk: 4600, hp: 40000, crit: 70, cdmg: 130, brk: 280, og: 160 };
    STATS.forEach((r, i) => { const p = seg(D, .3 + i * .05, .35, E.outCubic); if (p <= 0) return; const y = 236 + i * 57, x = 1346, v = S[r.k], d = pv ? pv[r.k] - now[r.k] : 0; g.save(); g.globalAlpha *= p; g.translate((1 - p) * 30, 0); const col = d > 0 ? C.up : d < 0 ? C.down : C.ink; if (d) { g.fillStyle = lin(g, x, 0, x + 480, 0, [[0, rgba(col, 0)], [.6, rgba(col, .13)], [1, rgba(col, .2)]]); g.fillRect(x, y - 32, 480, 50); }
      T(g, r.n, x, y, 'tb', 23, C.ink); const show = comma(v) + (r.u || ''); T(g, show, x + 262, y + 2, 'nu', 36, C.ink, { a: 'r' }); if (pv && d) { icon(g, 'ui_go', x + 290, y - 10, 21, pal(col)); T(g, comma(pv[r.k]) + (r.u || ''), x + 388, y + 2, 'nu', 36, col, { a: 'r' }); poly(g, d > 0 ? [[x + 404, y - 4], [x + 413, y - 20], [x + 422, y - 4]] : [[x + 404, y - 20], [x + 422, y - 20], [x + 413, y - 4]]); g.fillStyle = col; g.fill(); T(g, comma(Math.abs(d)), x + 428, y, 'ni', 25, col); }
      const bx = x, by = y + 11, bw = 476, q = clamp(v / MAX[r.k]), n = clamp((pv ? pv[r.k] : now[r.k]) / MAX[r.k]); line(g, bx, by, bx + bw, by - 2, rgba(C.ink, .14), 5); line(g, bx, by, bx + bw * Math.min(q, n) * p, by - 2 * Math.min(q, n), c.a, 5); if (d > 0) line(g, bx + bw * q, by - 2 * q, bx + bw * n, by - 2 * n, rgba(C.up, .65 + .35 * Math.sin(t * 7)), 7); if (d < 0) line(g, bx + bw * n, by - 2 * n, bx + bw * q, by - 2 * q, rgba(C.down, .65 + .35 * Math.sin(t * 7)), 7); g.restore(); });
    const y = 584, d = pv ? pv.power - now.power : 0; icon(g, 'ui_power', 1364, y - 15, 38, pal(c.a)); T(g, '战力', 1390, y, 'ti', 29, C.ink); T(g, comma(S.power), 1608, y + 4, 'nu', 48, C.ink, { a: 'r' }); if (d) { const col = d > 0 ? C.up : C.down; icon(g, 'ui_go', 1636, y - 13, 23, pal(col)); T(g, comma(pv.power), 1766, y + 4, 'nu', 48, col, { a: 'r' }); T(g, (d > 0 ? '+' : '−') + Math.abs(d), 1776, y, 'ni', 27, col); }
  }
  drawTraits(g, L, t, c, D) {
    const A = this.nowT, B = this.pvT; if (!A) return; const map = new Map(A.map(q => [q.t, { ...q, nv: B ? 0 : q.lv }])); if (B) B.forEach(q => { const m = map.get(q.t); if (m) m.nv = q.lv; else map.set(q.t, { ...q, lv: 0, nv: q.lv }); }); [...map.values()].slice(0, 7).forEach((q, i) => { const p = seg(D, .45 + i * .05, .35, E.outCubic); if (p <= 0) return; const tr = TRAITS[q.t], y = 688 + i * 40, x = 1342; g.save(); g.globalAlpha *= p; circ(g, x + 15, y - 9, 17, mix(tr.c, C.ink, .2)); icon(g, tr.ic, x + 15, y - 9, 22, MONO); T(g, tr.n, x + 42, y, 'tb', 21, C.ink); const d = q.nv - q.lv, col = d > 0 ? C.up : d < 0 ? C.down : C.ink; const bx = x + 148, bw = 222; for (let k = 0; k < q.cap; k++) { const xx = bx + k * bw / q.cap, w = bw / q.cap - 2.4; poly(g, [[xx + 3, y - 18], [xx + w + 3, y - 18], [xx + w, y], [xx, y]]); const a0 = k < Math.min(q.lv, q.nv), a1 = k < Math.max(q.lv, q.nv); g.fillStyle = a0 ? tr.c : a1 ? rgba(col, .6 + .35 * Math.sin(t * 7)) : rgba(C.ink, .12); g.fill(); } T(g, 'Lv.' + (B ? q.nv : q.lv), x + 424, y, 'nu', 26, d ? col : C.ink, { a: 'r' }); T(g, '/' + q.cap, x + 428, y, 'nu', 19, C.ink3); if (d) T(g, (d > 0 ? '▲' : '▼') + Math.abs(d), x + 462, y - 1, 'nu', 19, col); g.restore(); });
  }

  drawCands(g, L, t, p, ch, c) {
    const E1 = this.edit || this.lastE; const sk = E1.type === 'sk', list = sk ? ch.pool.map(id => ({ id, on: ch.sk.indexOf(id) })) : this.sv0.bag.map((s, i) => ({ s, i })), rh = sk ? 96 : 78; g.save(); g.fillStyle = lin(g, 0, 0, 660, 0, [[0, rgba('#0a1650', .80 * p)], [.8, rgba('#0a1650', .62 * p)], [1, rgba('#0a1650', 0)]]); g.fillRect(0, 128, 660, H - 128); g.save(); g.globalAlpha *= clamp(p * 1.6); g.translate((1 - p) * -90, 0); mast(g, 72, 130, 48, 1100, 20); g.restore(); T(g, sk ? `更换技能　槽位 ${E1.i + 1}` : `更换徽印　槽位 ${E1.i + 1}`, 92, 176, 'ti', 32, '#ffffff', { al: p });
    list.forEach((q, i) => { const e = E.outBackS(seg(this.edit ? this.et : .4, .04 + i * .03, .32)) * p; if (e <= 0) return; const z = this.app.st('c' + i), cur = sk ? q.on === E1.i : false, y = 196 + i * rh, h = rh - 12, x = 66 - i * 2, hv = Math.max(z.h, this.cand === i && this.edit ? 1 : 0), w = (500 + hv * 46 - z.p * 16) * e; drawFlag(g, x, y, w, h, { t, ph: i * .8, amp: 2.4 + hv * 2.4, fill: mix('#ffffff', sk ? c.a : TRAITS[q.s.t].c, hv), dark: hv > .5 ? '#0a1650' : '#2450c4', tail: 'swallow', depth: 22, taper: .07, shadow: .3, shx: 4, shy: 7 }); if (e < .6) return; const c1 = mix(C.ink, '#ffffff', hv), c2 = mix(C.ink2, '#ffffff', hv * .92);
      if (sk) { const S = SKILLS[q.id]; skillKite(g, S.ic, x + 50, y + h / 2, 35, ch.el, { shadow: 0 }); T(g, S.n, x + 98, y + 37, 'ti', 31, c1); const nw = textW(S.n, 'ti', 31); icon(g, 'ui_clock', x + 118 + nw, y + 27, 18, hv > .5 ? MONO : pal(c.a)); T(g, S.cd + ' 秒', x + 132 + nw, y + 34, 'nu', 22, c2); T(g, bonus(S.b), x + 98, y + 66, 'nu', 20, c2); if (q.on >= 0) { drawFlag(g, x + w - 122, y + 10, 78, 28, { t, amp: 1, fill: cur ? C.gold : '#dbe6fb', tail: 'swallow', depth: 9, n: 6, shadow: 0 }); T(g, cur ? '当前' : '槽 ' + (q.on + 1), x + w - 112, y + 31, 'tb', 17, C.ink); } }
      else { const tr = TRAITS[q.s.t]; sigilMedal(g, tr, q.s.r, x + 50, y + h / 2, 25); T(g, tr.n, x + 98, y + 31, 'ti', 28, c1); T(g, 'Lv.' + q.s.lv, x + 112 + textW(tr.n, 'ti', 28), y + 30, 'nu', 25, hv > .5 ? '#ffffff' : RAR[q.s.r].t); T(g, tr.d, x + 98, y + 55, 'tx', 17, c2); }
      if (hv > .3 && this.edit) morningStar(g, x + 4, y + h / 2, 21 * hv, C.gold); });
    g.restore();
  }
}
const SN = { atk: '攻击', hp: '生命', crit: '暴击', cdmg: '爆伤', brk: '削减', og: '充能' };
const bonus = b => Object.keys(b).map(k => `${SN[k]}${b[k] > 0 ? '+' : '−'}${Math.abs(b[k])}`).join('  ');
// 出击转场上的大字
function sortieTitle(g, L, p, q) {
  const a = E.outBack(clamp(p / .25)), o = p > .8 ? 1 - (p - .8) / .2 : 1; if (o <= 0) return; g.save(); g.globalAlpha *= o; g.translate(960 + (p - .4) * 90, 560); g.rotate(-.14); g.scale(lerp(2.4, 1, a), lerp(2.4, 1, a)); g.globalAlpha *= clamp(p * 9); T(g, '出击', 0, 110, 'ac', 380, '#ffffff', { a: 'c', sc: C.ink, sw: 40, tr: 20 }); T(g, 'SET SAIL', 30, 190, 'la', 46, '#ffffff', { a: 'c', tr: 20, sc: C.ink, sw: 12 }); g.restore();
}
