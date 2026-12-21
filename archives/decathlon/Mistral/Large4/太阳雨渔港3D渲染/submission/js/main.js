// 入口：渲染器、相机、控制器、主循环、window.videoExport（tour 导出接口）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clamp } from './util.js';
import { buildSky, buildLights, buildRain, buildRainbow, buildCloudShadow, buildSunRays, lighthouseFlash, cloudCover } from './sky.js';
import { buildBase } from './base.js';
import { buildStructures } from './structures.js';
import { buildBuildings } from './buildings.js';
import { buildBoats } from './boats.js';
import { buildProps } from './props.js';
import { tourCamera, TOUR_DURATION } from './tour.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdff0f2);
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 2400);
camera.position.set(95, 55, 130);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, -4);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2.5;
controls.maxDistance = 320;
controls.maxPolarAngle = 1.78;
controls.update();

// 上下文
const ctx = {
  scene, camera, renderer, updaters: [],
  flash: lighthouseFlash,
};

// 构建场景
const sky = buildSky(scene);
const lights = buildLights(scene);
ctx.lights = lights;
buildBase(scene, ctx);
buildStructures(scene, ctx);
buildBuildings(scene, ctx);
buildBoats(scene, ctx);
buildProps(scene, ctx);
const rain = buildRain(scene);
const rainbow = buildRainbow(scene);
const cloudShadow = buildCloudShadow(scene);
const sunRays = buildSunRays(scene);
ctx.updaters.push((t) => {
  rain.update(t); rainbow.update(t); cloudShadow.update(t); sunRays.update(t);
  // 薄云遮日：高光、光柱、粼光一起变淡
  const c = cloudCover(t);
  lights.sun.intensity = 2.4 * (1 - 0.38 * c);
  lights.hemi.intensity = 1.05 * (1 - 0.25 * c);
  if (ctx.warehouseRay) ctx.warehouseRay.material.uniforms.uOp.value *= (1 - 0.45 * c);
  if (ctx.warehouseCaustics) ctx.warehouseCaustics.material.uniforms.uOp.value = 0.4 * (1 - 0.5 * c);
});

function updateAll(t) {
  for (const u of ctx.updaters) u(t, camera.position);
}

// ---------- 主循环 ----------
let simTime = 0;
let exporting = null;
const clock = new THREE.Clock();

function loop() {
  requestAnimationFrame(loop);
  if (exporting) return; // 导出模式下由 frame() 驱动
  const dt = Math.min(clock.getDelta(), 0.1);
  simTime += dt;
  controls.update();
  updateAll(simTime);
  renderer.render(scene, camera);
}
loop();

// ---------- videoExport 接口 ----------
window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    const fps = (opts && opts.fps) || 30;
    exporting = { runId, fps, frames: Math.round(TOUR_DURATION * fps) };
    controls.enabled = false;
    simTime = 0;
    tourCamera(0, camera);
    updateAll(0);
    renderer.render(scene, camera);
    return { frames: exporting.frames };
  },
  async frame(i) {
    if (!exporting) return false;
    const t = clamp(i / exporting.fps, 0, TOUR_DURATION);
    simTime = t;
    tourCamera(t, camera);
    updateAll(t);
    renderer.render(scene, camera);
    return true;
  },
  async end() {
    exporting = null;
    controls.enabled = true;
    clock.getDelta();
  },
};

// ---------- 自适应窗口 ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
