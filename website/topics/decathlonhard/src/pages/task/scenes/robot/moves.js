// 助跑、跨越和站立的动作，从影片工程搬来。位置单位米，角度用度，前方是 +x
import { com, pose, sequence, solve } from './body.js';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, smooth = x => x * x * (3 - 2 * x), rad = Math.PI / 180;
const wave = x => Math.sin(Math.PI * x);
// 平滑穿过一串点，不过冲
function through(ys, f) {
  const n = ys.length - 1; if (f <= 0) return ys[0] + (ys[1] - ys[0]) * f; if (f >= n) return ys[n] + (ys[n] - ys[n - 1]) * (f - n);
  const i = Math.min(n - 1, Math.floor(f)), s = f - i, d = j => ys[j + 1] - ys[j], m = j => { if (j <= 0) return d(0); if (j >= n) return d(n - 1); const a = d(j - 1), b = d(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  return ys[i] + s * (m(i) + s * (3 * d(i) - 2 * m(i) - m(i + 1) + s * (m(i) + m(i + 1) - 2 * d(i))));
}

// 站立。sink 往下蹲多少米（0.05 放松站着，0.35 半蹲，0.5 深蹲），lean 上身前倾，yaw 朝向（0 向右，-90 正对观众，90 背对）
export function stand({ x = 0, y = 0, z = 0, yaw = 0, sink = .03, lean = sink * 60, gap = .1, arms = 0, breathe = 0, split = 0, ...more } = {}) {
  const c = Math.cos(yaw * rad), s = Math.sin(yaw * rad), foot = (f, side) => [x + f * c + side * s, y, z - f * s + side * c], b = Math.sin(breathe * 1.9) * .006;
  const back = Math.min(.16, sink * .3);   // 蹲下时臀部往后坐
  return pose({
    at: [x - back * c, y + .95 - sink + b, z + back * s], turn: [yaw, lean * .7, 0], waist: [0, 0, lean * .5],
    LA: [arms + 4 - lean * .1, 8, 0, 14 + sink * 60, 75, 0, 0], RA: [arms + 4 - lean * .1, 8, 0, 14 + sink * 60, 75, 0, 0],
    pin: { LF: { at: foot(split, -gap), yaw }, RF: { at: foot(-split, gap), yaw } }, ...more,
  });
}

// 按给定的落脚点走或跑。points[i] = [x, y, z, 坡度]，左右脚轮流踩，f 是走到第几个点（身体正好在第 f 个点上方）
export function gait(points, f, { run = false, first = 'L', stance = run ? .32 : .6, lift = run ? .3 : .09, bounce = run ? .035 : .018, lean = run ? 13 : 3, arm = run ? 48 : 24, elbow = run ? 88 : 22, hip = run ? .875 : .925, heel = run ? 58 : 34, strike = run ? 8 : 16, sway = .35, fade = true, airborne = false, yaw = 0, look = 0, ...more } = {}) {
  const n = points.length, h = stance, P = c => points.map(p => p[c] || 0);
  const amp = fade ? smooth(clamp((f - .3) / 1.1)) * smooth(clamp((n - 1.3 - f) / 1.1)) : 1, s = Math.sin(Math.PI * f) * (first === 'L' ? 1 : -1);
  const pin = {};
  for (const [k, side] of [[first === 'L' ? 0 : 1, 'L'], [first === 'L' ? 1 : 0, 'R']]) {
    let a = k; while (a + 2 < n && f >= a + 2 - h) a += 2;
    const A = points[a], B = points[a + 2], v = f - a, slope = A[3] || 0;
    if (!B || v <= h) {
      const down = a >= 2 || airborne ? -strike * (1 - smooth(clamp((v + h) / (h * .55)))) : 0, up = B ? heel * smooth(clamp((v - h * .1) / (h * .9))) ** 1.4 : 0;
      pin[side + 'F'] = { at: [A[0], A[1], A[2] || 0], pitch: v < 0 && a >= (airborne ? 0 : 2) ? down : up, slope, yaw };
    } else {
      const w = (v - h) / (2 - 2 * h), e = smooth(w) * .55 + w * .45, far = Math.min(1, Math.abs(B[0] - A[0]) / (run ? 1.6 : .8) + .15);
      pin[side + 'F'] = { at: [lerp(A[0], B[0], e), lerp(A[1], B[1], smooth(clamp(w * 1.25))) + lift * far * wave(w ** (run ? .75 : .9)), lerp(A[2] || 0, B[2] || 0, e)], pitch: lerp(heel * (run ? 1 + .35 * wave(clamp(w * 1.6)) : 1), -strike, smooth(clamp(w * 1.1))), slope: lerp(slope, B[3] || 0, w), yaw };
    }
  }
  const slope = through(P(3), f), up = [-Math.sin(slope * rad), Math.cos(slope * rad)];
  const y = hip + (run ? -1 : 1) * bounce * Math.cos(2 * Math.PI * f) * amp;
  return pose({
    at: [through(P(0), f) + up[0] * y, through(P(1), f) + up[1] * y, through(P(2), f) * sway],
    turn: [yaw + 6 * s * amp, lean * lerp(.4, 1, amp) - slope * .75, 0], waist: [-15 * s * amp, 0, lean * .3 - look],
    LA: [arm * s * amp + (run ? 8 : 2), 9, 0, elbow + (run ? 14 : 10) * s * amp, 70, 0, 0], RA: [-arm * s * amp + (run ? 8 : 2), 9, 0, elbow - (run ? 14 : 10) * s * amp, 70, 0, 0],
    LG: run ? .7 : .25, RG: run ? .7 : .25, pin, ...more,
  });
}
// 助跑跨过断口。edge 是起跳台边 [x, y]，land 是落地点 [x, y]。返回 t => 姿势，t 是秒
//   before、after 是起跳前和落地后跑几步，speed 每秒几米，rise 弧线高出多少（不写按时间和重力算）
//   返回值带 .takeoff .touch（离地、落地的秒）、.arc(u)（重心弧线，u 可以超过 1）、.end
export function runLeap({ edge = [0, 0], land = [2.4, 0], z = 0, before = 4, after = 3, speed = 3.6, step = 1.15, rise, reach = 1, stop = false } = {}) {
  const w = i => z + (i % 2 ? .06 : -.06), h = .32;
  const A = Array.from({ length: before + 1 }, (_, i) => [edge[0] - .2 - (before - i) * step, edge[1], w(i)]); A.push([edge[0] + 1, edge[1] + .25, w(before + 1)], [edge[0] + 2, edge[1] + .3, w(before + 2)]);
  const s = before + 1, B = [[land[0] - 1.05, land[1] + .12, w(s + 1)]]; for (let i = 0; i <= after + 2; i++) B.push([land[0] + i * step * (stop ? 0 : 1), land[1], w(s + i)]);
  const side = i => i % 2 ? 'R' : 'L', oA = { run: true, fade: false, sway: 1 }, oB = { ...oA, first: side(s + 1), airborne: true };
  const up = pa => gait(A, pa, oA), down = pb => gait(B, pb, oB), rate = speed / step;
  const t0 = (before + h - .5) / rate, a = solve(up(before + h)), b = solve(down(1 - h)), d = com(b).x - com(a).x, T = Math.max(.42, d / speed * .92);
  const f0 = side(before), other = f0 === 'L' ? 'R' : 'L', q = r => ({ [f0 + 'L']: r[0], [other + 'L']: r[1], [f0 + 'A']: r[2], [other + 'A']: r[3], turn: [0, r[4], 0], waist: [0, 0, r[5]], LG: .4, RG: .4 });
  const air = sequence([[0, a, { air: rise ?? 9.81 * T * T / 8 }],
    [T * .42, pose(q([[0, 4, lerp(-6, -26, reach), 70, -30, 0], [0, 4, 82, 78, 6, 0], [86, 14, 0, 62, 20, 0, 0], [-42, 24, 0, 58, 20, 0, 0], 9, 8])), 'air'],
    [T * .74, pose(q([[0, 4, 26, 84, -14, 0], [0, 4, 72, 26, 12, 0], [52, 24, 0, 40, 20, 0, 0], [6, 34, 0, 44, 20, 0, 0], 8, 10])), 'air'], [T, b]]);
  const t1 = t0 + T, fn = t => t < t0 ? solve(up(before + h - (t0 - t) * rate)) : t < t1 ? air(t - t0) : solve(down(1 - h + Math.min(after + .6, (t - t1) * rate)));
  return Object.assign(fn, { takeoff: t0, touch: t1, end: t1 + after / rate, arc: air.arcs[0].at });
}

