// 段 B 第一主歌（17.06–36.26s）：冷、干净、礼貌里藏着讽刺。
import { C, LB, hex } from '../core/gfx.js';
import { tw, go, kf, kick, kicks, E, clamp, lerp, inv, smooth, stairs, spring, h1, h2, n1, TAU, idx } from '../core/time.js';
import { lyric, glyph, mono, serif, decode, frame } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { loud, getArt } from '../core/assets.js';
import { ln, ring, dot, poly, cross, reg, corners, ruler, ticks } from '../kit/ui.js';
import { sheet, plan, pulse, drone, cell, brace, PLAN, SEC, feed, ecg, tape, stamp, burr } from '../kit/drafting.js';
import { heartCell } from '../kit/heartcell.js';
import { fader, FY, FN } from '../kit/fader.js';
import { plate, swell, rivetFrame } from '../kit/glass.js';
import { guardWall, reel, smile, smileAt, post } from '../kit/grin.js';
import { walls, air, slit, whipLine, edgeX, cornerX, prepare, conc9 } from '../kit/squeeze.js';
import { slash } from '../kit/fx.js';
import { KNOCK } from '../kit/knock.js';
import { makeCam, project } from '../core/stage3d.js';

const INK = '#12181c', PAPER = '#dfe5e8';

// ================================================================ B1 隔窗轻叩：整幅玻璃、蚀刻巨字、折射大波纹
const T1 = 17.06, LIFT = 17.662, [KX, KY] = KNOCK.screen, L1 = line('b1');
const ETCH = [['コ', 226, 338], ['ン', 628, 338], ['コ', 300, 738], ['ン', 706, 738]];       // 两叩 = 两行，第二声更靠近她
const etchTex = g => g.still('b1.etch', 1920, 1080, c => { c.fillStyle = '#fff'; for (const [ch, x, y] of ETCH) { c.save(); c.translate(x, y); glyph(c, ch, 492, { weight: 900, sx: .97 }); c.restore(); } });
// 波经过她时只轻轻起伏，越过她、扫到巨字上才真正掀起来
const swellAmp = (R, a) => a * (.26 + .74 * smooth(360, 640, R)) * smooth(-60, 210, R);
const waves1 = t => [...KNOCK.waves.map((w, i) => ({ x: w.x, y: w.y, t0: w.t0, v: w.v, amp: swellAmp((t - w.t0) * w.v, 23 + 3 * i), len: 88, tail: 150, fade: d => Math.max(0, 1 - d / 2.7) })), { x: KX, y: KY, t0: LIFT, v: 640, amp: swellAmp((t - LIFT) * 640, 32), len: 104, tail: 210, fade: d => Math.max(0, 1 - d / 2.4) }];
const TAGS = [[0, 4, 0], [4, 7, 0], [7, 10, 1], [10, 12, 0]];                          // 贴标：コンコン｜优しく｜ノック｜して
function B1(g, t) {
  g.post.lb = LB; const up = t >= LIFT, hit = kick(t, LIFT, .55, 1.6), lt = t - T1;
  // 玻璃后：微暗点阵底板，左上来光，她身后一团冷光把轮廓托出来
  g.gen(`vec2 p=P;float d1=length((p-vec2(380.,360.))/vec2(1000.,700.));float d2=length((p-vec2(1230.,330.))/vec2(520.,470.));vec3 c=mix(vec3(.300,.360,.398),vec3(.062,.079,.090),S(0.,1.25,d1));c+=vec3(.165,.208,.232)*exp(-d2*d2*2.)*(1.+.35*uH);c*=1.+.11*(vn(p*.7)-.5)+.30*(fbm(p*.0021+4.)-.5);
   vec2 e=abs(fract((p-vec2(140.,60.))/vec2(560.,440.)+.5)-.5)*vec2(560.,440.);float sm=min(e.x,e.y);c*=1.-.45*S(2.2,.7,sm);c+=vec3(.05,.062,.07)*S(1.6,.4,abs(sm-3.4))*.5;
   vec2 id=floor(p/20.),q=(fract(p/20.)-.5)*20.;float h=h21(id);float on=step(.55,vn(id*.21+3.))*.8+.2;c=mix(c,c*1.9+vec3(.012,.018,.021),S(2.9,1.6,length(q))*on*(.35+.4*h));c*=1.-.25*S(4.6,3.4,length(q-vec2(1.2,1.4)))*S(1.6,2.9,length(q));o=vec4(c,1.);`, { uH: hit }, 'none');
  // 她：同位微差分，头肩发丝纹丝不动，只有眼睛睁开
  g.art(up ? 'M01' : 'D01', { x: KX, y: KY, pin: [1180, 700], s: .625, sat: .66, keep: .8, exp: 1.10, con: 1.16, mul: '#eaf4f8', shadow: { x: -34, y: 26, b: 46, a: .45, c: '#080c0f' }, rim: { c: '#f2fbff', w: 7, k: .95, dir: [.85, -.5] }, rim2: { c: '#4fe3ea', w: 5, k: .75 + .5 * hit, dir: [-1, -.15] }, grad: { p: [1100, 430, 960, 952], a: '#ffffff', b: '#5a676f', k: .9 } });
  g.gen('float d=length(P-uD.xy);vec2 q=abs(P-uD.xy);float st=exp(-q.y*q.y/1.6)*exp(-q.x/30.)+exp(-q.x*q.x/1.6)*exp(-q.y/20.);o=vec4((vec3(.36,.92,.98)*(exp(-d*d/420.)*.50+exp(-d/46.)*.20)+vec3(.9,1.,1.)*(exp(-d*d/22.)*1.8+st*1.3))*uD.z,0.);', { uD: [KX, KY, .07 + .62 * hit] }, 'add');
  plate(g, { mask: etchTex(g), band: .82 + 1.25 * kick(t, LIFT, .42, 1.5) + .5 * kick(t, T1, .2, 1.5), hot: hit, shift: 34 * lt, mist: { x: 1122, y: 486, rx: 96, ry: 74, k: .62 * tw(t, LIFT, LIFT + .28, E.outCubic) * (1 - .75 * smooth(18.05, 18.8, t)) } });
  swell(g, waves1(t)); rivetFrame(g);
  g.ink(c => {
    // 触点十字与一行读数、右缘刻度（从 A9 的 knockHud 原位接过来，游标滑到指节高度）
    const cy = '#35e0e6', p = E.outExpo(inv(T1, T1 + .12, t)), gy = lerp(540, KY, p); cross(c, KX, KY, lerp(58, 34, p), 9, 1.4, cy); dot(c, KX, KY, 2.6 + 3.4 * hit, '#d9fdff'); if (hit > 0) { c.globalAlpha = hit; ring(c, KX, KY, 16 + 26 * (1 - hit), 1.4, '#c9fbff'); c.globalAlpha = 1; } mono(c, 'X +0.236   Y 2.135', KX + 72, KY - 9, { size: 13, color: '#c3ced4' }); ln(c, KX + 44, KY, KX + 262, KY, 1, 'rgba(195,206,212,.55)');
    ruler(c, { x: 1868, y: 168, len: 744, dir: 'v', step: 14, major: 10, s: 8, l: 20, side: -1, col: '#8b98a0', off: 490, w: 1.4, label: v => String(1200 - v).padStart(4, '0'), size: 12, lcol: '#8b98a0' }); c.fillStyle = cy; c.beginPath(); c.moveTo(1873, gy); c.lineTo(1888, gy - 7.5); c.lineTo(1888, gy + 7.5); c.fill(); ln(c, 1838, gy, 1868, gy, 2, cy);
    mono(c, 'G–02', 46, 183, { size: 13, weight: 700, color: '#aebac1' }); mono(c, '/0262', 86, 183, { size: 13, color: '#7f8b93' });
    // 贴标：半透明暗底细框，一行压在玻璃下沿
    const S = 70, W1 = S * .98, pad = 13, gap = 10, y = 868, h = 92; let x = 1772 - (12 * W1 + 8 * pad + 3 * gap); for (const [a, b, red] of TAGS) { const w = (b - a) * W1 + pad * 2, k = a ? E.outExpo(inv(L1.times[a] - .09, L1.times[a] + .05, t)) : 1; if (k > 0) { const n = L1.times.slice(a, b), v = a ? kick(t, n[0], .16, 2) : kick(t, T1, .16, 2); c.fillStyle = `rgba(9,13,16,${.70 + .1 * v})`; c.fillRect(x, y - h / 2, w * k, h); c.strokeStyle = red ? C.red : '#9aa7ae'; c.lineWidth = red ? 2.4 : 1.5; c.strokeRect(x, y - h / 2, w * k, h); c.lineWidth = red ? 5 : 3; c.beginPath(); c.moveTo(x, y + h / 2); c.lineTo(x + 22 * k, y + h / 2); c.stroke(); lyric(c, t, { id: 'b1', from: a, to: b, times: a ? undefined : -1e3, x: x + pad, y: y + 1, size: S, weight: red ? 900 : 600, track: -.02, color: red ? C.red : '#f1f6f8', life: .3 }); } x += w + gap; }
  });
  Object.assign(g.post, { bloom: .5, thr: 1.0, vig: .12 }); if (up) g.flash(LIFT, .10, .05, '#dff6fa');
}

// ================================================================ B2 密室剖面与心跳
const HB = [19.162, 19.762, 20.362, 20.962, 21.262], HE = [19.312, 19.912, 20.512, 21.112, 21.337];
const front = dt => dt <= 0 ? 0 : 1330 * (1 - Math.exp(-dt * 2.7));                 // 波前半径（图纸单位）
const reach = r => -Math.log(1 - r / 1330) / 2.7;                                    // 波前到达 r 的用时
const beatEnv = dt => dt < 0 ? 0 : dt < .034 ? E.outQuad(dt / .034) : Math.exp(-(dt - .034) * 10.5);
const RR = [263, 281, 301];                                                          // 三层约束环半径
/** 与 B3 共用：末搏荡开的黑框圆环半径 */
const irisR = t => kf(t, [[21.337, 0], [21.41, 150, E.outQuad], [21.50, 396, E.outCubic], [21.62, 372, E.ioCubic]]);
const b2view = t => { const z = go(t, 18.86, 21.262, .785, .846, E.sine) * (1 + .016 * Math.max(...HB.map(a => beatEnv(t - a)))) * lerp(1, 1.34, tw(t, 21.262, 21.41, E.inCubic)); return { z, cx: 960, cy: go(t, 18.86, 21.262, 492, 500, E.sine) + 40 * tw(t, 21.262, 21.41, E.ioCubic) }; };
function b2heart(t) {
  let b = 0, e = 0, last = -9; HB.forEach(a => { b = Math.max(b, beatEnv(t - a)); if (t >= a) last = a; }); HE.forEach(a => { e = Math.max(e, beatEnv(t - a)); if (t >= a) last = Math.max(last, a); }); const tail = smooth(21.2, 21.34, t), v = Math.max(b, e * .46), dt = t - last, q = v;
  const hot = [0, 1, 2].map(i => { let h = 0; HB.forEach(a => h = Math.max(h, kick(t, a + reach(RR[i]), .34, 1.5))); HE.forEach(a => h = Math.max(h, .38 * kick(t, a + reach(RR[i]), .24, 1.5))); return h; });
  const ang = [0, 1, 2].map(i => stairs(t, HB.map(a => a + reach(RR[i])), HB.concat(0).map((_, n) => n * [12, -9, 15][i] * Math.PI / 180), .13, k => E.outBack(k, 2.6)));
  return { open: v * 1.05 + tail * .35, beat: v, glow: .9 + 1.35 * v + tail * 1.3, tight: clamp(v * 1.6 + tail), hot, rings: ang, lock: { y: .17 * Math.exp(-dt * 7) * Math.abs(Math.sin(dt * 17)) * (dt < 1 ? 1 : 0) * (HE.includes(last) ? .5 : 1), r: .09 * Math.exp(-dt * 8) * Math.sin(dt * 34) * (dt < 1 ? 1 : 0) }, shake: (s, i) => { const k = .055 * q * Math.sin(Math.PI * s), p = dt * (92 + i * 11); return [k * Math.sin(p + s * 21 + i * 2), k * .8 * Math.cos(p * 1.13 + s * 17)]; } };
}
// 稿纸字格：乗り込め｜ココロの｜奪還戦，基线对齐
const ROW = (() => { const ch = line('b2').chars, T = line('b2').times, big = i => i >= 4 && i <= 6, gap = { 4: 30, 8: 30 }, w = i => big(i) ? 114 : 95; let x = 0; const o = ch.map((c, i) => { x += gap[i] || 0; const r = { c, i, t: T[i], w: w(i), x: x + w(i) / 2, big: big(i) }; x += w(i); return r; }); o.forEach(r => { r.x -= x / 2; r.y = 484 - r.w / 2; }); return o; })();
const GROUP = [[0, 3, 'BREACH'], [4, 7, 'HEART'], [8, 10, 'RECAPTURE']];
function b2row(c, t) {
  const out = tw(t, 21.19, 21.262, E.inCubic), x0 = ROW[0].x - ROW[0].w / 2 - 26, x1 = ROW[10].x + ROW[10].w / 2 + 26; if (out >= 1) return;
  const base = tw(t, 18.86, 18.96, E.outCubic) * (1 - out); c.strokeStyle = INK; c.lineWidth = 1.8; c.beginPath(); c.moveTo(lerp(0, x0, base), 488); c.lineTo(lerp(0, x1, base), 488); c.stroke();
  for (const r of ROW) {
    const born = 18.872 + Math.abs(r.i - 5) * .014, k = tw(t, born, born + .07, E.outCubic) * (1 - out), dt = t - r.t; if (k <= 0) continue; const hot = clamp(1 - (dt - .06) / .36), on = dt >= -.02;
    cell(c, r.x, r.y, r.w - 5, r.w - 5, { k, lw: r.big ? 1.6 : 1.1, col: r.big ? INK : '#4c5a62', a: r.big ? .9 : .7 }); if (!on || out > 0 && k < .05) continue;
    const q = clamp((dt + .02) / .085), xw = r.x - r.w / 2 + r.w * E.outCubic(q), sz = r.w * .93; c.save(); c.beginPath(); c.rect(r.x - r.w / 2 - 4, r.y + r.w / 2 - r.w * k - 2, xw - r.x + r.w / 2 + 4, r.w * k + 4); c.clip(); c.fillStyle = INK; c.translate(r.x, r.y); if (out) c.translate(0, r.w * out * .5); glyph(c, r.c, sz, { weight: r.big ? 900 : 600, sx: r.big ? 1 : .96 }); c.restore();
    if (q < 1) { c.fillStyle = 'rgba(18,190,202,.20)'; c.fillRect(r.x - r.w / 2, r.y - r.w / 2, xw - r.x + r.w / 2, r.w); c.fillStyle = '#0fb9c6'; c.fillRect(xw - 1.6, r.y - r.w / 2 - 12, 3.2, r.w + 24); }
    if (dt > 0 && hot > 0) { c.globalAlpha = hot * (1 - out); c.strokeStyle = r.big ? C.red : INK; const g = 5 + 9 * (1 - E.outExpo(clamp(dt / .2))); frame(c, r.x, r.y, r.w + g, r.w + g, dt < .1 ? 0 : clamp((dt - .1) / .32), r.big ? 3.2 : 2.4); c.globalAlpha = 1; }
  }
  for (const [a, b, s] of GROUP) { const k = tw(t, ROW[b].t + .10, ROW[b].t + .24, E.outQuart) * (1 - out); brace(c, ROW[a].x - ROW[a].w / 2 + 5, ROW[b].x + ROW[b].w / 2 - 5, 508, s, k, s === 'HEART' ? { color: C.red, lw: 2.4, weight: 700, size: 16 } : { size: 15 }); }
}
function B2(g, t) {
  const v = b2view(t), P2 = plan(g), H2 = b2heart(t), wipe = go(t, 18.845, 18.99, 380, 1500, E.outQuad); g.post.lb = LB;
  sheet(g, { c: PAPER, ox: v.cx, oy: v.cy, z: v.z, shade: .09 });
  const world = fn => { g.save(); g.translate(v.cx, v.cy); g.scale(v.z); fn(); g.restore(); }, still = (tx, u) => g.tex(tx, { x: PLAN[0], y: PLAN[1], w: PLAN[2], h: PLAN[3], ax: 0, ay: 0, fx: 'vec4 q=texture(tMap,uv,-.75);float d=length((uv*vec2(2480.,1040.)-vec2(1240.,480.)));float m0=S(uW,uW-70.,d);c=mix(q.rgb,vec3(.89,.07,.16)*q.a,S(uW-150.,uW,d)*.8);a=q.a;m*=m0;', u: { uW: u } });
  world(() => still(P2.lines, wipe)); heartCell(g).render(g, v, H2, {}); const scan = -SEC.out + 239 * (t - 19.462) / .3; world(() => {
    still(P2.front, wipe + 160);
    g.ink(c => {
      // 扫测线读过的刻度逐拍点亮
      const lit = Math.floor((scan + SEC.out + 1) / 239 + 2 + 1e-3), k = kick(t, 18.862 + Math.floor((t - 18.862) / .3) * .3, .2, 2); for (let i = 0; i <= Math.min(lit, 8); i++) { const x = -SEC.out + (i - 2) * 239, now = i === lit; c.fillStyle = now ? `rgb(${lerp(53, 235, k)},${lerp(224, 252, k)},${lerp(230, 255, k)})` : '#27b9c3'; c.fillRect(x - (now ? 3.4 : 2.2), SEC.floor - 25, now ? 6.8 : 4.4, 25); if (Math.abs(x) < 480) c.fillRect(x - (now ? 3.4 : 2.2), SEC.top - 27, now ? 6.8 : 4.4, 24); if (i > 0) c.fillRect(x - 239, SEC.floor - 3.4, 239, 3.4); if (i > 2 && i <= 6) c.fillRect(x - 239, SEC.top - 4.4, 239, 3.4); }
      // 顶部：密室净宽读数，随心跳被撑大
      const d = H2.beat * 6.4 + smooth(21.2, 21.27, t) * 9.9, jump = d > .6, ex = 3 + d * 1.6, y = -388; c.strokeStyle = jump ? C.red : '#5f6d75'; c.lineWidth = jump ? 2 : 1.1; c.beginPath(); c.moveTo(-430 - ex, y); c.lineTo(-118, y); c.moveTo(118, y); c.lineTo(430 + ex, y); c.stroke(); for (const s of [-1, 1]) ln(c, s * (430 + ex) - 7, y + 7, s * (430 + ex) + 7, y - 7, 2.2, jump ? C.red : INK); mono(c, `7 640 +${(d + .001).toFixed(1)}`, 0, y + 9, { size: 25, weight: 700, color: jump ? C.red : INK, align: 'c', track: .04 });
      for (const s of [-1, 1]) { c.globalAlpha = tw(t, 18.895, 18.95, E.lin); drone(c, s * (756 + 1.5 * n1(t * .9, s + 3)), -110 + 3.2 * Math.sin(t * 2.1 + s), .98, s); c.globalAlpha = 1; }
      b2row(c, t);
    });
  });
  const wv = [...HB.map((a, i) => { const dt = t - a; return dt > 0 && dt < 1.1 ? { R: front(dt), k: (i > 3 ? 44 : 38) * Math.exp(-dt * 1.7), w: 44 + 70 * dt, r: 1.0 * Math.exp(-dt * 1.2) } : null; }), ...HE.map(a => { const dt = t - a; return dt > 0 && dt < .7 ? { R: front(dt), k: 11 * Math.exp(-dt * 2), w: 36 + 50 * dt, r: .42 * Math.exp(-dt * 2.6) } : null; })].filter(Boolean); if (wv.length) pulse(g, { ...v, waves: wv, inner: 338 });
  g.ink(c => { // 冷青扫测线
    const x = v.cx + scan * v.z, a = tw(t, 18.88, 18.95, E.lin) * (1 - smooth(21.2, 21.26, t)); if (a > 0) { const gr = c.createLinearGradient(x - 90, 0, x, 0); gr.addColorStop(0, 'rgba(16,186,198,0)'); gr.addColorStop(1, 'rgba(16,186,198,.16)'); c.globalAlpha = a; c.fillStyle = gr; c.fillRect(x - 90, 128, 90, 824); ln(c, x, 128, x, 952, 1.6, '#12bac6'); const hit = kicks(t, [19.462, 20.662], .22, 2); if (hit > 0) { c.globalAlpha = hit; ln(c, x, v.cy + SEC.roof * v.z - 16, x, v.cy + SEC.floor * v.z + 16, 6, '#35e0e6'); } c.globalAlpha = a; for (const y of [SEC.top, 0, SEC.bot]) { c.fillStyle = '#12bac6'; c.fillRect(x - 4, v.cy + y * v.z - 4, 8, 8); } c.globalAlpha = 1; }
    if (t > 21.337) window3(c, 960, v.cy, irisR(t));
  });
  g.shake([...HB.map(a => [a, 9, .16]), ...HE.map(a => [a, 3, .1])], 2); Object.assign(g.post, { bloom: .5, thr: 1.02, vig: .16, zoom: 1 });
}
/** 圆窗的黑框白线（B2 末搏 → B3） */
function window3(c, x, y, r, inside = '#0d1215') { if (r <= 0) return; const w = Math.min(26, 6 + r * .14); if (inside) { c.fillStyle = inside; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } ring(c, x, y, r + w / 2, w, '#050708'); ring(c, x, y, r + w * .36, Math.max(1.6, w * .11), '#f4f8fa'); ring(c, x, y, r + w + 1, 1.2, 'rgba(244,248,250,.65)'); }

// ================================================================ B3 圆窗钉人与窗外三连换
const PALM = [1092, 505], W1 = 22.162, W2 = 22.462, W3 = 22.762, LK = 21.862;
function pageTex(g, side) { // 画册页：626×900，左页内侧=右
  return g.still('b3.page' + side, 1252, 1800, c => {
    c.scale(2, 2); const L = side < 0, w = 626, h = 900, gr = c.createLinearGradient(L ? 0 : w, 0, L ? w : 0, h * .3); gr.addColorStop(0, '#eef2f4'); gr.addColorStop(.7, '#dde4e7'); gr.addColorStop(1, '#a9b4ba'); c.fillStyle = gr; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.globalAlpha = .05 + .05 * h1(i); c.fillStyle = h1(i + 7) > .5 ? '#fff' : '#8c989f'; c.fillRect(h1(i * 3.1) * w, h1(i * 5.7) * h, 1 + 9 * h1(i * 1.9), .8); } c.globalAlpha = 1;
    const ox = L ? 42 : 584, d = L ? 1 : -1, al = L ? 'l' : 'r'; serif(c, L ? '07' : '08', L ? 20 : w - 14, L ? 640 : 250, { size: 520, weight: 200, color: '#c6cfd4', align: al, track: -.05, sx: .82 });
    c.strokeStyle = '#6b7780'; c.lineWidth = 1; for (const y of [34, 812]) { c.beginPath(); c.moveTo(42, y); c.lineTo(584, y); c.stroke(); } c.beginPath(); c.moveTo(ox + d * 356, 34); c.lineTo(ox + d * 356, 812); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(ox, 34); c.lineTo(ox + d * 58, 34); c.stroke();
    mono(c, L ? 'PLATE 07' : 'PLATE 08', L ? 410 : ox, 58, { size: 13, color: '#4c5a62', align: al }); mono(c, L ? 'FIG. A' : 'FIG. A – REVERSED', ox, 834, { size: 13, color: '#4c5a62', align: al }); serif(c, L ? '翻花 · 牵' : '翻花 · 牵（反）', ox, 851, { size: 17, weight: 600, color: '#6b7780', align: al, track: .1 }); reg(c, ox + d * 356, 834, 9, 1, '#6b7780');
  });
}
const negTex = g => g.still('b3.neg', 1920, 1080, c => { c.lineWidth = 2; c.strokeStyle = '#12181c'; c.beginPath(); for (let x = -1100; x < 3000; x += 24) { const b = Math.floor((x + 1100) / 24) % 5 === 0; if (b) continue; c.moveTo(x, 0); c.lineTo(x - 700, 1080); } c.stroke(); c.lineWidth = 9; c.beginPath(); for (let x = -1100; x < 3000; x += 120) { c.moveTo(x, 0); c.lineTo(x - 700, 1080); } c.stroke(); const pr = (x, y, m) => { for (const [i, ch] of ['妄', '想'].entries()) { c.save(); c.translate(x, y + i * 356); c.scale(m, 1); c.lineJoin = 'round'; glyph(c, ch, 362, { weight: 900, sx: 1.16, mode: 'fill' }); c.strokeStyle = '#eaf0f2'; c.fillStyle = '#12181c'; glyph(c, ch, 362, { weight: 900, sx: 1.16, mode: 'stroke', lw: 30 }); c.fillStyle = '#0b1013'; glyph(c, ch, 362, { weight: 900, sx: 1.16 }); c.restore(); } }; pr(282, 414, 1); pr(1638, 310, -1); });
const b3win = t => { const k = tw(t, 22.93, 23.052, E.inCubic); return { x: lerp(960, PALM[0], k), y: lerp(540, PALM[1], k), r: lerp(irisR(t), 7, E.outQuad(k)), k }; };
const M18S = .72, m18 = (x, y) => [960 + (x - 884) * M18S, 540 + (y - 770) * M18S];
function b3world0(g, t) { // 画册两页、小线稿
  g.gen('float d=length((P-vec2(960.,560.))/vec2(1250.,760.));vec3 c=mix(vec3(.098,.122,.137),vec3(.018,.024,.028),S(.1,1.,d));c*=1.+.10*(vn(P*.4)-.5)+.3*(fbm(P*.004)-.5);o=vec4(c,1.);', {}, 'none');
  const f = i => { const a = 21.41 + i * .012, k = E.outExpo(inv(a - .03, a + .17, t)), v = (E.outExpo(inv(a - .03, a + .17, t + .008)) - E.outExpo(inv(a - .03, a + .17, t - .008))) * 760; return [1 - k, v]; }, dr = go(t, 21.6, 22.162, 0, 7, E.lin);
  for (const s of [-1, 1]) { const [o, v] = f(s > 0 ? 1 : 0), x = 960 + s * (596 + 760 * o - dr), y = s < 0 ? 570 : 516; g.tex(g.blank, { x: x + 10, y: y + 20, w: 640, h: 914, fill: '#000', fx: 'vec2 q=abs(uv-.5)*vec2(640.,914.)-vec2(300.,437.);float d=length(max(q,0.));c=vec3(0.);a=.62*exp(-d*d/900.);' }); g.tex(pageTex(g, s), { x, y, w: 626, h: 900, blur: v > 6 ? [v * 1.3, 0] : null }); }
  return dr;
}
const FIG = { h: 208, x: 330, y: [800, 746] };                                       // 小线稿：离画心的距离、脚底高
function b3figs(g, t, dr) {
  const pull = t < LK ? 0 : 64 * Math.exp(-(t - LK) * 5.2) * Math.abs(Math.cos((t - LK) * 15)) * (1 - Math.exp(-(t - LK) * 90)) + 22 * E.outExpo(inv(LK, LK + .12, t)), lean = t < LK ? 0 : .13 * Math.exp(-(t - LK) * 5) * Math.cos((t - LK) * 15) + .02, a = tw(t, 21.47, 21.52, E.lin), out = [];
  const P = [-1, 1].map(s => { const x0 = 960 + s * (660 - dr); return { s, x0, y: s < 0 ? FIG.y[0] : FIG.y[1], x: x0 - s * pull }; }), sc = FIG.h / 1674;
  g.ink(c => { for (const { s, x0, x, y } of P) { ln(c, x0 - 78, y + 1, x0 + 78, y + 1, 1.6, '#12181c'); for (let i = 0; i < 9; i++) ln(c, x0 - 72 + i * 18, y + 2, x0 - 80 + i * 18, y + 11, 1, '#6b7780'); c.fillStyle = 'rgba(18,24,28,.30)'; c.beginPath(); c.ellipse(x, y + 1, 36, 4, 0, 0, TAU); c.fill(); const X = x0 + s * 104; ln(c, X, y - FIG.h, X, y, 1.1, '#5f6d75'); ln(c, X - 6, y - FIG.h, X + 6, y - FIG.h, 1.8, '#12181c'); ln(c, X - 6, y, X + 6, y, 1.8, '#12181c'); mono(c, '1 580', X + s * 12, y - FIG.h / 2, { size: 13, color: '#4c5a62', align: 'c', rot: -Math.PI / 2 }); if (t >= LK) { ln(c, x0, y + 22, x, y + 22, 2.4, C.red); ln(c, x0, y + 15, x0, y + 29, 1.6, C.red); poly(c, [[x, y + 22], [x + s * 11, y + 16], [x + s * 11, y + 28]], true); c.fillStyle = C.red; c.fill(); } } }, { a });
  for (const { s, x0, x, y } of P) {
    const q = { pin: [620, 1818], s: sc, flip: s > 0, y, sat: 0, con: 1.25, exp: .98 };
    if (t >= LK) g.art('G01', { ...q, x: x0, a: .34, fill: '#7d8a92', fillA: 1, fx: 'a*=step(.52,fract((scr.x+scr.y)*.16));' }); g.art('G01', { ...q, x, a, rot: -s * lean, shadow: { x: -s * 4, y: 3, b: 4, a: .22 } }); const H = [150 * sc, -818 * sc], ca = Math.cos(-s * lean), sa = Math.sin(-s * lean), hx = -s * H[0]; out.push([x + hx * ca - H[1] * sa, y + hx * sa + H[1] * ca]);
  }
  return out;
}
function b3threads(c, t, hands) { // 从 M18 手上拉出的猩红丝线：松垂 → 重拍绷直
  const born = tw(t, 21.50, 21.60, E.outQuart), T = t < LK ? 0 : E.outExpo(inv(LK, LK + .05, t)), dt = t - LK; if (born <= 0) return;
  const S0 = [[[[694, 836], [404, 884]], [[664, 797], [404, 733]]], [[[1180, 846], [1364, 852]], [[1172, 789], [1364, 757]]]]; c.lineCap = 'round';
  hands.forEach((h, i) => S0[i].forEach(([a, b], j) => { const A = m18(...a), B = m18(...b), s = i ? 1 : -1, rim = [960 + s * Math.sqrt(398 * 398 - (B[1] - 540) ** 2), B[1]], sag = (j ? 150 : 86) * (1 - T), N = 40, pts = [A]; const v = dt > 0 ? 11 * Math.exp(-dt * 9) : 0; const E1 = [lerp(rim[0], lerp(A[0], h[0], .42), 0), lerp(rim[1], A[1] + (h[1] - A[1]) * (rim[0] - A[0]) / (h[0] - A[0]), T)]; for (let n = 0; n <= N; n++) { const u = n / N; if (u > born) break; const q = 4 * u * (1 - u); pts.push([lerp(E1[0], h[0], u), lerp(E1[1], h[1], u) + sag * q + v * Math.sin(Math.PI * u * (3 + j)) * Math.sin(dt * 210 + j * 2)]); }
    c.strokeStyle = 'rgba(10,6,8,.35)'; c.lineWidth = 3; poly(c, pts.map(([x, y]) => [x + 2, y + 7])); c.stroke(); c.strokeStyle = C.red; c.lineWidth = j ? 2.3 : 3.1; poly(c, pts); c.stroke(); if (T > 0) { c.strokeStyle = `rgba(255,150,160,${.75 * kick(t, LK, .22, 1.5)})`; c.lineWidth = 1.2; c.stroke(); } if (born >= 1 && !j) { c.strokeStyle = C.red; c.lineWidth = 2; c.beginPath(); c.arc(h[0], h[1], 5, 0, TAU); c.stroke(); } }));
}
function b3window(g, t, w, base = 1) { // 圆窗内：纹丝不动的 M18
  const q = kick(t, LK, .07, 1), dx = 3 * q * Math.sin(t * 400), s = M18S * w.r / 372 * (w.k > 0 ? 1 : 372 / w.r), u = { uWn: [w.x, w.y, w.r, 0] };
  g.gen('float d=length(P-uWn.xy);vec2 q=(P-uWn.xy)/uWn.z;vec3 c=mix(vec3(.150,.182,.200),vec3(.030,.040,.046),S(.0,1.05,length(q-vec2(-.18,-.30))));c*=1.+.12*(vn(P*.5)-.5);float a=S(uWn.z+1.,uWn.z-1.,d);o=vec4(c*a,a);', u);
  g.art('M18', { x: w.x + dx, y: w.y, pin: [884, 770], s, sat: .34, keep: 1, exp: 1.10, con: 1.14, mul: '#eaf6fa', rim: { c: '#eaf7fb', w: 7 * s / M18S, k: .5, dir: [-.7, -.7] }, fx: 'float d=length(scr-uWn.xy);a*=S(uWn.z+1.,uWn.z-1.,d);float v=d/uWn.z;c*=1.-.72*S(.62,1.02,v)*mix(1.,.25,red);', u });
  g.ink(c => { window3(c, w.x, w.y, w.r, null); if (w.r > 60) { ticks(c, w.x, w.y, w.r + 24, { n: 120, major: 10, s: 4, l: 10, w: 1, col: 'rgba(200,212,218,.7)' }); } });
}
function dial(c, t, k, x, y, R) { // 锁上的一圈冷白测距刻度环
  const e = E.outExpo(k), r = R * lerp(1.32, 1, e), a = lerp(-.5, 0, E.outBack(clamp(k * 1.2), 1.4)); c.save(); c.globalAlpha = clamp(k * 5); ring(c, x, y, r + 22, 44, 'rgba(7,9,11,.88)'); ring(c, x, y, r, 1.4, '#e6ecef'); ring(c, x, y, r + 44, 2.4, '#f4f8fa'); ticks(c, x, y, r + 42, { n: 180, major: 5, s: 9, l: 18, w: 1.3, col: '#dfe6e9', a0: a }); ticks(c, x, y, r + 42, { n: 36, major: 3, s: 18, l: 27, w: 2.4, col: '#f4f8fa', a0: a }); for (let i = 0; i < 12; i++) { const q = i / 12 * TAU + a + .045; c.save(); c.translate(x + Math.cos(q) * (r + 9), y + Math.sin(q) * (r + 9)); c.rotate(q + Math.PI / 2); mono(c, String(i * 30).padStart(3, '0'), 0, 4, { size: 11, color: '#cfd8dc', align: 'c' }); c.restore(); }
  c.restore();
}
function B3(g, t) {
  g.post.lb = LB; const w = b3win(t), W0 = t < W1; let hands = null, front0 = '#12181c';
  if (W0) { const dr = b3world0(g, t); hands = b3figs(g, t, dr); }
  else if (t < W2) { front0 = '#f4f8fa'; const n = Math.floor(t * 60), z = lerp(1.10, 1, E.outExpo(inv(W1, W1 + .16, t)));
    g.gen(`vec2 q=P-uC.xy;float l=length(q);float w=1.-uC.z*uC.z/(l*l+1.)*.62;vec2 p=q*w/uZ+uJ;vec2 c=abs(fract(p/108.+.5)-.5)*108.;float e=min(c.x,c.y);vec2 c2=abs(fract(p/27.+.5)-.5)*27.;float e2=min(c2.x,c2.y);float d=l/1100.;vec3 b=mix(vec3(.052,.070,.080),vec3(.018,.024,.029),S(.2,1.,d));vec3 cy=vec3(.21,.88,.90);b+=cy*S(1.1,.2,e2)*.05;b+=cy*S(1.5,.4,e)*.42;float cr=S(1.8,.7,min(max(c.x-9.,c.y),max(c.y-9.,c.x)));b+=cy*cr*1.1;b+=cy*exp(-pow((l-uC.z*1.12)/90.,2.))*.10;o=vec4(b,1.);`, { uC: [960, 540, 398], uZ: z, uJ: [(h1(n) - .5) * 9, (h1(n + 3) - .5) * 7] }, 'none');
    g.ink(c => { const seen = new Set(); for (let i = 0; i < 34; i++) { const gx = Math.floor(h2(i, 1) * 17) - 8, gy = Math.floor(h2(i, 2) * 7) - 3; if (seen.has(gx * 20 + gy)) continue; seen.add(gx * 20 + gy); const X0 = gx * 108, Y0 = gy * 108, l0 = Math.hypot(X0, Y0) || 1, l = (l0 + Math.sqrt(l0 * l0 + 4 * .62 * 398 * 398)) / 2, x = 960 + X0 / l0 * l, y = 540 + Y0 / l0 * l; if (l < 470 || x < 40 || x > 1800 || y < 160 || y > 930 || (x < 620 && y < 420) || (x > 1230 && y > 760)) continue; const on = h2(n, i) > .3; if (on) { mono(c, (h2(n, i + 40) * 1999 - 999).toFixed(1).padStart(6, ' '), x + 10, y - 9, { size: 13, color: '#9fe9ec' }); mono(c, (h2(n, i + 80) * 999).toFixed(1), x + 10, y + 19, { size: 11, color: '#4f9298' }); } if (h2(Math.floor(t * 30), i) > .82) { c.fillStyle = '#e9feff'; c.fillRect(x - 7, y - 7, 14, 14); } else cross(c, x, y, 15, 5, 1.6, '#35e0e6'); } });
  } else if (t < W3) { const z = lerp(1.06, 1, E.outExpo(inv(W2, W2 + .16, t))); sheet(g, { c: '#eaf0f2', shade: .05 }); g.tex(negTex(g), { x: 960, y: 540, s: z }); }
  else { front0 = '#f4f8fa'; const R = w.r / 372, z = lerp(1.14, 1, E.outExpo(inv(W3, W3 + .14, t))) * R, a = 1 - w.k * w.k; g.fill('#050708'); g.gen('float d=length((P-uC.xy)/vec2(1300.,900.));o=vec4(vec3(.055,.012,.018)*exp(-d*d*5.)*uC.z,1.);', { uC: [w.x, w.y, a] }, 'none');
    g.ink(c => { c.globalAlpha = a; const rg = [452, 560, 690, 850, 1040]; rg.forEach((r, i) => { ring(c, w.x, w.y, r * z, i % 2 ? 1.6 : 4.5, C.red); }); ticks(c, w.x, w.y, 560 * z, { n: 120, major: 10, s: 14 * z, l: 40 * z, w: 1.6, col: C.red, inn: false }); ticks(c, w.x, w.y, 850 * z, { n: 180, major: 15, s: 12 * z, l: 46 * z, w: 1.6, col: '#8c1a26', inn: true }); for (const q of [0, 90, 180, 270]) { const an = q * Math.PI / 180; ln(c, w.x + Math.cos(an) * 410 * z, w.y + Math.sin(an) * 410 * z, w.x + Math.cos(an) * 1500 * z, w.y + Math.sin(an) * 1500 * z, 2.4, C.red); } for (let i = 0; i < 24; i++) { const an = i / 24 * TAU + .131; ln(c, w.x + Math.cos(an) * 690 * z, w.y + Math.sin(an) * 690 * z, w.x + Math.cos(an) * 1400 * z, w.y + Math.sin(an) * 1400 * z, 1, '#5a0a12'); const tx = w.x + Math.cos(an - .13) * 612 * z, ty = w.y + Math.sin(an - .13) * 612 * z; if (Math.abs(ty - 540) > 20 && !(tx < 660 && ty < 470) && !(tx > 1290 && ty > 780)) mono(c, String((i * 15 + 7) % 360).padStart(3, '0'), tx, ty + 4, { size: 13, color: '#e3122a', align: 'c' }); }
      const lk = E.outExpo(inv(W3, W3 + .10, t)), o = lerp(90, 0, lk); c.globalAlpha = 1 - tw(t, 22.95, 23.0, E.lin); c.strokeStyle = '#f4f8fa'; c.lineWidth = 5; c.beginPath(); for (const [x, y, a, b] of [[470 - o, 152 - o, 1, 1], [1450 + o, 152 - o, -1, 1], [470 - o, 928 + o, 1, -1]]) { c.moveTo(x + a * 54, y); c.lineTo(x, y); c.lineTo(x, y + b * 54); } c.stroke(); }); }
  // 窗与环
  if (t >= LK && t < W3) g.ink(c => dial(c, t, inv(LK, LK + .11, t), w.x, w.y, 404)); b3window(g, t, w);
  if (W0) g.ink(c => b3threads(c, t, hands));
  const wh = tw(t, 22.985, 23.03, E.inQuad); if (wh > 0) g.gen('float d=length(P-uD.xy);float a=S(uD.z+1.2,uD.z-1.2,d)*uD.w;o=vec4((vec3(1.,1.03,1.05)*1.5*a+vec3(.65,.95,1.)*(exp(-d/26.)*.8+exp(-d/120.)*.22)*uD.w),a);', { uD: [w.x, w.y, Math.max(7, w.r), wh] });
  // 唱词
  g.ink(c => { const neg = t >= W2 && t < W3, sink = 1 - tw(t, 22.95, 23.02, E.inQuad); if (sink <= 0) return; c.globalAlpha = sink;
    if (neg) { c.fillStyle = '#eaf0f2'; c.fillRect(40, 134, 520, 92); c.fillRect(1366, 850, 520, 96); c.strokeStyle = '#12181c'; c.lineWidth = 3; c.strokeRect(40, 134, 520, 92); c.strokeRect(1366, 850, 520, 96); lyric(c, t, { id: 'b3', from: 0, to: 2, x: 58, y: 180, size: 80, color: C.red, a: sink }); lyric(c, t, { id: 'b3', from: 2, to: 6, x: 230, y: 180, size: 76, weight: 600, color: '#12181c', a: sink }); }
    else { lyric(c, t, { id: 'b3', from: 0, to: 2, x: 92, y: 252, size: 186, track: -.02, color: C.red, sx: .96, a: sink, life: .5 }); lyric(c, t, { id: 'b3', from: 2, to: 6, x: 96, y: 408, size: 90, weight: 600, color: front0, a: sink }); }
    lyric(c, t, { id: 'b3', from: 6, to: 11, x: 1868, y: neg ? 898 : 862, size: neg ? 88 : 116, weight: 900, align: 'r', track: -.03, sizes: (i, ch) => 'ッュ'.includes(ch) ? .9 : 1, color: neg ? '#12181c' : '#f4f8fa', a: sink }); });
  // 开镜冷白光掠过左上暗角；世界硬切时的一记脉冲
  const fl = inv(21.40, 21.52, t); if (fl < 1) g.gen('vec2 q=P-vec2(uF*1500.-420.,0.);float d=dot(q,normalize(vec2(1.,.62)));float e=exp(-pow(d/170.,2.))+.5*exp(-pow((d+150.)/46.,2.));float m=S(1250.,120.,length(P*vec2(.72,1.2)));o=vec4(vec3(.86,.96,1.)*e*m*uK,0.);', { uF: E.outQuad(fl), uK: 1.7 * (1 - fl) }, 'add');
  g.flash(W1, .34, .05, '#bdf6f8'); g.flash(W2, .5, .05, '#ffffff'); g.flash(W3, .3, .05, '#e3122a'); g.shake([[21.41, 8, .14], [LK, 15, .2, 0], [W1, 6, .08], [W2, 6, .08], [W3, 9, .1]], 3); Object.assign(g.post, { bloom: .5, thr: .98, vig: .18, rad: W0 ? .05 * kick(t, 21.41, .1, 1) : 0 });
}

// ================================================================ B4 剖面墙按掌、归档、脉冲起势（到 24.31 为止与 B5 共用同一张页）
const WL = 1090, WR = 1270, HEAD = 1640, BL = 540, T4 = 24.08, TAPE = 23.662, SL = .34;
const S4 = t => feed(t - T4), BEATS = [[24.08, 88], [24.262, 104], [24.562, 100], [24.862, 104], [25.162, 100], ...Array.from({ length: 9 }, (_, i) => [25.462 + i * .15, (i % 2 ? .76 : 1) * (150 + 12.5 * i)])];
const PULSE = line('b4').chars.slice(0, 7).map((c, i) => ({ c, t: line('b4').times[i] }));
function wallTex(g) { // 深色剖面墙：饰面、骨料、钢筋
  return g.still('b4.wall', (WR - WL + 40) * 2, 1800, c => {
    c.scale(2, 2); c.translate(20, 0); const w = WR - WL, h = 900; c.fillStyle = '#12181d'; c.fillRect(0, 0, w, h); c.save(); c.beginPath(); c.rect(22, 0, w - 38, h); c.clip(); c.strokeStyle = '#3d4a53'; c.lineWidth = 1.6; c.beginPath(); for (let y = -200; y < h + 200; y += 17) { c.moveTo(0, y + 180); c.lineTo(w, y); } c.stroke(); for (let i = 0; i < 260; i++) { const x = 26 + h1(i * 3.3) * (w - 48), y = h1(i * 7.1) * h, r = 1.2 + 4.2 * h1(i * 1.7) ** 2; c.fillStyle = '#12181d'; c.strokeStyle = '#56646d'; c.lineWidth = 1; c.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + i, q = r * (1 + .5 * h1(i + k * 9)); k ? c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); c.stroke(); } c.restore();
    for (const x of [48, w - 44]) { ln(c, x - 3, 0, x - 3, h, 1.3, '#8c99a1'); ln(c, x + 3, 0, x + 3, h, 1.3, '#8c99a1'); for (let y = 40; y < h; y += 92) { dot(c, x + (x < 90 ? 11 : -11), y, 6.5, '#aeb9bf'); dot(c, x + (x < 90 ? 11 : -11), y, 3, '#12181d'); } } c.fillStyle = '#05080a'; c.fillRect(0, 0, 9, h); c.fillRect(w - 6, 0, 6, h); ln(c, 10.5, 0, 10.5, h, 1.6, '#cfd8dc'); ln(c, 21, 0, 21, h, 1.2, '#7d8a92'); ln(c, w - 8, 0, w - 8, h, 1.4, '#aeb9bf'); ln(c, w - 16, 0, w - 16, h, 1, '#56646d');
  });
}
function roomTex(g) { // 空置房间：白细线一点透视 + 空心对角线
  return g.still('b4.room', 1300, 1648, c => {
    c.scale(2, 2); c.lineJoin = 'miter'; const [x0, y0, x1, y1] = [0, 44, 680, 778], [a0, b0, a1, b1] = [168, 192, 470, 604], w = '#e8eef0'; c.strokeStyle = w; c.lineWidth = 1.5; c.strokeRect(a0, b0, a1 - a0, b1 - b0); c.beginPath(); for (const [p, q, r, s] of [[x0, y0, a0, b0], [x1, y0, a1, b0], [x1, y1, a1, b1], [x0, y1, a0, b1]]) { c.moveTo(p, q); c.lineTo(r, s); } c.moveTo(x0, y0); c.lineTo(x1, y0); c.moveTo(x0, y1); c.lineTo(x1, y1); c.stroke();
    c.globalAlpha = .5; c.lineWidth = 1; c.beginPath(); for (let i = 1; i < 6; i++) { const u = i / 6; c.moveTo(lerp(x0, x1, u), y1); c.lineTo(lerp(a0, a1, u), b1); } for (const u of [.3, .55, .78]) { const y = lerp(y1, b1, u); c.moveTo(lerp(x0, a0, u), y); c.lineTo(lerp(x1, a1, u), y); } c.stroke(); c.setLineDash([10, 7]); c.globalAlpha = .75; ln(c, a0, b0, a1, b1, 1, w); ln(c, a0, b1, a1, b0, 1, w); c.setLineDash([]); c.globalAlpha = 1;
    ln(c, 319, 92, 319, 150, 1.5, w); c.strokeStyle = w; c.lineWidth = 1.5; c.beginPath(); c.arc(319, 172, 22, Math.PI, 0); c.closePath(); c.stroke(); // 没亮的灯
    ln(c, 0, 20, 650, 20, 1.2, '#1b2328'); for (const x of [4, 640]) ln(c, x - 6, 26, x + 6, 14, 2, '#12181c'); mono(c, '4 800', 330, 14, { size: 13, color: '#1b2328', align: 'c' }); c.fillStyle = '#12181c'; c.fillRect(34, 66, 92, 26); mono(c, 'VACANT', 80, 84, { size: 14, weight: 700, color: '#eef3f5', align: 'c' }); serif(c, '空置', 140, 79, { size: 24, weight: 900, color: '#12181c' });
  });
}
function page4(g, t) {
  const q = t < 23.093 ? 1 : t < 23.126 ? -.38 : 0, dx = 22 * q, dy = 15 * q; sheet(g, { c: '#8e9ba3', shade: .20, sx: -.75, sy: -.55, fib: .7, blot: .12, grid: { s: 36, k: 5, a: .17, b: .34, lc: '#3f4b53', x: dx, y: dy } });
  g.gen('float d=dot(P-vec2(240.,128.),normalize(vec2(.80,.60)));float a=S(-60.,260.,d)*S(760.,420.,d);o=vec4(vec3(.93,.98,1.)*a*.12,0.);', {}, 'add');
  g.tex(roomTex(g), { x: WR, y: 128 + dy * .4, w: 650, h: 824, ax: 0, ay: 0, a: .9 }); const pg = t => Math.floor(t * 20), j = (s, a) => (h2(pg(t), s) - .5) * a;
  // 上一句印在房间下部，修正带与归档章
  g.ink(c => { ln(c, WR, BL, 1920, BL, 2, t < T4 ? '#12181c' : 'rgba(18,24,28,.45)'); for (let x = WR + 30; x < 1920; x += 30) ln(c, x, BL - 5, x, BL + 5, 1, 'rgba(18,24,28,.6)'); const L = line('b3'); lyric(c, t, { chars: L.chars.slice(0, 6), times: -1e3, x: 1306, y: 736, size: 82, weight: 900, track: -.02, color: '#12181c' }); lyric(c, t, { chars: L.chars.slice(6), times: L.chars.slice(6).map((_, i) => i < 5 ? -1e3 : L.times[6 + i]), x: 1306, y: 842, size: 82, weight: 900, track: -.05, color: '#12181c', boxColor: '#12181c' }); });
  tape(g, { x: 1292, y: 853, len: 588, w: 104, rot: -.030, k: E.outCubic(inv(TAPE - .02, TAPE + .085, t)), seed: 4 });
  // 人物投影、墙、应力等值线
  g.art('M10', { x: WL + 2, y: PALM[1], pin: [1262, 610], s: .64, a: .002, shadow: { x: 34, y: 18, b: 22, a: 270, c: '#141b20' } });
  g.tex(wallTex(g), { x: WL - 20, y: 90, w: WR - WL + 40, h: 900, ax: 0, ay: 0, fx: 'c*=1.+.22*exp(-pow((vUv.y-.46)/.22,2.));' });
  const g0 = E.outCubic(inv(23.08, 23.85, t)), g1 = clamp((t - 23.08) * .22); g.gen(`uniform vec4 uP; uniform vec2 uX; void main(){vec2 q=P-uP.xy;q.x+=1.;float r=length(q)+.001;float ins=S(uX.x,uX.x+1.5,P.x)*S(uX.y,uX.y-1.5,P.x);float d=r*pow(r/max(q.x,.5),.62);float R=uP.z;float ph=d/17.-uP.w*3.2;float w=fwidth(ph);float ln=S(w*1.25,w*.25,abs(fract(ph)-.5));float f=S(R,R*.72,d)*(.35+.65*exp(-d/150.));vec3 c=vec3(.32,.92,.95)*ln*f*1.25+vec3(.10,.52,.58)*exp(-d/46.)*.7*S(R,R*.5,d)+vec3(.5,.95,1.)*exp(-pow((d-R*.86)/7.,2.))*.5*(1.-S(150.,430.,R));o=vec4(c*ins,0.);}`, { uP: [WL + 6, PALM[1], 16 + 460 * g0, g1], uX: [WL + 10, WR - 7] }, 'add', 'b4.iso');
  stamp(g, { x: 1181, y: 768, k: clamp((t - (TAPE - .034)) / .05), w: 142, h: 250, rot: -.085, ground: '#12181d' });
  // 她：底缘压在黑边下，冷白硬轮廓光
  g.art('M10', { x: WL + 2, y: PALM[1], pin: [1262, 610], s: .64, sat: .62, keep: .9, exp: 1.06, con: 1.12, mul: '#f1f8fb', rim: { c: '#ffffff', w: 6, k: .95, dir: [-.9, -.35] }, rim2: { c: '#a8f3f7', w: 5, k: .5, dir: [1, -.1] }, grad: { p: [500, 560, 560, 960], a: '#ffffff', b: '#7f8b92', k: .8 } });
  // 掌心冷白光点（B3 圆窗缩成的那一点）
  const hot = 1 - tw(t, 23.09, 23.42, E.outQuad); g.gen('float d=length(P-uD.xy);o=vec4((vec3(1.,1.03,1.05)*S(uD.z+1.,uD.z-1.,d)*1.7+vec3(.62,.95,1.)*(exp(-d/24.)*.8+exp(-d/120.)*.26*uD.w))*(.45+.55*uD.w),0.);', { uD: [PALM[0], PALM[1], lerp(4.5, 9, hot), hot] }, 'add');
  g.ink(c => { // 受力读数：人不动，数在动
    const k = tw(t, 23.10, 23.2, E.outExpo), X = WR + 34, F = 2.41 + .06 * n1(t * 9, 3) + j(1, .05), Y = 288, cy = '#0b3f46'; c.globalAlpha = k; c.strokeStyle = '#0c5a62'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(WR + 28, PALM[1] - 96); c.lineTo(X + 26, Y); c.lineTo(X + 178, Y); c.stroke(); dot(c, WR + 28, PALM[1] - 96, 3.4, '#0c5a62'); mono(c, `P ${F.toFixed(2)}`, X + 34, Y - 10, { size: 24, weight: 700, color: cy }); mono(c, 'MPa', X + 146, Y - 10, { size: 13, color: cy }); mono(c, `∆ 0.0${Math.floor(3 + j(5, 5))} mm`, X + 34, Y + 21, { size: 14, color: cy });
    for (let i = -12; i <= 12; i++) { const v = 2.5 + 21 * Math.exp(-((i / 5.4) ** 2)) * (.62 + .38 * n1(t * 8 + i * .8, 7)) * E.outCubic(inv(23.12 + Math.abs(i) * .012, 23.3 + Math.abs(i) * .012, t)); ln(c, WR + 3, PALM[1] + i * 13, WR + 3 + v, PALM[1] + i * 13, i % 4 ? 1.3 : 2.2, '#0c5a62'); }
    // 左缘：墙高标尺与人物尺寸
    ruler(c, { x: 62, y: 168, len: 744, dir: 'v', step: 12, major: 10, s: 7, l: 18, side: 1, col: '#3f4b53', w: 1.2, label: v => String(300 - v * 3), size: 12, lcol: '#2b353b' }); c.globalAlpha = 1; });
}
/** 心电走纸 + 盖在写头上的字；dark=B5 的暗场配色 */
function strip(c, t, { x0 = WR, dark = false, a = 1 } = {}) {
  const p = ecg(t, { head: HEAD, y: BL, x0, S: S4, beats: BEATS, t0: T4 }), St = S4(t); c.save(); c.beginPath(); c.rect(x0, 128, 1920 - x0, 824); c.clip(); c.globalAlpha = a;
  for (let i = Math.floor((St - HEAD + x0) / 60); i <= Math.floor((St + 300) / 60); i++) { const x = HEAD - St + i * 60; if (x > x0 && x < 1920) ln(c, x, BL + 118, x, BL + (i % 5 ? 126 : 134), 1.2, dark ? '#2c363c' : 'rgba(18,24,28,.65)'); }
  if (dark) { ln(c, HEAD, BL, 1920, BL, 1.2, '#4a555c'); }
  c.lineJoin = 'miter'; c.miterLimit = 6; c.strokeStyle = C.red; c.lineWidth = 3.4 + .8 * inv(25.45, 25.6, t); poly(c, p); c.stroke();
  // 字：盖印在写头上，随纸滑走
  for (const q of PULSE) { const dt = t - q.t; if (dt < -.05) continue; const x = HEAD - Math.max(0, St - S4(q.t)) - 2; if (x < x0 - 90) continue; const col = dark ? '#eef3f5' : '#12181c', sz = 112, y = BL - 162; c.save(); c.translate(x, y); if (dt < 0) { c.strokeStyle = col; frame(c, 0, 0, sz * (1.4 + dt * -6), sz * (1.4 + dt * -6), 0, 2); } else if (dt < .05) { c.fillStyle = C.red; c.fillRect(-sz / 2, -sz / 2 - 2, sz, sz + 4); c.fillStyle = '#fff'; glyph(c, q.c, sz * .98, { weight: 900 }); } else { c.fillStyle = col; glyph(c, q.c, sz, { weight: 900, sx: .96 }); if (dt < .4) { c.globalAlpha = a * (1 - dt / .4); c.strokeStyle = col; frame(c, 0, 0, sz + 6, sz + 6, clamp((dt - .05) / .3), 2); } } c.restore(); }
  // 写头
  const hit = kicks(t, BEATS.map(b => b[0]), .12, 2), hy = p[0][1]; const up = E.outExpo(inv(25.45, 25.6, t)); ln(c, HEAD, BL - 196 - 78 * up, HEAD, BL + 112 + 70 * up, 1.4, dark ? '#7d8a92' : '#12181c'); c.fillStyle = dark ? '#dfe6e9' : '#12181c'; c.fillRect(HEAD - 1, hy - 9, 26, 18); poly(c, [[HEAD - 1, hy - 9], [HEAD - 13, hy], [HEAD - 1, hy + 9]], true); c.fill(); dot(c, HEAD, hy, 4.5 + 5 * hit, '#ff5566'); c.restore(); return p;
}
const cut = t => lerp(960, 2160, (24.262 - t) / .072);                                // 斜切带心：24.262 正过画心
function B4(g, t) {
  g.post.lb = LB; page4(g, t); if (t >= T4) g.ink(c => strip(c, t)); if (t > 24.18) burr(g, { x: cut(t), slant: SL, k: 1, cover: 1, wash: 1, seed: Math.floor(t * 60) % 97 });
  g.shake([[23.062, 5, .1], [23.126, 4, .08, 0], [TAPE, 7, .1, 0], [TAPE + .016, 13, .16, Math.PI / 2], [T4, 5, .1], [24.19, 8, .1, 0]], 5); Object.assign(g.post, { bloom: .5, thr: 1.0, vig: .26 });
}
// ================================================================ B5 通讯滤波：偏左竖窗 + 锯齿心率
const CW = { x0: 140, x1: 680, y0: 164, y1: 936, p0: 273.5, p1: 852.5 }, T03S = .47;
function B5(g, t) {
  g.post.lb = LB; const f = Math.floor(t * 60);
  if (t < 24.325) { page4(g, t); g.ink(c => strip(c, t)); burr(g, { x: cut(t), slant: SL, k: 1, cover: 1, wash: lerp(1.5, .5, inv(24.262, 24.325, t)), seed: f % 97 }); if (t > 24.305) g.fill('#04080a', .75); Object.assign(g.post, { bloom: .6, thr: .95, vig: .2 }); g.shake([[24.262, 14, .14, 0]], 5); return; }
  const op = E.outExpo(inv(24.345, 24.44, t)), rest = inv(24.325, 24.385, t), xw = CW.x1 - (CW.x1 - CW.x0) * op;
  g.gen('vec2 q=(P-vec2(1300.,540.))/vec2(1300.,900.);vec3 c=mix(vec3(.066,.082,.092),vec3(.030,.038,.043),S(.0,1.,length(q)));c*=1.+.06*(vn(P*.6)-.5);o=vec4(c*uK,1.);', { uK: E.outQuad(inv(24.33, 24.42, t)) }, 'none');
  if (op > 0) {
    const tear = [24.66, 25.31, 25.94, 26.36].some((a, i) => t >= a && t < a + [.05, .034, .05, .067][i]) ? 1 : 0, L = loud(t);
    g.group(() => {
      g.gen('vec2 q=(P-vec2(410.,560.))/vec2(420.,520.);vec3 c=mix(vec3(.030,.150,.170),vec3(.006,.034,.042),S(.05,1.,length(q)));float a=step(uW.x,P.x)*step(P.x,uW.y)*step(uW.z,P.y)*step(P.y,uW.w);o=vec4(c*a,a);', { uW: [CW.x0, CW.x1, CW.y0, CW.y1] });
      g.art('T03', { x: CW.x1, y: CW.p1, ax: 1, ay: 1, s: T03S, sat: .5, keep: 1, duo: ['#021014', '#c4f6f6'], duoA: .72, con: 1.22, exp: 1.02, clip: { n: [1, 0], d: CW.x0, f: 1 }, fx: 'float rv=max(c.r,max(c.g,c.b));c=mix(c,vec3(.98,.080,.180)*pow(rv,1.35)*1.06,S(.15,.75,red));' });
      g.ink(c => { const cy = '#5fe6ea', dm = '#2f7e85';
        c.fillStyle = '#041317'; c.fillRect(CW.x0, CW.y0, CW.x1 - CW.x0, CW.p0 - CW.y0); c.fillRect(CW.x0, CW.p1, CW.x1 - CW.x0, CW.y1 - CW.p1); ln(c, CW.x0, CW.p0, CW.x1, CW.p0, 2, '#1c5d64'); ln(c, CW.x0, CW.p1, CW.x1, CW.p1, 2, '#1c5d64');
        serif(c, 'CH–02', 158, 203, { size: 44, weight: 200, color: '#d5fbfb', track: -.02 }); mono(c, 'NARROW BAND', 300, 193, { size: 15, weight: 700, color: cy }); mono(c, '300–3400 Hz', 300, 214, { size: 14, color: dm }); if (Math.floor(t * 4) % 2) dot(c, 654, 190, 6, C.red); mono(c, 'RX', 640, 196, { size: 15, color: cy, align: 'r' });
        const N = 40, on = Math.round(clamp(L * 1.05 + .06 * n1(t * 22)) * N); for (let i = 0; i < N; i++) { const h = 7 + 21 * Math.pow(i / N, 1.4); c.fillStyle = i < on ? (i > 33 ? C.red : cy) : '#0f3338'; c.fillRect(158 + i * 12.7, 262 - h, 8.2, h); }
        mono(c, `${(8.0 + .8 * n1(Math.floor(t * 8), 2)).toFixed(1)} kbps`, 158, 928, { size: 13, color: dm }); mono(c, `LOSS ${String(Math.floor(12 + 9 * h1(Math.floor(t * 6)))).padStart(2, '0')}%`, 410, 928, { size: 13, color: dm, align: 'c' }); mono(c, 'MONO', 662, 928, { size: 13, color: dm, align: 'r' });
        // 字幕条：两字一组解码
        const D = line('b4'), w = 59.5; for (let i = 0; i < 8; i++) { const ch = D.chars[7 + i], T0 = D.times[7 + Math.floor(i / 2) * 2], dt = t - T0, X = 163 + w * (i + .5), Y = 884; if (dt < -.06) continue; const lock = dt > .055 + (i % 2) * .03, s = lock ? ch : decode(ch, 0, t, { seed: i + 3, rate: 60, set: decode.KATA }); if (dt < .02) { c.fillStyle = cy; c.fillRect(X - w / 2 + 1, Y - 30, w - 3, 56); c.fillStyle = '#04181c'; } else c.fillStyle = lock ? '#c9fdfd' : '#46c9cf'; c.save(); c.translate(X, Y); glyph(c, s, 60, { weight: 900, sx: .95 }); c.restore(); if (lock && dt < .4) { c.globalAlpha = 1 - dt / .4; c.strokeStyle = cy; frame(c, X, Y - 1, w - 2, 58, clamp(dt / .4), 1.6); c.globalAlpha = 1; } }
        const cur = clamp(Math.floor((idx(t, [7, 9, 11, 13].map(i => D.times[i])) + 1) * 2), 0, 8); if (cur < 8 && Math.floor(t * 5) % 2) { c.fillStyle = cy; c.fillRect(163 + w * cur + 4, 862, 4, 46); }
      });
    }, { uv: `float ry=floor(scr.y/7.);float bb=floor(scr.y/46.);uv.x+=(h21(vec2(bb,uN.x))-.5)*uN.y*step(.62,h21(vec2(bb,uN.x+5.)))/1920.+(h21(vec2(ry,uN.x))-.5)*uN.y*.12/1920.;vec2 bl=floor(scr/18.);float bh=h21(bl+uN.z*3.);float mo=step(.982,bh);vec2 qb=(bl+.5)*18.;uv=mix(uv,vec2(qb.x/1920.,qb.y/1080.),mo*step(uW.z,scr.y)*step(scr.y,uW.w)*.85);`,
      fx: `float ins=step(uW.x,scr.x)*step(scr.x,uW.y);float bz=h21(floor(scr/9.)+uN.z*7.);c*=1.+(bz-.5)*.12;c*=.80+.26*S(.15,.85,abs(fract(scr.y/4.)-.5)*2.);float ry2=scr.y-uN.w;float rb=exp(-pow(ry2/34.,2.))+.35*S(150.,0.,ry2)*step(0.,ry2);c+=vec3(.10,.46,.49)*rb*.30*a;c*=1.+.05*sin(uT*47.);c*=mix(1.,.72,S(.72,1.05,length((scr-vec2(410.,550.))/vec2(330.,440.))));m*=ins;`,
      u: { uW: [xw, CW.x1, CW.p0, CW.p1], uN: [f % 401, tear * 46 + (op < 1 ? 60 * (1 - op) : 0), Math.floor(t * 14) % 613, 130 + ((t - 24.2) * 236) % 900] } });
  }
  // 斜切余痕立正成窗的右框
  const rs = E.outExpo(rest), X = lerp(1010, CW.x1, rs), sl = lerp(SL, 0, rs), ra = 1 - inv(24.40, 24.62, t); g.gen('float d=abs(P.x-uL.x-(540.-P.y)*uL.y);float m=step(uL.z,P.y)*step(P.y,1080.-uL.z);o=vec4((vec3(.75,1.05,1.05)*exp(-d*d/2.2)*1.5+vec3(.08,.62,.68)*exp(-d/11.)*.6)*uL.w*m,0.);', { uL: [X, sl, lerp(128, CW.y0, rs), Math.max(0, ra)] }, 'add');
  g.ink(c => {
    if (op > 0) { c.strokeStyle = '#6ea9ae'; c.lineWidth = 2; c.strokeRect(xw, CW.y0, CW.x1 - xw, CW.y1 - CW.y0); corners(c, xw - 9, CW.y0 - 9, CW.x1 - xw + 18, CW.y1 - CW.y0 + 18, 20, 3, '#d5fbfb'); }
    strip(c, t, { x0: CW.x1 + 2, dark: true, a: inv(24.335, 24.36, t) });
    const hi = t >= 25.462, b = kicks(t, BEATS.map(q => q[0]), .15, 2); c.globalAlpha = inv(24.4, 24.45, t); mono(c, hi ? '400' : '200', HEAD + 44, BL - 22, { size: 30, weight: 700, color: b > .4 ? '#ff5566' : C.red }); mono(c, 'bpm', HEAD + 108, BL - 22, { size: 14, color: '#7d8a92' }); if (hi) { c.globalAlpha *= kick(t, 25.462, .6, 1) + .0; mono(c, '×2', HEAD + 152, BL - 22, { size: 20, weight: 700, color: '#eef3f5' }); } c.globalAlpha = 1;
    // 右下底栏：下一句弱起
    const T = 26.39; if (t > T - .1) { const k = E.outExpo(inv(T - .1, T, t)), D = line('b5'), w = 122, x0 = 1868 - w * 4 - 24; c.fillStyle = '#04181c'; c.fillRect(1868 - (w * 4 + 24) * k, 808, (w * 4 + 24) * k, 128); c.strokeStyle = '#1c5d64'; c.lineWidth = 2; c.strokeRect(1868 - (w * 4 + 24) * k, 808, (w * 4 + 24) * k, 128); for (let i = 0; i < 4; i++) { const dt = t - D.times[i], X = x0 + 12 + w * (i + .5), Y = 872; if (dt < -.05) { if (k > .9) { c.fillStyle = '#0f3338'; c.fillRect(X - 34, Y + 34, 68, 4); } continue; } const lock = dt > .05; if (dt < .02) { c.fillStyle = '#5fe6ea'; c.fillRect(X - w / 2 + 3, Y - 56, w - 6, 112); c.fillStyle = '#04181c'; } else c.fillStyle = lock ? '#c9fdfd' : '#46c9cf'; c.save(); c.translate(X, Y); glyph(c, lock ? D.chars[i] : decode('あ', 0, t, { seed: i + 9, rate: 60, set: decode.KATA }), 108, { weight: 900 }); c.restore(); if (lock && dt < .34) { c.globalAlpha = 1 - dt / .34; c.strokeStyle = '#5fe6ea'; frame(c, X, Y, w - 8, 112, clamp(dt / .34), 2); c.globalAlpha = 1; } } }
  });
  Object.assign(g.post, { bloom: .55, thr: .92, vig: .10 });
}

// ================================================================ B6 竖立推子：逐字拉底、走槽猩红、静音锁死
const L5 = line('b5'), STOP = 27.862, F6 = 26.662;
const NT = [F6, F6 + .034, F6 + .068, ...L5.times.slice(3, 11), STOP];              // 推子落到第 i 格的时刻（前三格在正拍上一口气拉下）
const capAt = t => { let y = FY(0) + .34; for (let i = 0; i < NT.length; i++) if (t >= NT[i] - .018) { const k = clamp((t - NT[i] + .018) / (i < 3 ? .03 : i === FN ? .034 : .085)), a = i ? FY(i - 1) : FY(0) + .34; y = lerp(a, FY(i), i === FN ? k * k : E.outBack(k, 1.9)); } return y; };
const b6cam = t => { let m = 0; for (let i = 0; i < 9; i++) m += Math.max(FY(FN), capAt(t - i * .03)); m /= 9; const s = tw(t, STOP - .01, STOP + .07, E.outExpo), d = kf(t, [[26.66, 34], [26.84, 18.4, E.outQuart], [27.80, 12.6, E.sine], [27.852, 12.5], [27.93, 14.6, E.outExpo], [28.46, 13.7, E.outQuad]]), fy = lerp(lerp(m, 0, 1 - tw(t, 26.66, 26.86, E.outQuart)), FY(FN) - .33, s), fx = lerp(.62, 0, s); return { p: [lerp(-d * .085, 0, s) + fx * .3, fy + lerp(d * .03, 0, s), d], q: [fx, fy, 0] }; };
function B6(g, t) {
  g.post.lb = LB; const y = capAt(t), i = Math.max(0, idx(t, NT.map(a => a - .018))), last = NT[i], dt = t - last, st = b6cam(t), cam = makeCam(st.p, st.q, 26), px = p => project(cam, p), end = t >= STOP, e = t - STOP;
  const lvl = inv(FY(FN), FY(0), y), W0 = px([0, 0, -3]), wu = px([1, 0, -3])[0] - W0[0], room = end ? lerp(.34, .16, E.outCubic(clamp(e / .14))) : lerp(.42, 1.18, lvl ** .8);
  g.gen(`vec2 w=(P-uW.xy)/uW.z;float l=length((P-vec2(uW.x-430.,400.))/vec2(1060.,640.));float r=length((P-vec2(1800.,330.))/vec2(560.,620.));
   // 清水混凝土背墙：随镜头一起下移，左上来光把模板缝和螺栓孔刮出来
   vec2 q=w/21.+vec2(.262,.345);vec3 e=vec3(.0034,.0012,0.);vec2 g0=vec2(texture(tK,q+e.xz,3.2).r-texture(tK,q-e.xz,3.2).r,texture(tK,q+e.zx,3.2).r-texture(tK,q-e.zx,3.2).r),g1=vec2(texture(tK,q+e.yz,1.6).r-texture(tK,q-e.yz,1.6).r,texture(tK,q+e.zy,1.6).r-texture(tK,q-e.zy,1.6).r);
   vec3 c=mix(texture(tA,q,1.6).rgb,texture(tA,q,3.4).rgb,.55)*(vec3(.84,.97,1.04)*exp(-l*l*1.15)+vec3(.46,.55,.60)*exp(-r*r*1.4)+vec3(.12,.15,.17))*(1.+clamp(dot(g0,vec2(.8,1.05))+dot(g1,vec2(.42,.56)),-.6,.75));
   // 条身投在墙上的硬影，离得越远边越软；字就落在影里
   float x=w.x+w.y*.018;float sh=S(.70,1.00,x)*S(4.62,4.18,x)*S(-5.35,-4.85,w.y);c*=1.-.84*sh;c*=1.-.35*S(-2.6,-1.7,w.x)*S(2.6,1.7,w.x);c*=1.+.05*(vn(P*.6)-.5);o=vec4(c*uW.w,1.);`, { uW: [W0[0], W0[1], wu, room], tA: conc9(g).al, tK: conc9(g).pk }, 'none', 'b6.wall');
  const jx = end ? .16 * Math.exp(-e * 9) * Math.cos(e * 120) : i > 2 ? .05 * Math.exp(-dt * 16) * Math.cos(dt * 150) * (i % 2 ? 1 : -1) : .06 * Math.exp(-(t - F6) * 8) * Math.cos(t * 140), lv = clamp((loud(t) * .55 + .5) * inv(FY(FN), FY(0), y) ** .8 + (end ? -1 : 0));
  const sg = end ? 1 : 0, wh = end ? Math.exp(-Math.max(0, e - .016) * 26) : 0, rot = -Math.PI / 4 * (end ? E.outBack(clamp(e / .10), 2.2) : 0), rg = end ? E.outQuart(clamp((e - .02) / .10)) : 0;
  fader(g).render(g, cam, { y, fy1: i ? FY(Math.max(0, i - (i === 2 ? 2 : 1))) : FY(0), flash: kick(t, last - .01, .16, 1.4) * (i ? 1 : 0), lv, jx, sign: sg, white: wh, rot, ring: rg, hit: end ? 0 : kick(t, last, .12, 1.6), dim: end ? lerp(.42, .93, E.outCubic(clamp(e / .12))) : .42 * (1 - lvl) }, { mb: !end && t < NT[2] + .1 ? { cam: (q => makeCam(q.p, q.q, 26))(b6cam(t - 1 / 60)), k: .6 } : undefined });
  // 唱句：一字一格竖排在推子右侧，与刻度对齐；推子帽引线指向当前字
  g.ink(c => {
    const u = Math.abs(px([0, 0, 0])[1] - px([0, 1, 0])[1]), al = end ? 1 - E.outCubic(clamp(e / .16)) * .72 : 1;
    for (let n = 0; n <= 10; n++) { const T = L5.times[n], P = px([1.72 + .62, FY(n), 0]), sz = .66 * u, d2 = t - T, mu = n >= 7, act = n === Math.min(i, 10) && !end; if (P[1] < 60 || P[1] > 1020) continue; c.save(); c.translate(P[0] + jx * u * .5, P[1]); c.globalAlpha = al; if (d2 < -.05) { c.globalAlpha = al * .5; c.strokeStyle = '#4a565e'; c.lineWidth = 1; frame(c, 0, 0, sz * 1.02, sz * 1.02, .75, 1.2); c.restore(); continue; }
      const nx = L5.times[n + 1], fade = mu ? 0 : E.outCubic(clamp((t - Math.max(nx, F6) + .0) / .16)); if (d2 < 0) { const z = 1.42 - .42 * E.outCubic(1 + d2 / .05); c.strokeStyle = '#eef3f5'; frame(c, 0, 0, sz * 1.04 * z, sz * 1.04 * z, 0, 2); c.restore(); continue; }
      if (d2 < .05 && n >= 3) { c.fillStyle = mu ? C.red : '#eef3f5'; c.fillRect(-sz * .52, -sz * .52, sz * 1.04, sz * 1.04); c.fillStyle = mu ? '#fff' : '#0d1114'; glyph(c, L5.chars[n], sz * .96, { weight: 900, v: true }); c.restore(); continue; }
      const cr = hex(mu ? C.red : '#f4f8fa'), ash = hex('#46525a'), col = cr.map((v, k) => Math.round(255 * lerp(v, ash[k], fade))); c.fillStyle = `rgb(${col})`; glyph(c, L5.chars[n], sz, { weight: 900, v: true }); const k = clamp(d2 / .4); if (k < 1 || act) { c.globalAlpha = al * (act ? 1 : 1 - k); c.strokeStyle = mu ? C.red : '#eef3f5'; frame(c, 0, 0, sz * 1.04, sz * 1.04, act ? Math.min(.55, k) : k, 1.8); } c.restore(); }
    if (!end) { const A = px([.86, y, .45]), Pn = px([1.72 + .62, FY(Math.min(i, 10)), 0]), sz = .66 * u, k = E.outExpo(clamp(dt / .09)), x1 = Pn[0] - sz * .52 - 10, xm = lerp(A[0], x1, .45); c.strokeStyle = '#cfe9ee'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(xm, A[1]); c.lineTo(lerp(xm, xm + 26, k), Pn[1]); c.lineTo(lerp(xm + 26, x1, k), Pn[1]); c.stroke(); dot(c, A[0], A[1], 4.2, '#eef3f5'); poly(c, [[x1, Pn[1]], [x1 - 11, Pn[1] - 5], [x1 - 11, Pn[1] + 5]], true); c.fillStyle = '#eef3f5'; c.fill(); }
  });
  // 刚划过的一格：冷白刮痕 + 猩红碎光
  if (i > 0 && dt < .22) g.ink(c => { const a = px([0, FY(Math.max(0, i - 1)), .05]), b = px([0, y + (end ? 0 : .62), .05]), k = 1 - dt / .22, H = b[1] - a[1], w = Math.abs(px([1, 0, 0])[0] - px([0, 0, 0])[0]); c.lineCap = 'round'; for (let n = 0; n < (end ? 34 : 13); n++) { const s = h1(n * 3.7 + i * 11) > .5 ? 1 : -1, x = a[0] + s * w * (.18 + .62 * h1(n * 1.9 + i) ** 1.6), y0 = a[1] + H * h1(n * 5.3 + i * 2) * .8, L = (.18 + .5 * h1(n * 7.7 + i)) * Math.max(40, H); c.globalAlpha = k * k * (.4 + .6 * h1(n + i * 3)); ln(c, x, y0 + dt * 260, x + s * dt * 30, y0 + L * (.6 + dt * 3) + dt * 260, n % 4 ? 1.3 : 2.4, n % 3 === 0 ? '#ff3344' : '#eaf6fa'); } }, { blend: 'add', gain: 1.7 });
  if (end) {
    const P = px([0, FY(FN), .95]), R = Math.abs(px([1.4, 0, .95])[0] - P[0]);
    g.ink(c => { // 银白细环 + 四角定位标
      for (const [d0, v, w] of [[0, 1500, 2.2], [.05, 1240, 1.3], [.13, 1010, 1]]) { const q = e - d0; if (q <= 0) continue; const r = R + v * (1 - Math.exp(-q * 2.1)) * .95, a = Math.exp(-q * 3.4); c.globalAlpha = a; ring(c, P[0], P[1], r, w, '#e9f3f6'); } c.globalAlpha = 1; const k = E.outExpo(clamp((e - .03) / .13)), o = R + 50 + 150 * (1 - k); if (e > .03) { c.globalAlpha = clamp((e - .03) * 30); corners(c, P[0] - o, P[1] - o, o * 2, o * 2, 46, 4.5, '#f4f8fa'); for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) ln(c, P[0] + dx * o, P[1] + dy * o, P[0] + dx * (o + 16), P[1] + dy * (o + 16), 1.6, '#8d99a1'); } c.globalAlpha = 1;
      const X = [P[0] - 56, P[0] + 56]; for (const n of [11, 12]) { const d2 = t - L5.times[n], x = X[n - 11], yy = 878, sz = 92; if (d2 < -.05) continue; c.save(); c.translate(x, yy); if (d2 < 0) { c.strokeStyle = '#6b7780'; frame(c, 0, 0, sz * 1.3, sz * 1.3, 0, 1.6); } else if (d2 < .05) { c.fillStyle = '#6b7780'; c.fillRect(-sz * .52, -sz * .52, sz * 1.04, sz * 1.04); c.fillStyle = '#0d1114'; glyph(c, L5.chars[n], sz * .96, { weight: 900 }); } else { c.fillStyle = '#7f8c94'; glyph(c, L5.chars[n], sz, { weight: 900 }); const k2 = clamp(d2 / .4); if (k2 < 1) { c.globalAlpha = 1 - k2; c.strokeStyle = '#7f8c94'; frame(c, 0, 0, sz * 1.04, sz * 1.04, k2, 1.6); } } c.restore(); } });
  }
  // 撕掉滤波：上一帧的通讯画面被横向扯成条带甩出去
  const te = t - F6; if (te < .10) g.tex(g.frameOf('B5', 26.6533), { blend: 'over', uv: 'float s1=floor(scr.y/uV.y);float hh=h21(vec2(s1,3.));float s2=floor(scr.y/7.);float dir=hh>.5?1.:-1.;float sp=(500.+5200.*h21(vec2(s1,8.)))*uV.x*(1.+uV.x*16.)+(h21(vec2(s2,5.))-.5)*900.*uV.x;uv.x-=dir*sp/1920.;', fx: 'float in1=step(0.,uv.x)*step(uv.x,1.);float cut=step(h21(vec2(floor(scr.y/uV.y),21.)),1.15-uV.x*12.);c=c*(1.-uV.x*3.)+vec3(.04,.62,.68)*luma(c)*uV.x*22.;a*=in1*cut;c*=in1*cut;float eg=exp(-abs(uv.x-.5+dir*.5)*1920./26.)*step(.0,uV.x-.004);c+=vec3(.12,.9,.95)*eg*.9*in1*cut;', u: { uV: [Math.max(0, te), 34] } });
  g.shake([[F6, 16, .16, 0], ...NT.slice(3, 11).map((a, n) => [a, n > 3 ? 7 : 5, .11, 0]), [STOP, 30, .30, Math.PI / 2], [STOP + .01, 14, .22, 0]], 8); if (end) g.flash(STOP, .34, .05, '#ffffff'); Object.assign(g.post, { bloom: .5, thr: .95, vig: .30, ca: end ? 5 * kick(t, STOP, .1, 1) : 0 });
}

// ================================================================ B7 踌躇：满屏急拉成图纸正中的小框
const TILT = .042, PULL = 29.062, TG = [30.262, 30.862];                              // TILT：镜尾倾角，B8 从同一角度回正
const T6 = line('b6').times, C6 = line('b6').chars;
const b7z = t => { let z = go(t, 28.46, PULL, 3.429, 3.56, E.lin); if (t >= PULL) z = lerp(3.56, go(t, PULL, 30.9, 1.10, .985, E.lin), E.outExpo(inv(PULL, PULL + .24, t))); return z * lerp(1, .74, E.inCubic(inv(30.88, 31.02, t))); };
const DOC = [ // 外围档案与巨字：世界坐标（小窗中心为原点），w,h，弹出时刻，编号，指向的小窗角
  { k: 'heart', x: -664, y: -196, w: 430, h: 300, t: 29.362, no: 'A–01', c: [-1, -1], src: ['B2', 19.80], crop: [668, 290, 594, 415] },
  { k: 'fader', x: 676, y: -178, w: 250, h: 366, t: 29.512, no: 'A–02', c: [1, -1], src: ['B6', 27.80], crop: [556, 208, 500, 732] },
  { k: '踌', x: -640, y: 218, w: 400, h: 400, t: 29.662, no: 'A–03', c: [-1, 1] }, { k: '躇', x: 646, y: 232, w: 400, h: 400, t: 29.812, no: 'A–04', c: [1, 1] },
  { k: 'door', x: 60, y: -281, w: 366, h: 176, t: 29.962, no: 'A–05', c: [1, -1], src: ['A8', 14.60], crop: [601, 322, 718, 345] },
];
function b7src(g, d) { const [id, t] = d.src; return g.film.by.has(id) ? { tex: g.frameOf(id, t), crop: d.crop } : null; }
function B7(g, t) {
  g.post.lb = LB; const z = b7z(t), r = -TILT * E.inQuad(inv(30.90, 31.02, t)), pulled = t >= PULL, dp = t - PULL, sq = stairs(t, TG, [1, .915, .835], .09), u = 1 / z, hit = Math.max(kick(t, PULL, .22, 2), ...TG.map(a => .7 * kick(t, a, .2, 2)));
  if (t > 28.52) b7src(g, DOC[0]); if (t > 28.62) b7src(g, DOC[1]); if (t > 28.72) b7src(g, DOC[4]); // 错开预渲染，避免弹出瞬间掉帧
  const world = fn => { g.save(); g.translate(960, 540); g.rotate(r); g.scale(z); fn(); g.restore(); }, WX = 280, WY = 120;
  if (pulled) {
    sheet(g, { c: '#34414a', ox: 960, oy: 540, z, shade: .30, sx: -.62, sy: -.50, fib: .55, blot: .16, grid: { s: 160, k: 4, a: .16, b: .16, lc: '#8d9ba4' }, dots: { s: 32, r: 1.5, a: .62, k: 5, lc: '#a3b1b9' } });
    g.gen('float l=length((P-vec2(760.,430.))/vec2(1240.,780.));o=vec4(vec3(1.10-.70*S(.10,1.15,l)),1.);', {}, 'mul');
    world(() => g.ink(c => { // 图纸边框、轴线、尺寸
      const a = E.outQuad(clamp(dp / .14)); c.globalAlpha = a; c.lineWidth = 1.4 * u; c.strokeStyle = '#5b6871'; c.strokeRect(-1010, -468, 2020, 936); c.lineWidth = u; c.strokeStyle = '#46525a'; c.setLineDash([22, 6, 3, 6]); for (const [a0, b0, a1, b1] of [[-1010, 0, -WX - 26, 0], [WX + 26, 0, 1010, 0], [0, -468, 0, -WY - 24], [0, WY + 24, 0, 468]]) { c.beginPath(); c.moveTo(a0, b0); c.lineTo(a1, b1); c.stroke(); } c.setLineDash([]);
      const D = '#8d9ba4'; c.strokeStyle = D; c.lineWidth = 1.2 * u; const y = -WY - 24, x = -WX - 26; c.beginPath(); c.moveTo(-WX, y); c.lineTo(WX, y); c.moveTo(x, -WY); c.lineTo(x, WY); c.stroke(); c.lineWidth = 2 * u; c.beginPath(); for (const q of [-WX, WX]) { c.moveTo(q - 6, y + 6); c.lineTo(q + 6, y - 6); } for (const q of [-WY, WY]) { c.moveTo(x - 6, q + 6); c.lineTo(x + 6, q - 6); } c.stroke(); if (sq > .88) mono(c, `${Math.round(5600 * z / 3.429)}`, 150, y - 7, { size: 13, color: '#aebac1', align: 'c' }); mono(c, '2400', x - 8, 40, { size: 13, color: '#aebac1', align: 'c', rot: -Math.PI / 2 }); for (const sx of [-1, 1]) for (const sy of [-1, 1]) reg(c, sx * (WX + 26), sy * (WY + 24), 10, 1.2 * u, '#c3ced4');
    }));
    if (dp < .16) { const k = 1 - dp / .16; g.gen(`uniform vec4 uK; void main(){vec2 q=P-vec2(960.,540.);float l=length(q);float a=atan(q.y,q.x);float id=floor(a*uK.y);float h=h21(vec2(id,uK.z));float f=fract(a*uK.y)-.5;float w=S(.5,.0,abs(f)*mix(2.,6.,h));float r0=mix(260.,900.,h21(vec2(id,4.)));float on=step(.55,h)*S(r0,r0+240.,l);float edge=max(abs(q.x)/uK.w-1.,abs(q.y)/(uK.w*.4286)-1.);on*=S(.02,.22,edge);o=vec4(vec3(.80,.93,1.)*on*w*uK.x,0.);}`, { uK: [k * k * 1.5, 60, 2, WX * z] }, 'add', 'b7.speed'); }
    // 合围
    for (const d of DOC) {
      const dt = t - d.t; if (dt < -.05) continue; const X = d.x * sq, Y = d.y * sq, on = dt >= 0, pk = E.outExpo(clamp(dt / .12)), big = d.k.length === 1, col = '#dfe6e9';
      if (on && !big) { const s = b7src(g, d); world(() => { g.tex(g.blank, { x: X, y: Y, w: d.w + 90, h: d.h + 90, fx: `vec2 q=abs(vUv-.5)*uQs-(uQs*.5-vec2(45.));float dd=length(max(q-vec2(0.),0.));c=vec3(0.);a=.55*exp(-dd*dd/420.);`, u: { uQs: [d.w + 90, d.h + 90] } }); if (s) g.tex(s.tex, { x: X, y: Y, w: d.w, h: d.h, uv: 'uv=uR.xy+uv*uR.zw;', fx: 'float l=luma(c);l=(l-.42)*1.35+.42;l=max(l,0.);c=vec3(.90,.98,1.04)*l*(.95+uF);a=1.;', u: { uR: [s.crop[0] / 1920, s.crop[1] / 1080, s.crop[2] / 1920, s.crop[3] / 1080], uF: 1.6 * kick(t, d.t, .12, 1.5) } }); }); }
      world(() => g.ink(c => {
        // 引向小窗最近角的虚线
        if (on) { const cx = d.c[0] * (WX + 4), cy = d.c[1] * (WY + 4), ex = clamp(cx, X - d.w / 2, X + d.w / 2), ey = clamp(cy, Y - d.h / 2, Y + d.h / 2), k = E.outExpo(clamp((dt - .04) / .16)); c.setLineDash([7, 6]); c.lineWidth = 1.5 * u; c.strokeStyle = '#aebac1'; c.beginPath(); c.moveTo(ex, ey); c.lineTo(lerp(ex, cx, k), lerp(ey, cy, k)); c.stroke(); c.setLineDash([]); dot(c, ex, ey, 3.2 * u, '#e9eff1'); }
        if (big && on) { // 空心巨字 + 错叠暗影线
          c.lineJoin = 'round'; const z0 = 1 + .22 * (1 - pk); c.save(); c.translate(X, Y); c.scale(z0, z0); for (const [o, a, w] of [[22, .16, 1.6], [13, .30, 1.6], [0, 1, 3]]) { c.save(); c.translate(o * .9, o * .75); c.globalAlpha = a; c.strokeStyle = o ? '#8d9ba4' : '#eef3f5'; glyph(c, d.k, 390, { weight: 900, mode: 'stroke', lw: w * u + (o ? 0 : .6) }); c.restore(); } if (dt < .05) { c.fillStyle = 'rgba(238,243,245,.92)'; glyph(c, d.k, 390, { weight: 900 }); } c.restore(); }
        const fk = dt < 0 ? 1.3 - .3 * (1 + dt / .05) : 1, W = d.w * fk, HH = d.h * fk; if (dt < 0 || dt < .034) { c.strokeStyle = '#ffffff'; c.lineWidth = 3 * u; c.strokeRect(X - W / 2, Y - HH / 2, W, HH); } else if (!big) { c.strokeStyle = col; c.lineWidth = 2 * u; c.strokeRect(X - d.w / 2, Y - d.h / 2, d.w, d.h); } else { c.globalAlpha = 1; corners(c, X - d.w / 2, Y - d.h / 2, d.w, d.h, 22, 2 * u, '#8d9ba4'); }
        if (on) { if (!big || sq > .88) mono(c, d.no, X - d.w / 2, Y - d.h / 2 - 9, { size: 15, weight: 700, color: '#c3ced4' }); if (!big) mono(c, { heart: 'LOCKED', fader: 'MUTED', door: 'CLOSED' }[d.k], X + d.w / 2, Y - d.h / 2 - 9, { size: 13, color: '#8d9ba4', align: 'r' }); }
      }));
    }
    if (dp < .10) g.pass('vec2 q=P-vec2(960.,540.);vec3 s=vec3(0.);float j=h21(P);for(int i=0;i<12;i++){float k=(float(i)+j)/12.;s+=src(vec2(960.,540.)+q*(1.-uK*k)).rgb;}o=vec4(s/12.,1.);', { uK: .34 * Math.pow(1 - dp / .10, 1.5) });
  }
  // 小窗：始终清晰锐利
  world(() => { g.tex(g.blank, { x: 0, y: 0, w: WX * 2 + 80, h: WY * 2 + 80, fx: 'vec2 q=abs(vUv-.5)*vec2(640.,320.)-vec2(280.,120.);float dd=length(max(q,0.));c=vec3(0.);a=.7*exp(-dd*dd/260.);' });
    g.tex(g.blank, { x: 0, y: 0, w: WX * 2, h: WY * 2, fx: `vec2 q=(vUv-.5)*vec2(560.,240.);vec3 b=mix(vec3(.150,.185,.205),vec3(.018,.024,.029),S(.0,1.,length((q-vec2(-34.,-26.))/vec2(250.,150.))));float fl=S(70.,98.,q.y);b+=vec3(.075,.092,.100)*fl*exp(-pow(q.x/150.,2.));float sl=q.x-q.y*-.62+46.;b+=vec3(.085,.112,.125)*S(-64.,-60.,sl)*S(66.,60.,sl)*S(-150.,40.,q.y)*S(96.,60.,q.y)*(.55+.45*S(-120.,80.,q.y));b*=1.-.80*exp(-pow((q.x+2.)/88.,2.)-pow((q.y-97.)/7.5,2.));float n=vn(q*1.7+40.)*.5+vn(q*6.+9.)*.5;b*=1.+.14*(n-.5);c=b;a=1.;` });
    g.art('D03', { x: 0, y: 4, pin: [962, 838], s: .1764, sat: .52, keep: .55, exp: 1.42, con: 1.14, gam: .92, mul: '#eef7fb', rim: { c: '#f4fbff', w: Math.max(1.2, 1.9 * z), k: 1.05, dir: [-.75, -.7] }, rim2: { c: '#9fe6ee', w: Math.max(1, 1.5 * z), k: .55, dir: [.95, -.25] } });
    g.ink(c => { const u0 = u; c.strokeStyle = 'rgba(200,214,220,.42)'; c.lineWidth = 1.1 * u0; c.setLineDash([16 * u0 * 1.4, 5 * u0 * 1.4, 2.4 * u0 * 1.4, 5 * u0 * 1.4]); c.beginPath(); c.moveTo(-WX, 0); c.lineTo(-15 * u0 ** .6, 0); c.moveTo(15 * u0 ** .6, 0); c.lineTo(WX, 0); c.moveTo(0, -WY); c.lineTo(0, -15 * u0 ** .6); c.moveTo(0, 15 * u0 ** .6); c.lineTo(0, WY); c.stroke(); c.setLineDash([]);
      cross(c, 0, 0, 15 * u0 ** .55, 0, 3 * u0 ** .75, C.red); ring(c, 0, 0, 7.5 * u0 ** .55, 1.6 * u0 ** .8, C.red);
      c.strokeStyle = '#f4f8fa'; c.lineWidth = (2.2 + 5 * hit) * u0; c.strokeRect(-WX, -WY, WX * 2, WY * 2); if (hit > .02) { c.globalAlpha = hit; c.lineWidth = 1.4 * u0; c.strokeRect(-WX - 9 * u0, -WY - 9 * u0, WX * 2 + 18 * u0, WY * 2 + 18 * u0); c.globalAlpha = 1; }
      lyric(c, t, { id: 'b6', from: 0, to: 8, x: -WX + 13, y: -WY + 21, size: 23, weight: 900, track: .0, color: '#f4f8fa', boxLw: 1.6 * u0 }); });
  });
  // 踌躇して：逐字打出，删去一字再重打，光标始终闪
  if (t > 29.5) world(() => g.ink(c => { const seq = [[T6[8], '踌'], [T6[9], '踌躇'], [29.932, '踌'], [30.012, '踌躇'], [T6[10], '踌躇し'], [T6[11], '踌躇して']], n = idx(t, seq.map(q => q[0])), s = n < 0 ? '' : seq[n][1], sz = 94, x0 = -188, Y = 190 * lerp(1, sq, .35), age = n < 0 ? 9 : t - seq[n][0]; [...s].forEach((ch, i) => { const last = i === s.length - 1 && n !== 2 && age < .30; c.save(); c.translate(x0 + sz * (i + .5), Y); if (last && age < .05) { c.fillStyle = '#eef3f5'; c.fillRect(-sz / 2, -sz / 2, sz, sz); c.fillStyle = '#12181c'; glyph(c, ch, sz * .96, { weight: 900 }); } else { c.fillStyle = '#f4f8fa'; glyph(c, ch, sz, { weight: 900, sx: .97 }); if (last) { c.globalAlpha = 1 - age / .3; c.strokeStyle = '#f4f8fa'; frame(c, 0, 0, sz, sz, clamp(age / .3), 2 * u); } } c.restore(); }); if (n === 2 && age < .06) { c.strokeStyle = '#8d9ba4'; c.lineWidth = 2 * u; c.strokeRect(x0 + sz, Y - sz / 2, sz, sz); } const cx = x0 + sz * [...s].length + 10, bl = age < .16 || Math.floor((t - 29.5) * 5.2) % 2 === 0; if (bl) { c.fillStyle = '#f4f8fa'; c.fillRect(cx, Y - 44, 7, 88); } }));
  g.shake([[PULL, 16, .14], ...DOC.map(d => [d.t, 4, .08]), [TG[0], 9, .12], [TG[1], 11, .14]], 6); Object.assign(g.post, { bloom: .45, thr: 1.0, vig: pulled ? .28 : .20 });
}

// ================================================================ B8 走廊硬斜影：小丑面具、双老虎机转轮、三道猩红笑弧
const T8 = 31.02, HA = [32.362, 32.662, 32.962], RU = 31.462, RL = 32.062, PIL = 33.16, L7 = line('b7');
const CUT = (() => { const l = Math.hypot(1, .58), n = [.58 / l, -1 / l]; return { n, d0: n[0] * 1074 + n[1] * 548 }; })();   // 硬斜影：左上 → 右下，正好劈过「冗谈」正中
const ox8 = t => -50 * (t - 32.14), fx8 = t => -64 * (t - 32.14);                    // 横移：墙慢、人快
const EYE = [548, 463, 846, 570], GRIN = [744, 512, 1198, 674], HAND = [700, 600, 1190, 775], MASK = [790, 392, 1200, 538];
const roll8 = t => HA.reduce((s, a) => s + spring(t - a + .017, 5.2, 21), 0);
const ARC = [{ y: 446, depth: 124, w: 88, dir: 1, seed: 3 }, { y: 424, depth: 276, w: 122, dir: -1, seed: 8 }, { y: 396, depth: 456, w: 184, dir: 1, seed: 14 }];
const LAUGH = [[7, .548, 0, 1], [8, .597, 0, .74], [9, .428, 1, 1.16], [10, .486, 1, .84], [11, .458, 2, 1.46]];  // [字序, 弧上位置, 第几道, 倍率]
// 她身上的受光区：面具与手举在脸前，先接住光；脸、左半身留在影里
const litTex = g => g.still('b8.lit', 768, 884, c => { c.scale(.5, .5); const pt = [[985, 198], [1062, 212], [1132, 258], [1174, 318], [1188, 390], [1174, 458], [1146, 520], [1116, 562], [1112, 600], [1086, 664], [1062, 722], [1042, 790], [1004, 834], [952, 872], [916, 906], [930, 944], [880, 972], [832, 1010], [822, 920], [804, 850], [822, 790], [884, 768], [852, 722], [812, 642], [790, 560], [783, 480], [796, 400], [820, 330], [860, 262], [916, 216]]; c.fillStyle = '#fff'; c.beginPath(); pt.forEach((p, i) => { const q = pt[(i + 1) % pt.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; i ? c.quadraticCurveTo(p[0], p[1], m[0], m[1]) : c.moveTo(m[0], m[1]); }); const p = pt[0], q = pt[1]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); c.fill(); });
function B8(g, t) {
  g.post.lb = LB; const dt = t - T8, ox = ox8(t), fx = fx8(t), n = CUT.n, off = 1500 * (1 - E.outExpo(inv(.004, .10, dt))), d = CUT.d0 + n[0] * ox + off, hit = kicks(t, HA, .2, 2), n8 = idx(t, HA) + 1;
  guardWall(g, { ox, cut: { n, d }, hit: .35 * kick(t, T8 + .03, .16, 2) });
  // 印在墙上的字：同一行，受光处墨黑、影里冷白
  const words = (col, box) => c => {
    c.save(); c.translate(ox, 0); const o = { id: 'b7', weight: 900, color: col, boxColor: box, align: 'c', valign: 'mid' };
    lyric(c, t, { ...o, from: 0, to: 1, x: 850, y: 548, size: 476, life: .42, flash: .034, pop: .05, boxLw: 5 }); lyric(c, t, { ...o, from: 1, to: 2, x: 1298, y: 548, size: 476, life: .42, flash: .034, pop: .05, boxLw: 5 });
    lyric(c, t, { ...o, from: 2, to: 6, x: 1626, y: 578, size: 98, dir: 'v', track: .07, life: .3, boxLw: 2.5 }); lyric(c, t, { ...o, id: null, chars: ['?'], times: [L7.times[6]], x: 1796, y: 580, size: 440, life: .4, flash: .034, pop: .07, boxLw: 4 }); c.restore();
  }, wear = 'vec2 w=vec2(scr.x-uOx,scr.y);float br=vn(vec2(w.x*.010,w.y*1.25))*.5+vn(vec2(w.x*.028,w.y*2.9))*.5;m*=1.-.34*S(.60,.86,br)-.10*S(.5,.9,fbm(w*.012));', u = { uOx: ox };
  g.ink(words('#0a0e11', '#0a0e11'), { clip: { n, d, f: 2 }, fx: wear, u }); g.ink(words('#e4edf1', '#f4f8fa'), { clip: { n: [-n[0], -n[1]], d: -d, f: 2 }, fx: wear, u });
  if (dt < .3) slash(g, { t0: T8 + .004, a: [1074 + ox - 1300, 548 - 754], b: [1074 + ox + 1100, 548 + 638], dur: .05, hold: .015, fade: .13, w: 9, core: '#ffffff', edge: '#9fd4de', gain: 1.3 });
  // 她：硬斜影同样劈过她，面具在光里，露出的右眼在影里
  const X = 30 + fx, S0 = .545;
  g.art('M21', { pin: [96, 62], x: X, y: 146, s: S0, sat: .62, keep: 1, con: 1.10, shadow: { x: -30, y: 20, b: 34, a: .5, c: '#04070a' }, rim: { c: '#58d6df', w: 6, k: .62, dir: [-1, -.25] }, u: { uLm: litTex(g), uOp: off / S0 }, fx: 'float hs=S(-1.6,1.6,dot(vec2(.6476,-.7619),px-vec2(792.,436.))-uOp);float lm=max(hs,texture(uLm,uv).a*step(uOp,60.));vec3 dk=c*vec3(.150,.190,.212)+vec3(.0,.012,.015);float ey=S(.10,.34,c.b-c.r)*exp(-pow(length((px-vec2(672.,518.))/vec2(46.,38.)),2.));dk+=vec3(.05,.46,.50)*ey*1.05*l;vec3 lt=c*vec3(1.10,1.16,1.19)+.010;c=mix(dk,lt,lm);c+=vec3(.7,.9,.95)*exp(-pow((dot(vec2(.6476,-.7619),px-vec2(792.,436.))-uOp-3.)/3.,2.))*.08*(1.-texture(uLm,uv).a);' });
  // 三道笑弧：交替横扫、一道比一道宽大，叠成咧开的嘴
  const K = HA.map((a, i) => E.outQuart(inv(a - .012, a + .125, t))); if (K[2] > 0) g.gen('float u=clamp((P.x+70.)/2060.,0.,1.)*2.-1.;float s=1.-pow(abs(u),2.25);float y0=446.+124.*s,y1=396.+456.*s;float a=S(-30.,30.,P.y-y0)*S(30.,-30.,P.y-y1)*S(uK.x*2200.,uK.x*2200.-500.,P.x);vec3 c=mix(vec3(1.),vec3(.40,.105,.135),a*uK.y);o=vec4(c,1.);', { uK: [K[2] * 1.3, .86] }, 'mul', 'b8.mouth');
  ARC.forEach((q, i) => smile(g, { ...q, k: K[i], wet: kick(t, HA[i], .4, 1.5) }));
  g.ink(c => { for (const [i, uu, a, m] of LAUGH) { const [x, y, r] = smileAt(ARC[a], uu); lyric(c, t, { id: 'b7', from: i, to: i + 1, x, y: y + 2, size: 112 * m, weight: 900, align: 'c', valign: 'mid', color: '#ffffff', boxColor: '#ffffff', life: .36, boxLw: 3.4, per: () => ({ rot: r }) }); } });
  // 两只转轮：沿同一条斜轴反向切入、反向缓移
  const roll = roll8(t), vel = Math.min(1.1, Math.abs(roll8(t + .0085) - roll8(t - .0085)) * 1.15), R = -.105, cs = Math.cos(R), sn = Math.sin(R), put = (cx, cy, a) => [cx + cs * a, cy + sn * a], hot = hit;
  const eu = 1 - E.outExpo(inv(RU - .015, RU + .17, t)), el = 1 - E.outExpo(inv(RL - .015, RL + .17, t)), U8 = put(1558, 262, 900 * eu - 15 * (t - 32.4)), D8 = put(1296, 842, -1750 * el + 15 * (t - 32.6)), base = { w: 480, h: 198, rot: R, roll, vel, hot };
  if (t > RU - .02) reel(g, { ...base, x: U8[0], y: U8[1], cells: [EYE, GRIN, HAND, EYE] }); if (t > RL - .02) reel(g, { ...base, x: D8[0], y: D8[1], cells: [MASK, HAND, EYE, GRIN] });
  g.ink(c => { const tag = (p, id, nm) => { c.save(); c.translate(...p); c.rotate(R); mono(c, id, -240, -122, { size: 13, weight: 700, color: '#dfe7ea' }); mono(c, nm[n8], -204, -122, { size: 13, color: '#97a5ad' }); mono(c, `${n8 + 1}/4`, 240, -122, { size: 13, color: '#97a5ad', align: 'r' }); ln(c, -240, 121, 240, 121, 1, 'rgba(151,165,173,.55)'); for (let i = 0; i < 4; i++) { c.fillStyle = i === n8 ? (hot > 0 ? '#ff4356' : C.red) : '#5d6a72'; c.fillRect(-240 + i * 26, 118, 20, i === n8 ? 6 : 3); } c.restore(); }; if (t > RU) tag(U8, 'R1', ['EYE', 'MOUTH', 'HAND', 'EYE']); if (t > RL) tag(D8, 'R2', ['MASK', 'HAND', 'EYE', 'MOUTH']); });
  // 前景门柱自右向左擦屏
  if (t >= PIL) { const x = lerp(1960, -40, inv(PIL, 33.252, t)); post(g, x, 6000, { soft0: 190, soft1: 2 }); }
  const r = -TILT * Math.exp(-Math.max(0, dt) * 21) * Math.cos(Math.max(0, dt) * 26); g.post.rot = r; g.post.zoom = 1 + Math.abs(r) * .55; g.shake(HA.map((a, i) => [a, 8 + 4 * i, .2]), 5); Object.assign(g.post, { bloom: .42, thr: 1.02, vig: .16 });
}

// ================================================================ B9 高墙踩拍顶近 → 唇缝长镜 → 甩线交棒
const T9 = 33.26, L8 = line('b8'), PUSH = [33.862, 34.462, 34.762, 34.912], CLOSE = 35.062, TIGHT = [35.362, 35.512, 35.662, 35.812], RED9 = 35.962, WHIP = 36.112, HIT9 = [...PUSH, CLOSE, ...TIGHT];
const XLS = [-.40, -.22, .05, .29, .42], PLS = [0, 56, 112, 156, 188, 212, 226, 240, 254, 268], BLD = [[-560, 176], [-415, 134], [-268, 98], [-150, 68], [-88, 46]];
const M10 = .72, mx = x => 1760 - (1310 - x) * M10, my = y => 190 + (y - 54) * M10, LIP = [mx(800), my(536)], CHEEK = mx(700);
const CU = [[2.06, 56, 86, 547], [2.13, 43, 63, 541], [2.20, 31, 46, 536], [2.28, 20, 33, 532], [2.36, 11, 22, 529]], CUT9 = [700, 476], SA = .2047;   // [倍率, 墙到脸的插画像素, 缝半宽, 缝心的插画 y]
const BM9 = [1290, 540], ANG9 = Math.atan2(.7944, -.6074) - Math.PI;                 // C1 斜光束中线
function row9(c, t, pl, y, red) { // 上沿单行：两侧黑边每卡一档，字距跟着压紧
  const x0 = pl + 62, x1 = 1858 - pl, n = 10, S = 60, cells = (k, m) => Array.from({ length: m }, (_, i) => ({ i, k: 1, x: x0 + (i + .5) * (x1 - x0) / n, y, w: S, h: S })), col = red ? '#ff8a96' : '#eef4f6';
  const la = 1 - smooth(33.62, 33.74, t); if (la > 0) { const ch = L7.chars.slice(7); lyric(c, t, { chars: ch, times: -1e3, cells: cells(0, 5).map((q, i) => ({ ...q, c: ch[i] })), size: S, weight: 600, a: .30 * la }); }
  const ch = L8.chars.slice(5); lyric(c, t, { chars: ch, times: L8.times.slice(5), cells: cells(0, 10).map((q, i) => ({ ...q, c: ch[i] })), size: S, weight: 600, color: col, life: .28, boxLw: 2 });
  const Y = y + 46, hit = kicks(t, HIT9, .2, 2), W0 = String(1920 - 2 * pl).replace(/(\d)(\d{3})$/, '$1 $2'), lc = red ? '#c8404e' : hit > .02 ? '#ff3b4e' : '#7d8b93'; c.strokeStyle = lc; c.lineWidth = hit > .02 ? 2.2 : 1.2; c.beginPath(); const NX = lerp(x0, x1, .85); c.moveTo(pl + 12, Y); c.lineTo(NX - 52, Y); c.moveTo(NX + 52, Y); c.lineTo(1908 - pl, Y); for (let i = 0; i <= n; i++) { const X = x0 + i * (x1 - x0) / n; c.moveTo(X, Y - (i % n ? 5 : 11)); c.lineTo(X, Y + (i % n ? 5 : 11)); } c.stroke(); for (const s of [-1, 1]) { const X = s < 0 ? pl + 12 : 1908 - pl; poly(c, [[X, Y], [X - s * 15, Y - 5], [X - s * 15, Y + 5]], true); c.fillStyle = lc; c.fill(); } c.fillStyle = 'rgba(8,11,13,.74)'; c.fillRect(NX - 45, Y - 14, 90, 28); mono(c, W0, NX, Y + 6.5, { size: 19, weight: 700, color: red ? '#ff8a96' : hit > .02 ? '#ff5868' : '#d5dfe4', align: 'c', track: .04 });
}
function chips(c, t, cx, z = 1, dy = 0) { for (const [j, a] of HIT9.entries()) { const dt = t - a; if (dt < 0 || dt > .62) continue; for (let i = 0; i < 34; i++) { const s = j * 50 + i, seam = i > 20, x0 = seam ? 200 + h2(s, 1) * 1600 : cx + (h2(s, 1) - .5) * 26, y0 = seam ? 140 + h2(s, 2) * 26 : 150 + h2(s, 2) * 760, vx = (h2(s, 3) - .5) * (seam ? 160 : 900), vy = -h2(s, 4) * (seam ? 60 : 360), x = x0 + vx * dt, y = y0 + dy + vy * dt + 1500 * dt * dt, r = (.9 + 3.1 * h2(s, 5) ** 4) * z, an = h2(s, 6) * 6 + dt * (h2(s, 7) - .5) * 40; c.save(); c.translate(x, y); c.rotate(an); c.globalAlpha = 1 - (dt / .62) ** 2; c.fillStyle = h2(s, 8) > .55 ? '#c2ced4' : h2(s, 8) > .25 ? '#6f7d85' : '#1b2328'; c.beginPath(); c.moveTo(-r * 1.2, r * .1); c.lineTo(-r * .2, -r * (.3 + .5 * h2(s, 9))); c.lineTo(r * 1.1, -r * .15); c.lineTo(r * .3, r * (.35 + .4 * h2(s, 10))); c.fill(); c.restore(); } } c.globalAlpha = 1; }
const sweep9 = t => { const s = [], g0 = []; for (let i = 0; i < 5; i++) { const T = L8.times[i], d = t - T; s.push(d < -.02 ? -1 : 1.28 * E.outQuad(inv(-.02, i === 4 ? .20 : .15, d))); g0.push(d < -.02 ? 0 : .52 + .75 * Math.exp(-Math.max(0, d) * 4.2)); } return { sweep: s, glow: g0 }; };
const recent = (t, m = 1) => HIT9.filter(a => a <= t).slice(-3).reverse().map(a => [t - a, m, a * 5.3 % 9]);
function whip9(t) { const k = Math.pow(inv(36.118, 36.232, t), 2.1), c0 = inv(WHIP, 36.165, t), over = t > 36.232 ? .010 * Math.exp(-(t - 36.232) * 190) : 0, X0 = 960, Y0 = CUT9[1] + (X0 - CUT9[0]) * Math.tan(SA); return { x: lerp(X0, BM9[0], k), y: lerp(Y0, BM9[1], k), a: lerp(SA, ANG9, k) - over, hw: lerp(22, 1.55, E.outCubic(c0)), len0: lerp(2400, 430, inv(36.19, 36.25, t)), len1: lerp(2600, 780, inv(36.19, 36.25, t)) }; }
function B9(g, t) {
  if (t >= WHIP) { g.fill('#010102'); whipLine(g, Math.min(t, 36.2585), whip9, { k: lerp(1.22, .64, inv(36.225, 36.256, t)), shutter: 1 / 70 }); Object.assign(g.post, { lb: 0, pl: 0, bloom: .16, thr: .5, vig: 0, grain: .03 }); return; }
  const n9 = idx(t, PUSH) + 1, close = t >= CLOSE, m9 = idx(t, TIGHT) + 1, red = t >= RED9 ? 1 : 0, H = recent(t), h0 = kicks(t, HIT9, .12, 2); g.post.lb = LB; const pl = PLS[close ? 5 + m9 : n9]; g.post.pl = pl;
  if (!close) {
    const xl = XLS[n9], ex = edgeX(xl), cx = cornerX(xl), [bc, bw] = BLD[n9], blade = { a: bc - bw / 2, b: bc + bw / 2, k: 1 + .5 * h0 }, S9 = sweep9(t);
    walls(g, { xl, blade, lip: LIP, ...S9, hits: H, key: .92 + .16 * h0 });
    const base = { pin: [1310, 540], x: 1760, y: my(540), s: M10, clip: { n: [1, 0], d: ex, f: 2.4 } };
    g.group(() => g.art('M10', { ...base, clip: undefined, a: .002, shadow: { x: 40, y: 26, b: 13, a: 330, c: '#04070a' } }), { clip: { n: [1, 0], d: ex, f: 2.4 } });
    g.art('M10', { ...base, sat: .62, keep: .9, con: 1.20, exp: .98, mul: '#e8f1f4', rim: { c: '#e6f8fd', w: 7, k: .95, dir: [-.45, -1] }, grad: { p: [0, 210, 0, 950], a: [1.10, 1.12, 1.13], b: [.56, .60, .64] }, u: { uBl: [blade.a, blade.b, LIP[0], LIP[1]], uEd: ex }, fx: 'float v=dot(scr-uBl.zw,vec2(.7944,.6074));float bn=S(uBl.x-1.4,uBl.x+1.4,v)*S(uBl.y+1.4,uBl.y-1.4,v);c*=mix(vec3(.66,.69,.72),vec3(1.24,1.33,1.37),bn);c*=1.-.86*exp(-max(scr.x-uEd,0.)/44.)*step(1050.,uEd);' });
    if (ex > 1040) g.gen('vec2 q=vec2(uE.x+3.,P.y);vec2 ap=(q-vec2(1760.,uE.y))/.72+vec2(1310.,540.);float a=0.;for(int i=-6;i<=6;i++)a+=textureLod(uArt,(ap+vec2(10.,float(i)*13.))/uE.zw,2.5).a;a/=13.;float d=uE.x-P.x;o=vec4(0.,0.,0.,a*step(-1.,d)*(.62*exp(-max(d,0.)/10.)+.22*exp(-max(d,0.)/40.)));', { uArt: getArt('M10').tex, uE: [ex, my(540), getArt('M10').w, getArt('M10').h] }, 'over', 'b9.crease');
    air(g, { blade, lip: LIP, k: .72 });
    g.ink(c => { chips(c, t, cx); row9(c, t, pl, 176, 0);
      const Y = 908, gap = Math.round((CHEEK - ex) / 588.7 * 1000), fr = kicks(t, PUSH, .2, 2), col = fr > .02 || gap < 340 ? '#ff4356' : '#b9c6cd'; c.strokeStyle = col; c.lineWidth = fr > .02 ? 2.4 : 1.3; c.beginPath(); c.moveTo(ex, Y); c.lineTo(CHEEK, Y); c.moveTo(ex, Y - 26); c.lineTo(ex, Y + 10); c.moveTo(CHEEK, Y - 26); c.lineTo(CHEEK, Y + 10); c.stroke(); for (const [X, s] of [[ex, -1], [CHEEK, 1]]) { poly(c, [[X, Y], [X - s * 14, Y - 5], [X - s * 14, Y + 5]], true); c.fillStyle = col; c.fill(); } mono(c, `GAP ${String(gap).padStart(4, '0')}`, (ex + CHEEK) / 2, Y - 11, { size: 17, weight: 700, color: col, align: 'c' }); });
    if (t < 33.38) { const x = lerp(1930, -260, inv(T9 - .006, 33.366, t)); post(g, -6000, x, { soft0: 2, soft1: 210 }); }
  } else {
    const [s, gp, hw, qy] = CU[m9], ex = CUT9[0] - (110 + gp) * s, z = s / M10, xl = (LIP[0] + (ex - CUT9[0]) / z - 960) * 3 / 1766, map = { focus: LIP, to: CUT9, zoom: z };
    walls(g, { xl, ...map, blade: { a: -9e3, b: -8e3, k: 0 }, lip: LIP, sweep: [2, 2, 2, 2, 2], glow: [0, 0, 0, 0, 0], cast: 0, hits: H.map(q => [q[0], q[1] * 1.2, q[2]]), key: 1.35 });
    g.gen('float d=uE.x-P.x;float e=S(0.,1.2,d);float ch=e*S(uE.y*7.,uE.y*5.,d);float n=vn(vec2(P.y*.045,3.))*.6+vn(vec2(P.y*.17,9.))*.4;vec3 c=vec3(.80,.92,.97)*(.62+.5*n);o=vec4(c*ch*.92,ch*.92);', { uE: [ex, s] }, 'over', 'b9.edge');
    const base = { pin: [800, 536], x: CUT9[0], y: CUT9[1], s }; g.group(() => g.art('M10', { ...base, a: .002, shadow: { x: 44, y: 30, b: 16, a: 330, c: '#04070a' } }), { clip: { n: [1, 0], d: ex, f: 3 } });
    g.art('M10', { ...base, clip: { n: [1, 0], d: ex, f: 3 }, sat: .60, keep: 1, con: 1.24, exp: .86, sharp: .75, mul: '#e8f3f7', rim: { c: '#e9f8fc', w: 9, k: .55, dir: [-.3, -1] }, u: { uEd: ex }, fx: 'c*=1.-.92*exp(-max(scr.x-uEd,0.)/38.)*S(150.,0.,scr.x-uEd);' });
    g.ink(c => chips(c, t, ex, 1.5)); const Q = [CUT9[0] + (795 - 800) * s, CUT9[1] + (qy - 536) * s]; slit(g, { x: Q[0], y: Q[1], ang: SA, hw, red, amb: .060 + .10 * kicks(t, [CLOSE, ...TIGHT], .10, 2), gain: h0 });
    g.ink(c => row9(c, t, pl, 176, red));
  }
  g.shake(HIT9.map((a, i) => [a, [13, 16, 17, 18, 26, 9, 10, 11, 12][i], .19, .12]), 7); if (red) g.shake([[RED9, 6, .12]], 3); Object.assign(g.post, { bloom: .46, thr: .98, vig: close ? .10 : .22 });
}

/** 预演：首次进镜头时先把几个关键时刻各画一张离屏画面，只在后半镜才出现的着色器便提前编译好，播放到那一拍不会顿 */
const rehearse = (g, id, ...ts) => ts.forEach(t => g.frameOf(id, t));

export default [
  { id: 'B1', t0: 17.06, t1: 18.86, art: ['D01', 'M01'], init(g) { etchTex(g); }, render: B1 },
  { id: 'B2', t0: 18.86, t1: 21.41, init(g) { heartCell(g); plan(g); }, render: B2 },
  { id: 'B3', t0: 21.41, t1: 23.06, art: ['M18', 'G01'], init(g) { pageTex(g, -1); pageTex(g, 1); negTex(g); rehearse(g, 'B3', 21.88, 22.48); }, render: B3 },
  { id: 'B4', t0: 23.06, t1: 24.26, art: ['M10'], init(g) { wallTex(g); roomTex(g); }, render: B4 },
  { id: 'B5', t0: 24.26, t1: 26.66, art: ['T03', 'M10'], render: B5 },
  { id: 'B6', t0: 26.66, t1: 28.46, art: [], also: ['B5'], init(g) { fader(g); conc9(g); }, render: B6 },
  { id: 'B7', t0: 28.46, t1: 31.02, art: ['D03'], also: ['B2', 'B6', 'A8'], init(g) { heartCell(g); fader(g); rehearse(g, 'B7', 29.08); }, render: B7 },
  { id: 'B8', t0: 31.02, t1: 33.26, art: ['M21'], init(g) { litTex(g); }, render: B8 },
  { id: 'B9', t0: 33.26, t1: 36.26, art: ['M10'], init(g) { prepare(g); rehearse(g, 'B9', 34.8, 35.1); }, render: B9 },
];
