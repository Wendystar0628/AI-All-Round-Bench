/* 生成三维场景资源 assets/scene/helicopter-24.scene
 * 场景资源是纯数据：模型几何与部件层级、材质、灯光、镜头、时序（飞行记录）都在这里，
 * 播放器与显示设备的代码里没有这架直升机。
 * 用法：node tools/gen_scene.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const C = {
  purple: '#6a2fd6', purpleDark: '#43208a', yellow: '#ffd23f', glass: '#1a2740',
  metal: '#8a8f9a', dark: '#2a2d36', white: '#f3effb'
};

function blade(angle) {
  return { shape: 'box', size: [0.34, 0.06, 4.9], pos: [Math.sin(angle) * 2.6, 0, Math.cos(angle) * 2.6], rot: [0, angle, 0], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } };
}

const model = {
  scale: 1,
  parts: [
    { id: 'body', shape: 'capsule', r: 0.95, len: 2.4, rot: [1.5708, 0, 0], pos: [0, 1.3, 0], material: { color: C.purple, roughness: 0.42, metalness: 0.35 } },
    { id: 'belly', shape: 'box', size: [1.7, 0.55, 3.0], pos: [0, 0.62, 0], material: { color: C.purpleDark, roughness: 0.55, metalness: 0.25 } },
    { id: 'nose', shape: 'sphere', r: 0.86, pos: [0, 1.28, 1.5], material: { color: C.glass, roughness: 0.12, metalness: 0.6 } },
    { id: 'stripe', shape: 'box', size: [1.96, 0.3, 1.3], pos: [0, 1.32, -0.35], material: { color: C.yellow, roughness: 0.45, metalness: 0.2 } },
    { id: 'tail', shape: 'cylinder', r: 0.26, r2: 0.12, h: 3.6, rot: [1.5708, 0, 0], pos: [0, 1.62, -3.0], material: { color: C.purple, roughness: 0.45, metalness: 0.3 } },
    { id: 'fin', shape: 'box', size: [0.14, 1.3, 0.75], pos: [0, 2.2, -4.5], material: { color: C.yellow, roughness: 0.45, metalness: 0.2 } },
    { id: 'mast', shape: 'cylinder', r: 0.14, h: 0.6, pos: [0, 2.35, 0], material: { color: C.metal, roughness: 0.35, metalness: 0.8 } },
    {
      id: 'rotor', shape: 'cylinder', r: 0.32, h: 0.18, pos: [0, 0, 0], pivot: [0, 2.68, 0],
      material: { color: C.metal, roughness: 0.35, metalness: 0.8 },
      children: [blade(0), blade(1.5708), blade(3.1416), blade(4.7124)]
    },
    {
      id: 'tailRotor', shape: 'cylinder', r: 0.1, h: 0.12, rot: [0, 0, 1.5708], pos: [0, 0, 0], pivot: [0.22, 2.2, -4.5],
      material: { color: C.metal, roughness: 0.35, metalness: 0.8 },
      children: [
        { shape: 'box', size: [0.05, 1.3, 0.16], pos: [0.08, 0, 0], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } },
        { shape: 'box', size: [0.05, 0.16, 1.3], pos: [0.08, 0, 0], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } }
      ]
    },
    { id: 'skidL', shape: 'box', size: [0.12, 0.12, 2.9], pos: [-0.95, 0.12, 0.1], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } },
    { id: 'skidR', shape: 'box', size: [0.12, 0.12, 2.9], pos: [0.95, 0.12, 0.1], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } },
    { id: 'strutL', shape: 'box', size: [0.1, 0.6, 0.1], pos: [-0.8, 0.42, 0.9], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } },
    { id: 'strutR', shape: 'box', size: [0.1, 0.6, 0.1], pos: [0.8, 0.42, 0.9], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } },
    { id: 'numR', shape: 'curved', r: 0.99, a0: -0.5, a1: 0.5, h: 1.5, pos: [0, 1.3, 0.1], text: '24', textColor: C.yellow, material: { color: C.yellow, roughness: 0.4, metalness: 0.2 }, shadow: 0 },
    { id: 'numL', shape: 'curved', r: 0.99, a0: 2.6416, a1: 3.6416, h: 1.5, pos: [0, 1.3, 0.1], text: '24', textColor: C.yellow, flipU: true, flipV: true, material: { color: C.yellow, roughness: 0.4, metalness: 0.2 }, shadow: 0 }
  ]
};

const debris = [
  { shape: 'box', size: [0.34, 0.06, 4.9], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } },
  { shape: 'box', size: [0.34, 0.06, 4.9], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } },
  { shape: 'box', size: [0.34, 0.06, 3.6], material: { color: C.dark, roughness: 0.5, metalness: 0.3 } },
  { shape: 'cylinder', r: 0.26, r2: 0.12, h: 3.2, material: { color: C.purple, roughness: 0.45, metalness: 0.3 } },
  { shape: 'box', size: [0.14, 1.3, 0.75], material: { color: C.yellow, roughness: 0.45, metalness: 0.2 } },
  { shape: 'box', size: [0.9, 0.9, 0.08], material: { color: C.purpleDark, roughness: 0.5, metalness: 0.3 } },
  { shape: 'box', size: [0.12, 0.12, 2.9], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } },
  { shape: 'box', size: [0.5, 0.3, 0.7], material: { color: C.purple, roughness: 0.45, metalness: 0.3 } },
  { shape: 'sphere', r: 0.3, material: { color: C.glass, roughness: 0.2, metalness: 0.5 } },
  { shape: 'box', size: [0.3, 0.2, 0.4], material: { color: C.metal, roughness: 0.4, metalness: 0.7 } }
];

// 环境物体
const objects = [];
for (let i = 0; i < 26; i++) {
  const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.3;
  const r = 40 + ((i * 37) % 60);
  objects.push({ type: 'tree', pos: [Math.cos(a) * r, 0, Math.sin(a) * r], scale: 0.9 + ((i * 13) % 10) / 14 });
}
objects.push({ type: 'building', pos: [-26, 0, -18], size: [14, 7, 10], color: '#8a8f9a', roof: '#3a3f4b' });
objects.push({ type: 'building', pos: [-26, 0, 4], size: [8, 4.5, 8], color: '#9a8f8a', roof: '#4a3f3b' });
objects.push({ type: 'pole', pos: [14, 0, -16], h: 7 });
objects.push({ type: 'pole', pos: [18, 0, -16], h: 7 });
objects.push({ type: 'rock', pos: [22, 0, 14], r: 1.6 });
objects.push({ type: 'rock', pos: [-14, 0, 24], r: 2.2 });
objects.push({ type: 'rock', pos: [46, 0, 30], r: 1.8 });

const scene = {
  format: 'nested-scene/1',
  name: '24 号直升机 · 紫金黄昏',
  duration: 15,
  fps: 30,
  environment: {
    time: 'dusk', weather: 'clear',
    sky: { top: '#1a1033', horizon: '#f2a65a', bottom: '#7a3ff2' },
    ambient: '#8f9ad8', ground: '#3a2f20', ambientIntensity: 0.85,
    sun: { dir: [0.55, 0.42, 0.45], color: '#ffd9a0', intensity: 2.6, shadowSize: 70 },
    fog: { color: '#6a5a8a', near: 90, far: 420 }
  },
  terrain: {
    type: 'heightfield', size: 420, res: 88, height: 13, seed: 7, freq: 0.012,
    color: '#465a38', color2: '#6d7c46', rock: '#6e6a66', rockLine: 8,
    pads: [
      { id: 'padA', x: 0, z: 0, r: 9.5, y: 0.4, color: '#3b3f4a', mark: '#ffd23f' },
      { id: 'padB', x: 64, z: -46, r: 8.5, y: 3.2, color: '#3b3f4a', mark: '#7a3ff2' }
    ]
  },
  objects: objects,
  models: { heli24: model },
  debris: debris,
  cameras: {
    show: { dist: 21, height: 7.5, side: 1.2, fov: 46 },
    follow: { dist: 17, height: 6, side: 0.6, fov: 50 },
    orbit: { dist: 26, height: 10, fov: 50 }
  },
  // 默认演出：资源中预置的一份飞行记录（控制时序），按记录运行，结局不随预算变化
  show: {
    kind: 'record',
    start: { pos: [0, 0.4, 0], yaw: 0.6, rotor: 0 },
    // 每个关键帧：t 时刻的总距 collective、俯仰 pitch、横滚 roll、航向 yaw、尾桨 tail
    keys: [
      { t: 0.0, collective: 0.0, pitch: 0.0, roll: 0.0, yaw: 0.0, tail: 1.0 },
      { t: 1.2, collective: 0.0, pitch: 0.0, roll: 0.0, yaw: 0.0, tail: 1.0 },
      { t: 2.6, collective: 0.62, pitch: 0.0, roll: 0.0, yaw: 0.0, tail: 1.0 },
      { t: 3.6, collective: 0.72, pitch: -0.16, roll: 0.0, yaw: 0.1, tail: 1.0 },
      { t: 5.2, collective: 0.74, pitch: -0.3, roll: 0.1, yaw: 0.22, tail: 1.0 },
      { t: 6.8, collective: 0.72, pitch: -0.26, roll: 0.28, yaw: 0.42, tail: 1.0 },
      { t: 8.2, collective: 0.7, pitch: -0.2, roll: -0.1, yaw: 0.3, tail: 1.0 },
      { t: 9.0, collective: 0.68, pitch: -0.18, roll: 0.0, yaw: 0.2, tail: 0.25 },
      { t: 10.2, collective: 0.64, pitch: -0.1, roll: 0.22, yaw: 0.9, tail: 0.0 },
      { t: 11.2, collective: 0.5, pitch: 0.1, roll: 0.5, yaw: 2.2, tail: 0.0 },
      { t: 12.2, collective: 0.3, pitch: 0.3, roll: 0.7, yaw: 4.0, tail: 0.0 }
    ],
    fault: { t: 8.6, kind: 'tail', note: '尾桨失效：先出现征兆（尾桨转速下降、航向缓慢偏移），随后失控' }
  },
  rehearsal: {
    padB: { x: 64, z: -46, y: 3.2 },
    defaultTarget: { x: 64, z: -46, y: 3.2 },
    wind: [0, 0],
    sensors: ['pos', 'vel', 'att', 'rate', 'rotor', 'time'],
    controls: ['collective', 'pitch', 'roll', 'yaw']
  }
};

const out = path.join(__dirname, '../assets/scene/helicopter-24.scene');
fs.writeFileSync(out, JSON.stringify(scene, null, 1));
console.log('已生成', out, (fs.statSync(out).size / 1024).toFixed(1) + ' KB');
