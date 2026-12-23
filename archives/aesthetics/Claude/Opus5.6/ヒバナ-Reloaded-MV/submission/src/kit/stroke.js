// 干燥飞白的猩红粗杠：一把宽排刷狠砸下去的一笔。同一段 GLSL 供二维画面（H3 打叉）与三维碑面（H4 红短杠）共用。
import { hex } from '../core/gfx.js';
/**
 * vec4 dry(p,a,b,w,k,sd,dr) → (覆盖, 漆厚, 毛流明暗, 沿笔 s)
 * p 当前点，a→b 笔路，w 刷宽，k 行笔进度，sd 种子，dr 枯度 0..1。需要环境里有 vn()/h21()/S/sat（HEAD 或 NOISE 提供）
 */
export const DRY = `
float dryB(float x,float u,float sd){return vn(vec2(x*.0015+sd*3.1,u*.080+sd))*.40+vn(vec2(x*.0042+sd,u*.21+sd*7.))*.33+vn(vec2(x*.011+sd*2.,u*.56+sd*5.))*.27;}
vec4 dry(vec2 p,vec2 a,vec2 b,float w,float k,float sd,float dr){
 vec2 d=b-a;float L=length(d);d/=L;vec2 q=p-a;float x=dot(q,d),s=x/L,y0=dot(q,vec2(-d.y,d.x));
 float bend=(vn(vec2(s*2.6,sd*1.7))-.5)*.16+(s-.5)*(s-.5)*.16;float wd=w*(1.05-.16*s+.10*(vn(vec2(s*4.,sd*2.3))-.5));float y=y0/wd+bend,u=y*w;
 if(abs(y)>1.9||s<-.12||s>1.25)return vec4(0.);
 float B=dryB(x,u,sd),B1=dryB(x,u+1.6,sd);float g=vn(p*.42+sd)*.55+vn(p*.95+sd)*.45;                       // 刷毛载墨 + 底面颗粒
 float ay=abs(y),hd=k*1.07;
 float th=dr*(.10+.50*pow(sat(s),1.5))+.30*S(.33,.50,ay)*(.5+.5*dr)-.30*S(.10,.0,s);                              // 越走越枯，边毛先断
 float cov=S(th-.035,th+.055,B+(g-.5)*.26*(.45+.75*s));
 cov*=S(-.004,.018,.5-ay+(B-.5)*.10*(1.+s)+(g-.5)*.02);                                                          // 毛边
 cov*=S(-.010,.004,s+(vn(vec2(u*.11,sd))-.5)*.034+(B-.5)*.016)*S(0.,.022,hd-s-(1.-B)*.085*(.35+s));            // 起笔齿口、行笔锋
 float sp=0.,c=54.;for(int i=0;i<3;i++){vec2 e=vec2(x*.86,y0)/c+sd*3.7+float(i)*9.;vec2 id=floor(e),f=fract(e)-.5;float r=h21(id+.7),r2=h21(id+5.3),r3=h21(id+8.8);vec2 o2=(vec2(h21(id+1.9),h21(id+3.1))-.5)*.44;
  float away=max(ay-.47,0.)*w,side=exp(-away/(c*1.05))*S(.46,.50,ay)*(.22+.78*s),past=exp(-max(s-.97,0.)*L/(c*4.))*step(.97,s)*S(.8,.5,ay),rad=.03+.19*r2*r2*r2*r2;
  float ds=length((f-o2)*vec2(mix(.95,.42,r3*sat(away/60.+.3)),1.))+(vn(p*.55+float(i)*4.)-.5)*.055;sp=max(sp,S(rad,rad-.05,ds)*step(r,max(side*.36,past*.42))*step(s,hd+.05));c*=.5;}
 float rel=(B1-B)*5.;return vec4(max(cov,sp),B*cov+sp*.6,rel*cov,s);}
`;
/** 没有引擎 HEAD 的着色器（three 材质）里配套使用的噪声 */
export const NOISE = `
#define S smoothstep
#define sat(x) clamp(x,0.,1.)
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
/**
 * 一笔（盖在当前底图上，读底图：漆薄处透出底、墨字压在漆下仍隐约可辨）。
 * {a,b 端点, w 刷宽, k 0..1 行笔, c, seed, dry 枯度, wet 漆面反光, see 底下深色透出程度}
 */
export function stroke(g, { a, b, w = 170, k = 1, c = '#e3122a', seed = 1, dry = .8, wet = .5, see = .34 } = {}) {
  if (k <= 0) return; const q = hex(c);
  g.pass(DRY + `uniform vec4 uAB,uK,uV; uniform vec3 uC; void main(){vec2 p=P;vec3 c=src(p).rgb;vec4 r=dry(p,uAB.xy,uAB.zw,uK.x,uK.y,uK.z,uK.w);if(r.x>0.){
   vec3 v=uC*(.80+.30*r.y+.10*(vn(p*.9)-.5));v*=1.+r.z*.34;v+=vec3(1.,.62,.62)*pow(sat(r.z*.9-.12),2.)*uV.x;                // 毛流的明暗与湿漆棱光
   v*=mix(1.,.36+.64*sat(luma(c)*2.6),uV.y);c=mix(c,v,r.x*.985);}o=vec4(c,1.);}`, { uAB: [a[0], a[1], b[0], b[1]], uK: [w, k, seed, dry], uV: [wet, see, 0, 0], uC: q }, 'kit.stroke');
}
/** 漆往下淌：几道细流，k 0..1 生长。D=[[x,y,长,粗]…] */
export function drips(ctx, D, k, c = '#d30f26') {
  ctx.save(); ctx.fillStyle = c; for (const [x, y, len, w, dl = 0] of D) { const q = Math.max(0, Math.min(1, (k - dl) / (1 - dl))), L = len * (1 - Math.pow(1 - q, 2.4)); if (L < 2) continue; ctx.beginPath(); ctx.moveTo(x - w * 1.5, y - 8); ctx.quadraticCurveTo(x - w * .5, y + 4, x - w * .5, y + L * .4); ctx.lineTo(x - w * .5, y + L - w); ctx.arc(x, y + L - w, w * .72, Math.PI * .9, Math.PI * .1, true); ctx.lineTo(x + w * .5, y + L * .4); ctx.quadraticCurveTo(x + w * .5, y + 4, x + w * 1.5, y - 8); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
