import * as THREE from '../vendor/three/three.module.min.js';
import { TAU, clamp, lerp, sstep, smooth01, easeInOut, gauss, mod } from './utils.js';
import { updateLife } from './life.js';

const CYCLE = 64;
const FLOW = { x: -0.78, z: 0.62 };

/* interpolate a keyed curve (periodic over 64s) with smoothstep segments */
function curve(c, keys) {
  c = mod(c, CYCLE);
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (c >= t0 && c <= t1) {
      return lerp(v0, v1, smooth01((c - t0) / (t1 - t0)));
    }
  }
  // wrap segment (last -> first + CYCLE)
  const [t0, v0] = keys[keys.length - 1], [t1, v1] = keys[0];
  const cc = c < keys[0][0] ? c + CYCLE : c;
  return lerp(v0, v1, smooth01((cc - t0) / (t1 + CYCLE - t0)));
}

const RAIN_KEYS = [
  [0, 0.46], [5, 0.44], [10, 0.38], [13.5, 0.29], [15.2, 0.21], [17.5, 0.12], [21.0, 0.08],
  [23.5, 0.12], [25.2, 0.22], [27.0, 0.39], [30.0, 0.63], [36.0, 0.69], [43.0, 0.60],
  [49.0, 0.58], [54.0, 0.55], [60.0, 0.52], [64, 0.46],
];

export function weatherAt(t, S) {
  const c = mod(t, CYCLE);
  const rain = clamp(curve(c, RAIN_KEYS) + 0.025 * Math.sin(t * 0.9), 0.06, 0.95);
  // wind
  const windBase = 0.26 + 0.07 * Math.sin(t * 0.37) + 0.04 * Math.sin(t * 0.91 + 1.1);
  // gust from the sea across the harbour
  const gustEnv = sstep(25.3, 26.5, c) * (1 - sstep(30.9, 32.8, c));
  const gustFront = -16 + (c - 25.8) * 5.7;
  // cloud & shade
  const cloud = sstep(46.3, 48.4, c) * (1 - sstep(52.3, 54.3, c));
  const darkExtra = gauss(c, 50.3, 1.15) * sstep(47.5, 49.2, c) * (1 - sstep(52.4, 53.4, c));
  const sunFactor = clamp(1 - 0.42 * cloud - 0.14 * darkExtra, 0.3, 1.0);
  const rainbow = clamp(sstep(0.22, 0.12, rain) * sstep(15.8, 18.2, c) * (1 - sstep(23.4, 25.2, c)), 0, 1) * 0.30;
  const lighthouseOn = sstep(48.9, 49.45, c) * (1 - sstep(52.85, 53.35, c));
  const cloudShadowX = 11.2 - (c - 46.0) * 3.25;
  return { c, rain, windBase, gustEnv, gustFront, cloud, darkExtra, sunFactor, rainbow, lighthouseOn, cloudShadowX };
}

/** JS mirror of the shader gust arrival at a world position. */
export function gustAt(x, z, wx) {
  const gd = x * FLOW.x + z * FLOW.z;
  const band = Math.exp(-Math.pow((gd - wx.gustFront) / 2.4, 2)) * wx.gustEnv;
  return band;
}
export function windAt(x, z, wx) {
  return clamp(wx.windBase * 0.9 + gustAt(x, z, wx) * 1.55, 0, 1.9);
}

/* ================================================================== environment */
export function applyEnvironment(t, dt, S) {
  const wx = weatherAt(t, S);
  S.weather = wx;
  const U = S.U;
  U.time.value = t;
  U.rain.value = wx.rain;
  U.wind.value = wx.windBase;
  U.gust.value = wx.gustEnv;
  U.gustFront.value = wx.gustFront;
  U.cloud.value = wx.cloud;
  U.sun.value = wx.sunFactor;
  U.rainbow.value = wx.rainbow;

  // lights
  const L = S.lights;
  L.sun.intensity = L.sunBase * (0.52 + 0.48 * wx.sunFactor);
  L.hemi.intensity = L.hemiBase * (1.0 + 0.05 * wx.cloud);
  L.fill.intensity = L.fillBase * (0.95 + 0.1 * wx.cloud);
  S.sunSprite.material.opacity = 0.85 * (0.55 + 0.45 * wx.sunFactor);

  // cloud shadow drifting over the model
  if (S.cloudShadow) {
    const cs = S.cloudShadow;
    cs.mesh.position.x = wx.cloudShadowX;
    cs.mesh.position.z = -0.6 + Math.sin(t * 0.17) * 0.7;
    cs.mat.opacity = 0.52 * wx.cloud;
    cs.mesh.visible = wx.cloud > 0.01;
  }
  // rainbow
  if (S.rainbow) {
    S.rainbow.mat.uniforms.uAlpha.value = wx.rainbow;
    S.rainbow.mesh.visible = wx.rainbow > 0.004;
  }

  // ---- lighthouse
  {
    const lh = S.lighthouse;
    const on = wx.lighthouseOn;
    lh.lampMat.color.setRGB(lerp(0.80, 1.0, on), lerp(0.74, 0.95, on), lerp(0.58, 0.74, on));
    lh.glowMat.opacity = 0.04 + 0.46 * on;
    lh.glow.scale.setScalar(1.6 + 0.95 * on);
    lh.beamMat.uniforms.uOn.value = on;
    lh.beamGroup.visible = on > 0.02;
    lh.beamGroup.rotation.y = t * 0.55;
    lh.lampLight.intensity = 0.6 + 8.5 * on;
    lh.lampLight.distance = 6 + 6 * on;
  }
  // ---- quay lamps subtle shimmer
  if (S.lamps) {
    S.lamps.forEach((l, i) => {
      l.glowMat.opacity = 0.52 + 0.08 * Math.sin(t * 5.3 + i * 2.1) + 0.03 * Math.sin(t * 13.0 + i);
      l.light.intensity = 3.2 + 0.25 * Math.sin(t * 4.7 + i * 1.7);
    });
  }

  // ---- dynamic tour boat & its mooring ropes
  const out = S.boatOut;
  if (out) {
    const b4 = out.boat, v = out.voyage;
    const info = v.at(t);
    if (info.active) {
      b4.root.position.set(info.pos.x, 0, info.pos.z);
      const yaw = Math.atan2(-info.tangent.z, info.tangent.x);
      b4.root.rotation.y = yaw;
    } else {
      b4.root.position.set(5.4, 0, 2.95);
      b4.root.rotation.y = Math.PI;
    }
    b4.root.updateMatrixWorld(true);
    b4.moving = info.active;
    b4.speed = info.active ? info.speed : 0;
    // ---- mooring ropes
    const rinfo = out.ropes;
    const gY = b4.cfg.gunwaleY + 0.06;
    const L = b4.cfg.L;
    const cleatsLocal = [new THREE.Vector3(L * 0.34, gY, 0.0), new THREE.Vector3(-L * 0.34, gY, 0.0)];
    // Map: rope 0 -> bow cleat -> bollard 0 (x 3.82) when moored at heading PI (bow at lower x)
    for (let i = 0; i < 2; i++) {
      const rope = rinfo.list[i];
      const A = rinfo.bollards[i].clone();
      const cleatW = cleatsLocal[i].clone().applyMatrix4(b4.root.matrixWorld);
      let vis = 1;
      let end = cleatW.clone();
      if (!info.active) {
        // moored: wind gently sways the lines
        rope.mesh.visible = true;
        rope.mat.opacity = 1;
        rope.update(A, end, 0.15 + 0.025 * Math.sin(t * 1.3 + i * 1.7), i * 1.6, t);
      } else {
        const tau = info.tau;
        const dur = v.duration;
        if (tau < 1.15) {
          const k = smooth01(tau / 1.15);
          end = cleatW.clone().lerp(new THREE.Vector3(rinfo.bollards[i].x, 1.28, 4.3), k);
          rope.mesh.visible = true;
          rope.mat.opacity = 1 - k;
          rope.update(A, end, 0.12 + 0.35 * k, i * 1.6, t);
        } else if (tau > dur - 1.5) {
          const k = smooth01((tau - (dur - 1.5)) / 1.5);
          end = new THREE.Vector3(rinfo.bollards[i].x, 1.3, 4.33).lerp(cleatW, k);
          rope.mesh.visible = true;
          rope.mat.opacity = k;
          rope.update(A, end, 0.3 * (1 - k) + 0.15, i * 1.6, t);
        } else {
          rope.mesh.visible = false;
        }
      }
    }
  }

  // ---- boats bobbing + wake response
  if (S.boats) {
    S.boats.forEach((b, i) => {
      const ph = b.phase;
      const mx = b.root.position.x, mz = b.root.position.z;
      const moving = b.isTour && b.moving;
      // moored boats feel the passing wake from further away than buoys do
      const wake = wakeInfluence(S, t, mx, mz, moving ? 1.75 : 4.3, moving ? 1.35 : 2.35);
      const rate = 0.86 + i * 0.11;
      const amp = b.bobAmp * (moving ? 1.5 : 1.0);
      const heave = Math.sin(t * rate + ph) * 0.022 * amp + Math.sin(t * 1.73 + ph * 1.7) * 0.008 * amp;
      const roll = Math.sin(t * rate * 0.82 + ph * 1.3) * 0.024 * amp + wake * 0.09 * Math.sin(t * 2.6 + ph + 1.0);
      const pitch = Math.sin(t * rate * 0.63 + ph * 0.7) * 0.013 * amp;
      const wakeHeave = wake * 0.045 * Math.sin(t * 2.8 + ph);
      if (moving) {
        b.bob.position.y = heave * 0.8 + 0.012 + 0.01 * Math.sin(t * 2.3 + ph);
        b.bob.rotation.x = roll * 0.8;
        b.bob.rotation.z = pitch * 0.6 - 0.018 * clamp(b.speed || 0, 0, 2);
      } else {
        b.bob.position.y = heave + wakeHeave;
        b.bob.rotation.x = roll;
        b.bob.rotation.z = pitch;
      }
      b.bob.position.x = Math.sin(t * 0.5 + ph) * 0.012 * (moving ? 0 : 1);
      // moored boats ease toward the quay as the swell breathes; the wake nudges them against the fenders
      b.bob.position.z = moving ? 0 : (-0.022 + 0.028 * Math.sin(t * 0.31 + ph * 2.1) + wake * 0.022 * Math.sin(t * 2.2 + ph));
    });
  }

  // ---- trees sway
  if (S.swayTrees) {
    for (const tr of S.swayTrees) {
      const wh = windAt(tr.pos.x, tr.pos.z, wx);
      const s = Math.sin(t * (0.62 + 0.28 * wh) + tr.phase);
      const c2 = Math.cos(t * 0.5 + tr.phase * 1.7);
      tr.g.rotation.z = s * tr.amp * (0.55 + 1.25 * wh) + wh * 0.035;
      tr.g.rotation.x = c2 * tr.amp * 0.6 * (0.45 + 1.1 * wh);
    }
  }

  // ---- flags on boats (CPU cloth)
  if (S.flags) {
    const tmp = new THREE.Vector3();
    for (const f of S.flags) {
      if (f.type === 'sway') {
        f.mesh.getWorldPosition(tmp);
        const wh = windAt(tmp.x, tmp.z, wx);
        f.mesh.rotation.z = Math.sin(t * f.freq + f.phase) * f.amp * (0.45 + 1.2 * wh) + wh * 0.07;
        f.mesh.rotation.x = Math.sin(t * f.freq * 0.73 + f.phase * 1.3) * f.amp * 0.65 * (0.4 + wh);
      } else if (f.mesh && f.baseGeo) {
        f.mesh.getWorldPosition(tmp);
        const wh = windAt(tmp.x, tmp.z, wx);
        const pos = f.mesh.geometry.attributes.position;
        const base = f.baseGeo.attributes.position;
        for (let i = 0; i < base.count; i++) {
          const bx = base.getX(i), by = base.getY(i);
          const wgt = Math.pow(clamp(bx / 0.34, 0, 1), 1.2);
          const z = (Math.sin(bx * 14.0 - t * (4.4 + 4.2 * wh) + f.phase) * 0.6
            + Math.sin(bx * 26.0 - t * 6.6 + f.phase * 1.7) * 0.25) * wgt * (0.05 + 0.24 * wh);
          pos.setXYZ(i, bx, by + Math.sin(bx * 10.0 - t * 3.0 + f.phase) * 0.02 * wgt * wh, z);
        }
        pos.needsUpdate = true;
        f.mesh.geometry.computeVertexNormals();
      }
    }
  }
  // hanging float strings at the net rack
  if (S.swayStrings) {
    for (const sitem of S.swayStrings) {
      const px = sitem.g.position.x, pz = 6.97;
      const wh = windAt(px, pz, wx);
      sitem.g.rotation.z = Math.sin(t * (1.1 + 0.5 * wh) + sitem.phase) * sitem.amp * (0.45 + 1.35 * wh) + wh * 0.14;
      sitem.g.rotation.x = Math.sin(t * 0.85 + sitem.phase * 1.4) * sitem.amp * 0.7 * (0.45 + wh);
    }
  }

  // ---- foams around tetrapods and wake lap
  if (S.foams) {
    for (const f of S.foams) {
      const wake = wakeInfluence(S, t, f.pos.x, f.pos.y);
      const baseOp = f.baseOp ?? 0.5;
      const osc = 0.5 + 0.5 * Math.sin(t * f.rate * 1.7 + f.phase);
      let op = baseOp * (0.72 + 0.3 * osc) + wake * 0.5;
      if (f.wakeLap) op = baseOp * (0.55 + 0.3 * osc) + wake * 0.55;
      f.m.opacity = clamp(op, 0, 0.92);
      const sc = f.base * (1 + 0.09 * Math.sin(t * f.rate * 2.1 + f.phase * 1.3) + wake * (f.wakeLap ? 0.35 : 0.5));
      f.m.scale.set(sc, 1, sc);
      f.m.rotation.y = Math.sin(t * 0.1 + f.phase) * 0.25;
    }
  }

  // ---- drifting mist over the far water
  if (S.mists) {
    for (const ms of S.mists) {
      const sp = ms.sp;
      if (sp.userData.y0 === undefined) sp.userData.y0 = sp.position.y;
      sp.position.x = ms.x0 + Math.sin(t * ms.speed * 0.55 + ms.phase) * 1.9 + Math.sin(t * 0.13 + ms.phase * 2.0) * 0.8;
      sp.position.y = sp.userData.y0 + Math.sin(t * ms.speed + ms.phase) * 0.07;
      ms.sp.material.opacity = ms.baseOp * (0.72 + 0.28 * Math.sin(t * ms.speed * 0.8 + ms.phase * 1.4));
      ms.sp.scale.set(ms.sx * (1 + 0.06 * Math.sin(t * ms.speed * 0.5 + ms.phase)), ms.sx * 0.25, 1);
    }
  }

  // ---- mooring lines tighten and slacken with the swell
  if (S.staticRopes) {
    for (const r of S.staticRopes) {
      const arr = r.geo.attributes.position.array, base = r.base, uv = r.uv;
      const extra = 0.024 + 0.030 * Math.sin(t * 0.42 + r.phase) + 0.014 * Math.sin(t * 0.93 + r.phase * 1.7);
      for (let i = 0; i < uv.count; i++) {
        const u = clamp(uv.getX(i), 0, 1);
        const k = Math.sin(Math.PI * u);
        arr[i * 3 + 1] = base[i * 3 + 1] - extra * k;
      }
      r.geo.attributes.position.needsUpdate = true;
    }
  }

  // ---- life (fish, gulls, cat, buoys, wake, far boat, drips)
  if (S.updaters) for (const u of S.updaters) u(t);
  updateLife(t, dt, S);

  // ---- puddle / water reflections share matrices updated in main render loop
  // interior lights gentle flicker
  if (S.warehouse && S.warehouse.lampLight) S.warehouse.lampLight.intensity = 8.4 + 0.35 * Math.sin(t * 3.1);
  if (S.waiting && S.waiting.lampLight) S.waiting.lampLight.intensity = 7.6 + 0.3 * Math.sin(t * 2.3 + 1.0);
  // the crooked station clock keeps time (second hand sweeps once a minute)
  if (S.clock) {
    S.clock.second.rotation.z = -(S.clock.second.userData.ang0 + t * (Math.PI * 2 / 60));
    S.clock.minute.rotation.z = -(S.clock.minute.userData.ang0 + t * (Math.PI * 2 / 3600));
    S.clock.hour.rotation.z = -(S.clock.hour.userData.ang0 + t * (Math.PI * 2 / 43200));
  }
  // the waiting-room noren flutters gently, leaning out in the gusts
  if (S.noren) {
    for (const n of S.noren) {
      const wh = windAt(-5.2, n.z, wx);
      n.p.rotation.z = Math.sin(t * (1.15 + 0.5 * wh) + n.phase) * 0.045 * (0.3 + wh) - 0.02 * wh;
      n.p.rotation.y = Math.sin(t * 0.9 + n.phase * 1.7) * 0.05 * (0.3 + wh);
    }
  }
}

const tmpV = new THREE.Vector3();

/* local copy of wake influence (to avoid circular import) */
function wakeInfluence(S, t, x, z, d0 = 1.75, w = 1.35) {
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
    val += Math.exp(-Math.pow((dist - d0) / w, 2)) * Math.exp(-d * 0.36) * 0.62;
  }
  return clamp(val, 0, 1.2);
}
