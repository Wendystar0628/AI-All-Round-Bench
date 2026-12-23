/**
 * 刀片狭缝版面（E3 末 → F1 共用）：画面正中一道全宽狭缝，缝下一条冷算式「トントン ＝ これで御相子って」，字位在两镜之间一像素不差。
 *   SL        { Y 缝心高度, X0 算式左缘, TY 算式字心高度, FS 字号, SX 横压, HL 发丝线半高 }
 *   formula(ctx, t, { from=0, to=12, color, a, tight 0..1, per })  按唱词时刻逐字方框出字；返回格子（含第 4、5 字之间「＝」的格子 eq）
 *   eqCell(tight)  「＝」的格心与宽高
 *   blade(g, { h 缝半高, z 相机纵深, F 焦距px, exp 曝光, edge 刃口亮, seed 颗粒 })  缝里的无尽走廊：点刻底图、截面框、两墙标尺；缝外纯黑（底图先由 corridor 画好）
 *   wallMarks(ctx, { z, F, a })  两墙标尺上的米数（透视贴墙）
 *   rings(g, [{ r 半径, k 强度, e 回波强度 }], h)  失色同心刻纹：缝内深墨、黑底冷灰
 */
import { lyric, layout, font, MONO } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { lerp, clamp } from '../core/time.js';
export const SL = { Y: 540, X0: 236, TY: 772, FS: 116, SX: .86, HL: 1.6, EYE: 1.86 };
const N1 = 4; // トントン
/** tight：唱完后整条算式字距收紧（以左缘为准向左收） */
export function cells(tight = 0) {
  const { X0, TY, FS, SX } = SL, tr = lerp(.045, -.035, tight), gap = lerp(FS * 1.92, FS * 1.62, tight), ch = line('f1').chars, a = layout({ chars: ch.slice(0, N1), x: X0, y: TY, size: FS, sx: SX, track: tr, weight: 600 }), e = a[N1 - 1], xr = e.x + e.w / 2, b = layout({ chars: ch.slice(N1), x: xr + gap, y: TY, size: FS, sx: SX, track: tr, weight: 600 });
  const L = b[b.length - 1]; return { all: [...a, ...b.map(c => ({ ...c, i: c.i + N1 }))], eq: { x: xr + gap / 2, y: TY, w: FS * .74, h: FS * .74 }, x0: X0, x1: L.x + L.w / 2 };
}
export const eqCell = tight => cells(tight).eq;
export function formula(ctx, t, { from = 0, to = 99, color = '#ececec', boxColor = '#9e9e9e', a = 1, tight = 0, per, life = .42, flash = .05 } = {}) {
  const C = cells(tight); lyric(ctx, t, { id: 'f1', cells: C.all.filter(c => c.i >= from && c.i < to), size: SL.FS, sx: SL.SX, weight: 600, color, boxColor, a, per, life, flash, pad: .015 }); return C;
}

/** 缝里的走廊：真走廊的底图压成惨白与铅灰的点刻，再按同一透视刻上截面框与标尺，直到看不见的深处 */
export const blade = (g, { h, z, F, exp = 1, edge = 0, seed = 0 }) => g.pass(`uniform vec4 uS,uK; void main(){ float ay=abs(P.y-540.),H=uS.x,cx=abs(P.x-960.);
  if(ay>H+.5){ float e=ay-H,mt=.35+.65*vn(vec2(P.x*.0035,1.))*(.7+.3*vn(vec2(P.x*.05,3.))); float b=(.40*exp(-e*1.1)+.050*exp(-e/7.)+.018*exp(-e/30.))*mt*(1.-.6*S(300.,960.,cx))*S(0.,30.,H)*(1.+uK.x*2.2); o=vec4(vec3(b),1.); return; }
  vec2 q=vec2(P.x-960.,540.-P.y); float ax=max(cx,.02),aq=max(abs(q.y),.02),dw=1.8/ax,df=(q.y>0.?2.34:1.86)/aq; bool W=dw<df; float d=uS.z*min(dw,df),wz=uS.y-d,fz=d/(W?ax:aq);
  float l=luma(src(P).rgb),op=S(3.,26.,H); l=.33+.66*S(.45,.89,l); float bay=fract(wz/3.),bs=(1.-bay)*3.; if(W)l*=1.-.42*exp(-bs/.55)*S(70.,8.,d); l=mix(l,.965,S(9.,46.,d)*.85); l*=1.-.30*S(260.,1010.,cx);
  // 截面框：1 m 细线、3 m 主框，向深处一直缩到灭点
  float ln=S(1.05,.25,abs(fract(wz+.5)-.5)/fz)*S(.30,.10,fz)*.42; float lod=max(log2(5.*fz/3.),0.),pn=3.*exp2(floor(lod)),fd=fract(lod); float la=S(1.2,.35,abs(fract(wz/pn+.5)-.5)*pn/fz)*(1.-fd),lb=S(1.2,.35,abs(fract(wz/pn*.5+.5)-.5)*pn*2./fz); ln=max(ln,max(la,lb)*mix(.88,.50,S(20.,240.,d))*S(5.,13.,max(ax/1.8,aq/2.1)));
  // 两墙标尺：双基线 + 0.1/0.5/1 m 刻度
  float wy=q.y*d/uS.z,py=d/uS.z; if(W){ float ay2=abs(wy),in1=S(.150+py,.150-py,ay2); l=mix(l,mix(l,1.,.38),in1); float bl=S(1.3,.45,abs(ay2-.150)/py); float t1=S(.95,.25,abs(fract(wz*10.+.5)-.5)/(10.*fz))*S(.034,.018,fz)*step(.150-.030,ay2),t5=S(1.05,.3,abs(fract(wz*2.+.5)-.5)/(2.*fz))*S(.16,.08,fz)*step(.150-.055,ay2),tm=S(1.5,.5,abs(fract(wz+.5)-.5)/fz)*S(.34,.16,fz)*step(.150-.080,ay2); ln=max(ln,max(bl*mix(.9,.4,S(10.,90.,d)),max(t1*.72,max(t5*.85,tm*.95))*in1)); }
  l=mix(l,.045,ln*op);
  // 点刻颗粒：暗处墨点密而大，亮处稀而小
  float ink=0.; vec2 c0=P/2.35,ic=floor(c0); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 id=ic+vec2(float(i),float(j)); float r=mix(.0,.80,pow(1.-l,.74))*(.72+.5*h21(id+uK.y+4.)); ink=max(ink,S(r+.26,r-.26,length(c0-id-.21-.58*h22(id+uK.y)))*step(.05,r)); }
  float v=mix(l,mix(1.,.04,ink),.34*op); v=mix(v*uS.w,1.-.62*S(120.,960.,cx),1.-op); v+=(h21(P+uK.y*3.)-.5)*.05; v=v>1.?1.+(v-1.)*.6:v; o=vec4(vec3(v)*S(H+.5,H-.5,ay),1.); }`, { uS: [h, z, F, exp], uK: [edge, seed, 0, 0] }, 'slit.blade');

/** 标尺上的米数：以小片仿射贴在两侧墙面，越远越窄 */
export function wallMarks(ctx, { z, F, a = 1, far = 26 }) {
  ctx.save(); ctx.font = font(100, 700, MONO); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#0a0a0a'; const K = ctx.getTransform();
  for (let m = Math.floor(z - 2.5); m > z - far; m--) { const d = z - m, X = 1.8 * F / d, k = F / d; if (X > 1120) continue; const w = X / d, u = .118 / 100; ctx.globalAlpha = a * .92 * clamp(1 - (d - 12) / 14); for (const s of [-1, 1]) { ctx.setTransform(K); ctx.transform(w * u, 0, 0, k * u, 960 + s * (X + (s < 0 ? -1 : 1) * 0) + (s < 0 ? 1 : -1) * w * .27, 540 + 36 * k * u); ctx.fillText(String(Math.abs(m)).padStart(2, '0'), 0, 0); } }
  ctx.restore();
}

/** 失色同心刻纹：前沿一道粗、身后三四道渐细；另带一圈淡回波。跨过缝与黑幕时反色 */
export function rings(g, list, h) {
  const w = [0, 1].map(i => { const q = list[i]; return q && q.k > .002 ? [q.r, q.k, q.e ?? .4, q.s ?? 0] : [-1e4, 0, 0, 0]; }); if (!w[0][1] && !w[1][1]) return;
  g.pass(`uniform vec4 uA,uB; uniform float uH; float band(float q,float pitch,float n){ float i=floor(-q/pitch+.5); if(i<0.||i>n)return 0.; float f=1.-i/(n+1.); float w=mix(.45,3.6,f*f); return S(w+.8,w-.8,abs(q+i*pitch))*mix(.22,1.,f); }
  void main(){ vec2 d=P-vec2(960.,540.); float l=length(d)+1e-3; vec2 n=d/l,of=vec2(0.); float a=0.,sh=0.; float an=atan(d.y,d.x); for(int i=0;i<2;i++){ vec4 w=i==0?uA:uB; if(w.y<=0.)continue; float q=l-w.x; float br=.80+.20*vn(vec2(an*26.+w.w*9.,l*.09)); a=max(a,band(q,19.,4.)*w.y*br); a=max(a,band(q+148.,15.,2.)*w.y*w.z*br); float e=exp(-pow((q+30.)/46.,2.)); of+=n*sin((q+30.)*.10)*e*7.*w.y; sh+=e*w.y; }
   vec3 b=src(P-of).rgb; float in1=S(uH+.5,uH-.5,abs(P.y-540.)); float ink=sat(a); vec3 ci=mix(b*(1.-.12*sh),vec3(.02),min(1.,ink*1.25)),co=b+vec3(.50)*ink*(1.-b)*(.55+.45*S(1100.,200.,l))+vec3(.012)*sh; o=vec4(mix(co,ci,in1),1.); }`, { uA: w[0], uB: w[1], uH: h }, 'slit.rings');
}
