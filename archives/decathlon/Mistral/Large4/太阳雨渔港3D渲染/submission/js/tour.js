// tour 运镜：60 秒固定镜头组，纯函数（由 simTime 驱动，导出模式逐帧调用）
import * as THREE from 'three';
import { lerp, smoothstep, clamp } from './util.js';

export const TOUR_DURATION = 60;

// 每个镜头: [时长, 起点相机位, 终点相机位, 起点目标, 终点目标]
const SHOTS = [
  [7,  [170, 90, 190], [95, 42, 120],   [0, 0, -10],  [0, 2, -6]],    // 1 远景推向 L 码头
  [6,  [20, 9, 46],    [20, 7.5, -34],   [4, 2, 30],   [4, 2, -20]],   // 2 沿堤岸横移掠过泊位
  [5,  [2.5, 2.6, -17.5], [1.2, 1.8, -20.5], [-0.9, 1.0, -22], [-0.9, 1.0, -22]], // 3 系船柱上海鸥特写
  [6,  [4.5, 3.0, 4.5], [-0.5, 2.0, 0.5],  [-1.5, 0.5, -4.0], [-1.5, 0.5, -4.0]], // 4 乐器箱/雨伞/台阶/水洼
  [5,  [0.5, 1.8, 38.0], [1.2, 1.1, 36.2], [3.0, 0.4, 33.8], [3.0, 0.4, 33.8]], // 5 舢板下港猫
  [5,  [16, 12, -34],  [10, 9, -20],     [-12, 2, 0],  [-12, 2, 0]],   // 6 阵风（晒网/风向袋/旗）
  [6,  [10.5, 0.8, -16.5], [6.8, 0.0, -28.5], [6.0, -0.8, -22.5], [5.9, -1.0, -24.0]], // 7 驾驶舱特写（穿过敞开舱门）
  [6,  [-20, 4.5, -12], [-24.5, 3.2, -18], [-34, 2.5, -18], [-34, 2.5, -18]], // 8 仓库卷帘门
  [5,  [-22, 3.4, 8],  [-22, 3.4, 26],   [-34, 2.2, 17], [-34, 2.2, 17]], // 9 候船室玻璃横移
  [5,  [80, 2, 34],    [78, -7, 18],     [59, -7, 22], [59, -7, 22]],  // 10 底座侧壁下沉看剖面
  [4,  [64, 12, -70],  [90, 36, -28],    [44, 6, -52], [35, 2, -15]],   // 11 灯塔/消波块, 拉高
];

const _pos = new THREE.Vector3(), _tgt = new THREE.Vector3();

export function tourCamera(t, camera) {
  const tt = clamp(t, 0, TOUR_DURATION - 1e-4);
  let acc = 0;
  for (const [dur, pa, pb, ta, tb] of SHOTS) {
    if (tt <= acc + dur || acc + dur >= TOUR_DURATION - 1e-6 && tt > acc) {
      const u = clamp((tt - acc) / dur, 0, 1);
      const e = smoothstep(smoothstep(u));
      _pos.set(
        lerp(pa[0], pb[0], e),
        lerp(pa[1], pb[1], e),
        lerp(pa[2], pb[2], e));
      _tgt.set(
        lerp(ta[0], tb[0], e),
        lerp(ta[1], tb[1], e),
        lerp(ta[2], tb[2], e));
      camera.position.copy(_pos);
      camera.lookAt(_tgt);
      return;
    }
    acc += dur;
  }
  // 兜底
  const last = SHOTS[SHOTS.length - 1];
  camera.position.set(...last[2]);
  camera.lookAt(...last[4]);
}
