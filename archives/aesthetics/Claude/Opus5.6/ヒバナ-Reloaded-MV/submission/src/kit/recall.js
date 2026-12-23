/**
 * 镂空字窗闪回（L17）：纯黑里的「na / n / a」巨字是窗，窗里一拍一张全片母题，印成高反差单色，每张只留一处猩红。
 *   import { WINS, letterWindow, coldHeart } from '../kit/recall.js';
 * WINS[i] = { t, chars:[[字,心x]], em, cy, sx, scene(g,dt) }          十扇窗，时刻即切点
 * letterWindow(g, W, { flash 0..1 笔画内闪白, dark 0..1 压暗, flood px 光自中线漫到的半宽, z,zx,zy 整扇窗绕点放大, dt })
 * coldHeart(g,{ x,y,s, heat 0..1.3, touch 0..1 心尖冷光, a })          冷心 P10，裂痕里的光取自 P11 与 P10 的亮度差（L17 末窗与 L18 同一颗）
 */
import { glyph } from '../core/type.js';
import { getArt } from '../core/assets.js';
import { makeCam } from '../core/stage3d.js';
import { h2 } from '../core/time.js';
import { corridor } from './corridor.js';
import { HEART } from './crystal.js';

const FAT = 44, RING = 9;                                       // 字面加粗（每 1000 字号）与猩红硬边宽（px）
const body = (c, W, extra = 0) => { for (const [ch, x] of W.chars) { c.save(); c.translate(x, W.cy); glyph(c, ch, W.em, { sx: W.sx ?? .95, mode: 'both', lw: FAT * W.em / 1000 + extra }); c.restore(); } };

// ---- 底 ----
const bg = (g, a, b, { x = 960, y = 540, r = 900, n = .10, sx = 1 } = {}) => g.gen('uniform vec4 uA,uB,uR; void main(){float d=length((P-uR.xy)*vec2(uA.w,1.))/uR.z;float n=fbm(P*.004+3.)-.5;o=vec4(mix(uA.rgb,uB.rgb,S(0.,1.,d+n*uR.w)),1.);}', { uA: [...a, sx], uB: [...b, 0], uR: [x, y, r, n] }, 'none', 'rc.bg');
const G = v => [v, v * 1.01, v * 1.02];
/** 印刷：高反差单色 + 细网点压住中间调，只留猩红 */
const PRINT = `uniform vec4 uPn; void main(){vec3 c=src(P).rgb;float rd=S(.12,.36,c.r-max(c.g,c.b)*1.05);float L=S(uPn.x,uPn.y,luma(c));vec2 q=rot(.62)*P/uPn.z;float r=length(fract(q)-.5);float d=S(-.10,.10,r-sqrt(sat(1.-L))*.70);float v=mix(L,d,uPn.w*S(.02,.16,L)*S(.99,.80,L));vec3 k=mix(vec3(.012,.015,.018),vec3(1.02,1.035,1.05),v);k=mix(k,mix(vec3(.50,.012,.05),vec3(1.12,.10,.19),S(.15,.75,c.r))+vec3(1.,.72,.75)*S(.80,1.25,c.g)*.9,rd);o=vec4(k,1.);}`;
const print = (g, lo = .10, hi = .74, k = .55) => g.pass(PRINT, { uPn: [lo, hi, 6.2, k] }, 'rc.print');
const RL = '#ff1c34';

// ---- 十张闪回 ----
const S = {
  /** 粉心 */ M22(g, d) { bg(g, G(1.2), G(.66), { x: 800, y: 470, r: 1500, n: .22 }); g.art('M22', { pin: [768, 760], x: 794, y: 566, s: .985 * (1 + .10 * d), sat: 1, keep: 1, con: 1.22, exp: 1.02, fx: 'float hz=S(212.,176.,length((px-vec2(768.,1000.))*vec2(1.,1.04)));float pk=S(.0,.09,c.r-c.g)*hz;float l5=luma(c);c=mix(vec3(l5),vec3(.30+.80*l5,.02+.50*l5*l5*l5,.05+.52*l5*l5*l5),pk);' }); print(g, .10, .78, .5); },
  /** 红弦收向抵拳点 */ M23(g, d) { bg(g, G(.95), G(.20), { x: 420, y: 260, r: 1300 }); g.art('M23', { pin: [742, 560], x: 922, y: 292, s: 1.17 * (1 + .10 * d), sat: 0, con: 1.3, exp: 1.5, rim: { c: [1, 1, 1], w: 7, k: .9, dir: [-.8, -.6] } }); print(g, .07, .62, .45);
    g.ink(c => { const F = [836, 696]; c.fillStyle = RL; for (const [x, y, w] of [[-60, 40, 7], [120, -80, 5], [470, -90, 6], [1290, -60, 7], [1330, 300, 5], [-80, 700, 6], [60, 1130, 7], [520, 1150, 5], [1300, 1130, 6]]) { const dx = x - F[0], dy = y - F[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l; c.beginPath(); c.moveTo(F[0] + nx * 1.4, F[1] + ny * 1.4); c.lineTo(x + nx * w, y + ny * w); c.lineTo(x - nx * w, y - ny * w); c.lineTo(F[0] - nx * 1.4, F[1] - ny * 1.4); c.closePath(); c.fill(); } c.beginPath(); c.arc(...F, 11, 0, 7); c.fill(); }, { gain: 1.1 }); },
  /** 剧场光碟，一根红提线 */ P02(g, d) { g.gen('vec2 q=P-vec2(1533.,-260.);float a=abs(q.x)/(q.y*.42+40.);float cone=S(1.,.55,a);float n=fbm(P*.005);float w=P.x+16.*sin(P.y*.004+P.x*.01);float fd=.5+.5*sin(w*.062)+.35*sin(w*.151+1.3);float cur=pow(sat(fd*.72),1.7)*mix(.95,.30,S(-60.,1080.,P.y))*mix(1.05,.6,S(1000.,640.,P.x));float fl=S(958.,968.,P.y);float c=mix(cur,.10+cone*.55,S(1040.,1130.,P.x));c=mix(c,.24+.9*exp(-pow((P.x-1500.)/330.,2.)),fl);o=vec4(vec3(c+cone*.06*n),1.);', {}, 'none', 'rc.stage'); const s = .74 * (1 + .10 * d); g.art('P02', { pin: [769, 775], x: 1530, y: 566, s, rot: -.05 + .16 * d, sat: 0, con: 1.35, exp: 1.3 }); print(g, .12, .80, .5); g.ink(c => { c.strokeStyle = RL; c.lineWidth = 6; c.beginPath(); c.moveTo(1541, -40); c.lineTo(1532, 566 - 546 * s + 12); c.stroke(); c.fillStyle = RL; c.beginPath(); c.arc(1532, 566 - 546 * s + 12, 11, 0, 7); c.fill(); }, { gain: 1.1 }); },
  /** 俯拍伸手 */ R01(g, d) { g.gen('vec2 q=P-vec2(980.,560.);float r=length(q),a=atan(q.y,q.x);float ln=S(2.2,.8,abs(fract(r/118.)-.5)*118.)*.55+S(.009,.003,abs(fract(a/TAU*24.)-.5)/24.)*.5*S(60.,200.,r);float n=fbm(P*.006),m=vn(P*.35);o=vec4(vec3(mix(.30,.07,S(150.,1000.,r))*(.6+.8*n)+.05*m+ln*.55),1.);', {}, 'none', 'rc.ground'); g.art('R01', { pin: [884, 643], x: 968, y: 556, s: 1.13 * (1 + .14 * d), sat: .1, keep: 1, con: 1.3, exp: 1.22, rim: { c: [1, 1, 1], w: 7, k: .8, dir: [-.5, -.8] }, shadow: { x: 20, y: 30, b: 34, a: .7 } }); print(g, .12, .72, .5); },
  /** 故障伤痕 */ V02(g, d) { const s = 1.13 * (1 + .10 * d), X = 800, Y = 360, W = [[863, 630, 70], [878, 783, 84], [688, 773, 70], [470, 1046, 130], [545, 1248, 92], [1106, 1010, 150], [1052, 1202, 90]]; bg(g, G(1.15), G(.42), { x: 1500, y: 260, r: 1500, n: .25 }); g.art('V02', { pin: [741, 721], x: X, y: Y, s, sat: 0, con: 1.35, exp: 1.22, rim: { c: [1, 1, 1], w: 8, k: .9, dir: [.2, -1] } }); print(g, .09, .66, .45);
    g.ink(c => { c.fillStyle = RL; for (let i = 0; i < W.length; i++) { const [a, b, r] = W[i], x = X + (a - 741) * s, y = Y + (b - 721) * s; for (let j = 0; j < 7; j++) { const q = k => h2(i * 5.1 + j * 1.7, k * 2.3), w = r * (.7 + 2.0 * q(1)), h = 3 + 11 * q(2) ** 2; c.fillRect(x + (q(3) - .5) * r * 1.5 - w / 2, y + (j - 3) * 13 * (.6 + .6 * q(4)), w, h); } } }, { gain: 1.1 }); },
  /** 对半拼脸 + 红拼缝 */ Q(g, d) { const X = 1120, o = { pin: [896, 700], x: X, y: 470, s: .90 * (1 + .10 * d), sat: 0, con: 1.3 }; g.gen('o=vec4(vec3(P.x<1120.?1.06:.028),1.);', {}, 'none', 'rc.half'); g.art('Q01', { ...o, exp: 1.12, clip: { n: [-1, 0], d: -X } }); g.art('Q02', { ...o, exp: 1.0, clip: { n: [1, 0], d: X }, rim: { c: [1, 1, 1], w: 7, k: .8, dir: [.8, -.6] } }); print(g, .10, .74, .45); g.ink(c => { c.fillStyle = RL; c.fillRect(X - 5.5, -10, 11, 1100); }, { gain: 1.15 }); },
  /** 圆形液冷槽 + 红槽沿 */ N01(g, d) { g.gen('vec2 q=P-vec2(930.,560.);float r=length(q),a=atan(q.y,q.x);float n=vn(vec2(r*.9,a*3.))*.5+vn(vec2(r*.22,a*9.))*.5;float br=pow(abs(cos(a-.7)),6.);vec3 st=vec3(.10+.30*br+.16*n);float tk=S(.0016,.0006,abs(fract(a/TAU*120.)-.5)/120.)*S(668.,672.,r)*S(706.,702.,r);st+=tk*.6;float w=fbm(P*.008);vec3 lq=mix(vec3(.92),vec3(.34),S(60.,620.,r))+.35*pow(w,3.)-.12;vec3 c=mix(lq,st,S(618.,620.,r));float ed=S(11.,8.,abs(r-634.));c=mix(c,vec3(1.,.11,.20),ed);o=vec4(c,1.);', {}, 'none', 'rc.tank'); g.art('N01', { pin: [972, 291], x: 700, y: 236, s: .84 * (1 + .12 * d), sat: 0, con: 1.35, exp: 1.05, shadow: { x: 14, y: 20, b: 26, a: .5 } }); print(g, .10, .76, .5); },
  /** 白纸线稿 → 扫描线 → 上色 */ G07(g, d) { const Y = 560 + 170 * d, o = { pin: [833, 342], x: 1192, y: 300, s: 1.20 * (1 + .10 * d) }; g.gen('float gr=S(1.,.3,min(abs(fract(P.x/64.)-.5),abs(fract(P.y/64.)-.5))*64.);o=vec4(vec3(1.04-.05*vn(P*.4)-gr*.12),1.);', {}, 'none', 'rc.sheet'); g.art('G07', { ...o, clip: { n: [0, 1], d: Y }, exp: .8, con: 1.5 }); g.gen('o=vec4(vec3(.05),1.)*step(P.y,uY);', { uY: Y }, 'over', 'rc.scan'); g.art('M11', { ...o, sat: 0, con: 1.4, exp: 1.16, clip: { n: [0, -1], d: -Y }, rim: { c: [1, 1, 1], w: 7, k: .7, dir: [-.7, -.7] } }); print(g, .10, .74, .45); g.ink(c => { c.fillStyle = RL; c.fillRect(-10, Y - 5, 1940, 10); c.globalAlpha = .28; c.fillRect(-10, Y - 34, 1940, 29); }, { gain: 1.15 }); },
  /** 门前：背影、悬心、门楣红灯 */ A8(g, d) { const f = g.toTex(() => { g.fill('#000'); corridor(g).render(g, makeCam([0, 1.95, 8.02 - .5 * d], [0, 1.955, 0], 40), { guard: true, tubes: [1.25, .6, 0, 0, 0, 0, 0], spot: 1.2, haze: .5, env: .6, heart: { id: 'P03', k: .9 }, win: { band: .85, focus: .55, room: 1.5 } }, { exp: 1.5, sat: .55 }); }); g.tex(f.texture, { x: 960 + 462, y: 556, w: 1920, h: 1080, s: 1.05 }); g.tex(f.texture, { x: 960 + 462 - 2010, y: 556, w: 1920, h: 1080, s: 1.05, flip: true }); g.free(f);
    g.pass('uniform vec2 uL; void main(){vec4 s=src(P);float m=S(74.,20.,length(P-uL));vec3 c=mix(vec3(luma(s.rgb)),s.rgb*vec3(1.5,.5,.5),m*S(.02,.12,s.r-s.g));o=vec4(c,1.);}', { uL: [1422, 556 + (1.955 - 2.885) * 185 * 1.05 * 1.0] }, 'rc.lamp'); print(g, .05, .60, .35); },
  /** 冷心（与 L18 同位同大） */ P10(g, d) { g.fill('#000'); coldHeart(g, {}); },
};

export const WINS = [
  { t: 188.33, chars: [['n', 541], ['a', 1449]], em: 1740, sx: .80, cy: 368, f: S.M22 },
  { t: 188.662, chars: [['a', 722]], em: 1860, cy: 356, f: S.M23 },
  { t: 188.962, chars: [['n', 1180]], em: 1980, cy: 346, f: S.P02 },
  { t: 189.262, chars: [['a', 764]], em: 2100, cy: 334, f: S.R01 },
  { t: 189.562, chars: [['n', 1150]], em: 2230, cy: 322, f: S.V02 },
  { t: 189.862, chars: [['a', 832]], em: 2360, cy: 310, f: S.Q },
  { t: 190.162, chars: [['n', 1086]], em: 2450, cy: 300, f: S.N01 },
  { t: 190.312, chars: [['a', 884]], em: 2540, cy: 292, f: S.G07 },
  { t: 190.462, chars: [['n', 984]], em: 2640, cy: 282, f: S.A8 },
  { t: 190.612, chars: [['n', 960 - .179 * 2900 * .95]], em: 2900, cy: 400, f: S.P10, heart: true },
];

export function letterWindow(g, W, { flash = 0, dark = 0, flood = 4e3, z = 1, zx = 960, zy = 540, dt = 0, ring = 1 } = {}) {
  const tf = c => { c.translate(zx, zy); c.scale(z, z); c.translate(-zx, -zy); };
  const M = g.inkTex(c => { tf(c); c.fillStyle = c.strokeStyle = '#fff'; body(c, W); });
  const F = g.toTex(() => W.f(g, Math.max(0, dt)));
  if (ring > 0) g.ink(c => { tf(c); c.fillStyle = c.strokeStyle = '#ff1a30'; body(c, W, RING * 2 / z); c.globalCompositeOperation = 'destination-out'; body(c, W); }, { a: ring, gain: 1.12 });
  // 字口有厚度：左上缘压一道暗红的切面；笔画里的光从中线往两侧漫
  g.tex(F.texture, { screen: true, mask: M, u: { uW1: [flash, dark, flood, W.heart ? 0 : 1] }, fx: 'float m2=texture(tMask,(scr-vec2(15.,12.))/vec2(1920.,1080.)).a;float th=m*(1.-m2)*uW1.w;c=mix(c,vec3(.13,.006,.016),th*.92);c*=1.-uW1.y;float ed=1.-texture(tMask,(scr+vec2(7.,6.))/vec2(1920.,1080.)).a;c=mix(c,vec3(1.75,1.74,1.74),sat(uW1.x+ed*uW1.x*.5));m*=S(uW1.z+60.,uW1.z-60.,abs(scr.x-960.));' });
  g.free(F);
}

/** 冷心：晶体冷暗，裂痕里的光随 heat 由暗红 → 猩红 → 炽白透淡粉 */
export function coldHeart(g, { x = HEART.x, y = HEART.y, s = HEART.s, heat = 0, touch = 0, hit = 0, a = 1, lit = 1 } = {}) {
  const P11 = getArt('P11');
  g.art('P10', { pin: [780, 785], x, y, s, a, sat: .10, con: 1.18, exp: .74 * lit, mul: [.86, .97, 1.05], sharp: .4, rim: { c: [.70, .86, .95], w: 6, k: .42 + .7 * touch, dir: [-.35, -1] }, u: { tHot: P11.tex, uHt: [heat, touch, hit, P11.ready ? 1 : 0] },
    fx: `vec4 h4=texture(tHot,uv,-.5);vec3 hc=h4.a>.01?h4.rgb/h4.a:vec3(0.);vec4 b4=texture(tMap,uv,-.5);vec3 bc4=b4.a>.01?b4.rgb/b4.a:vec3(0.);float ck=S(.05,.42,luma(hc)-luma(bc4))*uHt.w;float wide=0.;for(int i=0;i<10;i++){float f=float(i)+.5;vec2 e=vec2(cos(f*2.4),sin(f*2.4))*sqrt(f/10.)*34.;vec4 q1=textureLod(tHot,uv+e/uSz,2.2),q0=textureLod(tMap,uv+e/uSz,2.2);wide+=S(.05,.40,luma(q1.rgb)-luma(q0.rgb));}wide*=.1*uHt.w;
      float H=uHt.x;vec2 cp=px-vec2(860.,700.);float dc=length(cp);float reach=S(0.,.30,H*1.25-dc/900.);float e0=S(0.,.20,H),e1=S(.16,.55,H),e2=S(.50,1.,H);vec3 cc=mix(vec3(.34,.012,.03),vec3(1.05,.05,.12),e1);cc=mix(cc,vec3(1.55,1.18,1.24),e2);float pw=ck*reach*e0*(.75+.55*e2+.8*uHt.z*e0);
      c*=1.-.30*e1*(1.-ck);c=mix(c,cc,sat(pw));c+=cc*pw*(.20+.50*e2);vec3 wc=mix(vec3(.62,.02,.055),vec3(1.,.46,.56),e2);c+=wc*wide*reach*e0*(.34+.42*e1+.3*uHt.z);
      float tp=exp(-length(px-vec2(780.,1140.))/92.);c+=vec3(.75,.93,1.)*tp*uHt.y*(1.1+1.2*l);` });
}
