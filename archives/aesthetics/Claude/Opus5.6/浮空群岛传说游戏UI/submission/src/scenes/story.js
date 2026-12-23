// 剧情画面：对话写在兜风的横帆上；名词解释是系在词上的风筝；章节卡是整屏的大帆
import { TAU, clamp, lerp, E, seg, pulse, rgba, mix, hash, approach } from '../core/util.js';
import { C, T, Tc, para, wrap, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, lin, rad, poly, Sail, drawSail, fontStr } from '../core/gfx.js';
import { W, H, windLines } from '../core/app.js';
import { mast, keycap } from '../core/widgets.js';
import { icon, pal, MONO } from '../art/icons.js';
import { EL, crest, paintLivery, elemBadge } from '../art/livery.js';
import { CHARS, STORY, TERMS, WEAPON } from '../data/data.js';
import { SKIES, mixSky } from '../art/skies.js';

const TX = 520, TY = 868, TW = 1130, SZ = 40, LH = 64, F = 'se';
const NOHEAD = '，。、；：？！」』）…—';
function layout(src) { // 解析 [名词] 并排版
  const out = []; let term = null; for (const ch of src) { if (ch === '[') { term = ''; continue; } if (ch === ']') { out.filter(c => c.tk === '').forEach(c => { c.tk = term; }); term = null; continue; } if (term != null) term += ch; out.push({ ch, tk: term != null ? '' : null }); }
  let x = 0, l = 0; out.forEach((c, i) => { const w = textW(c.ch, F, SZ) + 1; if (x + w > TW && !NOHEAD.includes(c.ch)) { x = 0; l++; } c.x = x; c.l = l; c.w = w; x += w; }); return out;
}

export class StoryScene {
  constructor() { this.sail = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.liv = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.kite = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.card = [0, 1, 2].map(() => new Sail([0, 0], [0, 0], [0, 0], [0, 0])); }
  enter(d) { this.id = d.id || 'ch3'; this.S = STORY[this.id]; this.i = 0; this.lt = -1.15; this.st = 0; this.sp = 0; this.prev = null; this.phase = d.card ? 'card' : 'talk'; this.ct = 0; this.auto = false; this.ff = false; this.wait = 0; this.pin = null; this.pop = null; this.pa = 0; this.L = layout(this.S.lines[0][1]); this.n = 0; this.left = false; }
  skyNow() { const s = SKIES[this.S.sky]; return { ...s, uM: [s.uM[0], .50, s.uM[2], s.uM[3]] }; }
  get done() { return this.n >= this.L.length; }
  next() {
    if (this.phase === 'card') { if (this.ct > 1.6) this.leaveCard(); return; } if (this.lt < 0) return;
    if (!this.done) { this.n = this.L.length; return; } this.pin = null;
    if (this.i + 1 >= this.S.lines.length) { this.phase = 'card'; this.ct = 0; this.ff = this.auto = false; this.app.shake(5, .3); return; }
    const a = this.S.lines[this.i][0], b = this.S.lines[++this.i][0]; this.L = layout(this.S.lines[this.i][1]); this.n = 0; this.lt = a !== b ? -.16 : 0; if (a !== b) { this.prev = a; this.sp = 0; } this.wait = 0;
  }
  leaveCard() { if (this.left) return; this.left = true; this.app.go(this.S.next, { cols: ['#ffb23a', '#f0442f', '#ffffff'], dur: .6 }); }
  tap() { this.next(); }
  enterKey() { this.next(); }
  key(k) { if (k === 'a' || k === 'A') { this.toggle('auto'); return true; } if (k === 'f' || k === 'F' || k === 'Control') { this.toggle('ff'); return true; } if (k === 'Enter' || k === ' ' || k === 'ArrowRight' || k === 'ArrowDown') { const z = this.app.kbd && this.app.active.find(q => q.id === this.app.focus); if (z && z.group === 'btn' && k === 'Enter' && this.app.focus && this.app.focus !== 'nx') { z.on(); return true; } this.next(); return true; } }
  toggle(w) { if (this.phase !== 'talk') return; if (w === 'auto') { this.auto = !this.auto; this.ff = false; } else { this.ff = !this.ff; this.auto = false; } this.pin = null; }
  back() { if (this.pin) { this.pin = null; return; } this.app.go('title', { kind: 'clouds', dur: .7, data: { menu: true } }); }
  pos(c) { const q = this.L[c]; return [TX + q.x, TY + q.l * LH]; }

  update(dt) {
    const a = this.app; this.sp += dt; this.lt += dt;
    if (this.phase === 'card') { this.ct += dt; if (this.ct > 3.35 && a.mode !== 'hold') this.leaveCard(); return; }
    const cps = [15, 27, 60][a.settings.text] * (this.ff ? 9 : 1); if (this.lt > 0 && !this.done) this.n = Math.min(this.L.length, this.n + cps * dt);
    if (this.done && !this.pin && !(this.pop && this.pop.hov)) { this.wait += dt; if (this.ff && this.wait > .14) this.next(); else if (this.auto && this.wait > 1.0 + this.L.length * .035) this.next(); }
    // 名词热区
    if (this.phase !== 'talk') return; const runs = {}; this.L.forEach((c, i) => { if (c.tk && i < this.n) { const k = c.tk + '|' + c.l; const r = runs[k] || (runs[k] = { k: c.tk, x0: c.x, x1: 0, l: c.l, e: 0 }); r.x1 = c.x + c.w; r.e = i; } });
    let hov = null; for (const k in runs) { const r = runs[k], id = 'tm' + r.k; a.zone(id, TX + r.x0 - 8, TY + r.l * LH - 44, r.x1 - r.x0 + 16, 60, () => { this.pin = this.pin === r.k ? null : r.k; }, { group: 'tm' }); if (a.hot(id)) hov = r; if (this.pin === r.k && !hov) hov = r; }
    if (hov) { this.pop = { k: hov.k, x: TX + (hov.x0 + hov.x1) / 2, y: TY + hov.l * LH - 38, hov: true }; } else if (this.pop) this.pop.hov = false;
    this.pa = approach(this.pa, hov ? 1 : 0, hov ? 11 : 16, dt); if (this.pa < .01 && !hov) this.pop = null;
    a.zone('auto', 1424, 996, 176, 56, () => this.toggle('auto'), { sel: this.auto, group: 'btn' }); a.zone('ff', 1622, 990, 176, 56, () => this.toggle('ff'), { sel: this.ff, group: 'btn' });
  }

  draw(g, L) {
    const t = this.app.t, tt = this.t, a = this.app, px = a.par.x, py = a.par.y; windLines(g, t, 9, .75, 1.6, { y0: 40, y1: 700 });
    const inn = E.outQuint(seg(tt, .15, .8)), out = this.phase === 'card' ? E.inCubic(seg(this.ct, .1, .4)) : 0;
    // 左上：地点与时刻
    const wp = seg(tt, .4, .5) * (1 - out); if (wp > 0) { g.save(); g.globalAlpha *= wp; g.translate((1 - E.outCubic(wp)) * -40, 0); morningStar(g, 74, 82, 22, C.gold); T(g, this.S.where, 108, 88, 'ti', 38, '#ffffff', { sc: rgba(C.ink, .9), sw: 9 }); T(g, this.S.when, 110, 122, 'tx', 21, '#ffffff', { sc: rgba(C.ink, .85), sw: 6 }); line(g, 108, 134, 108 + 320 * E.outCubic(wp), 134, rgba('#ffffff', .85), 2); g.restore(); }
    if (this.phase === 'talk' || out < 1) { g.save(); g.translate(px * -5, (1 - inn) * 420 + out * 460 + py * -4); this.drawTalk(g, L, t); g.restore(); }
    if (this.pop && this.pa > .01) this.drawKite(g, L, t);
    if (this.phase === 'card') this.drawCard(g, L, t);
  }

  drawTalk(g, L, t) {
    const ln = this.S.lines[this.i], ch = CHARS[ln[0]], c = EL[ch.el], sp = this.sp, pv = this.prev && CHARS[this.prev]; const s = this.sail, br = Math.sin(t * 1.05), gust = Math.exp(-Math.max(0, sp) * 4) * Math.sin(sp * 15) * 16;
    rope(g, 118, 764, -40, 560, { w: 5 }); rope(g, 1826, 724, 1960, 540, { w: 5 });
    s.set([112, 768], [1830, 728], [1990, 1150], [-70, 1150], [26 + br * 4 + gust, 10, 0, 10]); drawSail(g, s, { seams: 9, patch: 90, shadow: .30, shy: -6, shx: 0, edgeA: .3 });
    // 说话人的帆面：换人时旧帆落下、新帆扬起
    const k = E.outBackS(seg(sp, .10, .5)), kp = pv ? 1 - E.inCubic(seg(sp, 0, .16)) : 0; const lv = (cc, q) => { if (q <= .01) return; const l = this.liv, top = 778, bot = lerp(790, 1120, q); l.set([-30, 742], [400, top - 24], [470 + br * 6, bot], [-60, bot + 20], [8, 24 + br * 5 + gust * .7, -26 * q, 0]); drawSail(g, l, { paint: paintLivery(cc.el), seams: 5, seamA: .14, dark: EL[cc.el].dk, patch: 40, shadow: .26, shx: 6, shy: 6 }); };
    if (kp > 0) lv(pv, kp); lv(ch, k); mast(g, -30, 742, 414, 748, 18);
    for (let i = 0; i < 4; i++) { const p = [30 + i * 118, 746 + i * 1.4]; rope(g, p[0], p[1] + 14, p[0], p[1] - 12, { w: 4 }); }
    // 纹章
    const e = E.outBack(seg(sp, .14, .5)), kk = k > 0 ? 1 : 0; g.save(); g.translate(204, 918); g.rotate((1 - E.outCubic(seg(sp, .14, .5))) * -1.5); g.scale(lerp(.3, 1, e), lerp(.3, 1, e)); crest(g, ch, 0, 0, 118, { al: clamp(seg(sp, .1, .15)) }); g.restore();
    // 名旗
    const f = { t, amp: 5, k: .8, sp: 3.2, taper: .14, tail: 'swallow', depth: 30 }, w = 430 * E.outBackS(seg(sp, .08, .42)); if (w > 20) { drawFlag(g, 338, 742, w, 84, { ...f, fill: c.d, dark: c.dk, grad: lin(g, 338, 0, 768, 0, [[0, mix(c.d, C.ink, .3)], [1, c.a]]), shadow: .26 }); const wv = { x: 338, w: 430, amp: 5, k: .8, sp: 3.2, t }; const na = seg(sp, .22, .22); g.save(); g.globalAlpha *= na; flagText(g, ch.n, 372, 801, 'ti', 54, '#ffffff', { tr: 4 }, wv); const nw = textW(ch.n, 'ti', 54, 4); flagText(g, ch.en, 392 + nw, 798, 'la', 17, c.x, { tr: 3 }, wv); g.restore(); cringle(g, 342, 752, 8); cringle(g, 342, 816, 8); }
    // 船员列：谁在说话一目了然
    ['ailin', 'luoke', 'xiya', 'baerduo'].forEach((id, i) => { const on = id === ln[0], q = on ? E.outBack(seg(sp, .05, .35)) : 0, x = 1500 + i * 84, y = 768 - i * 2 - q * 14; crest(g, CHARS[id], x, y, 27 + q * 6, { elem: 0, al: on ? 1 : .92 }); if (!on) { circ(g, x, y, 28, 'rgba(226,236,252,.62)'); } else morningStar(g, x, y - 48, 11, C.gold); });
    // 正文
    const n = Math.floor(this.n), frac = this.n; for (let i = 0; i < this.L.length && i <= frac; i++) { const q = this.L[i], ag = this.done ? 1 : clamp((frac - i) / 3.2); if (ag <= 0) continue; const x = TX + q.x, y = TY + q.l * LH + (1 - ag) * 9; T(g, q.ch, x, y, F, SZ, q.tk ? C.azure : C.ink, { al: ag }); }
    // 名词的缝线与小星
    const seen = {}; this.L.forEach((q, i) => { if (!q.tk || i >= this.n) return; const h = this.app.st('tm' + q.tk).h, y = TY + q.l * LH + 12; g.save(); g.setLineDash([7, 4]); line(g, TX + q.x + 1, y, TX + q.x + q.w - 1, y, mix(C.azure, C.coral, h), 2.6 + h); g.restore(); const nx = this.L[i + 1]; if (!nx || nx.tk !== q.tk) star(g, TX + q.x + q.w + 1, TY + q.l * LH - 32, 9 + h * 5 + Math.sin(t * 4) * 1.2, C.gold); });
    if (this.done && !this.ff) { const q = this.L[this.L.length - 1], y = TY + q.l * LH - 12 + Math.sin(t * 5) * 4; let x = TX + q.x + q.w + 26; morningStar(g, x, y, 15, C.ink); morningStar(g, x, y, 11, C.coral); }
    // 自动 / 快进
    [['auto', '自动', 'ui_auto', 'A', this.auto], ['ff', '快进', 'ui_ff', 'F', this.ff]].forEach(([id, n2, ic, key, on], i) => { const z = this.app.st(id), x = 1430 + i * 198, y = 998 - i * 6 + z.p * 4, sel = z.s; drawFlag(g, x, y, 172 + z.h * 10 - z.p * 14, 52, { t, ph: i, amp: 2.4 + sel * 2.4, sp: 3 + sel * 3, fill: mix(mix('#e3ecfb', '#cfe2ff', z.h), C.azure, sel), dark: sel > .5 ? '#0a2a90' : '#2450c4', tail: 'swallow', depth: 16, taper: .08, shadow: .2, shx: 3, shy: 6, n: 10 }); const col = mix(C.ink, '#ffffff', sel); g.save(); g.translate(x + 32, y + 26); if (on && i === 0) g.rotate(t * 2.4); icon(g, ic, on && i === 1 ? Math.sin(t * 14) * 2 : 0, 0, 27, { a: col, h: col, b: col, c: col, x: col }); g.restore(); T(g, n2, x + 54, y + 36, 'ti', 28, col); keycap(g, x + 146, y + 26, key, { a: 'r', h: 24, bg: sel > .5 ? '#ffffff' : C.ink, c: sel > .5 ? C.azure : '#ffffff' }); });
  }

  drawKite(g, L, t) {
    const p = this.pop, q = TERMS[p.k], a = this.pa, e = E.outBackS(a); const w = 620, lines = wrap(q.d, 'tx', 25, w - 84), h = 176 + lines.length * 40; let x = clamp(p.x - w * .38, 60, W - w - 90), y = p.y - h - 132 - Math.sin(t * 1.4) * 5; const rot = -.018 + Math.sin(t * 1.1) * .008;
    g.save(); g.globalAlpha *= clamp(a * 1.6); rope(g, p.x, p.y, x + w * .42, y + h - 4, { sag: 10 * (1 - a), w: 4 }); star(g, p.x, p.y, 12, C.gold); g.translate(x + w * .4, y + h); g.rotate(rot); g.scale(lerp(.55, 1, e), lerp(.2, 1, e)); g.translate(-w * .4, -h);
    const s = this.kite; s.set([6, 12], [w - 4, -6], [w + 14, h - 6], [-8, h + 6], [-8, 14 + Math.sin(t * 1.7) * 4, -18, -6]); drawSail(g, s, { fill: '#ffffff', seams: 4, patch: 54, shadow: .42, shb: 50 }); g.globalAlpha *= clamp(a * 2 - .8);
    circ(g, 66, 66, 40, C.ink); icon(g, q.ic, 66, 66, 56, q.ic === 'ignis' ? pal('#ff9a4d') : MONO); T(g, p.k, 122, 78, 'ti', 46, C.ink); const kw = textW(p.k, 'ti', 46); drawFlag(g, 138 + kw, 48, 34 + q.kind.length * 24, 36, { t, amp: 1.4, fill: C.azure, dark: '#0a2a90', tail: 'swallow', depth: 11, n: 6 }); T(g, q.kind, 152 + kw, 74, 'tb', 20, '#ffffff'); T(g, q.en, 124, 104, 'la', 14, C.ink3, { tr: 2.4 });
    g.setLineDash([8, 5]); line(g, 36, 126, w - 34, 120, rgba(C.ink, .35), 1.6); g.setLineDash([]); lines.forEach((l, i) => T(g, l, 40, 166 + i * 40, 'tx', 25, C.ink)); g.restore();
  }

  drawCard(g, L, t) {
    const c = this.ct, K = this.S.card, ch3 = this.id === 'ch3'; const P = ch3 ? ['#ffb23a', '#ff6a3a', '#c81e2c', '#7a0f22'] : ['#ffd45a', '#4aa3ff', '#1f5fe0', '#0d2f9a'];
    // 三道帆依次掠过，最后一面留在画面上
    const sw = (p, col, d2) => { if (p <= 0) return; const f = lerp(-560, W + 640, E.inOutQuint(p)); g.beginPath(); g.moveTo(-60, -40); g.lineTo(f + 220, -40); g.quadraticCurveTo(f + 420, H * .45, f - 190, H + 40); g.lineTo(-60, H + 40); g.closePath(); g.fillStyle = col; g.fill(); return f; };
    sw(seg(c, .05, .75), P[0]); sw(seg(c, .15, .75), P[1]); const p3 = seg(c, .27, .8); const gr = lin(g, 0, 0, W, H, [[0, P[3]], [.45, P[2]], [1, P[1]]]); sw(p3, gr); if (p3 <= 0) return;
    g.save(); const f = lerp(-560, W + 640, E.inOutQuint(p3)); g.beginPath(); g.moveTo(-60, -40); g.lineTo(f + 220, -40); g.quadraticCurveTo(f + 420, H * .45, f - 190, H + 40); g.lineTo(-60, H + 40); g.closePath(); g.clip();
    // 布幅与风褶
    for (let i = 0; i < 12; i++) { const x = -300 + i * 210 + Math.sin(t * .8 + i) * 4; g.beginPath(); g.moveTo(x + 240, -20); g.quadraticCurveTo(x + 420, H * .45, x - 170, H + 20); g.lineWidth = 2; g.strokeStyle = 'rgba(40,0,20,.20)'; g.stroke(); g.beginPath(); g.moveTo(x + 260, -20); g.quadraticCurveTo(x + 440, H * .45, x - 150, H + 20); g.lineWidth = 26; g.strokeStyle = 'rgba(255,255,255,.035)'; g.stroke(); }
    const dr = c * 14; // 巨大的章节数字与首领纹
    const np = E.outQuint(seg(c, .5, .9)); g.save(); g.globalAlpha *= np; T(g, K.num, 210 - (1 - np) * 260 + dr, 1000, 'ac', 1180, 'rgba(255,255,255,.10)'); g.restore(); if (ch3) icon(g, 'ignis', 1610 - dr + (1 - np) * 200, 560, 880, { a: 'rgba(255,220,150,.11)', b: 'rgba(40,0,20,.16)', h: 'rgba(255,240,200,.12)', c: 'rgba(60,0,20,.18)', x: 'rgba(255,190,90,.18)' }); else morningStar(g, 1560 - dr, 520, 620 * np, 'rgba(255,240,190,.13)', t * .03);
    windLines(g, t, 8, .55, 1.3, { y0: 60, y1: 1020 });
    // 文字
    const a1 = E.outCubic(seg(c, .62, .5)); g.save(); g.globalAlpha *= a1; T(g, K.no, 380, 388, 'ti', 78, '#ffe3a6', { tr: lerp(40, 14, a1) }); T(g, K.en, 700, 380, 'la', 26, '#ffe9cf', { tr: lerp(14, 7, a1) }); g.restore();
    const rl = E.outQuint(seg(c, .7, .8)); if (rl > 0) rope(g, 380, 430, 380 + 1160 * rl, 430 - 18 * rl, { w: 6, sag: 8 });
    const sx = lerp(380, 1546, rl); if (rl > 0) { morningStar(g, sx, 430 - 18 * rl, 34 * (1 + .1 * Math.sin(t * 5)), '#5a0a1e'); morningStar(g, sx, 430 - 18 * rl, 27 * (1 + .1 * Math.sin(t * 5)), C.gold); glow(L, sx, 412, 120, '#ffcf7a', .25); }
    [...K.t].forEach((q, i) => { const p = seg(c, .78 + i * .085, .5); if (p <= 0) return; const e = E.outBackS(p), x = 500 + i * 268 + dr * .4, y = 600; g.save(); g.beginPath(); g.rect(x - 190, y - 190, 380, lerp(0, 420, E.outCubic(p))); g.clip(); g.translate(x, y + (1 - e) * 120); g.rotate((1 - e) * .12); g.font = fontStr('ti', 262); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = ch3 ? 'rgba(80,6,24,.55)' : 'rgba(8,26,100,.55)'; g.save(); g.translate(7, 12); g.strokeText(q, 0, 0); g.restore(); g.fillStyle = lin(g, 0, -130, 0, 130, [[0, '#ffffff'], [.6, '#fff6e2'], [1, '#ffdc9e']]); g.fillText(q, 0, 0); g.restore(); });
    const a2 = seg(c, 1.3, .5); if (a2 > 0) T(g, K.sub, 388, 812, 'la', 36, '#ffeed6', { al: a2, tr: lerp(9, 4, E.outCubic(a2)) });
    g.restore();
  }
}
