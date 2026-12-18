import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { createSky, SUN_DIR } from './sky.js';
import { createBase } from './base.js';
import { createWater } from './water.js';
import { createDock } from './dock.js';
import { createBoats } from './boats.js';
import { createBuildings } from './buildings.js';
import { createProps } from './props.js';
import { createWeather } from './weather.js';
import { createLife } from './life.js';
import { tourCamera, TOUR_DURATION } from './tour.js';
import { L } from './layout.js';
import { clamp } from './util.js';

// ---------------------------------------------------------------------------
// Bootstrap: renderer, camera, controls, global time, frame loop.
// All animation is a pure function of scene time T so video export can set
// T = i / fps and reproduce any frame exactly.
// ---------------------------------------------------------------------------

const app = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 600);
camera.position.set(-30, 23, 38);
camera.layers.enable(1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, -5);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 5;
controls.maxDistance = 140;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = 1.78; // allow looking slightly up at the cross-section
controls.panSpeed = 0.8;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.9;
controls.update();

// ---- world ----
const sky = createSky(scene, renderer);
const base = createBase(scene);
const water = createWater(scene, renderer, camera);
const dock = createDock(scene, water);
const boats = createBoats(scene, water);
const buildings = createBuildings(scene, water);
const props = createProps(scene, water);

// drip emitters from all modules
const emitters = [...dock.dripEmitters, ...props.dripEmitters, ...boats.dripEmitters];
const weather = createWeather(scene, emitters);
const perchPoints = [dock.perchPoints[0], dock.perchPoints[1], boats.perchPoints[2]];
const life = createLife(scene, perchPoints);

// ---- global time ----
let T = 0;
let exportMode = false;
let lastNow = performance.now();

function updateScene(t) {
  sky.update(t, camera);
  base.update(t);
  water.update(t, SUN_DIR);
  dock.update(t);
  boats.update(t);
  buildings.update(t);
  props.update(t);
  weather.update(t, camera);
  life.update(t, camera);
  // keep pan target inside the base
  controls.target.x = clamp(controls.target.x, -26, 26);
  controls.target.y = clamp(controls.target.y, -4, 10);
  controls.target.z = clamp(controls.target.z, -26, 26);
}

function renderFrame() {
  water.renderReflection();
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  if (exportMode) return; // export mode advances time only via videoExport.frame(i)
  T += dt;
  controls.update();
  updateScene(T);
  renderFrame();
}
requestAnimationFrame(loop);

// ---- resize ----
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  const db = renderer.getDrawingBufferSize(new THREE.Vector2());
  water.setSize(db.x, db.y);
}
window.addEventListener('resize', onResize);
onResize();

// ---------------------------------------------------------------------------
// Video export interface.
//   window.videoExport.runs                        // ['tour']
//   await window.videoExport.begin(runId, { fps }) // -> { frames }
//   await window.videoExport.frame(i)              // frame i fully presented
//   window.videoExport.end()                       // back to free viewing
// Frame i corresponds to internal time i / fps; nothing depends on wall time.
// ---------------------------------------------------------------------------
let exportFps = 60;
let savedCam = null;

function applyTourCamera(t) {
  const c = tourCamera(t);
  camera.position.copy(c.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(c.target);
  camera.updateMatrixWorld();
}

const videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    if (runId !== 'tour') throw new Error('unknown run: ' + runId);
    exportFps = opts.fps || 60;
    if (!exportMode) {
      savedCam = {
        pos: camera.position.clone(),
        target: controls.target.clone()
      };
    }
    exportMode = true;
    controls.enabled = false;
    T = 0;
    applyTourCamera(0);
    updateScene(0);
    renderFrame();
    return { frames: Math.round(TOUR_DURATION * exportFps) };
  },
  async frame(i) {
    if (!exportMode) return;
    T = clamp(i / exportFps, 0, TOUR_DURATION);
    applyTourCamera(T);
    updateScene(T);
    renderFrame();
    // let the compositor present the frame before resolving
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  },
  end() {
    if (!exportMode) return;
    exportMode = false;
    controls.enabled = true;
    if (savedCam) {
      camera.position.copy(savedCam.pos);
      controls.target.copy(savedCam.target);
      savedCam = null;
    }
    controls.update();
    lastNow = performance.now();
  }
};
window.videoExport = videoExport;

// expose for debugging / testing
window.__scene = {
  THREE,
  scene, camera, renderer, controls, water, boats, life,
  getT: () => T,
  setT: (v) => { T = v; updateScene(T); renderFrame(); },
  setCam: (px, py, pz, tx, ty, tz) => {
    camera.position.set(px, py, pz);
    controls.target.set(tx, ty, tz);
    controls.update();
  }
};
