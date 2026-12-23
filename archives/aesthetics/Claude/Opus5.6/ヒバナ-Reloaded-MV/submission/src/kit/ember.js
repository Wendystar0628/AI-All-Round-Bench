/**
 * 熄灭的冷心与最后一粒火星（L23 远景：心在画面里只有约 30 px 宽，直接缩图会糊成一团灰）。
 * 每像素 6×6 超采样重印 P10：暗灰、不发光；下缘与心尖被门楣残银舔出一线冷边；裂痕按 P11 的真实走向压成墨线。
 * 裂痕交汇处（素材坐标 908,715，即 P11 最亮的那个结点）取同位 P11 的缝隙微光，留一粒实心余温与极淡的暗红晕。
 *   import { deadHeart } from '../kit/ember.js';
 *   deadHeart(g, cam, { s 1.08 心高（米，与 corridor 的 heart 同）, body .42 晶面明度, rim .30 冷边, crack .85 裂痕墨度, spark .46 火星亮度, r 1.8 火星半径 px, halo .055 晕 })
 * 摆位与 corridor 的 heart 精灵完全重合；corridor 里保留 heart:{id:'P10',k:0}（出吊索与倒影），再盖这一层。返回火星的画面坐标。
 *   crown(g, cam, { h 2.32 与 corridor 的 who 同高, k .50 残银亮度, side .28 侧缘比例, c })   只叠光：残银勾出 M08 的发顶与双肩，往下渐隐（corridor 的 who.rim 压到近 0 后使用）
 */
import { getArt } from '../core/assets.js';
import { project } from '../core/stage3d.js';
import { DOOR } from './corridor.js';

export const NODE = [908, 715];
const PATHS = [[[1024, 471], [818, 642], [908, 715], [1047, 842]], [[818, 642], [700, 740], [546, 855], [476, 886]], [[779, 521], [818, 642]], [[800, 672], [683, 723], [620, 712], [465, 610]], [[908, 715], [830, 830], [745, 955], [721, 987], [700, 1041]], [[908, 715], [965, 615], [1058, 537]], [[1047, 842], [955, 965], [805, 1075], [783, 1119]]];
const SEG = PATHS.flatMap(p => p.slice(1).map((b, i) => `d=min(d,sg(q,vec2(${p[i][0]}.,${p[i][1]}.),vec2(${b[0]}.,${b[1]}.)));`)).join('');
const HEARTF = `uniform sampler2D uHa,uHb; uniform vec4 uH,uK,uS;
float sg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float ck(vec2 q){float d=1e4;${SEG}return d;}
void main(){vec2 r=P-uH.xy;float R=800.*uH.z;if(max(abs(r.x),abs(r.y))>R){o=vec4(0.);return;}
 vec3 acc=vec3(0.);float al=0.,gl=0.;float w=1./uH.z;
 for(int j=0;j<6;j++)for(int i=0;i<6;i++){vec2 q=(r+(vec2(float(i),float(j))+.5)/6.-.5)*w+768.,u=q/1536.;
  vec4 t=textureLod(uHa,u,2.);float l=t.a>.02?luma(t.rgb/t.a):0.;
  float dn=1.-textureLod(uHa,u+vec2(0.,w*1.15)/1536.,2.).a,up=1.-textureLod(uHa,u-vec2(0.,w*.9)/1536.,2.).a;
  float c=(.055+uK.x*pow(l,1.7))*(1.-uK.z*S(w*.62,w*.30,ck(q)));
  acc+=(vec3(.84,1.,1.10)*c+vec3(.80,.97,1.05)*uK.y*(dn+up*.42))*t.a;al+=t.a;
  vec4 b=textureLod(uHb,u,2.);gl+=S(.62,.96,b.a>.02?luma(b.rgb/b.a):0.)*exp(-pow(length(q-vec2(${NODE[0]}.,${NODE[1]}.))/(w*4.6),2.))*t.a;}
 acc/=36.;al/=36.;gl/=36.;
 float d=length(r-(vec2(${NODE[0]}.,${NODE[1]}.)-768.)*uH.z);float core=S(uS.z+.55,uS.z-.55,d);
 vec3 e=vec3(1.,.095,.135);vec3 hl=e*(uS.y*exp(-pow(d/5.6,1.5))*S(13.,7.,d)+gl*uS.x*.34);
 o=vec4(mix(acc+hl,e*uS.x,core),max(al,core));}`;

export function deadHeart(g, cam, { s = 1.08, body = .42, rim = .30, crack = .85, spark = .46, r = 1.8, halo = .055 } = {}) {
  const A = getArt('P10'), B = getArt('P11'); if (!A.ready || !B.ready) return null;
  const [x, y] = project(cam, DOOR.heart), k = (y - project(cam, [0, DOOR.heart[1] + 1, DOOR.heart[2]])[1]) * s / 1536;
  g.gen(HEARTF, { uHa: A.tex, uHb: B.tex, uH: [x, y, k, 0], uK: [body, rim, crack, 0], uS: [spark, halo, r, 0] }, 'over', 'ember.heart');
  return [x + (NODE[0] - 768) * k, y + (NODE[1] - 768) * k];
}

const CROWNF = `uniform sampler2D uMa; uniform vec4 uF,uK; uniform vec3 uC;
float al(vec2 q){vec2 u=q/vec2(1232.,1840.);return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:textureLod(uMa,u,1.4).a;}
void main(){vec2 r=P-uF.xy;float w=1./uF.z;if(abs(r.x)>640.*uF.z||r.y>90.*uF.z||r.y<-1780.*uF.z){o=vec4(0.);return;}float s=0.;
 for(int j=0;j<6;j++)for(int i=0;i<6;i++){vec2 q=(r+(vec2(float(i),float(j))+.5)/6.-.5)*w+vec2(627.,1767.);float a=al(q);if(a<.02)continue;
  float up=1.-al(q-vec2(0.,w*1.1)),sd=1.-min(al(q-vec2(w*.8,0.)),al(q+vec2(w*.8,0.)));float f=mix(.05,1.,exp(-pow(max(q.y-470.,0.)/520.,1.3)));
  s+=a*(up+sd*uK.y)*f;}
 o=vec4(uC*uK.x*s/36.,0.);}`;
/** 门楣残银自她头顶后上方打下来：只勾发顶、双马尾根与双肩 */
export function crown(g, cam, { h = 2.32, k = .50, side = .28, c = [.74, .94, 1.0] } = {}) {
  const A = getArt('M08'); if (!A.ready) return; const [x, y] = project(cam, [0, .026, DOOR.whoZ]), ppm = y - project(cam, [0, 1.026, DOOR.whoZ])[1];
  g.gen(CROWNF, { uMa: A.tex, uF: [x, y, ppm * h / 1840, 0], uK: [k, side, 0, 0], uC: c }, 'add', 'ember.crown');
}
