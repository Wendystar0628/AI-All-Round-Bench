import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pipeline, U } from './render/pipeline.js';
import { World } from './scene/kit.js';
import { buildGround, buildSeabed } from './scene/ground.js';
import { buildWater } from './scene/waterbody.js';
import { buildWarehouse, buildWaiting } from './scene/buildings.js';
import { buildHill, buildLighthouse } from './scene/hill.js';
import { buildProps } from './scene/props.js';
import { buildFx } from './scene/fxbuild.js';
import { LampBeam } from './scene/lamp.js';
import { Far } from './scene/far.js';
import { Env } from './sim/env.js';
import { Fleet } from './sim/fleet.js';
import { Gulls } from './life/gulls.js';
import { Cat } from './life/cat.js';
import { Fish } from './life/fish.js';
import { SCRIPT, TOUR_LEN, tourCam } from './tour.js';
import { clamp } from './core/util.js';

const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.debug.checkShaderErrors = location.hash.includes('debug'); document.body.appendChild(r.domElement);
const scene = new THREE.Scene(), pipe = new Pipeline(r, scene), W = new World(scene, pipe);
// —— 搭建 ——
buildGround(W); buildSeabed(W); buildWarehouse(W); buildWaiting(W); buildHill(W); buildLighthouse(W); buildProps(W);
W.buildSdf(); W.buildGround(); buildWater(scene); W.mesh(W.s, scene, { nocull: true }); W.mesh(W.d, scene, { double: true, nocull: true }); W.glass(W.g);
const env = new Env(), fleet = new Fleet(W, env), cat = new Cat(W, env), gulls = new Gulls(W, env), fish = new Fish(W, env), far = new Far(W, env), fx = buildFx(W), lamp = new LampBeam(W, env);

// —— 固定步长模拟：同一时刻的状态只取决于时间 ——
const DT = 1 / 60; const sim = { n: 0, react: true };
function resetSim(seed, script, o = {}) { env.reset(seed, script); fleet.reset(); cat.reset(seed); gulls.reset(seed, o); fish.reset(seed); sim.n = 0; sim.react = !script; if (script) { env.t = 0; while (env.script.length && env.script[0].t <= 0) { const e = env.script.shift(); env.start(e.type, e.t, e); } env.calc(); } }
function stepSim(camPos) { sim.n++; env.t = (sim.n - 1) * DT; env.step(DT); for (const e of env.hooks.splice(0)) { if (e.type === 'boat') fleet.depart(e.t0); else if (e.type === 'gullFly') gulls.fly(gulls.birds[0], camPos); else if (e.type === 'catLook') cat.notice(); else if (e.type === 'fishScatter') { fish.scatter(0); fish.scatter(1); } } fleet.step(DT); gulls.step(DT, camPos, sim.react); cat.step(DT, camPos, sim.react); fish.step(DT, camPos, sim.react); }
function applySim(t) { env.apply(t); fleet.apply(t); gulls.apply(t); cat.apply(t); fish.apply(t); far.apply(t); lamp.apply(t); if (fleet.trip || sim.n < 3) pipe.topDirty = Math.max(pipe.topDirty, 1); }

// —— 相机与操作 ——
const cam = new THREE.PerspectiveCamera(30, 1, .05, 3000); const HERO = { p: [63.4, 30.7, 57.7], t: [.2, -4.3, .2] }; cam.position.set(...HERO.p);
const ctl = new OrbitControls(cam, r.domElement); ctl.target.set(...HERO.t); ctl.enableDamping = true; ctl.dampingFactor = .06; ctl.zoomToCursor = true; ctl.zoomSpeed = .9; ctl.rotateSpeed = .62; ctl.panSpeed = .8; ctl.minDistance = .9; ctl.maxDistance = 104; ctl.minPolarAngle = .06; ctl.maxPolarAngle = 1.80; ctl.update();
function limit() { const T = ctl.target, o = T.clone(); T.set(clamp(T.x, -25, 25), clamp(T.y, -6, 13), clamp(T.z, -25, 25)); cam.position.add(T).sub(o); if (cam.position.y < -6.8) cam.position.y = -6.8; }

// 窗口偏窄时保持水平视野，底座始终完整入画
const fit = (f) => cam.aspect >= 1.6 ? f : 2 * Math.atan(Math.tan(f * Math.PI / 360) * 1.6 / cam.aspect) * 180 / Math.PI;
let mode = 'live', last = 0, acc = 0, ss = 1.5, fcount = 0, fsum = 0, locked = 0;
const dpr = () => Math.min(2, window.devicePixelRatio || 1);
function size(exporting) { const w = Math.max(2, Math.round(innerWidth * dpr())), h = Math.max(2, Math.round(innerHeight * dpr())); if (r.domElement.width !== w || r.domElement.height !== h) { r.setPixelRatio(1); r.setSize(w, h, false); } const px = w * h; const cap = Math.sqrt((exporting ? 18.7e6 : 9.4e6) / px); pipe.resize(w, h, exporting ? clamp(cap, 1, 2) : clamp(Math.min(ss, cap), .75, 2)); cam.aspect = w / h; }
function draw(focus, dofK) { cam.updateProjectionMatrix(); cam.updateMatrixWorld(); fx.update(cam); pipe.focus.copy(focus); pipe.focusR = cam.position.distanceTo(focus); if (dofK > 0) { const f = new THREE.Vector3(); cam.getWorldDirection(f); pipe.dof.set(Math.max(.3, focus.clone().sub(cam.position).dot(f)), dofK * 2.6, 0); } else pipe.dof.set(10, 0, 0); pipe.render(cam); }
function live(now) {
  if (mode !== 'live') return; requestAnimationFrame(live); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; ctl.update(); limit(); acc += dt; let k = 0; while (acc >= DT && k++ < 7) { stepSim(cam.position); acc -= DT; } if (acc > DT) acc = 0; size(false); cam.fov = fit(30); applySim(sim.n * DT); draw(ctl.target, 0);
  // 依据实际帧时长自动调整超采样
  if (document.visibilityState === 'visible' && now > 2500) { fcount++; fsum += dt; if (fcount >= 50) { const a = fsum / fcount; fcount = fsum = 0; if (a > .034 && ss > 1) { ss = Math.max(1, ss - .25); locked = 1; } else if (a < .0178 && ss < 2 && !locked) ss += .25; } }
}
// —— 视频导出 ——
const shown = () => new Promise(res => { let done = false; const f = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 250); });
const ex = { fps: 60, frames: 0, i: -1 }; const tmp = new THREE.PerspectiveCamera(); let saved = null;
function seek(t) { const n = Math.floor(t * 60 + 1e-6); if (n < sim.n) startTour(); while (sim.n < n) { tourCam(sim.n * DT, tmp); stepSim(tmp.position); } applySim(t); }
function startTour() { resetSim(2027, SCRIPT, { perch: [tourPerch, 'any', 'any', 'any', 'any'] }); }
const tourPerch = W.perches.findIndex(p => !p[4] && Math.abs(p[0] - 1.6) < .01 && Math.abs(p[2] - 7.85) < .01);
async function renderTour(t) { seek(t); const o = tourCam(t, cam); size(true); cam.fov = fit(cam.fov); pipe.topDirty = 1; draw(o.focus, o.dof); const g = r.getContext(); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); await shown(); }
window.videoExport = {
  runs: ['tour'],
  async begin(id = 'tour', { fps = 60 } = {}) { if (id !== 'tour') throw new Error('unknown run: ' + id); if (mode !== 'export') saved = { p: cam.position.clone(), t: ctl.target.clone(), f: cam.fov }; mode = 'export'; ctl.enabled = false; ex.fps = fps; ex.frames = Math.round(TOUR_LEN * fps); startTour(); pipe.topDirty = 3; await renderTour(0); await renderTour(0); return { frames: ex.frames }; },
  async frame(i) { if (mode !== 'export') throw new Error('call begin first'); await renderTour(i / ex.fps); },
  end() { if (mode !== 'export') return; mode = 'live'; cam.position.copy(saved.p); ctl.target.copy(saved.t); cam.fov = saved.f; cam.up.set(0, 1, 0); ctl.enabled = true; ctl.update(); resetSim(7); last = performance.now(); acc = 0; requestAnimationFrame(live); },
};
resetSim(7); requestAnimationFrame((t) => { last = t; live(t); });
if (location.hash.includes('debug')) window.__d = { THREE, cam, ctl, U, pipe, r, env, fleet, gulls, cat, fish, W, sim, tourCam, seek, step(sec, c) { mode = 'dbg'; for (let i = 0; i < sec * 60; i++) stepSim(c); }, set(p, t, f = 30, run = 0) { mode = 'dbg'; for (let i = 0; i < run * 60; i++) stepSim(cam.position); cam.position.set(...p); ctl.target.set(...t); cam.fov = f; cam.up.set(0, 1, 0); cam.lookAt(...t); applySim(sim.n * DT); size(true); draw(new THREE.Vector3(...t), 0); draw(new THREE.Vector3(...t), 0); }, live() { mode = 'live'; requestAnimationFrame(live); }, reset: resetSim };
