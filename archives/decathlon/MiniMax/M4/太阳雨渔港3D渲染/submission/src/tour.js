// tour 镜头组（约 66 秒）：镜头位置/目标均为片段内时间的纯函数
import * as THREE from 'three';
import { ease, lerp, sat, easeIO } from './core/util.js';

// 每个镜头：t0,t1（秒），p0→p1 相机位置，a0→a1 注视点，fov，ease
export const SHOTS = [
  { name: '远景·推入', t0: 0, t1: 6.5, p0: [-33, 27, 43], p1: [-23.5, 16.5, 31], a0: [0.5, 0, -1.5], a1: [1.5, 0.2, -1.5], fov: 32 },
  { name: '中景·泊位', t0: 6.5, t1: 11.5, p0: [-9, 5.5, 14], p1: [-3, 4.6, 12], a0: [6, 0.2, 1], a1: [6, 0.2, -4], fov: 32 },
  { name: '特写·系船柱海鸥', t0: 11.5, t1: 16.5, p0: [6.2, 2.3, 5.6], p1: [7.6, 1.75, 4.0], a0: [9.62, 0.75, 2.15], a1: [9.62, 0.9, 2.15], fov: 30 },
  { name: '中景·琴箱雨伞', t0: 16.5, t1: 21.5, p0: [1.6, 1.7, 14.6], p1: [3.0, 1.25, 13.4], a0: [6.2, 0.2, 9.4], a1: [6.4, 0.2, 9.2], fov: 32 },
  { name: '特写·舢板边的猫', t0: 21.5, t1: 26, p0: [-12.5, 0.85, 12.7], p1: [-13.1, 0.45, 11.9], a0: [-14.3, -0.3, 10.5], a1: [-14.2, -0.38, 10.5], fov: 30 },
  { name: '中景·阵风', t0: 26, t1: 32, p0: [1.5, 3.2, 19.5], p1: [-1.5, 3.0, 18.5], a0: [-6, 1.6, 9], a1: [-5, 1.6, 9], fov: 34 },
  { name: '特写·驾驶舱', t0: 32, t1: 38, p0: [2.0, 0.95, -2.95], p1: [3.3, 0.75, -3.05], a0: [6.6, 0.7, -3.6], a1: [7.0, 0.85, -3.55], fov: 30 },
  { name: '中景·仓库', t0: 38, t1: 43.5, p0: [8.2, 1.7, -1.2], p1: [9.4, 1.45, -6.0], a0: [12.2, 1.5, -6.6], a1: [15.5, 1.5, -7.6], fov: 34 },
  { name: '中景·候船室', t0: 43.5, t1: 48.5, p0: [8.6, 1.9, 5.2], p1: [8.9, 1.8, 0.6], a0: [14.6, 1.3, 3.4], a1: [14.9, 1.45, 1.4], fov: 34 },
  { name: '中景·岸壁剖面', t0: 48.5, t1: 54.5, p0: [-31, 1.6, 8.6], p1: [-28.4, -3.1, -2.4], a0: [-20, -2.2, 5.6], a1: [-18.2, -3.5, -2.8], fov: 32 },
  { name: '中景·灯塔', t0: 54.5, t1: 59, p0: [-13.5, 2.6, -4.5], p1: [-11.5, 3.2, -6.0], a0: [-4.2, 2.4, -12.2], a1: [-4.0, 2.8, -12.2], fov: 32 },
  { name: '远景·出港', t0: 59, t1: 66, p0: [-6, 6, 10], p1: [-15, 17, 20], a0: [0, -0.5, -9], a1: [-3, -1, -11], fov: 32 },
];

export function TOUR(camera) {
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  function sample(t, outPos, outTgt) {
    let s = SHOTS[SHOTS.length - 1];
    for (const sh of SHOTS) { if (t < sh.t1) { s = sh; break; } }
    const u = ease(sat((t - s.t0) / (s.t1 - s.t0)));
    outPos.set(lerp(s.p0[0], s.p1[0], u), lerp(s.p0[1], s.p1[1], u), lerp(s.p0[2], s.p1[2], u));
    outTgt.set(lerp(s.a0[0], s.a1[0], u), lerp(s.a0[1], s.a1[1], u), lerp(s.a0[2], s.a1[2], u));
    return s;
  }
  return {
    shots: SHOTS,
    cameraAt(t) { sample(t, pos, tgt); return { pos: pos.clone(), tgt: tgt.clone(), fov: sample(t, pos, tgt).fov }; },
    begin() { this.apply(0); },
    apply(t) {
      const s = sample(t, pos, tgt);
      camera.position.copy(pos); camera.lookAt(tgt);
      if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
    },
  };
}
