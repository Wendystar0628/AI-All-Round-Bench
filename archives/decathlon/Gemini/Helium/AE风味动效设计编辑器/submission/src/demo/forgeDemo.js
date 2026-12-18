// Default 15-second Example Animation: 「锻字」
// Built 100% from standard editable layers, procedural nodes, keyframes, expressions,
// materials, lights, camera, fields, particle emitters/colliders, and built-in timbre audio!
// Changing the single textSource node ("主字轮廓源") regenerates the entire 15s animation!

import { createId } from '../core/id.js';
import { PROJECT_SCHEMA_VERSION } from '../core/serialize.js';
import { prop, keyframe, makeEasyEaseKeyframe } from '../model/schema.js';
import { createEmptyComp, createDefaultLayer, makeEffect, makeShapeOperator, makeEllipseContour } from '../model/defaults.js';
import { createNode } from '../geom/nodes.js';

function kf(time, value, ease = 'both', opts = {}) {
  const k = keyframe(time, value, {
    interpIn: ease === 'linear' ? 'linear' : ease === 'hold' ? 'hold' : 'bezier',
    interpOut: ease === 'linear' ? 'linear' : ease === 'hold' ? 'hold' : 'bezier',
    ...opts,
  });
  if (ease === 'both' || ease === 'in' || ease === 'out') {
    makeEasyEaseKeyframe(k, ease);
  }
  return k;
}

export function createForgeDemoProject() {
  // 1. Precomp: subtle dark forge foundry atmospheric backdrop with repeating precision reticle rings
  const bgComp = createEmptyComp('锻造底纹背景', {
    id: 'comp_forge_bg',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 15,
    bgColor: '#0b0e14',
    bgAlpha: 1,
    motionBlur: { enabled: false, shutterAngle: 180, shutterPhase: -90, samples: 4 },
  });

  const bgRing = createDefaultLayer('shape', bgComp, {
    id: 'lyr_bg_rings',
    name: '精密锻纹同心环',
    is3D: false,
    blendMode: 'add',
    fillEnabled: false,
    strokeEnabled: true,
    strokeColor: '#d97706',
    strokeWidth: 1.8,
    strokeOpacity: 24,
    items: [
      {
        id: createId('sh'),
        name: '基准圆环',
        kind: 'ellipse',
        enabled: true,
        width: prop(560, { kind: 'number' }),
        height: prop(560, { kind: 'number' }),
        cornerRadius: prop(0, { kind: 'number' }),
        pos: prop([0, 0], { kind: 'vec2' }),
        contours: prop([makeEllipseContour(280, 280, 0, 0)], { kind: 'path' }),
      },
    ],
    operators: [
      makeShapeOperator('repeater', { copies: 4, offsetX: 0, offsetY: 0, rotation: 0, scale: 132 }),
    ],
    effects: [makeEffect('blur', { radius: 4 })],
  });
  bgRing.transform.opacity = prop(26, {
    animated: true,
    keyframes: [
      kf(0.0, 28),
      kf(3.5, 22),
      kf(6.85, 42, 'linear'),
      kf(7.2, 20),
      kf(8.15, 46, 'linear'),
      kf(8.5, 22),
      kf(9.45, 58, 'linear'),
      kf(10.8, 16),
      kf(13.6, 12),
      kf(15.0, 12),
    ],
  });
  bgRing.transform.rotationZ.expression = { enabled: true, code: 'time * 4.5' };
  bgComp.layers.push(bgRing);

  const bgFrame = createDefaultLayer('shape', bgComp, {
    id: 'lyr_bg_glow',
    name: '炉火环境光晕',
    is3D: false,
    blendMode: 'screen',
    fillEnabled: true,
    fillColor: '#5c1f06',
    fillOpacity: 40,
    strokeEnabled: false,
    items: [
      {
        id: createId('sh'),
        name: '光晕圆盘',
        kind: 'ellipse',
        enabled: true,
        width: prop(920, { kind: 'number' }),
        height: prop(620, { kind: 'number' }),
        cornerRadius: prop(0, { kind: 'number' }),
        pos: prop([0, -140], { kind: 'vec2' }),
        contours: prop([makeEllipseContour(460, 310, 0, -140)], { kind: 'path' }),
      },
    ],
    effects: [makeEffect('blur', { radius: 135 })],
  });
  bgFrame.transform.opacity = prop(32, {
    animated: true,
    keyframes: [
      kf(0.0, 26),
      kf(3.2, 42),
      kf(6.2, 72),
      kf(9.45, 96, 'linear'),
      kf(11.6, 36),
      kf(13.6, 22),
      kf(15.0, 22),
    ],
  });
  bgComp.layers.push(bgFrame);

  // 2. Main 15-second Composition 「主合成 — 锻字」
  const mainComp = createEmptyComp('主合成 — 锻字', {
    id: 'comp_main_forge',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 15,
    workStart: 0,
    workEnd: 15,
    bgColor: '#090c12',
    bgAlpha: 1,
    envPreset: 'forge',
    envIntensity: 1.25,
    motionBlur: { enabled: true, shutterAngle: 180, shutterPhase: -90, samples: 6 },
  });
  mainComp.exposure = 0.94;

  // Build authentic, live Procedural Node Graph! (Compact 2-row layout fitting nicely in Node View!)
  const nText = createNode('textSource', 16, 16, {
    id: 'node_hero_text',
    name: '主字轮廓源',
    params: { text: '鼎', fontId: 'noto-serif-sc-black', fontSize: 520, tracking: 4, lineHeight: 1.15 },
  });
  const nDepth = createNode('scalar', 16, 178, {
    id: 'node_depth',
    name: '基准厚度',
    params: { value: 96 },
  });
  const nBevel = createNode('scalar', 226, 178, {
    id: 'node_bevel',
    name: '倒角尺寸',
    params: { value: 6 },
  });
  const nTrim = createNode('pathTrim', 236, 12, {
    id: 'node_trim_write',
    name: '书写修剪',
    params: { start: 0, end: 100, offset: 0 },
  });
  const nExtrude = createNode('extrude', 436, 12, {
    id: 'node_extrude_hero',
    name: '三维字块挤出',
    params: { depth: 96, bevelSize: 6, bevelThickness: 8, bevelSegments: 2, subdivide: 42 },
  });
  const nNoiseField = createNode('fieldNode', 656, 178, {
    id: 'node_field_noise',
    name: '热浪噪波场',
    params: { fieldType: 'noise', strength: 16, radius: 520, falloff: 1.5, frequency: 0.007, blendMode: 'add' },
  });
  const nVortexField = createNode('fieldNode', 436, 178, {
    id: 'node_field_vortex',
    name: '炉火涡流场',
    params: { fieldType: 'vortex', strength: 14, radius: 560, falloff: 1.4, axis: [0, 1, 0], blendMode: 'add' },
  });
  const nBlendField = createNode('fieldBlend', 876, 178, {
    id: 'node_field_blend',
    name: '复合空间场',
    params: { blendMode: 'add' },
  });
  const nGeoOut = createNode('geoOutput', 656, 12, {
    id: 'node_hero_out',
    name: '字块几何分发',
    params: { role: '显示 / 变形 / 粒子发射 / 碰撞' },
  });

  mainComp.nodeGraph = {
    nodes: [nText, nDepth, nBevel, nTrim, nExtrude, nNoiseField, nVortexField, nBlendField, nGeoOut],
    edges: [
      { id: createId('edge'), fromNode: nText.id, fromPort: 'path', toNode: nTrim.id, toPort: 'path' },
      { id: createId('edge'), fromNode: nText.id, fromPort: 'path', toNode: nExtrude.id, toPort: 'path' },
      { id: createId('edge'), fromNode: nDepth.id, fromPort: 'out', toNode: nExtrude.id, toPort: 'depth' },
      { id: createId('edge'), fromNode: nBevel.id, fromPort: 'out', toNode: nExtrude.id, toPort: 'bevel' },
      { id: createId('edge'), fromNode: nExtrude.id, fromPort: 'geo', toNode: nGeoOut.id, toPort: 'geo' },
      { id: createId('edge'), fromNode: nNoiseField.id, fromPort: 'field', toNode: nBlendField.id, toPort: 'a' },
      { id: createId('edge'), fromNode: nVortexField.id, fromPort: 'field', toNode: nBlendField.id, toPort: 'b' },
    ],
  };

  // ---- Layers (Index 0 = TOPMOST in AE stack) ----

  // 1. Hero Camera — expressive focal framing & subtle Bokeh DoF for state changes!
  const cam = createDefaultLayer('camera', mainComp, {
    id: 'lyr_cam_main',
    name: '主摄像机',
    useTarget: true,
    fov: 40,
    position: [20, 92, 1380],
    target: [0, -18, 0],
    focusDistance: 1380,
    aperture: 1.5,
  });
  cam.transform.position = prop([20, 92, 1380], {
    isSpatial: true,
    animated: true,
    keyframes: [
      kf(0.0, [20, 92, 1380], 'both', { spatialType: 'bezier', spatialOut: [40, -10, -40] }),
      kf(3.2, [155, 72, 1280], 'both', { spatialType: 'bezier' }),
      kf(5.6, [395, 86, 1185], 'both', { spatialType: 'bezier' }),
      kf(6.45, [-290, 165, 1285], 'both', { spatialType: 'bezier' }),
      kf(8.0, [310, 138, 1220], 'both', { spatialType: 'bezier' }),
      kf(9.35, [-210, 125, 1165], 'both', { spatialType: 'bezier' }),
      kf(10.9, [295, 108, 1345], 'both', { spatialType: 'bezier' }),
      kf(13.4, [235, 98, 1330], 'both', { spatialType: 'bezier' }),
      kf(15.0, [235, 98, 1330], 'both'),
    ],
  });
  // Camera impact micro-shake via reproducible wiggle expression modulated strictly around the 3 strike peaks!
  cam.cameraData.target = prop([0, -18, 0], {
    isSpatial: true,
    animated: true,
    keyframes: [
      kf(0.0, [0, -18, 0]),
      kf(5.6, [0, -8, 0]),
      kf(6.85, [0, 8, 0]),
      kf(9.45, [0, 4, 0]),
      kf(13.4, [0, -12, 0]),
      kf(15.0, [0, -12, 0]),
    ],
    expression: {
      enabled: true,
      code: `const env = max(0, 1 - abs(time - 6.92) / 0.30) * 16 + max(0, 1 - abs(time - 8.22) / 0.30) * 20 + max(0, 1 - abs(time - 9.52) / 0.38) * 28;
const w = wiggle(24, env);
return [w[0], w[1], value[2]];`,
    },
  });
  cam.cameraData.focusDistance = prop(1380, {
    animated: true,
    keyframes: [
      kf(0.0, 1380),
      kf(5.6, 1200),
      kf(9.35, 1170),
      kf(13.4, 1335),
      kf(15.0, 1335),
    ],
  });
  cam.cameraData.aperture = prop(1.5, {
    animated: true,
    keyframes: [
      kf(0.0, 1.0),
      kf(3.4, 1.8),
      kf(5.6, 4.6),
      kf(9.45, 3.8),
      kf(12.8, 2.0),
      kf(15.0, 2.0),
    ],
  });

  // 2. Warm Key Directional Light (low diagonal angle casts crisp hole-patterned shadow across anvil deck!)
  const keyLight = createDefaultLayer('light', mainComp, {
    id: 'lyr_light_key',
    name: '主暖色平行光',
    lightType: 'directional',
    color: '#fff2e2',
    intensity: 2.25,
    castShadow: true,
    shadowBias: 0.0022,
    position: [-560, 440, 620],
    target: [0, -60, 0],
  });
  keyLight.lightData.intensity = prop(1.95, {
    animated: true,
    keyframes: [
      kf(0.0, 1.45),
      kf(3.6, 1.85),
      kf(6.2, 2.05),
      kf(9.45, 2.45),
      kf(12.5, 1.95),
      kf(15.0, 1.95),
    ],
  });

  // 3. Cool Cyan Rim Light (opposite key light for maximum sculptural contrast!)
  const rimLight = createDefaultLayer('light', mainComp, {
    id: 'lyr_light_rim',
    name: '冷钢轮廓光',
    lightType: 'directional',
    color: '#64ccff',
    intensity: 2.85,
    castShadow: false,
    position: [680, 420, -360],
    target: [0, 0, 0],
  });

  // 4. Molten Impact Point Light (pulses intensely with forging heat & hammer strikes, dims cleanly when cooled!)
  const forgePoint = createDefaultLayer('light', mainComp, {
    id: 'lyr_light_forge',
    name: '锻打火光点源',
    lightType: 'point',
    color: '#ff7b1c',
    intensity: 0.4,
    decay: 560,
    castShadow: false,
    position: [-10, 45, 290],
  });
  forgePoint.lightData.intensity = prop(0.4, {
    animated: true,
    keyframes: [
      kf(0.0, 0.45),
      kf(3.0, 1.3),
      kf(5.5, 3.2),
      kf(6.75, 2.9),
      kf(6.85, 8.5, 'linear'),
      kf(7.25, 3.1),
      kf(8.05, 3.0),
      kf(8.15, 10.2, 'linear'),
      kf(8.55, 3.4),
      kf(9.35, 3.6),
      kf(9.45, 12.8, 'linear'),
      kf(10.2, 2.8),
      kf(12.4, 0.45),
      kf(13.5, 0.16),
      kf(15.0, 0.16),
    ],
    expression: {
      enabled: true,
      code: 'value * (1 + 0.08 * sin(time * 9.5))',
    },
  });

  // 5. Particle System: Surface Embers + Hammer Impact Spark Showers + Collision Bounce + Trails!
  const sparks = createDefaultLayer('particle', mainComp, {
    id: 'lyr_particles_sparks',
    name: '锻造火星与余烬',
    seed: 2026,
    maxParticles: 1800,
    simStep: 1 / 60,
    trailEnabled: true,
    renderBlend: 'add',
  });
  sparks.particleData.fieldIds = ['lyr_field_vortex', 'lyr_field_noise'];
  sparks.particleData.emitters = [
    {
      id: 'emit_embers',
      name: '热表面升腾余烬',
      enabled: true,
      sourceType: 'surface',
      sourceLayerId: 'lyr_hero_solid',
      offset: prop([0, 0, 0]),
      rate: prop(14, {
        animated: true,
        keyframes: [
          kf(0.0, 12),
          kf(3.0, 28),
          kf(5.5, 58),
          kf(9.5, 85),
          kf(11.6, 26),
          kf(13.2, 4),
          kf(13.6, 0),
          kf(15.0, 0),
        ],
      }),
      bursts: [],
      speed: prop(95),
      speedSpread: 0.45,
      direction: prop([0, 1, 0.15]),
      coneAngle: 55,
      life: prop(1.9),
      lifeSpread: 0.4,
      drag: 0.75,
      sizeStart: 3.8,
      sizeEnd: 0.8,
      colorStart: '#ffdf8c',
      colorMid: '#ff6d14',
      colorEnd: '#5a1004',
      alphaStart: 0.88,
      alphaEnd: 0,
      inheritVelocity: 0.25,
    },
    {
      id: 'emit_hammer_sparks',
      name: '锤击迸发火星',
      enabled: true,
      sourceType: 'point',
      sourceLayerId: null,
      offset: prop([0, 35, 66]),
      rate: prop(0),
      bursts: [
        // Strike 1
        { id: 'b_s1', time: 6.85, count: 185, center: [0, 35, 68], spread: 36, speedMul: 1.15, coneAngle: 122 },
        // Strike 2
        { id: 'b_s2', time: 8.15, count: 245, center: [-10, 42, 68], spread: 42, speedMul: 1.32, coneAngle: 134 },
        // Strike 3 — CLIMAX!
        { id: 'b_s3', time: 9.45, count: 360, center: [6, 30, 74], spread: 48, speedMul: 1.52, coneAngle: 148 },
      ],
      speed: prop(620),
      speedSpread: 0.48,
      direction: prop([0, 0.52, 0.58]),
      coneAngle: 135,
      life: prop(1.45),
      lifeSpread: 0.38,
      drag: 0.35,
      sizeStart: 5.2,
      sizeEnd: 0.9,
      colorStart: '#fff9dc',
      colorMid: '#ff8a1f',
      colorEnd: '#6e1105',
      alphaStart: 1.0,
      alphaEnd: 0.0,
      inheritVelocity: 0.2,
    },
  ];
  sparks.particleData.forces = [
    { id: 'f_grav', name: '重力', type: 'gravity', enabled: true, vector: [0, -780, 0], strength: 1.0, center: [0, 0, 0] },
  ];
  sparks.particleData.collisions = [
    {
      id: 'col_anvil',
      name: '铁砧表面碰撞',
      type: 'plane',
      enabled: true,
      point: [0, -245, 0],
      normal: [0, 1, 0],
      sizeX: 1180,
      sizeZ: 680,
      bounce: 0.56,
      friction: 0.26,
      colorShift: '#ffefad',
      lifeMul: 0.92,
      secondaryCount: 2,
    },
    {
      id: 'col_hero',
      name: '字块表面反弹',
      type: 'solid',
      enabled: true,
      layerId: 'lyr_hero_solid',
      bounce: 0.42,
      friction: 0.22,
      colorShift: '#ffcf70',
      lifeMul: 0.95,
      secondaryCount: 0,
    },
  ];
  sparks.particleData.trail = {
    enabled: true,
    length: 9,
    width: 2.5,
    color: '#ff9628',
    fade: 0.86,
  };
  sparks.particleData.render = { blendMode: 'add', glow: 1.35 };

  // 6. Forge Hammer (3D solid parented to animated Hammer Pivot Null, motionBlur=true!)
  // Hammer mesh grip is at y=0, heavy head sits at local y=+395!
  const hammerPivot = createDefaultLayer('null', mainComp, {
    id: 'lyr_hammer_pivot',
    name: '锻锤枢轴',
    is3D: true,
    position: [360, 110, 160],
  });
  hammerPivot.transform.rotationX = prop(-6);
  hammerPivot.transform.rotationY = prop(-14);
  hammerPivot.transform.rotationZ = prop(-12, {
    animated: true,
    keyframes: [
      kf(0.0, -22),
      kf(6.15, -22),
      // Strike 1: pull back high-right -> brief pause -> fast snap slam onto front core of 「鼎」!
      kf(6.50, -34, 'out'),
      kf(6.68, -32, 'hold'),
      kf(6.85, 92, 'in'),
      kf(6.97, 74, 'out'),
      // Strike 2
      kf(7.72, -38, 'out'),
      kf(7.92, -36, 'hold'),
      kf(8.15, 95, 'in'),
      kf(8.27, 72, 'out'),
      // Strike 3 — CLIMAX heaviest swing!
      kf(8.98, -48, 'out'),
      kf(9.26, -45, 'hold'),
      kf(9.45, 96, 'in'),
      kf(9.60, 68, 'out'),
      // Withdraw cleanly out of frame so cooled hero is sole focus!
      kf(10.75, -28, 'both'),
      kf(15.0, -28),
    ],
  });
  hammerPivot.transform.position = prop([360, 110, 160], {
    isSpatial: true,
    animated: true,
    keyframes: [
      kf(0.0, [560, 560, 180]),
      kf(6.15, [560, 560, 180]),
      kf(6.50, [370, 95, 130]),
      kf(6.85, [355, 55, 110], 'linear'),
      kf(7.72, [375, 108, 130]),
      kf(8.15, [352, 58, 115], 'linear'),
      kf(8.98, [395, 125, 135]),
      kf(9.45, [355, 50, 112], 'linear'),
      kf(10.75, [600, 620, 210]),
      kf(15.0, [600, 620, 210]),
    ],
  });

  const hammer = createDefaultLayer('solid3d', mainComp, {
    id: 'lyr_hammer_head',
    name: '锻锤实体',
    parentId: hammerPivot.id,
    motionBlur: true,
    source: { kind: 'preset', preset: 'hammer', size: [200, 120, 120] },
    baseColor: '#363d49',
    metallic: 0.94,
    roughness: 0.26,
    surfacePattern: 'brushed',
    castShadow: true,
    receiveShadow: true,
  });
  hammer.transform.position = prop([0, 0, 0]);
  hammer.transform.rotationZ = prop(0);
  hammer.transform.rotationY = prop(0);
  hammer.transform.scale = prop([92, 92, 92]);
  hammer.inPoint = 6.1;
  hammer.outPoint = 10.9;

  // 7. Hero 3D Extruded Character Solid (sourced directly from Node Graph `node_hero_out`!)
  const heroSolid = createDefaultLayer('solid3d', mainComp, {
    id: 'lyr_hero_solid',
    name: '铸字主块',
    motionBlur: true,
    source: { kind: 'node', nodeId: 'node_hero_out' },
    depth: 96,
    bevelSize: 6,
    bevelThickness: 8,
    bevelSegments: 2,
    subdivide: 42,
    baseColor: '#98a4b5',
    metallic: 0.92,
    roughness: 0.25,
    emissiveColor: '#ff6a14',
    emissiveIntensity: 0.0,
    heatAmount: 0.0,
    surfacePattern: 'hammered',
    castShadow: true,
    receiveShadow: true,
    fieldIds: ['lyr_field_noise'],
    fieldStrength: 0.0,
    dent: {
      enabled: true,
      center: prop([0, 15, 0], { kind: 'vec3' }),
      radius: prop(215, { kind: 'number' }),
      depth: prop(0, {
        animated: true,
        keyframes: [
          kf(0.0, 0),
          kf(6.82, 0, 'linear'),
          kf(6.89, 44, 'out'),
          kf(7.35, 16),
          kf(8.12, 16, 'linear'),
          kf(8.19, 60, 'out'),
          kf(8.68, 20),
          kf(9.42, 20, 'linear'),
          kf(9.50, 76, 'out'),
          kf(10.35, 14),
          kf(12.2, 8),
          kf(15.0, 8),
        ],
      }),
      ripple: prop(0, {
        animated: true,
        keyframes: [
          kf(0.0, 0),
          kf(6.83, 0, 'linear'),
          kf(6.90, 16, 'out'),
          kf(7.45, 0),
          kf(8.13, 0, 'linear'),
          kf(8.20, 22, 'out'),
          kf(8.80, 0),
          kf(9.43, 0, 'linear'),
          kf(9.51, 28, 'out'),
          kf(10.45, 0),
          kf(15.0, 0),
        ],
      }),
    },
  });
  heroSolid.inPoint = 2.65;
  heroSolid.outPoint = 15.0;
  heroSolid.transform.position = prop([0, 12, 0], {
    isSpatial: true,
    animated: true,
    keyframes: [
      kf(2.65, [0, 12, 0]),
      kf(6.85, [0, 12, 0]),
      kf(6.91, [0, -2, -6], 'out'),
      kf(7.25, [0, 12, 0]),
      kf(8.15, [0, 12, 0]),
      kf(8.21, [0, -6, -10], 'out'),
      kf(8.58, [0, 12, 0]),
      kf(9.45, [0, 12, 0]),
      kf(9.52, [0, -10, -14], 'out'),
      kf(10.1, [0, 12, 0]),
      kf(15.0, [0, 12, 0]),
    ],
  });
  heroSolid.transform.scale = prop([100, 100, 100], {
    animated: true,
    keyframes: [
      kf(2.65, [100, 100, 4]),
      kf(3.85, [100, 100, 100]),
      kf(6.85, [100, 100, 100]),
      kf(6.91, [104, 96, 94], 'out'),
      kf(7.25, [100, 100, 100]),
      kf(8.15, [100, 100, 100]),
      kf(8.21, [106, 94, 92], 'out'),
      kf(8.58, [100, 100, 100]),
      kf(9.45, [100, 100, 100]),
      kf(9.52, [109, 92, 88], 'out'),
      kf(10.15, [100, 100, 100]),
      kf(15.0, [100, 100, 100]),
    ],
  });
  heroSolid.solid3dData.material.heatAmount = prop(0.0, {
    animated: true,
    keyframes: [
      kf(2.65, 0.25),
      kf(3.85, 0.72),
      kf(5.85, 0.92),
      kf(6.85, 1.0, 'linear'),
      kf(7.55, 0.88),
      kf(8.15, 1.0, 'linear'),
      kf(8.85, 0.90),
      kf(9.45, 1.0, 'linear'),
      kf(10.65, 0.72),
      kf(12.25, 0.22),
      kf(13.45, 0.0),
      kf(15.0, 0.0),
    ],
  });
  heroSolid.solid3dData.material.roughness = prop(0.24, {
    animated: true,
    keyframes: [
      kf(2.65, 0.45),
      kf(5.85, 0.48),
      kf(10.8, 0.36),
      kf(13.4, 0.22),
      kf(15.0, 0.22),
    ],
  });
  heroSolid.solid3dData.deform.bend = prop(0, {
    animated: true,
    keyframes: [
      kf(0, 0),
      kf(6.83, 0, 'linear'),
      kf(6.91, 8, 'out'),
      kf(7.42, 0),
      kf(8.13, 0, 'linear'),
      kf(8.22, -9, 'out'),
      kf(8.75, 0),
      kf(9.43, 0, 'linear'),
      kf(9.53, 12, 'out'),
      kf(10.35, 0),
      kf(15, 0),
    ],
  });
  heroSolid.solid3dData.deform.twist = prop(0, {
    animated: true,
    keyframes: [
      kf(0, 0),
      kf(8.13, 0, 'linear'),
      kf(8.21, 7, 'out'),
      kf(8.75, 0),
      kf(9.43, 0, 'linear'),
      kf(9.52, -9, 'out'),
      kf(10.35, 0),
      kf(15, 0),
    ],
  });
  heroSolid.solid3dData.deform.fieldStrength = prop(0, {
    animated: true,
    keyframes: [
      kf(2.65, 0),
      kf(5.6, 0.45),
      kf(9.45, 0.72),
      kf(12.2, 0.12),
      kf(13.5, 0),
      kf(15, 0),
    ],
  });
  heroSolid.solid3dData.wireframeOverlay = prop(0, {
    animated: true,
    keyframes: [
      kf(2.65, 0.85),
      kf(3.65, 0.0),
      kf(15, 0.0),
    ],
  });
  heroSolid.effects = [
    makeEffect('glow', { threshold: 1.08, radius: 26, intensity: 0.36, colorTint: '#ffad5e' }),
  ];

  // 8. Stage 1 「写成」: Stroke-by-stroke animated vector outline directly linked to `node_hero_text`!
  const writeStroke = createDefaultLayer('shape', mainComp, {
    id: 'lyr_write_stroke',
    name: '书写笔画轮廓',
    is3D: true,
    blendMode: 'add',
    fillEnabled: false,
    strokeEnabled: true,
    strokeColor: '#ffcf75',
    strokeWidth: 4.0,
    strokeOpacity: 100,
    operators: [
      makeShapeOperator('trim', { start: 0, end: 26 }),
    ],
    effects: [
      makeEffect('glow', { threshold: 0.85, radius: 10, intensity: 0.38, colorTint: '#ff9e44' }),
    ],
  });
  writeStroke.shapeData.linkTextNodeId = 'node_hero_text';
  writeStroke.shapeData.operators[0].end = prop(26, {
    animated: true,
    keyframes: [
      kf(0.0, 26),
      kf(2.55, 100, 'both'),
      kf(15.0, 100),
    ],
  });
  writeStroke.transform.position = prop([0, 12, 0]);
  writeStroke.transform.opacity = prop(100, {
    animated: true,
    keyframes: [
      kf(0.0, 100),
      kf(2.65, 100),
      kf(3.45, 0),
    ],
  });
  writeStroke.inPoint = 0.0;
  writeStroke.outPoint = 3.55;

  // Crisp cyan laser-blueprint outline present at frame 0 (no dark fill over anvil!)
  const draftSilhouette = createDefaultLayer('shape', mainComp, {
    id: 'lyr_write_draft',
    name: '底稿导引轮廓',
    is3D: true,
    blendMode: 'add',
    fillEnabled: false,
    strokeEnabled: true,
    strokeColor: '#38bdf8',
    strokeWidth: 1.4,
    strokeOpacity: 50,
  });
  draftSilhouette.shapeData.linkTextNodeId = 'node_hero_text';
  draftSilhouette.transform.position = prop([0, 12, -2]);
  draftSilhouette.transform.opacity = prop(100, {
    animated: true,
    keyframes: [
      kf(0.0, 88),
      kf(2.65, 65),
      kf(3.55, 0),
    ],
  });
  draftSilhouette.inPoint = 0.0;
  draftSilhouette.outPoint = 3.6;

  // 9. Impact Shockwave Ring (sits on the anvil top plane, active ONLY during strike window!)
  const shockwave = createDefaultLayer('shape', mainComp, {
    id: 'lyr_shockwave',
    name: '锤击冲击波环',
    is3D: true,
    blendMode: 'add',
    fillEnabled: false,
    strokeEnabled: true,
    strokeColor: '#ffb84d',
    strokeWidth: 10,
    items: [
      {
        id: createId('sh'),
        name: '冲击圆环',
        kind: 'ellipse',
        enabled: true,
        width: prop(340, { kind: 'number' }),
        height: prop(340, { kind: 'number' }),
        cornerRadius: prop(0, { kind: 'number' }),
        pos: prop([0, 0], { kind: 'vec2' }),
        contours: prop([makeEllipseContour(170, 170, 0, 0)], { kind: 'path' }),
      },
    ],
    effects: [],
  });
  shockwave.inPoint = 6.84;
  shockwave.outPoint = 10.4;
  shockwave.transform.position = prop([0, -242, 0]);
  shockwave.transform.rotationX = prop(-90);
  shockwave.transform.scale = prop([20, 20, 100], {
    animated: true,
    keyframes: [
      kf(6.84, [15, 15, 100], 'hold'),
      kf(6.85, [30, 30, 100], 'linear'),
      kf(7.45, [285, 285, 100], 'out'),
      kf(8.14, [15, 15, 100], 'hold'),
      kf(8.15, [32, 32, 100], 'linear'),
      kf(8.78, [335, 335, 100], 'out'),
      kf(9.44, [15, 15, 100], 'hold'),
      kf(9.45, [38, 38, 100], 'linear'),
      kf(10.35, [420, 420, 100], 'out'),
    ],
  });
  shockwave.transform.opacity = prop(0, {
    animated: true,
    keyframes: [
      kf(0.0, 0),
      kf(6.84, 0, 'hold'),
      kf(6.86, 85, 'linear'),
      kf(7.45, 0, 'out'),
      kf(8.14, 0, 'hold'),
      kf(8.16, 95, 'linear'),
      kf(8.78, 0, 'out'),
      kf(9.44, 0, 'hold'),
      kf(9.46, 100, 'linear'),
      kf(10.35, 0, 'out'),
      kf(15.0, 0),
    ],
  });

  // 10. Forge Anvil Pedestal Slab (receives true cast shadows of extruded glyph & holes!)
  const anvil = createDefaultLayer('solid3d', mainComp, {
    id: 'lyr_anvil',
    name: '铸铁铁砧台座',
    source: { kind: 'preset', preset: 'anvil', size: [1420, 160, 820] },
    baseColor: '#444f62',
    metallic: 0.45,
    roughness: 0.58,
    surfacePattern: 'grid',
    castShadow: false,
    receiveShadow: true,
  });
  anvil.transform.position = prop([0, -245, 0]);

  // 11. Spatial Fields (shared between mesh vertex deformation & particle motion!)
  const fVortex = createDefaultLayer('field', mainComp, {
    id: 'lyr_field_vortex',
    name: '热浪涡流场',
    fieldType: 'vortex',
    strength: 18,
    radius: 560,
    falloff: 1.4,
    axis: [0, 1, 0],
    position: [0, 20, 0],
  });
  const fNoise = createDefaultLayer('field', mainComp, {
    id: 'lyr_field_noise',
    name: '湍流噪波场',
    fieldType: 'noise',
    strength: 16,
    radius: 500,
    falloff: 1.5,
    frequency: 0.007,
    position: [0, 10, 0],
  });

  // 12. Backdrop Precomp Layer
  const bgPrecompLayer = createDefaultLayer('precomp', mainComp, {
    id: 'lyr_bg_precomp',
    name: '锻造底纹背景 (预合成)',
    compId: bgComp.id,
    is3D: false,
  });

  // 13. Synchronized Built-in Audio / Timbre Layers!
  const auAnvil = createDefaultLayer('audio', mainComp, {
    id: 'lyr_audio_anvil',
    name: '锻锤金属撞击',
    instrument: 'anvil',
    gain: 0.88,
    events: [
      { id: 'ev_a1', time: 6.85, duration: 1.65, pitch: 98, velocity: 0.86, timbre: 0.55 },
      { id: 'ev_a2', time: 8.15, duration: 1.75, pitch: 112, velocity: 0.94, timbre: 0.72 },
      { id: 'ev_a3', time: 9.45, duration: 2.85, pitch: 88, velocity: 1.0, timbre: 0.88 },
    ],
  });
  const auWhoosh = createDefaultLayer('audio', mainComp, {
    id: 'lyr_audio_whoosh',
    name: '挥锤风声与淬火',
    instrument: 'whoosh',
    gain: 0.55,
    events: [
      { id: 'ev_w1', time: 6.56, duration: 0.32, pitch: 140, velocity: 0.72, timbre: 0.5 },
      { id: 'ev_w2', time: 7.86, duration: 0.32, pitch: 170, velocity: 0.82, timbre: 0.6 },
      { id: 'ev_w3', time: 9.10, duration: 0.38, pitch: 120, velocity: 0.95, timbre: 0.7 },
    ],
  });
  const auDrone = createDefaultLayer('audio', mainComp, {
    id: 'lyr_audio_drone',
    name: '炉火低鸣配乐',
    instrument: 'drone',
    gain: 0.45,
    events: [
      { id: 'ev_d1', time: 0.0, duration: 6.2, pitch: 55, velocity: 0.52, timbre: 0.35 },
      { id: 'ev_d2', time: 5.5, duration: 5.4, pitch: 65.4, velocity: 0.72, timbre: 0.65 },
      { id: 'ev_d3', time: 10.6, duration: 4.3, pitch: 49, velocity: 0.44, timbre: 0.25 },
    ],
  });
  const auQuench = createDefaultLayer('audio', mainComp, {
    id: 'lyr_audio_quench',
    name: '淬火蒸汽与火星',
    instrument: 'quench',
    gain: 0.42,
    events: [
      { id: 'ev_q1', time: 11.2, duration: 2.3, pitch: 180, velocity: 0.75, timbre: 0.5 },
    ],
  });
  const auScribe = createDefaultLayer('audio', mainComp, {
    id: 'lyr_audio_scribe',
    name: '刻线成字音效',
    instrument: 'pulse',
    gain: 0.34,
    events: [
      { id: 'ev_p1', time: 0.15, duration: 0.22, pitch: 420, velocity: 0.5 },
      { id: 'ev_p2', time: 0.62, duration: 0.22, pitch: 480, velocity: 0.55 },
      { id: 'ev_p3', time: 1.15, duration: 0.22, pitch: 540, velocity: 0.58 },
      { id: 'ev_p4', time: 1.72, duration: 0.22, pitch: 620, velocity: 0.62 },
      { id: 'ev_p5', time: 2.35, duration: 0.28, pitch: 720, velocity: 0.7 },
    ],
  });

  mainComp.layers = [
    heroSolid,
    hammer,
    sparks,
    cam,
    writeStroke,
    shockwave,
    auAnvil,
    auDrone,
    draftSilhouette,
    hammerPivot,
    anvil,
    keyLight,
    rimLight,
    forgePoint,
    fVortex,
    fNoise,
    auWhoosh,
    auQuench,
    auScribe,
    bgPrecompLayer,
  ];

  return {
    version: PROJECT_SCHEMA_VERSION,
    name: '锻字 — 15 秒默认示例工程',
    activeCompId: mainComp.id,
    comps: [mainComp, bgComp],
    nodeGroups: [],
  };
}
