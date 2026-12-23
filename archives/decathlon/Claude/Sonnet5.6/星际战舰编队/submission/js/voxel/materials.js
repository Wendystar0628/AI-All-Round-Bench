// 全舰队共用的材质表。形态母题“分锋”（分叉双刃 + 三叠阶片）配色：
// 象牙白主壳 · 深靛青嵌入层 · 离子青能量 · 琥珀暖灯。
export const MAT = {
  EMPTY: 0,
  HULL: 1,       // 主壳（象牙白）
  HULL2: 2,      // 主壳分片变化
  DARK: 3,       // 深层构件（靛青石墨）
  DEEP: 4,       // 深槽内腔
  METAL: 5,      // 金属口沿
  ACCENT: 6,     // 青蓝涂装线带
  CYAN: 7,       // 离子青缝线
  AMBER: 8,      // 琥珀舷灯
  ENGINE: 9,     // 喷口内腔
  CHARGE: 10,    // 主炮蓄能槽（逐段点亮）
  MUZZLE: 11,    // 主炮炮口
  FLOW: 12,      // 流动能量纹
  CORE: 13,      // 动力核心内层
  SCREEN: 14,    // 控制台发光界面
  LAMP: 15,      // 暖白工作灯
  ROCK: 16,
  ROCK2: 17,
  ROCKD: 18,
  ORE: 19,
  HOLO: 20,      // 全息（透明发光体素）
  HOLO2: 21,
  BLOCK: 22,     // 装填能量块
  TIP: 23,       // 导弹头
  PANEL: 24,     // 舱内中灰结构
  WHITEGLOW: 25, // 强白发光
  HOLO3: 26,
  BLOCKW: 27,     // 装填能量块（琥珀批次）
};

// [r,g,b, roughness], [er,eg,eb, mode], [metal, 0,0,0]
// mode: 0 恒定 1 引擎 2 蓄能 3 炮口 4 流光 5 核心呼吸 6 屏幕 7 能量块 8 舷灯
const t = [];
function def(id, alb, rough, em = [0, 0, 0], mode = 0, metal = 0) { t[id] = { alb, rough, em, mode, metal }; }
def(MAT.EMPTY, [0, 0, 0], 1);
def(MAT.HULL, [0.47, 0.452, 0.415], 0.48, [0, 0, 0], 0, 0.15);
def(MAT.HULL2, [0.29, 0.30, 0.335], 0.44, [0, 0, 0], 0, 0.2);
def(MAT.DARK, [0.040, 0.064, 0.130], 0.55, [0, 0, 0], 0, 0.25);
def(MAT.DEEP, [0.010, 0.013, 0.022], 0.85);
def(MAT.METAL, [0.34, 0.37, 0.40], 0.24, [0, 0, 0], 0, 0.85);
def(MAT.ACCENT, [0.025, 0.20, 0.25], 0.38, [0, 0, 0], 0, 0.35);
def(MAT.CYAN, [0.02, 0.08, 0.09], 0.5, [0.16, 1.55, 1.9], 0);
def(MAT.AMBER, [0.10, 0.05, 0.02], 0.5, [2.1, 1.05, 0.30], 8);
def(MAT.ENGINE, [0.02, 0.05, 0.07], 0.5, [0.45, 2.6, 3.5], 1);
def(MAT.CHARGE, [0.012, 0.030, 0.040], 0.5, [0.22, 2.4, 2.9], 2);
def(MAT.MUZZLE, [0.012, 0.030, 0.040], 0.5, [0.9, 4.2, 5.0], 3);
def(MAT.FLOW, [0.012, 0.028, 0.040], 0.5, [0.14, 1.7, 2.2], 4);
def(MAT.CORE, [0.02, 0.05, 0.06], 0.5, [0.30, 2.1, 2.7], 5);
def(MAT.SCREEN, [0.012, 0.022, 0.030], 0.3, [0.11, 1.05, 1.3], 6);
def(MAT.LAMP, [0.25, 0.22, 0.18], 0.5, [2.6, 2.0, 1.35], 0);
def(MAT.ROCK, [0.155, 0.128, 0.108], 0.9);
def(MAT.ROCK2, [0.25, 0.205, 0.165], 0.86);
def(MAT.ROCKD, [0.060, 0.050, 0.048], 0.95);
def(MAT.ORE, [0.20, 0.13, 0.085], 0.55, [0, 0, 0], 0, 0.4);
def(MAT.HOLO, [0, 0, 0], 1, [0.14, 1.1, 1.45], 6);
def(MAT.HOLO2, [0, 0, 0], 1, [1.5, 0.75, 0.22], 6);
def(MAT.BLOCK, [0.02, 0.05, 0.06], 0.4, [0.55, 3.0, 3.4], 7);
def(MAT.TIP, [0.45, 0.20, 0.05], 0.4, [0.55, 0.22, 0.03], 0, 0.3);
def(MAT.PANEL, [0.155, 0.175, 0.21], 0.52, [0, 0, 0], 0, 0.3);
def(MAT.WHITEGLOW, [0.2, 0.3, 0.32], 0.5, [2.6, 4.6, 5.2], 0);
def(MAT.HOLO3, [0, 0, 0], 1, [0.35, 0.55, 1.5], 6);
def(MAT.BLOCKW, [0.07, 0.04, 0.015], 0.4, [2.2, 1.05, 0.27], 7);

export const MATERIALS = t;
export function materialUniforms() {
  const a = new Float32Array(32 * 4), e = new Float32Array(32 * 4), m = new Float32Array(32 * 4);
  for (let i = 0; i < 32; i++) {
    const d = t[i]; if (!d) continue;
    a.set([...d.alb, d.rough], i * 4);
    e.set([...d.em, d.mode], i * 4);
    m.set([d.metal, 0, 0, 0], i * 4);
  }
  return { a, e, m };
}
