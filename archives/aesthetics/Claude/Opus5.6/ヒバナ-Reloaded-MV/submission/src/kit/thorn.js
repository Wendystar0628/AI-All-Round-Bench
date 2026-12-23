// 霜荆红核：掌中的猩红棘晶核、被斩断的冷黑/银霜枝段（三维翻滚）、冷白光刃、霜屑、沿刀线错切。时间全部由 t 直接算出。
import { THREE } from '../core/gfx.js';
import { rng, h2, clamp, lerp, E, TAU } from '../core/time.js';
import { mergeGeometries } from '../../lib/three/addons/BufferGeometryUtils.js';

/** 与画面 1:1 对齐的透视相机：单位=像素，(0,0,0)=画心，z 朝镜头为正 */
const FOV = 30, DIST = 540 / Math.tan(FOV * Math.PI / 360);
const pixCam = () => { const c = new THREE.PerspectiveCamera(FOV, 16 / 9, 20, 9000); c.position.set(0, 0, DIST); c.updateMatrixWorld(true); return c; };

/** 一枚棱柱晶刺：从原点沿 +y 长 L、最宽 w；每个面都是平的，带棱线坐标 */
function shard(L, w, R, sd) {
  const N = 5 + (R() * 2 | 0), m = .20 + R() * .22, P = [], B3 = [], F = [], a0 = R() * TAU, ring = (y, r) => Array.from({ length: N }, (_, i) => { const a = a0 + i / N * TAU, q = r * (.80 + .40 * h2(i, sd)); return [Math.cos(a) * q, y + (h2(i, sd + 3) - .5) * L * .10, Math.sin(a) * q]; }), A = ring(L * m, w), B = ring(L * (m + .30 + R() * .20), w * .80), o = [0, 0, 0], tip = [(R() - .5) * w * .9, L, (R() - .5) * w * .9];
  let fi = 0; const tri = (p, q, r, x = 0, y = 0, z = 0) => { P.push(p, q, r); B3.push([1, y, z], [x, 1, z], [x, y, 1]); if (!z) fi++; const v = h2(fi, sd + 17); F.push(v, v, v); };
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(o, A[j], A[i]); tri(A[i], A[j], B[j], 0, 1, 0); tri(A[i], B[j], B[i], 0, 0, 1); tri(B[i], B[j], tip); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B3.flat(), 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1)); g.computeVertexNormals(); return g;
}
/** 猩红棘晶核：折射里能看见内部的火；每个切面看到的位置都不同 */
export class Core {
  constructor(seed = 5) {
    const R = rng(seed), G = []; // 主刺朝上张开，侧刺短，下方收拢在掌心
    const D = [[.10, 1.24, .185, .1], [-.34, 1.0, .150, .35], [.52, 1.04, .155, .25], [1.02, .86, .125, .2], [-.80, .78, .130, .1], [1.52, .74, .11, .3], [-1.24, .68, .11, .2], [.30, .82, .135, .75], [-.08, .76, .14, .85], [.78, .66, .115, .8], [-.55, .60, .12, .8]]; for (let i = 0; i < 24; i++) D.push([(R() - .5) * TAU, .36 + R() * .42, .07 + R() * .06, (R() - .5) * 2.2]); for (let i = 0; i < 20; i++) D.push([(R() - .5) * TAU, .75 + R() * .62, .022 + R() * .022, (R() - .5) * 1.6]);
    D.forEach(([a, L, w, z], i) => { const g = shard(L, w, R, i + 1), n = g.attributes.position.count, T = new Float32Array(n * 2); for (let k = 0; k < n; k++) { T[k * 2] = g.attributes.position.getY(k) / 1.24; T[k * 2 + 1] = h2(i, 7); } g.setAttribute('aT', new THREE.BufferAttribute(T, 2)); const d = new THREE.Vector3(Math.sin(a), Math.cos(a) * (Math.abs(a) > 1.9 ? .8 : 1), z * .8).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); G.push(g); });
    this.mat = new THREE.ShaderMaterial({ uniforms: { uH: { value: 0 }, uP: { value: 0 }, uE: { value: 0 }, uL: { value: 1 }, uV: { value: new THREE.Vector3() } }, vertexShader: 'attribute vec2 aT; attribute vec3 aB; attribute float aF; varying float vF; varying vec2 vT; varying vec3 vN,vO,vB,vW; void main(){vT=aT;vB=aB;vF=aF;vO=position;vN=normal;vW=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying float vF; varying vec2 vT; varying vec3 vN,vO,vB,vW; uniform vec3 uV; uniform float uH,uP,uE,uL;
       float h(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);} vec2 h22(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
       vec2 cell(vec2 p){vec2 n=floor(p),f=fract(p),mr=vec2(9.),mi=vec2(0.);float md=99.,e=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h22(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mi=n+g;}}for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h22(n+g)-f,w=r-mr;if(dot(w,w)>1e-4)e=min(e,dot(.5*(mr+r),normalize(w)));}return vec2(e,h(vec3(mi,3.)));}
       void main(){vec3 N=normalize(vN),V=normalize(uV-vO),W=normalize(vW);float nv=max(dot(N,V),0.),id=vF,id2=fract(vF*57.31+.13),dC=length(vO),burn=.10+.90*uH+.45*uP;vec3 T=refract(-V,N,.60),jit=(vec3(id,id2,fract(id*7.3))-.5)*.30;
        // 透过切面看进去：折射到背面的棱网，每个面错开一块，越靠内核越亮
        vec2 q=(vO+T*(.38+.34*id)).xy+(vec2(id,id2)-.5)*.42;float rr=length(q);vec2 ce=cell(vec2(atan(q.y,q.x)*1.7+id*9.,rr*3.1+id2*5.));float ln=smoothstep(.045,.0,ce.x),bk=ce.y*ce.y*ce.y;
        float d1=length(cross(vO-jit,T)),R0=.105+.055*uH+.045*uP,c1=exp(-d1*d1/(R0*R0)),halo=exp(-d1*4.6),d3=length(cross(vO,V)),ax=exp(-d3*d3/(.012+.012*uH+.012*uP)),near=exp(-dC*2.5);
        vec3 L=normalize(vec3(-.52,.72,.46)),H=normalize(L+vec3(0.,0.,1.));float df=max(dot(W,L),0.),sp=smoothstep(.962,.985,dot(W,H)),fr=pow(1.-nv,3.5),face=.08+.92*id2*id2;
        vec3 deep=vec3(.010,.0002,.0008),ruby=vec3(.34,.0026,.0090),hot=vec3(1.05,.015,.032),wht=vec3(2.6,1.80,1.70);float fire=(halo*(.20+.80*id)+near*.55)*burn;
        vec3 c=deep+ruby*(pow(df,2.4)*face*1.1+fr*.60+.42*uH*face)*(1.+.55*uH)+ruby*bk*(.55+2.2*fire)+hot*fire*(.10+.55*face)+hot*ln*(.05+.95*fire);
        float em=(c1*(.30+1.0*id)+ax*(.35+.65*id2))*burn;c=mix(c,mix(vec3(1.35,.25,.26),wht,smoothstep(.15,.75,id2*.62+ce.y*.55)),smoothstep(.42,1.12,em));c+=hot*smoothstep(.12,.55,em)*.55;
        float bd=fract(dot(vO,vec3(2.3,3.6,1.5))+id);c+=vec3(1.15,.62,.60)*sp*(.30+.40*uH)*(.10+1.1*smoothstep(0.,.35,bd)*smoothstep(1.,.45,bd));c+=hot*smoothstep(.66,1.,vT.x)*(.03+.26*uH);
        vec3 fw=fwidth(vB),ed=smoothstep(vec3(0.),fw*uE,vB);float e=1.-min(ed.x,min(ed.y,ed.z));c+=mix(vec3(.55,.012,.030),vec3(1.8,.80,.74),clamp(fire*1.1+sp-.28,0.,1.))*e*(.08+.44*clamp(fire*1.6,0.,1.)+.26*face)*uL;gl_FragColor=vec4(c,1.);}` });
    this.mesh = new THREE.Mesh(mergeGeometries(G), this.mat); this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = pixCam();
  }
  /** x,y 画面像素；r 核半径 px；heat 0..1 燃烧；pulse 顿推跳亮；tilt/turn 姿态；edge 棱线粗细 px */
  render(g, { x, y, r, heat = 0, pulse = 0, tilt = .16, turn = 0, a = 1, edge = 1.3, bloom = .22 }) { const m = this.mesh; m.position.set(x - 960, 540 - y, 0); m.scale.setScalar(r); m.rotation.set(.12, turn, -tilt); m.updateMatrixWorld(true); const U = this.mat.uniforms; U.uH.value = heat; U.uP.value = pulse; U.uE.value = edge; U.uL.value = clamp((r - 60) / 260, .12, 1); U.uV.value.set(0, 0, DIST).applyMatrix4(m.matrixWorld.clone().invert()); g.scene3d(this.scene, this.cam, { bloom: { k: bloom, thr: 1.0 }, a, con: 1.05 }); }
}

/** 断枝：弯折带刺的枝段。冷黑（湿亮）与银霜（结晶）两种，成簇翻滚着飞 */
function twig(R, len, th) {
  const parts = [], N = 5, pts = [new THREE.Vector3(0, 0, 0)]; let d = new THREE.Vector3(R() - .5, 1, R() - .5).normalize(); for (let i = 0; i < N; i++) { pts.push(pts[i].clone().addScaledVector(d, len / N)); d = d.clone().add(new THREE.Vector3((R() - .5) * 1.1, (R() - .5) * .4, (R() - .5) * 1.1)).normalize(); }
  const seg = (a, b, r0, r1, n) => { const v = b.clone().sub(a), l = v.length(), g = new THREE.CylinderGeometry(r1, r0, l * 1.06, n, 1).toNonIndexed(); g.deleteAttribute('uv'); g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())); g.translate(a.x, a.y, a.z); g.computeVertexNormals(); parts.push(g); };
  for (let i = 0; i < N; i++) { const k0 = 1 - i / N * .65, k1 = 1 - (i + 1) / N * .65; seg(pts[i], pts[i + 1], th * k0, th * k1, 6); for (let j = 0; j < 2; j++) { const p = pts[i].clone().lerp(pts[i + 1], R()), q = new THREE.Vector3(R() - .5, (R() - .3) * .8, R() - .5).normalize().multiplyScalar(th * (2.2 + R() * 2.6)); seg(p, p.clone().add(q), th * .55 * k0, .01, 5); } }
  const end = (a, b, r, k) => { const d = a.clone().sub(b).normalize(), side = new THREE.Vector3(d.y, -d.x, .4).normalize(); seg(a, a.clone().addScaledVector(d, r * 1.5 * k).addScaledVector(side, r * .8), r, .004, 6); seg(a.clone().addScaledVector(side, -r * .45), a.clone().addScaledVector(d, r * 2.6 * k).addScaledVector(side, -r * .7), r * .5, .004, 5); };
  end(pts[0], pts[1], th, 1); end(pts[N], pts[N - 1], th * .35, 1.6);   // 断口是斜劈的尖茬
  const g = mergeGeometries(parts); g.translate(0, -len / 2, 0); return g;
}
export class Twigs {
  /** src=[[x,y,侧向-1|1,霜?],…] 左右切缝；n 每侧片数 */
  constructor(seed = 3, n = 17) {
    const R = rng(seed), S = this.scene = new THREE.Scene(); this.cam = pixCam(); S.add(new THREE.HemisphereLight(0x7f9aa6, 0x07090b, .55)); const k = new THREE.DirectionalLight(0xeaf6ff, 3.3); k.position.set(-.5, .8, .55); S.add(k); this.red = new THREE.DirectionalLight(0xff1830, 0); this.red.position.set(0, -.5, .5); S.add(this.red);
    const blk = new THREE.MeshStandardMaterial({ color: 0x0d1013, roughness: .30, metalness: .25, flatShading: true }), fro = new THREE.MeshStandardMaterial({ color: 0x9fb4be, roughness: .34, metalness: 0, emissive: 0x0b1216, flatShading: true }), geo = Array.from({ length: 6 }, () => twig(R, 1, .055 + R() * .03));
    this.items = []; for (const sd of [-1, 1]) for (let i = 0; i < n; i++) { const fr = sd > 0 ? R() < .82 : R() < .14, m = new THREE.Mesh(geo[R() * 6 | 0], fr ? fro : blk), z = Math.pow(R(), 2.2); m.userData = { sd, dl: R() * .035, a: (R() - .5) * 2.5, v: lerp(620, 2100, Math.pow(R(), 1.3)), vz: lerp(-200, 2300, z), s: lerp(60, 175, Math.pow(R(), 1.6)), r: [R() * 6, R() * 6, R() * 6], w: [(R() - .5) * 17, (R() - .5) * 17, (R() - .5) * 13], y: (R() - .5) * 210, x: (R() - .5) * 60, L: .62 + R() * .7 }; S.add(m); this.items.push(m); }
  }
  /** dt=爆开后秒数；src=[[lx,ly],[rx,ry]] 两处切缝的画面坐标 */
  render(g, dt, src, { red = 0, z = 1, a = 1 } = {}) {
    if (dt < 0) return; let any = 0; this.red.intensity = red * 5;
    for (const m of this.items) { const u = m.userData, d = dt - u.dl, D = 3.1; m.visible = d > 0 && d < u.L; if (!m.visible) continue; any = 1; const q = (1 - Math.exp(-D * d)) / D, [X, Y] = src[u.sd < 0 ? 0 : 1], k = clamp((u.L - d) / .14); m.position.set(X - 960 + u.x + u.sd * Math.cos(u.a) * u.v * q * z, 540 - Y + u.y * z + Math.sin(u.a) * u.v * q * z - 620 * d * d * z, u.vz * q); m.rotation.set(u.r[0] + u.w[0] * d, u.r[1] + u.w[1] * d, u.r[2] + u.w[2] * d); m.scale.setScalar(u.s * z * (.25 + .75 * k)); }
    if (any) g.scene3d(this.scene, this.cam, { bloom: { k: .15, thr: 1.1 }, a, dof: { f: DIST, a: 26, max: 13 }, con: 1.06 });
  }
}

/** 冷白光刃：a→b 直线；head/tail 0..1 刀头刀尾；w 半宽；k 强度；star 锋尖星芒 */
export function blade(g, { a, b, head = 1, tail = 0, w = 22, k = 1, star = 0 }) {
  if (k <= 0) return;
  g.gen(`uniform vec4 uAB,uK; uniform float uS; void main(){vec2 d=uAB.zw-uAB.xy;float L=length(d);d/=L;vec2 q=P-uAB.xy;float s=dot(q,d)/L,v=dot(q,vec2(-d.y,d.x));float u=(s-uK.y)/max(uK.x-uK.y,1e-4),ins=step(0.,u)*step(u,1.);float pr=pow(sat(u),.62)*pow(sat(1.-u),.20)*1.32,hw=uK.z*pr*ins*(1.+(vn(vec2(s*40.,3.))-.5)*.14);
   float body=S(hw+.8,hw-.8,abs(v))*ins*step(.4,hw),hal=(exp(-abs(v)/(4.+hw*.7))*.30+exp(-abs(v)/(60.+hw*5.))*.07)*ins*S(0.,.25,u),rl=S(2.6,1.3,abs(v))*ins*S(0.,.06,u)*S(4.,8.,hw);vec3 c=vec3(.93,.985,1.)*(body*1.02+hal*(1.-body));c=mix(c,vec3(.93,.012,.07),rl);
   vec2 r=P-(uAB.xy+d*L*uK.x);r=vec2(dot(r,d),dot(r,vec2(-d.y,d.x)));float st=exp(-abs(r.x)/110.)*exp(-abs(r.y)/2.4)+exp(-abs(r.y)/64.)*exp(-abs(r.x)/2.2)+exp(-dot(r,r)/260.)*1.8+exp(-length(r)/46.)*.35;c+=vec3(1.,.96,.97)*st*uS*1.7;o=vec4(c*uK.w,sat(body)*uK.w);}`,
    { uAB: [...a, ...b], uK: [head, tail, w, k], uS: star }, 'over', 'thorn.blade');
}
/** 沿刀线把整幅错开：上半往左、下半往右 d px；gap 缝宽 */
export const slip = (g, [x, y], ang, d, gap = 0) => { if (Math.abs(d) > .2 || gap > .2) g.pass('uniform vec4 uL,uD; void main(){vec2 p=P;float v=dot(p-uL.xy,vec2(-uL.w,uL.z)),q=v<0.?-1.:1.;vec4 c=src(p-uL.zw*q*uD.x-vec2(-uL.w,uL.z)*q*uD.y*.5);c.rgb=mix(c.rgb,vec3(.94,.98,1.),S(uD.y*.5+.8,uD.y*.5-.8,abs(v))*step(.2,uD.y));o=c;}', { uL: [x, y, Math.cos(ang), Math.sin(ang)], uD: [d, gap, 0, 0] }, 'thorn.slip'); };
/** 极短拉焦：圆斑虚化 r px */
export const defocus = (g, r) => { if (r > .4) g.pass('uniform float uR; void main(){vec3 c=vec3(0.);float w=0.;for(int i=0;i<40;i++){float f=(float(i)+.5)/40.;vec2 d=vec2(cos(float(i)*2.39996),sin(float(i)*2.39996))*sqrt(f)*uR;vec3 q=src(P+d).rgb;float k=1.+luma(q)*luma(q)*3.;c+=q*k;w+=k;}o=vec4(c/w,1.);}', { uR: r }, 'thorn.defocus'); };
/** 霜屑：细长冰刺，半透明体带一条亮棱，翻面时闪一下。B=[{t0,n,x,y,ang,spread,v,life,s,g,seed,h(起始竖向散布),dark(黑屑比例)}]；warm 0..1 吃环境红光 */
export function chips(c, t, B, warm = 0) {
  const W = (k, l) => { const w = lerp(1, .30, warm); return 'rgb(' + Math.round(lerp(l * .92, Math.min(255, l * 1.02), warm)) + ',' + Math.round(l * .985 * w) + ',' + Math.round(l * lerp(1, .32, warm)) + ')'; };
  for (const b of B) { const dt = t - b.t0; if (dt < 0) continue; const { n = 40, x, y, ang = 0, spread = 2.4, v = [160, 1500], life = [.25, .9], s = [1.6, 8], g = 520, seed = 1, h = 120, dark = 0 } = b;
    for (let i = 0; i < n; i++) { const r = k => h2(i * 1.77 + seed * 9.1, k * 5.3 + seed), L = lerp(life[0], life[1], r(1)); if (dt > L) continue; const an = ang + (r(2) - .5) * spread, sp = lerp(v[0], v[1], Math.pow(r(3), 1.8)), D = 2.8 + r(4) * 2, q = (1 - Math.exp(-D * dt)) / D, X = x + (r(5) - .5) * 26 + Math.cos(an) * sp * q, Y = y + (r(6) - .5) * h + Math.sin(an) * sp * q + g * dt * dt * .5, z = lerp(s[0], s[1], Math.pow(r(7), 2.8)), f = Math.cos(dt * (9 + r(8) * 22) + r(9) * 6), dk = r(10) < dark, fa = Math.min(1, (L - dt) / .16), e = 1.6 + r(13) * 2.6, w = z * (.18 + .82 * Math.abs(f)) * .62;
      c.save(); c.translate(X, Y); c.rotate(r(11) * 6 + dt * (r(12) - .5) * 18); const lum = dk ? lerp(8, 46, Math.abs(f)) : lerp(120, 236, Math.abs(f) ** 2); c.fillStyle = W(0, lum); c.globalAlpha = fa * (dk ? .95 : .42 + .34 * Math.abs(f)); c.beginPath(); c.moveTo(z * e, 0); c.lineTo(z * .2, w); c.lineTo(-z * e * .55, w * .3); c.lineTo(-z * .1, -w * .8); c.closePath(); c.fill();
      if (z > 2.2) { c.globalAlpha = fa * (dk ? .5 : .95); c.strokeStyle = W(0, dk ? 120 : 255); c.lineWidth = Math.min(1.6, z * .16); c.beginPath(); c.moveTo(z * e, 0); c.lineTo(z * .2, w); c.lineTo(-z * e * .55, w * .3); c.stroke(); } c.restore(); } }
}
/** 字下生根：从 (0,0) 往下长的一张根网。返回 [{a:[x,y],b:[x,y],w,k0,k1}]，k=生长进度区间 */
export function rootNet(seed = 7, { feet = [-58, -14, 26, 66], len = [330, 520], out = 150 } = {}) {
  const R = rng(seed), S = [], grow = (x, y, a, L, w, k0, side, dep) => { let left = L, k = k0; while (left > 0) { const st = 9 + R() * 17; a += (R() - .5) * 1.15 + (Math.PI / 2 - a) * .20 + clamp((side * (out * .62 + 40) - x) / 420, -.22, .22) * -1; const nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st, u = left / L, k1 = k + st / 560; S.push({ a: [x, y], b: [nx, ny], w: w * (.28 + .72 * u), k0: k, k1 }); if (R() < .20 && dep < 3) grow(nx, ny, a + (R() < .5 ? -1 : 1) * (.55 + R() * .7), left * (.26 + R() * .34), w * u * .62, k1, side + (R() - .5), dep + 1); if (R() < .16) { const q = a + (R() < .5 ? -1.4 : 1.4); S.push({ a: [nx, ny], b: [nx + Math.cos(q) * (5 + R() * 8), ny + Math.sin(q) * (5 + R() * 8)], w: w * .3, k0: k1, k1: k1 + .02 }); } x = nx; y = ny; k = k1; left -= st; } };
  feet.forEach((f, i) => { const s = Math.sign(f) || 1; grow(f, 0, Math.PI / 2 - s * (.10 + R() * .5), lerp(len[0], len[1], R()), 3.4 - Math.abs(i - 1.5) * .5, R() * .06, s * (.4 + R() * .9), 0); }); return S;
}
/** k 生长；cut={y:f(x)→切线 y, dx,dy 下半错位, a 下半透明}；pull 0..1 被拔回字里 */
export function roots(c, net, { x, y, s = 1, k = 1, color = '#c9d5da', a = .8, cut = null, pull = 0, jit = 0, t = 0 }) {
  if (k <= 0 || pull >= 1) return; c.save(); c.lineCap = 'round'; c.strokeStyle = color; const kk = k * (1 - pull), ln = (A, B, w, al) => { c.globalAlpha = a * al; c.lineWidth = w * s; c.beginPath(); c.moveTo(...A); c.lineTo(...B); c.stroke(); };
  for (const g of net) { if (g.k0 >= kk) continue; const u = Math.min(1, (kk - g.k0) / Math.max(1e-4, g.k1 - g.k0)), q = p => [x + p[0] * s + jit * Math.sin(p[1] * .06 + t * 170) * Math.min(1, p[1] / 200), y + p[1] * s], A = q(g.a), B0 = q(g.b), B = [lerp(A[0], B0[0], u), lerp(A[1], B0[1], u)]; if (!cut) { ln(A, B, g.w, 1); continue; }
    const ya = A[1] - cut.y(A[0]), yb = B[1] - cut.y(B[0]), O = p => [p[0] + cut.dx, p[1] + cut.dy]; if (ya <= 0 && yb <= 0) ln(A, B, g.w, 1); else if (ya > 0 && yb > 0) { if (cut.a > 0) ln(O(A), O(B), g.w, cut.a); } else { const m = ya / (ya - yb), M = [lerp(A[0], B[0], m), lerp(A[1], B[1], m)], [u0, u1] = ya < 0 ? [A, B] : [B, A]; ln(u0, M, g.w, 1); if (cut.a > 0) ln(O(M), O(u1), g.w, cut.a); } }
  c.restore();
}
