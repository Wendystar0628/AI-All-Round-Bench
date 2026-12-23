// 终段后半 L12–L23（176.78–205.32）：光从里面出来②–⑧ → 白昼 → 真空白 → 关门。
import { C, LB } from '../core/gfx.js';
import { tw, kick, kicks, idx, step, stairs, ring, E, clamp, lerp, inv, smooth, h2 } from '../core/time.js';
import { glyph, layout, frame, lyric, mono, font } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { sparks, embers } from '../kit/sparks.js';
import { voronoi, Shards } from '../kit/shards.js';
import * as wl from '../kit/woundlight.js';
import * as sf from '../kit/seamface.js';
import { Pool, poolR } from '../kit/pool.js';
import { sunDisc, meltFig, charGlyph } from '../kit/moltensun.js';
import { naField, walls, slit, column } from '../kit/press.js';
import { WINS, letterWindow, coldHeart } from '../kit/recall.js';
import { corridor } from '../kit/corridor.js';
import { HEART, heartAt } from '../kit/crystal.js';
import { swing, swingAt } from '../kit/swing.js';
import { ladder, GATES, WIDE } from '../kit/ladder.js';
import { whiteDoor, teleCam, sweep, ERODE } from '../kit/whitedoor.js';
import { STAMPS, T21, IMP, stamps, invertFlash, blade, tipAt } from '../kit/stampna.js';
import { deadHeart, crown } from '../kit/ember.js';

const T = id => line(id).times, WH = C.white, RED = C.red, HOT = C.redHot;
const SPK = { hot: '#ffffff', mid: '#ff5560', cold: '#c40d22' };
const EPS = 1e-4;
/** 收锋的一笔火星：尾细头圆 */
const streak = (c, a, b, w) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0] + nx, b[1] + ny); c.arc(b[0], b[1], w, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false); c.closePath(); c.fill(); };

// ================================================================ L12 伤口变成光源
const T10 = T('l10'), PAIN = T10[7];
/** 「痛」切成的碎片：在 1024² 字面上做 Voronoi，每片单独成图；按离伤口远近分四批，跟着后四字一批批甩走 */
let tong;
function tongPieces(g) {
  if (tong) return tong; const N = 1024, EM = 900, ps = voronoi(41, 19, { w: N, h: N });
  const full = g.still('l12.tong', N, N, c => { c.translate(N / 2, N / 2); c.fillStyle = '#fff'; glyph(c, '痛', EM, { weight: 900 }); });
  tong = { full, EM, N, ps: ps.map((p, i) => { const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]), M = 44, x0 = Math.max(0, Math.floor(Math.min(...xs) - M)), y0 = Math.max(0, Math.floor(Math.min(...ys) - M)), x1 = Math.min(N, Math.ceil(Math.max(...xs) + M)), y1 = Math.min(N, Math.ceil(Math.max(...ys) + M)), w = x1 - x0, h = y1 - y0;
    return { i, c: p.c, w, h, x: x0 + w / 2, y: y0 + h / 2, r: p.r, tex: g.still('l12.tong' + i, w, h, c => { c.translate(-x0, -y0); c.beginPath(); p.poly.forEach(([a, b], k) => k ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); c.clip(); c.translate(N / 2, N / 2); c.fillStyle = '#fff'; glyph(c, '痛', EM, { weight: 900 }); }) }; }) };
  const order = [...tong.ps].sort((a, b) => (a.c[0] - a.c[1] * .35) - (b.c[0] - b.c[1] * .35)); order.forEach((p, k) => { p.grp = Math.min(3, Math.floor(k / order.length * 4)); }); return tong;
}
// 三色错位：猩红 / 品红 / 青三层错开垫底，字芯在暗处是白、在烧白处翻成墨黑，所以一直读得清
const TONG_FX = `${wl.FLOOD} float yy=floor(uv.y*uD.w+uD.z);float hh=h21(vec2(yy,uD.z)),hk=h21(vec2(yy,uD.z+4.));vec2 q=uv+vec2((hh-.5)*uD.y*step(.36,hk),0.);vec2 dd=vec2(uD.x,0.);
  #define TA(v) ((v).x<0.||(v).x>1.||(v).y<0.||(v).y>1.?0.:tx(v).a)
  float a0=TA(q),aC=TA(q+dd),aM=TA(q-dd*.8),aR=TA(q-dd*1.7);vec3 k=vec3(.89,.05,.15)*1.05;float al=aR;k=mix(k,vec3(.93,.10,.62),aM);al=max(al,aM);k=mix(k,vec3(.10,.86,.93),aC*(1.-aM*.3));al=max(al,aC);vec3 core=mix(vec3(1.10,1.13,1.15),vec3(.018,.022,.028),S(.30,.62,fl));k=mix(k,core,a0);al=max(al,a0);k+=vec3(1.,.5,.5)*uD2.x*a0*(1.-S(.30,.62,fl));a=al*uD2.y;c=k*a;`;
const L12 = { id: 'L12', t0: 176.78, t1: 178.89, art: ['V01', 'V02'], init(g) { tongPieces(g); }, render(g, t) {
  const on = t >= PAIN - EPS, id = on ? 'V02' : 'V01', bt = [176.962, 177.262, 177.562], P = g.post;
  const STEPS = [PAIN, T10[8], T10[9], T10[10], T10[11], 178.762];                              // 过曝阶梯：痛 / く / し / て / よ / 末拍
  const fl = on ? stairs(t, STEPS, [0, .30, .44, .58, .74, .92, 1.12], .12) + .03 * (t - PAIN) : 0, R = on ? stairs(t, STEPS, [60, 210, 285, 370, 480, 640, 1000], .16) : 60;
  const leak = on ? 1 : stairs(t, bt, [.20, .36, .52, .70], .06) + .10 * kicks(t, bt, .12, 2), dip = on ? 0 : tw(t, PAIN - .06, PAIN - .012, E.outQuad);
  const pulse = kicks(t, STEPS, .16, 2), jerk = kicks(t, bt, .085, 1);
  // 机位：下甩余势急刹 → 极慢推，每拍向前一顿；「痛」一步推近
  const v0 = Math.max(0, 1 - (t - 176.78) / .15), dropY = 620 * Math.pow(v0, 3.2) - 16 * ring(t - 176.90, 5, 14);
  const S = on ? .955 * (1 + .014 * (t - PAIN)) * stairs(t, STEPS.slice(1), [1, 1.012, 1.026, 1.042, 1.062, 1.075], .10) * lerp(.86, 1, E.outExpo(clamp((t - PAIN) / .13))) : .80 * (1 + .010 * (t - 176.78)) * stairs(t, bt, [1, 1.014, 1.028, 1.044], .09);
  const pose = { pin: [741, 1000], x: 960, y: (on ? 566 : 596) + dropY, s: S }, W0 = wl.place(id, pose), U = wl.floodU(W0, fl, R);
  wl.floodBg(g, W0, { k: fl, R, hit: on ? .5 * kick(t, PAIN, .22, 2) : .25 * jerk });
  // 右侧「痛」：在人身后；唱「く」起裂开，四批碎片顺着最近伤口的光甩出去
  if (on || t > PAIN - .07) {
    const G = tongPieces(g), size = 700, k = size / G.EM, ox = 1548, oy = 440, dt = t - PAIN, z = 1 + .16 * (1 - E.outExpo(clamp(dt / .13)));
    if (dt < .034) g.ink(c => { c.translate(ox, oy); c.fillStyle = c.strokeStyle = WH; const w = size * 1.02; if (dt < 0) { c.globalAlpha = 1 + dt / .07; frame(c, 0, 0, w * (1.4 - .4 * E.outCubic(1 + dt / .07)), w * (1.4 - .4 * E.outCubic(1 + dt / .07)), 0, 3); } else { c.fillRect(-w / 2, -w / 2, w, w); c.globalCompositeOperation = 'destination-out'; glyph(c, '痛', size, {}); } });
    else {
      const w3 = W0[5] || W0[3], sp = .010 + .040 * kick(t, PAIN, .3, 1.6) + .012 * pulse, sl = .02 + .24 * kick(t, PAIN, .20, 1.5) + .05 * pulse, sd = 3 + (dt < .16 ? Math.floor(t * 40) % 9 : 0) + Math.floor(t * 7) % 2;
      for (const p of G.ps) {
        const t1 = T10[8 + p.grp] + p.r[0] * .05, q = t - t1, x0 = ox + (p.x - 512) * k * z, y0 = oy + (p.y - 512) * k * z, cx = ox + (p.c[0] - 512) * k, cy = oy + (p.c[1] - 512) * k, dx = cx - w3.x + 460, dy = (cy - w3.y) * 1.15, L = Math.hypot(dx, dy) || 1;
        const crack = t > T10[8] ? E.outExpo(clamp((t - T10[8]) / .1)) * 7 : 0; let X = x0 + dx / L * crack, Y = y0 + dy / L * crack, r = (p.r[1] - .5) * .02 * crack, s = 1;
        if (q > 0) { const m = 150 * E.outExpo(clamp(q / .10)) + 1500 * q + 5200 * q * q; X += dx / L * m + (p.r[2] - .5) * 260 * q; Y += dy / L * m + (p.r[3] - .5) * 380 * q; r += (p.r[4] - .5) * (3 + 22 * q) * Math.min(1, q * 12) * .5; s = 1 + q * 2.2 * (p.r[5] - .2); if (X > 2500 || Y < -600 || Y > 1700 || q > .6) continue; }
        g.tex(p.tex, { x: X, y: Y, w: p.w * k * z * s, h: p.h * k * z * s, rot: r, u: { ...U, uD: [sp * 1024 / p.w * (1 + 2 * clamp(q * 4)), q > 0 ? 0 : sl * 1024 / p.w * .5, sd + (q > 0 ? 0 : 0), 13 * p.h / 1024], uD2: [.6 * kick(t, PAIN, .2, 2), 1] }, fx: TONG_FX });
      }
      if (dt < .3) g.ink(c => { c.strokeStyle = fl > .5 ? C.ink : WH; c.globalAlpha = 1 - (dt / .3) ** 2; frame(c, ox, oy, size * 1.02, size * 1.02, E.outCubic(dt / .3), 3); });
    }
  }
  // 人：冷暗 → 被自身伤光映亮的剪影，边缘被身后的白吃进来
  const dark = on ? lerp(.62, .02, E.outQuad(clamp(fl / .72))) : 1, rimK = on ? .9 + 1.0 * fl : .75;
  g.art(id, { ...pose, sat: .14, con: 1.16, exp: (on ? 1 : .60) * (1 - .55 * dip), mul: [.84, .94, 1], sharp: .4, rim: { c: [.62, .82, .92], w: 8, k: (on ? .5 : .72) * (1 - dip * .5), dir: [.05, -1] }, u: { ...U, uK: [dark, rimK, leak, on ? 1 : 0], uQ0: [W0[0].x, W0[0].y, W0[1].x, W0[1].y], uQ1: [W0[2].x, W0[2].y, W0[3].x, W0[3].y], uQ2: W0[5] ? [W0[4].x, W0[4].y, W0[5].x, W0[5].y] : [W0[2].x, W0[2].y, W0[3].x, W0[3].y] },
    fx: `${wl.FLOOD} float mg=S(.05,.26,min(c.r,c.b)-c.g);float lx=luma(c);c=mix(c,vec3(lx*1.1),mg);float vg=mix(1.10,.34,S(380.,1080.,scr.y))*mix(1.,.55,S(330.,720.,abs(scr.x-960.)));vec3 alb=c;c*=mix(vg,1.,uK.w)*mix(1.,uK.x,uK.w);
      float Lt=0.;Lt+=exp(-length(scr-uQ0.xy)/92.)*.55+exp(-length(scr-uQ0.zw)/120.)+exp(-length(scr-uQ1.xy)/100.)*.8+exp(-length(scr-uQ1.zw)/120.);Lt+=uK.w*(exp(-length(scr-uQ2.xy)/110.)*.8+exp(-length(scr-uQ2.zw)/130.));
      c+=alb*vec3(1.14,1.03,1.02)*Lt*uK.z*mix(1.3,.62,uK.w);c+=vec3(.55,.02,.05)*pow(sat(Lt),2.)*uK.z*.10;float wr=1.-aAt(uv,4.2);float w2=1.-aAt(uv,2.4);c+=vec3(1.15,1.2,1.22)*(wr*wr*.95+w2*.55)*fl*uK.y;` });
  // 伤口：撕裂 → 横条光源 → 放射光线 → 火星
  wl.glitch(g, W0, on ? .55 + .4 * pulse : .30 + .25 * leak + .5 * jerk, { sc: .8, seed: 5, hz: on ? 15 : 10 });
  const bk = on ? .86 + .34 * pulse + .12 * fl : leak * .60 * (1 - dip); wl.bars(g, W0, bk, { seed: on ? 7 : 3, hz: on ? 10 : 8, len: on ? 1.12 + .25 * pulse : .72, fringe: on ? 1.1 : .55 });
  if (on) wl.rays(g, W0, .40 + .55 * kick(t, PAIN, .30, 1.6) + .22 * pulse, { len: 230 + 260 * E.outExpo(clamp((t - PAIN) / .2)) + 120 * fl, seed: 2, spin: .02 * (t - PAIN) }); else wl.rays(g, W0, .16 * leak, { len: 120, seed: 2 });
  if (on) g.ink(c => sparks(c, t, wl.wsparks(PAIN, W0, 22, { seed: 11 }), SPK), { blend: fl > .8 ? 'over' : 'add', gain: 2.2 });
  // 左上前七字：冷白细排，背景烧白后自然隐去
  if (t < 178.75) g.ink(c => { c.translate(0, dropY * .4); lyric(c, t, { id: 'l10', from: 0, to: 7, x: 104, y: 150, size: 92, weight: 600, sx: .84, track: .02, color: '#e9f1f4', a: 1 - .85 * smooth(.45, .95, fl) }); ruleL12(c, t, on); }, {});
  // 后四字压在交叉的手臂上，一字亮过一字
  if (t > T10[8] - .08) { const sz = 190, x0 = 960 - 1.5 * sz * 1.16, y0 = 912; for (let i = 0; i < 4; i++) { const ti = T10[8 + i], dt = t - ti; if (dt < -.07) continue; const g1 = 1.05 + .16 * i + .9 * kick(t, ti, .18, 2) + .2 * pulse;
      g.ink(c => { c.translate(0, dropY); lyric(c, t, { chars: [T('l10') && line('l10').chars[8 + i]], times: [ti], x: x0 + i * sz * 1.16, y: y0 - i * 7, align: 'c', size: sz * (1 + .05 * i), weight: 900, sx: .92, color: '#ffffff' }); }, { gain: g1 }); }
    g.gen('uniform vec4 uA,uB; void main(){vec2 d=(P-vec2(0.,uB.x))/vec2(1.,.72);float c=0.;c+=uA.x*exp(-length(d-vec2(uB.y,0.))/120.);c+=uA.y*exp(-length(d-vec2(uB.y+uB.z,0.))/160.);c+=uA.z*exp(-length(d-vec2(uB.y+uB.z*2.,0.))/210.);c+=uA.w*exp(-length(d-vec2(uB.y+uB.z*3.,0.))/280.);o=vec4(vec3(1.,.97,.96)*c,0.);}', { uA: [8, 9, 10, 11].map((k, i) => t >= T10[k] ? .05 + .035 * i + .14 * kick(t, T10[k], .2, 2) : 0), uB: [y0, x0, sz * 1.16, 0] }, 'add', 'l12.glow'); }
  // 右甩离场
  const wq = inv(178.74, 178.89, t), wx = -1500 * E.inCubic(wq); P.x += wx; P.bx = 1100 * E.inQuad(wq); if (v0 > 0) { P.by = 620 * Math.pow(v0, 2.2); }
  g.shake([[PAIN, 30, .32], [T10[8], 9, .14], [T10[9], 10, .14], [T10[10], 12, .14], [T10[11], 15, .18], ...bt.map(b => [b, 7, .12, 0])], 12);
  P.exp = 1 - .55 * dip + (on ? .10 * pulse : 0); if (jerk > 0) { P.gl = { amp: 46 * jerk, h: 30, p: .17, seed: Math.floor(t * 40) % 97 }; P.ca = 5 * jerk; } if (on) P.ca = 7 * kick(t, PAIN, .16, 1.5);
  g.flash(PAIN, 1, .13, '#ffffff', 1.6); P.bloom = on ? lerp(.46, .16, clamp(fl)) : .5; P.vig = on ? .18 * (1 - clamp(fl)) : .30; P.grain = lerp(.055, .02, clamp(fl));
} };
/** 左上角的发丝标注：一条细线压着前七字，读数随漏光逐拍上跳 */
function ruleL12(c, t, on) { c.save(); c.globalAlpha *= .8; c.fillStyle = '#a9b5bc'; c.fillRect(104, 226, 470 * E.outExpo(clamp((t - 176.86) / .4)), 1); const n = on ? 4 : idx(t, [176.962, 177.262, 177.562]) + 1; for (let i = 0; i < 24; i++) c.fillRect(104 + i * 20, 226, 1, i < n * 5 + 4 ? 9 : 4); mono(c, `LEAK  ${['0.08', '0.21', '0.43', '0.71', '>1.0'][n]}`, 104, 256, { size: 14, color: '#a9b5bc' }); c.restore(); }

// ================================================================ L13 光缝扫过拼脸，扫到哪翻到哪
const T11 = T('l11'), SW13 = [[179.062, 1, .46], [179.662, -1, .46], [180.262, 1, .25], [180.562, -1, .25], [180.862, 1, .24], [181.162, -1, .24], [181.462, 1, .112]];
const L13 = { id: 'L13', t0: 178.89, t1: 181.57, art: ['Q01', 'Q02'], render(g, t, s) {
  const P = g.post, sw = sf.sweepAt(t, SW13), ST = SW13.map(a => a[0]), hit = kicks(t, ST, .16, 1.8), n = idx(t, ST) + 1, enter = Math.max(0, 1 - s.lt / .17), back = !sw.on && sw.done != null ? Math.max(0, 1 - sw.done / .14) : 0;
  const z = (1 + .016 * s.lt) * stairs(t, ST, [1, 1.012, 1.024, 1.036, 1.049, 1.062, 1.076, 1.09], .16), S = 1.22 * z, K = 1 + .35 * hit + .25 * back + .05 * n;
  sf.seamFace(g, sw, { pin: [896, 652], x: 960, y: 392 - 10 * (z - 1) * 10, s: S, k: K });
  // 唱词：下巴一线，同一列同步翻色。未翻 = 白字；已翻 = 横贯的白条压黑字；「乐」永远猩红
  const SZ = 114, Y = 884, HH = 200, ov = { size: SZ, weight: 900, sx: .88, track: -.045, flash: .04, life: .3 };
  const row = (c, col) => { const per = q => q.c === '乐' ? { color: RED, s: 1.0 } : {}; c.translate(0, HH / 2); lyric(c, t, { ...ov, id: 'l11', from: 0, to: 8, x: 914, y: 0, align: 'r', color: col, per }); lyric(c, t, { ...ov, id: 'l11', from: 8, to: 15, x: 1006, y: 0, align: 'l', color: col, per }); };
  const q0 = { w: 1920, h: HH, x: 960, y: Y, u: { uS: sw.u } };
  g.gen(`uniform vec4 uS; void main(){vec2 scr=P;${sf.FLIP}float b=S(108.,40.,abs(P.y-884.));o=vec4(0.,0.,0.,b*.42*(1.-fp));}`, { uS: sw.u }, 'over', 'l13.under');
  g.ink(c => row(c, '#f6fafb'), { ...q0, fx: `${sf.FLIP}m*=1.-fp;`, gain: 1.04 });
  g.ink(c => { c.fillStyle = '#f6fafb'; c.fillRect(0, 26, 1920, 148); c.fillStyle = '#0a0d10'; c.fillRect(0, 31, 1920, 1.5); c.fillRect(0, 167.5, 1920, 1.5); row(c, '#07090b'); }, { ...q0, fx: `${sf.FLIP}m*=fp;float dl=abs(scr.x-uS.w);c*=.90+.35*exp(-dl/260.);` });
  sf.seamLight(g, sw, { k: K, res: sw.on ? clamp(Math.abs(sw.x - 960) / 260) : 0, w: 4.2 + 2.6 * hit + 1.6 * back + .22 * n, flare: .55 * hit + .4 * back });
  // 每小节首拍起扫：顺着扫向溅一把火星；平时光缝里偶尔升起几粒余烬
  const B = []; for (const [i, amt] of [[0, 1], [2, 1.15], [6, 1.6]]) { const [t0, dir, dur] = SW13[i]; if (t < t0 || t > t0 + 1) continue; for (let j = 0; j < 46 * amt; j++) { const tj = t0 + dur * .36 * h2(j, i + 9) ** 1.4, w = sf.sweepAt(tj, SW13); B.push({ t0: tj, n: 2, x: w.x, y: 30 + 1020 * h2(j, i * 3 + 1), ang: dir > 0 ? 0 : Math.PI, spread: 1.3, v: [300, 2700], life: [.12, .56], g: 1300, drag: 3.4, seed: i * 31 + j * 2.3, w: 2.1 }); } }
  g.ink(c => { sparks(c, t, B, SPK); embers(c, t, { n: 16, seed: 7, x0: sw.x - 26, x1: sw.x + 26, y0: 60, y1: 1080, up: 190, sway: 9, size: [.7, 2], color: '#ff5a5e', a: .8 }); }, { blend: 'add', gain: 2.4 });
  // 发丝标注：两侧各一枚小刻度，读出当前是哪一张脸
  g.ink(c => { const par = (sw.n + (sw.on && sw.p > 960 ? 1 : 0)) % 2; c.globalAlpha = .62; for (const [x, k, al] of [[70, par ? 'B' : 'A', 'l'], [1850, par ? 'A' : 'B', 'r']]) { c.fillStyle = '#c3ced4'; c.fillRect(al === 'l' ? x : x - 118, 74, 118, 1); mono(c, `PLATE ${k}`, x, 98, { size: 14, color: '#c3ced4', align: al, weight: 700 }); mono(c, k === 'A' ? 'SMILE' : 'TEARS', x, 118, { size: 13, color: '#8d99a1', align: al }); } });
  g.shake(ST.map((a, i) => [a, i % 2 ? 10 : 14, .15, 0]).concat([[178.89, 9, .2, 0]]), 13);
  P.x += 900 * Math.pow(enter, 3.4); P.bx = 780 * Math.pow(enter, 2.4) + (sw.on && sw.dur < .2 ? 26 : 0); g.flash(178.89, 1, .34, '#ffffff', 2.2);
  P.bloom = .26; P.vig = .30; P.grain = .05; P.exp = 1 + .05 * n * .5; P.ca = 3 * hit;
} };

// ================================================================ L14 熔光圆槽（稳镜）
const T12 = T('l12'), MELT = T12[7], RISE = [182.062, 182.362, 182.662, 182.962];
let pool;
const LV = t => stairs(t, RISE, [-1.72, -1.02, -.60, -.19, .01], .22);
/** 发梢 / 指尖 / 脚尖：化开时最先冒火星的地方（插画像素） */
const TIPS = [[110, 330], [100, 640], [210, 1040], [290, 1000], [180, 210], [560, 840], [1820, 470], [1790, 690], [1640, 1050], [1600, 260], [1360, 740], [610, 880], [1330, 920], [940, 1550], [985, 1650], [1480, 950], [700, 860], [1220, 900]];
const L14 = { id: 'L14', t0: 181.57, t1: 183.46, art: ['N02'], init(g) { pool = new Pool(g); }, render(g, t, s) {
  const P = g.post, lv = LV(t), S = 196, CX = 838, CY = 548, z = 1 + .010 * s.lt, cam = { S: S * z, x: 0, y: 0, px: CX, py: CY, roll: .02 * s.lt - .03 }, hit = kick(t, MELT, .35, 1.6), step_ = kicks(t, RISE, .28, 1.8);
  const heat = .98 + .10 * (idx(t, RISE) + 1) + .10 * step_ + .16 * hit + .25 * smooth(182.96, 183.35, t), over = t < RISE[3] + .02 ? 0 : E.inQuad(inv(RISE[3] + .02, 183.34, t)) * .72 + .42 * E.outCubic(inv(RISE[3] + .02, 183.20, t));
  pool.render(g, t, { heat: 1, level: Math.min(lv, -.001), cam, glow: .9 + .25 * heat * .5 + .5 * step_, amb: .5, key: { ang: 2.42, d: 1.4, w: .85, k: .62 } });
  const c0 = pool.at(0, 0, Math.min(lv, -.001)), R = poolR(Math.min(lv, -.001)) * c0[2], hitP = [c0[0] - 292, c0[1] + 212];
  sunDisc(g, { x: c0[0], y: c0[1], R, heat, over, rings: [[hitP[0], hitP[1], MELT, 1]], white: smooth(183.10, 183.42, t) });
  // N02：先清晰，第三拍起下沉、变淡，从末端化开
  const sink = smooth(182.062, 183.25, t), melt = Math.pow(inv(182.08, 183.30, t), 1.35), fs = .560 * z * (1 - .045 * sink), rot = -.115 + .045 * s.lt, FX = c0[0] + 18, FY = c0[1] + 6;
  meltFig(g, 'N02', { x: FX, y: FY, s: fs, rot, sink: sink * .72, melt, k: .9 + .5 * step_ + .6 * hit });
  const at = (px, py) => { const dx = (px - 972) * fs, dy = (py - 760) * fs, c = Math.cos(rot), n = Math.sin(rot); return [FX + c * dx - n * dy, FY + n * dx + c * dy]; };
  // 化开处的火星：朝镜头飘起 = 自画心外扩、变大
  g.ink(c => { TIPS.forEach(([a, b], i) => { for (let j = 0; j < 9; j++) { const q = k => h2(i * 9.7 + j * 2.1, k * 3.3), t0 = 182.10 + .055 * j + .30 * q(1), dt = t - t0, life = .45 + .5 * q(2); if (dt < 0 || dt > life) continue; const k = dt / life, inw = .10 + .055 * j, [x0, y0] = at(lerp(a, 972, inw * q(3)), lerp(b, 600, inw * q(4))), up = 1 + 1.5 * k * k * (.5 + q(5)), X = CX + (x0 - CX) * up + Math.sin(t * 5 + i + j) * 10 * k, Y = CY + (y0 - CY) * up - 60 * k * k, r = (1.2 + 3.2 * q(6) ** 2) * (1 + 1.6 * k) * (1 - k * .5); c.globalAlpha = (1 - k) ** .6; c.fillStyle = k < .28 ? '#ffffff' : k < .55 ? '#ffd9d6' : '#ff2036'; const k0 = Math.max(0, k - .18), u0 = 1 + 1.5 * k0 * k0 * (.5 + q(5)); streak(c, [CX + (x0 - CX) * u0 + Math.sin((t - .18 * life) * 5 + i + j) * 10 * k0, CY + (y0 - CY) * u0 - 60 * k0 * k0], [X, Y], r * .62); } }); }, { gain: 1.7 });
  // 「溶」：焦黑重字自镜头前砸进光面，浮着随涨，从边缘烧蚀
  if (t > MELT - .11) { const q = inv(MELT - .10, MELT, t), slam = 1 - Math.pow(q, 2.6), dt = t - MELT, burn = E.inQuad(inv(MELT + .16, 183.20, t)), size = 396 * (1 + 5.4 * slam) * (1 - .05 * kick(t, MELT, .16, 2)) * (1 + .07 * inv(MELT, 183.3, t)) * z, X = lerp(CX - 40, hitP[0], Math.pow(q, 1.6)), Y = lerp(CY + 60, hitP[1], Math.pow(q, 1.6)) - 14 * clamp(dt);
    charGlyph(g, '溶', { x: X, y: Y, size, rot: -.10 - .30 * slam + .03 * clamp(dt * 2), burn, a: clamp(q * 5), hot: clamp(dt * 9), seed: 4 });
    if (dt > .12) g.ink(c => { for (let i = 0; i < 70; i++) { const q = k => h2(i * 3.7, k * 5.1), t0 = MELT + .16 + .70 * q(1), d = t - t0, life = .28 + .42 * q(2); if (d < 0 || d > life) continue; const k = d / life, x0 = X + (q(3) - .5) * size * .95, y0 = Y + (q(4) - .5) * size * .95, up = 1 + 1.2 * k * k; c.globalAlpha = (1 - k) ** .7; c.fillStyle = k < .3 ? '#ffffff' : '#ff2036'; const r = (.8 + 1.7 * q(5) ** 2) * (1 + k), ps = kk => { const u2 = 1 + 1.2 * kk * kk; return [CX + (x0 - CX) * u2, CY + (y0 - CY) * u2 - 40 * kk]; }; streak(c, ps(Math.max(0, k - .16)), ps(k), r); } }, { gain: 1.6 }); }
  // 其余唱词沿右侧槽口圆弧：随弧转；光漫过时由白翻黑
  const cr = pool.at(0, 0, 0), RR = 3.43 * cr[2], ch = line('l12').chars, SZ = 96, seq = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11], fr = over * 1500, U = { uO: [c0[0], c0[1], fr, 0] };
  const arcText = (c, col) => { const st = .140; seq.forEach((k, n) => { const a = (n - 5) * st + (n > 6 ? .05 : -.03) + .035, ti = T12[k]; if (t < ti - .07) return; c.save(); c.translate(cr[0] + Math.cos(a) * RR, cr[1] + Math.sin(a) * RR); c.rotate(a); lyric(c, t, { chars: [ch[k]], times: [ti], x: 0, y: 0, align: 'c', size: SZ, weight: 900, sx: .92, dir: 'h', color: col }); c.restore(); }); };
  g.ink(c => arcText(c, '#f7fafb'), { u: U, fx: 'float dd=length(scr-uO.xy);m*=1.-S(uO.z*1.0-3.,uO.z*1.0-12.,dd)*step(1.,uO.z);' }); if (fr > 1) g.ink(c => arcText(c, '#0a0709'), { u: U, fx: 'float dd=length(scr-uO.xy);m*=S(uO.z*1.0-3.,uO.z*1.0-12.,dd);' });
  P.bloom = .42 + .1 * hit; P.thr = 1.0; P.vig = .28 * (1 - smooth(182.96, 183.3, t)); P.grain = lerp(.045, .0, smooth(183.1, 183.4, t)); P.exp = 1 + .10 * step_ + .5 * smooth(183.2, 183.44, t); const w = E.inQuad(inv(183.22, 183.43, t)); if (w > 0) P.flash = [1, 1, 1, w]; if (hit > 0) P.zoom = 1 + .012 * hit;
} };

// ================================================================ L15 黑墙夹字成缝
const PUSH = [183.562, 183.862, 184.162, 184.462, 184.762, 185.062, 185.362, 185.662, 185.90], HG = [1090, 812, 668, 536, 414, 304, 208, 126, 60, 3.2];
const gapAt = t => { let v = HG[0]; for (let i = 0; i < PUSH.length; i++) if (t >= PUSH[i]) { const k = inv(PUSH[i], PUSH[i] + .085, t), creep = i < 8 ? HG[i + 1] * .035 * inv(PUSH[i] + .1, PUSH[i] + .3, t) : 0; v = lerp(HG[i] * (i ? .965 : 1), HG[i + 1], E.outQuint(k)) + (i < 8 ? 5 * Math.exp(-(t - PUSH[i]) * 20) * Math.sin((t - PUSH[i]) * 90) : 0) - creep; } return Math.max(2.6, v); };
/** 墙缘火星：沿两条墙边随机高度迸出，一半往墙面上弹、一半往白场里落 */
const edgeSparks = (t, list, hgF, amt = 1) => { const B = []; for (const [t0, k] of list) { if (t < t0 || t > t0 + .9) continue; const h = hgF(t0 + .09), n = Math.round(26 * k * amt); for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, r = h2(i, t0); B.push({ t0: t0 + .03 * h2(i, 3), n: 2, x: 960 + s * h, y: 1080 * h2(i, t0 + 5), ang: r > .35 ? (s > 0 ? 0 : Math.PI) : (s > 0 ? Math.PI : 0), spread: 1.9, v: [120, 1500 * (.6 + .5 * k)], life: [.14, .62], g: 1500, drag: 3, seed: i * 1.7 + t0, w: 1.9 }); } } return B; };
const RSP = { hot: '#fff1ee', mid: '#ff2a3e', cold: '#b80c20' };
const L15 = { id: 'L15', t0: 183.46, t1: 186.05, art: [], render(g, t, s) {
  const P = g.post, hg = gapAt(t), n = idx(t, PUSH) + 1, hit = kicks(t, PUSH, .22, 2), last = t >= PUSH[8], pr = clamp(1 - hg / 900), na = [183.46, 183.61, 183.76], q = kick(t, 185.96, .30, 1.2);
  if (!last || t < PUSH[8] + .09) naField(g, { hg: Math.max(hg, 6), rows: [na[2], na[1], na[0], na[0] + .02, na[1] + .025, na[2] + .025], ero: .08 * smooth(183.9, 184.5, t) + .74 * Math.pow(smooth(184.2, 185.72, t), 1.25) + .06 * hit * pr, hot: clamp(.15 + pr + .4 * hit), drift: s.lt }); else g.fill('#000');
  const dead = last ? lerp(1, .30, E.outCubic(clamp((t - PUSH[8]) / .07))) : 1; walls(g, { hg, heat: (.55 + .75 * pr + .35 * hit) * dead + .55 * q, flare: hit * (last ? .35 : 1.1) + q * .7, thick: .115, relief: 1 });
  if (last) { const a = clamp((t - PUSH[8]) / .05); slit(g, { w: 1.5 + 2.6 * q + 1.6 * inv(186.0, 186.05, t), k: a * (.66 + .75 * q + .3 * kick(t, PUSH[8], .1, 2)), q: q * (Math.sin(t * 260) > -.3 ? 1 : .4) }); }
  const list = PUSH.map((a, i) => [a, .55 + i * .10]); g.ink(c => sparks(c, t, edgeSparks(t, [...list, [185.965, .7]], gapAt), RSP), { gain: 1.5 });
  g.shake(PUSH.map((a, i) => [a, 7 + i * 1.6, .16, 0]).concat([[185.96, 6, .14]]), 15);
  P.bloom = last ? .30 + .35 * q : lerp(.10, .50, smooth(.55, 1, pr)); P.thr = 1.05; P.vig = .22 * smooth(.1, .5, pr); P.grain = .03; P.zoom = 1 + .010 * s.lt; const w0 = 1 - inv(183.46, 183.52, t); if (w0 > 0) P.flash = [1, 1, 1, w0]; P.exp = 1 + .10 * hit * pr;
} };

// ================================================================ L16 垂直光柱（稳镜）
const T14 = T('l14'), DRUM = [186.262, 186.862, 187.462, 188.062], HGC = 436;
const colAt = t => { const k = t - 186.05; return k < 0 ? 4 : lerp(4, HGC, E.outExpo(clamp(k / .17))) + 16 * ring(k - .05, 4.2, 11) + 15 * kicks(t, DRUM, .22, 2) + 2.2 * k; };
const L16 = { id: 'L16', t0: 186.05, t1: 188.33, art: ['M20'], render(g, t, s) {
  const P = g.post, hg = colAt(t), drum = kicks(t, DRUM, .34, 2), open = E.outExpo(clamp(s.lt / .17)), z = 1 + .016 * s.lt, FY = 330, S = .775 * z;
  column(g, { hg, k: 1.0 + .22 * drum + .5 * kick(t, 186.05, .3, 2), top: 1 });
  // 人：只在光柱里亮；顶光落在泪颜上，往下沉黑；出了柱缘立刻没进死黑
  g.art('M20', { pin: [755, 600], x: 960, y: FY, s: S, sat: .06, con: 1.16, exp: 1, mul: [.93, .985, 1.02], sharp: .4, u: { uCo: [hg, drum, 0, 0] },
    fx: `float mg=S(.05,.24,min(c.r,c.b)-c.g);c=mix(c,vec3(luma(c)),mg*.8);float dx=abs(scr.x-960.);float y_=scr.y;float fc=exp(-pow(length((scr-vec2(962.,372.))*vec2(1.,.92))/300.,2.));float I=mix(.98,.10,S(330.,930.,y_))+fc*(.10+.20*uCo.y);I*=mix(1.,.55,S(.55,1.,dx/uCo.x));vec3 al=c;c*=I;
      float tp=1.-aAt(uv-vec2(0.,26.)/uSz,3.2);c+=vec3(1.05,1.06,1.06)*tp*S(620.,40.,y_)*.55;float wr=1.-aAt(uv,3.4);c+=vec3(1.1,1.08,1.07)*wr*wr*S(1080.,200.,y_)*.55;
      float ed=uCo.x-dx;float ln=exp(-pow((ed-5.)/3.2,2.));c+=vec3(1.15,.06,.12)*(ln*1.25+exp(-max(ed,0.)/26.)*.42)*(.35+al.r);c*=S(-1.,1.5,ed);a*=S(-60.,-59.,ed);` });
  walls(g, { hg, heat: .62 + .55 * drum + .5 * (1 - open), flare: drum * .9 + kick(t, 186.05, .3, 2), thick: .012, relief: .8, clean: .35 });
  // 左缘三字：贴柱缘竖排，随柱边一起被推到位；重鼓时烧红回亮
  const LX = 960 - hg - 122, SZ = 212, TY = 116, TP = 198, reheat = clamp(.30 + .75 * drum + .5 * kick(t, 186.05, .5, 1.5)); hollowTrio(g, t, { x: LX, y: TY, size: SZ, pitch: TP, k: reheat });
  g.ink(c => sparks(c, t, DRUM.flatMap((d, i) => t < d ? [] : [0, 1, 2].flatMap(j => t < T14[1 + j] ? [] : [{ t0: d, n: 20, x: LX, y: TY + j * TP, r0: 60, ang: Math.PI, spread: 4.4, v: [120, 1100], life: [.16, .8], g: 1000, drag: 3, seed: i * 7 + j * 3.1, w: 1.9 }])), RSP), { blend: 'add', gain: 1.9 });
  // 右缘小字：だって □ 言うんだ
  const RX = 960 + hg + 58; g.ink(c => { lyric(c, t, { chars: ['だ', 'っ', 'て', ' ', '言', 'う', 'ん', 'だ'], times: [T14[5], T14[6], T14[7], 0, T14[12], T14[13], T14[14], T14[15]], x: RX, y: 34, dir: 'v', size: 72, weight: 600, sx: .94, track: .0, color: '#f2f6f8' }); });
  // 下方黑带：何度でも 超宽字距砸入、极快钳拢 → 横向撕扯一瞬 → 一帧硬跳三行
  bandRows(g, t, { from: T14[8], chars: ['何', '度', 'で', 'も'], times: [T14[8], T14[9], T14[10], T14[11]], split: 187.46, size: 150, h: 142, yOne: 846, yTop: 642, rows: 3 });
  const burst = kick(t, 186.05, .30, 1.8); if (s.lt < .034) P.flash = [1, 1, 1, 1]; P.bloom = .32 + 1.5 * burst; P.thr = lerp(.98, .55, burst); P.vig = .12; P.grain = .045; P.exp = 1 + .05 * drum + 1.5 * burst; P.zoom = 1; if (s.lt < .2) P.rad = .10 * Math.pow(1 - s.lt / .2, 2);
} };
/** 「未」「完」烧红实心，「成」永远只是空心：猩红宽光晕 + 炽白细芯轮廓 */
function hollowTrio(g, t, { x, y, size, pitch, k, ts = [T14[1], T14[2], T14[3]] }) {
  const glow = 1.05 + .45 * k, mixc = (a, b, q) => a + (b - a) * q, hc = q => `rgb(255,${Math.round(mixc(16, 44, q))},${Math.round(mixc(34, 52, q))})`; g.ink(c => { ['未', '完'].forEach((ch, i) => lyric(c, t, { chars: [ch], times: [ts[i]], x, y: y + i * pitch, align: 'c', size, weight: 900, sx: .94, color: hc(Math.pow(clamp((k - .30) / .70), 1.6)), boxColor: '#ffffff', flash: .045 })); }, { gain: glow });
  const dt = t - ts[2]; if (dt > -.07) { const yy = y + 2 * pitch; g.ink(c => { c.translate(x, yy); if (dt < 0) { c.strokeStyle = WH; c.globalAlpha = 1 + dt / .07; frame(c, 0, 0, size * 1.3, size * 1.36, 0, 3); return; } if (dt < .045) { c.fillStyle = WH; c.fillRect(-size * .5, -size * .52, size, size * 1.04); c.globalCompositeOperation = 'destination-out'; glyph(c, '成', size, { sx: .94 }); return; }
      c.lineJoin = 'round'; for (const [w, a] of [[26, .10], [15, .20], [8.5, .62]]) { c.globalAlpha = a; c.strokeStyle = RED; glyph(c, '成', size, { sx: .94, mode: 'stroke', lw: w }); } }, { gain: glow }); if (dt >= .045) g.ink(c => { c.translate(x, yy); c.strokeStyle = '#ffffff'; glyph(c, '成', size, { sx: .94, mode: 'stroke', lw: 2.6 }); }, { gain: 1.25 + .7 * k }); }
}
/**
 * 横贯全幅的黑带大词：一行砸入（超宽字距 + 略放大 → 极快钳拢）→ split 前极短横向撕扯 → split 当帧硬跳成上下紧贴的 rows 行。
 * 黑带上沿：一行时在 yOne - h/2；三行时上沿 = yTop。
 */
function bandRows(g, t, { from, chars, times, split, size, h, yOne, yTop, rows = 3, sx = .90, tr = .05, cx = 960, red = -1, edge = 1 }) {
  if (t < from - .03) return; const dt = t - from, k = E.outExpo(clamp(dt / .13)), many = t >= split - EPS, track = lerp(2.1, tr, k), z = lerp(1.32, 1, k), tq = many ? 0 : inv(split - .05, split, t), n = many ? rows : 1, y0 = many ? yTop + h / 2 : yOne, pop = many ? kick(t, split, .14, 2) : 0;
  const cv = c => { const op = many ? 1 : clamp(dt / .034 + .5), tp = many ? y0 - h / 2 : y0 - h / 2 * op, bt = many ? tp + n * h : y0 + h / 2 * op; c.fillStyle = '#040506'; c.fillRect(0, tp, 1920, bt - tp); if (edge) { c.fillStyle = 'rgba(244,248,250,.85)'; c.fillRect(0, tp, 1920, 1.6); c.fillRect(0, bt - 1.6, 1920, 1.6); c.fillStyle = 'rgba(244,248,250,.20)'; for (let i = 1; i < n; i++) c.fillRect(0, tp + i * h - .5, 1920, 1); }
    for (let i = 0; i < n; i++) { c.save(); c.translate(cx, y0 + i * h); c.scale(z + pop * .03, z + pop * .03); if (dt >= 0 && !many) { c.fillStyle = '#59646b'; layout({ chars, x: 0, y: 0, align: 'c', size, weight: 900, sx, track }).forEach((q, j) => { if (t < times[j] + .034) { c.save(); c.translate(q.x, q.y); glyph(c, q.c, size, { sx }); c.restore(); } }); } if (dt >= 0) lyric(c, t, { chars, times: many ? times.map(() => -1e3) : times.map(a => Math.min(a, from + .001 + (a - from))), x: 0, y: 0, align: 'c', size, weight: 900, sx, track, color: '#f8fbfc', flash: .034, life: .25 }); c.restore(); } };
  if (tq > 0) g.ink(cv, { uv: 'float ro=floor(scr.y/21.);float hh=h21(vec2(ro,floor(uT*60.)));uv.x+=(hh-.5)*uTq*.30*step(.25,hh);', fx: 'vec4 e1=tx(uv+vec2(.035*uTq,0.)),e2=tx(uv-vec2(.035*uTq,0.));c=max(c,max(e1.rgb,e2.rgb)*.55);a=max(a,max(e1.a,e2.a)*.55);', u: { uTq: tq } }); else g.ink(cv);
}

// ================================================================ L17 镂空 na 字窗：一拍一张闪回
const CUT17 = WINS.map(w => w.t);
const L17 = { id: 'L17', t0: 188.33, t1: 190.88, art: ['M22', 'M23', 'P02', 'R01', 'V02', 'Q01', 'Q02', 'N01', 'M11', 'G07', 'M08', 'P03', 'P10', 'P11'], init(g) { corridor(g); }, render(g, t, s) {
  const P = g.post, i = Math.max(0, idx(t, CUT17)), W17 = WINS[i], nx = WINS[i + 1], dt = t - W17.t, end = i === WINS.length - 1; g.fill('#000');
  const dark = nx ? E.inQuad(inv(nx.t - .050, nx.t - .010, t)) * .94 : 0; let flash = i ? (dt < .034 ? 1 : .70 * kick(t, W17.t + .034, i > 5 ? .062 : .12, 1.6)) : 1 - E.ioCubic(inv(.10, .25, dt)), flood = 4e3;
  if (!i) { const h0 = 445, k = inv(0, .115, dt), hc = h0 * (1 - E.inQuad(k)); flood = h0 * .62 + 1100 * E.outQuad(inv(.03, .17, dt));                  // 光柱一收，字外余光熄灭，光灌进笔画
    if (k < 1) g.gen('uniform vec4 uK; void main(){float d=abs(P.x-960.);float e=uK.x-d;float w=S(-1.5,1.5,e);vec3 c=mix(vec3(1.5,1.1,1.05),vec3(1.7),S(0.,70.,e))*w;c+=vec3(1.,.05,.11)*exp(-max(-e,0.)/34.)*(1.-w);o=vec4(c*uK.y,0.);}', { uK: [hc, Math.pow(1 - k, 1.3), 0, 0] }, 'add', 'l17.col'); }
  const q = end ? inv(190.716, 190.872, t) : 0, z = end ? 1 + .05 * dt + 3.9 * Math.pow(q, 2.5) : 1 + .055 * dt;
  letterWindow(g, W17, { flash, dark, flood, z, zx: end ? HEART.x : W17.chars.length > 1 ? 960 : W17.chars[0][1], zy: end ? HEART.y : 540, dt, ring: i ? 1 : clamp((dt - .05) / .06) });
  // 右下角的小字：每换一扇窗重新框一次；末窗推进时隐去
  const a = end ? 1 - inv(190.70, 190.79, t) : 1; if (a > 0) g.ink(c => lyric(c, t, { chars: ['na'], times: [W17.t], x: 1846, y: 1004, align: 'r', size: 74, weight: 600, sx: .92, color: '#93a0a8', a, flash: .045, life: .28 }));
  g.shake(CUT17.map((c, k) => [c, 6 + k * .9, .11, 0]), 17); P.bloom = .26 + .5 * flash; P.thr = 1.02; P.vig = 0; P.grain = .05; P.exp = 1;
} };

// ================================================================ L18 NO 第二次挥空，冷心从裂痕里烧亮
const T16 = T('l16'), HIT18 = [191.362, 191.662, 191.962, 192.262, 192.562, 192.712, 192.862, 193.012], HEAT18 = [0, .17, .32, .48, .64, .75, .87, 1.0, 1.24];
const SW18 = { times: [T16[0], T16[1]], t0: 191.078, wind: .05, d1: .085, hold: .05, d2: .24, fade: .55, touch: [963, 687], c: [715, -190], a0: 1.905, a1: .52, size: 386, edge: '#ff2a3c', rim: '#e3122a', dimTo: .70, mark: false };
const L18 = { id: 'L18', t0: 190.88, t1: 193.08, art: ['P10', 'P11'], render(g, t, s) {
  const P = g.post, n = idx(t, HIT18), hit = kicks(t, HIT18, .20, 1.9), eighth = n >= 5, last = kick(t, 193.012, .30, 1.2), sw = swingAt(t, SW18), z = (1 + .020 * s.lt) * stairs(t, HIT18, HIT18.concat(0).map((_, i) => 1 + .006 * i), .10) * (1 + .010 * hit), heat = stairs(t, HIT18, HEAT18, .07);
  g.fill('#000'); g.cam2({ cx: HEART.x, cy: HEART.y, z }, () => {
    // 心背后：冷雾一点点；烧起来后是淡粉的心晕（全片只有心用粉）
    g.gen(`uniform vec4 uC,uK; void main(){vec2 d=(P-uC.xy)*vec2(1.,1.06);float r=length(d);vec2 un=d/max(r,1.);float n=fbm(P*.0045+vec2(0.,-uT*.05));vec3 c=vec3(.050,.066,.078)*exp(-r*r/250000.)*(.55+.9*n);float h=uK.x;vec3 pk=mix(vec3(.50,.015,.045),vec3(1.,.44,.54),S(.25,.95,h));c+=pk*(exp(-r/170.)*.62+exp(-r/400.)*.075)*S(.08,1.,h)*(.42+.40*uK.y)*(.75+.5*n);
      float ry=pow(vn(un*7.+3.),7.)*3.4+pow(vn(un*19.+8.),9.)*5.+pow(vn(un*47.+1.),8.)*2.6;float am=uK.z*.62+.16*S(.72,1.1,h)+.22*uK.y*S(.5,1.,h);c+=mix(vec3(1.,.55,.62),vec3(1.45,1.25,1.28),S(900.,200.,r))*ry*exp(-r/(190.+300.*uK.z))*S(60.,240.,r)*am*mix(1.,.45,S(200.,-300.,d.x)*S(700.,300.,r));o=vec4(c,1.);}`, { uC: [HEART.x + 40, HEART.y - 40, 0, 0], uK: [heat, hit, last, 0] }, 'none', 'l18.bg');
    coldHeart(g, { heat, touch: Math.max(0, kick(t, sw.tT, .42, 1.6)), hit });
  });
  swing(g, SW18);
  // 后半句：沿心的左侧外轮廓，自左上心瓣一路弧下到心尖旁
  const ch = line('l16').chars, SZ = 72, off = 68; g.ink(c => { for (let i = 2; i < 11; i++) { const q = i - 2, u = .905 - q * .0415, [hx, hy, an] = heartAt(u, { ...HEART, s: HEART.s * z }), nx = Math.sin(an), ny = -Math.cos(an), X = hx + nx * off, Y = hy + ny * off, rot = clamp(an + Math.PI - Math.PI / 2, -1.0, 1.0); if (t < T16[i] - .07) continue; c.save(); c.translate(X, Y); c.rotate(rot); lyric(c, t, { chars: [ch[i]], times: [T16[i]], x: 0, y: 0, align: 'c', size: SZ, weight: 900, sx: .94, color: '#f3f7f9' }); c.restore(); } });
  // 每一砸：裂痕里崩出几粒火星
  g.ink(c => sparks(c, t, HIT18.flatMap((h, i) => t < h || i < 1 ? [] : [{ t0: h, n: 5 + i * 3, x: HEART.x + 26, y: HEART.y - 40, r0: 90, ang: -Math.PI / 2, spread: 6.2, v: [180, 900 + i * 130], life: [.14, .55], g: 900, drag: 2.6, seed: i * 5.3, w: 1.7 }]), { hot: '#ffffff', mid: '#ffb6c0', cold: '#c40d22' }), { blend: 'add', gain: 1.9 });
  g.shake([[sw.tT, 12, .16, .4], ...HIT18.map((h, i) => [h, 9 + i * 1.3, eighth ? .13 : .18])], 18); g.flash(191.362, .26, .15, '#3a060d', 1.6);
  P.bloom = .32 + .16 * smooth(.4, 1.1, heat) + .14 * hit + .26 * last; P.thr = .95; P.vig = .10; P.grain = .05; P.exp = 1 + .10 * hit * smooth(.2, .8, heat) + .18 * last;
} };

// ================================================================ L19 黑白翻转砸碎 → 八级亮度阶梯门框
const H19 = [193.08, 193.23, 193.38], B19 = [193.462, 193.762, 194.062, 194.362, 194.662, 194.962, 195.262, 195.562];
let sh19;
const L19 = { id: 'L19', t0: 193.08, t1: 195.70, art: ['P10', 'P11'], also: ['L18'], init() { sh19 = new Shards(voronoi(77, 52, { focus: { x: 992, y: 404, k: 1.75 } }), { depth: 15, bevel: 2.4 }); }, render(g, t, s) {
  const P = g.post; g.fill('#000');
  if (t < B19[0]) {                                                                              // 三下重鼓：负片 → 正片 → 负片；裂细缝 → 错开 → 崩飞
    const n = idx(t, H19), dt = t - H19[n], neg = n !== 1, X = 992, Y = 404, tex = g.frameOf('L18', 193.079), e = E.outExpo(clamp(dt / .055)), q = n === 2 ? dt / .082 : 0;
    sh19.render(g, tex, (p, i) => { const dx = p.c[0] - X, dy = p.c[1] - Y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, near = Math.exp(-L / 520), a = n === 0 ? .16 * e : n === 1 ? lerp(.16, 1, e) : 1, m = (9 + 30 * p.r[0]) * a, fly = n === 2 ? .05 * E.outExpo(clamp(dt / .02)) + .62 * Math.pow(q, 1.7) : 0;
      return { x: ux * (m + fly * (900 + 1500 * p.r[1])) , y: uy * (m + fly * (700 + 1200 * p.r[2])), z: (p.r[3] - .35) * 90 * a + fly * (700 + 1700 * p.r[4] * (.4 + near)), rx: (p.r[1] - .5) * (.30 * a + 3.6 * fly), ry: (p.r[2] - .5) * (.34 * a + 4.2 * fly), rz: (p.r[5] - .5) * (.10 * a + 1.6 * fly) }; }, { sheen: .55, texGain: 1.12 });
    const fl = kick(t, H19[n], .075, 1.3); g.gen('uniform vec4 uF; void main(){vec2 d=P-uF.xy;float r=length(d);vec2 un=d/max(r,1.);float ry=pow(vn(un*9.+uF.w),4.)*1.6+pow(vn(un*31.+uF.w),6.)*1.4;o=vec4(vec3(exp(-r/(150.+420.*uF.z))*1.9+ry*exp(-r/(260.+700.*uF.z))*1.5)*uF.z,0.);}', { uF: [X, Y, fl, 4 + n * 7] }, 'add', 'l19.fl');
    P.inv = neg ? 1 : 0; P.sat = neg ? 0 : 1; P.con = neg ? 1.18 : 1.05; P.rad = .035 * fl; P.rc = [X, Y]; P.bloom = .3; P.vig = 0; P.grain = .05; g.shake(H19.map((h, i) => [h, 17 + i * 5, .16]), 19); return;
  }
  // 八级门框：一拍一层，落向真正的门位；整幅极缓推近，末帧与走廊里的门严丝合缝
  const z = lerp(.948, 1, inv(B19[0], 195.70, t)), sp = E.inQuad(inv(195.575, 195.70, t)), { n, r, C: ct } = ladder(g, { beats: B19, z, spill: n7(t) }), hit = kicks(t, B19, .10, 1.8), wd = n ? r[2] - r[0] : (GATES()[1][2] - GATES()[1][0]) / .711, em = wd * .72, cx = (r[0] + r[2]) / 2, cy = n ? (r[1] + r[3]) / 2 : 540, dt = t - B19[n], bk = n >= 4;
  const burn = n === 7 ? E.inQuad(inv(.055, .135, dt)) : 0, X = (cx - ct[0]) * z + ct[0], Y = (cy - ct[1]) * z + ct[1];
  g.ink(c => { c.translate(X, Y); c.scale(z, z); lyric(c, t, { chars: ['na'], times: [B19[n]], x: 0, y: -em * .1, align: 'c', size: em, weight: 900, sx: .70, color: bk ? '#050607' : '#f6fafb', boxColor: bk ? '#050607' : '#f6fafb', flash: .040, life: .24, pop: .16, boxLw: Math.max(1.2, 3.4 * wd / 1100) }); }, burn > 0 ? { u: { uBn: burn }, fx: 'float bn=vn(scr*.35)*.6+vn(scr*.12)*.4;m*=S(uBn*1.25-.12,uBn*1.25+.02,bn);' } : {});
  if (n) g.ink(c => { c.translate(ct[0], ct[1]); c.scale(z, z); c.translate(-ct[0], -ct[1]); for (let i = 1; i <= Math.min(n, 5); i++) { const G = GATES()[i], a = clamp((t - B19[i] - .05) / .06) * .8; if (a <= 0) continue; c.globalAlpha = a; c.fillStyle = '#b9545c'; c.fillRect(G[0] - 46, G[1], 34, 1); mono(c, ['', '-6 EV', '-5 EV', '-3 EV', '-1 EV', '0 EV'][i], G[0] - 14, G[1] - 8, { size: 13, color: '#c9666e', align: 'r' }); } });
  P.exp = 1 + .16 * hit; P.bloom = n === 7 ? .20 + .5 * sp : .22 + .03 * n; P.thr = 1.0; P.vig = .10; P.grain = .045; g.shake(B19.map((b, i) => [b, 8 + (i === 7 ? 5 : 0), .13]), 20);
} };
const n7 = t => E.inCubic(inv(195.575, 195.70, t)) * .62;

// ================================================================ L20 白门前回头（全片最亮顶点）
const T18 = T('l18'), PUSH20 = T18[2], SPLIT20 = 197.06, ROW = 151, FOOT = 627;                       // 未 / 完（推近）/ 何度でも 一裂三
/** 三个巨字：左「未」「完」重黑，右「成」更大一档、猩红空心外轮廓（贴字一线烧白，无内线）。k = 离场时绕门心放大 */
function bigThree(g, t, { c0, zoom = 1, er = 1, part = 3 }) {
  const L = [['未', T18[1], 236, 442, 330], ['完', T18[2], 566, 442, 330]], tf = c => { c.translate(...c0); c.scale(zoom, zoom); c.translate(-c0[0], -c0[1]); }, slam = dt => 1 + .55 * (1 - E.outExpo(clamp(dt / .12)));
  if (part & 1) g.ink(c => { tf(c); for (const [ch, ti, x, y, sz] of L) { const dt = t - ti; if (dt < 0) continue; c.save(); c.translate(x, y); c.scale(slam(dt), slam(dt)); if (dt < .034) { c.fillStyle = '#ffffff'; c.fillRect(-sz * .5, -sz * .52, sz, sz * 1.04); c.globalCompositeOperation = 'destination-out'; glyph(c, ch, sz, { sx: .94 }); } else { c.fillStyle = '#040506'; glyph(c, ch, sz, { sx: .94 }); } c.restore(); } }, { u: { uEr: [...c0, er, 0] }, fx: ERODE });
  const dt = t - T18[3], sz = 424, X = 1494, Y = 396; if (!(part & 2)) return; if (dt > -.07) g.ink(c => { tf(c); c.translate(X, Y); if (dt < 0) { c.strokeStyle = '#0a0c0e'; c.globalAlpha = 1 + dt / .07; frame(c, 0, 0, sz * 1.25, sz * 1.25, 0, 3); return; } c.scale(slam(dt), slam(dt)); c.lineJoin = 'round';
    if (dt < .034) { c.fillStyle = RED; c.fillRect(-sz * .5, -sz * .52, sz, sz * 1.04); c.globalCompositeOperation = 'destination-out'; glyph(c, '成', sz, { sx: .94 }); return; }
    const st = (w, col) => { c.strokeStyle = col; c.font = font(sz, 900); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.save(); c.scale(.94, 1); c.lineJoin = 'round'; c.lineWidth = w; c.strokeText('成', 0, sz * .38); c.restore(); }; st(40, '#e3122a'); st(13, '#ffffff'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; glyph(c, '成', sz, { sx: .94 }); }, { gain: 1.12 });
  const o = [...L, ['成', T18[3], X, Y, sz]]; g.ink(c => { tf(c); for (const [, ti, x, y, z] of o) { const q = t - ti; if (q < 0 || q > .34) continue; c.strokeStyle = '#0a0c0e'; c.globalAlpha = 1 - (q / .34) ** 2; frame(c, x, y, z * 1.02, z * 1.06, E.outCubic(q / .34), 3); } });
}
/** 底边后半句：だって（黑 → 压上黑带翻白）＋ 何度でも（一裂三）＋ 言うんだ */
function baseLine(g, t, { wipe = 0, c0 = [960, 540], zoom = 1 } = {}) {
  const on = t >= T18[8], yb = 1080 - ROW / 2, SM = 108; g.save(); if (zoom !== 1) { g.translate(...c0); g.scale(zoom); g.translate(-c0[0], -c0[1]); }
  bandRows(g, t, { from: T18[8], chars: ['何', '度', 'で', 'も'], times: [T18[8], T18[9], T18[10], T18[11]], split: SPLIT20, size: 160, h: ROW, yOne: yb, yTop: FOOT, rows: 3 });
  g.ink(c => { lyric(c, t, { chars: ['だ', 'っ', 'て'], times: [T18[5], T18[6], T18[7]], x: 92, y: yb, align: 'l', size: SM, weight: 900, sx: .90, track: -.02, color: on ? '#f8fbfc' : '#050607' }); lyric(c, t, { chars: ['言', 'う', 'ん', 'だ'], times: [T18[12], T18[13], T18[14], T18[15]], x: 1828, y: yb, align: 'r', size: SM, weight: 900, sx: .90, track: -.02, color: '#f8fbfc' }); }); g.restore();
}
const dolly20 = t => .10 + .62 * Math.max(0, t - PUSH20) / 2.06;
const L20 = { id: 'L20', t0: 195.70, t1: 197.92, art: ['X01', 'P10'], init(g) { corridor(g); }, render(g, t, s) {
  const P = g.post, wide = t < PUSH20, dt = t - PUSH20, cam = wide ? WIDE(.10 * s.lt) : teleCam(dolly20(t)), white = wide ? 0 : dt < .036 ? 1 : Math.pow(1 - inv(.036, .46, dt), 2.2), hot = wide ? 0 : .16 * Math.exp(-Math.max(0, dt - .3) * .9);
  const V = whiteDoor(g, cam, wide ? { lit: .42, pt: 2, hot: 2.4, fog: .03, rays: .85, reach: .92, dark: 1, face: .7, edge: .9, exp: 1.08, fl: { k: 1.1, w: 780 }, mid: v => bigThree(g, t, { c0: v.c, er: 0, part: 1 }) }
    : { lit: .92 + .5 * white, fog: .50 + .4 * white, rays: .60 + .6 * white, dark: .92, face: .95, edge: .55, exp: 1.12 + .25 * white, thr: .95, fl: { k: .95, w: 760, on: 1 }, mid: v => bigThree(g, t, { c0: v.c, er: 1, part: 1 }) });
  bigThree(g, t, { c0: V.c, part: 2 });
  if (!wide) { const q = inv(195.98, 196.40, t); if (q > 0 && q < 1) sweep(g, { x: lerp(-500, 2500, E.ioCubic(q)), y: V.c[1], k: Math.sin(Math.PI * q) ** .7 }); }
  baseLine(g, t);
  const dim = wide ? E.inQuad(inv(195.795, 195.85, t)) : 0; P.exp = (1 - .82 * dim) * (wide ? 1 : 1 + .10 * white + hot); if (white > 0) P.flash = [1, 1, 1, white]; P.zoom = 1;
  g.shake([[195.70, 20, .2], [PUSH20, 26, .26], [T18[3], 9, .14], [T18[8], 13, .16], [SPLIT20, 16, .18, Math.PI / 2]], 21); P.bloom = wide ? .42 : .17; P.thr = 1.0; P.vig = 0; P.grain = .032;
} };

// ================================================================ L21 推进白门 → 满屏盖印
const L21 = { id: 'L21', t0: 197.92, t1: 200.49, art: ['X01', 'P10'], also: ['L20'], init(g) { corridor(g); }, render(g, t, s) {
  const P = g.post, IN = 198.135;
  if (t < IN) {                                                                                  // 沿中轴推进白门：巨字与底边词放大飞出，白光漫吞
    const q = inv(197.92, IN, t), k = E.inQuad(q), z0 = dolly20(197.92), d = z0 + 15.2 * Math.pow(q, 1.7), white = E.inQuad(inv(.46, .92, q)), zm = 1 + 5.2 * Math.pow(q, 1.6), c0 = [960, 416];
    whiteDoor(g, teleCam(d), { lit: .92 + k, fog: .50 + .6 * k, rays: .60 + 1.2 * k, dark: .92 * (1 - white), face: .95, edge: .55, exp: 1.12 + .6 * k, thr: .95, heart: 1, mid: v => bigThree(g, t, { c0: v.c, zoom: zm, part: 1 }) });
    bigThree(g, t, { c0, zoom: zm, part: 2 }); if (q < .56) baseLine(g, t, { c0: [960, 416], zoom: 1 + 6.4 * Math.pow(q, 1.45) }); P.flash = [1, 1, 1, white]; P.rad = .22 * Math.sin(Math.PI * Math.min(1, q * 1.2)) * q; P.rc = [960, 416]; P.bloom = .2 + .5 * k; P.vig = 0; P.grain = .03; g.shake([[197.92, 10, .16]], 23); return;
  }
  // 白昼画布：一刀一印，只加不减；整幅极缓推近
  const z = 1 + .030 * inv(IN, 200.49, t); g.gen('float f=vn(P*vec2(.9,.12))*.5+vn(P*vec2(.13,.8))*.5;float n=fbm(P*.0032);o=vec4(vec3(1.34)-vec3(.055,.045,.040)*f-vec3(.10,.085,.08)*n,1.);', {}, 'none', 'l21.paper');
  g.cam2({ cx: 960, cy: 540, z }, () => stamps(g, t)); const fl = invertFlash(g, t);
  P.bloom = 0; P.vig = 0; P.grain = .028; P.sat = 1; g.shake(STAMPS.map((q, i) => [q.t + IMP, i < 4 ? 30 : 24, i < 4 ? .20 : .12]), 24); P.zoom = 1 + .016 * kicks(t, T21.map(a => a + IMP), .10, 2);
} };

// ================================================================ L22 真空白：一刀扫净，一行猩红末句加速逼近
const T20 = T('l20'), CLEAN = 200.66, BLACK22 = [201.50, 201.536], WH22 = [1.75, 1.75, 1.75];
/** 透视逼近：字号 = 80 / 深度，深度三次方收尽 → 最快处恰在切点 */
const near22 = t => { const q = t - 200.49; return 80 / Math.max(.055, 1 - .1453 * q - .0434 * q * q * q); };
const L22 = { id: 'L22', t0: 200.49, t1: 202.88, art: ['X01', 'P10'], also: ['L21'], render(g, t, s) {
  const P = g.post; P.bloom = 0; P.vig = 0; P.grain = 0; if (t >= BLACK22[0] && t < BLACK22[1]) { g.fill('#000'); return; }
  g.fill(WH22); const u = E.outQuad(inv(200.49, 200.628, t)) * .5 + .5 * inv(200.49, 200.628, t), tail = E.inQuad(inv(200.53, 200.655, t));
  if (t < CLEAN) {                                                                               // 刀尖前缘推开亮白，过处全净
    const tip = tipAt(u); g.tex(g.frameOf('L21', 200.489), { u: { uTp: [tip[0], tip[1], (tipAt(1)[1] - tipAt(0)[1]) / (tipAt(1)[0] - tipAt(0)[0]), 0] }, fx: 'float ex=uTp.x+30.-abs(scr.y-uTp.y)*.16;float dd=scr.x-ex;m*=S(-2.,2.,dd);float gl=exp(-max(dd,0.)/46.);c=mix(c,vec3(1.75),gl*.92);' });
    blade(g, { u, tail }); g.ink(c => sparks(c, t, Array.from({ length: 36 }, (_, i) => { const q = .006 + i * .0036, p = tipAt(E.outQuad(q / .138) * .5 + .5 * q / .138); return { t0: 200.49 + q, n: 3, x: p[0], y: p[1], ang: p[0] > 400 && p[0] < 700 ? 1.0 : -.15, spread: p[0] > 400 && p[0] < 700 ? 1.3 : 2.3, v: [700, 4600], life: [.05, .17], g: 900, drag: 6, seed: i * 3.3 + 1, w: 3.8 }; }), { hot: '#ff2a3c', mid: '#e3122a', cold: '#e3122a' }));
  }
  // 末句：出字一瞬墨黑，旋即落成猩红；镜头盯着「爱」撞过去
  const SZ = near22(t), L0 = line('l20').chars, cells = layout({ chars: L0, x: 0, y: 0, align: 'c', size: 1, weight: 900, sx: .92, track: .015 }), ax = cells[7].x, aim = ax * E.inQuad(inv(201.7, 202.80, t)) * .94, ay = .02 * E.inQuad(inv(202.3, 202.88, t));
  g.ink(c => { for (const q of cells) { const dt = t - T20[q.i]; if (dt < -.07) continue; const X = 960 + (q.x - aim) * SZ, Y = 540 + (q.y - ay) * SZ; if (X < -SZ || X > 1920 + SZ) continue; const col = dt < .034 ? '#07090b' : '#e3122a', w = q.w * SZ * 1.04, h = SZ * 1.04; c.save(); c.translate(X, Y); if (dt >= 0) { c.fillStyle = col; glyph(c, q.c, SZ * (1 + .10 * (1 - E.outExpo(clamp(dt / .14)))), { sx: .92 }); } if (dt < .26) { const zf = dt < 0 ? 1.42 - .42 * E.outCubic(1 + dt / .07) : 1; c.strokeStyle = dt < .034 ? '#07090b' : '#e3122a'; c.globalAlpha = dt < 0 ? 1 + dt / .07 : 1 - (dt / .26) ** 2; frame(c, 0, 0, w * zf, h * zf, dt < .034 ? 0 : E.outCubic(dt / .26), Math.max(1.25, SZ * .016)); } c.restore(); } }, { gain: 1.06 });
  const v = inv(202.52, 202.88, t); if (v > 0) { P.rad = .11 * v * v; P.rc = [960, 540]; } P.grainT = 0;
} };

// ================================================================ L23 关门：同一机位跌回冷暗走廊，全帧冻结
const FREEZE = 202.88;
const L23 = { id: 'L23', t0: 202.88, t1: 205.32, art: ['M08', 'P10', 'P11'], init(g) { corridor(g); }, render(g) {
  g.t = FREEZE; const P = g.post, cam = WIDE(); P.lb = LB;
  corridor(g).render(g, cam, { tubes: [.03, .03, .012, .012, .012, .012, .012], strip: .16, lamp: 0, spot: 0, env: .14, hemi: .07, haze: .2, heart: { id: 'P10', k: 0 }, who: { id: 'M08', exp: .06, rim: { c: [.62, .88, .95], w: 9, k: .07, dir: [0, -1] } }, gap: { k: .11, c: [1, .05, .07], spill: 1.2 } }, { exp: 1.45 });
  crown(g, cam); deadHeart(g, cam);                                                              // 残银勾发顶与双肩；冷心暗灰不发光，裂痕交汇处一粒不灭的余温
  P.bloom = .3; P.vig = .26; P.grain = .05; P.grainT = 7;
} };

export default [L12, L13, L14, L15, L16, L17, L18, L19, L20, L21, L22, L23];
