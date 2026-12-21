// 太阳雨中的小渔港堤岸 —— 入口：场景装配、交互、渲染循环、视频导出接口
import * as THREE from 'three';
import { U, initMaterials, MESHES, glassMat } from './core/toon.js';
import { buildProps } from './world/props.js';
import { buildBuildings, pipelineHideGround } from './world/buildings.js';
import { Pipeline } from './core/post.js';
import { clamp, lerp } from './core/util.js';
import { buildBase } from './world/base.js';
import { buildUnderwater } from './world/underwater.js';
import { buildWater } from './world/water.js';
import { buildHill } from './world/hill.js';
import { buildWeather } from './world/weather.js';
import { buildBoats } from './world/boats.js';
import { buildLife } from './world/life.js';
import { storyAt, CamHistory, START_T, TOUR_T0, TOUR_LEN, CYCLE } from './world/story.js';
import { TOUR } from './tour.js';

window.addEventListener('error', (e) => { console.error('STACK', e.error && e.error.stack); });
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.autoClear = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 900);
camera.layers.enable(1); camera.layers.enable(3);

initMaterials();
const world = {};
world.base = buildBase(scene);
world.under = buildUnderwater(scene, world.base);
world.water = buildWater(scene);
world.hill = buildHill(scene, world.base);
world.weather = buildWeather(scene, world.base);

// 滴水：船舷等 → 落到水面/地面并泛起涟漪
function addDrip(x, y, z, period, phase, landY = 0, size = 0.03) {
  const d = world.weather.drips.add(x, y, z, period, phase, landY, size);
  world.water.ripples.setDrip(d.i, d.x, d.landY + 0.022, d.z, d.period, d.phase, d.fall, 0.3);
}
const fx = { causticMat: world.weather.causticMat, shaftMat: world.weather.shaftMatFn(0.11), shaftMatFn: world.weather.shaftMatFn, glassMat: glassMat({ opacity: 0.1 }), puddleMat: world.base.puddleMat };
world.boats = buildBoats(scene, fx);
world.boats.attachDrips(addDrip);
world.props = buildProps(scene, { addDrip });
world.buildings = buildBuildings(scene, { ...fx, addDrip });
world.life = buildLife(scene, { boats: world.boats, dinghyTopY: world.props.dinghyTopY });

const pipeline = new Pipeline(renderer, scene, camera);
world.water.bind(pipeline);
pipeline.hideInRefl.push(world.water.surface, world.water.panel, world.weather.rain);
pipeline.hideInGroundRefl.push(world.base.quayTopMesh, world.base.puddle, ...pipelineHideGround);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const pr = renderer.getPixelRatio();
  pipeline.setSize(Math.round(w * pr), Math.round(h * pr));
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- 轨道控制 ----------
const orbit = {
  target: new THREE.Vector3(0.6, -0.8, 0.6), theta: -0.66, phi: 1.13, radius: 60,
  tTarget: new THREE.Vector3(0.6, -0.8, 0.6), tTheta: -0.66, tPhi: 1.13, tRadius: 60,
  drag: null, enabled: true,
};
function orbitApply() {
  const sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
  camera.position.set(orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta), orbit.target.y + orbit.radius * cp, orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta));
  camera.lookAt(orbit.target);
}
function orbitUpdate(dt) {
  const k = 1 - Math.exp(-dt * 9);
  orbit.theta += (orbit.tTheta - orbit.theta) * k;
  orbit.phi += (orbit.tPhi - orbit.phi) * k;
  orbit.radius += (orbit.tRadius - orbit.radius) * k;
  orbit.target.lerp(orbit.tTarget, k);
  orbitApply();
}
canvas.addEventListener('pointerdown', (e) => {
  if (!orbit.enabled) return;
  orbit.drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!orbit.drag || !orbit.enabled) return;
  const dx = e.clientX - orbit.drag.x, dy = e.clientY - orbit.drag.y;
  orbit.drag.x = e.clientX; orbit.drag.y = e.clientY;
  if (orbit.drag.pan) {
    const s = orbit.radius * 0.0016;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const fwd = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), right).normalize();
    orbit.tTarget.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s);
    orbit.tTarget.x = clamp(orbit.tTarget.x, -22, 22); orbit.tTarget.z = clamp(orbit.tTarget.z, -22, 22); orbit.tTarget.y = clamp(orbit.tTarget.y, -7, 8);
  } else {
    orbit.tTheta -= dx * 0.0052;
    orbit.tPhi = clamp(orbit.tPhi - dy * 0.0045, 0.1, 1.56);
  }
});
const endDrag = () => { orbit.drag = null; };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  if (!orbit.enabled) return;
  e.preventDefault();
  orbit.tRadius = clamp(orbit.tRadius * Math.exp(e.deltaY * 0.0011), 3.2, 150);
}, { passive: false });

// ---------- 时间与更新 ----------
const camHist = new CamHistory();
const state = { T: START_T, exporting: false, lastReal: null, lastT: null, tourT: 0, paused: false };

function updateWorld(T, dt) {
  const st = storyAt(T);
  U.uTime.value = T;
  // 相机位置历史（用于「被观看时」反应）
  camHist.push(T, camera.position.x, camera.position.y, camera.position.z);
  st.camNearFish = fishNear();
  world.weather.update(st, T);
  world.water.update(st, T);
  if (world.boats) world.boats.update(st, T, dt, camHist, camera);
  if (world.props) world.props.update(st, T, dt, camHist, camera);
  if (world.buildings) world.buildings.update(st, T, dt);
  if (world.life) world.life.update(st, T, dt, camHist, camera);
  world.under.fish.update(T, dt, st.camNearFish);
  return st;
}
function fishNear() {
  const p = new THREE.Vector3();
  let best = 0;
  for (let k = 0; k < 3; k++) {
    world.under.fish.schoolPos(k, state.T, p);
    const d = camera.position.distanceTo(p);
    best = Math.max(best, clamp((13 - d) / 5, 0, 1));
  }
  return best;
}

function renderFrame() {
  pipeline.render();
}

// ---------- 正常循环 ----------
let prev = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  if (state.exporting) return;
  orbitUpdate(dt);
  const dT = state.lastT === null ? 0 : dt;
  if (!state.paused) state.T += dt;
  state.lastT = state.T;
  updateWorld(state.T, dT);
  renderFrame();
}

// ---------- 视频导出接口 ----------
const tour = TOUR(camera, world);
window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    const fps = opts.fps || 30;
    const frames = Math.round(TOUR_LEN * fps);
    state.exporting = true; orbit.enabled = false;
    state.fps = fps; state.frames = frames;
    state.T = TOUR_T0;
    camHist.reset();
    world.under.fish.reset();
    if (world.life) world.life.reset();
    // 预置相机历史（片段开始前的状态）
    for (let k = 40; k >= 1; k--) { const tt = TOUR_T0 - k * 0.2; const c = tour.cameraAt(Math.max(0, tt)); camHist.push(tt, c.pos.x, c.pos.y, c.pos.z); }
    tour.begin();
    return { frames };
  },
  async frame(i) {
    const T = TOUR_T0 + i / state.fps;
    state.T = T; state.lastT = T;
    tour.apply(i / state.fps);
    updateWorld(T, i === 0 ? 0 : 1 / state.fps);
    renderFrame();
    await new Promise((r) => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(fin)); setTimeout(fin, 60); });
    return i;
  },
  async end() {
    state.exporting = false; orbit.enabled = true;
    state.T = START_T; state.lastT = null;
    camHist.reset(); world.under.fish.reset();
    orbitApply();
    return true;
  },
};

// 调试钩子（不影响界面）
window.__scene = { scene, camera, renderer, world, orbit, state, pipeline, storyAt, U, camHist, setT: (t) => { state.T = t; state.lastT = t; camHist.reset(); }, pause: (v) => { state.paused = v; }, tour };

orbitApply();
updateWorld(state.T, 0);
renderFrame();
requestAnimationFrame(loop);
