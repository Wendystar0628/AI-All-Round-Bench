// 攻击段布局：目标陨石、分块种子与各武器射线（造型 Worker 与演出共用）
import { FLAG, GUARD, VANGUARD } from '../layout.js';
import { mulberry32 } from '../core/math.js';

// 参考时刻（开火中段）目标位置（舰队坐标）
export const TARGETS = {
  A: { c: [0, 4, 1420], r: [140, 118, 128] },
  B: { c: [392, 176, 1190], r: [102, 88, 96] },
  C: { c: [-448, -38, 1310], r: [126, 104, 118] },
  D1: { c: [500, -6, 500], r: [26, 22, 24] },
  D2: { c: [576, -84, 408], r: [22, 20, 21] },
  D3: { c: [448, 46, 640], r: [19, 18, 18] },
};

export const SEEDS = {
  A: [[-74, -8, 8], [78, 10, 6], [6, 86, 6, 1.5], [12, -82, 4, 1.6], [0, 2, -112, 5.0], [-38, 30, -104, 4.5], [40, -30, -106, 4.5], [20, 44, -96, 5.0], [-26, -40, -100, 5.0]],
  B: [[14, 8, 22, 0.55], [-58, -24, -58, 3.2], [-16, -50, -62, 3.2], [22, -14, -82, 3.2], [-62, 28, -38, 3.2], [4, 30, -74, 3.2], [46, -40, -50, 3.2], [-26, 6, -82, 3.4]],
  C: [[-62, 26, 6], [56, 40, -16], [24, -56, 14], [-2, 6, -86, 2.2], [-40, -44, -30, 2.0]],
  D1: [[-12, 2, 0], [10, 8, 2], [2, -12, -2]],
  D2: [[-10, 0, 2], [8, 8, 0], [2, -10, -2]],
  D3: [[-8, 0, 2], [8, 4, 0], [0, -8, -2]],
};

// 演出中固定使用的护卫舰（与 fleet.js 编队一致）
export const GUARD_PD = [330, -62, 190];     // 近防射击近卫舰
export const MISSILE_SHIPS = [[-372, 36, 668], [-596, -74, 520]]; // 导弹齐射前卫舰

// 脉冲炮台发射点（炮台序号, 位置）——舷侧 +x 固定炮座与悬浮炮台
export const PULSE_GUNS = [
  { kind: 'mount', i: 0 }, { kind: 'mount', i: 1 }, { kind: 'mount', i: 2 }, { kind: 'mount', i: 3 }, { kind: 'mount', i: 4 },
  { kind: 'float', i: 0 }, { kind: 'float', i: 1 }, { kind: 'float', i: 2 }, { kind: 'mount', i: 12 },
];
export function gunPos(g) {
  if (g.kind === 'mount') { const m = FLAG.turretMounts[g.i]; return [m[0], m[1] + 12, m[2]]; }
  return FLAG.floatTurrets[g.i];
}

// 脉冲齐射表：每门炮 4 发一组，相邻炮台错开半拍
export const PULSE = (() => {
  const rnd = mulberry32(911);
  const list = [];
  const beat = 0.56;
  PULSE_GUNS.forEach((g, gi) => {
    for (let salvo = 0; salvo < 4; salvo++) {
      const base = salvo * beat * 2.1 + (gi % 2) * beat * 0.5 + gi * 0.035;
      for (let k = 0; k < 3; k++) {
        const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
        list.push({ gun: gi, t: base + k * 0.12, aim: [u * 0.55 * 96, v * 0.5 * 84 - 6, -30 + rnd() * 20] });
      }
    }
  });
  return list;
})();

// 近防短点射
export const PD_SHOTS = (() => {
  const rnd = mulberry32(31);
  const list = [];
  const targets = ['D1', 'D2', 'D3'];
  for (let burst = 0; burst < 22; burst++) {
    const mount = burst % 3; // 三座炮轮换，节奏上互相错开
    const tgt = targets[(burst * 2 + (burst >> 2)) % 3];
    const base = burst * 0.15;
    for (let k = 0; k < 7; k++) {
      const s = TARGETS[tgt].r;
      list.push({ mount, t: base + k * 0.028, tgt, aim: [(rnd() - 0.5) * s[0] * 1.3, (rnd() - 0.5) * s[1] * 1.3, (rnd() - 0.5) * s[2] * 0.8] });
    }
  }
  return list;
})();

// 导弹：两艘前卫舰依次出射
export const MISSILES = (() => {
  const rnd = mulberry32(57);
  const list = [];
  const order = [0, 1, 6, 7, 12, 13, 2, 3, 8, 9];
  MISSILE_SHIPS.forEach((ship, si) => {
    const n = si === 0 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const tube = VANGUARD.tubes[order[i % order.length]];
      list.push({ ship: si, tube, t: i * 0.15 + si * 0.42, aim: [(rnd() - 0.5) * 150, (rnd() - 0.5) * 110, -40 - rnd() * 30], bend: [(rnd() - 0.5) * 140, 40 + rnd() * 90 * (i % 2 ? 1 : -1)] });
    }
  });
  return list;
})();

export const PD_MOUNT_WORLD = [0, 4, 2].map((i) => {
  const m = GUARD.pdMounts[i];
  return [GUARD_PD[0] + m[0], GUARD_PD[1] + m[1] + 3, GUARD_PD[2] + m[2]];
});

// 每个目标陨石需要的命中射线（世界坐标：起点, 瞄点）
export function raysFor(name) {
  const c = TARGETS[name] && TARGETS[name].c;
  const out = [];
  if (name === 'A') out.push({ id: 'beam', o: FLAG.muzzle, a: [c[0] - 6, c[1] - 2, c[2]] });
  if (name === 'B') PULSE.forEach((p, i) => { const o = gunPos(PULSE_GUNS[p.gun]); out.push({ id: i, o, a: [c[0] + p.aim[0], c[1] + p.aim[1], c[2] + p.aim[2]] }); });
  if (name === 'C') MISSILES.forEach((m, i) => {
    const s = MISSILE_SHIPS[m.ship];
    const o = [s[0] + m.tube[0], s[1] + m.tube[1], s[2] + 200];
    out.push({ id: i, o, a: [c[0] + m.aim[0], c[1] + m.aim[1], c[2] + m.aim[2]] });
  });
  if (name.startsWith('D')) PD_SHOTS.forEach((p, i) => { if (p.tgt === name) out.push({ id: i, o: PD_MOUNT_WORLD[p.mount], a: [c[0] + p.aim[0], c[1] + p.aim[1], c[2] + p.aim[2]] }); });
  return out;
}
