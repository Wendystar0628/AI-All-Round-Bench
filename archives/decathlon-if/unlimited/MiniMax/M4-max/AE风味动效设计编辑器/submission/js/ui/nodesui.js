/* 节点编辑器：可视化节点图（创建、连接、断开、分支、复制、成组/解组），参数可编辑并支持关键帧 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model, U = AE.U, A = AE.App, UI = AE.UI, el = UI.el, N = AE.Nodes;
  const NE = (AE.NodeEditor = {});
  let body, view, world, wires, infoEl, L = null, graph = null, inner = null, sel = new Set(), wireSel = null, pan = { x: 24, y: 20, z: 1 }, drag = null, dots = new Map(), fitted = new Set();
  const NODE_W = 168;

  NE.init = () => {
    body = document.getElementById('nodes-body');
    const act = document.getElementById('nodes-actions');
    act.textContent = '';
    act.append(
      el('button', { class: 'mini', text: '+ 节点', title: '添加节点（也可在空白处右键）', onclick: (e) => addMenu(e.clientX, e.clientY, null) }),
      el('button', { class: 'mini', text: '成组', title: '把选中的节点封装成组（Ctrl+G）', onclick: () => group() }),
      el('button', { class: 'mini', text: '解组', title: '解散选中的组（Ctrl+Shift+G）', onclick: () => ungroup() }),
      el('button', { class: 'mini', text: '适应', title: '缩放到全部节点', onclick: () => { fit(); } }),
      el('button', { class: 'mini', text: '⤢', title: '最大化 / 还原面板', onclick: () => toggleMax('p-nodes') }),
    );
    A.on('select', onSelect); A.on('project', () => { if (L && !M.findLayer(A.comp(), L.id)) L = null; onSelect(); }); A.on('change', () => { if (graph) { drawWires(); updateInfo(); } }); A.on('time', updateInfo);
    onSelect();
  };
  function toggleMax(id) { const p = document.getElementById(id); const on = p.classList.toggle('max'); if (on) { const r = document.getElementById('stage').getBoundingClientRect(); p.style.left = r.left + 'px'; p.style.top = r.top + 'px'; p.style.width = r.width + 'px'; p.style.height = r.height + 'px'; } else { p.style.left = p.style.top = p.style.width = p.style.height = ''; } A.requestRender(); }
  NE.toggleMax = toggleMax;
  function onSelect() {
    const l = A.layer();
    L = l && l.type === 'geo' && l.nodes ? l : null;
    inner = null; sel.clear(); wireSel = null;
    graph = L ? L.nodes : null;
    if (L && !fitted.has(L.id)) { fitted.add(L.id); setTimeout(fit, 30); }
    render();
  }
  function render() {
    body.textContent = '';
    dots = new Map();
    if (!L) {
      const l = A.layer(), c = A.comp();
      const box = el('div', { class: 'empty' });
      if (l && l.type === 'geo') { box.appendChild(el('div', { text: '这个几何图层还没有节点图' }), el('div', { style: { marginTop: '8px' } }, el('button', { class: 'btn', text: '转为节点几何', onclick: () => A.geoToNodes(l) }))); }
      else {
        box.appendChild(el('div', { text: '选中一个「三维几何」图层来编辑它的节点图' }));
        const list = c.layers.filter((q) => q.type === 'geo' && q.nodes);
        if (list.length) { const ul = el('div', { style: { marginTop: '8px' } }); for (const q of list) ul.appendChild(el('button', { class: 'btn sm', style: { margin: '2px' }, text: q.name, onclick: () => A.selectLayer(q) })); box.appendChild(ul); }
      }
      body.appendChild(box);
      return;
    }
    view = el('div', { class: 'node-view', tabindex: '0' });
    if (inner) view.appendChild(el('div', { style: { position: 'absolute', left: '6px', top: '4px', zIndex: 5 } }, el('button', { class: 'mini', text: '‹ 返回 ' + graph.groups[inner].name, onclick: () => { inner = null; graph = L.nodes; sel.clear(); render(); } })));
    world = el('div', { class: 'node-world' });
    wires = U.svg('svg', { class: 'node-wires', width: 6000, height: 6000 });
    world.appendChild(wires);
    for (const n of graph.nodes) world.appendChild(nodeEl(n));
    infoEl = el('div', { style: { position: 'absolute', left: '6px', bottom: '4px', right: '6px', color: 'var(--dim)', fontSize: '11px', pointerEvents: 'none' } });
    view.append(el('div', { class: 'grid' }), world, infoEl);
    body.appendChild(view);
    applyPan();
    view.addEventListener('pointerdown', onDown); view.addEventListener('pointermove', onMove); view.addEventListener('pointerup', onUp); view.addEventListener('wheel', onWheel, { passive: false }); view.addEventListener('contextmenu', onCtx); view.addEventListener('keydown', onKey);
    requestAnimationFrame(() => { drawWires(); updateInfo(); });
  }
  function applyPan() { world.style.transform = 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + pan.z + ')'; }
  function portPos(id, dir, port) { const d = dots.get(id + '|' + dir + '|' + port), n = graph.nodes.find((q) => q.id === id); if (!d || !n) return null; return [n.x + d.offsetLeft + 5, n.y + d.offsetTop + 5]; }
  function drawWires() {
    if (!wires) return;
    wires.textContent = '';
    for (const n of graph.nodes) {
      const ports = N.portsOf(graph, n).inputs;
      for (const k in n.inputs) {
        const c = n.inputs[k], list = Array.isArray(c) ? c : [c];
        for (const e of list) {
          const a = portPos(e.node, 'out', e.port), b = portPos(n.id, 'in', k);
          if (!a || !b) continue;
          const type = N.outputType(graph, graph.nodes.find((q) => q.id === e.node), e.port), col = N.PORT_COLORS[type] || '#8a8f98';
          const dx = Math.max(36, Math.abs(b[0] - a[0]) / 2), s = wireSel && wireSel.to === n.id && wireSel.port === k && wireSel.from === e.node && wireSel.fport === e.port;
          const p = U.svg('path', { d: 'M' + a[0] + ' ' + a[1] + ' C' + (a[0] + dx) + ' ' + a[1] + ' ' + (b[0] - dx) + ' ' + b[1] + ' ' + b[0] + ' ' + b[1], stroke: s ? '#fff' : col });
          const w = { to: n.id, port: k, from: e.node, fport: e.port };
          p.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); wireSel = w; sel.clear(); markSel(); drawWires(); });
          p.addEventListener('dblclick', (ev) => { ev.stopPropagation(); A.edit('断开连线', () => N.disconnect(graph, graph.nodes.find((q) => q.id === w.to), w.port, w.from, w.fport)); wireSel = null; A.changed('nodes'); });
          p.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); UI.menu([{ label: '断开这条连线', run: () => { A.edit('断开连线', () => N.disconnect(graph, graph.nodes.find((q) => q.id === w.to), w.port, w.from, w.fport)); A.changed('nodes'); } }], ev.clientX, ev.clientY); });
          wires.appendChild(p);
        }
      }
    }
    if (drag && drag.type === 'wire' && drag.cur) { const a = drag.a, b = drag.cur, dx = Math.max(36, Math.abs(b[0] - a[0]) / 2); wires.appendChild(U.svg('path', { d: 'M' + a[0] + ' ' + a[1] + ' C' + (a[0] + dx) + ' ' + a[1] + ' ' + (b[0] - dx) + ' ' + b[1] + ' ' + b[0] + ' ' + b[1], stroke: drag.color, 'stroke-dasharray': '5 4' })); }
  }
  function nodeEl(n) {
    const d = N.nodeDef(graph, n), ports = N.portsOf(graph, n);
    const box = el('div', { class: 'node' + (sel.has(n.id) ? ' sel' : ''), data: { id: n.id } });
    box.style.left = n.x + 'px'; box.style.top = n.y + 'px';
    const head = el('div', { class: 'nh', style: { background: d.color || '#5c6470' } }, [el('span', { class: 'nt', text: n.name })]);
    if (n.type === 'group') head.appendChild(el('span', { class: 'nx', text: '⇥', title: '进入组编辑', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); enterGroup(n); } }));
    head.appendChild(el('span', { class: 'nx', text: '×', title: '删除节点', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); sel = new Set([n.id]); removeSel(); } }));
    const nb = el('div', { class: 'nb' }), cols = el('div', { class: 'ports' }), inCol = el('div', { class: 'pcol in' }), outCol = el('div', { class: 'pcol out' });
    ports.inputs.forEach((p) => inCol.appendChild(portEl(n, p, 'in')));
    ports.outputs.forEach((p) => outCol.appendChild(portEl(n, p, 'out')));
    cols.append(inCol, outCol);
    nb.appendChild(cols);
    for (const q of d.params || []) nb.appendChild(paramEl(n, q));
    if (n.type === 'output' || n.type === 'viewer') { const inf = el('div', { class: 'ninfo', text: '' }); n._info = inf; nb.appendChild(inf); }
    box.append(head, nb);
    return box;
  }
  function portEl(n, p, dir) {
    const dot = el('span', { class: 'dot', style: { background: N.PORT_COLORS[p.type] || '#8a8f98' }, title: (dir === 'in' ? '输入' : '输出') + '：' + p.label + '（' + N.PORT_LABELS[p.type] + '）' });
    dots.set(n.id + '|' + dir + '|' + p.name, dot);
    dot.addEventListener('pointerdown', (e) => { e.stopPropagation(); startWire(n, p, dir, e); });
    return el('div', { class: 'port' }, dir === 'in' ? [dot, el('span', { text: p.label })] : [el('span', { text: p.label }), dot]);
  }
  const paramPath = (n) => (inner ? 'nodes.groups.' + inner + '.graph.nodes.' : 'nodes.nodes.') + graph.nodes.indexOf(n) + '.params.';
  function paramEl(n, q) {
    const path = paramPath(n) + q.key, pr = M.getProp(L, path), v = M.evalProp(L, path, A.time);
    const row = el('div', { class: 'prm' }, [el('label', { text: q.label, title: q.label })]);
    const set = (x) => { A.setPropQuiet(L, path, x); A.changed('nodes'); };
    const b = () => A.begin(), e = () => A.commit('节点参数');
    if (q.type === 'num') row.appendChild(UI.num({ value: typeof v === 'number' ? v : 0, step: Math.abs(q.def) < 1 ? 0.01 : Math.abs(q.def) < 20 ? 0.5 : 1, digits: Math.abs(q.def) < 1 ? 3 : 2, min: q.min, max: q.max, onBegin: b, onEnd: e, onInput: set }));
    else if (q.type === 'vec') { const wrap = el('span', { class: 'vec' }), n2 = Array.isArray(v) ? v.length : 2; for (let i = 0; i < n2; i++) wrap.appendChild(UI.num({ value: Array.isArray(v) ? v[i] : 0, step: 1, digits: 1, onBegin: b, onEnd: e, onInput: (x) => { const nv = (Array.isArray(v) ? v.slice() : [0, 0]); nv[i] = x; set(nv); } })); row.appendChild(wrap); }
    else if (q.type === 'color') row.appendChild(UI.color({ value: Array.isArray(v) ? v : [1, 1, 1, 1], onBegin: b, onEnd: e, onInput: set }));
    else if (q.type === 'bool') { const cb = el('input', { type: 'checkbox' }); cb.checked = !!v; cb.addEventListener('change', () => set(cb.checked)); row.appendChild(cb); }
    else if (q.type === 'select') row.appendChild(UI.select({ options: q.options, value: v, onChange: (x) => { A.edit('节点参数', () => { pr.v = x; }); A.changed('nodes'); } }));
    else if (q.type === 'layer') row.appendChild(UI.select({ options: [['', '（选择）']].concat(A.comp().layers.filter((x) => !q.filter || x.type === q.filter).map((x) => [x.id, x.name])), value: v || '', onChange: (x) => { A.edit('节点参数', () => { pr.v = x; }); A.changed('nodes'); } }));
    else if (q.type === 'field') row.appendChild(UI.select({ options: [['', '（选择）']].concat((M.project().fields || []).map((x) => [x.id, x.name])), value: v || '', onChange: (x) => { A.edit('节点参数', () => { pr.v = x; }); A.changed('nodes'); } }));
    else { const t = el('input', { class: 'txt', value: v || '' }); t.addEventListener('keydown', (ev) => ev.stopPropagation()); t.addEventListener('change', () => { A.edit('节点参数', () => { pr.v = t.value; }); A.changed('nodes'); }); row.appendChild(t); }
    return row;
  }
  function updateInfo() {
    if (!L || !graph || !infoEl) return;
    for (const n of graph.nodes) if (n._info) { try { n._info.textContent = N.describe(N.evalPort(L, graph, n.id, 'geo', A.time)); } catch (err) { n._info.textContent = '（未连接）'; } }
    const err = N.errors.get(L.id);
    infoEl.textContent = err ? '错误：' + err : '节点 ' + graph.nodes.length + ' 个 · 连线 ' + countWires() + ' 条' + (inner ? ' · 组内编辑中' : '');
    infoEl.style.color = err ? 'var(--err)' : 'var(--dim)';
  }
  function countWires() { let n = 0; for (const x of graph.nodes) for (const k in x.inputs) n += Array.isArray(x.inputs[k]) ? x.inputs[k].length : 1; return n; }
  function markSel() { for (const b of world.querySelectorAll('.node')) b.classList.toggle('sel', sel.has(b.dataset.id)); }
  function fit() {
    if (!graph || !graph.nodes.length || !view) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of world.querySelectorAll('.node')) { const n = graph.nodes.find((q) => q.id === b.dataset.id); x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + b.offsetWidth); y1 = Math.max(y1, n.y + b.offsetHeight); }
    const r = view.getBoundingClientRect(), z = U.clamp(Math.min((r.width - 24) / (x1 - x0), (r.height - 40) / (y1 - y0)), 0.35, 1.3);
    pan.z = z; pan.x = (r.width - (x1 - x0) * z) / 2 - x0 * z; pan.y = Math.max(8, (r.height - (y1 - y0) * z) / 2 - y0 * z);
    applyPan();
  }
  const toWorld = (e) => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left - pan.x) / pan.z, (e.clientY - r.top - pan.y) / pan.z]; };
  function startWire(n, p, dir, e) {
    view.focus();
    const a = portPos(n.id, dir, p.name);
    drag = { type: 'wire', from: n, port: p, dir, a, cur: a, color: N.PORT_COLORS[p.type] || '#8a8f98' };
    view.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function onDown(e) {
    view.focus();
    if (e.button !== 0) return;
    const t = e.target, nodeElm = t.closest('.node'), wp = toWorld(e);
    if (nodeElm) {
      const n = graph.nodes.find((q) => q.id === nodeElm.dataset.id);
      if (!t.closest('.nh')) { if (!e.shiftKey) { sel = new Set([n.id]); markSel(); } return; }
      if (e.shiftKey) { if (sel.has(n.id)) sel.delete(n.id); else sel.add(n.id); markSel(); return; }
      if (!sel.has(n.id)) { sel = new Set([n.id]); markSel(); }
      wireSel = null;
      drag = { type: 'node', sx: e.clientX, sy: e.clientY, items: [...sel].map((id) => ({ n: graph.nodes.find((q) => q.id === id), x: graph.nodes.find((q) => q.id === id).x, y: graph.nodes.find((q) => q.id === id).y })), moved: false };
      view.setPointerCapture(e.pointerId);
      return;
    }
    if (t === wires || t.closest('.node-wires')) return;
    if (!e.shiftKey) { sel.clear(); wireSel = null; markSel(); drawWires(); }
    drag = { type: e.ctrlKey ? 'pan' : 'box', sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, w0: wp };
    if (drag.type === 'box') { drag.box = el('div', { style: { position: 'absolute', border: '1px solid var(--accent)', background: 'rgba(255,122,26,.12)', pointerEvents: 'none', zIndex: 6 } }); view.appendChild(drag.box); }
    view.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    if (!drag) return;
    if (drag.type === 'node') {
      const dx = (e.clientX - drag.sx) / pan.z, dy = (e.clientY - drag.sy) / pan.z;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      if (!drag.moved) { drag.moved = true; A.begin(); }
      for (const it of drag.items) { it.n.x = Math.round((it.x + dx) / 5) * 5; it.n.y = Math.round((it.y + dy) / 5) * 5; const b = world.querySelector('.node[data-id="' + it.n.id + '"]'); if (b) { b.style.left = it.n.x + 'px'; b.style.top = it.n.y + 'px'; } }
      drawWires();
    } else if (drag.type === 'wire') { drag.cur = toWorld(e); const d = document.elementFromPoint(e.clientX, e.clientY); for (const x of world.querySelectorAll('.dot.hl')) x.classList.remove('hl'); if (d && d.classList.contains('dot')) d.classList.add('hl'); drawWires(); }
    else if (drag.type === 'pan') { pan.x = drag.px + (e.clientX - drag.sx); pan.y = drag.py + (e.clientY - drag.sy); applyPan(); }
    else if (drag.type === 'box') {
      const r = view.getBoundingClientRect(), x0 = Math.min(drag.sx, e.clientX) - r.left, y0 = Math.min(drag.sy, e.clientY) - r.top;
      drag.box.style.left = x0 + 'px'; drag.box.style.top = y0 + 'px'; drag.box.style.width = Math.abs(e.clientX - drag.sx) + 'px'; drag.box.style.height = Math.abs(e.clientY - drag.sy) + 'px';
      const a = drag.w0, b = toWorld(e);
      for (const n of graph.nodes) { const el2 = world.querySelector('.node[data-id="' + n.id + '"]'), w = el2 ? el2.offsetWidth : NODE_W, h = el2 ? el2.offsetHeight : 80; if (n.x + w > Math.min(a[0], b[0]) && n.x < Math.max(a[0], b[0]) && n.y + h > Math.min(a[1], b[1]) && n.y < Math.max(a[1], b[1])) sel.add(n.id); else if (!e.shiftKey) sel.delete(n.id); }
      markSel();
    }
  }
  function onUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    try { view.releasePointerCapture(e.pointerId); } catch (err) { /* 已释放 */ }
    if (d.type === 'node') { if (d.moved) A.commit('移动节点'); return; }
    if (d.type === 'box') { if (d.box) d.box.remove(); return; }
    if (d.type === 'wire') {
      for (const x of world.querySelectorAll('.dot.hl')) x.classList.remove('hl');
      const t = document.elementFromPoint(e.clientX, e.clientY), dot = t && t.closest('.dot'), nodeElm = t && t.closest('.node');
      const drop = toWorld(e);
      const tryConnect = (toNode, toPort) => { const ok = d.dir === 'out' ? N.connect(graph, d.from, d.port.name, toNode, toPort) : N.connect(graph, toNode, toPort, d.from, d.port.name); if (ok) { A.edit('连接节点', () => {}); A.changed('nodes'); } else UI.toast('端口类型不兼容'); return ok; };
      if (dot) { for (const [k, el2] of dots) if (el2 === dot) { const [id, dir, port] = k.split('|'); if (dir !== d.dir) tryConnect(graph.nodes.find((q) => q.id === id), port); return; } }
      if (nodeElm && d.dir === 'out') { const n = graph.nodes.find((q) => q.id === nodeElm.dataset.id), inp = N.portsOf(graph, n).inputs.find((p) => N.canConnect(d.port.type, p.type)); if (inp) { tryConnect(n, inp.name); return; } }
      if (!nodeElm && d.dir === 'out') { addMenu(e.clientX, e.clientY, { from: d.from, port: d.port, x: drop[0], y: drop[1] }); return; }
      drawWires();
    }
  }
  function onWheel(e) { e.preventDefault(); const r = view.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, f = Math.exp(-e.deltaY * 0.0015), z = U.clamp(pan.z * f, 0.3, 2.2); pan.x = mx - ((mx - pan.x) / pan.z) * z; pan.y = my - ((my - pan.y) / pan.z) * z; pan.z = z; applyPan(); }
  function onCtx(e) {
    e.preventDefault();
    const nodeElm = e.target.closest('.node');
    if (nodeElm) { const n = graph.nodes.find((q) => q.id === nodeElm.dataset.id); if (!sel.has(n.id)) { sel = new Set([n.id]); markSel(); } UI.menu([{ head: n.name }, { label: '复制节点', kbd: 'Ctrl+D', run: duplicate }, { label: n.type === 'group' ? '进入组' : '封装为组', run: () => (n.type === 'group' ? enterGroup(n) : group()) }, { label: '删除节点', kbd: 'Delete', run: removeSel }], e.clientX, e.clientY); return; }
    addMenu(e.clientX, e.clientY, null);
  }
  function addMenu(x, y, link) {
    const wp = link ? [link.x, link.y] : toWorld({ clientX: x, clientY: y });
    const items = [];
    const cats = {};
    for (const k in N.TYPES) { if (k === 'groupIn' || k === 'groupOut') continue; (cats[N.TYPES[k].cat] || (cats[N.TYPES[k].cat] = [])).push(k); }
    for (const cat in cats) {
      items.push({ head: cat });
      for (const k of cats[cat]) {
        const d = N.TYPES[k];
        if (link && !d.inputs.some((p) => N.canConnect(link.port.type, p.type))) continue;
        items.push({ label: d.label, run: () => { A.edit('添加节点', () => { const n = N.newNode(graph, k, Math.round(wp[0] / 5) * 5, Math.round(wp[1] / 5) * 5); if (link) { const inp = d.inputs.find((p) => N.canConnect(link.port.type, p.type)); if (inp) N.connect(graph, link.from, link.port.name, n, inp.name); } sel = new Set([n.id]); }); render(); A.changed('nodes'); } });
      }
    }
    UI.menu(items, x, y, 'ctx node-menu');
  }
  function removeSel() {
    if (!sel.size && !wireSel) return;
    A.edit('删除节点', () => { for (const id of sel) N.removeNode(graph, id); if (wireSel) N.disconnect(graph, graph.nodes.find((q) => q.id === wireSel.to), wireSel.port, wireSel.from, wireSel.fport); });
    sel.clear(); wireSel = null; render(); A.changed('nodes');
  }
  function duplicate() {
    if (!sel.size) return;
    let ids = [];
    A.edit('复制节点', () => { ids = N.duplicateNodes(graph, [...sel], 30, 30).map((n) => n.id); });
    sel = new Set(ids); render(); A.changed('nodes');
  }
  function group() {
    if (!sel.size) { UI.toast('先选中要成组的节点'); return; }
    let ok = false;
    A.edit('封装节点组', () => { const g = N.group(graph, [...sel], '节点组 ' + (Object.keys(graph.groups).length + 1)); ok = !!g; if (g) sel = new Set([g.id]); });
    if (ok) { render(); A.changed('nodes'); }
  }
  function ungroup() {
    const n = graph.nodes.find((q) => sel.has(q.id) && q.type === 'group');
    if (!n) { UI.toast('先选中一个组节点'); return; }
    A.edit('解散节点组', () => { const m = N.ungroup(graph, n.id) || []; sel = new Set(m.map((q) => q.id)); });
    inner = null; graph = L.nodes; render(); A.changed('nodes');
  }
  function enterGroup(n) { inner = n.group; graph = graph.groups[n.group].graph; sel.clear(); render(); }
  function onKey(e) {
    if (UI.isTyping(e)) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); e.stopPropagation(); removeSel(); }
    else if (ctrl && k === 'd') { e.preventDefault(); e.stopPropagation(); duplicate(); }
    else if (ctrl && k === 'g' && e.shiftKey) { e.preventDefault(); e.stopPropagation(); ungroup(); }
    else if (ctrl && k === 'g') { e.preventDefault(); e.stopPropagation(); group(); }
    else if (ctrl && k === 'a') { e.preventDefault(); e.stopPropagation(); sel = new Set(graph.nodes.map((n) => n.id)); markSel(); }
    else if (k === 'escape') { sel.clear(); wireSel = null; markSel(); drawWires(); }
  }
})();
