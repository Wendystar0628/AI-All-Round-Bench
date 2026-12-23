// 视频镜头组 tour：14 个镜头，共 59 秒。每个镜头有自己的场景时刻 T0（硬切时换到各项目最好看的一刻），镜头内时间连续前进；
// 机位沿曲线等速移动，只有跟随坠落的泳圈、穿过门洞、收尾三处变速。画面只由 tour 时间决定，可逐帧复现。
import * as THREE from '../vendor/three/three.module.js';
import { clamp, lerp, ss } from './util.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), A = a => V(...a);
// 过若干点的平滑曲线，按弧长取点：u 0→1 匀速
const track = (...p) => { const c = new THREE.CatmullRomCurve3(p.map(A), false, 'centripetal'); c.arcLengthDivisions = 1200; const L = c.getLength(); return { L, at: (u, o) => u <= 1 ? c.getPointAt(clamp(u, 0, 1), o) : o.copy(c.getPointAt(1)) }; };
// 匀速走到 k 处后平滑降到 v1 倍速度：返回 0→1 的行程
const slow = (u, k, v1, w = 0.22) => { const f = x => { let s = 0; const n = 60; for (let i = 0; i < n; i++) { const q = (i + 0.5) / n * x; s += lerp(1, v1, ss(k - w, k + w, q)) * x / n; } return s; }; return f(u) / f(1); };

export class Tour {
  constructor(pk) {
    this.pk = pk; const P = pk.phase, run = k => pk.runs.find(r => r.key === k), J = k => run(k).J;
    // 让某条滑道的泳圈在镜头开始时恰好处于行程 tau 处；k 选第几班（决定云影与泳圈颜色）
    const when = (key, tau, k) => P[key] + k * run(key).period + tau, tmp = { p: [0, 0, 0], u: [0, 1, 0], f: [0, 0, 1], s: 1 }, pos = (j, tau, o) => o.set(...j.at(tau, tmp).p);
    const S = this.shots = []; const add = (id, dur, o) => S.push({ id, dur, fov: 46, half: 60, cd: 60, tilt: 0, ...o });
    const line = (a, b) => (u, o) => o.set(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u));
    const fixed = q => (u, o) => o.set(...q);
    // 平滑后的泳圈位置：以 tau 为中心 ±w 秒加权平均
    const soft = (j, tau, w, o) => { let n = 0; o.set(0, 0, 0); for (let i = -10; i <= 10; i++) { const g = 1 - (i / 11) ** 2; pos(j, tau + i * w / 10, tv); o.addScaledVector(tv, g); n += g; } return o.multiplyScalar(1 / n); }, tv = V();
    // 一、抵达
    { const c = track([270, 8.5, 92], [214, 12, 97], [170, 24, 103], [126, 46, 111]); add('bay', 6.0, { T0: 24, fov: 46, half: 180, p: c.at, q: line([-20, 6, 18], [-24, 4, 14]) }); }
    { const c = track([-7.5, 5.3, 143], [-0.4, 5.6, 114.5], [4.6, 6.4, 102], [8.2, 8.0, 91]); add('gate', 5.0, { T0: 40.6, ev: { fountain: 30 }, fov: 52, half: 50, p: (u, o) => c.at(slow(u, 0.52, 0.55), o), q: line([1, 9, 60], [1, 8, -40]) }); }
    { const c = track([-8, 2.5, 37], [-3, 2.3, 27.5], [3, 2.2, 18]); add('wave', 3.6, { T0: 79, ev: { wave: 60 }, cd: 85, fov: 54, half: 50, p: c.at, q: line([1, 2.0, -14], [2, 2.6, -14]) }); }
    // 二、环园
    { const c0 = V(-116, 9.6, 100); add('bucket', 4.6, { T0: 86.1, ev: { bucket: 80 }, fov: 50, half: 36, p: (u, o) => { const a = lerp(0.42, 0.87, u), r = 25.5; return o.set(c0.x + r * Math.sin(a), lerp(9.6, 11.2, u), c0.z + r * Math.cos(a)); }, q: fixed([-116, 10.4, 99.6]) }); }
    { const m = pk.motion, s0 = m.riverS(-41.5, -26), L = m.rivL, g = pk.riv.filter(f => f.g === 1); // 让一串泳圈恰好漂在镜头前面
      add('river', 5.2, { T0: (((s0 + 3 - g[0].s) % L) + L) % L / 1.35, fov: 58, half: 26, p: (u, o) => { const q = m.riverAt(s0 - 1 + 15 * u, 0.2); return o.set(q.p[0], lerp(1.25, 0.95, u), q.p[2]); }, q: (u, o) => { const q = m.riverAt(s0 + 8 + 15 * u, 0); return o.set(q.p[0], lerp(0.3, 0.45, u), q.p[2]); } }); }
    { const c = track([98, 7.2, 58], [107, 7.7, 57.2], [115, 8.3, 55]); add('surf', 2.8, { T0: 48, fov: 46, half: 70, p: c.at, q: line([70, 9, -30], [77, 10, -30]) }); }
    // 三、滑道
    { const j = J('speed'), c = track([-12.4, 44.8, -79.0], [-11.2, 45.4, -77.2], [-13.4, 45.4, -73.6]); add('launch', 4.2, { T0: 133.3, ev: { speed: 130 }, fov: 50, half: 40, p: (u, o, t) => { const d = Math.max(0, t - 1.0); c.at(u, o); o.y -= 27.3 * ss(0, 3.5, d); o.z += 11 * ss(0.3, 3.5, d); return o; }, q: (u, o, t) => { soft(j, 3.3 + t - 0.5 * ss(2.0, 4.2, t), 0.25, o); o.y += 1.1 * (1 - ss(1.2, 2.4, t)); return o; } }); }
    { const j = J('helixB'), t0 = 18.2; add('helix', 4.4, { T0: when('helixB', t0, 10), fov: 50, half: 36, p: (u, o) => { const a = lerp(-0.45, 0.60, u); return o.set(-32 + 14.2 * Math.sin(a), lerp(28.4, 25.0, u), -69 + 14.2 * Math.cos(a)); }, q: (u, o, t) => { soft(j, t0 + t, 0.6, o); return o.set(-32 + 0.45 * (o.x + 32), lerp(24.4, 21.8, u), -69 + 0.45 * (o.z + 69)); } }); }
    { add('loop', 3.2, { T0: when('loop', 5.85, 8), fov: 50, half: 36, p: line([36.0, 25.2, -79.2], [41.2, 24.4, -80.8]), q: line([38.2, 23.2, -96], [38.8, 23.2, -96]) }); }
    { add('funnel', 2.8, { T0: when('funnel', 4.9, 6), fov: 62, half: 36, p: line([-107.5, 28.4, -80.5], [-112.4, 25.4, -84.6]), q: line([-124, 12, -89], [-124.8, 11.4, -88.7]) }); }
    { const j = J('coaster'), t0 = 12.5; add('coaster', 3.8, { T0: when('coaster', t0, 11), fov: 56, half: 36, p: (u, o, t) => { soft(j, t0 + t - 0.95, 0.75, o); o.y += 3.1; return o; }, q: (u, o, t) => { soft(j, t0 + t + 0.45, 0.6, o); o.y += 0.5; return o; } }); }
    { const c = track([21, 27, -80], [20.5, 19.5, -65], [19.5, 12, -49], [18.6, 7.4, -36]); add('race', 5.4, { T0: 184.3, ev: { race: 180 }, fov: 50, half: 50, p: c.at, q: (u, o) => o.set(6.6, lerp(23.0, 1.2, ss(0, 1, u) * 0.5 + u * 0.5), lerp(-83, -46, ss(0, 1, u) * 0.4 + u * 0.6)) }); }
    // 四、收尾
    { add('top', 3.0, { T0: 210, ev: { wave: 199 }, cd: 79, fov: 56, half: 140, p: line([10, 61.5, -115], [7.4, 57.2, -90.5]), q: line([-1, 4, -36], [-3, 2, -24]) }); }
    { const c0 = V(-8, 33, 0); add('all', 5.0, { T0: 213, ev: { wave: 199 }, cd: 76, fov: 44, half: 180, p: (u, o) => { const e = 1 - Math.pow(1 - u, 2.0), a = lerp(-0.20, Math.atan2(86, 262), e), r = lerp(256, Math.hypot(86, 262), e); return o.set(c0.x + r * Math.sin(a), lerp(84, 98, e), c0.z + r * Math.cos(a)); }, q: fixed([-8, 33, 0]) }); }
    this.len = Math.round(S.reduce((s, v) => s + v.dur, 0) * 1000) / 1000; let t = 0; for (const s of S) { s.t0 = t; t += s.dur; }
  }
  shotAt(t) { let s = this.shots[0]; for (const v of this.shots) if (t >= v.t0 - 1e-6) s = v; return s; }
  // 摆好镜头，返回这一刻的场景时间、事件开始时刻、倒计时与动态阴影范围
  at(t, cam) {
    const s = this.shotAt(t), l = t - s.t0, u = l / s.dur, p = this.P ||= V(), q = this.Q ||= V(); s.p(u, p, l); s.q(u, q, l); cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(q); if (s.tilt) cam.rotateX(s.tilt * Math.PI / 180); cam.fov = typeof s.fov === 'function' ? s.fov(u) : s.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return { shot: s.id, T: s.T0 + l, ev: { ...OFF, ...s.ev }, cd: Math.max(0, s.cd - l), focus: s.half > 100 ? CENTER : q, half: s.half };
  }
}
const OFF = { wave: -1e4, bucket: -1e4, speed: -1e4, race: -1e4, fountain: -1e4 }, CENTER = V(0, 0, 0);
