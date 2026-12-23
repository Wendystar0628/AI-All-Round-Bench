/**
 * 扫频爬升的版面件（J2–J6）：对数扫频标尺 / 啁啾波 / 大读数、心外蓝图线框、分格印版、画心那道锯齿缝。
 *   freq(t) → {k,hz}                      扫频进度与频率（全段一条曲线）
 *   chirp(c,t,o) strip(c,t,o)             右侧大标尺；底部窄扫频条 + 格数读数
 *   cell(g,id,rect,frame,o)               一块印版：rect=[x0,y0,x1,y1] 裁口，frame={p:[插画px],at:[画面px],s}，mode 'line'|'dot'|'neg'|'art'（art=本身就是黑线稿）
 *   heartWire(c,o)                        剖面碎心线框：k 自上而下描出，split 沿锯齿劈开，red 转红
 *   SEAM crack(g,o)                       画心锯齿缝：J5 末折成的细线与 J6 的裂缝用同一组折点
 */
import { C, hex } from '../core/gfx.js';
import { clamp, lerp, E, h2 } from '../core/time.js';
import { mono, serif } from '../core/type.js';
import { crackX } from './heartcell.js';
import { ln, dot, reg, corners } from './ui.js';

// ---------- 扫频 ----------
export const SW = { t0: 127.462, t1: 130.55, f0: 55, f1: 20000 };
export const freq = t => { const k = clamp((t - SW.t0) / (SW.t1 - SW.t0)); return { k, hz: SW.f0 * Math.pow(SW.f1 / SW.f0, k) }; };
const LGA = Math.log(20), LGB = Math.log(24000), lx = hz => (Math.log(hz) - LGA) / (LGB - LGA);
const FT = []; for (const d of [10, 100, 1000, 10000]) for (let i = 1; i < 10; i++) { const v = d * i; if (v >= 20 && v <= 24000) FT.push([v, i === 1 || i === 2 || i === 5]); }
const flab = v => v >= 1000 ? v / 1000 + 'k' : String(v);
/** 对数刻度线 */
function logTicks(c, x, y, w, { s = 7, l = 15, up = 1, lab = true, col = '#7f8d95', size = 12, k = 1 } = {}) {
  c.lineWidth = 1; for (const [v, m] of FT) { const q = lx(v); if (q > k) continue; const X = x + q * w; c.globalAlpha = m ? .95 : .45; ln(c, X, y, X, y - (m ? l : s) * up, 1, col); if (lab && m) { c.globalAlpha = .75; mono(c, flab(v), X, y + (up > 0 ? size + 9 : -9), { size, align: 'c', color: col, track: .02 }); } } c.globalAlpha = 1;
}
/** 啁啾波折线：横轴对数频率，波数随频率加密。jx/jy 整体错位（红青错位用） */
function wave(c, x, y, w, amp, q1, { q0 = 0, dx = 0, dy = 0, jag = 0 } = {}) {
  c.beginPath(); const n = Math.ceil((q1 - q0) * w / .8); for (let i = 0; i <= n; i++) { const q = lerp(q0, q1, i / n), ph = 6.283 * (Math.exp(q * 5.6) * .34), en = Math.min(1, q / .05) * (.42 + .58 * Math.pow(q, .8)) * Math.min(1, (q1 - q) * w / 5 + .25); const Y = y + dy + Math.sin(ph) * amp * en; const J = jag ? (h2(Math.floor(q * 70), jag) - .5) * 9 : 0; i ? c.lineTo(x + dx + J + q * w, Y) : c.moveTo(x + dx + q * w, Y); } c.stroke();
}
/**
 * 右侧扫频标尺：基线 y、宽 w、振幅 amp；reveal 标尺画出 0..1；err 0..1 红青错位；大读数在上方。
 */
export function chirp(c, t, { x, y, w, amp = 104, reveal = 1, err = 0, size = 236, bar = [107, 1], beatK = 0 } = {}) {
  const { hz } = freq(t), q = lx(hz), X = x + q * w, sr = Math.floor(t * 60), hot = err > .5;
  c.save(); ln(c, x, y, x + w * reveal, y, 1, 'rgba(140,156,164,.5)'); logTicks(c, x, y + amp + 34, w, { k: reveal, up: 1 }); ln(c, x, y + amp + 34, x + w * reveal, y + amp + 34, 1, 'rgba(140,156,164,.55)');
  c.lineJoin = 'round'; if (err > 0) for (const [col, s] of [['rgba(255,40,62,.95)', -1], ['rgba(53,224,230,.95)', 1]]) { c.strokeStyle = col; c.lineWidth = 1.7; wave(c, x, y, w, amp * (1 + .5 * err), q, { dx: s * 13 * err, dy: s * 5 * err, jag: sr % 97 + 1 }); }
  c.strokeStyle = '#e8f0f3'; c.lineWidth = 1.55; wave(c, x, y, w, amp, q);
  // 游标
  ln(c, X, y - amp - 26, X, y + amp + 34, 1.3, hot ? C.redHot : C.cyan); dot(c, X, y, 4, hot ? C.redHot : '#ffffff'); c.fillStyle = hot ? C.redHot : C.cyan; c.beginPath(); c.moveTo(X, y + amp + 34); c.lineTo(X - 6, y + amp + 45); c.lineTo(X + 6, y + amp + 45); c.closePath(); c.fill();
  // 大读数
  const s = hz < 1000 ? hz.toFixed(1) : Math.round(hz).toString().replace(/(\d)(\d{3})$/, '$1 $2'), col = hot ? C.redHot : '#e9f0f3', by = y - amp - 128; const cs = serif(c, s, x - 6, by, { size, weight: 200, color: col, sx: .80, track: -.045 }), e = cs[cs.length - 1]; serif(c, 'Hz', e.x + e.w / 2 + 18, by + size * .262, { size: 46, weight: 400, color: hot ? C.redHot : '#97a5ad', sx: .9 });
  // 小节与拍
  const my = y - amp - 128 + size * .46 + 12; mono(c, `${bar[0]}`, x, my, { size: 15, color: '#c5d0d5', weight: 700, track: .04 }); for (let i = 0; i < 4; i++) { const on = i < bar[1], cur = i === bar[1] - 1; c.globalAlpha = on ? 1 : .35; c.fillStyle = on ? (cur && hot ? C.redHot : '#dfe8ec') : '#5d6a72'; c.fillRect(x + 46 + i * 26, my - 9, 18, cur ? 9 + 0 * beatK : 3); if (!cur) { c.globalAlpha *= 1; } } c.globalAlpha = 1; mono(c, 'LOG SWEEP  20 HZ – 24 KHZ', x + w, my, { size: 12, color: '#7f8d95', align: 'r' }); c.restore();
}
/** 底部窄条：左下格数读数 + 横向扫频条。n 当前格数，pop 换数瞬间 0..1，lv 0..1 推高的幅度 */
export function strip(c, t, { n = 2, x0 = 40, x1 = 1880, y = 1002, pop = 0, a = 1, bx = 236 } = {}) {
  const { k, hz } = freq(t), q = lx(hz), w = x1 - bx, amp = lerp(9, 27, k); c.save(); c.globalAlpha = a; const s = String(n).padStart(2, '0');
  serif(c, s, x0 - 3, y + 2, { size: 92, weight: 200, color: pop > .4 ? '#ffffff' : '#dbe4e8', sx: .84, track: -.04 }); mono(c, 'FRAMES', x0 + 92, y + 28, { size: 11, color: '#7f8d95' }); for (let i = 0; i < 4; i++) { c.fillStyle = 1 << i <= n ? '#dbe4e8' : '#39444b'; c.fillRect(x0 + 92 + i * 13, y - 22, 9, 2.5); }
  ln(c, bx, y, x1, y, 1, 'rgba(120,136,144,.42)'); for (const [v, m] of FT) { const X = bx + lx(v) * w; ln(c, X, y + 32, X, y + (m ? 22 : 27), 1, m ? 'rgba(160,176,184,.8)' : 'rgba(120,136,144,.5)'); if (m) mono(c, flab(v), X + 5, y + 33, { size: 10.5, color: '#6e7c84', track: .02 }); }
  c.strokeStyle = '#dfe8ec'; c.lineWidth = 1.25; wave(c, bx, y, w, amp, q); const X = bx + q * w; ln(c, X, y - 31, X, y + 32, 1.4, C.cyan); dot(c, X, y, 3.2, '#ffffff'); c.fillStyle = '#020304'; c.fillRect(X - 96, y - 34, 88, 18); mono(c, Math.round(hz).toLocaleString('en-US').replace(',', ' ') + ' HZ', X - 12, y - 20, { size: 13, color: '#e4edf0', weight: 700, align: 'r' }); c.restore();
}

// ---------- 蓝图碎心线框 ----------
const HF = .00517, half = (c, s) => { c.moveTo(0, -258); c.bezierCurveTo(s * 58, -330, s * 130, -386, s * 225, -386); c.bezierCurveTo(s * 340, -386, s * 428, -290, s * 428, -145); c.bezierCurveTo(s * 428, 100, s * 205, 240, 0, 387); }, ZIG = []; for (let y = -258; y <= 387.1; y += 3) ZIG.push([crackX(-y * HF) / HF, y]);
/** cx,cy 心中心；sx,sy 倍率；k 描线进度；split 劈开量 0..1；red 转红 0..1；pulse 脉冲提亮 */
export function heartWire(c, { cx, cy, sx = .46, sy = .5, rot = 0, k = 1, split = 0, red = 0, pulse = 0, a = 1, box = [262, 258] }) {
  const m = (p, q) => { const A = hex(p), B = hex(q); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], red) * 255)).join(',')})`; }, col = m('#5fd9df', '#ff3148'), dim = m('#3f8f97', '#a51a2a'); c.save(); c.translate(cx, cy); const [bw, bh] = box, yk = lerp(-bh - 30, bh + 34, k);
  c.save(); c.beginPath(); c.rect(-bw - 400, -bh - 60, bw * 2 + 900, yk + bh + 60); c.clip(); c.rotate(rot); const lw = v => v / Math.sqrt(sx * sy);
  for (const s of [-1, 1]) {
    c.save(); c.translate(s * split * 40, -split * 7); c.rotate(s * split * .055); c.scale(sx, sy); c.lineJoin = 'round'; c.strokeStyle = col;
    // 剖面线只在内外轮廓之间
    c.save(); c.beginPath(); half(c, s); for (let i = ZIG.length - 1; i >= 0; i--) c.lineTo(ZIG[i][0], ZIG[i][1]); c.closePath(); c.clip(); c.beginPath(); c.save(); c.scale(.77, .77); half(c, s); c.restore(); c.rect(-900, -900, 1800, 1800); c.clip('evenodd'); c.globalAlpha = a * (.34 + .3 * pulse); c.lineWidth = lw(1); c.beginPath(); for (let q = -1100; q < 1100; q += 26) { c.moveTo(q, -500); c.lineTo(q + s * 1000, 500); } c.stroke(); c.restore();
    c.globalAlpha = a * (.86 + .14 * pulse); c.lineWidth = lw(1.9 + .7 * pulse); c.beginPath(); half(c, s); c.stroke(); c.globalAlpha = a * (.55 + .3 * pulse); c.lineWidth = lw(1.1); c.beginPath(); c.save(); c.scale(.77, .77); half(c, s); c.restore(); c.stroke();
    if (split > 0) { c.globalAlpha = a; c.lineWidth = lw(2.4); c.beginPath(); ZIG.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); } c.restore();
  }
  if (split <= 0) { c.save(); c.scale(sx, sy); c.globalAlpha = a * .8; c.strokeStyle = dim; c.lineWidth = lw(1); c.setLineDash([lw(5), lw(4)]); c.beginPath(); ZIG.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.restore(); }
  c.restore(); if (k < 1) { c.globalAlpha = a * .8; ln(c, -bw - 24, yk, bw + 24, yk, 1.4, col); }
  // 轴线与四角对位标
  c.globalAlpha = a * .5 * clamp(k * 1.4); c.setLineDash([16, 5, 3, 5]); ln(c, 0, -bh - 34, 0, -bh + 24, 1, dim); ln(c, 0, bh - 24, 0, bh + 34, 1, dim); ln(c, -bw - 34, 0, -bw + 20, 0, 1, dim); c.setLineDash([]); [[-bw, -bh], [bw, -bh], [bw, bh], [-bw, bh]].forEach(([X, Y], i) => { const q = E.outExpo(clamp((k - .30 - i * .13) / .22)); if (q <= 0) return; const o = 26 * (1 - q); c.globalAlpha = a * q; reg(c, X + Math.sign(X) * o, Y + Math.sign(Y) * o, 11, 1.2, col); }); c.globalAlpha = a * clamp(k * 1.5) * .5; corners(c, -bw + 16, -bh + 16, bw * 2 - 32, bh * 2 - 32, 22, 1, dim); c.restore();
}

// ---------- 印版 ----------
const MODE = { line: 0, dot: 1, neg: 2, art: 3 }, INK = `
#define LM(u,d) (luma(textureLod(tMap,u,d).rgb)+(1.-textureLod(tMap,u,d).a)*.5)
{vec2 dR=max(uRc.xy-scr,scr-uRc.zw);float inr=sat(.5-max(dR.x,dR.y));if(inr<=0.)discard;float md=uMd.x;vec2 fu=dFdx(uv),fv=-dFdy(uv);
 if(md>2.5){c=uCa*(.80+.35*vn(scr*.35));a=sat(a*1.35)*inr;}
 else{float s0=LM(uv,uMd.y),s1=LM(uv,uMd.y+1.5),s2=LM(uv,uMd.y+2.9);vec2 e1=fu*1.1,e2=fv*1.1;float gx=LM(uv+e1,uMd.y+.3)-LM(uv-e1,uMd.y+.3),gy=LM(uv+e2,uMd.y+.3)-LM(uv-e2,uMd.y+.3);float ed=length(vec2(gx,gy));
  float ink=max(S(.035,.16,s1-s0),S(.08,.27,s2-s0));float rg=red*S(1.,.9,length((px-uHt.xy)/uHt.zw));
  float al=a;float si=S(.75,.25,textureLod(tMap,uv,uMd.y+2.2).a)*S(.3,.6,al);ink=max(ink,si*.9);
  if(md<.5){float t0=S(.30,.95,s1);float w=max(ink,S(.10,.34,ed)*.55);vec3 base=mix(vec3(.026,.032,.038),vec3(.070,.084,.094),t0);float hq=(rot(.62)*scr).y/5.;float hs=S(.32,.12,abs(fract(hq)-.5))*S(.20,.06,s1)*.20;c=base+uCa*(w*(.94)+hs);if(uHt.z>0.){c=mix(c,vec3(.10,.004,.010)+uCb*(w*1.35+.10*t0+S(.12,.4,ed)*.4),rg);}}
  else if(md<1.5){float sz=uMd.z;mat2 R=rot(uMd.w);vec2 q=R*scr/sz,i=floor(q)+.5;vec2 cc=(i*sz)*R;vec2 dv=cc-scr;vec2 cu=uv+fu*dv.x+fv*dv.y;float ld=log2(max(length(fu*uSz)*sz*.5,1.));vec4 T=textureLod(tMap,cu,ld);float v=luma(T.rgb)/max(T.a,.25);v=pow(sat((v-.13)*1.46),1.22);float r=sqrt(v)*.60;float d=S(r+.075,r-.075,length(fract(q)-.5))*step(.04,v)*S(.3,.6,T.a);c=mix(vec3(.022,.027,.032),uCa*.97,d);c*=1.-.94*S(.25,.75,ink);al=max(al,.0);}
  else{float dk=S(.27,.17,s1);float hr=S(.05,.13,c.b-c.r);ink=max(ink,S(.045,.12,s0-s1)*(1.-hr)*.85);float hq=(rot(-.72)*scr).y/6.5;float wd=S(.62,.22,s1)*mix(.17,.40,max(hr,S(.34,.24,s1)));float hs=S(wd+.06,wd-.06,abs(fract(hq)-.5))*step(.02,wd);float k=max(max(ink,dk),hs*.88);float pp=.95+.10*vn(scr*.7);c=mix(uCa*pp,uCb,sat(k)*(.92+.08*vn(scr*.5)));}
  a=al*inr;}}`;
const PAPER = `uniform vec4 uRc,uMd; void main(){vec2 d=max(uRc.xy-P,P-uRc.zw);float a=sat(.5-max(d.x,d.y));if(a<=0.){o=vec4(0.);return;}vec2 q=(P-uRc.xy)/max(uRc.zw-uRc.xy,vec2(1.));float n=fbm(P*.010+uMd.y*7.)-.5,f=vn(P*vec2(.35,1.1)+uMd.y*31.)-.5,g=h21(floor(P)+uMd.y)-.5;vec3 c;if(uMd.x<.5){c=vec3(.034,.042,.049)*(1.+.7*n+.28*f+.30*g);c*=1.25-.55*q.y;}else{c=vec3(.775,.822,.845)*(1.+.13*n+.05*f+.05*g);c*=1.04-.10*q.y;float e=min(min(P.x-uRc.x,uRc.z-P.x),min(P.y-uRc.y,uRc.w-P.y));c*=1.-.10*S(16.,0.,e);}o=vec4(c*a,a)*uMd.z;}`;
/**
 * 一块印版。rect 裁口（画面px）；fr={p:[插画px],at:[画面px],s}；o:{mode,a,seed,size 网点大小,ang,heart:[x,y,rx,ry] 只在此处留红}
 */
export function cell(g, id, rect, fr, { mode = 'line', a = 1, seed = 1, size = 9, ang = .38, heart = null, bg = true } = {}) {
  const [x0, y0, x1, y1] = rect; if (x1 - x0 < 1 || y1 - y0 < 1 || a <= .003) return; const neg = mode === 'neg';
  if (bg) g.gen(PAPER, { uRc: rect, uMd: [neg ? 1 : 0, seed, a, 0] }, 'over', 'scan.paper');
  g.art(id, { x: fr.at[0], y: fr.at[1], pin: fr.p, s: fr.s, sharp: 0, a, fx: INK, u: { uRc: rect, uMd: [MODE[mode], Math.max(0, Math.log2(1 / fr.s)), size, ang], uHt: heart || [0, 0, 0, 0], uCa: neg ? [.845, .888, .905] : [.90, .955, .975], uCb: neg ? [.040, .052, .062] : [1.0, .075, .15] } });
}
/** 版缝：把一块矩形压回纯黑 */
export const voidRect = (g, r) => g.gen('vec2 d=max(uRc.xy-P,P-uRc.zw);o=vec4(0.,0.,0.,sat(.5-max(d.x,d.y)));', { uRc: r }, 'over', 'scan.void');
/** 格角：图号、印法、原出场时间码 */
export function tag(c, rect, { no = 1, kind = 'LINE', tc = '00:00.00', dark = true, red = 0, a = 1, k = 1 } = {}) {
  const [x0, y0, x1, y1] = rect; if (x1 - x0 < 150 || y1 - y0 < 70 || k <= 0) return; c.save(); c.globalAlpha = a * clamp(k * 2); const col = dark ? '#c3d0d6' : '#1c262c', X = x0 + 18, Y = y1 - 20;
  c.fillStyle = dark ? 'rgba(8,11,14,.72)' : 'rgba(205,217,223,.80)'; const w = x1 - x0 > 600 ? 292 : 268; c.fillRect(x0 + 8, y1 - 42, w * E.outExpo(clamp(k)), 34); if (k > .3) { c.globalAlpha = a * clamp((k - .3) * 3); mono(c, String(no).padStart(2, '0'), X, Y, { size: 17, weight: 700, color: col, track: .02 }); mono(c, kind, X + 36, Y - 1, { size: 11.5, color: col, a: .72 }); mono(c, tc, X + 134 + (w > 280 ? 18 : 0), Y - 1, { size: 13, color: col, track: .04 }); }
  if (red > 0) { c.globalAlpha = a * red; c.fillStyle = C.red; c.fillRect(x1 - 26, y0 + 12, 14, 14); } else { c.globalAlpha = a * .5; c.strokeStyle = col; ln(c, x1 - 24, y0 + 13, x1 - 13, y0 + 13, 1); ln(c, x1 - 13, y0 + 13, x1 - 13, y0 + 24, 1); } c.restore();
}

// ---------- 画心的锯齿缝 ----------
/** 折点（相对画心的 x,y，像素）与左右两侧不等宽系数：长斜线夹着急促的短折 */
export const SEAM = [[0, -452, 0, 0], [5, -396, .4, .6], [-12, -350, .7, .4], [30, -262, 1.0, .8], [8, -236, .7, 1.0], [48, -150, 1.2, .9], [-40, -70, .9, 1.5], [-10, -48, 1.2, .8], [-34, -2, 1.0, 1.2], [58, 66, 1.5, 1.0], [14, 92, .8, 1.5], [36, 132, 1.2, .9], [-36, 226, .9, 1.3], [-8, 250, 1.1, .7], [-22, 318, .6, .9], [8, 392, .5, .4], [0, 452, 0, 0]];
/** 长斜线上再崩出碎口：每个点带两侧的缺口量、断面进深与受光差 */
const CHIP = SEAM.flatMap((b, i) => { const a = SEAM[i - 1]; if (!a) return []; const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 30)); return Array.from({ length: n }, (_, j) => { const f = j / n, h = q => h2(i * 7.3 + j * 1.9, q) - .5, e = j ? 1 : .2, s = (b[0] - a[0]) / (b[1] - a[1]), m = v => lerp(a[v], b[v], f); return { x: m(0), y: m(1), l: m(2), r: m(3), s, jl: h(1) * e, jr: h(2) * e, dl: 1 + 1.1 * h(3), dr: 1 + 1.1 * h(4), vl: h(5), vr: h(6), yl: h(7), yr: h(8) }; }); });
const seamX = y => { for (let i = 1; i < SEAM.length; i++) if (y <= SEAM[i][1]) return lerp(SEAM[i - 1][0], SEAM[i][0], (y - SEAM[i - 1][1]) / (SEAM[i][1] - SEAM[i - 1][1])); return 0; };
const F1 = v => v.toFixed(1), LIGHT = `uniform vec4 uA,uB,uF0,uF1; const vec2 V[17]=vec2[17](${SEAM.map(p => `vec2(${F1(p[0])},${F1(p[1])})`).join(',')});
 float sg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,e=b-a;return length(q-e*sat(dot(q,e)/max(dot(e,e),.01)));}
 void main(){vec2 p=P-uA.xy;p.y/=uB.z;float O=uA.z;o=vec4(0.);if(abs(p.x)>O*2.+300.)return;float d=1e5;for(int i=0;i<16;i++)d=min(d,sg(p,V[i],V[i+1]));float tp=pow(sat((uB.y-abs(p.y))/(uB.y*.8)),.7),w=O*.52*(.25+.75*tp)+3.,f=min(sg(p,uF0.xy,uF0.zw),sg(p,uF1.xy,uF1.zw));
  float v=uB.x*.40+uA.w*(.46*exp(-d*d/(w*w))+.16*exp(-d/(w*.4)));v=max(v*(.45+.55*tp),(uB.x*.52+uA.w*.20)*exp(-f/34.));v*=.92+.13*vn(vec2(p.y*.021,uT*3.1))+.05*vn(p*.06);v=min(v,1.06);o=vec4(vec3(1.,.028+.05*S(.86,1.06,v),.098+.05*S(.86,1.06,v))*v,0.);}`;
/**
 * 裂缝。o:{len 0..1 拉开程度, ext 纵向拉长（>1.2 时两端撕出画幅）, w 单线粗细, open 缝宽(px), white 白边亮度, red 缝底红光, core 强光, fork 0..1 两道短分叉, dx 颤动, slice 横向切片错位(px), sd 切片种子, tip 针尖余光, bend 0 直线→1 锯齿, cx,cy}
 * 缝有厚度：黑板正面的白棱 → 三级往里收的断面（逐面受光）→ 最里头猩红的光。open>0 时黑板不透明，垫在整个画面上。
 */
export function crack(g, { cx = 960, cy = 540, len = 1, ext = 1, w = 3.4, open = 0, white = 1, red = 0, core = 0, fork = 0, dx = 0, slice = 0, sd = 1, tip = 0, bend = 1 } = {}) {
  const L = Math.max(.0001, len) * 452, wide = open > .6, tap = y => Math.pow(clamp((L - Math.abs(y)) / (L * .92)), .86), th = Math.min(open * .62, 62), end = y => ({ x: seamX(y), y, l: 0, r: 0, s: 0, jl: 0, jr: 0, dl: 0, dr: 0, vl: 0, vr: 0, yl: 0, yr: 0 });
  const R = [end(-L), ...CHIP.filter(q => Math.abs(q.y) < L - .5), end(L)].map(q => { const k = tap(q.y), J = Math.min(open * .30, 11) * k, x = q.x * bend, l = x - open * q.l * .92 * k + q.jl * J, r = Math.max(l, x + open * q.r * .92 * k + q.jr * J), d = Math.min(th * k, (r - l) * .40), lw = (w * (.10 + .90 * k) * (.62 + .21 * (q.l + q.r)) + .45) * Math.hypot(1, q.s * bend) * (.5 + .5 * Math.min(1, (r - l) / (w * 2))), y = q.y * ext, at = (e, s, f, D) => e + s * d * f * D, Y = (v, f) => y + v * d * f * .55;
    return { q, y, l, r, a: l - lw, b: r + lw, L: [[l, y], [at(l, 1, .30, q.dl), Y(q.yl, .3)], [at(l, 1, .64, 2 - q.dl), Y(q.yr, .64)], [at(l, 1, 1, q.dl), Y(q.yl, 1)]], R: [[r, y], [at(r, -1, .30, q.dr), Y(q.yr, .3)], [at(r, -1, .64, 2 - q.dr), Y(q.yl, .64)], [at(r, -1, 1, q.dr), Y(q.yr, 1)]] }; });
  // 两道分叉：从左右最突出的折点往外撕，三折收尖
  const near = y => R.reduce((m, p) => Math.abs(p.q.y - y) < Math.abs(m.q.y - y) ? p : m), F = [[-70, 'l', [[-.93, .30], [-.52, -.30], [-.74, .72]]], [66, 'r', [[.91, -.36], [.50, .34], [.95, -.30]]]].map(([y, e, D]) => { const v = near(y), z = fork * (1 + open / 170), S = [30, 22, 50], p = [[seamX(y), v.y], [v[e], v.y]]; D.forEach(([x, q], i) => { const u = p[p.length - 1]; p.push([u[0] + x * S[i] * z, u[1] + q * S[i] * z]); }); return { p, h: [open * .17, open * .125 + .8, open * .075 + .7, open * .055 + .6, 0] }; });
  if (wide) g.gen(LIGHT, { uA: [cx + dx, cy, open, core], uB: [red, L, ext, 0], uF0: [...F[0].p[1], ...F[0].p[4]].map((v, i) => i % 2 ? v / ext : v), uF1: [...F[1].p[1], ...F[1].p[4]].map((v, i) => i % 2 ? v / ext : v) }, 'add', 'scan.seamlight');
  const loop = (c, A, B) => { A.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); for (let i = B.length - 1; i >= 0; i--) c.lineTo(B[i][0], B[i][1]); c.closePath(); }, poly = (c, A, B) => { c.beginPath(); loop(c, A, B); c.fill(); };
  /** 变宽折线：x 加宽，m 收窄倍率 */
  const rib = (c, { p, h }, x, m = 1) => { const N = p.map((v, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }), q = p.map((v, i) => { if (i < p.length - 1 || !x) return v; const u = p[i - 1], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [v[0] + (v[0] - u[0]) / l * x * 2, v[1] + (v[1] - u[1]) / l * x * 2]; }), s = i => i === p.length - 1 ? 0 : h[i] * m + x; poly(c, q.map((v, i) => [v[0] + N[i][0] * s(i), v[1] + N[i][1] * s(i)]), q.map((v, i) => [v[0] - N[i][0] * s(i), v[1] - N[i][1] * s(i)])); };
  const wall = b => `rgb(${[1, .035, .105].map(x => Math.round(clamp(x * b) * 255)).join(',')})`, body = c => {
    c.fillStyle = '#f6fbfd'; if (wide && fork > 0) for (const f of F) rib(c, f, 2 + w * .12); poly(c, R.map(p => [p.a, p.y]), R.map(p => [p.b, p.y])); if (!wide) return;
    const cut = fn => { c.globalCompositeOperation = 'destination-out'; fn(); c.globalCompositeOperation = 'source-over'; }; cut(() => poly(c, R.map(p => [p.l, p.y]), R.map(p => [p.r, p.y])));
    const B = [[.030, .11, .30, .75], [.07, .30, .20, .80], [.16, .58, .15, .85]];
    for (let i = 0; i < R.length - 1; i++) { const p = R[i], n = R[i + 1]; for (const S of ['L', 'R']) { const s = (n[S][0][0] - p[S][0][0]) / Math.max(1, n.y - p.y), e = clamp(.5 + (S === 'L' ? -.62 : .62) * s / Math.hypot(1, s) + .55 * p.q[S === 'L' ? 'vl' : 'vr']); for (let j = 0; j < 3; j++) { const [b0, b1, r0, r1] = B[j], v = clamp(j === 1 ? 1 - e * .8 : e); c.fillStyle = c.strokeStyle = wall((b0 + b1 * v * v) * (r0 + r1 * red) + .07 * j * core); c.lineWidth = .7; c.beginPath(); c.moveTo(...p[S][j]); c.lineTo(...n[S][j]); c.lineTo(...n[S][j + 1]); c.lineTo(...p[S][j + 1]); c.closePath(); c.fill(); c.stroke(); } } }
    c.globalAlpha = clamp(.08 + .20 * core); c.strokeStyle = '#ff2036'; c.lineWidth = .9; for (const S of ['L', 'R']) { c.beginPath(); R.forEach((p, i) => i ? c.lineTo(...p[S][3]) : c.moveTo(...p[S][3])); c.stroke(); } c.globalAlpha = 1;
    if (fork > 0) { cut(() => { c.save(); c.beginPath(); c.rect(-960, -900, 1920, 1800); loop(c, R.map(p => p.L[2]), R.map(p => p.R[2])); c.clip('evenodd'); for (const f of F) rib(c, f, 0); c.restore(); }); c.save(); c.beginPath(); c.rect(-960, -900, 1920, 1800); loop(c, R.map(p => p.L[2]), R.map(p => p.R[2])); c.clip('evenodd'); c.fillStyle = wall(.10 + .16 * red); for (const f of F) rib(c, f, 0); c.restore(); cut(() => { for (const f of F) rib(c, f, 0, .50); }); }
  };
  g.ink(c => { if (wide) { c.fillStyle = '#000'; c.fillRect(0, 0, 1920, 1080); } c.translate(cx + dx, cy); if (slice < .5) return body(c); for (let b = -8; b < 8; b++) { c.save(); c.beginPath(); c.rect(-900, b * 74, 1800, 74); c.clip(); if (h2(b, sd) > .42) c.translate((h2(b + 3.1, sd) - .5) * 2 * slice, 0); body(c); c.restore(); } }, { gain: white });
  if (tip > 0) g.gen('vec2 p=P-uT0.xy;float r=length(p);o=vec4(vec3(.95,.99,1.)*(exp(-r*r/7.)*2.+exp(-abs(p.x)/1.1)*exp(-abs(p.y)/(24.+120.*uT0.z))*1.2)*uT0.z,0.);', { uT0: [cx + dx, cy, tip, 0] }, 'add', 'scan.tip');
}
