// 段 I 第二副歌（103.46–122.66）：更深、更疼、更冷。倒放撤回 → 伤口 → 对半的脸 → 坠入液槽 → 终端溢出 → 卡死的宣言 → 示波器 → 冷掉的心。
import { C, W, H, THREE, hex } from '../core/gfx.js';
import { tw, go, E, clamp, lerp, smooth, spring, stairs, h1, h2, n1, TAU, inv } from '../core/time.js';
import { lyric, mono, serif, frame, glyph, layout, font } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { loud } from '../core/assets.js';
import { chunk4, flashAt } from '../kit/fx.js';
import * as ui from '../kit/ui.js';
import { std, env, box, TILE } from '../kit/mat.js';
import { glyphGeo } from '../kit/glyph3d.js';
import { Pool } from '../kit/pool.js';
import { project } from '../core/stage3d.js';
import { topdown, heightRuler, asks, TONES } from '../kit/topdown.js';
import { heart, crystals, HEART } from '../kit/crystal.js';

const RED = C.red, CY = C.cyan, WH = C.white;
const L = id => line(id).times;
const fr = (t, hz) => Math.floor(t * hz);
/** 冲击：t0 时刻为 1，dur 内落回 0（底数钳在 0 以上，恰好踩在终点时刻也不会算出 NaN） */
const kick = (t, t0, dur = .3, pow = 2) => t < t0 || t >= t0 + dur ? 0 : Math.pow(Math.max(0, 1 - (t - t0) / dur), pow), kicks = (t, ts, dur, pow) => ts.reduce((m, a) => Math.max(m, kick(t, a, dur, pow)), 0);
/** 震动，并按震幅同步推近一点：画边不露拉丝，冲击也更实。more = 另加的位移量(px) */
const jolt = (g, hits, more = 0) => { g.shake(hits); let m = more; for (const [a, p, d = .28, dir] of hits) { const q = g.t - a; if (q >= 0 && q <= d) m = Math.max(m, p * (1 - q / d) ** 2 * (dir == null ? 1.6 : Math.abs(Math.cos(dir)) + 1.78 * Math.abs(Math.sin(dir)) + .35)); } g.post.zoom *= 1 + m / 960; };

// ---------------------------------------------------------------- 故障：只在伤口里撕
/** 伤口区域内的数字撕裂（按行切片横移、青/猩红错层、像素块、扫描线）。list:[{x,y,rx,ry,rot,k}]，k 总强度，sc 切片尺度 */
function wounds(g, list, k, { sc = 1, seed = 0, hz = 18 } = {}) {
  const A = [], B = []; for (let i = 0; i < 8; i++) { const w = list[i]; if (!w) { A.push(0, 0, 1, 1); B.push(1, 0, 0, 0); continue; } A.push(w.x, w.y, w.rx, w.ry); B.push(Math.cos(w.rot || 0), Math.sin(w.rot || 0), w.k ?? 1, i * 7.7 + 1); }
  g.pass(`uniform vec4 uA[8],uB[8]; uniform vec4 uK; void main(){vec2 p=P;float m=0.,sd=0.;float rw=floor(p.y/(5.*uK.y));
   for(int i=0;i<8;i++){if(uB[i].z<=0.)continue;vec2 d=p-uA[i].xy;d=vec2(uB[i].x*d.x+uB[i].y*d.y,-uB[i].y*d.x+uB[i].x*d.y);float j=h21(vec2(rw,uB[i].w+uK.z))-.5;float e=1.-length(d/uA[i].zw)+j*.62;float q=S(.0,.10,e)*uB[i].z;if(q>m){m=q;sd=uB[i].w;}}
   vec4 b=src(p);if(m<=0.){o=b;return;}
   float k=uK.x,F=uK.z;float rh=uK.y*mix(4.,19.,h21(vec2(floor(p.y/(46.*uK.y)),sd+F)));float r=floor(p.y/rh);float h=h21(vec2(r,F+sd)),h_=h21(vec2(r,F*1.7+sd+9.));
   float on=step(.62-.42*k,h);float sh=(h_-.5)*on*(50.+190.*k)*uK.y;vec2 q=p-vec2(sh,0.);
   vec2 cs=vec2(30.,11.)*uK.y;vec2 c=floor(p/cs);float bh=h21(c+F*3.1+sd);float blk=step(bh,.05+.13*k);if(blk>.5)q=(floor(q/7./uK.y)+.5)*7.*uK.y+vec2((h21(c+F)-.5)*240.*uK.y,0.);
   float ca=(5.+24.*k*on)*uK.y*(.35+h_);vec3 a=src(q+vec2(ca,0.)).rgb,z=src(q-vec2(ca,0.)).rgb,n=src(q).rgb;n=vec3(luma(n));vec3 col=n*vec3(.95,1.,1.02);
   float la=luma(a),lz=luma(z);float dr=sat(max(la-lz,0.)*2.1),dc=sat(max(lz-la,0.)*1.7);col=mix(col,vec3(.90,.05,.15)*(.35+la*1.1),dr);col=mix(col,vec3(.17,.86,.90)*(.35+lz*1.0),dc);
   float inv=step(h21(vec2(r,F*2.3+sd)),.05+.10*k);col=mix(col,1.-n*.9,inv);float ink=step(bh,.018+.03*k);col=mix(col,h_>.5?vec3(.93,.97,.98):vec3(.02,.03,.035),ink);
   col*=1.-.22*step(.5,fract(p.y/(3.*max(1.,uK.y*.8))));float hair=S(.9,.2,abs(p.y-(r+.5)*rh))*step(.86,h);col=mix(col,vec3(.9,.97,1.),hair*.75);
   o=vec4(mix(b.rgb,col,step(.5,m)*1.),1.);}`, { uA: chunk4(A), uB: chunk4(B), uK: [k, sc, fr(g.t, hz) % 997 + seed, 0] }, 'i.wound');
}
/** 整幅重型故障：大横带错位 + 块位移 + 红青分离 + 局部反相过曝。k 1→0 */
function tear(g, k, seed, { ca = 26, amp = 300, block = 1, inv: iv = 1, rows = 7 } = {}) {
  if (k <= .004) return;
  g.pass(`uniform vec4 uK,uOp; void main(){vec2 p=P;float k=uK.x,s=uK.y;float y=p.y/1080.*uOp.x+h11(s)*3.;float b=floor(y+.55*sin(y*2.3+s*3.));float h=h21(vec2(b,s)),h_=h21(vec2(b,s+5.));
   float off=(h-.5)*2.;off=sign(off)*pow(abs(off),1.5)*uK.w*k*step(.24,h_);float r=floor(p.y/13.);float jr=h21(vec2(r,s+2.));off+=(jr-.5)*70.*k*step(.80,h21(vec2(r,s+8.)));vec2 q=p-vec2(off,0.);
   vec2 c=floor(p/vec2(150.,54.));float bh=h21(c+s*1.3);if(bh<.16*k*uOp.y)q+=vec2((h21(c+s)-.5)*520.,(h21(c+s+3.)-.5)*150.)*sqrt(k);
   float ca=uK.z*k*(.5+1.5*h_);vec3 n=src(q).rgb,cb_=src(q-vec2(ca,0.)).rgb;vec3 col=vec3(src(q+vec2(ca,0.)).r,mix(n.gb,cb_.gb,.8));
   float iv=step(h21(vec2(b,s+11.)),.30*k*uOp.z);col=mix(col,vec3(1.02,1.05,1.06)-col*vec3(.9,.94,.95),iv);float e=S(1.6,.2,abs(fract(y+.55*sin(y*2.3+s*3.))-.0)*1080./uOp.x);col+=vec3(.8,.95,1.)*e*k*.5*step(.3,h_);o=vec4(col,1.);}`, { uK: [k, seed, ca, amp], uOp: [rows, block, iv, 0] }, 'i.tear');
}
/** 整幅向中心内挤：k>0 内容缩向画心、边缘被拉成横丝；三色挤压量不同 → 色层拉裂 */
function squeeze(g, kx, ky, split = .3, seed = 0) {
  if (Math.abs(kx) + Math.abs(ky) < .0015) return;
  g.pass(`uniform vec4 uK; vec2 mp(vec2 d,float m){vec2 a=abs(d)/vec2(960.,540.);vec2 s=1.+uK.xy*m*(.55+.9*a.yx*a.yx);return vec2(960.,540.)+d*s;} void main(){vec2 d=P-vec2(960.,540.);float j=(h21(vec2(floor(P.y/3.),uK.w))-.5)*abs(uK.x)*70.*S(.55,1.,abs(d.x)/960.);d.x+=j;vec3 c=vec3(src(mp(d,1.+uK.z)).r,src(mp(d,1.-uK.z)).gb);vec2 q=mp(d,1.)-vec2(960.,540.);float ob=max(abs(q.x)/960.,abs(q.y)/540.);c*=mix(1.,.35,S(1.,1.35,ob));o=vec4(c,1.);}`, { uK: [kx, ky, split, seed] }, 'i.squeeze');
}
/** 冷灰单色立绘的统一调性 */
const MONOF = 'float mg=S(.06,.30,min(c.r,c.b)-c.g);float lx=luma(c);c=mix(c,vec3(lx*1.35+.10,lx*.10,lx*.16),mg);';
/** 冷白竖光缝（在 gaps 处断开）。gaps:[[y0,y1]...] */
function lightSeam(g, x, { k = 1, w = 2.2, gaps = [], y0 = 0, y1 = 1080, halo = 1, dy = 0, right = 1 } = {}) {
  if (k <= 0) return; const G = []; for (let i = 0; i < 4; i++) { const q = gaps[i]; G.push(q ? q[0] : -1e4, q ? q[1] : -9e3, 0, 0); }
  g.gen(`uniform vec4 uS,uY,uG[4]; void main(){float d=abs(P.x-uS.x);float y=P.y;float m=S(uY.x-1.,uY.x+30.,y)*S(uY.y+1.,uY.y-30.,y);for(int i=0;i<4;i++){float a=S(uG[i].x-26.,uG[i].x,y)*S(uG[i].y+26.,uG[i].y,y);m*=1.-a;}
   float n=.82+.36*vn(vec2(y*.02,uT*3.));float core=S(uS.z+.9,uS.z-.6,d);float h1_=exp(-d/7.)*.55,h2_=exp(-d/46.)*.20,h3_=exp(-d/210.)*.075;float du=pow(vn(vec2(P.x*.7,y*.05-uT*9.)),9.)*exp(-d/90.)*1.6;float rg=mix(1.,uY.w,S(0.,3.,P.x-uS.x));h1_*=rg;h2_*=rg;h3_*=rg;
   vec3 c=vec3(.95,1.,1.02)*core*1.7+vec3(.62,.80,.88)*(h1_+(h2_+h3_)*uS.w*n+du*uS.w*.5);o=vec4(c*m*uS.y,0.);}`, { uS: [x, k, w, halo], uY: [y0, y1, dy, right], uG: chunk4(G) }, 'add', 'i.seam');
}

// ---------------------------------------------------------------- I1 俯拍乞求倒放撤回
const T1 = L('i1'), CUT = [103.46, T1[5], T1[7], T1[9], T1[11]];   // R04 起；切 R03 / R02 / R01；裂缝合死
const CRK = [1, .55, .30, .12, 0], ZM = [.60, .74, .90, 1.05, 1.16], RID = ['R04', 'R03', 'R02', 'R01', 'R01'];
/** 倒放的力：在切点前越涌越猛，到切点戛然而止（正放冲击的时间反演） */
const suck = (t, tc, d = .30, p = 2) => t < tc - d || t >= tc - 1e-4 ? 0 : Math.pow(clamp((t - tc + d) / d), p);
/** 深血色阶：近黑 → 暗血 → 猩红肉色 → 苍白高光，脸为光心；抽光后只剩从线稿里提出来的冷线 */
const BLD = { ...TONES.blood, base: [.60, .078, .070], amb: [.013, .0010, .0016], key: [.98, .155, .135], fill: [.042, .0034, .005], lineA: .62, paint: [.8, .22, .20], edge: [.045, .003, .005] };
const DARK1 = { base: [.36, .46, .54], amb: [.0022, .0040, .0060], key: [.007, .012, .017], fill: [.002, .004, .006], line: [.5, .7, .78], lineA: .16, paint: [.5, .6, .66], pit: [0, 0, 0], k: 1, fig: { exp: .10, con: 1.0, sat: .10, keep: 0, mul: [.62, .86, 1.10] }, edge: [.010, .018, .026], shard: .1, shardC: [.7, .9, 1] };
const BFX = 'float bq=sat((l-.5)*1.14+.52);vec3 bl=mix(vec3(.020,.0015,.004),vec3(.30,.022,.030),S(.06,.40,bq));bl=mix(bl,vec3(.80,.24,.215),S(.34,.74,bq));bl=mix(bl,vec3(1.03,.76,.70),S(.72,1.,bq));float bd=length((px-vec2(889.,600.))/vec2(760.,640.));bl*=mix(1.10,.34,S(.18,1.35,bd));c=mix(c,bl*uBl.y,uBl.x);';
const LFX = 'if(uBl.z>0.){vec4 b3=textureLod(tMap,uv,3.1);float lk=S(.045,.24,luma(b3.rgb)/max(b3.a,.05)-l)*a;vec4 b1=textureLod(tMap,uv,1.);float w=mix(1.,.30,S(.35,1.5,length((px-vec2(889.,640.))/vec2(760.,620.))));c+=vec3(.42,.64,.76)*lk*w*uBl.z*.86;}';
const I1 = { id: 'I1', t0: 103.46, t1: 105.86, art: ['R01', 'R02', 'R03', 'R04'], render(g, t) {
  let n = 0; for (let i = 0; i < 5; i++) if (t >= CUT[i] - 1e-4) n = i; const next = CUT[n + 1], sk = next ? suck(t, next, .32, 2.2) : 0, end = T1[13];
  // 镜头：一路下压、缓转；每一刀再往下顿一档
  let zm = ZM[0]; for (let i = 1; i < 5; i++) if (t >= CUT[i] - 1e-4) zm = lerp(ZM[i - 1] + (ZM[i] - ZM[i - 1]) * .42, ZM[i], E.outExpo(clamp((t - CUT[i]) / .16))); const creep = next ? (ZM[n + 1] - ZM[n]) * .42 * inv(CUT[n], next, t) : .05 * inv(CUT[4], 105.86, t); zm += creep;
  const pr = inv(103.46, 105.86, t), rot = lerp(-.115, .055, E.outQuad(pr)), at = [889, lerp(800, 640, tw(t, 103.46, 105.3, E.ioCubic))], crack = next ? lerp(CRK[n], CRK[n + 1], Math.pow(inv(next - .34, next, t), 2.4)) : 0;
  // 收光：血红抽干 → 短闪回一下 → 彻底熄灭
  const dk = t < end ? 0 : t < end + .085 ? E.outQuad(clamp((t - end) / .05)) : t < end + .125 ? .30 : lerp(.45, 1, E.outExpo(clamp((t - end - .125) / .10))), dead = t >= end;
   const bursts = []; for (let i = 1; i < 4; i++) { const tc = CUT[i], w = [0, .60, .50, .50][i]; if (t < tc && t > tc - w) { const q = (tc - t) / w; bursts.push({ k: Math.pow(q, 1.25) * .80 + .002, seed: i * 3 + 2, n: [[0, 0], [62, 58], [46, 40], [28, 22]][i], red: [.0, .24, .14, .08][i], r: [240, [0, 1300, 980, 640][i]], size: [14, [0, 150, 120, 84][i]] }); } }
  const net = n === 0 ? { k: 2.9 * suck(t, CUT[1], .42, 2.3) + .10, c: '#ff1c30' } : { k: .0, c: '#ff1c30' }, front = next ? { k: 3.2 * Math.pow(inv(next - .34, next, t), 1.3) * (t < next ? 1 : 0), c: n === 0 ? '#ff5a64' : '#ffd9da' } : { k: 0 };
  // 贴着地面的字：给定插画像素坐标与落下前的高度
  const drop = (td, i, x, y, size, ro, o = {}) => { const T = T1[i], t_ = i < 2 ? 103.40 + i * .055 : T, dt = t - t_, P0 = .11; if (dt < -P0) return; const f = clamp((dt + P0) / P0), h = (1 - f * f) * td.D * .80, land = dt >= 0 ? Math.exp(-dt * 26) : 0, a = (o.a ?? 1) * clamp(f * 2.2);
    if (o.shadow !== false) td.space(0, () => g.ink(c => { c.save(); c.translate(x + 9 + h * 60, y + 14 + h * 70); c.rotate(ro); c.globalAlpha = .75 * a * (1 - .6 * h / td.D); c.fillStyle = '#050001'; glyph(c, T1c[i], size, { weight: 900, sx: .92 }); c.restore(); }, { blur: [4 + h * 16, 4 + h * 16] }));
    td.space(h + .012, () => g.ink(c => { c.save(); c.translate(x, y); c.rotate(ro); const k = 1 + .05 * land; c.scale(k, k); c.globalAlpha = a; c.fillStyle = o.col || WH; if (dt >= 0 && dt < .045) { c.fillRect(-size * .5, -size * .5, size, size); c.globalCompositeOperation = 'destination-out'; } glyph(c, T1c[i], size, { weight: 900, sx: .92 }); c.globalCompositeOperation = 'source-over'; if (dt >= 0 && dt < .32) { c.strokeStyle = WH; c.globalAlpha = a * (1 - (dt / .32) ** 2); frame(c, 0, 0, size * 1.02, size * 1.02, E.outCubic(dt / .32), 3); } c.restore(); })); };
  const T1c = line('i1').chars, dimL = tw(t, T1[11], T1[11] + .10), dead2 = 1 - .72 * dk;
  const td = topdown(g, { art: RID[n], at, zoom: zm, rot, x: 960, y: lerp(566, 520, pr), crack, open: n >= 3 ? .5 : 1, tone: dk > 0 ? [BLD, DARK1, dk] : BLD, lit: 1 + .5 * sk * (n === 0 ? 1 : .4), pool: { x: 889, y: 640, r: lerp(1500, 940, pr), k: 1.05, soft: 1 }, front, net, pit: { k: 1.1 * (1 - dk), c: '#c00a1c' }, bursts, survey: 1, debris: next && n > 0 ? 1 - .10 * sk : 1,
    debrisQ: { fx: BFX, u: { uBl: [1 - dk, .92, 0] } },
    fig: { fx: BFX + LFX, u: { uBl: [1 - dk, 1.04, dk] }, ...(dk > .02 ? { rim: { c: [.55, .84, .98], w: 4.6, k: 1.5 * dk, dir: [-.35, -1] }, rim2: { c: [.34, .58, .70], w: 3.6, k: 1.1 * dk, dir: [.9, -.25] } } : { rim: { c: [1, .34, .32], w: 5, k: .42, dir: [-.3, -1] } }) },
    under: d => { // 头顶上方一排：不甲斐ない
      const out = tw(t, 105.0, 105.5); if (out < 1) for (let i = 0; i < 5; i++) drop(d, i, 889 + (i - 2) * 312, 40 - Math.abs(i - 2) * 6, 292, (i - 2) * .012, { a: dead2 });
    },
    mid: d => {
      // 左臂：自手向肩「爱を爱し」；右臂：自肩向手「たくないの」
      const LP = [[236, 742], [330, 868], [446, 980], [574, 1078]], RP = [[1206, 1078], [1322, 986], [1432, 880], [1524, 762], [1592, 636]];
      LP.forEach(([x, y], i) => drop(d, 5 + i, x, y, i % 2 ? 122 : 148, .70 - i * .05, { a: dead2 * (1 - .52 * dimL), col: '#f4f8fa' })); RP.forEach(([x, y], i) => drop(d, 9 + i, x, y, 128, -.70 - i * .05, { a: dead2 }));
      const k = tw(t, T1[11], T1[11] + .085, E.outExpo); if (k > 0) d.space(.02, () => g.ink(c => { const A = [148, 660], B = [664, 1186]; c.lineCap = 'butt'; c.globalAlpha = 1 - .74 * dk; c.strokeStyle = '#1a0003'; c.lineWidth = 15; c.beginPath(); c.moveTo(A[0] + 6, A[1] + 9); c.lineTo(lerp(A[0], B[0], k) + 6, lerp(A[1], B[1], k) + 9); c.stroke(); c.strokeStyle = '#ff1b30'; c.lineWidth = 11; c.beginPath(); c.moveTo(...A); c.lineTo(lerp(A[0], B[0], k), lerp(A[1], B[1], k)); c.stroke(); if (k < 1) { c.fillStyle = '#fff'; c.beginPath(); c.arc(lerp(A[0], B[0], k), lerp(A[1], B[1], k), 13, 0, TAU); c.fill(); } }, { gain: 1.35 }));
    } });
  // 微件
  g.ink(c => { const a = tw(t, 103.5, 103.75) * (1 - .55 * dk); c.save(); c.globalAlpha = a * (.74 - .3 * dk); c.fillStyle = '#070102'; c.fillRect(66, 64, 300, 108); c.globalAlpha = a; c.fillStyle = t >= T1[11] ? RED : '#d9a9ad'; c.fillRect(66, 64, 2, 108); c.restore(); heightRuler(c, td.D, { a: .9 * a, col: '#d9a9ad', y0: 70, y1: 650 }); const st = t >= T1[11] ? 2 : 0; asks(c, [4, 3, 2, 1, 0][n], { total: 11, state: st, a, k: tw(t, 103.5, 103.9) }); if (st) { c.globalAlpha = a; const k = tw(t, T1[11], T1[11] + .12, E.outExpo); ui.ln(c, 84, 114, 84 + 260 * k, 114, 2.5, RED); } });
  // 倒着涌起的震与白闪：到切点戛然而止
  let A = 0; if (sk > 0) { A = [22, 18, 14, 10][n] * Math.pow(sk, 1.5); g.post.x += n1(t * 44, 1) * A; g.post.y += n1(t * 44, 2) * A; g.post.rot += n1(t * 40, 3) * A * .0004; const v = Math.pow(clamp((t - next + .11) / .11), 1.8); g.post.flash = [1, .86, .87, v * [.46, .34, .28, .14][n]]; g.post.rad = .045 * v; }
  // 承 H6：淡粉白闪退去、黑边极速撤开、轻震
  jolt(g, [[103.46, 24, .26], ...[2, 3, 4].map(i => [T1[i], 8, .12, 1.5708])], A * 1.6); const f0 = kick(t, 103.46, .17, 1.7) * .92; if (f0 > g.post.flash[3]) g.post.flash = [1, .90, .915, f0]; g.post.lb = 128 * (1 - tw(t, 103.46, 103.60, E.outExpo)); g.post.vig = .34; g.post.bloom = .42; g.post.grain = .055; g.post.rad = Math.max(g.post.rad, .05 * kick(t, CUT[n], .10, 1));
} };

// ---------------------------------------------------------------- I2 两下伤口特写
const T2 = L('i2');
const I2 = { id: 'I2', t0: 105.86, t1: 106.46, art: ['V01'], render(g, t) {
  const B = t >= T2[1] - 1e-4, hits = B ? [T2[1], T2[2]] : [T2[0]], j = kicks(t, hits, .15, 2), hit2 = kick(t, B ? T2[2] : T2[0], .13, 1.6);
  const u = B ? t - T2[1] : t - 105.86, z = 1 + (B ? .16 : .13) * u + .035 * kick(t, hits[hits.length - 1], .10, 2), W0 = B ? { pin: [471, 1041], x: 930 - 26 * u, y: 404 + 14 * u, s: 3.05 * z, rot: .085 } : { pin: [874, 781], x: 1120 + 40 * u, y: 600, s: 4.15 * z, rot: -.075 };
  g.gen('float f=fbm(P*.004+3.);o=vec4(vec3(.030,.037,.043)*(.6+.9*f),1.);', {}, 'none', 'i2.bg');
  // 主体：皮肤上的伤。斜硬光只落在伤口那一带，其余沉进冷影
  g.art('V01', { ...W0, sat: .10, con: B ? 1.34 : 1.26, exp: B ? 1.24 : 1.0, mul: [.86, .95, 1.0], sharp: .9, lod: -1,
    fx: `${MONOF}float d=dot(scr-uL.xy,normalize(vec2(uL.z,1.)));float bd=S(250.,205.,abs(d))*.98+S(16.,8.,abs(d-262.))*.42;float bk=S(-900.,900.,-d);c*=mix(vec3(.17,.195,.22)*uSh,vec3(1.12,1.17,1.19),sat(bd))+vec3(.03,.045,.055)*bk;float hs=S(.42,.10,luma(c))*.5;float hl=S(.34,.18,abs(fract((scr.x*.6+scr.y)/5.)-.5));c*=1.-hs*hl*.45;`, u: { uL: B ? [930, 470, .62] : [1120, 590, -.52], uSh: B ? 1.9 : 1 } });
  // 伤口自己在撕
  const pulse = .38 + .62 * hit2 + .25 * (h2(fr(t, 22), 3) > .62 ? 1 : 0), S = W0.s;
  wounds(g, B ? [{ x: W0.x, y: W0.y, rx: 78 * S, ry: 48 * S, rot: .085, k: 1 }] : [{ x: W0.x, y: W0.y, rx: 62 * S, ry: 34 * S, rot: -.075, k: 1 }], pulse, { sc: 2.1, seed: B ? 5 : 1 });
  if (hit2 > 0) g.pass('uniform vec4 uK; void main(){vec2 p=P;float b=floor((p.y-uK.y)/38.);float h=h21(vec2(b,uK.w));float on=step(abs(p.y-uK.y),150.)*step(.35,h);p.x-=(h-.62)*420.*uK.x*on;vec3 c=src(p).rgb;c.r=src(p+vec2(22.*uK.x*on,0.)).r;o=vec4(c,1.);}', { uK: [hit2, W0.y + 10, 0, B ? 4 : 9] }, 'i2.cut');
  // 冷灰横条噪点
  g.gen('float r=floor(P.y/2.);float f=floor(uT*30.);float a=step(.985,h21(vec2(floor(P.y/3.),f)))*step(.35,vn(vec2(P.x*.004+f*3.,r)));float b=step(.9965,h21(vec2(floor(P.y/26.),f*.5+4.)));o=vec4(vec3(.55,.64,.69)*(a*.20+b*.07*step(.5,fract(P.y/4.))),0.);', {}, 'add', 'i2.noise');
  // 「もっと」左下，逐字带一瞬青红错位
  g.ink(c => {
    const o = { id: 'i2', from: 0, to: 3, x: 92, y: 938, size: 196, weight: 900, sx: .86, track: -.05, life: .3 };
    lyric(c, t, { ...o, color: RED, per: (q, dt) => { const k = kick(t, q.t ?? 0, .16, 1.4); return { skip: dt < 0 || k <= 0, dx: -26 * k, a: .95 * k, nobox: true }; }, flash: 0 });
    lyric(c, t, { ...o, color: CY, per: (q, dt) => { const k = kick(t, q.t ?? 0, .16, 1.4); return { skip: dt < 0 || k <= 0, dx: 26 * k, dy: 3 * k, a: .95 * k, nobox: true }; }, flash: 0 });
    lyric(c, t, o);
  });
  g.ink(c => { const x = B ? 1500 : 1500, y = B ? 150 : 150; c.globalAlpha = .75; ui.leader(c, W0.x + (B ? 150 : 170), W0.y - 100, 90, -96, 120, B ? 'L-ARM  EXT.  02 / 04' : 'R-CHEEK  01 / 04', { col: '#dfe7ea', size: 15 }); ui.corners(c, W0.x - (B ? 270 : 300), W0.y - (B ? 190 : 190), B ? 540 : 600, 380, 22, 1.4, 'rgba(213,221,225,.75)'); mono(c, 'x' + (B ? '3.1' : '4.2'), W0.x - (B ? 262 : 292), W0.y - (B ? 200 : 200), { size: 13, color: '#8d99a1' }); });
  jolt(g, [[T2[0], 9, .12, 0], [T2[1], 7, .10, 1.2], [T2[2], 11, .13, 0]]); g.post.vig = .42; g.post.bloom = .32; g.post.grain = .075; g.post.sat = 1;
} };

// ---------------------------------------------------------------- I3 全身：伤痕蔓延与「痛」
const T痛 = T2[7];
/** 巨字：可横切错位、青/红双层（重合泛白）。big 预渲染 1024² 画布 */
const bigTex = (g, ch, w = 900) => g.still('i.big.' + ch + w, 1024, 1024, c => { c.translate(512, 512); c.fillStyle = '#fff'; glyph(c, ch, 860, { weight: w }); });
function bigGlyph(g, ch, x, y, size, { split = 0, slice = 0, seed = 1, a = 1, col = [.80, .86, .89], sx = 1, rot = 0, n = 13, jit = 0, blend = 'over', white = [1, 1, 1] } = {}) {
  if (a <= 0) return; const s = size / 860 * 1024;
  g.tex(bigTex(g, ch), { x, y, w: s * sx, h: s, rot, blend, u: { uA_: [split, slice, seed, n], uB_: [a, jit, 0, 0], uC_: col, uW_: white },
    fx: `float yy=uv.y*uA_.w;float bi=floor(yy+.5*sin(yy*1.7+uA_.z));float hh=h21(vec2(bi,uA_.z)),hk=h21(vec2(bi,uA_.z+4.));float sf=(hh-.5)*uA_.y*step(.30,hk);float jj=(h21(vec2(floor(uv.y*90.),floor(uT*20.)))-.5)*uB_.y*step(.86,h21(vec2(floor(uv.y*46.),floor(uT*14.))));
     vec2 u0=uv+vec2(sf+jj,0.);float dd=uA_.x*(.55+.9*hk);float ra=u0.x-dd>0.?tx(u0-vec2(dd,0.)).a:0.;float cy=u0.x+dd<1.?tx(u0+vec2(dd,0.)).a:0.;vec3 rd=vec3(.89,.05,.15),cn=vec3(.16,.88,.92);
     if(uA_.x<.0005){a=tx(u0).a;c=uC_*a;}else{float bo=ra*cy;vec3 k3=rd*ra*(1.-cy)+cn*cy*(1.-ra)+uW_*bo;a=max(ra,cy);c=k3;}a*=uB_.x;c*=uB_.x;` });
}
/** 自上打下的冷白光柱 + 薄雾 + 浮尘 */
const shaft = (g, { x = 860, w = 420, k = 1, spread = .34, c = [.62, .78, .86] } = {}) => g.gen(`uniform vec4 uS; uniform vec3 uC; void main(){vec2 p=P;float hw=uS.y+p.y*uS.w;float d=(p.x-uS.x-p.y*.05)/hw;float b=exp(-d*d*1.9)*S(1.35,.55,abs(d));float n=.55+.65*fbm(vec2(p.x*.0042,p.y*.0011)+vec2(uT*.05,-uT*.09));float st=.75+.35*vn(vec2((p.x-uS.x)/hw*9.,3.+uT*.2));float f=mix(1.,.16,S(0.,1080.,p.y));float du=pow(vn(p*.06+vec2(uT*.7,-uT*1.6)),16.)*3.;o=vec4(uC*(b*n*st*f*.55+b*du*f*.7)*uS.z,0.);}`, { uS: [x, w, k, spread], uC: c }, 'add', 'i.shaft');
const VW = { V01: [[874, 781, 60, 34], [471, 1041, 72, 44], [537, 1241, 40, 26], [1113, 1021, 62, 40]], V02: [[863, 632, 50, 26], [882, 783, 60, 34], [688, 773, 54, 30], [484, 1048, 74, 46], [547, 1249, 46, 30], [1103, 1020, 66, 42], [1074, 1197, 46, 30], [600, 1190, 30, 40]] };
const I3 = { id: 'I3', t0: 106.46, t1: 107.96, art: ['V01', 'V02'], render(g, t) {
  const after = t >= T痛 - 1e-4, neg = after && t - T痛 < .034, id = after ? 'V02' : 'V01', K = tw(t, 106.46, 106.96, E.outExpo), T = T2, hit = kick(t, T痛, .26, 1.7);
  const puls = [[8, .30], [9, .42], [10, .56], [11, .8]], fp = puls.reduce((m, [i, a]) => Math.max(m, a * kick(t, T[i], .15, 1.6)), 0), end = t >= T[11] ? t - T[11] : -1;
  // 镜头：自左臂特写拉开 → 极缓微推；「痛」顶近一档
  const push = 1 + .030 * tw(t, 106.9, 107.96, E.lin) + .085 * kick(t, T痛, .34, 2.4) + .012 * after, S = Math.exp(lerp(Math.log(3.6), Math.log(.735), K)), px = lerp(930, 652, K), py = lerp(404, 580, K), rot = lerp(.085, -.030, K);
  // 底：深炭 + 光柱
  g.gen('uniform vec4 uK; void main(){vec2 p=P;float n=fbm(p*.0032+2.);vec3 c=vec3(.026,.032,.037)*(.55+1.1*n);c+=vec3(.05,.066,.076)*exp(-((length((p-vec2(880.,180.))*vec2(1.,.8))/760.)*(length((p-vec2(880.,180.))*vec2(1.,.8))/760.)));c*=1.-.35*S(700.,1080.,p.y);o=vec4(c*(1.+uK.x*1.6),1.);}', { uK: [hit, 0, 0, 0] }, 'none', 'i3.bg');
  g.cam2({ cx: 960, cy: 560, z: push, r: 0 }, () => {
    const big = [[7, '痛', 368, 356, 660], [8, 'く', 1552, 300, 620], [9, 'し', 226, 808, 470], [10, 'て', 1336, 742, 440], [11, 'よ', 1708, 738, 480]];
    big.forEach(([i, ch, x, y, sz], n) => { if (t < T[i] - .07) return; const dt = t - T[i], main = i === 7, b = kick(t, T[i], .30, 2);
      if (dt < (main ? 0 : .05)) { g.ink(c => { const w = sz * 1.0; c.strokeStyle = WH; c.fillStyle = WH; const z = dt < 0 ? 1.35 - .35 * E.outCubic(1 + dt / .07) : 1; c.translate(x, y); if (dt >= 0) { c.fillRect(-w / 2, -w / 2, w, w); c.globalCompositeOperation = 'destination-out'; glyph(c, ch, sz * .96, {}); c.globalCompositeOperation = 'source-over'; } else frame(c, 0, 0, w * z, w * z, 0, 3); }); return; }
      const fps = fr(t, 11), wob = main ? 1 : .5;
      bigGlyph(g, ch, x, y, sz * (1 + .10 * kick(t, T[i], .16, 3)), main ? { split: neg ? .004 : .0125 + .034 * b + .005 * Math.sin(t * 47) * (h2(fps, 2) > .5 ? 1 : .2) + .008 * fp, slice: neg ? .03 : .075 + .15 * b + .05 * fp, seed: 5 + (h2(fps, 9) > .80 ? 7 : 0), jit: neg ? 0 : .07, n: 6, white: [.97, .985, 1] }
        : { split: .0045 + .045 * b + .010 * fp, slice: .018 + .18 * b + .05 * fp * wob, seed: n * 5 + (dt < .1 ? fr(t, 40) % 7 : 0) + (h2(fps, n) > .88 ? 3 : 0), jit: .05, n: 10, a: .92, white: [.83, .885, .91] });
      if (dt < .34) g.ink(c => { c.strokeStyle = WH; c.globalAlpha = 1 - (dt / .34) ** 2; frame(c, x, y, sz, sz, E.outCubic(dt / .34), 2.5); }); });
    shaft(g, { x: 960, w: 210, k: neg ? 0 : (2.1 + .9 * hit) * tw(t, 106.5, 106.9), spread: .46 });
    // 人物：贴底、略偏左、微侧倾
    const P0 = { pin: [471, 1041], x: px, y: py, s: S, rot }, at = (X, Y) => { const dx = (X - 471) * S, dy = (Y - 1041) * S, c = Math.cos(rot), s = Math.sin(rot); return [960 + (px + c * dx - s * dy - 960) * push, 560 + (py + s * dx + c * dy - 560) * push]; };
    g.art(id, { ...P0, shadow: { x: 16, y: 20, b: 46, a: .75 * K, c: '#000' }, sat: .10, con: 1.18, exp: lerp(1.0, .98, K), mul: [.88, .96, 1.0], fx: `${MONOF}float dv=S(120.,1080.,scr.y);c*=mix(1.14,.52,dv*uKK);`, u: { uKK: K }, rim: { c: [.70, .88, .96], w: 7, k: 1.05 * K, dir: [.15, -1] }, rim2: { c: [.30, .40, .45], w: 5, k: .7 * K, dir: [1, -.3] } });
    const base = .30 + .5 * smooth(106.98, 107.7, t), wk = clamp(base + hit * .7 + fp * .6 + .2 * (h2(fr(t, 14), 5) > .6 ? 1 : 0));
    wounds(g, VW[id].map(([X, Y, a, b]) => { const [x, y] = at(X, Y); return { x, y, rx: a * S * push * 1.25, ry: b * S * push * 1.25, k: 1, rot }; }), wk, { sc: lerp(1.6, .62, K), seed: 3 });
    // 腰下黑斜条
    const L0 = 106.46, sw = tw(t, L0, L0 + .09, E.outQuad), op = tw(t, L0 + .07, L0 + .22, E.outExpo), hh = 3 + 128 * op, A = -.062, bx = 960, by = 958;
    if (sw > 0) g.ink(c => {
      c.translate(bx, by); c.rotate(A); const x0 = -1080, x1 = lerp(-1080, 1080, sw); c.fillStyle = '#05070a'; if (op > 0) c.fillRect(x0, -hh / 2, x1 - x0, hh); c.fillStyle = '#e9f1f4'; if (op < .02) c.fillRect(x0, -1.5, x1 - x0, 3); else { c.fillRect(x0, -hh / 2 - 2, x1 - x0, 2.2); c.fillRect(x0, hh / 2, x1 - x0, 2.2); c.globalAlpha = .35; c.fillRect(x0, -hh / 2 - 9, x1 - x0, 1); c.fillRect(x0, hh / 2 + 8, x1 - x0, 1); c.globalAlpha = 1; }
      c.save(); c.beginPath(); c.rect(x0, -hh / 2, 2160, hh); c.clip();
      lyric(c, t, { id: 'i2', from: 0, to: 7, times: T.map((q, i) => i < 3 ? 106.50 + i * .012 : q), x: -812, y: 0, size: 112, weight: 900, sx: .92, track: 1.06 - .02, color: WH, flash: .034, per: (q, dt) => { const k = Math.exp(-Math.max(0, dt) * 16); return { dx: -260 * k * (q.i < 3 ? .8 : 1), nobox: q.i < 3 }; } });
      c.restore();
    });
  });
  // 全幅故障
  if (neg) g.pass('uniform float uS; void main(){vec2 p=P;float b=floor(p.y/216.+.3);p.x+=(h21(vec2(b,uS))-.5)*90.;float d=26.;float lr=luma(src(p-vec2(d,0.)).rgb),lg=luma(src(p+vec2(d,0.)).rgb),l=luma(src(p).rgb);float a=S(.34,.12,l),ar=S(.34,.12,lr),ag=S(.34,.12,lg);vec3 c=vec3(.955,.972,.98)*a+vec3(.012,.015,.018);c=mix(c,vec3(.89,.06,.15),sat(ar-a)*.95);c=mix(c,vec3(.17,.84,.88),sat(ag-a)*.80*(1.-sat(ar-a)));o=vec4(c,1.);}', { uS: fr(t, 60) % 97 }, 'i3.neg');
  else if (after) tear(g, clamp(hit * 1.1), 11 + fr(t, 24) % 13, { ca: 24, amp: 330, rows: 6, inv: .5, block: .8 });
  if (fp > 0) tear(g, fp * .62, 31 + fr(t, 24) % 17, { ca: 22, amp: 190, rows: 11, block: .7, inv: .0 });
  if (after) g.gen('uniform float uN; void main(){float f=floor(uT*28.);float a=step(1.-.020*uN,h21(vec2(floor(P.y/3.),f)))*step(.42,vn(vec2(P.x*.0045+f*5.,floor(P.y/3.))));o=vec4(vec3(.62,.72,.76)*a*.34,0.);}', { uN: .4 + 1.6 * smooth(107.1, 107.7, t) }, 'add', 'i3.noise');
  // 「よ」：向内挤 + 急颤 + 色层再裂
  if (end >= 0) { const q = E.outExpo(clamp(end / .14)), tr = Math.sin(t * 190) * .035 + Math.sin(t * 131) * .025; squeeze(g, (.30 + .20 * end / .3) * q + tr * q, (.10 + .12 * end / .3) * q - tr * .5 * q, .16 + .12 * h2(fr(t, 30), 4), fr(t, 30) % 97); }
  jolt(g, [[T痛, 34, .30], [T[8], 9, .14, 0], [T[9], 12, .14, 0], [T[10], 15, .14, 0], [T[11], 22, .30, 0]]);
  g.post.vig = .34; g.post.bloom = .5; g.post.grain = .06;
} };

// ---------------------------------------------------------------- I4 / I5 对半的脸：左笑右哭
const T3 = L('i3'), NOSE = 896;
/** 冷灰底：左半平光、右半沉暗；seam 右侧才是「哭」的世界 */
const splitBg = (g, x, k, dy) => g.gen('uniform vec4 uK; void main(){vec2 p=P;float n=fbm(p*.0035+4.)-.5,m=vn(p*.42)-.5;vec3 a=mix(vec3(.44,.50,.535),vec3(.245,.288,.318),S(0.,1.,length((p-vec2(760.,360.))/vec2(1150.,980.))));vec3 b=mix(vec3(.105,.126,.142),vec3(.030,.038,.045),S(0.,1.,length((p-vec2(1000.,300.))/vec2(1050.,900.))));float r=step(uK.x,p.x)*uK.y;vec3 c=mix(a*(1.+n*.24+m*.05),b*(1.+n*.7+m*.10),r);float st=S(.5,.0,abs(fract((p.x+p.y*.0)/9.)-.5)*2.)*.05*r;c*=1.-st;o=vec4(c,1.);}', { uK: [x, k, dy, 0] }, 'none', 'i4.bg');
/** 对半拼脸。sx 光缝 x；dy 右半套版下错；q 立绘摆放 */
function halves(g, sx, dy, q, { on = 1, band = 210, dim = 1 } = {}) {
  const base = { ...q, sat: 0, sharp: .5 }, HAT = 'float hs=S(.46,.14,luma(c));';
  // 左：平光，干净
  g.art('Q01', { ...base, con: 1.18, exp: .90 * dim, mul: [.95, 1.0, 1.03], clip: { n: [-1, 0], d: -sx, f: 1 }, fx: `${HAT}float hl=S(.36,.16,abs(fract((scr.x*.5+scr.y)/6.)-.5));c*=1.-hs*hl*.10;c*=mix(.62,1.,S(60.,760.,scr.x));`, rim: { c: [.9, 1, 1.05], w: 5, k: .5, dir: [-.6, -1] } });
  if (on <= 0 || sx > 1922) return;
  // 右：同一张脸换了一副表情，暗一档、线网更粗，整版下错
  g.art('Q02', { ...base, y: q.y + dy, con: 1.34, exp: .46 * dim, gam: 1.0, mul: [.86, .955, 1.04], clip: { n: [1, 0], d: sx, f: 1 }, fx: `${HAT}float hl=S(.40,.14,abs(fract((scr.x*.62+scr.y)/5.)-.5));c*=1.-hs*hl*.42;float ex=S(uSx+900.,uSx+40.,scr.x);c*=mix(.74,1.10,ex);float th=S(.80,.97,l)*S(.0,.02,l)*S(uSx+30.,uSx+90.,scr.x);c+=vec3(.10,.13,.145)*th;`, u: { uSx: sx }, rim: { c: [.70, .86, .94], w: 5, k: .7, dir: [1, -.6] } });
  // 消融带：笑脸化成斜网点，在哭的一侧一颗颗熄灭
  g.art('Q01', { ...base, con: 1.16, exp: .80 * dim, mul: [.95, 1.0, 1.03], clip: { n: [1, 0], d: sx, f: 1 }, fx: 'vec2 hq=rot(.62)*scr/7.4;vec2 hf=fract(hq)-.5;float hk=1.-sat((scr.x-uSx.x)/uSx.y);hk=pow(hk,1.35);float hr=sqrt(hk)*.50;a*=S(hr+.09,hr-.09,length(hf))*step(.001,hk);', u: { uSx: [sx, band] } });
}
/** 套准标被劈成两半：左半不动、右半随版下错 */
function splitReg(c, x, y, dy, r = 22, a = 1) { c.save(); c.globalAlpha *= a; for (const [s, d, col] of [[-1, 0, '#e6ebed'], [1, dy, '#d5dde1']]) { c.save(); c.beginPath(); c.rect(s < 0 ? x - 60 : x + 1, y - 70, 59, 160); c.clip(); ui.ring(c, x, y + d, r * .58, 1.6, col); ui.cross(c, x, y + d, r, 0, 1.6, col); c.restore(); } c.restore(); }
const seamX = t => t < T3[2] ? 2000 : lerp(1960, 960, 1 - Math.pow(1 - inv(T3[2], T3[8], t), 2.7));
/** 套版下错：停住一瞬错得更开，再回弹留错 */
const misreg = (t, z = 1) => t < T3[8] ? 0 : (15 + 36 * Math.exp(-(t - T3[8]) * 9) * Math.cos((t - T3[8]) * 21)) * E.outExpo(clamp((t - T3[8]) / .05)) * z;
const I4 = { id: 'I4', t0: 107.96, t1: 109.76, art: ['Q01', 'Q02'], render(g, t, s) {
  const sx = seamX(t), hit = kick(t, T3[8], .22, 2), dy = misreg(t), z = 1 + .030 * tw(t, 108.1, 109.76, E.lin) + .020 * kick(t, T3[8], .30, 2.6), S = 1.50 * z, open = t >= T3[2];
  splitBg(g, sx, open ? 1 : 0, dy);
  const Q = { pin: [NOSE, 640], x: 960, y: 418 - 8 * (z - 1) / .03, s: S };
  halves(g, sx, dy, Q, { on: open ? 1 : 0, band: 60 + 44 * tw(t, 108.9, 109.5, E.outCubic) });
  // 光缝在「きっと」三字处断开：三字像三枚钉子，钉在额、鼻梁、下颌
  const KY = [150, 566, 948], KS = [262, 212, 262], KT = [T3[8], T3[9], T3[10]];
  if (open) { const wob = 1 + .16 * Math.sin(t * 60) * hit; lightSeam(g, sx, { k: (.72 + .8 * hit + (t < T3[8] ? .25 : .12)) * wob, w: t < T3[8] ? 2.6 : 2.2 + 2.4 * hit, halo: .85 + 1.4 * hit, right: .42 + .5 * hit, gaps: KT.map((q, i) => t >= q - .02 ? [KY[i] - KS[i] * .47, KY[i] + KS[i] * .47] : null).filter(Boolean) }); }
  g.ink(c => {
    // 左侧：小字竖排
    lyric(c, t, { id: 'i3', from: 0, to: 8, x: 156, y: 118, size: 92, weight: 600, dir: 'v', track: .015, color: '#f7fafb', life: .4, flash: .045 });
    if (open) { const a = tw(t, T3[2], T3[2] + .2), X = clamp(sx, 0, 1904); if (t < T3[8]) mono(c, `${(X / 1920).toFixed(3)}`, X + 14, 40, { size: 14, color: '#e6ebed', a }); if (t >= T3[8]) { const k = tw(t, T3[8], T3[8] + .2, E.outExpo); splitReg(c, 960, 372, dy, 24, k * .95); if (dy > 2) { c.globalAlpha = .85 * k; ui.ln(c, 1398, 960, 1432, 960, 1.2, '#d5dde1'); ui.ln(c, 1398, 960 + dy, 1432, 960 + dy, 1.2, '#d5dde1'); ui.ln(c, 1415, 940, 1415, 960, 1.2, '#d5dde1'); ui.ln(c, 1415, 960 + dy, 1415, 980 + dy, 1.2, '#d5dde1'); mono(c, `dY ${dy.toFixed(1).padStart(4, '0')} px`, 1444, 960 + dy / 2 + 5, { size: 14, color: '#d5dde1' }); c.globalAlpha = 1; } } }
    c.globalAlpha = .6; ui.ln(c, 236, 120, 236, 120 + 740 * tw(t, 108.12, 109.3, E.lin), 1, '#dfe7ea'); c.globalAlpha = 1;
  });
  // 三字也是两块版：黑版随右半脸一起下错，白版压在上面
  g.ink(c => { KT.forEach((q, i) => { const d = t - q; if (d < .05) return; c.save(); c.translate(960 + 5, KY[i] + dy * .8 + 3); c.fillStyle = c.strokeStyle = '#06090b'; glyph(c, 'きっと'[i], KS[i], { weight: 900, sx: .98 }); glyph(c, 'きっと'[i], KS[i], { weight: 900, sx: .98, mode: 'stroke', lw: 9 }); c.restore(); }); }, { a: .92 });
  g.ink(c => { KT.forEach((q, i) => lyric(c, t, { text: 'きっと'[i], times: q, x: 960, y: KY[i], size: KS[i], weight: 900, sx: .98, align: 'c', color: '#ffffff', life: .36, flash: .05, pop: .22, per: () => ({ dx: 0 }) })); }, { gain: 1.06 });
  jolt(g, [[T3[8], 14, .22, 1.5708]]); g.post.vig = .16; g.post.bloom = .36; g.post.sat = .0; g.post.grain = .05;
  // 自 I3 的内挤中弹开：过冲 → 衰减余颤
  const dt = t - 107.96, q = Math.exp(-dt * 8.5) * Math.cos(dt * TAU * 5.6); squeeze(g, .52 * q, .26 * q, .10, 1);
} };

const I5 = { id: 'I5', t0: 109.76, t1: 110.66, art: ['Q01', 'Q02'], render(g, t) {
  const T乐 = T3[11], Tの = T3[14], hit = kick(t, T乐, .26, 2), z = go(t, 109.76, 110.02, .955, 1, E.outExpo) + .028 * inv(110.0, 110.66, t), dy = 11 + 16 * Math.exp(-(t - 109.76) * 11), S = .735 * z;
  const draw = () => {
    splitBg(g, 960, 1, dy);
    // 身后：左「笑」右「乐」，各归各的版，被双马尾压住一截
    const big = (ch, x, y, sz, t0, col, side) => { if (t < t0 - .06) return; const dt = t - t0; g.group(() => { g.ink(c => { const k = 1 + .16 * Math.pow(1 - clamp(dt / .12), 3); if (dt < .05) { c.translate(x, y); const w = sz * .98; if (dt >= 0) { c.fillStyle = col; c.fillRect(-w / 2, -w / 2, w, w); c.globalCompositeOperation = 'destination-out'; glyph(c, ch, sz, { sx: .98 }); } else { c.strokeStyle = col; frame(c, 0, 0, w * 1.2, w * 1.2, 0, 3); } return; } c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = col; glyph(c, ch, sz, { sx: .98 }); c.restore(); if (dt < .32) { c.globalAlpha = 1 - (dt / .32) ** 2; c.strokeStyle = col; frame(c, x, y, sz, sz, E.outCubic(dt / .32), 3); } }); }, { clip: { n: [side, 0], d: side * 960, f: 1 }, a: 1 }); };
    big('笑', 392, 352, 760, 109.76, '#7f8d96', -1); big('乐', 1530, 352 + dy, 760, T乐, '#46535c', 1);
    const Q = { pin: [NOSE, 640], x: 960, y: 470, s: S }; halves(g, 960, dy, Q, { on: 1, band: 62 * z });
    lightSeam(g, 960, { k: .86 + .5 * hit, w: 2, halo: .7, right: .4 });
    // 泪：一星冷白十字光沿泪痕淌下
    const path = [[1066, 705], [1062, 740], [1056, 830], [1048, 890], [1040, 935]], u = lerp(.02, .86, E.sine(inv(109.86, 110.66, t))) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(u)), f = u - i, X = 960 + (lerp(path[i][0], path[i + 1][0], f) - NOSE) * S, Y = 470 + dy + (lerp(path[i][1], path[i + 1][1], f) - 640) * S, tw_ = .75 + .25 * Math.sin(t * 38);
    g.gen('uniform vec4 uC; void main(){vec2 d=abs(P-uC.xy);float a=exp(-d.y/1.1)*exp(-d.x/(26.*uC.z))+exp(-d.x/1.1)*exp(-d.y/(40.*uC.z));float b=exp(-length(d)/5.)*1.3+exp(-length(d)/26.)*.22;o=vec4(vec3(.86,.97,1.)*(a*1.5+b)*uC.w,0.);}', { uC: [X, Y, .8 + .3 * tw_, tw(t, 109.84, 109.96) * tw_ * 1.15] }, 'add', 'i5.tear');
    g.ink(c => { c.lineCap = 'round'; for (let n = 1; n < 9; n++) { const v = Math.max(0, u - n * .05), j = Math.min(path.length - 2, Math.floor(v)), h = v - j, x = 960 + (lerp(path[j][0], path[j + 1][0], h) - NOSE) * S, y = 470 + dy + (lerp(path[j][1], path[j + 1][1], h) - 640) * S; c.globalAlpha = .55 * (1 - n / 9); ui.dot(c, x, y, 2.4 * (1 - n / 11), '#eef7fa'); } });
    g.ink(c => {
      lyric(c, t, { id: 'i3', from: 0, to: 8, times: 100, x: 118, y: 150, size: 74, weight: 600, dir: 'v', track: .02, color: '#f2f6f8', a: .82, life: 0 });
      const cells = layout({ text: 'きっと乐しいの', x: 1716, y: 74, size: 132, weight: 900, dir: 'v', track: -.02, sizes: i => i === 3 ? 1.52 : 1 });
      lyric(c, t, { id: 'i3', from: 8, to: 15, times: T3.map((q, i) => i < 11 ? 100 : q), cells, size: 132, weight: 900, dir: 'v', color: '#ffffff', life: .34, flash: .045, per: (q, dt) => q.i === 3 ? { color: RED, dy: -34 * Math.pow(1 - clamp(dt / .09), 2) + 10 * Math.exp(-dt * 13) * Math.sin(dt * 46), s: 1 + .5 * Math.pow(1 - clamp(dt / .10), 3) } : {} });
      splitReg(c, 960, 28, dy, 18, .85); splitReg(c, 960, 1052, dy, 18, .85);
    });
  };
  if (flashAt(t, Tの, 1)) { const rt = g.toTex(draw, [0, 0, 0, 1]); g.tex(rt.texture, { x: 960, y: 540, w: W, h: H, flip: true }); g.free(rt); } else draw();
  jolt(g, [[109.76, 12, .16, 0], [T乐, 15, .22, 1.5708]]); g.post.vig = .24; g.post.bloom = .4; g.post.grain = .05; if (t < 109.80) g.flash(109.76, .35, .05, '#e6eef1', 1);
} };

// ---------------------------------------------------------------- 终端：13×11 字格，nanana 越打越快（I6 与 I7 共用，零接缝）
const CW = W / 13, CH = H / 11, TERM = (() => {
  const T0 = [112.68, 113.04, 113.34, 113.60, 113.81, 113.98, 114.09, 114.175, 114.245, 114.305, 114.36, 114.415], N = [3, 5, 7, 9, 11, 13, 13, 13, 13, 13, 13], out = [];
  N.forEach((n, r) => { const a = T0[r], b = r ? T0[r + 1] - .012 : 113.02, c0 = 6 - (n - 1) / 2; for (let i = 0; i < n; i++) out.push({ r, c: c0 + i, i, n, t: r ? lerp(a, b, i / n) : [112.68, 112.83, 112.98][i], h: h2(r * 3.7, c0 + i), h2: h2(c0 + i + 40, r * 1.9), h3: h2(r + 90, (c0 + i) * 2.3) }); });
  return { T0, N, cells: out };
})();
const termScroll = t => { let s = 0; for (let r = 6; r <= 10; r++) s += E.outCubic(inv(TERM.T0[r] - .02, TERM.T0[r] + .055, t)); return s * CH; };
/** 底：近黑带极淡青，字格线；reveal 前沿半径(px)，未到处透出液面 */
const termBg = (g, t, { z = 1, reveal = 4000, a = 1, y0 = 540, hot = 0 } = {}) => g.gen(`uniform vec4 uV,uG; void main(){vec2 q=(P-vec2(960.,540.))/uV.x+vec2(960.,540.);vec2 cs=uG.xy;vec2 u=vec2(q.x/cs.x,(q.y+uG.z)/cs.y);vec2 c=floor(u),f=fract(u);vec2 cc=(c+.5)*cs-vec2(0.,uG.z);float d=length((cc-vec2(960.,540.))*vec2(1.,1.35))+(h21(c)-.5)*230.;float on=step(d,uV.y),fr=S(260.,0.,uV.y-d)*on;
   vec2 e=min(f,1.-f)*cs;float w=1.05/uV.x;float ln=1.-S(w*.45,w*1.25,min(e.x,e.y));float nd=1.-S(1.6,3.2,length(e));vec3 b=mix(vec3(.010,.016,.020),vec3(.013,.026,.032),exp(-(((q.y-uV.w)/250.)*((q.y-uV.w)/250.))));b*=1.+.22*(h21(c+3.)-.5);b*=1.-.22*step(.5,fract(P.y/4.));
   vec3 col=b+vec3(.10,.26,.31)*ln*.50+vec3(.38,.62,.68)*nd*.55+vec3(.10,.82,.95)*(fr*fr*.75*(.35+.65*h21(c+floor(uT*30.)))+ln*fr*1.1);float al=on*uV.z*mix(.93,1.,S(0.,900.,uV.y-d));o=vec4(col*al,al);}`, { uV: [z, reveal, a, y0], uG: [CW, CH, termScroll(t), hot] }, 'over', 'i.term');
const TW_ = [900, 900, 600, 600, 400, 400, 200, 200, 200, 200, 200], TC_ = ['#f6fbfc', '#a9eef2', '#57d6dd', '#3fb2ba', '#358f98', '#2b727b', '#235a63', '#1e4a53', '#1a3f47', '#17363d', '#142e35'];
/** 字格：最新一行冷白重字 + 实心光标，旧行越往上越细越暗越残。drop(cell)=>true 则此格留暗洞 */
function termText(c, t, { drop = null } = {}) {
  const sc = termScroll(t); let last = null, newest = 0; for (const q of TERM.cells) if (t >= q.t - 1e-4) { newest = Math.max(newest, q.r); last = q; }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  for (const q of TERM.cells) {
    const dt = t - q.t; if (dt < 0) continue; const age = newest - q.r, X = (q.c + .5) * CW, Y = 540 + q.r * CH - sc; if (Y < -70) continue;
    if (drop?.(q)) { c.globalAlpha = 1; c.fillStyle = '#010203'; c.fillRect(X - CW / 2 + 2, Y - CH / 2 + 2, CW - 4, CH - 4); c.strokeStyle = 'rgba(53,224,230,.20)'; c.lineWidth = 1; c.strokeRect(X - CW / 2 + 5, Y - CH / 2 + 5, CW - 10, CH - 10); continue; }
    if (age >= 2 && q.h < (age - 1) * .052) { if (q.h2 > .5) { c.globalAlpha = .5; c.fillStyle = TC_[Math.min(10, age)]; c.fillRect(X - 26, Y + 20, 52, 3); } continue; }
    if (dt < .035) { c.globalAlpha = 1; c.fillStyle = '#f4fbfc'; c.fillRect(X - CW / 2 + 3, Y - CH / 2 + 3, CW - 6, CH - 6); c.fillStyle = '#04090b'; c.font = font(84, 900); c.fillText('na', X, Y + 24); continue; }
    const wob = age >= 2 && q.h2 < .10 + age * .03 ? (q.h3 - .5) * 40 : 0; c.font = font(84, TW_[Math.min(10, age)]); c.fillStyle = TC_[Math.min(10, age)]; c.globalAlpha = age ? .95 : 1;
    if (wob && age >= 3) { c.save(); c.beginPath(); c.rect(X - CW / 2, Y - CH / 2, CW, CH * .52); c.clip(); c.fillText('na', X + wob, Y + 24); c.restore(); c.save(); c.beginPath(); c.rect(X - CW / 2, Y + CH * .02, CW, CH * .5); c.clip(); c.fillText('na', X - wob * .5, Y + 24); c.restore(); } else c.fillText('na', X + wob * .4, Y + 24);
    if (dt < .22) { c.globalAlpha = (1 - dt / .22) * .9; c.strokeStyle = '#f4fbfc'; frame(c, X, Y, CW - 8, CH - 8, E.outCubic(clamp((dt - .035) / .185)), 1.6); }
  }
  // 实心光标停在下一格
  if (last) { const nx = TERM.cells[TERM.cells.indexOf(last) + 1]; if (nx) { const same = nx.r === last.r, X = same ? (nx.c + .5) * CW : (last.c + 1.5) * CW, Y = 540 + (same ? nx.r : last.r) * CH - sc; if (X < W + 10 && (t - last.t < .12 || fr(t, 9) % 2 === 0)) { c.globalAlpha = 1; c.fillStyle = '#dff8fa'; c.fillRect(X - 30, Y - 33, 34, 62); } } }
  // 行号
  c.globalAlpha = 1; for (let r = Math.max(0, newest - 10); r <= newest; r++) { const n = TERM.N[r], x = (6 - (n - 1) / 2) * CW, Y = 540 + r * CH - sc; mono(c, (0x3A0 + r * 16).toString(16).toUpperCase().padStart(4, '0'), Math.max(16, x - 58), Y + 30, { size: 13, color: r === newest ? '#8fdfe4' : '#2f5d66' }); }
}

// ---------------------------------------------------------------- I6 坠入液槽（长镜）
const T4 = L('i4'), T溶 = T4[7], Tか = T4[8], Tよ4 = T4[11], TN = 112.68, FW = .0031, LV = -1.72, PIN6 = [972, 560], FACE6 = [972, 292];
/** 人的位置：近镜头处失重一瞬，随即按重力加速坠下；入液后缓沉 */
const fall = t => { const T0 = 110.70, D = T溶 - T0, u = clamp((t - T0) / D); return t < T溶 ? lerp(5.36, LV, .05 * u + .95 * Math.pow(u, 2.15)) : LV - .05 - .62 * (1 - Math.exp(-(t - T溶) * 2.6)) - .12 * (t - T溶); };
const rot6 = t => t < T溶 ? lerp(-.17, .05, E.outQuad(clamp((t - 110.66) / 1.16))) : .05 + .05 * (t - T溶);
const cam6 = t => {
  const r = rot6(Math.max(t, T溶)), fx = -(PIN6[1] - FACE6[1]) * FW * Math.sin(r) , fy = (PIN6[1] - FACE6[1]) * FW * Math.cos(r), a = 1 - tw(t, 110.74, 111.42, E.ioCubic), dive = tw(t, 111.96, 112.46, E.ioCubic), r0 = rot6(t);
  const hy = (PIN6[1] - FACE6[1]) * FW, dip = kick(t, T溶, .42, 2.2), S = Math.exp(lerp(Math.log(128 + 20 * tw(t, 110.66, T溶, E.inQuad) + 24 * tw(t, T溶, T溶 + .10, E.outExpo)), Math.log(980), dive)) * (1 + .04 * dip) * (1 + .22 * tw(t, 112.6, 113.96, E.lin));
  return { S, x: lerp(-hy * Math.sin(r0) * .93, 0, 1 - a) + fx * dive, y: lerp(hy * Math.cos(r0) * .80, 0, 1 - a) + fy * dive, px: 960 - 0 * a, py: 540, roll: -.05 * a + .02 * dive };
};
let POOL = null;
const ARC = 'もっとちゃんと溶かしてよ', ARCS = [...ARC].map((c, i) => i === 7 ? 1.95 : i > 7 ? 1.06 : 1);
const I6 = { id: 'I6', t0: 110.66, t1: 113.96, art: ['N01', 'N02'], init(g) { POOL ||= new Pool(g); }, render(g, t) {
  const cam = cam6(t), z = fall(t), under = t >= T溶, id = t >= Tか - 1e-4 ? 'N02' : 'N01', front = t < TN ? 0 : 60 + 2600 * E.inQuad(inv(TN - .06, 113.42, t)), zt = go(t, TN, 113.96, .87, 1, E.sine), show3d = t < 113.88;
  const hit = kick(t, T溶, .30, 1.6), rp = [[0, 0, T溶, 1.15], [0, 0, T溶 + .12, .85], [0, 0, T溶 + .26, .62]];
  const c3 = Math.cos(rot6(t)), s3 = Math.sin(rot6(t)), hy = (PIN6[1] - FACE6[1]) * FW, face = [-hy * s3, hy * c3];
  if (show3d) {
    const back = { x: 0, y: 0, z, id, w: FW, pin: PIN6, rot: rot6(t), sat: under ? .5 : .55, exp: under ? 1.18 : lerp(1.12, .98, clamp((5.36 - z) / 5)), rim: under ? 1 : lerp(.8, 1.15, clamp((5.36 - z) / 6)), top: [.90, .97, 1.03], refr: lerp(1, .16, tw(t, 111.98, 112.14)) };
    if (t >= Tか) back.dis = { t0: Tか + .01, t1: Tよ4 + .02, keep: .135, block: 24, clear: 176, gather: { t: TN, x: cam.x, y: cam.y, cw: CW * zt / cam.S } };
    POOL.render(g, t, { cam, prev: Math.abs(cam.S - cam6(t - 1 / 60).S) > 1.5 ? cam6(t - 1 / 60) : undefined, mbk: .26, amb: lerp(1, .42, tw(t, 112.0, 112.4, E.lin)), level: LV, glow: (1 + .35 * hit) * (t > 112.6 ? lerp(1, .42, tw(t, 112.62, 113.5, E.lin)) : 1), key: { ang: 2.42, d: .9, w: 1.25, k: 1 }, rip: rp, splash: { t0: T溶, k: 1, x: 0, y: 0, r: .5, clear: t > T溶 + .1 ? [...face, .56] : undefined }, flash: .40 * kick(t, T溶, .16, 2), mark: { a: -.075, k: t >= T溶 ? (.75 + .5 * hit) : 0 }, fig: back, exp: 1, con: 1.05 });
    // 俯冲：只糊水与槽，不糊字
    const rd = .030 * Math.sin(Math.PI * inv(112.02, 112.34, t)); if (rd > .0015) g.pass('uniform vec4 uR9; void main(){vec2 d=P-vec2(960.,540.);float l=S(150.,900.,length(d));vec4 c=vec4(0.);float j=h21(P)-.5;for(int i=0;i<10;i++){c+=src(P-d*uR9.x*l*(float(i)+j)/10.);}o=c/10.;}', { uR9: [rd, 0, 0, 0] }, 'i6.dive');
  } else g.fill('#04080a');
  // 台面左侧：槽号与深度（贴在台面上，被坠下的人遮住）
  const ta = tw(t, 110.86, 111.1) * (1 - tw(t, T溶 + .02, T溶 + .09)); if (ta > 0 && show3d) g.group(() => {
    const [X, Y, pm] = POOL.at(-5.02, 1.36, 0), k = pm / 180; g.ink(c => { c.save(); c.translate(X, Y); c.scale(k, k); c.fillStyle = c.strokeStyle = '#d5dde1'; serif(c, '02', -10, 60, { size: 210, weight: 900, sx: .84, track: -.04, color: '#dfe7ea' }); mono(c, 'IMMERSION TANK', -4, 200, { size: 15, color: '#a9b5bc', track: .2 }); ui.ln(c, -4, 214, 200, 214, 1, '#6b7780'); const dp = under ? LV - z : 0, fallH = Math.max(0, z - LV); mono(c, under ? 'DEPTH' : 'DROP', -4, 240, { size: 14, color: '#8d99a1', track: .16 }); mono(c, (under ? '-' : '+') + (under ? dp : fallH).toFixed(3) + ' m', 200, 240, { size: 15, color: under ? CY : '#f4f8fa', align: 'r', weight: 700 }); mono(c, 'T-LIQ  277.4 K', -4, 264, { size: 13, color: '#7b8890', track: .1 }); c.restore(); }, { a: ta });
    if (!under) { const [fx, fy, fp] = POOL.at(0, 0, z); g.art('N01', { x: fx, y: fy, pin: PIN6, s: fp * FW, rot: -(rot6(t) - cam.roll), blend: 'erase' }); }
  });
  // 入液一扎把台面读数推出画外，改由左下角接着报下沉深度
  const da = tw(t, T溶 + .05, T溶 + .15) * (1 - tw(t, 112.48, 112.68)); if (da > 0) g.ink(c => { const dp = LV - z, k = clamp(dp / .95); c.globalAlpha = da; mono(c, 'TANK 02   DEPTH', 64, 950, { size: 14, color: '#b9d3d8', track: .18 }); serif(c, '-' + dp.toFixed(2), 58, 994, { size: 58, weight: 200, color: '#f4f8fa', track: -.02, sx: .9 }); mono(c, 'm', 200, 1010, { size: 18, color: '#dfeef0' }); ui.ln(c, 64, 1032, 304, 1032, 1, 'rgba(200,226,230,.35)'); ui.ln(c, 64, 1032, 64 + 240 * k, 1032, 2.5, '#eafcfd'); });
  // 唱词：沿右侧槽口外刻度排成竖弧
  const la = 1 - tw(t, 112.86, 113.12); if (la > 0) {
    const [ox, oy, pm] = POOL.at(0, 0, 0), R0 = Math.min(3.86 * pm + 66, 796), k = lerp(1, .985, 0), CX = lerp(ox, 960, clamp((cam.S - 180) / 300)), CYY = lerp(oy, 540, clamp((cam.S - 180) / 300)); const size = 74, tot = ARCS.reduce((a, b) => a + b, 0) * size * 1.0, a0 = -tot / 2 / R0; let p = 0; const cells = [...ARC].map((c, i) => { const w = ARCS[i] * size, a = a0 + (p + w / 2) / R0 - .02; p += w; return { c, i, a, k: ARCS[i] }; });
    const drawArc = (c, sel, col, dx = 0, al = 1) => { for (const q of cells) { if (!sel(q)) continue; const dt = t - T4[q.i], ex = q.i === 7 ? 34 : 0, slip = q.i > 7 && dt > .1 && h2(fr(t, 12), q.i) > .80 ? (h2(fr(t, 24), q.i + 3) - .5) * 26 : 0, X = CX + Math.cos(q.a) * (R0 + ex) + slip + dx, Y = CYY + Math.sin(q.a) * (R0 + ex); lyric(c, t, { chars: [q.c], times: [T4[q.i]], x: 0, y: 0, cells: [{ c: q.c, i: 0, k: q.k, x: X, y: Y, w: size * q.k, h: size * q.k }], size, weight: 900, color: col, a: al * la, life: .32, flash: .045, per: () => ({ rot: q.a, s: q.i === 7 ? 1 + .35 * Math.pow(1 - clamp(dt / .13), 3) : 1 }) }); } };
    g.ink(c => { // 弧外侧随唱拉长的细弧
      const cur = cells.filter(q => t >= T4[q.i]).pop(), e = cur ? cur.a + (cells[cur.i + 1] ? (cells[cur.i + 1].a - cur.a) * inv(T4[cur.i], T4[cur.i + 1], t) : 0) : a0; c.globalAlpha = .8 * la; ui.ring(c, CX, CYY, R0 + 82, 1.4, '#c4ced3', a0 - .03, Math.max(a0 - .03, e)); if (cur) { c.save(); c.translate(CX, CYY); c.rotate(e); ui.ln(c, R0 + 72, 0, R0 + 94, 0, 2, '#f4f8fa'); c.restore(); }
      c.globalAlpha = la; drawArc(c, q => q.i < 7, '#f4f8fa'); drawArc(c, q => q.i > 7, '#8ff0f4');
    });
    g.ink(c => drawArc(c, q => q.i === 7, '#ffffff'), { gain: 1.25 });
    if (t >= T溶) g.gen('uniform vec4 uC; void main(){float d=length(P-uC.xy);o=vec4(vec3(.95,.06,.14)*exp(-d/uC.z)*uC.w,0.);}', { uC: [CX + Math.cos(cells[7].a) * (R0 - 62), CYY + Math.sin(cells[7].a) * (R0 - 62), 70, (.16 + .5 * hit) * la * (1 - tw(t, 112.1, 112.4))] }, 'add', 'i6.red');
  }
  // 溶解前沿 → 正交终端格 → 逐格打字
  if (front > 0) g.cam2({ cx: 960, cy: 540, z: 1 }, () => { termBg(g, t, { z: zt, reveal: front, y0: 540 + Math.max(0, TERM.T0.filter(q => q <= t).length - 1) * CH, a: lerp(.70, 1, tw(t, 112.84, 113.62, E.ioCubic)) }); });
  if (t >= TN) g.cam2({ cx: 960, cy: 540, z: zt }, () => g.ink(c => termText(c, t), { gain: 1.04 + .16 * (1 - tw(t, 113.4, 113.9)) }));
  g.post.zc = [1440, 540]; jolt(g, [[T溶, 19, .34, 1.5708], [T溶 + .05, 9, .4], [TN, 6, .12]]); g.post.vig = lerp(.30, .22, clamp((t - 113.3) / .5)); g.post.bloom = lerp(.40, .5, clamp((t - 112.7) / .6)); 
} };

// ---------------------------------------------------------------- I7 终端溢出 → 压成一线
/** I7 尾 → I8 的扫描线 → I9 的红线：同一条线 */
function beam(g, y, { k = 1, red = 0, w = 1.5, x0 = -50, x1 = 1970, halo = 1 } = {}) {
  if (k <= 0) return; g.gen('uniform vec4 uL,uX; void main(){float d=abs(P.y-uL.x);float e=S(uX.x-1.,uX.x+30.,P.x)*S(uX.y+1.,uX.y-30.,P.x);float c=S(uL.z+.9,uL.z-.5,d);float h=exp(-d/6.)*.42+exp(-d/34.)*.13+exp(-d/150.)*.035;vec3 a=vec3(.93,.99,1.)*c*1.55+vec3(.50,.80,.88)*h*uX.z,r=vec3(1.02,.085,.17)*c*1.35+vec3(.86,.03,.09)*h*uX.z*.9;o=vec4(mix(a,r,uL.w)*uL.y*e,0.);}', { uL: [y, k, w, red], uX: [x0, x1, halo, 0] }, 'add', 'i.beam');
}
const Y8 = 706, TB = 114.56;   // I8 胸口起扫高度；溢出重拍
const falls = q => q.h3 < .34 && (q.r * CH - 5 * CH) > -480;
const I7 = { id: 'I7', t0: 113.96, t1: 115.16, art: [], render(g, t) {
  const b = t - TB, on = b >= -1e-4, k = kick(t, TB, .34, 1.5), sq = tw(t, 114.70, 114.99, E.inQuart), hk = Math.max(.0016, 1 - sq), line_ = tw(t, 114.86, 114.99, E.inQuad);
  g.fill('#020405');
  const body = () => {
    termBg(g, t, { z: 1, reveal: 5000, y0: 540 + Math.min(5, Math.max(0, TERM.T0.filter(q => q <= t).length - 1)) * CH });
    g.ink(c => termText(c, t, { drop: on ? q => falls(q) && b > q.h * .05 : null }), { gain: 1.04 });
  };
  if (!on) body();
  else {
    const all = g.toTex(() => {
      const rt = g.toTex(body, [0, 0, 0, 1]);
      // 沿行缝裂成横带：错位、拉长、叠亮残影；横缝里漫出一瞬猩红
      g.tex(rt.texture, { u: { uB: [b, CH, k, 0] }, uv: `float row=floor(scr.y/uB.y);float gp=floor((row+floor(h11(3.)*2.))/1.0);float bnd=floor(row*.62+.3);float hb=h21(vec2(bnd,7.3)),hc=h21(vec2(bnd,2.1));float amt=(1.-exp(-uB.x*34.))*(.55+.45*exp(-uB.x*5.));float sg=mod(bnd,2.)*2.-1.;float shf=sg*(60.+330.*hb*hb)*amt;float st=hc>.62?1.+1.3*amt*(hc-.4):1.;float px_=(scr.x-960.)/st+960.-shf;uv.x=px_/1920.;`,
        fx: `float pe=px_/1920.;a=1.;vec3 gh=tx(vec2(fract((px_+sg*90.*amt)/1920.),uv.y)).rgb*.34*step(.5,hb)*amt;c+=gh*vec3(.5,1.,1.05);c*=step(0.,pe)*step(pe,1.)*.92+.08;float ed=abs(scr.y-(floor(scr.y/uB.y+.5))*uB.y);float bn1=floor(floor((scr.y-uB.y*.5)/uB.y)*.62+.3),bn2=floor(floor((scr.y+uB.y*.5)/uB.y)*.62+.3);float seam=step(.5,abs(bn1-bn2));float gapw=9.*amt*seam;float rl=exp(-uB.x*11.)*seam;float n=.45+.9*vn(vec2(scr.x*.006+bnd*9.,uT*7.));c=mix(c,vec3(0.),S(gapw+1.,gapw-1.,ed));c+=(vec3(1.35,.045,.12)*S(gapw+1.,gapw-1.,ed)*1.5+vec3(.95,.03,.08)*exp(-ed/(10.+34.*uB.z))*1.0)*rl*n;c*=1.-.18*uB.z*step(.5,fract(scr.y/3.));` });
      g.free(rt);
      // 崩落的字格
      g.ink(c => { c.textAlign = 'center'; const sc = termScroll(t); for (const q of TERM.cells) { if (!falls(q) || t < q.t) continue; const d = b - q.h * .05; if (d <= 0) continue; const X = (q.c + .5) * CW + (q.h2 - .5) * 260 * d, Y = 540 + q.r * CH - sc + 260 * (q.h - .3) * d + 2300 * d * d, ro = (q.h2 - .5) * 3.2 * d; if (Y > 1200) continue; c.save(); c.translate(X, Y); c.rotate(ro); c.globalAlpha = 1; c.fillStyle = q.h2 > .82 ? '#e6f7f9' : '#0a1a1f'; c.fillRect(-CW / 2 + 3, -CH / 2 + 3, CW - 6, CH - 6); c.strokeStyle = q.h2 > .93 ? RED : '#4fd9df'; c.lineWidth = 1.4; c.strokeRect(-CW / 2 + 3, -CH / 2 + 3, CW - 6, CH - 6); c.fillStyle = q.h2 > .82 ? '#04090b' : '#c9f3f5'; c.font = font(84, 900); c.fillText('na', 0, 24); c.restore(); } });
      // 右下角：一闪而过的溢出报错
      if (b < .30 && fr(b, 24) % 3 !== 2) g.ink(c => { const x = 1470, y = 902, w = 392; c.fillStyle = '#070203'; c.fillRect(x, y, w, 110); c.fillStyle = RED; c.fillRect(x, y, w, 42); c.strokeStyle = RED; c.lineWidth = 2; c.strokeRect(x, y, w, 110); mono(c, 'FATAL  BUFFER OVERFLOW', x + 16, y + 28, { size: 20, color: '#fff3f4', weight: 700, track: .08 }); mono(c, 'SEG 0x03F0  +143 CELLS  STACK LOST', x + 16, y + 69, { size: 14, color: '#ff6a76', track: .06 }); mono(c, 'CORE DUMP TO /DEV/NULL', x + 16, y + 93, { size: 14, color: '#b8303c', track: .06 }); }, { gain: 1.1 });
    }, [0, 0, 0, 1]);
    // 压扁：越压越亮，收成胸口高度的一线
    const Yc = lerp(540, Y8, E.outQuad(sq)), hh = H * hk; if (hk > .002) g.tex(all.texture, { x: 960, y: Y8 + (540 - Y8) * hk, w: W, h: Math.max(3, hh), gain: 1 + 1.5 * E.inCubic(sq), a: 1 - .9 * tw(t, 114.95, 115.0, E.lin), u: { uSq: sq }, fx: 'c=mix(c,vec3(luma(c))*vec3(.90,1.02,1.06)*1.5+.10*uSq,uSq);' }); void Yc; g.free(all);
    if (sq > 0) g.gen('uniform vec4 uL; void main(){float d=abs(P.y-uL.x);o=vec4(vec3(.46,.72,.80)*exp(-((d/uL.y)*(d/uL.y)))*uL.z,0.);}', { uL: [Y8, 14 + 130 * (1 - line_), .85 * Math.sin(Math.PI * clamp(inv(114.72, 115.10, t))), 0] }, 'add', 'i7.glow');
    beam(g, Y8, { k: line_ * (1 + .9 * kick(t, 114.99, .12, 2)), w: 1.5 });
  }
  jolt(g, [[TB, 30, .30, 0], [TB + .03, 12, .3]]); g.post.bloom = .5 + .3 * k; g.post.vig = lerp(.22, .30, sq); if (on) g.flash(TB, .16, .05, '#dff6f8', 1);
} };

// ---------------------------------------------------------------- I8 未竟渲染卡死
const T6 = L('i6'), DR = [115.462, 116.062, 116.662, 117.262], V8 = [Y8, 566, 456, 392], EYE8 = 392;
const RY8 = -.55, LAY = 46;   // 每 em 的打印层数
/** 逐层堆叠的实心字：层纹、外壁猩红圈、切面余热；uH 以上丢弃 */
const PRV = 'varying vec3 vL,vN,vW; void main(){vL=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
const PRF = `varying vec3 vL,vN,vW; uniform float uH,uHot,uT,uStop,uLay; uniform vec3 uCam,uTip; float h1_(float n){return fract(sin(n*91.7)*4375.5);} void main(){float y=vL.y+.5;float ly=floor(y*uLay),fy=fract(y*uLay);float top=uH-y;if(top<0.)discard;
 vec3 N=normalize(vN);float side=1.-smoothstep(.35,.8,abs(normalize(vN).z*1.02));float px=fwidth(y*uLay);float gr=1.-smoothstep(0.,.22+px,min(fy,1.-fy)*2.);gr*=1.-smoothstep(.6,1.6,px);
 vec3 V=normalize(uCam-vW),K=normalize(vec3(-.55,.62,.75)),R=normalize(vec3(.95,.15,-.1));N.y+=(fy-.5)*.55*(1.-smoothstep(.6,1.6,px));N=normalize(N);float nk=max(dot(N,K),0.);vec3 c=vec3(.80,.86,.90)*(.10+.86*nk)+vec3(.35,.42,.46)*max(dot(N,R),0.)*.35;c+=vec3(.9,.97,1.)*pow(max(dot(N,normalize(K+V)),0.),38.)*.35;
 c*=.92+.10*h1_(ly);c*=1.-gr*.42;c*=mix(.50,1.,smoothstep(0.,.42,y));
 float ring=side*(.30+.70*smoothstep(.55,.1,abs(fy-.5)));c=mix(c,vec3(.80,.022,.055)*(.55+.9*nk+.25*(1.-abs(dot(N,V)))),ring*.90);
 float hot=exp(-top*uLay*.55)*uHot;float cut=1.-smoothstep(.010,.020+fwidth(y),top);c+=vec3(2.6,.10,.17)*hot*1.2+vec3(3.2,.16,.26)*cut*uStop*(1.+.35*sin(uT*9.));
 float dt=length(vW-uTip);c+=vec3(2.4,.55,.45)*exp(-dt*9.)*uHot;gl_FragColor=vec4(c,1.);}`;
/** 未打印部分：内部斜撑支架 + 层位细线 */
const SPF = `varying vec3 vL,vN,vW; uniform float uH,uA,uStop; void main(){float y=vL.y+.5;if(y<uH)discard;float f=step(.7,abs(vN.z));vec2 p=vL.xy;float w=fwidth(p.x)+fwidth(p.y);float d1=abs(fract((p.x+p.y)*9.)-.5)/9.,d2=abs(fract((p.x-p.y)*9.)-.5)/9.,d3=abs(fract(p.y*9.)-.5)/9.;float l=max(max(1.-smoothstep(.0012,.0012+w*.8,d1),1.-smoothstep(.0012,.0012+w*.8,d2)),(1.-smoothstep(.0008,.0008+w*.8,d3))*.7);float al=(l*.50+.035)*f*uA;gl_FragColor=vec4(vec3(.62,.74,.80)*al,al);}`;
let P8 = null;
class Printer {
  constructor(g) {
    const S = this.scene = new THREE.Scene(); S.environment = env(g, 'studio'); S.environmentIntensity = .22; this.cam = new THREE.PerspectiveCamera(56, W / H, .05, 60);
    const k = new THREE.DirectionalLight(0xeaf6ff, 2.4); k.position.set(-3, 3.4, 4); S.add(k); const r = new THREE.DirectionalLight(0xff2a3c, .5); r.position.set(4, .6, -2); S.add(r); this.heat = new THREE.PointLight(0xff3a34, 0, 2.2, 1.6); S.add(this.heat);
    const steel = std(g, 'steel', { color: 0x59646c, rough: .9 }), dark = std(g, 'steel', { color: 0x232a30, rough: 1.1 }), bright = std(g, 'steel', { color: 0xc3ced5, rough: .7 });
    // 打印床：刻度台面
    const tex = g.still('i8.bed', 2048, 1024, c => { c.fillStyle = '#0c1013'; c.fillRect(0, 0, 2048, 1024); ui.grid(c, 0, 0, 2048, 1024, 32, 1, 'rgba(150,175,186,.20)'); ui.grid(c, 0, 0, 2048, 1024, 128, 2, 'rgba(180,205,215,.42)'); ui.ruler(c, { x: 0, y: 1000, len: 2048, step: 16, major: 8, mid: 4, s: -12, l: -30, w: 2, col: '#cfdade' }); for (let i = 0; i < 16; i++) mono(c, String(i * 20).padStart(3, '0'), i * 128 + 8, 958, { size: 22, color: '#b8c4ca' }); for (const [x, y] of [[128, 128], [1920, 128], [128, 832], [1920, 832]]) ui.reg(c, x, y, 26, 3, '#e6ebed'); });
    const M = (geo, m, p, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); p.add(q); return q; }, line = this.line = new THREE.Group(); line.rotation.y = RY8; S.add(line); tex.wrapS = THREE.RepeatWrapping;
    const top = M(new THREE.PlaneGeometry(4.86, .76), new THREE.MeshStandardMaterial({ map: tex, metalness: .5, roughness: .40, color: 0xffffff, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .30 }), line, .60, 0, .06); top.rotation.x = -Math.PI / 2;
    M(box(4.86, .05, .76, { tile: TILE.steel, bevel: .006 }), dark, line, .60, -.0265, .06); M(box(4.86, .028, .02, { tile: TILE.steel, bevel: .006 }), bright, line, .60, -.016, .45); M(box(4.78, .11, .62, { tile: TILE.steel, bevel: .01 }), dark, line, .62, -.11, .02); for (let i = 0; i < 9; i++) M(box(.03, .10, .02, { tile: TILE.steel, bevel: .004 }), steel, line, -1.6 + i * .52, -.10, .34);
    this.G = [['未', -1.26], ['完', -.07], ['成', 1.13]].map(([ch, u_]) => { const ry = RY8, x = u_ * Math.cos(ry), z = -u_ * Math.sin(ry);
      const geo = glyphGeo(ch, { depth: .30, bevel: .006 }), G = new THREE.Group(); G.position.set(x, .5, z); G.rotation.y = ry; const u = { uH: { value: 0 }, uHot: { value: 0 }, uT: { value: 0 }, uStop: { value: 0 }, uLay: { value: LAY }, uCam: { value: this.cam.position }, uTip: { value: new THREE.Vector3(0, -9, 0) }, uA: { value: 0 } };
      const solid = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: PRV, fragmentShader: PRF, uniforms: u, side: THREE.DoubleSide })), sup = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: PRV, fragmentShader: SPF, uniforms: u, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 24), new THREE.LineBasicMaterial({ color: 0xd9e8ee, transparent: true, opacity: 0 })); G.add(solid, sup, wire); S.add(G); return { ch, G, u, wire, x, z, ry, u0: u_ };
    });
    // 导轨 + 滑块 + 喷头
    this.gan = new THREE.Group(); line.add(this.gan); M(box(4.6, .042, .042, { tile: TILE.steel, bevel: .008 }), bright, this.gan, .34, .20, -.27); M(box(4.6, .022, .022, { tile: TILE.steel, bevel: .005 }), steel, this.gan, .34, .275, -.27);
    this.car = new THREE.Group(); this.gan.add(this.car); M(box(.26, .20, .15, { tile: TILE.steel, bevel: .014 }), dark, this.car, 0, .245, -.13); M(box(.12, .24, .12, { tile: TILE.steel, bevel: .01 }), steel, this.car, 0, .20, 0); M(new THREE.CylinderGeometry(.052, .052, .08, 20), bright, this.car, 0, .075, 0); M(new THREE.CylinderGeometry(.045, .009, .05, 20), bright, this.car, 0, .024, 0);
    this.tip = M(new THREE.SphereGeometry(.013, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 2.2, 1.6) }), this.car, 0, .002, 0);
    this.posts = [-1.92, 2.6].map(x => M(box(.06, 1.52, .06, { tile: TILE.steel, bevel: .008 }), steel, line, x, .76, -.27));
  }
  /** 三字打印进度（0..1，按字高）与喷头位置 */
  state(t) {
    const h = [tw(t, 115.30, 115.64, E.lin), tw(t, 115.66, 116.02, E.lin), 0], q = inv(116.02, DR[2], t); h[2] = .455 * (1 - Math.pow(1 - q, 1.75)); if (t < 116.02) h[2] = 0; const i = t < 115.65 ? 0 : t < 116.02 ? 1 : 2;
    const G = this.G[i], w = [.40, .43, .40][i], stop = t >= DR[2]; let ph = i < 2 ? (t - 115.30) * 9.5 : 9.5 * (q - .5 * q * q * .72) * .64, am = i < 2 ? 1 : lerp(1, .10, Math.pow(q, 1.5)); if (stop) { am = .10; }
    const sx = Math.asin(Math.sin(ph * TAU * .5)) / (Math.PI / 2) * w * am; return { h, i, lx: stop ? .02 : sx, stop: stop ? 1 : 0, G };
  }
  render(g, t, { x0 = 1306, y0 = 608, sh = [0, 0], a = 1, push = 0 } = {}) {
    const s = this.state(t), c = this.cam; c.position.set(.10 + push * .03, .115, 3.16 - push * .10); c.rotation.set(0, 0, 0); c.setViewOffset(W, H, 960 - x0 - sh[0], 540 - y0 - sh[1], W, H); c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.cam = c;
    const Tn = [T6[1], T6[2], T6[3]]; this.G.forEach((G, i) => { const u = G.u, b = tw(t, Tn[i], Tn[i] + .10, E.outQuad); G.G.visible = t >= Tn[i] - .001; u.uH.value = s.h[i] * 1.01; u.uHot.value = s.i === i && !s.stop ? 1 : .25 * Math.exp(-(t - [115.64, 116.02, DR[2]][i]) * 4) * (t > [115.64, 116.02, DR[2]][i] ? 1 : 0); u.uT.value = t; u.uStop.value = i === 2 && s.stop ? 1 : 0; u.uA.value = b; G.wire.material.opacity = b * (i === 2 ? .80 : .5) + .5 * kick(t, Tn[i], .25); });
    const G = s.G, cy = Math.cos(G.ry), sy = Math.sin(G.ry), yy = s.h[s.i] * 1.0, on = t >= T6[1]; this.gan.visible = on; this.posts.forEach(p => p.visible = on); this.gan.position.set(0, yy, 0); this.car.position.set(G.u0 + s.lx, 0, 0);
    const tip = [G.x + s.lx * cy, yy, G.z - s.lx * sy]; this.G.forEach(q => q.u.uTip.value.set(...tip)); this.heat.position.set(tip[0], tip[1] + .03, tip[2] + .12); this.heat.intensity = s.stop ? .35 : 1.1; this.tip.scale.setScalar(s.stop ? .8 : 1);
    g.scene3d(this.scene, c, { ao: { r: .10, k: 1.3 }, bloom: { k: .30, thr: 1.0 }, exp: 1.05, con: 1.06, a }); this.tipPx = project(c, tip); return s;
  }
  pt(p) { return project(this.cam, p); }
  /** 字的投影外框四角 */
  quad(i) { const { x, z, ry } = this.G[i], c = Math.cos(ry), s = Math.sin(ry), e = .5; return [[-e, 1], [e, 1], [e, 0], [-e, 0]].map(([u, v]) => this.pt([x + u * c + .15 * s, v, z - u * s + .15 * c])); }
}
const ROD8 = 'float rd=sdSeg(px,vec2(1196.,834.),vec2(1580.,543.));';
const scanY = t => t < DR[0] ? V8[0] : t < DR[3] ? stairs(t, DR.slice(0, 3), V8, .17, E.outExpo) : V8[3] - 58 * (tw(t, DR[3], DR[3] + .05, E.outQuad) - tw(t, DR[3] + .075, DR[3] + .21, E.ioCubic));
const I8 = { id: 'I8', t0: 115.16, t1: 117.56, art: ['M11', 'G07'], init(g) { P8 ||= new Printer(g); }, render(g, t) {
  const T0 = T6[1], hit = kick(t, T0, .28, 2), dk = kicks(t, DR, .24, 2), out = tw(t, 117.40, 117.545, E.inQuad), lv = tw(t, T0 - .02, T0 + .06), Yl = scanY(t), end = tw(t, 117.40, 117.54, E.ioCubic), z = 1 + .022 * inv(T0, 117.5, t) + .012 * dk + .03 * hit, stuck = t >= DR[2];
  // 底：深黑 + 暗血红微晕 + 微扫描行 + 浮尘
  g.gen('uniform vec4 uK; void main(){vec2 p=P;float d=length((p-vec2(600.,760.))*vec2(1.,1.15))/980.;float n=fbm(p*.0026+vec2(uT*.03,0.));vec3 c=vec3(.012,.013,.016)+vec3(.125,.012,.022)*exp(-d*d*2.1)*(.35+.95*n)*uK.x;c+=vec3(.035,.045,.052)*exp(-((length((p-vec2(1420.,360.))/vec2(720.,460.)))*(length((p-vec2(1420.,360.))/vec2(720.,460.)))))*uK.y;c*=1.-.26*step(.5,fract(p.y/4.));float du=0.;for(int i=0;i<3;i++){float f=float(i);vec2 q=p/(70.+44.*f)+vec2(uT*(.10+.05*f),-uT*(.22+.1*f))+f*17.;vec2 ci=floor(q),cf=fract(q)-.5;float h=h21(ci);if(h>.86){vec2 o_=(h22(ci)-.5)*.6;du+=S(.055-.012*f,.0,length(cf-o_))*(.4+.6*sin(uT*2.+h*60.));}}c+=vec3(.42,.36,.38)*max(du,0.)*.30*uK.x;o=vec4(c*uK.z,1.);}', { uK: [.25 + .75 * lv, lv, 1 - out, 0] }, 'none', 'i8.bg');
  g.cam2({ cx: 620, cy: 420, z, x: 0, y: 0 }, () => {
    const Q = { pin: [820, 400], x: 500, y: 342, s: .86, fade: [0, .15, 0, 0] }, A = 1 - out, ym = y => y;
    // 线稿：眼与头顶永远停在这里
    g.art('G07', { ...Q, fill: '#e9f3f6', a: (.92 + .3 * hit) * A, clip: { n: [0, -1], d: -(Yl), f: 1.5 }, u: { uY: Yl }, fx: ROD8 + 'a*=.92*mix(1.,S(58.,80.,rd),step(1180.,px.x));' });
    if (t < T0) g.art('G07', { ...Q, fill: '#e9f3f6', a: .92, clip: { n: [0, 1], d: Yl, f: 1.5 }, fx: ROD8 + 'a*=mix(1.,S(58.,80.,rd),step(1180.,px.x));' });
    // 上色区：每一档自带粗像素块 → 逐级变细
    const bands = [[Yl, 1300, T0, V8[0]], [V8[1], V8[0], DR[0]], [V8[2], V8[1], DR[1]], [V8[3], V8[2], DR[2]]]; bands[0] = [V8[0], 1300, T0];
    bands.forEach(([y0, y1, tb], i) => { if (t < tb) return; const dt = t - tb, B = [64, 40, 22, 11, 0][Math.min(4, Math.floor(dt / .075))]; const top = Math.max(y0, Yl); if (top >= y1) return;
      g.art('M11', { ...Q, sat: .62, keep: .8, con: 1.14, exp: 1.02 * A, mul: [.95, .98, 1.02], sharp: B ? 0 : .35, clip: { n: [0, 1], d: top, f: 1 }, clip2: { n: [0, -1], d: -y1, f: 1 }, rim: B ? null : { c: [.80, .10, .15], w: 7, k: .55 * A, dir: [-1, .2] }, u: { uB: B / .86 }, uv: 'vec2 bc=vec2(0.);if(uB>.5){bc=fract(px/uB);px=(floor(px/uB)+.5)*uB;uv=px/uSz;}', fx: ROD8 + 'vec3 rw=t.rgb/max(t.a,.01);a*=mix(mix(1.,S(58.,80.,rd),step(1180.,px.x)),1.,S(.015,.06,rw.g-rw.r));if(uB>.5){float e=min(min(bc.x,1.-bc.x),min(bc.y,1.-bc.y))*uB;float gl=1.-S(.6,2.2,e);c=mix(c*1.12,vec3(.55,.80,.86),gl*.42);a=max(a,0.);}' }); });
    if (t >= DR[3] && Yl < V8[3] - 2) g.art('M11', { ...Q, sat: .4, con: 1.2, exp: 1.15, clip: { n: [0, 1], d: Yl, f: 1 }, clip2: { n: [0, -1], d: -V8[3], f: 1 }, u: { uB: 46 }, uv: 'vec2 bc=fract(px/uB);px=(floor(px/uB)+.5)*uB;uv=px/uSz;', fx: 'float e=min(min(bc.x,1.-bc.x),min(bc.y,1.-bc.y))*uB;c=mix(c*1.25,vec3(.75,.93,.97),(1.-S(.6,2.4,e))*.6);' });
    // 扫描线刚离开的一带余辉
    if (lv > 0) g.gen('uniform vec4 uL; void main(){float d=P.y-uL.x;float k=S(0.,3.,d)*exp(-max(d,0.)/uL.y)*S(1250.,900.,P.x);o=vec4(vec3(.55,.80,.88)*k*uL.z*(.6+.4*step(.5,fract(P.y/4.))),0.);}', { uL: [Yl, 46, (.10 + .55 * dk + .5 * hit) * A, 0] }, 'add', 'i8.after');
  });
  const mp = y => 420 + (y - 420) * z, YL = mp(Yl), Yb = lerp(YL, 540, end);
  if (end < 1) for (let i = 1; i < 6; i++) { const dt = t - DR[3] - .075; if (dt > 0 && dt < .34) beam(g, lerp(mp(V8[3] - 58), mp(V8[3]), clamp((dt - i * .022) / .13)), { k: .26 * (1 - i / 6.5) * (1 - dt / .34), w: 1, halo: .5 }); }
  beam(g, Yb, { k: (1 + 1.0 * hit + .8 * dk) * (1 - end), red: tw(t, 117.40, 117.50), w: 1.5 + .9 * hit + .7 * dk, halo: 1 + .6 * hit });
  // 三维打印床
  let s8 = null; if (t >= T0 - .02) { s8 = P8.render(g, t, { a: lv * (1 - out), push: inv(T0, 117.5, t) + .5 * dk, sh: [0, 26 * Math.pow(1 - tw(t, T0, T0 + .16, E.lin), 3)] }); }
  if (s8) g.ink(c => {
    c.globalAlpha = 1 - out; // 引号不打印，直接出字
    lyric(c, t, { chars: ['“'], times: [T6[0]], x: 902, y: 338, size: 150, weight: 900, color: '#a9b5bc', align: 'c', a: 1 - out }); lyric(c, t, { chars: ['”'], times: [T6[4]], x: 1868, y: 168, size: 230, weight: 900, color: '#a9b5bc', align: 'c', a: 1 - out });
    [T6[1], T6[2], T6[3]].forEach((q, i) => { const dt = t - q; if (dt < -.07 || dt > .36) return; const Qd = P8.quad(i), k = E.outCubic(clamp(dt / .36)), L_ = lerp(.5, .10, k), cx = (Qd[0][0] + Qd[2][0]) / 2, cy = (Qd[0][1] + Qd[2][1]) / 2, zz = dt < 0 ? 1.3 - .3 * (1 + dt / .07) : 1, P_ = Qd.map(p => [cx + (p[0] - cx) * zz, cy + (p[1] - cy) * zz]); c.strokeStyle = WH; c.lineWidth = 2; c.globalAlpha = (1 - out) * (dt < 0 ? 1 : 1 - (dt / .36) ** 2); c.beginPath(); for (let n = 0; n < 4; n++) { const a = P_[n], b = P_[(n + 1) % 4], d = P_[(n + 3) % 4]; c.moveTo(lerp(a[0], b[0], L_), lerp(a[1], b[1], L_)); c.lineTo(...a); c.lineTo(lerp(a[0], d[0], L_), lerp(a[1], d[1], L_)); } c.stroke(); });
    c.globalAlpha = (1 - out);
    const [tx, ty] = P8.tipPx, hp = (s8.h[s8.i] * 100); // 喷头读数 / 暂停
    if (!s8.stop) { mono(c, `Z ${(s8.h[s8.i] * 240).toFixed(1).padStart(5, '0')}`, tx + 74, ty - 66, { size: 14, color: '#c8d3d8' }); }
    else { const bl = fr(t, 5) % 2 === 0 ? 1 : .45; c.fillStyle = RED; c.globalAlpha *= bl; const X = 1402, Y = 214; c.fillRect(X, Y - 26, 10, 32); c.fillRect(X + 17, Y - 26, 10, 32); c.globalAlpha = 1 - out; mono(c, 'PAUSED', X + 42, Y - 10, { size: 20, color: '#f4f8fa', weight: 700, track: .16 }); mono(c, `LAYER ${Math.round(hp / 100 * LAY)} / ${LAY}`, X + 42, Y + 10, { size: 14, color: '#c8d3d8' }); c.globalAlpha = .7 * (1 - out); ui.ln(c, X + 42, Y + 22, X + 178, Y + 22, 1.2, '#c8d3d8'); ui.ln(c, X + 178, Y + 22, tx - 6, ty - 10, 1.2, '#c8d3d8'); }
  });
  // 扫描线与读数
  if (end > 0) beam(g, Yb, { k: end, red: 1, w: 1.5 });
  g.ink(c => {
    c.globalAlpha = lv * (1 - out);
    ui.ruler(c, { x: 0, y: YL + 7, len: 900, step: 14, major: 10, mid: 5, s: 6, l: 15, off: 40 * dk, w: 1, col: 'rgba(200,216,222,.62)' }); mono(c, `Y ${(1080 - YL).toFixed(1)}`, 26, YL - 14, { size: 14, color: '#dfe8eb' }); mono(c, `SCAN ${['00', '01', '02', '03', '03'][DR.filter(q => q <= t).length]}`, 26, YL + 40, { size: 13, color: '#8d99a1' });
    // 眼部：待渲染区
    if (stuck) { const a = tw(t, DR[2], DR[2] + .12), ex = 620 + (500 - 620) * z, x0 = ex - 142, y0 = mp(268), w = 330, h = mp(V8[3]) - mp(268) - 7; c.globalAlpha = a * (1 - out) * (fr(t, 6) % 5 === 4 ? .55 : 1); c.setLineDash([9, 7]); c.lineDashOffset = -t * 26; c.strokeStyle = '#eaf4f7'; c.lineWidth = 1.6; c.strokeRect(x0, y0, w, h); c.setLineDash([]); ui.corners(c, x0 - 7, y0 - 7, w + 14, h + 14, 16, 2.2, '#f4f8fa'); c.save(); c.fillStyle = '#07090b'; c.globalAlpha *= .72; c.fillRect(x0 - 8, y0 - 35, 146, 24); c.fillRect(x0 + w + 12, y0 - 2, 196, 46); c.restore(); mono(c, 'UNRENDERED', x0, y0 - 18, { size: 14, color: '#f4f8fa', weight: 700, track: .16 }); mono(c, 'TILE 031  WAITING...', x0 + w + 20, y0 + 16, { size: 13, color: '#dfe8eb' }); mono(c, 'RETRY 0' + (t >= DR[3] ? 4 : 3), x0 + w + 20, y0 + 36, { size: 13, color: RED }); }
    // 左上：渲染进度
    c.globalAlpha = lv * (1 - out); const pg = stairs(t, [T0, ...DR.slice(0, 3)], [0, 41.8, 74.6, 93.1, 98.7], .22, E.outCubic) + (t >= DR[3] ? 1.1 * (tw(t, DR[3], DR[3] + .05) - tw(t, DR[3] + .08, DR[3] + .24)) : 0) + (stuck ? .04 * Math.sin(t * 31) : 0), x = 76, y = 84; mono(c, 'RENDER', x, y, { size: 14, color: '#a9b5bc', track: .3 }); serif(c, pg.toFixed(1), x - 4, y + 56, { size: 82, weight: 200, color: '#f4f8fa', track: -.03, sx: .9 }); mono(c, '%', x + 150, y + 82, { size: 22, color: '#e6ebed' });
    c.strokeStyle = '#6b7780'; c.lineWidth = 1; c.strokeRect(x, y + 108, 300, 10); c.fillStyle = '#f4f8fa'; c.fillRect(x + 2, y + 110, 296 * pg / 100, 6); if (stuck) { c.fillStyle = RED; c.fillRect(x + 2 + 296 * pg / 100 + 1, y + 104, 2.5, 18); } if (stuck) { c.save(); c.globalAlpha *= .78; c.fillStyle = '#07090b'; c.fillRect(x - 8, y + 127, 206, 23); c.restore(); } mono(c, stuck ? 'BLOCK 30 / 31   HOLD' : `BLOCK ${String(Math.min(30, Math.floor(pg * .304))).padStart(2, '0')} / 31`, x, y + 142, { size: 13, color: stuck ? '#ff4a58' : '#8d99a1', weight: stuck ? 700 : 400 });
  });
  // 右下：同一句向左上叠出五层
  g.ink(c => {
    c.globalAlpha = 1 - out; const cnt = []; for (let n = 4; n >= 0; n--) { const d = n * .085, sz = 88; lyric(c, t - d, { id: 'i6', from: 5, to: 16, x: 1848 - n * 32, y: 972 - n * 60, size: sz, weight: [900, 600, 400, 400, 200][n], sx: .86, track: -.03, align: 'r', color: ['#f4f8fa', '#9aa7ae', '#5f6c75', '#3c474f', '#262f35'][n], life: n ? .2 : .34, flash: n ? 0 : .045, a: 1 - out }); if (t - d >= T6[5]) cnt.push(n); }
    if (cnt.length) { mono(c, `x${String(cnt.length).padStart(2, '0')}`, 1848, 1046, { size: 15, color: '#f4f8fa', align: 'r', weight: 700 }); mono(c, 'REPEAT  ' + '|'.repeat(cnt.length), 1800, 1046, { size: 13, color: '#8d99a1', align: 'r' }); }
  });
  g.post.zc = [420, YL]; jolt(g, [[T0, 20, .26, 1.5708], ...DR.map((q, i) => [q, [9, 9, 13, 11][i], .2, 1.5708])]); g.post.bloom = .5; g.post.vig = .30 * (1 - out); if (t < T0 + .1) g.flash(T0, .16, .07, '#e6f2f5', 1);
} };

// ---------------------------------------------------------------- 红线：示波器 → 双臂螺旋 → 水晶心外缘（I9 尾 / I10 / I11）
/** P03 的精确剪影外缘（插画像素，自心尖起顺时针） */
const HEARTP = '779,1170 767,1162 756,1152 745,1142 734,1132 724,1122 713,1112 702,1103 691,1093 680,1084 669,1075 658,1065 646,1056 634,1048 623,1039 612,1029 601,1020 590,1011 579,1001 567,992 556,982 545,973 534,963 523,954 513,944 502,934 492,924 482,913 472,902 462,891 453,881 443,870 434,859 425,847 417,835 409,822 402,810 394,798 388,785 381,771 376,758 371,744 367,730 363,716 359,702 356,688 353,674 352,659 352,645 353,630 354,616 356,602 360,587 364,574 369,560 375,547 382,534 389,521 397,509 405,497 414,485 424,475 435,465 446,455 458,447 470,439 482,431 495,424 508,418 522,413 536,409 550,406 564,404 579,403 593,403 608,403 622,406 636,409 650,414 663,420 676,428 688,436 699,444 711,454 721,464 732,474 742,485 751,495 761,506 773,514 787,513 798,503 808,492 818,482 828,471 838,461 848,451 860,441 871,433 884,425 896,418 910,412 923,407 937,403 952,400 966,398 981,398 995,399 1009,401 1024,404 1038,408 1051,413 1064,419 1078,425 1090,433 1102,440 1114,449 1126,458 1137,468 1146,478 1155,490 1164,502 1172,514 1179,526 1185,540 1191,553 1196,567 1200,580 1203,595 1205,609 1207,624 1208,638 1207,652 1206,667 1205,681 1203,696 1200,710 1196,724 1192,738 1188,752 1183,766 1177,779 1171,792 1164,805 1157,818 1150,830 1142,843 1133,854 1125,866 1116,877 1107,889 1097,900 1088,911 1078,922 1068,932 1058,943 1048,953 1038,964 1027,974 1017,984 1006,994 995,1004 985,1013 974,1023 962,1032 951,1041 940,1051 929,1060 917,1069 906,1078 895,1088 884,1097 873,1106 861,1116 851,1125 840,1135 829,1144 817,1154 806,1162 793,1169'.split(' ').map(s => s.split(',').map(Number));
const HTP = HEART, HPIN = [780, 785], HC = [780, 770], HX = HTP.x, HY = HTP.y + (HC[1] - HPIN[1]) * HTP.s;
const heartXY = ([x, y], s = HTP.s) => [HTP.x + (x - HPIN[0]) * s, HTP.y + (y - HPIN[1]) * s];
/** 极坐标半径表：以 HC 为心，角度（画面系，顺时针为正）→ 半径 */
const RHT = (() => { const n = HEARTP.length, A = HEARTP.map(([x, y]) => [Math.atan2(y - HC[1], x - HC[0]), Math.hypot(x - HC[0], y - HC[1])]), N = 720, o = new Float32Array(N); for (let k = 0; k < N; k++) { const a = -Math.PI + (k + .5) / N * TAU; for (let i = 0; i < n; i++) { let a0 = A[i][0], a1 = A[(i + 1) % n][0]; if (a1 - a0 > Math.PI) a0 += TAU; else if (a0 - a1 > Math.PI) a1 += TAU; for (const b of [a, a + TAU]) { const lo = Math.min(a0, a1), hi = Math.max(a0, a1); if (b >= lo && b <= hi) { const q = (b - a0) / (a1 - a0 || 1e-9); o[k] = lerp(A[i][1], A[(i + 1) % n][1], q); } } } } for (let k = 0; k < N; k++) if (!o[k]) o[k] = o[(k + N - 1) % N] || 300; return o; })();
const rh = a => { let k = ((a + Math.PI) / TAU % 1 + 1) % 1 * 720; const i = Math.floor(k), f = k - i; return lerp(RHT[i % 720], RHT[(i + 1) % 720], f) * HTP.s; };
const TC0 = 118.95, TC1 = 119.90, TC2 = 120.11;
/** t 时刻两臂的点列：[[[x,y,s]...], [...]] */
function spiral9(t, dn = 1) {
  const u = clamp((t - TC0) / (TC1 - TC0)), W0 = TAU * 5.1 * Math.pow(u, 1.8) + TAU * .12 * clamp((t - TC1) / .21), Ph = TAU * .92 * Math.pow(u, 2.1) + TAU * .16 * clamp((t - TC1) / .21), k = E.ioCubic(clamp((t - 119.02) / (TC1 - 119.02))), R = lerp(1010, 262, k), m = E.ioCubic(clamp((t - TC1) / (TC2 - TC1))), cx = lerp(960, HX, E.ioCubic(clamp((t - 119.1) / .75))), cy = lerp(540, HY, E.ioCubic(clamp((t - 119.1) / .75))), gm = lerp(1, .80, k), ps = u < .4 ? pulses(t) : [], out = [];
  for (const sg of [1, -1]) { const N = Math.round((380 + 520 * u) * dn), o = []; for (let i = 0; i <= N; i++) { const s = Math.pow(i / N, .82), a = (sg > 0 ? 0 : Math.PI) - Ph - W0 * (1 - s) + (sg > 0 ? 0 : .30 * W0 * (1 - s) * Math.min(1, s * 2.2) * s), base = R * Math.pow(s, gm), ho = lerp(s, 1, Math.pow(m, 1.6)); const r = m > 0 ? lerp(base, rh(a) * ho, Math.min(1, m * 1.25)) : base; let x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (ps.length) { const X = 960 + sg * s * 1010, d = (lineY(X, ps, t) - 540) * Math.pow(clamp(1 - u * 2.6), 2.6); if (d) { x += -Math.sin(a) * d * sg; y += Math.cos(a) * d * sg; } } o.push([x, y, s]); } out.push(o); }
  return { arms: out, m, R, cx, cy, u };
}
/** 画双臂：粗晕 + 细芯；内圈随 m 融进外缘后淡尽；gh 残影层数 */
function drawSpiral(g, S, t, { a = 1, gh = 5 } = {}) {
  const seg = (c, arm, lw, al) => { const n = 48, L_ = arm.length - 1, tip = clamp(S.u / .08) * (1 - S.m); for (let k = 0; k < n; k++) { const i0 = Math.floor(L_ * k / n), i1 = Math.floor(L_ * (k + 1) / n), s = arm[i1][2], q = al * (1 - S.m * (1 - s) * 1.15) * lerp(1, .55 + .45 * s, S.u) * lerp(1, smooth(1, .74, s), tip); if (q <= .01) continue; c.globalAlpha = q; c.lineWidth = lw; c.beginPath(); for (let i = i0; i <= i1; i++) i === i0 ? c.moveTo(arm[i][0], arm[i][1]) : c.lineTo(arm[i][0], arm[i][1]); c.stroke(); } };
  g.ink(c => { c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = RED; for (let n = gh; n >= 1; n--) { const tt = t - n * .016; if (tt < TC0) continue; const q = spiral9(tt, .5); for (const arm_ of q.arms) { const arm = arm_.filter(p => p[2] < lerp(1.1, .84, clamp(q.u / .08) * (1 - q.m))); c.globalAlpha = a * .17 * (1 - n / (gh + 1)); c.lineWidth = 1.3; ui.poly(c, arm); c.stroke(); } } });
  g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = RED; for (const arm of S.arms) seg(c, arm, 12, .24 * a); }, { blur: [0, 24], blend: 'add', gain: 1.3 });
  g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = '#ff2238'; for (const arm of S.arms) seg(c, arm, lerp(4, 3.4, S.u), a); }, { gain: 1.5 });
}
/** 闭合的猩红心形外缘。hot 0..1：下沿被刀光映成炽白；k 描出比例 */
function heartLine(g, { a = 1, hot = 0, s = HTP.s, w = 4.4 } = {}) {
  if (a <= 0) return; const P_ = HEARTP.map(p => heartXY(p, s));
  g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = RED; c.globalAlpha = .26 * a; c.lineWidth = 14; ui.poly(c, P_, true); c.stroke(); }, { blur: [0, 26], blend: 'add', gain: 1.4 });
  g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = '#ff2238'; c.globalAlpha = a; c.lineWidth = w; ui.poly(c, P_, true); c.stroke(); if (hot > .01) { const lo = P_[0][1]; c.strokeStyle = '#ffffff'; for (let i = 0; i < P_.length; i++) { const p = P_[i], q = P_[(i + 1) % P_.length], h = hot * Math.exp(-(lo - (p[1] + q[1]) / 2) / 120); if (h < .03) continue; c.globalAlpha = Math.min(1, h * 1.5) * a; c.lineWidth = w + 2.4 * h; c.beginPath(); c.moveTo(...p); c.lineTo(...q); c.stroke(); } } }, { gain: 1.5 + 1.2 * hot });
}

// ---------------------------------------------------------------- I9 示波器：红丝被拨起
const NA9 = [[117.69, 330], [117.84, 700], [117.99, 1120]], SW9 = [117.86, 118.46, 119.06], EI = .15;
/** 一记波峰：尖顶 + 两侧振铃 + 峰上细波。dx 离峰心距离 */
const spike = (dx, h, w, t, rip, ph) => { const a = Math.abs(dx); return h * (Math.exp(-Math.pow(a / w, 1.25) * 1.55) + .19 * Math.exp(-a / (w * 3.6)) * Math.cos(a / (w * .42) + ph) * (1 - Math.exp(-a / (w * .8))) + rip * .10 * Math.sin(dx * .55 + t * 60) * Math.exp(-a / (w * .7))); };
/** 第 i 音第 n 层回声的状态 */
function pulse(i, n, t) {
  const t0 = NA9[i][0] + n * EI, dt = t - t0; if (dt < 0) return null; const H0 = [286, 232, 322][i] * Math.pow(.73, n), amp = spring(dt, 7.2, 22), age = Math.exp(-Math.max(0, dt - .5) * (n ? .50 : .20)), sink = 1 - tw(t, 118.95 + .012 * n, 119.13, E.ioCubic), lo = .84 + .26 * loud(t);
  return { x: NA9[i][1] + n * (104 - n * 5), h: Math.min(352, H0 * amp * age * lo) * sink, w: 42 - n * 2.2, a: Math.pow(.74, n) * sink, dt, n, i, amp };
}
/** 该帧全部波峰 */
const pulses = t => { const o = []; for (let i = 0; i < 3; i++) for (let n = 0; n < 6; n++) { const p = pulse(i, n, t); if (p) o.push(p); } return o; };
const trem = (x, t) => { let k = 0; for (const s of SW9) k = Math.max(k, kick(t, s, .42, 1.6)); return Math.sin(x * .0327 * 3) * Math.sin(t * 96) * 6.5 * k + n1(x * .9 + fr(t, 50) * 7, 3) * (.7 + 1.5 * k); };
/** 冷白斜扫光的前沿 x（t 时刻），以及画面点是否正被扫亮 */
const sweepX = (t, s) => lerp(-500, 2500, E.lin(inv(s, s + .30, t)));
const sweepK = (x, y, t) => { let m = 0; for (const s of SW9) { const dt = t - s; if (dt < 0 || dt > .62) continue; const X = sweepX(t, s) - (y - 540) * .36, d = X - x; if (d > 0) m = Math.max(m, Math.exp(-d / 330)); } return m; };
const lineY = (x, ps, t) => { let y = 0; for (const p of ps) if (Math.abs(x - p.x) < p.w * 11) y += spike(x - p.x, p.h, p.w, t, .5 + loud(t), 0) * (p.n === 0 ? 1 : 0); return 540 - y + trem(x, t); };
/** 被扫亮的段：炽白芯 */
const strokeHot = (c, pts, w, a, t) => { let on = false; c.beginPath(); for (let i = 0; i < pts.length; i++) { const k = sweepK(pts[i][0], pts[i][1], t); if (k > .12) { on ? c.lineTo(pts[i][0], pts[i][1]) : c.moveTo(pts[i][0], pts[i][1]); on = true; } else on = false; } c.lineWidth = w; c.globalAlpha = a; c.stroke(); };
const NCOL = ['#f4f8fa', '#b9c4ca', '#98a4ab', '#77838b', '#56616a', '#3f4a52'], NWT = [900, 600, 400, 400, 200, 200];
/** 骑在线上的「na」：起卷后随线被一路卷进涡心。S=null 时线是平的 */
function riders(c, t, ps, S) {
  const pull = tw(t, 119.06, 119.70, E.inQuad), fade = 1 - tw(t, 119.30, 119.70, E.ioCubic);
  for (const p of [...ps].sort((a, b) => b.n - a.n)) {
    const e = p.n === 0, sz = (e ? 150 : 104 * Math.pow(.80, p.n)) * lerp(1, .30, pull), sg = p.x < 960 ? -1 : 1, off = e ? sz * .58 : p.h + sz * .46; let X, Y, ro = 0;
    if (!S) { X = p.x; Y = e ? 540 - p.h * 1.02 + trem(p.x, t) : 540; Y = Math.max(88, Y - off); }
    else { const arm = S.arms[sg > 0 ? 0 : 1], s = Math.min(.97, Math.abs(p.x - 960) / 1010) * (1 - .86 * pull), j = Math.max(1, Math.min(arm.length - 2, arm.findIndex(q => q[2] >= s))), A = arm[Math.max(0, j - 4)], B = arm[Math.min(arm.length - 1, j + 4)]; ro = Math.atan2((B[1] - A[1]) * sg, (B[0] - A[0]) * sg); X = arm[j][0] + Math.sin(ro) * off; Y = arm[j][1] - Math.cos(ro) * off; const f = tw(t, 118.95, 119.04); ro *= f; }
    const a = (e ? 1 : .78 * p.a / Math.max(.05, 1 - tw(t, 118.95 + .012 * p.n, 119.13, E.ioCubic)) * (S ? 1 - tw(t, 119.0, 119.36) : 1)) * fade, hot = sweepK(X, Y, t); if (a <= .01) continue; const w = sz * 1.36, hh = sz * .98;
    c.save(); c.translate(X, Y); if (ro) c.rotate(ro); c.globalAlpha = Math.min(1, a); if (e && p.dt < .05) { c.fillStyle = WH; c.fillRect(-w / 2, -hh / 2, w, hh); c.fillStyle = '#000'; } else c.fillStyle = e ? WH : hot > .2 ? '#fff' : NCOL[p.n]; c.font = font(sz, NWT[p.n]); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('na', 0, sz * .25);
    if (e && p.dt < .5) { c.strokeStyle = WH; c.globalAlpha = a * (1 - (p.dt / .5) ** 2); frame(c, 0, 0, w, hh, p.dt < .05 ? 0 : E.outCubic(p.dt / .5), 2.4); } c.restore();
  }
}
const I9 = { id: 'I9', t0: 117.56, t1: 119.36, art: [], render(g, t) {
  g.fill('#000000'); const curl = t >= 118.95, ps = pulses(t), scA = tw(t, 117.60, 117.9) * (1 - tw(t, 119.04, 119.34)), sk = SW9.reduce((m, s) => Math.max(m, kick(t, s, .34, 2)), 0), base = curl ? spiral9(t) : null, plain = t < NA9[0][0];
  // 屏面：极淡刻度网格；基线以下是一块熄着的黑玻璃
  g.gen('uniform vec4 uA; void main(){vec2 p=P-vec2(960.,540.);vec2 q=abs(fract(p/120.+.5)-.5)*120.;float g1=1.-S(.5,1.3,min(q.x,q.y));vec2 t2=abs(fract(p/24.+.5)-.5)*24.;float ax=(1.-S(.5,1.3,t2.x))*step(abs(p.y),6.)+(1.-S(.5,1.3,t2.y))*step(abs(p.x),6.);float dv=S(1240.,260.,length(p*vec2(1.,1.35)));float lo=step(0.,p.y);vec3 c=vec3(.28,.34,.37)*(g1*mix(.27,.13,lo)+ax*.50)*dv;c+=vec3(.060,.008,.014)*exp(-abs(p.y)/mix(150.,240.,lo))*.8;c+=vec3(.013,.016,.018)*lo*exp(-p.y/300.);o=vec4(c*uA.x,0.);}', { uA: [scA, 0, 0, 0] }, 'add', 'i9.grid');
  // 斜扫光：前沿锐利，后拖一片薄光
  for (const s of SW9) { const dt = t - s; if (dt < 0 || dt > .42) continue; g.gen('uniform vec4 uS; void main(){float X=uS.x-(P.y-540.)*.36;float d=X-P.x;float e=S(-1.2,.6,d);float dd=max(d,0.);float b=e*(exp(-dd/3.5)*1.25+exp(-dd/34.)*.30+exp(-dd/170.)*.13+exp(-dd/620.)*.075);float n=.8+.35*vn(vec2(P.x*.01,P.y*.5));b*=mix(1.,uS.z,step(540.,P.y));o=vec4(vec3(.80,.94,1.)*b*n*uS.y,0.);}', { uS: [sweepX(t, s), 1 - Math.pow(dt / .42, 3), lerp(.45, 1, tw(t, 118.96, 119.10)), 0] }, 'add', 'i9.sweep'); }
  const curve = fn => { const o = []; for (let x = -20; x <= 1940; x += 4) o.push([x, fn(x)]); return o; };
  const rt = g.toTex(() => {
    // 余波：同一基线，向右一层层更矮更淡
    g.ink(c => { c.lineJoin = 'round'; const f = base ? 1 - tw(t, 118.98, 119.16) : 1; for (const p of ps) { if (p.n === 0 || p.h < 2) continue; const o = []; for (let x = p.x - p.w * 7; x <= p.x + p.w * 7; x += 4) o.push([x, 540 - spike(x - p.x, p.h, p.w, t, .3, 0) + trem(x, t) * .5]); c.strokeStyle = RED; c.globalAlpha = Math.min(1, 1.05 * p.a) * f; c.lineWidth = Math.max(1.2, 2.9 - p.n * .30); ui.poly(c, o); c.stroke(); c.strokeStyle = '#fff4f3'; strokeHot(c, o, 2.4, .9 * Math.sqrt(p.a) * f, t); } }, { gain: 1.2 });
    if (!base) {
      // 拨起时主线拖出的红丝残影
      if (ps.some(p => p.n === 0 && p.dt < .26)) g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = RED; for (let n = 5; n >= 1; n--) { const tt = t - n * .017, q = pulses(tt); c.globalAlpha = .30 * (1 - n / 6.5); c.lineWidth = 1.3; ui.poly(c, curve(x => lineY(x, q, tt))); c.stroke(); } });
      const main = curve(x => lineY(x, ps, t)); if (plain) beam(g, 540, { k: 1, red: 1, w: 1.5 }); else { g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = RED; c.lineWidth = 11; c.globalAlpha = .24; ui.poly(c, main); c.stroke(); }, { blur: [0, 28], blend: 'add', gain: 1.4 }); g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = '#ff2238'; c.lineWidth = 4; ui.poly(c, main); c.stroke(); c.strokeStyle = '#fff6f5'; strokeHot(c, main, 4.2, 1, t); }, { gain: 1.55 }); }
    } else { drawSpiral(g, base, t, { a: 1 }); if (t < 119.36) g.ink(c => { c.lineJoin = 'round'; c.strokeStyle = '#fff6f5'; const lim = lerp(1.1, .82, clamp(base.u / .08)); for (const arm of base.arms) strokeHot(c, arm.filter(p => p[2] < lim), 4.2, 1, t); }, { gain: 1.5 }); }
    g.ink(c => riders(c, t, ps, base), { gain: 1.05 });
  });
  // 黑玻璃里的倒影：越深越糊、越淡；起卷时熄掉
  const rf = plain ? 0 : tw(t, 117.69, 117.80) * (1 - tw(t, 118.97, 119.12));
  if (rf > 0) g.tex(rt.texture, { quad: [[0, 1080], [1920, 1080], [1920, 0], [0, 0]], a: rf, blend: 'add', blur: [0, 15], u: { uT9: t }, uv: 'float dy=max(scr.y-540.,0.);uv.x+=(vn(vec2(scr.y*.085,uT9*1.7))-.5)*.0052*S(0.,240.,dy)+(h21(vec2(floor(scr.y/3.),5.))-.5)*.0011*S(20.,300.,dy);', fx: 'c*=.42*exp(-dy/230.)*step(543.,scr.y)*(.80+.20*step(.5,fract(scr.y/4.)));a=0.;' });
  g.tex(rt.texture); g.free(rt);
  g.ink(c => { c.globalAlpha = scA; const lay = Math.max(0, ...ps.map(p => p.n)) + (ps.length ? 1 : 0), n = SW9.filter(s => s <= t).length; mono(c, 'CH 02   AC', 76, 88, { size: 14, color: '#a9b5bc', track: .2 }); mono(c, `ECHO  ${String(lay).padStart(2, '0')}`, 76, 112, { size: 14, color: '#8d99a1' }); mono(c, '150 ms / DIV', 76, 136, { size: 13, color: '#6b7780' }); mono(c, `SWEEP  ${n} / 3`, 1844, 1000, { size: 14, color: '#a9b5bc', align: 'r' }); mono(c, `${(loud(t) * 1.2).toFixed(2)} Vpp`, 1844, 976, { size: 13, color: '#6b7780', align: 'r' }); for (let i = 0; i < 3; i++) { c.fillStyle = i < n ? '#f4f8fa' : '#2a3238'; c.fillRect(1844 - (3 - i) * 22, 1016, 16, 3); } });
  g.shake(SW9.map(s => [s, 7, .16, 1.5708])); g.post.vig = .12; g.post.bloom = .62; g.post.grain = .035; g.post.exp = 1 + .04 * sk;
} };
// ---------------------------------------------------------------- I10 红线收成心形；「NO」自右向左挥空
const T8 = L('i8'), AC = [960, 30], RB = 671, TSW = 120.24, TIP = heartXY(HEARTP[0]);
const D2R = Math.PI / 180, NO0 = 45, NO1 = 142;
/** NO 的角度（度，90=正下方）：右侧出字 → 往回蓄 → 挥过心尖 → 左侧上扬缓停 */
const noA = t => { if (t < 120.17) return NO0; const b = NO0 - 8 * tw(t, 120.17, TSW, E.outCubic); if (t < TSW) return b; const a = clamp((t - TSW) / .32), e = 1 - Math.pow(1 - Math.pow(a, 1.35), 5.5); return lerp(b, NO1, e * .975 + .025 * tw(t, TSW + .2, TSW + .8)); };
const PASS = 120.306;   // 擦过心尖的一瞬
/** 唱词弧：を空振った爱の中で 九字托在心下 */
const ARC8 = [...'を空振った爱の中で'].map((c, i) => { const k = [1, 1, 1.12, .92, 1, 1.42, .92, 1, 1][i]; return { c, i, k }; });
{ const R = 858, size = 106, OFF = -3.6 * D2R; const w = ARC8.map(q => q.k * size * 1.04), tot = w.reduce((a, b) => a + b, 0); let p = 0; ARC8.forEach((q, i) => { const a = Math.PI / 2 + OFF + (tot / 2 - p - w[i] / 2) / R; p += w[i]; q.a = a; q.x = AC[0] + Math.cos(a) * R; q.y = AC[1] + Math.sin(a) * R; q.w = q.h = size * q.k; q.rot = a - Math.PI / 2; q.size = size; }); }
function drawNO(c, t, { a = 1 } = {}) {
  const sz = 326, R = RB + 130; const one = (ang, al, col, mode) => { c.save(); c.translate(AC[0] + Math.cos(ang * D2R) * R, AC[1] + Math.sin(ang * D2R) * R); c.rotate((ang - 90) * D2R * .40); c.globalAlpha = al * a; c.fillStyle = c.strokeStyle = col; [['N', -126, 120.11], ['O', 130, 120.17]].forEach(([ch, dx, t0]) => { const dt = t - t0; if (dt < -.06) return; c.save(); c.translate(dx, 0); const w = 247, h = 256; if (dt < 0) { frame(c, 0, 0, w * 1.25, h * 1.25, 0, 3); } else if (dt < .045 && mode) { c.fillRect(-w / 2, -h / 2, w, h); c.globalCompositeOperation = 'destination-out'; glyph(c, ch, sz, { weight: 900, sx: .96 }); c.globalCompositeOperation = 'source-over'; } else { glyph(c, ch, sz, { weight: 900, sx: .96 }); if (mode && dt < .30) { c.globalAlpha = al * a * (1 - (dt / .3) ** 2); frame(c, 0, 0, w, h, E.outCubic(dt / .3), 3); } } c.restore(); }); c.restore(); };
  if (t > TSW) for (let n = 8; n >= 1; n--) { const tt = t - n * .0165, A0 = noA(Math.max(tt, TSW)), A1 = noA(t); if (Math.abs(A1 - A0) < .6) continue; one(A0, .34 * (1 - n / 9.2), ['#c9d3d8', '#aeb9bf', '#8b979e', '#69757d', '#59646b', '#4b565e', '#434e56', '#3a444c'][n - 1], 0); }
  one(noA(t), 1, WH, 1);
}
/** 心尖左侧的间隙标尺：只差一线 */
function gapMarks(c, t) {
  const gp = tw(t, PASS + .03, PASS + .17, E.outExpo), a = 1 - tw(t, 120.52, 120.70); if (gp <= 0 || a <= 0) return; const y0 = TIP[1] + 1, y1 = AC[1] + RB, x = TIP[0] - 74;
  c.save(); c.globalAlpha = a; c.strokeStyle = '#eaf2f4'; ui.ln(c, x + 62, y0, x + 62 - 178 * gp, y0, 1.4); ui.ln(c, x + 62, y1, x + 62 - 178 * gp, y1, 1.4); ui.ln(c, x - 40, y0 - 40 * gp, x - 40, y0, 1.4); ui.ln(c, x - 40, y1, x - 40, y1 + 40 * gp, 1.4); c.fillStyle = '#eaf2f4'; for (const [y, s] of [[y0, -1], [y1, 1]]) { c.beginPath(); c.moveTo(x - 40, y); c.lineTo(x - 45, y + 11 * s); c.lineTo(x - 35, y + 11 * s); c.fill(); }
  mono(c, 'GAP  0.8 mm', x - 128, y0 - 6, { size: 16, color: '#f4f8fa', align: 'r', weight: 700, a: gp * a }); mono(c, 'NO CONTACT', x - 128, y1 + 10, { size: 14, color: '#a9b5bc', align: 'r', a: gp * a }); c.restore();
}
const I10 = { id: 'I10', t0: 119.36, t1: 120.56, art: ['P03'], render(g, t) {
  g.fill('#000000'); const S = spiral9(Math.min(t, TC2)), closed = t >= TC2 - 1e-4, hot = kick(t, PASS, .26, 2), z = 1 + .022 * tw(t, TC2, 120.56, E.outCubic), coil = tw(t, 119.36, TC1) * (1 - tw(t, TC2, TC2 + .12));
  g.gen('uniform vec4 uC,uB; void main(){vec2 d=P-uC.xy;float l=length(d*vec2(1.,1.1))/720.;float n=fbm(P*.003);vec3 c=(vec3(.052,.010,.016)*exp(-l*l*2.6)*uC.z+vec3(.018,.023,.027)*exp(-l*1.6)*uC.w)*(.6+.8*n);float r=length(d);c+=vec3(.42,.020,.050)*exp(-r*r/(uB.y*uB.y))*uB.x*(.55+.45*n);o=vec4(c,0.);}', { uC: [HX, HY, .35 + .65 * tw(t, 119.6, 120.1), tw(t, 119.36, 119.7)], uB: [.50 * coil, S.R * .80, 0, 0] }, 'add', 'i10.bg');
  // 心内一缕极淡暖粉
  const pk = tw(t, 119.98, 120.2) * (.80 + .25 * hot); if (pk > 0) g.art('P03', { pin: HPIN, x: HTP.x, y: HTP.y, s: HTP.s, fill: '#ff8fa6', a: .15 * pk, blend: 'add', u: { uH: [HX, HY] }, fx: 'float hd=length((scr-uH)*vec2(1.,.95))/250.;a*=(.35+.9*exp(-hd*hd*2.4))*(.75+.5*fbm(scr*.012+uT*.1));' });
  if (!closed) { drawSpiral(g, S, t, { a: 1, gh: 6 }); if (t < 119.72) g.ink(c => riders(c, t, pulses(t), S)); } else heartLine(g, { hot, w: 4.4 + 2.6 * kick(t, TC2, .2) });
  if (closed && t < TC2 + .18) { const q = (t - TC2) / .18; for (const [k, a] of [[.12, .45], [.22, .22]]) heartLine(g, { s: HTP.s * (1 + k * E.outCubic(q)), a: a * (1 - q), w: 1.6 }); }
  // 朝心一侧锐利炽白的刀光弧
  if (t >= TSW) { const h = noA(t) + 12.5, tail = lerp(NO0 - 14, noA(t) - 4, tw(t, TSW + .07, TSW + .30, E.ioCubic)), k = 1 - tw(t, TSW + .14, TSW + .31, E.lin); if (k > 0) g.gen(`uniform vec4 uC,uA; void main(){vec2 d=P-uC.xy;float r=length(d),a=degrees(atan(d.y,d.x));float u=(a-uA.x)/max(uA.y-uA.x,.01);float e=r-uC.z;float in_=S(0.,.12,u)*S(1.,.985,u);float fat=1.+uC.w*pow(sat(u),1.6)*S(1.,.90,u);float ee=max(e,0.);float edge=S(-1.1,.7,e)*(exp(-ee/3.4)*1.7+exp(-ee/fat)*.66);float st=vn(vec2(a*.35+7.,e*.30))*vn(vec2(a*1.1,e*.9+30.));float sk=S(-1.,2.,e)*exp(-ee/(fat*3.2))*pow(st,1.6)*2.4;float inner=exp(min(e,0.)/16.)*step(e,0.)*.22;vec3 c=vec3(1.,1.02,1.03)*edge+vec3(.66,.80,.87)*(sk+inner);o=vec4(c*in_*uA.z*(.25+.75*u),0.);}`, { uC: [AC[0], AC[1], RB, 60], uA: [tail, h, k * 1.35, 0] }, 'add', 'i10.blade'); }
  g.ink(c => drawNO(c, t), { gain: 1.04 });
  // 一线之隔：擦过瞬间迸出的冷白微光
  if (hot > 0) g.gen('uniform vec4 uC; void main(){vec2 d=P-uC.xy;float l=length(d*vec2(.55,1.));float an=atan(d.y,d.x);float ray=pow(vn(vec2(an*9.,3.)),5.)*exp(-l/90.)*2.2;o=vec4(vec3(.88,.97,1.)*(exp(-l/14.)*1.2+exp(-l/80.)*.28+ray+exp(-abs(d.y)/2.)*exp(-abs(d.x)/210.)*.9)*uC.z,0.);}', { uC: [TIP[0], TIP[1] + 8, hot * 1.25, 0] }, 'add', 'i10.kiss');
  g.ink(c => { gapMarks(c, t); lyricArc(c, t, 0, 2); });
  g.shake([[PASS, 13, .20, 0]]); g.post.bloom = .62; g.post.vig = .12; g.post.grain = .035; g.post.zc = CORE11; g.post.zoom = z;
} };
/** 弧上唱词：细方框出字 */
function lyricArc(c, t, a, b, { al = 1, col = WH } = {}) { for (const q of ARC8.slice(a, b)) lyric(c, t, { chars: [q.c], times: [T8[q.i + 2]], cells: [{ c: q.c, i: 0, k: q.k, x: q.x, y: q.y, w: q.w, h: q.h }], size: q.size, weight: 900, color: col, a: al, life: .32, flash: .045, per: () => ({ rot: q.rot }) }); }

// ---------------------------------------------------------------- I11 倒吸拼回一颗冷掉的心
const TB11 = [T8[4], T8[5], T8[6], T8[7]], TS = 121.46, TW = 122.36, CORE11 = heartXY([806, 738]);
/** 与 crystals(swirl) 同一条旋涡：q 0=光核 → 1=左下画外 */
const vort = (q, off = 0) => { const a = -.16 + 2.72 * q, r = 26 + 170 * (1 - Math.exp(-q * 7)) + (1120 + off * 420) * Math.pow(q, 1.3); return [CORE11[0] + Math.cos(a) * r, CORE11[1] + Math.sin(a) * r * .82]; };
/** 每一拍之前成批倒飞的晶片：[时长, 片数, 种子, 收口比例, 个头] */
const BAT = [[.20, 26, 3, 1, 1], [.30, 20, 9, .62, 1.15], [.30, 22, 14, .5, 1.1], [.46, 34, 21, .42, 1.2]];
/** 裂痕与块缝的刻线：从 P04/P05 里提出高频，暗缝 + 冷亮边 */
const ENGRAVE = 'vec4 lo4=textureLod(tMap,uv,4.2);vec3 r0=t.rgb/max(t.a,.02),b0=lo4.rgb/max(lo4.a,.05);float dl=luma(r0)-luma(b0);a*=S(uE.x,uE.x+.13,abs(dl))*S(.55,.95,lo4.a);c=dl>0.?uHi:vec3(.010,.014,.018);';
const I11 = { id: 'I11', t0: 120.56, t1: 122.66, art: ['P03', 'P04', 'P05', 'P06'], render(g, t) {
  let n = 0; for (let i = 1; i < 4; i++) if (t >= TB11[i] - 1e-4) n = i; const nx = TB11.find(q => q > t + 1e-4), sk = nx ? suck(t, nx, .13, 2.2) : 0, dead = t >= TS - 1e-4;
  const td = Math.min(t, TS), z = stairs(td, TB11, [1.022, 1.036, 1.052, 1.070, 1.098], .20, E.outQuint) + .010 * inv(120.56, TS, td), cold = dead ? 1 : [0, .34, .62, .84][n];
  const Hz = { x: CORE11[0] + (HTP.x - CORE11[0]) * z, y: CORE11[1] + (HTP.y - CORE11[1]) * z, s: HTP.s * z };
  g.fill('#000000');
  g.gen('uniform vec4 uC,uK; void main(){vec2 d=P-uC.xy;float l=length(d*vec2(1.,1.12))/uC.z;float nn=fbm(P*.0034+4.);vec3 a=mix(vec3(.17,.044,.062),vec3(.030,.040,.047),uK.x);vec3 c=a*exp(-l*l*2.3)*(.55+.9*nn)*uC.w;vec2 q=P-vec2(uC.x-330.,-140.);float an=abs(q.x-.62*q.y)/(26.+q.y*.36);float dn=.72+.56*vn(P*.012)*vn(P*.031+9.);c+=vec3(.105,.140,.160)*exp(-an*an*1.7)*exp(-q.y/520.)*uK.y*dn;o=vec4(c,0.);}', { uC: [CORE11[0], CORE11[1], 760, dead ? .60 : [1.0, .72, .50, .40][n]], uK: [cold, dead ? 1 : 0, 0, 0] }, 'add', 'i11.bg');
  const world = fn => g.cam2({ cx: CORE11[0], cy: CORE11[1], z }, fn);
  // 旋涡轨迹线
  world(() => g.ink(c => { c.strokeStyle = dead ? '#8b979e' : '#ffb3c2'; for (const [o, al, w] of [[0, .62, 1.6], [.10, .24, 1], [-.10, .20, 1], [.22, .10, 1]]) { c.lineWidth = w; c.globalAlpha = al * (dead ? .42 : .9); c.beginPath(); for (let i = 4; i <= 110; i++) { const [x, y] = vort(i / 110, o); i > 4 ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); } if (!dead) for (let i = 0; i < 26; i++) { const q = 1 - ((h1(i * 3.1) + (t - 120.56) * .62) % 1), [x, y] = vort(q, (h1(i + 40) - .5) * .34); c.globalAlpha = .6 * Math.sin(Math.PI * q); ui.dot(c, x, y, .8 + 1.3 * h1(i + 9), '#ffd3dc'); } }));
  // 心：四帧逆序，逐级去色压暗、粉光一档档枯萎；拍前光核倒缩、拍上断灭
  const lvl = [1, .62, .40, .22][n] * (1 - .85 * sk);
  if (n === 0) heart(g, { ...Hz, id: 'P06', s: Hz.s * lerp(1, .80, Math.pow(inv(TB11[0] - .02, TB11[1], t), 1.7)), exp: 1 + .10 * sk, halo: 1.3 * lvl, seam: lvl });
  else if (n === 1) heart(g, { ...Hz, id: 'P05', s: Hz.s * (1 - .014 * sk), exp: 1.0, cold: .30, halo: .8 * lvl, seam: 1.5 * lvl, dim: .10 });
  else if (n === 2) heart(g, { ...Hz, id: 'P04', s: Hz.s * (1 - .010 * sk), exp: 1.0, cold: .62, halo: .45 * lvl, seam: 1.4 * lvl, dim: .26 });
  else {
    const K = dead ? { cold: 1, exp: .80, dim: 0, art: { con: 1.46, gam: .84, rim: { c: [.70, .88, .97], w: 8, k: 1.0, dir: [-.55, -1] }, grad: { p: [790, 210, 1150, 660], a: [1.16, 1.18, 1.2], b: [.30, .335, .37], k: 1 } } } : { cold: .84, exp: .90, dim: .20, art: { con: 1.22 } };
    heart(g, { ...Hz, id: 'P03', halo: dead ? 0 : .25 * lvl, ...K });
    const E_ = { pin: HPIN, ...Hz, sharp: 0, u: { uE: [.10, 0], uHi: dead ? [.80, .92, .98] : [.95, .80, .84] } };
    g.art('P05', { ...E_, a: dead ? .52 : .46, fx: ENGRAVE }); g.art('P04', { ...E_, a: dead ? .62 : .5, u: { ...E_.u, uE: [.12, 0] }, fx: ENGRAVE });
    if (!dead) g.art('P03', { pin: HPIN, ...Hz, blend: 'add', sat: 1.2, exp: .95, mul: [1, .50, .60], a: .50 * lerp(1, .5, inv(TB11[3], TS, t)), u: { uH: [CORE11[0] - 6, CORE11[1] + 118] }, fx: 'float hd=length((scr-uH)*vec2(1.,.78))/74.;a*=exp(-hd*hd);' });
  }
  if (!dead && n < 3) { const r = 40 + 150 * lvl; g.gen('uniform vec4 uC; void main(){float l=length(P-uC.xy);float r=uC.z;o=vec4((vec3(1.,.66,.72)*exp(-l*l/(r*r*.35))*.50+vec3(1.,.36,.48)*exp(-l/(r*1.5))*.20)*uC.w,0.);}', { uC: [CORE11[0], CORE11[1], r, lvl * [1, .55, .4][n]] }, 'add', 'i11.core'); }
  // 红线轮廓：到切 P05 时淡尽
  world(() => heartLine(g, { a: 1 - tw(t, 120.62, TB11[1], E.inQuad), w: 4.4 }));
  // 成批半透明晶片沿旋涡倒飞、恰在拍上没入
  if (!dead) TB11.forEach((T, b) => { const [D, m, seed, sh, size] = BAT[b], u = inv(T - D, T, t); if (t >= T || t < T - D) return; const k = (b === 0 ? .50 : 1) * (1 - Math.pow(u, b === 3 ? 2.2 : 1.7)); crystals(g, { mode: 'swirl', k, ...Hz, s: Hz.s * sh, size: size / sh * .92, n: m, seed, cold: [0, .1, .35, .6][b], lit: [1.15, 1.1, 1, .95][b], a: clamp(u * 7), near: .7, dof: b === 3 ? 12 : 0 }); });
  // 唱词
  world(() => g.ink(c => {
    const no = 1 - tw(t, 120.56, 120.90); if (no > 0) { c.save(); drawNO(c, t, { a: no }); c.restore(); } gapMarks(c, t);
    lyricArc(c, t, 0, 2, { col: dead ? '#87939b' : lerpCol('#f4f8fa', '#b9c4ca', cold) });
    for (const q of ARC8.slice(2, 6)) { const T = T8[q.i + 2], dt = t - T; if (dt < -.15) continue; // 沿轨迹被吸进落位，拖两道残影
      const pos = d => { const k = clamp((d + .15) / .15), e = Math.pow(1 - k, 1.7), a = q.a + e * .46, R = Math.hypot(q.x - AC[0], q.y - AC[1]) * (1 + .44 * Math.pow(e, .72)); return [AC[0] + Math.cos(a) * R, AC[1] + Math.sin(a) * R, a - Math.PI / 2, k]; };
      for (const [o, a_] of [[.034, .30], [.017, .55], [0, 1]]) { if (o && dt > .05) continue; const [x, y, ro, k] = pos(dt - o); c.save(); c.translate(x, y); c.rotate(ro); c.globalAlpha = a_ * clamp(k * 1.6); c.fillStyle = dead ? '#87939b' : o ? '#c98f9b' : lerpCol('#f4f8fa', '#b9c4ca', cold); if (dt >= 0 && dt < .04 && !o) { c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); c.globalCompositeOperation = 'destination-out'; } glyph(c, q.c, q.size * q.k, { weight: 900 }); c.globalCompositeOperation = 'source-over'; if (!o && dt >= 0 && dt < .32) { c.strokeStyle = WH; c.globalAlpha = 1 - (dt / .32) ** 2; frame(c, 0, 0, q.w, q.h, E.outCubic(dt / .32), 2.2); } c.restore(); } }
    lyricArc(c, t, 6, 9, { col: '#c8d3d8' });
  }));
  // 右下：倒放计数
  g.ink(c => { const k = tw(t, 120.6, 120.75), x = 1844, y = 1000; c.globalAlpha = .9 * k; const f = dead ? 0 : Math.max(0, Math.round((TS - t) * 60)); mono(c, dead ? 'STATE  COLD' : 'REVERSE', x, y - 26, { size: 14, color: dead ? '#a9b5bc' : '#f0b9c4', align: 'r', track: .2 }); mono(c, dead ? '000' : '-' + String(f).padStart(3, '0'), x, y + 4, { size: 26, color: dead ? '#c8d3d8' : '#f4f8fa', align: 'r', weight: 700 }); for (let i = 0; i < 4; i++) { c.fillStyle = i <= n && t >= TB11[0] ? (dead ? '#5a666e' : '#ff8fa6') : '#1e2429'; c.fillRect(x - (4 - i) * 24, y + 18, 18, 3); } });
  // 倒着的震：拍前涌起，拍上戛然而止
  if (sk > 0) { const A = [7, 8, 9, 13][Math.min(3, n + (t < TB11[0] ? 0 : 1))] * sk; g.post.x += n1(t * 48, 1) * A; g.post.y += n1(t * 48, 2) * A; }
  if (dead) g.flash(TS, .26, .13, '#dfe9ee', 2.6); g.post.bloom = dead ? .22 : .55; g.post.vig = .16; g.post.grain = dead ? .03 : .04; if (dead) g.post.grainT = 11;
  // 竖向像素拉伸：按列错时块化、下坠、抹空
  if (t >= TW) g.pass(`uniform vec4 uK; void main(){float u=uK.x;float cw=mix(4.,26.,h11(floor(P.x/120.)));float c=floor(P.x/cw);float h=h11(c*1.37+3.),h_=h11(floor(P.x/210.)+9.);float st=.40*(h*.62+h_*.38);float p=sat((u-st)/.58);
    float bl=mix(1.,30.,S(0.,.20,p));float x=(floor(P.x/cw)+.5)*cw;x=mix(P.x,x,step(.02,p));float head=mix(1110.,150.+430.*h11(c*3.1+1.),pow(sat(p*2.1),1.2));float tail=mix(-40.,1140.,pow(sat((p-.36)/.62),1.7));float y=P.y;y=mix(y,(floor(y/bl)+.5)*bl,step(.02,p));float hit_=step(head,P.y);y=mix(y,head,hit_);
    vec3 col=src(vec2(x,clamp(y,2.,1078.))).rgb;float drip=S(0.,60.,P.y-head);col*=1.+hit_*(.55+.5*h)*(1.-S(.75,1.,p));col*=mix(1.,.78+.22*step(.5,fract(P.y/(bl*.5+1.)+h)),hit_*drip);col*=step(tail,P.y);col+=vec3(.55,.72,.80)*S(5.,0.,abs(P.y-tail))*step(.36,p)*step(p,.985)*S(.10,.30,luma(col))*.8;o=vec4(col,1.);}`, { uK: [inv(TW, 122.643, t), 0, 0, 0] }, 'i11.wipe');
  if (t >= 122.643) g.fill('#000000');
} };
function lerpCol(a, b, k) { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], k) * 255)).join(',')})`; }
export default [I1, I2, I3, I4, I5, I6, I7, I8, I9, I10, I11];
