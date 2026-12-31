// 机器人的骨架：姿势 → 26 个分段的位置和朝向。纯计算，不碰画布。从影片工程搬来，加了 reshape。
// 坐标：x 向前（画面里从左往右），y 向上，z 向观众（机器人的右手边）。单位米，角度用度。
import * as THREE from 'three';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const rad = Math.PI / 180, lerp = (a, b, k) => a + (b - a) * k;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const euler = (() => { const e = new THREE.Euler(); return (q, x, y, z, order) => q.setFromEuler(e.set(x * rad, y * rad, z * rad, order)); })();

// 主要的 14 段：0 骨盆 1 躯干 2–4 左腿 5–7 右腿 8–10 左臂 11–13 右臂；14–25 是手指
const parent = [-1, 0, 0, 2, 3, 0, 5, 6, 1, 8, 9, 1, 11, 12, 10, 14, 10, 16, 10, 18, 13, 20, 13, 22, 13, 24];
const offset = [[0, 0, 0], [0, .12, 0], [0, 0, -.095], [0, -.435, 0], [0, -.425, 0], [0, 0, .095], [0, -.435, 0], [0, -.425, 0],
  [0, .36, -.205], [0, -.315, 0], [0, -.265, 0], [0, .36, .205], [0, -.315, 0], [0, -.265, 0],
  [.016, -.03, 0], [0, -.042, 0], [0, -.09, -.024], [0, -.045, 0], [0, -.09, .024], [0, -.045, 0],
  [.016, -.03, 0], [0, -.042, 0], [0, -.09, .024], [0, -.045, 0], [0, -.09, -.024], [0, -.045, 0]].map(a => V(...a));
const mass = [[9, 0, .035, 0], [17.4, 0, .289, 0], [7.2, 0, -.2, 0], [4.15, 0, -.19, 0], [1.25, .04, -.052, 0], [7.2, 0, -.2, 0], [4.15, 0, -.19, 0], [1.25, .04, -.052, 0],
  [2, 0, -.148, 0], [1.3, 0, -.127, 0], [.9, .01, -.06, 0], [2, 0, -.148, 0], [1.3, 0, -.127, 0], [.9, .01, -.06, 0]];
const THIGH = .435, SHIN = .425, UPPER = .315, FORE = .265, ANKLE = .09, TOE = .15, HEEL = -.075;
const hold = { grip: V(.032, -.1, 0), press: V(.022, -.075, 0) };

export const REST = {
  at: [0, .95, 0], turn: [0, 0, 0], waist: [0, 0, 0],
  LL: [0, 0, 0, 0, 0, 0], RL: [0, 0, 0, 0, 0, 0], LA: [0, 7, 0, 12, 0, 0, 0], RA: [0, 7, 0, 12, 0, 0, 0], LG: .2, RG: .2, pin: {},
};
export const pose = p => ({ ...REST, ...p, pin: { ...(p?.pin) } });

// 两节肢体够到目标：root 根部，goal 末端，bend 中间关节朝哪边弯
const _d = V(), _p = V(), _m = V(), _x = V(), _y = V(), _z = V(), _mat = new THREE.Matrix4();
function frame(q, x, y) { _z.crossVectors(x, y).normalize(); _x.crossVectors(y, _z); return q.setFromRotationMatrix(_mat.makeBasis(_x, y, _z)); }
function reach(root, goal, a, b, bend, arm, q1, q2) {
  _d.subVectors(goal, root); const far = _d.length() || 1e-6, d = Math.min(far, (a + b) * .9995); _d.divideScalar(far);
  _p.copy(bend).addScaledVector(_d, -bend.dot(_d)); if (_p.lengthSq() < 1e-8) _p.set(-_d.y, _d.x, 0); _p.normalize();
  const c = (a * a + d * d - b * b) / (2 * a * d), s = Math.sqrt(Math.max(0, 1 - c * c));
  _m.copy(root).addScaledVector(_d, a * c).addScaledVector(_p, a * s);
  const front = _p.clone().multiplyScalar(arm ? -1 : 1), end = root.clone().addScaledVector(_d, d);
  _y.subVectors(root, _m).normalize(); frame(q1, front, _y.clone());
  _y.subVectors(_m, end).normalize(); frame(q2, front, _y.clone());
  return end;
}

// 姿势 → 一帧：{ p: 26 个位置, q: 26 个朝向（都在世界里）, g: 两手握紧的程度 }
export function solve(ps) {
  if (ps.solved) return ps;
  const p = Array.from({ length: 26 }, () => V()), q = Array.from({ length: 26 }, Q), t = Q(), v = V();
  const { at, turn, waist, pin } = ps;
  const root = () => {
    p[1].copy(offset[1]).applyQuaternion(q[0]).add(p[0]);
    for (const i of [2, 5]) p[i].copy(offset[i]).applyQuaternion(q[0]).add(p[0]);
    for (const i of [8, 11]) p[i].copy(offset[i]).applyQuaternion(q[1]).add(p[1]);
  };
  p[0].set(...at); euler(q[0], turn[2] || 0, turn[0], -turn[1], 'YZX');
  q[1].copy(q[0]).multiply(euler(t, waist[1], waist[0], -waist[2], 'YXZ')); root();
  // 脚踩住的地方
  const feet = {};
  for (const [side, i] of [['L', 2], ['R', 5]]) {
    const f = pin[side + 'F']; if (!f || !(f.w ?? 1)) continue;
    const pitch = f.pitch || 0, pivot = pitch > 0 ? TOE : HEEL, fq = euler(Q(), f.roll || 0, f.yaw ?? turn[0], -pitch - (f.slope || 0) * -1, 'YZX');
    const base = euler(Q(), f.roll || 0, f.yaw ?? turn[0], f.slope || 0, 'YZX');
    const goal = V(pivot, 0, 0).applyQuaternion(base).add(v.set(...f.at)).add(V(-pivot, ANKLE, 0).applyQuaternion(fq));
    feet[side] = { q: fq, goal, w: f.w ?? 1 };
  }
  // 腿伸到头还够不着时，身子自己往下坐，脚不离地
  if (!ps.com && ps.sit !== false) for (const [side, i] of [['L', 2], ['R', 5]]) if (feet[side]?.w > .995) {
    const g = feet[side].goal, dx = p[i].x - g.x, dz = p[i].z - g.z, top = g.y + Math.sqrt(Math.max(.02, .8585 ** 2 - dx * dx - dz * dz));
    if (p[i].y > top) { p[0].y -= p[i].y - top; root(); }
  }
  for (const [side, i, m] of [['L', 2, -1], ['R', 5, 1]]) {
    const a = ps[side + 'L'];
    // 髋：外转、外展、前抬；膝弯；踝：勾脚、外翻
    q[i].copy(q[0]).multiply(euler(t, -a[1] * m, -a[0] * m, a[2], 'YXZ'));
    q[i + 1].copy(q[i]).multiply(euler(t, 0, 0, -a[3], 'XYZ'));
    q[i + 2].copy(q[i + 1]).multiply(euler(t, 0, 0, a[4], 'XYZ')).multiply(euler(t, -(a[5] || 0) * m, 0, 0, 'XYZ'));
    p[i + 1].copy(offset[i + 1]).applyQuaternion(q[i]).add(p[i]); p[i + 2].copy(offset[i + 2]).applyQuaternion(q[i + 1]).add(p[i + 1]);
    const f = feet[side];
    if (f) {
      const goal = p[i + 2].clone().lerp(f.goal, f.w), knee = V(1, 0, 0).applyQuaternion(q[i]);
      if (f.w > .5) knee.lerp(V(1, 0, 0).applyQuaternion(f.q), .35 * f.w).add(V(0, .25, 0).applyQuaternion(q[0]));
      const end = reach(p[i], goal, THIGH, SHIN, knee, false, q[i], q[i + 1]);
      p[i + 1].copy(offset[i + 1]).applyQuaternion(q[i]).add(p[i]); p[i + 2].copy(end); q[i + 2].slerp(f.q, f.w);
    }
  }
  const g = [ps.LG, ps.RG];
  for (const [side, i, m, n] of [['L', 8, -1, 0], ['R', 11, 1, 1]]) {
    const a = ps[side + 'A'], h = pin[side + 'H'];
    // 肩：前抬、外展、上臂转；肘弯；前臂转、腕前后、腕左右
    q[i].copy(q[1]).multiply(euler(t, 0, 0, a[0], 'XYZ')).multiply(euler(t, -a[1] * m, 0, 0, 'XYZ')).multiply(euler(t, 0, -(a[2] || 0) * m, 0, 'XYZ'));
    q[i + 1].copy(q[i]).multiply(euler(t, 0, 0, a[3], 'XYZ')).multiply(euler(t, 0, -(a[4] || 0) * m, 0, 'XYZ'));
    q[i + 2].copy(q[i + 1]).multiply(euler(t, 0, 0, a[5] || 0, 'XYZ')).multiply(euler(t, -(a[6] || 0) * m, 0, 0, 'XYZ'));
    p[i + 1].copy(offset[i + 1]).applyQuaternion(q[i]).add(p[i]); p[i + 2].copy(offset[i + 2]).applyQuaternion(q[i + 1]).add(p[i + 1]);
    if (h && (h.w ?? 1)) {
      const w = h.w ?? 1, spot = V(...h.at), press = h.kind === 'press', axis = V(...(h.axis || [0, 0, 1])).normalize();
      // 手指方向：握杆时顺着手臂过去，按住时用给的方向
      const fingers = h.fingers ? V(...h.fingers) : V().subVectors(spot, p[i]);
      const hq = Q();
      if (press) { const palm = V(...(h.palm || [0, -1, 0])).normalize(); fingers.addScaledVector(palm, -fingers.dot(palm)).normalize(); frame(hq, palm, fingers.negate()); }
      else {
        fingers.addScaledVector(axis, -fingers.dot(axis)).normalize(); const up = fingers.negate(), palm = V().crossVectors(up, axis);
        if (palm.dot(V(...(h.palm || [1, 0, 0]))) < 0) palm.negate(); frame(hq, palm, up);
      }
      const goal = spot.sub(hold[press ? 'press' : 'grip'].clone().applyQuaternion(hq)); goal.copy(p[i + 2].clone().lerp(goal, w));
      const elbow = h.elbow ? V(...h.elbow) : V(-1, 0, 0).applyQuaternion(q[i]);
      const end = reach(p[i], goal, UPPER, FORE, elbow, true, q[i], q[i + 1]);
      p[i + 1].copy(offset[i + 1]).applyQuaternion(q[i]).add(p[i]); p[i + 2].copy(end); q[i + 2].slerp(hq, w);
      // 前臂跟着手转
      const y = V(0, 1, 0).applyQuaternion(q[i + 1]), x = V(1, 0, 0).applyQuaternion(q[i + 2]); x.addScaledVector(y, -x.dot(y));
      if (x.lengthSq() > .02) frame(q[i + 1], x.normalize(), y);
      g[n] = lerp(g[n], h.grip ?? (press ? 0 : 1), w);
    }
  }
  const f = { solved: true, p, q, g }; fingers(f);
  if (ps.com) shift(f, V(...ps.com).sub(com(f)));
  return f;
}
const thumb = Q().set(0, 0, Math.SQRT1_2, Math.SQRT1_2);
function fingers(f) {
  const t = Q();
  for (const [hand, first, n] of [[10, 14, 0], [13, 20, 1]]) {
    const g = f.g[n], set = (i, up, q) => { f.q[i].copy(f.q[up]).multiply(q); f.p[i].copy(offset[i]).applyQuaternion(f.q[up]).add(f.p[up]); };
    set(first, hand, Q().copy(thumb).multiply(euler(t, 0, 0, lerp(16, -20, g), 'XYZ'))); set(first + 1, first, euler(t, 0, 0, lerp(-4, -72, g), 'XYZ'));
    for (const k of [2, 4]) { set(first + k, hand, euler(t, 0, 0, lerp(3, 24, g), 'XYZ')); set(first + k + 1, first + k, euler(t, 0, 0, lerp(6, 88, g), 'XYZ')); }
  }
}
export function com(f) { const c = V(), v = V(); for (let i = 0; i < 14; i++) { const [m, ...o] = mass[i]; c.addScaledVector(v.set(...o).applyQuaternion(f.q[i]).add(f.p[i]), m / 60); } return c; }
export const shift = (f, d) => { for (const p of f.p) p.add(d); return f; };
export const clone = f => ({ solved: true, p: f.p.map(p => p.clone()), q: f.q.map(q => q.clone()), g: [...f.g] });

// 每段相对上一段的转角，拿来在两个姿势之间平滑过渡
const local = f => f.q.slice(0, 14).map((q, i) => i ? f.q[parent[i]].clone().invert().multiply(q) : q.clone());
function build(qs, g, at = V()) {
  const f = { solved: true, p: Array.from({ length: 26 }, () => V()), q: Array.from({ length: 26 }, Q), g };
  for (let i = 0; i < 14; i++) { const u = parent[i]; if (u < 0) { f.q[0].copy(qs[0]); f.p[0].copy(at); } else { f.q[i].copy(f.q[u]).multiply(qs[i]); f.p[i].copy(offset[i]).applyQuaternion(f.q[u]).add(f.p[u]); } }
  fingers(f); return f;
}
// 两个姿势之间：转角按最短的方向走，骨盆走直线。a、b 是姿势或一帧
export function tween(a, b, k) {
  a = solve(a); b = solve(b); if (k <= 0) return a; if (k >= 1) return b;
  const A = local(a), B = local(b); return build(A.map((q, i) => q.slerp(B[i], k)), [lerp(a.g[0], b.g[0], k), lerp(a.g[1], b.g[1], k)], a.p[0].clone().lerp(b.p[0], k));
}

// 骨盆位置和 26 个分段的朝向 → 一帧，手指也照给的来。实测动作用
export function rigid(at, q, g = [.1, .1]) {
  const p = [at.clone()]; for (let i = 1; i < 26; i++) p[i] = offset[i].clone().applyQuaternion(q[parent[i]]).add(p[parent[i]]);
  return { solved: true, p, q, g };
}
// 两帧之间，手指也一起过渡
export function between(a, b, k) {
  a = solve(a); b = solve(b); const rel = f => f.q.map((q, i) => i ? f.q[parent[i]].clone().invert().multiply(q) : q.clone()), A = rel(a), B = rel(b), q = [];
  A.forEach((x, i) => { x.slerp(B[i], k); q[i] = i ? q[parent[i]].clone().multiply(x) : x; });
  return rigid(a.p[0].clone().lerp(b.p[0], k), q, [lerp(a.g[0], b.g[0], k), lerp(a.g[1], b.g[1], k)]);
}
// 身子挪动以后，把脚踝、手腕放回 goals 里的 { LF: { p, q }, … }（不写 q 就跟着前臂、小腿转，bend 是肘、膝朝哪边弯），大小腿、上臂前臂跟着重新弯
export function repin(f, goals) {
  const q = f.q.map(x => x.clone()), rel = f.q.map((x, i) => i ? f.q[parent[i]].clone().invert().multiply(x) : x);
  for (const [k, i] of [['LF', 2], ['RF', 5], ['LH', 8], ['RH', 11]]) {
    const g = goals[k]; if (!g) continue; const arm = i > 7, d = f.p[i + 2].clone().sub(f.p[i]).normalize(), bend = f.p[i + 1].clone().sub(f.p[i]); bend.addScaledVector(d, -bend.dot(d));
    if (bend.length() < .01) bend.set(arm ? -1 : 1, 0, 0).applyQuaternion(f.q[i]);
    // 原来两节各自绕轴转了多少，弯过去以后照样转多少，动作才接得上
    const solveTo = (p, to, x, y) => reach(f.p[i], p, arm ? UPPER : THIGH, arm ? FORE : SHIN, to, arm, x, y), own = [Q(), Q()];
    solveTo(f.p[i + 2], bend, ...own); solveTo(g.p, g.bend ? V(...g.bend) : bend, q[i], q[i + 1]); own.forEach((o, n) => q[i + n].multiply(o.invert().multiply(f.q[i + n]))); if (g.q) q[i + 2].copy(g.q); else q[i + 2].copy(q[i + 1]).multiply(rel[i + 2]);
  }
  for (let i = 14; i < 26; i++) q[i].copy(q[parent[i]]).multiply(rel[i]);
  return rigid(f.p[0], q, f.g);
}

// 平滑曲线：不过冲，相邻两个值一样时就停住不动，踩住的脚和抓住的手因此不会滑
function curve(ts, ys, t) {
  const n = ts.length; if (t <= ts[0] || n < 2) return ys[0]; if (t >= ts[n - 1]) return ys[n - 1];
  let i = 0; while (t > ts[i + 1]) i++;
  const h = j => ts[j + 1] - ts[j], d = j => (ys[j + 1] - ys[j]) / h(j);
  const m = j => { if (n === 2) return d(0); if (j === 0) return d(0) * d(1) <= 0 ? d(0) : d(0); if (j === n - 1) return d(n - 2); const a = d(j - 1), b = d(j); if (a * b <= 0) return 0; const w1 = 2 * h(j) + h(j - 1), w2 = h(j) + 2 * h(j - 1); return (w1 + w2) / (w1 / a + w2 / b); };
  const H = h(i), s = (t - ts[i]) / H, s2 = s * s, s3 = s2 * s;
  return ys[i] * (2 * s3 - 3 * s2 + 1) + H * m(i) * (s3 - 2 * s2 + s) + ys[i + 1] * (3 * s2 - 2 * s3) + H * m(i + 1) * (s3 - s2);
}
const flat = (list, get) => { const first = get(list[0]); return first.map((_, c) => list.map(p => get(p)[c])); };
function blendPoses(ts, list, t) {
  const out = { pin: {} }, arr = key => flat(list, p => p[key]).map(ys => curve(ts, ys, t));
  for (const k of ['at', 'turn', 'waist', 'LL', 'RL', 'LA', 'RA']) out[k] = arr(k);
  for (const k of ['LG', 'RG']) out[k] = curve(ts, list.map(p => p[k]), t);
  out.sit = list[0].sit;
  for (const k of ['LF', 'RF', 'LH', 'RH']) {
    const have = list.map(p => p.pin[k]); if (!have.some(Boolean)) continue;
    // 没钉住的那几个关键姿势，沿用最近一次的位置，只把力道降到 0
    const near = i => { for (let d = 1; d < list.length; d++) { if (have[i - d]) return have[i - d]; if (have[i + d]) return have[i + d]; } };
    const pins = have.map((h, i) => h ? { w: 1, pitch: 0, ...h } : { pitch: 0, ...near(i), w: 0 });
    const j = Math.max(0, ts.findLastIndex(x => x <= t)), base = pins[j].w ? pins[j] : pins[Math.min(j + 1, pins.length - 1)];
    const o = { ...base, w: curve(ts, pins.map(p => p.w), t), pitch: curve(ts, pins.map(p => p.pitch || 0), t) };
    o.at = [0, 1, 2].map(c => curve(ts, pins.map(p => p.at[c]), t));
    for (const c of ['slope', 'yaw', 'roll']) if (pins.some(p => p[c] !== undefined)) o[c] = curve(ts, pins.map(p => p[c] ?? 0), t);
    if (o.lift === undefined && pins[j].w && pins[j + 1]?.w && (k === 'LF' || k === 'RF')) {   // 换脚步时抬一下脚
      const a = pins[j].at, b = pins[j + 1].at, far = Math.hypot(a[0] - b[0], a[2] - b[2]); if (far > .02) o.at[1] += Math.sin(Math.PI * (t - ts[j]) / (ts[j + 1] - ts[j])) * Math.min(.14, far * .35);
    }
    out.pin[k] = o;
  }
  return pose(out);
}

// 一串动作。keys = [[秒, 姿势, 方式], …]，方式写在一段开始的那个姿势上：
//   不写      平滑过去，钉住的手脚不动
//   'air'     从这里离地，到下一个不带 'air' 的姿势落地。重心走抛物线，中间带 'air' 的姿势只取身体的形状
//   {air: 高} 同上，并指定弧线比两端连线高出多少米。不写时按时长和重力算
export function sequence(keys) {
  keys = keys.map(([t, p, how]) => ({ t, p: p.solved ? p : pose(p), air: how === 'air' || !!how?.air, rise: typeof how?.air === 'number' ? how.air : undefined }));
  const groups = [];
  for (let i = 0; i < keys.length - 1;) {
    let j = i + 1; const air = keys[i].air;
    if (air) while (keys[j].air && j < keys.length - 1) j++; else while (!keys[j].air && j < keys.length - 1) j++;
    groups.push({ air, list: keys.slice(i, j + 1) }); i = j;
  }
  for (const g of groups) if (g.air) {
    g.ts = g.list.map(k => k.t); g.frames = g.list.map(k => solve(k.p)); g.locals = g.frames.map(local);
    for (let i = 1; i < g.locals.length; i++) g.locals[i].forEach((q, n) => { if (q.dot(g.locals[i - 1][n]) < 0) q.set(-q.x, -q.y, -q.z, -q.w); });
    g.from = com(g.frames[0]); g.to = com(g.frames.at(-1)); const T = g.ts.at(-1) - g.ts[0]; g.rise = g.list[0].rise ?? 9.81 * T * T / 8;
  }
  const at = t => {
    const g = groups.find(g => t < g.list.at(-1).t) || groups.at(-1);
    if (!g.air) return solve(blendPoses(g.list.map(k => k.t), g.list.map(k => k.p.solved ? REST : k.p), t));
    if (t <= g.ts[0]) return g.frames[0]; if (t >= g.ts.at(-1)) return g.frames.at(-1);
    const qs = g.locals[0].map((_, n) => new THREE.Quaternion(...['x', 'y', 'z', 'w'].map(c => curve(g.ts, g.locals.map(l => l[n][c]), t))).normalize());
    const f = build(qs, [0, 1].map(n => curve(g.ts, g.frames.map(x => x.g[n]), t)));
    return shift(f, arc(g, (t - g.ts[0]) / (g.ts.at(-1) - g.ts[0])).sub(com(f)));
  };
  // 每一段腾空的重心弧线，u 从 0 到 1，可以超出 1 看它本来会落到哪里
  at.arcs = groups.filter(g => g.air).map(g => ({ start: g.ts[0], end: g.ts.at(-1), at: u => arc(g, u) }));
  at.start = keys[0].t; at.end = keys.at(-1).t;
  return at;
}
const arc = (g, u) => g.from.clone().lerp(g.to, u).add(V(0, 4 * g.rise * u * (1 - u), 0)).setY(g.from.y + (g.to.y - g.from.y) * u + 4 * g.rise * u * (1 - u));
// lerp 对 u>1 也成立

// 保持躯干的朝向，把四肢往另一个姿势 b 收，w 是收多少。腾空时用，重心由外面放回弧线上
export function reshape(a, b, w) {
  if (w <= 0) return a;
  const A = local(a), B = local(solve(b));
  for (let i = 1; i < 14; i++) A[i].slerp(B[i], w);
  return build(A, [lerp(a.g[0], b.LG ?? 0.4, w), lerp(a.g[1], b.RG ?? 0.4, w)], a.p[0]);
}
