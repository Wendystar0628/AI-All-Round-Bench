import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, sstep, smooth01, easeInOut, easeOut, gauss, mod, mulberry32, canvasTexture,
  toon, basic, addBox, addCyl, addSphere, addGroup, addEdges, addOutline, mergeGeos, xform, tubeFromPoints,
  ctext, grunge, roundRect, PALETTE,
} from './utils.js';

const FONT_JP = '"Yu Gothic", "Yu Gothic UI", "Meiryo", "MS Gothic", sans-serif';
const TOP = 1.2;

/* ================================================================== small helpers */
function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
function angleLerp(a, b, t) {
  return a + wrapAngle(b - a) * t;
}
function polylineInfo(pts, u) {
  // pts: array of [x,z]; u 0..1 over total length; returns pos + direction
  let total = 0;
  const segl = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dx, dz); segl.push(l); total += l;
  }
  const target = clamp(u, 0, 1) * total;
  let acc = 0;
  for (let i = 0; i < segl.length; i++) {
    if (target <= acc + segl[i] || i === segl.length - 1) {
      const f = segl[i] > 1e-6 ? clamp((target - acc) / segl[i], 0, 1) : 0;
      const x = lerp(pts[i][0], pts[i + 1][0], f), z = lerp(pts[i][1], pts[i + 1][1], f);
      const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1];
      const dl = Math.hypot(dx, dz) || 1;
      return { x, z, dx: dx / dl, dz: dz / dl };
    }
    acc += segl[i];
  }
  const p = pts[pts.length - 1];
  return { x: p[0], z: p[1], dx: 1, dz: 0 };
}
function samplePath(pts, u) {
  // smooth-ish constant speed along polyline (u linear)
  return polylineInfo(pts, u);
}

/* ================================================================== fish */
function fishGeometry() {
  const paint = (g, r, gr, b) => {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = r; arr[i * 3 + 1] = gr; arr[i * 3 + 2] = b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const body = new THREE.SphereGeometry(0.09, 8, 6);
  body.scale(1.75, 0.62, 0.42);
  const tail = new THREE.ConeGeometry(0.075, 0.15, 4, 1);
  tail.rotateZ(-Math.PI / 2); // tip -> +x
  tail.scale(1, 0.42, 1.0);
  tail.translate(-0.235, 0, 0);
  const dorsal = new THREE.ConeGeometry(0.045, 0.08, 3, 1);
  dorsal.scale(1.5, 1, 0.4);
  dorsal.translate(0.01, 0.075, 0);
  const fin1 = new THREE.ConeGeometry(0.045, 0.09, 3, 1);
  fin1.rotateZ(-0.6); fin1.scale(1, 0.35, 1); fin1.translate(-0.02, -0.06, 0.07);
  paint(body, 1, 1, 1); paint(tail, 0.96, 0.97, 0.98); paint(dorsal, 0.93, 0.95, 0.96); paint(fin1, 0.95, 0.96, 0.97);
  // two tiny dark eyes (kept dark through the instance palette via vertex colours)
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.016, 6, 4);
    e.translate(0.098, 0.024, s * 0.032);
    paint(e, 0.10, 0.14, 0.16);
    eyes.push(e);
  }
  return mergeGeos([body, tail, dorsal, fin1, ...eyes]);
}

function buildFish(S) {
  const schools = [
    { cx: 8.15, cy: -0.92, cz: 0.2, rx: 0.58, rz: 1.3, count: 24, speed: 0.26, dir: 1, phase: 0.3, yspread: 0.22, seed: 11 },
    { cx: 6.55, cy: -1.15, cz: -3.05, rx: 1.1, rz: 0.72, count: 16, speed: 0.22, dir: -1, phase: 2.1, yspread: 0.18, seed: 23 },
    { cx: -2.75, cy: -0.82, cz: 0.8, rx: 0.55, rz: 1.0, count: 10, speed: 0.28, dir: 1, phase: 4.0, yspread: 0.16, seed: 37 },
    { cx: 8.95, cy: -0.7, cz: 2.15, rx: 0.34, rz: 0.85, count: 10, speed: 0.30, dir: -1, phase: 1.2, yspread: 0.16, seed: 41 },
  ];
  let total = 0;
  schools.forEach((s) => { total += s.count; });
  const geo = fishGeometry();
  geo.computeVertexNormals();
  const mat = new THREE.MeshToonMaterial({ color: new THREE.Color('#ffffff'), vertexColors: true, emissive: new THREE.Color('#0f363d'), emissiveIntensity: 0.36 });
  const inst = new THREE.InstancedMesh(geo, mat, total);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.frustumCulled = false;
  inst.castShadow = false; inst.receiveShadow = false;
  S.scene.add(inst);
  const rng = mulberry32(990);
  const fish = [];
  const col = new THREE.Color();
  let idx = 0;
  const palette = ['#dff3f3', '#b9e6e8', '#88d6da', '#f2e3ad', '#f3b066', '#9edcc4', '#84cde0', '#f6cf86'];
  for (const sc of schools) {
    sc.list = [];
    for (let i = 0; i < sc.count; i++) {
      const f = {
        school: sc, i,
        ang: (i / sc.count) * TAU + (rng() - 0.5) * 0.5,
        rf: 0.55 + rng() * 0.55,
        yoff: (rng() - 0.5) * 2 * sc.yspread,
        phase: rng() * TAU,
        sp: 0.82 + rng() * 0.36,
        size: 0.86 + rng() * 0.56,
        wob: rng() * 3,
      };
      sc.list.push(f); fish.push(f);
      const c = palette[Math.floor(rng() * palette.length)];
      col.set(c);
      inst.setColorAt(idx, col);
      idx++;
    }
  }
  inst.instanceColor.needsUpdate = true;
  S.fish = { inst, schools, dummy: new THREE.Object3D(), total };
  S.fishScare = schools.map(() => 0);
}

function updateFish(t, dt, S) {
  const F = S.fish;
  if (!F) return;
  const { inst, schools, dummy } = F;
  const cam = S.camera ? S.camera.position : null;
  let idx = 0;
  schools.forEach((sc, si) => {
    let target = 0;
    if (cam) {
      const cx = sc.cx + Math.sin(t * 0.11 + sc.phase) * 0.25;
      const cy = sc.cy + Math.sin(t * 0.23 + sc.phase) * 0.06;
      const cz = sc.cz + Math.cos(t * 0.09 + sc.phase * 1.3) * 0.35;
      const d = Math.hypot(cam.x - cx, cam.y - cy, cam.z - cz);
      target = sstep(7.8, 5.7, d);
    }
    const cur = S.fishScare[si];
    const k = Math.min(1, dt * (target > cur ? 5.0 : 0.34));
    S.fishScare[si] = cur + (target - cur) * k;
    const scare = S.fishScare[si];
    const cx = sc.cx + Math.sin(t * 0.11 + sc.phase) * 0.25;
    const cy = sc.cy + Math.sin(t * 0.23 + sc.phase) * 0.06;
    const cz = sc.cz + Math.cos(t * 0.09 + sc.phase * 1.3) * 0.35;
    const radMul = 1.0 + scare * 1.55;
    const spMul = 1.0 + scare * 2.6;
    for (const f of sc.list) {
      const a = f.ang + sc.dir * sc.speed * spMul * f.sp * t + Math.sin(t * 0.4 + f.wob) * 0.12;
      const rr = f.rf * radMul * (1 + scare * 0.18 * Math.sin(f.wob * 3 + t * 2.2));
      const x = cx + Math.cos(a) * sc.rx * rr + Math.sin(t * 0.7 + f.wob) * 0.06 * (1 + scare);
      const z = cz + Math.sin(a) * sc.rz * rr + Math.cos(t * 0.6 + f.wob * 1.3) * 0.06 * (1 + scare);
      const y = clamp(cy + f.yoff * (1 + scare * 0.8) + Math.sin(t * 0.9 + f.phase) * 0.05, -1.7, -0.48);
      // heading tangent
      const a2 = a + 0.06 * sc.dir;
      const x2 = cx + Math.cos(a2) * sc.rx * rr, z2 = cz + Math.sin(a2) * sc.rz * rr;
      let tx = x2 - x, tz = z2 - z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      // when scattering, add outward dash direction blend
      if (scare > 0.02) {
        let ox = Math.cos(a), oz = Math.sin(a);
        const ol = Math.hypot(ox, oz) || 1;
        tx = lerp(tx, ox, 0.35 * scare); tz = lerp(tz, oz, 0.35 * scare);
      }
      const yaw = Math.atan2(-tz, tx);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, Math.sin(t * 1.6 + f.phase) * 0.1);
      dummy.scale.setScalar(f.size);
      dummy.updateMatrix();
      inst.setMatrixAt(idx++, dummy.matrix);
    }
  });
  inst.instanceMatrix.needsUpdate = true;
}

/* ================================================================== seagulls */
function makeWingGeo(pts) {
  // pts: list of [x,z] polygon triangles (fan)
  const pos = [], nor = [], uv = [];
  for (const [x, z] of pts) { pos.push(x, 0, z); nor.push(0, 1, 0); uv.push(x, z); }
  const idx = [];
  for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function buildGull(S, opts = {}) {
  const { scale = 1.0 } = opts;
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const white = toon('#f7f5ec', { side: THREE.DoubleSide });
  const gray = toon('#a9bdc3', { side: THREE.DoubleSide });
  const grayD = toon('#455c64', { side: THREE.DoubleSide });
  const dark = toon('#2c3d43');
  const orange = toon('#ef9b3d');
  // body
  const body = new THREE.Group();
  g.add(body);
  const torso = addSphere(body, 1, white, 0, 0, 0, { sx: 0.2, sy: 0.085, sz: 0.092, ws: 12, hs: 8, outline: 0.09 });
  const chest = addSphere(body, 1, white, -0.02, -0.012, 0, { sx: 0.16, sy: 0.078, sz: 0.082, ws: 10, hs: 7, cast: false });
  addSphere(body, 1, gray, 0.02, 0.062, 0, { sx: 0.17, sy: 0.04, sz: 0.08, ws: 10, hs: 6, cast: false });
  // tail
  {
    const tg = makeWingGeo([[-0.15, 0], [-0.36, 0.085], [-0.32, 0.0], [-0.36, -0.085]]);
    const tm = new THREE.Mesh(tg, gray); body.add(tm);
    addOutline(tm, 0.02, '#17373e');
  }
  // neck + head
  const head = new THREE.Group();
  head.position.set(0.19, 0.055, 0);
  body.add(head);
  addSphere(head, 1, white, 0.0, 0.0, 0, { sx: 0.075, sy: 0.068, sz: 0.064, ws: 12, hs: 8, outline: 0.09 });
  for (const s of [-1, 1]) {
    addSphere(head, 0.018, dark, 0.061, 0.022, s * 0.037, { sx: 0.85, sy: 1.0, sz: 0.8, ws: 8, hs: 6, cast: false });
    addSphere(head, 0.006, basic('#ffffff'), 0.075, 0.029, s * 0.034, { ws: 6, hs: 5, cast: false });
  }
  // beak
  const beak = new THREE.ConeGeometry(0.027, 0.1, 7, 1);
  beak.rotateZ(-Math.PI / 2);
  const bm = new THREE.Mesh(beak, orange); bm.position.set(0.115, -0.005, 0); bm.castShadow = true; addOutline(bm, 0.012, '#17373e'); head.add(bm);
  addSphere(head, 0.014, toon('#d75a45'), 0.105, -0.022, 0, { cast: false, ws: 6, hs: 5 });
  // wings
  const innerPts = [[0.075, 0.0], [-0.065, 0.01], [-0.03, 0.25], [0.09, 0.24]];
  const outerPts = [[0.09, 0.24], [-0.03, 0.25], [-0.055, 0.38], [-0.02, 0.5], [0.035, 0.48], [0.065, 0.36]];
  const tipPts = [[0.035, 0.48], [-0.02, 0.5], [-0.062, 0.6], [0.0, 0.56]];
  const wingR = new THREE.Group();
  wingR.position.set(0.0, 0.035, 0.075);
  const wgInner = makeWingGeo(innerPts), wgOuter = makeWingGeo(outerPts), wgTip = makeWingGeo(tipPts);
  const im = new THREE.Mesh(wgInner, white); wingR.add(im);
  const om = new THREE.Mesh(wgOuter, gray); wingR.add(om);
  const tm2 = new THREE.Mesh(wgTip, grayD); wingR.add(tm2);
  // thin leading edge ink
  addOutline(im, 0.02, '#1a3a40');
  addOutline(om, 0.018, '#1a3a40');
  body.add(wingR);
  const wingL = new THREE.Group();
  wingL.position.set(0.0, 0.035, -0.075);
  wingL.scale.z = -1;
  const imL = new THREE.Mesh(wgInner, white); wingL.add(imL);
  const omL = new THREE.Mesh(wgOuter, gray); wingL.add(omL);
  const tm3 = new THREE.Mesh(wgTip, grayD); wingL.add(tm3);
  addOutline(imL, 0.02, '#1a3a40');
  addOutline(omL, 0.018, '#1a3a40');
  body.add(wingL);
  // folded-wing feather panels shown while perched
  const folded = new THREE.Group();
  for (const s of [-1, 1]) {
    addSphere(folded, 1, gray, -0.04, 0.03, s * 0.078, { sx: 0.165, sy: 0.045, sz: 0.032, ws: 10, hs: 6, cast: false, outline: 0.05 });
  }
  folded.visible = false;
  body.add(folded);
  // legs (for perched gulls)
  const legs = new THREE.Group();
  for (const lz of [-0.045, 0.045]) {
    addCyl(legs, 0.011, 0.011, 0.12, 5, orange, 0.0, -0.14, lz, { rotZ: 0.15 });
    addBox(legs, 0.07, 0.012, 0.03, orange, 0.02, -0.2, lz, { cast: false });
  }
  body.add(legs);
  g.scale.setScalar(scale);
  g.userData = { body, head, wingR, wingL, legs, torso, baseScale: scale, folded };
  return g;
}

function orbitPos(st, t) {
  const a = st.phase + st.dir * st.speed * t;
  const cx = st.cx + Math.sin(t * 0.07 + st.phase) * 0.9;
  const cz = st.cz + Math.cos(t * 0.055 + st.phase * 1.3) * 0.8;
  return new THREE.Vector3(
    cx + Math.cos(a) * st.rx,
    st.y + Math.sin(t * 0.45 + st.phase * 2.1) * st.bob + Math.sin(a * 2.0 + st.phase) * 0.25,
    cz + Math.sin(a) * st.rz
  );
}

function buildGulls(S) {
  const gulls = [];
  const flyers = [
    { cx: 0.5, cz: -1.0, rx: 6.6, rz: 5.1, y: 6.4, speed: 0.19, dir: 1, phase: 0.2, bob: 0.5, scale: 1.08 },
    { cx: 1.5, cz: 0.2, rx: 4.6, rz: 3.6, y: 5.0, speed: -0.27, dir: -1, phase: 2.3, bob: 0.4, scale: 0.96 },
    { cx: -0.5, cz: -2.5, rx: 8.2, rz: 4.2, y: 7.9, speed: 0.15, dir: 1, phase: 4.2, bob: 0.7, scale: 1.12 },
    { cx: 2.2, cz: -2.0, rx: 3.5, rz: 2.9, y: 1.25, speed: 0.33, dir: 1, phase: 2.8, bob: 0.42, scale: 0.82, low: true },
    { cx: 2.8, cz: -3.2, rx: 5.4, rz: 4.0, y: 4.1, speed: -0.23, dir: -1, phase: 1.2, bob: 0.5, scale: 1.0 },
    { cx: -2.0, cz: 1.0, rx: 5.3, rz: 5.4, y: 8.6, speed: 0.17, dir: 1, phase: 5.4, bob: 0.6, scale: 0.9 },
  ];
  flyers.forEach((st, i) => {
    const g = buildGull(S, { scale: st.scale });
    g.userData.mode = 'flying';
    delete g.userData.st;
    g.userData.fly = st;
    g.userData.phase = st.phase * 1.7 + i;
    S.scene.add(g);
    S.markReflect(g);
    gulls.push(g);
  });
  // perched gulls
  const perchDefs = [
    {
      pos: new THREE.Vector3(3.82, 1.905 + 0.12, 4.42), yaw: -0.92, phase: 0.3, floating: false,
      scareDist: 2.6, flyBlend: 1.9, landBlend: 2.2, flyDur: 34, tourTake: 12.5,
      orbit: { cx: 2.5, cz: 2.9, rx: 2.9, rz: 2.4, y: 4.0, speed: 0.42, dir: 1, phase: 1.0, bob: 0.35 },
    },
    {
      pos: new THREE.Vector3(-2.86, 1.62 + 0.115, -1.03), yaw: -0.5, phase: 1.7, floating: false,
      scareDist: 2.6, flyBlend: 1.7, landBlend: 2.0, flyDur: 34,
      orbit: { cx: -2.0, cz: -1.0, rx: 5.2, rz: 4.2, y: 7.2, speed: -0.22, dir: -1, phase: 2.2, bob: 0.5 },
    },
    {
      pos: new THREE.Vector3(0.72, 0.07, -2.95), yaw: -0.78, phase: 2.6, floating: true,
      scareDist: 2.5, flyBlend: 1.6, landBlend: 2.2, flyDur: 32,
      orbit: { cx: 2.6, cz: -2.2, rx: 5.0, rz: 4.2, y: 4.8, speed: 0.24, dir: 1, phase: 4.5, bob: 0.45 },
    },
  ];
  const rng = mulberry32(310);
  perchDefs.forEach((pd, i) => {
    const g = buildGull(S, { scale: 0.92 + i * 0.05 });
    g.position.copy(pd.pos);
    g.rotation.y = pd.yaw;
    const st = { ...pd, mode: 'perch', t0: -100, t1: -100, phase: pd.phase, perchYaw: pd.yaw };
    g.userData = { ...g.userData, mode: 'perch', st, phase: rng() * 6, yaw: pd.yaw };
    g.userData.legs.visible = true;
    S.scene.add(g);
    S.markReflect(g);
    if (pd.floating) {
      const mkRing = (r0, r1, y) => {
        const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 26),
          new THREE.MeshBasicMaterial({ color: new THREE.Color('#eefaf6'), transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        m.rotation.x = -Math.PI / 2; m.position.set(pd.pos.x, y, pd.pos.z); m.renderOrder = 4;
        S.scene.add(m); return m;
      };
      g.userData.ring1 = mkRing(0.15, 0.185, 0.029);
      g.userData.ring2 = mkRing(0.23, 0.255, 0.0285);
    }
    gulls.push(g);
  });
  S.gulls = gulls;
  S.perchGulls = gulls.slice(flyers.length);
}

function updateGull(g, t, dt, S, isFirstUpdate) {
  const u = g.userData;
  const st = u.st;
  const body = u.body, head = u.head, wingR = u.wingR, wingL = u.wingL, legs = u.legs;
  const cam = S.camera ? S.camera.position : new THREE.Vector3(50, 50, 50);
  // ---------- flying gulls (no st)
  if (!u.st) {
    const p = orbitPos(u, t);
    const p2 = orbitPos(u, t + 0.05);
    const vx = p2.x - p.x, vz = p2.z - p.z;
    const yaw = Math.atan2(-vz, vx);
    g.position.copy(p);
    g.rotation.y = yaw;
    const lead = u.low ? 0.22 : 0.4;
    g.rotation.x = lerp(g.rotation.x, -u.dir * lead - (u.low ? 0.15 : 0), 0.08);
    g.rotation.z = Math.sin(t * 0.55 + u.phase) * 0.07 * (u.low ? 0.4 : 1);
    const flapActive = smooth01((Math.sin(t * 0.42 + u.phase * 2.1) + 0.25) / 0.7);
    let amp = 0.50 * flapActive;
    if (u.low) amp = 0.38 * (0.35 + 0.65 * flapActive) + 0.12;
    const f = 0.10 + Math.sin(t * (u.low ? 6.5 : 8.4) + u.phase * 1.3) * amp + Math.sin(t * 0.9 + u.phase) * 0.05;
    wingR.rotation.x = -f; wingL.rotation.x = f;
    wingR.rotation.y = 0; wingL.rotation.y = 0;
    wingR.position.z = 0.075; wingL.position.z = -0.075;
    legs.visible = false;
    head.rotation.y = Math.sin(t * 0.7 + u.phase) * 0.22;
    head.rotation.z = Math.sin(t * 0.5 + u.phase * 1.3) * 0.08;
    body.position.y = Math.sin(t * 1.4 + u.phase) * 0.015;
    if (isFirstUpdate) { g.rotation.x = -u.dir * lead; }
    return;
  }
  // ---------- perched gulls with state machine
  const floating = st.floating;
  // every so often a resting gull half-opens its wings to stretch / preen
  const stretchCyc = mod((t + st.phase * 4.7) / (9.5 + st.phase * 1.6), 1);
  const stretch = stretchCyc < 0.075 ? Math.sin(Math.PI * stretchCyc / 0.075) : 0;
  const baseY = st.pos.y;
  const bobbing = floating ? Math.sin(t * 1.15 + st.phase) * 0.03 : 0;
  const perchPos = new THREE.Vector3(st.pos.x, baseY + bobbing, st.pos.z);
  // scare trigger
  if (st.mode === 'perch') {
    const d = cam.distanceTo(new THREE.Vector3(perchPos.x, perchPos.y + 0.1, perchPos.z));
    const tourTrigger = (S.mode === 'export' || S.mode === 'normal') && st.tourTake !== undefined && t >= st.tourTake;
    if (d < st.scareDist || (st.tourTake !== undefined && S.mode !== 'normal' && tourTrigger)) {
      st.mode = 'flyout'; st.t0 = t; st.scaredFrom = d;
    }
  } else if (st.mode === 'flyout') {
    if (t - st.t0 >= st.flyBlend) st.mode = 'flying';
  } else if (st.mode === 'flying') {
    if (t - st.t0 > st.flyDur) {
      const d = cam.distanceTo(st.pos);
      if (d > st.scareDist + 1.2 && Math.abs(wrapAngle(st.perchYaw)) >= 0) { st.mode = 'landing'; st.t1 = t; }
    }
  } else if (st.mode === 'landing') {
    if (t - st.t1 >= st.landBlend) { st.mode = 'perch'; u.yaw = st.perchYaw; }
  }
  // compute target position/orientation
  const orb = orbitPos(st.orbit, t);
  const orb2 = orbitPos(st.orbit, t + 0.05);
  const ovx = orb2.x - orb.x, ovz = orb2.z - orb.z;
  const orbitYaw = Math.atan2(-ovz, ovx);
  let pos = new THREE.Vector3(), yaw = orbitYaw, roll = -st.orbit.dir * 0.32, pitch = 0, fold = 0, flapBoost = 0;
  if (st.mode === 'perch') {
    pos.copy(perchPos); yaw = st.perchYaw; roll = floating ? Math.sin(t * 0.8 + st.phase) * 0.04 : 0; fold = 1 - stretch * 0.85;
  } else if (st.mode === 'flyout') {
    const k = easeOut(clamp((t - st.t0) / st.flyBlend, 0, 1));
    pos.copy(perchPos).lerp(orb, k);
    pos.y += Math.sin(k * Math.PI) * 1.15 + k * 0.2;
    yaw = angleLerp(st.perchYaw, orbitYaw, smooth01(k * 1.2));
    roll = lerp(0, -st.orbit.dir * 0.32, k);
    fold = clamp(1 - k * 2.1, 0, 1);
    flapBoost = 1;
  } else if (st.mode === 'flying') {
    pos.copy(orb); fold = 0; flapBoost = 0;
  } else if (st.mode === 'landing') {
    const k = easeInOut(clamp((t - st.t1) / st.landBlend, 0, 1));
    pos.copy(orb).lerp(perchPos, k);
    pos.y += Math.sin(k * Math.PI) * 0.75;
    yaw = angleLerp(orbitYaw, st.perchYaw, smooth01(k));
    roll = lerp(-st.orbit.dir * 0.32, 0, k);
    fold = clamp((k - 0.55) * 2.4, 0, 1);
    flapBoost = 0.8;
  }
  g.position.copy(pos);
  u.yaw = (st.mode === 'flying' || st.mode === 'perch' && false) ? yaw : angleLerp(u.yaw ?? yaw, yaw, min1(dt * 7));
  g.rotation.y = u.yaw;
  g.rotation.x = roll;
  g.rotation.z = pitch + (floating && st.mode === 'perch' ? Math.sin(t * 0.9 + st.phase) * 0.03 : 0);

  // wings
  const phase = u.phase + st.phase * 2.2;
  let active;
  if (flapBoost > 0.01) {
    active = flapBoost;
  } else {
    active = smooth01((Math.sin(t * 0.45 + phase * 2.0) + 0.22) / 0.7);
  }
  const flapSpeed = flapBoost > 0.01 ? 12.5 : 8.6;
  const amp = 0.52 * active;
  let f = 0.1 + Math.sin(t * flapSpeed + phase * 1.3) * amp + Math.sin(t * 0.8 + phase) * 0.05;
  if (st.mode === 'perch') f = 0.05 + Math.sin(t * 1.1 + phase) * 0.02 + stretch * 0.48;
  wingR.rotation.x = -f; wingL.rotation.x = f;
  // fold wings backwards
  wingR.rotation.y = -1.12 * fold;
  wingL.rotation.y = 1.12 * fold;
  wingR.position.z = lerp(0.075, 0.06, fold);
  wingL.position.z = lerp(-0.075, -0.06, fold);
  // tuck a little while folded
  wingR.scale.set(1, 1, lerp(1.0, 0.8, fold));
  wingL.scale.set(1, 1, -lerp(1.0, 0.8, fold));
  u.folded.visible = fold > 0.55;
  legs.visible = st.mode === 'perch';
  if (st.floating && u.ring1) {
    const vis = clamp((fold - 0.15) / 0.65, 0, 1);
    const wk = wakeInfluence(S, t, st.pos.x, st.pos.z);
    const p1 = 0.5 + 0.5 * Math.sin(t * 1.25 + st.phase);
    const p2 = 0.5 + 0.5 * Math.sin(t * 1.25 + st.phase - 1.4);
    u.ring1.scale.setScalar(0.9 + 0.16 * p1 + wk * 0.4);
    u.ring1.material.opacity = (0.06 + 0.16 * p1 + wk * 0.22) * vis;
    u.ring2.scale.setScalar(1.15 + 0.18 * p2 + wk * 0.45);
    u.ring2.material.opacity = (0.04 + 0.11 * p2 + wk * 0.16) * vis;
    u.ring1.visible = vis > 0.02; u.ring2.visible = vis > 0.02;
  }
  body.position.y = (st.mode === 'flying' || st.mode === 'perch') ? Math.sin(t * 1.5 + phase) * 0.012 : 0;

  // head: look at the camera when perched / hovering; otherwise occasional look-around
  let lookW = 0;
  if (st.mode === 'perch' || st.mode === 'landing') {
    const cp = S.camera ? S.camera.position : null;
    if (cp) {
      const d = Math.hypot(cp.x - pos.x, cp.y - pos.y, cp.z - pos.z);
      lookW = clamp(1.15 - d / 9.0, 0, 1);
      if (d < st.scareDist + 1.5) lookW = 1;
    }
  }
  if (st.mode === 'perch') {
    const cp = S.camera ? S.camera.position : null;
    let ly = Math.sin(t * 0.7 + phase) * 0.3, lz = Math.sin(t * 0.5 + phase * 1.4) * 0.1;
    if (cp) {
      const wdx = cp.x - pos.x, wdz = cp.z - pos.z, wdy = cp.y - (pos.y + 0.12);
      const worldAng = Math.atan2(-wdz, wdx);
      const rel = clamp(wrapAngle(worldAng - g.rotation.y), -1.05, 1.05);
      const pitchA = clamp(Math.atan2(wdy, Math.hypot(wdx, wdz)), -0.55, 0.65);
      ly = lerp(ly, rel * 0.8, smooth01(lookW));
      lz = lerp(lz, pitchA * 0.8, smooth01(lookW));
      // tiny curious head tilt when camera is close
      head.rotation.x = lerp(0, Math.sin(t * 0.9 + phase) * 0.12, lookW);
    }
    head.rotation.y = ly; head.rotation.z = lz + 0.06;
  } else {
    head.rotation.y = Math.sin(t * 0.8 + phase) * 0.25;
    head.rotation.z = Math.sin(t * 0.6 + phase * 1.2) * 0.1;
    head.rotation.x = 0;
  }
}
function min1(v) { return Math.max(-1, Math.min(1, v)); }

/* ================================================================== harbor cat */
function buildCat(S) {
  const root = new THREE.Group();
  root.name = 'harborCat';
  const furW = toon('#f2ead8');
  const furO = toon('#d98b50');
  const furD = toon('#5d544b');
  const pink = toon('#e8a49c');
  const eye = toon('#8fbf74');
  const pose = new THREE.Group();
  root.add(pose);
  const body = new THREE.Group();
  pose.add(body);
  // torso & patches
  addSphere(body, 1, furW, 0, 0.02, 0, { sx: 0.26, sy: 0.115, sz: 0.11, ws: 14, hs: 9, outline: 0.085 });
  addSphere(body, 1, furW, 0.17, 0.02, 0, { sx: 0.115, sy: 0.11, sz: 0.1, ws: 10, hs: 7, cast: false });
  addSphere(body, 1, furO, -0.11, 0.075, 0.035, { sx: 0.135, sy: 0.075, sz: 0.085, ws: 10, hs: 7, cast: false });
  addSphere(body, 1, furD, 0.05, 0.09, -0.045, { sx: 0.095, sy: 0.055, sz: 0.07, ws: 9, hs: 6, cast: false });
  addSphere(body, 1, furO, -0.18, 0.04, -0.04, { sx: 0.09, sy: 0.085, sz: 0.085, ws: 9, hs: 6, cast: false });
  // chest ruff
  addSphere(body, 1, furW, 0.21, -0.035, 0, { sx: 0.075, sy: 0.085, sz: 0.085, ws: 9, hs: 6, cast: false });
  // head
  const head = new THREE.Group();
  head.position.set(0.295, 0.105, 0);
  body.add(head);
  addSphere(head, 1, furW, 0, 0, 0, { sx: 0.105, sy: 0.095, sz: 0.1, ws: 14, hs: 9, outline: 0.11 });
  // calico head patches
  addSphere(head, 1, furO, -0.01, 0.052, 0.038, { sx: 0.075, sy: 0.055, sz: 0.062, ws: 9, hs: 6, cast: false });
  addSphere(head, 1, furD, -0.035, 0.035, -0.055, { sx: 0.055, sy: 0.062, sz: 0.05, ws: 8, hs: 5, cast: false });
  // ears
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.045, 0.085, 4, 1);
    const em = new THREE.Mesh(ear, s > 0 ? furO : furD);
    em.position.set(-0.01, 0.095, s * 0.062);
    em.rotation.x = -s * 0.22; em.rotation.z = -0.08;
    em.castShadow = true; addOutline(em, 0.012); head.add(em);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.05, 3, 1), pink);
    inner.position.set(0.002, 0.088, s * 0.06); inner.rotation.x = -s * 0.22; inner.scale.set(0.5, 1, 1); head.add(inner);
  }
  // muzzle, nose, eyes
  addSphere(head, 1, furW, 0.078, -0.032, 0, { sx: 0.055, sy: 0.04, sz: 0.055, ws: 9, hs: 6, cast: false });
  addSphere(head, 0.016, pink, 0.126, -0.02, 0, { sx: 0.8, sy: 0.65, sz: 1.0, ws: 6, hs: 5, cast: false });
  for (const s of [-1, 1]) {
    addSphere(head, 0.024, eye, 0.082, 0.022, s * 0.048, { sx: 0.5, sy: 1.0, sz: 0.85, ws: 8, hs: 6, cast: false });
    addSphere(head, 0.012, toon('#243238'), 0.094, 0.022, s * 0.048, { sx: 0.35, sy: 1.25, sz: 0.48, ws: 6, hs: 5, cast: false });
  }
  // whiskers
  const whiskerMat = basic('#f7f2e6', { transparent: true, opacity: 0.85 });
  for (const s of [-1, 1]) for (const k of [0, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0015, 0.14, 3), whiskerMat);
    w.position.set(0.105, -0.032 + k * 0.014, s * 0.078);
    w.rotation.set(s * 0.35, s * 0.4, -0.2 + k * 0.25);
    head.add(w);
  }
  // legs attached to body
  const legs = {};
  const legPos = { FL: [0.16, -0.08, 0.062], FR: [0.16, -0.08, -0.062], BL: [-0.15, -0.085, 0.068], BR: [-0.15, -0.085, -0.068] };
  for (const k of Object.keys(legPos)) {
    const lg = new THREE.Group();
    lg.position.set(...legPos[k]);
    addCyl(lg, 0.03, 0.026, 0.13, 8, k[0] === 'F' && k === 'FL' ? furW : furW, 0, -0.065, 0, { outline: 0.012 });
    addSphere(lg, 0.034, furW, 0.014, -0.13, 0, { sx: 1.15, sy: 0.6, sz: 0.95, ws: 8, hs: 5, cast: false });
    if (k === 'BR') addSphere(lg, 0.033, furO, 0, -0.045, 0, { sx: 1.05, sy: 0.9, sz: 1.0, ws: 7, hs: 5, cast: false });
    body.add(lg);
    legs[k] = lg;
  }
  // tail chain
  const tail = [];
  let tparent = body;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group();
    seg.position.set(i === 0 ? -0.25 : -0.088, i === 0 ? 0.02 : 0, 0);
    const r0 = 0.024 - i * 0.002;
    addCyl(seg, r0 * 0.85, r0, 0.095, 6, i === 0 || i === 1 ? furO : furW, -0.045, 0, 0, { rotZ: Math.PI / 2, outline: 0.01 });
    if (i === 4) addSphere(seg, 0.03, furW, -0.09, 0, 0, { ws: 8, hs: 6, outline: 0.012, sy: 0.9 });
    tparent.add(seg);
    tparent = seg;
    tail.push(seg);
  }
  S.scene.add(root);
  return { root, pose, body, head, legs, tail, yaw: 0.35, yawState: 0.35, lookW: 0, wSit: 0, wRest: 1, wWalk: 0, state: null };
}

/* cat trip definitions (per 64s weather cycle) */
const CAT_EMERGE = { t0: 15.25, t1: 16.55, pts: [[8.8, 3.42], [8.8, 3.78], [8.8, 4.1], [8.82, 4.6]] };
const CAT_TRIPS = [
  {
    sit: { x: 5.95, z: 5.22, yaw: -0.78, t0: 19.7, t1: 23.0 },
    out: [[8.82, 4.6], [8.74, 5.12], [7.95, 5.2], [7.05, 5.24], [5.95, 5.22]],
    back: [[5.95, 5.22], [5.42, 5.42], [6.05, 5.92], [6.98, 5.86], [7.72, 5.38], [8.5, 4.92], [8.8, 4.55], [8.8, 4.05], [8.8, 3.42]],
  },
  {
    sit: { x: 6.55, z: 5.58, yaw: -0.86, t0: 19.7, t1: 22.9 },
    out: [[8.82, 4.6], [8.77, 5.12], [8.0, 5.36], [7.2, 5.46], [6.55, 5.58]],
    back: [[6.55, 5.58], [5.92, 5.38], [5.3, 5.76], [5.72, 6.36], [6.62, 6.44], [7.5, 6.0], [8.3, 5.12], [8.8, 4.55], [8.8, 4.05], [8.8, 3.42]],
  },
  {
    sit: { x: 5.1, z: 5.92, yaw: -0.7, t0: 19.7, t1: 22.7 },
    out: [[8.82, 4.6], [8.77, 5.14], [8.05, 5.4], [7.15, 5.6], [6.2, 5.78], [5.55, 5.86], [5.1, 5.92]],
    back: [[5.1, 5.92], [5.72, 6.2], [6.5, 6.32], [7.4, 6.02], [8.2, 5.3], [8.8, 4.55], [8.8, 4.05], [8.8, 3.42]],
  },
];
const CAT_BACK_T0 = 23.0, CAT_BACK_T1 = 26.25;

export function rampYAt(z) {
  return 1.205 - (4.02 - z) * 0.72;
}

export function catSample(t) {
  const c = mod(t, 64);
  const cyc = Math.floor(t / 64);
  const tripIdx = ((cyc % 3) + 3) % 3;
  const trip = CAT_TRIPS[tripIdx];
  const shelter = { x: 8.8, z: 3.42, pose: 'rest', moving: false };
  if (c < CAT_EMERGE.t0) return { ...shelter, trip };
  if (c < CAT_EMERGE.t1) {
    const u = smooth01((c - CAT_EMERGE.t0) / (CAT_EMERGE.t1 - CAT_EMERGE.t0));
    const p = samplePath(CAT_EMERGE.pts, u);
    return { x: p.x, z: p.z, dx: p.dx, dz: p.dz, pose: 'walk', moving: true, trip };
  }
  const outT0 = CAT_EMERGE.t1, outT1 = trip.sit.t0;
  if (c < outT1) {
    const u = smooth01((c - outT0) / (outT1 - outT0));
    const p = samplePath(trip.out, u);
    return { x: p.x, z: p.z, dx: p.dx, dz: p.dz, pose: 'walk', moving: true, trip };
  }
  if (c < trip.sit.t1) {
    return { x: trip.sit.x, z: trip.sit.z, dx: 1, dz: 0, pose: 'sit', moving: false, sitYaw: trip.sit.yaw, trip };
  }
  const backT1 = CAT_BACK_T1;
  if (c < backT1) {
    const u = smooth01((c - trip.sit.t1) / (backT1 - trip.sit.t1));
    // faster trot: use slightly steeper ease
    const uu = clamp((c - trip.sit.t1) / (backT1 - trip.sit.t1), 0, 1);
    const p = samplePath(trip.back, smooth01(Math.pow(uu, 0.85)));
    return { x: p.x, z: p.z, dx: p.dx, dz: p.dz, pose: 'walk', moving: true, fast: true, trip };
  }
  return { ...shelter, trip };
}

function buildCatLife(S) {
  const cat = buildCat(S);
  S.cat = cat;
}

function updateCat(t, dt, S) {
  const cat = S.cat;
  if (!cat) return;
  const smp = catSample(t);
  const c = mod(t, 64);
  const x = smp.x, z = smp.z;
  let groundY = z >= 4.04 ? TOP : rampYAt(z);
  // on ramp / under skiff, keep slightly above surface
  groundY += 0.012;
  cat.root.position.set(x, groundY, z);
  // crouch when under the skiff
  const crouch = sstep(4.12, 3.72, z) * (z > 3.2 ? 1 : 0.4);
  const catScale = 0.88;
  cat.root.scale.set(catScale, catScale * (1 - 0.32 * crouch), catScale);
  // yaw
  let targetYaw;
  if (smp.pose === 'rest') targetYaw = 0.35;
  else if (smp.pose === 'sit') targetYaw = smp.sitYaw ?? -0.78;
  else targetYaw = Math.atan2(-smp.dz, smp.dx);
  const prevYaw = cat.yawState ?? targetYaw;
  if (smp.pose === 'sit' && c > smp.trip.sit.t0 + 0.1 && c < smp.trip.sit.t0 + 0.6) {
    // turning to sit: quick blend
  }
  const yawK = 1 - Math.exp(-dt * (smp.pose === 'walk' ? 7.5 : 4.5));
  cat.yawState = angleLerp(prevYaw, targetYaw, yawK);
  cat.root.rotation.y = cat.yawState;

  // pose weights
  const poseSit = smp.pose === 'sit' ? 1 : 0;
  const poseRest = smp.pose === 'rest' ? 1 : 0;
  const poseWalk = smp.pose === 'walk' ? 1 : 0;
  cat.wSit = (cat.wSit ?? 0) + (poseSit - (cat.wSit ?? 0)) * Math.min(1, dt * 5.5);
  cat.wRest = (cat.wRest ?? 0) + (poseRest - (cat.wRest ?? 0)) * Math.min(1, dt * 4.0);
  cat.wWalk = (cat.wWalk ?? 0) + (poseWalk - (cat.wWalk ?? 0)) * Math.min(1, dt * 7.0);
  const wSit = cat.wSit, wRest = cat.wRest, wWalk = cat.wWalk;
  const speedK = smp.fast ? 1.9 : 1.0;
  const phase = t * 10 * speedK;
  // body pose
  const bob = Math.sin(phase * 2) * 0.012 * wWalk;
  cat.body.position.set(0, bob + lerp(lerp(0.0, 0.0, wSit), 0, wRest), 0);
  cat.pose.position.y = lerp(lerp(0.225, 0.19, wSit), 0.095, wRest) + lerp(0, 0.02, wSit);
  cat.pose.position.x = lerp(lerp(0, -0.045, wSit), -0.02, wRest);
  cat.body.rotation.z = lerp(lerp(0, 0.52, wSit), 0.02, wRest) + Math.sin(phase * 2) * 0.02 * wWalk;
  cat.body.rotation.x = Math.sin(phase) * 0.035 * wWalk;
  // legs
  const swing = Math.sin(phase) * 0.62 * wWalk * (smp.fast ? 1.15 : 1);
  const L = cat.legs;
  const sitF = -0.52 * wSit, sitB = 0.92 * wSit, restTuck = 0.95 * wRest;
  L.FL.rotation.z = swing + sitF + restTuck;
  L.BR.rotation.z = -swing + sitF + restTuck;
  L.FR.rotation.z = -swing + sitF + restTuck;
  L.BL.rotation.z = swing + sitB - restTuck * 0.8;
  L.FL.rotation.x = 0.0; L.FR.rotation.x = 0.0; L.BL.rotation.x = 0.0; L.BR.rotation.x = 0.0;
  // tuck legs under when lying: move down a little
  const tuck = wRest;
  L.FL.position.y = -0.08 - 0.02 * tuck; L.FR.position.y = -0.08 - 0.02 * tuck;
  L.BL.position.y = -0.085 - 0.01 * tuck; L.BR.position.y = -0.085 - 0.01 * tuck;

  // head look-at-camera
  const cam = S.camera ? S.camera.position : null;
  let lookTarget = 0;
  if (cam) {
    const hx = cat.root.position.x, hy = cat.root.position.y + 0.36 * (1 - 0.32 * crouch), hz = cat.root.position.z;
    const d = Math.hypot(cam.x - hx, cam.y - hy, cam.z - hz);
    lookTarget = d < 8.0 ? clamp((8.0 - d) / 3.0, 0, 1) : 0;
    if (lookTarget > 0) {
      const wdx = cam.x - hx, wdz = cam.z - hz, wdy = cam.y - hy;
      const worldAng = Math.atan2(-wdz, wdx);
      const rel = clamp(wrapAngle(worldAng - cat.yawState), -1.15, 1.15);
      const pitchA = clamp(Math.atan2(wdy, Math.hypot(wdx, wdz)), -0.35, 0.75);
      cat.headLookYaw = rel; cat.headLookPitch = pitchA;
    }
  }
  cat.lookW = (cat.lookW ?? 0) + (lookTarget - (cat.lookW ?? 0)) * Math.min(1, dt * 4.5);
  const idleY = Math.sin(t * 0.6 + 0.4) * 0.18 * (1 - cat.lookW);
  cat.head.rotation.y = lerp(idleY, cat.headLookYaw ?? 0, smooth01(cat.lookW)) * 0.8;
  // compensate torso pitch so the head stays roughly level, then look up/down
  const pitchLook = lerp(Math.sin(t * 0.5) * 0.06, (cat.headLookPitch ?? 0) * 0.75, smooth01(cat.lookW));
  cat.head.rotation.z = -cat.body.rotation.z * 0.82 + 0.1 + pitchLook + Math.sin(t * 1.1) * 0.025;
  cat.head.rotation.x = Math.sin(t * 0.5 + 1.1) * 0.07 * (1 - cat.lookW);
  cat.head.position.y = 0.105 + Math.sin(t * 0.9) * 0.004;
  cat.head.position.x = 0.295 + 0.025 * wSit;

  // tail
  const wag = Math.sin(t * (smp.pose === 'sit' ? 2.1 : 3.0) + 0.7) * (smp.pose === 'sit' ? 0.35 : 0.22);
  const tailCurls = [0.0, 0.0, 0.0, 0.0, 0.0];
  for (let i = 0; i < 5; i++) {
    const seg = cat.tail[i];
    // rest: curled around the body on the ground
    let ry = 0, rz = 0;
    if (wRest > 0.01) {
      ry += wRest * (i === 0 ? 0.85 : 0.55);
      rz += wRest * (i === 0 ? -0.18 : 0.06);
    }
    if (wWalk > 0.01) {
      ry += wWalk * (0.15 + Math.sin(t * 3.2 - i * 0.5) * 0.16 + wag * 0.5);
      rz += wWalk * (i === 0 ? 0.78 : i === 1 ? 0.14 : i < 4 ? 0.04 : -0.18);
    }
    if (wSit > 0.01) {
      ry += wSit * (0.1 + Math.sin(t * 1.8 + i * 0.4) * 0.22 * (0.4 + i * 0.2));
      rz += wSit * (i === 0 ? 0.25 : i === 1 ? -0.22 : i === 2 ? -0.25 : i === 3 ? -0.15 : 0.1);
    }
    seg.rotation.y = ry; seg.rotation.z = rz;
  }
  cat.root.visible = true;
  cat.root.updateMatrixWorld();
}

/* ================================================================== buoys */
function buoyNumberTexture(num) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // faded painted wear
    ctx.fillStyle = 'rgba(244,236,216,0.95)';
    ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.44, h * 0.34, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#345a63';
    ctext(ctx, num, w / 2, h / 2 - 6, '900 150px Arial, sans-serif', '#325962');
    ctext(ctx, '潮見港', w / 2, h / 2 + 74, `800 34px ${FONT_JP}`, '#3c646b');
    const rng = mulberry32(Number(num) + 3);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(198,206,196,0.65)' : 'rgba(150,160,152,0.5)';
      ctx.beginPath(); ctx.ellipse(rng() * w, rng() * h, 2 + rng() * 10, 1 + rng() * 5, rng() * 3, 0, TAU); ctx.fill();
    }
  });
}

function buildBuoys(S) {
  const defs = [
    { x: 0.55, z: -0.25, num: '07', body: '#d9664b', band: '#f1ead4', phase: 0.4 },
    { x: 3.62, z: -2.15, num: '12', body: '#e9e3cd', band: '#3f858c', phase: 1.9 },
    { x: 3.42, z: -4.82, num: '03', body: '#dd7a46', band: '#f2ecd9', phase: 3.3 },
  ];
  S.buoys = [];
  defs.forEach((d, i) => {
    const g = addGroup(S.scene, 'buoy' + d.num);
    g.position.set(d.x, 0.02, d.z);
    const bodyMat = toon(d.body);
    const bandMat = toon(d.band);
    addCyl(g, 0.24, 0.28, 0.13, 14, toon('#354a4e'), 0, 0.02, 0, { outline: 0.02 });
    addCyl(g, 0.2, 0.27, 0.1, 14, bandMat, 0, 0.13, 0, { outline: 0.018 });
    addCyl(g, 0.075, 0.2, 0.46, 14, bodyMat, 0, 0.41, 0, { outline: 0.02 });
    addCyl(g, 0.06, 0.075, 0.08, 12, bandMat, 0, 0.68, 0, { outline: 0.014 });
    addCyl(g, 0.045, 0.06, 0.1, 10, toon('#334d53'), 0, 0.77, 0, { outline: 0.014 });
    addSphere(g, 0.05, basic('#ffe9ad'), 0, 0.84, 0, { cast: false });
    // cage / hoop
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 5, 14), toon('#364e54'));
    hoop.position.set(0, 0.79, 0); hoop.rotation.x = Math.PI / 2; g.add(hoop);
    // number decal facing camera-ish (+z) wrapped on the cone front
    const nt = basic('#ffffff', { map: buoyNumberTexture(d.num), transparent: true, depthWrite: false });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), nt);
    num.position.set(0, 0.43, 0.165); num.rotation.x = -0.32; num.renderOrder = 2; g.add(num);
    // barnacle/moss band
    addCyl(g, 0.283, 0.29, 0.05, 14, toon('#50736b'), 0, 0.04, 0, { cast: false });
    // chain down to the seabed (static)
    addCyl(S.scene, 0.018, 0.018, 1.8, 5, toon('#4e5d5c'), d.x, -0.9, d.z, { cast: false });
    S.markReflect(g);
    // two thin cel ripple rings breathing around the waterline
    const mkRing = (r0, r1, y) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 26),
        new THREE.MeshBasicMaterial({ color: new THREE.Color('#eaf8f3'), transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(d.x, y, d.z); m.renderOrder = 4;
      S.scene.add(m); return m;
    };
    const ring1 = mkRing(0.32, 0.375, 0.027);
    const ring2 = mkRing(0.43, 0.465, 0.0265);
    S.buoys.push({ group: g, x: d.x, z: d.z, phase: d.phase, baseY: 0.02, ring1, ring2 });
  });
}

function updateBuoys(t, dt, S) {
  if (!S.buoys) return;
  for (const b of S.buoys) {
    const wake = wakeInfluence(S, t, b.x, b.z);
    const y = b.baseY + Math.sin(t * 0.95 + b.phase) * 0.032 + Math.sin(t * 1.7 + b.phase * 2.0) * 0.012 + wake * Math.sin(t * 3.4 + b.phase) * 0.09;
    b.group.position.y = y;
    b.group.rotation.z = Math.sin(t * 0.82 + b.phase) * 0.065 + wake * 0.26 * Math.sin(t * 3.1 + b.phase + 0.8);
    b.group.rotation.x = Math.cos(t * 0.7 + b.phase * 1.3) * 0.055 + wake * 0.2 * Math.cos(t * 2.7 + b.phase);
    b.group.rotation.y = Math.sin(t * 0.3 + b.phase) * 0.12;
    if (b.ring1) {
      const p1 = 0.5 + 0.5 * Math.sin(t * 1.12 + b.phase);
      const p2 = 0.5 + 0.5 * Math.sin(t * 1.12 + b.phase - 1.35);
      b.ring1.scale.setScalar(0.92 + 0.16 * p1 + wake * 0.48);
      b.ring1.material.opacity = 0.08 + 0.20 * p1 + wake * 0.26;
      b.ring2.scale.setScalar(1.14 + 0.2 * p2 + wake * 0.58);
      b.ring2.material.opacity = 0.05 + 0.15 * p2 + wake * 0.2;
    }
  }
}

/* ================================================================== wake influence & foam puffs */
function wakeInfluence(S, t, x, z) {
  const out = S.boatOut;
  if (!out) return 0;
  const v = out.voyage;
  let val = 0;
  const ds = [0.25, 0.6, 1.0, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5];
  for (const d of ds) {
    const info = v.at(t, -d);
    if (!info.active) continue;
    const sp = info.speed || 0;
    if (sp < 0.12) continue;
    const dx = info.pos.x - x, dz = info.pos.z - z;
    const dist = Math.hypot(dx, dz);
    const g = Math.exp(-Math.pow((dist - 1.75) / 1.35, 2));
    val += g * Math.exp(-d * 0.36) * 0.62;
  }
  return clamp(val, 0, 1.2);
}

function blobTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(616);
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU, rr = rng() * w * 0.24;
      const x = w / 2 + Math.cos(a) * rr, y = h / 2 + Math.sin(a) * rr;
      const r = 10 + rng() * 16;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,252,0.95)'); g.addColorStop(0.55, 'rgba(242,255,250,0.6)'); g.addColorStop(1, 'rgba(236,252,246,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { aniso: 4 });
}

function buildWake(S) {
  const tex = blobTexture();
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, fog: false, color: new THREE.Color('#ffffff') });
  const N = 57;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.frustumCulled = false;
  inst.renderOrder = 6;
  S.scene.add(inst);
  S.wake = { inst, N, dummy: new THREE.Object3D(), activeMax: 0 };
  // wall-lap foam entries (boosted by passing wake)
  const lapDefs = [
    [3.4, 3.82, 0.6, 0.2], [4.9, 3.78, 0.72, 2.2], [6.2, 3.78, 0.78, 4.1], [7.3, 3.64, 0.65, 5.0],
    [-1.1, -7.08, 0.75, 1.2], [-2.3, -7.08, 0.8, 3.0], [-0.1, -6.1, 0.7, 2.0], [0.9, -5.3, 0.7, 4.4],
    // soft foam breathing along the starboard waterlines of the three moored boats
    [-2.16, -4.55, 0.48, 0.7], [-2.16, -3.8, 0.52, 2.9], [-2.16, -1.15, 0.5, 1.1],
    [-2.16, -0.25, 0.46, 3.3], [-1.86, 2.0, 0.5, 0.4], [-1.86, 2.85, 0.46, 2.6],
  ];
  for (const [x, z, s, ph] of lapDefs) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide, fog: false, color: new THREE.Color('#f0fbf7') }));
    m.position.set(x, 0.03, z); m.scale.setScalar(s); m.renderOrder = 5;
    S.scene.add(m);
    S.foams.push({ m, phase: ph, base: s, rate: 0.45 + (ph % 1) * 0.2, pos: new THREE.Vector2(x, z), wakeLap: true, baseOp: 0.10 });
  }
}

/* a soft continuous V-shaped foam ribbon joining the wake puffs */
function buildWakeRibbon(S) {
  const K = 36;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((K + 1) * 2 * 3);
  const uv = new Float32Array((K + 1) * 2 * 2);
  const idx = [];
  for (let k = 0; k <= K; k++) {
    uv[(k * 2) * 2] = k / K; uv[(k * 2) * 2 + 1] = 0;
    uv[(k * 2 + 1) * 2] = k / K; uv[(k * 2 + 1) * 2 + 1] = 1;
    if (k < K) {
      const a0 = k * 2, a1 = k * 2 + 1, b0 = (k + 1) * 2, b1 = (k + 1) * 2 + 1;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: S.U.time },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float along = vUv.x;
        float across = abs(vUv.y - 0.5) * 2.0;
        float edgeBand = smoothstep(0.52, 0.9, across) * (1.0 - smoothstep(0.96, 1.0, across));
        float centre = (1.0 - smoothstep(0.0, 0.55, across)) * 0.22;
        float foam = hash(vec2(floor(along * 96.0), floor(vUv.y * 7.0)));
        float fine = hash(vec2(floor(along * 210.0), floor(vUv.y * 15.0) + 3.0));
        float foamNoise = smoothstep(0.30, 0.78, foam * 0.62 + fine * 0.38);
        float fade = smoothstep(0.0, 0.03, along) * pow(1.0 - along, 1.4) * smoothstep(1.0, 0.88, along);
        float a = (edgeBand * 0.82 + centre) * (0.20 + 0.80 * foamNoise) * fade * 0.9;
        if (a < 0.008) discard;
        gl_FragColor = vec4(0.94, 0.995, 0.975, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
  S.scene.add(mesh);
  S.wakeRibbon = { mesh, geo, K };
}

function updateWake(t, dt, S) {
  const out = S.boatOut, W = S.wake;
  if (!out || !W) return;
  const v = out.voyage;
  const d = W.dummy;
  let n = 0;
  const K = 19;
  const col = W.col || (W.col = new THREE.Color());
  for (let k = 0; k < K; k++) {
    const age = 0.08 + k * 0.16;
    const ahead = -age;
    // sample boat state at tau - age
    const info = v.at(t, ahead);
    if (!info.active || n + 3 > W.N) continue;
    if (info.tau < 0.25) continue;
    const px = info.pos.x, pz = info.pos.z;
    const tx = info.tangent.x, tz = info.tangent.z;
    const nx = -tz, nz = tx;
    const fade = 1 - sstep(2.15, 2.95, age);
    const grow = 0.24 + 0.36 * Math.sqrt(age);
    const speedF = clamp((info.speed || 0) * 0.75, 0.25, 1.2);
    const fc = clamp(age / 3.0, 0, 1);
    col.setRGB(lerp(0.96, 0.72, fc), lerp(0.99, 0.88, fc), lerp(0.97, 0.86, fc));
    // centre foam along the trail
    const sc = grow * 1.15 * fade * speedF;
    if (sc > 0.01) {
      d.position.set(px, 0.038 + k * 0.0004, pz);
      d.rotation.set(0, 0.4, 0);
      d.scale.set(sc, 1, sc * 1.5);
      d.updateMatrix(); W.inst.setMatrixAt(n++, d.matrix);
      W.inst.setColorAt(n - 1, col);
      // diverging arms
      const off = 0.14 + 0.25 * age;
      for (const s of [-1, 1]) {
        const ss = grow * 0.7 * fade * speedF;
        d.position.set(px + nx * s * off, 0.04 + k * 0.0004, pz + nz * s * off);
        d.rotation.set(0, 0.4 + s * 0.3, 0);
        d.scale.set(ss * 0.7, 1, ss * 1.5);
        d.updateMatrix(); W.inst.setMatrixAt(n++, d.matrix);
        W.inst.setColorAt(n - 1, col);
      }
    }
  }
  // hide the unused instances
  d.position.set(0, -50, 0); d.scale.setScalar(0.001); d.rotation.set(0, 0, 0); d.updateMatrix();
  for (let i = n; i < W.N; i++) { W.inst.setMatrixAt(i, d.matrix); W.inst.setColorAt(i, col.setRGB(1, 1, 1)); }
  W.inst.instanceMatrix.needsUpdate = true;
  if (W.inst.instanceColor) W.inst.instanceColor.needsUpdate = true;
  W.activeMax = n;

  // continuous V ribbon behind the boat (complements the foam puffs)
  const R = S.wakeRibbon;
  if (R) {
    const cur = v.at(t);
    const active = cur.active && (cur.speed || 0) > 0.18;
    R.mesh.visible = !!active;
    if (active) {
      const K = R.K, arr = R.geo.attributes.position.array;
      const maxAge = 3.2;
      let cxP = cur.pos.x, czP = cur.pos.z, txP = cur.tangent.x, tzP = cur.tangent.z, wP = 0.1;
      for (let k = 0; k <= K; k++) {
        const age = 0.06 + (k / K) * maxAge;
        const info = v.at(t, -age);
        let cx, cz, tx, tz, w;
        if (info.active && (info.tau === undefined || info.tau > 0.04)) {
          tx = info.tangent.x; tz = info.tangent.z;
          cx = info.pos.x - tx * 1.5; cz = info.pos.z - tz * 1.5;
          w = 0.10 + 0.44 * Math.pow(age / maxAge, 0.72);
          cxP = cx; czP = cz; txP = tx; tzP = tz; wP = w;
        } else {
          cx = cxP; cz = czP; tx = txP; tz = tzP; w = wP;
        }
        const nx = -tz, nz = tx;
        const a = k * 6;
        arr[a] = cx + nx * w; arr[a + 1] = 0.043; arr[a + 2] = cz + nz * w;
        arr[a + 3] = cx - nx * w; arr[a + 4] = 0.044; arr[a + 5] = cz - nz * w;
      }
      R.geo.attributes.position.needsUpdate = true;
    }
  }
}

/* ================================================================== far boat */
function buildFarBoat(S) {
  const g = addGroup(S.scene, 'farBoat');
  const pale = toon('#dfeae6');
  const teal = toon('#7fa9aa');
  const red = toon('#cf7a60');
  // hull
  addBox(g, 1.2, 0.24, 0.38, pale, 0, 0.14, 0, { edges: 30, ink: '#5e8588', inkOpacity: 0.45, outline: 0.02 });
  addBox(g, 0.9, 0.14, 0.4, teal, 0, 0.05, 0, { edges: 30, ink: '#5e8588', inkOpacity: 0.4 });
  // pointed bow
  addCyl(g, 0.19, 0.02, 0.5, 4, pale, 0.82, 0.14, 0, { rotZ: -Math.PI / 2, outline: 0.018 });
  // cabin
  addBox(g, 0.46, 0.36, 0.32, pale, -0.18, 0.44, 0, { edges: 30, ink: '#527a7e', inkOpacity: 0.55, outline: 0.02 });
  addBox(g, 0.52, 0.06, 0.38, teal, -0.18, 0.65, 0, { edges: 30, inkOpacity: 0.4 });
  addBox(g, 0.3, 0.1, 0.335, basic('#ffe5a6'), -0.13, 0.5, 0, { cast: false });
  // mast & boom
  addCyl(g, 0.02, 0.028, 0.95, 6, teal, -0.05, 1.12, 0, { outline: 0.012 });
  addCyl(g, 0.015, 0.015, 0.6, 5, teal, -0.2, 1.28, 0, { rotZ: 1.05 });
  addCyl(g, 0.012, 0.012, 0.4, 5, teal, -0.24, 1.05, 0, { rotZ: 0.25 });
  // tiny flag
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.13), toon('#e8783e', { side: THREE.DoubleSide }));
  fl.position.set(-0.24, 1.5, 0); fl.rotation.y = 0.3; g.add(fl);
  addSphere(g, 0.04, basic('#ffe9b0'), -0.05, 1.62, 0, { cast: false });
  // deck boxes
  addBox(g, 0.26, 0.18, 0.24, toon('#d9d7c4'), 0.42, 0.35, 0.02, { edges: 30, inkOpacity: 0.4, outline: 0.015 });
  addSphere(g, 0.07, red, 0.3, 0.42, -0.16, { ws: 8, hs: 6, outline: 0.014 });
  g.scale.setScalar(0.92);
  g.traverse((o) => { if (o.isMesh && o.name !== 'outline') o.castShadow = false; });
  S.markReflect(g);
  // little foam wake trail
  const tex = blobTexture();
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  S.farBoat = { group: g, foam: [], tex };
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.42 - k * 0.08, depthWrite: false, color: new THREE.Color('#f2fbf7'), fog: false }));
    m.scale.set(0.45 + k * 0.22, 1, 0.3 + k * 0.08); m.position.y = 0.03; m.renderOrder = 5;
    S.scene.add(m); S.farBoat.foam.push(m);
  }
}

function updateFarBoat(t, dt, S) {
  const fb = S.farBoat;
  if (!fb) return;
  const period = 44, span = 9.6, speed = span / period;
  const x = -5.0 + mod(t * speed + 1.6, span);
  const z = -9.68;
  const bob = Math.sin(t * 1.1 + 0.6) * 0.025;
  fb.group.position.set(x, 0.02 + bob, z);
  fb.group.rotation.set(Math.sin(t * 0.8) * 0.025, 0.0, Math.sin(t * 0.9 + 1) * 0.03);
  // fade near the ends to hide the wrap
  const edge = Math.min(x + 5.0, 4.6 - x);
  const vis = sstep(0.0, 0.7, edge);
  fb.group.scale.setScalar(0.92 * (0.5 + 0.5 * vis));
  fb.foam.forEach((m, k) => {
    m.position.set(x - 0.55 - k * 0.3, 0.028, z + 0.04 * Math.sin(k));
    m.visible = vis > 0.05;
    m.material.opacity = (0.4 - k * 0.08) * vis;
  });
}

/* ================================================================== rainbow, cloud shadow, drips */
function buildRainbow(S) {
  const geo = new THREE.RingGeometry(7.0, 8.5, 64, 1, 0.0, Math.PI);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.NormalBlending,
    uniforms: { uAlpha: { value: 0.0 }, uTime: S.U.time },
    vertexShader: `varying vec2 vUv; varying vec2 vPos; void main(){ vUv = uv; vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uAlpha, uTime; varying vec2 vUv; varying vec2 vPos;
      void main(){
        float r = length(vPos);
        float t = clamp((r - 7.0) / 1.5, 0.0, 1.0); // 0 inner .. 1 outer
        // spectral bands: outer red, inner violet
        vec3 c;
        c = mix(vec3(0.62, 0.48, 0.82), vec3(0.42, 0.56, 0.88), smoothstep(0.0, 0.22, t));
        c = mix(c, vec3(0.38, 0.78, 0.72), smoothstep(0.22, 0.44, t));
        c = mix(c, vec3(0.62, 0.86, 0.52), smoothstep(0.44, 0.62, t));
        c = mix(c, vec3(0.96, 0.88, 0.50), smoothstep(0.62, 0.8, t));
        c = mix(c, vec3(0.96, 0.58, 0.48), smoothstep(0.8, 1.0, t));
        // fade band edges & ends
        float band = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.92, t);
        float ang = atan(vPos.y, vPos.x);
        float ends = smoothstep(0.02, 0.3, ang) * smoothstep(3.12, 2.85, ang);
        float shimmer = 0.82 + 0.18 * sin(vPos.x * 1.7 + vPos.y * 2.3 + uTime * 0.8);
        float a = uAlpha * band * ends * shimmer;
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0.8, 0.3, -14.5);
  m.renderOrder = 2;
  S.scene.add(m);
  S.rainbow = { mesh: m, mat };
}

function buildCloudShadow(S) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(34,74,84,0.55)'); g.addColorStop(0.45, 'rgba(34,74,84,0.36)'); g.addColorStop(0.8, 'rgba(34,74,84,0.12)'); g.addColorStop(1, 'rgba(34,74,84,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const geo = new THREE.PlaneGeometry(21, 15);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.0, depthWrite: false, fog: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(40, 6.2, -2);
  m.renderOrder = 1;
  S.scene.add(m);
  S.cloudShadow = { mesh: m, mat };
}

function buildDrips(S) {
  const dropMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#e9fbfb'), transparent: true, opacity: 0.86, roughness: 0.02, clearcoat: 1, depthWrite: false });
  const dropGeo = new THREE.SphereGeometry(0.035, 8, 6);
  const ringGeo = new THREE.RingGeometry(0.82, 1.0, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const dripDefs = [];
  // umbrella rim
  if (S.umbrella) {
    const dw = S.umbrella.dripWorld;
    dripDefs.push({ x: dw.x, yTop: dw.y, z: dw.z, yLand: TOP + 0.015, period: 3.3, phase: 0.15, size: 1.3, parent: S.scene });
  }
  // lamps
  dripDefs.push({ x: 3.9, yTop: TOP + 4.12, z: 7.66, yLand: TOP + 0.014, period: 4.3, phase: 0.5, size: 1.0 });
  dripDefs.push({ x: -3.2, yTop: TOP + 4.12, z: 5.28, yLand: TOP + 0.014, period: 4.9, phase: 0.8, size: 1.0 });
  // vending awning edge
  dripDefs.push({ x: -4.08, yTop: TOP + 1.96, z: -0.05, yLand: TOP + 0.014, period: 3.7, phase: 0.35, size: 0.85 });
  // net rack bar / waiting room roof gutter / boat roof
  dripDefs.push({ x: -6.05, yTop: TOP + 2.38, z: 6.78, yLand: TOP + 0.014, period: 4.6, phase: 0.7, size: 0.95 });
  dripDefs.push({ x: -4.86, yTop: 3.92, z: 3.62, yLand: TOP + 0.014, period: 5.1, phase: 0.25, size: 0.9 });
  dripDefs.push({ x: -1.98, yTop: 1.64, z: 1.34, yLand: 0.02, period: 4.0, phase: 0.55, size: 1.05, water: true });
  S.drips = [];
  for (const d of dripDefs) {
    const drop = new THREE.Mesh(dropGeo, dropMat);
    drop.scale.setScalar(d.size);
    drop.renderOrder = 13;
    S.scene.add(drop);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#eafaf5'), transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(d.x, d.yLand, d.z);
    ring.renderOrder = 9;
    S.scene.add(ring);
    S.drips.push({ ...d, drop, ring, ringMat });
  }
}

function updateDrips(t, dt, S) {
  if (!S.drips) return;
  for (const d of S.drips) {
    const p = mod(t / d.period + d.phase, 1);
    const hang = 0.55;
    if (p < hang) {
      const k = p / hang;
      d.drop.visible = true;
      d.drop.position.set(d.x, d.yTop - 0.05 - 0.03 * k, d.z);
      const s = d.size * (0.45 + 0.65 * k);
      d.drop.scale.set(s * 0.9, s * 1.25, s * 0.9);
    } else {
      const q = (p - hang) / (1 - hang);
      const fall = q * q;
      const y = lerp(d.yTop - 0.08, d.yLand, fall);
      d.drop.visible = q < 0.985;
      d.drop.position.set(d.x, y, d.z);
      const s = d.size * 1.0;
      d.drop.scale.set(s * 0.8, s * 1.7, s * 0.8);
    }
    // ring appears when the drop lands (start just before wrap)
    const rp = mod(t / d.period + d.phase + (1 - hang) + 0.02, 1);
    const rk = rp / 0.42;
    if (rk < 1) {
      const sc = 0.04 + rk * 0.34 * d.size;
      d.ring.scale.set(sc, 1, sc);
      d.ringMat.opacity = (1 - rk) * 0.62;
      d.ring.visible = true;
    } else {
      d.ring.visible = false;
    }
  }
}

/* a few hydrangea petals drifting on the harbour surface */
function buildFloatPetals(S) {
  const cols = ['#8ea9e4', '#a48fd6', '#e3d4ee', '#c3a4d8', '#7f9edd', '#d7a8cf'];
  const defs = [
    [6.1, -5.15, 0.3], [5.1, -4.55, 1.4], [6.75, 1.25, 2.3],
    [7.4, -1.2, 0.8], [4.45, -2.9, 2.9], [1.4, 2.7, 1.9],
  ];
  const geo = new THREE.SphereGeometry(0.055, 10, 6);
  geo.scale(1, 0.1, 0.58);
  S.floatPetals = [];
  defs.forEach(([x, z, ph], i) => {
    const mat = basic(cols[i % cols.length], { transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0.042, z);
    m.rotation.y = i * 1.3;
    m.renderOrder = 9; m.castShadow = false; m.receiveShadow = false;
    S.scene.add(m);
    S.floatPetals.push({ mesh: m, x, z, phase: ph, rot: i * 1.3, spin: (i % 2 ? 1 : -1) * (0.5 + i * 0.08) });
  });
}

function updateFloatPetals(t, dt, S) {
  if (!S.floatPetals) return;
  for (const p of S.floatPetals) {
    p.mesh.position.set(
      p.x + Math.sin(t * 0.17 + p.phase) * 0.24,
      0.042 + Math.sin(t * 1.15 + p.phase) * 0.012,
      p.z + Math.cos(t * 0.13 + p.phase * 1.3) * 0.18
    );
    p.mesh.rotation.y = p.rot + Math.sin(t * 0.16 + p.phase) * 0.55;
    p.mesh.rotation.x = Math.sin(t * 1.0 + p.phase) * 0.09;
  }
}

/* ================================================================== entry */
export function buildLife(S) {
  buildFish(S);
  buildGulls(S);
  buildCatLife(S);
  buildBuoys(S);
  buildWake(S);
  buildWakeRibbon(S);
  buildFarBoat(S);
  buildRainbow(S);
  buildCloudShadow(S);
  buildDrips(S);
  buildFloatPetals(S);
  S.fishScare = S.fish.schools.map(() => 0);
}

/** Reset stateful life bits for deterministic video export. */
export function resetLife(S) {
  S.fishScare = S.fish.schools.map(() => 0);
  if (S.cat) { S.cat.wSit = 0; S.cat.wRest = 1; S.cat.wWalk = 0; S.cat.lookW = 0; S.cat.yawState = 0.35; }
  if (S.gulls) {
    for (const g of S.gulls) {
      const st = g.userData.st;
      if (st) {
        st.mode = 'perch'; st.t0 = -100; st.t1 = -100;
        g.position.copy(st.pos);
        g.rotation.set(0, st.yaw, 0);
        g.userData.yaw = st.yaw;
      }
    }
  }
}

export function updateLife(t, dt, S) {
  updateFish(t, dt, S);
  for (const g of S.gulls) {
    if (!g.userData.st) {
      // permanent flyer handled by a simplified inline update via the same path? we need dedicated code
      updateFlyer(g, t, dt, S);
    } else {
      updateGull(g, t, dt, S);
    }
  }
  updateCat(t, dt, S);
  updateBuoys(t, dt, S);
  updateWake(t, dt, S);
  updateFarBoat(t, dt, S);
  updateDrips(t, dt, S);
  updateFloatPetals(t, dt, S);
}

/* permanent flyer update (mirrors the flying branch in updateGull) */
function updateFlyer(g, t, dt, S) {
  const u = g.userData;
  const st = u.fly;
  const p = orbitPos(st, t);
  const p2 = orbitPos(st, t + 0.05);
  const vx = p2.x - p.x, vz = p2.z - p.z;
  const yaw = Math.atan2(-vz, vx);
  g.position.copy(p);
  g.rotation.y = yaw;
  const lead = st.low ? 0.22 : 0.38;
  if (u.init !== true) { g.rotation.x = -st.dir * lead; u.init = true; }
  g.rotation.x = lerp(g.rotation.x, -st.dir * lead, Math.min(1, dt * 2.2));
  g.rotation.z = Math.sin(t * 0.55 + u.phase) * 0.07 * (st.low ? 0.4 : 1);
  const flapActive = smooth01((Math.sin(t * 0.42 + u.phase * 2.1) + 0.25) / 0.7);
  let amp = 0.50 * flapActive;
  if (st.low) amp = 0.36 * (0.35 + 0.65 * flapActive) + 0.12;
  const f = 0.10 + Math.sin(t * (st.low ? 6.5 : 8.4) + u.phase * 1.3) * amp + Math.sin(t * 0.9 + u.phase) * 0.05;
  u.wingR.rotation.x = -f; u.wingL.rotation.x = f;
  u.wingR.rotation.y = 0; u.wingL.rotation.y = 0;
  u.wingR.position.z = 0.075; u.wingL.position.z = -0.075;
  u.wingR.scale.set(1, 1, 1); u.wingL.scale.set(1, 1, -1);
  u.folded.visible = false;
  u.legs.visible = false;
  u.head.rotation.y = Math.sin(t * 0.7 + u.phase) * 0.22;
  u.head.rotation.z = Math.sin(t * 0.5 + u.phase * 1.3) * 0.08;
  u.head.rotation.x = 0;
  u.body.position.y = Math.sin(t * 1.4 + u.phase) * 0.015;
}
