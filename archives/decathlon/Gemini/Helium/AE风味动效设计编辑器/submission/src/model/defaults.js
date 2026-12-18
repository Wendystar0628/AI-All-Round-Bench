import { createId } from '../core/id.js';
import { prop, defaultCompCameraDistance } from './schema.js';
import { PROJECT_SCHEMA_VERSION } from '../core/serialize.js';

export function makeDefaultTransform(pos = [0, 0, 0]) {
  return {
    anchor: prop([0, 0, 0], { kind: 'vec3' }),
    position: prop(pos, { kind: 'vec3', isSpatial: true }),
    scale: prop([100, 100, 100], { kind: 'vec3' }),
    rotationX: prop(0, { kind: 'angle' }),
    rotationY: prop(0, { kind: 'angle' }),
    rotationZ: prop(0, { kind: 'angle' }),
    opacity: prop(100, { kind: 'percent' }),
  };
}

export function makeRectContour(w = 240, h = 160, cx = 0, cy = 0, rx = 0) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const r = Math.max(0, Math.min(rx, hw, hh));
  if (r <= 0.5) {
    return {
      closed: true,
      points: [
        { p: [cx - hw, cy + hh], in: [0, 0], out: [0, 0] },
        { p: [cx + hw, cy + hh], in: [0, 0], out: [0, 0] },
        { p: [cx + hw, cy - hh], in: [0, 0], out: [0, 0] },
        { p: [cx - hw, cy - hh], in: [0, 0], out: [0, 0] },
      ],
    };
  }
  const k = 0.55228475 * r;
  return {
    closed: true,
    points: [
      { p: [cx - hw + r, cy + hh], in: [-k, 0], out: [0, 0] },
      { p: [cx + hw - r, cy + hh], in: [0, 0], out: [k, 0] },
      { p: [cx + hw, cy + hh - r], in: [0, k], out: [0, 0] },
      { p: [cx + hw, cy - hh + r], in: [0, 0], out: [0, -k] },
      { p: [cx + hw - r, cy - hh], in: [k, 0], out: [0, 0] },
      { p: [cx - hw + r, cy - hh], in: [0, 0], out: [-k, 0] },
      { p: [cx - hw, cy - hh + r], in: [0, -k], out: [0, 0] },
      { p: [cx - hw, cy + hh - r], in: [0, 0], out: [0, k] },
    ],
  };
}

export function makeEllipseContour(rx = 120, ry = 120, cx = 0, cy = 0) {
  const kx = 0.55228475 * rx;
  const ky = 0.55228475 * ry;
  return {
    closed: true,
    points: [
      { p: [cx, cy + ry], in: [-kx, 0], out: [kx, 0] },
      { p: [cx + rx, cy], in: [0, ky], out: [0, -ky] },
      { p: [cx, cy - ry], in: [kx, 0], out: [-kx, 0] },
      { p: [cx - rx, cy], in: [0, -ky], out: [0, ky] },
    ],
  };
}

export function makePolygonContour(sides = 6, radius = 120, cx = 0, cy = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI * 0.5;
    pts.push({ p: [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius], in: [0, 0], out: [0, 0] });
  }
  return { closed: true, points: pts };
}

export function makeMask(shape = 'rect', opts = {}) {
  const w = opts.width ?? 400;
  const h = opts.height ?? 300;
  const cx = opts.cx ?? 0;
  const cy = opts.cy ?? 0;
  const contours =
    shape === 'ellipse'
      ? [makeEllipseContour(w * 0.5, h * 0.5, cx, cy)]
      : shape === 'path' && opts.contours
      ? opts.contours
      : [makeRectContour(w, h, cx, cy)];
  return {
    id: createId('mask'),
    name: opts.name || `蒙版 (${shape === 'ellipse' ? '椭圆' : shape === 'path' ? '路径' : '矩形'})`,
    shape,
    enabled: opts.enabled ?? true,
    inverted: !!opts.inverted,
    feather: prop(opts.feather ?? 0, { kind: 'number' }),
    opacity: prop(opts.opacity ?? 100, { kind: 'percent' }),
    expansion: prop(opts.expansion ?? 0, { kind: 'number' }),
    path: prop(contours, { kind: 'path' }),
  };
}

export function makeEffect(type, overrides = {}) {
  const id = createId('fx');
  switch (type) {
    case 'blur':
      return {
        id,
        name: overrides.name || '高斯模糊',
        type: 'blur',
        enabled: true,
        params: {
          radius: prop(overrides.radius ?? 14, { kind: 'number' }),
        },
      };
    case 'glow':
      return {
        id,
        name: overrides.name || '发光',
        type: 'glow',
        enabled: true,
        params: {
          threshold: prop(overrides.threshold ?? 0.45, { kind: 'number' }),
          radius: prop(overrides.radius ?? 28, { kind: 'number' }),
          intensity: prop(overrides.intensity ?? 1.2, { kind: 'number' }),
          colorTint: prop(overrides.colorTint ?? '#ffffff', { kind: 'color' }),
        },
      };
    case 'dropShadow':
      return {
        id,
        name: overrides.name || '投影',
        type: 'dropShadow',
        enabled: true,
        params: {
          color: prop(overrides.color ?? '#000000', { kind: 'color' }),
          opacity: prop(overrides.opacity ?? 65, { kind: 'percent' }),
          offsetX: prop(overrides.offsetX ?? 16, { kind: 'number' }),
          offsetY: prop(overrides.offsetY ?? -18, { kind: 'number' }),
          blur: prop(overrides.blur ?? 22, { kind: 'number' }),
        },
      };
    case 'hsl':
    default:
      return {
        id,
        name: overrides.name || '色相/饱和度/亮度',
        type: 'hsl',
        enabled: true,
        params: {
          hue: prop(overrides.hue ?? 0, { kind: 'number' }),
          saturation: prop(overrides.saturation ?? 0, { kind: 'number' }),
          lightness: prop(overrides.lightness ?? 0, { kind: 'number' }),
        },
      };
  }
}

export function makeShapeOperator(type, overrides = {}) {
  const id = createId('op');
  switch (type) {
    case 'trim':
      return {
        id,
        type: 'trim',
        name: overrides.name || '修剪路径',
        enabled: true,
        start: prop(overrides.start ?? 0, { kind: 'percent' }),
        end: prop(overrides.end ?? 100, { kind: 'percent' }),
        offset: prop(overrides.offset ?? 0, { kind: 'number' }),
      };
    case 'repeater':
      return {
        id,
        type: 'repeater',
        name: overrides.name || '重复器',
        enabled: true,
        copies: prop(overrides.copies ?? 3, { kind: 'number' }),
        offsetX: prop(overrides.offsetX ?? 90, { kind: 'number' }),
        offsetY: prop(overrides.offsetY ?? 0, { kind: 'number' }),
        rotation: prop(overrides.rotation ?? 0, { kind: 'angle' }),
        scale: prop(overrides.scale ?? 100, { kind: 'percent' }),
      };
    case 'boolean':
    default:
      return {
        id,
        type: 'boolean',
        name: overrides.name || '布尔运算',
        enabled: true,
        mode: overrides.mode || 'union', // 'union' | 'difference' | 'intersect'
        targetIndex: overrides.targetIndex ?? 1, // combines shape 0..target-1 with targetIndex
      };
  }
}

export function makeTextAnimator(opts = {}) {
  return {
    id: createId('tanim'),
    name: opts.name || '字符动画器',
    enabled: opts.enabled ?? true,
    basedOn: opts.basedOn || 'char', // 'char' | 'word' | 'line'
    start: prop(opts.start ?? 0, { kind: 'percent' }),
    end: prop(opts.end ?? 100, { kind: 'percent' }),
    offset: prop(opts.offset ?? 0, { kind: 'number' }),
    softness: prop(opts.softness ?? 20, { kind: 'percent' }),
    position: prop(opts.position ?? [0, -40, 0], { kind: 'vec3' }),
    scale: prop(opts.scale ?? [100, 100, 100], { kind: 'vec3' }),
    rotation: prop(opts.rotation ?? 0, { kind: 'angle' }),
    opacity: prop(opts.opacity ?? 0, { kind: 'percent' }),
  };
}

export function makeLayerBase(type, name, compDuration = 10, opts = {}) {
  return {
    id: opts.id || createId(type),
    name,
    type,
    enabled: opts.enabled ?? true,
    locked: !!opts.locked,
    is3D: opts.is3D ?? (type === 'solid3d' || type === 'camera' || type === 'light' || type === 'particle' || type === 'field'),
    motionBlur: opts.motionBlur ?? false,
    parentId: opts.parentId ?? null,
    inPoint: opts.inPoint ?? 0,
    outPoint: opts.outPoint ?? compDuration,
    startTime: opts.startTime ?? 0,
    blendMode: opts.blendMode || 'normal',
    trackMatte: opts.trackMatte || { type: 'none', layerId: null },
    masks: opts.masks || [],
    effects: opts.effects || [],
    transform: opts.transform || makeDefaultTransform(opts.position || [0, 0, 0]),
  };
}

export function createDefaultLayer(type, comp, overrides = {}) {
  const dur = comp?.duration ?? 10;
  const h = comp?.height ?? 1080;
  const count = (comp?.layers?.length ?? 0) + 1;

  switch (type) {
    case 'shape': {
      const l = makeLayerBase('shape', overrides.name || `形状图层 ${count}`, dur, overrides);
      l.shapeData = {
        items: overrides.items || [
          {
            id: createId('sh'),
            name: '矩形 1',
            kind: 'rect',
            enabled: true,
            width: prop(280, { kind: 'number' }),
            height: prop(180, { kind: 'number' }),
            cornerRadius: prop(18, { kind: 'number' }),
            pos: prop([0, 0], { kind: 'vec2' }),
            contours: prop([makeRectContour(280, 180, 0, 0, 18)], { kind: 'path' }),
          },
        ],
        operators: overrides.operators || [],
        fill: {
          enabled: overrides.fillEnabled ?? true,
          color: prop(overrides.fillColor || '#f59e0b', { kind: 'color' }),
          opacity: prop(overrides.fillOpacity ?? 100, { kind: 'percent' }),
        },
        stroke: {
          enabled: overrides.strokeEnabled ?? true,
          color: prop(overrides.strokeColor || '#fde68a', { kind: 'color' }),
          width: prop(overrides.strokeWidth ?? 4, { kind: 'number' }),
          opacity: prop(overrides.strokeOpacity ?? 100, { kind: 'percent' }),
          lineCap: overrides.lineCap || 'round',
          lineJoin: overrides.lineJoin || 'round',
        },
        morph: {
          enabled: false,
          progress: prop(0, { kind: 'percent' }),
          targetContours: null,
        },
      };
      return l;
    }

    case 'text': {
      const l = makeLayerBase('text', overrides.name || `文字图层 ${count}`, dur, overrides);
      l.textData = {
        text: overrides.text ?? '曜帧',
        fontId: overrides.fontId || 'noto-serif-sc-bold',
        fontSize: prop(overrides.fontSize ?? 180, { kind: 'number' }),
        lineHeight: prop(overrides.lineHeight ?? 1.2, { kind: 'number' }),
        tracking: prop(overrides.tracking ?? 6, { kind: 'number' }),
        align: overrides.align || 'center',
        fillColor: prop(overrides.fillColor || '#f8fafc', { kind: 'color' }),
        strokeEnabled: overrides.strokeEnabled ?? false,
        strokeColor: prop(overrides.strokeColor || '#f59e0b', { kind: 'color' }),
        strokeWidth: prop(overrides.strokeWidth ?? 3, { kind: 'number' }),
        animators: overrides.animators || [],
      };
      return l;
    }

    case 'null':
      return makeLayerBase('null', overrides.name || `空对象 ${count}`, dur, overrides);

    case 'adjustment': {
      const l = makeLayerBase('adjustment', overrides.name || `调整层 ${count}`, dur, overrides);
      l.is3D = false;
      l.effects = overrides.effects || [makeEffect('hsl', { saturation: -40 })];
      return l;
    }

    case 'precomp': {
      const l = makeLayerBase('precomp', overrides.name || `预合成 ${count}`, dur, overrides);
      l.precompData = {
        compId: overrides.compId || null,
        timeRemap: {
          enabled: false,
          time: prop(0, { kind: 'number' }),
        },
      };
      return l;
    }

    case 'camera': {
      const dist = defaultCompCameraDistance(h, 45);
      const l = makeLayerBase('camera', overrides.name || `摄像机 ${count}`, dur, {
        ...overrides,
        is3D: true,
        position: overrides.position || [0, 0, dist],
      });
      l.cameraData = {
        useTarget: overrides.useTarget ?? true,
        target: prop(overrides.target || [0, 0, 0], { kind: 'vec3', isSpatial: true }),
        fov: prop(overrides.fov ?? 45, { kind: 'number' }),
        focusDistance: prop(overrides.focusDistance ?? dist, { kind: 'number' }),
        aperture: prop(overrides.aperture ?? 0, { kind: 'number' }),
      };
      return l;
    }

    case 'light': {
      const lType = overrides.lightType || 'directional';
      const l = makeLayerBase('light', overrides.name || `${lType === 'point' ? '点光源' : '平行光'} ${count}`, dur, {
        ...overrides,
        is3D: true,
        position: overrides.position || (lType === 'point' ? [260, 220, 420] : [500, 720, 680]),
      });
      l.lightData = {
        lightType: lType,
        color: prop(overrides.color || '#fff3dc', { kind: 'color' }),
        intensity: prop(overrides.intensity ?? (lType === 'point' ? 2.4 : 2.2), { kind: 'number' }),
        target: prop(overrides.target || [0, 0, 0], { kind: 'vec3' }),
        castShadow: overrides.castShadow ?? (lType === 'directional'),
        shadowBias: overrides.shadowBias ?? 0.0025,
        decay: overrides.decay ?? 650,
      };
      return l;
    }

    case 'solid3d': {
      const l = makeLayerBase('solid3d', overrides.name || `三维实体 ${count}`, dur, {
        ...overrides,
        is3D: true,
      });
      l.solid3dData = {
        source: overrides.source || {
          kind: 'preset', // 'preset' | 'text' | 'shapeLayer' | 'textLayer' | 'node'
          preset: overrides.preset || 'box', // 'box' | 'ring' | 'gear' | 'anvil' | 'hammer' | 'plane' | 'sphere' | 'cylinder'
          size: overrides.size || [240, 240, 80],
          refId: null,
          nodeId: null,
          text: overrides.text || '铭',
          fontId: overrides.fontId || 'noto-serif-sc-bold',
          fontSize: overrides.fontSize || 460,
        },
        extrude: {
          depth: prop(overrides.depth ?? 100, { kind: 'number' }),
          bevelSize: prop(overrides.bevelSize ?? 8, { kind: 'number' }),
          bevelThickness: prop(overrides.bevelThickness ?? 10, { kind: 'number' }),
          bevelSegments: overrides.bevelSegments ?? 3,
          subdivide: overrides.subdivide ?? 0,
        },
        material: {
          baseColor: prop(overrides.baseColor || '#a8a29e', { kind: 'color' }),
          metallic: prop(overrides.metallic ?? 0.85, { kind: 'number' }),
          roughness: prop(overrides.roughness ?? 0.32, { kind: 'number' }),
          emissiveColor: prop(overrides.emissiveColor || '#ff6b1a', { kind: 'color' }),
          emissiveIntensity: prop(overrides.emissiveIntensity ?? 0, { kind: 'number' }),
          heatAmount: prop(overrides.heatAmount ?? 0, { kind: 'number' }),
          opacity: prop(overrides.opacity ?? 1, { kind: 'number' }),
          doubleSided: !!overrides.doubleSided,
          surfacePattern: overrides.surfacePattern || 'none', // 'none' | 'brushed' | 'hammered' | 'grid'
        },
        deform: {
          bend: prop(overrides.bend ?? 0, { kind: 'number' }),
          bendAxis: overrides.bendAxis || 'y',
          twist: prop(overrides.twist ?? 0, { kind: 'number' }),
          twistAxis: overrides.twistAxis || 'y',
          fieldIds: overrides.fieldIds || [],
          fieldStrength: prop(overrides.fieldStrength ?? 1, { kind: 'number' }),
          pins: overrides.pins || [],
          dent: overrides.dent || {
            enabled: false,
            center: prop([0, 0, 0], { kind: 'vec3' }),
            radius: prop(180, { kind: 'number' }),
            depth: prop(0, { kind: 'number' }),
            ripple: prop(0, { kind: 'number' }),
          },
        },
        castShadow: overrides.castShadow ?? true,
        receiveShadow: overrides.receiveShadow ?? true,
        wireframeOverlay: prop(overrides.wireframeOverlay ?? 0, { kind: 'number' }),
      };
      return l;
    }

    case 'field': {
      const l = makeLayerBase('field', overrides.name || `空间场 ${count}`, dur, {
        ...overrides,
        is3D: true,
      });
      l.fieldData = {
        fieldType: overrides.fieldType || 'noise', // 'distance' | 'noise' | 'vortex'
        strength: prop(overrides.strength ?? 60, { kind: 'number' }),
        radius: prop(overrides.radius ?? 320, { kind: 'number' }),
        falloff: prop(overrides.falloff ?? 1.5, { kind: 'number' }),
        frequency: prop(overrides.frequency ?? 0.008, { kind: 'number' }),
        axis: overrides.axis || [0, 1, 0],
        blendMode: overrides.blendMode || 'add',
        showGizmo: overrides.showGizmo ?? true,
      };
      return l;
    }

    case 'particle': {
      const l = makeLayerBase('particle', overrides.name || `粒子系统 ${count}`, dur, {
        ...overrides,
        is3D: true,
      });
      l.particleData = {
        seed: overrides.seed ?? 42,
        maxParticles: overrides.maxParticles ?? 1600,
        simStep: overrides.simStep ?? 1 / 60,
        emitters: overrides.emitters || [
          {
            id: createId('emit'),
            name: '主发射器',
            enabled: true,
            sourceType: 'point', // 'point' | 'curve' | 'surface' | 'node'
            sourceLayerId: null,
            sourceNodeId: null,
            offset: prop([0, 0, 0], { kind: 'vec3' }),
            rate: prop(80, { kind: 'number' }),
            bursts: [], // [{ id, time, count, center?, spread?, speed? }]
            speed: prop(260, { kind: 'number' }),
            speedSpread: 0.4,
            direction: prop([0, 1, 0], { kind: 'vec3' }),
            coneAngle: 60,
            life: prop(1.8, { kind: 'number' }),
            lifeSpread: 0.35,
            drag: 0.6,
            sizeStart: 7,
            sizeEnd: 1.5,
            colorStart: '#fff2b2',
            colorMid: '#ff7a18',
            colorEnd: '#6b1408',
            alphaStart: 1,
            alphaEnd: 0,
            inheritVelocity: 0.35,
          },
        ],
        forces: overrides.forces || [
          { id: createId('frc'), name: '重力', type: 'gravity', enabled: true, vector: [0, -560, 0], strength: 1, center: [0, 0, 0] },
        ],
        fieldIds: overrides.fieldIds || [],
        collisions: overrides.collisions || [],
        trail: {
          enabled: overrides.trailEnabled ?? true,
          length: 8,
          width: 4,
          color: '#ff942e',
          fade: 0.85,
        },
        render: {
          blendMode: overrides.renderBlend || 'add',
          glow: 1.3,
        },
      };
      return l;
    }

    case 'audio': {
      const l = makeLayerBase('audio', overrides.name || `音色图层 ${count}`, dur, {
        ...overrides,
        is3D: false,
      });
      l.audioData = {
        instrument: overrides.instrument || 'anvil', // 'drone' | 'anvil' | 'whoosh' | 'spark' | 'quench' | 'pad' | 'pulse'
        gain: prop(overrides.gain ?? 0.75, { kind: 'number' }),
        pan: overrides.pan ?? 0,
        muted: false,
        events: overrides.events || [],
      };
      return l;
    }

    default:
      return makeLayerBase('null', overrides.name || `图层 ${count}`, dur, overrides);
  }
}

export function createEmptyComp(name = '主合成', opts = {}) {
  const width = opts.width ?? 1920;
  const height = opts.height ?? 1080;
  const fps = opts.fps ?? 30;
  const duration = opts.duration ?? 10;
  const comp = {
    id: opts.id || createId('comp'),
    name,
    width,
    height,
    fps,
    duration,
    workStart: opts.workStart ?? 0,
    workEnd: opts.workEnd ?? duration,
    bgColor: opts.bgColor || '#0d1016',
    bgAlpha: opts.bgAlpha ?? 1,
    envPreset: opts.envPreset || 'forge',
    envIntensity: opts.envIntensity ?? 1.0,
    motionBlur: opts.motionBlur || {
      enabled: true,
      shutterAngle: 180,
      shutterPhase: -90,
      samples: 7,
    },
    layers: [],
    nodeGraph: {
      nodes: [],
      edges: [],
    },
  };
  return comp;
}

export function createEmptyProject(name = '未命名工程') {
  const comp = createEmptyComp('合成 1', { width: 1920, height: 1080, fps: 30, duration: 10 });
  return {
    version: PROJECT_SCHEMA_VERSION,
    name,
    activeCompId: comp.id,
    comps: [comp],
    nodeGroups: [],
  };
}
