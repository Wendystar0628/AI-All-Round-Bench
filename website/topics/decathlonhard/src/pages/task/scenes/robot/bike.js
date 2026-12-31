// 小轮车，无动力。rider() 给出骑手的姿势，手脚跟着车把和踏板走。尺寸照题目公开的车辆，做法从影片工程搬来
import * as THREE from 'three';
import { builder } from './build.js';
import { pose } from './body.js';

const RAD = Math.PI / 180, TILT = 72 * RAD, head = (y) => [1.155 - (y * Math.cos(TILT)) / Math.sin(TILT), y, 0];
export const WHEEL = 1.1; // 轴距

export function createBike(parent) {
  const std = (color, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = { frame: std('#f3951d', 0.35), steel: std('#8b98b4', 0.35, 0.6), rubber: std('#1a2338', 0.85), rim: std('#e3e8f2', 0.4, 0.3), pad: std('#1f2b49', 0.8) };
  const root = new THREE.Group(), H = head(0.65);
  root.rotation.order = 'YZX';
  parent.add(root);
  const at = (x, y, into = root) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    into.add(g);
    return g;
  };
  const P = [0.4, 0.305, 0], seat = [0.302, 0.61, 0], body = builder(root, mats), pts = [P, head(0.57), head(0.72), seat, P];
  for (let i = 1; i < pts.length; i++) body.rod('frame', pts[i - 1], pts[i], 0.024, true);
  for (const z of [-0.045, 0.045]) body.rod('frame', [0, 0.255, z], [0.4, 0.305, z], 0.012).rod('frame', [0, 0.255, z], [0.302, 0.61, z], 0.012);
  body.rod('steel', [0.4, 0.305, -0.05], [0.4, 0.305, 0.05], 0.024).put('pad', new THREE.CapsuleGeometry(0.032, 0.15, 6, 14).rotateZ(Math.PI / 2).scale(1, 0.75, 1.5), new THREE.Matrix4().makeTranslation(0.296, 0.64, 0)).done();
  // 前叉和车把
  const front = at(H[0], H[1]), f = builder(front, mats), o = (p) => [p[0] - H[0], p[1] - 0.65, p[2]];
  f.rod('steel', o(head(0.72)), o(head(0.787)), 0.017).rod('steel', o(head(0.787)), o([0.96, 0.82, 0]), 0.017);
  for (const m of [-1, 1]) {
    f.rod('steel', o([1.1, 0.255, m * 0.055]), o([1, 0.548, m * 0.055]), 0.014).rod('steel', o([1, 0.548, m * 0.055]), o(head(0.57)), 0.014);
    const b = [[0.96, 0.82, 0], [0.96, 0.82, m * 0.11], [0.96, 0.98, m * 0.2], [0.96, 0.98, m * 0.25]];
    for (let i = 1; i < 4; i++) f.rod('steel', o(b[i - 1]), o(b[i]), 0.016, true);
    f.rod('pad', o([0.96, 0.98, m * 0.24]), o([0.96, 0.98, m * 0.385]), 0.021);
  }
  f.done();
  const wheels = [at(0, 0.255), at(...o([WHEEL, 0.255]).slice(0, 2), front)];
  for (const g of wheels) {
    const w = builder(g, mats).ring('rubber', 0, 0, 0, 0.23, 0.026).ring('rim', 0, 0, 0, 0.202, 0.009).rod('steel', [0, 0, -0.045], [0, 0, 0.045], 0.026);
    for (let i = 0; i < 16; i++) w.rod('steel', [0, 0, i % 2 ? 0.02 : -0.02], [0.2 * Math.cos((i * Math.PI) / 8), 0.2 * Math.sin((i * Math.PI) / 8), 0], 0.0035);
    w.done();
  }
  const crank = builder(at(0.4, 0.305), mats).ring('pad', 0, 0, 0.053, 0.075, 0.01).rod('pad', [0, 0, -0.07], [0, 0, 0.07], 0.02);
  for (const m of [-1, 1]) crank.rod('steel', [0, 0, m * 0.068], [-m * 0.165, 0, m * 0.068], 0.012).box('pad', -m * 0.165, 0, m * 0.145, 0.1, 0.028, 0.095);
  crank.done();
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
  const world = (x, y, z) => v.set(x, y, z).applyMatrix4(M).toArray(), dir = (x, y, z) => v.set(x, y, z).applyQuaternion(q).toArray();
  let state = { pitch: 0 };
  return {
    group: root,
    /** at 是后轮着地点，pitch 车头抬起多少度，roll 滚过多少米 */
    set({ at: p, pitch = 0, roll = 0 }) {
      state = { pitch };
      root.position.set(...p);
      root.rotation.set(0, 0, pitch * RAD);
      root.updateMatrixWorld();
      M.copy(root.matrix);
      q.setFromRotationMatrix(M);
      for (const w of wheels) w.rotation.z = -roll / 0.255;
    },
    /** 骑手的姿势。low 从 0（站在踏板上）到 1（压低），也可以小于 0（把车往下推开） */
    rider({ low = 0.25, tuck = 35 } = {}) {
      const { pitch } = state;
      const pin = (m) => ({ at: world(0.4 - m * 0.165 - 0.1, 0.319, m * 0.145), slope: pitch, pitch: -10 });
      const grip = (m) => ({ at: world(0.96, 0.98, m * 0.31), axis: dir(0, 0, 1), palm: dir(0.35, -1, 0), elbow: dir(-0.35, 0.25, m) });
      return pose({
        at: world(0.33 - low * 0.12, 1.06 - low * 0.24, 0), turn: [0, -pitch + low * 14, 0], waist: [0, 0, tuck],
        LL: [0, 12, 60, 80, 0, 0], RL: [0, 12, 60, 80, 0, 0], LA: [70, 40, -30, 40, 0, 0, 0], RA: [70, 40, -30, 40, 0, 0, 0], sit: false,
        pin: { LF: pin(-1), RF: pin(1), LH: grip(-1), RH: grip(1) },
      });
    },
    center: () => new THREE.Vector3(...world(0.5, 0.4, 0)),
  };
}
