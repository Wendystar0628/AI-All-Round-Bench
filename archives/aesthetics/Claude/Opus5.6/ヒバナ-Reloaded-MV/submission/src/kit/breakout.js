// 黑幕碎屏（C7 → D1 穿镜）：一张从画心红点长出的安全玻璃裂纹网，裂纹的每一段正好就是碎块的边。
// C7 先沿这张网长裂纹、透光；45.76 起同一张网炸成三维碎块迎面飞出，D1 用同一函数接着画，跨切点连续。
import { THREE } from '../core/gfx.js';
import { rng, clamp, lerp, E, TAU } from '../core/time.js';
/** 时刻表：t0 起炸、cut 切到 D1、end 全部出画；x,y 裂心 */
export const BREAK = { t0: 45.76, cut: 45.86, end: 46.6, x: 960, y: 540 };
const RAD = [0, 34, 92, 178, 300, 462, 668, 930, 1290], SPLIT = [0, 60, 96, 140, 186, 230, 280, 340, 999];
const DIST = 540 / Math.tan(19 * Math.PI / 180);

/**
 * 裂纹网：{rays:[{main, pts:[[x,y,r]...], a}], arcs:[{pts:[[x,y]...], r, h}], cells:[多边形点列]}
 * rays 为放射主裂纹（main=true 从裂心起），arcs 为相邻主裂纹之间的横向环段，cells 为被它们切出的碎块。
 */
export const web = (() => {
  const R = rng(4526), J = RAD.length - 1, N0 = 11, cx = BREAK.x, cy = BREAK.y, rays = [], arcs = [], open = [], cells = [];
  let act = []; for (let i = 0; i < N0; i++) { const a = (i + (R() - .5) * .62) / N0 * TAU + .21; act.push({ a, main: true, pts: [[cx, cy, 0]], j0: 0 }); }
  rays.push(...act);
  // 相邻节点之间插一个偏折点，让裂纹带细小的折线感；同一条边被两侧碎块共用
  const mid = (p, q, k) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 46) return []; const o = (R() - .5) * k * L, m = .5 + (R() - .5) * .36; return [[lerp(p[0], q[0], m) - (q[1] - p[1]) / L * o, lerp(p[1], q[1], m) + (q[0] - p[0]) / L * o]]; };
  for (let j = 1; j <= J; j++) {
    for (const r of act) { const da = (R() - .5) * (j < 3 ? .34 : .17), rr = RAD[j] * (1 + (R() - .5) * (j < 3 ? .5 : .30)); r.a += da; const p0 = r.pts[r.pts.length - 1], p1 = [cx + Math.cos(r.a) * rr, cy + Math.sin(r.a) * rr, rr], m = mid(p0, p1, .15); r.seg = [p0, ...m, p1]; for (const q of m) r.pts.push([q[0], q[1], Math.hypot(q[0] - cx, q[1] - cy)]); r.pts.push(p1); }
    const nx = [];
    act.forEach((A, i) => {
      const B = act[(i + 1) % act.length], a1 = A.seg[A.seg.length - 1], b1 = B.seg[B.seg.length - 1], a0 = A.seg[0], b0 = B.seg[0], L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]), sp = j < J && L > SPLIT[j] && R() < .9, m = mid(a1, b1, .12); let C = null, edge;
      if (sp) { const c = m[0] || [lerp(a1[0], b1[0], .5), lerp(a1[1], b1[1], .5)]; C = { a: Math.atan2(c[1] - cy, c[0] - cx), main: false, pts: [[c[0], c[1], Math.hypot(c[0] - cx, c[1] - cy)]], j0: j }; edge = [a1, c, b1]; } else edge = [a1, ...m, b1];
      const key = A, prev = open.find(o => o.A === A && o.B === B); let cell;
      if (prev && !prev.closed) { prev.left.push(...A.seg.slice(1)); prev.right.push(...B.seg.slice(1)); prev.outer = edge; prev.closed = true; cell = prev; }
      else { cell = { A, B, inner: j === 1 ? [a0] : null, left: [...A.seg], right: [...B.seg], outer: edge, base: prev?.outer || null }; open.push(cell); if (prev) open.splice(open.indexOf(prev), 1); }
      cell.k = key; const keep = !sp && j > 1 && j < J && R() < .30 && !cell.closed; if (!keep) { cell.closed = true; arcs.push({ pts: edge, r: RAD[j], j, h: R() }); }
      if (!cells.includes(cell)) cells.push(cell); nx.push(A); if (C) { nx.push(C); rays.push(C); }
    });
    act = nx;
  }
  // 单元 → 多边形：内边（上一环的外边）→ 右侧 → 外边反向 → 左侧反向
  const polys = cells.map(c => { const inner = c.base && c.base.length > 2 && c.base[0] === c.left[0] && c.base[c.base.length - 1] === c.right[0] ? c.base : c.left[0] === c.right[0] ? [c.left[0]] : [c.left[0], c.right[0]]; return [...inner, ...c.right.slice(1), ...[...c.outer].reverse().slice(1), ...[...c.left].reverse().slice(1, -1)].map(p => [p[0], p[1]]); });
  return { rays, arcs, cells: polys.map(clip).filter(p => p.length > 2 && Math.abs(area(p)) > 26) };
})();
function area(p) { let A = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; } return A / 2; }
function clip(p) { for (const [ax, s, v] of [[0, 1, -70], [0, -1, -1990], [1, 1, -70], [1, -1, -1150]]) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = a[ax] * s - v, db = b[ax] * s - v; if (da >= 0) o.push(a); if (da * db < 0) { const k = da / (da - db); o.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)]); } } p = o; if (!p.length) return p; } return p; }

const VERT = `attribute vec2 aC,aN; attribute vec4 aA; attribute vec3 aE; uniform float uTm,uOpen; varying vec3 vN,vW; varying vec2 vL,vEn; varying vec3 vE; varying float vR,vQ;
 mat3 rotA(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
 void main(){float r=length(aC);vec2 d=r>1.?aC/r:vec2(1.,0.);float dt=max(0.,uTm-r/1150.*.074-aA.x*.012);float q=dt*.86+.046*(1.-exp(-dt*34.));float k2=max(0.,uTm-.1);q+=.05*(1.-exp(-k2*22.))*step(1e-4,dt);
  float near=1.-smoothstep(0.,820.,r);float vz=mix(900.,3900.,aA.y*aA.y)*(.86+.42*near);float vl=mix(560.,1320.,aA.z)*(.82+.5*near);vec2 sd=(vec2(aA.x,aA.w)-.5)*.75;
  vec3 ax=normalize(vec3(-d.y,d.x,(aA.w-.5)*1.1)+(aA.yzx-.5)*.7);float an=(1.1+7.2*aA.z*aA.w+1.6*near)*q*(aA.y>.9?-1.:1.);mat3 M=rotA(ax,an);
  float gp=mix(5.2,1.5,smoothstep(0.,760.,r))*uOpen;float s=max(.6,1.-gp/max(aE.z,4.));vec3 p=vec3(position.xy*s,position.z);p=M*p;p+=vec3(aC+(d+sd)*vl*q,vz*q);
  vN=M*normal;vEn=(M*vec3(aN,0.)).xy;vW=p;vL=position.xy+aC;vE=aE;vR=dot(vEn,-d);vQ=q;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FRAG = `varying vec3 vN,vW; varying vec2 vL,vEn; varying vec3 vE; varying float vR,vQ; uniform float uRim,uD; uniform vec3 uSil,uWarm; 
 float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
 float gr(vec2 p,float s,float dn){vec2 i=floor(p/s),f=fract(p/s)-.5;float r=.10+.34*pow(h(i+11.3),2.);vec2 o=(vec2(h(i+3.1),h(i+7.7))-.5)*(1.-2.*r);return step(1.-dn,h(i))*smoothstep(r,r*.3,length(f-o))*(.35+.65*h(i+5.9));}
 void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 v=normalize(vec3(0.,0.,uD)-vW);vec3 L=normalize(vec3(0.,0.,-460.)-vW*vec3(.9,.9,1.));float nl=max(dot(n,L),0.);
  vec3 r=reflect(-v,n);float sh=smoothstep(.70,.99,dot(r,normalize(vec3(-.40,.62,.68))));sh=sh*sh*.10+smoothstep(.80,.99,dot(r,normalize(vec3(.70,-.20,.68))))*.022;float fr=pow(1.-abs(dot(n,v)),4.);
  float sc=vn(vL*.017)*.65+vn(vL*.09)*.35;float st=vn(vec2(dot(vL,vec2(.8,.6))*.9,dot(vL,vec2(-.6,.8))*.012));float lit=.26+.74*smoothstep(-.5,.7,vR);vec3 c=vec3(.0010,.0014,.0018)*(.6+.8*sc);
  if(vE.y<.5||vE.y>2.5){float d=vE.x,b=.35+.65*smoothstep(.25,.75,sc);float pw=gr(vL,2.1,.80*exp(-d/7.))*1.5+gr(vL+31.,3.7,.62*exp(-d/11.)*b)*1.25+gr(vL+77.,6.5,.12*exp(-d/22.)*b);float ln=exp(-d*d/1.7)*1.7+exp(-d/2.6)*.30*b;
   c+=vec3(.55,.70,.78)*sh*(.35+.65*sc+.35*st);c+=uSil*(ln*(.6+.6*sc)+pw)*lit*uRim;c+=uSil*fr*.08*uRim;if(vE.y>2.5)c+=mix(uSil,uWarm,.55)*nl*nl*1.4*uRim;}
  else {float a=vE.y<1.5?1.:.42;c+=mix(uSil,uWarm,.35)*(nl*nl*1.25+fr*.30+.04)*a*(.45+.7*sc+.4*st)*uRim*lit;c+=uSil*sh*1.1;}
  gl_FragColor=vec4(c,1.);}`;
const PV = `attribute vec4 aA; attribute vec2 aC; uniform float uTm,uD; varying float vA; void main(){float r=length(aC);vec2 d=normalize(aC+vec2(.01));float dt=max(0.,uTm-r/1150.*.074-aA.x*.03);float life=.12+.30*aA.y*aA.y;float q=(1.-exp(-dt*4.2))/4.2;vec3 v=vec3((d+(aA.zw-.5)*1.5)*mix(180.,1500.,aA.x*aA.x),mix(200.,3300.,aA.z*aA.z));vec3 p=vec3(aC,0.)+v*q;p.y-=260.*dt*dt;vA=step(1e-4,dt)*pow(max(0.,1.-dt/life),1.4)*(.35+.65*aA.w);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp((.7+1.7*aA.w*aA.w)*uD/max(-m.z,60.),1.,3.6);}`;
const PF = `varying float vA; uniform vec3 uSil; uniform float uRim; void main(){vec2 q=gl_PointCoord-.5;float a=smoothstep(.5,.12,length(q))*vA;if(a<.03)discard;gl_FragColor=vec4(uSil*a*2.2*uRim,a*.8);}`;

let S = null;
function build() {
  const pos = [], nor = [], C = [], A = [], Ed = [], En = [], R = rng(77), D = 15, B = 1.8;
  for (const src of web.cells) {
    const p = area(src) > 0 ? [...src].reverse() : src, n = p.length; let ar = 0, x = 0, y = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], c = a[0] * b[1] - b[0] * a[1]; ar += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; } x /= 3 * ar; y /= 3 * ar;
    const q = p.map(v => [v[0] - x, y - v[1]]), rnd = [R(), R(), R(), R()], c = [x - 960, 540 - y], dep = D * (.7 + .8 * rnd[0]), hs = []; let hm = 0, pr = 0;
    for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = Math.abs(a[0] * b[1] - b[0] * a[1]) / L; hs.push([h, (b[1] - a[1]) / L, -(b[0] - a[0]) / L]); hm += h * L; pr += L; } hm /= pr;
    const put = (v, nn, d, k, e) => { pos.push(v[0], v[1], v[2]); nor.push(...nn); C.push(...c); A.push(...rnd); Ed.push(d, k, hm); En.push(e[1], e[2]); }, ins = v => { const l = Math.hypot(v[0], v[1]) || 1, s = Math.max(0, 1 - B * 1.3 / l); return [v[0] * s, v[1] * s]; };
    for (let i = 0; i < n; i++) {
      const a = q[i], b = q[(i + 1) % n], e = hs[i], ai = ins(a), bi = ins(b), nf = [0, 0, 1], nb = [0, 0, -1], ns = [e[1], e[2], 0], nc = [e[1] * .72, e[2] * .72, .69];
      put([0, 0, 0], nf, e[0], 0, e); put([...ai, 0], nf, 0, 0, e); put([...bi, 0], nf, 0, 0, e);
      put([...ai, 0], nc, 0, 1, e); put([...a, -B], nc, 0, 1, e); put([...b, -B], nc, 0, 1, e); put([...ai, 0], nc, 0, 1, e); put([...b, -B], nc, 0, 1, e); put([...bi, 0], nc, 0, 1, e);
      put([...a, -B], ns, 0, 2, e); put([...a, -dep], ns, 0, 2, e); put([...b, -dep], ns, 0, 2, e); put([...a, -B], ns, 0, 2, e); put([...b, -dep], ns, 0, 2, e); put([...b, -B], ns, 0, 2, e);
      put([0, 0, -dep], nb, e[0], 3, e); put([...b, -dep], nb, 0, 3, e); put([...a, -dep], nb, 0, 3, e);
    }
  }
  const F = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k), geo = new THREE.BufferGeometry(); geo.setAttribute('position', F(pos, 3)); geo.setAttribute('normal', F(nor, 3)); geo.setAttribute('aC', F(C, 2)); geo.setAttribute('aA', F(A, 4)); geo.setAttribute('aE', F(Ed, 3)); geo.setAttribute('aN', F(En, 2));
  const u = { uTm: { value: 0 }, uOpen: { value: 1 }, uRim: { value: 1 }, uD: { value: DIST }, uSil: { value: new THREE.Vector3(.80, .92, .97) }, uWarm: { value: new THREE.Vector3(1, .74, .79) } }, scene = new THREE.Scene(), mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); mesh.frustumCulled = false; scene.add(mesh);
  // 沿裂纹扬起的银粉
  const pp = [], pc = [], pa = [], lines = [...web.rays.map(r => r.pts), ...web.arcs.map(a => a.pts)], N = 1700; for (let i = 0; i < N; i++) { const l = lines[Math.floor(R() * lines.length)], k = Math.floor(R() * (l.length - 1)), f = R(), a = l[k], b = l[k + 1]; pp.push(0, 0, 0); pc.push(lerp(a[0], b[0], f) - 960, 540 - lerp(a[1], b[1], f)); pa.push(R(), R(), R(), R()); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', F(pp, 3)); pg.setAttribute('aC', F(pc, 2)); pg.setAttribute('aA', F(pa, 4)); const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: u, vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })); pts.frustumCulled = false; scene.add(pts);
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 24, 9000); cam.position.set(0, 0, DIST); cam.updateMatrixWorld(true); return { scene, cam, u };
}
/**
 * 黑幕三维碎块迎面飞散（透明底，叠在当前画面上）。t 为全片绝对时刻：45.76 前是完整黑幕，中心先炸、外圈稍晚，约 46.6 全部出画。
 * o: a 整体透明；rim 逆光银粉勾边强度（默认 1）；sil 勾边色、warm 受光色（线性 0..1）；dof 前景虚化上限 px（0 关）
 */
export function blackShards(g, t, { a = 1, rim = 1, sil = [.80, .92, .97], warm = [1, .74, .79], dof = 20 } = {}) {
  const dt = t - BREAK.t0; if (dt > .95 || a <= 0) return; if (dt < -1e-4) { g.fill('#000000', a); return; }
  S ||= build(); const u = S.u; u.uTm.value = Math.max(0, dt); u.uRim.value = rim * E.outCubic(clamp(dt / .05 + .35)); u.uSil.value.set(...sil); u.uWarm.value.set(...warm);
  g.scene3d(S.scene, S.cam, { a, bloom: { k: .22, thr: 1.05 }, dof: dof ? { f: DIST, a: 13, max: dof } : null });
}
/**
 * 碎块背后的粉白强光（不透明整幅底）。C7 末几帧与 D1 开头可共用；k 1→0 时向 base 色退去，供 D1 露出内心剧场。
 */
export function breakLight(g, t, { k = 1, blend = 'over' } = {}) {
  if (k <= 0) return; const dt = t - BREAK.t0;
  g.gen('uniform vec3 uB; void main(){vec2 d=(P-vec2(960.,540.))/vec2(960.);float l=length(d);vec2 e=d/max(l,1e-3);float ry=vn(e*5.5+vec2(3.,uB.y*1.6))*.6+vn(e*17.+vec2(8.,uB.y*2.4))*.4;float c0=exp(-l*l*6.),c1=exp(-l*1.7);vec3 c=mix(vec3(.96,.655,.72),vec3(1.,.865,.89),sat(c1*1.6+(ry-.5)*.5));c=mix(c,vec3(1.,.975,.98),sat(c0*1.35));c*=.86+.26*c1+.66*c0+(ry-.5)*.26*S(.05,.5,l);c*=uB.x;o=vec4(c*uB.z,uB.z);}', { uB: [lerp(.9, 1.12, clamp(dt / .1)), t, k] }, blend, 'bo.light');
}
