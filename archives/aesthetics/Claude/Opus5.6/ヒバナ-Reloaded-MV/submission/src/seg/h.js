// 段 H 第二预副歌：选与毁的悖论。撕开 → 咬合 → 打叉 → 三碑 → 屏息 → 一刀。
import { C, LB, W, H, THREE, hex } from '../core/gfx.js';
import { bar, tw, go, kf, kick, kicks, spring, ring as rng1, stairs, E, clamp, lerp, inv, smooth, n1, h1, h2, TAU } from '../core/time.js';
import { lyric, mono, serif, glyph, frame, decode } from '../core/type.js';
import { line, part } from '../core/lyrics.js';
import { flashAt } from '../kit/fx.js';
import * as ui from '../kit/ui.js';
import * as book from '../kit/book.js';
import { popup, plate, POP } from '../kit/popup.js';
import { stroke, drips } from '../kit/stroke.js';
import { Slabs, at, onSlab, KANA, makeCam, project } from '../kit/slabs.js';
import { Core, Twigs, blade, slip, defocus, chips, rootNet, roots } from '../kit/thorn.js';
import { sparks, embers } from '../kit/sparks.js';

/** 震动 + 过扫描：跟着震幅略放大，画幅边上永远有画面 */
const jolt = (g, hits) => { g.shake(hits); const P = g.post; P.zoom *= 1 + (Math.abs(P.x) + Math.abs(P.rot) * 420) / 960; };
/** 曝光爆闪：亮部炸白、黑处仍黑，红色不跟着发粉。m=各通道增益 */
const burst = (g, k, m) => { if (k > 0) g.pass('vec4 c=src(P);float r=S(.12,.40,(c.r-max(c.g,c.b))/max(c.r,.05));c.rgb=mix(c.rgb*(vec3(1.)+uK.yzw*uK.x),c.rgb*(vec3(1.)+vec3(.10,-.22,-.28)*uK.x),r);o=c;', { uK: [k, ...m] }, 'h.burst'); };

// ==================================================================== H1 / H2 画册
const RIP = 94.36, OPEN = 94.86, SEL = 95.46, DE = 95.91, CUT = 96.26, BITE = 96.76, LOCK = 96.86, HOT = 97.33;
const CX = 974, CY = 640;                                  // 裂口与指尖的交点：两镜共用的镜头中心
/** 两半的位移：H1 撕开、H2 咬合共用一条曲线，切点处自然接上 */
function halves(t) {
  if (t < RIP) return null;
  let X, k = 1, y = 1, h, sq = 1;
  if (t < OPEN) { X = 5.5 * E.outExpo(inv(RIP, RIP + .09, t)) + 3.5 * smooth(RIP + .1, OPEN, t) + Math.abs(n1(t * 26, 3)) * .9; y = .16 + .06 * smooth(RIP, OPEN, t); h = .20 + .12 * smooth(RIP + .1, OPEN, t); sq = lerp(.05, 1, E.outBack(inv(RIP - .012, RIP + .055, t), 2.4)); }
  else {
    X = lerp(9, 316, E.outExpo(inv(OPEN, OPEN + .62, t))) + 9 * E.outExpo(inv(SEL, SEL + .2, t)) + 9 * E.outExpo(inv(DE, DE + .2, t)) + 7 * clamp(t - OPEN, 0, 1.64);
    y = lerp(.22, 1, E.outExpo(inv(OPEN, OPEN + .5, t))); h = lerp(.32, .72, E.outExpo(inv(OPEN, OPEN + .3, t))) + .28 * kick(t, OPEN, .5, 2) + .08 * kicks(t, [SEL, DE], .3);
    if (t > 96.49) { const c = inv(96.49, BITE, t), q = c < 1 ? .10 * c * c + .90 * Math.pow(c, 4.2) : 1; X *= 1 - q; y = lerp(1, .36, q); h = lerp(h, .55, q); }
    if (t >= BITE) { const d = t - BITE; X = 1.1 - 7 * Math.exp(-d * 26) * Math.cos(d * 60); y = .36 + .10 * rng1(d, 9, 13); h = .16 + .3 * kick(t, BITE, .16, 1.5); }
  }
  return { X, sq, L: { x: -X, y: -15 * y, r: -.0085 * Math.min(1, X / 300), h }, R: { x: X, y: 17 * y, r: .0070 * Math.min(1, X / 300), h } };
}
const bookCam = t => ({ cx: CX, cy: CY, x: 0, y: 104 * tw(t, LOCK, LOCK + .2, E.outExpo), z: 1 + .010 * smooth(93.86, OPEN, t) + .030 * tw(t, OPEN, OPEN + .5, E.outExpo) + .012 * inv(OPEN, 96.49, t) + (t > LOCK ? .175 * spring(t - LOCK, 3.6, 15) + .05 * (t - LOCK) : 0) });
const toScr = (cam, x, y) => [(x - cam.cx) * cam.z + cam.cx + cam.x, (y - cam.cy) * cam.z + cam.cy + cam.y];
const EYE = { M18: [1021, 500, 62], M04: [1029, 519, 70] };     // 右眼：猩红网点带在这里收窄让开
const TY = 268;                                            // 刊题行的格心高度
/** 整张画册页（含人物、刊题）画到离屏层 */
function page(g, t, cam, id) {
  const base = book.bookBase(g), l = line(id === 'M18' ? 'h1' : 'h3'), t3 = l.times[3];
  return g.toTex(() => {
    g.cam2(cam, () => {
      g.tex(base);
      const k = tw(t, t3 + .05, t3 + .42, E.outExpo);
      g.ink(c => { // 刊题横线：自中轴向两侧拉出
        c.fillStyle = C.white; for (const s of [-1, 1]) { const x0 = 960, x1 = 960 + s * lerp(0, 624, k); if (k > 0) { c.fillRect(Math.min(x0, x1), TY - 116, Math.abs(x1 - x0), 3.2); c.globalAlpha = .55; c.fillRect(Math.min(x0, x1), TY - 108.6, Math.abs(x1 - x0), 1); c.globalAlpha = 1; } }
        lyric(c, t, { chars: l.chars.slice(0, 3), times: l.times.slice(0, 3), x: id === 'M18' ? 404 : 374, y: TY + 38, size: 118, weight: 600, track: -.03, sx: .94 });
        lyric(c, t, { chars: ['厌'], times: [t3], x: 1396, y: TY + 2, size: 240, weight: 900, align: 'c', pop: .22, flash: .05 });
        if (t > t3 + .1) { c.globalAlpha = clamp((t - t3 - .1) / .1) * .8; id === 'M18' ? mono(c, 'UGH.', 1520, TY + 142, { size: 13, color: C.mist, align: 'r', track: .14 }) : mono(c, 'UGH.', 1532, TY + 116, { size: 13, color: C.mist, track: .14 }); }
      });
      const f = book.FIT[id], [xl] = toScr(cam, book.COL[0], 0), [xr] = toScr(cam, book.COL[1], 0), edge = id === 'M18' ? 190 : 40, flash = id === 'M04' ? kick(t, LOCK, .34, 1.6) : 0;
      const look = id === 'M18' ? { exp: 1.20, con: 1.18, sat: .92 } : { exp: 1.20, con: 1.18, sat: .92 };
      g.group(() => g.art(id, { pin: f.pin, x: f.x, y: f.y, s: f.s, ...look, keep: 1, grad: { p: [560, 120, 1400, 980], a: '#ffffff', b: '#5f6d78', k: .82 }, rim: { c: '#dff2f8', w: 7 + 2 * flash, k: .34 + 1.0 * flash, dir: [-1, -.55] }, rim2: { c: '#a8dbe6', w: 5 + 2 * flash, k: .16 + .7 * flash, dir: [1, -.35] },
        shadow: { x: 26, y: 20, b: 60, a: .55, c: '#020304' }, fx: 'a*=S(uE.x,uE.x+uE.z,scr.x)*S(uE.y,uE.y-uE.z,scr.x); c*=mix(.35,1.,S(uE.x,uE.x+uE.z*1.6,scr.x)*S(uE.y,uE.y-uE.z*1.6,scr.x));', u: { uE: [xl + 6, xr - 6, edge * cam.z, 0] } }), { clip: { n: [1, 0], d: xl }, clip2: { n: [-1, 0], d: -xr } });
    });
    book.fold(g, cam, 1);
  });
}
// 红线：左手 → 右手。A/B 为 M18 手上的像素；back=从竖条后面穿过
const CORDS = [
  { a: [755, 815], b: [1080, 945], back: 0 }, { a: [735, 934], b: [1081, 803], back: 1 }, { a: [700, 831], b: [1163, 826], back: 0 }, { a: [872, 856], b: [1136, 700], back: 1 }, { a: [862, 979], b: [966, 956], back: 0 },
];
const BARX = [872, 1048];                                  // 炭黑竖条
function cordEnds(t, cam, hv) {
  const T = (p, h) => { const [x, y] = toScr(cam, ...p), a = h.r, dx = x - 960, dy = y - 540; return [960 + h.x + dx * Math.cos(a) - dy * Math.sin(a), 540 + h.y + dx * Math.sin(a) + dy * Math.cos(a)]; };
  return CORDS.map((s, i) => ({ ...s, A: T(book.onPage('M18', ...s.a), hv.L), B: T(book.onPage('M18', ...s.b), hv.R), i }));
}
/** 裂口下的一切：画稿底、炭黑竖条与竖排字、线在纸上的投影 */
function under(g, t, cam, S, dy = 0) {
  const c1 = { ...cam, z: 1 + (cam.z - 1) * .55 }; g.cam2(c1, () => g.tex(book.draft(g)));
  g.ink(c => {
    for (const s of S) book.cord(c, s.A, s.B, { ...s.o, shadow: { x: 20, y: 26, b: 4, c: 'rgba(38,48,58,.55)' } });
    c.save(); const p = toScr(c1, 0, 0); c.translate(p[0], p[1]); c.scale(c1.z, c1.z);
    const drop = 26 * (1 - tw(t, OPEN, OPEN + .5, E.outExpo)), [x0, x1] = BARX, yb = 878 - drop;
    for (let i = 0; i < 5; i++) { c.fillStyle = 'rgba(30,38,46,.085)'; c.fillRect(x0 + 6 + i * 3, -20, x1 - x0 + i * 3, yb + 26 + i * 4); }
    const gr = c.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, '#171c20'); gr.addColorStop(.5, '#101417'); gr.addColorStop(1, '#0c0f12'); c.fillStyle = gr; c.fillRect(x0, -20, x1 - x0, yb + 20);
    c.fillStyle = 'rgba(210,225,232,.35)'; c.fillRect(x0, -20, 1, yb + 20); c.fillStyle = 'rgba(210,225,232,.10)'; c.fillRect(x1 - 7, -20, 1, yb + 20);
    // 底端红方块与编号；「选」一到，它撑大成实心
    const kk = tw(t, SEL, SEL + .16, E.outBack), q = 20 + 8 * kk; c.fillStyle = C.red; c.fillRect(x0, yb + 12, q, q); mono(c, t < SEL ? '1 / 2' : '2 / 2', x0 + q + 11, yb + 12 + q * .5 + 5, { size: 14, weight: 700, color: '#1a2025', track: .1 }); mono(c, 'BOTH', x1, yb + 12 + q * .5 + 5, { size: 13, color: '#5c6972', align: 'r', track: .16 });
    const o = { size: 100, dir: 'v', x: 960, y: 146, track: .022, color: C.white }, L = line('h2');
    lyric(c, t, { ...o, id: 'h2', per: (ce, dt) => ce.i === 4 ? { color: C.white, s: 1 + .16 * tw(dt, 0, .12, E.outExpo) } : ce.i === 2 && dt >= 0 ? {} : null });
    c.globalCompositeOperation = 'destination-over'; c.fillStyle = gr; c.fillRect(x0, -20, x1 - x0, yb + 20); c.globalCompositeOperation = 'source-over';
    if (t >= SEL) { const k = kick(t, SEL, .22, 1.4); if (k > 0) { c.strokeStyle = C.red; c.lineWidth = 3; c.strokeRect(x0 + 14 - 26 * k, 146 + 4 * 102.2 - 10 - 20 * k, x1 - x0 - 28 + 52 * k, 122 + 40 * k); } }
    c.restore();
  });
}
/** H2：手已不在，线成了穿过纸面、把两半缝在一起的线 */
const pins = (c, S, a = 1) => { if (a <= 0) return; c.save(); c.globalAlpha = a; for (const s of S) { book.pinhole(c, s.A, s.B, s.i + 1); book.pinhole(c, s.B, s.A, s.i + 11); } c.restore(); };
/** 线本体：画在两半纸之上，跨过撕边与竖条 */
function cordsOver(c, t, cam, hv, S, pin = 0) {
  const c1z = 1 + (cam.z - 1) * .55, bx = BARX.map(x => (x - cam.cx) * c1z + cam.cx + cam.x);
  if (pin) pins(c, S);
  for (const s of S) {
    const eL = CX - hv.X - 24, eR = CX + hv.X - 6; c.save(); c.beginPath(); c.rect(-50, 0, eL + 50, 1080); c.rect(eR, 0, 2000, 1080); c.clip(); book.cord(c, s.A, s.B, { ...s.o, shadow: { x: 5, y: 7, b: 2, c: 'rgba(2,3,4,.75)' } }); c.restore();
    book.cord(c, s.A, s.B, { ...s.o, hide: s.back ? bx : null });
  }
}
const H1 = {
  id: 'H1', t0: 93.86, t1: 96.26, art: ['M18'],
  init(g) { book.crackTex(g); book.bookBase(g); book.draft(g); },
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .16; P.bloom = .40; P.thr = 1.0; P.con = 1.03;
    const cam = bookCam(t), hv = halves(t), pg = page(g, t, cam, 'M18');
    if (!hv) { g.tex(pg.texture, { screen: true }); book.axis(g, cam); }
    else {
      const op = t >= OPEN, vb = .9 + 9 * kick(t, OPEN + .05, .5, 1.6) + 6 * kicks(t, [SEL, DE], .34, 1.6);
      const S = op ? cordEnds(t, cam, hv).map((s, i) => ({ ...s, o: { w: 4.6, vib: vb * (.7 + .5 * h1(i + 3)), ph: t * (150 + 22 * i) + i * 2.1, mode: i % 2 ? 1 : 2, sag: 70 * (1 - tw(t, OPEN, OPEN + .16, E.outQuad)) + 5 } })) : [];
      under(g, t, cam, S);
      book.tear(g, pg.texture, { L: hv.L, R: hv.R, sq: hv.sq, cam, eye: EYE.M18, core: op ? 15 : 10 * tw(t, RIP, RIP + .06), curl: 1, band: tw(t, RIP + .02, RIP + .14), sh: 1, lit: op ? .5 * kick(t, OPEN, .12) : 1.5 * kick(t, RIP, .15, 1.7) + .10 });
      g.ink(c => { if (op) cordsOver(c, t, cam, hv, S); book.scraps(c, t, [{ t0: RIP, n: 26, seed: 4, v: [60, 420], s: [2, 6], life: [.2, .5] }, { t0: OPEN, n: 60, seed: 9, v: [300, 1500], s: [3, 13], gx: 10 }]); });
      if (flashAt(t, OPEN, 2) || flashAt(t, SEL, 2) || flashAt(t, DE, 2)) book.dotFlash(g, { cell: 14, inv: flashAt(t, SEL, 2) ? 1 : 0 });
    }
    g.free(pg);
    jolt(g, [[RIP, 13, .26], [OPEN, 30, .4, 0], [SEL, 8, .2], [DE, 9, .22]]); P.bx = 44 * kick(t, OPEN + .02, .06, 1);
  },
};
const H2 = {
  id: 'H2', t0: 96.26, t1: 97.46, art: ['M04'],
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .18; P.bloom = .5; P.thr = 1.0; P.con = 1.04;
    const cam = bookCam(t), hv = halves(t), pg = page(g, t, cam, 'M04'), bite = t >= BITE, lk = t >= LOCK, dl = t - LOCK;
    // 线：随缝合拢松垂，拼死一刻被咬断
    const L0 = 2 * 341, gap = 2 * hv.X, sag = t > 96.49 && !bite ? Math.sqrt(Math.max(0, 3 * gap * (L0 - gap) / 8)) * .62 : 0;
    const S = !bite ? cordEnds(t, cam, hv).map((s, i) => ({ ...s, o: { w: 4.6, vib: t < 96.49 ? .9 : 2.4, ph: t * (150 + 22 * i) + i * 2.1, mode: i % 2 ? 1 : 2, sag: 5 + sag * (.62 + .6 * h1(i * 3.3 + 1)) } })) : [];
    under(g, t, cam, S);
    const hot = t >= HOT ? .90 + .06 * Math.sin(t * 70) + .45 * kick(t, HOT, .1) : 0;
    book.tear(g, pg.texture, { L: hv.L, R: hv.R, cam, eye: EYE.M04, core: bite ? 8.5 : 15, curl: bite ? .7 : 1, band: 1, sh: 1, lit: 1.9 * kick(t, BITE, .13, 1.5), hot, hotW: kick(t, HOT, .07, 1), hole: [CX, CY, 96 * tw(t, BITE, BITE + .05)] });
    g.free(pg);
    const [fx, fy] = toScr(cam, CX, CY);
    g.ink(c => {
      if (!bite) cordsOver(c, t, cam, hv, S, 1);
      else { const k = (t - BITE) / .30, R0 = cordEnds(t, cam, hv); pins(c, R0, 1 - inv(BITE, BITE + .045, t)); if (k < 1) R0.forEach((s, i) => { const m = [(s.A[0] + s.B[0]) / 2, (s.A[1] + s.B[1]) / 2]; book.whip(c, s.A, m, k * (1 + .2 * h1(i)), { dir: -1, seed: i + 1 }); book.whip(c, s.B, m, k * (1 + .2 * h1(i + 9)), { dir: 1, seed: i + 2 }); }); }
      book.scraps(c, t, [{ t0: BITE, n: 90, seed: 21, v: [260, 1700], s: [2, 10], life: [.22, .62] }]);
      // 裂缝左侧：随字向下长出的炭黑窄条
      const l4 = line('h4'), bk = Math.max(tw(t, 97.11, 97.20, E.outExpo) * .56, 0) + .44 * tw(t, l4.times[1] - .06, l4.times[1] + .05, E.outExpo);
      if (bk > 0) { const x = 634, w = 126, y0 = 120, y1 = lerp(y0, 128 + 2 * 114 + 40, bk); c.fillStyle = 'rgba(2,3,4,.45)'; c.fillRect(x + 9, y0, w, y1 - y0 + 10); c.fillStyle = '#0a0d10'; c.fillRect(x, y0, w, y1 - y0); c.fillStyle = C.red; c.fillRect(x, y1 - 5, w, 5); lyric(c, t, { chars: l4.chars.slice(0, 2), times: l4.times.slice(0, 2), x: x + w / 2, y: 144, size: 110, dir: 'v', track: .02, color: C.white }); c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#0a0d10'; c.fillRect(x, y0, w, y1 - y0); c.globalCompositeOperation = 'source-over'; }
      // 指尖准星：白 → 红
      if (bite) {
        const a = clamp((t - BITE) / .03), col = lk ? C.red : C.white, kk = lk ? spring(dl, 4.2, 13) : 0; c.save(); c.globalAlpha = a; c.translate(fx, fy);
        const r0 = lerp(30, 40, kk) + 26 * kick(t, BITE, .1); c.strokeStyle = 'rgba(4,6,8,.55)'; ui.cross(c, 0, 0, r0 + 20, 11, 5.5); ui.ring(c, 0, 0, r0, 4.5); ui.cross(c, 0, 0, r0 + 20, 11, 2.6, col); ui.ring(c, 0, 0, r0, 1.8, col); ui.dot(c, 0, 0, 3.4, col);
        if (lk) {
          const ex = E.outExpo(clamp(dl / .16)), xl = (book.COL[0] - cam.cx) * cam.z, xr = (book.COL[1] - cam.cx) * cam.z; c.strokeStyle = C.red; c.lineWidth = 1.4; c.globalAlpha = .9; // 一纵一横拉向栏界
          c.beginPath(); c.moveTo(-r0 - 30, 0); c.lineTo(lerp(-r0 - 30, Math.max(xl, -fx), ex), 0); c.moveTo(r0 + 30, 0); c.lineTo(lerp(r0 + 30, Math.min(xr, 1920 - fx), ex), 0); c.moveTo(0, -r0 - 30); c.lineTo(0, lerp(-r0 - 30, 118 - fy, ex)); c.moveTo(0, r0 + 30); c.lineTo(0, lerp(r0 + 30, 962 - fy, ex)); c.stroke();
          const b = lerp(300, 122, kk); c.globalAlpha = 1; ui.corners(c, -b, -b * .86, b * 2, b * 1.72, 34, 4, C.red); // 四角括弧
          const m = clamp((dl - .05) / .08); if (m > 0) { c.globalAlpha = m; c.fillStyle = C.red; const X = 156, Y = -88; c.fillRect(X, Y - 20, 122, 28); mono(c, 'LOCKED', X + 11, Y, { size: 18, weight: 700, color: '#0a0d10', track: .1 }); mono(c, decode('TGT  BOTH', clamp((dl - .06) / .16), t, { seed: 3 }), X, Y + 36, { size: 15, color: C.white, track: .1 }); mono(c, decode('SEP  0.0 mm', clamp((dl - .1) / .18), t, { seed: 5 }), X, Y + 59, { size: 15, color: C.white, track: .1 }); }
        }
        c.restore();
      }
    });
    if (flashAt(t, 97.46 - 2 / 60, 3)) book.dotFlash(g, { cell: 14 });
    const bf = kick(t, BITE, .066, 1.25); if (bf > 0) { burst(g, bf, [1.75, 1.95, 2.05]); P.con = 1.04 + .24 * bf; P.bloom = .5 * (1 - .86 * bf); } g.flash(BITE, .20, .018, '#eaf4f8', 1);
    jolt(g, [[BITE, 34, .34, 0], [BITE + .01, 14, .3], [LOCK, 10, .2], [HOT, 9, .16]]); P.bx = t < BITE ? 40 * smooth(.86, 1, inv(96.49, BITE, t)) : 0; P.rc = [fx, fy]; P.rad = .055 * kick(t, LOCK, .06, 1);
  },
};

// ==================================================================== H3 抹死旧弹窗
const HIT1 = 97.46, HIT2 = 97.78;
const XA = { a: [84, 18], b: [1868, 962], w: 188, seed: 3.1 }, XB = { a: [1846, 40], b: [92, 948], w: 170, seed: 7.4 };   // 两笔不等粗、不等角：手砸出来的叉
const H3 = {
  id: 'H3', t0: 97.46, t1: 98.91, art: [],
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .34; P.bloom = .22; P.thr = 1.05; P.con = 1.06; P.grain = .055;
    const h1t = E.outExpo(inv(HIT1, HIT1 + .10, t)), h2t = E.outExpo(inv(HIT2, HIT2 + .10, t)), cam = { cx: 960, cy: 505, z: 1 + .040 * inv(97.46, 98.91, t) + .020 * h1t + .026 * h2t + .020 * kick(t, HIT1, .16) + .024 * kick(t, HIT2, .18) };
    const S = ([x, y]) => [(x - cam.cx) * cam.z + cam.cx, (y - cam.cy) * cam.z + cam.cy], ps = .93;
    g.cam2({ ...cam, z: 1 + (cam.z - 1) * .3 }, () => plate(g, { age: 1, light: .8, slide: 40 * inv(97.46, 98.91, t) }));
    g.cam2(cam, () => {
      const jolt = [6 * h1t - 11 * h2t, 7 * h1t + 5 * h2t], tint = lerp(lerp(.88, .80, h1t), .70, h2t);
      popup(g, t, { x: 960 + jolt[0], y: 412 + jolt[1], s: ps, rot: -.010 * h1t + .017 * h2t, fade: 1, crack: 2 + .5 * h1t + .5 * h2t, prog: .63, stuck: true, warn: 1, ring: 1, tint: [tint * .97, tint, tint * 1.01], shadow: 1.5 });
      g.ink(c => {
        const L = line('h4'), sz = 152, w = POP.w * ps, x0 = 960 - w / 2, tr = (w - 7 * sz) / 6 / sz, Y = 700;
        c.save(); c.globalAlpha = .5; c.fillStyle = '#0d1317'; c.fillRect(x0, Y - 104, w, 1.5); c.restore();
        lyric(c, t, { id: 'h4', x: x0, y: Y, size: sz, weight: 900, track: tr, color: '#0a0e11', boxColor: '#0a0e11', per: (ce, dt) => dt < .10 && ce.i >= 2 ? { color: dt < .085 ? C.red : '#0a0e11' } : null });
        for (let i = 2; i < 7; i++) { const k = kick(t, L.times[i], .13, 1.4); if (k > 0) { c.save(); c.globalAlpha = k * .9; c.fillStyle = C.red; const X = x0 + (i + .5) * sz + i * tr * sz; c.fillRect(X - sz * .5, Y + sz * .60, sz, 5); c.restore(); } } // 每字猩红一闪
        // 召回状态行：第二笔落下即改标作废
        const v = t >= HIT2, y = 836, k = v ? clamp((t - HIT2) / .12) : 1; c.fillStyle = v ? C.red : '#141b20'; c.fillRect(x0, y - 12, 13, 13); mono(c, 'RECALL  VOICE/0032', x0 + 26, y, { size: 15, color: '#141b20', track: .12 }); const sw = 178, sx = 960 - sw / 2; if (v) { c.fillStyle = C.red; c.fillRect(sx - 14, y - 21, lerp(0, sw + 28, E.outExpo(k)), 30); } mono(c, v ? decode('STATUS  VOID', k, t, { seed: 4 }) : 'STATUS  HELD', 960, y, { size: 17, weight: 700, color: v ? '#0a0e11' : '#141b20', align: 'c', track: .12 });
        c.strokeStyle = 'rgba(20,27,32,.55)'; ui.ln(c, x0 + 250, y - 5, sx - 30, y - 5, 1); ui.ln(c, sx + sw + 30, y - 5, x0 + w, y - 5, 1); if (v) { c.strokeStyle = C.red; ui.ln(c, x0 + 26, y - 5, lerp(x0 + 26, x0 + 232, E.outExpo(k)), y - 5, 2); }
      });
    });
    const st = (q, t0) => { const dt = t - t0; if (dt < -1e-4) return; const k = E.outQuart(clamp((dt + 1 / 60) / .092)); stroke(g, { ...q, a: S(q.a), b: S(q.b), w: q.w * cam.z, k }); };
    st(XA, HIT1); st(XB, HIT2);
    if (t > HIT2) g.ink(c => drips(c, [[1160, 566, 74, 7, .0], [1372, 690, 118, 9, .06], [560, 716, 96, 8, .12], [742, 596, 46, 5, .2]].map(([x, y, l, w, d]) => [...S([x, y]), l * cam.z, w, d]), inv(HIT2 + .10, 99.4, t)));
    const ex = kicks(t, [HIT1, HIT2], .075, 1.6); burst(g, ex, [1.62, 1.24, 1.22]); P.con = 1.06 + .22 * ex; P.bloom = .22 * (1 - .7 * ex);
    jolt(g, [[HIT1, 40, .30, .49], [HIT2, 46, .34, 2.66], [HIT2 + .02, 12, .26]]); P.bx = 16 * kicks(t, [HIT1, HIT2], .034, 1);
  },
};

// ==================================================================== H4 三块巨碑
const T4 = [98.91, 98.98, 99.28, 99.58, 99.74, 99.88], FACE = [1155, 421];            // FACE：眼睛中点在画面上的位置，H4 末帧与 H5 共用
const lp = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** 机位 [px,py,pz, 偏航, 俯仰, 侧倾, 视角]，相对第 i 块碑 */
const rel = (i, p) => { const o = at(i); return [o[0] + p[0], p[1], o[2] + p[2], ...p.slice(3)]; };
const POSE = { A: rel(0, [-.02, -.06, 3.62, 0, 0, 0, 40]), B: rel(0, [2.05, -1.35, 7.6, -.60, .055, -.15, 47]), C: rel(1, [1.55, -1.10, 6.25, -.42, .125, .15, 47]), D: rel(2, [3.0, -1.75, 13.0, -.20, .100, -.13, 47]) };
const VIA = { B: rel(0, [.9, -.3, 4.2]), C: [-3.9, -.7, -.6], D: [-10.2, -.6, -1.2], E: rel(2, [.6, .1, 5.6]) };
const POSE_E = d => { const r = -.2751, e = onSlab(2, 766, 644), k = 540 / Math.tan(20 * Math.PI / 180) / d, X = (FACE[0] - 960) / k, Y = (540 - FACE[1]) / k, R = [Math.cos(r), -Math.sin(r)], U = [Math.sin(r), Math.cos(r)]; return [e[0] - X * R[0] - Y * U[0], e[1] - X * R[1] - Y * U[1], e[2] + d, 0, 0, r, 40]; };
const spr = dt => dt <= 0 ? 0 : 1 - Math.exp(-25 * dt) * Math.cos(TAU * 3.3 * dt);
function sweep(a, b, via, u, bank) { const p = [0, 1, 2].map(i => (1 - u) * (1 - u) * a[i] + 2 * u * (1 - u) * via[i] + u * u * b[i]), q = a.slice(3).map((v, i) => lerp(v, b[3 + i], u)), h = Math.sin(Math.PI * clamp(u)); q[0] += bank[0] * h; q[2] += bank[1] * h; return [...p, ...q]; }
const creep = (p, k) => { const f = [Math.sin(p[3]), Math.sin(p[4]), -Math.cos(p[3])]; return p.map((v, i) => i < 3 ? v + f[i] * k : v); };
function pose4(t) {
  const A = u => creep(POSE.A, .22 * u), B = u => creep(sweep(A(T4[1] - T4[0]), POSE.B, VIA.B, spr(u), [-.10, -.10]), .55 * u), C = u => creep(sweep(B(T4[2] - T4[1]), POSE.C, VIA.C, spr(u), [-.34, .20]), .55 * u), D2 = u => creep(sweep(C(T4[3] - T4[2]), POSE.D, VIA.D, spr(u), [-.36, -.22]), .9 * u);
  if (t < T4[1]) return A(t - T4[0]); if (t < T4[2]) return B(t - T4[1]); if (t < T4[3]) return C(t - T4[2]); if (t < T4[4]) return D2(t - T4[3]);
  const x = clamp((t - T4[4]) / (T4[5] - T4[4])), a = Math.pow(x, 2.05), b = .34 * Math.pow(1 - x, 3.3); return sweep(D2(T4[4] - T4[3]), POSE_E(2.272 + .17 * Math.pow(1 - x, 1.15)), VIA.E, a / (a + b), [.10, .06]);
}
const camOf = ([x, y, z, yw, pt, r, fov]) => { const c = Math.cos(pt); return makeCam([x, y, z], [x + Math.sin(yw) * c, y + Math.sin(pt), z - Math.cos(yw) * c], fov, r, .05, 160); }, cam4 = t => camOf(pose4(t));
/** 机位 p 里、画面 (x,y) 处、纵深 d 米的世界坐标：前景小框就照构图反推着摆 */
const place = (p, x, y, d) => { const c = camOf(p), v = new THREE.Vector3(x / 960 - 1, 1 - y / 540, .5).unproject(c).sub(c.position), f = c.getWorldDirection(new THREE.Vector3()); return v.multiplyScalar(d / v.dot(f)).add(c.position).toArray(); };
const FILMS = () => [['P03', place(POSE.B, 236, 322, 3.5), .98, .52, -.10, '31A', '0:13.46'], ['P02', place(POSE.B, 520, 792, 5.0), .92, .60, -.06, '12', '0:50.66'], ['P02', place(POSE.C, 236, 268, 3.6), .92, .36, .12, '12A', '0:50.66'], ['P03', place(POSE.D, 170, 300, 4.6), 1.02, .24, -.10, '31', '0:13.46'], ['P02', place(POSE.D, 1428, 262, 6.6), 1.0, .14, -.10, '13', '0:50.66']];
let slabs = null;
const H4 = {
  id: 'H4', t0: 98.91, t1: 99.88, art: ['Y01', 'Y02', 'Y03', 'P02', 'P03'],
  init(g) { slabs = new Slabs(g, FILMS()); },
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .30; P.bloom = .35; P.thr = 1.0;
    const cam = cam4(t), prev = cam4(Math.max(T4[0], t - 1 / 60)), hit = [T4[1], T4[2], T4[3]], dv = inv(T4[4], T4[5], t);
    const dash = [E.outQuart(clamp((t - T4[0] + .02) / .07)), E.outQuart(clamp((t - 99.375) / .07)), E.outQuart(clamp((t - 99.665) / .07))];
    const drop = hit.map(h => { const d = t - h; return d < -.10 ? 9 : d < 0 ? 2.6 * (1 - Math.pow(1 + d / .10, 2.2)) : .09 * Math.exp(-d * 26) * Math.abs(Math.cos(d * 48)); });
    const pd = (a, b) => Math.hypot(cam.position.x - a[0], cam.position.y - a[1], cam.position.z - a[2]) || b, ti = t < T4[2] ? 0 : t < T4[3] ? 1 : 2, foc = Math.max(1.2, Math.abs(cam.position.z - at(ti)[2]) / Math.max(.4, Math.cos(pose4(t)[3])));
    slabs.render(g, { cam, prev, mb: t - T4[0] > 1 / 60 ? lerp(.62, .34, dv) : 0, dash, drop, on: hit.map((h, i) => t > h - (i ? .10 : .012)), soft: lerp(1250, -300, inv(99.796, 99.852, t)), reg: [15 + 5 * Math.sin(t * 41), -10 + 4 * Math.sin(t * 33 + 1)], dot: tw(t, T4[3], T4[3] + .05), dotY: .9 * (1 - E.outBack(clamp((t - T4[3]) / .16), 2.2)), dotHot: kick(t, T4[3], .2), dof: dv > .55 ? null : { f: foc, a: 2.6, max: 12 }, exp: 1 });
    // 落位的出字方框：贴着立体假名的四角透视框
    g.ink(c => {
      hit.forEach((h, i) => { const d = t - h; if (d < (i ? -.07 : -.012) || d > .5) return; const m = slabs.kana[i], { p, s: z, b } = m.userData, y = m.userData.base, q = lerp(.42, .05, E.outCubic(clamp((d + .07) / .07))), x0 = p[0] + (b.min.x - q) * z, x1 = p[0] + (b.max.x + q) * z, y0 = y + (b.min.y - q * .4) * z, y1 = y + (b.max.y + q) * z, Q = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]].map(([a, e]) => project(cam, [a, e, p[2] + .35 * z * .3])); if (Q.some(v => v[2] > 1)) return;
        const k = clamp(d / .42), L = d < .05 ? .5 : lerp(.5, .11, E.outCubic(k)); c.save(); c.globalAlpha = d < 0 ? 1 + d / .07 : 1 - k * k; c.strokeStyle = C.white; c.lineWidth = i === 2 ? 3.4 : 2.4; c.beginPath(); for (let j = 0; j < 4; j++) { const a = Q[j], n = Q[(j + 1) % 4], pr = Q[(j + 3) % 4]; c.moveTo(lerp(a[0], pr[0], L), lerp(a[1], pr[1], L)); c.lineTo(a[0], a[1]); c.lineTo(lerp(a[0], n[0], L), lerp(a[1], n[1], L)); } c.stroke(); c.restore(); });
      // 右缘压暗竖排整句
      const X = 1812, gr = c.createLinearGradient(X - 210, 0, 1920, 0), al = 1 - E.inQuad(clamp(dv * 1.6)); c.save(); c.globalAlpha = al; gr.addColorStop(0, 'rgba(4,6,8,0)'); gr.addColorStop(.55, 'rgba(4,6,8,.80)'); gr.addColorStop(1, 'rgba(4,6,8,.92)'); c.fillStyle = gr; c.fillRect(X - 210, 0, 1920 - X + 210, 1080);
      const L = line('h5'), T = L.chars.map((_, i) => 98.914 + i * .0125), cs = lyric(c, t, { chars: L.chars, times: T, dir: 'v', x: X, y: 150, size: 74, sizes: i => i ? 1 : 1.58, track: .012, weight: 600, color: '#93a1a9', boxColor: '#cfdbe1', flash: 0, life: .22, lead0: .03, a: al, per: ce => ce.i === 0 ? { color: t >= 98.98 ? C.white : '#93a1a9', weight: 900 } : null });
      c.strokeStyle = 'rgba(169,181,188,.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(X - 78, 150); c.lineTo(X - 78, lerp(150, 926, E.outExpo(clamp((t - 98.91) / .16)))); c.stroke();
      const ro = ['', 'NO', 'NE', 'WO', 'HI', 'KI', 'NU', 'I', 'TE']; cs.forEach((ce, i) => { if (i && t > T[i]) mono(c, ro[i], X + 62, ce.y + 5, { size: 14, color: '#6f7d85', track: .06 }); }); ['KO', 'KO', 'RO'].forEach((q, i) => { const on = t >= hit[i], k = kick(t, hit[i], .16); mono(c, q, X + 62, cs[0].y - 30 + i * 34, { size: 19, weight: 700, color: on ? C.white : '#4c5860', track: .06 }); if (k > 0) { c.fillStyle = C.white; c.globalAlpha = al * k; c.fillRect(X + 58, cs[0].y - 46 + i * 34, 32, 21); c.globalAlpha = al; } });
      c.restore();
    });
    if ([T4[0], T4[2], T4[3]].some(x => flashAt(t, x, 2))) book.dotFlash(g, { cell: 15, lo: .04, hi: .62 });
    jolt(g, [[T4[0], 14, .10], [T4[1], 22, .22, 1.57], [T4[2], 26, .22, 1.57], [T4[3], 36, .26, 1.57]]);
  },
};

// ==================================================================== H5 / H6 霜荆红核：同一机位、同一刀线
const KC = [767, 818], FS = .82, K0 = [FACE[0] + (KC[0] - 810) * FS, FACE[1] + (KC[1] - 407) * FS];   // 红核中心（插画像素）→ 画面
const SLIT = [[588, 726], [1018, 735]];                    // 左右切缝的星芒中心（插画像素），连线就是刀线
const CH = [99.88, 100.12, 100.52, 100.76, 101.08, 101.52, 101.70, 102.00], [, , TO, HIKI, KIRI, NUKI, II, TE] = CH;
const PUSH = [102.262, 102.562, 102.712, 102.862, 103.012, 103.162, 103.312], NEG = 103.46 - 2 / 60;
/** 机位：{X,Y}=红核在画面上的位置，z=相对 H5 基准的倍率，r=侧倾 */
function view(t) {
  const zf = lerp(.918, 1, E.outQuint(inv(99.88, 100.03, t))), q = (t - 99.95) / 2.3, cz = q > 0 ? .058 * (q - .1 * (1 - Math.exp(-q * 10))) : 0;
  const lz = stairs(t, PUSH, [1.052, 1.27, 1.54, 1.90, 2.38, 3.05, 4.0, 5.4].map(Math.log), .13), pk = stairs(t, PUSH, [0, .34, .56, .74, .87, .95, .985, 1], .13), rush = E.inCubic(inv(103.35, NEG, t));
  const z = (t < PUSH[0] ? 1 + cz : Math.exp(lz) * (1 + .10 * (t - PUSH[0]))) * (1 + 1.15 * rush), X = lerp(K0[0], 960, pk), Y = lerp(K0[1], 540, pk);
  return { z: z * zf, X: FACE[0] + (X - FACE[0]) * zf, Y: FACE[1] + (Y - FACE[1]) * zf, r: stairs(t, PUSH, [0, -.012, .012, -.018, .020, -.026, .030, -.022], .13), pk };
}
const a2s = (V, [x, y]) => { const s = FS * V.z, dx = (x - KC[0]) * s, dy = (y - KC[1]) * s, c = Math.cos(V.r), n = Math.sin(V.r); return [V.X + dx * c - dy * n, V.Y + dx * n + dy * c]; };
const cutLine = V => { const [a, b] = SLIT.map(p => a2s(V, p)), m = (b[1] - a[1]) / (b[0] - a[0]), y = x => a[1] + (x - a[0]) * m; return { a, b, m, y, ang: Math.atan(m), A: [-90, y(-90)], B: [2010, y(2010)] }; };
const BG5 = 'uniform vec4 uC,uK,uB,uF; void main(){vec2 p=P;float n=fbm(p*.0022+3.),m=fbm(p*.012);vec3 c=vec3(.019,.025,.030)*(1.+(m-.5)*.6);float d=length((p-uC.xy)*vec2(1.,1.1))/uC.z;c+=vec3(.118,.166,.190)*exp(-d*d*1.9)*(.50+1.*n)*uC.w;vec2 dr=vec2(.5446,.8387),q=p-vec2(330.,-120.);float s=dot(q,dr),v=dot(q,vec2(dr.y,-dr.x)),w=70.+s*.16;float b=S(-w*2.4,w*.7,v)*S(w+3.,w-3.,v)*exp(-s/1150.)*(.72+.5*vn(p*vec2(.006,.004)+uB.y));c+=vec3(.105,.140,.155)*b*uB.x;vec2 k=(p-uK.xy)*vec2(1.,1.08);float dk=length(k);c=mix(c,c*.16+vec3(.235,.010,.022)*exp(-dk/430.)*(.45+1.1*n)+vec3(.020,.0015,.004)*(1.+m),uK.z);c*=mix(vec3(1.),vec3(.90,.66,.58),uK.w);c+=vec3(.062,.0012,.0030)*uK.w*exp(-dk/620.);c=mix(c,uF.rgb*(.16+.92*exp(-d*d*1.15))*(.86+.28*n),uF.w);o=vec4(c,1.);}';
// 枝蔓只绕手边支点作极小角的颤；脸与手不动
const FUV = 'vec2 q0=px-vec2(600.,760.),q1=px-vec2(1010.,780.);float w0=S(610.,330.,px.x)*S(1100.,960.,px.y),w1=S(1010.,1300.,px.x)*S(1100.,960.,px.y);px+=(uJ.x*vec2(-q0.y,q0.x)+vec2(uJ.z,0.))*w0+(uJ.y*vec2(-q1.y,q1.x)-vec2(uJ.z,0.))*w1;uv=px/uSz;';
const FFX = 'vec3 rw=t.a>.002?t.rgb/t.a:vec3(0.);vec2 kd=px-vec2(767.,818.);float dk=length(kd);float fl=exp(-pow(length((px-vec2(800.,560.))/vec2(600.,520.)),2.4));c*=mix(mix(uL.x,.50,S(1010.,1230.,px.x)),1.,fl);float rd=S(.12,.42,(rw.r-max(rw.g,rw.b))/max(rw.r,.05)),cr=rd*S(1.2,.8,length((px-vec2(768.,824.))/vec2(64.,98.)));c=mix(c,c*vec3(.62+.42*uL.y,.42,.5)+vec3(.10*uL.y,.0,.008),cr);c*=1.-rd*(1.-cr)*.35;float hp=uL.z;if(hp>0.){vec2 st=-kd/max(dk,1.)/uSz;float l0=luma(rw),em=0.;for(int i=1;i<=4;i++){float w=1.5+float(i*i)*1.15;em+=max(l0-luma(textureLod(tMap,uv+st*w,float(i)*.6).rgb)-.03,0.);}em=min(em*.5,1.1);float fo=1./(1.+pow(dk/uH.x,2.)),up=.42+.58*S(.45,-.55,kd.y/max(dk,1.));vec3 rl=vec3(1.,.022,.036),hl=vec3(1.05,.47,.44);c=c*mix(vec3(1.),vec3(.25,.17,.19)*uH.w,hp)+(rl*(.03+1.05*l0*l0)*fo*up*1.12+mix(rl,hl,fo*fo)*em*fo*up*2.3)*hp*uH.y;}c*=1.-.80*uH.z*(1.-.55*S(.55,.95,l));';
/** 暗场 + 人物：所有打光集中在这里，H5/H6 只换差分与参数 */
function stage(g, t, V, id, { heat = 0, core = 0, red = 0, sep = 0, tense = 0, tw: tk = 0, fk = 0, fc = '#e6f3f8' }) {
  const E0 = a2s(V, [820, 520]);
  g.gen(BG5, { uC: [E0[0] - 40, E0[1] + 20, 760 * Math.min(V.z, 2.2), 1.05 - .8 * heat], uK: [V.X, V.Y, heat, red], uB: [1.25 - 1.15 * heat, t * .22, 0, 0], uF: [...hex(fc), fk] }, 'none', 'h.bg5');
  const j = (sd, f) => (n1(t * f, sd) * .6 + Math.sin(t * TAU * 23 + sd) * .4) * (.0011 + .0026 * tense) + tk * .0085 * (sd > 5 ? -1 : 1);
  g.cam2({ cx: V.X, cy: V.Y, r: V.r }, () => g.art(id, { pin: KC, x: V.X, y: V.Y, s: FS * V.z, exp: 1.13, con: 1.24, sat: .84, keep: 1, mul: [.95, .985, 1.0], rim: { c: '#dff1f7', w: 5.5, k: .62 * (1 - .58 * heat), dir: [-.62, -.78] }, rim2: { c: '#8fb6c4', w: 3.5, k: .22 * (1 - heat), dir: [.9, -.2] }, grad: { p: [V.X - 420, V.Y - 500, V.X + 560, V.Y + 330], a: '#ffffff', b: '#56636c', k: .9 }, shadow: { x: 34, y: 26, b: 60, a: .5, c: '#020304' }, uv: FUV, fx: FFX, u: { uJ: [j(1, 27), j(8, 31), sep, 0], uL: [.20, core, heat, 0], uH: [238 / Math.pow(V.z, .80), 1.42, fk, 1 / Math.pow(V.z, .5)] } }));
}
// ---- 左列唱词：「拔」砸下来，把上面的字往上挤扁
const COLX = 300, SA = [84, 172, 84, 136, 88], SB = [72, 94, 72, 82, 72, 246, 72, 72], EM5 = 256;
function column(t) { const k = E.outExpo(inv(NUKI - .03, NUKI + .06, t)), out = []; let y = lerp(152, 146, k); for (let i = 0; i < 8; i++) { const h = i < 5 ? lerp(SA[i], SB[i], k) : SB[i], em = i === 5 ? EM5 : h; out.push({ c: line('h5').chars[i + 1], i, k: em / 100, x: COLX, y: y + h / 2 + (i === 5 ? 3 : 0), w: em, h }); y += h; } return out; }
const NET = rootNet(11);
function words(g, t, V, a) {
  if (a <= 0) return; const cs = column(t), L = cutLine(V), Z = 1 + (V.z - 1) * .30, big = cs[5];
  g.ink(c => {
    c.translate(V.X, V.Y); c.scale(Z, Z); c.translate(-V.X, -V.Y);
    const k = E.outCubic(inv(100.13, 100.74, t)), d = t - HIKI, r = cs[1];
    if (t > 100.13 && t < NUKI + .06) roots(c, NET, { x: COLX, y: r.y + r.h * .40, k: k * 1.12, a: .62 * a, jit: 1.1 * inv(100.3, 100.76, t) * (d < 0 ? 1 : .3), t, pull: E.inQuad(inv(NUKI - .03, NUKI + .05, t)), cut: d >= 0 ? { y: L.y, dx: 9 * E.outExpo(clamp(d / .08)) + 20 * d, dy: 7 * E.outExpo(clamp(d / .08)) + 520 * Math.max(0, d - .05) ** 2, a: 1 - E.inQuad(clamp((d - .04) / .34)) } : null });
    lyric(c, t, { cells: cs.slice(0, 5).concat(cs.slice(6)), chars: cs.map(q => q.c), times: CH, size: 100, dir: 'v', color: C.white, a, life: .3, per: (ce, dt) => ce.i === 1 ? { weight: 900 } : ce.i > 5 ? {} : null });
    const e = t - NUKI; // 拔：自上微坠，重砸
    if (e >= -.07) { const f = clamp(e / .05), s = e < 0 ? 1 : lerp(1.30, 1, E.outExpo(f)); lyric(c, t, { cells: [{ ...big, i: 0 }], chars: ['拔'], times: [NUKI], size: 100, dir: 'v', color: kick(t, TE, .085, 1.6) > .45 ? '#0d0304' : C.red, boxColor: C.red, a, flash: 1e-6, pop: 0, life: .42, per: (ce, dt) => dt < 0 ? null : { s, dy: -54 * (1 - E.outQuint(f)) } }); }
  });
}
// ---- 两角微件：刀线小样（虚 → 实 → 走刀 → 断开错位）与图号
const STATE = [[99.88, 'EDGE', 'HOLD'], [TO, 'EDGE', 'READY'], [HIKI, 'EDGE', 'THROUGH'], [KIRI, 'ROOT', 'SEVERED'], [NUKI, 'ROOT', 'OUT'], [II, 'CORE', 'EXPOSED'], [TE, 'CORE', 'LIT']];
function corner(g, t, a) {
  if (a <= 0) return; let n = 0; STATE.forEach((s, i) => { if (t >= s[0] - 1e-4) n = i; }); const [t0, k1, k2] = STATE[n], dt = t - t0, hot = n >= 6, col = hot ? C.red : n ? C.white : C.mist, y = 908, x = 64, w = 168;
  g.ink(c => {
    c.globalAlpha = a; mono(c, k1, x, y - 24, { size: 13, color: C.ash, track: .16 }); if (n && dt < .05) { c.fillStyle = col; c.fillRect(x + 56, y - 37, 118, 18); } mono(c, decode(k2, clamp(dt / .12), t, { seed: n + 2 }), x + 62, y - 24, { size: 13, weight: 700, color: n && dt < .05 ? C.ink : col, track: .16 });
    c.lineWidth = 1.5; c.strokeStyle = n ? C.white : C.ash; const cu = n >= 2 ? E.outExpo(clamp((t - HIKI) / .1)) : 0, of = n >= 3 ? 5 * E.outExpo(clamp((t - KIRI) / .1)) + (n >= 4 ? 6 * E.outExpo(clamp((t - NUKI) / .12)) : 0) : 0;
    if (n < 2) { c.setLineDash(n ? [] : [5, 5]); c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke(); c.setLineDash([]); } else { const g0 = 6 + of; c.beginPath(); c.moveTo(x - of, y + of * .5); c.lineTo(x + 48 - g0, y + of * .5); c.moveTo(x + 48 + g0, y); c.lineTo(x + 120 - g0, y); c.moveTo(x + 120 + g0, y + of * .5); c.lineTo(x + w + of, y + of * .5); c.stroke(); c.strokeStyle = C.red; c.globalAlpha = a * (1 - clamp((t - HIKI - .1) / .3)); c.beginPath(); c.moveTo(x, y); c.lineTo(x + w * cu, y); c.stroke(); c.globalAlpha = a; }
    for (const q of [48, 120]) { c.fillStyle = n >= 2 ? C.red : n ? C.white : C.ash; c.fillRect(x + q - 1, y - 6, 2, 12); } c.fillStyle = hot ? C.red : C.ash; c.fillRect(x + 82, y - 2.5, 5, 5);
    const X = 1856; mono(c, 'FIG. 15', X, y - 24, { size: 13, weight: 700, color: C.mist, align: 'r', track: .16 }); mono(c, n < 2 ? 'THORN × 2   CORE × 1' : n < 5 ? 'THORN × ' + (n < 4 ? '2' : '0') + '   CORE × 1' : 'CORE × 1', X, y, { size: 13, color: C.ash, align: 'r', track: .12 });
  });
}
const H5 = {
  id: 'H5', t0: 99.88, t1: 100.76, art: ['M15'],
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .34; P.bloom = .42; P.thr = .98; P.con = 1.05;
    const V = view(t), L = cutLine(V), br = .5 + .5 * Math.sin((t - 99.88) * TAU * 1.15 - .6), tk = [99.88, 100.12, TO].reduce((s, a) => s + kick(t, a, .10, 2) * Math.cos((t - a) * 120), 0);
    stage(g, t, V, 'M15', { core: .15 + .45 * br, tense: inv(99.95, 100.55, t) ** 1.6, tw: tk });
    g.gen('float d=length(P-uK.xy);o=vec4(vec3(.50,.008,.026)*(exp(-d/(46.*uK.w))*.42+exp(-d/(160.*uK.w))*.20)*uK.z,0.);', { uK: [V.X, V.Y, .35 + .65 * br, V.z] }, 'add', 'h.coreglow');
    // 预斩细线：自红核向两侧展开，切缝处略亮并闪
    const e = E.outExpo(inv(TO, TO + .16, t)); if (t >= TO) g.ink(c => { const m = a2s(V, [KC[0], SLIT[0][1] + (KC[0] - SLIT[0][0]) * 9 / 430]), fl = i => .62 + .38 * h2(Math.floor(t * 30), i), seg = (x0, x1, w, al) => { c.globalAlpha = al; c.lineWidth = w; c.beginPath(); c.moveTo(x0, L.y(x0)); c.lineTo(x1, L.y(x1)); c.stroke(); };
      c.strokeStyle = '#e9f5fa'; for (const s of [-1, 1]) { const x1 = lerp(m[0], s < 0 ? 40 : 1880, e); const gr = c.createLinearGradient(m[0], 0, s < 0 ? 0 : 1920, 0); gr.addColorStop(0, 'rgba(233,245,250,0)'); gr.addColorStop(.10, 'rgba(233,245,250,.75)'); gr.addColorStop(1, 'rgba(233,245,250,.22)'); c.strokeStyle = gr; seg(m[0], x1, 1.6, 1); } c.strokeStyle = '#f4fbff'; [L.a, L.b].forEach((p, i) => { const q = clamp((e - .3) / .4); if (q <= 0) return; seg(p[0] - 74 * q, p[0] + 74 * q, 2.4, fl(i)); c.globalAlpha = fl(i + 4) * .8 * q; c.lineWidth = 1.6; const [u, w] = i ? [[1004, 640], [1027, 826]] : [[598, 650], [576, 838]]; const A = a2s(V, u), B = a2s(V, w), M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; c.beginPath(); c.moveTo(lerp(M[0], A[0], q), lerp(M[1], A[1], q)); c.lineTo(lerp(M[0], B[0], q), lerp(M[1], B[1], q)); c.stroke(); }); }, { gain: 1.5 });
    words(g, t, V, 1); corner(g, t, 1);
    defocus(g, 15 * (1 - E.outQuad(inv(99.88, 99.975, t))));
    jolt(g, [[99.88, 9, .16]]);
  },
};
let core = null, twigs = null;
const FINGER = [[[734, 730], [745, 725], [753, 737], [753, 754], [750, 777], [746, 800], [741, 823], [737, 846], [732, 869], [727, 891], [725, 911], [737, 916], [747, 908], [754, 899], [767, 881], [774, 863], [781, 846], [784, 829], [792, 811], [797, 800], [804, 797], [810, 800], [808, 826], [806, 849], [797, 877], [789, 903], [772, 944], [700, 960], [684, 889], [687, 840], [694, 823], [720, 771]], [[844, 756], [852, 750], [866, 777], [881, 826], [896, 868], [900, 930], [880, 930], [871, 891], [861, 854], [851, 809]]];
/** 指缝遮罩：手指轮廓的平滑闭合曲线（只用来挡住掌中的光核） */
function fingers(c, V, how = 'fill') { for (const F of FINGER) { const Q = F.map(p => a2s(V, p)), n = Q.length, m = i => [(Q[i % n][0] + Q[(i + 1) % n][0]) / 2, (Q[i % n][1] + Q[(i + 1) % n][1]) / 2]; c.beginPath(); c.moveTo(...m(n - 1)); for (let i = 0; i < n; i++) c.quadraticCurveTo(...Q[i], ...m(i)); c.closePath(); c[how](); } }
const H6 = {
  id: 'H6', t0: 100.76, t1: 103.46, art: ['Z01', 'Z02', 'Z03', 'Z04'],
  init(g) { core = new Core(5); twigs = new Twigs(3, 17); },
  render(g, t) {
    const P = g.post; P.lb = LB; P.vig = .34; P.bloom = .46; P.thr = .98; P.con = 1.05;
    const neg = t >= NEG - 1e-4 ? (t < NEG + 1 / 60 - 1e-4 ? 1 : 2) : 0, V0 = view(t), V = neg ? { ...V0, z: V0.z * (neg > 1 ? .80 : .62), Y: 560, r: neg > 1 ? .05 : -.045 } : V0, L = cutLine(V), lit = t >= TE, pul = lit ? Math.max(kick(t, TE, .5, 2), ...PUSH.map(p => kick(t, p, .16, 1.6))) : 0, turn = .5 + (t - TE) * .35;
    const mask = () => g.inkTex(c => { c.fillStyle = '#000'; fingers(c, V); });
    const id = t < KIRI ? 'Z01' : t < NUKI ? 'Z02' : t < II ? 'Z03' : 'Z04', heat = lit ? 1 : .16 * smooth(II, TE, t), dn = 1 - inv(PUSH[0], PUSH[2] + .1, t);
    const f1 = kick(t, HIKI, .080, 1.9), f2 = kick(t, NUKI, .085, 1.8), f3 = kick(t, TE, .085, 1.6), sep = t < KIRI ? 0 : t < NUKI ? 13 * E.outExpo(inv(KIRI, KIRI + .12, t)) + 16 * (t - KIRI) : 0;
    stage(g, t, V, id, { heat, core: .3 + .7 * smooth(II, TE, t), red: smooth(II, II + .1, t) * .8, tense: t < KIRI ? 1 : .15, sep, tw: kick(t, HIKI, .09, 2) + .6 * kick(t, KIRI, .1, 2), fk: Math.max(f1, f2, f3 * .96), fc: t < KIRI ? '#e3f1f7' : t < II ? '#ffe3e4' : '#e00a1e' });
    if (V.z > 1.45) defocus(g, neg ? 7 : Math.min(17, (V.z - 1.45) * 5));
    const Zg = Math.pow(V.z, .78); g.gen('vec2 q=P-uK.xy;float d=length(q);vec2 n=q/max(d,1.);float ry=pow(vn(n*3.4+uR.x+7.),2.6)*(.35+.9*vn(n*9.5-uR.x*.8+31.))*1.5*(1.-.86*S(.80,.97,-n.y));o=vec4((vec3(.74,.012,.026)*(exp(-d/(54.*uK.w))*.72+exp(-d/(190.*uK.w))*.15+ry*uR.y*exp(-d/360.)*S(20.,110.,d))+vec3(.9,.36,.33)*exp(-d/(22.*uK.w))*.34*uR.z)*uK.z,0.);', { uK: [V.X, V.Y, neg ? .30 : lit ? 1 + .7 * pul : .45 + .6 * heat, Zg], uR: [t * .5 + .8, lit ? (.34 + 1.9 * kick(t, TE, .4, 1.6) * (1 - .85 * f3) + .8 * pul * (1 - f3)) / Math.pow(V.z, 1.1) : 0, lit ? 1 : 0] }, 'add', 'h.coreglow6');
    if (lit) { const gr = spring(t - TE, 3.4, 11); g.group(() => core.render(g, { x: V.X, y: V.Y + 6 * V.z, r: 66 * FS * V.z * gr * (1 + .20 * V.pk), heat: neg ? .52 : 1, pulse: neg ? 0 : pul, turn, tilt: .14 + V.r, edge: neg ? 3.4 : 1.0 + .10 * V.z, bloom: .14 }), { mask: mask(), maskInv: 1 }); }
    if (t >= NUKI) twigs.render(g, t - NUKI, [L.a, L.b], { red: lit ? 1 : 0, z: V.z });
    g.ink(c => {
      chips(c, t, [{ t0: HIKI + .02, n: 46, x: L.b[0], y: L.b[1], ang: -.35, spread: 1.7, v: [180, 1300], s: [1.5, 6], seed: 3 }, { t0: KIRI, n: 26, x: L.b[0], y: L.b[1], ang: .2, spread: 2.4, v: [80, 700], s: [1.5, 5], seed: 5 }, { t0: NUKI, n: 120, x: L.b[0] + 40, y: L.b[1], ang: -.15, spread: 2.9, v: [240, 2100], s: [1.6, 13], life: [.3, .95], seed: 7, h: 260 }, { t0: NUKI, n: 60, x: L.a[0] - 30, y: L.a[1], ang: Math.PI + .15, spread: 2.9, v: [240, 1900], s: [2, 11], life: [.35, 1.0], seed: 9, h: 240, dark: .7 }], lit ? E.outQuad(inv(TE, TE + .1, t)) * .85 : 0);
    });
    g.ink(c => sparks(c, t, [{ t0: HIKI + .005, n: 90, x: L.a[0], y: L.a[1], ang: -.2, spread: 5.6, v: [200, 2300], life: [.12, .42], seed: 4, w: 1.9 }, { t0: HIKI + .02, n: 90, x: L.b[0], y: L.b[1], ang: 0, spread: 4.4, v: [240, 2500], life: [.12, .44], seed: 6, w: 1.9 }, { t0: TE, n: 44, x: V.X, y: V.Y - 30, ang: -2.72, spread: 1.0, v: [200, 1500], life: [.2, .8], g: 300, seed: 12, w: 1.6 }, { t0: TE, n: 44, x: V.X, y: V.Y - 30, ang: -.42, spread: 1.0, v: [200, 1500], life: [.2, .8], g: 300, seed: 13, w: 1.6 }, ...PUSH.map((p, i) => ({ t0: p, n: 22, x: V.X, y: V.Y - 40 * V.z, ang: i % 2 ? -.5 : -2.64, spread: 1.5, v: [300, 2000], life: [.12, .36], g: 200, seed: 20 + i, w: 1.7 }))], { hot: '#ffffff', mid: '#ff9aa6', cold: '#e3122a' }), { blend: 'add', gain: 2.0 });
    if (t < 101.4) { const d = t - HIKI, hd = E.outQuart(clamp((d + 1 / 60) / .085)); blade(g, { a: L.A, b: L.B, head: hd, tail: E.ioCubic(inv(.07, .30, d)), w: lerp(15, .4, E.outCubic(inv(.05, .24, d))), k: 1 - E.inQuad(inv(.2, .5, d)), star: 1 - inv(.05, .16, d) }); }
    words(g, t, V, dn); corner(g, t, 1 - inv(PUSH[0], PUSH[0] + .12, t));
    slip(g, L.a, L.ang, 34 * kick(t, HIKI + 1 / 60, .085, 1.6), 4 * kick(t, HIKI + 1 / 60, .05, 1));
    P.bloom = lerp(.46, .20, V.pk); P.sat = 1 + .11 * V.pk; P.exp = 1 + .35 * Math.max(f1, f2) + .10 * f3;
    jolt(g, [[HIKI, 30, .26, 0], [KIRI, 20, .24, 1.57], [NUKI, 40, .34], [II, 14, .2], [TE, 34, .36], ...PUSH.map((p, i) => [p, 20 + i * 4, .2])]);
    P.rc = [V.X, V.Y]; P.rad = .05 * kicks(t, PUSH, .05, 1) + .10 * inv(103.38, NEG, t);
    if (neg) { // 末两帧：撞击帧——同一画面压成黑白负片，边缘的集中线扎向核心
      g.gen('vec2 q=P-uK.xy;float d=length(q*vec2(.82,1.)),a=atan(q.y,q.x)/6.28318+.5,s=0.;for(int i=0;i<3;i++){float N=120.+70.*float(i),c=floor(a*N),r=h21(vec2(c,uK.z+float(i)*7.)),r2=h21(vec2(c,uK.z+3.)),r3=h21(vec2(c,uK.z+11.)),d0=440.+430.*r2,w=.10+.34*r3*sat((d-d0)/520.);s=max(s,step(.66,r)*S(w,w-.05,abs(fract(a*N)-.5))*step(d0,d));}o=vec4(vec3(s),s);', { uK: [V.X, V.Y, 11 + neg * 5, 0] }, 'over', 'h.focus');
      P.rad = 0; P.x = P.y = P.rot = 0; P.zoom = 1; P.bloom = 0; P.sat = 0; P.exp = 2.6; P.con = 3.7; P.inv = 1; P.grain = 0; P.vig = 0;
    }
  },
};
export default [H1, H2, H3, H4, H5, H6];
