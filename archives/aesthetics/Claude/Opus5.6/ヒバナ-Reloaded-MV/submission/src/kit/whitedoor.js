/**
 * 烧白的门（L20 顶点 → L21 推入）：开场那条走廊里，防爆门整块烧成炽白矩形，两壁与肋柱逆光成暗轮廓。
 *   import { whiteDoor, teleCam, doorRect, feet, flare, sweep, ERODE } from '../kit/whitedoor.js';
 * teleCam(d)                     以她脚下为锚的长焦机位（脚永远落在 y=627），d = 再往前推的米数
 * whiteDoor(g, cam, { lit 1 走廊受光, fl 眩光参数（压在人之后）, fog 白雾 0..1, rays 放射光 0..2, dark 人的墨度, face 0..1 脸从剪影里读出来的程度（中灰、压掉脸上的轮廓光，留住眼神）, heart, mid(){…画在人之后、放射光之前的字} })
 *                                返回 { door:[x0,y0,x1,y1], c:[门心], foot:[x,y], ppm }
 * flare(g,{ x,y,k,w,on 亮底=1 })  横贯门心的宽银幕白红眩光        sweep(g,{ x,y,k })  横向拉长、自左向右扫过的炽白眩光
 */
import { corridor, DOOR } from './corridor.js';
import { makeCam, project } from '../core/stage3d.js';

const FOV = 21.66, DROP = 87, WHO = 2.32;                                                         // WHO：与 corridor 的 who 同高（米，整幅画布）
export const teleCam = (d = 0, fov = FOV) => { const f = fov * Math.PI / 360, dist = 18.22 - d, ppm = 540 / (Math.tan(f) * dist), sl = (.026 + DROP / ppm - 1.55) / dist; return makeCam([0, 1.55, 19 - d], [0, 1.55 + sl * (19 - d), 0], fov); };
export const doorRect = cam => { const a = project(cam, [-1.11, 2.715, .125]), b = project(cam, [1.11, .004, .125]); return [a[0], a[1], b[0], b[1]]; };
export const feet = cam => { const a = project(cam, [0, .026, DOOR.whoZ]), b = project(cam, [0, 1.026, DOOR.whoZ]); return [a[0], a[1], a[1] - b[1]]; };

const DOORF = `uniform vec4 uD,uK; void main(){vec2 q=max(uD.xy-P,P-uD.zw);float d=max(q.x,q.y);vec2 o2=max(q,0.);float od=length(o2);float a=S(.8,-.8,d);float sc=(uD.z-uD.x)/340.;vec3 c=vec3(2.3,2.28,2.26)*a;c+=vec3(1.,.97,.96)*exp(-od/(5.*sc))*.30*(1.-a)*uK.x+vec3(.95,.97,1.)*exp(-od/(150.*sc))*.10*(1.-a)*uK.x;c+=vec3(1.,.10,.16)*exp(-pow((d-4.*sc)/(4.*sc),2.))*uK.y*(1.-a);o=vec4(c,a);}`;
const RAYS = `uniform vec4 uC,uK,uD; void main(){vec4 b=src(P);vec2 d=uC.xy-P;float r=length(d);vec2 u=d/max(r,1.);float j=h21(P+uT*61.);vec3 acc=vec3(0.);float w=0.;for(int i=0;i<26;i++){float k=(float(i)+j)/26.;vec3 s=src(P+d*k*uK.y).rgb;float l=luma(s);float g=pow(1.-k,.8);acc+=s*S(uK.z,uK.z+.35,l)*g;w+=g;}acc/=w;float n=.62+.75*pow(vn(u*11.+3.),2.)+.45*pow(vn(u*37.+9.),3.);vec2 q2=max(max(uD.xy-P,P-uD.zw),0.);float od=length(q2)/(uD.z-uD.x);float kp=mix(.03,1.,S(.0,.62,od));o=vec4(b.rgb+acc*uK.x*n*kp*vec3(1.,.985,.975),1.);}`;

export function whiteDoor(g, cam, { lit = 1, fog = .5, rays = .6, dark = 1, face = .9, heart = 1, fig = 1, mid, edge = .4, exp = 1.2, thr = .92, reach = .9, pt = 3, hot = 2.2, fl = null } = {}) {
  corridor(g).render(g, cam, { tubes: [0, 0, 0, 0, 0, 0, 0], strip: 0, lamp: 0, spot: 0, env: .10, hemi: .05, haze: 0, heart: null, who: null, hot: { k: hot }, fogc: [.9 * fog + .012, .95 * fog + .016, 1.0 * fog + .02], fogd: .02, spots: [{ p: [0, 1.4, -.5], t: [0, .8, 10], c: [1, 1, 1], k: 160 * lit, ang: 1.2, pen: .6 }], points: [{ p: [0, 1.2, 1.5], k: pt * lit }] }, { exp, bloom: { k: .12, thr: 1 } });
  const D = doorRect(cam), C = [(D[0] + D[2]) / 2, (D[1] + D[3]) / 2], [fx, fy, ppm] = feet(cam);
  g.gen(DOORF, { uD: D, uK: [1, edge, 0, 0] }, 'over', 'wd.door');
  if (fl) flare(g, { x: C[0], y: C[1], ...fl });
  // 门上的冷心：逆光的暗晶，边沿被门光舔亮
  if (heart > 0) { const h = project(cam, DOOR.heart), hp = project(cam, [0, DOOR.heart[1] + 1, DOOR.heart[2]]), pm = h[1] - hp[1]; g.art('P10', { pin: [768, 768], x: h[0], y: h[1], s: pm * 1.08 / 1536 * heart, sat: 0, con: 1.6, exp: .135, mul: [.80, .96, 1.08], sharp: .6, rim: { c: [1.1, 1.12, 1.14], w: 2.4, k: 1.2, dir: [0, 1] } }); }
  // 人：灼目门光前的暗剪影，锋利冷白亮边；脸上留一点看得见的神情
  if (fig > 0) { const s = ppm * WHO / 1840; g.gen('uniform vec4 uS; void main(){vec2 q=(P-uS.xy)/uS.z;float a=exp(-pow(length(q*vec2(1.,3.4)),2.)*2.2)*.55;float l=exp(-pow(q.x/(.30+.25*max(q.y,0.)),2.)*2.)*S(-.02,.03,q.y)*exp(-max(q.y,0.)*1.1)*.62;o=vec4(vec3(.02),sat(max(a,l)*uS.w));}', { uS: [fx, fy, ppm * .78, dark] }, 'over', 'wd.shadow');
    g.art('X01', { pin: [627, 1767], x: fx, y: fy, s, sat: .12, con: 1.2, exp: .105, mul: [.88, .97, 1.05], sharp: .5, lod: -.8, u: { uFc: [face, 0] }, fx: 'float hd=S(1.,.62,length((px-vec2(682.,326.))/vec2(88.,92.)));float fl=luma(t.rgb/max(a,.02));float f1=luma(textureLod(tMap,uv,1.).rgb);float ey=max(S(1.,.45,length((px-vec2(645.,308.))/vec2(37.,23.))),S(1.,.45,length((px-vec2(716.,295.))/vec2(23.,25.))));vec3 fv=vec3(.95,1.,1.03)*mix(.02+.48*pow(fl,1.6),.006+.58*pow(f1,3.4),ey);c=mix(c,fv,hd*uFc.x);float w1=1.-aAt(uv,2.2);float w2=1.-aAt(uv,3.8);c+=vec3(1.05,1.12,1.16)*(w1*.95+w2*w2*.8)*(1.-hd*.94);' }); }
  mid?.({ door: D, c: C, foot: [fx, fy], ppm });
  if (rays > 0) g.pass(RAYS, { uC: [...C, 0, 0], uD: D, uK: [rays, reach, thr, 0] }, 'wd.rays');
  return { door: D, c: C, foot: [fx, fy], ppm };
}

export function flare(g, { x = 960, y = 540, k = 1, w = 900, on = 0 } = {}) {
  if (k <= 0) return;
  g.gen('uniform vec4 uF; uniform float uOn; void main(){vec2 d=P-uF.xy;float ax=abs(d.x)/uF.w;float ay=abs(d.y);float th=.8+.5*vn(vec2(P.x*.004,3.));float core=exp(-ay/(1.5*th))*exp(-ax*1.35);float md=exp(-ay/7.)*exp(-ax*2.2)*.6;float rd=exp(-pow(ay/16.,1.4))*exp(-ax*1.25)*.46+exp(-ay/60.)*exp(-ax*2.)*.10;vec3 c=vec3(1.7,1.6,1.58)*core+vec3(1.3,.92,.93)*md+vec3(1.,.045,.12)*rd*mix(1.,.62,uOn);float a=sat(rd*1.1)*uOn;o=vec4(c*uF.z,a*uF.z);}', { uF: [x, y, k, w], uOn: on }, 'over', 'wd.flare');
}
export function sweep(g, { x, y, k = 1 } = {}) {
  if (k <= 0) return;
  g.gen('uniform vec4 uF; void main(){vec2 d=P-uF.xy;float tl=d.x<0.?760.:210.;float ax=abs(d.x)/tl;float ay=abs(d.y);float core=exp(-ay/(4.+22.*exp(-ax*2.6)))*exp(-ax*1.25);float bd=exp(-pow(d.x/150.,2.))*exp(-ay/330.)*.55;float gl=exp(-length(d*vec2(.45,1.))/120.)*.9;vec3 c=vec3(2.,1.96,1.94)*(core*1.3+gl)+vec3(1.4,1.3,1.3)*bd+vec3(1.,.06,.14)*exp(-pow((ay-26.)/6.,2.))*exp(-ax*1.4)*.4;o=vec4(c*uF.z,sat(core+bd*.5)*uF.z*.4);}', { uF: [x, y, k, 0] }, 'over', 'wd.sweep');
}
/** 字被门光蚀边：朝光的一侧啃掉一线、泛白。给 g.ink 的 fx；u: { uEr:[光心x,光心y,强度,0] }，画布为整幅时使用 */
export const ERODE = 'vec2 er=uEr.xy-scr;er/=max(length(er),1.);vec2 e1=er*vec2(1./1920.,1./1080.);float near=tx(uv+e1*3.).a,far2=tx(uv+e1*9.).a;float nz=vn(scr*.23)*.6+vn(scr*.6)*.4;float bite=S(.0,.9,(1.-near)*1.1+(nz-.55)*.9)*uEr.z;c=mix(c,vec3(1.7,1.62,1.6)*tx(uv).a,sat((1.-far2)*.62*uEr.z*(.5+nz*.8)));m*=1.-bite*.85;';
