/* 工程模型：工程/合成/图层、属性与关键帧、表达式求值、变换与父级、撤销重做、序列化 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, P = AE.Path, E = AE.Expr;
  const M = (AE.Model = {});

  /* ---------------- 属性 ---------------- */
  function guessType(v) {
    if (typeof v === 'number') return 'num';
    if (typeof v === 'string') return 'str';
    if (typeof v === 'boolean') return 'bool';
    if (Array.isArray(v)) return v.length === 2 ? 'vec2' : v.length === 3 ? 'vec3' : 'color';
    if (v && typeof v === 'object' && v.pts) return 'path';
    return 'num';
  }
  M.P = (v, type) => ({ v, keys: null, expr: '', exprOn: false, type: type || guessType(v) });
  M.isProp = (o) => !!o && typeof o === 'object' && 'v' in o && 'type' in o;
  const p = M.P;
  M.cloneProp = (pr) => ({ v: U.clone(pr.v), keys: pr.keys ? pr.keys.map((k) => U.clone(k)) : null, expr: pr.expr, exprOn: !!pr.exprOn, type: pr.type, spatial: !!pr.spatial });
  M.getProp = (L, path) => {
    let o = L;
    const segs = path.split('.');
    for (let i = 0; i < segs.length; i++) {
      if (o === null || o === undefined) return null;
      o = Array.isArray(o) ? o[+segs[i]] : o[segs[i]];
    }
    return M.isProp(o) ? o : null;
  };
  M.setPropPath = (L, path, value) => {
    const segs = path.split('.');
    let o = L;
    for (let i = 0; i < segs.length - 1; i++) o = Array.isArray(o) ? o[+segs[i]] : o[segs[i]];
    const last = segs[segs.length - 1];
    if (Array.isArray(o)) o[+last] = value; else o[last] = value;
  };

  /* ---------------- 标识与工程 ---------------- */
  let proj = null, stamp = 0;
  const cache = new Map(), lutMap = new WeakMap(), stampMap = new WeakMap();
  const errors = (M.errors = new Map());
  M.project = () => proj;
  M.stamp = () => stamp;
  M.invalidate = () => { stamp++; cache.clear(); errors.clear(); };
  M.newId = (prefix) => { proj._idc = (proj._idc || 0) + 1; return prefix + proj._idc; };

  M.newProject = () => {
    proj = { name: '未命名工程', version: 1, _idc: 0, comps: [], fields: [], activeComp: null };
    M.invalidate();
    return proj;
  };
  M.newComp = (o) => {
    o = o || {};
    const c = {
      id: M.newId('C'), name: o.name || '合成 ' + (proj.comps.length + 1),
      width: o.width || 1920, height: o.height || 1080, fps: o.fps || 30, duration: o.duration || 15,
      workStart: 0, workEnd: o.duration || 15, bg: [0, 0, 0, 1],
      motionBlur: { enabled: false, angle: 180, phase: -90, samples: 12 },
      env: { intensity: 1, rotation: 0 },
      layers: [], markers: [],
    };
    proj.comps.push(c);
    if (!proj.activeComp) proj.activeComp = c.id;
    M.invalidate();
    return c;
  };
  M.comp = (id) => proj.comps.find((c) => c.id === (id || proj.activeComp)) || proj.comps[0];
  M.activeComp = () => M.comp(proj.activeComp);
  let layerComp = null, layerCompStamp = -1;
  M.compOf = (L) => {
    if (layerCompStamp !== stamp) { layerComp = new Map(); for (const c of proj.comps) for (const l of c.layers) layerComp.set(l.id, c); layerCompStamp = stamp; }
    return layerComp.get(L.id);
  };
  M.findLayer = (comp, id) => (id ? comp.layers.find((l) => l.id === id) : null);
  M.layerById = (id) => { for (const c of proj.comps) { const l = c.layers.find((x) => x.id === id); if (l) return l; } return null; };

  const TYPE_NAMES = { shape: '形状', text: '文字', null: '空对象', adjust: '调整', precomp: '预合成', camera: '摄像机', light: '灯光', geo: '三维几何', particle: '粒子', sound: '音色' };
  M.TYPE_NAMES = TYPE_NAMES;
  M.newShapeItem = (kind, o) => {
    o = o || {};
    const it = { kind, id: M.newId('S'), name: o.name || ({ path: '路径', fill: '填充', stroke: '描边', trim: '修剪路径', repeater: '重复器', boolean: '布尔运算', transform: '变换' })[kind] };
    if (kind === 'path') {
      it.type = o.type || 'rect';
      if (it.type === 'rect') { it.center = p(o.center || [0, 0], 'vec2'); it.size = p(o.size || [200, 200], 'vec2'); it.round = p(o.round || 0, 'num'); }
      else if (it.type === 'ellipse') { it.center = p(o.center || [0, 0], 'vec2'); it.size = p(o.size || [200, 200], 'vec2'); }
      else if (it.type === 'bezier') { it.path = p(o.path || P.rect(0, 0, 200, 200, 0), 'path'); }
      else if (it.type === 'textOutline') { it.layerId = o.layerId || null; it.text = o.text || '字'; it.fontSize = p(o.fontSize || 200, 'num'); it.align = 'center'; it.followAnimators = false; }
    } else if (kind === 'fill') { it.color = p(o.color || [1, 1, 1, 1], 'color'); it.opacity = p(o.opacity === undefined ? 100 : o.opacity, 'num'); it.rule = o.rule || 'nonzero'; }
    else if (kind === 'stroke') { it.color = p(o.color || [1, 1, 1, 1], 'color'); it.opacity = p(o.opacity === undefined ? 100 : o.opacity, 'num'); it.width = p(o.width || 4, 'num'); it.cap = o.cap || 'round'; it.join = o.join || 'round'; }
    else if (kind === 'trim') { it.start = p(0, 'num'); it.end = p(100, 'num'); it.offset = p(0, 'num'); it.stagger = p(0, 'num'); }
    else if (kind === 'repeater') { it.copies = p(3, 'int'); it.anchor = p([0, 0], 'vec2'); it.position = p([60, 0], 'vec2'); it.scale = p([100, 100], 'vec2'); it.rotation = p(0, 'num'); }
    else if (kind === 'boolean') { it.op = o.op || 'union'; }
    else if (kind === 'transform') { it.anchor = p([0, 0], 'vec2'); it.position = p([0, 0], 'vec2'); it.scale = p([100, 100], 'vec2'); it.rotation = p(0, 'num'); }
    return it;
  };
  M.newAnimator = (o) => {
    o = o || {};
    return { id: M.newId('A'), name: o.name || '动画器', unit: o.unit || 'char', start: p(0, 'num'), end: p(o.end === undefined ? 100 : o.end, 'num'), offset: p(0, 'num'), softness: p(0, 'num'), shape: o.shape || 'square', ease: o.ease || 'linear', position: p([0, 0], 'vec2'), rotation: p(0, 'num'), scale: p([100, 100], 'vec2'), opacity: p(100, 'num') };
  };
  M.newPin = (rest, radius) => ({ id: M.newId('PIN'), name: '图钉', rest: rest.slice(), position: p(rest.slice(), 'vec3'), rotation: p([0, 0, 0], 'vec3'), scale: p([100, 100, 100], 'vec3'), radius: p(radius || 300, 'num') });
  M.newDeform = (type, o) => {
    o = o || {};
    const d = { id: M.newId('D'), type, name: { bend: '弯曲', twist: '扭转', field: '场变形', noise: '噪波位移' }[type], enabled: true };
    if (type === 'bend') { d.angle = p(o.angle || 0, 'num'); d.axis = o.axis || 'x'; }
    else if (type === 'twist') { d.angle = p(o.angle || 0, 'num'); d.axis = o.axis || 'z'; }
    else if (type === 'field') { d.fieldId = o.fieldId || null; d.strength = p(o.strength === undefined ? 1 : o.strength, 'num'); }
    else if (type === 'noise') { d.scale = p(o.scale || 0.01, 'num'); d.strength = p(o.strength || 10, 'num'); d.speed = p(o.speed || 0.5, 'num'); d.seed = o.seed || 1; }
    return d;
  };
  M.newField = (type, o) => {
    o = o || {};
    return {
      id: M.newId('F'), name: o.name || { falloff: '距离衰减场', noise: '噪声场', vortex: '旋涡场' }[type], type,
      compId: o.compId || (M.activeComp() ? M.activeComp().id : null), // 表达式引用图层时所在的合成
      position: p(o.position || [960, 540, 0], 'vec3'), radius: p(o.radius || 400, 'num'), strength: p(o.strength === undefined ? 100 : o.strength, 'num'),
      falloff: p(o.falloff === undefined ? 2 : o.falloff, 'num'), direction: p(o.direction || [0, 0, 0], 'vec3'),
      noiseScale: p(o.noiseScale || 0.004, 'num'), noiseSpeed: p(o.noiseSpeed === undefined ? 0.6 : o.noiseSpeed, 'num'), seed: o.seed || 1,
      axis: p(o.axis || [0, 0, 1], 'vec3'), visible: true,
    };
  };
  M.EFFECTS = {
    slider: { name: '滑块控制', params: { value: p(0, 'num') } },
    gaussianBlur: { name: '高斯模糊', params: { radius: p(12, 'num') } },
    glow: { name: '发光', params: { threshold: p(1, 'num'), radius: p(24, 'num'), intensity: p(1.2, 'num'), color: p([1, 1, 1, 1], 'color') } },
    dropShadow: { name: '投影', params: { color: p([0, 0, 0, 1], 'color'), opacity: p(60, 'num'), angle: p(135, 'num'), distance: p(14, 'num'), softness: p(10, 'num') } },
    hsl: { name: '色相/饱和度/亮度', params: { hue: p(0, 'num'), saturation: p(0, 'num'), lightness: p(0, 'num') } },
    tint: { name: '色调', params: { black: p([0, 0, 0, 1], 'color'), white: p([1, 1, 1, 1], 'color'), amount: p(100, 'num') } },
    exposure: { name: '曝光度', params: { exposure: p(0, 'num'), offset: p(0, 'num'), gamma: p(1, 'num') } },
    vignette: { name: '暗角', params: { amount: p(60, 'num'), radius: p(70, 'num'), softness: p(60, 'num') } },
    grain: { name: '颗粒', params: { amount: p(12, 'num'), size: p(1.5, 'num'), seed: p(1, 'num') } },
    colorBalance: { name: '色彩平衡', params: { shadows: p([0, 0, 0, 1], 'color'), midtones: p([0, 0, 0, 1], 'color'), highlights: p([0, 0, 0, 1], 'color') } },
  };
  M.newEffect = (type, o) => {
    o = o || {};
    const def = M.EFFECTS[type], params = {};
    for (const k in def.params) params[k] = M.cloneProp(def.params[k]);
    if (o.params) for (const k in o.params) if (params[k]) params[k].v = U.clone(o.params[k]);
    return { id: M.newId('FX'), type, name: def.name, enabled: true, params };
  };
  M.newMask = (shape, o) => {
    o = o || {};
    const m = { id: M.newId('MK'), name: o.name || '蒙版', shape: shape || 'rect', center: p(o.center || [0, 0], 'vec2'), size: p(o.size || [400, 300], 'vec2'), round: p(o.round || 0, 'num'), path: p(o.path || P.rect(0, 0, 400, 300, 0), 'path'), mode: o.mode || 'add', inverted: !!o.inverted, feather: p(o.feather || 0, 'num'), opacity: p(100, 'num'), visible: true };
    return m;
  };
  M.newEmitter = (o) => {
    o = o || {};
    return {
      id: M.newId('EM'), name: o.name || '发射器', enabled: true,
      source: { type: o.sourceType || 'point', layerId: o.layerId || null },
      position: p(o.position || [0, 0, 0], 'vec3'), rate: p(o.rate === undefined ? 0 : o.rate, 'num'), bursts: o.bursts || [],
      lifetime: p(o.lifetime || 1.2, 'num'), lifeRandom: p(o.lifeRandom === undefined ? 0.4 : o.lifeRandom, 'num'),
      speed: p(o.speed || 300, 'num'), speedRandom: p(o.speedRandom === undefined ? 0.5 : o.speedRandom, 'num'), spread: p(o.spread === undefined ? 45 : o.spread, 'num'),
      direction: p(o.direction || [0, -1, 0], 'vec3'), useNormal: o.useNormal !== undefined ? o.useNormal : true, inherit: p(o.inherit === undefined ? 0.2 : o.inherit, 'num'),
      drag: p(o.drag === undefined ? 0.6 : o.drag, 'num'), gravity: p(o.gravity === undefined ? 1 : o.gravity, 'num'), seed: o.seed || 1,
      size: p(o.size || [5, 1], 'vec2'), color: p(o.color || [1, 0.8, 0.4, 1], 'color'), color2: p(o.color2 || [1, 0.25, 0.05, 1], 'color'), opacity: p(o.opacity || [100, 0], 'vec2'),
      collide: !!o.collide, bounce: p(o.bounce === undefined ? 0.45 : o.bounce, 'num'), friction: p(o.friction === undefined ? 0.25 : o.friction, 'num'),
      onHit: { color: o.hitColor !== undefined ? o.hitColor : true, life: p(o.hitLife === undefined ? 0.7 : o.hitLife, 'num'), secondary: o.secondary || 0, secSpeed: p(o.secSpeed || 160, 'num'), secLife: p(o.secLife || 0.35, 'num') },
    };
  };
  M.newForce = (type, o) => {
    o = o || {};
    const f = { id: M.newId('FO'), type, name: { gravity: '重力', directional: '方向力', attract: '吸引', repel: '排斥', field: '空间场' }[type], enabled: true, strength: p(o.strength === undefined ? 100 : o.strength, 'num') };
    if (type === 'directional') f.direction = p(o.direction || [0, 1, 0], 'vec3');
    if (type === 'attract' || type === 'repel') { f.position = p(o.position || [960, 540, 0], 'vec3'); f.radius = p(o.radius || 800, 'num'); }
    if (type === 'field') f.fieldId = o.fieldId || null;
    return f;
  };
  M.newVoice = (o) => {
    o = o || {};
    return {
      id: M.newId('V'), name: o.name || '音色', wave: o.wave || 'sine', gain: p(o.gain === undefined ? 50 : o.gain, 'num'), pan: p(0, 'num'), pitch: p(o.pitch || 0, 'num'),
      attack: p(o.attack === undefined ? 0.005 : o.attack, 'num'), decay: p(o.decay === undefined ? 0.3 : o.decay, 'num'), sustain: p(o.sustain === undefined ? 0.4 : o.sustain, 'num'), release: p(o.release === undefined ? 0.4 : o.release, 'num'),
      cutoff: p(o.cutoff || 6000, 'num'), fm: p(o.fm || 0, 'num'), fmRatio: p(o.fmRatio || 1.41, 'num'), noise: p(o.noise || 0, 'num'), events: o.events || [],
    };
  };
  M.newLayer = (type, comp, o) => {
    o = o || {};
    comp = comp || M.activeComp();
    const L = {
      id: M.newId('L'), name: o.name || TYPE_NAMES[type] + ' ' + (comp.layers.filter((l) => l.type === type).length + 1), type,
      visible: true, locked: false, in: o.in || 0, out: o.out || comp.duration, startTime: 0,
      is3D: !!o.is3D, motionBlur: false, blend: 'normal', parent: null, matte: { type: 'none' }, expanded: false,
      transform: {
        anchor: p([0, 0, 0], 'vec3'), position: p(o.position || [comp.width / 2, comp.height / 2, 0], 'vec3'), scale: p([100, 100, 100], 'vec3'),
        rotation: p(0, 'num'), rotX: p(0, 'num'), rotY: p(0, 'num'), opacity: p(100, 'num'),
      },
      masks: [], effects: [],
    };
    if (type === 'shape') {
      const rect = M.newShapeItem('path', { type: o.shapeType || 'rect', center: [0, 0], size: o.size || [300, 300] });
      L.shape = { contents: [rect, M.newShapeItem('fill', { color: o.color || [0.9, 0.5, 0.2, 1] })] };
    } else if (type === 'text') {
      L.text = { value: o.text || '文字', fontSize: p(o.fontSize || 160, 'num'), leading: p(1.15, 'num'), tracking: p(0, 'num'), align: o.align || 'left', valign: o.valign || 'top', fill: p(o.color || [1, 1, 1, 1], 'color'), fillOpacity: p(100, 'num'), stroke: { enabled: false, color: p([1, 1, 1, 1], 'color'), width: p(3, 'num'), opacity: p(100, 'num') }, animators: [] };
    } else if (type === 'geo') {
      L.is3D = true;
      L.geo = {
        source: o.source || { type: 'path', path: p(P.rect(0, 0, 300, 300, 0), 'path') },
        extrude: { depth: p(o.depth === undefined ? 80 : o.depth, 'num'), bevel: p(o.bevel === undefined ? 6 : o.bevel, 'num'), bevelSegs: 3, depthSegs: 4 },
        material: { color: p(o.color || [0.75, 0.76, 0.78, 1], 'color'), metallic: p(o.metallic === undefined ? 1 : o.metallic, 'num'), roughness: p(o.roughness === undefined ? 0.4 : o.roughness, 'num'), emissive: p(o.emissive || [0, 0, 0, 1], 'color'), emissiveIntensity: p(1, 'num'), opacity: p(100, 'num'), detail: p(0, 'num') },
        castShadow: true, receiveShadow: true, collider: false, subdivide: p(0, 'num'), tubeRadius: p(6, 'num'),
        deform: { pins: [], stack: [] }, nodes: null,
      };
      if (L.geo.source.type === 'path') { if (!M.isProp(L.geo.source.path)) L.geo.source.path = p(L.geo.source.path || P.rect(0, 0, 300, 300, 0), 'path'); L.geo.source.path.spatial = false; }
      if (L.geo.source.type === 'primitive') { const q = L.geo.source; q.size = M.isProp(q.size) ? q.size : p(q.size || [100, 100, 100], 'vec3'); q.radius = M.isProp(q.radius) ? q.radius : p(q.radius === undefined ? 50 : q.radius, 'num'); q.radius2 = M.isProp(q.radius2) ? q.radius2 : p(q.radius2 === undefined ? 50 : q.radius2, 'num'); }
    } else if (type === 'particle') {
      L.is3D = true; // 粒子始终在三维空间里发射
      L.particle = { emitters: [M.newEmitter(o.emitter || {})], forces: [M.newForce('gravity', { strength: 100 })], render: { type: o.renderType || 'spark', additive: true, stretch: p(1, 'num'), gain: p(1, 'num'), trail: { enabled: !!o.trail, length: p(0.25, 'num'), width: p(3, 'num'), fade: p(100, 'num') } }, maxParticles: 6000 };
    } else if (type === 'sound') {
      L.sound = { voices: [M.newVoice(o.voice || {})], master: p(80, 'num') };
    } else if (type === 'camera') {
      L.is3D = true;
      L.camera = { fov: p(o.fov || 50, 'num'), focus: p(o.focus || 1500, 'num'), aperture: p(o.aperture || 0, 'num'), poi: p(o.poi || [comp.width / 2, comp.height / 2, 0], 'vec3') };
    } else if (type === 'light') {
      L.is3D = true;
      L.light = { kind: o.kind || 'directional', color: p(o.color || [1, 1, 1, 1], 'color'), intensity: p(o.intensity === undefined ? 100 : o.intensity, 'num'), falloff: p(o.falloff || 3000, 'num'), castShadow: !!o.castShadow, shadowSoft: p(2, 'num'), poi: p(o.poi || [comp.width / 2, comp.height / 2, 0], 'vec3') };
    } else if (type === 'precomp') {
      L.precomp = { compId: o.compId || null, timeRemap: p(0, 'num') };
      L.timeRemapOn = false;
    }
    if (o.name) L.name = o.name;
    comp.layers.unshift(L);
    M.invalidate();
    return L;
  };

  /* ---------------- 关键帧 ---------------- */
  M.newKey = (t, v, o) => Object.assign({ t, v: U.clone(v), ti: 'linear', to: 'linear', ii: 1 / 3, io: 1 / 3, si: null, so: null, sp: 'linear', hin: null, hout: null }, o || {});
  M.sortKeys = (pr) => { if (pr.keys) pr.keys.sort((a, b) => a.t - b.t); };
  M.keyIndexAt = (pr, t, eps) => {
    if (!pr.keys) return -1;
    const e = eps === undefined ? 1e-4 : eps;
    for (let i = 0; i < pr.keys.length; i++) if (Math.abs(pr.keys[i].t - t) <= e) return i;
    return -1;
  };
  M.setKey = (pr, t, v) => {
    if (!pr.keys) pr.keys = [];
    const i = M.keyIndexAt(pr, t);
    if (i >= 0) { pr.keys[i].v = U.clone(v); return i; }
    const k = M.newKey(t, v);
    if (pr.spatial) { const prev = pr.keys.filter((q) => q.t < t).pop(); k.sp = prev && prev.sp !== 'point' ? prev.sp : 'linear'; }
    pr.keys.push(k);
    M.sortKeys(pr);
    return pr.keys.indexOf(k);
  };
  M.removeKeyAt = (pr, t) => { const i = M.keyIndexAt(pr, t); if (i >= 0) pr.keys.splice(i, 1); return i >= 0; };
  M.enableAnim = (pr, on, t) => {
    if (on) { if (!pr.keys) pr.keys = [M.newKey(t, pr.v)]; }
    else { if (pr.keys && pr.keys.length) pr.v = U.clone(keyValue(pr, t)); pr.keys = null; }
  };
  const comp = (v, c) => (typeof v === 'number' ? v : v[c]);
  function speedY(keys, i, out, dt, dv, c) {
    const k = keys[i], sp = out ? k.so : k.si;
    if (typeof sp === 'number') return dv > 1e-9 ? U.clamp((sp * dt) / dv, 0, 1) : 0;
    const n = keys.length;
    if (out ? i === 0 : i === n - 1) return 0;
    const a = keys[i - 1], b = keys[i + 1];
    const d0 = comp(k.v, c) - comp(a.v, c), d1 = comp(b.v, c) - comp(k.v, c);
    if (d0 * d1 <= 0) return 0;
    if (dv <= 1e-9) return 0;
    return U.clamp(((comp(b.v, c) - comp(a.v, c)) / (b.t - a.t)) * dt / dv, 0, 1);
  }
  // 时间缓动：返回 0..1 的进度
  function ease(keys, i, u, dv, c) {
    const k0 = keys[i], k1 = keys[i + 1];
    if (k0.to === 'hold') return 0;
    const l0 = k0.to === 'linear', l1 = k1.ti === 'linear';
    if (l0 && l1) return u;
    const dt = k1.t - k0.t;
    const x1 = l0 ? 0 : U.clamp(k0.io, 0.001, 0.999), x2 = l1 ? 1 : 1 - U.clamp(k1.ii, 0.001, 0.999);
    const y1 = l0 ? 0 : speedY(keys, i, true, dt, dv, c), y2 = l1 ? 1 : 1 - speedY(keys, i + 1, false, dt, dv, c);
    return U.bezierEase(x1, y1, x2, y2, u);
  }
  M.ease = ease;
  /* 空间插值：自动/用户手柄 */
  function spatialHandles(pr) {
    const st = stampMap.get(pr);
    if (st === stamp && pr._h) return pr._h;
    const ks = pr.keys, n = ks.length, h = new Array(n);
    for (let i = 0; i < n; i++) {
      const k = ks[i], dim = k.v.length;
      if (k.sp === 'linear') { h[i] = null; continue; }
      if (k.hin && k.hout) { h[i] = { hin: k.hin, hout: k.hout }; continue; }
      const a = ks[Math.max(0, i - 1)].v, b = ks[Math.min(n - 1, i + 1)].v, pv = k.v;
      const first = i === 0, last = i === n - 1;
      const out = [], inn = [];
      for (let c = 0; c < dim; c++) {
        let tx, ty;
        if (first) { tx = (b[c] - pv[c]) / 3; ty = (b[c] - pv[c]) / 3; }
        else if (last) { tx = (pv[c] - a[c]) / 3; ty = (pv[c] - a[c]) / 3; }
        else { tx = (b[c] - a[c]) / 6; ty = (b[c] - a[c]) / 6; }
        out.push(pv[c] + tx); inn.push(pv[c] - ty);
      }
      h[i] = { hin: inn, hout: out };
    }
    Object.defineProperty(pr, '_h', { value: h, enumerable: false, configurable: true, writable: true });
    stampMap.set(pr, stamp);
    return h;
  }
  M.spatialHandles = spatialHandles;
  function spatialLUT(pr, i) {
    const k0 = pr.keys[i], k1 = pr.keys[i + 1];
    let lut = lutMap.get(k0);
    const h = spatialHandles(pr);
    const sig = [k0.v, k0.hout, k1.v, k1.hin, k1.t].map((x) => (x === null ? '' : Array.isArray(x) ? x.join(',') : x)).join('|');
    if (lut && lut.sig === sig && lut.stamp === stamp) return lut;
    const P0 = k0.v, P1 = h[i] ? h[i].hout : null, P2 = h[i + 1] ? h[i + 1].hin : null, P3 = k1.v;
    if (!P1 || !P2) { lut = { sig, stamp, linear: true, len: Math.hypot(P3[0] - P0[0], P3[1] - P0[1], (P3[2] || 0) - (P0[2] || 0)) }; lutMap.set(k0, lut); return lut; }
    const N = 32, pts = new Float64Array((N + 1) * P0.length), cum = new Float64Array(N + 1);
    for (let s = 0; s <= N; s++) {
      const t = s / N, mt = 1 - t, a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
      for (let q = 0; q < P0.length; q++) pts[s * P0.length + q] = a * P0[q] + b * P1[q] + c * P2[q] + d * P3[q];
      if (s > 0) {
        let dd = 0;
        for (let q = 0; q < P0.length; q++) { const df = pts[s * P0.length + q] - pts[(s - 1) * P0.length + q]; dd += df * df; }
        cum[s] = cum[s - 1] + Math.sqrt(dd);
      }
    }
    lut = { sig, stamp, linear: false, pts, cum, len: cum[N], dim: P0.length, N };
    lutMap.set(k0, lut);
    return lut;
  }
  function spatialPoint(lut, f, out) {
    const L = lut.len, dim = lut.dim, target = U.clamp(f, 0, 1) * L;
    let lo = 0, hi = lut.N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lut.cum[m] <= target) lo = m; else hi = m; }
    const seg = lut.cum[lo + 1] - lut.cum[lo], t = seg > 0 ? (target - lut.cum[lo]) / seg : 0;
    for (let q = 0; q < dim; q++) out[q] = lut.pts[lo * dim + q] + (lut.pts[(lo + 1) * dim + q] - lut.pts[lo * dim + q]) * t;
    return out;
  }
  M.spatialPoint = spatialPoint;
  M.spatialLUT = spatialLUT;
  // 关键帧值（不含表达式）
  function keyValue(pr, t) {
    const ks = pr.keys;
    if (!ks || !ks.length) return pr.v;
    const n = ks.length;
    if (t <= ks[0].t) return ks[0].v;
    if (t >= ks[n - 1].t) return ks[n - 1].v;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ks[m].t <= t) lo = m; else hi = m; }
    const k0 = ks[lo], k1 = ks[hi];
    if (pr.type === 'str' || pr.type === 'bool') return k0.v;
    const u = (t - k0.t) / (k1.t - k0.t || 1e-9);
    if (pr.spatial && k0.sp !== 'linear' && k1.sp !== 'linear' && k0.to !== 'hold') {
      const lut = spatialLUT(pr, lo), out = new Array(k0.v.length);
      if (lut.linear) { const f = ease(ks, lo, u, lut.len, 0); for (let c = 0; c < out.length; c++) out[c] = k0.v[c] + (k1.v[c] - k0.v[c]) * f; return out; }
      return spatialPoint(lut, ease(ks, lo, u, lut.len, 0), out);
    }
    if (pr.type === 'path') return P.morph(k0.v, k1.v, ease(ks, lo, u, 1, 0));
    if (typeof k0.v === 'number') return k0.v + (k1.v - k0.v) * ease(ks, lo, u, Math.abs(k1.v - k0.v), 0);
    const out = new Array(k0.v.length);
    for (let c = 0; c < out.length; c++) out[c] = k0.v[c] + (k1.v[c] - k0.v[c]) * ease(ks, lo, u, Math.abs(k1.v[c] - k0.v[c]), c);
    return out;
  }
  M.keyValue = keyValue;

  /* ---------------- 表达式求值 ---------------- */
  const ALIAS = { position: 'transform.position', scale: 'transform.scale', rotation: 'transform.rotation', opacity: 'transform.opacity', anchorpoint: 'transform.anchor', xrotation: 'transform.rotX', yrotation: 'transform.rotY', 'transform.anchorpoint': 'transform.anchor', 'transform.xrotation': 'transform.rotX', 'transform.yrotation': 'transform.rotY', transform: 'transform' };
  const normPath = (s) => {
    const l = String(s).toLowerCase();
    if (ALIAS[l]) return ALIAS[l];
    const parts = l.split('.');
    if (parts.length === 2 && parts[0] === 'transform') return ALIAS[l] || l;
    return l;
  };
  M.normPath = normPath;
  function propRef(L, path, t, stack) {
    const ref = new E.PropRef((tt) => M.evalProp(L, path, tt === null ? t : tt, stack), path);
    ref._info = () => { const pr = M.getProp(L, path); return { numKeys: pr && pr.keys ? pr.keys.length : 0, keys: (pr && pr.keys) || [], valueAt: (tt) => (pr ? keyValue(pr, tt) : 0) }; };
    ref._member = (name) => {
      if (name === 'value') return ref.value;
      if (name === 'valueAtTime') return (tt) => ref.valueAtTime(tt);
      if (name === 'key') return (i) => ref.key(i);
      if (name === 'velocity') return (tt) => ref.velocity(tt);
      if (name === 'numKeys') return ref.numKeys;
      if (name === 'name') return ref.name;
      if (name === 'x' || name === 'y' || name === 'z') { const v = ref.value; return typeof v === 'number' ? v : v[name === 'x' ? 0 : name === 'y' ? 1 : 2]; }
      if (name === 'property') return (n) => propRef(L, path + '.' + normPath(n), t, stack);
      throw new Error('属性没有成员 "' + name + '"');
    };
    return ref;
  }
  function effectProxy(L, name, t, stack) {
    const idx = L.effects.findIndex((f) => f.name === name || f.id === name);
    if (idx < 0) throw new Error('图层 "' + L.name + '" 没有效果 "' + name + '"');
    const fx = L.effects[idx], keys = Object.keys(fx.params);
    return {
      name: fx.name, index: idx + 1,
      _call: (args) => {
        const a = args[0];
        let key;
        if (typeof a === 'number') key = keys[Math.round(a) - 1]; else key = keys.find((k) => k === a || fx.params[k].label === a);
        if (!key) throw new Error('效果 "' + fx.name + '" 没有第 ' + a + ' 个参数');
        return propRef(L, 'effects.' + idx + '.params.' + key, t, stack);
      },
      _member: (n) => { const k = keys.find((x) => x === n); if (k) return propRef(L, 'effects.' + idx + '.params.' + k, t, stack); throw new Error('效果没有参数 "' + n + '"'); },
    };
  }
  function layerProxy(L, C, t, stack) {
    const R = (path) => propRef(L, path, t, stack);
    const tr = () => ({ position: R('transform.position'), scale: R('transform.scale'), rotation: R('transform.rotation'), opacity: R('transform.opacity'), anchorPoint: R('transform.anchor'), xRotation: R('transform.rotX'), yRotation: R('transform.rotY') });
    const base = {
      name: L.name, index: C.layers.indexOf(L) + 1, id: L.id, time: t, inPoint: L.in, outPoint: L.out, startTime: L.startTime, hasParent: !!L.parent, width: C.width, height: C.height,
      effect: (name) => effectProxy(L, name, t, stack),
      property: (path) => R(normPath(path)),
      _call: (args) => R(normPath(args[0])),
      _member: (n) => {
        const l = n.toLowerCase();
        if (l === 'transform') return tr();
        if (ALIAS[l]) return R(ALIAS[l]);
        if (l === 'parent') { const pl = M.findLayer(C, L.parent); return pl ? layerProxy(pl, C, t, stack) : null; }
        if (l === 'cameraoption' && L.camera) return { focusDistance: R('camera.focus'), aperture: R('camera.aperture'), angleOfView: R('camera.fov'), pointOfInterest: R('camera.poi') };
        if (l === 'lightoption' && L.light) return { intensity: R('light.intensity'), color: R('light.color') };
        if (l === 'materialoption' && L.geo) return { diffuse: R('geo.material.color'), metal: R('geo.material.metallic'), roughness: R('geo.material.roughness'), emission: R('geo.material.emissive') };
        if (l === 'mask') return (name) => { const i = L.masks.findIndex((m) => m.name === name || m.id === name); if (i < 0) throw new Error('没有蒙版 "' + name + '"'); return { path: R('masks.' + i + '.path'), feather: R('masks.' + i + '.feather'), opacity: R('masks.' + i + '.opacity') }; };
        if (l === 'content') return (name) => { const i = L.shape ? L.shape.contents.findIndex((c) => c.name === name || c.id === name) : -1; if (i < 0) throw new Error('没有内容 "' + name + '"'); return { _call: (a) => R('shape.contents.' + i + '.' + normPath(a[0])), _member: (k) => R('shape.contents.' + i + '.' + k) }; };
        if (l === 'text' && L.text) return { sourceText: L.text.value };
        if (l === 'geometry' && L.geo) { const b = M.extrudePath(L); return { extrudeDepth: R(b + 'depth'), bevel: R(b + 'bevel') }; }
        throw new Error('图层没有成员 "' + n + '"');
      },
    };
    return base;
  }
  function compProxy(C, t, stack) {
    return {
      name: C.name, width: C.width, height: C.height, duration: C.duration, frameRate: C.fps, time: t, numLayers: C.layers.length,
      layer: (a) => {
        const L = typeof a === 'number' ? C.layers[Math.round(a) - 1] : C.layers.find((l) => l.name === a || l.id === a);
        if (!L) throw new Error('合成 "' + C.name + '" 中找不到图层 ' + a);
        return layerProxy(L, C, t, stack);
      },
      _call: (args) => { const c = proj.comps.find((x) => x.name === args[0] || x.id === args[0]); if (!c) throw new Error('找不到合成 "' + args[0] + '"'); return compProxy(c, t, stack); },
    };
  }
  M.compProxy = compProxy; M.layerProxy = layerProxy;
  // 挤出参数的属性路径：节点驱动的几何图层指向挤出节点的参数
  M.extrudePath = (L) => {
    if (L.geo && L.geo.source && L.geo.source.type === 'nodes' && L.nodes) {
      const i = L.nodes.nodes.findIndex((n) => n.type === 'extrude');
      if (i >= 0) return 'nodes.nodes.' + i + '.params.';
    }
    return 'geo.extrude.';
  };
  // 深层扫描：对象里是否没有任何带关键帧/表达式的属性（不含变换与父级）
  const staticCache = new WeakMap();
  M.isStatic = (o) => {
    if (M.isProp(o)) return !o.keys && !o.exprOn;
    if (!o || typeof o !== 'object') return true;
    const c = staticCache.get(o);
    if (c && c.s === stamp) return c.v;
    let v = true;
    if (Array.isArray(o)) { for (const x of o) if (!M.isStatic(x)) { v = false; break; } }
    else for (const k in o) { if (k === 'transform' || k === 'parent' || k === 'nodes' || k === 'matte') continue; if (!M.isStatic(o[k])) { v = false; break; } }
    staticCache.set(o, { s: stamp, v });
    return v;
  };
  const addScaled = (a, b, k) => (typeof a === 'number' ? a + (a - b) * k : a.map((x, i) => x + (x - b[i]) * k));
  function makeEnv(L, C, path, pr, t, value, stack) {
    let seed = 7;
    for (let i = 0; i < path.length; i++) seed = (Math.imul(seed, 31) + path.charCodeAt(i)) | 0;
    seed = (seed + (L.id.charCodeAt(1) || 0) * 131) | 0;
    const env = {
      time: t, value, index: C.layers.indexOf(L) + 1, prop: pr, seed,
      thisLayer: layerProxy(L, C, t, stack), thisComp: compProxy(C, t, stack),
      thisProperty: propRef(L, path, t, stack),
      vars: {}, funcs: {},
    };
    const F = env.funcs;
    F.wiggle = (freq, amp, oct, mult, tt) => {
      tt = tt === undefined ? t : tt; oct = oct || 1; mult = mult === undefined ? 0.5 : mult;
      const one = (i) => { let n = 0, a = 1, f = freq, tot = 0; for (let o = 0; o < oct; o++) { n += a * U.noise1(tt * f + o * 19.19 + i * 37.7, seed + o * 7 + i * 101); tot += a; a *= mult; f *= 2; } return (amp * n) / tot; };
      return Array.isArray(value) ? value.map((_, i) => one(i)) : one(0);
    };
    const loopTime = (type, n, isOut) => {
      const ks = pr.keys;
      if (!ks || ks.length < 2) return null;
      let i0 = 0, i1 = ks.length - 1;
      if (n > 0) { if (isOut) i0 = Math.max(0, i1 - Math.round(n)); else i1 = Math.min(i1, i0 + Math.round(n)); }
      const t0 = ks[i0].t, t1 = ks[i1].t, span = t1 - t0;
      if (span <= 0) return null;
      if (isOut && t <= t1) return t;
      if (!isOut && t >= t0) return t;
      if (type === 'pingpong') { let d = (t - t0) % (2 * span); if (d < 0) d += 2 * span; return t0 + (d <= span ? d : 2 * span - d); }
      if (type === 'offset') { const k = Math.floor((t - t0) / span); const v0 = keyValue(pr, t0), v1 = keyValue(pr, t1); return { offset: addScaled(v1, v0, k) }; }
      if (type === 'continue') { const h = 1 / 240, a = keyValue(pr, t1 - h), b = keyValue(pr, t1); const d = t - t1; return { offset: typeof b === 'number' ? b + ((b - a) / h) * d : b.map((x, i) => x + ((x - a[i]) / h) * d) }; }
      let d = (t - t0) % span; if (d < 0) d += span;
      return t0 + d;
    };
    F.loopOut = (type, n) => { const r = loopTime(type || 'cycle', n || 0, true); if (r === null) return value; if (typeof r === 'object') return r.offset; return keyValue(pr, r); };
    F.loopIn = (type, n) => { const r = loopTime(type || 'cycle', n || 0, false); if (r === null) return value; if (typeof r === 'object') return r.offset; return keyValue(pr, r); };
    const ramp = (f) => (tt, a, b, c, d) => {
      if (c === undefined) { if (a === undefined) return tt; let u = (tt - a) / (b - a || 1e-9); u = u < 0 ? 0 : u > 1 ? 1 : u; return f(u); }
      if (Array.isArray(tt)) return tt.map((x, i) => { let u = (x - a) / (b - a || 1e-9); u = u < 0 ? 0 : u > 1 ? 1 : u; const cc = Array.isArray(c) ? c[i] : c, dd = Array.isArray(d) ? d[i] : d; return cc + (dd - cc) * f(u); });
      if (Array.isArray(c) || Array.isArray(d)) { let u = (tt - a) / (b - a || 1e-9); u = u < 0 ? 0 : u > 1 ? 1 : u; const n = Math.max(c.length || 0, d.length || 0), o = []; for (let i = 0; i < n; i++) { const cc = Array.isArray(c) ? c[i] : c, dd = Array.isArray(d) ? d[i] : d; o.push(cc + (dd - cc) * f(u)); } return o; }
      let u = (tt - a) / (b - a || 1e-9); u = u < 0 ? 0 : u > 1 ? 1 : u;
      return c + (d - c) * f(u);
    };
    F.linear = ramp((u) => u);
    F.ease = ramp((u) => u * u * (3 - 2 * u));
    F.easeIn = ramp((u) => u * u);
    F.easeOut = ramp((u) => 1 - (1 - u) * (1 - u));
    F.clamp = (v, lo, hi) => (Array.isArray(v) ? v.map((x) => U.clamp(x, lo, hi)) : U.clamp(v, lo, hi));
    F.smooth = (a, b, x) => U.smoothstep(a, b, x);
    F.valueAtTime = (tt) => keyValue(pr, tt);
    F.property = (name) => propRef(L, normPath(name), t, stack);
    F.effect = (name) => effectProxy(L, name, t, stack);
    F.layer = (a) => env.thisComp.layer(a);
    F.comp = (name) => { const c = proj.comps.find((x) => x.name === name || x.id === name); if (!c) throw new Error('找不到合成 "' + name + '"'); return compProxy(c, t, stack); };
    let rc = 0;
    F.random = () => U.hash2(Math.floor(t * 1e4) + ++rc * 7919, seed);
    F.gaussRandom = () => (F.random() + F.random() + F.random() - 1.5) * 2;
    F.seedRandom = (s) => { env.seed = (seed + Math.round(s * 1000)) | 0; };
    F.noise = (x, y) => (y === undefined ? U.noise1(x, seed) : U.noise3(x, y, t, seed));
    F.degreesToRadians = (d) => (Array.isArray(d) ? d.map((x) => x * U.DEG) : d * U.DEG);
    F.radiansToDegrees = (d) => (Array.isArray(d) ? d.map((x) => x / U.DEG) : d / U.DEG);
    F.length = (v) => (Array.isArray(v) ? Math.hypot.apply(null, v) : Math.abs(v));
    F.dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    F.normalize = (v) => { const l = Math.hypot.apply(null, v) || 1; return v.map((x) => x / l); };
    F.add = (a, b) => (typeof a === 'number' ? a + b : a.map((x, i) => x + b[i]));
    F.sub = (a, b) => (typeof a === 'number' ? a - b : a.map((x, i) => x - b[i]));
    F.mul = (a, b) => (typeof a === 'number' ? a * b : a.map((x, i) => x * b[i]));
    F.div = (a, b) => (typeof a === 'number' ? a / b : a.map((x, i) => x / b[i]));
    F.scale = (v, s) => v.map((x) => x * s);
    F.toFixed = (v, n) => (Array.isArray(v) ? v.map((x) => +x.toFixed(n)) : +v.toFixed(n));
    F.numKeys = () => (pr.keys ? pr.keys.length : 0);
    F.key = (i) => { const k = pr.keys && pr.keys[Math.round(i) - 1]; if (!k) throw new Error('没有第 ' + i + ' 个关键帧'); return keyValue(pr, k.t); };
    F.nearestKey = (tt) => { const ks = pr.keys || []; let b = 0, bd = Infinity; ks.forEach((k, i) => { const d = Math.abs(k.t - tt); if (d < bd) { bd = d; b = i + 1; } }); return b; };
    F.Math = Math;
    return env;
  }
  const tq = (t) => Math.round(t * 1e5);
  // 属性的最终值（含表达式）
  M.evalProp = (L, path, t, stack) => {
    const pr = M.getProp(L, path);
    if (!pr) return undefined;
    let pre = pr._pre;
    if (pre === undefined) { pre = L.id + '|' + path + '|'; Object.defineProperty(pr, '_pre', { value: pre, enumerable: false, configurable: true, writable: true }); }
    const ck = pre + tq(t) + (pr.exprOn && pr.expr ? '|' + pr.expr : '');
    const hit = cache.get(ck);
    if (hit !== undefined) return hit;
    let val = keyValue(pr, t);
    if (pr.exprOn && pr.expr && pr.expr.trim()) {
      const key = L.id + ':' + path;
      stack = stack || [];
      if (stack.indexOf(key) >= 0) {
        const chain = stack.slice(stack.indexOf(key)).concat(key).join(' → ');
        errors.set(key, '循环引用：' + chain);
        return val;
      }
      stack.push(key);
      try {
        const C = M.compOf(L) || (L && L.compId ? M.comp(L.compId) : null) || M.activeComp();
        const env = makeEnv(L, C, path, pr, t, val, stack);
        const r = E.coerce(E.eval(pr.expr, env), pr.type);
        val = r;
      } catch (e) {
        errors.set(key, '表达式错误：' + (e && e.message ? e.message : e));
      }
      stack.pop();
    }
    cache.set(ck, val);
    return val;
  };
  M.v = M.evalProp;
  // 数值数组属性的简写
  M.v2 = (L, path, t) => { const v = M.evalProp(L, path, t); return typeof v === 'number' ? [v, v] : v; };

  /* ---------------- 变换与父级 ---------------- */
  M.layerActive = (L, t) => L.visible && t >= L.in - 1e-9 && t < L.out - 1e-9;
  M.localMatrix = (L, t) => {
    if (L.type === 'camera') {
      const pos = M.evalProp(L, 'transform.position', t), poi = M.evalProp(L, 'camera.poi', t);
      return U.m4.invert(U.m4.lookAt(pos, poi));
    }
    const tr = L.transform;
    const pos = M.evalProp(L, 'transform.position', t), anc = M.evalProp(L, 'transform.anchor', t), sc = M.evalProp(L, 'transform.scale', t);
    const rz = M.evalProp(L, 'transform.rotation', t) * U.DEG;
    const is3 = L.is3D || L.type === 'particle' || L.type === 'geo';
    const rx = is3 ? M.evalProp(L, 'transform.rotX', t) * U.DEG : 0, ry = is3 ? M.evalProp(L, 'transform.rotY', t) * U.DEG : 0;
    const T = U.m4.translate(pos[0], pos[1], is3 ? pos[2] : 0);
    const R = U.m4.mulAll(U.m4.rotZ(rz), U.m4.rotY(ry), U.m4.rotX(rx));
    const S = U.m4.scale(sc[0] / 100, sc[1] / 100, is3 ? sc[2] / 100 : 1);
    const A = U.m4.translate(-anc[0], -anc[1], is3 ? -(anc[2] || 0) : 0);
    return U.m4.mulAll(T, R, S, A);
  };
  M.layerMatrix = (L, t) => {
    const ck = 'M|' + L.id + '|' + tq(t);
    const hit = cache.get(ck);
    if (hit !== undefined) return hit;
    const loc = M.localMatrix(L, t);
    let m = loc;
    if (L.parent) {
      const C = M.compOf(L), pl = C && M.findLayer(C, L.parent);
      if (pl) m = U.m4.mul(M.layerMatrix(pl, t), loc);
    }
    cache.set(ck, m);
    return m;
  };
  M.activeCamera = (C, t) => {
    for (const L of C.layers) if (L.type === 'camera' && M.layerActive(L, t)) return L;
    return null;
  };
  M.markerLayer = (C, t) => {
    let best = null;
    for (const mk of C.markers || []) if (mk.layerId && mk.t <= t + 1e-9 && (!best || mk.t > best.t)) best = mk;
    return best ? M.findLayer(C, best.layerId) : null;
  };

  /* ---------------- 撤销 / 重做 / 序列化 ---------------- */
  const hist = (M.history = { undo: [], redo: [], pending: null, limit: 120 });
  M.serialize = () => JSON.stringify(proj);
  M.begin = () => { hist.pending = M.serialize(); };
  M.commit = (label) => {
    if (hist.pending === null) return false;
    const now = M.serialize();
    if (now !== hist.pending) { hist.undo.push({ label: label || '编辑', s: hist.pending }); if (hist.undo.length > hist.limit) hist.undo.shift(); hist.redo.length = 0; }
    hist.pending = null;
    M.invalidate();
    return true;
  };
  M.edit = (label, fn) => { M.begin(); const r = fn(); M.commit(label); return r; };
  M.resetHistory = () => { hist.undo.length = 0; hist.redo.length = 0; hist.pending = null; };
  M.abort = () => { if (hist.pending !== null) { M.load(hist.pending, true); hist.pending = null; } };
  M.undo = () => {
    const h = hist.undo.pop();
    if (!h) return null;
    hist.redo.push({ label: h.label, s: M.serialize() });
    M.load(h.s, true);
    return h.label;
  };
  M.redo = () => {
    const h = hist.redo.pop();
    if (!h) return null;
    hist.undo.push({ label: h.label, s: M.serialize() });
    M.load(h.s, true);
    return h.label;
  };
  M.load = (json, keepHistory) => {
    const np = typeof json === 'string' ? JSON.parse(json) : json;
    proj = np;
    if (!proj._idc) proj._idc = 0;
    for (const c of proj.comps) { if (!c.markers) c.markers = []; if (!c.motionBlur) c.motionBlur = { enabled: false, angle: 180, phase: -90, samples: 12 }; if (!c.env) c.env = { intensity: 1, rotation: 0 }; }
    if (!proj.fields) proj.fields = [];
    if (!keepHistory) { hist.undo.length = 0; hist.redo.length = 0; hist.pending = null; }
    M.invalidate();
    return proj;
  };
})();
