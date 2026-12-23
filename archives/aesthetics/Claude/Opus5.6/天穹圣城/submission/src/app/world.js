// 世界：装配全部部件，并把每一处动态写成时间 t（秒）与事件时刻的函数。
import * as THREE from 'three';
import { generate } from './load.js';
import * as FX from '../render/fx.js';
import { MAIN, SAT, DOME_Z, Y, ISLETS, FALLS, BELL, Rw } from '../geo/layout.js';
import { T, RX, RY, RZ, S, chain, mulM, xf } from '../geo/builder.js';
import { rng, lerp, clamp, smooth, TAU, PI, DEG } from '../geo/util.js';
import { HARBOR, LOWER, PROPS } from '../geo/parts/sat_harbor.js';
import { CLOCK } from '../geo/parts/sat_clock.js';
import { WHEEL } from '../geo/parts/sat_wheel.js';
import { LANTERN } from '../geo/parts/sat_light.js';
import { HOIST } from '../geo/parts/sat_ruins.js';

const V3 = THREE.Vector3, M4 = m => new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
const dir = (m, d) => [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
/** 盛行风向（世界 xz），云、旗、烟都顺着它走 */
export const WIND = [-.915, -.403];
export const BALL_R = 3.8;
const RINGS = [{ r: 6.0, tilt: 24, w: .16, pr: .055, ps: 0 }, { r: 7.2, tilt: -52, w: -.13, pr: -.042, ps: 1.9 }, { r: 8.4, tilt: 71, w: .105, pr: .034, ps: 3.7 }, { r: 9.6, tilt: -14, w: -.085, pr: -.028, ps: 5.1 }];
const linkN = r => Math.round(TAU * r / (1.62 * .80) / 2) * 2;
const FLAG = [[.44, .045, .050], [.060, .125, .36], [.78, .70, .54], [.045, .26, .25]], SIG = [[.55, .06, .05], [.05, .13, .42], [.80, .52, .06], [.82, .79, .72], [.05, .30, .20], [.10, .10, .13]];
/** 云隙光柱：[落点 x, z（y=0 平面）, 半径, 强度, 相位] */
const SHAFTS = [[-128, 60, 30, 1, .30], [96, -40, 24, .9, .45], [262, 96, 34, 1, .22], [-330, -70, 28, .85, .55], [30, 250, 22, .9, .38], [-215, 300, 32, .9, .12], [470, -140, 44, 1, .62]];
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export class World {
  constructor(P) {
    this.P = P; this.t = 0; this.dyn = {}; this.data = {}; this.gobo = [0, 0]; const v = x => ({ value: x });
    this.u = { uWind: v(new THREE.Vector2(...WIND)), uBurst: v(-1), uBall: v(new THREE.Vector4(0, 0, 0, BALL_R)), uRg: v(Array.from({ length: 4 }, () => new THREE.Vector4())), uRz: v(Array.from({ length: 4 }, () => new THREE.Vector4())), uWheel: v(new THREE.Vector4(WHEEL.r, -.30, 0, 0)), uWY: v(WHEEL.race - WHEEL.y) };
    P.G.uWind = this.u.uWind;
    this.frames = { city: MAIN, cath: mulM(MAIN, T(0, Y.terrace, DOME_Z)) }; for (const k in SAT) this.frames[k] = SAT[k].m; ISLETS.forEach((s, i) => { this.frames['islet' + i] = T(...s.p); });
  }
  /** 生成几何并装配；names 仅供调试时只取一部分 */
  async build(names) {
    const { P, frames } = this, parts = []; await generate(p => parts.push(p), names); this.parts = parts; const sg = P.sg; FX.clothProtos(sg, this.u);
    for (const p of parts) if (p.frame === 'proto') { if (/^cry\d$/.test(p.name)) p.opt = { ...p.opt, fwd: { mat: FX.crystalMat(p.base, P.G, this.u), scene: P.fx } }; if (p.base) sg.proto(p.name, p.base, { far: p.far, near: p.near, ...p.opt }); if (p.leaf) sg.proto(p.name + '~', p.leaf, { far: p.far, leaf: true, ...p.opt }); const k = ['bld0', 'bld1', 'bld2', 'deb3', 'deb4', 'deb5'].indexOf(p.name); if (k >= 0) { if (p.base) sg.proto('float' + k, p.base, FX.FLOAT_OPT); if (p.leaf) sg.proto('float' + k + '~', p.leaf, { ...FX.FLOAT_OPT, leaf: true }); } }
    const bag = { flags: [], banners: [], cloth: [], sig: [], float: [], fire: [], smoke: [], ropes: [] }, byName = {};
    for (const p of parts) { if (p.frame === 'proto') continue; byName[p.name] = p; const isl = /^islet\d$/.test(p.frame || ''), m = frames[p.frame] || T(0, 0, 0); if (p.dyn) continue; if (isl) { this.add(p.frame, p, m); if (p.data?.flags) this.islFlag(p, m); continue; } P.sg.addPart(p, M4(m)); P.waters.add(p, M4(m)); this.collect(bag, p.data || {}, m); }
    this.bag = bag; this.has = k => !!byName[k]; this.moving(byName); this.effects(bag, byName); return parts;
  }
  add(key, part, m) { const d = this.dyn[key] ||= []; d.push(...this.P.sg.addPart(part, M4(m), { dynamic: true })); }
  set(key, m) { const d = this.dyn[key]; if (!d) return; for (const o of d) { o.matrix.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1); o.matrixWorld.copy(o.matrix); } }
  islFlag(p, m) { const R = rng(5), a = p.data.flags.map(f => flagInst(f.slice(0, 3), f, R)); const o = this.P.sg.addInst('flagC', new Float32Array(a.flat()), M4(m), p.name, { dynamic: true }); if (o) this.dyn[p.frame].push(o); }
  collect(b, d, m) {
    for (const f of d.flags || []) b.flags.push([...xf(m, f), ...f.slice(3)]);
    for (const f of d.banners || []) { const n = dir(m, [f[3], 0, f[4]]); b.banners.push([...xf(m, f), n[0], n[2], ...f.slice(5)]); }
    for (const f of d.cloth || []) { const n = dir(m, [f[3], 0, f[4]]); b.cloth.push([...xf(m, f), n[0], n[2], ...f.slice(5)]); }
    for (const f of d.float || []) b.float.push([...xf(m, f), f[3], f[4]]); for (const f of d.fire || []) b.fire.push(xf(m, f)); for (const f of d.smoke || []) b.smoke.push([...xf(m, f), f[3]]);
    if (d.orb) this.orb = xf(m, [0, d.orb, 0]);
    for (const [x0, y0, z0, x1, y1, z1, sag, n] of d.bunting || []) { const A = xf(m, [x0, y0, z0]), B = xf(m, [x1, y1, z1]), l = Math.hypot(B[0] - A[0], B[2] - A[2]), t = [(B[0] - A[0]) / l, (B[2] - A[2]) / l]; b.ropes.push([A, B, .025, sag]); for (let i = 0; i < n; i++) { const u = (i + .8) / (n + .6), q = 4 * u * (1 - u) * sag; b.sig.push([lerp(A[0], B[0], u), lerp(A[1], B[1], u) - q - .03, lerp(A[2], B[2], u), ...t, .78, .92, ...SIG[(i * 5 + n) % 6], i]); } }
  }
  /** 会动的部件：各自的初始装配 */
  moving(B) {
    const H = SAT.harbor.m, C = SAT.clock.m, put = (k, n, m = T(0, 0, 0)) => { if (B[n]) this.add(k, B[n], m); };
    put('airship', 'airship'); PROPS.forEach((_, i) => put('prop' + i, 'propeller')); put('load', 'craneLoad'); put('bell', 'bigBell'); put('clap', 'clapper'); for (let i = 0; i < 4; i++) { put('hm' + i, 'handM'); put('hh' + i, 'handH'); } put('vane', 'vane'); put('wheel', 'waterWheel'); put('stone', 'hoistStone'); void H; void C;
    if (this.orb && this.P.sg.protos.ringlink) RINGS.forEach((q, i) => { const s = 1.62, n = linkN(q.r), d = new Float32Array(n * 16); for (let j = 0; j < n; j++) { const a = TAU * j / n, m = chain(RY(a), T(0, 0, q.r), RX(j % 2 ? PI / 2 : 0), S(s * TAU * q.r / (s * .80) / n, s, s)); d.set([...m, .5, .5, .5, (j * .37) % 1], j * 16); } const o = this.P.sg.addInst('ringlink', d, new THREE.Matrix4(), 'ring', { dynamic: true }); this.dyn['ring' + i] = [o]; o.userData.far = 1e9; });
  }
  effects(b, B) {
    const { P } = this, { sg, G } = P, R = rng(77), I = new THREE.Matrix4(), inst = (n, a) => { if (a.length) sg.addInst(n, new Float32Array(a.flat()), I, 'cloth', { dynamic: true }); };
    inst('flagC', b.flags.map(f => flagInst(f, f, R)));
    const hang = (f, w, h, c, kd, X, Z) => [X[0] * w, 0, Z[0], f[0], 0, h, 0, f[1], X[1] * w, 0, Z[1], f[2], c[0] * .5, c[1] * .5, c[2] * .5, kd + R.r(.02, .95)];
    inst('hangC', [...b.banners.map(f => hang(f, f[5], f[6], FLAG[(f[7] ?? 0) % 4], 1, [f[4], -f[3]], [f[3], f[4]])), ...b.cloth.map(f => hang(f, f[5], f[6], [f[7] * .72, f[8] * .72, f[9] * .72], 2, [f[3], f[4]], [-f[4], f[3]])), ...b.sig.map(f => hang(f, f[5], f[6], f.slice(7, 10), 3, [f[3], f[4]], [-f[4], f[3]]))]);
    for (let k = 0; k < 6; k++) { const l = b.float.filter(f => f[4] === k); if (l.length && (sg.protos['float' + k] || sg.protos['float' + k + '~'])) sg.addInst('float' + k, new Float32Array(l.map(f => [...chain(T(f[0], f[1], f[2]), RY(R() * 6), RZ(R.r(-.8, .8)), S(f[3])), .5, .5, .5, R()]).flat()), I, 'float', { dynamic: true }); }
    // 飞鸟：主殿两群、下城钟楼一群、云海上一群；钟塔岛一群栖在檐上，闻钟而起
    const L = [], c = p => xf(MAIN, p), flock = (n, ctr, r, w, o) => { for (let i = 0; i < n; i++) { const s = R(), v = o.vee ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) : 0; L.push([[...ctr, r], [0, o.ph + (o.vee ? -Math.abs(v) * o.vee : R.r(-o.sp, o.sp)), w, s], [o.h, o.vee ? v * o.vee * .8 : R.r(-.13, .13), o.vee ? 0 : R.r(-o.dy, o.dy), o.e ?? 1], [o.fs, o.sc * R.r(.92, 1.08), o.dk ?? 0, 0]]); } };
    flock(24, c([0, 112, -26]), 66, .150, { ph: 0, sp: .34, h: 13, dy: 7, fs: .13, sc: 1.45 }); flock(14, c([6, 176, -26]), 36, -.215, { ph: 2, sp: .42, h: 11, dy: 6, fs: .41, sc: 1.25 }); flock(13, c([BELL.x, 80, BELL.z]), 30, .25, { ph: 1, sp: .45, h: 7, dy: 4, fs: .67, sc: 1.1, dk: .85 }); flock(13, [-20, 4, 60], 292, .030, { ph: 5.6, sp: 0, h: 22, dy: 0, fs: .29, sc: 1.75, vee: .021, dk: .55 });
    if (B.clockIsle) { const m = SAT.clock.m, ctr = xf(m, [CLOCK.x, 33, CLOCK.z]), pc = []; const ring = (h, y, n) => { for (let i = 0; i < n; i++) { const u = (i + R.r(.2, .8)) / n * 4, s = Math.floor(u), f = (u - s) * 2 - 1, q = [[f, 1], [1, -f], [-f, -1], [-1, f]][s]; pc.push([CLOCK.x + q[0] * h, y, CLOCK.z + q[1] * h]); } }; ring(5.78, 37.36, 17); ring(6.1, 26.92, 11); for (let i = 0; i < 5; i++) pc.push([-3 + i * 1.5, 8.78, -16.4]); for (const q of pc) L.push([[...ctr, 33], [1, 0, R() > .25 ? 1 : -1, R()], [...xf(m, q), 0], [.5, 1.15 * R.r(.9, 1.1), R() > .5 ? .8 : .1, 0]]); }
    this.birds = FX.birds(sg, G, L, this.u);
    // 缆绳
    const RP = this.ropes = new FX.Ropes(sg, G, 24), hx = q => new V3(...xf(SAT.harbor.m, q)); this.moor = []; this.rIdx = 0; for (const [A, C2, r, s] of b.ropes) RP.set(this.rIdx++, new V3(...A), new V3(...C2), r, s);
    if (B.airship) { const px = HARBOR.pier.x + HARBOR.pier.w / 2 - .35, z0 = HARBOR.pier.z0 + 1.5; for (const [a, q] of [[[-4.2, -6.4, -15], [px, 1, z0 + 6.6]], [[-4.0, -6.9, 3], [px, 1, z0 + 19.8]], [[-3.2, -6.2, 16], [px, 1, z0 + 33]], [[2, -5.2, -21], [37.5, .5, 33.5]], [[-2, -5.2, -21], [24.4, .5, 36.4]], [[-.4, -4.2, 22], [px, .9, z0 + 39.6]]]) this.moor.push({ i: this.rIdx++, a, b: hx(q), L: 0 }); }
    this.hook = B.craneLoad ? [this.rIdx++, this.rIdx++] : null;
    // 半透明：水晶球、光晕、水雾、炊烟、虹、水滴
    if (this.orb) { this.u.uBall.value.set(this.orb[0], this.orb[1] + .3, this.orb[2], BALL_R); FX.crystalBall(P.fx, G, this.u); }
    this.halo = FX.halos(P.fx, G, 3); const pf = [], bw = [], wl = xf(SAT.wheel.m, [12.4, 60, -45]);
    for (const [x, y, z, s] of b.smoke) for (let i = 0; i < 12; i++) pf.push([[x, y, z, i / 12 / 7.13 + R() * .004], [R.r(-.15, .15), 1.45, R.r(-.15, .15), 7.5], [.34, 2.3 + 1.0 * s, .30 * Math.min(s, 1.2), 0]]);
    if (B.rimFalls) for (const f of FALLS) { const a = f.a, q = (r, y, x = 0) => xf(MAIN, [Math.sin(a) * r + Math.cos(a) * x, y, Math.cos(a) * r - Math.sin(a) * x]), r0 = Rw(a) + 17, d = dir(MAIN, [Math.sin(a), 0, Math.cos(a)]), k = f.big; for (let i = 0; i < 15; i++) { const e = q(r0 + R.r(-6, 9), R.r(-236, -196), R.r(-1, 1) * f.w * 1.1); pf.push([[...e, i / 15 / 7.13 + R() * .004], [d[0] * 3, 3.4, d[2] * 3, 13], [11 * k + 3, 30 * k + 9, .42, 1]]); } for (let i = 0; i < 9; i++) { const y = R.r(-190, -60), e = q(Rw(a) + 6 + 9 * Math.sqrt(-y / 250), y, R.r(-1, 1) * f.w * .5); pf.push([[...e, i / 9 / 7.13 + R() * .004], [d[0] * 1.5, -5, d[2] * 1.5, 8], [3 + 3 * k, 9 + 9 * k, .15, 1]]); } bw.push([[...q(r0 + 4, -140), .5 + .5 * k], [64, 112, 0, 0]]); }
    if (B.wheelIsle) for (let i = 0; i < 12; i++) pf.push([[wl[0] + R.r(-3, 3), 60 - R.r(66, 100), wl[2] + R.r(-3, 3), i / 12 / 7.13], [0, 1, 0, 10], [4, 15, .26, 1]]);
    if (pf.length) FX.puffs(P.fx, G, pf, this.u); if (bw.length) FX.bows(P.fx, G, bw, this.u);
    if (B.waterWheel) { const l = []; for (let i = 0; i < 300; i++) { const k = R(), a = k < .62 ? R.r(98, 206) : k < .9 ? R.r(48, 98) : R.r(206, 246); l.push([R(), a * DEG, (R() > .5 ? 1 : -1) * R.r(.2, 1.05), 0]); } FX.drips(P.fx, G, l, this.u, M4(mulM(SAT.wheel.m, T(WHEEL.x, WHEEL.y, WHEEL.z)))); }
    const pl = G.uPL.value, pc = G.uPC.value, on = (i, p, r, cc) => { pl[i].set(...p, r); pc[i].set(...cc); }; if (this.has('cathFront')) on(0, xf(this.frames.cath, [0, 9, 56]), 46, [5.2, 3.3, 1.5]);
    if (this.orb) on(1, [this.orb[0], this.orb[1], this.orb[2]], 62, [2.6, 2.9, 3.3]); on(2, xf(MAIN, [0, -236, 6]), 95, [.8, 1.9, 4.2]); b.fire.slice(0, 2).forEach((p, i) => on(3 + i, p, 11, [5.5, 2.3, .6])); if (B.lightIsle) on(5, xf(SAT.light.m, [LANTERN.x, LANTERN.y, LANTERN.z]), 16, [3.2, 2.4, 1.2]); if (B.oldGate) on(6, xf(MAIN, [Math.sin(27 * DEG) * 134, -110, Math.cos(27 * DEG) * 134]), 34, [.9, 2.2, 4.4]); if (B.mainGate) on(7, xf(MAIN, [0, 9.5, 189]), 24, [2.6, 1.7, .8]); this.base = pc.map(q => q.clone());
  }
  /** 灯塔光束当前的水平朝向（世界方位角） */
  beamAngle(t) { return -TAU * t / 27 + (this.beam0 ?? 2.2); }
  /** 更新到时刻 t；ev 为各事件已开始的秒数（未发生为 -1） */
  update(t, ev = {}) {
    const { P, u } = this, G = P.G, bell = ev.bell ?? -1, crane = ev.crane ?? -1, gust = ev.gust ?? -1; this.t = t; G.uTime.value = t; u.uBurst.value = bell >= 2.4 ? bell - 2.4 : -1;
    const v1 = 13.5 * t / 5200, v2 = 2.3 * 17 * t / 5200; G.uGoboOff.value.set(-WIND[0] * v1 + this.gobo[0], -WIND[1] * v1 + this.gobo[1], -WIND[0] * v2, -WIND[1] * v2); if (ev.sweep !== undefined) G.uSweep.value.set(WIND[0], WIND[1], ev.sweep, 230); else G.uSweep.value.w = 0;
    if (gust >= 0 && gust < 16) G.uGust.value.set(WIND[0], WIND[1], -560 + gust * 86, smooth(0, .6, gust) * (1 - smooth(13, 16, gust))); else G.uGust.value.w = 0;
    const br = 1 + .15 * Math.sin(t * .85) + .07 * Math.sin(t * 2.05 + 1); G.uPulse.value = br; const pc = G.uPC.value, fl = 1 + .16 * Math.sin(t * 11.3) + .12 * Math.sin(t * 17.9 + 2) + .1 * Math.sin(t * 7.1), B0 = this.base; if (B0) { pc[1].copy(B0[1]).multiplyScalar(br); pc[2].copy(B0[2]).multiplyScalar(br); pc[3].copy(B0[3]).multiplyScalar(fl); pc[4].copy(B0[4]).multiplyScalar(2 - fl); pc[6].copy(B0[6]).multiplyScalar(br); pc[0].copy(B0[0]).multiplyScalar(1 + .05 * Math.sin(t * 5.1) + .04 * Math.sin(t * 8.3)); }
    // 云隙光柱：各自缓慢漂移、此起彼伏
    SHAFTS.forEach((s, i) => { const T0 = 64 + i * 7, q = t / T0 + s[4], k = q - Math.floor(q), w = smooth(0, .24, k) * (1 - smooth(.76, 1, k)), d = (k - .5) * 150; G.uShafts.value[i].set(s[0] + WIND[0] * d, s[1] + WIND[1] * d, s[2], s[3] * (.18 + .82 * w)); });
    // 水晶球四周的链环
    if (this.orb) RINGS.forEach((q, i) => { const c = this.orb, m = chain(T(c[0], c[1] + .3, c[2]), RY(q.ps + q.pr * t), RZ((q.tilt + 7 * Math.sin(t * .11 + i * 1.7)) * DEG), RY(q.w * t)); this.set('ring' + i, m); u.uRg.value[i].set(m[1], m[5], m[9], q.r); u.uRz.value[i].set(m[2], m[6], m[10], linkN(q.r)); });
    // 岛屿与飞艇
    ISLETS.forEach((s, i) => this.set('islet' + i, chain(T(s.p[0], s.p[1] + 1.7 * Math.sin(t * .19 + i * 2.1) + .5 * Math.sin(t * .43 + i), s.p[2]), RY(.30 * Math.sin(t * .021 + i * 1.3) + .05 * t * (i % 2 ? .1 : -.1)), RX(.012 * Math.sin(t * .23 + i)), RZ(.012 * Math.sin(t * .19 + i * 3)))));
    const H = SAT.harbor.m, gk = gust >= 0 ? smooth(1.5, 4.5, gust) * (1 - smooth(7, 13, gust)) : 0, sh = HARBOR.ship, pz = sh.z - 28.3; const A = chain(H, T(sh.x + .10 * Math.sin(t * .31), sh.y + .16 * Math.sin(t * .47 + .5), pz), RY(.021 * Math.sin(t * .213) + .012 * Math.sin(t * .371 + 1.3) + .018 * gk), RX(.0085 * Math.sin(t * .29 + .6) + .005 * Math.sin(t * .53)), RZ(.020 * Math.sin(t * .337 + 2) + .009 * Math.sin(t * .61) + .02 * gk), T(0, 0, 28.3)); this.set('airship', A);
    PROPS.forEach((p, i) => this.set('prop' + i, chain(A, T(p[0], p[1], p[2] - 1.62), RZ((i % 2 ? 1 : -1) * t * (1.1 + .13 * i) + i))));
    for (const m of this.moor || []) { const a = new V3(...xf(A, m.a)), d = a.distanceTo(m.b); if (!m.L) { const r = chain(H, T(sh.x, sh.y, sh.z)); m.L = new V3(...xf(r, m.a)).distanceTo(m.b) * 1.006; } this.ropes.set(m.i, a, m.b, .055, Math.sqrt(Math.max(0, m.L * m.L - d * d) * .375) + .05); }
    // 起重机：把货箱放到崖壁下层货台，再吊回
    if (this.hook) { const tip = HARBOR.crane.tip, L0 = 8.6, L1 = tip[1] - LOWER.y - 3.02, k = crane < 0 ? 0 : crane < 10 ? ease(crane / 10) : crane < 13 ? 1 : 1 - ease((crane - 13) / 11), len = lerp(L0, L1, k), sw = .022 * (1 - .8 * smooth(.9, 1, k)), sx = Math.sin(t * .83) * sw * len, sz = Math.sin(t * .67 + 1) * sw * len, h = [tip[0] + sx, tip[1] - len, tip[2] + sz]; this.set('load', chain(H, T(...h), RY(.35 * Math.sin(t * .21) * (1 - k * .8) + .16))); for (const s of [0, 1]) { const o = s ? .3 : -.3; this.ropes.set(this.hook[s], new V3(...xf(H, [tip[0] + o * .9, tip[1] - .1, tip[2] - o * .2])), new V3(...xf(H, [h[0], h[1] + .45, h[2]])), .038, 0); } }
    // 钟塔：钟、钟舌、指针、风向标
    const C = SAT.clock.m; { const am = bell < 0 ? 0 : (bell < 17 ? smooth(0, 5, bell) : Math.exp(-(bell - 17) * .45)) * 38 * DEG * (bell > 30 ? 0 : 1), w = TAU / 3.1, th = q => am * Math.sin(w * Math.max(0, bell - q)); const a = th(0), m = chain(C, T(CLOCK.x, CLOCK.bellY, CLOCK.z)); this.set('bell', mulM(m, RX(a))); this.set('clap', mulM(m, RX(clamp(th(.62) * 1.12, a - 19 * DEG, a + 19 * DEG)))); const mn = (38.2 + t / 60) / 60, hr = (4 + mn) / 12; for (let i = 0; i < 4; i++) { const f = chain(C, T(CLOCK.x, 21.95, CLOCK.z), RY(i * PI / 2), T(0, 0, 5.42)); this.set('hm' + i, mulM(f, RZ(-TAU * mn))); this.set('hh' + i, mulM(f, RZ(-TAU * hr))); } const vp = xf(C, [CLOCK.x, CLOCK.vaneY + 2.1, CLOCK.z]); this.set('vane', chain(T(...vp), RY(Math.atan2(WIND[1], -WIND[0]) + .22 * Math.sin(t * .37) + .10 * Math.sin(t * .93 + 1) - .2 * gk))); }
    this.set('wheel', chain(SAT.wheel.m, T(WHEEL.x, WHEEL.y, WHEEL.z), RZ(-.30 * t))); this.set('stone', chain(SAT.ruins.m, T(...HOIST), RY(.2 * Math.sin(t * .17)), RX(.030 * Math.sin(t * .92)), RZ(.024 * Math.sin(t * .77 + 1))));
    // 灯塔
    const lp = xf(SAT.light.m, [LANTERN.x, LANTERN.y, LANTERN.z]), ba = this.beamAngle(t), pit = -15 * DEG, bd = [Math.sin(ba) * Math.cos(pit), Math.sin(pit), Math.cos(ba) * Math.cos(pit)], cam = G.uCam.value; if (this.has?.('lightIsle')) { G.uBeamP.value.set(...lp, 1); G.uBeamD.value.set(...bd, .048); } else G.uBeamP.value.w = 0;
    if (this.halo) { const d = new V3(cam.x - lp[0], cam.y - lp[1], cam.z - lp[2]).normalize(), f = Math.pow(Math.max(0, d.x * bd[0] + d.y * bd[1] * .4 + d.z * bd[2]), 14); if (this.has('lightIsle')) this.halo.set(1, { x: lp[0], y: lp[1], z: lp[2] }, 8 + 16 * f, [1.5 + 7 * f, 1.15 + 5.4 * f, .62 + 3 * f], .8); if (this.orb) this.halo.set(0, { x: this.orb[0], y: this.orb[1] + .3, z: this.orb[2] }, 21, [.62 * br, .56 * br, .42 * br], .5); const q = xf(MAIN, [0, -226, 0]); if (this.has('crystals')) this.halo.set(2, { x: q[0], y: q[1], z: q[2] }, 74, [.10 * br, .24 * br, .46 * br], 0); }
  }
}
function flagInst(p, f, R) { const [, , , ln, hg, ci] = f, c = FLAG[(ci ?? 0) % 4]; return [ln, 0, 0, p[0], 0, hg, 0, p[1], 0, 0, ln, p[2], c[0] * .5, c[1] * .5, c[2] * .5, R.r(.02, .95)]; }
