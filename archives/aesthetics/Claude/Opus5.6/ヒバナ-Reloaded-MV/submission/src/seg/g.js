// 段 G · 英文段强攻与狙击锁定（1:24.26–1:33.86）。死水之后突然提速变硬：一组极冷极利落的战术闪切，再骤停成屏息长镜。
import { C, LB, THREE } from '../core/gfx.js';
import { tw, kf, kick, kicks, E, clamp, lerp, inv, stairs, idx, ring as wob, h1, h2, n1, TAU } from '../core/time.js';
import { lyric, mono, layout, glyph, arc, adv, font } from '../core/type.js';
import { makeCam, project } from '../core/stage3d.js';
import * as ui from '../kit/ui.js';
import { sparks } from '../kit/sparks.js';
import { getArt } from '../core/assets.js';
import { scope, sway, recoil, lockColor } from '../kit/scope.js';
import { site, vsmoke, rifle } from '../kit/site.js';
const FR = 1 / 60, V4 = (a = 0, b = 0, c = 0, d = 0) => new THREE.Vector4(a, b, c, d), out = (t, t0, d) => E.outExpo(clamp((t - t0) / d));

// ============================== 一词一撞：贴着下黑边的测绘导轨（G2–G5 共用，整条字带是 t 的纯函数） ==============================
const XR = 1812, BASE = 906, RY = 919, GAP = 96, SX = .76, TOP = 470;
/** 词表 → 逐字：同一个词的字母只差半帧，读起来是一整块砸下来 */
const spell = ws => { const c = [], T = [], W = []; ws.forEach(([w, t], i) => { if (i) { c.push(' '); T.push(t); W.push(i); } [...w].forEach((q, j) => { c.push(q); T.push(t + j * .007); W.push(i); }); }); return { c, T, W }; };
const APO = '’', KERN = new Map(); let kctx;
/** 字偶距（em），取字体自带的 kern；AW、WA、PA 这类斜边字才不会散开 */
const kern = (a, b) => { const k = a + b; let v = KERN.get(k); if (v == null) { if ((a + b).match(/[ ’]/)) v = 0; else { kctx ||= document.createElement('canvas').getContext('2d'); kctx.font = font(200, 900); const m = q => kctx.measureText(q).width / 200; v = m(k) - m(a) - m(b); } KERN.set(k, v); } return v; };
/** 排一行西文：词距 gap em；字体里的 ’ 是全角格，这里只给 .25 字身、贴住前一个字母。返回格子，.W 为总宽 */
const lay = (q, { x = 0, y = 0, size, sx = 1, track = 0, align = 'l', gap = .27 }) => {
  let p = 0; const n = q.c.length, cs = q.c.map((c, i) => { const w = c === ' ' ? gap * size : (c === APO ? .25 : adv(c)) * size * sx, r = { c, i, k: 1, x: p + w / 2, y, w, h: size }; p += w + (i < n - 1 ? track * size + kern(c, q.c[i + 1]) * size * sx : 0); return r; });
  for (let i = 0; i < n - 1; i++) { const a = cs[i], b = cs[i + 1], o = a.x + a.w / 2 - b.x + b.w / 2; if (o > 0) { a.w -= o; b.w -= o; } } for (const r of cs) r.x += x - (align === 'r' ? p : 0); cs.W = p; return cs;
};
/** 出字：交给全片统一的 lyric；撇号单独落笔，反白时与左右字母连成一整块 */
const put = (c, t, q, o) => {
  const cells = lay(q, o), F = o.flash ?? .05, S = o.size, sx = o.sx || 1, pd = (o.pad ?? .02) * S, per = (k, d, u) => o.per?.(k, d, u, q.W[k.i]) || {}; lyric(c, t, { chars: q.c, times: q.T, ...o, cells, per: (k, d, u) => k.c === APO ? { skip: true } : per(k, d, u) });
  for (const k of cells) { if (k.c !== APO) continue; const d = t - q.T[k.i], r = per(k, d, t); if (d < 0 || r.skip) continue; const z = 1 + .1 * (1 - E.outExpo(clamp(d / .16))); c.save(); c.globalAlpha *= (o.a ?? 1) * (r.a ?? 1); c.translate(k.x + (r.dx || 0), k.y + (r.dy || 0)); if (d < F) { c.fillStyle = o.boxColor || o.color || C.white; c.fillRect(-k.w / 2 - pd - 1, -S / 2 - pd, k.w + pd * 2 + 2, S + pd * 2); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; } else c.scale(z, z); c.fillStyle = r.color || o.color || C.white; c.translate(.325 * S * sx, .055 * S); glyph(c, APO, S, { sx }); c.restore(); }
  return cells;
};
/** say(ctx,t,'词',T,{…}) 或 say(ctx,t,[['词',T],['词',T]],{…}) */
const say = (c, t, w, T, o) => Array.isArray(w) ? put(c, t, spell(w), T) : put(c, t, spell([[w, T]]), o);
const R1 = { gs: [{ w: [['GO', 84.88], ['IN', 85.04]], s: 330 }, { w: [['GET', 85.22]], s: 330 }, { w: [['THE', 85.52], ['ACE', 85.52, 1]], s: 384 }, { w: [['PAINT', 86.38]], s: 320 }, { w: [['YOUR', 86.53], ['FACE', 86.68]], s: 300 }, { w: [['TEARS', 86.98, 1]], s: 404 }] };
const R2 = { gs: [{ w: [['THAT', 87.29], ['DON’T', 87.44]], s: 300 }, { w: [['FEEL', 87.59]], s: 330 }, { w: [['THE', 87.88]], s: 330 }] };
const rows = R => R.rows ||= R.gs.map(q => { const k = spell(q.w), w = lay(k, { size: q.s, sx: SX, track: -.014 }).W; return { ...k, ws: q.w, size: q.s, w, adv: w + GAP, t: q.w[0][1] }; });
const LEAD = .05, tape = (R, t) => rows(R).reduce((s, r) => s + r.adv * out(t, r.t - LEAD, .125), 0);
/** part 1 = 导轨与旧词（画在人物之后），2 = 正在撞入的词（画在人物之前），3 = 全部 */
function rail(g, t, R, { part = 3, a = 1, dim = '#59646c', y = 0, line = 1 } = {}) {
  const rs = rows(R), o = tape(R, t), v = o - tape(R, t - FR), cur = idx(t + LEAD, rs.map(r => r.t)), bl = Math.abs(v) > 7 ? [Math.min(Math.abs(v) * .6, 120), 0] : null, w = { w: 1920, h: 1080 - TOP, x: 0, y: TOP + y, ax: 0, ay: 0, a };
  const row = (c, i) => { const r = rs[i]; let x = XR - o; for (let j = 0; j <= i; j++) x += rs[j].adv; if (x < -60 || i > cur) return; const old = i < cur ? E.sine(inv(rs[i + 1].t - LEAD, rs[i + 1].t + .11, t)) : 0, tone = lockColor(old, 0, C.white, dim);
    r.ws.forEach((w, k) => put(c, t, { c: r.c, T: r.T, W: r.W }, { x, y: BASE - TOP - r.size * .38, size: r.size, sx: SX, track: -.014, align: 'r', flash: .05, life: .26, pad: 0, boxLw: 2.2, boxColor: w[2] ? C.red : C.white, per: (q, d, u, wi) => ({ skip: wi !== k, nobox: Math.abs(v) > 26, color: w[2] ? C.red : tone, a: 1 - .25 * old }) })); };
  if (part & 1) g.ink(c => {
    if (line) { const y0 = RY - TOP; c.globalAlpha = .9; ui.ln(c, 0, y0, XR + 40, y0, 1.6, '#8b979e'); c.save(); c.beginPath(); c.rect(0, 0, XR + 2, 700); c.clip(); ui.ruler(c, { x: 0, y: y0, len: 1920, step: 16, major: 10, off: o * .5 + 40000, s: 5, l: 13, col: '#6b7780' }); c.restore(); c.globalAlpha = .55; ui.ln(c, XR + 40, y0, 1920, y0, 1, '#4a555d'); c.globalAlpha = 1; c.fillStyle = C.red; c.beginPath(); c.moveTo(XR, y0 - 1); c.lineTo(XR - 11, y0 + 18); c.lineTo(XR + 11, y0 + 18); c.fill(); }
    for (let i = 0; i < cur; i++) row(c, i);
  }, { ...w, blur: bl });
  if (part & 2 && cur >= 0) {
    g.ink(c => row(c, cur), { ...w, blur: bl });
    const T = rs[cur].t, h = rs[cur].size * .78, k = kick(t, T - FR, .17, 1.6), y0 = RY - TOP;
    g.ink(c => {
      if (k > 0) { c.fillStyle = '#ff3347'; c.globalAlpha = k; c.fillRect(XR + 5 - 5 * k, y0 - h - 60 * k, 3 + 9 * k, h + 60 * k + 20); c.fillStyle = '#fff'; c.fillRect(XR + 6, y0 - h, 2, h + 8); c.globalAlpha = 1; }
      sparks(c, t, [{ t0: T, n: 26, x: XR + 4, y: y0 - h * .45, ang: Math.PI, spread: 2.6, v: [200, 1900], life: [.08, .26], g: 500, drag: 6, seed: cur * 3 + 1, w: 1.8 }], { hot: '#ffffff', mid: '#ff6a78', cold: C.red, trail: .035 });
    }, { ...w, blend: 'add', gain: 1.9 });
  }
}

// ============================== 通用零件 ==============================
/** 冷白逆光：一团强光打在烟墙后面 */
const glow = (g, x, y, k = 1, r = 1) => g.gen('float d=length((P-uL.xy)*vec2(.92,1.))/uL.w;vec3 c=vec3(.90,.985,1.05)*(1.3*exp(-pow(d/260.,1.6))+.62*exp(-d/520.))*uL.z;o=vec4(c+vec3(.016,.021,.025),1.);', { uL: [x, y, k, r] }, 'none');
/** 朝镜头炸飞的碎屑：越近越大越快；不规则薄片、朝光的断口才亮；near=1 只画贴近镜头的大片（虚焦），0 只画其余 */
function chips(c, t, { t0, x = 960, y = 420, n = 60, seed = 1, v = 1, life = .55, ri = 40, face = 0, near = 0 }) {
  const dt = t - t0; if (dt < 0) return;
  for (let i = 0; i < n; i++) {
    const h = k => h2(i * 1.71 + seed * 13.1, k * 7.3 + seed); if (dt > life * (.4 + h(1))) continue; const a = h(2) * TAU, sp = (.5 + 2.4 * h(3) ** 1.6) * v, z = 1 - sp * dt, z1 = 1 - sp * Math.max(0, dt - .014); if (z < .07) continue;
    const ro = ri + 420 * h(4), r = ro / z, r1 = ro / z1, s = (2.4 + 11 * h(5) ** 3.2) / z, X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r * .8, sm = Math.min(r - r1, 220) * .7, rot = h(6) * TAU + dt * (h(7) - .5) * 26;
    if ((s > 24 ? 1 : 0) !== near || X < -200 || X > 2120 || Y < 0 || Y > 1080 || (face && Math.hypot(X - x, (Y - y - face * .22) * .82) < face)) continue;
    const m = 3 + (h(8) > .55 ? 1 : 0) + (h(9) > .8 ? 1 : 0), el = .30 + .6 * h(11), pt = []; for (let j = 0; j < m; j++) { const q = (j + (h(12 + j) - .5) * .8) / m * TAU, R = s * (.7 + .8 * h(20 + j)), u = Math.cos(q) * R, w = Math.sin(q) * R * el, U = u * Math.cos(rot) - w * Math.sin(rot), V = u * Math.sin(rot) + w * Math.cos(rot), d = (U * Math.cos(a) + V * Math.sin(a)) / s; pt.push([X + U + Math.cos(a) * sm * d * .5, Y + V + Math.sin(a) * sm * d * .5]); }
    c.globalAlpha = clamp(dt / .02) * (near ? .92 : 1); c.beginPath(); pt.forEach((q, j) => j ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); const gr = c.createLinearGradient(X - Math.cos(a) * s, Y - Math.sin(a) * s, X + Math.cos(a) * s, Y + Math.sin(a) * s); gr.addColorStop(0, h(13) > .5 ? '#6d7e86' : '#46545b'); gr.addColorStop(.55, '#1a2126'); gr.addColorStop(1, '#07090b'); c.fillStyle = gr; c.fill(); if (s < 7) continue;
    c.strokeStyle = '#dff4f8'; c.lineWidth = clamp(s * .10, .7, 3); c.beginPath(); let k = 0; for (let j = 0; j < m; j++) { const p = pt[j], q = pt[(j + 1) % m], mx = (p[0] + q[0]) / 2 - X, my = (p[1] + q[1]) / 2 - Y; if (mx * Math.cos(a) + my * Math.sin(a) < -s * .12) { c.moveTo(...p); c.lineTo(...q); k = 1; } } if (k) { c.globalAlpha *= .85; c.stroke(); }
  }
}
const COLD = { hot: '#ffffff', mid: '#c4f6fa', cold: '#35d6de' };
/** 人物换帧的那一记轻冲：刚切进来时略小，60 ms 内顶到位 */
const punch = (t, t0, k = .05, d = .13) => 1 - k * (1 - out(t, t0, d));
const pick = (t, L) => { let r = L[0]; for (const q of L) if (t >= q[1] - 1e-4) r = q; return r; };

// ============================== G1 叩锁 ==============================
const LX = 1246, LT = 540, LW = 520, SR = 190, SW = 62, KY = 742, LEG = LX - SR, LONG = LX + SR, LATCH = [LEG, LT], T_ON = 84.343, LET = 84.57;
const LC = '#a9e3e8', LD = '#5f949c', LH = '#35e0e6';
/** 锁体剖视线稿（一次画成）：双层轮廓、剖面线、锁芯、尺寸 */
const lockBody = g => g.still('g.lock', 1920, 1080, c => {
  const x0 = LX - LW / 2, y0 = LT, h = 452, ch = 34; const body = (i, col, w) => { c.beginPath(); c.moveTo(x0 + i, y0 + i); c.lineTo(x0 + LW - i, y0 + i); c.lineTo(x0 + LW - i, y0 + h - ch - i * .4); c.lineTo(x0 + LW - ch - i * .4, y0 + h - i); c.lineTo(x0 + ch + i * .4, y0 + h - i); c.lineTo(x0 + i, y0 + h - ch - i * .4); c.closePath(); if (w) { c.strokeStyle = col; c.lineWidth = w; c.stroke(); } };
  body(0); const gr = c.createLinearGradient(x0, y0, x0 + LW, y0 + h); gr.addColorStop(0, 'rgba(120,214,222,.20)'); gr.addColorStop(.5, 'rgba(70,150,160,.07)'); gr.addColorStop(1, 'rgba(40,100,110,.16)'); c.fillStyle = gr; c.fill();
  // 剖面线：外壳剖开，锁芯腔留空
  c.save(); body(0); c.clip(); c.beginPath(); c.rect(x0, y0, LW, h); c.rect(LX - 118, y0 + 44, 236, h); c.clip('evenodd'); c.globalAlpha = .34; ui.hatch(c, x0, y0, LW, h, 11, -Math.PI / 4, 1, LD); c.restore();
  body(0, LC, 3.4); body(11, LD, 1.2); c.globalAlpha = .9; c.strokeStyle = LC; c.lineWidth = 2; c.strokeRect(LX - 118, y0 + 44, 236, h);
  // 锁梁孔
  for (const x of [LEG, LONG]) { c.globalAlpha = 1; c.fillStyle = '#0a1013'; c.fillRect(x - SW / 2 - 5, y0 + 2, SW + 10, x === LONG ? 330 : 92); c.strokeStyle = LC; c.lineWidth = 1.6; c.strokeRect(x - SW / 2 - 5, y0 + 1, SW + 10, x === LONG ? 330 : 92); }
  // 锁芯：外圈、内圈、齿、锁孔
  ui.ring(c, LX, KY, 96, 3, LC); ui.ring(c, LX, KY, 84, 1, LD); ui.ticks(c, LX, KY, 82, { n: 60, major: 5, s: 5, l: 11, col: LD }); c.fillStyle = '#0a1216'; c.beginPath(); c.arc(LX, KY, 66, 0, TAU); c.fill(); ui.ring(c, LX, KY, 66, 1.6, LC);
  c.fillStyle = '#d6f7fa'; c.beginPath(); c.arc(LX, KY - 14, 19, .72 * Math.PI, .28 * Math.PI); c.lineTo(LX + 18, KY + 42); c.lineTo(LX - 18, KY + 42); c.closePath(); c.fill();
  // 中心线与尺寸
  c.globalAlpha = .75; c.setLineDash([26, 7, 4, 7]); ui.ln(c, LX, 60, LX, 1000, 1, LD); ui.ln(c, x0 - 70, KY, x0 + LW + 90, KY, 1, LD); c.setLineDash([]); c.setLineDash([7, 6]); ui.ln(c, x0 - 20, y0 + 134, x0 + LW + 40, y0 + 134, 1, LH); c.setLineDash([]);
  const arrow = (x, y, a) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = LC; c.beginPath(); c.moveTo(0, 0); c.lineTo(-13, 4); c.lineTo(-13, -4); c.fill(); c.restore(); }, X = x0 + LW + 96;
  c.globalAlpha = .9; ui.ln(c, x0 + LW + 14, y0, X + 14, y0, 1, LD); ui.ln(c, X, y0, X, 952, 1, LD); arrow(X, y0, -Math.PI / 2); mono(c, 'H 452.00', X + 12, 742, { size: 14, color: LC }); ui.ln(c, x0, y0 + 372, x0 + 124, y0 + 372, 1, LD); ui.ln(c, x0 + LW - 124, y0 + 372, x0 + LW, y0 + 372, 1, LD);
  mono(c, 'SHEAR LINE', x0 + LW + 46, y0 + 130, { size: 12, color: LH }); mono(c, 'Ø 192', LX + 58, KY + 122, { size: 13, color: LC }); mono(c, 'FIG.71  PADLOCK  SECTION A–A', x0 + 24, 898, { size: 12, color: LD }); c.globalAlpha = 1;
});
/** U 形锁梁：up 弹起像素，sw 绕长脚转开（正视图里表现为横向收窄），hot 猩红闪 */
function shackle(c, up, sw, hot, col = LC) {
  c.save(); c.translate(LONG, 0); c.scale(Math.cos(sw), 1); c.translate(-LONG, -up); const yc = 396, foot = LT + 74, long = LT + 316, ro = SR + SW / 2, ri = SR - SW / 2; c.beginPath(); c.moveTo(LEG - SW / 2, foot); c.lineTo(LEG - SW / 2, yc); c.arc(LX, yc, ro, Math.PI, 0); c.lineTo(LONG + SW / 2, long); c.lineTo(LONG - SW / 2, long); c.lineTo(LONG - SW / 2, yc); c.arc(LX, yc, ri, 0, Math.PI, true); c.lineTo(LEG + SW / 2, foot); c.closePath();
  const g = c.createLinearGradient(LEG - 40, 0, LONG + 40, 0); g.addColorStop(0, 'rgba(150,232,238,.30)'); g.addColorStop(.5, 'rgba(60,140,150,.10)'); g.addColorStop(1, 'rgba(120,214,222,.26)'); c.fillStyle = g; c.fill(); if (hot > 0) { c.fillStyle = `rgba(227,18,42,${.55 * hot})`; c.fill(); } c.strokeStyle = hot > .3 ? '#ff5263' : col; c.lineWidth = 3.4; c.stroke();
  c.globalAlpha = .7; c.strokeStyle = LD; c.lineWidth = 1; c.beginPath(); c.arc(LX, yc, SR, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(LX, yc, ro - 9, Math.PI * 1.03, Math.PI * 1.97); c.stroke(); ui.ln(c, LEG, yc, LEG, foot, 1, LD); c.globalAlpha = 1; c.fillStyle = '#0a1013'; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(LEG + SW / 2, foot - 46); c.lineTo(LEG + SW / 2 - 20, foot - 34); c.lineTo(LEG + SW / 2, foot - 20); c.closePath(); c.fill(); c.stroke(); c.restore();
}
const G1 = {
  id: 'G1', t0: 84.26, t1: 84.88,
  init(g) { lockBody(g); },
  render(g, t) {
    const P = g.post, on = t >= T_ON, dt = t - T_ON, open = out(t, LET, .10), kk = kick(t, LET, .20, 1.8), exit = E.inExpo(inv(84.79, 84.88, t)); P.lb = LB; P.vig = .3; P.bloom = .7;
    const wr = q => 2050 * (1 - Math.exp(-q * 2.9)), W3 = [[LX, KY, wr(t - 84.09) * .92, .42 * clamp(1 - (t - 84.09) / .75)], [LX, KY, wr(t - 84.26), 1.0 * clamp(1.05 - (t - 84.26) / .85)], [LATCH[0], LATCH[1], 1500 * (1 - Math.exp(-Math.max(0, t - LET) * 4)), t < LET ? 0 : .5 * clamp(1 - (t - LET) / .32)]];
    // 冷炭灰测绘底：网格被波前沿径向顶弯并点亮
    g.gen(`uniform vec4 uW[3],uB[3]; uniform vec2 uO; float gl(vec2 p,float s,float w){vec2 q=(.5-abs(fract(p/s)-.5))*s;return S(w,w*.25,min(q.x,q.y));}
    void main(){vec2 p=P,of=vec2(0.);float hi=0.,rg=0.;for(int i=0;i<3;i++){vec2 d=p-uW[i].xy;float l=length(d)+1e-3,q=(l-uW[i].z)/uB[i].y,e=exp(-q*q*1.5)*uW[i].w;of+=d/l*sin(q*4.4)*e*uB[i].x;hi+=e*(.6+.4*cos(q*4.4));rg+=exp(-abs(l-uW[i].z)/1.6)*uW[i].w+.35*exp(-abs(l-uW[i].z+34.)/1.2)*uW[i].w;}
     vec2 q=p-of-uO;float n=fbm(q*.004)-.5,f=vn(q*.8)-.5,L=exp(-pow(length((p-vec2(1180.,600.))*vec2(.8,1.))/900.,2.));vec3 c=mix(vec3(.030,.038,.044),vec3(.112,.142,.156),L)*(1.+n*.8+f*.12);
     float a=gl(q,40.,1.3),b=gl(q,200.,1.7);c+=vec3(.36,.62,.66)*(a*.085+b*.20)*(.55+.9*L);c+=vec3(.21,.88,.90)*hi*(a*.62+b*1.1+.055);c+=vec3(.55,.98,1.)*rg*.85;o=vec4(c,1.);}`,
      { uW: W3.map(w => V4(...w)), uB: [V4(20, 120), V4(46, 190), V4(18, 110)], uO: [0, 0] }, 'none');
    const z = 1 + .035 * inv(84.26, 84.88, t) + .035 * out(t, LET, .16) + .02 * kick(t, 84.343, .2), cam = { cx: LX, cy: 640, z: z * (1 + .55 * exit) };
    if (on) g.cam2(cam, () => {
      const hot = kk, up = 98 * open + 9 * wob(t - LET, 13, 13), sw = 1.02 * tw(t, LET + .03, LET + .24, E.outQuint) + .05 * wob(t - LET - .1, 7, 9);
      g.tex(lockBody(g), { gain: 1.2 }); g.ink(c => shackle(c, up, sw, hot), { gain: 1.25 });
      g.ink(c => {
        // 弹子：叩一下跳一下，「Let」一刻全体对齐剪切线
        const al = out(t, LET - .03, .05), y1 = LT + 134; for (let i = 0; i < 5; i++) { const x = LX + (i - 2) * 38, j = (h1(i + 5) - .5) * 46 * (1 - al) + 20 * kick(t, 84.343 + i * .012, .14) * (h1(i) - .3), yb = y1 + j; c.strokeStyle = LC; c.lineWidth = 1.6; c.fillStyle = al > .5 ? 'rgba(53,224,230,.55)' : 'rgba(150,230,236,.22)'; c.fillRect(x - 10, yb - 44, 20, 43); c.strokeRect(x - 10, yb - 44, 20, 43); c.fillStyle = 'rgba(190,240,244,.30)'; c.beginPath(); c.moveTo(x - 10, yb); c.lineTo(x + 10, yb); c.lineTo(x + 10, KY - 100 + 12); c.lineTo(x, KY - 100 + 22); c.lineTo(x - 10, KY - 100 + 12); c.closePath(); c.fill(); c.stroke();
          c.beginPath(); for (let k = 0; k <= 8; k++) { const yy = lerp(LT + 46, yb - 44, k / 8), xx = x + (k % 2 ? 7 : -7); k ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.lineWidth = 1.2; c.stroke(); }
        // 锁梁尺寸随它一起抬
        const X = LONG + SW / 2 + 74, yt = 396 - SR - SW / 2 - up; c.globalAlpha = .9; ui.ln(c, LX, yt, X + 12, yt, 1, LD); ui.ln(c, X, yt, X, LT, 1, LD); mono(c, 'R 190.0', LX + 14, yt - 9, { size: 13, color: LC }); mono(c, (312.5 + up * .5).toFixed(1), X + 12, 356, { size: 14, color: LC }); mono(c, open > .5 ? 'UNLOCKED' : 'LOCKED', X + 12, 378, { size: 14, weight: 700, color: open > .5 ? LH : '#ff4256' });
      }, { gain: 1.15 });
      // 激光从左右收进锁扣，凝成搏动红点；弹锁时炸成细星
      const k = E.ioExpo(inv(T_ON, T_ON + .17, t)), xa = lerp(-80, LATCH[0], k), xb = lerp(2000, LATCH[0], k), red = t < LET, pu = 1 + .5 * kicks(t, [84.412, 84.487, 84.562], .09), b = t - LET;
      g.ink(c => {
        if (k < 1) { for (const [w, col, a] of [[22, C.red, .35], [7, '#ff2f45', 1], [2.6, '#fff', 1]]) { c.globalAlpha = a; ui.ln(c, xa, LT, xb, LT, w, col); } c.globalAlpha = 1; }
        const col = red ? '#ff2a3f' : LH; ui.dot(c, ...LATCH, (red ? 8 : 5) * pu * clamp(k * 1.4 - .3), col); if (red) { ui.dot(c, ...LATCH, 3.4 * clamp(k * 1.4 - .3), '#fff'); c.globalAlpha = .6 * k; ui.ring(c, ...LATCH, 20 * pu, 1.6, col); c.globalAlpha = 1; } else { c.globalAlpha = .8; ui.ring(c, ...LATCH, 13, 1.4, col); }
        if (b >= 0 && b < .3) { const f = 1 - b / .3; c.save(); c.translate(...LATCH); c.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + .13, L = (i % 3 ? 90 : 300) * E.outExpo(clamp(b / .09)) * (.5 + .5 * f), w = (i % 3 ? 2 : 6) * f; c.rotate(0); c.beginPath(); c.moveTo(Math.cos(a) * L, Math.sin(a) * L); c.lineTo(Math.cos(a + 1.57) * w, Math.sin(a + 1.57) * w); c.lineTo(Math.cos(a - 1.57) * w, Math.sin(a - 1.57) * w); c.fill(); } c.restore();
          sparks(c, t, [{ t0: LET, n: 54, x: LATCH[0], y: LATCH[1], v: [260, 2300], life: [.1, .34], g: 300, drag: 5, seed: 7, w: 1.9 }], { hot: '#fff', mid: '#ff7d8a', cold: C.red }); }
      }, { blend: 'add', gain: 2 });
    });
    // 词：压在锁的左侧，引线直指锁孔
    if (on || t < 84.31) g.cam2({ cx: 200, cy: 540, z: 1 + (z - 1) * .5, x: -520 * exit }, () => g.ink(c => {
      const tz = 1 + (z - 1) * .5, kx = 200 + (LX - 200 + 520 * exit) / tz, ky = v => 540 + (640 + (v - 640) * cam.z - 540) / tz;
      if (on) { const q = clamp(dt / .12); c.globalAlpha = .9; c.strokeStyle = LD; c.lineWidth = 1.2; c.beginPath(); c.moveTo(626, 246); c.lineTo(lerp(626, 900, q), 246); if (q > .5) c.lineTo(lerp(900, kx - 16, q * 2 - 1), lerp(246, ky(KY - 34), q * 2 - 1)); c.stroke(); c.strokeStyle = LH; c.lineWidth = 1.6; c.beginPath(); c.moveTo(812, 470); c.lineTo(lerp(812, 890, q), 470); if (q > .4) c.lineTo(lerp(890, kx - 27, clamp(q * 1.7 - .7)), lerp(470, ky(KY - 14) - 13, clamp(q * 1.7 - .7))); c.stroke(); ui.ring(c, kx, ky(KY - 14), 30 + 10 * kick(t, T_ON, .2), 1.8, LH); c.globalAlpha = 1; }
      say(c, t, 'Knock', 84.09, { x: 112, y: 254, size: 158, sx: .8, track: -.02, color: '#66747c' });
      say(c, t, 'knock!', 84.26, { x: 106, y: 420, size: 272, sx: .8, track: -.03, life: .3 });
      say(c, t, 'Let', LET, { x: 112, y: 652, size: 164, sx: .8, track: -.02, per: (q, d) => ({ color: d < .10 ? '#ff2a3f' : C.white }) });
      say(c, t, 'me', 84.72, { x: 372, y: 652, size: 164, sx: .8, track: -.02 });
      c.globalAlpha = .8; mono(c, 'KNOCK ×2', 118, 868, { size: 13, color: LD }); mono(c, 'Δt 0.17 s', 118, 890, { size: 13, color: LD }); ui.ruler(c, { x: 118, y: 908, len: 520, step: 10, major: 10, s: 6, l: 14, col: LD });
    }));
    // 上下两半沿中线错开，阻尼弹回
    const of = on ? 74 * Math.exp(-dt * 13) * Math.cos(dt * 34) + 26 * kick(t, LET, .12) * Math.cos((t - LET) * 90) : 0;
    if (Math.abs(of) > .4) g.pass('float s=P.y<540.?-1.:1.;o=src(P-vec2(uOf*s,0.));float w=S(2.2,.6,abs(P.y-540.))*sat(abs(uOf)/14.);o.rgb+=vec3(.9,1.,1.)*w;', { uOf: of });
    if (!on) {   // 猩红扫描斜带 → 深红毛刺洗屏 → 坠黑
      const f = Math.floor((t - 84.26) / FR + .01), hd = lerp(-500, 2500, clamp((t - 84.26) / .052));
      if (t < 84.326) g.gen(`float b=floor(P.y/14.);float j=(h21(vec2(b,uK.y))-.5);float x=P.x+P.y*.62-335.+j*uK.w;float d=x-uK.x;float band=S(-560.,-540.,d)*S(8.,-6.,d);float tail=S(-1900.,-560.,d)*S(-520.,-560.,d)*step(.55,h21(vec2(b,uK.y+3.)));float ln=.72+.28*step(.5,fract(P.y/6.));
        vec3 c=vec3(.89,.07,.165)*band*ln*1.25+vec3(1.,.75,.78)*S(26.,0.,abs(d+4.))+vec3(.42,.02,.06)*tail*(.5+.5*ln);float a=max(max(band,S(26.,0.,abs(d+4.))),tail*.85);o=vec4(c,a);`, { uK: [hd, f + 11, 0, 240] });
      if (t < 84.31) { const b = clamp((t - 84.26) / .05), w = 1 + 5 * b * b; g.ink(c => { for (const [lw, col, a] of [[46 * w, C.red, .30], [12 * w, '#ff2f45', .95], [3.4 * w, '#fff', 1]]) { c.globalAlpha = a; ui.ln(c, -20, 540, 1940, 540, lw, col); } }, { blend: 'add', gain: 1.8 }); }
      if (t >= 84.293) { const w = kick(t, 84.293, .034, 1); g.gen('float b=floor(P.y/(9.+uW*20.));float r=h21(vec2(b,uW+4.));float x=fract(P.x/1920.+r*3.);float a=step(.34,r)*S(.0,.04,x);vec3 c=mix(vec3(.16,.012,.03),vec3(.50,.03,.09),h21(vec2(b,9.)));o=vec4(c*a,a);', { uW: w }); }
      if (t >= 84.326) { g.fill('#020304'); }
      P.gl = { amp: 150, h: 18, seed: f + 3, p: .5 };
    }
    // 留一线斜痕
    const sl = t >= 84.318 ? clamp(1 - (t - 84.318) / .30) : 0; if (sl > 0) g.ink(c => { for (const [w, col, a] of [[14 * sl, C.red, .5], [3.4 * sl, '#fff', 1]]) { c.globalAlpha = a * sl; ui.ln(c, 540, 1100, 1210, 20, w, col); } }, { blend: 'add', gain: 2 });
    g.shake([[84.26, 26, .1], [T_ON, 20, .24], [LET, 24, .26, -1.2]]); g.flash(T_ON, .78, .09, '#eefbff');
    if (exit > 0) { P.rad = .34 * exit; P.rc = [LX, KY]; P.exp = 1 + 1.6 * exit; }
  }
};

// ============================== G2 破烟突入 ==============================
const HOLE = [960, 404], F2 = [['W01', 84.88, [749, 502], .50, 372], ['W02', 85.04, [738, 406], 1.00, 356], ['W03', 85.22, [745, 573], 1.36, 418]];
const G2 = {
  id: 'G2', t0: 84.88, t1: 85.46, art: ['W01', 'W02', 'W03'],
  init(g) { site(g); },
  render(g, t) {
    const P = g.post, u = t - 84.88, [id, T, pin, s, ey] = pick(t, F2), n = idx(t, F2.map(f => f[1])), age = t - T; P.lb = LB; P.vig = .34; P.bloom = .62;
    const zz = stairs(t, [85.04, 85.22], [1, 1.34, 1.72], .16) * (1 + u * .16);
    glow(g, HOLE[0], HOLE[1], 1.06, .9 + .35 * n);
    vsmoke(g, { px: 1650 * zz, seed: 2, light: HOLE, reach: 820, lk: 1.55, move: [0, -u * 60], shape: 'float r=length((p-uHo.xy)*vec2(.74,1.));s=(S(uHo.z*.22,uHo.z*2.1,r)-.55)*.98;', u: { uHo: [HOLE[0], HOLE[1], (150 + 260 * out(t, 84.88, .34)) * (1 + .22 * n)] } });
    // 低机位透视地面：格线从破口底下冲向镜头
    g.gen(`if(P.y<uG.x){o=vec4(0.);return;}float y=P.y-uG.x,z=uG.y/y,x=(P.x-960.)*z/760.;vec2 w=vec2(x*5.,z*5.+uG.z);vec2 d=.5-abs(fract(w)-.5);vec2 fw=vec2(z*5./760.,z*5./y);vec2 l=vec2(S(1.5,.3,d.x/fw.x),S(1.5,.3,d.y/fw.y));vec2 d5=(.5-abs(fract(w/4.)-.5))*4.;vec2 m=vec2(S(2.2,.8,d5.x/fw.x),S(2.2,.8,d5.y/fw.y));
      float L=exp(-length((P-vec2(960.,uG.x))*vec2(.62,1.25))/430.);float n=fbm(w*.8)-.5;vec3 c=vec3(.028,.034,.040)*(1.+n)+vec3(.62,.74,.78)*L*(.34+.35*n);c+=vec3(.50,.80,.84)*max(l.x,l.y)*(.10+.55*L)+vec3(.60,.96,1.)*max(m.x,m.y)*(.10+.75*L);float a=S(0.,34.,y);o=vec4(c*a,a);`, { uG: [690, 150, u * 11] });
    rail(g, t, R1, { part: 1 });
    // 她：三帧逐级逼近，双眼始终钉在同一点
    const k = punch(t, T, .09, .11) * (1 + age * .42), S1 = s * k; g.ink(c => { c.fillStyle = 'rgba(0,0,0,.75)'; c.filter = 'blur(18px)'; c.beginPath(); c.ellipse(960, 936, 150 * S1 * 2, 18, 0, 0, TAU); c.fill(); }, { a: n ? 0 : 1 });
    g.art(id, { x: 960, y: ey, pin, s: S1, exp: n === 2 ? .98 : .92, con: 1.08, fade: n === 1 ? [.17, .17, 0, 0] : [0, 0, 0, 0], rim: { c: '#eafcff', w: n === 2 ? 24 : 15, k: n === 2 ? 1.25 : 1.55, dir: [-.7, -.9] }, rim2: { c: '#d8f4fa', w: n === 2 ? 22 : 13, k: n === 2 ? 1.0 : 1.25, dir: [.8, -.6] } });
    // 前景虚焦烟丝自两缘掠过，顺手把侧缘收进烟里
    vsmoke(g, { px: 3000 * zz, stretch: [1.2, .8], seed: 9 + n, light: HOLE, reach: 900, lk: .75, thr: .34, soft: .8, ero: .04, k: 1.9, move: [0, -u * 900], shape: 's=(abs(p.x-960.)/960.-uE.x)*1.5;', u: { uE: [n === 1 ? .62 : .80, 0] }, a: .96 });
    for (const near of [0, 1]) g.ink(c => { if (near) c.filter = 'blur(5px)'; const fc = [100, 250, 420][n]; chips(c, t, { t0: 84.88, n: 150, x: HOLE[0], y: HOLE[1], seed: 1, v: 1.15, face: fc, near }); chips(c, t, { t0: 85.04, n: 60, x: HOLE[0], y: HOLE[1], seed: 2, v: 1.6, life: .4, ri: 230, face: fc, near }); chips(c, t, { t0: 85.22, n: 90, x: HOLE[0], y: HOLE[1], seed: 3, v: 1.7, life: .42, ri: 360, face: fc, near }); });
    g.ink(c => sparks(c, t, [{ t0: 84.88, n: 130, x: HOLE[0], y: HOLE[1], r0: 130, v: [700, 5200], life: [.1, .5], g: 500, drag: 2.4, seed: 1, w: 2.4 }, { t0: 85.04, n: 46, x: HOLE[0], y: HOLE[1], r0: 360, v: [900, 4200], life: [.08, .3], g: 300, drag: 3, seed: 2, w: 2.2 }, { t0: 85.22, n: 60, x: HOLE[0], y: HOLE[1], r0: 560, v: [900, 4600], life: [.08, .32], g: 300, drag: 3, seed: 3, w: 2.4 }], { ...COLD, trail: .04 }), { blend: 'add', gain: 2 });
    rail(g, t, R1, { part: 2 });
    g.shake([[84.88, 46, .32], [85.04, 20, .18], [85.22, 26, .2]]); g.flash(84.88, .95, .11, '#f2fcff', 3); g.flash(85.04, .30, .07, '#e6f8fc'); g.flash(85.22, .36, .08, '#e6f8fc');
    P.zoom = 1 + .22 * (1 - out(t, 84.88, .30)) + .05 * kick(t, 85.04, .12) + .06 * kick(t, 85.22, .13); const rd = .20 * kick(t, 84.88, .17) + .10 * kick(t, 85.04, .08) + .12 * kick(t, 85.22, .09); if (rd > .01) { P.rad = rd; P.rc = HOLE; }
    const w = inv(85.385, 85.46, t); if (w > 0) { P.rad = 0; P.y -= 1500 * w * w * w; P.by = 560 * w; P.exp = 1 - .15 * w; }
  }
};

// ============================== G3 进 B 点 ==============================
const G3POS = [-.86, 0, 3.36], G3H = 1.72;
const g3cam = t => { const k = 1 - .30 * E.outCubic(inv(85.46, 86.30, t)); return makeCam([.55, .78, 7.1 + k * .5], [.62, 1.27, -3], 35); };
const FOE = [0, 1, 2, 3, 4].map(i => 960 + (i - 2) * 100);
function foes(g, t, { hit = 85.52, y = 208, k = 1 } = {}) {
  const on = t >= hit, f = kick(t, hit, .34, 1.5), w = 86, h = 84;
  g.ink(c => { c.globalAlpha = k * .66; c.fillStyle = '#070a0c'; c.fillRect(566, y - h / 2 - 12, 788, h + 36); c.globalAlpha = k * .8; c.fillStyle = '#56636b'; c.fillRect(566, y - h / 2 - 12, 788, 1); for (const sx of [566, 1351]) c.fillRect(sx, y - h / 2 - 12, 3, h + 36); for (const [i, x] of FOE.entries()) { const d = on ? kick(t, hit + i * .010, .3, 1.4) : 0; c.globalAlpha = k; c.fillStyle = on ? `rgba(${lerp(40, 190, d)},${lerp(168, 252, d)},${lerp(176, 255, d)},.96)` : 'rgba(10,14,17,.82)'; c.fillRect(x - w / 2, y - h / 2, w, h); c.strokeStyle = on ? C.cyan : '#5a666e'; c.lineWidth = on ? 2.4 : 1.2; c.strokeRect(x - w / 2, y - h / 2, w, h); } });
  for (const x of FOE) g.art('M08', { x, y: y + h / 2 - 1, pin: [627, 470], crop: [395, 96, 862, 470], h: 80 * 1840 / 374, fill: on ? '#04181b' : '#8d9aa2', a: k * (on ? 1 : .8) });
  g.ink(c => { c.globalAlpha = k; for (const x of FOE) { c.fillStyle = C.red; c.fillRect(x - w / 2, y + h / 2 + 5, w, 5 + 3 * f); }
    mono(c, on ? '05 / 05' : '00 / 05', FOE[0] - w / 2 - 22, y - 8, { size: 22, weight: 700, align: 'r', color: on ? '#dffcff' : '#9aa6ad' }); mono(c, 'HOSTILES', FOE[0] - w / 2 - 22, y + 14, { size: 12, align: 'r', color: '#8b979e' });
    mono(c, '0:' + (41.88 - (t - 85.46)).toFixed(2), FOE[4] + w / 2 + 22, y - 8, { size: 22, weight: 700, color: '#d5dde1' }); mono(c, 'ROUND TIME', FOE[4] + w / 2 + 22, y + 14, { size: 12, color: '#8b979e' }); }, { gain: 1 + .9 * f });
}
const F3 = [['W15', 85.46], ['W16', 85.76], ['W17', 85.91], ['W18', 86.06]];
const G3 = {
  id: 'G3', t0: 85.46, t1: 86.18, art: ['W15', 'W16', 'W17', 'W18', 'M08'],
  init(g) { site(g); },
  render(g, t) {
    const P = g.post, u = t - 85.46, [id, T] = pick(t, F3), cam = g3cam(t), S = site(g); P.lb = LB; P.vig = .12; P.bloom = .5;
    const ft = project(cam, G3POS), hd = project(cam, [G3POS[0], G3H, G3POS[2]]), s = (ft[1] - hd[1]) / 1700;
    S.render(cam, { key: 600, kx: 1.15, hemi: .36, ao: { r: .5, k: 1.5 }, fog: { c: [.03, .04, .046], d: .018 }, exp: 1.15 });
    foes(g, t);
    // 贴地烟：从脚边向两侧越铺越宽
    const sp = 240 + 1500 * E.outCubic(inv(85.42, 86.4, t)); const low = (seed, yy, th, o) => vsmoke(g, { px: 1500, stretch: [1.7, .72], seed, light: [300, 140], reach: 2000, lk: 1.5, thr: .24, ero: .16, soft: .5, k: 2.6, c0: '#161c21', am: '#39464d', move: [0, 0], shape: 's=(p.y-uGr.y)/uGr.w-S(uGr.z*.45,uGr.z,abs(p.x-uGr.x))*1.7;', u: { uGr: [ft[0], yy, sp, th] }, ...o });
    low(3, ft[1] - 150, 330, { a: .94 });
    rail(g, t, R1, { part: 1 });
    rail(g, t, R1, { part: 2 });
    g.ink(c => { c.filter = 'blur(12px)'; c.fillStyle = 'rgba(0,0,0,.9)'; for (const x of [-250, 240]) { c.beginPath(); c.ellipse(ft[0] + x * s, ft[1] - 6, 150 * s, 20 * s, 0, 0, TAU); c.fill(); } });
    g.art(id, { x: ft[0], y: ft[1], pin: [700, 1735], s, exp: 1.04, con: 1.08, rim: { c: '#e6f7fb', w: 13, k: 1.35, dir: [-.75, -.7] }, rim2: { c: '#7fb8c4', w: 8, k: .5, dir: [.9, -.1] } });
    low(5, ft[1] - 40, 260, { a: .92, px: 1100 });
    S.front(cam, [-1.10, -.40, 5.45], .26, { exp: .75, dof: { f: 60, a: 10, max: 12 } });
    if (t >= 85.50 && t < 85.52) { P.inv = 1; P.sat = 0; P.con = 1.5; P.bloom = .2; }
    g.shake([[85.52, 40, .28], [85.76, 7, .1, 1.57], [85.91, 7, .1, 1.57], [86.06, 7, .1, 1.57]]); P.zoom = 1 + .06 * kick(t, 85.52, .18);
    const w = 1 - out(t, 85.46, .13); if (w > .004) { P.y += 760 * w; P.by = 460 * w; }
  }
};

// ============================== G4 穿烟 ==============================
const RUN = ['W04', 'W20', 'W05', 'W21', 'W06', 'W19'], G4Z = [1100, 286];
/** 曳光弹 [时刻, 起点, 终点, 猩红?, 在她身前?, 粗细] —— 身前的都落在枪口之前的烟里，不碰人 */
const SHOTS = [[86.225, [2080, 300], [-160, 20], 1, 0, 1], [86.36, [2100, 330], [1300, 1000], 0, 1, 1.2], [86.46, [2060, 196], [-160, 90], 1, 0, .9], [86.60, [2100, 250], [1390, 1010], 1, 1, 1.5], [86.72, [2080, 330], [-160, 40], 0, 0, 1], [86.83, [2100, 160], [1330, 1000], 1, 1, 1.3], [86.93, [2080, 260], [-160, 60], 1, 0, 1.1], [87.02, [2100, 420], [1470, 1010], 0, 1, 1.2]];
const TD = .085, shotHead = (q, t) => { const k = clamp((t - q[0]) / TD); return [lerp(q[1][0], q[2][0], k), lerp(q[1][1], q[2][1], k)]; };
function tracers(g, t, front) {
  const L = SHOTS.filter(q => q[4] === front && t >= q[0] && t < q[0] + TD + .24); if (!L.length) return;
  g.ink(c => { c.lineCap = 'round'; for (const q of L) { const dt = t - q[0], hd = shotHead(q, t), k0 = clamp((dt - .05) / (TD + .16)), tl = [lerp(q[1][0], q[2][0], k0), lerp(q[1][1], q[2][1], k0)], f = dt < TD ? 1 : Math.pow(1 - (dt - TD) / .24, 2), col = q[3] ? '#ff2338' : '#3ff0f6';
    const gr = c.createLinearGradient(...tl, ...hd); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, col); for (const [w, a] of [[17, .22], [6.5, .85]]) { c.globalAlpha = a * f; c.strokeStyle = gr; c.lineWidth = w * q[5]; c.beginPath(); c.moveTo(...tl); c.lineTo(...hd); c.stroke(); }
    if (dt < TD + .05) { const a = [lerp(tl[0], hd[0], .72), lerp(tl[1], hd[1], .72)]; c.globalAlpha = f; c.strokeStyle = '#fff'; c.lineWidth = 3 * q[5]; c.beginPath(); c.moveTo(...a); c.lineTo(...hd); c.stroke(); } } }, { blend: 'add', gain: 2.2 });
}
const shotLight = (t, k = 1) => SHOTS.map(q => { const dt = t - q[0]; if (dt < 0 || dt > .42) return null; const h = shotHead(q, t), f = Math.pow(1 - dt / .42, 1.6); return [clamp(h[0], -100, 2000), h[1], q[4] ? 190 : 260, 1.5 * f * k, q[3] ? '#ff2036' : '#35e0e6']; }).filter(Boolean).slice(-4);
/** 四芒准星 */
const star4 = (c, x, y, r, rot, col, thin = .085) => { c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, q = i % 2 ? r * thin * 1.42 : r; i ? c.lineTo(Math.cos(a) * q, Math.sin(a) * q) : c.moveTo(q, 0); } c.closePath(); c.fill(); c.restore(); };
const CUT1 = 87.112, CUT2 = 87.187;
/** 推进六帧里有四帧的后发与兜帽是贴片，右缘、下缘各有一道硬接缝；从干净的 W06 同位取样补平（各帧之间只差一个竖向位移，逐像素比对得出）：
 *  [位移, 贴片下缘, 自左而右补满的 x0→x1, 自上而下补满的 y0→y1] */
const MEND = { W04: [34, 358, 598, 738, -2, -1], W20: [52, 340, 598, 738, -2, -1], W21: [30, 361, 598, 738, -2, -1], W05: [72, 320, 790, 850, 205, 240] };
/** 从同组另一帧（tB）取样补画：v 为取样位置、m 为遮罩，走与主图相同的锐化/对比/渐变/轮廓光 */
const GRAFT = `vec4 h=texture(tB,v,uLod),b=texture(tB,v,uLod+1.6);vec3 k=h.a>.002?h.rgb/h.a:vec3(0.),bc=b.a>.02?b.rgb/b.a:k;k=max(k+(k-bc)*uShp*h.a,0.);k=max((k-.5)*uCon+.5,0.)*uExp;
 if(uGk>0.){vec2 e=uGp.zw-uGp.xy;k*=mix(vec3(1.),mix(uGa,uGb,sat(dot(scr-uGp.xy,e)/dot(e,e))),uGk);}
 for(int j=0;j<2;j++){vec4 r=j==0?uR1:uR2;vec2 d=r.zw*r.x/uSz;float s=0.;for(int i=1;i<=5;i++)s+=1.-textureLod(tB,v+d*float(i)*.2,float(i)*.45).a;s*=.2;k+=(j==0?uR1c:uR2c)*s*s*r.y;}
 vec4 q=mix(vec4(c*a,a),vec4(k*h.a,h.a),m);a=q.a;c=a>.002?q.rgb/a:vec3(0.);`;
const MEND_FX = `if(uMd.x>0.){float m=max(S(uMe.x,uMe.y,px.x)*S(uMe.z,uMe.w,px.y),S(uMd.y-64.,uMd.y-8.,px.y)*S(470.,540.,px.x))*S(935.,905.,px.x)*S(uMd.y+90.,uMd.y+55.,px.y);if(m>0.){vec2 v=(px+vec2(0.,uMd.x))/uSz;${GRAFT}}}`;
/** 抠图残底：发丝圈、枪托空隙里没抠掉的平涂灰，在给定的框里按颜色抠透；前两框露出来的内缘补上顶光。
 *  uKc 灰底色，uK0–uK3 框 [x0,y0,x1,y1]；uKd=1 时第 0 框再沿头顶发际弧线收口；第 2 框只取斜线 x < uKs.x − uKs.y·y 的左侧 */
const KEY_FX = `{vec2 fw=max(fwidth(px),vec2(1.));float lo=max(0.,log2(length(fw)*.7)+uLod),kx=0.,rs=0.;for(int j=0;j<8;j++){int tp=j-4;vec2 p2=px+(j<4?vec2(j<2?-.32:.32,j%2==0?-.32:.32)*fw:uR1.zw*uR1.x*(float(tp)+1.)*.25);float b=0.;
 for(int i=0;i<4;i++){if(j>3&&i>1)break;vec4 B=i==0?uK0:i==1?uK1:i==2?uK2:uK3;vec2 q=min(p2-B.xy,B.zw-p2);float e=S(0.,3.,min(q.x,q.y));if(i==0&&uKd>.5){float x=p2.x,H=x<594.?95.:x<613.?95.+(x-594.)*2.1:78.+(x-727.)*(x-727.)*(x<727.?.0043:.0237);e*=S(H+1.5,H-.5,p2.y);}if(i==2)e*=S(1.,-1.,p2.x-uKs.x+uKs.y*p2.y);b=max(b,e);}
 vec4 z=textureLod(tMap,p2/uSz,j<4?lo:lo+1.);vec3 v=abs(z.rgb/max(z.a,.01)-uKc);b*=S(.085,.030,max(v.r,max(v.g,v.b)));if(j<4)kx+=b*.25;else rs+=b*.25;}
 c+=uR1c*rs*rs*uR1.y*.6*(1.-kx);a*=1.-kx;}`;
const NK = [0, 0, 0, 0], keyU = (c, b = [], d = 0, sl = [1e4, 0]) => ({ uKc: c, uKd: d, uKs: sl, uK0: b[0] || NK, uK1: b[1] || NK, uK2: b[2] || NK, uK3: b[3] || NK });
const mend = id => { const m = MEND[id]; return { tB: getArt('W06').tex, uMd: m ? [m[0], m[1]] : [0, 0], uMe: m ? m.slice(2) : [0, 1, 0, 1] }; };
const G4 = {
  id: 'G4', t0: 86.18, t1: 87.29, art: RUN,
  init(g) { site(g); },
  render(g, t) {
    const P = g.post, u = t - 86.18, vx = 8.6, x = -8.6 + u * vx, id = RUN[Math.floor(u / .075 + 1e-4) % 6], S = site(g), cam = X => makeCam([X, 1.32, 5.1], [X + .5, 1.5, -3], 40); P.lb = LB; P.vig = .2; P.bloom = .62;
    S.render(cam(x), { key: 520, kx: -4.4, hemi: .30, mb: { cam: cam(x - vx / 60 * 1.3), k: 1 }, fog: { c: [.035, .046, .052], d: .05 }, exp: .92 });
    const lt = [1500, 60], tr = shotLight(t);
    vsmoke(g, { px: 1900, stretch: [1.5, .85], seed: 1, move: [-u * 900, -u * 40], light: lt, reach: 1250, lk: .95, thr: .40, shape: 's=.06-abs(p.y-430.)/1500.;', tr, a: .80 });
    tracers(g, t, 0);
    const s = .72, bob = [0, -4, -8, -3, 4, 2][Math.floor(u / .075 + 1e-4) % 6];
    g.art(id, { x: 806 + 16 * u, y: 338 + bob, pin: G4Z, s, exp: 1.02, con: 1.07, rim: { c: '#dff3f8', w: 9, k: 1.05, dir: [.62, -.8] }, rim2: { c: tr.length ? tr[tr.length - 1][4] : '#9fd3dc', w: 9, k: tr.length ? 1.1 * tr[tr.length - 1][3] / 1.5 : .3, dir: [1, .1] }, grad: { p: [0, 560, 0, 960], a: [1, 1, 1], b: [.34, .40, .44], k: 1 }, fx: MEND_FX, u: mend(id) });
    vsmoke(g, { px: 1500, stretch: [1.35, .8], seed: 6, move: [-u * 2100, -u * 50], light: lt, reach: 1300, lk: 1.12, shape: 's=(p.y-700.)/420.;', tr: tr.map(q => [q[0], q[1], q[2] * .9, q[3] * 1.15, q[4]]) });
    tracers(g, t, 1); rail(g, t, R1, { part: 1 });
    // 前景虚焦烟：最快；镜尾合拢铺满
    const cl = E.ioCubic(inv(86.99, 87.10, t));
    vsmoke(g, { px: 3200, stretch: [1.7, .8], seed: 12, move: [-u * 4600, 0], light: lt, reach: 1500, lk: .85, thr: .46, soft: .75, ero: .03, k: 2.4, shape: 's=uCl.x-(1.-uCl.y)*(1.-S(120.,420.,abs(p.y-520.)))*.30;', u: { uCl: [lerp(-.05, 1.0, cl), cl] }, a: lerp(.72, 1, cl), tr: tr.filter(q => q[2] < 200) });
    rail(g, t, R1, { part: 2 });
    // 四芒准星骑着黑色对角刀口，两步斜劈清场
    if (t >= CUT1 - .02) {
      // 刀口沿 n 方向推进：第一刀停在 TEARS 左侧，第二刀转过角度、只剩右上角一线
      const k1 = out(t, CUT1 - .02, .07), k2 = out(t, CUT2 - .012, .085), an = lerp(-.44, -.66, k2), n = [Math.cos(an), Math.sin(an)], d = lerp(lerp(-900, 498, k1), 1262, k2), e = [-n[1], n[0]], cy = lerp(470, 262, k2), cx = (d - n[1] * cy) / n[0], sw = t < CUT2 - .012 ? 0 : 1 - inv(CUT2, CUT2 + .085, t), fin = E.inCubic(inv(87.235, 87.285, t));
      g.gen('float q=dot(P,uN.xy)-uN.z,a=S(1.2,-1.2,q);vec3 c=vec3(1.,.02,.10)*exp(-abs(q)/18.)*1.25+vec3(.85,.0,.06)*exp(-abs(q)/90.)*.34+vec3(1.,.96,.96)*S(4.6,1.4,abs(q-1.5))*1.5;float al=dot(P,vec2(-uN.y,uN.x));float st=S(-520.,0.,q)*S(2.,-2.,q)*uTr*(.35+.65*step(.40,vn(vec2(al*.09,3.))));c+=vec3(.95,.02,.09)*st*st*st;c*=uN.w;a=max(a,sat(S(5.,1.5,abs(q-1.5))*uN.w));o=vec4(c,a);', { uN: [n[0], n[1], d, 1 - .55 * fin], uTr: sw });
      g.ink(c => { const r = lerp(170, 560, k2) * (1 + .5 * kick(t, CUT1 - .02, .1) + .3 * kick(t, CUT2, .1)) * (1 - fin), ro = .35 + k1 * .45 + k2 * 1.45 + (t - CUT1) * .5; if (r < 4) return; star4(c, cx, cy, r, ro, '#ff0a1c', .066); star4(c, cx, cy, r * .40, ro, '#ffe9ea', .046); c.globalAlpha = .9; ui.ring(c, cx, cy, r * .34, 3, '#ff0d24'); ui.ring(c, cx, cy, r * .40, 1, '#ff0d24'); ui.ticks(c, cx, cy, r * .34, { n: 24, major: 6, s: r * .03, l: r * .06, w: 2, col: '#ff0d24', a0: ro }); }, { blend: 'add', gain: 1.25 });
      g.shake([[CUT1, 16, .1], [CUT2, 26, .14]]);
    }
    g.shake([[86.38, 15, .16], [86.53, 10, .12], [86.68, 10, .12], [86.98, 26, .2]]); P.zoom *= 1 + .035 * kick(t, 86.98, .16);
    P.x += -14 * kick(t, 86.18, .16) + n1(t * 7, 5) * 4; P.y += n1(t * 9, 6) * 5; if (u < .10) P.bx = 190 * (1 - u / .10) ** 2;
  }
};

// ============================== G5 发现敌人 ==============================
const F5 = [['W07', 87.29], ['W22', 87.44], ['W08', 87.59], ['W23', 87.81], ['W09', 88.03], ['W24', 88.18], ['W10', 88.33]], SAME = 88.03;
/** 七帧同一颗头：发圈与左马尾内侧的残底；各帧枪托/发间另有一两处 */
const DOME = [574, 40, 766, 138], TAIL = [394, 310, 452, 560], KEY5 = { W08: [[300, 792, 374, 884]], W23: [[254, 834, 356, 922]], W09: [[314, 752, 372, 815]], W24: [[484, 1330, 580, 1456], [976, 1340, 1040, 1434]] }, key5 = id => keyU(id === 'W24' ? [.572, .585, .602] : [.560, .580, .600], [DOME, TAIL, ...(KEY5[id] || [])], 1);
const G5V = [0, -Math.sin(.56), -Math.cos(.56)], G5U = [0, Math.cos(.56), -Math.sin(.56)];   // 视线 / 立绘竖直方向
const G5 = {
  id: 'G5', t0: 87.29, t1: 88.66, art: F5.map(f => f[0]),
  init(g) { site(g); },
  render(g, t) {
    const P = g.post, u = t - 87.29, [id, T] = pick(t, F5), S = site(g); P.lb = LB; P.vig = .26; P.bloom = .6;
    const d = kf(t, [[87.29, 1.80], [88.03, 2.70, E.sine], [88.33, 3.86, E.ioCubic], [88.66, 4.18, E.outQuad]]), h = kf(t, [[87.29, 1.34], [88.03, 1.16, E.sine], [88.33, .97, E.ioCubic], [88.66, .95, E.outQuad]]);
    const tg = G5U.map(v => v * h), pos = tg.map((v, i) => v - G5V[i] * d), cam = makeCam(pos, tg, 36), ft = project(cam, [0, 0, 0]), hd = project(cam, G5U.map(v => v * 1.66)), s = (ft[1] - hd[1]) / 1746;
    S.render(cam, { top: 520, hemi: .13, envk: .35, dof: { f: d, a: 15, max: 15 }, ao: { r: .5, k: 1.5 }, exp: 1.0 });
    // 顶光光柱
    g.gen('vec2 a=uA.xy;float y=P.y-a.y;float w=uA.z*y*.001+30.;float q=(P.x-a.x)/w;float b=S(1.,.72,abs(q))*(.5+.5*S(1.,.2,abs(q)));float n=fbm(vec2(P.x*.006,P.y*.0016-uT*.25))*.7+.55;float f=b*n*exp(-y/uA.w)*.42;o=vec4(vec3(.72,.86,.90)*f,0.);', { uA: [960, -260, 560 * s / .5, 900] }, 'add');
    // 「SAME」：分两半从左右砸向她，压在发丝之后
    const k = out(t, SAME - .05, .10), sh = t >= SAME - .05;
    if (sh) {
      const sq = 34 * wob(t - SAME, 10, 12), z = 1 - .055 * E.outCubic(inv(SAME, 88.66, t)), fl = t >= SAME && t < SAME + .034, half = (c, w, dir) => { const SZ = 1010, cs = layout({ text: w, size: SZ, track: -.03, align: 'l' }), W = cs[1].x + cs[1].w / 2, sx = 846 / W, X = dir < 0 ? lerp(-1100, 0, k) + 806 - sq : 1920 - lerp(-1100, 0, k) - 806 + sq; c.save(); c.translate(960, 540); c.scale(z, z); c.translate(-960, -540); c.translate(X, 0); c.scale(sx, 1); const x0 = dir < 0 ? -W : 0; if (fl) { c.fillStyle = C.red; c.fillRect(x0 - 40, 0, W + 80, 1080); c.globalCompositeOperation = 'destination-out'; } c.fillStyle = C.red; for (const q of cs) { c.save(); c.translate(x0 + q.x, 530); glyph(c, q.c, SZ, { weight: 900 }); c.restore(); } c.restore(); };
      const vx = t < SAME + .03 ? 220 * (1 - k) : 0; g.ink(c => { half(c, 'SA', -1); half(c, 'ME', 1); }, { blur: vx > 4 ? [vx, 0] : null, a: 1 });
    }
    const kn = E.inQuad(inv(SAME - .042, SAME - .002, t)); if (kn < 1) rail(g, t, R2, { part: 1, y: 420 * kn, a: 1 - kn });
    // 她
    const redk = clamp((t - SAME + .02) / .04); g.ink(c => { c.filter = 'blur(16px)'; c.fillStyle = 'rgba(0,0,0,.92)'; c.beginPath(); c.ellipse(ft[0], ft[1] - 4, 230 * s, 60 * s, 0, 0, TAU); c.fill(); if (id === 'W10') { c.beginPath(); c.ellipse(ft[0] + 400 * s, ft[1] - 90 * s, 270 * s, 60 * s, .1, 0, TAU); c.fill(); } });
    g.art(id, { x: ft[0], y: ft[1], pin: [730, 1790], s: s * punch(t, T, .012, .09), exp: 1.05, con: 1.05, rim: { c: '#e6f6fa', w: 11, k: lerp(.95, .7, redk), dir: [0, -1] }, rim2: redk ? { c: [1, .05, .12], w: 10, k: 1.1 * redk, dir: [t < SAME ? -1 : 1, .1] } : { c: '#cfe9f0', w: 8, k: .5, dir: [-1, -.2] }, grad: { p: [0, hd[1], 0, ft[1]], a: [1.06, 1.06, 1.06], b: [.62, .68, .72], k: 1 }, fx: KEY_FX, u: key5(id) });
    // 贴地低烟
    vsmoke(g, { px: 1500, stretch: [1.8, .7], seed: 8, move: [u * 60, 0], light: [960, 120], reach: 1300, lk: 1.1, thr: .36, soft: .5, ero: .14, am: '#1b2328', shape: 's=(p.y-uF.x)/250.-S(uF.y,uF.y*.35,abs(p.x-960.))*.55;', u: { uF: [Math.min(ft[1] + 14, 1010), 700] }, a: .85 });
    // 烟幕：如大幕自正中向两侧拉开，边收边起竖褶
    const op = 1420 * E.outQuad(inv(87.29, 87.92, t)) + 46 * E.outExpo(clamp(u / .05));
    if (op < 1380) vsmoke(g, { px: 1650, stretch: [.62, 1.5], seed: 4, move: [0, u * 90], light: [960, 40], reach: 1050, lk: 1.75, k: 5, thr: .28, shape: 'float e=abs(p.x-960.)-uO.x,q=e/uO.y,sd=sign(p.x-960.);float fo=sin(e*.024+vn(vec2(p.y*.0034,3.+sd*5.))*3.4+sd)*.5+.5;s=(S(-.12,1.,q)-.47)*1.05+(fo-.5)*.26*S(-.05,.3,q);', u: { uO: [op - 60, 210] } });
    // 敌人标
    const zm = 1 + .13 * out(t, SAME - .02, .05) * (1 - E.ioCubic(inv(SAME + .06, SAME + .32, t))), mk = t >= 87.44 && !(t >= 87.485 && t < 87.52) && !(t >= 87.555 && t < 87.59), M = [hd[0], Math.max(hd[1] - 30, 540 - (540 - 214) / zm)];
    if (mk) g.ink(c => { const f = kick(t, 87.59, .2), z = 1 + .25 * kick(t, 87.44, .1); c.translate(M[0], M[1]); c.scale(z, z); c.fillStyle = '#ff1830'; c.beginPath(); c.moveTo(-27, -44); c.lineTo(27, -44); c.lineTo(0, 2); c.closePath(); c.fill(); ui.corners(c, -46, -62, 92, 82, 18, 3, '#ff1830'); mono(c, 'HOSTILE 01', -62, -40, { size: 19, weight: 700, color: '#ff3a4e', align: 'r' }); mono(c, 'MATCH 100% / SELF', -62, -17, { size: 14, color: '#ff8c98', align: 'r' }); }, { gain: 1.15 });
    if (kn < 1) rail(g, t, R2, { part: 2, y: 420 * kn, a: 1 - kn });
    g.shake([[87.29, 14, .2], [87.59, 9, .12], [87.88, 9, .12], [SAME, 62, .34], [88.33, 13, .16, 1.57]]); g.flash(SAME, .30, .07, '#e3122a', 2);
    P.zoom = zm;
    const w = inv(88.585, 88.66, t); if (w > 0) { P.rad = 0; P.x -= 2100 * w * w * w; P.bx = 760 * w; }
  }
};

// ============================== G6 举枪 ==============================
const F6 = [['W11', 88.66], ['W25', 88.81], ['W12', 88.86], ['W26', 89.01], ['W13', 89.16]], RF = 89.16, HE = 88.86;
const G6 = {
  id: 'G6', t0: 88.66, t1: 89.66, art: [...F6.map(f => f[0]), 'P03'],
  render(g, t) {
    const P = g.post, u = t - 88.66, [id] = pick(t, F6), pk = kick(t, RF, .5, 1.7), on = t >= HE, warm = t >= RF; P.lb = LB; P.vig = .26; P.bloom = .6;
    g.gen('vec2 p=P;float n=fbm(p*.0032+4.)-.5,f=vn(p*.6)-.5;float L=exp(-pow(length((p-vec2(700.,-60.))*vec2(.62,1.))/760.,2.));vec3 c=vec3(.040,.049,.056)+vec3(.30,.36,.385)*L*(.8+.7*n);c*=1.+f*.09;c+=vec3(.95,.46,.52)*uW*exp(-length(p-vec2(1230.,330.))/760.)*.62;o=vec4(c,1.);', { uW: pk }, 'none');
    vsmoke(g, { px: 2100, stretch: [1.4, .9], seed: 3, move: [u * 120, 0], light: warm ? [1230, 330] : [640, 20], reach: 1300, lk: 1.0, c1: warm ? [.8 + .2 * pk, .84 - .22 * pk, .86 - .2 * pk] : '#c9d6db', thr: .42, a: .72, shape: 's=.04;' });
    const z = 1 + .045 * u + .026 * out(t, HE, .12) + .038 * out(t, RF, .13), cam = { cx: 480, cy: 460, z };
    g.cam2(cam, () => {
      // 贴腮眼位背后那圈极淡的镜筒刻度
      g.ink(c => { const X = 486, Y = 432, a = .5 * tw(t, 88.72, 88.95); c.globalAlpha = a; ui.ring(c, X, Y, 368, 1.2, '#8fb3ba'); ui.ring(c, X, Y, 330, .8, '#6f8f96'); ui.ticks(c, X, Y, 366, { n: 120, major: 10, s: 9, l: 22, col: '#9fc3ca', a0: u * .35, w: 1.2 }); arc(c, '4 — 8 — 12 — 16 — 24', X, Y, 384, -1.0 + u * .35, { size: 13, color: '#9fc3ca', track: .5 }); c.globalAlpha = a * .7; ui.ln(c, X + 330, Y, X + 420, Y, 1.4, C.cyan); });
      const s = .745, x0 = -70, y0 = -26, wr = warm ? pk : 0;
      g.art(id, { x: x0, y: y0, pin: [0, 0], s, exp: 1.02, con: 1.06, rim: { c: '#e4f5f9', w: 12, k: 1.2, dir: [-.25, -1] }, rim2: { c: warm ? '#ff9db0' : '#8fc4ce', w: warm ? 20 : 9, k: warm ? .55 + 1.6 * wr : .4, dir: [1, -.35] }, fx: RETOUCH, u: { uRt: [id === 'W12' ? 900 : id === 'W26' ? 930 : id === 'W13' ? 963 : 0, id === 'W25' ? 1 : 0, id === 'W12' ? 1 : 0, id === 'W13' ? 1 : 0], tB: getArt('W26').tex, ...keyU(id === 'W13' ? [.514, .541, .565] : [.506, .537, .561], id === 'W13' ? [NK, NK, [100, 700, 286, 1042]] : id === 'W12' || id === 'W26' ? [NK, NK, [116, 672, 292, 936]] : [], 0, id === 'W13' ? [1e4, 0] : [654.6, .542]) }, grad: { p: [0, 520, 0, 1000], a: [1, 1, 1], b: [.42, .47, .51], k: 1 } });
      // 物镜星闪
      const st = kick(t, RF, .42, 1.5); if (st > 0) g.ink(c => { const X = x0 + 1155 * s, Y = y0 + 612 * s, r = 250 * (.35 + .65 * st); star4(c, X, Y, r, 0, '#eafcff', .05); star4(c, X, Y, r * .4, TAU / 8, '#bff4fa', .09); ui.dot(c, X, Y, 9 * st + 2, '#fff'); }, { blend: 'add', gain: 2.2 });
    });
    // 前景虚化横漂烟带
    vsmoke(g, { px: 2700, stretch: [2.2, .7], seed: 15, move: [u * 620, 0], light: [640, -80], reach: 1400, lk: .7, thr: .46, soft: .8, ero: .03, k: 2.2, shape: 's=(p.y-900.)/300.;', a: .9 });
    skill(g, t, { on, warm, pk });
    // 暖粉光环自心槽扫遍全画
    if (warm && t < RF + .62) { const r = 2300 * E.outCubic((t - RF) / .62), f = 1 - (t - RF) / .62; g.gen('float l=length(P-uR.xy)-uR.z;float w=30.+uR.z*.05;float a=exp(-pow(l/w,2.))*.75+exp(-abs(l)/2.4)*1.1+exp(-abs(l+w*1.7)/1.6)*.5;a+=S(0.,-w*9.,l)*S(-w*16.,-w*3.,l)*.10;o=vec4(vec3(1.,.50,.58)*a*uR.w,0.);', { uR: [HS[0], HS[1], r, f * 1.15] }, 'add'); }
    g.shake([[HE, 8, .12], [RF, 34, .32]]); g.flash(RF, .58, .15, '#ffb3bf', 2.2);
    const w = 1 - out(t, 88.66, .16); if (w > .004) { P.x += 1000 * w; P.bx = 700 * w; }
  }
};
/** 举枪五帧的贴片痕迹：瞄准镜上方的灰边沿镜筒真实上缘擦净并补回受光线；袖口与枪托后的方块融进暗部；W12 被脖颈盖掉半截的目镜从同位的 W26 补回；马尾与枪托之间的残底抠透。
 *  uRt.x=镜筒左界（0=不处理），uRt.y=1 为 W25，uRt.z=1 为 W12，uRt.w=1 为 W13（顺带抹掉失去依附的一根断发） */
const RETOUCH = `if(uRt.z>.5&&px.x>594.&&px.x<792.&&px.y>556.&&px.y<638.){float T=px.x<627.?563.+(627.-px.x)*(627.-px.x)*.11:px.x<704.?563.+(px.x-627.)*.07:px.x<738.?566.5:px.x<748.?566.5+(px.x-738.)*1.25:px.x<768.?579.5:577.,L=613.+13.*pow(abs(px.y-598.)/33.,3.),B=px.x<706.?629.:px.x<738.?632.:max(622.5,632.-(px.x-738.));
 float m=S(T-.8,T+.8,px.y)*S(L-.8,L+.8,px.x)*S(789.,786.,px.x)*S(B+.8,B-.8,px.y);m=max(m,S(597.,599.,px.x)*S(616.,613.,px.x)*S(590.,593.,px.y)*S(634.,631.,px.y));if(m>0.){vec2 v=uv;${GRAFT}}}
 if(uRt.x>0.){float T=px.x<936.?579.5:px.x<981.?588.5:max(570.,588.5-18.5*(px.x-981.)/75.),w=S(uRt.x,uRt.x+2.,px.x)*S(1088.,1081.,px.x);a*=1.-w*S(T+.8,T-.8,px.y)*S(545.,552.,px.y);float e=sat(1.-(px.y-T)/9.)*step(T-1.,px.y);c+=vec3(.86,.94,.97)*e*e*w*.85;
 vec2 q=(px-vec2(215.,1062.))/vec2(96.,92.);q*=q;c*=1.-.72*exp(-dot(q*q,vec2(1.)));}
 if(uRt.y>0.){float L=195.-(px.y-745.)*.39,R=252.-(px.y-745.)*.55;a*=1.-S(L-3.,L+3.,px.x)*S(R+3.,R-3.,px.x)*S(736.,752.,px.y)*S(886.,866.,px.y);
 a*=1.-S(0.,2.,px.x-958.-(px.y-701.)*.34)*S(1064.,1058.,px.x)*S(764.,770.,px.y)*S(799.,797.,px.y);c*=1.-.7*S(915.,930.,px.x)*S(996.,988.,px.x)*S(770.,773.,px.y)*S(784.,780.,px.y);
 c*=1.-.76*exp(-pow((px.y-759.)/24.,2.))*S(366.,394.,px.x)*S(608.,592.,px.x);c*=1.-.70*S(25.,15.,length(px-vec2(845.,783.)));}
 a*=1.-uRt.w*S(196.,182.,px.x)*S(806.,772.,px.y);
 ${KEY_FX}`;
const HS = [1290, 312], RW = 460;
/** 战术技能界面：页眉状态字 / 心形槽 / 两行技能名 / 分段充能条 */
let fitR = 0;
function skill(g, t, { on, warm, pk }) {
  const ch = warm ? 1 : on ? lerp(.12, .72, E.outCubic(inv(HE, RF - .01, t))) : .08 * inv(88.66, 88.8, t), col = warm ? C.pink : on ? '#dff6fa' : '#75838b', hr = 100, beat = 1 + .10 * kick(t, HE, .14) + .22 * kick(t, RF, .2);
  g.ink(c => {
    const a = tw(t, 88.68, 88.80); c.globalAlpha = a; ui.ln(c, 1182, 168, 1182 + 700 * a, 168, 1.4, '#7f8d95'); ui.corners(c, HS[0] - hr - 8, HS[1] - hr - 8, hr * 2 + 16, hr * 2 + 16, 24, warm ? 3 : 2, col); c.globalAlpha = a * .55; c.strokeStyle = '#7f8d95'; c.lineWidth = 1; c.strokeRect(HS[0] - hr, HS[1] - hr, hr * 2, hr * 2); ui.crossGrid(c, HS[0] - hr + 30, HS[1] - hr + 30, HS[0] + hr, HS[1] + hr, 41, 3, 1, '#56636b');
    const f = Math.max(kick(t, HE, .22), 0); if (f > 0) { c.globalAlpha = f; c.strokeStyle = '#fff'; c.lineWidth = 5; const o = 9 + 17 * (1 - f); c.strokeRect(HS[0] - hr - o, HS[1] - hr - o, (hr + o) * 2, (hr + o) * 2); }
    c.globalAlpha = a; mono(c, 'SKILL 04', 1184, 158, { size: 13, color: '#8b979e' }); mono(c, `${String(Math.round(ch * 100)).padStart(3, '0')}%`, 1882, 158, { size: 22, weight: 700, align: 'r', color: col }); mono(c, warm ? 'ARMED' : on ? 'CHARGING' : 'STANDBY', 1800, 157, { size: 13, align: 'r', color: warm ? C.pink : '#8b979e' });
    // 充能条
    const N = 28, bw = 700 / N; for (let i = 0; i < N; i++) { const q = (i + .5) / N <= ch, y = 458; c.globalAlpha = a * (q ? 1 : .28); c.fillStyle = q ? col : '#3a464d'; c.fillRect(1182 + i * bw, y, bw - 5, 22); } c.globalAlpha = a * .8; ui.ruler(c, { x: 1182, y: 488, len: 700, step: bw, major: 14, mid: 0, s: 5, l: 11, col: '#6b7780' });
  }, { gain: 1 + .5 * pk });
  if (warm) g.gen('float l=length(P-uH.xy);o=vec4(vec3(1.,.36,.48)*(exp(-pow(l/150.,2.))*.42+exp(-l/300.)*.24)*uH.z,0.);', { uH: [HS[0], HS[1], .34 + .9 * pk] }, 'add');
  const sc = 168 / 856; g.art('P03', { x: HS[0], y: HS[1] + 4, pin: [780, 785], s: sc * beat, sat: warm ? 1.5 : 0, gam: warm ? 1.35 : 1, exp: on ? (warm ? .96 + .5 * pk : .86 + .5 * kick(t, HE, .25)) : .32, con: warm ? 1.1 : 1.2, mul: warm ? '#ffc9d3' : '#ffffff', a: on ? 1 : .6, rim: { c: warm ? '#ffb7c4' : '#eafcff', w: 14, k: on ? .6 : .5, dir: [-.6, -.8] } });
  g.ink(c => {
    const o = { x: 1420, sx: .80, track: -.012, life: .28, color: warm ? '#ffeef1' : C.white }; fitR ||= 100 * RW / lay(spell([['REINFORCE’S', 0]]), { size: 100, sx: .76, track: -.012 }).W;
    say(c, t, 'NOW', 88.66, { ...o, y: 232, size: 92 }); say(c, t, 'HEART', HE, { ...o, y: 322, size: 116 }); say(c, t, 'REINFORCE’S', RF, { ...o, y: 410, size: fitR, sx: .76, color: '#ffc4ce', boxColor: '#ffb0bd' });
    if (warm) { const k = inv(RF, RF + .2, t); c.globalAlpha = 1 - k; const X = lerp(1160, 1900, E.outCubic(k)), gr = c.createLinearGradient(X - 260, 0, X, 0); gr.addColorStop(0, 'rgba(255,150,170,0)'); gr.addColorStop(1, '#ffdfe5'); c.fillStyle = gr; c.fillRect(X - 260, 452, 260, 34); }
  }, { gain: 1 + .35 * pk });
}

// ============================== G7 / G8 共用：高处俯瞰包点光池的那一枪 ==============================
const PERCH = [-2.6, 8.2, 15.2], HEAD = [0, 1.46, 0], DIST = Math.hypot(PERCH[0] - HEAD[0], PERCH[1] - HEAD[1], PERCH[2] - HEAD[2]), ART_M = 2180;
const Z7 = { on: 90.10, t: [90.34, 90.52, 90.76], s: [.160, .345, .585, .92], m: [4, 8, 12, 16] }, HOLD = 91.94, STILL = 92.04, KILL = 92.66, DROP = 93.30, SHOT = 93.70, DARK = 93.74;
const magOf = t => stairs(t, Z7.t, Z7.m, .13) + .4 * E.sine(inv(91.3, 93.3, t)), breath = t => E.ioCubic(inv(90.84, 91.24, t)) * (1 - E.outCubic(inv(HOLD, STILL, t)));
/** 屏息后镜内的时间变慢：烟尘与火光走这条时间 */
const slow = t => t < HOLD ? t : HOLD + (t - HOLD) * .16 + .10 * (1 - Math.exp(-(t - HOLD) * 9));
/** 顶灯光柱：uA 灯位→光池中心（像素），uB 池半径 x/y、强度、1=只画人前薄薄一层；柱内有缓慢下沉的尘 */
const SHAFT = `float v=(P.y-uA.y)/(uA.w-uA.y);if(v<=.02){o=vec4(0.);return;}float w=uB.x*v,q=(P.x-mix(uA.x,uA.z,v))/w;vec2 d=(P-uA.zw)/uB.xy;float r=length(d),lo=step(uA.w,P.y),m=mix(S(1.,.86,abs(q)),S(1.,.86,r)*sqrt(max(0.,1.-r*r)/max(1.-d.x*d.x,1e-3)),lo);if(m<=0.){o=vec4(0.);return;}
 float n=fbm(vec2(q*1.7+3.,v*2.6-uS*.5))*.9+.56,st=.93+.14*vn(vec2(q*11.,v*1.1)),I=m*(.22+.78*pow(max(0.,1.-q*q),.8))*n*st*mix(2.1,.70,sat((v-.45)/.55));o=vec4(vec3(.66,.80,.85)*I*uB.z*mix(1.,S(.35,1.,v),uB.w),0.);`;
/** 镜内世界：包点光池 + 仰望的她。sc 立绘倍率，off 尚未对正的偏移，fx {warm, cold} 战火明暗，id 差分 */
function lensWorld(g, t, { sc, off = [0, 0], id = 'M20', fire = [0, 0], far = 0 }) {
  const b = breath(t), w = sway(t, b, 16), ox = off[0] + w.x, oy = off[1] + w.y, f = ART_M * sc * DIST, fov = 2 * Math.atan(540 / f) * 180 / Math.PI, cam = makeCam(PERCH, HEAD, fov, 0, .5), S = site(g), nr = inv(Z7.s[1], Z7.s[3], sc);
  // 相机主点对准头部；画面偏移用二维平移完成，近距时背景自然虚化
  g.save(); g.translate(ox, oy); g.save(); g.translate(-ox * .25, -oy * .25);
  const rt = g.toTex(() => S.render(cam, { top: far ? 420 : 620, hemi: lerp(.07, .16, nr), key: lerp(16, 60, nr), back: far ? .22 : 0, envk: .4, dof: { f: DIST, a: 74 + 36 * sc, max: 11 + 15 * sc }, exp: 1.02 })); g.tex(rt.texture, { x: 960, y: 540, s: 1.10 }); g.free(rt); g.restore();
  g.gen('float d=length((P-uL.xy)*vec2(1.,1.25))/uL.z;o=vec4(vec3(.17,.205,.222)*S(1.15,.1,d)*uL.w,0.);', { uL: [960 + ox, 640 + oy, 760 * Math.max(.45, sc), nr] }, 'add');
  // 同一根光柱：推得越近越退成均匀的底光
  const p0 = project(cam, [0, 0, 0]), p1 = project(cam, HEAD), pt = project(cam, [0, 9.4, .5]), pc = project(cam, [0, 0, .5]), W = ART_M * sc * (far ? 1.2 : .74); g.gen(SHAFT, { uA: [pt[0] + ox, pt[1] + oy, pc[0] + ox, pc[1] + oy], uB: [W, W * .42, lerp(far ? .34 : .29, .10, nr), 0], uS: t - 89.66 }, 'add');
  if (far) { const k = (p0[1] - p1[1]) / 1530; g.ink(c => { c.filter = 'blur(9px)'; c.fillStyle = 'rgba(0,0,0,.8)'; c.beginPath(); c.ellipse(p0[0], p0[1] - 6, 250 * k, 62 * k, 0, 0, TAU); c.fill(); }); g.art('W10', { x: p0[0], y: p0[1], pin: [730, 1790], s: k, exp: .74, con: 1.12, rim: { c: '#f2fbfe', w: 10, k: 1.5, dir: [.1, -1] } }); g.restore(); return; }
  const M = [778, 566], y1 = 540 + (1768 - M[1]) * sc;
  g.art(id, { x: 960, y: 540, pin: M, s: sc, rot: w.r, con: 1.08, exp: 1.02, fade: [0, 0, 0, .16], rim: { c: '#e9f8fb', w: 13 * Math.max(.6, sc), k: .8, dir: [-.2, -1] }, grad: { p: [0, 540 + 200 * sc + oy, 0, y1 + oy], a: [1, 1, 1], b: [.10, .12, .13], k: 1 }, fx: 'float hl=luma(c);c*=mix(1.,.80/max(hl,.01),S(.66,1.05,hl)*.85);float fl=S(-.35,.9,dot((px-vec2(778.,620.))/900.,vec2(.86,.32)));c*=1.+uFire.x*vec3(.55,.20,.02)*(.25+.95*fl)-uFire.y*vec3(.34,.27,.22);', u: { uFire: [fire[0], fire[1]] } });
  g.restore();
}
/** 战火在脸上的明暗：不规则起伏 + 两次爆闪；屏息后随镜内时间一起变慢 */
const BLASTS = [91.58, 92.30]; const fireOf = t => { const q = slow(t), n = n1(q * 5.3, 71) * .5 + .5, m = n1(q * 9.7, 72) * .5 + .5, bl = kicks(t, BLASTS, .34, 1.8); return [clamp(.10 + .42 * n * n * (.5 + m) + .70 * bl), clamp(.30 * (1 - n) + .15 * (1 - m)) * (1 - bl)]; };
const AVOID = [[-138, -66, 92], [142, -66, 92]], COL = 474;
/** 镜圈左缘在 y 高度处的 x */
const rimX = y => 960 - Math.sqrt(Math.max(0, 452 * 452 - (y - 540) * (y - 540)));

// ============================== G7 开镜 ==============================
const G7W = [['UP', 89.66, 60, 212, 0], ['TO', 90.10, 60, 212, 0], ['END', 90.34, 138, 372, 8], ['THIS', 90.52, 138, 532, 12], ['GAME', 90.76, 138, 692, 16]];
const G7 = {
  id: 'G7', t0: 89.66, t1: 91.28, art: ['M20', 'W10'],
  init(g) { site(g); rifle(g); },
  render(g, t) {
    // q：枪身从“抬起瞄着她”移到“眼睛贴上目镜”；镜圈始终就是枪上那只目镜，shut 是镜外压黑
    const P = g.post, u = t - 89.66, q = E.ioCubic(inv(Z7.on - .11, Z7.on + .07, t)), shut = E.sine(inv(.62, .995, q)), S = site(g), R = rifle(g); P.lb = LB; P.vig = lerp(.34, .08, shut); P.bloom = .55;
    let eye = [960, 540, 452];
    if (q < 1) {   // 镜外：黑厂房里只剩一根光柱，她是柱底一道小小的逆光剪影
      const cam = makeCam(PERCH, [1.42, 1.06, 0], 32.5 * (1 - .05 * E.outCubic(inv(89.66, 90.2, t)))), p0 = project(cam, [0, 0, 0]), p1 = project(cam, HEAD), pc = project(cam, [0, 0, .5]), pr = project(cam, [1.76, 0, .5]), pn = project(cam, [0, 0, 2.26]), pt = project(cam, [0, 9.4, .5]), rx = pr[0] - pc[0], ry = pn[1] - pc[1];
      // 抬枪：自右下提起，枪口咬住光池；随后目镜贴向眼睛
      const a = E.outQuint(inv(89.64, 89.99, t)), sy = Math.sin(t * 5.2) * .0016, mix = (A, B, C_) => A.map((v, i) => lerp(lerp(v, B[i], a), C_[i], q)), tgt = [lerp(p1[0] + 240 * (1 - a), 960, q), lerp(p1[1] + 420 * (1 - a), 548.3, q)], ps = R.pose(mix([.46, -.60, -.10], [.142, -.160 + sy, -.42], [0, -.078, -.2729]), tgt, .10 * (1 - a) * -1);
      eye = [ps.eye[0], ps.eye[1], ps.eye[2] * 1.195];
      if (shut < 1) {
        S.render(cam, { top: 430, hemi: .075, key: 34, back: .24, envk: .3, dof: { f: 5.2, a: 4.6, max: 3.4 }, ao: { r: .5, k: 1.4 }, exp: 1.0, fog: { c: [.010, .014, .017], d: .010 } });
        const beam = (kk, f) => g.gen(SHAFT, { uA: [pt[0], pt[1], pc[0], pc[1]], uB: [rx, ry, kk, f], uS: u }, 'add'), s = (p0[1] - p1[1]) / 1530;
        beam(.46, 0);
        g.ink(c => { c.filter = 'blur(4px)'; c.fillStyle = 'rgba(0,0,0,.9)'; c.beginPath(); c.ellipse(p0[0] + 5, p0[1] + 7, 34, 15, .1, 0, TAU); c.fill(); });
        g.art('W10', { x: p0[0], y: p0[1], pin: [730, 1790], s, lod: 2.0, con: 1.25, exp: .52, sat: .75, rim: { c: '#f4fcff', w: 2.6, k: 1.25, dir: [.15, -1] } });
        beam(.13, 1);
        R.render({ exp: 1.1, dof: { f: .80, a: 5, max: 9 } });
        const ln = tw(t, 89.86, 90.0) * (1 - clamp(q * 3)); if (ln > 0) g.ink(c => { const [mx, my, mr] = ps.mouth, L = Math.hypot(p1[0] - mx, p1[1] - my), dx = (p1[0] - mx) / L, dy = (p1[1] - my) / L, x0 = mx + dx * mr * 1.02, y0 = my + dy * mr * 1.02, le = lerp(mr, L - 27, ln); c.globalAlpha = .95; c.setLineDash([16, 8, 3, 8]); c.lineDashOffset = -u * 160; ui.ln(c, x0, y0, mx + dx * le, my + dy * le, 1.8, C.cyan); c.setLineDash([]); ui.dot(c, x0, y0, 3.4, C.cyan); const z = 1 + .7 * (1 - tw(t, 89.96, 90.07)); if (ln > .9) { ui.ring(c, p1[0], p1[1], 27 * z, 1.8, C.cyan); ui.cross(c, p1[0], p1[1], 44 * z, 14 * z, 1.6, C.cyan); mono(c, '17.4 M', mx + dx * L * .46 + 6, my + dy * L * .46 - 16, { size: 16, weight: 700, color: C.cyan }); } }, { gain: 1.4 });
      }
      g.fill('#000', shut);
    } else g.fill('#000');
    if (q > .1) {
      const e = eye, n = idx(t, Z7.t), T = n >= 0 ? Z7.t[n] : -9, hit = kick(t, T, .20, 1.6), sc = stairs(t, Z7.t, Z7.s, .11, E.outExpo) * (1 + .035 * E.outCubic(inv(T, T + .5, t))) / (1.035), blur = Math.max(15 * (1 - E.ioCubic(inv(90.14, 90.33, t))) * (n < 0 ? 1 : 0) + (n < 0 ? 5 : 0), 24 * kick(t, T, .105, 1.2)), pan = kf(t, [[90.10, [-250, -250]], [90.34, [-130, -120], E.sine], [90.40, [-62, 30], E.outCubic], [90.52, [-58, 28]], [90.62, [-26, 12], E.outCubic], [90.76, [-24, 11]], [90.88, [0, 0], E.outCubic]]), dim = clamp((t - Z7.on + .02) / .11);
      scope(g, t, { cx: e[0], cy: e[1] + 9 * hit, r: e[2] * (1 - .012 * hit), blur, black: shut, gain: lerp(.18, 1, dim), arc: hit * 1.15, draw: 0, cross: tw(t, 90.16, 90.30), avoid: AVOID, mag: magOf(t), ringHot: hit, ui: tw(t, 90.20, 90.32), eye: [.24 * (1 - q), .18 * (1 - q)], coat: 1, ret: { dotR: 0, tree: 0 } }, () => { g.fill('#0b0f12'); lensWorld(g, t, { sc, far: t < Z7.t[0] + .034, off: pan, fire: fireOf(t).map(v => v * E.sine(inv(90.8, 91.25, t))) }); });
    }
    // 左侧黑边：当句后五个词，正在推进的一档亮白并伸线指镜框
    g.ink(c => {
      const cur = idx(t, G7W.map(q => q[1])), ux = COL - 98; for (const [i, [w, T, sz, y, mg]] of G7W.entries()) {
        const act = i === cur, col = act ? C.white : i < cur ? '#66727a' : C.white, x = i === 0 ? ux : COL; say(c, t, w, T, { x, y, size: sz, sx: .80, track: i < 2 ? .02 : -.02, align: 'r', color: col, life: .26 });
        if (mg && t >= T) { const a = tw(t, T, T + .1), wL = x - lay(spell([[w, 0]]), { size: sz, sx: .8, track: -.02 }).W; mono(c, `×${mg}`, wL - 16, y + sz * .36, { size: 19, weight: 700, align: 'r', color: act ? C.cyan : '#66727a', a }); if (act) { const X1 = rimX(y); c.globalAlpha = a; ui.ln(c, COL + 10, y, lerp(COL + 10, X1 - 3, a), y, 1.8, C.cyan); ui.dot(c, lerp(COL + 10, X1 - 3, a), y, 4, C.cyan); c.globalAlpha = 1; } else { c.globalAlpha = .5; ui.ln(c, wL - 60, y + sz * .5, COL, y + sz * .5, 1, '#3c474e'); c.globalAlpha = 1; } }
      }
    });
    g.shake([[89.66, 6, .2, 1.57], [90.10, 9, .14], ...Z7.t.map((T, i) => [T, 5 + i * 3, .12, 1.57])]);
  }
};

// ============================== G8 屏息长镜 ==============================
const TEAR = [955, 656];
/** MP5 扁平图标 */
const mp5 = (c, x, y, s, col) => { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; const R = (a, b, w, h) => c.fillRect(a, b, w, h), Q = p => { c.beginPath(); p.forEach(([u, v], i) => i ? c.lineTo(u, v) : c.moveTo(u, v)); c.closePath(); c.fill(); }; R(22, 8, 74, 15); Q([[22, 8], [22, 23], [2, 27], [2, 20], [16, 14]]); R(0, 14, 4, 22); R(96, 11, 26, 8); R(120, 7, 5, 12); R(125, 12, 17, 4); Q([[40, 23], [53, 23], [49, 42], [37, 42]]); Q([[66, 23], [79, 23], [83, 38], [92, 54], [81, 58], [71, 41]]); R(30, 2, 9, 6); R(84, 3, 8, 6); R(100, 19, 18, 6); c.restore(); };
const G8 = {
  id: 'G8', t0: 91.28, t1: 93.86, art: ['M20', 'W14'],
  init(g) { site(g); },
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .08; P.bloom = .55; g.fill('#000'); if (t >= DARK) { P.bloom = 0; P.grain = 0; return; }
    const held = t >= HOLD, lock = tw(t, KILL + .03, KILL + .09), kf_ = kick(t, KILL, .16, 1.4), hb = kick(t, DROP, .26, 1.8) + .55 * kick(t, DROP + .18, .22, 1.8), id = t >= DROP ? 'W14' : 'M20', q = slow(t), fr = fireOf(t), bl = BLASTS.find(b => t >= b && t < b + .34);
    const tight = tw(t, HOLD, STILL, E.outExpo), box = { k: tw(t, 91.36, 91.50, E.lin), w: lerp(lerp(452, 428, E.sine(inv(91.4, HOLD, t))), 398, tight), h: lerp(lerp(524, 498, E.sine(inv(91.4, HOLD, t))), 462, tight), shut: tw(t, KILL + .02, KILL + .13, E.outExpo), tag: t >= KILL + .1 ? 'LOCKED' : '' };
    scope(g, t, { jolt: t >= SHOT - .001 ? recoil(t, SHOT) : null, draw: E.outCubic(inv(91.30, 91.62, t)) * 1.02, avoid: AVOID, mag: magOf(t), lock, flash: kf_, box, range: { dx: -376, dy: 164, w: 142, h: 46, k: tw(t, 91.42, 91.54, E.lin), locked: held ? 1 : 0, val: 17.4, jit: 1.6 }, foot: ['DROP  -' + (held ? '1.84' : (1.84 + n1(Math.floor(t * 18), 3) * .3).toFixed(2)) + ' MIL', 'WIND  R ' + (held ? '0.30' : (.30 + n1(Math.floor(t * 14), 4) * .12).toFixed(2))], vig: .42 + .16 * tight + .16 * hb, sweep: bl ? [lerp(-1.25, 1.25, E.sine((t - bl) / .34)), 1] : null, ret: { tree: 1, dotR: 3.6 + 2.6 * kf_ }, vital: { x: 66, y: 876, w: COL - 66, h: 40, hold: STILL - .04, beats: [[DROP, .86], [DROP + .18, .5]] } }, () => {
      const sc = Z7.s[3] * (1 + .012 * E.sine(inv(91.3, 93.3, t)) + .016 * hb); g.fill('#0b0f12'); lensWorld(g, t, { sc, id, fire: fr });
      const w = sway(t, breath(t), 16);
      // 三缕微烟避开双眼，缓缓右飘；屏息后几乎悬停
      vsmoke(g, { px: 900, stretch: [2.6, .62], seed: 21, move: [q * 74, 0], light: [960 + 300 * fr[0], 120], reach: 900, lk: .95 + .6 * fr[0], thr: .50, soft: .42, k: 1.5, a: .62, step: 22, shape: 'float y1=262.+18.*sin(p.x*.006+1.),y2=706.+26.*sin(p.x*.005+2.),y3=836.+16.*sin(p.x*.007);vec3 b=vec3(p.y-y1,p.y-y2,p.y-y3)/vec3(46.,40.,44.);b=exp(-b*b);s=(max(b.x,max(b.y*.9,b.z))-.80)*.62;' });
      g.ink(c => { for (let i = 0; i < 46; i++) { const h = j => h2(i * 1.9 + 3, j * 7.7), x = 520 + ((h(1) * 900 + q * (16 + 40 * h(2))) % 900), y = 120 + 840 * h(3) + Math.sin(q * (.6 + h(4)) + h(5) * 9) * 16, r = .7 + 1.9 * h(6) ** 3, dx = x - 960, dy = y - 474; if (dx * dx / 48400 + dy * dy / 4900 < 1) continue; c.globalAlpha = (.16 + .5 * h(7)) * (.6 + .5 * fr[0]); ui.dot(c, x, y, r, '#dff0f4'); } }, { gain: 1.2 });
      // 泪珠上的冷白十字叠斜芒
      if (t >= DROP) { const s = sc, X = 960 + (TEAR[0] - 778) * s + w.x, Y = 540 + (TEAR[1] - 566) * s + w.y, k = Math.max(kick(t, DROP, .5, 1.3), .22 + .25 * hb); g.ink(c => { star4(c, X, Y, 118 * k + 14, 0, '#f4fdff', .040); star4(c, X, Y, 54 * k + 6, TAU / 8, '#c9f6fb', .055); ui.dot(c, X, Y, 2.5 + 4 * k, '#fff'); }, { blend: 'add', gain: 1.7 }); }
    });
    g.ink(c => {
      const o = { x: COL, align: 'r', life: .30 }, dm = T => t > T ? '#66727a' : C.white;
      const two = (ws, y, T1) => say(c, t, ws, { ...o, y, size: 54, sx: .84, track: .006, gap: .32, color: dm(T1) }), big = (w, T, y) => say(c, t, w, T, { ...o, y, size: 162, sx: .80, track: -.02, color: t > 92.62 ? '#a9b5bc' : C.white });
      two([['YOU’D', 91.30], ['BETTER', 91.47]], 206, 91.94); big('GIVE', 91.94, 322); big('UP', 92.04, 468); say(c, t, [['AND', 92.22], ['THROW', 92.36], ['YOUR', 92.52]], { ...o, y: 588, size: 46, sx: .80, track: .004, gap: .34, color: dm(93.2) });
      if (t >= DROP - .07) { const tr = -.02 + .14 * E.outCubic(inv(DROP + .08, SHOT, t)); say(c, t, 'AWAY', DROP, { ...o, y: 716, size: 138, sx: .74, track: tr, color: C.white }); }
      // 击杀栏
      const kb = out(t, KILL - .03, .13); if (t >= KILL - .03) { const X = lerp(1960, 1388, kb), Y = 170, wh = kick(t, KILL, .12, 1); c.fillStyle = 'rgba(15,20,24,.94)'; c.fillRect(X, Y, 540, 108); c.strokeStyle = '#46535b'; c.lineWidth = 1; c.strokeRect(X + .5, Y + .5, 540, 107); c.fillStyle = wh > .15 ? '#fff' : C.red; c.fillRect(X, Y, 12, 108); mp5(c, X + 34, Y + 29, .88, '#dfe7ea'); c.save(); c.translate(X - 1388, 0); say(c, t, 'MP5', KILL, { x: 1568, y: Y + 54, size: 86, sx: .80, track: -.02, color: C.white, life: .3 }); c.restore(); ui.dot(c, X + 361, Y + 54, 4.5, C.red); mono(c, 'DROPPED', X + 386, Y + 61, { size: 23, weight: 700, color: '#ff3a4e', track: .06 }); mono(c, '01 / 01', X + 386, Y + 83, { size: 12, color: '#7f8b93' }); }
    });
    g.shake([[KILL, 12, .16], [DROP, 5, .2, 1.57]]);
  }
};

export default [G1, G2, G3, G4, G5, G6, G7, G8];
