/**
 * 焊缝与钢火花（L6 末粒火花字的亮轨、L7 白热焊缝；任何「烧开一条线」都能用）。
 *   import { seamLine, bead, arcPoint, strip, steel, feed, HOT } from '../kit/weld.js';
 * 线的描述统一为 { p:[x,y] 线上一点, ang 方向角(弧度，画面角，-.665≈左下→右上) }；沿线坐标 s 从 p 起算，法向正侧 = 方向顺时针转 90°（左下→右上时是右下侧）= 已焊过的一侧。
 *   seamLine(g,{p,ang,s0,s1,k,w})                         炽白芯 + 猩红灼边的亮线（加色）；s0..s1 显示范围，w 芯半宽 px
 *   bead(g,{p,ang,w,k,pt,cool})                           紧贴线后方的一道鱼鳞焊道，离焊点越远越冷（over）；w 焊道宽 px，pt 焊点沿线坐标 s，cool 冷却长度 px
 *   strip(g,{p,ang,d0,d1,age,k})                          刚焊过的一条带（法向 d0..d1）：先烧白，随即冷成猩红余烬；age 秒
 *   arcPoint(g,{x,y,k,star,seed})                         焊点：炽白弧光 + 十字星芒（加色），自带细抖
 *   steel(ctx,t,B)                                        钢火花：抛物线长拖尾、白热转猩红、落尽前分叉炸开。B=[{t0,n,x,y,ang,spread,v:[a,b],life:[a,b],g,drag,seed,w,fork}]，配 g.ink(…,{blend:'add',gain:2~3})
 *   feed(t,{ta,tb,at:(t)=>[x,y],every,n,…})               焊点持续喷溅：[ta,tb] 内每 every 秒吐一小把，返回 B 交给 steel()
 *   HOT                                                    GLSL：vec3 hot(float h)，h 1→0 = 炽白 → 粉白 → 猩红 → 暗红 → 熄
 */
import { clamp, lerp, h2, TAU, E } from '../core/time.js';
export const HOT = 'vec3 hot(float h){h=clamp(h,0.,1.);vec3 c=mix(vec3(0.),vec3(.30,.012,.024),S(0.,.16,h));c=mix(c,vec3(1.02,.075,.12),S(.12,.42,h));c=mix(c,vec3(1.45,.62,.56),S(.42,.70,h));return mix(c,vec3(2.1,2.02,1.98),S(.66,.95,h));}\n';
const LN = 'vec2 q=P-uA.xy; vec2 d=uA.zw; float s=dot(q,d), v=dot(q,vec2(-d.y,d.x));';
const A4 = o => [o.p[0], o.p[1], Math.cos(o.ang), Math.sin(o.ang)];
export function seamLine(g, o) {
  const { s0 = -4000, s1 = 4000, k = 1, w = 4.2 } = o; if (k <= 0 || s1 <= s0) return;
  g.gen(`uniform vec4 uA,uB; void main(){${LN} float m=S(uB.x-2.,uB.x+60.,s)*S(uB.y+2.,uB.y-10.,s); if(m<=0.)discard; float fl=vn(vec2(s*.013,uT*17.)); float w=uB.w*(.80+.42*fl); float j=(vn(vec2(s*.045,uT*6.))-.5)*uB.w*.55; float a=abs(v+j); float cr=exp(-pow(a/w,2.)*1.4); vec3 c=vec3(1.,.975,.96)*cr*2.7+vec3(1.,.46,.42)*exp(-a/(w*2.1))*1.05+vec3(1.,.075,.12)*exp(-a/(w*6.5))*.95+vec3(.95,.05,.09)*exp(-a/(w*26.))*.17; o=vec4(c*m*uB.z,0.);}`, { uA: A4(o), uB: [s0, s1, k, w] }, 'add', 'weld.line');
}
export function bead(g, o) {
  const { w = 24, k = 1, pt = 0, cool = 420, s0 = -4000, s1 = 4000 } = o; if (k <= 0) return;
  g.gen(`${HOT}uniform vec4 uA,uB,uC; void main(){${LN} float y=(v-uB.x*.5-1.)/(uB.x*.5); if(abs(y)>1.35)discard; float ed=(vn(vec2(s*.11,3.))-.5)*.18; float in_=S(1.02,.90,abs(y)+ed)*S(uC.x,uC.x+40.,s)*S(uC.y,uC.y-14.,s); float ph=s/9.5-sqrt(max(0.,1.-y*y))*1.25+(vn(vec2(s*.03,1.))-.5)*1.6; float f=fract(ph); float n=h11(floor(ph)+3.); float rg=S(0.,.30,f)*S(1.,.42,f); float dm=sqrt(max(0.,1.-y*y*.92)); vec3 st=vec3(.155,.175,.19)*(.25+1.25*rg)*(.45+.75*dm)*(.8+.4*n); st+=vec3(.55,.62,.66)*pow(rg,7.)*S(.75,.1,abs(y+.28))*.16; float sd=s-uB.y; float h=exp(-abs(sd)/(sd>0.?uB.z*.42:uB.z))*.74+.20+.16*(n-.5)+.10*(vn(vec2(s*.012,9.))-.5)+.03*sin(uT*31.+s*.1); vec3 c=st*(1.-S(.25,.6,h)*.5)+hot(h)*(.26+.86*rg)*(.50+.5*dm); o=vec4(c,1.)*in_*uB.w; }`, { uA: A4(o), uB: [w, pt, cool, k], uC: [s0, s1, 0, 0] }, 'over', 'weld.bead');
}
export function strip(g, o) {
  const { d0, d1, age, k = 1 } = o; if (age < 0 || age > 2.6 || k <= 0) return; const T = age < .035 ? 1 : Math.exp(-(age - .035) * 3.9), em = Math.exp(-age * 1.15);
  g.gen(`${HOT}uniform vec4 uA,uB; uniform vec2 uC; void main(){${LN} float W=uB.y-uB.x; float x=(v-uB.x)/W; if(x<-.04||x>1.12)discard; float T=uB.z; float rag=x+((vn(vec2(s*.013,7.))-.5)*.16+(vn(vec2(s*.07,3.))-.5)*.10+(vn(vec2(s*.31,v*.2))-.5)*.05)*min(1.,70./W); float in_=S(-.015,.02,x)*S(1.02,.90,rag); float st=fbm(vec2(s*.0045,v*.085)+uC.y*.02); float gr=vn(vec2(s*.16,v*.36)); float h=T*(1.14-.80*x*(1.-T*.72))+(st-.5)*.62*T*(1.2-T)+(gr-.5)*.16*T; h=max(h,0.); float oc=S(.58,.92,h); float fk=pow(vn(vec2(s*.045,v*.24)+st*2.),7.)*3.2+pow(gr,9.)*2.; vec3 c=hot(h)*mix(.72,1.,oc)+vec3(1.,.09,.13)*fk*uC.x*S(1.,.2,x)*.75; o=vec4(c,oc)*in_*uB.w; }`, { uA: A4(o), uB: [d0, d1, T, k], uC: [em, age] }, 'over', 'weld.strip');
}
export function arcPoint(g, { x, y, k = 1, star = 1, seed = 1, r = 8 }) {
  if (k <= 0) return; const f = Math.floor(g.t * 60), j = .82 + .36 * h2(f, seed), a = (h2(f, seed + 5) - .5) * .10;
  g.gen(`uniform vec4 uA,uB; void main(){vec2 d=P-uA.xy; float r=length(d); vec2 e=rot(uB.x)*d; float R=uA.w; vec3 c=vec3(1.,.985,.975)*(exp(-pow(r/R,2.))*4.2+exp(-r/(R*1.6))*1.0); c+=vec3(1.,.34,.34)*exp(-r/(R*7.))*.50+vec3(1.,.10,.15)*exp(-r/(R*24.))*.20;
   float L=150.*uB.y; float s1=exp(-abs(e.y)/1.25)*exp(-abs(e.x)/L)+exp(-abs(e.x)/1.25)*exp(-abs(e.y)/(L*.82)); vec2 f=rot(.7854)*e; float s2=exp(-abs(f.y)/1.)*exp(-abs(f.x)/(L*.30))+exp(-abs(f.x)/1.)*exp(-abs(f.y)/(L*.30)); c+=vec3(1.,.95,.93)*(s1*1.35+s2*.55)*step(.01,uB.y); float an=atan(d.y,d.x); c+=vec3(1.,.55,.5)*pow(vn(vec2(an*9.,uT*40.)),5.)*exp(-r/(R*9.))*1.3; o=vec4(c*uA.z,0.);}`, { uA: [x, y, k * j, r], uB: [a, star * (.9 + .2 * j), 0, 0] }, 'add', 'weld.arc');
}
export function steel(c, t, B, { hot = '#fffaf4', mid = '#ff8f7a', cold = '#e3122a' } = {}) {
  c.save(); c.lineCap = 'round';
  for (const b of B) {
    const dt = t - b.t0; if (dt < 0) continue; const { n = 6, x, y, ang = 0, spread = 1, v = [260, 1500], life = [.25, .9], g = 1700, drag = 1.5, seed = 1, w = 1.6, fork = .24, r0 = 0 } = b;
    for (let i = 0; i < n; i++) {
      const h = q => h2(i * 1.71 + seed * 23.3, q * 7.9 + seed * .7), L = lerp(life[0], life[1], h(1) ** 1.5); if (dt > L) continue;
      const a = ang + (h(2) + h(9) - 1) * spread, sp = lerp(v[0], v[1], h(3) ** 1.7), D = drag * (.7 + .6 * h(4)), ca = Math.cos(a), sa = Math.sin(a), pos = q => { const s = r0 + sp * (1 - Math.exp(-D * q)) / D; return [x + ca * s, y + sa * s + g * q * q * .5]; };
      const kf = .74, fk = h(5) < fork, k = dt / L, q1 = fk ? Math.min(dt, L * kf) : dt, tr = .055 * (.45 + h(7)) * (1 - .35 * k), W = w * (.4 + 1.25 * h(6) ** 2) * (1 - k * .45), al = k < .8 ? 1 : (1 - k) / .2;
      if (!fk || k < kf + .08) {
        const a0 = pos(Math.max(0, q1 - tr)), a1 = pos(Math.max(0, q1 - tr * .5)), a2 = pos(q1), col = k < .30 ? hot : k < .62 ? mid : cold;
        c.globalAlpha = al * .42; c.strokeStyle = cold; c.lineWidth = W * 2.6; c.beginPath(); c.moveTo(...a0); c.quadraticCurveTo(...a1, ...a2); c.stroke(); c.globalAlpha = al; c.strokeStyle = col; c.lineWidth = W; c.beginPath(); c.moveTo(...a1); c.lineTo(...a2); c.stroke();
        if (k < .5) { c.fillStyle = hot; c.beginPath(); c.arc(a2[0], a2[1], W * .95, 0, TAU); c.fill(); }
      }
      if (fk && k >= kf) { const q0 = L * kf, o = pos(q0), u = (k - kf) / (1 - kf), va = Math.atan2(sa * sp * Math.exp(-D * q0) + g * q0, ca * sp * Math.exp(-D * q0)), R = (8 + 22 * h(8)) * E.outCubic(u), y = g * (u * L * (1 - kf)) ** 2 * .5; c.globalAlpha = 1 - u * u; c.strokeStyle = u < .3 ? hot : mid; c.lineWidth = Math.max(.6, W * .42); c.beginPath(); for (let j = 0; j < 4; j++) { const aa = va + (h2(j, i + seed) - .5) * 1.7, rr = R * (.35 + .9 * h2(j + 9, i)); c.moveTo(o[0] + Math.cos(aa) * rr * .45 * u, o[1] + Math.sin(aa) * rr * .45 * u + y); c.lineTo(o[0] + Math.cos(aa) * rr, o[1] + Math.sin(aa) * rr + y); } c.stroke(); }
    }
  } c.restore();
}
export function feed(t, { ta, tb, at, every = 1 / 45, n = 3, life = [.25, .9], seed = 1, ...o }) { const B = [], a = Math.max(0, Math.ceil((t - life[1] - ta) / every)), z = Math.floor((Math.min(t, tb) - ta) / every); for (let i = a; i <= z; i++) { const t0 = ta + i * every, p = at(t0); B.push({ t0, n, x: p[0], y: p[1], life, seed: seed + i * 1.37, ...o }); } return B; }
