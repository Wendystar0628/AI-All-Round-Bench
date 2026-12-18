import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PALETTE, WORLD } from './config.js';
import { GLOBAL_UNIFORMS } from './toon.js';
import {
  createSkyAndAtmosphere,
  createHarborWater,
  createQuayPuddles,
  createSunshowerRainbow,
  createSunshowerRain,
} from './waterAndSky.js';
import { createHarborBase } from './harborBase.js';
import { createHarborBuildings } from './buildings.js';
import { createHarborBoats } from './boats.js';
import { createHarborProps } from './props.js';
import { TOUR_DURATION, evaluateTourCamera } from './tour.js';

// Renderer setup (no UI overlays, crisp antialiasing, adaptable up to 3840x2160)
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true, // Helpful for reliable screenshots during export
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.fogColor);
scene.fog = new THREE.FogExp2(PALETTE.fogColor, 0.0052);

// Main camera framed so ALL 4 corners of the 44x44 square cutaway diorama breathe gracefully inside 16:9!
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.15, 360);
const HERO_POS = new THREE.Vector3(34.5, 23.0, 39.5);
const HERO_TARGET = new THREE.Vector3(-1.2, 1.2, -1.2);
camera.position.copy(HERO_POS);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HERO_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 2.8;
controls.maxDistance = 88.0;
controls.maxPolarAngle = Math.PI * 0.62; // Allow dipping slightly under waterline to admire cutaway!
controls.update();

// High-key, low-contrast Japanese anime sunshower lighting
const hemiLight = new THREE.HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGround, 1.15);
scene.add(hemiLight);

const sunDirVec = new THREE.Vector3(...WORLD.SUN_DIR).normalize();
const sunLight = new THREE.DirectionalLight(PALETTE.sunColor, 1.95);
sunLight.position.copy(sunDirVec).multiplyScalar(48);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 110;
const sBound = 29;
sunLight.shadow.camera.left = -sBound;
sunLight.shadow.camera.right = sBound;
sunLight.shadow.camera.top = sBound;
sunLight.shadow.camera.bottom = -sBound;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

// Soft cool teal back-fill to preserve airy high-key transparency in shadows
const fillLight = new THREE.DirectionalLight(0xaadce6, 0.58);
fillLight.position.set(28, 16, 26);
scene.add(fillLight);

// Assemble world modules
const sky = createSkyAndAtmosphere();
scene.add(sky.group);

const harborBase = createHarborBase();
scene.add(harborBase.group);

const buildings = createHarborBuildings();
scene.add(buildings.group);

const boats = createHarborBoats();
scene.add(boats.group);

const props = createHarborProps(boats);
scene.add(props.group);

const water = createHarborWater(renderer, WORLD.SIZE);
scene.add(water.waterMesh);
scene.add(water.cutawayGroup);

const puddles = createQuayPuddles(water.puddleRT, water.puddleMatrix);
scene.add(puddles);

const rainbow = createSunshowerRainbow();
scene.add(rainbow.mesh);

const rain = createSunshowerRain(760);
scene.add(rain);

// Responsive resize handling (supports up to 3840x2160)
function handleResize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', handleResize);

// Helper math functions for pure-time deterministic motion
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// Interactive proximity springs (reset cleanly on export begin!)
const interactiveState = {
  gullFlight: [0, 0, 0, 0],
  fishScatter: 0,
  fishNearTime: 0,
  fishWasNear: false,
  catLook: 0,
};

// Temporary math objects (avoid per-frame GC churn)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _boatPos = new THREE.Vector3();
const _boatTan = new THREE.Vector3();
const _wakeSample = new THREE.Vector3();
const _catWorld = new THREE.Vector3();
const _fishDir = new THREE.Vector3();

// Evaluate Boat 4's deterministic excursion progress u in [0, 1] for simulation time t
// Stays moored 0..31.5s, cruises smoothly around breakwater 31.5..62s (visible mid-wake during Shot 12 finale!)
function getBoat4Progress(t) {
  const cycle = ((t % 64.0) + 64.0) % 64.0;
  if (cycle < 31.5) return { moored: true, u: 0, speed: 0 };
  if (cycle > 62.5) return { moored: true, u: 0, speed: 0 };
  const raw = (cycle - 31.5) / 31.0; // 0 .. 1 over 31s
  const easedU = Math.min(1.0, 0.5 - 0.5 * Math.cos(raw * Math.PI));
  const speed = Math.sin(raw * Math.PI);
  return { moored: false, u: easedU, speed, raw };
}

// Compute gust intensity & front position sweeping diagonally from open sea (+x,-z) toward shore (-x,+z)
function getGustState(t) {
  // Calm breeze at opening; first gust hits harbor at t = 25.5..32.5s (aligned with Tour Shot 6!)
  if (t < 25.5) return { strength: 0.0, pos: -40.0 };
  const cycle = ((t - 25.5) % 28.0 + 28.0) % 28.0;
  if (cycle < 7.2) {
    const p = cycle / 7.2;
    const strength = Math.sin(p * Math.PI);
    const pos = 30.0 - p * 58.0; // sweeps diagonally across water -> quay -> nets -> hillside trees
    return { strength, pos };
  }
  return { strength: 0.0, pos: -40.0 };
}

// Master simulation update driven purely by deterministic time `t`
// When `isExport === true`, all proximity reactions are pure functions of `t` (FPS-independent!)
function updateWorld(t, dt, isExport = false) {
  GLOBAL_UNIFORMS.uTime.value = t;

  // 1. Slow drifting clouds & cloud darkening (occasional brief darkening triggers daytime lighthouse!)
  GLOBAL_UNIFORMS.uCloudOffset.value.set(t * 0.018, -t * 0.011);
  const cloudWave = 0.5 + 0.5 * Math.sin(t * 0.14 - 0.8);
  // Extra dramatic passing cloud dip around t = 52..57s (Tour Shot 11 lighthouse lights up once!)
  const lhCloudBump = smoothstep(50.0, 53.5, t % 60.0) * (1.0 - smoothstep(55.8, 58.8, t % 60.0));
  const cloudDim = clamp01(cloudWave * 0.42 + lhCloudBump * 0.72);
  GLOBAL_UNIFORMS.uCloudDim.value = cloudDim;

  // Modulate direct sun & hemisphere brightness subtly with passing cloud
  sunLight.intensity = 1.98 * (1.0 - cloudDim * 0.42);
  hemiLight.intensity = 1.15 * (1.0 - cloudDim * 0.14);

  // Daytime mini lighthouse beacon activates when cloud darkens deeply!
  const lhOn = smoothstep(0.62, 0.88, cloudDim);
  harborBase.lighthouse.beaconPivot.rotation.y = t * 1.45;
  harborBase.lighthouse.coneMat.uniforms.uIntensity.value = lhOn;
  harborBase.lighthouse.beaconPointLight.intensity = lhOn * 2.8;
  harborBase.lighthouse.beaconMat.color.setHex(lhOn > 0.2 ? 0xfff5be : 0xffe49c);

  // 2. Rain intensity cycling between drizzle and denser shower + faint cel rainbow when easing!
  const rainBase = 0.56 + 0.34 * Math.sin(t * 0.19 + 0.5);
  // Slight easing during cat/rainbow windows (~20..26s and ~49..58s mod 60)
  const modT = ((t % 60.0) + 60.0) % 60.0;
  const easeCat = smoothstep(19.0, 22.0, modT) * (1.0 - smoothstep(26.0, 29.0, modT));
  const easeBow = smoothstep(48.0, 51.5, modT) * (1.0 - smoothstep(57.0, 60.0, modT));
  const rainIntensity = Math.max(0.18, clamp01(rainBase - easeCat * 0.34 - easeBow * 0.32));
  GLOBAL_UNIFORMS.uRainIntensity.value = rainIntensity;
  GLOBAL_UNIFORMS.uWetness.value = 0.76 + rainIntensity * 0.24;

  // Rainbow floats faintly over the sea when rain briefly drops light!
  const bowTarget = clamp01(smoothstep(0.46, 0.22, rainIntensity) + easeBow * 0.72) * (1.0 - cloudDim * 0.35);
  rainbow.mat.uniforms.uOpacity.value = bowTarget;

  // 3. Gust traveling from sea (+x, -z) toward shore (-x, +z)
  const gust = getGustState(t);
  GLOBAL_UNIFORMS.uGustStrength.value = gust.strength;
  GLOBAL_UNIFORMS.uGustPos.value = gust.pos;

  // Helper returning local gust impulse at any world (x, z)
  const localGust = (wx, wz) => {
    if (gust.strength < 0.01) return 0;
    const diag = (wx - wz) * 0.707;
    return Math.exp(-Math.pow((diag - gust.pos) * 0.14, 2.0)) * gust.strength;
  };

  // Distant fishing boat steaming past outer misty breakwater
  sky.distBoat.position.x = -24.0 + (((t * 1.45) % 64.0) + 64.0) % 64.0;
  sky.distBoat.rotation.z = Math.sin(t * 1.4) * 0.025;

  // 4. Waiting room crooked clock hands tick slowly
  buildings.clock.minPivot.rotation.z = -(t * 0.05 + 1.8);
  buildings.clock.hourPivot.rotation.z = -(t * 0.004 + 2.6);

  // 5. Swaying underwater seaweed, seabed seagrass & hillside trees (react sequentially to gusts!)
  for (const sw of harborBase.seaweedMeshes) {
    sw.rotation.z = Math.sin(t * 1.55 + sw.userData.phase) * 0.24;
    sw.rotation.x = Math.cos(t * 1.1 + sw.userData.phase) * 0.14;
  }
  for (const gr of harborBase.grassMeshes) {
    gr.rotation.z = Math.sin(t * 1.85 + gr.userData.phase) * 0.20;
    gr.rotation.x = Math.cos(t * 1.25 + gr.userData.phase) * 0.12;
  }
  for (const tr of harborBase.hillsideTrees) {
    const gAmt = localGust(tr.worldX, tr.worldZ);
    tr.crown.rotation.z = Math.sin(t * 1.2 + tr.phase) * 0.03 + gAmt * (0.20 + 0.07 * Math.sin(t * 9.0 + tr.phase));
    tr.crown.rotation.x = Math.cos(t * 0.9 + tr.phase) * 0.02 + gAmt * 0.08;
  }

  // 6. Drying nets (with live sinusoidal billow ripple!), float-ball string, windsock & maritime pennant flags
  const netGust = localGust(-5.6, 15.6);
  props.netRack.netPivot.rotation.x = 0.08 + Math.sin(t * 1.9) * 0.05 + netGust * (0.42 + 0.12 * Math.sin(t * 10.5));
  props.netRack.floatPivot.rotation.x = 0.05 + Math.sin(t * 2.2 + 0.8) * 0.04 + netGust * (0.34 + 0.10 * Math.sin(t * 9.0));
  if (props.netRack.netMesh) {
    const np = props.netRack.netMesh.geometry.attributes.position;
    const bz = props.netRack.netMesh.userData.baseZ;
    for (let i = 0; i < np.count; i++) {
      const lx = np.getX(i);
      const ly = np.getY(i); // 0 top .. -1.75 bottom
      const pin = Math.min(1, -ly / 1.4);
      const amp = (0.04 + netGust * 0.16) * pin * pin;
      np.setZ(i, bz[i] + Math.sin(lx * 2.6 + t * (2.4 + netGust * 5.0) + ly * 2.1) * amp);
    }
    np.needsUpdate = true;
  }

  const sockGust = localGust(2.85, 18.6);
  props.windsock.sockPivot.rotation.z = -0.35 + Math.sin(t * 2.4) * 0.08 + sockGust * 0.42;
  props.windsock.sockPivot.rotation.y = Math.sin(t * 1.1) * 0.12 + sockGust * 0.28 * Math.sin(t * 7.2);
  props.windsock.sockSegs.forEach((seg, i) => {
    seg.position.y = Math.sin(t * (4.5 + sockGust * 6.0) - i * 0.85) * (0.012 + sockGust * 0.026) * (i / 3);
  });
  props.windsock.flagPivot.rotation.y = 0.18 + Math.sin(t * 3.1) * 0.14 + sockGust * 0.48 * Math.sin(t * 12.0);

  const bwGust = localGust(0.5, -15.0);
  props.bwFlag.sockPivot.rotation.z = -0.30 + Math.sin(t * 2.6 + 1.1) * 0.09 + bwGust * 0.45;
  props.bwFlag.flagPivot.rotation.y = 0.22 + Math.sin(t * 3.4 + 0.7) * 0.16 + bwGust * 0.50 * Math.sin(t * 13.0);

  // 7. Boat 4 Excursion & Pure-Function Historical V-Wake Trail!
  const b4State = getBoat4Progress(t);
  const b4 = boats.boats[3];
  if (b4State.moored) {
    b4.root.position.set(
      b4.basePos.x + Math.sin(t * 0.9 + b4.phase) * 0.03,
      Math.sin(t * 1.45 + b4.phase) * 0.045,
      b4.basePos.z + Math.cos(t * 0.75 + b4.phase) * 0.03
    );
    b4.root.rotation.set(
      Math.sin(t * 1.2 + b4.phase) * 0.022,
      b4.baseRotY + Math.sin(t * 0.65 + b4.phase) * 0.015,
      Math.cos(t * 1.35 + b4.phase) * 0.028
    );
    for (const br of boats.b4Ropes) br.rope.mesh.visible = true;
    // Fade wake array offscreen
    for (let i = 0; i < 10; i++) water.wakePoints[i].set(999, 999, 0, 0);
  } else {
    boats.excursionCurve.getPointAt(b4State.u, _boatPos);
    boats.excursionCurve.getTangentAt(b4State.u, _boatTan);
    b4.root.position.set(_boatPos.x, Math.sin(t * 2.8) * 0.055 + 0.03 * b4State.speed, _boatPos.z);
    // Boat bow is -Z: align -Z with tangent (+X, +Z) -> yaw = atan2(-tx, -tz)
    b4.root.rotation.set(
      -0.04 * b4State.speed,
      Math.atan2(-_boatTan.x, -_boatTan.z),
      Math.sin(t * 2.2) * 0.035
    );
    for (const br of boats.b4Ropes) br.rope.mesh.visible = false;

    // Sample 10 trailing wake rings purely as a function of time `t`
    for (let i = 0; i < 10; i++) {
      const tPrev = t - i * 0.55;
      const ps = getBoat4Progress(tPrev);
      if (ps.moored) {
        water.wakePoints[i].set(999, 999, 0, 0);
      } else {
        boats.excursionCurve.getPointAt(ps.u, _wakeSample);
        const age = i * 0.55;
        const r = 0.75 + age * 0.88;
        const fade = Math.max(0, 1.0 - age / 5.8) * ps.speed;
        water.wakePoints[i].set(_wakeSample.x, _wakeSample.z, r, fade);
      }
    }
  }

  // Helper returning wake wave boost at world (x, z) from Boat 4's trail!
  const wakeBoostAt = (wx, wz) => {
    let best = 0;
    for (let i = 0; i < 10; i++) {
      const wp = water.wakePoints[i];
      if (wp.w < 0.02) continue;
      const d = Math.hypot(wx - wp.x, wz - wp.y);
      const hit = Math.exp(-Math.pow((d - wp.z) * 0.55, 2.0)) * wp.w;
      if (hit > best) best = hit;
    }
    return best;
  };

  // 8. Moored Boats 1, 2, 3 gently bob (individual rhythms + wake surge rock!)
  for (let idx = 0; idx < 3; idx++) {
    const b = boats.boats[idx];
    const wHit = wakeBoostAt(b.basePos.x, b.basePos.z);
    const amp = 1.0 + wHit * 2.2;
    b.root.position.set(
      b.basePos.x + Math.sin(t * 0.85 + b.phase) * 0.03 * amp,
      Math.sin(t * (1.35 + idx * 0.17) + b.phase) * 0.042 * amp,
      b.basePos.z + Math.cos(t * 0.72 + b.phase) * 0.025 * amp
    );
    b.root.rotation.set(
      Math.sin(t * 1.15 + b.phase) * 0.018 * amp,
      b.baseRotY + Math.sin(t * 0.62 + b.phase) * 0.014 * amp,
      Math.cos(t * 1.42 + b.phase) * 0.028 * amp
    );
    // Subtle fender swing synced to boat roll (occasional soft contact with quay wall!)
    for (let fi = 0; fi < b.fenders.length; fi++) {
      b.fenders[fi].rotation.z = Math.sin(t * 1.42 + b.phase + fi * 0.5) * 0.08 * amp;
    }
    b.root.updateMatrixWorld(true);
  }
  b4.root.updateMatrixWorld(true);

  // Update mooring ropes so they droop softly toward water (darker wet mid-section) & tighten as boats bob!
  for (const rd of boats.ropes) {
    _v1.copy(rd.localBow).applyMatrix4(rd.boat.matrixWorld);
    const d = _v1.distanceTo(rd.shore);
    const sag = Math.max(0.24, 0.62 - (d - 3.6) * 0.18);
    rd.rope.update(_v1, rd.shore, sag);
  }
  if (b4State.moored) {
    for (const br of boats.b4Ropes) {
      _v1.copy(br.local).applyMatrix4(b4.root.matrixWorld);
      br.rope.update(_v1, br.shore, 0.24);
    }
  }

  // 9. Numbered mooring buoys bob & rock when Boat 4's wake hits them sequentially!
  for (const bu of props.buoys) {
    const wHit = wakeBoostAt(bu.basePos.x, bu.basePos.z);
    const amp = 1.0 + wHit * 3.1;
    bu.group.position.y = Math.sin(t * 1.85 + bu.phase) * 0.06 * amp;
    bu.group.rotation.z = Math.sin(t * 1.45 + bu.phase) * 0.08 * amp;
    bu.group.rotation.x = Math.cos(t * 1.6 + bu.phase) * 0.07 * amp;
  }

  // 10. Animated water drips: swell at edge with warm golden glint, detach & accelerate down + splash ripple!
  for (const dr of props.drips) {
    const ph = ((t * dr.speed + dr.phase) % 1.0 + 1.0) % 1.0;
    if (ph < 0.24) {
      const g = ph / 0.24;
      dr.mesh.position.set(dr.origin.x, dr.origin.y - g * 0.04, dr.origin.z);
      dr.mesh.visible = true;
      const s = 0.35 + g * 0.72;
      dr.mesh.scale.set(0.85 * s, 1.15 * s, 0.85 * s);
      if (dr.rip) dr.ripMat.opacity = 0;
    } else {
      const f = (ph - 0.24) / 0.76;
      const fallDist = Math.max(0.2, dr.origin.y - dr.landY);
      const yNow = dr.origin.y - 0.04 - f * f * fallDist * 1.4;
      dr.mesh.position.set(dr.origin.x, yNow, dr.origin.z);
      dr.mesh.visible = yNow > dr.landY + 0.04;
      const s = 0.75 + (1.0 - f) * 0.35;
      dr.mesh.scale.set(0.62 * s, 1.85 * s, 0.62 * s);
      if (dr.rip) {
        const hitT = clamp01((f - 0.78) / 0.22);
        dr.rip.scale.setScalar(0.5 + hitT * 3.4);
        dr.ripMat.opacity = hitT > 0.01 ? (1.0 - hitT) * 0.55 : 0;
      }
    }
  }

  // 11. Harbor Cat: shelters under skiff in heavier rain, strolls varied routes smoothly (zero teleports!) when rain eases, looks up at camera!
  const cat = props.cat;
  const tripIdx = Math.floor(t / 60.0) % cat.routes.length;
  let catPos = cat.home;
  let catYaw = 0.18;
  let catWalkPhase = 0;

  if (modT > 33.5 && modT < 59.5) {
    // One continuous smooth outing per 60s cycle (starts & ends cleanly at catHome under skiff!)
    const u = (modT - 33.5) / 26.0;
    const pt = cat.routes[tripIdx].getPointAt(u);
    const tan = cat.routes[tripIdx].getTangentAt(u);
    catPos = pt;
    catYaw = Math.atan2(tan.x, tan.z);
    // Run briskly home near the end before rain thickens!
    const pace = u > 0.78 ? 11.5 : 8.2;
    catWalkPhase = t * pace;
  }
  cat.group.position.copy(catPos);
  cat.group.rotation.y = catYaw;
  cat.bodyPivot.position.y = catWalkPhase > 0 ? Math.abs(Math.sin(catWalkPhase)) * 0.035 : 0;
  cat.legs.forEach((leg, i) => {
    leg.rotation.x = catWalkPhase > 0 ? Math.sin(catWalkPhase + (i % 2) * Math.PI) * 0.45 : 0;
  });
  cat.tailPivot.rotation.z = Math.sin(t * 2.2) * 0.25;

  // Cat glances up toward camera when zoomed close!
  const catDist = camera.position.distanceTo(catPos);
  const targetLook = catDist < 9.5 ? smoothstep(9.5, 5.0, catDist) : 0.0;
  if (isExport) {
    interactiveState.catLook = targetLook;
  } else {
    interactiveState.catLook += (targetLook - interactiveState.catLook) * Math.min(1, dt * 6.0);
  }
  cat.headPivot.rotation.x = -interactiveState.catLook * 0.48;
  if (interactiveState.catLook > 0.05) {
    _catWorld.copy(camera.position).sub(catPos);
    const desiredYaw = Math.atan2(_catWorld.x, _catWorld.z) - catYaw;
    const clamped = Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(desiredYaw), Math.cos(desiredYaw))));
    cat.headPivot.rotation.y = clamped * interactiveState.catLook;
  } else {
    cat.headPivot.rotation.y = Math.sin(t * 0.6) * 0.22;
  }

  // 12. Seagulls: 5 soaring, 3 perched (fly away when camera zooms close!)
  props.gulls.forEach((gu, idx) => {
    if (!gu.isPerched) {
      const a = t * gu.speed + gu.phase;
      const gx = gu.orbitCenter.x + Math.cos(a) * gu.orbitRX;
      const gz = gu.orbitCenter.z + Math.sin(a) * gu.orbitRZ;
      const gy = gu.orbitCenter.y + Math.sin(a * 2.0 + gu.phase) * 0.85;
      const nx = gu.orbitCenter.x + Math.cos(a + 0.05) * gu.orbitRX;
      const nz = gu.orbitCenter.z + Math.sin(a + 0.05) * gu.orbitRZ;
      gu.group.position.set(gx, gy, gz);
      gu.group.rotation.y = Math.atan2(nx - gx, nz - gz);
      gu.group.rotation.z = Math.sin(a) * 0.22;
      const flap = Math.sin(t * (idx % 2 === 0 ? 5.8 : 0.8) + gu.phase) * (idx % 2 === 0 ? 0.55 : 0.14);
      gu.wingL.rotation.set(0, 0, -flap);
      gu.wingR.rotation.set(0, 0, flap);
    } else {
      // Sync Boat 2 roof-railing gull (idx === 1) live to Boat 2 bobbing & rolling!
      if (idx === 1) {
        gu.perchPos.copy(boats.boats[1].roofPerch).applyMatrix4(boats.boats[1].root.matrixWorld);
      }
      const dist = camera.position.distanceTo(gu.perchPos);
      let flight;
      if (isExport) {
        // Pure-function takeoff during Tour Shot 3 (bollard gull index 0 takes flight at t = 14.2..16.5s!)
        flight = idx === 0 ? smoothstep(14.1, 16.5, modT) : smoothstep(8.2, 4.5, dist);
      } else {
        if (dist < 8.5) interactiveState.gullFlight[idx] = Math.min(1, interactiveState.gullFlight[idx] + dt * 1.15);
        else interactiveState.gullFlight[idx] = Math.max(0, interactiveState.gullFlight[idx] - dt * 0.35);
        flight = interactiveState.gullFlight[idx];
      }
      if (flight < 0.02) {
        if (gu.isWaterGull) {
          // Rest floating softly in harbor water surface with gentle wake ripple ring!
          const wBob = Math.sin(t * 1.55 + 1.1) * 0.036;
          gu.group.position.set(gu.perchPos.x, -0.025 + wBob, gu.perchPos.z);
          gu.group.rotation.set(Math.cos(t * 1.2) * 0.04, Math.sin(t * 0.38) * 0.45 + 0.8, Math.sin(t * 1.3) * 0.05);
          if (gu.waterRip) {
            const rp = ((t * 0.55) % 1.0 + 1.0) % 1.0;
            gu.waterRip.position.set(gu.perchPos.x, 0.026, gu.perchPos.z);
            gu.waterRip.scale.setScalar(0.85 + rp * 2.1);
            gu.waterRip.material.opacity = (1.0 - rp) * 0.48;
          }
        } else {
          const yOff = idx === 1 ? 0.08 : 0.10;
          gu.group.position.set(gu.perchPos.x, gu.perchPos.y + yOff, gu.perchPos.z);
          gu.group.rotation.set(
            idx === 1 ? boats.boats[1].root.rotation.x : 0,
            Math.sin(t * 0.45 + idx) * 0.35 + idx * 1.1,
            idx === 1 ? boats.boats[1].root.rotation.z : 0
          );
        }
        // Folded resting wings tucked cleanly backward along flanks (NOT straight up!)
        gu.wingL.rotation.set(0.18, -1.28, 0.32);
        gu.wingR.rotation.set(0.18, 1.28, -0.32);
      } else {
        if (gu.waterRip) gu.waterRip.material.opacity = 0;
        const lift = flight * 4.8;
        const arc = flight * 1.8;
        gu.group.position.set(
          gu.perchPos.x + Math.sin(arc) * 3.8 * flight,
          gu.perchPos.y + lift + Math.sin(t * 4.0) * 0.2,
          gu.perchPos.z - arc * 3.4
        );
        gu.group.rotation.set(-0.22 * (1 - flight), Math.atan2(Math.cos(arc) * 3.8, -3.4), 0.15 * flight);
        const flap = Math.sin(t * 14.0 + idx) * 0.85;
        gu.wingL.rotation.set(0, 0, -flap);
        gu.wingR.rotation.set(0, 0, flap);
      }
    }
  });

  // 13. Underwater fish school (scatters when camera nears water/cutaway, then gracefully regroups!)
  const fDist = camera.position.distanceTo(harborBase.fishCenter);
  const fNear = fDist < 17.5 && camera.position.y < 8.5;
  if (isExport) {
    const fTargetScatter = fNear ? smoothstep(17.5, 10.5, fDist) : 0.0;
    interactiveState.fishScatter = Math.max(
      fTargetScatter,
      smoothstep(49.8, 51.0, modT) * (1.0 - smoothstep(51.8, 53.0, modT))
    );
  } else {
    if (fNear) {
      if (!interactiveState.fishWasNear) interactiveState.fishNearTime = 0;
      interactiveState.fishNearTime += dt;
      interactiveState.fishWasNear = true;
    } else {
      interactiveState.fishWasNear = false;
      interactiveState.fishNearTime = 0;
    }
    // Scatter briskly for ~2.5s on approach, then slowly regroup even while viewer stays close!
    const fBurst = fNear
      ? smoothstep(0.0, 0.35, interactiveState.fishNearTime) * (1.0 - smoothstep(2.4, 5.2, interactiveState.fishNearTime))
      : 0.0;
    interactiveState.fishScatter += (fBurst - interactiveState.fishScatter) * Math.min(1, dt * 3.8);
  }
  for (const f of harborBase.fishes) {
    const a = t * f.orbitSpeed + f.orbitPhase;
    const base = _v2.set(
      harborBase.fishCenter.x + Math.cos(a) * f.orbitR,
      f.baseY + Math.sin(t * 1.4 + f.phase) * 0.14,
      harborBase.fishCenter.z + Math.sin(a) * (f.orbitR * 0.72)
    );
    _fishDir.copy(f.scatterDir).multiplyScalar(interactiveState.fishScatter * 2.65);
    base.add(_fishDir);
    // Keep strictly inside cutaway water bounds
    base.x = Math.max(9.5, Math.min(20.6, base.x));
    base.z = Math.max(-18.5, Math.min(19.8, base.z));
    base.y = Math.max(-2.7, Math.min(-0.4, base.y));
    f.pivot.position.copy(base);
    f.pivot.rotation.y = Math.atan2(-Math.sin(a) * f.orbitR, Math.cos(a) * f.orbitR * 0.72);
    f.tail.rotation.y = Math.sin(t * (9.0 + interactiveState.fishScatter * 12.0) + f.phase) * 0.42;
  }
}

function renderFrame() {
  // Update real planar reflections for harbor water & quay puddles before main draw!
  water.renderReflections(
    scene,
    camera,
    [rain, rainbow.mesh, sky.mistGroup, sky.godRayGroup], // Hide rain/mist/god-rays from reflection for crisp blocks
    [puddles]
  );
  renderer.render(scene, camera);
}

// --- Export Mode Control & window.videoExport Contract ---
let exportActive = false;
let lastRealTime = performance.now();
let simTime = 0;

window.videoExport = {
  runs: ['tour'],
  async begin(runId, opts = {}) {
    if (runId !== 'tour') throw new Error(`Unknown runId: ${runId}`);
    const fps = Number(opts.fps) > 0 ? Number(opts.fps) : 60;
    exportActive = true;
    controls.enabled = false;
    window.videoExport._fps = fps;
    window.videoExport._frames = Math.round(TOUR_DURATION * fps);
    interactiveState.gullFlight = [0, 0, 0, 0];
    interactiveState.fishScatter = 0;
    interactiveState.fishNearTime = 0;
    interactiveState.fishWasNear = false;
    interactiveState.catLook = 0;
    // Pre-update frame 0 immediately
    await window.videoExport.frame(0);
    return { frames: window.videoExport._frames };
  },
  async frame(i) {
    const fps = window.videoExport._fps || 60;
    const t = i / fps;
    const shot = evaluateTourCamera(t);
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    camera.position.set(shot.pos[0], shot.pos[1], shot.pos[2]);
    controls.target.set(shot.target[0], shot.target[1], shot.target[2]);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld(true);

    updateWorld(t, 1 / fps, true);
    renderFrame();
    return true;
  },
  end() {
    exportActive = false;
    controls.enabled = true;
    camera.fov = 38;
    camera.updateProjectionMatrix();
    camera.position.copy(HERO_POS);
    controls.target.copy(HERO_TARGET);
    controls.update();
    lastRealTime = performance.now();
  },
  _fps: 60,
  _frames: TOUR_DURATION * 60,
};

// Interactive real-time animation loop (pauses scene advancing while videoExport is active!)
function animate(now) {
  requestAnimationFrame(animate);
  if (exportActive) return;
  const dt = Math.min(0.05, Math.max(0.0, (now - lastRealTime) * 0.001));
  lastRealTime = now;
  simTime += dt;
  controls.update();
  updateWorld(simTime, dt, false);
  renderFrame();
}

// Initial deterministic frame draw
updateWorld(0, 0.016, false);
renderFrame();
requestAnimationFrame(animate);

// Expose minimal read-only debug hook ONLY for scratch verification scripts (does not affect scene or UI)
window.__harborDebug = {
  setView(pos, target, fov = 36) {
    controls.enabled = false;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(...pos);
    controls.target.set(...target);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld(true);
    renderFrame();
  },
  setTime(t, isExport = true) {
    simTime = t;
    updateWorld(t, 0.016, isExport);
    renderFrame();
  },
  resetHero() {
    controls.enabled = true;
    camera.fov = 38;
    camera.updateProjectionMatrix();
    camera.position.copy(HERO_POS);
    controls.target.copy(HERO_TARGET);
    controls.update();
    renderFrame();
  },
  getInfo() {
    return {
      simTime,
      exportActive,
      cloudDim: GLOBAL_UNIFORMS.uCloudDim.value,
      rainIntensity: GLOBAL_UNIFORMS.uRainIntensity.value,
      gustStrength: GLOBAL_UNIFORMS.uGustStrength.value,
      rainbowOpacity: rainbow.mat.uniforms.uOpacity.value,
      boat4Pos: boats.boats[3].root.position.toArray(),
      catPos: props.cat.group.position.toArray(),
      gull0Pos: props.gulls[0].group.position.toArray(),
    };
  },
};
