import * as THREE from 'three';
import { overviewPose } from './camera.js';

export const OVERVIEW_DUR = 5;
export const TOUR_DUR = 20;

// 巡游的镜头组（共 20 秒）：每个镜头是一段连续运镜，镜头之间硬切。
// 每个镜头的关键帧：时间（秒）、相机位置 p、注视点 g；o 表示全貌构图（位置由画幅比决定）。
// 镜头顺序：全貌 → 高处推入港湾 → 小渔船驾驶舱 → 仓库卷帘门内 → 候船室玻璃窗 → 岸壁剖面与水下 → 灯塔与消波块 → 拉远回到全貌。
// 相机始终留在水面以上或底座之外，不穿过实体。
const SHOTS = [
  // 全貌停留片刻
  { wob: 0, keys: [
    { t: 0, o: true },
    { t: 1.0, o: true },
  ] },
  // 从港湾上空推入，越过水面向泊位靠近
  { keys: [
    { t: 1.0, p: [7.0, 4.6, 5.2], g: [-0.8, 0.0, -0.4] },
    { t: 4.0, p: [1.6, 2.6, 2.2], g: [-2.4, 0.4, -2.2] },
  ] },
  // 特写：从船首前方低机位，透过前风挡玻璃看舱内的舵、雷达屏、鱼探仪、海图、保温壶与搪瓷杯
  { keys: [
    { t: 4.0, p: [-2.3, 0.55, 1.7], g: [-2.6, -0.1, -1.8] },
    { t: 7.4, p: [-2.5, 0.25, 1.0], g: [-2.6, -0.2, -1.8] },
  ] },
  // 中景：从半拉起的卷帘门外推入，看仓库里的光柱、冰柜与成垛鱼箱
  { keys: [
    { t: 7.4, p: [-3.4, 1.5, -1.6], g: [-7.6, 0.8, -2.0] },
    { t: 10.4, p: [-4.4, 1.45, -2.2], g: [-8.3, 0.85, -2.2] },
  ] },
  // 中景：隔着候船室的落地玻璃横移，看长椅、收音机、时刻表与挂钟
  { keys: [
    { t: 10.4, p: [2.6, 2.4, 14.8], g: [5.9, 0.8, 7.6] },
    { t: 12.6, p: [8.6, 2.4, 14.8], g: [5.9, 0.8, 7.6] },
  ] },
  // 下沉到底座侧壁之外，看岸壁剖面、半透明水体与水下海床、游动的鱼群
  { keys: [
    { t: 12.6, p: [15.6, 0.0, -1.0], g: [5.2, -1.6, -3.6] },
    { t: 16.0, p: [15.4, -2.0, -2.2], g: [5.2, -2.8, -3.6] },
  ] },
  // 防波堤尽头的灯塔，消波块之间浪花翻涌
  { keys: [
    { t: 16.0, p: [14.0, 1.6, -1.2], g: [7.6, 1.6, -5.4] },
    { t: 18.2, p: [12.6, 2.6, -3.8], g: [7.3, 2.2, -5.5] },
  ] },
  // 缓缓拉远并回到全貌，结尾留一小段稳定的全貌画面
  { keys: [
    { t: 18.2, p: [12.6, 2.6, -3.8], g: [7.3, 2.2, -5.5] },
    { t: 18.9, p: [13.6, 5.2, -8.4], g: [5.0, 0.6, -4.8] },
    { t: 19.5, o: true },
    { t: 20, o: true },
  ] },
];

function smooth01(s) {
  return s * s * (3 - 2 * s);
}

// Catmull-Rom 插值（均匀参数）
function cr(p0, p1, p2, p3, s, out) {
  const s2 = s * s, s3 = s2 * s;
  for (let i = 0; i < 3; i++) {
    out[i] = 0.5 * (
      2 * p1[i] +
      (-p0[i] + p2[i]) * s +
      (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * s2 +
      (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * s3
    );
  }
  return out;
}

let cache = { aspect: 0, shots: null };
function resolveShots(aspect) {
  const a = Math.round(aspect * 100) / 100;
  if (cache.aspect === a && cache.shots) return cache.shots;
  const o = overviewPose(aspect);
  const op = [o.pos.x, o.pos.y, o.pos.z];
  const og = [o.target.x, o.target.y, o.target.z];
  const shots = SHOTS.map((s) => {
    const keys = s.keys.map((k) => (k.o ? { t: k.t, p: op, g: og } : k));
    return { t0: keys[0].t, t1: keys[keys.length - 1].t, wob: s.wob ?? 1, keys };
  });
  cache = { aspect: a, shots };
  return shots;
}

const _p = [0, 0, 0];
const _g = [0, 0, 0];
const _tmp = [0, 0, 0];

// 第 t 秒（段内时间）的相机位姿
export function tourPose(t, aspect) {
  const shots = resolveShots(aspect);
  const tt = Math.min(Math.max(t, 0), TOUR_DUR);
  // 时刻落在镜头的起点时即切到该镜头
  let si = 0;
  while (si < shots.length - 1 && tt >= shots[si + 1].t0) si++;
  const sh = shots[si];
  const keys = sh.keys;
  let i = 0;
  while (i < keys.length - 2 && tt > keys[i + 1].t) i++;
  const k1 = keys[i], k2 = keys[i + 1];
  const k0 = keys[Math.max(0, i - 1)], k3 = keys[Math.min(keys.length - 1, i + 2)];
  const s = smooth01((tt - k1.t) / (k2.t - k1.t));
  cr(k0.p, k1.p, k2.p, k3.p, s, _tmp);
  _p[0] = _tmp[0]; _p[1] = _tmp[1]; _p[2] = _tmp[2];
  cr(k0.g, k1.g, k2.g, k3.g, s, _tmp);
  _g[0] = _tmp[0]; _g[1] = _tmp[1]; _g[2] = _tmp[2];
  // 手持般的极轻微晃动（确定性，与时间有关）；镜头起止处渐入渐出，切镜头时画面不跳动
  const ramp = smooth01(Math.min(1, Math.min(tt - sh.t0, sh.t1 - tt) / 1.0));
  const wob = sh.wob * ramp * (0.035 * Math.sin(tt * 1.3) + 0.02 * Math.sin(tt * 2.9 + 1.0));
  const pos = new THREE.Vector3(_p[0] + wob, _p[1] + 0.5 * wob * 0.3, _p[2] - wob * 0.4);
  const target = new THREE.Vector3(_g[0], _g[1], _g[2]);
  // 保证起止两帧严格等于全貌构图
  const edge = Math.min(tt, TOUR_DUR - tt);
  if (edge < 0.001) {
    const o = overviewPose(aspect);
    return { pos: o.pos, target: o.target };
  }
  return { pos, target };
}
