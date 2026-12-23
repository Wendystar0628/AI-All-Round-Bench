/**
 * 正上方俯拍的混凝土测绘地面（全片同一块地：D5–D6 正放、I1 倒放、L4–L5 收紧、L11 裂缝喷光）。
 *   import { topdown, heightRuler, asks, CORE } from '../kit/topdown.js';
 *   const td = topdown(g, { …参数… });      // 直接画进当前图层：地面 → under(td) → 立绘 → 前景飞片；返回坐标换算器 td
 * 所有平面坐标都用「R01–R04 插画像素」（1768×1616）：脸 (890,605)、双眼 (812,598)(962,598)、裂心 CORE=(890,930)、左掌 (430,540)、右掌 (1350,540)。
 * 镜头   at:[px,py] 落在画面 (x,y)（默认 960,540）；zoom=立绘缩放（1.1≈贴近，.5≈远去，越小镜头越高）；rot 弧度（顺时针）
 * 立绘   art:'R01'|…|null（隐藏）；fig:{…}=并入 g.art 的调色项（exp/con/sat/mul/rim…）；figA 透明；debris:0..1.2 画中碎块层的放大（1=原位，切帧瞬间从 .86 弹到 1 很有力）；debrisA
 *        glow:{c:[r,g,b],k,w}（身下强光勾出的整圈亮边）；art 列表里请始终带上 'R01'（用它的轮廓把人和碎块分开）
 * 裂纹   crack 0..1 = 裂纹前沿半径进度（.12≈R01，.3≈R02，.55≈R03，1≈满幅；倒着给就是收拢）；open 0..1+ 板块松开的程度
 *        front:{k,c} 前沿窜亮；net:{k,c} 整张裂纹网一起亮（猩红/白）；pit:{k,c} 裂缝底下的光；rays:{k,len} 光从裂缝朝镜头竖起的径向光幕
 * 碎片   bursts:[{k, seed, n:[块数,刃数]=[58,44], r:[起始半径], out:[外飞px], up:[升高占镜头高度的比例], size:[小,大], red:0..1 猩红刃比例, spin, dir:[角,扇角], a}]，k 0..1：0=嵌在地里，1=飞过镜头；倒着给就是倒飞入地
 * 光     tone:'cold'|'blood'|'light'|'ash' 或自定义对象，或 [A,B,k] 在两种之间过渡；pool:{x,y,r,k,soft} 顶光池；lit 总曝光倍率；survey 0..1 测绘线强度
 * 钩子   under(td) 画在地面与立绘之间（身下大字）；mid(td) 立绘之后、前景飞片之前
 * 附件   heightRuler(ctx,h,{x,y0,y1,a,col,hot,px}) 右缘高度标尺，随镜头高度 h(米) 滚动；asks(ctx,n,{x,y,total,state:0 等待回应|1 无回应(红)|2 撤回(红),a,k,label,reply}) 左上「请求/回应」读数牌；tdView(g,o) 只取换算器 td 不作画
 * td     td.pt([px,py],h=0)→画面坐标；td.scale(h)；td.space(h,fn) 在高度 h(米) 的平面里用插画像素坐标作画；td.D 镜头高度(米)
 */
import { THREE, hex } from '../core/gfx.js';
import { getArt } from '../core/assets.js';
import { std, env, texs } from './mat.js';
import { crackNet } from './shards.js';
import { rng, clamp, lerp, h2, TAU } from '../core/time.js';
import { mono, font, SERIF } from '../core/type.js';
import * as ui from './ui.js';

export const CORE = [890, 930], FACE = [888, 605];
const K = 1 / 560, FOV = 34, TAN = Math.tan(FOV * Math.PI / 360), AW = 1768, AH = 1616, FIG_H = .2, RMAX = 2350, PIT = .16;
const wx = px => (px - AW / 2) * K, wy = py => -(py - AH / 2) * K;
const DW = 3600, DH = 2540, DX = CORE[0] - DW / 2, DY = CORE[1] - DH / 2, TW = 3072, TH = Math.round(TW * DH / DW); // 印在地上的字与细裂纹

const TONES = {
  cold: { base: [.70, .78, .84], amb: [.030, .040, .048], key: [.80, .89, .96], fill: [.055, .075, .09], line: [.62, .84, .92], lineA: .9, paint: [.72, .82, .88], pit: [.004, .006, .008], k: 1,
    fig: { exp: 1.02, con: 1.08, sat: .88, keep: 1, mul: [.96, 1, 1.03] }, edge: [.07, .095, .115], shard: 1, shardC: [.80, .93, 1] },
  blood: { base: [.80, .13, .11], amb: [.026, .002, .003], key: [1.05, .20, .17], fill: [.085, .007, .009], line: [1, .24, .22], lineA: .8, paint: [1, .34, .30], pit: [.012, .0005, .001], k: 1,
    fig: { exp: 1.0, con: 1.16, sat: .30, keep: 1, mul: [1.10, .50, .47] }, edge: [.085, .006, .010], shard: .8, shardC: [1.3, .28, .26] },
  light: { base: [.46, .52, .58], amb: [.008, .010, .013], key: [.20, .24, .28], fill: [.02, .026, .032], line: [.62, .82, .88], lineA: .4, paint: [.7, .8, .85], pit: [1, .975, .93], k: 1,
    fig: { exp: .86, con: 1.2, sat: .05, keep: 1, mul: [.95, 1, 1.04] }, edge: [.05, .062, .075], shard: .6, shardC: [.8, .9, 1] },
  ash: { base: [.36, .44, .50], amb: [.005, .008, .011], key: [.07, .10, .125], fill: [.014, .022, .028], line: [.5, .7, .78], lineA: .25, paint: [.5, .6, .66], pit: [0, 0, 0], k: 1,
    fig: { exp: .26, con: 1.05, sat: .2, keep: .3, mul: [.72, .92, 1.08] }, edge: [.03, .045, .055], shard: .3, shardC: [.7, .9, 1] },
};
export { TONES };
const lin = c => (typeof c === 'string' ? hex(c).map(v => Math.pow(v, 2.2)) : c);
const mixV = (a, b, k) => typeof a === 'number' ? lerp(a, b ?? a, k) : Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], k)) : a;
const mixT = (A, B, k) => { const o = {}; for (const n in A) o[n] = n === 'fig' ? mixT(A.fig, B.fig, k) : mixV(A[n], B[n], k); return o; };
const toneOf = t => typeof t === 'string' ? TONES[t] : Array.isArray(t) ? mixT(toneOf(t[0]), toneOf(t[1]), t[2]) : t || TONES.cold;

const GN = `
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
#define S smoothstep
#define sat(x) clamp(x,0.,1.)
`;
// 板块着色：混凝土反照率/凹凸 + 斜掠主光 + 测绘线 + 印字 + 裂缝倒角、前沿与底光。uE=1 时只输出发光（给光幕用）
const PV = `attribute vec2 aC; attribute vec4 aR; attribute vec4 aE; attribute float aD; uniform float uFront,uWid,uGap,uTilt,uLift; varying vec3 vP; varying vec4 vEd; varying vec3 vN; varying float vQ,vTop,vTone; varying vec2 vCe;
void main(){ vec3 p=position; vP=position; float q=smoothstep(0.,1.,(uFront-aD)/uWid); vec2 d=aC-p.xy; float L=length(d); float near=1.-smoothstep(.05,.70,aD); p.xy+=d/max(L,1e-4)*min(uGap*q*(.18+aR.x*aR.x*1.3)*(.35+near*1.15),L*.42); vec2 tl=(aR.yz-.5)*uTilt*q*(.35+near); p.z+=dot(p.xy-aC,tl)+((aR.w-.62)*uLift*(.2+near)-step(.90,aR.x)*near*uLift*1.2)*q;
 vN=normal; if(aE.w>.5)vN=normalize(vec3(-tl,1.)); vEd=aE; vQ=q; vTop=aE.w; vTone=aR.y; vCe=aC; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const PF = `${GN} varying vec3 vP; varying vec4 vEd; varying vec3 vN; varying float vQ,vTop,vTone; varying vec2 vCe;
uniform sampler2D tAl,tPk,tDc; uniform vec4 uPool,uDc; uniform vec2 uCo; uniform vec3 uBase,uAmb,uKey,uFill,uL,uLine,uPaint,uPit,uFrC,uNetC; uniform float uPx,uLineA,uFront,uFrK,uNetK,uPitK,uE,uK,uSoft,uT;
float ln(float d,float w){return S((w*.5+.75)*uPx,(w*.5-.35)*uPx,d);}
void main(){ vec2 p=vP.xy; float r=length(p-uCo); vec2 du=(vec2(p.x/${K.toFixed(8)}+${(AW / 2).toFixed(1)},-p.y/${K.toFixed(8)}+${(AH / 2).toFixed(1)})-uDc.xy)/uDc.zw; vec4 dc=vec4(0.); if(du.x>0.&&du.y>0.&&du.x<1.&&du.y<1.)dc=texture2D(tDc,du);
 float rn=r/${(RMAX * K).toFixed(5)}; if(vEd.x>5.&&rn<uFront+.05)discard; float arr=dc.g>.02?dc.b/dc.g:1.; float fk=dc.g*S(0.,.05,uFront*1.02-arr); float ed=vEd.x;
 float fr=exp(-pow((rn+(vn(p*5.)-.5)*.05-uFront)/.055,2.)); float eg=S(3.2*uPx+.003,0.,ed)*step(.001,vQ);
 vec3 em=uFrC*uFrK*(exp(-pow((arr-uFront)/.06,2.))*S(.15,.6,dc.g)*1.5+fr*S(.009,0.,ed)*1.3*step(.02,vQ+fr*.3)); em+=uNetC*uNetK*mix(1.25,.30,S(.22,.95,rn))*(eg*vQ*(.55+.9*vn(p*5.))+fk*S(.3,.8,dc.g));
 if(vTop<.5){ float dp=sat((vP.z+${PIT.toFixed(3)})/${PIT.toFixed(3)}); vec3 c=uBase*.22*(uAmb*2.+uKey*max(dot(vN,uL),0.)*.8)*mix(.12,1.,dp*dp); c+=uPit*uPitK*mix(1.1,.12,dp)*.9; if(uE>.5)c=uPit*uPitK*(1.-dp)*.8; c+=em*dp*.6; gl_FragColor=vec4(c,1.); return; }
 if(uE>.5){ gl_FragColor=vec4(em+uPit*uPitK*fk*S(.35,.9,dc.g)*1.2,1.); return; }
 vec2 uv=p/3.+vec2(.13,.27); vec3 al=texture2D(tAl,uv).rgb; al=mix(al,vec3(dot(al,vec3(.33))),.3); vec4 pk=texture2D(tPk,uv); float e=.0013; float hx=texture2D(tPk,uv+vec2(e,0.)).r-pk.r,hy=texture2D(tPk,uv+vec2(0.,e)).r-pk.r;
 float bw=S(.034,.0,ed)*vQ; float chip=S(.52,.75,vn(p*46.)*.6+vn(p*120.)*.4)*S(.05,.0,ed)*vQ; vec3 N=normalize(vec3(-hx*1.5,-hy*1.5,1.)+vec3(vN.xy*1.5,0.)+vec3(vEd.yz*(bw*.85+chip*.5),0.));
 float pr=length((p-uPool.xy)/uPool.z); float pool=pow(1.-S(uSoft*.12,1.,pr),1.7); pool+=.10*exp(-pow((pr-.66)/.035,2.)); pool*=uPool.w;
 float nl=max(dot(N,uL),0.)/uL.z; float grime=.80+.42*vn(p*1.3+3.)*vn(p*3.1+9.)+.10*(vn(p*22.)-.5); float tone=1.+(vTone-.5)*.34*vQ;
 vec3 c=al*uBase*2.6*grime*tone*(uAmb*1.2+uKey*nl*pool+uFill*(.35+.65*pool));
 // 测绘线：0.5 m 细格、交点十字、环绕她的测距环与刻度
 vec2 g=abs(fract(p/.5+.5)-.5)*.5; float gd=min(g.x,g.y); float ga=ln(gd,1.)*.16; float cr=min(max(g.x,0.),1.); float arm=step(max(g.x,g.y),.030)*ln(min(g.x,g.y),1.5)*.95;
 float an=atan(p.y-uCo.y,p.x-uCo.x); float rg=0.; for(int i=0;i<5;i++){float R=.95+float(i)*.62; float w=i==1?2.2:1.; rg+=ln(abs(r-R),w)*(i==1?.8:.42)*(i==2?step(.42,fract(an*10.)):1.);}
 float ta=an/6.2831853*180.; float tk=abs(fract(ta+.5)-.5)/180.*6.2831853*r; float mj=step(abs(fract(ta/15.+.5)-.5)*15.,.5); float tl=mix(.032,.075,mj); rg+=ln(tk,1.3)*step(1.57,r)*step(r,1.57+tl)*.75; float tk2=abs(fract(ta/5.+.5)-.5)*5./180.*6.2831853*r; rg+=ln(tk2,1.)*step(2.81-.05,r)*step(r,2.81)*.5;
 float wear=S(.16,.46,vn(p*7.+5.)*.5+pk.r*.55+.12); float lit=sat(.10+pool*.95); c=mix(c,uLine*(uAmb*2.2+uKey*.62*lit),sat((ga+arm+rg)*uLineA*wear)); c=mix(c,uPaint*(uAmb*2.2+uKey*.55*lit),dc.r*wear*.86*sat(uLineA*1.6));
 c*=1.-fk*.86; c*=1.-S(2.2*uPx+.004,0.,ed)*vQ*.55*(1.-uPitK*.5); c+=uKey*pool*bw*max(dot(vEd.yz,uL.xy),0.)*.16;
 float dst=length(p-uCo); c+=uPit*uPitK*(S(.10,.0,ed)*vQ*.20+fk*S(.35,.9,dc.g)*1.1+exp(-dst*1.6)*.02*vQ);
 c+=em; gl_FragColor=vec4(c*uK,1.); }`;

// 以 pts 为种子切多边形；放射状布点（同一圈内密、圈与圈之间疏）→ 指向裂心的长条碎块，像被砸出来的，而不是干裂的泥
function cellsOf(P, w, h) {
  const out = []; P.forEach((p, i) => { let poly = [[0, 0], [w, 0], [w, h], [0, h]]; for (let j = 0; j < P.length && poly.length; j++) { if (j === i) continue; const q = P[j], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = q[0] - p[0], ny = q[1] - p[1]; poly = cut(poly, mx, my, nx, ny); } if (poly.length > 2) out.push(poly); }); return out;
}
/** 保留 dot(n,p-m)<=0 的一侧 */
function cut(poly, mx, my, nx, ny) { const r = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny; if (da <= 0) r.push(a); if (da * db < 0) { const s = da / (da - db); r.push([lerp(a[0], b[0], s), lerp(a[1], b[1], s)]); } } return r; }
const cent = p => { let A = 0, x = 0, y = 0; for (let k = 0; k < p.length; k++) { const [a, b] = p[k], [c, d] = p[(k + 1) % p.length], q = a * d - c * b; A += q; x += (a + c) * q; y += (b + d) * q; } return A ? { c: [x / 3 / A, y / 3 / A], area: Math.abs(A / 2) } : { c: p[0], area: 0 }; };
function plateGeo(seed) {
  const w = 5200, h = 3700, ox = CORE[0] - w / 2, oy = CORE[1] - h / 2, R0 = rng(seed), seeds = []; for (let i = 0; i < 5; i++) seeds.push([w / 2 + (R0() - .5) * 150, h / 2 + (R0() - .5) * 150]);
  [[190, 13], [395, 19], [680, 25], [1060, 29], [1540, 32], [2120, 34], [2800, 32], [3500, 26]].forEach(([r, n], j) => { const a0 = R0() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i + (R0() - .5) * .78) / n * TAU, q = r * (1 + (R0() - .5) * .34); seeds.push([w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q * .93]); } });
  const cells = []; for (const poly of cellsOf(seeds, w, h)) { const m = cent(poly), dx = m.c[0] - w / 2, dy = m.c[1] - h / 2, d = Math.hypot(dx, dy), pr = d < 520 ? .7 : d < 1250 ? .55 : .22; if (R0() < pr) { const a = Math.atan2(dy, dx) + (R0() < .55 ? Math.PI / 2 + (R0() - .5) * .5 : (R0() - .5) * 1.1), nx = Math.cos(a), ny = Math.sin(a); for (const s of [1, -1]) { const q = cut(poly, m.c[0], m.c[1], nx * s, ny * s); if (q.length > 2) cells.push({ poly: q, c: cent(q).c }); } } else cells.push({ poly, c: m.c }); }
  const nx = (x, y) => (Math.sin(x * .031 + y * .017) + Math.sin(x * .073 - y * .061 + 2) * .6 + (h2(Math.round(x), Math.round(y)) - .5) * 1.5) * 4, ny = (x, y) => (Math.sin(y * .033 - x * .013 + 1) + Math.sin(y * .069 + x * .057) * .6 + (h2(Math.round(y), Math.round(x) + 9) - .5) * 1.5) * 4;
  const P = [], N = [], C = [], R = [], Ed = [], Dd = [];
  cells.forEach((s, i) => {
    const pts = [], m = s.poly.length; for (let k = 0; k < m; k++) { let a = s.poly[k], b = s.poly[(k + 1) % m]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 46)); for (let j = 0; j < n; j++) { const q = j / n, x = lerp(a[0], b[0], q), y = lerp(a[1], b[1], q), edge = x < 2 || y < 2 || x > w - 2 || y > h - 2 ? 0 : 1; pts.push([wx(ox + x + nx(x, y) * edge), wy(oy + y + ny(x, y) * edge)]); } }
    const c = [wx(ox + s.c[0]), wy(oy + s.c[1])], d = Math.hypot(s.c[0] - w / 2, s.c[1] - h / 2) / RMAX, r = [0, 1, 2, 3].map(k => h2(i * 1.7, k * 3.3 + seed)), n = pts.length;
    const push = (x, y, z, nn, e, top) => { P.push(x, y, z); N.push(...nn); C.push(...c); R.push(...r); Ed.push(e, nn2[0], nn2[1], top); Dd.push(d); }; let nn2 = [0, 0];
    for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; let ex = (b[1] - a[1]) / L, ey = -(b[0] - a[0]) / L; let ap = (a[0] - c[0]) * ex + (a[1] - c[1]) * ey; if (ap < 0) { ex = -ex; ey = -ey; ap = -ap; } nn2 = [ex, ey];
      // 顶面三角（逆时针朝 +z）与侧壁
      const ccw = (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0]) > 0, u = ccw ? a : b, v = ccw ? b : a; push(c[0], c[1], 0, [0, 0, 1], ap, 1); push(u[0], u[1], 0, [0, 0, 1], 0, 1); push(v[0], v[1], 0, [0, 0, 1], 0, 1);
      const s_ = [ex, ey, 0]; push(u[0], u[1], 0, s_, 0, 0); push(u[0], u[1], -PIT, s_, 0, 0); push(v[0], v[1], -PIT, s_, 0, 0); push(u[0], u[1], 0, s_, 0, 0); push(v[0], v[1], -PIT, s_, 0, 0); push(v[0], v[1], 0, s_, 0, 0); }
  });
  const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); A('position', P, 3); A('normal', N, 3); A('aC', C, 2); A('aR', R, 4); A('aE', Ed, 4); A('aD', Dd, 1); return g;
}
// ---- 飞片几何：混凝土断块（厚、毛边）与镜刃（细长、起脊） ----
function flat(tris) { const p = []; for (const t of tris) for (const v of t) p.push(...v); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); const n = g.attributes.normal, u = new Float32Array(p.length / 3 * 2); for (let i = 0; i < n.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; u[i * 2] = (az >= ax && az >= ay ? x : ax > ay ? y : x) * .22 + .3; u[i * 2 + 1] = (az >= ax && az >= ay ? y : z) * .22 + .4; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; }
function slab(seed) { const R = rng(seed), n = 5 + Math.floor(R() * 3), T = [], B = [], M = [], th = .22 + R() * .22, tris = []; for (let i = 0; i < n; i++) { const a = (i + (R() - .5) * .7) / n * TAU, r = .6 + R() * .4, q = .55 + R() * .45; T.push([Math.cos(a) * r, Math.sin(a) * r, th]); M.push([Math.cos(a + .1) * r * (.92 + R() * .2), Math.sin(a + .1) * r * (.92 + R() * .2), (R() - .5) * th]); B.push([Math.cos(a) * r * q, Math.sin(a) * r * q, -th * (.7 + R() * .5)]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (i > 0 && i < n - 1) { tris.push([T[0], T[i], T[i + 1]]); tris.push([B[0], B[i + 1], B[i]]); } tris.push([T[i], M[i], M[j]], [T[i], M[j], T[j]], [M[i], B[i], B[j]], [M[i], B[j], M[j]]); } return flat(tris); }
function blade(seed) { const R = rng(seed), w = .09 + R() * .13, sk = (R() - .5) * .6, o = [[-1, (R() - .5) * .04, 0], [-.35 + sk * .4, w, 0], [1, (R() - .5) * .05, 0], [-.1 + sk, -w * (.5 + R() * .6), 0]], a = [-.3 + R() * .3, (R() - .5) * w * .4, .035 + R() * .03], b = [a[0] + .2, -a[1], -.03], tris = []; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tris.push([a, o[j], o[i]], [b, o[i], o[j]]); } return flat(tris); }

class TopDown {
  constructor(g) {
    this.g = g; const T = texs(g).concrete, U = this.U = { tAl: { value: T.al }, tPk: { value: T.pk }, tDc: { value: this.decal(g) }, uPool: { value: new THREE.Vector4() }, uDc: { value: new THREE.Vector4(DX, DY, DW, DH) }, uCo: { value: new THREE.Vector2(wx(CORE[0]), wy(CORE[1])) } };
    for (const n of ['uBase', 'uAmb', 'uKey', 'uFill', 'uL', 'uLine', 'uPaint', 'uPit', 'uFrC', 'uNetC']) U[n] = { value: new THREE.Vector3() }; for (const n of ['uPx', 'uLineA', 'uFront', 'uFrK', 'uNetK', 'uPitK', 'uE', 'uK', 'uSoft', 'uT', 'uWid', 'uGap', 'uTilt', 'uLift']) U[n] = { value: 0 }; this.L = new THREE.Vector3(-.52, .60, .72).normalize(); U.uL.value.copy(this.L);
    const S = this.ground = new THREE.Scene(), pm = this.pm = new THREE.ShaderMaterial({ uniforms: U, vertexShader: PV, fragmentShader: PF, side: THREE.DoubleSide }), pl = this.plates = new THREE.Mesh(plateGeo(7), pm); pl.frustumCulled = false; S.add(pl);
    { const q = new THREE.PlaneGeometry(26, 17), n = 4, A = (k, v) => q.setAttribute(k, new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => v).flat()), v.length)); q.translate(wx(CORE[0]), wy(CORE[1]), -.0015); A('aC', [0, 0]); A('aR', [.5, .5, .5, .5]); A('aE', [10, 0, 0, 1]); A('aD', [9]); const m = new THREE.Mesh(q, pm); m.frustumCulled = false; S.add(m); }
    this.pitM = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3() }, uCo: U.uCo }, vertexShader: 'varying vec2 vP; void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `${GN} varying vec2 vP; uniform vec3 uC; uniform vec2 uCo; void main(){float r=length(vP-uCo);gl_FragColor=vec4(uC*(.75+.5*vn(vP*4.))*(.55+.9*exp(-r*.55)),1.);}` });
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), this.pitM); pit.position.set(wx(CORE[0]), wy(CORE[1]), -PIT - .005); S.add(pit);
    this.front = new THREE.Scene(); this.lights = [];
    for (const s of [S, this.front]) { s.environment = env(g, 'studio'); s.environmentIntensity = .8; const d = new THREE.DirectionalLight(0xffffff, 3); d.position.copy(this.L).multiplyScalar(8); const d2 = new THREE.DirectionalLight(0xffffff, .9); d2.position.set(5, -4, 3); const am = new THREE.AmbientLight(0xffffff, .2); s.add(d, d2, am); this.lights.push([d, d2, am]); }
    const cm = this.cm = std(g, 'concrete', { color: 0xaebac2, env: .5 }), gm = this.gm = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .13, envMapIntensity: 1.7 }); cm.map = T.al; const sh = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uL: U.uL, uA: { value: .5 } }, vertexShader: 'uniform vec3 uL; varying float vH; void main(){vec4 w=instanceMatrix*vec4(position,1.); vH=w.z; w.xy-=uL.xy/uL.z*max(w.z,0.); w.z=.006; gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'varying float vH; uniform float uA; void main(){gl_FragColor=vec4(0.,0.,0.,uA*exp(-vH*1.4));}' });
    const geos = [[slab(3), 0], [slab(8), 0], [slab(17), 0], [slab(29), 0], [blade(2), 1], [blade(5), 1], [blade(9), 1]], MAX = 90; this.kinds = geos.map(([geo, k]) => { const mk = (s, m) => { const q = new THREE.InstancedMesh(geo, m, MAX); q.frustumCulled = false; q.count = 0; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (m !== sh) { q.setColorAt(0, new THREE.Color(1, 1, 1)); q.instanceColor.setUsage(THREE.DynamicDrawUsage); } s.add(q); return q; }; const lo = mk(S, k ? gm : cm), hi = mk(this.front, k ? gm : cm), sd = mk(S, sh); sd.renderOrder = 2; return { k, lo, hi, sd }; });
    this.cam = new THREE.PerspectiveCamera(FOV, 16 / 9, .05, 60); this.rtE = new THREE.WebGLRenderTarget(960, 540, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.rtE.texture.colorSpace = THREE.NoColorSpace; this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.X = new THREE.Vector3(); this.P = new THREE.Vector3(); this.S3 = new THREE.Vector3(); this.Cc = new THREE.Color();
  }
  /** 印在混凝土上的测绘字（R 通道）+ 细裂纹（G=线，B=到达先后） */
  decal(g) {
    return g.still('td:decal', TW, TH, c => {
      c.fillStyle = '#000'; c.fillRect(0, 0, TW, TH); c.globalCompositeOperation = 'lighten'; const s = TW / DW; c.setTransform(s, 0, 0, s, -DX * s, -DY * s); const red = '#ff0000', [cx, cy] = CORE;
      const P = (px, py) => [cx + px * 280, cy + py * 280]; c.fillStyle = c.strokeStyle = red; const ox = wx(cx) / .5, oy = wy(cy) / .5;
      for (let i = -6; i <= 6; i++) for (let j = -4; j <= 4; j++) { const X = Math.round(ox) + i, Y = Math.round(oy) + j, px = X * .5 / K + AW / 2, py = -Y * .5 / K + AH / 2; if ((i + j) % 2 === 0) mono(c, `${X >= 0 ? '+' : '-'}${String(Math.abs(X) * 50).padStart(3, '0')} ${Y >= 0 ? '+' : '-'}${String(Math.abs(Y) * 50).padStart(3, '0')}`, px + 12, py - 10, { size: 13, color: red }); }
      [[532, 'R 0.95'], [879, 'R 1.57'], [1226, 'R 2.19'], [1574, 'R 2.81']].forEach(([r, t], i) => { for (const a of [-.42, Math.PI + .30]) { const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; c.save(); c.translate(x, y); c.rotate(a + (Math.cos(a) < 0 ? Math.PI : 0)); mono(c, t, Math.cos(a) < 0 ? -10 : 10, -8, { size: 15, color: red, align: Math.cos(a) < 0 ? 'r' : 'l' }); c.restore(); } });
      // 方位箭头、角标、模板数字
      c.lineWidth = 3; for (const [a, l] of [[0, '090'], [Math.PI / 2, '180'], [Math.PI, '270'], [-Math.PI / 2, '000']]) { c.save(); c.translate(cx, cy); c.rotate(a); c.beginPath(); c.moveTo(1010, 0); c.lineTo(978, -13); c.lineTo(978, 13); c.closePath(); c.fill(); ui.ln(c, 1010, 0, 1180, 0, 2, red); c.translate(1062, -12); mono(c, l, 0, 0, { size: 24, color: red, weight: 700, track: .2 }); c.restore(); }
      for (const [x, y] of [[-1290, -760], [1290, -760], [-1290, 800], [1290, 800]]) { ui.reg(c, cx + x, cy + y, 34, 2.5, red); }
      c.save(); c.translate(cx - 1240, cy + 640); c.font = font(190, 900, SERIF); c.textBaseline = 'alphabetic'; c.fillStyle = red; c.globalAlpha = .55; c.fillText('045', 0, 0); c.globalAlpha = 1; c.restore(); mono(c, 'SURVEY PLANE  Z=0', cx - 1236, cy + 676, { size: 20, color: red, track: .24 });
      c.save(); c.translate(cx + 820, cy - 690); c.lineWidth = 3; c.beginPath(); for (let i = 0; i < 9; i++) { c.rect(i * 44, 0, 44, 13); if (i % 2) c.fillRect(i * 44, 0, 44, 13); } c.stroke(); mono(c, '0          1          2 m', 0, 40, { size: 18, color: red }); c.restore();
      // 细裂纹：最粗的在根部，朝外分叉收细
      const net = crackNet(31, cx, cy, { rays: 19, len: 1900, step: 52, branch: .28, wob: .40, w: 6 }), nt2 = crackNet(77, cx + 60, cy - 40, { rays: 13, len: 1100, step: 38, branch: .34, wob: .55, w: 3.6 }); c.lineCap = 'round';
      for (const [nn, off] of [[net, 0], [nt2, .05]]) for (const [x0, y0, x1, y1, , , w] of nn.segs) { const a = Math.min(1, Math.hypot((x0 + x1) / 2 - cx, (y0 + y1) / 2 - cy) / RMAX + off); c.strokeStyle = `rgb(0,255,${Math.round(a * 255)})`; c.lineWidth = Math.max(1.5, w * .82); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    });
  }
  /** 镜头：返回画面↔插画换算 */
  view(o) {
    const z = o.zoom ?? .8, rot = o.rot || 0, at = o.at || CORE, dx = 960 - (o.x ?? 960), dy = 540 - (o.y ?? 540), c = Math.cos(rot), s = Math.sin(rot), ax = at[0] + (c * dx + s * dy) / z, ay = at[1] + (-s * dx + c * dy) / z, D = FIG_H + 540 * K / (TAN * z), g = this.g;
    const sc = (h = 0) => 540 * K / (TAN * (D - h)), pt = ([px, py], h = 0) => { const k = sc(h), x = px - ax, y = py - ay; return [960 + k * (c * x - s * y), 540 + k * (s * x + c * y)]; };
    const C_ = this.cam; C_.position.set(wx(ax), wy(ay), D); C_.up.set(-s, c, 0); C_.lookAt(wx(ax), wy(ay), 0); C_.updateMatrixWorld(true);
    const space = (h, fn) => { const k = sc(h); g.save(); g.translate(960, 540); g.rotate(rot); g.scale(k); g.translate(-ax, -ay); fn(); g.restore(); };
    return { D, rot, ax, ay, scale: sc, pt, space, figH: FIG_H };
  }
  place(bursts, D, tone) {
    const cnt = this.kinds.map(() => [0, 0, 0]), M = this.M, Q = this.Q, P = this.P, S3 = this.S3, X = this.X;
    for (const b of bursts || []) {
      const { k, seed = 1, n = [58, 44], r = [300, 980], out = [260, 1700], up = [.12, 1.1], size = [16, 120], red = .12, spin = 2.4, dir = null, a = 1 } = b; if (k <= 0 || k >= 1 && !b.hold) continue; const kk = clamp(k), f = 1 - Math.pow(1 - kk, 2.1), hz = 1 - Math.pow(1 - kk, 1.7);
      for (let i = 0; i < n[0] + n[1]; i++) {
        const isB = i >= n[0], R = q => h2(i * 1.913 + seed * 13.7, q * 7.31 + seed * 1.1), an = dir ? dir[0] + (R(1) - .5) * dir[1] : R(1) * TAU; let r0 = lerp(r[0], r[1], Math.pow(R(2), .8)); let px = CORE[0] + Math.cos(an) * r0 * 1.12, py = CORE[1] + Math.sin(an) * r0 * .92;
        if (Math.abs(px - FACE[0]) < 330 && py < 900 && py > 200) { px = FACE[0] + Math.sign(px - FACE[0] || 1) * (340 + R(9) * 260); py -= 120; }
        const v = .45 + R(3) * .9, o_ = lerp(out[0], out[1], Math.pow(R(4), 1.8)) * v * f, ax = Math.cos(an), ay = Math.sin(an), z = lerp(up[0], up[1], Math.pow(R(5), 1.5)) * D * hz - .05 * (1 - Math.min(1, kk * 14)), sz = lerp(size[0], size[1], Math.pow(R(6), 2)) * K * (isB ? 1.9 : .8) * a * Math.min(1, .25 + kk * 9); if (z > D - .07) continue;
        X.set(R(7) - .5, R(8) - .5, (R(10) - .5) * (isB ? .35 : .9)).normalize(); Q.setFromAxisAngle(X, spin * (R(11) - .5) * 2 * f + (isB ? 0 : 0)); const q0 = this._q0 ||= new THREE.Quaternion(), zv = this._z ||= new THREE.Vector3(0, 0, 1); q0.setFromAxisAngle(zv, isB ? -an + (R(12) - .5) * .5 : R(12) * TAU); Q.multiply(q0);
        P.set(wx(px + ax * o_), wy(py + ay * o_), z); S3.setScalar(sz); M.compose(P, Q, S3); const kd = isB ? 4 + Math.floor(R(13) * 3) : Math.floor(R(13) * 4), K_ = this.kinds[kd], hi = z > FIG_H * 1.6 + D * .06, me = hi ? K_.hi : K_.lo, ci = cnt[kd], ix = hi ? 1 : 0; if (ci[ix] >= 90) continue; me.setMatrixAt(ci[ix], M); const isR = isB && R(14) < red, dk = isR ? 1 : .55 + R(15) * .7; this.Cc.setRGB(...(isR ? [2.4, .10, .14] : tone.shardC.map(v => v * dk * tone.shard)), THREE.LinearSRGBColorSpace); me.setColorAt(ci[ix], this.Cc); ci[ix]++; if (ci[2] < 90) K_.sd.setMatrixAt(ci[2]++, M);
      }
    }
    let nf = 0; this.kinds.forEach((K_, i) => { const c = cnt[i]; [['lo', 0], ['hi', 1], ['sd', 2]].forEach(([n, j]) => { const m = K_[n]; m.count = c[j]; m.visible = c[j] > 0; if (c[j]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }); nf += c[1]; }); return nf;
  }
  render(o) {
    const g = this.g, U = this.U, T = toneOf(o.tone), v = this.view(o), D = v.D, crack = o.crack ?? 0, open = o.open ?? 1, set3 = (n, a) => U[n].value.set(a[0], a[1], a[2]), pool = { x: 890, y: 800, r: 1500, k: 1, soft: 1, ...(o.pool || {}) }, lit = o.lit ?? 1, sv = o.survey ?? 1;
    set3('uBase', T.base); set3('uAmb', T.amb); set3('uKey', T.key); set3('uFill', T.fill); set3('uLine', T.line); set3('uPaint', T.paint); const pit = o.pit || {}, pc = pit.c ? lin(pit.c) : T.pit, pk = pit.k ?? 1; set3('uPit', pc); set3('uFrC', lin(o.front?.c || [.80, .94, 1])); set3('uNetC', lin(o.net?.c || '#e3122a'));
    U.uPool.value.set(wx(pool.x), wy(pool.y), pool.r * K, pool.k); U.uSoft.value = pool.soft; U.uPx.value = 1 / v.scale(0) * K; U.uLineA.value = T.lineA * sv; U.uFront.value = crack * 1.02; U.uWid.value = .10; U.uFrK.value = o.front?.k ?? 0; U.uNetK.value = o.net?.k ?? 0; U.uPitK.value = pk; U.uK.value = lit * T.k; U.uT.value = g.t; U.uGap.value = .024 * open; U.uTilt.value = .34 * open; U.uLift.value = .085 * open; U.uE.value = 0; this.pitM.uniforms.uC.value.set(...pc).multiplyScalar(pk);
    const nf = this.place(o.bursts, D, T), kc = T.key, L = this.lights; for (const [d, d2, am] of L) { d.color.setRGB(...kc, THREE.LinearSRGBColorSpace); d.intensity = 4.2 * lit; d2.color.setRGB(...T.edge.map(x => x * 9), THREE.LinearSRGBColorSpace); d2.intensity = 1.1 * lit; am.color.setRGB(...T.amb, THREE.LinearSRGBColorSpace); am.intensity = 3 * lit; } this.ground.environmentIntensity = this.front.environmentIntensity = .46 * lit * T.shard; this.cm.color.setRGB(...T.base.map(x => x * .9), THREE.LinearSRGBColorSpace);
    if (o.rays?.k > 0) { const r = g.r, prev = r.getRenderTarget(); U.uE.value = 1; const hid = []; for (const k of this.kinds) for (const n of ['lo', 'sd']) { hid.push([k[n], k[n].visible]); k[n].visible = false; } r.setRenderTarget(this.rtE); r.setClearColor(0x000000, 1); r.clear(true, true, true); r.render(this.ground, this.cam); r.setRenderTarget(prev); hid.forEach(([m, z]) => m.visible = z); U.uE.value = 0; }
    g.scene3d(this.ground, this.cam, { bg: [0, 0, 0], ao: { r: .11, k: 1.25 }, bloom: { k: o.bloom ?? .22, thr: 1 }, exp: o.exp ?? 1, con: 1.02, ...(o.scene || {}) });
    if (o.rays?.k > 0) this.rays(v, o.rays, pc);
    o.under?.(v);
    if (o.art) this.figure(o, v, T, pool, lit);
    o.mid?.(v);
    if (nf) g.scene3d(this.front, this.cam, { bloom: { k: .2, thr: 1 }, dof: { f: D * .82, a: 15, max: 20 }, exp: 1.05, con: 1.06, ...(o.frontScene || {}) });
    return v;
  }
  /** 从裂缝竖起、以画心为灭点的光幕 */
  rays(v, q, pc) {
    const g = this.g, c = v.pt(CORE, 0), pp = [960, 540];
    g.gen('uniform sampler2D tE; uniform vec4 uC; uniform vec3 uK,uCo; void main(){vec2 c=uC.xy;vec2 d=P-c;float j=h21(P+uT);vec3 s=vec3(0.);float w=0.;for(int i=0;i<26;i++){float k=(float(i)+j)/26.;float q=1.-k*uK.y;vec2 p=c+d*q;vec2 u=vec2(p.x/1920.,1.-p.y/1080.);float ww=pow(1.-k,1.7);if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)s+=min(texture(tE,u).rgb,vec3(3.))*ww;w+=ww;}s/=w;float a=atan(d.y,d.x);float st=.55+.9*vn(vec2(a*34.,uT*.6))*vn(vec2(a*90.+9.,uT*.9));o=vec4(s*uK.x*st*uCo,0.);}', { tE: this.rtE.texture, uC: [pp[0], pp[1], c[0], c[1]], uK: [q.k, q.len ?? .55, 0], uCo: q.c ? lin(q.c) : [1, 1, 1] }, 'add', 'td.rays');
  }
  figure(o, v, T, pool, lit) {
    const g = this.g, base = { x: 960, y: 540, pin: [v.ax, v.ay], s: v.scale(FIG_H), rot: v.rot }, F = { ...T.fig, ...(o.fig || {}) }, m1 = getArt('R01'), pc = v.pt([pool.x, pool.y], FIG_H), pr = pool.r * v.scale(0), A = o.figA ?? 1; if (A <= 0) return; F.exp = (F.exp ?? 1) * lit * lerp(.55, 1, clamp(pool.k));
    const msk = m1.ready ? m1.tex : g.blank, gl = o.glow, uu = { uFg: msk, uPc: [pc[0], pc[1], pr, 0], uPe: T.edge.map(x => Math.sqrt(x) * .5), uGl: gl ? [...(gl.c ? (typeof gl.c === 'string' ? hex(gl.c) : gl.c) : [1, .97, .9]), gl.k ?? 1] : [0, 0, 0, 0], uGw: gl?.w ?? 5 };
    const pf = 'float pd=length((scr-uPc.xy)/uPc.z);c*=mix(vec3(1.),uPe,S(.22,.92,pd));';
    // 左右缘的发束原图是平切的：一绺一绺长短不齐地溶进暗处（上下角先收），不露直边
    const eL = v.pt([0, 700], FIG_H)[0], eR = v.pt([AW, 700], FIG_H)[0]; uu.uHf = 24 + 250 * clamp((Math.max(eL, 1920 - eR) + 70) / 180);
    const ff = uu.uHf / AW * 1.5, hair = `float sx=abs(px.x-884.),ex=884.-sx,si=step(884.,px.x)*31.,lk=px.y-.30*sx,cy=(px.y-650.)/800.;float hn=(vn(vec2(lk*.0105,si+.5))-.5)*1.7+(vn(vec2(lk*.034,si+9.5))-.5)*.9+(vn(vec2(lk*.12,sx*.006+si))-.5)*.55;float hm=S(0.,uHf,ex+hn*uHf*.66-uHf*(.12+.60*cy*cy));float hd=min(min(sdSeg(px,vec2(140.,318.),vec2(380.,450.)),sdSeg(px,vec2(94.,570.),vec2(370.,550.))),min(sdSeg(px,vec2(258.,792.),vec2(400.,650.)),min(sdSeg(px,vec2(1662.,348.),vec2(1420.,470.)),min(sdSeg(px,vec2(1666.,590.),vec2(1420.,560.)),sdSeg(px,vec2(1544.,766.),vec2(1400.,620.))))));a*=max(hm,S(44.,24.,hd));`, sh = (id, lod, dx, dy, k, f) => k > 0 && g.art(id, { ...base, x: 960 + dx, y: 540 + dy, fill: '#000205', lod, sharp: 0, a: k * A, fade: [ff, ff, 0, 0], u: uu, fx: f });
    const sk = o.shadow ?? 1, ds = v.scale(0);
    if (o.art !== 'R01' && (o.debrisA ?? 1) > 0) { // 画中碎块层（按人物轮廓挖开），可独立缩放做「弹出」
      const k = o.debris ?? 1, cs = v.pt(CORE, FIG_H), ring = `float rd=length((px-vec2(${CORE[0]}.,${CORE[1] - 90}.))/vec2(980.,880.));a*=1.-S(.74,1.,rd+(vn(px*.011)-.5)*.34+(vn(px*.05)-.5)*.10);`; g.save(); if (k !== 1) { g.translate(cs[0], cs[1]); g.scale(k); g.translate(-cs[0], -cs[1]); }
      sh(o.art, 3.2, 14 * ds, 18 * ds, .7 * sk, ring); g.art(o.art, { ...base, ...F, exp: F.exp * 1.12, con: (F.con ?? 1) * 1.08, a: A * (o.debrisA ?? 1), ...(o.debrisQ || {}), u: { ...uu, ...(o.debrisQ?.u || {}) }, fx: `a*=1.-texture(uFg,uv).a*.98;${ring}${pf}${o.debrisQ?.fx || ''}` }); g.restore(); }
    sh('R01', 4.6, 10 * ds, 30 * ds, .55 * sk, hair); sh('R01', 3, 8 * ds, 14 * ds, .6 * sk, hair);
    g.art(o.art, { ...base, ...F, a: A, u: { ...uu, ...(F.u || {}) }, fx: `${o.art === 'R01' ? '' : 'a*=S(.02,.4,texture(uFg,uv).a);'}${hair}${pf} if(uGl.w>0.){float e=1.-textureLod(uFg,uv,uGw).a;float e2=1.-textureLod(uFg,uv,uGw*.5).a;c+=uGl.rgb*uGl.w*(pow(e,1.6)*.8+pow(e2,2.4)*1.3)*S(.2,.9,a);}${F.fx || ''}` });
  }
}
const inst = g => g._topdown ||= new TopDown(g);
/** 画一帧俯拍地面；见文件头 */
export const topdown = (g, o = {}) => inst(g).render(o);
/** 只要镜头换算、不绘制 */
export const tdView = (g, o = {}) => inst(g).view(o);

/** 右缘高度标尺：h 镜头高度(米)，随升降滚动。{x=1846,y0=96,y1=984,a,col,hot} */
export function heightRuler(c, h, { x = 1846, y0 = 96, y1 = 984, a = 1, col = '#a9b5bc', hot = '#e3122a', px = 240 } = {}) {
  c.save(); c.globalAlpha *= a; const mid = (y0 + y1) / 2; c.save(); c.beginPath(); c.rect(x - 130, y0, 150, y1 - y0); c.clip(); c.strokeStyle = col; c.lineWidth = 1; const n0 = Math.floor((h - (y1 - mid) / px) * 10) - 1, n1 = Math.ceil((h + (mid - y0) / px) * 10) + 1;
  for (let n = n0; n <= n1; n++) { const y = mid - (n / 10 - h) * px, M = n % 10 === 0, H5 = n % 5 === 0, e = clamp(Math.min(y - y0, y1 - y) / 120); c.globalAlpha = a * e * (M ? .95 : H5 ? .6 : .34); c.beginPath(); c.moveTo(x, y); c.lineTo(x - (M ? 34 : H5 ? 22 : 12), y); c.stroke(); if (M && n >= 0 && Math.abs(y - mid) > 46) mono(c, (n / 10).toFixed(1), x - 44, y + 5, { size: 14, align: 'r', color: col }); } c.restore();
  c.globalAlpha = a; c.strokeStyle = c.fillStyle = hot; c.beginPath(); c.moveTo(x + 16, mid - 6); c.lineTo(x + 5, mid); c.lineTo(x + 16, mid + 6); c.closePath(); c.fill(); ui.ln(c, x - 34, mid, x, mid, 1.5, hot); mono(c, h.toFixed(2) + ' m', x - 44, mid - 12, { size: 17, align: 'r', color: '#f4f8fa', weight: 700 }); mono(c, 'ALT', x - 44, mid + 22, { size: 11, align: 'r', color: col, track: .3 }); c.restore();
}
/** 左上「请求/回应」读数：n 个请求点（共 total），state 0 等待 1 无回应(红) 2 撤回；k 出现进度 */
export function asks(c, n, { x = 84, y = 92, total = 11, state = 0, a = 1, k = 1, label = 'REQUEST', reply } = {}) {
  c.save(); c.globalAlpha *= a; const red = '#e3122a', col = '#a9b5bc'; c.fillStyle = state ? 'rgba(5,8,10,.78)' : 'rgba(5,8,10,.50)'; c.fillRect(x - 18, y - 28, 302, 108); if (state) { c.fillStyle = red; c.fillRect(x - 18, y - 28, 3, 108); } mono(c, label, x, y, { size: 14, color: col, track: .22 }); mono(c, String(n).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), x + 260, y, { size: 14, color: '#f4f8fa', align: 'r' });
  for (let i = 0; i < total; i++) { const X = x + 5 + i * 25.5, on = i < n; c.strokeStyle = on ? '#f4f8fa' : '#4a555d'; c.lineWidth = 1.2; c.beginPath(); c.rect(X - 4.5, y + 17, 9, 9); if (on) { c.fillStyle = state === 1 ? red : '#f4f8fa'; c.fillRect(X - 4.5, y + 17, 9, 9); } else c.stroke(); }
  ui.ln(c, x, y + 42, x + 260 * k, y + 42, 1, '#4a555d'); mono(c, reply ?? ['REPLY  --  WAITING', 'REPLY  00  NO SIGNAL', 'REQUEST  WITHDRAWN'][state], x, y + 64, { size: 13, color: state ? red : col, track: .14 }); c.restore();
}
