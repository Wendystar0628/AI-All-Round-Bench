// 导出用镜头组：固定编排，任意时刻 t 的机位完全确定
import * as THREE from 'three';
import { lerp, clamp, smooth, spline, easeInOut } from '../core/util.js';
import { voyagePose } from './voyage.js';
import { TOUR_EVENTS } from './timeline.js';

export const TOUR_DURATION = 68;

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 每个镜头：起止时间、机位与注视点关键帧、视角
export const SHOTS = [
  // 1 港外高处向 L 形堤岸推近
  { t0: 0, t1: 7, fov: [34, 32], pos: [V(46, 33, 33), V(33, 22, 30), V(22, 14.5, 24.5)], look: [V(0, -0.5, -2), V(-1.5, 0.5, -1), V(-1.5, 1.0, 0)] },
  // 2 沿堤岸横移，掠过泊船与系船浮标（云影经过）
  { t0: 7, t1: 13, fov: [36, 36], pos: [V(16.5, 5.6, -7.5), V(10.5, 4.6, -8.6), V(4.5, 4.4, -8.2)], look: [V(8.5, 1.1, 1.5), V(3.0, 1.1, 1.5), V(-3.0, 1.3, 0.5)] },
  // 3 系船柱上的海鸥，缓缓推近后飞走
  { t0: 13, t1: 18, fov: [28, 27], pos: [V(8.1, 3.35, 9.3), V(7.9, 2.78, 7.05)], look: [V(7.25, 2.2, 4.65), V(7.15, 2.35, 4.5)] },
  // 4 台阶边的乐器硬盒与透明伞，水洼倒映渔船与灯杆
  { t0: 18, t1: 22.5, fov: [36, 35], pos: [V(-0.4, 2.36, 11.35), V(2.1, 2.34, 10.85)], look: [V(1.65, 1.65, 5.6), V(2.15, 1.68, 5.35)] },
  // 5 舢板下的港猫抬头看镜头
  { t0: 22.5, t1: 27.5, fov: [30, 28], pos: [V(14.0, 2.9, 16.6), V(12.15, 1.5, 14.2)], look: [V(10.25, 0.66, 12.6), V(10.2, 0.58, 12.75)] },
  // 6 阵风自海面而来：网、浮子串、风向袋、小旗依次摆动
  { t0: 27.5, t1: 33.5, fov: [36, 36], pos: [V(4.6, 5.0, 19.8), V(0.2, 4.3, 18.4)], look: [V(-2.4, 2.2, 7.0), V(-4.4, 2.2, 6.0)] },
  // 7 穿过驾驶舱玻璃看雷达、海图与保温杯
  { t0: 33.5, t1: 39, fov: [34, 31], pos: [V(-3.0, 3.1, 7.4), V(-1.3, 2.57, 5.05), V(-0.66, 2.32, 4.3)], look: [V(-0.5, 1.7, 2.5), V(0.0, 1.56, 2.43), V(0.1, 1.46, 2.34)] },
  // 8 沿街经过半卷的卷帘门
  { t0: 39, t1: 44.5, fov: [40, 40], pos: [V(-5.2, 3.15, 2.6), V(-6.0, 2.5, -1.2), V(-6.9, 1.92, -3.5)], look: [V(-12.6, 2.2, -0.6), V(-12.8, 2.35, -2.6), V(-13.4, 3.05, -3.5)] },
  // 9 候船室玻璃外横移
  { t0: 44.5, t1: 49, fov: [38, 38], pos: [V(-6.0, 3.25, 15.6), V(-5.7, 3.0, 11.2), V(-6.4, 2.9, 8.2)], look: [V(-12.6, 2.45, 11.2), V(-13.0, 2.35, 10.0), V(-13.0, 2.4, 9.0)] },
  // 10 沿底座侧面下降：岸壁剖面、海床与游鱼
  { t0: 49, t1: 54, fov: [34, 34], pos: [V(33, 7.5, 14.5), V(31, 2.0, 11.5), V(28.5, -0.9, 8.0)], look: [V(14, 0.2, 7.0), V(14, -1.1, 6.6), V(14, -1.7, 5.0)] },
  // 11 灯塔与消波块间的浪花（天色暗下，灯塔亮起）
  { t0: 54, t1: 59, fov: [37, 36], pos: [V(15.6, 6.0, -1.8), V(12.4, 4.7, -3.8)], look: [V(4.4, 2.7, -10.8), V(4.0, 3.0, -10.6)] },
  // 12 跟随出港小船升起，尾浪展开
  { t0: 59, t1: TOUR_DURATION, fov: [36, 36], follow: true },
];

const VOYAGE_T0 = TOUR_EVENTS.find((e) => e.type === 'voyage').t0;

const _pose = {};
const _p = {};
function followShot(t, u, pos, look) {
  const tau = t - VOYAGE_T0;
  // 取最近几秒位置的平均，避免镜头随船身抖动
  let bx = 0, bz = 0;
  for (let k = 0; k < 6; k++) {
    voyagePose(Math.max(0, tau - k * 0.3), _p);
    bx += _p.x / 6;
    bz += _p.z / 6;
  }
  voyagePose(tau, _pose);
  bx = lerp(bx, _pose.x, 0.5);
  bz = lerp(bz, _pose.z, 0.5);
  // 从东南侧水面上空望向西北：灯塔与防波堤留在远景，灯杆在画面之外
  const e = easeInOut(u);
  pos.set(bx + lerp(4.4, 5.6, e), lerp(5.0, 8.6, e), bz + lerp(6.0, 10.0, e));
  look.set(bx + lerp(-1.5, -2.0, e), lerp(0.7, 0.3, e), bz + lerp(-2.6, -3.6, e));
  // 尾声升到高处，回望整座小港
  const k = easeInOut(smooth(0.48, 1.0, u));
  pos.lerp(V(27, 21.5, 26), k);
  look.lerp(V(1.6, 0.2, -5.0), k);
}

export function tourCamera(t, out) {
  const s = SHOTS.find((x) => t < x.t1) ?? SHOTS[SHOTS.length - 1];
  const raw = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
  const u = lerp(raw, easeInOut(raw), 0.45);
  if (s.follow) followShot(t, raw, out.pos, out.look);
  else {
    spline(s.pos, u, out.pos);
    spline(s.look, u, out.look);
  }
  out.fov = lerp(s.fov[0], s.fov[1], u);
  return out;
}
