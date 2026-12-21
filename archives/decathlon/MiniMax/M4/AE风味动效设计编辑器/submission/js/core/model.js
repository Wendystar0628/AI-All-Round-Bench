/* 工程数据模型：工程 / 合成 / 图层 / 属性 / 关键帧 / 节点 / 场 的定义与工厂 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U;
  const M = FM.M = {};

  M.VERSION = 3;
  M.BLEND_MODES = [['normal', '正常'], ['add', '相加'], ['screen', '滤色'], ['multiply', '正片叠底'], ['overlay', '叠加']];
  M.MATTE_MODES = [['none', '无'], ['alpha', 'Alpha 遮罩'], ['alphaInv', 'Alpha 遮罩（反转）'], ['luma', '亮度遮罩'], ['lumaInv', '亮度遮罩（反转）']];
  M.LAYER_TYPES = {
    shape: '形状', text: '文字', null: '空对象', adjust: '调整', precomp: '预合成',
    camera: '摄像机', light: '灯光', geometry: '三维几何', particles: '粒子', tone: '音色',
  };
  M.LABEL_COLORS = ['#4da3ff', '#ff7a1a', '#3ddc97', '#c77dff', '#ffd166', '#ff5d73', '#5ad1e6', '#9aa4b2'];

  // ---------------- 属性 ----------------
  // value: 静态值；keys: 关键帧；animated: 开启动画（秒表）；expression: 表达式
  M.prop = function (value, extra) {
    return Object.assign({ value: value, keys: [], animated: false, expression: '' }, extra || {});
  };
  M.key = function (t, v, extra) {
    return Object.assign({
      t: t, v: v,
      in: { type: 'linear', x: 1 / 3, y: 1 / 3 },
      out: { type: 'linear', x: 1 / 3, y: 1 / 3 },
    }, extra || {});
  };
  M.isProp = (o) => o && typeof o === 'object' && Array.isArray(o.keys) && 'value' in o;

  // ---------------- 路径 ----------------
  // path = { contours: [ { closed, nodes: [ {p:[x,y], i:[dx,dy], o:[dx,dy]} ] } ] }
  M.emptyPath = () => ({ contours: [] });
  M.pathFromPoints = function (pts, closed) {
    return { contours: [{ closed: closed !== false, nodes: pts.map((p) => ({ p: [p[0], p[1]], i: [0, 0], o: [0, 0] })) }] };
  };
  M.rectPath = (cx, cy, w, h, r) => {
    const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
    r = Math.min(r || 0, w / 2, h / 2);
    if (r <= 0) return M.pathFromPoints([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    const k = 0.5523 * r;
    return { contours: [{ closed: true, nodes: [
      { p: [x0 + r, y0], i: [-k, 0], o: [0, 0] }, { p: [x1 - r, y0], i: [0, 0], o: [k, 0] },
      { p: [x1, y0 + r], i: [0, -k], o: [0, 0] }, { p: [x1, y1 - r], i: [0, 0], o: [0, k] },
      { p: [x1 - r, y1], i: [k, 0], o: [0, 0] }, { p: [x0 + r, y1], i: [0, 0], o: [-k, 0] },
      { p: [x0, y1 - r], i: [0, k], o: [0, 0] }, { p: [x0, y0 + r], i: [0, 0], o: [0, -k] },
    ] }] };
  };
  M.ellipsePath = (cx, cy, w, h) => {
    const rx = w / 2, ry = h / 2, k = 0.5523;
    return { contours: [{ closed: true, nodes: [
      { p: [cx, cy - ry], i: [-rx * k, 0], o: [rx * k, 0] }, { p: [cx + rx, cy], i: [0, -ry * k], o: [0, ry * k] },
      { p: [cx, cy + ry], i: [rx * k, 0], o: [-rx * k, 0] }, { p: [cx - rx, cy], i: [0, ry * k], o: [0, -ry * k] },
    ] }] };
  };
  M.starPath = (cx, cy, r1, r2, n, rot) => {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (rot || 0) * U.DEG + (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? r2 : r1;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return M.pathFromPoints(pts);
  };

  // ---------------- 变换 ----------------
  M.transform = function (pos) {
    return {
      anchor: M.prop([0, 0, 0]),
      position: M.prop(pos || [0, 0, 0]),
      scale: M.prop([100, 100, 100]),
      rotation: M.prop([0, 0, 0]),
      opacity: M.prop(100),
    };
  };

  // ---------------- 形状内容 ----------------
  M.shapeItem = function (type, name) {
    const it = { type: type, name: name };
    switch (type) {
      case 'rect': it.size = M.prop([200, 200]); it.position = M.prop([0, 0]); it.roundness = M.prop(0); break;
      case 'ellipse': it.size = M.prop([200, 200]); it.position = M.prop([0, 0]); break;
      case 'path': it.path = M.prop(M.rectPath(0, 0, 100, 100)); break;
      case 'polygon': it.points = M.prop(5); it.radius = M.prop(100); it.innerRadius = M.prop(50); it.position = M.prop([0, 0]); it.rotation = M.prop(0); break;
      case 'fill': it.color = M.prop([0.9, 0.5, 0.15, 1]); it.opacity = M.prop(100); it.gradient = 'solid'; it.color2 = M.prop([1, 0.9, 0.4, 1]); it.start = M.prop([0, 0]); it.end = M.prop([0, 200]); it.rule = 'nonzero'; break;
      case 'stroke': it.color = M.prop([1, 1, 1, 1]); it.width = M.prop(4); it.opacity = M.prop(100); it.cap = 'round'; it.join = 'round'; it.dash = M.prop(0); it.gap = M.prop(0); break;
      case 'trim': it.start = M.prop(0); it.end = M.prop(100); it.offset = M.prop(0); it.mode = 'simultaneous'; break;
      case 'repeater': it.copies = M.prop(3); it.position = M.prop([40, 0, 0]); it.rotation = M.prop(0); it.scale = M.prop([100, 100, 100]); it.anchor = M.prop([0, 0, 0]); it.opacity = M.prop(100); break;
      case 'merge': it.mode = 'union'; break;
      case 'offset': it.amount = M.prop(10); break;
      case 'transform': it.position = M.prop([0, 0, 0]); it.rotation = M.prop(0); it.scale = M.prop([100, 100, 100]); it.anchor = M.prop([0, 0, 0]); it.opacity = M.prop(100); break;
      case 'group': it.items = []; it.position = M.prop([0, 0, 0]); it.rotation = M.prop(0); it.scale = M.prop([100, 100, 100]); it.anchor = M.prop([0, 0, 0]); it.opacity = M.prop(100); it.blend = 'normal'; break;
    }
    return it;
  };

  // ---------------- 效果 ----------------
  M.EFFECT_DEFS = {
    blur: { name: '高斯模糊', params: { radius: [0, 0, 200, '半径'] } },
    glow: { name: '发光', params: { threshold: [0.8, 0, 10, '阈值'], radius: [24, 0, 400, '半径'], intensity: [1.2, 0, 10, '强度'], color: [[1, 0.75, 0.45, 1], null, null, '颜色'] } },
    shadow: { name: '投影', params: { distance: [16, -500, 500, '距离'], angle: [135, -360, 360, '角度'], softness: [12, 0, 200, '柔和度'], color: [[0, 0, 0, 1], null, null, '颜色'], opacity: [70, 0, 100, '不透明度'] } },
    hsl: { name: '色相/饱和度/亮度', params: { hue: [0, -180, 180, '色相'], saturation: [100, 0, 300, '饱和度'], lightness: [0, -100, 100, '亮度'] } },
    vignette: { name: '暗角', params: { amount: [0.6, 0, 2, '数量'], radius: [0.75, 0, 2, '半径'], feather: [0.6, 0.01, 2, '羽化'] } },
    grain: { name: '颗粒', params: { amount: [0.08, 0, 1, '数量'], size: [1.5, 0.5, 8, '大小'], seed: [1, 0, 1000, '种子'] } },
    slider: { name: '滑块控制', params: { slider: [0, -100000, 100000, '滑块'] } },
    point: { name: '点控制', params: { point: [[0, 0, 0], null, null, '点'] } },
    colorctl: { name: '颜色控制', params: { color: [[1, 1, 1, 1], null, null, '颜色'] } },
  };
  M.effect = function (type, name) {
    const def = M.EFFECT_DEFS[type];
    const params = {};
    for (const k in def.params) params[k] = M.prop(def.params[k][0]);
    return { id: U.uid('fx'), type: type, name: name || def.name, enabled: true, params: params };
  };

  // ---------------- 蒙版 ----------------
  M.mask = function (shape, name) {
    const mk = {
      id: U.uid('mk'), name: name, shape: shape || 'rect', enabled: true, inverted: false,
      feather: M.prop(0), opacity: M.prop(100), expanded: false,
      path: M.prop(M.emptyPath(), { spatial: false }),
    };
    if (shape === 'rect' || !shape) { mk.center = M.prop([0, 0]); mk.size = M.prop([400, 300]); mk.roundness = M.prop(0); }
    if (shape === 'ellipse') { mk.center = M.prop([0, 0]); mk.size = M.prop([400, 300]); }
    return mk;
  };

  // ---------------- 图层 ----------------
  M.layer = function (type, name) {
    const L = {
      id: U.uid('L'), type: type, name: name || M.LAYER_TYPES[type] || type,
      enabled: true, locked: false, solo: false, label: M.LABEL_COLORS[0],
      inPoint: 0, outPoint: null, threeD: false, parentId: null,
      blend: 'normal', motionBlur: false,
      trackMatte: { mode: 'none', layerId: null },
      masks: [], effects: [],
      transform: M.transform([0, 0, 0]),
    };
    switch (type) {
      case 'shape':
        L.contents = [M.shapeItem('rect', '矩形 1'), M.shapeItem('fill', '填充 1')];
        break;
      case 'text':
        L.text = {
          content: '火', font: 'Microsoft YaHei', weight: 700, align: 'center',
          size: M.prop(320), leading: M.prop(1.2), tracking: M.prop(0),
          fill: M.prop([1, 0.62, 0.18, 1]), strokeWidth: M.prop(0), strokeColor: M.prop([1, 0.9, 0.6, 1]),
        };
        L.animators = [];
        L.writeOn = { enabled: false, mode: 'stroke', progress: M.prop(0) };
        L.threeD = false;
        break;
      case 'null': L.threeD = true; break;
      case 'adjust': break;
      case 'precomp':
        L.compId = null; L.startTime = 0; L.remapEnabled = false; L.timeRemap = M.prop(0);
        break;
      case 'camera':
        L.threeD = true;
        L.transform.position = M.prop([0, 0, 0]);
        L.transform.target = M.prop([0, 0, 0]);
        L.fov = M.prop(50); L.focusDistance = M.prop(1000); L.aperture = M.prop(0);
        break;
      case 'light':
        L.threeD = true;
        L.light = { type: 'point', color: M.prop([1, 1, 1]), intensity: M.prop(100), castShadow: true, range: M.prop(0) };
        L.direction = M.prop([-0.4, 0.5, -1]);
        break;
      case 'geometry':
        L.threeD = true;
        L.material = {
          baseColor: M.prop([0.8, 0.8, 0.82]), metalness: M.prop(0.9), roughness: M.prop(0.35),
          emissiveColor: M.prop([1, 0.45, 0.1]), emissive: M.prop(0), opacity: M.prop(100),
        };
        L.castShadow = true; L.receiveShadow = true; L.sourceNode = null; L.wireframe = false;
        break;
      case 'particles':
        L.threeD = true;
        L.particles = M.particlesDefault();
        break;
      case 'tone':
        L.tone = {
          preset: 'anvil', wave: 'sine', gain: M.prop(0.8), pan: M.prop(0),
          attack: M.prop(0.004), decay: M.prop(0.35), sustain: M.prop(0), release: M.prop(0.5),
          cutoff: M.prop(6000), detune: M.prop(0), vibrato: M.prop(0), notes: [],
        };
        break;
    }
    return L;
  };

  M.particlesDefault = function () {
    return {
      emitters: [{
        id: U.uid('em'), name: '发射器 1', enabled: true,
        source: { type: 'point', nodeId: null, layerId: null, position: M.prop([0, 0, 0]), radius: M.prop(0) },
        rate: M.prop(200), startTime: M.prop(0), endTime: M.prop(5),
        life: M.prop(1.2), lifeRandom: M.prop(0.4), speed: M.prop(300), speedRandom: M.prop(0.5),
        spread: M.prop(35), direction: M.prop([0, 0, -1]), inherit: M.prop(0), drag: M.prop(0.4),
        sizeStart: M.prop(8), sizeEnd: M.prop(1), seed: M.prop(1),
        colorStart: M.prop([1, 0.85, 0.45, 1]), colorMid: M.prop([1, 0.45, 0.1, 1]), colorEnd: M.prop([0.6, 0.08, 0.02, 1]),
        opacityStart: M.prop(1), opacityEnd: M.prop(0),
        region: { enabled: false, center: M.prop([0, 0, 0]), radius: M.prop(200) },
      }],
      gravity: M.prop([0, 0, 900]),
      wind: M.prop([0, 0, 0]),
      attractors: [],
      fields: [],
      colliders: [],
      trail: { enabled: false, length: M.prop(0.25), width: M.prop(0.6), color: M.prop([1, 0.55, 0.15, 1]), fade: M.prop(1) },
      maxParticles: 5000, simRate: 120,
    };
  };

  // ---------------- 场 ----------------
  M.field = function (type, name) {
    const f = {
      id: U.uid('fd'), name: name || { falloff: '距离衰减场', noise: '噪声场', vortex: '旋涡场' }[type],
      type: type, enabled: true, blend: 'add',
      position: M.prop([0, 0, 0]), radius: M.prop(400), strength: M.prop(1),
    };
    if (type === 'falloff') { f.direction = M.prop([0, 0, 1]); f.falloff = 'smooth'; }
    if (type === 'noise') { f.frequency = M.prop(0.004); f.octaves = M.prop(2); f.evolution = M.prop(0); f.seed = M.prop(1); }
    if (type === 'vortex') { f.axis = M.prop([0, 0, -1]); f.pull = M.prop(0); }
    return f;
  };

  // ---------------- 节点 ----------------
  M.node = function (type, name, x, y) {
    return { id: U.uid('nd'), type: type, name: name, x: x || 0, y: y || 0, params: {}, groupId: null, inner: null };
  };
  M.edge = function (from, fromPort, to, toPort) {
    return { id: U.uid('eg'), from: from, fromPort: fromPort || 'out', to: to, toPort: toPort || 'in' };
  };

  // ---------------- 合成 / 工程 ----------------
  M.comp = function (name, w, h, fps, dur) {
    return {
      id: U.uid('C'), name: name || '合成 1', width: w || 1920, height: h || 1080, fps: fps || 30, duration: dur || 10,
      workStart: 0, workEnd: dur || 10, bgColor: [0, 0, 0, 1],
      motionBlur: { enabled: false, shutterAngle: 180, shutterPhase: -90, samples: 8 },
      layers: [], nodeGraph: { nodes: [], edges: [] }, fields: [],
      view: { zoom: 0.5, panX: 0, panY: 0 },
    };
  };
  M.project = function () {
    const c = M.comp('合成 1', 1920, 1080, 30, 10);
    return { version: M.VERSION, name: '未命名工程', comps: [c], activeCompId: c.id, assets: [] };
  };

  // ---------------- 查找 ----------------
  M.compById = (p, id) => p.comps.find((c) => c.id === id) || null;
  M.layerById = (comp, id) => (comp ? comp.layers.find((l) => l.id === id) || null : null);
  M.layerByName = (comp, name) => comp.layers.find((l) => l.name === name) || null;
  M.activeComp = (p) => M.compById(p, p.activeCompId) || p.comps[0];

  // ---------------- 标识（表达式依赖 / wiggle 种子用，按结构路径稳定生成） ----------------
  M.assignIds = function (obj, prefix) {
    const walk = (o, path) => {
      if (Array.isArray(o)) { o.forEach((v, i) => walk(v, path ? path + '.' + i : '' + i)); return; }
      if (!o || typeof o !== 'object') return;
      if (M.isProp(o)) { Object.defineProperty(o, '_pid', { value: prefix + ':' + path, enumerable: false, writable: true, configurable: true }); }
      for (const k in o) { if (k[0] === '_') continue; walk(o[k], path ? path + '.' + k : k); }
    };
    walk(obj, '');
    if (obj && obj.id) { Object.defineProperty(obj, '_pid', { value: prefix, enumerable: false, writable: true, configurable: true }); }
  };
  M.strip = function (o) { // 序列化：去掉下划线字段
    if (Array.isArray(o)) return o.map(M.strip);
    if (o && typeof o === 'object') { const r = {}; for (const k in o) if (k[0] !== '_') r[k] = M.strip(o[k]); return r; }
    return o;
  };
  M.revive = function (p) { // 反序列化后重建标识
    p.comps.forEach((c) => {
      c.layers.forEach((l) => M.assignIds(l, l.id));
      M.assignIds(c.nodeGraph, c.id + ':graph');
      M.assignIds(c.fields, c.id + ':fields');
      c.layers.forEach((l) => { if (!l.outPoint) l.outPoint = null; });
    });
    return p;
  };
  M.serialize = (p) => JSON.stringify(M.strip(p));
  M.deserialize = (s) => M.revive(JSON.parse(s));

  // 复制图层（重新生成 id）
  M.cloneLayer = function (L, name) {
    const c = U.clone(L);
    const remap = {};
    const re = (o) => {
      if (Array.isArray(o)) return o.map(re);
      if (o && typeof o === 'object') {
        const r = {};
        for (const k in o) { if (k[0] === '_') continue; r[k] = re(o[k]); }
        if (r.id && /^(L|fx|mk|em|fd|nd|eg|at|cl)_/.test(r.id)) { remap[r.id] = U.uid(r.id.split('_')[0]); r.id = remap[r.id]; }
        return r;
      }
      return o;
    };
    const out = re(c);
    out.name = name || (L.name + ' 副本');
    if (out.parentId && remap[out.parentId]) out.parentId = remap[out.parentId];
    if (out.trackMatte && out.trackMatte.layerId && remap[out.trackMatte.layerId]) out.trackMatte.layerId = remap[out.trackMatte.layerId];
    return out;
  };

  M.defaultOutPoint = (comp) => comp.duration;
})();
