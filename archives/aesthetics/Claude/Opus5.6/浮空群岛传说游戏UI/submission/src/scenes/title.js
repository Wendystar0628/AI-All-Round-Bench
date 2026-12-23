// 标题画面：晨星号满帆迎面而来，标志写在主帆上
import { TAU, clamp, lerp, E, seg, pulse, rgba, mix, hash, approach } from '../core/util.js';
import { C, T, Tc, textW, drawFlag, flagText, flagWave, star, morningStar, glow, rope, cringle, line, circ, ringS, lin, rad, poly, Sail, drawSail, fontStr } from '../core/gfx.js';
import { W, H, FocusStar, windLines } from '../core/app.js';
import { mast, keycap } from '../core/widgets.js';
import { icon, pal, MONO } from '../art/icons.js';

const LOGO = [['浮', 548, 520, 292], ['空', 812, 508, 272], ['群', 1076, 512, 280], ['岛', 1348, 520, 296]];
const ITEMS = [
  { id: 'cont', n: '继续游戏', en: 'CONTINUE', d: ['第三章　熔炉之巅', '火山岛空域　·　游玩时间 36:42'] },
  { id: 'new', n: '新游戏', en: 'NEW GAME', d: ['第一章　晨星启航', '从初次出航的早晨开始'] },
  { id: 'set', n: '设置', en: 'SETTINGS', d: ['文字　·　画面　·　战斗', '调整游玩时的手感'] },
];
const OPTS = [
  { k: 'text', n: '文字速度', d: '剧情对话逐字出现的快慢', v: ['慢', '标准', '快'] },
  { k: 'shake', n: '画面震动', d: '重击与演出时的镜头震动', v: ['关', '弱', '强'] },
  { k: 'dmg', n: '伤害数字', d: '战斗中显示哪些伤害数字', v: ['全部', '仅重击'] },
  { k: 'auto', n: '连锁时机', d: '第一个奥义由谁来释放', v: ['自动接续', '等我按键'] },
];
// 自内上角放射的条幅（球帆的拼片）
const gore = (cols, dir) => (g, s) => { const n = cols.length, A0 = -.12, A1 = Math.PI / 2 + .12; for (let i = 0; i < n; i++) { const e = t => A0 + (A1 - A0) * t, N = 18; g.beginPath(); const at = (an, r) => { const u = Math.cos(an + .22 * r) * r, v = Math.sin(an + .22 * r) * r; return s.pt(dir < 0 ? 1.02 - u : -.02 + u, v - .02); }; for (let j = 0; j <= N; j++) { const p = at(e(i / n), j / N * 1.7); j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } for (let j = N; j >= 0; j--) { const p = at(e((i + 1) / n) + .004, j / N * 1.7); g.lineTo(p[0], p[1]); } g.closePath(); g.fillStyle = cols[i]; g.fill(); } };

export class TitleScene {
  constructor() { this.sky = 'dawn'; this.o = document.createElement('canvas'); this.og = this.o.getContext('2d'); this.main = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.top = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); this.side = [0, 1].map(() => new Sail([0, 0], [0, 0], [0, 0], [0, 0])); this.sheet = new Sail([0, 0], [0, 0], [0, 0], [0, 0]); }
  enter(d) { this.st = d.menu ? 'menu' : 'wait'; this.mt = d.menu ? -1.1 : 0; this.lead = d.menu ? 1.9 : 0; this.sel = 0; this.fs = new FocusStar(); this.setT = -1; this.setOn = false; this.row = 0; this.confirm = -1; this.a = 0; }
  get T() { return this.t + this.lead; }
  open() { if (this.st !== 'wait') return; this.st = 'menu'; this.mt = 0; const a = this.app; a.flash('#ffffff', .55, .5); a.shake(9, .45); a.shock(960, 862, .035, .8); }
  tap() { if (this.st === 'wait' && this.T > 1.2) this.open(); }
  key(k) {
    if (this.st === 'wait') { if (this.T > 1.2) this.open(); return true; }
    if (this.setOn) { if (k === 'Escape' || k === 'Backspace') { this.closeSet(); return true; } const o = OPTS[this.row]; if (k === 'ArrowUp' || k === 'w') { this.row = (this.row + 3) % 4; return true; } if (k === 'ArrowDown' || k === 's') { this.row = (this.row + 1) % 4; return true; } if (k === 'ArrowLeft' || k === 'a') { this.bump(this.row, -1); return true; } if (k === 'ArrowRight' || k === 'd' || k === 'Enter' || k === ' ') { this.bump(this.row, 1); return true; } return true; }
    if (k === 'ArrowUp' || k === 'w') { this.pick((this.sel + 2) % 3); return true; } if (k === 'ArrowDown' || k === 's') { this.pick((this.sel + 1) % 3); return true; }
    if (k === 'Enter' || k === ' ') { this.choose(this.sel); return true; }
  }
  pick(i) { if (i !== this.sel) { this.sel = i; this.selT = this.app.t; } }
  bump(i, d) { const o = OPTS[i], s = this.app.settings, n = o.v.length; s[o.k] = (s[o.k] + d + n) % n; if (o.k === 'shake') this.app.shake(14, .4); }
  closeSet() { this.setOn = false; this.setT = 0; }
  back() { if (this.setOn) return this.closeSet(); if (this.st === 'menu') { this.st = 'wait'; this.mt = 0; } }
  choose(i) {
    if (this.confirm >= 0 || this.st !== 'menu') return; this.pick(i); const a = this.app; a.flash('#fff2c8', .4, .35); a.shake(5, .3);
    if (i === 2) { this.setOn = true; this.setT = 0; return; }
    this.confirm = 0; a.punch(.05, .6); a.go('story', { kind: 'clouds', dur: .85, hold: .1, data: { id: i === 0 ? 'ch3' : 'ch1' } });
  }
  update(dt) {
    const a = this.app; this.mt += dt; if (this.setT >= 0) this.setT += dt; if (this.confirm >= 0) this.confirm += dt; this.a = approach(this.a, this.st === 'menu' ? 1 : 0, 7, dt);
    if (this.st === 'menu' && !this.setOn && this.mt > .2) ITEMS.forEach((m, i) => a.zone('m' + i, 972, 706 + i * 92, 470, 84, () => this.choose(i), { sel: i === this.sel, group: 'm', onFocus: () => this.pick(i) }));
    if (this.setOn && this.setT > .3) { OPTS.forEach((o, i) => { const y = 372 + i * 122; o.v.forEach((v, j) => a.zone('o' + i + j, 1010 + j * 178, y - 30, 168, 66, () => { this.row = i; this.app.settings[o.k] = j; if (o.k === 'shake') a.shake(14, .4); }, { sel: a.settings[o.k] === j, group: 'o' })); }); a.zone('oback', 830, 868, 260, 72, () => this.closeSet(), { group: 'ob' }); }
    this.fs.update(dt, 968, 748 + this.sel * 92, this.st === 'menu' && this.mt > .25 && !this.setOn);
  }
  post(p) {
    const T0 = this.T; const w = 1 - E.outCubic(seg(this.lead ? 9 : T0, 0, 1.1)); if (w > 0 && p.uFlash[3] < w) p.uFlash = [1, .97, .93, w];
    const r = E.outCubic(seg(T0, .2, 1.6)); p.uF1 = [lerp(-.05, -.60, r) + .006 * Math.sin(this.app.t * .5), .86, .2 + this.app.t * .006, 1]; p.uF2 = [lerp(-.2, -.80, r), 1.05, .7 + this.app.t * .011, 1]; p.uMisc[0] = .1;
  }

  draw(g, L) {
    const t = this.app.t, tt = this.T, a = this.app, px = a.par.x, py = a.par.y; const m = this.a;
    windLines(g, t, 6, seg(tt, 1.2, 1) * .8, .8, { y0: 60, y1: 700 });
    // 升起的晨星
    const s0 = E.inOutCubic(seg(tt, .35, .85)); const sx = 960, sy = lerp(700, 78, s0) - m * 6;
    if (tt < 1.4) { for (let i = 0; i < 16; i++) { const q = clamp(s0 - i * .018); glow(L, sx, lerp(700, 78, q), 60 - i * 3, '#ffe2a0', .26 * (1 - i / 16) * (tt > .35 ? 1 : 0) * (1 - seg(tt, 1.15, .25))); } }
    g.save(); g.translate(960, 420); g.scale(1 - m * .045, 1 - m * .045); g.translate(-960, -420 - m * 26);
    this.drawRig(g, L, t, tt, px, py);
    this.drawLogo(g, L, t, tt, px, py);
    g.restore();
    const b = E.outBack(seg(tt, 1.12, .5)); if (b > 0) { const r = 58 * b * (1 + .05 * Math.sin(t * 2.6)); const y = 78 - m * 14; glow(L, sx, y, 230 * b, '#ffcf7a', .20 + .03 * Math.sin(t * 2.6)); morningStar(g, sx, y, r * 1.18, C.ink); morningStar(g, sx, y, r, C.gold); star(g, sx, y, r * .56, '#ffffff', { rot: t * .25 }); }
    const fl = pulse(tt, 1.15, .05, .02, .5); if (fl > 0) glow(L, sx, 78, 900, '#fff1c8', fl * .55);
    this.drawPrompt(g, L, t, tt); this.drawMenu(g, L, t);
    if (this.setT >= 0) this.drawSettings(g, L, t);
    g.save(); g.globalAlpha *= seg(tt, 3, .8); T(g, 'Ver. 1.00', 36, 1052, 'nu', 20, C.ink, { tr: 1, sc: 'rgba(255,255,255,.75)', sw: 5 }); T(g, '© MORNINGSTAR WORKS', 1884, 1052, 'nu', 18, C.ink, { a: 'r', tr: 1.5, sc: 'rgba(255,255,255,.75)', sw: 5 }); g.restore();
  }

  drawRig(g, L, t, tt, px, py) {
    const u = E.outBackS(seg(tt, .95, .8)), y1 = E.outQuint(seg(tt, .8, .7)), br = Math.sin(t * .9), sw = E.outBackS(seg(tt, 1.15, .85)); if (y1 <= 0) return;
    // 侧帆：左右各两面，像展开的翼
    [[-1, 0], [1, 1]].forEach(([d, i]) => { if (sw <= 0) return; const X = v => 960 + d * v * lerp(.30, 1, sw), ox = px * -10; const f = 10 * Math.sin(t * 1.1 + i * 2);
      const s2 = this.side[i]; const P = (a, b) => [X(a) + ox * .6, b]; const tl = P(600, 196), tr = P(880 + f * .3, 330), brr = P(760, 742 + f), bl = P(520, 640);
      if (d > 0) s2.set(tl, tr, brr, bl, [10, 54 + f, -34, -18]); else s2.set(tr, tl, bl, brr, [10, -18, -34, 54 + f]);
      const cols = ['#0d3fc0', '#1f78ff', '#ffffff', '#7fbcff', '#ffffff', '#ffc53a', '#ffffff', '#1f78ff', '#0d3fc0'];
      drawSail(g, s2, { al: clamp(sw * 2), paint: gore(cols, d), seams: 0, dark: '#0b2a8a', patch: 0, shadow: .3 });
      g.save(); g.globalAlpha *= clamp(sw * 2 - .4); rope(g, X(600), 190, X(430), 60, { w: 4 }); rope(g, X(880) + ox * .6, 330, X(1010), 250, { w: 4 }); rope(g, X(760) + ox * .6, 742 + f, X(900), 1000, { w: 4, sag: -20 }); g.restore(); });
    // 顶帆
    const tp = this.top; tp.set([742, 140], [1178, 140], [1238, lerp(150, 238, u)], [682, lerp(150, 238, u)], [-3, 7 + br * 2, -16 * u, 7 + br * 2]); drawSail(g, tp, { seams: 6, patch: 40, shadow: .22, al: clamp(u * 3), paint: (gg, s) => { gg.fillStyle = C.coral; const q = (v0, v1) => { gg.beginPath(); for (let i = 0; i <= 12; i++) { const p = s.pt(i / 12, v0); i ? gg.lineTo(...p) : gg.moveTo(...p); } for (let i = 12; i >= 0; i--) gg.lineTo(...s.pt(i / 12, v1)); gg.closePath(); gg.fill(); }; q(.62, .80); gg.fillStyle = C.gold; q(.84, .90); } });
    // 主帆
    const s = this.main, bot = lerp(270, 724, u); s.set([384 + px * -3, 258], [1536 + px * -3, 258], [1600 + px * -6, bot + 6], [320 + px * -6, bot + 6], [-5, 24 + br * 6, (-52 + br * 5) * u, 24 + br * 6]);
    drawSail(g, s, { seams: 9, reef: u > .9 ? [.115] : [], patch: 118, shadow: .4, shb: 70, al: clamp(u * 3) });
    mast(g, 960, 96, 960, lerp(120, 262, y1), 20);
    const yw = 600 * y1; mast(g, 960 - yw, 250, 960 + yw, 250, 24); mast(g, 960 - 236 * y1, 134, 960 + 236 * y1, 134, 16);
    for (let i = 0; i <= 12; i++) { const p = s.pt(i / 12, 0); if (Math.abs(p[0] - 960) < yw) rope(g, p[0], p[1] + 8, p[0], p[1] - 20, { w: 5 }); }
    rope(g, 960 - yw, 246, 960, 100, { w: 4 }); rope(g, 960 + yw, 246, 960, 100, { w: 4 });
  }

  // 标志：字身是岛，云海的水位线从笔画间漫过
  drawLogo(g, L, t, tt, px, py) {
    const k = g._k0, ow = 1240, oh = 470, ox = 384, oy = 236; const cw = Math.round(ow * k), ch = Math.round(oh * k); if (this.o.width !== cw || this.o.height !== ch) { this.o.width = cw; this.o.height = ch; } const o = this.og; o.setTransform(1, 0, 0, 1, 0, 0); o.globalCompositeOperation = 'source-over'; o.clearRect(0, 0, cw, ch);
    const pose = LOGO.map((q, i) => { const p = seg(tt, 1.45 + i * .11, .62); const e = E.outBack(p); return { p, x: q[1] + px * -14, y: q[2] + (1 - e) * 330 + Math.sin(t * 1.15 + i * 1.3) * 3.2 * seg(tt, 2.4, .8) + py * -8, r: (1 - E.outCubic(p)) * (i % 2 ? .16 : -.16), a: clamp(p * 4), s: q[3] }; });
    const ps = pose.map(p => p); const each = (gg, fn) => LOGO.forEach((q, i) => { const p = ps[i]; if (p.a <= 0) return; gg.save(); gg.translate(p.x, p.y); gg.rotate(p.r); gg.globalAlpha *= p.a; gg.font = fontStr('ti', p.s); gg.textAlign = 'center'; gg.textBaseline = 'middle'; fn(gg, q[0], p); gg.restore(); });
    g.save(); g.lineJoin = 'round';
    each(g, (gg, c) => { gg.save(); gg.translate(8, 18); gg.lineWidth = 30; gg.strokeStyle = 'rgba(14,34,130,.22)'; gg.strokeText(c, 0, 0); gg.restore(); });
    each(g, (gg, c) => { gg.lineWidth = 40; gg.strokeStyle = '#ffffff'; gg.strokeText(c, 0, 0); });
    each(g, (gg, c) => { gg.lineWidth = 17; gg.strokeStyle = '#0f1c66'; gg.strokeText(c, 0, 0); }); g.restore();
    // 字面
    o.setTransform(k, 0, 0, k, -ox * k, -oy * k); each(o, (gg, c, p) => { gg.fillStyle = lin(gg, 0, -p.s * .5, 0, p.s * .5, [[0, '#ffffff'], [.30, '#e2f0ff'], [.62, '#a9d2ff'], [1, '#7ab8ff']]); gg.fillText(c, 0, 0); });
    o.globalCompositeOperation = 'source-atop'; const lv = 548;
    const wave = (dy, col, am, ph) => { o.beginPath(); o.moveTo(ox, 760); for (let x = ox; x <= ox + ow; x += 16) o.lineTo(x, lv + dy + Math.sin(x * .011 + t * .9 + ph) * am + Math.sin(x * .027 - t * .7 + ph) * am * .4); o.lineTo(ox + ow, 760); o.closePath(); o.fillStyle = col; o.fill(); };
    wave(-16, '#5fb2ff', 9, 0); wave(4, '#1f78ff', 9, 1.4); wave(34, '#1240b8', 8, 2.7);
    // 掠过的天光
    const sp = seg(tt, 2.35, .75), sl = ((t * .11) % 1); const shine = (q, al) => { if (q <= 0 || q >= 1) return; const x = lerp(ox - 200, ox + ow + 200, q); o.save(); o.globalAlpha = al; o.fillStyle = '#ffffff'; o.beginPath(); o.moveTo(x, oy); o.lineTo(x + 110, oy); o.lineTo(x - 90, oy + oh); o.lineTo(x - 200, oy + oh); o.fill(); o.restore(); }; shine(sp, .95); if (tt > 5) shine(sl * 2, .55);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.restore(); g.drawImage(this.o, ox, oy, ow, oh);
    if (sp > 0 && sp < 1) glow(L, lerp(ox, ox + ow, sp), 500, 300, '#ffffff', .35 * Math.sin(sp * Math.PI));
    // 副标题长旗 + 传说
    const r = E.outQuint(seg(tt, 2.15, .7)); if (r > 0) { const x = 420, y = 656, w = 812 * r, h = 62, f = { t, amp: 4.5 + (1 - r) * 18, k: .9, taper: .06, tail: 'swallow', depth: 26, n: 20 }; drawFlag(g, x, y, w, h, { ...f, fill: C.ink, dark: '#050a2a', shadow: .24, shade: .26, grad: lin(g, x, 0, x + 812, 0, [[0, '#101b5c'], [1, '#2450d8']]) }); const wv = { x, w: 812, amp: f.amp, k: f.k, t }; g.save(); g.globalAlpha *= seg(tt, 2.45, .4); flagText(g, 'Legend of the Floating Isles', x + 40, y + 41, 'la', 32, '#ffffff', { tr: lerp(9, 2.6, E.outCubic(seg(tt, 2.4, .8))) }, wv); g.restore(); }
    [['传', 1330], ['说', 1476]].forEach(([c, x], i) => { const p = seg(tt, 2.32 + i * .10, .42); if (p <= 0) return; const e = E.outBack(p), y = 680 + py * -8 + Math.sin(t * 1.15 + 5 + i) * 2.4; g.save(); g.translate(x + px * -14, y); g.scale(lerp(2.1, 1, e), lerp(2.1, 1, e)); g.globalAlpha *= clamp(p * 3); g.font = fontStr('ti', 158); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#ffffff'; g.strokeText(c, 0, 0); g.lineWidth = 15; g.strokeStyle = '#a3131f'; g.strokeText(c, 0, 0); g.fillStyle = lin(g, 0, -80, 0, 80, [[0, '#ffe7a6'], [.5, '#ffab3d'], [1, '#ff5a3c']]); g.fillText(c, 0, 0); g.restore(); });
  }

  drawPrompt(g, L, t, tt) {
    const on = this.st === 'wait' ? seg(tt, 3.0, .5) : 0; const go = this.st === 'menu' ? seg(this.mt, 0, .4) : 0; if (this.lead && this.st === 'menu') return; if (on <= 0 && (go <= 0 || go >= 1)) return;
    const al = this.st === 'wait' ? on * (.62 + .38 * Math.sin((tt - 3) * 3.4)) : 1 - go; const y = 872, k = 1 + go * .35; g.save(); g.translate(960, y); g.scale(k, 1 - go * .5); g.globalAlpha *= al; const w = 330 + go * 200;
    g.fillStyle = lin(g, -w - 60, 0, w + 60, 0, [[0, 'rgba(16,27,92,0)'], [.25, 'rgba(16,27,92,.82)'], [.75, 'rgba(16,27,92,.82)'], [1, 'rgba(16,27,92,0)']]); g.fillRect(-w - 60, -40, (w + 60) * 2, 80); g.fillStyle = lin(g, -w, 0, w, 0, [[0, 'rgba(255,220,140,0)'], [.5, '#ffd873'], [1, 'rgba(255,220,140,0)']]); g.fillRect(-w, -41, w * 2, 2); g.fillRect(-w, 39, w * 2, 2);
    T(g, '按任意键开始', 0, 6, 'ti', 44, '#ffffff', { a: 'c', tr: 10 }); T(g, 'PRESS ANY KEY', 0, 30, 'la', 14, '#ffe08a', { a: 'c', tr: 6 }); morningStar(g, -w * .62, -4, 15, C.gold); morningStar(g, w * .62, -4, 15, C.gold); g.restore();
  }

  drawMenu(g, L, t) {
    if (this.st !== 'menu' && this.mt > .4) return; const inn = this.st === 'menu', p0 = inn ? E.outCubic(seg(this.mt, .1, .4)) : 1 - seg(this.mt, 0, .3); if (p0 <= 0) return;
    g.save(); if (this.setOn || (this.setT >= 0 && this.setT < .3)) g.globalAlpha *= this.setOn ? 1 - .55 * seg(this.setT, 0, .3) : .45 + .55 * seg(this.setT, 0, .3); mast(g, 960, 690, 960, lerp(690, 1100, p0), 24);
    ITEMS.forEach((m, i) => { const p = inn ? E.outBackS(seg(this.mt, .2 + i * .075, .5)) : p0; if (p <= 0) return; const z = this.app.st('m' + i), s = z.s, y = 706 + i * 92, h = 80, w = (404 + s * 62) * p - z.p * 12; const c = this.confirm >= 0 && i === this.sel ? .5 + .5 * Math.sin(this.confirm * 46) : 0;
      const f = { t, ph: i * 1.1, amp: 4 + s * 3.4, k: .78, sp: 3 + s, taper: .14, tail: 'swallow', depth: 28 }; const fill = mix('#ffffff', C.azure, s); drawFlag(g, 966, y, w, h, { ...f, fill: mix(fill, '#fff3c0', c), dark: s > .5 ? '#0a2a90' : '#2450c4', shadow: .26, shx: 5, shy: 9, shade: .2, paint: gg => { if (s > .02) { gg.fillStyle = lin(gg, 966, 0, 966 + w, 0, [[0, rgba('#0d3fc0', s * (1 - c))], [1, rgba('#3a95ff', s * (1 - c))]]); gg.fillRect(960, y - 30, w + 30, h + 60); gg.fillStyle = `rgba(255,255,255,${.9 * s})`; gg.fillRect(960, y + 7, w, 3); gg.fillRect(960, y + h - 10, w, 3); } } });
      const wv = { x: 966, w, amp: f.amp, k: f.k, ph: f.ph, sp: f.sp, t }; g.save(); g.globalAlpha *= clamp(p * 3 - 1.6); flagText(g, m.n, 1016, y + 55, 'ti', 43, mix(C.ink, '#ffffff', s * (1 - c)), { tr: 3 }, wv); flagText(g, m.en, 1034 + textW(m.n, 'ti', 43, 3), y + 51, 'la', 15, mix(C.ink3, '#d5e6ff', s * (1 - c)), { tr: 2 }, wv); g.restore(); cringle(g, 968, y + 9, 7); cringle(g, 968, y + h - 9, 7); });
    // 桅杆左侧：当前选项的航海日志
    const q = ITEMS[this.sel], dp = inn ? seg(this.app.t - (this.selT || 0), 0, .3, E.outCubic) * seg(this.mt, .4, .4) : p0; if (dp > 0) { g.save(); g.globalAlpha *= dp; g.translate((1 - dp) * 22, 0); const y = 748 + this.sel * 92; g.fillStyle = lin(g, 470, 0, 940, 0, [[0, 'rgba(255,255,255,0)'], [.6, 'rgba(255,255,255,.72)'], [1, 'rgba(255,255,255,.86)']]); g.fillRect(470, y - 38, 474, 78); T(g, q.d[0], 920, y - 4, 'ti', 30, C.ink, { a: 'r' }); T(g, q.d[1], 920, y + 26, 'tx', 19, C.ink2, { a: 'r' }); g.restore(); }
    this.fs.draw(g, L, 27, C.gold); g.restore();
    if (inn && !this.setOn) { g.save(); g.globalAlpha *= seg(this.mt, .7, .4); let x = 1520; const y = 1006; x += keycap(g, x, y, '↑↓', { h: 28 }) + 10; T(g, '选择', x, y + 7, 'tx', 19, C.ink); x += 62; x += keycap(g, x, y, 'Enter', { h: 28 }) + 10; T(g, '确认', x, y + 7, 'tx', 19, C.ink); g.restore(); }
  }

  drawSettings(g, L, t) {
    const p = this.setOn ? E.outBackS(seg(this.setT, .05, .55)) : 1 - E.inCubic(seg(this.setT, 0, .24)); if (p <= 0) return; g.save(); g.fillStyle = rgba('#0a1650', .52 * clamp(p)); g.fillRect(0, 0, W, H);
    const s = this.sheet, br = Math.sin(t * 1.1); s.set([430, 190], [1490, 190], [1526, lerp(210, 846, p)], [394, lerp(210, 846, p)], [-5, 14 + br * 4, -30 * p, 14 + br * 4]); drawSail(g, s, { seams: 8, patch: 86, shadow: .4, reef: [] }); mast(g, 380, 180, 1540, 180, 24); for (let i = 0; i < 10; i++) { const q = s.pt(i / 9, 0); rope(g, q[0], q[1] + 8, q[0], q[1] - 24, { w: 5 }); }
    const c = this.setOn ? seg(this.setT, .28, .3) : p; g.globalAlpha *= clamp(c); morningStar(g, 508, 266, 24, C.gold); T(g, '设置', 548, 286, 'ti', 54, C.ink, { tr: 6 }); T(g, 'SETTINGS', 690, 282, 'la', 18, C.ink3, { tr: 4 });
    OPTS.forEach((o, i) => { const y = 372 + i * 122, on = this.row === i; if (on) { g.fillStyle = lin(g, 470, 0, 1000, 0, [[0, rgba(C.azure, .16)], [1, rgba(C.azure, 0)]]); g.fillRect(470, y - 40, 960, 84); star(g, 492, y, 13, C.coral); } T(g, o.n, 520, y + 4, 'ti', 36, C.ink); T(g, o.d, 522, y + 34, 'tx', 18, C.ink3);
      o.v.forEach((v, j) => { const z = this.app.st('o' + i + j), s2 = this.app.settings[o.k] === j ? 1 : 0, x = 1014 + j * 178, w = 158; drawFlag(g, x, y - 26 + z.p * 3, w + z.h * 8 - z.p * 12, 54, { t, ph: j + i, amp: 1.6 + z.s * 2, tail: 'swallow', depth: 16, taper: .08, n: 8, fill: mix(mix('#eaf1fd', '#cfe2ff', z.h), C.azure, z.s), dark: z.s > .5 ? '#0a2a90' : '#2450c4', shadow: .16, shx: 3, shy: 5 }); T(g, v, x + 72 - z.p * 4, y + 9 + z.p * 3, 'ti', 27, mix(C.ink, '#ffffff', z.s), { a: 'c' }); }); });
    const z = this.app.st('oback'); drawFlag(g, 830, 872 + z.p * 4, 250 + z.h * 14 - z.p * 16, 66, { t, amp: 3 + z.h * 2, fill: mix(C.ink, C.azure, z.h), dark: '#050a2a', shadow: .24, depth: 22 }); T(g, '返回', 884, 916, 'ti', 34, '#ffffff', { tr: 4 }); keycap(g, 1032, 905, 'Esc', { a: 'r', bg: '#ffffff', c: C.ink, h: 28 }); g.restore();
  }
}
