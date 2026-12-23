// 生成随项目交付的直升机场景资源 demo/helicopter-24.scene（纯数据 JSON），
// 以及其中的默认演出飞行记录：用与播放器、飞控相同的 NovaScript 代码模拟得到。
// 用法：node tools/make-scene.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadNs } from './nsload.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fsim = loadNs([path.join(root, 'system/lib/flightsim.ns')], ['fsWorld', 'fsInit', 'fsStep', 'fsInput', 'fsSensors', 'fsGround', 'FS_DT']);
const pilot = loadNs([path.join(root, 'system/programs/controller.ns')], ['control']);

const R = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const rv = (a, n) => a.map((v) => R(v, n));
let seedState = 24;
const rnd = () => {
  seedState = (seedState * 16807) % 2147483647;
  return (seedState - 1) / 2147483646;
};

// ———————————————— 地形 ————————————————
const RES = 72;
const SIZE = 180;
const PADS = [
  { name: '1 号停机坪', x: -16, z: 8 },
  { name: '2 号停机坪', x: 30, z: -34 },
];
const FLATS = [
  [PADS[0].x, PADS[0].z, 10], [PADS[1].x, PADS[1].z, 10], [-30, -10, 10], [-8, -24, 7], [14, 26, 9], [34, 12, 7], [-40, 22, 8],
  [12, -12, 6],
];
function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = 1.1 * Math.sin(x * 0.061 + 1.3) * Math.cos(z * 0.055 - 0.4) + 0.55 * Math.sin(x * 0.14 + z * 0.11) + 0.3 * Math.sin(z * 0.23 - x * 0.05);
  if (r > 52) {
    const a = Math.atan2(z, x);
    const ridge = 0.75 + 0.35 * Math.sin(a * 5 + 1) + 0.25 * Math.sin(a * 11);
    h += (r - 52) * 0.3 * ridge + Math.sin(x * 0.19) * Math.cos(z * 0.17) * Math.min(3, (r - 52) * 0.1);
  }
  // 湖盆
  const lake = Math.hypot((x - 26) / 1.4, z - 40);
  if (lake < 15) h -= (15 - lake) * 0.28;
  return h;
}
function height(x, z) {
  let h = rawHeight(x, z);
  for (const [fx, fz, fr] of FLATS) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < fr * 1.8) {
      const k = d < fr ? 1 : 1 - (d - fr) / (fr * 0.8);
      const s = k * k * (3 - 2 * k);
      h = h * (1 - s) + rawHeight(fx, fz) * 0.4 * s;
    }
  }
  return h;
}
const heights = [];
for (let j = 0; j <= RES; j++) {
  for (let i = 0; i <= RES; i++) heights.push(R(height(-SIZE / 2 + (i * SIZE) / RES, -SIZE / 2 + (j * SIZE) / RES), 2));
}
const terrainDef = { type: 'terrain', res: RES, size: SIZE, heights, colorLow: '#66823a', colorHigh: '#8a8a58', colorRock: '#837a70', colorDirt: '#a88a5c', peak: 16 };
const worldStub = { terrain: terrainDef };
const ground = (x, z) => fsim.fsGround(worldStub, x, z);

// ———————————————— 场景容器 ————————————————
const geometries = { terrain: terrainDef };
const materials = {};
const textures = {};
const nodes = [];
let autoId = 0;
const geo = (id, def) => { geometries[id] = def; return id; };
const mat = (id, def) => { materials[id] = def; return id; };
function node(def) {
  const n = { id: def.id || 'n' + ++autoId, ...def };
  if (n.position) n.position = rv(n.position);
  if (n.rotation) n.rotation = rv(n.rotation, 4);
  nodes.push(n);
  return n.id;
}
const box = (sx, sy, sz) => {
  const id = `box_${sx}_${sy}_${sz}`.replace(/\./g, 'p');
  return geo(id, { type: 'box', size: [sx, sy, sz] });
};
const cyl = (r, h, seg = 16, rb) => {
  const id = `cyl_${r}_${h}_${seg}_${rb ?? r}`.replace(/\./g, 'p');
  return geo(id, { type: 'cylinder', radiusTop: r, radiusBottom: rb ?? r, radius: Math.max(r, rb ?? r), height: h, segments: seg });
};

// ———————————————— 材质与贴图 ————————————————
mat('ground', { color: '#ffffff', vertexColors: true, roughness: 0.95, metalness: 0 });
mat('purple', { color: '#5b2a9d', roughness: 0.34, metalness: 0.3, clearcoat: 0.8 });
mat('purpleDark', { color: '#3f1d70', roughness: 0.45, metalness: 0.3 });
mat('yellow', { color: '#f6c31a', roughness: 0.38, metalness: 0.15, clearcoat: 0.6 });
mat('paint', { color: '#ffffff', map: 'paint', roughness: 0.34, metalness: 0.22, clearcoat: 0.85 });
mat('fin', { color: '#ffffff', map: 'finPaint', roughness: 0.4, metalness: 0.2, side: 'double' });
mat('glass', { color: '#24405f', roughness: 0.06, metalness: 0.7, opacity: 0.82 });
mat('glassBroken', { color: '#9fb3c4', roughness: 0.55, metalness: 0.2, opacity: 0.6, flat: true });
mat('metal', { color: '#a6abb6', roughness: 0.32, metalness: 0.85 });
mat('dark', { color: '#1f2026', roughness: 0.6, metalness: 0.35 });
mat('blade', { color: '#2b2c35', roughness: 0.48, metalness: 0.45 });
mat('scorch', { color: '#140f0d', roughness: 1, metalness: 0, opacity: 0.55 });
mat('navRed', { color: '#400808', emissive: '#ff3326', emissiveIntensity: 2.2 });
mat('navGreen', { color: '#06300f', emissive: '#2cff6a', emissiveIntensity: 2 });
mat('beacon', { color: '#401000', emissive: '#ff5a1f', emissiveIntensity: 1.6 });
mat('concrete', { color: '#bdb6aa', roughness: 0.92 });
mat('padTop', { color: '#ffffff', map: 'pad', roughness: 0.85 });
mat('asphalt', { color: '#4b4a50', roughness: 0.93 });
mat('lineWhite', { color: '#e9e6dc', roughness: 0.8 });
mat('wall', { color: '#d9cdb8', roughness: 0.88 });
mat('wallRed', { color: '#a4503b', roughness: 0.85 });
mat('wallBlue', { color: '#6f8796', roughness: 0.8 });
mat('roof', { color: '#7a3b30', roughness: 0.7 });
mat('roofGrey', { color: '#6a6d74', roughness: 0.45, metalness: 0.55 });
mat('window', { color: '#1e2c3c', roughness: 0.08, metalness: 0.75, emissive: '#ffb860', emissiveIntensity: 0.18 });
mat('wood', { color: '#6f4b31', roughness: 0.95 });
mat('pine', { color: '#2f5a36', roughness: 0.92, flat: true });
mat('pine2', { color: '#3d6b35', roughness: 0.92, flat: true });
mat('leaf', { color: '#6f8f32', roughness: 0.9, flat: true });
mat('leafGold', { color: '#b5852a', roughness: 0.9, flat: true });
mat('rock', { color: '#8d857b', roughness: 0.96, flat: true });
mat('water', { color: '#3b6a80', roughness: 0.08, metalness: 0.65, opacity: 0.9 });
mat('mountain', { color: '#6d6a7c', roughness: 1, flat: true });
mat('snow', { color: '#e9dfe0', roughness: 0.9, flat: true });
mat('orange', { color: '#e8621f', roughness: 0.6, side: 'double' });
mat('siloSteel', { color: '#b9bec4', roughness: 0.35, metalness: 0.7 });
mat('red', { color: '#c4342b', roughness: 0.55 });

// 机身贴图：u 沿机身从尾到头，v 绕圆周（0=顶部，0.25=右侧，0.5=腹部，0.75=左侧）
const PW = 768;
const PH = 768;
const paintShapes = [];
const band = (v0, v1, color) => paintShapes.push({ type: 'rect', x: 0, y: v0 * PH, w: PW, h: (v1 - v0) * PH, color });
band(0.355, 0.39, '#f6c31a');
band(0.61, 0.645, '#f6c31a');
band(0.402, 0.415, '#f6c31a');
band(0.585, 0.598, '#f6c31a');
band(0.415, 0.585, '#3f1d70');
paintShapes.push({ type: 'poly', points: [[PW * 0.86, 0], [PW, 0], [PW, PH], [PW * 0.86, PH], [PW * 0.9, PH * 0.75], [PW * 0.9, PH * 0.25]], color: '#f6c31a' });
paintShapes.push({ type: 'rect', x: 0, y: 0, w: PW * 0.04, h: PH, color: '#f6c31a' });
// 两侧的大号 24（左侧旋转 180° 使其正向可读）
const DIGITS = { type: 'text', text: '24', size: 190, color: '#f9cc22', outline: '#1b0b33', outlineWidth: 14, scaleX: 0.92, weight: 900 };
paintShapes.push({ ...DIGITS, x: PW * 0.43, y: PH * 0.235 });
paintShapes.push({ ...DIGITS, x: PW * 0.43, y: PH * 0.765, rotate: 180 });
for (let k = 0; k < 9; k++) paintShapes.push({ type: 'line', points: [[PW * (0.1 + k * 0.095), 0], [PW * (0.1 + k * 0.095), PH]], color: '#2c1152', lineWidth: 1.5, alpha: 0.5 });
paintShapes.push({ type: 'noise', count: 2600, color: '#000000', alpha: 0.07, seed: 24, dot: 2 });
textures.paint = { size: [PW, PH], background: '#5b2a9d', shapes: paintShapes };
textures.finPaint = {
  size: [256, 256], background: '#5b2a9d',
  shapes: [
    { type: 'rect', x: 0, y: 0, w: 256, h: 40, color: '#f6c31a' },
    { type: 'text', text: '24', x: 128, y: 140, size: 110, color: '#f9cc22', outline: '#1b0b33', outlineWidth: 8 },
  ],
};
textures.pad = {
  size: [256, 256], background: '#8c877f',
  shapes: [
    { type: 'noise', count: 3000, color: '#000000', alpha: 0.16, seed: 3 },
    { type: 'ellipse', x: 128, y: 128, rx: 112, ry: 112, color: '#f2c531' },
    { type: 'ellipse', x: 128, y: 128, rx: 100, ry: 100, color: '#57545a' },
    { type: 'text', text: 'H', x: 128, y: 134, size: 130, color: '#f3efe4' },
    { type: 'noise', count: 1500, color: '#d8d0c0', alpha: 0.12, seed: 9 },
  ],
};

// ———————————————— 地面、停机坪、道路、湖 ————————————————
node({ id: 'terrain', geometry: 'terrain', material: 'ground', castShadow: false });
const pads = PADS.map((p, i) => {
  const y = ground(p.x, p.z);
  geo('padDisc', { type: 'cylinder', radiusTop: 4.6, radiusBottom: 5, radius: 5, height: 0.3, segments: 40 });
  node({ id: 'pad' + (i + 1), geometry: 'padDisc', material: 'padTop', position: [p.x, y + 0.02, p.z], rotation: [0, Math.PI / 2, 0], castShadow: false });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    node({ geometry: geo('lamp', { type: 'sphere', radius: 0.09, w: 8, h: 6 }), material: k % 2 ? 'navGreen' : 'beacon', position: [p.x + Math.cos(a) * 4.75, y + 0.24, p.z + Math.sin(a) * 4.75], castShadow: false });
  }
  return { name: p.name, pos: rv([p.x, y + 0.17, p.z]), r: 4.6 };
});

// 贴地带状网格（道路）
function ribbon(id, pts, width, lift) {
  const positions = [], indices = [];
  const samples = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let k = 0; k < n; k++) samples.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, bx - ax, bz - az]);
  }
  samples.forEach(([x, z, dx, dz], i) => {
    const l = Math.hypot(dx, dz);
    const nx = (-dz / l) * (width / 2), nz = (dx / l) * (width / 2);
    positions.push(R(x + nx), R(ground(x + nx, z + nz) + lift), R(z + nz), R(x - nx), R(ground(x - nx, z - nz) + lift), R(z - nz));
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  });
  geo(id, { type: 'mesh', positions, indices });
}
ribbon('road', [[-60, -16], [-34, -18], [-14, -14], [6, -18], [28, -16], [58, -6]], 3.6, 0.07);
ribbon('apron', [[-30, -2], [-16, 8]], 5.5, 0.05);
ribbon('path', [[-16, 8], [0, 20], [14, 26]], 1.8, 0.06);
node({ id: 'road', geometry: 'road', material: 'asphalt', castShadow: false });
node({ id: 'apron', geometry: 'apron', material: 'concrete', castShadow: false });
node({ id: 'path', geometry: 'path', material: 'concrete', castShadow: false });
for (let k = 0; k < 24; k++) {
  const x = -55 + k * 4.6;
  const z = x < -34 ? -16.5 + ((x + 60) / 26) * -2 : x < -14 ? -18 + ((x + 34) / 20) * 4 : x < 6 ? -14 - ((x + 14) / 20) * 4 : x < 28 ? -18 + ((x - 6) / 22) * 2 : -16 + ((x - 28) / 30) * 10;
  node({ geometry: box(1.6, 0.04, 0.16), material: 'lineWhite', position: [x, ground(x, z) + 0.12, z], rotation: [0, Math.atan2(x < -34 ? 2 : x < -14 ? -4 : x < 6 ? 4 : x < 28 ? -2 : -10, 20), 0], castShadow: false });
}
geo('lake', { type: 'cylinder', radiusTop: 14, radiusBottom: 14, radius: 14, height: 0.1, segments: 40 });
node({ id: 'lake', geometry: 'lake', material: 'water', position: [26, ground(26, 40) + 1.6, 40], scale: [1.35, 1, 0.95], castShadow: false });

// ———————————————— 建筑与障碍 ————————————————
function gable(id, w, h, d) {
  geo(id, { type: 'extrude', shape: [[-w / 2, 0], [w / 2, 0], [0, h]], depth: d });
  return id;
}
function house(x, z, w, h, d, ry, wall, roof) {
  const y = ground(x, z);
  node({ geometry: box(w, h, d), material: wall, position: [x, y + h / 2, z], rotation: [0, ry, 0], collide: true });
  gable(`gable_${w}_${d}`, w + 0.5, w * 0.34, d + 0.5);
  node({ geometry: `gable_${w}_${d}`, material: roof, position: [x, y + h, z], rotation: [0, ry, 0] });
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const off of [-w * 0.26, w * 0.26]) {
    const lx = off, lz = d / 2 + 0.03;
    node({ geometry: box(0.9, 0.9, 0.08), material: 'window', position: [x + lx * c + lz * s, y + h * 0.55, z - lx * s + lz * c], rotation: [0, ry, 0], castShadow: false });
  }
  node({ geometry: box(0.8, 1.5, 0.1), material: 'wood', position: [x + (d / 2 + 0.04) * s, y + 0.75, z + (d / 2 + 0.04) * c], rotation: [0, ry, 0], castShadow: false });
}
// 机库
{
  const x = -30, z = -10, y = ground(x, z);
  node({ id: 'hangar', geometry: box(10, 4.2, 8), material: 'wallBlue', position: [x, y + 2.1, z], collide: true });
  geo('hangarRoof', { type: 'cylinder', radiusTop: 5.2, radiusBottom: 5.2, radius: 5.2, height: 8.4, segments: 24 });
  node({ id: 'hangarRoof', geometry: 'hangarRoof', material: 'roofGrey', position: [x, y + 4.1, z], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.42] });
  node({ geometry: box(6.6, 3.4, 0.12), material: 'dark', position: [x, y + 1.7, z + 4.02] });
  for (let k = -2; k <= 2; k++) node({ geometry: box(0.1, 3.4, 0.16), material: 'metal', position: [x + k * 1.3, y + 1.7, z + 4.06], castShadow: false });
}
// 塔台
{
  const x = -8, z = -24, y = ground(x, z);
  node({ id: 'towerShaft', geometry: box(2.6, 8, 2.6), material: 'wall', position: [x, y + 4, z], collide: true });
  node({ id: 'towerRoom', geometry: box(4.2, 2, 4.2), material: 'window', position: [x, y + 9, z], collide: true });
  node({ geometry: box(4.8, 0.3, 4.8), material: 'roofGrey', position: [x, y + 10.15, z] });
  node({ geometry: box(4.6, 0.2, 4.6), material: 'metal', position: [x, y + 7.95, z] });
  node({ geometry: cyl(0.06, 3.2, 8), material: 'metal', position: [x, y + 11.9, z] });
  node({ geometry: geo('lampBig', { type: 'sphere', radius: 0.2, w: 10, h: 8 }), material: 'navRed', position: [x, y + 13.5, z], castShadow: false });
}
house(14, 26, 6, 3, 4.5, -0.5, 'wall', 'roof');
house(22, 24, 4, 2.6, 4, 0.35, 'wallRed', 'roofGrey');
house(-40, 22, 6, 3.2, 5, 0.9, 'wall', 'roofGrey');
house(34, 12, 5, 2.8, 4.2, -1.1, 'wallRed', 'roof');

// 水塔：默认演出的撞击点附近
const TOWER = { x: 13, z: -13 };
{
  const y = ground(TOWER.x, TOWER.z);
  for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
    node({ geometry: cyl(0.14, 4.4, 8), material: 'dark', position: [TOWER.x + dx, y + 2.2, TOWER.z + dz], collide: true });
  }
  node({ geometry: box(2.8, 0.14, 0.14), material: 'dark', position: [TOWER.x, y + 2.4, TOWER.z - 1.3] });
  node({ geometry: box(2.8, 0.14, 0.14), material: 'dark', position: [TOWER.x, y + 2.4, TOWER.z + 1.3] });
  node({ id: 'waterTank', geometry: cyl(2.2, 2.6, 24), material: 'siloSteel', position: [TOWER.x, y + 5.7, TOWER.z], collide: true });
  node({ geometry: cyl(2.24, 0.36, 24), material: 'red', position: [TOWER.x, y + 5.9, TOWER.z], castShadow: false });
  node({ geometry: geo('tankCap', { type: 'cone', radius: 2.35, height: 1.1, segments: 24 }), material: 'roof', position: [TOWER.x, y + 7.55, TOWER.z] });
}
// 粮仓
for (const [x, z, h] of [[40, -6, 7], [44.6, -8, 6]]) {
  const y = ground(x, z);
  node({ geometry: cyl(2, h, 20), material: 'siloSteel', position: [x, y + h / 2, z], collide: true });
  node({ geometry: geo('siloCap', { type: 'sphere', radius: 2, w: 20, h: 8, theta: Math.PI / 2 }), material: 'roofGrey', position: [x, y + h, z] });
}
// 风向袋与电线杆
{
  const x = -24, z = 16, y = ground(x, z);
  node({ geometry: cyl(0.07, 4.6, 8), material: 'metal', position: [x, y + 2.3, z], collide: true });
  geo('sock', { type: 'cylinder', radiusTop: 0.16, radiusBottom: 0.42, radius: 0.42, height: 1.9, segments: 14, open: true });
  node({ id: 'windsock', geometry: 'sock', material: 'orange', position: [x + 0.95, y + 4.4, z + 0.2], rotation: [0, -0.2, Math.PI / 2 + 0.16] });
}
for (let k = 0; k < 9; k++) {
  const x = -48 + k * 12, z = -21.5 - (k % 3) * 0.5, y = ground(x, z);
  node({ geometry: cyl(0.11, 5.4, 8), material: 'wood', position: [x, y + 2.7, z], collide: true });
  node({ geometry: box(0.1, 0.1, 1.4), material: 'wood', position: [x, y + 5.1, z], castShadow: false });
}
// 停机坪围栏
{
  const posts = [];
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const x = -16 + Math.cos(a) * 14, z = 8 + Math.sin(a) * 12;
    if (x > -8 && z < 10 && z > 2) continue;
    posts.push([R(x), R(ground(x, z) + 0.4), R(z), 0, 1]);
  }
  node({ id: 'fence', geometry: cyl(0.06, 0.8, 6), material: 'lineWhite', instances: posts });
}

// ———————————————— 植被与石块 ————————————————
function clear(x, z, r) {
  if (PADS.some((p) => Math.hypot(x - p.x, z - p.z) < 12 + r)) return false;
  if ([[-30, -10, 9], [-8, -24, 6], [14, 26, 6], [22, 24, 5], [-40, 22, 6], [34, 12, 5], [TOWER.x, TOWER.z, 8], [42, -7, 6], [-24, 16, 3]].some(([a, b, c]) => Math.hypot(x - a, z - b) < c + r)) return false;
  if (Math.hypot((x - 26) / 1.4, z - 40) < 14) return false;
  // 飞行走廊
  if (x > -18 && x < 24 && z > -12 && z < 14) return false;
  if (z > -20 && z < -12 && x < 30) return false;
  return true;
}
const trunks = [], crownA = [], crownB = [], broad = [], gold = [], broadTrunks = [], rocks = [];
function addPine(x, z, s) {
  const y = ground(x, z);
  trunks.push([R(x), R(y + 0.6 * s), R(z), 0, R(s)]);
  (rnd() < 0.5 ? crownA : crownB).push([R(x), R(y + 2.1 * s), R(z), R(rnd() * 6.28), R(s)]);
  (rnd() < 0.5 ? crownA : crownB).push([R(x), R(y + 3.1 * s), R(z), R(rnd() * 6.28), R(s * 0.72)]);
}
function addBroad(x, z, s) {
  const y = ground(x, z);
  broadTrunks.push([R(x), R(y + 0.8 * s), R(z), 0, R(s)]);
  (rnd() < 0.72 ? broad : gold).push([R(x), R(y + 2.2 * s), R(z), R(rnd() * 6.28), R(s), R(s * (0.8 + rnd() * 0.35))]);
}
let guard = 0;
while (trunks.length + broadTrunks.length < 320 && guard++ < 5000) {
  const a = rnd() * Math.PI * 2, r = 14 + Math.sqrt(rnd()) * 62;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (!clear(x, z, 1.5)) continue;
  if (z < -26 || r > 46 ? rnd() < 0.82 : rnd() < 0.35) addPine(x, z, 0.7 + rnd() * 0.75);
  else addBroad(x, z, 0.65 + rnd() * 0.6);
}
for (const [x, z, s] of [[-27, 4, 1.15], [-29, 9, 0.9], [-6, 20, 1.05], [2, 24, 0.85], [-21, 23, 1.2], [26, -2, 1.1], [30, 2, 0.8], [6, -28, 1.3], [18, -27, 1.0]]) addBroad(x, z, s);
for (let i = 0; i < 240; i++) {
  const a = rnd() * Math.PI * 2, r = 8 + Math.sqrt(rnd()) * 70;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (PADS.some((p) => Math.hypot(x - p.x, z - p.z) < 7)) continue;
  const s = 0.14 + rnd() * rnd() * 0.9;
  rocks.push([R(x), R(ground(x, z) + s * 0.25), R(z), R(rnd() * 6.28), R(s), R(s * 0.6)]);
}
node({ id: 'trunks', geometry: cyl(0.14, 1.2, 7, 0.2), material: 'wood', instances: trunks });
geo('crown', { type: 'cone', radius: 1.25, height: 2.3, segments: 8 });
node({ id: 'crownA', geometry: 'crown', material: 'pine', instances: crownA, tint: 0.12 });
node({ id: 'crownB', geometry: 'crown', material: 'pine2', instances: crownB, tint: 0.12 });
node({ id: 'broadTrunks', geometry: cyl(0.16, 1.6, 7, 0.24), material: 'wood', instances: broadTrunks });
geo('blob', { type: 'icosa', radius: 1.35, detail: 1, jitter: 0.34, seed: 5 });
node({ id: 'broad', geometry: 'blob', material: 'leaf', instances: broad, tint: 0.16 });
node({ id: 'gold', geometry: 'blob', material: 'leafGold', instances: gold, tint: 0.12 });
geo('stone', { type: 'icosa', radius: 1, detail: 0, jitter: 0.45, seed: 11 });
node({ id: 'rocks', geometry: 'stone', material: 'rock', instances: rocks, tint: 0.14 });

// 远山
geo('peak', { type: 'icosa', radius: 1, detail: 2, jitter: 0.28, seed: 17 });
for (let k = 0; k < 22; k++) {
  const a = (k / 22) * Math.PI * 2 + rnd() * 0.2, r = 190 + rnd() * 90;
  const w = 45 + rnd() * 40, h = 22 + rnd() * 34;
  const id = node({ geometry: 'peak', material: 'mountain', position: [Math.cos(a) * r, -4, Math.sin(a) * r], rotation: [0, rnd() * 6, 0], scale: [R(w), R(h), R(w)], castShadow: false, receiveShadow: false });
  if (h > 40) node({ geometry: 'peak', material: 'snow', parent: id, position: [0, 0.72, 0], scale: [0.34, 0.33, 0.34], castShadow: false, receiveShadow: false });
}

// ———————————————— 直升机 ————————————————
node({ id: 'heli', position: [PADS[0].x, ground(PADS[0].x, PADS[0].z) + 1.62, PADS[0].z] });
// 机身放样：[x, 中心高, 竖向半径, 横向半径, 超椭圆指数]
geo('fuselage', {
  type: 'loft', segments: 40, sections: [
    [-1.85, 0.16, 0.34, 0.3, 2], [-1.45, 0.1, 0.62, 0.56, 2.2], [-0.8, 0.02, 0.9, 0.84, 2.5], [0.1, -0.02, 0.98, 0.93, 2.6],
    [1.0, -0.04, 0.96, 0.92, 2.5], [1.7, -0.1, 0.86, 0.83, 2.3], [2.3, -0.24, 0.64, 0.64, 2.1], [2.75, -0.34, 0.4, 0.42, 2], [3.0, -0.38, 0.12, 0.14, 2],
  ],
});
node({ id: 'fuselage', parent: 'heli', geometry: 'fuselage', material: 'paint' });
geo('canopy', {
  type: 'loft', segments: 28, sections: [
    [0.95, 0.42, 0.5, 0.8, 2.4], [1.35, 0.36, 0.56, 0.86, 2.3], [1.85, 0.16, 0.56, 0.79, 2.2], [2.35, -0.08, 0.48, 0.63, 2], [2.75, -0.26, 0.3, 0.4, 2], [2.98, -0.34, 0.1, 0.16, 2],
  ],
});
node({ id: 'glass', parent: 'heli', geometry: 'canopy', material: 'glass' });
node({ id: 'glassBroken', parent: 'heli', geometry: 'canopy', material: 'glassBroken', hidden: true, scale: [0.985, 0.95, 0.97] });
for (const [x, sx] of [[1.35, 0.05], [2.1, 0.05]]) node({ parent: 'heli', geometry: cyl(0.035, 1.5, 6), material: 'yellow', position: [x, x > 1.8 ? 0.34 : 0.82, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, x > 1.8 ? 0.9 : 1.02, 1] });
for (const z of [0.93, -0.93]) {
  node({ parent: 'heli', geometry: box(0.62, 0.34, 0.03), material: 'glass', position: [-0.52, 0.28, z * 0.975] });
  node({ parent: 'heli', geometry: box(0.68, 0.4, 0.02), material: 'yellow', position: [-0.52, 0.28, z * 0.965] });
}
node({ id: 'door', parent: 'heli', geometry: box(0.06, 0.95, 0.05), material: 'yellow', position: [1.22, -0.05, 0.93] });
node({ parent: 'heli', geometry: box(0.06, 0.95, 0.05), material: 'yellow', position: [1.22, -0.05, -0.93] });
// 发动机整流罩、排气管、主轴
geo('cowl', { type: 'loft', segments: 24, sections: [[-1.35, 0.78, 0.1, 0.2, 2], [-0.9, 0.95, 0.34, 0.52, 2.6], [0.2, 1.0, 0.4, 0.62, 2.8], [0.9, 0.93, 0.3, 0.46, 2.4], [1.3, 0.82, 0.08, 0.16, 2]] });
node({ parent: 'heli', geometry: 'cowl', material: 'purpleDark' });
for (const z of [0.36, -0.36]) node({ parent: 'heli', geometry: cyl(0.13, 0.5, 14), material: 'metal', position: [-1.32, 0.98, z], rotation: [0, 0, Math.PI / 2 + 0.2] });
node({ parent: 'heli', geometry: cyl(0.62, 0.05, 20), material: 'dark', position: [0.2, 1.38, 0] });
node({ parent: 'heli', geometry: cyl(0.1, 0.46, 12), material: 'metal', position: [0.1, 1.45, 0] });
node({ id: 'beaconLamp', parent: 'heli', geometry: geo('lamp', { type: 'sphere', radius: 0.09, w: 8, h: 6 }), material: 'beacon', position: [-1.1, 1.18, 0] });
node({ parent: 'heli', geometry: 'lamp', material: 'navGreen', position: [0.9, -0.5, 0.9] });
node({ parent: 'heli', geometry: 'lamp', material: 'navRed', position: [0.9, -0.5, -0.9] });
node({ id: 'scorch', parent: 'heli', geometry: 'cowl', material: 'scorch', hidden: true, scale: [1.08, 1.04, 1.12], position: [0, -0.02, 0] });

// 主旋翼
node({ id: 'rotor', parent: 'heli', position: [0.1, 1.68, 0] });
node({ parent: 'rotor', geometry: cyl(0.24, 0.16, 16), material: 'dark' });
node({ parent: 'rotor', geometry: cyl(0.09, 0.18, 10), material: 'yellow', position: [0, 0.13, 0] });
const bladeGeo = box(4.55, 0.05, 0.34);
for (let k = 0; k < 4; k++) {
  const ry = (k * Math.PI) / 2;
  const id = 'blade' + (k + 1);
  node({ id, parent: 'rotor', geometry: bladeGeo, material: 'blade', position: [Math.cos(ry) * 2.55, 0, -Math.sin(ry) * 2.55], rotation: [0, ry, 0] });
  node({ parent: id, geometry: box(0.46, 0.056, 0.346), material: 'yellow', position: [2.05, 0, 0] });
  node({ parent: id, geometry: box(0.62, 0.07, 0.12), material: 'metal', position: [-2.1, 0, 0] });
}
nodes.find((n) => n.id === 'rotor').blur = { radius: 4.95, inner: 0.5, color: '#2a2238', tipColor: '#f6c31a' };

// 尾部（整体可断裂）
node({ id: 'tail', parent: 'heli', position: [-3.9, 0.22, 0] });
geo('boom', { type: 'loft', segments: 18, sections: [[-2.65, 0.14, 0.11, 0.1, 2], [-1.2, 0.06, 0.17, 0.15, 2], [0.4, -0.03, 0.26, 0.23, 2.2], [2.2, -0.08, 0.36, 0.33, 2.2]] });
node({ parent: 'tail', geometry: 'boom', material: 'purple' });
node({ parent: 'tail', geometry: cyl(0.19, 0.3, 16), material: 'yellow', position: [-1.1, 0.06, 0], rotation: [0, 0, Math.PI / 2] });
geo('finShape', { type: 'extrude', shape: [[0.45, 0], [-0.3, 1.45], [-0.82, 1.45], [-0.42, 0], [-0.65, -0.55], [-0.2, -0.55]], depth: 0.09, bevel: 0.02 });
node({ id: 'tailfin', parent: 'tail', geometry: 'finShape', material: 'purple', position: [-2.4, 0.18, 0] });
geo('finDecal', { type: 'mesh', positions: [-0.62, 0.55, 0, 0.14, 0.55, 0, -0.62, 1.31, 0, 0.14, 1.31, 0], uvs: [0, 1, 1, 1, 0, 0, 1, 0], indices: [0, 1, 2, 2, 1, 3] });
node({ parent: 'tailfin', geometry: 'finDecal', material: 'fin', position: [-0.1, -0.1, 0.075] });
node({ parent: 'tailfin', geometry: 'finDecal', material: 'fin', position: [-0.56, -0.1, -0.075], rotation: [0, Math.PI, 0] });
node({ parent: 'tail', geometry: box(0.5, 0.05, 1.9), material: 'yellow', position: [-1.45, 0.08, 0] });
for (const z of [0.95, -0.95]) node({ parent: 'tail', geometry: box(0.46, 0.5, 0.05), material: 'purple', position: [-1.45, 0.14, z] });
node({ id: 'tailrotor', parent: 'tail', position: [-2.6, 0.2, 0.26] });
node({ parent: 'tailrotor', geometry: cyl(0.09, 0.16, 10), material: 'metal', rotation: [Math.PI / 2, 0, 0] });
for (const k of [0, 1]) {
  const id = node({ parent: 'tailrotor', geometry: box(0.13, 1.6, 0.025), material: 'blade', rotation: [0, 0, (k * Math.PI) / 2] });
  for (const s of [0.68, -0.68]) node({ parent: id, geometry: box(0.135, 0.2, 0.03), material: 'yellow', position: [0, s, 0] });
}
nodes.find((n) => n.id === 'tailrotor').blur = { radius: 0.84, inner: 0.15, axis: 'z', color: '#2a2238', tipColor: '#f6c31a' };

// 起落橇
for (const [id, z] of [['skidR', 1.0], ['skidL', -1.0]]) {
  node({ id, parent: 'heli', position: [0.2, -1.5, z] });
  geo('skidTube', { type: 'tube', radius: 0.07, tubular: 36, radial: 8, path: [[-1.5, 0, 0], [-0.6, 0, 0], [0.8, 0, 0], [1.45, 0.04, 0], [1.85, 0.24, 0]] });
  node({ parent: id, geometry: 'skidTube', material: 'yellow' });
  const inward = z > 0 ? -1 : 1;
  for (const x of [-0.75, 0.85]) node({ parent: id, geometry: cyl(0.055, 0.92, 8), material: 'metal', position: [x, 0.38, inward * 0.21], rotation: [inward * 0.5, 0, 0] });
}

// 坠毁时露出的断裂处
node({ id: 'stump', parent: 'heli', geometry: geo('stumpGeo', { type: 'icosa', radius: 0.34, detail: 0, jitter: 0.6, seed: 3 }), material: 'dark', position: [-1.85, 0.16, 0], hidden: true });

const ident = [0, 0, 0, 1];
const yawQ = (a) => [0, R(Math.sin(a / 2), 6), 0, R(Math.cos(a / 2), 6)];
const blades = [0, 1, 2, 3].map((k) => {
  const ry = (k * Math.PI) / 2;
  return { name: 'blade' + (k + 1), node: 'blade' + (k + 1), parent: 'rotor', pos: rv([Math.cos(ry) * 2.55, 0, -Math.sin(ry) * 2.55]), q: yawQ(ry), half: 0.05, axis: [0, 1, 0], onCrash: k !== 1, breakAt: 6 };
});
const vehicle = {
  name: '24 号直升机', root: 'heli', rotor: 'rotor', tail: 'tailrotor', restHeight: 1.57, radius: 7, rotorRadius: 4.9,
  hub: [0.1, 1.68, 0], engine: [-1.1, 1.05, 0], inertia: [1.5, 3.4, 3.2],
  contacts: [
    { p: [1.55, -1.57, 1.0], part: 'skidR', damage: 3.4, crash: 5.5 },
    { p: [-1.2, -1.57, 1.0], part: 'skidR', damage: 3.4, crash: 5.5 },
    { p: [1.55, -1.57, -1.0], part: 'skidL', damage: 3.4, crash: 5.5 },
    { p: [-1.2, -1.57, -1.0], part: 'skidL', damage: 3.4, crash: 5.5 },
    { p: [3.0, -0.4, 0], part: 'body', name: 'glass', damage: 1.8, crash: 3.2 },
    { p: [1.9, -0.95, 0], part: 'body', name: 'door', damage: 2.4, crash: 3.4 },
    { p: [0.1, -1.0, 0], part: 'body', name: 'door', damage: 2.4, crash: 3.4 },
    { p: [0.4, 0, 0.95], part: 'body', name: 'door', damage: 2.0, crash: 3.0 },
    { p: [0.4, 0, -0.95], part: 'body', name: 'glass', damage: 2.0, crash: 3.0 },
    { p: [1.6, 0.75, 0], part: 'body', name: 'glass', damage: 1.8, crash: 2.8 },
    { p: [-0.6, 1.3, 0], part: 'body', name: 'engine', damage: 1.8, crash: 2.6 },
    { p: [-3.9, -0.1, 0], part: 'tailBoom', damage: 2.2, crash: 3.6 },
    { p: [-6.6, -0.2, 0], part: 'tailFin', damage: 1.6, crash: 3.4 },
    { p: [-6.9, 1.75, 0], part: 'tailFin', damage: 1.6, crash: 3.4 },
  ],
  parts: [
    ...blades,
    { name: 'tailBoom', node: 'tail', parent: 'body', pos: [-3.9, 0.22, 0], q: ident, half: 0.34, axis: [0, 0, 1], onCrash: true, breakAt: 4.5 },
    { name: 'tailFin', node: 'tailfin', parent: 'body', pos: [-6.3, 0.4, 0], q: ident, half: 0.07, axis: [0, 0, 1], onCrash: false, breakAt: 2.5 },
    { name: 'skidL', node: 'skidL', parent: 'body', pos: [0.2, -1.5, -1.0], q: ident, half: 0.07, axis: [0, 0, 1], onCrash: false, breakAt: 5.5 },
    { name: 'skidR', node: 'skidR', parent: 'body', pos: [0.2, -1.5, 1.0], q: ident, half: 0.07, axis: [0, 0, 1], onCrash: false, breakAt: 6.5 },
    { name: 'door', node: 'door', parent: 'body', pos: [1.22, -0.05, 0.93], q: ident, half: 0.04, axis: [0, 0, 1], onCrash: true, breakAt: 3 },
    { name: 'glass', node: 'glass', parent: 'swap', pos: [1.9, 0.1, 0], q: ident, half: 0.1, axis: [0, 1, 0], onCrash: false, breakAt: 0, swap: ['glass', 'glassBroken'] },
  ],
  burnt: ['scorch', 'stump'],
  labels: {
    fuselage: '机身', glass: '座舱玻璃', glassBroken: '座舱玻璃', rotor: '主旋翼桨毂', blade1: '主桨叶 1', blade2: '主桨叶 2', blade3: '主桨叶 3', blade4: '主桨叶 4',
    tail: '尾梁', tailfin: '垂直尾翼', tailrotor: '尾桨', skidL: '左侧起落橇', skidR: '右侧起落橇', door: '舱门框',
  },
  // 点选包围盒：节点、局部中心、半尺寸
  picks: [
    { node: 'glass', part: 'glass', c: [1.85, 0.15, 0], h: [0.75, 0.6, 0.85] },
    { node: 'fuselage', part: 'body', c: [-0.1, 0, 0], h: [1.5, 0.95, 0.93] },
    { node: 'rotor', part: 'rotor', c: [0, 0.05, 0], h: [0.35, 0.18, 0.35] },
    { node: 'blade1', part: 'blade1', c: [0, 0, 0], h: [2.3, 0.14, 0.24] },
    { node: 'blade2', part: 'blade2', c: [0, 0, 0], h: [2.3, 0.14, 0.24] },
    { node: 'blade3', part: 'blade3', c: [0, 0, 0], h: [2.3, 0.14, 0.24] },
    { node: 'blade4', part: 'blade4', c: [0, 0, 0], h: [2.3, 0.14, 0.24] },
    { node: 'tail', part: 'tailBoom', c: [-0.2, 0, 0], h: [2.35, 0.3, 0.3] },
    { node: 'tailfin', part: 'tailFin', c: [-0.2, 0.45, 0], h: [0.62, 1.0, 0.09] },
    { node: 'tailrotor', part: 'tailrotor', c: [0, 0, 0], h: [0.82, 0.82, 0.08] },
    { node: 'skidL', part: 'skidL', c: [0.1, 0.1, 0], h: [1.75, 0.16, 0.14] },
    { node: 'skidR', part: 'skidR', c: [0.1, 0.1, 0], h: [1.75, 0.16, 0.14] },
  ],
};

const scene = {
  format: 'nos-scene-1',
  title: '24 号直升机 · 起飞与坠机',
  fps: 30,
  duration: 15,
  environment: {
    sky: { top: '#2a5592', horizon: '#f3bd8c', bottom: '#85705f', sunColor: '#ffe2b0', clouds: 0.62, cloudColor: '#ffd8c4' },
    sun: { dir: [0.5, 0.52, 0.69], color: '#ffdcae', intensity: 2.9, shadowRadius: 26, shadowMapSize: 2048 },
    ambient: { sky: '#b9cdf2', ground: '#7a5f43', intensity: 0.95 },
    fog: { color: '#d6b6a2', near: 90, far: 460 },
    time: '傍晚 17:40',
    weather: '晴间多云，西南风 2 级',
  },
  textures, materials, geometries, nodes,
  lights: [{ id: 'towerLamp', type: 'point', color: '#ff5a48', intensity: 6, distance: 14, position: [-8, ground(-8, -24) + 13.4, -24] }],
  cameras: [{ position: [-9.6, 4.0, 19.5], target: [-16.5, 1.9, 8], fov: 38 }],
  grass: [
    { count: 6500, radius: 17, center: [-16, 8], seed: 7, color: '#a9bd58', width: 0.045, height: 0.28, avoid: [[-16, 8, 5.4], [-21, 3, 2.6], [-27, -1, 3.5]] },
    { count: 4200, radius: 16, center: [12, -10], seed: 19, color: '#b4bf60', width: 0.045, height: 0.3, avoid: [[13, -13, 1.2]] },
    { count: 1800, radius: 9, center: [30, -34], seed: 31, color: '#9fae50', width: 0.045, height: 0.27, avoid: [[30, -34, 5.3]] },
  ],
  pads,
  vehicle,
  // 演出镜头：t 时刻相机相对直升机的偏移、注视点偏移与视场角
  cameraTrack: [
    { t: 0, off: [6.4, 2.1, 11.5], look: [-1.0, 0.1, 0], fov: 38 },
    { t: 2.2, off: [7.4, 1.4, 10.4], look: [-0.8, 0.3, 0], fov: 39 },
    { t: 4.2, off: [6.0, 1.2, 12.6], look: [-0.6, 0.2, 0], fov: 41 },
    { t: 6.6, off: [-1.5, 3.0, 13.6], look: [0.2, 0, 0], fov: 40 },
    { t: 8.6, off: [-3.0, 2.4, 12.2], look: [-0.6, 0, 0], fov: 38 },
    { t: 10.2, off: [-4.6, 3.6, 13.0], look: [0.3, -0.5, 0], fov: 41 },
    { t: 11.8, off: [-4.0, 3.2, 11.8], look: [0.2, -0.3, 0], fov: 41 },
    { t: 13.2, off: [2.5, 3.2, 11.0], look: [-0.3, 0.1, 0], fov: 40 },
    { t: 15, off: [6.5, 3.8, 10.5], look: [-0.6, 0.2, 0], fov: 40 },
  ],
};

// ———————————————— 默认演出：用飞控与物理模拟生成记录 ————————————————
function simulate(sc, script, seconds, trace) {
  const w = fsim.fsWorld(sc);
  const s = fsim.fsInit(w, { pad: 0, yaw: 0, wind: [0.9, 0.5], seed: 24 });
  const mem = { ip: 0, ir: 0, ic: 0, last: -1 };
  const controls = [];
  const inputs = [];
  let pending = null;
  const steps = Math.round(seconds / fsim.FS_DT);
  for (let k = 0; k < steps; k++) {
    for (const item of script) {
      if (Math.round(item[0] / fsim.FS_DT) === k) {
        fsim.fsInput(s, item[1], item[2]);
        inputs.push([k, item[1], item[2]]);
      }
    }
    if (k % 2 === 0) {
      // 上一周期算出的控制量现在生效
      if (pending) {
        const u = [R(pending.c, 4), R(pending.a, 4), R(pending.b, 4), R(pending.d, 4)];
        [s.c, s.a, s.b, s.d] = u;
        controls.push([k, ...u]);
      }
      const sen = fsim.fsSensors(w, s);
      pending = pilot.control(sen, mem, mem.last < 0 ? 0.033 : sen.t - mem.last);
      mem.last = sen.t;
    }
    fsim.fsStep(w, s);
    if (trace && k % 30 === 29) console.log(`t=${s.t.toFixed(1)} pos=(${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)}) agl=${s.agl.toFixed(1)} v=${Math.hypot(s.vx, s.vy, s.vz).toFixed(1)} om=${s.omega.toFixed(2)} crashed=${s.crashed}`);
  }
  if (trace) for (const e of s.events) if (e.type !== 'bounce') console.log(`  ${e.t.toFixed(2)} ${e.type} ${e.part} v=${(e.speed || 0).toFixed?.(1)} at (${e.pos.map((v) => v.toFixed(1))})`);
  return { s, controls, inputs };
}

const SCRIPT = [
  [0.15, 'engine', true],
  [2.3, 'target', { mode: 'cruise', heading: 0, alt: 6.2, speed: 1.2 }],
  [4.1, 'target', { mode: 'cruise', heading: 0.12, alt: 7.6, speed: 6.5 }],
  [5.6, 'target', { mode: 'cruise', heading: 0.75, alt: 8.0, speed: 6.5 }],
  [7.3, 'target', { mode: 'cruise', heading: 0.55, alt: 7.8, speed: 5.5 }],
  [7.6, 'fault', 'tail'],
  [9.6, 'engine', false],
];

const trace = process.argv.includes('--trace');
const out = simulate(scene, SCRIPT, scene.duration, trace);
scene.records = {
  default: {
    format: 'nos-flight-1', title: '默认演出', init: { pad: 0, yaw: 0, wind: [0.9, 0.5], seed: 24 }, duration: scene.duration,
    inputs: out.inputs, controls: out.controls,
  },
};
const text = JSON.stringify(scene);
fs.mkdirSync(path.join(root, 'demo'), { recursive: true });
fs.writeFileSync(path.join(root, 'demo/helicopter-24.scene'), text);
console.log('demo/helicopter-24.scene', (text.length / 1024).toFixed(0), 'KB', nodes.length, '节点');

// ———————————————— 最小场景示例 ————————————————
const minimal = {
  format: 'nos-scene-1', title: '最小场景：一个物体、一盏灯、一台相机', fps: 30, duration: 4,
  environment: { sky: { top: '#24324f', horizon: '#6a7fa8', bottom: '#2a2f3c' }, ambient: { sky: '#ffffff', ground: '#404050', intensity: 0.5 } },
  geometries: { cube: { type: 'box', size: [2, 2, 2] }, floor: { type: 'box', size: [12, 0.2, 12] } },
  materials: { orange: { color: '#e8772f', roughness: 0.45 }, slate: { color: '#59616f', roughness: 0.9 } },
  nodes: [
    { id: 'floor', geometry: 'floor', material: 'slate', position: [0, -0.1, 0] },
    { id: 'cube', geometry: 'cube', material: 'orange', position: [0, 1, 0] },
  ],
  lights: [{ id: 'lamp', type: 'point', color: '#fff0d0', intensity: 60, distance: 30, position: [3, 5, 3] }],
  cameras: [{ position: [6, 4.5, 7], target: [0, 1, 0], fov: 40 }],
  animation: {
    tracks: [{ node: 'cube', keys: [{ t: 0, p: [0, 1, 0], r: [0, 0, 0] }, { t: 2, p: [0, 2.6, 0], r: [0, 3.1416, 0] }, { t: 4, p: [0, 1, 0], r: [0, 6.2832, 0] }] }],
  },
};
fs.writeFileSync(path.join(root, 'demo/minimal.scene'), JSON.stringify(minimal, null, 1));
console.log('demo/minimal.scene');
