// 三个项目的动作。plan(v) 按离地那一刻的速度定下整次腾空，返回：
//   t0 离地、t1 落地（或错过）、end 收尾的秒；wall 是没够到时撞上的 x；ok 够没够到；miss 差多少米；arc(u) 重心弧线，u 从 0 到 1 是离地到落地
//   put(t, shape, w) 摆出第 t 秒的样子，返回此刻的重心。shape 是腾空时的体形，w 是收到几成；重心始终在弧线上
import * as THREE from 'three';
import { clamp, lerp, smooth as ease } from '../../../../stage/math.js';
import { between, com, pose, reshape, rigid, shift, solve, tween, V } from './body.js';
import { runLeap, stand } from './moves.js';

const smooth = (x) => ease(clamp(x));
const G = 9.81, RAD = Math.PI / 180;
export const GAP = 1.95, PIT = -0.6;
// 腾空时的体形和摔下去的样子
export const SHAPES = {
  tuck: pose({ waist: [0, 0, 34], LL: [0, 4, 112, 118, 0, 0], RL: [0, 4, 108, 118, 0, 0], LA: [62, 14, 0, 84, 20, 0, 0], RA: [62, 14, 0, 84, 20, 0, 0], LG: 0.6, RG: 0.6 }),
  open: pose({ waist: [0, 0, -12], LL: [0, 10, 24, 10, -20, 0], RL: [0, 10, -28, 14, -20, 0], LA: [158, 26, 0, 8, 0, 0, 0], RA: [150, 32, 0, 8, 0, 0, 0], LG: 0.05, RG: 0.05 }),
};
const FALL = pose({ waist: [0, 0, 22], LL: [0, 14, 66, 40, 0, 0], RL: [0, 16, 48, 62, 0, 0], LA: [120, 46, 0, 34, 0, 0, 0], RA: [104, 52, 0, 30, 0, 0, 0], LG: 0.05, RG: 0.05 });
const place = (f, c) => shift(f, c.clone().sub(com(f)));
const window01 = (u) => smooth(u / 0.22) * smooth((1 - u) / 0.24);
// 错过以后接着往下掉：先沿弧线，碰到对面的墙就贴着墙落，最后陷进软垫
function drop(arc, T, u, wall, floor) {
  const c = arc(u);
  c.x = Math.min(c.x, wall);
  if (c.y > floor) return [c, 0];
  let hit = 1;
  while (arc(hit).y > floor) hit += 0.02;
  const s = (u - hit) * T;
  c.y = floor - 0.16 * (1 - Math.exp(-s * 9)) + 0.05 * Math.exp(-s * 4) * Math.sin(s * 16);
  return [c, Math.min(1, s * 3)];
}

/* ---------- 百米障碍：助跑跨过断口 ---------- */
export function sprint(bot) {
  return {
    speed: [3, 5.4, 4.5],
    plan(v) {
      const land = 0.06 + v * 0.52, ok = land >= GAP + 0.13;
      const f = runLeap({ edge: [0, 0], land: [land, 0], before: 4, after: 2, speed: v, stop: true });
      const t0 = f.takeoff, t1 = f.touch, T = t1 - t0, rest = solve(stand({ x: land, sink: 0.05, breathe: 0 }));
      return {
        t0, t1, ok, miss: Math.max(0, GAP + 0.13 - land), arc: f.arc, wall: ok ? 99 : GAP - 0.42, last: ok ? 1 : 2, end: t1 + (ok ? 1.1 : 1.3),
        put(t, shape, w) {
          let p = f(Math.min(t, t1 + (ok ? 0.5 : 0)));
          const u = (t - t0) / T;
          if (u > 0 && u < 1) p = place(reshape(solve(p), shape, w * window01(u)), f.arc(u));
          else if (u >= 1 && ok) p = t > t1 + 0.42 ? tween(p, rest, smooth((t - t1 - 0.42) / 0.5)) : p;
          else if (u >= 1) p = place(reshape(solve(p), FALL, smooth((u - 1) * 2.4)), drop(f.arc, T, u, GAP - 0.42, PIT + 0.42)[0]);
          bot.set(p);
          return bot.com();
        },
      };
    },
  };
}

/* ---------- 自行车障碍赛：冲上起跳坡，飞过断口，落在下坡上 ---------- */
export const RAMP = { gap: 2.75, rise: 0.62, slope: 23, down: 0.56, fall: -21 };
/** 坡面：x 处的高度。断口里没有路面 */
export function road(x) {
  const { gap, rise, down } = RAMP, k = Math.tan(RAMP.slope * RAD), m = Math.tan(-RAMP.fall * RAD);
  if (x <= 0) {
    const flat = 1.25, y1 = rise - k * flat; // 离坡顶 flat 米以内是直坡，再往前是弧
    if (x > -flat) return rise + k * x;
    const L = (2 * y1) / k, s = clamp((x + flat + L) / L, 0, 1);
    return (k * L * s * s) / 2;
  }
  if (x >= gap) {
    const d = x - gap, flat = 0.95;
    if (d < flat) return down - m * d;
    const y1 = down - m * flat, L = (2 * y1) / m, s = clamp((d - flat) / L, 0, 1);
    return y1 * (1 - s) ** 2;
  }
  return -9;
}
export function ride(bot, bike) {
  const { gap, slope, fall, rise } = RAMP;
  const pitchOf = (x) => (x <= 0 && x + 1.06 > 0 ? slope : Math.atan2(road(x + 1.06) - road(x), 1.06) / RAD);
  // 摆车、摆人，两者合起来的重心
  const put = (at, pitch, roll, low, tuck) => {
    bike.set({ at, pitch, roll });
    bot.set(bike.rider({ low, tuck }));
    return bot.com().multiplyScalar(60 / 72).addScaledVector(bike.center(), 12 / 72);
  };
  return {
    speed: [4.6, 7.4, 6.1],
    plan(v) {
      const c0 = put([0, rise, 0], slope, 0, 0.35), vx = v * Math.cos(slope * RAD), vy = v * Math.sin(slope * RAD);
      const at = (s) => V(c0.x + vx * s, c0.y + vy * s - (G * s * s) / 2, 0);
      const off = put([0, 0, 0], fall, 0, 0.35); // 落地姿态下，重心相对后轮着地点
      let T = 0.2;
      const rear = (s) => at(s).sub(off);
      while (T < 1.4 && !(rear(T).x >= gap + 0.02 ? rear(T).y <= road(rear(T).x) : rear(T).y <= RAMP.down - 0.1)) T += 0.004;
      const spot = rear(T), ok = spot.x >= gap + 0.02, t0 = 4 / v, t1 = t0 + T, arc = (u) => at(u * T);
      const wall = gap - 0.75;
      return {
        t0, t1, ok, miss: Math.max(0, gap + 0.02 - spot.x), arc, wall: ok ? 99 : wall, last: ok ? 1 : 1.8, end: t1 + (ok ? 0.9 : 1.2),
        put(t, shape, w) {
          const u = (t - t0) / T, roll = v * Math.min(t, t1 + 0.4);
          if (u <= 0) {
            const x = (t - t0) * v, crouch = smooth(1 + (t - t0) / 0.5) - smooth(1 + (t - t0) / 0.12);
            return put([x, road(x), 0], pitchOf(x), roll, 0.35 + 0.5 * crouch);
          }
          if (u < 1 || !ok) {
            const k = clamp(u, 0, 1), pitch = lerp(slope, fall, smooth(k * 1.08)) - (u > 1 ? 26 * smooth((u - 1) * 1.6) : 0);
            const low = 0.35 + (shape === SHAPES.open ? -0.5 : shape === SHAPES.tuck ? 0.75 : 0) * w * window01(k), tuck = 35 + (shape === SHAPES.tuck ? 14 : 0) * w * window01(k);
            const [c] = u > 1 ? drop(arc, T, u, wall, PIT + 0.75) : [arc(u)], now = put([0, 0, 0], pitch, roll, low, tuck), d = c.clone().sub(now);
            put([d.x, d.y, 0], pitch, roll, low, tuck);
            return c;
          }
          const s = t - t1, x = spot.x + v * 0.72 * (s - (s * s) / 1.8), settle = smooth(s / 0.16);
          return put([x, lerp(spot.y, road(x), settle), 0], lerp(fall, pitchOf(x), settle), roll, 0.35 + 0.55 * smooth(s / 0.12) * (1 - smooth((s - 0.2) / 0.4)));
        },
      };
    },
  };
}

/* ---------- 抱石攀岩：从一面墙跳到另一面，手掌要压准抓点 ---------- */
const OFF = 333, TOUCH = 686, END = 2650;
export function leapWall(bot, { ms, at, turn }) {
  const q4 = (i, b) => new THREE.Quaternion().fromArray(turn, (i * 26 + b) * 4).normalize();
  const track = Array.from(ms, (t, i) => ({ t, at: V(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]), q: Array.from({ length: 26 }, (_, b) => q4(i, b)) }));
  const real = (m) => {
    m = clamp(m, 0, END);
    const i = Math.min(track.findLastIndex((f) => f.t <= m), track.length - 2), a = track[i], b = track[i + 1], k = (m - a.t) / (b.t - a.t);
    return rigid(a.at.clone().lerp(b.at, k), a.q.map((q, n) => q.clone().slerp(b.q[n], k)));
  };
  const c0 = com(real(OFF)), c1 = com(real(TOUCH)), T = (TOUCH - OFF) / 1000, V0 = (c1.x - c0.x) / T, low = real(0);
  const PRE = 0.55, ready = shift(tween(low, solve(pose({ at: low.p[0].toArray(), turn: [90, 0, 0] })), 0.12), V(0, 0.02, 0));
  return {
    speed: [+(V0 * 0.82).toFixed(1), +(V0 * 1.18).toFixed(1), +V0.toFixed(1)],
    plan(v) {
      const k = v / V0, short = (1 - k) * (c1.x - c0.x), ok = Math.abs(short) < 0.075, t0 = PRE + OFF / 1000, t1 = t0 + T;
      const arc = (u) => V(lerp(c0.x, c0.x + (c1.x - c0.x) * k, u), lerp(c0.y, c1.y, u) + (G * T * T * u * (1 - u)) / 2, lerp(c0.z, c1.z, u));
      const floor = 2.95;
      return {
        t0, t1, ok, miss: Math.abs(short), over: short < 0, arc, last: ok ? 1 : 2.2, end: t1 + (ok ? 1.5 : 1.1),
        put(t, shape, w) {
          const u = (t - t0) / T;
          let f;
          if (t < PRE) f = between(ready, low, smooth(t / PRE));
          else if (u <= 0) f = real((t - PRE) * 1000);
          else if (u < 1) f = place(reshape(real(OFF + u * (TOUCH - OFF)), shape, w * window01(u)), arc(u));
          else if (ok) f = shift(real(TOUCH + (t - t1) * 1000), V(-short * (1 - smooth((t - t1) / 0.18)), 0, 0));
          else {
            const [c] = drop(arc, T, u, 99, floor);
            c.z += smooth((u - 1) * 1.4) * 0.55;
            f = place(reshape(real(TOUCH - 1), FALL, smooth((u - 1) * 2)), c);
          }
          bot.set(f);
          return bot.com();
        },
      };
    },
  };
}
