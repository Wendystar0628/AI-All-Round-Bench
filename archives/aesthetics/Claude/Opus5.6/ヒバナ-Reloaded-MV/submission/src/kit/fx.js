// 共用图形动作：刀光/光轨、飞白粗杠、折射波纹、烟、硬光楔、快门熄屏线。全部由 t 直接算出。
import { clamp, inv, E, kick, lerp } from '../core/time.js';
import { hex } from '../core/gfx.js';
const col = c => typeof c === 'string' ? hex(c) : c;

/**
 * 刀光 / 光轨：头部在 dur 内从 a 扫到 b，尾部随后收拢，留一线余辉。
 * {t0,a,b,dur=.16,hold=.10(整条停留),fade=.3,w=26(最宽处半宽),bend=0(弧度感，px),core='#fff',edge='#ff2a3c',gain=1.6,blend='add'}
 */
export function slash(g, o) {
  const t = g.t, { t0, a, b, dur = .16, hold = .1, fade = .3, w = 26, bend = 0, core = '#ffffff', edge = '#ff2a3c', gain = 1.6, a: _, seed = 1, blend = 'add', alpha = 1 } = o, dt = t - t0; if (dt < 0 || dt > dur + hold + fade) return 0;
  const hd = E.outQuart(clamp(dt / dur)), tl = E.ioCubic(inv(dur * .7 + hold * .4, dur + hold + fade * .75, dt)), k = 1 - E.inQuad(inv(dur + hold, dur + hold + fade, dt));
  g.gen(`uniform vec4 uAB; uniform vec4 uK; uniform vec3 uCo,uEd; uniform vec2 uW; void main(){vec2 a=uAB.xy,b=uAB.zw,d=b-a;float L=length(d);d/=L;vec2 q=P-a;float s0=dot(q,d)/L;float s=clamp(s0,uK.y,uK.x);
   float v=length(vec2(dot(q,vec2(-d.y,d.x))-uW.y*4.*s*(1.-s),(s0-s)*L));float run=max(uK.x-uK.y,.001);float u=sat((s-uK.y)/run);float pr=pow(sat(4.*s*(1.-s)),.5)*S(0.,.55,u)*(1.-.55*S(.93,1.,u))*uK.z;float hw=max(uW.x*pr,.01);
   float jag=vn(vec2(s*90.,uK.w))*.35+.8;float body=exp(-pow(v/max(hw*jag,.7),2.)*2.2);float cr=exp(-pow(v/max(hw*.34,.8),2.)*2.);float thin=exp(-pow(v/1.7,2.))*.9*S(0.,.25,u);float hal=exp(-v/(hw*3.+8.))*.26*S(0.,.4,u);
   float pv=dot(q,vec2(-d.y,d.x))-uW.y*4.*s*(1.-s);float st=pow(vn(vec2(s*6.+uK.w,pv*.55)),6.)*exp(-pow(pv/(hw*2.4+2.),2.))*1.4*exp(-pow((s0-s)*L/9.,2.));vec3 c=uEd*(body*1.2+hal+st)+uCo*(cr*1.5+thin);o=vec4(c*uK.z,sat(body+cr)*uK.z);}`,
    { uAB: [a[0], a[1], b[0], b[1]], uK: [hd, tl, k * gain * alpha, seed * 7.3], uCo: col(core), uEd: col(edge), uW: [w, bend] }, blend, 'fx.slash');
  return k;
}
/** 飞白粗杠（干刷）。k=行笔进度 0..1；{a,b,w=厚,c,seed,dry=.5(枯笔程度),alpha} */
export function brush(g, { a, b, w = 90, k = 1, c = '#e3122a', seed = 1, dry = .5, alpha = 1, blend = 'over', gain = 1 }) {
  if (k <= 0) return; const q = col(c);
  g.gen(`uniform vec4 uAB,uK; uniform vec4 uC; uniform float uD; void main(){vec2 a=uAB.xy,b=uAB.zw,d=b-a;float L=length(d);d/=L;vec2 q=P-a;float s=dot(q,d)/L;float v=dot(q,vec2(-d.y,d.x))/uK.y;
   v+=(vn(vec2(s*5.,uK.z))-.5)*.10+(s-.5)*(s-.5)*.12;float x=s*L;float br=vn(vec2(x*.004+uK.z,v*46.+uK.z*3.))*.6+vn(vec2(x*.016,v*110.))*.4;float br2=vn(vec2(x*.03,v*190.+uK.z));
   float e=.5-abs(v);float ed=S(-.02,.06,e-(1.-br)*.10*(1.+s*1.6));float dryk=uD*(.18+1.1*s*s)+S(.34,.5,abs(v))*.25*uD*(1.+s);float ink=S(dryk-.10,dryk+.10,br*.75+br2*.25+.22*(1.-s)*(1.-uD));
   float hd=uK.x+(br-.5)*.085*(.4+s);float ta=S(-.012,.004,s+(br2-.5)*.022)*(1.-S(hd-.02,hd,s));float gr=.93+.07*vn(P*.9);float al=ed*mix(ink,1.,S(.16,.0,s))*ta*uC.a;o=vec4(uC.rgb*gr*al,al);}`,
    { uAB: [a[0], a[1], b[0], b[1]], uK: [k * 1.04, w, seed * 13.7, 0], uC: [q[0] * gain, q[1] * gain, q[2] * gain, alpha], uD: dry }, blend, 'fx.brush');
}
/**
 * 折射波纹（读底图）：waves=[{x,y,t0,v=520(px/s),amp=9,w=70(波宽),life=1.4,k=1}]，最多 6 圈；ring 颜色高光 c；mask 可用 rect:[x0,y0,x1,y1]
 */
export function ripple(g, waves, { c = '#35e0e6', glow = .5, rect = [0, 0, 1920, 1080], aspect = 1, line = 1 } = {}) {
  const A = [], B = []; for (const w of waves) { const dt = g.t - w.t0, life = w.life ?? 1.4; if (dt < 0 || dt > life || A.length >= 24) continue; const e = Math.pow(1 - dt / life, 1.3) * (w.k ?? 1); A.push(w.x, w.y, (w.v ?? 520) * (w.ease ? w.ease(dt) : dt), e); B.push(w.amp ?? 9, w.w ?? 70, 0, 0); }
  if (!A.length) return; while (A.length < 24) { A.push(0, 0, -1e4, 0); B.push(0, 1, 0, 0); }
  g.pass(`uniform vec4 uA[6],uB[6],uR; uniform vec3 uC; uniform vec3 uG; void main(){vec2 p=P,of=vec2(0.);float hi=0.,ln=0.;float ins=step(uR.x,p.x)*step(p.x,uR.z)*step(uR.y,p.y)*step(p.y,uR.w);
   for(int i=0;i<6;i++){vec2 d=(p-uA[i].xy)*vec2(1.,uG.y);float l=length(d)+1e-3;float q=(l-uA[i].z)/uB[i].y;float e=exp(-q*q*2.2)*uA[i].w;float s=sin(q*5.2);of+=d/l*s*e*uB[i].x;hi+=e*max(0.,cos(q*5.2))*.5;ln+=exp(-pow((l-uA[i].z)/1.7,2.))*uA[i].w;}
   vec4 b=src(p-of*ins);vec2 ca=of*.12*ins;b.r=src(p-of*ins-ca).r;b.b=src(p-of*ins+ca).b;o=vec4(b.rgb+uC*(hi*uG.x*.55+ln*uG.z*.9)*ins,1.);}`,
    { uA: chunk4(A), uB: chunk4(B), uR: rect, uC: col(c), uG: [glow, aspect, line] }, 'fx.ripple');
}
import { THREE } from '../core/gfx.js';
const chunk4 = a => { const o = []; for (let i = 0; i < a.length; i += 4) o.push(new THREE.Vector4(a[i], a[i + 1], a[i + 2], a[i + 3])); return o; };
export { chunk4 };
/**
 * 体积感烟幕：fbm 域扭曲 + 朝光侧的自阴影。
 * {dens=1, cover=.5(覆盖率), scale=1, v:[vx,vy] px/s, seed, light:[x,y](指向光源的方向), c0 暗部色, c1 受光色, y0,y1(竖向淡出区间), x0,x1, alpha, hole:{x,y,r,k}, stretch:[sx,sy]}
 */
export function smoke(g, { dens = 1, cover = .5, scale = 1, v = [40, -8], seed = 1, light = [-.6, -.8], c0 = '#0d1114', c1 = '#8b979e', y0 = -1e4, y1 = -1e4 + 1, x0 = -1e4, x1 = -1e4 + 1, alpha = 1, hole = null, stretch = [1, 1], churn = .06, soft = .34, blend = 'over' } = {}) {
  g.gen(`uniform vec4 uA,uB,uE,uH; uniform vec2 uV,uS; uniform vec3 uC0,uC1; float dn(vec2 p){vec2 q=p*uS*.0016*uA.z+uB.xy;vec2 w=vec2(fbm(q+uV),fbm(q+uV+5.2))-.5;float f=fbm(q*1.05+uV+w*1.9+vec2(0.,uB.w));float h=fbm(q*2.7+uV*1.6+w*1.2);return S(uA.y,uA.y+uB.z,f*.8+h*.26);}
   void main(){vec2 p=P;float d=dn(p);float s1=dn(p+uE.xy*46.),s2=dn(p+uE.xy*120.);float lit=exp(-(s1*.9+s2*.8)*1.5)*1.15;float rim=sat(d-s1)*.9;vec3 c=mix(uC0,uC1,sat(lit*.85+rim));c*=.9+.2*vn(p*.02+uV*9.);
   float m=S(uE.z,uE.w,p.y);m*=1.;if(uH.w>0.){m*=1.-uH.w*exp(-pow(length(p-uH.xy)/uH.z,2.)*1.6);}float a=sat(d*uA.x)*m*uA.w;o=vec4(c*a,a);}`,
    { uA: [dens, 1 - cover, scale, alpha], uB: [seed * 3.17, seed * 7.71, soft, g.t * churn], uV: [-v[0] * g.t * .0016 * scale, -v[1] * g.t * .0016 * scale], uE: [light[0], light[1], y0, y1], uH: hole ? [hole.x, hole.y, hole.r, hole.k ?? 1] : [0, 0, 1, 0], uS: stretch, uC0: col(c0), uC1: col(c1) }, blend, 'fx.smoke');
}
/** 硬光楔：把多边形外的画面压暗（门框斜影）。pts 光照区四点，soft 半影 px，dark 暗部倍率 */
export function wedge(g, pts, { dark = [.18, .2, .23], light = [1, 1, 1], soft = 5, k = 1 } = {}) {
  const n = pts.length, e = []; let ar = 0; for (let i = 0; i < n; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n]; ar += x0 * y1 - x1 * y0; } const sg = ar > 0 ? 1 : -1;
  for (let i = 0; i < 6; i++) { if (i >= n) { e.push(new THREE.Vector4(0, 0, 1e4, 1)); continue; } const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n], L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L * sg, ny = (x1 - x0) / L * sg; e.push(new THREE.Vector4(nx, ny, -(nx * x0 + ny * y0), 1)); }
  g.gen('uniform vec4 uE[6]; uniform vec3 uD,uLi; uniform vec2 uK; void main(){float m=1.;for(int i=0;i<6;i++)m*=S(-uK.x,uK.x,dot(uE[i].xy,P)+uE[i].z);vec3 c=mix(vec3(1.),mix(uD,uLi,m),uK.y);o=vec4(c,1.);}', { uE: e, uD: col(dark), uLi: col(light), uK: [soft, k] }, 'mul', 'fx.wedge');
}
/** 老式熄屏：整幅收成一条冷白细线再缩成点。k 0→1。黑底盖住全画面 */
export function crtOff(g, k, { y = 540, c = '#e9f4f6', vertical = false } = {}) {
  if (k <= 0) return; const w = lerp(1920, 0, E.inExpo(clamp((k - .35) / .65))), h = lerp(1080, 2.2, E.outExpo(clamp(k / .4))); g.fill('#000', clamp(k * 6));
  g.ink(x => { x.fillStyle = c; x.globalAlpha = k < .999 ? 1 : 0; const W = Math.max(2, w); if (k < .4) { x.globalAlpha = .9 * clamp(k * 5); } x.fillRect(960 - W / 2, y - h / 2, W, h); }, { gain: 1.5, blend: 'add', screen: true });
}
/** 极短闪帧判断：t 落在 [t0, t0+n/60) 内 */
export const flashAt = (t, t0, n = 2) => t >= t0 - 1e-4 && t < t0 + n / 60 - 1e-4;
