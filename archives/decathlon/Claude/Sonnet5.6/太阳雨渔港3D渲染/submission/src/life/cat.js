// 港猫：平时趴在倒扣的舢板下，雨疏时沿堤岸闲逛，每趟路线不同，雨密前跑回
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { rng, clamp, lerp, smooth, TAU, rgb } from '../core/util.js';
import { QUAY_Y, SLIPWAY } from '../config.js';
import { slipY } from '../world/base.js';

const ORANGE = rgb(0xec9a48), STRIPE = rgb(0xc56a2a), WHITE = rgb(0xfcf6ea), DARK = 0x2c2420;

function fur(lx, ly, lz) {
  if (ly < -0.028) return WHITE;
  return Math.sin(lx * 62 + Math.sin(lz * 40) * 1.4) > 0.55 ? STRIPE : ORANGE;
}

function makeCat() {
  const mat = toonMaterial({});
  const mesh = (fn, parent, p = [0, 0, 0]) => {
    const b = new Builder();
    fn(b);
    const m = new THREE.Mesh(b.geometry(), mat);
    m.position.set(...p);
    m.userData.castShadow = true;
    parent.add(m);
    return m;
  };
  const group = (parent, p = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.position.set(...p);
    parent.add(g);
    return g;
  };
  const root = new THREE.Group();
  const body = group(root, [0, 0.24, 0]);
  const torso = mesh((b) => {
    b.sphere(0.108, { s: [1.75, 1.0, 0.98], colorFn: (x, y, z) => fur(x * 1.75, y, z), ws: 72, hs: 56, line: 0.8 });
    b.sphere(0.112, { p: [-0.11, 0.0, 0], s: [1.05, 1.02, 1.04], colorFn: (x, y, z) => fur(x - 0.11, y, z), ws: 56, hs: 44, line: 0.5 });
    b.sphere(0.1, { p: [0.11, 0.005, 0], s: [1.0, 1.06, 0.98], colorFn: (x, y, z) => (y < 0.03 - Math.max(0, 0.05 - x) * 1.6 ? WHITE : fur(x + 0.11, y, z)), ws: 56, hs: 44, line: 0.5 });
  }, body);
  const head = group(body, [0.2, 0.085, 0]);
  mesh((b) => {
    b.sphere(0.098, { s: [0.95, 0.92, 1.08], colorFn: (x, y, z) => (x > 0.035 && y < 0.012 + Math.abs(z) * -0.25 + 0.01 ? WHITE : y > 0.045 && Math.sin(z * 120) > 0.3 ? STRIPE : ORANGE), ws: 64, hs: 48 });
    for (const s of [-1, 1]) {
      b.cone(0.046, 0.085, 4, { p: [-0.005, 0.095, s * 0.062], r: [s * 0.32, Math.PI / 4, -0.08], s: [0.75, 1, 1], c: ORANGE });
      b.cone(0.028, 0.055, 4, { p: [0.012, 0.09, s * 0.062], r: [s * 0.32, Math.PI / 4, -0.08], s: [0.5, 1, 1], c: 0xf4a8a0, line: 0.2 });
      b.sphere(0.028, { p: [0.082, -0.028, s * 0.022], c: WHITE, ws: 12, hs: 10, line: 0.35 });
      // 胡须
      for (let k = -1; k <= 1; k++) b.rod([0.092, -0.024 + k * 0.008, s * 0.035], [0.082, -0.022 + k * 0.026, s * 0.15], 0.0011, { c: 0xfffdf5, seg: 3, line: 0 });
    }
    b.sphere(0.0115, { p: [0.108, -0.012, 0], s: [0.8, 0.75, 1.2], c: 0xe8807a, ws: 8, hs: 6 });
    b.rod([0.105, -0.022, 0], [0.1, -0.04, 0], 0.0025, { c: DARK, seg: 3, line: 0 });
    for (const s of [-1, 1]) b.rod([0.1, -0.04, 0], [0.09, -0.046, s * 0.022], 0.0022, { c: DARK, seg: 3, line: 0 });
  }, head);
  const eyes = group(head, [0.083, 0.014, 0]);
  mesh((b) => {
    for (const s of [-1, 1]) {
      b.sphere(0.0225, { p: [0, 0, s * 0.038], s: [0.45, 1, 1], c: 0xc4e05a, emit: 0.55, ws: 14, hs: 12, line: 0.7 });
      b.sphere(0.0205, { p: [0.005, 0, s * 0.038], s: [0.4, 0.95, 0.42], c: 0x1a1612, ws: 10, hs: 8, line: 0 });
      b.sphere(0.0058, { p: [0.0145, 0.008, s * 0.038 + 0.006], c: 0xffffff, emit: 1.0, ws: 6, hs: 5, line: 0 });
    }
  }, eyes);
  const lids = group(head, [0.083, 0.014, 0]);
  mesh((b) => {
    for (const s of [-1, 1]) b.tube([[0.012, 0.0, s * 0.02], [0.016, -0.007, s * 0.038], [0.012, 0.0, s * 0.056]], 0.0032, { c: DARK, rs: 4, segs: 8, line: 0 });
  }, lids);
  // 项圈与铃铛
  mesh((b) => {
    b.torus(0.072, 0.011, { p: [0.175, 0.045, 0], r: [0, Math.PI / 2, 0], s: [1, 1, 1], c: 0x3f7fc0, ts: 26, rs: 6 });
    b.sphere(0.019, { p: [0.205, -0.02, 0], c: 0xf2c94a, spec: 1, emit: 0.2, ws: 10, hs: 8 });
  }, body);
  // 尾巴
  const tail = [];
  let parent = group(body, [-0.2, 0.035, 0]);
  for (let i = 0; i < 6; i++) {
    const seg = group(parent, i === 0 ? [0, 0, 0] : [-0.064, 0, 0]);
    const rad = 0.034 - i * 0.0022;
    mesh((b) => {
      const col = i % 2 ? STRIPE : ORANGE;
      b.cyl(rad * 0.94, rad, 0.068, 10, { p: [-0.033, 0, 0], r: [0, 0, Math.PI / 2], c: i === 5 ? WHITE : col, line: 0.35 });
      b.sphere(rad, { p: [0, 0, 0], c: col, ws: 10, hs: 8, line: 0.3 });
      if (i === 5) b.sphere(rad * 0.95, { p: [-0.065, 0, 0], c: WHITE, ws: 10, hs: 8 });
    }, seg);
    tail.push(seg);
    parent = seg;
  }
  // 腿
  const legs = [[0.12, 0.062], [0.12, -0.062], [-0.125, 0.07], [-0.125, -0.07]].map(([x, z], i) => {
    const hip = group(root, [x, 0.22, z]);
    const hind = i >= 2;
    mesh((b) => {
      if (hind) b.sphere(0.058, { p: [0.0, -0.022, 0], s: [1.05, 1.35, 0.72], c: ORANGE, ws: 14, hs: 10, line: 0.3 });
      // 上下两段同径同色、关节处不描边，读作一条连续的腿
      b.cyl(0.033, 0.0265, 0.112, 12, { p: [0, -0.055, 0], c: ORANGE, line: 0.35, open: true });
    }, hip);
    const knee = group(hip, [0, -0.11, 0]);
    mesh((b) => {
      b.sphere(0.0265, { c: ORANGE, ws: 12, hs: 10, line: 0.0 });
      b.cyl(0.0265, 0.0235, 0.058, 12, { p: [0, -0.029, 0], c: ORANGE, line: 0.35, open: true });
      b.cyl(0.0235, 0.023, 0.046, 12, { p: [0, -0.081, 0], c: WHITE, line: 0.35, open: true });
      b.sphere(0.031, { p: [0.014, -0.103, 0], s: [1.3, 0.78, 1.0], c: WHITE, ws: 14, hs: 10 });
    }, knee);
    return { hip, knee, x, z };
  });
  root.scale.setScalar(1.18);
  return { root, body, head, eyes, lids, tail, legs, torso };
}

// ───────── 路线 ─────────
const SHELTER = [10.17, 12.74];
const EXIT = [[9.55, 13.85], [6.2, 13.85]];
const NODES = {
  a: [5.2, 12.4], b: [5.0, 9.4], c: [3.6, 7.8], d: [1.4, 8.7], e: [-0.6, 7.7], f: [-2.6, 9.3], g: [-5.0, 8.4], h: [-7.6, 10.8],
  i: [-7.8, 14.6], j: [-2.6, 14.7], k: [2.6, 15.5], l: [6.6, 15.6], m: [-3.2, 7.2], n: [-7.4, 4.3], o: [7.9, 7.6], p: [4.1, 5.3],
};
const EDGES = ['Sa', 'Sl', 'ab', 'al', 'ak', 'bc', 'bo', 'cd', 'cp', 'pb', 'de', 'df', 'ef', 'em', 'mg', 'fg', 'gh', 'gn', 'nm', 'hi', 'ij', 'jk', 'kl', 'ob'];
const ADJ = {};
for (const [a, b] of EDGES) {
  (ADJ[a] ||= []).push(b);
  (ADJ[b] ||= []).push(a);
}
const posOf = (k) => (k === 'S' ? EXIT[1] : NODES[k]);

function shortestPath(from, to) {
  const prev = { [from]: null };
  const q = [from];
  while (q.length) {
    const u = q.shift();
    if (u === to) break;
    for (const v of ADJ[u]) if (!(v in prev)) { prev[v] = u; q.push(v); }
  }
  const path = [];
  for (let u = to; u; u = prev[u]) path.unshift(u);
  return path;
}

const WALK = 0.72, RUN = 2.7;

export function planTrip(seed, dur) {
  const r = rng(seed * 977 + 13);
  const segs = [];
  let t = 0;
  let cur = SHELTER;
  const move = (to, speed) => {
    const len = Math.hypot(to[0] - cur[0], to[1] - cur[1]);
    const d = len / speed;
    segs.push({ type: speed > 1.5 ? 'run' : 'walk', from: cur, to, t0: t, t1: t + d, len });
    t += d;
    cur = to;
  };
  const stay = (type, d, face) => {
    segs.push({ type, from: cur, to: cur, t0: t, t1: t + d, face });
    t += d;
  };
  stay('stretch', 1.4);
  move(EXIT[0], WALK);
  move(EXIT[1], WALK);
  let node = 'S', last = null;
  const runTime = (from) => {
    const p = shortestPath(from, 'S');
    let d = 0, c = posOf(from);
    for (let i = 1; i < p.length; i++) {
      const n = posOf(p[i]);
      d += Math.hypot(n[0] - c[0], n[1] - c[1]) / RUN;
      c = n;
    }
    d += Math.hypot(EXIT[0][0] - c[0], EXIT[0][1] - c[1]) / RUN + Math.hypot(SHELTER[0] - EXIT[0][0], SHELTER[1] - EXIT[0][1]) / RUN;
    return d;
  };
  let steps = 0;
  while (steps < 12) {
    const opts = ADJ[node].filter((n) => n !== last);
    const next = r.pick(opts.length ? opts : ADJ[node]);
    const len = Math.hypot(posOf(next)[0] - cur[0], posOf(next)[1] - cur[1]);
    if (t + len / WALK + runTime(next) + 0.6 > dur) break;
    move(posOf(next), WALK);
    last = node;
    node = next;
    steps++;
    const k = r();
    const room = dur - t - runTime(node) - 1;
    if (k < 0.3 && room > 3) stay('sit', r.range(1.8, Math.min(3.6, room)), r.range(-2.6, -0.5));
    else if (k < 0.45 && room > 2.2) stay('sniff', r.range(1.2, 2.0));
  }
  if (dur - t - runTime(node) > 1.5) stay('sit', dur - t - runTime(node) - 0.3, r.range(-2.4, -0.7));
  // 跑回
  const p = shortestPath(node, 'S');
  for (let i = 1; i < p.length; i++) move(posOf(p[i]), RUN);
  move(EXIT[0], RUN);
  move(SHELTER, RUN);
  return { segs, total: t };
}

const groundY = (x, z) => (x > SLIPWAY.x0 && x < 11 && z > SLIPWAY.z0 && z < SLIPWAY.z1 ? slipY(x) + 0.03 : QUAY_Y);
const yawTo = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// ───────── 姿态 ─────────
const POSES = {
  loaf: { y: 0.112, pitch: 0.02, hy: 0.075, legs: [[1.52, 0.0], [1.52, 0.0], [1.6, 0.0], [1.6, 0.0]], ly: 0.055, ls: 0.62, tail: [0.35, 0.05, 0, 0, 0, 0], curl: [0.55, 0.62, 0.6, 0.55, 0.5, 0.45], hz: 1.0 },
  stand: { y: 0.238, pitch: 0, hy: 0.085, legs: [[0, 0], [0, 0], [0, 0], [0, 0]], ly: 0.215, ls: 1, tail: [-0.75, -0.3, -0.22, -0.1, 0.08, 0.2], curl: [0, 0, 0, 0, 0, 0] },
  sit: { y: 0.198, pitch: 0.66, hy: 0.09, legs: [[0.04, 0], [0.04, 0], [1.35, -0.2], [1.35, -0.2]], ly: 0.215, ls: 1, tail: [0.9, 0.3, 0.1, 0, 0, 0], curl: [0.3, 0.5, 0.55, 0.6, 0.55, 0.5], hind: 0.085, front: 0.222 },
};

export function buildCat(scene) {
  const C = makeCat();
  scene.add(C.root);
  const trips = new Map();
  const tripFor = (e) => {
    const key = `${e.seed}:${e.dur}`;
    if (!trips.has(key)) trips.set(key, planTrip(e.seed, e.dur));
    return trips.get(key);
  };
  let look = 0;
  let lookUntil = -1;

  function state(t, env) {
    let trip = null, u = 0;
    for (const e of env.cats) {
      if (t >= e.t0) {
        const tr = tripFor(e);
        if (t - e.t0 < tr.total) {
          trip = tr;
          u = t - e.t0;
        }
      }
    }
    if (!trip) return { pos: SHELTER, yaw: -1.32, type: 'loaf', u: t, blend: 1, prev: 'loaf', phase: 0 };
    let i = 0;
    while (i < trip.segs.length - 1 && u >= trip.segs[i].t1) i++;
    const s = trip.segs[i];
    const k = clamp((u - s.t0) / Math.max(s.t1 - s.t0, 1e-3), 0, 1);
    const pos = [lerp(s.from[0], s.to[0], k), lerp(s.from[1], s.to[1], k)];
    const yawOf = (j) => {
      const g = trip.segs[j];
      if (!g) return -1.32;
      if (g.from !== g.to) return yawTo(g.from, g.to);
      if (g.face !== undefined) return g.face;
      return j > 0 ? yawOf(j - 1) : -1.32;
    };
    const turn = smooth(0, 0.35, u - s.t0);
    let yaw = angLerp(yawOf(i - 1), yawOf(i), turn);
    if (i === trip.segs.length - 1) yaw = angLerp(yaw, -1.32, smooth(0.6, 1.0, k));
    const poseOf = (g) => (!g ? 'loaf' : g.type === 'sit' ? 'sit' : g.type === 'stretch' ? 'stand' : 'stand');
    let phase = 0;
    for (let j = 0; j <= i; j++) {
      const g = trip.segs[j];
      if (g.from === g.to) continue;
      const d = j === i ? g.len * k : g.len;
      phase += d * (g.type === 'run' ? 11 : 24);
    }
    return { pos, yaw, type: s.type, u, k, blend: smooth(0, 0.45, u - s.t0), prev: poseOf(trip.segs[i - 1]), phase, segU: u - s.t0, end: trip.total - u };
  }

  function apply(S, t, camPos) {
    const target = S.type === 'loaf' ? 'loaf' : S.type === 'sit' ? 'sit' : 'stand';
    const A = POSES[S.prev] || POSES.stand, B = POSES[target];
    let b = S.blend;
    if (S.end !== undefined && S.end < 0.01) b = 1;
    const mix = (x, y) => lerp(x, y, b);
    let y = mix(A.y, B.y), pitch = mix(A.pitch, B.pitch);
    const hy = mix(A.hy, B.hy);
    const legs = [0, 1, 2, 3].map((i) => [mix(A.legs[i][0], B.legs[i][0]), mix(A.legs[i][1], B.legs[i][1])]);
    const lyF = mix(A.front ?? A.ly, B.front ?? B.ly), lyH = mix(A.hind ?? A.ly, B.hind ?? B.ly);
    const ls = mix(A.ls, B.ls);
    const tail = A.tail.map((v, i) => mix(v, B.tail[i]));
    const curl = A.curl.map((v, i) => mix(v, B.curl[i]));
    let headYaw = 0, headPitch = 0, bounce = 0;
    const ph = S.phase;
    if (S.type === 'walk') {
      const off = [Math.PI * 0.5, Math.PI * 1.5, 0, Math.PI];
      legs.forEach((l, i) => {
        l[0] = Math.sin(ph + off[i]) * 0.42 * b;
        l[1] = -Math.max(0, Math.cos(ph + off[i])) * 0.7 * b;
      });
      bounce = Math.abs(Math.sin(ph)) * 0.008;
      headPitch = Math.sin(ph * 2) * 0.03 + 0.05;
    } else if (S.type === 'run') {
      legs.forEach((l, i) => {
        const hind = i >= 2;
        const p = ph + (hind ? Math.PI * 0.75 : 0) + (i % 2) * 0.35;
        l[0] = Math.sin(p) * 0.95 + (hind ? -0.1 : 0.15);
        l[1] = -Math.max(0, Math.cos(p)) * 1.1;
      });
      bounce = Math.max(0, Math.sin(ph + 0.6)) * 0.085;
      pitch += Math.sin(ph + 1.6) * 0.16;
      tail[0] = -0.2;
      tail[1] = -0.1;
    } else if (S.type === 'stretch') {
      const k = Math.sin(clamp(S.k, 0, 1) * Math.PI);
      pitch = -0.34 * k;
      y -= 0.05 * k;
      legs[0][0] = legs[1][0] = 0.85 * k;
      headPitch = 0.45 * k;
      tail[0] = -0.75 - 0.5 * k;
    } else if (S.type === 'sniff') {
      const k = Math.sin(clamp(S.k, 0, 1) * Math.PI);
      headPitch = -0.7 * k;
      headYaw = Math.sin(t * 3) * 0.25 * k;
      pitch = -0.1 * k;
    } else if (S.type === 'sit') {
      headYaw = Math.sin(t * 0.7) * 0.55 * smooth(0.6, 1.5, S.segU);
      headPitch = -pitch * 0.9;
    } else {
      // 趴卧：呼吸、偶尔张望
      const w = Math.floor(t / 5.3);
      const f = smooth(0, 0.2, t / 5.3 - w);
      const pick = (n) => [0, 0.35, -0.3, 0, 0.15, -0.45][((n % 6) + 6) % 6];
      headYaw = lerp(pick(w - 1), pick(w), f);
      headPitch = -0.04;
    }
    const breathe = 1 + Math.sin(t * 2.1) * 0.012;
    const pos = S.pos;
    const gy = groundY(pos[0], pos[1]);
    C.root.position.set(pos[0], gy + bounce, pos[1]);
    const slope = pos[0] > SLIPWAY.x0 && pos[0] < 11 && pos[1] > SLIPWAY.z0 && pos[1] < SLIPWAY.z1 ? Math.atan2(SLIPWAY.yEnd - QUAY_Y, SLIPWAY.xEnd - SLIPWAY.x0) * Math.cos(S.yaw) : 0;
    C.root.rotation.set(0, S.yaw, slope, 'YXZ');
    C.body.position.y = y;
    C.body.rotation.z = pitch;
    C.torso.scale.set(1, breathe, breathe);
    C.legs.forEach((L, i) => {
      const hind = i >= 2;
      L.hip.position.y = hind ? lyH : lyF;
      L.hip.rotation.z = legs[i][0];
      L.knee.rotation.z = legs[i][1];
      L.hip.scale.y = ls;
      L.hip.scale.x = 1;
    });
    // 看向镜头
    let yawL = headYaw, pitchL = headPitch - pitch * (S.type === 'sit' ? 0 : 0.6);
    if (look > 0.001 && camPos) {
      C.root.updateMatrixWorld(true);
      const hp = C.head.getWorldPosition(new THREE.Vector3());
      const d = camPos.clone().sub(hp);
      const worldYaw = Math.atan2(-d.z, d.x);
      const rel = clamp(Math.atan2(Math.sin(worldYaw - S.yaw), Math.cos(worldYaw - S.yaw)), -1.7, 1.7);
      const elev = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.75) - pitch;
      yawL = lerp(yawL, rel, look);
      pitchL = lerp(pitchL, elev, look);
    }
    C.head.position.y = hy;
    C.head.rotation.set(0, yawL, pitchL, 'YXZ');
    // 眨眼
    const bk = (t + 1.3) % 4.7;
    const blink = bk < 0.16 ? Math.abs(bk - 0.08) / 0.08 : 1;
    const sleepy = S.type === 'loaf' && look < 0.3 && Math.floor(t / 11) % 3 === 2 ? 0 : 1;
    const open = Math.max(look, sleepy) * blink;
    C.eyes.scale.y = Math.max(open, 0.06);
    C.eyes.visible = open > 0.25;
    C.lids.visible = open <= 0.25;
    C.tail.forEach((s, i) => {
      const sway = Math.sin(t * (S.type === 'sit' ? 1.6 : 2.6) - i * 0.6) * (S.type === 'loaf' ? (i > 3 ? 0.1 : 0) : 0.09);
      s.rotation.set(0, curl[i] + sway, tail[i]);
    });
  }

  return {
    cat: C,
    reset() {
      look = 0;
      lookUntil = -1;
    },
    step(t, camPos, dt) {
      const hp = C.root.position;
      const near = camPos.distanceTo(hp) < 4.6;
      if (near) lookUntil = t + 2.5;
      const target = t < lookUntil ? 1 : 0;
      look += (target - look) * Math.min(1, dt * (target ? 3.2 : 1.6));
    },
    update(t, env, camPos) {
      apply(state(t, env), t, camPos);
    },
    position() {
      return C.root.position;
    },
  };
}
