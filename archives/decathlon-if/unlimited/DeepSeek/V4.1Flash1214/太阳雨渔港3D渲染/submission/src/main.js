import * as THREE from '../vendor/three/three.module.min.js';
import { clamp, lerp, smooth01 } from './utils.js';
import { buildTerrain, W } from './terrain.js';
import { buildWater } from './water.js';
import { buildBuildings } from './buildings.js';
import { buildBoats } from './boats.js';
import { buildProps } from './props.js';
import { buildLife, resetLife } from './life.js';
import { buildRain } from './rain.js';
import { batchStatic } from './batch.js';
import { makeLightShaft } from './puddle.js';
import { applyEnvironment, weatherAt } from './animate.js';
import { tourCamera, TOUR_DURATION } from './tour.js';
import { outlineMaterial } from './utils.js';

/* ================================================================== renderer & scene */
const container = document.body;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(new THREE.Color('#d7eff0'), 1);
renderer.domElement.style.display = 'block';
renderer.domElement.style.width = '100vw';
renderer.domElement.style.height = '100vh';
renderer.domElement.style.cursor = 'grab';
renderer.domElement.style.touchAction = 'none';
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.08, 330);
camera.position.set(14, 16, 19);
camera.lookAt(0, 1, 0);

/* shared uniform objects */
const U = {
  time: { value: 0 },
  sun: { value: 1 },
  rain: { value: 0.5 },
  wind: { value: 0.28 },
  gust: { value: 0 },
  gustFront: { value: -99 },
  cloud: { value: 0 },
  rainbow: { value: 0 },
};

/* reflection render target */
const rtSize = { w: 1024, h: 576 };
function computeRtSize() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  rtSize.w = 1024;
  rtSize.h = clamp(Math.round(1024 / aspect), 256, 1536);
}
computeRtSize();
const reflectRT = new THREE.WebGLRenderTarget(rtSize.w, rtSize.h, {
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
  type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
});
reflectRT.texture.colorSpace = THREE.NoColorSpace;

const reflUniforms = {
  tReflect: { value: reflectRT.texture },
  uTexMatrix: { value: new THREE.Matrix4() },
  uStrength: { value: 0.95 },
};

/* build context */
const S = {
  scene, renderer, camera,
  U, reflUniforms, reflectRT,
  updaters: [],
  flags: [], swayStrings: [],
  outlineMaterial: (w, c) => outlineMaterial(w, c),
  browser: typeof window !== 'undefined',
  simTime: 0,
  dt: 0.016,
  exportMode: false,
  mode: 'normal',
};
S.markReflect = function (obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSprite || o.isLine || o.name === 'ink') return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    let transparent = false;
    for (const m of mats) {
      if (!m) continue;
      if (m.transparent || m.blending === THREE.AdditiveBlending) transparent = true;
    }
    if (!transparent && o.layers) o.layers.enable(1);
  });
};

/* build everything */
buildTerrain(S);
buildWater(S);
buildBuildings(S);
buildBoats(S);
buildProps(S);
buildLife(S);
buildRain(S, 1700);
// broad, soft sun shafts spilling through gaps in the clouds
{
  const defs = [
    [[15.0, 20.0, 4.0], [4.6, 0.8, -0.8], 0.9, 3.2, 0.062, 2.3],
    [[11.0, 22.0, -7.0], [0.6, 0.8, -4.0], 1.1, 3.8, 0.048, 3.9],
    [[18.0, 14.0, 11.0], [6.4, 1.3, 4.2], 0.7, 2.5, 0.042, 5.1],
  ];
  S.skyShafts = defs.map(([a, b, w0, w1, st, seed]) =>
    makeLightShaft(S, new THREE.Vector3(...a), new THREE.Vector3(...b), w0, w1, { strength: st, seed, color: '#ffe9b8', sparkle: true }));
  for (const sh of S.skyShafts) scene.add(sh);
}
S.outlineMaterial = (w, c) => outlineMaterial(w, c);
// lights must also be visible to the reflection camera (layer 1)
scene.traverse((o) => { if (o.isLight) o.layers.enable(1); });

/* ---- static batching to keep draw calls low for high-res video export ---- */
const batchStats = {};
{
  for (const f of S.flags) {
    if (!f.mesh) continue;
    if (f.type === 'sway') f.mesh.traverse((o) => { o.userData.noBatch = true; });
    else f.mesh.userData.noBatch = true;
  }
  for (const s of S.swayStrings || []) s.g.traverse((o) => { o.userData.noBatch = true; });
  for (const tr of S.swayTrees || []) tr.g.traverse((o) => { o.userData.noBatch = true; });
  for (const name of ['base', 'water', 'warehouse', 'waiting', 'props', 'breakwater', 'far', 'hill', 'lighthouse']) {
    const grp = scene.getObjectByName(name);
    if (grp) batchStats[name] = batchStatic(grp);
  }
  batchStats.boats = [];
  for (const b of S.boats) batchStats.boats.push(batchStatic(b.bob));
  window.__batchStats = batchStats;
}

/* ================================================================== reflection */
const mirrorCam = new THREE.PerspectiveCamera();
mirrorCam.layers.set(1);
const _camPos = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _look = new THREE.Vector3();
const _up = new THREE.Vector3();
const _view = new THREE.Vector3();
const _texMat = new THREE.Matrix4();
const _bias = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0
);
const _skyBg = new THREE.Color('#d7eff0');

function renderReflection() {
  camera.updateMatrixWorld();
  camera.getWorldPosition(_camPos);
  _rot.extractRotation(camera.matrixWorld);
  _view.copy(_camPos); _view.y = -_view.y;
  _look.set(0, 0, -1).applyMatrix4(_rot).add(_camPos); _look.y = -_look.y;
  _up.set(0, 1, 0).applyMatrix4(_rot); _up.y = -_up.y;
  mirrorCam.position.copy(_view);
  mirrorCam.up.copy(_up);
  mirrorCam.lookAt(_look);
  mirrorCam.near = camera.near;
  mirrorCam.far = camera.far;
  mirrorCam.updateMatrixWorld();
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  _texMat.copy(_bias).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
  reflUniforms.uTexMatrix.value.copy(_texMat);
  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(reflectRT);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(_skyBg, 1);
}

/* ================================================================== orbit controls */
const orbit = {
  cur: { theta: 0.61, phi: 1.02, radius: 29.6, target: new THREE.Vector3(-0.15, 1.05, -0.75) },
  goal: { theta: 0.61, phi: 1.02, radius: 29.6, target: new THREE.Vector3(-0.15, 1.05, -0.75) },
  initial: { theta: 0.61, phi: 1.02, radius: 29.6, target: new THREE.Vector3(-0.15, 1.05, -0.75) },
  dragging: null, lastX: 0, lastY: 0, enabled: true,
};
// keep the eye above the diorama base underside while still allowing low underwater views up close
function maxPhiFor(goal) {
  const c = (-2.2 - goal.target.y) / Math.max(goal.radius, 0.01);
  return Math.min(1.68, Math.acos(clamp(c, -1, 1)));
}
function setOrbitCameraFromState() {
  const c = orbit.cur;
  const sp = Math.sin(c.phi), cp = Math.cos(c.phi);
  camera.position.set(
    c.target.x + c.radius * sp * Math.sin(c.theta),
    c.target.y + c.radius * cp,
    c.target.z + c.radius * sp * Math.cos(c.theta)
  );
  camera.lookAt(c.target);
  if (Math.abs(camera.fov - 36) > 0.001) { camera.fov = 36; camera.updateProjectionMatrix(); }
}
function resetOrbit(instant = false) {
  orbit.goal.theta = orbit.initial.theta;
  orbit.goal.phi = orbit.initial.phi;
  orbit.goal.radius = orbit.initial.radius;
  orbit.goal.target.copy(orbit.initial.target);
  if (instant) {
    orbit.cur.theta = orbit.goal.theta; orbit.cur.phi = orbit.goal.phi; orbit.cur.radius = orbit.goal.radius;
    orbit.cur.target.copy(orbit.goal.target);
  }
}
resetOrbit(true);

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (S.mode === 'export') return;
  e.preventDefault();
  try { canvas.setPointerCapture?.(e.pointerId); } catch (_) {}
  const pan = e.button === 2 || e.button === 1 || e.shiftKey;
  orbit.dragging = pan ? 'pan' : 'rotate';
  orbit.lastX = e.clientX; orbit.lastY = e.clientY;
  canvas.style.cursor = 'grabbing';
});
canvas.addEventListener('pointermove', (e) => {
  if (!orbit.dragging || S.mode === 'export') return;
  const dx = e.clientX - orbit.lastX, dy = e.clientY - orbit.lastY;
  orbit.lastX = e.clientX; orbit.lastY = e.clientY;
  if (orbit.dragging === 'rotate') {
    orbit.goal.theta -= dx * 0.0052;
    orbit.goal.phi = clamp(orbit.goal.phi - dy * 0.0052, 0.09, maxPhiFor(orbit.goal));
  } else {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const sc = orbit.goal.radius * 0.00135;
    orbit.goal.target.addScaledVector(right, -dx * sc);
    orbit.goal.target.addScaledVector(up, dy * sc);
    orbit.goal.target.x = clamp(orbit.goal.target.x, -8.6, 8.6);
    orbit.goal.target.y = clamp(orbit.goal.target.y, -0.7, 6.2);
    orbit.goal.target.z = clamp(orbit.goal.target.z, -8.6, 8.6);
    orbit.goal.phi = Math.min(orbit.goal.phi, maxPhiFor(orbit.goal));
  }
});
function endDrag(e) {
  if (!orbit.dragging) return;
  orbit.dragging = null;
  canvas.style.cursor = S.mode === 'export' ? 'default' : 'grab';
  try { canvas.releasePointerCapture?.(e.pointerId); } catch (_) {}
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  if (S.mode === 'export') return;
  e.preventDefault();
  const f = Math.exp(clamp(e.deltaY, -240, 240) * 0.00125);
  orbit.goal.radius = clamp(orbit.goal.radius * f, 2.4, 48);
  orbit.goal.phi = Math.min(orbit.goal.phi, maxPhiFor(orbit.goal));
}, { passive: false });
canvas.addEventListener('dblclick', () => {
  if (S.mode === 'export') return;
  resetOrbit(false);
});

/* ================================================================== frame rendering */
const _tcam = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 36 };
let lastRealTime = performance.now();

function renderScene() {
  camera.updateMatrixWorld();
  renderReflection();
  renderer.render(scene, camera);
}

function stepNormal(dt) {
  // smooth orbit
  const k = 1 - Math.exp(-dt * 13.0);
  const c = orbit.cur, g = orbit.goal;
  c.theta += (g.theta - c.theta) * k;
  c.phi += (g.phi - c.phi) * k;
  c.radius += (g.radius - c.radius) * k;
  c.target.lerp(g.target, k);
  setOrbitCameraFromState();
  camera.updateMatrixWorld();
  S.dt = dt;
  applyEnvironment(S.simTime, dt, S);
  renderScene();
}

function renderAtTourTime(t, fps) {
  S.simTime = t;
  S.dt = 1 / fps;
  tourCamera(t, S, _tcam);
  camera.position.copy(_tcam.pos);
  camera.lookAt(_tcam.target);
  if (Math.abs(camera.fov - _tcam.fov) > 0.001) { camera.fov = _tcam.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  applyEnvironment(t, 1 / fps, S);
  renderScene();
}

let rafId = 0;
function loop(now) {
  rafId = requestAnimationFrame(loop);
  const realDt = Math.min(0.06, Math.max(0.001, (now - lastRealTime) / 1000));
  lastRealTime = now;
  if (S.mode !== 'normal') return; // export mode drives the scene strictly through frame(i)
  S.simTime += realDt;
  stepNormal(realDt);
}

/* ================================================================== video export API */
const EXPORT = {
  runs: ['tour'],
  _runId: null, _fps: 60, _frames: 0, _frameIndex: -1,
  _saved: null,
  async begin(runId, opts = {}) {
    if (runId !== 'tour') throw new Error('Unknown run: ' + runId);
    let fps = Number(opts && opts.fps) || 60;
    if (!(fps > 0)) fps = 60;
    EXPORT._runId = runId;
    EXPORT._fps = fps;
    EXPORT._frames = Math.round(TOUR_DURATION * fps);
    EXPORT._frameIndex = -1;
    if (!(S.mode === 'export' && EXPORT._saved)) {
      EXPORT._saved = {
        simTime: S.simTime,
        orbit: {
          cur: { theta: orbit.cur.theta, phi: orbit.cur.phi, radius: orbit.cur.radius, target: orbit.cur.target.clone() },
          goal: { theta: orbit.goal.theta, phi: orbit.goal.phi, radius: orbit.goal.radius, target: orbit.goal.target.clone() },
        },
      };
    }
    S.mode = 'export';
    orbit.enabled = false;
    orbit.dragging = null;
    canvas.style.cursor = 'default';
    resetLife(S);
    // reset weather-driven stateful bits & render frame 0
    renderAtTourTime(0, fps);
    EXPORT._frameIndex = 0;
    return { frames: EXPORT._frames };
  },
  async frame(i) {
    if (S.mode !== 'export' || EXPORT._runId !== 'tour') {
      // allow direct use? start a default run
      await EXPORT.begin('tour', { fps: EXPORT._fps || 60 });
    }
    const fps = EXPORT._fps;
    i = Math.max(0, Math.floor(Number(i) || 0));
    if (i === 0) {
      resetLife(S);
    }
    const t = i / fps;
    EXPORT._frameIndex = i;
    renderAtTourTime(t, fps);
    return true;
  },
  end() {
    S.mode = 'normal';
    orbit.enabled = true;
    EXPORT._runId = null;
    if (EXPORT._saved) {
      S.simTime = EXPORT._saved.simTime;
      const sv = EXPORT._saved.orbit;
      orbit.cur.theta = sv.cur.theta; orbit.cur.phi = sv.cur.phi; orbit.cur.radius = sv.cur.radius; orbit.cur.target.copy(sv.cur.target);
      orbit.goal.theta = sv.goal.theta; orbit.goal.phi = sv.goal.phi; orbit.goal.radius = sv.goal.radius; orbit.goal.target.copy(sv.goal.target);
      EXPORT._saved = null;
    }
    canvas.style.cursor = 'grab';
    lastRealTime = performance.now();
    setOrbitCameraFromState();
    camera.updateMatrixWorld();
    applyEnvironment(S.simTime, 1 / 60, S);
    renderScene();
  },
};
window.videoExport = EXPORT;

/* ================================================================== resize */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  computeRtSize();
  reflectRT.setSize(rtSize.w, rtSize.h);
  if (S.mode === 'normal') {
    stepNormal(0.001);
  } else if (EXPORT._frameIndex >= 0) {
    renderAtTourTime(EXPORT._frameIndex / EXPORT._fps, EXPORT._fps);
  }
}
window.addEventListener('resize', onResize);

/* ================================================================== debug helpers (no UI) */
window.__app = {
  S, orbit, camera, scene, renderer, weatherAt, tourCamera, TOUR_DURATION,
  setView(opts = {}) {
    for (const k of ['theta', 'phi', 'radius']) if (opts[k] !== undefined) { orbit.goal[k] = opts[k]; orbit.cur[k] = opts[k]; }
    if (opts.target) { orbit.goal.target.set(...opts.target); orbit.cur.target.set(...opts.target); }
    if (S.mode === 'normal') { setOrbitCameraFromState(); camera.updateMatrixWorld(); applyEnvironment(S.simTime, 0.016, S); renderScene(); }
  },
  setTime(t) { S.simTime = t; if (S.mode === 'normal') { applyEnvironment(t, 0.016, S); renderScene(); } },
  renderNow() { if (S.mode === 'normal') { setOrbitCameraFromState(); camera.updateMatrixWorld(); applyEnvironment(S.simTime, 0.016, S); renderScene(); } },
  info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
  async previewTour(t, fps = 60) {
    if (S.mode !== 'export') await EXPORT.begin('tour', { fps });
    return EXPORT.frame(Math.round(t * fps));
  },
  async seek(t, simFps = 30) {
    // deterministic preview helper: resets, simulates environment up to t, then renders t
    if (S.mode !== 'export') await EXPORT.begin('tour', { fps: 60 });
    resetLife(S);
    EXPORT._fps = 60;
    const n = Math.max(1, Math.ceil(t * simFps));
    for (let k = 1; k <= n; k++) {
      const tt = Math.min(t, k / simFps);
      S.simTime = tt; S.dt = 1 / simFps;
      tourCamera(tt, S, _tcam);
      camera.position.copy(_tcam.pos); camera.lookAt(_tcam.target);
      if (Math.abs(camera.fov - _tcam.fov) > 0.001) { camera.fov = _tcam.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
      applyEnvironment(tt, 1 / simFps, S);
    }
    renderAtTourTime(t, 60);
    EXPORT._frameIndex = Math.round(t * 60);
    return true;
  },
  async seekFree(t, view = {}, simFps = 20) {
    if (S.mode !== 'export') await EXPORT.begin('tour', { fps: 60 });
    resetLife(S);
    EXPORT._fps = 60;
    const n = Math.max(1, Math.ceil(t * simFps));
    for (let k = 1; k <= n; k++) {
      const tt = Math.min(t, k / simFps);
      S.simTime = tt; S.dt = 1 / simFps;
      const tc = Math.min(tt, TOUR_DURATION - 0.01);
      tourCamera(tc, S, _tcam);
      camera.position.copy(_tcam.pos); camera.lookAt(_tcam.target);
      camera.updateMatrixWorld();
      applyEnvironment(tt, 1 / simFps, S);
    }
    for (const k of ['theta', 'phi', 'radius']) if (view[k] !== undefined) { orbit.cur[k] = view[k]; orbit.goal[k] = view[k]; }
    const tg = view.target || [-0.2, 0.6, -1.2];
    orbit.cur.target.set(...tg); orbit.goal.target.set(...tg);
    setOrbitCameraFromState(); camera.updateMatrixWorld();
    S.simTime = t; S.dt = 0.016;
    applyEnvironment(t, 0.016, S);
    renderScene();
    return true;
  },
};

/* initial state & render */
setOrbitCameraFromState();
applyEnvironment(0, 0.016, S);
renderScene();
window.__sceneReady = true;
rafId = requestAnimationFrame(loop);
