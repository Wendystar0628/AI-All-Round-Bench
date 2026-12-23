// 导演：给定滚动位置 S、作品时刻 T 与观众的操作，摆好整幅画面。除弹簧外没有任何累积状态。
import * as THREE from '../vendor/three.module.js';
import { U } from './core/stage.js';
import { boxShared } from './core/boxes.js';
import { START, TOTAL } from './copy.js';
import { cameraTrack, track, clamp, lerp, seg, sm, smooth, env } from './core/track.js';
import { Ground } from './world/ground.js';
import { Package, bakeLayout, dieRects, PKG, DIE_TOP } from './world/package.js';
import { Title, TITLE, titlePlacement } from './world/title.js';
import { SeamThreads } from './world/seam.js';
import { City } from './world/city.js';
import { Crowd, UNIT0, PL } from './world/crowd.js';
import { Loom, LS, LOOM_Y, X, toW } from './world/loom.js';
import { Precision } from './world/precision.js';
import { Server, XC, ZC, GY, RK, TRAYS } from './world/server.js';
import { Hall, HOME, RS, toDie, toRack } from './world/hall.js';
import { DIE, HBM, hbmSites } from './world/layout.js';

const A = START; const v4 = new THREE.Vector4(), v3 = new THREE.Vector3(), D2R = Math.PI / 180;
const p = A.pou, f = A.feng, c = A.cheng, z = A.zhong, y0 = A.si, n0 = A.yan, l0 = A.lian, h0 = A.he;
export const SWAP = y0 + 3.06; // 丝线画面交给版画的那一刻
const TRAY0 = TRAYS[21]; // 自己会拉出来的那一层
const LK = (s, x, y, zz, d, o = {}) => { const w = toW(x, y, zz); return { s, x: w[0], y: w[1], z: w[2], d: d * LS, ...o }; };

const HK = (s, x, y, zz, d, o) => { const w = toRack(x, y, zz); return { s, x: w[0], y: w[1], z: w[2], d: d / RS, ...o }; };
export const HALL = h0 + .06; // 从这里起，机柜站到晶粒上

export class Director {
  constructor(stage) {
    this.stage = stage; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(22, 16 / 9, 1, 1000); this.camTmp = this.cam.clone();
    this.layoutRT = bakeLayout(stage.r, dieRects()); this.ground = new Ground(); this.pkg = new Package(true); this.title = new Title(); this.seam = new SeamThreads(); this.city = new City(); this.crowd = new Crowd(); this.loom = new Loom(); this.prec = new Precision(stage); this.server = new Server(); this.hall = new Hall();
    this.scene.add(this.ground, this.pkg, this.title, this.seam, this.city, this.crowd, this.loom, this.server, this.hall); this.shC = new THREE.Vector3(); this.tracks();
  }

  tracks() {
    const u0 = UNIT0; const OPEN = { x: 0, y: 0, z: 3, d: 384, az: 0, el: 52, fov: 22, roll: 0, sx: 0, sy: 0 }; this.OPEN = OPEN;
    this.camA = cameraTrack([
      { s: 0, ...OPEN },
      { s: .25, d: 379, el: 51 },
      { s: p + .10, y: 6, z: 0, d: 330, az: 26, el: 34, sx: .14 },
      { s: p + .95, y: 23, d: 372, az: 40, el: 19, sx: .26 },
      { s: p + 1.45, y: 24, d: 360, az: 50, el: 20, sx: .26 },
      { s: p + 1.95, x: -4, y: 2, z: 4, d: 205, az: 57, el: 20, sx: .16 },
      { s: p + 2.40, x: -7, y: 1.6, z: 12, d: 92, az: 66, el: 11, sx: .10 },
      { s: p + 2.72, x: -5, y: 1.8, z: 9, d: 62, az: 58, el: 13, sx: .04 },
      { s: f + .28, x: 0, y: 3.1, z: 6, d: 30, az: 14, el: 26, sx: 0, fov: 30 },
      { s: f + .66, x: 0, y: 3.15, z: 4.4, d: 15.5, az: 4, el: 19, fov: 34 },
      { s: f + 1.05, x: 0, y: 3.2, z: .4, d: 18, az: 0, el: 60, fov: 30 },
      { s: f + 1.40, x: 0, y: 3.2, z: 0, d: 18.6, az: 0, el: 66, fov: 30 },
      { s: f + 1.95, x: 0, y: 3.2, z: 0, d: 74, az: 0, el: 84, fov: 27, sx: .05 },
      { s: c + .36, x: 0, y: 3, z: 0, d: 158, az: 0, el: 89.6, fov: 24, sx: .13 },
      { s: c + 1.02, d: 150, az: 0, el: 89.6, sx: .13 },
      { s: c + 1.52, x: 5, y: 4, z: 1, d: 74, az: -20, el: 44, fov: 30, sx: .10 },
      { s: c + 2.02, x: 5.5, y: 4.0, z: 3, d: 27, az: -34, el: 17, fov: 38, sx: .06 },
      { s: c + 2.45, x: 1.5, y: 4.2, z: .5, d: 21, az: -78, el: 13, fov: 42, sx: 0 },
      { s: c + 2.95, x: -1, y: 3.6, z: 0, d: 58, az: -58, el: 34, fov: 32 },
      { s: z + .05, x: 7, y: 3.8, z: 5, d: 40, az: -40, el: 60, fov: 30 },
      { s: z + .50, x: u0.x, y: 3.8, z: u0.z, d: 5.2, az: -16, el: 80 },
      { s: z + .84, d: 1.05, az: -4, el: 70 },
      { s: z + .96, d: 1.0, az: 0, el: 66 },
      { s: z + 1.34, x: 0, y: 9, z: 0, d: 108, az: 30, el: 30, fov: 28, sx: -.06 },
      { s: z + 1.78, x: 0, y: 4, z: 0, d: 98, az: 14, el: 44, sx: -.18 },
      { s: z + 2.16, x: 0, y: 3, z: 0, d: 88, az: 8, el: 54, sx: -.18 },
      LK(z + 2.52, 0, 0, 0, 330, { az: 0, el: 60, fov: 30, sx: 0 }),
      LK(y0 + .10, 0, 0, 4, 190, { az: -10, el: 48, sx: .10 }),
      LK(y0 + .42, 2, 2, -22, 96, { az: -36, el: 23, sx: .30 }),
      LK(y0 + .84, 2, 2, 20, 92, { az: 22, el: 20, sx: .30 }),
      LK(y0 + 1.16, 10, 0, 20, 170, { az: 14, el: 46, sx: .22 }),
      LK(y0 + 1.56, 185, 0, 0, 318, { az: 0, el: 89.6, sx: 0, sy: .05 }),
      LK(y0 + 1.92, 192, 0, 0, 318, { az: 0, el: 89.6 }),
      LK(y0 + 2.22, 372, 6, 0, 178, { az: -52, el: 25 }),
      LK(y0 + 2.52, 560, 4, 0, 190, { az: -34, el: 33 }),
      LK(y0 + 2.94, 718, 0, 0, 239.6, { az: 0, el: 89.6, sy: 0 }),
      { s: TOTAL, d: 239.6 * LS },
    ]);
    // 严、连：实物回到开场的样子，镜头从开场的机位出发
    this.camH = cameraTrack([
      { s: 0, ...OPEN }, { s: n0 + .12, ...OPEN },
      { s: n0 + .66, x: 0, y: 2, z: 1, d: 262, az: -14, el: 47, sx: -.25 },
      { s: n0 + 1.9, d: 226, az: -27, el: 41, sx: -.27 },
      { s: l0 + .05, d: 262, az: -34, el: 38, sx: -.12 },
      { s: l0 + .56, x: 130, y: 20, z: -50, d: 1330, az: -32, el: 42, sx: .20 },
      { s: l0 + 1.0, x: XC, y: 50, z: ZC, d: 1240, az: -12, el: 38, sx: .18 },
      { s: l0 + 1.36, x: XC, y: 60, z: -140, d: 1420, az: 14, el: 33, sx: .10 },
      { s: l0 + 1.84, x: XC, y: 1030, z: -1000, d: 6500, az: 25, el: 9, sx: 0 },
      { s: l0 + 2.14, x: XC, y: 1060, z: -1400, d: 6900, az: 66, el: 9 },
      { s: l0 + 2.50, x: XC, y: 1150, z: RK.zf + 100, d: 4700, az: 143, el: 15 },
      { s: l0 + 2.84, x: XC, y: TRAY0.y - 40, z: RK.zf - 190, d: 1450, az: 157, el: 47, sx: .04 },
      { s: l0 + 3.16, x: XC, y: 1150, z: RK.zf, d: 3300, az: 170, el: 22, sx: 0 },
      { s: h0 + .06, x: XC, y: 1000, z: RK.zc, d: 6800, az: 178, el: 13 },
      HK(h0 + .40, HOME.x - 1.2, DIE_TOP + .5, HOME.z - 1.6, 13, { az: 198, el: 27 }),
      HK(h0 + .78, 3, DIE_TOP, 2.4, 42, { az: 222, el: 41 }),
      HK(h0 + 1.14, 0, DIE_TOP - 1, 0, 128, { az: 270, el: 76 }),
      HK(h0 + 1.50, 0, 1, 0, 236, { az: 324, el: 68 }),
      HK(TOTAL - .04, 0, 0, 3, 366, { az: 360, el: 52 }),
    ]);
    this.seamH = track([[l0 - .1, 0], [l0 + .50, XC], [TOTAL, XC]]); this.seamC = track([[HALL, HOME.x], [h0 + .16, HOME.x], [h0 + .62, -30], [h0 + 1.0, -150], [h0 + 1.24, -150], [h0 + 1.90, 170], [TOTAL, 170]]); this.hallUp = track([[HALL, 0], [h0 + .66, 1], [h0 + .84, 1], [h0 + 1.12, 0], [TOTAL, 0]]); this.build = track([[l0 - .04, 0], [l0 + .56, 1], [TOTAL, 1]]); this.sink = track([[l0 + .40, 0], [l0 + .86, 1], [TOTAL, 1]]); this.linkA = track([[l0 + .34, 0], [l0 + .84, 1], [TOTAL, 1]]);
    this.task = { a: track([[l0 + .70, 0], [l0 + .88, 1], [TOTAL, 1]]), d: track([[l0 + .92, 0], [l0 + 1.10, 1], [l0 + 1.20, 1], [l0 + 1.38, 0], [TOTAL, 0]]), g: track([[l0 + .84, 0], [l0 + .92, 1], [l0 + 1.38, 1], [l0 + 1.46, 0], [TOTAL, 0]]), ink: track([[l0 + 1.10, 0], [l0 + 1.24, 1], [TOTAL, 1]]) };
    this.trunkA = track([[l0 + 1.24, 0], [l0 + 1.84, 1], [TOTAL, 1]]); this.rackTop = track([[l0 + 1.30, GY - 10], [l0 + 1.86, GY + 2300], [TOTAL, GY + 2300]]); this.flowW = track([[l0 + 1.72, 0], [l0 + 2.0, 1], [TOTAL, 1]]); this.pull0 = track([[l0 + 2.34, 0], [l0 + 2.76, 1], [l0 + 3.02, 1], [l0 + 3.34, 0], [TOTAL, 0]]);
    this.envR = track([[l0, Math.log(95)], [l0 + .56, Math.log(620)], [l0 + 1.4, Math.log(700)], [l0 + 1.9, Math.log(3300)], [TOTAL, Math.log(3300)]]);
    // 缝（昼夜分界面）的 x 位置
    this.seamA = track([[0, 0], [.35, 0], [p + .55, 150], [p + 1.55, 150], [p + 1.72, 46], [p + 2.30, -7], [p + 2.74, -7], [f + .22, 0], [f + 1.50, 0], [c + .10, -150], [TOTAL, -150]]);
    this.explode = track([[A.xin + .95, 0], [p + .78, 1], [p + 1.38, 1], [p + 1.80, 0]]);
    this.gap = track([[f - .1, .5], [f + .50, 1.5], [f + 1.02, 4.6], [f + 1.42, 4.6], [f + 1.86, .5]]);
    this.supR = track([[c + .42, 0], [c + 1.05, 1], [TOTAL, 1]]); this.supL = track([[c + 2.30, 0], [c + 2.80, 1], [TOTAL, 1]]);
    this.rise = track([[c + .95, 0], [c + 1.75, 1], [z - .42, 1], [z + .12, 0], [TOTAL, 0]]);
    this.fly = track([[z + 1.12, 0], [z + 1.88, 1], [TOTAL, 1]]);
    this.fell = track([[y0 + .16, -1], [y0 + 1.12, 128.6], [TOTAL, 128.6]]);
    this.front = track([[y0 + 1.10, 33], [y0 + 1.50, 300], [y0 + 1.96, 318], [y0 + 2.50, 606], [y0 + 2.98, 872], [TOTAL, 872]]);
  }

  setCam(cam, k, W, H) {
    const asp = W / H, fit = Math.max(1, (16 / 9) / asp); const d = k.d * fit, el = k.el * D2R, az = k.az * D2R; const ce = Math.cos(el);
    cam.fov = k.fov; cam.aspect = asp; cam.near = Math.max(d * .02, 1e-5); cam.far = d * 14 + (k.far || 0);
    cam.position.set(k.x + d * Math.sin(az) * ce, k.y + d * Math.sin(el), k.z + d * Math.cos(az) * ce); cam.up.set(0, 1, 0); if (k.el > 80) { const t = seg(k.el, 80, 89); cam.up.set(-Math.sin(az) * t, 1 - t * .999, -Math.cos(az) * t).normalize(); }
    cam.lookAt(k.x, k.y, k.z); if (k.roll) cam.rotateZ(k.roll * D2R);
    cam.updateProjectionMatrix(); const e = cam.projectionMatrix.elements; e[8] -= k.sx; e[9] -= k.sy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(); return cam;
  }
  project(x, y, zz, W, H, cam = this.cam) { v4.set(x, y, zz, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return { x: (v4.x / v4.w * .5 + .5) * W, y: (.5 - v4.y / v4.w * .5) * H, w: v4.w }; }
  /** 屏幕一点落到水平面 y 上的世界坐标 */
  pick(px, py, y, W, H) { const o = this.cam.position; v3.set(px / W * 2 - 1, 1 - py / H * 2, .5).unproject(this.cam).sub(o).normalize(); const t = (y - o.y) / v3.y; return t > 0 ? { x: o.x + v3.x * t, z: o.z + v3.z * t, t } : null; }
  /** 缝在屏幕某一高度处的位置：手柄始终骑在缝上 */
  seamAt(yf, y, W, H) { const q = this.pick(W * .5, H * yf, y, W, H); let zz = q ? q.z : this.k.z; for (let i = 0; i < 10; i++) { const a = this.project(this.seamX, y, zz, W, H), e = a.y - H * yf, g = (this.project(this.seamX, y, zz + this.k.d * .001, W, H).y - a.y) / (this.k.d * .001); if (Math.abs(e) < .3 || !g) break; zz -= clamp(e / g, -this.k.d * .4, this.k.d * .4); } return this.project(this.seamX, y, zz, W, H); }
  vp(k, W, H) { this.setCam(this.camTmp, k, W, H); return new THREE.Matrix4().multiplyMatrices(this.camTmp.projectionMatrix, this.camTmp.matrixWorldInverse); }

  /** 按窗口大小准备一次的投影：几处「字」都由主视角投出 */
  keys(W, H) {
    if (this.kw === W && this.kh === H) return; this.kw = W; this.kh = H; const a = W / H, M = THREE.Matrix4;
    { const m = this.vp(this.camA(f + 1.22), W, H), s = 2; m.premultiply(new M().makeTranslation(0, -.06, 0)).premultiply(new M().makeScale(a * s, s, 1)); this.seam.uni.uKeyVP.value.copy(m); }
    { const m = this.vp(this.camA(z + 2.02), W, H), o = v4.set(0, PL.y, .6, 1).applyMatrix4(m), s = 1.62; m.premultiply(new M().makeTranslation(-o.x / o.w, -o.y / o.w, 0)).premultiply(new M().makeScale(a * s * .80, s, 1)); this.crowd.uni.uKeyF.value.copy(m); }
    this.loom.uni.uPicVP.value.copy(this.vp(this.camA(y0 + 3.0), W, H)); this.setCam(this.camTmp, this.OPEN, W, H); const t = PKG.y0 + .36, r = PKG.ring; const Q = [[-42, -40, 42, 40, 4, 255], [-42 + r, -40 + r, 42 - r, 40 - r, 4, 0]]; for (const h of hbmSites()) Q.push([h.x - 5.2, h.z - 4.8, h.x + 5.2, h.z + 4.8, 3.6, 150]); for (const s of [-1, 1]) for (const e of [-1, 1]) for (const q of [0, 1]) { const x0 = s * (.7 + q * 12.6), x1 = s * (12.6 + q * 12.6); Q.push([Math.min(x0, x1), Math.min(e * 1.6, e * 15.6), Math.max(x0, x1), Math.max(e * 1.6, e * 15.6), 3.6, 235]); }
    this.loom.uni.uPic.value = this.prec.mask((x, y, zz) => this.project(x, y, zz, W, H, this.camTmp), { gw: TITLE.gw, gd: TITLE.gd, y: t, list: titlePlacement(), quads: Q }, W, H);
  }

  frame(S, T, user, W, H) {
    const ui = this.ui = { copy: {}, seam: { vis: 0, x: 0, y: 0, val: .5 }, lift: { vis: 0, x: 0, y: 0, val: 0 }, spot: { vis: 0 }, hint: 0, cutGlyph: 0, yanLevel: 0 };
    U.uTime.value = T; this.keys(W, H); this.prec.size(); this.S = S;
    this.withPrec = S >= SWAP && S < n0 + 2.34; const hero = S >= SWAP;
    if (hero) this.world(0, S, T, user, W, H, ui, true); else this.world(S, S, T, user, W, H, ui, false);
    if (this.withPrec) this.precAt(S, user, W, H, ui);
    return ui;
  }

  /** 镜头姿态（含观众的旋转） */
  camera(S, user, hero) { const k = (hero ? this.camH : this.camA)(S); if (hero && S >= HALL) { const w = toDie(k.x, k.y, k.z); k.x = w[0]; k.y = w[1]; k.z = w[2]; k.d *= RS; } const rw = hero ? 1 : 1 - sm(S, p + 1.9, p + 2.3); k.az += user.yaw * rw; k.el = clamp(k.el + user.pitch * rw, 6, 89.6); return k; }

  /** Sv: 实物的状态取自哪一刻（严、连两章里实物回到开场），S: 真正的滚动位置 */
  world(Sv, S, T, user, W, H, ui, hero) {
    const st = this.stage, fx = st.fx; const k = this.k = this.camera(S, user, hero); this.setCam(this.cam, k, W, H); const viewW = this.viewW = 2 * k.d * Math.tan(k.fov * D2R / 2) * (W / H);
    // —— 缝 ——
    const hall = hero && S >= HALL; const w = this.seamX = hall ? this.seamC(S) + user.seams[8].v * viewW * .5 * (1 - sm(S, h0 + 1.7, TOTAL)) : hero ? this.seamH(S) + (S < l0 ? user.seams[0].v * (1 - sm(S, l0 - .3, l0)) : user.seamOffset(S)) * viewW * .5 : this.seamA(S) + user.seamOffset(S) * viewW * .5; U.uSeam.value.set(1, 0, 0, w); U.uGlobalNight.value = 0; U.uSeamGlow.value = 0;
    // —— 拆层 ——
    const e = this.e = hero ? 0 : clamp(this.explode(S) + user.liftOffset(S)); const L = (d, a) => smooth(seg(e, d, d + .62)) * a; const lift = { ball: -L(.30, 15), sub0: -L(.26, 10), sub1: -L(.22, 5), sub2: 0, ring: L(.12, 8), c4: L(.16, 5.4), inter: L(.12, 13), bridge: L(.10, 17), mb: L(.08, 21), hbm0: L(.06, 26), dieL: L(0, 52), dieR: L(0, 52) };
    for (let i = 0; i < 8; i++) lift['dram' + i] = L(.05, 29 + i * 2.5); this.pkg.lift(lift); this.pkg.netLift(lift); this.pkg.net.visible = e > .01;
    // —— 缝开合 ——
    const gap = Math.max(DIE.GAP, this.gap(Sv) + (hero ? 0 : user.gapOffset(S))); this.pkg.dieR.position.x = gap / 2; this.pkg.dieL.position.x = -gap / 2;
    const near = sm(Sv, f - .15, f + .25) * (1 - sm(Sv, f + 1.8, f + 2.1)); this.seam.visible = near > .001; const su = this.seam.uni; su.uGap.value = gap; su.uSlack.value = clamp(1.6 / gap - .25, 0, 1); su.uAll.value = near; su.uGlyph.value = env(Sv, f + .70, f + 1.05, f + 1.42, f + 1.62);
    // —— 剖切 ——
    const cutOn = Sv > p + 1.5 && Sv < f + .14; boxShared.uCut.value = cutOn ? 1 : 0; this.pkg.fan.material.uniforms.uEmisNight.value = cutOn ? .5 : .10;
    // —— 标题走线 ——
    this.title.grow = hero ? 1 - sm(S, n0 + .12, n0 + .62) : 1 - smooth(seg(S, .16, 1.18));
    // —— 夜城 ——
    const deep = Sv > y0 + .70, inCity = Sv > f + 2.02 && !deep; this.city.visible = inCity; this.pkg.visible = !deep; boxShared.uLoad.value = .8 * (1 - sm(Sv, f + 1.45, f + 1.95)); boxShared.uDieGlow.value = lerp(1, 2.6, sm(Sv, f + 1.45, f + 2.0));
    if (inCity) { const q = this.city.uni, r = this.rise(S); q.uSupply.value.set(this.supL(S), this.supR(S)); q.uRise.value = r; q.uPlan.value = 1 - sm(S, c + 1.0, c + 1.7); this.city.uLine.value = lerp(.55, .16, r); this.city.paint(user.sm); }
    this.crowdAt(Sv, deep, user); this.loomAt(Sv, T, user); const sv_ = hero && S > l0 - .05 && !hall; this.server.visible = sv_ || (hall && S < h0 + .74); if (this.server.visible) this.serverAt(S, user, hall); this.pkg.fan.visible = !sv_; this.hall.visible = hall && S < h0 + 1.2; if (hall) this.hallAt(S, k);
    // —— 地 ——
    const g = this.ground, gm = g.plane; gm.scale.set(k.d * 16, 1, k.d * 16); gm.position.set(k.x, deep ? LOOM_Y - 9 * LS : sv_ ? lerp(PKG.y0, GY, sm(S, l0 - .04, l0 + .30)) : PKG.y0 + lift.ball, k.z); g.u.uFog.value = k.d * 3.4; g.u.uSeamLine.value = 1; g.u.uSeamW.value = .16 * clamp(k.d / 390, .1, 1.5);
    if (deep) { g.u.uPool.value.set(k.x, k.z, 190 * LS, 1); g.u.uSpill.value.w = 0; g.u.uDim.value = lerp(.12, .62, sm(S, y0 + .70, y0 + 1.3)); }
    else if (hall) { g.u.uDim.value = 1; g.u.uPool.value.set(0, 0, 130, 1); g.u.uSpill.value.set(0, 0, 42, .30); g.u.uSeamLine.value = 1 - sm(S, h0 + 1.80, h0 + 1.95); } else { const big = sv_ ? Math.max(130, k.d * .42) : 130; g.u.uDim.value = 1; g.u.uPool.value.set(sv_ ? k.x : 0, sv_ ? k.z : 0, big, 1); g.u.uSpill.value.set(0, 0, 42, hero ? .34 * (1 - sm(S, l0, l0 + .3)) : .34 * (1 - sm(S, p + 1.3, p + 1.7)) + .2 * sm(S, f, f + .4)); }
    if (hall && S < h0 + .6) { const q = toDie(XC, 900, RK.zc); U.uEnvC.value.set(q[0], q[1], q[2], 3300 * RS); } else if (sv_) { const r = Math.exp(this.envR(S)), q = seg(r, 95, 620), q2 = seg(r, 700, 3300); U.uEnvC.value.set(XC * q, lerp(0, 900, q2), lerp(ZC * q, RK.zc, q2), r); } else U.uEnvC.value.set(0, e * 26, 0, lerp(95, 150, e)); U.uSoft.value = lerp(lerp(lerp(.82, .16, sm(Sv, f + .1, f + .9)), .9 - .70 * env(Sv, z + 2.25, z + 2.45, y0 + .3, y0 + .6), sm(Sv, f + 2.1, c + .4)), .30, smooth(clamp(e * 1.6)));
    // —— 光与后期 ——
    this.shC.set(0, 4 + e * 14, 0); if (hall && S < h0 + .5) { const q = toDie(XC, 1000, RK.zc); this.shC.set(...q); st.shadow(this.scene, this.shC, 1700 * RS, 4096, .008); } else if (hall && S < h0 + 1.2) U.uShPar.value.w = 0; else if (sv_) { const q = sm(S, l0 + 1.25, l0 + 1.5); this.shC.set(XC, lerp(20, 1000, q), lerp(ZC, RK.zc, q)); st.shadow(this.scene, this.shC, S < l0 + .12 ? 330 : lerp(430, 1700, q), 4096, lerp(.010, .008, q)); } else if (Sv < f + 2.02) st.shadow(this.scene, this.shC, lerp(78, 92, e), 4096, .018); else U.uShPar.value.w = 0;
    fx.focus = k.d; fx.dof = 46 * sm(Sv, p + 2.1, p + 2.6) * (1 - sm(Sv, f + .9, f + 1.3) * .75) * (1 - sm(Sv, f + 1.7, f + 2.2)) + 15 * env(Sv, c + 1.5, c + 2.0, c + 2.6, c + 3.0) + 22 * env(Sv, z + .5, z + .8, z + 1.0, z + 1.2) + 30 * env(Sv, z + 2.35, y0 + .3, y0 + 1.0, y0 + 1.4) + 16 * env(Sv, y0 + 1.95, y0 + 2.2, y0 + 2.5, y0 + 2.8);
    fx.aoR = k.d < 1 || (hall && k.d < 15) ? k.d * .008 : clamp(k.d * .008, .12, sv_ ? 40 : 3.2); fx.ao = deep ? .35 : .9; fx.bloom = .42; fx.bloomT = lerp(1.05, 1.5, clamp(e * 2)); fx.vig = .30; fx.mb = 0; const sa = env(Sv, y0 + .1, y0 + .4, y0 + 1.1, y0 + 1.35), sb = env(Sv, f + .6, f + 1.0, f + 1.42, f + 1.7), sc = env(Sv, y0 + 1.9, y0 + 2.1, y0 + 2.5, y0 + 2.75); fx.scrim = Math.max(sa * .86, sb * .72, sc * .8); fx.scr = sa > .001 ? [.10, .20, .20, .34] : sb > .001 ? [.5, .02, .62, .19] : [.16, .06, .26, .14];
    if (hall) { ui.copy.he = [h0 + .50, h0 + .84, h0 + 1.22, h0 + 1.46]; return; }
    if (hero) { if (sv_) { ui.copy.lian = [l0 + .40, l0 + .84, l0 + 1.22, l0 + 1.50]; ui.copy.lian2 = [l0 + 1.86, l0 + 2.10, l0 + 2.44, l0 + 2.66]; ui.hint = env(S, l0 + 2.3, l0 + 2.5, l0 + 3.1, l0 + 3.3); const pr = this.seamAt(.90, gm.position.y, W, H); ui.seam = { x: clamp(pr.x, 30, W - 30), y: pr.y, vis: env(S, l0 + .5, l0 + .8, l0 + 1.2, l0 + 1.5) + env(S, l0 + 1.8, l0 + 2.0, l0 + 3.2, l0 + 3.4), val: clamp(pr.x / W) }; } return; }
    // —— 文字与手柄 ——
    ui.copy = { xin: [-.6, -.1, .34, .80], pou: [p + .30, p + .80, p + 1.62, p + 1.95], feng: [f + .62, f + 1.05, f + 1.42, f + 1.70], cheng: [c + .30, c + .9, c + 1.9, c + 2.3], zhong: [z + 1.30, z + 1.65, z + 2.14, z + 2.36], si: [y0 + .14, y0 + .55, y0 + 1.08, y0 + 1.36], si2: [y0 + 1.60, y0 + 1.84, y0 + 2.46, y0 + 2.72] };
    ui.cutGlyph = smooth(seg(S, p + 1.0, p + 1.5));
    const sv = clamp(1 - sm(S, .5, .8) + sm(S, p + 1.62, p + 1.9) * (1 - sm(S, f - .05, f + .15))); if (sv > .01) { const pr = this.seamAt(S < 1 ? .915 : .86, gm.position.y, W, H); ui.seam = { x: clamp(pr.x, 30, W - 30), y: pr.y, vis: sv * (pr.x > 0 && pr.x < W ? 1 : .7), val: clamp(pr.x / W) }; }
    if (S < f) { const top = this.project(0, DIE_TOP + lift.dieR + 8, 0, W, H); ui.lift = { x: top.x, y: clamp(top.y - 46 * H / 1080, 100 * H / 1080, H - 90), vis: env(S, p + .02, p + .25, p + 1.5, p + 1.75), val: e }; }
    ui.hint = env(S, -1, -.5, .5, .8) + env(S, p + .3, p + .6, p + 1.5, p + 1.8) + env(S, f + .4, f + .7, f + 1.4, f + 1.7) + env(S, c + .8, c + 1.1, c + 2.8, c + 3.1) + env(S, z + 1.4, z + 1.7, z + 2.15, z + 2.35) + env(S, y0 + .3, y0 + .5, y0 + 2.5, y0 + 2.8);
    ui.spot.vis = env(S, c + .7, c + 1.0, c + 3.0, c + 3.2);
  }

  /** 众：单元、任务的碎片、层层金框 */
  crowdAt(S, deep, user) {
    const g = this.crowd, q = g.uni; g.visible = S > z - .3 && !deep; if (!g.visible) return; const fly = this.fly(S);
    q.uGrowU.value = sm(S, z - .12, z + .34); q.uCutS.value = sm(S, z + 1.02, z + 1.24); q.uFly.value = fly; q.uFlip.value = clamp((fly * 2.5 - 1) / 1.5 * 1.1, 0, 1.1); q.uGlyphF.value = sm(S, z + 1.76, z + 2.08); q.uWeave.value = sm(S, z + 2.3, z + 2.5); q.uLit.value = 1 - sm(S, y0 + .1, y0 + .62); q.uHide0.value = S > y0 - .02 ? 1 : 0;
    g.bits.visible = S > z + .9 && fly < 1; g.frMat.uniforms.uGrow.value = sm(S, z - .32, z + .62) * (1 - sm(S, z + .96, z + 1.16)); g.fr.visible = S < z + 1.2; if (user.flipDirty) { g.setFlips(user.flip); user.flipDirty = false; }
    const fl = (1 - .72 * sm(S, z + 1.0, z + 1.4)) * (1 - sm(S, y0 - .1, y0 + .3)); this.city.inn.material.uniforms.uFlow.value = this.city.out.material.uniforms.uFlow.value = fl; if (S > y0 - .1) { this.city.uni.uSupply.value.multiplyScalar(1 - sm(S, y0 - .1, y0 + .4)); this.city.uLine.value *= 1 - sm(S, y0 - .1, y0 + .4); }
  }
  /** 丝：织机与推理 */
  loomAt(S, T, user) {
    const g = this.loom, q = g.uni; g.visible = S > y0 - .02; if (!g.visible) return;
    q.uFell.value = this.fell(S); q.uShed.value = sm(S, y0, y0 + .20) * (1 - sm(S, y0 + 1.10, y0 + 1.24)); q.uExt.value = sm(S, y0 + .02, y0 + .34) * (1 - sm(S, y0 + 1.12, y0 + 1.42)); q.uFront.value = this.front(S); q.uInk.value = 1; q.uOut.value = 1; g.inf.material.uniforms.uPulse.value = 1 - sm(S, y0 + 2.8, y0 + 3.02); g.inf.visible = S > y0 + 1.08; g.cloth.visible = S < y0 + 1.75;
    user.plucks?.forEach((a, i) => q.uPl.value[i].set(a.x, a.z, a.v, 0));
  }
  /** 连：八卡底板、任务的分与合、整机柜 */
  serverAt(S, user, hall) {
    const g = this.server, q = g.uni; if (hall) { g.scale.setScalar(RS); g.position.set(...toDie(0, 0, 0)); } else { g.scale.setScalar(1); g.position.set(0, 0, 0); } g.board.visible = g.link.visible = !hall; q.uBuild.value = this.build(S); q.uSink.value = this.sink(S); q.uLink.value = this.linkA(S); q.uInk8.value = this.task.ink(S); q.uTask.value.set(this.task.a(S) * (1 - sm(S, l0 + 1.56, l0 + 1.74)), this.task.d(S), this.task.g(S), 0); g.uDir.value = S < l0 + 1.16 ? 1 : -1;
    g.task.visible = S > l0 + .68 && S < l0 + 1.76; g.sinks.visible = S > l0 + .38 && !hall; g.trunk.material.uniforms.uGrow.value = this.trunkA(S); g.trunk.visible = S > l0 + 1.22 && !hall; g.rackG.visible = S > l0 + 1.29; q.uTop.value = this.rackTop(S); q.uFlowW.value = this.flowW(S); g.water.visible = g.power.visible = S > l0 + 1.7;
    const P = q.uPull.value, s0 = this.pull0(S); for (let i = 0; i < 27; i++) P[i] = clamp((i === TRAY0.id ? s0 : 0) + user.trays[i].v, 0, 1.04) * 930;
  }
  /** 合：机房从机柜脚下长出来，再压平成版图，回到封装 */
  hallAt(S, k) {
    const g = this.hall, f_ = g.floor, u = f_.u; g.uni.uHall.value = this.hallUp(S); g.uni.uSkip.value = S < h0 + .74 ? 1 : 0; g.uni.uHallLit.value = 1; g.uLine.value = lerp(.35, .55, sm(S, h0 + .8, h0 + 1.1));
    f_.visible = S < h0 + .46; f_.plane.position.set(k.x, DIE_TOP + .0118, k.z); f_.plane.scale.set(k.d * 16, 1, k.d * 16); u.uA.value = 1 - sm(S, HALL + .02, h0 + .44); u.uFog.value = k.d * 3.4; u.uPool.value.set(k.x, k.z, Math.max(130 * RS, k.d * .42), 1); u.uSpill.value.w = 0; u.uSeamW.value = .16 * clamp(k.d / RS / 390, .1, 1.5) * RS;
    const on = S < h0 + 1.30; this.city.visible = on; const c_ = this.city.uni, s = 1 - sm(S, h0 + 1.02, h0 + 1.28); if (on) { c_.uSupply.value.set(s, s); c_.uRise.value = 0; c_.uPlan.value = 1; this.city.uLine.value = .55; this.city.inn.material.uniforms.uFlow.value = this.city.out.material.uniforms.uFlow.value = .8 * s; }
    boxShared.uLoad.value = on ? 0 : .8 * sm(S, h0 + 1.30, h0 + 1.56); boxShared.uDieGlow.value = lerp(2.6, 1, sm(S, h0 + 1.30, h0 + 1.6));
  }
  /** 严：画面本身一级级变粗，再一块块找回来 */
  precAt(S, user, W, H, ui) {
    const u = this.prec.u, t = S - n0; u.uL1.value = sm(S, y0 + 3.10, y0 + 3.36); u.uL2.value = sm(S, y0 + 3.20, n0 + .10); u.uL3.value = seg(S, n0 - .02, n0 + .24) >= 1 ? 1 : smooth(seg(S, n0 - .02, n0 + .24));
    const off = user.seams[6].v * .5, B = [.30, .47, .64, .81, 1.20, 1.46].map(s => 1.06 - 1.15 * (t - s) / .80); let sel = 0, bd = 9; B.forEach((b, i) => { u.uX.value[i] = b + off; if (i < 5 && Math.abs(b - .5) < bd) { bd = Math.abs(b - .5); sel = i; } }); u.uLine.value = 1; u.uGridA.value = 1;
    const at = .80, n = B.slice(0, 4).filter(b => b + off < at).length; ui.yanLevel = B[4] + off < at ? 0 : n; ui.copy.yan = [n0 + .42, n0 + .86, n0 + 2.0, n0 + 2.34];
    const x = clamp(B[sel] + off, .03, .97); ui.seam = { x: x * W, y: H * .86, vis: clamp(1.7 - bd * 7) * env(S, n0 + .4, n0 + .7, n0 + 2.0, n0 + 2.3), val: x }; ui.hint = env(S, n0 + .5, n0 + .8, n0 + 1.9, n0 + 2.2);
  }

  render(target = null) {
    const st = this.stage; st.begin(this.cam); st.draw(this.scene, this.cam); if (this.withPrec) { st.post(this.cam, this.prec.rt); this.prec.render(target); } else st.post(this.cam, target);
  }
}
