// 段 C 第一预副歌（36.26–45.86s）：两度厌恶对峙 → 抵颞击穿 → 外壳炸开。
// 方向贯穿：暗血红光束自右上劈到左下，甩镜、弹窗的冷白光带都沿同一条斜线；抵颞起一切向太阳穴/裂心收，再由裂心向外爆。
import { C, LB } from '../core/gfx.js';
import { tw, kick, E, clamp, lerp, inv, smooth, stairs, n1, rng, TAU, idx } from '../core/time.js';
import { lyric, layout, glyph, mono, font } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { slash, flashAt } from '../kit/fx.js';
import { ln, corners, cross, ruler, dot } from '../kit/ui.js';
import { popup, plate, POP, SCAR } from '../kit/popup.js';
import { temple, frameAt, at, CORE } from '../kit/temple.js';
import { web, BREAK, blackShards, breakLight } from '../kit/breakout.js';

const COLD = '#eef5f7', F = 1 / 60;

// ================================================================ C1 / C3 光束、红瞳、劈开的「厌」
const U = [-.6074, .7944], N = [.7944, .6074], BM = [1290, 540], HW = 150, ANG = Math.atan2(U[1], U[0]);
const mx = (x, m) => m ? 1920 - x : x, mv = (v, m) => m ? [-v[0], v[1]] : v;
/** 暗血红硬边斜光束 + 同一条中线上的细线。front 刃头沿束行程，taper 楔形段长，hw 半宽，line 细线透明度，hot 劈下瞬间的过曝 */
function beam(g, { mir = 0, front = 9e3, taper = 1, hw = HW, line: la = 0, hot = 0, edge = 1, a = 1, drift = 0 }) {
  g.gen(`uniform vec4 uA,uB; uniform vec2 uC; void main(){vec2 p=P;p.x=mix(p.x,1920.-p.x,uB.w);vec2 q=p-vec2(1290.,540.);float s=dot(q,vec2(-.6074,.7944)),v=dot(q,vec2(.7944,.6074));float sr=S(900.,-760.,s);
   float hw=uA.z*pow(sat((uA.x-s)/uA.y),.7);float body=S(.8,-.8,abs(v)-hw)*S(.4,1.4,hw);float st=vn(vec2(v*.15+9.,s*.0021))*.62+vn(vec2(v*.63,s*.0062+uC.x))*.38;
   vec3 c=mix(vec3(.205,.012,.034),vec3(.56,.030,.078),sr*sr*.62+sr*.30);c*=.80+.42*st;
   vec2 h=rot(.785)*vec2(s,v)/8.4;float r=mix(.10,.47,sr)*(.72+.56*st);float d=S(r+.10,r-.10,length(fract(h)-.5));c=mix(c*.86,c+vec3(.235,.012,.034),d);
   float e0=v+hw,e1=hw-v;c+=vec3(.95,.080,.165)*(exp(-e0*e0/3.4)+.30*exp(-max(e0,0.)/30.))*uC.y;c+=vec3(.52,.04,.09)*exp(-e1*e1/1.4)*uC.y;c*=1.-.30*S(60.,0.,e1);
   vec2 dc=floor(vec2(s+uC.x*90.,v)/2.6);c+=vec3(.9,.30,.36)*step(.9972,h21(dc))*.55*S(0.,.4,sr);
   c=mix(c,vec3(1.35,1.12,1.14),uB.z*exp(-v*v/(hw*hw*.16+2.)));
   float l=S(2.3,.9,abs(v))*S(780.,430.,abs(s))*uB.x;float al=max(body,l);c=mix(vec3(.64,.078,.165),c,body);o=vec4(c*al,al)*uA.w;}`,
    { uA: [front, taper, Math.max(.01, hw), a], uB: [la, 0, hot, mir ? 1 : 0], uC: [drift, edge] }, 'over', 'c.beam');
}
/** 深炭净底：头后一团极淡冷灰光，向四角沉下去 */
const coal = (g, x, y, k, r = 720) => g.gen('uniform vec4 uK; void main(){vec2 p=P;vec2 q=(p-uK.xy)*vec2(1.,1.12);float d=length(q)/uK.w;float n=fbm(p*.0019+7.);vec3 c=vec3(.0275,.0335,.0395)+vec3(.105,.130,.150)*exp(-d*d*1.9)*uK.z*(.72+.56*n);c*=1.+(vn(p*.42)-.5)*.13+(fbm(p*.014)-.5)*.22;o=vec4(c,1.);}', { uK: [x, y, k, r] }, 'none', 'c.coal');
/** 红瞳半身。lit 0 只剩瞳孔发亮 → 1 全亮；hot 过曝；rim 光束咬上来的边光；slice 光束扫过发丝的那一截染红 */
function girl(g, { mir = 0, x = 640, y = 408, s = .84, lit = 1, hot = 0, rim = 1, eye = 1, slice = 0, hw = HW }) {
  const X = mx(x, mir), d = mir ? -1 : 1, base = { pin: [870, 507], x: X, y, s, flip: !!mir };
  g.art('G02', { ...base, sat: 0, keep: 1, gam: 1.08, con: lerp(.9, 1.30, lit), exp: lerp(.052, 1.06, lit) + hot, grad: { p: [X + d * 330, 330, X - d * 520, 800], a: [1.06, 1.06, 1.06], b: [.34, .38, .42], k: lit }, rim: { c: [.60, .03, .085], w: 15, k: rim, dir: [d, -.12] }, rim2: { c: [1., .07, .15], w: 4, k: rim * .95, dir: [d, .05] }, fx: 'c-=(1.-S(600.,960.,px.x))*(uR1c*rimOf(uv,uR1)+uR2c*rimOf(uv,uR2));c=max(c,0.);c=mix(c,vec3(c.r,c.g*.50,c.b*.58),red);c=mix(c,vec3(.93,.045,.11),sat(red*2.4)*uHt);c.b=mix(c.b,min(c.b,c.g*1.05+.05),sat(red*4.));', u: { uHt: clamp(hot * 1.4) } });
  if (slice > 0) { const n = mv(N, mir), c0 = n[0] * mx(BM[0], mir) + n[1] * BM[1]; g.art('G02', { ...base, a: slice, sat: 0, gam: 1.05, con: 1.45, duo: ['#160207', '#f01a32'], duoA: 1, clip: { n, d: c0 - hw, f: 1 }, clip2: { n: [-n[0], -n[1]], d: -c0 - hw, f: 1 } }); }
  if (eye > 0) g.art('G02', { ...base, blend: 'add', gain: eye, fx: 'float ez=S(730.,752.,px.x)*S(1046.,1026.,px.x)*S(426.,442.,px.y)*S(588.,566.,px.y);float er=red*mix(.10,1.,ez)*S(.12,.42,l);c=mix(vec3(1.,.035,.085),vec3(1.,.20,.20),S(.46,.78,l)*ez);a*=er;' });
}
/** 「厌」：方框出字的同时被沿光束方向一刀劈成两半，反向错开再阻尼滑回，刀口冷光一闪即灭，钉上四角裁切标 */
function loathe(g, t, id, { mir = 0, x, y, size = 600, sx = .96, amp = 118 }) {
  const T = line(id).times[3], dt = t - T, u = mv(U, mir), n = mv(N, mir); if (dt < -.07) return; const q = dt - 2 * F, k = q < 0 ? 0 : amp * Math.exp(-q * 10.5), kerf = q < 0 ? 0 : lerp(4.4, 13, Math.exp(-q * 12)), c0 = n[0] * x + n[1] * y + 6;
  for (const sg of [1, -1]) g.ink(c => { c.translate(u[0] * k * sg, u[1] * k * sg); lyric(c, t, { id, from: 3, to: 4, x, y, size, weight: 900, sx, align: 'c', valign: 'mid', color: COLD, flash: 2 * F, life: .15, pop: .045, boxLw: 3 }); }, { clip: q < 0 ? undefined : { n: [n[0] * sg, n[1] * sg], d: c0 * sg + kerf / 2, f: 1.1 } });
  if (q >= 0) slash(g, { t0: T + 2 * F, a: [x - u[0] * 640, y - u[1] * 640], b: [x + u[0] * 640, y + u[1] * 640], dur: .045, hold: .02, fade: .17, w: 11, core: '#ffffff', edge: '#8fc9d4', gain: 1.5 });
  const pin = E.outExpo(inv(.10, .20, dt)); if (pin > 0) g.ink(c => { const w = size * sx * lerp(1.34, 1.045, pin), h = size * lerp(1.30, 1.03, pin); c.globalAlpha = pin; corners(c, x - w / 2, y - h / 2, w, h, 34, 3, COLD); c.globalAlpha = .55 * pin; ln(c, x - u[0] * size * .72, y - u[1] * size * .72, x - u[0] * size * .62, y - u[1] * size * .62, 1.2, COLD); ln(c, x + u[0] * size * .62, y + u[1] * size * .62, x + u[0] * size * .72, y + u[1] * size * .72, 1.2, COLD); });
}
/** 「呜呼、」竖排细字，随字画下竖基线 */
function sigh(c, t, id, x, y, { size = 88, side = -1 } = {}) {
  const cs = lyric(c, t, { id, from: 0, to: 3, x, y, size, weight: 200, dir: 'v', track: .05, color: '#e3ecef', life: .42, pop: .06 }), T = line(id).times; let y1 = y; cs.forEach((q, i) => { y1 = lerp(y1, q.y + q.h / 2, E.outExpo(inv(T[i] - .03, T[i] + .16, t))); }); if (t > T[0] - .03) { const X = x + side * size * .74; c.globalAlpha = .8; ln(c, X, y - 10, X, y1, 1.4, '#c4d2d8'); ln(c, X - 7, y - 10, X + 7, y - 10, 1.4); c.globalAlpha = 1; }
}
// 甩镜：C1 末与 C2 首共用一个位移函数，沿光束方向整整走过一幅
const WH = { ta: 37.215, tc: 37.31, D: 2250, tau: .022 };
const whip = t => t < WH.ta ? 0 : t < WH.tc ? .5 * Math.pow((t - WH.ta) / (WH.tc - WH.ta), 4.3) : 1 - .5 * Math.exp(-(t - WH.tc) / WH.tau);
const whipBlur = (g, t) => { const v = Math.min(620, (whip(t + .004) - whip(t - .004)) / .008 * WH.D * F * .8); if (v > 2) { g.post.bx = U[0] * v; g.post.by = U[1] * v; } };

function c1body(g, t) {
  const d = t - 36.51, on = d >= 0, lit = on ? 1 : .0, breathe = .62 + .22 * Math.sin((t - 36.26) * 21), inx = -520 * (1 - E.outExpo(inv(36.26, 36.47, t)));
  coal(g, 660 + inx * .4, 330, on ? 1 : .34); if (on) beam(g, { front: lerp(-820, 2100, E.outQuad(clamp(d / .055))), taper: lerp(1500, 1, E.outCubic(clamp(d / .085))), hot: .95 * Math.pow(1 - clamp(d / .085), 1.6), edge: 1 + 1.4 * kick(t, 36.51, .22), line: 0, drift: (t - 36.5) * .05 }); else beam(g, { hw: .01, front: -9e3, line: breathe });
  g.ink(c => { if (on) { c.globalAlpha = tw(t, 36.56, 36.8); c.save(); c.translate(...BM); c.rotate(ANG); ruler(c, { x: -820, y: -HW - 12, len: 1700, step: 14, major: 10, off: -(t - 36.5) * 6, s: 5, l: 13, side: -1, col: 'rgba(190,70,84,.75)' }); c.restore(); c.globalAlpha = 1; } sigh(c, t, 'c1', 1716, 208); });
  loathe(g, t, 'c1', { x: 1282, y: 546, size: 690 });
  girl(g, { x: 640 + inx, lit, hot: on ? 1.3 * Math.pow(1 - clamp(d / .06), 1.3) : 0, rim: on ? 1 + 1.2 * kick(t, 36.51, .3) : 0, eye: on ? .55 + 1.6 * kick(t, 36.51, .35) : 1.25 * E.outQuad(inv(36.27, 36.4, t)), slice: on ? 1 : 0, hw: HW * E.outCubic(clamp(d / .07)) });
  g.ink(c => { if (!on) return; const a = tw(t, 36.6, 36.9); mono(c, '∠ 52.6°', 1206, 934, { size: 13, color: '#b9636f', a }); mono(c, '36.51', 1294, 934, { size: 13, color: '#7f5058', a }); });
}
function C1(g, t) {
  g.post.lb = LB; const w = whip(t);
  if (w > 1e-3) { const rt = g.toTex(() => c1body(g, t)); plate(g, { x: (w - 1) * WH.D * U[0], y: (w - 1) * WH.D * U[1] }); beam(g, { a: clamp(1.15 - w * 1.5) }); g.tex(rt.texture, { x: 960 + w * WH.D * U[0], y: 540 + w * WH.D * U[1] }); g.free(rt); whipBlur(g, t); }
  else c1body(g, t);
  g.shake([[36.51, 17, .26, ANG], [36.813, 9, .16, ANG]], 3); Object.assign(g.post, { vig: .30, bloom: .5, thr: .96, zoom: lerp(1, 1.014, smooth(36.51, 37.3, t)), zc: [820, 470] });
}

// ================================================================ C2 冷漠弹窗，镜尾碾成横痕
const CR = 38.50;
/** 猩红横痕（C2 末瞬 → C3 初瞬同一条） */
const SY = 540 + POP.TX; const scar = (g, half, h, a = 1, hot = 0) => { if (a <= 0) return; g.gen('uniform vec4 uK; uniform float uH; void main(){vec2 q=P-vec2(960.,uK.y);float x=abs(q.x)/uK.x;float w=uK.z*sat((1.-x)*9.);float b=S(w+.8,w-.8,abs(q.y))*step(x,1.);float gl=exp(-abs(q.y)/(uK.z*2.2+6.))*S(1.08,.5,x)*.42;vec3 c=mix(vec3(.89,.07,.165),vec3(1.5,.92,.95),uH*exp(-q.y*q.y/(w*w*.3+1.)));o=vec4(c*b*uK.w+vec3(.89,.05,.13)*gl*uK.w*(.35+uH),b*uK.w);}', { uK: [half, SY, h, a], uH: hot }, 'over', 'c.scar'); };
function C2(g, t) {
  g.post.lb = LB; const w = whip(t), k = (w - 1) * WH.D, ox = k * U[0], oy = k * U[1], cr = inv(CR, CR + .125, t), hit = CR + .083, ck = E.outExpo(inv(hit, hit + .05, t)), j = t >= hit ? Math.exp(-(t - hit) * 16) : 0;
  plate(g, { x: ox, y: oy, slide: (t - 37.31) * 9, light: 1 - .25 * cr });
  if (w < .99) beam(g, { a: .9 * (1 - w) }); if (w < .99) g.ink(c => { c.fillStyle = '#0a0c0f'; c.fillRect(w * WH.D * U[0], w * WH.D * U[1], 1920, 1080); });
  const X0 = 960 + ox - POP.w / 2, X1 = X0 + POP.w, Y0 = 540 + oy - POP.h / 2, Y1 = Y0 + POP.h, op = tw(t, 37.325, 37.47, E.outQuint);
  g.ink(c => { c.globalAlpha = .9 * (1 - .62 * tw(t, 37.4, 37.9)); c.strokeStyle = '#6f8894'; c.lineWidth = 1; const L = E.outExpo(inv(37.32, 37.5, t)); for (const x of [X0, X1]) { ln(c, x, Y0 - 24, x, Y0 - 24 - 420 * L); ln(c, x, Y1 + 24, x, Y1 + 24 + 420 * L); } for (const y of [Y0, Y1]) { ln(c, X0 - 24, y, X0 - 24 - 620 * L, y); ln(c, X1 + 24, y, X1 + 24 + 620 * L, y); } });
  popup(g, t, { x: 960 + ox + 15 * j * Math.cos((t - hit) * 120), y: 540 + oy + 7 * j * Math.sin((t - hit) * 150), rot: .011 * j * Math.cos((t - hit) * 95), s: lerp(.90, 1, op) * (1 + .03 * j), a: clamp((t - 37.322) / .03), prog: .88 * inv(37.33, 38.50, t), crush: cr, crack: ck });
  const bite = E.outExpo(inv(CR + .118, CR + .16, t)); if (bite > 0) scar(g, lerp(SCAR, 800, bite), lerp(4.5, 6.5, bite), 1, .55 * bite);
  whipBlur(g, t); Object.assign(g.post, { vig: .14, grain: .038, bloom: .35, thr: 1.02, zoom: lerp(1, 1.02, smooth(37.4, 38.6, t)) + .03 * j });
}

// ================================================================ C3 镜像反劈、锁喉收边、竖排只进不退
const LB3 = 164;
function C3(g, t) {
  const hit = 38.86, d = t - hit, on = d >= 0, T = line('c4').times, lock = 40.872, lk = t >= lock, inx = -430 * (1 - E.outExpo(inv(38.66, 38.82, t))), sq = E.outExpo(inv(hit, hit + .07, t));
  g.post.lb = lerp(LB, LB3, sq); const nar = lerp(1, .56, smooth(39.6, lock, t)) * lerp(1, .10, E.outExpo(inv(lock, lock + .08, t))), hw = HW * nar;
  coal(g, 1920 - 660, 330, on ? 1 : .34); if (on) beam(g, { mir: 1, front: lerp(-820, 2100, E.outQuad(clamp(d / .055))), taper: lerp(1500, 1, E.outCubic(clamp(d / .085))), hot: Math.max(.95 * Math.pow(1 - clamp(d / .085), 1.6), .5 * kick(t, lock, .2)), hw, edge: 1 + 1.4 * kick(t, hit, .22) + (lk ? .8 : 0), drift: (t - 38.8) * .05 });
  g.ink(c => sigh(c, t, 'c3', 900, 222, { side: 1 })); loathe(g, t, 'c3', { mir: 1, x: 552, y: 544, size: 580 });
  girl(g, { mir: 1, x: 640 + inx, lit: on ? 1 : .06 * kick(t, 38.66, .2, 1), hot: on ? 1.3 * Math.pow(1 - clamp(d / .06), 1.3) : 0, rim: on ? 1 + 1.2 * kick(t, hit, .3) : 0, eye: on ? .55 + 1.6 * kick(t, hit, .35) + .9 * smooth(39.7, lock, t) : 1.2, slice: on ? 1 : 0, hw: hw * E.outCubic(clamp(d / .07)) });
  const sa = kick(t, 38.66, .17, 1.4); if (sa > 0) scar(g, lerp(960, 800, sa), 6.5 * sa, clamp(sa * 1.5), sa);
  g.ink(c => { // 最左一列：直角竖括号 + 只进不退的基线
    const x = 158, size = 70, y = 218, cs = lyric(c, t, { id: 'c4', x, y, size, weight: 600, dir: 'v', track: -.085, color: COLD, life: .36, pop: .05 }), a = tw(t, T[0] - .06, T[0] + .1); if (a <= 0) return; const e = cs[cs.length - 1], yb = e.y + e.h / 2, bl = 96; let y1 = y; cs.forEach((q, i) => { y1 = lerp(y1, q.y + q.h / 2, E.outExpo(inv(T[i] - .02, T[i] + .12, t))); }); y1 = lerp(y1, yb + 24, E.outExpo(inv(lock - .02, lock + .05, t)));
    c.globalAlpha = a; c.strokeStyle = COLD; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 4, y - 15); c.lineTo(x + 46, y - 15); c.lineTo(x + 46, y - 15 + 62 * a); c.stroke(); const b = E.outExpo(inv(T[9], T[9] + .1, t)); if (b > 0) { c.beginPath(); c.moveTo(x - 4, yb + 11); c.lineTo(x - 44, yb + 11); c.lineTo(x - 44, yb + 11 - 62 * b); c.stroke(); }
    ln(c, bl, y - 15, bl, y1, 1.6, '#b7c7ce'); for (let i = 0; i < 10; i++) if (t > T[i]) ln(c, bl - 7, cs[i].y, bl, cs[i].y, 1.2, '#8b9ca4'); if (!lk) { c.fillStyle = '#ffffff'; c.fillRect(bl - 2.5, y1 - 9, 5, 9); }
    if (lk) { const q = E.outExpo(inv(lock, lock + .07, t)); ln(c, bl - 20 * q, y1, bl + 20 * q, y1, 4, COLD); c.fillStyle = C.red; const r = lerp(26, 11, q); c.fillRect(x - r, yb + 34 - r, r * 2, r * 2); }
  });
  g.shake([[hit, 17, .26, Math.PI - ANG], [39.163, 9, .16, Math.PI - ANG], [lock, 7, .14, Math.PI / 2]], 5); Object.assign(g.post, { vig: .32, bloom: .5, thr: .96, zoom: lerp(1, 1.03, smooth(38.9, 41.1, t)), zc: [1290, 420] });
}

// ================================================================ C4 九帧其一：嵌套线框逐切收缩到太阳穴
const V4 = { x: 1290, y: 332, s: .715 }, K4 = [[41.06, 'S01'], [41.43, 'S02'], [41.80, 'S03'], [42.17, 'D06'], [42.54, 'S04']], T4 = K4.map(k => k[0]);
const ladder = (t, V, dur = .085) => { let v = V[0]; for (let i = 1; i < V.length; i++) if (t >= T4[i]) { const k = E.outExpo(inv(T4[i], T4[i] + dur, t)); v = Array.isArray(v) ? v.map((q, j) => lerp(q, V[i][j], k)) : lerp(v, V[i], k); } return v; };
const RO = [[96, 160, 1834, 920], [470, 156, 1760, 846], [770, 152, 1660, 700], [980, 146, 1580, 560], [980, 146, 1580, 560]], RM = [[560, 176, 1720, 860], [820, 172, 1610, 690], [1000, 170, 1530, 566], [1118, 184, 1462, 480], [1118, 184, 1462, 480]], RI = [[860, 204, 1590, 700], [1030, 214, 1500, 560], [1146, 232, 1424, 450], [1222, 274, 1358, 390], [1222, 274, 1358, 390]];
const S4CK = 'float sk=S(908.,884.,px.x)*S(330.,360.,px.y)*S(706.,664.,px.y);c=mix(c,min(c*5.2,vec3(1.35)),sk);';
const LITE = 'float yy=max(scr.y-60.,0.);float hL=uLt.y*(1.+yy*.00020);float eL=1.4+yy*.010;float lit=S(hL+eL,hL-eL,abs(scr.x-uLt.x));c*=mix(uDk,vec3(1.),lit);';
/** 品红并回猩红：原画里的粉紫与过曝红都归到同一支红 */
const CRIM = 'c.g*=1.-.42*red;float mg=max(0.,min(c.r,c.b)-c.g);c.b-=mg*.68;';
/** 冷白硬顶光柱（底材 + 光柱壁）。w 半宽 */
const toplight = (g, x, w, k) => g.gen('uniform vec4 uK; void main(){vec2 p=P;float yy=max(p.y-60.,0.);float h=uK.y*(1.+yy*.00020),e=1.4+yy*.010;float L=S(h+e,h-e,abs(p.x-uK.x));float n=fbm(p*.0021+3.);vec3 c=vec3(.024,.030,.036)+vec3(.018,.023,.028)*n;vec3 li=vec3(.215,.250,.276)*(.34+.66*exp(-yy*.0021))*(.74+.52*vn(vec2(p.x*.017+3.,p.y*.0009)));vec2 w=abs(fract(vec2((p.x-1016.)/274.,(p.y-128.)/412.)+.5)-.5)*vec2(274.,412.);w.y+=9.*step(300.,abs(p.y-540.));float sm=max(S(2.2,.8,w.x),S(2.2,.8,w.y)),sh=max(S(1.4,.4,abs(w.x-2.6)),S(1.4,.4,abs(w.y-2.6)));vec2 hp=abs(fract(vec2((p.x-1016.)/274.,(p.y-128.)/206.))-.5);vec2 hq=vec2((.5-hp.x)*274.-34.,(.5-hp.y)*206.-34.);float hl=S(6.5,5.,length(hq))*step(0.,hq.x+20.);li*=(1.-.62*sm-.55*hl)*(.86+.28*fbm(p*vec2(.011,.0042)));li+=vec3(.10,.12,.13)*sh*(1.-sm);c+=li*L*uK.z+vec3(.10,.12,.13)*L*exp(-max(h-abs(p.x-uK.x),0.)/7.)*uK.z*.8;vec2 dg=p/9.,di=floor(dg);vec2 dj=(h22(di+3.)-.5)*.7;c+=vec3(.42,.47,.50)*step(.972,h21(di+11.))*S(.13,.05,length(fract(dg)-.5-dj))*(.3+.7*h21(di+5.))*L*uK.z;c*=1.+(vn(p*.42)-.5)*.12;o=vec4(c,1.);}', { uK: [x, w, k, 0] }, 'none', 'c.top');
const box = (c, r, w, col, k = 1) => { c.strokeStyle = col; c.lineWidth = w; c.strokeRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); };
/** 竖排「その头…」：C4 左侧暗场 */
const VT = { x: 318, y: 178, size: 112 };
function star(g, x, y, len, k) { g.gen('uniform vec4 uS; void main(){vec2 q=P-uS.xy;float r=length(q);float h=exp(-abs(q.y)/1.5)*exp(-abs(q.x)/uS.z)+exp(-abs(q.x)/1.4)*exp(-abs(q.y)/(uS.z*.52));vec2 d=vec2(q.x+q.y,q.x-q.y)*.7071;h+=.45*(exp(-abs(d.y)/1.1)*exp(-abs(d.x)/(uS.z*.16))+exp(-abs(d.x)/1.1)*exp(-abs(d.y)/(uS.z*.16)));h+=1.6*exp(-r*r/70.)+.16*exp(-r/46.);o=vec4(vec3(.92,.98,1.)*h*uS.w,0.);}', { uS: [x, y, len, k] }, 'add', 'c.star'); }
const CR4 = [[676, 352], [640, 338], [612, 316], [560, 306], [522, 282], [470, 274]], CR4b = [[612, 316], [590, 288], [556, 270]];
function trail(c, pts, k, w) { let L = 0; const S = [0]; for (let i = 1; i < pts.length; i++) S.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const D = L * k; for (let i = 1; i < pts.length; i++) { if (S[i - 1] >= D) break; const q = clamp((D - S[i - 1]) / (S[i] - S[i - 1])); c.lineWidth = w * lerp(1, .35, S[i] / L); c.beginPath(); c.moveTo(...pts[i - 1]); c.lineTo(lerp(pts[i - 1][0], pts[i][0], q), lerp(pts[i - 1][1], pts[i][1], q)); c.stroke(); } }
function C4(g, t) {
  g.post.lb = LB; const { id, i } = frameAt(t, K4), wL = ladder(t, [470, 345, 240, 158, 158]), cx = ladder(t, [1236, 1240, 1250, 1262, 1262]), lk = t >= T4[3], hit = kick(t, T4[3], .16), shot = t - T4[4], freeze = shot > .1;
  toplight(g, cx, wL, 1 + .5 * kick(t, T4[i], .12) + (shot >= 0 ? .9 * kick(t, T4[4], .14) : 0));
  const dk = ladder(t, [.42, .36, .29, .23, .23]); temple(g, id, V4, { sat: .92, con: 1.10, fx: LITE + (id === 'S04' ? S4CK : '') + CRIM, u: { uLt: [cx, wL, 0, 0], uDk: [dk * .9, dk, dk * 1.12] }, grad: { p: [0, 150, 0, 960], a: [1.12, 1.12, 1.12], b: [.70, .74, .78] }, rim: { c: '#dbe8ee', w: 5, k: .55, dir: [.12, -1] }, exp: 1.10 + .5 * kick(t, T4[4], .1) });
  const ro = ladder(t, RO), rm = ladder(t, RM), ri = ladder(t, RI), ic = lk ? C.red : '#f4f9fb';
  g.ink(c => {
    c.globalAlpha = .26; for (const [a, b] of [[0, 1], [2, 1], [2, 3], [0, 3]]) ln(c, ro[a], ro[b], ri[a], ri[b], 1, '#a9c0ca'); c.globalAlpha = 1;
    box(c, ro, 1.7, 'rgba(236,244,247,.86)'); box(c, rm, 2, C.cyan); box(c, ri, lk ? lerp(3.2, 10, hit) : 2.4, ic); const X = (ri[0] + ri[2]) / 2, Y = (ri[1] + ri[3]) / 2, h = Math.min(ri[2] - ri[0], ri[3] - ri[1]) / 2;
    cross(c, X, Y, h * (lk ? 1.34 : .30), lk ? 13 : 9, lk ? 2.4 : 1.3, ic); const off = ro[0] * .7; ruler(c, { x: ro[0], y: ro[1], len: ro[2] - ro[0], step: 12, major: 5, mid: 99, off, s: 5, l: 11, side: 1, col: 'rgba(236,244,247,.55)' });
    mono(c, `${(Math.max(0, (ri[2] - ri[0] - 136) / 594 * 4.182)).toFixed(3)}`, ro[2] - 10, ro[1] + 30, { size: 13, color: lk ? '#ff4a58' : '#aebfc7', align: 'r' }); mono(c, `${Math.round(ri[2] - ri[0])} × ${Math.round(ri[3] - ri[1])}`, ro[2] - 10, ro[1] + 48, { size: 12, color: lk ? '#a8434e' : '#5fb9be', align: 'r' });
    // 左侧竖标尺：游标随线框逐切走向太阳穴的高度
    const yc = ladder(t, [812, 640, 470, 332, 332]); ruler(c, { x: 108, y: 168, len: 744, dir: 'v', step: 12, major: 10, off: 0, s: 7, l: 20, side: 1, col: 'rgba(170,190,199,.62)', label: n => String(n * 12).padStart(4, '0'), size: 11, lcol: '#6f828b' }); ln(c, 108, 168, 108, 912, 1.2, 'rgba(170,190,199,.62)'); c.fillStyle = lk ? C.red : COLD; c.beginPath(); c.moveTo(104, yc); c.lineTo(88, yc - 8); c.lineTo(88, yc + 8); c.closePath(); c.fill(); if (lk) { c.globalAlpha = .55; ln(c, 474, yc, ri[0] - 14, yc, 1.2, C.red); c.globalAlpha = 1; }
  });
  g.ink(c => {
    const cs = lyric(c, t, { id: 'c5', from: 0, to: 3, ...VT, weight: 900, dir: 'v', track: .05, color: COLD, sizes: i => i === 2 ? 2.15 : 1, life: .4, pop: .05 }), e = cs[2], T = line('c5').times[2];
    c.globalAlpha = .5; ln(c, VT.x, e.y + e.h / 2 + 26, VT.x, 912, 1.2, '#7f929b'); for (let q = 0; q < 6; q++) ln(c, VT.x - 8, 742 + q * 32, VT.x + 8, 742 + q * 32, 1.2); c.globalAlpha = 1;
    if (t > T - .05) { const z = lk ? lerp(1.42, 1.07, E.outExpo(inv(T4[3], T4[3] + .06, t))) : lerp(2.7, 1.42, E.outQuart(inv(T - .05, T4[3], t))), w = e.w * z, h = e.h * z; c.globalAlpha = clamp((t - T + .05) / .05); corners(c, e.x - w / 2, e.y - h / 2, w, h, lk ? 46 : 30, lk ? 7 : 2, lk ? C.red : COLD); c.globalAlpha = 1; }
  });
  if (shot >= 0) { const p = E.outExpo(clamp(shot / .1)); star(g, V4.x + 1, V4.y - 1, lerp(1500, 120, p), lerp(2.6, 1.25, p)); g.ink(c => { c.strokeStyle = '#f2fbfd'; c.lineCap = 'round'; const q = E.outCubic(clamp(shot / .085)); trail(c, CR4, q, 2.8); if (q > .5) trail(c, CR4b, (q - .5) * 2, 1.4); }, { blend: 'add', gain: 1.5 }); const pk = Math.exp(-shot / .034); if (pk > .02) g.gen('uniform vec4 uK; void main(){vec2 q=(P-uK.xy)*vec2(.74,1.);float l=length(q);float n=fbm(P*.0026+2.);o=vec4(vec3(.78,.89,.95)*uK.z*(.10+.90*exp(-l/360.))*(.72+.56*n),0.);}', { uK: [V4.x, V4.y, .70 * pk, 0] }, 'add', 'c.pop'); }
  if (freeze) g.post.grainT = 11; g.shake([[T4[1], 5, .1], [T4[2], 5, .1], [T4[3], 12, .16, Math.PI / 2], [T4[4], 13, .12]], 4); Object.assign(g.post, { vig: .30, bloom: .5, thr: .95 });
}

// ================================================================ C5 / C6 三阶外框
const SW = 324, KJ = i => i === 2 || i === 4 || i === 6;
/** 外框主竖排「その头を击ち拔いて」：汉字大假名小，整句以画心垂直居中。返回字格 */
function pillar(c, t, { x, size, kana, track, color, ghost = 0, a = 1, boxColor }) { const n = 9, tot = size * (3 + 6 * kana + 8 * track); return lyric(c, t, { id: 'c5', x, y: 540 - tot / 2, size, weight: 900, dir: 'v', track, color, sizes: i => KJ(i) ? 1 : kana, ghost, a, life: .3, pop: .08, boxColor, lead0: .05 }); }
const WORDS = ['否认敷衍回避体面沉默忍耐粉饰例行冷静没事一切正常应答无人', '闭口借口假笑克制例行敷衍没事体面冷静否认沉默粉饰一切正常', '击穿裂开剥离越界失压临界解除不可逆崩坏漏光拒绝外壳击穿裂开', '不可逆临界失压击穿剥离越界裂开崩坏外壳解除拒绝漏光不可逆击穿'];
/** 竖排极细关键词肌理（静态，白字，用 mul 着色） */
const words = (g, k) => g.still('c.words' + k, SW, 1080, c => { c.fillStyle = '#fff'; c.textAlign = 'center'; [[17, 17], [46, 31], [275, 31], [306, 17]].forEach(([x, fs], i) => { const s = WORDS[k * 2 + i % 2], off = i * 7; c.font = font(fs, fs > 20 ? 200 : 400); c.globalAlpha = fs > 20 ? 1 : .8; for (let j = 0; j < 60; j++) { const y = 118 + j * (fs + 6); if (y > 990) break; c.fillText(s[(j + off) % s.length], x, y); } }); }, false);
/** 左右对称外框底：珐琅色块 + 竖向刷痕 + 内缘亮线 */
const side = (g, col, flash = 0) => g.gen('uniform vec3 uB; uniform float uF; void main(){vec2 p=P;float d=abs(p.x-960.)-636.;float m=step(0.,d);float n=vn(vec2(p.x*.85,p.y*.010))*.6+vn(vec2(p.x*.06,p.y*.7))*.22+fbm(p*.0045)*.55;vec3 c=uB*(.80+.34*n);c*=1.-.30*S(110.,324.,d);c*=1.+.22*S(9.,2.,d);c*=1.-.8*S(3.4,2.4,d);c=mix(c*vec3(1.+.85*uF,1.+.18*uF,1.),vec3(1.02,.985,.98),S(.60,.80,uF));o=vec4(c*m,m);}', { uB: col, uF: flash }, 'over', 'c.side');
/** 斜落进来的窗光：与 C2 同角度、同一道窗棂影；只压暗光外。v0,v1 光带沿光束法向的两条边 */
const fall = (g, v0, v1, dk) => g.gen('uniform vec4 uK; void main(){vec2 q=P-vec2(960.,540.);float v=dot(q,vec2(.7941,.6078));float pen=2.4+S(-500.,700.,q.y-q.x*.4)*11.;float l=S(-pen,pen,v-uK.x)*S(-pen,pen,uK.y-v);l*=1.-.8*S(pen,-pen,abs(v-300.)-9.);o=vec4(mix(vec3(uK.z*.92,uK.z,uK.z*1.07),vec3(1.10,1.09,1.07),l),1.);}', { uK: [v0, v1, dk, 0] }, 'mul', 'c.fall');
/** 中栏暗灰点阵 */
const dots = g => g.gen('void main(){vec2 p=P;vec2 q=(p-vec2(960.,470.))/vec2(760.,520.);float l=exp(-dot(q,q)*.8);vec3 c=mix(vec3(.070,.083,.096),vec3(.172,.202,.226),l);vec2 g=fract((p-vec2(960.,540.))/26.+.5)-.5;float d=length(g)*26.;c+=vec3(.105,.125,.138)*S(2.3,1.3,d)*(.35+.65*l);vec2 g2=abs(fract((p-vec2(960.,540.))/130.+.5)-.5)*130.;float x=S(1.2,.5,min(g2.x,g2.y))*step(max(g2.x,g2.y),7.5);c+=vec3(.26,.30,.33)*x*(.4+.6*l);c*=1.+(vn(p*.5)-.5)*.08;o=vec4(c,1.);}', {}, 'none', 'c.dots');
const T5 = [42.91, 43.28];
function C5(g, t) {
  g.post.lb = LB; const b = t >= T5[1], j = t - T5[b ? 1 : 0], p = b ? E.outExpo(inv(T5[1], T5[1] + .09, t)) : 0, q = Math.exp(-j * 22);
  dots(g); popup(g, t, { x: 960, y: 540 + 9 * q * Math.cos(j * 110), s: lerp(.985, 1.055, p) + .018 * q + .006 * inv(0, .37, j), prog: .63, stuck: true, fade: .72, crack: b ? 1 + p : 1, warn: b ? p : .30, ring: p, tint: [.90, .93, .945] });
  if (b) fall(g, stairs(t, [T5[1], T5[1] + .045, T5[1] + .09, T5[1] + .135], [-372, 40, 170, 262, 318], .028, E.outQuad), 575, .46); else fall(g, -372, 418, .46);
  { const S = lerp(.985, 1.055, p) + .018 * q + .006 * inv(0, .37, j), z = lerp(7, 22, b ? p : .30) * S; g.ink(c => { c.fillStyle = C.red; c.fillRect(960 + (POP.w / 2 - 49) * S - z / 2, 540 + 9 * q * Math.cos(j * 110) + (POP.h / 2 - 30) * S - z / 2, z, z); }); }
  side(g, b ? [.052, .178, .232] : [.052, .062, .072], b ? .10 * kick(t, T5[1], .06) : 0); const W0 = words(g, 0); for (const x of [SW / 2, 1920 - SW / 2]) g.tex(W0, { x, y: 540, w: SW, h: 1080, a: b ? .42 : .26, mul: b ? '#5fa8b8' : '#8b9aa3' });
  const tr = b ? stairs(t, [T5[1], T5[1] + .045, T5[1] + .09, T5[1] + .135], [.075, .052, .032, .014, .0], .03, E.outQuad) : .03;
  g.ink(c => { for (const x of [SW / 2, 1920 - SW / 2]) pillar(c, t, { x, size: b ? 134 : 116, kana: b ? .455 : .45, track: tr, color: b ? '#f3fafc' : '#8f9da5', ghost: b ? .13 : .11 }); });
  g.shake([[T5[0], 7, .12, Math.PI / 2], [T5[1], 10, .14, Math.PI / 2]], 6); Object.assign(g.post, { vig: .18, bloom: .4, thr: 1 });
}

// 裂纹网摊平成小段：[x0,y0,x1,y1,r0,r1,类 0主 1叉 2环,色组,叉的起头延后量 | 环段起止比例]；环段从它搭住的主裂纹上长出去，分叉等环段长到中点才起头
const NET = (() => { const o = []; for (const r of web.rays) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 80)); for (let k = 0; k < n; k++) { const p = k / n, q = (k + 1) / n; o.push([lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[0], b[0], q), lerp(a[1], b[1], q), lerp(a[2], b[2], p), lerp(a[2], b[2], q), r.main ? 0 : 1, web.rays.indexOf(r) % 3, r.main ? 0 : 26 + .13 * r.pts[0][2]]); } } for (const a of web.arcs) { const q = a.h > .5 ? [...a.pts].reverse() : a.pts, L = [0]; for (let i = 1; i < q.length; i++) L.push(L[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); const T = L[L.length - 1] || 1, w = web.rays.find(z => z.pts.includes(q[0])), r = Math.hypot(q[0][0] - 960, q[0][1] - 540) + (w && !w.main ? 26 + .13 * w.pts[0][2] : 0); for (let i = 1; i < q.length; i++) o.push([q[i - 1][0], q[i - 1][1], q[i][0], q[i][1], r, r, 2, Math.floor(a.h * 7), L[i - 1] / T, L[i] / T]); } return o; })();
/** 碎块静止时的缝宽（与 breakout 的内收量一致） */
const gapAt = r => 2 * lerp(5.2, 1.5, smooth(0, 760, r));
/** 沿裂纹网画线：R 当前生长半径，w 线宽系数（1 = 碎块的真实缝宽），keep 过滤，hue 只画某一色组，glow=[[宽倍率,透明度]...] 叠成柔光 */
function glass(c, R0, { w = 1, fork = .8, arc = .7, tip = 190, keep, hue = -1, min = .7, glow } = {}) {
  const B = new Map(), put = (x0, y0, x1, y1, lw) => { const k = Math.max(1, Math.round(lw * 3)); let p = B.get(k); if (!p) B.set(k, p = new Path2D()); p.moveTo(x0, y0); p.lineTo(x1, y1); };
  for (const [x0, y0, x1, y1, r0, r1, kd, hu, f0, f1] of NET) { const R = kd === 1 ? R0 - f0 : R0; if (r0 >= R || hue >= 0 && hu !== hue || kd === 2 && arc <= 0 || keep && !keep((x0 + x1) / 2, (y0 + y1) / 2, kd, hu)) continue; const e = kd === 2 ? clamp(((R - r0) / (46 + r0 * .20) - f0) / (f1 - f0)) : 1; if (e <= 0) continue; const q = kd === 2 ? e : r1 > R ? (R - r0) / (r1 - r0) : 1, ta = clamp((R - r0) / tip), lw = Math.max(min, gapAt(r0) * w * (kd === 0 ? 1 : kd === 1 ? fork : arc) * lerp(.16, 1, ta)); put(x0, y0, lerp(x0, x1, q), lerp(y0, y1, q), lw); }
  c.lineCap = 'round'; const a0 = c.globalAlpha; for (const [m, a] of glow || [[1, 1]]) { c.globalAlpha = a0 * a; for (const [k, p] of B) { c.lineWidth = k / 3 * m; c.stroke(p); } } c.globalAlpha = a0;
}

/** 裂开的玻璃面：左半幅碎块各自以不同角度吃光 */
const PANES = web.cells.map((p, i) => { const x = p.reduce((q, v) => q + v[0], 0) / p.length, y = p.reduce((q, v) => q + v[1], 0) / p.length, h = n1(i * 3.7, 5) * .5 + .5; return { p, x, y, r: Math.hypot(x - 960, y - 540), h }; }).filter(q => q.x < 1060);
function panes(c, R, k) { for (const q of PANES) { const e = clamp((R - q.r) / 160); if (e <= 0) continue; const a = k * e * (.03 + .30 * Math.pow(q.h, 4)) * Math.exp(-q.r / 760); c.globalAlpha = clamp(a); c.fillStyle = q.h > .62 ? '#dff1f6' : '#8fb0bd'; c.beginPath(); q.p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.fill(); } c.globalAlpha = 1; }

// ================================================================ C6 猩红外框 + 碎镜先蓄后放
const K6 = [[43.65, 'S05'], [44.10, 'S06'], [44.25, 'S07'], [44.36, 'M07']], T6 = K6.map(k => k[0]), CP = at(V4, CORE), CUT = [[2, -.44], [4, .36], [6, -.58]]; // 三道裂线：斜切过第几个字、斜率
const LINES = (() => { const s = 146, k = .44, cs = layout({ chars: [...'その头を击ち拔いて'], x: 0, y: 540 - s * (3 + 6 * k - 8 * .014) / 2, size: s, dir: 'v', track: -.014, sizes: i => KJ(i) ? 1 : k }); return CUT.map(([i, m]) => { const l = Math.hypot(m, 1), n = [-m / l, 1 / l]; return [...n, n[0] * SW / 2 + n[1] * (cs[i].y + 4)]; }); })();
const SPLIT = 'vec2 pm=scr;float mr=pm.x>960.?-1.:1.;if(mr<0.)pm.x=1920.-pm.x;vec2 of=vec2(0.);float ck=0.;' + [1, 2, 3].map(i => `float d${i}=dot(uL${i}.xy,pm)-uL${i}.z+(vn(vec2(pm.x*.030,${i}.7))-.5)*18.+(vn(vec2(pm.x*.13,${i}.2))-.5)*5.;of+=vec2(uL${i}.y,-uL${i}.x)*uL${i}.w*(step(0.,d${i})-.5);ck=max(ck,S(uR${i}+.8,uR${i}-.8,abs(d${i}))*step(.05,uR${i}));`).join('') + 'uv-=vec2(of.x*mr,of.y)/vec2(1920.,1080.);';
/** 向左甩出的碎片与放射速度线（早一帧甩出，跨过切点） */
function burst(c, t, t0, seed, k = 1) {
  const dt = t - t0 + F; if (dt < -1e-4 || dt > .21) return; const R = rng(seed), [x, y] = CP, col = ['#ffffff', '#dfeaee', '#b9cad2', '#ffffff', C.cyan, C.red], al = 1 - Math.pow(dt / .21, 2);
  for (let i = 0; i < 16 * k; i++) { const a = Math.PI + (R() - .5) * 2.1, v = 2600 + 3600 * R(), r = 70 + 150 * R() + v * (1 - Math.exp(-dt * 7)) / 7, L = 90 + 300 * R(); c.globalAlpha = al * (.25 + .6 * R()); c.fillStyle = '#eaf4f7'; const w = .8 + 2.2 * R(), cx = Math.cos(a), sy = Math.sin(a); c.beginPath(); c.moveTo(x + cx * r, y + sy * r); c.lineTo(x + cx * (r + L) - sy * w, y + sy * (r + L) + cx * w); c.lineTo(x + cx * (r + L * 1.06), y + sy * (r + L * 1.06)); c.lineTo(x + cx * (r + L) + sy * w, y + sy * (r + L) - cx * w); c.fill(); }
  for (let i = 0; i < 30 * k; i++) { const a = Math.PI + (R() - .5) * 2.0, v = 1500 + 4200 * R() * R(), r = 60 + 170 * R() + v * (1 - Math.exp(-dt * 6)) / 6, L = (16 + 74 * R() * R()) * k, w = L * (.10 + .26 * R()), ro = a + (R() - .5) * 1.1, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * .92; c.save(); c.translate(px, py); c.rotate(ro); c.globalAlpha = al; c.fillStyle = col[Math.floor(R() * col.length)]; c.beginPath(); c.moveTo(-L, -w * .2); c.lineTo(-L * .1, -w); c.lineTo(L, w * .12); c.lineTo(L * .05, w); c.closePath(); c.fill(); c.globalAlpha = al * .55; c.fillStyle = '#5b6d76'; c.beginPath(); c.moveTo(-L, -w * .2); c.lineTo(L, w * .12); c.lineTo(L * .05, w); c.closePath(); c.fill(); c.restore(); }
  c.globalAlpha = 1;
}
function C6(g, t) {
  g.post.lb = LB; const { id, i, dt } = frameAt(t, K6), neg = t >= T6[3] - 1e-4 && t < T6[3] + 2 * F - 1e-4, nf = neg && t >= T6[3] + F - 1e-4 ? 1 : 0, hold = t > T6[3] + .14, lv = stairs(t, [43.65, 43.76, 43.91, 44.06, 44.10, 44.25, 44.36], [.2, .42, .72, 1.05, 1.5, 1.12, 1.18, 1.0], .05) + (i ? .8 * kick(t, T6[i], .1) : 0), R = stairs(t, [43.65, 43.76, 43.91, 44.06, 44.10, 44.25, 44.36], [120, 300, 420, 540, 660, 800, 960, 1300], .07);
  const z = i === 0 ? stairs(t, [43.65, 43.76, 43.91, 44.06], [1, 1.008, 1.02, 1.034, 1.05], .16, E.outCubic) : lerp([0, 1.05, 1.10, 1.155][i], [0, 1.10, 1.155, 1.235][i], E.outBack(clamp(dt / .1), 2.2)), jx = i ? [0, 20, 24, 34][i] * Math.exp(-dt * 20) * Math.cos(dt * 60) : 0, left = (x, y, kd, hu) => x < 1070 && (kd < 2 || hu > 1);
  g.group(() => g.cam2({ cx: CP[0], cy: CP[1], z, x: jx }, () => {
    if (neg) { g.fill('#000000'); g.ink(c => { const Q = rng(61 + nf); c.fillStyle = '#ffffff'; for (let k = 0; k < 74; k++) { const a = k / 74 * TAU + (Q() - .5) * .08, w = .004 + .022 * Q() * Q(), r = 250 + 420 * Q(); c.beginPath(); c.moveTo(CP[0] + Math.cos(a) * r, CP[1] + Math.sin(a) * r); c.lineTo(CP[0] + Math.cos(a - w) * 1700, CP[1] + Math.sin(a - w) * 1700); c.lineTo(CP[0] + Math.cos(a + w) * 1700, CP[1] + Math.sin(a + w) * 1700); c.fill(); } }); temple(g, 'M07', V4, { sat: 0, print: { mode: 'hard', size: nf ? .54 : .33, soft: .025, c0: '#000000', c1: '#ffffff', k: 1 }, fx: 'float fg=texture(uRef,uv).a,dl=0.;for(int i=0;i<12;i++){float an=float(i)*.5236;dl=max(dl,texture(uRef,uv+vec2(cos(an),sin(an))*11./uSz).a);}c*=1.-S(.3,.7,dl)*(1.-S(.35,.65,fg))*S(1100.,1060.,px.x);' }); return; }
    g.gen('uniform vec4 uK; void main(){vec2 p=P;vec2 q=p-uK.xy;float l=length(q);float n=fbm(p*.0022+5.);vec3 c=vec3(.026,.031,.037)+vec3(.020,.026,.030)*n;float a=max(0.,-q.x)/max(l,1.);vec2 e=q/max(l,1.);float ry=vn(e*7.+3.)*.6+vn(e*19.)*.4;c+=(vec3(.62,.80,.88)*exp(-l/120.)*.55+vec3(.16,.21,.24)*exp(-l/420.)*(.35+.65*a)*(.5+ry))*uK.z;c+=vec3(.34,.02,.055)*exp(-pow((l-300.)/210.,2.))*ry*ry*a*uK.z*.55;c*=1.+(vn(p*.42)-.5)*.12;o=vec4(c,1.);}', { uK: [CP[0], CP[1], lv * (i === 3 ? .36 : .50), 0] }, 'none', 'c.core');
    const wk = .30 + .10 * lv, at0 = c => c.translate(CP[0] - 960, CP[1] - 540);
    g.ink(c => { at0(c); panes(c, R, .55 + .35 * lv); for (const [hue, col] of [[0, C.cyan], [1, C.red]]) { c.strokeStyle = col; glass(c, R, { w: wk, keep: left, arc: 0, hue, tip: 420, glow: [[9, .10], [5.4, .16], [3, .30], [1.6, .55]] }); } c.strokeStyle = '#f3fbfd'; glass(c, R, { w: wk * .74, arc: .42, keep: left, tip: 300 }); }, { blend: 'add', gain: .55 + .42 * lv });
    const S5 = i === 1 ? 1 - Math.pow(clamp(dt / .15), 2) : 0; if (S5 > 0) temple(g, 'S05', V4, { a: S5, gain: 1.6, fx: CRIM });
    temple(g, id, V4, { con: 1.10, sat: 1.02, exp: 1.02 + .7 * kick(t, T6[i], .07), fx: 'float cz=S(930.,880.,px.x)*S(-10.,46.,700.+(880.-px.x)*.86-px.y)*S(.22,.62,max(c.r,max(c.g,c.b)));c*=1.+cz*uG;vec2 fe=(px-vec2(1240.,420.))/vec2(180.,200.);c*=1.+.30*exp(-dot(fe,fe));' + CRIM, u: { uG: i === 0 ? lerp(-.25, 1.35, inv(.42, 1.5, lv)) : .10 * lv }, rim: { c: '#e8f6fa', w: 7, k: .35 + .25 * lv, dir: [-1, .1] }, rim2: { c: C.red, w: 3, k: .3, dir: [-1, .5] }, grad: { p: [1010, 0, 1600, 0], a: [1.17, 1.20, 1.22], b: [.80, .84, .88] } });
    g.ink(c => { for (let k = 1; k < 4; k++) burst(c, t, T6[k], 40 + k * 7, [0, .8, 1, 1.5][k]); }, { gain: 1.25 });
  }), { clip: { n: [1, 0], d: SW, f: .01 }, clip2: { n: [-1, 0], d: -(1920 - SW), f: .01 } });
  // 外框：纹丝不动
  const big = i ? kick(t, T6[i], .075, 1.4) : 0, open = flashAt(t, 43.65, 2) ? .92 : kick(t, 43.683, .1) * .5, ck = [1, 2, 3].map(k => t >= T6[k] ? (k === 3 && neg ? 5 : lerp(2.1, 6.5, kick(t, T6[k], .09))) : 0), of = [1, 2, 3].map(k => t >= T6[k] ? lerp(14, 24, t >= T6[3] ? 1 : 0) * [1, -1, 1][k - 1] : 0), W1 = words(g, 1);
  side(g, neg ? [0, 0, 0] : [.905, .068, .160], neg ? 0 : Math.max(open, big * .55)); const u = { uR1: ck[0], uR2: ck[1], uR3: ck[2] }; LINES.forEach((l, k) => { u['uL' + (k + 1)] = [...l, of[k]]; });
  const T = g.inkTex(c => {
    for (const x of [SW / 2, 1920 - SW / 2]) { const cs = pillar(c, t, { x, size: 146, kana: .44, track: -.014, color: neg ? '#ffffff' : '#050506', boxColor: neg ? '#ffffff' : '#050506', ghost: neg ? 0 : .16 }), o = x < 960 ? -1 : 1; cs.forEach((q, k) => { const y0 = Math.round(q.y - q.h / 2) + 3; if (!neg) { c.fillStyle = '#060507'; c.fillRect(o < 0 ? 0 : 1859, y0, 61, 17); } mono(c, `W-${String(k + 1).padStart(2, '0')}`, o < 0 ? 21 : 1899, y0 + 12.5, { size: 11, weight: 700, color: neg ? C.red : '#ff4353', align: o < 0 ? 'l' : 'r', track: .02 }); }); mono(c, Math.min(t, 44.36).toFixed(2), x - o * 134, 944, { size: 12, weight: 700, color: neg ? C.red : '#2a0308', align: o < 0 ? 'r' : 'l' }); }
  });
  for (const x of [SW / 2, 1920 - SW / 2]) g.tex(W1, { x, y: 540, w: SW, h: 1080, a: neg ? .0 : .50, mul: '#7a0614' });
  g.tex(T, { uv: SPLIT, fx: 'float inS=step(636.,abs(scr.x-960.));c=mix(c,vec3(.97,.995,1.),ck);a=max(a,ck);c*=inS;a*=inS;', u });
  if (neg) g.ink(c => { c.fillStyle = C.red; c.fillRect(SW - 3, 0, 6, 1080); c.fillRect(1920 - SW - 3, 0, 6, 1080); }, { gain: 1.3 });
  if (hold) g.post.grainT = 23; Object.assign(g.post, { vig: neg ? 0 : .12, bloom: neg ? .25 : .5, thr: .96, grain: neg ? 0 : .045 });
}

// ================================================================ C7 裁锁单字、红点凝滞、裂缝爆光、碎屏穿镜（一镜到底）
const T7 = [45.26, 45.335, 45.41, 45.485, 45.56, 45.635, 45.71], R7 = [0, 120, 240, 385, 560, 760, 990, 1330];
function C7(g, t) {
  g.post.lb = LB; Object.assign(g.post, { vig: 0, bloom: .6, thr: .92 }); g.fill('#000000'); if (t >= BREAK.t0) return c7break(g, t); g.cam2({ cx: 960, cy: 540, z: lerp(.95, 1, inv(44.86, BREAK.t0, t)) }, () => c7body(g, t));
}
function c7break(g, t) { breakLight(g, t); blackShards(g, t); const q = 1 - clamp((t - BREAK.t0) / .075); if (q > 0) rays(g, t, 1400, 1, 3.4 * q * q); }
function c7body(g, t) {
  if (t < 45.10) { // 反色一闪 → 线框收进画心 → 取景框裁得只剩「击」 → 塌缩
    const inv0 = t < 44.86 + 3 * F - 1e-4, sz = 222, cell = 214, k = E.inCubic(inv(44.895, 44.988, t)), got = t >= 44.988, stamp = got && t < 44.988 + 2 * F - 1e-4, hw = lerp(1010, 138, k), hh = lerp(330, 138, k), cl = inv(45.045, 45.098, t), sy = lerp(1, .010, E.outExpo(clamp(cl / .55))), sxx = lerp(1, .04, E.inQuad(cl)), pop = got ? 1 + .14 * Math.exp(-(t - 44.988) * 30) : 1, p = inv(44.90, 45.05, t);
    if (!inv0) g.ink(c => { // 一段正对镜头的透视通道：入口是画幅、尽头正是「击」的方框，线框沿四条棱线高速收进去
      c.translate(960, 540); if (cl > 0) c.scale(sxx, sy); const S = i => 1.5 * Math.pow(.64, i) * Math.exp(-4.6 * p * p), at0 = e => [138 + 1014 * e, 138 + 356 * e], q0 = Math.min(1.1, Math.max(S(0), .02)), [W1, H1] = at0(q0), fd = 1 - clamp(cl * 3); c.globalAlpha = .36 * fd; for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) ln(c, a * W1, b * H1, a * 138, b * 138, 1.2, COLD);
      for (let i = 0; i < 9; i++) { const e = S(i), [w, h] = at0(e); if (e < .014 || e > 1.1) continue; const r = i % 3 === 1, u = lerp(4, 16, clamp(e * 1.1)); c.globalAlpha = fd * (i % 2 ? .66 : 1); c.strokeStyle = r ? C.red : COLD; c.lineWidth = lerp(1.1, 3.4, clamp(e)); c.strokeRect(-w, -h, w * 2, h * 2); c.lineWidth = 1.2; c.beginPath(); for (let q = -20; q <= 20; q++) { const l = q % 5 ? u * .4 : u, x = q / 20 * w; c.moveTo(x, -h); c.lineTo(x, -h + l); c.moveTo(x, h); c.lineTo(x, h - l); } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(a * w - a * u * 1.4, b * h - b * u * 1.4); c.lineTo(a * w + a * u * 1.8, b * h + b * u * 1.8); } c.stroke(); } c.globalAlpha = 1;
    }, { gain: 1.15 });
    g.ink(c => {
      if (inv0) { c.fillStyle = '#eef4f6'; c.fillRect(-200, 540 - 176, 2320, 352); }
      c.save(); c.translate(960, 540); if (cl > 0) c.scale(sxx, sy); if (stamp) { c.fillStyle = C.red; c.fillRect(-hw - 6, -hh - 6, hw * 2 + 12, hh * 2 + 12); } if (!inv0) { c.beginPath(); c.rect(-hw, -hh, hw * 2, hh * 2); c.clip(); } 
      [...'その头を击ち拔いて'].forEach((ch, i) => { if (got && i !== 4) return; c.save(); c.translate((i - 4) * cell, 0); if (got) c.scale(pop, pop); c.fillStyle = inv0 || stamp ? '#050607' : got ? C.red : COLD; glyph(c, ch, sz * (got ? 1.04 : 1), { weight: 900 }); c.restore(); }); c.restore();
      if (!inv0 && !stamp) { c.save(); c.translate(960, 540); if (cl > 0) c.scale(sxx, sy); corners(c, -hw, -hh, hw * 2, hh * 2, 46, got ? 12 : 10, C.red); c.restore(); }
    }); if (cl > .12) g.ink(c => { const L = lerp(210, 5, E.inQuad(cl)), h = lerp(6, 3, cl); c.fillStyle = '#ff2a3c'; c.fillRect(960 - L, 540 - h / 2, L * 2, h); }, { gain: 1.7 });
    return;
  }
  const n = idx(t, T7);
  if (n >= 0) {
    const R = stairs(t, T7, R7, .062) + 14 * (n + 1) * inv(T7[n], T7[n] + .075, t), lv = stairs(t, T7, [0, .8, 1.0, 1.25, 1.55, 1.9, 2.3, 2.8], .03) * (1 + .35 * kick(t, T7[n], .075)), w = stairs(t, T7, [0, .26, .34, .44, .56, .70, .85, 1], .04); rays(g, t, R, w, lv);
    g.ink(c => { c.strokeStyle = '#f6fbfd'; glass(c, R, { w, min: .8 }); }, { gain: .75 + .55 * lv }); core(g, lv, n >= 4 ? 1 : (n + 1) / 5);
  }
  const da = n < 0 ? 1 : 1 - clamp((n + inv(T7[n], T7[n] + .075, t)) / 2.2); if (da > 0) g.ink(c => { const L = 58; c.globalAlpha = da; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const gr = c.createLinearGradient(960, 540, 960 + a * L, 540 + b * L); gr.addColorStop(0, 'rgba(255,42,60,1)'); gr.addColorStop(1, 'rgba(227,18,42,0)'); c.strokeStyle = gr; c.lineWidth = 1.2; c.beginPath(); c.moveTo(960 + a * 9, 540 + b * 9); c.lineTo(960 + a * L, 540 + b * L); c.stroke(); } dot(c, 960, 540, 5, C.red); }, { gain: 1.25 }); if (n < 0) Object.assign(g.post, { grain: 0, bloom: .4, thr: .8 });
}
/** 体积光束：把裂纹遮罩向裂心做放射采样（粗、细两遍），越靠近裂心的缝摊得越宽 */
function rays(g, t, R, w, k) {
  const m = g.toTex(() => g.ink(c => { c.strokeStyle = '#fff'; glass(c, R, { w: w * 1.25, fork: .5, arc: .32 }); })), q = g.toTex(() => g.gen('uniform sampler2D tM; void main(){vec2 c0=vec2(960.,540.),d=P-c0;float s=0.,w=0.,z=1.;for(int i=0;i<15;i++){float k=z*(.45+.55*z);vec2 u=c0+d*z;s+=texture(tM,vec2(u.x/1920.,1.-u.y/1080.)).r*k;w+=k;z*=.83;}o=vec4(vec3(s/w),1.);}', { tM: m.texture }, 'none', 'c.rays1'));
  g.gen('uniform sampler2D tM; uniform vec4 uK; void main(){vec2 c0=vec2(960.,540.),d=P-c0;float l=length(d),s=0.,j=h21(P+uK.y);for(int i=0;i<12;i++){vec2 u=c0+d*pow(.83,(float(i)+j)/12.);s+=texture(tM,vec2(u.x/1920.,1.-u.y/1080.)).r;}s/=12.;float rg=S(uK.z*1.9+60.,uK.z*.35,l)*(.42+.58*S(20.,230.,l));vec3 c=mix(vec3(.62,.78,.86),vec3(1.,.985,.99),sat(s*2.6))*s*rg*uK.x;o=vec4(c,0.);}', { tM: q.texture, uK: [k, Math.floor(t * 60) % 61, R, 0] }, 'add', 'c.rays2'); g.free(m); g.free(q);
}
/** 裂心：红点被裂缝里的光烧白 */
const core = (g, lv, wh) => g.gen('uniform vec2 uK; void main(){float l=length(P-vec2(960.,540.));vec3 c=mix(vec3(1.,.13,.21),vec3(1.,.96,.97),uK.y);o=vec4((c*exp(-l/(8.+9.*uK.x))*1.5+c*exp(-l/(44.+26.*uK.x))*.17*uK.x)*uK.x*.6,0.);}', { uK: [lv, wh] }, 'add', 'c.heart');

/** 建镜时先把镜内各档画面在离屏层过一遍：着色器与画布就位，重拍上不掉帧 */
const prime = (fn, ...ts) => g => { const { post, t: t0, ci } = g; for (const t of ts) { g.post = { ...post }; g.t = t; g.free(g.toTex(() => fn(g, t))); g.ci = ci; } g.post = post; g.t = t0; };

export default [
  { id: 'C1', t0: 36.26, t1: 37.31, art: ['G02'], init: prime(C1, 36.85, 37.3), render: C1 },
  { id: 'C2', t0: 37.31, t1: 38.66, art: [], init: prime(C2, 38.55, 38.64), render: C2 },
  { id: 'C3', t0: 38.66, t1: 41.06, art: ['G02'], render: C3 },
  { id: 'C4', t0: 41.06, t1: 42.91, art: ['S01', 'S02', 'S03', 'D06', 'S04'], init: prime(C4, 42.2, 42.55), render: C4 },
  { id: 'C5', t0: 42.91, t1: 43.65, art: [], render: C5 },
  { id: 'C6', t0: 43.65, t1: 44.86, art: ['S05', 'S06', 'S07', 'M07', 'S03'], init: prime(C6, 44.12, 44.37, 44.42), render: C6 },
  { id: 'C7', t0: 44.86, t1: 45.86, art: [], init: prime(C7, 44.95, 45.06, 45.3), render: C7 },
];
