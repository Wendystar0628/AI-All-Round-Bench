/**
 * 熔光面（L14）：俯视槽里的一轮「熔化的太阳」——白热的芯、米粒状对流胞、胞间红热壳纹、靠壁冷成猩红，全部自发光。叠在 kit/pool.js 的槽体之上（槽体给金属口、玻璃阶和它们的受光）。
 *   import { sunDisc, meltFig, charGlyph } from '../kit/moltensun.js';
 *   sunDisc(g,{ x,y,R, heat 0..1.6, rings:[[x,y,t0,k]≤3], over:0..1 漫出槽口后铺满的半径比(px 用 over*1500), white 0..1 })
 *   meltFig(g,id,{ pin,x,y,s,rot, sink 0..1 下沉（被上层光吃淡）, melt 0..1 化开进度（四肢末端/发梢先，躯干头部最后）, core:[px,py], k })
 *   charGlyph(g,ch,{ x,y,size,rot, burn 0..1 烧蚀进度, a, hot })  焦黑大字：炭面龟裂、边缘烧亮、从边往里蚀掉
 * 着色全部只在「白 → 粉白 → 猩红」之间走，不经过橙黄。
 */
import { chunk4 } from './fx.js';
import { glyph } from '../core/type.js';

const RAMP = `vec3 ramp(float T){vec3 c=mix(vec3(.34,.008,.03),vec3(.90,.04,.10),S(.0,.36,T));c=mix(c,vec3(1.04,.24,.27),S(.32,.60,T));c=mix(c,vec3(1.12,.70,.68),S(.54,.82,T));c=mix(c,vec3(1.18,1.02,.99),S(.76,1.02,T));c=mix(c,vec3(1.75,1.70,1.66),S(.98,1.34,T));return c;}`;
const CELL = `vec2 wor(vec2 p,float t){vec2 n=floor(p),f=p-n;float a=9.,b=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),h=h22(n+g);vec2 o_=.5+.40*sin(t+TAU*h);float d=length(g+o_-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b);}`;
export function sunDisc(g, { x, y, R, heat = 1, rings = [], over = 0, white = 0, seed = 0, a = 1 }) {
  const Q = []; for (let i = 0; i < 3; i++) { const r = rings[i], dt = r ? g.t - r[2] : -1; Q.push(r ? r[0] : 0, r ? r[1] : 0, dt, r && dt >= 0 ? r[3] : 0); }
  g.gen(`uniform vec4 uD,uK,uRg[3]; ${RAMP}${CELL} void main(){vec2 d=P-uD.xy;float px=length(d),r=px/uD.z;float Ro=uK.y;float an=atan(d.y,d.x);
    float fr=Ro>0.?Ro*(.93+.14*vn(vec2(cos(an),sin(an))*2.3+3.)+.05*vn(vec2(cos(an),sin(an))*9.)):0.;float m=max(S(1.002,.996,r),Ro>0.?S(fr+2.,fr-2.,px):0.);float halo=exp(-max(px-max(uD.z,fr),0.)/70.)*.30+exp(-max(px-max(uD.z,fr),0.)/260.)*.10;
    if(m<=0.&&halo<.004){o=vec4(0.);return;}
    vec2 q=d/470.;float t=uT;float mu=sqrt(max(1.-min(r,1.)*min(r,1.)*.985,0.));if(Ro>0.)mu=mix(mu,1.,S(-20.,140.,fr-px));
    vec2 sw=q*rot(.9*exp(-dot(q,q)*1.2)+t*.05);vec2 w=vec2(fbm(sw*1.35+vec2(t*.16,uK.w)),fbm(sw*1.35+vec2(5.2,-t*.13)))-.5;vec2 w2=vec2(fbm(sw*2.6+w*3.2+vec2(1.7,t*.22)),fbm(sw*2.6+w*3.2+vec2(8.3,-t*.19)))-.5;
    float big=fbm(sw*1.25+w*2.4+w2*.9);vec2 qa=q*17.+w*7.+w2*5.;vec2 gr=wor(qa,t*2.6);float gran=1.-gr.x*1.18;vec2 g2=wor(qa*.42+3.,t*1.4);float cell=1.-g2.x*1.05;
    float strand=1.-abs(vn(sw*vec2(2.3,3.1)+w*4.6+w2*2.4+vec2(t*.2,9.))*2.-1.);float strand2=1.-abs(vn(sw*6.4+w2*7.+w*3.-t*.25)*2.-1.);
    float T=.31+.50*pow(mu,.62)+(big-.46)*1.30*mix(1.25,.78,mu)+(gran-.42)*.30+(cell-.45)*.26;T-=.42*pow(strand,9.)*S(.62,.34,big);T-=.20*pow(strand2,14.)*(1.-mu*.6);T+=.30*pow(1.-abs(vn(sw*3.6-w*4.+w2*3.+t*.14)*2.-1.),12.);
    T=T*(.70+.32*uK.x)+.34*(uK.x-1.);T+=.14*exp(-dot(q,q)*2.);float rim_=S(.86,1.,r)*step(Ro,1.);T=mix(T,T*.38+.02,rim_);
    float rz=0.;for(int i=0;i<3;i++){if(uRg[i].w<=0.)continue;float l=length(P-uRg[i].xy),dt=uRg[i].z;for(int k=0;k<3;k++){float s=dt-float(k)*.075;if(s<0.)continue;float rr=1150.*s*(1.-s*.32),wd=15.+34.*s;float e=(l-rr)/wd;float am=uRg[i].w*exp(-s*2.1)*(1.-float(k)*.18);T+=am*(.95*exp(-e*e)-1.75*exp(-(e+2.1)*(e+2.1)*.55)-.55*exp(-(e-1.9)*(e-1.9)));rz+=am*exp(-e*e);}}
    T=max(T,.02);vec3 c=ramp(T);c+=vec3(.9,.86,.84)*rz*.6;
    float sp=pow(vn(q*vec2(7.,24.)*rot(.5)+w*9.+vec2(t*.5,0.)),9.)*S(.45,.8,T);c+=vec3(1.,.92,.90)*sp*.8;
    float men=exp(-pow((r-.991)*uD.z/2.2,2.))*step(Ro,1.);c+=vec3(1.5,1.15,1.08)*men;c=mix(c,ramp(.10),exp(-pow((r-.972)*uD.z/9.,2.))*.55*step(Ro,1.));
    if(Ro>0.){float e=exp(-pow((px-fr)/5.,2.));c+=vec3(1.6,1.1,1.05)*e;c=mix(c,ramp(.16),exp(-pow((px-fr+22.)/13.,2.))*.6);}
    c=mix(c,vec3(1.7),uK.z);o=vec4(c*m+vec3(.95,.10,.14)*halo*(1.-m)*uK.x,m*1.)*uD.w;}`,
    { uD: [x, y, R, a], uK: [heat, over * 1500, white, seed], uRg: chunk4(Q) }, 'over', 'sun.disc');
}

export function meltFig(g, id, { pin = [972, 760], x, y, s, rot = 0, sink = 0, melt = 0, core = [972, 430], k = 1, a = 1 }) {
  g.art(id, { pin, x, y, s, rot, a, sat: .05, con: 1.18, exp: .70, mul: [.90, .97, 1.02], lod: sink * 2.0 - .3, sharp: .3 * (1 - sink), u: { uMe: [melt, sink, k, 0], uC: core },
    fx: `vec2 qd=(px-uC)/vec2(860.,1180.);float fd=length(qd);float nz=fbm(px*.0062)+.35*fbm(px*.021+7.)-.62;fd+=nz*.34;float th=mix(1.42,.16,uMe.x);float e=(th-fd);float keep=S(-.004,.012,e);
      float wr=1.-aAt(uv,3.6),w2=1.-aAt(uv,1.9);c+=vec3(1.30,1.10,1.05)*(wr*wr*.85+w2*.62)*uMe.z;c=mix(c,c*vec3(1.25,.92,.92)+vec3(.20,.03,.05),uMe.y*.6);
      float hot=exp(-max(e,0.)/.030)*step(.001,uMe.x);float rdl=exp(-pow((e-.006)/.008,2.))*step(.001,uMe.x);c=mix(c,vec3(1.9,1.72,1.66),sat(hot*1.15));c=mix(c,vec3(1.15,.05,.10),rdl*.9);
      float up=S(.25,.95,vn(px*.010+uT*.7)*.6+vn(px*.027-uT*.5)*.5);float cr_=exp(-dot(qd,qd)*3.2);a*=keep*(1.-uMe.y*mix(.42,1.,up)*(1.-.45*cr_));` });
}

export function charGlyph(g, ch, { x, y, size, rot = 0, burn = 0, a = 1, hot = 1, seed = 1, blur = null }) {
  const N = 1024, EM = 840, tex = g.still('sun.char' + ch, N, N, c => { c.translate(N / 2, N / 2); c.fillStyle = '#fff'; glyph(c, ch, EM, { weight: 900 }); });
  g.tex(tex, { x, y, w: size / EM * N, h: size / EM * N, rot, a, blur, u: { uB: [burn, hot, seed, 0] },
    fx: `vec2 q=uv*9.;float n=fbm(q+uB.z)+.30*vn(q*4.3);float lo=textureLod(tMap,uv,4.6).a;float e=lo*1.02+(n-.62)*.55;float th=mix(-.02,1.22,uB.x);float k=S(th,th+.03,e);
      float cr=1.-abs(vn(uv*15.+uB.z)*2.-1.);cr=pow(cr,14.);float cr2=pow(1.-abs(vn(uv*34.+9.)*2.-1.),12.);vec3 ck=vec3(.020,.016,.018)*(.5+1.1*vn(uv*60.));ck+=vec3(.95,.05,.10)*(cr*.85+cr2*.25)*uB.y*S(.98,.55,lo+.3*(1.-uB.x));
      float ed=S(.95,.45,textureLod(tMap,uv,3.).a);ck=mix(ck,vec3(1.10,.07,.13)*uB.y,ed*.55);float fr=exp(-max(e-th,0.)/.045);ck=mix(ck,vec3(1.9,1.55,1.5),sat(fr*1.2)*step(.002,uB.x));ck=mix(ck,vec3(1.1,.05,.1),exp(-pow((e-th-.10)/.035,2.))*.7*step(.002,uB.x));a*=k;c=ck*a;` });
}
