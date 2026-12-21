/* 应用状态：时间、选择、工具、撤销重做、属性写入、图层操作、播放与声音同步、逐帧导出接口 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, C = AE.Content;
  const A = (AE.App = {});
  const handlers = {};
  A.on = (evt, fn) => { (handlers[evt] || (handlers[evt] = [])).push(fn); };
  A.emit = (evt, data) => { const l = handlers[evt]; if (l) for (const f of l.slice()) f(data); };

  A.time = 0; A.playing = false; A.loop = true; A.follow = true; A.snap = true; A.audioOn = true;
  A.sel = [];        // 选中的图层 id
  A.keySel = [];     // 选中的关键帧 [{id, path, t}]
  A.propSel = [];    // 曲线视图中关注的属性 [{id, path}]
  A.tool = 'select';
  A.view = { zoom: 1, x: 0, y: 0 };   // 画布视图：zoom=1 为适应窗口；x,y 为合成坐标下的视图中心偏移
  A.exportMode = false; A.exportFps = 30;
  A.show = { grid: false, paths: true, fields: true, gizmos: true, allGizmos: false, safe: false };
  A.pathEdit = null;  // 正在编辑路径的形状项 id
  A.clip = null;

  A.comp = () => M.activeComp();
  A.layers = () => { const c = A.comp(); return A.sel.map((id) => M.findLayer(c, id)).filter(Boolean); };
  A.layer = () => A.layers()[0] || null;
  A.snapT = (t) => { const f = A.comp().fps; return Math.round(t * f) / f; };
  A.setTime = (t, o) => {
    const c = A.comp();
    t = U.clamp(t, 0, c.duration);
    if (A.playing && !(o && o.keepPlaying)) A.pause();
    A.time = t;
    A.emit('time', t);
    A.requestRender();
  };
  A.step = (n) => A.setTime(A.snapT(A.time) + n / A.comp().fps);
  A.select = (ids, o) => {
    ids = (Array.isArray(ids) ? ids : ids ? [ids] : []).filter((id) => !!M.findLayer(A.comp(), id));
    if (!(o && o.keepKeys)) A.keySel = [];
    if (!(o && o.keepProps)) A.propSel = [];
    A.pathEdit = null;
    A.sel = ids;
    A.emit('select');
    A.requestRender();
  };
  A.selectLayer = (L, o) => A.select(L ? [L.id] : [], o);
  // 导览：按标记切换选中图层，并展开它的属性行（关键帧随播放头出现在时间轴上）
  let followed = null;
  A.autoExpanded = new WeakSet(); // 由导览自动展开的图层（时间轴只列带关键帧 / 表达式的属性）
  A.followMarker = (t) => {
    const c = A.comp();
    if (!A.follow || !c.markers || !c.markers.length) return;
    const L = M.markerLayer(c, t);
    if (!L || (A.sel.length === 1 && A.sel[0] === L.id)) return;
    if (followed && M.findLayer(c, followed.id) !== followed) followed = null;
    if (followed && followed !== L) { followed.expanded = false; A.autoExpanded.delete(followed); }
    L.expanded = true; A.autoExpanded.add(L); followed = L;
    A.sel = [L.id]; A.keySel = []; A.propSel = [];
    A.emit('project'); A.emit('select');
  };
  A.changed = (what) => { M.invalidate(); A.emit('change', what || 'prop'); A.requestRender(); };
  A.begin = () => M.begin();
  A.commit = (label) => { if (M.commit(label)) A.emit('history'); A.changed('edit'); };
  A.edit = (label, fn) => { M.begin(); const r = fn(); M.commit(label); A.changed('edit'); return r; };
  A.abort = () => { M.abort(); A.changed('edit'); };
  const cleanSel = () => { A.sel = A.sel.filter((id) => !!M.findLayer(A.comp(), id)); A.keySel = A.keySel.filter((k) => { const L = M.findLayer(A.comp(), k.id), pr = L && M.getProp(L, k.path); return pr && pr.keys && M.keyIndexAt(pr, k.t) >= 0; }); A.propSel = A.propSel.filter((k) => { const L = M.findLayer(A.comp(), k.id); return L && M.getProp(L, k.path); }); };
  A.undo = () => { const l = M.undo(); if (l === null) { AE.UI.toast('没有可撤销的操作'); return; } cleanSel(); A.emit('project'); A.emit('select'); A.emit('history'); A.changed('undo'); AE.UI.toast('已撤销：' + l); };
  A.redo = () => { const l = M.redo(); if (l === null) { AE.UI.toast('没有可重做的操作'); return; } cleanSel(); A.emit('project'); A.emit('select'); A.emit('history'); A.changed('redo'); AE.UI.toast('已重做：' + l); };

  /* ---------- 属性写入：带关键帧时只在当前时刻创建/更新关键帧 ---------- */
  A.setProp = (L, path, value) => {
    const pr = M.getProp(L, path);
    if (!pr) return;
    if (pr.keys) M.setKey(pr, A.snapT(A.time), value); else pr.v = U.clone(value);
    A.changed('prop');
  };
  A.setPropQuiet = (L, path, value) => {
    const pr = M.getProp(L, path);
    if (!pr) return;
    if (pr.keys) M.setKey(pr, A.snapT(A.time), value); else pr.v = U.clone(value);
  };
  // 切换关键帧动画开关
  A.toggleAnim = (L, path) => {
    const pr = M.getProp(L, path);
    if (!pr) return;
    A.edit('关键帧开关', () => {
      if (pr.keys) { pr.v = U.clone(M.keyValue(pr, A.time)); pr.keys = null; }
      else M.enableAnim(pr, true, A.snapT(A.time));
    });
    A.emit('project');
  };
  // 关键帧导航
  A.gotoKey = (L, path, dir) => {
    const pr = M.getProp(L, path);
    if (!pr || !pr.keys || !pr.keys.length) return;
    const t = A.time, eps = 1e-4;
    let best = null;
    for (const k of pr.keys) { if (dir < 0 && k.t < t - eps && (best === null || k.t > best)) best = k.t; if (dir > 0 && k.t > t + eps && (best === null || k.t < best)) best = k.t; }
    if (best === null) best = dir < 0 ? pr.keys[pr.keys.length - 1].t : pr.keys[0].t;
    A.setTime(best);
  };
  A.keyAt = (L, path) => { const pr = M.getProp(L, path); return pr && pr.keys ? M.keyIndexAt(pr, A.snapT(A.time)) : -1; };
  A.addKey = (L, path) => { const pr = M.getProp(L, path); if (!pr) return; A.edit('添加关键帧', () => M.setKey(pr, A.snapT(A.time), M.keyValue(pr, A.snapT(A.time)))); A.emit('project'); };
  A.removeKey = (L, path) => { const pr = M.getProp(L, path); if (!pr) return; A.edit('删除关键帧', () => M.removeKeyAt(pr, A.snapT(A.time))); A.emit('project'); };
  A.setExpr = (L, path, src, on) => {
    const pr = M.getProp(L, path);
    if (!pr) return;
    A.edit('表达式', () => { pr.expr = src; pr.exprOn = !!on && !!src.trim(); });
    A.emit('project');
  };

  /* ---------- 关键帧：选择、缓动、复制粘贴、拉伸 ---------- */
  const keyProps = () => {
    const out = [];
    for (const k of A.keySel) { const L = M.findLayer(A.comp(), k.id), pr = L && M.getProp(L, k.path); if (pr && pr.keys) { const i = M.keyIndexAt(pr, k.t); if (i >= 0) out.push({ L, pr, path: k.path, i, k: pr.keys[i] }); } }
    return out;
  };
  A.keyProps = keyProps;
  A.setInterp = (mode) => {
    const ks = keyProps();
    if (!ks.length) { AE.UI.toast('先在时间轴选中关键帧'); return; }
    A.edit('设置插值', () => {
      for (const q of ks) {
        const k = q.k;
        if (mode === 'linear') { k.ti = 'linear'; k.to = 'linear'; }
        else if (mode === 'hold') { k.to = 'hold'; }
        else if (mode === 'ease') { k.ti = 'bezier'; k.to = 'bezier'; k.ii = 1 / 3; k.io = 1 / 3; k.si = null; k.so = null; }
        else if (mode === 'easeIn') { k.ti = 'bezier'; k.ii = 0.75; k.si = 0; }
        else if (mode === 'easeOut') { k.to = 'bezier'; k.io = 0.75; k.so = 0; }
        else if (mode === 'spatialLinear') { k.sp = 'linear'; k.hin = k.hout = null; }
        else if (mode === 'spatialBezier') { k.sp = 'bezier'; k.hin = k.hout = null; }
        else if (mode === 'spatialPoint') { k.sp = 'point'; k.hin = k.hout = null; }
      }
    });
  };
  A.copyKeys = () => {
    const ks = keyProps();
    if (!ks.length) return false;
    const t0 = Math.min.apply(null, ks.map((q) => q.k.t));
    A.clip = ks.map((q) => ({ id: q.L.id, path: q.path, keys: [Object.assign(U.clone(q.k), { t: q.k.t - t0 })] }));
    AE.UI.toast('已复制 ' + ks.length + ' 个关键帧');
    return true;
  };
  A.pasteKeys = () => {
    if (!A.clip) return;
    A.edit('粘贴关键帧', () => {
      for (const c of A.clip) {
        let L = M.findLayer(A.comp(), c.id);
        if (!L) L = A.layer();
        const pr = L && M.getProp(L, c.path);
        if (!pr) continue;
        for (const k of c.keys) M.setKey(pr, A.snapT(A.time + k.t), k.v);
      }
    });
    A.emit('project');
  };
  A.deleteKeys = () => {
    const ks = keyProps();
    if (!ks.length) return false;
    A.edit('删除关键帧', () => { for (const q of ks) q.pr.keys.splice(q.i, 1); });
    A.keySel = [];
    A.emit('project');
    return true;
  };
  // 按比例拉伸选中关键帧的时间（以其中最早的关键帧为基准）
  A.stretchKeys = (factor, anchor) => {
    const ks = keyProps();
    if (!ks.length) return;
    const t0 = anchor === undefined ? Math.min.apply(null, ks.map((q) => q.k.t)) : anchor;
    A.edit('拉伸关键帧', () => { for (const q of ks) q.k.t = Math.max(0, A.snapT(t0 + (q.k.t - t0) * factor)); for (const q of ks) M.sortKeys(q.pr); });
    A.keySel = ks.map((q) => ({ id: q.L.id, path: q.path, t: q.k.t }));
    A.emit('project');
  };

  /* ---------- 图层操作 ---------- */
  const LAYER_DEFAULTS = {
    shape: { shapeType: 'rect', size: [300, 300], color: [0.9, 0.5, 0.2, 1] }, text: { text: '文字', fontSize: 160, align: 'center', valign: 'middle' }, null: {}, adjust: {}, precomp: {},
    camera: { fov: 50, focus: 1500, aperture: 0 }, light: { kind: 'directional', intensity: 250, castShadow: true }, geo: { source: { type: 'path', path: M.P(AE.Path.rect(0, 0, 300, 300, 30), 'path') }, depth: 80, bevel: 6 },
    particle: { emitter: { rate: 120, speed: 400, lifetime: 1.4 }, trail: true }, sound: { voice: { wave: 'bell', events: [{ t: 0, dur: 0.5, note: 0, vel: 0.8 }] } },
  };
  A.addLayer = (type, o) => {
    let L = null;
    A.edit('新建图层', () => { L = M.newLayer(type, A.comp(), Object.assign({}, LAYER_DEFAULTS[type] || {}, o || {})); });
    A.selectLayer(L);
    A.emit('project');
    return L;
  };
  A.duplicateLayers = () => {
    const c = A.comp(), src = A.layers();
    if (!src.length) return;
    const ids = [];
    A.edit('复制图层', () => {
      const map = {}, created = [];
      for (const L of src) {
        const n = U.clone(L);
        n.id = M.newId('L');
        for (const k in n) if (n[k] && typeof n[k] === 'object' && n[k].id && k !== 'transform' && k !== 'shape' && k !== 'geo' && k !== 'particle' && k !== 'sound' && k !== 'camera' && k !== 'light' && k !== 'precomp' && k !== 'matte') n[k].id = M.newId('S');
        if (n.shape) n.shape.contents.forEach((it) => { it.id = M.newId('S'); });
        if (n.geo) { n.geo.deform.pins.forEach((p) => { p.id = M.newId('PIN'); }); n.geo.deform.stack.forEach((d) => { d.id = M.newId('D'); }); }
        if (n.nodes) { n.nodes.nodes.forEach((nd) => { nd.id = M.newId('N'); }); }
        n.effects.forEach((f) => { f.id = M.newId('FX'); });
        n.masks.forEach((m) => { m.id = M.newId('MK'); });
        if (n.particle) { n.particle.emitters.forEach((e) => { e.id = M.newId('EM'); }); n.particle.forces.forEach((f) => { f.id = M.newId('FO'); }); }
        if (n.sound) n.sound.voices.forEach((v) => { v.id = M.newId('V'); });
        map[L.id] = n.id; created.push(n); ids.push(n.id);
      }
      for (const n of created) { if (n.parent && map[n.parent]) n.parent = map[n.parent]; }
      for (const n of created) c.layers.splice(c.layers.indexOf(src[0]) + 1, 0, n);
    });
    A.select(ids);
    A.emit('project');
  };
  A.deleteLayers = () => {
    const c = A.comp(), src = A.layers();
    if (!src.length) return;
    const ids = new Set(src.map((l) => l.id));
    A.edit('删除图层', () => {
      for (const L of c.layers) if (L.parent && ids.has(L.parent)) L.parent = null;
      for (const L of c.layers) if (L.matte && L.matte.type !== 'none') { const below = c.layers[c.layers.indexOf(L) + 1]; if (below && ids.has(below.id)) L.matte.type = 'none'; }
      c.layers = c.layers.filter((l) => !ids.has(l.id));
      c.markers = (c.markers || []).filter((m) => !ids.has(m.layerId));
    });
    A.select([]);
    A.emit('project');
  };
  A.moveLayer = (L, dir) => {
    const c = A.comp(), i = c.layers.indexOf(L), j = i + dir;
    if (j < 0 || j >= c.layers.length) return;
    A.edit('调整图层顺序', () => { c.layers.splice(i, 1); c.layers.splice(j, 0, L); });
    A.emit('project');
  };
  // 把矩阵分解回变换属性（保留锚点）
  function applyMatrix(L, world, t) {
    const anc = M.evalProp(L, 'transform.anchor', t), a = U.m4.translate(anc[0], anc[1], anc[2] || 0);
    const d = U.m4.decompose(U.m4.mul(world, a));
    const set = (path, v) => { const pr = M.getProp(L, path); if (pr.keys) M.setKey(pr, A.snapT(t), v); else pr.v = v; };
    set('transform.position', d.pos); set('transform.scale', d.scale.map((s) => s * 100)); set('transform.rotation', d.rot[2]);
    if (L.is3D) { set('transform.rotX', d.rot[0]); set('transform.rotY', d.rot[1]); }
  }
  A.applyMatrix = applyMatrix;
  // 设定/更换/解除父级，保持当前画面
  A.setParent = (L, parentId) => {
    const c = A.comp();
    if (parentId === L.id) return;
    if (parentId && A.isAncestor(L, parentId)) { AE.UI.toast('不能把图层设为自己的子级'); return; }
    A.edit('设置父级', () => {
      const t = A.time, world = U.m4.copy(M.layerMatrix(L, t));
      L.parent = parentId || null;
      M.invalidate();
      const pl = parentId ? M.findLayer(c, parentId) : null;
      const animated = L.transform.position.keys || L.transform.scale.keys || L.transform.rotation.keys || (L.is3D && (L.transform.rotX.keys || L.transform.rotY.keys));
      if (!pl || !animated) applyMatrix(L, pl ? U.m4.mul(U.m4.invert(M.layerMatrix(pl, t)), world) : world, t);
      else {
        // 子层自身有动画：逐帧烘焙世界变换，保证每一时刻画面不变
        const f0 = Math.max(0, Math.floor(L.in * c.fps)), f1 = Math.min(Math.round(c.duration * c.fps), Math.ceil(L.out * c.fps));
        for (let f = f0; f <= f1; f++) { const tt = f / c.fps; M.invalidate(); applyMatrix(L, U.m4.mul(U.m4.invert(M.layerMatrix(pl, tt)), M.layerMatrix(L, tt)), tt); }
      }
    });
    A.emit('project');
  };
  A.isAncestor = (L, id) => { const c = A.comp(); let p = M.findLayer(c, id); while (p) { if (p.id === L.id) return true; p = p.parent ? M.findLayer(c, p.parent) : null; } return false; };
  // 原位预合成：把所选图层移入新合成，画面在每一时刻保持一致
  A.precomp = () => {
    const c = A.comp(), sel = A.layers();
    if (!sel.length) { AE.UI.toast('先选中要预合成的图层'); return; }
    const ids = new Set(sel.map((l) => l.id));
    // 轨道遮罩的来源图层一并纳入
    for (const L of c.layers) if (L.matte && L.matte.type !== 'none') { const below = c.layers[c.layers.indexOf(L) + 1]; if (below && ids.has(L.id) && !ids.has(below.id)) { ids.add(below.id); sel.push(below); } }
    const top = Math.min.apply(null, sel.map((l) => c.layers.indexOf(l)));
    const ext = new Set();
    for (const L of sel) if (L.parent && !ids.has(L.parent)) ext.add(L.parent);
    A.edit('预合成', () => {
      const sub = M.newComp({ name: c.name + ' 预合成 ' + (M.project().comps.length), width: c.width, height: c.height, fps: c.fps, duration: c.duration });
      sub.bg = [0, 0, 0, 0];
      sub.env = U.clone(c.env);
      const order = c.layers.slice().reverse().filter((l) => ids.has(l.id));
      // 外部父级：烘焙成空对象
      const baked = {};
      for (const pid of ext) {
        const P = M.findLayer(c, pid), n = M.newLayer('null', sub, { name: '父级 · ' + P.name, is3D: P.is3D });
        for (let f = 0; f <= Math.round(c.duration * c.fps); f++) { const t = f / c.fps; applyMatrix(n, M.layerMatrix(P, t), t); }
        baked[pid] = n.id;
      }
      // 三维内容：复制活动摄像机与灯光
      const has3D = order.some((l) => l.is3D);
      if (has3D) {
        let camDone = false;
        for (const L of c.layers) {
          if (L.type === 'camera') { if (camDone) continue; camDone = true; }
          else if (L.type !== 'light') continue;
          const n = U.clone(L); n.id = M.newId('L'); n.parent = null; sub.layers.push(n);
        }
      }
      for (const L of order) { c.layers.splice(c.layers.indexOf(L), 1); if (L.parent && baked[L.parent]) L.parent = baked[L.parent]; sub.layers.push(L); }
      for (const L of c.layers) if (L.matte && L.matte.type !== 'none') { const below = c.layers[c.layers.indexOf(L) + 1]; if (!below) L.matte.type = 'none'; }
      const tIn = Math.min.apply(null, order.map((l) => l.in)), tOut = Math.max.apply(null, order.map((l) => l.out));
      const pre = M.newLayer('precomp', c, { name: sub.name, compId: sub.id, position: [c.width / 2, c.height / 2, 0] });
      pre.transform.anchor.v = [0, 0, 0]; pre.in = tIn; pre.out = tOut;
      c.layers.splice(c.layers.indexOf(pre), 1);
      c.layers.splice(top, 0, pre);
    });
    A.select([]);
    A.emit('project');
    AE.UI.toast('已预合成');
  };
  // 文字 → 形状（字形轮廓变成可编辑的贝塞尔路径）
  A.textToShape = (L) => {
    let S = null;
    A.edit('文字转形状', () => {
      const c = A.comp(), t = A.time, paths = C.textToPaths(L, t);
      if (!paths.length) return;
      S = M.newLayer('shape', c, { name: L.name + '（轮廓）', position: U.clone(M.evalProp(L, 'transform.position', t)) });
      S.is3D = L.is3D; S.parent = L.parent;
      const g = M.newShapeItem('transform', { name: '字形偏移' }), items = [g];
      paths.forEach((p, i) => items.push(M.newShapeItem('path', { name: '笔画 ' + (i + 1), type: 'bezier', path: p })));
      items.push(M.newShapeItem('fill', { color: U.clone(M.evalProp(L, 'text.fill', t)), opacity: M.evalProp(L, 'text.fillOpacity', t) }));
      S.shape.contents = items;
      c.layers.splice(c.layers.indexOf(L), 1, S);
    });
    if (S) { A.selectLayer(S); A.emit('project'); }
    return S;
  };
  // 形状 → 三维实体（挤出）
  A.shapeToGeo = (L) => {
    let G2 = null;
    A.edit('转换为三维实体', () => {
      const c = A.comp(), t = A.time;
      G2 = M.newLayer('geo', c, { name: L.name + '（实体）', position: U.clone(M.evalProp(L, 'transform.position', t)) });
      G2.geo.source = { type: 'shape', layerId: L.id };
      G2.parent = L.parent;
      c.layers.splice(c.layers.indexOf(L), 1, G2);
    });
    if (G2) { A.selectLayer(G2); A.emit('project'); }
    return G2;
  };
  // 几何图层 → 节点图：把当前几何另存为隐藏的「源几何」图层，再由「实体输入 → 输出」节点读取它（避免图层引用自身）
  A.geoToNodes = (L) => {
    if (L.geo.source.type === 'nodes') { A.emit('project'); return L; }
    A.edit('转为节点几何', () => {
      const c = A.comp();
      const src = U.clone(L);
      src.id = M.newId('L');
      src.name = L.name + '（源几何）';
      src.visible = false; src.locked = true; src.parent = null; src.effects = []; src.masks = []; src.nodes = null;
      src.geo.deform.pins = []; src.geo.deform.stack = [];
      if (src.geo.source.type === 'shape' && src.geo.source.layerId === L.id) src.geo.source.layerId = null;
      c.layers.splice(c.layers.indexOf(L) + 1, 0, src);
      const g = L.nodes || (L.nodes = AE.Nodes.newGraph());
      const a = AE.Nodes.newNode(g, 'meshIn', 0, 0), b = AE.Nodes.newNode(g, 'output', 0, 220);
      a.params.layerId.v = src.id; L.geo.source = { type: 'nodes' };
      AE.Nodes.connect(g, a, 'geo', b, 'geo');
    });
    A.emit('project');
    return L;
  };
  A.openComp = (id) => { M.project().activeComp = id; A.time = 0; A.select([]); A.emit('project'); A.emit('time', 0); A.changed('comp'); };
  A.newComp = (o) => { let c; A.edit('新建合成', () => { c = M.newComp(o); M.project().activeComp = c.id; }); A.time = 0; A.select([]); A.emit('project'); A.emit('time', 0); A.changed('comp'); return c; };
  A.addMarker = (t, name, layerId) => { const c = A.comp(); A.edit('添加标记', () => { c.markers.push({ t, name: name || '标记', layerId: layerId || (A.layer() ? A.layer().id : null) }); c.markers.sort((a, b) => a.t - b.t); }); A.emit('project'); };

  /* ---------- 渲染调度 ---------- */
  let rafPending = false;
  A.requestRender = () => { if (rafPending || A.exportMode) return; rafPending = true; requestAnimationFrame(() => { rafPending = false; A.render(); }); };
  A.render = () => { if (AE.Canvas) AE.Canvas.draw(); };
  A.renderNow = () => { if (AE.Canvas) AE.Canvas.draw(); };

  /* ---------- 播放（与音频时钟同步） ---------- */
  let playWall = 0, playT = 0, audioBase = null;
  A.play = () => {
    if (A.playing || A.exportMode) return;
    const c = A.comp(), S = AE.Sound;
    if (A.time >= c.workEnd - 1e-6) A.time = c.workStart;
    A.playing = true; playT = A.time; playWall = performance.now(); audioBase = null;
    if (A.audioOn) {
      S.resume();
      if (S.ready()) { audioBase = S.ctx().currentTime + 0.03; S.schedule(c, A.time, c.workEnd); }
    }
    A.emit('play');
    requestAnimationFrame(tick);
  };
  function tick() {
    if (!A.playing) return;
    const c = A.comp(), S = AE.Sound;
    let t;
    if (audioBase !== null && S.ready()) t = playT + (S.ctx().currentTime - audioBase);
    else t = playT + (performance.now() - playWall) / 1000;
    if (t >= c.workEnd) {
      if (A.loop) {
        A.time = c.workStart; playT = A.time; playWall = performance.now();
        if (audioBase !== null && S.ready()) { audioBase = S.ctx().currentTime + 0.03; S.schedule(c, A.time, c.workEnd); }
        t = A.time;
      } else { A.time = c.workEnd; A.pause(); A.emit('time', A.time); A.requestRender(); return; }
    }
    A.time = t;
    A.followMarker(t);
    A.emit('time', t);
    A.requestRender();
    requestAnimationFrame(tick);
  }
  A.pause = () => { if (!A.playing) return; A.playing = false; AE.Sound.stop(); A.emit('play'); };
  A.togglePlay = () => (A.playing ? A.pause() : A.play());

  /* ---------- 工程文件 ---------- */
  A.saveProject = () => {
    const data = M.serialize(), blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (M.project().name || '工程') + '.aeproj.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    AE.UI.toast('工程已保存');
  };
  A.openProject = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      f.text().then((txt) => {
        try { M.load(txt); A.time = 0; A.select([]); A.emit('project'); A.emit('time', 0); A.changed('load'); AE.UI.toast('已打开 ' + f.name); }
        catch (e) { AE.UI.toast('无法打开：' + e.message); }
      });
    });
    inp.click();
  };

  /* ---------- 逐帧导出接口 ---------- */
  const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.videoExport = {
    runs: ['demo'],
    async begin(runId, o) {
      if (runId !== 'demo') throw new Error('未知的导出段：' + runId);
      A.pause();
      A.exportMode = true; A.exportFps = (o && o.fps) || 30;
      document.body.classList.add('export');
      AE.Demo.build({});
      AE.Particles.clear(); AE.Content.clearCache();
      A.time = 0; A.sel = []; A.keySel = []; A.propSel = [];
      A.view.zoom = 1; A.view.x = 0; A.view.y = 0;
      A.follow = true;
      const c = A.comp(), first = c.markers[0];
      if (first && first.layerId) A.sel = [first.layerId];
      A.emit('project'); A.emit('select'); A.emit('time', 0); A.emit('view');
      A.followMarker(0);
      A.renderNow();
      await settle();
      return { frames: Math.round(c.duration * A.exportFps) };
    },
    async frame(i) {
      A.time = U.clamp(i / A.exportFps, 0, A.comp().duration);
      A.followMarker(A.time);
      A.emit('time', A.time);
      A.renderNow();
      await settle();
      return true;
    },
    end() {
      A.exportMode = false;
      document.body.classList.remove('export');
      A.requestRender();
    },
  };
})();
