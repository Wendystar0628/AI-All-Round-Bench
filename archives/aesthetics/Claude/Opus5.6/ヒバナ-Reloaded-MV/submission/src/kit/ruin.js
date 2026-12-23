/**
 * 废墟（J11 落定后的同一片地方，K1–K5 以它压暗虚化作底）。单位米：地面 y≈0，朝 -z 看；右侧深暗斜断墙带左上缺口，左侧矮墙断柱，远处残垣一线。
 *   import { ruin, RUIN } from '../kit/ruin.js';
 *   ruin(g).render(g, cam, state, sceneOpts)        // cam 用 makeCam(pos,tgt,fov)，任意机位都行；sceneOpts 同 g.scene3d（dof/exp/con/a/mb/bloom…）
 *   ruin(g).dust(g, cam, t, {n,k,size,v})           // 在 render 之后叠冷灰微尘（逐颗在三维里慢慢沉，被实体遮挡；开着 beam 时光带里的那些染青）
 * state（都可省略）：
 *   beam 0..1 电光青斜硬光 + 体积光带（K 段给 0）    sky 0..1+ 天光（冷灰，左后上方来，带软影）    amb 环境底光    haze 远处雾的明度
 *   extra:Object3D 临时放进场景的物体（受同一套光、投影）    lamps:[{p,c,k,d}] 最多 2 盏点光    shadow:true 每帧重算影子（extra 在动时给）
 * 常用机位（RUIN.view.*，直接展开给 makeCam）：
 *   j11 = J11 收住的平视全景    low = 贴地近景（K1）    top = 俯看空地（K2，空地中心 RUIN.stage，半径 1.7 m 内只有碎屑，可摆镜片）
 * K 用法示例：R.render(g, makeCam(...RUIN.view.low), { beam: 0, sky: .7 }, { dof: { f: 1.1, a: 26, max: 26 }, exp: .55 }); R.dust(g, cam, t, { k: .8 });
 * 几何零件（shaft.js 共用）：fractured() 断口混凝土板、rebar() 钢筋、rubble() 碎块、Bag 合批、weather() 积尘材质。
 */
import { THREE } from '../core/gfx.js';
import { makeCam } from '../core/stage3d.js';
import { std, env, box, bake, TILE } from './mat.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';
import { rng, clamp, lerp, TAU } from '../core/time.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion, EU = THREE.Euler;
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
export const TR = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new M4().compose(new V3(x, y, z), new Q4().setFromEuler(new EU(rx, ry, rz, 'YXZ')), new V3(s, s, s));

// ---------- 噪声 ----------
const hs = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
/** 三维值噪声 -1..1 */
export const vnz = (x, y, z = 0) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h), L = (a, b, t) => a + (b - a) * t; return L(L(L(hs(i, j, k), hs(i + 1, j, k), u), L(hs(i, j + 1, k), hs(i + 1, j + 1, k), u), v), L(L(hs(i, j, k + 1), hs(i + 1, j, k + 1), u), L(hs(i, j + 1, k + 1), hs(i + 1, j + 1, k + 1), u), v), w) * 2 - 1; };
const oct = (x, y, z) => vnz(x, y, z) * .6 + vnz(x * 2.3 + 5, y * 2.3, z * 2.3) * .28 + vnz(x * 5.1, y * 5.1 + 9, z * 5.1) * .12;

// ---------- 几何 ----------
/** 三角片收集器：写入即算平面法线与盒投影 UV */
class Tris {
  constructor(tile = 1, uo = [0, 0]) { this.p = []; this.n = []; this.u = []; this.tile = tile; this.uo = uo; }
  tri(a, b, c, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz); if (L < 1e-9) return; nx /= L; ny /= L; nz /= L; const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), T = this.tile, [o, q] = this.uo;
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); const w = uv ? uv(v) : az >= ax && az >= ay ? [v[0], v[1]] : ax >= ay ? [v[2], v[1]] : [v[0], v[2]]; this.u.push(w[0] / T + o, w[1] / T + q); }
  }
  quad(a, b, c, d, uv) { this.tri(a, b, c, uv); this.tri(a, c, d, uv); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); return g; }
}
/**
 * 断口混凝土板：outline 逆时针轮廓 [[x,y]…]（米，板面朝 ±z），brk 逐边标记是否断口（true=全部），d 板厚。
 * 返回 {face, frac}：face 用混凝土面材质，frac 用断面材质（碎石骨料）。amp 断口起伏，step 细分步长，rough 断面凹凸，slant 前后错口
 */
export function fractured(seed, outline, brk, d, { amp = .13, step = .09, rough = .045, slant = .55, tile = TILE.concrete, uo = [0, 0], bend = null } = {}) {
  const n = outline.length, P = []; const R = rng(seed), s0 = R() * 90;
  for (let i = 0; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey), nx = ey / L, ny = -ex / L, B = brk === true || !!brk[i], pB = brk === true || !!brk[(i + n - 1) % n];
    P.push({ x: a[0], y: a[1], nx, ny, w: B && pB ? .6 : 0, brk: B, s: 0 }); if (!B) continue;
    const m = Math.max(2, Math.ceil(L / step)); for (let j = 1; j < m; j++) { const k = (j + (R() - .5) * .5) / m, s = k * L, e = Math.min(1, s / .16, (L - s) / .16), o = amp * e * (vnz(s * 1.15 + s0, i * 7.3) * 1.15 + vnz(s * 3.4 + s0, i * 3.1 + 40) * .55 + vnz(s * 9 + s0, i + 80) * .24); P.push({ x: a[0] + ex * k + nx * o, y: a[1] + ey * k + ny * o, nx, ny, w: e, brk: true, s }); }
  }
  const N = P.length, h = d / 2, F = P.map(p => { const q = p.w * d * .22 * (vnz(p.x * 5 + s0, p.y * 5, 1) - .5); return [p.x + p.nx * q, p.y + p.ny * q, h]; }), B = P.map(p => { const q = p.w * d * slant * (vnz(p.x * 1.7 + s0, p.y * 1.7, 9) * .9 + vnz(p.x * 6, p.y * 6 + s0, 4) * .5 - .35); return [p.x + p.nx * q, p.y + p.ny * q, -h]; });
  const face = new Tris(tile, uo), frac = new Tris(1.1, [R(), R()]), z = bend || (v => v), idx = pts => THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []), xy = v => [v[0], v[1]];
  const put = (T, a, b, c, uv) => T.tri(z(a), z(b), z(c), uv);
  for (const [a, b, c] of idx(F)) put(face, F[a], F[b], F[c], bend ? null : xy); for (const [a, b, c] of idx(B)) put(face, B[a], B[c], B[b], bend ? null : xy);
  const K = Math.max(2, Math.round(d / step * 1.15)), col = i => { const p = P[i], f = F[i], b = B[i], o = [f]; for (let j = 1; j < K; j++) { const k = j / K, m = Math.min(1, k * d / .035, (1 - k) * d / .035) * p.w, X = lerp(f[0], b[0], k), Y = lerp(f[1], b[1], k), Z = lerp(f[2], b[2], k), r = m * (rough * 1.7 * oct(X * 5 + s0, Y * 5, Z * 7) + d * .16 * Math.sin(Math.PI * k)); o.push([X + p.nx * r + m * rough * .5 * vnz(X * 11, Y * 11, Z * 11 + s0), Y + p.ny * r + m * rough * .5 * vnz(X * 11 + 7, Y * 11, Z * 11), Z + m * rough * .5 * vnz(X * 9, Y * 9 + 3, Z * 9)]); } o.push(b); return o; };
  const C = P.map((p, i) => p.brk || P[(i + N - 1) % N].brk ? col(i) : [F[i], B[i]]);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N, A = C[i], D = C[j]; if (P[i].brk) for (let k = 0; k < K; k++) { const a = A[k], b = A[k + 1], c = D[k + 1], e = D[k]; if ((i + k) & 1) { put(frac, a, b, c); put(frac, a, c, e); } else { put(frac, a, b, e); put(frac, b, c, e); } } else { put(face, F[i], B[i], B[j]); put(face, F[i], B[j], F[j]); } }
  return { face: face.geo(), frac: frac.geo() };
}
/** 露出断口的钢筋：从 p 朝 dir 伸出 len，末端弯折 */
export function rebar(seed, p, dir, len, r = .011, bend = .5) {
  const R = rng(seed), d = new V3(...dir).normalize(), s = new V3(R() - .5, R() - .7, R() - .5).multiplyScalar(len * bend), a = new V3(...p), c = new THREE.QuadraticBezierCurve3(a, a.clone().addScaledVector(d, len * .55), a.clone().addScaledVector(d, len * .9).add(s)); return new THREE.TubeGeometry(c, 7, r, 6, false);
}
/** 断柱：顶面崩成高低不平的断口。w,d 截面，h 高（底在 y=0） */
export function stump(seed, w, h, d = w, { amp = .26, n = 11, tile = TILE.concrete, uo = [0, 0] } = {}) {
  const s0 = hs(seed, 1, 2) * 70, H = (x, z) => { const c = Math.max(0, (Math.abs(x) / w + Math.abs(z) / d) * 2 - 1.15) / .85; return h + amp * (vnz(x * 3.1 / w * .5 + s0, z * 3.1 / d * .5) * 1.1 + vnz(x * 9 + s0, z * 9) * .5 + vnz(x * 23, z * 23 + s0) * .16 - c * (.6 + 1.2 * hs(Math.sign(x), Math.sign(z), seed))); }, face = new Tris(tile, uo), top = new Tris(1.1, [s0 % 1, .3]);
  const P = (x, z) => { const y = H(x, z), i = 1 - Math.pow(Math.max(Math.abs(x) * 2 / w, Math.abs(z) * 2 / d), 8), k = .05 * w * i; return [x + k * vnz(x * 14, z * 14, 3), y, z + k * vnz(x * 14, z * 14, 8)]; };
  for (let i = 0; i < n; i++) { const a = i / n - .5, b = (i + 1) / n - .5; for (const [p, q] of [[[a * w, d / 2], [b * w, d / 2]], [[b * w, -d / 2], [a * w, -d / 2]], [[w / 2, -a * d], [w / 2, -b * d]], [[-w / 2, a * d], [-w / 2, b * d]]]) face.quad([p[0], 0, p[1]], [q[0], 0, q[1]], P(...q), P(...p)); for (let j = 0; j < n; j++) { const c = j / n - .5, e = (j + 1) / n - .5; top.quad(P(a * w, e * d), P(b * w, e * d), P(b * w, c * d), P(a * w, c * d)); } }
  return { face: face.geo(), frac: top.geo() };
}
/** 单块碎石（石板敲下来的碎块：上下两面偶尔保留原平面，其余全是断口）。size 米 */
export function rubble(seed, size, { flat = .5, sub = 3 } = {}) {
  const R = rng(seed), n = 5 + Math.floor(R() * 3), a0 = R() * TAU, o = []; for (let i = 0; i < n; i++) { const a = a0 + (i + (R() - .5) * .75) / n * TAU, r = size * (.36 + R() * .26); o.push([Math.cos(a) * r * (1 + .35 * R()), Math.sin(a) * r]); }
  return fractured(seed * 3 + 1, o, true, size * (.30 + R() * .36) * (flat ? 1 : 1.2), { amp: size * .06, step: size / sub, rough: size * .085, slant: .7, uo: [R(), R()] });
}
/** 合批：按材质键收集几何，最后各合成一个网格 */
export class Bag {
  constructor() { this.m = {}; }
  add(k, geo, mat) { const q = geo.index ? geo.toNonIndexed() : geo.clone(); for (const a in q.attributes) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); if (mat) q.applyMatrix4(mat); (this.m[k] ||= []).push(q); return this; }
  slab(f, mat, k = 'conc') { this.add(k, f.face, mat); this.add('frac', f.frac, mat); return this; }
  mesh(mats, par, o = {}) { const out = []; for (const k in this.m) { const m = new THREE.Mesh(mergeGeometries(this.m[k]), mats[k]); m.castShadow = o.cast ?? true; m.receiveShadow = true; m.userData.k = k; par.add(m); out.push(m); } this.m = {}; return out; }
}

// ---------- 材质 ----------
const FRAC = `vec4 frc(vec2 u,out vec3 al){float n=pf(u,vec2(5.)),n2=pf(u+.3,vec2(30.)),n3=pf(u+.6,vec2(110.));vec3 c=vec3(.150,.158,.165)*(.62+.7*n)*(.8+.4*n2);float ht=n*.5+n2*.32+n3*.14;
 for(int k=0;k<3;k++){float N=k==0?13.:k==1?29.:61.;vec2 q=u*N,i=floor(q),f=fract(q);float md=9.;vec2 mc=vec2(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 e=vec2(x,y),m=mod(i+e,N);vec2 r=e+.2+.6*h22(m+uSeed*9.+float(k)*31.)-f;r*=rot(h21(m+3.)*6.3);r.x*=1.+.6*h21(m+8.);float d=dot(r,r);if(d<md){md=d;mc=m;}}float d=sqrt(md),h=h21(mc+7.+float(k)),rad=(.20+.24*h21(mc+2.))*step(k==0?.42:.3,h);float s=S(rad,rad-.09,d);float dome=sqrt(max(0.,1.-pow(d/max(rad,.01),2.)));vec3 sc=mix(vec3(.085,.092,.10),vec3(.33,.345,.35),pow(h21(mc+13.),1.7));c=mix(c,sc*(.8+.4*n2),s*.86);ht+=s*dome*(k==0?.55:k==1?.32:.16)-S(.05,0.,abs(d-rad))*step(.01,rad)*.12;}
 al=c;return vec4(ht,sat(.90+.12*(n2-.5)),0.,1.);}`;
const fracTex = g => ({ al: bake(g, 'fracA', 1024, 1024, FRAC + 'void main(){vec3 a;vec4 q=frc(vUv,a);o=vec4(a,1.);}', { seed: 7 }), pk: bake(g, 'fracP', 1024, 1024, FRAC + 'void main(){vec3 a;vec4 q=frc(vUv,a);o=q;}', { seed: 7 }) });
const GRND = `vec4 grd(vec2 u,out vec3 al){float big=pf(u,vec2(2.)),md=pf(u+.3,vec2(8.)),fi=pf(u+.7,vec2(64.)),ff=pf(u+.1,vec2(240.));float ht=big*.5+md*.26+fi*.12+ff*.05;vec3 c=vec3(.152,.160,.168)*(.50+.62*md+.34*(fi-.5)+.26*(ff-.5))*(.66+.62*big);
 float clus=S(.40,.70,pf(u+.45,vec2(4.))*.7+pf(u+.9,vec2(13.))*.3);
 {vec2 q=u*vec2(3.),i=floor(q),f=fract(q);f+=.10*(vec2(pf(u+.2,vec2(12.)),pf(u+.8,vec2(12.)))-.5);float d1=9.,d2=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 e=vec2(x,y),r=e+.15+.7*h22(mod(i+e,3.)+2.)-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}float e=sqrt(d2)-sqrt(d1);float m=S(.35,.6,pf(u+.6,vec2(5.)));float w=.004+.016*pf(u+.15,vec2(20.));float k=S(w,w*.3,e)*m;c*=1.-.72*k;ht-=k*.5;c*=1.+.16*S(.05,.02,e)*(1.-k)*m;}
 for(int k=0;k<4;k++){float N=k==0?9.:k==1?24.:k==2?56.:128.;float pr=(k==0?.07:k==1?.17:k==2?.32:.46)*(.22+1.25*clus);vec2 q=u*N,i=floor(q),f=fract(q);float hh=0.,id=0.,sh=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 e=vec2(x,y),m=mod(i+e,N);if(h21(m+float(k)*17.+uSeed)>pr)continue;vec2 r=f-(e+.25+.5*h22(m+3.));sh=max(sh,S(.62,.12,length(r-vec2(.07,-.09))));r*=rot(h21(m+5.)*6.28);r.x*=1.+.7*h21(m+8.);float rd=.15+.25*h21(m+11.),d=max(max(abs(r.x),abs(r.x*.5+r.y*.87)),abs(r.x*.42-r.y*.9));float z=S(rd,rd*.74,d)*(.8+.55*(r.x*.8+r.y*.5)/rd);if(z>hh){hh=z;id=h21(m+21.);}}
  float s=S(.02,.2,hh);c*=1.-.5*sh*(1.-s);c=mix(c,mix(vec3(.105,.112,.119),vec3(.30,.313,.325),id*id)*(.68+.6*ff),s*.92);ht+=hh*(k==0?1.1:k==1?.6:k==2?.32:.15);}
 al=c;return vec4(ht,sat(.93+.1*(ff-.5)),0.,1.);}`;
/** 积尘与污渍：朝上的面落一层冷灰细尘，整体再加大块明暗差。k 尘量，dirt 污渍，c 尘色 */
export function weather(m, { k = .7, dirt = .5, c = [.17, .185, .195], key = '' } = {}) {
  const U = { uDu: { value: new THREE.Vector4(...c, k) }, uDt: { value: dirt } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n wq=instanceMatrix*wq;\n#endif\n vWp=(modelMatrix*wq).xyz;}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform vec4 uDu; uniform float uDt; float wh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);} float wn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(wh(i),wh(i+vec3(1,0,0)),f.x),mix(wh(i+vec3(0,1,0)),wh(i+vec3(1,1,0)),f.x),f.y),mix(mix(wh(i+vec3(0,0,1)),wh(i+vec3(1,0,1)),f.x),mix(wh(i+vec3(0,1,1)),wh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{vec3 gw=normalize((vec4(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),0.)*viewMatrix).xyz);gw*=sign(dot((vec4(normal,0.)*viewMatrix).xyz,gw)+1e-5);float n=wn3(vWp*1.3)*.6+wn3(vWp*5.1)*.28+wn3(vWp*17.)*.12;float up=smoothstep(.42,.92,gw.y+(n-.5)*.35)*uDu.w;diffuseColor.rgb*=1.-uDt*(.62*smoothstep(.35,.75,n)+.12);diffuseColor.rgb=mix(diffuseColor.rgb,uDu.rgb*(.62+.76*wn3(vWp*33.)),up*.8);roughnessFactor=mix(roughnessFactor,.96,up*.9);\n#ifdef USE_METALNESSMAP\n#endif\nmetalnessFactor=mix(metalnessFactor,0.,up*.85);}`); };
  m.customProgramCacheKey = () => 'weather' + key; return m;
}
/** 断面材质（骨料） */
export const fracMat = (g, o = {}) => { const T = fracTex(g); return new THREE.MeshStandardMaterial({ map: T.al, roughnessMap: T.pk, bumpMap: T.pk, bumpScale: o.bump ?? 3.4, color: new THREE.Color(o.color ?? 0xc4ced4), roughness: 1, metalness: 0, envMapIntensity: .8 }); };
const groundMat = g => new THREE.MeshStandardMaterial({ map: bake(g, 'rgndA', 2048, 2048, GRND + 'void main(){vec3 a;vec4 q=grd(vUv,a);o=vec4(a,1.);}', { seed: 5 }), bumpMap: bake(g, 'rgndP', 2048, 2048, GRND + 'void main(){vec3 a;vec4 q=grd(vUv,a);o=q;}', { seed: 5 }), bumpScale: 2.6, color: 0xffffff, roughness: .95, metalness: 0, envMapIntensity: .5 });
export const ruinMats = g => g._ruinMats ||= {
  conc: weather(std(g, 'concrete', { color: 0xaeb9c0, bump: 1.1 })), concDark: weather(std(g, 'concrete', { color: 0x747e85, bump: 1.1 })), frac: weather(fracMat(g), { k: .55, dirt: .35 }), ground: weather(groundMat(g), { k: .10, dirt: .55, key: 'g' }),
  steel: weather(std(g, 'steel', { color: 0x6d7981, rough: 1.25 }), { k: .75, dirt: .45 }), steelLit: weather(std(g, 'steel', { color: 0xa6b2ba, rough: 1.1 }), { k: .4, dirt: .3 }), paint: weather(std(g, 'paint', { color: 0xaab6be }), { k: .7, dirt: .45 }), bar: weather(new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: .82, metalness: .35 }), { k: .3, dirt: .3 }), black: new THREE.MeshStandardMaterial({ color: 0x040506, roughness: .95 }),
};

// ---------- 场景 ----------
export const RUIN = {
  stage: { x: 0, z: 3.9, r: 1.7 },
  view: { j11: [[-.55, 1.32, 9.3], [.25, 1.72, 0], 34], low: [[-.1, .30, 5.7], [.15, .52, 0], 34], top: [[0, 4.6, 5.3], [0, 0, 3.75], 40] },
  /** 光带：gap 缺口中心、dir 光线走向 */
  gap: [1.30, 3.02, -1.0], dir: new V3(-.64, -.70, .42).normalize(),
};
/** 地面起伏：空地平，靠墙处堆高 */
const gh = (x, z) => { const s = Math.hypot((x - RUIN.stage.x) * .8, z - RUIN.stage.z), f = clamp((s - 1.3) / 3.2), m = f * f * (3 - 2 * f); return m * (.17 + .30 * oct(x * .42 + 3, z * .42, 1) + .10 * oct(x * 1.6, z * 1.6, 5)) + .018 * oct(x * 3.1, z * 3.1, 7) - .02; };

class Ruin {
  constructor(g) {
    this.g = g; const S = this.scene = new THREE.Scene(), M = this.M = ruinMats(g), B = new Bag(), R = rng(41); S.environment = env(g, 'dark'); this.ex = null;
    // 地面
    { const G = new THREE.PlaneGeometry(46, 46, 184, 184); G.rotateX(-Math.PI / 2); const p = G.attributes.position, uv = G.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i) - 8; p.setXYZ(i, x, gh(x, z), z); uv.setXY(i, x / 3 + .2, z / 3); } G.computeVertexNormals(); const m = new THREE.Mesh(G, M.ground); m.receiveShadow = true; S.add(m); this.ground = m; }
    // 右侧斜断墙：两层叠着的板，左上角逐级豁口
    const W = TR(4.55, 2.62, -1.05, -.10, -.20, .135), wall = fractured(5, [[-3.95, -3.1], [3.6, -3.1], [3.6, 3.9], [-.6, 3.9], [-1.5, 3.3], [-3.0, 2.95], [-4.2, 2.55], [-4.75, 1.98], [-4.3, 1.66], [-3.2, 1.80], [-2.35, 1.72], [-1.72, 1.28], [-1.84, .66], [-2.7, .32], [-3.45, .10], [-3.85, -.72]], [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], .42, { amp: .13, step: .07, rough: .06, uo: [.18, .31] }); B.slab(wall, W);
    for (const [x, y, a, b, L] of [[-4.6, 2.2, -1, -.35, .62], [-4.7, 1.95, -.9, -.8, .5], [-3.9, 1.72, -.1, -1, .55], [-3.1, 1.78, -.3, -1, .42], [-2.5, 1.74, .1, -1, .5], [-1.8, 1.0, -1, .1, .55], [-1.85, .78, -1, -.1, .38], [-2.6, .36, -.4, 1, .5], [-3.3, .14, -.6, .8, .62], [-3.7, -.3, -1, .2, .5], [-3.9, -.9, -1, -.1, .42]]) B.add('bar', rebar(x * 91 + y * 7, [x - a * .1, y - b * .08, (Math.abs(x * 7) % 1 - .5) * .24], [a, b, .22], L + .15, .013, .42), W);
    // 墙上仍挂着的走廊遗物：护板、肋柱、扶带、断灯
    B.add('steel', box(.24, 6.2, .22, { tile: 1, bevel: .014, swap: true }), W.clone().multiply(TR(.62, -.2, .30))); B.add('steelLit', box(.014, 5.8, .055, { tile: 1, swap: true }), W.clone().multiply(TR(.62, -.3, .418))); for (const [x, y, r] of [[-1.35, -1.2, .02], [1.75, -1.15, -.035], [2.95, -1.2, 0]]) B.add('paint', box(1.24, 1.5, .08, { tile: TILE.paint, bevel: .016, uo: [R(), R()] }), W.clone().multiply(TR(x, y, .26, .02, 0, r))); B.add('steel', box(7.3, .06, .06, { tile: 1 }), W.clone().multiply(TR(-.2, -.34, .27, 0, 0, .012)));
    // 左侧：矮墙、两根断柱
    const L1 = TR(-4.75, .42, -2.5, .06, .16, -.045); B.slab(fractured(12, [[-2.5, -1.1], [2.3, -1.1], [2.35, .15], [1.5, .62], [.6, .35], [-.4, 1.05], [-1.5, .8], [-2.5, 1.5]], [0, 1, 1, 1, 1, 1, 1, 0], .34, { amp: .14, step: .075, uo: [.4, .12] }), L1); for (const [x, y] of [[1.9, .35], [.1, .7], [-.9, .92], [-2.0, 1.1], [1.1, .48]]) B.add('bar', rebar(x * 31 + 4, [x, y - .1, 0], [R() - .5, 1, .3], .5, .012), L1); B.add('paint', box(1.4, .9, .07, { tile: TILE.paint, bevel: .015 }), L1.clone().multiply(TR(-1.2, -.5, .215, 0, 0, .03)));
    const post = (seed, x, z, hh, rz, rx, w = .52, k = 'conc') => { const m = TR(x, -.12, z, rx, seed * .7, rz), o = w / 2; B.slab(stump(seed, w, hh, w, { uo: [.3 * seed % 1, .2] }), m, k); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1]]) B.add('bar', rebar(seed * 17 + a * 3 + b, [a * o * .7, hh - .3, b * o * .7], [a * .2, 1, b * .2], .5 + R() * .5, .013, .55), m); };
    post(21, -2.35, -1.5, 2.15, .05, -.03); post(22, -5.7, .9, 1.25, -.07, .05, .6); post(23, -1.2, -6.2, 2.9, -.10, .02, .55);
    // 远处残垣一线
    const far = [[-13.5, -13, 5.0, 3.0, .12], [-8.4, -10.5, 3.4, 2.5, -.12], [-4.9, -14, 3.4, 1.9, .05], [-1.3, -12.5, 1.9, 2.7, .16], [2.0, -16, 4.6, 3.9, -.06], [7, -13, 3.6, 2.6, .1], [12, -16, 5.5, 4.6, 0], [-17.5, -9, 4, 4.0, .3], [17, -11, 4, 3.4, -.2]];
    far.forEach(([x, z, w, h, r], i) => { const f = i % 2 ? -1 : 1, o = [[-w / 2, -.7], [w / 2, -.7], [w / 2, h * (.30 + R() * .2)], [w * .30, h * .42], [w * .27, h * (.60 + R() * .1)], [w * .02, h * .66], [-w * .02, h * (.82 + R() * .1)], [-w * .24, h * .9], [-w * .27, h], [-w / 2, h * (.96 + R() * .08)]], q = f > 0 ? o : o.map(([a, b]) => [-a, b]).reverse(), b = f > 0 ? [0, 0, 1, 1, 1, 1, 1, 1, 1, 0] : [0, 1, 1, 1, 1, 1, 1, 1, 0, 0]; B.slab(fractured(70 + i, q, b, .42, { amp: .12, step: .15, rough: .05, uo: [R(), R()] }), TR(x, .1, z, (R() - .5) * .10, r, (R() - .5) * .10), 'concDark'); for (let j = 0; j < 4; j++) B.add('bar', rebar(300 + i * 9 + j, [x + f * (-w * .45 + j * w * .22), h * (1 - j * .13), z], [(R() - .5) * .8, 1, .1], .5 + R() * .5, .016, .5)); });
    for (const [x, z, h, a, w] of [[-10.8, -9, 3.6, .06, .5], [-6.4, -12, 4.4, -.05, .5], [-3.0, -9.4, 2.2, .10, .46], [.8, -13, 3.2, -.03, .5], [4.6, -11, 4.2, .05, .5], [9.6, -11, 3.0, -.08, .5]]) post(200 + Math.round(x * 3), x, z, h, a, .02, w, 'concDark'); B.add('concDark', box(4.8, .5, .46, { tile: 3 }), TR(-8.5, 3.4, -10.6, 0, .55, -.30)); B.add('steel', box(.2, 6.5, .2, { tile: 1, bevel: .014, swap: true }), TR(-5.6, 1.6, -8.4, .1, .3, -.72)); B.add('steel', box(.2, 5, .2, { tile: 1, bevel: .014, swap: true }), TR(2.4, 1.5, -10, .1, .2, .5));
    // 躺倒的走廊拆段：楼板、顶板、护板、肋柱、灯壳、管
    const slab = (seed, w, h, x, z, y, rx, ry, rz, k = 'conc', d = .2) => { const j = () => (R() - .5) * .5; B.slab(fractured(seed, [[-w / 2 + j(), -h / 2 + j() * .5], [w / 2 + j(), -h / 2 + j()], [w / 2 + j() * .4, h / 2 + j()], [.1 + j(), h / 2 - .3 + j()], [-w / 2 + j(), h / 2 + j()]], [seed % 2, 1, seed % 3 ? 1 : 0, 1, 1], d, { uo: [R(), R()] }), TR(x, y, z, -Math.PI / 2 + rx, ry, rz), k); };
    slab(31, 2.9, 2.5, -3.2, 1.1, .20, .20, .5, .05); slab(32, 3.0, 2.2, 3.1, 1.75, .34, -.16, -.3, -.24, 'concDark'); slab(33, 2.6, 2.1, .35, -2.4, .34, .30, .9, .18); slab(34, 3.2, 2.6, -6.6, 3.4, .16, .06, -.5, .1, 'concDark'); slab(35, 2.8, 2.4, 6.2, 4.6, .24, -.10, .6, -.12); slab(36, 2.4, 1.9, -1.3, -4.6, .42, .4, -.4, -.2, 'concDark'); slab(37, 2.6, 2.0, 3.2, -4.8, .5, .3, .3, .3); slab(38, 2.2, 1.7, -7.6, -3.4, .4, -.35, .2, .1); slab(39, 1.5, 1.2, 2.35, 3.2, .20, .22, 1.2, .30, 'conc', .16); slab(40, 2.4, 2.0, -3.1, 7.6, .1, .05, .9, -.04, 'concDark'); slab(44, 2.6, 2.1, 2.9, 8.2, .1, -.06, .2, .05);
    const rib = (L, x, y, z, rx, ry, rz) => { const m = TR(x, y, z, rx, ry, rz); B.add('steel', box(L, .2, .2, { tile: 1, bevel: .014, uo: [R(), R()] }), m); B.add('steelLit', box(L * .96, .05, .012, { tile: 1 }), m.clone().multiply(TR(0, 0, .104))); };
    rib(4.6, -1.9, .56, -.75, .1, .42, .20); rib(3.7, 2.15, 1.42, .35, .3, 1.18, .72); rib(3.9, -5.2, .3, 2.5, .2, -.7, .05); rib(4.2, .9, .8, -7.2, 0, .3, .3); rib(3.3, 5.5, .55, 2.9, .4, -.5, .24);
    const pan = (x, y, z, rx, ry, rz) => B.add('paint', box(1.42, 1.22, .07, { tile: TILE.paint, bevel: .014, uo: [R(), R()] }), TR(x, y, z, rx, ry, rz)); pan(-1.75, .16, .9, -1.42, .5, .1); pan(3.75, .5, .95, -.95, -.35, .2); pan(-4.0, .32, -.6, -1.2, .8, .3); pan(1.55, .16, -.45, -1.35, -.8, -.12); pan(-6.4, .34, .2, -1.1, .2, .2); pan(4.9, .22, 5.9, -1.5, .4, 0);
    for (const [x, y, z, rx, ry, rz] of [[-.95, .13, 1.35, .2, .55, .06], [2.75, .30, 2.45, .3, -.75, .1], [-3.9, .4, 3.0, .1, 1.2, .05]]) { const m = TR(x, y, z, rx, ry, rz); B.add('steel', box(1.84, .05, .17, { tile: 1, bevel: .01 }), m); B.add('steelLit', new THREE.CylinderGeometry(.02, .02, 1.6, 10).rotateZ(Math.PI / 2), m.clone().multiply(TR(0, .05, 0))); }
    for (const [L, x, y, z, ry, rz, r] of [[3.4, -.6, .5, -1.9, .3, .26, .055], [2.6, 1.2, .16, 1.25, -.4, .05, .032], [3, -5.1, .7, -1.2, .6, .3, .045], [2.2, 4.4, .28, 3.4, 1.1, .1, .03]]) B.add('steel', new THREE.CylinderGeometry(r, r, L, 14).rotateZ(Math.PI / 2), TR(x, y, z, 0, ry, rz));
    // 挂在断墙上的灯壳与电线
    { const m = TR(1.62, 1.86, .28, .1, .35, -1.12); B.add('steel', box(1.5, .05, .17, { tile: 1, bevel: .01 }), m); B.add('steelLit', new THREE.CylinderGeometry(.02, .02, 1.3, 10).rotateZ(Math.PI / 2), m.clone().multiply(TR(0, .05, 0))); for (const [a, b, c] of [[[1.95, 3.2, -.55], [1.6, 2.9, .1], [1.52, 2.5, .26]], [[2.5, 3.5, -.6], [1.9, 2.4, .5], [1.95, 1.4, .3]]]) B.add('bar', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V3(...a), new V3(...b), new V3(...c)), 18, .009, 6)); }
    // 近处与中景的大碎块
    const big = [[-2.75, .24, 6.5, .92], [-1.95, .13, 7.2, .46], [2.35, .22, 6.7, .86], [1.6, .08, 7.45, .36], [-3.6, .30, 4.6, 1.05], [3.3, .28, 4.7, .95], [-1.55, .14, .1, .62], [.75, .16, .5, .55], [1.3, .2, 1.7, .5], [-2.6, .2, 2.4, .7], [-.2, .2, -1.0, .75], [2.4, .24, -.2, .8], [-3.4, .3, -1.0, .9], [.2, .3, -3.6, 1.0], [-.9, .1, 2.0, .34], [1.95, .1, 2.6, .38], [-4.6, .3, 5.8, .8], [4.4, .3, 6.9, .9], [-2.0, .1, 3.4, .3], [2.15, .08, 4.3, .26]];
    big.forEach(([x, y, z, s], i) => B.slab(rubble(120 + i, s, { sub: s > .6 ? 7 : 5 }), TR(x, y + gh(x, z) * .6, z, -Math.PI / 2 + (R() - .5) * 1.0, R() * TAU, (R() - .5) * .9), i % 3 ? 'conc' : 'concDark'));
    B.mesh(M, S);
    // 碎石与碎屑：实例化，越靠墙越密，空地上只留细屑
    this._scatter(R, 1500, [.045, .20], 130, .95, 3); this._scatter(R, 2600, [.012, .045], 190, 0, 2);
    // 光
    const L = (c, k, p, t, sh) => { const l = new THREE.DirectionalLight(0xffffff, k); l.color = c; l.position.set(...p); l.target.position.set(...t); S.add(l, l.target); if (sh) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh, near: .5, far: 40 }); l.shadow.bias = -.0006; l.shadow.normalBias = .02; } return l; };
    this.skyL = L(lin(.80, .93, 1), 1, [-7.5, 11, -9], [0, 0, 1.5], 11); this.skyL.shadow.radius = 7; const d = RUIN.dir, gp = new V3(...RUIN.gap); { const l = this.beamL = new THREE.SpotLight(0xffffff, 0, 0, Math.atan(1.25 / 26), .02, 0); l.color = lin(.16, .86, .92); l.position.copy(gp).addScaledVector(d, -26); l.target.position.copy(gp).addScaledVector(d, 4); S.add(l, l.target); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 18; l.shadow.camera.far = 48; l.shadow.bias = -.00008; l.shadow.normalBias = .012; l.shadow.radius = 1.4; }
    this.hemi = new THREE.HemisphereLight(0x9fb4bf, 0x0c0f12, .3); S.add(this.hemi); this.lampsL = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 8, 1.7); S.add(l); return l; });
    this._beam(); this._sky(); this._dust();
  }
  _scatter(R, n, [s0, s1], seed, clear, sub) {
    const shapes = 5, per = Math.ceil(n / shapes), O = new THREE.Object3D(), M = this.M; for (let k = 0; k < shapes; k++) {
      const f = rubble(seed + k * 7, 1, { sub }), geo = mergeGeometries([f.face, f.frac]), m = new THREE.InstancedMesh(geo, M.frac, per); let c = 0; for (let tries = 0; c < per && tries < per * 9; tries++) {
        const a = R() * TAU, r = Math.pow(R(), .62) * 11.5, x = Math.cos(a) * r * 1.05, z = 1.6 + Math.sin(a) * r, q = Math.hypot(x - RUIN.stage.x, z - RUIN.stage.z), dens = .16 + .84 * clamp(gh(x, z) * 3.4) + .5 * Math.max(0, oct(x * .9, z * .9, 3)); if (R() > dens || clear && q < RUIN.stage.r * clear + .15) continue; const s = lerp(s0, s1, Math.pow(R(), 3.2)); O.position.set(x, gh(x, z) + s * .12, z); O.rotation.set(R() * TAU, R() * TAU, R() * TAU); O.scale.setScalar(s * 1.5); O.updateMatrix(); m.setMatrixAt(c++, O.matrix); }
      m.count = c; m.castShadow = clear > 0; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
    }
  }
  /** 光带：挡光板在缺口处开一个多边形洞，同一张洞形既投到地面也用来积分体积光 */
  _beam() {
    const d = RUIN.dir, c = new V3(...RUIN.gap), u = this.bu = new V3().crossVectors(d, new V3(0, 1, 0)).normalize(), v = this.bv = new V3().crossVectors(u, d).normalize(), q = this.bhole = [[-.36, .43], [.05, .46], [.36, .44], [.40, .10], [.34, -.30], [.02, -.36], [-.30, -.31], [-.40, -.02]]; this.bc = c;
    const s = new THREE.Shape([[-9, -9], [9, -9], [9, 9], [-9, 9]].map(p => new THREE.Vector2(...p))); s.holes.push(new THREE.Path(q.map(p => new THREE.Vector2(...p)))); const m = this.gobo = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); m.matrixAutoUpdate = false; m.matrix.makeBasis(u, v, d.clone().negate()).setPosition(c.clone().addScaledVector(d, -3.2)); m.castShadow = true; m.frustumCulled = false; this.scene.add(m); m.updateMatrixWorld(true);
    // 洞形贴图：硬边 + 内部几道明暗条（尘的疏密）
    const C = document.createElement('canvas'), n = 256; C.width = C.height = n; const x = C.getContext('2d'), P = ([a, b]) => [(a / 2.4 + .5) * n, (.5 - b / 2.4) * n]; x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.filter = 'blur(.8px)'; x.fillStyle = '#fff'; x.beginPath(); q.forEach((p, i) => i ? x.lineTo(...P(p)) : x.moveTo(...P(p))); x.closePath(); x.fill(); x.filter = 'none'; x.globalCompositeOperation = 'multiply'; const R = rng(8); for (let i = 0; i < 17; i++) { const g = Math.floor(40 + R() * 130); x.fillStyle = `rgb(${g},${g},${g})`; x.globalAlpha = .8; x.filter = `blur(${R() < .6 ? .6 : 2}px)`; const a = n / 2 + (R() - .5) * 84, w = 1 + R() * R() * 9; x.fillRect(0, a, n, w); }
    this.btex = new THREE.CanvasTexture(C); this.btex.colorSpace = THREE.NoColorSpace; this.btex.generateMipmaps = false; this.btex.minFilter = THREE.LinearFilter;
  }
  _sky() { const m = this.skyM = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uK: { value: 1 } }, vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 v;uniform float uK;float h(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);} void main(){vec3 d=normalize(v);float a=atan(d.x,-d.z),e=max(d.y,0.);float c=n(vec2(a*3.,e*13.))*.6+n(vec2(a*7.+4.,e*31.))*.4;float g=exp(-pow(e*3.5,1.25))*(.10+.90*exp(-pow((a+.26)*1.55,2.)));gl_FragColor=vec4(vec3(.112,.140,.152)*uK*(g*(.72+.56*c)+.018),1.);}' })); m.renderOrder = -10; m.frustumCulled = false; this.scene.add(m); }
  _dust() {
    const n = 2600, p = new Float32Array(n * 3), a = new Float32Array(n * 4), R = rng(77); for (let i = 0; i < n; i++) { p.set([(R() - .5) * 2, R(), (R() - .5) * 2], i * 3); a.set([R(), R(), R(), R()], i * 4); } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(p, 3)); G.setAttribute('ra', new THREE.BufferAttribute(a, 4));
    const M = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uT: { value: 0 }, uB: { value: new V3(6, 5, 7) }, uO: { value: new V3() }, uK: { value: new THREE.Vector4(1, 1, 0, 1) }, uV: { value: .1 }, tD: { value: null }, tM: { value: this.btex }, uC: { value: this.bc }, uU: { value: this.bu }, uW: { value: this.bv }, uCol: { value: new V3(.62, .72, .77) }, uF: { value: 4 } },
      vertexShader: `attribute vec4 ra; uniform float uT,uV,uF; uniform vec3 uB,uO,uC,uU,uW; uniform vec4 uK; varying float vA,vS; varying vec2 vM; varying float vZ;
       void main(){vec3 q=position; float sp=uV*(.45+ra.x); float y=fract(q.y-uT*sp/uB.y+ra.w*7.); vec3 w=uO+vec3(q.x*uB.x+sin(uT*(.13+.2*ra.y)+ra.z*6.28)*.22,y*uB.y,q.z*uB.z+cos(uT*(.11+.17*ra.z)+ra.y*6.28)*.18); vec4 m=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*m; vZ=-m.z; float foc=abs(vZ-uF)/max(vZ,.2); float r=(.0028+.0058*ra.x*ra.x)*uK.y; float px=r*projectionMatrix[1][1]*540./max(vZ,.05); float bl=foc*uK.w*3.2; vS=max(px+bl,1.1); gl_PointSize=min(vS*2.,90.); vA=min(1.,(px*px+.35)/(vS*vS))*smoothstep(.12,.5,vZ)*smoothstep(0.,.08,y)*smoothstep(1.,.9,y)*(.35+.65*ra.y); vec3 e=w-uC; vM=vec2(dot(e,uU),dot(e,uW))/2.4+.5; }`,
      fragmentShader: `varying float vA,vS; varying vec2 vM; varying float vZ; uniform sampler2D tD,tM; uniform vec4 uK; uniform vec3 uCol; uniform mat4 projectionMatrix; void main(){vec2 c=gl_PointCoord*2.-1.; float d=length(c); if(d>1.)discard; float dz=texture2D(tD,gl_FragCoord.xy/vec2(1920.,1080.)).r*2.-1.; float ez=projectionMatrix[3][2]/(dz+projectionMatrix[2][2]); if(ez<vZ)discard; float a=vA*smoothstep(1.,vS<2.?.0:.55,d)*uK.x; float b=(vM.x<0.||vM.y<0.||vM.x>1.||vM.y>1.)?0.:texture2D(tM,vM).r; vec3 col=uCol*(.55)+vec3(.12,1.5,1.6)*b*uK.z*1.7; gl_FragColor=vec4(col*a,0.);}` });
    const pt = new THREE.Points(G, M); pt.frustumCulled = false; this.dustS = new THREE.Scene(); this.dustS.add(pt); this.dustP = pt;
  }
  render(g, cam, { beam = 0, sky = 1, amb = 1, haze = 1, extra = null, lamps = [], shadow = false } = {}, o = {}) {
    const S = this.scene, sm = g.r.shadowMap; if (this.ex !== extra) { if (this.ex) S.remove(this.ex); if (extra) S.add(extra); this.ex = extra; this.sh = -1; }
    this.skyL.intensity = 2.5 * sky; this.beamL.intensity = 34 * beam; this.beamL.visible = beam > 0; this.hemi.intensity = .20 * amb; S.environmentIntensity = .20 * amb; this.skyM.material.uniforms.uK.value = haze; this.lampsL.forEach((l, i) => { const a = lamps[i]; l.intensity = a ? a.k : 0; if (a) { l.position.set(...a.p); l.color.setRGB(...(a.c || [1, 1, 1]), THREE.LinearSRGBColorSpace); l.distance = a.d ?? 8; } });
    const need = shadow || this.sh !== (beam > 0 ? 2 : 1); this.sh = shadow ? -1 : beam > 0 ? 2 : 1;
    g.scene3d(S, cam, { bg: [.004, .005, .006], ao: { r: .5, k: 1.5 }, fog: { c: [.034 * haze, .043 * haze, .047 * haze], d: .030, h: .16 }, bloom: { k: .30, thr: 1 }, exp: 1.35, con: 1.06, ...o, before: (r, c) => { sm.autoUpdate = false; sm.needsUpdate = need; o.before?.(r, c); } }); sm.autoUpdate = true;
    if (beam > 0 && o.beamVol !== 0) this.volume(g, cam, beam * (o.beamVol ?? 1), o.occ); this.bk = beam;
  }
  /** 体积光带：沿视线在光棱柱里积分。occ:[x,y,z,半径] 悬在光里的一件东西，在它身后拖出一道影 */
  volume(g, cam, k = 1, occ = null) {
    const s = g.s3.main, e = occ ? new V3(...occ).sub(this.bc) : null; g.gen(`uniform sampler2D tDp,tM; uniform mat4 uPI,uCW; uniform vec3 uC,uD,uU,uV; uniform vec4 uOc; uniform float uK; void main(){vec2 u=vec2(P.x/1920.,1.-P.y/1080.);float d=texture(tDp,u).r;vec4 a=uPI*vec4(u*2.-1.,min(d,.99999)*2.-1.,1.);vec3 p=a.xyz/a.w;float L=min(length(p),26.);vec3 r=normalize((uCW*vec4(normalize(p),0.)).xyz),o0=uCW[3].xyz;
     vec3 e=o0-uC;vec2 q=vec2(dot(e,uU),dot(e,uV)),w=vec2(dot(r,uU),dot(r,uV));vec2 t1=(-1.2-q)/w,t2=(1.2-q)/w;vec2 mn=min(t1,t2),mx=max(t1,t2);float n=max(max(mn.x,mn.y),0.),f=min(min(mx.x,mx.y),L);if(f<=n){o=vec4(0.);return;}
     float j=h21(gl_FragCoord.xy+fract(uT)*61.),s=0.,dt=(f-n)/22.;for(int i=0;i<22;i++){float t=n+(float(i)+j)*dt;vec2 m=(q+w*t)/2.4+.5;vec3 x=o0+r*t;float al=dot(x-uC,uD);float b=texture(tM,vec2(m.x,m.y)).r;b*=1.-.92*S(uOc.z,uOc.z*.80,length((m-.5)*2.4-uOc.xy))*S(uOc.w-.05,uOc.w+.12,al)*step(.01,uOc.z);s+=b*smoothstep(-.9,.1,al)*exp(-max(al,0.)*.30)*(.62+.66*vn3(x*1.9+vec3(0.,uT*.12,0.)));}
     s*=dt;float q0=1.-exp(-s*1.9);vec3 c=(vec3(.035,.60,.66)*q0*.62+vec3(.46,.62,.64)*pow(q0,2.6)*1.25)*uK;o=vec4(c,0.);}`, { tDp: s.depthTexture, tM: this.btex, uPI: cam.projectionMatrixInverse, uCW: cam.matrixWorld, uC: this.bc, uD: RUIN.dir, uU: this.bu, uV: this.bv, uK: k, uOc: e ? [e.dot(this.bu), e.dot(this.bv), occ[3], e.dot(RUIN.dir)] : [0, 0, 0, 0] }, 'add', 'ruin.vol');
  }
  /** 微尘。n 颗数，k 亮度，size 粒径倍率，v 下沉速度 m/s，box 半宽/高/半深，at 盒心（地面点），f 对焦距离，blur 虚化量，c 颜色 */
  dust(g, cam, t, { n = 1400, k = 1, size = 1, v = .10, box: b = [5.5, 4.6, 6], at = null, f = 5, blur = 1, c = null } = {}) {
    const U = this.dustP.material.uniforms, p = cam.position; U.uT.value = t; U.uV.value = v; U.uB.value.set(...b); const q = at || [p.x + (RUIN.stage.x - p.x) * .5, 0, p.z - b[2] * .75]; U.uO.value.set(...q); U.uK.value.set(k, size, this.bk || 0, blur); U.uF.value = f; U.tD.value = g.s3.main.depthTexture; if (c) U.uCol.value.set(...c); else U.uCol.value.set(.62, .72, .77); this.dustP.geometry.setDrawRange(0, Math.min(2600, n)); g.r.setRenderTarget(g.cur); g.r.render(this.dustS, cam);
  }
}
export const ruin = g => g._ruin ||= new Ruin(g);
export const ruinCam = (v, dx = 0, dy = 0, dz = 0) => makeCam([v[0][0] + dx, v[0][1] + dy, v[0][2] + dz], v[1], v[2]);
