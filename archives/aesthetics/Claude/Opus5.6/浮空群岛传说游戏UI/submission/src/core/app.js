// 应用框架：作品时钟、场景、热区与焦点、转场、后期、光标、界面目录、逐帧导出
import { TAU, clamp, lerp, E, seg, approach, hash, noise1, rng, rgba, mix, vec, smooth } from './util.js';
import { C, T, star, morningStar, glow, line, circ, ringS, drawFlag, flagText, lin, rad, starPath, textW } from './gfx.js';
import { Renderer } from './gl.js';
import { SKIES, mixSky } from '../art/skies.js';

export const W = 1920, H = 1080;
const STEP = 1 / 60;

export class App {
  constructor(stage, canvas) {
    this.stage = stage; this.canvas = canvas; this.r = new Renderer(canvas);
    this.uiC = document.createElement('canvas'); this.g = this.uiC.getContext('2d');
    this.liC = document.createElement('canvas'); this.L = this.liC.getContext('2d', { alpha: false });
    this.scenes = {}; this.settings = { text: 1, shake: 1, dmg: 0, auto: 0 };
    this.mode = 'live'; this.hardReset();
  }
  // 回到作品起点（实时与导出共用；同一串输入必得同一串画面）
  hardReset() {
    this.t = 0; this.rand = rng(20250118); this.scene = null; this.trans = null; this.fx = []; this.sparks = [];
    this.states = new Map(); this.active = []; this.hover = null; this.focus = null; this.press = null; this.kbd = false; this.pressKbd = 0;
    this.ptr = { x: 1500, y: 860, tx: 0, ty: 0, down: false, seen: false, a: 0, d: 0 }; this.par = { x: 0, y: 0 }; this.dir = { open: 0, hot: -1 };
    this.save = {};
  }
  reg(name, s) { s.app = this; s.name = name; this.scenes[name] = s; }

  // ---------- 场景切换 ----------
  show(name, data) { const from = this.scene; if (from && from.leave) from.leave(); this.scene = this.scenes[name]; this.scene.t = 0; this.hover = this.focus = this.press = null; this.active = []; this.scene.enter(data || {}, from && from.name); }
  go(name, o = {}) { if (this.trans) return; this.trans = { t: 0, name, data: o.data, cols: o.cols || ['#9fd0ff', '#1f78ff', '#ffffff'], dur: o.dur || .56, hold: o.hold || .06, dir: o.dir || 1, swapped: false, kind: o.kind || 'sails', title: o.title }; this.kick({ k: 'shake', a: 2, d: .3 }); }
  get busy() { return !!this.trans && this.trans.t < this.trans.dur + this.trans.hold; }

  // ---------- 后期效果：以作品时间记起点，画时按年龄求值 ----------
  kick(o) { this.fx.push({ ...o, t0: this.t + (o.delay || 0) }); }
  shake(a, d = .4) { this.kick({ k: 'shake', a, d }); }
  flash(c, a = 1, d = .4, delay = 0) { this.kick({ k: 'flash', c, a, d, delay }); }
  punch(z, d = .35) { this.kick({ k: 'punch', a: z, d }); }
  radial(a, d = .5, x = .5, y = .5, ch = 0) { this.kick({ k: 'radial', a, d, x, y, ch }); }
  impact(d, A, B, thr = .5, inv = 0, delay = 0) { this.kick({ k: 'imp', d, A, B, thr, inv, delay }); }
  shock(x, y, a = .04, d = .7) { this.kick({ k: 'shock', x: x / W, y: 1 - y / H, a, d }); }
  postState() {
    const p = { uShake: [0, 0, 0, 0], uRad: [.5, .5, 0, 0], uFlash: [1, 1, 1, 0], uDim: [0, 0, 0, 0], uImp: [0, .5, 0, 0], uImpA: [0, 0, 0], uImpB: [1, 1, 1], uShock: [.5, .5, 0, 0], uMisc: [.12, 1, 0, 1], uF1: [-2, 1, 0, 0], uF2: [-2, 1, 0, 0] };
    const k = [0, .55, 1][this.settings.shake];
    for (const f of this.fx) {
      const a = this.t - f.t0; if (a < 0 || a > f.d) continue; const q = 1 - a / f.d;
      if (f.k === 'shake') { const m = f.a * q * q * k, n = this.t * 34; p.uShake[0] += noise1(n + f.t0 * 9) * m / W; p.uShake[1] += noise1(n + 57 + f.t0 * 9) * m / H; p.uShake[2] += noise1(n * .7 + 91) * m * .00022; }
      if (f.k === 'punch') p.uShake[3] += f.a * q * q * q * k;
      if (f.k === 'radial') { p.uRad = [f.x, f.y, Math.max(p.uRad[2], f.a * q * q), Math.max(p.uRad[3], f.ch * q * q)]; }
      if (f.k === 'flash') { const al = f.a * q * q; if (al > p.uFlash[3]) p.uFlash = [...vec(f.c), al]; }
      if (f.k === 'imp') { p.uImp = [1, f.thr, f.inv, 0]; p.uImpA = vec(f.A); p.uImpB = vec(f.B); }
      if (f.k === 'shock') { const u = a / f.d; p.uShock = [f.x, f.y, E.outCubic(u) * 1.25, f.a * (1 - u)]; }
    }
    if (this.scene && this.scene.post) this.scene.post(p);
    if (this.trans && this.trans.kind === 'clouds') { const q = this.trans, u = clamp(q.t / q.dur), d = clamp((q.t - q.dur - q.hold) / q.dur); const a = E.inOutCubic(u) - E.inOutCubic(d); p.uF1 = [lerp(-1.25, 1.06, a), 1.15, .1 + q.t * .05, 1]; p.uF2 = [lerp(-1.6, .86, a), 1.5, .5 + q.t * .09, 1]; }
    return p;
  }

  // ---------- 热区：每次 update 重新登记，状态按 id 保留 ----------
  zone(id, x, y, w, h, on, o) {
    let s = this.states.get(id); if (!s) { s = { h: 0, p: 0, s: 0 }; this.states.set(id, s); }
    const z = { id, x, y, w, h, on, st: s, ...(o || {}) }; this.active.push(z); return s;
  }
  st(id) { return this.states.get(id) || { h: 0, p: 0, s: 0 }; }
  hit(px, py) { for (let i = this.active.length - 1; i >= 0; i--) { const z = this.active[i]; if (z.off) continue; if (z.poly ? inPoly(z.poly, px, py) : px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h) return z; } return null; }
  find(id) { return this.active.find(z => z.id === id); }
  setFocus(z, viaKey) { if (!z) return; const ch = this.focus !== z.id; this.focus = z.id; if (ch && z.onFocus) z.onFocus(); if (viaKey) { this.kbd = true; } }
  hot(id) { return this.kbd ? this.focus === id : this.hover === id; }

  pointer(x, y) { const p = this.ptr; p.x = x; p.y = y; p.seen = true; this.kbd = false; }
  down() { this.ptr.down = true; this.kbd = false; const z = this.hit(this.ptr.x, this.ptr.y); this.press = z ? z.id : null; this.sparks.push({ x: this.ptr.x, y: this.ptr.y, t0: this.t }); if (this.sparks.length > 12) this.sparks.shift(); if (!z && this.scene && this.scene.tap && !this.trans) this.scene.tap(this.ptr.x, this.ptr.y); }
  up() { this.ptr.down = false; const z = this.hit(this.ptr.x, this.ptr.y); if (z && z.id === this.press && !this.trans) { this.setFocus(z); if (z.on) z.on(z); } this.press = null; }
  key(k) {
    const s = this.scene; if (!s || (this.trans && !this.trans.swapped && k !== 'Tab')) return;
    const I = this.dirItems || []; if (k === 'Tab' && I.length) { this.dir.pin = !this.dir.pin; this.dir.hot = Math.max(0, I.findIndex(q => q.on && q.on())); return; }
    if (this.dir.pin) { const d = this.dir, n = I.length; if (k === 'ArrowDown' || k === 's') d.hot = (d.hot + 1) % n; else if (k === 'ArrowUp' || k === 'w') d.hot = (d.hot + n - 1) % n; else if (k === 'Enter' || k === ' ') { d.pin = false; I[d.hot].run(); } else if (k === 'Escape' || k === 'Backspace') d.pin = false; return; }
    if (s.key && s.key(k) === true) return;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
    if (dirs[k]) { this.moveFocus(...dirs[k]); return; }
    if (k === 'Enter' || k === ' ') { const z = this.active.find(q => q.id === this.focus && !q.off); if (z && z.on) { this.kbd = true; z.st.p = 1; z.on(z); } else if (s.enterKey) s.enterKey(); return; }
    if (k === 'Escape' || k === 'Backspace') { if (s.back) s.back(); }
  }
  moveFocus(dx, dy) {
    const L = this.active.filter(z => !z.off && !z.nofocus); if (!L.length) return; const cur = L.find(z => z.id === this.focus); this.kbd = true;
    if (!cur) { const d = L.find(z => z.first) || L[0]; this.setFocus(d, true); return; }
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2; let best = null, bs = 1e9;
    for (const z of L) { if (z === cur) continue; const vx = z.x + z.w / 2 - cx, vy = z.y + z.h / 2 - cy; const al = vx * dx + vy * dy, of = Math.abs(vx * dy) + Math.abs(vy * dx); if (al < 8) continue; const sc = al + of * 2.4 + (z.group === cur.group ? 0 : 260); if (sc < bs) { bs = sc; best = z; } }
    if (best) this.setFocus(best, true);
  }

  // ---------- 推进 ----------
  update(dt) {
    this.t += dt; const s = this.scene;
    if (this.trans) { const q = this.trans; q.t += dt; if (!q.swapped && q.t >= q.dur) { q.swapped = true; this.show(q.name, q.data); } if (q.t >= q.dur * 2 + q.hold) this.trans = null; }
    if (this.tour) this.tour.update(dt);
    this.active = [];
    if (this.scene) { this.scene.t += dt; this.scene.update(dt); }
    if (this.mode === 'live') this.dirUpdate(dt);
    const z = this.trans && !this.trans.swapped ? null : this.hit(this.ptr.x, this.ptr.y); const id = z && this.ptr.seen ? z.id : null;
    if (id !== this.hover) { this.hover = id; if (z && !this.kbd) this.setFocus(z); }
    for (const q of this.active) { const hot = !q.off && this.hot(q.id); q.st.h = approach(q.st.h, hot ? 1 : 0, 16, dt); q.st.p = approach(q.st.p, this.press === q.id ? 1 : 0, this.press === q.id ? 34 : 13, dt); q.st.s = approach(q.st.s, q.sel ? 1 : 0, 12, dt); }
    this.fx = this.fx.filter(f => this.t - f.t0 < f.d + .02); this.sparks = this.sparks.filter(k => this.t - k.t0 < .7);
    const p = this.ptr; p.a = approach(p.a, p.seen ? 1 : 0, 10, dt); p.d = approach(p.d, p.down ? 1 : 0, 26, dt);
    const tx = p.seen ? (p.x / W - .5) * 2 : 0, ty = p.seen ? (p.y / H - .5) * 2 : 0; this.par.x = approach(this.par.x, tx, 3.2, dt); this.par.y = approach(this.par.y, ty, 3.2, dt);
  }

  // ---------- 绘制 ----------
  size(cssW, cssH, dpr) {
    const k = Math.min(cssW / 16, cssH / 9); const w = Math.max(16, Math.round(k * 16)), h = Math.max(9, Math.round(k * 9));
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px'; this.css = { w, h };
    let pw = Math.round(w * dpr), ph = Math.round(h * dpr); if (pw > 3840) { ph = Math.round(ph * 3840 / pw); pw = 3840; } if (ph > 2160) { pw = Math.round(pw * 2160 / ph); ph = 2160; }
    if (pw !== this.pw || ph !== this.ph) { this.pw = pw; this.ph = ph; this.r.resize(pw, ph); this.uiC.width = pw; this.uiC.height = ph; this.liC.width = Math.max(2, pw >> 1); this.liC.height = Math.max(2, ph >> 1); }
  }
  draw() {
    const g = this.g, L = this.L, s = this.pw / W; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, this.pw, this.ph); g.setTransform(s, 0, 0, this.ph / H, 0, 0); g._k = s; g._k0 = s;
    const ls = this.liC.width / W; L.setTransform(1, 0, 0, 1, 0, 0); L.globalAlpha = 1; L.globalCompositeOperation = 'source-over'; L.fillStyle = '#000'; L.fillRect(0, 0, this.liC.width, this.liC.height); L.setTransform(ls, 0, 0, this.liC.height / H, 0, 0); L._k = ls; L.globalCompositeOperation = 'lighter';
    const sc = this.scene; let sky = SKIES.dawn, fx = [];
    if (sc) { g.save(); L.save(); sc.draw(g, L); L.restore(); g.restore(); sky = sc.skyNow ? sc.skyNow() : SKIES[sc.sky || 'dawn']; fx = sc.fxNow ? sc.fxNow() : []; }
    if (this.trans) this.drawTrans(g, L);
    if (this.mode === 'live') this.dirDraw(g, L);
    this.drawPtr(g, L);
    this.r.render({ t: sc && sc.skyT != null ? sc.skyT : this.t, sky, fx, ui: this.uiC, light: this.liC, post: this.postState() });
  }

  // 帆幕转场：几面大帆顺风扫过，盖满时换景，再依次离场
  drawTrans(g, L) {
    if (this.trans.kind === 'clouds') { const q = this.trans, u = clamp(q.t / q.dur); if (u < 1) windLines(g, this.t, 9, .9 * u, 3.2); return; }
    const q = this.trans, n = q.cols.length, back = q.dir < 0; g.save(); if (back) { g.translate(W, 0); g.scale(-1, 1); }
    const span = q.dur * .62, gap = (q.dur - span) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const a = E.inOutCubic(clamp((q.t - i * gap) / span)), b = E.inOutCubic(clamp((q.t - q.dur - q.hold - (n - 1 - i) * gap) / span)); if (a <= 0 || b >= 1) continue;
      const f = lerp(-560, W + 330, a), k = lerp(-760, W + 420, b); const bw = 170;
      g.beginPath(); g.moveTo(k + 250, -40); g.lineTo(f + 250, -40); g.quadraticCurveTo(f + 250 + bw, H * .42, f - 170, H + 40); g.lineTo(k - 170, H + 40); g.quadraticCurveTo(k + 250 + bw, H * .42, k + 250, -40); g.closePath();
      const c = q.cols[i]; g.fillStyle = lin(g, k, 0, f, H, [[0, mix(c, '#0a1a6a', .16)], [.5, c], [.86, mix(c, '#ffffff', .3)], [1, mix(c, '#0a1a6a', .10)]]); g.fill();
      g.save(); g.clip(); for (let j = 1; j < 7; j++) { const x = f - j * 190; g.beginPath(); g.moveTo(x + 250, -40); g.quadraticCurveTo(x + 250 + bw, H * .42, x - 170, H + 40); g.lineWidth = 1.6; g.strokeStyle = rgba('#12308a', .16); g.stroke(); } g.restore();
    }
    g.restore();
    if (q.title) { const p = clamp((q.t - q.dur * .55) / (q.dur * 1.0)); if (p > 0 && p < 1) q.title(g, L, p, q); }
  }

  // 光标：一片小帆形的指针
  drawPtr(g, L) {
    const p = this.ptr; for (const k of this.sparks) { const a = (this.t - k.t0) / .6; if (a > 1) continue; const e = E.outQuint(a); g.save(); g.globalAlpha = 1 - a; ringS(g, k.x, k.y, 8 + e * 38, '#ffffff', 5 * (1 - a)); ringS(g, k.x, k.y, 6 + e * 30, C.gold, 3 * (1 - a)); for (let i = 0; i < 8; i++) { const b = i / 8 * TAU + .2, r0 = 12 + e * 34, r1 = r0 + 14 * (1 - a); line(g, k.x + Math.cos(b) * r0, k.y + Math.sin(b) * r0, k.x + Math.cos(b) * r1, k.y + Math.sin(b) * r1, '#ffffff', 3 * (1 - a)); } g.restore(); }
    if (p.a < .02 || (this.mode === 'live' && this.kbd)) return; const s = (1 - p.d * .16) * 1.12; g.save(); g.globalAlpha = p.a; g.translate(p.x, p.y); g.rotate(-.10 * p.d); g.scale(s, s);
    const path = () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(20, 6, 35, 17); g.quadraticCurveTo(24, 17, 18, 20); g.quadraticCurveTo(16, 26, 15, 36); g.quadraticCurveTo(5, 20, 0, 0); g.closePath(); };
    g.save(); g.translate(3, 5); path(); g.fillStyle = 'rgba(8,16,60,.35)'; g.fill(); g.restore();
    path(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = C.ink; g.stroke(); g.fillStyle = '#ffffff'; g.fill();
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(5, 20, 15, 36); g.quadraticCurveTo(16, 26, 18, 20); g.closePath(); g.fillStyle = C.gold; g.fill(); g.restore();
  }

  // ---------- 界面目录（右缘的一根细索，悬停展开） ----------
  dirUpdate(dt) {
    const d = this.dir, L = this.dirItems || []; if (!L.length) return; const y0 = 540 - (L.length - 1) * 27; const wide = d.open > .5 ? 210 : 26; const p = this.ptr; const inside = p.seen && !this.kbd && p.x > W - wide && p.y > y0 - 60 && p.y < y0 + L.length * 54 + 6;
    d.open = approach(d.open, inside || d.pin ? 1 : 0, 13, dt); d.y0 = y0; if (d.open < .02 && !inside && !d.pin) return;
    L.forEach((q, i) => this.zone('dir' + i, W - 196 * d.open - 14, y0 + i * 54 - 26, 220, 52, () => { d.pin = false; q.run(); }, { nofocus: true, group: 'dir' }));
  }
  dirDraw(g, L) {
    const d = this.dir, I = this.dirItems || []; if (d.y0 == null) return; const o = d.open, x = W - 15, y0 = d.y0, n = I.length; g.save(); g.globalAlpha = lerp(.62, 1, o);
    if (o > .01) { g.save(); g.globalAlpha *= o; const r = lin(g, W - 330, 0, W, 0, [[0, 'rgba(8,16,58,0)'], [1, 'rgba(8,16,58,.62)']]); g.fillStyle = r; g.fillRect(W - 330, y0 - 90, 330, n * 54 + 110); g.restore(); }
    line(g, x, y0 - 34, x, y0 + (n - 1) * 54 + 26, 'rgba(10,20,70,.45)', 5); line(g, x, y0 - 34, x, y0 + (n - 1) * 54 + 26, '#ffffff', 2);
    I.forEach((q, i) => {
      const y = y0 + i * 54, on = q.on && q.on(), z = this.st('dir' + i), h = d.pin && d.hot === i ? 1 : z.h;
      if (o > .01) { const w = 156 + h * 16, fx = x - w - 8 + (1 - o) * 190; g.save(); g.globalAlpha *= clamp(o * 1.4 - i * .05); drawFlagL(g, x - 6 + (1 - o) * 190, y - 19, w, 38, on ? C.gold : h > .02 ? mix('#ffffff', '#cfe4ff', h) : '#ffffff', this.t, i, h); T(g, q.n, fx + 34, y + 9, 'ti', 25, C.ink); T(g, q.en, fx + 38 + textW(q.n, 'ti', 25), y + 7, 'nu', 14, C.ink2, { tr: 1 }); g.restore(); }
      if (on) { morningStar(g, x, y, 17, C.ink); morningStar(g, x, y, 13, C.gold, 0); } else { circ(g, x, y, 5.6, C.ink); circ(g, x, y, 3.6, '#ffffff'); }
    });
    g.restore();
  }

  // ---------- 实时循环 ----------
  live() { let last = performance.now(); const loop = now => { this.raf = requestAnimationFrame(loop); if (this.mode !== 'live') { last = now; return; } let dt = Math.min(.1, (now - last) / 1000); last = now; while (dt > 1e-5) { const s = Math.min(dt, 1 / 40); this.update(s); dt -= s; } this.draw(); }; this.raf = requestAnimationFrame(loop); }
  tick(n) { for (let i = 0; i < n; i++) this.update(STEP); }
}

// 风线：细长的白色流线，一律从左往右吹
export function windLines(g, t, n, a = 1, sp = 1, o) {
  if (a <= 0) return; const y0 = (o && o.y0) || 60, y1 = (o && o.y1) || 1020, c = (o && o.c) || '#ffffff', th = (o && o.w) || 3; g.save(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) { const per = (3.4 + hash(i * 3 + 1) * 3.2) / sp, k = t / per + hash(i * 5 + 2), cyc = Math.floor(k), f = k - cyc, s = i * 97 + cyc * 13; const life = clamp(f / .62); if (f > .62) continue; const yb = lerp(y0, y1, hash(s + 1)), len = 420 + hash(s + 2) * 520, am = 14 + hash(s + 3) * 34, fr = .0022 + hash(s + 4) * .002, X = lerp(-len, W + len, life), curl = hash(s + 5) > .62; const N = curl ? 64 : 26; let px = null, py = null;
    for (let j = 0; j <= N; j++) { const u = j / N, x = X - len * (1 - u); let y = yb + Math.sin(x * fr + s) * am, xx = x; if (curl) { const c0 = W * (.3 + hash(s + 6) * .4), v = clamp((x - c0) / 260); if (v > 0 && v < 1) { const an = v * TAU; xx = c0 + 130 + Math.sin(an) * 62 + (v - .5) * 260 * .62 + (v - .5) * 99; y += (Math.cos(an) - 1) * 38; } } if (px != null) { const w = th * Math.sin(u * Math.PI); g.globalAlpha = a * .75 * Math.sin(u * Math.PI); line(g, px, py, xx, y, c, w); } px = xx; py = y; } }
  g.restore();
}
function drawFlagL(g, x, y, w, h, c, t, i, hv) { // 向左展开的小旗：旗杆在右
  const n = 10, top = [], bot = []; for (let k = 0; k <= n; k++) { const s = k / n, d = Math.sin(s * 5 - t * 3 + i) * 2.4 * s * (1 + hv); top.push([x - w * s, y + d + h * .08 * s]); bot.push([x - w * s, y + d + h - h * .08 * s]); }
  g.beginPath(); g.moveTo(...top[0]); top.forEach(p => g.lineTo(...p)); g.lineTo(x - w + 13, (top[n][1] + bot[n][1]) / 2); bot.reverse().forEach(p => g.lineTo(...p)); g.closePath(); g.fillStyle = 'rgba(8,16,60,.35)'; g.save(); g.translate(3, 5); g.fill(); g.restore(); g.fillStyle = c; g.fill();
}
function inPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }

// 焦点之星：在选项之间划弧飞行
export class FocusStar {
  constructor() { this.x = 0; this.y = 0; this.a = 0; this.trail = []; this.init = false; this.rot = 0; }
  update(dt, x, y, on = true) { if (!this.init) { this.x = x; this.y = y; this.init = true; } const ox = this.x, oy = this.y; this.x = approach(this.x, x, 17, dt); this.y = approach(this.y, y, 17, dt); this.a = approach(this.a, on ? 1 : 0, 12, dt); const v = Math.hypot(this.x - ox, this.y - oy); this.rot += dt * .5 + v * .012; this.trail.push([this.x, this.y]); if (this.trail.length > 14) this.trail.shift(); }
  draw(g, L, r = 22, c = C.gold) { if (this.a < .02) return; const n = this.trail.length; g.save(); g.globalAlpha *= this.a; for (let i = 1; i < n; i++) { const p = this.trail[i - 1], q = this.trail[i]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > .6) line(g, p[0], p[1], q[0], q[1], rgba('#ffffff', i / n * .9), 5 * i / n); } morningStar(g, this.x, this.y, r * 1.28, C.ink, 0); morningStar(g, this.x, this.y, r, c, 0); star(g, this.x, this.y, r * .5, '#ffffff', { rot: this.rot }); g.restore(); glow(L, this.x, this.y, r * 2.6, c, .5 * this.a); }
}
