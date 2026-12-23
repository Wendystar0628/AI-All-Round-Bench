// 摊开的冷白画册：左右边栏 + 中间深炭灰图版；沿同一条闪电形裂口撕开 / 猛合。
// 裂口只有一份几何（有符号距离场），H1 撕开与 H2 咬合用的是同一条线；纸芯毛边、卷边受光、纸厚、投影在一支着色器里算。
import { THREE, C, hex } from '../core/gfx.js';
import { rng, h2, clamp, lerp, smooth, E, TAU } from '../core/time.js';
import { mono, serif } from '../core/type.js';
import { cross, reg, ruler, hatch, ln, ring } from './ui.js';
import * as bk from './backs.js';

export const COL = [300, 1620];                    // 中栏左右界
export const FIT = { M18: { pin: [892, 575], x: 960, y: 500, s: .93 }, M04: { pin: [800, 905], x: 974, y: 640, s: .95 } };
/** 插画像素 → 画册页面坐标 */
export const onPage = (id, px, py) => { const f = FIT[id]; return [f.x + (px - f.pin[0]) * f.s, f.y + (py - f.pin[1]) * f.s]; };

// ---- 裂口几何：长撇 + 短反折 = 闪电 ----
const KEY = [[1132, -70], [1092, 66], [1010, 214], [1074, 234], [972, 388], [1026, 404], [946, 512], [982, 548], [938, 606], [974, 640], [932, 744], [1002, 762], [890, 906], [948, 924], [858, 1064], [902, 1080], [850, 1160]];
let PTS = null;
export function crackPts() {
  if (PTS) return PTS; const R = rng(23), out = [KEY[0]];
  for (let i = 0; i < KEY.length - 1; i++) { const [x0, y0] = KEY[i], [x1, y1] = KEY[i + 1], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(L / 24)), nx = -(y1 - y0) / L, ny = (x1 - x0) / L; for (let j = 1; j <= n; j++) { const e = j < n ? 1 : 0, k = (j + e * (R() - .5) * .7) / n, o = e * (R() - .5) * 2 * (.5 + R() * 2.1); out.push([lerp(x0, x1, k) + nx * o, lerp(y0, y1, k) + ny * o]); } }
  return PTS = out;
}
/** 裂口在高度 y 处的 x（取第一处交点） */
export function crackX(y) { const P = crackPts(); for (let i = 0; i < P.length - 1; i++) { const [x0, y0] = P[i], [x1, y1] = P[i + 1]; if ((y0 <= y) !== (y1 <= y)) return lerp(x0, x1, (y - y0) / (y1 - y0)); } return 960; }
/** 裂口距离场：r=有符号距离（右侧为正），g=沿裂口弧长 */
export function crackTex(g) {
  const key = 'book.crack', c = g.cached.get(key); if (c) return c; const P = crackPts(), n = P.length - 1, S = [], A = []; let acc = 0;
  for (let i = 0; i < 128; i++) { if (i < n) { const a = P[i], b = P[i + 1]; S.push(new THREE.Vector4(a[0], a[1], b[0], b[1])); A.push(acc); acc += Math.hypot(b[0] - a[0], b[1] - a[1]); } else { S.push(new THREE.Vector4(1e5, 1e5, 1e5, 1e5 + 1)); A.push(0); } }
  const rt = new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.texture.colorSpace = THREE.NoColorSpace;
  const save = g.cur; g.cur = rt; g._draw('book.bake', `uniform vec4 uS[128]; uniform float uA[128]; void main(){vec2 p=P;float best=1e9,s=0.,side=0.;for(int i=0;i<128;i++){vec4 q=uS[i];vec2 a=q.xy,e=q.zw-q.xy,w=p-a;float L2=max(dot(e,e),1e-4);float k=sat(dot(w,e)/L2);float d=length(w-e*k);if(d<best){best=d;s=uA[i]+k*sqrt(L2);}
   if((a.y>p.y)!=(q.w>p.y)){float x=a.x+(p.y-a.y)/e.y*e.x;if(x<p.x)side+=1.;}}o=vec4(best*(mod(side,2.)>.5?1.:-1.),s,0.,1.);}`, 'none', { uM: [1, 0, 0, 0, 1, 0, 0, 0, 1], uQ: [1920, 1080], uS: S, uA: A }); g.cur = save; g.cached.set(key, rt.texture); return rt.texture;
}

// ---- 画册版面（静态，只画一次） ----
function margins(c) {
  const ink = '#1a2025', mid = '#7d8a92', hair = 'rgba(38,48,56,.55)', L = COL[0], R = COL[1];
  for (const s of [-1, 1]) { // 左右两页镜像排版
    const X = v => s < 0 ? v : 1920 - v, al = s < 0 ? 'l' : 'r', IN = s < 0 ? L : R;
    // 大号淡灰版号：压在边栏下半，被图版切掉一截
    c.save(); c.beginPath(); c.rect(s < 0 ? 0 : R, 0, 300, 1080); c.clip(); serif(c, s < 0 ? '78' : '79', X(118), 640, { size: 452, weight: 200, color: 'rgba(96,112,122,.26)', align: 'c', track: -.05, sx: .82 }); c.restore();
    // 刊头
    if (s < 0) { serif(c, 'HIBANA', 40, 186, { size: 43, weight: 900, color: ink, track: -.012 }); serif(c, '-Reloaded-', 42, 224, { size: 23, weight: 200, color: ink, track: .02 }); }
    else { serif(c, 'どっちも', 1880, 186, { size: 43, weight: 200, color: ink, align: 'r', track: -.04 }); mono(c, 'A AND B', 1880, 229, { size: 13, color: ink, align: 'r', track: .22 }); }
    ln(c, X(40), 252, X(268), 252, 2.5, ink); ln(c, X(40), 257.5, X(268), 257.5, 1, hair);
    // 图注与基线
    const T = s < 0 ? ['FIG. 18', 'BOTH HANDS,', 'ONE STRING.', 'NO SLACK.'] : ['PLATE 04', 'BOTH HALVES,', 'ONE FACE.', 'NO CHOICE.'];
    T.forEach((q, i) => mono(c, q, X(40), 292 + i * 22, { size: 12.5, color: i ? mid : ink, align: al, track: .1 })); for (let i = 0; i < 7; i++) ln(c, X(40), 384.5 + i * 22, X(268 - (i === 6 ? 96 : 0)), 384.5 + i * 22, 1, 'rgba(38,48,56,.16)');
    // 页脚：两个选项，两个空格
    ln(c, X(40), 884.5, X(268), 884.5, 1, hair); mono(c, s < 0 ? 'A' : 'B', X(40), 914, { size: 15, weight: 700, color: ink, align: al }); mono(c, s < 0 ? 'CHOOSE' : 'BREAK', X(66), 914, { size: 12.5, color: mid, align: al, track: .16 }); c.strokeStyle = ink; c.lineWidth = 1.5; c.strokeRect(X(252) - (s < 0 ? 0 : 15), 901, 15, 15);
    // 订口裁切角标、套准标
    c.strokeStyle = ink; c.lineWidth = 1; for (const y of [150.5, 930.5]) { const o = y < 500 ? 1 : -1; c.beginPath(); c.moveTo(IN + s * 10, y); c.lineTo(IN + s * 40, y); c.moveTo(IN + s * 10.5, y); c.lineTo(IN + s * 10.5, y + o * 24); c.stroke(); } reg(c, X(271), 540, 10, 1, 'rgba(38,48,56,.6)');
    // 书口：一叠纸边
    for (let i = 0; i < 6; i++) ln(c, X(2.5 + i * 3), 0, X(2.5 + i * 3), 1080, 1, `rgba(40,52,60,${.42 - i * .062})`);
  }
}
function plate(c) { // 图版内的发丝框、刻度、底注
  const [L, R] = COL, col = 'rgba(190,206,214,.30)'; c.strokeStyle = 'rgba(190,206,214,.16)'; c.lineWidth = 1; c.strokeRect(L + 16.5, 144.5, R - L - 33, 791);
  ruler(c, { x: L + 17, y: 145, len: 790, dir: 'v', step: 11, major: 10, mid: 5, s: 5, l: 13, side: 1, w: 1, col }); ruler(c, { x: R - 17, y: 145, len: 790, dir: 'v', step: 11, major: 10, mid: 5, s: 5, l: 13, side: -1, w: 1, col });
}
/** 画册底版纹理（不含人物与刊题） */
export function bookBase(g) {
  const k = 'book.base', c = g.cached.get(k); if (c) return c; const tp = g.still('book.type', 1920, 1080, x => margins(x), false), pl = g.still('book.plate', 1920, 1080, x => plate(x), false);
  const rt = g.toTex(() => {
    const m = g.m; g.m = [1, 0, 0, 1, 0, 0]; bk.paper(g, { c: '#e2e8eb', fib: 1.1, shade: .07 });
    g.tex(tp); // 纸面先印字，再压图版
    g.gen(`uniform vec2 uCol; void main(){vec2 p=P;float e=min(p.x-uCol.x,uCol.y-p.x);float a=S(-.6,.6,e);vec2 q=(p-vec2(960.,470.))/vec2(760.,560.);float r=length(q);float n=fbm(p*.0042+4.);float gr=vn(p*.9)-.5;
      vec3 c=mix(vec3(.205,.236,.262),vec3(.052,.062,.072),S(0.,1.,r));c*=.80+.44*n;c*=1.+gr*.13; // 图版：中间一团冷光，四周沉下去
      float ray=S(26.,-26.,dot(p-vec2(300.,470.),normalize(vec2(.62,-.80))));float ray2=S(-26.,26.,dot(p-vec2(300.,820.),normalize(vec2(.62,-.80))));c*=1.+.34*ray2*ray*S(1700.,420.,p.x);
      vec2 f=fract(rot(.55)*p/5.)-.5;c*=1.-.10*S(.36,.22,length(f))*S(.2,1.,r);
      o=vec4(c*a,a);}`, { uCol: COL }, 'over', 'book.col');
    g.tex(pl);
    g.m = m;
  }); g.cached.set(k, rt.texture); return rt.texture;
}
/** 书页起伏：订口下沉、两侧鼓起、书口压暗。盖在整页（含人物）上 */
export const fold = (g, cam, k = 1) => g.gen(`uniform vec4 uZ; void main(){float X=(P.x-uZ.x)/uZ.z+uZ.y,x=abs(X-960.);float s=1.-.34*exp(-x/15.)-.15*exp(-x/64.)+.06*exp(-pow((x-150.)/80.,2.));s*=1.-.20*S(930.,960.,x);s*=1.+.07*(X<960.?1.:-1.)*exp(-pow((x-70.)/60.,2.));o=vec4(vec3(mix(1.,s,uZ.w)),1.);}`, { uZ: [cam.cx + (cam.x || 0), cam.cx, cam.z, k] }, 'mul', 'book.fold');
/** 中轴冷黑细线（撕开前） */
export const axis = (g, cam, a = 1) => { if (a > 0) g.gen(`uniform float uA,uX; void main(){float x=abs(P.x-uX);float a=S(1.7,.9,x);float h=exp(-pow((P.x-uX-3.4)/1.3,2.))*.16;o=vec4(vec3(.75,.85,.9)*h*(1.-a),a+h*(1.-a)*.0)*uA+vec4(vec3(.012,.016,.02)*a*uA,0.);}`, { uA: a, uX: (960 - cam.cx) * cam.z + cam.cx + (cam.x || 0) }, 'over', 'book.axis'); };

/** 裂口下面那层纸白画稿：铅笔排线、构图辅助线、灰网点、套准标 */
export function draft(g) {
  const k = 'book.draft', c0 = g.cached.get(k); if (c0) return c0;
  const pen = g.still('book.pen', 1920, 1080, c => {
    const R = rng(5), P = 'rgba(66,78,88,'; c.lineCap = 'round';
    // 被撕走的那张脸的构图辅助线：头形椭圆、眼线、中线、下巴
    c.lineWidth = 1.2; for (let i = 0; i < 5; i++) { c.strokeStyle = P + (.16 + R() * .16) + ')'; c.beginPath(); c.ellipse(960 + (R() - .5) * 8, 470 + (R() - .5) * 8, 208 + (R() - .5) * 9, 236 + (R() - .5) * 9, (R() - .5) * .04, R(), R() + TAU * 1.03); c.stroke(); }
    c.strokeStyle = P + '.38)'; for (const [y, w] of [[500, 1.3], [588, 1], [641, 1]]) { c.lineWidth = w; c.beginPath(); c.moveTo(560, y + 1); c.lineTo(1360, y - 1); c.stroke(); } for (const x of [840, 900, 1020, 1080]) { c.lineWidth = 1; c.beginPath(); c.moveTo(x, 470); c.lineTo(x, 530); c.stroke(); }
    c.strokeStyle = P + '.20)'; c.lineWidth = 1; for (const [a, b, d, e] of [[600, 128, 1330, 952], [1330, 128, 600, 952], [640, 128, 640, 952], [1280, 128, 1280, 952]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); }
    // 排线：成组短斜线，轻重不一
    const pat = (x, y, w, h, n, an, al) => { for (let i = 0; i < n; i++) { const q = i / n, X = x + w * q + (R() - .5) * 5, Y = y + (R() - .5) * 18, l = h * (.7 + R() * .5); c.strokeStyle = P + al * (.5 + R() * .8) + ')'; c.lineWidth = .8 + R() * .9; c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + Math.cos(an) * l * .5 + 3, Y + Math.sin(an) * l * .5, X + Math.cos(an) * l, Y + Math.sin(an) * l); c.stroke(); } };
    pat(1090, 560, 190, 190, 46, 2.1, .30); pat(1130, 600, 150, 150, 30, 1.72, .22); pat(610, 236, 210, 150, 44, 2.15, .24); pat(1080, 170, 200, 110, 34, 2.2, .20); pat(640, 700, 190, 170, 40, 2.05, .26); pat(690, 720, 120, 130, 22, 1.7, .2);
    // 灰网点渐变块
    const dots = (x, y, w, h, s, f) => { c.fillStyle = P + '.42)'; for (let j = 0; j * s < h; j++) for (let i = 0; i * s < w; i++) { const X = x + i * s + (j & 1 ? s / 2 : 0), Y = y + j * s, r = s * .5 * f(i * s / w, j * s / h); if (r > .5) { c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); } } };
    dots(1062, 700, 230, 214, 12, (u, v) => .95 * u * (.3 + .7 * v)); dots(628, 420, 220, 190, 12, (u, v) => .8 * (1 - u) * (1 - v));
    for (const [x, y] of [[700, 186], [1226, 186], [700, 894], [1226, 894]]) reg(c, x, y, 14, 1.2, P + '.6)');
    for (let i = 0; i < 7; i++) { const v = Math.round(lerp(28, 220, i / 6)); c.fillStyle = `rgb(${v},${v + 4},${v + 8})`; c.fillRect(1168 + i * 15, 206, 15, 15); }
    mono(c, 'UNDER-DRAWING', 676, 232, { size: 12, color: P + '.7)', track: .12 }); mono(c, 'EYE LINE', 676, 494, { size: 11, color: P + '.62)' }); mono(c, 'HALF', 1246, 494, { size: 11, color: P + '.62)', align: 'r' }); mono(c, 'HALF', 676, 516, { size: 11, color: P + '.62)' }); mono(c, 'DO NOT SEPARATE', 1246, 880, { size: 12, color: P + '.7)', align: 'r', track: .12 });
  }, false);
  const rt = g.toTex(() => { const m = g.m; g.m = [1, 0, 0, 1, 0, 0]; bk.paper(g, { c: '#eef2f3', fib: .9, shade: .05 }); g.tex(pen); g.m = m; }); g.cached.set(k, rt.texture); return rt.texture;
}

// ---- 撕开 / 咬合 ----
/**
 * 把画册页（纹理 page，已含镜头缩放）沿裂口分成两半，叠到当前底图上。
 * L,R = {x,y,r,h}：位移 px、转角、抬起高度 0..1；cam={cx,cy,x,y,z} 与画页面时的 g.cam2 相同；sq 裂口展开度（0.05=直线 → 1=闪电）；
 * core 纸芯宽；curl 卷边受光；band 右侧猩红网点带；sh 投影；lit 缝里透出的冷白光；hot 裂缝转红 0..1；core 白芯 hotW
 */
export function tear(g, page, { L, R, cam, sq = 1, core = 13, curl = 1, band = 1, sh = 1, lit = 0, hot = 0, hotW = 0, hole = [0, 0, 0], eye = [0, 0, 1] }) {
  const gap = R.x - L.x, dk = 1 - smooth(26, 150, gap);
  g.pass(`uniform sampler2D tPage,tCrk; uniform vec4 uL,uR,uZ,uK,uF; uniform vec3 uRed,uHo,uEy; uniform vec2 uB;
  vec2 un(vec2 p){return (p-uZ.xy)/uZ.z+uB;}
  vec3 pg(vec2 p){vec2 q=clamp(p/vec2(1920.,1080.),vec2(.0005),vec2(.9995));return texture(tPage,vec2(q.x,1.-q.y)).rgb;}
  vec2 ck(vec2 u){u.x=960.+(u.x-960.)/uZ.w;vec2 q=clamp(u/vec2(1920.,1080.),vec2(.0008),vec2(.9992));vec2 k=texture(tCrk,vec2(q.x,1.-q.y)).rg;k.r*=uZ.w;return k;}
  vec2 tp(vec2 p,vec4 T){return rot(T.z)*(p-vec2(960.,540.)-T.xy)+vec2(960.,540.);}
  // 一半纸：返回 rgb + 覆盖。d 向纸内为正：0 纸芯外缘 → w 印面外缘
  vec4 hf(vec2 p,vec4 T,float sg){
    vec2 z=tp(p,T),u=un(z);vec2 k=ck(u);float d=k.r*sg,s=k.g; if(d<-18.)return vec4(0.); if(d>300.)return vec4(pg(z),1.);
    float wn=S(.26,.74,vn(vec2(s*.0105,2.7)))*.82+.18*vn(vec2(s*.05,8.1)); if(sg>0.)wn=1.-wn; float w=uK.x*(.20+1.55*wn);
    float j=(vn(vec2(s*.085,3.1+sg))-.5)*2.8+(vn(vec2(s*.45,6.+sg))-.5)*1.5+(vn(vec2(s*1.6,9.+sg))-.5)*1.1; float fb=pow(vn(vec2(s*.62+d*(vn(vec2(s*.03,4.))-.5)*1.3,sg*5.+2.)),13.)*15.*S(.42,.70,vn(vec2(s*.023,7.+sg)));
    float de=d+j+fb-.4;                                                                            // 纸芯外缘：细齿 + 零星纤维
    float dp=d-w-(vn(vec2(s*.055,12.+sg))-.5)*9.*sat(w*.1)-(vn(vec2(s*.27,15.))-.5)*3.2-(vn(vec2(s*1.1,21.))-.5)*1.4; // 印面外缘：涂层断口，利
    vec3 c=pg(z); float q=max(d,0.),lift=T.w*uK.y,rim=exp(-q/44.);
    if(sg<0.){c=c*(1.+lift*(.42*rim-.14*exp(-pow((q-120.)/62.,2.))))+vec3(.085,.098,.108)*lift*(exp(-pow((q-40.)/26.,2.))+.30*rim);}   // 左半：卷起的边迎光
    else {c=c*(1.-lift*.42*rim)+vec3(.060,.072,.080)*lift*exp(-pow((q-128.)/50.,2.))*.7;}                                                  // 右半：边背光，拱起处受光
    if(sg>0.&&uK.z>0.){vec2 e=fract(rot(.62)*u/8.)-.5;float wm=mix(.22,1.,S(uEy.z*.62,uEy.z*1.25,length(u-uEy.xy)));float r=.80*pow(sat(1.-dp/(47.*wm)),.72);float m=S(r+.09,r-.09,length(e))*step(0.,dp);m*=mix(1.,S(uHo.z*.78,uHo.z,length(u-uHo.xy)),step(1.,uHo.z));c=mix(c,uRed*(.94+.10*vn(u*.8)),m*uK.z);}
    float ft=vn(vec2(s*.30+d*.55,d*.20-s*.08))*.5+vn(vec2(s*1.2-d*.5,d*.8+9.))*.5,sl=sat(d/max(w,1.));
    vec3 cr=vec3(.925,.945,.955)*(.86+.18*ft); cr*=sg<0.?mix(.84,1.02,S(0.,.75,sl)):mix(1.05,.92,sl); cr*=1.-.42*S(5.5,0.,-dp)*(sg<0.?.55:1.);    // 纸芯绒面 + 印面压下的细影
    c=mix(cr,c,S(-.6,.6,dp)); c+=vec3(.42,.46,.48)*S(1.5,.2,abs(dp-1.))*(sg<0.?.42:.30)*sat(w*.2);                                                // 涂层断口的亮棱
    c*=sg<0.?mix(.50,1.,S(0.,2.6,de)):mix(.86,1.,S(0.,1.8,de));                                                                                      // 纸厚
    return vec4(c,sat(de/1.1+.5));}
  void main(){vec2 p=P; vec3 b=src(p).rgb; vec2 kl=ck(un(tp(p,uL)));
    float hl=uL.w*(.78+.44*vn(vec2(kl.g*.010,4.))); vec2 so=vec2(.86,.51)*(5.+hl*44.)*uZ.z; float bl=3.+hl*17.;
    float s1=S(-bl,bl*.6,-ck(un(tp(p-so,uL))).r),s0=S(-13.,0.,-kl.r),a1=S(-46.,2.,ck(un(tp(p,uR))).r);
    b*=mix(vec3(1.),vec3(.49,.55,.60),uK.w*s1)*mix(vec3(1.),vec3(.42,.47,.52),uK.w*s0*s0)*(1.-uK.w*.15*a1); b*=1.-uF.w*.90;
    vec4 r=hf(p,uR,1.); float s2=S(-7.,5.,-ck(un(tp(p-vec2(5.,4.)*(1.+hl*2.),uL))).r); r.rgb*=1.-.62*s2*uK.w; b=mix(b,r.rgb,r.a);
    vec4 l=hf(p,uL,-1.); b=mix(b,l.rgb,l.a);
    if(uF.x>0.){vec2 m=ck(un(tp(p,(uL+uR)*.5)));float d=abs(m.r);b+=vec3(.82,.95,1.)*uF.x*(exp(-d/2.7)*1.5+exp(-d/19.)*.30);}
    if(uF.y>0.){vec2 m=ck(un(tp(p,(uL+uR)*.5)));float d=abs(m.r),fl=.82+.36*vn(vec2(m.g*.05,uT*11.));float body=exp(-pow(d/(3.4*fl),2.));b=mix(b,b*vec3(.62,.30,.32),exp(-d/70.)*uF.y*.8);b+=vec3(1.45,.055,.13)*uF.y*(body*1.1+exp(-d/9.)*.46*fl+exp(-d/46.)*.17)+vec3(1.,.90,.88)*uF.z*(exp(-pow(d/1.7,2.))*1.7+exp(-d/7.)*.28);}
    o=vec4(b,1.);}`,
    { tPage: page, tCrk: crackTex(g), uL: [L.x, L.y, L.r || 0, L.h || 0], uR: [R.x, R.y, R.r || 0, R.h || 0], uZ: [cam.cx + (cam.x || 0), cam.cy + (cam.y || 0), cam.z, sq], uB: [cam.cx, cam.cy], uK: [core, curl, band, sh], uF: [lit, hot, hotW, dk], uRed: hex(C.red), uHo: hole, uEy: eye }, 'book.tear');
}

/** 极短黑白网点闪：墨黑纸白两色，中间调转粗网点 */
export function dotFlash(g, { cell = 13, ang = .62, k = 1, inv = 0, lo = .06, hi = .56 } = {}) {
  g.pass(`uniform vec4 uC; uniform vec3 uI; void main(){mat2 m=rot(uC.y),mi=rot(-uC.y);vec2 q=m*P/uC.x;vec2 id=floor(q)+.5;vec2 c=mi*id*uC.x;float L=0.;for(int i=0;i<4;i++){vec2 e=vec2(float(i&1),float(i>>1))-.5;L+=luma(src(c+e*uC.x*.5).rgb);}L*=.25;float l=luma(src(P).rgb);L=mix(L,l,.35);
    float x=pow(sat((L-uI.x)/(uI.y-uI.x)),.82);float r=sqrt(1.-x)*.80;float v=1.-S(r+.05,r-.05,length(q-id));v=l<uI.x*.8?0.:v;v=l>uI.y*1.12?1.:v;v=mix(v,1.-v,uI.z);o=vec4(mix(src(P).rgb,mix(vec3(.022,.028,.034),vec3(.945,.96,.965),v),uC.z),1.);}`, { uC: [cell, ang, k, 0], uI: [lo, hi, inv] }, 'book.dot');
}

// ---- 红线 ----
/** 一根真绳：下垂 sag、颤动 vib（两侧残影）。clip=[x0,x1] 内不画（从竖条后面穿过） */
export function cord(c, A, B, { sag = 0, vib = 0, ph = 0, w = 4.4, a = 1, hide = null, shadow = null, mode = 1 } = {}) {
  const N = 48, pt = (u, v) => { const x = lerp(A[0], B[0], u), y = lerp(A[1], B[1], u) + sag * 4 * u * (1 - u) + v * Math.sin(Math.PI * u * mode); return [x, y]; };
  const path = (v, ox = 0, oy = 0) => { c.beginPath(); for (let i = 0; i <= N; i++) { const [x, y] = pt(i / N, v); i ? c.lineTo(x + ox, y + oy) : c.moveTo(x + ox, y + oy); } };
  c.save(); if (hide) { c.beginPath(); c.rect(-200, -200, hide[0] + 200, 1500); c.rect(hide[1], -200, 2400 - hide[1], 1500); c.clip(); } c.lineCap = 'round'; c.lineJoin = 'round';
  if (shadow) { c.strokeStyle = shadow.c || 'rgba(30,38,46,.5)'; c.globalAlpha = a; for (let i = 0; i < 3; i++) { c.lineWidth = w + 1 + i * (shadow.b ?? 3); c.globalAlpha = a * .34; path(Math.sin(ph) * vib, shadow.x, shadow.y); c.stroke(); } c.restore(); return; }
  if (Math.abs(vib) > .8) for (const q of [-1, -.5, .5, 1]) { c.globalAlpha = a * .20; c.strokeStyle = '#e3122a'; c.lineWidth = w * .75; path(vib * q); c.stroke(); }
  const v = Math.sin(ph) * vib; c.globalAlpha = a; c.strokeStyle = '#6d0713'; c.lineWidth = w + 1.4; path(v, .5, 1.1); c.stroke(); c.strokeStyle = '#e3122a'; c.lineWidth = w; path(v); c.stroke();
  c.lineCap = 'butt'; c.setLineDash([2.6, 4.2]); c.strokeStyle = 'rgba(92,2,14,.55)'; c.lineWidth = w * .72; path(v, .4, .7); c.stroke(); c.setLineDash([]); c.strokeStyle = 'rgba(255,150,156,.75)'; c.lineWidth = w * .24; path(v, -.2, -w * .26); c.stroke(); c.restore();
}
/** 线穿过纸面的针孔：顺着拉力方向扯开一点，翻出一圈白纸芯。P=孔，Q=线的另一头 */
export function pinhole(c, P, Q, seed = 1, k = 1) {
  if (k <= 0) return; c.save(); c.translate(P[0], P[1]); c.rotate(Math.atan2(Q[1] - P[1], Q[0] - P[0])); c.scale(k, k);
  c.fillStyle = 'rgba(2,3,4,.55)'; c.beginPath(); c.ellipse(8, 5, 19, 10, 0, 0, TAU); c.fill();
  c.fillStyle = '#dbe4e8'; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, j = .78 + .55 * h2(i * 1.9, seed), x = 5 + (Math.cos(a) > 0 ? 17 : 10) * Math.cos(a) * j, y = 7.6 * Math.sin(a) * j; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); c.fill();
  c.fillStyle = '#030506'; c.beginPath(); c.ellipse(4.5, 0, 10.5, 4.3, 0, 0, TAU); c.fill(); c.restore();
}
/** 被咬断的半根：从锚点到断头，断头往外甩卷。k 0→1 */
export function whip(c, A, B, k, { w = 4.4, dir = -1, seed = 1, a = 1 } = {}) {
  if (k >= 1 || k < 0) return; const N = 40, e = E.outCubic(k), dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) * (1 - .30 * e), h = h2(seed, 3.3), up = h < .5 ? -1 : 1, a0 = Math.atan2(dy, dx);
  let x = A[0] + dir * e * e * (90 + 150 * h), y = A[1] + up * e * 34 + 120 * k * k; const P = [[x, y]], out = Math.atan2(up * .9, dir), da = ((out - a0 + Math.PI * 3) % TAU) - Math.PI, turn = da * (.18 + .82 * e) * .9;
  for (let i = 1; i <= N; i++) { const u = i / N, th = a0 + turn * u + Math.sin(u * 5.2 - k * 13 + seed) * .62 * (1 - k) * Math.min(1, k * 8) * u + up * dir * 1.35 * e * Math.pow(Math.max(0, u - .62) / .38, 2); x += Math.cos(th) * L / N; y += Math.sin(th) * L / N; P.push([x, y]); }
  const path = (ox, oy) => { c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x + ox, y + oy) : c.moveTo(x + ox, y + oy)); };
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = a * (1 - Math.pow(k, 2.6)); c.strokeStyle = '#5a0510'; c.lineWidth = w + 1.6; path(.6, 1.6); c.stroke(); c.strokeStyle = '#e3122a'; c.lineWidth = w; path(0, 0); c.stroke(); c.strokeStyle = 'rgba(255,170,174,.8)'; c.lineWidth = w * .26; path(-.2, -w * .26); c.stroke();
  const [ex, ey] = P[N], [px, py] = P[N - 2], an = Math.atan2(ey - py, ex - px); c.strokeStyle = '#ff4a5a'; c.lineWidth = 1.1; for (let i = -3; i <= 3; i++) { const l = 9 + 9 * h2(i, seed), q = an + i * .2; c.beginPath(); c.moveTo(ex, ey); c.quadraticCurveTo(ex + Math.cos(q) * l * .6, ey + Math.sin(q) * l * .6, ex + Math.cos(q + i * .1) * l, ey + Math.sin(q + i * .1) * l); c.stroke(); } c.restore();
}

/** 撕/撞出来的纸屑：小片厚纸，翻滚着落。B={t0,n,seed,v,up,spread,life}，沿裂口发射 */
export function scraps(c, t, B) {
  for (const b of B) { const dt = t - b.t0; if (dt < 0) continue; const { n = 40, seed = 1, v = [200, 900], life = [.3, .8], y0 = 128, y1 = 952, gx = 0, s = [3, 11], g = 900 } = b;
    for (let i = 0; i < n; i++) { const h = k => h2(i * 1.71 + seed * 13.3, k * 7.7 + seed), L = lerp(life[0], life[1], h(1)); if (dt > L) continue; const y = lerp(y0, y1, h(2)), sg = h(3) < .5 ? -1 : 1, D = 3.4, sp = lerp(v[0], v[1], h(4) ** 1.6), m = (1 - Math.exp(-D * dt)) / D, X = crackX(y) + sg * (gx + sp * m), Y = y + (h(5) - .62) * sp * .75 * m + g * dt * dt * .5, r = lerp(s[0], s[1], h(6) ** 2.2), an = h(7) * TAU + dt * (h(8) - .5) * 26, fl = Math.cos(dt * (6 + h(9) * 16) + h(10) * 6);
      c.save(); c.globalAlpha = Math.min(1, (L - dt) / .12); c.translate(X, Y); c.rotate(an); c.scale(1, .25 + .75 * Math.abs(fl)); const q = Math.round(lerp(176, 250, .5 + .5 * fl)); c.fillStyle = `rgb(${q - 6},${q - 1},${q + 2})`; c.beginPath(); for (let k = 0; k < 6; k++) { const A = k / 6 * TAU, R = r * (.55 + .75 * h(20 + k)); k ? c.lineTo(Math.cos(A) * R * 1.5, Math.sin(A) * R) : c.moveTo(Math.cos(A) * R * 1.5, Math.sin(A) * R); } c.closePath(); c.fill(); c.restore(); } }
}
