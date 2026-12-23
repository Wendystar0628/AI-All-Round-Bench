// 太阳雨中的小渔港堤岸 —— 场景装配、主循环与视频导出接口
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { U } from './core/materials.js';
import { Pipeline } from './core/pipeline.js';
import { buildBase } from './world/base.js';
import { buildHill } from './world/hill.js';
import { buildQuay } from './world/quay.js';
import { buildBoats } from './world/boats.js';
import { buildBuildings } from './world/buildings.js';
import { buildHarbor } from './world/harbor.js';
import { buildProps } from './world/props.js';
import { buildWater } from './world/water.js';
import { buildWeather } from './world/weather.js';
import { buildGulls } from './life/gulls.js';
import { buildCat } from './life/cat.js';
import { buildFish } from './life/fish.js';
import { Timeline } from './director/timeline.js';
import { tourCamera, TOUR_DURATION } from './director/tour.js';

// 颜色全程按显示空间直接运算（赛璐璐着色）
THREE.ColorManagement.enabled = false;

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.15, 400);

// ── 场景 ──
const reg = { drips: [], beads: [], boatDrips: [], boatBeads: [], shafts: [], foam: [] };
buildBase(scene);
buildHill(scene);
buildQuay(scene, reg);
const boats = buildBoats(scene, reg);
const buildings = buildBuildings(scene, reg);
const harbor = buildHarbor(scene, reg);
const props = buildProps(scene, reg);
const water = buildWater(scene);
const gulls = buildGulls(scene, boats);
const cat = buildCat(scene);
const fish = buildFish(scene);
let timeline = new Timeline('live');
boats.update(0, timeline.sample(0));
scene.updateMatrixWorld(true);
const weather = buildWeather(scene, reg, boats);
const pipeline = new Pipeline(renderer, scene, camera, water);

// ── 视角 ──
const HOME_TARGET = new THREE.Vector3(-0.4, -0.9, 0.2);
function homePosition() {
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  const dist = 63 * Math.max(1, 1.6 / aspect);
  const az = 0.5, el = 0.58;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(HOME_TARGET);
}
camera.position.copy(homePosition());
const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.zoomToCursor = true;
controls.minDistance = 1.2;
controls.maxDistance = 120;
controls.maxPolarAngle = 1.66;
controls.rotateSpeed = 0.7;
controls.zoomSpeed = 0.9;
controls.screenSpacePanning = true;
controls.update();

// ── 尺寸 ──
let sizeKey = '';
function syncSize() {
  const w = Math.max(window.innerWidth, 1), h = Math.max(window.innerHeight, 1);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const key = `${w}x${h}@${dpr}`;
  if (key === sizeKey) return false;
  sizeKey = key;
  // 总像素上限 3840×2160
  const ratio = Math.min(dpr, Math.sqrt((3840 * 2160) / (w * h)));
  renderer.setPixelRatio(Math.max(ratio, 0.5));
  renderer.setSize(w, h, true);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  pipeline.resize(v.x, v.y);
  return true;
}

// ── 时间推进 ──
const STEP = 1 / 60;
let steps = 0;
let simTime = 0;

function applyEnv(t, env) {
  U.uTime.value = t;
  U.uGust.value.set(env.gust.t0, env.gust.speed, env.gust.dur, env.gust.strength);
  U.uCloud.value.set(env.cloud.front, env.cloud.back, env.cloud.soft, env.cloud.strength);
  U.uDark.value = env.dark;
  U.uRain.value = env.rain;
}

// 固定步长推进“被观看”的反应（与帧率无关）
function stepReactions(t, camPos) {
  const env = timeline.sample(t);
  boats.update(t, env);
  gulls.step(t, camPos);
  cat.update(t, env, camPos);
  cat.step(t, camPos, STEP);
  fish.step(t, camPos, STEP);
}

function updateWorld(t) {
  const env = timeline.sample(t);
  applyEnv(t, env);
  boats.update(t, env);
  harbor.update(t, env);
  buildings.update(t);
  props.update(t, env);
  gulls.update(t);
  cat.update(t, env, camera.position);
  fish.update(t);
  scene.updateMatrixWorld();
  water.update(boats, harbor);
  weather.update(t, env);
}

function draw() {
  const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
  weather.shared.uPx.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / h;
  pipeline.render();
}

function resetLife() {
  gulls.reset();
  cat.reset();
  fish.reset();
  steps = 0;
  simTime = 0;
}

// ── 实时循环 ──
let mode = 'live';
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const resized = syncSize();
  if (mode !== 'live') {
    if (resized) draw();
    return;
  }
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  controls.update();
  clampView();
  simTime += dt;
  while ((steps + 1) * STEP <= simTime) {
    steps++;
    stepReactions(steps * STEP, camera.position);
  }
  updateWorld(simTime);
  draw();
}

function clampView() {
  const t = controls.target;
  const cx = THREE.MathUtils.clamp(t.x, -18, 18), cy = THREE.MathUtils.clamp(t.y, -3.5, 8), cz = THREE.MathUtils.clamp(t.z, -18, 18);
  if (cx !== t.x || cy !== t.y || cz !== t.z) {
    camera.position.x += cx - t.x;
    camera.position.y += cy - t.y;
    camera.position.z += cz - t.z;
    t.set(cx, cy, cz);
  }
  if (camera.position.y < -4.5) camera.position.y = -4.5;
}

// ── 视频导出接口 ──
const shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 34 };
let exportFps = 30;
let exportFrame = -1;
let saved = null;

function setTourCamera(t) {
  tourCamera(t, shot);
  camera.position.copy(shot.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(shot.look);
  if (camera.fov !== shot.fov) {
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}

function presented() {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    setTimeout(finish, 250);
  });
}

function renderExport(i) {
  const t = i / exportFps;
  while ((steps + 1) * STEP <= t + 1e-9) {
    steps++;
    setTourCamera(steps * STEP);
    stepReactions(steps * STEP, camera.position);
  }
  setTourCamera(t);
  updateWorld(t);
  draw();
  exportFrame = i;
}

window.videoExport = {
  runs: ['tour'],
  async begin(runId, { fps = 30 } = {}) {
    if (runId !== 'tour') throw new Error('unknown run: ' + runId);
    if (mode === 'live') saved = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
    mode = 'export';
    controls.enabled = false;
    exportFps = fps;
    timeline = new Timeline('tour');
    resetLife();
    syncSize();
    setTourCamera(0);
    renderExport(0);
    await presented();
    return { frames: Math.round(TOUR_DURATION * fps) };
  },
  async frame(i) {
    if (mode !== 'export') throw new Error('call begin() first');
    syncSize();
    if (i < exportFrame) {
      resetLife();
    }
    renderExport(i);
    await presented();
  },
  end() {
    if (mode === 'live') return;
    mode = 'live';
    timeline = new Timeline('live');
    resetLife();
    exportFrame = -1;
    if (saved) {
      camera.position.copy(saved.pos);
      controls.target.copy(saved.target);
      camera.fov = saved.fov;
      camera.updateProjectionMatrix();
    }
    controls.enabled = true;
    controls.update();
    last = performance.now();
  },
};

syncSize();
requestAnimationFrame(loop);

// 供自动化检查使用的只读/视角接口
window.__harbor = {
  camera,
  controls,
  renderer,
  view(pos, target, fov) {
    camera.position.set(...pos);
    controls.target.set(...target);
    if (fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    controls.update();
  },
  time: () => simTime,
  skipTo(t) {
    simTime = Math.max(simTime, t);
  },
  ready: true,
};
