/* 程序节点视图：创建、连接、断开、分支、复制、封装节点组；查看连接含义与当前结果 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E, N = FM.N, D = FM.DOM, P = FM.Props;
  const ND = FM.NodeUI = {};
  let root, canvas, svg, status, zoom = 1, panX = 30, panY = 24, wireSel = null, nodeEls = new Map();
  ND.sel = new Set();

  ND.init = function (container) {
    root = container;
    const tb = D.add(root, 'div', 'nd-toolbar');
    const addB = D.add(tb, 'button', 'btn mini', '＋ 节点');
    D.on(addB, 'click', (e) => {
      const r = e.target.getBoundingClientRect(), cats = {};
      Object.keys(N.TYPES).forEach((k) => { const d = N.TYPES[k]; if (d.hidden) return; (cats[d.cat] = cats[d.cat] || []).push({ label: d.name, fn: () => ND.add(k) }); });
      D.menu(Object.keys(cats).map((c) => ({ label: c, sub: cats[c] })), r.left, r.bottom);
    });
    const mk = (label, title, fn) => { const b = D.add(tb, 'button', 'btn mini', label); b.title = title; D.on(b, 'click', fn); return b; };
    mk('复制', '复制所选节点（Ctrl+D）', () => ND.duplicate());
    mk('封装为组', '把所选节点封装为节点组', () => ND.group());
    mk('解除组', '把所选节点组拆开', () => ND.ungroup());
    mk('删除', '删除所选节点或连线（Delete）', () => ND.removeSel());
    mk('整理', '按连线自动排列', () => ND.arrange());
    mk('适应', '缩放到全部节点', () => { zoom = 1; panX = 30; panY = 24; ND.applyView(); });
    status = D.add(root, 'div', 'nd-status', '拖动端口连线；点击连线查看含义与当前结果；滚轮+Ctrl 缩放，拖动空白处平移。');
    const wrap = D.add(root, 'div', 'nd-wrap');
    canvas = D.add(wrap, 'div', 'nd-canvas');
    svg = D.svg('svg', { class: 'nd-wires' });
    canvas.appendChild(svg);
    D.on(wrap, 'wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom = U.clamp(zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.3, 2.5); ND.applyView(); } }, { passive: false });
    D.on(wrap, 'mousedown', (e) => {
      if (e.target !== wrap && e.target !== canvas && e.target !== svg) return;
      ND.sel.clear(); wireSel = null; ND.refreshSel();
      const x0 = e.clientX, y0 = e.clientY, px = panX, py = panY;
      const mv = (ev) => { panX = px + (ev.clientX - x0); panY = py + (ev.clientY - y0); ND.applyView(); };
      const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
    });
    D.on(canvas, 'mousedown', onDown);
    D.on(canvas, 'dblclick', (e) => { const el = e.target.closest('.nd-node'); if (!el) return; const node = App.comp.nodeGraph.nodes.find((n) => n.id === el.dataset.id); if (node && node.type === 'display') { const L = M.layerById(App.comp, node.params.layerId.value); if (L) App.select([L.id]); } if (node && node.type === 'group') ND.ungroup(node); });
  };
  ND.applyView = function () { canvas.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')'; };

  function portLabel(port, def, dir) {
    if (def.params && def.params[port]) return def.params[port].label;
    return dir === 'in' ? '输入' : '输出';
  }
  function buildNode(node) {
    const def = N.TYPES[node.type];
    const el = D.add(canvas, 'div', 'nd-node cat-' + def.cat + (ND.sel.has(node.id) ? ' sel' : ''));
    el.style.left = node.x + 'px'; el.style.top = node.y + 'px'; el.dataset.id = node.id;
    const head = D.add(el, 'div', 'nd-head');
    D.add(head, 'span', 'nd-title', node.name); D.add(head, 'span', 'nd-type', def.name);
    const body = D.add(el, 'div', 'nd-body');
    const ins = Object.keys(def.inputs || {}), outs = Object.keys(def.outputs || {});
    const n = Math.max(ins.length, outs.length);
    for (let i = 0; i < n; i++) {
      const row = D.add(body, 'div', 'nd-ports');
      const pi = D.add(row, 'div', 'nd-in');
      if (ins[i]) { const dot = D.add(pi, 'span', 'nd-dot'); dot.dataset.port = ins[i]; dot.dataset.dir = 'in'; dot.style.background = N.PORT_COLORS[def.inputs[ins[i]]]; dot.title = N.PORT_NAMES[def.inputs[ins[i]]]; D.add(pi, 'span', 'nd-plabel', portLabel(ins[i], def, 'in')); }
      const po = D.add(row, 'div', 'nd-out');
      if (outs[i]) { D.add(po, 'span', 'nd-plabel', portLabel(outs[i], def, 'out')); const dot = D.add(po, 'span', 'nd-dot'); dot.dataset.port = outs[i]; dot.dataset.dir = 'out'; dot.style.background = N.PORT_COLORS[def.outputs[outs[i]]]; dot.title = N.PORT_NAMES[def.outputs[outs[i]]]; }
    }
    if (def.consumer) {
      const b = D.add(body, 'div', 'nd-bind');
      const L = M.layerById(App.comp, node.params.layerId ? node.params.layerId.value : null);
      D.add(b, 'span', 'hint', L ? '绑定图层：' + L.name : '未绑定图层（在属性面板选择）');
    }
    const pr = D.add(el, 'div', 'nd-params');
    el._inputs = [];
    for (const k in def.params) {
      const pd = def.params[k], prop = node.params[k];
      if (pd.type === 'pins' || pd.type === 'path') { const r = D.add(pr, 'div', 'nd-param'); D.add(r, 'span', 'nd-pl', pd.label); D.add(r, 'span', 'hint', pd.type === 'pins' ? ((prop.value || []).length + ' 个图钉 · 在属性面板编辑') : '在属性面板编辑'); continue; }
      const r = D.add(pr, 'div', 'nd-param'); D.add(r, 'span', 'nd-pl', pd.label);
      const v = D.add(r, 'span', 'nd-pv');
      const get = () => { try { return E.propValueSafe(App.ctx(), node, prop); } catch (e) { return prop.value; } };
      const set = (x) => { A.setValue(prop, App.time, x); App.changed('value'); };
      if (pd.type === 'num') { const inp = P.numField(v, { min: pd.min, max: pd.max, step: pd.step, int: pd.int }, get, set); el._inputs.push(() => { if (!inp._typing) inp.value = U.fmt(get(), pd.step && pd.step < 0.1 ? 3 : 2); }); }
      else if (pd.type === 'vec') { [0, 1, 2].forEach((ci) => { const inp = P.numField(v, {}, () => get()[ci] || 0, (x) => { const cur = U.clone(get()); cur[ci] = x; set(cur); }); el._inputs.push(() => { if (!inp._typing) inp.value = U.fmt(get()[ci] || 0, 2); }); }); }
      else if (pd.type === 'color') { const sw = D.add(v, 'input', 'colsw'); sw.type = 'color'; sw.value = U.rgb2hex(get()); D.on(sw, 'input', () => { const c = U.hex2rgb(sw.value), cur = U.clone(get()); cur[0] = c[0]; cur[1] = c[1]; cur[2] = c[2]; set(cur); }); el._inputs.push(() => { sw.value = U.rgb2hex(get()); }); }
      else if (pd.type === 'enum') { const sel = D.add(v, 'select', 'sel'); (pd.options || []).forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; }); sel.value = String(get()); D.on(sel, 'change', () => { App.begin(); const o = (pd.options || []).find((x) => String(x[0]) === sel.value); set(o && typeof o[0] === 'number' ? +sel.value : sel.value); App.end(); }); el._inputs.push(() => { sel.value = String(get()); }); }
      else if (pd.type === 'bool') { const cb = D.add(v, 'input', 'chk'); cb.type = 'checkbox'; cb.checked = !!get(); D.on(cb, 'change', () => { App.begin(); set(cb.checked); App.end(); }); el._inputs.push(() => { cb.checked = !!get(); }); }
      else if (pd.type === 'string') { const inp = D.add(v, 'input', 'txt'); inp.value = get(); D.on(inp, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); }); D.on(inp, 'focus', () => App.begin()); D.on(inp, 'blur', () => { set(inp.value); App.end(); }); el._inputs.push(() => { if (document.activeElement !== inp) inp.value = get(); }); }
      else if (pd.type === 'layer' || pd.type === 'field') {
        const sel = D.add(v, 'select', 'sel');
        const opts = pd.type === 'layer' ? App.comp.layers.filter((l) => l.type === 'geometry').map((l) => [l.id, l.name]) : App.comp.fields.map((f) => [f.id, f.name]);
        D.add(sel, 'option', null, '（无）').value = '';
        opts.forEach((o) => { const op = D.add(sel, 'option', null, o[1]); op.value = o[0]; });
        sel.value = get() || '';
        D.on(sel, 'change', () => { App.begin(); set(sel.value || null); App.end(); });
      }
    }
    nodeEls.set(node.id, el);
    return el;
  }

  function dotPos(nodeId, port, dir) {
    const el = nodeEls.get(nodeId);
    if (!el) return null;
    const dot = el.querySelector('.nd-dot[data-port="' + port + '"][data-dir="' + dir + '"]');
    if (!dot) return null;
    const cr = canvas.getBoundingClientRect(), r = dot.getBoundingClientRect();
    return [(r.left + r.width / 2 - cr.left) / zoom, (r.top + r.height / 2 - cr.top) / zoom];
  }
  function drawWires() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const g = App.comp.nodeGraph;
    svg.style.width = canvas.scrollWidth + 'px'; svg.style.height = canvas.scrollHeight + 'px';
    for (const e of g.edges) {
      const a = dotPos(e.from, e.fromPort, 'out'), b = dotPos(e.to, e.toPort, 'in');
      if (!a || !b) continue;
      const from = g.nodes.find((n) => n.id === e.from);
      const col = from ? N.PORT_COLORS[N.TYPES[from.type].outputs[e.fromPort]] : '#888';
      const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
      const p = D.svg('path', { d: 'M' + a[0] + ' ' + a[1] + ' C' + (a[0] + dx) + ' ' + a[1] + ', ' + (b[0] - dx) + ' ' + b[1] + ', ' + b[0] + ' ' + b[1], class: 'nd-wire' + (wireSel === e.id ? ' sel' : ''), stroke: col });
      p.dataset.id = e.id;
      const hit = D.svg('path', { d: p.getAttribute('d'), class: 'nd-wire-hit' });
      hit.dataset.id = e.id;
      svg.appendChild(p); svg.appendChild(hit);
    }
  }

  ND.render = function () {
    if (!root || root.offsetParent === null) return;
    nodeEls.clear();
    for (const el of Array.from(canvas.querySelectorAll('.nd-node'))) el.remove();
    const g = App.comp.nodeGraph;
    g.nodes.forEach((n) => { if (!N.TYPES[n.type].hidden) buildNode(n); });
    ND.applyView();
    drawWires();
    ND.updateStatus();
  };
  ND.update = function () { if (!root || root.offsetParent === null) return; nodeEls.forEach((el) => (el._inputs || []).forEach((f) => f())); ND.updateStatus(); };
  ND.refreshSel = function () { nodeEls.forEach((el, id) => el.classList.toggle('sel', ND.sel.has(id))); drawWires(); ND.updateStatus(); };

  function describeOut(o) {
    if (!o) return '（无输出）';
    if (o.kind === 'mesh') { const m = o.mesh, b = FM.Mesh.bbox(m); return '网格 · ' + m.pos.length / 3 + ' 顶点 · ' + m.idx.length / 3 + ' 三角形 · 包围盒 ' + U.fmt(b.x1 - b.x0, 0) + '×' + U.fmt(b.y1 - b.y0, 0) + '×' + U.fmt(b.z1 - b.z0, 0); }
    if (o.kind === 'path') return '轮廓 · ' + o.contours.length + ' 条 · ' + o.contours.reduce((a, c) => a + c.pts.length, 0) + ' 个点';
    if (o.kind === 'points') return '点 · ' + o.pts.length + ' 个';
    if (o.kind === 'field') return ({ falloff: '距离衰减场', noise: '噪声场', vortex: '旋涡场' })[o.state.type] + ' · 强度 ' + U.fmt(o.state.strength, 2) + ' · 范围 ' + U.fmt(o.state.radius, 0);
    if (o.kind === 'scalar') return '标量 · ' + U.fmt(o.value, 3);
    if (o.kind === 'vector') return '向量 · [' + U.fmtVec(o.value, 2) + ']';
    if (o.kind === 'color') return '颜色 · ' + U.rgb2hex(o.value);
    return '';
  }
  ND.updateStatus = function () {
    if (!status) return;
    const comp = App.comp, g = comp.nodeGraph, ctx = App.ctx();
    if (wireSel) { const e = g.edges.find((x) => x.id === wireSel); if (e) { let res = ''; try { res = describeOut(N.output(ctx, g, e.from, e.fromPort)); } catch (err) { res = '求值出错：' + err.message; } status.textContent = N.describeEdge(comp, e) + '　｜　当前结果：' + res; return; } wireSel = null; }
    if (ND.sel.size === 1) {
      const id = Array.from(ND.sel)[0], node = g.nodes.find((n) => n.id === id);
      if (node) {
        const def = N.TYPES[node.type];
        let s = node.name + '（' + def.name + '）';
        for (const port in def.outputs) { let res; try { res = describeOut(N.output(ctx, g, node.id, port)); } catch (err) { res = '求值出错：' + err.message; } s += '　｜　输出：' + res; }
        const users = g.edges.filter((e) => e.from === id).map((e) => g.nodes.find((n) => n.id === e.to)).filter(Boolean).map((n) => n.name);
        if (users.length) s += '　｜　使用者：' + users.join('、');
        status.textContent = s; return;
      }
    }
    status.textContent = ND.sel.size > 1 ? '已选 ' + ND.sel.size + ' 个节点' : '拖动端口连线；点击连线查看含义与当前结果；滚轮+Ctrl 缩放，拖动空白处平移。';
  };

  function onDown(e) {
    const dot = e.target.closest('.nd-dot');
    const head = e.target.closest('.nd-head');
    const wire = e.target.closest('.nd-wire-hit');
    const nodeEl = e.target.closest('.nd-node');
    if (dot) {
      e.preventDefault(); e.stopPropagation();
      const comp = App.comp, g = comp.nodeGraph;
      const node = g.nodes.find((n) => n.id === nodeEl.dataset.id), dir = dot.dataset.dir, port = dot.dataset.port;
      let src = null;
      if (dir === 'out') src = { node: node, port: port };
      else { const ex = g.edges.find((x) => x.to === node.id && x.toPort === port); if (ex) { const fn = g.nodes.find((n) => n.id === ex.from); if (fn) { src = { node: fn, port: ex.fromPort }; App.begin(); N.disconnect(comp, ex.id); App.changed('value'); } } }
      if (!src) return;
      const rubber = D.svg('path', { class: 'nd-wire rubber', stroke: N.PORT_COLORS[N.TYPES[src.node.type].outputs[src.port]] });
      svg.appendChild(rubber);
      const cr = canvas.getBoundingClientRect();
      const start = dotPos(src.node.id, src.port, 'out');
      const mv = (ev) => {
        const x = (ev.clientX - cr.left) / zoom, y = (ev.clientY - cr.top) / zoom;
        const dx = Math.max(40, Math.abs(x - start[0]) * 0.5);
        rubber.setAttribute('d', 'M' + start[0] + ' ' + start[1] + ' C' + (start[0] + dx) + ' ' + start[1] + ', ' + (x - dx) + ' ' + y + ', ' + x + ' ' + y);
        const t = document.elementFromPoint(ev.clientX, ev.clientY), td = t && t.closest('.nd-dot');
        canvas.querySelectorAll('.nd-dot.hot').forEach((d) => d.classList.remove('hot'));
        if (td && td.dataset.dir === 'in') td.classList.add('hot');
      };
      const up = (ev) => {
        window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true);
        rubber.remove();
        const t = document.elementFromPoint(ev.clientX, ev.clientY), td = t && t.closest('.nd-dot');
        if (td && td.dataset.dir === 'in') {
          const tn = g.nodes.find((n) => n.id === td.closest('.nd-node').dataset.id);
          if (N.canConnect(comp, src.node, src.port, tn, td.dataset.port)) { if (!App.ui.pending) App.begin(); N.connect(comp, src.node, src.port, tn, td.dataset.port); App.changed(); App.end(); }
          else App.toast('端口类型不匹配或会形成循环');
        }
        ND.render();
      };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
      return;
    }
    if (wire) { wireSel = wire.dataset.id; ND.sel.clear(); ND.refreshSel(); return; }
    if (head || (nodeEl && e.target.closest('.nd-params') === null && !e.target.closest('input,select,textarea,button'))) {
      const id = nodeEl.dataset.id, node = App.comp.nodeGraph.nodes.find((n) => n.id === id);
      if (!node) return;
      if (!ND.sel.has(id)) { if (!(e.shiftKey || e.ctrlKey || e.metaKey)) ND.sel.clear(); ND.sel.add(id); }
      wireSel = null; ND.refreshSel();
      if (!head) return;
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY, ox = node.x, oy = node.y, el = nodeEl;
      let moved = false;
      const mv = (ev) => { const dx = (ev.clientX - x0) / zoom, dy = (ev.clientY - y0) / zoom; if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return; if (!moved) { moved = true; App.begin(); } node.x = Math.round(ox + dx); node.y = Math.round(oy + dy); el.style.left = node.x + 'px'; el.style.top = node.y + 'px'; drawWires(); };
      const up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); if (moved) App.end(); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true);
    }
  }

  ND.add = function (type, x, y) {
    const comp = App.comp;
    App.begin();
    const node = N.create(comp, type, x === undefined ? Math.round((200 - panX) / zoom) : x, y === undefined ? Math.round((120 - panY) / zoom) : y);
    if (type === 'display') { const L = M.layer('geometry', N.TYPES.display.name + ' ' + (comp.layers.filter((l) => l.type === 'geometry').length + 1)); comp.layers.unshift(L); M.assignIds(L, L.id); node.params.layerId.value = L.id; L.sourceNode = node.id; }
    if (type === 'emit' || type === 'collide') {
      let L = comp.layers.find((l) => l.type === 'particles');
      if (!L) { L = M.layer('particles', '粒子'); comp.layers.unshift(L); M.assignIds(L, L.id); }
      node.params.layerId.value = L.id;
      if (type === 'emit') { const em = L.particles.emitters[0]; em.source.type = 'geo'; em.source.nodeId = node.id; node.params.emitterId.value = em.id; }
      else { const c = { id: U.uid('cl'), name: '碰撞体 ' + (L.particles.colliders.length + 1), nodeId: node.id, bounce: M.prop(0.4), friction: M.prop(0.2), hitColor: M.prop([1, 0.4, 0.1, 1]), hitColorMix: M.prop(0.3), hitLife: M.prop(1), secondary: { enabled: false, count: M.prop(2), speed: M.prop(300), life: M.prop(0.4), size: M.prop(0.5) } }; L.particles.colliders.push(c); node.params.colliderId.value = c.id; }
    }
    ND.sel.clear(); ND.sel.add(node.id);
    App.changed(); App.end();
    return node;
  };
  ND.duplicate = function () {
    const comp = App.comp, g = comp.nodeGraph;
    if (!ND.sel.size) return;
    App.begin();
    const map = {}, news = [];
    g.nodes.filter((n) => ND.sel.has(n.id)).forEach((n) => {
      const c = U.clone(n); c.id = U.uid('nd'); c.x += 40; c.y += 40; c.name = n.name + ' 副本';
      map[n.id] = c.id; news.push(c);
      if (n.type === 'display') { const L = M.cloneLayer(M.layerById(comp, n.params.layerId.value) || M.layer('geometry', '几何')); comp.layers.unshift(L); M.assignIds(L, L.id); c.params.layerId.value = L.id; L.sourceNode = c.id; L.name = (L.name || '几何') + ' 副本'; }
      else if (n.type === 'emit' || n.type === 'collide') { c.params.layerId.value = ''; }
      g.nodes.push(c);
    });
    g.edges.filter((e) => map[e.from] && map[e.to]).forEach((e) => { const c = U.clone(e); c.id = U.uid('eg'); c.from = map[c.from]; c.to = map[c.to]; g.edges.push(c); });
    M.assignIds(g, comp.id + ':graph');
    ND.sel.clear(); news.forEach((n) => ND.sel.add(n.id));
    App.changed(); App.end();
  };
  ND.group = function () {
    const comp = App.comp, g = comp.nodeGraph;
    const ids = Array.from(ND.sel).filter((id) => { const n = g.nodes.find((x) => x.id === id); return n && !N.TYPES[n.type].consumer && n.type !== 'group'; });
    if (!ids.length) { App.toast('请选择要封装的节点（使用者节点不能封装）'); return; }
    App.begin();
    const inner = { nodes: [], edges: [] };
    const set = new Set(ids);
    const gx = Math.round(ids.reduce((a, id) => a + g.nodes.find((n) => n.id === id).x, 0) / ids.length), gy = Math.round(ids.reduce((a, id) => a + g.nodes.find((n) => n.id === id).y, 0) / ids.length);
    const gin = M.node('groupIn', '组输入', 0, 0), gout = M.node('groupOut', '组输出', 0, 0);
    let minx = Infinity, maxx = -Infinity;
    ids.forEach((id) => { const n = g.nodes.find((x) => x.id === id); n.x -= gx; n.y -= gy; minx = Math.min(minx, n.x); maxx = Math.max(maxx, n.x); inner.nodes.push(n); });
    gin.x = minx - 200; gin.y = 0; gout.x = maxx + 200; gout.y = 0;
    inner.nodes.push(gin, gout);
    g.edges.filter((e) => set.has(e.from) && set.has(e.to)).forEach((e) => inner.edges.push(e));
    const extIn = g.edges.filter((e) => !set.has(e.from) && set.has(e.to)), extOut = g.edges.filter((e) => set.has(e.from) && !set.has(e.to));
    const grp = M.node('group', '节点组 ' + (g.nodes.filter((n) => n.type === 'group').length + 1), gx, gy);
    grp.inner = inner;
    if (extIn.length) { const e = extIn[0]; grp._in = { from: e.from, fromPort: e.fromPort }; inner.edges.push(M.edge(gin.id, 'out', e.to, e.toPort)); }
    if (extOut.length) { const e = extOut[0]; grp._out = { to: e.to, toPort: e.toPort }; inner.edges.push(M.edge(e.from, e.fromPort, gout.id, 'in')); }
    g.nodes = g.nodes.filter((n) => !set.has(n.id));
    g.edges = g.edges.filter((e) => !((set.has(e.from) && set.has(e.to)) || (!set.has(e.from) && set.has(e.to)) || (set.has(e.from) && !set.has(e.to))));
    g.nodes.push(grp);
    if (grp._in) g.edges.push(M.edge(grp._in.from, grp._in.fromPort, grp.id, 'in'));
    if (grp._out) g.edges.push(M.edge(grp.id, 'out', grp._out.to, grp._out.toPort));
    M.assignIds(g, comp.id + ':graph');
    ND.sel.clear(); ND.sel.add(grp.id);
    App.changed(); App.end();
    App.toast('已封装为节点组（双击节点组可拆开）');
  };
  ND.ungroup = function (node) {
    const comp = App.comp, g = comp.nodeGraph;
    if (!node) { const id = Array.from(ND.sel)[0]; node = g.nodes.find((n) => n.id === id); }
    if (!node || node.type !== 'group' || !node.inner) return;
    App.begin();
    const inner = node.inner;
    inner.nodes.forEach((n) => { if (!N.TYPES[n.type].hidden) { n.x += node.x; n.y += node.y; g.nodes.push(n); } });
    const gin = inner.nodes.find((n) => n.type === 'groupIn'), gout = inner.nodes.find((n) => n.type === 'groupOut');
    const src = N.sourceOf(g, node.id, 'in');
    inner.edges.forEach((e) => { if (gin && e.from === gin.id && src) g.edges.push(M.edge(src.node.id, src.port, e.to, e.toPort)); else if (gout && e.to === gout.id) { const dst = g.edges.find((x) => x.from === node.id); if (dst) g.edges.push(M.edge(e.from, e.fromPort, dst.to, dst.toPort)); } else g.edges.push(e); });
    g.edges = g.edges.filter((e) => e.from !== node.id && e.to !== node.id);
    g.nodes = g.nodes.filter((n) => n.id !== node.id);
    ND.sel.clear();
    App.changed(); App.end();
  };
  ND.removeSel = function () {
    const comp = App.comp, g = comp.nodeGraph;
    if (wireSel) { App.begin(); N.disconnect(comp, wireSel); wireSel = null; App.changed(); App.end(); return; }
    if (!ND.sel.size) return;
    App.begin();
    ND.sel.forEach((id) => N.removeNode(comp, id));
    ND.sel.clear();
    App.changed(); App.end();
  };
  ND.arrange = function () {
    const comp = App.comp, g = comp.nodeGraph;
    App.begin();
    const depth = new Map();
    const calc = (n, guard) => {
      if (depth.has(n.id)) return depth.get(n.id);
      if (guard > 50) return 0;
      let d = 0;
      for (const e of g.edges) if (e.to === n.id) { const p = g.nodes.find((x) => x.id === e.from); if (p) d = Math.max(d, calc(p, guard + 1) + 1); }
      depth.set(n.id, d); return d;
    };
    const cols = {};
    g.nodes.forEach((n) => { const d = calc(n, 0); (cols[d] = cols[d] || []).push(n); });
    Object.keys(cols).forEach((d) => cols[d].forEach((n, i) => { n.x = 40 + d * 250; n.y = 40 + i * 190; }));
    App.changed(); App.end();
  };
})();
