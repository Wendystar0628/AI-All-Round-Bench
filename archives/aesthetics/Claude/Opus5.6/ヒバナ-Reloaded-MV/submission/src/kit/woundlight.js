/**
 * 伤口发光（L12）：故障伤口从「渗光」到「炽白横条光源」，光往外放射、漫溢、把背景烧白，人沉成剪影。
 *   import { WOUNDS, place, flood, floodBg, litFx, glitch, bars, rays, wsparks } from '../kit/woundlight.js';
 *
 * WOUNDS.V01 / .V02 = 插画像素里的伤口椭圆 [cx,cy,rx,ry]（最多 8 处）
 * place(id,{pin,x,y,s}) → 画面里的伤口 [{x,y,rx,ry,i}]，下面所有函数都吃它
 * floodBg(g, W, {k,R,dark})     底：冷暗墙面 → 白光从伤口漫溢烧白。k 0..1 漫溢量，R 漫溢半径(px)
 * floodU(W,k,R) → {uW,uF}       给 g.art/g.tex 的 u；配 FLOOD 代码片段即可在任意图层里取到同一份漫溢量 fl（0..1）
 * glitch(g, W, k, {sc,seed})    只在伤口里撕：横切错位、青红错层、反白（读底图）
 * bars(g, W, k, {seed,hz,len})  伤口上的炽白横条：青 / 品红 / 猩红 错边 + 白芯（k 亮度）
 * rays(g, W, k, {len,seed,fan}) 细长柔白光线自伤口向外放射，少数带青或猩红错边
 * wsparks(t0, W, n) → 迸射表，交给 kit/sparks.js 的 sparks()
 */
import { chunk4 } from './fx.js';
import { h2, clamp } from '../core/time.js';

export const WOUNDS = {
  V01: [[874, 781, 60, 34], [471, 1041, 74, 44], [537, 1241, 42, 26], [1113, 1021, 64, 40]],
  V02: [[863, 630, 48, 24], [878, 783, 66, 34], [688, 773, 54, 28], [470, 1046, 84, 48], [545, 1248, 62, 30], [1106, 1010, 78, 60], [1052, 1202, 56, 30], [628, 1272, 42, 20]],
};
export const place = (id, { pin, x, y, s }) => WOUNDS[id].map(([a, b, rx, ry], i) => ({ x: x + (a - pin[0]) * s, y: y + (b - pin[1]) * s, rx: rx * s, ry: ry * s, i }));

const pack = (W, f = w => [w.x, w.y, w.rx, w.ry]) => { const a = []; for (let i = 0; i < 8; i++) a.push(...(W[i] ? f(W[i], i) : [-9e3, -9e3, 1, 1])); return chunk4(a); };
/** 漫溢场：伤口越近越早被烧白；边界被光线纹理撕成放射状 */
export const FLOOD = `float fl=0.;{float ff=0.;for(int fi=0;fi<4;fi++){vec4 w=fi==0?uW0:fi==1?uW1:fi==2?uW2:uW3;vec2 fd=(scr-w.xy)*vec2(1.,1.12);float fr_=length(fd);vec2 fu=fd/max(fr_,1.);float fn=.70+.60*vn(fu*3.1+w.z*3.);ff+=exp(-fr_/(uF.y*fn));}fl=S(.10,.92,ff*uF.x);}`;
/** 只取四处主伤口（左右肩臂、脸颊）做漫溢源，够用且省 */
export const floodU = (W, k, R) => { const m = W.length > 4 ? [W[3], W[5], W[1], W[4]] : [W[1], W[3], W[0], W[2]], o = { uF: [k * 2.1, Math.max(8, R), 0, 0] }; m.forEach((w, i) => { o['uW' + i] = [w.x, w.y, i * 2.7 + 1, 0]; }); return o; };

export function floodBg(g, W, { k = 0, R = 200, hit = 0 } = {}) {
  g.gen(`uniform vec4 uW0,uW1,uW2,uW3,uF; uniform vec2 uH; void main(){vec2 scr=P;vec2 p=P;${FLOOD}
   float n=fbm(p*.0031+vec2(3.,9.)),m=vn(p*vec2(.9,.12))*.5+vn(p*.55)*.5;
   vec3 c=vec3(.017,.022,.027)*(.45+1.2*n)*(.8+.4*m);
   float top=exp(-pow(length((p-vec2(960.,-120.))*vec2(.92,.70))/640.,2.));c+=vec3(.055,.075,.088)*top*(.65+.7*n);
   float pan=S(1.6,.2,abs(p.x-392.))+S(1.6,.2,abs(p.x-1528.));c*=1.-.5*pan;c+=vec3(.03,.04,.046)*(S(1.4,.2,abs(p.x-395.))+S(1.4,.2,abs(p.x-1531.)))*(.3+top);
   vec3 wh=vec3(1.30,1.34,1.36);c=mix(c,vec3(.60,.70,.76),S(0.,.55,fl)*.55);c=mix(c,wh,S(.28,.95,fl));c+=vec3(.5,.56,.6)*uH.x*(.35+.65*n);o=vec4(c,1.);}`, { ...floodU(W, k, R), uH: [hit, 0] }, 'none', 'wl.bg');
}

/** 局部故障撕裂（读底图） */
export function glitch(g, W, k, { sc = 1, seed = 0, hz = 18 } = {}) {
  if (k <= 0) return; const F = Math.floor(g.t * hz) % 997 + seed;
  g.pass(`uniform vec4 uA[8],uK; void main(){vec2 p=P;float m=0.,sd=0.;float rw=floor(p.y/(5.*uK.y));
   for(int i=0;i<8;i++){vec2 d=p-uA[i].xy;if(abs(d.x)>uA[i].z*2.2||abs(d.y)>uA[i].w*2.2)continue;float w=float(i)*7.7+1.;float j=h21(vec2(rw,w+uK.z))-.5;float e=1.-length(d/uA[i].zw)+j*.62;float q=S(.0,.10,e);if(q>m){m=q;sd=w;}}
   vec4 b=src(p);if(m<=0.){o=b;return;}float k=uK.x,F=uK.z;float rh=uK.y*mix(4.,19.,h21(vec2(floor(p.y/(46.*uK.y)),sd+F)));float r=floor(p.y/rh);float h=h21(vec2(r,F+sd)),h_=h21(vec2(r,F*1.7+sd+9.));
   float on=step(.62-.42*k,h);vec2 q=p-vec2((h_-.5)*on*(50.+190.*k)*uK.y,0.);vec2 cs=vec2(30.,11.)*uK.y;float bh=h21(floor(p/cs)+F*3.1+sd);if(bh<.05+.13*k)q=(floor(q/7./uK.y)+.5)*7.*uK.y+vec2((h21(floor(p/cs)+F)-.5)*240.*uK.y,0.);
   float ca=(5.+24.*k*on)*uK.y*(.35+h_);float la=luma(src(q+vec2(ca,0.)).rgb),lz=luma(src(q-vec2(ca,0.)).rgb);vec3 col=vec3(luma(src(q).rgb))*vec3(.95,1.,1.02);
   col=mix(col,vec3(.90,.05,.15)*(.35+la*1.1),sat(max(la-lz,0.)*2.1));col=mix(col,vec3(.17,.86,.90)*(.35+lz),sat(max(lz-la,0.)*1.7));col=mix(col,1.-col*.9,step(h21(vec2(r,F*2.3+sd)),.05+.10*k));col*=1.-.22*step(.5,fract(p.y/(3.*max(1.,uK.y*.8))));o=vec4(mix(b.rgb,col,step(.5,m)),1.);}`,
    { uA: pack(W), uK: [k, sc, F, 0] }, 'wl.glitch');
}

/** 炽白横条光源。横条自己是墨线层（锐利），外面一圈衰减光晕是着色器层 */
export function bars(g, W, k, { seed = 1, hz = 12, len = 1, fringe = 1 } = {}) {
  if (k <= 0) return; const F = Math.floor(g.t * hz) % 499;
  const B = []; W.forEach((w, i) => { const n = w.ry > 44 ? 9 : w.ry > 28 ? 7 : 5; for (let j = 0; j < n; j++) { const q = a => h2(i * 13.7 + j * 3.1 + seed, a * 5.3 + (j % 3 === 0 ? F : 0)); const yy = (j + .5) / n * 2 - 1 + (q(1) - .5) * .28, ch = Math.sqrt(Math.max(.1, 1 - yy * yy)), L = w.rx * ch * (.55 + .95 * q(2)) * len, x = w.x + (q(3) - .5) * w.rx * .75, h = Math.max(1.6, w.ry * (.045 + .16 * q(4) ** 2.2)); B.push([x, w.y + yy * w.ry, L, h, q(5), q(6), i]); } });
  g.ink(c => { for (const [x, y, L, h, r, r2] of B) { const d = (6 + 20 * r2) * fringe, y0 = Math.round(y - h / 2); c.globalAlpha = .9; c.fillStyle = '#19d7e6'; c.fillRect(x - L - d, y0 - (r2 > .6 ? 1.5 : 0), L * .9, h * .9); c.fillStyle = '#e8199a'; c.fillRect(x + L * .1 + d * .5, y0 + (r > .5 ? 1.5 : 0), L * .92, h * .85); c.fillStyle = '#ff1330'; c.fillRect(x + L * .25 + d * 1.15, y0, L * .86, h * .9); } }, { gain: .5 + .62 * Math.min(1.3, k) });
  g.ink(c => { for (const [x, y, L, h, r] of B) { const y0 = Math.round(y - h / 2); c.globalAlpha = 1; c.fillStyle = '#ffffff'; c.fillRect(x - L * .92, y0 + h * .2, L * 1.7, Math.max(1.3, h * .5)); if (r > .72) c.fillRect(x + L * 1.12, y0 + 1, L * .22, Math.max(1.2, h * .4)); } }, { gain: .50 + 1.20 * k * k });
  g.gen(`uniform vec4 uA[8]; uniform vec2 uK; void main(){vec3 c=vec3(0.);for(int i=0;i<8;i++){vec2 d=P-uA[i].xy;float rx=uA[i].z;float ex=max(abs(d.x)-rx*.7,0.);float r=length(vec2(ex,d.y*1.0));c+=vec3(1.,.97,.96)*(exp(-r/(rx*.22))*.26+exp(-r/(rx*.8))*.075*uK.x);c+=vec3(1.,.10,.16)*exp(-pow((r-rx*.5)/(rx*.30),2.))*.09;float st=exp(-abs(d.y)/1.5)*exp(-abs(d.x)/(rx*(1.2+2.6*uK.x)))*.50*uK.x;c+=vec3(.92,.98,1.)*st;}o=vec4(c*uK.x*uK.y,0.);}`, { uA: pack(W), uK: [k, 1] }, 'add', 'wl.halo');
}

/** 放射光线 */
export function rays(g, W, k, { len = 520, seed = 0, spin = 0 } = {}) {
  if (k <= 0) return;
  g.gen(`uniform vec4 uA[8]; uniform vec4 uK; float ry(float a,float s,float n){float q=(a/TAU+.5)*n;float i=floor(q),f=q-i;float h=h21(vec2(mod(i,n),s)),h_=h21(vec2(mod(i,n),s+5.));float w=mix(.018,.15,h_*h_*h_);return step(.60,h)*exp(-pow((f-.5-(h_-.5)*.5)/w,2.)*2.)*(.30+.70*fract(h*7.3));}
   void main(){vec3 c=vec3(0.);for(int i=0;i<8;i++){vec2 d=P-uA[i].xy;float r=length(d*vec2(1.,1.06));float L=uK.y*(uA[i].z/56.);if(r>L*3.2)continue;float a=atan(d.y,d.x)+uK.w;float s=float(i)*3.7+uK.z;float n=34.;
    float e=.006+.9/max(r,30.);float w0=ry(a,s,n),wr=ry(a+e,s,n),wb=ry(a-e,s,n);float w1=ry(a+.31,s+9.,13.)*.55;float fall=exp(-r/L)*S(uA[i].z*.35,uA[i].z*1.5,r)*(.6+.8*exp(-r/(L*.4)));
    float tint=step(.70,h21(vec2(floor((a/TAU+.5)*n),s+2.)));vec3 q=vec3(w0+w1);q=mix(q,vec3(wr*1.1+w1,mix(w0,wb,.72)+w1,mix(w0,wb,.80)+w1),tint);c+=q*fall*uA[i].w/36.;}o=vec4(c*uK.x,0.);}`, { uA: pack(W), uK: [k, len, seed, spin] }, 'add', 'wl.rays');
}

/** 每处伤口一把火星，主向背离画心 */
export const wsparks = (t0, W, n = 16, { cx = 960, cy = 560, v = [260, 1900], seed = 1 } = {}) => W.map((w, i) => ({ t0, n: Math.round(n * clamp(w.rx / 60, .5, 1.5)), x: w.x, y: w.y, r0: w.rx * .4, ang: Math.atan2(w.y - cy, w.x - cx), spread: 3.6, v, life: [.16, .74], g: 1100, drag: 3.2, seed: seed + i * 3.3, w: 2 }));
