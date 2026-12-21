// 场景布局常量（单位≈米；底座 40×40，x 向右，z 朝向观看者，y 向上）
export const B = 20;              // 底座半边长
export const BOTTOM_Y = -8;       // 底座底面
export const WATER_Y = -1.1;      // 水面
export const FRONT_Z = 8;         // 前景堤岸北缘（z∈[8,20] 为前景堤岸）
export const ARM_X = 9;           // 右臂码头西缘（x∈[9,20]）
export const ARM_Z0 = -11;        // 右臂北端
export const BW = { x0: -5.2, x1: 9, z0: -13.4, z1: -11, top: 0.55 };       // 短防波堤
export const FAR_BW = { x0: -20, x1: 5.5, z0: -20, z1: -19.6, top: -0.5 }; // 远处长防波堤
export const HILL = { x0: 9, x1: 20, z0: -20, z1: -11 };                     // 山坡
export const SLIP = { x0: -17.2, x1: -12.8, zTop: 12.2, zBot: 4.2, yBot: -2.6 }; // 滑道
export const PLAT = { x0: 6.3, x1: 9, z0: 5.3, z1: 8, y: -0.55 };            // 上下船平台
export const STEPS = { x0: 7.0, x1: 8.6, z0: 6.9, z1: 8 };                   // 台阶（自 z=8 向北下降）
export const LIGHTHOUSE = { x: -3.5, z: -12.2 };
export const DINGHY = { x: -15.0, z: 10.4 };
export const WAREHOUSE = { x0: 11.6, x1: 19.6, z0: -10.6, z1: -3.2, eave: 4.4, ridge: 6.0, doorZ0: -8.7, doorZ1: -5.1, doorH: 3.4, shutter: 2.2, highZ: [-9.65, -8.05, -6.2, -4.15] };
export const WAITROOM = { x0: 11.6, x1: 18.2, z0: -0.4, z1: 6.4, h: 3.1 };

// 泊位：船首朝码头（+x），船尾朝外
export const BOATS = [
  { id: 'A', kind: 'open', x: 5.9, z: 3.75, len: 5.2, beam: 1.95, stripe: 0x3f8fb5, phase: 0.3 },
  { id: 'B', kind: 'cabin', x: 5.6, z: 0.1, len: 6.0, beam: 2.2, stripe: 0xd8573a, phase: 1.7 },
  { id: 'C', kind: 'sport', x: 5.3, z: -3.55, len: 6.6, beam: 2.55, stripe: 0x2f5f9e, phase: 3.1 },
  { id: 'D', kind: 'trip', x: 6.2, z: -7.15, len: 5.0, beam: 2.0, stripe: 0x2a9d8f, phase: 4.4 },
];
// 系船柱（黑色铸铁）
export const BOLLARDS = [
  { x: 9.62, z: 2.15 }, { x: 9.62, z: -1.7 }, { x: 9.62, z: -5.45 }, { x: 9.62, z: -9.6 },
  { x: 4.4, z: 8.62 }, { x: -2.2, z: 8.62 }, { x: -8.6, z: 8.62 },
];
export const LAMPS = [
  { x: 9.75, z: 5.05 }, { x: 9.75, z: 8.75 }, { x: 9.75, z: -5.6 }, { x: -6.2, z: 8.75 }, { x: -18.9, z: 18.4 },
];
// 系船浮标
export const BUOYS = [
  { x: -1.6, z: 1.8, num: '3', color: 0xf2c84b }, { x: -6.4, z: -3.4, num: '7', color: 0xf08a3c },
  { x: -2.4, z: -7.4, num: '5', color: 0xf2c84b }, { x: -10.5, z: 4.6, num: '2', color: 0xf08a3c },
  { x: -12.5, z: -9.5, num: '9', color: 0xf2c84b },
];
// 消波块（中心位置）
export const TETRAPODS = [
  // 前景左角
  { x: -19.0, z: 6.6, s: 1.15 }, { x: -18.0, z: 5.1, s: 1.05 }, { x: -19.3, z: 4.2, s: 1.0 }, { x: -17.6, z: 7.0, s: 0.95 },
  { x: -19.4, z: 2.4, s: 1.1 }, { x: -18.3, z: 3.0, y: 0.78, s: 0.95 },
  // 防波堤端部
  { x: -5.9, z: -12.9, s: 1.05 }, { x: -6.1, z: -11.6, s: 1.0 }, { x: -5.3, z: -13.9, s: 0.95 }, { x: -6.3, z: -13.3, y: 0.62, s: 0.9 },
  // 山坡西侧
  { x: 8.2, z: -15.6, s: 1.0 }, { x: 8.1, z: -17.2, s: 0.95 }, { x: 7.3, z: -16.4, s: 0.9 },
];
// 水洼（椭圆并集）
export const PUDDLES = [
  { x: 4.9, z: 11.2, rx: 1.75, rz: 1.05, rot: 0.25 }, { x: 5.9, z: 10.6, rx: 1.0, rz: 0.75, rot: -0.3 },
  { x: -3.0, z: 14.6, rx: 1.5, rz: 0.8, rot: 0.1 }, { x: -9.5, z: 15.8, rx: 1.1, rz: 0.6, rot: -0.2 },
  { x: 12.6, z: 7.9, rx: 0.9, rz: 0.55, rot: 0.4 }, { x: -15.6, z: 15.2, rx: 1.2, rz: 0.7, rot: 0.5 },
  { x: 0.8, z: 16.8, rx: 0.9, rz: 0.5, rot: -0.1 },
];
