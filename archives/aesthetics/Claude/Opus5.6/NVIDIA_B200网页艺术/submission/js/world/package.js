// B200 封装：基板、加强环、中介层与硅桥、两颗计算晶粒、八组 HBM3E。每层是一个可独立升降的实例组。
import * as THREE from '../../vendor/three.module.js';
import { Boxes, Prims, boxMaterial, primMaterial, setLayoutTexture, LAYPAT } from '../core/boxes.js';
import { threadGeometry, threadMaterial, threadShadowMaterial } from '../core/threads.js';
import { DIE, HBM, hbmSites, dieRects } from './layout.js';
import { COMMON } from '../core/glsl.js';

export const PKG = { W: 84, D: 80, ring: 5.6, y0: -0.7, IW: 53.6, ID: 56.6 };
// 各层装配高度（层底）
export const Y = { ball: -0.35, sub0: 0, sub1: 0.5, sub2: 1.5, ring: 2.0, c4: 2.0, inter: 2.16, bridge: 2.36, mb: 2.62, die: 2.72, hbm: 2.72 };
export const DIE_TOP = 3.62;

/** 版图贴图：实例化矩形画进 3200×4080 的目标，再生成多级渐远 */
export function bakeLayout(renderer, rects) {
  const W = 3264, H = 4160, rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, anisotropy: 16 });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(rects.length * 4), B = new Float32Array(rects.length * 2); rects.forEach((r, i) => { A.set([r.u, r.v, r.w, r.h], i * 4); B.set([r.t, r.r], i * 2); });
  g.setAttribute('iR', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iT', new THREE.InstancedBufferAttribute(B, 2)); g.instanceCount = rects.length;
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, uSeam: { value: new THREE.Vector4() }, uSeamGlow: { value: 0 }, uExpo: { value: 1 }, uKeyDir: { value: new THREE.Vector3() }, uGlobalNight: { value: 0 } },
    vertexShader: `in vec4 iR; in vec2 iT; out vec2 q; out vec2 s; flat out int t; out float r; void main(){ q = position.xy*iR.zw; s = iR.zw; t = int(iT.x+.5); r = iT.y; vec2 p = iR.xy+q; gl_Position = vec4(p.x/${DIE.W.toFixed(1)}*2.-1., (p.y/${DIE.H.toFixed(1)}+.5)*2.-1., 0., 1.); }`,
    fragmentShader: 'layout(location=0) out vec4 o_;\n' + COMMON + LAYPAT + `in vec2 q, s; flat in int t; in float r; void main(){ o_ = layPat(t, q, s, r); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; const sc = new THREE.Scene(); sc.add(mesh); const cam = new THREE.Camera();
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); setLayoutTexture(rt.texture); g.dispose(); m.dispose(); return rt;
}

export class Package extends THREE.Group {
  constructor(cut = true) {
    super(); this.layers_ = {}; const mat = boxMaterial({ cut, post: 'lp.x += (lp.x>0.?1.:-1.)*lp.z*iB.z*step(iA.x,.5);' }), pm = primMaterial({ cut });
    this.mat = mat; const add = (name, mesh, y = 0) => { mesh.userData.y0 = y; mesh.position.y = y; (this.layers_[name] ||= []).push(mesh); this.add(mesh); return mesh; };
    const W = PKG.W, D = PKG.D, r = PKG.ring;
    // 焊球
    const sph = new THREE.SphereGeometry(1, 14, 10), balls = []; for (let i = 0; i < 42; i++) for (let j = 0; j < 40; j++) balls.push({ p: [(i - 20.5) * 1.92, 0, (j - 19.5) * 1.92], s: .42, m: 1 }); add('ball', new Prims(sph, balls, pm), Y.ball);
    // 基板三层
    add('sub0', new Boxes([{ p: [0, .25, 0], s: [W, .5, D], m: 14, b: .08, u: [0, 1, 0, 0] }], mat), Y.sub0);
    add('sub1', new Boxes([{ p: [0, .5, 0], s: [W, 1.0, D], m: 14, b: .08, u: [0, 2, 0, 0] }], mat), Y.sub1);
    const top = [{ p: [0, .25, 0], s: [W, .5, D], m: 1, b: .10 }];
    // 顶层的电容与焊盘
    const cap = (x, z, a, w = 1.1, d = .62) => top.push({ p: [x, .5 + .24, z], s: [w, .48, d], m: 6, b: .06, yaw: a });
    for (const s of [-1, 1]) { for (let k = 0; k < 15; k++) { if (k > 4 && k < 10) continue; cap(s * 31.6, (k - 7) * 2.55, Math.PI / 2 * 0 + 0, 1.5, .8); cap(s * 34.0, (k - 7) * 2.55, 0, 1.0, .55); } for (let k = 0; k < 5; k++) cap(s * 32.6, (k - 2) * 2.1, 0, 2.2, 1.25); }
    for (const s of [-1, 1]) for (let k = 0; k < 22; k++) if (k % 11 < 9) cap((k - 10.5) * 2.2, s * 31.4, Math.PI / 2, .9, .5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) top.push({ p: [sx * 33.6, .52, sz * 31.6], s: [1.5, .06, 1.5], m: 7, b: .02, yaw: Math.PI / 4 });
    add('sub2', new Boxes(top, mat), Y.sub2);
    // 加强环：四根斜接
    const ry = .7, ring = [{ p: [0, ry, D / 2 - r / 2], s: [W - r, 1.4, r], m: 0, b: .26, u: [0, 0, 1, 0] }, { p: [0, ry, -(D / 2 - r / 2)], s: [W - r, 1.4, r], m: 0, b: .26, yaw: Math.PI, u: [0, 0, 1, 0] }, { p: [W / 2 - r / 2, ry, 0], s: [D - r, 1.4, r], m: 0, b: .26, yaw: Math.PI / 2, u: [0, 0, 1, 0] }, { p: [-(W / 2 - r / 2), ry, 0], s: [D - r, 1.4, r], m: 0, b: .26, yaw: -Math.PI / 2, u: [0, 0, 1, 0] }];
    add('ring', new Boxes(ring, mat, { lod: 2 }), Y.ring);
    // C4 凸点
    const c4 = []; for (let i = 0; i < 60; i++) for (let j = 0; j < 62; j++) c4.push({ p: [(i - 29.5) * .88, 0, (j - 30.5) * .90], s: [.16, .08, .16], m: 0 }); add('c4', new Prims(new THREE.SphereGeometry(1, 8, 6), c4, pm, { cast: false }), Y.c4 + .08);
    // 中介层与硅桥
    add('inter', new Boxes([{ p: [0, .23, 0], s: [PKG.IW, .46, PKG.ID], m: 2, b: .04 }], mat), Y.inter);
    const br = [{ p: [0, 0, 0], s: [3.4, .20, 30.4], m: 15, b: .02 }]; for (const h of hbmSites()) br.push({ p: [h.x, 0, Math.sign(h.z) * 16.7], s: [6.4, .20, 2.4], m: 15, b: .02 }); add('bridge', new Boxes(br, mat, { cast: false }), Y.bridge);
    // 微凸点
    const mb = []; for (const s of [-1, 1]) for (let i = 0; i < 40; i++) for (let j = 0; j < 50; j++) mb.push({ p: [s * (DIE.GAP / 2 + .5 + i * .628), 0, (j - 24.5) * .65], s: [.10, .06, .10], m: 0 }); for (const h of hbmSites()) for (let i = 0; i < 16; i++) for (let j = 0; j < 14; j++) mb.push({ p: [h.x + (i - 7.5) * .66, 0, h.z + (j - 6.5) * .70], s: [.10, .06, .10], m: 0 }); add('mb', new Prims(new THREE.SphereGeometry(1, 6, 5), mb, pm, { cast: false }), Y.mb + .05);
    // HBM：底片 + 八层 DRAM
    const hs = hbmSites(); const stack = (h, y, m) => ({ p: [h.x, y, h.z], s: [HBM.w, h.t || .088, HBM.d], m, b: .015, u: [0, h.k || 0, 0, 0] });
    add('hbm0', new Boxes(hs.map(h => ({ p: [h.x, .07, h.z], s: [HBM.w + .35, .14, HBM.d + .35], m: 4, b: .02 })), mat), Y.hbm);
    this.dram = []; for (let k = 0; k < 8; k++) this.dram.push(add('dram' + k, new Boxes(hs.map(h => stack({ ...h, k, t: k === 7 ? .13 : .082 }, .041, k === 7 ? 5 : 4)), mat), Y.hbm + .15 + k * .092));
    // 两颗晶粒
    this.dieR = add('dieR', new Boxes([{ p: [DIE.W / 2, .45, 0], s: [DIE.W, .9, DIE.H], m: 3, b: .03, u: [1, 0, 0, 0] }], mat), Y.die); this.dieR.position.x = DIE.GAP / 2;
    this.dieL = add('dieL', new Boxes([{ p: [-DIE.W / 2, .45, 0], s: [DIE.W, .9, DIE.H], m: 3, b: .03, u: [-1, 0, 0, 0] }], mat), Y.die); this.dieL.position.x = -DIE.GAP / 2;
    // 基板上的扇出走线
    const ln = []; const jog = (a, b, k, along) => { const s = Math.sign(b[along] - a[along]) || 1; };
    const fan = (n, half, near, far, spread, ax) => { for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const t = (i + .5) / n * 2 - 1, z = t * half, z2 = z * spread, dz = Math.abs(z2 - z), k = near + 1.0 + (1 - Math.abs(t)) * (far - near - 2.0 - Math.abs(half * (spread - 1))) * .55; const P = [[near, z], [k, z], [k + dz, z2], [far, z2]].map(([a, b]) => ax ? [s * a, .55, b] : [b, .55, s * a]); ln.push({ pts: P, id: ((i * 7 + (s > 0 ? 3 : 0)) % 17) / 17 }); } };
    fan(58, 26.4, PKG.IW / 2 + .2, W / 2 - r + .3, 1.20, true); fan(50, 24.6, PKG.ID / 2 + .2, D / 2 - r + .3, 1.26, false);
    this.fan = new THREE.Mesh(threadGeometry(ln), threadMaterial({ width: .13, minPx: .9, pulse: 0, emisDay: .02, emisNight: .10, alpha: .9 })); this.fan.frustumCulled = false; this.fan.renderOrder = 3; add('sub2', this.fan, Y.sub2);
    // 层间的金线：自晶粒向下逐层散开，微凸点 → 凸点 → 焊球；显存一侧穿过每一层 DRAM
    const net = [], bg = v => (Math.round(v / 1.92 - .5) + .5) * 1.92, F = [1, 1, .90, .66, .30, .06, 0];
    const run = (x, z, top, die) => { const bx = bg(x * 1.42), bz = bg(z * (die ? 1.30 : 1.32)); const p = F.map((f, i) => [x + (bx - x) * f, i, z + (bz - z) * f]); for (const i of top) p.push([x, i, z]); net.push({ pts: p, id: (Math.abs(x * 3.1 + z * 7.3)) % 1, a: [die ? 1 : 0, 0, 0, 0] }); };
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) for (let j = 0; j < 11; j++) run(s * (DIE.GAP / 2 + 1.6 + i * 2.8), (j - 5) * 2.95, [15], true);
    for (const h of hs) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) run(h.x + (i - 1.5) * 2.6, h.z + (j - 1.5) * 2.4, [7, 8, 9, 10, 11, 12, 13, 14], false);
    this.uLY = { value: new Float32Array(16) };
    this.net = new THREE.Mesh(threadGeometry(net), threadMaterial({ width: .11, minPx: .95, pulse: 1, gap: 7, speed: 2.6, tail: .8, lum: 2.2, emisDay: .16, emisNight: .5, alpha: .92, uniforms: { uLY: this.uLY }, head: 'uniform float uLY[16];', warp: 'p.y = uLY[clamp(int(floor(p.y+.5)),0,15)];' }));
    this.net.frustumCulled = false; this.net.renderOrder = 3; this.net.visible = false; this.add(this.net);
  }
  /** 层间金线的各段端点跟着各层走 */
  netLift(m) {
    const y = this.uLY.value; const v = [Y.ball + m.ball, Y.sub0 + .25 + m.sub0, Y.sub1 + .5 + m.sub1, Y.sub2 + .5 + m.sub2, Y.c4 + .08 + m.c4, Y.inter + .23 + m.inter, Y.mb + .05 + m.mb, Y.hbm + .07 + m.hbm0]; v.forEach((a, i) => y[i] = a); for (let k = 0; k < 7; k++) y[8 + k] = Y.hbm + .15 + k * .092 + m['dram' + (k === 6 ? 7 : k)]; y[15] = Y.die + m.dieR;
  }
  /** 各层的 y 偏移（在装配位置之上） */
  lift(map) { for (const k in map) for (const m of this.layers_[k] || []) m.position.y = m.userData.y0 + map[k]; }
}
export { dieRects };
