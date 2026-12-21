// main.js — bootstrap, render loop, video export interface
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { U, LAYER } from './core.js';
import { Pipeline } from './post.js';
import { makeMaterials } from './mats.js';
import { makeTextures } from './textures.js';
import { buildWorld } from './world.js';
import { buildWater } from './water.js';
import { buildSky } from './sky.js';
import { addBoatMaterials, buildBoat, buildDinghy } from './boats.js';
import { addPropMaterials, buildProps } from './props.js';
import { addBuildingMaterials, buildBuildings } from './buildings.js';
import { addHillMaterials, buildHill, buildUnderwater } from './hill.js';
import { createLife } from './life.js';
import { createWeather } from './weather.js';
import { tourCamera, resetTour, TOUR_DURATION } from './tour.js';
import { L } from './layout.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 1200);
camera.layers.enable(LAYER.NOREFL);
camera.userData.look = new THREE.Vector3();
const M = makeMaterials();
const T = makeTextures();
addBoatMaterials(M, T); addPropMaterials(M, T); addBuildingMaterials(M, T); addHillMaterials(M);

buildWorld(scene, M);
const sky = buildSky(scene);
const boats = { A: buildBoat(scene, M, 'A'), B: buildBoat(scene, M, 'B'), C: buildBoat(scene, M, 'C'), D: buildBoat(scene, M, 'D') };
const dinghy = buildDinghy(scene, M);
const props = buildProps(scene, M, T);
const bld = buildBuildings(scene, M, T);
const hill = buildHill(scene, M);
buildUnderwater(scene, M);

const shapes = [
  { type: 'box', x0: -30, x1: L.PX, z0: L.HZ, z1: 30 },
  { type: 'box', x0: -30, x1: 30, z0: L.EZ, z1: 30 },
  { type: 'box', x0: -30, x1: L.PX, z0: -30, z1: L.HZ },
  { type: 'box', x0: L.PX, x1: L.BWX1, z0: L.BWZ0, z1: L.BWZ1 },
  { type: 'box', x0: L.PX, x1: 30, z0: L.FBZ0, z1: L.FBZ1 },
  { type: 'box', x0: L.PLX0, x1: L.PLX1, z0: L.PLZ0, z1: L.PLZ1 },
  { type: 'box', x0: L.SLX0, x1: L.SLX1, z0: L.SLZ0, z1: L.SLZ1 },
  ...props.mapShapes,
];
const water = buildWater(scene, shapes);
const life = createLife(scene, M, T, { boats, props, bld, dinghy });
const weather = createWeather(scene, M, { drips: props.drips.map(d => ({ p: d.p, ground: L.QY })), lh: bld.lh });
weather.addDrips(life.drips);

const pipe = new Pipeline(renderer, scene, camera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 2.5; controls.maxDistance = 260;
controls.maxPolarAngle = Math.PI * 0.495;

function setCam(az, el, dist, tx, ty, tz) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  controls.target.set(tx, ty, tz);
  camera.position.set(tx + Math.sin(a) * Math.cos(e) * dist, ty + Math.sin(e) * dist, tz + Math.cos(a) * Math.cos(e) * dist);
  camera.lookAt(controls.target); controls.update();
}
// opening view; pulled back on narrow windows so the whole diorama stays in frame
function setDefaultView() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  setCam(38, 29, 96 * Math.max(1, (16 / 9) / aspect), -1, -0.8, -1);
}
setDefaultView();

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  let rw = w, rh = h;
  const maxPx = 3840 * 2160;
  if (rw * rh > maxPx) { const k = Math.sqrt(maxPx / (rw * rh)); rw = Math.round(rw * k); rh = Math.round(rh * k); }
  renderer.setSize(rw, rh, false);
  renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  // 28 deg vertical on 16:9 and wider; on narrower windows keep the horizontal field of view instead
  const aspect = w / h;
  camera.aspect = aspect;
  camera.fov = aspect >= 16 / 9 ? 28 : 2 * Math.atan(Math.tan(14 * Math.PI / 180) * (16 / 9) / aspect) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  pipe.setSize(rw, rh);
}
window.addEventListener('resize', resize);
resize();

// ---------------- simulation ----------------
let worldTime = 0, last = performance.now(), exportMode = false, exportFps = 60, fadeArmed = true;
function stepLogic(w, dt) {
  U.uTime.value = w;
  weather.update(w, camera, pipe.h);
  life.update(w, dt, camera);
  sky.dome.position.copy(camera.position);
}
function frame() {
  requestAnimationFrame(frame);
  if (exportMode) return;
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  worldTime += dt;
  controls.update();
  stepLogic(worldTime, dt);
  // the white fade-in belongs to the first load only; it must not replay after a video export
  if (fadeArmed) { pipe.fade = 1 - sstep(0, 1.4, worldTime); if (worldTime >= 1.4) fadeArmed = false; }
  pipe.render();
}
requestAnimationFrame(frame);

// ---------------- video export ----------------
const _ctx = { boat: new THREE.Vector3(), gull: new THREE.Vector3(), cat: new THREE.Vector3() };
function applyTour(t) {
  const d = life.boatD(t);
  _ctx.boat.set(d.x, 1.0, d.z);
  life.gullPos(0, t, _ctx.gull);
  _ctx.cat.copy(life.catRoot.position);
  tourCamera(t, camera, _ctx);
  camera.userData.look.copy(tourCamera._look);
}
function resetSim() { worldTime = 0; life.reset(); resetTour(); }
function advanceTo(t) {
  if (t < worldTime - 1e-6) resetSim();
  const dt = 1 / exportFps;
  let guard = 0;
  while (worldTime + dt <= t + 1e-6 && guard++ < 200000) { worldTime += dt; applyTour(worldTime); stepLogic(worldTime, dt); }
  if (Math.abs(worldTime - t) > 1e-6) { const d = t - worldTime; worldTime = t; applyTour(t); stepLogic(t, d); }
}
const present = () => new Promise((res) => {
  let done = false; const fin = () => { if (!done) { done = true; res(); } };
  requestAnimationFrame(() => requestAnimationFrame(fin)); setTimeout(fin, 250);
});
window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    const fps = (opts && opts.fps) || 60;
    exportMode = true; exportFps = fps; controls.enabled = false;
    resetSim(); applyTour(0); stepLogic(0, 0);
    pipe.fade = 0;
    return { frames: Math.round(TOUR_DURATION * fps) };
  },
  async frame(i) {
    const t = i / exportFps;
    advanceTo(t);
    applyTour(worldTime); stepLogic(worldTime, 0);
    pipe.fade = 0;
    pipe.render();
    await present();
    return i;
  },
  end() {
    exportMode = false; controls.enabled = true; fadeArmed = false; pipe.fade = 0;
    controls.target.copy(camera.userData.look);
    last = performance.now();
  },
};

window.__dbg = { scene, camera, controls, pipe, U, renderer, setCam, water, M, T, THREE, boats, props, bld, hill, dinghy, life, weather };
