/* 合成画布：WebGL 画面 + 辅助元素叠加层（选择框、运动路径、控制点、网格、场范围、光源、摄像机）与直接编辑工具 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, G = FM.G, T = FM.T, N = FM.N, Mesh = FM.Mesh, R = FM.R, D = FM.DOM, Shape = FM.Shape, P = FM.Props;
  const m4 = U.m4, V = U.v3;
  const CV = FM.Canvas = {};
  let wrap, stage, glc, ovc, oc, toolBar, zoomLabel, viewSel, W = 800, H = 500, dpr = 1;
  let handles = [], drag = null, hover = null, spaceDown = false, pen = null, lastClick = 0;
  const COL = { sel: '#4da3ff', path: '#ffd166', gizmo: '#9aa4b2', x: '#ff5d73', y: '#3ddc97', z: '#4da3ff', field: '#c77dff', light: '#ffd166', cam: '#5ad1e6' };

  CV.init = function (container) {
    wrap = container;
    toolBar = D.add(wrap, 'div', 'cv-tools');
    const tools = [['select', 'select', '选择 / 移动 / 旋转 / 缩放（V）'], ['hand', 'hand', '平移视图（H，或按住空格拖动）'], ['zoom', 'zoom', '缩放（Z）'], ['anchor', 'anchor', '锚点（Y）：单独移动锚点时图层位置不变'], ['pen', 'pen', '钢笔：绘制贝塞尔路径（G）'], ['rect', 'rect', '矩形（Q）'], ['ellipse', 'ellipse', '椭圆（W）'], ['text', 'text', '文字（T）'], ['pin', 'pin', '图钉：点击三维几何体添加图钉（P）'], ['orbit', 'orbit', '环绕三维视图（C）']];
    CV.toolBtns = {};
    tools.forEach((t) => { const b = D.btn(toolBar, t[1], t[2], 'tool'); D.on(b, 'click', () => App.setTool(t[0])); CV.toolBtns[t[0]] = b; });
    const right = D.add(toolBar, 'div', 'cv-right');
    viewSel = D.add(right, 'select', 'sel');
    [['camera', '活动摄像机'], ['free', '自由视角']].forEach((o) => { const op = D.add(viewSel, 'option', null, o[1]); op.value = o[0]; });
    D.on(viewSel, 'change', () => { App.view.mode = viewSel.value; if (App.view.mode === 'free' && !App.view.freeCam) CV.initFreeCam(); App.changed('view'); });
    const gz = D.btn(right, 'three', '显示 / 隐藏辅助元素', 'on'); D.on(gz, 'click', () => { App.view.gizmos = !App.view.gizmos; gz.classList.toggle('on', App.view.gizmos); App.requestRender(); });
    const ck = D.btn(right, 'mask', '透明网格背景', 'on'); D.on(ck, 'click', () => { App.view.checker = !App.view.checker; ck.classList.toggle('on', App.view.checker); App.requestRender(); });
    const fit = D.add(right, 'button', 'btn mini', '适应'); D.on(fit, 'click', () => CV.fit());
    zoomLabel = D.add(right, 'span', 'cv-zoom', '100%');
    stage = D.add(wrap, 'div', 'cv-stage');
    glc = D.add(stage, 'canvas', 'gl-canvas');
    ovc = D.add(stage, 'canvas', 'ov-canvas');
    oc = ovc.getContext('2d');
    R.init(glc);
    D.on(ovc, 'mousedown', onDown);
    D.on(ovc, 'mousemove', onMove);
    D.on(ovc, 'mouseup', onUp);
    D.on(ovc, 'dblclick', onDbl);
    D.on(ovc, 'wheel', onWheel, { passive: false });
    D.on(ovc, 'contextmenu', (e) => { e.preventDefault(); const l = hitTest(e.offsetX, e.offsetY); if (l) { App.select([l.id]); const r = ovc.getBoundingClientRect(); D.menu(App.layerContextMenu(l), e.clientX, e.clientY); } });
    CV.fit();
  };
  CV.glCanvas = () => glc;
  CV.setSpace = (v) => { spaceDown = v; };
  CV.fit = function () {
    const comp = App.comp; if (!comp || !stage) return;
    const r = stage.getBoundingClientRect();
    App.view.fit = Math.min((r.width - 48) / comp.width, (r.height - 48) / comp.height);
    App.view.zoom = App.view.fit; App.view.panX = 0; App.view.panY = 0;
    App.requestRender();
  };
  CV.resize = function () {
    const r = stage.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    glc.width = Math.round(W * dpr); glc.height = Math.round(H * dpr);
    ovc.width = Math.round(W * dpr); ovc.height = Math.round(H * dpr);
    App.view.dpr = dpr;
    const comp = App.comp;
    if (comp) { App.view.fit = Math.min((W - 48) / comp.width, (H - 48) / comp.height); if (App.view.autoFit !== false) { App.view.zoom = App.view.fit; } }
    App.requestRender();
  };
  CV.initFreeCam = function () {
    const ctx = App.ctx(), comp = App.comp;
    const cam = E.cameraState(ctx, E.cameraLayer(comp));
    const d = V.sub(cam.eye, cam.target), r = V.len(d);
    const az = Math.atan2(d[0], d[2]), el = Math.asin(U.clamp(-d[1] / r, -1, 1));
    App.view.freeCam = { target: cam.target.slice(), r: r, az: az, el: el, fov: cam.fov, focus: cam.focus, aperture: 0 };
    CV.syncFreeCam();
  };
  CV.syncFreeCam = function () {
    const f = App.view.freeCam, ce = Math.cos(f.el);
    const eye = [f.target[0] + Math.sin(f.az) * ce * f.r, f.target[1] - Math.sin(f.el) * f.r, f.target[2] + Math.cos(f.az) * ce * f.r];
    f.eye = eye;
  };

  // ---------------- 坐标换算 ----------------
  function inv(m) { return m4.invert(m); }
  function screenToWorld2(sx, sy) { const p = R.unproject2(sx, sy); return [p[0], p[1], 0]; }
  function layerMatrix(layer) { return E.worldMatrix(App.ctx(), layer); }
  function parentMatrix(layer) { const p = layer.parentId ? M.layerById(App.comp, layer.parentId) : null; return p ? E.worldMatrix(App.ctx(), p) : m4.id(); }
  function toLocal(layer, world) { return m4.tp3(inv(layerMatrix(layer)), world); }
  function screenToLayer(layer, sx, sy) {
    if (!layer.threeD) return toLocal(layer, screenToWorld2(sx, sy));
    const W = layerMatrix(layer), n = V.norm(m4.td(W, [0, 0, 1])), o = [W[12], W[13], W[14]];
    const ray = R.ray(sx, sy), den = V.dot(ray.d, n);
    if (Math.abs(den) < 1e-6) return null;
    const t = V.dot(V.sub(o, ray.o), n) / den;
    if (t < 0) return null;
    return toLocal(layer, V.addScaled(ray.o, ray.d, t));
  }
  function worldToScreen(layer, p) { return layer.threeD ? R.project(p) : R.project2(p); }
  function layerLocalToScreen(layer, p) { const w = m4.tp3(layerMatrix(layer), p); return worldToScreen(layer, w); }
  function camPlanePoint(sx, sy, through) {
    const cam = R.info.cam, n = V.norm(V.sub(cam.target, cam.eye)), ray = R.ray(sx, sy), den = V.dot(ray.d, n);
    if (Math.abs(den) < 1e-6) return null;
    const t = V.dot(V.sub(through, ray.o), n) / den;
    return V.addScaled(ray.o, ray.d, t);
  }
  function contentBBox(layer) {
    const ctx = App.ctx();
    if (layer.type === 'shape') {
      const items = Shape.build(ctx, layer); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      items.forEach((it) => { const pts = it.kind === 'fill' ? it.pts : it.contours.reduce((a, c) => a.concat(c.pts), []); pts.forEach((p) => { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }); });
      return isFinite(x0) ? { x0: x0, y0: y0, x1: x1, y1: y1 } : null;
    }
    if (layer.type === 'text') { const lay = T.layout(ctx, layer); return lay.chars.length ? { x0: lay.bbox.x0, y0: lay.bbox.y0, x1: lay.bbox.x1, y1: lay.bbox.y1 } : null; }
    if (layer.type === 'precomp') { const sc = M.compById(App.project, layer.compId); return sc ? { x0: 0, y0: 0, x1: sc.width, y1: sc.height } : null; }
    return null;
  }
  function geoBBoxWorld(layer) { const g = N.layerGeometry(App.ctx(), App.comp, layer); return g && g.mesh.idx.length ? Mesh.bbox(g.mesh) : null; }

  // ---------------- 命中测试 ----------------
  function pointInItems(items, x, y, tol) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === 'fill') { if (G.pointInContours(x, y, [{ pts: it.pts, closed: true }])) return true; }
      else for (const c of it.contours) {
        const pts = c.pts, n = pts.length, segs = c.closed ? n : n - 1;
        for (let k = 0; k < segs; k++) { const a = pts[k], b = pts[(k + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0; t = U.clamp(t, 0, 1); if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) <= it.width / 2 + tol) return true; }
      }
    }
    return false;
  }
  function hitTest(sx, sy) {
    const comp = App.comp, ctx = App.ctx(), tol = 4 / App.view.zoom;
    const geoLayers = comp.layers.filter((l) => l.type === 'geometry' && E.layerVisible(ctx, l) && !l.locked);
    const meshes = geoLayers.map((l) => N.layerGeometry(ctx, comp, l)).filter((g) => g && g.mesh.idx.length).map((g) => g.mesh);
    let pick = null;
    if (meshes.length && R.info.vp) pick = R.pick(sx, sy, meshes);
    for (const layer of comp.layers) {
      if (layer.locked || !E.layerVisible(ctx, layer)) continue;
      if (layer.type === 'geometry') {
        if (pick && pick.mesh === (N.layerGeometry(ctx, comp, layer) || {}).mesh) return layer;
        continue;
      }
      if (layer.type === 'shape' || layer.type === 'text' || layer.type === 'precomp') {
        const lp = screenToLayer(layer, sx, sy);
        if (!lp) continue;
        if (layer.type === 'precomp') { const bb = contentBBox(layer); if (bb && lp[0] >= bb.x0 && lp[0] <= bb.x1 && lp[1] >= bb.y0 && lp[1] <= bb.y1) return layer; continue; }
        const items = layer.type === 'shape' ? Shape.build(ctx, layer) : T.buildDraw(ctx, layer).items;
        if (pointInItems(items, lp[0], lp[1], tol)) return layer;
        if (layer.type === 'text') { const bb = contentBBox(layer); if (bb && lp[0] >= bb.x0 && lp[0] <= bb.x1 && lp[1] >= bb.y0 && lp[1] <= bb.y1 && items.length) return layer; }
      }
    }
    return null;
  }

  // ---------------- 叠加层绘制 ----------------
  function line(a, b, col, w, dash) { if (!a || !b) return; oc.strokeStyle = col; oc.lineWidth = w || 1; oc.setLineDash(dash || []); oc.beginPath(); oc.moveTo(a.x, a.y); oc.lineTo(b.x, b.y); oc.stroke(); oc.setLineDash([]); }
  function dot(p, r, fill, stroke) { if (!p) return; oc.beginPath(); oc.arc(p.x, p.y, r, 0, 6.3); oc.fillStyle = fill; oc.fill(); if (stroke) { oc.strokeStyle = stroke; oc.lineWidth = 1; oc.stroke(); } }
  function sq(p, s, fill, stroke) { if (!p) return; oc.fillStyle = fill; oc.fillRect(p.x - s, p.y - s, s * 2, s * 2); if (stroke) { oc.strokeStyle = stroke; oc.lineWidth = 1; oc.strokeRect(p.x - s, p.y - s, s * 2, s * 2); } }
  function label(p, text, col) { if (!p) return; oc.font = '11px "Microsoft YaHei UI", sans-serif'; oc.fillStyle = col; oc.fillText(text, p.x + 8, p.y - 6); }
  function poly(pts, col, w, closed, dash) { oc.strokeStyle = col; oc.lineWidth = w || 1; oc.setLineDash(dash || []); oc.beginPath(); let started = false; for (const p of pts) { if (!p) { started = false; continue; } if (!started) { oc.moveTo(p.x, p.y); started = true; } else oc.lineTo(p.x, p.y); } if (closed) oc.closePath(); oc.stroke(); oc.setLineDash([]); }
  function proj(p) { return R.project(p); }

  function drawBox3D(b, col) {
    const c = [[b.x0, b.y0, b.z0], [b.x1, b.y0, b.z0], [b.x1, b.y1, b.z0], [b.x0, b.y1, b.z0], [b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]].map(proj);
    const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    oc.strokeStyle = col; oc.lineWidth = 1; oc.setLineDash([4, 3]);
    for (const [i, j] of e) { if (c[i] && c[j]) { oc.beginPath(); oc.moveTo(c[i].x, c[i].y); oc.lineTo(c[j].x, c[j].y); oc.stroke(); } }
    oc.setLineDash([]);
  }
  function drawSphere(c, r, col) {
    oc.strokeStyle = col; oc.lineWidth = 1; oc.setLineDash([3, 3]);
    for (let k = 0; k < 3; k++) {
      oc.beginPath(); let st = false;
      for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, cs = Math.cos(a) * r, sn = Math.sin(a) * r; const p = proj(k === 0 ? [c[0] + cs, c[1] + sn, c[2]] : k === 1 ? [c[0] + cs, c[1], c[2] + sn] : [c[0], c[1] + cs, c[2] + sn]); if (!p) { st = false; continue; } if (!st) { oc.moveTo(p.x, p.y); st = true; } else oc.lineTo(p.x, p.y); }
      oc.stroke();
    }
    oc.setLineDash([]);
  }
  function drawMotionPath(layer) {
    const prop = layer.transform.position;
    if (!prop.keys.length) return;
    const ctx = App.ctx(), PW = parentMatrix(layer), k0 = prop.keys[0].t, k1 = prop.keys[prop.keys.length - 1].t;
    const pts = [];
    const n = 80;
    for (let i = 0; i <= n; i++) { const t = k0 + ((k1 - k0) * i) / n; const v = A.keyValueAt(prop, t); pts.push(worldToScreen(layer, m4.tp3(PW, v))); }
    poly(pts, COL.path, 1.3, false);
    prop.keys.forEach((k, i) => {
      const p = worldToScreen(layer, m4.tp3(PW, k.v));
      const sel = App.sel.keys.some((s) => s.key === layer.id + '|transform.position' && s.index === i);
      if (p) handles.push({ type: 'mpkey', layer: layer, index: i, x: p.x, y: p.y, r: 6 });
      sq(p, sel ? 5 : 4, sel ? '#ffd166' : '#12141a', COL.path);
      if (sel || App.ui.showHandles) {
        const tg = A.tangents(prop.keys, i);
        if (tg.to && V.len(tg.to) > 1e-6) { const h = worldToScreen(layer, m4.tp3(PW, V.add(k.v, tg.to))); line(p, h, COL.path, 1); dot(h, 3.5, '#12141a', COL.path); handles.push({ type: 'mpout', layer: layer, index: i, x: h.x, y: h.y, r: 6 }); }
        if (tg.ti && V.len(tg.ti) > 1e-6) { const h = worldToScreen(layer, m4.tp3(PW, V.add(k.v, tg.ti))); line(p, h, COL.path, 1); dot(h, 3.5, '#12141a', COL.path); handles.push({ type: 'mpin', layer: layer, index: i, x: h.x, y: h.y, r: 6 }); }
      }
    });
  }
  function drawSelection(layer) {
    const W = layerMatrix(layer);
    if (layer.type === 'geometry') {
      const b = geoBBoxWorld(layer);
      if (b) drawBox3D(b, COL.sel);
      drawAxisGizmo(layer);
      return;
    }
    if (layer.type === 'camera' || layer.type === 'light' || layer.type === 'null') { drawAxisGizmo(layer); return; }
    const bb = contentBBox(layer);
    if (!bb) { drawAxisGizmo(layer); return; }
    const cs = [[bb.x0, bb.y0], [bb.x1, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1]].map((p) => layerLocalToScreen(layer, [p[0], p[1], 0]));
    if (cs.some((c) => !c)) return;
    poly(cs, COL.sel, 1.2, true);
    const names = ['nw', 'ne', 'se', 'sw'];
    cs.forEach((c, i) => { sq(c, 4, '#12141a', COL.sel); handles.push({ type: 'scale', corner: i, name: names[i], layer: layer, x: c.x, y: c.y, r: 7 }); });
    if (!layer.threeD) {
      const mx = [[(cs[0].x + cs[1].x) / 2, (cs[0].y + cs[1].y) / 2], [(cs[1].x + cs[2].x) / 2, (cs[1].y + cs[2].y) / 2], [(cs[2].x + cs[3].x) / 2, (cs[2].y + cs[3].y) / 2], [(cs[3].x + cs[0].x) / 2, (cs[3].y + cs[0].y) / 2]];
      mx.forEach((m, i) => { sq({ x: m[0], y: m[1] }, 3, '#12141a', COL.sel); handles.push({ type: 'scale', corner: 4 + i, name: ['n', 'e', 's', 'w'][i], layer: layer, x: m[0], y: m[1], r: 6 }); });
      const rot = { x: (cs[1].x + cs[2].x) / 2, y: cs[1].y - 22 };
      line({ x: rot.x, y: cs[1].y }, rot, COL.sel, 1); dot(rot, 4, '#12141a', COL.sel);
      handles.push({ type: 'rotate', layer: layer, x: rot.x, y: rot.y, r: 7 });
    }
    const o = worldToScreen(layer, [W[12], W[13], W[14]]);
    if (o) { line({ x: o.x - 7, y: o.y }, { x: o.x + 7, y: o.y }, COL.sel, 1); line({ x: o.x, y: o.y - 7 }, { x: o.x, y: o.y + 7 }, COL.sel, 1); dot(o, 2.5, COL.sel); handles.push({ type: 'anchor', layer: layer, x: o.x, y: o.y, r: 8 }); }
  }
  function drawAxisGizmo(layer) {
    const W = layerMatrix(layer), o = [W[12], W[13], W[14]], p0 = worldToScreen(layer, o);
    if (!p0) return;
    const cam = R.info.cam, dist = V.dist(cam.eye, o), len = dist * 0.09;
    [['x', [1, 0, 0], COL.x], ['y', [0, 1, 0], COL.y], ['z', [0, 0, 1], COL.z]].forEach(([n, d, col]) => {
      const e = proj(V.addScaled(o, d, len));
      if (!e) return;
      line(p0, e, col, 2); dot(e, 4, col, '#12141a');
      handles.push({ type: 'axis', axis: n, layer: layer, x: e.x, y: e.y, r: 8, x0: p0.x, y0: p0.y });
    });
    const sc = { x: p0.x + 46, y: p0.y + 46 };
    line(p0, sc, COL.gizmo, 1); sq(sc, 4, '#12141a', COL.gizmo);
    handles.push({ type: 'scale3d', layer: layer, x: sc.x, y: sc.y, r: 7, x0: p0.x, y0: p0.y });
    const rt = { x: p0.x, y: p0.y - 62 };
    oc.strokeStyle = COL.gizmo; oc.lineWidth = 1; oc.beginPath(); oc.arc(p0.x, p0.y, 62, -Math.PI * 0.72, -Math.PI * 0.28); oc.stroke();
    dot(rt, 4, '#12141a', COL.gizmo);
    handles.push({ type: 'rotate3d', layer: layer, x: rt.x, y: rt.y, r: 8, cx: p0.x, cy: p0.y });
  }
  function drawPathEdit() {
    const pe = App.ui.pathEdit; if (!pe) return;
    const layer = M.layerById(App.comp, pe.layerId); if (!layer) { App.ui.pathEdit = null; return; }
    const res = P.resolve(App.comp, pe.key); if (!res) return;
    const path = A.keyValueAt(res.prop, App.time);
    if (!path || !path.contours) return;
    path.contours.forEach((c, ci) => {
      const pts = c.nodes.map((nd) => layerLocalToScreen(layer, [nd.p[0], nd.p[1], 0]));
      poly(pts, COL.path, 1.2, c.closed);
      c.nodes.forEach((nd, ni) => {
        const p = pts[ni], sel = pe.sel && pe.sel.ci === ci && pe.sel.ni === ni;
        if (sel) {
          [['i', nd.i], ['o', nd.o]].forEach(([k, h]) => { if (!h || (h[0] === 0 && h[1] === 0)) return; const hp = layerLocalToScreen(layer, [nd.p[0] + h[0], nd.p[1] + h[1], 0]); line(p, hp, COL.path, 1); dot(hp, 4, '#12141a', COL.path); handles.push({ type: 'phandle', ci: ci, ni: ni, which: k, x: hp.x, y: hp.y, r: 7 }); });
        }
        sq(p, sel ? 5 : 4, sel ? COL.path : '#12141a', COL.path);
        handles.push({ type: 'pnode', ci: ci, ni: ni, x: p.x, y: p.y, r: 7 });
      });
    });
  }
  function drawMasks(layer) {
    const ctx = App.ctx();
    (layer.masks || []).forEach((mk) => {
      if (mk.enabled === false) return;
      const cs = Shape.maskContours(ctx, layer, mk);
      cs.forEach((c) => poly(c.pts.map((p) => layerLocalToScreen(layer, [p[0], p[1], 0])), mk.inverted ? '#ff7a1a' : '#3ddc97', 1, true, [5, 3]));
    });
  }
  function drawFields() {
    const ctx = App.ctx();
    App.comp.fields.forEach((f) => {
      const st = E.fieldState(ctx, f), p = proj(st.pos);
      if (!p) return;
      if (st.radius > 0) drawSphere(st.pos, st.radius, COL.field);
      dot(p, 5, COL.field, '#12141a');
      label(p, f.name, COL.field);
      if (f.type === 'vortex') { const a = V.addScaled(st.pos, st.axis, st.radius * 0.3); const q = proj(a); line(p, q, COL.field, 1.5); }
      if (f.type === 'falloff') { const a = V.addScaled(st.pos, st.direction, Math.min(st.radius, 300) * 0.5); const q = proj(a); line(p, q, COL.field, 1.5); dot(q, 3, COL.field); }
    });
  }
  function drawLights() {
    const ctx = App.ctx();
    App.comp.layers.forEach((l) => {
      if (l.type !== 'light' || !E.layerVisible(ctx, l)) return;
      const W = E.worldMatrix(ctx, l), col = U.rgb2hex(E.val(ctx, l, l.light.color)), p = proj([W[12], W[13], W[14]]);
      if (!p) return;
      if (l.light.type === 'point') {
        oc.strokeStyle = col; oc.lineWidth = 1.5;
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; oc.beginPath(); oc.moveTo(p.x + Math.cos(a) * 7, p.y + Math.sin(a) * 7); oc.lineTo(p.x + Math.cos(a) * 13, p.y + Math.sin(a) * 13); oc.stroke(); }
        dot(p, 6, col, '#12141a');
      } else {
        const d = V.norm(m4.td(W, E.val(ctx, l, l.direction))), e = proj(V.addScaled([W[12], W[13], W[14]], d, 400));
        line(p, e, col, 2); dot(p, 6, col, '#12141a'); if (e) dot(e, 3.5, col);
      }
      label(p, l.name + (l.light.castShadow ? ' · 投影' : ''), col);
      handles.push({ type: 'gizmo', layer: l, x: p.x, y: p.y, r: 10 });
    });
  }
  function drawCamera(layer, sel) {
    const ctx = App.ctx(), cam = E.cameraState(ctx, layer), p = proj(cam.eye), t = proj(cam.target);
    if (!p) return;
    line(p, t, COL.cam, 1, [4, 3]);
    dot(t, 4, '#12141a', COL.cam);
    const f = V.norm(V.sub(cam.target, cam.eye)), r = V.norm(V.cross([0, -1, 0], f)), u = V.cross(f, r), L = V.dist(cam.eye, cam.target) * 0.16, hh = Math.tan(cam.fov * U.DEG / 2) * L, hw = hh * App.comp.width / App.comp.height;
    const c = (sx, sy) => proj(V.add(V.addScaled(cam.eye, f, L), V.add(V.scale(r, sx * hw), V.scale(u, sy * hh))));
    const q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    q.forEach((x, i) => line(p, x, COL.cam, 1)); poly(q, COL.cam, 1.2, true);
    sq(p, 6, sel ? COL.sel : COL.cam, '#12141a');
    label(p, layer.name, COL.cam);
    handles.push({ type: 'gizmo', layer: layer, x: p.x, y: p.y, r: 10 });
  }
  function drawNulls() {
    const ctx = App.ctx();
    App.comp.layers.forEach((l) => {
      if (l.type !== 'null' || !E.layerVisible(ctx, l)) return;
      const W = E.worldMatrix(ctx, l), p = proj([W[12], W[13], W[14]]);
      if (!p) return;
      oc.strokeStyle = COL.gizmo; oc.lineWidth = 1; oc.strokeRect(p.x - 6, p.y - 6, 12, 12);
      label(p, l.name, COL.gizmo);
      handles.push({ type: 'gizmo', layer: l, x: p.x, y: p.y, r: 9 });
    });
  }
  function drawPins(layer) {
    if (layer.type !== 'geometry') return;
    const comp = App.comp, ctx = App.ctx();
    const dn = comp.nodeGraph.nodes.find((n) => n.type === 'display' && n.params.layerId && n.params.layerId.value === layer.id);
    const src = dn ? N.sourceOf(comp.nodeGraph, dn.id, 'in') : null;
    const pn = src && src.node.type === 'pin' ? src.node : null;
    if (!pn) return;
    const W = E.worldMatrix(ctx, layer);
    (pn.params.pins.value || []).forEach((pin, i) => {
      let pos; try { pos = E.propValueSafe(ctx, pn, pin.position); } catch (e) { pos = pin.position.value; }
      const anchor = pin._anchor || pos;
      const p = proj(m4.tp3(W, pos)), a = proj(m4.tp3(W, anchor));
      if (!p) return;
      if (a && V.dist(pos, anchor) > 1) line(a, p, '#ffd166', 1.5);
      dot(p, 6, '#ffd166', '#12141a'); dot(p, 2, '#12141a');
      label(p, pin.name, '#ffd166');
      handles.push({ type: 'pin', layer: layer, node: pn, index: i, x: p.x, y: p.y, r: 9 });
    });
  }

  CV.draw = function () {
    if (!oc) return;
    oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    oc.clearRect(0, 0, W, H);
    handles = [];
    const comp = App.comp; if (!comp || !R.info.vp) return;
    zoomLabel.textContent = Math.round((App.view.zoom / (App.view.fit || 1)) * 100) + '%';
    viewSel.value = App.view.mode;
    if (!App.view.gizmos) return;
    const ctx = App.ctx(), selIds = new Set(App.sel.layerIds);
    drawFields(); drawLights(); drawNulls();
    comp.layers.forEach((l) => { if (l.type === 'camera' && E.layerVisible(ctx, l)) drawCamera(l, selIds.has(l.id)); });
    comp.layers.forEach((l) => { if (selIds.has(l.id) && l.type !== 'camera' && E.layerVisible(ctx, l)) { drawMasks(l); drawPins(l); } });
    if (App.ui.pathEdit) drawPathEdit();
    comp.layers.forEach((l) => { if (selIds.has(l.id) && E.layerVisible(ctx, l)) { drawMotionPath(l); drawSelection(l); } });
    if (pen && pen.pts.length) { poly(pen.pts.map((p) => R.project2(p)), COL.path, 1.2, false); pen.pts.forEach((p, i) => sq(R.project2(p), i === 0 ? 5 : 3.5, i === 0 ? COL.path : '#12141a', COL.path)); }
    if (drag && drag.preview) { const a = R.project2(drag.preview[0]), b = R.project2(drag.preview[1]); oc.strokeStyle = COL.sel; oc.lineWidth = 1; oc.setLineDash([4, 3]); oc.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); oc.setLineDash([]); }
  };

  // ---------------- 交互 ----------------
  function pickHandle(x, y) { let best = null, bd = 1e9; for (const h of handles) { const d = Math.hypot(h.x - x, h.y - y); if (d < (h.r || 7) + 2 && d < bd) { bd = d; best = h; } } return best; }
  function onDown(e) {
    if (e.button === 1 || (e.button === 0 && (spaceDown || App.tool === 'hand'))) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, px = App.view.panX, py = App.view.panY; const mv = (ev) => { App.view.panX = px + ev.clientX - x0; App.view.panY = py + ev.clientY - y0; App.requestRender(); }; const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); }; window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true); return; }
    if (e.button !== 0) return;
    const x = e.offsetX, y = e.offsetY, comp = App.comp, ctx = App.ctx();
    const tool = App.tool;
    if (tool === 'zoom') { const k = e.altKey ? 0.7 : 1.4; zoomAt(x, y, k); return; }
    if (tool === 'orbit') {
      if (App.view.mode !== 'free') { App.view.mode = 'free'; if (!App.view.freeCam) CV.initFreeCam(); }
      const f = App.view.freeCam, a0 = f.az, e0 = f.el, x0 = e.clientX, y0 = e.clientY;
      const mv = (ev) => { f.az = a0 - (ev.clientX - x0) * 0.008; f.el = U.clamp(e0 + (ev.clientY - y0) * 0.008, -1.5, 1.5); CV.syncFreeCam(); App.requestRender(); };
      const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
      return;
    }
    if (tool === 'rect' || tool === 'ellipse') { const p = R.unproject2(x, y); drag = { kind: 'create', tool: tool, a: p, preview: [p, p] }; return; }
    if (tool === 'text') { const p = R.unproject2(x, y); App.begin(); const L = App.addLayer('text'); L.transform.position.value = [p[0], p[1], 0]; App.changed(); App.end(); App.setTool('select'); return; }
    if (tool === 'pen') { penDown(x, y, e); return; }
    if (tool === 'pin') { pinDown(x, y); return; }
    // 选择 / 直接编辑
    const h = pickHandle(x, y);
    if (h && !e.altKey) { startHandleDrag(h, x, y, e); return; }
    if (App.ui.pathEdit) { const pe = App.ui.pathEdit; const layer = M.layerById(comp, pe.layerId); const lp = layer ? screenToLayer(layer, x, y) : null; if (lp && !h) { /* 空白处取消选择 */ pe.sel = null; App.requestRender(); } }
    const hit = hitTest(x, y);
    if (!hit) { if (!e.shiftKey) App.select([]); return; }
    if (!App.sel.layerIds.includes(hit.id)) App.select([hit.id], e.shiftKey || e.ctrlKey || e.metaKey);
    else if (e.shiftKey) App.select(App.sel.layerIds.filter((i) => i !== hit.id));
    if (tool === 'anchor') { const W = layerMatrix(hit); startHandleDrag({ type: 'anchor', layer: hit, x: R.project2([W[12], W[13]]).x, y: R.project2([W[12], W[13]]).y }, x, y, e); return; }
    startMove(hit, x, y, e);
  }
  function zoomAt(x, y, k) {
    const v = App.view, cx = R.unproject2(x, y);
    v.zoom = U.clamp(v.zoom * k, v.fit * 0.1, v.fit * 32); v.autoFit = false;
    const c2 = R.unproject2(x, y);
    v.panX += (c2[0] - cx[0]) * v.zoom; v.panY += (c2[1] - cx[1]) * v.zoom;
    App.requestRender();
  }
  function onWheel(e) {
    e.preventDefault();
    if (e.shiftKey) { App.view.panX -= e.deltaY; App.requestRender(); return; }
    if (App.tool === 'orbit' && App.view.mode === 'free') { const f = App.view.freeCam; f.r = U.clamp(f.r * (e.deltaY > 0 ? 1.1 : 0.9), 50, 20000); CV.syncFreeCam(); App.requestRender(); return; }
    zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.12 : 0.89);
  }
  function onMove(e) {
    const x = e.offsetX, y = e.offsetY;
    if (drag && drag.kind === 'create') { drag.endX = x; drag.endY = y; drag.preview = [drag.a, R.unproject2(x, y)]; App.requestRender(); return; }
    if (!drag) { const h = pickHandle(x, y); ovc.style.cursor = h ? (h.type === 'rotate' || h.type === 'rotate3d' ? 'crosshair' : h.type === 'axis' ? 'move' : 'pointer') : (App.tool === 'hand' || spaceDown ? 'grab' : App.tool === 'select' ? 'default' : 'crosshair'); return; }
    drag.move && drag.move(x, y, e);
  }
  function onUp(e) { if (drag) { const d = drag; drag = null; if (d.kind === 'create') { CV.finishCreate(d); App.requestRender(); } else d.end && d.end(e); } }
  function onDbl(e) {
    const x = e.offsetX, y = e.offsetY, hit = hitTest(x, y);
    if (hit && (hit.type === 'shape' || hit.type === 'text')) {
      if (hit.type === 'text') { App.select([hit.id]); const inp = document.querySelector('.prop-body .txtarea'); if (inp) { inp.focus(); inp.select(); } return; }
      const rows = P.tree(App.comp, hit).find((g) => g.key.endsWith('|contents'));
      const pg = rows && rows.groups.find((g) => g.item && g.item.type === 'path');
      if (pg) { App.ui.pathEdit = { layerId: hit.id, key: pg.rows[0].key, sel: null }; App.requestRender(); }
    }
  }

  // 平移图层（跟手：按最终画面计算）
  function startMove(layer, x, y, e) {
    const ctx = App.ctx(), W = layerMatrix(layer), PW = parentMatrix(layer), PWi = inv(PW);
    const orig = [W[12], W[13], W[14]];
    const start = layer.threeD ? camPlanePoint(x, y, orig) : screenToWorld2(x, y);
    if (!start) return;
    const anchor = E.val(ctx, layer, layer.transform.anchor), sc = E.val(ctx, layer, layer.transform.scale), rot = E.val(ctx, layer, layer.transform.rotation);
    const rs = layer.threeD ? rot : [0, 0, rot[2]], ss = layer.threeD ? sc : [sc[0], sc[1], 100];
    const off = m4.tp3(m4.compose([0, 0, 0], [0, 0, 0], ss, rs), anchor);
    App.begin();
    let moved = false;
    drag = {
      move(mx, my) {
        const cur = layer.threeD ? camPlanePoint(mx, my, orig) : screenToWorld2(mx, my);
        if (!cur) return;
        const d = V.sub(cur, start);
        if (!moved && V.len(d) * App.view.zoom < 3) return;
        moved = true;
        if (e.shiftKey) { if (Math.abs(d[0]) > Math.abs(d[1])) d[1] = 0; else d[0] = 0; }
        const nw = V.add(orig, d), loc = m4.tp3(PWi, nw);
        A.setValue(layer.transform.position, App.time, V.add(loc, off));
        App.changed('value');
      },
      end() { App.end(); },
    };
  }
  function startHandleDrag(h, x, y, e) {
    const ctx = App.ctx(), comp = App.comp, layer = h.layer, W = layerMatrix(layer), PW = parentMatrix(layer), PWi = inv(PW);
    const T = layer.transform;
    if (h.type === 'gizmo') { startMove(layer, x, y, e); return; }
    if (h.type === 'anchor') {
      const orig = [W[12], W[13], W[14]];
      const a0 = E.val(ctx, layer, T.anchor).slice(), pos0 = E.val(ctx, layer, T.position).slice();
      const sc = E.val(ctx, layer, T.scale), rot = E.val(ctx, layer, T.rotation);
      const rs = layer.threeD ? rot : [0, 0, rot[2]], ss = layer.threeD ? sc : [sc[0], sc[1], 100];
      App.begin();
      drag = {
        move(mx, my) {
          const cur = layer.threeD ? camPlanePoint(mx, my, orig) : screenToWorld2(mx, my);
          if (!cur) return;
          const loc = m4.tp3(PWi, cur);
          // 锚点移到新位置，同时保持图层在画面上的位置不变
          const newAnchor = V.add(a0, V.sub(loc, m4.tp3(PWi, orig)));
          const delta = V.sub(newAnchor, a0);
          const rsa = m4.tp3(m4.compose([0, 0, 0], [0, 0, 0], ss, rs), delta);
          A.setValue(T.anchor, App.time, newAnchor);
          A.setValue(T.position, App.time, V.add(pos0, rsa));
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'scale' || h.type === 'scale3d') {
      const bb = h.type === 'scale' ? contentBBox(layer) : null;
      const sc0 = E.val(ctx, layer, T.scale).slice(), pos0 = E.val(ctx, layer, T.position).slice();
      const anchor = E.val(ctx, layer, T.anchor).slice();
      const c0 = layerLocalToScreen(layer, [0, 0, 0]);
      const s0 = h.type === 'scale3d' ? { x: h.x0, y: h.y0 } : { x: c0 ? c0.x : x, y: c0 ? c0.y : y };
      const d0 = Math.max(8, Math.hypot(x - s0.x, y - s0.y));
      App.begin();
      drag = {
        move(mx, my) {
          if (h.type === 'scale3d') { const k = Math.max(0.05, Math.hypot(mx - s0.x, my - s0.y) / d0); A.setValue(T.scale, App.time, [sc0[0] * k, sc0[1] * k, sc0[2] * k]); App.changed('value'); return; }
          const lp = screenToLayer(layer, mx, my); if (!lp) return;
          const l0 = screenToLayer(layer, x, y); if (!l0) return;
          const kx = Math.abs(l0[0] - anchor[0]) > 1e-3 ? (lp[0] - anchor[0]) / (l0[0] - anchor[0]) : 1, ky = Math.abs(l0[1] - anchor[1]) > 1e-3 ? (lp[1] - anchor[1]) / (l0[1] - anchor[1]) : 1;
          const corner = h.corner < 4, ne = h.name.indexOf('e') >= 0, sw = h.name.indexOf('w') >= 0, n = h.name.indexOf('n') >= 0, s = h.name.indexOf('s') >= 0;
          let sx = sc0[0] * (corner || ne || sw ? Math.abs(kx) : 1), sy = sc0[1] * (corner || n || s ? Math.abs(ky) : 1);
          if (e.shiftKey) { const k = Math.max(sx / sc0[0], sy / sc0[1]); sx = sc0[0] * k; sy = sc0[1] * k; }
          A.setValue(T.scale, App.time, [Math.max(0.01, sx), Math.max(0.01, sy), sc0[2]]);
          void bb; void pos0;
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'rotate' || h.type === 'rotate3d') {
      const c = h.type === 'rotate' ? { x: (handles.find((q) => q.type === 'scale' && q.corner === 0) || { x: x }).x, y: (handles.find((q) => q.type === 'scale' && q.corner === 0) || { y: y }).y } : { x: h.cx, y: h.cy };
      const cx = h.type === 'rotate' ? (c.x + (handles.find((q) => q.type === 'scale' && q.corner === 2) || { x: x }).x) / 2 : h.cx;
      const cy = h.type === 'rotate' ? (c.y + (handles.find((q) => q.type === 'scale' && q.corner === 2) || { y: y }).y) / 2 : h.cy;
      const a0 = Math.atan2(y - cy, x - cx), rot0 = E.val(ctx, layer, T.rotation).slice();
      App.begin();
      drag = {
        move(mx, my, ev) {
          let d = (Math.atan2(my - cy, mx - cx) - a0) / U.DEG;
          if (ev.shiftKey) d = Math.round(d / 15) * 15;
          const axis = h.type === 'rotate' ? 2 : (ev.altKey ? 0 : (ev.ctrlKey || ev.metaKey ? 1 : 2));
          const nr = rot0.slice(); nr[axis] = rot0[axis] + d;
          A.setValue(T.rotation, App.time, nr);
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'axis') {
      const o = [W[12], W[13], W[14]], dir = h.axis === 'x' ? [1, 0, 0] : h.axis === 'y' ? [0, 1, 0] : [0, 0, 1];
      const p1 = worldToScreen(layer, V.addScaled(o, dir, 100)), p0 = worldToScreen(layer, o);
      if (!p1 || !p0) return;
      const sx = (p1.x - p0.x) / 100, sy = (p1.y - p0.y) / 100, sl2 = sx * sx + sy * sy;
      if (sl2 < 1e-8) return;
      const pos0 = E.val(ctx, layer, T.position).slice(), anchor = E.val(ctx, layer, T.anchor), sc = E.val(ctx, layer, T.scale), rot = E.val(ctx, layer, T.rotation);
      const rs = layer.threeD ? rot : [0, 0, rot[2]], ss = layer.threeD ? sc : [sc[0], sc[1], 100];
      const off = m4.tp3(m4.compose([0, 0, 0], [0, 0, 0], ss, rs), anchor);
      App.begin();
      drag = {
        move(mx, my) {
          const d = ((mx - x) * sx + (my - y) * sy) / sl2;
          const nw = V.addScaled(o, dir, d);
          A.setValue(T.position, App.time, V.add(m4.tp3(PWi, nw), off));
          void pos0;
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'mpkey' || h.type === 'mpout' || h.type === 'mpin') {
      const prop = layer.transform.position, key = prop.keys[h.index];
      if (!key) return;
      const v0 = key.v.slice(), tg = A.tangents(prop.keys, h.index);
      const g = h.type === 'mpout' ? V.add(v0, tg.to) : h.type === 'mpin' ? V.add(v0, tg.ti) : v0;
      App.begin();
      drag = {
        move(mx, my) {
          const cur = layer.threeD ? camPlanePoint(mx, my, m4.tp3(PW, g)) : screenToWorld2(mx, my);
          if (!cur) return;
          const loc = m4.tp3(PWi, cur);
          if (h.type === 'mpkey') { key.v = loc; key.ti = null; key.to = null; }
          else if (h.type === 'mpout') { key.to = V.sub(loc, v0); key.corner = false; }
          else { key.ti = V.sub(loc, v0); key.corner = false; }
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'pin') {
      const pin = h.node.params.pins.value[h.index];
      App.begin();
      drag = {
        move(mx, my) {
          const cur = camPlanePoint(mx, my, [W[12], W[13], W[14]]); if (!cur) return;
          A.setValue(pin.position, App.time, m4.tp3(inv(W), cur));
          App.changed('value');
        },
        end() { App.end(); },
      };
      return;
    }
    if (h.type === 'pnode' || h.type === 'phandle') {
      const pe = App.ui.pathEdit, res = P.resolve(comp, pe.key); if (!res) return;
      const path = U.clone(A.keyValueAt(res.prop, App.time)), nd = path.contours[h.ci].nodes[h.ni];
      pe.sel = { ci: h.ci, ni: h.ni };
      App.begin();
      drag = {
        move(mx, my) {
          const lp = screenToLayer(layer, mx, my); if (!lp) return;
          const cur = U.clone(A.keyValueAt(res.prop, App.time));
          const n2 = cur.contours[h.ci].nodes[h.ni];
          if (h.type === 'pnode') { const dx = lp[0] - nd.p[0], dy = lp[1] - nd.p[1]; n2.p = [lp[0], lp[1]]; void dx; void dy; }
          else if (h.which === 'o') n2.o = [lp[0] - n2.p[0], lp[1] - n2.p[1]];
          else n2.i = [lp[0] - n2.p[0], lp[1] - n2.p[1]];
          A.setValue(res.prop, App.time, cur);
          App.changed('value');
        },
        end() { App.end(); App.requestRender(); },
      };
      return;
    }
  }

  // 钢笔
  function penDown(x, y, e) {
    const comp = App.comp, p = R.unproject2(x, y);
    if (!pen) {
      App.begin();
      const L = App.addLayer('shape', '路径');
      L.contents = [M.shapeItem('path', '路径 1'), M.shapeItem('fill', '填充 1'), M.shapeItem('stroke', '描边 1')];
      L.contents[2].color.value = [1, 1, 1, 1]; L.contents[2].width.value = 3;
      const path = { contours: [{ closed: false, nodes: [] }] };
      L.contents[0].path.value = path;
      L.transform.position.value = [p[0], p[1], 0];
      pen = { layer: L, pts: [], path: path, cur: null };
      App.ui.pathEdit = { layerId: L.id, key: L.id + '|contents.0.path', sel: null };
      App.changed();
    }
    const path = pen.path, c = path.contours[0];
    const local = [p[0] - pen.layer.transform.position.value[0], p[1] - pen.layer.transform.position.value[1]];
    if (c.nodes.length > 2 && Math.hypot(local[0] - c.nodes[0].p[0], local[1] - c.nodes[0].p[1]) * App.view.zoom < 9) { c.closed = true; finishPen(); return; }
    const node = { p: local, i: [0, 0], o: [0, 0] };
    c.nodes.push(node); pen.pts.push(local);
    A.setValue(pen.layer.contents[0].path, App.time, U.clone(path));
    pen.cur = node;
    App.changed('value');
    const mv = (ev) => { const q = R.unproject2(ev.offsetX, ev.offsetY), l = [q[0] - pen.layer.transform.position.value[0], q[1] - pen.layer.transform.position.value[1]]; node.o = [l[0] - node.p[0], l[1] - node.p[1]]; node.i = [-node.o[0], -node.o[1]]; A.setValue(pen.layer.contents[0].path, App.time, U.clone(path)); App.changed('value'); };
    const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); pen.cur = null; App.end(); };
    window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
  }
  function finishPen() { pen = null; App.end(); App.changed(); }
  CV.finishPen = function () { if (pen) finishPen(); };
  CV.cancelPen = function () { if (pen) { App.undo(); pen = null; } };
  CV.inPen = () => !!pen;

  // 图钉工具
  function pinDown(x, y) {
    const comp = App.comp, ctx = App.ctx();
    const layers = comp.layers.filter((l) => l.type === 'geometry' && E.layerVisible(ctx, l) && !l.locked);
    const meshes = layers.map((l) => N.layerGeometry(ctx, comp, l)).filter((g) => g && g.mesh.idx.length).map((g) => g.mesh);
    const hit = R.pick(x, y, meshes);
    if (!hit) { App.toast('请点击三维几何体表面'); return; }
    const layer = layers.find((l) => { const g = N.layerGeometry(ctx, comp, l); return g && g.mesh === hit.mesh; });
    if (!layer) return;
    const g = comp.nodeGraph, dn = g.nodes.find((n) => n.type === 'display' && n.params.layerId && n.params.layerId.value === layer.id);
    const src = dn ? N.sourceOf(g, dn.id, 'in') : null;
    App.begin();
    let pn = src && src.node.type === 'pin' ? src.node : null;
    if (!pn && src) { pn = N.create(comp, 'pin', src.node.x + 240, src.node.y); N.connect(comp, src.node, src.port, pn, 'in'); if (dn) N.connect(comp, pn, 'out', dn, 'in'); }
    if (!pn) { App.end(); App.toast('该图层没有可插入图钉的几何节点'); return; }
    const loc = m4.tp3(inv(layerMatrix(layer)), hit.p);
    const pin = N.pin('图钉 ' + ((pn.params.pins.value || []).length + 1));
    pin.position.value = loc; pin.home.value = loc.slice(); pin.radius.value = 120;
    pn.params.pins.value.push(pin);
    App.select([layer.id]);
    App.changed(); App.end();
    App.toast('已添加图钉：拖动它或给它打关键帧即可变形');
  }

  // 形状创建拖动
  CV.finishCreate = function (d) {
    const a = d.a, b = R.unproject2(d.endX, d.endY);
    const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
    if (w < 3 && h < 3) return;
    App.begin();
    const L = App.addLayer('shape', d.tool === 'rect' ? '矩形' : '椭圆');
    L.transform.position.value = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0];
    L.contents[0] = M.shapeItem(d.tool, d.tool === 'rect' ? '矩形 1' : '椭圆 1');
    L.contents[0].size.value = [w, h]; L.contents[0].position.value = [0, 0];
    App.changed(); App.end();
    App.setTool('select');
  };
  CV.setDragPreview = function (x, y) { if (drag && drag.kind === 'create') { drag.endX = x; drag.endY = y; drag.preview = [drag.a, R.unproject2(x, y)]; } };
  CV.hasCreateDrag = () => drag && drag.kind === 'create';
  CV.isDragging = () => !!drag;
  // 路径编辑：在路径上双击插入节点
  CV.insertNodeAt = function (x, y) {
    const pe = App.ui.pathEdit; if (!pe) return false;
    const layer = M.layerById(App.comp, pe.layerId), res = P.resolve(App.comp, pe.key); if (!layer || !res) return false;
    const lp = screenToLayer(layer, x, y); if (!lp) return false;
    const path = U.clone(A.keyValueAt(res.prop, App.time));
    let best = null;
    path.contours.forEach((c, ci) => { const n = c.nodes.length, segs = c.closed ? n : n - 1; for (let k = 0; k < segs; k++) { const a = c.nodes[k].p, b = c.nodes[(k + 1) % n].p, dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((lp[0] - a[0]) * dx + (lp[1] - a[1]) * dy) / l2 : 0; t = U.clamp(t, 0, 1); const d = Math.hypot(lp[0] - a[0] - t * dx, lp[1] - a[1] - t * dy); if (d * App.view.zoom < 8 && (!best || d < best.d)) best = { ci: ci, k: k, t: t, d: d, p: [a[0] + t * dx, a[1] + t * dy] }; } });
    if (!best) return false;
    path.contours[best.ci].nodes.splice(best.k + 1, 0, { p: best.p, i: [0, 0], o: [0, 0] });
    pe.sel = { ci: best.ci, ni: best.k + 1 };
    App.begin(); A.setValue(res.prop, App.time, path); App.changed(); App.end();
    return true;
  };
  CV.deletePathNode = function () {
    const pe = App.ui.pathEdit; if (!pe || !pe.sel) return false;
    const res = P.resolve(App.comp, pe.key); if (!res) return false;
    const path = U.clone(A.keyValueAt(res.prop, App.time));
    const c = path.contours[pe.sel.ci]; if (!c || c.nodes.length <= 2) return false;
    c.nodes.splice(pe.sel.ni, 1); pe.sel = null;
    App.begin(); A.setValue(res.prop, App.time, path); App.changed(); App.end();
    return true;
  };
})();
