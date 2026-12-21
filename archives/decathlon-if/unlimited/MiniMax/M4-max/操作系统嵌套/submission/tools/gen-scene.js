/* 生成直升机场景资源：seed/Demo/helicopter-24.scene
 * 场景资源是纯数据（几何、材质、贴图、灯光、镜头、时序），不含宿主代码。
 * 用法：node tools/gen-scene.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

function noise2(x, z) {
  return Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) * 5.2 +
    Math.sin(x * 0.047 + z * 0.039) * 2.1 +
    Math.cos(x * 0.011 - z * 0.013) * 3.4;
}

const SIZE = 520, N = 45;
const pads = [
  { id: 'pad-a', pos: [0, 0, 0], r: 11, label: 'A' },
  { id: 'pad-b', pos: [74, 0, -58], r: 11, label: 'B' }
];
const obstacles = [
  { id: 'tower', kind: 'box', pos: [38, 0, -26], size: [8, 20, 8], color: '#7f8896' },
  { id: 'hangar', kind: 'box', pos: [-34, 0, -30], size: [26, 10, 16], color: '#8b7d6b' },
  { id: 'tank', kind: 'cyl', pos: [-16, 0, 30], size: [5.5, 8, 5.5], color: '#9aa0a8' },
  { id: 'shed', kind: 'box', pos: [26, 0, 30], size: [12, 6, 9], color: '#6f7a86' }
];

function flatFactor(x, z) {
  let f = 1;
  pads.forEach(function (p) {
    const d = Math.hypot(x - p.pos[0], z - p.pos[2]);
    if (d < 34) f = Math.min(f, Math.max(0, (d - 16) / 18));
  });
  obstacles.forEach(function (o) {
    const d = Math.hypot(x - o.pos[0], z - o.pos[2]);
    if (d < 22) f = Math.min(f, Math.max(0, (d - 12) / 10));
  });
  return f;
}

const heights = [];
for (let iz = 0; iz < N; iz++) {
  for (let ix = 0; ix < N; ix++) {
    const x = (ix / (N - 1) - 0.5) * SIZE, z = (iz / (N - 1) - 0.5) * SIZE;
    const h = noise2(x, z) * flatFactor(x, z);
    heights.push(Math.round(h * 100) / 100);
  }
}

const scene = {
  format: 'scene-1',
  name: '直升机 24 号 · 湖畔试飞场',
  fps: 60,
  duration: 15,
  env: {
    skyTop: '#1b3a72', skyMid: '#7c6fa9', skyHorizon: '#eaa57c',
    ground: '#47663a', groundHi: '#7b8a4c',
    sun: { az: 38, el: 26, color: '#fff1d6', intensity: 2.5 },
    ambient: 0.62,
    fog: { color: '#c9a88f', near: 90, far: 460 }
  },
  terrain: { size: SIZE, n: N, heights: heights },
  pads: pads,
  obstacles: obstacles,
  trees: { count: 90, seed: 11, area: [-230, 230, -230, 230], keepout: 20 },
  grass: { count: 1500, seed: 5, area: [-64, 64, -64, 64] },
  model: {
    rotorRadius: 5.4,
    textures: {
      livery: {
        type: 'canvas', w: 1024, h: 512,
        ops: [
          { op: 'fill', color: '#5b2d8e' },
          { op: 'rect', x: 0, y: 196, w: 1024, h: 26, color: '#f5c542' },
          { op: 'rect', x: 0, y: 232, w: 1024, h: 10, color: '#2a1246' },
          { op: 'text', text: '24', x: 96, y: 330, font: 'bold 190px Arial', color: '#f5c542', stroke: '#241040', strokeW: 14, flip: true },
          { op: 'text', text: '24', x: 608, y: 330, font: 'bold 190px Arial', color: '#f5c542', stroke: '#241040', strokeW: 14 }
        ]
      },
      blade: {
        type: 'canvas', w: 64, h: 256,
        ops: [
          { op: 'fill', color: '#2b2f38' },
          { op: 'rect', x: 0, y: 0, w: 64, h: 40, color: '#f5c542' }
        ]
      }
    },
    geos: {
      body: { type: 'sphere', r: 1, seg: 40, rings: 26 },
      box: { type: 'box', size: [1, 1, 1] },
      cyl: { type: 'cyl', r: 1, h: 1, seg: 20 },
      boom: { type: 'cyl', r: 0.34, rTop: 0.15, h: 4.8, seg: 16 },
      blade: { type: 'box', size: [0.34, 0.05, 5.4] },
      tailblade: { type: 'box', size: [0.05, 1.7, 0.2] },
      skid: { type: 'cyl', r: 0.075, h: 3.8, seg: 10 },
      disc: { type: 'disc', r: 1, seg: 36 }
    },
    mats: {
      body: { color: '#ffffff', map: 'livery', rough: 0.42, metal: 0.25 },
      purple: { color: '#5b2d8e', rough: 0.45, metal: 0.25 },
      yellow: { color: '#f5c542', rough: 0.5, metal: 0.15 },
      dark: { color: '#2a2d36', rough: 0.6, metal: 0.4 },
      grey: { color: '#8b93a3', rough: 0.4, metal: 0.7 },
      glass: { color: '#16233f', rough: 0.08, metal: 0.9, emissive: '#0b1730', emissiveIntensity: 0.4 },
      blade: { color: '#2b2f38', rough: 0.6, metal: 0.3 }
    },
    parts: [
      { id: 'fuselage', name: '机身', geo: 'body', mat: 'body', pos: [0, 0, 0.25], scale: [1.08, 0.98, 2.25], hp: 1 },
      { id: 'cockpit', name: '座舱风挡', parent: 'fuselage', geo: 'body', mat: 'glass', pos: [0, 0.2, 1.35], scale: [0.82, 0.7, 0.95], hp: 1 },
      { id: 'engine', name: '发动机舱', parent: 'fuselage', geo: 'box', mat: 'dark', pos: [0, 0.72, -0.3], scale: [1.2, 0.5, 1.8], hp: 1 },
      { id: 'mast', name: '旋翼轴', parent: 'fuselage', geo: 'cyl', mat: 'grey', pos: [0, 1.08, 0], scale: [0.12, 0.55, 0.12], hp: 1 },
      { id: 'mainrotor', name: '主旋翼', parent: 'fuselage', pos: [0, 1.4, 0], hp: 1 },
      { id: 'blade1', name: '桨叶 1', parent: 'mainrotor', geo: 'blade', mat: 'blade', pos: [0, 0, 2.7], blade: true, hp: 1 },
      { id: 'blade2', name: '桨叶 2', parent: 'mainrotor', geo: 'blade', mat: 'blade', pos: [2.7, 0, 0], rot: [0, 1.5708, 0], blade: true, hp: 1 },
      { id: 'blade3', name: '桨叶 3', parent: 'mainrotor', geo: 'blade', mat: 'blade', pos: [0, 0, -2.7], rot: [0, 3.1416, 0], blade: true, hp: 1 },
      { id: 'blade4', name: '桨叶 4', parent: 'mainrotor', geo: 'blade', mat: 'blade', pos: [-2.7, 0, 0], rot: [0, 4.7124, 0], blade: true, hp: 1 },
      { id: 'tailboom', name: '尾梁', parent: 'fuselage', geo: 'boom', mat: 'purple', pos: [0, 0.28, -3.9], rot: [1.5708, 0, 0], hp: 1 },
      { id: 'tailfin', name: '垂直尾翼', parent: 'fuselage', geo: 'box', mat: 'purple', pos: [0, 0.95, -6.1], scale: [0.12, 1.6, 0.95], hp: 1 },
      { id: 'stabilizer', name: '水平安定面', parent: 'fuselage', geo: 'box', mat: 'yellow', pos: [0, 0.4, -5.2], scale: [2.1, 0.06, 0.55], hp: 1 },
      { id: 'tailrotor', name: '尾桨', parent: 'fuselage', pos: [0.2, 1.2, -6.2], hp: 1 },
      { id: 'tb1', name: '尾桨叶 1', parent: 'tailrotor', geo: 'tailblade', mat: 'blade', pos: [0, 0, 0], hp: 1 },
      { id: 'tb2', name: '尾桨叶 2', parent: 'tailrotor', geo: 'tailblade', mat: 'blade', pos: [0, 0, 0], rot: [1.5708, 0, 0], hp: 1 },
      { id: 'skidL', name: '左滑橇', parent: 'fuselage', geo: 'skid', mat: 'grey', pos: [-0.95, -1.35, 0.25], rot: [1.5708, 0, 0], hp: 1 },
      { id: 'skidR', name: '右滑橇', parent: 'fuselage', geo: 'skid', mat: 'grey', pos: [0.95, -1.35, 0.25], rot: [1.5708, 0, 0], hp: 1 },
      { id: 'strut1', name: '左支柱', parent: 'fuselage', geo: 'cyl', mat: 'grey', pos: [-0.8, -0.95, 1.0], scale: [0.05, 0.8, 0.05], rot: [0, 0, -0.25], hp: 1 },
      { id: 'strut2', name: '右支柱', parent: 'fuselage', geo: 'cyl', mat: 'grey', pos: [0.8, -0.95, 1.0], scale: [0.05, 0.8, 0.05], rot: [0, 0, 0.25], hp: 1 },
      { id: 'strut3', name: '左后支柱', parent: 'fuselage', geo: 'cyl', mat: 'grey', pos: [-0.8, -0.95, -0.6], scale: [0.05, 0.8, 0.05], rot: [0, 0, -0.25], hp: 1 },
      { id: 'strut4', name: '右后支柱', parent: 'fuselage', geo: 'cyl', mat: 'grey', pos: [0.8, -0.95, -0.6], scale: [0.05, 0.8, 0.05], rot: [0, 0, 0.25], hp: 1 },
      { id: 'stripeL', name: '左侧识别带', parent: 'fuselage', geo: 'box', mat: 'yellow', pos: [-1.02, -0.15, 0.3], scale: [0.08, 0.16, 2.6], hp: 1 },
      { id: 'stripeR', name: '右侧识别带', parent: 'fuselage', geo: 'box', mat: 'yellow', pos: [1.02, -0.15, 0.3], scale: [0.08, 0.16, 2.6], hp: 1 }
    ]
  },
  cameras: {
    show: [
      { t: 0, pos: [17, 4.2, 15], target: [0, 2.2, 0], fov: 46 },
      { t: 2.4, pos: [19, 5.0, 13], target: [0, 3.0, 0], fov: 46 },
      { t: 4.6, pos: [24, 7.5, 6], target: [2, 6.5, 2], fov: 48 },
      { t: 7.6, pos: [30, 9.0, -8], target: [10, 9.5, -4], fov: 50 },
      { t: 9.8, pos: [34, 8.0, -18], target: [16, 8.0, -10], fov: 50 },
      { t: 11.6, pos: [36, 6.0, -24], target: [20, 2.0, -14], fov: 50 },
      { t: 13.2, pos: [33, 5.0, -22], target: [20, 1.5, -14], fov: 46 },
      { t: 15, pos: [31, 4.4, -20], target: [20, 1.4, -14], fov: 44 }
    ],
    chase: { dist: 17, height: 5.5, fov: 52 },
    orbit: { dist: 24, height: 9, fov: 48 }
  },
  show: {
    name: '默认演出：起飞、失速与坠毁',
    duration: 15,
    wind: [0, 0, 0],
    keys: [
      [0.0, 0.0, 0.0, 0.0, 0.0],
      [1.5, 0.0, 0.0, 0.0, 0.0],
      [2.1, 0.5, 0.0, 0.0, 0.0],
      [2.8, 0.84, 0.02, 0.0, 0.0],
      [3.6, 0.74, 0.08, 0.0, 0.0],
      [4.6, 0.64, 0.16, 0.03, 0.04],
      [5.6, 0.615, 0.20, 0.08, 0.14],
      [6.8, 0.61, 0.18, -0.06, 0.20],
      [8.0, 0.605, 0.15, -0.03, 0.10],
      [8.8, 0.60, 0.10, 0.0, 0.0],
      [9.6, 0.62, 0.08, 0.05, 0.0],
      [10.6, 0.50, 0.06, 0.10, 0.0],
      [12.0, 0.30, 0.04, 0.12, 0.0],
      [15.0, 0.0, 0.0, 0.0, 0.0]
    ],
    faults: [
      { t: 8.7, kind: 'engine', power: 0.38, note: '发动机功率骤降' },
      { t: 9.5, kind: 'tail', note: '尾桨失效' }
    ]
  }
};

const out = path.join(__dirname, '..', 'seed', 'Demo', 'helicopter-24.scene');
fs.writeFileSync(out, JSON.stringify(scene));
console.log('场景资源 ' + out + ' ' + JSON.stringify(scene).length + ' 字节');
