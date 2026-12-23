/**
 * 碎镜（K 段全程）。坐标单位都是画面像素，除非另注；全是 t 的纯函数，不留跨帧状态。
 *
 * —— 平面：直接画在当前图层上 ——
 * glassWeb(seed,{cx,cy,n,rad,a0,a1,skip,fork}) → {rays,arcs,cells}      以 (cx,cy) 为击点的玻璃裂纹网（a0/a1 可只取一个扇面）
 * webTex(g,key,web,{w,near,far,fade}) → {line,cell}                    静态纹理：line = R 裂线 / G 断面反光 / B 贴边暗线；cell = 每块碎面的错位与明暗
 * shatter(g,tex,{cx,cy,R,amp,ca,shade,line,flake,red,glow,ring:[半径,强度]})  读底图：碎面错位折射 + 裂线 + 冲击波
 * star(g,x,y,len,k,{red})                                              白芯十字星芒
 * bladeRing(g,tex,{cx,cy,r0,len,flash,a,red,seed,face:[x,y],zoom,spin,dim:[x,y,半径,余亮]})  一圈尖朝中心的向心刃镜，镜面映着 tex（当帧人物层）的一截倒影；dim 圈出一块压暗给字让位
 * glassReticle(g,{x,y,R,rot,tiles:[[scale,flash,alpha,lit]×10],blade:[进场0..1,微光],red,a,ring,sweep(环自正上方顺时针扫出 0..1),sheen})  玻璃准星（环 + 十枚字牌 + 四片刃桩），读底图折射；字由调用方自己写
 * TILE_A(i)                                                            第 i 枚字牌的方位角（自正上方顺时针，弧度）
 *
 * —— 三维：自带场景，或把 .obj 放进任意 scene3d 场景 ——
 * spray(g,[{x,y,dt,n≤150,ang,spread,v:[..],z:[..],size:[..],life,drag,seed,r0,twist,col,skew,avoid:[x,y,半径]}] 至多 4 把,{sil(纯色剪影),gain:[r,g,b](剪影颜色),dof,a,col})  三维镜刃迎面飞散
 * new MirrorShard(g,[[x,y,e]…],{th,bevel,seed,dust,bow})               一片厚玻璃碎镜，.set({…}) 每帧给倒影/裂纹/字/断电，见类注释
 * new EyeGrains(凸轮廓,{n,hit,eyes,seed,depth,k}).render(g,tex,{dt,kt,ring,dof,bloom,a})   一片镜子炸成的悬停碎粒，可再被吸成圆环
 * mirrorBits([[x,y,z,半径,倾x,倾z,种子]…])                              满地细碎镜屑（米），.set({grade,sky,bar})
 * crackTex(g,key,主裂折线,[分叉…],{w,h,lw,seed})                        一道横贯主裂 + 分叉的纹理，给 MirrorShard 的 crack
 * glassDust(g) · rough(折线,rng,step,amp) · clipConvex(多边形,凸形)       尘痕纹理 · 折线抖细 · 凸形裁切
 */
import { THREE } from '../core/gfx.js';
import { rng, clamp, lerp, TAU } from '../core/time.js';
import { voronoi } from './shards.js';

const last = a => a[a.length - 1], v4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);

// ================================================================ 裂纹网
export function glassWeb(seed, { cx = 960, cy = 540, n = 14, rad = [22, 54, 104, 178, 286, 436, 640, 920, 1320, 1800], a0 = 0, a1 = TAU, ja = .15, jr = .34, skip = .27, fork = .16, bow = .05 } = {}) {
  const R = rng(seed), wrap = a1 - a0 > TAU - .01, rays = [], arcs = [], cells = [], P = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r], D = p => Math.hypot(p[0] - cx, p[1] - cy);
  const kink = (p, q, k) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 36) return []; const m = .32 + R() * .36, o = (R() - .5) * k * L; return [[lerp(p[0], q[0], m) - (q[1] - p[1]) / L * o, lerp(p[1], q[1], m) + (q[0] - p[0]) / L * o]]; };
  const born = (a, node, w) => { const ray = { a, w, pts: [[...node, D(node)]] }; rays.push(ray); return { a, ray, node }; };
  let act = Array.from({ length: n }, (_, i) => born(a0 + (a1 - a0) * ((i + .5 + (R() - .5) * .66) / n), [cx, cy], R() < .36 ? 1.5 + R() * .7 : .55 + R() * .5)), inner = act.map(() => null), grp = act.map((_, i) => i), gid = n;
  rad.forEach((r0, j) => {
    for (const q of act) { q.a += (R() - .5) * ja * (j < 2 ? 2 : .9); const p1 = P(q.a, r0 * (1 + (R() - .5) * jr)); q.seg = [q.node, ...kink(q.node, p1, .11), p1]; for (const v of q.seg.slice(1)) q.ray.pts.push([v[0], v[1], D(v)]); }
    const nx = [], ni = [], ng = [], m = act.length;
    for (let i = 0; i < m; i++) {
      const A = act[i], pa = last(A.seg), keepA = { a: A.a, ray: A.ray, node: pa }; nx.push(keepA); if (!wrap && i === m - 1) break;
      const B = act[(i + 1) % m], pb = last(B.seg), end = j === rad.length - 1, sp = !end && j > 1 && R() < fork, sk = !sp && !end && j > 0 && R() < skip, c = [lerp(pa[0], pb[0], .5), lerp(pa[1], pb[1], .5)], md = [lerp(c[0], cx, bow * R()), lerp(c[1], cy, bow * R())];
      const edge = sp ? [pa, md, pb] : [pa, ...kink(pa, pb, .13), pb], base = inner[i] || (A.seg[0] === B.seg[0] || j === 0 ? [A.seg[0]] : [A.seg[0], B.seg[0]]);
      cells.push({ g: grp[i], j, r: r0, poly: [...base, ...B.seg.slice(1), ...[...edge].reverse().slice(1), ...[...A.seg].reverse().slice(1, -1)] }); if (!sk && !end) arcs.push({ pts: edge, r: r0, w: .5 + R() * .7 });
      if (sp) { const C = born(Math.atan2(md[1] - cy, md[0] - cx), md, .5 + R() * .4); nx.push(C); ni.push([pa, md], [md, pb]); ng.push(gid++, gid++); } else { ni.push(edge); ng.push(sk ? grp[i] : gid++); }
    }
    act = nx; inner = ni; grp = ng;
  });
  return { cx, cy, rays, arcs, cells, seed };
}
/** 裂纹网 → 两张静态纹理 */
export function webTex(g, key, web, { w = 1, near = 4.4, far = 1.15, fade = 760 } = {}) {
  const R = rng(web.seed + 91), lw = r => lerp(near, far, Math.pow(clamp(r / fade), .55)) * w;
  const line = g.still(key + '.l', 1920, 1080, c => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 1920, 1080); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    const seg = (a, b, col, W, dx = 0, dy = 0) => { c.strokeStyle = col; c.lineWidth = W; c.beginPath(); c.moveTo(a[0] + dx, a[1] + dy); c.lineTo(b[0] + dx, b[1] + dy); c.stroke(); };
    // 断面：裂线一侧被看见的一窄条斜茬，两端收尖
    const flake = (a, b, k) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 26) return; const s = R() < .5 ? -1 : 1, nx = -(b[1] - a[1]) / L * s, ny = (b[0] - a[0]) / L * s, h = (3 + 17 * R() * R()) * k, p = .1 + .3 * R(), q = p + .25 + .4 * R(), at = (u, o) => [lerp(a[0], b[0], u) + nx * o, lerp(a[1], b[1], u) + ny * o], A = at(p, 0), B = at(q, 0), M = at(lerp(p, q, .3 + .4 * R()), h), v = Math.round(60 + 195 * R()), gr = c.createLinearGradient(...A, ...M); gr.addColorStop(0, `rgb(0,${v},0)`); gr.addColorStop(1, `rgb(0,${Math.round(v * .16)},0)`); c.fillStyle = gr; c.beginPath(); c.moveTo(...A); c.lineTo(...M); c.lineTo(...B); c.fill(); };
    for (const r of web.rays) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], m = (a[2] + b[2]) / 2, W = lw(m) * r.w; seg(a, b, '#00f', W * .9 + 1.2, 1.6 + W * .35, 1.2 + W * .3); seg(a, b, '#f00', W); if (R() < .72) flake(a, b, clamp(r.w)); }
    for (const q of web.arcs) for (let i = 1; i < q.pts.length; i++) { const a = q.pts[i - 1], b = q.pts[i], W = lw(q.r) * q.w * .82; seg(a, b, '#00f', W * .8 + 1, 1.3, 1.1); seg(a, b, '#f00', W); if (R() < .4) flake(a, b, .7); }
    // 击点：压碎的细茬
    for (let i = 0; i < 90; i++) { const a = R() * TAU, r = 3 + 34 * R() * R(), s = 3 + 9 * R(), x = web.cx + Math.cos(a) * r, y = web.cy + Math.sin(a) * r, q = R() * TAU; c.fillStyle = `rgb(${Math.round(R() * 150)},${Math.round(80 + 170 * R())},0)`; c.beginPath(); c.moveTo(x + Math.cos(q) * s, y + Math.sin(q) * s); c.lineTo(x + Math.cos(q + 2.2) * s * .6, y + Math.sin(q + 2.2) * s * .6); c.lineTo(x + Math.cos(q + 4) * s * .7, y + Math.sin(q + 4) * s * .7); c.fill(); }
  });
  return { line, get cell() { return g.still(key + '.c', 1920, 1080, c => { // 碎面图用到才画
    c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, 1920, 1080); c.lineJoin = 'round';
    for (const q of web.cells) { const H = rng(q.g * 7.7 + web.seed), ce = q.poly.reduce((s, p) => [s[0] + p[0] / q.poly.length, s[1] + p[1] / q.poly.length], [0, 0]), a = Math.atan2(ce[1] - web.cy, ce[0] - web.cx) + (H() - .5) * 2.6, m = .35 + .65 * H(), sh = H(); c.fillStyle = c.strokeStyle = `rgb(${Math.round(128 + Math.cos(a) * m * 127)},${Math.round(128 + Math.sin(a) * m * 127)},${Math.round(sh * 255)})`; c.lineWidth = 1.4; c.beginPath(); q.poly.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill(); c.stroke(); }
  }, false); } };
}
/** 把当前画面打碎：每块碎面微错并带一点色散与明暗差，裂线白芯、透一线猩红；ring 为向外荡开的白红冲击波 */
export function shatter(g, T, { cx = 960, cy = 540, R = 3000, amp = 15, ca = .35, shade = .34, line = 1, flake = .55, red = .5, glow = .25, ring = [0, 0] } = {}) {
  g.pass(`uniform sampler2D uLn,uCl; uniform vec4 uA,uB,uD; void main(){vec2 d=P-uA.xy;float l=length(d);vec2 n=d/max(l,1.);float I=S(uA.z,uA.z-110.,l);vec2 u=P/vec2(1920.,1080.);vec3 m=texture(uCl,u).rgb*2.-1.;
   vec2 of=m.xy*uA.w*I*(.55+.45*S(900.,60.,l));float q=(l-uD.z)/70.;float rg=exp(-q*q)*uD.w;of+=n*rg*34.;vec2 p=P-of,co=of*uB.x+n*rg*7.;vec3 c=vec3(src(p-co).r,src(p).g,src(p+co).b);
   c*=1.+m.z*uB.y*I;c+=vec3(.55,.68,.74)*max(m.z-.45,0.)*uB.y*.32*I;vec3 k=texture(uLn,u).rgb*I;float g1=textureLod(uLn,u,2.).r,g2=(textureLod(uLn,u,3.6).r+textureLod(uLn,u,4.6).r)*.5;
   c*=1.-.72*k.b;c+=vec3(.80,.92,.97)*k.g*uB.w;float nr=S(1050.,90.,l);c+=vec3(1.,.045,.12)*(k.b*.95+g1*.62*nr+g2*1.05*nr)*uD.x*mix(.30,1.,nr)*I;c+=vec3(.70,.86,.93)*g2*uD.y*I;c=mix(c,mix(vec3(.80,.90,.93),vec3(1.12,1.14,1.14),S(1200.,200.,l)),sat(k.r*uB.z));
   float w=exp(-pow((l-uD.z)/5.,2.)),w2=exp(-pow((l-uD.z+26.)/15.,2.));c+=(vec3(1.2,1.25,1.25)*w+vec3(1.,.06,.14)*w2*.9)*uD.w;o=vec4(c,1.);}`,
    { uLn: T.line, uCl: T.cell, uA: [cx, cy, R, amp], uB: [ca, shade, line, flake], uD: [red, glow, ring[0], ring[1]] }, 'mirror.shatter');
}
/** 十字星芒：长横短竖 + 斜向短芒 + 白核 */
export function star(g, x, y, len, k, { red = 0 } = {}) {
  if (k <= 0) return; g.gen('uniform vec4 uS; uniform float uR; void main(){vec2 q=P-uS.xy;float r=length(q),L=uS.z;float h=exp(-abs(q.y)/(1.2+1.5*exp(-abs(q.x)/(L*.12))))*exp(-abs(q.x)/L)+exp(-abs(q.x)/(1.2+1.2*exp(-abs(q.y)/(L*.10))))*exp(-abs(q.y)/(L*.46));vec2 d=vec2(q.x+q.y,q.x-q.y)*.7071;h+=.5*(exp(-abs(d.y)/1.2)*exp(-abs(d.x)/(L*.10))+exp(-abs(d.x)/1.2)*exp(-abs(d.y)/(L*.10)));h+=2.2*exp(-r*r/90.);float w=.20*exp(-r/38.)+.07*exp(-r/150.);o=vec4((vec3(.93,.985,1.)*h+mix(vec3(.80,.92,1.),vec3(1.,.09,.17),uR)*w)*uS.w,0.);}', { uS: [x, y, len, k], uR: red }, 'add', 'mirror.star');
}

/** 向心刃镜：每片两个刻面各映一截（左右镜像、正立）的人影，刻面之间一道中脊，带一条看得见的厚度；flash 齐闪；dim:[x,y,半径,余亮] 给字让位 */
export function bladeRing(g, tex, { cx = 960, cy = 540, r0 = 440, len = 520, flash = 0, a = 1, red = 0, seed = 1, face = [860, 560], zoom = 1.2, spin = 0, dim = [0, 0, 1, 1] } = {}) {
  g.gen(`uniform sampler2D uCh; uniform vec4 uA,uB,uF,uN; uniform float uSp; const float N=19.; float gL,gW,g1,g2,g4;
   float bd(vec2 lp){float s=lp.x/gL,sl=.42+.22*g1,sr=.62+.2*g2;float hl=gW*min(s/sl,(1.-s)/(1.-sl)*1.25+.08),hr=gW*.8*min(s/sr,(1.-s)/(1.-sr)*1.1+.05);float d=lp.y>0.?lp.y-hr:-lp.y-hl;return max(d,max(-lp.x,lp.x-gL+(lp.y*(g4-.5)*1.4+gW*.4)));}
   void main(){vec2 q=P-uA.xy;float th=atan(q.y,q.x)-uSp;vec4 A=vec4(0.);float k0=floor((th+PI)/TAU*N);for(int ps=0;ps<2;ps++)for(int j=-1;j<=1;j++){float k=mod(k0+float(j)+N,N);g1=h11(k*3.1+uB.w);g2=h11(k*5.7+uB.w+3.);float w3=h11(k*7.9+uB.w+7.);g4=h11(k*9.3+uB.w+13.);float nr=step(.68,g4);if((ps==0)!=(nr>.5))continue;
    float an=(k+.5+(g1-.5)*.80)/N*TAU-PI+uSp;vec2 rd=vec2(cos(an),sin(an)),tg=vec2(-rd.y,rd.x);gL=uA.w*(.40+.78*g2)*(1.+.7*nr);float R0=uA.z*(.90+.55*w3*w3)*(1.+.16*nr);gW=gL*(.046+.052*g4);vec2 lp=vec2(dot(q,rd)-R0,dot(q,tg));lp=rot((w3-.5)*.08)*lp;if(lp.x<-.02*gL-12.||lp.x>1.03*gL+12.)continue;
    float d=bd(lp);float so=nr>.5?2.6:.8;float m=S(so,-so,d);float s0=lp.x/gL;vec2 tv=vec2(5.,9.)*(gL/420.)*S(.0,.34,s0)*S(1.03,.70,s0);vec2 tl=vec2(dot(tv,rd),dot(tv,tg));float ds=1e4;for(int e=1;e<=5;e++)ds=min(ds,bd(lp-tl*float(e)*.2));float ms=S(so,-so,ds)*(1.-m)*S(.04,.16,s0);if(m+ms<=0.)continue;float s=lp.x/gL;vec2 ce=uA.xy+rd*(R0+gL*.5);float vis=mix(uN.w,1.,S(uN.z*.55,uN.z,length(ce-uN.xy)));
    if(ms>0.){vec3 c=vec3(.10,.135,.15)+vec3(.55,.68,.72)*S(1.4,.2,abs(ds+1.))*.8+vec3(.25,.32,.35)*S(.6,0.,s);c+=vec3(.7,.85,.9)*uB.x*.5;c=mix(c,c*vec3(1.1,.3,.34),uB.z);ms*=vis;A.rgb=c*ms+A.rgb*(1.-ms);A.a=ms+A.a*(1.-ms);}
    float rg=gW*.34*(g2-.5),sd=sign(lp.y-rg);vec2 u=uF.xy+vec2(-1.,1.)*(P-ce)*uF.z+vec2(sd*26.,(w3-.5)*120.);vec4 t=texture(uCh,vec2(u.x/1920.,1.-u.y/1080.));vec3 bg=vec3(.026,.034,.040)+vec3(.12,.155,.17)*S(0.,1.,sd*.5+.5)*S(1.,.1,s);bg+=vec3(.26,.33,.36)*S(.03,.0,abs(fract(s*1.2+g1*3.+sd*.17+lp.y*.004)-.5)-.08)*.55;
    vec3 c=mix(bg,t.rgb*vec3(.66,.74,.78),t.a*.92);c*=.55+.60*S(-1.,1.,sd);c+=vec3(.85,.97,1.)*(S(1.5,.3,abs(lp.y-rg))*.40+S(-so*2.4,-so*.5,d)*mix(.88,.46,nr))*(1.-.40*s);c=mix(c,c*vec3(1.12,.30,.34)+vec3(.05,0.,.004),uB.z);c+=mix(vec3(.86,.97,1.),vec3(1.,.55,.6),uB.z)*uB.x*(.85*pow(1.-s,2.)*(.5+.5*S(-1.,1.,sd))+.35*S(-gW*.35,0.,d)+.14);m*=vis;A.rgb=c*m+A.rgb*(1.-m);A.a=m+A.a*(1.-m);}
    o=A*uB.y;}`, { uCh: tex, uA: [cx, cy, r0, len], uB: [flash, a, red, seed], uF: [face[0], face[1], zoom, 0], uN: dim, uSp: spin }, 'over', 'mirror.blades');
}

// ================================================================ 迎面飞散的三维镜刃
const DIST = 540 / Math.tan(19 * Math.PI / 180);
const VS = `#define DD 1568
 attribute vec3 aB; attribute float aI; uniform vec4 uO,uV,uZ,uM; uniform vec2 uSd; uniform vec3 uAv; varying vec3 vP,vB; varying vec4 vR; varying vec2 vX;
 float h(float k){return fract(sin((aI*1.37+uSd.x)*127.1+k*311.7)*43758.5453);}
 mat3 ax(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
 void main(){float dt=uO.z,a=uO.w+(h(1.)-.5)*uV.z;float sp=mix(uV.x,uV.y,pow(h(2.),1.7)),dk=uV.w*(.75+.5*h(3.));float e=(1.-exp(-dk*dt))/dk;float r=uZ.w*(.25+.75*h(4.))+sp*e;float z=mix(uZ.x,uZ.y,pow(h(5.),1.5))*e;
  float L=mix(uM.x,uM.y,pow(h(6.),2.4)),W=L*(.075+.17*h(7.));vec3 p=position*vec3(L,W,W*.50);p.x+=(position.y*L*(h(8.)-.5)*.22);
  float w=dt*(3.+13.*h(9.))*(h(10.)<.5?-1.:1.)*uM.w+h(11.)*6.28;vec3 q=ax(normalize(vec3(1.,.3*(h(12.)-.5),.3*(h(13.)-.5))),w)*p;q=ax(normalize(vec3(.2*(h(14.)-.5),1.,0.)),(h(15.)-.5)*1.5+dt*(h(16.)-.5)*7.*uM.w)*q;float ra=-(a+(h(17.)-.5)*uSd.y);float c=cos(ra),s=sin(ra);q=vec3(c*q.x-s*q.y,s*q.x+c*q.y,q.z);
  float life=uM.z*(.45+.55*h(18.));q*=smoothstep(0.,.02,dt+.004)*(1.-smoothstep(life*.55,life,dt));vec3 o=vec3(uO.x-960.+cos(a)*r,540.-uO.y-sin(a)*r,uZ.z*(h(19.)-.5)+z);{vec2 sp2=o.xy*float(DD)/max(float(DD)-o.z,60.);q*=smoothstep(uAv.z*.85,uAv.z*1.2+1.,length(sp2-uAv.xy));}vB=aB;vR=vec4(h(20.),h(21.),h(22.),h(23.));vX=position.xy;vec4 m=modelViewMatrix*vec4(o+q,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}`;
const FS = `varying vec3 vP,vB; varying vec4 vR; varying vec2 vX; uniform float uSil,uCol;
 float bs(float a,float x){float w=fwidth(x)*.8+.002;return smoothstep(a-w,a+w,x);}
 void main(){if(uSil>.5){gl_FragColor=vec4(1.);return;}vec3 n=normalize(cross(dFdx(vP),dFdy(vP))),v=normalize(-vP);if(dot(n,v)<0.)n=-n;vec3 r=reflect(-v,n);
  float q=dot(r,vec3(1.1,1.7,.5))*.80+vR.x*3.+(vX.x+vX.y*.30*(vR.w-.5))*(.16+.34*vR.z);q=fract(q);float g=.020;g=mix(g,.95,bs(.13,q));g=mix(g,.66,bs(.36,q));g=mix(g,.085,bs(.50,q));g=mix(g,.30,bs(.66,q));g=mix(g,.88,bs(.78,q));g=mix(g,.028,bs(.92,q));
  g*=.74+.30*smoothstep(-.6,.8,n.y)+.22*(vX.x+.5);vec3 c=vec3(.88,.97,1.)*pow(g,1.6);float hl=smoothstep(.93,.99,dot(r,normalize(vec3(-.45,.72,.52))));c+=vec3(.95,1.,1.)*hl*1.5;float fr=pow(1.-max(dot(n,v),0.),4.);c+=vec3(.30,.42,.48)*fr*.7;
  float isR=step(vR.y,uCol),isC=step(1.-uCol*.55,vR.y);c=mix(c,vec3(.74,.006,.026)*(.16+1.25*g*g)+vec3(.9,.35,.40)*hl,isR);c=mix(c,vec3(.015,.60,.66)*(.14+1.2*g*g)+hl*.7,isC);
  vec3 w=vB/max(fwidth(vB),vec3(1e-5));float ed=min(w.x,min(w.y,w.z));c+=mix(vec3(.80,.95,1.),vec3(1.,.42,.46),isR)*(1.-smoothstep(.1,1.1,ed))*.50;gl_FragColor=vec4(c,1.);}`;
let SP = null;
function sprayInit() { // 单片：两头收尖、中脊隆起的长刃
  const T = [-.5, .02, 0], B = [-.12, .5, 0], C = [.5, -.05, 0], D = [.16, -.5, 0], E1 = [-.30, -.34, 0], r1 = [-.18, .02, .5], r2 = [.20, -.04, .5], s1 = [-.18, .02, -.5], s2 = [.20, -.04, -.5], F = [[T, r1, B], [B, r1, r2], [B, r2, C], [C, r2, D], [D, r2, r1], [D, r1, E1], [E1, r1, T], [T, B, s1], [B, s2, s1], [B, C, s2], [C, D, s2], [D, s1, s2], [D, E1, s1], [E1, T, s1]];
  const HARD = [1, 0, 1, 1, 0, 1, 1, 2, 0, 2, 2, 0, 2, 2], N = 150, p = [], b = [], id = []; // 每个三角面只有朝外缘或中脊的那条边是真棱
   for (let i = 0; i < N; i++) F.forEach((f, fi) => f.forEach((v, k) => { p.push(...v); const e = HARD[fi]; b.push(e === 0 ? +(k === 0) : 1, e === 1 ? +(k === 1) : 1, e === 2 ? +(k === 2) : 1); id.push(i); }));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); geo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(b), 3)); geo.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(id), 1));
  const scene = new THREE.Scene(), ms = []; for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(geo.clone(), new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, uniforms: { uO: { value: v4(0, 0, 0, 0) }, uV: { value: v4(0, 0, 0, 0) }, uZ: { value: v4(0, 0, 0, 0) }, uM: { value: v4(0, 0, 0, 0) }, uSd: { value: new THREE.Vector2() }, uAv: { value: new THREE.Vector3() }, uSil: { value: 0 }, uCol: { value: .1 } } })); m.frustumCulled = false; scene.add(m); ms.push(m); }
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 30, 9000); cam.position.set(0, 0, DIST); cam.updateMatrixWorld(true); return { scene, ms, cam, V: F.length * 3 };
}
export function spray(g, list, { sil = 0, dof = 0, a = 1, col = .10, gain = sil ? [40, 40, 40] : undefined, before } = {}) {
  SP ||= sprayInit(); let on = 0; SP.ms.forEach((m, i) => {
    const b = list[i]; m.visible = !!b && b.dt >= 0 && b.dt < (b.life ?? .5); if (!m.visible) return; on++; const U = m.material.uniforms, { x = 960, y = 540, dt, n = 60, ang = Math.PI, spread = 2, v = [900, 4200], z = [-200, 1500], size = [26, 210], life = .5, drag = 5, seed = 1, r0 = 60, twist = 1, z0 = 60, skew = .6 } = b;
    m.geometry.setDrawRange(0, Math.min(150, n) * SP.V); U.uO.value.set(x, y, dt, ang); U.uV.value.set(v[0], v[1], spread, drag); U.uZ.value.set(z[0], z[1], z0, r0); U.uM.value.set(size[0], size[1], life, twist); U.uSd.value.set(seed * 17.3, skew); U.uSil.value = sil; U.uCol.value = b.col ?? col; const w = b.avoid; if (w) U.uAv.value.set(w[0] - 960, 540 - w[1], w[2]); else U.uAv.value.set(0, 0, 0);
  }); if (on) g.scene3d(SP.scene, SP.cam, { a, gain, bloom: sil ? false : { k: .18, thr: 1.1 }, dof: dof ? { f: DIST, a: 11, max: dof } : null, before });
}

// ================================================================ 玻璃准星
/** 十枚字牌等距环排，正好让开上下左右 */
export const TILE_A = i => (9 + 36 * i) * Math.PI / 180;
const RET = `uniform vec4 uA,uB,uC; uniform vec4 uTl[10]; uniform vec2 uFy; const float SG=TAU/10.; // uFy：正在镜前下落的字牌序号（-1 无）
float hx(vec2 p,vec2 b){p=abs(p);float k=b.x*.78;return max(p.x-b.x,dot(p-vec2(0.,b.y),normalize(vec2(k,b.x))));}
float bl(vec2 p,out float s){float a=uA.z/330.;s=p.y;float r0=uA.z*.44,r1=uA.z*.96,r2=uA.z*1.36;float hw=11.5*a*min((s-r0)/(r1-r0),(r2-s)/(r2-r1));return abs(p.x)-hw;}
float slot(vec2 q){float id=mod(floor((atan(q.x,-q.y)-uA.w-.15708)/SG+.5),10.);return any(lessThan(abs(uFy-id),vec2(.5)))?-1.:id;}
vec4 tile(vec2 q,float id,out vec2 lp,out float a){a=id*SG+.15708+uA.w;vec2 rd=vec2(sin(a),-cos(a)),tg=vec2(cos(a),sin(a));lp=vec2(dot(q,tg),dot(q,rd)-uA.z);vec4 st=uTl[int(id+.5)];lp/=max(st.x,.01);return st;}
void shdw(inout vec3 c,vec2 q,float id,vec2 hb){if(id<-.5)return;vec2 lp;float a;vec4 st=tile(q,id,lp,a);if(st.z<.001)return;float up=max(st.x-1.,0.);lp=(lp*st.x-vec2(cos(a)*11.+sin(a)*17.,sin(a)*11.-cos(a)*17.)*(1.+up*2.4))/max(st.x,.01);c*=1.-.58*st.z*S(15.+up*46.,-7.-up*20.,hx(lp,hb)*st.x)*uC.x;}
// 六边长牌：台面平、四周倒角，透过它看见底下的环微微错开
void card(inout vec3 c,vec2 q,float id,vec2 hb,float sc){if(id<-.5)return;vec2 lp;float a;vec4 st=tile(q,id,lp,a);if(st.z<.001)return;float d=hx(lp,hb),aa=1./max(st.x,.3),m=S(.8*aa,-.8*aa,d);if(m<=0.)return;vec2 e=vec2(.6,0.);vec2 gd=normalize(vec2(hx(lp+e,hb)-hx(lp-e,hb),hx(lp+e.yx,hb)-hx(lp-e.yx,hb))+1e-5);vec2 gs=vec2(cos(a),sin(a))*gd.x+vec2(sin(a),-cos(a))*gd.y;float bw=9.*mix(1.,sc,.55);float bv=S(-bw-.6,-bw+.6,d);float li=dot(gs,normalize(vec2(-.55,-.83)));vec3 rf=src(P-gs*26.*bv-(1.-bv)*vec2(5.,7.)).rgb;vec3 ed=mix(vec3(.90,.98,1.),vec3(1.,.10,.18),uB.y);
   vec3 body=rf*.62+vec3(.045,.060,.068);body+=vec3(.16,.21,.235)*S(-.25,1.,dot(lp/hb,vec2(-.4,.75)))*.55;float gl=S(.03,.0,abs(fract((lp.x*.9+lp.y*.45)/150.+id*.137+uC.z)-.5)-.10);body+=vec3(.20,.26,.29)*gl*.45;vec3 bev=rf*.45+mix(vec3(.02,.028,.033),vec3(.92,1.,1.02),S(-.55,1.,li));vec3 t3=mix(body,bev,bv);t3=mix(t3,t3*.32,S(1.3,.2,abs(d+bw))*.6);t3=mix(t3,ed*1.1,S(-1.9,-.7,d)*mix(.55,1.,S(-.5,.8,li)));t3*=mix(.42,1.,st.w);t3+=vec3(.95,1.,1.)*st.y*(.55+.5*bv);c=mix(c,t3,m*st.z);}
void main(){vec2 q=P-uA.xy;float sc=uA.z/330.;vec2 hb=vec2(36.,74.)*mix(1.,sc,.55);vec3 c=src(P).rgb;float l=length(q);
 // 落影
 {vec2 so=vec2(11.,17.);shdw(c,q,slot(q-so),hb);float sr=length(q-so*.7),s0=abs(sr-uA.z)-5.;float a0=atan(q.x,-q.y);a0=(a0<0.?a0+TAU:a0)/TAU;float sk=uB.z*uC.x*S(0.,.05,uC.w*1.06-a0)*mix(1.,S(.0,.035,a0),S(1.,.94,uC.w));c*=1.-.45*S(9.,-2.,s0)*sk;float ca=dot((q-so*.7)/max(sr,1.),vec2(.552,.834));c+=mix(vec3(.52,.68,.75),vec3(.9,.20,.26),uB.y)*(exp(-pow((sr-uA.z-1.)/1.5,2.))*.42+exp(-pow((sr-uA.z)/6.,2.))*.05)*pow(max(ca,0.),1.6)*sk;vec2 qs=q-so;vec2 ab=abs(qs);vec2 bp=ab.x>ab.y?vec2(qs.y,ab.x):vec2(qs.x,ab.y);bp.y-=(1.-uB.x)*900.;float s;float bd=bl(bp,s);c*=1.-.5*S(8.,-3.,bd)*step(.01,uB.x)*uC.x;}
 vec2 LD=normalize(vec2(-.55,-.83));vec3 ed=mix(vec3(.90,.98,1.),vec3(1.,.10,.18),uB.y);
 // 环：两道冷白细线夹一圈玻璃
 {float d=abs(l-uA.z);vec2 n=q/max(l,1.);float w=7.5;float an=atan(q.x,-q.y);an=(an<0.?an+TAU:an)/TAU;float rk=uB.z*S(0.,.05,uC.w*1.06-an)*mix(1.,S(.0,.035,an),S(1.,.94,uC.w));float in1=S(w+.7,w-.7,d);if(in1>0.){float u=(l-uA.z)/w;vec3 rf=src(P-n*u*15.).rgb;rf=rf*.82+vec3(.035,.050,.058);float li=dot(n,LD);rf+=vec3(.75,.90,.96)*(.10+.42*pow(max(li*sign(-u)*-1.,0.),3.))*S(.2,1.,abs(u));c=mix(c,rf,in1*rk);}float ln=S(1.5,.5,abs(l-uA.z-w))+S(1.1,.3,abs(l-uA.z+w))*.9;c=mix(c,ed*1.12,sat(ln)*rk);}
 // 刃桩：带中脊，四边同卡
 if(uB.x>.01){vec2 ab=abs(q);bool hz=ab.x>ab.y;vec2 bp=hz?vec2(q.y,ab.x):vec2(q.x,ab.y);bp.y-=(1.-uB.x)*900.;float s;float d=bl(bp,s);float m=S(.8,-.8,d);if(m>0.){float sd=sign(bp.x);vec2 nn=hz?vec2(0.,sd):vec2(sd,0.);float li=dot(nn,LD);vec3 rf=src(P-nn*17.).rgb*.7;rf+=mix(vec3(.05,.065,.075),vec3(.86,.95,.98),S(-.2,.9,li))*(.55+.45*S(uA.z*.4,uA.z*1.3,s));rf*=1.-.7*S(1.3,.3,abs(bp.x));rf=mix(rf,ed*1.15,S(-2.,-.6,d));rf=mix(rf,rf*vec3(1.1,.25,.30),uB.y*.55);c=mix(c,rf,m*uC.x);}
  float tip=length(vec2(bp.x,bp.y-uA.z*.44));c+=vec3(.9,.98,1.)*uC.y*(exp(-tip*tip/14.)*1.6+exp(-abs(bp.x)/1.1)*exp(-abs(bp.y-uA.z*.44)/26.)*.9+exp(-abs(bp.y-uA.z*.44)/1.1)*exp(-abs(bp.x)/16.)*.7);}
 // 字牌：落定的一圈，再叠上正在落下的
 card(c,q,slot(q),hb,sc);shdw(c,q,uFy.x,hb);card(c,q,uFy.x,hb,sc);shdw(c,q,uFy.y,hb);card(c,q,uFy.y,hb,sc);
 o=vec4(c,1.);}`;
export function glassReticle(g, { x = 960, y = 540, R = 330, rot = 0, tiles = [], blade = [1, 0], red = 0, a = 1, ring = 1, sweep = 1, sheen = 0 } = {}) {
  const T = Array.from({ length: 10 }, (_, i) => { const q = tiles[i] || [1, 0, 0, 1]; return v4(q[0], q[1], q[2] * a, q[3]); });
  const fly = tiles.flatMap((q, i) => q[2] > 0 && q[0] > 1.02 ? [i] : []); g.pass(RET, { uA: [x, y, R, rot], uB: [blade[0], red, ring * a, 0], uC: [a, blade[1], sheen, sweep], uTl: T, uFy: [fly[0] ?? -1, fly[1] ?? -1] }, 'mirror.reticle');
}

// ================================================================ 大片碎镜（真三维，放进任意 scene3d 场景）
const PMAX = 30, MGL = `#define S smoothstep
#define sat(x) clamp(x,0.,1.)
uniform vec4 uGr; // 曝光、反差（抵消 scene3d 调色用）、天光亮度、顶光条位移
float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return nn(p)*.55+nn(p*2.1+7.)*.28+nn(p*4.3+3.)*.17;}
vec3 ig(vec3 c){vec3 l=pow(max((c-.5)/uGr.y+.5,0.),vec3(2.2));float pk=max(l.r,max(l.g,l.b));if(pk>.62){float np=min(pk,.986);l*=(.1444/(1.-np)+.24)/pk;}return l/uGr.x;}
// 镜子看见的天：左后上方一片冷灰天光、几缕云絮，一宽一细两道顶光条斜跨天顶
float bars(vec3 r){vec2 b=mat2(.80,-.60,.60,.80)*(r.xz/max(r.y,.10));float x=b.x-uGr.w;return (S(.088,.052,abs(x))+S(.017,.009,abs(x-.152))*.7)*S(2.8,1.0,abs(b.y-.2));}
vec3 sky(vec3 r){float e=max(r.y,.10);vec2 q=r.xz/e;float n=fb(q*1.2+3.),n2=fb(q*3.4+11.);float lb=sat(dot(r,normalize(vec3(-.62,.60,-.30))));vec3 c=mix(vec3(.026,.034,.039),vec3(.205,.256,.280),lb*lb*(.40+1.15*n))+vec3(.045,.056,.062)*(n2-.5);return max(c,0.)*uGr.z;}
`;
const MVS = `varying vec3 vL,vC,vR0,vR1,vR2; void main(){vL=position;vC=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;vR0=normalize(modelMatrix[0].xyz);vR1=normalize(modelMatrix[1].xyz);vR2=normalize(modelMatrix[2].xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const MFS = `varying vec3 vL,vC,vR0,vR1,vR2;
${MGL}
uniform vec4 uPo[${PMAX}]; uniform int uN; uniform vec4 uGl; uniform vec4 uMp; // uGl: 厚度, 磨边宽, 种子, 尘
uniform sampler2D tC,tK,tX,tW,tD; uniform vec4 uPt,uCk,uWd,uWm,uOf; uniform vec3 uWf; uniform vec4 uSh; uniform float uTx; uniform vec4 uBs; // uBs: 静止机位下倒影的归心偏移 xy、眩光、锈蚀
float poly(vec2 p,out vec2 n,out float s,out float ty){float d=1e9,sg=1.;n=vec2(0.,1.);s=0.;ty=0.;for(int i=0;i<uN;i++){int j=i+1==uN?0:i+1;vec2 a=uPo[i].xy,b=uPo[j].xy,e=b-a,w=p-a;float h=clamp(dot(w,e)/dot(e,e),0.,1.);vec2 q=w-e*h;float dd=dot(q,q);if(dd<d){d=dd;float L=length(e);n=vec2(e.y,-e.x)/L;s=h*L+uPo[i].w;ty=uPo[i].z;}bvec3 c=bvec3(p.y>=a.y,p.y<b.y,e.x*w.y>e.y*w.x);if(all(c)||!any(c))sg=-sg;}return sg*sqrt(d);}
vec2 uvo(vec2 p){return vec2(uMp.z+p.x*uMp.x,uMp.w-p.y*uMp.y);}
void main(){vec2 p=vL.xy;vec3 V=normalize(vC-vL);vec2 ne;float s,ty;float d=-poly(p,ne,s,ty),pol=step(.5,ty);
 // 断口崩茬 / 原厂磨边
 float a1=nn(vec2(s*34.,uGl.z)),a2=nn(vec2(s*9.,uGl.z+9.)),w=mix(.0008+.0150*a1*a1*a2,uGl.y,pol),ew=fwidth(vL.x)*.75+1e-5,bv=1.-S(w-ew,w+ew,d),cf=nn(vec2(s*75.,uGl.z+3.));
 vec3 N=normalize(vec3(ne*bv*mix(.5+1.1*cf,.20,pol),1.)),I=refract(-V,N,.66);vec2 q=p+I.xy/max(-I.z,.25)*uGl.x;vec2 n2;float s2,t2,dq=-poly(q,n2,s2,t2);
 vec2 wv=vec2(nn(p*4.+uGl.z)-.5,nn(p*4.+uGl.z+20.)-.5)*.014;vec3 Rl=reflect(-V,normalize(vec3(ne*bv*mix(.34*(cf-.2),.10,pol)+wv,1.)));Rl.z=max(Rl.z,.12);vec3 Rw=normalize(vR0*Rl.x+vR1*Rl.y+vR2*Rl.z);vec2 st=Rl.xy/Rl.z,s0=-V.xy/max(V.z,.12);
 vec3 L=normalize(vec3(-.60,.72,-.34));float li=dot(normalize(vR0*ne.x+vR1*ne.y),L);
 float hk=max(1.-uOf.x,.02);vec2 qc=vec2(q.x,q.y/hk),pc=vec2(p.x,p.y/hk);
 float br=bars(Rw);vec3 env=sky(Rw),c=env+vec3(.40,.485,.52)*br*uBs.z*uGr.z;vec4 k=vec4(0.);float rv=0.;vec2 sh=vec2(0.);vec2 ku=uvo(p);if(uCk.w>.5){k=texture(tK,ku);rv=S(uCk.x+.012,uCk.x-.012,ku.x);sh=uSh.xy*(k.b-.5)*uCk.z;}
 // 倒影：背银主像 + 前表面极淡的错位重影
 if(uPt.x>0.){vec2 a=uvo(qc+st*uPt.y+sh+uBs.xy),b=uvo(pc-(qc-pc)*1.15+s0*uPt.y+sh+uBs.xy);vec4 t=texture(tC,vec2(a.x,1.-a.y)),t3=texture(tC,vec2(b.x,1.-b.y),1.);c=c*(1.-t.a*uPt.x)+t.rgb*uPt.x*uPt.z;c+=t3.rgb*uPt.w*uPt.x*(1.-c*.6);c+=vec3(.36,.435,.465)*br*uBs.z*.62*(1.-.6*c)*t.a;}
 if(uWd.x>0.){float cr=cos(uSh.z),sr=sin(uSh.z);mat2 M=mat2(cr,sr,-sr,cr);vec2 a=M*(qc+st*uWd.y+uBs.xy)*uWm.xy,b=M*(pc-(qc-pc)*1.2+s0*uWd.y+uBs.xy)*uWm.xy;a=vec2(.5+a.x+uWm.z,.5-a.y+uWm.w);b=vec2(.5+b.x+uWm.z,.5-b.y+uWm.w);float sd=S(.47,.53,a.x+uSh.w),lt=mix(uWd.w,uWd.z,sd),fl=mix(uWf.y,uWf.x,sd);
  float m=texture(tW,a).r,g=texture(tW,b).r,h1=textureLod(tW,a,3.6).r,h2=textureLod(tW,a,5.2).r,h3=textureLod(tW,a,6.6).r;c*=1.-.62*S(.62,.22,length((a-.5)*vec2(1.,.8)))*br*uBs.z;c*=1.-.14*(1.-lt);c=mix(c,c*.16,m*(1.-lt)*.94);c=mix(c,vec3(.905,.950,.965)*(1.+.9*fl),m*lt);c+=vec3(.50,.66,.74)*(1.-m*lt)*(h1*.10+h2*.16+h3*.17)*lt*(.45+2.4*fl);c+=vec3(.62,.72,.76)*g*.08*lt*(1.-m);}
 // 裂纹：断开处两半微错、上半压暗一档；断面有厚度（前缘、深处各一线，中间一窄条斜茬反光）
 if(uCk.w>.5){vec4 kq=texture(tK,uvo(p+(q-p)*.9)),km=texture(tK,uvo(p+(q-p)*.45));float nr=textureLod(tK,ku,3.2).r,n5=textureLod(tK,ku,5.).r,up=texture(tK,ku+vec2(0.,.0042)).r;c*=mix(1.,.74,k.b*rv);c*=1.-.62*rv*(sat(n5*1.6)*.5+kq.r*.5);c+=vec3(.70,.86,.92)*(k.g*.62+km.g*.18)*rv;c+=vec3(.55,.035,.06)*kq.r*.50*rv;c+=vec3(1.,.03,.10)*(nr*1.25+n5*2.0)*uCk.y*rv;c+=vec3(.82,.95,1.)*up*(1.-k.r)*.75*rv;c=mix(c,mix(vec3(.52,.012,.040),vec3(1.55,1.62,1.62),uCk.y),sat(k.r*1.25)*rv);}
 // 尘与划痕
 vec3 du=texture(tD,p*.62+vec2(.5)+uGl.z*.013).rgb;float dl=.35+.65*S(-.9,.9,p.x*-.7+p.y*1.1);c=mix(c,c*.86+vec3(.030,.037,.041),du.b*.8);c+=vec3(.60,.70,.75)*(du.r*.40+du.g*.17)*dl*uGl.w;
 // 背银锈蚀：断口边一圈失银发暗
 float rk=uGl.x/.034;float ro=S(.026,.002,(d/rk)+(fb(p*42./rk+uGl.z)-.5)*.038)*(1.-pol)*uBs.w;c=mix(c,vec3(.020,.026,.028),ro*.66);
 // 钉在镜面上的大字：白字在前表面，银面里另有一层错开的暗影
 if(uTx>0.){vec4 x=texture(tX,uvo(vec2(p.x,p.y/hk))),y=texture(tX,uvo(vec2(q.x*2.-p.x,(q.y*2.-p.y)/hk)));c*=1.-.62*y.a*uTx;c=c*(1.-x.a*uTx)+x.rgb*uTx;}
 // 断电：泛白 → 竖向收成一线 → 熄
 if(uOf.x>0.){float yy=p.y/uOf.z;vec3 wh=mix(c,vec3(1.02,1.05,1.06),sat(uOf.x*2.6));float in1=S(hk+.03,hk-.01,abs(yy));float ln1=S(.0050,.0018,abs(p.y))*S(uOf.y,uOf.y-.08,abs(p.x)/uOf.z*.55);c=mix(env*uOf.w,wh,in1*step(uOf.x,.985));c+=vec3(1.3,1.36,1.38)*ln1*step(.55,uOf.x)+vec3(.35,.42,.45)*exp(-abs(p.y)/.020)*S(uOf.y+.2,uOf.y-.2,abs(p.x)/uOf.z*.55)*step(.55,uOf.x)*step(.001,uOf.y);}
 // 厚玻璃：贴边处透过前表面看见断面内壁
 {float wl=S(ew*.0,-ew*2.,dq);float dp=sat(d/max(d-dq,1e-4));float g1=nn(vec2(s2*30.,dp*1.5+uGl.z)),g2=nn(vec2(s2*140.,dp*5.));vec3 wc=mix(vec3(.050,.080,.085),vec3(.285,.385,.400),S(.25,.85,g1*.7+g2*.3+(dp-.5)*.35))*(.55+.75*sat(.55-li));wc+=vec3(.50,.64,.66)*S(.86,.97,dp)*(.30+.70*sat(-li+.2));wc*=1.-.8*S(.10,.0,dp);c=mix(c,wc,wl);}
 // 磨边：一道斜面、一条棱；断口：贝壳状小崩面
 c=mix(c,c*(1.+.55*li)+vec3(.050,.066,.072)*(.5+.5*li),bv*pol);c+=vec3(.55,.66,.70)*S(ew*1.6,ew*.3,abs(d-uGl.y))*pol*(.45+.45*li);c=mix(c,mix(vec3(.025,.036,.040),vec3(.80,.92,.95),S(.25,.95,cf*.75+li*.42)),bv*(1.-pol)*.80);
 c=mix(c,vec3(.80,.92,.95)*(.42+.62*sat(.35+li)),S(ew*2.2,ew*.6,d)*.92);
 gl_FragColor=vec4(ig(c),1.);}`;
const WVS = `attribute vec3 aW; varying vec3 vA,vN,vW; void main(){vA=aW;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const WFS = `varying vec3 vA,vN,vW;
${MGL}
uniform float uDm; void main(){vec3 n=normalize(vN),V=normalize(cameraPosition-vW);float z=vA.y,s=vA.x,li=max(dot(n,normalize(vec3(-.60,.72,-.34))),0.),fr=pow(1.-abs(dot(n,V)),3.),f0=max(dot(n,V),0.);
 // 断面：贝壳纹一圈圈往里收；磨边则是平整的细砂面
 float n1=nn(vec2(s*21.,z*.7)),n2=nn(vec2(s*95.+z*9.,z*2.+7.)),n3=nn(vec2(s*9.+3.,2.));float rg=.5+.5*sin((z*(3.+5.*n3)+n1*2.6+sin(s*14.)*.8)*5.);float gr=nn(vec2(s*420.,z*30.));float t=mix(sat(S(.2,.9,n1*.75+n2*.35)*.8+pow(rg,5.)*.35),.42+.3*gr,vA.z);
 vec3 c=mix(vec3(.032,.050,.054),vec3(.225,.305,.318),t)*(.40+1.1*li+.45*f0);c+=vec3(.55,.70,.73)*pow(rg,14.)*(1.-vA.z)*S(.35,.8,n2)*(.10+.65*li)*S(.95,.3,z);c+=vec3(.10,.15,.155)*fr;
 c=mix(c,vec3(.78,.91,.94)*(.45+.75*li),S(.085,.03,z)*.9);c+=vec3(.42,.50,.52)*S(.035,.0,abs(z-.83))*(.4+li);c=mix(c,vec3(.008,.010,.011),S(.85,.875,z));gl_FragColor=vec4(ig(c*uDm),1.);}`;
/** 尘、划痕、擦痕（R/G/B），所有镜片共用 */
export const glassDust = g => g.still('mirror.dust', 1024, 1024, c => {
  const R = rng(515); c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 1024); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = R() * 1024, y = R() * 1024, r = 40 + 150 * R(), q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(0,0,255,${.10 + .22 * R()})`); q.addColorStop(1, 'rgba(0,0,255,0)'); c.fillStyle = q; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 1500; i++) { const v = Math.pow(R(), 2.6); c.fillStyle = `rgba(255,0,0,${.18 + .8 * v})`; c.beginPath(); c.arc(R() * 1024, R() * 1024, .45 + 1.1 * v, 0, TAU); c.fill(); }
  for (let i = 0; i < 60; i++) { const x = R() * 1024, y = R() * 1024, a = -.5 + (R() - .5) * .5, l = 8 + 20 * R(); c.strokeStyle = `rgba(255,0,0,${.2 + .4 * R()})`; c.lineWidth = .7; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * .5 + (R() - .5) * 8, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  for (let i = 0; i < 170; i++) { const a = (R() < .7 ? -.62 : .9) + (R() - .5) * .35, x = R() * 1024, y = R() * 1024, l = 30 + 330 * R() * R(); c.strokeStyle = `rgba(0,255,0,${.10 + .75 * Math.pow(R(), 3)})`; c.lineWidth = .5 + .7 * R(); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * .5 + (R() - .5) * l * .06, y + Math.sin(a) * l * .5 + (R() - .5) * l * .06, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
});
/** 一道横贯的主裂纹 + 分叉 → 静态纹理：R 裂线 G 斜茬反光 B 主裂上方那一半（=1）。main、forks 用镜面设计坐标（像素） */
export const crackTex = (g, key, main, forks, { w = 1920, h = 1080, lw = 3.6, seed = 5 } = {}) => g.still(key, w, h, c => {
  const R = rng(seed); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round'; const M = rough(main, R, 15, 5); c.fillStyle = '#00f'; c.beginPath(); c.moveTo(-60, M[0][1]); for (const p of M) c.lineTo(...p); c.lineTo(w + 60, last(M)[1]); c.lineTo(w + 60, -60); c.lineTo(-60, -60); c.fill();
  const draw = (P, W0, W1, k) => { for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], u = i / P.length; c.strokeStyle = '#f00'; c.lineWidth = lerp(W0, W1, u) * (.75 + .5 * R()); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); if (R() < .60 * k) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = R() < .68 ? 1 : -1, nx = -(b[1] - a[1]) / L * s, ny = (b[0] - a[0]) / L * s, t = 3 + 15 * R() * R() * k, e = 1 + R() * 1.6, v = Math.round(70 + 185 * R()); const A = [a[0] - (b[0] - a[0]) * (e - 1) * .5, a[1] - (b[1] - a[1]) * (e - 1) * .5], B = [b[0] + (b[0] - a[0]) * (e - 1) * .5, b[1] + (b[1] - a[1]) * (e - 1) * .5], q = [lerp(A[0], B[0], .3 + .4 * R()) + nx * t, lerp(A[1], B[1], .5) + ny * t], gr = c.createLinearGradient(...a, ...q); gr.addColorStop(0, `rgb(0,${v},0)`); gr.addColorStop(1, `rgb(0,${Math.round(v * .12)},0)`); c.fillStyle = gr; c.beginPath(); c.moveTo(...A); c.lineTo(...q); c.lineTo(...B); c.fill(); } } };
  draw(M, lw * 1.15, lw * .8, 1); for (const f of forks) draw(rough(f, R, 17, 5), lw * .62, lw * .22, .55);
});
/** 折线加细折：每段再切成 step 像素一小截，微微抖开 */
export function rough(P, R, step = 16, amp = 5) { const o = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; let q = 0; for (let j = 1; j <= n; j++) { q = j === n ? 0 : q * .55 + (R() - .5) * amp; o.push([lerp(a[0], b[0], j / n) + nx * q, lerp(a[1], b[1], j / n) + ny * q]); } } return o; }
/**
 * 一片碎镜：厚玻璃断面、背银暗线、磨边/断口倒角、按朝向映出的天光与顶光条、倒影、前表面重影、裂纹、尘痕、断电收线。
 *   new MirrorShard(g, [[x,y,e]...], {th, bevel, seed, dust}) 轮廓单位米、y 向上；e=1 表示该点→下一点是原厂磨边，0 是断口
 *   .obj 放进场景自由摆放（镜面朝 +z）；.set({...}) 每帧给状态：
 *     map:{ppm,cx,cy,w,h}  设计坐标（像素画布）↔ 镜面米制坐标
 *     face:[纹理(渲染目标), 虚像深度, 亮度, 重影强度]   倒影图层（预乘 alpha，铺在 map 坐标里）
 *     crack:[纹理, 进度(0..1 自左向右), 白红闪, 错位]    shift:[dx,dy]（米）  decal:纹理（贴在镜面上的字，map 坐标）
 *     word:{tex, d, w, h, rot, off:[x,y], cut, lit:[首字,次字], flash:[..]}  镜像反字（画布左右已镜像；首字在右）
 *     off:[收线 0..1, 线余长 0..1, 熄后天光]    grade:[exp, con]（所在 scene3d 的）  sky, bar  天光亮度、顶光条位移    glare 顶光条强度  rust 边缘失银
 *     base:shard.center(相机位置, 虚像深度)  让倒影在这个机位下正好居中（其余机位自然产生视差）
 */
export class MirrorShard {
  constructor(g, pts, { th = .026, bevel = .03, seed = 1, dust = 1, bow = .014 } = {}) {
    const R = rng(seed * 13 + 5); let P = []; const n = pts.length; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L; P.push([a[0], a[1], a[2] || 0]); if (a[2] || L < .10) continue; const m = L > .34 ? 3 : 2, sag = (R() - .5) * 2 * bow * L; for (let j = 1; j < m; j++) { const u = (j + (R() - .5) * .4) / m, o = sag * 4 * u * (1 - u) + (R() - .5) * L * .010; P.push([lerp(a[0], b[0], u) + nx * o, lerp(a[1], b[1], u) + ny * o, 0]); } }
    const ar = P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); if (ar < 0) { const Q = P, N = P.length; P = Q.map((_, j) => { const v = Q[N - 1 - j]; return [v[0], v[1], Q[(2 * N - 2 - j) % N][2]]; }); }
    this.poly = P; let run = seed * 1.7; const po = P.map((p, i) => { const q = P[(i + 1) % P.length], v = v4(p[0], p[1], p[2], run); run += Math.hypot(q[0] - p[0], q[1] - p[1]) + .31; return v; }); while (po.length < PMAX) po.push(v4(0, 0, 0, 0)); this.hh = Math.max(...P.map(p => Math.abs(p[1]))); this.hw = Math.max(...P.map(p => Math.abs(p[0])));
    const F = new THREE.BufferGeometry(), fp = []; for (const t of THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(p[0], p[1])), [])) for (const i of t) fp.push(P[i][0], P[i][1], 0); F.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); F.computeVertexNormals();
    const wp = [], wn = [], wa = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, s0 = po[i].w; for (const [v, z, s] of [[a, 0, 0], [a, 1, 0], [b, 1, L], [a, 0, 0], [b, 1, L], [b, 0, L]]) { wp.push(v[0], v[1], -z * th); wn.push(nx, ny, 0); wa.push(s0 + s, z, a[2]); } }); const Wg = new THREE.BufferGeometry(); Wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); Wg.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3)); Wg.setAttribute('aW', new THREE.Float32BufferAttribute(wa, 3));
    const B = g.blank, u = v => ({ value: v }); this.gr = v4(1, 1, 1, 0); this.u = { uGr: u(this.gr), uPo: u(po), uN: u(P.length), uGl: u(v4(th, bevel, seed * 3.7, dust)), uMp: u(v4(1, 1, .5, .5)), uBs: u(v4(0, 0, 1, 1)), tC: u(B), tK: u(B), tX: u(B), tW: u(B), tD: u(glassDust(g)), uPt: u(v4(0, 0, 1, .12)), uCk: u(v4(0, 0, 0, 0)), uWd: u(v4(0, 0, 0, 0)), uWm: u(v4(1, 1, 0, 0)), uOf: u(v4(0, 0, 1, .3)), uWf: u(new THREE.Vector3()), uSh: u(v4(0, 0, 0, 1)), uTx: u(0) }; this.wu = { uGr: u(this.gr), uDm: u(1) };
    const f = this.front = new THREE.Mesh(F, new THREE.ShaderMaterial({ vertexShader: MVS, fragmentShader: MFS, uniforms: this.u, side: THREE.DoubleSide })), wl = this.wall = new THREE.Mesh(Wg, new THREE.ShaderMaterial({ vertexShader: WVS, fragmentShader: WFS, uniforms: this.wu, side: THREE.DoubleSide })); for (const m of [f, wl]) { m.castShadow = true; m.material.shadowSide = THREE.DoubleSide; } this.obj = new THREE.Group(); this.obj.add(f, wl);
  }
  set({ map, face, crack, shift, decal, word, off, grade = [1, 1], sky = 1, bar = 0, dim = 1, dust, base, glare = 1, rust = 1 } = {}) {
    const U = this.u; U.uBs.value.set(base?.[0] || 0, base?.[1] || 0, glare, rust); this.gr.set(grade[0], grade[1], sky, bar); this.wu.uDm.value = dim; if (dust != null) U.uGl.value.w = dust; if (map) U.uMp.value.set(map.ppm / map.w, map.ppm / map.h, map.cx / map.w, map.cy / map.h);
    if (face) { U.tC.value = face[0]; U.uPt.value.set(face[4] ?? 1, face[1], face[2] ?? 1, face[3] ?? .12); } else U.uPt.value.x = 0; const s = shift || [0, 0]; U.uSh.value.set(s[0], s[1], word?.rot || 0, 1);
    if (crack) { U.tK.value = crack[0]; U.uCk.value.set(crack[1], crack[2], crack[3], 1); } else U.uCk.value.w = 0; U.uTx.value = decal ? 1 : 0; if (decal) U.tX.value = decal;
    if (word) { U.tW.value = word.tex; U.uWd.value.set(1, word.d, word.lit[0], word.lit[1]); U.uWf.value.set(word.flash[0], word.flash[1], 0); U.uWm.value.set(1 / word.w, 1 / word.h, word.off?.[0] || 0, word.off?.[1] || 0); U.uSh.value.w = word.cut || 0; } else U.uWd.value.x = 0;
    const o = off || [0, 0, .3]; U.uOf.value.set(o[0], o[1], this.hh, o[2]); return this;
  }
  /** 机位 eye 看镜心时，深度 d 处虚像的偏移（取反即归心） */
  center(eye, d, pos = this.obj.position, quat = this.obj.quaternion) { const v = eye.clone().sub(pos).applyQuaternion(quat.clone().invert()); return [v.x / v.z * d, v.y / v.z * d]; }
}

// ================================================================ 炸碎后悬停、再被吸成圆环的碎粒
const GVS = `#define S smoothstep
 attribute vec4 aC,aR; attribute vec3 aF; attribute vec4 aE; uniform vec4 uS,uHt; uniform vec4 uRg; varying vec2 vU,vU1; varying vec3 vP,vF; varying vec4 vR; varying float vK,vA;
 mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);} mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);} mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
 void main(){float dt=max(uS.x,0.),kt=uS.y;vec2 c0=aC.xy,d0=c0-uHt.xy;float r0=length(d0)+1e-3;vec2 n=d0/r0;float e=1.-exp(-dt*(12.+9.*aR.x)),j=(aR.y-.5)*1.1;vec2 nd=vec2(n.x*cos(j)-n.y*sin(j),n.x*sin(j)+n.y*cos(j));
  // 悬停处：越远越散，中间留空给大字；深度前后拉开
  vec3 H=vec3(c0+nd*(r0*.30+70.+640.*pow(aR.z,1.7))*vec2(1.18,.78),mix(-760.,560.,pow(aR.w,.9)));H.xy+=nd*(9.*(1.-exp(-dt*1.2))+dt*5.);H.y+=dt*(3.+6.*aR.x);vec3 pos=mix(vec3(c0,0.),H,e);
  float sp=exp(-dt*(8.+6.*aR.w))*(1.-exp(-dt*70.));mat3 M=rx((aR.y-.5)*1.45*e+13.*(aR.z-.5)*sp)*ry((aR.z-.5)*1.55*e+14.*(aR.x-.5)*sp)*rz((aR.x-.5)*2.2*e);vec3 q=position;vec3 sc=vec3(1.);vA=1.;vK=0.;
  if(kt>-.5){float pick=step(fract(aC.w*.61803),.70);vec2 h=H.xy-uRg.xy;float th=atan(h.x,-h.y);th=th<0.?th+6.28318:th;float ts=th/6.28318*.40+.05*aR.x-.02,u=clamp((kt-ts)/(.13+.05*aR.w),0.,1.),k=pow(u,2.6)*pick,sl=max(kt-ts-.15,0.);float a=th+.20*k+.62*(1.-exp(-sl*6.))*pick;float r=mix(length(h),uRg.z+(aR.y-.5)*12.*(1.-S(0.,.2,sl)),k);
   vec3 p2=vec3(uRg.x+sin(a)*r,uRg.y-cos(a)*r,mix(H.z,0.,k));pos=mix(pos,p2,step(1e-4,k));mat3 M2=rz(-a);M=mat3(mix(M[0],M2[0],k),mix(M[1],M2[1],k),mix(M[2],M2[2],k));float L=26.+38.*aR.x;sc=mix(vec3(1.),vec3(L/aC.z,min(1.,3.6/aC.z),.25),k)*(1.-S(.13,.30,sl)*pick);sc.x*=1.+.9*S(.0,.2,sl)*pick;vK=S(.45,1.,k);
   float o=(1.-pick)*S(0.,.30,kt-.16*aR.x);pos.xy+=nd*46.*o;vA=1.-(1.-pick)*S(.04,.34,kt-.16*aR.x);}
  q=q*sc;q.y-=q.x*q.x/(2.*uRg.z)*step(.001,vK);q=M*q;vec4 m=modelViewMatrix*vec4(vec3(pos.x-960.,540.-pos.y,pos.z)+q,1.);vP=m.xyz;vF=aF;vR=aR;vU=vec2(c0.x+position.x,c0.y-position.y);vec2 lq=vec2(position.x,-position.y)/aC.z;float cr=cos(aE.w),sr=sin(aE.w);vU1=aE.xy+vec2(cr*lq.x-sr*lq.y,sr*lq.x+cr*lq.y)*aE.z;gl_Position=projectionMatrix*m;}`;
const GFS = `#define S smoothstep
 #define sat(x) clamp(x,0.,1.)
 varying vec2 vU,vU1; varying vec3 vP,vF; varying vec4 vR; varying float vK,vA; uniform sampler2D tC; uniform vec4 uS;
 vec3 ig(vec3 c){vec3 l=pow(max(c,0.),vec3(2.2));float pk=max(l.r,max(l.g,l.b));if(pk>.62){float np=min(pk,.986);l*=(.1444/(1.-np)+.24)/pk;}return l;}
 void main(){vec3 n=normalize(cross(dFdx(vP),dFdy(vP))),v=normalize(-vP);if(dot(n,v)<0.)n=-n;vec3 r=reflect(-v,n);float li=max(dot(n,normalize(vec3(-.55,.72,.45))),0.),gl=S(.93,.99,dot(r,normalize(vec3(-.42,.62,.66))));vec3 c;
  if(vF.y<.5){float mx=S(.0,.07,uS.x);vec2 a=vU/vec2(1920.,1080.),b=(vU1+n.xy*vec2(46.,-46.)*mx)/vec2(1920.,1080.);vec3 c0=texture2D(tC,vec2(a.x,1.-a.y)).rgb,c1=texture2D(tC,vec2(b.x,1.-b.y)).rgb;c=mix(c0,c1,mx);c=mix(c,(c-.42)*1.18+.42,mx);c*=mix(1.,.50+.70*li,mx);c+=vec3(.78,.92,.97)*gl*.20*mx;vec2 gd=vec2(dFdx(vF.x),dFdy(vF.x));float w=length(gd)+1e-5,el=sat(.42+.75*dot(-gd/w,normalize(vec2(-.55,.83)))),ed=S(1.9,.5,vF.x/w)+S(4.2,1.,vF.x/w)*.20;c=mix(c,vec3(.86,.95,.98)*(.25+.80*el),sat(ed)*mx);}
  else c=mix(vec3(.05,.085,.09),vec3(.62,.78,.80),sat(li*1.1+.25*sin(vF.z*9.+vR.y*6.)))+gl*.3;
  c=mix(c,vec3(.90,.98,1.),vK*.92);gl_FragColor=vec4(ig(c)*vA,vA);}`;
/** 凸多边形裁切：保留 poly 落在凸形 K（顺/逆时针皆可）内的部分 */
export function clipConvex(poly, K) { const sg = Math.sign(K.reduce((s, p, i) => { const q = K[(i + 1) % K.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)); let P = poly; for (let i = 0; i < K.length && P.length; i++) { const a = K[i], b = K[(i + 1) % K.length], D = p => sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])), o = []; P.forEach((p, j) => { const q = P[(j + 1) % P.length], dp = D(p), dq = D(q); if (dp >= 0) o.push(p); if (dp * dq < 0) { const s = dp / (dp - dq); o.push([lerp(p[0], q[0], s), lerp(p[1], q[1], s)]); } }); P = o; } return P; }
/**
 * 一片镜子炸成的碎粒群（与画面 1:1 对齐的透视）。outline 凸多边形（画面像素），eyes 倒影图层里的眼睛中心（像素）：每粒碎片里都留着一只。
 *   .render(g, tex, {dt:炸开后秒数, kt:吸环开始后秒数(默认未开始), ring:[cx,cy,R], dof:最大虚化, bloom, a})
 */
export class EyeGrains {
  constructor(outline, { n = 460, hit = [960, 540], eyes = [[960, 540]], seed = 7, depth = 13, k = 1.25 } = {}) {
    const R = rng(seed), cells = voronoi(seed, n, { focus: { x: hit[0], y: hit[1], k } }).map(q => clipConvex(q.poly, outline)).filter(p => p.length > 2), P = [], C4 = [], R4 = [], F3 = [], E4 = []; let id = 0;
    for (const poly of cells) {
      let A = 0, cx = 0, cy = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], w = p[0] * q[1] - q[0] * p[1]; A += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; }); A /= 2; if (Math.abs(A) < 60) continue; cx /= 6 * A; cy /= 6 * A; const L = poly.map(p => [p[0] - cx, -(p[1] - cy)]), rad = Math.max(...L.map(p => Math.hypot(...p))), rn = [R(), R(), R(), R()], ey = eyes[R() < .5 ? 0 : eyes.length - 1], e = [ey[0] + (R() - .5) * 36, ey[1] + (R() - .5) * 22, lerp(74, 150, R()), (R() - .5) * .9], d = Math.min(depth, rad * .5);
      const put = (x, y, z, f, s, w) => { P.push(x, y, z); C4.push(cx, cy, rad, id); R4.push(...rn); F3.push(f, s, w); E4.push(...e); }; L.forEach((p, i) => { const q = L[(i + 1) % L.length]; put(0, 0, 0, 1, 0, i); put(p[0], p[1], 0, 0, 0, i); put(q[0], q[1], 0, 0, 0, i); for (const [v, z] of [[p, 0], [p, 1], [q, 1], [p, 0], [q, 1], [q, 0]]) put(v[0], v[1], -z * d, z, 1, i); }); id++;
    }
    const G = new THREE.BufferGeometry(), at = (k, a, n) => G.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); at('position', P, 3); at('aC', C4, 4); at('aR', R4, 4); at('aF', F3, 3); at('aE', E4, 4); this.n = id;
    const U = this.u = { tC: { value: null }, uS: { value: v4(0, -9, 0, 0) }, uHt: { value: v4(hit[0], hit[1], 0, 0) }, uRg: { value: v4(960, 540, 330, 0) } }, m = this.mesh = new THREE.Mesh(G, new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, uniforms: U, side: THREE.DoubleSide, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.cam = new THREE.PerspectiveCamera(38, 16 / 9, 60, 9000); this.cam.position.set(0, 0, DIST); this.cam.updateMatrixWorld(true);
  }
  render(g, tex, { dt = 0, kt = -9, ring = [960, 540, 330], dof = 9, bloom = .22, a = 1 } = {}) { this.u.tC.value = tex; this.u.uS.value.set(dt, kt, 0, 0); this.u.uRg.value.set(ring[0], ring[1], ring[2], 0); g.scene3d(this.scene, this.cam, { a, bloom: { k: bloom, thr: 1.6 }, dof: dof ? { f: DIST, a: 16, max: dof } : null }); }
}

/** 满地细碎的镜屑：list=[[x,y,z,半径,倾x,倾z,种子]…]（米），各按朝向闪一点天光。返回 Mesh，.set({grade,sky,bar}) */
export function mirrorBits(list) {
  const p = [], n = [], e = [], q = new THREE.Quaternion(), v = new THREE.Vector3(); for (const [x, y, z, r, rx, rz, sd] of list) { const R = rng(sd), m = R() < .6 ? 3 : 4, a0 = R() * TAU, P = []; for (let i = 0; i < m; i++) { const a = a0 + (i + (R() - .5) * .7) / m * TAU, d = r * (.45 + .75 * R()) * (i === 0 ? 1.5 : 1); P.push([Math.cos(a) * d, 0, Math.sin(a) * d]); } q.setFromEuler(new THREE.Euler(rx, 0, rz)); const N = v.set(0, 1, 0).applyQuaternion(q).toArray(), put = (w, k) => { const o = new THREE.Vector3(...w).applyQuaternion(q); p.push(o.x + x, o.y + y, o.z + z); n.push(...N); e.push(k); }; P.forEach((a, i) => { put([0, 0, 0], 1); put(P[(i + 1) % m], 0); put(a, 0); }); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('aE', new THREE.Float32BufferAttribute(e, 1)); const gr = v4(1, 1, 1, 0);
  const M = new THREE.Mesh(G, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uGr: { value: gr } }, vertexShader: 'attribute float aE; varying float vE; varying vec3 vN,vW; void main(){vE=aE;vN=normal;vW=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying float vE; varying vec3 vN,vW;\n${MGL}\nvoid main(){vec3 V=normalize(cameraPosition-vW),r=reflect(-V,normalize(vN));r.y=max(r.y,.12);vec3 c=sky(normalize(r))*1.7+vec3(.40,.485,.52)*bars(r);float w=fwidth(vE)+1e-5;c=mix(c,vec3(.50,.60,.63),S(2.,.4,vE/w)*.75);gl_FragColor=vec4(ig(c),1.);}` }));
  M.castShadow = true; M.material.shadowSide = THREE.DoubleSide; M.set = ({ grade = [1, 1], sky = 1, bar = 0 }) => gr.set(grade[0], grade[1], sky, bar); return M;
}
