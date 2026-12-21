/* 应用核心：状态、撤销重做、播放、选择、图层操作、快捷键、逐帧导出接口 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, N = FM.N, S = FM.S, R = FM.R, D = FM.DOM, P = FM.Props, TL = FM.Timeline, CV = FM.Canvas, ND = FM.NodeUI, CU = FM.Curve, Tone = FM.Tone, Demo = FM.Demo, m4 = U.m4, V = U.v3;
  const App = FM.App = {
    project: null, time: 0, playing: false, tool: 'select', exportMode: false, pristine: false,
    sel: { layerIds: [], rows: [], keys: [] },
    ui: { collapsed: new Set(), expanded: new Set(), snap: true, loop: true, pathEdit: null, pending: null, tab: 'timeline', dirty: new Set() },
    view: { zoom: 0.5, panX: 0, panY: 0, mode: 'camera', freeCam: null, dpr: 1, checker: true, gizmos: true, fit: 0.5, autoFit: true },
    undoStack: [], redoStack: [], clip: null,
  };
  let ctxCache = null, needRender = true, lastNow = 0, els = {};

  Object.defineProperty(App, 'comp', { get() { return this.project ? M.activeComp(this.project) : null; } });

  // ---------------- 撤销 / 重做 ----------------
  function snapshot() { return JSON.stringify({ p: M.strip(App.project), s: App.sel, t: App.time, tab: App.ui.tab }); }
  App.begin = function () { if (App.ui.pending) return; App.ui.pending = { snap: snapshot(), dirty: false }; };
  App.end = function () {
    const p = App.ui.pending;
    App.ui.pending = null;
    if (!p || !p.dirty) return;
    App.undoStack.push(p); App.redoStack.length = 0;
    if (App.undoStack.length > 100) App.undoStack.shift();
    App.pristine = false;
    App.refresh('all');
  };
  App.commit = function (fn) { App.begin(); fn(); App.changed(); App.end(); };
  function restore(s) {
    const o = JSON.parse(s);
    App.project = M.revive(o.p);
    App.sel = o.s; App.time = o.t; App.ui.tab = o.tab || 'timeline';
    App.ui.pathEdit = null; App.ui.expanded = new Set(App.sel.layerIds);
    invalidate();
    App.refresh('all'); App.requestRender();
  }
  App.undo = function () { if (!App.undoStack.length) return; const cur = { snap: snapshot(), dirty: true }; const p = App.undoStack.pop(); App.redoStack.push(cur); restore(p.snap); App.toast('已撤销'); };
  App.redo = function () { if (!App.redoStack.length) return; const cur = { snap: snapshot(), dirty: true }; const p = App.redoStack.pop(); App.undoStack.push(cur); restore(p.snap); App.toast('已重做'); };

  function invalidate() { E.version++; N.clearCache(); S.clear(); ctxCache = null; }
  App.changed = function (what) {
    invalidate();
    if (App.ui.pending) App.ui.pending.dirty = true;
    App.pristine = false;
    if (what === 'value') { App.ui.dirty.add('props'); App.ui.dirty.add('status'); }
    else if (what === 'view') { App.ui.dirty.add('status'); }
    else App.refresh(what || 'all');
    App.requestRender();
  };
  App.refresh = function (what) {
    const d = App.ui.dirty;
    if (what === 'all') ['project', 'props', 'timeline', 'curve', 'nodes', 'status', 'canvas'].forEach((k) => d.add(k));
    else d.add(what);
    if (App.exportMode) flush();
  };
  App.requestRender = function () { needRender = true; };
  App.ctx = function () {
    const c = App.comp;
    if (!ctxCache || ctxCache.time !== App.time || ctxCache.project !== App.project || ctxCache.compId !== c.id) ctxCache = E.context(App.project, c.id, App.time);
    return ctxCache;
  };

  // ---------------- 时间与播放 ----------------
  App.setTime = function (t) {
    const comp = App.comp;
    App.time = U.clamp(t, 0, comp.duration);
    TL.update(); P.update(els.props); CU.update(); ND.update();
    App.ui.dirty.add('status');
    App.requestRender();
  };
  App.stepFrame = function (d) { const comp = App.comp; App.setTime((Math.round(App.time * comp.fps + 1e-6) + d) / comp.fps); };
  App.play = function () {
    if (App.playing) return;
    const comp = App.comp;
    if (App.time >= comp.workEnd - 1e-3) App.time = comp.workStart;
    App.playing = true; lastNow = performance.now();
    if (!App.exportMode) Tone.start(comp, App.time);
    TL.update();
  };
  App.pause = function () { if (!App.playing) return; App.playing = false; Tone.stop(); TL.update(); };
  App.togglePlay = function () { if (App.playing) App.pause(); else App.play(); };

  // ---------------- 渲染循环 ----------------
  function flush() {
    const d = App.ui.dirty;
    if (!d.size) return;
    if (d.has('project')) FM.Shell.renderProject(els.project);
    if (d.has('props')) P.render(els.props);
    if (d.has('timeline')) TL.render();
    if (d.has('curve')) CU.render();
    if (d.has('nodes')) ND.render();
    if (d.has('canvas')) { CV.resize(); }
    if (d.has('status')) FM.Shell.renderStatus(els.status);
    d.clear();
  }
  App.renderNow = function () {
    flush();
    const comp = App.comp;
    if (!comp) return;
    const t0 = performance.now();
    try { R.render(App.project, comp, App.time, App.view); } catch (e) { console.error(e); App.toast('渲染出错：' + e.message); }
    CV.draw();
    FM.Shell.renderStatus(els.status, performance.now() - t0);
    needRender = false;
  };
  function tick(now) {
    requestAnimationFrame(tick);
    if (App.exportMode) return;
    if (App.playing) {
      const comp = App.comp;
      let t = Tone.clock();
      if (t === null || Math.abs(t - App.time) > 0.5) t = App.time + Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      if (t >= comp.workEnd - 1e-4) {
        if (App.ui.loop) { t = comp.workStart; Tone.start(comp, t); }
        else { t = comp.workEnd; App.setTime(t); App.pause(); }
      }
      if (App.playing) App.setTime(t);
    }
    if (App.ui.dirty.size) flush();
    if (needRender) App.renderNow();
  }

  // ---------------- 选择 ----------------
  App.select = function (ids, additive) {
    let cur = App.sel.layerIds;
    if (additive) ids.forEach((id) => { if (cur.indexOf(id) < 0) cur.push(id); else if (ids.length === 1) cur = cur.filter((x) => x !== id); });
    else cur = ids.slice();
    cur = cur.filter((id) => M.layerById(App.comp, id));
    App.sel.layerIds = cur; App.sel.rows = []; App.sel.keys = [];
    App.ui.expanded = new Set(cur);
    App.ui.pathEdit = null;
    App.refresh('props'); App.refresh('timeline'); App.refresh('curve'); App.refresh('status');
    App.requestRender();
  };
  App.selectRows = function (keys, additive, keepKeys) {
    App.sel.rows = additive ? Array.from(new Set(App.sel.rows.concat(keys))) : keys.slice();
    if (!keepKeys) App.sel.keys = [];
    App.refresh('timeline'); App.refresh('curve'); App.refresh('props');
  };
  App.setTool = function (t) {
    if (CV.inPen() && t !== 'pen') CV.finishPen();
    App.tool = t;
    Object.keys(CV.toolBtns).forEach((k) => CV.toolBtns[k].classList.toggle('on', k === t));
    App.ui.dirty.add('status');
  };
  App.toast = function (msg) { FM.Shell.toast(msg); };

  // ---------------- 图层操作 ----------------
  App.layerMenu = function () {
    const items = Object.keys(M.LAYER_TYPES).map((k) => ({ label: '新建' + M.LAYER_TYPES[k], fn: () => { App.begin(); App.addLayer(k); App.changed(); App.end(); } }));
    items.push({ sep: true }, { label: '预合成所选图层…', key: 'Ctrl+Shift+C', fn: () => App.precomposeDialog() });
    return items;
  };
  App.addLayer = function (type, name) {
    const comp = App.comp, cx = comp.width / 2, cy = comp.height / 2;
    const L = M.layer(type, name);
    const set = (p, v) => { p.value = v; };
    switch (type) {
      case 'shape': set(L.transform.position, [cx, cy, 0]); break;
      case 'text': set(L.transform.position, [cx, cy, 0]); L.text.size.value = 200; L.text.content = '文字'; break;
      case 'null': set(L.transform.position, [cx, cy, 0]); break;
      case 'camera': set(L.transform.position, [cx, cy - 200, 1400]); set(L.transform.target, [cx, cy, 0]); break;
      case 'light': set(L.transform.position, [cx - 300, cy - 300, -700]); break;
      case 'geometry': {
        set(L.transform.position, [cx, cy, 0]);
        const ns = N.create(comp, 'solid', 60, 60, '实体'); ns.params.size.value = [300, 300, 300]; ns.params.bevel.value = 20;
        const nd = N.create(comp, 'display', 320, 60, '显示：' + L.name); nd.params.layerId.value = L.id; L.sourceNode = nd.id;
        N.connect(comp, ns, 'out', nd, 'in');
        break;
      }
      case 'particles': {
        set(L.transform.position, [cx, cy, 0]);
        const em = L.particles.emitters[0];
        em.source.type = 'point'; em.source.position.value = [0, 0, 0]; em.rate.value = 120; em.endTime.value = comp.duration; em.speed.value = 260; em.sizeStart.value = 8; em.sizeEnd.value = 2;
        break;
      }
      case 'tone': L.tone.notes = [{ t: +App.time.toFixed(3), d: 0.6, p: 60, v: 0.8 }]; break;
      case 'precomp': {
        const others = App.project.comps.filter((c) => c.id !== comp.id);
        if (!others.length) { App.toast('没有可引用的合成，请先新建合成'); return null; }
        L.compId = others[0].id; set(L.transform.position, [others[0].width / 2, others[0].height / 2, 0]);
        break;
      }
    }
    L.outPoint = comp.duration;
    comp.layers.unshift(L);
    M.assignIds(L, L.id);
    App.sel.layerIds = [L.id]; App.ui.expanded.add(L.id);
    return L;
  };
  App.deleteLayers = function (ids) {
    const comp = App.comp;
    ids = ids || App.sel.layerIds;
    if (!ids.length) return;
    App.begin();
    ids.forEach((id) => {
      const l = M.layerById(comp, id); if (!l) return;
      if (l.type === 'geometry' && l.sourceNode) N.removeNode(comp, l.sourceNode);
      comp.layers.forEach((o) => { if (o.parentId === id) App.setParent(o, l.parentId); if (o.trackMatte.layerId === id) { o.trackMatte.layerId = null; o.trackMatte.mode = 'none'; } });
      comp.layers = comp.layers.filter((x) => x.id !== id);
    });
    App.sel.layerIds = []; App.sel.rows = []; App.sel.keys = [];
    App.changed(); App.end();
  };
  App.duplicateLayers = function (ids) {
    const comp = App.comp;
    ids = ids || App.sel.layerIds;
    if (!ids.length) return;
    App.begin();
    const news = [];
    ids.forEach((id) => {
      const l = M.layerById(comp, id); if (!l) return;
      const c = M.cloneLayer(l);
      if (c.type === 'geometry' && l.sourceNode) {
        const g = comp.nodeGraph, src = g.nodes.find((n) => n.id === l.sourceNode);
        if (src) { const dn = U.clone(src); dn.id = U.uid('nd'); dn.x += 40; dn.y += 40; dn.name = src.name + ' 副本'; dn.params.layerId.value = c.id; c.sourceNode = dn.id; g.nodes.push(dn); }
      }
      const i = comp.layers.indexOf(l);
      comp.layers.splice(i, 0, c);
      M.assignIds(c, c.id);
      news.push(c.id);
    });
    App.sel.layerIds = news; App.ui.expanded = new Set(news);
    App.changed(); App.end();
  };
  App.moveLayer = function (ids, dir) {
    const comp = App.comp;
    ids = ids || App.sel.layerIds;
    if (!ids.length) return;
    App.begin();
    const set = new Set(ids);
    if (dir < 0) { for (let i = 1; i < comp.layers.length; i++) if (set.has(comp.layers[i].id) && !set.has(comp.layers[i - 1].id)) { const t = comp.layers[i - 1]; comp.layers[i - 1] = comp.layers[i]; comp.layers[i] = t; } }
    else { for (let i = comp.layers.length - 2; i >= 0; i--) if (set.has(comp.layers[i].id) && !set.has(comp.layers[i + 1].id)) { const t = comp.layers[i + 1]; comp.layers[i + 1] = comp.layers[i]; comp.layers[i] = t; } }
    App.changed(); App.end();
  };
  App.layerContextMenu = function (l) {
    return [
      { label: '复制图层', key: 'Ctrl+D', fn: () => App.duplicateLayers([l.id]) },
      { label: '删除图层', key: 'Delete', fn: () => App.deleteLayers([l.id]) },
      { sep: true },
      { label: '上移一层', fn: () => App.moveLayer([l.id], -1) },
      { label: '下移一层', fn: () => App.moveLayer([l.id], 1) },
      { sep: true },
      { label: '预合成…', key: 'Ctrl+Shift+C', fn: () => App.precomposeDialog([l.id]) },
      { label: l.type === 'text' ? '文字转为形状' : '创建形状图层', fn: () => App.textToShape(l) },
      { sep: true },
      { label: '切换三维图层', fn: () => App.commit(() => { l.threeD = !l.threeD; }) },
      { label: '切换运动模糊', fn: () => App.commit(() => { l.motionBlur = !l.motionBlur; }) },
      { label: '在当前时刻设置入点', key: '[', fn: () => App.commit(() => { l.inPoint = Math.min(App.time, E.outPoint(App.comp, l) - 0.01); }) },
      { label: '在当前时刻设置出点', key: ']', fn: () => App.commit(() => { l.outPoint = Math.max(App.time, (l.inPoint || 0) + 0.01); }) },
    ];
  };
  // 设定 / 更换 / 解除父级：保留当前画面
  App.setParent = function (layer, pid) {
    const comp = App.comp;
    if (pid) { let p = M.layerById(comp, pid), guard = 0; while (p && guard++ < 64) { if (p.id === layer.id) { App.toast('不能把图层设为自身或子层的父级'); return; } p = p.parentId ? M.layerById(comp, p.parentId) : null; } }
    const ctx = E.context(App.project, comp.id, App.time);
    const W = E.worldMatrix(ctx, layer);
    layer.parentId = pid || null;
    const ctx2 = E.context(App.project, comp.id, App.time);
    const PW = pid ? E.worldMatrix(ctx2, M.layerById(comp, pid)) : m4.id();
    const Lm = m4.mul(m4.invert(PW), W), d = m4.decompose(Lm);
    const anchor = E.val(ctx2, layer, layer.transform.anchor);
    const sc = layer.threeD ? d.scale : [d.scale[0], d.scale[1], 100], rot = layer.threeD ? d.rotation : [0, 0, d.rotation[2]];
    const off = m4.tp3(m4.compose([0, 0, 0], [0, 0, 0], sc, rot), anchor);
    A.setValue(layer.transform.position, App.time, V.add(d.position, off));
    A.setValue(layer.transform.scale, App.time, sc);
    A.setValue(layer.transform.rotation, App.time, rot);
  };
  App.textToShape = function (l) {
    if (l.type !== 'text') return;
    const comp = App.comp, ctx = App.ctx();
    App.begin();
    const cs = FM.T.textContours(ctx, l.text);
    const nl = M.layer('shape', l.name + ' 形状');
    nl.threeD = l.threeD; nl.inPoint = l.inPoint; nl.outPoint = l.outPoint; nl.parentId = l.parentId; nl.blend = l.blend; nl.transform = U.clone(l.transform); nl.label = l.label;
    nl.contents = [M.shapeItem('path', '字形轮廓'), M.shapeItem('fill', '填充 1')];
    nl.contents[0].path.value = FM.G.contoursToPath(cs);
    nl.contents[1].color.value = U.clone(l.text.fill.value);
    const i = comp.layers.indexOf(l);
    comp.layers.splice(i, 0, nl);
    M.assignIds(nl, nl.id);
    App.sel.layerIds = [nl.id];
    App.changed(); App.end();
    App.toast('已把字形轮廓转为形状图层（可参与布尔、形变与挤出）');
  };
  // 原位预合成
  App.precompose = function (ids, name) {
    const comp = App.comp;
    const layers = comp.layers.filter((l) => ids.indexOf(l.id) >= 0);
    if (!layers.length) return;
    App.begin();
    const nc = M.comp(name || '预合成 ' + (App.project.comps.length), comp.width, comp.height, comp.fps, comp.duration);
    nc.bgColor = [0, 0, 0, 0]; nc.workStart = comp.workStart; nc.workEnd = comp.workEnd;
    nc.motionBlur = U.clone(comp.motionBlur);
    const set = new Set(ids), g = comp.nodeGraph;
    const moved = new Set();
    const moveNode = (n) => { if (moved.has(n.id)) return; moved.add(n.id); g.nodes.forEach((x) => { if (x.id === n.id) x._m = true; }); nc.nodeGraph.nodes.push(n); };
    const consumers = g.nodes.filter((n) => n.type === 'display' || n.type === 'emit' || n.type === 'collide');
    consumers.forEach((n) => {
      const lid = n.params.layerId ? n.params.layerId.value : null;
      if (!set.has(lid)) return;
      const up = (nd, guard) => { if (!nd || guard > 60) return; moveNode(nd); g.edges.filter((e) => e.to === nd.id).forEach((e) => { const p = g.nodes.find((x) => x.id === e.from); if (p) up(p, guard + 1); }); };
      up(n, 0);
    });
    const fids = new Set();
    nc.nodeGraph.nodes.forEach((n) => { if (n.params.fieldId && n.params.fieldId.value) fids.add(n.params.fieldId.value); });
    nc.fields = comp.fields.filter((f) => fids.has(f.id)).map((f) => U.clone(f));
    nc.nodeGraph.edges = g.edges.filter((e) => moved.has(e.from) && moved.has(e.to));
    g.nodes = g.nodes.filter((n) => !moved.has(n.id));
    g.edges = g.edges.filter((e) => !moved.has(e.from) && !moved.has(e.to));
    const ctx = E.context(App.project, comp.id, App.time);
    layers.forEach((l) => { if (l.parentId && !set.has(l.parentId)) { const W = E.worldMatrix(ctx, l); l.parentId = null; bakeWorld(l, W); } });
    nc.layers = comp.layers.filter((l) => set.has(l.id));
    comp.layers = comp.layers.filter((l) => !set.has(l.id));
    const camL = E.cameraLayer(comp);
    if (camL && nc.layers.some((l) => l.threeD)) { const c = M.cloneLayer(camL, '摄像机'); c.parentId = null; nc.layers.push(c); }
    const pl = M.layer('precomp', nc.name);
    pl.compId = nc.id; pl.transform.position.value = [0, 0, 0]; pl.startTime = 0;
    pl.inPoint = Math.min.apply(null, nc.layers.map((l) => l.inPoint || 0));
    pl.outPoint = Math.max.apply(null, nc.layers.map((l) => E.outPoint(comp, l)));
    pl.motionBlur = nc.layers.some((l) => l.motionBlur); pl.label = nc.layers[0].label;
    const idx = comp.layers.length ? Math.min.apply(null, ids.map((id) => comp.layers.findIndex((x) => x.id === id)).filter((i) => i >= 0).concat([comp.layers.length])) : 0;
    comp.layers.splice(Math.max(0, idx), 0, pl);
    comp.layers.forEach((o) => { if (o.parentId && set.has(o.parentId)) App.setParent(o, pl.id); if (o.trackMatte.layerId && set.has(o.trackMatte.layerId)) { o.trackMatte.layerId = pl.id; } });
    App.project.comps.push(nc);
    M.revive(App.project);
    App.sel.layerIds = [pl.id]; App.ui.expanded = new Set([pl.id]);
    App.changed(); App.end();
    App.toast('已原位预合成：' + nc.name);
  };
  function bakeWorld(layer, W) {
    const d = m4.decompose(W), T = layer.transform;
    const anchor = T.anchor.value, sc = layer.threeD ? d.scale : [d.scale[0], d.scale[1], 100], rot = layer.threeD ? d.rotation : [0, 0, d.rotation[2]];
    const off = m4.tp3(m4.compose([0, 0, 0], [0, 0, 0], sc, rot), anchor);
    A.setValue(T.position, App.time, V.add(d.position, off)); A.setValue(T.scale, App.time, sc); A.setValue(T.rotation, App.time, rot);
  }
  App.precomposeDialog = function (ids) {
    ids = ids || App.sel.layerIds;
    if (!ids.length) { App.toast('请先选择要预合成的图层'); return; }
    D.prompt('预合成名称', '预合成 ' + App.project.comps.length, (v) => { if (v !== null) App.precompose(ids, v || undefined); });
  };

  // ---------------- 属性面板里的增删改 ----------------
  App.moveItem = function (layer, g, dir) {
    App.begin();
    const swap = (arr, i) => { const j = i + dir; if (j < 0 || j >= arr.length) return; const t = arr[i]; arr[i] = arr[j]; arr[j] = t; };
    if (g.itemIndex !== undefined && layer.contents) swap(layer.contents, g.itemIndex);
    else if (g.fxIndex !== undefined) swap(layer.effects, g.fxIndex);
    App.changed(); App.end();
  };
  App.removeItem = function (layer, g) {
    App.begin();
    if (g.itemIndex !== undefined && layer.contents) layer.contents.splice(g.itemIndex, 1);
    else if (g.fxIndex !== undefined) layer.effects.splice(g.fxIndex, 1);
    else if (g.maskIndex !== undefined) layer.masks.splice(g.maskIndex, 1);
    else if (g.animIndex !== undefined) layer.animators.splice(g.animIndex, 1);
    else if (g.emitterIndex !== undefined) layer.particles.emitters.splice(g.emitterIndex, 1);
    else if (g.attractorIndex !== undefined) layer.particles.attractors.splice(g.attractorIndex, 1);
    else if (g.colliderIndex !== undefined) layer.particles.colliders.splice(g.colliderIndex, 1);
    App.changed(); App.end();
  };
  App.addEffect = function (layer, type) { App.begin(); layer.effects.push(M.effect(type)); App.changed(); App.end(); };
  App.addMask = function (layer, shape) {
    App.begin();
    const comp = App.comp, mk = M.mask(shape, { rect: '矩形蒙版', ellipse: '椭圆蒙版', path: '路径蒙版' }[shape]);
    const ctx = App.ctx(), W = E.worldMatrix(ctx, layer), c = m4.tp3(m4.invert(W), [comp.width / 2, comp.height / 2, 0]);
    if (shape === 'path') { mk.path.value = M.ellipsePath(c[0], c[1], 400, 300); mk.shape = 'path'; }
    else { mk.center.value = [c[0], c[1]]; mk.size.value = [Math.min(600, comp.width * 0.4), Math.min(400, comp.height * 0.4)]; }
    layer.masks.push(mk);
    App.changed(); App.end();
  };
  App.addContent = function (layer, type) {
    App.begin();
    const it = M.shapeItem(type, FM.Props.TYPE_NAMES[type] + ' ' + (layer.contents.filter((x) => x.type === type).length + 1));
    let idx = layer.contents.length;
    if (type === 'fill' || type === 'stroke') { const first = layer.contents.findIndex((x) => x.type === 'fill' || x.type === 'stroke'); if (first >= 0) idx = first; }
    else if (type === 'trim' || type === 'repeater' || type === 'merge' || type === 'offset' || type === 'transform') { const first = layer.contents.findIndex((x) => ['fill', 'stroke'].indexOf(x.type) >= 0); if (first >= 0) idx = first; }
    layer.contents.splice(idx, 0, it);
    App.changed(); App.end();
  };
  App.addAnimator = function (layer) {
    App.begin();
    layer.animators.push({ id: U.uid('an'), name: '动画器', enabled: true, selector: { mode: 'char', start: M.prop(0), end: M.prop(100), offset: M.prop(0), softness: M.prop(0) }, props: { position: M.prop([0, 0, 0]), rotation: M.prop(0), scale: M.prop([100, 100, 100]), opacity: M.prop(100) } });
    App.changed(); App.end();
  };
  App.addEmitter = function (layer) { App.begin(); const em = U.clone(layer.particles.emitters[0]); em.id = U.uid('em'); em.name = '发射器 ' + (layer.particles.emitters.length + 1); em.source = U.clone(layer.particles.emitters[0].source); em.region = U.clone(layer.particles.emitters[0].region); layer.particles.emitters.push(em); App.changed(); App.end(); };
  App.addAttractor = function (layer) { App.begin(); layer.particles.attractors.push({ id: U.uid('at'), name: '吸引/排斥 ' + (layer.particles.attractors.length + 1), position: M.prop([App.comp.width / 2, App.comp.height / 2, 0]), strength: M.prop(600), radius: M.prop(600) }); App.changed(); App.end(); };
  App.addCollider = function (layer) { App.begin(); layer.particles.colliders.push({ id: U.uid('cl'), name: '碰撞体 ' + (layer.particles.colliders.length + 1), nodeId: null, bounce: M.prop(0.4), friction: M.prop(0.2), hitColor: M.prop([1, 0.4, 0.1, 1]), hitColorMix: M.prop(0.3), hitLife: M.prop(1), secondary: { enabled: false, count: M.prop(2), speed: M.prop(300), life: M.prop(0.4), size: M.prop(0.5) } }); App.changed(); App.end(); };
  App.editPath = function (layer, key) { App.ui.pathEdit = { layerId: layer.id, key: key, sel: null }; App.select([layer.id]); App.requestRender(); App.toast('路径编辑：拖动节点与手柄；双击线段插入节点；Delete 删除节点；Esc 退出'); };

  // ---------------- 关键帧操作 ----------------
  function selKeyObjs() {
    const comp = App.comp, out = [];
    App.sel.keys.forEach((s) => { const r = P.resolve(comp, s.key); if (r && r.prop.keys[s.index]) out.push({ key: s.key, prop: r.prop, index: s.index, k: r.prop.keys[s.index] }); });
    return out;
  }
  App.keyEase = function (kind) {
    const objs = selKeyObjs();
    if (!objs.length) { App.toast('请先在时间轴中选中关键帧'); return; }
    App.begin();
    objs.forEach((o) => {
      if (kind === 'ease') A.easeInOut(o.k);
      else if (kind === 'linear') A.linearKey(o.k);
      else if (kind === 'hold') A.holdKey(o.k);
      else if (kind === 'in') o.k.in = { type: 'bezier', x: 1 / 3, y: 0 };
      else if (kind === 'out') o.k.out = { type: 'bezier', x: 1 / 3, y: 0 };
    });
    App.changed(); App.end();
  };
  App.copyKeys = function () {
    const objs = selKeyObjs();
    if (!objs.length) { App.clip = { type: 'layers', ids: App.sel.layerIds.slice() }; return; }
    const t0 = Math.min.apply(null, objs.map((o) => o.k.t));
    App.clip = { type: 'keys', items: objs.map((o) => ({ key: o.key, t: o.k.t - t0, k: U.clone(o.k) })) };
    App.toast('已复制 ' + objs.length + ' 个关键帧');
  };
  App.pasteKeys = function () {
    const c = App.clip;
    if (!c) return;
    if (c.type === 'layers') { const comp = App.comp; App.begin(); const news = []; c.ids.forEach((id) => { const l = M.layerById(comp, id); if (!l) return; const n = M.cloneLayer(l); comp.layers.splice(comp.layers.indexOf(l), 0, n); M.assignIds(n, n.id); news.push(n.id); }); App.sel.layerIds = news; App.changed(); App.end(); return; }
    App.begin();
    const news = [];
    c.items.forEach((it) => {
      const r = P.resolve(App.comp, it.key); if (!r) return;
      const k = U.clone(it.k); k.t = Math.max(0, App.time + it.t);
      const i = A.keyIndexAt(r.prop, k.t);
      if (i >= 0) r.prop.keys[i] = k; else A.insertKey(r.prop, k);
      news.push({ key: it.key, index: r.prop.keys.indexOf(k) });
    });
    App.sel.keys = news;
    App.changed(); App.end();
  };
  App.deleteKeys = function () {
    const objs = selKeyObjs();
    if (!objs.length) return false;
    App.begin();
    const byProp = new Map();
    objs.forEach((o) => { if (!byProp.has(o.prop)) byProp.set(o.prop, []); byProp.get(o.prop).push(o.index); });
    byProp.forEach((idx, prop) => { idx.sort((a, b) => b - a).forEach((i) => prop.keys.splice(i, 1)); });
    App.sel.keys = [];
    App.changed(); App.end();
    return true;
  };
  App.stretchKeys = function (factor, anchor) {
    const objs = selKeyObjs();
    if (!objs.length) { App.toast('请先选中关键帧'); return; }
    const t0 = anchor === undefined ? Math.min.apply(null, objs.map((o) => o.k.t)) : anchor;
    App.begin();
    objs.forEach((o) => { o.k.t = Math.max(0, t0 + (o.k.t - t0) * factor); });
    const seen = new Set(); objs.forEach((o) => { if (!seen.has(o.prop)) { seen.add(o.prop); o.prop.keys.sort((a, b) => a.t - b.t); } });
    App.changed(); App.end();
  };
  App.stretchKeysDialog = function () { D.prompt('按比例拉伸所选关键帧的时间（倍数，例如 1.5）', '1.5', (v) => { const f = parseFloat(v); if (isFinite(f) && f > 0) App.stretchKeys(f); }); };

  // ---------------- 合成 / 工程 ----------------
  App.newComp = function () {
    D.prompt('新建合成名称', '合成 ' + (App.project.comps.length + 1), (v) => {
      if (v === null) return;
      App.begin();
      const c = M.comp(v || '合成', 1920, 1080, 30, 10);
      App.project.comps.push(c); App.project.activeCompId = c.id;
      App.sel.layerIds = []; App.time = 0;
      App.changed(); App.end();
    });
  };
  App.openComp = function (id) { App.project.activeCompId = id; App.sel.layerIds = []; App.sel.rows = []; App.sel.keys = []; App.time = 0; App.ui.expanded = new Set(); ctxCache = null; App.view.autoFit = true; App.refresh('all'); App.requestRender(); };
  App.duplicateComp = function (id) {
    App.begin();
    const c = U.clone(M.compById(App.project, id));
    const remap = {};
    const re = (o) => { if (Array.isArray(o)) return o.map(re); if (o && typeof o === 'object') { const r = {}; for (const k in o) if (k[0] !== '_') r[k] = re(o[k]); if (r.id && /^(L|fx|mk|em|fd|nd|eg|at|cl|pin)_/.test(r.id)) { remap[r.id] = U.uid(r.id.split('_')[0]); r.id = remap[r.id]; } return r; } return o; };
    const nc = re(c); nc.id = U.uid('C'); nc.name = c.name + ' 副本';
    const fix = (o) => { if (Array.isArray(o)) o.forEach(fix); else if (o && typeof o === 'object') { for (const k in o) { if ((k === 'parentId' || k === 'layerId' || k === 'nodeId' || k === 'sourceNode' || k === 'emitterId' || k === 'colliderId') && remap[o[k]]) o[k] = remap[o[k]]; else fix(o[k]); } } };
    fix(nc); nc.layers.forEach((l) => { if (l.trackMatte && remap[l.trackMatte.layerId]) l.trackMatte.layerId = remap[l.trackMatte.layerId]; if (l.compId) l.compId = M.compById(App.project, l.compId) ? l.compId : null; });
    App.project.comps.push(nc);
    M.revive(App.project);
    App.changed(); App.end();
  };
  App.deleteComp = function (id) {
    if (App.project.comps.length <= 1) { App.toast('至少保留一个合成'); return; }
    D.confirm('删除合成', '确定删除这个合成及其引用吗？', (ok) => {
      if (!ok) return;
      App.begin();
      App.project.comps = App.project.comps.filter((c) => c.id !== id);
      App.project.comps.forEach((c) => c.layers.forEach((l) => { if (l.type === 'precomp' && l.compId === id) l.compId = null; }));
      if (App.project.activeCompId === id) App.project.activeCompId = App.project.comps[0].id;
      App.sel.layerIds = [];
      App.changed(); App.end();
    });
  };
  App.loadDemo = function (silent) {
    App.pause();
    App.project = Demo.build();
    App.time = 0; App.sel = { layerIds: [], rows: [], keys: [] }; App.ui.expanded = new Set(); App.ui.pathEdit = null; App.ui.collapsed = new Set();
    App.undoStack.length = 0; App.redoStack.length = 0; App.ui.pending = null;
    App.view.mode = 'camera'; App.view.freeCam = null; App.view.autoFit = true; App.view.gizmos = true;
    const block = M.layerById(App.project.comps[0], null);
    void block;
    App.pristine = true;
    // 默认选中「字块」图层，便于在时间轴与属性面板看到关键帧
    const comp = App.project.comps[0];
    const pick = comp.layers.find((l) => l.name === '字块') || comp.layers[0];
    if (pick) { App.sel.layerIds = [pick.id]; App.ui.expanded.add(pick.id); }
    invalidate();
    TL.fit();
    App.refresh('all'); App.requestRender();
    if (!silent) App.toast('已载入示例工程「锻字」');
  };
  App.newProject = function () {
    D.confirm('新建工程', '将清空当前工程（可用撤销恢复），确定吗？', (ok) => {
      if (!ok) return;
      App.begin();
      App.pause();
      App.project = M.project(); M.revive(App.project);
      App.time = 0; App.sel = { layerIds: [], rows: [], keys: [] }; App.ui.expanded = new Set(); App.ui.pathEdit = null;
      invalidate();
      App.changed(); App.end();
      TL.fit();
    });
  };
  App.save = function () {
    try { localStorage.setItem('anvil-motion-project', M.serialize(App.project)); App.toast('工程已保存到浏览器（文件 > 导出工程文件 可另存为文件）'); }
    catch (e) { App.toast('保存失败：' + e.message); }
  };
  App.exportFile = function () {
    const blob = new Blob([M.serialize(App.project)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (App.project.name || '工程') + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    App.toast('已导出工程文件');
  };
  App.importFile = function () {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { App.begin(); App.pause(); App.project = M.deserialize(r.result); App.time = 0; App.sel = { layerIds: [], rows: [], keys: [] }; App.ui.expanded = new Set(); invalidate(); App.changed(); App.end(); TL.fit(); App.toast('已打开工程：' + (App.project.name || '')); } catch (e) { App.toast('文件无法解析：' + e.message); } }; r.readAsText(f); };
    inp.click();
  };
  App.openSaved = function () {
    let s = null; try { s = localStorage.getItem('anvil-motion-project'); } catch (e) { /* 无存储 */ }
    if (!s) { App.toast('没有已保存的工程'); return; }
    try { App.begin(); App.pause(); App.project = M.deserialize(s); App.time = 0; App.sel = { layerIds: [], rows: [], keys: [] }; invalidate(); App.changed(); App.end(); TL.fit(); App.toast('已打开保存的工程'); } catch (e) { App.toast('保存的工程无法解析'); }
  };
  App.showTab = function (tab) { App.ui.tab = tab; FM.Shell.syncTabs(); App.refresh(tab === 'nodes' ? 'nodes' : tab === 'curve' ? 'curve' : 'timeline'); };

  // ---------------- 快捷键 ----------------
  function onKey(e) {
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key;
    if (k === ' ') { e.preventDefault(); if (!e.repeat) App.togglePlay(); return; }
    if (k === 'Home') { App.setTime(0); return; }
    if (k === 'End') { App.setTime(App.comp.duration); return; }
    if (k === 'PageUp') { e.preventDefault(); App.stepFrame(1); return; }
    if (k === 'PageDown') { e.preventDefault(); App.stepFrame(-1); return; }
    if (k === 'F9') { e.preventDefault(); App.keyEase(e.shiftKey && ctrl ? 'out' : e.shiftKey ? 'in' : 'ease'); return; }
    if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) App.redo(); else App.undo(); return; }
    if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); App.redo(); return; }
    if (ctrl && e.shiftKey && k.toLowerCase() === 'c') { e.preventDefault(); App.precomposeDialog(); return; }
    if (ctrl && k.toLowerCase() === 'd') { e.preventDefault(); if (App.ui.tab === 'nodes' && ND.sel.size) ND.duplicate(); else App.duplicateLayers(); return; }
    if (ctrl && k.toLowerCase() === 'c') { App.copyKeys(); return; }
    if (ctrl && k.toLowerCase() === 'v') { App.pasteKeys(); return; }
    if (ctrl && k.toLowerCase() === 'x') { App.copyKeys(); if (!App.deleteKeys()) App.deleteLayers(); return; }
    if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); App.select(App.comp.layers.map((l) => l.id)); return; }
    if (ctrl && k.toLowerCase() === 's') { e.preventDefault(); App.save(); return; }
    if (ctrl && k === '0') { CV.fit(); return; }
    if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); App.view.zoom *= 1.25; App.view.autoFit = false; App.requestRender(); return; }
    if (ctrl && k === '-') { e.preventDefault(); App.view.zoom /= 1.25; App.view.autoFit = false; App.requestRender(); return; }
    if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault();
      if (App.ui.tab === 'nodes' && (ND.sel.size || true) && document.activeElement && document.activeElement.closest && document.activeElement.closest('.nd-wrap')) { ND.removeSel(); return; }
      if (App.ui.pathEdit && CV.deletePathNode()) return;
      if (App.deleteKeys()) return;
      App.deleteLayers();
      return;
    }
    if (k === 'Escape') { if (CV.inPen()) CV.cancelPen(); else if (App.ui.pathEdit) { App.ui.pathEdit = null; App.requestRender(); } else App.setTool('select'); return; }
    if (k === 'Enter') { if (CV.inPen()) CV.finishPen(); return; }
    if (k === '[') { App.commit(() => { App.sel.layerIds.forEach((id) => { const l = M.layerById(App.comp, id); if (l) l.inPoint = Math.min(App.time, E.outPoint(App.comp, l) - 0.01); }); }); return; }
    if (k === ']') { App.commit(() => { App.sel.layerIds.forEach((id) => { const l = M.layerById(App.comp, id); if (l) l.outPoint = Math.max(App.time, (l.inPoint || 0) + 0.01); }); }); return; }
    if (e.altKey && k === '=') { e.preventDefault(); const key = App.sel.rows[0]; if (key) { const r = P.resolve(App.comp, key); if (r) { App.commit(() => { r.prop.expression = r.prop.expression ? '' : 'value'; }); } } return; }
    if (ctrl || e.altKey) return;
    const tools = { v: 'select', h: 'hand', z: 'zoom', y: 'anchor', g: 'pen', q: 'rect', w: 'ellipse', t: 'text', p: 'pin', c: 'orbit' };
    if (tools[k.toLowerCase()]) { App.setTool(tools[k.toLowerCase()]); return; }
    if (k.toLowerCase() === 'u') { App.sel.layerIds.forEach((id) => App.ui.expanded.add(id)); App.refresh('timeline'); }
  }

  // ---------------- 初始化 ----------------
  App.init = function () {
    els.project = document.getElementById('p-project');
    els.props = document.getElementById('p-props');
    els.status = document.getElementById('statusbar');
    FM.Shell.init(document.getElementById('menubar'), document.getElementById('tabs'));
    TL.init(document.getElementById('p-timeline'));
    CU.init(document.getElementById('p-curve'));
    ND.init(document.getElementById('p-nodes'));
    CV.init(document.getElementById('p-canvas'));
    const tlRoot = document.getElementById('p-timeline');
    tlRoot.addEventListener('mousedown', TL.keyDown, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === ' ' && !(e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) { CV.setSpace(true); }
      onKey(e);
    });
    document.addEventListener('keyup', (e) => { if (e.key === ' ') CV.setSpace(false); });
    window.addEventListener('resize', () => { CV.resize(); App.refresh('timeline'); });
    // 首次交互后允许出声
    const unlock = () => { Tone.ensure(); window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); };
    window.addEventListener('pointerdown', unlock, true); window.addEventListener('keydown', unlock, true);
    App.setTool('select');
    App.loadDemo(true);
    setTimeout(() => { CV.resize(); TL.fit(); App.renderNow(); }, 30);
    requestAnimationFrame(tick);
  };

  // ---------------- 逐帧导出接口 ----------------
  const raf2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.videoExport = {
    runs: ['demo'],
    async begin(runId, opts) {
      const fps = (opts && opts.fps) || 30;
      if (runId !== 'demo') throw new Error('未知的导出段：' + runId);
      App.pause(); Tone.stop();
      if (!App.pristine || App.project.comps[0].name !== '锻字') { App.undoStack.push({ snap: snapshot(), dirty: true }); App.loadDemo(true); }
      App.exportMode = true;
      await raf2();
      const comp = App.comp;
      // 预先完成整段模拟与字形准备
      comp.layers.forEach((l) => { if (l.type === 'particles') { try { S.sample(App.project, comp, l, comp.duration); } catch (e) { console.warn(e); } } });
      App.setTime(0);
      App.renderNow();
      await raf2();
      return { frames: Math.round(comp.duration * fps) };
    },
    async frame(i) {
      const fps = App._fps || 30;
      App.setTime(i / fps);
      App.renderNow();
      await raf2();
      return true;
    },
    async end() { App.exportMode = false; App.setTime(0); App.renderNow(); return true; },
  };
  window.App = App;
  const origBegin = window.videoExport.begin;
  window.videoExport.begin = async function (runId, opts) { App._fps = (opts && opts.fps) || 30; return origBegin(runId, opts); };
})();
