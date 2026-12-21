import * as THREE from 'three';
import { GB, T, M } from '../core/builder.js';
import { U, WL, setLayers, rand, rr, srand, gustAt } from '../core/G.js';
import { MAT } from '../core/materials.js';
import { LAY, groundAt, seabedH } from './layout.js';
import { PROPS } from './props.js';

const tmpV = new THREE.Vector3();

// ======================= GULLS =======================
function gullModel() {
  // black-tailed gull (umineko): white head & body, slate-grey mantle, black primaries with small
  // white tips, yellow bill with a red-and-black tip, yellow legs. Local frame: +x forward, +y up.
  const root = new THREE.Group();
  const body = new GB();
  const white = { c: [0.98, 0.98, 0.97], t: T.PLAIN, w: 0.35, l: 1 };
  const grey = [0.5, 0.56, 0.64];
  // torso built from overlapping ellipsoids (smooth toon silhouette)
  body.sphere(1, white, 0.0, 0.0, 0, 0.17, 0.074, 0.07, 18, 12);
  body.sphere(1, white, 0.075, -0.006, 0, 0.11, 0.079, 0.072, 16, 12);
  body.sphere(1, white, -0.13, 0.014, 0, 0.11, 0.046, 0.05, 14, 10);
  // grey back saddle (visible between folded wings / at the shoulders in flight)
  body.sphere(1, { c: grey, t: T.PLAIN, w: 0.35, l: 0.6 }, -0.02, 0.03, 0, 0.15, 0.05, 0.058, 16, 10);
  // tail: white with a broad black band and a thin white tip
  const ts = new THREE.Shape([new THREE.Vector2(0, -0.04), new THREE.Vector2(-0.15, -0.062), new THREE.Vector2(-0.16, 0.0), new THREE.Vector2(-0.15, 0.062), new THREE.Vector2(0, 0.04)]);
  const tg = new THREE.ExtrudeGeometry(ts, { depth: 0.012, bevelEnabled: false });
  body.add(tg, { l: 1, cff: (v) => (v.x < -0.095 && v.x > -0.14 ? [0.1, 0.1, 0.12] : [0.97, 0.97, 0.96]) }, M(-0.17, 0.018, 0, Math.PI / 2, 0, 0.06));
  const bm = body.mesh(MAT.toon);
  root.add(bm);
  // head (separate so it can look around)
  const head = new THREE.Group();
  const hb = new GB();
  hb.sphere(1, white, -0.03, -0.035, 0, 0.06, 0.07, 0.054, 14, 10); // neck
  hb.sphere(1, white, 0.0, 0.0, 0, 0.064, 0.056, 0.051, 16, 12);
  hb.sphere(1, white, 0.03, 0.006, 0, 0.04, 0.042, 0.04, 12, 8); // forehead
  // bill: tapered, slightly hooked, red & black tip
  const bill = new THREE.CylinderGeometry(0.0055, 0.0135, 0.08, 8, 3);
  hb.add(bill, { l: 0.9, cfl: (v) => (v.y > 0.022 ? [0.86, 0.16, 0.12] : (v.y > 0.012 ? [0.12, 0.12, 0.12] : [0.99, 0.84, 0.22])) }, M(0.095, -0.012, 0, 0, 0, -Math.PI / 2 - 0.05, 1, 1, 0.75));
  hb.sphere(0.0075, { c: [0.86, 0.16, 0.12], l: 0.6 }, 0.133, -0.02, 0, 1, 1.3, 0.8, 6, 4);
  // anime eyes: dark oval, white glint, faint red eye-ring
  for (const s of [1, -1]) {
    hb.sphere(0.011, { c: [0.85, 0.3, 0.25], l: 0 }, 0.03, 0.016, s * 0.041, 1, 1, 0.5, 8, 6);
    hb.sphere(0.0085, { c: [0.06, 0.06, 0.07], l: 0, w: 1 }, 0.032, 0.016, s * 0.0435, 1, 1.15, 0.6, 8, 6);
    hb.sphere(0.0028, { c: [1, 1, 1], e: 0.9, l: 0 }, 0.036, 0.02, s * 0.047, 1, 1, 1, 5, 4);
  }
  head.add(hb.mesh(MAT.toon));
  head.position.set(0.19, 0.085, 0);
  root.add(head);
  // legs (visible when perched / landing)
  const legs = new GB();
  const yel = { c: [0.98, 0.8, 0.28], l: 0.8 };
  for (const s of [1, -1]) {
    legs.bar([0.01, -0.05, s * 0.032], [0.02, -0.19, s * 0.036], 0.0085, yel, 5);
    const foot = new THREE.Shape([new THREE.Vector2(0, -0.02), new THREE.Vector2(0.06, -0.03), new THREE.Vector2(0.065, 0), new THREE.Vector2(0.06, 0.03), new THREE.Vector2(0, 0.02)]);
    legs.add(new THREE.ExtrudeGeometry(foot, { depth: 0.006, bevelEnabled: false }), yel, M(0.012, -0.196, s * 0.036, Math.PI / 2, 0, 0));
  }
  const lm = legs.mesh(MAT.toonDS);
  root.add(lm);
  // folded wings: long tapered side panels with black primaries crossing over the tail
  const folded = new THREE.Group();
  const fShape = new THREE.Shape([
    new THREE.Vector2(0.13, 0.018), new THREE.Vector2(0.09, 0.05), new THREE.Vector2(0.0, 0.066), new THREE.Vector2(-0.12, 0.056),
    new THREE.Vector2(-0.25, 0.036), new THREE.Vector2(-0.335, 0.02), new THREE.Vector2(-0.3, 0.006), new THREE.Vector2(-0.17, -0.004),
    new THREE.Vector2(-0.04, -0.03), new THREE.Vector2(0.07, -0.026), new THREE.Vector2(0.125, -0.004),
  ]);
  const fGeo = new THREE.ExtrudeGeometry(fShape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 });
  fGeo.translate(0, 0, -0.006);
  const fCol = (v) => {
    if (v.x < -0.315) return [0.95, 0.95, 0.94];                  // tiny white tip
    if (v.x < -0.15) return [0.1, 0.1, 0.12];                     // black primaries
    if (v.y < -0.01 && v.x > -0.12) return [0.95, 0.95, 0.95];   // white trailing (tertial) edge
    return grey;
  };
  for (const s of [1, -1]) {
    const fb = new GB();
    fb.add(fGeo, { l: 1, w: 0.4, cff: fCol }, M(0, 0, 0));
    const fm = fb.mesh(MAT.toon);
    const holder = new THREE.Group();
    holder.add(fm);
    holder.position.set(0.0, 0.012, s * 0.058);
    holder.rotation.set(s * 0.12, -s * 0.13, 0.04, 'YXZ');
    folded.add(holder);
  }
  root.add(folded);
  // spread wings for flight (inner arm + hand, hinged)
  const wings = [];
  for (const s of [1, -1]) {
    const inner = new THREE.Group();
    const ib = new GB();
    const isx = new THREE.Shape([new THREE.Vector2(0.07, 0), new THREE.Vector2(0.085, 0.12), new THREE.Vector2(0.07, 0.31), new THREE.Vector2(-0.075, 0.33), new THREE.Vector2(-0.11, 0.17), new THREE.Vector2(-0.1, 0)]);
    const ig = new THREE.ExtrudeGeometry(isx, { depth: 0.014, bevelEnabled: false, curveSegments: 4 });
    ib.add(ig, { l: 1, cff: (v) => (v.x < -0.07 ? [0.95, 0.96, 0.96] : grey) }, M(0, 0.007 * s, 0, s * Math.PI / 2, 0, 0, 1, 1, 1));
    inner.add(ib.mesh(MAT.toonDS));
    const outer = new THREE.Group();
    const ob = new GB();
    const osx = new THREE.Shape([new THREE.Vector2(0.065, 0), new THREE.Vector2(0.055, 0.14), new THREE.Vector2(0.01, 0.3), new THREE.Vector2(-0.04, 0.42), new THREE.Vector2(-0.07, 0.32), new THREE.Vector2(-0.085, 0.14), new THREE.Vector2(-0.075, 0)]);
    const og = new THREE.ExtrudeGeometry(osx, { depth: 0.012, bevelEnabled: false, curveSegments: 4 });
    ob.add(og, { l: 1, cff: (v) => (v.y > 0.17 ? (v.y > 0.36 ? [0.95, 0.95, 0.95] : (v.y > 0.3 && v.x < -0.03 && v.x > -0.06 ? [0.9, 0.9, 0.9] : [0.1, 0.1, 0.12])) : grey) }, M(0, 0.006 * s, 0, s * Math.PI / 2, 0, 0));
    outer.add(ob.mesh(MAT.toonDS));
    outer.position.z = s * 0.32;
    inner.add(outer);
    inner.position.set(0.035, 0.04, s * 0.05);
    root.add(inner);
    wings.push({ inner, outer, s });
  }
  setLayers(root, {});
  return { root, wings, legs: lm, folded, head };
}

const _bz = new THREE.Vector3();
function bezier(a, b, c, t, out) {
  const u = 1 - t;
  return out.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t);
}
function angLerp(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export function buildGulls(scene) {
  srand(77);
  const gulls = [];
  for (let i = 0; i < 6; i++) {
    const m = gullModel();
    scene.add(m.root);
    gulls.push({
      ...m,
      mode: 'circle',
      cx: rr(-4, 8), cz: rr(-8, 4), r: rr(7, 13), h: rr(7, 12), w: rr(0.18, 0.3) * (rand() > 0.5 ? 1 : -1),
      a: rand() * 6.28, flapT: rand() * 5, flapping: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), perch: null, t0: 0, from: new THREE.Vector3(), ctrl: new THREE.Vector3(), stayUntil: 0, cool: rr(5, 20), fold: 0, phase: rand() * 6,
      yaw: 0, pitch: 0, roll: 0, look: 0,
    });
  }
  const perchTaken = new Set();
  function circlePos(g, t, out) {
    const a = g.a;
    out.set(g.cx + Math.cos(a) * g.r, g.h + Math.sin(t * 0.3 + g.phase) * 1.2, g.cz + Math.sin(a) * g.r * 0.8);
    return out;
  }
  const api = {
    gulls,
    now: 0,
    forceNext: null, // optional perch key for the next landing (used by the scripted tour)
    videoState: { perchTaken },
    requestLanding(now, boats) {
      const free = gulls.filter((g) => g.mode === 'circle' && (g.cool <= 0 || this.forceNext));
      if (!free.length) return false;
      let g = free[Math.floor(rand() * free.length)];
      const opts = [];
      PROPS.perches.forEach((p, i) => { if (!perchTaken.has('p' + i)) opts.push({ key: 'p' + i, get: () => p, water: false }); });
      for (const b of boats) {
        if (!b.cabin) continue;
        const key = 'b' + b.def.id;
        if (perchTaken.has(key) || b.def.id === 'B4') continue;
        const local = new THREE.Vector3((b.cabin.cx0 + b.cabin.cx1) / 2 + 0.25, b.cabin.y0 + b.cabin.hc + 0.4, b.cabin.cw / 2 - 0.05);
        opts.push({ key, get: () => local.clone().applyMatrix4(b.group.matrixWorld), water: false, boat: b });
      }
      const wx = rr(-4, 14), wz = rr(-7, 2);
      opts.push({ key: 'w' + Math.floor(rand() * 999), get: () => new THREE.Vector3(wx, WL + 0.06 + Math.sin(api.now * 1.1 + wx) * 0.04, wz), water: true });
      let o = opts[Math.floor(rand() * opts.length)];
      if (this.forceNext) {
        const f = opts.find((q) => q.key === this.forceNext);
        if (f) {
          o = f;
          // the bird already nearest to that perch comes down
          const p = f.get();
          g = free.reduce((best, q) => (q.pos.distanceTo(p) < best.pos.distanceTo(p) ? q : best), free[0]);
          this.lastForced = g;
        }
        this.forceNext = null;
      }
      perchTaken.add(o.key);
      g.mode = 'approach'; g.perch = o; g.t0 = now; g.from.copy(g.pos); g.stayUntil = now + rr(12, 26);
      // control point: come in low and nearly level over the last few metres
      const tgt = o.get();
      const away = new THREE.Vector3(g.from.x - tgt.x, 0, g.from.z - tgt.z);
      if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
      away.normalize();
      g.ctrl.copy(tgt).addScaledVector(away, 3.2);
      g.ctrl.y = tgt.y + 1.0;
      g.approachT = 6;
      return true;
    },
    requestSkim(now) {
      const free = gulls.filter((g) => g.mode === 'circle');
      if (!free.length) return;
      const g = free[0];
      g.mode = 'skim'; g.t0 = now; g.from.copy(g.pos);
    },
    update(now, dt, camera) {
      api.now = now;
      for (const g of gulls) {
        g.cool -= dt;
        const prev = g.pos.clone();
        let flap = 0, fold = 0, bank = 0, flare = 0, legs = 0, pitchBias = 0;
        if (g.mode === 'circle') {
          g.a += g.w * dt;
          circlePos(g, now, g.pos);
          g.flapT -= dt;
          if (g.flapT < 0) { g.flapping = rr(1.0, 2.2); g.flapT = rr(4, 9); }
          g.flapping -= dt;
          flap = g.flapping > 0 ? 1 : 0;
          bank = -Math.sign(g.w) * 0.35;
        } else if (g.mode === 'skim') {
          const el = now - g.t0;
          const T = 9;
          g.a += g.w * dt * 1.3;
          const target = circlePos(g, now, tmpV.clone());
          const dip = Math.sin(Math.min(1, el / T) * Math.PI);
          g.pos.copy(target);
          g.pos.y = THREE.MathUtils.lerp(target.y, WL + 0.35, dip * dip);
          flap = el < 1.5 || el > T - 2.5 ? 1 : 0;
          bank = -Math.sign(g.w) * 0.2;
          if (el > T) g.mode = 'circle';
        } else if (g.mode === 'approach') {
          const el = now - g.t0;
          const T = g.approachT || 6;
          const k = Math.min(1, el / T);
          const target = g.perch.get();
          // decelerating glide along a curve that ends nearly level
          const e = 1 - Math.pow(1 - k, 1.7);
          bezier(g.from, g.ctrl, target, e, g.pos);
          flap = k < 0.18 ? 1 : (k > 0.78 ? 1.25 : 0);
          flare = THREE.MathUtils.smoothstep(k, 0.72, 0.97);
          legs = k > 0.7 ? 1 : 0;
          if (k >= 1) { g.mode = 'perched'; g.t0 = now; }
        } else if (g.mode === 'perched') {
          const target = g.perch.get();
          g.pos.copy(target);
          fold = Math.min(1, (now - g.t0) / 0.7);
          legs = 1;
          const camD = camera.position.distanceTo(g.pos);
          if (now > g.stayUntil || camD < 8) {
            g.mode = 'takeoff'; g.t0 = now; g.from.copy(g.pos);
            // spring forward-up off the perch, away from the viewer
            const fwd = new THREE.Vector3(Math.cos(g.yaw), 0, -Math.sin(g.yaw));
            const awayCam = new THREE.Vector3(g.pos.x - camera.position.x, 0, g.pos.z - camera.position.z).normalize();
            if (fwd.dot(awayCam) < -0.2) fwd.addScaledVector(awayCam, 1.2).normalize();
            g.ctrl.copy(g.from).addScaledVector(fwd, 1.8);
            g.ctrl.y += 2.6;
            perchTaken.delete(g.perch.key);
          }
        } else if (g.mode === 'takeoff') {
          const el = now - g.t0;
          g.a += g.w * dt;
          const target = circlePos(g, now, tmpV.clone());
          const k = Math.min(1, el / 4.5);
          bezier(g.from, g.ctrl, target, k, g.pos);
          g.pos.y += Math.sin(Math.min(1, el / 0.35) * Math.PI) * 0.06;
          flap = el < 3.2 ? 1.6 : 1;
          legs = el < 0.6 ? 1 : 0;
          pitchBias = 0.28 * (1 - THREE.MathUtils.smoothstep(el, 0.4, 2.5));
          if (k >= 1) { g.mode = 'circle'; g.cool = rr(15, 35); }
        }
        g.vel.subVectors(g.pos, prev);
        // orientation (smoothed; pitch clamped so the bird never stands on its tail)
        const r = g.root;
        r.position.copy(g.pos);
        const hv = Math.hypot(g.vel.x, g.vel.z);
        if (g.mode === 'perched') {
          g.pitch += (0 - g.pitch) * Math.min(1, dt * 6);
          g.roll += (0 - g.roll) * Math.min(1, dt * 6);
          r.position.y += 0.2 + (g.perch.water ? -0.12 : 0);
          // look around now and then, turn the head toward an approaching camera
          const camD = camera.position.distanceTo(g.pos);
          let look = Math.sin(now * 0.45 + g.phase) > 0.6 ? Math.sin(now * 0.3 + g.phase * 2) * 0.9 : 0;
          if (camD < 12) {
            let a = Math.atan2(-(camera.position.z - g.pos.z), camera.position.x - g.pos.x) - g.yaw;
            while (a > Math.PI) a -= Math.PI * 2;
            while (a < -Math.PI) a += Math.PI * 2;
            look = THREE.MathUtils.clamp(a, -1.4, 1.4);
          }
          g.look += (look - g.look) * Math.min(1, dt * 5);
        } else {
          if (dt > 0 && hv > 0.004 * Math.max(dt * 60, 0.1)) g.yaw = angLerp(g.yaw, Math.atan2(-g.vel.z, g.vel.x), Math.min(1, dt * 5));
          const vp = dt > 0 ? Math.atan2(g.vel.y, Math.max(hv, 1e-5)) : 0;
          const tp = THREE.MathUtils.clamp(vp * 0.5, -0.4, 0.35) + pitchBias + flare * 0.45;
          g.pitch += (tp - g.pitch) * Math.min(1, dt * 5);
          g.roll += (bank - g.roll) * Math.min(1, dt * 3);
          g.look += (0 - g.look) * Math.min(1, dt * 5);
          if (g.perch && g.perch.water) r.position.y += 0;
        }
        r.rotation.set(0, g.yaw, 0, 'YXZ');
        r.rotateZ(g.pitch);
        r.rotateX(g.roll);
        if (g.mode === 'perched' && g.perch.water) r.rotation.z += Math.sin(now * 1.3) * 0.06;
        g.head.rotation.set(0, g.look, (g.mode === 'perched' ? Math.sin(now * 0.8 + g.phase) * 0.06 : -g.pitch * 0.6), 'YXZ');
        g.legs.visible = legs > 0 && !(g.mode === 'perched' && g.perch.water);
        g.fold = THREE.MathUtils.lerp(g.fold, fold, Math.min(1, dt * 7));
        const fl = flap ? Math.sin(now * (flap > 1 ? 15 : 10.5) + g.phase) : 0;
        const spread = 1 - g.fold;
        const showFolded = g.fold > 0.55;
        g.folded.visible = showFolded;
        g.folded.scale.set(1, 1, showFolded ? 0.6 + 0.4 * g.fold : 1);
        for (const w of g.wings) {
          w.inner.visible = !showFolded;
          const glide = 0.1 - flare * 0.25;
          const up = (fl * 0.8 + glide) * spread;
          w.inner.rotation.set(-w.s * up, -w.s * flare * 0.35, 0);
          w.outer.rotation.set(-w.s * (fl * 0.4 - 0.12 + flare * 0.1) * spread, 0, 0);
          // tucking in: wings sweep back along the body before they swap to the folded panels
          w.inner.rotation.y += -w.s * g.fold * 1.3;
          w.inner.scale.setScalar(1 - g.fold * 0.45);
        }
      }
    },
  };
  return api;
}

// ======================= CAT =======================
function catModel() {
  const root = new THREE.Group();
  const bodyG = new THREE.Group();
  root.add(bodyG);
  const white = [0.97, 0.95, 0.9], orange = [0.94, 0.6, 0.28], dark = [0.3, 0.25, 0.23], pink = [0.95, 0.62, 0.66];
  const calico = (v) => {
    const k1 = Math.sin(v.x * 13.0 + 0.6) + Math.cos(v.z * 11.0 + v.y * 6.0);
    const k2 = Math.sin(v.x * 9.0 - 2.0) * Math.cos(v.y * 14.0) + Math.sin(v.z * 7.0 + 1.0);
    if (v.y < -0.045) return white;
    if (k2 > 0.95) return dark;
    if (k1 > 0.55) return orange;
    return white;
  };
  const b = new GB();
  // torso (capsule along x) + chest + haunch
  b.add(new THREE.CapsuleGeometry(0.095, 0.2, 6, 14), { t: T.FABRIC, w: 0.15, l: 1, cff: (v) => calico(new THREE.Vector3(v.y, v.x, v.z)) }, M(0, 0, 0, 0, 0, Math.PI / 2, 1, 1, 0.9));
  b.sphere(0.09, { t: T.FABRIC, l: 1, cff: (v) => (v.y < 0.0 ? white : calico(v.clone().add(new THREE.Vector3(0.15, 0, 0)))) }, 0.15, 0.035, 0, 1, 1, 0.9, 12, 8);
  b.sphere(0.1, { t: T.FABRIC, l: 1, cff: (v) => calico(v.clone().add(new THREE.Vector3(-0.14, 0, 0))) }, -0.14, 0.01, 0, 1, 0.95, 0.95, 12, 8);
  bodyG.add(b.mesh(MAT.toon));
  // head
  const head = new THREE.Group();
  const hb = new GB();
  hb.sphere(0.092, { t: T.FABRIC, l: 1, cff: (v) => (v.x > 0.035 && v.y < 0.02 ? white : (v.y > 0.02 && v.z > -0.02 ? orange : (v.z < -0.03 && v.y > 0.0 ? dark : white))) }, 0, 0, 0, 0.95, 0.86, 1.08, 16, 12);
  hb.sphere(0.04, { c: white, l: 0.5 }, 0.07, -0.028, 0.026, 1, 0.8, 1, 8, 6);
  hb.sphere(0.04, { c: white, l: 0.5 }, 0.07, -0.028, -0.026, 1, 0.8, 1, 8, 6);
  // ears
  for (const s2 of [1, -1]) {
    hb.add(new THREE.ConeGeometry(0.038, 0.075, 4), { c: s2 > 0 ? orange : dark, l: 1 }, M(-0.005, 0.085, s2 * 0.05, -s2 * 0.32, Math.PI / 4, 0, 1, 1, 0.55));
    hb.add(new THREE.ConeGeometry(0.024, 0.05, 4), { c: pink, l: 0.3 }, M(0.008, 0.08, s2 * 0.05, -s2 * 0.32, Math.PI / 4, 0, 1, 1, 0.3));
    // anime eyes: dark ovals with a bright highlight
    hb.sphere(0.019, { c: [0.12, 0.14, 0.12], l: 0.2, w: 1 }, 0.078, 0.012, s2 * 0.036, 0.6, 1.25, 1, 8, 6);
    hb.sphere(0.006, { c: [1, 1, 1], e: 0.8, l: 0 }, 0.088, 0.02, s2 * 0.032, 1, 1, 1, 6, 4);
    // whiskers
    for (const dy of [-0.004, -0.016]) hb.bar([0.1, -0.025, s2 * 0.03], [0.09, -0.02 + dy, s2 * 0.13], 0.0016, { c: [0.98, 0.98, 0.98], l: 0 }, 3);
  }
  hb.sphere(0.009, { c: pink, l: 0 }, 0.104, -0.012, 0, 1, 0.8, 1.2, 6, 4);
  head.add(hb.mesh(MAT.toon));
  head.position.set(0.25, 0.085, 0);
  bodyG.add(head);
  // legs
  const legs = [];
  for (const [x, z] of [[0.15, 0.055], [0.15, -0.055], [-0.15, 0.06], [-0.15, -0.06]]) {
    const pivot = new THREE.Group();
    const lb = new GB();
    lb.add(new THREE.CapsuleGeometry(0.024, 0.11, 4, 8), { c: white, l: 0.9 }, M(0, -0.075, 0));
    lb.sphere(0.03, { c: white, l: 0.6 }, 0.012, -0.15, 0, 1.25, 0.65, 1, 8, 5);
    pivot.add(lb.mesh(MAT.toon));
    pivot.position.set(x, -0.03, z);
    bodyG.add(pivot);
    legs.push(pivot);
  }
  // tail: chain of overlapping capsules
  const tail = [];
  let parent = bodyG;
  for (let i = 0; i < 7; i++) {
    const seg = new THREE.Group();
    const tb = new GB();
    tb.add(new THREE.CapsuleGeometry(0.02 - i * 0.0012, 0.05, 3, 8), { c: i > 4 ? dark : (i % 3 === 1 ? white : orange), l: 0.9 }, M(0, 0.035, 0));
    seg.add(tb.mesh(MAT.toon));
    seg.position.set(i === 0 ? -0.22 : 0, i === 0 ? 0.03 : 0.062, 0);
    parent.add(seg);
    tail.push(seg);
    parent = seg;
  }
  setLayers(root, {});
  return { root, bodyG, head, legs, tail };
}

export function buildCat(scene) {
  const m = catModel();
  scene.add(m.root);
  const home = PROPS.catHome.clone();
  const nodes = {
    H: [home.x, home.z], A: [15.2, 12.3], B: [11.6, 12.6], C: [8.6, 12.0], D: [4.6, 11.4], E: [0.4, 12.6], F: [-2.6, 13.0],
    G: [-7.4, 12.8], I: [2.2, 17.2], J: [7.0, 18.6], K: [13.6, 17.8], Lx: [17.6, 14.4], N: [-3.2, 17.6], P: [-9.6, 16.0], Q: [-1.8, 9.6], R: [4.0, 14.2],
  };
  const edges = { H: ['A'], A: ['H', 'B', 'K', 'Lx'], B: ['A', 'C', 'R'], C: ['B', 'D', 'R'], D: ['C', 'E', 'R'], E: ['D', 'F', 'I', 'Q', 'R'], F: ['E', 'G', 'N', 'Q'], G: ['F', 'P'], I: ['E', 'J', 'N', 'R'], J: ['I', 'K', 'R'], K: ['J', 'A', 'Lx'], Lx: ['K', 'A'], N: ['F', 'I', 'P'], P: ['G', 'N'], Q: ['E', 'F'], R: ['B', 'C', 'D', 'E', 'I', 'J'] };
  const hy = (x, z) => groundAt(x, z);
  const cat = {
    m, state: 'hide', path: [], seg: 0, segT: 0, pos: new THREE.Vector3(home.x, home.y, home.z), yaw: Math.PI / 2, speed: 0,
    pauseUntil: 0, lookAt: 0, gait: 0, headYaw: 0, headPitch: 0, wantHome: false, sitting: 0,
    goOut(now) {
      if (this.state !== 'hide') return;
      // build a random walk that differs every time
      let cur = 'H';
      const route = ['H', 'A'];
      cur = 'A';
      const steps = 3 + Math.floor(rand() * 4);
      let prev = 'H';
      for (let i = 0; i < steps; i++) {
        const opts = edges[cur].filter((n) => n !== 'H' && n !== prev);
        const nx = opts[Math.floor(rand() * opts.length)];
        prev = cur; cur = nx;
        route.push(nx);
      }
      this.path = route.map((k) => {
        const [x, z] = nodes[k];
        return new THREE.Vector3(x + rr(-0.5, 0.5) * (k === 'H' ? 0 : 1), 0, z + rr(-0.5, 0.5) * (k === 'H' ? 0 : 1));
      });
      this.path[0].copy(home);
      this.pauses = this.path.map((_, i) => (i > 1 && rand() > 0.45 ? rr(2.5, 6) : 0));
      this.seg = 0; this.segT = 0; this.state = 'walk'; this.wantHome = false; this.speed = 0.55;
      this.graphPath = route;
    },
    goHome() {
      if (this.state === 'hide' || this.state === 'home') return;
      // path back through graph (BFS)
      const cur = this.graphPath ? this.graphPath[Math.min(this.graphPath.length - 1, this.seg + 1)] : 'A';
      const q = [[cur]], seen = new Set([cur]);
      let found = null;
      while (q.length) {
        const p = q.shift();
        const last = p[p.length - 1];
        if (last === 'H') { found = p; break; }
        for (const n of edges[last]) if (!seen.has(n)) { seen.add(n); q.push([...p, n]); }
      }
      const pts = [this.pos.clone()];
      for (const k of found || ['H']) {
        const [x, z] = nodes[k];
        pts.push(k === 'H' ? home.clone() : new THREE.Vector3(x, 0, z));
      }
      this.path = pts; this.pauses = pts.map(() => 0); this.seg = 0; this.segT = 0; this.state = 'home'; this.speed = 1.6;
    },
    update(now, dt, camera) {
      const r = m.root;
      let moving = false;
      const camD = camera.position.distanceTo(this.pos);
      if (this.state === 'walk' || this.state === 'home') {
        if (now < this.pauseUntil) {
          this.sitting = Math.min(1, this.sitting + dt * 2);
        } else {
          this.sitting = Math.max(0, this.sitting - dt * 3);
          const a = this.path[this.seg], b = this.path[this.seg + 1];
          if (!b) {
            if (this.state === 'home') { this.state = 'hide'; this.pos.copy(home); }
            else { this.goHome(); }
          } else {
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            this.segT += (this.speed * dt) / Math.max(d, 0.01);
            if (this.segT >= 1) {
              this.segT = 0; this.seg++;
              const pz = this.pauses[this.seg] || 0;
              if (pz > 0) this.pauseUntil = now + pz;
            }
            const aa = this.path[this.seg], bb = this.path[this.seg + 1] || aa;
            const k = this.segT;
            this.pos.set(aa.x + (bb.x - aa.x) * k, 0, aa.z + (bb.z - aa.z) * k);
            const tyaw = Math.atan2(-(bb.z - aa.z), bb.x - aa.x);
            let dy = tyaw - this.yaw;
            while (dy > Math.PI) dy -= Math.PI * 2;
            while (dy < -Math.PI) dy += Math.PI * 2;
            this.yaw += dy * Math.min(1, dt * 6);
            moving = true;
          }
        }
      } else if (this.state === 'hide') {
        this.pos.copy(home);
        this.sitting = 1;
        this.yaw += (Math.PI / 2 - this.yaw) * Math.min(1, dt * 3);
      }
      this.pos.y = hy(this.pos.x, this.pos.z);
      if (this.state === 'hide') this.pos.y = home.y;
      // gait
      if (moving) this.gait += dt * this.speed * 11;
      const sw = moving ? 1 : 0;
      r.position.copy(this.pos);
      r.rotation.set(0, this.yaw, 0, 'YXZ');
      const lying = this.state === 'hide' ? 1 : 0;
      m.bodyG.position.y = 0.2 - 0.07 * this.sitting - 0.05 * lying + Math.abs(Math.sin(this.gait)) * 0.012 * sw;
      m.bodyG.rotation.z = this.sitting * (lying ? 0 : 0.35);
      m.legs.forEach((l, i) => {
        const ph = i === 0 || i === 3 ? 0 : Math.PI;
        l.rotation.z = Math.sin(this.gait + ph) * 0.6 * sw + (i >= 2 ? -this.sitting * 0.9 * (1 - lying) : 0) + lying * (i < 2 ? 1.2 : -1.2);
      });
      m.tail.forEach((s, i) => {
        s.rotation.z = (i === 0 ? -0.75 + 0.45 * sw : 0.16) + Math.sin(now * (lying ? 1.2 : 2.0) - i * 0.6) * 0.12 - lying * 0.18;
        s.rotation.x = Math.sin(now * 0.9 - i * 0.5) * 0.1 + (lying ? 0.25 : 0);
      });
      // look at the camera when it comes close
      let tyaw = Math.sin(now * 0.4) * 0.3 * (1 - sw), tp = 0;
      if (camD < 9) {
        const lp = camera.position.clone();
        const dx = lp.x - this.pos.x, dz = lp.z - this.pos.z;
        let ang = Math.atan2(-dz, dx) - this.yaw;
        while (ang > Math.PI) ang -= Math.PI * 2;
        while (ang < -Math.PI) ang += Math.PI * 2;
        tyaw = THREE.MathUtils.clamp(ang, -1.3, 1.3);
        tp = THREE.MathUtils.clamp(Math.atan2(lp.y - this.pos.y, Math.hypot(dx, dz)), -0.2, 0.8);
      }
      this.headYaw += (tyaw - this.headYaw) * Math.min(1, dt * 4);
      this.headPitch += (tp - this.headPitch) * Math.min(1, dt * 4);
      m.head.rotation.set(0, this.headYaw, this.headPitch, 'YXZ');
    },
  };
  return cat;
}

// ======================= FISH =======================
export function buildFish(scene) {
  const fb = new GB();
  fb.lathe([[0, -0.11], [0.025, -0.08], [0.035, -0.02], [0.03, 0.05], [0.012, 0.09], [0, 0.1]], { c: [1, 1, 1], t: T.PLAIN, w: 0.8, l: 0.6, cf: (v) => (v.z > 0.012 ? [0.42, 0.55, 0.62] : [0.92, 0.95, 0.96]) }, 0, 0, 0, 10, 0, 0, Math.PI / 2);
  fb.add(new THREE.ConeGeometry(0.035, 0.06, 3), { c: [0.6, 0.7, 0.75], l: 0.6 }, M(0.13, 0, 0, 0, 0, Math.PI / 2, 1, 1, 0.3));
  const geo = fb.build();
  const schools = [
    { n: 22, c: new THREE.Vector3(17.2, -2.8, -5), path: (t) => new THREE.Vector3(17.6 + Math.sin(t * 0.11) * 1.4, -2.6 + Math.sin(t * 0.23) * 0.5, -6 + Math.sin(t * 0.07) * 7.5), scale: 1.9 },
    { n: 10, c: new THREE.Vector3(-5, -2.5, -2), path: (t) => new THREE.Vector3(-4.6 + Math.sin(t * 0.13 + 1) * 1.2, -2.6 + Math.sin(t * 0.2) * 0.4, -2.5 + Math.sin(t * 0.09 + 2) * 4.5), scale: 1.2 },
    { n: 8, c: new THREE.Vector3(10, -3, -15), path: (t) => new THREE.Vector3(9 + Math.sin(t * 0.1) * 6, -3.0 + Math.sin(t * 0.3) * 0.4, -16 + Math.cos(t * 0.1) * 2.2), scale: 1.6 },
  ];
  const total = schools.reduce((a, s) => a + s.n, 0);
  const im = new THREE.InstancedMesh(geo, MAT.toon, total);
  im.frustumCulled = false;
  setLayers(im, { refl: false });
  scene.add(im);
  const fish = [];
  schools.forEach((s, si) => {
    s.scatter = 0; s.lastScatter = -99;
    for (let i = 0; i < s.n; i++) fish.push({ s, off: new THREE.Vector3(rr(-1, 1), rr(-0.4, 0.4), rr(-1, 1)), ph: rand() * 6.28, sp: rr(0.6, 1.2), pos: s.c.clone(), yaw: 0 });
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  return {
    videoState: { schools, fish },
    update(now, dt, camera) {
      for (const s of schools) {
        const c = s.path(now);
        s.center = c;
        const d = camera.position.distanceTo(c);
        if (d < 11 && now - s.lastScatter > 12) { s.lastScatter = now; }
        const target = now - s.lastScatter < 5 ? 1 : 0;
        s.scatter += (target - s.scatter) * Math.min(1, dt * (target ? 3 : 0.4));
      }
      fish.forEach((f, i) => {
        const s = f.s;
        const spread = 1 + s.scatter * 2.4;
        const o = f.off;
        const tgt = new THREE.Vector3(
          s.center.x + (o.x * Math.cos(now * 0.3 * f.sp + f.ph) - o.z * Math.sin(now * 0.3 * f.sp)) * spread,
          Math.min(WL - 0.4, s.center.y + o.y * spread + Math.sin(now * f.sp + f.ph) * 0.1),
          s.center.z + (o.z * Math.cos(now * 0.3 * f.sp + f.ph) + o.x * Math.sin(now * 0.3 * f.sp)) * spread,
        );
        tgt.x = Math.min(19.6, Math.max(LAY.leftX + 0.6, tgt.x));
        tgt.z = Math.min(LAY.frontZ - 0.6, Math.max(-19.6, tgt.z));
        tgt.y = Math.max(seabedH(tgt.x, tgt.z) + 0.3, tgt.y);
        const prev = f.pos.clone();
        f.pos.lerp(tgt, Math.min(1, dt * (1.2 + s.scatter * 3)));
        const v = f.pos.clone().sub(prev);
        if (v.lengthSq() > 1e-7) {
          const ty = Math.atan2(-v.z, v.x);
          let dy = ty - f.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          f.yaw += dy * Math.min(1, dt * 5);
        }
        e.set(0, f.yaw + Math.sin(now * 9 * f.sp + f.ph) * 0.12, 0, 'YXZ');
        q.setFromEuler(e);
        sc.setScalar(s.scale);
        // fish geometry points along -x (head at -x) -> rotate PI
        const qq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
        m.compose(f.pos, qq, sc);
        im.setMatrixAt(i, m);
      });
      im.instanceMatrix.needsUpdate = true;
    },
  };
}

// ======================= DISTANT BOATS =======================
export function buildDistantBoat(scene) {
  const b = new GB();
  b.box(9, 1.6, 2.8, { c: [0.92, 0.93, 0.92], t: T.PAINT, l: 0.5 }, 0, 0.5, 0);
  b.box(2.6, 2.0, 2.2, { c: [0.95, 0.95, 0.95], t: T.PAINT, l: 0.5 }, -1.2, 2.2, 0);
  b.cyl(0.08, 0.08, 3.5, { c: [0.85, 0.85, 0.85] }, -1.2, 4.5, 0, 0, 0, 0, 6);
  b.box(9.1, 0.25, 2.9, { c: [0.25, 0.35, 0.5], l: 0.4 }, 0, -0.15, 0);
  const g = b.mesh(MAT.toon);
  // wake
  const wb = new GB();
  wb.box(16, 0.02, 1.0, { c: [0.97, 1.0, 1.0], e: 0.4, l: 0 }, -12, -0.25, 0);
  const wake = wb.mesh(MAT.toon);
  const group = new THREE.Group();
  group.add(g, wake);
  setLayers(group, { shadow: false, outline: true, refl: false });
  scene.add(group);
  group.visible = false;
  return {
    active: false, t0: 0,
    start(now) { this.active = true; this.t0 = now; this.dir = rand() > 0.5 ? 1 : -1; this.z = rr(-150, -132); group.visible = true; },
    update(now) {
      if (!this.active) return;
      const el = now - this.t0;
      const x = -170 + el * 4.5;
      group.position.set(this.dir * x, WL - 0.1 + Math.sin(now * 0.8) * 0.15, this.z);
      group.rotation.y = this.dir > 0 ? 0 : Math.PI;
      if (el > 340 / 4.5) { this.active = false; group.visible = false; }
    },
  };
}
