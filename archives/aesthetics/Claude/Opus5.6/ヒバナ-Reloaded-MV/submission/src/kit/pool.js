/**
 * 圆槽：正上方俯拍的浸没式圆形液槽。同一座槽两种液体——I6 电光青电子溶液（heat 0）、L14 白热熔光（heat 1）。
 *
 *   import { Pool, poolR, RIM, STEPS, FLOOR } from '../kit/pool.js';
 *   init(g) { this.pool = new Pool(g); }                 // 只在镜头 init 里建一次
 *   render(g, t) { this.pool.render(g, t, { …状态… }); } // 画进当前图层；全部由参数决定，不存状态
 *
 * 坐标：槽轴 = z 轴，台面 z=0，液面在 z<0，镜头在 +z 垂直俯视；世界 +y = 画面向上。单位约 1 米。
 *   槽口金属环内/外半径 RIM=[3.0,3.86]；玻璃台阶 STEPS=[[半径,该级台面高度]…]（自下而上 -1.26 / -.84 / -.42 / -.02）；槽底 FLOOR=-4.6。
 *   poolR(level) = 该液面高度的液面半径；level 逐级上涨会自动漫上台阶，level>=.02 漫过槽口、铺满台面。
 *
 * 状态（都可省略）：
 *   cam:{ S:145, x:0, y:0, px:960, py:540, roll:0, fov:50 }
 *        S=液面处每米像素（145 见整座槽；190 液面近满高；700+ 贴近液面）；x,y=俯视点（世界坐标）；px,py=俯视点落在画面的位置（平移相机，槽壁有视差）
 *   prev: 上一瞬的 cam（给了就有运动模糊），mbk:.7 强度
 *   level:-1.72 液面高度    heat:0 电子溶液 … 1 熔光（可插值过渡）    glow:1 液体亮度    amb:1 水面起伏    dark:0..1 液面压黑    flash:0 液面闪亮
 *   key:{ ang:2.42, d:.9, w:1.25, k:1 }  斜射到台面与槽口的冷白光带（方向角、离槽心距离、半宽、强度）
 *   rip:[[x,y,t0,k]…最多 8]  自 t0 起荡开的折射波（带内圈回波）    splash:{ t0, k:1, x:0, y:0, r:.25, clear:[x,y,r] }  入液的像素水花（clear=液面上一个圆，水花不从它前面飞过，用来护住脸）
 *   mark:{ a:弧度, k:0..1+ }  点亮槽口一格猩红刻度（a 为世界角，0=画面右，逆时针为正）
 *   fig:{ id, x:0, y:0, z:高度, w:.0031(米/插画像素), pin:[972,760](对准 x,y 的插画像素), rot:0, a:1, exp:1, sat:1, rim:1, top:[1,1,1](悬空时的受光色),
 *         dis:{ t0, t1, p(直接给 0..1 进度则不看时间), keep:.13(最后留下的脸部半径，0=全部消失), block:26, mode:'data' 数据块 | 'burn' 烧蚀, bits:1(剥落粒子量), clear:0(脸心周围多少插画像素内不让粒子飞过，贴近看脸时用 170 左右),
 *               gather:{ t, x, y, cw } } }   // gather：t 起脸部方块飞入以 (x,y) 为中心、格宽 cw 的三格
 *         refr:1 液面波纹对沉在水下的人的折射扭曲（镜头贴近脸时请降到 .3 以下，免得五官被拧花）
 *        z>level：悬空的独立平面，被槽口遮挡、被玻璃台阶压暗；z<level：自动改由液面折射取样，越深越被液体染色。镜头 art 列表里要写上该插画。
 *   exp:1, con:1.04, sat:1, bloom:{k,thr}, dof:{f,a,max}
 *
 * 对位：pool.at(x,y,z) → [画面x, 画面y, 每米像素]（render 之后可直接用；想提前用先 pool.aim({cam,level})）
 *
 * 终段 L14 熔光槽示例：
 *   pool.render(g, t, { heat: 1, level: lerp(-1.72, .05, k), cam: { S: 145 }, glow: 1, rip: [[0, 0, tHit, 1]], splash: { t0: tHit },
 *     fig: { id: 'N02', z, sat: .1, dis: { t0, t1, mode: 'burn', keep: .1 } } });
 *   白热芯、翻涌对流胞、红热壳纹、靠壁冷成猩红都由 heat:1 自带；glow 1→1.6 可推到整槽白热，想压暗收尾用 dark。
 */
import { THREE } from '../core/gfx.js';
import { HEAD } from '../core/glsl.js';
import { MONO } from '../core/type.js';
import { getArt } from '../core/assets.js';
import { clamp, rng, TAU } from '../core/time.js';
import { texs } from './mat.js';

/** 槽口内/外半径；玻璃台阶自下而上 [半径, 该级台面高度]；槽底 */
export const RIM = [3.0, 3.86], STEPS = [[2.46, -1.26], [2.62, -.84], [2.78, -.42], [2.94, -.02]], FLOOR = -4.6;
/** 某液面高度处的液面半径（漫过槽口则铺满台面） */
export const poolR = z => { if (z >= .02) return 16; for (const [r, top] of STEPS) if (z < top) return r; return RIM[0]; };

const FN = '#define S smoothstep\n#define sat(x) clamp(x,0.,1.)\n#define TAU 6.28318530718\n' + HEAD.slice(HEAD.indexOf('float h11'));
const VS = 'attribute vec3 aK; varying vec3 vW,vN,vK; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normal;vK=aK;gl_Position=projectionMatrix*viewMatrix*w;}';
// 液光颜色与斜射的冷白光带（台面、槽口、玻璃共用同一束光）
const LIGHT = `uniform vec3 uCam,uLiq; uniform vec4 uKey; uniform float uT,uHeat,uLv,uGlow,uKeyK;
float key(vec2 p){float d=dot(p,uKey.xy)-uKey.z;float a=S(uKey.w+.10,uKey.w-.05,abs(d));float b=S(.17,.11,abs(d-uKey.w-.62));return (a+b*.55)*uKeyK;}
float cau(vec2 p){vec2 q=p;float s=0.,a=1.;for(int i=0;i<4;i++){float an=float(i)*2.4+.6;q=mat2(cos(an),-sin(an),sin(an),cos(an))*q;q+=.42*sin(q.yx*1.7+uT*(1.1+.3*float(i)));s+=a*(1.-abs(sin(q.x)));a*=.62;q*=1.35;}return pow(sat(s*.42),4.);}`;

/** 旋转体：pf=[[r,z]...]，每段一个平直面（棱边锐利）。aK=(段内 0..1, 0 立壁/1 台面, 段长) */
function lathe(pf, seg = 256) {
  const P = [], N = [], K = [], I = []; let b = 0;
  for (let k = 0; k < pf.length - 1; k++) {
    const [r0, z0] = pf[k], [r1, z1] = pf[k + 1], L = Math.hypot(r1 - r0, z1 - z0), nr = -(z1 - z0) / L, nz = (r1 - r0) / L, ty = Math.abs(nz) > .5 ? 1 : 0;
    for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a); P.push(c * r0, s * r0, z0, c * r1, s * r1, z1); N.push(c * nr, s * nr, nz, c * nr, s * nr, nz); K.push(0, ty, L, 1, ty, L); if (i < seg) { const o = b + i * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    b += (seg + 1) * 2;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); return g;
}
/** 槽口刻度贴图（极坐标展开，上缘=外圈）：1° 细刻、5° 中刻、10° 长刻与度数 */
const scale = g => g.still('pool.scale', 8192, 256, (c, w, h) => {
  c.fillStyle = '#fff'; const X = d => d / 360 * w;
  for (let d = 0; d < 360; d++) { const M = d % 10 === 0, m = d % 5 === 0, L = M ? 74 : m ? 50 : 30; c.globalAlpha = M ? 1 : m ? .85 : .6; c.fillRect(X(d) - (M ? 2 : 1.3), h - 14 - L, M ? 4 : 2.6, L); }
  c.globalAlpha = 1; c.font = `700 44px ${MONO}`; c.textAlign = 'center'; for (let d = 0; d < 360; d += 10) c.fillText(String(d).padStart(3, '0'), X(d) || 0, 146); c.fillText('000', w, 146);
  c.font = `400 22px ${MONO}`; c.globalAlpha = .7; for (let d = 45; d < 360; d += 90) c.fillText('LEVEL / T-DATUM', X(d + 5), 46);
});
const wrapS = t => { t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t; };

const DECK = FN + LIGHT + `varying vec3 vW; uniform sampler2D tAl,tPk; uniform vec2 uRim;
void main(){vec2 p=vW.xy;float r=length(p);vec2 u=p/1.9;vec3 al=texture2D(tAl,u).rgb;float h0=texture2D(tPk,u).r,h1=texture2D(tPk,u+uKey.xy*.0016).r;float sh=(h0-h1)*3.2;
 vec2 g=abs(fract(p/2.3+.5)-.5)*2.3;float e=min(g.x,g.y);float px=fwidth(p.x)*1.;float seam=S(.016+px,.006,e);float lip=S(.03+px,.016,e)*(1.-seam);
 vec2 sc=abs(fract(p/2.3)-.5)*2.3-vec2(.98);float sl=length(sc);float screw=S(.052+px,.05,sl);float slot=S(.010+px,.004,abs((rot(h21(floor(p/2.3)+floor(p*9.)*0.)*3.)*sc).x))*screw;
 float tone=.62+.5*h21(floor(p/2.3+.5));float k=key(p);float fall=exp(-dot(p+vec2(2.2,-1.6),p+vec2(2.2,-1.6))*.018);
 vec3 c=al*tone*(1.+sh)*(vec3(.030,.034,.038)+vec3(.80,.90,.96)*k*fall*1.25);
 c*=1.-seam*.86;c+=al*lip*k*fall*.7;c=mix(c,c*.35,screw*.6);c+=vec3(.5,.56,.6)*S(.052+px,.048,abs(sl-.05)*18.)*0.;c*=1.-slot*.7;
 float ao=S(uRim.y+.62,uRim.y-.05,length(p-uKey.xy*-.13));c*=1.-ao*.80;                       // 槽口投影
 float li=exp(-max(r-uRim.y,0.)*3.2)*uGlow;c+=uLiq*li*.010*(1.+sh*.6);                        // 液光溢到台面
 vec2 x=abs(fract(p/2.3+.5)-.5)*2.3;float cr=max(S(.0045+px,.0015,x.x)*S(.13,.125,x.y),S(.0045+px,.0015,x.y)*S(.13,.125,x.x));c+=vec3(.42,.5,.53)*cr*(.16+.8*k*fall);
 float ci=S(.0045+px,.0015,abs(r-4.36))*step(.18,fract(atan(p.y,p.x)/TAU*36.));c+=vec3(.42,.5,.53)*ci*(.14+.6*k*fall);
 gl_FragColor=vec4(max(c,0.),1.);}`;

const RIMF = FN + LIGHT + `varying vec3 vW,vN,vK; uniform sampler2D tSc,tAl; uniform vec2 uRim; uniform vec3 uMark;
float aniso(vec3 T,vec3 L,vec3 V,float n){vec3 H=normalize(L+V);float d=dot(T,H);return pow(sqrt(max(1.-d*d,0.)),n);}
void main(){vec2 p=vW.xy;float r=length(p),an=atan(p.y,p.x);vec3 V=normalize(uCam-vW),N=normalize(vN);vec3 T=vec3(-sin(an),cos(an),0.);float px=fwidth(r);
 float br=vn(vec2(r*420.,an*3.))*.5+vn(vec2(r*150.,an*7.))*.3+vn(vec2(r*1100.,an*2.))*.2;float dirt=fbm(p*1.7);
 float top=step(.5,vK.y);vec3 al=vec3(.33,.36,.385)*(.72+.42*br+.22*(dirt-.5));
 vec3 L1=normalize(vec3(uKey.xy*-1.,1.15)),L2=normalize(vec3(.9,-.35,.8));float k=key(p);
 float s1=aniso(T,L1,V,70.),s2=aniso(T,L2,V,26.),s3=aniso(T,normalize(vec3(-.2,1.,.6)),V,190.);
 vec3 c=al*(.035+.30*k*max(dot(N,L1),0.));c+=al*vec3(.92,.98,1.)*(s1*(.16+1.7*k)+s2*.10+s3*(.10+1.2*k))*(.55+.9*br);
 // 倒角与立面：朝液面一侧被液光从下往上照亮
 vec2 id=p/max(r,.01);float inw=max(-dot(N.xy,id),0.);float up=exp(-max(vW.z-uLv,0.)*.55);c+=uLiq*uGlow*al*inw*up*(.55+.5*cau(vec2(an*5.,uT*.2)));c+=vec3(.9,.97,1.)*(1.-top)*max(dot(N,L1),0.)*(.05+.55*k)*al*2.;
 if(top>.5&&N.z>.9){float v=(r-uRim.x-.05)/(uRim.y-uRim.x-.10);
  // 车削沟槽
  float gr=S(.010+px,.004,abs(r-uRim.x-.40))+S(.010+px,.004,abs(r-uRim.x-.43));c*=1.-gr*.7;c+=al*S(.012+px,.004,abs(r-uRim.x-.446))*(.05+s1*.8);
  float vv=1.-(r-uRim.x-.02)/.37;float i2=vv>0.&&vv<1.?textureGrad(tSc,vec2(-an/TAU,vv),vec2(length(vec2(dFdx(p.x),dFdy(p.x)))/r/TAU*.8,0.),vec2(0.,px*2.)).a:0.;
  c=mix(c,vec3(.62,.70,.73)*(.12+.9*k+.5*s1),i2*.86);
  // 螺栓孔
  float na=an/TAU*36.;float ai=(floor(na)+.5)/36.*TAU;vec2 bc=vec2(cos(ai),sin(ai))*(uRim.x+.64);vec2 q=p-bc;float bl=length(q);float cs=S(.078+px,.072,bl);float hd=S(.060+px,.055,bl);
  c=mix(c,c*.22,cs);vec2 hx=rot(ai)*q;float hex_=max(abs(hx.x),abs(hx.x)*.5+abs(hx.y)*.866);float sh=dot(q,-uKey.xy)/.06;c=mix(c,al*(.05+(.35+.5*sh)*(k*.9+.10)+s2*.06),hd);c=mix(c,vec3(.004),S(.030+px,.026,hex_)*hd);
  c+=vec3(.7,.8,.85)*S(.007+px,.002,abs(bl-.074))*max(dot(normalize(q+1e-4),uKey.xy),0.)*(.10+.6*k);
  // 唱词点亮的一格刻度
  if(uMark.y>0.){float da=abs(mod(an-uMark.x+3.14159,TAU)-3.14159)*r;float m=S(.018+px,.008,da)*step(uRim.x+.02,r)*step(r,uRim.x+.50);c+=vec3(3.4,.10,.20)*m*uMark.y+vec3(1.4,.03,.07)*exp(-da*7.)*uMark.y*.35;}
 }
 float eg=min(vK.x,1.-vK.x)*vK.z;c+=vec3(.75,.85,.9)*S(.010+px,.002,eg)*(.03+.42*k+.30*s1)*(.4+.6*top);
 gl_FragColor=vec4(max(c,0.),1.);}`;

const GLASS = FN + LIGHT + `varying vec3 vW,vN,vK;
void main(){vec2 p=vW.xy;float r=length(p),an=atan(p.y,p.x);float px=fwidth(vK.x*vK.z)+1e-5;float led=step(.5,vK.y);float hg=vW.z-uLv;float up=exp(-max(hg,0.)*1.05);float k=key(p);vec2 id=p/max(r,.01);
 float cu=cau(vec2(an*r*1.5,vW.z*2.3+r*2.));vec3 liq=uLiq*uGlow;vec3 c;float a;
 float eg=min(vK.x,1.-vK.x)*vK.z;float e0=S(.012+px*1.3,.003,vK.x*vK.z),e1=S(.012+px*1.3,.003,(1.-vK.x)*vK.z);
 float lit=pow(max(dot(-id,uKey.xy),0.),3.);
 float cvx=led<.5?e1:e0,cnv=(led<.5?vK.x:1.-vK.x)*vK.z,ao=.30+.70*S(0.,.13,cnv);
 if(led<.5){ // 立壁：竖肋收向灭点
  float n=an/TAU*120.;float w=fwidth(n);float rb=S(.10+w,.05,abs(fract(n)-.5));float n2=an/TAU*24.;float rb2=S(.05+fwidth(n2),.03,abs(fract(n2)-.5));
  float gd=mix(1.15,.30,sat(vK.x));c=liq*(.003+.105*up*up*up*gd+.26*cu*up*up*up*gd);c+=liq*(rb*.045+rb2*.20)*up*up*(.4+cu*1.4);c+=vec3(.8,.93,1.)*(rb2*.10+.022)*k;
  float tk=abs(fract(vW.z/.07)-.5)*.07;float big=step(.5,1.-abs(sign(mod(floor(vW.z/.07+.01),5.))));float zone=S(.085,.08,abs(mod(an+TAU*.5,TAU)-TAU*.5-2.75))+S(.085,.08,abs(an+.38));c+=vec3(.75,.95,1.)*S(.006+px,.001,.035-tk)*zone*(.16+.35*up);a=.90;
 }else{ // 台面：厚玻璃，边缘导光
  float sw=.5+.5*sin(an*2.+1.1);c=liq*(.003+.030*up*(1.-vK.x)+.045*cu*up*up+.075*up*up*up*(.4+cu))+vec3(.010,.013,.015)*(.3+sw*.7);c+=vec3(.8,.92,1.)*(.035+.26*lit)*k*(.3+.7*(1.-vK.x));a=.78;}
 c*=ao;
 float ce=(led<.5?(1.-vK.x):vK.x)*vK.z;float gl=exp(-ce*30.);float u3=up*up*up;c+=liq*cvx*(.035+1.9*u3)*(.45+1.0*cu)+liq*gl*.17*u3;c+=vec3(.85,.97,1.)*cvx*(lit*.42+k*.30+.012);a=max(a,cvx);
 gl_FragColor=vec4(c,a);}`;

// 插画取样（浸在液里时由液面着色器折射取样；悬空时由 FIGF 直接画）
const FIG = `uniform sampler2D tFig; uniform vec2 uFz,uPin,uFc; uniform vec4 uFg,uFs,uDs; // uFg=cx,cy,转角,米/像素  uFs=液面下深度,不透明度,曝光,饱和  uDs=溶解进度,留到最后的半径,方块px,模式(0数据块/1烧蚀)
vec2 art(vec2 w){vec2 d=w-uFg.xy;float c=cos(uFg.z),s=sin(uFg.z);d=vec2(c*d.x+s*d.y,-s*d.x+c*d.y);return vec2(d.x,-d.y)/uFg.w+uPin;}
float fal(vec2 q,float l){vec2 u=q/uFz;return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:S(.12,.8,textureLod(tFig,u,l).a);}
vec3 fcol(vec2 q,float l){vec4 t=textureLod(tFig,q/uFz,l);return pow(max(t.rgb/max(t.a,.02),0.),vec3(2.2));}
float field(vec2 q){return length((q-uFc)/vec2(890.,1390.));}
float thr(){return mix(1.12,uDs.y,uDs.x);}`;

const LIQ = FN + LIGHT + FIG + `varying vec3 vW; uniform float uR,uAmb,uFl,uDark,uRfr; uniform vec4 uRp[8]; float gW;
vec3 wave(vec2 p){float a=1.,h=0.;vec2 g=vec2(0.),w=vec2(0.);for(int i=0;i<7;i++){float f=float(i),an=f*2.4+.7;vec2 d=vec2(cos(an),sin(an));float k=2.7*pow(1.43,f);float ph=dot(p+w*.5,d)*k+uT*(1.2+.45*f),s=sin(ph),e=exp(s-1.);h+=a*e;vec2 q=a*k*cos(ph)*e*d;g+=q;w+=q/k*.55;a*=.67;}return vec3(g*.024,h*.024)*uAmb;}
vec3 ripl(vec2 p,out float cr,out float ln){vec3 o=vec3(0.);cr=0.;ln=0.;for(int i=0;i<8;i++){vec4 q=uRp[i];if(q.w<=0.||q.z<0.)continue;vec2 d=p-q.xy;float l=length(d)+1e-3,fr=q.z*2.55-.10*q.z*q.z,e=l-fr,am=q.w*exp(-q.z*1.25)/(1.+l*.35),ev=exp(-e*e*14.)*am,f=15.;float dh=ev*(-f*sin(e*f)-28.*e*cos(e*f));o.xy+=d/l*dh*.020*S(0.,.35,l);o.z+=ev*cos(e*f)*.055;cr+=ev*max(cos(e*f),0.);float e2=e+.23+.05*fr;ln+=(exp(-e*e/(gW*(1.+1.2*fr)))+.42*exp(-e2*e2/(gW*(.6+.8*fr)))*step(.12,fr))*am;}return o;}
float trace(vec2 p,float sd,float w){vec2 c=floor(p),f=fract(p)-.5;float h=h21(c+sd*17.3);float d;
 if(h<.30)d=min(sdSeg(f,vec2(-.5,0.),vec2(0.,.5)),sdSeg(f,vec2(.5,0.),vec2(0.,-.5)));else if(h<.60)d=min(sdSeg(f,vec2(-.5,0.),vec2(0.,-.5)),sdSeg(f,vec2(.5,0.),vec2(0.,.5)));else if(h<.80)d=min(abs(f.x),abs(f.y));
 else{float r=length(f);d=min(min(r<.17?9.:abs(f.x),r<.17?9.:abs(f.y)),abs(r-.17));d=min(d,max(r-.055,0.));}
 float pu=pow(vn(c*.31+vec2(uT*.9,-uT*.7)+sd),3.);return S(w*1.6,w*.4,d)*(.22+2.6*pu);}
float circ(vec2 p,float sd,float px,float lv){float b=floor(lv),f=lv-b;float k0=1.3*exp2(b),k1=k0*2.;return trace(p*k0,sd,.011+px*k0*.8)*(1.-S(.55,1.,f)*.85)+trace(p*k1+7.3,sd+5.,.011+px*k1*.8)*S(.0,.6,f);}
vec2 voro(vec2 p,float t){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=h22(i+g);o=.5+.42*sin(t+TAU*o);float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b);}
vec3 hot(float T){vec3 c=mix(vec3(.16,.0015,.005),vec3(.80,.010,.022),S(0.,.28,T));c=mix(c,vec3(1.75,.075,.075),S(.26,.48,T));c=mix(c,vec3(2.7,.95,.72),S(.46,.64,T));return mix(c,vec3(3.9,3.45,3.2),S(.60,.86,T));}
// 顶棚灯管：反射方向落在灯管上才亮，被波坡揉碎
float tube(vec2 q,vec2 c,float an,float hw,float hl){q=mat2(cos(an),-sin(an),sin(an),cos(an))*(q-c);float y=q.y/hw;return exp(-y*y*1.15)*S(hl,hl-.12,abs(q.x))*S(.02,.16,abs(fract(q.x*7.+.05)-.02));}
void main(){vec2 p=vW.xy;float r=length(p),px=fwidth(p.x);gW=clamp(px*1.7,.0048,.0100);gW*=gW;vec3 V=normalize(vW-uCam);float cr,rl;vec3 w0=wave(p),w=w0+ripl(p,cr,rl);vec2 g=w.xy,gf_=(w0.xy*.75+(w.xy-w0.xy)*.22)*uRfr;vec3 N=normalize(vec3(-g,1.));float rr=r/uR;
 vec2 sl=V.xy/max(-V.z,.05)*.75-N.xy*.62;vec3 R=reflect(V,N);
 float gln=pow(vn(p*vec2(9.,7.)*exp2(floor(max(0.,log2(.0085/max(px,1e-5)))*.7))+N.xy*30.+uT*.5),2.2)*2.1;float sp=(tube(R.xy,vec2(-.085,.100),-.62,.030,.34)*.62+tube(R.xy,vec2(-.040,.150),-.62,.012,.34)*.40+tube(R.xy,vec2(.170,-.110),-.62,.018,.20)*.34)*(.18+.82*gln);
 vec3 c=vec3(0.);float lv=clamp(log2(.0085/max(px,1e-5))+1.,0.,6.);float dc=max(uCam.z-vW.z,.05);
 if(uHeat<.999){
  // 视线折进液里：撞到立壁就画收向灭点的竖肋，否则一直沉到槽底
  float q=dot(p,sl),s2=max(dot(sl,sl),1e-5);float dw=(-q+sqrt(max(q*q-s2*(r*r-uR*uR),0.)))/s2;float D=uLv-(${FLOOR.toFixed(2)});float d=min(dw,D);vec2 pe=p+sl*d;float an=atan(pe.y,pe.x);
  float wl=step(dw,D),ab=exp(-d*.55),n=an/TAU*120.,rb=S(.16,.04,abs(fract(n)-.5)),n2=an/TAU*24.,rb2=S(.07,.03,abs(fract(n2)-.5)),rg=S(.05,.01,abs(fract(d/.42)-.5)*.42);
  float cu=cau(pe*1.25+N.xy*1.6),cu2=cau(p*2.6-N.xy*2.+4.);
  vec3 deep=vec3(.0003,.0032,.0070),mid=vec3(.0020,.083,.158),hi=vec3(.040,.84,1.24);
  vec3 wc=mid*(.16+.55*rb+1.7*rb2+rg*.9)*(.16+1.9*cu)*ab*1.35;float co=dot(pe,pe);
  vec3 fc=(mid*.34+hi*1.25*exp(-co*.62)+vec3(.55,1.05,1.1)*1.5*exp(-co*3.4))*(.22+1.75*cu)*ab*2.3;float gr=S(.05,.02,abs(fract(length(pe)*2.6)-.5)*.38)*S(3.2,1.8,lv);fc*=1.-.5*gr;
  c=deep+mix(fc,wc,wl);
  // 自槽底向上的光：雾状光团 + 放射光丝
  float ry=pow(vn(p/max(r,.02)*3.6+vec2(uT*.35,-uT*.22)),2.4)+.5*pow(vn(p/max(r,.02)*9.+vec2(-uT*.4,uT*.3)),3.);float vol=0.;for(int i=0;i<3;i++){float z=.4+.85*float(i);vec2 v=p+sl*z;vol+=exp(-dot(v,v)*(.75+.35*float(i)))*(.35+.9*vn(v*vec2(3.1,2.7)+vec2(uT*.3,float(i)*7.-uT*.22)));}
  c+=hi*(vol*.060+ry*exp(-r*r*.42)*.17);
  // 多层电路纹：自近液面处生出，越沉越小越暗；只成片地亮
  for(int i=0;i<4;i++){float ph=float(i)*.25+uT*.055,f=fract(ph),z=.05+f*2.4;vec2 v=p+sl*z;if(dot(v,v)>uR*uR)continue;float sd=float(i)*3.+floor(ph)*11.,a=S(0.,.12,f)*pow(1.-f,1.2)*S(.40,.66,vn(v*.95+sd));if(a<.01)continue;float tr=circ(rot(float(i)*.785)*v,sd,px*(1.+z/dc),lv);c+=mix(hi,mid*2.4,S(.0,.8,f))*tr*a*.52;}
  // 液面斜数据格 + 流动扫描线
  float ks=2.6*exp2(floor(lv));vec2 gq=rot(.7854)*(p+N.xy*.16)*ks,gc=floor(gq),gf=abs(fract(gq)-.5);float gl=S(.5-.022-px*ks*.9,.5-px*ks*.2,max(gf.x,gf.y)),ch=h21(gc),tw=step(.80,h21(gc+floor(uT*7.+ch*9.)*3.1)),fill=step(.90,ch)*(.35+.65*tw);
  float sc=fract(gq.y/9.-uT*.85),sw=pow(1.-sc,10.)+pow(1.-fract(gq.x/14.+uT*.35),18.)*.7,gk=exp(-rr*rr*.8);c+=hi*(gl*(.016+.30*sw)+fill*(.020+.40*sw)*S(.42,.38,max(gf.x,gf.y)))*gk;
  // 气泡：越近液面越大
  for(int i=0;i<3;i++){float f=float(i),k2=(2.6+1.9*f)*exp2(floor(lv)*.8),z=1.6-.62*f;vec2 v=(p+sl*z)*k2;v.y-=uT*(.55+.25*f);v.x+=sin(v.y*1.3+f*4.)*.12;vec2 ci=floor(v),cf=fract(v)-.5;float h=h21(ci+f*31.);if(h>.84){vec2 o=(h22(ci+f*7.)-.5)*.5;float rad=.04+.11*fract(h*37.),bl=length(cf-o),e=px*k2;c+=hi*(S(rad*.42+e,0.,abs(bl-rad))*.50+S(rad*.34+e,0.,length(cf-o-vec2(-.35,.35)*rad))*1.5)*(.55-.12*f);}}
  c*=1.-.72*S(.42,1.02,rr);c+=hi*cu2*.045*(1.-rr*.6);c*=uGlow;
  c+=vec3(.34,.86,1.16)*sp*(.16+.46*uGlow)*uAmb+hi*cr*.13*uGlow+vec3(.40,1.10,1.32)*(rl*1.7+pow(cr,3.)*.10);
  c+=hi*S(.026+px,.0,abs(r-uR+.010))*.85*uGlow;c*=1.-S(.14,.02,uR-r)*.55*step(.02,uR-r);
 }
 if(uHeat>.001){
  // 熔光：域扭曲的对流；胞心白热上涌，胞界冷成红热壳纹，靠壁一圈凝成猩红
  float t=uT*.42;vec2 q=p*.92;vec2 w1=vec2(fbm(q*.8+vec2(t*.5,-t*.3)),fbm(q*.8+vec2(5.2-t*.35,1.3+t*.45)))-.5,w2=vec2(fbm(q*2.1+w1*2.6+t*.55),fbm(q*2.1+w1*2.6+vec2(8.3,2.8)-t*.6))-.5,u=q+w1*1.55+w2*.50+N.xy*.5;
  vec2 v1=voro(u*1.35,t*1.5),v2=voro(u*3.7+w2*1.6,t*2.2);float sh1=S(.0,.42,v1.y-v1.x),sh2=S(.0,.36,v2.y-v2.x),big=fbm(q*.62+w1*1.7+vec2(-t*.2,t*.16));
  float rd=1.-abs(2.*fbm(u*2.6+w1*3.+t*.3)-1.);rd=pow(rd,7.);
  float T=.30+.95*(big-.46)+.42*(1.-S(.08,.78,v1.x))*sh1+.13*(1.-S(.05,.6,v2.x))*sh2;T+=.30*exp(-rr*rr*3.6);T-=(1.-sh1)*.26*(1.2-T)+(1.-sh2)*.07+rd*.12;
  T-=(S(.62,1.0,rr)*(.50+.45*(fbm(p*2.6+t*.6)-.5)))*step(uR,8.);T+=cr*.60-max(-w.z,0.)*3.4;T=clamp(T,.02,1.1);
  float bm=clamp(dot(vec2(dFdx(T),dFdy(T))/max(px,1e-5),vec2(-.6,.6))*.05,-.45,.6);vec3 m=hot(T)*(1.+bm*(1.-S(.55,.85,T)));m+=vec3(1.,.86,.8)*sp*(1.-S(.45,.7,T))*.55;m+=vec3(3.6,2.9,2.6)*S(.04+px,.0,abs(r-uR+.015))*.35*step(uR,8.);
  c=mix(c,m*uGlow,uHeat);}
 // 浸在液里的人：随波折射，越深越被溶液吃掉
 if(uFs.y>0.){vec2 pf=p+(sl+N.xy*.62*(1.-uRfr))*uFs.x+gf_*.05;vec2 q=art(pf);float B=uDs.z;vec2 cell=floor(q/B),cc=(cell+.5)*B;float jit=h21(cell),f,al=0.;vec3 fc=vec3(0.);float th=thr(),ed=0.;float ll=max(log2(px/uFg.w)-.4,0.);
  if(uDs.w<.5){f=field(cc)+(jit-.5)*min(.16,th*.50);float zone=uDs.x>0.?S(th-min(.17,th*.34),th,f):0.;float row=floor(q.y/7.);float tear=step(.62,h21(vec2(row,floor(uT*22.))))*zone;q.x+=(h21(vec2(row,floor(uT*16.)+3.))-.5)*130.*tear*step(.001,uDs.x);
   if(f<th||uDs.x<=0.){if(zone>.30+.5*jit)q=cc;al=fal(q,ll);float o=B*.55*zone;fc=fcol(q,ll);if(zone>.02){vec3 a=fcol(q+vec2(o,0.),ll),b=fcol(q-vec2(o,0.),ll);fc=mix(fc,vec3(a.r*1.5,b.g,b.b*1.1),zone);al=max(al,max(fal(q+vec2(o,0.),ll),fal(q-vec2(o,0.),ll))*zone);}ed=zone*step(.72,jit+zone*.4);}}
  else{f=field(q)+(fbm(q*.011)-.5)*.42+(fbm(q*.045)-.5)*.13;if(f<th||uDs.x<=0.){al=fal(q,ll);fc=fcol(q,ll);ed=uDs.x>0.?S(th-.045,th,f):0.;}}
  vec2 e2=vec2(4.2,0.)*max(1.,px/uFg.w*.8);float ri=1.-min(min(fal(q+e2.xy,ll+1.),fal(q-e2.xy,ll+1.)),min(fal(q+e2.yx,ll+1.),fal(q-e2.yx,ll+1.)));
  float lu=luma(fc),cu3=cau(p*2.1+N.xy*2.3+9.);fc=mix(vec3(lu),fc,uFs.w)*uFs.z;fc*=1.+.55*cu3*exp(-uFs.x*.8);float dep=1.-exp(-uFs.x*1.35);
  vec3 cold=mix(fc*vec3(.60,.94,1.14),vec3(.02,.50,.80)*pow(lu,.8)*1.5+vec3(.0,.018,.034),sat(dep*.75+uDs.x*.45));float gli=.20+1.5*cu3;cold+=vec3(.05,.86,1.22)*pow(ri,1.5)*gli*.62+vec3(.30,1.02,1.34)*ed*1.2+vec3(.9,.03,.09)*ed*step(.93,jit)*2.;
  vec3 warm=mix(fc,hot(.50+.35*lu),sat(dep*.55));warm+=vec3(3.6,2.7,2.3)*ri*ri*.7+mix(vec3(1.9,.05,.07),vec3(4.4,3.7,3.3),S(.25,.9,ed))*step(.01,ed)*1.1;
  float A=al*uFs.y*(1.-uHeat*dep*.65);c=mix(c,mix(cold,warm,uHeat),A);}
 c+=mix(vec3(.55,1.1,1.2),vec3(1.4,1.15,1.05),uHeat)*uFl*(exp(-r*r*.55)*2.4+.30+cr*2.);
 if(uDark>0.)c*=1.-uDark;
 gl_FragColor=vec4(max(c,0.),1.);}`;

const FIGV = 'varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
const FIGF = FN + LIGHT + FIG + `varying vec3 vW; uniform vec3 uTop; uniform float uRimK;
void main(){vec2 q=art(vW.xy);float ll=max(log2(fwidth(vW.x)/uFg.w)-.35,0.);float a=fal(q,ll);if(a<.02)discard;vec3 c=fcol(q,ll);vec3 b=fcol(q,ll+1.7);c=max(c+(c-b)*.35,0.);float l=luma(c);c=mix(vec3(l),c,uFs.w);
 float px=max(1.,fwidth(vW.x)/uFg.w);float s=0.;vec2 tc=normalize(vec2(-vW.x,vW.y)+vec2(1e-4));for(int i=0;i<8;i++){float an=float(i)*.7854;vec2 d=vec2(cos(an),sin(an));s+=(1.-fal(q+d*7.*px,ll+.5))*.7+(1.-fal(q+d*20.*px,ll+2.))*.3;}s/=8.;float rm=S(.10,.62,s);
 float k=key(vW.xy)*.6+.4;c*=uFs.z*uTop*k;vec3 liq=uLiq*uGlow;c+=liq*rm*rm*uRimK+mix(vec3(.6,.95,1.),vec3(1.,.92,.88),uHeat)*pow(rm,5.)*uRimK*.55*uGlow;c+=liq*.030*l*uRimK;
 gl_FragColor=vec4(c,a*uFs.y);}`;

// 剥落的方块 / 火星、入液的水花：全部在顶点着色器里由 t 直接算出
const BITV = FN + FIG + `attribute vec2 aQ; attribute vec4 aR; uniform float uT,uHeat,uLv,uGl; uniform vec4 uTm; uniform vec4 uTg; uniform float uFz2; varying vec4 vC; varying vec2 vP; varying float vA;
void main(){vec2 cell=floor(aQ/uDs.z);float f=field(aQ)+(h21(cell)-.5)*.16;if(uHeat<.5&&f<.32)f=field(aQ)/(1.-(h21(cell)-.5)*.50);float a0=(1.12-f)/(1.12-uDs.y);float ts=uTm.x+(uTm.y-uTm.x)*a0;float al=fal(aQ,3.);vec2 d=vec2(aQ.x-uPin.x,uPin.y-aQ.y)*uFg.w;float c=cos(uFg.z),s=sin(uFg.z);vec2 b=uFg.xy+vec2(c*d.x-s*d.y,s*d.x+c*d.y);
 vec3 col=fcol(aQ,2.5);float sz=uDs.z*uFg.w*.5;vec3 p=vec3(b,uLv);float fa=0.;float rz=0.;vec2 str=vec2(1.);
 if(a0>1.0){float g=(uT-uTg.x-aR.z*.05)/(.17+.10*aR.w);if(uT>=uTg.x&&g<1.){g=clamp(g,0.,1.);float k=g*g*(3.-2.*g);vec2 to=uTg.yz+vec2((floor(aR.x*3.)-1.)*uTg.w+(aR.y-.5)*uTg.w*.55,(aR.w-.5)*uTg.w*.36);vec2 m=mix(b,to,k)+vec2(aR.y-.5,aR.z-.5)*sin(k*3.1416)*uTg.w*1.3;p=vec3(m,uLv);sz*=mix(1.,.30,k);fa=1.;col=mix(vec3(.07,.50,.66)*(.30+1.9*luma(col)),vec3(.10,.95,1.28),k);rz=(aR.x-.5)*sin(k*3.14)*1.6;}}
 else{float ag=uT-ts,L=mix(.22,.80,aR.x*aR.x);if(ag>=0.&&ag<L&&aR.w>.42){float k=ag/L;float ri=ag*(.9+2.2*aR.y)*(uHeat>.5?1.7:1.);p.z+=ri;p.xy+=b*.10*ri+vec2(aR.z-.5,aR.w-.5)*ag*(.5+.9*aR.y)+vec2(sin(ag*7.+aR.x*40.),cos(ag*6.+aR.w*31.))*.05*ag;fa=(1.-k)*(1.-k*.4);
   if(uHeat<.5){sz*=mix(1.,.22,k)*(.30+.62*fract(aR.w*9.7));col=mix(vec3(.10,.58,.76)*(.25+1.7*luma(col)),mix(vec3(.04,.72,1.05),vec3(.75,1.2,1.35),step(.75,aR.z)),S(.0,.30,k));if(aR.x>.965)col=vec3(1.6,.03,.09);}else{sz*=(.12+.22*aR.w*aR.w)*(1.-k*.5);col=mix(vec3(9.,7.,5.6),vec3(3.,.10,.10),S(.15,.75,k));str=vec2(1.,1.6+2.*aR.y);rz=aR.w*6.28;}}}
 if(al<.35)fa=0.;if(uTm.z>0.&&a0<=1.){vec2 fd=vec2(uFc.x-uPin.x,uPin.y-uFc.y)*uFg.w;vec4 fA=projectionMatrix*viewMatrix*vec4(uFg.xy+vec2(c*fd.x-s*fd.y,s*fd.x+c*fd.y),uLv,1.),fB=projectionMatrix*viewMatrix*vec4(p,1.);fa*=S(.80,1.20,length((fA.xy/fA.w-fB.xy/fB.w)*vec2(1.7778,1.))/(uTm.z*uFg.w*projectionMatrix[1][1]/fA.w));}vA=aR.x*.98;vC=vec4(col,fa*uFz2);vP=position.xy*2.;float cr=cos(rz),sr=sin(rz);vec2 o=position.xy*2.*sz*str;p.xy+=vec2(cr*o.x-sr*o.y,sr*o.x+cr*o.y);gl_Position=fa>0.?projectionMatrix*viewMatrix*vec4(p,1.):vec4(9.,9.,9.,1.);}`;
const BITF = `varying vec4 vC; varying vec2 vP; varying float vA; uniform float uHeat; void main(){vec2 q=abs(vP);float m=max(q.x,q.y);float w=fwidth(m);float a=smoothstep(1.,1.-w*1.5,m);if(uHeat>.5)a=smoothstep(1.,.2,length(vP));else if(vA>.70)a*=smoothstep(.80-w*2.,.80,m);gl_FragColor=vec4(vC.rgb,a*vC.a);}`;
const SPV = FN + `attribute vec4 aV,aS; uniform float uAge,uLv,uG; uniform vec4 uC,uClr; varying vec4 vC; varying vec2 vP; varying float vA;
void main(){float ag=uAge-aS.w;float L=aS.z;vec3 v=vec3(aV.xyz);vec3 p=vec3(uC.xy+v.xy*ag*(1.-ag*.18)+normalize(v.xy+1e-4)*uC.z,uLv+v.z*ag-uG*ag*ag);float k=ag/L;float on=step(0.,ag)*step(ag,L)*step(uLv-.02,p.z);float sz=aS.x*(1.-k*k*.6);float t=aS.y;
 vec3 col=t<.52?vec3(.05,.84,1.22):t<.93?vec3(.95,1.15,1.2):vec3(1.9,.03,.10);vC=vec4(col*(1.25-.5*k),(1.-k*k)*on*uC.w);if(uClr.z>0.){vec4 fA=projectionMatrix*viewMatrix*vec4(uClr.xy,uLv,1.),fB=projectionMatrix*viewMatrix*vec4(p,1.);vC.a*=S(.80,1.20,length((fA.xy/fA.w-fB.xy/fB.w)*vec2(1.7778,1.))/(uClr.z*projectionMatrix[1][1]/fA.w));}vA=fract(aV.w*7.31);vP=position.xy*2.;float r=aV.w*6.28+ag*(aV.w-.5)*5.*step(vA,.45);vec2 o=position.xy*2.*sz;p.xy+=vec2(cos(r)*o.x-sin(r)*o.y,sin(r)*o.x+cos(r)*o.y);gl_Position=on>0.?projectionMatrix*viewMatrix*vec4(p,1.):vec4(9.,9.,9.,1.);}`;

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const V3 = c => new THREE.Vector3(...c), CY = [.040, .78, 1.14], HT = [2.6, .16, .13];

/** 用法见文件头 */
export class Pool {
  constructor(g, { seed = 5 } = {}) {
    const T = texs(g), sc = this.scene = new THREE.Scene(), N = n => new Float32Array(n), R = rng(seed), u = v => ({ value: v }), D = THREE.DoubleSide; this.g = g; this.cam = new THREE.PerspectiveCamera(50, 16 / 9, .05, 60); this.pcam = this.cam.clone();
    const L = this.L = { uCam: u(new THREE.Vector3()), uLiq: u(V3(CY)), uKey: u(new THREE.Vector4()), uT: u(0), uHeat: u(0), uLv: u(-1.72), uGlow: u(1), uKeyK: u(1) };
    const F = this.F = { tFig: u(g.blank), uFz: u(new THREE.Vector2(1, 1)), uPin: u(new THREE.Vector2()), uFc: u(new THREE.Vector2(972, 291)), uFg: u(new THREE.Vector4()), uFs: u(new THREE.Vector4()), uDs: u(new THREE.Vector4()) };
    const rim = u(new THREE.Vector2(...RIM)), mk = (f, o, x = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: { ...L, ...o }, side: D, extensions: { derivatives: true }, ...x }), add = (geo, m, ro = 0) => { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; q.renderOrder = ro; sc.add(q); return q; };
    add(new THREE.RingGeometry(RIM[1] - .06, 17, 160, 1), mk(DECK, { tAl: u(T.paint.al), tPk: u(T.paint.pk), uRim: rim }));
    const [a, b] = RIM; this.mark = u(new THREE.Vector3()); add(lathe([[a, -.16], [a, .07], [a + .035, .105], [a + .47, .105], [a + .478, .085], [a + .497, .085], [a + .505, .105], [b - .05, .105], [b, .06], [b, -.04]], 320), mk(RIMF, { tSc: u(wrapS(scale(g))), tAl: u(T.steel.al), uRim: rim, uMark: this.mark }));
    add(lathe([[a + .02, FLOOR], [a + .02, 0]], 96), new THREE.MeshBasicMaterial({ color: 0x010304, side: D }));
    const pf = [[STEPS[0][0], FLOOR]]; STEPS.forEach(([r, z], i) => { pf.push([r, z]); pf.push([STEPS[i + 1]?.[0] ?? a + .01, z]); }); this.glass = add(lathe(pf, 288), mk(GLASS, {}, { transparent: true, depthWrite: false }), 6);
    this.rp = u(Array.from({ length: 8 }, () => new THREE.Vector4())); this.U = { uR: u(2.46), uAmb: u(1), uFl: u(0), uDark: u(0), uRfr: u(1), uRp: this.rp }; this.liq = add(new THREE.CircleGeometry(1, 160), mk(LIQ, { ...F, ...this.U }), 1);
    this.fig = add(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: FIGV, fragmentShader: FIGF, uniforms: { ...L, ...F, uTop: u(new THREE.Vector3(1, 1, 1)), uRimK: u(1) }, side: D, transparent: true, depthWrite: true }), 5);
    { const B = 26, q = quad(), Q = [], A = []; for (let y = 104; y < 1690; y += B) for (let x = 78; x < 1846; x += B) { Q.push(x + B / 2, y + B / 2); A.push(R(), R(), R(), R()); } q.setAttribute('aQ', new THREE.InstancedBufferAttribute(new Float32Array(Q), 2)); q.setAttribute('aR', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); q.instanceCount = Q.length / 2; this.bU = { uTm: u(new THREE.Vector4()), uTg: u(new THREE.Vector4()), uFz2: u(1), uGl: u(1) }; this.bits = add(q, new THREE.ShaderMaterial({ vertexShader: BITV, fragmentShader: BITF, uniforms: { ...L, ...F, ...this.bU }, transparent: true, depthTest: false, depthWrite: false, side: D }), 8); }
    { const n = 360, q = quad(), V = N(n * 4), Z = N(n * 4); for (let i = 0; i < n; i++) { const an = R() * TAU, big = R() ** 3, sp = .5 + 2.7 * R() ** 1.4, up = 1.4 + 6.4 * R() ** 1.7; V.set([Math.cos(an) * sp, Math.sin(an) * sp, up, R()], i * 4); Z.set([.007 + .020 * R() ** 2 + .034 * big, R(), .34 + .66 * R(), R() * .06], i * 4); } q.setAttribute('aV', new THREE.InstancedBufferAttribute(V, 4)); q.setAttribute('aS', new THREE.InstancedBufferAttribute(Z, 4)); q.instanceCount = n; this.sU = { uAge: u(-1), uLv: L.uLv, uG: u(5.4), uC: u(new THREE.Vector4()), uClr: u(new THREE.Vector4()), uHeat: L.uHeat }; this.spl = add(q, new THREE.ShaderMaterial({ vertexShader: SPV, fragmentShader: BITF, uniforms: this.sU, transparent: true, depthWrite: false, side: D }), 9); }
  }
  /** 相机：S=液面处每米像素，槽心落在画面 (px,py) */
  _aim(cam, c, lv) { const fov = c.fov ?? 50, f = 540 / Math.tan(fov * Math.PI / 360), d = f / (c.S ?? 145), roll = c.roll ?? 0, k = 1 / (c.S ?? 145), ox = -((c.px ?? 960) - 960) * k, oy = ((c.py ?? 540) - 540) * k, C = Math.cos(roll), s = Math.sin(roll); cam.fov = fov; cam.position.set((c.x ?? 0) + C * ox - s * oy, (c.y ?? 0) + s * ox + C * oy, lv + d); cam.rotation.set(0, 0, roll); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return f; }
  at(x, y, z = 0) { const v = new THREE.Vector3(x, y, z).project(this.cam), f = 540 / Math.tan(this.cam.fov * Math.PI / 360); return [(v.x * .5 + .5) * 1920, (.5 - v.y * .5) * 1080, f / Math.max(.01, this.cam.position.z - z)]; }
  /** 不渲染，只按状态摆好相机（取 at() 用） */
  aim(q) { this._aim(this.cam, q.cam || {}, q.level ?? -1.72); return this; }
  render(g, t, q = {}) {
    const lv = q.level ?? -1.72, L = this.L, F = this.F, U = this.U, k = q.key || {}, an = k.ang ?? 2.42, heat = q.heat ?? 0; this._aim(this.cam, q.cam || {}, lv);
    L.uCam.value.copy(this.cam.position); L.uT.value = t; L.uHeat.value = heat; L.uLv.value = lv; L.uGlow.value = q.glow ?? 1; L.uKey.value.set(Math.cos(an), Math.sin(an), k.d ?? .9, k.w ?? 1.25); L.uKeyK.value = k.k ?? 1; L.uLiq.value.set(...CY.map((v, i) => v + (HT[i] - v) * heat));
    const R = poolR(lv); U.uR.value = R; U.uAmb.value = q.amb ?? 1; U.uFl.value = q.flash ?? 0; U.uDark.value = q.dark ?? 0; U.uRfr.value = q.fig?.refr ?? 1; this.liq.scale.set(R, R, 1); this.liq.position.z = lv;
    this.rp.value.forEach((v, i) => { const r = q.rip?.[i]; r ? v.set(r[0], r[1], t - r[2], t >= r[2] ? r[3] ?? 1 : 0) : v.set(0, 0, -1, 0); }); this.mark.value.set(q.mark?.a ?? 0, q.mark?.k ?? 0, 0);
    const f = q.fig, A = f && getArt(f.id); this.fig.visible = this.bits.visible = false; F.uFs.value.set(0, 0, 1, 1);
    if (A?.ready) {
      const w = f.w ?? .0031, z = f.z ?? 0, d = f.dis, under = z < lv, dur = d ? d.t1 - d.t0 : 1, p = d ? clamp(d.p ?? (t - d.t0) / dur) : 0; F.tFig.value = A.tex; F.uFz.value.set(A.w, A.h); F.uPin.value.set(...(f.pin || [972, 760])); F.uFg.value.set(f.x ?? 0, f.y ?? 0, f.rot ?? 0, w); F.uFs.value.set(Math.max(0, lv - z), f.a ?? 1, f.exp ?? 1, f.sat ?? 1); F.uDs.value.set(p, d?.keep ?? .13, d?.block ?? 26, d?.mode === 'burn' ? 1 : 0); this.fig.material.uniforms.uRimK.value = f.rim ?? 1; this.fig.material.uniforms.uTop.value.set(...(f.top || [1, 1, 1]));
      if (!under) { this.fig.visible = (f.a ?? 1) > 0; const c = Math.cos(f.rot ?? 0), s = Math.sin(f.rot ?? 0), pn = F.uPin.value, ox = (A.w / 2 - pn.x) * w, oy = (pn.y - A.h / 2) * w; this.fig.position.set((f.x ?? 0) + c * ox - s * oy, (f.y ?? 0) + s * ox + c * oy, z); this.fig.rotation.z = f.rot ?? 0; this.fig.scale.set(A.w * w, A.h * w, 1); }
      if (d && t >= d.t0) { this.bits.visible = true; this.bU.uTm.value.set(d.t0, d.t1, d.clear ?? 0, 0); const G = d.gather; this.bU.uTg.value.set(G?.t ?? 1e9, G?.x ?? 0, G?.y ?? 0, G?.cw ?? .3); this.bU.uFz2.value = d.bits ?? 1; }
      if (!under) F.uFs.value.y = 0, this.fig.material.uniforms.uFs = { value: new THREE.Vector4(0, f.a ?? 1, f.exp ?? 1, f.sat ?? 1) }; else if (d?.gather && t >= d.gather.t) F.uFs.value.y = 0;
    }
    const s = q.splash; this.spl.visible = !!s && t >= s.t0 && t < s.t0 + 1.4; if (this.spl.visible) { this.sU.uAge.value = t - s.t0; this.sU.uC.value.set(s.x ?? 0, s.y ?? 0, s.r ?? .25, s.k ?? 1); this.sU.uClr.value.set(...(s.clear || [0, 0, 0]), 0); }
    let mb; if (q.prev) { this._aim(this.pcam, q.prev, lv); mb = { cam: this.pcam, k: q.mbk ?? .7 }; }
    g.scene3d(this.scene, this.cam, { bg: [.002, .003, .004], exp: q.exp ?? 1, con: q.con ?? 1.04, sat: q.sat ?? 1, bloom: q.bloom ?? { k: .34, thr: .95 }, mb, dof: q.dof ? { f: q.dof.f ?? this.cam.position.z - lv, a: q.dof.a ?? 10, max: q.dof.max ?? 14 } : undefined });
  }
}
