'use strict';

// Generates standalone declarative .scene JSON resources (zero host code inside scenes!).
// Also produces /Demo/minimal.scene matching the documentation's minimal scene example.

const { generateDefaultRecording } = require('./flight-physics');

function buildTerrainGrid(gridSize = 48, worldSize = 180) {
  const heights = new Array(gridSize * gridSize);
  const half = worldSize / 2;

  for (let j = 0; j < gridSize; j++) {
    for (let i = 0; i < gridSize; i++) {
      const x = (i / (gridSize - 1)) * worldSize - half;
      const z = (j / (gridSize - 1)) * worldSize - half;

      // Gentle rolling alpine valley + dramatic surrounding mountain rim
      const distCenter = Math.hypot(x, z);
      let h =
        Math.sin(x * 0.045) * Math.cos(z * 0.042) * 1.45 +
        Math.sin(x * 0.095 + 1.2) * 0.65 +
        Math.cos(z * 0.08 + 0.5) * 0.62;

      // Valley bowl rising toward outer peaks (kept gently framed so golden sky shines above!)
      if (distCenter > 50) {
        const t = Math.min(1, (distCenter - 50) / 48);
        h += t * t * (12.5 + Math.sin(Math.atan2(z, x) * 5.0) * 4.2 + Math.cos(Math.atan2(z, x) * 3.0) * 3.0);
      }

      // Flatten Helipad H1 area around (0, 0)
      const dPad1 = Math.hypot(x - 0, z - 0);
      if (dPad1 < 14) {
        const w = Math.max(0, Math.min(1, (dPad1 - 8.5) / 5.5));
        const smooth = w * w * (3 - 2 * w);
        h = h * smooth;
      }

      // Flatten Helipad H2 area around (34, -22) cleanly out to radius 14 (no terrain clipping!)
      const dPad2 = Math.hypot(x - 34, z - (-22));
      if (dPad2 < 15) {
        const w = Math.max(0, Math.min(1, (dPad2 - 9.0) / 6.0));
        const smooth = w * w * (3 - 2 * w);
        h = 1.6 * (1 - smooth) + h * smooth;
      }

      // Gentle grassy mound well away from both pads
      const dSlope = Math.hypot(x + 6, z + 26);
      if (dSlope < 12) {
        h += Math.exp(-(dSlope * dSlope) / 45) * 1.4;
      }

      heights[j * gridSize + i] = Number(h.toFixed(3));
    }
  }
  return { gridSize, worldSize, baseHeight: 0, heights };
}

function sampleGrid(ter, x, z) {
  const N = ter.gridSize;
  const half = ter.worldSize / 2;
  const u = Math.max(0, Math.min(1, (x + half) / ter.worldSize)) * (N - 1);
  const v = Math.max(0, Math.min(1, (z + half) / ter.worldSize)) * (N - 1);
  const i0 = Math.floor(u), j0 = Math.floor(v);
  const i1 = Math.min(N - 1, i0 + 1), j1 = Math.min(N - 1, j0 + 1);
  const fu = u - i0, fv = v - j0;
  const h00 = ter.heights[j0 * N + i0];
  const h10 = ter.heights[j0 * N + i1];
  const h01 = ter.heights[j1 * N + i0];
  const h11 = ter.heights[j1 * N + i1];
  return (h00 + (h10 - h00) * fu) * (1 - fv) + (h01 + (h11 - h01) * fu) * fv;
}

function buildHelicopter24Scene() {
  const terrain = buildTerrainGrid(48, 180);
  const pad1Y = sampleGrid(terrain, 0, 0);
  const pad2Y = sampleGrid(terrain, 34, -22);

    // Build volumetric trees around valley rim (avoiding pads & hero camera sightlines)
  const trees = [];
  let seed = 9137;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 68; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 24 + rng() * 44;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
      // Keep trees clear of H1, H2, flyover clearing, and camera lane
      if (Math.hypot(tx, tz) < 16) continue;
      if (Math.hypot(tx - 34, tz + 22) < 15) continue;
      if (Math.hypot(tx - 17, tz + 10) < 14) continue;
      if (tx > -14 && tx < 34 && tz > -2 && tz < 26) continue;
    const ty = sampleGrid(terrain, tx, tz);
    trees.push({
      x: Number(tx.toFixed(2)),
      y: Number(ty.toFixed(2)),
      z: Number(tz.toFixed(2)),
      scale: Number((0.78 + rng() * 0.72).toFixed(2)),
      tint: i % 3 === 0 ? '#2F5D3A' : (i % 3 === 1 ? '#3B6E43' : '#264E35'),
    });
  }

  // Hangar, control tower, radio mast obstacles (real geometric collision!)
  const hangarY = sampleGrid(terrain, -18, -14);
  const towerY = sampleGrid(terrain, -12, -24);
  const mastY = sampleGrid(terrain, 12, -32);

  const obstacles = [
    { id: 'hangar', label: '维修机库', kind: 'box', pos: [-18, hangarY + 2.8, -14], size: [11, 5.6, 8.5], color: '#C9CED6', roofColor: '#4A5568' },
    { id: 'tower', label: '指挥塔台', kind: 'box', pos: [-12, towerY + 5.0, -24], size: [4.2, 10.0, 4.2], color: '#E2E6EC', accentColor: '#3B6CF6' },
    { id: 'radio_mast', label: '通信铁塔', kind: 'cylinder', pos: [12, mastY + 6.5, -32], radius: 0.55, height: 13.0, color: '#D9534F' },
  ];

  // Add thick tree trunks within inner flying zone as obstacles
  for (let i = 0; i < Math.min(18, trees.length); i++) {
    const tr = trees[i];
    if (Math.hypot(tr.x, tr.z) < 42) {
      obstacles.push({
        id: 'tree-' + i,
        label: '松树',
        kind: 'cylinder',
        pos: [tr.x, tr.y + 2.6 * tr.scale, tr.z],
        radius: 0.75 * tr.scale,
        height: 5.2 * tr.scale,
        hiddenCollision: true,
      });
    }
  }

  const scene = {
    format: 'nestedos-scene-v1',
    meta: {
      title: '24号紫黄救援直升机 · 山谷起降与坠机',
      kind: 'helicopter',
      duration: 15.0,
      fps: 30,
      timeOfDay: 'golden-afternoon',
      weather: 'clear-breeze',
      author: 'Nested OS',
    },
    environment: {
      sky: {
        zenith: '#2B5B9E',
        horizon: '#F1C99B',
        ground: '#4F5A45',
        fogColor: '#E8CFB2',
        fogNear: 52,
        fogFar: 175,
      },
      terrain,
      helipads: [
        { id: 'H1', label: '1号停机坪 (H1)', x: 0, y: Number(pad1Y.toFixed(3)), z: 0, radius: 6.2, texture: 'helipad-h1.png' },
        { id: 'H2', label: '2号停机坪 (H2)', x: 34, y: Number(pad2Y.toFixed(3)), z: -22, radius: 5.8, texture: 'helipad-h2.png' },
      ],
      obstacles,
      trees,
      grassCount: 720,
    },
    materials: {
      purplePaint: { color: '#532693', roughness: 0.42, metalness: 0.22 },
      goldStripe: { color: '#F6C620', roughness: 0.44, metalness: 0.20 },
      fuselageLivery: { texture: 'heli24-livery.png', roughness: 0.62, metalness: 0.10 },
      tailLivery: { texture: 'heli24-tail.png', roughness: 0.60, metalness: 0.10 },
      canopyGlass: { color: '#142033', roughness: 0.08, metalness: 0.85, opacity: 0.72 },
      rotorBlade: { color: '#222630', roughness: 0.45, metalness: 0.52 },
      bladeTip: { color: '#F6C620', roughness: 0.38, metalness: 0.22 },
      skidMetal: { color: '#2E3440', roughness: 0.46, metalness: 0.72 },
      chrome: { color: '#CFD6DF', roughness: 0.22, metalness: 0.88 },
    },
    parts: [
      { id: 'fuselage', label: '机身 (24号紫黄涂装)', kind: 'fuselage', material: 'fuselageLivery', pos: [0, 0.22, 0], size: [1.95, 1.55, 4.15] },
      { id: 'canopy', label: '座舱玻璃罩', kind: 'canopy', material: 'canopyGlass', pos: [0, 0.28, 2.02], size: [1.62, 1.05, 1.65] },
      { id: 'turbine_cowling', label: '主发动机整流罩', kind: 'cowling', material: 'purplePaint', pos: [0, 1.12, -0.15], size: [1.28, 0.58, 2.25] },
      { id: 'tail_boom', label: '尾梁', kind: 'tail_boom', material: 'purplePaint', pos: [0, 0.42, -3.55], size: [0.48, 0.56, 3.65] },
      { id: 'vertical_fin', label: '垂直尾翼', kind: 'fin', material: 'tailLivery', pos: [0, 0.92, -5.25], size: [0.16, 1.65, 1.05] },
      { id: 'horiz_stab', label: '水平安定面', kind: 'stab', material: 'goldStripe', pos: [0, 0.38, -4.65], size: [1.95, 0.12, 0.55] },
      { id: 'main_rotor', label: '主旋翼', kind: 'main_rotor', material: 'rotorBlade', pos: [0, 1.85, 0.0], bladeLength: 4.35, bladeCount: 4 },
      { id: 'tail_rotor', label: '尾旋翼', kind: 'tail_rotor', material: 'bladeTip', pos: [0.28, 1.25, -5.35], bladeLength: 0.92, bladeCount: 4 },
      { id: 'skid_left', label: '左起落滑撬', kind: 'skid', material: 'skidMetal', pos: [-0.95, -0.82, 0.25], length: 4.05 },
      { id: 'skid_right', label: '右起落滑撬', kind: 'skid', material: 'skidMetal', pos: [0.95, -0.82, 0.25], length: 4.05 },
    ],
    lights: [
      { kind: 'directional', color: '#FFE8C2', intensity: 2.65, pos: [42, 46, 36], castShadow: true },
      { kind: 'hemisphere', skyColor: '#A9C8F0', groundColor: '#695C46', intensity: 1.05 },
      { kind: 'directional', color: '#9AB9E8', intensity: 0.65, pos: [-34, 18, -28], castShadow: false },
    ],
    cameras: {
      defaultMode: 'cinematic',
      fov: 46,
      orbit: { yaw: 0.92, pitch: 0.30, dist: 16.5 },
    },
  };

  scene.defaultRecording = generateDefaultRecording(scene, 15.0, 30);
  return scene;
}

function buildMinimalScene() {
  return {
    format: 'nestedos-scene-v1',
    meta: {
      title: '最小场景示例 (立方体)',
      kind: 'generic',
      duration: 8.0,
      fps: 30,
      timeOfDay: 'daylight',
      author: 'Nested OS Docs',
    },
    environment: {
      sky: { zenith: '#2D4F7C', horizon: '#CBD9EA', ground: '#374151', fogColor: '#CBD9EA', fogNear: 40, fogFar: 120 },
      terrain: { gridSize: 2, worldSize: 40, baseHeight: 0, heights: [0, 0, 0, 0] },
      helipads: [],
      obstacles: [],
      trees: [],
      grassCount: 0,
    },
    materials: {
      accentBox: { color: '#7C3AED', roughness: 0.32, metalness: 0.25 },
      floorMat: { color: '#64748B', roughness: 0.8, metalness: 0.1 },
    },
    primitives: [
      {
        id: 'hero_cube',
        label: '示例立方体',
        shape: 'box',
        material: 'accentBox',
        size: [2.2, 2.2, 2.2],
        pos: [0, 2.0, 0],
        keyframes: [
          { t: 0, pos: [0, 1.5, 0], rot: [0, 0, 0] },
          { t: 4, pos: [0, 3.8, 0], rot: [0.6, 3.14, 0.2] },
          { t: 8, pos: [0, 1.5, 0], rot: [0, 6.28, 0] },
        ],
      },
      {
        id: 'ground_plate',
        label: '展台底座',
        shape: 'box',
        material: 'floorMat',
        size: [14, 0.3, 14],
        pos: [0, -0.15, 0],
      },
    ],
    lights: [
      { kind: 'directional', color: '#FFFFFF', intensity: 2.2, pos: [12, 18, 10], castShadow: true },
      { kind: 'hemisphere', skyColor: '#DCEBFA', groundColor: '#475569', intensity: 0.9 },
    ],
    cameras: {
      defaultMode: 'orbit',
      fov: 45,
      orbit: { yaw: 0.68, pitch: 0.42, dist: 12.5 },
    },
  };
}

module.exports = { buildHelicopter24Scene, buildMinimalScene };
